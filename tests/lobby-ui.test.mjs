// jsdom-Test der „Gegner suchen"-Funktion in allen drei Spielen:
// TicTacToe, Schiffe versenken und Schach.
//
// jsdom lädt keine ES-Module aus <script type="module">, deshalb werden die
// Seiten ohne Skripte aufgebaut und die app.js-Dateien direkt importiert.
// window.FkgLobby und fetch werden gemockt – geprüft wird der komplette
// Ablauf: Klick auf „Gegner suchen", Suchstatus, Abbrechen und die Übergabe
// des gefundenen Spiels an den jeweiligen Spiel-Client.
//
// Einmalig nötig:  npm install jsdom
// Aufruf:          node tests/lobby-ui.test.mjs

import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { createRequire } from "node:module";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const require = createRequire(import.meta.url);

let JSDOM;
try {
  ({ JSDOM } = require("jsdom"));
} catch {
  console.error("jsdom fehlt. Bitte einmalig: npm install jsdom");
  process.exit(1);
}

let pass = 0;
let fail = 0;
function check(name, condition, extra = "") {
  if (condition) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name} ${extra}`); }
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function buildDom(relativeHtml, url) {
  const html = readFileSync(path.join(root, relativeHtml), "utf8")
    .replace(/<script[\s\S]*?<\/script>/g, "");
  const dom = new JSDOM(html, { url });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  Object.defineProperty(globalThis, "localStorage", { value: dom.window.localStorage, configurable: true });
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.confirm = () => true;
  globalThis.CustomEvent = dom.window.CustomEvent;
  globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
  return dom;
}

function lobbyMock(dom) {
  const calls = [];
  dom.window.FkgLobby = {
    search(game, options) {
      const call = { game, options, cancelled: false };
      calls.push(call);
      return {
        cancel() {
          call.cancelled = true;
          options.onUpdate?.({ phase: "cancelled" });
        }
      };
    }
  };
  return {
    calls,
    emit(index, update) { calls[index].options.onUpdate(update); }
  };
}

function fetchMock(dom, routes) {
  const log = [];
  globalThis.fetch = async (url, opts) => {
    const body = opts?.body ? JSON.parse(opts.body) : null;
    log.push({ url: String(url), body });
    for (const route of routes) {
      if (String(url).includes(route.match)) {
        const payload = typeof route.respond === "function" ? route.respond(body) : route.respond;
        return { ok: true, status: 200, json: async () => payload };
      }
    }
    return { ok: true, status: 200, json: async () => ({}) };
  };
  return log;
}

const TOKEN = "ab".repeat(24); // 48 hex

/* =========================== 1. TicTacToe =========================== */
console.log("=== TicTacToe: Gegner suchen ===");
{
  const dom = buildDom("Spiele/TicTacToe/index.html", "http://localhost/Spiele/TicTacToe/");
  const lobby = lobbyMock(dom);
  const fetchLog = fetchMock(dom, [
    {
      match: "ttt_v3",
      respond: body => {
        if (body.action === "state") {
          return { state: { code: "TTT001", seat: "X", board: "---------", turn: "X", status: "active", result: null, version: 1, opponentJoined: true, opponentPresent: true } };
        }
        if (body.action === "move") {
          return { state: { code: "TTT001", seat: "X", board: "----X----", turn: "O", status: "active", result: null, version: 2, opponentJoined: true, opponentPresent: true } };
        }
        return { ok: true };
      }
    }
  ]);
  await import(pathToFileURL(path.join(root, "Spiele/TicTacToe/app.js")).href);
  await sleep(50);

  const doc = dom.window.document;
  doc.getElementById("modeOnlineBtn").click();
  check("Online-Modus zeigt die Online-Karte", !doc.getElementById("onlineCard").hidden);
  check("Gegner-suchen-Button ist sichtbar", Boolean(doc.getElementById("searchBtn")));

  // --- Suche starten ---
  doc.getElementById("searchBtn").click();
  check("Suche meldet sich bei der Lobby an", lobby.calls.length === 1 && lobby.calls[0].game === "tictactoe");
  check("Suchstatus erscheint", !doc.getElementById("searchStatus").hidden && doc.getElementById("searchStatus").textContent.includes("Suche"));
  check("Button wird zu „Suche abbrechen“", doc.getElementById("searchBtn").textContent === "Suche abbrechen");

  // --- Abbrechen ---
  doc.getElementById("searchBtn").click();
  check("Abbrechen ruft cancel auf", lobby.calls[0].cancelled === true);
  check("Button kehrt zurück", doc.getElementById("searchBtn").textContent === "Gegner suchen");
  check("Suchstatus verschwindet", doc.getElementById("searchStatus").hidden);

  // --- Erneut suchen, diesmal wird gefunden ---
  doc.getElementById("searchBtn").click();
  check("Zweite Suche startet", lobby.calls.length === 2);
  lobby.emit(1, { phase: "matched", game: "tictactoe", code: "TTT001", seat: "X", token: TOKEN });
  await sleep(80);

  const stateCall = fetchLog.find(f => f.url.includes("ttt_v3") && f.body?.action === "state");
  check("Spielstand wird mit Lobby-Token geladen", Boolean(stateCall) && stateCall.body.token === TOKEN && stateCall.body.code === "TTT001");
  check("Sitzung ist gespeichert", dom.window.localStorage.getItem("fkg-ttt-online")?.includes("TTT001"));
  check("Spielfeld ist aktiv", !doc.getElementById("onlineActive").hidden);
  check("Code wird angezeigt", doc.getElementById("codeDisplay").textContent === "TTT001");
  check("Statuszeile zeigt den Zug", doc.getElementById("statusBar").textContent.includes("am Zug"));

  // --- Ein Zug im Spiel ---
  const cells = [...doc.getElementById("board").querySelectorAll("button")];
  cells[4].click();
  await sleep(80);
  const moveCall = fetchLog.find(f => f.body?.action === "move");
  check("Klick setzt einen Zug ab (Feld 5)", Boolean(moveCall) && moveCall.body.index === 4 && moveCall.body.token === TOKEN);

  doc.getElementById("leaveBtn").click(); // stoppt auch das Polling
  await sleep(20);
}

/* ======================= 2. Schiffe versenken ======================= */
console.log("=== Schiffe versenken: Gegner suchen ===");
{
  const dom = buildDom("Spiele/SchiffeVersenken/index.html", "http://localhost/Spiele/SchiffeVersenken/");
  const lobby = lobbyMock(dom);
  const fetchLog = fetchMock(dom, [
    {
      match: "schiffe_v1",
      respond: body => {
        if (body.action === "state") {
          return {
            state: {
              code: "SHP001", seat: "a", status: "placing", turn: null, version: 0,
              myShips: [], placed: false, shots: [], winner: null, reason: null
            }
          };
        }
        return { ok: true };
      }
    }
  ]);
  await import(pathToFileURL(path.join(root, "Spiele/SchiffeVersenken/app.js")).href);
  await sleep(50);

  const doc = dom.window.document;
  check("Start zeigt das Menü", !doc.getElementById("screen-menu").hidden);

  // --- Suche starten (direkt aus dem Menü) ---
  doc.getElementById("btn-online-search").click();
  check("Suche meldet sich bei der Lobby an", lobby.calls.length === 1 && lobby.calls[0].game === "schiffe");
  check("Suchstatus erscheint", !doc.getElementById("online-search-status").hidden);
  check("Button wird zu „Suche abbrechen“", doc.getElementById("btn-online-search").textContent === "Suche abbrechen");

  // --- Abbrechen ---
  doc.getElementById("btn-online-search").click();
  check("Abbrechen ruft cancel auf", lobby.calls[0].cancelled === true);
  check("Button kehrt zurück", doc.getElementById("btn-online-search").textContent === "Gegner suchen");

  // --- Erneut suchen, diesmal wird gefunden ---
  doc.getElementById("btn-online-search").click();
  lobby.emit(1, { phase: "matched", game: "schiffe", code: "SHP001", seat: "a", token: TOKEN });
  await sleep(80);

  const stateCall = fetchLog.find(f => f.url.includes("schiffe_v1") && f.body?.action === "state");
  check("Spielstand wird mit Lobby-Token geladen", Boolean(stateCall) && stateCall.body.token === TOKEN && stateCall.body.code === "SHP001");
  check("Sitzung ist gespeichert", dom.window.localStorage.getItem("fkg-schiffe-online")?.includes("SHP001"));
  check("Platzierungs-Screen öffnet sich", !doc.getElementById("screen-setup").hidden);
  check("Setup-Brett hat 100 Zellen", doc.querySelectorAll("#setup-board .cell").length === 100);
}

/* ============================ 3. Schach ============================ */
console.log("=== Schach: Gegner suchen ===");
{
  const dom = buildDom("Spiele/Schach/index.html", "http://localhost/Spiele/Schach/");
  const lobby = lobbyMock(dom);
  const fetchLog = fetchMock(dom, [
    {
      match: "chess_v2",
      respond: body => {
        if (body.action === "state" || body.action === "create" || body.action === "join") {
          return {
            token: body.action === "state" ? undefined : TOKEN,
            state: {
              code: "CHS001", seat: "w", status: "active", result: null, reason: null,
              moves: [], turn: "w", version: 1,
              clock: { initial: 600, white: 600000, black: 600000, running: "w" },
              drawOffer: null, opponentJoined: true, opponentPresent: true, serverTime: Date.now()
            }
          };
        }
        return { ok: true };
      }
    }
  ]);

  // Worker-Attrappe wie im Schach-UI-Test (die Engine wird hier nicht gebraucht).
  class FakeWorker {
    postMessage() { setTimeout(() => this.onmessage?.({ data: { id: 1, move: null } }), 5); }
    terminate() {}
  }
  globalThis.Worker = FakeWorker;

  await import(pathToFileURL(path.join(root, "Spiele/Schach/app.js")).href);
  await sleep(80);

  const doc = dom.window.document;
  check("Schach-Seite lädt", Boolean(doc.getElementById("board")));

  // --- In den Online-Modus wechseln ---
  doc.getElementById("modeOnlineButton").click();
  await sleep(20);
  check("Online-Karte ist sichtbar", !doc.getElementById("onlineCard").hidden);
  check("Gegner-suchen-Button ist da", Boolean(doc.getElementById("onlineSearchButton")));

  // --- Suche starten ---
  doc.getElementById("onlineSearchButton").click();
  check("Suche meldet sich bei der Lobby an", lobby.calls.length === 1 && lobby.calls[0].game === "chess");
  check("Bedenkzeit wird mitgegeben", lobby.calls[0].options.clock === Number(doc.getElementById("onlineClockSelect").value));
  check("Suchstatus erscheint", !doc.getElementById("onlineSearchStatus").hidden && doc.getElementById("onlineSearchStatus").textContent.includes("Suche"));
  check("Button wird zu „Suche abbrechen“", doc.getElementById("onlineSearchButton").textContent === "Suche abbrechen");

  // --- Abbrechen ---
  doc.getElementById("onlineSearchButton").click();
  check("Abbrechen ruft cancel auf", lobby.calls[0].cancelled === true);
  check("Button kehrt zurück", doc.getElementById("onlineSearchButton").textContent === "Gegner suchen");

  // --- Erneut suchen, diesmal wird gefunden ---
  doc.getElementById("onlineSearchButton").click();
  lobby.emit(1, { phase: "matched", game: "chess", code: "CHS001", seat: "w", token: TOKEN });
  await sleep(120);

  const stateCall = fetchLog.find(f => f.url.includes("chess_v2") && f.body?.action === "state");
  check("Spielstand wird mit Lobby-Token geladen", Boolean(stateCall) && stateCall.body.token === TOKEN && stateCall.body.code === "CHS001");
  const saved = dom.window.localStorage.getItem("fkg-schach-online");
  check("Sitzung ist gespeichert (inkl. Sitz)", Boolean(saved) && saved.includes("CHS001") && saved.includes('"w"'));
  check("Aktives Spiel wird angezeigt", !doc.getElementById("onlineActive").hidden);
  check("Code wird angezeigt", doc.getElementById("onlineCodeDisplay").textContent === "CHS001");
}

console.log(`\n===== ERGEBNIS: ${pass} PASS / ${fail} FAIL =====`);
process.exit(fail ? 1 : 0);
