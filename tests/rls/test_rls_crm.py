"""Tests RLS du lot B : CRM, demandes, radar, publications, notifications (migration 0005).
Chaque cas tourne dans une transaction annulée (ROLLBACK).
Usage : SUPABASE_ACCESS_TOKEN=... python3 tests/rls/test_rls_crm.py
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

CASES = [
    ("anon_voit_prestations_actives", "set local role anon; select count(*)=1 as ok from public.services where id::text like 'eeeeeeee%'"),
    ("industriel_ne_cree_pas_prestation", as_user(INDUS, "insert into public.services(title_fr) values ('xxx')"), "row-level security"),
    ("crm_cree_prestation", as_user(CRM, "insert into public.services(title_fr) values ('Nouvelle prestation'); select true as ok")),
    ("anon_ne_voit_pas_crm", "set local role anon; select count(*)=0 as ok from public.crm_opportunities"),
    ("industriel_ne_voit_pas_crm", as_user(INDUS, "select count(*)=0 as ok from public.crm_opportunities")),
    ("veille_ne_voit_pas_crm", as_user(VEILLE, "select count(*)=0 as ok from public.crm_opportunities")),
    ("expert_lit_crm", as_user(EXPERT, "select count(*)>=1 as ok from public.crm_opportunities where id::text like 'ffffffff%'")),
    ("expert_ne_modifie_pas_crm", as_user(EXPERT, "with u as (update public.crm_opportunities set stage='offre' returning 1) select count(*)=0 as ok from u")),
    ("crm_avance_pipeline", as_user(CRM, "update public.crm_opportunities set stage='offre' where id::text like 'ffffffff%' returning true as ok")),
    ("perdu_exige_motif", as_user(CRM, "update public.crm_opportunities set stage='perdu' where id::text like 'ffffffff%'"), "lost_needs_reason"),
    ("interaction_auteur_force", as_user(CRM, f"insert into public.crm_interactions(company_id,kind,summary,author_id) values ('dddddddd-0000-0000-0000-000000000001','appel','Appel test','{EXPERT}')"), "row-level security"),
    ("crm_ajoute_interaction", as_user(CRM, f"insert into public.crm_interactions(company_id,kind,summary,author_id) values ('dddddddd-0000-0000-0000-000000000001','appel','Appel test','{CRM}'); select true as ok")),
    ("industriel_voit_sa_demande", as_user(INDUS, "select count(*)=1 as ok from public.service_requests")),
    ("autre_ne_voit_pas_demande", as_user(OTHER, "select count(*)=0 as ok from public.service_requests")),
    ("autre_ne_demande_pas_pour_autrui", as_user(OTHER, "insert into public.service_requests(company_id,subject,message) values ('dddddddd-0000-0000-0000-000000000001','Sujet','Message long')"), "row-level security"),
    ("industriel_demande_statut_force", as_user(INDUS, "insert into public.service_requests(company_id,subject,message,status,response) values ('dddddddd-0000-0000-0000-000000000001','Sujet','Message long','close','ok') returning status='nouvelle' and response is null as ok")),
    ("industriel_ne_cloture_pas", as_user(INDUS, "update public.service_requests set status='close' where id::text like '99999999%'"), "équipe CRM"),
    ("crm_repond_demande", as_user(CRM, "update public.service_requests set status='repondue', response='Devis envoyé' where id::text like '99999999%' returning true as ok")),
    ("demande_notifie_crm", as_user(INDUS, "insert into public.service_requests(company_id,subject,message) values ('dddddddd-0000-0000-0000-000000000001','Nouvelle','Message long'); select true as ok") + f"; reset role; select count(*)>=1 as ok from public.notifications where user_id='{CRM}' and kind='service_request' and title like '%Nouvelle'"),
    ("notif_privee", as_user(OTHER, "select count(*)=0 as ok from public.notifications")),
    ("notif_insert_interdit", as_user(CRM, f"insert into public.notifications(user_id,kind,title) values ('{OTHER}','x','spam')"), "row-level security"),
    ("notif_seulement_lu", f"insert into public.notifications(user_id,kind,title) values ('{OTHER}','x','t'); " + as_user(OTHER, "update public.notifications set title='modifié'"), "état de lecture"),
    ("notif_marquer_lu", f"insert into public.notifications(user_id,kind,title) values ('{OTHER}','x','t'); " + as_user(OTHER, "update public.notifications set read_at=now() returning true as ok")),
    ("anon_ne_voit_pas_brouillon_pub", "set local role anon; select count(*)=0 as ok from public.publications where id::text like '88888888%'"),
    ("expert_ne_publie_pas_bulletin", as_user(EXPERT, "update public.publications set status='publie' where id::text like '88888888%'"), "direction"),
    ("veille_ne_publie_pas_directement", as_user(VEILLE, "insert into public.publications(kind,title,status) values ('bulletin','Bulletin direct','publie')"), "direction"),
    ("direction_publie_bulletin", as_user(DIR, "update public.publications set status='publie' where id::text like '88888888%' returning approved_by is not null and published_at is not null as ok")),
    ("anon_voit_bulletin_publie", as_user(DIR, "update public.publications set status='publie' where id::text like '88888888%'") + "; reset role; set local role anon; select count(*)=1 as ok from public.publications where id::text like '88888888%'"),
    ("veille_ne_publie_pas_radar", as_user(VEILLE, "update public.technologies set status='publie' where id::text like '77777777%'"), "experts"),
    ("expert_publie_radar", as_user(EXPERT, "update public.technologies set status='publie', ring='evaluer', trl=5 where id::text like '77777777%' returning published_at is not null as ok")),
    ("industriel_ne_redige_pas_radar", as_user(INDUS, "insert into public.technologies(name) values ('x')"), "row-level security"),
    ("lien_interne_seulement", "insert into public.notifications(user_id,kind,title,link) values ('" + OTHER + "','x','t','https://evil.example')", "notifications_link_check"),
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
