"""Tests RLS du socle (migration 0001).
Exécute chaque cas dans une transaction annulée (ROLLBACK) : aucune donnée n'est conservée.
Usage : SUPABASE_ACCESS_TOKEN=... SUPABASE_PROJECT_REF=lyfylxnnjoozroqdsmlc python3 tests/rls/test_rls_foundation.py
"""
import json,subprocess,sys,os
REF=os.environ.get('SUPABASE_PROJECT_REF','lyfylxnnjoozroqdsmlc')
TOKEN=os.environ['SUPABASE_ACCESS_TOKEN']
def q(sql,ro=False):
    r=subprocess.run(["curl","-s","-X","POST",f"https://api.supabase.com/v1/projects/{REF}/database/query","-H","Content-Type: application/json","-H",f"Authorization: Bearer {TOKEN}","--data-binary","@-"],input=json.dumps({"query":sql,"read_only":ro}),capture_output=True,text=True)
    return r.stdout
U1='11111111-1111-1111-1111-111111111111'; U2='22222222-2222-2222-2222-222222222222'
def as_user(uid,sql):
    claims=json.dumps({"sub":uid,"role":"authenticated"})
    return f"set local role authenticated; set local request.jwt.claims = '{claims}'; {sql}"
tests=[]
# Everything in one transaction, rolled back
setup=f"""begin;
insert into auth.users (id,instance_id,aud,role,email,raw_user_meta_data,created_at,updated_at) values
 ('{U1}','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t1@test.local','{{"full_name":"Test Un"}}',now(),now()),
 ('{U2}','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t2@test.local','{{}}',now(),now());
"""
checks=[
 ("trigger_profile_created", f"select count(*)=2 as ok from public.profiles where id in ('{U1}','{U2}')"),
 ("default_role_industriel", f"select count(*)=2 as ok from public.user_roles where role='industriel' and user_id in ('{U1}','{U2}')"),
]
def run_checks():
    out={}
    for name,sql in checks:
        res=q(setup+sql+";\nrollback;")
        out[name]=res
    return out
res=run_checks()
# user-scoped checks
uc=[
 ("u1_sees_only_own_profile", as_user(U1,"select count(*)=1 as ok from public.profiles")),
 ("u1_cannot_self_grant_admin", as_user(U1,f"insert into public.user_roles(user_id,role) values ('{U1}','admin')")),
 ("u1_cannot_read_audit", as_user(U1,"select count(*)=0 as ok from public.audit_logs")),
 ("u1_cannot_edit_categories", as_user(U1,"with u as (update public.categories set name_fr='x' returning 1) select count(*)=0 as ok from u")),
 ("u1_cannot_edit_settings", as_user(U1,"with u as (update public.system_settings set value='1' returning 1) select count(*)=0 as ok from u")),
 ("anon_reads_20_categories", "set local role anon; select count(*)=20 as ok from public.categories"),
 ("anon_sees_only_public_settings", "set local role anon; select count(*)=3 as ok from public.system_settings"),
 ("anon_cannot_read_profiles", "set local role anon; select count(*)=0 as ok from public.profiles"),
 ("admin_can_grant_role", f"insert into public.user_roles(user_id,role) values ('{U1}','admin'); "+as_user(U1,f"insert into public.user_roles(user_id,role) values ('{U2}','veille'); select count(*)=1 as ok from public.user_roles where user_id='{U2}' and role='veille'")),
 ("admin_cannot_remove_own_role", f"insert into public.user_roles(user_id,role) values ('{U1}','admin'); "+as_user(U1,f"with d as (delete from public.user_roles where user_id='{U1}' returning 1) select count(*)=0 as ok from d")),
 ("staff_sees_all_profiles", f"insert into public.user_roles(user_id,role) values ('{U1}','expert'); "+as_user(U1,"select count(*)>=2 as ok from public.profiles")),
 ("audit_logged_role_grant", f"insert into public.user_roles(user_id,role) values ('{U1}','crm'); select count(*)>=1 as ok from public.audit_logs where entity_type='user_roles'"),
]
for name,sql in uc:
    res[name]=q(setup+sql+";\nrollback;")
fails=0
for k,v in res.items():
    ok = '"ok":true' in v or (k=="u1_cannot_self_grant_admin" and "row-level security" in v)
    fails += (not ok)
    print(("PASS" if ok else "FAIL"),k, "" if ok else v[:300])
print("TOTAL", len(res), "FAILS", fails)

sys.exit(1 if fails else 0)
