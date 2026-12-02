import assert from "node:assert/strict";
import {
  BOARD_SIZE,
  createBoard,
  canPlace,
  placePiece,
  hasAnyMove,
  createTray
} from "../engine.js";

let pass = 0;
function test(name, fn) {
  fn();
  pass++;
  console.log(`PASS  ${name}`);
}

test("Leeres 8x8-Brett wird erstellt", () => {
  const b = createBoard();
  assert.equal(b.length, BOARD_SIZE);
  assert.equal(b[0].length, BOARD_SIZE);
  assert.equal(b[0][0], 0);
});

test("canPlace prüft Grenzen und Belegung", () => {
  const b = createBoard();
  const h3 = [[1, 1, 1]];
  assert.equal(canPlace(b, h3, 0, 5), true);
  assert.equal(canPlace(b, h3, 0, 6), false);
  b[0][6] = 2;
  assert.equal(canPlace(b, h3, 0, 5), false);
});

test("placePiece räumt volle Zeile ab und gibt Combo-Punkte", () => {
  const b = createBoard();
  for (let c = 0; c < 6; c++) b[0][c] = 1;
  const res = placePiece(b, { cells: [[1, 1]], color: 3 }, 0, 6, 0);
  assert.ok(res);
  assert.equal(res.lines, 1);
  assert.equal(res.combo, 1);
  assert.equal(res.points, 2 + 10 + 100); // 2 Felder + 10 Linie + 100 Alles-frei-Bonus
  assert.equal(res.board[0].every(v => v === 0), true);
});

test("hasAnyMove erkennt Game Over auf vollem Brett", () => {
  const b = Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(1));
  assert.equal(hasAnyMove(b, [{ cells: [[1]], color: 1 }]), false);
});

test("createTray liefert 3 Steine", () => {
  const b = createBoard();
  const tray = createTray(b);
  assert.equal(tray.length, 3);
  assert.equal(hasAnyMove(b, tray), true);
});

console.log(`\n===== ERGEBNIS: ${pass} PASS / 0 FAIL =====`);
