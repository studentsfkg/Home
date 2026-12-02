// Schach-Oberfläche für FKG Students.
// Regeln: chess.js (BSD). Bot: eigene Engine, rechnet im Web-Worker.
// Alles läuft lokal im Browser – es werden keine Spieldaten verschickt.

import { Chess } from "./vendor/chess.js";
import { LEVELS, chooseMove } from "./engine.js";
import { PIECE_SETS, getPieceSet, pieceSvg, PIECE_NAMES } from "./pieces.js";
import {
  BOARD_THEMES, THEME_GROUPS, DEFAULT_DESIGN,
  loadDesign, saveDesign, applyTheme, applyDesign
} from "./design.js";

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
let finishedKind = "";
let tip = null;
let tipTimer = null;

let worker = null;
let workerBroken = false;
let searchToken = 0;
let pendingSearch = null;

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
  undoButton.disabled = game.history().length === 0 || thinking;
  hintButton.disabled = !playable();
  resignButton.disabled = finished || game.history().length === 0;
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

  fill(capturedWhiteEl, byWhite, "b",
    playerColor === "w" ? "Von dir geschlagen" : "Vom Bot geschlagen", diff);
  fill(capturedBlackEl, byBlack, "w",
    playerColor === "b" ? "Von dir geschlagen" : "Vom Bot geschlagen", -diff);
}

// ---------- Ziehen und Tippen ----------

function select(square) {
  const piece = game.get(square);
  if (!piece || piece.color !== playerColor) return;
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
  if (piece && piece.color === playerColor) {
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
  if (!piece || piece.color !== playerColor) return;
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
  if (finished || game.turn() === playerColor) return;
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

  if (game.isCheckmate()) {
    const winner = game.turn() === "w" ? "b" : "w";
    if (winner === playerColor) {
      message = "Schachmatt – du hast gewonnen! 🎉";
      kind = "win";
    } else {
      message = "Schachmatt – der Bot hat gewonnen.";
      kind = "lose";
    }
  } else if (game.isStalemate()) {
    message = "Patt – unentschieden.";
  } else if (game.isThreefoldRepetition()) {
    message = "Zugwiederholung – unentschieden.";
  } else if (game.isInsufficientMaterial()) {
    message = "Zu wenig Material für ein Matt – unentschieden.";
  } else if (game.isDraw()) {
    message = "Remis (50-Züge-Regel).";
  }

  if (!message) return false;
  finished = message;
  finishedKind = kind;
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
  cancelSearch();
  clearTip();
  clearSelection();
  finished = false;
  finishedKind = "";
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
  cancelSearch();
  finished = "Du hast aufgegeben – der Bot gewinnt.";
  finishedKind = "lose";
  render();
  showGameOver(finished, "lose");
}

document.getElementById("resignConfirm").addEventListener("click", resign);
document.getElementById("resignCancel").addEventListener("click", () => {
  resignOverlay.hidden = true;
});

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
document.getElementById("gameOverNewGame").addEventListener("click", newGame);
document.getElementById("gameOverClose").addEventListener("click", () => {
  gameOverOverlay.hidden = true;
});

document.addEventListener("keydown", event => {
  if (event.key !== "Escape") return;
  if (!promotionOverlay.hidden) return; // Umwandlung muss gewählt werden
  if (!resignOverlay.hidden) { resignOverlay.hidden = true; return; }
  if (!gameOverOverlay.hidden) { gameOverOverlay.hidden = true; return; }
  if (selected) { clearSelection(); render(); }
});

// ---------- Start ----------

buildDesignControls();
updateLevelHint();
applyDesign(design, boardEl);
refreshDesign();
startWorker();
render();
