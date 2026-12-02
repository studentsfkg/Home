// Schach-Bot für FKG Students.
// Rechnet mit Minimax + Alpha-Beta-Suche und iterativer Vertiefung.
// Die Regeln kommen aus chess.js (BSD-Lizenz, siehe vendor/chess.js.LICENSE).
// Läuft im Web-Worker, damit die Oberfläche beim Denken nicht einfriert.
// Es gibt immer ein Zeitbudget: der Bot gibt zurück, was er bis dahin gefunden hat.

import { Chess } from "./vendor/chess.js";

// Schwierigkeitsstufen.
// depth   = wie viele Halbzüge er vorausschaut
// random  = Chance, dass er absichtlich irgendeinen Zug spielt (macht ihn schwächer)
// noise   = Zufall in der Bewertung (macht ihn ungenauer)
// time    = maximales Nachdenken in Millisekunden
// quiesce = Schlagzüge am Ende weiterverfolgen (verhindert grobe Materialfehler)
export const LEVELS = [
  { id: 1, name: "Anfänger",       hint: "Macht oft Fehler – gut zum Lernen.",        depth: 1, random: 0.40, noise: 60, time: 700,  quiesce: false, pst: false },
  { id: 2, name: "Leicht",         hint: "Sieht einfache Schlagzüge.",                depth: 2, random: 0.18, noise: 30, time: 1000, quiesce: false, pst: true },
  { id: 3, name: "Mittel",         hint: "Spielt solide und stellt Figuren ein.",     depth: 3, random: 0.04, noise: 10, time: 1600, quiesce: true,  pst: true },
  { id: 4, name: "Schwer",         hint: "Rechnet mehrere Züge voraus.",              depth: 4, random: 0,    noise: 0,  time: 2600, quiesce: true,  pst: true },
  { id: 5, name: "Fortgeschritten", hint: "Sucht so tief wie die Zeit es erlaubt.",   depth: 6, random: 0,    noise: 0,  time: 4200, quiesce: true,  pst: true }
];

const VALUE = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const MATE = 100000;
const INF = 1000000;
const TIMEOUT = { timeout: true };

// Stellungstabellen: gute Felder für jede Figurenart.
// Reihenfolge wie chess.js board(): erste Zeile ist Rang 8 (a8 … h8).
// Werte aus Sicht von Weiß; für Schwarz wird gespiegelt.
const PST = {
  p: [
     0,  0,  0,  0,  0,  0,  0,  0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
     5,  5, 10, 25, 25, 10,  5,  5,
     0,  0,  0, 20, 20,  0,  0,  0,
     5, -5,-10,  0,  0,-10, -5,  5,
     5, 10, 10,-20,-20, 10, 10,  5,
     0,  0,  0,  0,  0,  0,  0,  0
  ],
  n: [
    -50,-40,-30,-30,-30,-30,-40,-50,
    -40,-20,  0,  0,  0,  0,-20,-40,
    -30,  0, 10, 15, 15, 10,  0,-30,
    -30,  5, 15, 20, 20, 15,  5,-30,
    -30,  0, 15, 20, 20, 15,  0,-30,
    -30,  5, 10, 15, 15, 10,  5,-30,
    -40,-20,  0,  5,  5,  0,-20,-40,
    -50,-40,-30,-30,-30,-30,-40,-50
  ],
  b: [
    -20,-10,-10,-10,-10,-10,-10,-20,
    -10,  0,  0,  0,  0,  0,  0,-10,
    -10,  0,  5, 10, 10,  5,  0,-10,
    -10,  5,  5, 10, 10,  5,  5,-10,
    -10,  0, 10, 10, 10, 10,  0,-10,
    -10, 10, 10, 10, 10, 10, 10,-10,
    -10,  5,  0,  0,  0,  0,  5,-10,
    -20,-10,-10,-10,-10,-10,-10,-20
  ],
  r: [
     0,  0,  0,  0,  0,  0,  0,  0,
     5, 10, 10, 10, 10, 10, 10,  5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
     0,  0,  0,  5,  5,  0,  0,  0
  ],
  q: [
    -20,-10,-10, -5, -5,-10,-10,-20,
    -10,  0,  0,  0,  0,  0,  0,-10,
    -10,  0,  5,  5,  5,  5,  0,-10,
     -5,  0,  5,  5,  5,  5,  0, -5,
      0,  0,  5,  5,  5,  5,  0, -5,
    -10,  5,  5,  5,  5,  5,  0,-10,
    -10,  0,  5,  0,  0,  0,  0,-10,
    -20,-10,-10, -5, -5,-10,-10,-20
  ],
  k: [
    -30,-40,-40,-50,-50,-40,-40,-30,
    -30,-40,-40,-50,-50,-40,-40,-30,
    -30,-40,-40,-50,-50,-40,-40,-30,
    -30,-40,-40,-50,-50,-40,-40,-30,
    -20,-30,-30,-40,-40,-30,-30,-20,
    -10,-20,-20,-20,-20,-20,-20,-10,
     20, 20,  0,  0,  0,  0, 20, 20,
     20, 30, 10,  0,  0, 10, 30, 20
  ],
  // Im Endspiel soll der König aktiv in die Mitte gehen.
  kEnd: [
    -50,-40,-30,-20,-20,-30,-40,-50,
    -30,-20,-10,  0,  0,-10,-20,-30,
    -30,-10, 20, 30, 30, 20,-10,-30,
    -30,-10, 30, 40, 40, 30,-10,-30,
    -30,-10, 30, 40, 40, 30,-10,-30,
    -30,-10, 20, 30, 30, 20,-10,-30,
    -30,-30,  0,  0,  0,  0,-30,-30,
    -50,-30,-30,-30,-30,-30,-30,-50
  ]
};

// Bewertung aus Sicht von Weiß (positive Zahl = Weiß steht besser).
function evaluateWhite(chess, usePst) {
  const board = chess.board();
  let score = 0;
  let material = 0;

  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const piece = board[r][f];
      if (!piece) continue;
      if (piece.type !== "k") material += VALUE[piece.type];
    }
  }
  const endgame = material <= 1300;

  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const piece = board[r][f];
      if (!piece) continue;
      let value = VALUE[piece.type];
      if (usePst) {
        const table = piece.type === "k" && endgame ? PST.kEnd : PST[piece.type];
        // Weiß liest die Tabelle von oben, Schwarz gespiegelt.
        const index = piece.color === "w" ? r * 8 + f : (7 - r) * 8 + f;
        value += table[index];
      }
      score += piece.color === "w" ? value : -value;
    }
  }
  return score;
}

// Bewertung aus Sicht der Seite, die gerade am Zug ist (für Negamax).
function evaluate(chess, usePst) {
  const score = evaluateWhite(chess, usePst);
  return chess.turn() === "w" ? score : -score;
}

// Züge sortieren: Schlagzüge und Umwandlungen zuerst.
// Das macht die Alpha-Beta-Suche deutlich schneller.
function orderMoves(moves, preferred) {
  for (const move of moves) {
    let score = 0;
    if (move.captured) score += 10 * VALUE[move.captured] - VALUE[move.piece];
    if (move.promotion) score += VALUE[move.promotion];
    if (preferred && move.from === preferred.from && move.to === preferred.to &&
        (move.promotion || "") === (preferred.promotion || "")) {
      score += 100000;
    }
    move._order = score;
  }
  moves.sort((a, b) => b._order - a._order);
  return moves;
}

function checkTime(deadline) {
  if (Date.now() > deadline) throw TIMEOUT;
}

// Nur Schlagzüge weiterverfolgen, damit der Bot nicht mitten in einer
// Schlagserie aufhört zu rechnen und Material verschenkt.
function quiesce(chess, alpha, beta, cfg, deadline, ply, left) {
  checkTime(deadline);
  const stand = evaluate(chess, cfg.pst);
  if (stand >= beta) return beta;
  if (stand > alpha) alpha = stand;
  if (left <= 0) return alpha;

  const captures = chess.moves({ verbose: true })
    .filter(move => move.captured || move.promotion);
  orderMoves(captures);

  for (const move of captures) {
    chess.move(move);
    const score = -quiesce(chess, -beta, -alpha, cfg, deadline, ply + 1, left - 1);
    chess.undo();
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

function negamax(chess, depth, alpha, beta, cfg, deadline, ply, counter) {
  checkTime(deadline);
  counter.nodes++;

  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) {
    // Kein Zug möglich: Matt oder Patt.
    return chess.isCheck() ? -MATE + ply : 0;
  }
  if (chess.isInsufficientMaterial()) return 0;

  if (depth <= 0) {
    return cfg.quiesce
      ? quiesce(chess, alpha, beta, cfg, deadline, ply, 4)
      : evaluate(chess, cfg.pst);
  }

  orderMoves(moves);
  let best = -INF;

  for (const move of moves) {
    chess.move(move);
    const score = -negamax(chess, depth - 1, -beta, -alpha, cfg, deadline, ply + 1, counter);
    chess.undo();
    if (score > best) best = score;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break; // Alpha-Beta: Rest kann das Ergebnis nicht verbessern
  }
  return best;
}

// Sucht den besten Zug für die Seite, die am Zug ist.
function searchRoot(chess, depth, cfg, deadline, preferred, counter) {
  const moves = orderMoves(chess.moves({ verbose: true }), preferred);
  let alpha = -INF;
  const beta = INF;
  let bestMove = moves[0];
  const scored = [];

  for (const move of moves) {
    chess.move(move);
    const score = -negamax(chess, depth - 1, -beta, -alpha, cfg, deadline, 1, counter);
    chess.undo();
    scored.push({ move, score });
    if (score > alpha) {
      alpha = score;
      bestMove = move;
    }
  }
  return { move: bestMove, score: alpha, scored };
}

function toResult(move, extra) {
  if (!move) return null;
  return {
    from: move.from,
    to: move.to,
    promotion: move.promotion || undefined,
    san: move.san,
    ...extra
  };
}

/**
 * Findet einen Zug für den Bot.
 * @param {string[]} history  Alle bisherigen Züge (SAN) – erhält Zugwiederholung.
 * @param {string}   fen      Alternative Startstellung (nur wenn history leer ist).
 * @param {number}   level    Schwierigkeitsstufe 1–5.
 * @param {boolean}  hint     true = Zug für den Spieler suchen (Tipp), immer solide.
 */
export function chooseMove({ history = [], fen = null, level = 3, hint = false } = {}) {
  const cfg = hint
    ? { ...LEVELS[2], random: 0, noise: 0, time: 1500 }
    : (LEVELS.find(item => item.id === Number(level)) ?? LEVELS[2]);

  let chess;
  if (history.length > 0) {
    // Zugliste nachspielen: so kennt der Bot auch Zugwiederholungen.
    chess = new Chess();
    for (const san of history) {
      // Unbekannte Züge dürfen den Bot nicht abstürzen lassen.
      try { chess.move(san); } catch { break; }
    }
  } else {
    chess = fen ? new Chess(fen) : new Chess();
  }

  const legal = chess.moves({ verbose: true });
  if (legal.length === 0) return null;
  if (legal.length === 1) return toResult(legal[0], { depth: 0, nodes: 0, forced: true });

  // Auf leichten Stufen spielt er manchmal irgendwas – das macht ihn schlagbar.
  if (!hint && cfg.random > 0 && Math.random() < cfg.random) {
    const pick = legal[Math.floor(Math.random() * legal.length)];
    return toResult(pick, { depth: 0, nodes: 0, blunder: true });
  }

  const deadline = Date.now() + cfg.time;
  const counter = { nodes: 0 };
  let best = null;
  let bestScore = 0;
  let reached = 0;
  let lastScored = null;

  for (let depth = 1; depth <= cfg.depth; depth++) {
    try {
      const result = searchRoot(chess, depth, cfg, deadline, best, counter);
      best = result.move;
      bestScore = result.score;
      lastScored = result.scored;
      reached = depth;
    } catch (error) {
      if (error === TIMEOUT) break;
      throw error;
    }
    if (Date.now() > deadline) break;
    // Matt gefunden – tiefer suchen bringt nichts mehr.
    if (Math.abs(bestScore) > MATE - 100) break;
  }

  // Sicherheitsnetz: falls die Zeit sofort abgelaufen ist.
  if (!best) best = orderMoves(legal)[0];

  // Auf leichten Stufen nicht immer den allerbesten Zug nehmen,
  // sondern einen aus den besseren – wirkt menschlicher.
  if (!hint && cfg.noise > 0 && lastScored && lastScored.length > 1) {
    const jittered = lastScored.map(item => ({
      ...item,
      score: item.score + (Math.random() * 2 - 1) * cfg.noise
    }));
    jittered.sort((a, b) => b.score - a.score);
    // Nie einen Zug nehmen, der eine ganze Figur oder mehr schlechter ist.
    const top = jittered[0];
    const original = lastScored.find(item => item.move === top.move);
    const bestOriginal = Math.max(...lastScored.map(item => item.score));
    if (original && bestOriginal - original.score <= 90) best = top.move;
  }

  return toResult(best, {
    depth: reached,
    nodes: counter.nodes,
    score: bestScore,
    level: cfg.id,
    levelName: cfg.name
  });
}
