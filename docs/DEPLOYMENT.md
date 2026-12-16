# Déploiement

## Frontend — Cloudflare Pages
- Projet : `crt-intelligence` → https://crt-intelligence.pages.dev
- Build : `npm ci && npm run build` (répertoire `apps/web/dist`)
- Variables : `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (publiques)
- Actuellement : *direct upload* (`wrangler pages deploy apps/web/dist --project-name crt-intelligence`).
- Cible : déploiement par GitHub Actions à chaque push sur `main` (secret `CLOUDFLARE_API_TOKEN`, variable `CLOUDFLARE_ACCOUNT_ID`).

## Base — Supabase
Appliquer les migrations dans l'ordre (`supabase db push` ou API de gestion), puis exécuter `tests/rls/`.

## Développement local
```bash
cp .env.example apps/web/.env.local   # renseigner la clé publiable
npm install
npm run dev        # http://localhost:5173
npm test
```
