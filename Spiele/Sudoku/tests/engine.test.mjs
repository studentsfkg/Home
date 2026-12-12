import assert from "node:assert/strict";
import {
  TOTAL_LEVELS,
  generateLevel,
  countSolutions,
  isBoardSolved
} from "../engine.js";

let pass = 0;
function test(name, fn) {
  fn();
  pass++;
  console.log(`PASS  ${name}`);
}

test("TOTAL_LEVELS ist 9999", () => {
  assert.equal(TOTAL_LEVELS, 9999);
});

for (const lvl of [1, 2500, 5000, 7500, 9999]) {
  test(`Level ${lvl} ist eindeutig lösbar`, () => {
    const data = generateLevel(lvl);
    assert.equal(data.level, lvl);
    const copy = data.puzzle.map(r => r.slice());
    assert.equal(countSolutions(copy, 2), 1);
    assert.equal(isBoardSolved(data.solution, data.solution), true);
  });
}

console.log(`\n===== ERGEBNIS: ${pass} PASS / 0 FAIL =====`);
