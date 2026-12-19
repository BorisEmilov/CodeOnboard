import { createHash, randomBytes } from "node:crypto";
import { UserRoles } from "@prisma/client";
import { AppError } from "../AppError.js";
import { ApiKey } from "./apiKey.entity.js";
import { ApiKeyRepository } from "./apiKey.repository.js";
import { createApiKeyDto } from "./apiKey.dto.js";

export const API_KEY_PREFIX = 'cok_';

export interface IApiKeyService {
    create(userId: string, dto: createApiKeyDto): Promise<{ apiKey: ApiKey, key: string }>;
    list(userId: string): Promise<ApiKey[]>;
    revoke(userId: string, apiKeyId: string): Promise<void>;
    verify(key: string): Promise<{ userId: string, role: UserRoles }>;
}

export class ApiKeyService implements IApiKeyService {

    private readonly MAX_ACTIVE_KEYS = 10;
    private readonly TOUCH_INTERVAL_MS = 60_000;

    constructor(private readonly apiKeyRepo: ApiKeyRepository) { }

    private hash(key: string): string {
        return createHash('sha256').update(key).digest('hex');
    }

    async create(userId: string, dto: createApiKeyDto): Promise<{ apiKey: ApiKey, key: string }> {
        if (await this.apiKeyRepo.countActive(userId) >= this.MAX_ACTIVE_KEYS) {
            throw new AppError(409, 'Too many active API keys');
        }

        const key = API_KEY_PREFIX + randomBytes(32).toString('base64url');
        const expiresAt = dto.expiresInDays ? new Date(Date.now() + dto.expiresInDays * 86_400_000) : null;
        const apiKey = await this.apiKeyRepo.createApiKey(userId, dto.name, key.slice(0, 12), this.hash(key), expiresAt);

        return { apiKey, key };
    }

    async list(userId: string): Promise<ApiKey[]> {
        return await this.apiKeyRepo.getAllUserApiKeys(userId);
    }

    async revoke(userId: string, apiKeyId: string): Promise<void> {
        await this.apiKeyRepo.revokeApiKey(userId, apiKeyId);
    }

    async verify(key: string): Promise<{ userId: string, role: UserRoles }> {
        if (!key.startsWith(API_KEY_PREFIX) || key.length > 100) throw new AppError(401, 'Invalid API key');

        const found = await this.apiKeyRepo.findActiveByHash(this.hash(key));
        if (!found) throw new AppError(401, 'Invalid API key');

        const last = found.apiKey.lastUsedAt?.getTime() ?? 0;
        if (Date.now() - last > this.TOUCH_INTERVAL_MS) {
            this.apiKeyRepo.touch(found.apiKey.id).catch(e => console.error('API key touch failed', e));
        }

        return { userId: found.apiKey.userId, role: found.role };
    }
}
