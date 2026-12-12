import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://rsshyrnohmiotwohspvw.supabase.co";
const SUPABASE_KEY = "sb_publishable_olgYybAcmvNySIl_-xyknw_41MZ_XXR";
const sb = createClient(SUPABASE_URL, SUPABASE_KEY);

const DEFAULT_QUESTIONS = [
  { q: "Wie viele Bundesländer hat Deutschland?", opts: ["14", "16", "18", "12"], a: 1 },
  { q: "Was ist die Hauptstadt von Australien?", opts: ["Sydney", "Melbourne", "Canberra", "Perth"], a: 2 },
  { q: "Wie viele Minuten hat eine normale Schulstunde?", opts: ["40", "45", "50", "60"], a: 1 },
  { q: "Welches Element hat das Symbol 'O'?", opts: ["Gold", "Sauerstoff", "Osmium", "Silber"], a: 1 },
  { q: "Wie viel ist 12 × 12?", opts: ["124", "144", "132", "156"], a: 1 }
];

let currentCode = "";
let myName = "";
let isHost = false;
let answeredIndex = -1;
let renderedIndex = -1;
let pollTimer = null;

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
const qHostAnswers = document.getElementById("qHostAnswers");
const qOptions = document.getElementById("qOptions");
const answerFeedback = document.getElementById("answerFeedback");
const nextBtn = document.getElementById("nextBtn");
const podiumBox = document.getElementById("podiumBox");
const podiumList = document.getElementById("podiumList");
const leaveBtn = document.getElementById("leaveBtn");

function genCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

/* ---------- Fragen-Editor (eigene Fragen erstellen) ---------- */

let editorQuestions = [{ q: "", opts: ["", "", "", ""], a: 0 }];

function renderEditor() {
  questionList.innerHTML = "";
  editorQuestions.forEach((item, qi) => {
    const box = document.createElement("div");
    box.className = "q-editor";
    box.dataset.index = String(qi);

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
      if (editorQuestions.length === 0) editorQuestions.push({ q: "", opts: ["", "", "", ""], a: 0 });
      renderEditor();
    });
    head.append(title, del);

    const qInput = document.createElement("input");
    qInput.type = "text";
    qInput.maxLength = 200;
    qInput.placeholder = "Frage (z. B. Was ist 7 × 8?)";
    qInput.value = item.q;
    qInput.addEventListener("input", () => { editorQuestions[qi].q = qInput.value; });

    box.append(head, qInput);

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
      box.appendChild(row);
    });

    questionList.appendChild(box);
  });
}

function collectEditorQuestions() {
  return editorQuestions.map(item => ({
    q: (item.q || "").trim(),
    opts: (item.opts || []).map(o => (o || "").trim()),
    a: item.a
  }));
}

function validateQuestions(questions) {
  if (!Array.isArray(questions) || questions.length === 0) return "Bitte mindestens eine Frage ausfüllen.";
  for (let i = 0; i < questions.length; i++) {
    const item = questions[i];
    if (!item.q) return `Frage ${i + 1}: Bitte die Frage ausfüllen.`;
    if (!Array.isArray(item.opts) || item.opts.length !== 4 || item.opts.some(o => !o)) {
      return `Frage ${i + 1}: Bitte alle 4 Antworten ausfüllen.`;
    }
    if (!Number.isInteger(item.a) || item.a < 0 || item.a > 3) {
      return `Frage ${i + 1}: Bitte die richtige Antwort auswählen.`;
    }
  }
  return null;
}

addQuestionBtn.addEventListener("click", () => {
  editorQuestions.push({ q: "", opts: ["", "", "", ""], a: 0 });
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
  a.download = title.replace(/[^\wäöüÄÖÜß -]+/g, "").trim().replace(/\s+/g, "-").toLowerCase() || "klassen-quiz";
  a.download += ".json";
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
      let questions = null;
      if (Array.isArray(parsed)) {
        questions = parsed;
      } else if (parsed && typeof parsed === "object") {
        title = typeof parsed.title === "string" ? parsed.title : "";
        questions = parsed.questions;
      }
      if (!Array.isArray(questions)) throw new Error("Format");
      const cleaned = questions.map(item => ({
        q: String(item?.q || "").trim(),
        opts: Array.isArray(item?.opts) ? item.opts.map(o => String(o || "").trim()) : [],
        a: Number.isInteger(item?.a) ? item.a : 0
      }));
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
  const code = genCode();
  const title = quizTitle.value.trim() || "Mein Klassen-Quiz";
  const { error } = await sb.from("quiz_rooms").insert({
    code,
    title,
    status: "lobby",
    current_index: 0,
    questions,
    players: {}
  });
  if (error) {
    customMsg.textContent = "Fehler: " + error.message;
    customMsg.style.color = "#f87171";
    return;
  }
  isHost = true;
  myName = "Host";
  enterRoom(code);
});

renderEditor();

/* ---------- Standard-Quiz ---------- */

createBtn.addEventListener("click", async () => {
  createMsg.textContent = "Erstelle Raum …";
  const code = genCode();
  const { error } = await sb.from("quiz_rooms").insert({
    code,
    title: "FKG Klassen-Quiz",
    status: "lobby",
    current_index: 0,
    questions: DEFAULT_QUESTIONS,
    players: {}
  });
  if (error) {
    createMsg.textContent = "Fehler: " + error.message;
    return;
  }
  isHost = true;
  myName = "Host";
  enterRoom(code);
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
  const players = data.players || {};
  if (!players[name]) players[name] = 0;
  await sb.from("quiz_rooms").update({ players }).eq("code", code);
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
  roleHint.textContent = isHost
    ? "Du bist der Host – du siehst die Frage mit den Antworten und schaltest weiter."
    : "Du bist Teilnehmer – tippe auf die richtige Antwort.";
  refreshRoom();
  pollTimer = setInterval(refreshRoom, 2000);
}

async function refreshRoom() {
  if (!currentCode) return;
  const { data } = await sb.from("quiz_rooms").select("*").eq("code", currentCode).single();
  if (!data) return;

  roomStatusEl.textContent = data.status;
  const players = data.players || {};
  const names = Object.keys(players);

  if (data.status === "lobby") {
    lobbyBox.hidden = false;
    questionBox.hidden = true;
    podiumBox.hidden = true;
    playerCount.textContent = String(names.length);
    playerList.innerHTML = "";
    for (const n of names) {
      const li = document.createElement("li");
      li.textContent = n;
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
    qTitle.textContent = `Frage ${data.current_index + 1}: ${qObj.q}`;

    if (renderedIndex !== data.current_index) {
      renderedIndex = data.current_index;
      if (isHost) {
        // Host: nur Frage + Antworten als Liste, nichts klickbar
        qHostAnswers.hidden = false;
        qOptions.hidden = true;
        answerFeedback.hidden = true;
        qHostAnswers.innerHTML = "";
        qObj.opts.forEach((optText, idx) => {
          const li = document.createElement("li");
          li.textContent = optText + (idx === qObj.a ? "  ✓ (richtig)" : "");
          if (idx === qObj.a) li.className = "correct";
          qHostAnswers.appendChild(li);
        });
      } else {
        // Teilnehmer: nur die klickbaren Antwortfelder
        qHostAnswers.hidden = true;
        qOptions.hidden = false;
        answerFeedback.hidden = false;
        answerFeedback.textContent = "";
        qOptions.innerHTML = "";
        qObj.opts.forEach((optText, idx) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "ans-btn";
          btn.textContent = optText;
          if (answeredIndex === data.current_index) btn.disabled = true;
          btn.addEventListener("click", async () => {
            if (answeredIndex === data.current_index) return;
            answeredIndex = data.current_index;
            btn.classList.add("picked");
            qOptions.querySelectorAll(".ans-btn").forEach(b => { b.disabled = true; });
            const isCorrect = idx === qObj.a;
            answerFeedback.textContent = isCorrect ? "Richtig! +100 Punkte" : "Leider falsch!";
            if (isCorrect) {
              const { data: latest } = await sb.from("quiz_rooms").select("players").eq("code", currentCode).single();
              const pMap = latest?.players || {};
              pMap[myName] = (pMap[myName] || 0) + 100;
              await sb.from("quiz_rooms").update({ players: pMap }).eq("code", currentCode);
            }
          });
          qOptions.appendChild(btn);
        });
      }
    }
    nextBtn.hidden = !isHost;
    nextBtn.textContent = (data.current_index + 1 >= (data.questions || []).length) ? "Quiz beenden" : "Nächste Frage";
  } else if (data.status === "finished") {
    lobbyBox.hidden = true;
    questionBox.hidden = true;
    podiumBox.hidden = false;
    const sorted = Object.entries(players).sort((a, b) => b[1] - a[1]);
    podiumList.innerHTML = "";
    for (const [n, pts] of sorted) {
      const li = document.createElement("li");
      li.textContent = `${n} – ${pts} Punkte`;
      podiumList.appendChild(li);
    }
  }
}

startQuizBtn.addEventListener("click", async () => {
  await sb.from("quiz_rooms").update({ status: "question", current_index: 0 }).eq("code", currentCode);
  refreshRoom();
});

nextBtn.addEventListener("click", async () => {
  const { data } = await sb.from("quiz_rooms").select("*").eq("code", currentCode).single();
  if (!data) return;
  const nextIdx = (data.current_index || 0) + 1;
  if (nextIdx >= (data.questions || []).length) {
    await sb.from("quiz_rooms").update({ status: "finished" }).eq("code", currentCode);
  } else {
    await sb.from("quiz_rooms").update({ current_index: nextIdx }).eq("code", currentCode);
  }
  refreshRoom();
});

leaveBtn.addEventListener("click", () => {
  clearInterval(pollTimer);
  location.reload();
});
