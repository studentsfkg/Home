// Sudoku-Engine: 200 deterministische, eindeutig lösbare Level

export const TOTAL_LEVELS = 9999;

export function getDifficulty(level) {
  if (level <= 2500) return { id: "easy", label: "Leicht", clues: 40 - Math.floor((level - 1) / 500) };
  if (level <= 5000) return { id: "medium", label: "Mittel", clues: 35 - Math.floor((level - 2501) / 500) };
  if (level <= 7500) return { id: "hard", label: "Schwer", clues: 30 - Math.floor((level - 5001) / 500) };
  return { id: "expert", label: "Experte", clues: 26 - Math.floor((level - 7501) / 625) };
}

// Deterministischer PRNG (Mulberry32)
function createRng(seed) {
  let t = seed >>> 0;
  return function () {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Erzeugt ein gültiges, vollständiges 9x9-Sudoku aus einem Seed
function generateSolvedBoard(rng) {
  const base = 3;
  const side = 9;
  const pattern = (r, c) => (base * (r % base) + Math.floor(r / base) + c) % side;

  const rBase = [0, 1, 2];
  const rows = [];
  for (const g of shuffle(rBase, rng)) {
    for (const r of shuffle(rBase, rng)) rows.push(g * base + r);
  }
  const cols = [];
  for (const g of shuffle(rBase, rng)) {
    for (const c of shuffle(rBase, rng)) cols.push(g * base + c);
  }
  const nums = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], rng);

  const board = Array.from({ length: 9 }, () => Array(9).fill(0));
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      board[r][c] = nums[pattern(rows[r], cols[c])];
    }
  }
  return board;
}

function isValidPlacement(board, row, col, num) {
  for (let i = 0; i < 9; i++) {
    if (board[row][i] === num || board[i][col] === num) return false;
  }
  const br = Math.floor(row / 3) * 3;
  const bc = Math.floor(col / 3) * 3;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      if (board[br + r][bc + c] === num) return false;
    }
  }
  return true;
}

// Zählt Lösungen bis maximal `limit` (Standard 2 für Eindeutigkeit)
export function countSolutions(board, limit = 2) {
  let bestR = -1;
  let bestC = -1;
  let bestCandidates = null;

  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (board[r][c] !== 0) continue;
      const cands = [];
      for (let n = 1; n <= 9; n++) {
        if (isValidPlacement(board, r, c, n)) cands.push(n);
      }
      if (cands.length === 0) return 0;
      if (!bestCandidates || cands.length < bestCandidates.length) {
        bestR = r;
        bestC = c;
        bestCandidates = cands;
        if (cands.length === 1) break;
      }
    }
    if (bestCandidates && bestCandidates.length === 1) break;
  }

  if (bestR === -1) return 1;

  let count = 0;
  for (const n of bestCandidates) {
    board[bestR][bestC] = n;
    count += countSolutions(board, limit - count);
    board[bestR][bestC] = 0;
    if (count >= limit) return count;
  }
  return count;
}

export function generateLevel(level) {
  const lvl = Math.max(1, Math.min(TOTAL_LEVELS, Number(level) || 1));
  const diff = getDifficulty(lvl);
  const rng = createRng(0x51d0c0 + lvl * 7919);

  const solution = generateSolvedBoard(rng);
  const puzzle = solution.map(r => r.slice());

  const positions = shuffle(
    Array.from({ length: 81 }, (_, i) => [Math.floor(i / 9), i % 9]),
    rng
  );

  let remaining = 81;
  for (const [r, c] of positions) {
    if (remaining <= diff.clues) break;
    const backup = puzzle[r][c];
    puzzle[r][c] = 0;
    const copy = puzzle.map(row => row.slice());
    if (countSolutions(copy, 2) === 1) {
      remaining--;
    } else {
      puzzle[r][c] = backup;
    }
  }

  return {
    level: lvl,
    difficulty: diff,
    puzzle,
    solution
  };
}

export function isBoardSolved(board, solution) {
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (board[r][c] !== solution[r][c]) return false;
    }
  }
  return true;
}
