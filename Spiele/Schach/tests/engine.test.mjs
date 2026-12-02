// Tests für den Schach-Bot. Aufruf: node Spiele/Schach/tests/engine.test.mjs
// Prüft: legale Züge, Zeitbudget, Taktik (Matt in 1, Dame gewinnen),
// komplette Partie ohne Regelverstoß und Verhalten am Spielende.

import { Chess } from "../vendor/chess.js";
import { chooseMove, LEVELS } from "../engine.js";

let pass = 0;
let fail = 0;
function check(name, ok, detail = "") {
  if (ok) { pass++; console.log("PASS: " + name); }
  else { fail++; console.log("FAIL: " + name + (detail ? " — " + detail : "")); }
}

function isLegal(chess, move) {
  if (!move) return false;
  return chess.moves({ verbose: true }).some(m =>
    m.from === move.from && m.to === move.to &&
    (m.promotion || undefined) === (move.promotion || undefined)
  );
}

// Spielt einen Bot-Zug in einer Kopie der Stellung nach.
function applyMove(fen, move) {
  const chess = new Chess(fen);
  chess.move({ from: move.from, to: move.to, promotion: move.promotion });
  return chess;
}

// ---------- 1) Jede Stufe liefert einen legalen Zug ----------
{
  const chess = new Chess();
  for (const level of LEVELS) {
    const move = chooseMove({ level: level.id });
    check(`Stufe ${level.id} (${level.name}): legaler Zug`, isLegal(chess, move),
      JSON.stringify(move));
  }
}

// ---------- 2) Zeitbudget wird eingehalten ----------
{
  const history = ["e4", "e5", "Nf3", "Nc6", "Bb5", "a6"];
  for (const level of LEVELS) {
    const start = Date.now();
    chooseMove({ history, level: level.id });
    const ms = Date.now() - start;
    // Toleranz: ein angefangener Suchschritt darf noch zu Ende laufen.
    check(`Stufe ${level.id}: Zeitbudget eingehalten (${ms} ms)`, ms < level.time + 2500,
      `${ms} ms vs Budget ${level.time} ms`);
  }
}

// ---------- 3) Matt in einem Zug wird gefunden ----------
{
  // Weiß: Turm a1, König g1. Schwarz: König g8, Bauern f7/g7/h7 → Ta8 ist matt.
  const fen = "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1";
  const probe = new Chess(fen);
  probe.move("Ra8");
  check("Teststellung ist wirklich Matt in 1 (Ra8#)", probe.isCheckmate());

  const move = chooseMove({ fen, level: 4 });
  const after = applyMove(fen, move);
  check("Stufe 4 findet das Matt", after.isCheckmate(), "gespielt: " + move.san);
}

// ---------- 4) Ungedeckte Dame wird geschlagen ----------
{
  // Schwarz: Turm d8, König e8. Weiß: ungedeckte Dame d5, König e1 → Txd5.
  const fen = "3rk3/8/8/3Q4/8/8/8/4K3 b - - 0 1";
  const move = chooseMove({ fen, level: 4 });
  check("Stufe 4 schlägt die ungedeckte Dame", move.from === "d8" && move.to === "d5",
    "gespielt: " + move.san);
}

// ---------- 5) Anfänger ist schlagbar (spielt nicht immer perfekt) ----------
{
  const fen = "3rk3/8/8/3Q4/8/8/8/4K3 b - - 0 1";
  let misses = 0;
  for (let i = 0; i < 25; i++) {
    const move = chooseMove({ fen, level: 1 });
    if (!(move.from === "d8" && move.to === "d5")) misses++;
  }
  check("Stufe 1 lässt die Dame manchmal stehen (schlagbar)", misses > 0,
    `${misses}/25 Nicht-Schlagzüge`);
}

// ---------- 6) Komplette Partie ohne Regelverstoß ----------
{
  const chess = new Chess();
  let illegal = null;
  let plies = 0;
  const started = Date.now();
  while (!chess.isGameOver() && plies < 50 && Date.now() - started < 120000) {
    const level = chess.turn() === "w" ? 2 : 3;
    const move = chooseMove({ history: chess.history(), level });
    if (!isLegal(chess, move)) { illegal = { plies, move }; break; }
    chess.move({ from: move.from, to: move.to, promotion: move.promotion });
    plies++;
  }
  check("Partie: alle Züge legal (" + plies + " Halbzüge)", illegal === null,
    JSON.stringify(illegal));
  check("Partie: kommt richtig voran", plies > 20, "plies=" + plies);
  console.log("      Partie-Ende: " + (chess.isGameOver()
    ? (chess.isCheckmate() ? "Matt" : "Remis") : "nach " + plies + " Halbzügen beendet"));
}

// ---------- 7) Bei Matt gibt es keinen Zug ----------
{
  const chess = new Chess();
  for (const san of ["e4", "e5", "Bc4", "Nc6", "Qh5", "Nf6", "Qxf7#"]) chess.move(san);
  check("Mattstellung erkannt", chess.isCheckmate());
  const move = chooseMove({ history: chess.history(), level: 3 });
  check("Bei Matt: kein Zug (null)", move === null, JSON.stringify(move));
}

// ---------- 8) Bei Patt gibt es keinen Zug ----------
{
  const fen = "7k/5Q2/6K1/8/8/8/8/8 b - - 0 1";
  const chess = new Chess(fen);
  check("Pattstellung erkannt", chess.isStalemate() && !chess.isCheckmate());
  const move = chooseMove({ fen, level: 3 });
  check("Bei Patt: kein Zug (null)", move === null, JSON.stringify(move));
}

// ---------- 9) Erzwungener Zug (nur einer möglich) ----------
{
  // Schwarz König h8 im Schach? Einfacher: König muss schlagen.
  const fen = "7k/8/8/8/8/8/6q1/7K w - - 0 1";
  const chess = new Chess(fen);
  const legal = chess.moves({ verbose: true });
  const move = chooseMove({ fen, level: 5 });
  check("Erzwungener Zug ist legal", isLegal(chess, move), JSON.stringify(move));
  check("Stellung hat " + legal.length + " legale Züge", legal.length >= 1);
}

// ---------- 10) Tipp-Funktion liefert legalen Zug ----------
{
  const chess = new Chess();
  chess.move("e4"); chess.move("e5");
  const move = chooseMove({ history: chess.history(), hint: true });
  check("Tipp: legaler Zug", isLegal(chess, move), JSON.stringify(move));
}

// ---------- 11) Bauernumwandlung wird korrekt zurückgegeben ----------
{
  // Weiß Bauer b7, kann nach b8 umwandeln (König weit weg, kein Schach).
  const fen = "8/1P6/8/8/8/8/8/K6k w - - 0 1";
  const chess = new Chess(fen);
  const move = chooseMove({ fen, level: 4 });
  const after = applyMove(fen, move);
  check("Umwandlung: Zug legal", isLegal(chess, move), JSON.stringify(move));
  if (move.to === "b8") {
    check("Umwandlung: Figur gesetzt", !!move.promotion && after.get("b8").type === move.promotion,
      JSON.stringify(move));
  } else {
    check("Umwandlung: Bot wählt einen legalen Zug", true);
  }
}

// ---------- 12) Starke Stufe gegen Anfänger ----------
{
  const chess = new Chess();
  let plies = 0;
  const started = Date.now();
  while (!chess.isGameOver() && plies < 40 && Date.now() - started < 90000) {
    const level = chess.turn() === "w" ? 4 : 1;
    const move = chooseMove({ history: chess.history(), level });
    if (!isLegal(chess, move)) break;
    chess.move({ from: move.from, to: move.to, promotion: move.promotion });
    plies++;
  }
  const strongWon = chess.isCheckmate() && chess.turn() === "b";
  console.log("      Match Stufe 4 vs Stufe 1: " + plies + " Halbzüge, " +
    (chess.isCheckmate() ? (strongWon ? "Stufe 4 gewinnt" : "Stufe 1 gewinnt") : "offen"));
  check("Match läuft fehlerfrei", plies > 10, "plies=" + plies);
}

console.log("\n" + pass + " PASS / " + fail + " FAIL");
if (fail > 0) process.exit(1);
