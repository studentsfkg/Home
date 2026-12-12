// Lokaler Integrationstest für die Edge Function "chess" (Online-Schach).
// Startet einen Mock-PostgREST-Server und die Function als echten HTTP-Server
// (Unterprozess). Kein Netz nötig.
//
// Aufruf:
//   deno run -A --no-check \
//     backend/storage/tests/chess-function.test.ts

const ROOT = new URL("../../../", import.meta.url).pathname;
const FN = ROOT + "supabase/functions/chess/index.ts";

let passes = 0;
let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) {
    passes++;
    console.log("PASS: " + name);
  } else {
    failures++;
    console.log("FAIL: " + name + (detail ? " — " + detail : ""));
  }
}

// ---------- Mock-Datenbank ----------

type Row = Record<string, unknown>;
const games = new Map<string, Row>();
const seats: Row[] = [];
let uuidCounter = 0;

function nowIso() {
  return new Date().toISOString();
}

function newGameRow(input: Row): Row {
  return {
    id: "game-" + (++uuidCounter),
    code: input.code,
    moves: [],
    status: "waiting",
    result: null,
    reason: null,
    clock_initial: 0,
    clock_white: 0,
    clock_black: 0,
    turn_started_at: null,
    draw_offer: null,
    version: 0,
    white_seen_at: null,
    black_seen_at: null,
    created_at: nowIso(),
    updated_at: nowIso(),
    ...input,
  };
}

// Filter im PostgREST-Stil: "eq.wert", "gte.wert"
function matches(row: Row, params: URLSearchParams): boolean {
  for (const [key, raw] of params.entries()) {
    if (["select", "order", "limit", "offset"].includes(key)) continue;
    const dot = raw.indexOf(".");
    if (dot < 0) continue;
    const op = raw.slice(0, dot);
    const value = raw.slice(dot + 1);
    const cell = row[key];
    if (op === "eq") {
      if (String(cell) !== value) return false;
    } else if (op === "gte") {
      if (!(String(cell) >= value)) return false;
    } else if (op === "lte") {
      if (!(String(cell) <= value)) return false;
    } else {
      return false;
    }
  }
  return true;
}

function tableOf(path: string): "chess_games" | "chess_seats" | null {
  if (path === "/rest/v1/chess_games") return "chess_games";
  if (path === "/rest/v1/chess_seats") return "chess_seats";
  return null;
}

function rowsOf(table: string): Row[] {
  return table === "chess_games" ? [...games.values()] : seats;
}

function wantsSingle(req: Request): boolean {
  return (req.headers.get("accept") ?? "").includes("pgrst.object");
}

function respond(rows: Row[], req: Request, status = 200): Response {
  const single = wantsSingle(req);
  if (single && rows.length !== 1) {
    return new Response(
      JSON.stringify({
        code: "PGRST116",
        message: "JSON object requested, multiple (or no) rows returned",
      }),
      { status: 406, headers: { "Content-Type": "application/json" } },
    );
  }
  const body = single ? rows[0] : rows;
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const sbServer = Deno.serve({ port: 0, hostname: "127.0.0.1" }, async (req) => {
  const url = new URL(req.url);
  const table = tableOf(url.pathname);
  if (!table) return new Response("not found", { status: 404 });
  const params = url.searchParams;

  // Zähl-Abfrage (head: true)
  if (req.method === "HEAD") {
    const count = rowsOf(table).filter((row) => matches(row, params)).length;
    return new Response(null, {
      status: 200,
      headers: { "content-range": `0-0/${count}` },
    });
  }

  if (req.method === "GET") {
    return respond(rowsOf(table).filter((row) => matches(row, params)), req);
  }

  if (req.method === "POST") {
    const payload = await req.json();
    const inputs: Row[] = Array.isArray(payload) ? payload : [payload];
    const created: Row[] = [];
    for (const input of inputs) {
      if (table === "chess_games") {
        const clash = [...games.values()].some((g) => g.code === input.code);
        if (clash) {
          return new Response(
            JSON.stringify({ code: "23505", message: "duplicate key value" }),
            { status: 409, headers: { "Content-Type": "application/json" } },
          );
        }
        const row = newGameRow(input);
        games.set(row.id as string, row);
        created.push(row);
      } else {
        const clash = seats.some((s) =>
          s.game_id === input.game_id && s.seat === input.seat
        );
        if (clash) {
          return new Response(
            JSON.stringify({ code: "23505", message: "duplicate key value" }),
            { status: 409, headers: { "Content-Type": "application/json" } },
          );
        }
        const row = { created_at: nowIso(), ...input };
        seats.push(row);
        created.push(row);
      }
    }
    const prefer = req.headers.get("prefer") ?? "";
    if (!prefer.includes("return=representation")) {
      return new Response(null, { status: 201 });
    }
    return respond(created, req, 201);
  }

  if (req.method === "PATCH") {
    const patch = await req.json();
    const hit = rowsOf(table).filter((row) => matches(row, params));
    for (const row of hit) Object.assign(row, patch);
    const prefer = req.headers.get("prefer") ?? "";
    if (!prefer.includes("return=representation")) {
      return new Response(null, { status: 204 });
    }
    return respond(hit, req);
  }

  if (req.method === "DELETE") {
    const hit = rowsOf(table).filter((row) => matches(row, params));
    for (const row of hit) {
      if (table === "chess_games") {
        games.delete(row.id as string);
        for (let i = seats.length - 1; i >= 0; i--) {
          if (seats[i].game_id === row.id) seats.splice(i, 1);
        }
      } else {
        const index = seats.indexOf(row);
        if (index >= 0) seats.splice(index, 1);
      }
    }
    return respond(hit, req);
  }

  return new Response("method not allowed", { status: 405 });
});

const SB_BASE = `http://127.0.0.1:${sbServer.addr.port}`;

// ---------- Function als Unterprozess ----------

const FN_PORT = 18460;
const child = new Deno.Command(Deno.execPath(), {
  args: ["run", "-A", "--no-check", FN],
  env: {
    PORT: String(FN_PORT),
    SUPABASE_URL: SB_BASE,
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
  },
  stdout: "piped",
  stderr: "piped",
}).spawn();

const BASE = `http://127.0.0.1:${FN_PORT}`;
let started = false;
for (let i = 0; i < 200; i++) {
  try {
    await fetch(BASE + "/", { method: "OPTIONS" });
    started = true;
    break;
  } catch {
    await new Promise((r) => setTimeout(r, 100));
  }
}
if (!started) {
  console.error("Function ist nicht gestartet.");
  const err = await child.stderr.getReader().read();
  console.error(new TextDecoder().decode(err.value));
  child.kill();
  await sbServer.shutdown();
  Deno.exit(1);
}

type Reply = { status: number; body: Record<string, unknown> };
async function call(payload: Record<string, unknown>): Promise<Reply> {
  const res = await fetch(BASE + "/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  let body: Record<string, unknown> = {};
  try {
    body = await res.json();
  } catch { /* leere Antwort */ }
  return { status: res.status, body };
}
// deno-lint-ignore no-explicit-any
const st = (r: Reply): any => r.body.state;

// ---------- Tests ----------

console.log("\n=== 1. Spiel anlegen ===");
const created = await call({ action: "create", clock: 0 });
check("create liefert 200", created.status === 200, JSON.stringify(created.body));
const code = st(created)?.code as string;
const whiteToken = created.body.token as string;
check("Code hat 6 Zeichen", /^[A-HJ-NP-Z2-9]{6}$/.test(code), code);
check("Code ohne I/O/0/1", !/[IO01]/.test(code), code);
check("Token hat 48 Hex-Zeichen", /^[0-9a-f]{48}$/.test(whiteToken));
check("Sitz ist Weiß", st(created)?.seat === "w");
check("Status waiting", st(created)?.status === "waiting");
check("Ohne Uhr: initial 0", st(created)?.clock?.initial === 0);
check("Ohne Uhr: läuft nicht", st(created)?.clock?.running === null);
check("Noch keine Züge", Array.isArray(st(created)?.moves) && st(created).moves.length === 0);
check("Weiß am Zug", st(created)?.turn === "w");

const badClock = await call({ action: "create", clock: 42 });
check("Ungültige Bedenkzeit abgelehnt", badClock.status === 400);

const withClock = await call({ action: "create", clock: 600 });
check("Mit Uhr angelegt", withClock.status === 200);
check("10 Minuten = 600 s", st(withClock)?.clock?.initial === 600);
check("Startzeit 600000 ms", st(withClock)?.clock?.white === 600000);

console.log("\n=== 2. Beitreten ===");
const badJoin = await call({ action: "join", code: "ZZZZZZ" });
check("Unbekannter Code -> 404", badJoin.status === 404, JSON.stringify(badJoin.body));
const shortJoin = await call({ action: "join", code: "ABC" });
check("Zu kurzer Code -> 400", shortJoin.status === 400);

const joined = await call({ action: "join", code: code.toLowerCase() });
check("Kleingeschriebener Code funktioniert", joined.status === 200, JSON.stringify(joined.body));
const blackToken = joined.body.token as string;
check("Sitz ist Schwarz", st(joined)?.seat === "b");
check("Status jetzt active", st(joined)?.status === "active");
check("Token unterscheiden sich", blackToken !== whiteToken);
check("Gegner als da gemeldet", st(joined)?.opponentPresent === true);

const second = await call({ action: "join", code });
check("Zweiter Beitritt -> 409", second.status === 409, JSON.stringify(second.body));

console.log("\n=== 3. Sitzungsschutz ===");
const noToken = await call({ action: "state", code });
check("Ohne Token -> 401", noToken.status === 401);
const wrongToken = await call({ action: "state", code, token: "f".repeat(48) });
check("Falsches Token -> 403", wrongToken.status === 403);
const malformed = await call({ action: "state", code, token: "nicht-hex" });
check("Kaputtes Token -> 401", malformed.status === 401);
const goodState = await call({ action: "state", code, token: whiteToken });
check("Richtiges Token -> 200", goodState.status === 200);
check("State liefert Zugliste", Array.isArray(st(goodState)?.moves));

console.log("\n=== 4. Züge und Regelprüfung ===");
const wrongSide = await call({
  action: "move", code, token: blackToken, from: "e7", to: "e5", version: st(joined).version,
});
check("Schwarz darf nicht zuerst ziehen", wrongSide.status === 409, JSON.stringify(wrongSide.body));

const illegal = await call({
  action: "move", code, token: whiteToken, from: "e2", to: "e5", version: st(joined).version,
});
check("Illegaler Zug abgelehnt", illegal.status === 400, JSON.stringify(illegal.body));

const badSquare = await call({
  action: "move", code, token: whiteToken, from: "z9", to: "e4", version: st(joined).version,
});
check("Ungültiges Feld abgelehnt", badSquare.status === 400);

let version = st(joined).version as number;
const e4 = await call({ action: "move", code, token: whiteToken, from: "e2", to: "e4", version });
check("e2-e4 erlaubt", e4.status === 200, JSON.stringify(e4.body));
check("Zug als SAN gespeichert", st(e4)?.moves?.[0] === "e4");
check("Danach Schwarz am Zug", st(e4)?.turn === "b");
version = st(e4).version as number;

const stale = await call({ action: "move", code, token: blackToken, from: "e7", to: "e5", version: version - 1 });
check("Alte Version -> 409", stale.status === 409, JSON.stringify(stale.body));

const doubleMove = await call({ action: "move", code, token: whiteToken, from: "d2", to: "d4", version });
check("Weiß darf nicht zweimal ziehen", doubleMove.status === 409);

const e5 = await call({ action: "move", code, token: blackToken, from: "e7", to: "e5", version });
check("e7-e5 erlaubt", e5.status === 200);
version = st(e5).version as number;

console.log("\n=== 5. Gleichzeitige Züge ===");
const race = await Promise.all([
  call({ action: "move", code, token: whiteToken, from: "g1", to: "f3", version }),
  call({ action: "move", code, token: whiteToken, from: "b1", to: "c3", version }),
]);
const raceOk = race.filter((r) => r.status === 200).length;
check("Genau ein Zug gewinnt", raceOk === 1, `${raceOk} erfolgreich`);
const winner = race.find((r) => r.status === 200)!;
version = st(winner).version as number;
check("Zugliste hat genau einen neuen Zug", st(winner).moves.length === 3, JSON.stringify(st(winner).moves));

console.log("\n=== 6. Matt (Narrenmatt) ===");
const mate = await call({ action: "create", clock: 0 });
const mCode = st(mate).code as string;
const mWhite = mate.body.token as string;
const mJoin = await call({ action: "join", code: mCode });
const mBlack = mJoin.body.token as string;
let mVersion = st(mJoin).version as number;
const line: Array<[string, string, string]> = [
  [mWhite, "f2", "f3"],
  [mBlack, "e7", "e5"],
  [mWhite, "g2", "g4"],
  [mBlack, "d8", "h4"],
];
let last: Reply | null = null;
for (const [token, from, to] of line) {
  last = await call({ action: "move", code: mCode, token, from, to, version: mVersion });
  if (last.status !== 200) break;
  mVersion = st(last).version as number;
}
check("Mattpartie lief durch", last?.status === 200, JSON.stringify(last?.body));
check("Matt erkannt", st(last)?.status === "finished");
check("Schwarz gewinnt", st(last)?.result === "black");
check("Grund checkmate", st(last)?.reason === "checkmate");
check("Matt als Dh4# notiert", st(last)?.moves?.[3] === "Qh4#", JSON.stringify(st(last)?.moves));
const afterEnd = await call({ action: "move", code: mCode, token: mWhite, from: "a2", to: "a3", version: mVersion });
check("Nach Matt kein Zug mehr", afterEnd.status === 409);

console.log("\n=== 7. Remis anbieten ===");
const drawGame = await call({ action: "create", clock: 0 });
const dCode = st(drawGame).code as string;
const dWhite = drawGame.body.token as string;
const dJoin = await call({ action: "join", code: dCode });
const dBlack = dJoin.body.token as string;

const ownAccept = await call({ action: "accept-draw", code: dCode, token: dWhite });
check("Ohne Angebot nicht annehmbar", ownAccept.status === 409);

const offer = await call({ action: "offer-draw", code: dCode, token: dWhite });
check("Weiß bietet Remis", offer.status === 200);
check("Angebot gespeichert", st(offer)?.drawOffer === "w");
const twice = await call({ action: "offer-draw", code: dCode, token: dWhite });
check("Doppelt anbieten -> 409", twice.status === 409);
const selfAccept = await call({ action: "accept-draw", code: dCode, token: dWhite });
check("Eigenes Angebot nicht annehmbar", selfAccept.status === 409);
const decline = await call({ action: "decline-draw", code: dCode, token: dBlack });
check("Gegner lehnt ab", decline.status === 200);
check("Angebot weg", st(decline)?.drawOffer === null);
check("Spiel läuft weiter", st(decline)?.status === "active");

await call({ action: "offer-draw", code: dCode, token: dBlack });
const accept = await call({ action: "accept-draw", code: dCode, token: dWhite });
check("Remis angenommen", accept.status === 200);
check("Ergebnis draw", st(accept)?.result === "draw");
check("Grund agreed", st(accept)?.reason === "agreed");
check("Spiel beendet", st(accept)?.status === "finished");

console.log("\n=== 8. Zug lehnt Remis-Angebot ab ===");
const g2 = await call({ action: "create", clock: 0 });
const c2 = st(g2).code as string;
const w2 = g2.body.token as string;
const j2 = await call({ action: "join", code: c2 });
const b2 = j2.body.token as string;
await call({ action: "offer-draw", code: c2, token: b2 });
const movedOverOffer = await call({
  action: "move", code: c2, token: w2, from: "e2", to: "e4", version: st(j2).version + 1,
});
check("Zug trotz Angebot möglich", movedOverOffer.status === 200, JSON.stringify(movedOverOffer.body));
check("Angebot durch Zug erloschen", st(movedOverOffer)?.drawOffer === null);

console.log("\n=== 9. Aufgeben ===");
const resign = await call({ action: "resign", code: c2, token: b2 });
check("Aufgeben möglich", resign.status === 200);
check("Weiß gewinnt durch Aufgabe", st(resign)?.result === "white");
check("Grund resign", st(resign)?.reason === "resign");
check("Beendet", st(resign)?.status === "finished");
const joinFinished = await call({ action: "join", code: mCode });
check("Beendetes Spiel nicht betretbar", joinFinished.status === 410);

console.log("\n=== 10. Uhren ===");
const clockGame = await call({ action: "create", clock: 300 });
const kCode = st(clockGame).code as string;
const kWhite = clockGame.body.token as string;
const kJoin = await call({ action: "join", code: kCode });
const kBlack = kJoin.body.token as string;
check("Uhr läuft ab Beitritt", st(kJoin)?.clock?.running === "w");
check("Beide haben 300000 ms", st(kJoin)?.clock?.white === 300000 && st(kJoin)?.clock?.black === 300000);

await new Promise((r) => setTimeout(r, 1100));
const kMove = await call({
  action: "move", code: kCode, token: kWhite, from: "e2", to: "e4", version: st(kJoin).version,
});
check("Zug mit Uhr möglich", kMove.status === 200, JSON.stringify(kMove.body));
const whiteLeft = st(kMove)?.clock?.white as number;
check("Weiß hat Zeit verbraucht", whiteLeft < 300000 && whiteLeft > 297000, String(whiteLeft));
check("Schwarz unverändert", st(kMove)?.clock?.black === 300000);
check("Jetzt läuft die Uhr von Schwarz", st(kMove)?.clock?.running === "b");

// Zeit von Schwarz künstlich ablaufen lassen
const kRow = [...games.values()].find((g) => g.code === kCode)!;
kRow.turn_started_at = new Date(Date.now() - 400_000).toISOString();
const timeout = await call({ action: "state", code: kCode, token: kWhite });
check("Timeout wird beim Nachsehen erkannt", st(timeout)?.status === "finished", JSON.stringify(st(timeout)));
check("Weiß gewinnt durch Zeit", st(timeout)?.result === "white");
check("Grund timeout", st(timeout)?.reason === "timeout");
check("Uhr auf 0", st(timeout)?.clock?.black === 0);

console.log("\n=== 11. Sonderzüge über die API ===");
// Rochade: 1.e4 e5 2.Sf3 Sc6 3.Lc4 Lc5 4.0-0
const cast = await call({ action: "create", clock: 0 });
const caCode = st(cast).code as string;
const caW = cast.body.token as string;
const caJ = await call({ action: "join", code: caCode });
const caB = caJ.body.token as string;
let caV = st(caJ).version as number;
const castLine: Array<[string, string, string]> = [
  [caW, "e2", "e4"], [caB, "e7", "e5"],
  [caW, "g1", "f3"], [caB, "b8", "c6"],
  [caW, "f1", "c4"], [caB, "f8", "c5"],
  [caW, "e1", "g1"],
];
let caLast: Reply | null = null;
for (const [token, from, to] of castLine) {
  caLast = await call({ action: "move", code: caCode, token, from, to, version: caV });
  if (caLast.status !== 200) break;
  caV = st(caLast).version as number;
}
check("Rochade über die API erlaubt", caLast?.status === 200, JSON.stringify(caLast?.body));
check("Rochade als O-O notiert", st(caLast)?.moves?.[6] === "O-O", JSON.stringify(st(caLast)?.moves));

// Umwandlung: h4 g5, hxg5 h6, gxh6 a6, h7 a5, hxg8=D
const promo = await call({ action: "create", clock: 0 });
const prCode = st(promo).code as string;
const prW = promo.body.token as string;
const prJ = await call({ action: "join", code: prCode });
const prB = prJ.body.token as string;
let prV = st(prJ).version as number;
const promoLine: Array<[string, string, string, string?]> = [
  [prW, "h2", "h4"], [prB, "g7", "g5"],
  [prW, "h4", "g5"], [prB, "h7", "h6"],
  [prW, "g5", "h6"], [prB, "a7", "a6"],
  [prW, "h6", "h7"], [prB, "a6", "a5"],
  [prW, "h7", "g8", "q"],
];
let prLast: Reply | null = null;
for (const [token, from, to, promotion] of promoLine) {
  prLast = await call({
    action: "move", code: prCode, token, from, to, promotion, version: prV,
  });
  if (prLast.status !== 200) break;
  prV = st(prLast).version as number;
}
check("Umwandlung erlaubt", prLast?.status === 200, JSON.stringify(prLast?.body));
check("Umwandlung als =Q notiert", st(prLast)?.moves?.[8] === "hxg8=Q", JSON.stringify(st(prLast)?.moves));

// En passant: e4 a6, e5 d5, exd6
const ep = await call({ action: "create", clock: 0 });
const epCode = st(ep).code as string;
const epW = ep.body.token as string;
const epJ = await call({ action: "join", code: epCode });
const epB = epJ.body.token as string;
let epV = st(epJ).version as number;
const epLine: Array<[string, string, string]> = [
  [epW, "e2", "e4"], [epB, "a7", "a6"],
  [epW, "e4", "e5"], [epB, "d7", "d5"],
  [epW, "e5", "d6"],
];
let epLast: Reply | null = null;
for (const [token, from, to] of epLine) {
  epLast = await call({ action: "move", code: epCode, token, from, to, version: epV });
  if (epLast.status !== 200) break;
  epV = st(epLast).version as number;
}
check("En passant erlaubt", epLast?.status === 200, JSON.stringify(epLast?.body));
check("En passant als exd6 notiert", st(epLast)?.moves?.[4] === "exd6");

console.log("\n=== 12. Verlassen ===");
const lonely = await call({ action: "create", clock: 0 });
const lCode = st(lonely).code as string;
const lToken = lonely.body.token as string;
const left = await call({ action: "leave", code: lCode, token: lToken });
check("Offenes Spiel verlassen", left.status === 200);
check("Offenes Spiel gelöscht", left.body.deleted === true);
check("Code wieder frei", ![...games.values()].some((g) => g.code === lCode));
const goneState = await call({ action: "state", code: lCode, token: lToken });
check("Gelöschtes Spiel nicht abrufbar", goneState.status === 404);

const activeLeave = await call({ action: "leave", code: caCode, token: caW });
check("Laufendes Spiel verlassen", activeLeave.status === 200);
check("Laufendes Spiel bleibt", activeLeave.body.deleted === false);
const backAgain = await call({ action: "state", code: caCode, token: caW });
check("Wiederverbinden möglich", backAgain.status === 200);
check("Züge noch da", st(backAgain)?.moves?.length === 7);

console.log("\n=== 13. Aufräumen und Sonstiges ===");
const unknownAction = await call({ action: "quatsch", code, token: whiteToken });
check("Unbekannte Aktion -> 400", unknownAction.status === 400);
const wrongMethod = await fetch(BASE + "/", { method: "GET" });
check("GET -> 405", wrongMethod.status === 405);
const options = await fetch(BASE + "/", { method: "OPTIONS" });
check("CORS-Vorabanfrage ok", options.status === 200);
check("CORS-Header gesetzt", options.headers.get("access-control-allow-origin") === "*");
await options.text();

// Sitz-Hashes: im Klartext darf kein Token in der DB stehen
check("Nur Hashes gespeichert", seats.every((s) => /^[0-9a-f]{64}$/.test(String(s.token_hash))));
check("Kein Klartext-Token in der DB", !seats.some((s) => String(s.token_hash) === whiteToken));

console.log(`\n===== ERGEBNIS: ${passes} PASS / ${failures} FAIL =====`);

child.kill();
await child.status;
await sbServer.shutdown();
Deno.exit(failures === 0 ? 0 : 1);
