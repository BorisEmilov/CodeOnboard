import type { Request, Response, NextFunction, RequestHandler } from "express";
import { UserRoles } from "@prisma/client";
import { TokenService } from "./token.service.js";

declare global {
    namespace Express {
        interface Request {
            user?: { id: string; role: UserRoles };
        }
    }
}

// Uso: router.get("/projects", auth, handler)  ->  req.user.id / req.user.role
export function createAuthMiddleware(tokens: TokenService): RequestHandler {
    return (req: Request, res: Response, next: NextFunction) => {
        const header = req.headers.authorization;
        if (!header?.startsWith("Bearer ")) {
            res.status(401).json({ error: "Missing access token" });
            return;
        }
        try {
            const payload = tokens.verifyAccess(header.slice(7));
            req.user = { id: payload.sub, role: payload.role };
            next();
        } catch {
            res.status(401).json({ error: "Invalid or expired access token" });
        }
    };
}
