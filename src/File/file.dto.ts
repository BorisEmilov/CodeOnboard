import { z } from 'zod';
import { branchNameSchema, githubUrlSchema, uuidSchema } from '../common.dto.js';

// sha de git: 40 hex (SHA-1) o 64 hex (repos SHA-256)
const gitShaSchema = z.string().regex(/^([a-f0-9]{40}|[a-f0-9]{64})$/);

// Persistencia: datos de un archivo cargado desde GitHub
export const createFileSchema = z.object({
    language: z.string().min(1).max(50),
    path: z.string().min(1).max(4096),
    fileName: z.string().min(1).max(255),
    code: z.string().max(200_000),          // listFiles ya filtra < 200 KB
    sha: gitShaSchema,
});
export type createFileDto = z.infer<typeof createFileSchema>;

export const updateFileSchema = z.object({
    code: z.string().max(200_000),
    sha: gitShaSchema,
});
export type updateFileDto = z.infer<typeof updateFileSchema>;

// HTTP: POST /branches/:branchId/files
export const createFilesRequestSchema = z.object({
    url: githubUrlSchema,
});
export type createFilesRequestDto = z.infer<typeof createFilesRequestSchema>;

// HTTP: PUT /projects/:projectId/files
export const updateFilesRequestSchema = z.object({
    url: githubUrlSchema,
    branch: branchNameSchema,
});
export type updateFilesRequestDto = z.infer<typeof updateFilesRequestSchema>;

// HTTP: params con :fileId
export const fileIdParamsSchema = z.object({
    fileId: uuidSchema,
});
export type fileIdParamsDto = z.infer<typeof fileIdParamsSchema>;
