import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const WIN_LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6]
];

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" }
  });
}

function randomCode() {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => CODE_CHARS[b % CODE_CHARS.length]).join("");
}

function randomToken() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, "0")).join("");
}

function checkWinner(board) {
  for (const [a, b, c] of WIN_LINES) {
    if (board[a] !== "-" && board[a] === board[b] && board[b] === board[c]) {
      return board[a];
    }
  }
  return board.includes("-") ? null : "draw";
}

function formatState(game, seat) {
  const oppSeen = seat === "X" ? game.o_seen_at : game.x_seen_at;
  const opponentPresent = oppSeen ? Date.now() - new Date(oppSeen).getTime() < 20000 : false;
  return {
    code: game.code,
    seat,
    board: game.board,
    turn: game.turn,
    status: game.status,
    result: game.result,
    version: game.version,
    opponentJoined: Boolean(game.o_seen_at),
    opponentPresent
  };
}

async function handle(req) {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Nur POST erlaubt." }, 405);

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Ungültiges JSON." }, 400);
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
  );

  const action = String(body.action || "");

  if (action === "create") {
    const code = randomCode();
    const token = randomToken();
    const tokenHash = await sha256(token);
    const now = new Date().toISOString();

    const { data: game, error } = await supabase
      .from("ttt_games")
      .insert({ code, x_seen_at: now, updated_at: now })
      .select()
      .single();

    if (error || !game) return json({ error: "Spiel konnte nicht erstellt werden." }, 500);

    await supabase.from("ttt_seats").insert({
      game_id: game.id,
      seat: "X",
      token_hash: tokenHash
    });

    return json({ token, state: formatState(game, "X") });
  }

  const code = String(body.code || "").trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) {
    return json({ error: "Ungültiger Spielcode." }, 400);
  }

  const { data: game } = await supabase
    .from("ttt_games")
    .select("*")
    .eq("code", code)
    .single();

  if (!game) return json({ error: "Spiel nicht gefunden." }, 404);

  if (action === "join") {
    if (game.status !== "waiting") {
      return json({ error: "Das Spiel läuft bereits oder ist beendet." }, 409);
    }
    const token = randomToken();
    const tokenHash = await sha256(token);
    const now = new Date().toISOString();

    const { error: seatErr } = await supabase.from("ttt_seats").insert({
      game_id: game.id,
      seat: "O",
      token_hash: tokenHash
    });
    if (seatErr) return json({ error: "Platz bereits vergeben." }, 409);

    const { data: updated } = await supabase
      .from("ttt_games")
      .update({ status: "active", o_seen_at: now, updated_at: now, version: game.version + 1 })
      .eq("id", game.id)
      .select()
      .single();

    return json({ token, state: formatState(updated, "O") });
  }

  const token = String(body.token || "");
  if (!token) return json({ error: "Sitzung ungültig." }, 401);
  const tokenHash = await sha256(token);

  const { data: seatRow } = await supabase
    .from("ttt_seats")
    .select("seat")
    .eq("game_id", game.id)
    .eq("token_hash", tokenHash)
    .single();

  if (!seatRow) return json({ error: "Kein Zugriff auf dieses Spiel." }, 403);
  const seat = seatRow.seat;
  const seenCol = seat === "X" ? "x_seen_at" : "o_seen_at";
  const now = new Date().toISOString();

  if (action === "state") {
    const { data: updated } = await supabase
      .from("ttt_games")
      .update({ [seenCol]: now })
      .eq("id", game.id)
      .select()
      .single();
    return json({ state: formatState(updated || game, seat) });
  }

  if (action === "move") {
    if (game.status !== "active") return json({ error: "Spiel ist nicht aktiv." }, 409);
    if (game.turn !== seat) return json({ error: "Du bist nicht am Zug." }, 409);
    const index = Number(body.index);
    if (!Number.isInteger(index) || index < 0 || index > 8) {
      return json({ error: "Ungültiges Feld." }, 400);
    }
    if (game.board[index] !== "-") return json({ error: "Feld bereits belegt." }, 409);

    const chars = game.board.split("");
    chars[index] = seat;
    const nextBoard = chars.join("");
    const winner = checkWinner(nextBoard);

    const patch = {
      board: nextBoard,
      turn: seat === "X" ? "O" : "X",
      status: winner ? "finished" : "active",
      result: winner,
      version: game.version + 1,
      [seenCol]: now,
      updated_at: now
    };

    const { data: updated } = await supabase
      .from("ttt_games")
      .update(patch)
      .eq("id", game.id)
      .eq("version", game.version)
      .select()
      .single();

    if (!updated) return json({ error: "Zugkonflikt – bitte erneut versuchen." }, 409);
    return json({ state: formatState(updated, seat) });
  }

  if (action === "leave") {
    if (game.status === "waiting") {
      await supabase.from("ttt_games").delete().eq("id", game.id);
    }
    return json({ left: true });
  }

  return json({ error: "Unbekannte Aktion." }, 400);
}

Deno.serve(handle);
