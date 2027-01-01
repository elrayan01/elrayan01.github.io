/* Word Search Islands - app shell: state, audio, screens, map, overlay */
(function (global) {
  'use strict';
  var D = global.WSI_DATA;
  var U = { state: null, els: {} };

  var SAVE_KEY = 'word-search-islands';
  var mem = null;

  U.defaults = function () {
    return { v: 1, sound: true, hints: 1, words: 0, solved: {}, daily: { last: '', streak: 0, best: 0 }, last: { island: 0, board: 0 }, seenIntro: false };
  };

  U.load = function () {
    try {
      var raw = global.localStorage.getItem(SAVE_KEY);
      if (!raw) return U.defaults();
      var s = JSON.parse(raw);
      var d = U.defaults();
      Object.keys(d).forEach(function (k) { if (!(k in s) || s[k] === null || s[k] === undefined) s[k] = d[k]; });
      if (typeof s.solved !== 'object' || s.solved === null) s.solved = {};
      if (!s.daily || typeof s.daily !== 'object') s.daily = d.daily;
      if (!s.last || typeof s.last !== 'object') s.last = d.last;
      return s;
    } catch (e) {
      return mem ? JSON.parse(JSON.stringify(mem)) : U.defaults();
    }
  };

  U.save = function () {
    mem = JSON.parse(JSON.stringify(U.state));
    try { global.localStorage.setItem(SAVE_KEY, JSON.stringify(U.state)); } catch (e) { /* private mode: keep in memory */ }
  };

  /* ---------- dates ---------- */
  U.dateKey = function (d) {
    d = d || new Date();
    var m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  };
  U.prevDateKey = function () {
    var d = new Date();
    d.setDate(d.getDate() - 1);
    return U.dateKey(d);
  };

  /* ---------- audio ---------- */
  U.audio = (function () {
    var ctx = null, master = null;
    function ensure() {
      if (ctx) return ctx;
      var AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = 0.25;
        master.connect(ctx.destination);
      } catch (e) { ctx = null; }
      return ctx;
    }
    function beep(freq, dur, type, vol, delay, slideTo) {
      if (!U.state || !U.state.sound) return;
      var c = ensure();
      if (!c) return;
      if (c.state === 'suspended') { try { c.resume(); } catch (e) {} }
      var t0 = c.currentTime + (delay || 0);
      var o = c.createOscillator(), g = c.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t0);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(vol || 0.18, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0005, t0 + dur);
      o.connect(g); g.connect(master);
      o.start(t0); o.stop(t0 + dur + 0.03);
    }
    return {
      resume: function () { var c = ensure(); if (c && c.state === 'suspended') { try { c.resume(); } catch (e) {} } },
      tick: function () { beep(520, 0.045, 'triangle', 0.09); },
      found: function (n) {
        var base = 466 * Math.pow(2, Math.min(n || 0, 7) / 12);
        beep(base, 0.12, 'sine', 0.2);
        beep(base * 1.5, 0.16, 'sine', 0.13, 0.06);
      },
      miss: function () { beep(140, 0.09, 'square', 0.05); },
      hint: function () { beep(880, 0.1, 'sine', 0.11); beep(1320, 0.12, 'sine', 0.07, 0.08); },
      complete: function () { [523, 659, 784, 1046].forEach(function (f, i) { beep(f, 0.24, 'sine', 0.15, i * 0.1); }); },
      ui: function () { beep(660, 0.045, 'sine', 0.07); }
    };
  })();

  /* ---------- screens ---------- */
  U.show = function (id) {
    ['screen-menu', 'screen-map', 'screen-board'].forEach(function (s) {
      var el = document.getElementById(s);
      if (el) el.classList.toggle('active', s === id);
    });
  };

  U.applyTheme = function (island) {
    var app = document.getElementById('app');
    var p = island.palette;
    app.style.setProperty('--accent', p.accent);
    app.style.setProperty('--bg1', p.bg1);
    app.style.setProperty('--bg2', p.bg2);
    app.style.setProperty('--tile', p.tile);
    app.style.setProperty('--tile2', p.tile2);
    app.style.setProperty('--letter', p.letter);
    app.style.setProperty('--ink', p.ink);
    document.body.style.background = p.bg1;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', p.bg1);
  };

  U.setOrientation = function () {
    var b = document.getElementById('screen-board');
    if (!b) return;
    var w = global.innerWidth, h = global.innerHeight;
    var land = w / h > 1.12;
    b.classList.toggle('is-landscape', land);
    b.classList.toggle('is-portrait', !land);
  };

  /* ---------- toast ---------- */
  var toastTimer = 0;
  U.toast = function (msg, ms) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, ms || 1800);
  };

  /* ---------- overlay ---------- */
  U.overlay = function (opts) {
    var ov = document.getElementById('overlay');
    document.getElementById('ovBadge').textContent = opts.badge || '✦';
    document.getElementById('ovTitle').textContent = opts.title || '';
    document.getElementById('ovText').textContent = opts.text || '';
    var box = document.getElementById('ovActions');
    box.innerHTML = '';
    (opts.actions || []).forEach(function (a) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn' + (a.primary ? ' btn-primary' : '');
      b.textContent = a.label;
      b.addEventListener('click', function () {
        U.audio.ui();
        U.hideOverlay();
        if (a.onClick) a.onClick();
      });
      box.appendChild(b);
    });
    ov.classList.remove('hidden');
  };
  U.hideOverlay = function () {
    document.getElementById('overlay').classList.add('hidden');
  };
  U.overlayOpen = function () {
    return !document.getElementById('overlay').classList.contains('hidden');
  };

  /* ---------- progress helpers ---------- */
  U.solvedCount = function (islandId) {
    var n = U.state.solved[islandId];
    return typeof n === 'number' ? n : 0;
  };
  U.islandUnlocked = function (index) {
    if (index <= 0) return true;
    var prev = D.islands[index - 1];
    return U.solvedCount(prev.id) >= D.boardsPerIsland;
  };
  U.islandComplete = function (index) {
    return U.solvedCount(D.islands[index].id) >= D.boardsPerIsland;
  };
  U.totalFragments = function () {
    var t = 0;
    D.islands.forEach(function (isl) { t += Math.min(U.solvedCount(isl.id), D.boardsPerIsland); });
    return t;
  };
  U.currentIslandIndex = function () {
    for (var i = 0; i < D.islands.length; i++) {
      if (U.solvedCount(D.islands[i].id) < D.boardsPerIsland) return i;
    }
    return D.islands.length - 1;
  };

  /* ---------- island thumbnails ---------- */
  U.drawThumb = function (cv, island) {
    var p = island.palette;
    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    var w = 160, h = 90;
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    var ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, p.bg2); g.addColorStop(1, p.bg1);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    var kind = island.kind;
    ctx.save();
    if (kind === 'reef') {
      ctx.fillStyle = 'rgba(255,255,255,.10)';
      for (var i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.ellipse(w * 0.5, h * (0.55 + i * 0.13), w * (0.55 - i * 0.06), h * 0.06, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = p.accent;
      ctx.beginPath(); ctx.arc(w * 0.72, h * 0.32, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.5)';
      ctx.beginPath(); ctx.arc(w * 0.3, h * 0.3, 3, 0, Math.PI * 2); ctx.fill();
    } else if (kind === 'ruins') {
      ctx.fillStyle = 'rgba(255,255,255,.13)';
      [0.24, 0.45, 0.66].forEach(function (x, i) {
        var hh = h * (0.34 + (i % 2) * 0.1);
        ctx.fillRect(w * x, h * 0.62 - hh, w * 0.07, hh);
      });
      ctx.fillStyle = 'rgba(255,255,255,.10)';
      ctx.fillRect(0, h * 0.62, w, h * 0.06);
      ctx.fillStyle = p.accent;
      ctx.beginPath(); ctx.arc(w * 0.82, h * 0.24, 7, 0, Math.PI * 2); ctx.fill();
    } else if (kind === 'bazaar') {
      ctx.fillStyle = 'rgba(255,255,255,.12)';
      [0.2, 0.45, 0.7].forEach(function (x) {
        ctx.beginPath();
        ctx.moveTo(w * x, h * 0.66);
        ctx.lineTo(w * x, h * 0.46);
        ctx.arc(w * x + w * 0.07, h * 0.46, w * 0.07, Math.PI, 0);
        ctx.lineTo(w * x + w * 0.14, h * 0.66);
        ctx.closePath(); ctx.fill();
      });
      ctx.fillStyle = p.accent;
      [0.3, 0.55, 0.8].forEach(function (x, i) {
        ctx.beginPath(); ctx.arc(w * x, h * (0.2 + (i % 2) * 0.06), 3, 0, Math.PI * 2); ctx.fill();
      });
    } else if (kind === 'ice') {
      ctx.fillStyle = 'rgba(255,255,255,.16)';
      [[0.15, 0.62], [0.42, 0.72], [0.66, 0.58]].forEach(function (m) {
        ctx.beginPath();
        ctx.moveTo(w * m[0], h);
        ctx.lineTo(w * (m[0] + 0.16), h * m[1]);
        ctx.lineTo(w * (m[0] + 0.32), h);
        ctx.closePath(); ctx.fill();
      });
      ctx.fillStyle = p.accent;
      ctx.beginPath(); ctx.arc(w * 0.8, h * 0.24, 4, 0, Math.PI * 2); ctx.fill();
    } else if (kind === 'volcano') {
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ctx.beginPath();
      ctx.moveTo(w * 0.18, h); ctx.lineTo(w * 0.48, h * 0.34); ctx.lineTo(w * 0.78, h);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = p.accent;
      ctx.beginPath();
      ctx.moveTo(w * 0.44, h * 0.38); ctx.lineTo(w * 0.52, h * 0.38);
      ctx.lineTo(w * 0.6, h * 0.95); ctx.lineTo(w * 0.36, h * 0.95);
      ctx.closePath(); ctx.fill();
    } else {
      for (var s = 0; s < 26; s++) {
        var sx = (s * 37 % 100) / 100 * w, sy = (s * 61 % 100) / 100 * h * 0.8;
        ctx.fillStyle = 'rgba(255,255,255,' + (0.25 + (s % 3) * 0.2) + ')';
        ctx.fillRect(sx, sy, 1.6, 1.6);
      }
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(w * 0.5, h * 0.72, w * 0.26, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
    }
    ctx.restore();
  };

  global.WSI_UI = U;
})(typeof window !== 'undefined' ? window : globalThis);
