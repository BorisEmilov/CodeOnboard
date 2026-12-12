import { BranchRepository } from "../Branch/branch.repository.js";
import { GithubActions, RepoChanges, RepoFile } from "../githubActions/github.actions.js";
import { FileRepository } from "./file.repository.js";
import { File } from "./file.entity.js";
import { Chuncks } from "../AI/RAG/chunks.js";
import { Embedder } from "../AI/RAG/embedder.js";
import { Tokenizer } from "../AI/RAG/tokenizer.js";
import { SupabaseService } from "../SupabaseService.js";

export interface IFileService {
    updateFiles(
        userId: string,
        repoUrl: string,
        branch: string,
        path: string,
        projId: string
    ): Promise<any>
}

export class FileService {
    constructor(
        private readonly fileRepo: FileRepository,
        private readonly gitActions: GithubActions,
        private readonly branchRepo: BranchRepository,
        private readonly chucnk: Chuncks,
        private readonly embedder: Embedder,
        private readonly tokenizer: Tokenizer,
        private readonly supabase: SupabaseService
    ) { }


    async updateFiles(
        userId: string,
        repoUrl: string,
        branch: string,
        path: string,
        projId: string
    ): Promise<any> {

        const dbFiles = await this.branchRepo.getAllBranchFiles(branch, projId, userId);

        const { owner, repo } = this.gitActions.parseUrl(repoUrl);
        const changes: RepoChanges = await this.gitActions.loadChangedFiles({ owner, repo }, dbFiles.files, branch);

        const fileRecord = new Map<string, File>();
        let withErrors: RepoFile[] = []
        let changedFile: File[] = [];
        let newFiles: File[] = [];
        let failedToCreate: File[] = []

        const dbFilesMap = new Map<string, File>();
        for (const c of dbFiles.files) {
            const name = c.path.split('/').pop();
            if (name !== undefined) dbFilesMap.set(name, c);
        }

        for (const c of changes.changed) {
            const fileName = c.path.split('/').pop()
            if (fileName !== undefined && dbFilesMap.has(fileName)) {
                const newFile = await this.fileRepo.createFile({
                    language: c.language,
                    path: c.path,
                    fileName,
                    code: c.code,
                    sha: c.sha
                }, dbFiles.id);

                try {
                    const chuncks = this.chucnk.chunkText(newFile.code, 1000, 250);

                    let embeddings: number[][] = []
                    for (const c of chuncks) {
                        const vector = await this.embedder.embed(c.text);
                        embeddings.push(vector)
                    }

                    if (embeddings.length !== chuncks.length) {
                        failedToCreate.push(newFile);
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
                        p_document_id: newFile.id,
                        p_chunks: payload,
                        p_user_id: userId
                    });

                    if (error) {
                        failedToCreate.push(newFile);
                        continue;
                    }

                } catch {
                    continue;
                }

                newFiles.push(newFile);
            }
        }

        // * code update

        let deletedfilesNum = 0;

        for (const f of dbFiles.files) {
            fileRecord.set(f.path, f);
        }

        for (const f of changes.changed) {
            const file = fileRecord.get(f.path);
            if (file === undefined || !file.id) {
                withErrors.push(f);
                continue;
            }
            const updated = await this.fileRepo.updateCode(file.id, { code: f.code, sha: f.sha }, userId);
            changedFile.push(updated);
        }

        // * deleted files

        for (const f of changes.deleted) {
            const file = fileRecord.get(f);
            if (file?.id) {
                await this.fileRepo.deleteFile(file.id, userId);
                const { error } = await this.supabase
                    .from("documents")
                    .delete()
                    .eq("id", file.id)
                    .eq("user_id", userId)

                deletedfilesNum++;
            }
        }

        // * Supabase vector ingestion

        for (const f of changedFile) {

            const chuncks = this.chucnk.chunkText(f.code, 1000, 250);

            const embeddings: number[][] = [];
            for (const c of chuncks) {
                const vector = await this.embedder.embed(c.text);
                embeddings.push(vector)
            }

            if (embeddings.length !== chuncks.length) {
                withErrors.push(f);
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
                p_document_id: f.id,
                p_chunks: payload
            })
            if (error) {
                withErrors.push(f);
                continue;
            }
        }

        return {
            filesToProcess: changes.changed.length + changes.deleted.length,
            toChangeCode: changes.changed.length,
            toDelete: changes.deleted.length,
            updatedCode: changes.changed.length - withErrors.length,
            deletedFiles: deletedfilesNum,
            withErrors: withErrors.length,
            withErrorsObj: withErrors,
            newFiles: newFiles,
            failedToCreate: failedToCreate
        }

    }
}