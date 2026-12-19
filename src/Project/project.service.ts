import { ModelKind } from "@prisma/client";
import { UsageService } from "../AI/Usage/usage.service.js";
import { Chuncks } from "../AI/RAG/chunks.js";
import { Embedder } from "../AI/RAG/embedder.js";
import { Tokenizer } from "../AI/RAG/tokenizer.js";
import { Branch } from "../Branch/branch.entity.js";
import { BranchRepository } from "../Branch/branch.repository.js";
import { createFileSchema } from "../File/file.dto.js";
import { File } from "../File/file.entity.js";
import { FileRepository } from "../File/file.repository.js";
import { GithubActions } from "../githubActions/github.actions.js";
import { SupabaseService } from "../SupabaseService.js";
import { createProjectSchema } from "./project.dto.js";
import { Project } from "./project.entity.js";
import { ProjectRepository } from "./project.repository.js";
import { AppError } from "../AppError.js";

export interface IProjectService {
    createProjectAndBranch(userId: string, url: string, branch: string): Promise<{
        project: Project, branch: Branch, files: number, success: number, failed: File[]
    }>;
    getProject(userId: string, projectId: string): Promise<Project>;
    getProjectsByName(userId: string, projectName: string, owner?: string): Promise<Project[]>;
    getAllOwnerProjects(userId: string, owner: string): Promise<Project[]>;
    getAllUserProjects(userId: string): Promise<Project[]>;
    deleteProject(projectId: string, userId: string): Promise<void>;
}


export class ProjectService implements IProjectService {
    constructor(
        private readonly projectRepo: ProjectRepository,
        private readonly branchRepo: BranchRepository,
        private readonly fileRepo: FileRepository,
        private readonly gitActions: GithubActions,
        private readonly chucnk: Chuncks,
        private readonly embedder: Embedder,
        private readonly tokenizer: Tokenizer,
        private readonly supabase: SupabaseService,
        private readonly usage: UsageService
    ) { }

    async createProjectAndBranch(userId: string, url: string, branch: string): Promise<{
        project: Project, branch: Branch, files: number, success: number, failed: File[]
    }> {
        const { owner, repo } = this.gitActions.parseUrl(url);

        const parsedProject = createProjectSchema.safeParse({ name: repo, repoOwner: owner });
        if (!parsedProject.success) throw new AppError(400, 'Invalid project data');

        const existingProject = await this.projectRepo.getProjectByRepo(userId, parsedProject.data.repoOwner, parsedProject.data.name);
        if(existingProject) throw new AppError(409, 'Project already exists');

        const loadedRepo = await this.gitActions.loadRepo({ owner, repo }, branch);

        const newProject = await this.projectRepo.createProject(parsedProject.data, userId);
        const newBranch = await this.branchRepo.createBranch(branch, newProject.id);

        let successfullUpload = 0;
        let failedFilesToUplad: File[] = [];

        for (const f of loadedRepo) {
            const dto = createFileSchema.safeParse({
                language: f.language,
                path: f.path,
                fileName: f.path.split('/').pop(),
                code: f.code,
                sha: f.sha
            });
            if (!dto.success) {
                failedFilesToUplad.push(f);
                continue;
            }
            try {
                const file = await this.fileRepo.createFile(dto.data, newBranch.id);

                // * supabase actions
                const chuncks = this.chucnk.chunkText(file.code, 1000, 250);

                let embeddings: number[][] = []
                for (const c of chuncks) {
                    const vector = await this.embedder.embed(c.text);
                    embeddings.push(vector)
                }
                if (embeddings.length) await this.usage.track({ userId, model: this.embedder.model, kind: ModelKind.embedding, costUsd: 0, requests: embeddings.length });

                if (embeddings.length !== chuncks.length) {
                    failedFilesToUplad.push(f);
                    continue;
                }

                const payload = chuncks.map((c, i) => ({
                    chunk_index: c.index,
                    content: c.text,
                    start_pos: c.start,
                    end_pos: c.end,
                    token_count: this.tokenizer.tokenize(c.text).tokensLength,
                    embedding: JSON.stringify(embeddings[i]),
                    embedding_model: this.embedder.model,
                }));

                const {error} = await this.supabase.rpc('document_chuncks', {
                    p_project_id: newProject.id,
                    p_document_id: file.id,
                    p_chunks: payload,
                    p_user_id: userId
                })
                if(error) {
                    failedFilesToUplad.push(f);
                    continue;
                }
            } catch {
                failedFilesToUplad.push(f);
                continue;
            }

            successfullUpload++;
        }

        return { 
            project: newProject, 
            branch: newBranch, 
            files: loadedRepo.length, 
            success: successfullUpload, 
            failed: failedFilesToUplad 
        };
    }

    async getProject(userId: string, projectId: string): Promise<Project> {
        return await this.projectRepo.getProject(userId, projectId);
    }

    async getProjectsByName(userId: string, projectName: string, owner?: string): Promise<Project[]> {
        if (owner) {
            const project = await this.projectRepo.getProjectByRepo(userId, owner, projectName);
            return project ? [project] : [];
        }
        return await this.projectRepo.getProjectsByName(userId, projectName);
    }

    async getAllOwnerProjects(userId: string, owner: string): Promise<Project[]> {
        return await this.projectRepo.getAllOwnerProjects(userId, owner);
    }

    async getAllUserProjects(userId: string): Promise<Project[]> {
        return await this.projectRepo.getAllUserProjects(userId);
    }

    async deleteProject(projectId: string, userId: string): Promise<void> {
        const fileIds = await this.projectRepo.deleteProject(projectId, userId);
        await this.supabase.deleteDocuments(fileIds, userId);
    }

}