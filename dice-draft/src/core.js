/* Dice Draft - shared core: seeded PRNG, level generation, rules.
   Loaded as a plain script in the browser and via require() in node. */
(function (root) {
  'use strict';

  var N = 6, CELLS = 36;

  // ---- seeded PRNG (mulberry32 over a hashed string seed) ----
  function hashSeed(str) {
    var h = 2166136261 >>> 0;
    str = String(str);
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
  function Rng(seedStr) {
    var next = mulberry32(hashSeed(seedStr));
    return {
      f: next,
      int: function (n) { return Math.floor(next() * n) % n; },
      pick: function (arr) { return arr[Math.floor(next() * arr.length) % arr.length]; }
    };
  }

  function rc(cell) { return { r: (cell / N) | 0, c: cell % N }; }
  function idx(r, c) { return r * N + c; }
  function neighbors(cell) {
    var p = rc(cell), out = [];
    if (p.r > 0) out.push(idx(p.r - 1, p.c));
    if (p.r < N - 1) out.push(idx(p.r + 1, p.c));
    if (p.c > 0) out.push(idx(p.r, p.c - 1));
    if (p.c < N - 1) out.push(idx(p.r, p.c + 1));
    return out;
  }

  // Difficulty curve for level index i out of count.
  function curve(i, count) {
    var t = count > 1 ? i / (count - 1) : 1;
    return {
      monsters: Math.round(4 + 7 * Math.pow(t, 0.95)),   // 4 .. 11
      minValue: t < 0.18 ? 1 : 2,
      maxValue: Math.min(6, 3 + Math.round(3 * Math.pow(t, 0.8))), // 3 .. 6
      cluster: 0.25 + 0.45 * t                            // how clumped monsters are
    };
  }

  // Deterministic level from (seed, index, count). Same output everywhere.
  function genLevel(seed, i, count) {
    var rng = Rng('dicedraft|' + seed + '|' + i);
    var p = curve(i, count);
    var taken = new Uint8Array(CELLS);
    var monsters = [];
    // seed a few cluster centres, then grow monsters around them
    var centres = [];
    var nCentres = Math.max(2, Math.round(p.monsters / 4));
    for (var k = 0; k < nCentres; k++) centres.push(rng.int(CELLS));
    var guard = 0;
    while (monsters.length < p.monsters && guard++ < 900) {
      var cell;
      if (rng.f() < p.cluster && monsters.length) {
        var base = monsters[rng.int(monsters.length)].cell;
        var nb = neighbors(base);
        cell = nb.length ? nb[rng.int(nb.length)] : rng.int(CELLS);
      } else if (rng.f() < 0.55) {
        var c0 = centres[rng.int(centres.length)];
        var n2 = neighbors(c0).concat([c0]);
        cell = n2[rng.int(n2.length)];
      } else {
        cell = rng.int(CELLS);
      }
      if (taken[cell]) continue;
      taken[cell] = 1;
      var v = p.minValue + rng.int(p.maxValue - p.minValue + 1);
      monsters.push({ cell: cell, value: v });
    }
    // dice queue: values 1..6, lightly biased against 1s late on
    var dice = [];
    for (var d = 0; d < 80; d++) {
      var roll = 1 + rng.int(6);
      if (i > 10 && roll === 1 && rng.f() < 0.45) roll = 1 + rng.int(6);
      dice.push(roll);
    }
    monsters.sort(function (a, b) { return a.cell - b.cell; });
    return { index: i, seed: String(seed), monsters: monsters, dice: dice, params: p };
  }

  // ---- rules ----
  // Dice are placed as one continuous path: the first die goes anywhere, every
  // later die must sit orthogonally next to the die placed before it. Dice never
  // move, so the path is a growing wall the player built themselves.
  function createState(level) {
    var mon = level.monsters.map(function (m) {
      return { cell: m.cell, value: m.value, sum: 0, alive: true };
    });
    return {
      level: level,
      filled: new Uint8Array(CELLS),
      mon: mon,
      placed: 0,
      aliveCount: mon.length,
      lastCell: -1,
      dice: level.dice
    };
  }
  function cloneState(s) {
    return {
      level: s.level,
      filled: new Uint8Array(s.filled),
      mon: s.mon.map(function (m) { return { cell: m.cell, value: m.value, sum: m.sum, alive: m.alive }; }),
      placed: s.placed,
      aliveCount: s.aliveCount,
      lastCell: s.lastCell,
      dice: s.dice
    };
  }
  function monsterAt(s, cell) {
    for (var i = 0; i < s.mon.length; i++) if (s.mon[i].cell === cell) return s.mon[i];
    return null;
  }
  function occupied(s, cell) {
    return !!s.filled[cell] || !!monsterAt(s, cell);
  }
  function legalMoves(s) {
    var out = [], i;
    if (s.placed === 0) {
      for (i = 0; i < CELLS; i++) if (!occupied(s, i)) out.push(i);
      return out;
    }
    var nb = neighbors(s.lastCell);
    for (i = 0; i < nb.length; i++) if (!occupied(s, nb[i])) out.push(nb[i]);
    return out;
  }
  // Place the next die of the queue into `cell`. Returns event info, or null.
  function place(s, cell) {
    if (occupied(s, cell)) return null;
    var legal = legalMoves(s);
    if (legal.indexOf(cell) < 0) return null;
    var value = s.dice[s.placed];
    s.filled[cell] = 1;
    s.placed++;
    s.lastCell = cell;
    var killed = [], nb = neighbors(cell), i;
    for (i = 0; i < s.mon.length; i++) {
      var m = s.mon[i];
      if (!m.alive || nb.indexOf(m.cell) < 0) continue;
      m.sum += value;
      if (m.sum >= m.value) { m.alive = false; killed.push(m); s.aliveCount--; }
    }
    return {
      value: value,
      killed: killed,
      won: s.aliveCount === 0,
      stuck: s.aliveCount > 0 && legalMoves(s).length === 0
    };
  }
  function nextDice(s, n) {
    var out = [];
    for (var i = 0; i < n; i++) out.push(s.dice[s.placed + i]);
    return out;
  }

  var API = {
    N: N, CELLS: CELLS, Rng: Rng, hashSeed: hashSeed, rc: rc, idx: idx, neighbors: neighbors,
    curve: curve, genLevel: genLevel, createState: createState, cloneState: cloneState,
    legalMoves: legalMoves, place: place, monsterAt: monsterAt, nextDice: nextDice, occupied: occupied
  };
  root.DiceDraftCore = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
