// Bot-KI für Schiffe versenken – 5 Schwierigkeitsstufen wie beim Schach.
//
// Die KI kennt NUR die Schuss-Historie (Treffer/Versenkt/Fehlschuss),
// nicht die gegnerische Flotte. Genau wie ein echter Gegner.
// LEVELS definiert Stufen in der gleichen Struktur wie beim Schach-Bot.

import { GRID, FLEET, shipCells, openHits, shotAt } from "./rules.js";

export const LEVELS = [
  { index: 0, name: "Anfänger", hint: "Schießt blind ins Blaue – ideal zum Üben." },
  { index: 1, name: "Leicht", hint: "Sucht weiter, wenn ein Treffer da ist." },
  { index: 2, name: "Mittel", hint: "Jagt Treffer gezielt in eine Richtung ab." },
  { index: 3, name: "Schwer", hint: "Denkt in Wahrscheinlichkeiten wie ein Profi." },
  { index: 4, name: "Fortgeschritten", hint: "Optimale Suche – hier zu gewinnen ist eine echte Leistung." },
];

function allCells() {
  const cells = [];
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) cells.push([x, y]);
  return cells;
}

function pickRandom(candidates) {
  return candidates[Math.floor(Math.random() * candidates.length)];
}

/** Noch nicht versenkte Schifflängen anhand der Historie. */
function remainingLengths(shots) {
  const counts = {};
  for (const len of FLEET) counts[len] = (counts[len] ?? 0) + 1;
  for (const shot of shots) {
    if (shot.result === "sunk" && shot.len) {
      counts[shot.len] = (counts[shot.len] ?? 1) - 1;
    }
  }
  const lengths = [];
  for (const [len, count] of Object.entries(counts)) {
    for (let i = 0; i < count; i++) lengths.push(Number(len));
  }
  return lengths;
}

/** Zellen, die noch nicht beschossen wurden. */
function unshotCells(shots) {
  return allCells().filter(([x, y]) => !shotAt(shots, x, y));
}

/**
 * Wahrscheinlichkeitskarte: Wie viele verbleibende Schiffsplatzierungen
 * laufen über jede unbeschossene Zelle?
 *
 * @param {boolean} preferHits Platzierungen bevorzugen, die offene Treffer
 *   abdecken (Bot-Heuristik). Für die Analyse aus, damit die Karte die
 *   klassische, neutrale Zählung bleibt.
 */
export function probabilityMap(shots, preferHits = true) {
  const map = new Map();
  const open = openHits(shots);
  for (const [x, y] of unshotCells(shots)) map.set(`${x},${y}`, 0);

  // Blockiert: Fehlschüsse und Zellen von bereits versenkten Schiffen.
  const blocked = new Set();
  for (const shot of shots) {
    const key = `${shot.x},${shot.y}`;
    if (shot.result === "miss" || !open.has(key)) blocked.add(key);
  }

  const lengths = remainingLengths(shots);
  for (const len of lengths) {
    for (const horizontal of [true, false]) {
      for (let y = 0; y < GRID; y++) {
        for (let x = 0; x < GRID; x++) {
          const cells = [];
          let ok = true;
          for (let i = 0; i < len; i++) {
            const cx = horizontal ? x + i : x;
            const cy = horizontal ? y : y + i;
            if (cx >= GRID || cy >= GRID || blocked.has(`${cx},${cy}`)) { ok = false; break; }
            cells.push([cx, cy]);
          }
          if (!ok) continue;
          if (preferHits && open.size && !cells.some(([cx, cy]) => open.has(`${cx},${cy}`))) continue;
          for (const [cx, cy] of cells) {
            const key = `${cx},${cy}`;
            if (map.has(key)) map.set(key, map.get(key) + 1);
          }
        }
      }
    }
  }
  return map;
}

/** Nachbarzellen eines offenen Treffers (für Jagd-Modus). */
function huntCandidates(shots) {
  const open = openHits(shots);
  const candidates = new Set();
  for (const key of open) {
    const [x, y] = key.split(",").map(Number);
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (nx >= 0 && nx < GRID && ny >= 0 && ny < GRID && !shotAt(shots, nx, ny)) {
        candidates.add(`${nx},${ny}`);
      }
    }
  }
  return [...candidates].map(key => key.split(",").map(Number));
}

/** Schießt eine Linie weiter, wenn schon zwei Treffer auf einer Reihe liegen. */
function lineCandidates(shots) {
  const open = openHits(shots);
  if (open.size < 2) return [];
  const cells = [...open].map(key => key.split(",").map(Number));
  const out = [];
  for (const horizontal of [true, false]) {
    const fixed = horizontal ? cells[0][1] : cells[0][0];
    const along = cells.filter(([x, y]) => (horizontal ? y : x) === fixed).map(([x, y]) => (horizontal ? x : y));
    if (along.length >= 2) {
      const min = Math.min(...along);
      const max = Math.max(...along);
      for (const a of [min - 1, max + 1]) {
        const x = horizontal ? a : fixed;
        const y = horizontal ? fixed : a;
        if (x >= 0 && x < GRID && y >= 0 && y < GRID && !shotAt(shots, x, y)) out.push([x, y]);
      }
    }
  }
  return out;
}

/**
 * Wählt den nächsten Schuss.
 * @param {Array<{x:number,y:number,result:string,len?:number}>} shots bisherige Schüsse der KI
 * @param {number} level 0..4
 */
export function chooseShot(shots, level) {
  const free = unshotCells(shots);
  if (!free.length) return null;

  if (level <= 0) {
    // Anfänger: blind zufällig.
    return pickRandom(free);
  }

  // Jagd-Modus: offene Treffer vorhanden?
  const lines = lineCandidates(shots);
  const hunt = lines.length ? lines : huntCandidates(shots);

  if (level === 1) {
    // Leicht: Nachbarzellen, sonst zufällig.
    return hunt.length ? pickRandom(hunt) : pickRandom(free);
  }

  if (level === 2) {
    // Mittel: Linien-Verfolgung zuerst, dann Nachbarn, sonst Schachbrett-Muster.
    if (hunt.length) return pickRandom(hunt);
    const parity = free.filter(([x, y]) => (x + y) % 2 === 0);
    return pickRandom(parity.length ? parity : free);
  }

  // Schwer / Fortgeschritten: Wahrscheinlichkeitskarte.
  const map = probabilityMap(shots);
  let best = null;
  let bestScore = -1;
  const pool = hunt.length ? hunt : free;
  for (const [x, y] of pool) {
    let score = map.get(`${x},${y}`) ?? 0;
    if (level >= 4) {
      // Fortgeschritten: leichte Schachbrett-Bevorzugung bei Gleichstand
      // (spart Such-Zellen, wenn noch kleine Schiffe übrig sind).
      if ((x + y) % 2 === 0) score += 0.5;
    }
    if (score > bestScore) {
      bestScore = score;
      best = [x, y];
    }
  }
  return best ?? pickRandom(free);
}

/** Spielt ein komplettes Spiel gegen eine Flotte – nützlich für Tests. */
export function playOut(fleet, level) {
  const shots = [];
  let safety = 0;
  while (safety++ < 200) {
    const shot = chooseShot(shots, level);
    if (!shot) break;
    const [x, y] = shot;
    const target = fleet.find(s => shipCells(s).some(([cx, cy]) => cx === x && cy === y));
    if (!target) {
      shots.push({ x, y, result: "miss" });
      continue;
    }
    const probe = [...shots, { x, y, result: "hit" }];
    const sunk = shipCells(target).every(([cx, cy]) =>
      probe.some(s => s.x === cx && s.y === cy && s.result !== "miss")
    );
    shots.push(sunk ? { x, y, result: "sunk", len: target.len } : { x, y, result: "hit" });
    if (fleet.every(s => shipCells(s).every(([cx, cy]) =>
      shots.some(sh => sh.x === cx && sh.y === cy && sh.result !== "miss")
    ))) break;
  }
  return shots;
}
