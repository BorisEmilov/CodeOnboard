import { Request, Response } from "express";
import { ApiKeyService } from "./apiKey.service.js";
import { AppError } from "../AppError.js";
import { validate } from "../common.dto.js";
import { apiKeyIdParamsSchema, createApiKeySchema } from "./apiKey.dto.js";

export class ApiKeyController {

    constructor(
        private readonly apiKeyService: ApiKeyService
    ) { }

    create = async (req: Request, res: Response) => {
        if (!req.user) return res.status(401).json({ msg: 'Not authenticated' });
        try {
            const dto = validate(createApiKeySchema, req.body);
            const { apiKey, key } = await this.apiKeyService.create(req.user.id, dto);

            return res.status(201).json({ ...apiKey, key });
        } catch (error) {
            if (error instanceof AppError) return res.status(error.statusCode).json({ msg: error.message });
            return res.status(500).json({ msg: 'Internal server error' });
        }
    }

    list = async (req: Request, res: Response) => {
        if (!req.user) return res.status(401).json({ msg: 'Not authenticated' });
        try {
            return res.status(200).json(await this.apiKeyService.list(req.user.id));
        } catch (error) {
            if (error instanceof AppError) return res.status(error.statusCode).json({ msg: error.message });
            return res.status(500).json({ msg: 'Internal server error' });
        }
    }

    revoke = async (req: Request, res: Response) => {
        if (!req.user) return res.status(401).json({ msg: 'Not authenticated' });
        try {
            const { apiKeyId } = validate(apiKeyIdParamsSchema, req.params);
            await this.apiKeyService.revoke(req.user.id, apiKeyId);

            return res.status(200).json({ msg: 'Revoked' });
        } catch (error) {
            if (error instanceof AppError) return res.status(error.statusCode).json({ msg: error.message });
            return res.status(500).json({ msg: 'Internal server error' });
        }
    }
}
