-- =====================================================================
-- CRT Intelligence — Migration 0004 : traduction française des documents
-- Traduction automatique (Cloudflare Workers AI, quota gratuit), toujours
-- étiquetée « traduction automatique » ; l'original est conservé.
-- Non destructive : ajout de colonnes ; fonction de recherche recréée.
-- =====================================================================

alter table public.documents
  add column if not exists title_fr          text,
  add column if not exists abstract_fr       text,
  add column if not exists translation_status text not null default 'pending'
    check (translation_status in ('pending', 'done', 'failed', 'not_needed', 'reviewed')),
  add column if not exists translation_model text,
  add column if not exists translated_at     timestamptz,
  add column if not exists translation_attempts smallint not null default 0;

-- Les documents déjà en français n'ont pas besoin de traduction
update public.documents set translation_status = 'not_needed'
 where translation_status = 'pending' and lower(coalesce(language, '')) in ('fr', 'fre', 'fra', 'french', 'français');

create index if not exists documents_translation_queue
  on public.documents (relevance desc nulls last, created_at desc) where translation_status = 'pending';

-- Le vecteur de recherche intègre la traduction (recherche en français)
create or replace function public.documents_search_refresh()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.search_vector :=
      setweight(to_tsvector('simple', extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(new.title, ''))), 'A')
   || setweight(to_tsvector('simple', extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(new.title_fr, ''))), 'A')
   || setweight(to_tsvector('simple', extensions.unaccent('extensions.unaccent'::regdictionary, array_to_string(new.keywords, ' '))), 'B')
   || setweight(to_tsvector('simple', extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(new.summary, ''))), 'B')
   || setweight(to_tsvector('simple', extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(new.abstract, ''))), 'C')
   || setweight(to_tsvector('simple', extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(new.abstract_fr, ''))), 'C');
  return new;
end; $$;

drop trigger if exists documents_search on public.documents;
create trigger documents_search before insert or update of title, title_fr, keywords, summary, abstract, abstract_fr
  on public.documents for each row execute function public.documents_search_refresh();

-- Recherche : renvoie le titre / résumé français quand ils existent, et l'original
drop function if exists public.search_documents(text, uuid, integer, integer);
create function public.search_documents(q text, category uuid default null, lim integer default 20, off integer default 0)
returns table (id uuid, title text, title_original text, summary text, url text, doi text, published_on date,
               doc_type public.doc_type, access public.doc_access, language text, machine_translated boolean, rank real)
language sql stable security invoker set search_path = '' as $$
  with query as (
    select case when coalesce(trim(q), '') = '' then null
                else websearch_to_tsquery('simple', extensions.unaccent('extensions.unaccent'::regdictionary, q)) end as tsq
  )
  select d.id, coalesce(d.title_fr, d.title), d.title,
         coalesce(d.summary, left(coalesce(d.abstract_fr, d.abstract), 400)), d.url, d.doi, d.published_on,
         d.doc_type, d.access, d.language, (d.title_fr is not null and d.translation_status = 'done'),
         case when query.tsq is null then 0
              else ts_rank(d.search_vector, query.tsq)
                   + greatest(extensions.similarity(d.title, q), extensions.similarity(coalesce(d.title_fr, ''), q)) end::real
  from public.documents d, query
  where (query.tsq is null or d.search_vector @@ query.tsq
         or extensions.similarity(d.title, q) > 0.3 or extensions.similarity(coalesce(d.title_fr, ''), q) > 0.3)
    and (category is null or exists (select 1 from public.document_categories dc
                                     where dc.document_id = d.id and dc.category_id = category))
  order by 12 desc, d.published_on desc nulls last
  limit least(greatest(lim, 1), 100) offset greatest(off, 0);
$$;
grant execute on function public.search_documents(text, uuid, integer, integer) to anon, authenticated;
