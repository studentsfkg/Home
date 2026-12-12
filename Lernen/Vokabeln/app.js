const STORAGE_KEY = "fkg-vokabeln-cards";

const tabCreate = document.getElementById("tabCreate");
const tabLearn = document.getElementById("tabLearn");
const createSection = document.getElementById("createSection");
const learnSection = document.getElementById("learnSection");
const cardCountEl = document.getElementById("cardCount");
const savedCountEl = document.getElementById("savedCount");

const langSelect = document.getElementById("langSelect");
const imageInput = document.getElementById("imageInput");
const ocrStatus = document.getElementById("ocrStatus");
const rawInput = document.getElementById("rawInput");
const addBtn = document.getElementById("addBtn");
const clearBtn = document.getElementById("clearBtn");
const cardsList = document.getElementById("cardsList");

const dirSelect = document.getElementById("dirSelect");
const modeSelect = document.getElementById("modeSelect");
const emptyLearn = document.getElementById("emptyLearn");
const learnBox = document.getElementById("learnBox");
const flashcard = document.getElementById("flashcard");
const sideLabel = document.getElementById("sideLabel");
const cardText = document.getElementById("cardText");
const cardHint = document.getElementById("cardHint");
const typeBox = document.getElementById("typeBox");
const answerInput = document.getElementById("answerInput");
const checkBtn = document.getElementById("checkBtn");
const feedbackEl = document.getElementById("feedback");
const againBtn = document.getElementById("againBtn");
const knownBtn = document.getElementById("knownBtn");
const progressText = document.getElementById("progressText");

let cards = loadCards();
let queue = [];
let flipped = false;

function loadCards() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function saveCards() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(cards)); } catch {}
}

export function parseLines(text) {
  const out = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^(.+?)\s*(?:-|=|:|\t|–|—)\s*(.+)$/) || line.match(/^(.+?)\s{2,}(.+)$/);
    if (m && m[1].trim() && m[2].trim()) {
      out.push({ front: m[1].trim(), back: m[2].trim() });
    }
  }
  return out;
}

function renderList() {
  cardCountEl.textContent = String(cards.length);
  savedCountEl.textContent = String(cards.length);
  cardsList.innerHTML = "";
  if (cards.length === 0) {
    cardsList.innerHTML = '<p class="muted">Noch keine Karten gespeichert.</p>';
    return;
  }
  cards.forEach((c, i) => {
    const row = document.createElement("div");
    row.className = "card-item";
    const span = document.createElement("span");
    span.textContent = `${c.front} → ${c.back}`;
    const del = document.createElement("button");
    del.type = "button";
    del.textContent = "✕";
    del.addEventListener("click", () => {
      cards.splice(i, 1);
      saveCards();
      renderList();
    });
    row.append(span, del);
    cardsList.appendChild(row);
  });
}

async function toCanvas(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const scale = img.width < 1400 ? Math.min(2, 1400 / img.width) : 1;
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const id = ctx.getImageData(0, 0, c.width, c.height);
    const d = id.data;
    for (let i = 0; i < d.length; i += 4) {
      const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const v = g < 155 ? Math.max(0, g * 0.6) : 255;
      d[i] = d[i + 1] = d[i + 2] = v;
    }
    ctx.putImageData(id, 0, 0);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

imageInput.addEventListener("change", async e => {
  const file = e.target.files?.[0];
  if (!file) return;
  if (!window.Tesseract || typeof window.Tesseract.recognize !== "function") {
    ocrStatus.textContent = "Texterkennung ist noch nicht geladen oder offline.";
    return;
  }
  ocrStatus.textContent = "Bild wird vorbereitet …";
  try {
    const canvas = await toCanvas(file);
    const lang = langSelect.value || "deu+eng";
    const res = await window.Tesseract.recognize(canvas, lang, {
      logger: m => {
        if (m.status === "recognizing text" && typeof m.progress === "number") {
          ocrStatus.textContent = `Erkenne Text … ${Math.round(m.progress * 100)}%`;
        }
      }
    });
    const text = (res?.data?.text || "").trim();
    rawInput.value = rawInput.value ? `${rawInput.value}\n${text}` : text;
    ocrStatus.textContent = text ? "Fertig! Unten prüfen und übernehmen." : "Kein Text erkannt.";
  } catch (err) {
    ocrStatus.textContent = "Fehler bei der Texterkennung: " + (err?.message || "unbekannt");
  } finally {
    imageInput.value = "";
  }
});

addBtn.addEventListener("click", () => {
  const parsed = parseLines(rawInput.value);
  if (parsed.length === 0) return;
  cards.push(...parsed);
  saveCards();
  rawInput.value = "";
  renderList();
});

clearBtn.addEventListener("click", () => {
  cards = [];
  saveCards();
  renderList();
});

function startLearn() {
  queue = cards.map((_, i) => i);
  flipped = false;
  renderLearn();
}

function renderLearn() {
  if (cards.length === 0 || queue.length === 0) {
    emptyLearn.hidden = false;
    learnBox.hidden = true;
    emptyLearn.textContent = cards.length === 0
      ? "Noch keine Karten vorhanden."
      : "Alle Karten geschafft! Tippe erneut auf „Üben“ für eine neue Runde.";
    return;
  }
  emptyLearn.hidden = true;
  learnBox.hidden = false;
  const c = cards[queue[0]];
  const frontFirst = dirSelect.value === "front";
  const isType = modeSelect.value === "type";
  typeBox.hidden = !isType;
  cardHint.hidden = isType;

  if (flipped) {
    sideLabel.textContent = "Antwort";
    cardText.textContent = frontFirst ? c.back : c.front;
  } else {
    sideLabel.textContent = frontFirst ? "Fremdwort" : "Deutsch";
    cardText.textContent = frontFirst ? c.front : c.back;
  }
  feedbackEl.textContent = "";
  answerInput.value = "";
  progressText.textContent = `Noch ${queue.length} Karte(n)`;
}

tabCreate.addEventListener("click", () => {
  tabCreate.classList.add("active");
  tabLearn.classList.remove("active");
  createSection.hidden = false;
  learnSection.hidden = true;
});

tabLearn.addEventListener("click", () => {
  tabLearn.classList.add("active");
  tabCreate.classList.remove("active");
  createSection.hidden = true;
  learnSection.hidden = false;
  startLearn();
});

flashcard.addEventListener("click", () => {
  if (modeSelect.value === "type") return;
  flipped = !flipped;
  renderLearn();
});

checkBtn.addEventListener("click", () => {
  if (queue.length === 0) return;
  const c = cards[queue[0]];
  const expected = (dirSelect.value === "front" ? c.back : c.front).trim().toLowerCase();
  const given = answerInput.value.trim().toLowerCase();
  feedbackEl.textContent = given === expected ? "Richtig! ✓" : `Richtig wäre: ${dirSelect.value === "front" ? c.back : c.front}`;
  feedbackEl.style.color = given === expected ? "#34d399" : "#f87171";
});

knownBtn.addEventListener("click", () => { queue.shift(); flipped = false; renderLearn(); });
againBtn.addEventListener("click", () => { if (queue.length > 1) queue.push(queue.shift()); flipped = false; renderLearn(); });
dirSelect.addEventListener("change", startLearn);
modeSelect.addEventListener("change", () => { flipped = false; renderLearn(); });

renderList();
