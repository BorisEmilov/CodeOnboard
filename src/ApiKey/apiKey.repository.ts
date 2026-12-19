import { UserRoles } from "@prisma/client";
import { PrismaService } from "../PrismaService.js";
import { AppError } from "../AppError.js";
import { ApiKey } from "./apiKey.entity.js";

const publicFields = {
    id: true, name: true, prefix: true, lastUsedAt: true,
    expiresAt: true, revokedAt: true, createdAt: true, userId: true
} as const;

export interface IApiKeyRepository {
    createApiKey(userId: string, name: string, prefix: string, keyHash: string, expiresAt: Date | null): Promise<ApiKey>;
    countActive(userId: string): Promise<number>;
    getAllUserApiKeys(userId: string): Promise<ApiKey[]>;
    findActiveByHash(keyHash: string): Promise<{ apiKey: ApiKey, role: UserRoles } | null>;
    touch(id: string): Promise<void>;
    revokeApiKey(userId: string, apiKeyId: string): Promise<void>;
}

export class ApiKeyRepository implements IApiKeyRepository {
    constructor(private readonly db: PrismaService) { }

    async createApiKey(userId: string, name: string, prefix: string, keyHash: string, expiresAt: Date | null): Promise<ApiKey> {
        const apiKey = await this.db.apiKey.create({
            data: { userId, name, prefix, keyHash, expiresAt },
            select: publicFields
        });
        return new ApiKey(apiKey);
    }

    async countActive(userId: string): Promise<number> {
        return await this.db.apiKey.count({
            where: { userId, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }
        });
    }

    async getAllUserApiKeys(userId: string): Promise<ApiKey[]> {
        const apiKeys = await this.db.apiKey.findMany({
            where: { userId },
            select: publicFields,
            orderBy: { createdAt: 'desc' }
        });
        return apiKeys.map(k => new ApiKey(k));
    }

    async findActiveByHash(keyHash: string): Promise<{ apiKey: ApiKey, role: UserRoles } | null> {
        const res = await this.db.apiKey.findUnique({
            where: { keyHash },
            select: { ...publicFields, user: { select: { role: true } } }
        });
        if (!res || res.revokedAt) return null;
        if (res.expiresAt && res.expiresAt <= new Date()) return null;
        const { user, ...apiKey } = res;
        return { apiKey: new ApiKey(apiKey), role: user.role };
    }

    async touch(id: string): Promise<void> {
        await this.db.apiKey.update({ where: { id }, data: { lastUsedAt: new Date() } });
    }

    async revokeApiKey(userId: string, apiKeyId: string): Promise<void> {
        const apiKey = await this.db.apiKey.findUnique({ where: { id: apiKeyId }, select: { userId: true, revokedAt: true } });
        if (!apiKey) throw new AppError(404, 'API key not found');
        if (apiKey.userId !== userId) throw new AppError(403, 'Forbidden');
        if (apiKey.revokedAt) return;
        await this.db.apiKey.update({ where: { id: apiKeyId }, data: { revokedAt: new Date() } });
    }
}
