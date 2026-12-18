import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp";
import { startsWith, z } from 'zod';
import { SearchService } from "../AI/RAG/search.js";
import { SupabaseService } from "../SupabaseService.js";
import { branchNameSchema, uuidSchema, validate } from "../common.dto.js";
import { PrismaService } from "../PrismaService.js";
import { FileRepository } from "../File/file.repository.js";
import { BranchRepository } from "../Branch/branch.repository.js";
import { AppError } from "../AppError.js";
import { _startsWith } from "zod/v4/core";
import { fileIdParamsSchema } from "../File/file.dto.js";
import { branchIdParamsSchema } from "../Branch/branch.dto.js";


export interface FileSumary {
    id: string
    path: string
    language: string
}

export interface FileDetail extends FileSumary {
    code: string
}

export class MCPServerClass {
    constructor(
        private readonly server: McpServer,
        private readonly search: SearchService,
        private readonly supabase: SupabaseService,
        private readonly fileRepo: FileRepository,
        private readonly db: PrismaService,
        private readonly branchRepo: BranchRepository
    ) { }

    private normalizePrefix(prefix?: string): string | undefined {
        if (!prefix?.trim()) return undefined;
        const clean = prefix.trim().replace(/^\.?\/+/, "").replace(/\/+$/, ""); // quita "./", "/" inicial y final
        return clean ? `${clean}/` : undefined;
    }

    private fail(text: string) {
        return { content: [{ type: 'text' as const, text }], isError: true };
    }

    // Ramas del proyecto (solo si es del usuario) con su nº de archivos
    private async getBranches(userId: string, projectId: string) {
        const branches = await this.db.branch.findMany({
            where: { projectId, project: { userId } },
            select: { branchName: true, updatedAt: true, _count: { select: { files: true } } },
            orderBy: { branchName: 'asc' }
        });
        return branches.map(b => ({ name: b.branchName, files: b._count.files, updatedAt: b.updatedAt.toISOString() }));
    }

    // Metadatos del proyecto en markdown: contexto inicial del agente
    private async projectOverview(userId: string, projectId: string): Promise<string> {
        const project = await this.db.project.findFirst({
            where: { id: projectId, userId },
            select: { name: true, repoOwner: true, createdAt: true }
        });
        if (!project) throw new AppError(404, 'Project not found');

        const branches = await this.getBranches(userId, projectId);
        const languages = await this.db.file.groupBy({
            by: ['language'],
            where: { branch: { projectId, project: { userId } } },
            _count: { _all: true },
            orderBy: { _count: { language: 'desc' } }
        });

        return [
            `# ${project.repoOwner}/${project.name}`,
            `GitHub: https://github.com/${project.repoOwner}/${project.name}`,
            `Indexed since: ${project.createdAt.toISOString().slice(0, 10)}`,
            '',
            '## Indexed branches',
            ...(branches.length
                ? branches.map(b => `- ${b.name}: ${b.files} files (updated ${b.updatedAt.slice(0, 10)})`)
                : ['- (none)']),
            '',
            '## Languages (files across all indexed branches)',
            ...(languages.length
                ? languages.map(l => `- ${l.language}: ${l._count._all}`)
                : ['- (none)']),
            '',
            '## How to explore',
            '- tree://{branch} or list_files: repository structure',
            '- search_code: semantic search (concepts, "where is X handled")',
            '- grep_code: exact text search (identifiers, error messages)',
            '- read_file: full code of a file, by fileId or branch + path',
        ].join('\n');
    }

    // Convierte una lista de rutas en un árbol de texto (carpetas primero, orden alfabético)
    private renderTree(paths: string[]): string {
        type Dir = Map<string, Dir | null>;   // null = archivo
        const root: Dir = new Map();

        for (const p of paths) {
            const parts = p.split('/');
            let current = root;
            parts.forEach((part, i) => {
                if (i === parts.length - 1) { current.set(part, null); return; }
                let next = current.get(part);
                if (!next) { next = new Map(); current.set(part, next); }
                current = next;
            });
        }

        const lines: string[] = [];
        const walk = (dir: Dir, prefix: string) => {
            const entries = [...dir.entries()].sort(([a, av], [b, bv]) =>
                (av === null) === (bv === null) ? a.localeCompare(b) : av === null ? 1 : -1
            );
            entries.forEach(([name, child], i) => {
                const last = i === entries.length - 1;
                lines.push(`${prefix}${last ? '└── ' : '├── '}${name}${child ? '/' : ''}`);
                if (child) walk(child, prefix + (last ? '    ' : '│   '));
            });
        };
        walk(root, '');
        return lines.join('\n');
    }

    // ! --------------- TOOLS ------------------
    async registerTools(userId: string, projectId: string) {
        this.server.registerTool(
            'search_code',
            {
                title: 'Search Code',
                description:
                    'Semantic search over the indexed code of the current project. ' +
                    'Returns the most relevant code fragments (not full files), ordered by similarity. ' +
                    'Use the returned fileId with read_file (or the files://{fileId} resource) to get the whole file.',
                inputSchema: {
                    query: z.string().trim().min(3).max(500)
                        .describe('Natural language question or description of the code you are looking for'),
                    branch: branchNameSchema.optional()
                        .describe('Only search in this branch. Omit to search all indexed branches'),
                    limit: z.number().int().min(1).max(20).default(8)
                        .describe('Maximum number of fragments to return (1-20)')
                },
                outputSchema: {
                    results: z.array(z.object({
                        fileId: z.uuid(),
                        path: z.string(),
                        language: z.string(),
                        branch: z.string(),
                        chunkIndex: z.number().int(),
                        startLine: z.number().int(),
                        endLine: z.number().int(),
                        similarity: z.number(),
                        content: z.string()
                    }))
                },
                annotations: { readOnlyHint: true, openWorldHint: false }
            },
            async ({ query, branch, limit }) => {
                const results = await this.search.hybridSerach(userId, projectId, query, {
                    threshold: 0.3,
                    count: limit,
                    branch
                });

                const text = results.length === 0
                    ? 'No relevant code found for this query.'
                    : results.map(r =>
                        `## ${r.path}:${r.startLine}-${r.endLine} (branch: ${r.branch}, similarity: ${r.similarity}, fileId: ${r.fileId})\n` +
                        '```' + r.language + '\n' + r.content + '\n```'
                    ).join('\n\n');

                return {
                    content: [{ type: 'text', text }],
                    structuredContent: { results }
                };
            }
        )

        this.server.registerTool(
            'list_files',
            {
                title: 'List Files',
                description: 'Repo structure based on id, files path and programing language',
                inputSchema: {
                    branch: z.string().min(3),
                    pathPrefix: z.string().optional(),
                    language: z.string().optional()
                },
                outputSchema: {
                    results: z.array(z.object({
                        fileId: z.uuid(),
                        path: z.string(),
                        language: z.string()
                    }))
                }
            },
            async ({ branch, pathPrefix, language }) => {
                const prefix = this.normalizePrefix(pathPrefix);
                const project = await this.db.project.findUnique({ where: { id: projectId, userId } });
                if(!project) return { content: [{type: 'text', text: 'Project not found'}], isError: true };
                const branchFound = await this.db.branch.findFirst({ where: { branchName: branch, projectId: project?.id } });
                if(!branchFound) return { content: [{type: 'text', text: 'Branch not found'}], isError: true };
                const result = await this.db.file.findMany({
                    where: {
                        branchId: branchFound?.id,
                        language,
                        path: prefix ? {startsWith: prefix} : undefined
                    }
                });
                const responseObj = result.map((r) => ({
                    fileId: r.id,
                    path: r.path,
                    language: r.language
                }))
                const text = result.length === 0
                    ? 'No relevant files found'
                    : result.map((r) =>
                        `## ${r.branchId}:${r.id}:${r.fileName}:${r.path}`
                    ).join('\n')

                return {
                    content: [{type: 'text', text}],
                    structuredContent: { results: responseObj }
                }
            }
        )

        const MAX_LINES = 400;   

        this.server.registerTool(
            'read_file',
            {
                title: 'Read File',
                description:
                    'Read the code of an indexed file of the current project. ' +
                    'Identify the file with fileId (from search_code or list_files) OR with branch + path. ' +
                    `Optionally pass startLine/endLine to read a range; at most ${MAX_LINES} lines are returned per call ` +
                    '(if truncated is true, call again with startLine = endLine + 1).',
                inputSchema: {
                    fileId: z.uuid().optional()
                        .describe('Id of the file (fileId returned by search_code or list_files)'),
                    branch: branchNameSchema.optional()
                        .describe('Branch name. Required together with path when fileId is not given'),
                    path: z.string().trim().min(1).max(4096).optional()
                        .describe('File path inside the repo, e.g. src/index.ts. Required together with branch when fileId is not given'),
                    startLine: z.number().int().min(1).optional()
                        .describe('First line to read (1-based). Defaults to 1'),
                    endLine: z.number().int().min(1).optional()
                        .describe(`Last line to read (inclusive). Defaults to startLine + ${MAX_LINES - 1}`)
                },
                outputSchema: {
                    fileId: z.uuid(),
                    path: z.string(),
                    language: z.string(),
                    branch: z.string(),
                    startLine: z.number().int(),
                    endLine: z.number().int(),
                    totalLines: z.number().int(),
                    truncated: z.boolean(),
                    code: z.string()
                },
                annotations: { readOnlyHint: true, openWorldHint: false }
            },
            async ({ fileId, branch, path, startLine, endLine }) => {
                const fail = (text: string) => ({ content: [{ type: 'text' as const, text }], isError: true });

                if (!fileId && !(branch && path)) return fail('Provide fileId, or branch and path');
                if (startLine && endLine && endLine < startLine) return fail('endLine must be >= startLine');

                let file;
                let branchName: string;
                try {
                    if (fileId) {
                        file = await this.fileRepo.getFileById(fileId, userId);            
                        const b = await this.branchRepo.getBranchById(userId, file.branchId!);
                        if (b.projectId !== projectId) return fail('File not found in this project');
                        branchName = b.branchName;
                    } else {
                        const b = await this.branchRepo.getBranchByName(userId, projectId, branch!);
                        if (!b) return fail(`Branch "${branch}" not found in this project`);
                        const cleanPath = path!.replace(/^\.?\/+/, '');                    
                        file = await this.fileRepo.getFileByPath(cleanPath, b.id, userId);  
                        branchName = b.branchName;
                    }
                } catch (err) {
                    if (err instanceof AppError && (err.statusCode === 404 || err.statusCode === 403)) {
                        return fail('File not found in this project');
                    }
                    throw err;
                }

                
                const lines = file.code.split('\n');
                const totalLines = lines.length;
                const from = Math.min(startLine ?? 1, totalLines);
                const requestedTo = endLine ?? from + MAX_LINES - 1;
                const to = Math.min(requestedTo, from + MAX_LINES - 1, totalLines);
                const code = lines.slice(from - 1, to).join('\n');
                const truncated = to < Math.min(endLine ?? totalLines, totalLines);

                const width = String(to).length;
                const numbered = lines.slice(from - 1, to)
                    .map((l, i) => `${String(from + i).padStart(width)} | ${l}`)
                    .join('\n');
                const header = `## ${file.path}:${from}-${to} of ${totalLines} (branch: ${branchName}, fileId: ${file.id})`;
                const footer = truncated ? `\n\n[truncated: call read_file again with startLine=${to + 1}]` : '';

                return {
                    content: [{ type: 'text', text: `${header}\n\`\`\`${file.language}\n${numbered}\n\`\`\`${footer}` }],
                    structuredContent: {
                        fileId: file.id,
                        path: file.path,
                        language: file.language,
                        branch: branchName,
                        startLine: from,
                        endLine: to,
                        totalLines,
                        truncated,
                        code
                    }
                };
            }
        )

        this.server.registerTool(
            'grep_code',
            {
                title: 'Grep Code',
                description:
                    'Exact (literal, not regex) text search in the code of a branch. ' +
                    'Use it for identifiers, function/class names, error messages or imports ' +
                    '(e.g. "AppError", "createUser(", "from \'express\'"), where search_code is imprecise. ' +
                    'Returns matching lines with their line number and fileId.',
                inputSchema: {
                    pattern: z.string().min(2).max(200)
                        .describe('Literal text to find (not a regex)'),
                    branch: branchNameSchema
                        .describe('Branch to search in (see list_branches)'),
                    caseSensitive: z.boolean().default(true)
                        .describe('Match case exactly. Defaults to true'),
                    pathPrefix: z.string().max(4096).optional()
                        .describe('Only search under this folder, e.g. src/auth'),
                    limit: z.number().int().min(1).max(100).default(30)
                        .describe('Maximum number of matching lines to return (1-100)')
                },
                outputSchema: {
                    results: z.array(z.object({
                        fileId: z.uuid(),
                        path: z.string(),
                        language: z.string(),
                        line: z.number().int(),
                        text: z.string()
                    })),
                    filesMatched: z.number().int(),
                    truncated: z.boolean()
                },
                annotations: { readOnlyHint: true, openWorldHint: false }
            },
            async ({ pattern, branch, caseSensitive, pathPrefix, limit }) => {
                const b = await this.branchRepo.getBranchByName(userId, projectId, branch);
                if (!b) return this.fail(`Branch "${branch}" not found in this project`);

                const prefix = this.normalizePrefix(pathPrefix);
                const files = await this.db.file.findMany({
                    where: {
                        branchId: b.id,
                        code: { contains: pattern, mode: caseSensitive ? 'default' : 'insensitive' },
                        ...(prefix ? { path: { startsWith: prefix } } : {})
                    },
                    select: { id: true, path: true, language: true, code: true },
                    orderBy: { path: 'asc' },
                    take: 200
                });

                const MAX_PER_FILE = 5;   // para que un archivo con muchas coincidencias no acapare el resultado
                const needle = caseSensitive ? pattern : pattern.toLowerCase();
                const results: { fileId: string, path: string, language: string, line: number, text: string }[] = [];
                let truncated = files.length === 200;

                fileLoop:
                for (const f of files) {
                    const lines = f.code.split('\n');
                    let inFile = 0;
                    for (let i = 0; i < lines.length; i++) {
                        const haystack = caseSensitive ? lines[i]! : lines[i]!.toLowerCase();
                        if (!haystack.includes(needle)) continue;
                        if (results.length >= limit) { truncated = true; break fileLoop; }
                        if (inFile >= MAX_PER_FILE) { truncated = true; break; }
                        results.push({
                            fileId: f.id,
                            path: f.path,
                            language: f.language,
                            line: i + 1,
                            text: lines[i]!.trim().slice(0, 300)
                        });
                        inFile++;
                    }
                }

                const filesMatched = new Set(results.map(r => r.fileId)).size;
                let text: string;
                if (results.length === 0) {
                    text = `No matches for "${pattern}" in branch ${branch}.`;
                } else {
                    const byFile = new Map<string, typeof results>();
                    for (const r of results) byFile.set(r.fileId, [...(byFile.get(r.fileId) ?? []), r]);
                    text = [...byFile.values()].map(rs =>
                        `## ${rs[0]!.path} (fileId: ${rs[0]!.fileId})\n` +
                        rs.map(r => `${r.line}: ${r.text}`).join('\n')
                    ).join('\n\n');
                    if (truncated) text += '\n\n[truncated: narrow the pattern or use pathPrefix]';
                }

                return {
                    content: [{ type: 'text', text }],
                    structuredContent: { results, filesMatched, truncated }
                };
            }
        )

        this.server.registerTool(
            'list_branches',
            {
                title: 'List Branches',
                description: 'List the indexed branches of the current project with their number of files.',
                outputSchema: {
                    branches: z.array(z.object({
                        name: z.string(),
                        files: z.number().int(),
                        updatedAt: z.string()
                    }))
                },
                annotations: { readOnlyHint: true, openWorldHint: false }
            },
            async () => {
                const branches = await this.getBranches(userId, projectId);
                const text = branches.length === 0
                    ? 'No indexed branches in this project.'
                    : branches.map(b => `- ${b.name}: ${b.files} files (updated ${b.updatedAt.slice(0, 10)})`).join('\n');
                return {
                    content: [{ type: 'text', text }],
                    structuredContent: { branches }
                };
            }
        )

    }

    // ! ---------------- RESOURCES -----------------------
    async registerResource(userId: string, projectId: string) {
        this.server.registerResource(
            'project',
            'project://current',
            {
                title: 'Current Project',
                description: 'Overview of the current project: repository, indexed branches, file counts and languages. Read this first.',
                mimeType: 'text/markdown'
            },
            async (uri) => ({
                contents: [{
                    uri: uri.href,
                    mimeType: 'text/markdown',
                    text: await this.projectOverview(userId, projectId)
                }]
            })
        )

        this.server.registerResource(
            'tree',
            new ResourceTemplate('tree://{branch}', {
                // cada rama indexada aparece como un resource listable
                list: async () => ({
                    resources: (await this.getBranches(userId, projectId)).map(b => ({
                        uri: `tree://${encodeURIComponent(b.name)}`,
                        name: `tree-${b.name}`,
                        title: `File tree of ${b.name}`,
                        mimeType: 'text/plain'
                    }))
                }),
                complete: {
                    branch: async (value) => (await this.getBranches(userId, projectId))
                        .map(b => b.name)
                        .filter(n => n.startsWith(value))
                }
            }),
            {
                title: 'Branch File Tree',
                description: 'Directory tree of all indexed files of a branch.',
                mimeType: 'text/plain'
            },
            async (uri, { branch }) => {
                const raw = Array.isArray(branch) ? branch[0] : branch;
                const branchName = validate(branchNameSchema, decodeURIComponent(raw ?? ''));   // "feature%2Fx" -> "feature/x"

                const b = await this.branchRepo.getBranchByName(userId, projectId, branchName);
                if (!b) throw new AppError(404, 'Branch not found');

                const files = await this.db.file.findMany({
                    where: { branchId: b.id },
                    select: { path: true },
                    orderBy: { path: 'asc' }
                });

                return {
                    contents: [{
                        uri: uri.href,
                        mimeType: 'text/plain',
                        text: files.length
                            ? `${branchName} (${files.length} files)\n${this.renderTree(files.map(f => f.path))}`
                            : `${branchName} has no indexed files.`
                    }]
                };
            }
        )

        this.server.registerResource(
            'file',
            new ResourceTemplate('files://{fileId}', { list: undefined }),
            {
                title: 'File',
                description: 'code from indexed file',
                mimeType: 'text/plain'
            },
            async (uri, { fileId }) => {
                const raw = Array.isArray(fileId) ? fileId[0] : fileId;
                const id = validate(uuidSchema, raw);

                const file = await this.fileRepo.getFileById(id, userId);
                const branch = await this.branchRepo.getBranchById(userId, file.branchId!);
                if (branch.projectId !== projectId) throw new AppError(403, 'Forbidden');

                return {
                    contents: [{
                        uri: uri.href,
                        mimeType: 'text/plain',
                        text: file.code,
                    }]
                };
            }
        )
    }

    // ! ---------------- PROMPTS -----------------------
    async registerPrompt(userId: string, projectId: string) {
        const branchArg = z.string().min(1).max(255);

        this.server.registerPrompt(
            'onboard_me',
            {
                title: 'Onboard me',
                description: 'Guided tour of the repository: architecture, main modules and where to start reading.',
                argsSchema: {
                    branch: branchArg.optional().describe('Branch to explore (default: main/master or the one with most files)'),
                    focus: z.string().max(200).optional().describe('Optional area to focus on, e.g. "authentication"')
                }
            },
            async ({ branch, focus }) => {
                const overview = await this.projectOverview(userId, projectId);
                return {
                    messages: [{
                        role: 'user',
                        content: {
                            type: 'text',
                            text: [
                                'I am new to this repository. Help me get onboarded.',
                                '',
                                overview,
                                '',
                                '## Instructions',
                                `1. Work on branch ${branch ? `"${branch}"` : 'main/master if indexed, otherwise the one with most files'}.`,
                                '2. Read the tree://{branch} resource (or use list_files) to understand the structure.',
                                '3. Find the entry points (index/main/server/app files), configuration and dependency files, and read them with read_file.',
                                '4. Use search_code and grep_code to discover the core modules and how they connect.',
                                focus ? `5. Pay special attention to: ${focus}.` : '5. Cover the whole project at a high level.',
                                '',
                                '## Deliver',
                                '- What the project does, in 2-3 sentences.',
                                '- Tech stack and architecture (layers, modules, responsibilities).',
                                '- Flow of one representative request or use case, step by step.',
                                '- The 5-8 files I should read first, in order, and why.',
                                '- Conventions and gotchas I should know before changing code.',
                                'Cite code as path:line. Only state what you verified in the code; say so when something is an assumption.'
                            ].join('\n')
                        }
                    }]
                };
            }
        )

        this.server.registerPrompt(
            'explain_file',
            {
                title: 'Explain file',
                description: 'Explain what a file does and how it fits into the rest of the project.',
                argsSchema: {
                    path: z.string().min(1).max(4096).describe('File path, e.g. src/auth/auth.service.ts'),
                    branch: branchArg.describe('Branch of the file')
                }
            },
            ({ path, branch }) => ({
                messages: [{
                    role: 'user',
                    content: {
                        type: 'text',
                        text: [
                            `Explain the file "${path}" in branch "${branch}".`,
                            '',
                            '## Instructions',
                            '1. Read the whole file with read_file (keep calling with the next startLine while truncated is true).',
                            '2. Identify what it exports and what it imports.',
                            '3. Use grep_code on its exported names to find who uses it.',
                            '',
                            '## Deliver',
                            '- Purpose of the file in one paragraph.',
                            '- Each exported class/function: what it does, inputs, outputs, errors.',
                            '- Dependencies (what it uses) and dependents (who uses it), with path:line.',
                            '- Anything surprising, fragile or worth knowing before modifying it.'
                        ].join('\n')
                    }
                }]
            })
        )

        this.server.registerPrompt(
            'where_is',
            {
                title: 'Where is…',
                description: 'Locate where a feature or behaviour is implemented.',
                argsSchema: {
                    feature: z.string().min(3).max(300).describe('Feature or behaviour, e.g. "refresh token rotation"'),
                    branch: branchArg.optional().describe('Branch to search in (default: all indexed branches)')
                }
            },
            ({ feature, branch }) => ({
                messages: [{
                    role: 'user',
                    content: {
                        type: 'text',
                        text: [
                            `Where is "${feature}" implemented${branch ? ` in branch "${branch}"` : ''}?`,
                            '',
                            '## Instructions',
                            '1. Use search_code with 2-3 different phrasings of the feature.',
                            '2. Use grep_code for the likely identifiers, routes or messages you discover.',
                            '3. Confirm each candidate by reading it with read_file. Do not report unverified locations.',
                            '',
                            '## Deliver',
                            '- The exact locations (path:line) ordered from entry point to implementation detail.',
                            '- A short explanation of how the pieces connect.',
                            '- If it is not implemented, say so clearly and mention the closest related code.'
                        ].join('\n')
                    }
                }]
            })
        )
    }
}