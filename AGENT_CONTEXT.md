# AGENT_CONTEXT — CRT Intelligence

**À lire en premier à chaque session**, puis `PROGRESS.md`, `NEXT_ACTIONS.md`, `git log`.

## Identité
Plateforme institutionnelle de veille technologique, d'intelligence industrielle et de collaboration du **CRT-CETTEX (Tunisie)** pour le textile-habillement. Signature : *Anticiper. Analyser. Innover. Connecter.*

## Infrastructure
- Dépôt : github.com/belloumi79/CRT-Intelligence (public) — branches `main` (stable), `develop`, `feature/*`, `fix/*`
- Supabase : `lyfylxnnjoozroqdsmlc` (eu-west-1, Free)
- Cloudflare : compte `5f4ff992c84d188bc6ad5e53d828d1eb`, Pages `crt-intelligence` → https://crt-intelligence.pages.dev

## Contraintes non négociables
Budget 0 TND · aucune carte · aucun abonnement · aucune API IA payante · aucune clé secrète dans le code · aucune suppression/migration destructive sans autorisation · aucune publication réglementaire non vérifiée · aucune prestation CRT inventée · RLS jamais désactivée · pas de cron pour empêcher la pause Supabase.

## Validation explicite requise avant
Suppression de table/données, reset Supabase, modification de sécurité sensible, publication institutionnelle, envoi aux entreprises, migration destructive, service payant, permissions admin, version majeure.

## Architecture (résumé)
React/TS/Vite/Tailwind (Pages) → Supabase (Postgres+RLS+Auth+Storage+pgvector) ; Python sur GitHub Actions pour la collecte ; Workers pour API légère ; IA via interface abstraite (none/ollama/supabase-gte). Détails : `docs/ARCHITECTURE.md`.

## État général (16/12/2026)
Phases 0 et 1 terminées ; Phase 2 lot A (veille) livré et déployé. Phase 3 (moteur de veille, Edge Function + pg_cron) livrée. Voir docs/WATCH_ENGINE.md.

## Veille réglementaire (16/12/2026)
Voir docs/REGULATORY_WATCH.md. Edge Function `regwatch` (index.ts, lib.ts, schedule.ts, fixtures réelles), cron `crt-regwatch-hourly`, tables `reg_*`, bucket privé `regulatory`. IORT : site WebDev, ne pas ouvrir de seconde session pendant les téléchargements.

- 16/12/2026 v0.7.0 : les 5 sources de veille réglementaire sont actives (regwatch : iort.ts, wordpress.ts, apii.ts, tunisiatextile.ts, pubs.ts, shared.ts). Prochaine tâche : interface veille réglementaire puis notifications.
- 16/12/2026 v0.8.0 : interface /admin/reglementaire (RegWatch.tsx). Prochaine tâche : notifications (préférences de domaines par utilisateur, e-mail Brevo, résumé quotidien, alerte immédiate, sans doublon).
- 22/12/2026 v0.9.0 : P4 ProdTrack livré — migration 0007 (staff_members, service_deliveries, delivery_billing, timesheet_entries, company_activity_stats) et écran /admin/prestations (Deliveries.tsx, lib/deliveries.ts). Voir docs/PRODTRACK_INTEGRATION.md.
