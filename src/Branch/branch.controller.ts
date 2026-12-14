import { Request, Response } from "express";
import { BranchService } from "./branch.service.js";
import { validate } from "../common.dto.js";
import { projectIdParamsSchema } from "../Project/project.dto.js";
import { branchIdParamsSchema, branchQuerySchema, createBranchRequestSchema } from "./branch.dto.js";
import { AppError } from "../AppError.js";


export class BranchController {
    constructor(
        private readonly branchService: BranchService
    ){}

    create = async (req: Request, res: Response) => {
        if (!req.user) return res.status(401).json({ msg: 'Not authenticated' });
        try {
            const { projectId } = validate(projectIdParamsSchema, req.params);
            const { branch } = validate(createBranchRequestSchema, req.body);

            const response = await this.branchService.newBranch(projectId, req.user.id, branch);

            return res.status(201).json(response);
        } catch (error) {
            if(error instanceof AppError) return res.status(error.statusCode).json({ msg: error.message });
            return res.status(500).json({ msg: 'Internal server error' });
        }
    }

    getBranch = async (req: Request, res: Response) => {
        if (!req.user) return res.status(401).json({ msg: 'Not authenticated' });
        try {
            const { branchId } = validate(branchIdParamsSchema, req.params);
            const response = await this.branchService.getBranchById(req.user.id, branchId);

            return res.status(200).json(response);

        } catch (error) {
            if(error instanceof AppError) return res.status(error.statusCode).json({ msg: error.message });
            return res.status(500).json({ msg: 'Internal server error' });
        }
    }

    getBranchFiles = async (req: Request, res: Response) => {
        if (!req.user) return res.status(401).json({ msg: 'Not authenticated' });
        try {
            const { branch } = validate(branchQuerySchema, req.query);
            const { projectId } = validate(projectIdParamsSchema, req.params);

            const response = await this.branchService.getAllBranchFiles(branch, projectId, req.user.id);

            return res.status(200).json(response);

        } catch (error) {
            if(error instanceof AppError) return res.status(error.statusCode).json({ msg: error.message });
            return res.status(500).json({ msg: 'Internal server error' });
        }
    }

    delete = async (req: Request, res: Response) => {
        if (!req.user) return res.status(401).json({ msg: 'Not authenticated' });
        try {
            const { branchId } = validate(branchIdParamsSchema, req.params);
            await this.branchService.deleteBranch(req.user.id, branchId);

            return res.status(200).json({ msg: 'Deleted' });
        } catch (error) {
            if(error instanceof AppError) return res.status(error.statusCode).json({ msg: error.message });
            return res.status(500).json({ msg: 'Internal server error' });
        }
    }
}
