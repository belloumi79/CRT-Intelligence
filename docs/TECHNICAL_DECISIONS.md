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
| TD-16 | 16/12/2026 | Moteur de veille en Edge Function Supabase (TypeScript/Deno) planifiée par pg_cron, au lieu de Python sur GitHub Actions | La clé de service est disponible nativement dans la fonction : aucun secret à copier dans GitHub ; gratuit ; Python reste possible pour des traitements lourds |
| TD-17 | 16/12/2026 | Aucune publication automatique ; seuil de pertinence 0,4 pour la file de relecture | Validation humaine obligatoire (charte) |
| TD-18 | 16/12/2026 | Traduction FR par Cloudflare Workers AI (Gemma 4 26B), quota gratuit, jeton restreint | Gratuit sans carte, meilleure qualité terminologique testée ; original conservé, traduction étiquetée |
| TD-19 | 16/12/2026 | Publication institutionnelle (bulletins, rapports) réservée direction/admin ; radar publiable par experts | Charte : validation obligatoire avant publication officielle |
| TD-20 | 16/12/2026 | Veille réglementaire dans une Edge Function Deno (et non Python/GitHub Actions) ; OCR reporté sur GitHub Actions | Même socle que le moteur de veille, aucun secret à placer sur GitHub pour l'instant ; PDF du JORT avec couche texte |
| TD-21 | 16/12/2026 | Archives réglementaires privées (équipe CRT), lien public vers la source officielle | Droits de reproduction de l'IORT (« tous droits réservés ») |
| TD-22 | 16/12/2026 | L'alerte suit le niveau de l'analyse IA lorsqu'elle existe | Réduit les fausses alertes des mots-clés transversaux |
| TD-23 | 16/12/2026 | Première collecte d'une source = historique sans alerte ni téléchargement massif | Évite d'inonder l'équipe et le stockage gratuit |
| TD-24 | 16/12/2026 | Sources sectorielles : « élevée » réservée aux opportunités ou sujets réglementaires dans l'intitulé ; alerte au niveau le plus prudent (mots-clés, IA) | Une fédération textile publie surtout des actualités pertinentes mais non urgentes |
| TD-25 | 16/12/2026 | PDF ≤ 8 Mo et 20 pages extraites dans l'Edge Function ; au-delà, OCR/extraction hors Edge (GitHub Actions) | Limite mémoire constatée sur APII |
| TD-26 | 16/12/2026 | Heures de passage saisies en heure de Tunis (UTC+1 fixe) et stockées en UTC | Lisible pour l'équipe, planification sans ambiguïté |
| TD-27 | 16/12/2026 | Archives ouvertes par lien signé de 10 minutes | Le bucket reste privé (droits de l'IORT réservés) |
| TD-28 | 21/12/2026 | Facturation des prestations dans une table séparée (`delivery_billing`), lisible par direction, CRM et admin seulement ; statistiques par fonction `security invoker` | Données financières à droits restreints ; chacun ne voit dans les statistiques que ce que la RLS lui permet, montants nuls sinon |
| TD-29 | 21/12/2026 | Personnel du CRT (`staff_members`) distinct des comptes ; heures-homme plafonnées à 24 h par personne et par jour (trigger) | Le personnel n'a pas forcément de compte ; cohérence des feuilles de temps |
| TD-11 | 16/12/2026 | Aucun contenu institutionnel inventé : rubriques vides avec message explicite | Règle « ne jamais inventer les prestations du CRT » |
