-- Cronjob: ruft alle 15 Minuten die Edge Function "schoolnews-cleanup"
-- auf, die abgelaufene Schuelerzeitungs-Beitraege loescht.
-- Voraussetzung: Vault-Secret "schulnews_cleanup_secret" und das
-- gleichnamige Edge-Function-Secret existieren (siehe README.md).

do $$
begin
  if not exists (
    select 1
    from vault.secrets
    where name = 'schulnews_project_url'
  ) then
    perform vault.create_secret(
      'https://rsshyrnohmiotwohspvw.supabase.co',
      'schulnews_project_url',
      'Project URL used by the Schulnews cleanup cron job'
    );
  end if;
end
$$;

select cron.schedule(
  'schulnews-cleanup-every-15-minutes',
  '*/15 * * * *',
  $job$
    select net.http_post(
      url := (
        select decrypted_secret
        from vault.decrypted_secrets
        where name = 'schulnews_project_url'
      ) || '/functions/v1/schoolnews-cleanup',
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
