/*
 * md.js - small Markdown renderer used by both the browser app and tools/build.js.
 *
 * Supported syntax (see README "Authoring content"):
 *   ## Section            -> collapsible section, one audio unit
 *   ### / #### Heading    -> sub-headings
 *   paragraphs, - / 1. lists (nested by 2-space indent), | tables |, > quotes, ``` code, ---
 *   **bold**, *italic*, `code`, ==important==, [text](url)
 *   [src: D05 p.12]       -> source reference badge
 *   :::learn Title        -> callout block, closed by a line with :::
 *      types: learn, consolidated, verify, exam, confused, note, contradiction, source
 *
 * Every block element gets data-b="<n>" so audio, bookmarks and highlights
 * can address it. The renderer is deterministic: the same input always gives
 * the same block numbers.
 */
(function (root) {
  'use strict';

  var CALLOUTS = {
    learn: { label: 'Added for learning (not from source)', cls: 'c-learn' },
    consolidated: { label: 'Consolidated across sources', cls: 'c-cons' },
    verify: { label: 'Flagged for verification', cls: 'c-verify' },
    exam: { label: 'Exam focus', cls: 'c-exam' },
    confused: { label: 'Frequently confused', cls: 'c-confused' },
    contradiction: { label: 'Sources differ', cls: 'c-contra' },
    note: { label: 'Note', cls: 'c-note' },
    source: { label: 'From source', cls: 'c-source' }
  };

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function inline(s) {
    var codes = [];
    s = s.replace(/`([^`]+)`/g, function (m, c) { codes.push(c); return '\u0000' + (codes.length - 1) + '\u0000'; });
    s = esc(s);
    s = s.replace(/\[src:\s*([^\]]+)\]/gi, function (m, ref) {
      var id = ref.trim().split(/[\s,;]+/)[0];
      return '<a class="src" href="#/source/' + encodeURIComponent(id) + '" title="Source: ' + ref.trim() + '">' + ref.trim() + '</a>';
    });
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (m, t, u) {
      if (/^javascript:/i.test(u)) return t;
      return '<a href="' + u + '">' + t + '</a>';
    });
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
    s = s.replace(/==([^=]+)==/g, '<mark class="imp">$1</mark>');
    s = s.replace(/\u0000(\d+)\u0000/g, function (m, i) { return '<code>' + esc(codes[+i]) + '</code>'; });
    return s;
  }

  function plain(s) {
    return String(s)
      .replace(/\[src:\s*[^\]]+\]/gi, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[*`=]{1,2}/g, '')
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .replace(/\s+([.,;:])/g, '$1')
      .trim();
  }

  function isTableSep(line) { return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line); }
  function splitRow(line) {
    var t = line.trim();
    if (t.charAt(0) === '|') t = t.slice(1);
    if (t.charAt(t.length - 1) === '|') t = t.slice(0, -1);
    return t.split('|').map(function (c) { return c.trim(); });
  }

  function render(src, opts) {
    opts = opts || {};
    var lines = String(src).replace(/\r\n?/g, '\n').split('\n');
    var out = [];
    var sections = [];
    var texts = []; // [{b, sec, text, kind}]
    var b = 0;
    var sec = -1;
    var inSection = false;
    var i = 0;

    function block(tag, attrs, inner, text, kind) {
      out.push('<' + tag + ' data-b="' + b + '"' + (attrs ? ' ' + attrs : '') + '>' + inner + '</' + tag + '>');
      texts.push({ b: b, sec: sec, text: text, kind: kind || tag });
      b++;
    }

    function openSection(title) {
      if (inSection) out.push('</div></section>');
      sec++;
      var sid = 's' + sec;
      sections.push({ id: sid, title: plain(title), index: sec });
      out.push('<section class="sec" id="' + (opts.prefix || '') + sid + '" data-sec="' + sec + '">' +
        '<header class="sec-head"><button class="sec-toggle" aria-expanded="true" title="Expand or collapse"></button>');
      block('h2', '', inline(title), plain(title), 'heading');
      out.push('<span class="sec-tools"><button class="btn-ico play-sec" data-sec="' + sec + '" title="Listen to this section">&#9654;</button></span></header><div class="sec-body">');
      inSection = true;
    }

    function parseList(start) {
      // returns [html, nextIndex]
      var html = '';
      var stack = [];
      var j = start;
      while (j < lines.length) {
        var m = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(lines[j]);
        if (!m) {
          // continuation line (indented text) joins previous item
          if (/^\s{2,}\S/.test(lines[j]) && stack.length) {
            html = html.replace(/<\/span>$/, ' ' + inline(lines[j].trim()) + '</span>');
            texts[texts.length - 1].text += ' ' + plain(lines[j]);
            j++; continue;
          }
          break;
        }
        var depth = Math.floor(m[1].replace(/\t/g, '  ').length / 2);
        var ordered = /\d/.test(m[2]);
        while (stack.length && stack[stack.length - 1].depth > depth) { html += '</li></' + stack.pop().tag + '>'; }
        if (!stack.length || stack[stack.length - 1].depth < depth) {
          var tag = ordered ? 'ol' : 'ul';
          stack.push({ depth: depth, tag: tag });
          html += '<' + tag + '>';
        } else {
          html += '</li>';
        }
        html += '<li data-b="' + b + '"><span>' + inline(m[3]) + '</span>';
        texts.push({ b: b, sec: sec, text: plain(m[3]), kind: 'li' });
        b++;
        j++;
      }
      while (stack.length) html += '</li></' + stack.pop().tag + '>';
      return [html, j];
    }

    while (i < lines.length) {
      var line = lines[i];
      var t = line.trim();
      if (!t) { i++; continue; }

      var h = /^(#{1,4})\s+(.*)$/.exec(t);
      if (h) {
        var lvl = h[1].length;
        if (lvl === 1) { i++; continue; } // chapter title comes from front matter
        if (lvl === 2 && !opts.nested) openSection(h[2]);
        else if (lvl === 2) block('h3', '', inline(h[2]), plain(h[2]), 'heading');
        else block('h' + lvl, '', inline(h[2]), plain(h[2]), 'heading');
        i++; continue;
      }
      if (!inSection && !opts.nested) openSection(opts.defaultSection || 'Overview');

      if (/^```/.test(t)) {
        var code = [];
        i++;
        while (i < lines.length && !/^```/.test(lines[i].trim())) { code.push(lines[i]); i++; }
        i++;
        block('pre', '', '<code>' + esc(code.join('\n')) + '</code>', code.join(' '), 'code');
        continue;
      }
      if (/^:::\s*\w+/.test(t)) {
        var cm = /^:::\s*(\w+)\s*(.*)$/.exec(t);
        var type = cm[1].toLowerCase();
        var info = CALLOUTS[type] || CALLOUTS.note;
        var inner = [];
        i++;
        while (i < lines.length && lines[i].trim() !== ':::') { inner.push(lines[i]); i++; }
        i++;
        var sub = render(inner.join('\n'), { nested: true });
        var title = cm[2] ? '<div class="co-title">' + inline(cm[2]) + '</div>' : '';
        out.push('<aside class="callout ' + info.cls + '"><div class="co-label">' + info.label + '</div>' + title +
          renumber(sub) + '</aside>');
        continue;
      }
      if (/^(-{3,}|\*{3,})$/.test(t)) { out.push('<hr>'); i++; continue; }
      if (/^>/.test(t)) {
        var q = [];
        while (i < lines.length && /^>/.test(lines[i].trim())) { q.push(lines[i].trim().replace(/^>\s?/, '')); i++; }
        block('blockquote', '', inline(q.join(' ')), plain(q.join(' ')), 'quote');
        continue;
      }
      if (t.indexOf('|') >= 0 && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        var head = splitRow(t);
        i += 2;
        var rows = [];
        while (i < lines.length && lines[i].trim().indexOf('|') >= 0 && lines[i].trim()) { rows.push(splitRow(lines[i])); i++; }
        var th = '<thead><tr>' + head.map(function (c) { return '<th>' + inline(c) + '</th>'; }).join('') + '</tr></thead>';
        var spoken = [];
        var tb = '<tbody>' + rows.map(function (r) {
          spoken.push(r.map(function (c, k) { return (head[k] ? plain(head[k]) + ': ' : '') + plain(c); }).join('; '));
          return '<tr>' + r.map(function (c) { return '<td>' + inline(c) + '</td>'; }).join('') + '</tr>';
        }).join('') + '</tbody>';
        block('div', 'class="tbl-wrap"', '<table>' + th + tb + '</table>', 'Table. ' + spoken.join('. '), 'table');
        continue;
      }
      if (/^([-*+]|\d+[.)])\s+/.test(t)) {
        var r = parseList(i);
        out.push(r[0]);
        i = r[1];
        continue;
      }
      var para = [t];
      i++;
      while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|:::|>|([-*+]|\d+[.)])\s)/.test(lines[i].trim()) &&
        !(lines[i].indexOf('|') >= 0 && i + 1 < lines.length && isTableSep(lines[i + 1]))) {
        para.push(lines[i].trim()); i++;
      }
      block('p', '', inline(para.join(' ')), plain(para.join(' ')), 'p');
    }
    if (inSection && !opts.nested) out.push('</div></section>');

    // nested renders are spliced into the parent and need parent numbering
    return { html: out.join('\n'), sections: sections, texts: texts, count: b };

    function renumber(subRes) {
      // shift nested block numbers into the parent's numbering
      var base = b;
      var html = subRes.html
        .replace(/data-b="(\d+)"/g, function (m, n) { return 'data-b="' + (base + (+n)) + '"'; });
      subRes.texts.forEach(function (x) {
        texts.push({ b: base + x.b, sec: sec, text: x.text, kind: x.kind });
      });
      b = base + subRes.count;
      return html;
    }
  }

  var api = { render: render, plain: plain, esc: esc, inline: inline, CALLOUTS: CALLOUTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MD = api;
})(this);
