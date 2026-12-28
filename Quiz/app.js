import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://rsshyrnohmiotwohspvw.supabase.co";
const SUPABASE_KEY = "sb_publishable_olgYybAcmvNySIl_-xyknw_41MZ_XXR";
const sb = createClient(SUPABASE_URL, SUPABASE_KEY);

const TYPES = {
  quiz: "🎯 Quiz (4 Antworten)",
  truefalse: "✅ Wahr oder Falsch",
  puzzle: "🧩 Puzzle (Reihenfolge)",
  slider: "🎚️ Slider (Zahl)",
  poll: "📊 Umfrage (Meinung)",
  wordcloud: "☁️ Wortwolke",
  openended: "💬 Offen (Text)",
  brainstorm: "💡 Brainstorm (Ideen + Upvotes)",
  scale: "⭐ Skala (1–5)",
  info: "ℹ️ Info (nur zeigen)"
};

const SCORING_TYPES = ["quiz", "truefalse", "puzzle", "slider"];

const DEFAULT_QUESTIONS = [
  { type: "quiz", q: "Wie viele Bundesländer hat Deutschland?", opts: ["14", "16", "18", "12"], a: 1, points: 1000, timeLimit: 30 },
  { type: "quiz", q: "Was ist die Hauptstadt von Australien?", opts: ["Sydney", "Melbourne", "Canberra", "Perth"], a: 2, points: 1000, timeLimit: 30 },
  { type: "quiz", q: "Wie viele Minuten hat eine normale Schulstunde?", opts: ["40", "45", "50", "60"], a: 1, points: 1000, timeLimit: 30 },
  { type: "quiz", q: "Welches Element hat das Symbol 'O'?", opts: ["Gold", "Sauerstoff", "Osmium", "Silber"], a: 1, points: 1000, timeLimit: 30 },
  { type: "quiz", q: "Wie viel ist 12 × 12?", opts: ["124", "144", "132", "156"], a: 1, points: 1000, timeLimit: 30 }
];

let currentCode = "";
let myName = "";
let isHost = false;
let answeredIndex = -1;
let renderedIndex = -1;
let missedResetIndex = -1;
let pollSeq = 0;
let pollTimer = null;
let timerTimer = null;
let currentQuestion = null;
let currentStartedAt = null;
let currentTimeLimit = 30;
let puzzlePick = [];
let puzzleShuffled = [];

const menuView = document.getElementById("menuView");
const builderView = document.getElementById("builderView");
const roomView = document.getElementById("roomView");
const joinForm = document.getElementById("joinForm");
const joinCode = document.getElementById("joinCode");
const joinName = document.getElementById("joinName");
const joinMsg = document.getElementById("joinMsg");
const createBtn = document.getElementById("createBtn");
const createMsg = document.getElementById("createMsg");

const quizTitle = document.getElementById("quizTitle");
const questionList = document.getElementById("questionList");
const addQuestionBtn = document.getElementById("addQuestionBtn");
const downloadBtn = document.getElementById("downloadBtn");
const uploadInput = document.getElementById("uploadInput");
const createCustomBtn = document.getElementById("createCustomBtn");
const customMsg = document.getElementById("customMsg");

const roomCodeEl = document.getElementById("roomCodeEl");
const roomStatusEl = document.getElementById("roomStatusEl");
const roleHint = document.getElementById("roleHint");
const lobbyBox = document.getElementById("lobbyBox");
const playerCount = document.getElementById("playerCount");
const playerList = document.getElementById("playerList");
const lobbyHint = document.getElementById("lobbyHint");
const startQuizBtn = document.getElementById("startQuizBtn");
const questionBox = document.getElementById("questionBox");
const qTitle = document.getElementById("qTitle");
const timerWrap = document.getElementById("timerWrap");
const timerBar = document.getElementById("timerBar");
const timerText = document.getElementById("timerText");
const qHostAnswers = document.getElementById("qHostAnswers");
const qOptions = document.getElementById("qOptions");
const answerFeedback = document.getElementById("answerFeedback");
const hostResults = document.getElementById("hostResults");
const overviewBox = document.getElementById("overviewBox");
const overviewTitle = document.getElementById("overviewTitle");
const overviewList = document.getElementById("overviewList");
const nextBtn = document.getElementById("nextBtn");
const podiumBox = document.getElementById("podiumBox");
const podiumList = document.getElementById("podiumList");
const leaveBtn = document.getElementById("leaveBtn");

// Sichtbare Versionsnummer: zeigt, welche Version tatsächlich auf dem Gerät läuft
document.getElementById("appVersion").textContent = "70";

function genCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function newQuestion(type = "quiz") {
  return { type, q: "", opts: ["", "", "", ""], a: 0, points: 1000, timeLimit: 30, min: 0, max: 100, correctValue: 50, scaleMax: 5 };
}

/** Spieler-Daten normalisieren (alte Räume speicherten nur eine Zahl als Punkte). */
function normalizePlayers(raw) {
  const out = {};
  for (const [name, v] of Object.entries(raw || {})) {
    if (typeof v === "number") {
      out[name] = { points: v, streak: 0, best: 0, kicked: false };
    } else {
      out[name] = { points: 0, streak: 0, best: 0, kicked: false, ...(v || {}) };
    }
  }
  return out;
}

function emptyPlayer() {
  return { points: 0, streak: 0, best: 0, kicked: false };
}

/** Punkte mit Zeitbonus: volle Punkte sofort, mindestens 50 % bei Ablauf. */
function calcPoints(base, elapsed, limit) {
  if (!base || base <= 0) return 0;
  const factor = 1 - 0.5 * Math.min(1, elapsed / (limit || 30));
  return Math.round(base * factor);
}

function elapsedSeconds() {
  if (!currentStartedAt) return 0;
  return Math.max(0, (Date.now() - new Date(currentStartedAt).getTime()) / 1000);
}

function timeIsUp() {
  return currentStartedAt && elapsedSeconds() >= (currentTimeLimit || 30);
}

/* ---------- Fragen-Editor ---------- */

let editorQuestions = [newQuestion("quiz")];

function renderEditor() {
  questionList.innerHTML = "";
  editorQuestions.forEach((item, qi) => {
    const box = document.createElement("div");
    box.className = "q-editor";

    const head = document.createElement("div");
    head.className = "q-editor-head";
    const title = document.createElement("strong");
    title.textContent = `Frage ${qi + 1}`;
    const del = document.createElement("button");
    del.type = "button";
    del.className = "q-del";
    del.textContent = "Entfernen";
    del.addEventListener("click", () => {
      editorQuestions.splice(qi, 1);
      if (editorQuestions.length === 0) editorQuestions.push(newQuestion("quiz"));
      renderEditor();
    });
    head.append(title, del);
    box.appendChild(head);

    const typeWrap = document.createElement("div");
    const typeLabel = document.createElement("label");
    typeLabel.className = "q-label";
    typeLabel.textContent = "Fragetyp";
    const typeSel = document.createElement("select");
    for (const [key, label] of Object.entries(TYPES)) {
      const opt = document.createElement("option");
      opt.value = key;
      opt.textContent = label;
      if (item.type === key) opt.selected = true;
      typeSel.appendChild(opt);
    }
    typeSel.addEventListener("change", () => {
      editorQuestions[qi].type = typeSel.value;
      renderEditor();
    });
    typeWrap.append(typeLabel, typeSel);
    box.appendChild(typeWrap);

    const qInput = document.createElement("input");
    qInput.type = "text";
    qInput.maxLength = 200;
    qInput.placeholder = "Frage (z. B. Was ist 7 × 8?)";
    qInput.value = item.q;
    qInput.addEventListener("input", () => { editorQuestions[qi].q = qInput.value; });
    box.appendChild(qInput);

    const fields = document.createElement("div");
    fields.className = "form-col";
    fields.style.marginTop = "0";

    if (item.type === "quiz") {
      const letters = ["A", "B", "C", "D"];
      item.opts.forEach((optText, oi) => {
        const row = document.createElement("div");
        row.className = "opt-row";
        const radio = document.createElement("input");
        radio.type = "radio";
        radio.name = `correct-${qi}`;
        radio.checked = item.a === oi;
        radio.setAttribute("aria-label", `Antwort ${letters[oi]} ist richtig`);
        radio.addEventListener("change", () => { editorQuestions[qi].a = oi; });
        const letter = document.createElement("span");
        letter.className = "opt-letter";
        letter.textContent = letters[oi];
        const input = document.createElement("input");
        input.type = "text";
        input.maxLength = 120;
        input.placeholder = `Antwort ${letters[oi]}`;
        input.value = optText;
        input.addEventListener("input", () => { editorQuestions[qi].opts[oi] = input.value; });
        row.append(radio, letter, input);
        fields.appendChild(row);
      });
    } else if (item.type === "truefalse") {
      ["Wahr", "Falsch"].forEach((label, oi) => {
        const row = document.createElement("div");
        row.className = "opt-row";
        const radio = document.createElement("input");
        radio.type = "radio";
        radio.name = `correct-${qi}`;
        radio.checked = item.a === oi;
        radio.addEventListener("change", () => { editorQuestions[qi].a = oi; });
        const span = document.createElement("span");
        span.textContent = label;
        span.style.fontWeight = "700";
        row.append(radio, span);
        fields.appendChild(row);
      });
    } else if (item.type === "puzzle") {
      const hint = document.createElement("p");
      hint.className = "muted";
      hint.style.margin = "0";
      hint.textContent = "Trage die Teile in der RICHTIGEN Reihenfolge ein (1 = zuerst).";
      fields.appendChild(hint);
      item.opts.forEach((optText, oi) => {
        const row = document.createElement("div");
        row.className = "opt-row";
        const num = document.createElement("span");
        num.className = "opt-letter";
        num.textContent = String(oi + 1);
        const input = document.createElement("input");
        input.type = "text";
        input.maxLength = 120;
        input.placeholder = `Teil ${oi + 1}`;
        input.value = optText;
        input.addEventListener("input", () => { editorQuestions[qi].opts[oi] = input.value; });
        row.append(num, input);
        fields.appendChild(row);
      });
    } else if (item.type === "slider") {
      const row = document.createElement("div");
      row.className = "q-row";
      const mk = (label, key) => {
        const wrap = document.createElement("div");
        const lab = document.createElement("label");
        lab.className = "q-label";
        lab.textContent = label;
        const inp = document.createElement("input");
        inp.type = "number";
        inp.value = item[key];
        inp.addEventListener("input", () => { editorQuestions[qi][key] = Number(inp.value); });
        wrap.append(lab, inp);
        return wrap;
      };
      row.append(mk("Minimum", "min"), mk("Maximum", "max"), mk("Richtige Zahl", "correctValue"));
      fields.appendChild(row);
    } else if (item.type === "poll") {
      const hint = document.createElement("p");
      hint.className = "muted";
      hint.style.margin = "0";
      hint.textContent = "Mindestens 2 Optionen ausfüllen (keine richtige Antwort, keine Punkte).";
      fields.appendChild(hint);
      const letters = ["A", "B", "C", "D"];
      item.opts.forEach((optText, oi) => {
        const row = document.createElement("div");
        row.className = "opt-row";
        const letter = document.createElement("span");
        letter.className = "opt-letter";
        letter.textContent = letters[oi];
        const input = document.createElement("input");
        input.type = "text";
        input.maxLength = 120;
        input.placeholder = `Option ${letters[oi]}`;
        input.value = optText;
        input.addEventListener("input", () => { editorQuestions[qi].opts[oi] = input.value; });
        row.append(letter, input);
        fields.appendChild(row);
      });
    } else if (item.type === "scale") {
      const wrap = document.createElement("div");
      const lab = document.createElement("label");
      lab.className = "q-label";
      lab.textContent = "Skala";
      const sel = document.createElement("select");
      [5, 10].forEach(n => {
        const opt = document.createElement("option");
        opt.value = String(n);
        opt.textContent = `1 bis ${n}`;
        if (item.scaleMax === n) opt.selected = true;
        sel.appendChild(opt);
      });
      sel.addEventListener("change", () => { editorQuestions[qi].scaleMax = Number(sel.value); });
      wrap.append(lab, sel);
      fields.appendChild(wrap);
    } else if (item.type === "info") {
      const hint = document.createElement("p");
      hint.className = "muted";
      hint.style.margin = "0";
      hint.textContent = "Wird nur gezeigt – keine Antwort nötig.";
      fields.appendChild(hint);
    }
    box.appendChild(fields);

    const row2 = document.createElement("div");
    row2.className = "q-row";
    const ptsWrap = document.createElement("div");
    const ptsLab = document.createElement("label");
    ptsLab.className = "q-label";
    ptsLab.textContent = "Punkte";
    const ptsSel = document.createElement("select");
    [[0, "Keine Punkte"], [1000, "Standard (1000)"], [2000, "Doppelt (2000)"]].forEach(([val, label]) => {
      const opt = document.createElement("option");
      opt.value = String(val);
      opt.textContent = label;
      if (item.points === val) opt.selected = true;
      ptsSel.appendChild(opt);
    });
    ptsSel.addEventListener("change", () => { editorQuestions[qi].points = Number(ptsSel.value); });
    ptsWrap.append(ptsLab, ptsSel);

    const timeWrap = document.createElement("div");
    const timeLab = document.createElement("label");
    timeLab.className = "q-label";
    timeLab.textContent = "Zeit pro Frage";
    const timeSel = document.createElement("select");
    [10, 20, 30, 60].forEach(n => {
      const opt = document.createElement("option");
      opt.value = String(n);
      opt.textContent = `${n} Sekunden`;
      if (item.timeLimit === n) opt.selected = true;
      timeSel.appendChild(opt);
    });
    timeSel.addEventListener("change", () => { editorQuestions[qi].timeLimit = Number(timeSel.value); });
    timeWrap.append(timeLab, timeSel);

    row2.append(ptsWrap, timeWrap);
    box.appendChild(row2);

    questionList.appendChild(box);
  });
}

function collectEditorQuestions() {
  return editorQuestions.map(item => {
    const base = { type: item.type, q: (item.q || "").trim(), points: item.points, timeLimit: item.timeLimit };
    if (item.type === "quiz" || item.type === "poll" || item.type === "puzzle") {
      base.opts = (item.opts || []).map(o => (o || "").trim());
      base.a = item.a;
    } else if (item.type === "truefalse") {
      base.opts = ["Wahr", "Falsch"];
      base.a = item.a;
    } else if (item.type === "slider") {
      base.min = item.min;
      base.max = item.max;
      base.correctValue = item.correctValue;
    } else if (item.type === "scale") {
      base.scaleMax = item.scaleMax;
    }
    return base;
  });
}

function validateQuestions(questions) {
  if (!Array.isArray(questions) || questions.length === 0) return "Bitte mindestens eine Frage ausfüllen.";
  for (let i = 0; i < questions.length; i++) {
    const item = questions[i];
    const n = i + 1;
    if (!item.q) return `Frage ${n}: Bitte die Frage ausfüllen.`;
    if (item.type === "quiz") {
      if (!Array.isArray(item.opts) || item.opts.length !== 4 || item.opts.some(o => !o)) return `Frage ${n}: Bitte alle 4 Antworten ausfüllen.`;
      if (!Number.isInteger(item.a) || item.a < 0 || item.a > 3) return `Frage ${n}: Bitte die richtige Antwort auswählen.`;
    } else if (item.type === "truefalse") {
      if (!Number.isInteger(item.a) || item.a < 0 || item.a > 1) return `Frage ${n}: Bitte Wahr oder Falsch als richtig wählen.`;
    } else if (item.type === "puzzle") {
      if (!Array.isArray(item.opts) || item.opts.length !== 4 || item.opts.some(o => !o)) return `Frage ${n}: Bitte alle 4 Teile ausfüllen.`;
    } else if (item.type === "slider") {
      if (!Number.isFinite(item.min) || !Number.isFinite(item.max) || !Number.isFinite(item.correctValue)) return `Frage ${n}: Bitte Minimum, Maximum und richtige Zahl eintragen.`;
      if (item.min >= item.max) return `Frage ${n}: Minimum muss kleiner als Maximum sein.`;
      if (item.correctValue < item.min || item.correctValue > item.max) return `Frage ${n}: Richtige Zahl muss zwischen Minimum und Maximum liegen.`;
    } else if (item.type === "poll") {
      const filled = (item.opts || []).filter(o => o);
      if (filled.length < 2) return `Frage ${n}: Bitte mindestens 2 Optionen ausfüllen.`;
    }
  }
  return null;
}

addQuestionBtn.addEventListener("click", () => {
  editorQuestions.push(newQuestion("quiz"));
  renderEditor();
});

downloadBtn.addEventListener("click", () => {
  const questions = collectEditorQuestions();
  const err = validateQuestions(questions);
  if (err) {
    customMsg.textContent = err;
    customMsg.style.color = "#f87171";
    return;
  }
  const title = quizTitle.value.trim() || "Mein Klassen-Quiz";
  const payload = { title, questions };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = (title.replace(/[^\wäöüÄÖÜß -]+/g, "").trim().replace(/\s+/g, "-").toLowerCase() || "klassen-quiz") + ".json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  customMsg.textContent = "Datei heruntergeladen – du kannst sie später wieder hochladen.";
  customMsg.style.color = "#34d399";
});

uploadInput.addEventListener("change", () => {
  const file = uploadInput.files && uploadInput.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result || ""));
      let title = "";
      let raw = null;
      if (Array.isArray(parsed)) {
        raw = parsed;
      } else if (parsed && typeof parsed === "object") {
        title = typeof parsed.title === "string" ? parsed.title : "";
        raw = parsed.questions;
      }
      if (!Array.isArray(raw)) throw new Error("Format");
      const cleaned = raw.map(item => {
        const base = newQuestion(item?.type && TYPES[item.type] ? item.type : "quiz");
        base.q = String(item?.q || "").trim();
        if (Array.isArray(item?.opts)) base.opts = item.opts.map(o => String(o || "").trim());
        if (Number.isInteger(item?.a)) base.a = item.a;
        if (Number.isFinite(item?.points)) base.points = item.points;
        if (Number.isFinite(item?.timeLimit)) base.timeLimit = item.timeLimit;
        if (Number.isFinite(item?.min)) base.min = item.min;
        if (Number.isFinite(item?.max)) base.max = item.max;
        if (Number.isFinite(item?.correctValue)) base.correctValue = item.correctValue;
        if (Number.isFinite(item?.scaleMax)) base.scaleMax = item.scaleMax;
        return base;
      });
      const err = validateQuestions(cleaned);
      if (err) throw new Error(err);
      editorQuestions = cleaned;
      if (title) quizTitle.value = title;
      renderEditor();
      customMsg.textContent = `${cleaned.length} Fragen übernommen – jetzt kannst du den Raum erstellen.`;
      customMsg.style.color = "#34d399";
    } catch (e) {
      customMsg.textContent = "Datei konnte nicht gelesen werden: " + (e.message || "Ungültiges Format");
      customMsg.style.color = "#f87171";
    }
    uploadInput.value = "";
  };
  reader.readAsText(file);
});

async function createRoom(title, questions) {
  const code = genCode();
  const { error } = await sb.from("quiz_rooms").insert({
    code,
    title,
    status: "lobby",
    current_index: 0,
    questions,
    players: {}
  });
  if (error) throw error;
  return code;
}

createCustomBtn.addEventListener("click", async () => {
  const questions = collectEditorQuestions();
  const err = validateQuestions(questions);
  if (err) {
    customMsg.textContent = err;
    customMsg.style.color = "#f87171";
    return;
  }
  customMsg.textContent = "Erstelle Raum …";
  customMsg.style.color = "";
  try {
    const code = await createRoom(quizTitle.value.trim() || "Mein Klassen-Quiz", questions);
    isHost = true;
    myName = "Host";
    enterRoom(code);
  } catch (e) {
    customMsg.textContent = "Fehler: " + e.message;
    customMsg.style.color = "#f87171";
  }
});

renderEditor();

/* ---------- Standard-Quiz ---------- */

createBtn.addEventListener("click", async () => {
  createMsg.textContent = "Erstelle Raum …";
  try {
    const code = await createRoom("FKG Klassen-Quiz", DEFAULT_QUESTIONS);
    isHost = true;
    myName = "Host";
    enterRoom(code);
  } catch (e) {
    createMsg.textContent = "Fehler: " + e.message;
  }
});

joinForm.addEventListener("submit", async e => {
  e.preventDefault();
  const code = joinCode.value.trim();
  const name = joinName.value.trim();
  joinMsg.textContent = "Trete bei …";
  const { data, error } = await sb.from("quiz_rooms").select("*").eq("code", code).single();
  if (error || !data) {
    joinMsg.textContent = "Raum nicht gefunden.";
    return;
  }
  const players = normalizePlayers(data.players || {});
  if (players[name]?.kicked) {
    joinMsg.textContent = "Dieser Name wurde vom Host gekickt.";
    joinMsg.style.color = "#f87171";
    return;
  }
  if (!players[name]) players[name] = emptyPlayer();
  await sb.from("quiz_rooms").update({ players }).eq("code", code);
  joinMsg.textContent = "";
  isHost = false;
  myName = name;
  enterRoom(code);
});

function enterRoom(code) {
  currentCode = code;
  menuView.hidden = true;
  builderView.hidden = true;
  roomView.hidden = false;
  roomCodeEl.textContent = code;
  answeredIndex = -1;
  renderedIndex = -1;
  missedResetIndex = -1;
  roleHint.textContent = isHost
    ? "Du bist der Host – du siehst die Frage mit den Antworten und schaltest weiter."
    : "Du bist Teilnehmer – tippe auf die richtige Antwort.";
  refreshRoom();
  pollTimer = setInterval(refreshRoom, 2000);
  timerTimer = setInterval(updateTimer, 500);
}

/** Gekickte Teilnehmer verlassen das Quiz automatisch. */
function leaveAsKicked() {
  clearInterval(pollTimer);
  clearInterval(timerTimer);
  pollTimer = timerTimer = null;
  currentCode = "";
  roomView.hidden = true;
  menuView.hidden = false;
  builderView.hidden = false;
  joinMsg.textContent = "Du wurdest vom Host gekickt und hast das Quiz verlassen.";
  joinMsg.style.color = "#f87171";
}

function updateTimer() {
  if (!currentQuestion || questionBox.hidden) return;
  const limit = currentTimeLimit || 30;
  const elapsed = elapsedSeconds();
  const remaining = Math.max(0, limit - elapsed);
  timerBar.style.transform = `scaleX(${remaining / limit})`;
  const secs = Math.ceil(remaining);
  // Dringlichkeit in Worten – nicht nur über Farbe/Icon
  timerText.textContent = remaining > 0
    ? (secs <= 5 ? `⏳ Nur noch ${secs} Sekunden!` : `⏱️ ${secs}s`)
    : "⏱️ Zeit um – keine Antworten mehr möglich!";
  if (remaining <= 0 && !isHost && answeredIndex !== renderedIndex) {
    qOptions.querySelectorAll("button, input, textarea").forEach(el => { el.disabled = true; });
    if (!answerFeedback.textContent) answerFeedback.textContent = "Zeit um! Keine Antwort mehr möglich.";
  }
}

/**
 * Antwort absenden: Antwort + erreichte Punkte in quiz_answers speichern,
 * eigene Punkte/Streak im Raum aktualisieren.
 */
async function submitAnswer(answer, feedbackText, points, scored) {
  await sb.from("quiz_answers").insert({
    room_code: currentCode,
    player: myName,
    question_index: renderedIndex,
    answer: { ...answer, pts: points, correct: !!scored }
  });
  const { data: latest } = await sb.from("quiz_rooms").select("players").eq("code", currentCode).single();
  const pMap = normalizePlayers(latest?.players || {});
  const p = pMap[myName] || emptyPlayer();
  p.points += points;
  if (SCORING_TYPES.includes(currentQuestion?.type)) {
    if (scored) {
      p.streak += 1;
      p.best = Math.max(p.best, p.streak);
    } else {
      p.streak = 0;
    }
  }
  pMap[myName] = p;
  await sb.from("quiz_rooms").update({ players: pMap }).eq("code", currentCode);
  // Kein Ergebnis-Feedback vor der Auswertung – sonst könnten Mitspieler Schlüsse ziehen
  answerFeedback.textContent = feedbackText;
}

/** Nicht geantwortete Wertungsfrage bricht den Streak (einmal pro Frage). */
async function missedStreakReset() {
  if (isHost || missedResetIndex === renderedIndex) return;
  missedResetIndex = renderedIndex;
  const { data: latest } = await sb.from("quiz_rooms").select("players").eq("code", currentCode).single();
  const pMap = normalizePlayers(latest?.players || {});
  const p = pMap[myName];
  if (!p || p.streak === 0) return;
  p.streak = 0;
  pMap[myName] = p;
  await sb.from("quiz_rooms").update({ players: pMap }).eq("code", currentCode);
}

async function refreshRoom() {
  if (!currentCode) return;
  const seq = ++pollSeq;
  const { data } = await sb.from("quiz_rooms").select("*").eq("code", currentCode).single();
  if (seq !== pollSeq || !currentCode) return; // veraltete Polls nicht mehr anzeigen
  if (!data) return;

  const players = normalizePlayers(data.players || {});

  // Gekickte Teilnehmer fliegen automatisch raus
  if (!isHost && players[myName]?.kicked) {
    leaveAsKicked();
    return;
  }

  roomStatusEl.textContent = data.status;
  const names = Object.keys(players).filter(n => !players[n].kicked);

  if (data.status === "lobby") {
    lobbyBox.hidden = false;
    questionBox.hidden = true;
    podiumBox.hidden = true;
    playerCount.textContent = String(names.length);
    playerList.innerHTML = "";
    for (const n of names) {
      const li = document.createElement("li");
      const span = document.createElement("span");
      span.textContent = n;
      li.appendChild(span);
      if (isHost) {
        const kickBtn = document.createElement("button");
        kickBtn.type = "button";
        kickBtn.className = "kick-btn";
        kickBtn.textContent = "✕ kicken";
        kickBtn.addEventListener("click", () => kickPlayer(n));
        li.appendChild(kickBtn);
      }
      playerList.appendChild(li);
    }
    startQuizBtn.hidden = !isHost;
    lobbyHint.textContent = isHost
      ? "Warte, bis alle da sind, und tippe dann auf „Quiz starten“."
      : "Warte, bis der Host das Quiz startet …";
  } else if (data.status === "question") {
    lobbyBox.hidden = true;
    questionBox.hidden = false;
    podiumBox.hidden = true;
    const qObj = (data.questions || [])[data.current_index];
    if (!qObj) return;
    currentQuestion = qObj;
    currentStartedAt = data.question_started_at;
    currentTimeLimit = qObj.timeLimit || 30;

    if (renderedIndex !== data.current_index) {
      renderedIndex = data.current_index;
      puzzlePick = [];
      qTitle.textContent = `Frage ${data.current_index + 1}: ${qObj.q}`;
      if (isHost) renderHostQuestion(qObj);
      else renderParticipantQuestion(qObj);
    }
    nextBtn.hidden = !isHost;
    nextBtn.textContent = (data.current_index + 1 >= (data.questions || []).length) ? "Quiz beenden" : "Nächste Frage";

    // Antworten dieser Frage laden (einmal pro Poll)
    const { data: ansRows } = await sb.from("quiz_answers")
      .select("*")
      .eq("room_code", currentCode)
      .eq("question_index", data.current_index);
    const rows = ansRows || [];
    if (seq !== pollSeq || !currentCode) return;
    const answeredSet = new Set(rows.map(r => r.player));
    const activeNames = names;

    // Eigene Antwort (z. B. nach Reload/Rejoin) erkennen: keine Doppelantwort, keine Doppelpunkte
    if (!isHost && answeredSet.has(myName) && answeredIndex !== renderedIndex) {
      answeredIndex = renderedIndex;
      qOptions.querySelectorAll("button, input, textarea").forEach(el => { el.disabled = true; });
    }

    if (isHost) refreshHostResults(qObj, activeNames.length, rows);

    // Auswertung automatisch: sobald alle geantwortet haben ODER die Zeit um ist
    const allAnswered = activeNames.length > 0 && activeNames.every(n => answeredSet.has(n));
    const revealDue = qObj.type !== "info" && (allAnswered || timeIsUp());
    if (revealDue) {
      if (!isHost && SCORING_TYPES.includes(qObj.type) && !answeredSet.has(myName)) {
        await missedStreakReset();
      }
      if (seq !== pollSeq || !currentCode) return;
      applyReveal(qObj, players, rows, allAnswered, answeredSet);
    }
  } else if (data.status === "finished") {
    lobbyBox.hidden = true;
    questionBox.hidden = true;
    podiumBox.hidden = false;
    const sorted = Object.entries(players)
      .filter(([, p]) => !p.kicked)
      .sort((a, b) => b[1].points - a[1].points);
    podiumList.innerHTML = "";
    for (const [n, p] of sorted) {
      const li = document.createElement("li");
      li.textContent = `${n} – ${p.points} Punkte` + (p.best >= 2 ? ` (Best-Streak 🔥 ${p.best})` : "");
      podiumList.appendChild(li);
    }
  }
}

/** Host kickt einen Spieler – der Gekickte verlässt sein Gerät automatisch. */
async function kickPlayer(name) {
  const { data: latest } = await sb.from("quiz_rooms").select("players").eq("code", currentCode).single();
  const pMap = normalizePlayers(latest?.players || {});
  if (!pMap[name]) return;
  pMap[name].kicked = true;
  await sb.from("quiz_rooms").update({ players: pMap }).eq("code", currentCode);
  refreshRoom();
}

/**
 * Auswertung (alle geantwortet ODER Zeit um):
 * - Host: Frage + Antwortmöglichkeiten verschwinden, es bleibt NUR die Punkte-Tabelle
 *   (bei Nicht-Wertungsfragen zusätzlich die Ergebnisse, z. B. Umfrage-Balken).
 * - Teilnehmer: nur noch das Feedback, ob die eigene Antwort richtig/falsch war –
 *   und zwar erst jetzt, damit niemand vorher Schlüsse ziehen kann. Keine Tabelle!
 */
function applyReveal(qObj, players, rows, allAnswered, answeredSet) {
  const scoring = SCORING_TYPES.includes(qObj.type);

  if (isHost) {
    qTitle.hidden = true;
    timerWrap.hidden = true;
    qHostAnswers.hidden = true;
    qOptions.hidden = true;
    answerFeedback.hidden = true;
    hostResults.hidden = scoring; // Wertungsfrage: nur Tabelle; Umfrage & Co.: zusätzlich Ergebnisse
    overviewBox.hidden = false;
    renderOverview(players, rows, allAnswered);
  } else {
    qTitle.hidden = true;
    timerWrap.hidden = true;
    qOptions.hidden = true;
    hostResults.hidden = true;
    overviewBox.hidden = true;
    answerFeedback.hidden = false;
    answerFeedback.classList.add("reveal");
    if (scoring) {
      // Korrektheit aus der gespeicherten Antwort lesen – überlebt Reload/Rejoin des Geräts.
      // Mehrere Zeilen (z. B. Doppelantworten aus alten Sessions): eine richtige reicht für "Richtig".
      const myRows = rows.filter(r => r.player === myName);
      if (myRows.length === 0) {
        answerFeedback.textContent = "⏱️ Zeit um – keine Antwort abgegeben.";
      } else {
        const correct = myRows.some(r => r.answer && (r.answer.correct === true || (r.answer.correct === undefined && (r.answer.pts || 0) > 0)));
        answerFeedback.textContent = correct ? "✅ Richtig!" : "❌ Leider falsch!";
      }
    } else {
      answerFeedback.textContent = answeredSet.has(myName) ? "✅ Antwort abgegeben." : "Keine Antwort abgegeben.";
    }
  }
}

/** Punkte-Tabelle (nur Host): Rang, Punkte diese Frage, Streak, Gesamtpunkte. */
function renderOverview(players, rows, allAnswered) {
  if (!isHost) return;
  overviewBox.hidden = false;
  overviewTitle.textContent = allAnswered
    ? "🎉 Alle haben geantwortet – Punkte-Übersicht"
    : "⏱️ Zeit um – Punkte-Übersicht";

  const ptsByPlayer = {};
  rows.forEach(r => {
    const pts = r.answer && Number.isFinite(r.answer.pts) ? r.answer.pts : 0;
    ptsByPlayer[r.player] = (ptsByPlayer[r.player] || 0) + pts;
  });

  const active = Object.entries(players).filter(([, p]) => !p.kicked);
  active.sort((a, b) => b[1].points - a[1].points);

  overviewList.innerHTML = "";
  active.forEach(([name, p], i) => {
    const li = document.createElement("li");

    const rank = document.createElement("span");
    rank.className = "ov-rank";
    rank.textContent = `${i + 1}.`;

    const nameEl = document.createElement("span");
    nameEl.className = "ov-name";
    nameEl.textContent = name;

    const gain = document.createElement("span");
    const gainPts = ptsByPlayer[name] || 0;
    gain.className = "ov-gain" + (gainPts > 0 ? "" : " zero");
    gain.textContent = `+${gainPts}`;

    const streak = document.createElement("span");
    streak.className = "streak-chip" + (p.streak >= 1 ? "" : " cold");
    streak.textContent = `🔥 Streak ×${p.streak}`;

    const total = document.createElement("span");
    total.className = "ov-total";
    total.textContent = `⭐ ${p.points}`;

    li.append(rank, nameEl, gain, streak, total);
    overviewList.appendChild(li);
  });
}

function renderHostQuestion(qObj) {
  // Host sieht Frage + Antwortmöglichkeiten, aber NIE die richtige Antwort
  qTitle.hidden = false;
  qOptions.hidden = true;
  answerFeedback.hidden = true;
  hostResults.hidden = true;
  overviewBox.hidden = true;
  timerWrap.hidden = qObj.type === "info";
  qHostAnswers.hidden = false;
  qHostAnswers.innerHTML = "";
  qHostAnswers.style.listStyle = "none";

  if (qObj.type === "quiz") {
    const letters = ["A", "B", "C", "D"];
    qObj.opts.forEach((optText, idx) => {
      const li = document.createElement("li");
      li.textContent = `${letters[idx]}) ${optText}`;
      qHostAnswers.appendChild(li);
    });
  } else if (qObj.type === "truefalse") {
    ["Wahr", "Falsch"].forEach(label => {
      const li = document.createElement("li");
      li.textContent = label;
      qHostAnswers.appendChild(li);
    });
  } else if (qObj.type === "puzzle") {
    // Teile in zufälliger Reihenfolge zeigen – die richtige Ordnung bleibt verborgen
    shuffle(qObj.opts).forEach(optText => {
      const li = document.createElement("li");
      li.textContent = optText;
      qHostAnswers.appendChild(li);
    });
  } else if (qObj.type === "poll") {
    qObj.opts.forEach(optText => {
      if (!optText) return;
      const li = document.createElement("li");
      li.textContent = optText;
      qHostAnswers.appendChild(li);
    });
  } else {
    // Slider & Co.: keine Antwortliste – die richtige Zahl bleibt verborgen
    qHostAnswers.hidden = true;
  }
}

function renderParticipantQuestion(qObj) {
  qTitle.hidden = false;
  qHostAnswers.hidden = true;
  hostResults.hidden = true;
  overviewBox.hidden = true;
  timerWrap.hidden = qObj.type === "info";
  qOptions.hidden = false;
  answerFeedback.hidden = false;
  answerFeedback.classList.remove("reveal");
  answerFeedback.textContent = "";
  qOptions.innerHTML = "";

  if (qObj.type === "info") {
    const p = document.createElement("p");
    p.className = "muted";
    p.textContent = "ℹ️ Nur Info – warte auf die nächste Frage …";
    qOptions.appendChild(p);
    return;
  }

  if (qObj.type === "quiz" || qObj.type === "truefalse") {
    const grid = document.createElement("div");
    grid.className = "options-grid";
    const opts = qObj.type === "truefalse" ? ["Wahr", "Falsch"] : qObj.opts;
    opts.forEach((optText, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ans-btn" + (qObj.type === "truefalse" ? (idx === 0 ? " tf-true" : " tf-false") : "");
      btn.textContent = optText;
      btn.addEventListener("click", async () => {
        if (answeredIndex === renderedIndex) return;
        answeredIndex = renderedIndex;
        btn.classList.add("picked");
        grid.querySelectorAll(".ans-btn").forEach(b => { b.disabled = true; });
        const isCorrect = idx === qObj.a;
        const pts = isCorrect ? calcPoints(qObj.points, elapsedSeconds(), currentTimeLimit) : 0;
        await submitAnswer({ choice: idx }, "Antwort abgegeben – das Ergebnis kommt, wenn alle fertig sind.", pts, isCorrect);
      });
      grid.appendChild(btn);
    });
    qOptions.appendChild(grid);
  } else if (qObj.type === "puzzle") {
    puzzleShuffled = shuffle(qObj.opts.map((_, i) => i));
    const pool = document.createElement("div");
    pool.className = "puzzle-pool";
    const seq = document.createElement("div");
    seq.className = "puzzle-seq";
    const seqHint = document.createElement("span");
    seqHint.className = "muted";
    seqHint.textContent = "Tippe die Teile in der richtigen Reihenfolge an:";
    seq.appendChild(seqHint);
    const submit = document.createElement("button");
    submit.type = "button";
    submit.className = "btn-primary";
    submit.textContent = "Antwort abgeben";
    submit.disabled = true;
    const renderSeq = () => {
      seq.innerHTML = "";
      if (puzzlePick.length === 0) {
        seq.appendChild(seqHint);
      } else {
        puzzlePick.forEach(origIdx => {
          const chip = document.createElement("span");
          chip.className = "puzzle-chip";
          chip.textContent = qObj.opts[origIdx];
          seq.appendChild(chip);
        });
      }
      submit.disabled = puzzlePick.length !== qObj.opts.length;
    };
    puzzleShuffled.forEach(origIdx => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "puzzle-item";
      btn.textContent = qObj.opts[origIdx];
      btn.addEventListener("click", () => {
        if (answeredIndex === renderedIndex || puzzlePick.includes(origIdx)) return;
        puzzlePick.push(origIdx);
        btn.disabled = true;
        renderSeq();
      });
      pool.appendChild(btn);
    });
    submit.addEventListener("click", async () => {
      if (answeredIndex === renderedIndex) return;
      answeredIndex = renderedIndex;
      pool.querySelectorAll(".puzzle-item").forEach(b => { b.disabled = true; });
      submit.disabled = true;
      const isCorrect = puzzlePick.every((v, i) => v === i);
      const pts = isCorrect ? calcPoints(qObj.points, elapsedSeconds(), currentTimeLimit) : 0;
      await submitAnswer({ order: puzzlePick }, "Antwort abgegeben – das Ergebnis kommt, wenn alle fertig sind.", pts, isCorrect);
    });
    qOptions.append(pool, seq, submit);
  } else if (qObj.type === "slider") {
    const wrap = document.createElement("div");
    wrap.className = "slider-wrap";
    const val = document.createElement("div");
    val.className = "slider-val";
    const range = document.createElement("input");
    range.type = "range";
    range.min = String(qObj.min);
    range.max = String(qObj.max);
    range.value = String(Math.round((qObj.min + qObj.max) / 2));
    val.textContent = range.value;
    range.addEventListener("input", () => { val.textContent = range.value; });
    const submit = document.createElement("button");
    submit.type = "button";
    submit.className = "btn-primary";
    submit.textContent = "Antwort abgeben";
    submit.addEventListener("click", async () => {
      if (answeredIndex === renderedIndex) return;
      answeredIndex = renderedIndex;
      range.disabled = true;
      submit.disabled = true;
      const answerVal = Number(range.value);
      const rangeSize = (qObj.max - qObj.min) || 1;
      const accuracy = 1 - Math.abs(answerVal - qObj.correctValue) / rangeSize;
      const pts = (qObj.points || 0) > 0 ? Math.round(qObj.points * Math.max(0, accuracy) * (1 - 0.5 * Math.min(1, elapsedSeconds() / currentTimeLimit))) : 0;
      await submitAnswer({ value: answerVal }, "Antwort abgegeben – das Ergebnis kommt, wenn alle fertig sind.", pts, pts > 0);
    });
    wrap.append(val, range, submit);
    qOptions.appendChild(wrap);
  } else if (qObj.type === "poll") {
    const grid = document.createElement("div");
    grid.className = "options-grid";
    qObj.opts.forEach((optText, idx) => {
      if (!optText) return;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ans-btn";
      btn.textContent = optText;
      btn.addEventListener("click", async () => {
        if (answeredIndex === renderedIndex) return;
        answeredIndex = renderedIndex;
        btn.classList.add("picked");
        grid.querySelectorAll(".ans-btn").forEach(b => { b.disabled = true; });
        await submitAnswer({ choice: idx }, "Stimme abgegeben!", 0, null);
      });
      grid.appendChild(btn);
    });
    qOptions.appendChild(grid);
  } else if (qObj.type === "wordcloud") {
    const wrap = document.createElement("div");
    wrap.className = "form-col";
    const input = document.createElement("input");
    input.type = "text";
    input.maxLength = 40;
    input.placeholder = "Ein Wort eingeben …";
    const submit = document.createElement("button");
    submit.type = "button";
    submit.className = "btn-primary";
    submit.textContent = "Absenden";
    submit.addEventListener("click", async () => {
      if (answeredIndex === renderedIndex) return;
      const word = input.value.trim();
      if (!word) return;
      answeredIndex = renderedIndex;
      input.disabled = true;
      submit.disabled = true;
      await submitAnswer({ word }, "Wort abgesendet!", 0, null);
    });
    wrap.append(input, submit);
    qOptions.appendChild(wrap);
  } else if (qObj.type === "openended") {
    const wrap = document.createElement("div");
    wrap.className = "form-col";
    const input = document.createElement("textarea");
    input.rows = 3;
    input.maxLength = 300;
    input.placeholder = "Deine Antwort …";
    const submit = document.createElement("button");
    submit.type = "button";
    submit.className = "btn-primary";
    submit.textContent = "Absenden";
    submit.addEventListener("click", async () => {
      if (answeredIndex === renderedIndex) return;
      const text = input.value.trim();
      if (!text) return;
      answeredIndex = renderedIndex;
      input.disabled = true;
      submit.disabled = true;
      await submitAnswer({ text }, "Antwort abgesendet!", 0, null);
    });
    wrap.append(input, submit);
    qOptions.appendChild(wrap);
  } else if (qObj.type === "brainstorm") {
    const wrap = document.createElement("div");
    wrap.className = "form-col";
    const input = document.createElement("input");
    input.type = "text";
    input.maxLength = 120;
    input.placeholder = "Deine Idee …";
    const submit = document.createElement("button");
    submit.type = "button";
    submit.className = "btn-primary";
    submit.textContent = "Idee absenden";
    const list = document.createElement("div");
    list.id = "brainstormList";
    submit.addEventListener("click", async () => {
      if (answeredIndex === renderedIndex) return;
      const text = input.value.trim();
      if (!text) return;
      answeredIndex = renderedIndex;
      input.disabled = true;
      submit.disabled = true;
      await submitAnswer({ text }, "Idee abgesendet! Tippe jetzt auf 👍, um Ideen zu unterstützen.", 0, null);
      loadBrainstormList();
    });
    wrap.append(input, submit, list);
    qOptions.appendChild(wrap);
    loadBrainstormList();
  } else if (qObj.type === "scale") {
    const row = document.createElement("div");
    row.className = "scale-row";
    const max = qObj.scaleMax || 5;
    for (let v = 1; v <= max; v++) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "scale-btn";
      btn.textContent = String(v);
      btn.addEventListener("click", async () => {
        if (answeredIndex === renderedIndex) return;
        answeredIndex = renderedIndex;
        btn.classList.add("picked");
        row.querySelectorAll(".scale-btn").forEach(b => { b.disabled = true; });
        await submitAnswer({ value: v }, "Bewertung abgegeben!", 0, null);
      });
      row.appendChild(btn);
    }
    qOptions.appendChild(row);
  }
}

async function loadBrainstormList() {
  const list = document.getElementById("brainstormList");
  if (!list) return;
  const { data } = await sb.from("quiz_answers").select("*").eq("room_code", currentCode).eq("question_index", renderedIndex);
  const rows = data || [];
  const ideas = rows.filter(r => r.answer && r.answer.text && !( "upvote_for" in (r.answer || {}) ));
  const upvotes = rows.filter(r => r.answer && r.answer.upvote_for);
  // Eine Stimme pro Person und Idee (auch alte doppelte Zeilen nur einmal zählen).
  const seenVote = new Set();
  const counts = {};
  const myVotes = new Set();
  upvotes.forEach(r => {
    const key = `${r.player}|${r.answer.upvote_for}`;
    if (seenVote.has(key)) return;
    seenVote.add(key);
    counts[r.answer.upvote_for] = (counts[r.answer.upvote_for] || 0) + 1;
    if (r.player === myName) myVotes.add(r.answer.upvote_for);
  });
  ideas.sort((a, b) => (counts[b.id] || 0) - (counts[a.id] || 0));
  list.innerHTML = "";
  const title = document.createElement("h3");
  title.textContent = `Ideen (${ideas.length}) – tippe 👍 zum Unterstützen`;
  list.appendChild(title);
  const ul = document.createElement("ul");
  ul.className = "res-list";
  for (const idea of ideas) {
    const li = document.createElement("li");
    const span = document.createElement("span");
    span.textContent = `${idea.answer.text} (${idea.player}) – ${counts[idea.id] || 0}× `;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn-sec";
    btn.textContent = "👍";
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      await sb.from("quiz_answers").insert({
        room_code: currentCode,
        player: myName,
        question_index: renderedIndex,
        answer: { upvote_for: idea.id }
      });
      loadBrainstormList();
    });
    li.append(span, btn);
    ul.appendChild(li);
  }
  list.appendChild(ul);
}

function refreshHostResults(qObj, totalPlayers, rows) {
  hostResults.innerHTML = "";
  const head = document.createElement("h3");
  hostResults.appendChild(head);

  if (qObj.type === "quiz" || qObj.type === "truefalse") {
    const correct = rows.filter(r => r.answer && r.answer.choice === qObj.a).length;
    head.textContent = `${rows.length} von ${totalPlayers} geantwortet – ${correct} richtig`;
  } else if (qObj.type === "puzzle") {
    const correct = rows.filter(r => r.answer && Array.isArray(r.answer.order) && r.answer.order.every((v, i) => v === i)).length;
    head.textContent = `${rows.length} von ${totalPlayers} geantwortet – ${correct} richtig`;
  } else if (qObj.type === "slider") {
    head.textContent = `${rows.length} von ${totalPlayers} geantwortet`;
  } else if (qObj.type === "poll") {
    head.textContent = `Umfrage – ${rows.length} Stimmen`;
    const counts = qObj.opts.map(() => 0);
    rows.forEach(r => { if (r.answer && Number.isInteger(r.answer.choice)) counts[r.answer.choice] = (counts[r.answer.choice] || 0) + 1; });
    const total = rows.length || 1;
    qObj.opts.forEach((optText, idx) => {
      if (!optText) return;
      const pct = Math.round((counts[idx] / total) * 100);
      const row = document.createElement("div");
      row.className = "res-bar-row";
      const lab = document.createElement("span");
      lab.className = "res-bar-label";
      lab.textContent = optText;
      const track = document.createElement("div");
      track.className = "res-bar-track";
      const fill = document.createElement("div");
      fill.className = "res-bar-fill";
      fill.style.transform = `scaleX(${pct / 100})`;
      track.appendChild(fill);
      const pctEl = document.createElement("span");
      pctEl.className = "res-bar-pct";
      pctEl.textContent = `${pct}%`;
      row.append(lab, track, pctEl);
      hostResults.appendChild(row);
    });
  } else if (qObj.type === "wordcloud") {
    head.textContent = `Wortwolke – ${rows.length} Wörter`;
    const counts = {};
    rows.forEach(r => {
      const w = (r.answer && r.answer.word ? String(r.answer.word).trim().toLowerCase() : "");
      if (w) counts[w] = (counts[w] || 0) + 1;
    });
    const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    const wrap = document.createElement("div");
    for (const [word, count] of sorted) {
      const chip = document.createElement("span");
      chip.className = "res-word";
      chip.textContent = `${word} (${count})`;
      wrap.appendChild(chip);
    }
    hostResults.appendChild(wrap);
  } else if (qObj.type === "openended") {
    head.textContent = `Antworten – ${rows.length}`;
    const ul = document.createElement("ul");
    ul.className = "res-list";
    rows.forEach(r => {
      const li = document.createElement("li");
      li.textContent = `${r.answer?.text || ""} (${r.player})`;
      ul.appendChild(li);
    });
    hostResults.appendChild(ul);
  } else if (qObj.type === "brainstorm") {
    const ideas = rows.filter(r => r.answer && r.answer.text && !("upvote_for" in (r.answer || {})));
    const upvotes = rows.filter(r => r.answer && r.answer.upvote_for);
    const counts = {};
    upvotes.forEach(r => { counts[r.answer.upvote_for] = (counts[r.answer.upvote_for] || 0) + 1; });
    ideas.sort((a, b) => (counts[b.id] || 0) - (counts[a.id] || 0));
    head.textContent = `Brainstorm – ${ideas.length} Ideen`;
    const ul = document.createElement("ul");
    ul.className = "res-list";
    ideas.forEach(idea => {
      const li = document.createElement("li");
      li.textContent = `${idea.answer.text} (${idea.player}) – ${counts[idea.id] || 0} Upvotes`;
      ul.appendChild(li);
    });
    hostResults.appendChild(ul);
  } else if (qObj.type === "scale") {
    const vals = rows.map(r => r.answer?.value).filter(v => Number.isFinite(v));
    const avg = vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : "–";
    head.textContent = `Skala – Durchschnitt ${avg} (${vals.length} Bewertungen)`;
    const max = qObj.scaleMax || 5;
    for (let v = 1; v <= max; v++) {
      const count = vals.filter(x => x === v).length;
      const pct = vals.length ? Math.round((count / vals.length) * 100) : 0;
      const row = document.createElement("div");
      row.className = "res-bar-row";
      const lab = document.createElement("span");
      lab.className = "res-bar-label";
      lab.textContent = String(v);
      const track = document.createElement("div");
      track.className = "res-bar-track";
      const fill = document.createElement("div");
      fill.className = "res-bar-fill";
      fill.style.transform = `scaleX(${pct / 100})`;
      track.appendChild(fill);
      const pctEl = document.createElement("span");
      pctEl.className = "res-bar-pct";
      pctEl.textContent = `${pct}%`;
      row.append(lab, track, pctEl);
      hostResults.appendChild(row);
    }
  } else if (qObj.type === "info") {
    head.textContent = "Info-Frage – keine Antwort nötig.";
  }
}

startQuizBtn.addEventListener("click", async () => {
  await sb.from("quiz_rooms").update({
    status: "question",
    current_index: 0,
    question_started_at: new Date().toISOString()
  }).eq("code", currentCode);
  refreshRoom();
});

nextBtn.addEventListener("click", async () => {
  const { data } = await sb.from("quiz_rooms").select("*").eq("code", currentCode).single();
  if (!data) return;
  const nextIdx = (data.current_index || 0) + 1;
  if (nextIdx >= (data.questions || []).length) {
    await sb.from("quiz_rooms").update({ status: "finished" }).eq("code", currentCode);
  } else {
    await sb.from("quiz_rooms").update({
      current_index: nextIdx,
      question_started_at: new Date().toISOString()
    }).eq("code", currentCode);
  }
  refreshRoom();
});

leaveBtn.addEventListener("click", () => {
  clearInterval(pollTimer);
  clearInterval(timerTimer);
  location.reload();
});
