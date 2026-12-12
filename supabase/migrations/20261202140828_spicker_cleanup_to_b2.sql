-- Die Spicker-Fotos liegen jetzt im privaten B2-Speicher (Präfix "spicker/"),
-- nicht mehr in Supabase Storage. Der Aufräum-Job ruft deshalb die neue
-- Edge Function "spicker-cleanup" auf (löscht abgelaufene Beiträge samt B2-Foto
-- und verwaiste spicker/-Fotos). Gleicher Zeitplan (alle 15 Minuten), gleiches Secret.
-- Voraussetzung: Edge-Function-Secrets B2_KEY_ID, B2_APP_KEY, B2_BUCKET sowie
-- SCHULNEWS_CLEANUP_SECRET und Vault-Secret "schulnews_cleanup_secret" (gleicher Wert).

select cron.alter_job(
  (select jobid from cron.job where jobname = 'schulnews-cleanup-every-15-minutes'),
  command := $job$
    select net.http_post(
      url := (
        select decrypted_secret
        from vault.decrypted_secrets
        where name = 'schulnews_project_url'
      ) || '/functions/v1/spicker-cleanup',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cleanup-secret', (
          select decrypted_secret
          from vault.decrypted_secrets
          where name = 'schulnews_cleanup_secret'
        )
      ),
      body := jsonb_build_object('source', 'cron')
    );
  $job$
);
