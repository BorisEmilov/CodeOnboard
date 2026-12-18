import { z } from 'zod'
import { branchNameSchema, githubUrlSchema, uuidSchema } from '../common.dto.js';

export const createProjectSchema = z.object({
    name: z.string().min(1).max(100).regex(/^[\w.-]+$/),
    repoOwner: z.string().min(1).max(39).regex(/^[a-zA-Z0-9-]+$/),
});
export type createProjectDto = z.infer<typeof createProjectSchema>;

export const createProjectRequestSchema = z.object({
    url: githubUrlSchema,
    branch: branchNameSchema,
});
export type createProjectRequestDto = z.infer<typeof createProjectRequestSchema>;

export const projectIdParamsSchema = z.object({
    projectId: uuidSchema,
});
export type projectIdParamsDto = z.infer<typeof projectIdParamsSchema>;

export const projectNameQuerySchema = z.object({
    projectName: createProjectSchema.shape.name,
    owner: createProjectSchema.shape.repoOwner.optional(),
});
export type projectNameQueryDto = z.infer<typeof projectNameQuerySchema>;

export const repoOwnerQuerySchema = z.object({
    owner: createProjectSchema.shape.repoOwner,
});
export type repoOwnerQueryDto = z.infer<typeof repoOwnerQuerySchema>;
