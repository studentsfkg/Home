const WORDS = [
  "APFEL", "BAUER", "BLUME", "BRIEF", "BROTE", "CHAOS", "DACHS", "DANKE",
  "DECKE", "DRAHT", "EICHE", "ENGEL", "ERNST", "FARBE", "FEDER", "FEUER",
  "FISCH", "FLUSS", "FREUD", "GABEL", "GEIST", "GLANZ", "GLOCK", "GRUND",
  "HAFEN", "HANDY", "HAUPT", "HERBST", "HERZ", "HONIG", "HUNDE", "INSEL",
  "JACKE", "JUGEND", "KABEL", "KAMPF", "KARTE", "KATZE", "KERZE", "KLANG",
  "KLEID", "KNOPF", "KRAFT", "KREIS", "KRONE", "KUGEL", "KUNST", "LAMPE",
  "LAUNE", "LEBEN", "LEUTE", "LICHT", "LIEBE", "LINIE", "LÖWE", "MACHT",
  "MALER", "MARKT", "MAUER", "MEER", "MILCH", "MITTE", "MONAT", "MORGEN",
  "MOTOR", "MUSIK", "NACHT", "NADEL", "NEBEL", "NORD", "NOTIZ", "OBST",
  "ONKEL", "ORDEN", "PAKET", "PAUSE", "PERLE", "PFERD", "PFUND", "PIANO",
  "PILOT", "PLATZ", "PREIS", "PRINZ", "PUNKT", "QUALM", "RADIO", "REGEN",
  "REISE", "RIESE", "RINDE", "ROLLE", "ROSE", "RUHIG", "RUNDE", "SACHE",
  "SALAT", "SCHAF", "SCHUH", "SEELE", "SEITE", "SILBE", "SONNE", "SORGE",
  "SPIEL", "SPORT", "STADT", "STAHL", "STARK", "STEIN", "STERN", "STILL",
  "STOLZ", "STROM", "STUHL", "STURM", "SUCHE", "SUPPE", "TAFEL", "TASSE",
  "TAUBE", "TEICH", "THEMA", "TIGER", "TISCH", "TRAUM", "TREUE", "TRICK",
  "UFER", "UHREN", "UMWEG", "VATER", "VOGEL", "WAGEN", "WALDE", "WAND",
  "WARTE", "WEBER", "WEITE", "WELLE", "WERTE", "WESTE", "WILDE", "WINDE",
  "WITZE", "WOLKE", "WONNE", "WORTE", "WUNDE", "ZANGE", "ZAUBER", "ZEBRA",
  "ZEILE", "ZIEGE", "ZIRKA", "ZUCKER", "ZUNGE", "ZWECK", "ZWEIG"
].filter(w => /^[A-Z]{5}$/.test(w));

const KB_ROWS = [
  ["Q", "W", "E", "R", "T", "Z", "U", "I", "O", "P"],
  ["A", "S", "D", "F", "G", "H", "J", "K", "L"],
  ["ENTER", "Y", "X", "C", "V", "B", "N", "M", "⌫"]
];

const gridEl = document.getElementById("grid");
const kbEl = document.getElementById("keyboard");
const statusEl = document.getElementById("statusText");
const newBtn = document.getElementById("newBtn");

let target = "";
let guesses = [];
let current = "";
let done = false;
let keyStates = {};

function start() {
  target = WORDS[Math.floor(Math.random() * WORDS.length)];
  guesses = [];
  current = "";
  done = false;
  keyStates = {};
  statusEl.textContent = "Errate das 5-Buchstaben-Wort in 6 Versuchen.";
  render();
}

function evaluate(guess) {
  const res = Array(5).fill("absent");
  const pool = target.split("");
  for (let i = 0; i < 5; i++) {
    if (guess[i] === pool[i]) {
      res[i] = "correct";
      pool[i] = null;
    }
  }
  for (let i = 0; i < 5; i++) {
    if (res[i] === "correct") continue;
    const idx = pool.indexOf(guess[i]);
    if (idx !== -1) {
      res[i] = "present";
      pool[idx] = null;
    }
  }
  return res;
}

function handleKey(k) {
  if (done) return;
  if (k === "⌫" || k === "Backspace") {
    current = current.slice(0, -1);
    render();
    return;
  }
  if (k === "ENTER" || k === "Enter") {
    if (current.length < 5) {
      statusEl.textContent = "Bitte 5 Buchstaben eingeben.";
      return;
    }
    const evalRes = evaluate(current);
    guesses.push({ word: current, res: evalRes });
    for (let i = 0; i < 5; i++) {
      const ch = current[i];
      const st = evalRes[i];
      if (st === "correct" || (st === "present" && keyStates[ch] !== "correct") || !keyStates[ch]) {
        keyStates[ch] = st;
      }
    }
    if (current === target) {
      done = true;
      statusEl.textContent = `Geschafft in ${guesses.length} Versuchen!`;
    } else if (guesses.length >= 6) {
      done = true;
      statusEl.textContent = `Leider vorbei! Das Wort war: ${target}`;
    } else {
      statusEl.textContent = `Versuch ${guesses.length + 1} von 6`;
    }
    current = "";
    render();
    return;
  }
  if (/^[A-Z]$/.test(k) && current.length < 5) {
    current += k;
    render();
  }
}

function render() {
  gridEl.innerHTML = "";
  for (let r = 0; r < 6; r++) {
    const row = document.createElement("div");
    row.className = "wd-row";
    const g = guesses[r];
    for (let c = 0; c < 5; c++) {
      const tile = document.createElement("div");
      tile.className = "wd-tile";
      if (g) {
        tile.textContent = g.word[c];
        tile.classList.add(g.res[c]);
      } else if (r === guesses.length) {
        tile.textContent = current[c] || "";
      }
      row.appendChild(tile);
    }
    gridEl.appendChild(row);
  }

  kbEl.innerHTML = "";
  for (const r of KB_ROWS) {
    const row = document.createElement("div");
    row.className = "kb-row";
    for (const k of r) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "key" + (k.length > 1 ? " wide" : "");
      if (keyStates[k]) btn.classList.add(keyStates[k]);
      btn.textContent = k;
      btn.addEventListener("click", () => handleKey(k));
      row.appendChild(btn);
    }
    kbEl.appendChild(row);
  }
}

window.addEventListener("keydown", e => {
  if (e.key === "Enter" || e.key === "Backspace") {
    handleKey(e.key);
  } else if (/^[a-zA-Z]$/.test(e.key)) {
    handleKey(e.key.toUpperCase());
  }
});

newBtn.addEventListener("click", start);
start();
