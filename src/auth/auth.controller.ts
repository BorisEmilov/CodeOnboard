import { Router, json, type Request, type Response } from "express";
import { ZodError, type ZodType } from "zod";
import { AuthService, AuthError } from "./auth.service.js";
import { TokenError } from "./token.service.js";
import { registerSchema, loginSchema, refreshSchema } from "./auth.dto.js";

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
                const dto = schema.parse(req.body ?? {});
                res.status(status).json(await fn(dto));
            } catch (e) {
                if (e instanceof ZodError) {
                    res.status(400).json({ error: "Invalid body", issues: e.issues });
                } else if (e instanceof AuthError) {
                    res.status(e.status).json({ error: e.message });
                } else if (e instanceof TokenError) {
                    res.status(401).json({ error: e.message });
                } else {
                    console.error(e);
                    res.status(500).json({ error: "Internal server error" });
                }
            }
        };
    }
}
