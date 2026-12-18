// Schach-Oberfläche für FKG Students.
// Regeln: chess.js (BSD). Bot: eigene Engine, rechnet im Web-Worker.
// Alles läuft lokal im Browser – es werden keine Spieldaten verschickt.

import { Chess } from "./vendor/chess.js";
import { analyzeGame, CATEGORIES } from "./analysis.js";
import { reviewButtonVisible, renderReviewInto, requestReview, requestLocalReview, reviewClientId } from "./review.js";
import { LEVELS, chooseMove } from "./engine.js";
import { PIECE_SETS, getPieceSet, pieceSvg, PIECE_NAMES } from "./pieces.js";
import {
  BOARD_THEMES, THEME_GROUPS, DEFAULT_DESIGN,
  loadDesign, saveDesign, applyTheme, applyDesign
} from "./design.js";
import {
  createOnlineClient, loadSession, CLOCK_OPTIONS, formatClock
} from "./online.js";

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const SIDE_NAME = { w: "Weiß", b: "Schwarz" };

// ---------- Zustand ----------

let game = new Chess();
let design = loadDesign();
let playerColor = "w";
let flipped = false;
let selected = null;
let targets = [];
let thinking = false;
let finished = false;
let finishedInfo = null; // { result: "white"|"black"|"draw", reason } für das KI-Review
let finishedKind = "";
let tip = null;
let tipTimer = null;

let worker = null;
let workerBroken = false;
let searchToken = 0;
let pendingSearch = null;

// Online-Modus ("bot" = gegen den Computer, "online" = zu zweit)
let mode = "bot";
let online = null;
let onlineState = null;
let onlineBusy = false;
let onlineSeat = null;
let clockBase = null;      // { white, black, running, at } für die Anzeige
let clockTimer = null;
let gameOverShown = false;

// ---------- Elemente ----------

const boardEl = document.getElementById("board");
const statusBar = document.getElementById("statusBar");
const statusText = document.getElementById("statusText");
const turnDot = document.getElementById("turnDot");
const levelSelect = document.getElementById("levelSelect");
const levelHint = document.getElementById("levelHint");
const sideSelect = document.getElementById("sideSelect");
const moveListEl = document.getElementById("moveList");
const capturedWhiteEl = document.getElementById("capturedByWhite");
const capturedBlackEl = document.getElementById("capturedByBlack");
const newGameButton = document.getElementById("newGameButton");
const undoButton = document.getElementById("undoButton");
const hintButton = document.getElementById("hintButton");
const flipButton = document.getElementById("flipButton");
const resignButton = document.getElementById("resignButton");
const promotionOverlay = document.getElementById("promotionOverlay");
const promotionChoices = document.getElementById("promotionChoices");
const gameOverOverlay = document.getElementById("gameOverOverlay");
const gameOverTitle = document.getElementById("gameOverTitle");
const gameOverText = document.getElementById("gameOverText");
const modeBotButton = document.getElementById("modeBotButton");
const modeOnlineButton = document.getElementById("modeOnlineButton");
const botCard = document.getElementById("botCard");
const onlineCard = document.getElementById("onlineCard");
const onlineStart = document.getElementById("onlineStart");
const onlineActive = document.getElementById("onlineActive");
const onlineClockSelect = document.getElementById("onlineClockSelect");
const onlineCreateButton = document.getElementById("onlineCreateButton");
const onlineCodeInput = document.getElementById("onlineCodeInput");
const onlineJoinButton = document.getElementById("onlineJoinButton");
const onlineSearchButton = document.getElementById("onlineSearchButton");
const onlineSearchStatus = document.getElementById("onlineSearchStatus");
const onlineStartError = document.getElementById("onlineStartError");
const onlineActionError = document.getElementById("onlineActionError");
const onlineCodeDisplay = document.getElementById("onlineCodeDisplay");
const onlineCopyButton = document.getElementById("onlineCopyButton");
const onlineShareHint = document.getElementById("onlineShareHint");
const onlineConnection = document.getElementById("onlineConnection");
const onlineDrawButton = document.getElementById("onlineDrawButton");
const onlineLeaveButton = document.getElementById("onlineLeaveButton");
const drawOfferBar = document.getElementById("drawOfferBar");
const drawAcceptButton = document.getElementById("drawAcceptButton");
const drawDeclineButton = document.getElementById("drawDeclineButton");
const clockOpponentRow = document.getElementById("clockOpponentRow");
const clockSelfRow = document.getElementById("clockSelfRow");
const clockOpponentLabel = document.getElementById("clockOpponentLabel");
const clockSelfLabel = document.getElementById("clockSelfLabel");
const clockOpponentTime = document.getElementById("clockOpponentTime");
const clockSelfTime = document.getElementById("clockSelfTime");

const themeSwatches = document.getElementById("themeSwatches");
const pieceSetSelect = document.getElementById("pieceSetSelect");
const pieceSetHint = document.getElementById("pieceSetHint");
const coordsToggle = document.getElementById("coordsToggle");

const colorInputs = {
  light: document.getElementById("colorLight"),
  dark: document.getElementById("colorDark"),
  mark: document.getElementById("colorMark"),
  whiteFill: document.getElementById("colorWhiteFill"),
  whiteStroke: document.getElementById("colorWhiteStroke"),
  blackFill: document.getElementById("colorBlackFill"),
  blackStroke: document.getElementById("colorBlackStroke")
};

// ---------- Brett aufbauen ----------

const cells = [];
for (let i = 0; i < 64; i++) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "square";
  button.dataset.index = String(i);
  cells.push(button);
  boardEl.appendChild(button);
}

function squareAt(index) {
  const row = Math.floor(index / 8);
  const col = index % 8;
  const rank = flipped ? row + 1 : 8 - row;
  const file = flipped ? FILES[7 - col] : FILES[col];
  return file + rank;
}

function isLight(square) {
  const fileIndex = FILES.indexOf(square[0]);
  const rank = Number(square[1]);
  return (fileIndex + rank) % 2 === 0;
}

function lastMove() {
  const history = game.history({ verbose: true });
  return history.length ? history[history.length - 1] : null;
}

function playable() {
  if (mode === "online") {
    return !!onlineState && onlineState.status === "active" &&
      onlineState.turn === playerColor && !onlineBusy && !finished;
  }
  if (mode === "local") {
    return !finished && !thinking;
  }
  return !finished && !thinking && game.turn() === playerColor;
}

function render() {
  const last = lastMove();
  const checkSquare = game.isCheck()
    ? findKing(game.turn())
    : null;

  for (let i = 0; i < 64; i++) {
    const cell = cells[i];
    const square = squareAt(i);
    const piece = game.get(square);
    const row = Math.floor(i / 8);
    const col = i % 8;

    cell.dataset.square = square;
    let classes = "square " + (isLight(square) ? "light" : "dark");
    if (last && (last.from === square || last.to === square)) classes += " mark";
    if (selected === square) classes += " selected";
    if (checkSquare === square) classes += " check";
    if (tip && (tip.from === square || tip.to === square)) classes += " tip";
    cell.className = classes;

    let html = "";
    if (piece) html += pieceSvg(piece.type, piece.color, design.pieceSet);

    const target = targets.find(move => move.to === square);
    if (target) {
      html += target.captured || target.flags.includes("e")
        ? '<span class="hint-ring"></span>'
        : '<span class="hint-dot"></span>';
    }

    if (design.coords) {
      if (row === 7) html += `<span class="coord file">${square[0]}</span>`;
      if (col === 0) html += `<span class="coord rank">${square[1]}</span>`;
    }

    cell.innerHTML = html;

    const label = piece
      ? `${square}, ${SIDE_NAME[piece.color]} ${PIECE_NAMES[piece.type]}`
      : `${square}, leer`;
    cell.setAttribute("aria-label", target ? label + ", mögliches Zielfeld" : label);
    cell.disabled = false;
  }

  renderStatus();
  renderMoves();
  renderCaptured();

  const isOnline = mode === "online";
  // Bedienelemente, die es nur gegen den Computer gibt.
  newGameButton.hidden = isOnline;
  undoButton.hidden = isOnline;
  hintButton.hidden = isOnline;
  botCard.hidden = mode !== "bot";
  onlineCard.hidden = !isOnline;

  undoButton.disabled = game.history().length === 0 || thinking;
  hintButton.disabled = !playable();
  resignButton.disabled = !!finished || game.history().length === 0 ||
    (isOnline && onlineState?.status !== "active");

  if (isOnline) renderOnline();
  else {
    clockOpponentRow.hidden = true;
    clockSelfRow.hidden = true;
    drawOfferBar.hidden = true;
  }
}

function findKing(color) {
  const board = game.board();
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const piece = board[r][f];
      if (piece && piece.type === "k" && piece.color === color) {
        return FILES[f] + (8 - r);
      }
    }
  }
  return null;
}

// ---------- Status, Zugliste, geschlagene Figuren ----------

function renderStatus() {
  statusBar.className = "status-bar";
  turnDot.className = "turn-dot " + (game.turn() === "w" ? "white" : "black");

  if (finished) {
    if (finishedKind) statusBar.className = "status-bar " + finishedKind;
    statusText.textContent = finished;
    return;
  }
  if (mode === "online") {
    renderOnlineStatus();
    return;
  }

  if (thinking) {
    statusBar.classList.add("is-thinking");
    statusText.innerHTML =
      '<span class="thinking">Der Bot denkt nach' +
      '<span class="dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span>' +
      "</span>";
    return;
  }

  const check = game.isCheck() ? " – Schach!" : "";
  if (game.turn() === playerColor) {
    statusText.textContent = `Du bist am Zug (${SIDE_NAME[playerColor]})${check}`;
  } else {
    statusText.textContent = `Der Bot ist am Zug (${SIDE_NAME[game.turn()]})${check}`;
  }
}

function renderOnlineStatus() {
  if (finished) {
    if (finishedKind) statusBar.className = "status-bar " + finishedKind;
    statusText.textContent = finished;
    return;
  }
  if (!onlineState) {
    statusText.textContent = "Leg ein Spiel an oder gib einen Code ein.";
    return;
  }
  if (onlineState.status === "waiting") {
    statusBar.classList.add("is-thinking");
    statusText.innerHTML =
      '<span class="thinking">Warte auf den zweiten Spieler' +
      '<span class="dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span></span>';
    return;
  }
  if (onlineBusy) {
    statusText.textContent = "Zug wird übertragen …";
    return;
  }
  const check = game.isCheck() ? " – Schach!" : "";
  if (onlineState.turn === playerColor) {
    statusText.textContent = `Du bist am Zug (${SIDE_NAME[playerColor]})${check}`;
  } else {
    statusText.textContent = `Dein Gegner ist am Zug (${SIDE_NAME[onlineState.turn]})${check}`;
  }
}

// chess.js schreibt englische Kurznotation (N, B, R, Q). Für deutsche Nutzer
// übersetzen wir die Figurenbuchstaben: S, L, T, D. Kleinbuchstaben (a–h) und
// Bauernzüge bleiben unberührt.
const SAN_LETTER = { N: "S", B: "L", R: "T", Q: "D", K: "K" };
function germanSan(san) {
  return san
    .replace(/^[NBRQK]/, letter => SAN_LETTER[letter])
    .replace(/=([NBRQK])/, (_, letter) => "=" + SAN_LETTER[letter]);
}

function renderMoves() {
  const history = game.history();
  if (history.length === 0) {
    moveListEl.innerHTML = '<p class="empty">Noch keine Züge.</p>';
    return;
  }
  let rows = "";
  for (let i = 0; i < history.length; i += 2) {
    rows += `<tr><td class="num">${i / 2 + 1}.</td>` +
      `<td class="san">${germanSan(history[i])}</td>` +
      `<td class="san">${history[i + 1] ? germanSan(history[i + 1]) : ""}</td></tr>`;
  }
  moveListEl.innerHTML = `<table><tbody>${rows}</tbody></table>`;
  moveListEl.scrollTop = moveListEl.scrollHeight;
}

function renderCaptured() {
  const history = game.history({ verbose: true });
  const byWhite = [];
  const byBlack = [];
  for (const move of history) {
    if (!move.captured) continue;
    (move.color === "w" ? byWhite : byBlack).push(move.captured);
  }

  let whiteMaterial = 0;
  let blackMaterial = 0;
  for (const row of game.board()) {
    for (const piece of row) {
      if (!piece) continue;
      if (piece.color === "w") whiteMaterial += VALUE[piece.type];
      else blackMaterial += VALUE[piece.type];
    }
  }
  const diff = whiteMaterial - blackMaterial;

  const order = { q: 0, r: 1, b: 2, n: 3, p: 4 };
  const sortPieces = list => list.slice().sort((a, b) => order[a] - order[b]);

  function fill(element, pieces, color, label, advantage) {
    const items = sortPieces(pieces)
      .map(type => `<span class="mini">${pieceSvg(type, color, design.pieceSet)}</span>`)
      .join("");
    element.innerHTML = `<span class="label">${label}</span>` + items +
      (advantage > 0 ? `<span class="plus">+${advantage}</span>` : "");
  }

  const opponentLabel = mode === "online" ? "Vom Gegner geschlagen" : "Vom Bot geschlagen";
  fill(capturedWhiteEl, byWhite, "b",
    playerColor === "w" ? "Von dir geschlagen" : opponentLabel, diff);
  fill(capturedBlackEl, byBlack, "w",
    playerColor === "b" ? "Von dir geschlagen" : opponentLabel, -diff);
}

// ---------- Ziehen und Tippen ----------

function select(square) {
  const piece = game.get(square);
  const activeColor = mode === "local" ? game.turn() : playerColor;
  if (!piece || piece.color !== activeColor) return;
  selected = square;
  targets = game.moves({ square, verbose: true });
  render();
}

function clearSelection() {
  selected = null;
  targets = [];
}

function tryMove(from, to) {
  const matching = game.moves({ square: from, verbose: true })
    .filter(move => move.to === to);
  if (matching.length === 0) return false;

  if (matching.length > 1 && matching.some(move => move.promotion)) {
    askPromotion(from, to, matching);
    return true;
  }
  applyPlayerMove({ from, to, promotion: matching[0].promotion });
  return true;
}

function applyPlayerMove(move) {
  if (mode === "online") {
    submitOnlineMove(move);
    return;
  }
  try {
    game.move(move);
  } catch {
    return;
  }
  clearSelection();
  clearTip();
  render();
  if (checkFinished()) return;
  askBot();
}

function handleTap(square) {
  if (!playable()) return;
  if (selected && targets.some(move => move.to === square)) {
    tryMove(selected, square);
    return;
  }
    const piece = game.get(square);
    const activeColor = mode === "local" ? game.turn() : playerColor;
    if (piece && piece.color === activeColor) {
    if (selected === square) {
      clearSelection();
      render();
    } else {
      select(square);
    }
    return;
  }
  clearSelection();
  render();
}

// Zeiger-Steuerung: Tippen UND Ziehen.
let drag = null;
let ghost = null;
let suppressClick = false;

function squareFromPoint(x, y) {
  const element = document.elementFromPoint(x, y);
  const cell = element && element.closest ? element.closest(".square") : null;
  return cell && boardEl.contains(cell) ? cell.dataset.square : null;
}

boardEl.addEventListener("pointerdown", event => {
  const cell = event.target.closest(".square");
  if (!cell || !playable()) return;
  const square = cell.dataset.square;
  const piece = game.get(square);
  const activeColor = mode === "local" ? game.turn() : playerColor;
  if (!piece || piece.color !== activeColor) return;
  drag = { square, x: event.clientX, y: event.clientY, moved: false, cell, id: event.pointerId };
  // Ab hier gehören alle Zeiger-Ereignisse dem Brett – auch außerhalb davon.
  try { boardEl.setPointerCapture(event.pointerId); } catch { /* egal */ }
});

boardEl.addEventListener("pointermove", event => {
  if (!drag) return;
  const distance = Math.hypot(event.clientX - drag.x, event.clientY - drag.y);
  if (!drag.moved && distance < 7) return;

  if (!drag.moved) {
    drag.moved = true;
    if (selected !== drag.square) select(drag.square);
    drag.cell.classList.add("dragging");
    const size = drag.cell.getBoundingClientRect().width;
    ghost = document.createElement("div");
    ghost.className = "drag-ghost";
    ghost.style.width = size + "px";
    ghost.style.height = size + "px";
    const piece = game.get(drag.square);
    ghost.innerHTML = pieceSvg(piece.type, piece.color, design.pieceSet);
    document.body.appendChild(ghost);
  }
  if (ghost) {
    const half = ghost.offsetWidth / 2;
    ghost.style.left = (event.clientX - half) + "px";
    ghost.style.top = (event.clientY - half) + "px";
  }
});

function releaseCapture(id) {
  try {
    if (id !== undefined && boardEl.hasPointerCapture(id)) {
      boardEl.releasePointerCapture(id);
    }
  } catch { /* egal */ }
}

function endDrag(event) {
  if (!drag) return;
  const wasMoved = drag.moved;
  const from = drag.square;
  drag.cell.classList.remove("dragging");
  if (ghost) { ghost.remove(); ghost = null; }
  releaseCapture(drag.id);
  drag = null;

  if (!wasMoved) return;
  // Der Klick nach einem Zug darf nicht zusätzlich als Tippen zählen.
  suppressClick = true;
  setTimeout(() => { suppressClick = false; }, 350);
  const to = squareFromPoint(event.clientX, event.clientY);
  if (to && to !== from) {
    if (!tryMove(from, to)) { clearSelection(); render(); }
  } else {
    render();
  }
}

boardEl.addEventListener("pointerup", endDrag);
boardEl.addEventListener("pointercancel", () => {
  if (!drag) return;
  drag.cell.classList.remove("dragging");
  if (ghost) { ghost.remove(); ghost = null; }
  releaseCapture(drag.id);
  drag = null;
  render();
});

boardEl.addEventListener("click", event => {
  if (suppressClick) { suppressClick = false; return; }
  const cell = event.target.closest(".square");
  if (cell) handleTap(cell.dataset.square);
});

// Tastatur: Pfeiltasten bewegen den Fokus, Enter/Space wählt.
boardEl.addEventListener("keydown", event => {
  const cell = event.target.closest(".square");
  if (!cell) return;
  const index = Number(cell.dataset.index);
  let next = null;
  if (event.key === "ArrowRight") next = index % 8 < 7 ? index + 1 : index;
  if (event.key === "ArrowLeft") next = index % 8 > 0 ? index - 1 : index;
  if (event.key === "ArrowDown") next = index < 56 ? index + 8 : index;
  if (event.key === "ArrowUp") next = index > 7 ? index - 8 : index;
  if (next !== null) {
    event.preventDefault();
    cells[next].focus();
  }
});

// ---------- Umwandlung ----------

let pendingPromotion = null;

function askPromotion(from, to, matching) {
  pendingPromotion = { from, to, matching };
  const color = game.turn();
  promotionChoices.innerHTML = "";
  for (const type of ["q", "r", "b", "n"]) {
    const option = matching.find(move => move.promotion === type);
    if (!option) continue;
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-label", PIECE_NAMES[type]);
    button.title = PIECE_NAMES[type];
    button.innerHTML = pieceSvg(type, color, design.pieceSet);
    button.addEventListener("click", () => {
      promotionOverlay.hidden = true;
      pendingPromotion = null;
      applyPlayerMove({ from, to, promotion: type });
    });
    promotionChoices.appendChild(button);
  }
  promotionOverlay.hidden = false;
  promotionChoices.querySelector("button")?.focus();
}

// ---------- Bot ----------

function startWorker() {
  if (workerBroken) return;
  try {
    worker = new Worker("/Spiele/Schach/worker.js", { type: "module" });
    worker.onmessage = event => {
      const data = event.data || {};
      if (!pendingSearch || data.id !== pendingSearch.token) return;
      const resolve = pendingSearch.resolve;
      pendingSearch = null;
      resolve(data.move ?? null);
    };
    worker.onerror = () => {
      // Worker geht nicht (alter Browser o. ä.) → auf dem Hauptthread rechnen.
      workerBroken = true;
      try { worker.terminate(); } catch { /* egal */ }
      worker = null;
      if (pendingSearch) {
        const { payload, resolve } = pendingSearch;
        pendingSearch = null;
        resolve(safeChoose(payload));
      }
    };
  } catch {
    workerBroken = true;
    worker = null;
  }
}

function safeChoose(payload) {
  try { return chooseMove(payload); } catch { return null; }
}

function requestMove(kind) {
  const token = ++searchToken;
  const payload = {
    history: game.history(),
    level: Number(levelSelect.value),
    hint: kind === "hint"
  };
  return new Promise(resolve => {
    pendingSearch = { token, resolve, payload };
    if (worker && !workerBroken) {
      worker.postMessage({ id: token, ...payload });
    } else {
      // Ohne Worker kurz warten, damit die Oberfläche noch zeichnen kann.
      setTimeout(() => {
        if (!pendingSearch || pendingSearch.token !== token) return;
        pendingSearch = null;
        resolve(safeChoose(payload));
      }, 30);
    }
  });
}

function cancelSearch() {
  searchToken++;
  pendingSearch = null;
  thinking = false;
  if (worker) {
    // Laufende Rechnung wirklich stoppen und neu starten.
    try { worker.terminate(); } catch { /* egal */ }
    worker = null;
    startWorker();
  }
}

// Der Bot soll immer mindestens zwei Sekunden "nachdenken", auch wenn er
// schon nach wenigen Millisekunden fertig ist. Das wirkt ruhiger und gibt
// Zeit, den eigenen Zug noch einmal zu sehen.
const MIN_BOT_MS = 2000;

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function askBot() {
  if (mode !== "bot" || finished || game.turn() === playerColor) return;
  thinking = true;
  render();
  const token = searchToken + 1;
  const startedAt = Date.now();
  const move = await requestMove("bot");
  // Wurde inzwischen ein neues Spiel gestartet oder zurückgenommen?
  if (token !== searchToken || finished) { thinking = false; render(); return; }

  // Restliche Mindest-Denkzeit abwarten. Währenddessen bleibt "thinking"
  // wahr, damit niemand ziehen kann und die Anzeige weiter läuft.
  const remaining = MIN_BOT_MS - (Date.now() - startedAt);
  if (remaining > 0) {
    await wait(remaining);
    // In der Wartezeit kann ebenfalls abgebrochen worden sein.
    if (token !== searchToken || finished) { thinking = false; render(); return; }
  }
  thinking = false;

  if (!move) { checkFinished(); render(); return; }
  try {
    game.move({ from: move.from, to: move.to, promotion: move.promotion });
  } catch {
    // Sollte nie passieren – Engine liefert nur legale Züge.
    console.error("Bot-Zug abgelehnt:", move);
  }
  clearSelection();
  clearTip();
  render();
  checkFinished();
}

// ---------- Spielende ----------

function checkFinished() {
  let message = null;
  let kind = "draw";
  let info = null;

  if (game.isCheckmate()) {
    const winner = game.turn() === "w" ? "b" : "w";
    info = { result: winner === "w" ? "white" : "black", reason: "checkmate" };
    if (winner === playerColor) {
      message = "Schachmatt – du hast gewonnen! 🎉";
      kind = "win";
    } else {
      message = "Schachmatt – der Bot hat gewonnen.";
      kind = "lose";
    }
  } else if (game.isStalemate()) {
    message = "Patt – unentschieden.";
    info = { result: "draw", reason: "stalemate" };
  } else if (game.isThreefoldRepetition()) {
    message = "Zugwiederholung – unentschieden.";
    info = { result: "draw", reason: "repetition" };
  } else if (game.isInsufficientMaterial()) {
    message = "Zu wenig Material für ein Matt – unentschieden.";
    info = { result: "draw", reason: "material" };
  } else if (game.isDraw()) {
    message = "Remis (50-Züge-Regel).";
    info = { result: "draw", reason: "fifty" };
  }

  if (!message) return false;
  finished = message;
  finishedKind = kind;
  finishedInfo = info;
  render();
  showGameOver(message, kind);
  return true;
}

function showGameOver(message, kind) {
  gameOverTitle.textContent = kind === "win" ? "Gewonnen!"
    : kind === "lose" ? "Verloren" : "Unentschieden";
  gameOverText.textContent = message;
  gameOverOverlay.hidden = false;
  document.getElementById("gameOverNewGame").focus();
  updateReviewButton();
}

// ---------- Tipp ----------

function clearTip() {
  tip = null;
  if (tipTimer) { clearTimeout(tipTimer); tipTimer = null; }
}

async function showHint() {
  if (!playable()) return;
  thinking = true;
  render();
  const token = searchToken + 1;
  const move = await requestMove("hint");
  if (token !== searchToken) { thinking = false; render(); return; }
  thinking = false;
  if (move) {
    tip = { from: move.from, to: move.to };
    tipTimer = setTimeout(() => { tip = null; render(); }, 5000);
  }
  render();
}

// ---------- Neues Spiel / Zurück / Aufgeben ----------

function newGame() {
  const analysisCardEl = document.getElementById("analysisCard");
  if (analysisCardEl) analysisCardEl.hidden = true;
  if (reviewCard) reviewCard.hidden = true;
  reviewDone = false;
  reviewBusy = false;
  renderReviewInto(reviewStatus, reviewBody, { state: "idle" });
  updateReviewButton();
  cancelSearch();
  clearTip();
  clearSelection();
  finished = false;
  finishedKind = "";
  finishedInfo = null;
  gameOverShown = false;
  gameOverOverlay.hidden = true;
  promotionOverlay.hidden = true;
  resignOverlay.hidden = true;
  game = new Chess();

  const choice = sideSelect.value;
  playerColor = choice === "random"
    ? (Math.random() < 0.5 ? "w" : "b")
    : choice;
  flipped = playerColor === "b";

  render();
  if (playerColor === "b") askBot();
}

function undo() {
  cancelSearch();
  clearTip();
  if (game.history().length === 0) return;
  finished = false;
  finishedKind = "";
  finishedInfo = null;
  gameOverOverlay.hidden = true;
  resignOverlay.hidden = true;
  game.undo();
  // Immer bis zum eigenen Zug zurücknehmen.
  if (game.turn() !== playerColor && game.history().length > 0) game.undo();
  clearSelection();
  render();
  if (game.turn() !== playerColor) askBot();
}

const resignOverlay = document.getElementById("resignOverlay");

function askResign() {
  if (finished || game.history().length === 0) return;
  resignOverlay.hidden = false;
  document.getElementById("resignCancel").focus();
}

function resign() {
  resignOverlay.hidden = true;
  if (finished) return;
  if (mode === "online") {
    runOnlineAction(() => online.resign(), "Aufgeben fehlgeschlagen.");
    return;
  }
  cancelSearch();
  finished = "Du hast aufgegeben – der Bot gewinnt.";
  finishedKind = "lose";
  finishedInfo = { result: game.turn() === "w" ? "black" : "white", reason: "resign" };
  render();
  showGameOver(finished, "lose");
}

document.getElementById("resignConfirm").addEventListener("click", resign);
document.getElementById("resignCancel").addEventListener("click", () => {
  resignOverlay.hidden = true;
});

// ---------- Online zu zweit ----------

const RESULT_TEXT = {
  checkmate: "Schachmatt",
  resign: "Aufgegeben",
  timeout: "Zeit abgelaufen",
  stalemate: "Patt",
  material: "Zu wenig Material für ein Matt",
  repetition: "Zugwiederholung",
  fifty: "Remis nach der 50-Züge-Regel",
  agreed: "Remis vereinbart"
};

function seatName(seat) {
  return seat === "w" ? "Weiß" : "Schwarz";
}

function onlineEndText(state) {
  const reason = RESULT_TEXT[state.reason] ?? "Spiel beendet";
  if (state.result === "draw") return `${reason} – unentschieden.`;
  const myResult = state.seat === "w" ? "white" : "black";
  return state.result === myResult
    ? `${reason} – du hast gewonnen! 🎉`
    : `${reason} – dein Gegner hat gewonnen.`;
}

function onlineEndKind(state) {
  if (state.result === "draw") return "draw";
  const myResult = state.seat === "w" ? "white" : "black";
  return state.result === myResult ? "win" : "lose";
}

function showOnlineError(element, message) {
  if (!element) return;
  element.textContent = message || "";
  element.hidden = !message;
}

// Führt eine Online-Aktion aus und zeigt Fehler sauber an.
async function runOnlineAction(action, fallbackMessage, errorElement = onlineActionError) {
  if (!online) return null;
  onlineBusy = true;
  showOnlineError(errorElement, "");
  render();
  try {
    const result = await action();
    onlineBusy = false;
    render();
    return result;
  } catch (error) {
    onlineBusy = false;
    showOnlineError(errorElement, error?.message || fallbackMessage);
    render();
    return null;
  }
}

async function submitOnlineMove(move) {
  if (!online || !onlineState) return;
  // Zug sofort anzeigen, damit es sich nicht träge anfühlt. Der Server
  // bestätigt ihn; bei einem Fehler wird die Stellung zurückgesetzt.
  const before = game.fen();
  try {
    game.move(move);
  } catch {
    return;
  }
  clearSelection();
  clearTip();
  onlineBusy = true;
  showOnlineError(onlineActionError, "");
  render();
  try {
    await online.move(move);
    onlineBusy = false;
    render();
  } catch (error) {
    onlineBusy = false;
    // Zurück auf den bestätigten Stand.
    game = new Chess(before);
    showOnlineError(onlineActionError, error?.message || "Zug konnte nicht übertragen werden.");
    render();
  }
}

// Übernimmt einen Spielstand vom Server und baut die Stellung daraus auf.
function applyOnlineState(state) {
  if (!state) return;
  const seatChanged = onlineSeat !== state.seat;
  onlineState = state;
  onlineSeat = state.seat;
  playerColor = state.seat;
  if (seatChanged) flipped = state.seat === "b";

  game = new Chess();
  for (const san of state.moves) {
    try { game.move(san); } catch { break; }
  }

  // Uhr-Basis für die lokale Anzeige zwischen zwei Abfragen.
  clockBase = state.clock && state.clock.initial > 0
    ? {
      white: state.clock.white,
      black: state.clock.black,
      running: state.clock.running,
      at: Date.now()
    }
    : null;

  clearSelection();
  clearTip();

  if (state.status === "finished") {
    finished = onlineEndText(state);
    finishedKind = onlineEndKind(state);
    if (!gameOverShown) {
      gameOverShown = true;
      showGameOver(finished, finishedKind);
    }
  } else {
    finished = false;
    finishedKind = "";
    gameOverShown = false;
    gameOverOverlay.hidden = true;
  }

  startClockTimer();
  render();
}

function startClockTimer() {
  if (clockTimer) { clearInterval(clockTimer); clockTimer = null; }
  if (mode !== "online" || !clockBase) return;
  clockTimer = setInterval(renderClocks, 100);
}

function renderClocks() {
  const show = mode === "online" && !!clockBase &&
    onlineState?.status !== "waiting";
  clockOpponentRow.hidden = !show;
  clockSelfRow.hidden = !show;
  if (!show) return;

  const elapsed = Date.now() - clockBase.at;
  let white = clockBase.white;
  let black = clockBase.black;
  if (clockBase.running === "w") white = Math.max(0, white - elapsed);
  if (clockBase.running === "b") black = Math.max(0, black - elapsed);

  const mine = playerColor === "w" ? white : black;
  const theirs = playerColor === "w" ? black : white;
  const myTurn = clockBase.running === playerColor;

  clockSelfLabel.textContent = `Du (${seatName(playerColor)})`;
  clockOpponentLabel.textContent = `Gegner (${seatName(playerColor === "w" ? "b" : "w")})`;
  clockSelfTime.textContent = formatClock(mine);
  clockOpponentTime.textContent = formatClock(theirs);

  clockSelfRow.classList.toggle("running", myTurn && onlineState?.status === "active");
  clockOpponentRow.classList.toggle("running", !myTurn && onlineState?.status === "active");
  clockSelfRow.classList.toggle("low", mine < 30000);
  clockOpponentRow.classList.toggle("low", theirs < 30000);
}

function renderOnline() {
  const inGame = !!onlineState;
  onlineStart.hidden = inGame;
  onlineActive.hidden = !inGame;
  renderClocks();

  if (!inGame) {
    drawOfferBar.hidden = true;
    return;
  }

  onlineCodeDisplay.textContent = onlineState.code;
  onlineShareHint.textContent = onlineState.status === "waiting"
    ? "Gib diesen Code auf dem zweiten Gerät ein. Sobald jemand beitritt, geht es los."
    : `Du spielst ${seatName(onlineState.seat)}.`;

  // Verbindung und Anwesenheit des Gegners
  onlineConnection.className = "online-connection";
  if (onlineState.status === "waiting") {
    onlineConnection.textContent = "Noch niemand beigetreten.";
  } else if (onlineState.status === "finished") {
    onlineConnection.textContent = "Spiel beendet.";
  } else if (onlineState.opponentPresent) {
    onlineConnection.textContent = "Gegner ist verbunden.";
    onlineConnection.classList.add("ok");
  } else {
    onlineConnection.textContent = "Gegner ist gerade nicht da – die Uhr läuft weiter.";
    onlineConnection.classList.add("warn");
  }

  const active = onlineState.status === "active";
  onlineDrawButton.disabled = !active || onlineBusy ||
    onlineState.drawOffer === onlineState.seat;
  onlineDrawButton.textContent = onlineState.drawOffer === onlineState.seat
    ? "Remis angeboten"
    : "Remis anbieten";
  onlineLeaveButton.disabled = onlineBusy;

  const opponentOffers = active && onlineState.drawOffer &&
    onlineState.drawOffer !== onlineState.seat;
  drawOfferBar.hidden = !opponentOffers;
}

function setConnectionStatus(info) {
  if (mode !== "online") return;
  if (info.kind === "online") {
    onlineConnection.classList.remove("bad");
    return;
  }
  onlineConnection.className = "online-connection " +
    (info.kind === "offline" ? "bad" : "warn");
  onlineConnection.textContent = info.text;
}

function ensureOnlineClient() {
  if (online) return online;
  online = createOnlineClient({
    onState: state => { if (mode === "online") applyOnlineState(state); },
    onStatus: setConnectionStatus,
    onLost: reason => {
      onlineState = null;
      onlineSeat = null;
      clockBase = null;
      finished = false;
      finishedKind = "";
      gameOverShown = false;
      gameOverOverlay.hidden = true;
      game = new Chess();
      playerColor = "w";
      flipped = false;
      showOnlineError(onlineStartError, reason);
      if (clockTimer) { clearInterval(clockTimer); clockTimer = null; }
      render();
    }
  });
  return online;
}

const modeLocalButton = document.getElementById("modeLocalButton");

function switchMode(next) {
  if (mode === next) return;
  mode = next;
  modeBotButton.setAttribute("aria-pressed", String(next === "bot"));
  if (modeLocalButton) modeLocalButton.setAttribute("aria-pressed", String(next === "local"));
  modeOnlineButton.setAttribute("aria-pressed", String(next === "online"));
  boardEl.classList.toggle("local-pvp", next === "local");
  if (botCard) botCard.hidden = next !== "bot";
  showOnlineError(onlineStartError, "");
  showOnlineError(onlineActionError, "");

  if (next === "online") {
    cancelSearch();
    clearTip();
    clearSelection();
    finished = false;
    finishedKind = "";
    gameOverShown = false;
    gameOverOverlay.hidden = true;
    ensureOnlineClient();
    if (online.session) {
      // Vorhandenes Spiel fortsetzen.
      online.resume().catch(error => {
        showOnlineError(onlineStartError, error?.message || "Spiel konnte nicht geladen werden.");
        render();
      });
      render();
    } else {
      onlineState = null;
      game = new Chess();
      playerColor = "w";
      flipped = false;
      render();
    }
    return;
  }

  // Zurück zum Computer: Online-Sitzung behalten, aber nicht weiter abfragen.
  online?.stop();
  if (clockTimer) { clearInterval(clockTimer); clockTimer = null; }
  onlineState = null;
  onlineSeat = null;
  clockBase = null;
  gameOverOverlay.hidden = true;
  newGame();
}

// ---------- Design ----------

function buildDesignControls() {
  themeSwatches.innerHTML = "";
  for (const group of THEME_GROUPS) {
    const themes = BOARD_THEMES.filter(theme => theme.group === group.id);
    if (themes.length === 0) continue;

    const block = document.createElement("div");
    block.className = "swatch-group";
    const heading = document.createElement("h4");
    heading.className = "swatch-heading";
    heading.textContent = group.name;
    block.appendChild(heading);

    const grid = document.createElement("div");
    grid.className = "swatches";

    for (const theme of themes) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "swatch";
      button.dataset.theme = theme.id;
      button.setAttribute("aria-pressed", String(design.theme === theme.id));
      button.title = `${theme.name} – helle Felder ${theme.light}, dunkle Felder ${theme.dark}`;
      // Kleines Schachbrett-Muster (2 Reihen) plus Farbe der Zugmarkierung.
      const preview = [0, 1, 2, 3, 4, 5, 6, 7].map(i => {
        const row = Math.floor(i / 4);
        const isLight = (i + row) % 2 === 0;
        return `<span style="background:${isLight ? theme.light : theme.dark}"></span>`;
      }).join("");
      button.innerHTML =
        `<span class="preview">${preview}</span>` +
        `<span class="swatch-name">${theme.name}</span>` +
        `<span class="swatch-mark" style="background:${theme.mark}"></span>`;
      button.addEventListener("click", () => {
        design = applyTheme(design, theme.id);
        saveDesign(design);
        refreshDesign();
      });
      grid.appendChild(button);
    }
    block.appendChild(grid);
    themeSwatches.appendChild(block);
  }

  pieceSetSelect.innerHTML = "";
  for (const set of PIECE_SETS) {
    const option = document.createElement("option");
    option.value = set.id;
    option.textContent = set.name;
    pieceSetSelect.appendChild(option);
  }
}

function refreshDesign() {
  applyDesign(design, boardEl);
  for (const [key, input] of Object.entries(colorInputs)) {
    if (input) input.value = design[key];
  }
  pieceSetSelect.value = getPieceSet(design.pieceSet).id;
  pieceSetHint.textContent = getPieceSet(design.pieceSet).hint;
  coordsToggle.checked = design.coords;
  themeSwatches.querySelectorAll(".swatch").forEach(button => {
    button.setAttribute("aria-pressed", String(button.dataset.theme === design.theme));
  });
  render();
  // Ein offener Umwandlungs-Dialog bekommt die neuen Farben/Figuren.
  if (!promotionOverlay.hidden && pendingPromotion) {
    askPromotion(pendingPromotion.from, pendingPromotion.to, pendingPromotion.matching);
  }
}

for (const [key, input] of Object.entries(colorInputs)) {
  input?.addEventListener("input", () => {
    design = { ...design, [key]: input.value, theme: "custom" };
    saveDesign(design);
    applyDesign(design, boardEl);
    themeSwatches.querySelectorAll(".swatch").forEach(button =>
      button.setAttribute("aria-pressed", "false"));
  });
}

pieceSetSelect.addEventListener("change", () => {
  design = { ...design, pieceSet: pieceSetSelect.value };
  saveDesign(design);
  pieceSetHint.textContent = getPieceSet(design.pieceSet).hint;
  applyDesign(design, boardEl);
  render();
});

coordsToggle.addEventListener("change", () => {
  design = { ...design, coords: coordsToggle.checked };
  saveDesign(design);
  applyDesign(design, boardEl);
  render();
});

document.getElementById("resetDesignButton").addEventListener("click", () => {
  design = { ...DEFAULT_DESIGN };
  saveDesign(design);
  refreshDesign();
});

// ---------- Bedienung verdrahten ----------

levelSelect.innerHTML = "";
for (const level of LEVELS) {
  const option = document.createElement("option");
  option.value = String(level.id);
  option.textContent = `${level.id} – ${level.name}`;
  levelSelect.appendChild(option);
}
levelSelect.value = "2";

function updateLevelHint() {
  const level = LEVELS.find(item => item.id === Number(levelSelect.value)) ?? LEVELS[1];
  levelHint.textContent = level.hint;
}
levelSelect.addEventListener("change", updateLevelHint);

newGameButton.addEventListener("click", newGame);
undoButton.addEventListener("click", undo);
hintButton.addEventListener("click", showHint);
flipButton.addEventListener("click", () => { flipped = !flipped; render(); });
resignButton.addEventListener("click", askResign);
document.getElementById("gameOverNewGame").addEventListener("click", () => {
  if (mode === "online") {
    // Online gibt es kein "nochmal" – zurück zur Code-Eingabe.
    gameOverOverlay.hidden = true;
    leaveOnline();
    return;
  }
  newGame();
});
document.getElementById("gameOverClose").addEventListener("click", () => {
  gameOverOverlay.hidden = true;
});

// ---------- Online-Bedienung ----------

onlineClockSelect.innerHTML = "";
for (const option of CLOCK_OPTIONS) {
  const element = document.createElement("option");
  element.value = String(option.seconds);
  element.textContent = option.label;
  onlineClockSelect.appendChild(element);
}
onlineClockSelect.value = "600";

modeBotButton.addEventListener("click", () => switchMode("bot"));
if (modeLocalButton) modeLocalButton.addEventListener("click", () => switchMode("local"));
modeOnlineButton.addEventListener("click", () => switchMode("online"));

onlineCreateButton.addEventListener("click", async () => {
  showOnlineError(onlineStartError, "");
  ensureOnlineClient();
  onlineCreateButton.disabled = true;
  try {
    const sideEl = document.getElementById("onlineSideSelect");
    await online.create(Number(onlineClockSelect.value), sideEl ? sideEl.value : "w");
  } catch (error) {
    showOnlineError(onlineStartError, error?.message || "Spiel konnte nicht angelegt werden.");
  } finally {
    onlineCreateButton.disabled = false;
    render();
  }
});

async function joinWithCode() {
  const code = onlineCodeInput.value.trim().toUpperCase().replace(/[\s-]/g, "");
  if (code.length !== 6) {
    showOnlineError(onlineStartError, "Der Code hat 6 Zeichen, zum Beispiel ABC234.");
    return;
  }
  showOnlineError(onlineStartError, "");
  ensureOnlineClient();
  onlineJoinButton.disabled = true;
  try {
    await online.join(code);
    onlineCodeInput.value = "";
  } catch (error) {
    showOnlineError(onlineStartError, error?.message || "Beitreten fehlgeschlagen.");
  } finally {
    onlineJoinButton.disabled = false;
    render();
  }
}

onlineJoinButton.addEventListener("click", joinWithCode);
onlineCodeInput.addEventListener("keydown", event => {
  if (event.key === "Enter") { event.preventDefault(); joinWithCode(); }
});
onlineCodeInput.addEventListener("input", () => {
  // Automatisch großschreiben und auf 6 Zeichen begrenzen.
  const clean = onlineCodeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  if (clean !== onlineCodeInput.value) onlineCodeInput.value = clean;
});

// Öffentliche Lobby: per „Gegner suchen" automatisch mit jemandem
// zusammenfinden, der dasselbe klickt.
let lobbyHandle = null;

function setSearchUi(searching, text) {
  if (onlineSearchButton) {
    onlineSearchButton.textContent = searching ? "Suche abbrechen" : "Gegner suchen";
  }
  if (onlineSearchStatus) {
    onlineSearchStatus.hidden = !text;
    onlineSearchStatus.textContent = text || "";
  }
}

if (onlineSearchButton) {
  onlineSearchButton.addEventListener("click", () => {
    if (lobbyHandle) {
      lobbyHandle.cancel();
      lobbyHandle = null;
      setSearchUi(false, "");
      return;
    }
    showOnlineError(onlineStartError, "");
    setSearchUi(true, "Suche nach einem Gegner …");
    lobbyHandle = window.FkgLobby.search("chess", {
      clock: Number(onlineClockSelect.value),
      onUpdate: async update => {
        if (update.phase === "searching") {
          setSearchUi(true, update.message || "Suche nach einem Gegner …");
          return;
        }
        if (update.phase === "cancelled") {
          setSearchUi(false, "");
          return;
        }
        lobbyHandle = null;
        if (update.phase === "error") {
          setSearchUi(false, "");
          showOnlineError(onlineStartError, update.message || "Suche fehlgeschlagen.");
          return;
        }
        // matched: Spiel wie gewohnt übernehmen.
        setSearchUi(false, "Gegner gefunden!");
        ensureOnlineClient();
        try {
          await online.adoptMatched(update.code, update.token, update.seat);
        } catch (error) {
          showOnlineError(onlineStartError, error?.message || "Spiel konnte nicht geladen werden.");
        }
        render();
        setSearchUi(false, "");
      }
    });
  });
}

onlineCopyButton.addEventListener("click", async () => {
  const code = onlineState?.code ?? "";
  if (!code) return;
  let copied = false;
  try {
    await navigator.clipboard.writeText(code);
    copied = true;
  } catch {
    // Fallback für Browser ohne Clipboard-Rechte (z. B. eingebettete Ansicht).
    try {
      onlineCodeInput.value = code;
      onlineStart.hidden = false;
      onlineCodeInput.select();
      copied = document.execCommand("copy");
      onlineStart.hidden = !!onlineState;
    } catch { copied = false; }
  }
  onlineCopyButton.textContent = copied ? "Kopiert ✓" : "Code: " + code;
  setTimeout(() => { onlineCopyButton.textContent = "Kopieren"; }, 2000);
});

onlineDrawButton.addEventListener("click", () => {
  runOnlineAction(() => online.offerDraw(), "Remis-Angebot fehlgeschlagen.");
});
drawAcceptButton.addEventListener("click", () => {
  runOnlineAction(() => online.acceptDraw(), "Annehmen fehlgeschlagen.");
});
drawDeclineButton.addEventListener("click", () => {
  runOnlineAction(() => online.declineDraw(), "Ablehnen fehlgeschlagen.");
});

async function leaveOnline() {
  if (!online) return;
  onlineBusy = true;
  render();
  try {
    await online.leave();
  } finally {
    onlineBusy = false;
    onlineState = null;
    onlineSeat = null;
    clockBase = null;
    finished = false;
    finishedKind = "";
    gameOverShown = false;
    gameOverOverlay.hidden = true;
    if (clockTimer) { clearInterval(clockTimer); clockTimer = null; }
    game = new Chess();
    playerColor = "w";
    flipped = false;
    showOnlineError(onlineActionError, "");
    render();
  }
}

onlineLeaveButton.addEventListener("click", () => {
  if (onlineState?.status === "active" &&
      !confirmLeave("Möchtest du das Spiel verlassen? Dein Gegner wartet dann weiter und deine Uhr läuft ab.")) {
    return;
  }
  leaveOnline();
});

// Eigene Rückfrage statt window.confirm (wird in eingebetteten Ansichten blockiert).
const leaveOverlay = document.getElementById("leaveOverlay");
const leaveOverlayText = document.getElementById("leaveOverlayText");

function confirmLeave(message) {
  leaveOverlayText.textContent = message;
  leaveOverlay.hidden = false;
  document.getElementById("leaveCancelButton").focus();
  return false;
}

document.getElementById("leaveConfirmButton").addEventListener("click", () => {
  leaveOverlay.hidden = true;
  leaveOnline();
});
document.getElementById("leaveCancelButton").addEventListener("click", () => {
  leaveOverlay.hidden = true;
});

document.addEventListener("keydown", event => {
  if (event.key !== "Escape") return;
  if (!promotionOverlay.hidden) return; // Umwandlung muss gewählt werden
  if (!leaveOverlay.hidden) { leaveOverlay.hidden = true; return; }
  if (!resignOverlay.hidden) { resignOverlay.hidden = true; return; }
  if (!gameOverOverlay.hidden) { gameOverOverlay.hidden = true; return; }
  if (selected) { clearSelection(); render(); }
});

// ---------- Postgame-Analyse ----------

const analyzeGameButton = document.getElementById("analyzeGameButton");
const analysisCard = document.getElementById("analysisCard");
const analysisEval = document.getElementById("analysisEval");
const evalBarWhite = document.getElementById("evalBarWhite");
const analysisStatus = document.getElementById("analysisStatus");
const analysisPrevBtn = document.getElementById("analysisPrevBtn");
const analysisNextBtn = document.getElementById("analysisNextBtn");
const analysisPlyLabel = document.getElementById("analysisPlyLabel");
const analysisSummary = document.getElementById("analysisSummary");

let analysisData = null;
let analysisPly = 0;

function showAnalysisPly(ply) {
  if (!analysisData) return;
  analysisPly = Math.max(0, Math.min(analysisData.entries.length, ply));
  if (analysisPly === 0) {
    game = new Chess();
    analysisEval.textContent = "0.0";
    evalBarWhite.style.transform = "scaleX(0.5)";
    analysisPlyLabel.textContent = "Start";
    analysisStatus.textContent = "Ausgangsstellung";
  } else {
    const entry = analysisData.entries[analysisPly - 1];
    game = new Chess(entry.fen);
    analysisEval.textContent = entry.evalText;
    const clamped = Math.max(-600, Math.min(600, entry.evalWhite));
    const pct = Math.round(50 + (clamped / 600) * 45);
    evalBarWhite.style.transform = `scaleX(${pct / 100})`;
    analysisPlyLabel.textContent = `Zug ${Math.ceil(entry.ply / 2)} (${entry.side === "w" ? "Weiß" : "Schwarz"})`;
    analysisStatus.innerHTML =
      `<span class="analysis-badge" style="background:${entry.category.color}">${entry.category.symbol}</span>` +
      `${entry.san} – <strong>${entry.category.label}</strong>` +
      (entry.bestSan && entry.bestSan !== entry.san ? ` (Besser: ${entry.bestSan})` : "");
  }
  analysisPrevBtn.disabled = analysisPly <= 0;
  analysisNextBtn.disabled = analysisPly >= analysisData.entries.length;
  render();
}

if (analyzeGameButton) {
  analyzeGameButton.addEventListener("click", async () => {
    if (!finished) return;
    const moves = game.history();
    if (moves.length === 0) return;

    gameOverOverlay.hidden = true;
    analysisCard.hidden = false;
    analysisSummary.innerHTML = "";
    analysisStatus.textContent = "Analysiere Partie …";
    analysisPrevBtn.disabled = true;
    analysisNextBtn.disabled = true;

    analysisData = await analyzeGame(moves, (done, total) => {
      analysisStatus.textContent = `Analysiere Zug ${done} von ${total} …`;
    });

    const s = analysisData.summary;
    analysisSummary.innerHTML = CATEGORIES.map(cat =>
      `<div><span class="analysis-badge" style="background:${cat.color}">${cat.symbol}</span>` +
      `${cat.label}: Weiß ${s.w[cat.id]} · Schwarz ${s.b[cat.id]}</div>`
    ).join("");

    showAnalysisPly(analysisData.entries.length);
  });
}

if (analysisPrevBtn) analysisPrevBtn.addEventListener("click", () => showAnalysisPly(analysisPly - 1));
if (analysisNextBtn) analysisNextBtn.addEventListener("click", () => showAnalysisPly(analysisPly + 1));

// ---------- KI-Partie-Review ----------
// Online: Spielcode + Token. Lokal (Bot / zu zweit): die Züge gehen direkt
// mit, begrenzt durch eine Tages-Rate pro Browser.
// Der Gemini-Schlüssel liegt ausschließlich als Secret auf dem Server.

const reviewGameButton = document.getElementById("reviewGameButton");
const reviewCard = document.getElementById("reviewCard");
const reviewStatus = document.getElementById("reviewStatus");
const reviewBody = document.getElementById("reviewBody");
let reviewBusy = false;
let reviewDone = false;

function updateReviewButton() {
  if (!reviewGameButton) return;
  const session = mode === "online" ? loadSession() : null;
  reviewGameButton.hidden = !reviewButtonVisible({
    mode,
    finished: Boolean(finished),
    hasSession: Boolean(session)
  }) || reviewDone;
  reviewGameButton.disabled = reviewBusy;
}

if (reviewGameButton) {
  reviewGameButton.addEventListener("click", async () => {
    if (!finished || reviewBusy || reviewDone) return;
    const session = mode === "online" ? loadSession() : null;
    if (mode === "online" && !session) return;

    gameOverOverlay.hidden = true;
    reviewCard.hidden = false;
    reviewBusy = true;
    updateReviewButton();
    renderReviewInto(reviewStatus, reviewBody, { state: "loading" });

    try {
      const data = session
        ? await requestReview(session.code, session.token)
        : await requestLocalReview(
            game.history(),
            finishedInfo?.result || "draw",
            finishedInfo?.reason || "resign",
            reviewClientId()
          );
      reviewDone = true;
      renderReviewInto(reviewStatus, reviewBody, { state: "done", review: data.review });
    } catch (error) {
      // 409: Review gibt es schon (oder Partie läuft noch) – Button bleibt aus.
      if (error?.status === 409) reviewDone = true;
      renderReviewInto(reviewStatus, reviewBody, {
        state: "error",
        message: error?.message || "Das Review konnte nicht erstellt werden."
      });
    } finally {
      reviewBusy = false;
      updateReviewButton();
    }
  });
}

// ---------- Start ----------

buildDesignControls();
updateLevelHint();
applyDesign(design, boardEl);
refreshDesign();
startWorker();
render();

// War ein Online-Spiel offen, wird es beim Öffnen der Seite fortgesetzt.
if (loadSession()) {
  switchMode("online");
}
