import { Request, Response } from "express";
import { ProjectService } from "./project.service.js";
import { AppError } from "../AppError.js";
import { validate } from "../common.dto.js";
import { createProjectRequestSchema, projectIdParamsSchema, projectNameQuerySchema, repoOwnerQuerySchema } from "./project.dto.js";


export class ProjectController {

    constructor(
        private readonly projectService: ProjectService
    ) { }

    create = async (req: Request, res: Response) => {
        if (!req.user) return res.status(401).json({ msg: 'Not authenticated' });
        try {
            const { url, branch } = validate(createProjectRequestSchema, req.body);
            const response = await this.projectService.createProjectAndBranch(req.user.id, url, branch);

            return res.status(201).json(response);
        } catch (error) {
            if(error instanceof AppError) return res.status(error.statusCode).json({ msg: error.message });
            return res.status(500).json({ msg: 'Internal server error' });
        }
    }

    getProjectById = async (req: Request, res: Response) => {
        if (!req.user) return res.status(401).json({ msg: 'Not authenticated' });
        try {
            const { projectId } = validate(projectIdParamsSchema, req.params);
            const response = await this.projectService.getProject(req.user.id, projectId);

            return res.status(200).json(response);
        } catch (error) {
            if(error instanceof AppError) return res.status(error.statusCode).json({ msg: error.message });
            return res.status(500).json({ msg: 'Internal server error' });
        }
    }

    getProjectsByName = async (req: Request, res: Response) => {
        if (!req.user) return res.status(401).json({ msg: 'Not authenticated' });
        try {
            const { projectName, owner } = validate(projectNameQuerySchema, req.query);
            const response = await this.projectService.getProjectsByName(req.user.id, projectName, owner);

            return res.status(200).json(response);
        } catch (error) {
            if(error instanceof AppError) return res.status(error.statusCode).json({ msg: error.message });
            return res.status(500).json({ msg: 'Internal server error' });
        }
    }

    getAllOwnerRepos = async (req: Request, res: Response) => {
        if (!req.user) return res.status(401).json({ msg: 'Not authenticated' });
        try {
            const { owner } = validate(repoOwnerQuerySchema, req.query);
            const response = await this.projectService.getAllOwnerProjects(req.user.id, owner);

            return res.status(200).json(response);
        } catch (error) {
            if(error instanceof AppError) return res.status(error.statusCode).json({ msg: error.message });
            return res.status(500).json({ msg: 'Internal server error' });
        }
    }

    getAllUserProjects = async (req: Request, res: Response) => {
        if (!req.user) return res.status(401).json({ msg: 'Not authenticated' });
        try {
            const response = await this.projectService.getAllUserProjects(req.user.id);

            return res.status(200).json(response);
        } catch (error) {
            if(error instanceof AppError) return res.status(error.statusCode).json({ msg: error.message });
            return res.status(500).json({ msg: 'Internal server error' });
        }
    }

    delete = async (req: Request, res: Response) => {
        if (!req.user) return res.status(401).json({ msg: 'Not authenticated' });
        try {
            const { projectId } = validate(projectIdParamsSchema, req.params);
            await this.projectService.deleteProject(projectId, req.user.id);

            return res.status(200).json({ msg: 'Deleted' });
        } catch (error) {
            if(error instanceof AppError) return res.status(error.statusCode).json({ msg: error.message });
            return res.status(500).json({ msg: 'Internal server error' });
        }
    }
}
