-- Spicker: Schreiben (Redaktion) und Prüfen (MainAdmin) trennen.
-- 1) Fehlende Tabellen-Rechte ergänzen (wie zuvor bei der Fundgrube).
GRANT INSERT, UPDATE ON public.schulnews_articles TO authenticated;

-- 2) Redakteure dürfen nur noch als 'pending' einreichen (nicht direkt freigeben).
DROP POLICY "Only editors can create school news" ON public.schulnews_articles;
CREATE POLICY "Editors can submit pending school news"
  ON public.schulnews_articles FOR INSERT TO authenticated
  WITH CHECK (is_schulnews_editor() AND status = 'pending');

-- 3) Nur der MainAdmin darf den Status ändern (freigeben/ablehnen).
DROP POLICY "Editors can update school news status" ON public.schulnews_articles;
CREATE POLICY "MainAdmin can update school news status"
  ON public.schulnews_articles FOR UPDATE TO authenticated
  USING (auth.uid() = '585afdaa-3699-417f-a13d-4d4f22d62874')
  WITH CHECK (auth.uid() = '585afdaa-3699-417f-a13d-4d4f22d62874' AND status IN ('pending','approved','rejected'));

-- 4) Nur der MainAdmin darf löschen.
DROP POLICY "Editors can delete school news" ON public.schulnews_articles;
CREATE POLICY "MainAdmin can delete school news"
  ON public.schulnews_articles FOR DELETE TO authenticated
  USING (auth.uid() = '585afdaa-3699-417f-a13d-4d4f22d62874');

-- PostgREST-Cache neu laden, damit die REST-API die neuen Rechte/Policies sofort nutzt.
NOTIFY pgrst, 'reload schema';
