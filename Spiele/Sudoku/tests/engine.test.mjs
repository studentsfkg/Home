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

test("TOTAL_LEVELS ist 200", () => {
  assert.equal(TOTAL_LEVELS, 200);
});

for (const lvl of [1, 50, 100, 150, 200]) {
  test(`Level ${lvl} ist eindeutig lösbar`, () => {
    const data = generateLevel(lvl);
    assert.equal(data.level, lvl);
    const copy = data.puzzle.map(r => r.slice());
    assert.equal(countSolutions(copy, 2), 1);
    assert.equal(isBoardSolved(data.solution, data.solution), true);
  });
}

console.log(`\n===== ERGEBNIS: ${pass} PASS / 0 FAIL =====`);
