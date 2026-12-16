# NEXT_ACTIONS (par priorité)

## P0 — bloquants (utilisatrice)
1. Ajouter la clé de déploiement `cle_deploiement_github/id_ed25519.pub` au dépôt (write access) → l'agent pousse `main` + `develop`.
2. Créer son compte sur https://crt-intelligence.pages.dev/connexion, puis autoriser l'agent à lui attribuer le rôle `admin`.
3. Valider : mot de passe minimum 10 côté Supabase ; choix d'un SMTP gratuit.
4. Activer la 2FA Cloudflare / GitHub / Supabase.

## P0 — agent
5. Après push : secrets GitHub (`CLOUDFLARE_API_TOKEN`/clé, `CLOUDFLARE_ACCOUNT_ID`, variables Vite) et workflow de déploiement automatique.
6. Découpage du bundle par routes (lazy loading).
7. Ajouter les tests RLS au CI (job manuel, jeton Supabase en secret).

## P1 — Phase 2
8. Migration 0002 : `companies`, `company_contacts`, `sources`, `documents`, `document_categories`, `document_tags`, `collection_jobs`, `collection_logs` + RLS + FTS (tsvector FR/EN, unaccent) + tests.
9. Migration 0003 : CRM, prestations (données de démonstration étiquetées), publications, notifications.
