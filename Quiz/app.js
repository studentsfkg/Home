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
let pollTimer = null;

const menuView = document.getElementById("menuView");
const roomView = document.getElementById("roomView");
const joinForm = document.getElementById("joinForm");
const joinCode = document.getElementById("joinCode");
const joinName = document.getElementById("joinName");
const joinMsg = document.getElementById("joinMsg");
const createBtn = document.getElementById("createBtn");
const createMsg = document.getElementById("createMsg");

const roomCodeEl = document.getElementById("roomCodeEl");
const roomStatusEl = document.getElementById("roomStatusEl");
const lobbyBox = document.getElementById("lobbyBox");
const playerCount = document.getElementById("playerCount");
const playerList = document.getElementById("playerList");
const startQuizBtn = document.getElementById("startQuizBtn");
const questionBox = document.getElementById("questionBox");
const qTitle = document.getElementById("qTitle");
const qOptions = document.getElementById("qOptions");
const answerFeedback = document.getElementById("answerFeedback");
const nextBtn = document.getElementById("nextBtn");
const podiumBox = document.getElementById("podiumBox");
const podiumList = document.getElementById("podiumList");
const leaveBtn = document.getElementById("leaveBtn");

function genCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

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
  roomView.hidden = false;
  roomCodeEl.textContent = code;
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
  } else if (data.status === "question") {
    lobbyBox.hidden = true;
    questionBox.hidden = false;
    podiumBox.hidden = true;
    const qObj = (data.questions || [])[data.current_index];
    if (!qObj) return;
    qTitle.textContent = `Frage ${data.current_index + 1}: ${qObj.q}`;
    if (answeredIndex !== data.current_index) {
      answerFeedback.textContent = "";
      qOptions.innerHTML = "";
      qObj.opts.forEach((optText, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "ans-btn";
        btn.textContent = optText;
        btn.addEventListener("click", async () => {
          if (answeredIndex === data.current_index) return;
          answeredIndex = data.current_index;
          btn.classList.add("picked");
          const isCorrect = idx === qObj.a;
          answerFeedback.textContent = isCorrect ? "Richtig! +100 Punkte" : "Leider falsch!";
          if (isCorrect && !isHost) {
            const { data: latest } = await sb.from("quiz_rooms").select("players").eq("code", currentCode).single();
            const pMap = latest?.players || {};
            pMap[myName] = (pMap[myName] || 0) + 100;
            await sb.from("quiz_rooms").update({ players: pMap }).eq("code", currentCode);
          }
        });
        qOptions.appendChild(btn);
      });
    }
    nextBtn.hidden = !isHost;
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
