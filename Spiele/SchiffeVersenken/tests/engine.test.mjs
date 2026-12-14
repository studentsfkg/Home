// Tests für die Bot-KI (engine.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { LEVELS, chooseShot, playOut, probabilityMap } from "../engine.js";
import { randomFleet, GRID } from "../rules.js";

// Deterministischer Zufall (LCG) – statistische Tests sollen nie flackern.
let seed = 42;
Math.random = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

test("LEVELS hat 5 Stufen mit Namen und Hinweisen", () => {
  assert.equal(LEVELS.length, 5);
  for (const level of LEVELS) {
    assert.equal(typeof level.name, "string");
    assert.equal(typeof level.hint, "string");
    assert.equal(typeof level.index, "number");
  }
});

test("chooseShot schießt nie zweimal auf dasselbe Feld", () => {
  for (const level of [0, 1, 2, 3, 4]) {
    const fleet = randomFleet();
    const shots = playOut(fleet, level);
    const seen = new Set();
    for (const shot of shots) {
      const key = `${shot.x},${shot.y}`;
      assert.equal(seen.has(key), false, `Doppelschuss auf ${key} (Level ${level})`);
      seen.add(key);
    }
    assert.ok(shots.length <= GRID * GRID);
  }
});

test("playOut versenkt jede Flotte bei jeder Stufe", () => {
  for (const level of [0, 1, 2, 3, 4]) {
    for (let i = 0; i < 3; i++) {
      const fleet = randomFleet();
      const shots = playOut(fleet, level);
      const totalShipCells = fleet.reduce((sum, s) => sum + s.len, 0);
      const hits = shots.filter(s => s.result !== "miss").length;
      assert.equal(hits, totalShipCells, `Alle ${totalShipCells} Schiffszellen treffen (Level ${level})`);
    }
  }
});

test("Starke Stufen brauchen im Schnitt weniger Schüsse", () => {
  const avg = level => {
    let total = 0;
    for (let i = 0; i < 15; i++) total += playOut(randomFleet(), level).length;
    return total / 15;
  };
  const beginner = avg(0);
  const advanced = avg(4);
  assert.ok(advanced < beginner, `Fortgeschritten (${advanced}) sollte besser sein als Anfänger (${beginner})`);
  assert.ok(advanced < 70, `Fortgeschritten sollte zügig sein (${advanced} Schüsse)`);
});

test("Nach einem Treffer wird die Nachbarschaft gejagt (Level 1+)", () => {
  const shots = [{ x: 5, y: 5, result: "hit" }];
  for (const level of [1, 2, 3, 4]) {
    const [x, y] = chooseShot(shots, level);
    const dist = Math.abs(x - 5) + Math.abs(y - 5);
    assert.equal(dist, 1, `Level ${level} sollte neben 5,5 schießen, landete auf ${x},${y}`);
  }
});

test("probabilityMap zählt nur unbeschossene Zellen und bleibt plausibel", () => {
  const shots = [
    { x: 0, y: 0, result: "miss" },
    { x: 5, y: 5, result: "hit" },
    { x: 9, y: 9, result: "miss" },
  ];
  const map = probabilityMap(shots, false);
  assert.equal(map.has("0,0"), false);
  assert.equal(map.has("5,5"), false); // Treffer ist nicht schießbar
  assert.equal(map.has("1,1"), true);
  for (const value of map.values()) {
    assert.ok(value >= 0);
    assert.ok(value <= 60);
  }
});
