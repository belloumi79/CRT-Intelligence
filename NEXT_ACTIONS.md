# NEXT_ACTIONS (par priorité)

## Utilisatrice
1. Activer la 2FA Cloudflare / GitHub / Supabase.
2. (Facultatif) Fournir un jeton GitHub à portée limitée ou ajouter les secrets du dépôt pour le déploiement automatique depuis GitHub Actions.

## Agent — Phase 3 (moteur de veille)
3. `services/ingestion` (Python) : connecteurs Crossref, OpenAlex, DOAJ, Europe PMC, arXiv, RSS ; normalisation ; empreinte (DOI > URL canonique > titre normalisé) ; insertion statut `to_review` ; `collection_jobs` + logs ; respect des quotas (mailto, délais).
4. Classification déterministe par mots-clés de la taxonomie (origin=auto, confiance) ; score de pertinence.
5. Workflow GitHub Actions planifié (quotidien) + traitement des collectes manuelles en file ; secret `SUPABASE_SECRET_KEY` à créer par l'utilisatrice dans GitHub (l'agent ne peut pas écrire les secrets avec une clé de déploiement).
6. Tests unitaires Python (parsers, déduplication) + test d'intégration en transaction annulée.

## Agent — Phase 2 lot B
7. Migration 0003 : CRM (pipeline 8 étapes, interactions, affectations), prestations (démo étiquetée), technologies + radar, publications, notifications + RLS + tests.
