import { z } from "zod";
import { createUserSchema } from "../User/user.dto.js";

export const registerSchema = createUserSchema.extend({
    password: z.string().min(8).max(128),
});
export type registerDto = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
    email: z.email(),
    password: z.string().min(1).max(128),
});
export type loginDto = z.infer<typeof loginSchema>;

export const refreshSchema = z.object({
    refreshToken: z.string().min(1),
});
export type refreshDto = z.infer<typeof refreshSchema>;
