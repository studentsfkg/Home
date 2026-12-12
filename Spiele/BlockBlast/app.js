import {
  BOARD_SIZE,
  createBoard,
  createTray,
  canPlace,
  placePiece,
  hasAnyMove
} from "./engine.js";

const BEST_KEY = "fkg-blockblast-best";

const boardEl = document.getElementById("board");
const trayEl = document.getElementById("tray");
const scoreEl = document.getElementById("scoreValue");
const bestEl = document.getElementById("bestValue");
const comboEl = document.getElementById("comboBanner");
const newGameBtn = document.getElementById("newGameButton");
const dragGhostEl = document.getElementById("dragGhost");
const gameOverOverlay = document.getElementById("gameOverOverlay");
const gameOverText = document.getElementById("gameOverText");
const playAgainBtn = document.getElementById("playAgainButton");

let board = createBoard();
let tray = createTray(board);
let score = 0;
let best = loadBest();
let combo = 0;
let selectedIndex = null;
let dragState = null; // { index, pointerId, isTouch, startX, startY, moved }

function loadBest() {
  try {
    return Number(localStorage.getItem(BEST_KEY) || 0) || 0;
  } catch {
    return 0;
  }
}

function saveBest(val) {
  try {
    localStorage.setItem(BEST_KEY, String(val));
  } catch {
    // Speicher nicht verfügbar
  }
}

function buildBoardCells() {
  boardEl.innerHTML = "";
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const cell = document.createElement("div");
      cell.className = "bb-cell";
      cell.dataset.row = String(r);
      cell.dataset.col = String(c);
      boardEl.appendChild(cell);
    }
  }
}

function renderBoard(preview = null) {
  const cells = boardEl.children;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const el = cells[r * BOARD_SIZE + c];
      const val = board[r][c];
      el.className = "bb-cell" + (val ? ` bb-c${val}` : "");
    }
  }

  if (preview) {
    const { piece, row, col, valid } = preview;
    const cls = valid ? "preview-valid" : "preview-invalid";
    for (let r = 0; r < piece.cells.length; r++) {
      for (let c = 0; c < piece.cells[0].length; c++) {
        if (!piece.cells[r][c]) continue;
        const br = row + r;
        const bc = col + c;
        if (br >= 0 && br < BOARD_SIZE && bc >= 0 && bc < BOARD_SIZE) {
          const el = cells[br * BOARD_SIZE + bc];
          el.classList.add(cls);
          if (valid) el.classList.add(`bb-c${piece.color}`);
        }
      }
    }
  }
}

function renderPieceGrid(piece) {
  const grid = document.createElement("div");
  grid.className = "piece-grid";
  grid.style.gridTemplateColumns = `repeat(${piece.cells[0].length}, auto)`;
  for (let r = 0; r < piece.cells.length; r++) {
    for (let c = 0; c < piece.cells[0].length; c++) {
      const cell = document.createElement("div");
      cell.className = piece.cells[r][c]
        ? `piece-cell bb-c${piece.color}`
        : "piece-cell off";
      grid.appendChild(cell);
    }
  }
  return grid;
}

function renderTray() {
  trayEl.innerHTML = "";
  tray.forEach((piece, index) => {
    const slot = document.createElement("div");
    slot.className = "tray-slot";
    slot.dataset.index = String(index);
    if (!piece) {
      slot.classList.add("empty");
    } else {
      if (selectedIndex === index) slot.classList.add("selected");
      if (dragState && dragState.index === index && dragState.moved) {
        slot.classList.add("dragging");
      }
      slot.appendChild(renderPieceGrid(piece));
      slot.addEventListener("pointerdown", e => onSlotPointerDown(e, index));
    }
    trayEl.appendChild(slot);
  });
}

function renderScores(lastResult = null) {
  scoreEl.textContent = String(score);
  bestEl.textContent = String(best);
  if (lastResult && lastResult.lines > 0) {
    const parts = [];
    if (lastResult.lines > 1) parts.push(`${lastResult.lines}× Linie!`);
    if (lastResult.combo > 1) parts.push(`Combo ×${lastResult.combo}!`);
    if (lastResult.boardEmpty) parts.push("Alles frei! +100");
    comboEl.textContent = parts.join(" · ") || `+${lastResult.points}`;
  } else {
    comboEl.textContent = "";
  }
}

function commitMove(index, row, col) {
  const piece = tray[index];
  if (!piece) return false;
  const res = placePiece(board, piece, row, col, combo);
  if (!res) return false;

  board = res.board;
  score += res.points;
  combo = res.combo;
  if (score > best) {
    best = score;
    saveBest(best);
  }
  tray[index] = null;
  selectedIndex = null;

  if (tray.every(p => p === null)) {
    tray = createTray(board);
  }

  renderBoard();
  renderTray();
  renderScores(res);

  if (!hasAnyMove(board, tray)) {
    gameOverText.textContent = `Du hast ${score} Punkte erreicht (Bestwert: ${best}).`;
    gameOverOverlay.hidden = false;
  }
  return true;
}

function getBoardTarget(clientX, clientY, piece, isTouch) {
  const rect = boardEl.getBoundingClientRect();
  // Auf Touch-Geräten liegt der Stein etwas über dem Finger, damit man ihn sieht
  const yOffset = isTouch ? -64 : 0;
  const px = clientX;
  const py = clientY + yOffset;

  if (px < rect.left - 24 || px > rect.right + 24 || py < rect.top - 24 || py > rect.bottom + 24) {
    return null;
  }

  const cellW = rect.width / BOARD_SIZE;
  const cellH = rect.height / BOARD_SIZE;
  const h = piece.cells.length;
  const w = piece.cells[0].length;

  const col = Math.round((px - rect.left) / cellW - w / 2);
  const row = Math.round((py - rect.top) / cellH - h / 2);

  return {
    row,
    col,
    valid: canPlace(board, piece.cells, row, col)
  };
}

function onSlotPointerDown(e, index) {
  if (e.button !== 0 && e.pointerType === "mouse") return;
  const piece = tray[index];
  if (!piece) return;

  e.preventDefault();
  dragState = {
    index,
    pointerId: e.pointerId,
    isTouch: e.pointerType === "touch",
    startX: e.clientX,
    startY: e.clientY,
    moved: false
  };

  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onPointerUp);
}

function onPointerMove(e) {
  if (!dragState || e.pointerId !== dragState.pointerId) return;
  const dx = e.clientX - dragState.startX;
  const dy = e.clientY - dragState.startY;
  if (!dragState.moved && Math.hypot(dx, dy) < 6) return;

  if (!dragState.moved) {
    dragState.moved = true;
    const piece = tray[dragState.index];
    const cellSize = Math.floor((boardEl.getBoundingClientRect().width - 16) / BOARD_SIZE) - 4;
    dragGhostEl.style.setProperty("--ghost-cell", `${Math.max(26, cellSize)}px`);
    dragGhostEl.innerHTML = "";
    dragGhostEl.appendChild(renderPieceGrid(piece));
    dragGhostEl.hidden = false;
    renderTray();
  }

  const yOffset = dragState.isTouch ? -64 : 0;
  dragGhostEl.style.left = `${e.clientX}px`;
  dragGhostEl.style.top = `${e.clientY + yOffset}px`;

  const piece = tray[dragState.index];
  const target = getBoardTarget(e.clientX, e.clientY, piece, dragState.isTouch);
  if (target) {
    renderBoard({ piece, row: target.row, col: target.col, valid: target.valid });
  } else {
    renderBoard();
  }
}

function onPointerUp(e) {
  if (!dragState || e.pointerId !== dragState.pointerId) return;
  const state = dragState;
  dragState = null;

  window.removeEventListener("pointermove", onPointerMove);
  window.removeEventListener("pointerup", onPointerUp);
  window.removeEventListener("pointercancel", onPointerUp);
  dragGhostEl.hidden = true;

  if (state.moved) {
    const piece = tray[state.index];
    const target = piece ? getBoardTarget(e.clientX, e.clientY, piece, state.isTouch) : null;
    if (target && target.valid) {
      commitMove(state.index, target.row, target.col);
    } else {
      renderBoard();
      renderTray();
    }
  } else {
    // Kurzes Tippen: Stein auswählen / abwählen
    selectedIndex = selectedIndex === state.index ? null : state.index;
    renderTray();
  }
}

// Antippen auf dem Spielfeld als Alternative zum Ziehen
boardEl.addEventListener("click", e => {
  if (selectedIndex === null) return;
  const cell = e.target.closest(".bb-cell");
  if (!cell) return;
  const row = Number(cell.dataset.row);
  const col = Number(cell.dataset.col);
  commitMove(selectedIndex, row, col);
});

function startNewGame() {
  board = createBoard();
  tray = createTray(board);
  score = 0;
  combo = 0;
  selectedIndex = null;
  gameOverOverlay.hidden = true;
  renderBoard();
  renderTray();
  renderScores();
}

newGameBtn.addEventListener("click", startNewGame);
playAgainBtn.addEventListener("click", startNewGame);

buildBoardCells();
renderBoard();
renderTray();
renderScores();
