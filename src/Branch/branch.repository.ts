import { file } from "zod";
import { File } from "../File/file.entity.js";
import { PrismaService } from "../PrismaService.js";
import { Branch } from "./branch.entity.js";

export interface IBranchRepository {
    createBranch(branchName: string, projectId: string): Promise<Branch>;
    getAllBranchFiles(branchName: string, projectId: string, userId: string): Promise<File[]>;
    getBranchById(userId: string, brnachId: string): Promise<Branch>;
    getBranchByName(userId: string, branchName: string): Promise<Branch>;
    deleteBranch(userId: string, branchId: string): Promise<void>;
}

export class BranchRepository implements IBranchRepository {
    constructor(private readonly db: PrismaService) { }

    async createBranch(branchName: string, projectId: string): Promise<Branch> {
        const response = await this.db.branch.create({ data: { branchName, projectId } });
        if (!response) throw new Error('Error creating Branch');
        return new Branch(response);
    }

    async getAllBranchFiles(branchName: string, projectId: string, userId: string): Promise<File[]> {
        const response = await this.db.branch.findFirst({
            where: { branchName, projectId },
            include: { project: { select: { userId: true } } }
        });
        if (!response) throw new Error();
        if (response.project.userId !== userId) throw new Error();
        const branch = await this.db.branch.findUnique({
            where: { id: response.id },
            include: { files: true }
        });
        const files = branch?.files
        if(!files || files.length === 0) return [];
        return files.map(f => new File(f));
    }

    async getBranchById(userId: string, brnachId: string): Promise<Branch> {
        const response = await this.db.branch.findFirst({
            where: {id: brnachId},
            include: {project: {select: {userId: true}}}
        });
        if(userId !== response?.project.userId) throw new Error('Unauthorized');
        const {project, ...branch} = response;
        return new Branch(branch)
    }

    async getBranchByName(userId: string, branchName: string): Promise<Branch> {
        const response = await this.db.branch.findFirst({
            where: {branchName},
            include: {project: {select: {userId: true}}}
        });
        if(userId !== response?.project.userId) throw new Error('Unauthorized');
        const {project, ...branch} = response;
        return new Branch(branch)
    }

    async deleteBranch(userId: string, branchId: string): Promise<void> {
        const response = await this.db.branch.findFirst({
            where: {id: branchId},
            include: {project: {select: {userId: true}}}
        });
        if(userId !== response?.project.userId) throw new Error('Unauthorized');
        await this.db.branch.delete({ where: {id: response.id} });
    }
}