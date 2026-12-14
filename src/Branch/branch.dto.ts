import { z } from 'zod'
import { branchNameSchema, uuidSchema } from '../common.dto.js';

// HTTP: POST /projects/:projectId/branches
export const createBranchRequestSchema = z.object({
    branch: branchNameSchema,
});
export type createBranchRequestDto = z.infer<typeof createBranchRequestSchema>;

// HTTP: query ?branch=<nombre>  (GET /projects/:projectId/files)
export const branchQuerySchema = z.object({
    branch: branchNameSchema,
});
export type branchQueryDto = z.infer<typeof branchQuerySchema>;

// HTTP: params con :branchId
export const branchIdParamsSchema = z.object({
    branchId: uuidSchema,
});
export type branchIdParamsDto = z.infer<typeof branchIdParamsSchema>;
