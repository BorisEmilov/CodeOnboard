import { File } from "../File/file.entity.js";
import { PrismaService } from "../PrismaService.js";
import { Branch } from "./branch.entity.js";

export interface IBranchRepository {
    createBranch(branchName: string, projectId: string): Promise<Branch>;
    getAllBranchFiles(branchName: string, projectId: string, userId: string): Promise<{id: string, files: File[]}>;
    getBranchById(userId: string, branchId: string): Promise<Branch>;
    getBranchByName(userId: string, projectId: string, branchName: string): Promise<Branch | null>;
    deleteBranch(userId: string, branchId: string): Promise<void>;
}

export class BranchRepository implements IBranchRepository {
    constructor(private readonly db: PrismaService) { }

    async createBranch(branchName: string, projectId: string): Promise<Branch> {
        const response = await this.db.branch.create({ data: { branchName, projectId } });
        if (!response) throw new Error('Error creating Branch');
        return new Branch(response);
    }

    async getAllBranchFiles(branchName: string, projectId: string, userId: string): Promise<{id: string, files: File[]}> {
        const response = await this.db.branch.findFirst({
            where: { branchName, projectId },
            include: { project: { select: { userId: true } }, files: true }
        });
        if (!response) throw new Error(`Branch not found: ${branchName}`);
        if (response.project.userId !== userId) throw new Error('Unauthorized');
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
        if (!response) throw new Error(`Branch not found: ${branchId}`);
        if (userId !== response.project.userId) throw new Error('Unauthorized');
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

    async deleteBranch(userId: string, branchId: string): Promise<void> {
        const response = await this.db.branch.findFirst({
            where: {id: branchId},
            include: {project: {select: {userId: true}}}
        });
        if (!response) throw new Error(`Branch not found: ${branchId}`);
        if (userId !== response.project.userId) throw new Error('Unauthorized');
        await this.db.branch.delete({ where: {id: response.id} });
    }
}
