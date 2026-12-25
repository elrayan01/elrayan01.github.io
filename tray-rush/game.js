/* =====================================================================
 * Tray Rush  -  game.js  (part A: constants, utils, audio, art, levels)
 * ---------------------------------------------------------------------
 * Stacked tiles in flat 2D layers. Only uncovered tiles can be tapped.
 * A tapped tile flies to the 7-slot tray. Three of a kind clear.
 * A full tray with no clear ends the run. Clear the board to win.
 * ===================================================================== */
(function () {
'use strict';

var SAVE_KEY = 'trayrush.v1';
var TRAY_CAP = 7;
var LAST_LEVEL = 40;

var TYPES = [
  { id: 'star',     name: 'Star',     c1: '#ffc247', c2: '#e08a00', ink: '#4a2a00' },
  { id: 'ring',     name: 'Ring',     c1: '#57dcff', c2: '#0a94c6', ink: '#06333f' },
  { id: 'diamond',  name: 'Diamond',  c1: '#ff7ab4', c2: '#c22a6c', ink: '#4d0026' },
  { id: 'triangle', name: 'Triangle', c1: '#a6ec63', c2: '#4d9c14', ink: '#1d3a00' },
  { id: 'square',   name: 'Square',   c1: '#b9a2ff', c2: '#6b45dd', ink: '#241056' },
  { id: 'hex',      name: 'Hexagon',  c1: '#ffa062', c2: '#d4500a', ink: '#4a1a00' },
  { id: 'heart',    name: 'Heart',    c1: '#ff6b6b', c2: '#c81c1c', ink: '#4a0000' },
  { id: 'drop',     name: 'Droplet',  c1: '#4fe3bb', c2: '#068a68', ink: '#00352a' },
  { id: 'bolt',     name: 'Bolt',     c1: '#6f8cff', c2: '#2a44cc', ink: '#ffffff' },
  { id: 'flower',   name: 'Flower',   c1: '#d78bff', c2: '#8f2fd0', ink: '#ffffff' }
];

/* ------------------------------------------------------------------ */
/* small helpers                                                       */
/* ------------------------------------------------------------------ */
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
function easeOutQuad(t) { return 1 - (1 - t) * (1 - t); }
function easeInQuad(t) { return t * t; }

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle(arr, rng) {
  for (var i = arr.length - 1; i > 0; i--) {
    var j = Math.floor(rng() * (i + 1));
    var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
  }
  return arr;
}
function font(px, weight) {
  return (weight || 700) + ' ' + Math.max(8, Math.round(px)) +
    'px "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
}
function roundRect(g, x, y, w, h, r) {
  r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  g.beginPath();
  g.moveTo(x + r, y);
  g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y);
  g.closePath();
}

/* ------------------------------------------------------------------ */
/* saved progress                                                      */
/* ------------------------------------------------------------------ */
var save = { level: 1, best: 0, muted: false };

function loadSave() {
  try {
    var raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return;
    var o = JSON.parse(raw);
    if (!o || typeof o !== 'object') return;
    if (typeof o.level === 'number' && isFinite(o.level)) save.level = clamp(Math.round(o.level), 1, LAST_LEVEL);
    if (typeof o.best === 'number' && isFinite(o.best)) save.best = clamp(Math.round(o.best), 0, LAST_LEVEL);
    save.muted = !!o.muted;
  } catch (e) { /* storage can be blocked: the game still plays */ }
}
function writeSave() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      level: save.level, best: save.best, muted: save.muted
    }));
  } catch (e) { /* ignore */ }
}

/* ------------------------------------------------------------------ */
/* audio: everything synthesised, no files                             */
/* ------------------------------------------------------------------ */
var Audio = {
  ctx: null, master: null, muted: false, ready: false,

  unlock: function () {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') { try { this.ctx.resume(); } catch (e) {} }
      return;
    }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      this.ready = true;
    } catch (e) { this.ctx = null; }
  },
  suspend: function () {
    if (this.ctx && this.ctx.state === 'running') { try { this.ctx.suspend(); } catch (e) {} }
  },
  resume: function () {
    if (this.ctx && !this.muted && this.ctx.state === 'suspended') { try { this.ctx.resume(); } catch (e) {} }
  },
  setMuted: function (m) {
    this.muted = !!m;
    if (this.master) {
      var t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.5, t, 0.02);
    }
    if (this.muted) this.suspend(); else this.resume();
  },
  tone: function (opt) {
    if (!this.ready || this.muted || !this.ctx) return;
    var t0 = this.ctx.currentTime + (opt.delay || 0);
    var dur = opt.dur || 0.12;
    var o = this.ctx.createOscillator();
    var g = this.ctx.createGain();
    o.type = opt.type || 'triangle';
    o.frequency.setValueAtTime(opt.f0, t0);
    if (opt.f1 && opt.f1 !== opt.f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, opt.f1), t0 + dur);
    var peak = opt.gain == null ? 0.12 : opt.gain;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + Math.min(0.02, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(this.master);
    o.start(t0); o.stop(t0 + dur + 0.02);
  },
  noise: function (opt) {
    if (!this.ready || this.muted || !this.ctx) return;
    var dur = opt.dur || 0.08;
    var n = Math.floor(this.ctx.sampleRate * dur);
    if (n < 1) return;
    var buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    var src = this.ctx.createBufferSource();
    src.buffer = buf;
    var f = this.ctx.createBiquadFilter();
    f.type = opt.filter || 'bandpass';
    f.frequency.value = opt.freq || 1800;
    f.Q.value = opt.q || 0.9;
    var g = this.ctx.createGain();
    g.gain.value = opt.gain == null ? 0.18 : opt.gain;
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(this.ctx.currentTime + (opt.delay || 0));
  },

  pick: function () {
    this.tone({ f0: 620, f1: 900, dur: 0.07, type: 'triangle', gain: 0.1 });
    this.noise({ dur: 0.05, freq: 2600, gain: 0.05 });
  },
  land: function () {
    this.tone({ f0: 240, f1: 170, dur: 0.09, type: 'sine', gain: 0.13 });
    this.noise({ dur: 0.045, freq: 1400, gain: 0.07 });
  },
  clear: function () {
    var self = this;
    [523, 659, 784].forEach(function (f, i) {
      self.tone({ f0: f, f1: f * 1.01, dur: 0.16, type: 'triangle', gain: 0.11, delay: i * 0.055 });
    });
    this.noise({ dur: 0.22, freq: 3200, gain: 0.06, delay: 0.02 });
  },
  win: function () {
    var self = this;
    [523, 659, 784, 1047].forEach(function (f, i) {
      self.tone({ f0: f, dur: 0.3, type: 'triangle', gain: 0.12, delay: i * 0.1 });
    });
  },
  lose: function () {
    var self = this;
    [392, 311, 233].forEach(function (f, i) {
      self.tone({ f0: f, f1: f * 0.94, dur: 0.3, type: 'sawtooth', gain: 0.09, delay: i * 0.11 });
    });
  },
  warn: function () {
    this.tone({ f0: 130, f1: 96, dur: 0.16, type: 'sine', gain: 0.14 });
  },
  click: function () {
    this.tone({ f0: 440, f1: 560, dur: 0.05, type: 'square', gain: 0.05 });
  },
  blocked: function () {
    this.tone({ f0: 150, f1: 120, dur: 0.08, type: 'sine', gain: 0.08 });
  }
};

/* ------------------------------------------------------------------ */
/* tile art: pre-rendered per (type, size)                             */
/* ------------------------------------------------------------------ */
var spriteCache = {};

function drawSymbol(g, T, cx, cy, r) {
  g.save();
  g.translate(cx, cy);
  g.fillStyle = T.ink;
  g.strokeStyle = T.ink;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  var i, a, x, y;
  switch (T.id) {
    case 'star':
      g.beginPath();
      for (i = 0; i < 10; i++) {
        a = -Math.PI / 2 + i * Math.PI / 5;
        var rad = (i % 2 === 0) ? r * 1.05 : r * 0.45;
        x = Math.cos(a) * rad; y = Math.sin(a) * rad;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.closePath(); g.fill();
      break;
    case 'ring':
      g.lineWidth = r * 0.4;
      g.beginPath(); g.arc(0, 0, r * 0.74, 0, Math.PI * 2); g.stroke();
      break;
    case 'diamond':
      g.beginPath();
      g.moveTo(0, -r); g.lineTo(r * 0.8, 0); g.lineTo(0, r); g.lineTo(-r * 0.8, 0);
      g.closePath(); g.fill();
      break;
    case 'triangle':
      g.beginPath();
      g.moveTo(0, -r * 0.92); g.lineTo(r * 0.88, r * 0.64); g.lineTo(-r * 0.88, r * 0.64);
      g.closePath(); g.fill();
      break;
    case 'square':
      roundRect(g, -r * 0.82, -r * 0.82, r * 1.64, r * 1.64, r * 0.24);
      g.fill();
      break;
    case 'hex':
      g.beginPath();
      for (i = 0; i < 6; i++) {
        a = -Math.PI / 2 + i * Math.PI / 3;
        x = Math.cos(a) * r * 0.95; y = Math.sin(a) * r * 0.95;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.closePath(); g.fill();
      break;
    case 'heart':
      g.beginPath();
      var s = r * 0.88;
      g.moveTo(0, s * 0.9);
      g.bezierCurveTo(-s * 1.3, s * 0.08, -s * 0.64, -s * 1.0, 0, -s * 0.36);
      g.bezierCurveTo(s * 0.64, -s * 1.0, s * 1.3, s * 0.08, 0, s * 0.9);
      g.closePath(); g.fill();
      break;
    case 'drop':
      g.beginPath();
      g.moveTo(0, -r * 1.0);
      g.bezierCurveTo(r * 0.74, -r * 0.16, r * 0.8, r * 0.52, 0, r * 0.94);
      g.bezierCurveTo(-r * 0.8, r * 0.52, -r * 0.74, -r * 0.16, 0, -r * 1.0);
      g.closePath(); g.fill();
      break;
    case 'bolt':
      g.beginPath();
      g.moveTo(r * 0.2, -r);
      g.lineTo(-r * 0.62, r * 0.1);
      g.lineTo(-r * 0.06, r * 0.1);
      g.lineTo(-r * 0.2, r);
      g.lineTo(r * 0.62, -r * 0.14);
      g.lineTo(r * 0.04, -r * 0.14);
      g.closePath(); g.fill();
      break;
    case 'flower':
      for (i = 0; i < 5; i++) {
        a = -Math.PI / 2 + i * Math.PI * 2 / 5;
        g.beginPath();
        g.arc(Math.cos(a) * r * 0.54, Math.sin(a) * r * 0.54, r * 0.42, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = T.c1;
      g.beginPath(); g.arc(0, 0, r * 0.28, 0, Math.PI * 2); g.fill();
      break;
  }
  g.restore();
}

/* size = tile edge in device-independent px. Sprite is size x size*1.1
 * so the drop shadow of a tile can fall on the tile below it. */
function tileSprite(typeIndex, size, dim) {
  var S = Math.max(10, Math.round(size));
  var key = typeIndex + '|' + S + '|' + (dim ? 1 : 0);
  var hit = spriteCache[key];
  if (hit) return hit;

  var c = document.createElement('canvas');
  c.width = S;
  c.height = Math.ceil(S * 1.1);
  var g = c.getContext('2d');
  var T = TYPES[typeIndex] || TYPES[0];
  if (!TYPES[typeIndex]) typeIndex = 0;

  /* drop shadow */
  g.fillStyle = 'rgba(5,3,14,0.42)';
  roundRect(g, S * 0.035, S * 0.075, S * 0.95, S * 0.95, S * 0.2);
  g.fill();

  /* face */
  var grd = g.createLinearGradient(0, 0, S * 0.25, S);
  grd.addColorStop(0, T.c1);
  grd.addColorStop(1, T.c2);
  roundRect(g, 0.5, 0.5, S - 1, S - 1, S * 0.2);
  g.fillStyle = grd;
  g.fill();

  /* gloss along the top */
  var gl = g.createLinearGradient(0, 0, 0, S * 0.52);
  gl.addColorStop(0, 'rgba(255,255,255,0.34)');
  gl.addColorStop(1, 'rgba(255,255,255,0)');
  roundRect(g, S * 0.09, S * 0.06, S * 0.82, S * 0.44, S * 0.16);
  g.fillStyle = gl;
  g.fill();

  /* inner rim */
  roundRect(g, 0.5, 0.5, S - 1, S - 1, S * 0.2);
  g.strokeStyle = 'rgba(255,255,255,0.5)';
  g.lineWidth = Math.max(1, S * 0.025);
  g.stroke();

  drawSymbol(g, T, S * 0.5, S * 0.5, S * 0.24);

  if (dim) {
    roundRect(g, 0.5, 0.5, S - 1, S - 1, S * 0.2);
    g.fillStyle = 'rgba(13,10,32,0.33)';
    g.fill();
  }

  spriteCache[key] = c;
  return c;
}
function clearSpriteCache() { spriteCache = {}; }

/* ------------------------------------------------------------------ */
/* level generation                                                    */
/* ------------------------------------------------------------------ */
function levelParams(level) {
  var L = Math.max(1, level);
  var triples = Math.min(26, 5 + Math.round((L - 1) * 0.68));
  var types = Math.min(10, 3 + Math.floor((L - 1) / 3));
  if (types > triples) types = triples;
  var layers = Math.min(6, 1 + Math.floor(L / 5));
  var win = Math.min(7, 3 + Math.floor(L / 6));
  var tight = Math.min(1, (L - 1) / 26);
  return {
    level: L, triples: triples, types: types, layers: layers,
    win: win, tight: tight, n: triples * 3
  };
}

/* Build the geometry, then a valid peel order, then assign types so that
 * every triple's three tiles sit inside a window of `win` peel steps.
 * Consequence: playing the peel order never holds more than win-1 tiles,
 * so every generated board is solvable. */
function buildLevel(level, aspect, seed) {
  var p = levelParams(level);
  var rng = mulberry32(seed >>> 0);
  var n = p.n, L = p.layers, i, j;

  /* tiles per layer, bottom heavy */
  var wsum = 0, weights = [];
  for (i = 0; i < L; i++) { weights[i] = Math.pow(0.66, i); wsum += weights[i]; }
  var counts = [], used = 0;
  for (i = 0; i < L; i++) {
    counts[i] = Math.max(1, Math.round(n * weights[i] / wsum));
    used += counts[i];
  }
  var guard = 0;
  while (used !== n && guard++ < 400) {
    if (used < n) { counts[0]++; used++; }
    else {
      var bi = -1, bv = 1;
      for (i = 0; i < L; i++) if (counts[i] > bv) { bv = counts[i]; bi = i; }
      if (bi < 0) break;
      counts[bi]--; used--;
    }
  }

  /* region per layer: a centred blob, looser on early levels */
  var tiles = [];
  var cols0 = 0, rows0 = 0;
  for (i = 0; i < L; i++) {
    var c = counts[i];
    var loose = 1 + 0.46 * (1 - p.tight) * (i === 0 ? 1 : 0.55);
    var area = c * loose;
    var cols = Math.max(1, Math.round(Math.sqrt(area * aspect)));
    var rows = Math.max(1, Math.round(Math.sqrt(area / aspect)));
    while (cols * rows < c) { if (cols <= rows) cols++; else rows++; }
    if (i === 0) { cols0 = cols; rows0 = rows; }

    var cells = [];
    var cx = (cols - 1) / 2, cy = (rows - 1) / 2;
    for (var yy = 0; yy < rows; yy++) {
      for (var xx = 0; xx < cols; xx++) {
        var d = Math.sqrt(Math.pow(xx - cx, 2) + Math.pow(yy - cy, 2)) + rng() * 0.75;
        cells.push({ x: xx, y: yy, d: d });
      }
    }
    cells.sort(function (a, b) { return a.d - b.d; });
    var take = cells.slice(0, Math.min(c, cells.length));

    /* half-tile offset on alternate layers so the tile below peeks out */
    var off = (i % 2) ? 0.5 : 0;
    var ox = -(cols - 1) / 2 + off;
    var oy = -(rows - 1) / 2 + off;
    for (j = 0; j < take.length; j++) {
      tiles.push({ x: take[j].x + ox, y: take[j].y + oy, layer: i, type: -1 });
    }
  }

  /* normalise to a 0-based box */
  var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (i = 0; i < tiles.length; i++) {
    minX = Math.min(minX, tiles[i].x); minY = Math.min(minY, tiles[i].y);
    maxX = Math.max(maxX, tiles[i].x + 1); maxY = Math.max(maxY, tiles[i].y + 1);
  }
  for (i = 0; i < tiles.length; i++) {
    tiles[i].x -= minX; tiles[i].y -= minY;
    tiles[i].id = i;
  }
  var extW = maxX - minX, extH = maxY - minY;

  /* peel order: repeatedly take a tile that nothing covers any more */
  var alive = [];
  for (i = 0; i < tiles.length; i++) alive.push(i);
  var peel = [];
  function overlaps(a, b) {
    return (Math.min(a.x + 1, b.x + 1) - Math.max(a.x, b.x) > 0.02) &&
           (Math.min(a.y + 1, b.y + 1) - Math.max(a.y, b.y) > 0.02);
  }
  function coveredIn(idx, pool) {
    var a = tiles[idx];
    for (var k = 0; k < pool.length; k++) {
      var b = tiles[pool[k]];
      if (b.layer > a.layer && overlaps(a, b)) return true;
    }
    return false;
  }
  while (alive.length) {
    var free = [];
    for (i = 0; i < alive.length; i++) if (!coveredIn(alive[i], alive)) free.push(alive[i]);
    if (!free.length) break;
    /* bias toward the top of the stack so the pile peels naturally */
    free.sort(function (a, b) {
      var d = tiles[b].layer - tiles[a].layer;
      return d !== 0 ? d : (rng() - 0.5);
    });
    var pick = free[Math.floor(rng() * Math.min(free.length, 3))];
    peel.push(pick);
    alive.splice(alive.indexOf(pick), 1);
  }
  /* anything unreachable (should not happen) still needs a slot */
  if (peel.length < tiles.length) {
    for (i = 0; i < tiles.length; i++) if (peel.indexOf(i) < 0) peel.push(i);
  }

  /* Assign types. Every triple's three tiles stay inside a window of
   * `win` peel steps, so a player following the peel order never holds
   * more than win-1 tiles and the board is always solvable. A triple that
   * is about to fall out of its window is filled first, so no triple can
   * ever starve. If anything about that fails, a plain consecutive
   * assignment (span 2) is used instead. */
  function typeSlots() {
    var a = [];
    for (var s = 0; s < p.triples; s++) a.push(s % p.types);
    return shuffle(a, rng);
  }
  function assignWindowed() {
    var slots = typeSlots();
    var open = [], next = 0, out = [];
    for (var pos = 0; pos < peel.length; pos++) {
      /* A triple started at p must be finished by p+win-1. If the slots
       * left before that deadline are only just enough for the tiles it
       * still needs, it has to be filled right now. */
      var urgent = null, deficit = -99, i;
      for (i = 0; i < open.length; i++) {
        var o = open[i];
        if (o.pos.length >= 3) continue;
        var remaining = o.pos[0] + p.win - pos;
        var needed = 3 - o.pos.length;
        if (needed >= remaining) {
          var d = needed - remaining;
          if (d > deficit) { deficit = d; urgent = o; }
        }
      }
      var use = urgent;
      if (!use) {
        var cand = [];
        for (i = 0; i < open.length; i++) if (open[i].pos.length < 3) cand.push(open[i]);
        var canStart = (next < slots.length) && (open.length < p.win);
        if (cand.length && (!canStart || rng() < 0.62)) {
          cand.sort(function (a, b) { return (b.pos.length - a.pos.length) || (rng() - 0.5); });
          use = cand[0];
        } else if (canStart) {
          use = { t: slots[next++], pos: [] };
          open.push(use);
        } else if (cand.length) {
          use = cand[0];
        } else {
          return null;
        }
      }
      out[pos] = use.t;
      use.pos.push(pos);
      if (use.pos.length === 3) open.splice(open.indexOf(use), 1);
    }
    if (open.length) return null;
    return out;
  }
  function assignConsecutive() {
    var slots = typeSlots();
    var out = [];
    for (var pos = 0; pos < peel.length; pos++) out[pos] = slots[Math.floor(pos / 3) % slots.length];
    return out;
  }
  function assignValid(assign) {
    if (!assign || assign.length !== peel.length) return false;
    var c = {}, k;
    for (var i = 0; i < assign.length; i++) {
      var ty = assign[i];
      if (!(ty >= 0 && ty < p.types)) return false;
      c[ty] = (c[ty] || 0) + 1;
    }
    for (k in c) if (c[k] % 3 !== 0) return false;
    return true;
  }
  /* Replays the peel order against the tray. This is the property that
   * makes every board solvable, so it is checked, not assumed. */
  function trayOk(assign) {
    var counts = {}, size = 0, max = 0;
    for (var i = 0; i < assign.length; i++) {
      var ty = assign[i];
      counts[ty] = (counts[ty] || 0) + 1;
      size++;
      if (counts[ty] >= 3) { counts[ty] -= 3; size -= 3; }
      if (size > max) max = size;
    }
    return max <= TRAY_CAP - 1;
  }
  function applyAssign(assign) {
    for (var k = 0; k < peel.length; k++) tiles[peel[k]].type = assign[k];
  }

  var assign = assignWindowed();
  if (!assignValid(assign) || !trayOk(assign)) assign = assignConsecutive();
  if (!assignValid(assign) || !trayOk(assign)) {
    /* last resort: plain cyclic types, still multiples of three */
    assign = [];
    for (var q = 0; q < peel.length; q++) assign.push(q % p.types);
  }
  applyAssign(assign);

  return {
    level: level, extW: extW, extH: extH, tiles: tiles, peel: peel,
    params: p, seed: seed, cols0: cols0, rows0: rows0
  };
}
/* =====================================================================
 * part B: screen layout, game state, input, simulation
 * ===================================================================== */

var canvas = document.getElementById('game');
var ctx = canvas.getContext('2d');
var W = 640, H = 480, dpr = 1;

var L = {
  pad: 10, hudH: 44, hud: null, board: null, tray: null,
  tile: 40, tileR: 40, slot: 40, slotGap: 4, trayLabelH: 14,
  ox: 0, oy: 0
};

var ui = { hot: [] };
function hot(id, x, y, w, h) { ui.hot.push({ id: id, x: x, y: y, w: w, h: h }); }

var game = {
  state: 'boot',
  level: 1,
  board: null,
  tray: [],
  fx: [],
  parts: [],
  drawOrder: [],
  moves: 0,
  time: 0,
  trayShake: 0,
  screenShake: 0,
  boot: 0,
  bootDone: false,
  completed: 0,
  lastAd: -1e9,
  toast: null,
  winAt: 0,
  loseAt: 0,
  p45: false,
  p80: false
};

var pauseReasons = {};

/* ------------------------------------------------------------------ */
/* layout                                                              */
/* ------------------------------------------------------------------ */
function computeLayout() {
  var pad = clamp(6, Math.min(W, H) * 0.023, 14);
  L.pad = pad;
  L.hudH = clamp(34, H * 0.098, 52);
  L.hud = { x: pad, y: pad * 0.55, w: W - pad * 2, h: L.hudH };

  var trayH = clamp(62, H * 0.185, 106);
  L.tray = { x: pad, y: H - pad * 0.55 - trayH, w: W - pad * 2, h: trayH };

  var by = L.hud.y + L.hudH + pad * 0.55;
  var bh = L.tray.y - pad * 0.8 - by;
  L.board = { x: pad, y: by, w: W - pad * 2, h: Math.max(80, bh) };

  L.trayLabelH = clamp(12, trayH * 0.23, 17);

  var extW = game.board ? game.board.extW : 8;
  var extH = game.board ? game.board.extH : 6;
  var fit = Math.min(L.board.w / extW, L.board.h / extH);
  L.tile = Math.max(14, fit * 0.985);
  /* drawn a hair smaller than the lattice cell so neighbours keep a seam */
  L.tileR = Math.max(10, Math.round(L.tile * 0.955));
  L.ox = L.board.x + (L.board.w - extW * L.tile) / 2;
  L.oy = L.board.y + (L.board.h - extH * L.tile) / 2;

  var gap = clamp(3, W * 0.008, 7);
  var labelH = L.trayLabelH;
  var innerH = trayH - labelH - 12;
  var slotW = (L.tray.w - pad * 1.4 - gap * (TRAY_CAP - 1)) / TRAY_CAP;
  L.slot = Math.max(16, Math.min(slotW, innerH, L.tile * 0.95));
  L.slotGap = gap;
}

function slotPos(i) {
  var n = TRAY_CAP;
  var gw = n * L.slot + (n - 1) * L.slotGap;
  var x0 = L.tray.x + (L.tray.w - gw) / 2 + L.slot / 2;
  var innerH = L.tray.h - L.trayLabelH - 12;
  var y0 = L.tray.y + L.trayLabelH + 6 + innerH / 2;
  return { x: x0 + i * (L.slot + L.slotGap), y: y0 };
}
function trayScale() { return (L.slot * 0.95) / L.tileR; }

function layoutBoardTiles() {
  if (!game.board) return;
  var T = L.tile;
  for (var i = 0; i < game.board.tiles.length; i++) {
    var t = game.board.tiles[i];
    if (t.state === 'board') {
      t.px = L.ox + (t.x + 0.5) * T;
      t.py = L.oy + (t.y + 0.5) * T;
      t.sc = 1;
    }
  }
  sortDrawOrder();
}

function sortDrawOrder() {
  if (!game.board) { game.drawOrder = []; return; }
  game.drawOrder = game.board.tiles.filter(function (t) { return t.state === 'board'; });
  game.drawOrder.sort(function (a, b) {
    if (a.layer !== b.layer) return a.layer - b.layer;
    if (Math.abs(a.y - b.y) > 0.01) return a.y - b.y;
    return a.x - b.x;
  });
}

function resize() {
  var rect = canvas.getBoundingClientRect();
  W = Math.max(200, Math.round(rect.width || window.innerWidth));
  H = Math.max(200, Math.round(rect.height || window.innerHeight));
  dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  computeLayout();
  clearSpriteCache();
  layoutBoardTiles();
  for (var i = 0; i < game.tray.length; i++) {
    var t = game.tray[i];
    if (t.state === 'tray') { var p = slotPos(i); t.px = p.x; t.py = p.y; t.sc = trayScale(); }
  }
}

/* ------------------------------------------------------------------ */
/* board helpers                                                       */
/* ------------------------------------------------------------------ */
function overlaps(a, b) {
  return (Math.min(a.x + 1, b.x + 1) - Math.max(a.x, b.x) > 0.02) &&
         (Math.min(a.y + 1, b.y + 1) - Math.max(a.y, b.y) > 0.02);
}

function recomputeCovered() {
  var live = [];
  for (var i = 0; i < game.board.tiles.length; i++) {
    if (game.board.tiles[i].state === 'board') live.push(game.board.tiles[i]);
  }
  for (var a = 0; a < live.length; a++) {
    var t = live[a], cov = false;
    for (var b = 0; b < live.length; b++) {
      var o = live[b];
      if (o === t || o.layer <= t.layer) continue;
      if (overlaps(t, o)) { cov = true; break; }
    }
    if (t.covered && !cov) t.flash = 1;      /* just uncovered */
    t.covered = cov;
  }
  sortDrawOrder();
}

function blockersOf(tile) {
  var out = [];
  for (var i = 0; i < game.board.tiles.length; i++) {
    var o = game.board.tiles[i];
    if (o.state !== 'board') continue;
    if (o.layer > tile.layer && overlaps(tile, o)) out.push(o);
  }
  return out;
}

function tilesLeft() {
  if (!game.board) return 0;
  var n = 0;
  for (var i = 0; i < game.board.tiles.length; i++) {
    var s = game.board.tiles[i].state;
    if (s === 'board' || s === 'fly' || s === 'tray') n++;
  }
  return n;
}

/* ------------------------------------------------------------------ */
/* level flow                                                          */
/* ------------------------------------------------------------------ */
function levelSeed(level, bucket) {
  return ((level * 7919) ^ (Math.round(bucket * 10) * 104729) ^ 0x5f3a1) >>> 0;
}

function startLevel(level) {
  game.level = clamp(level, 1, LAST_LEVEL);
  /* the board rect decides the shape of the pile, so settle the layout
   * first: a level started right after a resize must not use the old one */
  computeLayout();
  var aspect = L.board.w / Math.max(1, L.board.h);
  var bucket = clamp(Math.round(aspect * 2) / 2, 0.5, 2.5);
  var data = buildLevel(game.level, bucket, levelSeed(game.level, bucket));

  game.board = { level: data.level, extW: data.extW, extH: data.extH, tiles: [], peel: data.peel, params: data.params };
  for (var i = 0; i < data.tiles.length; i++) {
    var d = data.tiles[i];
    game.board.tiles.push({
      id: d.id, x: d.x, y: d.y, layer: d.layer, type: d.type,
      covered: false, state: 'board',
      px: 0, py: 0, sc: 1, a: 1, rot: 0,
      flash: 0, shake: 0,
      ft: 0, fdur: 0.26, sx: 0, sy: 0, ssc: 1, srot: 0, lift: 40, landed: false
    });
  }
  game.tray = [];
  game.fx = [];
  game.parts = [];
  game.moves = 0;
  game.time = 0;
  game.trayShake = 0;
  game.screenShake = 0;
  pauseReasons = {};
  computeLayout();
  clearSpriteCache();
  recomputeCovered();
  layoutBoardTiles();
  setState('play');
  GamePixAdapter.gameplayStarted();
  save.level = game.level;
  writeSave();
}

function setState(s) {
  game.state = s;
  ui.hot = [];
}

function winLevel() {
  if (game.state !== 'play') return;
  setState('win');
  game.winAt = 0;
  save.best = Math.max(save.best, game.level);
  save.level = Math.min(LAST_LEVEL, game.level + 1);
  writeSave();
  Audio.win();
  GamePixAdapter.happyMoment('level_complete');
  confetti();
}

function loseLevel() {
  if (game.state !== 'play') return;
  setState('lose');
  game.loseAt = 0;
  game.screenShake = 1;
  Audio.lose();
  GamePixAdapter.sadMoment('game_over');
}

function nextLevel() {
  var from = game.level;
  var to = from >= LAST_LEVEL ? 1 : from + 1;
  var now = (window.performance && performance.now) ? performance.now() : Date.now();
  /* Between levels only, never on the first clear of a session, and at
   * most once a minute. */
  var wantAd = game.completed >= 1 && (now - game.lastAd) > 60000;
  game.completed++;
  if (!wantAd) { startLevel(to); return; }
  game.lastAd = now;
  setState('ad');
  GamePixAdapter.adBreak('level_complete', function () {
    startLevel(to);
  });
}

/* ------------------------------------------------------------------ */
/* play actions                                                        */
/* ------------------------------------------------------------------ */
function pickTile(t) {
  if (game.state !== 'play') return;
  if (!t || t.state !== 'board') return;

  if (t.covered) {
    t.shake = 0.4;
    var bl = blockersOf(t);
    for (var i = 0; i < bl.length; i++) bl[i].flash = Math.max(bl[i].flash, 0.85);
    Audio.blocked();
    return;
  }
  if (game.tray.length >= TRAY_CAP) return;

  t.state = 'fly';
  t.ft = 0;
  t.fdur = 0.26;
  t.sx = t.px; t.sy = t.py; t.ssc = 1; t.srot = 0;
  t.lift = clamp(L.tile * 0.95, 26, 96);
  t.landed = false;
  game.tray.push(t);
  game.moves++;
  recomputeCovered();
  Audio.pick();
  if (game.tray.length === 6) { game.trayShake = 0.45; Audio.warn(); }
}

function anyFlying() {
  for (var i = 0; i < game.tray.length; i++) if (game.tray[i].state === 'fly') return true;
  return false;
}

function resolveLanding(t) {
  var same = [];
  for (var i = 0; i < game.tray.length; i++) {
    var o = game.tray[i];
    if (o.type === t.type && o.landed) same.push(o);
  }
  if (same.length >= 3) {
    clearTriple([same[0], same[1], same[2]]);
    return;
  }
  /* Only judge a full tray once every tile has actually landed, so a tile
   * still in the air that completes a set can never lose the run. */
  if (game.tray.length >= TRAY_CAP && !anyFlying()) loseLevel();
}

function clearTriple(three) {
  Audio.clear();
  for (var i = 0; i < three.length; i++) {
    var t = three[i];
    var idx = game.tray.indexOf(t);
    if (idx >= 0) game.tray.splice(idx, 1);
    t.state = 'gone';
    game.fx.push({ kind: 'pop', x: t.px, y: t.py, size: L.tile * t.sc, type: t.type, t: 0, dur: 0.42 });
    for (var k = 0; k < 7; k++) {
      var ang = Math.random() * Math.PI * 2;
      var sp = 60 + Math.random() * 150;
      game.parts.push({
        x: t.px, y: t.py,
        vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 40,
        life: 0, max: 0.45 + Math.random() * 0.35,
        size: L.tile * (0.06 + Math.random() * 0.07),
        color: TYPES[t.type].c1, g: 520, shape: Math.random() < 0.4 ? 'rect' : 'dot'
      });
    }
  }
  game.trayShake = Math.max(game.trayShake, 0.3);
  if (tilesLeft() === 0) winLevel();
}

function confetti() {
  for (var i = 0; i < 70; i++) {
    game.parts.push({
      x: Math.random() * W, y: -20 - Math.random() * H * 0.4,
      vx: (Math.random() - 0.5) * 120, vy: 90 + Math.random() * 180,
      life: 0, max: 1.6 + Math.random() * 1.1,
      size: 4 + Math.random() * 5,
      color: TYPES[Math.floor(Math.random() * TYPES.length)].c1,
      g: 60, shape: Math.random() < 0.5 ? 'rect' : 'dot', spin: (Math.random() - 0.5) * 8, rot: Math.random() * 6
    });
  }
}

/* ------------------------------------------------------------------ */
/* update                                                             */
/* ------------------------------------------------------------------ */
function updateFx(dt) {
  var i, p;
  for (i = game.parts.length - 1; i >= 0; i--) {
    p = game.parts[i];
    p.life += dt;
    if (p.life >= p.max) { game.parts.splice(i, 1); continue; }
    p.vy += p.g * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.rot != null) p.rot += p.spin * dt;
  }
  for (i = game.fx.length - 1; i >= 0; i--) {
    p = game.fx[i];
    p.t += dt;
    if (p.t >= p.dur) game.fx.splice(i, 1);
  }
  if (game.trayShake > 0) game.trayShake = Math.max(0, game.trayShake - dt * 2.2);
  if (game.screenShake > 0) game.screenShake = Math.max(0, game.screenShake - dt * 1.8);
  if (game.toast) { game.toast.t -= dt; if (game.toast.t <= 0) game.toast = null; }
  for (i = 0; i < game.drawOrder.length; i++) {
    var t = game.drawOrder[i];
    if (t.flash > 0) t.flash = Math.max(0, t.flash - dt * 2.6);
    if (t.shake > 0) t.shake = Math.max(0, t.shake - dt * 2.4);
  }
  if (game.state === 'win') game.winAt += dt;
  if (game.state === 'lose') game.loseAt += dt;
}

function updatePlay(dt) {
  game.time += dt;
  var i, t;
  var slotS = trayScale();
  for (i = 0; i < game.tray.length; i++) {
    t = game.tray[i];
    var tgt = slotPos(i);
    if (t.state === 'fly') {
      t.ft += dt;
      var p = clamp(t.ft / t.fdur, 0, 1);
      var e = easeOutCubic(p);
      t.px = lerp(t.sx, tgt.x, e);
      t.py = lerp(t.sy, tgt.y, e) - Math.sin(Math.PI * p) * t.lift;
      t.sc = lerp(t.ssc, slotS, e);
      t.rot = lerp(t.srot, 0, e);
      if (p >= 1) {
        t.state = 'tray';
        t.landed = true;
        t.px = tgt.x; t.py = tgt.y; t.sc = slotS;
        Audio.land();
        resolveLanding(t);
      }
    } else if (t.state === 'tray') {
      var k = Math.min(1, dt * 20);
      t.px += (tgt.x - t.px) * k;
      t.py += (tgt.y - t.py) * k;
      t.sc += (slotS - t.sc) * k;
    }
  }
}

function update(dt) {
  if (game.state === 'boot') {
    game.boot += dt;
    if (game.boot > 0.16 && !game.p45) { game.p45 = true; GamePixAdapter.loadingProgress(45); }
    if (game.boot > 0.34 && !game.p80) { game.p80 = true; GamePixAdapter.loadingProgress(80); }
    if (game.boot > 0.5 && !game.bootDone) {
      game.bootDone = true;
      GamePixAdapter.loadingCompleted();
      setState('menu');
    }
  }
  updateFx(dt);
  if (game.state === 'play') updatePlay(dt);
}

/* ------------------------------------------------------------------ */
/* input                                                              */
/* ------------------------------------------------------------------ */
function hitHot(x, y) {
  for (var i = ui.hot.length - 1; i >= 0; i--) {
    var b = ui.hot[i];
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b.id;
  }
  return null;
}

function hitTile(x, y) {
  var half = L.tile * 0.5;
  for (var i = game.drawOrder.length - 1; i >= 0; i--) {
    var t = game.drawOrder[i];
    if (t.state !== 'board') continue;
    if (x >= t.px - half && x <= t.px + half && y >= t.py - half && y <= t.py + half) return t;
  }
  return null;
}

function toggleMute() {
  save.muted = !save.muted;
  Audio.setMuted(save.muted);
  GamePixAdapter.setMuted(save.muted);
  writeSave();
  Audio.click();
}

function togglePause() {
  if (game.state === 'play') {
    pauseReasons.user = true;
    setState('pause');
    Audio.suspend();
    Audio.click();
  } else if (game.state === 'pause') {
    delete pauseReasons.user;
    delete pauseReasons.hidden;
    if (Object.keys(pauseReasons).length === 0) {
      setState('play');
      Audio.resume();
    }
    Audio.click();
  }
}

function onTap(x, y) {
  Audio.unlock();
  var id = hitHot(x, y);
  var st = game.state;

  if (st === 'menu') {
    if (id === 'play') {
      Audio.click();
      var lv = clamp(save.level, 1, LAST_LEVEL);
      startLevel(lv);
    } else if (id === 'how') { Audio.click(); setState('help'); }
    else if (id === 'mute') toggleMute();
    else if (id === 'restart1') { Audio.click(); startLevel(1); }
    return;
  }
  if (st === 'help') { Audio.click(); setState('menu'); return; }
  if (st === 'pause') {
    if (id === 'resume') togglePause();
    else if (id === 'replay') { Audio.click(); startLevel(game.level); }
    else if (id === 'menu') { Audio.click(); setState('menu'); }
    else if (id === 'mute2') toggleMute();
    return;
  }
  if (st === 'win') {
    if (game.winAt < 0.35) return;
    if (id === 'next') { Audio.click(); nextLevel(); }
    return;
  }
  if (st === 'lose') {
    if (game.loseAt < 0.4) return;
    if (id === 'retry') { Audio.click(); startLevel(game.level); }
    else if (id === 'menu2') { Audio.click(); setState('menu'); }
    return;
  }
  if (st === 'play') {
    if (id === 'mute') { toggleMute(); return; }
    if (id === 'pause') { togglePause(); return; }
    var t = hitTile(x, y);
    if (t) pickTile(t);
    return;
  }
}

function pointerXY(e) {
  var r = canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

if (window.PointerEvent) {
  canvas.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    var p = pointerXY(e);
    onTap(p.x, p.y);
  }, { passive: false });
} else {
  canvas.addEventListener('touchstart', function (e) {
    e.preventDefault();
    var tp = e.changedTouches[0];
    onTap(tp.clientX, tp.clientY);
  }, { passive: false });
  canvas.addEventListener('mousedown', function (e) {
    e.preventDefault();
    var p = pointerXY(e);
    onTap(p.x, p.y);
  });
}
canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

/* keyboard: desktop nicety only, the game never needs it */
window.addEventListener('keydown', function (e) {
  var k = e.key;
  if (k === 'm' || k === 'M') { toggleMute(); }
  else if (k === 'p' || k === 'P' || k === 'Escape') {
    if (game.state === 'play' || game.state === 'pause') togglePause();
  } else if ((k === ' ' || k === 'Enter') && game.state === 'menu') {
    startLevel(clamp(save.level, 1, LAST_LEVEL));
  }
});

/* ------------------------------------------------------------------ */
/* pause plumbing                                                     */
/* ------------------------------------------------------------------ */
function pauseGame(reason) {
  if (game.state !== 'play') return;
  pauseReasons[reason] = true;
  setState('pause');
  Audio.suspend();
}
function resumeGame(reason) {
  delete pauseReasons[reason];
  if (Object.keys(pauseReasons).length > 0) return;
  if (game.state !== 'pause') return;
  setState('play');
  Audio.resume();
}

document.addEventListener('visibilitychange', function () {
  if (document.hidden) pauseGame('hidden');
  else resumeGame('hidden');
});
GamePixAdapter.onPause(function () { pauseGame('sdk'); });
GamePixAdapter.onResume(function () { resumeGame('sdk'); });

window.addEventListener('resize', resize);
window.addEventListener('orientationchange', function () { setTimeout(resize, 120); });
/* =====================================================================
 * part C: rendering
 * ===================================================================== */

function text(str, x, y, size, color, align, weight, baseline) {
  ctx.font = font(size, weight || 700);
  ctx.fillStyle = color;
  ctx.textAlign = align || 'center';
  ctx.textBaseline = baseline || 'middle';
  ctx.fillText(str, x, y);
}

function drawTileAt(cx, cy, size, type, dim, alpha, rot, crisp) {
  var R = crisp ? Math.max(10, Math.round(size)) : L.tileR;
  var spr = tileSprite(type, R, dim);
  var scale = size / R;
  var w = R * scale, h = R * 1.1 * scale;
  ctx.save();
  if (alpha != null) ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  if (rot) ctx.rotate(rot);
  ctx.drawImage(spr, -w / 2, -size / 2, w, h);
  ctx.restore();
}

function drawBackground() {
  var g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#1b1640');
  g.addColorStop(0.48, '#141029');
  g.addColorStop(1, '#0a0816');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  var r1 = ctx.createRadialGradient(W * 0.5, H * 0.06, 0, W * 0.5, H * 0.06, Math.max(W, H) * 0.7);
  r1.addColorStop(0, 'rgba(122,92,255,0.20)');
  r1.addColorStop(1, 'rgba(122,92,255,0)');
  ctx.fillStyle = r1;
  ctx.fillRect(0, 0, W, H);

  var r2 = ctx.createRadialGradient(W * 0.86, H * 0.92, 0, W * 0.86, H * 0.92, Math.max(W, H) * 0.55);
  r2.addColorStop(0, 'rgba(255,140,60,0.10)');
  r2.addColorStop(1, 'rgba(255,140,60,0)');
  ctx.fillStyle = r2;
  ctx.fillRect(0, 0, W, H);
}

function drawButton(id, label, x, y, w, h, opts) {
  opts = opts || {};
  var primary = opts.primary !== false;
  var r = Math.min(h * 0.32, 18);
  ctx.save();
  if (primary) {
    ctx.save();
    ctx.shadowColor = 'rgba(240,150,0,0.45)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 5;
    roundRect(ctx, x, y, w, h, r);
    var g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#ffcb63');
    g.addColorStop(1, '#f09000');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
    roundRect(ctx, x, y, w, h, r);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    text(label, x + w / 2, y + h / 2 + 0.5, h * 0.4, '#3d2400', 'center', 800);
  } else {
    roundRect(ctx, x, y, w, h, r);
    ctx.fillStyle = 'rgba(255,255,255,0.085)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    text(label, x + w / 2, y + h / 2 + 0.5, h * 0.36, '#e9edff', 'center', 700);
  }
  ctx.restore();
  if (id) hot(id, x, y, w, h);
}

function iconButton(id, cx, cy, r, kind) {
  ctx.save();
  roundRect(ctx, cx - r, cy - r, r * 2, r * 2, r * 0.42);
  ctx.fillStyle = 'rgba(255,255,255,0.09)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();

  var s = r * 1.0;
  if (kind === 'sound') {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = save.muted ? '#ff9a9a' : '#dfe6ff';
    ctx.beginPath();
    ctx.moveTo(-s * 0.42, -s * 0.16);
    ctx.lineTo(-s * 0.14, -s * 0.16);
    ctx.lineTo(s * 0.12, -s * 0.44);
    ctx.lineTo(s * 0.12, s * 0.44);
    ctx.lineTo(-s * 0.14, s * 0.16);
    ctx.lineTo(-s * 0.42, s * 0.16);
    ctx.closePath();
    ctx.fill();
    ctx.lineCap = 'round';
    if (save.muted) {
      ctx.strokeStyle = '#ff9a9a';
      ctx.lineWidth = s * 0.12;
      ctx.beginPath(); ctx.moveTo(s * 0.26, -s * 0.2); ctx.lineTo(s * 0.56, s * 0.2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(s * 0.56, -s * 0.2); ctx.lineTo(s * 0.26, s * 0.2); ctx.stroke();
    } else {
      ctx.strokeStyle = '#dfe6ff';
      ctx.lineWidth = s * 0.1;
      ctx.beginPath(); ctx.arc(s * 0.14, 0, s * 0.3, -0.95, 0.95); ctx.stroke();
      ctx.beginPath(); ctx.arc(s * 0.14, 0, s * 0.54, -0.85, 0.85); ctx.stroke();
    }
    ctx.restore();
  } else if (kind === 'pause') {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#dfe6ff';
    roundRect(ctx, -s * 0.28, -s * 0.34, s * 0.2, s * 0.68, s * 0.07);
    ctx.fill();
    roundRect(ctx, s * 0.08, -s * 0.34, s * 0.2, s * 0.68, s * 0.07);
    ctx.fill();
    ctx.restore();
  }
  if (id) hot(id, cx - r * 1.25, cy - r * 1.25, r * 2.5, r * 2.5);
}

/* ------------------------------------------------------------------ */
/* in-game                                                             */
/* ------------------------------------------------------------------ */
function drawHud() {
  var h = L.hud, pad = L.pad;
  var pillH = h.h * 0.76;
  var pillW = clamp(74, W * 0.2, 118);
  var py = h.y + (h.h - pillH) / 2;

  roundRect(ctx, h.x, py, pillW, pillH, pillH * 0.36);
  ctx.fillStyle = 'rgba(255,255,255,0.09)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  var label = 'LEVEL ' + game.level;
  var lfs = pillH * 0.42;
  ctx.font = font(lfs, 800);
  var lw = ctx.measureText(label).width;
  if (lw > pillW - 12) lfs *= (pillW - 12) / lw;
  text(label, h.x + pillW / 2, py + pillH / 2 + 0.5, lfs, '#ffd07a', 'center', 800);

  var btnR = Math.min(h.h * 0.36, 18);
  var bx2 = h.x + h.w - btnR;
  var bx1 = bx2 - btnR * 2 - pad * 0.7;
  var cy = h.y + h.h / 2;
  iconButton('mute', bx1, cy, btnR, 'sound');
  iconButton('pause', bx2, cy, btnR, 'pause');

  var barX = h.x + pillW + pad * 0.9;
  var barW = bx1 - btnR - pad * 0.9 - barX;
  if (barW > 30) {
    var barH = Math.min(16, h.h * 0.4);
    var barY = cy - barH / 2;
    var total = game.board ? game.board.params.n : 1;
    var left = tilesLeft();
    var frac = clamp((total - left) / Math.max(1, total), 0, 1);
    roundRect(ctx, barX, barY, barW, barH, barH / 2);
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.fill();
    if (frac > 0.001) {
      ctx.save();
      roundRect(ctx, barX, barY, barW, barH, barH / 2);
      ctx.clip();
      var g = ctx.createLinearGradient(barX, 0, barX + barW, 0);
      g.addColorStop(0, '#5fe0a8');
      g.addColorStop(1, '#9ff06a');
      ctx.fillStyle = g;
      ctx.fillRect(barX, barY, barW * frac, barH);
      ctx.restore();
    }
    roundRect(ctx, barX, barY, barW, barH, barH / 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();
    text(left + ' left', barX + barW / 2, barY + barH / 2 + 0.5, Math.min(11, barH * 0.72), '#eef2ff', 'center', 700);
  }
}

function drawBoard() {
  var b = L.board;
  roundRect(ctx, b.x, b.y, b.w, b.h, 16);
  ctx.fillStyle = 'rgba(255,255,255,0.022)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  ctx.lineWidth = 1;
  ctx.stroke();

  var i, t;
  for (i = 0; i < game.drawOrder.length; i++) {
    t = game.drawOrder[i];
    if (t.state !== 'board') continue;
    var ox = 0, oy = 0;
    if (t.shake > 0) ox = Math.sin(t.shake * 46) * t.shake * L.tile * 0.16;
    var sz = L.tileR * t.sc;
    drawTileAt(t.px + ox, t.py + oy, sz, t.type, t.covered, 1, 0, true);
    if (t.flash > 0.01) {
      ctx.save();
      ctx.globalAlpha = clamp(t.flash, 0, 1) * 0.95;
      roundRect(ctx, t.px + ox - sz / 2, t.py + oy - sz / 2, sz, sz, sz * 0.2);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1.6, sz * 0.06);
      ctx.stroke();
      ctx.restore();
    }
  }

  /* clearing pops */
  for (i = 0; i < game.fx.length; i++) {
    var f = game.fx[i];
    var p = clamp(f.t / f.dur, 0, 1);
    var sc = 1 + p * 0.55;
    var al = 1 - p;
    drawTileAt(f.x, f.y - p * 14, f.size * sc, f.type, false, al, 0, false);
    if (p < 0.5) {
      ctx.save();
      ctx.globalAlpha = (0.5 - p) * 1.1;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.size * (0.5 + p * 1.5), 0, Math.PI * 2);
      ctx.strokeStyle = TYPES[f.type].c1;
      ctx.lineWidth = Math.max(1.5, f.size * 0.07);
      ctx.stroke();
      ctx.restore();
    }
  }
}

function drawTray() {
  var tr = L.tray;
  var count = game.tray.length;
  var danger = count >= 6;
  var shake = 0;
  if (game.trayShake > 0) shake = Math.sin(game.trayShake * 40) * game.trayShake * 5;
  if (game.state === 'lose') shake = Math.sin(game.loseAt * 30) * Math.max(0, 6 - game.loseAt * 4);

  ctx.save();
  ctx.translate(shake, 0);

  roundRect(ctx, tr.x, tr.y, tr.w, tr.h, 16);
  var g = ctx.createLinearGradient(0, tr.y, 0, tr.y + tr.h);
  if (danger) {
    g.addColorStop(0, 'rgba(255,110,110,0.16)');
    g.addColorStop(1, 'rgba(120,20,40,0.30)');
  } else {
    g.addColorStop(0, 'rgba(255,255,255,0.07)');
    g.addColorStop(1, 'rgba(255,255,255,0.03)');
  }
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = danger ? 'rgba(255,140,140,0.65)' : 'rgba(255,255,255,0.13)';
  ctx.lineWidth = danger ? 1.8 : 1;
  ctx.stroke();

  var labelY = tr.y + L.trayLabelH * 0.5 + 4;
  text('TRAY', tr.x + 13, labelY, Math.min(11, L.trayLabelH * 0.86), danger ? '#ffb3b3' : '#9aa3c7', 'left', 800);
  text(count + ' / ' + TRAY_CAP, tr.x + tr.w - 13, labelY, Math.min(12, L.trayLabelH * 0.94),
    danger ? '#ff8f8f' : '#cdd5f2', 'right', 800);

  var i;
  for (i = 0; i < TRAY_CAP; i++) {
    var s = slotPos(i);
    roundRect(ctx, s.x - L.slot / 2, s.y - L.slot / 2, L.slot, L.slot, L.slot * 0.2);
    ctx.fillStyle = 'rgba(0,0,0,0.24)';
    ctx.fill();
    ctx.strokeStyle = danger && i === TRAY_CAP - 1 ? 'rgba(255,140,140,0.55)' : 'rgba(255,255,255,0.09)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.restore();

  /* tiles sit on top of the slots, unshaken so they read as physical */
  for (i = 0; i < game.tray.length; i++) {
    var t = game.tray[i];
    drawTileAt(t.px + shake * 0.4, t.py, L.tileR * t.sc, t.type, false, 1, t.rot || 0, t.state === 'tray');
  }
}

/* ------------------------------------------------------------------ */
/* menu / overlays                                                     */
/* ------------------------------------------------------------------ */
var DECOR = null;
function decorInit() {
  if (DECOR) return;
  DECOR = [];
  var rng = mulberry32(9182);
  for (var i = 0; i < 9; i++) {
    DECOR.push({
      x: rng(), y: rng(), s: 0.5 + rng() * 0.6,
      type: Math.floor(rng() * TYPES.length),
      rot: (rng() - 0.5) * 0.5,
      ph: rng() * 6.28, sp: 0.3 + rng() * 0.5
    });
  }
}

function drawDecor(time) {
  decorInit();
  var base = Math.min(W, H) * 0.13;
  for (var i = 0; i < DECOR.length; i++) {
    var d = DECOR[i];
    var x = d.x * W;
    var y = d.y * H + Math.sin(time * d.sp + d.ph) * 8;
    /* keep the middle band clear for text */
    if (y > H * 0.18 && y < H * 0.78 && x > W * 0.2 && x < W * 0.8) continue;
    drawTileAt(x, y, base * d.s, d.type, false, 0.13, d.rot + Math.sin(time * 0.4 + d.ph) * 0.08, false);
  }
}

function drawLoading() {
  var cx = W / 2;
  var t = clamp(game.boot / 0.5, 0, 1);
  var _ts = clamp(26, Math.min(W * 0.1, H * 0.12), 58);
  text('TRAY RUSH', cx, H * 0.42 - _ts * 0.55, _ts, '#ffffff', 'center', 800);
  text('TILE MATCH', cx, H * 0.42 + _ts * 0.55, _ts, '#f6c14f', 'center', 800);
  var bw = Math.min(W * 0.6, 320), bh = 10;
  var bx = cx - bw / 2, by = H * 0.56;
  roundRect(ctx, bx, by, bw, bh, bh / 2);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fill();
  roundRect(ctx, bx, by, bw * t, bh, bh / 2);
  ctx.fillStyle = '#ffb020';
  ctx.fill();
  text('Loading ' + Math.round(t * 100) + '%', cx, by + bh + 22, 13, '#9aa3c7', 'center', 700);
}

function drawMenuScene(time) {
  drawDecor(time);
  var cx = W / 2;
  var titleSize = clamp(30, Math.min(W * 0.11, H * 0.125), 60);
  var titleY = H * 0.235;

  ctx.save();
  var glow = ctx.createRadialGradient(cx, titleY, 0, cx, titleY, titleSize * 4);
  glow.addColorStop(0, 'rgba(255,176,32,0.16)');
  glow.addColorStop(1, 'rgba(255,176,32,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 5;
  var tg = ctx.createLinearGradient(0, titleY - titleSize * 0.6, 0, titleY + titleSize * 0.6);
  tg.addColorStop(0, '#fff6d8');
  tg.addColorStop(0.55, '#ffc247');
  tg.addColorStop(1, '#f08a00');
  ctx.font = font(titleSize, 900);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = tg;
  ctx.fillText('TRAY RUSH', cx, titleY - titleSize * 0.55);
  ctx.fillText('TILE MATCH', cx, titleY + titleSize * 0.55);
  ctx.restore();

  text('Match three. Clear the pile.', cx, titleY + titleSize * 1.55,
    clamp(11, titleSize * 0.3, 17), '#b9c1e2', 'center', 600);

  var pw = clamp(150, W * 0.44, 250);
  var ph = clamp(42, H * 0.112, 60);
  var playY = H * 0.475;
  drawButton('play', 'PLAY', cx - pw / 2, playY, pw, ph, { primary: true });

  var hh = ph * 0.74;
  drawButton('how', 'HOW TO PLAY', cx - pw / 2, playY + ph + clamp(8, H * 0.026, 16), pw, hh, { primary: false });

  var best = save.best > 0 ? ('Best: level ' + save.best) : 'No levels cleared yet';
  text(best, cx, H - clamp(30, H * 0.075, 54), clamp(11, W * 0.021, 14), '#8b93b8', 'center', 600);

  if (save.level > 1) {
    var lw = clamp(150, W * 0.42, 230);
    var lh = clamp(26, H * 0.062, 34);
    var ly = H - clamp(30, H * 0.075, 54) + clamp(16, H * 0.04, 26);
    if (ly + lh < H - 4) {
      roundRect(ctx, cx - lw / 2, ly - lh / 2, lw, lh, lh * 0.3);
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1;
      ctx.stroke();
      text('Start again at level 1', cx, ly, clamp(10, lh * 0.4, 13), '#a7b0d4', 'center', 700);
      hot('restart1', cx - lw / 2, ly - lh / 2, lw, lh);
    }
  }

  var mr = clamp(14, Math.min(W, H) * 0.036, 20);
  iconButton('mute', W - mr - L.pad, mr + L.pad * 0.6, mr, 'sound');
}

function panel(x, y, w, h) {
  roundRect(ctx, x, y, w, h, 20);
  var g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, 'rgba(38,32,70,0.97)');
  g.addColorStop(1, 'rgba(22,18,44,0.97)');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function dim(alpha) {
  ctx.fillStyle = 'rgba(8,6,18,' + alpha + ')';
  ctx.fillRect(0, 0, W, H);
}

function drawHelp() {
  dim(0.62);
  var pw = Math.min(W - L.pad * 4, 430);
  var ph = Math.min(H - L.pad * 4, 400);
  var px = (W - pw) / 2, py = (H - ph) / 2;
  panel(px, py, pw, ph);

  var fs = clamp(9.5, Math.min(pw * 0.036, ph * 0.042), 14);
  text('HOW TO PLAY', px + pw / 2, py + ph * 0.11, Math.min(20, ph * 0.068), '#ffd07a', 'center', 800);

  var rows = [
    ['Tap a tile', 'It flies to the tray.'],
    ['Only free tiles', 'A tile with anything on top cannot be picked.'],
    ['Three of a kind', 'They clear and free the tiles below.'],
    ['Seven in the tray', 'With no match, the run ends.'],
    ['Clear the board', 'To finish the level.']
  ];
  var ry = py + ph * 0.24;
  var step = Math.min(ph * 0.125, fs * 3.1);
  for (var i = 0; i < rows.length; i++) {
    var y = ry + i * step;
    ctx.beginPath();
    ctx.arc(px + pw * 0.09, y - fs * 0.5, fs * 0.22, 0, Math.PI * 2);
    ctx.fillStyle = '#ffb020';
    ctx.fill();
    text(rows[i][0], px + pw * 0.15, y - fs * 0.55, fs * 1.05, '#ffffff', 'left', 800);
    text(rows[i][1], px + pw * 0.15, y + fs * 0.75, fs * 0.92, '#a9b2d6', 'left', 600);
  }

  var bw = Math.min(pw * 0.6, 190), bh = clamp(34, ph * 0.115, 46);
  drawButton('gotit', 'GOT IT', px + (pw - bw) / 2, py + ph - bh - ph * 0.08, bw, bh, { primary: true });
}

function drawPause() {
  dim(0.66);
  var pw = Math.min(W - L.pad * 4, 330);
  var ph = Math.min(H - L.pad * 4, 330);
  var px = (W - pw) / 2, py = (H - ph) / 2;
  panel(px, py, pw, ph);
  text('PAUSED', px + pw / 2, py + ph * 0.15, Math.min(24, ph * 0.08), '#ffd07a', 'center', 800);

  var bw = pw * 0.72, bh = clamp(34, ph * 0.12, 48);
  var bx = px + (pw - bw) / 2;
  drawButton('resume', 'RESUME', bx, py + ph * 0.3, bw, bh, { primary: true });
  drawButton('replay', 'RESTART LEVEL', bx, py + ph * 0.3 + bh + ph * 0.055, bw, bh * 0.85, { primary: false });
  drawButton('menu', 'MENU', bx, py + ph * 0.3 + (bh + ph * 0.055) * 2, bw, bh * 0.85, { primary: false });

  var mr = clamp(13, Math.min(W, H) * 0.033, 18);
  iconButton('mute2', px + pw - mr - 10, py + mr + 10, mr, 'sound');
}

function drawWin() {
  dim(0.6);
  var pop = clamp(game.winAt / 0.26, 0, 1);
  var e = easeOutCubic(pop);
  var pw = Math.min(W - L.pad * 4, 360);
  var ph = Math.min(H - L.pad * 4, 330);
  var px = (W - pw) / 2, py = (H - ph) / 2;

  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.scale(0.82 + e * 0.18, 0.82 + e * 0.18);
  ctx.translate(-W / 2, -H / 2);

  panel(px, py, pw, ph);
  text('LEVEL ' + game.level, px + pw / 2, py + ph * 0.17, Math.min(15, ph * 0.05), '#9fe06a', 'center', 800);
  text('CLEARED', px + pw / 2, py + ph * 0.3, Math.min(30, ph * 0.1), '#ffffff', 'center', 900);
  text(game.moves + ' taps  ·  ' + Math.round(game.time) + 's', px + pw / 2, py + ph * 0.44,
    Math.min(13, ph * 0.046), '#a9b2d6', 'center', 600);

  if (save.best > 0) text('Best: level ' + save.best, px + pw / 2, py + ph * 0.54,
    Math.min(12, ph * 0.042), '#8b93b8', 'center', 600);

  var bw = pw * 0.72, bh = clamp(34, ph * 0.13, 50);
  var bx = px + (pw - bw) / 2;
  var by = py + ph * 0.65;
  if (game.state === 'ad') {
    roundRect(ctx, bx, by, bw, bh, bh * 0.32);
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
    ctx.fill();
    text('LOADING...', bx + bw / 2, by + bh / 2, bh * 0.4, '#8b93b8', 'center', 800);
  } else {
    drawButton('next', game.level >= LAST_LEVEL ? 'PLAY AGAIN' : 'NEXT LEVEL', bx, by, bw, bh, { primary: true });
  }
  ctx.restore();
}

function drawLose() {
  dim(0.62);
  var pop = clamp(game.loseAt / 0.3, 0, 1);
  var e = easeOutCubic(pop);
  var pw = Math.min(W - L.pad * 4, 340);
  var ph = Math.min(H - L.pad * 4, 310);
  var px = (W - pw) / 2, py = (H - ph) / 2;

  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.scale(1.12 - e * 0.12, 1.12 - e * 0.12);
  ctx.translate(-W / 2, -H / 2);

  panel(px, py, pw, ph);
  text('TRAY FULL', px + pw / 2, py + ph * 0.19, Math.min(28, ph * 0.095), '#ff8f8f', 'center', 900);
  text('Level ' + game.level + '  ·  ' + tilesLeft() + ' tiles left', px + pw / 2, py + ph * 0.35,
    Math.min(13, ph * 0.046), '#c3caea', 'center', 600);
  if (save.best > 0) text('Best: level ' + save.best, px + pw / 2, py + ph * 0.45,
    Math.min(12, ph * 0.042), '#8b93b8', 'center', 600);

  var bw = pw * 0.72, bh = clamp(34, ph * 0.14, 50);
  var bx = px + (pw - bw) / 2;
  if (game.loseAt > 0.4) {
    drawButton('retry', 'TRY AGAIN', bx, py + ph * 0.58, bw, bh, { primary: true });
    drawButton('menu2', 'MENU', bx, py + ph * 0.58 + bh + ph * 0.05, bw, bh * 0.8, { primary: false });
  }
  ctx.restore();
}

function drawParticles() {
  for (var i = 0; i < game.parts.length; i++) {
    var p = game.parts[i];
    var a = 1 - p.life / p.max;
    if (a <= 0) continue;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    ctx.translate(p.x, p.y);
    if (p.shape === 'rect') {
      ctx.rotate(p.rot || 0);
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.66);
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, p.size * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function render(time) {
  ui.hot = [];
  drawBackground();

  if (game.state === 'boot') { drawLoading(); return; }
  if (game.state === 'menu' || game.state === 'help') {
    drawMenuScene(time);
    if (game.state === 'help') drawHelp();
    return;
  }

  var sx = 0, sy = 0;
  if (game.screenShake > 0) {
    sx = (Math.random() - 0.5) * 16 * game.screenShake;
    sy = (Math.random() - 0.5) * 16 * game.screenShake;
  }
  ctx.save();
  ctx.translate(sx, sy);
  drawHud();
  drawBoard();
  drawTray();
  drawParticles();
  ctx.restore();

  if (game.state === 'pause') drawPause();
  else if (game.state === 'win' || game.state === 'ad') drawWin();
  else if (game.state === 'lose') drawLose();
}
/* =====================================================================
 * part D: boot, main loop, test hook
 * ===================================================================== */

loadSave();
Audio.muted = save.muted;
GamePixAdapter.init();
GamePixAdapter.loadingStarted();
GamePixAdapter.setMuted(save.muted);

resize();
/* a second pass once the browser has settled the viewport */
setTimeout(resize, 60);
setTimeout(resize, 400);

var lastTs = 0;
function frame(ts) {
  if (!lastTs) lastTs = ts;
  var dt = (ts - lastTs) / 1000;
  lastTs = ts;
  if (!(dt > 0)) dt = 0.016;
  if (dt > 0.05) dt = 0.05;
  try {
    update(dt);
    render(ts / 1000);
  } catch (e) {
    /* One bad frame must never freeze the whole game. */
    if (!frame.warned) { frame.warned = true; console.error('frame', e); }
  }
  window.requestAnimationFrame(frame);
}
window.requestAnimationFrame(frame);

/* ------------------------------------------------------------------
 * Test hook. Read-only state plus the same entry points the pointer
 * handler uses, so an automated run exercises the real code paths.
 * ------------------------------------------------------------------ */
window.__TR = {
  version: 1,
  state: function () {
    var de = document.documentElement;
    return {
      state: game.state,
      level: game.level,
      moves: game.moves,
      time: Math.round(game.time * 10) / 10,
      tray: game.tray.map(function (t) { return t.type; }),
      trayState: game.tray.map(function (t) { return t.state; }),
      left: tilesLeft(),
      total: game.board ? game.board.params.n : 0,
      params: game.board ? game.board.params : null,
      best: save.best,
      savedLevel: save.level,
      muted: save.muted,
      w: W, h: H, tile: Math.round(L.tile * 10) / 10, slot: Math.round(L.slot * 10) / 10,
      scroll: {
        sh: de.scrollHeight, ch: de.clientHeight,
        sw: de.scrollWidth, cw: de.clientWidth,
        bsh: document.body.scrollHeight, bch: document.body.clientHeight
      },
      hot: ui.hot.map(function (b) { return b.id; }),
      sdk: window.GamePixAdapter ? GamePixAdapter._state() : null
    };
  },
  tiles: function () {
    if (!game.board) return [];
    return game.board.tiles.filter(function (t) { return t.state === 'board'; }).map(function (t) {
      return {
        id: t.id, x: t.x, y: t.y, layer: t.layer, type: t.type,
        covered: t.covered, px: t.px, py: t.py
      };
    });
  },
  peel: function () { return game.board ? game.board.peel.slice() : []; },
  trayOrder: function () { return game.tray.map(function (t) { return t.id; }); },
  tap: function (id) {
    if (!game.board) return false;
    var t = game.board.tiles[id];
    if (!t) return false;
    pickTile(t);
    return true;
  },
  tapAt: function (x, y) { onTap(x, y); return true; },
  startLevel: function (l) { startLevel(l); return game.level; },
  nextLevel: function () { nextLevel(); return game.level; },
  goMenu: function () { setState('menu'); },
  hide: function (v) {
    /* used to exercise the visibility pause path in a headless browser */
    if (v) pauseGame('hidden'); else resumeGame('hidden');
    return game.state;
  },
  advance: function (sec) {
    var steps = Math.max(1, Math.ceil(sec / 0.016));
    for (var i = 0; i < steps; i++) update(0.016);
    return game.state;
  },
  hotRect: function (id) {
    for (var i = 0; i < ui.hot.length; i++) if (ui.hot[i].id === id) return ui.hot[i];
    return null;
  },
  slotPos: function (i) { return slotPos(i); }
};
})();
