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

// Registro de una llamada a un modelo (lo que se suma al acumulado)
export const recordUsageSchema = createUsageSchema.extend({
    userId: z.uuid(),
    costUsd: z.number().nonnegative().finite(),
});
export type recordUsageDto = Omit<z.infer<typeof recordUsageSchema>, "userId">;
