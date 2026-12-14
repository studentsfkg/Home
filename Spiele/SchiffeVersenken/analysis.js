// Postgame-Analyse für Schiffe versenken – nach dem Partie-Ende.
// Gleiches Konzept wie beim Schach: Jeder Schuss wird anhand der damals
// bestmöglichen Wahl bewertet (Wahrscheinlichkeitskarte), plus Statistik.

import { probabilityMap } from "./engine.js";
import { coordLabel, openHits } from "./rules.js";

export const CATEGORIES = [
  { id: "brilliant", symbol: "!!", name: "Brillant", color: "#22c1a5" },
  { id: "good", symbol: "!", name: "Gut", color: "#5a9cf8" },
  { id: "standard", symbol: "", name: "Standard", color: "#c6cbd4" },
  { id: "inaccuracy", symbol: "?!", name: "Ungenauigkeit", color: "#f2c33d" },
  { id: "mistake", symbol: "?", name: "Fehler", color: "#f79c2c" },
  { id: "blunder", symbol: "??", name: "Schwachsinn", color: "#e24b4a" },
];

/**
 * Ordnet einen Schuss einer Kategorie zu.
 * Bewertet wird nicht das Ergebnis allein, sondern OB die Zelle damals
 * klug gewählt war (Trefferquote steuert Glück ja schon ab).
 */
export function classifyShot(shotsBefore, x, y, result) {
  const map = probabilityMap(shotsBefore, false);
  const score = map.get(`${x},${y}`) ?? 0;
  let max = 0;
  for (const value of map.values()) max = Math.max(max, value);
  const ratio = max > 0 ? score / max : 1;

  if (result === "sunk") {
    // Ein versenktes Schiff ist fast immer brillant – außer pure Zufalls-
    // glück auf einer unwahrscheinlichen Zelle.
    return ratio >= 0.25 ? "brilliant" : "good";
  }
  if (result === "hit") {
    if (ratio >= 0.9) return "good";
    return "standard";
  }
  // Fehlschuss: klug war die Wahl nur, wenn sie zur besten gehörte.
  if (ratio >= 0.9) return "standard";
  if (ratio >= 0.4) return "inaccuracy";
  if (ratio >= 0.15) return "mistake";
  return "blunder";
}

/**
 * Analysiert die Schüsse eines Spielers (in Zug-Reihenfolge).
 * @param {Array<{x,y,result,len?}>} shots - NUR die Schüsse dieses Spielers
 */
export function analyzeShots(shots) {
  const moves = [];
  const counts = Object.fromEntries(CATEGORIES.map(c => [c.id, 0]));
  let hits = 0;
  let streak = 0;
  let bestStreak = 0;

  for (let i = 0; i < shots.length; i++) {
    const shot = shots[i];
    const result = shot.result ?? "miss";
    const category = classifyShot(shots.slice(0, i), shot.x, shot.y, result);
    counts[category]++;
    moves.push({
      ply: i + 1,
      x: shot.x,
      y: shot.y,
      label: coordLabel(shot.x, shot.y),
      result,
      category,
    });
    if (result !== "miss") {
      hits++;
      streak++;
      bestStreak = Math.max(bestStreak, streak);
    } else {
      streak = 0;
    }
  }

  return {
    moves,
    counts,
    hits,
    total: shots.length,
    hitRate: shots.length ? hits / shots.length : 0,
    bestStreak,
  };
}

/**
 * Vollständige Partie-Analyse aus beiden Schuss-Listen.
 * @param {Array} shotsA Schüsse von Spieler A
 * @param {Array} shotsB Schüsse von Spieler B
 * @param {"a"|"b"|null} winner
 */
export function analyzeGame(shotsA, shotsB, winner) {
  return {
    a: analyzeShots(shotsA),
    b: analyzeShots(shotsB),
    winner,
  };
}

/** Zusammenfassungstext für die Analyse-Karten. */
export function summaryText(analysis, name) {
  const pct = Math.round(analysis.hitRate * 100);
  const best = CATEGORIES.find(c => countsTop(analysis) === c.id);
  const label = best ? best.name : "Standard";
  return `${name}: ${analysis.hits} Treffer bei ${analysis.total} Schüssen (${pct} %), längste Treffer-Serie ${analysis.bestStreak}, meiste Wertung: ${label}.`;
}

function countsTop(analysis) {
  let top = "standard";
  let topCount = -1;
  for (const [id, count] of Object.entries(analysis.counts)) {
    if (count > topCount && id !== "standard") {
      top = id;
      topCount = count;
    }
  }
  return topCount > 0 ? top : "standard";
}
