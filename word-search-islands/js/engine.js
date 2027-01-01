/* Word Search Islands - board generation and verification */
(function (global) {
  'use strict';

  var DIRS = {
    E: [0, 1], W: [0, -1], S: [1, 0], N: [-1, 0],
    SE: [1, 1], SW: [1, -1], NE: [-1, 1], NW: [-1, -1]
  };
  var DIR_ORDER = ['E', 'W', 'S', 'N', 'SE', 'SW', 'NE', 'NW'];

  function hashSeed(str) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffled(arr, rng) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* Deterministic word list for one island board. */
  function pickBoardWords(island, boardIndex) {
    var rng = mulberry32(hashSeed(island.id + ':words:' + boardIndex));
    var pool = island.pool.filter(function (w) { return w.length <= island.size; });
    var order = shuffled(pool, rng);
    var out = order.slice(0, island.wordsPerBoard);
    return out.map(function (w) { return w.toUpperCase(); });
  }

  /* Deterministic word list for a daily board. */
  function pickDailyWords(dateKey, count, size) {
    var all = [];
    var data = global.WSI_DATA;
    data.islands.forEach(function (isl) {
      isl.pool.forEach(function (w) { if (all.indexOf(w) < 0) all.push(w); });
    });
    all = all.filter(function (w) { return w.length >= 4 && w.length <= size; });
    var rng = mulberry32(hashSeed('daily:' + dateKey));
    return shuffled(all, rng).slice(0, count);
  }

  function candidatesFor(grid, size, word, dirKeys) {
    var out = [];
    for (var d = 0; d < dirKeys.length; d++) {
      var dk = dirKeys[d];
      var dr = DIRS[dk][0], dc = DIRS[dk][1];
      for (var r = 0; r < size; r++) {
        for (var c = 0; c < size; c++) {
          var er = r + dr * (word.length - 1);
          var ec = c + dc * (word.length - 1);
          if (er < 0 || er >= size || ec < 0 || ec >= size) continue;
          var overlap = 0, fits = true;
          for (var i = 0; i < word.length; i++) {
            var cur = grid[r + dr * i][c + dc * i];
            if (cur) {
              if (cur !== word.charAt(i)) { fits = false; break; }
              overlap++;
            }
          }
          if (fits) out.push({ row: r, col: c, dir: dk, overlap: overlap });
        }
      }
    }
    return out;
  }

  function cellsFor(row, col, dir, len) {
    var dr = DIRS[dir][0], dc = DIRS[dir][1];
    var cells = [];
    for (var i = 0; i < len; i++) cells.push({ r: row + dr * i, c: col + dc * i });
    return cells;
  }

  var FILL = 'AEIOURTNLSCDMPBGHFKWYVZ';

  function fillGrid(grid, size, placements, rng) {
    var letters = '';
    placements.forEach(function (p) { letters += p.word; });
    var pool = letters.split('');
    for (var i = 0; i < FILL.length; i++) pool.push(FILL.charAt(i));
    for (var r = 0; r < size; r++) {
      for (var c = 0; c < size; c++) {
        if (!grid[r][c]) grid[r][c] = pool[Math.floor(rng() * pool.length)];
      }
    }
  }

  function generateBoard(words, size, dirKeys, rng) {
    var list = words.slice().sort(function (a, b) { return b.length - a.length; });
    var attempts = 0;
    while (attempts < 400) {
      attempts++;
      var grid = [];
      for (var r = 0; r < size; r++) {
        grid.push(new Array(size).fill(''));
      }
      var placements = [];
      var ok = true;
      for (var w = 0; w < list.length; w++) {
        var word = list[w];
        var cands = candidatesFor(grid, size, word, dirKeys);
        if (!cands.length) { ok = false; break; }
        var best = 0;
        for (var i = 0; i < cands.length; i++) if (cands[i].overlap > best) best = cands[i].overlap;
        var top = cands.filter(function (x) { return x.overlap === best; });
        var pick = top[Math.floor(rng() * top.length)];
        var cells = cellsFor(pick.row, pick.col, pick.dir, word.length);
        for (var k = 0; k < cells.length; k++) grid[cells[k].r][cells[k].c] = word.charAt(k);
        placements.push({ word: word, row: pick.row, col: pick.col, dir: pick.dir, cells: cells });
      }
      if (!ok) continue;
      fillGrid(grid, size, placements, rng);
      // order placements as they appear in the word list for stable UI
      var order = {};
      words.forEach(function (wd, idx) { order[wd] = idx; });
      placements.sort(function (a, b) { return order[a.word] - order[b.word]; });
      return { grid: grid, placements: placements, size: size, attempts: attempts };
    }
    return null;
  }

  /* Every occurrence of a word in the grid, all 8 directions. */
  function findPlacements(grid, size, word) {
    var out = [];
    for (var d = 0; d < DIR_ORDER.length; d++) {
      var dk = DIR_ORDER[d];
      var dr = DIRS[dk][0], dc = DIRS[dk][1];
      for (var r = 0; r < size; r++) {
        for (var c = 0; c < size; c++) {
          var er = r + dr * (word.length - 1);
          var ec = c + dc * (word.length - 1);
          if (er < 0 || er >= size || ec < 0 || ec >= size) continue;
          var hit = true;
          for (var i = 0; i < word.length; i++) {
            if (grid[r + dr * i][c + dc * i] !== word.charAt(i)) { hit = false; break; }
          }
          if (hit) out.push({ row: r, col: c, dir: dk, cells: cellsFor(r, c, dk, word.length) });
        }
      }
    }
    return out;
  }

  /* Proves the board is solvable: every listed word is present in a straight line. */
  function verifyBoard(board) {
    var missing = [];
    var report = [];
    board.placements.forEach(function (p) {
      var found = findPlacements(board.grid, board.size, p.word);
      var same = found.some(function (f) { return f.row === p.row && f.col === p.col && f.dir === p.dir; });
      if (!found.length || !same) missing.push(p.word);
      report.push({ word: p.word, occurrences: found.length, placementFound: same });
    });
    var unique = {};
    var dupes = [];
    board.placements.forEach(function (p) {
      if (unique[p.word]) dupes.push(p.word);
      unique[p.word] = true;
    });
    return { ok: missing.length === 0 && dupes.length === 0, missing: missing, duplicates: dupes, report: report };
  }

  var API = {
    DIRS: DIRS,
    DIR_ORDER: DIR_ORDER,
    hashSeed: hashSeed,
    mulberry32: mulberry32,
    shuffled: shuffled,
    pickBoardWords: pickBoardWords,
    pickDailyWords: pickDailyWords,
    generateBoard: generateBoard,
    findPlacements: findPlacements,
    verifyBoard: verifyBoard
  };

  global.WSI_ENGINE = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
