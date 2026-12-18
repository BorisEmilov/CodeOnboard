import { z } from 'zod'
import { branchNameSchema, uuidSchema } from '../common.dto.js';

export const createBranchRequestSchema = z.object({
    branch: branchNameSchema,
});
export type createBranchRequestDto = z.infer<typeof createBranchRequestSchema>;

export const branchQuerySchema = z.object({
    branch: branchNameSchema,
});
export type branchQueryDto = z.infer<typeof branchQuerySchema>;

export const branchIdParamsSchema = z.object({
    branchId: uuidSchema,
});
export type branchIdParamsDto = z.infer<typeof branchIdParamsSchema>;
