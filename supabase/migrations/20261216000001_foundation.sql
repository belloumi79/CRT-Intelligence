-- =====================================================================
-- CRT Intelligence — Migration 0001 : socle (identité, rôles, taxonomie,
-- paramètres, journal d'audit). Non destructive : uniquement des CREATE.
-- =====================================================================

create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;
create extension if not exists vector with schema extensions;

-- ---------------------------------------------------------------------
-- Rôles applicatifs
-- ---------------------------------------------------------------------
create type public.app_role as enum
  ('admin','direction','expert','veille','crm','industriel','partenaire');

create table public.roles (
  code        public.app_role primary key,
  label_fr    text not null,
  label_en    text not null,
  label_ar    text not null,
  description text,
  is_staff    boolean not null default false
);

insert into public.roles (code,label_fr,label_en,label_ar,description,is_staff) values
 ('admin','Administrateur','Administrator','مدير النظام','Administration complète de la plateforme',true),
 ('direction','Direction','Management','الإدارة','Tableaux de bord et validation institutionnelle',true),
 ('expert','Expert CRT','CRT Expert','خبير المركز','Qualification des contenus et des demandes',true),
 ('veille','Responsable veille','Watch Officer','مسؤول اليقظة','Sources, collectes et fiches de veille',true),
 ('crm','Responsable CRM','CRM Officer','مسؤول العلاقات','Entreprises, demandes et opportunités',true),
 ('industriel','Industriel','Industrial user','صناعي','Espace entreprise',false),
 ('partenaire','Partenaire','Partner','شريك','Espace partenaire',false);

create table public.profiles (
  id                 uuid primary key references auth.users(id) on delete cascade,
  full_name          text,
  organization       text,
  job_title          text,
  preferred_language text not null default 'fr' check (preferred_language in ('fr','en','ar')),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table public.user_roles (
  user_id    uuid not null references auth.users(id) on delete cascade,
  role       public.app_role not null references public.roles(code),
  granted_by uuid references auth.users(id),
  granted_at timestamptz not null default now(),
  primary key (user_id, role)
);
create index user_roles_role_idx on public.user_roles(role);

-- Fonctions d'autorisation (security definer : évitent la récursion RLS)
create or replace function public.has_role(_role public.app_role)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.user_roles
                 where user_id = (select auth.uid()) and role = _role);
$$;

create or replace function public.has_any_role(_roles public.app_role[])
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.user_roles
                 where user_id = (select auth.uid()) and role = any(_roles));
$$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.user_roles ur join public.roles r on r.code = ur.role
                 where ur.user_id = (select auth.uid()) and r.is_staff);
$$;

create or replace function public.current_user_roles()
returns setof public.app_role language sql stable security definer set search_path = ''
as $$ select role from public.user_roles where user_id = (select auth.uid()); $$;

-- Horodatage générique
create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end; $$;

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- Création automatique du profil + rôle « industriel » à l'inscription
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, preferred_language)
  values (new.id,
          nullif(new.raw_user_meta_data->>'full_name',''),
          coalesce(nullif(new.raw_user_meta_data->>'preferred_language',''),'fr'));
  insert into public.user_roles (user_id, role) values (new.id, 'industriel');
  return new;
end; $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- Taxonomie textile (administrable, hiérarchique, multilingue)
-- ---------------------------------------------------------------------
create table public.categories (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique check (slug ~ '^[a-z0-9-]+$'),
  parent_id   uuid references public.categories(id) on delete restrict,
  name_fr     text not null,
  name_en     text,
  name_ar     text,
  description text,
  status      text not null default 'active' check (status in ('active','proposed','archived')),
  sort_order  int not null default 0,
  created_by  uuid references auth.users(id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index categories_parent_idx on public.categories(parent_id);
create trigger categories_touch before update on public.categories
  for each row execute function public.touch_updated_at();

insert into public.categories (slug,name_fr,name_en,name_ar,sort_order) values
 ('filature','Filature','Spinning','الغزل',10),
 ('tissage','Tissage','Weaving','النسيج',20),
 ('tricotage','Tricotage','Knitting','التريكو',30),
 ('confection','Confection','Garment manufacturing','صناعة الملابس',40),
 ('teinture','Teinture','Dyeing','الصباغة',50),
 ('impression-textile','Impression textile','Textile printing','الطباعة على النسيج',60),
 ('ennoblissement','Ennoblissement','Finishing','التجهيز',70),
 ('fibres-naturelles','Fibres naturelles','Natural fibres','الألياف الطبيعية',80),
 ('fibres-synthetiques','Fibres synthétiques','Synthetic fibres','الألياف الاصطناعية',90),
 ('textiles-techniques','Textiles techniques','Technical textiles','المنسوجات التقنية',100),
 ('textile-intelligent','Textile intelligent','Smart textiles','المنسوجات الذكية',110),
 ('recyclage-textile','Recyclage textile','Textile recycling','إعادة تدوير النسيج',120),
 ('economie-circulaire','Économie circulaire','Circular economy','الاقتصاد الدائري',130),
 ('industrie-4-0','Industrie 4.0','Industry 4.0','الصناعة 4.0',140),
 ('ia-industrielle','Intelligence artificielle industrielle','Industrial AI','الذكاء الاصطناعي الصناعي',150),
 ('equipements-machines','Équipements et machines','Equipment and machinery','المعدات والآلات',160),
 ('qualite-essais','Qualité et essais','Quality and testing','الجودة والاختبارات',170),
 ('environnement','Environnement','Environment','البيئة',180),
 ('reglementation','Réglementation','Regulation','التشريعات',190),
 ('marches-internationaux','Marchés internationaux','International markets','الأسواق الدولية',200);

-- ---------------------------------------------------------------------
-- Paramètres système et journal d'audit
-- ---------------------------------------------------------------------
create table public.system_settings (
  key         text primary key,
  value       jsonb not null,
  is_public   boolean not null default false,
  description text,
  updated_by  uuid references auth.users(id),
  updated_at  timestamptz not null default now()
);
insert into public.system_settings (key,value,is_public,description) values
 ('platform.name','"CRT Intelligence"',true,'Nom de la plateforme'),
 ('platform.tagline','"Anticiper. Analyser. Innover. Connecter."',true,'Signature'),
 ('platform.languages','["fr","en","ar"]',true,'Langues actives'),
 ('ai.provider','"none"',false,'Fournisseur IA actif : none | ollama | supabase-gte (embeddings)');

create table public.audit_logs (
  id          bigint generated always as identity primary key,
  actor_id    uuid references auth.users(id) on delete set null,
  action      text not null,
  entity_type text not null,
  entity_id   text,
  details     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index audit_logs_created_idx on public.audit_logs(created_at desc);

create or replace function public.audit_trigger()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), lower(tg_op), tg_table_name,
          coalesce((case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end)->>'id',
                   (case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end)->>'user_id',
                   (case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end)->>'key'),
          jsonb_build_object('old', case when tg_op<>'INSERT' then to_jsonb(old) end,
                             'new', case when tg_op<>'DELETE' then to_jsonb(new) end));
  return coalesce(new, old);
end; $$;

create trigger audit_user_roles after insert or update or delete on public.user_roles
  for each row execute function public.audit_trigger();
create trigger audit_system_settings after insert or update or delete on public.system_settings
  for each row execute function public.audit_trigger();
create trigger audit_categories after insert or update or delete on public.categories
  for each row execute function public.audit_trigger();

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.roles           enable row level security;
alter table public.profiles        enable row level security;
alter table public.user_roles      enable row level security;
alter table public.categories      enable row level security;
alter table public.system_settings enable row level security;
alter table public.audit_logs      enable row level security;

-- roles : lecture publique, aucune écriture via l'API
create policy roles_read on public.roles for select using (true);

-- profiles
create policy profiles_self_read on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.is_staff());
create policy profiles_self_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy profiles_admin_update on public.profiles for update to authenticated
  using (public.has_role('admin')) with check (public.has_role('admin'));

-- user_roles : chacun voit ses rôles ; seul l'admin attribue / retire
create policy user_roles_read on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()) or public.has_any_role(array['admin','direction']::public.app_role[]));
create policy user_roles_admin_insert on public.user_roles for insert to authenticated
  with check (public.has_role('admin'));
create policy user_roles_admin_delete on public.user_roles for delete to authenticated
  using (public.has_role('admin') and user_id <> (select auth.uid()));

-- categories : lecture publique des actives ; gestion admin / veille / expert
create policy categories_public_read on public.categories for select
  using (status = 'active' or public.is_staff());
create policy categories_manage_insert on public.categories for insert to authenticated
  with check (public.has_any_role(array['admin','veille','expert']::public.app_role[]));
create policy categories_manage_update on public.categories for update to authenticated
  using (public.has_any_role(array['admin','veille','expert']::public.app_role[]))
  with check (public.has_any_role(array['admin','veille','expert']::public.app_role[]));

-- system_settings
create policy settings_public_read on public.system_settings for select
  using (is_public or public.is_staff());
create policy settings_admin_write on public.system_settings for update to authenticated
  using (public.has_role('admin')) with check (public.has_role('admin'));
create policy settings_admin_insert on public.system_settings for insert to authenticated
  with check (public.has_role('admin'));

-- audit_logs : lecture admin / direction ; écriture uniquement par triggers
create policy audit_read on public.audit_logs for select to authenticated
  using (public.has_any_role(array['admin','direction']::public.app_role[]));

-- Privilèges : on retire les droits par défaut trop larges puis on accorde le minimum
revoke all on public.audit_logs from anon;
revoke insert, update, delete on public.roles from anon, authenticated;
grant execute on function public.has_role(public.app_role), public.has_any_role(public.app_role[]),
  public.is_staff(), public.current_user_roles() to anon, authenticated;
revoke execute on function public.handle_new_user(), public.audit_trigger() from anon, authenticated, public;
