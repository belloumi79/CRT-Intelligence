"""Tests RLS du noyau de veille (migration 0002).
Chaque cas tourne dans une transaction annulée (ROLLBACK).
Usage : SUPABASE_ACCESS_TOKEN=... python3 tests/rls/test_rls_watch.py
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

VEILLE, EXPERT, INDUS, OTHER = ('aaaaaaaa-0000-0000-0000-00000000000%d' % i for i in range(1, 5))
SETUP = "begin;\n" + "".join(
    f"insert into auth.users (id,instance_id,aud,role,email,raw_user_meta_data,created_at,updated_at) values "
    f"('{u}','00000000-0000-0000-0000-000000000000','authenticated','authenticated','{n}@test.local','{{}}',now(),now());\n"
    for u, n in [(VEILLE, 'veille'), (EXPERT, 'expert'), (INDUS, 'indus'), (OTHER, 'other')]) + f"""
insert into public.user_roles(user_id, role) values ('{VEILLE}','veille'),('{EXPERT}','expert');
insert into public.sources(id,name,kind,url) values ('bbbbbbbb-0000-0000-0000-000000000001','Test RSS','rss','https://example.org/feed');
insert into public.documents(id,title,fingerprint,status,abstract) values
 ('cccccccc-0000-0000-0000-000000000001','Recyclage chimique du polyester','fp-pub','published','Dépolymérisation enzymatique du PET textile'),
 ('cccccccc-0000-0000-0000-000000000002','Brouillon interne','fp-draft','to_review',null);
insert into public.companies(id,name) values ('dddddddd-0000-0000-0000-000000000001','Textile Démo SARL'),('dddddddd-0000-0000-0000-000000000002','Autre SA');
insert into public.company_members(company_id,user_id,member_role) values ('dddddddd-0000-0000-0000-000000000001','{INDUS}','owner');
"""

def as_user(uid, sql):
    claims = json.dumps({"sub": uid, "role": "authenticated"})
    return f"set local role authenticated; set local request.jwt.claims = '{claims}'; {sql}"

CASES = [
    ("anon_voit_uniquement_publies", "set local role anon; select count(*)=1 and bool_and(status='published') as ok from public.documents"),
    ("anon_recherche_sans_accents", "set local role anon; select count(*)=1 as ok from public.search_documents('depolymerisation')"),
    ("anon_recherche_titre_fr", "update public.documents set title_fr='Tissage zorglubien', translation_status='done' where fingerprint='fp-pub'; set local role anon; select count(*)=1 and bool_and(machine_translated) and bool_and(title_original='Recyclage chimique du polyester') as ok from public.search_documents('zorglubien')"),
    ("anon_traduction_brouillon_invisible", "update public.documents set title_fr='Secret zorglubien' where fingerprint='fp-draft'; set local role anon; select count(*)=0 as ok from public.search_documents('secret zorglubien')"),
    ("industriel_ne_valide_pas_traduction", as_user(INDUS, "with u as (update public.documents set translation_status='reviewed' where fingerprint='fp-pub' returning 1) select count(*)=0 as ok from u")),
    ("anon_recherche_ignore_brouillon", "set local role anon; select count(*)=0 as ok from public.search_documents('brouillon')"),
    ("anon_aucune_source", "set local role anon; select count(*)=0 as ok from public.sources", "permission denied"),
    ("industriel_aucune_source", as_user(INDUS, "select count(*)=0 as ok from public.sources")),
    ("industriel_voit_sa_seule_entreprise", as_user(INDUS, "select count(*)=1 as ok from public.companies")),
    ("industriel_modifie_son_entreprise", as_user(INDUS, "with u as (update public.companies set city='Monastir' returning 1) select count(*)=1 as ok from u")),
    ("autre_ne_voit_aucune_entreprise", as_user(OTHER, "select count(*)=0 as ok from public.companies")),
    ("industriel_ne_cree_pas_document", as_user(INDUS, "insert into public.documents(title,fingerprint) values ('x','fp-x')"), "row-level security"),
    ("veille_voit_brouillons", as_user(VEILLE, "select count(*)=2 as ok from public.documents where fingerprint in ('fp-pub','fp-draft')")),
    ("veille_ajoute_source", as_user(VEILLE, "insert into public.sources(name,kind,url) values ('Crossref','api','https://api.crossref.org/works'); select true as ok")),
    ("veille_ne_publie_pas", as_user(VEILLE, "update public.documents set status='published' where fingerprint='fp-draft'"), "réservée aux experts"),
    ("veille_ne_cree_pas_publie", as_user(VEILLE, "insert into public.documents(title,fingerprint,status) values ('x','fp-y','published')"), "row-level security"),
    ("expert_publie_et_trace", as_user(EXPERT, "update public.documents set status='published' where fingerprint='fp-draft'; select (reviewed_by is not null and portal_published_at is not null) as ok from public.documents where fingerprint='fp-draft'")),
    ("publication_journalisee", as_user(EXPERT, "update public.documents set status='published' where fingerprint='fp-draft'; reset role; select count(*)=1 as ok from public.audit_logs where entity_type='documents'")),
    ("veille_demande_collecte_manuelle", as_user(VEILLE, "insert into public.collection_jobs(source_id,trigger) values ('bbbbbbbb-0000-0000-0000-000000000001','manual'); select true as ok")),
    ("industriel_ne_demande_pas_collecte", as_user(INDUS, "insert into public.collection_jobs(trigger) values ('manual')"), "row-level security"),
    ("doublon_doi_refuse", "insert into public.documents(title,fingerprint,doi) values ('a','f1','10.1/ABC'),('b','f2','10.1/abc')", "duplicate key"),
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
