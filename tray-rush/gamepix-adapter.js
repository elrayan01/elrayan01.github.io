/*
 * gamepix-adapter.js  -  Tray Rush
 * ---------------------------------------------------------------------------
 * Every GamePix SDK v3 hook the game needs lives in this one file.
 * The game only ever touches window.GamePixAdapter. Nothing here draws,
 * loads a script or does network work of its own.
 *
 * Interface (identical to the Canyon Swing adapter):
 *   GamePixAdapter.init()                 once at boot
 *   GamePixAdapter.loadingStarted()       load begins      -> lifecycle.loading(0)
 *   GamePixAdapter.loadingCompleted()     menu ready       -> loading(100) + loaded()
 *   GamePixAdapter.gameplayStarted()      a level begins   -> lifecycle.gameStart()
 *   GamePixAdapter.gameplayEnded()        level left/over  -> sadMoment on loss
 *   GamePixAdapter.adBreak(reason, done)  interstitial; done() is ALWAYS called
 *   GamePixAdapter.setMuted(bool)         report sound state
 *   GamePixAdapter.submitScore(n)         optional leaderboard hook
 *   GamePixAdapter.onPause(fn)            portal asks the game to pause
 *   GamePixAdapter.onResume(fn)           portal asks the game to resume
 * Additive helpers: loadingProgress(p), happyMoment(type), sadMoment(type).
 *
 * Every call is feature-detected. With the SDK absent, missing or still
 * loading, each hook falls back to a no-op and the game runs normally.
 * ---------------------------------------------------------------------------
 */
(function (global) {
  'use strict';

  var pauseHandlers = [];
  var resumeHandlers = [];
  var loadedDone = false;   // lifecycle.loaded() has settled (or was skipped)
  var gameStarted = false;
  var muted = false;

  function sdk() {
    return (typeof global.GamePix !== 'undefined' && global.GamePix) ? global.GamePix : null;
  }
  function part(name) {
    var g = sdk();
    return (g && g[name] && typeof g[name] === 'object') ? g[name] : null;
  }
  function call(fn, args) {
    try {
      if (typeof fn === 'function') return fn.apply(null, args || []);
    } catch (e) {
      /* A failing SDK call must never break the game. */
    }
    return null;
  }

  function emitPause() {
    for (var i = 0; i < pauseHandlers.length; i++) {
      try { pauseHandlers[i](); } catch (e) {}
    }
  }
  function emitResume() {
    for (var i = 0; i < resumeHandlers.length; i++) {
      try { resumeHandlers[i](); } catch (e) {}
    }
  }

  function loading(pct) {
    var lc = part('lifecycle');
    if (!lc || typeof lc.loading !== 'function') return;
    var v = Math.max(0, Math.min(100, Math.round(pct)));
    call(lc.loading, [v]);
  }

  function markLoaded() {
    if (loadedDone) return;
    loadedDone = true;
  }

  var GamePixAdapter = {
    /* True once the SDK object answered a call. Useful for diagnostics only. */
    available: false,

    init: function () {
      var ev = part('events');
      if (!ev || typeof ev.on !== 'function') return;
      GamePixAdapter.available = true;
      /* Pause and resume are mandatory for every game. Handlers are
       * idempotent on the game side, so repeated calls are harmless. */
      call(ev.on, ['pause', function () { emitPause(); }]);
      call(ev.on, ['resume', function () { emitResume(); }]);
    },

    loadingStarted: function () {
      loading(0);
    },

    loadingProgress: function (pct) {
      loading(pct);
    },

    loadingCompleted: function () {
      loading(100);
      var lc = part('lifecycle');
      if (!lc || typeof lc.loaded !== 'function') { markLoaded(); return; }
      var res = call(lc.loaded, []);
      if (!res || typeof res.then !== 'function') { markLoaded(); return; }
      /* loaded() always resolves, but race it anyway so a silent SDK can
       * never hold the menu back. */
      var timer = setTimeout(markLoaded, 1500);
      res.then(
        function () { clearTimeout(timer); markLoaded(); },
        function () { clearTimeout(timer); markLoaded(); }
      );
    },

    gameplayStarted: function () {
      var lc = part('lifecycle');
      if (!lc || typeof lc.gameStart !== 'function') return;
      if (gameStarted) return;
      var ok = call(lc.gameStart, []);
      if (ok !== false) gameStarted = true;
    },

    gameplayEnded: function () {
      /* Nothing to report here: happy/sad moments are explicit. */
    },

    /* Must always call done(), including on failure or when the SDK is
     * absent, or the game would hang waiting for the ad. */
    adBreak: function (reason, done) {
      var finished = false;
      function finish() {
        if (finished) return;
        finished = true;
        if (typeof done === 'function') done();
      }
      var a = part('ads');
      if (!a || typeof a.interstitial !== 'function' || !loadedDone) { finish(); return; }
      /* Outside a GamePix Player frame there is nobody to serve an ad, and
       * the request would just sit there. Standalone play skips it. */
      try {
        if (window.parent === window) { finish(); return; }
      } catch (e) { /* cross-origin parent means we are framed */ }
      var res = call(a.interstitial, []);
      if (!res || typeof res.then !== 'function') { finish(); return; }
      res.then(finish, finish);
      /* Safety net: an SDK promise that never settles must not freeze the game. */
      setTimeout(finish, 60000);
    },

    setMuted: function (m) {
      muted = !!m;
      var g = sdk();
      if (!g) return;
      /* v3 has no single documented mute call, so probe the plausible ones
       * and ignore whatever is missing. */
      if (g.audio && typeof g.audio.setMuted === 'function') call(g.audio.setMuted, [muted]);
      else if (typeof g.setSoundState === 'function') call(g.setSoundState, [muted]);
      else if (typeof g.setMute === 'function') call(g.setMute, [muted]);
    },

    /* No leaderboard in v3. Kept so the interface matches the older build. */
    submitScore: function (n) {
      var g = sdk();
      if (g && typeof g.submitScore === 'function') call(g.submitScore, [n]);
    },

    happyMoment: function (type) {
      var g = sdk();
      if (!g || typeof g.happyMoment !== 'function' || !loadedDone) return;
      call(g.happyMoment, [type || 'level_complete']);
    },

    sadMoment: function (type) {
      var g = sdk();
      if (!g || typeof g.sadMoment !== 'function' || !loadedDone) return;
      call(g.sadMoment, [type || 'game_over']);
    },

    onPause: function (fn) {
      if (typeof fn === 'function') pauseHandlers.push(fn);
    },

    onResume: function (fn) {
      if (typeof fn === 'function') resumeHandlers.push(fn);
    },

    /* Diagnostics used by the test harness only. */
    _state: function () {
      return { available: GamePixAdapter.available, loaded: loadedDone, started: gameStarted, muted: muted };
    }
  };

  global.GamePixAdapter = GamePixAdapter;
})(typeof window !== 'undefined' ? window : this);
