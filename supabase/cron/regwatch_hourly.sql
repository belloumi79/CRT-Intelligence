-- Veille réglementaire : passage horaire ; chaque source décide selon ses créneaux (reg_sources).
select cron.schedule(
  'crt-regwatch-hourly',
  '23 * * * *',
  $$
  select net.http_post(
    url := 'https://lyfylxnnjoozroqdsmlc.supabase.co/functions/v1/regwatch',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-collect-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'collect_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 150000);
  $$
);
