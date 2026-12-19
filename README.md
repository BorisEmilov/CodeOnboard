# CodeOnboard

A backend for getting to grips with GitHub repos you don't know yet. You give it a repo URL and a branch; it pulls the code, splits it into chunks, generates embeddings and stores them in Supabase. Then you plug the project into Claude Code, Cursor or any MCP client and ask about the codebase.

The idea came from how long it takes to get into a new project: clicking through folders blind until you find where the logic that matters actually lives.

## How it works

1. `GithubActions` reads the repo tree in a single GitHub API call, keeps files in languages it recognises (skipping binaries, symlinks and anything over 200 KB) and downloads them, at most 5 requests at a time.
2. Projects, branches and files are stored in Postgres through Prisma.
3. Each file is split into ~1000-character chunks with a 250-character overlap. The splitter tries to cut at function or class boundaries rather than mid-line.
4. Embeddings are generated locally with `Xenova/all-MiniLM-L6-v2` (transformers.js), so this step doesn't need a paid API.
5. Chunks and their vectors go to Supabase through the `document_chuncks` function, tagged with the user and project.
6. The MCP server exposes the indexed code to an agent: semantic search, exact search, file tree and file reads.

To re-sync a branch, `FileService.updateFiles` compares each file's `sha` with what's in the database and only reprocesses the ones that changed. Files deleted from the repo are deleted from the database and from Supabase too.

## Stack

- Node 24, TypeScript, Express 5
- Prisma 7 on PostgreSQL
- Supabase (pgvector) for the vectors
- Redis for refresh tokens, rate limiting and caching
- Octokit for the GitHub API
- transformers.js for embeddings, js-tiktoken for token counting
- `@modelcontextprotocol/sdk` for the MCP server

## Getting started

You'll need Node 24+, PostgreSQL, Redis and a Supabase project.

```bash
npm install
cp .env.example .env
```

Fill in `.env`:

| Variable | What it's for |
| --- | --- |
| `DATABASE_URL` | The Postgres database Prisma uses |
| `GITHUB_TOKEN` | Optional, but without a token GitHub only allows 60 requests an hour |
| `REDIS_URL` | Defaults to `redis://localhost:6379` |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Project Settings → API in Supabase. The URL without `/rest/v1` |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Two different long random strings |
| `JWT_ACCESS_TTL`, `JWT_REFRESH_TTL` | Token lifetimes in seconds (900 and 604800 by default) |
| `AI_EMBEDDING_MODEL` | Hugging Face embedding model (must output 384 dimensions) |
| `PORT` | Defaults to 3000 |

Run the migrations:

```bash
npx prisma migrate deploy
```

Then open the SQL editor in Supabase and run [`supabase/schema.sql`](supabase/schema.sql). It creates the `documents` and `document_chunks` tables, the `document_chuncks` function used for ingestion and `match_documents` for the similarity search. Only the `service_role` key can touch them.

Start the server:

```bash
npm run dev
```

The embedding model is downloaded from Hugging Face the first time and loaded on startup, so the first boot takes a bit longer.

## API

Everything except `/auth` and `/health` needs `Authorization: Bearer <access token>`.

| Method | Route | |
| --- | --- | --- |
| POST | `/auth/register`, `/auth/login`, `/auth/refresh` | Account and tokens |
| POST | `/projects` | `{ url, branch }` — index a repo |
| GET | `/projects` | Your projects |
| GET | `/projects/search?projectName=&owner=` | Find by repo name |
| GET | `/projects/by-owner?owner=` | Projects of a GitHub owner |
| GET, DELETE | `/projects/:projectId` | |
| POST | `/projects/:projectId/branches` | `{ branch }` — index another branch |
| GET | `/projects/:projectId/files?branch=` | Files of a branch |
| PUT | `/projects/:projectId/files` | `{ url, branch }` — re-sync a branch |
| GET, DELETE | `/branches/:branchId` | |
| POST | `/branches/:branchId/files` | `{ url }` — add files to a branch |
| GET, DELETE | `/files/:fileId` | |
| POST, GET | `/api-keys` | Create (`{ name, expiresInDays? }`) or list API keys |
| DELETE | `/api-keys/:apiKeyId` | Revoke a key |
| GET | `/usage` | Your model usage: requests and cost per model |

## MCP

Each project has its own MCP endpoint:

```
POST /mcp/:projectId
```

Access tokens expire after 15 minutes, so MCP clients should use an API key instead. Create one while logged in:

```bash
curl -X POST http://localhost:3000/api-keys \
  -H "Authorization: Bearer <access token>" \
  -H "Content-Type: application/json" \
  -d '{"name": "claude code"}'
```

The response includes the key (`cok_...`). It's only shown once; the database stores a hash.

Add it to Claude Code:

```bash
claude mcp add --transport http codeonboard http://localhost:3000/mcp/<projectId> \
  --header "Authorization: Bearer cok_..."
```

Or try it with the inspector: `npx @modelcontextprotocol/inspector`, transport "Streamable HTTP", same URL and header.

What the agent gets:

- **Tools**: `search_code` (semantic), `grep_code` (exact text), `list_files`, `read_file`, `list_branches`
- **Resources**: `project://current` (overview), `tree://{branch}` (file tree), `files://{fileId}` (file contents)
- **Prompts**: `onboard_me`, `explain_file`, `where_is`

The endpoint is limited to 120 requests per minute per user. Every embedding generated (indexing and searches) is recorded in `/usage` for the user who triggered it.

## Scripts

```bash
npm run dev          # dev mode with reload
npm run build        # compile to dist/
npm start            # run the compiled build
npm run db:migrate   # create a new migration from the schema
npm run db:studio    # open Prisma Studio to browse the database
```

## Layout

```
src/
  index.ts         wiring and routes
  auth/            register, login, JWT, middlewares
  ApiKey/          API keys for MCP clients
  User/
  Project/         create a project and index its first branch
  Branch/
  File/            file CRUD and re-sync
  Mcp/             MCP endpoint, tools, resources and prompts
  AI/RAG/          chunking, embeddings, tokenizer and vector search
  AI/Usage/        usage and cost tracking per user
  githubActions/   everything that talks to GitHub
  PrismaService.ts, RedisService.ts, SupabaseService.ts, OctokitService.ts
prisma/
  schema.prisma
  migrations/
supabase/
  schema.sql
```

Services are created once at startup in `index.ts` and passed through constructors to the classes that need them. There's no DI container; it's wired up by hand.

## TODO

- Repos with more than ~100,000 files: GitHub truncates the tree and right now that throws an error
- Tests
- Batch the embeddings instead of one call per chunk
