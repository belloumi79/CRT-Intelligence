-- Planification du moteur de veille (appliquée le 16/12/2026).
-- Le secret partagé est stocké dans Supabase Vault (nom : collect_secret) et dans
-- les secrets de la fonction (COLLECT_SECRET). Il n'est jamais versionné.
select cron.schedule(
  'crt-collect-hourly',
  '7 * * * *',
  $$
  select net.http_post(
    url := 'https://lyfylxnnjoozroqdsmlc.supabase.co/functions/v1/collect',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-collect-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'collect_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 150000);
  $$
);
