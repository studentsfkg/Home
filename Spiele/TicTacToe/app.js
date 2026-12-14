const ENDPOINT = "https://rsshyrnohmiotwohspvw.supabase.co/functions/v1/ttt_v3";
const ANON = "sb_publishable_olgYybAcmvNySIl_-xyknw_41MZ_XXR";
const SESSION_KEY = "fkg-ttt-online";
const WIN_LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6]
];

const modeBotBtn = document.getElementById("modeBotBtn");
const modePvpBtn = document.getElementById("modePvpBtn");
const modeOnlineBtn = document.getElementById("modeOnlineBtn");
const botBar = document.getElementById("botBar");
const levelSelect = document.getElementById("levelSelect");
const newLocalBtn = document.getElementById("newLocalBtn");
const onlineCard = document.getElementById("onlineCard");
const onlineStart = document.getElementById("onlineStart");
const onlineActive = document.getElementById("onlineActive");
const createBtn = document.getElementById("createBtn");
const codeInput = document.getElementById("codeInput");
const joinBtn = document.getElementById("joinBtn");
const onlineError = document.getElementById("onlineError");
const codeDisplay = document.getElementById("codeDisplay");
const copyBtn = document.getElementById("copyBtn");
const leaveBtn = document.getElementById("leaveBtn");
const onlineInfo = document.getElementById("onlineInfo");
const statusBar = document.getElementById("statusBar");
const boardEl = document.getElementById("board");

let mode = "bot";
let board = Array(9).fill("");
let turn = "X";
let finished = false;
let winLine = [];
let session = loadSession();
let onlineState = null;
let pollTimer = null;

function loadSession() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
  } catch {
    return null;
  }
}

function saveSession(s) {
  session = s;
  try {
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else localStorage.removeItem(SESSION_KEY);
  } catch {}
}

function checkWinner(b) {
  for (const line of WIN_LINES) {
    const [a, c, d] = line;
    if (b[a] && b[a] === b[c] && b[c] === b[d]) return { winner: b[a], line };
  }
  if (b.every(Boolean)) return { winner: "draw", line: [] };
  return null;
}

function minimax(b, isMax) {
  const res = checkWinner(b);
  if (res) {
    if (res.winner === "O") return 10;
    if (res.winner === "X") return -10;
    return 0;
  }
  let best = isMax ? -Infinity : Infinity;
  for (let i = 0; i < 9; i++) {
    if (b[i]) continue;
    b[i] = isMax ? "O" : "X";
    const score = minimax(b, !isMax);
    b[i] = "";
    best = isMax ? Math.max(best, score) : Math.min(best, score);
  }
  return best;
}

function botMove() {
  if (finished || mode !== "bot" || turn !== "O") return;
  const empty = board.map((v, i) => (v ? -1 : i)).filter(i => i !== -1);
  if (empty.length === 0) return;

  let pick;
  const lvl = levelSelect.value;
  if (lvl === "easy" || (lvl === "medium" && Math.random() < 0.45)) {
    pick = empty[Math.floor(Math.random() * empty.length)];
  } else {
    let bestScore = -Infinity;
    for (const i of empty) {
      board[i] = "O";
      const s = minimax(board, false);
      board[i] = "";
      if (s > bestScore) {
        bestScore = s;
        pick = i;
      }
    }
  }
  playLocal(pick);
}

function playLocal(i) {
  if (finished || board[i]) return;
  board[i] = turn;
  const res = checkWinner(board);
  if (res) {
    finished = true;
    winLine = res.line;
    if (res.winner === "draw") statusBar.textContent = "Unentschieden!";
    else if (mode === "bot") statusBar.textContent = res.winner === "X" ? "Du gewinnst!" : "Computer gewinnt!";
    else statusBar.textContent = `${res.winner} gewinnt!`;
  } else {
    turn = turn === "X" ? "O" : "X";
    if (mode === "bot") statusBar.textContent = turn === "X" ? "Du (X) bist am Zug" : "Computer (O) denkt…";
    else statusBar.textContent = `${turn} ist am Zug`;
  }
  renderBoard();
  if (mode === "bot" && turn === "O" && !finished) {
    setTimeout(botMove, 260);
  }
}

async function api(payload) {
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: ANON,
      Authorization: `Bearer ${ANON}`
    },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Verbindungsfehler");
  return data;
}

function applyOnlineState(st) {
  onlineState = st;
  board = st.board.split("").map(c => (c === "-" ? "" : c));
  turn = st.turn;
  const res = checkWinner(board);
  winLine = res ? res.line : [];
  finished = st.status === "finished";

  onlineStart.hidden = true;
  onlineActive.hidden = false;
  codeDisplay.textContent = st.code;

  if (st.status === "waiting") {
    statusBar.textContent = "Warte auf Mitspieler…";
    onlineInfo.textContent = `Du spielst ${st.seat}. Teile den Code mit deinem Mitspieler.`;
  } else if (st.status === "active") {
    statusBar.textContent = st.turn === st.seat ? `Du (${st.seat}) bist am Zug` : `Gegner (${st.seat === "X" ? "O" : "X"}) ist am Zug`;
    onlineInfo.textContent = st.opponentPresent ? "Gegner ist online." : "Gegner ist gerade nicht aktiv.";
  } else {
    if (st.result === "draw") statusBar.textContent = "Unentschieden!";
    else statusBar.textContent = st.result === st.seat ? "Du gewinnst!" : "Gegner gewinnt!";
    onlineInfo.textContent = "Partie beendet.";
    clearInterval(pollTimer);
  }
  renderBoard();
}

function startPolling() {
  clearInterval(pollTimer);
  pollTimer = setInterval(async () => {
    if (!session || mode !== "online") return;
    try {
      const data = await api({ action: "state", code: session.code, token: session.token });
      applyOnlineState(data.state);
    } catch {}
  }, 1500);
}

function resetLocal() {
  board = Array(9).fill("");
  turn = "X";
  finished = false;
  winLine = [];
  statusBar.textContent = mode === "bot" ? "Du (X) bist am Zug" : "X ist am Zug";
  renderBoard();
}

function setMode(next) {
  mode = next;
  clearInterval(pollTimer);
  modeBotBtn.classList.toggle("active", mode === "bot");
  modePvpBtn.classList.toggle("active", mode === "pvp");
  modeOnlineBtn.classList.toggle("active", mode === "online");
  botBar.hidden = mode === "online";
  levelSelect.hidden = mode !== "bot";
  document.querySelector('label[for="levelSelect"]').hidden = mode !== "bot";
  onlineCard.hidden = mode !== "online";

  if (mode === "online") {
    if (session) {
      api({ action: "state", code: session.code, token: session.token })
        .then(d => {
          applyOnlineState(d.state);
          if (d.state.status !== "finished") startPolling();
        })
        .catch(() => {
          saveSession(null);
          onlineStart.hidden = false;
          onlineActive.hidden = true;
          statusBar.textContent = "Spiel erstellen oder Code eingeben.";
        });
    } else {
      onlineStart.hidden = false;
      onlineActive.hidden = true;
      board = Array(9).fill("");
      winLine = [];
      finished = true;
      statusBar.textContent = "Spiel erstellen oder Code eingeben.";
      renderBoard();
    }
  } else {
    resetLocal();
  }
}

function renderBoard() {
  boardEl.innerHTML = "";
  for (let i = 0; i < 9; i++) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ttt-cell";
    if (board[i] === "X") btn.classList.add("x");
    if (board[i] === "O") btn.classList.add("o");
    if (winLine.includes(i)) btn.classList.add("win");
    btn.textContent = board[i];
    btn.addEventListener("click", async () => {
      if (mode === "online") {
        if (!onlineState || onlineState.status !== "active" || onlineState.turn !== onlineState.seat || board[i]) return;
        try {
          const data = await api({ action: "move", code: session.code, token: session.token, index: i });
          applyOnlineState(data.state);
        } catch (err) {
          onlineInfo.textContent = err.message;
        }
      } else {
        if (mode === "bot" && turn === "O") return;
        playLocal(i);
      }
    });
    boardEl.appendChild(btn);
  }
}

modeBotBtn.addEventListener("click", () => setMode("bot"));
modePvpBtn.addEventListener("click", () => setMode("pvp"));
modeOnlineBtn.addEventListener("click", () => setMode("online"));
newLocalBtn.addEventListener("click", resetLocal);
levelSelect.addEventListener("change", resetLocal);

createBtn.addEventListener("click", async () => {
  onlineError.hidden = true;
  try {
    const data = await api({ action: "create" });
    saveSession({ code: data.state.code, token: data.token, seat: data.state.seat });
    applyOnlineState(data.state);
    startPolling();
  } catch (err) {
    onlineError.textContent = err.message;
    onlineError.hidden = false;
  }
});

joinBtn.addEventListener("click", async () => {
  onlineError.hidden = true;
  const code = codeInput.value.trim().toUpperCase();
  try {
    const data = await api({ action: "join", code });
    saveSession({ code: data.state.code, token: data.token, seat: data.state.seat });
    applyOnlineState(data.state);
    startPolling();
  } catch (err) {
    onlineError.textContent = err.message;
    onlineError.hidden = false;
  }
});

// Öffentliche Lobby: per „Gegner suchen" automatisch mit jemandem
// zusammenfinden, der dasselbe klickt.
const searchBtn = document.getElementById("searchBtn");
const searchStatus = document.getElementById("searchStatus");
let lobbyHandle = null;

searchBtn.addEventListener("click", () => {
  if (lobbyHandle) {
    lobbyHandle.cancel();
    lobbyHandle = null;
    searchBtn.textContent = "Gegner suchen";
    searchStatus.hidden = true;
    return;
  }
  onlineError.hidden = true;
  if (!window.FkgLobby) {
    onlineError.textContent = "Die Suche ist gerade nicht verfügbar.";
    onlineError.hidden = false;
    return;
  }
  searchBtn.textContent = "Suche abbrechen";
  searchStatus.hidden = false;
  searchStatus.textContent = "Suche nach einem Gegner …";
  lobbyHandle = window.FkgLobby.search("tictactoe", {
    onUpdate: update => {
      if (update.phase === "searching") return;
      if (update.phase === "cancelled") {
        searchBtn.textContent = "Gegner suchen";
        searchStatus.hidden = true;
        return;
      }
      lobbyHandle = null;
      searchBtn.textContent = "Gegner suchen";
      if (update.phase === "error") {
        searchStatus.hidden = true;
        onlineError.textContent = update.message || "Suche fehlgeschlagen.";
        onlineError.hidden = false;
        return;
      }
      // Match gefunden: Spiel übernehmen – der Lobby-Token ist der Spiel-Token.
      searchStatus.textContent = "Gegner gefunden!";
      saveSession({ code: update.code, token: update.token, seat: update.seat });
      api({ action: "state", code: update.code, token: update.token })
        .then(d => {
          searchStatus.hidden = true;
          applyOnlineState(d.state);
          if (d.state.status !== "finished") startPolling();
        })
        .catch(err => {
          searchStatus.hidden = true;
          onlineError.textContent = err.message || "Spiel konnte nicht geladen werden.";
          onlineError.hidden = false;
        });
    }
  });
});

copyBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(codeDisplay.textContent);
    copyBtn.textContent = "Kopiert!";
    setTimeout(() => (copyBtn.textContent = "Kopieren"), 1500);
  } catch {}
});

leaveBtn.addEventListener("click", async () => {
  clearInterval(pollTimer);
  if (session) {
    api({ action: "leave", code: session.code, token: session.token }).catch(() => {});
  }
  saveSession(null);
  onlineState = null;
  setMode("online");
});

setMode(session ? "online" : "bot");
