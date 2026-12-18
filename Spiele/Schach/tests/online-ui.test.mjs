// DOM-Test für den Online-Modus (online.js + app.js).
//
// Ein nachgebauter Server beantwortet fetch-Aufrufe mit demselben Protokoll
// wie die Edge Function "chess". Der Gegenspieler wird direkt auf diesem
// Server gesteuert – so prüfen wir die Oberfläche eines Geräts gegen einen
// echten Gegner, ohne zwei Browser zu brauchen.
//
// Die Edge Function selbst hat eigene Tests:
//   backend/storage/tests/chess-function.test.ts
//
// Einmalig nötig:  npm install jsdom
// Aufruf:          node Spiele/Schach/tests/online-ui.test.mjs

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createRequire } from "node:module";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const require = createRequire(import.meta.url);

let JSDOM;
try {
  ({ JSDOM } = require("jsdom"));
} catch {
  try {
    ({ JSDOM } = require("/tmp/domtest/node_modules/jsdom"));
  } catch {
    console.error("jsdom fehlt. Bitte einmalig: npm install jsdom");
    process.exit(1);
  }
}

const { Chess } = await import(path.join(root, "vendor/chess.js"));

let pass = 0;
let fail = 0;
function check(name, condition, extra = "") {
  if (condition) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name} ${extra}`); }
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// ---------- Nachgebauter Server ----------

const games = new Map();
let codeCounter = 0;
let networkDown = false;
let requestLog = [];

function newCode() {
  // Feste, gültige Codes (Alphabet ohne I/O/0/1)
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  codeCounter++;
  let n = codeCounter;
  let out = "";
  for (let i = 0; i < 6; i++) {
    out = alphabet[n % 32] + out;
    n = Math.floor(n / 32);
  }
  return out;
}

function token() {
  return Array.from({ length: 48 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("");
}

function replay(moves) {
  const chess = new Chess();
  for (const san of moves) {
    try { chess.move(san); } catch { break; }
  }
  return chess;
}

function endingOf(chess) {
  if (chess.isCheckmate()) {
    return { result: chess.turn() === "w" ? "black" : "white", reason: "checkmate" };
  }
  if (chess.isStalemate()) return { result: "draw", reason: "stalemate" };
  if (chess.isInsufficientMaterial()) return { result: "draw", reason: "material" };
  if (chess.isThreefoldRepetition()) return { result: "draw", reason: "repetition" };
  if (chess.isDraw()) return { result: "draw", reason: "fifty" };
  return null;
}

function clockView(game, turn, now) {
  const view = {
    initial: game.clockInitial,
    white: game.clockWhite,
    black: game.clockBlack,
    running: null
  };
  if (game.clockInitial <= 0 || game.status !== "active" || !game.turnStartedAt) return view;
  const elapsed = Math.max(0, now - game.turnStartedAt);
  view.running = turn;
  if (turn === "w") view.white = Math.max(0, game.clockWhite - elapsed);
  else view.black = Math.max(0, game.clockBlack - elapsed);
  return view;
}

function stateOf(game, seat) {
  const now = Date.now();
  const chess = replay(game.moves);
  const clock = clockView(game, chess.turn(), now);
  const seen = seat === "w" ? game.blackSeenAt : game.whiteSeenAt;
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
    drawOffer: game.drawOffer,
    opponentJoined: seat === "w" ? game.blackSeenAt !== null : true,
    opponentPresent: seen !== null && now - seen < 20000,
    serverTime: now
  };
}

function errorReply(status, message) {
  return { status, body: { error: message } };
}

// Beantwortet eine Anfrage exactly wie die echte Function.
function serve(body) {
  const now = Date.now();
  const action = body.action;

  if (action === "create") {
    const clock = Number(body.clock ?? 0);
    if (![0, 300, 600, 900].includes(clock)) return errorReply(400, "Diese Bedenkzeit gibt es nicht.");
    const game = {
      code: newCode(),
      moves: [],
      status: "waiting",
      result: null,
      reason: null,
      clockInitial: clock,
      clockWhite: clock * 1000,
      clockBlack: clock * 1000,
      turnStartedAt: null,
      drawOffer: null,
      version: 0,
      whiteToken: token(),
      blackToken: null,
      whiteSeenAt: now,
      blackSeenAt: null
    };
    games.set(game.code, game);
    return { status: 200, body: { token: game.whiteToken, state: stateOf(game, "w") } };
  }

  if (action === "join") {
    const code = String(body.code ?? "").toUpperCase();
    const game = games.get(code);
    if (!game) return errorReply(404, "Diesen Code gibt es nicht (mehr).");
    if (game.status === "finished") return errorReply(410, "Dieses Spiel ist schon beendet.");
    if (game.blackToken) return errorReply(409, "Dieses Spiel ist schon besetzt.");
    game.blackToken = token();
    game.blackSeenAt = now;
    game.status = "active";
    game.version++;
    if (game.clockInitial > 0) game.turnStartedAt = now;
    return { status: 200, body: { token: game.blackToken, state: stateOf(game, "b") } };
  }

  const game = games.get(String(body.code ?? "").toUpperCase());
  if (!game) return errorReply(404, "Diesen Code gibt es nicht (mehr).");
  const seat = body.token === game.whiteToken ? "w" : body.token === game.blackToken ? "b" : null;
  if (!seat) return errorReply(403, "Diese Sitzung gehört nicht zu diesem Spiel.");

  const chess = replay(game.moves);
  const turn = chess.turn();
  const clock = clockView(game, turn, now);
  if (seat === "w") game.whiteSeenAt = now; else game.blackSeenAt = now;

  if (clock.running && (turn === "w" ? clock.white : clock.black) <= 0) {
    game.status = "finished";
    game.result = turn === "w" ? "black" : "white";
    game.reason = "timeout";
    game.clockWhite = clock.white;
    game.clockBlack = clock.black;
    game.turnStartedAt = null;
    game.version++;
    return { status: 200, body: { state: stateOf(game, seat) } };
  }

  if (action === "state") return { status: 200, body: { state: stateOf(game, seat) } };

  if (action === "leave") {
    if (game.status === "waiting") {
      games.delete(game.code);
      return { status: 200, body: { left: true, deleted: true } };
    }
    return { status: 200, body: { left: true, deleted: false } };
  }

  if (game.status !== "active") {
    return errorReply(409, game.status === "waiting"
      ? "Es ist noch niemand beigetreten."
      : "Dieses Spiel ist schon beendet.");
  }

  if (action === "move") {
    if (seat !== turn) return errorReply(409, "Du bist nicht am Zug.");
    if (body.version !== game.version) {
      return errorReply(409, "Der Spielstand hat sich geändert. Bitte neu laden.");
    }
    let played;
    try {
      played = chess.move({ from: body.from, to: body.to, promotion: body.promotion });
    } catch {
      return errorReply(400, "Dieser Zug ist nicht erlaubt.");
    }
    if (!played) return errorReply(400, "Dieser Zug ist nicht erlaubt.");
    game.moves = [...game.moves, played.san];
    game.clockWhite = clock.white;
    game.clockBlack = clock.black;
    game.version++;
    game.drawOffer = null;
    const ending = endingOf(chess);
    game.turnStartedAt = game.clockInitial > 0 && !ending ? now : null;
    if (ending) {
      game.status = "finished";
      game.result = ending.result;
      game.reason = ending.reason;
    }
    return { status: 200, body: { state: stateOf(game, seat) } };
  }

  if (action === "resign") {
    game.status = "finished";
    game.result = seat === "w" ? "black" : "white";
    game.reason = "resign";
    game.turnStartedAt = null;
    game.drawOffer = null;
    game.version++;
    return { status: 200, body: { state: stateOf(game, seat) } };
  }

  if (action === "offer-draw") {
    if (game.drawOffer === seat) return errorReply(409, "Du hast schon ein Remis angeboten.");
    game.drawOffer = seat;
    game.version++;
    return { status: 200, body: { state: stateOf(game, seat) } };
  }

  if (action === "accept-draw" || action === "decline-draw") {
    if (!game.drawOffer || game.drawOffer === seat) {
      return errorReply(409, "Es liegt kein Remis-Angebot des Gegners vor.");
    }
    game.drawOffer = null;
    game.version++;
    if (action === "accept-draw") {
      game.status = "finished";
      game.result = "draw";
      game.reason = "agreed";
      game.turnStartedAt = null;
    }
    return { status: 200, body: { state: stateOf(game, seat) } };
  }

  return errorReply(400, "Unbekannte Aktion.");
}

// fetch abfangen
globalThis.fetch = async (url, options) => {
  const body = JSON.parse(options.body);
  requestLog.push(body);
  if (networkDown) throw new TypeError("Failed to fetch");
  const reply = serve(body);
  return {
    ok: reply.status >= 200 && reply.status < 300,
    status: reply.status,
    json: async () => reply.body
  };
};

// ---------- Seite aufbauen ----------

const html = readFileSync(path.join(root, "index.html"), "utf8")
  .replace(/<script[\s\S]*?<\/script>/g, "");
// pretendToBeVisual ist wichtig: ohne es meldet jsdom die Seite als
// versteckt, und der Client würde nur alle 12 Sekunden nachfragen.
const dom = new JSDOM(html, {
  url: "http://localhost/Spiele/Schach/",
  pretendToBeVisual: true
});
const { window } = dom;
globalThis.window = window;
globalThis.document = window.document;
globalThis.localStorage = window.localStorage;
globalThis.HTMLElement = window.HTMLElement;
globalThis.CustomEvent = window.CustomEvent;
globalThis.Worker = class { postMessage() {} terminate() {} };

await import(path.join(root, "app.js"));
await sleep(60);

const doc = window.document;
const board = doc.getElementById("board");
const cells = [...board.querySelectorAll(".square")];
const cellAt = square => cells.find(cell => cell.dataset.square === square);
const click = square => cellAt(square).click();
const statusText = () => doc.getElementById("statusText").textContent;
const moveText = () => doc.getElementById("moveList").textContent;
const el = id => doc.getElementById(id);

// Wartet, bis eine Bedingung wahr ist (statt fester Zeiten).
async function until(predicate, timeout = 9000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (predicate()) return true;
    await sleep(40);
  }
  return false;
}

// Der Gegenspieler handelt direkt auf dem Server.
function opponent(action, extra = {}) {
  const game = [...games.values()].find(g => g.blackToken);
  return serve({ action, code: game.code, token: game.blackToken, ...extra });
}
function currentGame() {
  return [...games.values()][games.size - 1];
}

console.log("\n=== 1. Modus-Umschalter ===");
check("Startet gegen den Computer", el("modeBotButton").getAttribute("aria-pressed") === "true");
check("Bot-Karte sichtbar", el("botCard").hidden === false);
check("Online-Karte versteckt", el("onlineCard").hidden === true);
el("modeOnlineButton").click();
await sleep(80);
check("Online-Modus aktiv", el("modeOnlineButton").getAttribute("aria-pressed") === "true");
check("Online-Karte sichtbar", el("onlineCard").hidden === false);
check("Bot-Karte versteckt", el("botCard").hidden === true);
check("Bot-Knöpfe weg", el("hintButton").hidden && el("undoButton").hidden && el("newGameButton").hidden);
check("Code-Eingabe sichtbar", el("onlineStart").hidden === false);
check("Vier Bedenkzeiten", el("onlineClockSelect").options.length === 4);
check("10 Minuten voreingestellt", el("onlineClockSelect").value === "600");

console.log("\n=== 2. Spiel anlegen ===");
el("onlineClockSelect").value = "0";
el("onlineCreateButton").click();
await until(() => el("onlineActive").hidden === false);
const code = el("onlineCodeDisplay").textContent;
check("Code wird angezeigt", /^[A-HJ-NP-Z2-9]{6}$/.test(code), code);
check("Sitzung gespeichert", !!window.localStorage.getItem("fkg-schach-online"));
check("Status: Warten", /Warte auf den zweiten Spieler/.test(statusText()), statusText());
check("Hinweis zum Teilen", /zweiten Gerät/.test(el("onlineShareHint").textContent));
check("Noch niemand da", /Noch niemand/.test(el("onlineConnection").textContent));
check("Ziehen noch nicht möglich", (() => { click("e2"); return !cellAt("e2").classList.contains("selected"); })());
check("Remis-Knopf aus", el("onlineDrawButton").disabled === true);
check("Ohne Uhr: keine Uhren", el("clockSelfRow").hidden === true);

console.log("\n=== 3. Gegner tritt bei ===");
const joinReply = serve({ action: "join", code });
check("Beitreten erfolgreich", joinReply.status === 200);
check("Server: Spiel aktiv", joinReply.body.state.status === "active");
const gotActive = await until(() => /Du bist am Zug/.test(statusText()));
check("Oberfläche erkennt den Beitritt", gotActive, statusText());
check("Gegner als verbunden gemeldet", /Gegner ist verbunden/.test(el("onlineConnection").textContent),
  el("onlineConnection").textContent);
check("Weiß zugewiesen", /Weiß/.test(el("onlineShareHint").textContent), el("onlineShareHint").textContent);
check("Brett nicht gedreht (Weiß)", cells[0].dataset.square === "a8");
check("Eigene Figur jetzt wählbar", (() => { click("e2"); return cellAt("e2").classList.contains("selected"); })());
click("e2");

console.log("\n=== 4. Zug übertragen ===");
click("e2"); click("e4");
check("Zug sofort optimistisch angezeigt", !!cellAt("e4").querySelector(".piece-white"));
check("Zugliste zeigt e4 sofort", moveText().includes("e4"));
// Auf die Bestätigung des Servers warten, nicht nur auf die lokale Anzeige.
await until(() => /Gegner ist am Zug/.test(statusText()));
check("Server hat den Zug", currentGame().moves[0] === "e4", JSON.stringify(currentGame().moves));
check("Danach Gegner am Zug", /Gegner ist am Zug/.test(statusText()), statusText());
check("Während Gegnerzug gesperrt", (() => { click("d2"); return !cellAt("d2").classList.contains("selected"); })());

console.log("\n=== 5. Gegnerzug empfangen ===");
const opponentMove = opponent("move", { from: "e7", to: "e5", version: currentGame().version });
check("Gegner zieht auf dem Server", opponentMove.status === 200, JSON.stringify(opponentMove.body));
const received = await until(() => moveText().includes("e5"));
check("Gegnerzug kommt an", received, moveText());
check("Schwarzer Bauer auf e5", !!cellAt("e5").querySelector(".piece-black"));
check("Wieder selbst am Zug", /Du bist am Zug/.test(statusText()), statusText());
check("Letzter Zug markiert", cellAt("e7").classList.contains("mark") && cellAt("e5").classList.contains("mark"));

console.log("\n=== 6. Remis anbieten und ablehnen ===");
el("onlineDrawButton").click();
await until(() => el("onlineDrawButton").textContent === "Remis angeboten");
check("Eigenes Angebot sichtbar", el("onlineDrawButton").textContent === "Remis angeboten");
check("Knopf gesperrt", el("onlineDrawButton").disabled === true);
check("Server kennt das Angebot", currentGame().drawOffer === "w");
opponent("decline-draw");
const declined = await until(() => el("onlineDrawButton").textContent === "Remis anbieten");
check("Ablehnung kommt an", declined);
check("Spiel läuft weiter", /Du bist am Zug|Gegner ist am Zug/.test(statusText()), statusText());

console.log("\n=== 7. Remis des Gegners annehmen ===");
opponent("offer-draw");
const offerSeen = await until(() => el("drawOfferBar").hidden === false);
check("Angebots-Leiste erscheint", offerSeen);
check("Text nennt Remis", /Remis/.test(el("drawOfferBar").textContent));
el("drawAcceptButton").click();
const drawDone = await until(() => /unentschieden/.test(statusText()));
check("Remis angenommen", drawDone, statusText());
check("Status gelb", el("statusBar").classList.contains("draw"));
check("Spielende-Dialog", el("gameOverOverlay").hidden === false);
check("Titel Unentschieden", el("gameOverTitle").textContent === "Unentschieden");
check("Grund genannt", /Remis vereinbart/.test(el("gameOverText").textContent), el("gameOverText").textContent);
check("Angebots-Leiste weg", el("drawOfferBar").hidden === true);

console.log("\n=== 8. Verlassen und neues Spiel ===");
el("gameOverClose").click();
el("onlineLeaveButton").click();
await until(() => el("onlineStart").hidden === false);
check("Zurück zur Code-Eingabe", el("onlineStart").hidden === false);
check("Sitzung gelöscht", !window.localStorage.getItem("fkg-schach-online"));
check("Brett zurückgesetzt", !!cellAt("e2").querySelector(".piece-white"));

console.log("\n=== 9. Fehler beim Beitreten ===");
el("onlineCodeInput").value = "ABC";
el("onlineJoinButton").click();
await sleep(60);
check("Zu kurzer Code erklärt", /6 Zeichen/.test(el("onlineStartError").textContent),
  el("onlineStartError").textContent);
el("onlineCodeInput").value = "ZZZZZZ";
el("onlineJoinButton").click();
await until(() => !el("onlineStartError").hidden);
check("Unbekannter Code erklärt", /gibt es nicht/.test(el("onlineStartError").textContent),
  el("onlineStartError").textContent);

console.log("\n=== 10. Code-Eingabe wird aufgeräumt ===");
el("onlineCodeInput").value = "ab-2 3x";
el("onlineCodeInput").dispatchEvent(new window.Event("input", { bubbles: true }));
check("Kleinbuchstaben groß", el("onlineCodeInput").value === "AB23X",
  el("onlineCodeInput").value);

console.log("\n=== 11. Mit Uhr spielen ===");
el("onlineStartError").hidden = true;
el("onlineClockSelect").value = "300";
el("onlineCreateButton").click();
await until(() => el("onlineActive").hidden === false);
const clockCode = el("onlineCodeDisplay").textContent;
serve({ action: "join", code: clockCode });
await until(() => /Du bist am Zug/.test(statusText()));
check("Uhren sichtbar", el("clockSelfRow").hidden === false && el("clockOpponentRow").hidden === false);
// Die Uhr läuft schon ab dem Beitritt des Gegners – bis die Oberfläche
// nachfragt, sind ein bis zwei Sekunden vergangen. Das ist korrekt.
check("Startzeit knapp unter 5:00", /^4:5[5-9]$|^5:00$/.test(el("clockSelfTime").textContent),
  el("clockSelfTime").textContent);
check("Eigene Uhr läuft", el("clockSelfRow").classList.contains("running"));
check("Gegneruhr läuft nicht", !el("clockOpponentRow").classList.contains("running"));
check("Beschriftung Du (Weiß)", /Du \(Weiß\)/.test(el("clockSelfLabel").textContent));
await sleep(1300);
check("Uhr zählt herunter", el("clockSelfTime").textContent !== "5:00", el("clockSelfTime").textContent);
click("e2"); click("e4");
await until(() => moveText().includes("e4"));
await sleep(200);
check("Nach Zug läuft die Gegneruhr", el("clockOpponentRow").classList.contains("running"),
  el("clockOpponentRow").className);
check("Eigene Uhr steht", !el("clockSelfRow").classList.contains("running"));

console.log("\n=== 12. Zeit abgelaufen ===");
{
  const game = currentGame();
  game.turnStartedAt = Date.now() - 400000;   // Schwarz hat keine Zeit mehr
  const timedOut = await until(() => /Zeit abgelaufen/.test(statusText()), 12000);
  check("Timeout wird erkannt", timedOut, statusText());
  check("Gewonnen durch Zeit", /du hast gewonnen/.test(statusText()), statusText());
  check("Status grün", el("statusBar").classList.contains("win"));
  check("Gegneruhr auf 0", el("clockOpponentTime").textContent.startsWith("0:00"),
    el("clockOpponentTime").textContent);
}

console.log("\n=== 13. Aufgeben online ===");
el("gameOverClose").click();
el("onlineLeaveButton").click();
await until(() => el("onlineStart").hidden === false);
el("onlineClockSelect").value = "0";
el("onlineCreateButton").click();
await until(() => el("onlineActive").hidden === false);
serve({ action: "join", code: el("onlineCodeDisplay").textContent });
await until(() => /Du bist am Zug/.test(statusText()));
click("e2"); click("e4");
await until(() => moveText().includes("e4"));
el("resignButton").click();
await sleep(50);
check("Rückfrage erscheint", el("resignOverlay").hidden === false);
el("resignConfirm").click();
const resigned = await until(() => /Aufgegeben/.test(statusText()));
check("Aufgeben übertragen", resigned, statusText());
check("Verloren", /Gegner hat gewonnen/.test(statusText()), statusText());
check("Server: Ergebnis schwarz", currentGame().result === "black");

console.log("\n=== 14. Verbindungsabbruch ===");
el("gameOverClose").click();
el("onlineLeaveButton").click();
await until(() => el("onlineStart").hidden === false);
el("onlineCreateButton").click();
await until(() => el("onlineActive").hidden === false);
serve({ action: "join", code: el("onlineCodeDisplay").textContent });
await until(() => /Du bist am Zug/.test(statusText()));
// Ein Zug, damit beim Fortsetzen geprüft werden kann, ob die Partie erhalten bleibt.
click("e2"); click("e4");
await until(() => /Gegner ist am Zug/.test(statusText()));
networkDown = true;
const offlineShown = await until(() => /Keine Verbindung/.test(el("onlineConnection").textContent), 12000);
check("Abbruch wird angezeigt", offlineShown, el("onlineConnection").textContent);
check("Seite bleibt bedienbar", el("onlineLeaveButton").disabled === false);
networkDown = false;
const backOnline = await until(() => /Gegner ist verbunden/.test(el("onlineConnection").textContent), 14000);
check("Verbindung erholt sich", backOnline, el("onlineConnection").textContent);

console.log("\n=== 15. Spiel fortsetzen nach Neuladen ===");
{
  const savedSession = window.localStorage.getItem("fkg-schach-online");
  check("Sitzung vorhanden", !!savedSession);
  const dom2 = new JSDOM(html, {
    url: "http://localhost/Spiele/Schach/",
    pretendToBeVisual: true
  });
  const saved = {
    window: globalThis.window, document: globalThis.document,
    localStorage: globalThis.localStorage
  };
  globalThis.window = dom2.window;
  globalThis.document = dom2.window.document;
  globalThis.localStorage = dom2.window.localStorage;
  dom2.window.localStorage.setItem("fkg-schach-online", savedSession);
  await import(path.join(root, "app.js") + "?resume=1");
  const d2 = dom2.window.document;
  const resumed = await until(() => d2.getElementById("onlineActive").hidden === false, 9000);
  check("Spiel wird fortgesetzt", resumed);
  check("Online-Modus automatisch", d2.getElementById("modeOnlineButton").getAttribute("aria-pressed") === "true");
  check("Code wieder da", /^[A-HJ-NP-Z2-9]{6}$/.test(d2.getElementById("onlineCodeDisplay").textContent));
  check("Zugliste wieder da", d2.getElementById("moveList").textContent.includes("e4"),
    d2.getElementById("moveList").textContent);
  globalThis.window = saved.window;
  globalThis.document = saved.document;
  globalThis.localStorage = saved.localStorage;
  dom2.window.close();
}

console.log("\n=== 16. Zurück zum Computer ===");
el("modeBotButton").click();
await sleep(120);
check("Bot-Modus aktiv", el("modeBotButton").getAttribute("aria-pressed") === "true");
check("Bot-Karte wieder da", el("botCard").hidden === false);
check("Online-Karte weg", el("onlineCard").hidden === true);
check("Uhren weg", el("clockSelfRow").hidden === true);
check("Bot-Knöpfe wieder da", !el("hintButton").hidden && !el("newGameButton").hidden);
check("Brett spielbereit", /Du bist am Zug/.test(statusText()), statusText());
check("Zug gegen Bot möglich", (() => {
  click("e2");
  return cellAt("e2").classList.contains("selected");
})());

console.log("\n=== 17. Kein Freitext wird gesendet ===");
{
  const strings = requestLog.flatMap(entry =>
    Object.entries(entry).filter(([, value]) => typeof value === "string").map(([key]) => key)
  );
  const allowed = new Set(["action", "code", "token", "from", "to", "promotion", "side"]);
  const unexpected = [...new Set(strings)].filter(key => !allowed.has(key));
  check("Nur Protokollfelder", unexpected.length === 0, unexpected.join(", "));
  const freeText = requestLog.some(entry =>
    Object.values(entry).some(value => typeof value === "string" && value.length > 48)
  );
  check("Keine langen Freitexte", !freeText);
}

console.log(`\n===== ERGEBNIS: ${pass} PASS / ${fail} FAIL =====`);
process.exit(fail === 0 ? 0 : 1);
