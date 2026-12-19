import type { Request, Response, NextFunction, RequestHandler } from "express";
import { UserRoles } from "@prisma/client";
import { TokenService } from "./token.service.js";
import { API_KEY_PREFIX, ApiKeyService } from "../ApiKey/apiKey.service.js";

declare global {
    namespace Express {
        interface Request {
            user?: { id: string; role: UserRoles };
        }
    }
}

export function createAuthMiddleware(tokens: TokenService): RequestHandler {
    return (req: Request, res: Response, next: NextFunction) => {
        const header = req.headers.authorization;
        if (!header?.startsWith("Bearer ")) {
            res.status(401).json({ msg: "Missing access token" });
            return;
        }
        try {
            const payload = tokens.verifyAccess(header.slice(7));
            req.user = { id: payload.sub, role: payload.role };
            next();
        } catch {
            res.status(401).json({ msg: "Invalid or expired access token" });
        }
    };
}

export function createApiKeyOrTokenMiddleware(tokens: TokenService, apiKeys: ApiKeyService): RequestHandler {
    return async (req: Request, res: Response, next: NextFunction) => {
        const header = req.headers.authorization;
        if (!header?.startsWith("Bearer ")) {
            res.status(401).json({ msg: "Missing API key or access token" });
            return;
        }
        const credential = header.slice(7);

        if (credential.startsWith(API_KEY_PREFIX)) {
            try {
                const { userId, role } = await apiKeys.verify(credential);
                req.user = { id: userId, role };
                next();
            } catch {
                res.status(401).json({ msg: "Invalid API key" });
            }
            return;
        }

        try {
            const payload = tokens.verifyAccess(credential);
            req.user = { id: payload.sub, role: payload.role };
            next();
        } catch {
            res.status(401).json({ msg: "Invalid or expired access token" });
        }
    };
}
