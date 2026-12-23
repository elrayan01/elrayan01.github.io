/* GamePix SDK bridge. Every call is guarded: if the SDK script is blocked or
   missing (local file, other portal, offline) the game still runs. */
window.GP = (function () {
  'use strict';
  function sdk() {
    try {
      return (window.GamePix && typeof window.GamePix === 'object') ? window.GamePix : null;
    } catch (e) { return null; }
  }
  function call(path, args) {
    var s = sdk();
    if (!s) return undefined;
    try {
      var parts = path.split('.'), node = s;
      for (var i = 0; i < parts.length - 1; i++) node = node[parts[i]];
      var fn = node[parts[parts.length - 1]];
      if (typeof fn !== 'function') return undefined;
      return fn.apply(node, args || []);
    } catch (e) { return undefined; }
  }
  function pct(n) { call('lifecycle.loading', [Math.max(0, Math.min(100, Math.round(n)))]); }

  return {
    present: function () { return !!sdk(); },
    loading: pct,
    loaded: function () {
      var p = call('lifecycle.loaded', []);
      return (p && typeof p.then === 'function') ? p : Promise.resolve();
    },
    gameStart: function () { call('lifecycle.gameStart', []); },
    happy: function (type) { call('happyMoment', [type || 'level_complete']); },
    sad: function (type) { call('sadMoment', [type || 'game_over']); },
    lang: function () { var l = call('lang', []); return typeof l === 'string' ? l : 'en'; },
    onPause: function (cb) {
      var un = call('events.on', ['pause', function () { try { cb(); } catch (e) {} }]);
      return typeof un === 'function' ? un : function () {};
    },
    onResume: function (cb) {
      var un = call('events.on', ['resume', function () { try { cb(); } catch (e) {} }]);
      return typeof un === 'function' ? un : function () {};
    },
    // Always settles: a missing SDK, a thrown error or a silent ad never freezes play.
    interstitial: function (timeoutMs) {
      var ms = timeoutMs || 4200;
      return new Promise(function (resolve) {
        var done = false;
        function finish(v) { if (!done) { done = true; resolve(v); } }
        var timer = setTimeout(function () { finish({ success: false, message: 'timeout' }); }, ms);
        var p;
        try { p = call('ads.interstitial', []); } catch (e) { p = null; }
        if (p && typeof p.then === 'function') {
          p.then(function (r) { clearTimeout(timer); finish(r || { success: false }); })
           .catch(function () { clearTimeout(timer); finish({ success: false, message: 'error' }); });
        } else { clearTimeout(timer); finish({ success: false, message: 'no-sdk' }); }
      });
    }
  };
})();
