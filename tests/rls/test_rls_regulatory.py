"""Tests RLS de la veille réglementaire (migration 0006).
Chaque cas tourne dans une transaction annulée (ROLLBACK).
Usage : SUPABASE_ACCESS_TOKEN=... python3 tests/rls/test_rls_regulatory.py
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
insert into public.reg_documents(id,source_id,source_ref,kind,title,original_url) select 'cccccccc-1111-0000-0000-000000000001', id, 'test:1','edition','JORT test','http://www.iort.gov.tn' from public.reg_sources where code='iort';
insert into public.reg_articles(id,document_id,position,title) values ('cccccccc-2222-0000-0000-000000000001','cccccccc-1111-0000-0000-000000000001',1,'Décret test textile');
insert into public.reg_analyses(id,article_id,relevance_level,ai_summary) values ('cccccccc-3333-0000-0000-000000000001','cccccccc-2222-0000-0000-000000000001','elevee','Résumé IA test');
"""

def as_user(uid, sql):
    claims = json.dumps({"sub": uid, "role": "authenticated"})
    return f"set local role authenticated; set local request.jwt.claims = '{claims}'; {sql}"

A = "'cccccccc-3333-0000-0000-000000000001'"
CASES = [
    ("anon_ne_voit_pas_sources", "set local role anon; select count(*)=0 as ok from public.reg_sources"),
    ("anon_ne_voit_pas_jort", "set local role anon; select count(*)=0 as ok from public.reg_articles"),
    ("anon_ne_voit_pas_analyses", "set local role anon; select count(*)=0 as ok from public.reg_analyses"),
    ("industriel_ne_voit_pas_analyses", as_user(INDUS, "select count(*)=0 as ok from public.reg_analyses")),
    ("industriel_ne_voit_pas_logs", as_user(INDUS, "select count(*)=0 as ok from public.reg_scraping_logs")),
    ("veille_voit_textes", as_user(VEILLE, "select count(*)>=1 as ok from public.reg_articles where id='cccccccc-2222-0000-0000-000000000001'")),
    ("veille_ne_valide_pas", as_user(VEILLE, f"with u as (update public.reg_analyses set human_validation_status='validee' where id={A} returning 1) select count(*)=0 as ok from u")),
    ("expert_valide_trace", as_user(EXPERT, f"update public.reg_analyses set human_validation_status='validee' where id={A} returning validated_by='{EXPERT}' and validated_at is not null as ok")),
    ("crm_ne_valide_pas", as_user(CRM, f"with u as (update public.reg_analyses set human_validation_status='validee' where id={A} returning 1) select count(*)=0 as ok from u")),
    ("staff_ne_cree_pas_document", as_user(VEILLE, "insert into public.reg_documents(source_id,source_ref,title,original_url) select id,'x','x','http://x' from public.reg_sources limit 1"), "row-level security"),
    ("staff_ne_cree_pas_analyse", as_user(EXPERT, "insert into public.reg_analyses(article_id,relevance_level) values ('cccccccc-2222-0000-0000-000000000001','faible')"), "row-level security"),
    ("veille_ne_modifie_pas_source", as_user(VEILLE, "with u as (update public.reg_sources set is_active=false returning 1) select count(*)=0 as ok from u")),
    ("alerte_unique_par_texte", "insert into public.reg_alerts(article_id,alert_level,title) values ('cccccccc-2222-0000-0000-000000000001','importante','a'),('cccccccc-2222-0000-0000-000000000001','importante','b')", "duplicate key"),
    ("ref_source_unique", "insert into public.reg_documents(source_id,source_ref,title,original_url) select source_id,'test:1','y','http://y' from public.reg_documents where id='cccccccc-1111-0000-0000-000000000001'", "duplicate key"),
    ("anon_ne_lit_pas_archives", "set local role anon; select count(*)=0 as ok from storage.objects where bucket_id='regulatory'"),
    ("industriel_ne_lit_pas_archives", as_user(INDUS, "select count(*)=0 as ok from storage.objects where bucket_id='regulatory'")),
    ("bucket_prive", "select not public as ok from storage.buckets where id='regulatory'"),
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
