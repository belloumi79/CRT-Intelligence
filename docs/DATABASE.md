# Base de données

Migrations versionnées : `supabase/migrations/AAAAMMJJhhmmss_nom.sql` (uniquement non destructives sans autorisation).

## Migration 0001 — socle (appliquée le 16/12/2026)
| Table | Rôle | RLS |
|---|---|---|
| `roles` | Référentiel des 7 rôles (libellés FR/EN/AR) | lecture publique |
| `profiles` | Profil lié à `auth.users` | soi-même ; équipe CRT en lecture ; admin en écriture |
| `user_roles` | Rôles attribués | soi-même ; admin/direction en lecture ; admin en écriture |
| `categories` | Taxonomie textile hiérarchique (20 domaines) | actifs publics ; gestion admin/veille/expert |
| `system_settings` | Paramètres (publics ou internes) | publics lisibles ; admin en écriture |
| `audit_logs` | Journal des actions sensibles | admin/direction en lecture ; écriture par triggers |

Fonctions : `has_role`, `has_any_role`, `is_staff`, `current_user_roles`, `handle_new_user` (trigger), `audit_trigger`, `touch_updated_at`.
Extensions ajoutées : `vector`, `pg_trgm`, `unaccent` (schéma `extensions`).
