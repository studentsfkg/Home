-- Abgelaufene Beitraege sind sofort unsichtbar (nicht erst nach dem
-- naechsten Cleanup-Lauf). Ausserdem: Laengenlimits fuer Inhalt/Autor.

drop policy if exists "Anyone can read approved school news" on public.schulnews_articles;
create policy "Anyone can read approved school news"
on public.schulnews_articles
for select
to anon, authenticated
using (status = 'approved' and expires_at > now());

alter table public.schulnews_articles
  add constraint schulnews_articles_content_check
  check (char_length(content) between 1 and 15000);

alter table public.schulnews_articles
  add constraint schulnews_articles_author_name_check
  check (author_name is null or char_length(author_name) <= 80);
