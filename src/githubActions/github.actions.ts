
import pLimit from "p-limit";
import { OctokitService } from "../OctokitService.js";
import path from "node:path";
import { File } from "../File/file.entity.js";



export type RepoRef = {
    owner: string,
    repo: string
}

export type FileNode = {
    path: string,
    sha: string,
    size: number
}

export type RepoFile = {
    path: string,
    language: string,
    code: string,
    sha: string
}


export interface RepoChanges {
    changed: RepoFile[];
    deleted: string[];
    unchanged: number;
}




export interface IGithubActions {
    parseUrl(input: string): { owner: string, repo: string };
    listFiles({ owner, repo }: RepoRef, ref: string): Promise<FileNode[]>;
    getFileCode({ owner, repo }: RepoRef, sha: string): Promise<string | null>;
    loadRepo(ref: RepoRef, branch: 'main'): Promise<RepoFile[]>
}


export class GithubActions implements IGithubActions {

    constructor(private readonly octokit: OctokitService) { }

    private readonly LANG_BY_EXT: Record<string, string> = {
        ".ts": "typescript", ".tsx": "typescript",
        ".js": "javascript", ".jsx": "javascript", ".mjs": "javascript",
        ".py": "python", ".go": "go", ".rs": "rust", ".java": "java",
        ".md": "markdown", ".json": "json", ".yml": "yaml", ".yaml": "yaml",
        ".sql": "sql", ".prisma": "prisma", ".sh": "shell",
    };



    private readonly LANGCHAIN_LANG: Record<string, any> = {
        typescript: "js",
        javascript: "js",
        python: "python",
        go: "go",
        java: "java",
        rust: "rust",
        markdown: "markdown",
    };


    private readonly LANG_BY_NAME: Record<string, string> = {
        Dockerfile: "dockerfile",
        Makefile: "makefile",
    };

    parseUrl(input: string): { owner: string, repo: string } {
        const m = input
            .trim()
            .match(/^(?:https?:\/\/github\.com\/|git@github\.com:)?([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/.*)?$/);

        if (!m) throw new Error(`URL de GitHub inválida: ${input}`);
        return { owner: m[1], repo: m[2] };
    }

    async listFiles({ owner, repo }: RepoRef, ref: string): Promise<FileNode[]> {
        const { data } = await this.octokit.rest.git.getTree({
            owner,
            repo,
            tree_sha: ref !== '' ? ref : 'main',
            recursive: 'true'
        });
        if (data.truncated) {
            throw new Error(`The tree of ${owner}/${repo} is too big and GitHub returns it truncated`);
        }

        return data.tree
            .filter(n => n.type === 'blob' && n.mode !== '120000')
            .filter(n => (n.size ?? 0) < 200_000)
            .map(n => ({ path: n.path!, sha: n.sha!, size: n.size ?? 0 }));
    }

    async getFileCode({ owner, repo }: RepoRef, sha: string): Promise<string | null> {
        const { data: blob } = await this.octokit.rest.git.getBlob({ owner, repo, file_sha: sha });
        const buffer = Buffer.from(blob.content, 'base64');
        if (buffer.includes(0)) return null;
        return buffer.toString();
    }

    detectLanguage(filePath: string): string {
        const base = path.basename(filePath);
        return this.LANG_BY_NAME[base] ?? this.LANG_BY_EXT[path.extname(base).toLowerCase()] ?? "unknown";
    }

    async loadRepo(ref: RepoRef, branch: string): Promise<File[]> {
        const nodes = await this.listFiles(ref, branch);
        const known = nodes.filter(n => this.detectLanguage(n.path) !== 'unknown');
        const limit = pLimit(5);
        const resultsAwait = await Promise.all(
            known.map((n) =>
                limit(async (): Promise<RepoFile | null> => {
                    const code = await this.getFileCode(ref, n.sha);
                    if (code === null) return null;
                    return { path: n.path, language: this.detectLanguage(n.path), code, sha: n.sha };
                })
            )
        );
        return resultsAwait
            .filter((r): r is RepoFile => r !== null)
            .map((r) => new File({
                language: r.language, path: r.path, code: r.code, sha: r.sha, fileName: r.path.split('/').pop() ?? ''
            }));
    }

    private async fetchFiles(ref: RepoRef, nodes: FileNode[]): Promise<RepoFile[]> {
        const limit = pLimit(5);
        const results = await Promise.all(
            nodes.map((n) =>
                limit(async (): Promise<RepoFile | null> => {
                    const code = await this.getFileCode(ref, n.sha);
                    if (code === null) return null;
                    return {
                        path: n.path,
                        language: this.detectLanguage(n.path),
                        code,
                        sha: n.sha,
                    };
                }),
            ),
        );
        return results.filter((r): r is RepoFile => r !== null);
    }

    async loadChangedFiles(
        ref: RepoRef, stored: File[], branch: string
    ): Promise<RepoChanges> {
        const listFiles = await this.listFiles(ref, branch);
        const remote = listFiles.filter(f => this.detectLanguage(f.path) !== 'unknown');

        const storedByPath = new Map(stored.map(s => [s.path, s.sha]));
        const remotePaths = new Set(remote.map(r => r.path));

        const toFetch = remote.filter(f => storedByPath.get(f.path) !== f.sha);
        const deleted = stored.filter((f) => !remotePaths.has(f.path)).map((f) => f.path);

        const changed = await this.fetchFiles(ref, toFetch);

        return {
            changed,
            deleted,
            unchanged: remote.length - toFetch.length,
        };
    }

}
