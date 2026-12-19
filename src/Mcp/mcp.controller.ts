import { Request, Response } from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { AppError } from "../AppError.js";
import { validate } from "../common.dto.js";
import { projectIdParamsSchema } from "../Project/project.dto.js";
import { ProjectRepository } from "../Project/project.repository.js";
import { SearchService } from "../AI/RAG/search.js";
import { FileRepository } from "../File/file.repository.js";
import { PrismaService } from "../PrismaService.js";
import { BranchRepository } from "../Branch/branch.repository.js";
import { MCPServerClass } from "./mcp.server.js";

const INSTRUCTIONS =
    'Read the project://current resource first to know the repository, its branches and languages. ' +
    'Use search_code for concepts ("where is authentication handled"), grep_code for exact identifiers, ' +
    'tree://{branch} or list_files for the structure and read_file to read code. Cite code as path:line.';

export class McpController {

    constructor(
        private readonly projectRepo: ProjectRepository,
        private readonly search: SearchService,
        private readonly fileRepo: FileRepository,
        private readonly db: PrismaService,
        private readonly branchRepo: BranchRepository
    ) { }

    handle = async (req: Request, res: Response) => {
        if (!req.user) return res.status(401).json({ msg: 'Not authenticated' });

        try {
            const { projectId } = validate(projectIdParamsSchema, req.params);
            await this.projectRepo.getProject(req.user.id, projectId);

            const server = new McpServer({ name: 'codeonboard', version: '1.0.0' }, { instructions: INSTRUCTIONS });
            const mcp = new MCPServerClass(server, this.search, this.fileRepo, this.db, this.branchRepo);
            await mcp.registerTools(req.user.id, projectId);
            await mcp.registerResource(req.user.id, projectId);
            await mcp.registerPrompt(req.user.id, projectId);

            const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
            res.on('close', () => {
                transport.close();
                server.close();
            });

            await server.connect(transport);
            await transport.handleRequest(req, res, req.body);
        } catch (error) {
            if (res.headersSent) return;
            if (error instanceof AppError) return res.status(error.statusCode).json({ msg: error.message });
            console.error(error);
            return res.status(500).json({ msg: 'Internal server error' });
        }
    }

    methodNotAllowed = (_req: Request, res: Response) => {
        return res.status(405).json({
            jsonrpc: '2.0',
            error: { code: -32000, message: 'Method not allowed' },
            id: null
        });
    }
}
