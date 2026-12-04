// Postgame-Analyse: bewertet jeden Halbzug der Partie mit der eigenen Engine
// und teilt Züge in Brillant, Gut, Standard, Ungenauigkeit, Fehler und Schwachsinn ein.

import { Chess } from "./vendor/chess.js";
import { chooseMove } from "./engine.js";

export const CATEGORIES = [
  { id: "brilliant", symbol: "!!", label: "Brillant", color: "#22d3ee" },
  { id: "good",      symbol: "!",  label: "Gut",      color: "#34d399" },
  { id: "standard",  symbol: "·",  label: "Standard", color: "#94a3b8" },
  { id: "inaccuracy",symbol: "?!", label: "Okay",     color: "#fbbf24" },
  { id: "mistake",   symbol: "?",  label: "Fehler",   color: "#fb923c" },
  { id: "blunder",   symbol: "??", label: "Schwachsinn", color: "#f87171" }
];

export function formatEval(cpFromWhite) {
  if (Math.abs(cpFromWhite) >= 9000) {
    return cpFromWhite > 0 ? "+M" : "-M";
  }
  const pawns = (cpFromWhite / 100).toFixed(1);
  return cpFromWhite > 0 ? `+${pawns}` : pawns;
}

function classify(lossCp, bestSan, playedSan, isCheck) {
  if (playedSan === bestSan && lossCp <= 10 && isCheck) {
    return CATEGORIES[0]; // Brillant
  }
  if (lossCp <= 25) return CATEGORIES[1];  // Gut
  if (lossCp <= 70) return CATEGORIES[2];  // Standard
  if (lossCp <= 150) return CATEGORIES[3]; // Okay / Ungenauigkeit
  if (lossCp <= 300) return CATEGORIES[4]; // Fehler
  return CATEGORIES[5];                    // Schwachsinn
}

/**
 * Analysiert eine gespielte Zugfolge (SAN-Array) asynchron,
 * damit der Browser zwischen den Zügen atmen kann.
 */
export async function analyzeGame(moves, onProgress) {
  const chess = new Chess();
  const entries = [];
  const summary = {
    w: { brilliant: 0, good: 0, standard: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
    b: { brilliant: 0, good: 0, standard: 0, inaccuracy: 0, mistake: 0, blunder: 0 }
  };

  for (let i = 0; i < moves.length; i++) {
    const san = moves[i];
    const side = chess.turn(); // "w" | "b"
    const beforeHistory = chess.history();

    // Beste Antwort aus Sicht des Ziehenden berechnen (Tiefe 1 für schnelle Analyse)
    const best = chooseMove({ history: beforeHistory, level: 1, hint: true });
    const bestScoreWhite = side === "w" ? best.score : -best.score;

    const played = chess.move(san);
    if (!played) break;

    let afterScoreWhite;
    if (chess.isCheckmate()) {
      afterScoreWhite = side === "w" ? 9999 : -9999;
    } else if (chess.isDraw()) {
      afterScoreWhite = 0;
    } else {
      const reply = chooseMove({ history: chess.history(), level: 1, hint: true });
      const oppSide = chess.turn();
      afterScoreWhite = oppSide === "w" ? reply.score : -reply.score;
    }

    const lossCp = side === "w"
      ? Math.max(0, bestScoreWhite - afterScoreWhite)
      : Math.max(0, afterScoreWhite - bestScoreWhite);

    const cat = classify(lossCp, best.san, played.san, chess.inCheck());
    summary[side][cat.id]++;

    entries.push({
      ply: i + 1,
      side,
      san: played.san,
      bestSan: best.san,
      evalWhite: afterScoreWhite,
      evalText: formatEval(afterScoreWhite),
      category: cat,
      fen: chess.fen()
    });

    if (onProgress) onProgress(i + 1, moves.length);
    await new Promise(r => setTimeout(r, 0));
  }

  return { entries, summary };
}
