/* Nonogram Quest - rules, clues, progress */
(function () {
  var NQ = window.NQ = window.NQ || {};
  var KEY = 'nonogramQuest.v1';

  function cluesOf(line) {
    var out = [], run = 0, i;
    for (i = 0; i < line.length; i++) {
      if (line[i]) { run++; }
      else if (run) { out.push(run); run = 0; }
    }
    if (run) out.push(run);
    return out.length ? out : [0];
  }

  function sameClue(clue, line) {
    var runs = cluesOf(line), i;
    if (runs.length !== clue.length) return false;
    for (i = 0; i < runs.length; i++) if (runs[i] !== clue[i]) return false;
    return true;
  }

  NQ.cluesOf = cluesOf;
  NQ.albums = NQ_DATA.albums;
  NQ.palette = NQ_DATA.palette;
  NQ.all = [];
  NQ.byId = {};

  NQ.albums.forEach(function (al, ai) {
    al.index = ai;
    al.puzzles.forEach(function (p, pi) {
      var r, c;
      p.id = al.id + '-' + pi;
      p.album = ai;
      p.index = pi;
      p.h = p.art.length;
      p.w = p.art[0].length;
      p.mask = [];
      p.filled = 0;
      for (r = 0; r < p.h; r++) {
        var row = [];
        for (c = 0; c < p.w; c++) {
          var on = p.art[r][c] === '.' ? 0 : 1;
          row.push(on);
          p.filled += on;
        }
        p.mask.push(row);
      }
      p.rowClues = p.mask.map(cluesOf);
      p.colClues = [];
      for (c = 0; c < p.w; c++) {
        var col = [];
        for (r = 0; r < p.h; r++) col.push(p.mask[r][c]);
        p.colClues.push(cluesOf(col));
      }
      p.rowClueMax = p.rowClues.reduce(function (m, a) { return Math.max(m, a.length); }, 1);
      p.colClueMax = p.colClues.reduce(function (m, a) { return Math.max(m, a.length); }, 1);
      NQ.all.push(p);
      NQ.byId[p.id] = p;
    });
  });

  /* ---------- progress ---------- */
  var state = { solved: {}, cells: {}, hints: {}, last: null, sound: true };

  function load() {
    try {
      var raw = window.localStorage.getItem(KEY);
      if (!raw) return;
      var d = JSON.parse(raw);
      if (d && typeof d === 'object') {
        state.solved = d.solved || {};
        state.cells = d.cells || {};
        state.hints = d.hints || {};
        state.last = d.last || null;
        state.sound = d.sound !== false;
      }
    } catch (e) {}
  }

  var saveTimer = null;
  function save() {
    if (saveTimer) return;
    saveTimer = setTimeout(function () {
      saveTimer = null;
      try { window.localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
    }, 60);
  }

  load();

  NQ.state = state;
  NQ.save = save;

  NQ.isSolvedPuzzle = function (p) { return !!state.solved[p.id]; };

  NQ.solvedCount = function () {
    return NQ.all.filter(function (p) { return !!state.solved[p.id]; }).length;
  };

  NQ.albumProgress = function (ai) {
    var al = NQ.albums[ai], n = 0;
    al.puzzles.forEach(function (p) { if (state.solved[p.id]) n++; });
    return { solved: n, total: al.puzzles.length };
  };

  NQ.albumComplete = function (ai) {
    var pr = NQ.albumProgress(ai);
    return pr.solved >= pr.total;
  };

  NQ.albumUnlocked = function (ai) {
    if (ai <= 0) return true;
    return NQ.albumComplete(ai - 1);
  };

  NQ.getCells = function (p) {
    var raw = state.cells[p.id], out = [], i;
    var n = p.w * p.h;
    if (typeof raw === 'string' && raw.length === n) {
      for (i = 0; i < n; i++) out.push(raw.charCodeAt(i) - 48);
    } else {
      for (i = 0; i < n; i++) out.push(0);
    }
    return out;
  };

  NQ.setCells = function (p, cells) {
    var s = '', i;
    for (i = 0; i < cells.length; i++) s += cells[i] ? String(cells[i]) : '0';
    state.cells[p.id] = s;
    state.last = p.id;
    save();
  };

  NQ.markSolved = function (p) {
    state.solved[p.id] = 1;
    state.last = p.id;
    save();
  };

  NQ.hintsLeft = function (p) {
    var used = state.hints[p.id] || 0;
    return Math.max(0, 3 - used);
  };

  NQ.useHint = function (p) {
    state.hints[p.id] = (state.hints[p.id] || 0) + 1;
    save();
  };

  NQ.rowDone = function (p, cells, r) {
    var line = [], c;
    for (c = 0; c < p.w; c++) line.push(cells[r * p.w + c] === 1 ? 1 : 0);
    return sameClue(p.rowClues[r], line);
  };

  NQ.colDone = function (p, cells, c) {
    var line = [], r;
    for (r = 0; r < p.h; r++) line.push(cells[r * p.w + c] === 1 ? 1 : 0);
    return sameClue(p.colClues[c], line);
  };

  NQ.isSolved = function (p, cells) {
    var r, c;
    for (r = 0; r < p.h; r++) if (!NQ.rowDone(p, cells, r)) return false;
    for (c = 0; c < p.w; c++) if (!NQ.colDone(p, cells, c)) return false;
    return true;
  };

  NQ.nextPuzzle = function (p) {
    var idx = NQ.all.indexOf(p), i;
    for (i = idx + 1; i < NQ.all.length; i++) {
      if (!state.solved[NQ.all[i].id] && NQ.albumUnlocked(NQ.all[i].album)) return NQ.all[i];
    }
    for (i = 0; i < NQ.all.length; i++) {
      if (!state.solved[NQ.all[i].id] && NQ.albumUnlocked(NQ.all[i].album)) return NQ.all[i];
    }
    return null;
  };

  NQ.firstOpen = function () {
    for (var i = 0; i < NQ.all.length; i++) {
      var p = NQ.all[i];
      if (!state.solved[p.id] && NQ.albumUnlocked(p.album)) return p;
    }
    return NQ.all[0];
  };
})();
