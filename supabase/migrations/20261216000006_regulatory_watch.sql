-- =====================================================================
-- CRT Intelligence — Migration 0006 : veille réglementaire et institutionnelle
-- Sources tunisiennes (IORT/JORT, APII, FTTH, Tunisia Textile, MFCPOLE).
-- Écriture par le moteur (clé serveur) ; lecture réservée à l'équipe CRT ;
-- aucune analyse IA n'est publiée sans validation humaine.
-- Non destructive : nouvelles tables uniquement.
-- =====================================================================

create table public.reg_sources (
  id              uuid primary key default gen_random_uuid(),
  code            text not null unique check (code ~ '^[a-z0-9_]+$'),
  name            text not null,
  base_url        text not null,
  source_type     text not null check (source_type in ('officielle', 'institutionnelle', 'professionnelle')),
  is_active       boolean not null default true,
  checks_per_day  smallint not null default 1 check (checks_per_day between 1 and 24),
  last_checked_at timestamptz,
  last_success_at timestamptz,
  last_error      text,
  consecutive_failures smallint not null default 0,
  config          jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- Documents : édition du JORT, publication, PDF téléchargé
create table public.reg_documents (
  id                 uuid primary key default gen_random_uuid(),
  source_id          uuid not null references public.reg_sources(id) on delete restrict,
  source_ref         text not null,                -- identifiant stable côté source (ex. jort:fr:2026:119)
  kind               text not null default 'publication' check (kind in ('edition', 'publication', 'piece_jointe')),
  title              text not null,
  document_type      text,
  publication_number text,
  publication_date   date,
  original_url       text not null,                -- page ou document d'origine (toujours retrouvable)
  storage_path       text,                         -- archive privée (bucket regulatory)
  mime_type          text,
  size_bytes         integer,
  original_language  text check (original_language in ('fr', 'ar', 'en', 'mixte')),
  extracted_text     text,
  content_hash       text,                         -- SHA-256 du fichier
  first_seen_at      timestamptz not null default now(),
  last_checked_at    timestamptz not null default now(),
  processing_status  text not null default 'decouvert'
    check (processing_status in ('decouvert', 'telecharge', 'extrait', 'ocr_requis', 'classe', 'analyse', 'erreur')),
  processing_error   text,
  metadata           jsonb not null default '{}'::jsonb,
  unique (source_id, source_ref)
);
create unique index reg_documents_hash on public.reg_documents (content_hash) where content_hash is not null;
create index reg_documents_date on public.reg_documents (publication_date desc nulls last);

-- Textes / dispositions (pour le JORT : une entrée par texte du sommaire)
create table public.reg_articles (
  id               uuid primary key default gen_random_uuid(),
  document_id      uuid not null references public.reg_documents(id) on delete cascade,
  position         integer not null,                -- rang dans le sommaire officiel
  section          text,                            -- ministère / rubrique
  text_type        text,                            -- loi, décret, arrêté, décision, avis…
  text_number      text,
  text_date        date,
  title            text not null,                   -- intitulé officiel (langue d'origine)
  title_ar         text,
  page_number      integer,                         -- page exacte du JORT
  original_text    text,                            -- texte officiel extrait, non modifié
  translated_text  text,
  summary          text,
  storage_path     text,
  content_hash     text,
  relevance_score  numeric(4, 3) not null default 0,
  relevance_level  text not null default 'aucune' check (relevance_level in ('elevee', 'moyenne', 'faible', 'aucune')),
  matched_keywords text[] not null default '{}',
  domains          text[] not null default '{}',
  subsectors       text[] not null default '{}',
  processing_status text not null default 'decouvert'
    check (processing_status in ('decouvert', 'telecharge', 'extrait', 'ocr_requis', 'classe', 'analyse', 'erreur')),
  created_at       timestamptz not null default now(),
  unique (document_id, position)
);
create index reg_articles_relevance on public.reg_articles (relevance_level, created_at desc);
create index reg_articles_domains on public.reg_articles using gin (domains);

-- Analyses IA : contenu officiel, résumé IA, impact potentiel et points à valider sont séparés
create table public.reg_analyses (
  id                 uuid primary key default gen_random_uuid(),
  article_id         uuid not null references public.reg_articles(id) on delete cascade,
  relevance_level    text not null check (relevance_level in ('elevee', 'moyenne', 'faible', 'aucune')),
  official_excerpt   text,                -- extrait officiel cité tel quel
  ai_summary         text,                -- résumé produit par l'IA
  impact_analysis    text,                -- impact potentiel (hypothèse, à valider)
  affected_subsectors text[] not null default '{}',
  regulatory_domains text[] not null default '{}',
  affected_companies text,
  obligations        jsonb not null default '[]'::jsonb,   -- uniquement celles écrites dans le texte
  deadlines          jsonb not null default '[]'::jsonb,   -- uniquement les dates explicites
  points_to_validate text[] not null default '{}',
  ai_model           text,
  ai_raw             jsonb,
  human_validation_status text not null default 'a_valider'
    check (human_validation_status in ('a_valider', 'validee', 'corrigee', 'rejetee')),
  validated_by       uuid references auth.users(id) on delete set null,
  validated_at       timestamptz,
  validation_note    text,
  created_at         timestamptz not null default now()
);
create index reg_analyses_article on public.reg_analyses (article_id, created_at desc);

-- Alertes (une seule par texte : pas de doublon de notification)
create table public.reg_alerts (
  id          uuid primary key default gen_random_uuid(),
  article_id  uuid not null unique references public.reg_articles(id) on delete cascade,
  alert_level text not null check (alert_level in ('importante', 'moyenne', 'information')),
  title       text not null,
  message     text,
  created_at  timestamptz not null default now()
);

-- Journal d'exécution des connecteurs
create table public.reg_scraping_logs (
  id                   uuid primary key default gen_random_uuid(),
  source_id            uuid not null references public.reg_sources(id) on delete cascade,
  started_at           timestamptz not null default now(),
  finished_at          timestamptz,
  status               text not null default 'en_cours' check (status in ('en_cours', 'succes', 'partiel', 'echec')),
  documents_found      integer not null default 0,
  documents_new        integer not null default 0,
  documents_downloaded integer not null default 0,
  documents_processed  integer not null default 0,
  errors               jsonb not null default '[]'::jsonb,
  duration_ms          integer
);
create index reg_scraping_logs_source on public.reg_scraping_logs (source_id, started_at desc);

create trigger reg_sources_touch before update on public.reg_sources for each row execute function public.touch_updated_at();

-- Validation humaine : réservée aux experts, à la direction et aux administrateurs
create or replace function public.reg_analyses_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.human_validation_status is distinct from old.human_validation_status then
    if auth.uid() is not null and not public.has_any_role(array['admin', 'expert', 'direction']::public.app_role[]) then
      raise exception 'Validation des analyses réglementaires réservée aux experts, à la direction et aux administrateurs';
    end if;
    new.validated_by := auth.uid();
    new.validated_at := now();
  end if;
  return new;
end; $$;
create trigger reg_analyses_guard before update on public.reg_analyses
  for each row execute function public.reg_analyses_guard();

create trigger audit_reg_sources after insert or update or delete on public.reg_sources for each row execute function public.audit_trigger();
create trigger audit_reg_analyses after update of human_validation_status on public.reg_analyses for each row execute function public.audit_trigger();

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.reg_sources       enable row level security;
alter table public.reg_documents     enable row level security;
alter table public.reg_articles      enable row level security;
alter table public.reg_analyses      enable row level security;
alter table public.reg_alerts        enable row level security;
alter table public.reg_scraping_logs enable row level security;

create policy reg_sources_read on public.reg_sources for select to authenticated using (public.is_staff());
create policy reg_sources_admin on public.reg_sources for update to authenticated
  using (public.has_role('admin')) with check (public.has_role('admin'));

create policy reg_documents_read on public.reg_documents for select to authenticated using (public.is_staff());
create policy reg_articles_read on public.reg_articles for select to authenticated using (public.is_staff());
create policy reg_articles_staff_update on public.reg_articles for update to authenticated
  using (public.has_any_role(array['admin', 'expert', 'direction', 'veille']::public.app_role[]))
  with check (public.has_any_role(array['admin', 'expert', 'direction', 'veille']::public.app_role[]));

create policy reg_analyses_read on public.reg_analyses for select to authenticated using (public.is_staff());
create policy reg_analyses_validate on public.reg_analyses for update to authenticated
  using (public.has_any_role(array['admin', 'expert', 'direction']::public.app_role[]))
  with check (public.has_any_role(array['admin', 'expert', 'direction']::public.app_role[]));

create policy reg_alerts_read on public.reg_alerts for select to authenticated using (public.is_staff());
create policy reg_logs_read on public.reg_scraping_logs for select to authenticated using (public.is_staff());

-- ---------------------------------------------------------------------
-- Stockage privé des documents officiels (accès équipe CRT uniquement)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('regulatory', 'regulatory', false, 20971520, array['application/pdf', 'text/plain', 'application/json'])
on conflict (id) do nothing;

create policy regulatory_staff_read on storage.objects for select to authenticated
  using (bucket_id = 'regulatory' and public.is_staff());

-- ---------------------------------------------------------------------
-- Sources (fréquences initiales du cahier des charges, modifiables par l'admin)
-- ---------------------------------------------------------------------
insert into public.reg_sources (code, name, base_url, source_type, checks_per_day, is_active, config) values
 ('iort', 'Journal officiel de la République tunisienne (IORT)', 'http://www.iort.gov.tn/WD120AWP/WD120Awp.exe/CONNECT/SITEIORT', 'officielle', 1, true, '{"language": "fr"}'),
 ('apii', 'APII – Portail de l''industrie tunisienne', 'https://www.tunisieindustrie.nat.tn/fr/home.asp', 'institutionnelle', 3, false, '{}'),
 ('ftth', 'Fédération Tunisienne du Textile et de l''Habillement (FTTH)', 'https://www.ftth.tn/', 'professionnelle', 3, false, '{}'),
 ('tunisiatextile', 'Tunisia Textile', 'http://www.tunisiatextile.com.tn/fr/pub', 'professionnelle', 2, false, '{}'),
 ('mfcpole', 'Pôle de compétitivité Monastir-El Fejja (MFCPOLE)', 'https://mfcpole.tn/', 'institutionnelle', 2, false, '{}')
on conflict (code) do nothing;
