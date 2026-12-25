# PROGRESS

## Phases terminées
- **Phase 0** (16/12/2026) : audit, architecture, décisions, feuille de route, mémoire.
- **Phase 1** (16/12/2026) : socle, auth, rôles, admin ; push GitHub ; SMTP Brevo ; premier admin.

## Fonctionnalités développées
- Migration 0001 appliquée : rôles, profils, user_roles, taxonomie (20 domaines), paramètres, audit, RLS — 14/14 tests RLS OK.
- Portail : 12 rubriques publiques, FR/EN/AR + RTL, design system (Tailwind v4).
- Auth Supabase : connexion, inscription, réinitialisation ; profil auto + rôle industriel.
- Mon compte (édition réelle du profil).
- Administration : tableau de bord (compteurs réels), taxonomie (CRUD réel, statut), utilisateurs et rôles (admin).
- Migration 0002 (veille, entreprises, recherche, workflow) — 18/18 tests RLS ; 5 sources ouvertes ; page Veille ; admin documents/sources/entreprises.
- Phase 3 : Edge Function `collect` (v4) + pg_cron horaire ; 74 documents au premier passage ; 13 tests moteur.
- 16 tests Vitest OK (11 au départ) ; typecheck OK ; build OK ; déployé sur Cloudflare Pages.

## En cours
- Phase 3 livrée (moteur de veille actif) + traduction FR automatique ; Phase 2 lot B : base + RLS livrées (0005), écrans à faire.

## Restant
Phases 2 à 9 (voir `docs/ROADMAP.md`).

## Problèmes rencontrés
- Dépôt GitHub non accessible en écriture → clé de déploiement à ajouter.
- Pas de `ssh-keygen` dans l'environnement agent → clé générée en Python, client SSH extrait du paquet Debian.
- SMTP Supabase par défaut insuffisant pour des inscriptions publiques.
- Bundle découpé par routes (lazy loading).
- Clé de déploiement : écriture git uniquement, pas d'accès aux secrets GitHub Actions.

- 16/12/2026 : veille réglementaire — audit des 5 sources, migration 0006, connecteur IORT opérationnel et testé (JORT n° 119), v0.6.0.


## 16/12/2026 — v0.7.0 : connecteurs institutionnels
FTTH, MFCPOLE, APII et Tunisia Textile testés sur les sites réels puis activés (voir docs/REGULATORY_WATCH.md §3 bis). Tests moteur 46/46.

## 16/12/2026 — v0.8.0 : interface veille réglementaire
/admin/reglementaire en ligne (6 onglets, FR/EN/AR), lancement manuel depuis l'interface. Tests web 21/21, moteur 46/46.

## 22/12/2026 — v0.9.0 : P4 prestations, heures-homme et statistiques
Migration 0007 appliquée en production (tests RLS 22/22). Écran /admin/prestations en ligne (4 onglets, FR/EN/AR, exports CSV). Tests web 25/25, typecheck et build OK.

## 25/12/2026 — v0.10.0 : écrans CRM et espace industriel
Migration 0008 appliquée (tests RLS 13/13). Pipeline CRM, fiche entreprise avec historique, traitement des demandes, espace industriel /espace (inscription, demandes, suivi, notifications). Tests web 31/31, typecheck et build OK, déployé.

## 25/12/2026 — v0.11.0 et v0.12.0
Notifications e-mail Brevo opérationnelles (test réel OK). Radar technologique et publications : rédaction, validation, pages publiques.

## 25/12/2026 — v0.13.0 : assistant documentaire RAG
Embeddings bge-m3 (478 documents), recherche soumise à la RLS, réponses sourcées et contrôlées, /assistant.
