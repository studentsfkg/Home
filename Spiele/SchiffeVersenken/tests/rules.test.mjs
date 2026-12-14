// Tests für die Spielregeln (rules.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  GRID, FLEET, fleetError, shipFits, shipCells, resolveShot, allSunk,
  openHits, randomFleet, shotAt, coordLabel,
} from "../rules.js";

test("randomFleet erzeugt eine gültige Flotte 4-3-2-2-1", () => {
  for (let i = 0; i < 20; i++) {
    const fleet = randomFleet();
    assert.equal(fleet.length, 5);
    assert.equal(fleetError(fleet), null);
    assert.deepEqual(fleet.map(s => s.len).sort(), [...FLEET].sort());
    for (const ship of fleet) {
      for (const [x, y] of shipCells(ship)) {
        assert.ok(x >= 0 && x < GRID && y >= 0 && y < GRID);
      }
    }
  }
});

test("fleetError findet Überlappungen", () => {
  const ships = [
    { x: 0, y: 0, horizontal: true, len: 4 },
    { x: 2, y: 0, horizontal: true, len: 3 },
    { x: 0, y: 2, horizontal: true, len: 2 },
    { x: 0, y: 3, horizontal: true, len: 2 },
    { x: 0, y: 4, horizontal: true, len: 1 },
  ];
  assert.match(fleetError(ships), /überlappen/);
});

test("fleetError findet Felder außerhalb", () => {
  const ships = [
    { x: 8, y: 0, horizontal: true, len: 4 },
    { x: 0, y: 1, horizontal: true, len: 3 },
    { x: 0, y: 2, horizontal: true, len: 2 },
    { x: 0, y: 3, horizontal: true, len: 2 },
    { x: 0, y: 4, horizontal: true, len: 1 },
  ];
  assert.match(fleetError(ships), /außerhalb/);
});

test("fleetError prüft die Schiffsanzahl", () => {
  assert.match(fleetError([]), /genau 5/);
  assert.match(fleetError(null), /genau 5/);
});

test("fleetError prüft die Flotten-Zusammensetzung", () => {
  const ships = [
    { x: 0, y: 0, horizontal: true, len: 4 },
    { x: 0, y: 1, horizontal: true, len: 4 },
    { x: 0, y: 2, horizontal: true, len: 2 },
    { x: 0, y: 3, horizontal: true, len: 2 },
    { x: 0, y: 4, horizontal: true, len: 1 },
  ];
  assert.match(fleetError(ships), /4-3-2-2-1/);
});

test("shipFits blockiert Überlappungen und Rand", () => {
  assert.equal(shipFits({ x: 0, y: 0, horizontal: true, len: 4 }, []), true);
  assert.equal(shipFits({ x: 7, y: 0, horizontal: true, len: 4 }, []), false);
  assert.equal(shipFits({ x: 1, y: 0, horizontal: true, len: 3 }, [{ x: 0, y: 0, horizontal: true, len: 4 }]), false);
});

test("resolveShot unterscheidet miss, hit und sunk", () => {
  const fleet = [{ x: 0, y: 0, horizontal: true, len: 2 }];
  assert.deepEqual(resolveShot(fleet, [], 5, 5), { result: "miss" });
  assert.deepEqual(resolveShot(fleet, [], 0, 0), { result: "hit" });
  const afterHit = [{ x: 0, y: 0, result: "hit" }];
  assert.deepEqual(resolveShot(fleet, afterHit, 1, 0), { result: "sunk", len: 2 });
});

test("allSunk erkennt das Spielende", () => {
  const fleet = [
    { x: 0, y: 0, horizontal: true, len: 2 },
    { x: 5, y: 5, horizontal: false, len: 1 },
  ];
  const shots = [
    { x: 0, y: 0, result: "hit" },
    { x: 1, y: 0, result: "sunk" },
    { x: 5, y: 5, result: "sunk" },
  ];
  assert.equal(allSunk(fleet, shots), true);
  assert.equal(allSunk(fleet, shots.slice(0, 2)), false);
});

test("openHits räumt versenkte Regionen aus der Jagd", () => {
  const shots = [
    { x: 2, y: 2, result: "hit" },
    { x: 3, y: 2, result: "hit" },
    { x: 4, y: 2, result: "sunk", len: 3 },
    { x: 7, y: 7, result: "hit" },
    { x: 1, y: 8, result: "miss" },
  ];
  const open = openHits(shots);
  assert.equal(open.has("2,2"), false);
  assert.equal(open.has("3,2"), false);
  assert.equal(open.has("7,7"), true);
});

test("shotAt und coordLabel", () => {
  const shots = [{ x: 2, y: 3, result: "miss" }];
  assert.equal(shotAt(shots, 2, 3).result, "miss");
  assert.equal(shotAt(shots, 4, 4), null);
  assert.equal(coordLabel(0, 0), "A1");
  assert.equal(coordLabel(9, 9), "J10");
});
