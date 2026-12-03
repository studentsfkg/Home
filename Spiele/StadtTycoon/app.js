const SIZE = 8;
const SAVE_KEY = "fkg-stadt-tycoon";

const TOOLS = [
  { id: "road", icon: "🛣️", name: "Straße", cost: 10, desc: "Verbindet deine Stadt." },
  { id: "house", icon: "🏠", name: "Haus", cost: 40, desc: "+8 Einwohner, braucht 1 Strom." },
  { id: "shop", icon: "🏪", name: "Laden", cost: 70, desc: "+6 💰/Sek, braucht 1 Strom." },
  { id: "factory", icon: "🏭", name: "Fabrik", cost: 120, desc: "+14 💰/Sek, braucht 2 Strom." },
  { id: "power", icon: "⚡", name: "Kraftwerk", cost: 90, desc: "Liefert +6 Strom." },
  { id: "park", icon: "🌳", name: "Park", cost: 35, desc: "Steigert Zufriedenheit." },
  { id: "demolish", icon: "🗑️", name: "Abriss", cost: 0, desc: "Entfernt ein Gebäude." }
];

const moneyEl = document.getElementById("moneyVal");
const incomeEl = document.getElementById("incomeVal");
const popEl = document.getElementById("popVal");
const powerEl = document.getElementById("powerVal");
const happyEl = document.getElementById("happyVal");
const toolbarEl = document.getElementById("toolbar");
const infoEl = document.getElementById("infoText");
const gridEl = document.getElementById("grid");
const resetBtn = document.getElementById("resetBtn");

let selectedTool = "house";
let state = loadState();

function defaultState() {
  return {
    money: 250,
    grid: Array.from({ length: SIZE * SIZE }, () => null)
  };
}

function loadState() {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
    if (raw && Array.isArray(raw.grid) && raw.grid.length === SIZE * SIZE) return raw;
  } catch {}
  return defaultState();
}

function saveState() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {}
}

function calcStats() {
  let pop = 0;
  let powerProd = 0;
  let powerUse = 0;
  let happy = 80;
  let rawIncome = 0;

  for (const cell of state.grid) {
    if (!cell) continue;
    const lvl = cell.level || 1;
    if (cell.type === "house") {
      pop += 8 * lvl;
      powerUse += 1;
      rawIncome += 1 * lvl;
    } else if (cell.type === "shop") {
      powerUse += 1;
      rawIncome += 6 * lvl;
    } else if (cell.type === "factory") {
      powerUse += 2;
      rawIncome += 14 * lvl;
      happy -= 5;
    } else if (cell.type === "power") {
      powerProd += 6 * lvl;
      happy -= 2;
    } else if (cell.type === "park") {
      happy += 8;
    }
  }

  if (powerUse > powerProd) happy -= 20;
  happy = Math.max(10, Math.min(100, happy));

  const factor = powerUse > powerProd ? 0.5 : happy / 100;
  const income = Math.round(rawIncome * factor);

  return { pop, powerProd, powerUse, happy, income };
}

function renderToolbar() {
  toolbarEl.innerHTML = "";
  for (const t of TOOLS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tool-btn" + (selectedTool === t.id ? " active" : "");
    btn.innerHTML = `<span>${t.icon}</span><span>${t.name}</span><small>${t.cost ? t.cost + " 💰" : "Frei"}</small>`;
    btn.addEventListener("click", () => {
      selectedTool = t.id;
      infoEl.textContent = t.desc;
      renderToolbar();
    });
    toolbarEl.appendChild(btn);
  }
}

function renderStats() {
  const s = calcStats();
  moneyEl.textContent = String(Math.floor(state.money));
  incomeEl.textContent = `+${s.income}`;
  popEl.textContent = String(s.pop);
  powerEl.textContent = `${s.powerUse}/${s.powerProd}`;
  happyEl.textContent = `${s.happy}%`;
}

function renderGrid() {
  gridEl.innerHTML = "";
  state.grid.forEach((cell, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "st-cell";
    if (cell) {
      if (cell.type === "road") btn.classList.add("road");
      const tool = TOOLS.find(t => t.id === cell.type);
      btn.textContent = tool ? tool.icon : "";
      if (cell.level > 1) {
        const lv = document.createElement("span");
        lv.className = "lvl";
        lv.textContent = `L${cell.level}`;
        btn.appendChild(lv);
      }
    }
    btn.addEventListener("click", () => onCellClick(idx));
    gridEl.appendChild(btn);
  });
}

function onCellClick(idx) {
  const existing = state.grid[idx];
  const tool = TOOLS.find(t => t.id === selectedTool);
  if (!tool) return;

  if (selectedTool === "demolish") {
    if (!existing) return;
    state.grid[idx] = null;
    state.money += 10;
    saveState();
    renderGrid();
    renderStats();
    return;
  }

  // Ausbauen, wenn dasselbe Gebäude schon steht
  if (existing && existing.type === selectedTool && selectedTool !== "road") {
    const upCost = tool.cost * existing.level;
    if (state.money < upCost) {
      infoEl.textContent = `Zu wenig Münzen für Ausbau (${upCost} 💰 nötig).`;
      return;
    }
    state.money -= upCost;
    existing.level += 1;
    infoEl.textContent = `${tool.name} auf Stufe ${existing.level} ausgebaut!`;
    saveState();
    renderGrid();
    renderStats();
    return;
  }

  if (existing) {
    infoEl.textContent = "Feld ist schon bebaut.";
    return;
  }

  if (state.money < tool.cost) {
    infoEl.textContent = `Zu wenig Münzen (${tool.cost} 💰 nötig).`;
    return;
  }

  state.money -= tool.cost;
  state.grid[idx] = { type: selectedTool, level: 1 };
  saveState();
  renderGrid();
  renderStats();
}

resetBtn.addEventListener("click", () => {
  state = defaultState();
  saveState();
  renderGrid();
  renderStats();
  infoEl.textContent = "Neue Stadt gestartet!";
});

setInterval(() => {
  const s = calcStats();
  if (s.income > 0) {
    state.money += s.income;
    saveState();
    renderStats();
  }
}, 1000);

renderToolbar();
renderGrid();
renderStats();
