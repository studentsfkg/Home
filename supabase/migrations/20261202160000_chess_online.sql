-- Online-Schach (Zu zweit über einen Code).
--
-- Sicherheitsmodell: KEIN direkter Client-Zugriff. anon/authenticated haben
-- keine Rechte und es gibt keine RLS-Policies. Jede Aktion läuft über die
-- Edge Function "chess" mit dem Service-Role-Key. Sie prüft das Spieler-Token
-- (nur der Hash liegt hier) und die Zugregeln mit chess.js.
--
-- Es wird kein Freitext gespeichert: keine Namen, kein Chat. Nur Züge,
-- Uhren und Spielstand.

create table if not exists public.chess_games (
  id              uuid primary key default gen_random_uuid(),
  code            text not null unique,
  moves           jsonb not null default '[]'::jsonb,
  status          text not null default 'waiting',
  result          text,
  reason          text,
  clock_initial   integer not null default 0,   -- Sekunden je Seite, 0 = ohne Uhr
  clock_white     integer not null default 0,   -- Restzeit in Millisekunden
  clock_black     integer not null default 0,
  turn_started_at timestamptz,                  -- wann die laufende Uhr startete
  draw_offer      text,                         -- 'w' | 'b' | null
  version         integer not null default 0,   -- optimistische Sperre gegen Doppelzüge
  white_seen_at   timestamptz,
  black_seen_at   timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint chess_games_code_format check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  constraint chess_games_status check (status in ('waiting', 'active', 'finished')),
  constraint chess_games_result check (result is null or result in ('white', 'black', 'draw')),
  constraint chess_games_clock check (clock_initial in (0, 300, 600, 900)),
  constraint chess_games_draw_offer check (draw_offer is null or draw_offer in ('w', 'b')),
  constraint chess_games_moves_array check (jsonb_typeof(moves) = 'array')
);

-- Ein Sitz pro Farbe. token_hash = SHA-256 des Geheimnisses im Browser.
create table if not exists public.chess_seats (
  game_id    uuid not null references public.chess_games(id) on delete cascade,
  seat       text not null,
  token_hash text not null,
  created_at timestamptz not null default now(),
  primary key (game_id, seat),
  constraint chess_seats_seat check (seat in ('w', 'b'))
);

create index if not exists chess_games_updated_idx on public.chess_games (updated_at);
create index if not exists chess_games_status_idx on public.chess_games (status, created_at);

alter table public.chess_games enable row level security;
alter table public.chess_seats enable row level security;

-- Bewusst keine Policies: niemand liest oder schreibt direkt.
revoke all on public.chess_games from anon, authenticated;
revoke all on public.chess_seats from anon, authenticated;
grant all on public.chess_games to service_role;
grant all on public.chess_seats to service_role;

-- Alte Spiele aufräumen: zwei Stunden ohne Änderung -> löschen (Sitze per CASCADE).
-- Reines SQL, keine Edge Function nötig.
select cron.schedule(
  'chess-cleanup-hourly',
  '17 * * * *',
  $$delete from public.chess_games where updated_at < now() - interval '2 hours'$$
);
