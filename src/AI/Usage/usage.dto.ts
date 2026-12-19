import { z } from 'zod'
import { ModelKind } from '@prisma/client';

export const createUsageSchema = z.object({
    model: z.string().trim().min(1).max(100),
    kind: z.enum(ModelKind),
});
export type createUsageDto = z.infer<typeof createUsageSchema>;

export const updateUsageSchema = z.object({
    model: z.string().trim().min(1).max(100),
    costUsd: z.number().nonnegative().finite(),
});
export type updateUsageDto = z.infer<typeof updateUsageSchema>;

export const recordUsageSchema = createUsageSchema.extend({
    userId: z.uuid(),
    costUsd: z.number().nonnegative().finite(),
    requests: z.number().int().min(1).max(100_000).default(1),
});
export type recordUsageDto = Omit<z.input<typeof recordUsageSchema>, "userId">;
