const STORAGE_KEY = "fkg-vokabeln-cards";

const tabCreate = document.getElementById("tabCreate");
const tabLearn = document.getElementById("tabLearn");
const createSection = document.getElementById("createSection");
const learnSection = document.getElementById("learnSection");
const cardCountEl = document.getElementById("cardCount");
const savedCountEl = document.getElementById("savedCount");

const imageInput = document.getElementById("imageInput");
const ocrStatus = document.getElementById("ocrStatus");
const ocrProgressWrap = document.getElementById("ocrProgressWrap");
const ocrProgressBar = document.getElementById("ocrProgressBar");

const rawTextInput = document.getElementById("rawTextInput");
const parseBtn = document.getElementById("parseBtn");
const clearAllBtn = document.getElementById("clearAllBtn");
const cardsList = document.getElementById("cardsList");

const directionSelect = document.getElementById("directionSelect");
const modeSelect = document.getElementById("modeSelect");
const emptyLearn = document.getElementById("emptyLearn");
const flashcardBox = document.getElementById("flashcardBox");
const flashcard = document.getElementById("flashcard");
const cardSideLabel = document.getElementById("cardSideLabel");
const cardText = document.getElementById("cardText");
const cardHint = document.getElementById("cardHint");
const typeBox = document.getElementById("typeBox");
const answerInput = document.getElementById("answerInput");
const checkAnswerBtn = document.getElementById("checkAnswerBtn");
const learnFeedback = document.getElementById("learnFeedback");
const againBtn = document.getElementById("againBtn");
const knownBtn = document.getElementById("knownBtn");
const learnProgress = document.getElementById("learnProgress");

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
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cards));
  } catch {}
}

export function parseLines(text) {
  const result = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = line.match(/^(.+?)\s*(?:-|=|:|\t|–|—)\s*(.+)$/);
    if (match) {
      const front = match[1].trim();
      const back = match[2].trim();
      if (front && back) result.push({ front, back });
    }
  }
  return result;
}

function renderList() {
  cardCountEl.textContent = String(cards.length);
  savedCountEl.textContent = String(cards.length);
  cardsList.innerHTML = "";
  if (cards.length === 0) {
    cardsList.innerHTML = '<p class="muted">Noch keine Karten gespeichert.</p>';
    return;
  }
  cards.forEach((c, idx) => {
    const row = document.createElement("div");
    row.className = "card-item";
    row.innerHTML = `<span><strong>${escapeHtml(c.front)}</strong> → ${escapeHtml(c.back)}</span>`;
    const del = document.createElement("button");
    del.type = "button";
    del.textContent = "✕";
    del.setAttribute("aria-label", "Karte löschen");
    del.addEventListener("click", () => {
      cards.splice(idx, 1);
      saveCards();
      renderList();
    });
    row.appendChild(del);
    cardsList.appendChild(row);
  });
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[ch]));
}

function startLearn() {
  queue = cards.map((_, i) => i);
  flipped = false;
  renderLearn();
}

function renderLearn() {
  if (cards.length === 0 || queue.length === 0) {
    emptyLearn.hidden = cards.length > 0;
    flashcardBox.hidden = true;
    if (cards.length > 0 && queue.length === 0) {
      emptyLearn.hidden = false;
      emptyLearn.textContent = "Alle Karten für diese Runde geschafft! Tippe erneut auf „Üben“ für eine neue Runde.";
    }
    return;
  }
  emptyLearn.hidden = true;
  flashcardBox.hidden = false;

  const card = cards[queue[0]];
  const frontFirst = directionSelect.value === "front";
  const qText = frontFirst ? card.front : card.back;
  const aText = frontFirst ? card.back : card.front;

  const isType = modeSelect.value === "type";
  typeBox.hidden = !isType;
  cardHint.hidden = isType;

  if (flipped) {
    cardSideLabel.textContent = "Antwort";
    cardText.textContent = aText;
  } else {
    cardSideLabel.textContent = frontFirst ? "Fremdwort" : "Deutsch";
    cardText.textContent = qText;
  }

  learnFeedback.textContent = "";
  answerInput.value = "";
  learnProgress.textContent = `Noch ${queue.length} Karte(n) in dieser Runde`;
}

imageInput.addEventListener("change", async e => {
  const file = e.target.files?.[0];
  if (!file) return;

  ocrStatus.textContent = "Texterkennung wird geladen …";
  ocrProgressWrap.hidden = false;
  ocrProgressBar.style.width = "10%";

  try {
    const { createWorker } = await import("https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.esm.min.js");
    const worker = await createWorker("deu+eng", 1, {
      logger: m => {
        if (m.status === "recognizing text" && typeof m.progress === "number") {
          ocrProgressBar.style.width = `${Math.round(m.progress * 100)}%`;
          ocrStatus.textContent = `Erkenne Text … ${Math.round(m.progress * 100)}%`;
        }
      }
    });
    await worker.setParameters({ preserve_interword_spaces: "1" });
    const { data } = await worker.recognize(file);
    await worker.terminate();

    let text = (data.text || "").trim();
    // Falls Tesseract Wörter mit Koordinaten liefert, echte linke/rechte Spalte trennen
    if (Array.isArray(data.words) && data.words.length > 0) {
      let minX = Infinity, maxX = -Infinity;
      for (const w of data.words) {
        if (!w.text?.trim() || !w.bbox) continue;
        if (w.bbox.x0 < minX) minX = w.bbox.x0;
        if (w.bbox.x1 > maxX) maxX = w.bbox.x1;
      }
      const midX = (minX + maxX) / 2;
      const rows = [];
      for (const w of data.words) {
        const t = (w.text || "").trim();
        if (!t || !w.bbox) continue;
        const cy = (w.bbox.y0 + w.bbox.y1) / 2;
        let row = rows.find(r => Math.abs(r.y - cy) < 18);
        if (!row) {
          row = { y: cy, left: [], right: [] };
          rows.push(row);
        }
        if (w.bbox.x0 < midX) row.left.push(t);
        else row.right.push(t);
      }
      rows.sort((a, b) => a.y - b.y);
      const paired = rows
        .filter(r => r.left.length && r.right.length)
        .map(r => `${r.left.join(" ")} - ${r.right.join(" ")}`);
      if (paired.length > 0) text = paired.join("\n");
    }

    rawTextInput.value = rawTextInput.value ? `${rawTextInput.value}\n${text}` : text;
    ocrStatus.textContent = "Text erkannt! Unten prüfen und übernehmen.";
  } catch {
    ocrStatus.textContent = "Texterkennung fehlgeschlagen (offline?). Du kannst den Text auch direkt eintippen.";
  } finally {
    ocrProgressWrap.hidden = true;
    imageInput.value = "";
  }
});

parseBtn.addEventListener("click", () => {
  const parsed = parseLines(rawTextInput.value);
  if (parsed.length === 0) return;
  cards.push(...parsed);
  saveCards();
  rawTextInput.value = "";
  renderList();
});

clearAllBtn.addEventListener("click", () => {
  cards = [];
  saveCards();
  renderList();
});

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

checkAnswerBtn.addEventListener("click", () => {
  if (queue.length === 0) return;
  const card = cards[queue[0]];
  const expected = (directionSelect.value === "front" ? card.back : card.front).trim().toLowerCase();
  const given = answerInput.value.trim().toLowerCase();
  if (given === expected) {
    learnFeedback.textContent = "Richtig! ✓";
    learnFeedback.style.color = "#34d399";
  } else {
    learnFeedback.textContent = `Richtig wäre: ${directionSelect.value === "front" ? card.back : card.front}`;
    learnFeedback.style.color = "#f87171";
  }
});

knownBtn.addEventListener("click", () => {
  queue.shift();
  flipped = false;
  renderLearn();
});

againBtn.addEventListener("click", () => {
  if (queue.length > 1) {
    const first = queue.shift();
    queue.push(first);
  }
  flipped = false;
  renderLearn();
});

directionSelect.addEventListener("change", startLearn);
modeSelect.addEventListener("change", () => {
  flipped = false;
  renderLearn();
});

renderList();
