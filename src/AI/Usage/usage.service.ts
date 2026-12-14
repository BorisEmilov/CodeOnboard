import { RedisService } from "../../RedisService.js";
import { UsageRepository } from "./usage.repository.js";
import { Usage } from "./usage.entity.js";
import { AppError } from "../../AppError.js";
import { validate } from "../../common.dto.js";
import { recordUsageDto, recordUsageSchema } from "./usage.dto.js";

export type UsageRecord = recordUsageDto & { userId: string };

export interface IUsageService {
    recordUsage(record: UsageRecord): Promise<Usage>;
    getUserUsage(userId: string): Promise<Usage[]>;
    getTotalCost(userId: string): Promise<number>;
}

export class UsageService implements IUsageService {

    private readonly TOTAL_TTL = 300; // 5 min

    constructor(
        private readonly usageRepo: UsageRepository,
        private readonly redis: RedisService
    ){}

    private totalKey(userId: string) {
        return `usage:total:${userId}`;
    }

    async recordUsage(record: UsageRecord): Promise<Usage> {
        const { model, kind, costUsd } = validate(recordUsageSchema, record);

        let usage: Usage;
        try {
            usage = await this.usageRepo.updateUsage(record.userId, model, costUsd);
        } catch (e) {
            if (!(e instanceof AppError) || e.statusCode !== 404) throw e;
            try {
                await this.usageRepo.createUsage(record.userId, model, kind);
            } catch (err) {
                if (!(err instanceof AppError) || err.statusCode !== 409) throw err;
            }
            usage = await this.usageRepo.updateUsage(record.userId, model, costUsd);
        }

        await this.redis.del(this.totalKey(record.userId));
        return usage;
    }

    async getUserUsage(userId: string): Promise<Usage[]> {
        return await this.usageRepo.getAllUsage(userId);
    }

    async getTotalCost(userId: string): Promise<number> {
        const cached = await this.redis.get<number>(this.totalKey(userId));
        if (cached !== null) return cached;

        const usages = await this.usageRepo.getAllUsage(userId);
        const total = usages.reduce((acc, u) => acc + u.costUsd, 0);
        await this.redis.set(this.totalKey(userId), total, this.TOTAL_TTL);
        return total;
    }
}