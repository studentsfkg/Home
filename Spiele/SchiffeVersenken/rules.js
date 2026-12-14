// Regeln für Schiffe versenken – eine Quelle der Wahrheit für alle Spielmodi.
//
// Spielfeld: 10x10. Flotte: Schlachtschiff (4), Kreuzer (3), Zerstörer (2),
// U-Boot (2), Schnellboot (1). Schiffe liegen waagerecht oder senkrecht,
// dürfen sich nicht überlappen, dürfen sich aber berühren.
// Treffer -> der Spieler schießt nochmal. Versenkt alle Schiffe -> Sieg.

export const GRID = 10;
export const FLEET = [4, 3, 2, 2, 1];
export const SHIP_NAMES = ["Schlachtschiff", "Kreuzer", "Zerstörer", "U-Boot", "Schnellboot"];

/** Alle Zellen eines Schiffs. */
export function shipCells(ship) {
  const cells = [];
  for (let i = 0; i < ship.len; i++) {
    cells.push(ship.horizontal ? [ship.x + i, ship.y] : [ship.x, ship.y + i]);
  }
  return cells;
}

export function inBounds(x, y) {
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < GRID && y >= 0 && y < GRID;
}

function overlapKey(x, y) {
  return `${x},${y}`;
}

/**
 * Prüft eine komplette Flotte. Gibt eine Fehlermeldung zurück oder null,
 * wenn die Flotte gültig ist.
 */
export function fleetError(ships) {
  if (!Array.isArray(ships) || ships.length !== FLEET.length) {
    return "Die Flotte braucht genau 5 Schiffe.";
  }
  const occupied = new Set();
  const lengths = [];
  for (const ship of ships) {
    if (!inBounds(ship?.x, ship?.y) || !Number.isInteger(ship?.len) || typeof ship?.horizontal !== "boolean") {
      return "Ungültige Schiffdaten.";
    }
    if (!FLEET.includes(ship.len)) return "Ungültige Schifflänge.";
    lengths.push(ship.len);
    for (const [cx, cy] of shipCells(ship)) {
      if (!inBounds(cx, cy)) return "Ein Schiff liegt außerhalb des Spielfelds.";
      const key = overlapKey(cx, cy);
      if (occupied.has(key)) return "Schiffe dürfen sich nicht überlappen.";
      occupied.add(key);
    }
  }
  if ([...lengths].sort().join(",") !== [...FLEET].sort().join(",")) {
    return "Die Flotte muss aus 4-3-2-2-1 bestehen.";
  }
  return null;
}

/** Prüft, ob ein einzelnes Schiff auf ein Raster passt (Setz-Modus). */
export function shipFits(candidate, placed) {
  if (!inBounds(candidate.x, candidate.y) || !Number.isInteger(candidate.len)) return false;
  for (const [cx, cy] of shipCells(candidate)) {
    if (!inBounds(cx, cy)) return false;
    for (const ship of placed) {
      for (const [px, py] of shipCells(ship)) {
        if (px === cx && py === cy) return false;
      }
    }
  }
  return true;
}

/**
 * Wertet einen Schuss gegen eine Flotte aus.
 * @returns {{ result: "miss"|"hit"|"sunk", len?: number }}
 */
export function resolveShot(ships, shots, x, y) {
  const target = ships.find(ship => shipCells(ship).some(([cx, cy]) => cx === x && cy === y));
  if (!target) return { result: "miss" };
  const probe = [...shots, { x, y, result: "hit" }];
  const sunk = shipCells(target).every(([cx, cy]) =>
    probe.some(s => s.x === cx && s.y === cy && s.result !== "miss")
  );
  return sunk ? { result: "sunk", len: target.len } : { result: "hit" };
}

/** Alle Schiffe versenkt? */
export function allSunk(ships, shots) {
  return ships.every(ship =>
    shipCells(ship).every(([cx, cy]) =>
      shots.some(s => s.x === cx && s.y === cy && s.result !== "miss")
    )
  );
}

/**
 * Offene Treffer = Treffer, die noch zu keinem versenkten Schiff gehören.
 * Wenn ein Schiff versenkt wird, flutet die Suche vom Todesfeld durch
 * angrenzende Treffer und nimmt sie aus der Jagd-Liste.
 */
export function openHits(shots) {
  const open = new Set();
  for (const shot of shots) {
    if (shot.result === "miss") continue;
    const key = overlapKey(shot.x, shot.y);
    if (shot.result === "hit") {
      open.add(key);
      continue;
    }
    // "sunk": zusammenhängende Treffer-Region einsammeln (BFS)
    const region = new Set([key]);
    const queue = [[shot.x, shot.y]];
    while (queue.length) {
      const [x, y] = queue.pop();
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        const nkey = overlapKey(nx, ny);
        if (region.has(nkey) || !open.has(nkey)) continue;
        region.add(nkey);
        queue.push([nx, ny]);
      }
    }
    for (const rkey of region) open.delete(rkey);
  }
  return open; // Set aus "x,y"
}

/** Zufällige, gültige Flotte (für Auto-Platzierung und den Bot). */
export function randomFleet() {
  for (let attempt = 0; attempt < 500; attempt++) {
    const ships = [];
    let ok = true;
    for (const len of FLEET) {
      let placed = false;
      for (let tries = 0; tries < 200 && !placed; tries++) {
        const horizontal = Math.random() < 0.5;
        const x = Math.floor(Math.random() * GRID);
        const y = Math.floor(Math.random() * GRID);
        const candidate = { x, y, horizontal, len };
        if (shipFits(candidate, ships)) {
          ships.push(candidate);
          placed = true;
        }
      }
      if (!placed) { ok = false; break; }
    }
    if (ok && !fleetError(ships)) return ships;
  }
  throw new Error("Flotte konnte nicht erzeugt werden.");
}

/** Kopie aller Schüsse auf ein Feld (oder null). */
export function shotAt(shots, x, y) {
  return shots.find(s => s.x === x && s.y === y) ?? null;
}

/** Koordinate als Lesart: 0,0 -> "A1". */
export function coordLabel(x, y) {
  return `${String.fromCharCode(65 + x)}${y + 1}`;
}
