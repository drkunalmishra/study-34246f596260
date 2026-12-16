/*
 * flashcards.js - flashcard decks with show-answer and self-assessment.
 * Uses a simple Leitner system: "Again" sends a card to box 1, "Hard" keeps it,
 * "Good" moves it up one box and "Easy" up two (maximum box 5). Lower boxes come first.
 *
 * Card fields: id, kind (definition | abbreviation | regulatory | figure | process | formula),
 *   front, back, subject, chapter, source, origin (source | learning)
 */
(function () {
  'use strict';
  var P = window.PORTAL || { flashcards: [] };
  var esc = function (s) { return MD.esc(s == null ? '' : s); };
  var KINDS = { definition: 'Definitions', abbreviation: 'Abbreviations', regulatory: 'Regulatory concepts', figure: 'Important figures', process: 'Processes', formula: 'Ratios and formulas' };
  var fc = { deck: [], i: 0, flipped: false, f: {}, session: { again: 0, hard: 0, good: 0, easy: 0 } };

  function box(id) { var x = Store.get().flash[id]; return x ? x.box : 0; }
  function build(f) {
    var list = P.flashcards.filter(function (c) {
      return (!f.subject || c.subject === f.subject) && (!f.kind || c.kind === f.kind) && (!f.chapter || c.chapter === f.chapter);
    });
    // weakest first, then shuffle within a box
    list = list.map(function (c) { return { c: c, k: box(c.id) * 10 + Math.random() }; })
      .sort(function (a, b) { return a.k - b.k; }).map(function (x) { return x.c; });
    return list;
  }
  function open(root, f) {
    fc.f = f || {};
    fc.deck = build(fc.f);
    fc.i = 0; fc.flipped = false; fc.session = { again: 0, hard: 0, good: 0, easy: 0 };
    draw(root);
  }
  function rate(card, how) {
    var s = Store.get().flash;
    var x = s[card.id] || { box: 0, seen: 0 };
    x.seen++; x.last = Date.now();
    x.box = how === 'again' ? 1 : how === 'hard' ? Math.max(1, x.box) : how === 'good' ? Math.min(5, x.box + 1) : Math.min(5, x.box + 2);
    s[card.id] = x;
    fc.session[how]++;
    Store.save();
  }
  function draw(root) {
    var f = fc.f;
    var h = '<div class="page-head"><h1>Flashcards</h1><p class="muted">Read the prompt, recall the answer, then reveal it and rate yourself honestly. Cards you find hard come back sooner.</p></div>' +
      '<form class="filters" id="fcForm"><select name="subject"><option value="">All subjects</option>' + P.subjects.map(function (s) {
        return '<option value="' + s.id + '"' + (f.subject === s.id ? ' selected' : '') + '>' + esc(s.title) + '</option>'; }).join('') + '</select>' +
      '<select name="kind"><option value="">All card types</option>' + Object.keys(KINDS).map(function (k) {
        var n = P.flashcards.filter(function (c) { return c.kind === k; }).length;
        return '<option value="' + k + '"' + (f.kind === k ? ' selected' : '') + '>' + KINDS[k] + ' (' + n + ')</option>'; }).join('') + '</select>' +
      '<button class="btn" type="submit">Start deck</button></form>';
    if (!fc.deck.length) {
      root.innerHTML = h + '<div class="empty">No flashcards match this selection yet.</div>';
      bind(root); return;
    }
    if (fc.i >= fc.deck.length) {
      var s = fc.session;
      root.innerHTML = h + '<div class="card center"><h2>Deck finished</h2><p>Again: ' + s.again + ' &middot; Hard: ' + s.hard + ' &middot; Good: ' + s.good + ' &middot; Easy: ' + s.easy + '</p>' +
        '<button class="btn" id="fcRestart">Go through again</button></div>';
      bind(root);
      root.querySelector('#fcRestart').onclick = function () { open(root, fc.f); };
      return;
    }
    var c = fc.deck[fc.i];
    var mastered = P.flashcards.filter(function (x) { return box(x.id) >= 4; }).length;
    h += '<div class="fc-meta"><span>Card ' + (fc.i + 1) + ' of ' + fc.deck.length + '</span><span>' + mastered + ' of ' + P.flashcards.length + ' cards well known</span></div>' +
      '<div class="flash' + (fc.flipped ? ' flipped' : '') + '" id="fcCard" tabindex="0" role="button" aria-label="Flashcard, press to reveal answer">' +
      '<div class="fc-face fc-front"><span class="tag">' + (KINDS[c.kind] || c.kind) + '</span>' +
      (c.origin === 'learning' ? '<span class="tag o-learn">Added for learning</span>' : '') +
      '<div class="fc-text">' + MD.inline(c.front) + '</div><div class="muted">Tap or press Space to reveal</div></div>' +
      '<div class="fc-face fc-back"><div class="fc-text">' + MD.inline(c.back) + '</div>' +
      (c.source ? '<a class="src" href="#/source/' + encodeURIComponent(String(c.source).split(/[\s,;]+/)[0]) + '">' + esc(c.source) + '</a>' : '') +
      (c.chapter ? ' <a class="btn-link" href="#/c/' + c.chapter + '">Study topic</a>' : '') + '</div></div>' +
      '<div class="fc-actions">' + (fc.flipped ?
        '<button class="btn btn-again" data-r="again">Again</button><button class="btn btn-hard" data-r="hard">Hard</button>' +
        '<button class="btn btn-good" data-r="good">Good</button><button class="btn btn-easy" data-r="easy">Easy</button>' :
        '<button class="btn" id="fcShow">Show answer</button>') +
      (Player.hasTTS ? '<button class="btn btn-ghost" id="fcSay" title="Read card aloud">&#128266; Listen</button>' : '') + '</div>';
    root.innerHTML = h;
    bind(root);
    var card = root.querySelector('#fcCard');
    function flip() { fc.flipped = !fc.flipped; draw(root); }
    card.onclick = flip;
    card.onkeydown = function (e) { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(); } };
    var show = root.querySelector('#fcShow'); if (show) show.onclick = flip;
    Array.prototype.forEach.call(root.querySelectorAll('[data-r]'), function (b) {
      b.onclick = function () { rate(c, b.dataset.r); fc.i++; fc.flipped = false; draw(root); };
    });
    var say = root.querySelector('#fcSay');
    if (say) say.onclick = function () {
      speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(Player.speakable(MD.plain(fc.flipped ? c.back : c.front)));
      var sel = document.getElementById('plVoice');
      var v = speechSynthesis.getVoices().filter(function (x) { return x.name === sel.value; })[0];
      if (v) u.voice = v;
      u.rate = parseFloat(document.getElementById('plRate').value) || 1;
      speechSynthesis.speak(u);
    };
    card.focus();
  }
  function bind(root) {
    var form = root.querySelector('#fcForm');
    form.onsubmit = function (e) {
      e.preventDefault();
      open(root, { subject: form.subject.value || undefined, kind: form.kind.value || undefined });
    };
  }
  function stats() {
    var s = Store.get().flash;
    var seen = Object.keys(s).length;
    var known = P.flashcards.filter(function (c) { return box(c.id) >= 4; }).length;
    return { total: P.flashcards.length, seen: seen, known: known };
  }
  window.Flash = { open: open, stats: stats, KINDS: KINDS };
})();
