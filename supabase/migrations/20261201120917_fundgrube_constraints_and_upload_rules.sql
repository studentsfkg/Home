-- Feste Regeln fuer Fundmeldungen (greifen auch ohne Website-Frontend),
-- ein Index fuer die oeffentliche Liste und eine Namensregel fuer
-- anonyme Foto-Uploads (nur "<uuid>.jpg|png|webp" im Bucket-Wurzelverzeichnis).

alter table public.fundgrube_items
  add constraint fundgrube_items_title_check
    check (char_length(btrim(title)) between 1 and 100),
  add constraint fundgrube_items_description_check
    check (char_length(btrim(description)) between 1 and 1000),
  add constraint fundgrube_items_location_check
    check (char_length(btrim(location)) between 1 and 200),
  add constraint fundgrube_items_found_at_check
    check (found_at >= date '2000-01-01' and found_at <= (now() at time zone 'Europe/Berlin')::date),
  add constraint fundgrube_items_image_path_check
    check (image_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$');

create index if not exists fundgrube_items_status_created_idx
  on public.fundgrube_items (status, created_at desc);

drop policy if exists "Anyone can upload fundgrube photos" on storage.objects;
create policy "Anyone can upload fundgrube photos"
on storage.objects
for insert
to anon
with check (
  bucket_id = 'fundgrube'
  and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'
);
