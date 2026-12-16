-- =====================================================================
-- CRT Intelligence — Migration 0005 : Phase 2 lot B
-- Catalogue de prestations, CRM (opportunités, interactions), demandes
-- des industriels, technologies et radar, publications, notifications.
-- Aucune donnée CRT n'est créée ici : le catalogue réel sera saisi par le CRT.
-- Non destructive.
-- =====================================================================

create type public.crm_stage as enum
  ('prospect', 'contact', 'qualification', 'besoin', 'offre', 'negociation', 'gagne', 'perdu');
create type public.interaction_kind as enum ('appel', 'email', 'reunion', 'visite', 'note');
create type public.request_status   as enum ('nouvelle', 'en_cours', 'repondue', 'close');
create type public.radar_ring       as enum ('adopter', 'essayer', 'evaluer', 'surveiller');
create type public.content_status   as enum ('brouillon', 'relecture', 'publie', 'archive');
create type public.publication_kind as enum ('bulletin', 'fiche_technologique', 'rapport', 'note_reglementaire', 'etude');

-- ---------------------------------------------------------------------
-- Catalogue de prestations (saisi par le CRT ; démo étiquetée is_demo)
-- ---------------------------------------------------------------------
create table public.services (
  id           uuid primary key default gen_random_uuid(),
  code         text unique,
  title_fr     text not null check (length(trim(title_fr)) > 2),
  title_en     text,
  title_ar     text,
  description  text,
  category_id  uuid references public.categories(id) on delete set null,
  status       text not null default 'brouillon' check (status in ('brouillon', 'actif', 'archive')),
  is_demo      boolean not null default false,
  created_by   uuid references auth.users(id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- CRM : opportunités et interactions (interne à l'équipe CRT)
-- ---------------------------------------------------------------------
create table public.crm_opportunities (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies(id) on delete cascade,
  service_id      uuid references public.services(id) on delete set null,
  title           text not null check (length(trim(title)) > 2),
  stage           public.crm_stage not null default 'prospect',
  estimated_value numeric(12, 3) check (estimated_value >= 0),   -- TND
  expected_close  date,
  owner_id        uuid references auth.users(id) on delete set null default auth.uid(),
  notes           text,
  lost_reason     text,
  is_demo         boolean not null default false,
  created_by      uuid references auth.users(id) on delete set null default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint lost_needs_reason check (stage <> 'perdu' or lost_reason is not null)
);
create index crm_opportunities_company on public.crm_opportunities (company_id);
create index crm_opportunities_stage on public.crm_opportunities (stage);

create table public.crm_interactions (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references public.companies(id) on delete cascade,
  opportunity_id uuid references public.crm_opportunities(id) on delete set null,
  kind           public.interaction_kind not null,
  occurred_at    timestamptz not null default now(),
  summary        text not null check (length(trim(summary)) > 2),
  next_step      text,
  next_step_on   date,
  author_id      uuid references auth.users(id) on delete set null default auth.uid(),
  created_at     timestamptz not null default now()
);
create index crm_interactions_company on public.crm_interactions (company_id, occurred_at desc);

-- ---------------------------------------------------------------------
-- Demandes des industriels (espace entreprise)
-- ---------------------------------------------------------------------
create table public.service_requests (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies(id) on delete cascade,
  service_id   uuid references public.services(id) on delete set null,
  subject      text not null check (length(trim(subject)) > 2),
  message      text not null check (length(trim(message)) > 5),
  status       public.request_status not null default 'nouvelle',
  assigned_to  uuid references auth.users(id) on delete set null,
  response     text,
  requested_by uuid not null references auth.users(id) on delete cascade default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index service_requests_company on public.service_requests (company_id, created_at desc);

-- ---------------------------------------------------------------------
-- Technologies et radar technologique
-- ---------------------------------------------------------------------
create table public.technologies (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) > 1),
  description text,
  category_id uuid references public.categories(id) on delete set null,
  trl         smallint check (trl between 1 and 9),
  ring        public.radar_ring,
  rationale   text,                                   -- justification de la position sur le radar
  status      public.content_status not null default 'brouillon',
  is_demo     boolean not null default false,
  reviewed_by uuid references auth.users(id) on delete set null,
  published_at timestamptz,
  created_by  uuid references auth.users(id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create table public.technology_documents (
  technology_id uuid references public.technologies(id) on delete cascade,
  document_id   uuid references public.documents(id) on delete cascade,
  primary key (technology_id, document_id)
);

-- ---------------------------------------------------------------------
-- Publications du CRT (bulletins, fiches, rapports)
-- ---------------------------------------------------------------------
create table public.publications (
  id           uuid primary key default gen_random_uuid(),
  kind         public.publication_kind not null,
  title        text not null check (length(trim(title)) > 2),
  summary      text,
  body         text,
  language     text not null default 'fr' check (language in ('fr', 'en', 'ar')),
  status       public.content_status not null default 'brouillon',
  is_demo      boolean not null default false,
  approved_by  uuid references auth.users(id) on delete set null,
  published_at timestamptz,
  created_by   uuid references auth.users(id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create table public.publication_documents (
  publication_id uuid references public.publications(id) on delete cascade,
  document_id    uuid references public.documents(id) on delete cascade,
  primary key (publication_id, document_id)
);

-- ---------------------------------------------------------------------
-- Notifications (créées par le serveur ou les triggers ; lues par leur destinataire)
-- ---------------------------------------------------------------------
create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  kind       text not null,
  title      text not null,
  body       text,
  link       text check (link is null or link like '/%'),   -- liens internes uniquement
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user on public.notifications (user_id, created_at desc) where read_at is null;

-- ---------------------------------------------------------------------
-- updated_at
-- ---------------------------------------------------------------------
create trigger services_touch before update on public.services for each row execute function public.touch_updated_at();
create trigger crm_opportunities_touch before update on public.crm_opportunities for each row execute function public.touch_updated_at();
create trigger service_requests_touch before update on public.service_requests for each row execute function public.touch_updated_at();
create trigger technologies_touch before update on public.technologies for each row execute function public.touch_updated_at();
create trigger publications_touch before update on public.publications for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- Contrôles de publication
-- ---------------------------------------------------------------------
-- Radar : publication par experts, direction ou administrateurs
create or replace function public.technologies_guard_status()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'publie' and (tg_op = 'INSERT' or old.status is distinct from 'publie') then
    if auth.uid() is not null and not public.has_any_role(array['admin', 'expert', 'direction']::public.app_role[]) then
      raise exception 'Publication du radar réservée aux experts, à la direction et aux administrateurs';
    end if;
    new.reviewed_by := auth.uid();
    new.published_at := now();
  end if;
  return new;
end; $$;
create trigger technologies_guard before insert or update on public.technologies
  for each row execute function public.technologies_guard_status();

-- Publications institutionnelles : publication par la direction ou les administrateurs uniquement
create or replace function public.publications_guard_status()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'publie' and (tg_op = 'INSERT' or old.status is distinct from 'publie') then
    if auth.uid() is not null and not public.has_any_role(array['admin', 'direction']::public.app_role[]) then
      raise exception 'Publication institutionnelle réservée à la direction et aux administrateurs';
    end if;
    new.approved_by := auth.uid();
    new.published_at := now();
  end if;
  return new;
end; $$;
create trigger publications_guard before insert or update on public.publications
  for each row execute function public.publications_guard_status();

-- Demande d'un industriel : le statut et la réponse ne sont modifiables que par l'équipe CRM
create or replace function public.service_requests_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.has_any_role(array['admin', 'crm', 'direction']::public.app_role[]) then
    if tg_op = 'INSERT' then
      new.status := 'nouvelle'; new.response := null; new.assigned_to := null; new.requested_by := auth.uid();
    elsif new.status is distinct from old.status or new.response is distinct from old.response
       or new.assigned_to is distinct from old.assigned_to or new.company_id is distinct from old.company_id then
      raise exception 'Seule l''équipe CRM peut traiter une demande';
    end if;
  end if;
  return new;
end; $$;
create trigger service_requests_guard before insert or update on public.service_requests
  for each row execute function public.service_requests_guard();

-- Notification de l'équipe CRM à chaque nouvelle demande
create or replace function public.notify_new_request()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (user_id, kind, title, body, link)
  select distinct ur.user_id, 'service_request', 'Nouvelle demande : ' || left(new.subject, 120),
         (select c.name from public.companies c where c.id = new.company_id), '/admin/demandes'
  from public.user_roles ur where ur.role in ('crm', 'admin');
  return new;
end; $$;
create trigger service_requests_notify after insert on public.service_requests
  for each row execute function public.notify_new_request();

-- Une notification ne peut changer que son état de lecture
create or replace function public.notifications_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null and (new.user_id <> old.user_id or new.title <> old.title or new.kind <> old.kind
     or new.body is distinct from old.body or new.link is distinct from old.link) then
    raise exception 'Seul l''état de lecture d''une notification est modifiable';
  end if;
  return new;
end; $$;
create trigger notifications_guard before update on public.notifications
  for each row execute function public.notifications_guard();

-- ---------------------------------------------------------------------
-- Audit
-- ---------------------------------------------------------------------
create trigger audit_services after insert or update or delete on public.services for each row execute function public.audit_trigger();
create trigger audit_crm_opportunities after insert or update or delete on public.crm_opportunities for each row execute function public.audit_trigger();
create trigger audit_service_requests after update of status on public.service_requests for each row execute function public.audit_trigger();
create trigger audit_technologies after update of status on public.technologies for each row execute function public.audit_trigger();
create trigger audit_publications after insert or update or delete on public.publications for each row execute function public.audit_trigger();

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.services              enable row level security;
alter table public.crm_opportunities     enable row level security;
alter table public.crm_interactions      enable row level security;
alter table public.service_requests      enable row level security;
alter table public.technologies          enable row level security;
alter table public.technology_documents  enable row level security;
alter table public.publications          enable row level security;
alter table public.publication_documents enable row level security;
alter table public.notifications         enable row level security;

-- Prestations : catalogue actif public ; gestion CRM / direction / admin
create policy services_public_read on public.services for select to anon, authenticated using (status = 'actif');
create policy services_staff_read on public.services for select to authenticated using (public.is_staff());
create policy services_write on public.services for insert to authenticated
  with check (public.has_any_role(array['admin', 'crm', 'direction']::public.app_role[]));
create policy services_update on public.services for update to authenticated
  using (public.has_any_role(array['admin', 'crm', 'direction']::public.app_role[]))
  with check (public.has_any_role(array['admin', 'crm', 'direction']::public.app_role[]));
create policy services_delete on public.services for delete to authenticated using (public.has_role('admin'));

-- CRM : interne (CRM, direction, admin en écriture ; experts en lecture)
create policy crm_opp_read on public.crm_opportunities for select to authenticated
  using (public.has_any_role(array['admin', 'crm', 'direction', 'expert']::public.app_role[]));
create policy crm_opp_insert on public.crm_opportunities for insert to authenticated
  with check (public.has_any_role(array['admin', 'crm', 'direction']::public.app_role[]));
create policy crm_opp_update on public.crm_opportunities for update to authenticated
  using (public.has_any_role(array['admin', 'crm', 'direction']::public.app_role[]))
  with check (public.has_any_role(array['admin', 'crm', 'direction']::public.app_role[]));
create policy crm_opp_delete on public.crm_opportunities for delete to authenticated using (public.has_role('admin'));

create policy crm_int_read on public.crm_interactions for select to authenticated
  using (public.has_any_role(array['admin', 'crm', 'direction', 'expert']::public.app_role[]));
create policy crm_int_insert on public.crm_interactions for insert to authenticated
  with check (public.has_any_role(array['admin', 'crm', 'direction', 'expert']::public.app_role[])
              and author_id = (select auth.uid()));
create policy crm_int_update on public.crm_interactions for update to authenticated
  using (author_id = (select auth.uid()) or public.has_role('admin'))
  with check (author_id = (select auth.uid()) or public.has_role('admin'));
create policy crm_int_delete on public.crm_interactions for delete to authenticated using (public.has_role('admin'));

-- Demandes : l'industriel pour son entreprise ; l'équipe CRM pour toutes
create policy requests_read on public.service_requests for select to authenticated
  using (public.is_company_member(company_id)
         or public.has_any_role(array['admin', 'crm', 'direction', 'expert']::public.app_role[]));
create policy requests_insert on public.service_requests for insert to authenticated
  with check (public.is_company_member(company_id)
              or public.has_any_role(array['admin', 'crm', 'direction']::public.app_role[]));
create policy requests_update on public.service_requests for update to authenticated
  using (requested_by = (select auth.uid()) or public.has_any_role(array['admin', 'crm', 'direction']::public.app_role[]))
  with check (requested_by = (select auth.uid()) or public.has_any_role(array['admin', 'crm', 'direction']::public.app_role[]));
create policy requests_delete on public.service_requests for delete to authenticated using (public.has_role('admin'));

-- Technologies : publiées visibles de tous ; rédaction veille / experts / direction / admin
create policy tech_public_read on public.technologies for select to anon, authenticated using (status = 'publie');
create policy tech_staff_read on public.technologies for select to authenticated using (public.is_staff());
create policy tech_insert on public.technologies for insert to authenticated
  with check (public.has_any_role(array['admin', 'expert', 'direction', 'veille']::public.app_role[]));
create policy tech_update on public.technologies for update to authenticated
  using (public.has_any_role(array['admin', 'expert', 'direction', 'veille']::public.app_role[]))
  with check (public.has_any_role(array['admin', 'expert', 'direction', 'veille']::public.app_role[]));
create policy tech_delete on public.technologies for delete to authenticated using (public.has_role('admin'));

create policy techdoc_read on public.technology_documents for select to anon, authenticated
  using (exists (select 1 from public.technologies t where t.id = technology_id and (t.status = 'publie' or public.is_staff())));
create policy techdoc_write on public.technology_documents for all to authenticated
  using (public.has_any_role(array['admin', 'expert', 'direction', 'veille']::public.app_role[]))
  with check (public.has_any_role(array['admin', 'expert', 'direction', 'veille']::public.app_role[]));

-- Publications : publiées visibles de tous ; rédaction équipe ; publication direction / admin (trigger)
create policy pub_public_read on public.publications for select to anon, authenticated using (status = 'publie');
create policy pub_staff_read on public.publications for select to authenticated using (public.is_staff());
create policy pub_insert on public.publications for insert to authenticated
  with check (public.has_any_role(array['admin', 'expert', 'direction', 'veille']::public.app_role[]));
create policy pub_update on public.publications for update to authenticated
  using (public.has_any_role(array['admin', 'expert', 'direction', 'veille']::public.app_role[]))
  with check (public.has_any_role(array['admin', 'expert', 'direction', 'veille']::public.app_role[]));
create policy pub_delete on public.publications for delete to authenticated using (public.has_role('admin'));

create policy pubdoc_read on public.publication_documents for select to anon, authenticated
  using (exists (select 1 from public.publications p where p.id = publication_id and (p.status = 'publie' or public.is_staff())));
create policy pubdoc_write on public.publication_documents for all to authenticated
  using (public.has_any_role(array['admin', 'expert', 'direction', 'veille']::public.app_role[]))
  with check (public.has_any_role(array['admin', 'expert', 'direction', 'veille']::public.app_role[]));

-- Notifications : chacun les siennes (lecture, marquage lu) ; création côté serveur uniquement
create policy notif_read on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy notif_mark_read on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notif_delete_own on public.notifications for delete to authenticated using (user_id = (select auth.uid()));
