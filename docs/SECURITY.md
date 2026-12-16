# Sécurité

- RLS activée sur **toutes** les tables `public` ; tests dans `tests/rls/`.
- Clé publiable uniquement dans le navigateur ; clés secrètes uniquement dans les secrets GitHub Actions / Cloudflare.
- `.env*` ignorés par Git ; `.env.example` sans valeur confidentielle.
- Attribution des rôles réservée à l'administrateur ; un administrateur ne peut pas retirer ses propres rôles ; toutes les attributions sont journalisées.
- Les visiteurs ne voient que les domaines actifs et les paramètres publics.
- En-têtes HTTP de sécurité servis par Cloudflare Pages (`public/_headers`).

## Actions recommandées (validation requise)
1. Relever la longueur minimale des mots de passe Supabase à 10.
2. Activer la 2FA sur Cloudflare, GitHub et Supabase.
3. Remplacer la clé API globale Cloudflare par un jeton limité (Pages Edit, Workers Scripts Edit, Account Settings Read).
4. Configurer un SMTP gratuit pour les e-mails d'authentification.
