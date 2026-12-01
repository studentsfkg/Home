-- =====================================================================
-- FKG Students – Supabase-Baseline (nachträglich dokumentiert)
-- =====================================================================
-- Dieser Kern entstand im Dashboard, bevor die Migrations-Historie
-- begann. Diese Datei dokumentiert ihn, damit das Projekt von Null
-- neu aufgebaut werden kann.
--
-- BESTEHENDES PROJEKT: Diese Datei NICHT erneut ausfuehren – der Stand
-- ist dort bereits vorhanden (inkl. aller spaeteren Migrations).
-- FRISCHES PROJEKT: zuerst diese Datei, dann alle Migrations in
-- Reihenfolge ausfuehren. Vorher die Secrets anlegen (siehe README.md).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Tabellen
-- ---------------------------------------------------------------------

create table if not exists public.messages (
  id bigint generated always as identity primary key,
  name text,
  message text not null,
  created_at timestamptz not null default now(),
  is_read boolean not null default false,
  constraint valid_message check (
    char_length(message) between 1 and 5000
    and char_length(btrim(message)) > 0
  ),
  constraint valid_name check (name is null or char_length(name) <= 80)
);

create table if not exists public.message_admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create table if not exists public.fundgrube_items (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null,
  location text not null,
  found_at date not null,
  image_path text not null,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  constraint fundgrube_items_status_check
    check (status in ('pending', 'approved', 'rejected'))
);

create table if not exists public.schulnews_articles (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  author_name text,
  content text not null,
  image_path text,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  constraint schulnews_articles_status_check
    check (status in ('pending', 'approved', 'rejected')),
  constraint schulnews_articles_title_check
    check (char_length(title) between 1 and 150)
);

create table if not exists public.schulnews_editors (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- ALTLAST: leere Tabelle ohne Policies, wird von nichts verwendet.
-- Kandidat zum Loeschen (siehe Audit). Nur zur Vollstaendigkeit dokumentiert.
create table if not exists public.schoolnews_articles (
  id bigint primary key,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------

alter table public.messages enable row level security;
alter table public.message_admins enable row level security;
alter table public.fundgrube_items enable row level security;
alter table public.schulnews_articles enable row level security;
alter table public.schulnews_editors enable row level security;
alter table public.schoolnews_articles enable row level security;

-- ---------------------------------------------------------------------
-- Funktionen
-- ---------------------------------------------------------------------

-- Rollenprüfung für die Schülerzeitung (bewusst NICHT security definer;
-- verlässt sich auf die SELECT-Policy von schulnews_editors).
create or replace function public.is_schulnews_editor()
returns boolean
language sql
stable
set search_path to ''
as $$
  select exists (
    select 1
    from public.schulnews_editors
    where user_id = (select auth.uid())
  );
$$;

-- Aktiviert RLS automatisch auf neuen Tabellen im public-Schema.
create or replace function public.rls_auto_enable()
returns event_trigger
language plpgsql
security definer
set search_path to 'pg_catalog'
as $$
declare
  cmd record;
  tbl name;
begin
  for cmd in
    select *
    from pg_event_trigger_ddl_commands()
    where command_tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      and object_type in ('table', 'partitioned table')
  loop
    if cmd.schema_name is not null
      and cmd.schema_name in ('public')
      and cmd.schema_name not in ('pg_catalog', 'information_schema')
      and cmd.schema_name not like 'pg_toast%'
      and cmd.schema_name not like 'pg_temp%'
    then
      begin
        select c.relname into tbl
        from pg_catalog.pg_class c
        where c.oid = cmd.objid;
        execute format(
          'alter table if exists %I.%I enable row level security',
          cmd.schema_name, tbl
        );
        raise log 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      exception
        when others then
          raise log 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      end;
    end if;
  end loop;
end;
$$;

drop event trigger if exists ensure_rls;
create event trigger ensure_rls
on ddl_command_end
when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
execute function public.rls_auto_enable();

-- ---------------------------------------------------------------------
-- Indizes (Baseline-Stand; weitere kommen per Migration)
-- ---------------------------------------------------------------------

create index if not exists schulnews_articles_status_created_idx
  on public.schulnews_articles (status, created_at desc);

create index if not exists schulnews_articles_expires_idx
  on public.schulnews_articles (expires_at);

-- ---------------------------------------------------------------------
-- Policies: Kontakt-Nachrichten
-- ---------------------------------------------------------------------

create policy "Visitors can send messages"
on public.messages for insert
to anon
with check (true);

create policy "Admins can read messages"
on public.messages for select
to authenticated
using (exists (
  select 1 from public.message_admins
  where user_id = (select auth.uid())
));

create policy "Admins can update messages"
on public.messages for update
to authenticated
using (exists (
  select 1 from public.message_admins
  where user_id = (select auth.uid())
))
with check (exists (
  select 1 from public.message_admins
  where user_id = (select auth.uid())
));

create policy "Admins can delete messages"
on public.messages for delete
to authenticated
using (exists (
  select 1 from public.message_admins
  where user_id = (select auth.uid())
));

create policy "Admins can see their own admin entry"
on public.message_admins for select
to authenticated
using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- Policies: Fundgrube
-- Hinweis: Der Fundgruben-Admin ist hier (noch) fest per UUID hinterlegt.
-- Empfehlung aus dem Audit: eigene Admin-Tabelle nach Muster von
-- message_admins, dann diese Policies umstellen.
-- ---------------------------------------------------------------------

create policy "Public can submit pending finds"
on public.fundgrube_items for insert
to anon
with check (status = 'pending');

create policy "Public can view approved recent finds"
on public.fundgrube_items for select
to anon
using (status = 'approved' and created_at >= now() - interval '90 days');

create policy "Admin can view all fundgrube items"
on public.fundgrube_items for select
to authenticated
using ((select auth.uid()) = '585afdaa-3699-417f-a13d-4d4f22d62874'::uuid);

create policy "Admin can update fundgrube status"
on public.fundgrube_items for update
to authenticated
using ((select auth.uid()) = '585afdaa-3699-417f-a13d-4d4f22d62874'::uuid)
with check (
  (select auth.uid()) = '585afdaa-3699-417f-a13d-4d4f22d62874'::uuid
  and status in ('pending', 'approved', 'rejected')
);

create policy "Admin can delete fundgrube items"
on public.fundgrube_items for delete
to authenticated
using ((select auth.uid()) = '585afdaa-3699-417f-a13d-4d4f22d62874'::uuid);

-- ---------------------------------------------------------------------
-- Policies: Schülerzeitung
-- (Die INSERT-Policy kommt per Migration 20261127192208;
--  die öffentliche SELECT-Policy wird per Migration 20261201120911
--  um expires_at erweitert.)
-- ---------------------------------------------------------------------

create policy "Anyone can read approved school news"
on public.schulnews_articles for select
to anon, authenticated
using (status = 'approved');

create policy "Editors can read all school news"
on public.schulnews_articles for select
to authenticated
using (is_schulnews_editor());

create policy "Editors can update school news status"
on public.schulnews_articles for update
to authenticated
using (is_schulnews_editor())
with check (is_schulnews_editor() and status in ('approved', 'rejected'));

create policy "Editors can delete school news"
on public.schulnews_articles for delete
to authenticated
using (is_schulnews_editor());

create policy "Editors can view own membership"
on public.schulnews_editors for select
to authenticated
using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- Storage-Buckets
-- ---------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('fundgrube', 'fundgrube', false, 3145728,
    array['image/jpeg', 'image/png', 'image/webp']),
  ('schulnews-images', 'schulnews-images', true, 3145728,
    array['image/jpeg', 'image/png', 'image/webp']),
  -- ALTLAST: leerer Bucket ohne Policies/Limits. Kandidat zum Loeschen.
  ('schulnews', 'schulnews', false, null, null)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- Policies: Storage
-- (Die Upload-Policy fuer schulnews-images kommt per Migration
--  20261127192208; die Fundgrube-Upload-Policy wird per Migration
--  20261201120917 um eine Namensregel erweitert.)
-- ---------------------------------------------------------------------

create policy "Anyone can upload fundgrube photos"
on storage.objects for insert
to anon
with check (bucket_id = 'fundgrube');

create policy "Admin can view fundgrube photos"
on storage.objects for select
to authenticated
using (
  bucket_id = 'fundgrube'
  and (select auth.uid()) = '585afdaa-3699-417f-a13d-4d4f22d62874'::uuid
);

create policy "Admin can delete fundgrube photos"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'fundgrube'
  and (select auth.uid()) = '585afdaa-3699-417f-a13d-4d4f22d62874'::uuid
);

create policy "Editors can delete school news images"
on storage.objects for delete
to authenticated
using (bucket_id = 'schulnews-images' and is_schulnews_editor());

-- ---------------------------------------------------------------------
-- Daten-Vorlagen (NICHT Teil des Schemas – von Hand ausfuehren)
-- ---------------------------------------------------------------------
-- Admins/Redakteure werden im Supabase-Dashboard unter Authentication
-- angelegt (Signup ist deaktiviert). Danach ihre UUIDs hier eintragen:
--
-- insert into public.message_admins (user_id) values ('<auth-user-uuid>');
-- insert into public.schulnews_editors (user_id) values ('<auth-user-uuid>');
--
-- Secrets fuer die Cleanup-Cronjobs (einmalig, Werte selbst vergeben):
-- select vault.create_secret('<zufallswert>', 'schulnews_cleanup_secret', '...');
-- select vault.create_secret('<zufallswert>', 'fundgrube_cleanup_secret', '...');
-- Die gleichen Werte als Edge-Function-Secrets hinterlegen (siehe README.md).
