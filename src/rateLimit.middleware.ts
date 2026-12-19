import type { Request, Response, NextFunction, RequestHandler } from "express";
import { RedisService } from "./RedisService.js";

export function createRateLimit(redis: RedisService, opts: { name: string, limit: number, windowSeconds: number }): RequestHandler {
    return async (req: Request, res: Response, next: NextFunction) => {
        const who = req.user?.id ?? req.ip ?? 'unknown';
        const window = Math.floor(Date.now() / 1000 / opts.windowSeconds);
        const key = `ratelimit:${opts.name}:${who}:${window}`;

        let count: number;
        try {
            const [hits] = await redis.client.multi()
                .incr(key)
                .expire(key, opts.windowSeconds)
                .exec() as unknown as [number, number];
            count = Number(hits);
        } catch (e) {
            console.error('Rate limit unavailable', e);
            return next();
        }

        res.setHeader('RateLimit-Limit', opts.limit);
        res.setHeader('RateLimit-Remaining', Math.max(0, opts.limit - count));
        if (count > opts.limit) {
            const retryAfter = opts.windowSeconds - (Math.floor(Date.now() / 1000) % opts.windowSeconds);
            res.setHeader('Retry-After', retryAfter);
            res.status(429).json({ msg: 'Too many requests' });
            return;
        }
        next();
    };
}
