import { PrismaService } from "../PrismaService.js";
import { createFileDto, updateFileDto } from "./file.dto.js";
import { File } from "./file.entity.js";
import { AppError } from "../AppError.js";



export interface IFileRepository {
    createFile(dto: createFileDto, branchId: string): Promise<File>
    findDocumentsByIds(ids: string[]): Promise<File[]>;
    getFileByPath(path: string, branchId: string, userOwnerId: string): Promise<File>;
    // getFileByName(name: string, branchId: string): Promise<File>;
    getFileById(id: string, userId: string): Promise<File>;
    updateCode(fileId: string, f: updateFileDto, userOwnerId: string): Promise<File>;
    deleteFile(fileId: string, userOwnerId: string): Promise<void>;
}

export class FileRepository implements IFileRepository {

    constructor(private readonly db: PrismaService) { }

    async createFile(dto: createFileDto, branchId: string): Promise<File> {
        const file = await this.db.file.create({ data: { ...dto, branchId } });
        if (!file) throw new AppError(500, 'Error creating file');
        return new File(file);
    }

    async findDocumentsByIds(ids: string[]): Promise<File[]> {
        const files = await this.db.file.findMany({
            where: { id: { in: ids } }
        });
        return files.map(f => new File(f));
    }

    async updateCode(fileId: string, f: updateFileDto, userOwnerId: string): Promise<File> {
        const res = await this.db.file.findUnique({
            where: { id: fileId },
            include: { branch: { select: { project: { select: { userId: true } } } } }
        });

        if (!res) throw new AppError(404, 'File not found');
        if (res.branch.project.userId !== userOwnerId) throw new AppError(403, 'Forbidden');

        const file = await this.db.file.update({
            where: { id: res.id },
            data: { code: f.code, sha: f.sha }
        })

        return new File(file);
    }

    async getFileById(id: string, userId: string): Promise<File> {
        const res = await this.db.file.findFirst({
            where: {id},
            include: {branch: {select: {project: {select: {userId: true}}}}}
        });
        if(!res) throw new AppError(404, 'File not found');
        if(res.branch.project.userId !== userId) throw new AppError(403, 'Forbidden');
        const {branch, ...file} = res;
        return new File(file);
    }

    async getFileByPath(path: string, branchId: string, userOwnerId: string): Promise<File> {
        const res = await this.db.file.findUnique({
            where: { branchId_path: { branchId, path } },
            include: { branch: { select: { project: { select: { userId: true } } } } }
        });

        if (!res) throw new AppError(404, 'File not found');
        if (res.branch.project.userId !== userOwnerId) throw new AppError(403, 'Forbidden');

        const { branch, ...file } = res;
        return new File(file);
    }

    async deleteFile(fileId: string, userOwnerId: string): Promise<void> {
        const res = await this.db.file.findUnique({
            where: { id: fileId },
            include: { branch: { select: { project: { select: { userId: true } } } } }
        });
        if (!res) throw new AppError(404, 'File not found');
        if (res.branch.project.userId !== userOwnerId) throw new AppError(403, 'Forbidden');
        await this.db.file.delete({
            where: { id: res.id }
        });
    }
}