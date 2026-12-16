(function () {
  var VERSION = '1.32.0';
  var MAX_ROWS = 20;
  var CDN = 'https://cdn.jsdelivr.net/npm/@duckdb/duckdb-wasm@' + VERSION + '/+esm';
  var dbPromise = null;
  var pure = window.FieldNotesPure;

  function story(id) {
    // ISSUE is a top-level const, so it is not reachable as window.ISSUE.
    var list = (typeof ISSUE !== 'undefined' && ISSUE.stories) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function boot() {
    if (dbPromise) return dbPromise;
    dbPromise = import(CDN).then(function (duckdb) {
      return duckdb.selectBundle(duckdb.getJsDelivrBundles()).then(function (bundle) {
        // Workers can't load cross-origin URLs directly; wrap in a same-origin blob.
        var url = URL.createObjectURL(new Blob(
          ['importScripts("' + bundle.mainWorker + '");'], { type: 'text/javascript' }));
        var worker = new Worker(url);
        var db = new duckdb.AsyncDuckDB(new duckdb.ConsoleLogger(duckdb.LogLevel.WARNING), worker);
        return db.instantiate(bundle.mainModule, bundle.pthreadWorker).then(function () { return db; });
      });
    });
    dbPromise.catch(function () { dbPromise = null; });
    return dbPromise;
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

  window.runSnippet = function (id) {
    var s = story(id);
    var box = document.querySelector('.tryout[data-story="' + id + '"]');
    if (!s || !s.snippet || !box) return Promise.resolve();
    var btn = box.querySelector('.runbtn');
    var out = box.querySelector('.runout');
    var noteEl = box.querySelector('.scribble');
    var label = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'loading duckdb…';
    out.hidden = false;
    out.textContent = '';
    noteEl.hidden = true;
    function run(db) {
      btn.textContent = 'running…';
      function onConn(conn) {
        var close = function () { return conn.close().catch(function () {}); };
        return conn.query(s.snippet.sql).then(
          function (t) {
            try {
              out.textContent = format(t);
            } catch (e) {
              fallback(s, out, noteEl, 'could not format the result');
            }
            return close();
          },
          function (e) {
            fallback(s, out, noteEl, 'duckdb-wasm ' + VERSION + ' could not run this: ' + (e && e.message ? e.message : String(e)));
            return close();
          });
      }
      function onConnectFail() {
        fallback(s, out, noteEl, 'could not start a duckdb-wasm session');
      }
      return db.connect().then(onConn, onConnectFail);
    }
    return boot().then(run, function () {
      fallback(s, out, noteEl, 'could not load duckdb-wasm');
    }).then(restore, restore);
    function restore() {
      btn.disabled = false;
      btn.textContent = label;
    }
  };
})();
