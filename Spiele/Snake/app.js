const GRID = 20;
const BEST_KEY = "fkg-snake-best";

const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");
const scoreEl = document.getElementById("scoreText");
const bestEl = document.getElementById("bestText");
const statusEl = document.getElementById("statusText");
const startBtn = document.getElementById("startBtn");

let snake = [];
let dir = { x: 1, y: 0 };
let nextDir = { x: 1, y: 0 };
let food = { x: 14, y: 10 };
let score = 0;
let best = 0;
try {
  best = Number(localStorage.getItem(BEST_KEY) || 0) || 0;
} catch {
  best = 0;
}
let running = false;
let gameOver = false;
let timer = null;
let touchStart = null;

bestEl.textContent = String(best);

function spawnFood() {
  while (true) {
    const x = Math.floor(Math.random() * GRID);
    const y = Math.floor(Math.random() * GRID);
    if (!snake.some(s => s.x === x && s.y === y)) {
      food = { x, y };
      return;
    }
  }
}

function reset() {
  clearInterval(timer);
  snake = [{ x: 8, y: 10 }, { x: 7, y: 10 }, { x: 6, y: 10 }];
  dir = { x: 1, y: 0 };
  nextDir = { x: 1, y: 0 };
  score = 0;
  running = false;
  gameOver = false;
  scoreEl.textContent = "0";
  statusEl.textContent = "Tippe auf eine Richtung oder drücke eine Pfeiltaste.";
  spawnFood();
  draw();
}

function startIfNeeded() {
  if (running || gameOver) return;
  running = true;
  statusEl.textContent = "Läuft…";
  timer = setInterval(step, 125);
}

function setDirection(name) {
  const map = {
    up: { x: 0, y: -1 },
    down: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 }
  };
  const d = map[name];
  if (!d) return;
  if (d.x === -dir.x && d.y === -dir.y) return;
  nextDir = d;
  startIfNeeded();
}

function step() {
  dir = nextDir;
  const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };

  if (head.x < 0 || head.x >= GRID || head.y < 0 || head.y >= GRID ||
      snake.some(s => s.x === head.x && s.y === head.y)) {
    clearInterval(timer);
    running = false;
    gameOver = true;
    statusEl.textContent = `Game Over! Punkte: ${score}`;
    return;
  }

  snake.unshift(head);
  if (head.x === food.x && head.y === food.y) {
    score++;
    scoreEl.textContent = String(score);
    if (score > best) {
      best = score;
      bestEl.textContent = String(best);
      try { localStorage.setItem(BEST_KEY, String(best)); } catch {}
    }
    spawnFood();
  } else {
    snake.pop();
  }
  draw();
}

function draw() {
  const cell = canvas.width / GRID;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = "#ef4444";
  ctx.beginPath();
  ctx.arc(food.x * cell + cell / 2, food.y * cell + cell / 2, cell * 0.38, 0, Math.PI * 2);
  ctx.fill();

  snake.forEach((s, i) => {
    ctx.fillStyle = i === 0 ? "#60a5fa" : "#34d399";
    ctx.fillRect(s.x * cell + 1.5, s.y * cell + 1.5, cell - 3, cell - 3);
  });
}

window.addEventListener("keydown", e => {
  const keys = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };
  if (keys[e.key]) {
    e.preventDefault();
    setDirection(keys[e.key]);
  }
});

document.querySelectorAll(".dpad-btn").forEach(btn => {
  btn.addEventListener("click", () => setDirection(btn.dataset.dir));
});

canvas.addEventListener("touchstart", e => {
  touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
}, { passive: true });

canvas.addEventListener("touchend", e => {
  if (!touchStart) return;
  const dx = e.changedTouches[0].clientX - touchStart.x;
  const dy = e.changedTouches[0].clientY - touchStart.y;
  touchStart = null;
  if (Math.hypot(dx, dy) < 20) return;
  if (Math.abs(dx) > Math.abs(dy)) setDirection(dx > 0 ? "right" : "left");
  else setDirection(dy > 0 ? "down" : "up");
}, { passive: true });

startBtn.addEventListener("click", reset);
reset();
