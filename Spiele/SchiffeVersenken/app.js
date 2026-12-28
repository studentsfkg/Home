// Schiffe versenken – Steuerung der Oberfläche.
//
// Drei Spielmodi, genau wie beim Schach:
//   • Gegen den Computer – 5 Schwierigkeitsstufen (engine.js)
//   • Zu zweit auf einem Gerät – mit Handover-Bildschirm
//   • Online zu zweit – per 6-stelligem Code (online.js -> schiffe_v1)
//
// Nach dem Spiel: Postgame-Analyse (analysis.js) mit gleichen Kategorien
// wie beim Schach (Brillant, Gut, Standard, Ungenauigkeit, Fehler, Schwachsinn).

import {
  GRID, FLEET, SHIP_NAMES, shipCells, shipFits, fleetError,
  resolveShot, allSunk, randomFleet, shotAt, coordLabel,
} from "./rules.js";
import { LEVELS, chooseShot } from "./engine.js";
import { analyzeGame, CATEGORIES, summaryText } from "./analysis.js";
import { OnlineSession, ENDPOINT } from "./online.js";

const state = {
  mode: null,            // "bot" | "local" | "online"
  level: 2,
  phase: "menu",         // "menu" | "placing" | "battle" | "over"
  ships: { a: [], b: [] },
  shots: [],             // { seat, x, y, result, len? }
  turn: "a",
  winner: null,
  reason: null,
  me: "a",               // eigener Sitz (bot/online); local: Ansicht
  viewSeat: "a",
  setupSeat: "a",
  orientation: "horizontal",
  busy: false,
  lastMsg: "",
  lastShot: null,
  analysis: null,
  online: null,
  onlineStatus: "",
  onlineError: "",
  searching: false,
  lobbyHandle: null,
  handoverResolve: null,
};

const $ = id => document.getElementById(id);
const els = {};

function initElements() {
  for (const id of [
    "screen-menu", "screen-setup", "screen-game", "setup-board", "ship-list",
    "btn-rotate", "btn-random", "btn-clear", "btn-ready", "setup-hint",
    "game-status", "board-enemy", "board-own", "btn-resign", "btn-menu",
    "handover", "btn-handover-go", "analysis-panel", "analysis-body",
    "toast", "level-select", "online-panel", "online-form", "online-code-input",
    "btn-online-create", "btn-online-join", "btn-online-leave", "btn-online-search",
    "online-code-show", "online-search-status",
    "online-copy", "online-conn", "game-players",
  ]) els[id] = $(id);
}

/* ============================== Modus-Start ============================== */

function setPhase(phase) {
  state.phase = phase;
  render();
}

function startBot() {
  const level = Number(els["level-select"].value);
  state.mode = "bot";
  state.level = level;
  state.ships = { a: [], b: randomFleet() };
  state.shots = [];
  state.turn = "a";
  state.winner = null;
  state.reason = null;
  state.me = "a";
  state.viewSeat = "a";
  state.setupSeat = "a";
  state.orientation = "horizontal";
  state.analysis = null;
  state.lastMsg = "Platziere deine 5 Schiffe.";
  setPhase("placing");
}

function startLocal() {
  state.mode = "local";
  state.ships = { a: [], b: [] };
  state.shots = [];
  state.turn = "a";
  state.winner = null;
  state.reason = null;
  state.viewSeat = "a";
  state.setupSeat = "a";
  state.orientation = "horizontal";
  state.analysis = null;
  state.lastMsg = "Spieler A platziert die Schiffe.";
  setPhase("placing");
}

async function startOnlineCreate() {
  state.mode = "online";
  state.onlineError = "";
  render();
  const result = await state.online.create();
  if (!result.ok) {
    state.onlineError = result.error;
    state.mode = null;
    render();
    return;
  }
  state.me = "a";
  applyServerState(result.state);
}

async function startOnlineJoin() {
  const code = els["online-code-input"].value.trim();
  if (!code) {
    state.onlineError = "Bitte gib einen Code ein.";
    render();
    return;
  }
  state.mode = "online";
  state.onlineError = "";
  render();
  const result = await state.online.join(code);
  if (!result.ok) {
    state.onlineError = result.error;
    state.mode = null;
    render();
    return;
  }
  state.me = "b";
  applyServerState(result.state);
  void state.online.startPolling();
}

// Öffentliche Lobby: per „Gegner suchen" automatisch mit jemandem
// zusammenfinden, der dasselbe klickt.
function startOnlineSearch() {
  if (state.lobbyHandle) {
    state.lobbyHandle.cancel();
    state.lobbyHandle = null;
    state.searching = false;
    state.mode = null;
    render();
    return;
  }
  state.mode = "online";
  state.onlineError = "";
  state.searching = true;
  render();
  state.lobbyHandle = window.FkgLobby.search("schiffe", {
    onUpdate: update => {
      if (update.phase === "searching") {
        render();
        return;
      }
      if (update.phase === "cancelled") {
        state.searching = false;
        state.mode = null;
        state.lobbyHandle = null;
        render();
        return;
      }
      state.lobbyHandle = null;
      state.searching = false;
      if (update.phase === "error") {
        state.onlineError = update.message || "Suche fehlgeschlagen.";
        state.mode = null;
        render();
        return;
      }
      // matched: Spiel übernehmen – der Lobby-Token ist der Spiel-Token.
      state.me = update.seat;
      state.online.adoptMatched(update.code, update.token, update.seat).then(serverState => {
        if (serverState) applyServerState(serverState);
        render();
      });
    },
  });
}

/* ========================= Server-Status übernehmen ====================== */

function applyServerState(serverState) {
  if (!serverState) return;
  state.onlineStatus = serverState.status ?? "";
  state.ships = {
    a: state.me === "a" ? (serverState.myShips ?? []) : [],
    b: state.me === "b" ? (serverState.myShips ?? []) : [],
  };
  // Gegnerflotte bleibt bis zum Ende verborgen.
  state.shots = (serverState.shots ?? []).map(s => ({ ...s }));
  state.turn = serverState.turn ?? "a";
  state.winner = serverState.winner ?? null;
  state.reason = serverState.reason ?? null;

  if (serverState.status === "waiting") {
    state.phase = "battle";   // Warte-Panel
    state.lastMsg = "Warte auf einen Gegner – gib den Code weiter.";
  } else if (serverState.status === "placing") {
    if (!serverState.placed) {
      state.phase = "placing";
      state.setupSeat = state.me;
      state.lastMsg = "Platziere deine 5 Schiffe.";
    } else {
      state.phase = "battle";
      state.lastMsg = "Warte, bis der Gegner fertig platziert hat.";
    }
  } else if (serverState.status === "active") {
    state.phase = "battle";
    state.lastMsg = turnMessage();
  } else if (serverState.status === "finished") {
    if (serverState.enemyShips) {
      const enemy = state.me === "a" ? "b" : "a";
      state.ships[enemy] = serverState.enemyShips;
    }
    finishGame();
    return;
  }
  render();
}

function turnMessage() {
  const mine = state.turn === state.me || (state.mode === "local" && state.turn === state.viewSeat);
  return mine ? "Du bist am Zug – schieße auf ein Feld!" : "Der Gegner ist am Zug.";
}

/* ============================== Platzieren =============================== */

function placedLens(seat) {
  return state.ships[seat].map(s => s.len);
}

function remainingShips(seat) {
  const used = [...placedLens(seat)];
  // Namen positionsgenau zuordnen (die beiden 2er heißen Zerstörer und U-Boot).
  return FLEET.map((len, i) => ({ len, name: SHIP_NAMES[i] })).filter(({ len }) => {
    const idx = used.indexOf(len);
    if (idx >= 0) { used.splice(idx, 1); return false; }
    return true;
  });
}

function setupClick(x, y) {
  const seat = state.setupSeat;
  const ships = state.ships[seat];
  // Schiff an dieser Zelle? Dann entfernen.
  const existing = ships.find(s => shipCells(s).some(([cx, cy]) => cx === x && cy === y));
  if (existing) {
    state.ships[seat] = ships.filter(s => s !== existing);
    render();
    return;
  }
  const next = remainingShips(seat)[0];
  if (!next) return;
  const candidate = {
    x, y,
    horizontal: state.orientation === "horizontal",
    len: next.len,
  };
  if (!shipFits(candidate, ships)) {
    showToast("Hier passt das Schiff nicht hin.");
    return;
  }
  ships.push(candidate);
  render();
}

function setupRandom() {
  state.ships[state.setupSeat] = randomFleet();
  render();
}

function setupClear() {
  state.ships[state.setupSeat] = [];
  render();
}

function setupRotate() {
  state.orientation = state.orientation === "horizontal" ? "vertical" : "horizontal";
  render();
}

async function setupReady() {
  const seat = state.setupSeat;
  const error = fleetError(state.ships[seat]);
  if (error) {
    showToast(error);
    return;
  }
  if (state.mode === "bot") {
    state.phase = "battle";
    state.turn = "a";
    state.lastMsg = "Du bist am Zug – schieße auf ein Feld!";
    render();
    return;
  }
  if (state.mode === "local") {
    if (seat === "a") {
      state.setupSeat = "b";
      state.orientation = "horizontal";
      state.lastMsg = "Spieler B platziert die Schiffe.";
      await showHandover("Spieler A ist fertig", "Bitte das Gerät an Spieler B weitergeben.");
      render();
    } else {
      state.phase = "battle";
      state.viewSeat = "a";
      state.turn = "a";
      state.lastMsg = "Spieler A beginnt.";
      await showHandover("Beide Flotten stehen", "Spieler A beginnt – bitte das Gerät weitergeben.");
      render();
    }
    return;
  }
  // Online
  const result = await state.online.place(state.ships[seat]);
  if (!result.ok) {
    showToast(result.error);
    return;
  }
  applyServerState(result.state);
}

/* ============================== Schießen ================================= */

function canShootNow(x, y) {
  if (state.phase !== "battle") return false;
  if (state.busy) return false;
  if (state.mode === "online") {
    if (state.onlineStatus !== "active" || state.turn !== state.me) return false;
    return !shotAt(myShots(), x, y);
  }
  if (state.mode === "local" && state.turn !== state.viewSeat) return false;
  if (state.mode === "bot" && state.turn !== "a") return false;
  return !shotAt(myShots(), x, y);
}

function myShots() {
  const seat = state.mode === "local" ? state.viewSeat : state.me;
  return state.shots.filter(s => s.seat === seat);
}

function enemyOf(seat) {
  return seat === "a" ? "b" : "a";
}

async function playerShoot(x, y) {
  if (!canShootNow(x, y)) return;
  if (state.mode === "online") {
    state.busy = true;
    render();
    const result = await state.online.fire(x, y);
    state.busy = false;
    if (!result.ok) {
      showToast(result.error);
      render();
      return;
    }
    applyServerState(result.state);
    return;
  }
  const seat = state.viewSeat;
  const res = resolveShot(state.ships[enemyOf(seat)], state.shots.filter(s => s.seat === seat), x, y);
  state.shots.push({ seat, x, y, ...res });
  state.lastShot = { seat, x, y, ...res };
  afterLocalShot(seat, res);
}

function afterLocalShot(seat, res) {
  const enemy = enemyOf(seat);
  if (allSunk(state.ships[enemy], state.shots.filter(s => s.seat === seat))) {
    state.winner = seat;
    state.reason = "all-sunk";
    finishGame();
    return;
  }
  if (res.result === "miss") {
    state.turn = enemy;
    state.lastMsg = `Fehlschuss auf ${coordLabel(state.lastShot.x, state.lastShot.y)} – ${nameOf(enemy)} ist am Zug.`;
    if (state.mode === "bot" && enemy === "b") {
      state.busy = true;
      render();
      setTimeout(botMove, 750);
      return;
    }
    if (state.mode === "local") {
      state.viewSeat = enemy;
      void showHandover("Zug beendet", `Bitte das Gerät an ${nameOf(enemy)} weitergeben.`);
    }
  } else if (res.result === "sunk") {
    state.lastMsg = `${coordLabel(state.lastShot.x, state.lastShot.y)}: ${nameOf(seat)} hat ein Schiff versenkt und schießt weiter!`;
    if (state.mode === "bot" && seat === "b") setTimeout(botMove, 650);
    if (state.mode === "local") state.viewSeat = seat;
  } else {
    state.lastMsg = `${coordLabel(state.lastShot.x, state.lastShot.y)}: Treffer! ${nameOf(seat)} schießt weiter.`;
    if (state.mode === "bot" && seat === "b") setTimeout(botMove, 650);
    if (state.mode === "local") state.viewSeat = seat;
  }
  render();
}

function botMove() {
  if (state.phase !== "battle" || state.turn !== "b") {
    state.busy = false;
    render();
    return;
  }
  const shotsOfB = state.shots.filter(s => s.seat === "b");
  const [x, y] = chooseShot(shotsOfB, state.level);
  const res = resolveShot(state.ships.a, shotsOfB, x, y);
  state.shots.push({ seat: "b", x, y, ...res });
  state.lastShot = { seat: "b", x, y, ...res };
  afterLocalShot("b", res);
  if (state.turn === "b" && state.phase === "battle") {
    // Der Bot schießt weiter (Treffer).
    state.busy = true;
    render();
    return;
  }
  state.busy = false;
  render();
}

function nameOf(seat) {
  if (state.mode === "bot") return seat === "a" ? "Du" : `KI (${LEVELS[state.level].name})`;
  if (state.mode === "local") return `Spieler ${seat.toUpperCase()}`;
  return seat === state.me ? "Du" : "Gegner";
}

/* ============================== Spielende ================================ */

function finishGame() {
  state.phase = "over";
  const shotsA = state.shots.filter(s => s.seat === "a");
  const shotsB = state.shots.filter(s => s.seat === "b");
  state.analysis = analyzeGame(shotsA, shotsB, state.winner);
  render();
}

async function resign() {
  if (state.phase !== "battle") return;
  if (!confirm("Möchtest du das Spiel wirklich aufgeben?")) return;
  if (state.mode === "online") {
    const result = await state.online.resign();
    if (result.ok) applyServerState(result.state);
    else showToast(result.error);
    return;
  }
  state.winner = enemyOf(state.mode === "local" ? state.turn : state.me);
  state.reason = "resign";
  finishGame();
}

function backToMenu() {
  if (state.mode === "online" && state.online) state.online.leave();
  state.mode = null;
  state.phase = "menu";
  state.analysis = null;
  setPhase("menu");
}

/* ============================== Handover ================================= */

function showHandover(title, text) {
  return new Promise(resolve => {
    els.handover.hidden = false;
    els.handover.querySelector("h3").textContent = title;
    els.handover.querySelector("p").textContent = text;
    state.handoverResolve = () => {
      els.handover.hidden = true;
      state.handoverResolve = null;
      resolve();
    };
  });
}

/* ============================== Rendern ================================== */

function boardCells(container, opts) {
  const { ships, shots, interactive, reveal } = opts;
  container.innerHTML = "";
  container.className = `board ${interactive ? "board--interactive" : ""}`;
  const frag = document.createDocumentFragment();
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const shot = shotAt(shots, x, y);
      const onShip = ships.some(s => shipCells(s).some(([cx, cy]) => cx === x && cy === y));
      const sunkShip = onShip && ships.some(s =>
        shipCells(s).some(([cx, cy]) => cx === x && cy === y) &&
        shipCells(s).every(([cx, cy]) => shotAt(shots, cx, cy) && shotAt(shots, cx, cy).result !== "miss")
      );
      const cell = document.createElement(opts.clickable ? "button" : "div");
      cell.className = "cell";
      if (onShip && (opts.showShips || reveal)) cell.classList.add("cell--ship");
      if (sunkShip && (opts.showShips || reveal)) cell.classList.add("cell--sunkship");
      if (shot) {
        cell.classList.add(shot.result === "miss" ? "cell--miss" : shot.result === "sunk" ? "cell--sunk" : "cell--hit");
      }
      if (opts.clickable) {
        // Zellen bleiben immer Buttons (stabiles DOM, Fokusring bleibt erhalten).
        cell.type = "button";
        cell.disabled = Boolean(shot) || !interactive;
        cell.setAttribute("aria-label", `Feld ${coordLabel(x, y)}`);
        cell.addEventListener("click", () => playerShoot(x, y));
      }
      frag.appendChild(cell);
    }
  }
  container.appendChild(frag);
}

function renderBoards() {
  const viewer = state.mode === "local" ? state.viewSeat : state.me;
  const enemy = enemyOf(viewer);
  const myShots = state.shots.filter(s => s.seat === viewer);
  const enemyShotsAtMe = state.shots.filter(s => s.seat === enemy);
  const over = state.phase === "over";
  const interactive = state.phase === "battle" && (
    state.mode === "local" ? state.turn === state.viewSeat
      : state.mode === "bot" ? state.turn === "a" && !state.busy
        : state.turn === state.me && !state.busy
  );
  boardCells(els["board-enemy"], {
    ships: state.ships[enemy] ?? [],
    shots: myShots,
    interactive,
    clickable: true,
    showShips: false,
    reveal: over,
  });
  boardCells(els["board-own"], {
    ships: state.ships[viewer] ?? [],
    shots: enemyShotsAtMe,
    interactive: false,
    showShips: true,
    reveal: false,
  });
}

function renderSetup() {
  const seat = state.setupSeat;
  const ships = state.ships[seat];
  const container = els["setup-board"];
  container.innerHTML = "";
  container.className = "board board--interactive";
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const onShip = ships.some(s => shipCells(s).some(([cx, cy]) => cx === x && cy === y));
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "cell";
      if (onShip) cell.classList.add("cell--ship");
      cell.setAttribute("aria-label", `Feld ${coordLabel(x, y)}`);
      cell.addEventListener("click", () => setupClick(x, y));
      container.appendChild(cell);
    }
  }

  const remaining = remainingShips(seat);
  els["ship-list"].innerHTML = "";
  for (const ship of remaining) {
    const li = document.createElement("li");
    li.className = "ship-chip";
    li.textContent = `${ship.name} (${ship.len})`;
    els["ship-list"].appendChild(li);
  }
  if (!remaining.length) {
    const li = document.createElement("li");
    li.className = "ship-chip ship-chip--done";
    li.textContent = "Alle Schiffe platziert";
    els["ship-list"].appendChild(li);
  }
  els["btn-rotate"].textContent = state.orientation === "horizontal" ? "Waagerecht" : "Senkrecht";
  els["setup-hint"].textContent =
    `Spieler ${seat.toUpperCase()}: ${remaining.length ? `Noch ${remaining.length} Schiffe – ${remaining[0].name} (${remaining[0].len}) setzen.` : "Alles fertig – auf „Fertig“ klicken."}`;
  els["btn-ready"].disabled = false;
}

function renderOnlinePanel() {
  const panel = els["online-panel"];
  if (state.mode !== "online" || !state.online?.active()) {
    panel.hidden = true;
    return;
  }
  panel.hidden = false;
  els["online-code-show"].textContent = state.online.code ?? "––––––";
  const conn = state.online.connection.value;
  els["online-conn"].textContent =
    conn === "online" ? "Verbunden" : conn === "offline" ? "Offline – Verbindung wird wiederhergestellt" : "Verbindung wird geprüft";
  els["online-conn"].className = `conn conn--${conn}`;
}

function renderAnalysis() {
  const panel = els["analysis-panel"];
  if (!state.analysis) {
    panel.hidden = true;
    return;
  }
  panel.hidden = false;
  const { a, b } = state.analysis;
  const winnerName = state.winner ? nameOf(state.winner) : "—";
  const reasonText = state.reason === "resign" ? "Aufgabe" : "alle Schiffe versenkt";
  const rows = CATEGORIES.map(c => `
    <tr>
      <td><span class="badge" style="--badge:${c.color}">${c.symbol || "·"}</span> ${c.name}</td>
      <td>${a.counts[c.id] ?? 0}</td>
      <td>${b.counts[c.id] ?? 0}</td>
    </tr>`).join("");
  els["analysis-body"].innerHTML = `
    <p class="analysis-winner">Sieger: <strong>${winnerName}</strong> (${reasonText})</p>
    <p class="analysis-summary">${summaryText(a, nameOf("a"))}</p>
    <p class="analysis-summary">${summaryText(b, nameOf("b"))}</p>
    <table class="analysis-table">
      <thead><tr><th>Wertung</th><th>${nameOf("a")}</th><th>${nameOf("b")}</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <details class="analysis-details">
      <summary>Alle Schüsse ansehen</summary>
      <div class="analysis-moves">${moveListHtml("a", a)}${moveListHtml("b", b)}</div>
    </details>
  `;
}

function moveListHtml(seat, analysis) {
  const moves = analysis.moves.map(m => {
    const cat = CATEGORIES.find(c => c.id === m.category);
    return `<li><span class="badge" style="--badge:${cat.color}">${cat.symbol || "·"}</span> ${m.label} <span class="move-result">${m.result === "miss" ? "Fehlschuss" : m.result === "sunk" ? "versenkt" : "Treffer"}</span></li>`;
  }).join("");
  return `<div><h4>${nameOf(seat)}</h4><ol class="move-list">${moves}</ol></div>`;
}

function renderStatus() {
  els["game-status"].textContent = state.lastMsg;
  const players = [];
  players.push(`${nameOf("a")} (A)`);
  players.push(`${nameOf("b")} (B)`);
  els["game-players"].textContent = players.join(" vs. ");
  els["btn-resign"].hidden = state.phase !== "battle";
}

function render() {
  // Sichtbarkeit der Screens folgt immer der Phase – egal von wo umgeschaltet wurde.
  els["screen-menu"].hidden = state.phase !== "menu";
  els["screen-setup"].hidden = state.phase !== "placing";
  els["screen-game"].hidden = !(state.phase === "battle" || state.phase === "over");

  if (state.phase === "placing") renderSetup();
  if (state.phase === "battle" || state.phase === "over") {
    renderBoards();
    renderStatus();
    renderOnlinePanel();
    renderAnalysis();
    if (state.phase === "over") {
      els["game-status"].textContent = state.winner
        ? `${nameOf(state.winner)} gewinnt! ${state.reason === "resign" ? "(Aufgabe)" : "(alle Schiffe versenkt)"}`
        : "Unentschieden";
    }
  }
  if (state.phase === "menu") {
    els["online-form"].hidden = false;
    const errEl = els["online-form"].querySelector(".online-error");
    if (errEl) errEl.textContent = state.onlineError ?? "";
    const searchBtn = els["btn-online-search"];
    if (searchBtn) {
      searchBtn.textContent = state.searching ? "Suche abbrechen" : "Gegner suchen";
    }
    const searchStatus = els["online-search-status"];
    if (searchStatus) {
      searchStatus.hidden = !state.searching;
      searchStatus.textContent = state.searching ? "Suche nach einem Gegner …" : "";
    }
  }
}

let toastTimer = null;
function showToast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.hidden = true; }, 3200);
}

/* ============================== Online-Verdrahtung ======================= */

function wireOnline() {
  state.online = new OnlineSession();
  state.online.onStateChange = serverState => {
    if (serverState) applyServerState(serverState);
  };
  state.online.onFatal = message => {
    showToast(message);
    backToMenu();
  };
  void state.online.restore().then(() => {
    if (state.online.active()) {
      state.mode = "online";
      state.me = state.online.seat;
      void state.online.pollOnce().then(s => {
        if (s) applyServerState(s);
        void state.online.startPolling();
      });
    }
  });
}

/* ============================== Start ==================================== */

function wire() {
  initElements();

  // Modus-Karten
  document.querySelectorAll("[data-mode]").forEach(btn => {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.mode;
      if (mode === "bot") startBot();
      else if (mode === "local") startLocal();
      else if (mode === "online") {
        els["screen-menu"].scrollIntoView({ behavior: "smooth" });
        els["online-code-input"].focus();
      }
    });
  });

  els["btn-rotate"].addEventListener("click", setupRotate);
  els["btn-random"].addEventListener("click", setupRandom);
  els["btn-clear"].addEventListener("click", setupClear);
  els["btn-ready"].addEventListener("click", () => void setupReady());
  els["btn-resign"].addEventListener("click", () => void resign());
  els["btn-menu"].addEventListener("click", backToMenu);
  els["btn-handover-go"].addEventListener("click", () => state.handoverResolve?.());
  els["btn-online-create"].addEventListener("click", () => void startOnlineCreate());
  els["btn-online-join"].addEventListener("click", () => void startOnlineJoin());
  els["btn-online-search"].addEventListener("click", startOnlineSearch);
  els["btn-online-leave"].addEventListener("click", backToMenu);
  els["online-copy"].addEventListener("click", async () => {
    const code = state.online?.code ?? "";
    try {
      await navigator.clipboard.writeText(code);
      showToast(`Code ${code} kopiert.`);
    } catch {
      showToast(`Code: ${code}`);
    }
  });

  wireOnline();
  setPhase("menu");
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", wire);
  } else {
    wire();
  }
}

export { state, applyServerState, playerShoot, setupReady, canShootNow, nameOf };
