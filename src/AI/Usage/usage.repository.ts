import { ModelKind, Prisma } from "@prisma/client";
import { Usage } from "./usage.entity.js";
import { PrismaService } from "../../PrismaService.js";
import { AppError } from "../../AppError.js";

export interface IUsageRepository {
    createUsage(userId: string, model: string, kind: ModelKind): Promise<Usage>;
    getStoredUsage(userId: string, model: string): Promise<Usage>;
    getAllUsage(userId: string): Promise<Usage[]>;
    updateUsage(userId: string, model: string, cost: number, requests?: number): Promise<Usage>;
}

export class UsageRepository implements IUsageRepository {

    constructor(private readonly db: PrismaService){}

    async createUsage(userId: string, model: string, kind: ModelKind): Promise<Usage> {
        try {
            const usage = await this.db.usage.create({ data: { userId, model, kind } });
            return new Usage(usage);
        } catch (e) {
            if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
                throw new AppError(409, 'Usage already exists');
            }
            throw new AppError(500, 'Error creating usage');
        }
    }

    async getStoredUsage(userId: string, model: string): Promise<Usage> {
        const usage = await this.db.usage.findUnique({
            where: { userId_model: { userId, model } }
        });
        if (!usage) throw new AppError(404, 'Usage not found');
        return new Usage(usage);
    }

    async getAllUsage(userId: string): Promise<Usage[]> {
        const usages = await this.db.usage.findMany({
            where: { userId },
            orderBy: { costUsd: 'desc' }
        });
        return usages.map(u => new Usage(u));
    }

    async updateUsage(userId: string, model: string, cost: number, requests = 1): Promise<Usage> {
        try {
            const usage = await this.db.usage.update({
                where: { userId_model: { userId, model } },
                data: { costUsd: { increment: cost }, requests: { increment: requests } }
            });
            return new Usage(usage);
        } catch (e) {
            if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025") {
                throw new AppError(404, 'Usage not found');
            }
            throw new AppError(500, 'Error updating usage');
        }
    }
}
