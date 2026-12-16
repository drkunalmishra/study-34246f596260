/*
 * audio.js - audiobook player.
 *
 * Browser voice mode uses the Web Speech API (speechSynthesis). Each paragraph,
 * list item or table is one "block"; long blocks are split into sentence-sized
 * utterances so Chrome and Edge never receive one huge request (Chrome stops
 * long utterances after roughly 15 seconds). The block being read is
 * highlighted and scrolled into view when "Follow text" is on.
 *
 * Recorded mode plays MP3 files from the audio/ folder when the build found
 * them: audio/<chapterId>.mp3 for a whole chapter, or audio/<chapterId>/s<N>.mp3
 * per section (N counts sections from 0).
 */
(function () {
  'use strict';
  var synth = window.speechSynthesis || null;
  var hasTTS = !!(synth && window.SpeechSynthesisUtterance);
  var P = window.PORTAL || {};
  var el = {};
  var st = {
    ch: null,          // chapter object being read
    blocks: [],        // [{b, sec, text}]
    idx: 0,            // index into blocks
    chunks: [], ci: 0, // utterance chunks of current block
    playing: false,
    paused: false,
    mode: 'tts',       // 'tts' | 'mp3'
    stopAt: null,      // stop after this section (section play)
    token: 0,          // invalidates callbacks from cancelled utterances
    voices: []
  };

  // ---------- pronunciation
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var dictRe = null;
  function buildDict() {
    var d = P.pronunciation || {};
    var keys = Object.keys(d).sort(function (a, b) { return b.length - a.length; });
    if (!keys.length) return;
    dictRe = new RegExp('(^|[^A-Za-z0-9])(' + keys.map(function (k) { return k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|') + ')(?=$|[^A-Za-z0-9])', 'g');
  }
  function speakable(t) {
    t = String(t);
    t = t.replace(/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/g, function (m, d, mo, y) {
      var mi = +mo - 1;
      return MONTHS[mi] ? (+d) + ' ' + MONTHS[mi] + ' ' + y : m;
    });
    t = t.replace(/₹\s?/g, 'rupees ').replace(/\bRs\.?\s?(?=\d)/g, 'rupees ');
    t = t.replace(/(\d)\s?(?:Cr|cr|crs?)\b\.?/g, '$1 crore');
    t = t.replace(/(\d)\s?(?:L|lakhs?|Lakhs?|lacs?)\b/g, '$1 lakh');
    t = t.replace(/(\d)\s?%/g, '$1 percent');
    t = t.replace(/\bp\.a\.?/gi, 'per annum').replace(/\bw\.e\.f\.?/gi, 'with effect from')
      .replace(/\be\.g\.?/gi, 'for example').replace(/\bi\.e\.?/gi, 'that is').replace(/\bviz\.?/gi, 'namely')
      .replace(/\bu\/s\b/gi, 'under section').replace(/\bvs\.?\b/gi, 'versus').replace(/\betc\./gi, 'etcetera.');
    t = t.replace(/(\d+)\.00\b/g, '$1');
    t = t.replace(/\s>\s/g, ' more than ').replace(/\s<\s/g, ' less than ');
    t = t.replace(/\s&\s/g, ' and ').replace(/(\d)\s?-\s?(\d)/g, '$1 to $2').replace(/>=|≥/g, ' at least ').replace(/<=|≤/g, ' at most ');
    if (dictRe) {
      var d = P.pronunciation;
      t = t.replace(dictRe, function (m, pre, w) { return pre + d[w]; });
    }
    return t.replace(/\s+/g, ' ').trim();
  }
  function chunk(text) {
    var parts = text.match(/[^.!?;:]+[.!?;:]*\s*/g) || [text];
    var out = [], cur = '';
    parts.forEach(function (p) {
      if ((cur + p).length > 220 && cur) { out.push(cur.trim()); cur = ''; }
      if (p.length > 260) {
        p.split(/,\s*/).forEach(function (q) {
          if ((cur + q).length > 220 && cur) { out.push(cur.trim()); cur = ''; }
          cur += q + ', ';
        });
      } else cur += p;
    });
    if (cur.trim()) out.push(cur.trim().replace(/,\s*$/, ''));
    return out.filter(function (x) { return /\w/.test(x); });
  }

  // ---------- voices
  function loadVoices() {
    if (!hasTTS) return;
    var all = synth.getVoices() || [];
    var en = all.filter(function (v) { return /^en[-_]/i.test(v.lang) || /^en$/i.test(v.lang); });
    st.voices = en.length ? en : all;
    function score(v) {
      var s = 0;
      if (/natural|neural|online/i.test(v.name)) s += 40;
      if (/en[-_]IN/i.test(v.lang)) s += 12;
      if (/en[-_]GB/i.test(v.lang)) s += 10;
      if (/en[-_]US/i.test(v.lang)) s += 8;
      if (/google/i.test(v.name)) s += 6;
      if (v.localService) s += 1;
      return s;
    }
    st.voices.sort(function (a, b) { return score(b) - score(a); });
    var saved = Store.get().settings.voice;
    el.voice.innerHTML = st.voices.map(function (v) {
      return '<option value="' + MD.esc(v.name) + '"' + (v.name === saved ? ' selected' : '') + '>' + MD.esc(v.name + ' (' + v.lang + ')') + '</option>';
    }).join('') || '<option>Default voice</option>';
  }
  function currentVoice() {
    var name = el.voice.value;
    for (var i = 0; i < st.voices.length; i++) if (st.voices[i].name === name) return st.voices[i];
    return st.voices[0] || null;
  }

  // ---------- blocks
  function blocksFor(ch) {
    var out = [];
    var prevCallout = {};
    ch.texts.forEach(function (t) {
      var text = t[2];
      if (!text || !/\w/.test(text)) return;
      out.push({ b: t[0], sec: t[1], text: text, kind: t[3] });
    });
    // announce callout labels ("Added for learning") the first time a callout starts
    var root = document.getElementById('chapter-body');
    if (root) {
      out.forEach(function (x) {
        var node = root.querySelector('[data-b="' + x.b + '"]');
        var co = node && node.closest('.callout');
        if (co && !prevCallout[co.dataset.co || '']) {
          if (!co.dataset.co) co.dataset.co = 'c' + x.b;
          prevCallout[co.dataset.co] = 1;
          var lab = co.querySelector('.co-label');
          var title = co.querySelector('.co-title');
          x.pre = (lab ? lab.textContent + '. ' : '') + (title ? title.textContent + '. ' : '');
        }
      });
    }
    return out;
  }

  function nodeFor(b) {
    if (!st.ch || !window.App || App.currentChapter() !== st.ch.id) return null;
    return document.querySelector('#chapter-body [data-b="' + b + '"]');
  }
  function mark(b) {
    var old = document.querySelectorAll('#chapter-body .speaking');
    for (var i = 0; i < old.length; i++) old[i].classList.remove('speaking');
    if (b == null) return;
    var n = nodeFor(b);
    if (!n) return;
    n.classList.add('speaking');
    var sec = n.closest('.sec');
    if (sec && sec.classList.contains('collapsed')) sec.classList.remove('collapsed');
    if (el.follow.checked) {
      var r = n.getBoundingClientRect();
      var h = window.innerHeight - (el.player.offsetHeight || 0);
      if (r.top < 120 || r.bottom > h - 20) n.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }

  function ui() {
    el.play.innerHTML = st.playing && !st.paused ? '&#10074;&#10074;' : '&#9654;';
    el.play.setAttribute('aria-label', st.playing && !st.paused ? 'Pause' : 'Play');
    if (!st.ch) return;
    el.title.textContent = st.ch.title;
    el.title.href = '#/c/' + st.ch.id;
    var cur = st.blocks[st.idx];
    var sec = cur ? st.ch.sections[cur.sec] : null;
    el.sec.textContent = sec ? sec.title : '';
    var pct = st.blocks.length ? Math.round(100 * st.idx / st.blocks.length) : 0;
    if (st.mode === 'mp3' && el.audio.duration) pct = Math.round(100 * el.audio.currentTime / el.audio.duration);
    el.bar.style.width = pct + '%';
    document.body.classList.toggle('is-playing', st.playing && !st.paused);
    var btns = document.querySelectorAll('.play-sec');
    for (var i = 0; i < btns.length; i++) {
      var on = st.playing && cur && +btns[i].dataset.sec === cur.sec && App.currentChapter() === st.ch.id;
      btns[i].classList.toggle('on', !!on);
    }
  }

  function savePos() {
    var cur = st.blocks[st.idx];
    if (!st.ch || !cur) return;
    Store.get().audioPos[st.ch.id] = { b: cur.b, sec: cur.sec, ts: Date.now() };
    Store.save();
  }

  // ---------- TTS engine
  function speakBlock() {
    var my = ++st.token;
    if (st.idx >= st.blocks.length) { finish(); return; }
    var blk = st.blocks[st.idx];
    if (st.stopAt != null && blk.sec > st.stopAt) { finish(); return; }
    var text = speakable((blk.pre || '') + blk.text);
    st.chunks = chunk(text);
    st.ci = 0;
    mark(blk.b);
    savePos();
    ui();
    speakChunk(my);
  }
  function speakChunk(my) {
    if (my !== st.token) return;
    if (st.ci >= st.chunks.length) { st.idx++; speakBlock(); return; }
    var u = new SpeechSynthesisUtterance(st.chunks[st.ci]);
    var v = currentVoice();
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'en-IN';
    u.rate = parseFloat(el.rate.value) || 1;
    u.pitch = 1;
    u.onend = function () { if (my !== st.token) return; st.ci++; speakChunk(my); };
    u.onerror = function (e) {
      if (my !== st.token) return;
      if (e && (e.error === 'interrupted' || e.error === 'canceled')) return;
      st.ci++; speakChunk(my);
    };
    synth.speak(u);
    // Chrome sometimes stalls the queue; resume() nudges it.
    if (synth.paused) synth.resume();
  }
  function finish() {
    st.token++;
    st.playing = false; st.paused = false; st.stopAt = null;
    mark(null);
    if (st.ch && st.idx >= st.blocks.length) { delete Store.get().audioPos[st.ch.id]; Store.save(); }
    ui();
  }
  function cancelTTS() { st.token++; if (hasTTS) synth.cancel(); }

  // ---------- MP3 engine
  function mp3For(ch) { return (P.audio || {})[ch.id] || null; }
  function playMp3(sec) {
    var a = mp3For(st.ch);
    if (!a) return false;
    var src = null;
    if (a.sections && sec != null && a.sections[sec]) src = a.sections[sec];
    else if (a.sections && sec == null) {
      var first = Object.keys(a.sections).map(Number).sort(function (x, y) { return x - y; })[0];
      src = a.sections[first]; sec = first;
    } else src = a.full;
    if (!src) return false;
    st.mp3Sec = sec;
    el.audio.src = src;
    el.audio.playbackRate = parseFloat(el.rate.value) || 1;
    el.audio.play();
    st.playing = true; st.paused = false;
    highlightSection(sec);
    ui();
    return true;
  }
  function highlightSection(sec) {
    mark(null);
    var old = document.querySelectorAll('#chapter-body .sec.speaking-sec');
    for (var i = 0; i < old.length; i++) old[i].classList.remove('speaking-sec');
    if (sec == null || !st.ch || App.currentChapter() !== st.ch.id) return;
    var s = document.querySelector('#chapter-body .sec[data-sec="' + sec + '"]');
    if (s) { s.classList.add('speaking-sec'); if (el.follow.checked) s.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  }

  // ---------- public controls
  function open(ch, mode) {
    if (!st.ch || st.ch.id !== ch.id) { stop(); st.ch = ch; }
    st.blocks = blocksFor(ch);
    st.mode = mode || (hasTTS ? 'tts' : (mp3For(ch) ? 'mp3' : 'none'));
    el.player.hidden = false;
    document.body.classList.add('has-player');
    ui();
  }
  function noEngine() {
    App.toast('Text-to-speech is not available in this browser. Use Chrome or Edge, or add MP3 files to the audio folder.');
  }
  function playFromIndex(i, stopAtSec) {
    if (st.mode === 'mp3') { playMp3(st.blocks[i] ? st.blocks[i].sec : null); return; }
    if (!hasTTS) { noEngine(); return; }
    cancelTTS();
    st.idx = Math.max(0, Math.min(i, st.blocks.length - 1));
    st.stopAt = stopAtSec == null ? null : stopAtSec;
    st.playing = true; st.paused = false;
    setTimeout(speakBlock, 60); // let cancel() settle in Chrome
  }
  function indexOfBlock(b) {
    for (var i = 0; i < st.blocks.length; i++) if (st.blocks[i].b >= b) return i;
    return 0;
  }
  function indexOfSection(sec) {
    for (var i = 0; i < st.blocks.length; i++) if (st.blocks[i].sec === sec) return i;
    return -1;
  }
  function playChapter(ch, fromStart) {
    open(ch);
    var pos = Store.get().audioPos[ch.id];
    if (st.mode === 'mp3') { playMp3(null); return; }
    playFromIndex(!fromStart && pos ? indexOfBlock(pos.b) : 0, null);
  }
  function playSection(ch, sec) {
    open(ch);
    if (st.mode === 'mp3') { playMp3(sec); return; }
    var i = indexOfSection(sec);
    if (i >= 0) playFromIndex(i, sec);
  }
  function playFromBlock(ch, b) { open(ch); playFromIndex(indexOfBlock(b), null); }
  function pause() {
    if (!st.playing) return;
    if (st.mode === 'mp3') { el.audio.pause(); st.paused = true; ui(); return; }
    // cancel-and-restart is more reliable than synth.pause() across Chrome/Edge builds
    cancelTTS();
    st.paused = true;
    ui();
  }
  function resume() {
    if (st.mode === 'mp3') { if (el.audio.src) { el.audio.play(); st.paused = false; st.playing = true; ui(); } else playMp3(null); return; }
    if (!st.playing) { if (st.ch) playChapter(st.ch, false); return; }
    st.paused = false;
    playFromIndex(st.idx, st.stopAt);
  }
  function toggle() { if (st.playing && !st.paused) pause(); else resume(); }
  function stop() {
    cancelTTS();
    if (el.audio) { el.audio.pause(); }
    st.playing = false; st.paused = false; st.stopAt = null;
    mark(null); highlightSection(null);
    if (el.play) ui();
  }
  function step(dir) {
    if (!st.ch) return;
    if (st.mode === 'mp3') {
      var a = mp3For(st.ch);
      if (a && a.sections) {
        var keys = Object.keys(a.sections).map(Number).sort(function (x, y) { return x - y; });
        var k = keys.indexOf(st.mp3Sec);
        var nk = keys[Math.max(0, Math.min(keys.length - 1, k + dir))];
        playMp3(nk);
      } else if (el.audio.duration) {
        el.audio.currentTime = Math.max(0, Math.min(el.audio.duration, el.audio.currentTime + dir * 30));
      }
      return;
    }
    var cur = st.blocks[st.idx];
    var sec = cur ? cur.sec : 0;
    var target = sec + dir;
    if (dir < 0 && cur) {
      // "previous" restarts the current section unless we are at its start
      var startIdx = indexOfSection(sec);
      if (st.idx - startIdx > 1) target = sec;
    }
    var i = -1;
    while (i < 0 && target >= 0 && target < st.ch.sections.length) {
      i = indexOfSection(target);
      if (i < 0) target += dir;
    }
    if (i < 0) return;
    playFromIndex(i, st.stopAt == null ? null : target);
  }
  function close() {
    stop();
    el.player.hidden = true;
    document.body.classList.remove('has-player');
  }

  function init() {
    el.player = document.getElementById('player');
    el.title = document.getElementById('plTitle');
    el.sec = document.getElementById('plSec');
    el.play = document.getElementById('plPlay');
    el.rate = document.getElementById('plRate');
    el.voice = document.getElementById('plVoice');
    el.follow = document.getElementById('plFollow');
    el.bar = document.getElementById('plBar');
    el.audio = document.getElementById('plAudio');
    var s = Store.get().settings;
    el.rate.value = String(s.rate || 1);
    if (!el.rate.value) el.rate.value = '1';
    el.follow.checked = s.follow !== false;
    el.play.onclick = toggle;
    document.getElementById('plStop').onclick = stop;
    document.getElementById('plPrev').onclick = function () { step(-1); };
    document.getElementById('plNext').onclick = function () { step(1); };
    document.getElementById('plClose').onclick = close;
    el.rate.onchange = function () {
      Store.get().settings.rate = parseFloat(el.rate.value); Store.save();
      if (st.mode === 'mp3') el.audio.playbackRate = parseFloat(el.rate.value);
      else if (st.playing && !st.paused) playFromIndex(st.idx, st.stopAt);
    };
    el.voice.onchange = function () {
      Store.get().settings.voice = el.voice.value; Store.save();
      if (st.playing && !st.paused && st.mode === 'tts') playFromIndex(st.idx, st.stopAt);
    };
    el.follow.onchange = function () { Store.get().settings.follow = el.follow.checked; Store.save(); };
    el.audio.addEventListener('ended', function () {
      var a = st.ch && mp3For(st.ch);
      if (a && a.sections && st.stopAt == null) {
        var keys = Object.keys(a.sections).map(Number).sort(function (x, y) { return x - y; });
        var k = keys.indexOf(st.mp3Sec);
        if (k >= 0 && k < keys.length - 1) { playMp3(keys[k + 1]); return; }
      }
      st.playing = false; highlightSection(null); ui();
    });
    el.audio.addEventListener('timeupdate', ui);
    el.audio.addEventListener('error', function () {
      if (st.mode === 'mp3' && el.audio.src) App.toast('Could not play the audio file. Check the audio folder.');
    });
    buildDict();
    if (hasTTS) {
      loadVoices();
      if ('onvoiceschanged' in synth) synth.onvoiceschanged = loadVoices;
      setTimeout(loadVoices, 600);
      // stop speech when the page is closed or reloaded
      window.addEventListener('beforeunload', function () { synth.cancel(); });
    } else {
      document.querySelector('.pl-voice-wrap').hidden = true;
    }
    document.addEventListener('keydown', function (e) {
      if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.ctrlKey || e.metaKey) return;
      if (e.altKey && e.key.toLowerCase() === 'p') { e.preventDefault(); if (st.ch) toggle(); }
    });
  }

  window.Player = {
    init: init,
    hasTTS: hasTTS,
    hasMp3: function (ch) { return !!mp3For(ch); },
    playChapter: playChapter,
    playSection: playSection,
    playFromBlock: playFromBlock,
    toggle: toggle,
    stop: stop,
    setMode: function (ch, mode) { stop(); open(ch, mode); },
    mode: function () { return st.mode; },
    state: function () { return st; },
    onRender: function () {
      // re-apply highlight after the chapter view is redrawn
      if (st.playing && st.mode === 'tts' && st.blocks[st.idx]) mark(st.blocks[st.idx].b);
      if (st.playing && st.mode === 'mp3') highlightSection(st.mp3Sec);
      ui();
    },
    speakable: speakable
  };
})();
