import { PrismaService } from "../PrismaService.js";


export interface FileSumary {
    id: string
    path: string
    language: string
}

export interface FileDetail extends FileSumary {
    code: string
}

export interface IMcpRepository {
    listFiles(userId: string, projectId: string, branchName: string): Promise<FileSumary>;
    getFile(userId: string, fileId: string): Promise<FileDetail>;
}

export class McpRepository implements IMcpRepository {
    constructor(
        private readonly db: PrismaService
    ){}

    async listFiles(userId: string, projectId: string, branchName: string): Promise<FileSumary> {
        
    }
}