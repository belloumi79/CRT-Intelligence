# Architecture technique — CRT Intelligence (budget 0 TND)

```
 Navigateur (FR/EN/AR, RTL)
   │  React + TypeScript + Vite + Tailwind  ── Cloudflare Pages (statique)
   │  clé Supabase PUBLIABLE uniquement
   ▼
 Supabase (Free)
   ├─ PostgreSQL 17 + RLS (autorité des permissions)
   ├─ Auth (e-mail / mot de passe)            ├─ Storage (documents autorisés)
   ├─ Full Text Search + pg_trgm + unaccent   └─ pgvector (Phase 4)
   └─ Edge Functions (embeddings gte-small, tâches serveur)
   ▲                         ▲
   │ clé secrète (secrets)   │
 GitHub Actions (cron)    Cloudflare Workers (API publique légère, 5 crons max)
   └─ services/ingestion (Python) : RSS, Crossref, OpenAlex, DOAJ, Europe PMC
   └─ services/intelligence : classification déterministe → IA optionnelle
```

## Principes
1. **La RLS est la seule autorité** ; le frontend ne fait que refléter les droits (`lib/roles.ts`).
2. **Aucune clé administrative côté client** ; garde-fou qui refuse une clé `service_role`/`sb_secret_` dans le bundle.
3. **Traitements lourds hors Workers** (10 ms CPU) : collecte et analyse en Python sur GitHub Actions.
4. **IA abstraite** : interface `AIProvider` (`summarize`, `classify`, `embed`, `answer`) avec implémentations `none` (déterministe), `ollama`, `supabase-gte` (embeddings). Le fournisseur actif est lu dans `system_settings.ai.provider`.
5. **Workflows idempotents** : chaque tâche écrit dans `collection_jobs` / `ai_processing_jobs`, reprise sur échec, déduplication par empreinte (DOI, URL canonique, hash du titre normalisé).
6. **Validation humaine** obligatoire avant toute publication institutionnelle ou réglementaire.

## Rôles
`admin`, `direction`, `expert`, `veille`, `crm` (équipe CRT) ; `industriel`, `partenaire` ; visiteur = anonyme.
Attribution uniquement par un administrateur (table `user_roles`, journalisée). Rôle `industriel` par défaut à l'inscription.

## Arborescence
```
apps/web          Portail React (public + espace connecté + administration)
apps/api          Worker Cloudflare (Phase 3+)
services/         ingestion · intelligence · automation (Python)
supabase/         migrations · functions · seed
tests/            tests RLS et intégration
docs/             documentation projet
```
