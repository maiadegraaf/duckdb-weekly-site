/* DOM-free helpers for app.js and tryit.js, kept apart so node can test them. */
(function (root) {
  'use strict';

  // Duck size on the pond: the story's `size` field scales the depth-based body size.
  var SIZE_SCALE = { big: 1.25, mid: 1, small: 0.8 };

  function sizeScale(size) { return SIZE_SCALE[size] || 1; }

  // Greedy pages of at most `budget` cost; a lone oversized item still gets its own page.
  function paginate(items, cost, budget) {
    var pages = [], page = [], used = 0;
    items.forEach(function (it) {
      var c = cost(it);
      if (page.length && used + c > budget) { pages.push(page); page = []; used = 0; }
      page.push(it);
      used += c;
    });
    if (page.length) pages.push(page);
    return pages;
  }

  // Band rank first (sky, bank, float), then bigger ducks before smaller ones, then story order.
  function placementOrder(items) {
    return items.map(function (it, i) { return { it: it, i: i }; })
      .sort(function (a, b) {
        return (a.it.rank - b.it.rank) || (sizeScale(b.it.size) - sizeScale(a.it.size)) || (a.i - b.i);
      })
      .map(function (e) { return e.it; });
  }

  // Arrow Type enum ids that need more than String().
  var ARROW = { Decimal: 7, Date: 8, Timestamp: 10 };

  // Arrow hands DECIMAL over as little-endian 32-bit words of a two's-complement integer.
  function formatDecimal(words, scale) {
    var n = BigInt(0), bits = 32 * words.length;
    for (var i = words.length - 1; i >= 0; i--) n = (n << BigInt(32)) | BigInt(words[i]);
    if (n >= (BigInt(1) << BigInt(bits - 1))) n -= BigInt(1) << BigInt(bits);
    var neg = n < BigInt(0);
    var digits = (neg ? -n : n).toString();
    if (scale > 0) {
      digits = digits.padStart(scale + 1, '0');
      digits = digits.slice(0, digits.length - scale) + '.' + digits.slice(digits.length - scale);
    }
    return (neg ? '-' : '') + digits;
  }

  function formatValue(v, type) {
    if (v === null || v === undefined) return 'NULL';
    var id = type && type.typeId;
    if (id === ARROW.Date || id === ARROW.Timestamp) {
      var d = new Date(Number(v));
      if (isNaN(d.getTime())) return String(v);
      var iso = d.toISOString();
      return id === ARROW.Date ? iso.slice(0, 10) : iso.replace('T', ' ').replace(/(\.000)?Z$/, '');
    }
    if (id === ARROW.Decimal && v.length) return formatDecimal(v, type.scale || 0);
    return String(v);
  }

  var api = {
    sizeScale: sizeScale, paginate: paginate, placementOrder: placementOrder,
    formatDecimal: formatDecimal, formatValue: formatValue
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FieldNotesPure = api;
})(this);
