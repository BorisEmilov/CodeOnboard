import "dotenv/config";
import express, { type NextFunction, type Request, type Response } from "express";

import { PrismaService } from "./PrismaService.js";
import { RedisService } from "./RedisService.js";
import { SupabaseService } from "./SupabaseService.js";
import { OctokitService } from "./OctokitService.js";

import { UserRepository } from "./User/user.repository.js";
import { PasswordService } from "./auth/password.service.js";
import { TokenService } from "./auth/token.service.js";
import { AuthService } from "./auth/auth.service.js";
import { AuthController } from "./auth/auth.controller.js";
import { createApiKeyOrTokenMiddleware, createAuthMiddleware } from "./auth/auth.middleware.js";
import { createRateLimit } from "./rateLimit.middleware.js";

import { ApiKeyRepository } from "./ApiKey/apiKey.repository.js";
import { ApiKeyService } from "./ApiKey/apiKey.service.js";
import { ApiKeyController } from "./ApiKey/apiKey.controller.js";

import { UsageRepository } from "./AI/Usage/usage.repository.js";
import { UsageService } from "./AI/Usage/usage.service.js";
import { UsageController } from "./AI/Usage/usage.controller.js";

import { Chuncks } from "./AI/RAG/chunks.js";
import { Embedder } from "./AI/RAG/embedder.js";
import { Tokenizer } from "./AI/RAG/tokenizer.js";
import { SearchService } from "./AI/RAG/search.js";
import { GithubActions } from "./githubActions/github.actions.js";

import { ProjectRepository } from "./Project/project.repository.js";
import { ProjectService } from "./Project/project.service.js";
import { ProjectController } from "./Project/project.controller.js";
import { BranchRepository } from "./Branch/branch.repository.js";
import { BranchService } from "./Branch/branch.service.js";
import { BranchController } from "./Branch/branch.controller.js";
import { FileRepository } from "./File/file.repository.js";
import { FileService } from "./File/file.service.js";
import { FileController } from "./File/file.controller.js";
import { McpController } from "./Mcp/mcp.controller.js";

const db = new PrismaService();
const redis = new RedisService();
const supabase = new SupabaseService();
const octokit = new OctokitService();

const userRepo = new UserRepository(db);
const apiKeyRepo = new ApiKeyRepository(db);
const usageRepo = new UsageRepository(db);
const projectRepo = new ProjectRepository(db);
const branchRepo = new BranchRepository(db);
const fileRepo = new FileRepository(db);

const tokens = new TokenService(redis);
const authService = new AuthService(userRepo, new PasswordService(), tokens);
const apiKeyService = new ApiKeyService(apiKeyRepo);
const usageService = new UsageService(usageRepo, redis);

const chunks = new Chuncks();
const embedder = new Embedder(process.env.AI_EMBEDDING_MODEL || "Xenova/all-MiniLM-L6-v2");
const tokenizer = new Tokenizer();
const gitActions = new GithubActions(octokit);
const search = new SearchService(db, supabase, embedder, usageService);

const projectService = new ProjectService(projectRepo, branchRepo, fileRepo, gitActions, chunks, embedder, tokenizer, supabase, usageService);
const branchService = new BranchService(projectRepo, branchRepo, fileRepo, gitActions, chunks, embedder, tokenizer, supabase, usageService);
const fileService = new FileService(fileRepo, gitActions, branchRepo, chunks, embedder, tokenizer, supabase, projectRepo, usageService);

const projects = new ProjectController(projectService);
const branches = new BranchController(branchService);
const files = new FileController(fileService);
const apiKeys = new ApiKeyController(apiKeyService);
const usage = new UsageController(usageService);
const mcp = new McpController(projectRepo, search, fileRepo, db, branchRepo);

const auth = createAuthMiddleware(tokens);
const mcpAuth = createApiKeyOrTokenMiddleware(tokens, apiKeyService);
const mcpRateLimit = createRateLimit(redis, { name: "mcp", limit: 120, windowSeconds: 60 });

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => { res.status(200).json({ msg: "ok" }); });

app.use("/auth", new AuthController(authService).router);

app.post("/api-keys", auth, apiKeys.create);
app.get("/api-keys", auth, apiKeys.list);
app.delete("/api-keys/:apiKeyId", auth, apiKeys.revoke);

app.get("/usage", auth, usage.getMyUsage);

app.post("/projects", auth, projects.create);
app.get("/projects", auth, projects.getAllUserProjects);
app.get("/projects/search", auth, projects.getProjectsByName);
app.get("/projects/by-owner", auth, projects.getAllOwnerRepos);
app.get("/projects/:projectId", auth, projects.getProjectById);
app.delete("/projects/:projectId", auth, projects.delete);

app.post("/projects/:projectId/branches", auth, branches.create);
app.get("/projects/:projectId/files", auth, branches.getBranchFiles);
app.put("/projects/:projectId/files", auth, files.update);

app.get("/branches/:branchId", auth, branches.getBranch);
app.delete("/branches/:branchId", auth, branches.delete);
app.post("/branches/:branchId/files", auth, files.create);

app.get("/files/:fileId", auth, files.getById);
app.delete("/files/:fileId", auth, files.delete);

app.post("/mcp/:projectId", mcpAuth, mcpRateLimit, mcp.handle);
app.get("/mcp/:projectId", mcp.methodNotAllowed);
app.delete("/mcp/:projectId", mcp.methodNotAllowed);

app.use((_req: Request, res: Response) => {
    res.status(404).json({ msg: "Not found" });
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = (err as { status?: number }).status;
    if (status === 400 || status === 413) {
        res.status(status).json({ msg: status === 413 ? "Payload too large" : "Invalid JSON body" });
        return;
    }
    console.error(err);
    res.status(500).json({ msg: "Internal server error" });
});

async function main() {
    await db.connect();
    await redis.connect();

    const port = Number(process.env.PORT ?? 3000);
    const server = app.listen(port, () => console.log(`CodeOnboard listening on http://localhost:${port}`));

    embedder.embed("warmup")
        .then(() => console.log(`Embedding model ready (${embedder.model})`))
        .catch(e => console.error("Embedding model warmup failed", e));

    const shutdown = async () => {
        server.close();
        await Promise.allSettled([db.disconnect(), redis.disconnect()]);
        process.exit(0);
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
}

main().catch(async (e) => {
    console.error("Failed to start", e);
    await Promise.allSettled([db.disconnect(), redis.disconnect()]);
    process.exit(1);
});
