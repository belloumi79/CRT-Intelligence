# Prochaines actions (mise à jour 16/12/2026)

## Veille réglementaire (prioritaire, demandée le 16/12/2026)
1. ✅ Phase 5 (16/12/2026) : FTTH, MFCPOLE, APII, Tunisia Textile actifs (v0.7.0). À surveiller : premiers passages planifiés.
2. IORT : rattrapage des éditions manquées via « Recherche journal ».
3. OCR (Tesseract fra+ara) via GitHub Actions : nécessite un secret ajouté par l'utilisatrice.
4. ✅ (v0.8.0) Interface « Veille réglementaire et institutionnelle » (tableau de bord, publications, Journal officiel, impacts, administration des sources).
5. PROCHAINE TÂCHE — Notifications : e-mail Brevo, résumé quotidien, centres d'intérêt par utilisateur.
6. Politique de rétention du stockage : à proposer et faire valider.

## Intégration ProdTrack (docs/PRODTRACK_INTEGRATION.md)
- ✅ P4 (22/12/2026, v0.9.0) : prestations réalisées, heures-homme, statistiques par entreprise — /admin/prestations.
- P1, P2, P3, P5 : en attente du code source ProdTrack, des données, de l'inventaire matériel et du feu vert de l'utilisatrice.

# NEXT_ACTIONS (par priorité)

## Utilisatrice
1. ✅ Clé OpenAlex gratuite activée le 16/12/2026 (secret `OPENALEX_API_KEY`) ; collecte OpenAlex opérationnelle.
2. Indiquer des flux RSS fiables à suivre (CRT, ministère, CETTEX, presse textile, UE) — l'agent n'invente pas de sources institutionnelles.
3. Activer la 2FA Cloudflare / GitHub / Supabase.

## Agent
4. Écrans du lot B (base livrée, migration 0005) : pipeline CRM (kanban), fiche entreprise avec interactions, demandes des industriels (espace entreprise + traitement CRM), radar technologique public, rédaction et validation des publications, centre de notifications.
4b. Fournir le catalogue réel des prestations du CRT (utilisatrice) — aucune prestation n'est inventée.
5. Améliorer la file de relecture : sélection multiple, édition du résumé et des domaines, export.
6. Surveiller les 429 arXiv ; ajuster la fréquence si nécessaire.
