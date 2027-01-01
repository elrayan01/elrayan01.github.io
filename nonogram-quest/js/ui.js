/* Nonogram Quest - screens, flow and drawing of the album art */
(function () {
  var NQ = window.NQ;
  var $ = function (id) { return document.getElementById(id); };

  var app = {
    tool: 'fill',
    puzzle: null,
    cells: null,
    undo: [],
    board: null,
    winShown: false
  };

  /* ---------------- sound ---------------- */
  var audio = { ctx: null };
  function actx() {
    if (!audio.ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audio.ctx = new AC();
    }
    return audio.ctx;
  }
  function blip(freq, dur, type, vol) {
    if (!NQ.state.sound) return;
    var ctx = actx();
    if (!ctx) return;
    if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.value = freq;
    var t = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol || 0.05, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (dur || 0.1));
    o.connect(g); g.connect(ctx.destination);
    o.start(t); o.stop(t + (dur || 0.1) + 0.02);
  }
  function chime() {
    var notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach(function (f, i) {
      setTimeout(function () { blip(f, 0.24, 'triangle', 0.055); }, i * 95);
    });
  }

  /* ---------------- art ---------------- */
  function drawArt(canvas, p, opts) {
    opts = opts || {};
    var size = opts.size || 120;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    canvas.style.width = size + 'px';
    canvas.style.height = size + 'px';
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    var n = Math.max(p.w, p.h);
    var cell = Math.floor((size * 0.88) / n);
    var ox = Math.round((size - cell * p.w) / 2);
    var oy = Math.round((size - cell * p.h) / 2);
    var gap = Math.max(0.5, cell * 0.09);
    for (var r = 0; r < p.h; r++) {
      for (var c = 0; c < p.w; c++) {
        var ch = p.art[r][c];
        if (ch === '.') continue;
        ctx.fillStyle = opts.grey ? '#d3c7b0' : (NQ.palette[ch] || '#3a2f27');
        var x = ox + c * cell + gap, y = oy + r * cell + gap;
        var w = cell - gap * 2;
        if (w <= 0) { x = ox + c * cell; y = oy + r * cell; w = cell; }
        ctx.fillRect(x, y, w, w);
      }
    }
  }

  /* ---------------- screens ---------------- */
  function show(id) {
    ['screen-menu', 'screen-albums', 'screen-album', 'screen-puzzle'].forEach(function (s) {
      $(s).classList.toggle('active', s === id);
    });
  }

  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._timer);
    t._timer = setTimeout(function () { t.classList.remove('show'); }, 1400);
  }

  /* ---------------- menu ---------------- */
  function renderMenu() {
    var done = NQ.solvedCount(), total = NQ.all.length;
    $('menuProgress').textContent = done + ' of ' + total + ' pictures';
    var next = NQ.firstOpen();
    var label = done === 0 ? 'Start' : (done >= total ? 'All pictures done' : 'Continue');
    $('btn-continue').textContent = label;
    $('btn-continue').disabled = done >= total;
    $('btn-continue')._target = next;
    var icon = $('soundIcon');
    icon.textContent = NQ.state.sound ? '♪' : '✕';
    $('btn-sound').setAttribute('aria-label', NQ.state.sound ? 'Sound on' : 'Sound off');
  }

  /* ---------------- albums ---------------- */
  function renderAlbums() {
    var list = $('albumList');
    list.innerHTML = '';
    NQ.albums.forEach(function (al, ai) {
      var pr = NQ.albumProgress(ai);
      var unlocked = NQ.albumUnlocked(ai);
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'album-card' + (unlocked ? '' : ' locked');
      card.style.setProperty('--accent', al.accent);
      card.style.setProperty('--soft', al.accentSoft);

      var strip = document.createElement('div');
      strip.className = 'album-strip';
      al.puzzles.forEach(function (p) {
        var cv = document.createElement('canvas');
        cv.className = 'album-thumb';
        strip.appendChild(cv);
        if (NQ.isSolvedPuzzle(p)) {
          drawArt(cv, p, { size: 34 });
        } else {
          var q = document.createElement('div');
          q.className = 'album-thumb blank';
          strip.replaceChild(q, cv);
        }
      });

      var meta = document.createElement('div');
      meta.className = 'album-meta';
      var name = document.createElement('div');
      name.className = 'album-name';
      name.textContent = al.name;
      var sub = document.createElement('div');
      sub.className = 'album-sub';
      sub.textContent = unlocked
        ? pr.solved + ' of ' + pr.total + ' pictures' + (pr.solved === pr.total ? ' · complete' : '')
        : 'Solve ' + NQ.albums[ai - 1].name + ' to open';
      meta.appendChild(name);
      meta.appendChild(sub);

      var badge = document.createElement('div');
      badge.className = 'album-badge' + (unlocked ? '' : ' pill');
      badge.textContent = unlocked ? (pr.solved === pr.total ? '✓' : '›') : 'Locked';

      card.appendChild(strip);
      card.appendChild(meta);
      card.appendChild(badge);

      if (unlocked) {
        card.addEventListener('click', function () { openAlbum(ai); });
      } else {
        card.addEventListener('click', function () { toast('Finish ' + NQ.albums[ai - 1].name + ' first'); });
      }
      list.appendChild(card);
    });
  }

  /* ---------------- one album ---------------- */
  function openAlbum(ai) {
    var al = NQ.albums[ai];
    $('albumTitle').textContent = al.name;
    var pr = NQ.albumProgress(ai);
    $('albumSub').textContent = pr.solved + ' of ' + pr.total + ' pictures · ' + al.tagline;
    var grid = $('albumGrid');
    grid.innerHTML = '';
    grid.style.setProperty('--accent', al.accent);
    grid.style.setProperty('--soft', al.accentSoft);
    al.puzzles.forEach(function (p) {
      var tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'tile' + (NQ.isSolvedPuzzle(p) ? ' solved' : '');
      var frame = document.createElement('div');
      frame.className = 'tile-frame';
      if (NQ.isSolvedPuzzle(p)) {
        var cv = document.createElement('canvas');
        frame.appendChild(cv);
        tile.appendChild(frame);
        var label = document.createElement('div');
        label.className = 'tile-name';
        label.textContent = p.name;
        tile.appendChild(label);
        tile.addEventListener('click', function () { openPuzzle(p); });
        grid.appendChild(tile);
        drawArt(cv, p, { size: Math.min(96, Math.floor((window.innerWidth - 80) / 2)) });
      } else {
        frame.classList.add('empty');
        frame.innerHTML = '<span class="tile-q">?</span>';
        tile.appendChild(frame);
        var label2 = document.createElement('div');
        label2.className = 'tile-name';
        label2.textContent = 'Picture ' + (p.index + 1) + ' · ' + p.w + '×' + p.h;
        tile.appendChild(label2);
        tile.addEventListener('click', function () { openPuzzle(p); });
        grid.appendChild(tile);
      }
    });
    show('screen-album');
  }

  /* ---------------- puzzle ---------------- */
  function openPuzzle(p) {
    var al = NQ.albums[p.album];
    app.puzzle = p;
    app.cells = NQ.getCells(p);
    app.undo = [];
    app.winShown = false;
    app.tool = 'fill';
    $('puzzleTitle').textContent = al.name;
    $('puzzleSub').textContent = 'Picture ' + (p.index + 1) + ' of ' + al.puzzles.length + ' · ' + p.w + '×' + p.h;
    $('screen-puzzle').style.setProperty('--accent', al.accent);
    $('screen-puzzle').style.setProperty('--soft', al.accentSoft);
    setTool('fill');
    updateHints();
    updateUndo();
    show('screen-puzzle');
    app.board.set(p, app.cells);
    requestAnimationFrame(function () { app.board.resize(); });
  }

  function updateHints() {
    var left = NQ.hintsLeft(app.puzzle);
    $('hintCount').textContent = left;
    $('btnHint').classList.toggle('spent', left === 0);
  }

  function updateUndo() {
    $('btnUndo').classList.toggle('spent', app.undo.length === 0);
  }

  function setTool(t) {
    app.tool = t;
    $('toolFill').classList.toggle('active', t === 'fill');
    $('toolMark').classList.toggle('active', t === 'mark');
  }

  function onStrokeEnd(stroke) {
    app.undo.push(stroke);
    NQ.setCells(app.puzzle, app.cells);
    updateUndo();
    checkWin();
  }

  function checkWin() {
    if (app.winShown) return;
    if (!NQ.isSolved(app.puzzle, app.cells)) return;
    app.winShown = true;
    var p = app.puzzle;
    var wasSolved = NQ.isSolvedPuzzle(p);
    NQ.markSolved(p);
    chime();
    setTimeout(function () { showWin(p, wasSolved); }, 340);
  }

  function showWin(p, wasSolved) {
    var al = NQ.albums[p.album];
    var pr = NQ.albumProgress(p.album);
    var ov = $('overlay');
    $('ovKicker').textContent = pr.solved === pr.total ? 'Album complete' : 'Picture solved';
    $('ovTitle').textContent = p.name;
    var text;
    if (pr.solved === pr.total) {
      text = al.name + ' is complete. ' + (NQ.albums[p.album + 1] ? NQ.albums[p.album + 1].name + ' is open.' : 'The whole album is finished.');
    } else {
      text = 'Added to ' + al.name + '. ' + pr.solved + ' of ' + pr.total + ' pictures in this album.';
    }
    $('ovText').textContent = text;

    var size = Math.min(200, Math.floor(Math.min(window.innerWidth * 0.52, window.innerHeight * 0.34)));
    drawArt($('ovArt'), p, { size: size });

    var actions = $('ovActions');
    actions.innerHTML = '';

    var next = nextInAlbum(p);
    if (next) {
      actions.appendChild(makeBtn('Next picture', 'btn btn-primary', function () { hideOverlay(); openPuzzle(next); }));
      actions.appendChild(makeBtn('Album', 'btn', function () { hideOverlay(); openAlbum(p.album); }));
    } else if (NQ.albums[p.album + 1]) {
      var nextAlbum = NQ.albums[p.album + 1];
      actions.appendChild(makeBtn('Open ' + nextAlbum.name, 'btn btn-primary', function () {
        hideOverlay(); openAlbum(p.album + 1);
      }));
      actions.appendChild(makeBtn('Albums', 'btn', function () { hideOverlay(); renderAlbums(); show('screen-albums'); }));
    } else {
      actions.appendChild(makeBtn('Albums', 'btn btn-primary', function () { hideOverlay(); renderAlbums(); show('screen-albums'); }));
    }
    ov.classList.remove('hidden');
  }

  function nextInAlbum(p) {
    var al = NQ.albums[p.album];
    for (var i = p.index + 1; i < al.puzzles.length; i++) {
      if (!NQ.isSolvedPuzzle(al.puzzles[i])) return al.puzzles[i];
    }
    return null;
  }

  function makeBtn(label, cls, fn) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = label;
    b.addEventListener('click', fn);
    return b;
  }

  function hideOverlay() {
    $('overlay').classList.add('hidden');
  }

  /* ---------------- hint & undo ---------------- */
  function useHint() {
    var p = app.puzzle;
    if (!p) return;
    if (NQ.hintsLeft(p) <= 0) { toast('No hints left for this picture'); return; }
    var want = [], other = [], r, c, i;
    for (r = 0; r < p.h; r++) {
      for (c = 0; c < p.w; c++) {
        i = r * p.w + c;
        if (p.mask[r][c] === 1 && app.cells[i] !== 1) want.push(i);
        if (p.mask[r][c] === 0 && app.cells[i] !== 2) other.push(i);
      }
    }
    var pick = null, val = 1;
    if (want.length) {
      pick = want[Math.floor(Math.random() * want.length)];
    } else if (other.length) {
      pick = other[Math.floor(Math.random() * other.length)];
      val = 2;
    }
    if (pick == null) { toast('This grid is already complete'); return; }
    app.undo.push([{ i: pick, prev: app.cells[pick] }]);
    app.cells[pick] = val;
    NQ.useHint(p);
    NQ.setCells(p, app.cells);
    app.board.redraw();
    updateHints();
    updateUndo();
    blip(880, 0.09, 'sine', 0.05);
    checkWin();
  }

  function undo() {
    if (!app.undo.length) return;
    var stroke = app.undo.pop();
    for (var i = stroke.length - 1; i >= 0; i--) {
      app.cells[stroke[i].i] = stroke[i].prev;
    }
    NQ.setCells(app.puzzle, app.cells);
    app.board.redraw();
    updateUndo();
    blip(300, 0.07, 'sine', 0.04);
  }

  /* ---------------- how to play ---------------- */
  function showHow() {
    var ov = $('overlay');
    $('ovKicker').textContent = 'How to play';
    $('ovTitle').textContent = 'Read the numbers';
    $('ovText').innerHTML = '';
    var wrap = document.createElement('div');
    wrap.className = 'how';
    wrap.innerHTML =
      '<p>Every row and column has numbers. They are the runs of filled squares in that line, in order, with at least one gap between them.</p>' +
      '<p><b>3 1</b> means a run of three, a gap, then one more.</p>' +
      '<p>Drag to fill squares. Switch to <b>Mark</b> to put an X on the squares you know are empty. Numbers fade out when their line is done.</p>' +
      '<p>Solve the grid and the picture is added to the album.</p>';
    $('ovText').appendChild(wrap);
    $('ovArt').classList.add('hidden');
    var actions = $('ovActions');
    actions.innerHTML = '';
    actions.appendChild(makeBtn('Got it', 'btn btn-primary', function () {
      hideOverlay();
      $('ovArt').classList.remove('hidden');
    }));
    ov.classList.remove('hidden');
  }

  /* ---------------- wiring ---------------- */
  function init() {
    app.board = new NQ.Board($('board'), $('boardStage'));
    app.board.handlers = {
      tool: function () { return app.tool; },
      onPaint: function (mode) {
        if (mode === 1) blip(520, 0.05, 'square', 0.028);
        else if (mode === 2) blip(360, 0.05, 'square', 0.022);
        else blip(300, 0.05, 'sine', 0.02);
      },
      onStrokeEnd: onStrokeEnd
    };

    $('btn-continue').addEventListener('click', function () {
      var t = this._target || NQ.firstOpen();
      if (t) openPuzzle(t); else { renderAlbums(); show('screen-albums'); }
    });
    $('btn-albums').addEventListener('click', function () { renderAlbums(); show('screen-albums'); });
    $('btn-how').addEventListener('click', showHow);
    $('btn-sound').addEventListener('click', function () {
      NQ.state.sound = !NQ.state.sound;
      NQ.save();
      renderMenu();
      if (NQ.state.sound) blip(660, 0.1, 'sine', 0.05);
    });
    $('btn-albums-back').addEventListener('click', function () { renderMenu(); show('screen-menu'); });
    $('albumBack').addEventListener('click', function () { renderAlbums(); show('screen-albums'); });
    $('puzzleBack').addEventListener('click', function () { openAlbum(app.puzzle.album); });
    $('toolFill').addEventListener('click', function () { setTool('fill'); });
    $('toolMark').addEventListener('click', function () { setTool('mark'); });
    $('btnUndo').addEventListener('click', undo);
    $('btnHint').addEventListener('click', useHint);

    window.addEventListener('resize', function () {
      if ($('screen-puzzle').classList.contains('active')) app.board.resize();
    });
    window.addEventListener('orientationchange', function () {
      setTimeout(function () {
        if ($('screen-puzzle').classList.contains('active')) app.board.resize();
      }, 220);
    });

    if (window.ResizeObserver) {
      var ro = new ResizeObserver(function () {
        if (app.puzzle && $('screen-puzzle').classList.contains('active')) app.board.resize();
      });
      ro.observe($('boardStage'));
    }

    renderMenu();
    show('screen-menu');
    window.__nq = app; /* test hook */
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
