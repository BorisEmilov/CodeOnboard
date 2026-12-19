import { ModelKind } from "@prisma/client";
import { UsageService } from "../AI/Usage/usage.service.js";
import { Chuncks } from "../AI/RAG/chunks.js"
import { Embedder } from "../AI/RAG/embedder.js"
import { Tokenizer } from "../AI/RAG/tokenizer.js"
import { createFileSchema } from "../File/file.dto.js"
import { File } from "../File/file.entity.js"
import { FileRepository } from "../File/file.repository.js"
import { GithubActions } from "../githubActions/github.actions.js"
import { Project } from "../Project/project.entity.js"
import { ProjectRepository } from "../Project/project.repository.js"
import { SupabaseService } from "../SupabaseService.js"
import { Branch } from "./branch.entity.js"
import { BranchRepository } from "./branch.repository.js"
import { AppError } from "../AppError.js";


export interface IBranchService {
    newBranch(projectId: string, userId: string, branch: string): Promise<{
        project: Project, branch: Branch, files: number, success: number
    }>;
    getAllBranchFiles(branchName: string, projectId: string, userId: string): Promise<{id: string, files: File[]}>;
    getBranchById(userId: string, branchId: string): Promise<Branch>;
    deleteBranch(userId: string, branchId: string): Promise<void>;
}

export class BranchService implements IBranchService {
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

    async newBranch(projectId: string, userId: string, branch: string): Promise<{
        project: Project, branch: Branch, files: number, success: number, failed: File[]
    }> {
        const project = await this.projectRepo.getProject(userId, projectId);
        if (!project) throw new AppError(404, 'Project not found');

        if (await this.branchRepo.getBranchByName(userId, project.id, branch)) throw new AppError(409, 'Branch already exists');

        const loadedRepo = await this.gitActions.loadRepo({
            owner: project.repoOwner,
            repo: project.name
        }, branch);

        const newBranch = await this.branchRepo.createBranch(branch, project.id)
        let successfullUpload = 0
        let failedFilesToUplad: File[] = [];

        for (const f of loadedRepo) {

            const dto = createFileSchema.safeParse({
                language: f.language,
                path: f.path,
                fileName: f.path.split('/').pop(),
                code: f.code,
                sha: f.sha
            });
            if (!dto.success) continue;

            try {
                const newFile = await this.fileRepo.createFile(dto.data, newBranch.id);

                const chuncks = this.chucnk.chunkText(newFile.code, 1000, 250);

                let embeddings: number[][] = []
                for (const c of chuncks) {
                    const vector = await this.embedder.embed(c.text);
                    embeddings.push(vector)
                }
                if (embeddings.length) await this.usage.track({ userId, model: this.embedder.model, kind: ModelKind.embedding, costUsd: 0, requests: embeddings.length });

                if (embeddings.length !== chuncks.length) {
                    failedFilesToUplad.push(newFile);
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

                const { error } = await this.supabase.rpc('document_chuncks', {
                    p_project_id: project.id,
                    p_document_id: newFile.id,
                    p_chunks: payload,
                    p_user_id: userId
                });

                if (error) {
                    failedFilesToUplad.push(newFile);
                    continue;
                }

            } catch {
                failedFilesToUplad.push(f);
                continue;
            }

            successfullUpload++;
        }

        return { 
            project: project, 
            branch: newBranch, 
            files: loadedRepo.length, 
            success: successfullUpload,
            failed: failedFilesToUplad 
        };
    }

    async getAllBranchFiles(branchName: string, projectId: string, userId: string): Promise<{id: string, files: File[]}> {
        return await this.branchRepo.getAllBranchFiles(branchName, projectId, userId);
    }

    async getBranchById(userId: string, branchId: string): Promise<Branch> {
        return await this.branchRepo.getBranchById(userId, branchId);
    }

    async deleteBranch(userId: string, branchId: string): Promise<void> {
        const fileIds = await this.branchRepo.deleteBranch(userId, branchId);
        await this.supabase.deleteDocuments(fileIds, userId);
    }
}