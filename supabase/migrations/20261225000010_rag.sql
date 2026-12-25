-- Recherche sémantique et assistant documentaire (RAG). Non destructive.
-- Embeddings bge-m3 (Cloudflare Workers AI, gratuit), 1024 dimensions, multilingues (fr/en/ar).

create table public.document_embeddings (
  document_id uuid primary key references public.documents(id) on delete cascade,
  embedding   extensions.vector(1024) not null,
  model       text not null default '@cf/baai/bge-m3',
  content_hash text not null,                       -- recalcul si le titre ou le résumé change
  created_at  timestamptz not null default now()
);
create index document_embeddings_hnsw on public.document_embeddings
  using hnsw (embedding extensions.vector_cosine_ops);

alter table public.document_embeddings enable row level security;
-- Aucune lecture directe des vecteurs : accès par match_documents (RLS des documents appliquée)

-- Passages les plus proches, filtrés par la RLS de documents (security invoker) :
-- le public ne voit que les documents publiés, l'équipe CRT tous les documents non rejetés.
create or replace function public.match_documents(query_embedding extensions.vector(1024), match_count int default 6, min_similarity real default 0.35)
returns table (id uuid, title text, title_fr text, abstract text, abstract_fr text, url text, doi text, published_on date, status text, similarity real)
language sql stable security invoker set search_path = '' as $$
  select d.id, d.title, d.title_fr, d.abstract, d.abstract_fr, d.url, d.doi, d.published_on, d.status::text,
         (1 - (e.embedding operator(extensions.<=>) query_embedding))::real as similarity
    from public.document_embeddings e
    join public.documents d on d.id = e.document_id
   where d.status not in ('rejected', 'archived')
     and 1 - (e.embedding operator(extensions.<=>) query_embedding) >= min_similarity
   order by e.embedding operator(extensions.<=>) query_embedding
   limit least(greatest(match_count, 1), 12);
$$;
grant execute on function public.match_documents(extensions.vector, int, real) to anon, authenticated;

-- La fonction appelante lit les vecteurs avec la RLS de l'utilisateur : autoriser la jointure
create policy document_embeddings_read on public.document_embeddings for select to anon, authenticated
  using (exists (select 1 from public.documents d where d.id = document_id));

-- Journal des questions (quota et amélioration), sans contenu personnel au-delà de la question
create table public.assistant_queries (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references auth.users(id) on delete set null default auth.uid(),
  question   text not null check (length(question) between 3 and 500),
  sources    uuid[] not null default '{}',
  answered   boolean not null default false,
  model      text,
  created_at timestamptz not null default now()
);
create index assistant_queries_user_day on public.assistant_queries (user_id, created_at desc);
alter table public.assistant_queries enable row level security;
create policy assistant_queries_read on public.assistant_queries for select to authenticated
  using (user_id = (select auth.uid()) or public.has_role('admin'));

-- Indexation sémantique des nouveaux documents toutes les 15 minutes
select cron.schedule('crt-embed-15min', '9-59/15 * * * *', $$
  select net.http_post(
    url := 'https://lyfylxnnjoozroqdsmlc.supabase.co/functions/v1/embed',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-collect-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'collect_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 120000);
$$);
