/* Field Notes page app: builds the pond and the field-guide book from the inlined ISSUE. */
(function () {
  'use strict';

  // SVG fallbacks, used only when a plate or cut-out is missing.
  var SVG = {
    sql: 'duck-sql.svg', perf: 'duck-perf.svg', ext: 'duck-ext.svg',
    internals: 'duck-internals.svg', blog: 'duck-blog.svg', breaking: 'goose-breaking.svg'
  };
  // [suffix, float (cut at the waterline) | bank (feet on grass) | sky (flying), width/height]
  var POSES = {
    sql: [['', 'float', 3.59], ['-b', 'bank', 1.69], ['-c', 'bank', 1.46]],
    perf: [['', 'bank', 0.67], ['-b', 'float', 2.16], ['-c', 'float', 2.31]],
    internals: [['', 'float', 2.23], ['-b', 'bank', 1.185], ['-c', 'bank', 1.05]],
    blog: [['', 'bank', 2.16], ['-b', 'bank', 1.49], ['-c', 'bank', 1.28]],
    breaking: [['', 'bank', 0.61], ['-b', 'bank', 1.03]],
    ext: [['', 'sky', 1.24], ['-b', 'float', 2.02], ['-c', 'bank', 1.68]]
  };
  // Baselines as pond-height fractions; in pond.png the far shore is near .32 and the bank edge near .86.
  var LEVELS = {
    float: [0.49, 0.57, 0.65, 0.73, 0.81],
    bank: [0.93, 0.975],
    sky: [0.2, 0.27]
  };
  // sqrt(width * height) per pond unit, at the far and near end of each band.
  var SIZE = { float: [0.068, 0.112], bank: [0.1, 0.11], sky: [0.085, 0.085] };
  var TAB_CLASS = { sql: 't-merge', ext: 't-merge', internals: 't-merge', perf: 't-parquet', blog: 't-ice' };
  var KIND_LABEL = { 't-merge': 'new feature', 't-parquet': 'performance', 't-goose': 'breaking change', 't-ice': 'blog or ecosystem' };
  var PAGE_W = 400;
  var PAGE_H = 600; // 2:3, in step with --page-ratio in style.css
  var PAGE_MIN_W = 310;
  var PAGE_MIN_H = 300;
  var PAGE_MAX_W = 900;
  var PAGE_MAX_H = 1200;
  var FLIP_MS = 800;
  var TAB_MAX = 7; // what fits the die-cut tab box
  var STOP = {};
  'the and for new with now add adds fix fixes support supports into from over via not are was has have its duckdb house'.split(' ')
    .forEach(function (w) { STOP[w] = 1; });
  var GLOSS_BUDGET = 700; // characters of term text that fit one glossary page
  // Budgets are sized for the narrow (single-page, 324x486) layout, the tighter of the two.
  var INDEX_BUDGET = 700; // characters of index text (plus INDEX_ROW per entry) that fit one index page
  var INDEX_ROW = 40;
  var ALSO_BUDGET = 800; // characters of also-seen text (plus ALSO_ROW per entry) that fit one page
  var ALSO_ROW = 30;
  var CROWD_AT = 6;
  var PAD = 6; // px kept clear around every duck and label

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

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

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
  function art(file, cls, fallback) {
    var img = el('img', cls);
    img.src = ART_BASE + file;
    img.alt = '';
    img.draggable = false;
    if (fallback) img.addEventListener('error', function () { img.onerror = null; img.src = ART_BASE + fallback; }, { once: true });
    return img;
  }
  function safeUrl(u) { return /^https?:\/\//i.test(u || '') ? u : null; }
  function link(label, url) {
    var u = safeUrl(url);
    if (!u) return document.createTextNode(label);
    var a = el('a', null, label);
    a.href = u;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return a;
  }
  function roleOf(s) { return s.breaking ? 'breaking' : (SVG[s.category] ? s.category : 'blog'); }
  function tabClass(s) { return s.breaking ? 't-goose' : (TAB_CLASS[s.category] || 't-ice'); }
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

  /* ---------- spreads ---------- */

  // Flat page list: index 0 is the cover, then pages pair up (1,2), (3,4)... and chapters start on even (right) pages.
  var pages = [];
  var spreads = [];
  var storySpread = {};
  var storyPage = {};
  var tabSpread = {};

  function bullets(list) {
    var ul = el('ul');
    (list || []).forEach(function (t) { ul.appendChild(el('li', null, t)); });
    return ul;
  }

  function coverPage(p) {
    p.classList.add('kraft');
    p.appendChild(el('div', 'sp-name', 'Field Notes'));
    p.appendChild(el('hr', 'rule'));
    p.appendChild(el('div', 'scribble', issue.range || issue.week));
  }
  function frontispiece(p) {
    p.classList.add('cover', 'front');
    p.appendChild(art('pond.png', 'vignette', 'pond.svg'));
    p.appendChild(el('div', 'scribble', issue.range || ('week ' + issue.week)));
    p.appendChild(el('p', 'sp-latin', issue.weather));
  }
  function fillerPage(p) {
    p.classList.add('filler');
    p.appendChild(art('book-icon.svg'));
  }
  function blank() {}

  function shownTitle(s) { return (s.breaking ? '⚠ ' : '') + s.title; }
  function prevHref() { return '../' + issue.prev_week + '/index.html'; }

  function indexPage(chunk, first, last) {
    return function (p) {
      p.appendChild(el('h2', 'sp-name', first ? 'Index' : 'Index (continued)'));
      if (!stories.length) {
        p.appendChild(el('p', 'scribble', 'A quiet week. Nothing new on the pond.'));
        return;
      }
      var ul = el('ul', 'idx');
      chunk.forEach(function (s) {
        var b = el('button');
        b.type = 'button';
        add(b, el('span', 't', shownTitle(s)), document.createTextNode(' '),
          el('span', 'pg', 'p.' + storyPage[s.id]), el('span', 'o', s.index_line));
        b.addEventListener('click', function () { go(storySpread[s.id]); closeBtn.focus(); });
        ul.appendChild(add(el('li'), b));
      });
      p.appendChild(ul);
      if (!last) return;
      var seen = [];
      stories.forEach(function (s) { var c = tabClass(s); if (seen.indexOf(c) < 0) seen.push(c); });
      var key = el('div', 'termbox legend');
      seen.forEach(function (c) {
        var sw = el('i', c);
        sw.setAttribute('aria-hidden', 'true');
        add(key, add(el('span'), sw, document.createTextNode(KIND_LABEL[c])));
      });
      if (seen.length) p.appendChild(key);
    };
  }

  function storyOpen(s) {
    return function (p) {
      p.classList.add('plate');
      var plate = el('div', 'plate-duck');
      var role = roleOf(s);
      plate.appendChild(art('plate-' + role + '.jpg', null, SVG[role]));
      if (s.breaking) plate.appendChild(art('stamp-breaks.svg', 'plate-stamp'));
      p.appendChild(plate);
      p.appendChild(el('h2', 'sp-name', s.title));
      if (s.latin) p.appendChild(el('p', 'sp-latin', s.latin));
      var meta = el('div', 'sp-meta');
      meta.appendChild(document.createTextNode(s.category));
      if ((s.authors || []).length) meta.appendChild(document.createTextNode(' · by ' + s.authors.join(', ')));
      (s.links || []).forEach(function (l, i) {
        meta.appendChild(document.createTextNode(i === 0 ? ' · ' : ', '));
        meta.appendChild(link(l.label, l.url));
      });
      p.appendChild(meta);
      p.appendChild(el('div', 'sect', 'What it is'));
      p.appendChild(bullets(s.what));
      if ((s.terms || []).length) {
        var box = el('div', 'termbox');
        s.terms.forEach(function (t, i) {
          var line = el('div');
          add(line, el('b', null, t.term), document.createTextNode(' — ' + t.gloss));
          box.appendChild(line);
        });
        p.appendChild(box);
      }
    };
  }
  function storyRest(s) {
    return function (p) {
      p.appendChild(el('div', 'sect', 'Why it matters'));
      p.appendChild(bullets(s.why));
      if (s.snippet) {
        var box = el('div', 'tryout');
        box.appendChild(el('div', 'sect', 'Try it'));
        box.appendChild(el('div', 'sqlbox', s.snippet.sql));
        if (s.snippet.wasm_live === true) {
          box.setAttribute('data-story', s.id);
          var run = el('button', 'runbtn', 'run');
          run.type = 'button';
          run.addEventListener('click', function () { window.runSnippet(s.id); });
          box.appendChild(run);
          var out = el('div', 'sqlbox runout');
          out.hidden = true;
          box.appendChild(out);
          var note = el('div', 'scribble');
          note.hidden = true;
          box.appendChild(note);
        } else {
          box.appendChild(el('div', 'sqlbox', s.snippet.output));
          if (s.snippet.note) box.appendChild(el('div', 'scribble', s.snippet.note));
        }
        p.appendChild(box);
      }
      if (s.scribble) p.appendChild(el('p', 'scribble', s.scribble));
    };
  }

  function alsoSeenPage(chunk, first) {
    return function (p) {
      p.classList.add('alsoseen');
      p.appendChild(el('h2', 'sp-name', first ? 'Also seen' : 'Also seen (continued)'));
      var ul = el('ul');
      chunk.forEach(function (a) { ul.appendChild(add(el('li'), link(a.line, a.url))); });
      p.appendChild(ul);
    };
  }

  function glossaryTerms() {
    var seen = {}, out = [];
    stories.forEach(function (s) {
      (s.terms || []).forEach(function (t) {
        var k = t.term.toLowerCase();
        if (!seen[k]) { seen[k] = 1; out.push(t); }
      });
    });
    return out.sort(function (a, b) { return a.term.toLowerCase() < b.term.toLowerCase() ? -1 : 1; });
  }
  function termSize(t) { return t.term.length + t.expansion.length + (t.detail || '').length; }
  function glossPage(terms, first) {
    return function (p) {
      p.classList.add('gloss');
      if (first) p.appendChild(el('h2', 'sp-name', 'Glossary'));
      var dl = el('dl');
      terms.forEach(function (t) {
        dl.appendChild(el('dt', null, t.term));
        dl.appendChild(el('dd', null, t.expansion));
        if (t.detail) dl.appendChild(el('dd', 'detail', t.detail));
      });
      p.appendChild(dl);
    };
  }

  function buildPages() {
    var lastTabs = [], lastLabel = '';
    function push(build, label, tabs, nums) {
      pages.push({ build: build, label: label, tabs: tabs, nums: nums !== false });
      lastTabs = tabs;
      lastLabel = label;
      return pages.length - 1;
    }
    // The index starts on a right (even) page; stories, also-seen and the glossary open on a left (odd) page.
    function odd() { if (pages.length % 2 === 0) push(fillerPage, lastLabel, lastTabs); }
    function spreadOfPage(i) { return Math.ceil(i / 2); }

    push(coverPage, 'cover', [], false);
    push(frontispiece, 'frontispiece', ['idx'], false);
    var indexChunks = stories.length
      ? pure.paginate(stories, function (s) { return INDEX_ROW + s.title.length + (s.index_line || '').length; }, INDEX_BUDGET)
      : [[]];
    indexChunks.forEach(function (chunk, n) {
      var at = push(indexPage(chunk, n === 0, n === indexChunks.length - 1), 'index', ['idx']);
      if (n === 0) tabSpread.idx = spreadOfPage(at);
    });
    stories.forEach(function (s) {
      odd();
      storyPage[s.id] = push(storyOpen(s), s.title, [s.id]);
      storySpread[s.id] = spreadOfPage(storyPage[s.id]);
      push(storyRest(s), s.title, [s.id]);
    });
    if (alsoSeen.length) {
      odd();
      pure.paginate(alsoSeen, function (a) { return ALSO_ROW + a.line.length; }, ALSO_BUDGET).forEach(function (chunk, n) {
        var at = push(alsoSeenPage(chunk, n === 0), 'also seen', ['more']);
        if (n === 0) tabSpread.more = spreadOfPage(at);
      });
      odd();
    }
    var terms = glossaryTerms();
    if (terms.length) odd();
    pure.paginate(terms, termSize, GLOSS_BUDGET).forEach(function (chunk, n) {
      var at = push(glossPage(chunk, n === 0), 'glossary', ['gloss']);
      if (n === 0) tabSpread.gloss = spreadOfPage(at);
    });
    // The back cover must land on an odd (left) index so the last spread is [back cover | nothing].
    if (pages.length % 2 === 0) push(blank, pages[pages.length - 1].label, lastTabs, false);
    push(blank, 'back cover', [], false);
    for (var s = 0; s <= pages.length >> 1; s++) {
      var l = s ? 2 * s - 1 : -1, r = 2 * s;
      var rp = pages[r] || pages[l];
      spreads.push({ L: l, R: r, label: rp ? rp.label : '', tabs: (pages[l] ? pages[l].tabs : []).concat(pages[r] ? pages[r].tabs : []) });
    }
  }

  // Built once; the flip library takes ownership of these nodes (odd index = left page).
  function buildPageEls() {
    pages.forEach(function (pg, i) {
      var p = el('section', 'page ' + (i % 2 ? 'left' : 'right'));
      if (i === 0 || i === pages.length - 1) {
        p.setAttribute('data-density', 'hard');
        p.classList.add('hardcover');
      }
      var body = el('div', 'pagebody');
      var inner = el('div', 'pagecontent');
      body.appendChild(inner);
      pg.build(inner);
      // Boxes pinned to the page foot live outside the content so the content flows around their height.
      [].slice.call(inner.children).forEach(function (c) { if (c.classList.contains('termbox')) body.appendChild(c); });
      if (pg.nums) body.appendChild(el('span', 'pagenum', String(i)));
      p.appendChild(body);
      pg.el = p;
    });
  }

  /* ---------- book shell ---------- */

  var cur = 0;
  var overlay, book, spreadEl, tabsEl, prevBtn, nextBtn, where, closeBtn, opener;
  var tabEls = {};
  var flipper = null;

  function buildBook() {
    overlay = el('div', 'overlay');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Field Notes book');
    var zone = el('div', 'bookzone');
    book = el('div', 'book');
    spreadEl = el('div', 'spread');
    tabsEl = el('div', 'tabs');
    closeBtn = el('button', 'closebtn', '×');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Close the book');
    closeBtn.addEventListener('click', close);

    function addTab(id, cls, label, title, target) {
      var t = el('button', 'tab ' + cls, label);
      t.type = 'button';
      t.title = title;
      t.setAttribute('aria-label', title);
      t.addEventListener('click', function () { go(target); });
      tabEls[id] = t;
      tabsEl.appendChild(t);
    }
    addTab('idx', 't-idx', 'index', 'Index', tabSpread.idx);
    stories.forEach(function (s) { addTab(s.id, tabClass(s), tabLabel(s), s.title, storySpread[s.id]); });
    if (tabSpread.more != null) addTab('more', 't-more', 'MORE', 'Also seen', tabSpread.more);
    if (tabSpread.gloss != null) addTab('gloss', 't-gloss', 'gloss', 'Glossary', tabSpread.gloss);

    if (issue.prev_week) {
      var last = el('a', 'tab t-last', 'last wk');
      last.href = prevHref();
      last.title = 'Last week';
      tabsEl.appendChild(last);
    }

    tabsEl.style.setProperty('--tab-n', tabsEl.children.length);
    var card = add(el('div', 'pcard'), add(el('div', 'pcard-label'), el('b', null, issue.range), el('span', null, issue.weather || '')));
    var pen = add(el('div', 'pen'), add(el('div', 'sleeve')), art('fountain-pen.png'));
    add(book, card, el('div', 'pocket'), pen, spreadEl, tabsEl, closeBtn);
    prevBtn = el('button', null, '‹ prev');
    nextBtn = el('button', null, 'next ›');
    prevBtn.type = nextBtn.type = 'button';
    where = el('span', 'where');
    where.setAttribute('aria-live', 'polite');
    prevBtn.addEventListener('click', function () { step(-1); });
    nextBtn.addEventListener('click', function () { step(1); });
    add(zone, book, add(el('div', 'booknav'), prevBtn, where, nextBtn));
    overlay.appendChild(zone);
    overlay.addEventListener('mousedown', function (e) { if (e.target === overlay) close(); });
    document.body.appendChild(overlay);
  }

  // The flip library measures its parent, so it starts on first open, once the overlay is visible.
  function startBook(spread) {
    var reduced = reduceMotion.matches;
    flipper = new St.PageFlip(spreadEl, {
      width: PAGE_W, height: PAGE_H, size: 'stretch',
      minWidth: PAGE_MIN_W, maxWidth: PAGE_MAX_W, minHeight: PAGE_MIN_H, maxHeight: PAGE_MAX_H,
      showCover: true, usePortrait: true, drawShadow: true, maxShadowOpacity: 0.5,
      flippingTime: reduced ? 1 : FLIP_MS, showPageCorners: !reduced, disableFlipByClick: true,
      startPage: pageFor(spread), mobileScrollSupport: false
    });
    flipper.on('flip', function (e) { cur = spreadOf(e.data); refresh(); });
    flipper.on('changeOrientation', function () { setTimeout(fit, 0); });
    // The closed look (pocket, hidden tabs) only holds while the book rests on a cover.
    flipper.on('changeState', function (e) {
      if (e.data === 'flipping' || e.data === 'user_fold') book.removeAttribute('data-closed');
    });
    flipper.loadFromHTML(pages.map(function (pg) { return pg.el; }));
    fit();
    window.addEventListener('resize', function () { setTimeout(fit, 120); });
  }
  // Page content is laid out at the base page size; --k scales it to the page the library draws.
  function fit() {
    if (!flipper) return;
    var base = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--page-base-w'));
    book.style.setProperty('--k', flipper.getBoundsRect().pageWidth / base);
  }
  function isPortrait() {
    return flipper ? flipper.getOrientation() === 'portrait' : spreadEl.clientWidth < PAGE_MIN_W * 2;
  }
  function spreadOf(pageIdx) { return Math.min(spreads.length - 1, Math.ceil(pageIdx / 2)); }
  // One page at a time shows a chapter's first page, which is the left page except for the index.
  function pageFor(k) {
    var sp = spreads[k];
    if (isPortrait() && k > 0 && k !== tabSpread.idx && pages[sp.L]) return sp.L;
    return pages[sp.R] ? sp.R : sp.L;
  }

  function refresh(moving) {
    var sp = spreads[cur];
    var closed = !moving && flipper && flipper.getOrientation() === 'landscape' && (cur === 0 || cur === spreads.length - 1);
    if (closed) book.setAttribute('data-closed', cur === 0 ? 'front' : 'back');
    else book.removeAttribute('data-closed');
    Object.keys(tabEls).forEach(function (k) { tabEls[k].classList.toggle('active', sp.tabs.indexOf(k) >= 0); });
    prevBtn.disabled = cur === 0;
    nextBtn.disabled = cur === spreads.length - 1;
    where.textContent = sp.label + ' · ' + (cur + 1) + ' / ' + spreads.length;
  }

  // Backward animation fails in single-page mode (the library's flipPrev and flip() both stall), so that case turns instantly.
  function step(dir) {
    if (flipper.getOrientation() === 'portrait') {
      var to = flipper.getCurrentPageIndex() + dir;
      if (to < 0 || to >= pages.length) return;
      if (dir > 0) flipper.flip(to);
      else { flipper.turnToPage(to); cur = spreadOf(to); refresh(); }
    } else if (dir > 0) flipper.flipNext();
    else flipper.flipPrev();
  }

  function go(target) {
    target = Math.max(0, Math.min(spreads.length - 1, target));
    if (target === cur) return;
    var back = target < cur;
    cur = target;
    refresh(true);
    if (back && flipper.getOrientation() === 'portrait') flipper.turnToPage(pageFor(cur));
    else flipper.flip(pageFor(cur));
  }

  function open(i, from) {
    cur = i;
    opener = from || document.activeElement;
    overlay.classList.add('open');
    if (!flipper) startBook(i);
    else { flipper.turnToPage(pageFor(i)); fit(); }
    refresh();
    closeBtn.focus();
  }
  function close() {
    overlay.classList.remove('open');
    if (opener && opener.focus) opener.focus();
  }

  document.addEventListener('keydown', function (e) {
    if (!overlay.classList.contains('open')) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'ArrowLeft') step(-1);
  });

  /* ---------- pond ---------- */

  // Deterministic: the n-th story of a role takes pose n mod count, mirrored on every second lap.
  function poseFor(role, n) {
    var list = POSES[role];
    var p = list[n % list.length];
    return { file: 'duck-' + role + p[0] + '.png', kind: p[1], ratio: p[2], flip: Math.floor(n / list.length) % 2 === 1 };
  }

  function overlaps(a, b) { return a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]; }

  // Waterline-anchored layout in pond pixels: depth sets size, and no body or label overlaps another.
  function layoutPond(pond, items) {
    var W = pond.clientWidth, H = pond.clientHeight;
    if (!W || !items.length) return;
    var unit = (W + 2.4 * H) / 2;
    var order = pure.placementOrder(items);
    var icon = pond.querySelector('.bookicon');
    var blocks = icon ? [{ boxes: [[icon.offsetLeft - PAD, icon.offsetTop - PAD, icon.offsetLeft + icon.offsetWidth + PAD, icon.offsetTop + icon.offsetHeight + PAD]] }] : [];
    var placed;

    function sizeAt(it, frac, k) {
      var lv = LEVELS[it.kind], sz = SIZE[it.kind];
      var t = lv.length > 1 ? (frac - lv[0]) / (lv[lv.length - 1] - lv[0]) : 0;
      var g = unit * (sz[0] + (sz[1] - sz[0]) * t) * k * pure.sizeScale(it.size);
      var s = Math.sqrt(it.ratio);
      return { w: g * s, h: g / s };
    }
    function boxes(it, cx, base, sz) {
      var body = [cx - sz.w / 2 - PAD, base - sz.h - PAD, cx + sz.w / 2 + PAD, base + PAD];
      var lw = it.labelW + PAD, lh = it.labelH + PAD;
      var label = it.kind === 'sky'
        ? [cx - lw / 2, base, cx + lw / 2, base + lh * 1.3]
        : [cx - lw / 2, base - sz.h - lh * 1.3, cx + lw / 2, base - sz.h];
      return [body, label];
    }
    function hits(list, bs) {
      return list.some(function (p) { return bs.some(function (b) { return p.boxes.some(function (q) { return overlaps(b, q); }); }); });
    }
    function fits(bs, free) {
      var inside = bs.every(function (b) { return b[0] >= 0 && b[2] <= W && b[1] >= 0 && b[3] <= H; });
      return inside && (free || !(hits(placed, bs) || hits(blocks, bs)));
    }
    function tryPlace(k, free) {
      placed = [];
      var step = W * 0.012;
      for (var n = 0; n < order.length; n++) {
        var it = order[n], best = null;
        var lv = LEVELS[it.kind];
        for (var li = 0; li < lv.length; li++) {
          var base = lv[li] * H, sz = sizeAt(it, lv[li], k);
          var pref = Math.abs(li - it.lane % lv.length) * W * 0.07;
          for (var cx = sz.w / 2 + PAD; cx <= W - sz.w / 2 - PAD; cx += step) {
            var cost = Math.abs(cx - it.tx) + pref;
            if (best && cost >= best.cost) continue;
            var bs = boxes(it, cx, base, sz);
            if (fits(bs, free)) best = { cost: cost, cx: cx, base: base, sz: sz, boxes: bs };
          }
        }
        if (!best) return false;
        best.it = it;
        placed.push(best);
      }
      return true;
    }
    var k = 1;
    while (!tryPlace(k, false) && k > 0.45) k *= 0.92;
    if (placed.length < order.length) { k = 0.45; tryPlace(k, true); }
    placed.forEach(function (p) {
      var d = p.it.btn;
      d.style.left = (p.cx - p.sz.w / 2) + 'px';
      d.style.top = (p.base - p.sz.h) + 'px';
      d.style.width = p.sz.w + 'px';
      d.style.height = p.sz.h + 'px';
      d.style.visibility = 'visible';
    });
  }

  function buildPond() {
    var app = document.getElementById('app');
    var wrap = el('div', 'wrap');
    wrap.appendChild(el('h1', 'pond-title', 'The Pond'));
    wrap.appendChild(el('p', 'pond-sub', 'what moved in duckdb land · ' + issue.range));
    if (issue.weather) wrap.appendChild(el('p', 'pond-weather', issue.weather));
    var pond = el('div', 'pond');
    if (stories.length > CROWD_AT) pond.classList.add('crowd');
    pond.appendChild(art('pond.png', 'pond-bg', 'pond.svg'));
    if (!stories.length) pond.appendChild(el('div', 'pond-empty', 'A quiet week. The pond is still.'));
    var seen = {}, items = [], lanes = { float: 0, bank: 0, sky: 0 }, total = { float: 0, bank: 0, sky: 0 };
    var poses = stories.map(function (s) {
      var role = roleOf(s);
      var p = poseFor(role, seen[role] = (seen[role] == null ? 0 : seen[role] + 1));
      p.role = role;
      total[p.kind]++;
      return p;
    });
    stories.forEach(function (s, i) {
      var p = poses[i];
      var d = el('button', 'duck ' + p.kind);
      d.type = 'button';
      d.style.visibility = 'hidden';
      d.setAttribute('aria-label', 'Open ' + s.title);
      var img = art(p.file, p.flip ? 'flip' : null, SVG[p.role]);
      var label = el('span', 'ducklabel', shownTitle(s));
      add(d, label, img, p.kind === 'float' ? el('span', 'ripple') : null);
      d.addEventListener('click', function () { open(storySpread[s.id], d); });
      pond.appendChild(d);
      var j = lanes[p.kind]++;
      items.push({ btn: d, label: label, kind: p.kind, ratio: p.ratio, lane: j, tx: 0, jx: (j + 0.5) / total[p.kind],
        rank: p.kind === 'sky' ? 0 : p.kind === 'bank' ? 1 : 2, size: s.size });
    });
    var icon = el('button', 'bookicon');
    icon.type = 'button';
    icon.setAttribute('aria-label', 'Open the field guide');
    add(icon, art('book-icon.png', null, 'book-icon.svg'), el('span', 'lbl', 'field guide'));
    icon.addEventListener('click', function () { open(0, icon); });
    pond.appendChild(icon);
    wrap.appendChild(pond);
    wrap.appendChild(el('div', 'hint', 'click a duck for its plate · the book for cover & index · tabs jump anywhere'));
    app.appendChild(wrap);
    function relayout() {
      var W = pond.clientWidth;
      items.forEach(function (it) {
        it.tx = it.jx * W;
        it.labelW = it.label.offsetWidth;
        it.labelH = it.label.offsetHeight;
      });
      layoutPond(pond, items);
    }
    relayout();
    if (window.ResizeObserver) new ResizeObserver(relayout).observe(pond);
    else window.addEventListener('resize', relayout);
  }

  function buildHistoryNav() {
    if (!issue.prev_week) return;
    var prev = el('a', 'histtab', '◀ last week');
    prev.href = prevHref();
    var all = el('a', 'allweeks', 'all weeks');
    all.href = '../../index.html';
    add(document.body, prev, all);
  }

  buildHistoryNav();
  buildPages();
  buildPageEls();
  buildPond();
  buildBook();
})();
