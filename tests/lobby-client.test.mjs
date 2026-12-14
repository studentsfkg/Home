// Tests für den Lobby-Client (assets/lobby.js) mit gemocktem fetch.
// Läuft mit echten Timers – die Poll-Abstände (2 s) sind real zu warten.
import { test, before } from "node:test";
import assert from "node:assert/strict";

// window muss vor dem Import existieren (lobby.js hängt sich daran).
globalThis.window = globalThis;

const fetchLog = [];
let responders = [];

globalThis.fetch = async (url, opts) => {
  const body = opts?.body ? JSON.parse(opts.body) : null;
  fetchLog.push({ url, body });
  const responder = responders.shift();
  if (!responder) throw new Error("Kein gemockter Responder mehr übrig.");
  if (responder.networkError) throw new TypeError("net::ERR");
  return {
    ok: responder.status ? responder.status < 400 : true,
    status: responder.status ?? 200,
    json: async () => responder.body ?? {},
  };
};

before(async () => {
  await import("../assets/lobby.js");
});

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function newSearch(game, options = {}) {
  const updates = [];
  const handle = window.FkgLobby.search(game, {
    ...options,
    onUpdate: update => updates.push(update),
  });
  handle.updates = updates;
  handle.waitUntil = (phases, timeoutMs = 12000) => new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      const found = updates.find(u => phases.includes(u.phase));
      if (found) return resolve(updates);
      if (Date.now() - started > timeoutMs) {
        return reject(new Error("Timeout: " + JSON.stringify(updates)));
      }
      setTimeout(tick, 25);
    };
    tick();
  });
  return handle;
}

test("Warten: enqueue -> waiting -> Poll -> matched", async () => {
  responders = [
    { body: { status: "waiting", game: "chess", token: "a".repeat(48) } },
    { body: { status: "waiting", game: "chess" } },
    { body: { status: "matched", game: "chess", code: "ABC234", seat: "w" } },
  ];
  const handle = newSearch("chess", { clock: 600 });
  const updates = await handle.waitUntil(["matched"]);
  const matched = updates.find(u => u.phase === "matched");
  assert.equal(matched.code, "ABC234");
  assert.equal(matched.seat, "w");
  assert.equal(matched.token, "a".repeat(48));
  assert.equal(matched.game, "chess");
  // Enqueue bekam Spiel + Uhr mitgegeben.
  assert.equal(fetchLog[0].url, "https://rsshyrnohmiotwohspvw.supabase.co/rest/v1/rpc/lobby_enqueue");
  assert.deepEqual(fetchLog[0].body, { p_game: "chess", p_clock: 600 });
  // Polls laufen über lobby_status mit dem Token.
  assert.equal(fetchLog[1].url.endsWith("lobby_status"), true);
  assert.deepEqual(fetchLog[1].body, { p_token: "a".repeat(48) });
  // Searching-Update kam zuerst.
  assert.equal(updates[0].phase, "searching");
});

test("Sofort-Match beim Eintragen (Gegner wartet schon)", async () => {
  responders = [
    { body: { status: "matched", game: "tictactoe", code: "XYZ789", seat: "O", token: "b".repeat(48) } },
  ];
  const handle = newSearch("tictactoe");
  const updates = await handle.waitUntil(["matched"]);
  const matched = updates.find(u => u.phase === "matched");
  assert.equal(matched.code, "XYZ789");
  assert.equal(matched.seat, "O");
  assert.equal(matched.token, "b".repeat(48));
  assert.equal(updates.some(u => u.phase === "error"), false);
});

test("Server-Fehler beim Eintragen", async () => {
  responders = [{ body: { error: "Zu viele Suchanfragen. Bitte warte einen Moment." } }];
  const handle = newSearch("schiffe");
  const updates = await handle.waitUntil(["error"]);
  assert.match(updates.find(u => u.phase === "error").message, /Zu viele/);
});

test("Netzwerkfehler beim Eintragen", async () => {
  responders = [{ networkError: true }];
  const handle = newSearch("schiffe");
  const updates = await handle.waitUntil(["error"]);
  assert.match(updates.find(u => u.phase === "error").message, /Verbindung/);
});

test("Abbrechen während der Suche", async () => {
  responders = [{ body: { status: "waiting", game: "schiffe", token: "c".repeat(48) } }];
  const handle = newSearch("schiffe");
  await handle.waitUntil(["searching"]);
  await sleep(50); // enqueue-Antwort verarbeiten lassen (Token merken)
  responders = [{ body: { ok: true } }];
  handle.cancel();
  const updates = await handle.waitUntil(["cancelled"]);
  assert.equal(updates.at(-1).phase, "cancelled");
  assert.equal(fetchLog.at(-1).url.endsWith("lobby_cancel"), true);
  assert.deepEqual(fetchLog.at(-1).body, { p_token: "c".repeat(48) });
});

test("Abbrechen, obwohl schon gepaart – Match wird trotzdem geliefert", async () => {
  responders = [{ body: { status: "waiting", game: "chess", token: "d".repeat(48) } }];
  const handle = newSearch("chess");
  await handle.waitUntil(["searching"]);
  await sleep(50);
  // Die Cancel-Antwort sagt: zu spät, es gibt schon ein Spiel.
  responders = [{ body: { status: "matched", game: "chess", code: "LATE12", seat: "b" } }];
  handle.cancel();
  const updates = await handle.waitUntil(["matched"]);
  const matched = updates.find(u => u.phase === "matched");
  assert.equal(matched.code, "LATE12");
  assert.equal(matched.seat, "b");
  assert.equal(matched.token, "d".repeat(48));
});

test("Poll-Fehler werden toleriert und wiederholt", async () => {
  responders = [
    { body: { status: "waiting", game: "chess", token: "e".repeat(48) } },
    { networkError: true },
    { networkError: true },
    { body: { status: "matched", game: "chess", code: "RETRY7", seat: "w" } },
  ];
  const handle = newSearch("chess");
  const updates = await handle.waitUntil(["matched"]);
  assert.equal(updates.find(u => u.phase === "matched").code, "RETRY7");
  assert.equal(updates.some(u => u.phase === "error"), false);
});
