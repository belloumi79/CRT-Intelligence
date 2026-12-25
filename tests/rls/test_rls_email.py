"""Tests RLS : préférences e-mail, désinscription, journal d'envoi (migration 0009).
Chaque cas tourne dans une transaction annulée (ROLLBACK).
Usage : SUPABASE_ACCESS_TOKEN=... python3 tests/rls/test_rls_email.py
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

SETUP += f"""insert into public.notification_preferences(user_id,email_enabled,unsubscribe_token) values ('{INDUS}',true,'12345678-0000-0000-0000-000000000001');
insert into public.email_outbox(user_id,dedupe_key,kind,subject) values ('{INDUS}','test-key','digest','Sujet test');
insert into public.user_roles(user_id, role) values ('{OTHER}','admin');
"""
CASES = [
    ("lit_ses_preferences", as_user(INDUS, "select count(*)=1 and bool_and(consented_at is not null) as ok from public.notification_preferences")),
    ("ne_lit_pas_celles_d_autrui", as_user(CRM, "select count(*)=0 as ok from public.notification_preferences")),
    ("cree_ses_preferences_opt_in_par_defaut", as_user(CRM, f"insert into public.notification_preferences(user_id) values ('{CRM}') returning email_enabled=false and consented_at is null as ok")),
    ("ne_cree_pas_pour_autrui", as_user(CRM, f"insert into public.notification_preferences(user_id,email_enabled) values ('{DIR}',true)"), "row-level security"),
    ("ne_modifie_pas_autrui", as_user(CRM, f"with u as (update public.notification_preferences set email_enabled=false where user_id='{INDUS}' returning 1) select count(*)=0 as ok from u")),
    ("jeton_non_modifiable", as_user(INDUS, "update public.notification_preferences set unsubscribe_token=gen_random_uuid()"), "non modifiable"),
    ("desactivation_efface_consentement", as_user(INDUS, "update public.notification_preferences set email_enabled=false returning consented_at is null as ok")),
    ("desinscription_anonyme", "set local role anon; select public.unsubscribe_email('12345678-0000-0000-0000-000000000001') as ok"),
    ("desinscription_effective", "set local role anon; select public.unsubscribe_email('12345678-0000-0000-0000-000000000001'); reset role; select email_enabled=false as ok from public.notification_preferences where user_id='" + INDUS + "'"),
    ("mauvais_jeton_sans_effet", "set local role anon; select public.unsubscribe_email(gen_random_uuid())=false as ok"),
    ("anon_ne_lit_pas_destinataires", "set local role anon; select * from public.email_recipients()", "permission denied"),
    ("authentifie_ne_lit_pas_destinataires", as_user(INDUS, "select * from public.email_recipients()"), "permission denied"),
    ("authentifie_ne_reserve_pas", as_user(INDUS, f"select * from public.claim_notifications_for_email('{INDUS}')"), "permission denied"),
    ("journal_invisible_aux_autres", as_user(INDUS, "select count(*)=0 as ok from public.email_outbox")),
    ("journal_lisible_admin", as_user(OTHER, "select count(*)>=1 as ok from public.email_outbox")),
    ("journal_non_ecrit_par_client", as_user(OTHER, "insert into public.email_outbox(dedupe_key,kind,subject) values ('x','digest','s')"), "row-level security"),
    ("reservation_sans_doublon", f"insert into public.notifications(user_id,kind,title) values ('{INDUS}','x','t'); select count(*)=1 as ok from public.claim_notifications_for_email('{INDUS}'); select count(*)=0 as ok from public.claim_notifications_for_email('{INDUS}')"),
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
