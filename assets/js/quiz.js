/*
 * quiz.js - practice questions and mock examinations.
 *
 * Question fields (question-bank.json):
 *   id, type (mcq | multi | tf | fill | scenario | case), q, scenario?, options?, answer,
 *   explanation, subject, chapter, topic, source ("D05 p.12"), origin, difficulty
 * origin: "source" (grounded in a cited source statement), "source-bank" (taken from a
 * practice or model-test document in the source set) or "learning" (additional learning question).
 */
(function () {
  'use strict';
  var P = window.PORTAL || { questions: [] };
  var esc = function (s) { return MD.esc(s == null ? '' : s); };
  var ORIGIN = {
    'source': ['From source', 'o-src'],
    'source-bank': ['Source practice set', 'o-bank'],
    'learning': ['Additional learning question', 'o-learn']
  };
  var TYPE = { mcq: 'Multiple choice', multi: 'Multiple select', tf: 'True or false', fill: 'Fill in the blank', scenario: 'Scenario', case: 'Case study' };
  var KEEP_ORDER = /\b(all|none|both|neither) of (the )?(above|these)|^(both|all of these|none)\b|\band\b.*\bonly\b|^[a-d] (and|&) [a-d]$/i;

  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function prepare(q, mix) {
    var order = (q.options || []).map(function (_, i) { return i; });
    if (mix && q.options && !q.options.some(function (o) { return KEEP_ORDER.test(o); })) order = shuffle(order);
    return { q: q, order: order };
  }
  function norm(s) { return String(s).toLowerCase().replace(/[₹,]/g, '').replace(/[^a-z0-9.%]+/g, ' ').trim(); }
  function isCorrect(q, r) {
    if (r == null || r === '') return false;
    switch (q.type) {
      case 'multi':
        var a = q.answer.slice().sort().join(','), b = [].concat(r).slice().sort().join(',');
        return a === b;
      case 'tf': return r === q.answer;
      case 'fill': return q.answer.some(function (x) { return norm(x) === norm(r); });
      default: return r === q.answer;
    }
  }
  function answerText(q) {
    if (q.type === 'tf') return q.answer ? 'True' : 'False';
    if (q.type === 'fill') return q.answer[0];
    if (q.type === 'multi') return q.answer.map(function (i) { return q.options[i]; }).join('; ');
    return q.options[q.answer];
  }
  function record(q, ok) {
    var a = Store.get().attempts;
    var x = a[q.id] || { n: 0, correct: 0 };
    x.n++; if (ok) x.correct++;
    x.last = Date.now(); x.lastCorrect = ok;
    a[q.id] = x;
    Store.save();
  }
  function badges(q) {
    var o = ORIGIN[q.origin] || ORIGIN.learning;
    var src = q.source ? '<a class="src" href="#/source/' + encodeURIComponent(String(q.source).split(/[\s,;]+/)[0]) + '">' + esc(q.source) + '</a>' : '';
    return '<div class="q-badges"><span class="tag">' + (TYPE[q.type] || q.type) + '</span><span class="tag ' + o[1] + '">' + o[0] + '</span>' +
      (q.topic ? '<span class="tag tag-topic">' + esc(q.topic) + '</span>' : '') + src + '</div>';
  }
  function body(view, name, response, locked) {
    var q = view.q;
    var h = '';
    if (q.scenario) h += '<div class="q-scenario">' + MD.inline(q.scenario) + '</div>';
    h += '<div class="q-text">' + MD.inline(q.q) + '</div>';
    if (q.type === 'tf') {
      h += '<div class="opts">' + [true, false].map(function (v) {
        return '<label class="opt' + (response === v ? ' sel' : '') + '"><input type="radio" name="' + name + '" value="' + v + '"' +
          (response === v ? ' checked' : '') + (locked ? ' disabled' : '') + '> ' + (v ? 'True' : 'False') + '</label>';
      }).join('') + '</div>';
    } else if (q.type === 'fill') {
      h += '<div class="opts"><input class="fill-in" type="text" name="' + name + '" value="' + esc(response || '') + '"' +
        (locked ? ' disabled' : '') + ' placeholder="Type your answer"></div>';
    } else {
      var multi = q.type === 'multi';
      if (multi) h += '<div class="hint">Select all that apply.</div>';
      h += '<div class="opts">' + view.order.map(function (oi, k) {
        var sel = multi ? (response || []).indexOf(oi) >= 0 : response === oi;
        return '<label class="opt' + (sel ? ' sel' : '') + '" data-oi="' + oi + '"><input type="' + (multi ? 'checkbox' : 'radio') + '" name="' + name +
          '" value="' + oi + '"' + (sel ? ' checked' : '') + (locked ? ' disabled' : '') + '><span class="opt-key">' +
          String.fromCharCode(65 + k) + '</span> <span>' + MD.inline(q.options[oi]) + '</span></label>';
      }).join('') + '</div>';
    }
    return h;
  }
  function readResponse(q, root, name) {
    if (q.type === 'fill') { var f = root.querySelector('input[name="' + name + '"]'); return f ? f.value.trim() : ''; }
    var checked = root.querySelectorAll('input[name="' + name + '"]:checked');
    if (q.type === 'multi') return Array.prototype.map.call(checked, function (c) { return +c.value; });
    if (!checked.length) return null;
    if (q.type === 'tf') return checked[0].value === 'true';
    return +checked[0].value;
  }
  function feedback(q, r) {
    var ok = isCorrect(q, r);
    return '<div class="fb ' + (ok ? 'fb-ok' : 'fb-bad') + '"><strong>' + (ok ? 'Correct.' : 'Not quite.') + '</strong> Answer: ' +
      MD.inline(answerText(q)) + (q.explanation ? '<div class="fb-exp">' + MD.inline(q.explanation) + '</div>' : '') + '</div>';
  }
  function markOptions(root, q) {
    if (q.type === 'tf' || q.type === 'fill') return;
    var right = q.type === 'multi' ? q.answer : [q.answer];
    Array.prototype.forEach.call(root.querySelectorAll('.opt'), function (l) {
      var oi = +l.dataset.oi;
      if (right.indexOf(oi) >= 0) l.classList.add('right');
      else if (l.classList.contains('sel')) l.classList.add('wrong');
    });
  }

  // ---------------- filters
  function filterQs(f) {
    var att = Store.get().attempts;
    return P.questions.filter(function (q) {
      if (f.subject && q.subject !== f.subject) return false;
      if (f.chapter && q.chapter !== f.chapter) return false;
      if (f.type && q.type !== f.type) return false;
      if (f.origin && q.origin !== f.origin) return false;
      if (f.status === 'new' && att[q.id]) return false;
      if (f.status === 'wrong' && !(att[q.id] && !att[q.id].lastCorrect)) return false;
      return true;
    });
  }
  function subjectOptions(sel) {
    return '<option value="">All subjects</option>' + P.subjects.map(function (s) {
      return '<option value="' + s.id + '"' + (sel === s.id ? ' selected' : '') + '>' + esc(s.title) + '</option>';
    }).join('');
  }
  function disclaimer() {
    return '<p class="disclaimer">These are practice questions prepared from your study material. They are not actual bank examination questions. ' +
      'Each question shows whether it comes from a source statement, a practice set in your documents, or was added for learning.</p>';
  }

  // ---------------- practice
  var pr = { list: [], i: 0, f: {}, answered: {} };
  function practice(root, f) {
    pr.f = f || {};
    pr.list = filterQs(pr.f);
    if (pr.f.shuffle) pr.list = shuffle(pr.list);
    pr.i = 0; pr.answered = {};
    if (pr.f.startId) pr.i = Math.max(0, pr.list.map(function (q) { return q.id; }).indexOf(pr.f.startId));
    drawPractice(root);
  }
  function drawPractice(root) {
    var f = pr.f;
    var types = Object.keys(TYPE).map(function (t) { return '<option value="' + t + '"' + (f.type === t ? ' selected' : '') + '>' + TYPE[t] + '</option>'; }).join('');
    var h = '<div class="page-head"><h1>' + (f.title || 'Practice questions') + '</h1>' + disclaimer() + '</div>' +
      '<form class="filters" id="pfForm">' +
      '<select name="subject">' + subjectOptions(f.subject) + '</select>' +
      '<select name="type"><option value="">All question types</option>' + types + '</select>' +
      '<select name="origin"><option value="">All origins</option>' + Object.keys(ORIGIN).map(function (o) {
        return '<option value="' + o + '"' + (f.origin === o ? ' selected' : '') + '>' + ORIGIN[o][0] + '</option>'; }).join('') + '</select>' +
      '<select name="status"><option value="">All questions</option><option value="new"' + (f.status === 'new' ? ' selected' : '') + '>Not attempted</option>' +
      '<option value="wrong"' + (f.status === 'wrong' ? ' selected' : '') + '>Last answered wrong</option></select>' +
      '<label class="chk"><input type="checkbox" name="shuffle"' + (f.shuffle ? ' checked' : '') + '> Shuffle</label>' +
      '<button class="btn" type="submit">Apply</button></form>';
    if (!pr.list.length) {
      h += '<div class="empty">No questions match these filters yet.</div>';
      root.innerHTML = h; bindFilters(root); return;
    }
    var q = pr.list[pr.i];
    var view = pr.answered[q.id] ? pr.answered[q.id].view : prepare(q, true);
    var done = pr.answered[q.id];
    h += '<div class="qcard" id="qcard"><div class="q-head"><span class="q-num">Question ' + (pr.i + 1) + ' of ' + pr.list.length + '</span>' + badges(q) + '</div>' +
      body(view, 'pq', done ? done.r : null, !!done) +
      (done ? feedback(q, done.r) : '') +
      '<div class="q-actions"><button class="btn btn-ghost" id="pPrev"' + (pr.i ? '' : ' disabled') + '>Previous</button>' +
      (done ? '' : '<button class="btn" id="pCheck">Check answer</button>') +
      '<button class="btn btn-ghost" id="pNext"' + (pr.i < pr.list.length - 1 ? '' : ' disabled') + '>Next</button>' +
      (q.chapter ? '<a class="btn btn-link" href="#/c/' + q.chapter + '">Study this topic</a>' : '') + '</div></div>';
    var stats = Object.keys(pr.answered).reduce(function (o, k) { o.n++; if (pr.answered[k].ok) o.c++; return o; }, { n: 0, c: 0 });
    h += '<p class="muted">This session: ' + stats.c + ' correct of ' + stats.n + ' answered.</p>';
    root.innerHTML = h;
    bindFilters(root);
    var card = root.querySelector('#qcard');
    if (done) markOptions(card, q);
    card.addEventListener('change', function () {
      Array.prototype.forEach.call(card.querySelectorAll('.opt'), function (l) { l.classList.toggle('sel', l.querySelector('input').checked); });
    });
    var chk = root.querySelector('#pCheck');
    if (chk) chk.onclick = function () {
      var r = readResponse(q, card, 'pq');
      if (r == null || r === '' || (Array.isArray(r) && !r.length)) { App.toast('Choose or type an answer first.'); return; }
      var ok = isCorrect(q, r);
      record(q, ok);
      pr.answered[q.id] = { r: r, ok: ok, view: view };
      drawPractice(root);
    };
    root.querySelector('#pPrev').onclick = function () { pr.i--; drawPractice(root); };
    root.querySelector('#pNext').onclick = function () { pr.i++; drawPractice(root); window.scrollTo(0, 0); };
  }
  function bindFilters(root) {
    var form = root.querySelector('#pfForm');
    form.onsubmit = function (e) {
      e.preventDefault();
      var nf = { title: pr.f.title };
      ['subject', 'type', 'origin', 'status'].forEach(function (k) { if (form[k].value) nf[k] = form[k].value; });
      nf.shuffle = form.shuffle.checked;
      practice(root, nf);
    };
  }

  // ---------------- mock exam
  var mk = null;
  function mockSetup(root) {
    if (mk && mk.running) { drawMock(root); return; }
    var hist = Store.get().mocks.slice(-5).reverse();
    var h = '<div class="page-head"><h1>Mock examination</h1>' + disclaimer() + '</div>' +
      '<form class="card mock-form" id="mkForm">' +
      '<div class="frow"><label>Number of questions <select name="n"><option>10</option><option selected>25</option><option>50</option><option>75</option><option>100</option></select></label>' +
      '<label>Time (minutes) <select name="mins"><option>10</option><option selected>20</option><option>30</option><option>45</option><option>60</option><option>90</option><option>120</option></select></label>' +
      '<label>Marks per question <select name="mark"><option selected>1</option><option>2</option></select></label>' +
      '<label>Negative marking <select name="neg"><option value="0" selected>None</option><option value="0.25">0.25 of marks</option><option value="0.33">One third of marks</option></select></label></div>' +
      '<fieldset><legend>Subjects</legend><div class="chk-grid">' + P.subjects.map(function (s) {
        var n = P.questions.filter(function (q) { return q.subject === s.id; }).length;
        return '<label class="chk"><input type="checkbox" name="subj" value="' + s.id + '"' + (n ? ' checked' : ' disabled') + '> ' + esc(s.title) + ' <span class="muted">(' + n + ')</span></label>';
      }).join('') + '</div></fieldset>' +
      '<fieldset><legend>Question sources</legend><div class="chk-grid">' + Object.keys(ORIGIN).map(function (o) {
        return '<label class="chk"><input type="checkbox" name="orig" value="' + o + '" checked> ' + ORIGIN[o][0] + '</label>';
      }).join('') + '</div></fieldset>' +
      '<button class="btn btn-lg" type="submit">Start mock examination</button></form>';
    if (hist.length) {
      h += '<h2>Recent attempts</h2><table class="tbl"><thead><tr><th>Date</th><th>Score</th><th>Correct</th><th>Time used</th></tr></thead><tbody>' +
        hist.map(function (m) {
          return '<tr><td>' + new Date(m.ts).toLocaleString() + '</td><td>' + m.pct + '%</td><td>' + m.correct + ' / ' + m.total + '</td><td>' + fmtTime(m.secs) + '</td></tr>';
        }).join('') + '</tbody></table>';
    }
    root.innerHTML = h;
    var form = root.querySelector('#mkForm');
    form.onsubmit = function (e) {
      e.preventDefault();
      var subj = Array.prototype.map.call(form.querySelectorAll('[name=subj]:checked'), function (c) { return c.value; });
      var orig = Array.prototype.map.call(form.querySelectorAll('[name=orig]:checked'), function (c) { return c.value; });
      var pool = P.questions.filter(function (q) { return subj.indexOf(q.subject) >= 0 && orig.indexOf(q.origin) >= 0; });
      if (!pool.length) { App.toast('No questions available for that selection.'); return; }
      var n = Math.min(+form.n.value, pool.length);
      mk = {
        running: true, i: 0, answers: {}, flags: {},
        qs: shuffle(pool).slice(0, n).map(function (q) { return prepare(q, true); }),
        mark: +form.mark.value, neg: +form.neg.value, secs: +form.mins.value * 60, start: Date.now()
      };
      if (n < +form.n.value) App.toast('Only ' + n + ' questions are available for that selection.');
      drawMock(root);
    };
  }
  function fmtTime(s) { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
  function left() { return mk.secs - (Date.now() - mk.start) / 1000; }
  function drawMock(root) {
    var v = mk.qs[mk.i];
    var name = 'mq';
    var h = '<div class="mock-bar"><strong>Mock examination</strong><span class="timer" id="mkTimer">' + fmtTime(left()) + '</span>' +
      '<button class="btn btn-danger" id="mkSubmit">Submit</button></div>' +
      '<div class="mock-wrap"><div class="qcard" id="qcard"><div class="q-head"><span class="q-num">Question ' + (mk.i + 1) + ' of ' + mk.qs.length + '</span>' +
      '<div class="q-badges"><span class="tag">' + (TYPE[v.q.type] || '') + '</span><span class="tag">' + mk.mark + ' mark' + (mk.mark > 1 ? 's' : '') + '</span></div></div>' +
      body(v, name, mk.answers[v.q.id], false) +
      '<div class="q-actions"><button class="btn btn-ghost" id="mkPrev"' + (mk.i ? '' : ' disabled') + '>Previous</button>' +
      '<button class="btn btn-ghost" id="mkFlag">' + (mk.flags[v.q.id] ? 'Unmark review' : 'Mark for review') + '</button>' +
      '<button class="btn btn-ghost" id="mkClear">Clear</button>' +
      '<button class="btn" id="mkNext">' + (mk.i < mk.qs.length - 1 ? 'Save and next' : 'Save') + '</button></div></div>' +
      '<aside class="palette"><div class="pal-title">Questions</div><div class="pal-grid">' + mk.qs.map(function (x, k) {
        var a = mk.answers[x.q.id];
        var answered = a != null && a !== '' && !(Array.isArray(a) && !a.length);
        return '<button class="pal' + (answered ? ' ans' : '') + (mk.flags[x.q.id] ? ' flag' : '') + (k === mk.i ? ' cur' : '') + '" data-k="' + k + '">' + (k + 1) + '</button>';
      }).join('') + '</div><div class="pal-legend"><span class="pal ans"></span> answered <span class="pal flag"></span> for review</div></aside></div>';
    root.innerHTML = h;
    var card = root.querySelector('#qcard');
    function keep() { mk.answers[v.q.id] = readResponse(v.q, card, name); }
    card.addEventListener('change', function () {
      keep();
      Array.prototype.forEach.call(card.querySelectorAll('.opt'), function (l) { l.classList.toggle('sel', l.querySelector('input').checked); });
    });
    card.addEventListener('input', keep);
    root.querySelector('#mkPrev').onclick = function () { keep(); mk.i--; drawMock(root); };
    root.querySelector('#mkNext').onclick = function () { keep(); if (mk.i < mk.qs.length - 1) mk.i++; drawMock(root); };
    root.querySelector('#mkFlag').onclick = function () { keep(); mk.flags[v.q.id] = !mk.flags[v.q.id]; drawMock(root); };
    root.querySelector('#mkClear').onclick = function () { delete mk.answers[v.q.id]; drawMock(root); };
    root.querySelector('.pal-grid').onclick = function (e) {
      var k = e.target.dataset && e.target.dataset.k; if (k == null) return; keep(); mk.i = +k; drawMock(root);
    };
    root.querySelector('#mkSubmit').onclick = function () {
      keep();
      var un = mk.qs.filter(function (x) { var a = mk.answers[x.q.id]; return a == null || a === '' || (Array.isArray(a) && !a.length); }).length;
      if (confirm((un ? un + ' question(s) are unanswered. ' : '') + 'Submit the examination now?')) finishMock(root);
    };
    clearInterval(mk.tick);
    mk.tick = setInterval(function () {
      var t = document.getElementById('mkTimer');
      if (!t || !mk || !mk.running) { clearInterval(mk && mk.tick); return; }
      var l = left();
      t.textContent = fmtTime(l);
      t.classList.toggle('low', l < 60);
      if (l <= 0) { keep(); finishMock(root, true); }
    }, 500);
  }
  function finishMock(root, timeout) {
    clearInterval(mk.tick);
    mk.running = false;
    var res = { ts: Date.now(), secs: Math.min(mk.secs, (Date.now() - mk.start) / 1000), total: mk.qs.length, correct: 0, wrong: 0, skipped: 0, score: 0, max: mk.qs.length * mk.mark, bySubject: {}, byTopic: {} };
    mk.qs.forEach(function (v) {
      var q = v.q, r = mk.answers[q.id];
      var skipped = r == null || r === '' || (Array.isArray(r) && !r.length);
      var ok = !skipped && isCorrect(q, r);
      if (!skipped) record(q, ok);
      if (ok) { res.correct++; res.score += mk.mark; } else if (skipped) res.skipped++; else { res.wrong++; res.score -= mk.mark * mk.neg; }
      [['bySubject', q.subject || 'other'], ['byTopic', q.chapter || q.topic || 'General']].forEach(function (p) {
        var o = res[p[0]][p[1]] = res[p[0]][p[1]] || { n: 0, c: 0 };
        o.n++; if (ok) o.c++;
      });
    });
    res.score = Math.round(res.score * 100) / 100;
    res.pct = Math.round(100 * Math.max(0, res.score) / res.max);
    Store.get().mocks.push(res);
    Store.save();
    mk.result = res;
    drawResult(root, timeout);
  }
  function subjTitle(id) { var s = P.subjects.filter(function (x) { return x.id === id; })[0]; return s ? s.title : id; }
  function drawResult(root, timeout) {
    var r = mk.result;
    var weak = Object.keys(r.byTopic).map(function (t) { var o = r.byTopic[t]; return { t: t, n: o.n, c: o.c, p: Math.round(100 * o.c / o.n) }; })
      .filter(function (x) { return x.p < 60; }).sort(function (a, b) { return a.p - b.p; });
    var h = '<div class="page-head"><h1>Mock examination result</h1>' + (timeout ? '<p class="warn">Time ran out, so the paper was submitted automatically.</p>' : '') + '</div>' +
      '<div class="stat-row"><div class="stat"><b>' + r.pct + '%</b><span>Score</span></div><div class="stat"><b>' + r.score + ' / ' + r.max + '</b><span>Marks</span></div>' +
      '<div class="stat"><b>' + r.correct + '</b><span>Correct</span></div><div class="stat"><b>' + r.wrong + '</b><span>Wrong</span></div>' +
      '<div class="stat"><b>' + r.skipped + '</b><span>Unanswered</span></div><div class="stat"><b>' + fmtTime(r.secs) + '</b><span>Time used</span></div></div>' +
      '<div class="grid2"><div class="card"><h2>By subject</h2>' + Object.keys(r.bySubject).map(function (s) {
        var o = r.bySubject[s], p = Math.round(100 * o.c / o.n);
        return '<div class="bar-row"><span>' + esc(subjTitle(s)) + '</span><div class="bar"><i style="width:' + p + '%"></i></div><span>' + o.c + '/' + o.n + '</span></div>';
      }).join('') + '</div><div class="card"><h2>Weak topics</h2>' + (weak.length ? '<ul class="weak">' + weak.map(function (w) {
        var ch = (P.chapters.filter(function (c) { return c.id === w.t; })[0]);
        return '<li>' + (ch ? '<a href="#/c/' + ch.id + '">' + esc(ch.title) + '</a>' : esc(w.t)) + ' <span class="muted">' + w.c + '/' + w.n + ' correct</span></li>';
      }).join('') + '</ul>' : '<p>No topic scored below 60% in this attempt.</p>') + '</div></div>' +
      '<h2>Answers and explanations</h2>' + mk.qs.map(function (v, k) {
        var q = v.q, a = mk.answers[q.id];
        var skipped = a == null || a === '' || (Array.isArray(a) && !a.length);
        return '<div class="qcard review" data-k="' + k + '"><div class="q-head"><span class="q-num">Q' + (k + 1) + (skipped ? ' (not answered)' : '') + '</span>' + badges(q) + '</div>' +
          body(v, 'rv' + k, a, true) + feedback(q, skipped ? null : a) + '</div>';
      }).join('') + '<p><button class="btn" id="mkAgain">New mock examination</button></p>';
    root.innerHTML = h;
    Array.prototype.forEach.call(root.querySelectorAll('.qcard.review'), function (c) { markOptions(c, mk.qs[+c.dataset.k].q); });
    root.querySelector('#mkAgain').onclick = function () { mk = null; mockSetup(root); };
    window.scrollTo(0, 0);
  }

  // ---------------- stats for dashboard
  function stats() {
    var att = Store.get().attempts;
    var ids = Object.keys(att);
    var n = 0, c = 0;
    ids.forEach(function (k) { n += att[k].n; c += att[k].correct; });
    var bySubject = {};
    P.questions.forEach(function (q) {
      var a = att[q.id]; if (!a) return;
      var o = bySubject[q.subject] = bySubject[q.subject] || { n: 0, c: 0 };
      o.n += a.n; o.c += a.correct;
    });
    return { attempted: ids.length, total: P.questions.length, answers: n, correct: c, pct: n ? Math.round(100 * c / n) : 0, bySubject: bySubject };
  }

  window.Quiz = {
    practice: practice, mock: mockSetup, stats: stats, isCorrect: isCorrect,
    running: function () { return !!(mk && mk.running); },
    ORIGIN: ORIGIN, TYPE: TYPE
  };
})();
