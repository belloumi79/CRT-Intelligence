# Moteur de veille (Phase 3)

## Fonctionnement
1. **pg_cron** (`crt-collect-hourly`, minute 7 de chaque heure) appelle l'Edge Function `collect` via `pg_net`, avec un secret partagé stocké dans Supabase Vault (`collect_secret`) et dans les secrets de la fonction (`COLLECT_SECRET`). Sans ce secret : 401.
2. La fonction traite d'abord les **collectes manuelles** demandées depuis l'administration (`collection_jobs` au statut `queued`), puis les **sources arrivées à échéance** (`check_interval_minutes`), au plus 6 par passage.
3. Pour chaque source : requête (User-Agent identifié + mailto), analyse, normalisation, déduplication (DOI > URL canonique > titre normalisé), classification, score de pertinence, insertion.
4. Documents avec pertinence ≥ 0,4 → statut **à relire** ; en dessous → **collecté** (hors file). **Rien n'est publié automatiquement** : un expert, la direction ou un administrateur valide puis publie.
5. Journalisation : `collection_jobs` (compteurs trouvés / nouveaux / doublons, erreur) et `collection_logs`. Une source en échec est retentée au passage horaire suivant.

## Connecteurs
| Source | Format | Notes |
|---|---|---|
| Crossref | JSON | Métadonnées CC0, pool « polite » avec mailto |
| OpenAlex | JSON | Sans clé, le quota est partagé par réseau : les serveurs Supabase le dépassent (429). Clé gratuite recommandée (`OPENALEX_API_KEY`). |
| DOAJ | JSON | Accès libre uniquement |
| Europe PMC | JSON | Requête titre/résumé |
| arXiv | Atom | Prépublications ; quota strict par IP (429 possible) |
| RSS / Atom | XML | Flux génériques (actualités, réglementation) |

Les requêtes peuvent contenir `{today}` (remplacé par la date du jour). Une date de publication future (« à paraître ») est écartée et conservée en métadonnée (`announced_date`).

## Classification
Déterministe, sans IA payante : mots-clés par domaine (`categories.keywords`, FR/EN, sans accents), titre pondéré ×2, frontières de mots, au plus 4 domaines, confiance 0,3–0,95, origine `auto` (à vérifier par un humain).

## Pertinence (0–1)
Vocabulaire textile (0,4) + domaines reconnus (0,12 chacun, max 3) + accès libre (0,1) + fraîcheur (< 90 j : 0,14 ; < 1 an : 0,07).

## Fichiers
- `supabase/functions/collect/index.ts` (Deno) et `lib.ts` (logique pure).
- `supabase/functions/collect/lib.test.ts` — `npm run test:engine` dans `apps/web`.
- `supabase/migrations/20261216000003_watch_engine.sql`, `supabase/cron/collect_hourly.sql`, `supabase/seed/001_sources_ouvertes.sql`.

## Déploiement de la fonction
API de gestion Supabase : `POST /v1/projects/{ref}/functions/deploy?slug=collect` (multipart : metadata `{"entrypoint_path":"index.ts","name":"collect","verify_jwt":false}` + `index.ts` + `lib.ts`).

## Coûts
Gratuit : Edge Functions (500 000 appels/mois inclus), environ 720 appels/mois ; APIs sources gratuites.

## Traduction française (16/12/2026)
- Edge Function `translate`, planifiée toutes les 15 minutes (`crt-translate-15min`, fichier `supabase/cron/translate_quarter.sql`), 9 documents par passage (3 en parallèle), par pertinence décroissante.
- Modèle : `@cf/google/gemma-4-26b-a4b-it` via Cloudflare Workers AI, **quota gratuit** de 10 000 neurones/jour (environ 14 neurones par document, soit environ 650 documents/jour). Au-delà, l'API refuse (plan gratuit, aucune facturation possible) et la file reprend le lendemain.
- Comparaison faite : m2m100 traduisait « yarns » par « filets » ; Mistral Small coûte 2× plus ; GLM n'a pas traduit. Gemma 4 retenu.
- Jeton Cloudflare **limité à Workers AI (lecture)**, créé le 16/12/2026, stocké uniquement en secret de fonction (`CF_AI_TOKEN`, `CF_ACCOUNT_ID`).
- Colonnes : `title_fr`, `abstract_fr`, `translation_status` (pending, done, failed, not_needed, reviewed), `translation_model`, `translated_at`, `translation_attempts` (3 essais max).
- Garde-fous : détection du français (pas de traduction inutile), contrôle de vraisemblance (longueur, langue), original toujours conservé, mention « Traduction automatique, à vérifier » à l'écran ; un expert peut valider la traduction ou relancer.
- Recherche : `search_documents` cherche aussi dans le français et renvoie le titre français, le titre original et `machine_translated`.
- Données envoyées à Cloudflare : uniquement titres et résumés publics des publications.
