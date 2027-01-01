/* Word Search Islands - game flow: menu, map, board session, hints, results */
(function (global) {
  'use strict';
  var D = global.WSI_DATA;
  var E = global.WSI_ENGINE;
  var U = global.WSI_UI;
  var B = global.WSI_BOARD;

  var session = { mode: 'island', island: 0, boardIndex: 0, board: null, found: [], combo: 0, done: false };
  var chips = {};
  var hintTimers = {};

  /* ---------------- menu ---------------- */
  function refreshMenu() {
    var doneToday = U.state.daily.last === U.dateKey();
    document.getElementById('dailyDot').classList.toggle('hidden', doneToday);
    var frags = U.totalFragments();
    document.getElementById('fragTotal').textContent = frags + (frags === 1 ? ' fragment' : ' fragments');
    document.getElementById('soundIcon').textContent = U.state.sound ? '♪' : '✕';
    document.getElementById('btn-sound').setAttribute('aria-label', U.state.sound ? 'Sound on' : 'Sound off');
    var all = U.totalFragments() >= D.islands.length * D.boardsPerIsland;
    document.getElementById('btn-play').textContent = all ? 'Sail again' : (frags === 0 ? 'Start exploring' : 'Continue');
  }

  function drawMenuBg() {
    var cv = document.getElementById('menuCanvas');
    if (!cv) return;
    var w = cv.clientWidth || global.innerWidth;
    var h = cv.clientHeight || global.innerHeight;
    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    var ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    var step = Math.max(26, Math.min(46, w / 9));
    var letters = 'WORDSEARCHISLANDSFINDTHEWORDS';
    ctx.font = '600 ' + Math.round(step * 0.42) + 'px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var i = 0;
    for (var y = step / 2; y < h; y += step) {
      for (var x = step / 2; x < w; x += step) {
        ctx.fillStyle = 'rgba(255,255,255,.55)';
        ctx.fillText(letters.charAt(i % letters.length), x, y);
        i++;
      }
    }
    ctx.strokeStyle = 'rgba(255,209,102,.9)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    var rows = Math.floor(h / step);
    for (var k = 0; k < 3; k++) {
      var ry = Math.floor((k + 1) * rows / 4);
      var yy = ry * step + step / 2;
      ctx.beginPath();
      ctx.moveTo(step * 1.5, yy);
      ctx.lineTo(step * (4.5 + k), yy);
      ctx.stroke();
    }
  }

  /* ---------------- map ---------------- */
  function renderMap() {
    var list = document.getElementById('mapList');
    list.innerHTML = '';
    var charted = 0;
    D.islands.forEach(function (isl, idx) {
      var n = Math.min(U.solvedCount(isl.id), D.boardsPerIsland);
      var complete = n >= D.boardsPerIsland;
      if (complete) charted++;
      var unlocked = U.islandUnlocked(idx);
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'island-card' + (unlocked ? '' : ' locked') + (complete ? ' done' : '');
      card.setAttribute('data-island', isl.id);
      var thumb = document.createElement('div');
      thumb.className = 'thumb';
      var cv = document.createElement('canvas');
      U.drawThumb(cv, isl);
      thumb.appendChild(cv);
      card.appendChild(thumb);
      var name = document.createElement('div');
      name.className = 'island-name';
      name.textContent = isl.name;
      card.appendChild(name);
      var blurb = document.createElement('div');
      blurb.className = 'island-blurb';
      blurb.textContent = unlocked ? isl.blurb : 'Chart the island before it.';
      card.appendChild(blurb);
      var row = document.createElement('div');
      row.className = 'frag-row';
      for (var f = 0; f < D.boardsPerIsland; f++) {
        var fr = document.createElement('span');
        fr.className = 'frag' + (f < n ? ' on' : '');
        row.appendChild(fr);
      }
      card.appendChild(row);
      if (!unlocked) {
        var lock = document.createElement('span');
        lock.className = 'lock-tag';
        lock.textContent = '🔒';
        card.appendChild(lock);
      }
      card.addEventListener('click', function () {
        if (!unlocked) { U.audio.miss(); U.toast('Finish ' + D.islands[idx - 1].name + ' first'); return; }
        U.audio.ui();
        startIsland(idx);
      });
      list.appendChild(card);
    });
    document.getElementById('mapSub').textContent = charted + ' of ' + D.islands.length + ' islands charted';
  }

  /* ---------------- board session ---------------- */
  function startIsland(index, boardIndex) {
    var island = D.islands[index];
    var solved = Math.min(U.solvedCount(island.id), D.boardsPerIsland);
    var bi = (typeof boardIndex === 'number') ? boardIndex : Math.min(solved, D.boardsPerIsland - 1);
    if (bi < 0) bi = 0;
    if (bi > D.boardsPerIsland - 1) bi = D.boardsPerIsland - 1;
    var words = E.pickBoardWords(island, bi);
    var rng = E.mulberry32(E.hashSeed(island.id + ':grid:' + bi));
    var board = E.generateBoard(words, island.size, island.dirs, rng);
    if (!board) { U.toast('Could not build this board'); return; }
    session = { mode: 'island', island: index, boardIndex: bi, board: board, found: [], combo: 0, done: false };
    U.state.last = { island: index, board: bi };
    U.save();
    openBoard();
  }

  function startDaily() {
    var key = U.dateKey();
    var words = E.pickDailyWords(key, 8, 10);
    var rng = E.mulberry32(E.hashSeed('dailygrid:' + key));
    var board = E.generateBoard(words, 10, E.DIR_ORDER, rng);
    if (!board) { U.toast('Could not build today\'s board'); return; }
    session = { mode: 'daily', island: 0, boardIndex: 0, board: board, found: [], combo: 0, done: false, dateKey: key };
    openBoard();
  }

  function openBoard() {
    var island = session.mode === 'daily' ? D.islands[0] : D.islands[session.island];
    U.applyTheme(island);
    U.setOrientation();
    document.getElementById('boardTitle').textContent = session.mode === 'daily' ? 'Daily board' : island.name;
    document.getElementById('boardSub').textContent = session.mode === 'daily'
      ? new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + ' · ' + U.state.daily.streak + (U.state.daily.streak === 1 ? ' day' : ' days') + ' streak'
      : 'Board ' + (session.boardIndex + 1) + ' of ' + D.boardsPerIsland;
    chips = {};
    var wrap = document.getElementById('wordList');
    wrap.innerHTML = '';
    session.board.placements.forEach(function (p) {
      var el = document.createElement('span');
      el.className = 'word';
      el.textContent = p.word;
      wrap.appendChild(el);
      chips[p.word] = el;
    });
    B.setPalette(island.palette);
    B.setBoard(session.board, []);
    updateHintBtn();
    U.show('screen-board');
    // canvas needs a frame to measure the visible stage
    global.requestAnimationFrame(function () { B.resize(); });
  }

  function updateHintBtn() {
    var n = U.state.hints || 0;
    document.getElementById('hintCount').textContent = String(n);
    document.getElementById('btn-hint').classList.toggle('empty', n <= 0);
  }

  function onFound(word) {
    session.found.push(word);
    session.combo++;
    U.audio.found(session.combo);
    var el = chips[word];
    if (el) { el.classList.remove('hinting'); el.classList.add('found'); }
    U.state.words = (U.state.words || 0) + 1;
    if (U.state.words % 5 === 0) {
      U.state.hints = (U.state.hints || 0) + 1;
      U.toast('Hint earned');
    }
    U.save();
    updateHintBtn();
  }

  function onMiss() {
    session.combo = 0;
    U.audio.miss();
  }

  function onComplete() {
    if (session.done) return;
    session.done = true;
    U.audio.complete();
    var island = D.islands[session.island];
    if (session.mode === 'daily') return completeDaily();
    var solved = U.solvedCount(island.id);
    var isNew = session.boardIndex === solved && solved < D.boardsPerIsland;
    if (isNew) {
      U.state.solved[island.id] = solved + 1;
      U.save();
    }
    var now = U.solvedCount(island.id);
    var islandDone = now >= D.boardsPerIsland;
    var hasNext = session.boardIndex + 1 < D.boardsPerIsland;
    var nextIsland = session.island + 1;
    var actions = [];
    if (islandDone && nextIsland < D.islands.length) {
      actions.push({ label: 'Sail to ' + D.islands[nextIsland].name, primary: true, onClick: function () { startIsland(nextIsland, 0); } });
    } else if (isNew && hasNext) {
      actions.push({ label: 'Next board', primary: true, onClick: function () { startIsland(session.island, session.boardIndex + 1); } });
    } else if (!isNew) {
      actions.push({ label: 'Play again', primary: true, onClick: function () { startIsland(session.island, session.boardIndex); } });
    } else if (islandDone && nextIsland >= D.islands.length) {
      actions.push({ label: 'Back to the map', primary: true, onClick: function () { renderMap(); U.show('screen-map'); } });
    }
    actions.push({ label: 'Expedition map', onClick: function () { renderMap(); U.show('screen-map'); } });

    if (islandDone && isNew) {
      U.overlay({
        badge: '★',
        title: 'Island charted',
        text: island.name + ' is done. ' + U.totalFragments() + ' fragments charted' + (nextIsland < D.islands.length ? '. ' + D.islands[nextIsland].name + ' is open.' : '. Every island is on your map.'),
        actions: actions
      });
    } else {
      U.overlay({
        badge: '✦',
        title: isNew ? 'Map fragment found' : 'Board cleared',
        text: isNew
          ? (now + ' of ' + D.boardsPerIsland + ' fragments on ' + island.name + '.')
          : 'Practice run on ' + island.name + '. No new fragment.',
        actions: actions
      });
    }
    refreshMenu();
  }

  function completeDaily() {
    var d = U.state.daily || { last: '', streak: 0, best: 0 };
    var key = U.dateKey();
    var already = d.last === key;
    if (!already) {
      d.streak = (d.last === U.prevDateKey()) ? (d.streak || 0) + 1 : 1;
      d.last = key;
      d.best = Math.max(d.best || 0, d.streak);
    }
    U.state.daily = d;
    U.save();
    refreshMenu();
    U.overlay({
      badge: '☀',
      title: already ? 'Daily board cleared' : 'Daily streak: ' + d.streak,
      text: already
        ? 'Today was already counted. Best streak: ' + (d.best || d.streak) + ((d.best || d.streak) === 1 ? ' day.' : ' days.')
        : 'Come back tomorrow to keep the streak. Best: ' + d.best + (d.best === 1 ? ' day.' : ' days.'),
      actions: [
        { label: 'Back to the map', primary: true, onClick: function () { renderMap(); U.show('screen-map'); } },
        { label: 'Menu', onClick: function () { U.show('screen-menu'); refreshMenu(); } }
      ]
    });
  }

  /* ---------------- hints ---------------- */
  function useHint() {
    if (!session.board || session.done) return;
    var unfound = session.board.placements.filter(function (p) { return session.found.indexOf(p.word) < 0; });
    if (!unfound.length) return;
    if ((U.state.hints || 0) <= 0) {
      U.audio.miss();
      U.toast('Find 5 words to earn a hint');
      return;
    }
    var pick = unfound.slice().sort(function (a, b) { return a.word.length - b.word.length; })[0];
    if (!B.showHint(pick.word)) return;
    U.state.hints -= 1;
    U.save();
    updateHintBtn();
    U.audio.hint();
    var el = chips[pick.word];
    if (el) {
      el.classList.add('hinting');
      clearTimeout(hintTimers[pick.word]);
      hintTimers[pick.word] = setTimeout(function () { el.classList.remove('hinting'); }, 3200);
    }
  }

  /* ---------------- how to play ---------------- */
  function showHow() {
    U.overlay({
      badge: '?',
      title: 'How to play',
      text: 'Drag across a word in the grid, in any straight line: across, down or diagonal. It locks in when you lift your finger. Each board you clear earns a map fragment, and four fragments open the next island. Stuck? A hint draws one word on the grid; you earn a hint for every five words you find.',
      actions: [{ label: 'Got it', primary: true }]
    });
  }

  /* ---------------- wiring ---------------- */
  function wire() {
    document.getElementById('btn-play').addEventListener('click', function () {
      U.audio.resume(); U.audio.ui();
      var idx = U.currentIslandIndex();
      startIsland(idx);
    });
    document.getElementById('btn-daily').addEventListener('click', function () {
      U.audio.resume(); U.audio.ui(); startDaily();
    });
    document.getElementById('btn-map').addEventListener('click', function () {
      U.audio.ui(); renderMap(); U.show('screen-map');
    });
    document.getElementById('btn-how').addEventListener('click', function () { U.audio.ui(); showHow(); });
    document.getElementById('btn-sound').addEventListener('click', function () {
      U.state.sound = !U.state.sound;
      U.save(); refreshMenu();
      if (U.state.sound) { U.audio.resume(); U.audio.ui(); }
    });
    document.getElementById('btn-map-back').addEventListener('click', function () {
      U.audio.ui(); refreshMenu(); U.show('screen-menu');
    });
    document.getElementById('btn-back').addEventListener('click', function () {
      U.audio.ui();
      if (session.mode === 'daily') { refreshMenu(); U.show('screen-menu'); }
      else { renderMap(); U.show('screen-map'); }
    });
    document.getElementById('btn-hint').addEventListener('click', function () { U.audio.resume(); useHint(); });

    global.addEventListener('resize', onResize);
    global.addEventListener('orientationchange', function () { setTimeout(onResize, 120); });
    if (global.ResizeObserver) {
      var stage = document.getElementById('boardStage');
      new global.ResizeObserver(function () { if (document.getElementById('screen-board').classList.contains('active')) B.resize(); }).observe(stage);
    }
    document.addEventListener('visibilitychange', function () { if (!document.hidden) onResize(); });
  }

  function onResize() {
    U.setOrientation();
    drawMenuBg();
    if (document.getElementById('screen-board').classList.contains('active')) B.resize();
  }

  /* ---------------- boot ---------------- */
  function boot() {
    U.state = U.load();
    B.init(document.getElementById('grid'));
    B.setPalette(D.islands[0].palette);
    B.onTick = function () { U.audio.tick(); };
    B.onFound = onFound;
    B.onMiss = onMiss;
    B.onComplete = onComplete;
    wire();
    refreshMenu();
    drawMenuBg();
    U.setOrientation();
    U.show('screen-menu');
    if (!U.state.seenIntro) {
      U.state.seenIntro = true;
      U.save();
      setTimeout(showHow, 350);
    }
    global.WordSearchIslands = {
      mute: function (on) { U.state.sound = !on; U.save(); refreshMenu(); },
      version: '1.0.0'
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(typeof window !== 'undefined' ? window : globalThis);
