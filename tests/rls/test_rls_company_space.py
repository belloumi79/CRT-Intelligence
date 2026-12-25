"""Tests RLS : auto-inscription entreprise, garde-fous, suivi des demandes (migration 0008).
Chaque cas tourne dans une transaction annulée (ROLLBACK).
Usage : SUPABASE_ACCESS_TOKEN=... python3 tests/rls/test_rls_company_space.py
"""
import json, os, subprocess, sys
REF = os.environ.get('SUPABASE_PROJECT_REF', 'lyfylxnnjoozroqdsmlc')
TOKEN = os.environ.get('SUPABASE_ACCESS_TOKEN', '')

def q(sql):
    cmd = ["curl", "-s", "-X", "POST", f"https://api.supabase.com/v1/projects/{REF}/database/query",
           "-H", "Content-Type: application/json"]
    if TOKEN:
        cmd += ["-H", f"Authorization: Bearer {TOKEN}"]
    return subprocess.run(cmd + ["--data-binary", "@-"], input=json.dumps({"query": sql}),
                          capture_output=True, text=True).stdout

VEILLE, EXPERT, INDUS, OTHER, CRM, DIR = ('aaaaaaaa-0000-0000-0000-00000000000%d' % i for i in range(1, 7))
SETUP = "begin;\n" + "".join(
    f"insert into auth.users (id,instance_id,aud,role,email,raw_user_meta_data,created_at,updated_at) values "
    f"('{u}','00000000-0000-0000-0000-000000000000','authenticated','authenticated','{n}@test.local','{{}}',now(),now());\n"
    for u, n in [(VEILLE, 'veille'), (EXPERT, 'expert'), (INDUS, 'indus'), (OTHER, 'other'), (CRM, 'crm'), (DIR, 'dir')]) + f"""
insert into public.user_roles(user_id, role) values ('{VEILLE}','veille'),('{EXPERT}','expert'),('{CRM}','crm'),('{DIR}','direction');
insert into public.sources(id,name,kind,url) values ('bbbbbbbb-0000-0000-0000-000000000001','Test RSS','rss','https://example.org/feed');
insert into public.documents(id,title,fingerprint,status,abstract) values
 ('cccccccc-0000-0000-0000-000000000001','Recyclage chimique du polyester','fp-pub','published','Dépolymérisation enzymatique du PET textile'),
 ('cccccccc-0000-0000-0000-000000000002','Brouillon interne','fp-draft','to_review',null);
insert into public.companies(id,name) values ('dddddddd-0000-0000-0000-000000000001','Textile Démo SARL'),('dddddddd-0000-0000-0000-000000000002','Autre SA');
insert into public.company_members(company_id,user_id,member_role) values ('dddddddd-0000-0000-0000-000000000001','{INDUS}','owner');
insert into public.services(id,title_fr,status) values ('eeeeeeee-0000-0000-0000-000000000001','Prestation test active','actif'),('eeeeeeee-0000-0000-0000-000000000002','Prestation test brouillon','brouillon');
insert into public.crm_opportunities(id,company_id,title) values ('ffffffff-0000-0000-0000-000000000001','dddddddd-0000-0000-0000-000000000001','Opportunité test');
insert into public.service_requests(id,company_id,subject,message,requested_by) values ('99999999-0000-0000-0000-000000000001','dddddddd-0000-0000-0000-000000000001','Essai abrasion','Demande de devis test','{INDUS}');
insert into public.publications(id,kind,title) values ('88888888-0000-0000-0000-000000000001','bulletin','Bulletin test');
insert into public.technologies(id,name) values ('77777777-0000-0000-0000-000000000001','Techno test');
"""

def as_user(uid, sql):
    claims = json.dumps({"sub": uid, "role": "authenticated"})
    return f"set local role authenticated; set local request.jwt.claims = '{claims}'; {sql}"

NEWU = 'aaaaaaaa-0000-0000-0000-000000000007'
SETUP += ("insert into auth.users (id,instance_id,aud,role,email,raw_user_meta_data,created_at,updated_at) values "
          f"('{NEWU}','00000000-0000-0000-0000-000000000000','authenticated','authenticated','new@test.local','{{}}',now(),now());\n")
CASES = [
    ("anon_ne_sinscrit_pas", "set local role anon; select public.register_my_company('Anon SARL')", "permission denied"),
    ("inscription_cree_prospect_owner", as_user(NEWU, "select public.register_my_company('Nouvelle Textile SARL','Monastir','Ksar Hellal','https://exemple.tn','10-49') is not null as ok") + "; reset role; select (select status from public.companies where name='Nouvelle Textile SARL')='prospect' and exists(select 1 from public.company_members m join public.companies c on c.id=m.company_id where c.name='Nouvelle Textile SARL' and m.member_role='owner') as ok"),
    ("inscription_notifie_crm", as_user(NEWU, "select public.register_my_company('Notif Textile SA')") + f"; reset role; select count(*)>=1 as ok from public.notifications where user_id='{CRM}' and kind='company_signup'"),
    ("une_seule_entreprise_par_compte", as_user(INDUS, "select public.register_my_company('Deuxième SARL')"), "déjà rattaché"),
    ("site_invalide_refuse", as_user(NEWU, "select public.register_my_company('Site SARL',null,null,'javascript:alert(1)')"), "site invalide"),
    ("owner_modifie_sa_fiche", as_user(INDUS, "update public.companies set city='Sousse' where id='dddddddd-0000-0000-0000-000000000001' returning city='Sousse' as ok")),
    ("owner_ne_change_pas_statut", as_user(INDUS, "update public.companies set status='inactive' where id='dddddddd-0000-0000-0000-000000000001'"), "équipe CRM"),
    ("owner_ne_change_pas_demo", as_user(INDUS, "update public.companies set is_demo=true where id='dddddddd-0000-0000-0000-000000000001'"), "équipe CRM"),
    ("owner_ne_voit_pas_autre_entreprise", as_user(INDUS, "select count(*)=1 as ok from public.companies")),
    ("crm_change_statut", as_user(CRM, "update public.companies set status='prospect' where id='dddddddd-0000-0000-0000-000000000001' returning true as ok")),
    ("reponse_notifie_industriel", as_user(CRM, "update public.services set status='actif' where false; update public.service_requests set status='repondue', response='Devis joint' where id::text like '99999999%'") + f"; reset role; select count(*)=1 as ok from public.notifications where user_id='{INDUS}' and kind='request_update' and link='/espace'"),
    ("industriel_lit_sa_notification", as_user(CRM, "update public.service_requests set status='en_cours' where id::text like '99999999%'") + "; reset role; " + as_user(INDUS, "select count(*)=1 as ok from public.notifications where kind='request_update'")),
    ("membre_non_owner_ne_modifie_pas", f"insert into public.company_members(company_id,user_id,member_role) values ('dddddddd-0000-0000-0000-000000000001','{OTHER}','member'); " + as_user(OTHER, "with u as (update public.companies set city='X' returning 1) select count(*)=0 as ok from u")),
]

fails = 0
for case in CASES:
    name, sql = case[0], case[1]
    expected_error = case[2] if len(case) > 2 else None
    out = q(SETUP + sql + ";\nrollback;")
    ok = ('"ok":true' in out) or (expected_error is not None and expected_error in out)
    fails += not ok
    print("PASS" if ok else "FAIL", name, "" if ok else out[:300])
print("TOTAL", len(CASES), "FAILS", fails)
sys.exit(1 if fails else 0)
