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
- 16 tests Vitest OK (11 au départ) ; typecheck OK ; build OK ; déployé sur Cloudflare Pages.

## En cours
- Phase 2 lot A livré ; Phase 3 (moteur de veille) ensuite.

## Restant
Phases 2 à 9 (voir `docs/ROADMAP.md`).

## Problèmes rencontrés
- Dépôt GitHub non accessible en écriture → clé de déploiement à ajouter.
- Pas de `ssh-keygen` dans l'environnement agent → clé générée en Python, client SSH extrait du paquet Debian.
- SMTP Supabase par défaut insuffisant pour des inscriptions publiques.
- Bundle découpé par routes (lazy loading).
- Clé de déploiement : écriture git uniquement, pas d'accès aux secrets GitHub Actions.
