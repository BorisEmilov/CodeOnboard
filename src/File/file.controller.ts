import { Request, Response } from "express";
import { FileService } from "./file.service.js";
import { AppError } from "../AppError.js";
import { validate } from "../common.dto.js";
import { createFilesRequestSchema, fileIdParamsSchema, updateFilesRequestSchema } from "./file.dto.js";
import { branchIdParamsSchema } from "../Branch/branch.dto.js";
import { projectIdParamsSchema } from "../Project/project.dto.js";


export class FileController {
    constructor(
        private readonly fileService: FileService
    ){}

    create = async (req: Request, res: Response) => {
        if (!req.user) return res.status(401).json({ msg: 'Not authenticated' });

        try {
            const {url} = validate(createFilesRequestSchema, req.body);
            const {branchId} = validate(branchIdParamsSchema, req.params);

            const response = await this.fileService.createFile(req.user.id, url, branchId);

            return res.status(201).json(response)
        } catch (error) {
            if(error instanceof AppError) return res.status(error.statusCode).json({ msg: error.message });
            return res.status(500).json({ msg: 'Internal server error' });
        }
    }

    update = async (req: Request, res: Response) => {
        if (!req.user) return res.status(401).json({ msg: 'Not authenticated' });

        try {
            const {url, branch} = validate(updateFilesRequestSchema, req.body);
            const {projectId} = validate(projectIdParamsSchema, req.params);

            const response = await this.fileService.updateFiles(
                req.user.id,
                url,
                branch,
                projectId
            );

            return res.status(200).json(response);

        } catch (error) {
            if(error instanceof AppError) return res.status(error.statusCode).json({ msg: error.message });
            return res.status(500).json({ msg: 'Internal server error' });
        }
    }

    getById = async (req: Request, res: Response) => {
        if (!req.user) return res.status(401).json({ msg: 'Not authenticated' });
        try {
            const { fileId } = validate(fileIdParamsSchema, req.params);
            const response = await this.fileService.getFileById(fileId, req.user.id);

            return res.status(200).json(response);
        } catch (error) {
            if(error instanceof AppError) return res.status(error.statusCode).json({ msg: error.message });
            return res.status(500).json({ msg: 'Internal server error' });
        }
    }

    delete = async (req: Request, res: Response) => {
        if (!req.user) return res.status(401).json({ msg: 'Not authenticated' });
        try {
            const { fileId } = validate(fileIdParamsSchema, req.params);
            await this.fileService.deleteFile(fileId, req.user.id);
            return res.status(200).json({ msg: 'Deleted' });
        } catch (error) {
            if(error instanceof AppError) return res.status(error.statusCode).json({ msg: error.message });
            return res.status(500).json({ msg: 'Internal server error' });
        }
    }
}