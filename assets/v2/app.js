/* Field Notes page app: builds the pond and the field-guide book from the inlined ISSUE. */
(function () {
  'use strict';

  var PAGE_W = 400;
  var PAGE_H = 600; // 2:3, in step with --page-ratio in style.css
  var QUERY = new URLSearchParams(location.search);
  // ?slowturn=N stretches every turn N times (cover flips included) so a probe can catch a mid-turn frame; absent, nothing changes.
  var SLOW_TURN = Math.max(1, Math.min(30, parseFloat(QUERY.get('slowturn')) || 1));
  var FLIP_MS = 550 * SLOW_TURN;
  // ?page=N opens the book at the Nth spread (1 = front cover, as the footer counts) so a probe can reach a resting state without a turn.
  var START_PAGE = parseInt(QUERY.get('page'), 10);
  // ?layout=1 measures every story and publishes it for check_caps; a reader's page skips those extra layouts.
  var WANT_LAYOUT = QUERY.has('layout');
  var TAB_DEPTH_MIN = 1.5, TAB_DEPTH_MAX = 3; // px of stack width per sheet a tab sits inside its pile
  var THICKNESS = 50; // the engine scales stack width by sqrt(sheets/100), so a thin book needs a high ceiling to show depth
  var TAB_TOP = 0.12, TAB_STEP = 0.092;
  var TAB_MAX = 7; // what fits a tab face
  var PAGE_ASPECT = PAGE_H / PAGE_W;
  var FLAG_REF_STAGE = 768; // the stage height the flag art and its offsets were drawn at
  var STOP = {};
  'the and for new with now add adds fix fixes support supports into from over via not are was has have its duckdb house'.split(' ')
    .forEach(function (w) { STOP[w] = 1; });
  var MARKS = ['†', '‡', '§', '¶'];
  var LINKS_MAX = 3; // more PR links than this collapse to "N PRs"
  var FONT_WAIT_MS = 2500;
  var COPIED_MS = 1500;
  var MIN_REC_ROWS = 2; // a continued record ends on at least this many rows and the total
  // Mirrors SPARE_PX in check_caps: a record page ends this far above the footnote line, so another engine's metrics cannot push a row over.
  var REC_SPARE_PX = 8;
  var glossLinks = [];
  var TAIL_PX = 48; // a last page of text no taller than this is two lines

  // currentScript is null once the script has run, so resolve the art base now.
  var script = document.currentScript;
  var ART_BASE = (script && script.src ? script.src.replace(/[^/]*$/, '') : '') + 'art/';
  var issue = typeof ISSUE === 'undefined' ? null : ISSUE;
  if (!issue) {
    document.getElementById('app').textContent = 'Field Notes could not load this issue.';
    return;
  }
  var pure = window.FieldNotesPure;
  var stories = issue.stories || [];
  var alsoSeen = issue.also_seen || [];
  var cast = pure.assignCast(stories);
  var castOf = {};
  cast.forEach(function (c) { castOf[c.id] = c; });
  var rangeText = issue.range || '';

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  var narrowMq = window.matchMedia('(max-width: 714px)');

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function add(parent) {
    for (var i = 1; i < arguments.length; i++) if (arguments[i]) parent.appendChild(arguments[i]);
    return parent;
  }
  function txt(t) { return document.createTextNode(t); }
  function art(file, cls, fallback) {
    var img = el('img', cls);
    img.src = ART_BASE + file;
    img.alt = '';
    img.draggable = false;
    if (fallback) img.addEventListener('error', function () { img.onerror = null; img.src = ART_BASE + fallback; }, { once: true });
    return img;
  }
  function safeUrl(u) { return /^https?:\/\//i.test(u || '') ? u : null; }
  function link(label, url, cls) {
    var u = safeUrl(url);
    if (!u) return txt(label);
    var a = el('a', cls || null, label);
    a.href = u;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return a;
  }
  function host(url) {
    var m = /^https?:\/\/(?:www\.)?([^/:?#]+)/i.exec(url || '');
    return m ? m[1] : null;
  }
  // The role names the ink: t-sql, t-ext, ..., and t-goose for a breaking story.
  function tabClass(s) { var role = pure.roleOf(s); return 't-' + (role === 'breaking' ? 'goose' : role); }
  // The legend speaks the record's Kind words, so one vocabulary names each ink.
  function kindLabel(c) { return c === 't-goose' ? 'breaking' : c.slice(2); }
  // One word that fits the tab: technical-looking words (CAPS, digits, underscore) first, then title order.
  function tabLabel(s) {
    var words = (s.title || '').replace(/[^A-Za-z0-9_ .]+/g, ' ').trim().split(/\s+/).filter(Boolean);
    var head = words.slice(0, 4).filter(function (w) { return w.length > 2 && !STOP[w.toLowerCase()]; });
    var tech = head.filter(function (w) { return /[A-Z]{2,}|\d|_/.test(w); });
    var order = tech.concat(head.filter(function (w) { return tech.indexOf(w) < 0; }));
    var clean = (order.length ? order : [words[0] || s.id || ''])
      .map(function (w) { return w.split('_')[0].replace(/\.+$/, ''); }).filter(Boolean);
    var fit = clean.filter(function (w) { return w.length <= TAB_MAX; })[0];
    return (fit || clean[0] || '').slice(0, TAB_MAX).toLowerCase();
  }
  function prevHref() { return '../' + issue.prev_week + '/index.html'; }

  /* ---------- measured pagination ---------- */

  var measureEl, measureBody, measureContent, measureFoot;

  // A hidden page at the real page size; blocks are laid into it and split where the content really overflows.
  function ensureMeasurer() {
    if (measureEl) return;
    measureEl = el('div', 'measure');
    measureEl.setAttribute('aria-hidden', 'true');
    var page = el('section', 'page left');
    measureBody = el('div', 'pagebody');
    measureContent = el('div', 'pagecontent');
    measureFoot = el('div', 'foot');
    add(page, add(measureBody, measureContent, measureFoot));
    add(measureEl, page);
    document.body.appendChild(measureEl);
  }
  // A block is its node plus layout flags (keep, foot, row, ...); builders collect them with `var blk = pushBlock.bind(null, blocks)`.
  function pushBlock(blocks, node, extra) {
    var b = { node: node };
    Object.keys(extra || {}).forEach(function (k) { b[k] = extra[k]; });
    blocks.push(b);
    return b;
  }
  function fillBlocks(content, list, copy) {
    var ul = null;
    list.forEach(function (b) {
      var n = copy ? b.node.cloneNode(true) : b.node;
      if (b.li) {
        if (!ul) ul = content.appendChild(el('ul', b.ul));
        ul.appendChild(n);
      } else {
        ul = null;
        content.appendChild(n);
      }
    });
  }
  function footNodes(list, copy) {
    var out = [], once = {};
    list.forEach(function (b) {
      (b.foot || []).forEach(function (f) {
        var key = f.getAttribute('data-once');
        if (key) { if (once[key]) return; once[key] = true; }
        out.push(copy ? f.cloneNode(true) : f);
      });
    });
    return out;
  }
  // Lays one page of blocks into the measurer: `over` is overflow, `spare` the px left above the footnotes, `used` the px below the head.
  function measureList(list, head, tight) {
    measureContent.textContent = '';
    measureFoot.textContent = '';
    measureContent.classList.toggle('tight', !!tight);
    head.forEach(function (h) { measureContent.appendChild(h); });
    var headBottom = measureContent.lastElementChild ? measureContent.lastElementChild.getBoundingClientRect().bottom : 0;
    var top = measureContent.getBoundingClientRect().top;
    fillBlocks(measureContent, list, true);
    footNodes(list, true).forEach(function (f) { measureFoot.appendChild(f); });
    var last = measureContent.lastElementChild;
    var bottom = last ? last.getBoundingClientRect().bottom : headBottom;
    return {
      over: measureContent.scrollHeight > measureContent.clientHeight + 1,
      spare: Math.round(measureContent.clientHeight - (bottom - top)),
      used: Math.round(bottom - headBottom),
      notes: measureFoot.children.length
    };
  }
  // opts.head(n) gives page n's head nodes; a last page of two lines or less gets one tighter pass, kept only if it saves a page.
  function flow(blocks, opts) {
    if (!blocks.length) return { chunks: [], tight: false };
    ensureMeasurer();
    function paginate(tight) {
      return pure.paginateMeasured(blocks, function (list, n) {
        var m = measureList(list, opts.head(n), tight);
        return m.over || (opts.floor && m.spare < opts.floor);
      });
    }
    var chunks = paginate(false), tight = false;
    if (chunks.length > 1 && measureList(chunks[chunks.length - 1], opts.head(chunks.length - 1), false).used <= TAIL_PX) {
      var squeezed = paginate(true);
      if (squeezed.length < chunks.length) { chunks = squeezed; tight = true; }
    }
    return { chunks: chunks, tight: tight };
  }
  // Marks run in order of appearance on each page, so a page never shows a double dagger without a single.
  function mountChunk(inner, head, list, tight) {
    inner.classList.toggle('tight', !!tight);
    head.forEach(function (h) { inner.appendChild(h); });
    fillBlocks(inner, list, false);
    var order = [];
    [].forEach.call(inner.querySelectorAll('sup.mk'), function (m) {
      var k = m.getAttribute('data-k');
      if (order.indexOf(k) < 0) order.push(k);
      m.textContent = MARKS[order.indexOf(k)] || '*';
    });
    var foot = footNodes(list, false);
    foot.forEach(function (f) {
      var s = f.querySelector('sup.mk'), at = order.indexOf(f.getAttribute('data-k'));
      if (s) s.textContent = MARKS[at] || '*';
      f.order = at < 0 ? order.length : at;
    });
    return foot.sort(function (a, b) { return a.order - b.order; });
  }

  // Italic passages set SQL keywords upright; Fell italic mangles ALL-CAPS.
  function italicText(node, text) {
    pure.splitCaps(text).forEach(function (p) {
      node.appendChild(p.caps ? el('span', 'upright', p.t) : txt(p.t));
    });
    return node;
  }

  // With `mid` the head is folio, centred dateline, story name; without it, folio, name, empty counterweight.
  function runhead(text, mid) {
    var h = el('div', 'runhead');
    if (mid) add(h, el('span', 'rh-num'), el('span', 'rh-mid', mid), el('span', 'rh-name end', text));
    else add(h, el('span', 'rh-num'), el('span', 'rh-name', text), el('span', 'rh-num'));
    return h;
  }
  // One page at a time numbers its pages from 1 at the cover, so the folio matches the counter under the book.
  function folio(i) { return singleMode ? i + 1 : i; }
  function numberHead(inner, i) { var n = inner.querySelector('.rh-num'); if (n) n.textContent = String(folio(i)); }

  /* ---------- spreads ---------- */

  // Flat page list: index 0 is the cover, then pages pair up (1,2), (3,4)... and chapters start on odd (left) pages.
  var pages = [];
  var spreads = [];
  var storySpread = {};
  var storyPage = {};
  var tabSpread = {};
  var frontScene = null;
  var singleMode = false;

  function coverPage(p) {
    p.classList.add('kraft');
    p.appendChild(el('div', 'sp-name', 'Field Notes'));
    p.appendChild(el('hr', 'rule'));
    var label = el('div', 'coverlabel');
    label.appendChild(el('div', 'cl-range', rangeText));
    p.appendChild(label);
  }
  function frontispiece(p) {
    p.classList.add('front');
    var frame = el('div', 'plateframe');
    frontScene = el('div', 'scene');
    frame.appendChild(frontScene);
    p.appendChild(frame);
    var cap = el('p', 'platecap');
    add(cap, el('span', 'sc', 'Frontispiece.'), txt(' The Pond, as observed ' + rangeText + '.'));
    p.appendChild(cap);
    if (issue.weather) p.appendChild(italicText(el('p', 'weatherline'), issue.weather));
    p.appendChild(el('p', 'weatherline obsline', obsText()));
  }
  function notesPage(p, i) {
    p.classList.add('filler');
    var head = runhead('Notes');
    if (i !== undefined) numberHead(head, i);
    p.appendChild(head);
    p.appendChild(el('div', 'notes-lines'));
  }
  function backPage(p) {
    p.classList.add('kraft', 'back');
    var models = stories.map(pure.recordModel), prs = 0, add_ = 0, del_ = 0, counted = models.length > 0;
    models.forEach(function (m) {
      prs += m.prs.length;
      if (m.added === null) counted = false; else { add_ += m.added; del_ += m.removed; }
    });
    var line = el('p', 'colophon');
    line.appendChild(el('span', 'sc', 'Collected ' + rangeText));
    if (prs) {
      line.appendChild(el('br'));
      line.appendChild(txt(prs + ' pull request' + (prs === 1 ? '' : 's')));
      if (counted) { line.appendChild(txt(' · ')); line.appendChild(dsPair(add_, del_, true)); }
    }
    p.appendChild(line);
    p.appendChild(bugJar('bugjar-page'));
  }
  function bugJar(cls) {
    var a = el('a', 'bugjar ' + cls);
    a.href = 'https://github.com/maiadegraaf/duckdb-weekly-site/issues/new';
    a.target = '_blank';
    a.rel = 'noopener';
    a.title = 'Report a bug or suggest a change';
    a.appendChild(art(cls === 'bugjar-page' ? 'bug-jar-ink.png' : 'bug-jar.png', 'bugjar-img'));
    a.appendChild(el('span', 'jar-cap', 'bug jar'));
    return a;
  }

  function indexBlocks(pgSpans) {
    return stories.map(function (s) {
      var b = el('button', 'idx-row ' + tabClass(s));
      b.type = 'button';
      var pg = el('span', 'pg', '00');
      pgSpans[s.id] = pg;
      add(b, el('span', 't', s.title), el('span', 'lead'), pg, italicText(el('span', 'o'), s.index_line));
      b.addEventListener('click', function () { go(storySpread[s.id]); closeBtn.focus(); });
      return { node: add(el('li'), b), li: true, ul: 'idx' };
    });
  }
  function legendBlock() {
    var seen = [];
    stories.forEach(function (s) { var c = tabClass(s); if (seen.indexOf(c) < 0) seen.push(c); });
    if (!seen.length) return null;
    var key = el('div', 'legend'), row = el('div', 'legend-row');
    seen.forEach(function (c) { add(row, el('span', c, kindLabel(c))); });
    add(key, el('span', 'legend-cap', 'Key'), row);
    return { node: key };
  }

  // The mark symbol is filled in per page at mount time.
  function footNode(t, k) {
    var p = el('p', 'fn');
    p.setAttribute('data-k', String(k));
    var gl = el('a', 'gl', 'Glossary, p. 00');
    gl.href = '#glossary';
    gl.addEventListener('click', function (e) { e.preventDefault(); if (tabSpread.gloss != null) go(tabSpread.gloss); });
    glossLinks.push(gl);
    add(p, el('sup', 'mk', MARKS[0]), txt(' '), el('b', null, t.term), txt(' — ' + t.gloss + ' · '), gl);
    return p;
  }
  // Appends `text` to `node`, putting a footnote marker after the first use of each unclaimed term; `plain` turns a stretch of text into nodes.
  function markTerms(node, text, terms, claimed, plain) {
    var foot = [], found = [], pos = 0;
    terms.forEach(function (t, k) {
      var hit = claimed[k] ? null : pure.findTerm(text, t.term);
      if (hit) found.push({ at: hit.end, k: k });
    });
    found.sort(function (a, b) { return a.at - b.at; });
    found.forEach(function (m) {
      node.appendChild(plain(text.slice(pos, m.at)));
      var mk = el('sup', 'mk', MARKS[0]);
      mk.setAttribute('data-k', String(m.k));
      node.appendChild(mk);
      pos = m.at;
      claimed[m.k] = true;
      foot.push(footNode(terms[m.k], m.k));
    });
    node.appendChild(plain(text.slice(pos)));
    return foot;
  }
  function italicFragment(t) { return italicText(document.createDocumentFragment(), t); }
  // A bullet; the first bullet that names a term gets its footnote marker.
  function bulletBlock(text, terms, claimed, tag) {
    var node = el(tag || 'li');
    return { node: node, li: !tag, foot: markTerms(node, text, terms, claimed, txt) };
  }

  /* ---------- typed figures ---------- */

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var figures = {};
  var defsReady = false;
  function svgEl(tag, attrs, text) {
    var n = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { if (attrs[k] != null) n.setAttribute(k, attrs[k]); });
    if (text != null) n.textContent = text;
    return n;
  }
  // Hatch patterns and the ink wobble live once in the document, so every cut (and each measuring clone) can reference them.
  function ensureDefs() {
    if (defsReady) return;
    defsReady = true;
    var root = svgEl('svg', { width: 0, height: 0, 'aria-hidden': 'true', class: 'fn-defs' });
    var defs = svgEl('defs');
    function pat(id, w, h, turn, kids, cls) {
      var p = svgEl('pattern', { id: 'fn-' + id, width: w, height: h, patternUnits: 'userSpaceOnUse', patternTransform: turn || null });
      kids.forEach(function (k) { k.setAttribute('class', cls || 'pl'); p.appendChild(k); });
      defs.appendChild(p);
    }
    pat('hh', 6, 4, null, [svgEl('line', { x1: 0, y1: 2, x2: 6, y2: 2, 'stroke-width': 0.4 })]);
    pat('dots', 4, 4, null, [svgEl('circle', { cx: 2, cy: 2, r: 0.65 })], 'pd');
    pat('h45', 5, 5, 'rotate(45)', [svgEl('line', { x1: 0, y1: 0, x2: 0, y2: 5, 'stroke-width': 0.5 })]);
    pat('hx', 6, 6, 'rotate(45)', [svgEl('path', { d: 'M0 0V6M0 0H6', 'stroke-width': 0.3 })]);
    pat('hv', 4, 6, null, [svgEl('line', { x1: 2, y1: 0, x2: 2, y2: 6, 'stroke-width': 0.4 })]);
    pat('hred', 3.2, 3.2, 'rotate(-45)', [svgEl('line', { x1: 0, y1: 0, x2: 0, y2: 3.2, 'stroke-width': 0.75 })], 'pr');
    var filter = svgEl('filter', { id: 'fn-ink', x: '-2%', y: '-2%', width: '104%', height: '104%' });
    filter.appendChild(svgEl('feTurbulence', { type: 'fractalNoise', baseFrequency: 1.1, numOctaves: 1, seed: 7 }));
    filter.appendChild(svgEl('feDisplacementMap', { in: 'SourceGraphic', scale: 1.1 }));
    defs.appendChild(filter);
    root.appendChild(defs);
    document.body.appendChild(root);
  }
  function figureWidth() { ensureMeasurer(); return measureContent.clientWidth; }

  function drawModel(model, f, label) {
    var root = svgEl('svg', { viewBox: '0 0 ' + model.w + ' ' + model.h, width: model.w, height: model.h, role: 'img', 'aria-label': label });
    if (model.maxX) root.setAttribute('data-maxx', String(Math.round(model.maxX)));
    var g = svgEl('g', { class: 'ink' }), groups = {};
    root.appendChild(g);
    model.items.forEach(function (it) {
      var n, cls = [];
      if (it.k === 'rect') {
        n = svgEl('rect', { x: it.x, y: it.y, width: it.w, height: it.h, fill: it.fill, 'stroke-width': it.sw || null });
        if (it.fill === 'none') cls.push('ln');
      } else if (it.k === 'path') {
        n = svgEl('path', { d: it.d, 'stroke-width': it.sw, 'stroke-dasharray': it.dash || null });
        cls.push('ln');
      } else {
        n = svgEl('text', { x: it.x, y: it.y, 'text-anchor': it.anchor || null }, it.key ? null : it.t);
        cls.push(it.cls);
        if (it.key) n.appendChild(svgEl('tspan', { class: 'key' }, it.key));
        if (it.tspan) n.appendChild(svgEl('tspan', { class: it.tspan.cls, dx: it.tspan.dx }, it.tspan.t));
      }
      if (it.red) cls.push('rm');
      if (it.answer) cls.push('ans');
      if (it.unsolvedOnly) cls.push('uo');
      if (cls.length) n.setAttribute('class', cls.join(' '));
      if (it.hit != null) {
        if (!groups[it.hit]) {
          groups[it.hit] = svgEl('g', { class: 'hit', 'data-i': it.hit });
          g.appendChild(groups[it.hit]);
        }
        groups[it.hit].appendChild(n);
      } else {
        g.appendChild(n);
      }
    });
    return { root: root, groups: groups };
  }

  function describeFigure(f, solved) {
    if (f.type === 'flow') {
      return 'Section of the pipeline, top to bottom: ' + f.stages.map(function (x) { return x.label + ', ' + x.note; }).join('; ') +
        (solved && f.changed_note ? '. Changed: ' + f.stages[f.changed].label + ', ' + f.changed_note : '') + '.';
    }
    if (f.type === 'tree') {
      return 'Bracketed key: ' + f.nodes.map(function (x) { return x.label + (x.detail ? ' (' + x.detail + ')' : ''); }).join(', ') +
        (solved ? '. ' + f.nodes.filter(function (x) { return x.note; }).map(function (x) { return x.label + ': ' + x.note; }).join('. ') : '') + '.';
    }
    return 'Schedule: ' + f.events.map(function (x) { return x.when + ', ' + x.label + (x.state === 'now' ? ' (now)' : ''); }).join('; ') + '.';
  }

  function measuresTable(f) {
    var m = pure.measuresModel(f), t = el('table', 'meas'), head = el('tr'), body = el('tbody');
    add(head, el('th'), el('th', null, m.cols[0]), el('th', null, m.cols[1]));
    add(t, add(el('thead'), head), body);
    m.rows.forEach(function (r) {
      var tr = el('tr');
      tr.appendChild(el('td', null, r.what));
      [r.before, r.after].forEach(function (v) { tr.appendChild(add(el('td'), txt(v + ' '), el('span', 'u', r.unit))); });
      body.appendChild(tr);
    });
    return t;
  }
  function codePanels(f) {
    var wrap = el('div', 'panels');
    [['a.', f.before, false], ['b.', f.after, true]].forEach(function (p) {
      var side = p[1], panel = el('div', 'panel'), h = el('h4'), code = el('pre', 'specimen codeblock');
      add(h, add(el('span'), el('span', 'k', p[0]), txt(side.label)), side.note ? el('i', null, side.note) : null);
      if (p[2]) {
        pure.codeDiff(f.before.code, side.code).forEach(function (line, i) {
          if (i) code.appendChild(txt('\n'));
          line.forEach(function (tok) { code.appendChild(tok.ins ? el('mark', 'ins', tok.t) : txt(tok.t)); });
        });
      } else {
        code.textContent = side.code;
      }
      wrap.appendChild(add(panel, h, code));
    });
    return wrap;
  }

  // A deep story's predict card may sit on one spread and its cuts on another; the card still solves them all.
  function storyHasPredict(s) {
    return !!((s.snippet && s.snippet.predict) || (s.parts || []).some(function (p) { return p.snippet && p.snippet.predict; }));
  }

  // One cut: a typed figure drawn from its JSON, solved or not by its own rule (see figureStart).
  function figureBlock(s, f, n) {
    var carded = storyHasPredict(s);
    var start = pure.figureStart({ snippet: { predict: carded } }, f);
    var box = el('figure', 'cut fig fig-' + f.type + ' ' + start + (carded ? ' carded' : ''));
    var entry = { box: box, solve: null };
    (figures[s.id] = figures[s.id] || []).push(entry);
    var cap = add(el('figcaption', 'figcap'), el('span', 'n', 'Fig. ' + n + '.'), txt(' '), el('span', 'c', f.caption + '.'));
    if (f.type === 'compare') {
      box.appendChild(f.measures ? measuresTable(f) : codePanels(f));
      box.appendChild(cap);
      return entry;
    }
    var model = pure.figureModel(f, figureWidth());
    var drawn = drawModel(model, f, describeFigure(f, false));
    box.appendChild(drawn.root);
    box.appendChild(cap);
    var miss = drawn.root.querySelector('.missline');
    entry.solve = function () {
      box.classList.remove('unsolved');
      box.classList.add('solved', 'was-solved');
      box.classList.remove('missing');
      if (miss) miss.textContent = '';
      drawn.root.setAttribute('aria-label', describeFigure(f, true));
    };
    entry.unsolve = function () {
      box.classList.remove('solved');
      box.classList.add('unsolved');
      drawn.root.setAttribute('aria-label', describeFigure(f, false));
    };
    if (f.ask && model.answerHit >= 0) {
      var items = f.type === 'flow' ? f.stages : f.nodes;
      Object.keys(drawn.groups).forEach(function (k) {
        var grp = drawn.groups[k], i = +k;
        grp.setAttribute('tabindex', '0');
        grp.setAttribute('role', 'button');
        grp.setAttribute('aria-label', items[i].label);
        function pick() {
          if (box.classList.contains('solved')) return;
          if (i === model.answerHit) { entry.solve(); return; }
          var tail = f.type === 'tree' ? 'Not this one.' : (i < model.answerHit ? 'Not yet.' : 'Past it.');
          miss.textContent = items[i].label + '? ' + tail;
          box.classList.add('missing');
        }
        grp.addEventListener('click', pick);
        grp.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
      });
      var show = el('button', 'btnlink', 'show me');
      show.type = 'button';
      show.addEventListener('click', function () { entry.solve(); show.hidden = true; });
      cap.appendChild(txt(' '));
      cap.appendChild(show);
    }
    return entry;
  }
  function setFigures(id, solved) {
    (figures[id] || []).forEach(function (e) {
      if (!e.solve) {
        e.box.classList.toggle('solved', solved);
        e.box.classList.toggle('unsolved', !solved);
        return;
      }
      if (solved) e.solve(); else e.unsolve();
    });
  }

  /* ---------- result, card, vary ---------- */

  function lowerFirst(t) { return /^[A-Z][a-z]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t; }

  // The captured output as a ruled table (rule, tracked heads with italic types, hairline, mono rows, rule); unparsed text stays a plain block.
  function resultTable(output) {
    var t = pure.parseOutput(output);
    if (!t) return el('pre', 'rt rt-raw', output);
    var table = el('table', 'rt'), tr = el('tr');
    t.head.forEach(function (h, i) {
      var th = el('th', null, h);
      if (t.types && t.types[i]) th.appendChild(el('small', null, t.types[i]));
      tr.appendChild(th);
    });
    add(table, add(el('thead'), tr));
    var body = el('tbody');
    t.rows.forEach(function (r) {
      var row = el('tr');
      r.forEach(function (c) { row.appendChild(el('td', pure.isNumeric(c) ? 'num' : null, c)); });
      body.appendChild(row);
    });
    table.appendChild(body);
    table.setAttribute('data-raw', output);
    return table;
  }

  function choiceButton(text, i) {
    var b = el('button', 'choice');
    b.type = 'button';
    b.setAttribute('aria-pressed', 'false');
    b.setAttribute('data-i', String(i));
    add(b, el('span', 'box'), el('span', null, text));
    return b;
  }

  function copyButton(label, getText) {
    var b = el('button', 'btnlink', label);
    b.type = 'button';
    b.addEventListener('click', function () {
      if (!navigator.clipboard || !navigator.clipboard.writeText) return;
      navigator.clipboard.writeText(getText()).then(function () {
        b.textContent = 'copied';
        setTimeout(function () { b.textContent = label; }, COPIED_MS);
      }, function () {});
    });
    return b;
  }

  // The slot holds the result; with a predict a tipped-in card covers it, and lifting it is one motion that also solves the cuts.
  function resultSlot(s) {
    var sn = s.snippet, pr = sn.predict, slot = el('div', 'slot'), under = el('div', 'under');
    slot.appendChild(under);
    under.appendChild(resultTable(sn.output));
    if (!pr) return { node: slot, lift: null };
    var verdict = el('p', 'verdict'), refold = el('button', 'btnlink', 'fold the card back');
    refold.type = 'button';
    under.appendChild(verdict);
    under.appendChild(add(el('div', 'acts'), copyButton('copy output', function () { return sn.output; }), refold));
    var face = el('div', 'face'), choices = (pr.choices || []).map(choiceButton);
    var skip = el('button', 'btnlink skip', 'just lift it');
    skip.type = 'button';
    slot.setAttribute('aria-label', 'Prediction card');
    add(face, el('div', 'ttl', 'Before you lift this card'), el('p', 'q', pr.question));
    choices.forEach(function (c) { face.appendChild(c); });
    face.appendChild(skip);
    add(slot, el('div', 'shade'), el('div', 'stub'), add(el('div', 'flap'), face));
    slot.classList.add('card');
    function lift(pick) {
      verdict.textContent = '';
      if (pick != null) verdict.appendChild(el('b', null, pick === pr.answer ? 'Right. ' : 'Not quite. '));
      verdict.appendChild(txt(pr.why || ''));
      slot.classList.add('open');
      setFigures(s.id, true);
    }
    function fold() {
      slot.classList.remove('open');
      choices.forEach(function (c) { c.setAttribute('aria-pressed', 'false'); });
      setFigures(s.id, false);
    }
    choices.forEach(function (b, i) {
      b.addEventListener('click', function () {
        choices.forEach(function (c) { c.setAttribute('aria-pressed', 'false'); });
        b.setAttribute('aria-pressed', 'true');
        lift(i);
      });
    });
    skip.addEventListener('click', function () { lift(null); });
    refold.addEventListener('click', function () { fold(); if (choices[0]) choices[0].focus(); });
    return { node: slot, lift: function () { if (!slot.classList.contains('open')) lift(null); } };
  }

  // Appends the run and reset buttons of a live snippet to `parent`; `beforeRun` fires ahead of the run, `cls` styles both.
  function runTools(parent, id, beforeRun, cls) {
    var run = el('button', 'runbtn' + (cls ? ' ' + cls : ''), 'run'), reset = el('button', 'resetbtn' + (cls ? ' ' + cls : ''), 'reset');
    run.type = reset.type = 'button';
    reset.hidden = true;
    run.addEventListener('click', function () { if (beforeRun) beforeRun(); window.runSnippet(id); });
    reset.addEventListener('click', function () { window.resetSnippet(id); });
    add(parent, run, reset);
  }
  // Appends the hidden result and note a run fills in.
  function runOutput(parent) {
    var out = el('div', 'runout'), note = el('div', 'scribble');
    out.hidden = note.hidden = true;
    add(parent, out, note);
  }

  // Returns {node, foot}: the annotations are scanned for first uses of glossary terms.
  function specimenBlock(s, terms, claimed) {
    var sn = s.snippet, live = sn.wasm_live === true, box = el('div', 'tryout specimenbox'), foot = [];
    var head = el('div', 'sect spechead'), tools = el('span', 'tools');
    head.appendChild(el('span', null, 'Specimen'));
    var slotInfo = resultSlot(s);
    if (live) {
      box.setAttribute('data-story', s.id);
      runTools(tools, s.id, slotInfo.lift);
    } else if (sn.note) {
      tools.appendChild(italicText(el('small', null), sn.note));
    }
    tools.appendChild(copyButton('copy', function () { return sn.sql; }));
    head.appendChild(tools);
    var code = el('div', 'specimen'), count = sn.sql.split('\n').length, nums = [];
    for (var i = 1; i <= count; i++) nums.push(i);
    var gut = el('div', 'gut', nums.join('\n'));
    gut.setAttribute('aria-hidden', 'true');
    add(code, gut, el('pre', 'sqlsrc', sn.sql));
    add(box, head, code);
    var notes = sn.annotations || [];
    if (notes.length) {
      var ol = el('ol', 'notes');
      notes.forEach(function (a) {
        var span = el('span');
        foot.push.apply(foot, markTerms(span, a.text, terms, claimed, txt));
        ol.appendChild(add(el('li'), el('i', null, String(a.line)), span));
      });
      box.appendChild(ol);
    }
    var slot = slotInfo.node;
    if (live) {
      var under = slot.querySelector('.under');
      runOutput(under);
      var warn = warningsBlock(sn);
      if (warn) { warn.hidden = true; warn.classList.add('runwarn'); under.appendChild(warn); }
    }
    box.appendChild(slot);
    if (!live) {
      var warns = warningsBlock(sn);
      if (warns) box.appendChild(warns);
    }
    return { node: box, foot: foot };
  }

  function varyBlock(sn, terms, claimed) {
    var v = sn.vary, box = el('div', 'try'), line = el('p', 'tryline'), btn = el('button', 'btnlink', 'what I got');
    btn.type = 'button';
    btn.setAttribute('aria-expanded', 'false');
    var foot = markTerms(line, 'Now vary it: ' + lowerFirst(v.prompt) + ' ', terms, claimed, txt);
    line.appendChild(btn);
    var got = el('div', 'got');
    add(got, resultTable(v.output), el('p', 'pencil', v.why));
    btn.addEventListener('click', function () {
      var on = !box.classList.contains('shown');
      box.classList.toggle('shown', on);
      btn.setAttribute('aria-expanded', String(on));
    });
    return { node: add(box, line, got), foot: foot };
  }

  // Secondary slots share one register: a small-caps run-in label, then the bullets joined as prose.
  function runinBlock(label, bullets, terms, claimed) {
    var b = bulletBlock(bullets.join(' '), terms, claimed, 'p');
    b.node.className = 'runin';
    b.node.insertBefore(txt(' '), b.node.firstChild);
    b.node.insertBefore(el('span', 'sc', label), b.node.firstChild);
    return b;
  }
  // Title and meta live on the record page, so a part (or the story itself) starts straight on its content.
  function lessonBlocks(s, src, ctx, first) {
    var terms = ctx.terms, claimed = ctx.claimed, blocks = [];
    var snip = src.snippet && src.snippet.sql ? src.snippet : null, figs = src.figures || [];
    var view = {};
    Object.keys(s).forEach(function (k) { view[k] = s[k]; });
    view.snippet = src.snippet || null;
    view.explain_capture = src.explain_capture || s.explain_capture;
    var blk = pushBlock.bind(null, blocks);
    var cuts = figs.map(function (f, i) { return figureBlock(view, f, ctx.fig + i + 1); });
    ctx.fig += figs.length;
    if (snip) {
      if (first) {
        var deck = el('p', 'deck');
        blk(deck, { keep: true, foot: markTerms(deck, s.index_line, terms, claimed, italicFragment) });
      }
      var spec = specimenBlock(view, terms, claimed);
      blk(spec.node, { keep: !!snip.vary || !!cuts.length, foot: spec.foot });
      if (snip.vary) {
        var vary = varyBlock(snip, terms, claimed);
        blk(vary.node, { keep: !!cuts.length, foot: vary.foot });
      }
      cuts.forEach(function (c) { blk(c.box); });
      var also = src.what || [], why = src.why || [];
      [['Also.', also], ['Why.', why]].forEach(function (r) { if (r[1].length) blocks.push(runinBlock(r[0], r[1], terms, claimed)); });
    } else {
      blk(el('div', 'sect', 'What it is'), { keep: true });
      (src.what || []).forEach(function (t, i, all) {
        var b = bulletBlock(t, terms, claimed);
        b.keep = !!cuts.length && i === all.length - 1;
        blocks.push(b);
      });
      cuts.forEach(function (c) { blk(c.box); });
      if ((src.why || []).length) blocks.push(runinBlock('Why.', src.why, terms, claimed));
    }
    if (src.scribble) blk(italicText(el('p', 'scribble'), src.scribble));
    return blocks;
  }

  // A scenario strip is a sunk block like a specimen: copyable with its setup so it pastes and runs, and runnable in duckdb-wasm when marked wasm_live.
  function usageStrip(s, step, id, setupSql) {
    var live = step.wasm_live === true, box = el('div', 'tryout catbox' + (step.illustrative ? ' illustrative' : '')), tools = el('span', 'tools');
    var fullSql = pure.joinSetup(setupSql, step.sql);
    if (live) {
      window.FN_ENTRIES = window.FN_ENTRIES || {};
      // The strip shows only the step, so the snippet's sql is the step and the setup runs ahead of it at execution.
      window.FN_ENTRIES[id] = { id: id, snippet: { sql: step.sql, setup: setupSql || '', output: step.output || '' } };
      box.setAttribute('data-story', id);
      runTools(tools, id, null, 'btnlink');
    }
    tools.appendChild(copyButton('copy', function () { return fullSql; }));
    add(box, el('pre', 'sqlsrc', step.sql), tools);
    if (live) runOutput(box);
    return box;
  }

  // A catalogue's lesson: one worked scenario. A setup, then steps that thread every function through it, each with its names in the margin.
  function catalogueBlocks(s, ctx) {
    var blocks = [], terms = ctx.terms, claimed = ctx.claimed, sc = s.scenario;
    // The one-line intro sits directly under its header and keeps with the setup, so it never stands alone.
    var deck = el('p', 'deck');
    blocks.push({ node: el('div', 'sect', "What's new"), keep: true });
    blocks.push({ node: deck, keep: true, foot: markTerms(deck, s.index_line, terms, claimed, italicFragment) });
    function stepNode(names, narration, step, id, setupForStep) {
      var row = el('div', 'scen-step'), fns = el('div', 'scen-fns'), body = el('div', 'scen-body');
      names.forEach(function (n) { fns.appendChild(el('code', null, n)); });
      add(body, el('p', 'scen-say', narration), usageStrip(s, step, id, setupForStep));
      if (step.output) body.appendChild(el('div', 'scen-out', step.output));
      return add(row, fns, body);
    }
    var setupSql = sc.setup.sql;
    blocks.push({ node: stepNode([], sc.setup.narration, sc.setup, s.id + '#setup', ''), keep: true });
    sc.steps.forEach(function (st, k) {
      var b = { node: stepNode(st.functions, st.narration, st, s.id + '#' + k, setupSql) };
      // The key stands on every page that holds an italic step, once.
      if (st.illustrative) {
        var key = el('p', 'fn fn-key', 'Specimens in italic are not yet on main.');
        key.setAttribute('data-once', 'illustrative');
        b.foot = [key];
      }
      blocks.push(b);
    });
    if ((s.why || []).length) blocks.push(runinBlock('Why.', s.why, terms, claimed));
    return blocks;
  }

  // The plate at 65% of the column, its caption beneath: the first thing on the record page.
  function plateBlock(s, rm) {
    var sparse =!rm.opened && !rm.merged && rm.added === null;
    var c = castOf[s.id], box = el('div', 'rec-plate' + (sparse ? ' roomy' : '')), frame = el('div', 'plateframe'), img = art(c.plate, null, c.svg);
    if (c.crop) {
      var g = pure.cropGeometry(c.crop), win = el('div', 'platecrop');
      frame.style.setProperty('--ar', String(g.ratio));
      img.style.width = g.width + '%';
      img.style.left = g.left + '%';
      img.style.top = g.top + '%';
      frame.appendChild(add(win, img));
    } else {
      frame.appendChild(img);
    }
    if (s.breaking) frame.appendChild(art('stamp-breaks.svg', 'plate-stamp'));
    var cap = el('p', 'platecap');
    add(cap, el('span', 'sc', c.species + '.'), txt(' '), el('i', null, c.latin));
    return add(box, add(el('div', 'platewell'), frame), cap);
  }

  function dsPair(add_, del_, inks) {
    var box = el('span', 'ds ' + (inks ? 'ds-ink' : 'ds-plain'));
    box.appendChild(el('span', 'add' + (add_ ? '' : ' zero'), '+' + pure.groupNumber(add_)));
    box.appendChild(el('span', 'del' + (del_ ? '' : ' zero'), '−' + pure.groupNumber(del_)));
    return box;
  }
  function recCell(cap, node) {
    var c = el('div', 'rec-cell');
    add(c, el('div', 'rec-cap', cap), add(el('div', 'rec-val'), node));
    return c;
  }
  function recRow(cls, cells) {
    var d = el('div', 'rec-row ' + cls);
    cells.forEach(function (c) { if (c) d.appendChild(c); });
    return d;
  }

  // The record page: plate, title, who, when, and for a group every pull request on a line of its own, then the total.
  function recordBlocks(s) {
    var c = castOf[s.id], r = pure.recordModel(s), blocks = [], group = r.prs.length > 1;
    var blk = pushBlock.bind(null, blocks);
    blk(el('div', 'platehead sc', 'Plate ' + pure.roman(c.key) + '.'), { keep: true });
    blk(plateBlock(s, r), { keep: true });
    blk(el('h2', 'rec-title' + (group ? ' group' : ''), s.title), { keep: true });
    var who = r.authors.length ? recCell(r.authors.length > 1 ? 'Authors' : 'Author', txt(pure.authorsText(r.authors))) : null;
    var repo = r.repo ? recCell('Repository', txt(r.repo)) : null;
    var kind = recCell('Kind', s.breaking ? add(el('span'), txt(s.category + ', '), el('span', 'brk', 'breaking')) : txt(s.category));
    if (!group) {
      var one = r.prs[0];
      blk(recRow('big two', [who, one ? recCell('Pull request', link(one.label, one.url)) : null]), { keep: true });
      var lines = r.added !== null ? recCell('Lines changed', dsPair(r.added, r.removed, true)) : null;
      blk(recRow('small two line', [r.opened ? recCell('Opened', txt(pure.fmtDay(r.opened))) : null, r.merged ? recCell('Merged', txt(pure.fmtDay(r.merged))) : null, lines, repo, kind]));
      return blocks;
    }
    blk(recRow('big', [who]), { keep: true });
    blk(recRow('small two line', [r.span ? recCell('Opened – merged', txt(r.span)) : null, repo, kind]));
    blk(el('div', 'rec-cap rec-prs', 'Pull requests, ' + r.prs.length), { keep: true, cap: true });
    r.prs.forEach(function (p) {
      var line = el('div', 'prrow');
      add(line, link(p.label, p.url), el('span', 'nm', p.name), el('span', 'who', p.author));
      if (p.additions !== null) line.appendChild(dsPair(p.additions, p.deletions, false));
      blk(line, { row: true, add: p.additions, del: p.deletions });
    });
    var total = el('div', 'prrow total');
    add(total, el('span', 'ell', 'All ' + r.prs.length + ' pull requests'));
    if (r.added !== null) total.appendChild(dsPair(r.added, r.removed, true));
    blk(total, { total: true });
    return blocks;
  }
  function warningsBlock(snippet) {
    var list = (snippet.warnings || []).filter(function (w) { return typeof w === 'string' && w; });
    if (!list.length) return null;
    var wrap = el('div', 'snipwarn');
    list.forEach(function (w) { wrap.appendChild(italicText(el('div', 'scribble'), 'warning — ' + w)); });
    return wrap;
  }

  function textPage(blocks, head, tight) {
    return function (inner, i) {
      var foot = mountChunk(inner, head(), blocks, tight);
      numberHead(inner, i);
      return foot;
    };
  }

  function glossaryBlocks() {
    var seen = {}, list = [];
    stories.forEach(function (s) {
      (s.terms || []).forEach(function (t) {
        var k = t.term.toLowerCase();
        if (!seen[k]) { seen[k] = 1; list.push(t); }
      });
    });
    list.sort(function (a, b) { return a.term.toLowerCase() < b.term.toLowerCase() ? -1 : 1; });
    return list.map(function (t) {
      var d = el('div', 'entry');
      add(d, add(el('p'), el('b', 'term', t.term), txt(' ' + t.expansion)), t.detail ? el('p', 'detail', t.detail) : null);
      return { node: d };
    });
  }

  // What check_caps reads back (through a headless browser): per story, the spare px on its first page, each cut's size, the card slot and the tail.
  var layout = { stories: {} };
  // One verso content set: its spare room, cuts, card slot and tail.
  function partMetrics(src, laid, head, blocks) {
    var tail = laid.chunks.length > 1 ? measureList(laid.chunks[laid.chunks.length - 1], head(laid.chunks.length - 1), laid.tight).used : null;
    var first = measureList(laid.chunks[0], head(0), laid.tight);
    var fit = measureList(blocks, head(0), laid.tight).spare;
    var cuts = [].map.call(measureContent.querySelectorAll('.cut'), function (c) {
      var svg = c.querySelector('svg');
      return { type: (c.className.match(/fig-(\w+)/) || [])[1], h: c.offsetHeight, over: svg && svg.getAttribute('data-maxx') ? Math.max(0, +svg.getAttribute('data-maxx') - measureContent.clientWidth) : 0 };
    });
    var slot = measureContent.querySelector('.slot');
    return {
      pages: laid.chunks.length, spare: first.spare, fit: fit, footnotes: first.notes, snippet: !!(src.snippet && src.snippet.sql), cuts: cuts, tail: tail,
      slot: slot ? slot.offsetHeight : null, card: slot ? slot.classList.contains('card') : false,
      choices: src.snippet && src.snippet.predict ? (src.snippet.predict.choices || []).length : 0
    };
  }
  // The story's first part stands for it (as before); `parts` has every set, `record` the record page's own measures.
  function storyMetrics(parts, rec) {
    var out = {};
    Object.keys(parts[0]).forEach(function (k) { out[k] = parts[0][k]; });
    out.parts = parts;
    var rows = rec.chunks.map(function (list) { return list.filter(function (b) { return b.row; }).length; });
    var last = rec.chunks[rec.chunks.length - 1];
    out.record = {
      pages: rec.chunks.length, rows: rows, rowsLast: rows[rows.length - 1],
      totalAlone: rec.chunks.length > 1 && last.every(function (b) { return b.total; }),
      spare: Math.min.apply(null, rec.chunks.map(function (list, n) { return measureList(list, rec.head(n), rec.tight).spare; }))
    };
    return out;
  }
  // The colours the hatch patterns really compute to; a pattern no stylesheet rule reaches draws nothing, or UA black.
  function hatchProbe() {
    function css(sel, prop) {
      var n = document.querySelector('.fn-defs ' + sel);
      return n ? getComputedStyle(n)[prop] : null;
    }
    var probe = el('i');
    document.body.appendChild(probe);
    var out = { line: css('#fn-hh line', 'stroke'), dot: css('#fn-dots circle', 'fill'), red: css('#fn-hred line', 'stroke') };
    [['ink', '--ink'], ['redInk', '--red']].forEach(function (t) {
      probe.style.color = 'var(' + t[1] + ')';
      out[t[0]] = getComputedStyle(probe).color;
    });
    probe.remove();
    return out;
  }
  function publishLayout() {
    layout.narrow = singleMode;
    layout.width = measureContent ? measureContent.clientWidth : null;
    layout.hatch = hatchProbe();
    window.FN_LAYOUT = layout;
    var node = document.getElementById('fn-layout');
    if (!node) {
      node = el('script');
      node.type = 'application/json';
      node.id = 'fn-layout';
      document.body.appendChild(node);
    }
    node.textContent = JSON.stringify(layout);
  }

  var glossPage = 0;
  function buildPages() {
    layout = { stories: {} };
    glossLinks = [];
    pages = [];
    spreads = [];
    storySpread = {};
    storyPage = {};
    tabSpread = {};
    var lastTabs = [], lastLabel = '', pgSpans = {};
    var single = narrowMq.matches;
    singleMode = single;
    function push(build, label, tabs) {
      pages.push({ build: build, label: label, tabs: tabs });
      lastTabs = tabs;
      lastLabel = label;
      return pages.length - 1;
    }
    // Chapters open on a left (odd) page in spreads; a quiet notes page fills any gap. One page at a time needs no padding.
    function odd() { if (!single && pages.length % 2 === 0) push(notesPage, lastLabel, lastTabs); }
    function spreadOfPage(i) { return single ? i : Math.ceil(i / 2); }
    // Pushes a chapter's text pages (continuation pages say so in the running head); `each(n, at, count)` runs after each.
    function pushChapter(blocks, headFor, label, tab, each) {
      var laid = flow(blocks, { head: headFor });
      laid.chunks.forEach(function (list, n) {
        var at = push(textPage(list, function () { return headFor(n); }, laid.tight), label, [tab]);
        if (each) each(n, at, laid.chunks.length);
      });
      return laid;
    }
    function firstOnly(fn) { return function (n, at) { if (n === 0) fn(at); }; }

    push(coverPage, 'cover', []);
    push(frontispiece, 'frontispiece', ['idx']);

    var idxBlocks = indexBlocks(pgSpans);
    var legend = legendBlock();
    if (legend) idxBlocks.push(legend);
    function idxHead(n) {
      return [runhead('Field Notes'), el('h2', 'sp-name', n ? 'Index (continued)' : 'Index')];
    }
    if (!stories.length) {
      push(function (inner, i) {
        mountChunk(inner, idxHead(0), []);
        inner.appendChild(el('p', 'scribble', 'A quiet week. Nothing new on the pond.'));
        numberHead(inner, i);
      }, 'index', ['idx']);
      tabSpread.idx = spreadOfPage(pages.length - 1);
    } else {
      pushChapter(idxBlocks, idxHead, 'index', 'idx', firstOnly(function (at) { tabSpread.idx = spreadOfPage(at); }));
    }

    // A story is a record page (plate, title, who and when, every PR) facing its lesson; either may run on to further pages.
    stories.forEach(function (s) {
      var mid = 'Field Notes, ' + rangeText, recChunks = null;
      // The ledger line that opens a continued record: the lines changed of the rows already shown.
      function broughtForward(n) {
        var add_ = 0, del_ = 0, known = !!recChunks;
        (recChunks || []).slice(0, n).forEach(function (list) {
          list.forEach(function (b) { if (b.row) { if (b.add === null || b.del === null) known = false; else { add_ += b.add; del_ += b.del; } } });
        });
        if (!known && recChunks) return null;
        if (recChunks && !add_ && !del_ && !recChunks.slice(0, n).some(function (list) { return list.some(function (b) { return b.row; }); })) return null;
        var line = el('p', 'brought');
        add(line, txt('Brought forward '), recChunks ? dsPair(add_, del_, false) : txt('+0 −0'));
        return line;
      }
      function recHead(n) {
        var h = [n ? runhead(s.title + ' (cont.)') : runhead(s.title, mid)];
        if (n) {
          h.push(el('div', 'rec-kind', 'Record, continued'));
          var bf = broughtForward(n);
          if (bf) h.push(bf);
        }
        return h;
      }
      function lessonHead(k, n) { return [k || n ? runhead(s.title + ' (cont.)') : runhead(s.title, mid)]; }
      odd();
      figures[s.id] = [];
      var ctx = { terms: s.terms || [], claimed: {}, fig: 0 };
      var sets = s.kind === 'catalogue' ? [catalogueBlocks(s, ctx)]
        : s.kind === 'deep' && s.parts ? s.parts.map(function (p, k) { return lessonBlocks(s, p, ctx, k === 0); })
          : [lessonBlocks(s, s, ctx, true)];
      var rec = flow(recordBlocks(s), { head: recHead, floor: REC_SPARE_PX });
      recChunks = pure.mendRecord(rec.chunks, MIN_REC_ROWS);
      var lessons = sets.map(function (blocks, k) {
        return { blocks: blocks, laid: flow(blocks, { head: function (n) { return lessonHead(k, n); } }), k: k };
      });
      var lessonPages = [];
      lessons.forEach(function (L) {
        L.laid.chunks.forEach(function (list, n) {
          lessonPages.push(textPage(list, function () { return lessonHead(L.k, n); }, L.laid.tight));
        });
      });
      // One printer's catchword per record, on its last page: the opening words of what follows.
      function catchwordOf() {
        var nextBlock = lessons[0] && lessons[0].laid.chunks[0] && lessons[0].laid.chunks[0][0];
        var words = nextBlock && nextBlock.node ? nextBlock.node.textContent.replace(/[†‡§¶*]+/g, '').trim().split(/\s+/).slice(0, 2).join(' ') : '';
        return words || (stories[stories.indexOf(s) + 1] || {}).title || '';
      }
      function pushRecord(i) {
        var page = textPage(recChunks[i], function () { return recHead(i); }, rec.tight);
        if (i === recChunks.length - 1 && catchwordOf()) {
          var plain = page;
          page = function (inner, at) {
            var foot = plain(inner, at);
            var cw = el('p', 'catchword', catchwordOf() + ' →');
            cw.setAttribute('aria-hidden', 'true');
            inner.appendChild(cw);
            return foot;
          };
        }
        return push(page, s.title, [s.id]);
      }
      var first;
      // A record continuation is the very next face; the lesson resumes after it.
      recChunks.forEach(function (_, i) { var at = pushRecord(i); if (i === 0) first = at; });
      lessonPages.forEach(function (build) { push(build, s.title, [s.id]); });
      storyPage[s.id] = first;
      storySpread[s.id] = spreadOfPage(first);
      if (!WANT_LAYOUT) return;
      var metrics = lessons.map(function (L, k) {
        var src = s.kind === 'deep' && s.parts ? s.parts[k] : s;
        return partMetrics(src, L.laid, function (n) { return lessonHead(L.k, n); }, L.blocks);
      });
      layout.stories[s.id] = storyMetrics(metrics, { chunks: recChunks, tight: rec.tight, head: recHead });
    });

    var seenOnePage = false, shared = false;
    var seenBlocks = alsoSeen.map(function (a) {
      var li = el('li');
      li.appendChild(el('span', 'line', a.line));
      var h = host(safeUrl(a.url));
      if (h) add(li, txt(' '), link(h, a.url, 'src'));
      return { node: li, li: true, ul: 'seen' };
    });
    var glossBlocks = glossaryBlocks();
    // A short also-seen and a short glossary share one leaf instead of each owning a nearly empty page.
    if (alsoSeen.length && glossBlocks.length) {
      var comboHead = function () { return [runhead('Field Notes'), el('h2', 'sp-name', 'Also seen')]; };
      var combo = flow(seenBlocks.concat([{ node: el('h2', 'sp-name sp-sub', 'Glossary'), keep: true }], glossBlocks), { head: comboHead });
      if (combo.chunks.length === 1) {
        odd();
        var sharedAt = push(textPage(combo.chunks[0], comboHead, combo.tight), 'also seen', ['more', 'gloss']);
        tabSpread.more = tabSpread.gloss = spreadOfPage(sharedAt);
        glossPage = sharedAt;
        shared = true;
      }
    }
    if (alsoSeen.length && !shared) {
      odd();
      var seenStart = pages.length;
      pushChapter(seenBlocks, function (n) {
        return [runhead('Field Notes'), el('h2', 'sp-name', n ? 'Also seen (continued)' : 'Also seen')];
      }, 'also seen', 'more', firstOnly(function (at) { tabSpread.more = spreadOfPage(at); }));
      seenOnePage = pages.length - seenStart === 1;
    }

    var gloss = shared ? [] : glossBlocks;
    if (gloss.length) {
      // A one-page also-seen leaves its facing page free, so a short glossary shares the spread.
      if (!(seenOnePage && !single)) odd();
      pushChapter(gloss, function (n) {
        return [runhead('Field Notes'), el('h2', 'sp-name', n ? 'Glossary (continued)' : 'Glossary')];
      }, 'glossary', 'gloss', firstOnly(function (at) { tabSpread.gloss = spreadOfPage(at); glossPage = at; }));
    }

    // The back cover must land on an odd (left) index so the last spread is [back cover | nothing].
    if (!single && pages.length % 2 === 0) push(notesPage, pages[pages.length - 1].label, lastTabs);
    push(backPage, 'back cover', []);
    pages[0].hard = pages[pages.length - 1].hard = true;
    if (single) {
      pages.forEach(function (pg, i) { spreads.push({ L: i, R: i, label: pg.label, tabs: pg.tabs }); });
    } else {
      for (var s = 0; s <= pages.length >> 1; s++) {
        var l = s ? 2 * s - 1 : -1, r = 2 * s;
        var rp = pages[r] || pages[l];
        spreads.push({ L: l, R: r, label: rp ? rp.label : '', tabs: (pages[l] ? pages[l].tabs : []).concat(pages[r] ? pages[r].tabs : []) });
      }
    }
    Object.keys(pgSpans).forEach(function (id) { pgSpans[id].textContent = String(folio(storyPage[id])); });
    glossLinks.forEach(function (a) { a.textContent = 'Glossary, p. ' + folio(glossPage); });
    if (WANT_LAYOUT) publishLayout();
  }

  // Built once; the flip library takes ownership of these nodes (odd index = left page).
  function buildPageEls() {
    pages.forEach(function (pg, i) {
      var p = el('section', 'page ' + (i % 2 ? 'left' : 'right'));
      if (pg.hard) {
        p.setAttribute('data-density', 'hard');
        p.classList.add('hardcover');
      }
      var body = el('div', 'pagebody');
      var inner = el('div', 'pagecontent');
      body.appendChild(inner);
      var foot = pg.build(inner, i);
      if (foot && foot.length) body.appendChild(add.apply(null, [el('div', 'foot')].concat(foot)));
      p.appendChild(body);
      pg.el = p;
    });
  }

  /* ---------- book shell ---------- */

  var cur = 0;
  var overlay, book, spreadEl, tabsEl, prevBtn, nextBtn, idxBtn, where, closeBtn, opener;
  var tabEls = {};
  var tabList = [];
  var flipper = null;
  function stackEl(side) {
    return spreadEl.querySelector('.grabfold-stack[data-side="' + side + '"]');
  }

  function buildBook() {
    var narrow = narrowMq.matches;
    tabEls = {};
    overlay = el('div', 'overlay');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Field Notes book');
    var zone = el('div', 'bookzone');
    book = el('div', 'book');
    spreadEl = el('div', 'spread');
    tabsEl = el('div', 'tabs');
    tabList = [];
    closeBtn = el('button', 'closebtn', 'close');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Close the book');
    closeBtn.addEventListener('click', close);

    // A tab is one wrapped label: CSS draws the sticker, the live text is the label.
    function tabFace(t, label) {
      t.appendChild(el('span', 'tlab', label));
    }
    // The first `split` tabs belong to turned leaves and hang off the left block edge; the rest stay on the right, each cluster from the top, one leaf each.
    function layoutTabs(split) {
      var n = tabList.length;
      var sheets = flipper ? sheetCount() : 0;
      var turned = Math.max(0, Math.min(sheets, cur - 1)), remaining = sheets - turned;
      // Every tab is re-homed first and the stack widths are read once, so a landed turn costs one layout, not one per tab.
      var homes = tabList.map(function (t, i) {
        var home = narrow ? tabsEl : stackEl(i < split ? 'left' : 'right');
        if (home && t.parentNode !== home) home.appendChild(t);
        return home;
      });
      var widths = homes.map(function (home) { return home && !narrow ? home.offsetWidth : 0; });
      tabList.forEach(function (t, i) {
        // A tab keeps its own slot and height whichever side it is on, so selecting one never moves it vertically.
        var left = i < split, rank = i, home = homes[i];
        var step = Math.min(TAB_STEP, 0.84 / Math.max(1, n - 1));
        t.classList.toggle('left', left);
        // Depth: how many sheets lie between this tab's leaf and the page on show, so the tab sits that far into its stack.
        var id = t.getAttribute('data-id'), target = id ? tabTarget(id) : (left ? 0 : cur + remaining);
        var count = left ? turned : remaining;
        var s = narrow || !count ? 0 : left ? Math.max(0, Math.min(count, cur - target)) : Math.max(0, Math.min(count - 1, target - cur));
        var width = widths[i];
        var tx = Math.min(s * Math.max(TAB_DEPTH_MIN, Math.min(TAB_DEPTH_MAX, width / Math.max(1, count))), Math.max(0, width - 1));
        t.style.setProperty('--tx', tx.toFixed(1) + 'px');
        t.classList.toggle('deep', s > 0);
        // Shallower tabs lie over deeper ones, as the leaves above them do; list order breaks ties.
        t.style.setProperty('--tz', String((n - s) * (n + 1) + i));
        t.style.setProperty('--ty', String(TAB_TOP + rank * step));
        t.style.setProperty('--tstep', String(step));
      });
      book.toggleAttribute('data-has-left', split > 0);
    }
    function addTab(id, cls, label, title, target) {
      var t = el('button', 'tab ' + cls);
      tabFace(t, label);
      t.type = 'button';
      t.setAttribute('data-id', id);
      t.title = title;
      t.setAttribute('aria-label', title);
      t.addEventListener('click', function () { go(target); });
      tabEls[id] = t;
      tabList.push(t);
    }
    addTab('idx', 't-idx', 'index', 'Index', tabSpread.idx);
    var usedLabels = {};
    stories.forEach(function (s, n) {
      var label = tabLabel(s);
      // Two stories can share a first word; the plate numeral keeps their tabs apart.
      if (usedLabels[label]) label = label.slice(0, TAB_MAX - 4) + ' ' + pure.roman(n + 1).toLowerCase();
      usedLabels[label] = true;
      addTab(s.id, tabClass(s), label, s.title, storySpread[s.id]);
    });
    if (tabSpread.more != null) addTab('more', 't-more', 'more', 'Also seen', tabSpread.more);
    if (tabSpread.gloss != null) addTab('gloss', 't-gloss', 'gloss', 'Glossary', tabSpread.gloss);

    if (issue.prev_week) {
      var last = el('a', 'tab t-last');
      tabFace(last, 'last wk');
      last.href = prevHref();
      last.title = 'Last week';
      tabList.push(last);
    }
    relayoutTabs = layoutTabs;
    layoutTabs(0);

    var cardLabel = add(el('div', 'pcard-label'), el('b', null, rangeText), italicText(el('span'), issue.weather || ''));
    var card = add(el('div', 'pcard'), el('div', 'pcard-bg'), cardLabel);
    // On the closed back cover the pocket holds the week's plates as loose photographs, one per story, the last on top.
    var photos = el('div', 'photostack');
    stories.slice(0, 6).forEach(function (s, i, all) {
      var c = castOf[s.id], photo = el('div', 'photo');
      photo.style.setProperty('--pr', PHOTO_TILT[i % PHOTO_TILT.length] + 'deg');
      photo.style.setProperty('--px', (PHOTO_SHIFT[i % PHOTO_SHIFT.length] + (all.length - 1 - i) * 0.4) + '%');
      photo.style.setProperty('--py', ((all.length - 1 - i) * 3) + '%');
      photo.appendChild(art(c.plate, null, c.svg));
      photos.appendChild(photo);
    });
    var pen = add(el('div', 'pen'), art('pen-edge-green.png'));
    // Both pockets stay on the board for good (front: the week card, back: the plates); the pages lie over them when the book is open.
    add(book, el('div', 'tooling'),
      art('pocket-leather-back.png', 'pocket pocket-back'), add(el('div', 'pocket pocket-liner'), el('i')), card, art('pocket-leather-front.png', 'pocket pocket-front'),
      art('pocket-leather-back.png', 'pocket pocket-back rside'), add(el('div', 'pocket pocket-liner rside'), el('i')), photos, art('pocket-leather-front.png', 'pocket pocket-front rside'),
      pen, spreadEl, closeBtn);
    prevBtn = el('button', null, '‹ prev');
    nextBtn = el('button', null, 'next ›');
    idxBtn = el('button', null, 'index');
    prevBtn.type = nextBtn.type = idxBtn.type = 'button';
    where = el('span', 'where');
    where.setAttribute('aria-live', 'polite');
    prevBtn.addEventListener('click', function () { step(-1); });
    nextBtn.addEventListener('click', function () { step(1); });
    idxBtn.addEventListener('click', function () { go(tabSpread.idx); });
    add(zone, book, narrow ? tabsEl : null, add(el('div', 'booknav'), prevBtn, idxBtn, where, nextBtn));
    overlay.appendChild(zone);
    overlay.addEventListener('mousedown', function (e) { if (e.target === overlay) close(); });
    document.body.appendChild(overlay);
  }

  function teardownBook() {
    if (flipper) { try { flipper.destroy(); } catch (e) { /* the library may already be gone */ } }
    flipper = null;
    if (overlay) overlay.remove();
    overlay = null;
  }

  // Spread k is engine position k - 2 (closed front cover = -2). Single mode is one page per sheet, fronts only.
  function sheetCount() { return singleMode ? pages.length - 2 : (pages.length - 4) / 2; }
  function pageIndexOf(page) {
    var n = pages.length;
    if (page.kind === 'cover') {
      if (page.side === 'front') return page.face === 'outside' ? 0 : (singleMode ? null : 1);
      return page.face === 'outside' ? n - 1 : (singleMode ? null : n - 2);
    }
    if (singleMode) return page.kind === 'front' ? page.sheet + 1 : null;
    return (page.kind === 'front' ? 2 : 3) + 2 * page.sheet;
  }
  function posFor(spread) {
    if (singleMode && spread === spreads.length - 1) return sheetCount();
    return spread - 2;
  }
  function spreadOf(position) { return Math.max(0, Math.min(spreads.length - 1, position + 2)); }
  // Single mode has one stop our page list lacks (the inside back cover); a ruled notes leaf stands in.
  var spareNotes = null;
  function spareNotesEl() {
    if (!spareNotes) {
      spareNotes = el('section', 'page right');
      var body = el('div', 'pagebody'), inner = el('div', 'pagecontent');
      notesPage(inner);
      spareNotes.appendChild(add(body, inner));
    }
    return spareNotes;
  }

  // The engine measures its parent, so it starts on first open, once the overlay is visible.
  function startBook(spread) {
    var reduced = reduceMotion.matches;
    flipper = new grabfold.Grabfold(spreadEl, {
      sheets: sheetCount(),
      covers: 'hard',
      layout: singleMode ? 'single' : 'spread',
      pageRatio: PAGE_W / PAGE_H,
      fit: 'contain',
      center: false,
      thickness: THICKNESS,
      shadow: 0.22,
      duration: reduced ? 0 : FLIP_MS,
      keyboard: false,
      label: 'Field Notes book',
      position: posFor(spread),
      render: function (slot, page) {
        var i = pageIndexOf(page);
        if (i != null && pages[i]) { slot.appendChild(pages[i].el); return; }
        if (singleMode && page.kind === 'cover') slot.appendChild(spareNotesEl());
      }
    });
    // The stacks carry the tabs, so they must stay in the accessibility tree.
    [].forEach.call(spreadEl.querySelectorAll('.grabfold-stack'), function (s) { s.removeAttribute('aria-hidden'); });
    // The rider goes in the same task the tab re-homes, so there is no frame with the tab missing or doubled.
    flipper.on('change', function (e) { var seen = endRide(); if (!seen.length) seen = pendingSeen; pendingSeen = []; cur = spreadOf(e.position); if (cur === goal) goal = null; refresh(goal != null); settle(seen); });
    // The closed look (pocket, hidden tabs) only holds while the book rests on a cover; the label moves with the turn, not after it.
    flipper.on('turnstart', function () {
      book.removeAttribute('data-closed'); book.removeAttribute('data-cover');
      var f = flipper.flight;
      if (goal == null && f && !f.peek && f.source !== 'drag') setWhere(spreadOf(f.plan.to));
    });
    flipper.on('resize', fit);
    // The vendored fold calls this in the same frame it moves the flap, so a rider never lags it.
    flipper.soft.onFlap = onFlap;
    flipper.rigid.onFlap = onFlap;
    // Prose selects (the engine's grab is cancelled), controls stay native, everything else drag-turns with selection suppressed.
    var downX = 0, downY = 0;
    spreadEl.addEventListener('pointerdown', function (e) {
      downX = e.clientX; downY = e.clientY;
      if (!(e.target instanceof Element)) return;
      if (e.target.closest(PROSE)) flipper.cancelDrag();
      else if (!e.target.closest(CONTROLS)) {
        e.preventDefault();
        // preventDefault keeps a stale selection alive, which would block the next edge click.
        if (!e.shiftKey) getSelection().removeAllRanges();
      }
    });
    // The engine has no click-to-turn, so a plain click on the fore-edge strip turns the page.
    spreadEl.addEventListener('click', function (e) {
      if (!(e.target instanceof Element) || e.target.closest(CONTROLS)) return;
      // A drag or a selection that ends in the strip is not a click-turn (engine drags turn themselves).
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 8 || getSelection().toString()) return;
      var dir = edgeTurn(e);
      // A press on a cover can leave the engine mid-grab; let go of it so the turn is not refused.
      if (dir) flipper.cancelDrag();
      if (dir > 0) flipper.next();
      else if (dir < 0) flipper.prev();
    });
    // A closed cover is drawn inside a wider board; a click on the bare board beside it opens or closes the book like the cover itself.
    book.addEventListener('click', function (e) {
      var closed = book.getAttribute('data-closed');
      if (e.target !== book || getSelection().toString()) return;
      var rs = pageRects().map(function (c) { return c.r; });
      if (!rs.length) return;
      var left = Math.min.apply(null, rs.map(function (r) { return r.left; })), right = Math.max.apply(null, rs.map(function (r) { return r.right; }));
      // Open, the board beside the page block turns that way, so a cover shuts from its corner.
      var dir = 0;
      if (!closed) dir = e.clientX < left ? -1 : e.clientX > right ? 1 : 0;
      else if (closed === 'front' && e.clientX > left) dir = 1;
      else if (closed === 'back' && e.clientX < right) dir = -1;
      // Deferred so the engine finishes the press first.
      if (dir) setTimeout(function () { if (dir > 0) flipper.next(); else flipper.prev(); }, 0);
    });
    fit();
  }
  var PROSE = '.pagecontent p, .pagecontent li, .pagecontent pre, .pagecontent table, .foot';
  var CONTROLS = 'a[href], button, input, select, textarea, label, [role="button"]';
  var PHOTO_TILT = [-3, 2, -2, 3, -4, 2]; // each loose photo's lean, so a stack of any size looks casually kept
  var PHOTO_SHIFT = [-3, -3, -1.5, 3, -2.5, 1]; // and its sideways nudge in percent
  var EDGE_ZONE = 0.18; // the outer share of a page that turns on a click
  // The drawn page cells with their side; a cell the engine leaves empty beside a cover is skipped.
  function pageRects() {
    var out = [];
    [].forEach.call(spreadEl.querySelectorAll('.grabfold-page'), function (c) {
      var q = c.getBoundingClientRect();
      if (q.width) out.push({ r: q, side: c.getAttribute('data-side') });
    });
    return out;
  }
  function edgeTurn(e) {
    var zone = flipper.dimensions.cellWidth * EDGE_ZONE, slack = zone * 0.3;
    var rects = pageRects();
    // Beside a cover the engine leaves the cell on that side empty (0x0); the page there is the facing cell's mirror image.
    if (!singleMode && rects.length === 1) {
      var o = rects[0].r, w = o.width, left = rects[0].side === 'left';
      rects.push({ side: left ? 'right' : 'left', r: { left: left ? o.right : o.left - w, right: left ? o.right + w : o.left, top: o.top, bottom: o.bottom, width: w } });
    }
    for (var i = 0; i < rects.length; i++) {
      var r = rects[i].r;
      // A little slack past the edge so a press on the very corner, or on the page block beside a cover, still counts.
      if (e.clientY < r.top - slack || e.clientY > r.bottom + slack || e.clientX < r.left - slack || e.clientX > r.right + slack) continue;
      if (e.clientX > r.right - zone && (singleMode || rects[i].side === 'right')) return 1;
      if (e.clientX < r.left + zone && (singleMode || rects[i].side === 'left')) return -1;
    }
    return 0;
  }
  window.addEventListener('resize', function () { setTimeout(fit, 120); });
  // Page content is laid out at the base page size; --k scales it to the page the engine draws.
  function fit() {
    if (!flipper) return;
    var base = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--page-base-w'));
    var k = flipper.dimensions.cellWidth / base;
    book.style.setProperty('--k', k);
    book.style.setProperty('--fk', String(k * base * PAGE_ASPECT / FLAG_REF_STAGE));
  }

  var relayoutTabs = null;
  function tabTarget(id) { return id === 'idx' ? tabSpread.idx : id === 'more' ? tabSpread.more : id === 'gloss' ? tabSpread.gloss : storySpread[id]; }
  // How many tabs sit on turned leaves: those before the open section's tab, or all whose section is already behind the page.
  function splitFor(sp, here) {
    var open = -1, passed = 0, at0 = here == null ? cur : here;
    tabList.forEach(function (t, i) {
      var id = t.getAttribute('data-id'), at = id ? tabTarget(id) : null;
      if (!id) return;
      if (open < 0 && sp.tabs.indexOf(id) >= 0) open = i;
      if (at != null && at <= at0) passed = i + 1;
    });
    return open >= 0 ? open : passed;
  }

  function refresh(moving) {
    var sp = spreads[cur];
    var closed = !moving && flipper && !singleMode && (cur === 0 || cur === spreads.length - 1);
    if (closed) book.setAttribute('data-closed', cur === 0 ? 'front' : 'back');
    else book.removeAttribute('data-closed');
    book.toggleAttribute('data-pockets', !singleMode);
    // One page at a time never closes the book, but a cover page facing the reader still wears the corner tooling.
    book.toggleAttribute('data-cover', !moving && singleMode && (cur === 0 || cur === spreads.length - 1));
    Object.keys(tabEls).forEach(function (k) { tabEls[k].classList.toggle('active', sp.tabs.indexOf(k) >= 0); });
    // Moving tabs between stacks mid-turn makes them hop while the page is still in the air; they re-home when the turn lands.
    if (relayoutTabs && !moving) relayoutTabs(splitFor(sp));
    // canNext/canPrev, not the spread index: single mode has one extra stop (the inside back cover).
    prevBtn.disabled = flipper ? !flipper.canPrev() : cur === 0;
    nextBtn.disabled = flipper ? !flipper.canNext() : cur === spreads.length - 1;
    setWhere(goal != null ? goal : cur);
  }
  // A tab jump through a cover lands on intermediate spreads; the label holds the destination until the route is done.
  var goal = null;
  function setWhere(i) { where.textContent = spreads[i].label + ' · ' + (i + 1) + ' of ' + spreads.length; }

  function step(dir) {
    if (dir > 0) flipper.next(); else flipper.prev();
  }

  // While a page folds over, the tab on its leaf rides the fold: a copy hangs off the sheet's flap and takes its transform each frame.
  var ride = null, rideFrame = 0, rideFlight = null, pendingSeen = [];
  var RIDE_FADE = 0.15; // share of the flight over which the spawn offset melts away
  // Called by the fold in the frame it moves the flap: nothing here reads layout except once, when the ride starts, and each frame only writes a transform.
  function onFlap(transform, spineLeft, progress) {
    var flight = flipper && flipper.flight;
    if (!ride && flight && flight !== rideFlight) {
      // A hover peek also moves the flap a little; only a committed turn or a real grab carries the tab.
      if (flight.peek) return;
      rideFlight = flight;
      startRide(flipper.sheet.root, flight.plan.direction === 'next', flight.plan.to, flight.plan.jump, spineLeft !== undefined);
    }
    if (!ride) return;
    ride.layer.style.transform = transform;
    if (ride.faces) {
      ride.faces[0].style.display = progress < 0.5 ? 'block' : 'none';
      ride.faces[1].style.display = progress < 0.5 ? 'none' : 'block';
    }
    // The copy spawns a fixed distance from its tab (it is laid out as the leaf's far face); measure that once and fade it out as the leaf starts moving.
    if (!ride.offs) {
      // The sheet is still display:none for the first draw, which has no rects to read.
      if (!ride.copies[0].getBoundingClientRect().width) return;
      ride.offs = ride.copies.map(function (c, i) { var a = ride.srcs[i].getBoundingClientRect(), b = c.getBoundingClientRect(); return [a.left - b.left, a.top - b.top]; });
    }
    var fade = Math.max(0, 1 - (flight ? flight.progress : 1) / RIDE_FADE);
    ride.copies.forEach(function (c, i) { c.style.translate = (ride.offs[i][0] * fade).toFixed(1) + 'px ' + (ride.offs[i][1] * fade).toFixed(1) + 'px'; });
    if (ride.layer.style.visibility) { ride.layer.style.visibility = ''; ride.srcs.forEach(function (t) { t.style.visibility = 'hidden'; }); }
    var angle = /rotate\((-?[\d.]+)rad\)/.exec(transform);
    var flipped = !!angle && Math.abs(parseFloat(angle[1])) > Math.PI / 2;
    if (flipped !== ride.flipped) { ride.flipped = flipped; ride.copies.forEach(function (c) { c.classList.toggle('inv', flipped); }); }
  }
  function startRide(sheet, forward, to, jump, rigid) {
    if (singleMode) return;
    // The leaf carries every tab that changes sides; a route through a cover stops mid-way, so cur is the stop and the leg's own landing decides. Picking by the landing split, not by stack position, keeps the wrong tab (MORE) from riding.
    var landed = spreadOf(to), dest = splitFor(spreads[landed], landed);
    var srcs = tabList.filter(function (t, i) {
      return t.getAttribute('data-id') && (forward ? !t.classList.contains('left') && i < dest : t.classList.contains('left') && i >= dest);
    });
    if (!srcs.length) return;
    var layer = el('div', 'rideleaf'), faces = null;
    var clone = function (src) {
      var copy = src.cloneNode(true);
      copy.classList.add('rider');
      copy.classList.remove('deep', 'active');
      copy.style.removeProperty('--tx');
      return copy;
    };
    var copies;
    if (rigid) {
      // A cover board swings in 3D: the tab sits on its front face, then on its back face once the board passes upright, so it never shows mirrored.
      layer.classList.add('rideboard');
      layer.style.transformOrigin = forward ? '0% 50%' : '100% 50%';
      faces = [el('div', 'rideface'), el('div', 'rideface back')];
      copies = srcs.map(function (src) {
        var front = clone(src), back = clone(src);
        back.classList.toggle('left', forward);
        faces[0].appendChild(front);
        faces[1].appendChild(back);
        return front;
      });
      add(layer, faces[0], faces[1]);
    } else {
      copies = srcs.map(function (src) {
        var copy = clone(src);
        // The flap is the leaf's far face, so the copy takes the look of the opposite edge.
        copy.classList.toggle('left', forward);
        layer.appendChild(copy);
        return copy;
      });
    }
    // The rider stays unseen, and the real tab stays put, until onFlap has measured where the copy lands.
    layer.style.visibility = 'hidden';
    sheet.appendChild(layer);
    ride = { layer: layer, copies: copies, srcs: srcs, flipped: false, forward: forward, faces: faces };
    if (!rideFrame) rideFrame = requestAnimationFrame(rideWatch);
  }
  // A grab let go short of the commit drops the sheet without a change event; this notices and puts the tab back.
  function rideWatch() {
    rideFrame = 0;
    if (!ride) return;
    if (flipper && flipper.sheet.root.style.display !== 'none') rideFrame = requestAnimationFrame(rideWatch);
    else endRide();
  }
  function endRide() {
    if (!ride) return [];
    var seen = ride.srcs.slice();
    ride.srcs.forEach(function (t) { t.style.visibility = ''; });
    // The rider arrives fully open, so a tab landing from a backward turn must not ease open from its old tucked state.
    if (!ride.forward) {
      var landed = ride.srcs;
      landed.forEach(function (t) { t.classList.add('land'); });
      requestAnimationFrame(function () { requestAnimationFrame(function () { landed.forEach(function (t) { t.classList.remove('land'); }); }); });
    }
    ride.layer.remove();
    ride = null;
    rideFlight = null;
    pendingSeen = seen;
    return seen;
  }
  // The rider has no stack depth, so a landed tab starts where it would sit without its --tx and eases home instead of snapping.
  function settle(tabs) {
    // Writes and reads are batched into two passes, so the whole set costs two layouts instead of two per tab.
    var txs = tabs.map(function (t) { return t.style.getPropertyValue('--tx'); });
    tabs.forEach(function (t) { t.style.removeProperty('--tx'); });
    var flats = tabs.map(function (t) { return t.getBoundingClientRect().left; });
    tabs.forEach(function (t, i) { t.style.setProperty('--tx', txs[i]); });
    var rests = tabs.map(function (t) { return t.getBoundingClientRect().left; });
    var moved = tabs.filter(function (t, i) {
      var dx = flats[i] - rests[i];
      if (Math.abs(dx) < 1) return false;
      t.style.transition = 'none';
      t.style.translate = dx.toFixed(1) + 'px 0';
      return true;
    });
    if (!moved.length) return;
    void book.offsetWidth;
    moved.forEach(function (t) { t.style.transition = ''; t.style.translate = ''; });
  }

  function go(target) {
    target = Math.max(0, Math.min(spreads.length - 1, target));
    if (target === cur) return;
    cur = target;
    goal = target;
    refresh(true);
    flipper.turnTo(posFor(target));
  }

  // The book is built after the fonts load; a click before that waits instead of doing nothing.
  var pendingOpen = null;
  function open(i, from) {
    if (!overlay) { pendingOpen = [i, from]; return; }
    // A story id is resolved here, once the pages exist, so an early click does not carry an undefined spread.
    if (typeof i === 'string') i = storySpread[i];
    cur = i;
    goal = null;
    opener = from || document.activeElement;
    overlay.classList.add('open');
    pondHold(true);
    if (!flipper) startBook(i);
    else { flipper.jumpTo(posFor(i)); fit(); }
    refresh();
    closeBtn.focus();
  }
  function close() {
    overlay.classList.remove('open');
    endRide();
    pondHold(false);
    if (opener && opener.focus) opener.focus();
  }

  document.addEventListener('keydown', function (e) {
    if (!overlay || !overlay.classList.contains('open')) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'ArrowLeft') step(-1);
  });

  /* ---------- pond ---------- */

  var plan = pure.pondCompose(cast, issue.week);
  var byId = {};
  stories.forEach(function (s) { byId[s.id] = s; });
  var POND_ART = 'pond/';
  // Flip to true to keep the pond drifting under Reduce Motion; full stillness is the default.
  var POND_MOTION_WHEN_REDUCED = false;
  var PAN_EASE_MS = 700;
  var PAN_DRAG_SLOP = 6;
  var PAN_KEY_STEP = 0.25;
  var SETTLE_OFF = 0.04; // how far off coverFit's choice the settle-in glide starts
  var SETTLE_MS = 900; // in step with --t-settle in style.css
  var panTo = function () { return false; };
  var LEAF_LONG = 0.016; // a leaf's long axis as a share of the pond width, about a lily pad's length
  var LEAF_AR = { 'leaf-1': 4, 'leaf-2': 1.478, 'leaf-3': 2.092, 'leaf-4': 3.676, 'leaf-5': 2.23 }; // sprite height over width
  var LEAF_SPRITES =['leaf-1', 'leaf-2', 'leaf-3', 'leaf-4', 'leaf-5'];
  var pondLive = [];
  var pondHeld = false;

  function pondArt(name, cls) { return art(POND_ART + name + '.webp', cls); }
  function pct(v) { return (v * 100) + '%'; }
  // Aerial perspective: farther birds sit behind more haze, which lightens more than it flattens.
  function hazeOf(b) { return Math.max(0, Math.min(1, (0.75 - b.y) / 0.33)).toFixed(2); }
  function place(node, x, y, w, h) {
    node.style.left = pct(x);
    node.style.top = pct(y);
    if (w != null) node.style.width = pct(w);
    if (h != null) node.style.height = pct(h);
    return node;
  }

  // The one animated SVG filter: a turbulence-displaced copy of the stage, only over the brightest water.
  function shimmerPatch(st, stageSrc, live) {
    var NS = 'http://www.w3.org/2000/svg', SW = 2400, SH = 1000, P = st.patch;
    var px = P[0] * SW, py = P[1] * SH, pw = (P[2] - P[0]) * SW, ph = (P[3] - P[1]) * SH;
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'pd-patch');
    svg.setAttribute('viewBox', [px, py, pw, ph].join(' '));
    svg.setAttribute('aria-hidden', 'true');
    place(svg, P[0], P[1], P[2] - P[0], P[3] - P[1]);
    var uid = 'pd' + Math.round(Math.random() * 1e9);
    svg.innerHTML =
      '<defs><filter id="' + uid + 'f" x="0" y="0" width="100%" height="100%">' +
      '<feTurbulence type="fractalNoise" baseFrequency="0.004 0.045" numOctaves="2" seed="7">' +
      (live ? '<animate attributeName="baseFrequency" dur="23s" values="0.004 0.045;0.006 0.06;0.004 0.045" repeatCount="indefinite"/>' : '') +
      '</feTurbulence><feDisplacementMap in="SourceGraphic" scale="9" xChannelSelector="R" yChannelSelector="G"/></filter>' +
      '<radialGradient id="' + uid + 'g"><stop offset=".45" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>' +
      '<mask id="' + uid + 'm"><rect x="' + px + '" y="' + py + '" width="' + pw + '" height="' + ph + '" fill="url(#' + uid + 'g)"/></mask></defs>' +
      '<g mask="url(#' + uid + 'm)"><image href="' + stageSrc + '" x="0" y="0" width="' + SW + '" height="' + SH + '" filter="url(#' + uid + 'f)"/></g>';
    return svg;
  }

  // A duck's ripple is three painted hands of the same strokes, cross-faded; the live pond staggers them per duck, the still one shows the first.
  function rippleSet(name, side, n, live) {
    var set = el('div', 'pd-ripset ' + side);
    set.style.setProperty('--rip-n', String(n));
    (live ? ['', '-b', '-c'] : ['']).forEach(function (suffix, i) {
      var hand = pondArt(name + suffix, 'pd-rip-hand');
      hand.style.setProperty('--boil-i', String(i));
      set.appendChild(hand);
    });
    return set;
  }

  // Tries a few sideways runs and mid-water depths for the touchdown and keeps the first that sits LAND_CLEAR of every bird's box, else the roomiest.
  var LAND_CLEAR = 0.04;
  function clearLanding(cx0, cy0, dx) {
    var best = null, asp = pure.POND.aspect;
    [[1, .64], [.85, .68], [1.15, .62], [.7, .7], [1.3, .66], [.55, .61], [1, .7]].some(function (f) {
      var x = cx0 + dx * f[0], y = f[1], room = Infinity;
      plan.birds.forEach(function (b) {
        var cy = b.y - b.h * b.wl + b.h / 2;
        room = Math.min(room, Math.max(Math.abs(x - b.x) - b.w / 2 - LAND_CLEAR, Math.abs(y - cy) - b.h / 2 - LAND_CLEAR * asp));
      });
      if (!best || room > best.room) best = { x: x, y: y, room: room };
      return room >= 0;
    });
    return best;
  }

  // Draws the week's composition into a stage box; `interactive` makes the birds story buttons, `live` runs the motion.
  function renderPond(box, interactive, live) {
    var st = plan.st, stageName = 'stage-' + plan.stage;
    box.appendChild(pondArt(stageName, 'pd-bg'));
    box.appendChild(place(el('div', 'pd-glow'), st.glow[0], st.glow[1]));
    box.appendChild(el('div', 'pd-shift'));
    box.appendChild(place(el('div', 'pd-mist high'), 0, st.horizon * 0.55));
    box.appendChild(place(el('div', 'pd-mist far'), 0, st.mist[0]));
    box.appendChild(place(el('div', 'pd-mist near'), 0, st.mist[1]));
    plan.glints.forEach(function (g) {
      var n = place(el('div', 'pd-glint'), g.x, g.y, g.w);
      n.style.setProperty('--p', g.period + 's');
      n.style.setProperty('--d', '-' + g.delay.toFixed(2) + 's');
      n.style.setProperty('--dx', g.dx.toFixed(1) + 'px');
      box.appendChild(n);
    });
    var patch = shimmerPatch(st, ART_BASE + POND_ART + stageName + '.webp', live);
    box.appendChild(patch);
    // The painted highlights are redrawn three ways and cross-faded, so the brushwork shimmers while every shape under it holds still.
    var boils = el('div', 'pd-boils');
    ['a', 'b', 'c'].forEach(function (v, i) {
      var layer = pondArt(stageName + '-boil-' + v, 'pd-boil');
      layer.style.setProperty('--boil-i', String(i));
      boils.appendChild(layer);
    });
    box.appendChild(boils);
    if (live) {
      // Two leaves fall from the tree bands (left grove, right tree line), touch down on mid water, lie flat and drift a short way as flecks.
      var from = Math.floor(Math.random() * LEAF_SPRITES.length), asp = pure.POND.aspect;
      [0, 1].map(function (k) { return LEAF_SPRITES[(from + k * 2) % LEAF_SPRITES.length]; }).forEach(function (name, i) {
        // The box is the sprite's own shape with its long axis at LEAF_LONG, so the art never overflows it.
        var wBox = LEAF_LONG / LEAF_AR[name], hBox = LEAF_LONG * asp;
        // The stage is wider than the screen and panned, so the left leaf starts inside the default view.
        var x0 = i ? 0.64 : 0.075, y0 = st.horizon - 0.01 + 0.012 * i;
        var land = clearLanding(x0 + wBox / 2, y0 + hBox / 2, i ? -0.06 : 0.075);
        // A translate percentage is of the leaf's own box.
        var lx = (land.x - x0 - wBox / 2) / wBox * 100, ly = (land.y - y0 - hBox / 2) / hBox * 100;
        var leaf = place(el('div', 'pd-leaf'), x0, y0, wBox);
        leaf.style.setProperty('--lx', lx.toFixed(0) + '%');
        leaf.style.setProperty('--ly', ly.toFixed(0) + '%');
        leaf.style.setProperty('--ex', (lx * 0.47).toFixed(0) + '%');
        leaf.style.setProperty('--leaf-rest', (82 + Math.random() * 16).toFixed(0) + 'deg');
        leaf.style.setProperty('--leaf-delay', (-14 - i * 24) + 's');
        leaf.appendChild(pondArt(name, 'pd-leaf-art'));
        box.appendChild(leaf);
        var ring = place(el('div', 'pd-wavelet'), land.x, land.y);
        ring.style.setProperty('--leaf-delay', (-14 - i * 24) + 's');
        ring.appendChild(pondArt('wavelet'));
        box.appendChild(ring);
      });
    }
    plan.reeds.forEach(function (r) {
      var meta = pure.POND.reeds[r.id], w = r.h * meta.ar / pure.POND.aspect, root = r.mirror ? 1 - meta.root : meta.root;
      var n = place(el('div', 'pd-reed' + (r.mirror ? ' mirror' : '')), r.x - w * root, r.y - r.h, w);
      n.style.setProperty('--root', pct(root));
      n.style.setProperty('--amp', r.amp.toFixed(2));
      n.style.setProperty('--phase', '-' + r.phase.toFixed(2) + 's');
      n.appendChild(pondArt(r.id));
      box.appendChild(n);
    });
    // Every swimming bird sits in its own pool of the painted highlights, cut from the stage's boil layers at the bird's position so it follows any weekly layout.
    plan.birds.forEach(function (b) {
      if (b.pose !== 'float') return;
      // The one drifting bird slowly leaves its spot, so its pool is cut wide enough to follow it.
      var run = plan.drift && plan.drift.id === b.id ? Math.abs(plan.drift.dist) : 0;
      var x0 = Math.max(0, b.x - b.w * 0.8 - run), x1 = Math.min(1, b.x + b.w * 0.8 + run);
      var y0 = Math.max(0, b.y - b.h * 0.4), y1 = Math.min(1, b.y + b.h * 0.7);
      var w = x1 - x0, h = y1 - y0;
      var pool = place(el('div', 'pd-dboils'), x0, y0, w, h);
      pool.style.setProperty('--haze', hazeOf(b));
      pool.style.setProperty('--bg-w', (100 / w).toFixed(1) + '%');
      pool.style.setProperty('--bg-h', (100 / h).toFixed(1) + '%');
      pool.style.setProperty('--bg-x', (w < 1 ? x0 / (1 - w) * 100 : 0).toFixed(2) + '%');
      pool.style.setProperty('--bg-y', (h < 1 ? y0 / (1 - h) * 100 : 0).toFixed(2) + '%');
      ['a', 'b', 'c'].forEach(function (v, i) {
        var layer = el('div', 'pd-dboil');
        layer.style.backgroundImage = 'url("' + ART_BASE + POND_ART + stageName + '-boil-' + v + '.webp")';
        layer.style.setProperty('--boil-i', String(i));
        pool.appendChild(layer);
      });
      box.appendChild(pool);
    });
    plan.birds.forEach(function (b, depth) {
      var s = byId[b.id], c = castOf[b.id], float = b.pose === 'float';
      var node = el(interactive ? 'button' : 'div', 'duck pd-bird');
      place(node, b.x - b.w / 2, b.y - b.h * b.wl, b.w, b.h);
      node.style.zIndex = String(20 + depth);
      node.style.setProperty('--anchor', pct(b.wl));
      node.style.setProperty('--haze', hazeOf(b));
      if (float) { node.classList.add('floats'); node.style.setProperty('--bob-n', String(depth)); }
      var drift = el('div', 'pd-drift');
      if (float) drift.appendChild(rippleSet(b.sprite + '-rip-back', 'back', depth, live));
      else drift.appendChild(el('div', 'pd-shadow'));
      var flip = el('div', b.mirror ? 'pd-flip mirror' : 'pd-flip');
      if (float) flip.appendChild(pondArt(b.sprite + '-refl', 'pd-refl'));
      flip.appendChild(pondArt(b.sprite + '-' + b.tier, 'pd-sprite'));
      if (!float) flip.appendChild(pondArt('tuft', 'pd-tuft')).style.setProperty('--phase', '-' + (b.x * 2.6).toFixed(2) + 's');
      drift.appendChild(flip);
      if (float) drift.appendChild(rippleSet(b.sprite + '-rip-front', 'front', depth, live));
      if (live && plan.drift && plan.drift.id === b.id) {
        var d = plan.drift.dist / b.w * 100;
        // Three legs with long holds, then stillness for good: never a return swing.
        var ease = 'animation-timing-function:cubic-bezier(.45,0,.55,1)';
        var css = '@keyframes pd-drift{0%{transform:translateX(0);' + ease + '}22%{transform:translateX(' + d * 0.38 + '%)}' +
          '40%{transform:translateX(' + d * 0.38 + '%);' + ease + '}63%{transform:translateX(' + d * 0.74 + '%)}' +
          '80%{transform:translateX(' + d * 0.74 + '%);' + ease + '}100%{transform:translateX(' + d + '%)}}';
        document.head.appendChild(el('style', null, css));
        // The button drifts, not an inner wrapper, so its number, caption, focus ring and hit area travel with the bird.
        node.classList.add('drifting');
        node.style.setProperty('--drift-delay', plan.drift.delay.toFixed(1) + 's');
      }
      node.appendChild(drift);
      if (interactive) {
        node.type = 'button';
        node.setAttribute('aria-label', 'Open ' + s.title + ' (' + c.key + ')');
        add(node, el('span', 'ducknum', String(c.key)), el('span', 'duckcap', s.title));
        node.addEventListener('click', function () { open(s.id, node); });
        node.dataset.key = String(c.key);
        track(c.key, node);
      }
      box.appendChild(node);
    });
    return patch;
  }

  // Hidden tab, open book and reduced motion each hold the pond in place; it resumes from where it stopped.
  function pondSync() {
    var still = reduceMotion.matches && !POND_MOTION_WHEN_REDUCED;
    pondLive.forEach(function (p) {
      p.box.classList.toggle('live', !still);
      p.box.classList.toggle('held', pondHeld || document.hidden);
      if (!p.patch.pauseAnimations) return;
      if (still || pondHeld || document.hidden) p.patch.pauseAnimations();
      else p.patch.unpauseAnimations();
    });
  }
  function pondHold(on) {
    pondHeld = on;
    pondSync();
  }
  document.addEventListener('visibilitychange', pondSync);
  if (reduceMotion.addEventListener) reduceMotion.addEventListener('change', pondSync);
  else reduceMotion.addListener(pondSync);

  /* ---------- pond conditions: the reader's hour and Amsterdam's rain set the light ---------- */

  // ?pond=dusk,rain (dawn|day|dusk|night and rain|dry, either order) forces conditions; any ?pond skips the weather fetch.
  var POND_FORCE = QUERY.get('pond');
  var POND_PARTS = (POND_FORCE || '').split(',');
  var TOD_NAMES = ['dawn', 'day', 'dusk', 'night'];
  // Open-Meteo is keyless; the request carries only these fixed coordinates, never the reader's.
  var WEATHER_URL = 'https://api.open-meteo.com/v1/forecast?latitude=52.37&longitude=4.89&current=precipitation';
  var WEATHER_WAIT_MS = 4000;
  var RAIN_RINGS = [[.09, .25], [.2, .74], [.31, .12], [.42, .55], [.53, .88], [.64, .3], [.75, .67], [.86, .14], [.95, .5]];
  var RING_STOPS = [[42, 70], [46, 74], [36, 66]];

  function todName() {
    var forced = POND_PARTS.filter(function (p) { return TOD_NAMES.indexOf(p) >= 0; })[0];
    if (forced) return forced;
    var h = new Date().getHours();
    return h < 6 ? 'night' : h < 9 ? 'dawn' : h < 17 ? 'day' : h < 21 ? 'dusk' : 'night';
  }

  var obsLive = null; // 'rain' | 'dry' once the weather fetch answers; only the fetch may claim liveness
  // The frontispiece provenance line; a forced ?pond preview gets plain conditions, never liveness or the reader's hour.
  function obsText() {
    var tod = todName(), when = tod === 'day' ? 'in daylight' : 'at ' + tod;
    var forced = POND_FORCE !== null;
    var rain = forced ? POND_PARTS.indexOf('rain') >= 0 : obsLive === 'rain';
    var dry = forced ? POND_PARTS.indexOf('dry') >= 0 : obsLive === 'dry';
    var pond = (rain ? 'rain over the pond ' : dry ? 'a dry pond ' : 'the pond ') + when;
    if (forced) return 'obs. — ' + pond;
    // Each clause names its own source: the weather is Amsterdam's, the hour is the reader's.
    if (obsLive) {
      var src = (rain ? 'rain' : 'dry') + ', live from Amsterdam';
      return 'obs. — ' + src + (tod === 'day' ? ', in the reader’s daylight' : ', at the reader’s ' + tod);
    }
    return 'obs. — ' + pond + ', taken at the reader’s hour';
  }
  // The fetch can resolve after the book is built, so the line is restated wherever it already hangs.
  function obsUpdate() {
    var n = document.querySelector('.obsline');
    if (n) n.textContent = obsText();
  }

  function rainOn() {
    document.body.classList.add('cond-rain');
    pondLive.forEach(function (p) {
      p.box.appendChild(el('div', 'pd-rain'));
      // Rings land only on open water: between the stage's horizon and the near bank.
      RAIN_RINGS.forEach(function (r, i) {
        var ring = place(el('div', 'pd-rainring'), r[0], plan.st.horizon + r[1] * (0.96 - plan.st.horizon));
        ring.style.setProperty('--d', '-' + (i * 0.43).toFixed(2) + 's');
        // The cut keeps the near side of the ring, swung a jittered way round per ring.
        ring.style.setProperty('--arc-cut', (55 + (i * 97) % 250) + 'deg');
        ring.style.setProperty('--arc-from', RING_STOPS[i % 3][0] + '%');
        ring.style.setProperty('--arc-to', RING_STOPS[i % 3][1] + '%');
        // Perspective: rings nearer the bank land larger.
        ring.style.setProperty('--ring-scale', (0.8 + r[1] * 0.9).toFixed(2));
        ring.appendChild(pondArt('wavelet'));
        p.box.appendChild(ring);
      });
    });
  }

  function applyConditions() {
    document.body.classList.add('cond-' + todName());
    if (POND_FORCE !== null) {
      if (POND_PARTS.indexOf('rain') >= 0) rainOn();
      return;
    }
    if (!window.fetch || !window.AbortController) return;
    var ctl = new AbortController();
    setTimeout(function () { ctl.abort(); }, WEATHER_WAIT_MS);
    fetch(WEATHER_URL, { signal: ctl.signal, referrerPolicy: 'no-referrer' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || !d.current || typeof d.current.precipitation !== 'number') return;
        obsLive = d.current.precipitation > 0 ? 'rain' : 'dry';
        if (obsLive === 'rain') rainOn();
        obsUpdate();
      })
      .catch(function () { /* offline, blocked or slow: the pond stays dry */ });
  }

  var hot = {};
  function setHot(key, on) {
    (hot[key] || []).forEach(function (n) { n.classList.toggle('hot', on); });
  }
  function track(key, node, trigger) {
    (hot[key] = hot[key] || []).push(node);
    var t = trigger || node;
    t.addEventListener('mouseenter', function () { setHot(key, true); });
    t.addEventListener('mouseleave', function () { setHot(key, false); });
    t.addEventListener('focus', function () { setHot(key, true); });
    t.addEventListener('blur', function () { setHot(key, false); });
  }

  // The frontispiece is the same week's pond, still and not clickable.
  function paintFront() {
    if (!frontScene) return;
    frontScene.textContent = '';
    renderPond(frontScene, false, false);
  }

  function keyRow(s, c) {
    var b = el('button', 'keyrow');
    b.type = 'button';
    add(b, el('span', 'kn', c.key + '.'), txt(' '), el('span', 'ks', c.species), txt(' — '), el('span', 'kt', s.title));
    return b;
  }

  function buildPond() {
    var app = document.getElementById('app');
    var vista = el('div', 'vista');
    var head = el('header', 'vtitle');
    add(head, el('h1', 'pond-title', 'Field Notes'), el('p', 'pond-sub', rangeText));
    var pond = el('div', 'pond');
    pondLive.push({ box: pond, patch: renderPond(pond, true, true) });
    if (!stories.length) pond.appendChild(el('div', 'pond-empty', 'A quiet week. The pond is still.'));

    var foot = el('div', 'vfoot');
    var icon = el('button', 'bookbtn');
    icon.type = 'button';
    var tag = el('span', 'bookbtn-tag');
    icon.setAttribute('aria-label', 'Open the field guide');
    icon.title = 'Open the field guide';
    add(tag, art('book-button.webp', 'bookbtn-img'));
    add(icon, tag, el('span', 'bookbtn-eye'));
    icon.addEventListener('click', function () { open(0, icon); });

    if (stories.length) {
      var key = el('ol', 'platekey');
      key.setAttribute('aria-label', 'Key to the plate');
      stories.forEach(function (s) {
        var c = castOf[s.id];
        var row = keyRow(s, c);
        // A duck cropped out of the window is brought into frame first; the next click opens its story.
        row.addEventListener('click', function () {
          var duck = (hot[c.key] || []).filter(function (n) { return n.classList.contains('duck'); })[0];
          if (duck && duck.classList.contains('offplate') && panTo(s.id)) return;
          open(s.id, row);
        });
        track(c.key, row);
        key.appendChild(add(el('li'), row));
      });
      foot.appendChild(key);
    }
    foot.appendChild(bugJar('bugjar-pond'));
    // The span lives on the foot, not the book button, so the button's outline filter cannot rim the text.
    foot.appendChild(el('span', 'jar-cap bookcap', 'field guide'));
    foot.appendChild(icon);
    add(vista, pond, el('div', 'vscrim'), head, foot);
    app.appendChild(vista);

    // A bird mostly hidden behind a nearer one earns the window nothing, whole or not.
    var buried = plan.birds.map(function (b) { return pure.pondOcclusion(b, plan.birds) > pure.OCCLUDED_MAX; });
    // Cover-fit: the painting fills the viewport with the focal zone centred; birds cropped out stay reachable through the key.
    function coverFit() {
      var vw = vista.clientWidth, vh = vista.clientHeight, a = pure.POND.aspect;
      var w = Math.max(vw, vh * a), h = w / a, f = plan.st.focal, vis = vw / w;
      // Slide the window to keep the most birds whole (the lead and the breaking story count triple), then to sit nearest the focal zone.
      var best = 0, bestScore = -Infinity;
      for (var s = 0; s <= 1 - vis + 1e-9; s += 0.005) {
        var score = -Math.abs(f[0] - (s + vis / 2));
        plan.birds.forEach(function (b, i) {
          if (buried[i]) return;
          var key = byId[b.id].breaking || String(b.slot).indexOf('focal') === 0 ? 3 : 1;
          if (b.x - b.w / 2 >= s && b.x + b.w / 2 <= s + vis) score += key * 10;
          else if (b.x - b.w / 4 >= s && b.x + b.w / 4 <= s + vis) score += key * 6;
        });
        if (score > bestScore) { bestScore = score; best = s; }
      }
      var y = Math.min(0, Math.max(vh - h, vh / 2 - f[1] * h));
      pond.style.width = w + 'px';
      pond.style.height = h + 'px';
      pond.style.top = y + 'px';
      pan.w = w;
      pan.vis = vis;
      pan.s = pan.moved ? pan.s : best;
      setPan(pan.s);
    }

    // The window slides over the painting by drag, arrow keys or the glasses; `s` is the left edge as a fraction of the painting.
    var pan = { s: 0, w: 0, vis: 1, moved: false };
    var glasses = { l: panGlasses('l'), r: panGlasses('r') };
    function setPan(s) {
      pan.s = Math.max(0, Math.min(1 - pan.vis, s));
      pond.style.left = (-pan.s * pan.w) + 'px';
      var vw = vista.clientWidth, vh = vista.clientHeight, hidL = false, hidR = false;
      // Every rect is read before any class is written, so the pass costs one layout, not one per duck.
      var ducks = [].slice.call(pond.querySelectorAll('.duck')), rects = ducks.map(function (d) { return d.getBoundingClientRect(); });
      ducks.forEach(function (d, i) {
        var r = rects[i], cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        var offL = cx < 0, offR = cx > vw;
        var outX = offL || offR, out = outX || cy < 0 || cy > vh;
        d.classList.toggle('cropped', out);
        // Only a horizontally-cropped duck can be panned back, so only that earns the off-plate tag and the pan-first click.
        d.classList.toggle('offplate', outX);
        d.inert = out;
        markOffPlate(d, outX, offL ? 'left' : 'right');
        if (offL) hidL = true;
        if (offR) hidR = true;
      });
      glasses.l.hidden = !hidL;
      glasses.r.hidden = !hidR;
    }
    // The key says where a cropped duck went; the row's existing click already pans it back into view.
    function markOffPlate(duck, out, side) {
      (hot[duck.dataset.key] || []).forEach(function (n) {
        if (!n.classList.contains('keyrow')) return;
        var tag = n.querySelector('.koff');
        if (!out) { if (tag) tag.remove(); return; }
        if (!tag) n.appendChild(tag = el('span', 'koff'));
        var text = ' — off plate, ' + side;
        // setPan runs per pointermove; skipping no-op writes keeps the drag from relaying out the legend.
        if (tag.textContent !== text) tag.textContent = text;
      });
    }
    function panGlasses(side) {
      var b = el('button', 'glasses ' + side);
      b.type = 'button';
      b.hidden = true;
      b.setAttribute('aria-label', 'Look ' + (side === 'l' ? 'left' : 'right') + ' along the pond');
      var g = svgEl('svg', { viewBox: '0 0 40 26', 'aria-hidden': 'true' });
      [10, 30].forEach(function (cx) {
        g.appendChild(svgEl('circle', { cx: cx, cy: 16, r: 8, fill: 'none', stroke: 'currentColor', 'stroke-width': 2 }));
        g.appendChild(svgEl('rect', { x: cx - 3, y: 2, width: 6, height: 6, fill: 'currentColor' }));
      });
      g.appendChild(svgEl('path', { d: 'M18 15 Q20 11 22 15', fill: 'none', stroke: 'currentColor', 'stroke-width': 2 }));
      b.appendChild(g);
      b.addEventListener('click', function () { panBy(side === 'l' ? -0.6 : 0.6); });
      vista.appendChild(b);
      return b;
    }
    // A programmatic pan eases over `ms` (a drag does not); the ducks' rects settle only at the end, so the emblems are rechecked then.
    var easeTimer;
    function ease(ms) {
      pond.classList.add('easing');
      // One timer: an overlapping glide must not have its easing stripped by the previous one's timeout.
      clearTimeout(easeTimer);
      easeTimer = setTimeout(function () { easeOff(); setPan(pan.s); }, (ms || PAN_EASE_MS) + 50);
    }
    function easeOff() { pond.classList.remove('easing', 'settling'); }
    function panAt(s) {
      pan.moved = true;
      // A pan during the settle glide runs at the ordinary tempo.
      pond.classList.remove('settling');
      ease();
      setPan(s);
    }
    function panBy(frac) { panAt(pan.s + frac * pan.vis); }
    function panToBird(id) {
      var b = plan.birds.filter(function (q) { return q.id === id; })[0];
      if (!b) return false;
      panAt(b.x - pan.vis / 2);
      return true;
    }
    panTo = panToBird;
    // The hint judges emblem visibility at rest, so it must wait for the settle glide.
    function glassHint() {
      [glasses.l, glasses.r].forEach(function (g) { if (!g.hidden) g.classList.add('hint'); });
    }
    // A short glide into coverFit's choice announces that the painting pans; pan.moved stays false, so resize still owns the window.
    function settleIn() {
      if (reduceMotion.matches || !pond.querySelector('.duck.cropped')) return glassHint();
      var best = pan.s;
      setPan(best >= SETTLE_OFF ? best - SETTLE_OFF : best + SETTLE_OFF);
      if (pan.s === best) return glassHint();
      // Two frames, so the offset start paints before the glide home begins.
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          pond.classList.add('settling');
          ease(SETTLE_MS);
          setPan(best);
          setTimeout(glassHint, SETTLE_MS + 60);
        });
      });
    }

    var drag = null, dragged = false;
    vista.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || e.target.closest('.bookbtn, .keyrow, .glasses')) return;
      drag = { x: e.clientX, s: pan.s, id: e.pointerId, on: false };
    });
    vista.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x;
      if (!drag.on && Math.abs(dx) > PAN_DRAG_SLOP) {
        drag.on = true;
        try { vista.setPointerCapture(e.pointerId); } catch (err) { /* a synthetic or lost pointer: the drag still follows moves over the vista */ }
        vista.classList.add('grabbing');
        easeOff();
      }
      if (drag.on) { pan.moved = true; setPan(drag.s - dx / pan.w); }
    });
    function endDrag() {
      if (drag && drag.on) { dragged = true; setTimeout(function () { dragged = false; }, 60); }
      drag = null;
      vista.classList.remove('grabbing');
    }
    vista.addEventListener('pointerup', endDrag);
    vista.addEventListener('pointercancel', endDrag);
    // A drag that began on a duck must not also open its story.
    vista.addEventListener('click', function (e) { if (dragged) { e.stopPropagation(); e.preventDefault(); } }, true);
    document.addEventListener('keydown', function (e) {
      if (overlay && overlay.classList.contains('open')) return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (e.target.closest && e.target.closest('input, textarea, [contenteditable]')) return;
      e.preventDefault();
      panBy(e.key === 'ArrowLeft' ? -PAN_KEY_STEP : PAN_KEY_STEP);
    });

    coverFit();
    window.addEventListener('resize', coverFit);
    pondSync();
    settleIn();
  }

  function buildHistoryNav() {
    if (!issue.prev_week) return;
    var prev = el('a', 'histtab', '◀ last week');
    prev.href = prevHref();
    var all = el('a', 'allweeks', 'all weeks');
    all.href = '../../index.html';
    add(document.body, prev, all);
  }

  /* ---------- start ---------- */

  function assemble() {
    ensureDefs();
    buildPages();
    buildPageEls();
    buildBook();
    paintFront();
  }
  // Page breaks depend on the page size, which changes at the narrow breakpoint, so the book is laid out again there.
  function reassemble() {
    teardownBook();
    assemble();
  }
  function onNarrowChange() {
    if (!overlay) return;
    // Closing first releases the pond hold and the rider; the rebuild below would otherwise drop the overlay under them.
    var wasOpen = overlay.classList.contains('open');
    var placeId = wasOpen ? spreads[cur].tabs[0] : null;
    var was = cur, atEnd = cur === spreads.length - 1;
    // Spreads hold different amounts of a section in each layout, so the place travels as a fraction of the section, sampled at the spread's middle.
    var frac = placeId ? (cur - tabTarget(placeId) + 0.5) / sectionLength(placeId) : 0;
    if (wasOpen) close();
    reassemble();
    if (wasOpen) open(reopenAt(placeId, frac, atEnd, was));
  }
  function sectionLength(id) {
    var at = tabTarget(id), end = at;
    while (end + 1 < spreads.length && spreads[end + 1].tabs.indexOf(id) >= 0) end++;
    return end - at + 1;
  }
  // The same place in the rebuilt book: the section's start plus its fraction of the new length; tab-less spreads keep their index.
  function reopenAt(placeId, frac, atEnd, was) {
    var last = spreads.length - 1;
    if (!placeId) return atEnd ? last : Math.min(was, last);
    var len = sectionLength(placeId);
    return tabTarget(placeId) + Math.min(Math.floor(frac * len), len - 1);
  }
  if (narrowMq.addEventListener) narrowMq.addEventListener('change', onNarrowChange);
  else narrowMq.addListener(onNarrowChange);

  // Measuring needs the real faces, so the book waits for them (or gives up after FONT_WAIT_MS).
  function fontsReady() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    var loads = Promise.all(['13px "Fell"', 'italic 13px "Fell"', '13px "Fell SC"'].map(function (f) { return document.fonts.load(f); }));
    return Promise.race([loads, new Promise(function (r) { setTimeout(r, FONT_WAIT_MS); })]);
  }

  buildHistoryNav();
  buildPond();
  applyConditions();
  fontsReady().then(assemble, assemble).then(function () {
    if (pendingOpen) open(pendingOpen[0], pendingOpen[1]);
    else if (START_PAGE >= 1 && START_PAGE <= spreads.length) open(START_PAGE - 1, null);
  }).catch(function (err) { console.error('Field Notes: the book failed to build', err); });
})();
