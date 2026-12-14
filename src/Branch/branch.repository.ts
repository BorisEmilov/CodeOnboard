import { File } from "../File/file.entity.js";
import { PrismaService } from "../PrismaService.js";
import { Branch } from "./branch.entity.js";
import { AppError } from "../AppError.js";

export interface IBranchRepository {
    createBranch(branchName: string, projectId: string): Promise<Branch>;
    getAllBranchFiles(branchName: string, projectId: string, userId: string): Promise<{id: string, files: File[]}>;
    getBranchById(userId: string, branchId: string): Promise<Branch>;
    getBranchByName(userId: string, projectId: string, branchName: string): Promise<Branch | null>;
    deleteBranch(userId: string, branchId: string): Promise<string[]>;
}

export class BranchRepository implements IBranchRepository {
    constructor(private readonly db: PrismaService) { }

    async createBranch(branchName: string, projectId: string): Promise<Branch> {
        const response = await this.db.branch.create({ data: { branchName, projectId } });
        if (!response) throw new AppError(500, 'Error creating branch');
        return new Branch(response);
    }

    async getAllBranchFiles(branchName: string, projectId: string, userId: string): Promise<{id: string, files: File[]}> {
        const response = await this.db.branch.findFirst({
            where: { branchName, projectId },
            include: { project: { select: { userId: true } }, files: true }
        });
        if (!response) throw new AppError(404, 'Branch not found');
        if (response.project.userId !== userId) throw new AppError(403, 'Forbidden');
        return {
            id: response.id,
            files: response.files.map(f => new File(f))
        };
    }

    async getBranchById(userId: string, branchId: string): Promise<Branch> {
        const response = await this.db.branch.findFirst({
            where: {id: branchId},
            include: {project: {select: {userId: true}}}
        });
        if (!response) throw new AppError(404, 'Branch not found');
        if (userId !== response.project.userId) throw new AppError(403, 'Forbidden');
        const {project, ...branch} = response;
        return new Branch(branch)
    }

    async getBranchByName(userId: string, projectId: string, branchName: string): Promise<Branch | null> {
        const response = await this.db.branch.findFirst({
            where: {branchName, projectId, project: {userId}}
        });
        if (!response) return null;
        return new Branch(response)
    }

    // Devuelve los ids de los archivos borrados en cascada (para limpiar sus vectores en Supabase)
    async deleteBranch(userId: string, branchId: string): Promise<string[]> {
        const response = await this.db.branch.findFirst({
            where: {id: branchId},
            include: {project: {select: {userId: true}}}
        });
        if (!response) throw new AppError(404, 'Branch not found');
        if (userId !== response.project.userId) throw new AppError(403, 'Forbidden');
        const [files] = await this.db.$transaction([
            this.db.file.findMany({ where: { branchId: response.id }, select: { id: true } }),
            this.db.branch.delete({ where: { id: response.id } }),
        ]);
        return files.map(f => f.id);
    }
}
