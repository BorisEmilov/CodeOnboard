import { BranchRepository } from "../Branch/branch.repository.js";
import { GithubActions, RepoChanges, RepoFile } from "../githubActions/github.actions.js";
import { FileRepository } from "./file.repository.js";
import { File } from "./file.entity.js";
import { Chuncks } from "../AI/RAG/chunks.js";
import { Embedder } from "../AI/RAG/embedder.js";
import { Tokenizer } from "../AI/RAG/tokenizer.js";
import { SupabaseService } from "../SupabaseService.js";
import { AppError } from "../AppError.js";
import { createFileSchema, updateFileSchema } from "./file.dto.js";
import { ProjectRepository } from "../Project/project.repository.js";
import { Project } from "../Project/project.entity.js";

export interface IFileService {
    createFile(userId: string, url: string, branchId: string): Promise<{files: File[], successfullEmbedded: number}>;
    updateFiles(userId: string, repoUrl: string, branch: string, projId: string): Promise<any>;
    getFileById(id: string, userId: string): Promise<File>
    deleteFile(fileId: string, userOwnerId: string): Promise<void>;
}

export class FileService implements IFileService {
    constructor(
        private readonly fileRepo: FileRepository,
        private readonly gitActions: GithubActions,
        private readonly branchRepo: BranchRepository,
        private readonly chucnk: Chuncks,
        private readonly embedder: Embedder,
        private readonly tokenizer: Tokenizer,
        private readonly supabase: SupabaseService,
        private readonly projectRepo: ProjectRepository
    ) { }

    // La URL que manda el cliente debe ser la del repo del proyecto,
    // si no se mezclarían archivos de otro repositorio en la rama.
    private repoFromUrl(url: string, project: Project): { owner: string, repo: string } {
        const { owner, repo } = this.gitActions.parseUrl(url);
        if (owner.toLowerCase() !== project.repoOwner.toLowerCase() || repo.toLowerCase() !== project.name.toLowerCase()) {
            throw new AppError(400, 'URL does not match project repository');
        }
        return { owner: project.repoOwner, repo: project.name };
    }

    private async embedAndStore(projectId: string, file: File, userId: string): Promise<boolean> {
        const chuncks = this.chucnk.chunkText(file.code, 1000, 250);

        let embeddings: number[][] = []
        for (const c of chuncks) {
            const vector = await this.embedder.embed(c.text);
            embeddings.push(vector)
        }

        if (embeddings.length !== chuncks.length) return false;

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
            p_project_id: projectId,
            p_document_id: file.id,
            p_chunks: payload,
            p_user_id: userId
        });

        return !error;
    }

    async createFile(userId: string, url: string, branchId: string): Promise<{files: File[], successfullEmbedded: number}> {
        const branch = await this.branchRepo.getBranchById(userId, branchId);
        const project = await this.projectRepo.getProject(userId, branch.projectId);
        const { owner, repo } = this.repoFromUrl(url, project);

        const loadedRepo = await this.gitActions.loadRepo({ owner, repo }, branch.branchName);

        if (!loadedRepo || !loadedRepo.length) throw new AppError(404, 'No supported files found');

        let files: File[] = []
        let successfullEmbedded = 0

        for (const f of loadedRepo) {
            const dto = createFileSchema.safeParse({
                language: f.language,
                path: f.path,
                fileName: f.path.split('/').pop(),
                code: f.code,
                sha: f.sha
            });
            if (!dto.success) {
                continue;
            }

            try {
                const newFile = await this.fileRepo.createFile(dto.data, branch.id);
                files.push(newFile);

                if (await this.embedAndStore(project.id, newFile, userId)) successfullEmbedded++;
            } catch {
                // archivo ya existente en la rama o fallo de embeddings: se sigue con el resto
                continue;
            }
        }

        return {
            files: files,
            successfullEmbedded: successfullEmbedded
        }
    }


    async updateFiles(
        userId: string,
        repoUrl: string,
        branch: string,
        projId: string
    ): Promise<any> {

        const project = await this.projectRepo.getProject(userId, projId);
        const { owner, repo } = this.repoFromUrl(repoUrl, project);

        const dbFiles = await this.branchRepo.getAllBranchFiles(branch, project.id, userId);
        const changes: RepoChanges = await this.gitActions.loadChangedFiles({ owner, repo }, dbFiles.files, branch);

        const fileRecord = new Map<string, File>();
        let withErrors: RepoFile[] = []
        let changedFile: File[] = [];
        let newFiles: File[] = [];
        let failedToCreate: RepoFile[] = []

        for (const f of dbFiles.files) {
            fileRecord.set(f.path, f);
        }

        // * new files (en GitHub pero no en la DB)

        for (const c of changes.changed) {
            if (fileRecord.has(c.path)) continue;

            const dto = createFileSchema.safeParse({
                language: c.language,
                path: c.path,
                fileName: c.path.split('/').pop(),
                code: c.code,
                sha: c.sha
            });
            if (!dto.success) {
                failedToCreate.push(c);
                continue;
            }

            try {
                const newFile = await this.fileRepo.createFile(dto.data, dbFiles.id);
                newFiles.push(newFile);
                if (!(await this.embedAndStore(project.id, newFile, userId))) failedToCreate.push(c);
            } catch {
                failedToCreate.push(c);
            }
        }

        // * code update (archivos que ya existían y cambiaron de sha)

        let deletedfilesNum = 0;

        for (const f of changes.changed) {
            const file = fileRecord.get(f.path);
            if (file === undefined) continue;   // es nuevo, ya procesado arriba
            if (!file.id) {
                withErrors.push(f);
                continue;
            }
            const dto = updateFileSchema.safeParse({ code: f.code, sha: f.sha });
            if (!dto.success) {
                withErrors.push(f);
                continue;
            }
            const updated = await this.fileRepo.updateCode(file.id, dto.data, userId);
            changedFile.push(updated);
        }

        // * deleted files

        for (const f of changes.deleted) {
            const file = fileRecord.get(f);
            if (file?.id) {
                await this.deleteFile(file.id, userId);
                deletedfilesNum++;
            }
        }

        // * Supabase vector ingestion

        let reEmbedded = 0;
        for (const f of changedFile) {
            try {
                if (await this.embedAndStore(project.id, f, userId)) {
                    reEmbedded++;
                    continue;
                }
            } catch { }
            withErrors.push(f);
        }

        const newCount = changes.changed.filter(c => !fileRecord.has(c.path)).length;
        const toChangeCode = changes.changed.length - newCount;

        return {
            filesToProcess: changes.changed.length + changes.deleted.length,
            toChangeCode: toChangeCode,
            toDelete: changes.deleted.length,
            updatedCode: reEmbedded,
            deletedFiles: deletedfilesNum,
            withErrors: withErrors.length,
            withErrorsObj: withErrors,
            newFiles: newFiles,
            failedToCreate: failedToCreate
        }

    }

    async getFileById(id: string, userId: string): Promise<File> {
        return await this.fileRepo.getFileById(id, userId);
    }

    async deleteFile(fileId: string, userOwnerId: string): Promise<void> {
        await this.fileRepo.deleteFile(fileId, userOwnerId);
        await this.supabase.deleteDocuments([fileId], userOwnerId);
    }
}
