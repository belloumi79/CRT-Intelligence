-- =====================================================================
-- CRT Intelligence — Migration 0002 : noyau de veille (Phase 2, lot A)
-- Entreprises, sources, documents (recherche plein texte), classification,
-- journal des collectes. Non destructive : uniquement des créations.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------
create type public.source_kind    as enum ('rss', 'api', 'website', 'manual');
create type public.source_api     as enum ('crossref', 'openalex', 'doaj', 'europepmc', 'arxiv', 'espacenet', 'other');
create type public.doc_type       as enum ('article', 'patent', 'regulation', 'standard', 'news', 'report', 'thesis', 'event', 'other');
create type public.doc_access     as enum ('open', 'paywalled', 'unknown');
create type public.doc_status     as enum ('collected', 'analyzing', 'to_review', 'validated', 'published', 'rejected', 'archived');
create type public.job_status     as enum ('queued', 'running', 'success', 'partial', 'failed');
create type public.assign_origin  as enum ('auto', 'human');

-- ---------------------------------------------------------------------
-- Entreprises
-- ---------------------------------------------------------------------
create table public.companies (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (length(trim(name)) > 1),
  tax_id        text unique,                       -- matricule fiscal (facultatif)
  sector_id     uuid references public.categories(id) on delete set null,
  governorate   text,
  city          text,
  website       text,
  size_band     text check (size_band in ('1-9', '10-49', '50-199', '200-499', '500+')),
  export_share  smallint check (export_share between 0 and 100),
  description   text,
  is_demo       boolean not null default false,    -- données de démonstration étiquetées
  status        text not null default 'active' check (status in ('active', 'prospect', 'inactive')),
  created_by    uuid references auth.users(id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index companies_name_trgm on public.companies using gin (name extensions.gin_trgm_ops);
create trigger companies_touch before update on public.companies
  for each row execute function public.touch_updated_at();

create table public.company_members (
  company_id   uuid not null references public.companies(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  member_role  text not null default 'member' check (member_role in ('owner', 'member')),
  created_at   timestamptz not null default now(),
  primary key (company_id, user_id)
);
create index company_members_user on public.company_members (user_id);

create or replace function public.is_company_member(_company uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.company_members
                 where company_id = _company and user_id = (select auth.uid()));
$$;

-- ---------------------------------------------------------------------
-- Sources de veille
-- ---------------------------------------------------------------------
create table public.sources (
  id                     uuid primary key default gen_random_uuid(),
  name                   text not null,
  kind                   public.source_kind not null,
  api                    public.source_api,
  url                    text not null,
  query                  text,                         -- requête / filtre propre à la source
  language               text,
  country                text,
  reliability            smallint not null default 3 check (reliability between 1 and 5),
  check_interval_minutes integer not null default 1440 check (check_interval_minutes >= 60),
  active                 boolean not null default true,
  terms_notes            text,                         -- conditions d'utilisation, robots.txt, licence
  last_checked_at        timestamptz,
  last_status            public.job_status,
  created_by             uuid references auth.users(id) on delete set null default auth.uid(),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  unique (kind, url, query)
);
create trigger sources_touch before update on public.sources
  for each row execute function public.touch_updated_at();

create table public.source_categories (
  source_id   uuid not null references public.sources(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  primary key (source_id, category_id)
);

-- ---------------------------------------------------------------------
-- Documents
-- ---------------------------------------------------------------------
create table public.documents (
  id               uuid primary key default gen_random_uuid(),
  source_id        uuid references public.sources(id) on delete set null,
  title            text not null,
  abstract         text,
  summary          text,                     -- résumé (humain ou IA, voir summary_origin)
  summary_origin   public.assign_origin,
  url              text,
  doi              text,
  authors          text[] not null default '{}',
  keywords         text[] not null default '{}',
  published_on     date,
  language         text,
  doc_type         public.doc_type not null default 'article',
  access           public.doc_access not null default 'unknown',
  license          text,
  status           public.doc_status not null default 'collected',
  relevance        numeric(4,3) check (relevance between 0 and 1),
  fingerprint      text not null unique,     -- déduplication (DOI, URL canonique ou titre normalisé)
  is_demo          boolean not null default false,
  metadata         jsonb not null default '{}',
  search_vector    tsvector,
  reviewed_by      uuid references auth.users(id) on delete set null,
  reviewed_at      timestamptz,
  portal_published_at timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create unique index documents_doi_uniq on public.documents (lower(doi)) where doi is not null;
create index documents_status_idx on public.documents (status, published_on desc);
create index documents_search_idx on public.documents using gin (search_vector);
create index documents_title_trgm on public.documents using gin (title extensions.gin_trgm_ops);
create trigger documents_touch before update on public.documents
  for each row execute function public.touch_updated_at();

-- Vecteur de recherche multilingue (configuration 'simple' + suppression des accents)
create or replace function public.documents_search_refresh()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.search_vector :=
      setweight(to_tsvector('simple', extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(new.title, ''))), 'A')
   || setweight(to_tsvector('simple', extensions.unaccent('extensions.unaccent'::regdictionary, array_to_string(new.keywords, ' '))), 'B')
   || setweight(to_tsvector('simple', extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(new.summary, ''))), 'B')
   || setweight(to_tsvector('simple', extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(new.abstract, ''))), 'C');
  return new;
end; $$;
create trigger documents_search before insert or update of title, keywords, summary, abstract
  on public.documents for each row execute function public.documents_search_refresh();

-- Workflow éditorial : seules les personnes habilitées valident ou publient
create or replace function public.documents_guard_status()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status
     and new.status in ('validated', 'published')
     and auth.uid() is not null  -- les traitements serveur (clé secrète) n'ont pas d'utilisateur
     and not public.has_any_role(array['admin', 'expert', 'direction']::public.app_role[]) then
    raise exception 'Validation ou publication réservée aux experts, à la direction et aux administrateurs';
  end if;
  if new.status is distinct from old.status and new.status in ('validated', 'published', 'rejected') then
    new.reviewed_by := auth.uid();
    new.reviewed_at := now();
  end if;
  if new.status = 'published' and old.status is distinct from 'published' then
    new.portal_published_at := now();
  end if;
  return new;
end; $$;
create trigger documents_status_guard before update of status on public.documents
  for each row execute function public.documents_guard_status();

create table public.document_categories (
  document_id uuid not null references public.documents(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  confidence  numeric(4,3) check (confidence between 0 and 1),
  origin      public.assign_origin not null default 'human',
  primary key (document_id, category_id)
);
create index document_categories_cat on public.document_categories (category_id);

-- ---------------------------------------------------------------------
-- Collectes
-- ---------------------------------------------------------------------
create table public.collection_jobs (
  id              uuid primary key default gen_random_uuid(),
  source_id       uuid references public.sources(id) on delete set null,
  status          public.job_status not null default 'queued',
  trigger         text not null default 'scheduled' check (trigger in ('scheduled', 'manual')),
  started_at      timestamptz,
  finished_at     timestamptz,
  items_found     integer not null default 0,
  items_new       integer not null default 0,
  items_duplicate integer not null default 0,
  error           text,
  requested_by    uuid references auth.users(id) on delete set null default auth.uid(),
  created_at      timestamptz not null default now()
);
create index collection_jobs_source on public.collection_jobs (source_id, created_at desc);

create table public.collection_logs (
  id         bigint generated always as identity primary key,
  job_id     uuid not null references public.collection_jobs(id) on delete cascade,
  level      text not null default 'info' check (level in ('debug', 'info', 'warning', 'error')),
  message    text not null,
  created_at timestamptz not null default now()
);
create index collection_logs_job on public.collection_logs (job_id, id);

-- ---------------------------------------------------------------------
-- Recherche publique (RLS appliquée : security invoker)
-- ---------------------------------------------------------------------
create or replace function public.search_documents(q text, category uuid default null, lim integer default 20, off integer default 0)
returns table (id uuid, title text, summary text, url text, doi text, published_on date,
               doc_type public.doc_type, access public.doc_access, language text, rank real)
language sql stable security invoker set search_path = '' as $$
  with query as (
    select case when coalesce(trim(q), '') = '' then null
                else websearch_to_tsquery('simple', extensions.unaccent('extensions.unaccent'::regdictionary, q)) end as tsq
  )
  select d.id, d.title, coalesce(d.summary, left(d.abstract, 400)), d.url, d.doi, d.published_on,
         d.doc_type, d.access, d.language,
         case when query.tsq is null then 0
              else ts_rank(d.search_vector, query.tsq) + extensions.similarity(d.title, q) end::real
  from public.documents d, query
  where (query.tsq is null or d.search_vector @@ query.tsq or extensions.similarity(d.title, q) > 0.3)
    and (category is null or exists (select 1 from public.document_categories dc
                                     where dc.document_id = d.id and dc.category_id = category))
  order by 10 desc, d.published_on desc nulls last
  limit least(greatest(lim, 1), 100) offset greatest(off, 0);
$$;

-- ---------------------------------------------------------------------
-- Audit
-- ---------------------------------------------------------------------
create trigger audit_companies after insert or update or delete on public.companies
  for each row execute function public.audit_trigger();
create trigger audit_company_members after insert or update or delete on public.company_members
  for each row execute function public.audit_trigger();
create trigger audit_sources after insert or update or delete on public.sources
  for each row execute function public.audit_trigger();
create trigger audit_documents_status after update of status on public.documents
  for each row when (old.status is distinct from new.status) execute function public.audit_trigger();

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.companies           enable row level security;
alter table public.company_members     enable row level security;
alter table public.sources             enable row level security;
alter table public.source_categories   enable row level security;
alter table public.documents           enable row level security;
alter table public.document_categories enable row level security;
alter table public.collection_jobs     enable row level security;
alter table public.collection_logs     enable row level security;

-- Entreprises : équipe CRT en lecture, CRM/direction/admin en écriture, membres sur la leur
create policy companies_read on public.companies for select to authenticated
  using (public.is_staff() or public.is_company_member(id));
create policy companies_staff_insert on public.companies for insert to authenticated
  with check (public.has_any_role(array['admin', 'crm', 'direction']::public.app_role[]));
create policy companies_update on public.companies for update to authenticated
  using (public.has_any_role(array['admin', 'crm', 'direction']::public.app_role[])
         or exists (select 1 from public.company_members m where m.company_id = companies.id
                    and m.user_id = (select auth.uid()) and m.member_role = 'owner'))
  with check (public.has_any_role(array['admin', 'crm', 'direction']::public.app_role[])
         or exists (select 1 from public.company_members m where m.company_id = companies.id
                    and m.user_id = (select auth.uid()) and m.member_role = 'owner'));
create policy companies_admin_delete on public.companies for delete to authenticated
  using (public.has_role('admin'));

create policy company_members_read on public.company_members for select to authenticated
  using (user_id = (select auth.uid()) or public.is_staff());
create policy company_members_manage on public.company_members for all to authenticated
  using (public.has_any_role(array['admin', 'crm']::public.app_role[]))
  with check (public.has_any_role(array['admin', 'crm']::public.app_role[]));

-- Sources : réservées à l'équipe CRT ; gestion admin/veille
create policy sources_staff_read on public.sources for select to authenticated using (public.is_staff());
create policy sources_manage on public.sources for all to authenticated
  using (public.has_any_role(array['admin', 'veille']::public.app_role[]))
  with check (public.has_any_role(array['admin', 'veille']::public.app_role[]));
create policy source_categories_staff_read on public.source_categories for select to authenticated using (public.is_staff());
create policy source_categories_manage on public.source_categories for all to authenticated
  using (public.has_any_role(array['admin', 'veille']::public.app_role[]))
  with check (public.has_any_role(array['admin', 'veille']::public.app_role[]));

-- Documents : publiés visibles par tous ; le reste par l'équipe CRT
create policy documents_public_read on public.documents for select to anon, authenticated
  using (status = 'published');
create policy documents_staff_read on public.documents for select to authenticated using (public.is_staff());
create policy documents_insert on public.documents for insert to authenticated
  with check (public.has_any_role(array['admin', 'veille', 'expert']::public.app_role[])
              and status not in ('validated', 'published'));
create policy documents_update on public.documents for update to authenticated
  using (public.has_any_role(array['admin', 'veille', 'expert', 'direction']::public.app_role[]))
  with check (public.has_any_role(array['admin', 'veille', 'expert', 'direction']::public.app_role[]));
create policy documents_admin_delete on public.documents for delete to authenticated
  using (public.has_role('admin'));

create policy document_categories_read on public.document_categories for select to anon, authenticated
  using (public.is_staff() or exists (select 1 from public.documents d
                                      where d.id = document_id and d.status = 'published'));
create policy document_categories_manage on public.document_categories for all to authenticated
  using (public.has_any_role(array['admin', 'veille', 'expert']::public.app_role[]))
  with check (public.has_any_role(array['admin', 'veille', 'expert']::public.app_role[]));

-- Collectes : équipe CRT en lecture ; admin/veille peuvent demander une collecte manuelle
create policy collection_jobs_read on public.collection_jobs for select to authenticated using (public.is_staff());
create policy collection_jobs_request on public.collection_jobs for insert to authenticated
  with check (public.has_any_role(array['admin', 'veille']::public.app_role[])
              and status = 'queued' and trigger = 'manual');
create policy collection_logs_read on public.collection_logs for select to authenticated using (public.is_staff());

-- ---------------------------------------------------------------------
-- Droits
-- ---------------------------------------------------------------------
revoke all on public.companies, public.company_members, public.sources, public.source_categories,
              public.documents, public.document_categories, public.collection_jobs, public.collection_logs
  from anon, authenticated;
grant select on public.documents, public.document_categories to anon;
grant select, insert, update, delete on public.companies, public.company_members, public.sources,
  public.source_categories, public.documents, public.document_categories to authenticated;
grant select, insert on public.collection_jobs to authenticated;
grant select on public.collection_logs to authenticated;
revoke execute on function public.is_company_member(uuid) from public, anon;
grant execute on function public.is_company_member(uuid) to authenticated;
grant execute on function public.search_documents(text, uuid, integer, integer) to anon, authenticated;
