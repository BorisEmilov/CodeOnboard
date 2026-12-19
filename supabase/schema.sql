create extension if not exists vector with schema extensions;

create table if not exists public.documents (
  id         uuid primary key,
  user_id    uuid,
  project_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.documents add column if not exists project_id uuid;

create index if not exists documents_user_idx
  on public.documents (user_id);
create index if not exists documents_user_project_idx
  on public.documents (user_id, project_id);

create table if not exists public.document_chunks (
  id              bigint generated always as identity primary key,
  document_id     uuid not null references public.documents(id) on delete cascade,
  chunk_index     int  not null,
  content         text not null,
  start_pos       int  not null,
  end_pos         int  not null,
  token_count     int  not null,
  embedding       extensions.vector(384) not null,
  embedding_model text not null,
  created_at      timestamptz not null default now(),
  unique (document_id, chunk_index)
);
create index if not exists document_chunks_embedding_idx
  on public.document_chunks using hnsw (embedding extensions.vector_cosine_ops);

alter table public.documents       enable row level security;
alter table public.document_chunks enable row level security;

grant usage on schema public to service_role;
grant select, insert, update, delete on public.documents, public.document_chunks to service_role;
grant usage, select on all sequences in schema public to service_role;

drop function if exists public.document_chuncks(uuid, jsonb, uuid);
drop function if exists public.document_chuncks(uuid, jsonb, uuid, uuid);

create or replace function public.document_chuncks(
  p_document_id uuid,
  p_chunks      jsonb,
  p_user_id     uuid,
  p_project_id  uuid
) returns integer
language plpgsql
set search_path = ''
as $$
declare
  inserted int;
begin
  insert into public.documents (id, user_id, project_id)
  values (p_document_id, p_user_id, p_project_id)
  on conflict (id) do update
    set user_id    = excluded.user_id,
        project_id = excluded.project_id,
        updated_at = now();

  delete from public.document_chunks where document_id = p_document_id;

  insert into public.document_chunks
    (document_id, chunk_index, content, start_pos, end_pos, token_count, embedding, embedding_model)
  select p_document_id,
         (c->>'chunk_index')::int,
         c->>'content',
         (c->>'start_pos')::int,
         (c->>'end_pos')::int,
         (c->>'token_count')::int,
         (c->>'embedding')::extensions.vector(384),
         c->>'embedding_model'
  from jsonb_array_elements(p_chunks) as c;

  get diagnostics inserted = row_count;
  return inserted;
end;
$$;

revoke execute on function public.document_chuncks(uuid, jsonb, uuid, uuid) from public, anon, authenticated;
grant  execute on function public.document_chuncks(uuid, jsonb, uuid, uuid) to service_role;

drop function if exists public.match_documents(extensions.vector, float, int, uuid, uuid[]);
drop function if exists public.match_documents(extensions.vector, float, int, uuid, uuid);

create or replace function public.match_documents(
  query_embedding  extensions.vector(384),
  match_threshold  float,
  match_count      int,
  p_user_id        uuid,
  p_project_id     uuid
)
returns table (
  id           bigint,
  document_id  uuid,
  chunk_index  int,
  content      text,
  start_pos    int,
  end_pos      int,
  token_count  int,
  similarity   float
)
language sql
stable
set search_path = public, extensions
as $$
  select
    c.id,
    c.document_id,
    c.chunk_index,
    c.content,
    c.start_pos,
    c.end_pos,
    c.token_count,
    1 - (c.embedding <=> query_embedding) as similarity
  from public.document_chunks c
  join public.documents d on d.id = c.document_id
  where d.user_id    = p_user_id
    and d.project_id = p_project_id
    and (c.embedding <=> query_embedding) < 1 - match_threshold
  order by c.embedding <=> query_embedding
  limit least(match_count, 200);
$$;

revoke execute on function public.match_documents(extensions.vector, float, int, uuid, uuid) from public, anon, authenticated;
grant  execute on function public.match_documents(extensions.vector, float, int, uuid, uuid) to service_role;
