/*
 * app.js - navigation, dashboard, study mode, search, bookmarks and settings.
 * Routes (hash based so the app works from file:// without a server):
 *   #/home  #/subject/<id>  #/subject/<id>/questions  #/subject/<id>/flashcards
 *   #/c/<chapterId>[/<sectionIndex>]  #/master  #/revision  #/practice  #/mock
 *   #/flashcards  #/saved  #/sources  #/source/<id>  #/search/<query>  #/settings
 */
(function () {
  'use strict';
  if (window.LEGACY_BROWSER) return;
  var P = window.PORTAL;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return MD.esc(s == null ? '' : s); };
  var main, side, tabsEl;
  var cur = { route: '', chapter: null, tab: 'home' };

  if (!P) {
    document.addEventListener('DOMContentLoaded', function () {
      document.getElementById('main').innerHTML = '<div class="empty"><h1>Content not built yet</h1><p>Run <code>node tools/build.js</code> in the portal folder, then reload.</p></div>';
    });
    return;
  }

  var CH = {}; P.chapters.forEach(function (c) { CH[c.id] = c; });
  var SRC = {}; P.sources.forEach(function (s) { SRC[s.id] = s; });
  var SUBJ = {}; P.subjects.forEach(function (s) { SUBJ[s.id] = s; });
  var STUDY_TYPES = { document: 1, consolidated: 1, master: 1 };
  var TYPE_LABEL = { document: 'Document notes', consolidated: 'Consolidated notes', master: 'Master consolidated notes', revision: 'Quick revision' };

  function chaptersOf(subject, type) {
    return P.chapters.filter(function (c) { return (subject == null || c.subject === subject) && (!type || c.type === type); });
  }
  function studyChapters() { return P.chapters.filter(function (c) { return STUDY_TYPES[c.type]; }); }
  function isDone(id) { return !!Store.get().completed[id]; }
  function pct(a, b) { return b ? Math.round(100 * a / b) : 0; }
  function ago(ts) {
    if (!ts) return 'never';
    var m = Math.round((Date.now() - ts) / 60000);
    if (m < 1) return 'just now'; if (m < 60) return m + ' min ago';
    var h = Math.round(m / 60); if (h < 24) return h + ' h ago';
    return Math.round(h / 24) + ' days ago';
  }
  function toast(msg) {
    var t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(t._h); t._h = setTimeout(function () { t.classList.remove('show'); }, 3200);
  }

  // ---------------------------------------------------------------- tabs
  function tabList() {
    var t = [{ id: 'home', title: 'Dashboard', href: '#/home' }];
    P.subjects.slice().sort(function (a, b) { return (a.order || 0) - (b.order || 0); }).forEach(function (s) {
      t.push({ id: 's:' + s.id, title: s.short || s.title, href: '#/subject/' + s.id, subject: true });
    });
    t.push({ id: 'master', title: 'Master Notes', href: '#/master', tool: true });
    t.push({ id: 'revision', title: 'Quick Revision', href: '#/revision', tool: true });
    t.push({ id: 'practice', title: 'Practice', href: '#/practice', tool: true });
    t.push({ id: 'mock', title: 'Mock Exam', href: '#/mock', tool: true });
    t.push({ id: 'flashcards', title: 'Flashcards', href: '#/flashcards', tool: true });
    t.push({ id: 'saved', title: 'Saved', href: '#/saved', tool: true });
    t.push({ id: 'sources', title: 'Sources', href: '#/sources', tool: true });
    return t;
  }
  function drawTabs() {
    var first = true;
    tabsEl.innerHTML = '<div class="tabs-inner">' + tabList().map(function (t) {
      var sep = t.tool && first ? (first = false, '<span class="tab-sep"></span>') : '';
      return sep + '<a class="tab' + (t.tool ? ' tab-tool' : '') + (cur.tab === t.id ? ' active' : '') + '" href="' + t.href + '" data-tab="' + t.id + '">' + esc(t.title) + '</a>';
    }).join('') + '</div>';
    var a = $('.tab.active', tabsEl);
    if (a && a.scrollIntoView) a.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  // ---------------------------------------------------------------- side nav
  function navItem(href, label, opts) {
    opts = opts || {};
    return '<a class="vtab' + (opts.active ? ' active' : '') + (opts.done ? ' done' : '') + '" href="' + href + '">' +
      (opts.badge ? '<span class="vt-badge">' + esc(opts.badge) + '</span>' : '') + '<span class="vt-label">' + esc(label) + '</span>' +
      (opts.done ? '<span class="vt-check" title="Completed">&#10003;</span>' : '') + '</a>';
  }
  function chapterNav(list, activeId) {
    return list.map(function (c) {
      var badge = c.type === 'document' ? (c.sources[0] || '') : c.type === 'consolidated' ? 'CN' : c.type === 'master' ? 'MN' : 'QR';
      return navItem('#/c/' + c.id, c.title, { active: c.id === activeId, done: isDone(c.id) || Store.get().revision[c.id], badge: badge });
    }).join('');
  }
  function drawSide(kind, ctx) {
    var h = '';
    if (kind === 'subject') {
      var s = SUBJ[ctx.subject];
      var docs = chaptersOf(s.id, 'document'), cons = chaptersOf(s.id, 'consolidated'), rev = chaptersOf(s.id, 'revision');
      var done = docs.concat(cons).filter(function (c) { return isDone(c.id); }).length;
      h += '<div class="side-head"><a href="#/subject/' + s.id + '" class="side-title' + (ctx.active === 'overview' ? ' active' : '') + '">' + esc(s.title) + '</a>' +
        '<div class="side-prog"><div class="bar"><i style="width:' + pct(done, docs.length + cons.length) + '%"></i></div><span>' + done + ' / ' + (docs.length + cons.length) + ' done</span></div></div>';
      if (cons.length) h += '<div class="side-group">Consolidated notes</div>' + chapterNav(cons, ctx.active);
      if (docs.length) h += '<div class="side-group">Documents</div>' + chapterNav(docs, ctx.active);
      h += '<div class="side-group">Practise this subject</div>' +
        navItem('#/subject/' + s.id + '/questions', 'Important questions', { active: ctx.active === 'questions', badge: 'Q' }) +
        navItem('#/subject/' + s.id + '/flashcards', 'Flashcards', { active: ctx.active === 'flashcards', badge: 'FC' }) +
        chapterNav(rev, ctx.active);
    } else if (kind === 'master') {
      h += '<div class="side-head"><a class="side-title' + (ctx.active === 'overview' ? ' active' : '') + '" href="#/master">Master Consolidated Notes</a><p class="muted small">Primary study material, consolidated across all source documents.</p></div>' +
        chapterNav(chaptersOf(null, 'master'), ctx.active);
    } else if (kind === 'revision') {
      h += '<div class="side-head"><a class="side-title' + (ctx.active === 'overview' ? ' active' : '') + '" href="#/revision">Quick Revision</a></div>' +
        chapterNav(chaptersOf('all', 'revision'), ctx.active);
      var subjRev = P.chapters.filter(function (c) { return c.type === 'revision' && c.subject !== 'all'; });
      if (subjRev.length) h += '<div class="side-group">By subject</div>' + chapterNav(subjRev, ctx.active);
    }
    side.innerHTML = h;
    document.body.classList.toggle('no-side', !h);
  }

  // ---------------------------------------------------------------- dashboard
  function viewHome() {
    cur.tab = 'home'; drawSide(null);
    var st = Store.get();
    var study = studyChapters();
    var done = study.filter(function (c) { return isDone(c.id); });
    var qs = Quiz.stats(), fs = Flash.stats();
    var mocks = st.mocks.slice(-10);
    var marks = Object.keys(st.bookmarks).map(function (k) { return st.bookmarks[k]; }).sort(function (a, b) { return b.ts - a.ts; });
    var revs = P.chapters.filter(function (c) { return c.type === 'revision'; });
    var pending = study.filter(function (c) { return !isDone(c.id); }).slice(0, 6);
    var m = P.meta;
    var dupes = P.sources.length - m.uniqueSources;

    var h = '<div class="page-head dash-head"><div><h1>Dashboard</h1><p class="muted">Your study progress is saved in this browser.</p></div></div>';
    // continue learning
    var last = st.last && st.last.route ? st.last : null;
    var lastCh = last && last.ch && CH[last.ch];
    var pos = lastCh && st.audioPos[lastCh.id];
    h += '<div class="continue card">' + (lastCh ?
      '<div><div class="eyebrow">Continue learning</div><h2><a href="#/c/' + lastCh.id + '">' + esc(lastCh.title) + '</a></h2><p class="muted">' +
      esc(TYPE_LABEL[lastCh.type] || '') + ' &middot; last opened ' + ago(last.ts) + (pos ? ' &middot; audio paused part-way' : '') + '</p></div>' +
      '<div class="continue-actions"><a class="btn" href="#' + last.route + '">Resume reading</a>' +
      (Player.hasTTS || Player.hasMp3(lastCh) ? '<button class="btn btn-ghost" id="contListen">&#9654; ' + (pos ? 'Resume listening' : 'Listen') + '</button>' : '') + '</div>' :
      '<div><div class="eyebrow">Start here</div><h2>Begin with the Master Consolidated Notes</h2><p class="muted">They bring together every source document by topic.</p></div>' +
      '<div class="continue-actions"><a class="btn" href="#/master">Open Master Notes</a></div>') + '</div>';

    h += '<div class="stat-row">' +
      stat(m.sourceCount, 'Source files', dupes ? dupes + ' exact duplicate' + (dupes > 1 ? 's' : '') + ', ' + m.uniqueSources + ' unique' : 'all unique', '#/sources') +
      stat(m.processed + ' / ' + m.uniqueSources, 'Documents processed', pct(m.processed, m.uniqueSources) + '% of unique documents', '#/sources') +
      stat(P.chapters.length, 'Learning chapters', study.length + ' study, ' + revs.length + ' revision') +
      stat(done.length + ' / ' + study.length, 'Topics completed', (study.length - done.length) + ' pending') +
      stat(qs.attempted + ' / ' + qs.total, 'Questions attempted', qs.answers ? qs.pct + '% answered correctly' : 'none answered yet', '#/practice') +
      stat(mocks.length ? mocks[mocks.length - 1].pct + '%' : '–', 'Last mock score', mocks.length ? 'best ' + Math.max.apply(null, mocks.map(function (x) { return x.pct; })) + '%' : 'no mock taken yet', '#/mock') +
      stat(marks.length, 'Bookmarks', fs.known + ' of ' + fs.total + ' flashcards well known', '#/saved') +
      '</div>';

    // subject progress
    h += '<div class="grid2"><div class="card"><h2>Subject-wise progress</h2>' + P.subjects.map(function (s) {
      var list = chaptersOf(s.id).filter(function (c) { return STUDY_TYPES[c.type]; });
      var d = list.filter(function (c) { return isDone(c.id); }).length;
      var q = qs.bySubject[s.id];
      return '<div class="bar-row"><a href="#/subject/' + s.id + '">' + esc(s.title) + '</a><div class="bar"><i style="width:' + pct(d, list.length) + '%"></i></div>' +
        '<span>' + d + '/' + list.length + (q ? ' &middot; ' + pct(q.c, q.n) + '% quiz' : '') + '</span></div>';
    }).join('') + '</div>';

    // mock chart + revision
    h += '<div class="card"><h2>Mock examination scores</h2>' + (mocks.length ? '<div class="mini-chart">' + mocks.map(function (x) {
      return '<div class="mc-col" title="' + new Date(x.ts).toLocaleDateString() + ': ' + x.pct + '%"><i style="height:' + Math.max(3, x.pct) + '%"></i><span>' + x.pct + '</span></div>';
    }).join('') + '</div>' : '<p class="muted">Take a mock examination to see your score trend.</p><a class="btn btn-ghost" href="#/mock">Start a mock exam</a>') +
      '<h2>Revision status</h2>' + (revs.length ? '<ul class="plain">' + revs.map(function (r) {
        return '<li><a href="#/c/' + r.id + '">' + esc(r.title) + '</a> <span class="muted">' + (st.revision[r.id] ? 'revised ' + ago(st.revision[r.id]) : 'not yet revised') + '</span></li>';
      }).join('') + '</ul>' : '<p class="muted">Revision sets appear here once content is built.</p>') + '</div></div>';

    // pending + weak + bookmarks
    var weak = weakTopics();
    h += '<div class="grid3"><div class="card"><h2>Pending topics</h2>' + (pending.length ? '<ul class="plain">' + pending.map(function (c) {
      return '<li><a href="#/c/' + c.id + '">' + esc(c.title) + '</a> <span class="muted">' + c.minutes + ' min</span></li>'; }).join('') + '</ul>' : '<p>All topics are marked complete.</p>') + '</div>' +
      '<div class="card"><h2>Topics to strengthen</h2>' + (weak.length ? '<ul class="plain">' + weak.slice(0, 6).map(function (w) {
        return '<li><a href="#/c/' + w.id + '">' + esc(w.title) + '</a> <span class="muted">' + w.p + '% correct</span></li>'; }).join('') + '</ul>' :
        '<p class="muted">Answer a few practice questions per topic to see weak areas here.</p>') + '</div>' +
      '<div class="card"><h2>Recent bookmarks</h2>' + (marks.length ? '<ul class="plain">' + marks.slice(0, 5).map(function (b) {
        return '<li><a href="#/c/' + b.ch + '/b' + b.b + '">' + esc(b.text.slice(0, 90)) + (b.text.length > 90 ? '…' : '') + '</a></li>'; }).join('') + '</ul>' :
        '<p class="muted">Use the star beside any paragraph to bookmark it.</p>') + '</div></div>';
    main.innerHTML = h;
    var cl = $('#contListen');
    if (cl) cl.onclick = function () { location.hash = '#/c/' + lastCh.id; setTimeout(function () { Player.playChapter(lastCh, false); }, 80); };
  }
  function stat(v, label, sub, href) {
    var inner = '<b>' + v + '</b><span>' + esc(label) + '</span>' + (sub ? '<small>' + sub + '</small>' : '');
    return href ? '<a class="stat" href="' + href + '">' + inner + '</a>' : '<div class="stat">' + inner + '</div>';
  }
  function weakTopics() {
    var att = Store.get().attempts, by = {};
    P.questions.forEach(function (q) {
      var a = att[q.id]; if (!a || !q.chapter) return;
      var o = by[q.chapter] = by[q.chapter] || { n: 0, c: 0 };
      o.n += a.n; o.c += a.correct;
    });
    return Object.keys(by).filter(function (k) { return by[k].n >= 3 && CH[k]; })
      .map(function (k) { return { id: k, title: CH[k].title, p: pct(by[k].c, by[k].n) }; })
      .filter(function (x) { return x.p < 60; }).sort(function (a, b) { return a.p - b.p; });
  }

  // ---------------------------------------------------------------- subject overview
  function viewSubject(sid, sub) {
    var s = SUBJ[sid];
    if (!s) return notFound();
    cur.tab = 's:' + sid;
    if (sub === 'questions') {
      drawSide('subject', { subject: sid, active: 'questions' });
      Quiz.practice(main, { subject: sid, title: 'Important questions: ' + s.title });
      return;
    }
    if (sub === 'flashcards') {
      drawSide('subject', { subject: sid, active: 'flashcards' });
      Flash.open(main, { subject: sid });
      return;
    }
    drawSide('subject', { subject: sid, active: 'overview' });
    var list = chaptersOf(sid).filter(function (c) { return c.type !== 'revision'; });
    var srcIds = {}; list.forEach(function (c) { c.sources.forEach(function (x) { srcIds[x] = 1; }); });
    var nq = P.questions.filter(function (q) { return q.subject === sid; }).length;
    var nf = P.flashcards.filter(function (q) { return q.subject === sid; }).length;
    main.innerHTML = '<div class="page-head"><div class="eyebrow">Subject area</div><h1>' + esc(s.title) + '</h1>' +
      (s.description ? '<p class="lead">' + MD.inline(s.description) + '</p>' : '') + '</div>' +
      '<div class="stat-row">' + stat(list.length, 'Chapters') + stat(Object.keys(srcIds).length, 'Source documents') +
      stat(nq, 'Practice questions', '', '#/subject/' + sid + '/questions') + stat(nf, 'Flashcards', '', '#/subject/' + sid + '/flashcards') + '</div>' +
      '<div class="ch-list">' + list.map(chapterCard).join('') + '</div>';
  }
  function chapterCard(c) {
    var done = isDone(c.id);
    return '<a class="ch-card' + (done ? ' done' : '') + '" href="#/c/' + c.id + '"><div class="ch-type">' + esc(TYPE_LABEL[c.type] || c.type) +
      (done ? ' &middot; <span class="ok">completed</span>' : '') + '</div><h3>' + esc(c.title) + '</h3>' +
      (c.summary ? '<p>' + esc(c.summary) + '</p>' : '') + '<div class="ch-meta">' + c.sections.length + ' sections &middot; about ' + c.minutes + ' min' +
      (c.sources.length ? ' &middot; ' + c.sources.map(esc).join(', ') : '') + '</div></a>';
  }

  // ---------------------------------------------------------------- chapter (study mode)
  function viewChapter(id, anchor) {
    var c = CH[id];
    if (!c) return notFound();
    var st = Store.get();
    if (c.type === 'master') { cur.tab = 'master'; drawSide('master', { active: id }); }
    else if (c.type === 'revision' && (c.subject === 'all' || !SUBJ[c.subject])) { cur.tab = 'revision'; drawSide('revision', { active: id }); }
    else { cur.tab = 's:' + c.subject; drawSide('subject', { subject: c.subject, active: id }); }
    cur.chapter = id;
    st.visited[id] = Date.now();
    st.last = { route: '/c/' + id, ch: id, ts: Date.now() };
    Store.save();

    var done = isDone(id);
    var pos = st.audioPos[id];
    var nq = P.questions.filter(function (q) { return q.chapter === id; }).length;
    var nf = P.flashcards.filter(function (q) { return q.chapter === id; }).length;
    var crumbs = '<nav class="crumbs"><a href="#/home">Dashboard</a> / ' +
      (c.type === 'master' ? '<a href="#/master">Master Notes</a>' : c.type === 'revision' && c.subject === 'all' ? '<a href="#/revision">Quick Revision</a>' :
        '<a href="#/subject/' + c.subject + '">' + esc((SUBJ[c.subject] || {}).title || '') + '</a>') + '</nav>';
    var srcLinks = c.sources.map(function (s) {
      var x = SRC[s]; return '<a class="src" href="#/source/' + s + '" title="' + esc(x ? x.file : s) + '">' + esc(s) + (x ? ': ' + esc(x.title) : '') + '</a>';
    }).join(' ');
    var h = crumbs + '<header class="ch-head"><div class="eyebrow">' + esc(TYPE_LABEL[c.type] || c.type) + '</div><h1>' + esc(c.title) + '</h1>' +
      '<div class="ch-meta">' + c.sections.length + ' sections &middot; ' + c.words.toLocaleString() + ' words &middot; about ' + c.minutes + ' min reading' +
      (c.status && c.status !== 'complete' ? ' &middot; <span class="warn">' + esc(c.status) + '</span>' : '') + '</div>' +
      (srcLinks ? (c.sources.length > 6 ?
        '<details class="ch-sources-more"><summary>Sources (' + c.sources.length + ' documents)</summary><div class="ch-sources">' + srcLinks + '</div></details>' :
        '<div class="ch-sources"><span class="muted">Sources:</span> ' + srcLinks + '</div>') : '') +
      '<div class="ch-actions">' +
      '<button class="btn" id="chListen">&#9654; Listen to chapter</button>' +
      (pos ? '<button class="btn btn-ghost" id="chResume">&#9654; Resume listening</button>' : '') +
      (Player.hasMp3(c) ? '<label class="chk"><input type="checkbox" id="chMp3"' + (Player.mode() === 'mp3' ? ' checked' : '') + '> Use recorded audio</label>' : '') +
      (c.type === 'revision' ? '<button class="btn btn-ghost" id="chRevised">' + (st.revision[id] ? '&#10003; Revised ' + ago(st.revision[id]) : 'Mark as revised') + '</button>' : '') +
      '<button class="btn ' + (done ? 'btn-done' : 'btn-ghost') + '" id="chDone">' + (done ? '&#10003; Completed' : 'Mark as completed') + '</button>' +
      '</div>' +
      '<div class="ch-tools"><div class="find"><input type="search" id="findIn" placeholder="Find in this chapter" aria-label="Find in this chapter"><span id="findCount" class="muted"></span>' +
      '<button class="btn-ico" id="findPrev" title="Previous match">&uarr;</button><button class="btn-ico" id="findNext" title="Next match">&darr;</button></div>' +
      '<button class="btn-link" id="expandAll">Expand all</button><button class="btn-link" id="collapseAll">Collapse all</button>' +
      '<details class="legend"><summary>Label guide</summary><ul>' +
      '<li><span class="lg lg-src"></span>Plain text with a source tag such as <a class="src">D05 p.3</a>: stated in that source document.</li>' +
      '<li><span class="lg c-cons"></span>Consolidated: brought together from several sources.</li>' +
      '<li><span class="lg c-learn"></span>Added for learning: explanation or example that is not in the sources.</li>' +
      '<li><span class="lg c-verify"></span>Flagged for verification: unclear, incomplete or possibly outdated in the source.</li>' +
      '<li><span class="lg c-contra"></span>Sources differ: the documents disagree.</li></ul></details></div>' +
      (Player.hasTTS || Player.hasMp3(c) ? '' : '<p class="warn small">This browser has no text-to-speech. Open the portal in Chrome or Edge to listen.</p>') +
      '</header>' +
      '<div class="toc card"><div class="toc-title">On this page</div><ol>' + c.sections.map(function (s, i) {
        return '<li><a href="#/c/' + id + '/' + i + '">' + esc(s.title) + '</a></li>'; }).join('') + '</ol></div>' +
      '<article class="notes" id="chapter-body">' + c.html + '</article>' +
      '<footer class="ch-foot">' +
      (nq || nf ? '<div class="card ch-practice"><strong>Practise this chapter:</strong> ' +
        (nq ? '<a class="btn btn-ghost" href="#/practice/chapter/' + id + '">' + nq + ' questions</a> ' : '') +
        (nf ? '<a class="btn btn-ghost" href="#/flashcards/chapter/' + id + '">' + nf + ' flashcards</a>' : '') + '</div>' : '') +
      pager(c) + '</footer>';
    main.innerHTML = h;

    // re-apply user highlights
    (st.highlights[id] || []).forEach(function (b) { var n = $('#chapter-body [data-b="' + b + '"]'); if (n) n.classList.add('uhl'); });
    Object.keys(st.bookmarks).forEach(function (k) {
      var bm = st.bookmarks[k]; if (bm.ch !== id) return;
      var n = $('#chapter-body [data-b="' + bm.b + '"]'); if (n) n.classList.add('bmk');
    });

    $('#chListen').onclick = function () { Player.playChapter(c, true); };
    if ($('#chResume')) $('#chResume').onclick = function () { Player.playChapter(c, false); };
    if ($('#chMp3')) $('#chMp3').onchange = function () { Player.setMode(c, this.checked ? 'mp3' : 'tts'); };
    $('#chDone').onclick = function () {
      if (st.completed[id]) delete st.completed[id]; else st.completed[id] = Date.now();
      Store.save(); viewChapter(id); toast(st.completed[id] ? 'Marked as completed.' : 'Marked as not completed.');
    };
    if ($('#chRevised')) $('#chRevised').onclick = function () { st.revision[id] = Date.now(); Store.save(); viewChapter(id); toast('Revision recorded.'); };
    $('#expandAll').onclick = function () { $$('#chapter-body .sec').forEach(function (s) { s.classList.remove('collapsed'); }); };
    $('#collapseAll').onclick = function () { $$('#chapter-body .sec').forEach(function (s) { s.classList.add('collapsed'); }); };
    $('#chapter-body').addEventListener('click', function (e) {
      var tg = e.target.closest('.sec-toggle, .sec-head h2');
      if (tg) { var s = tg.closest('.sec'); s.classList.toggle('collapsed'); tg.closest('.sec-head').querySelector('.sec-toggle').setAttribute('aria-expanded', !s.classList.contains('collapsed')); return; }
      var ps = e.target.closest('.play-sec');
      if (ps) { Player.playSection(c, +ps.dataset.sec); return; }
    });
    setupFind();
    Player.onRender();

    if (anchor != null && anchor !== '') {
      var target = /^b\d+$/.test(anchor) ? $('#chapter-body [data-b="' + anchor.slice(1) + '"]') : $('#chapter-body .sec[data-sec="' + anchor + '"]');
      if (target) setTimeout(function () {
        var s = target.closest('.sec'); if (s) s.classList.remove('collapsed');
        target.scrollIntoView({ block: 'start' }); target.classList.add('flash-target');
        setTimeout(function () { target.classList.remove('flash-target'); }, 1800);
      }, 30);
    } else window.scrollTo(0, 0);
  }
  function pager(c) {
    var list = c.type === 'master' ? chaptersOf(null, 'master') : c.type === 'revision' ? P.chapters.filter(function (x) { return x.type === 'revision'; }) :
      chaptersOf(c.subject).filter(function (x) { return x.type !== 'revision'; });
    var i = list.indexOf(c);
    var prev = list[i - 1], next = list[i + 1];
    return '<div class="pager">' + (prev ? '<a class="btn btn-ghost" href="#/c/' + prev.id + '">&larr; ' + esc(prev.title) + '</a>' : '<span></span>') +
      (next ? '<a class="btn btn-ghost" href="#/c/' + next.id + '">' + esc(next.title) + ' &rarr;</a>' : '') + '</div>';
  }

  // find in chapter
  function setupFind() {
    var input = $('#findIn'), count = $('#findCount'), idx = -1, marks = [];
    function clear() {
      $$('#chapter-body mark.find').forEach(function (m) { var t = document.createTextNode(m.textContent); m.parentNode.replaceChild(t, m); t.parentNode.normalize(); });
      marks = []; idx = -1;
    }
    function run() {
      clear();
      var q = input.value.trim();
      if (q.length < 2) { count.textContent = ''; return; }
      var re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
      var walker = document.createTreeWalker($('#chapter-body'), NodeFilter.SHOW_TEXT, null, false);
      var nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
      nodes.forEach(function (n) {
        if (!re.test(n.nodeValue)) return; re.lastIndex = 0;
        var frag = document.createDocumentFragment(), last = 0, m, s = n.nodeValue;
        while ((m = re.exec(s))) {
          frag.appendChild(document.createTextNode(s.slice(last, m.index)));
          var mk = document.createElement('mark'); mk.className = 'find'; mk.textContent = m[0]; frag.appendChild(mk); marks.push(mk);
          last = m.index + m[0].length;
        }
        frag.appendChild(document.createTextNode(s.slice(last)));
        n.parentNode.replaceChild(frag, n);
      });
      count.textContent = marks.length ? marks.length + ' found' : 'no matches';
      if (marks.length) go(1);
    }
    function go(d) {
      if (!marks.length) return;
      if (idx >= 0) marks[idx].classList.remove('cur');
      idx = (idx + d + marks.length) % marks.length;
      var m = marks[idx]; m.classList.add('cur');
      var s = m.closest('.sec'); if (s) s.classList.remove('collapsed');
      m.scrollIntoView({ block: 'center' });
      count.textContent = (idx + 1) + ' of ' + marks.length;
    }
    var t;
    input.addEventListener('input', function () { clearTimeout(t); t = setTimeout(run, 250); });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); go(e.shiftKey ? -1 : 1); } });
    $('#findPrev').onclick = function () { go(-1); };
    $('#findNext').onclick = function () { go(1); };
  }

  // paragraph tools: listen from here, bookmark, highlight
  function setupParaTools() {
    var tools = $('#paraTools'), target = null;
    function place(n) {
      if (!n || !n.closest('#chapter-body') || n.matches('h2')) return;
      target = n;
      var r = n.getBoundingClientRect();
      tools.hidden = false;
      tools.style.top = (window.scrollY + r.top) + 'px';
      tools.style.left = Math.min(window.innerWidth - tools.offsetWidth - 6, window.scrollX + r.right + 4) + 'px';
      var st = Store.get(), id = cur.chapter, b = n.dataset.b;
      tools.querySelector('[data-act=mark]').classList.toggle('on', !!st.bookmarks[id + ':' + b]);
      tools.querySelector('[data-act=hl]').classList.toggle('on', (st.highlights[id] || []).indexOf(+b) >= 0);
    }
    document.addEventListener('mouseover', function (e) {
      if (e.target.closest('#paraTools')) return;
      var n = e.target.closest('#chapter-body [data-b]');
      if (n) place(n);
    });
    document.addEventListener('click', function (e) {
      if (e.target.closest('#paraTools') || e.target.closest('a,button,input')) return;
      var n = e.target.closest('#chapter-body [data-b]');
      if (n) place(n); else tools.hidden = true;
    });
    tools.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || !target) return;
      var st = Store.get(), id = cur.chapter, blk = +target.dataset.b, c = CH[id];
      var act = b.dataset.act;
      if (act === 'play') Player.playFromBlock(c, blk);
      if (act === 'mark') {
        var k = id + ':' + blk;
        if (st.bookmarks[k]) { delete st.bookmarks[k]; target.classList.remove('bmk'); toast('Bookmark removed.'); }
        else { st.bookmarks[k] = { ch: id, b: blk, text: MD.plain(target.textContent).slice(0, 300), ts: Date.now() }; target.classList.add('bmk'); toast('Bookmarked. See it under Saved.'); }
      }
      if (act === 'hl') {
        var arr = st.highlights[id] = st.highlights[id] || [];
        var i = arr.indexOf(blk);
        if (i >= 0) { arr.splice(i, 1); target.classList.remove('uhl'); } else { arr.push(blk); target.classList.add('uhl'); }
      }
      Store.save(); place(target);
    });
    window.addEventListener('hashchange', function () { tools.hidden = true; });
  }

  // ---------------------------------------------------------------- master & revision overview
  function viewMaster() {
    cur.tab = 'master'; drawSide('master', { active: 'overview' });
    var list = chaptersOf(null, 'master');
    main.innerHTML = '<div class="page-head"><div class="eyebrow">Primary study material</div><h1>Master Consolidated Notes</h1>' +
      '<p class="lead">Each chapter brings together everything your source documents say about one topic, removes repetition, keeps details unique to a document, and points out where documents differ.</p></div>' +
      (list.length ? '<div class="ch-list">' + list.map(chapterCard).join('') + '</div>' : '<div class="empty">Master notes have not been built yet.</div>');
  }
  function viewRevision() {
    cur.tab = 'revision'; drawSide('revision', { active: 'overview' });
    var st = Store.get();
    var list = P.chapters.filter(function (c) { return c.type === 'revision'; });
    main.innerHTML = '<div class="page-head"><div class="eyebrow">Revise fast</div><h1>Quick Revision</h1>' +
      '<p class="lead">Short sets for the last days before the examination. Each set can be read or played as audio.</p></div>' +
      (list.length ? '<div class="ch-list">' + list.map(function (c) {
        return '<a class="ch-card" href="#/c/' + c.id + '"><div class="ch-type">' + (st.revision[c.id] ? '<span class="ok">revised ' + ago(st.revision[c.id]) + '</span>' : 'not yet revised') + '</div><h3>' +
          esc(c.title) + '</h3>' + (c.summary ? '<p>' + esc(c.summary) + '</p>' : '') + '<div class="ch-meta">about ' + c.minutes + ' min</div></a>';
      }).join('') + '</div>' : '<div class="empty">Revision sets have not been built yet.</div>');
  }

  // ---------------------------------------------------------------- saved
  function viewSaved() {
    cur.tab = 'saved'; drawSide(null);
    var st = Store.get();
    var marks = Object.keys(st.bookmarks).map(function (k) { return st.bookmarks[k]; }).sort(function (a, b) { return b.ts - a.ts; });
    var hls = [];
    Object.keys(st.highlights).forEach(function (ch) { if (CH[ch]) st.highlights[ch].forEach(function (b) { hls.push({ ch: ch, b: b }); }); });
    var done = Object.keys(st.completed).filter(function (k) { return CH[k]; });
    function textOf(ch, b) { var t = CH[ch].texts.filter(function (x) { return x[0] === b; })[0]; return t ? t[2] : ''; }
    main.innerHTML = '<div class="page-head"><h1>Saved</h1></div>' +
      '<div class="card"><h2>Bookmarks (' + marks.length + ')</h2>' + (marks.length ? '<ul class="saved-list">' + marks.map(function (m) {
        return '<li><a href="#/c/' + m.ch + '/b' + m.b + '">' + esc(m.text) + '</a><div class="muted small">' + esc(CH[m.ch] ? CH[m.ch].title : m.ch) + ' &middot; ' + ago(m.ts) +
          ' <button class="btn-link" data-unmark="' + esc(m.ch + ':' + m.b) + '">remove</button></div></li>'; }).join('') + '</ul>' : '<p class="muted">No bookmarks yet.</p>') + '</div>' +
      '<div class="card"><h2>Highlights (' + hls.length + ')</h2>' + (hls.length ? '<ul class="saved-list">' + hls.map(function (x) {
        return '<li><a href="#/c/' + x.ch + '/b' + x.b + '"><mark class="uhl-inline">' + esc(textOf(x.ch, x.b).slice(0, 240)) + '</mark></a><div class="muted small">' + esc(CH[x.ch].title) + '</div></li>'; }).join('') + '</ul>' :
        '<p class="muted">No highlights yet.</p>') + '</div>' +
      '<div class="card"><h2>Completed topics (' + done.length + ')</h2>' + (done.length ? '<ul class="plain">' + done.map(function (k) {
        return '<li><a href="#/c/' + k + '">' + esc(CH[k].title) + '</a> <span class="muted">' + ago(st.completed[k]) + '</span></li>'; }).join('') + '</ul>' : '<p class="muted">None yet.</p>') + '</div>';
    $$('[data-unmark]').forEach(function (b) { b.onclick = function () { delete st.bookmarks[b.dataset.unmark]; Store.save(); viewSaved(); }; });
  }

  // ---------------------------------------------------------------- sources
  function viewSources() {
    cur.tab = 'sources'; drawSide(null);
    var m = P.meta;
    main.innerHTML = '<div class="page-head"><h1>Source documents and processing status</h1><p class="muted">' + m.sourceCount + ' files in the source folder, ' +
      m.uniqueSources + ' unique documents, ' + m.processed + ' processed. Content built ' + new Date(m.built).toLocaleString() + '.</p></div>' +
      '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>ID</th><th>Document</th><th>Subject</th><th>Pages</th><th>Status</th><th>Learning material</th></tr></thead><tbody>' +
      P.sources.map(function (s) {
        var lm = s.learning_material || { chapters: [] };
        return '<tr><td><a href="#/source/' + s.id + '">' + esc(s.id) + '</a></td><td><strong>' + esc(s.title) + '</strong><div class="muted small">' + esc(s.file) + '</div></td>' +
          '<td>' + esc((SUBJ[s.subject] || {}).title || s.subject || '') + '</td><td>' + esc(s.pages || '') + '</td>' +
          '<td>' + (s.duplicate_of ? '<span class="tag">duplicate of ' + esc(s.duplicate_of) + '</span>' : '<span class="tag ' + (s.status === 'processed' ? 'o-src' : 'o-warn') + '">' + esc(s.status || 'pending') + '</span>') + '</td>' +
          '<td>' + (lm.chapters || []).map(function (c) { return CH[c] ? '<a href="#/c/' + c + '">' + esc(c) + '</a>' : esc(c); }).join(', ') +
          (lm.questions ? ' <span class="muted">&middot; ' + lm.questions + ' Q</span>' : '') + (lm.flashcards ? ' <span class="muted">&middot; ' + lm.flashcards + ' FC</span>' : '') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  function viewSource(id) {
    var s = SRC[id];
    if (!s) return notFound();
    cur.tab = 'sources'; drawSide(null);
    var lm = s.learning_material || { chapters: [] };
    function row(k, v) { return v == null || v === '' || (Array.isArray(v) && !v.length) ? '' : '<tr><th>' + k + '</th><td>' + (Array.isArray(v) ? v.map(esc).join(', ') : esc(v)) + '</td></tr>'; }
    main.innerHTML = '<nav class="crumbs"><a href="#/sources">Sources</a></nav><div class="page-head"><div class="eyebrow">Source document ' + esc(s.id) + '</div><h1>' + esc(s.title) + '</h1></div>' +
      '<div class="card"><table class="kv">' + row('File', s.file) + row('Markdown', s.md) + row('Subject', (SUBJ[s.subject] || {}).title) + row('Category', s.category) +
      row('Document type', s.doc_type) + row('Pages', s.pages) + row('Status', s.status) + row('Duplicate of', s.duplicate_of) + row('Duplicates', s.duplicates) +
      row('Key topics', s.topics) + row('Related documents', s.related) + row('Content issues', s.issues) + row('Notes', s.notes) + '</table></div>' +
      '<div class="card"><h2>Learning material from this document</h2>' + (lm.chapters.length ? '<div class="ch-list">' + lm.chapters.map(function (c) { return CH[c] ? chapterCard(CH[c]) : ''; }).join('') + '</div>' : '<p class="muted">None yet.</p>') +
      '<p>' + (lm.questions || 0) + ' practice questions and ' + (lm.flashcards || 0) + ' flashcards cite this document.</p></div>';
  }

  // ---------------------------------------------------------------- search
  var index = null;
  function buildIndex() {
    index = [];
    P.chapters.forEach(function (c) {
      var bySec = {};
      c.texts.forEach(function (t) { (bySec[t[1]] = bySec[t[1]] || []).push(t[2]); });
      Object.keys(bySec).forEach(function (k) {
        var sec = c.sections[k];
        index.push({ kind: 'Notes', title: c.title + (sec ? ' › ' + sec.title : ''), href: '#/c/' + c.id + '/' + k, text: bySec[k].join(' '), w: c.type === 'master' ? 3 : c.type === 'consolidated' ? 2 : 1 });
      });
    });
    P.questions.forEach(function (q) {
      index.push({ kind: 'Question', title: MD.plain(q.q).slice(0, 120), href: '#/practice/q/' + q.id, text: [q.scenario, q.q].concat(q.options || [], [q.explanation]).join(' '), w: 1 });
    });
    P.flashcards.forEach(function (f) { index.push({ kind: 'Flashcard', title: MD.plain(f.front), href: f.chapter ? '#/c/' + f.chapter : '#/flashcards', text: f.front + ' ' + f.back, w: 1 }); });
    P.sources.forEach(function (s) { index.push({ kind: 'Source', title: s.id + ': ' + s.title, href: '#/source/' + s.id, text: [s.title, s.file].concat(s.topics || []).join(' '), w: 1 }); });
    index.forEach(function (x) { x.lc = MD.plain(x.text).toLowerCase(); x.tlc = x.title.toLowerCase(); });
  }
  function viewSearch(q) {
    cur.tab = ''; drawSide(null);
    if (!index) buildIndex();
    $('#searchInput').value = q;
    var terms = q.toLowerCase().split(/\s+/).filter(function (t) { return t.length > 1; });
    var res = !terms.length ? [] : index.map(function (x) {
      var score = 0;
      for (var i = 0; i < terms.length; i++) {
        var n = x.lc.split(terms[i]).length - 1;
        var tn = x.tlc.indexOf(terms[i]) >= 0 ? 5 : 0;
        if (!n && !tn) return null;
        score += Math.min(n, 10) + tn;
      }
      if (x.lc.indexOf(q.toLowerCase()) >= 0) score += 8;
      return { x: x, s: score * x.w };
    }).filter(Boolean).sort(function (a, b) { return b.s - a.s; }).slice(0, 80);
    function snip(t) {
      var lc = t.toLowerCase(), i = lc.indexOf(terms[0]);
      var s = Math.max(0, i - 80), part = (s ? '…' : '') + t.slice(s, s + 240) + (t.length > s + 240 ? '…' : '');
      var h = esc(part);
      terms.forEach(function (term) { h = h.replace(new RegExp('(' + term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi'), '<mark>$1</mark>'); });
      return h;
    }
    main.innerHTML = '<div class="page-head"><h1>Search results</h1><p class="muted">' + res.length + (res.length === 80 ? '+' : '') + ' results for “' + esc(q) + '”</p></div>' +
      (res.length ? '<ul class="results">' + res.map(function (r) {
        return '<li><a href="' + r.x.href + '"><span class="tag">' + r.x.kind + '</span> ' + esc(r.x.title) + '</a><p>' + snip(MD.plain(r.x.text)) + '</p></li>';
      }).join('') + '</ul>' : '<div class="empty">Nothing found. Try fewer or different words.</div>');
  }

  // ---------------------------------------------------------------- settings
  function viewSettings() {
    cur.tab = ''; drawSide(null);
    main.innerHTML = '<div class="page-head"><h1>Settings</h1></div>' +
      '<div class="card"><h2>Audio</h2>' + (Player.hasTTS ?
        '<p>Choose the voice and speed in the player bar at the bottom. Edge offers the most natural “Online (Natural)” voices; Chrome offers Google voices. Voices come from your browser and operating system.</p>' +
        '<button class="btn" id="voiceTest">Test current voice</button>' :
        '<p class="warn">This browser has no text-to-speech support. Use Chrome or Edge. MP3 files placed in the audio folder still play.</p>') +
      '<p class="muted small">Shortcut: Alt+P plays or pauses the current chapter.</p></div>' +
      '<div class="card"><h2>Back up your progress</h2><p>Progress, bookmarks and scores are stored only in this browser. Export them to move to another computer or browser.</p>' +
      '<button class="btn" id="expBtn">Export progress</button> <label class="btn btn-ghost">Import progress<input type="file" id="impFile" accept=".json" hidden></label></div>' +
      '<div class="card"><h2>Reset</h2><p>Clear all progress, bookmarks, highlights, quiz attempts and mock scores in this browser.</p><button class="btn btn-danger" id="resetBtn">Reset everything</button></div>' +
      '<div class="card"><h2>About this content</h2><p>Notes, questions and flashcards were prepared from the source documents listed under Sources. Information is labelled as stated in a source, consolidated across sources, ' +
      'or added for learning. Items flagged for verification should be checked against the latest circulars before relying on them. Practice questions are not actual bank examination questions.</p></div>';
    var vt = $('#voiceTest');
    if (vt) vt.onclick = function () {
      speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(Player.speakable('This is a test of the audiobook voice. The CRAR, NPA and KYC norms are read like this, and ₹1.00 crore is read like this.'));
      var v = speechSynthesis.getVoices().filter(function (x) { return x.name === $('#plVoice').value; })[0];
      if (v) u.voice = v; u.rate = parseFloat($('#plRate').value) || 1;
      speechSynthesis.speak(u);
    };
    $('#expBtn').onclick = function () {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([Store.exportJSON()], { type: 'application/json' }));
      a.download = 'promotion-portal-progress-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(a); a.click(); a.remove();
    };
    $('#impFile').onchange = function () {
      var f = this.files[0]; if (!f) return;
      var r = new FileReader();
      r.onload = function () { try { Store.importJSON(r.result); toast('Progress imported.'); } catch (e) { toast('That file could not be read.'); } };
      r.readAsText(f);
    };
    $('#resetBtn').onclick = function () { if (confirm('Delete all saved progress in this browser? This cannot be undone.')) { Store.reset(); toast('Progress cleared.'); } };
  }

  function notFound() { drawSide(null); main.innerHTML = '<div class="empty"><h1>Page not found</h1><p><a href="#/home">Back to the dashboard</a></p></div>'; }

  // ---------------------------------------------------------------- router
  function route() {
    var hash = decodeURIComponent(location.hash.replace(/^#/, '')) || '/home';
    var parts = hash.split('/').filter(Boolean);
    if (Quiz.running() && parts[0] !== 'mock') {
      if (!confirm('A mock examination is in progress. Leave it? Your answers will be lost.')) { history.replaceState(null, '', '#/mock'); return; }
      location.reload(); return;
    }
    cur.route = hash; cur.chapter = null;
    document.body.classList.remove('side-open');
    switch (parts[0]) {
      case 'home': viewHome(); break;
      case 'subject': viewSubject(parts[1], parts[2]); break;
      case 'c': viewChapter(parts[1], parts[2]); break;
      case 'master': viewMaster(); break;
      case 'revision': viewRevision(); break;
      case 'practice':
        cur.tab = 'practice'; drawSide(null);
        if (parts[1] === 'chapter') Quiz.practice(main, { chapter: parts[2], title: 'Practice: ' + (CH[parts[2]] ? CH[parts[2]].title : '') });
        else if (parts[1] === 'q') jumpToQuestion(parts[2]);
        else Quiz.practice(main, {});
        break;
      case 'mock': cur.tab = 'mock'; drawSide(null); Quiz.mock(main); break;
      case 'flashcards':
        cur.tab = 'flashcards'; drawSide(null);
        Flash.open(main, parts[1] === 'chapter' ? { chapter: parts[2] } : {});
        break;
      case 'saved': viewSaved(); break;
      case 'sources': viewSources(); break;
      case 'source': viewSource(parts[1]); break;
      case 'search': viewSearch(parts.slice(1).join('/')); break;
      case 'settings': viewSettings(); break;
      default: notFound();
    }
    drawTabs();
    if (parts[0] !== 'c') window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
  }
  function jumpToQuestion(id) {
    var qi = P.questions.map(function (q) { return q.id; }).indexOf(id);
    if (qi < 0) { Quiz.practice(main, {}); return; }
    var q = P.questions[qi];
    Quiz.practice(main, { chapter: q.chapter, startId: id, title: 'Practice: ' + (CH[q.chapter] ? CH[q.chapter].title : 'question') });
  }

  function applyFont() {
    var f = Store.get().settings.font || 0;
    document.documentElement.style.setProperty('--fs', (16 + f) + 'px');
  }

  function init() {
    main = $('#main'); side = $('#sidenav'); tabsEl = $('#tabs');
    Player.init();
    setupParaTools();
    applyFont();
    $('#fontUp').onclick = function () { var s = Store.get().settings; s.font = Math.min(6, (s.font || 0) + 1); Store.save(); applyFont(); };
    $('#fontDown').onclick = function () { var s = Store.get().settings; s.font = Math.max(-2, (s.font || 0) - 1); Store.save(); applyFont(); };
    $('#searchForm').onsubmit = function (e) { e.preventDefault(); var q = $('#searchInput').value.trim(); if (q) location.hash = '#/search/' + encodeURIComponent(q); };
    $('#menuBtn').onclick = function () { document.body.classList.toggle('side-open'); };
    $('#scrim').onclick = function () { document.body.classList.remove('side-open'); };
    if (!Store.available) toast('This browser is blocking local storage, so progress will not be saved.');
    window.addEventListener('hashchange', route);
    route();
  }

  window.App = { toast: toast, currentChapter: function () { return cur.chapter; } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
