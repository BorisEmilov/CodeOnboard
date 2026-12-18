
import {z} from 'zod';

export const listFilesShape = {
    projectId: z.uuid(),
    branchname: z.string().min(1).max(255)
}

export const listFilesSchema = z.object(listFilesShape);
export type listFilesDto = z.infer<typeof listFilesSchema>;

export const fileIdShape = {fileId: z.uuid()};
export const fileIdSchema = z.object(fileIdShape);
export type fileIdDto = z.infer<typeof fileIdSchema>;

