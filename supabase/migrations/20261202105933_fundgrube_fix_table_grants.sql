-- Die RLS-Policies existierten, aber die passenden Tabellen-Rechte (GRANTs) fehlten:
-- anon durfte nicht INSERT (Fundmeldung einreichen scheitert mit "permission denied"),
-- authenticated durfte nicht UPDATE (Freigeben/Ablehnen wuerde scheitern).
-- Die RLS-Policies beschraenken weiterhin: anon nur pending, authenticated nur Admin-UID.
GRANT INSERT ON public.fundgrube_items TO anon;
GRANT UPDATE ON public.fundgrube_items TO authenticated;

-- PostgREST (der REST-Vermittler) cached das Schema inkl. Rechte. Nach einem
-- GRANT muss der Cache neu geladen werden, sonst liefert die REST-API weiter
-- "permission denied". Direkt-SQL funktioniert schon, der Browser-Weg erst danach.
NOTIFY pgrst, 'reload schema';
