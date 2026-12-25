# Changelog

## 0.13.0 — 25/12/2026
- Assistant documentaire RAG (/assistant) : indexation sémantique bge-m3 (fonction `embed`, cron 15 min, 478 documents), recherche `match_documents` soumise à la RLS, réponse sourcée par Gemma 4 (fonction `ask`), citations contrôlées, mode dégradé sans IA, limite de 30 questions par jour. Migration 0010. Tests moteur 56.

## 0.12.0 — 25/12/2026
- Rédaction (/admin/redaction) : radar technologique (4 niveaux de maturité : émergent, en développement, en adoption, mature ; TRL, domaine, justification) et publications (bulletin, fiche technologique, rapport, alerte réglementaire, étude prospective), circuit brouillon → relecture → publié → archivé, publication réservée aux rôles habilités (garde-fous serveur existants).
- Pages publiques Innovations (radar) et Publications alimentées par les contenus validés uniquement. FR/EN/AR.
- Tests web 33.

## 0.11.0 — 25/12/2026
- Notifications par e-mail Brevo : préférences par utilisateur avec consentement, alertes immédiates groupées (10 min), résumé quotidien à 7 h (Tunis), désinscription en un clic, journal sans doublon, plafond de 280 e-mails par jour. Migration 0009, fonction `notify`, tests moteur 52, RLS e-mail 17.

## 0.10.0 — 25/12/2026
- Migration 0008 : auto-inscription d'une entreprise (`register_my_company`, statut prospect, une entreprise par compte, équipe CRM notifiée), garde-fou sur le statut et l'étiquette démo, notification de l'industriel à chaque changement de statut ou réponse à sa demande.
- Écrans CRM : pipeline en colonnes (/admin/crm, valeur ouverte, taux de transformation, motif de perte obligatoire), fiche entreprise (/admin/entreprises/:id : informations, historique des échanges, opportunités, demandes, prestations), traitement des demandes (/admin/demandes : responsable, statut, réponse, alerte au-delà de 5 jours).
- Espace industriel (/espace, FR/EN/AR) : déclaration de l'entreprise, profil, envoi et suivi des demandes, prestations réalisées, notifications.
- Tests : web 31, RLS espace entreprise 13.

## 0.9.0 — 22/12/2026
- P4 (issu de ProdTrack) : migration 0007 (personnel, prestations réalisées, facturation séparée, heures-homme avec plafond de 24 h par personne et par jour, fonction `company_activity_stats`), RLS et journal d'audit.
- Écran « Prestations et heures » (/admin/prestations, FR/EN/AR) : Prestations, Heures-homme (total mensuel, export CSV), Statistiques par entreprise (export CSV), Personnel.
- Montants visibles uniquement par direction, CRM et admin.
- Tests : web 25, RLS P4 22.

## 0.8.0 — 16/12/2026
- Interface « Veille réglementaire et institutionnelle » (/admin/reglementaire) : tableau de bord, publications, Journal officiel, impact par domaine, validation des analyses, administration des sources ; FR/EN/AR.
- Lancement manuel d'une collecte depuis l'interface (jeton utilisateur admin/veille, CORS).
- Tests web : 21.

## 0.7.0 — 16/12/2026
- Veille réglementaire, phase 5 : connecteurs FTTH et MFCPOLE (API WordPress), APII (8 rubriques), Tunisia Textile ; chaîne commune des publications (doublons, modifications, PDF, classification, IA, alertes).
- Planification échelonnée des cinq sources ; budget de temps par invocation.
- Tests moteur : 46.

## [0.6.0] — 16/12/2026
### Ajouté
- Veille réglementaire : audit des 5 sources (docs/REGULATORY_WATCH.md), migration 0006 (reg_sources, reg_documents, reg_articles, reg_analyses, reg_alerts, reg_scraping_logs, bucket privé `regulatory`).
- Edge Function `regwatch` + pg_cron horaire ; connecteur IORT opérationnel (édition, PDF, sommaire FR/AR, pages exactes, classification, analyse IA à valider, alertes uniques).
- Tests : 20 tests sur pages réelles, RLS 17/17.

## [0.5.0] — 16/12/2026
### Ajouté
- Migration 0005 (Phase 2 lot B) : prestations, CRM (opportunités, interactions), demandes des industriels avec notification CRM, technologies et radar, publications, notifications ; RLS sur les 23 tables.
- 32 tests RLS (`tests/rls/test_rls_crm.py`) ; total RLS 67/67.
### Non inclus
- Écrans d'administration du lot B (prochaine étape) ; aucun contenu de prestation saisi (à fournir par le CRT).

## [0.4.0] — 16/12/2026
### Ajouté
- Traduction française automatique des documents (Edge Function `translate`, Cloudflare Workers AI gratuit, toutes les 15 min), mention « traduction automatique », validation ou relance par un expert.
- Migration 0004 : colonnes de traduction, recherche dans le texte français.
- Clé OpenAlex gratuite activée.
- Tests : moteur 18/18, RLS veille 21/21.

## [0.3.0] — 16/12/2026
### Ajouté
- Moteur de veille : Edge Function `collect` planifiée chaque heure (pg_cron + pg_net, secret dans Vault).
- Connecteurs Crossref, OpenAlex, DOAJ, Europe PMC, arXiv, RSS/Atom ; déduplication ; classification par mots-clés ; score de pertinence.
- Migration 0003 : mots-clés de classification par domaine, extensions pg_cron/pg_net.
- Administration : historique des collectes, pertinence, source et domaines sur chaque document.
- 13 tests du moteur (`npm run test:engine`).
### Résultat du premier passage
- 74 documents collectés (67 à relire, 7 hors file) depuis DOAJ, Crossref et Europe PMC ; OpenAlex et arXiv refusés pour quota (429).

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
