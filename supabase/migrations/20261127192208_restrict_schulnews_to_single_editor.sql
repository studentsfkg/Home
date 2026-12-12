-- Nur noch Redakteure duerfen Beitraege erstellen und Bilder hochladen.
-- (Trotz des Namens: erlaubt alle eingetragenen Redakteure, nicht nur einen.)

drop policy if exists "Anyone can submit school news" on public.schulnews_articles;
create policy "Only editors can create school news"
on public.schulnews_articles
for insert
to authenticated
with check (
  (select public.is_schulnews_editor())
  and status = 'approved'
);

drop policy if exists "Anyone can upload school news images" on storage.objects;
create policy "Only editors can upload school news images"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'schulnews-images'
  and (select public.is_schulnews_editor())
);
