import { z } from 'zod';

export const createFileSchema = z.object({
    language: z.string(),
    path: z.string(),
    fileName: z.string(),
    code: z.string(),
    sha: z.string(),

});
export type createFileDto = z.infer<typeof createFileSchema>;


export const updateFileSchema = z.object({
    code: z.string(),
    sha: z.string()
});
export type updateFileDto = z.infer<typeof updateFileSchema>;
