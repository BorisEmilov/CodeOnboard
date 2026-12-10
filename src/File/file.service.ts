import { BranchRepository } from "../Branch/branch.repository.js";
import { GithubActions, RepoChanges, RepoFile } from "../githubActions/github.actions.js";
import { ProjectRepository } from "../Project/project.repository.js";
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
        const changes: RepoChanges = await this.gitActions.loadChangedFiles({ owner, repo }, dbFiles, branch);


        // * code update

        const fileRecord = new Map<string, File>();
        let withErrors: RepoFile[] = []
        let changedFile: File[] = [];

        let deletedfilesNum = 0;

        for (const f of dbFiles) {
            fileRecord.set(f.path, f);
        }

        for (const f of changes.changed) {
            const file = fileRecord.get(f.path);
            if (file === undefined || !file.id) {
                withErrors.push(f);
                continue;
            }
            await this.fileRepo.updateCode(file.id, { code: f.code, sha: f.sha }, userId);
            changedFile.push(file);
        }

        // * deleted files

        
        for (const f of changes.deleted) {
            const file = fileRecord.get(f);
            if (file?.id) {
                await this.fileRepo.deleteFile(file.id, userId);
                deletedfilesNum++;
            }
        }

        // * Supabase vector ingestion

        let embeddings: number[][] = [];

        for (const f of changedFile) {
            
            const chuncks = this.chucnk.chunkText(f.code, 1000, 250);
            
            for (const c in chuncks) {
                const vector = await this.embedder.embed(c);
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
            
            const {error} = await this.supabase.rpc('document_chuncks', {
                p_document_id: f.id,
                p_chunks: payload
            })
            if(error) {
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
            withErrorsObj: withErrors
        }

    }
}