-- Cronjob: ruft stuendlich die Edge Function "fundgrube-cleanup" auf.
-- Sie loescht abgelehnte Meldungen (>14 Tage) samt Foto und verwaiste
-- Fotos (>24 Stunden ohne Meldungs-Eintrag).
-- Voraussetzung: Vault-Secret "fundgrube_cleanup_secret" und das
-- Edge-Function-Secret FUNDGRUBE_CLEANUP_SECRET (gleicher Wert).

select cron.schedule(
  'fundgrube-cleanup-hourly',
  '23 * * * *',
  $job$
    select net.http_post(
      url := (
        select decrypted_secret
        from vault.decrypted_secrets
        where name = 'schulnews_project_url'
      ) || '/functions/v1/fundgrube-cleanup',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cleanup-secret', (
          select decrypted_secret
          from vault.decrypted_secrets
          where name = 'fundgrube_cleanup_secret'
        )
      ),
      body := jsonb_build_object('source', 'cron')
    );
  $job$
);
