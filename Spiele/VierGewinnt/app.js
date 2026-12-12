const ROWS = 6;
const COLS = 7;

const boardEl = document.getElementById("board");
const statusEl = document.getElementById("statusBar");
const modeSelect = document.getElementById("modeSelect");
const newBtn = document.getElementById("newBtn");

let grid = [];
let turn = 1;
let gameOver = false;
let winCells = [];

function init() {
  grid = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
  turn = 1;
  gameOver = false;
  winCells = [];
  statusEl.textContent = "Rot ist am Zug";
  render();
}

function dropRow(c) {
  for (let r = ROWS - 1; r >= 0; r--) {
    if (grid[r][c] === 0) return r;
  }
  return -1;
}

function findWin(player) {
  const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (grid[r][c] !== player) continue;
      for (const [dr, dc] of dirs) {
        const line = [[r, c]];
        for (let k = 1; k < 4; k++) {
          const nr = r + dr * k, nc = c + dc * k;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS || grid[nr][nc] !== player) break;
          line.push([nr, nc]);
        }
        if (line.length === 4) return line;
      }
    }
  }
  return null;
}

function isFull() {
  return grid[0].every(v => v !== 0);
}

function playCol(c) {
  if (gameOver) return;
  const r = dropRow(c);
  if (r === -1) return;

  grid[r][c] = turn;
  const win = findWin(turn);
  if (win) {
    winCells = win;
    gameOver = true;
    statusEl.textContent = `${turn === 1 ? "Rot" : "Gelb"} gewinnt!`;
    render();
    return;
  }
  if (isFull()) {
    gameOver = true;
    statusEl.textContent = "Unentschieden!";
    render();
    return;
  }

  turn = turn === 1 ? 2 : 1;
  statusEl.textContent = `${turn === 1 ? "Rot" : "Gelb"} ist am Zug`;
  render();

  if (modeSelect.value === "bot" && turn === 2 && !gameOver) {
    setTimeout(botMove, 320);
  }
}

function botMove() {
  if (gameOver) return;
  const valid = [];
  for (let c = 0; c < COLS; c++) if (dropRow(c) !== -1) valid.push(c);
  if (valid.length === 0) return;

  // 1. Sofort gewinnen
  for (const c of valid) {
    const r = dropRow(c);
    grid[r][c] = 2;
    const w = findWin(2);
    grid[r][c] = 0;
    if (w) { playCol(c); return; }
  }
  // 2. Gegner blocken
  for (const c of valid) {
    const r = dropRow(c);
    grid[r][c] = 1;
    const w = findWin(1);
    grid[r][c] = 0;
    if (w) { playCol(c); return; }
  }
  // 3. Mitte bevorzugen
  valid.sort((a, b) => Math.abs(a - 3) - Math.abs(b - 3));
  playCol(valid[0]);
}

function render() {
  boardEl.innerHTML = "";
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "vg-cell";
      if (grid[r][c] === 1) btn.classList.add("p1");
      if (grid[r][c] === 2) btn.classList.add("p2");
      if (winCells.some(([wr, wc]) => wr === r && wc === c)) btn.classList.add("win");
      btn.addEventListener("click", () => {
        if (modeSelect.value === "bot" && turn === 2) return;
        playCol(c);
      });
      boardEl.appendChild(btn);
    }
  }
}

modeSelect.addEventListener("change", init);
newBtn.addEventListener("click", init);
init();
