-- Traduction française : toutes les 15 minutes (appliquée le 16/12/2026).
select cron.schedule(
  'crt-translate-15min',
  '2-59/15 * * * *',
  $$
  select net.http_post(
    url := 'https://lyfylxnnjoozroqdsmlc.supabase.co/functions/v1/translate',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-collect-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'collect_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 150000);
  $$
);
