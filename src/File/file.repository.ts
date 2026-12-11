import { PrismaService } from "../PrismaService.js";
import { createFileDto, createFileSchema, updateFileDto, updateFileSchema } from "./file.dtos.js";
import { File } from "./file.entity.js";



export interface IFileRepository {
    createFile(dto: createFileDto, branchId: string): Promise<File>
    findDocumentsByIds(ids: string[]): Promise<File[]>;
    getFileByPath(path: string, branchId: string, userOwnerId: string): Promise<File>;
    // getFileByName(name: string, branchId: string): Promise<File>;
    updateCode(fileId: string, f: updateFileDto, userOwnerId: string): Promise<File>;
    deleteFile(fileId: string, userOwnerId: string): Promise<void>;
}

export class FileRepository implements IFileRepository {

    constructor(private readonly db: PrismaService) { }

    async createFile(dto: createFileDto, branchId: string): Promise<File> {

        const parsedData = createFileSchema.safeParse(dto);
        if(!parsedData.success) throw new Error('Error in data format');
        const file = await this.db.file.create({ data: { ...parsedData.data, branchId } });
        if (!file) throw new Error();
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

        if (!res) throw new Error(`File not found: ${fileId}`);
        if (res.branch.project.userId !== userOwnerId) throw new Error('Forbidden: the file does not belong to this user');

        const fileData = updateFileSchema.safeParse({ code: f.code, sha: f.sha });
        if (!fileData.success) throw new Error('Data format error on update file fields')

        const file = await this.db.file.update({
            where: { id: res.id },
            data: fileData.data
        })

        return new File(file);
    }

    async getFileByPath(path: string, branchId: string, userOwnerId: string): Promise<File> {
        const res = await this.db.file.findUnique({
            where: { branchId_path: { branchId, path } },
            include: { branch: { select: { project: { select: { userId: true } } } } }
        });

        if (!res) throw new Error(`File not found: ${path}`);
        if (res.branch.project.userId !== userOwnerId) throw new Error('Forbidden: the file does not belong to this user');

        const { branch, ...file } = res;
        return new File(file);
    }

    async deleteFile(fileId: string, userOwnerId: string): Promise<void> {
        const res = await this.db.file.findUnique({
            where: { id: fileId },
            include: { branch: { select: { project: { select: { userId: true } } } } }
        });
        if (!res) throw new Error(`File not found: ${fileId}`);
        if (res.branch.project.userId !== userOwnerId) throw new Error('Forbidden: the file does not belong to this user');
        await this.db.file.delete({
            where: { id: res.id }
        });
    }
}