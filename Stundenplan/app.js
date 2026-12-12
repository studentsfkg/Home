const STORAGE_KEY = "fkg_stundenplan_v1";
const PERIODS = [
  { nr: 1, start: 8 * 60, end: 8 * 60 + 45 },
  { nr: 2, start: 8 * 60 + 50, end: 9 * 60 + 35 },
  { nr: 3, start: 9 * 60 + 55, end: 10 * 60 + 40 },
  { nr: 4, start: 10 * 60 + 45, end: 11 * 60 + 30 },
  { nr: 5, start: 11 * 60 + 50, end: 12 * 60 + 35 },
  { nr: 6, start: 12 * 60 + 40, end: 13 * 60 + 25 },
  { nr: 7, start: 14 * 60, end: 14 * 60 + 45 },
  { nr: 8, start: 14 * 60 + 50, end: 15 * 60 + 35 }
];

const tbody = document.getElementById("timetableBody");
const nowText = document.getElementById("nowText");
const clearBtn = document.getElementById("clearBtn");

function loadData() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"); }
  catch { return {}; }
}

function saveData(data) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  updateNow();
}

function renderTable() {
  const data = loadData();
  tbody.innerHTML = "";
  for (const p of PERIODS) {
    const tr = document.createElement("tr");
    const tdNr = document.createElement("td");
    tdNr.textContent = p.nr + ".";
    tr.appendChild(tdNr);
    for (let day = 1; day <= 5; day++) {
      const td = document.createElement("td");
      const input = document.createElement("input");
      const key = `${day}-${p.nr}`;
      input.type = "text";
      input.maxLength = 24;
      input.placeholder = "–";
      input.value = data[key] || "";
      input.addEventListener("input", () => {
        const current = loadData();
        current[key] = input.value.trim();
        saveData(current);
      });
      td.appendChild(input);
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
}

function updateNow() {
  const data = loadData();
  const now = new Date();
  const day = now.getDay(); // 1=Mo..5=Fr
  if (day < 1 || day > 5) {
    nowText.textContent = "Wochenende – kein Unterricht.";
    return;
  }
  const mins = now.getHours() * 60 + now.getMinutes();
  const current = PERIODS.find(p => mins >= p.start && mins <= p.end);
  if (current) {
    const subj = data[`${day}-${current.nr}`] || "Freistunde / nichts eingetragen";
    nowText.textContent = `${current.nr}. Stunde: ${subj}`;
    return;
  }
  const next = PERIODS.find(p => mins < p.start);
  if (next) {
    const subj = data[`${day}-${next.nr}`] || "nichts eingetragen";
    nowText.textContent = `Pause – als Nächstes (${next.nr}. Std.): ${subj}`;
    return;
  }
  nowText.textContent = "Schulschluss für heute!";
}

clearBtn.addEventListener("click", () => {
  localStorage.removeItem(STORAGE_KEY);
  renderTable();
  updateNow();
});

renderTable();
updateNow();
setInterval(updateNow, 60000);
