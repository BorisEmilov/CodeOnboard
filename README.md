# CodeOnboard

Backend para entender repositorios de GitHub que no conoces. Le pasas la URL de un repo y una rama, se descarga el código, lo trocea, genera embeddings y los guarda en Supabase para poder hacerle preguntas después con un LLM.

La idea salió de lo que cuesta entrar en un proyecto nuevo: leer carpetas a ciegas hasta encontrar dónde está la lógica que importa.

> Está en desarrollo. Todavía no hay API HTTP (`src/index.ts` está vacío); por ahora solo existen los servicios y repositorios.

## Cómo funciona

1. `GithubActions` lee el árbol del repo con una sola llamada a la API de GitHub, se queda con los archivos de lenguajes conocidos (ignora binarios, symlinks y archivos de más de 200 KB) y los descarga con un máximo de 5 peticiones a la vez.
2. Los proyectos, ramas y archivos se guardan en Postgres con Prisma.
3. Cada archivo se corta en trozos de ~1000 caracteres con 250 de solapamiento. El corte intenta caer en límites de funciones o clases, no en mitad de una línea.
4. Los embeddings se generan en local con `Xenova/all-MiniLM-L6-v2` (transformers.js), así que esta parte no necesita ninguna API de pago.
5. Los trozos y sus vectores se mandan a Supabase con la función `document_chuncks`.

Para volver a sincronizar una rama, `FileService.updateFiles` compara el `sha` de cada archivo con lo que hay en la base y solo vuelve a procesar los que cambiaron. Los archivos borrados del repo también se borran de la base.

## Stack

- Node 24, TypeScript, Express 5
- Prisma 7 sobre PostgreSQL
- Supabase para los vectores
- Redis (el servicio está listo, todavía no se usa)
- Octokit para la API de GitHub
- transformers.js para embeddings y js-tiktoken para contar tokens
- Cualquier API compatible con OpenAI para el chat (por defecto Groq)

## Puesta en marcha

Necesitas Node 24+, PostgreSQL, Redis y un proyecto de Supabase.

```bash
npm install
cp .env.example .env
```

Rellena el `.env`:

| Variable | Para qué |
| --- | --- |
| `DATABASE_URL` | Postgres que usa Prisma |
| `GITHUB_TOKEN` | Opcional, pero sin token GitHub solo deja 60 peticiones por hora |
| `REDIS_URL` | Por defecto `redis://localhost:6379` |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Project Settings → API en Supabase |
| `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` | El proveedor del LLM |
| `AI_EMBEDDING_MODEL` | Modelo de embeddings de Hugging Face |

Aplica las migraciones:

```bash
npx prisma migrate deploy
```

En Supabase tiene que existir la función `document_chuncks(p_document_id, p_chunks)` y una tabla con una columna `vector(384)`, que es la dimensión de MiniLM. De momento eso no está en el repo, así que hay que crearlo a mano desde el editor SQL.

La primera vez que se generen embeddings se descarga el modelo de Hugging Face, así que esa primera ejecución tarda un poco más.

## Scripts

```bash
npm run dev          # modo desarrollo con recarga
npm run build        # compila a dist/
npm start            # arranca lo compilado
npm run db:migrate   # crea una migración nueva a partir del schema
npm run db:studio    # abre Prisma Studio para ver la base
```

## Estructura

```
src/
  AI/RAG/          troceado, embeddings y tokenizer
  AI/Usage/        registro de uso y coste del LLM
  githubActions/   todo lo que habla con GitHub
  Project/         crear un proyecto e indexar su primera rama
  Branch/
  File/            CRUD de archivos y resincronización
  PrismaService.ts, RedisService.ts, SupabaseService.ts, OctokitService.ts
prisma/
  schema.prisma
  migrations/
```

Los servicios se crean una sola vez al arrancar y se pasan por constructor a las clases que los necesitan. No hay contenedor de inyección de dependencias, se hace a mano.

## Pendiente

- API HTTP con Express
- Endpoint de preguntas sobre el repo (búsqueda en los vectores + LLM)
- Meter en el repo el SQL de la función y la tabla de Supabase
- Repos de más de ~100.000 archivos: GitHub corta el árbol y ahora mismo se lanza un error
- Tests
