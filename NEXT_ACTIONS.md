# Prochaines actions (mise à jour 16/12/2026)

## Veille réglementaire (prioritaire, demandée le 16/12/2026)
1. ✅ Phase 5 (16/12/2026) : FTTH, MFCPOLE, APII, Tunisia Textile actifs (v0.7.0). À surveiller : premiers passages planifiés.
2. IORT : rattrapage des éditions manquées via « Recherche journal ».
3. OCR (Tesseract fra+ara) via GitHub Actions : nécessite un secret ajouté par l'utilisatrice.
4. ✅ (v0.8.0) Interface « Veille réglementaire et institutionnelle » (tableau de bord, publications, Journal officiel, impacts, administration des sources).
5. Notifications e-mail Brevo : livrées le 25/12/2026 (docs/NOTIFICATIONS.md), opérationnelles (v0.11.0, premier envoi réel OK). Suivre email_outbox au premier résumé de 7 h.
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
4. ✅ (v0.10.0) Pipeline CRM, fiche entreprise, demandes, espace industriel. ✅ (v0.12.0) radar et publications. ✅ (v0.13.0) RAG /assistant. PROCHAINE TÂCHE : tableau de bord direction complet (indicateurs réels, filtres période/domaine), puis détection des tendances et diagnostics industriels.
4b. Fournir le catalogue réel des prestations du CRT (utilisatrice) — aucune prestation n'est inventée.
5. Améliorer la file de relecture : sélection multiple, édition du résumé et des domaines, export.
6. Surveiller les 429 arXiv ; ajuster la fréquence si nécessaire.
