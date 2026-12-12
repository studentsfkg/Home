import {
  TOTAL_LEVELS,
  generateLevel,
  isBoardSolved
} from "./engine.js";

const SOLVED_KEY = "fkg-sudoku-solved";
const CURRENT_KEY = "fkg-sudoku-current";

const boardEl = document.getElementById("board");
const numpadEl = document.getElementById("numpad");
const levelBadgeEl = document.getElementById("levelBadge");
const solvedCountEl = document.getElementById("solvedCount");
const timerEl = document.getElementById("timerValue");
const notesBtn = document.getElementById("notesButton");
const eraseBtn = document.getElementById("eraseButton");
const hintBtn = document.getElementById("hintButton");
const checkBtn = document.getElementById("checkButton");
const levelsBtn = document.getElementById("levelsButton");
const levelsOverlay = document.getElementById("levelsOverlay");
const closeLevelsBtn = document.getElementById("closeLevelsButton");
const levelTabsEl = document.getElementById("levelTabs");
const prevPageBtn = document.getElementById("prevPageButton");
const nextPageBtn = document.getElementById("nextPageButton");
const pageLabelEl = document.getElementById("pageLabel");
const levelGridEl = document.getElementById("levelGrid");
const winOverlay = document.getElementById("winOverlay");
const winTextEl = document.getElementById("winText");
const nextLevelBtn = document.getElementById("nextLevelButton");
const replayBtn = document.getElementById("replayButton");

let solvedSet = loadSolved();
let currentLevel = loadCurrentLevel();
let levelData = null;
let board = [];
let notes = [];
let selected = null; // { r, c }
let notesMode = false;
let showErrors = false;
let seconds = 0;
let timerId = null;
let pageStart = 1;

function loadSolved() {
  try {
    const raw = JSON.parse(localStorage.getItem(SOLVED_KEY) || "[]");
    return new Set(Array.isArray(raw) ? raw : []);
  } catch {
    return new Set();
  }
}

function saveSolved() {
  try {
    localStorage.setItem(SOLVED_KEY, JSON.stringify([...solvedSet]));
  } catch {
    // ignorieren
  }
}

function loadCurrentLevel() {
  try {
    const n = Number(localStorage.getItem(CURRENT_KEY) || 1);
    return n >= 1 && n <= TOTAL_LEVELS ? n : 1;
  } catch {
    return 1;
  }
}

function saveCurrentLevel(lvl) {
  try {
    localStorage.setItem(CURRENT_KEY, String(lvl));
  } catch {
    // ignorieren
  }
}

function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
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

function loadLevel(lvl) {
  currentLevel = lvl;
  saveCurrentLevel(lvl);
  levelData = generateLevel(lvl);
  board = levelData.puzzle.map(r => r.slice());
  notes = Array.from({ length: 9 }, () => Array.from({ length: 9 }, () => new Set()));
  selected = null;
  showErrors = false;
  winOverlay.hidden = true;

  levelBadgeEl.textContent = `Level ${lvl} · ${levelData.difficulty.label}`;
  solvedCountEl.textContent = `${solvedSet.size} / ${TOTAL_LEVELS} gelöst`;
  startTimer();
  renderBoard();
  renderNumpad();
}

function renderBoard() {
  boardEl.innerHTML = "";
  const selVal = selected ? board[selected.r][selected.c] : 0;

  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "sdk-cell";
      cell.dataset.row = String(r);
      cell.dataset.col = String(c);

      const given = levelData.puzzle[r][c] !== 0;
      const val = board[r][c];
      if (given) cell.classList.add("given");

      if (selected) {
        const sameBox =
          Math.floor(r / 3) === Math.floor(selected.r / 3) &&
          Math.floor(c / 3) === Math.floor(selected.c / 3);
        if (r === selected.r && c === selected.c) {
          cell.classList.add("selected");
        } else if (r === selected.r || c === selected.c || sameBox) {
          cell.classList.add("peer");
        }
        if (selVal && val === selVal && !(r === selected.r && c === selected.c)) {
          cell.classList.add("same");
        }
      }

      if (showErrors && val !== 0 && val !== levelData.solution[r][c]) {
        cell.classList.add("error");
      }

      if (val !== 0) {
        cell.textContent = String(val);
      } else if (notes[r][c].size > 0) {
        const ng = document.createElement("div");
        ng.className = "notes-grid";
        for (let n = 1; n <= 9; n++) {
          const sp = document.createElement("span");
          sp.textContent = notes[r][c].has(n) ? String(n) : "";
          ng.appendChild(sp);
        }
        cell.appendChild(ng);
      }

      cell.addEventListener("click", () => {
        selected = { r, c };
        renderBoard();
      });
      boardEl.appendChild(cell);
    }
  }
}

function renderNumpad() {
  numpadEl.innerHTML = "";
  const counts = Array(10).fill(0);
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (board[r][c]) counts[board[r][c]]++;
    }
  }

  for (let n = 1; n <= 9; n++) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "num-btn" + (counts[n] >= 9 ? " done" : "");
    btn.textContent = String(n);
    btn.addEventListener("click", () => enterNumber(n));
    numpadEl.appendChild(btn);
  }
}

function enterNumber(n) {
  if (!selected) return;
  const { r, c } = selected;
  if (levelData.puzzle[r][c] !== 0) return;

  if (notesMode) {
    if (board[r][c] !== 0) return;
    if (notes[r][c].has(n)) notes[r][c].delete(n);
    else notes[r][c].add(n);
    renderBoard();
    return;
  }

  board[r][c] = board[r][c] === n ? 0 : n;
  notes[r][c].clear();
  renderBoard();
  renderNumpad();

  if (isBoardSolved(board, levelData.solution)) {
    clearInterval(timerId);
    solvedSet.add(currentLevel);
    saveSolved();
    solvedCountEl.textContent = `${solvedSet.size} / ${TOTAL_LEVELS} gelöst`;
    winTextEl.textContent = `Level ${currentLevel} (${levelData.difficulty.label}) in ${formatTime(seconds)} gelöst!`;
    nextLevelBtn.hidden = currentLevel >= TOTAL_LEVELS;
    winOverlay.hidden = false;
  }
}

function eraseCell() {
  if (!selected) return;
  const { r, c } = selected;
  if (levelData.puzzle[r][c] !== 0) return;
  board[r][c] = 0;
  notes[r][c].clear();
  renderBoard();
  renderNumpad();
}

function giveHint() {
  const empty = [];
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (board[r][c] !== levelData.solution[r][c]) empty.push({ r, c });
    }
  }
  if (empty.length === 0) return;
  const pick = selected && board[selected.r][selected.c] !== levelData.solution[selected.r][selected.c]
    ? selected
    : empty[Math.floor(Math.random() * empty.length)];
  selected = pick;
  notesMode = false;
  notesBtn.setAttribute("aria-pressed", "false");
  notesBtn.textContent = "Notizen: Aus";
  enterNumber(levelData.solution[pick.r][pick.c]);
}

function renderLevelGrid() {
  const start = Math.max(1, Math.min(TOTAL_LEVELS, pageStart));
  const end = Math.min(TOTAL_LEVELS, start + 99);
  pageLabelEl.textContent = `${start} – ${end}`;
  prevPageBtn.disabled = start <= 1;
  nextPageBtn.disabled = end >= TOTAL_LEVELS;

  levelGridEl.innerHTML = "";
  for (let lvl = start; lvl <= end; lvl++) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "lvl-btn";
    if (lvl === currentLevel) btn.classList.add("current");
    if (solvedSet.has(lvl)) btn.classList.add("solved");
    btn.textContent = String(lvl);
    btn.addEventListener("click", () => {
      levelsOverlay.hidden = true;
      loadLevel(lvl);
    });
    levelGridEl.appendChild(btn);
  }
}

notesBtn.addEventListener("click", () => {
  notesMode = !notesMode;
  notesBtn.setAttribute("aria-pressed", String(notesMode));
  notesBtn.textContent = notesMode ? "Notizen: An" : "Notizen: Aus";
});

eraseBtn.addEventListener("click", eraseCell);
hintBtn.addEventListener("click", giveHint);
checkBtn.addEventListener("click", () => {
  showErrors = !showErrors;
  renderBoard();
});

levelsBtn.addEventListener("click", () => {
  renderLevelGrid();
  levelsOverlay.hidden = false;
});
closeLevelsBtn.addEventListener("click", () => {
  levelsOverlay.hidden = true;
});

levelTabsEl.addEventListener("click", e => {
  const tab = e.target.closest(".tab");
  if (!tab) return;
  pageStart = Number(tab.dataset.start) || 1;
  for (const t of levelTabsEl.querySelectorAll(".tab")) {
    t.classList.toggle("active", t === tab);
  }
  renderLevelGrid();
});

prevPageBtn.addEventListener("click", () => {
  pageStart = Math.max(1, pageStart - 100);
  renderLevelGrid();
});

nextPageBtn.addEventListener("click", () => {
  pageStart = Math.min(TOTAL_LEVELS - 99, pageStart + 100);
  renderLevelGrid();
});

nextLevelBtn.addEventListener("click", () => {
  if (currentLevel < TOTAL_LEVELS) loadLevel(currentLevel + 1);
});
replayBtn.addEventListener("click", () => loadLevel(currentLevel));

window.addEventListener("keydown", e => {
  if (!levelsOverlay.hidden && e.key === "Escape") {
    levelsOverlay.hidden = true;
    return;
  }
  if (!selected) return;
  if (e.key >= "1" && e.key <= "9") {
    enterNumber(Number(e.key));
  } else if (e.key === "Backspace" || e.key === "Delete" || e.key === "0") {
    eraseCell();
  } else if (e.key === "ArrowUp") {
    selected.r = (selected.r + 8) % 9;
    renderBoard();
  } else if (e.key === "ArrowDown") {
    selected.r = (selected.r + 1) % 9;
    renderBoard();
  } else if (e.key === "ArrowLeft") {
    selected.c = (selected.c + 8) % 9;
    renderBoard();
  } else if (e.key === "ArrowRight") {
    selected.c = (selected.c + 1) % 9;
    renderBoard();
  }
});

loadLevel(currentLevel);
