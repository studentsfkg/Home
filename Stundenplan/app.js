const STORAGE_KEY = "fkg_stundenplan_v1";
const PERIODS = [
  { nr: 1, start: 8 * 60, end: 8 * 60 + 45 },
  { nr: 2, start: 8 * 60 + 45, end: 9 * 60 + 30 },
  { nr: 3, start: 9 * 60 + 45, end: 10 * 60 + 30 },
  { nr: 4, start: 10 * 60 + 30, end: 11 * 60 + 15 },
  { nr: 5, start: 11 * 60 + 30, end: 12 * 60 + 10 },
  { nr: 6, start: 12 * 60 + 10, end: 12 * 60 + 55 },
  { nr: 7, start: 13 * 60, end: 13 * 60 + 45 },
  { nr: 8, start: 13 * 60 + 45, end: 14 * 60 + 30 }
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
  const current = PERIODS.find(p => mins >= p.start && mins < p.end);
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

// ---- Teilen & Importieren (Idee 2) ----
// Der Plan steckt komplett im Link (URL-Fragment #plan=…) – kein Server,
// keine Anmeldung, keine gespeicherten Daten unterwegs.
const shareBtn = document.getElementById("shareBtn");
const shareBox = document.getElementById("shareBox");
const shareLink = document.getElementById("shareLink");
const shareMsg = document.getElementById("shareMsg");
const qrBox = document.getElementById("qrBox");
const qrCode = document.getElementById("qrCode");
const exportBtn = document.getElementById("exportBtn");
const importBox = document.getElementById("importBox");
const importPreview = document.getElementById("importPreview");
const importApplyBtn = document.getElementById("importApplyBtn");
const importCloseBtn = document.getElementById("importCloseBtn");
const importMsg = document.getElementById("importMsg");

function compactData(data) {
  const out = {};
  for (const p of PERIODS) {
    for (let d = 1; d <= 5; d++) {
      const key = `${d}-${p.nr}`;
      const val = String(data[key] || "").trim().slice(0, 24);
      if (val) out[key] = val;
    }
  }
  return out;
}

function buildShareUrl(data) {
  const base = location.origin && location.origin !== "null" ? location.origin + "/Stundenplan/" : location.pathname;
  return base + "#plan=" + encodeURIComponent(JSON.stringify(compactData(data)));
}

function parseShareHash(hash) {
  try {
    if (!hash || !hash.startsWith("#plan=")) return null;
    const obj = JSON.parse(decodeURIComponent(hash.slice(6)));
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
    const clean = {};
    for (const [k, v] of Object.entries(obj)) {
      if (!/^[1-5]-[1-8]$/.test(k)) continue;
      if (typeof v !== "string") continue;
      const val = v.trim().slice(0, 24);
      if (val) clean[k] = val;
    }
    return Object.keys(clean).length ? clean : null;
  } catch {
    return null;
  }
}

function renderImportPreview(plan) {
  importPreview.innerHTML = "";
  const days = ["Mo", "Di", "Mi", "Do", "Fr"];
  for (let d = 1; d <= 5; d++) {
    const parts = [];
    for (const p of PERIODS) {
      const val = plan[`${d}-${p.nr}`];
      if (val) parts.push(`${p.nr}. ${val}`);
    }
    if (!parts.length) continue;
    const row = document.createElement("p");
    row.className = "preview-day";
    const strong = document.createElement("strong");
    strong.textContent = days[d - 1] + ": ";
    row.append(strong, document.createTextNode(parts.join(" · ")));
    importPreview.appendChild(row);
  }
}

let pendingImport = null;

function checkImportHash() {
  const plan = parseShareHash(location.hash);
  if (!plan) {
    importBox.hidden = true;
    pendingImport = null;
    return;
  }
  pendingImport = plan;
  renderImportPreview(plan);
  importMsg.textContent = "";
  importBox.hidden = false;
}

shareBtn.addEventListener("click", async () => {
  const data = loadData();
  if (!Object.keys(compactData(data)).length) {
    shareMsg.textContent = "Trag zuerst Fächer ein – dann kannst du deinen Plan teilen.";
    shareBox.hidden = true;
    return;
  }
  const url = buildShareUrl(data);
  shareBox.hidden = false;
  shareLink.value = url;
  shareMsg.textContent = "";
  // QR-Code lokal berechnen – schwarz auf weiß, auch im Dunkelmodus scanbar.
  const svg = window.FkgQr ? window.FkgQr.qrSvg(url) : null;
  if (svg) {
    qrCode.innerHTML = svg;
    qrBox.hidden = false;
  } else {
    qrCode.innerHTML = "";
    qrBox.hidden = true;
  }
  if (navigator.share) {
    try {
      await navigator.share({ title: "Mein Stundenplan – FKG Students", url });
      shareMsg.textContent = "Geteilt!";
      return;
    } catch {
      // Teilen abgebrochen – Link zum Kopieren steht bereit.
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    shareMsg.textContent = "Link kopiert – schicke ihn an deine Klasse.";
  } catch {
    shareLink.focus();
    shareLink.select();
    shareMsg.textContent = "Markiere den Link und kopiere ihn.";
  }
});

// ---- Als Bild speichern (Idee 1 aus der Vorschlagsliste) ----
// Zeichnet den Plan als PNG (lokal per Canvas, offline-fähig) und lädt
// die Datei herunter. Die QR-Code-Matrix ist dieselbe wie in der Box.
if (exportBtn) {
  exportBtn.addEventListener("click", async () => {
    const data = loadData();
    const plan = compactData(data);
    if (!Object.keys(plan).length) {
      shareMsg.textContent = "Trag zuerst Fächer ein – dann kannst du deinen Plan teilen.";
      return;
    }
    if (!window.FkgPlanExport) {
      shareMsg.textContent = "Bild kann nicht erstellt werden. Der Link oben funktioniert trotzdem.";
      return;
    }
    // Immer frisch bauen: Der angezeigte Link/QR-Code kann veraltet sein,
    // wenn der Plan nach dem Teilen noch geändert wurde.
    const url = buildShareUrl(data);
    const matrix = window.FkgQr ? window.FkgQr.qrMatrix(url) : null;
    let blob = null;
    try {
      blob = await window.FkgPlanExport.exportPng(plan, url, matrix, PERIODS);
    } catch {
      blob = null;
    }
    if (!blob) {
      shareMsg.textContent = "Bild konnte nicht erstellt werden. Der Link oben funktioniert trotzdem.";
      return;
    }
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = "stundenplan.png";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);
    shareMsg.textContent = "Bild gespeichert – schicke es an deine Klasse.";
  });
}

importApplyBtn.addEventListener("click", () => {
  if (!pendingImport) return;
  const existing = compactData(loadData());
  if (Object.keys(existing).length &&
      !window.confirm("Dein bisheriger Stundenplan wird durch den geteilten Plan ersetzt. Fortfahren?")) {
    return;
  }
  saveData(pendingImport);
  renderTable();
  updateNow();
  importMsg.textContent = "Stundenplan übernommen.";
  importBox.hidden = true;
  pendingImport = null;
  history.replaceState(null, "", location.pathname + location.search);
});

importCloseBtn.addEventListener("click", () => {
  importBox.hidden = true;
  pendingImport = null;
  history.replaceState(null, "", location.pathname + location.search);
});

window.addEventListener("hashchange", checkImportHash);
checkImportHash();
