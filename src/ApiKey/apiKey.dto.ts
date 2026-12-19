import { z } from 'zod';
import { uuidSchema } from '../common.dto.js';

export const createApiKeySchema = z.object({
    name: z.string().trim().min(1).max(100),
    expiresInDays: z.number().int().min(1).max(365).optional(),
});
export type createApiKeyDto = z.infer<typeof createApiKeySchema>;

export const apiKeyIdParamsSchema = z.object({
    apiKeyId: uuidSchema,
});
export type apiKeyIdParamsDto = z.infer<typeof apiKeyIdParamsSchema>;
