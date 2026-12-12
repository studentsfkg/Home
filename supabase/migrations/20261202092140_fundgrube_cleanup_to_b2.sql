-- Die Fotos liegen jetzt im privaten B2-Speicher, nicht mehr in Supabase Storage.
-- Der stündliche Aufräum-Job ruft deshalb die neue Edge Function "b2-cleanup" auf.
-- Gleicher Zeitplan (23 nach jeder vollen Stunde), gleiches Secret.
-- Voraussetzung: Edge-Function-Secrets B2_KEY_ID, B2_APP_KEY, B2_BUCKET sowie
-- FUNDGRUBE_CLEANUP_SECRET und Vault-Secret "fundgrube_cleanup_secret" (gleicher Wert).

select cron.alter_job(
  (select jobid from cron.job where jobname = 'fundgrube-cleanup-hourly'),
  command := $job$
    select net.http_post(
      url := (
        select decrypted_secret
        from vault.decrypted_secrets
        where name = 'schulnews_project_url'
      ) || '/functions/v1/b2-cleanup',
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
