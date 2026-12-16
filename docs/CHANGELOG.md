# Changelog

## [0.2.0] — 16/12/2026
### Ajouté
- Migration 0002 : entreprises, sources, documents (plein texte FR/EN/AR sans accents), classification, collectes ; workflow de validation protégé ; 18 tests RLS.
- 5 sources ouvertes initiales (Crossref, OpenAlex, DOAJ, Europe PMC, arXiv).
- Portail : page Veille avec recherche et filtre par domaine (documents publiés uniquement).
- Administration : validation des documents, sources (collecte manuelle), entreprises ; tableau de bord enrichi.
- Chargement différé des pages ; 16 tests Vitest.
### Configuration
- E-mails d'authentification via Brevo (SMTP) ; premier administrateur attribué.

## [0.1.0] — 16/12/2026
### Ajouté
- Phase 0 : audit initial, architecture, décisions techniques, feuille de route, mémoire agent.
- Migration Supabase 0001 (rôles, profils, taxonomie, paramètres, audit, RLS) + 14 tests RLS.
- Portail React/TS/Vite/Tailwind : 12 rubriques publiques, FR/EN/AR avec RTL, authentification Supabase (connexion, inscription, réinitialisation), compte, administration (tableau de bord, taxonomie, rôles).
- 11 tests unitaires/composants (Vitest), CI GitHub Actions.
- Déploiement préproduction sur Cloudflare Pages.
