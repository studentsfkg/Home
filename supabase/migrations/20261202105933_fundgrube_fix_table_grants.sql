-- Die RLS-Policies existierten, aber die passenden Tabellen-Rechte (GRANTs) fehlten:
-- anon durfte nicht INSERT (Fundmeldung einreichen scheitert mit "permission denied"),
-- authenticated durfte nicht UPDATE (Freigeben/Ablehnen wuerde scheitern).
-- Die RLS-Policies beschraenken weiterhin: anon nur pending, authenticated nur Admin-UID.
GRANT INSERT ON public.fundgrube_items TO anon;
GRANT UPDATE ON public.fundgrube_items TO authenticated;
