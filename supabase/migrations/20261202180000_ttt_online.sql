-- Online-Tic-Tac-Toe: Spiele und Sitz-Tokens (ohne Namen/Freitext)
create table if not exists public.ttt_games (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  board text not null default '---------',
  turn text not null default 'X' check (turn in ('X', 'O')),
  status text not null default 'waiting' check (status in ('waiting', 'active', 'finished')),
  result text check (result in ('X', 'O', 'draw')),
  version integer not null default 0,
  x_seen_at timestamptz,
  o_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ttt_seats (
  game_id uuid not null references public.ttt_games(id) on delete cascade,
  seat text not null check (seat in ('X', 'O')),
  token_hash text not null,
  primary key (game_id, seat)
);

alter table public.ttt_games enable row level security;
alter table public.ttt_seats enable row level security;

revoke all on public.ttt_games from anon, authenticated;
revoke all on public.ttt_seats from anon, authenticated;

-- Stündliches Aufräumen abgelaufener Partien (älter als 2 Stunden)
select cron.schedule(
  'ttt-cleanup-hourly',
  '27 * * * *',
  $$delete from public.ttt_games where updated_at < now() - interval '2 hours';$$
);
