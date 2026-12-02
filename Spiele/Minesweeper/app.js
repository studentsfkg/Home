const LEVELS = {
  easy: { size: 9, mines: 10 },
  medium: { size: 12, mines: 24 },
  hard: { size: 16, mines: 45 }
};

const boardEl = document.getElementById("board");
const levelSelect = document.getElementById("levelSelect");
const flagModeBtn = document.getElementById("flagModeBtn");
const newBtn = document.getElementById("newBtn");
const minesLeftEl = document.getElementById("minesLeft");
const statusEl = document.getElementById("statusText");
const timerEl = document.getElementById("timerText");

let size = 9;
let mineCount = 10;
let grid = [];
let firstClick = true;
let gameOver = false;
let flagMode = false;
let seconds = 0;
let timerId = null;

function formatTime(s) {
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function startTimer() {
  clearInterval(timerId);
  seconds = 0;
  timerEl.textContent = "00:00";
  timerId = setInterval(() => {
    seconds++;
    timerEl.textContent = formatTime(seconds);
  }, 1000);
}

function initGame() {
  const cfg = LEVELS[levelSelect.value] || LEVELS.easy;
  size = cfg.size;
  mineCount = cfg.mines;
  firstClick = true;
  gameOver = false;
  clearInterval(timerId);
  seconds = 0;
  timerEl.textContent = "00:00";
  statusEl.textContent = "Bereit";
  minesLeftEl.textContent = String(mineCount);

  grid = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => ({ mine: false, open: false, flag: false, n: 0 }))
  );
  render();
}

function placeMines(safeR, safeC) {
  let placed = 0;
  while (placed < mineCount) {
    const r = Math.floor(Math.random() * size);
    const c = Math.floor(Math.random() * size);
    if (grid[r][c].mine) continue;
    if (Math.abs(r - safeR) <= 1 && Math.abs(c - safeC) <= 1) continue;
    grid[r][c].mine = true;
    placed++;
  }
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (grid[r][c].mine) continue;
      let n = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = r + dr, nc = c + dc;
          if (nr >= 0 && nr < size && nc >= 0 && nc < size && grid[nr][nc].mine) n++;
        }
      }
      grid[r][c].n = n;
    }
  }
}

function openCell(r, c) {
  if (gameOver) return;
  const cell = grid[r][c];
  if (cell.open || cell.flag) return;

  if (firstClick) {
    firstClick = false;
    placeMines(r, c);
    startTimer();
    statusEl.textContent = "Läuft";
  }

  cell.open = true;
  if (cell.mine) {
    gameOver = true;
    clearInterval(timerId);
    statusEl.textContent = "Verloren!";
    for (let i = 0; i < size; i++) {
      for (let j = 0; j < size; j++) {
        if (grid[i][j].mine) grid[i][j].open = true;
      }
    }
    render();
    return;
  }

  if (cell.n === 0) {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const nr = r + dr, nc = c + dc;
        if (nr >= 0 && nr < size && nc >= 0 && nc < size) openCell(nr, nc);
      }
    }
  }

  checkWin();
  render();
}

function toggleFlag(r, c) {
  if (gameOver || grid[r][c].open) return;
  grid[r][c].flag = !grid[r][c].flag;
  let flags = 0;
  for (const row of grid) for (const cell of row) if (cell.flag) flags++;
  minesLeftEl.textContent = String(mineCount - flags);
  render();
}

function checkWin() {
  let closedSafe = 0;
  for (const row of grid) {
    for (const cell of row) {
      if (!cell.mine && !cell.open) closedSafe++;
    }
  }
  if (closedSafe === 0) {
    gameOver = true;
    clearInterval(timerId);
    statusEl.textContent = `Gewonnen in ${formatTime(seconds)}!`;
  }
}

function render() {
  boardEl.style.gridTemplateColumns = `repeat(${size}, 1fr)`;
  boardEl.style.gridTemplateRows = `repeat(${size}, 1fr)`;
  boardEl.innerHTML = "";
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const cell = grid[r][c];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ms-cell";
      if (cell.open) {
        btn.classList.add("open");
        if (cell.mine) {
          btn.classList.add("mine");
          btn.textContent = "💣";
        } else if (cell.n > 0) {
          btn.dataset.n = String(cell.n);
          btn.textContent = String(cell.n);
        }
      } else if (cell.flag) {
        btn.textContent = "🚩";
      }
      btn.addEventListener("click", () => (flagMode ? toggleFlag(r, c) : openCell(r, c)));
      btn.addEventListener("contextmenu", e => {
        e.preventDefault();
        toggleFlag(r, c);
      });
      boardEl.appendChild(btn);
    }
  }
}

flagModeBtn.addEventListener("click", () => {
  flagMode = !flagMode;
  flagModeBtn.setAttribute("aria-pressed", String(flagMode));
  flagModeBtn.textContent = flagMode ? "🚩 Flagge: An" : "🚩 Flagge: Aus";
});
levelSelect.addEventListener("change", initGame);
newBtn.addEventListener("click", initGame);

initGame();
