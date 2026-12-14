// Tests für die Postgame-Analyse (analysis.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { CATEGORIES, classifyShot, analyzeShots, analyzeGame, summaryText } from "../analysis.js";

test("CATEGORIES hat die gleichen 6 Kategorien wie beim Schach", () => {
  assert.deepEqual(
    CATEGORIES.map(c => c.id),
    ["brilliant", "good", "standard", "inaccuracy", "mistake", "blunder"],
  );
  for (const c of CATEGORIES) {
    assert.equal(typeof c.name, "string");
    assert.equal(typeof c.color, "string");
    assert.equal(typeof c.symbol, "string");
  }
});

test("Ein Versenken wird hoch eingestuft", () => {
  const before = [];
  const cat = classifyShot(before, 4, 4, "sunk");
  assert.ok(["brilliant", "good"].includes(cat), `sunk -> ${cat}`);
});

test("Ein Treffer auf der wahrscheinlichsten Zelle ist gut", () => {
  // Leeres Feld: alle Zellen gleich wahrscheinlich -> jeder Treffer "gut"/"standard".
  const cat = classifyShot([], 5, 5, "hit");
  assert.ok(["good", "standard"].includes(cat), `hit -> ${cat}`);
});

test("Ein Fehlschuss auf der besten Zelle ist kein Fehler", () => {
  const cat = classifyShot([], 5, 5, "miss");
  assert.ok(["standard", "inaccuracy"].includes(cat), `miss auf bester Zelle -> ${cat}`);
});

test("Fehlschüsse auf unwahrscheinlichen Zellen fallen durch", () => {
  // Viele Fehlschüsse in einer Ecke machen diese Zellen wertlos.
  const shots = [];
  for (let y = 0; y < 3; y++) {
    for (let x = 0; x < 3; x++) shots.push({ x, y, result: "miss" });
  }
  const cat = classifyShot(shots, 0, 3, "miss");
  assert.ok(["mistake", "blunder", "inaccuracy"].includes(cat), `miss in tote Ecke -> ${cat}`);
});

test("analyzeShots zählt korrekt", () => {
  const shots = [
    { x: 0, y: 0, result: "miss" },
    { x: 5, y: 5, result: "hit" },
    { x: 6, y: 5, result: "sunk", len: 2 },
  ];
  const analysis = analyzeShots(shots);
  assert.equal(analysis.total, 3);
  assert.equal(analysis.hits, 2);
  assert.equal(analysis.bestStreak, 2);
  assert.ok(Math.abs(analysis.hitRate - 2 / 3) < 1e-9);
  assert.equal(analysis.moves[2].label, "G6");
  const sum = Object.values(analysis.counts).reduce((a, b) => a + b, 0);
  assert.equal(sum, 3);
});

test("analyzeGame liefert beide Seiten", () => {
  const result = analyzeGame(
    [{ x: 0, y: 0, result: "miss" }],
    [{ x: 1, y: 1, result: "hit" }],
    "b",
  );
  assert.equal(result.winner, "b");
  assert.equal(result.a.total, 1);
  assert.equal(result.b.hits, 1);
  assert.match(summaryText(result.a, "Spieler A"), /Spieler A:/);
});
