-- P4 (issu de ProdTrack) : prestations réalisées, heures-homme, facturation, statistiques par entreprise.
-- Non destructive : uniquement des créations.

-- ---------------------------------------------------------------------
-- Personnel du CRT (peut ne pas avoir de compte sur la plateforme)
-- ---------------------------------------------------------------------
create table public.staff_members (
  id         uuid primary key default gen_random_uuid(),
  full_name  text not null check (length(trim(full_name)) > 2),
  job_title  text,
  user_id    uuid unique references auth.users(id) on delete set null,
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Prestations réalisées pour une entreprise
-- ---------------------------------------------------------------------
create table public.service_deliveries (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references public.companies(id) on delete restrict,
  service_id     uuid references public.services(id) on delete set null,
  opportunity_id uuid references public.crm_opportunities(id) on delete set null,
  request_id     uuid references public.service_requests(id) on delete set null,
  category       text not null check (category in ('fes', 'formation', 'assistance_technique', 'diagnostic', 'plan_action', 'essai_laboratoire', 'developpement_produit', 'autre')),
  title          text not null check (length(trim(title)) > 2),
  description    text,
  start_date     date not null default current_date,
  end_date       date,
  status         text not null default 'planifiee' check (status in ('planifiee', 'en_cours', 'realisee', 'annulee')),
  lead_staff_id  uuid references public.staff_members(id) on delete set null,
  participants   integer check (participants >= 0),          -- formations
  is_demo        boolean not null default false,
  created_by     uuid references auth.users(id) on delete set null default auth.uid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint delivery_dates check (end_date is null or end_date >= start_date)
);
create index service_deliveries_company on public.service_deliveries (company_id, start_date desc);
create index service_deliveries_period on public.service_deliveries (start_date);

-- Facturation : table séparée, visible seulement par la direction, le CRM et les admins
create table public.delivery_billing (
  delivery_id    uuid primary key references public.service_deliveries(id) on delete cascade,
  amount_ht      numeric(12, 3) not null default 0 check (amount_ht >= 0),    -- TND
  vat_rate       numeric(5, 2) not null default 19 check (vat_rate between 0 and 100),
  invoice_ref    text,
  invoice_date   date,
  payment_status text not null default 'non_facture' check (payment_status in ('non_facture', 'facture', 'paye_partiel', 'paye', 'annule')),
  paid_amount    numeric(12, 3) not null default 0 check (paid_amount >= 0),
  paid_at        date,
  notes          text,
  updated_by     uuid references auth.users(id) on delete set null default auth.uid(),
  updated_at     timestamptz not null default now(),
  constraint invoiced_needs_ref check (payment_status in ('non_facture', 'annule') or invoice_ref is not null)
);

-- ---------------------------------------------------------------------
-- Heures-homme (feuille de temps journalière)
-- ---------------------------------------------------------------------
create table public.timesheet_entries (
  id          uuid primary key default gen_random_uuid(),
  staff_id    uuid not null references public.staff_members(id) on delete restrict,
  work_date   date not null,
  hours       numeric(4, 2) not null check (hours > 0 and hours <= 24),
  delivery_id uuid references public.service_deliveries(id) on delete set null,
  activity    text not null check (length(trim(activity)) > 1),
  created_by  uuid references auth.users(id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index timesheet_staff_date on public.timesheet_entries (staff_id, work_date);
create index timesheet_delivery on public.timesheet_entries (delivery_id);

-- Pas plus de 24 h par personne et par jour
create or replace function public.timesheet_day_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare total numeric;
begin
  select coalesce(sum(hours), 0) into total from public.timesheet_entries
   where staff_id = new.staff_id and work_date = new.work_date and id <> new.id;
  if total + new.hours > 24 then
    raise exception 'Plus de 24 heures saisies pour cette personne le %', new.work_date;
  end if;
  return new;
end; $$;
create trigger timesheet_day_guard before insert or update on public.timesheet_entries
  for each row execute function public.timesheet_day_guard();

create trigger staff_members_touch before update on public.staff_members for each row execute function public.touch_updated_at();
create trigger service_deliveries_touch before update on public.service_deliveries for each row execute function public.touch_updated_at();
create trigger delivery_billing_touch before update on public.delivery_billing for each row execute function public.touch_updated_at();
create trigger timesheet_entries_touch before update on public.timesheet_entries for each row execute function public.touch_updated_at();

create trigger audit_service_deliveries after insert or update or delete on public.service_deliveries for each row execute function public.audit_trigger();
create trigger audit_delivery_billing after insert or update or delete on public.delivery_billing for each row execute function public.audit_trigger();
create trigger audit_timesheet_entries after update or delete on public.timesheet_entries for each row execute function public.audit_trigger();

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.staff_members      enable row level security;
alter table public.service_deliveries enable row level security;
alter table public.delivery_billing   enable row level security;
alter table public.timesheet_entries  enable row level security;

-- Personnel : lecture équipe ; gestion CRM / direction / admin
create policy staff_read on public.staff_members for select to authenticated using (public.is_staff());
create policy staff_write on public.staff_members for insert to authenticated
  with check (public.has_any_role(array['admin', 'crm', 'direction']::public.app_role[]));
create policy staff_update on public.staff_members for update to authenticated
  using (public.has_any_role(array['admin', 'crm', 'direction']::public.app_role[]))
  with check (public.has_any_role(array['admin', 'crm', 'direction']::public.app_role[]));
create policy staff_delete on public.staff_members for delete to authenticated using (public.has_role('admin'));

-- Prestations : équipe (sauf veille) ; l'industriel voit celles de son entreprise
create policy deliveries_read on public.service_deliveries for select to authenticated
  using (public.has_any_role(array['admin', 'crm', 'direction', 'expert']::public.app_role[])
         or (public.is_company_member(company_id) and status <> 'annulee' and not is_demo));
create policy deliveries_insert on public.service_deliveries for insert to authenticated
  with check (public.has_any_role(array['admin', 'crm', 'direction']::public.app_role[]));
create policy deliveries_update on public.service_deliveries for update to authenticated
  using (public.has_any_role(array['admin', 'crm', 'direction']::public.app_role[]))
  with check (public.has_any_role(array['admin', 'crm', 'direction']::public.app_role[]));
create policy deliveries_delete on public.service_deliveries for delete to authenticated using (public.has_role('admin'));

-- Facturation : direction, CRM (secrétariat) et admin uniquement
create policy billing_read on public.delivery_billing for select to authenticated
  using (public.has_any_role(array['admin', 'crm', 'direction']::public.app_role[]));
create policy billing_insert on public.delivery_billing for insert to authenticated
  with check (public.has_any_role(array['admin', 'crm', 'direction']::public.app_role[]));
create policy billing_update on public.delivery_billing for update to authenticated
  using (public.has_any_role(array['admin', 'crm', 'direction']::public.app_role[]))
  with check (public.has_any_role(array['admin', 'crm', 'direction']::public.app_role[]));
create policy billing_delete on public.delivery_billing for delete to authenticated using (public.has_role('admin'));

-- Heures : CRM / direction / admin pour tous ; un expert pour sa propre fiche personnel
create policy timesheet_read on public.timesheet_entries for select to authenticated
  using (public.has_any_role(array['admin', 'crm', 'direction']::public.app_role[])
         or exists (select 1 from public.staff_members s where s.id = staff_id and s.user_id = (select auth.uid())));
create policy timesheet_insert on public.timesheet_entries for insert to authenticated
  with check (public.has_any_role(array['admin', 'crm', 'direction']::public.app_role[])
              or exists (select 1 from public.staff_members s where s.id = staff_id and s.user_id = (select auth.uid())));
create policy timesheet_update on public.timesheet_entries for update to authenticated
  using (public.has_any_role(array['admin', 'crm', 'direction']::public.app_role[])
         or (created_by = (select auth.uid()) and work_date >= current_date - 7))
  with check (public.has_any_role(array['admin', 'crm', 'direction']::public.app_role[])
              or exists (select 1 from public.staff_members s where s.id = staff_id and s.user_id = (select auth.uid())));
create policy timesheet_delete on public.timesheet_entries for delete to authenticated
  using (public.has_any_role(array['admin', 'crm', 'direction']::public.app_role[]));

-- ---------------------------------------------------------------------
-- Statistiques par entreprise (security invoker : chacun ne voit que ce que la RLS lui permet ;
-- les montants restent nuls pour qui n'a pas accès à la facturation)
-- ---------------------------------------------------------------------
create or replace function public.company_activity_stats(p_from date default null, p_to date default null)
returns table (
  company_id uuid, company_name text, deliveries bigint, realisees bigint,
  fes bigint, formations bigint, assistances bigint, diagnostics bigint, plans_action bigint, essais bigint, autres bigint,
  hours numeric, amount_ht numeric, amount_paid numeric, last_delivery date)
language sql stable security invoker set search_path = '' as $$
  select c.id, c.name,
         count(d.id),
         count(d.id) filter (where d.status = 'realisee'),
         count(d.id) filter (where d.category = 'fes'),
         count(d.id) filter (where d.category = 'formation'),
         count(d.id) filter (where d.category = 'assistance_technique'),
         count(d.id) filter (where d.category = 'diagnostic'),
         count(d.id) filter (where d.category = 'plan_action'),
         count(d.id) filter (where d.category = 'essai_laboratoire'),
         count(d.id) filter (where d.category in ('developpement_produit', 'autre')),
         coalesce(sum((select sum(t.hours) from public.timesheet_entries t where t.delivery_id = d.id)), 0),
         sum(b.amount_ht),
         sum(b.paid_amount),
         max(d.start_date)
    from public.companies c
    join public.service_deliveries d on d.company_id = c.id and d.status <> 'annulee'
    left join public.delivery_billing b on b.delivery_id = d.id
   where (p_from is null or d.start_date >= p_from) and (p_to is null or d.start_date <= p_to)
   group by c.id, c.name
   order by count(d.id) desc, c.name;
$$;
grant execute on function public.company_activity_stats(date, date) to authenticated;
