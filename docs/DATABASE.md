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

## Migration 0002 — noyau de veille (appliquée le 16/12/2026)
| Table | Rôle | RLS |
|---|---|---|
| `companies` | Entreprises (is_demo pour les données de démonstration) | équipe CRT + membres ; écriture admin/crm/direction ou propriétaire |
| `company_members` | Liens utilisateur ↔ entreprise (owner/member) | soi-même + équipe ; gestion admin/crm |
| `sources` / `source_categories` | Répertoire des sources (RSS, API, site, manuel), fiabilité, fréquence, conditions d'utilisation | équipe CRT ; gestion admin/veille |
| `documents` | Documents collectés : DOI, auteurs, accès libre/payant, statut éditorial, empreinte de déduplication, vecteur plein texte | publiés : tout le monde ; reste : équipe CRT |
| `document_categories` | Classification (auto/humaine + confiance) | suit la visibilité du document |
| `collection_jobs` / `collection_logs` | Historique et journaux de collecte | équipe CRT ; collecte manuelle par admin/veille |

- Recherche : `search_documents(q, category, lim, off)` — plein texte multilingue sans accents + similarité trigramme, RLS appliquée.
- Workflow : trigger `documents_guard_status` — seuls expert/direction/admin valident ou publient ; relecteur et date tracés ; changements de statut journalisés.
- Déduplication : `fingerprint` unique + DOI unique insensible à la casse.
- Seed `supabase/seed/001_sources_ouvertes.sql` : Crossref, OpenAlex, DOAJ, Europe PMC, arXiv (requêtes « textile »).


## Migration 0004 — traduction française (16/12/2026)
Colonnes `documents.title_fr`, `abstract_fr`, `translation_status`, `translation_model`, `translated_at`, `translation_attempts` ; vecteur de recherche et `search_documents` étendus au français. Voir docs/WATCH_ENGINE.md.

## Migration 0005 — Phase 2 lot B (16/12/2026)
| Table | Contenu | Accès (RLS) |
|---|---|---|
| services | Catalogue de prestations (saisi par le CRT, aucun contenu inventé) | Public : actives ; écriture CRM/direction/admin |
| crm_opportunities | Pipeline 8 étapes (prospect → gagné/perdu, motif obligatoire si perdu), valeur estimée TND | Lecture CRM/direction/admin/expert ; écriture CRM/direction/admin |
| crm_interactions | Appels, e-mails, réunions, visites, notes, prochaine étape | Lecture équipe CRM + experts ; auteur = utilisateur connecté |
| service_requests | Demandes des industriels pour leur entreprise | Membres de l'entreprise + équipe CRM ; statut/réponse réservés au CRM (trigger) ; notification CRM automatique |
| technologies, technology_documents | Radar (TRL 1–9, anneaux adopter/essayer/évaluer/surveiller) | Public : publiées ; rédaction veille/experts/direction/admin ; publication experts/direction/admin (trigger) |
| publications, publication_documents | Bulletins, fiches technologiques, rapports, notes réglementaires, études | Public : publiées ; rédaction équipe ; **publication direction/admin uniquement** (trigger) |
| notifications | Notifications internes (liens internes uniquement) | Chacun les siennes ; seul `read_at` modifiable ; création serveur/trigger |

Tests : `tests/rls/test_rls_crm.py` (32 cas).
