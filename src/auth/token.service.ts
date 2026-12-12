import "dotenv/config";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import { UserRoles } from "@prisma/client";
import { RedisService } from "../RedisService.js";

export interface AccessPayload {
    sub: string;
    role: UserRoles;
}

interface RefreshPayload {
    sub: string;
    jti: string;
}

export interface TokenPair {
    accessToken: string;
    refreshToken: string;
}

export class TokenError extends Error {}

// Refresh tokens en Redis: refresh:<userId>:<jti> -> "1" con TTL = vida del token.
// Si el token no está en Redis, está revocado o ya se usó.
export class TokenService {
    private readonly accessSecret: string;
    private readonly refreshSecret: string;

    constructor(
        private readonly redis: RedisService,
        private readonly accessTtl = Number(process.env.JWT_ACCESS_TTL ?? 900),       // 15 min
        private readonly refreshTtl = Number(process.env.JWT_REFRESH_TTL ?? 604800),  // 7 días
    ) {
        const a = process.env.JWT_ACCESS_SECRET, r = process.env.JWT_REFRESH_SECRET;
        if (!a || !r) throw new Error("JWT_ACCESS_SECRET y JWT_REFRESH_SECRET deben estar definidas");
        if (a === r) throw new Error("JWT_ACCESS_SECRET y JWT_REFRESH_SECRET deben ser distintas");
        this.accessSecret = a;
        this.refreshSecret = r;
    }

    private key(userId: string, jti: string) {
        return `refresh:${userId}:${jti}`;
    }

    async issue(userId: string, role: UserRoles): Promise<TokenPair> {
        const jti = randomUUID();
        const accessToken = jwt.sign({ role } satisfies Omit<AccessPayload, "sub">, this.accessSecret, {
            subject: userId, expiresIn: this.accessTtl, algorithm: "HS256",
        });
        const refreshToken = jwt.sign({}, this.refreshSecret, {
            subject: userId, jwtid: jti, expiresIn: this.refreshTtl, algorithm: "HS256",
        });
        await this.redis.client.set(this.key(userId, jti), "1", { EX: this.refreshTtl });
        return { accessToken, refreshToken };
    }

    verifyAccess(token: string): AccessPayload {
        try {
            const p = jwt.verify(token, this.accessSecret, { algorithms: ["HS256"] }) as jwt.JwtPayload;
            if (typeof p.sub !== "string" || !p.role) throw new TokenError("Invalid token");
            return { sub: p.sub, role: p.role as UserRoles };
        } catch {
            throw new TokenError("Invalid or expired access token");
        }
    }

    // Valida el refresh token y lo consume (rotación): solo se puede usar una vez.
    async consumeRefresh(token: string): Promise<string> {
        let p: RefreshPayload;
        try {
            const d = jwt.verify(token, this.refreshSecret, { algorithms: ["HS256"] }) as jwt.JwtPayload;
            if (typeof d.sub !== "string" || typeof d.jti !== "string") throw new Error();
            p = { sub: d.sub, jti: d.jti };
        } catch {
            throw new TokenError("Invalid or expired refresh token");
        }

        const deleted = await this.redis.client.del(this.key(p.sub, p.jti));
        if (deleted === 0) {
            // Firma válida pero ya no está en Redis: alguien lo reutilizó.
            // Se cierran todas las sesiones del usuario por seguridad.
            await this.revokeAll(p.sub);
            throw new TokenError("Refresh token reused or revoked");
        }
        return p.sub;
    }

    async revokeAll(userId: string): Promise<void> {
        for await (const keys of this.redis.client.scanIterator({ MATCH: `refresh:${userId}:*`, COUNT: 100 })) {
            if (keys.length) await this.redis.client.del(keys);
        }
    }
}
