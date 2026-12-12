// Online-Schach zu zweit über einen 6-stelligen Code.
//
// Eine Function für alles (Router über "action"), damit Regelprüfung,
// Uhren und Token-Prüfung nur einmal existieren.
//
//   create        { clock }                     -> Code + Token für Weiß
//   join          { code }                      -> Token für Schwarz
//   state         { code, token }               -> Spielstand (holt auch Uhr/Timeout)
//   move          { code, token, from, to, promotion, version }
//   resign        { code, token }
//   offer-draw    { code, token }
//   accept-draw   { code, token }
//   decline-draw  { code, token }
//   leave         { code, token }               -> löscht ein noch offenes Spiel
//
// Sicherheit: Der Browser bekommt ein zufälliges Token. In der DB liegt nur
// dessen SHA-256. Jede Aktion prüft Token -> Sitz. Die Züge werden hier mit
// chess.js nachgespielt und geprüft; der Client kann also nicht schummeln.
// Es wird kein Freitext angenommen oder gespeichert (keine Namen, kein Chat).
//
// Tabellen: chess_games, chess_seats (beide ohne Client-Rechte, nur service_role).

import { createClient } from "npm:@supabase/supabase-js@2";
import { Chess } from "npm:chess.js@1.4.0";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// Ohne I, O, 0 und 1 – die werden beim Abtippen leicht verwechselt.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 6;
const CLOCKS = [0, 300, 600, 900];
const MAX_MOVES = 600;
const PRESENCE_MS = 20_000;
const WAITING_SPAM_LIMIT = 200;   // offene Spiele in den letzten 10 Minuten
const TOKEN_PATTERN = /^[0-9a-f]{48}$/;
const CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/;
const SQUARE_PATTERN = /^[a-h][1-8]$/;

type Seat = "w" | "b";

type GameRow = {
  id: string;
  code: string;
  moves: string[];
  status: "waiting" | "active" | "finished";
  result: string | null;
  reason: string | null;
  clock_initial: number;
  clock_white: number;
  clock_black: number;
  turn_started_at: string | null;
  draw_offer: Seat | null;
  version: number;
  white_seen_at: string | null;
  black_seen_at: string | null;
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
  // 256 ist ein Vielfaches von 32 -> kein Bias bei der Restklassenbildung.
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
    throw new HttpError(401, "Ungültige Sitzung.");
  }
  return value;
}

function replay(moves: string[]): Chess {
  const chess = new Chess();
  for (const san of moves) {
    // Ungültige gespeicherte Züge dürfen nicht zum Absturz führen.
    try {
      chess.move(san);
    } catch {
      break;
    }
  }
  return chess;
}

// Erkennt Spielende aus der Stellung (Matt, Patt, Remis-Regeln).
function endingOf(chess: Chess): { result: string; reason: string } | null {
  if (chess.isCheckmate()) {
    return {
      result: chess.turn() === "w" ? "black" : "white",
      reason: "checkmate",
    };
  }
  if (chess.isStalemate()) return { result: "draw", reason: "stalemate" };
  if (chess.isInsufficientMaterial()) {
    return { result: "draw", reason: "material" };
  }
  if (chess.isThreefoldRepetition()) {
    return { result: "draw", reason: "repetition" };
  }
  if (chess.isDraw()) return { result: "draw", reason: "fifty" };
  return null;
}

type ClockView = {
  initial: number;
  white: number;
  black: number;
  running: Seat | null;
};

// Rechnet die laufende Uhr aus und stellt fest, ob die Zeit abgelaufen ist.
function clockOf(game: GameRow, turn: Seat, now: number): ClockView {
  const view: ClockView = {
    initial: game.clock_initial,
    white: game.clock_white,
    black: game.clock_black,
    running: null,
  };
  if (game.clock_initial <= 0 || game.status !== "active" || !game.turn_started_at) {
    return view;
  }
  const elapsed = Math.max(0, now - Date.parse(game.turn_started_at));
  view.running = turn;
  if (turn === "w") view.white = Math.max(0, game.clock_white - elapsed);
  else view.black = Math.max(0, game.clock_black - elapsed);
  return view;
}

function stateOf(game: GameRow, seat: Seat, chess: Chess, now: number) {
  const clock = clockOf(game, chess.turn() as Seat, now);
  const opponentSeen = seat === "w" ? game.black_seen_at : game.white_seen_at;
  return {
    code: game.code,
    seat,
    status: game.status,
    result: game.result,
    reason: game.reason,
    moves: game.moves,
    turn: chess.turn(),
    version: game.version,
    clock,
    drawOffer: game.draw_offer,
    opponentJoined: seat === "w" ? game.black_seen_at !== null : true,
    opponentPresent: opponentSeen !== null &&
      now - Date.parse(opponentSeen) < PRESENCE_MS,
    serverTime: now,
  };
}

async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }
  if (req.method !== "POST") {
    return json({ error: "Nur POST erlaubt." }, 405);
  }

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) {
    return json({ error: "Server ist nicht fertig eingerichtet." }, 500);
  }
  const db = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Ungültige Anfrage." }, 400);
  }
  const action = typeof body.action === "string" ? body.action : "";

  try {
    // ---------- Neues Spiel ----------
    if (action === "create") {
      const clock = Number(body.clock ?? 0);
      if (!CLOCKS.includes(clock)) {
        throw new HttpError(400, "Diese Bedenkzeit gibt es nicht.");
      }

      // Grober Schutz gegen Massen-Anlegen. Keine IP- oder Nutzerdaten nötig.
      const since = new Date(Date.now() - 10 * 60_000).toISOString();
      const { count } = await db
        .from("chess_games")
        .select("id", { count: "exact", head: true })
        .eq("status", "waiting")
        .gte("created_at", since);
      if ((count ?? 0) >= WAITING_SPAM_LIMIT) {
        throw new HttpError(429, "Gerade sind zu viele Spiele offen. Versuch es gleich noch einmal.");
      }

      const token = randomToken();
      const tokenHash = await hashToken(token);
      let game: GameRow | null = null;

      for (let attempt = 0; attempt < 8 && !game; attempt++) {
        const { data, error } = await db
          .from("chess_games")
          .insert({
            code: randomCode(),
            clock_initial: clock,
            clock_white: clock * 1000,
            clock_black: clock * 1000,
            white_seen_at: new Date().toISOString(),
          })
          .select()
          .single();
        if (!error && data) {
          game = data as GameRow;
        } else if (error && error.code !== "23505") {
          throw new HttpError(500, "Spiel konnte nicht angelegt werden.");
        }
        // 23505 = Code schon vergeben -> neuer Versuch
      }
      if (!game) throw new HttpError(500, "Kein freier Code gefunden.");

      const reqSide = body.side === "b" ? "b" : body.side === "random" ? (Math.random() < 0.5 ? "w" : "b") : "w";
      const { error: seatError } = await db
        .from("chess_seats")
        .insert({ game_id: game.id, seat: reqSide, token_hash: tokenHash });
      if (seatError) {
        await db.from("chess_games").delete().eq("id", game.id);
        throw new HttpError(500, "Sitz konnte nicht angelegt werden.");
      }

      return json({ token, state: stateOf(game, reqSide, replay([]), Date.now()) });
    }

    // ---------- Beitreten ----------
    if (action === "join") {
      const code = normalizeCode(body.code);
      const { data } = await db
        .from("chess_games")
        .select()
        .eq("code", code)
        .maybeSingle();
      const game = data as GameRow | null;
      if (!game) throw new HttpError(404, "Diesen Code gibt es nicht (mehr).");
      if (game.status === "finished") throw new HttpError(410, "Dieses Spiel ist schon beendet.");

      const { data: existingSeats } = await db
        .from("chess_seats")
        .select("seat")
        .eq("game_id", game.id);
      const seatsList = (existingSeats as { seat: string }[] | null) || [];
      if (seatsList.length >= 2) throw new HttpError(409, "Dieses Spiel ist schon besetzt.");
      const joinSeat: "w" | "b" = seatsList.some(s => s.seat === "w") ? "b" : "w";

      const token = randomToken();
      const tokenHash = await hashToken(token);
      const { error: seatError } = await db
        .from("chess_seats")
        .insert({ game_id: game.id, seat: joinSeat, token_hash: tokenHash });
      // Gleichzeitig beigetreten? Der Primärschlüssel lässt nur einen zu.
      if (seatError) throw new HttpError(409, "Dieses Spiel ist schon besetzt.");

      const now = Date.now();
      const { data: updated, error: updateError } = await db
        .from("chess_games")
        .update({
          status: "active",
          black_seen_at: new Date(now).toISOString(),
          turn_started_at: game.clock_initial > 0 ? new Date(now).toISOString() : null,
          updated_at: new Date(now).toISOString(),
          version: game.version + 1,
        })
        .eq("id", game.id)
        .select()
        .single();
      if (updateError || !updated) throw new HttpError(500, "Spiel konnte nicht gestartet werden.");

      const joined = updated as GameRow;
      return json({ token, state: stateOf(joined, joinSeat, replay(joined.moves), now) });
    }

    // ---------- Alle weiteren Aktionen brauchen einen gültigen Sitz ----------
    const code = normalizeCode(body.code);
    const token = normalizeToken(body.token);
    const tokenHash = await hashToken(token);

    const { data: gameData } = await db
      .from("chess_games")
      .select()
      .eq("code", code)
      .maybeSingle();
    const game = gameData as GameRow | null;
    if (!game) throw new HttpError(404, "Diesen Code gibt es nicht (mehr).");

    const { data: seatData } = await db
      .from("chess_seats")
      .select("seat")
      .eq("game_id", game.id)
      .eq("token_hash", tokenHash)
      .maybeSingle();
    if (!seatData) throw new HttpError(403, "Diese Sitzung gehört nicht zu diesem Spiel.");
    const seat = (seatData as { seat: Seat }).seat;

    const now = Date.now();
    const chess = replay(game.moves);
    const turn = chess.turn() as Seat;
    const seenField = seat === "w" ? "white_seen_at" : "black_seen_at";

    // Zeit abgelaufen? Wird auch beim reinen Nachsehen festgestellt.
    const clock = clockOf(game, turn, now);
    if (clock.running && (turn === "w" ? clock.white : clock.black) <= 0) {
      const { data: ended } = await db
        .from("chess_games")
        .update({
          status: "finished",
          result: turn === "w" ? "black" : "white",
          reason: "timeout",
          clock_white: clock.white,
          clock_black: clock.black,
          turn_started_at: null,
          draw_offer: null,
          version: game.version + 1,
          updated_at: new Date(now).toISOString(),
          [seenField]: new Date(now).toISOString(),
        })
        .eq("id", game.id)
        .eq("status", "active")
        .select()
        .single();
      const row = (ended as GameRow) ?? game;
      return json({ state: stateOf(row, seat, chess, now) });
    }

    // ---------- Nur nachsehen ----------
    if (action === "state") {
      const { data: seen } = await db
        .from("chess_games")
        .update({ [seenField]: new Date(now).toISOString() })
        .eq("id", game.id)
        .select()
        .single();
      const row = (seen as GameRow) ?? game;
      // presence neu berechnen, damit der Gegner nicht als abwesend gilt
      return json({ state: stateOf({ ...row, [seenField]: new Date(now).toISOString() }, seat, chess, now) });
    }

    // ---------- Offenes Spiel verlassen ----------
    if (action === "leave") {
      if (game.status === "waiting") {
        await db.from("chess_games").delete().eq("id", game.id);
        return json({ left: true, deleted: true });
      }
      // Laufende Spiele bleiben bestehen: man kann mit demselben Code
      // und Token zurückkommen. Die Uhr läuft weiter.
      return json({ left: true, deleted: false });
    }

    if (game.status !== "active") {
      throw new HttpError(409, game.status === "waiting"
        ? "Es ist noch niemand beigetreten."
        : "Dieses Spiel ist schon beendet.");
    }

    // ---------- Zug ----------
    if (action === "move") {
      if (seat !== turn) throw new HttpError(409, "Du bist nicht am Zug.");
      if (game.moves.length >= MAX_MOVES) {
        throw new HttpError(409, "Diese Partie ist zu lang und wurde beendet.");
      }
      const version = Number(body.version);
      if (!Number.isInteger(version) || version !== game.version) {
        throw new HttpError(409, "Der Spielstand hat sich geändert. Bitte neu laden.");
      }
      const from = typeof body.from === "string" ? body.from : "";
      const to = typeof body.to === "string" ? body.to : "";
      if (!SQUARE_PATTERN.test(from) || !SQUARE_PATTERN.test(to)) {
        throw new HttpError(400, "Ungültiges Feld.");
      }
      const promotion = typeof body.promotion === "string" &&
        ["q", "r", "b", "n"].includes(body.promotion)
        ? body.promotion
        : undefined;

      let played;
      try {
        played = chess.move({ from, to, promotion });
      } catch {
        throw new HttpError(400, "Dieser Zug ist nicht erlaubt.");
      }
      if (!played) throw new HttpError(400, "Dieser Zug ist nicht erlaubt.");

      // Uhr des Ziehenden belasten
      let white = clock.white;
      let black = clock.black;
      if (clock.running) {
        if (seat === "w") white = clock.white;
        else black = clock.black;
      }

      const moves = [...game.moves, played.san];
      const ending = endingOf(chess);
      const patch: Record<string, unknown> = {
        moves,
        version: game.version + 1,
        clock_white: white,
        clock_black: black,
        turn_started_at: game.clock_initial > 0 && !ending
          ? new Date(now).toISOString()
          : null,
        draw_offer: null,   // ein Zug lehnt ein offenes Remis-Angebot ab
        updated_at: new Date(now).toISOString(),
        [seenField]: new Date(now).toISOString(),
      };
      if (ending) {
        patch.status = "finished";
        patch.result = ending.result;
        patch.reason = ending.reason;
      }

      const { data: moved, error } = await db
        .from("chess_games")
        .update(patch)
        .eq("id", game.id)
        .eq("version", game.version)   // sperrt gegen gleichzeitige Züge
        .select()
        .single();
      if (error || !moved) {
        throw new HttpError(409, "Der Spielstand hat sich geändert. Bitte neu laden.");
      }
      return json({ state: stateOf(moved as GameRow, seat, chess, now) });
    }

    // ---------- Aufgeben ----------
    if (action === "resign") {
      const { data: ended, error } = await db
        .from("chess_games")
        .update({
          status: "finished",
          result: seat === "w" ? "black" : "white",
          reason: "resign",
          turn_started_at: null,
          draw_offer: null,
          version: game.version + 1,
          updated_at: new Date(now).toISOString(),
          [seenField]: new Date(now).toISOString(),
        })
        .eq("id", game.id)
        .eq("status", "active")
        .select()
        .single();
      if (error || !ended) throw new HttpError(409, "Spiel konnte nicht beendet werden.");
      return json({ state: stateOf(ended as GameRow, seat, chess, now) });
    }

    // ---------- Remis ----------
    if (action === "offer-draw") {
      if (game.draw_offer === seat) {
        throw new HttpError(409, "Du hast schon ein Remis angeboten.");
      }
      const { data: offered } = await db
        .from("chess_games")
        .update({
          draw_offer: seat,
          version: game.version + 1,
          updated_at: new Date(now).toISOString(),
          [seenField]: new Date(now).toISOString(),
        })
        .eq("id", game.id)
        .select()
        .single();
      return json({ state: stateOf((offered as GameRow) ?? game, seat, chess, now) });
    }

    if (action === "accept-draw" || action === "decline-draw") {
      if (!game.draw_offer || game.draw_offer === seat) {
        throw new HttpError(409, "Es liegt kein Remis-Angebot des Gegners vor.");
      }
      const accept = action === "accept-draw";
      const patch: Record<string, unknown> = {
        draw_offer: null,
        version: game.version + 1,
        updated_at: new Date(now).toISOString(),
        [seenField]: new Date(now).toISOString(),
      };
      if (accept) {
        patch.status = "finished";
        patch.result = "draw";
        patch.reason = "agreed";
        patch.turn_started_at = null;
        patch.clock_white = clock.white;
        patch.clock_black = clock.black;
      }
      const { data: answered } = await db
        .from("chess_games")
        .update(patch)
        .eq("id", game.id)
        .eq("status", "active")
        .select()
        .single();
      if (!answered) throw new HttpError(409, "Das Angebot ist nicht mehr gültig.");
      return json({ state: stateOf(answered as GameRow, seat, chess, now) });
    }

    throw new HttpError(400, "Unbekannte Aktion.");
  } catch (error) {
    if (error instanceof HttpError) {
      return json({ error: error.message }, error.status);
    }
    console.error("chess function error:", error);
    return json({ error: "Unerwarteter Fehler. Bitte versuch es noch einmal." }, 500);
  }
}

// PORT wird nur für lokale Tests gesetzt; auf Supabase läuft der Standard-Weg.
const testPort = Deno.env.get("PORT");
if (testPort) {
  Deno.serve({ port: Number(testPort) }, handle);
} else {
  Deno.serve(handle);
}
