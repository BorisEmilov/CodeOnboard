# CodeOnboard

A backend for getting to grips with GitHub repos you don't know yet. You give it a repo URL and a branch; it pulls the code, splits it into chunks, generates embeddings and stores them in Supabase so you can ask an LLM questions about the codebase later.

The idea came from how long it takes to get into a new project: clicking through folders blind until you find where the logic that matters actually lives.

> Work in progress. There's no HTTP API yet (`src/index.ts` is empty); for now it's just the services and repositories.

## How it works

1. `GithubActions` reads the repo tree in a single GitHub API call, keeps files in languages it recognises (skipping binaries, symlinks and anything over 200 KB) and downloads them, at most 5 requests at a time.
2. Projects, branches and files are stored in Postgres through Prisma.
3. Each file is split into ~1000-character chunks with a 250-character overlap. The splitter tries to cut at function or class boundaries rather than mid-line.
4. Embeddings are generated locally with `Xenova/all-MiniLM-L6-v2` (transformers.js), so this step doesn't need a paid API.
5. Chunks and their vectors are sent to Supabase through the `document_chuncks` function.

To re-sync a branch, `FileService.updateFiles` compares each file's `sha` with what's in the database and only reprocesses the ones that changed. Files deleted from the repo are deleted from the database too.

## Stack

- Node 24, TypeScript, Express 5
- Prisma 7 on PostgreSQL
- Supabase for the vectors
- Redis (the service is set up but not used yet)
- Octokit for the GitHub API
- transformers.js for embeddings, js-tiktoken for token counting
- Any OpenAI-compatible API for chat (Groq by default)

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
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Project Settings → API in Supabase |
| `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` | Your LLM provider |
| `AI_EMBEDDING_MODEL` | Hugging Face embedding model |

Run the migrations:

```bash
npx prisma migrate deploy
```

Supabase needs a `document_chuncks(p_document_id, p_chunks)` function and a table with a `vector(384)` column (384 is MiniLM's dimension). That SQL isn't in the repo yet, so you'll have to create it by hand in the SQL editor.

The first time embeddings are generated, the model is downloaded from Hugging Face, so that first run takes a bit longer.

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
  AI/RAG/          chunking, embeddings and tokenizer
  AI/Usage/        LLM usage and cost tracking
  githubActions/   everything that talks to GitHub
  Project/         create a project and index its first branch
  Branch/
  File/            file CRUD and re-sync
  PrismaService.ts, RedisService.ts, SupabaseService.ts, OctokitService.ts
prisma/
  schema.prisma
  migrations/
```

Services are created once at startup and passed through constructors to the classes that need them. There's no DI container; it's wired up by hand.

## TODO

- HTTP API with Express
- Endpoint for asking questions about a repo (vector search + LLM)
- Add the Supabase function and table SQL to the repo
- Repos with more than ~100,000 files: GitHub truncates the tree and right now that throws an error
- Tests
