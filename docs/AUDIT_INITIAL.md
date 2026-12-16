# Audit initial — CRT Intelligence

Date : 16/12/2026 · Auteur : Agent IA (Hark) · Phase 0

## 1. Dépôt GitHub — `belloumi79/CRT-Intelligence`

| Élément | Constat |
|---|---|
| Visibilité | Public |
| Branche par défaut | `main` (aucun commit) |
| Contenu | **Vide** : aucun fichier, aucune dépendance, aucun workflow, aucune application existante |
| Description | « Plateforme numérique institutionnelle … CRT du CETTEX … textile-habillement » |
| Éléments à conserver | Aucun (dépôt vierge) |
| Accès en écriture de l'agent | **Non disponible à l'audit.** Clé de déploiement SSH générée ; elle doit être ajoutée par le propriétaire (Settings › Deploy keys › *Allow write access*). |

## 2. Supabase — projet `lyfylxnnjoozroqdsmlc` (« CRT-Intelligence »)

| Élément | Constat |
|---|---|
| Accès | OK via l'API de gestion (jeton personnel de l'utilisatrice, conservé dans le coffre Hark, jamais dans le code) |
| Région / version | eu-west-1 · PostgreSQL 17.12 · créé le 16/12/2026 · ACTIVE_HEALTHY |
| Tables `public` | **Aucune** avant intervention |
| Politiques RLS | 0 |
| Fonctions SQL `public` | 0 |
| Buckets Storage | 0 |
| Utilisateurs Auth | 0 |
| Extensions installées | `pgcrypto`, `uuid-ossp`, `supabase_vault` |
| Extensions disponibles utiles | `vector` 0.8.2 (pgvector), `pg_trgm`, `unaccent`, `pg_cron`, `pg_net`, `http`, `pg_graphql` |
| Auth | e-mail/mot de passe actif, confirmation e-mail obligatoire, inscriptions ouvertes, **mot de passe minimum 6**, pas de SMTP personnalisé, `site_url` = localhost |
| Clés | anon/publishable (navigateur) et service_role/secret (serveur uniquement) présentes |

Autres projets du même compte (non touchés) : `QualiConf`, `base-entreprise`, `Gestion de production`, `Kaizen Dashboard` — tous en pause.

## 3. Cloudflare

| Élément | Constat |
|---|---|
| Compte | `5f4ff992…` (standard), aucune carte, aucun abonnement payant |
| Pages | Aucun projet avant intervention |
| Workers | Aucun script ; pas encore de sous-domaine `workers.dev` |
| DNS / zones | Aucune zone (pas de domaine propre) |
| 2FA du compte | **Désactivée** (risque) |
| Accès agent | Clé API globale fournie par l'utilisatrice (pas de carte enregistrée : risque financier nul selon elle). Recommandation : la remplacer par un jeton limité. |

### Limites gratuites vérifiées (developers.cloudflare.com, 16/12/2026)
Workers Free : 100 000 requêtes/jour, **10 ms CPU** par requête et par cron, 50 sous-requêtes, **5 Cron Triggers par compte**, 100 Workers.

## 4. Services disponibles et limitations

| Besoin | Service gratuit retenu | Limitation |
|---|---|---|
| Code, CI | GitHub Free + Actions | Minutes Actions illimitées sur dépôt public |
| Base, Auth, Storage | Supabase Free | 500 Mo base, 1 Go Storage, **mise en pause après 7 jours d'inactivité**, e-mails Auth limités (SMTP par défaut réservé aux tests) |
| Frontend | Cloudflare Pages | 500 builds/mois |
| API légère, crons | Cloudflare Workers Free | 10 ms CPU → pas de parsing lourd dans les Workers |
| Collecte lourde | GitHub Actions (Python) | Planification ≥ 5 min, pas de garantie d'horaire exact |
| Embeddings | Modèle `gte-small` intégré aux Edge Functions Supabase | 384 dimensions, à valider en Phase 4 |
| LLM (résumés, RAG) | Ollama local (facultatif) | **Aucune infrastructure d'hébergement gratuite identifiée** → mode déterministe par défaut |

## 5. Risques

1. **Pause Supabase** à 7 jours d'inactivité : la collecte planifiée générera une activité réelle, mais il est interdit de l'utiliser pour empêcher artificiellement la pause.
2. **E-mails d'authentification** : sans SMTP propre, les inscriptions externes ne recevront pas d'e-mail de confirmation. Il faut un SMTP gratuit (à choisir et valider).
3. **Absence de LLM gratuit hébergé** : les fonctions IA génératives restent désactivées tant qu'aucun Ollama n'est disponible.
4. **2FA Cloudflare désactivée** + clé globale : à corriger.
5. **Dépôt public** : aucune donnée sensible ne doit y être versionnée.

## 6. Interventions réalisées pendant la Phase 0 / début Phase 1

- Migration `20261216000001_foundation.sql` appliquée (non destructive, base vide) : rôles, profils, attribution des rôles, taxonomie textile (20 domaines), paramètres, journal d'audit, RLS sur les 6 tables.
- 14 tests RLS exécutés en transactions annulées : 14/14 réussis.
- `site_url` et URL de redirection Auth pointées vers `https://crt-intelligence.pages.dev`.
- Projet Cloudflare Pages `crt-intelligence` créé et premier déploiement du socle.

## 7. Prochaines étapes
Voir `NEXT_ACTIONS.md`.
