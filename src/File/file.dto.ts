import { z } from 'zod';
import { branchNameSchema, githubUrlSchema, uuidSchema } from '../common.dto.js';

const gitShaSchema = z.string().regex(/^([a-f0-9]{40}|[a-f0-9]{64})$/);

export const createFileSchema = z.object({
    language: z.string().min(1).max(50),
    path: z.string().min(1).max(4096),
    fileName: z.string().min(1).max(255),
    code: z.string().max(200_000),
    sha: gitShaSchema,
});
export type createFileDto = z.infer<typeof createFileSchema>;

export const updateFileSchema = z.object({
    code: z.string().max(200_000),
    sha: gitShaSchema,
});
export type updateFileDto = z.infer<typeof updateFileSchema>;

export const createFilesRequestSchema = z.object({
    url: githubUrlSchema,
});
export type createFilesRequestDto = z.infer<typeof createFilesRequestSchema>;

export const updateFilesRequestSchema = z.object({
    url: githubUrlSchema,
    branch: branchNameSchema,
});
export type updateFilesRequestDto = z.infer<typeof updateFilesRequestSchema>;

export const fileIdParamsSchema = z.object({
    fileId: uuidSchema,
});
export type fileIdParamsDto = z.infer<typeof fileIdParamsSchema>;
