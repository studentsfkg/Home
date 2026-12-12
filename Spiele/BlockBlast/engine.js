// Block Blast – Spiellogik (8x8-Raster, Formen, Abräumen, Punkte, Game Over)

export const BOARD_SIZE = 8;

// Farbpalette-IDs (1..7), passend zu den CSS-Klassen .bb-c1 .. .bb-c7
export const COLORS = [1, 2, 3, 4, 5, 6, 7];

// Jede Form ist ein 2D-Array aus 0 und 1
export const SHAPES = [
  // Einzelblock & Linien
  { id: "dot", cells: [[1]], weight: 4 },
  { id: "h2", cells: [[1, 1]], weight: 6 },
  { id: "v2", cells: [[1], [1]], weight: 6 },
  { id: "h3", cells: [[1, 1, 1]], weight: 6 },
  { id: "v3", cells: [[1], [1], [1]], weight: 6 },
  { id: "h4", cells: [[1, 1, 1, 1]], weight: 4 },
  { id: "v4", cells: [[1], [1], [1], [1]], weight: 4 },
  { id: "h5", cells: [[1, 1, 1, 1, 1]], weight: 2 },
  { id: "v5", cells: [[1], [1], [1], [1], [1]], weight: 2 },

  // Quadrate
  { id: "sq2", cells: [[1, 1], [1, 1]], weight: 7 },
  { id: "sq3", cells: [[1, 1, 1], [1, 1, 1], [1, 1, 1]], weight: 2 },

  // Kleine Ecken (2x2 minus 1)
  { id: "c1", cells: [[1, 1], [1, 0]], weight: 5 },
  { id: "c2", cells: [[1, 1], [0, 1]], weight: 5 },
  { id: "c3", cells: [[1, 0], [1, 1]], weight: 5 },
  { id: "c4", cells: [[0, 1], [1, 1]], weight: 5 },

  // Große L-Formen (3x2 / 2x3)
  { id: "l1", cells: [[1, 0], [1, 0], [1, 1]], weight: 4 },
  { id: "l2", cells: [[0, 1], [0, 1], [1, 1]], weight: 4 },
  { id: "l3", cells: [[1, 1], [1, 0], [1, 0]], weight: 4 },
  { id: "l4", cells: [[1, 1], [0, 1], [0, 1]], weight: 4 },
  { id: "l5", cells: [[1, 1, 1], [1, 0, 0]], weight: 4 },
  { id: "l6", cells: [[1, 1, 1], [0, 0, 1]], weight: 4 },
  { id: "l7", cells: [[1, 0, 0], [1, 1, 1]], weight: 4 },
  { id: "l8", cells: [[0, 0, 1], [1, 1, 1]], weight: 4 },

  // T-Formen
  { id: "t1", cells: [[1, 1, 1], [0, 1, 0]], weight: 3 },
  { id: "t2", cells: [[0, 1, 0], [1, 1, 1]], weight: 3 },
  { id: "t3", cells: [[1, 0], [1, 1], [1, 0]], weight: 3 },
  { id: "t4", cells: [[0, 1], [1, 1], [0, 1]], weight: 3 },

  // Z / S-Formen
  { id: "z1", cells: [[1, 1, 0], [0, 1, 1]], weight: 3 },
  { id: "z2", cells: [[0, 1, 1], [1, 1, 0]], weight: 3 },
  { id: "z3", cells: [[1, 0], [1, 1], [0, 1]], weight: 3 },
  { id: "z4", cells: [[0, 1], [1, 1], [1, 0]], weight: 3 }
];

export function createBoard() {
  return Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(0));
}

export function cloneBoard(board) {
  return board.map(row => row.slice());
}

export function countCells(cells) {
  let n = 0;
  for (let r = 0; r < cells.length; r++) {
    for (let c = 0; c < cells[r].length; c++) {
      if (cells[r][c]) n++;
    }
  }
  return n;
}

export function canPlace(board, cells, row, col) {
  const h = cells.length;
  const w = cells[0].length;
  if (row < 0 || col < 0 || row + h > BOARD_SIZE || col + w > BOARD_SIZE) {
    return false;
  }
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      if (cells[r][c] && board[row + r][col + c] !== 0) {
        return false;
      }
    }
  }
  return true;
}

export function canPlaceAnywhere(board, cells) {
  const h = cells.length;
  const w = cells[0].length;
  for (let r = 0; r <= BOARD_SIZE - h; r++) {
    for (let c = 0; c <= BOARD_SIZE - w; c++) {
      if (canPlace(board, cells, r, c)) return true;
    }
  }
  return false;
}

export function hasAnyMove(board, tray) {
  for (const piece of tray) {
    if (piece && canPlaceAnywhere(board, piece.cells)) return true;
  }
  return false;
}

/**
 * Platziert einen Stein auf dem Brett, räumt volle Zeilen/Spalten ab
 * und gibt das neue Brett sowie Punkte und abgeräumte Linien zurück.
 */
export function placePiece(board, piece, row, col, combo = 0) {
  if (!canPlace(board, piece.cells, row, col)) {
    return null;
  }
  const next = cloneBoard(board);
  const h = piece.cells.length;
  const w = piece.cells[0].length;
  let placedCount = 0;

  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      if (piece.cells[r][c]) {
        next[row + r][col + c] = piece.color;
        placedCount++;
      }
    }
  }

  const fullRows = [];
  const fullCols = [];

  for (let r = 0; r < BOARD_SIZE; r++) {
    if (next[r].every(v => v !== 0)) fullRows.push(r);
  }
  for (let c = 0; c < BOARD_SIZE; c++) {
    let full = true;
    for (let r = 0; r < BOARD_SIZE; r++) {
      if (next[r][c] === 0) {
        full = false;
        break;
      }
    }
    if (full) fullCols.push(c);
  }

  for (const r of fullRows) {
    for (let c = 0; c < BOARD_SIZE; c++) next[r][c] = 0;
  }
  for (const c of fullCols) {
    for (let r = 0; r < BOARD_SIZE; r++) next[r][c] = 0;
  }

  const lines = fullRows.length + fullCols.length;
  const nextCombo = lines > 0 ? combo + 1 : 0;

  // Punkte: 1 pro Feld + Linienbonus (10 * lines^2) * Combo-Faktor
  let points = placedCount;
  if (lines > 0) {
    const lineBonus = lines * lines * 10;
    const comboMult = Math.max(1, nextCombo);
    points += lineBonus * comboMult;
  }

  // Alles-frei-Bonus
  const boardEmpty = next.every(r => r.every(v => v === 0));
  if (boardEmpty && lines > 0) {
    points += 100;
  }

  return {
    board: next,
    points,
    lines,
    fullRows,
    fullCols,
    combo: nextCombo,
    boardEmpty
  };
}

function pickWeightedShape(rng = Math.random) {
  let total = 0;
  for (const s of SHAPES) total += s.weight;
  let r = rng() * total;
  for (const s of SHAPES) {
    r -= s.weight;
    if (r <= 0) return s;
  }
  return SHAPES[0];
}

export function createTray(board, rng = Math.random) {
  const tray = [];
  for (let i = 0; i < 3; i++) {
    const shape = pickWeightedShape(rng);
    const color = COLORS[Math.floor(rng() * COLORS.length)];
    tray.push({ id: shape.id, cells: shape.cells, color });
  }
  // Fair: wenn keiner der 3 Steine passt, aber ein kleiner Stein passen würde,
  // tauschen wir den ersten gegen einen passenden kleinen Stein.
  if (board && !hasAnyMove(board, tray)) {
    const small = SHAPES.filter(s => countCells(s.cells) <= 3);
    const fitting = small.filter(s => canPlaceAnywhere(board, s.cells));
    if (fitting.length > 0) {
      const pick = fitting[Math.floor(rng() * fitting.length)];
      tray[0] = {
        id: pick.id,
        cells: pick.cells,
        color: COLORS[Math.floor(rng() * COLORS.length)]
      };
    }
  }
  return tray;
}
