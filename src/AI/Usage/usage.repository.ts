import { ModelKind } from "@prisma/client";
import { Usage } from "./usage.entity.js";
import { PrismaService } from "../../PrismaService.js";

export interface IUsageRepository {
    createUsage(userId: string, model: string, kind: ModelKind): Promise<Usage>;
    getStoredUsage(userId: string, model: string): Promise<Usage>;
    getAllUsage(userId: string): Promise<Usage[]>;
    updateUsage(userId: string, model: string, cost: number): Promise<Usage>;
}

export class UsageRepository implements IUsageRepository {

    constructor(private readonly db: PrismaService){}
}