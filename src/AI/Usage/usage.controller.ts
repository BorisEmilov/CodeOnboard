import { Request, Response } from "express";
import { UsageService } from "./usage.service.js";
import { AppError } from "../../AppError.js";

export class UsageController {

    constructor(
        private readonly usageService: UsageService
    ) { }

    getMyUsage = async (req: Request, res: Response) => {
        if (!req.user) return res.status(401).json({ msg: 'Not authenticated' });
        try {
            const usages = await this.usageService.getUserUsage(req.user.id);
            const totalCostUsd = await this.usageService.getTotalCost(req.user.id);
            const totalRequests = usages.reduce((acc, u) => acc + u.requests, 0);

            return res.status(200).json({ totalCostUsd, totalRequests, models: usages });
        } catch (error) {
            if (error instanceof AppError) return res.status(error.statusCode).json({ msg: error.message });
            return res.status(500).json({ msg: 'Internal server error' });
        }
    }
}
