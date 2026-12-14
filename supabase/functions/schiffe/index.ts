// Online-Schiffe versenken zu zweit über einen 6-stelligen Code.
//
// Eine Function für alles (Router über "action"), damit Regelprüfung,
// Flotten-Validierung und Token-Prüfung nur einmal existieren.
//
//   create   { }                      -> Code + Token für Sitz A
//   join     { code }                 -> Token für Sitz B
//   place    { code, token, ships }   -> eigene Flotte platzieren
//   state    { code, token }          -> Spielstand (eigene Flotte + alle Schüsse)
//   fire     { code, token, x, y }    -> Schuss abgeben
//   resign   { code, token }          -> aufgeben
//   leave    { code, token }          -> Spiel verlassen (offenes Spiel wird gelöscht)
//
// Regeln: 10x10, Flotte [4,3,2,2,1] (Schlachtschiff, Kreuzer, Zerstörer,
// U-Boot, Schnellboot). Treffer -> nochmal schießen. Versenkt alle Schiffe
// -> Sieg. Schiffe bleiben bis zum Schluss geheim (der Server gibt nur die
// eigene Flotte heraus; die gegnerische erst nach Spielende).
//
// Sicherheit: Der Browser bekommt ein zufälliges Token. In der DB liegt nur
// dessen SHA-256. Jede Aktion prüft Token -> Sitz. Schüsse und Flotten werden
// hier geprüft; der Client kann also nicht schummeln oder die gegnerische
// Flotte auslesen. Es wird kein Freitext gespeichert (keine Namen, kein Chat).
//
// Tabellen: battleship_games, battleship_seats (beide ohne Client-Rechte,
// nur service_role).

import { createClient } from "npm:@supabase/supabase-js@2";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// Ohne I, O, 0 und 1 – die werden beim Abtippen leicht verwechselt.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 6;
const GRID = 10;
const FLEET = [4, 3, 2, 2, 1];
const MAX_SHOTS = 200;
const CREATE_LIMIT = 20;        // neue Spiele pro Stunde und IP
const TOKEN_PATTERN = /^[0-9a-f]{48}$/;
const CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/;
const CLEANUP_AGE_MS = 48 * 60 * 60 * 1000;

type Seat = "a" | "b";

type Ship = { x: number; y: number; horizontal: boolean; len: number };
type Shot = { seat: Seat; x: number; y: number; result: "miss" | "hit" | "sunk"; len?: number };

type GameRow = {
  id: string;
  code: string;
  status: "waiting" | "placing" | "active" | "finished";
  ships_a: Ship[] | null;
  ships_b: Ship[] | null;
  shots: Shot[];
  turn: Seat | null;
  winner: Seat | null;
  reason: string | null;
  version: number;
  a_seen_at: string | null;
  b_seen_at: string | null;
  created_at: string;
};

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

function hex(bytes: Uint8Array): string {
  let out = "";
  for (const byte of bytes) out += byte.toString(16).padStart(2, "0");
  return out;
}

function randomToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return hex(bytes);
}

function randomCode(): string {
  const bytes = new Uint8Array(CODE_LENGTH);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const byte of bytes) out += CODE_ALPHABET[byte % CODE_ALPHABET.length];
  return out;
}

async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );
  return hex(new Uint8Array(digest));
}

function normalizeCode(value: unknown): string {
  if (typeof value !== "string") throw new HttpError(400, "Code fehlt.");
  const code = value.trim().toUpperCase().replace(/[\s-]/g, "");
  if (!CODE_PATTERN.test(code)) {
    throw new HttpError(400, "Der Code muss 6 Zeichen haben (Buchstaben und Ziffern).");
  }
  return code;
}

function normalizeToken(value: unknown): string {
  if (typeof value !== "string" || !TOKEN_PATTERN.test(value)) {
    throw new HttpError(400, "Token fehlt oder ist ungültig.");
  }
  return value;
}

function other(seat: Seat): Seat {
  return seat === "a" ? "b" : "a";
}

/** Prüft eine Flotte: exakt FLEET, inBounds, keine Überlappungen. */
function validateFleet(value: unknown): Ship[] {
  if (!Array.isArray(value) || value.length !== FLEET.length) {
    throw new HttpError(400, "Die Flotte braucht genau 5 Schiffe.");
  }
  const ships: Ship[] = [];
  const occupied = new Set<string>();
  const lengths: number[] = [];
  for (const raw of value) {
    const x = raw?.x;
    const y = raw?.y;
    const len = raw?.len;
    const horizontal = raw?.horizontal;
    if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(len)) {
      throw new HttpError(400, "Ungültige Schiffdaten.");
    }
    if (!FLEET.includes(len)) throw new HttpError(400, "Ungültige Schifflänge.");
    if (typeof horizontal !== "boolean") throw new HttpError(400, "Ungültige Schiffrichtung.");
    lengths.push(len);
    const cells: Array<[number, number]> = [];
    for (let i = 0; i < len; i++) {
      const cx = horizontal ? x + i : x;
      const cy = horizontal ? y : y + i;
      if (cx < 0 || cx >= GRID || cy < 0 || cy >= GRID) {
        throw new HttpError(400, "Ein Schiff liegt außerhalb des Spielfelds.");
      }
      const key = `${cx},${cy}`;
      if (occupied.has(key)) throw new HttpError(400, "Schiffe dürfen sich nicht überlappen.");
      occupied.add(key);
      cells.push([cx, cy]);
    }
    ships.push({ x, y, horizontal, len });
  }
  const expected = [...FLEET].sort().join(",");
  if (lengths.sort().join(",") !== expected) {
    throw new HttpError(400, "Die Flotte muss aus 4-3-2-2-1 bestehen.");
  }
  return ships;
}

/** Alle Zellen eines Schiffs. */
function shipCells(ship: Ship): Array<[number, number]> {
  const cells: Array<[number, number]> = [];
  for (let i = 0; i < ship.len; i++) {
    cells.push(ship.horizontal ? [ship.x + i, ship.y] : [ship.x, ship.y + i]);
  }
  return cells;
}

/** Prüft, ob ein Schiff nach den bisherigen Treffern bereits versenkt ist. */
function isSunk(ship: Ship, shots: Shot[], owner: Seat): boolean {
  const attacker = other(owner);
  return shipCells(ship).every(([cx, cy]) =>
    shots.some(s => s.seat === attacker && s.x === cx && s.y === cy && s.result !== "miss")
  );
}

function publicView(game: GameRow, seat: Seat, token: string | null) {
  const myShips = seat === "a" ? game.ships_a : game.ships_b;
  const enemyShips = seat === "a" ? game.ships_b : game.ships_a;
  return {
    token: token ?? undefined,
    state: {
      code: game.code,
      seat,
      status: game.status,
      turn: game.turn,
      version: game.version,
      myShips: myShips ?? [],
      placed: !!myShips,
      shots: game.shots,
      winner: game.winner,
      reason: game.reason,
      // Erst nach Spielende wird die gegnerische Flotte aufgedeckt.
      enemyShips: game.status === "finished" ? (enemyShips ?? []) : undefined,
    },
  };
}

function requireGame(game: GameRow | null): GameRow {
  if (!game) throw new HttpError(404, "Dieses Spiel gibt es nicht mehr.");
  return game;
}

function requireActive(game: GameRow): void {
  if (game.status === "finished") {
    throw new HttpError(410, "Dieses Spiel ist beendet und wurde aufgeräumt.");
  }
}

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (request.method !== "POST") {
      return json({ error: "Nur POST wird unterstützt." }, 405);
    }

    let body: Record<string, unknown> = {};
    try {
      body = await request.json();
    } catch {
      return json({ error: "Der Anfragekörper ist kein JSON." }, 400);
    }

    try {
      return await route(body, request);
    } catch (error) {
      if (error instanceof HttpError) {
        return json({ error: error.message }, error.status);
      }
      console.error(error);
      return json({ error: "Interner Serverfehler." }, 500);
    }
  },
};

async function route(body: Record<string, unknown>, request: Request): Promise<Response> {
  const url = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const db = createClient(url, serviceKey, {
    auth: { persistSession: false },
  });

  const action = typeof body.action === "string" ? body.action : "";

  async function loadGame(code: string): Promise<GameRow | null> {
    const { data } = await db
      .from("battleship_games")
      .select("*")
      .eq("code", code)
      .maybeSingle();
    return (data as GameRow | null) ?? null;
  }

  async function loadSeat(gameId: string, token: string): Promise<Seat> {
    const tokenHash = await hashToken(token);
    const { data } = await db
      .from("battleship_seats")
      .select("seat")
      .eq("game_id", gameId)
      .eq("token_hash", tokenHash)
      .maybeSingle();
    if (!data) throw new HttpError(403, "Deine Sitzung passt nicht zu diesem Spiel.");
    return data.seat as Seat;
  }

  async function touch(gameId: string, seat: Seat) {
    await db
      .from("battleship_games")
      .update({ [seat === "a" ? "a_seen_at" : "b_seen_at"]: new Date().toISOString() })
      .eq("id", gameId);
  }

  if (action === "create") {
    // Alte Spiele aufräumen und Spam bremsen.
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count } = await db
      .from("battleship_games")
      .select("id", { count: "exact", head: true })
      .eq("created_by_ip", ip)
      .gte("created_at", hourAgo);
    if ((count ?? 0) >= CREATE_LIMIT) {
      throw new HttpError(429, "Zu viele neue Spiele. Bitte warte einen Moment.");
    }
    await db.from("battleship_games").delete().lt(
      "updated_at",
      new Date(Date.now() - CLEANUP_AGE_MS).toISOString(),
    );

    const code = randomCode();
    const token = randomToken();
    const tokenHash = await hashToken(token);
    const { data: game, error } = await db
      .from("battleship_games")
      .insert({ code, created_by_ip: ip, status: "waiting" })
      .select()
      .single();
    if (error || !game) throw new HttpError(500, "Das Spiel konnte nicht angelegt werden.");
    await db.from("battleship_seats").insert({ game_id: game.id, seat: "a", token_hash: tokenHash });
    return json(publicView(game as GameRow, "a", token));
  }

  if (action === "join") {
    const code = normalizeCode(body.code);
    const game = requireGame(await loadGame(code));
    if (game.status === "finished") {
      throw new HttpError(410, "Dieses Spiel ist beendet und wurde aufgeräumt.");
    }
    const token = randomToken();
    const tokenHash = await hashToken(token);
    const { error } = await db
      .from("battleship_seats")
      .insert({ game_id: game.id, seat: "b", token_hash: tokenHash });
    if (error) throw new HttpError(409, "In diesem Spiel ist schon jemand beigetreten.");
    const status = game.ships_a ? "placing" : "waiting";
    const { data: updated } = await db
      .from("battleship_games")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", game.id)
      .select()
      .single();
    await touch(game.id, "b");
    return json(publicView((updated ?? game) as GameRow, "b", token));
  }

  // Ab hier brauchen alle Aktionen Code + Token.
  const code = normalizeCode(body.code);
  const token = normalizeToken(body.token);
  const game = requireGame(await loadGame(code));
  const seat = await loadSeat(game.id, token);

  if (action === "state") {
    await touch(game.id, seat);
    return json(publicView(game, seat, null));
  }

  if (action === "place") {
    requireActive(game);
    const ships = validateFleet(body.ships);
    const field = seat === "a" ? "ships_a" : "ships_b";
    const patch: Record<string, unknown> = {
      [field]: ships,
      updated_at: new Date().toISOString(),
    };
    const enemyField = seat === "a" ? "ships_b" : "ships_a";
    const enemyPlaced = seat === "a" ? game.ships_b : game.ships_a;
    if (enemyPlaced) {
      patch.status = "active";
      patch.turn = "a";
    } else {
      patch.status = "placing";
    }
    const { data: updated } = await db
      .from("battleship_games")
      .update(patch)
      .eq("id", game.id)
      .select()
      .single();
    void enemyField;
    return json(publicView((updated ?? game) as GameRow, seat, null));
  }

  if (action === "fire") {
    requireActive(game);
    if (game.status !== "active") throw new HttpError(409, "Das Spiel hat noch nicht begonnen.");
    if (game.turn !== seat) throw new HttpError(409, "Du bist nicht am Zug.");
    const x = body.x;
    const y = body.y;
    if (!Number.isInteger(x) || !Number.isInteger(y) ||
      (x as number) < 0 || (x as number) >= GRID || (y as number) < 0 || (y as number) >= GRID) {
      throw new HttpError(400, "Ungültiges Zielfeld.");
    }
    const shots = Array.isArray(game.shots) ? [...game.shots] : [];
    if (shots.length >= MAX_SHOTS) throw new HttpError(400, "Zu viele Schüsse.");
    if (shots.some(s => s.x === x && s.y === y)) {
      throw new HttpError(409, "Auf dieses Feld wurde bereits geschossen.");
    }

    const enemyShips = (seat === "a" ? game.ships_b : game.ships_a) ?? [];
    const target = enemyShips.find(ship =>
      shipCells(ship).some(([cx, cy]) => cx === x && cy === y)
    );
    let result: Shot["result"];
    let sunkLen: number | undefined;
    if (!target) {
      result = "miss";
    } else {
      const hitShots = [...shots, { seat, x: x as number, y: y as number, result: "hit" as const }];
      if (isSunk(target, hitShots as Shot[], seat === "a" ? "b" : "a")) {
        result = "sunk";
        sunkLen = target.len;
      } else {
        result = "hit";
      }
    }
    const shot: Shot = { seat, x: x as number, y: y as number, result, ...(sunkLen ? { len: sunkLen } : {}) };
    shots.push(shot);

    // Alle Schiffe des Gegners versenkt?
    const allSunk = enemyShips.every(ship => isSunk(ship, shots, seat === "a" ? "b" : "a"));

    const patch: Record<string, unknown> = {
      shots,
      version: game.version + 1,
      updated_at: new Date().toISOString(),
    };
    if (allSunk) {
      patch.status = "finished";
      patch.winner = seat;
      patch.reason = "all-sunk";
      patch.turn = null;
    } else if (result === "miss") {
      patch.turn = other(seat);
    }
    // Treffer -> gleicher Spieler schießt weiter (klassische Regel).

    const { data: updated } = await db
      .from("battleship_games")
      .update(patch)
      .eq("id", game.id)
      .select()
      .single();
    await touch(game.id, seat);
    return json(publicView((updated ?? { ...game, ...patch }) as GameRow, seat, null));
  }

  if (action === "resign") {
    requireActive(game);
    const { data: updated } = await db
      .from("battleship_games")
      .update({
        status: "finished",
        winner: other(seat),
        reason: "resign",
        turn: null,
        version: game.version + 1,
        updated_at: new Date().toISOString(),
      })
      .eq("id", game.id)
      .select()
      .single();
    return json(publicView((updated ?? game) as GameRow, seat, null));
  }

  if (action === "leave") {
    if (game.status === "waiting" || game.status === "placing" || game.status === "active") {
      // Offenes Spiel: komplett löschen (Gegner bekommt 404 und weiß Bescheid).
      await db.from("battleship_seats").delete().eq("game_id", game.id);
      await db.from("battleship_games").delete().eq("id", game.id);
    } else {
      // Beendetes Spiel: nur löschen, wenn beide weg sind oder es zu alt ist.
      await touch(game.id, seat);
    }
    return json({ ok: true });
  }

  throw new HttpError(400, "Unbekannte Aktion.");
}
