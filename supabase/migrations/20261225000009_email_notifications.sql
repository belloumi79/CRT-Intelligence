-- Notifications par e-mail (Brevo) : préférences par utilisateur (opt-in), alertes immédiates,
-- résumé quotidien, désinscription en un clic, journal d'envoi sans doublon. Non destructive.

create table public.notification_preferences (
  user_id            uuid primary key references auth.users(id) on delete cascade,
  email_enabled      boolean not null default false,          -- consentement explicite (opt-in)
  immediate          boolean not null default true,           -- alerte dès qu'une notification arrive
  daily_digest       boolean not null default true,           -- résumé quotidien à 7 h (Tunis)
  category_ids       uuid[] not null default '{}',            -- domaines de veille suivis (vide = tous)
  include_regulatory boolean not null default true,           -- textes réglementaires validés par un expert
  unsubscribe_token  uuid not null unique default gen_random_uuid(),
  consented_at       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create trigger notification_preferences_touch before update on public.notification_preferences
  for each row execute function public.touch_updated_at();

-- Date du consentement, horodatée côté serveur ; le jeton ne se modifie pas depuis le client
create or replace function public.notification_preferences_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and auth.uid() is not null and new.unsubscribe_token is distinct from old.unsubscribe_token then
    raise exception 'Jeton de désinscription non modifiable';
  end if;
  if new.email_enabled and (tg_op = 'INSERT' or not old.email_enabled) then new.consented_at := now(); end if;
  if not new.email_enabled then new.consented_at := null; end if;
  return new;
end; $$;
create trigger notification_preferences_guard before insert or update on public.notification_preferences
  for each row execute function public.notification_preferences_guard();

-- Une notification n'est envoyée par e-mail qu'une fois
alter table public.notifications add column if not exists emailed_at timestamptz;

create table public.email_outbox (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid references auth.users(id) on delete cascade,
  dedupe_key       text not null unique,
  kind             text not null check (kind in ('immediate', 'digest')),
  notification_ids uuid[] not null default '{}',
  subject          text not null,
  status           text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'skipped')),
  attempts         smallint not null default 0,
  provider_id      text,
  last_error       text,
  created_at       timestamptz not null default now(),
  sent_at          timestamptz
);
create index email_outbox_day on public.email_outbox (created_at desc);

alter table public.notification_preferences enable row level security;
alter table public.email_outbox enable row level security;

create policy notif_prefs_self_read on public.notification_preferences for select to authenticated
  using (user_id = (select auth.uid()) or public.has_role('admin'));
create policy notif_prefs_self_insert on public.notification_preferences for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy notif_prefs_self_update on public.notification_preferences for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notif_prefs_self_delete on public.notification_preferences for delete to authenticated
  using (user_id = (select auth.uid()));

-- Journal d'envoi : lecture administrateur ; écriture par la fonction serveur seulement (service_role)
create policy email_outbox_admin_read on public.email_outbox for select to authenticated using (public.has_role('admin'));

-- Désinscription en un clic depuis le lien d'un e-mail (sans connexion)
create or replace function public.unsubscribe_email(p_token uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.notification_preferences set email_enabled = false where unsubscribe_token = p_token;
  return found;
end; $$;
revoke all on function public.unsubscribe_email(uuid) from public;
grant execute on function public.unsubscribe_email(uuid) to anon, authenticated;

-- Destinataires (fonction serveur uniquement) : adresse confirmée, préférences et langue
create or replace function public.email_recipients()
returns table (user_id uuid, email text, language text, immediate boolean, daily_digest boolean,
               category_ids uuid[], include_regulatory boolean, unsubscribe_token uuid, is_staff boolean)
language sql stable security definer set search_path = '' as $$
  select p.user_id, u.email::text, coalesce(pr.preferred_language, 'fr'), p.immediate, p.daily_digest,
         p.category_ids, p.include_regulatory, p.unsubscribe_token,
         exists (select 1 from public.user_roles r where r.user_id = p.user_id
                 and r.role in ('admin', 'direction', 'expert', 'veille', 'crm'))
    from public.notification_preferences p
    join auth.users u on u.id = p.user_id
    left join public.profiles pr on pr.id = p.user_id
   where p.email_enabled and u.email is not null and u.email_confirmed_at is not null and u.deleted_at is null;
$$;
revoke all on function public.email_recipients() from public, anon, authenticated;
grant execute on function public.email_recipients() to service_role;

-- Réserve atomique des notifications à envoyer (évite tout doublon si deux passages se chevauchent)
create or replace function public.claim_notifications_for_email(p_user uuid, p_limit int default 20)
returns setof public.notifications language sql volatile security definer set search_path = '' as $$
  update public.notifications n set emailed_at = now()
   where n.id in (select id from public.notifications
                   where user_id = p_user and emailed_at is null and read_at is null
                     and created_at > now() - interval '2 days'
                   order by created_at limit p_limit for update skip locked)
  returning n.*;
$$;
revoke all on function public.claim_notifications_for_email(uuid, int) from public, anon, authenticated;
grant execute on function public.claim_notifications_for_email(uuid, int) to service_role;

-- Planification : alertes toutes les 10 minutes, résumé quotidien à 06:00 UTC (07:00 à Tunis)
select cron.schedule('crt-notify-10min', '4-59/10 * * * *', $$
  select net.http_post(
    url := 'https://lyfylxnnjoozroqdsmlc.supabase.co/functions/v1/notify?mode=immediate',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-collect-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'collect_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 120000);
$$);
select cron.schedule('crt-notify-digest', '0 6 * * *', $$
  select net.http_post(
    url := 'https://lyfylxnnjoozroqdsmlc.supabase.co/functions/v1/notify?mode=digest',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-collect-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'collect_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 150000);
$$);
