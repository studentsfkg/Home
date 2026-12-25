// QR-Code-Generator für „Stundenplan teilen" – komplett lokal, ohne fremde
// Bibliothek (funktioniert dadurch auch offline). Byte-Modus, Fehlerkorrektur L,
// Versionen 1–40 nach ISO/IEC 18004. Ausgabe als SVG, immer schwarz auf weiß,
// damit Kameras den Code auch im Dunkelmodus sicher lesen.
(() => {
  "use strict";

  // ---- Tabellen aus ISO/IEC 18004 (Normwerte, ECC-Level L) ----
  // Gesamt-Codewords (Daten + Korrektur) je Version.
  const TOTAL_CODEWORDS = [0,
    26, 44, 70, 100, 134, 172, 196, 242, 292, 346,
    404, 466, 532, 581, 655, 733, 815, 901, 991, 1085,
    1156, 1258, 1364, 1474, 1588, 1706, 1828, 1921, 2051, 2185,
    2323, 2465, 2611, 2761, 2876, 3034, 3196, 3362, 3532, 3706
  ];
  // Fehlerkorrektur L: [Anzahl Blöcke, EC-Codewords gesamt] je Version.
  const EC_L = [null,
    [1, 7], [1, 10], [1, 15], [1, 20], [1, 26], [2, 36], [2, 40], [2, 48], [2, 60], [4, 72],
    [4, 80], [4, 96], [4, 104], [4, 120], [6, 132], [6, 144], [6, 168], [6, 180], [7, 196], [8, 224],
    [8, 224], [9, 252], [9, 270], [10, 300], [12, 312], [12, 336], [12, 360], [13, 390], [14, 420], [15, 450],
    [16, 480], [17, 510], [18, 540], [19, 570], [19, 570], [20, 600], [21, 630], [22, 660], [24, 720], [25, 750]
  ];

  // ---- Galois-Feld GF(256) für Reed-Solomon ----
  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  (() => {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  // Generatorpolynomial (x-α^0)(x-α^1)…(x-α^(grad-1)), höchster Grad zuerst.
  function rsGenerator(grad) {
    let poly = [1];
    for (let i = 0; i < grad; i++) {
      const next = new Array(poly.length + 1).fill(0);
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], GF_EXP[i]);
      }
      poly = next;
    }
    return poly;
  }

  // Reed-Solomon-Rest (EC-Codewords) für einen Datenblock.
  function rsEncode(data, ecCount) {
    const gen = rsGenerator(ecCount);
    const rest = new Uint8Array(ecCount);
    for (const byte of data) {
      const faktor = byte ^ rest[0];
      rest.copyWithin(0, 1);
      rest[ecCount - 1] = 0;
      if (faktor !== 0) {
        for (let i = 0; i < ecCount; i++) {
          rest[i] ^= gfMul(gen[i + 1], faktor);
        }
      }
    }
    return rest;
  }

  // ---- Text → Bytes (UTF-8, ohne ECI – wie etablierte Generatoren) ----
  function utf8Bytes(text) {
    const out = [];
    for (const ch of text) {
      let cp = ch.codePointAt(0);
      if (cp < 0x80) out.push(cp);
      else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 63));
      else if (cp < 0x10000) out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
      else out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
    }
    return out;
  }

  function charCountBits(version) {
    return version < 10 ? 8 : 16;
  }

  // Kleinstmögliche Version, in die die Daten passen (sonst null).
  function chooseVersion(byteLength) {
    for (let v = 1; v <= 40; v++) {
      const dataCodewords = TOTAL_CODEWORDS[v] - EC_L[v][1];
      const usableBits = dataCodewords * 8 - 4 - charCountBits(v);
      if (byteLength * 8 <= usableBits) return v;
    }
    return null;
  }

  // ---- Datenbits: Modus, Länge, Nutzdaten, Abschluss, Füllbytes ----
  function buildCodewords(bytes, version) {
    const bits = [];
    const put = (value, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((value >> i) & 1);
    };
    put(0b0100, 4); // Byte-Modus
    put(bytes.length, charCountBits(version));
    for (const b of bytes) put(b, 8);

    const dataCodewords = TOTAL_CODEWORDS[version] - EC_L[version][1];
    const capacityBits = dataCodewords * 8;
    put(0, Math.min(4, capacityBits - bits.length)); // Abschluss
    while (bits.length % 8 !== 0) bits.push(0);

    const codewords = [];
    for (let i = 0; i < bits.length; i += 8) {
      let byte = 0;
      for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
      codewords.push(byte);
    }
    const pad = [0xec, 0x11];
    let p = 0;
    while (codewords.length < dataCodewords) codewords.push(pad[p++ % 2]);
    return codewords;
  }

  // ---- Blöcke + Reed-Solomon + Verschränkung ----
  function interleave(codewords, version) {
    const [blockCount, ecTotal] = EC_L[version];
    const ecCount = ecTotal / blockCount;
    const shortLen = Math.floor(codewords.length / blockCount);
    const longCount = codewords.length % blockCount; // Blöcke mit einem Byte mehr

    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (let b = 0; b < blockCount; b++) {
      const len = shortLen + (b >= blockCount - longCount ? 1 : 0);
      const block = codewords.slice(offset, offset + len);
      offset += len;
      dataBlocks.push(block);
      ecBlocks.push(rsEncode(block, ecCount));
    }

    const out = [];
    const maxData = Math.max(...dataBlocks.map(b => b.length));
    for (let i = 0; i < maxData; i++) {
      for (const block of dataBlocks) if (i < block.length) out.push(block[i]);
    }
    for (let i = 0; i < ecCount; i++) {
      for (const block of ecBlocks) out.push(block[i]);
    }
    return out;
  }

  // ---- Matrix ----
  function alignmentPositions(version) {
    if (version === 1) return [];
    const size = version * 4 + 17;
    const posCount = Math.floor(version / 7) + 2;
    const step = size === 145 ? 26 : Math.ceil((size - 13) / (2 * posCount - 2)) * 2;
    const positions = [size - 7];
    for (let i = 1; i < posCount - 1; i++) positions[i] = positions[i - 1] - step;
    positions.push(6);
    return positions.reverse();
  }

  function newMatrix(size, fill) {
    return Array.from({ length: size }, () => new Array(size).fill(fill));
  }

  function drawFunctionPatterns(matrix, isFn, version) {
    const size = matrix.length;

    // Suchmuster mit Trennflächen
    const finder = (row, col) => {
      for (let r = -1; r <= 7; r++) {
        for (let c = -1; c <= 7; c++) {
          const rr = row + r, cc = col + c;
          if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
          const dunkel = r >= 0 && r <= 6 && c >= 0 && c <= 6 &&
            (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
          matrix[rr][cc] = dunkel;
          isFn[rr][cc] = true;
        }
      }
    };
    finder(0, 0);
    finder(0, size - 7);
    finder(size - 7, 0);

    // Taktmuster
    for (let i = 8; i < size - 8; i++) {
      const dunkel = i % 2 === 0;
      matrix[6][i] = dunkel; isFn[6][i] = true;
      matrix[i][6] = dunkel; isFn[i][6] = true;
    }

    // Ausrichtungsmuster
    const pos = alignmentPositions(version);
    for (let i = 0; i < pos.length; i++) {
      for (let j = 0; j < pos.length; j++) {
        if ((i === 0 && j === 0) || (i === 0 && j === pos.length - 1) || (i === pos.length - 1 && j === 0)) continue;
        const row = pos[i], col = pos[j];
        for (let r = -2; r <= 2; r++) {
          for (let c = -2; c <= 2; c++) {
            const dunkel = Math.max(Math.abs(r), Math.abs(c)) !== 1;
            matrix[row + r][col + c] = dunkel;
            isFn[row + r][col + c] = true;
          }
        }
      }
    }

    // Dunkles Modul (immer gesetzt)
    matrix[size - 8][8] = true;
    isFn[size - 8][8] = true;

    // Format- und Versionsbereiche reservieren
    for (let i = 0; i < 9; i++) {
      if (!isFn[8][i]) { matrix[8][i] = false; isFn[8][i] = true; }
      if (!isFn[i][8]) { matrix[i][8] = false; isFn[i][8] = true; }
    }
    for (let i = 0; i < 8; i++) {
      if (!isFn[8][size - 1 - i]) { matrix[8][size - 1 - i] = false; isFn[8][size - 1 - i] = true; }
      if (!isFn[size - 1 - i][8]) { matrix[size - 1 - i][8] = false; isFn[size - 1 - i][8] = true; }
    }
    if (version >= 7) {
      for (let i = 0; i < 18; i++) {
        const a = size - 11 + (i % 3), b = Math.floor(i / 3);
        matrix[b][a] = false; isFn[b][a] = true;
        matrix[a][b] = false; isFn[a][b] = true;
      }
    }
  }

  function drawFormatBits(matrix, mask) {
    const size = matrix.length;
    const data = (1 << 3) | mask; // 1 = Fehlerkorrektur L
    let rest = data;
    for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
    const bits = ((data << 10) | rest) ^ 0x5412;
    const bit = i => ((bits >>> i) & 1) === 1;

    for (let i = 0; i <= 5; i++) matrix[i][8] = bit(i);
    matrix[7][8] = bit(6);
    matrix[8][8] = bit(7);
    matrix[8][7] = bit(8);
    for (let i = 9; i < 15; i++) matrix[8][14 - i] = bit(i);
    for (let i = 0; i < 8; i++) matrix[8][size - 1 - i] = bit(i);
    for (let i = 8; i < 15; i++) matrix[size - 15 + i][8] = bit(i);
    matrix[size - 8][8] = true;
  }

  function drawVersionBits(matrix, version) {
    if (version < 7) return;
    const size = matrix.length;
    let rest = version;
    for (let i = 0; i < 12; i++) rest = (rest << 1) ^ ((rest >>> 11) * 0x1f25);
    const bits = (version << 12) | rest;
    for (let i = 0; i < 18; i++) {
      const dunkel = ((bits >>> i) & 1) === 1;
      const a = size - 11 + (i % 3), b = Math.floor(i / 3);
      matrix[b][a] = dunkel;
      matrix[a][b] = dunkel;
    }
  }

  // Daten im Zickzack setzen (Funktionsmodule bleiben frei).
  function placeData(matrix, isFn, codewords) {
    const size = matrix.length;
    const bits = [];
    for (const byte of codewords) for (let i = 7; i >= 0; i--) bits.push((byte >> i) & 1);
    let idx = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      const upward = ((right + 1) & 2) === 0;
      for (let step = 0; step < size; step++) {
        const row = upward ? size - 1 - step : step;
        for (const col of [right, right - 1]) {
          if (isFn[row][col]) continue;
          matrix[row][col] = idx < bits.length ? bits[idx++] === 1 : false;
        }
      }
    }
  }

  const MASKS = [
    (r, c) => (r + c) % 2 === 0,
    (r) => r % 2 === 0,
    (r, c) => c % 3 === 0,
    (r, c) => (r + c) % 3 === 0,
    (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
    (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
    (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
    (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0
  ];

  function penaltyScore(matrix) {
    const size = matrix.length;
    let score = 0;

    // Regel 1: gleichfarbige Reihen/Spalten ab 5 Modulen
    for (let i = 0; i < size; i++) {
      for (const zeile of [true, false]) {
        let run = 1;
        let prev = zeile ? matrix[i][0] : matrix[0][i];
        for (let j = 1; j < size; j++) {
          const cur = zeile ? matrix[i][j] : matrix[j][i];
          if (cur === prev) run++;
          else { if (run >= 5) score += 3 + (run - 5); run = 1; prev = cur; }
        }
        if (run >= 5) score += 3 + (run - 5);
      }
    }

    // Regel 2: gleichfarbige 2×2-Blöcke
    for (let r = 0; r < size - 1; r++) {
      for (let c = 0; c < size - 1; c++) {
        const v = matrix[r][c];
        if (v === matrix[r][c + 1] && v === matrix[r + 1][c] && v === matrix[r + 1][c + 1]) score += 3;
      }
    }

    // Regel 3: suchmusterähnliche Folge – 11-Modul-Fenster 10111010000 oder 00001011101
    for (let i = 0; i < size; i++) {
      let bitsRow = 0, bitsCol = 0;
      for (let j = 0; j < size; j++) {
        bitsRow = ((bitsRow << 1) & 0x7ff) | (matrix[i][j] ? 1 : 0);
        if (j >= 10 && (bitsRow === 0x5d0 || bitsRow === 0x05d)) score += 40;
        bitsCol = ((bitsCol << 1) & 0x7ff) | (matrix[j][i] ? 1 : 0);
        if (j >= 10 && (bitsCol === 0x5d0 || bitsCol === 0x05d)) score += 40;
      }
    }

    // Regel 4: Dunkelanteil (Abweichung von 50 % in 5-%-Schritten, aufgerundet)
    let dunkel = 0;
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (matrix[r][c]) dunkel++;
    const abweichung = Math.abs(Math.ceil((dunkel * 100) / (size * size) / 5) - 10);
    score += abweichung * 10;
    return score;
  }

  // Öffentlich: Matrix (true = dunkel) oder null, wenn der Text zu lang ist.
  function qrMatrix(text) {
    try {
      const bytes = utf8Bytes(String(text));
      const version = chooseVersion(bytes.length);
      if (!version) return null;

      const codewords = interleave(buildCodewords(bytes, version), version);
      const size = version * 4 + 17;
      const matrix = newMatrix(size, false);
      const isFn = newMatrix(size, false);
      drawFunctionPatterns(matrix, isFn, version);
      placeData(matrix, isFn, codewords);

      // Beste Maske suchen
      let besteMaske = 0, besteWertung = Infinity, besteMatrix = null;
      for (let m = 0; m < 8; m++) {
        const probe = matrix.map(row => row.slice());
        for (let r = 0; r < size; r++) {
          for (let c = 0; c < size; c++) {
            if (!isFn[r][c] && MASKS[m](r, c)) probe[r][c] = !probe[r][c];
          }
        }
        drawFormatBits(probe, m);
        drawVersionBits(probe, version);
        const wert = penaltyScore(probe);
        if (wert < besteWertung) { besteWertung = wert; besteMaske = m; besteMatrix = probe; }
      }
      return besteMatrix;
    } catch {
      return null;
    }
  }

  // Öffentlich: SVG-Text (schwarz auf weiß, mit Ruhezone) oder null.
  function qrSvg(text, optionen = {}) {
    const matrix = qrMatrix(text);
    if (!matrix) return null;
    const margin = optionen.margin ?? 4;
    const modul = optionen.moduleSize ?? 8;
    const size = matrix.length;
    const gesamt = (size + margin * 2) * modul;
    let pfad = "";
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (matrix[r][c]) {
          pfad += "M" + ((c + margin) * modul) + " " + ((r + margin) * modul) +
            "h" + modul + "v" + modul + "h-" + modul + "z";
        }
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + gesamt + '" height="' + gesamt +
      '" viewBox="0 0 ' + gesamt + ' ' + gesamt + '" shape-rendering="crispEdges" role="img" aria-label="QR-Code">' +
      '<rect width="100%" height="100%" fill="#ffffff"/><path d="' + pfad + '" fill="#000000"/></svg>';
  }

  window.FkgQr = { qrMatrix, qrSvg };
})();
