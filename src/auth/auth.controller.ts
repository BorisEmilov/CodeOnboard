import { Router, json, type Request, type Response } from "express";
import { type ZodType } from "zod";
import { validate } from "../common.dto.js";
import { AuthService } from "./auth.service.js";
import { registerSchema, loginSchema, refreshSchema } from "./auth.dto.js";
import { AppError } from "../AppError.js";

// Montar con: app.use("/auth", new AuthController(authService).router)
export class AuthController {
    readonly router = Router();

    constructor(private readonly auth: AuthService) {
        this.router.use(json());
        this.router.post("/register", this.handle(registerSchema, (dto) => this.auth.register(dto), 201));
        this.router.post("/login", this.handle(loginSchema, (dto) => this.auth.login(dto)));
        this.router.post("/refresh", this.handle(refreshSchema, (dto) => this.auth.refresh(dto.refreshToken)));
    }

    private handle<T>(schema: ZodType<T>, fn: (dto: T) => Promise<unknown>, status = 200) {
        return async (req: Request, res: Response) => {
            try {
                const dto = validate(schema, req.body);
                res.status(status).json(await fn(dto));
            } catch (e) {
                if (e instanceof AppError) {
                    res.status(e.statusCode).json({ msg: e.message });
                } else {
                    console.error(e);
                    res.status(500).json({ msg: "Internal server error" });
                }
            }
        };
    }
}
