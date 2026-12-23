(function () {
  var VERSION = '1.32.0';
  var MAX_ROWS = 20;
  var CDN = 'https://cdn.jsdelivr.net/npm/@duckdb/duckdb-wasm@' + VERSION + '/+esm';
  var pure = window.FieldNotesPure;

  function story(id) {
    // ISSUE is a top-level const, so it is not reachable as window.ISSUE.
    if (window.FN_ENTRIES && window.FN_ENTRIES[id]) return window.FN_ENTRIES[id];
    var list = (typeof ISSUE !== 'undefined' && ISSUE.stories) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  var bundlePromise = null;

  // Only the import and bundle choice are cached; each run gets its own database so tables and SET values never leak between snippets.
  function loadBundle() {
    if (!bundlePromise) {
      bundlePromise = import(CDN).then(function (duckdb) {
        return duckdb.selectBundle(duckdb.getJsDelivrBundles()).then(function (bundle) { return { duckdb: duckdb, bundle: bundle }; });
      });
      bundlePromise.catch(function () { bundlePromise = null; });
    }
    return bundlePromise;
  }

  function boot() {
    return loadBundle().then(function (b) {
      // Workers can't load cross-origin URLs directly; wrap in a same-origin blob.
      var url = URL.createObjectURL(new Blob(
        ['importScripts("' + b.bundle.mainWorker + '");'], { type: 'text/javascript' }));
      var worker = new Worker(url);
      URL.revokeObjectURL(url);
      var db = new b.duckdb.AsyncDuckDB(new b.duckdb.ConsoleLogger(b.duckdb.LogLevel.WARNING), worker);
      return db.instantiate(b.bundle.mainModule, b.bundle.pthreadWorker).then(function () { return db; }, function (e) {
        worker.terminate();
        throw e;
      });
    });
  }

  function isEdited(sql, original) {
    return sql.trim() !== original.trim();
  }

  function format(table) {
    var fields = table.schema.fields;
    var cols = fields.map(function (f) { return f.name; });
    // By column index, so duplicate column names stay separate.
    var vectors = fields.map(function (f, i) { return table.getChildAt(i); });
    var shown = Math.min(table.numRows, MAX_ROWS);
    var rows = [];
    for (var r = 0; r < shown; r++) {
      rows.push(fields.map(function (f, i) { return pure.formatValue(vectors[i].get(r), f.type); }));
    }
    var w = cols.map(function (c, i) {
      return rows.reduce(function (m, r) { return Math.max(m, r[i].length); }, c.length);
    });
    function line(cells) { return cells.map(function (c, i) { return c + ' '.repeat(w[i] - c.length); }).join(' | '); }
    var out = [line(cols), w.map(function (n) { return '-'.repeat(n); }).join('-+-')];
    rows.forEach(function (r) { out.push(line(r)); });
    if (table.numRows > shown) out.push('… ' + (table.numRows - shown) + ' more rows');
    return out.join('\n');
  }

  function fallback(s, out, noteEl, why) {
    out.textContent = s.snippet.output || '';
    noteEl.textContent = (s.snippet.note ? s.snippet.note + ' ' : '') + '(' + why + '; this is the captured output)';
    noteEl.hidden = false;
  }

  // The same rule check_schema applies; wasm is browser-sandboxed, so the allowlist is not repeated here.
  function settingSql(setting) {
    if (!setting || !/^[a-z_]+$/.test(setting.name) || typeof setting.value !== 'string') return null;
    return 'SET ' + setting.name + " = '" + setting.value.replace(/'/g, "''") + "'";
  }

  function sourceOf(box) {
    return box.querySelector('.sqlsrc');
  }

  function makeEditable(src) {
    src.setAttribute('contenteditable', 'plaintext-only');
    if (src.contentEditable !== 'plaintext-only') src.setAttribute('contenteditable', 'true');
    src.setAttribute('spellcheck', 'false');
    src.setAttribute('role', 'textbox');
    src.setAttribute('aria-multiline', 'true');
    src.setAttribute('aria-label', 'SQL, editable');
  }

  function currentSql(src) {
    // innerText keeps line breaks when the browser fell back to plain contenteditable.
    return (src.innerText || src.textContent || '').replace(/ /g, ' ');
  }

  window.resetSnippet = function (id) {
    var s = story(id);
    var box = document.querySelector('.tryout[data-story="' + id + '"]');
    if (!s || !s.snippet || !box) return;
    sourceOf(box).textContent = s.snippet.sql;
    box.querySelector('.resetbtn').hidden = true;
  };

  window.runSnippet = function (id) {
    var s = story(id);
    var box = document.querySelector('.tryout[data-story="' + id + '"]');
    if (!s || !s.snippet || !box) return Promise.resolve();
    var btn = box.querySelector('.runbtn');
    var out = box.querySelector('.runout');
    var noteEl = box.querySelector('.scribble');
    var warnEl = box.querySelector('.runwarn');
    var src = sourceOf(box);
    var resetBtn = box.querySelector('.resetbtn');
    var label = btn.textContent;
    var editable = src.hasAttribute('contenteditable');
    var sql = editable ? currentSql(src) : s.snippet.sql;
    var edited = isEdited(sql, s.snippet.sql);
    var ok = false;
    btn.disabled = true;
    btn.textContent = 'loading duckdb…';
    out.hidden = false;
    out.textContent = '';
    noteEl.hidden = true;
    if (warnEl) warnEl.hidden = true;
    function failed(why) {
      // The captured output belongs to the original SQL; for an edit, show the error instead.
      if (edited) {
        out.textContent = why;
      } else {
        fallback(s, out, noteEl, why);
        if (warnEl) warnEl.hidden = false;
      }
    }
    function run(db) {
      btn.textContent = 'running…';
      function onConn(conn) {
        var close = function () { return conn.close().catch(function () {}); };
        var pre = settingSql(s.snippet.setting);
        var setup = pre ? conn.query(pre) : Promise.resolve();
        return setup.then(function () { return conn.query(pure.joinSetup(s.snippet.setup, sql)); }).then(
          function (t) {
            try {
              out.textContent = format(t);
              ok = true;
            } catch (e) {
              failed('could not format the result');
            }
            return close();
          },
          function (e) {
            failed('duckdb-wasm ' + VERSION + ' could not run this: ' + (e && e.message ? e.message : String(e)));
            return close();
          });
      }
      function onConnectFail() {
        failed('could not start a duckdb-wasm session');
      }
      return db.connect().then(onConn, onConnectFail).then(function () { return db.terminate().catch(function () {}); });
    }
    return boot().then(run, function () {
      failed('could not load duckdb-wasm');
    }).then(restore, restore);
    function restore() {
      btn.disabled = false;
      btn.textContent = label;
      // Editing opens only once duckdb-wasm has really run it; the offline fallback stays read-only.
      if (ok && !src.hasAttribute('contenteditable')) {
        makeEditable(src);
        src.addEventListener('input', function () {
          resetBtn.hidden = !isEdited(currentSql(src), s.snippet.sql);
        });
      }
      if (src.hasAttribute('contenteditable')) btn.textContent = 'run again';
    }
  };
})();
