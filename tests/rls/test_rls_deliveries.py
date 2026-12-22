"""Tests RLS P4 : prestations réalisées, facturation, heures-homme, statistiques (migration 0007).
Chaque cas tourne dans une transaction annulée (ROLLBACK).
Usage : SUPABASE_ACCESS_TOKEN=... python3 tests/rls/test_rls_deliveries.py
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

SETUP += f"""
insert into public.staff_members(id,full_name,user_id) values ('66666666-0000-0000-0000-000000000001','Expert Test','{EXPERT}'),('66666666-0000-0000-0000-000000000002','Technicien Sans Compte',null);
insert into public.service_deliveries(id,company_id,category,title,status) values
 ('55555555-0000-0000-0000-000000000001','dddddddd-0000-0000-0000-000000000001','formation','Formation test','realisee'),
 ('55555555-0000-0000-0000-000000000002','dddddddd-0000-0000-0000-000000000002','diagnostic','Diagnostic autre','realisee');
insert into public.delivery_billing(delivery_id,amount_ht,invoice_ref,payment_status,paid_amount) values ('55555555-0000-0000-0000-000000000001',1200,'F-TEST-1','paye',1200);
insert into public.timesheet_entries(staff_id,work_date,hours,delivery_id,activity) values ('66666666-0000-0000-0000-000000000002','2026-12-01',7,'55555555-0000-0000-0000-000000000001','Animation');
"""
D1 = "'55555555-0000-0000-0000-000000000001'"
CASES = [
    ("anon_ne_voit_rien", "set local role anon; select (select count(*) from public.service_deliveries)=0 and (select count(*) from public.delivery_billing)=0 as ok"),
    ("veille_ne_voit_pas_prestations", as_user(VEILLE, "select count(*)=0 as ok from public.service_deliveries where id::text like '55555555%'")),
    ("expert_lit_prestations", as_user(EXPERT, "select count(*)=2 as ok from public.service_deliveries where id::text like '55555555%'")),
    ("expert_ne_voit_pas_montants", as_user(EXPERT, "select count(*)=0 as ok from public.delivery_billing")),
    ("expert_ne_cree_pas_prestation", as_user(EXPERT, "insert into public.service_deliveries(company_id,category,title) values ('dddddddd-0000-0000-0000-000000000001','fes','FES test')"), "row-level security"),
    ("crm_cree_prestation", as_user(CRM, "insert into public.service_deliveries(company_id,category,title) values ('dddddddd-0000-0000-0000-000000000001','fes','FES test') returning created_by is not null as ok")),
    ("crm_voit_et_saisit_facturation", as_user(CRM, f"update public.delivery_billing set paid_amount=1000, payment_status='paye_partiel' where delivery_id={D1} returning true as ok")),
    ("facture_exige_reference", as_user(CRM, "insert into public.delivery_billing(delivery_id,amount_ht,payment_status) values ('55555555-0000-0000-0000-000000000002',500,'facture')"), "invoiced_needs_ref"),
    ("industriel_voit_sa_prestation", as_user(INDUS, "select count(*)=1 as ok from public.service_deliveries where id::text like '55555555%'")),
    ("industriel_ne_voit_pas_facturation", as_user(INDUS, "select count(*)=0 as ok from public.delivery_billing")),
    ("industriel_ne_voit_pas_heures", as_user(INDUS, "select count(*)=0 as ok from public.timesheet_entries")),
    ("autre_ne_voit_rien", as_user(OTHER, "select count(*)=0 as ok from public.service_deliveries")),
    ("expert_saisit_ses_heures", as_user(EXPERT, "insert into public.timesheet_entries(staff_id,work_date,hours,activity) values ('66666666-0000-0000-0000-000000000001',current_date,3,'Essais'); select true as ok")),
    ("expert_ne_saisit_pas_pour_autrui", as_user(EXPERT, "insert into public.timesheet_entries(staff_id,work_date,hours,activity) values ('66666666-0000-0000-0000-000000000002',current_date,3,'Essais')"), "row-level security"),
    ("expert_ne_voit_que_ses_heures", as_user(EXPERT, "select count(*)=0 as ok from public.timesheet_entries")),
    ("max_24h_par_jour", as_user(CRM, "insert into public.timesheet_entries(staff_id,work_date,hours,activity) values ('66666666-0000-0000-0000-000000000002','2026-12-01',18,'Trop')"), "Plus de 24 heures"),
    ("crm_saisit_heures_technicien", as_user(CRM, "insert into public.timesheet_entries(staff_id,work_date,hours,activity) values ('66666666-0000-0000-0000-000000000002','2026-12-01',1,'Rangement'); select true as ok")),
    ("stats_direction_avec_montants", as_user(DIR, "select fes+formations>=1 and hours=7 and amount_ht=1200 as ok from public.company_activity_stats() where company_id='dddddddd-0000-0000-0000-000000000001'")),
    ("stats_expert_sans_montants", as_user(EXPERT, "select formations=1 and amount_ht is null as ok from public.company_activity_stats() where company_id='dddddddd-0000-0000-0000-000000000001'")),
    ("stats_industriel_son_entreprise", as_user(INDUS, "select count(*)=1 and bool_and(company_id='dddddddd-0000-0000-0000-000000000001') as ok from public.company_activity_stats()")),
    ("audit_facturation", as_user(CRM, f"update public.delivery_billing set notes='x' where delivery_id={D1}") + "; reset role; select count(*)>=1 as ok from public.audit_logs where entity_type='delivery_billing' and created_at>now()-interval '1 minute'"),
    ("dates_coherentes", as_user(CRM, f"update public.service_deliveries set start_date='2026-12-10', end_date='2026-12-01' where id={D1}"), "delivery_dates"),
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
