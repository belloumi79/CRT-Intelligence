-- Écrans CRM et espace industriel : auto-inscription d'une entreprise, garde-fous
-- sur la fiche entreprise, notifications de suivi des demandes. Non destructive.

-- ---------------------------------------------------------------------
-- Un propriétaire d'entreprise ne modifie ni le statut CRM ni l'étiquette démo
-- ---------------------------------------------------------------------
create or replace function public.companies_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.has_any_role(array['admin', 'crm', 'direction']::public.app_role[]) then
    if new.status is distinct from old.status or new.is_demo is distinct from old.is_demo
       or new.created_by is distinct from old.created_by then
      raise exception 'Seule l''équipe CRM peut modifier le statut d''une entreprise';
    end if;
  end if;
  return new;
end; $$;
create trigger companies_guard before update on public.companies
  for each row execute function public.companies_guard();

-- ---------------------------------------------------------------------
-- Auto-inscription : un utilisateur connecté déclare son entreprise
-- (une seule entreprise par compte ; statut « prospect » ; équipe CRM notifiée)
-- ---------------------------------------------------------------------
create or replace function public.register_my_company(
  p_name text, p_governorate text default null, p_city text default null,
  p_website text default null, p_size_band text default null, p_description text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); cid uuid;
begin
  if uid is null then raise exception 'Connexion requise'; end if;
  if exists (select 1 from public.company_members where user_id = uid) then
    raise exception 'Ce compte est déjà rattaché à une entreprise';
  end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Nom d''entreprise requis'; end if;
  if p_website is not null and p_website !~* '^https?://' then raise exception 'Adresse du site invalide'; end if;

  insert into public.companies (name, governorate, city, website, size_band, description, status, created_by)
  values (trim(p_name), nullif(trim(p_governorate), ''), nullif(trim(p_city), ''), nullif(trim(p_website), ''),
          nullif(p_size_band, ''), nullif(trim(p_description), ''), 'prospect', uid)
  returning id into cid;
  insert into public.company_members (company_id, user_id, member_role) values (cid, uid, 'owner');

  insert into public.notifications (user_id, kind, title, body, link)
  select distinct ur.user_id, 'company_signup', 'Nouvelle entreprise inscrite : ' || left(trim(p_name), 120),
         'Inscription en ligne, à qualifier.', '/admin/entreprises/' || cid
    from public.user_roles ur where ur.role in ('crm', 'admin');
  return cid;
end; $$;
revoke all on function public.register_my_company(text, text, text, text, text, text) from public, anon;
grant execute on function public.register_my_company(text, text, text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- Suivi des demandes : l'industriel est notifié quand le CRM change le statut ou répond
-- ---------------------------------------------------------------------
create or replace function public.notify_request_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status or new.response is distinct from old.response then
    insert into public.notifications (user_id, kind, title, body, link)
    values (new.requested_by, 'request_update', 'Votre demande : ' || left(new.subject, 120),
            case new.status when 'en_cours' then 'Demande prise en charge.'
                            when 'repondue' then 'Le CRT a répondu à votre demande.'
                            when 'close' then 'Demande clôturée.' else 'Demande mise à jour.' end,
            '/espace');
  end if;
  return new;
end; $$;
create trigger service_requests_notify_update after update on public.service_requests
  for each row when (old.requested_by is not null) execute function public.notify_request_update();

-- La notification de nouvelle demande pointe vers l'écran de traitement
-- (inchangé : /admin/demandes existe désormais)

-- Index utiles aux écrans
create index if not exists crm_opportunities_owner on public.crm_opportunities (owner_id);
create index if not exists service_requests_status on public.service_requests (status, created_at desc);
