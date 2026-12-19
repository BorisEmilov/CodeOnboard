import { AppError } from "../../AppError.js";
import { PrismaService } from "../../PrismaService.js";
import { SupabaseService } from "../../SupabaseService.js";
import { Embedder } from "./embedder.js";
import { ModelKind } from "@prisma/client";
import { UsageService } from "../Usage/usage.service.js";

interface MatchRow {
    id: number
    document_id: string     
    chunk_index: number
    content: string
    start_pos: number
    end_pos: number
    token_count: number
    similarity: number
}

export interface CodeHit {
    fileId: string
    path: string
    language: string
    branch: string
    chunkIndex: number
    startLine: number
    endLine: number
    similarity: number
    content: string
}

export class SearchService {
    constructor(
        private readonly db: PrismaService,
        private readonly supabase: SupabaseService,
        private readonly embedder: Embedder,
        private readonly usage: UsageService
    ){}

    async hybridSerach(
        userId: string,
        projectId: string,
        query: string,
        conf: {threshold: number, count: number, branch?: string}
    ): Promise<CodeHit[]> {
        const queryEmbeddings = await this.embedder.embed(query);
        await this.usage.track({ userId, model: this.embedder.model, kind: ModelKind.embedding, costUsd: 0, requests: 1 });

        const matchCount = conf.branch ? Math.min(conf.count * 4, 200) : conf.count;

        const {data, error} = await this.supabase.rpc('match_documents', {
            query_embedding: queryEmbeddings,
            match_threshold: conf.threshold,
            match_count: matchCount,
            p_user_id: userId,
            p_project_id: projectId,
        });
        if(error) throw new AppError(502, 'Vector search failed');

        const rows = (data ?? []) as MatchRow[];
        if(rows.length === 0) return [];

        const files = await this.db.file.findMany({
            where: {
                id: {in: [...new Set(rows.map(r => r.document_id))]},
                branch: {
                    projectId,
                    project: {userId},
                    ...(conf.branch ? {branchName: conf.branch} : {})
                }
            },
            select: {id: true, path: true, language: true, code: true, branch: {select: {branchName: true}}}
        });
        const byId = new Map(files.map(f => [f.id, f]));

        const hits: CodeHit[] = [];
        for(const r of rows) {
            const file = byId.get(r.document_id);
            if(!file) continue;

            hits.push({
                fileId: file.id,
                path: file.path,
                language: file.language,
                branch: file.branch.branchName,
                chunkIndex: r.chunk_index,
                startLine: this.lineAt(file.code, r.start_pos),
                endLine: this.lineAt(file.code, r.end_pos),
                similarity: Number(r.similarity.toFixed(4)),
                content: r.content,
            });
            if(hits.length >= conf.count) break;
        }

        return hits;
    }

    private lineAt(code: string, pos: number): number {
        let line = 1;
        const end = Math.min(pos, code.length);
        for(let i = 0; i < end; i++) if(code.charCodeAt(i) === 10) line++;
        return line;
    }
}
