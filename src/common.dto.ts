import { z, type ZodType } from "zod";
import { AppError } from "./AppError.js";

export const uuidSchema = z.uuid();

export const githubUrlSchema = z.string().trim().min(1).max(300);

export const branchNameSchema = z
    .string()
    .trim()
    .min(1)
    .max(255)
    .regex(/^(?!\/|.*\/$|.*\.\.|.*\/\/)[^\s~^:?*[\\]+$/, "Invalid branch name");

export function validate<T>(schema: ZodType<T>, data: unknown): T {
    const result = schema.safeParse(data);
    if (!result.success) {
        const issue = result.error.issues[0];
        const field = issue?.path.join(".");
        throw new AppError(400, field ? `Invalid ${field}` : "Invalid request data");
    }
    return result.data;
}
