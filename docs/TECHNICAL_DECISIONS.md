# Décisions techniques

| # | Date | Décision | Justification |
|---|---|---|---|
| TD-01 | 16/12/2026 | Monorepo npm workspaces (`apps/web`), Python séparé dans `services/` | Simplicité, un seul dépôt, CI unique |
| TD-02 | 16/12/2026 | Rôles dans une table `user_roles` + fonctions `has_role` / `is_staff` en `security definer` | Évite l'auto-promotion via le profil et la récursion RLS |
| TD-03 | 16/12/2026 | Rôle `industriel` attribué automatiquement à l'inscription | L'espace industriel est l'usage principal des inscriptions publiques ; aucun accès aux données d'autrui |
| TD-04 | 16/12/2026 | Taxonomie hiérarchique `categories` avec statut `active/proposed/archived` | Ajout sans code ; les domaines proposés automatiquement restent invisibles jusqu'à validation |
| TD-05 | 16/12/2026 | Journal d'audit par triggers sur `user_roles`, `system_settings`, `categories` | Traçabilité des actions sensibles, non modifiable par l'API |
| TD-06 | 16/12/2026 | Tailwind v4 (`@theme`) + i18next, langues FR/EN/AR avec bascule RTL | Multilingue natif, identité visuelle centralisée |
| TD-07 | 16/12/2026 | Déploiement Cloudflare Pages en *direct upload* depuis l'agent, en attendant la connexion GitHub | Le dépôt n'est pas encore accessible en écriture |
| TD-08 | 16/12/2026 | Mot de passe ≥ 10 caractères côté client (voir TD-14) | Modification de sécurité soumise à autorisation |
| TD-09 | 16/12/2026 | Collecte en Python sur GitHub Actions, pas dans les Workers | Limite de 10 ms CPU des Workers gratuits |
| TD-10 | 16/12/2026 | IA générative désactivée par défaut ; embeddings via `gte-small` (Edge Functions) à valider | Aucun LLM hébergé gratuit sans carte identifié |
| TD-12 | 16/12/2026 | Recherche plein texte en configuration `simple` + `unaccent` + trigrammes | Corpus multilingue FR/EN/AR ; pas de racinisation par langue pour l'instant |
| TD-13 | 16/12/2026 | Contrôle de publication par trigger (pas seulement RLS) | La RLS ne distingue pas les colonnes modifiées ; le trigger bloque la transition vers validé/publié |
| TD-14 | 16/12/2026 | Mot de passe minimum serveur maintenu à 6 (décision utilisatrice), 10 imposé côté interface | Choix de l'utilisatrice |
| TD-15 | 16/12/2026 | SMTP Brevo (gratuit, 300 e-mails/jour) pour Supabase Auth, saisi par l'utilisatrice | Aucun secret manipulé par l'agent |
| TD-11 | 16/12/2026 | Aucun contenu institutionnel inventé : rubriques vides avec message explicite | Règle « ne jamais inventer les prestations du CRT » |
