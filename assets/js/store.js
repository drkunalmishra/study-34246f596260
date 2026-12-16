/* store.js - progress, bookmarks and settings saved in the browser's localStorage. */
(function () {
  'use strict';
  var KEY = 'promoPortal.v1';
  var mem = null;
  var defaults = function () {
    return {
      completed: {},      // chapterId -> timestamp
      bookmarks: {},      // "chapterId:block" -> {ch, b, text, ts}
      highlights: {},     // chapterId -> [block numbers]
      attempts: {},       // questionId -> {n, correct, last, lastCorrect}
      mocks: [],          // [{ts, score, max, pct, correct, total, secs, bySubject, byTopic}]
      flash: {},          // cardId -> {box, seen, last}
      revision: {},       // revision chapter id -> timestamp
      audioPos: {},       // chapterId -> {b, sec, ts}
      visited: {},        // chapterId -> timestamp
      last: null,         // {route, title, ts}
      settings: { rate: 1, voice: '', follow: true, font: 0 }
    };
  };
  function load() {
    if (mem) return mem;
    try { mem = JSON.parse(localStorage.getItem(KEY)) || defaults(); }
    catch (e) { mem = defaults(); }
    var d = defaults();
    Object.keys(d).forEach(function (k) { if (mem[k] === undefined) mem[k] = d[k]; });
    Object.keys(d.settings).forEach(function (k) { if (mem.settings[k] === undefined) mem.settings[k] = d.settings[k]; });
    return mem;
  }
  var timer = null;
  function save() {
    clearTimeout(timer);
    timer = setTimeout(function () {
      try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { /* storage full or disabled */ }
    }, 150);
  }
  window.Store = {
    get: function () { return load(); },
    save: save,
    saveNow: function () { try { localStorage.setItem(KEY, JSON.stringify(load())); } catch (e) {} },
    reset: function () { mem = defaults(); this.saveNow(); },
    exportJSON: function () { return JSON.stringify(load(), null, 2); },
    importJSON: function (txt) { var o = JSON.parse(txt); try { localStorage.setItem(KEY, JSON.stringify(o)); mem = null; load(); } catch (e) { mem = o; } },
    available: (function () { try { localStorage.setItem('__t', '1'); localStorage.removeItem('__t'); return true; } catch (e) { return false; } })()
  };
})();
