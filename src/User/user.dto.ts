import { z } from 'zod'

export const createUserSchema = z.object({
    name: z.string().trim().min(2).max(120),
    lastname: z.string().trim().min(2).max(120),
    email: z.email().max(254),
});
export type createUserDto = z.infer<typeof createUserSchema>;
