/* DOM-free helpers for app.js and tryit.js, kept apart so node can test them. */
(function (root) {
  'use strict';

  // Owns species, Latin, plate and pond poses per role (the generator's `latin` is ignored). Pond poses are free; species is not.
  var CAST = {
    sql: { species: 'Mallard', latin: 'Anas platyrhynchos',
      art: { plates: ['plate-sql-v2.jpg'], svg: 'duck-sql.svg', poses: ['mallard-swim', 'mallard-dabble', 'mallard-preen'] } },
    perf: { species: 'Common Merganser', latin: 'Mergus merganser',
      art: { plates: ['plate-perf.jpg'], svg: 'duck-perf.svg', poses: ['merganser-m-swim', 'merganser-f-swim'] } },
    ext: { species: 'Smew', latin: 'Mergellus albellus',
      art: { plates: ['plate-ext.jpg'], svg: 'duck-ext.svg', poses: ['smew-swim'] } },
    // Starts on the swimming goldeneye; the bufflehead cut-out is never cast, its plate and Latin are goldeneye.
    internals: { species: 'Common Goldeneye', latin: 'Bucephala clangula', firstPose: true,
      art: { plates: ['plate-internals.jpg'], svg: 'duck-internals.svg', poses: ['goldeneye-swim', 'goldeneye-stand'] } },
    blog: { species: 'Green-winged Teal', latin: 'Anas carolinensis',
      art: { plates: ['plate-blog.jpg'], svg: 'duck-blog.svg', poses: ['teal-swim', 'teal-stand'] } },
    breaking: { species: 'Canada Goose', latin: 'Branta canadensis',
      art: { plates: ['plate-breaking.jpg'], svg: 'goose-breaking.svg', poses: ['goose-swim', 'goose-graze'] } }
  };

  // Each plate's trim box as fractions [left, top, right, bottom] of the source image, removing its printed plate number and legend.
  var PLATE_CROPS = {
    'plate-sql-v2.jpg': { box: [0.02, 0.02, 0.972, 0.942], size: [1600, 1066] },
    'plate-perf.jpg': { box: [0.03, 0.02, 0.975, 0.938], size: [1200, 790] },
    'plate-ext.jpg': { box: [0.045, 0.042, 0.975, 0.94], size: [1200, 1463] },
    'plate-internals.jpg': { box: [0.055, 0.09, 0.945, 0.905], size: [1200, 752] },
    'plate-blog.jpg': { box: [0.04, 0.01, 0.955, 0.892], size: [1200, 774] },
    'plate-breaking.jpg': { box: [0.065, 0.035, 0.985, 0.975], size: [1051, 1600] }
  };

  // CSS numbers for a trimmed plate: the window's aspect ratio and the full image's size and offset inside it, in percent.
  function cropGeometry(crop) {
    var b = crop.box, w = b[2] - b[0], h = b[3] - b[1];
    return {
      ratio: (w * crop.size[0]) / (h * crop.size[1]),
      width: 100 / w, left: -(b[0] / w) * 100, top: -(b[1] / h) * 100
    };
  }

  function roleOf(story) {
    if (story.breaking) return 'breaking';
    return story.category !== 'breaking' && CAST[story.category] ? story.category : 'blog';
  }

  var RING = ['sql', 'perf', 'ext', 'internals', 'blog', 'breaking'];

  // A repeated role takes the next species in the ring not yet on the plate, so no two spreads show one plate; once all are used, poses rotate.
  function assignCast(stories) {
    var roles = stories.map(roleOf), taken = {}, seen = {};
    var art = roles.map(function (role) {
      if (taken[role]) return null;
      taken[role] = true;
      return role;
    });
    art = art.map(function (a, i) {
      if (a) return a;
      var role = roles[i], from = RING.indexOf(role);
      for (var k = 1; k <= RING.length && from >= 0; k++) {
        var cand = RING[(from + k) % RING.length];
        if (cand === 'breaking' && role !== 'breaking') continue;
        if (!taken[cand]) { taken[cand] = true; return cand; }
      }
      return role;
    });
    return stories.map(function (s, i) {
      var role = art[i], c = CAST[role], n = seen[role] == null ? 0 : seen[role] + 1;
      seen[role] = n;
      var plate = c.art.plates[n % c.art.plates.length];
      return { id: s.id, key: i + 1, role: role, species: c.species, latin: c.latin, nth: n, size: s.size, plate: plate, crop: PLATE_CROPS[plate], svg: c.art.svg };
    });
  }

  // The setup may lack its closing ';'; the step must still start a new statement.
  function joinSetup(setup, sql) {
    if (!setup) return sql;
    var s = setup.replace(/\s+$/, '');
    return (/;$/.test(s) ? s : s + ';') + '\n' + sql;
  }

  // Matches a glossary term in prose regardless of case and simple plurals ("lateral subquery" finds "Lateral subqueries").
  function findTerm(text, term) {
    var words = String(term).toLowerCase().split(/\s+/).filter(Boolean).map(function (w) {
      var base = w.replace(/(ies|es|s|y)$/, '');
      return escRe(base.length >= 3 ? base : w) + '\\w*';
    });
    if (!words.length) return null;
    var m = new RegExp('\\b' + words.join('\\W+'), 'i').exec(text);
    return m ? { start: m.index, end: m.index + m[0].length } : null;
  }

  // Runs of ALL-CAPS tokens (SQL keywords) come back flagged so italic passages can set them upright.
  function splitCaps(text) {
    var out = [], re = /\b[A-Z][A-Z0-9_]+\b/g, pos = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > pos) out.push({ t: text.slice(pos, m.index), caps: false });
      out.push({ t: m[0], caps: true });
      pos = m.index + m[0].length;
    }
    if (pos < text.length) out.push({ t: text.slice(pos), caps: false });
    return out;
  }

  var ROMAN = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  function roman(n) {
    var out = '';
    ROMAN.forEach(function (r) { while (n >= r[0]) { out += r[1]; n -= r[0]; } });
    return out;
  }
  // "2026-W49" gives 49.
  function issueNumber(week) {
    var m = /W(\d+)\s*$/.exec(week || '');
    return m ? parseInt(m[1], 10) : null;
  }

  // `keep` blocks stay with the next one; a lone block that overflows still gets its own page.
  function paginateMeasured(blocks, overflows) {
    var pages = [], start = 0, i = 0, n = blocks.length;
    while (i < n) {
      if (i > start && overflows(blocks.slice(start, i + 1), pages.length)) {
        var end = i;
        while (end - 1 > start && blocks[end - 1].keep) end--;
        if (end === start + 1 && blocks[start].keep) end = i;
        pages.push(blocks.slice(start, end));
        start = end;
        i = end;
      }
      i++;
    }
    if (start < n) pages.push(blocks.slice(start));
    return pages;
  }

  // Small deterministic generator (mulberry32) seeded from any string, so the same week always draws the same pond.
  function seededRng(seed) {
    var str = String(seed);
    var h = 1779033703 ^ str.length;
    for (var i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    var a = h >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- the living pond: kit tables and the seeded composer ---------- */

  // Slots authored once per painted stage set, in stage fractions: perch = feet on bank, zone = [x0,x1,y0,y1] for floats, root = reed base.
  var POND = {
    aspect: 2.4,
    stages: {
      a: { bank: 'left', horizon: 0.378, focal: [0.618, 0.62], glow: [0.16, 0.12], glint: [0.6, 0.55, 0.7], patch: [0.52, 0.54, 0.68, 0.72], mist: [0.36, 0.62],
        perches: [[0.365, 0.622], [0.423, 0.731], [0.13, 0.664], [0.905, 0.875], [0.814, 0.469]],
        zones: { far: [0.43, 0.63, 0.42, 0.47], mid: [0.44, 0.92, 0.56, 0.68], near: [0.56, 0.72, 0.76, 0.93] },
        roots: [[0.3, 0.76], [0.54, 0.845], [0.75, 0.955], [0.02, 0.99]] },
      b: { bank: 'right', horizon: 0.385, focal: [0.382, 0.64], glow: [0.16, 0.12], glint: [0.42, 0.55, 0.72], patch: [0.34, 0.54, 0.52, 0.73], mist: [0.37, 0.64],
        perches: [[0.84, 0.656], [0.768, 0.57], [0.93, 0.875], [0.111, 0.875], [0.195, 0.438]],
        zones: { far: [0.38, 0.62, 0.42, 0.46], mid: [0.12, 0.62, 0.55, 0.68], near: [0.26, 0.58, 0.79, 0.93] },
        roots: [[0.24, 0.955], [0.66, 0.97], [0.985, 0.99], [0.47, 0.86]] }
    },
    // ar = sprite width / height; wl = waterline as a fraction of a floating sprite's height; face = the way the art looks.
    ducks: {
      'goldeneye-swim': { pose: 'float', face: 'right', ar: 2.6794, wl: 0.88 },
      'goldeneye-stand': { pose: 'bank', face: 'right', ar: 1.0728 },
      'mallard-dabble': { pose: 'float', face: 'left', ar: 2.3629, wl: 0.88 },
      'mallard-swim': { pose: 'float', face: 'right', ar: 2.3529, wl: 0.88 },
      'mallard-preen': { pose: 'bank', face: 'left', ar: 1.4 },
      'merganser-m-swim': { pose: 'float', face: 'right', ar: 2.179, wl: 0.88 },
      'merganser-f-swim': { pose: 'float', face: 'right', ar: 1.9858, wl: 0.88 },
      'smew-swim': { pose: 'float', face: 'left', ar: 2.0, wl: 0.88 },
      'teal-swim': { pose: 'float', face: 'left', ar: 2.4779, wl: 0.88 },
      'teal-stand': { pose: 'bank', face: 'right', ar: 1.25 },
      'goose-graze': { pose: 'bank', face: 'left', ar: 2.2764 },
      'goose-swim': { pose: 'float', face: 'right', ar: 2.3045, wl: 0.88 }
    },
    reeds: { 'reeds-a': { ar: 0.4389, root: 0.431 }, 'reeds-c': { ar: 0.5011, root: 0.455 } },
    glints: [7, 11, 13, 17, 19, 23, 29]
  };

  // Length relative to a mallard, from the field guides' sizes; composed with the depth scale below.
  var SPECIES_SCALE = { mallard: 1, goose: 1.6, merganser: 1.1, goldeneye: 0.8, smew: 0.7, teal: 0.62 };
  function speciesScale(sprite) { return SPECIES_SCALE[String(sprite).split('-')[0]] || 1; }
  // Scale follows the baseline: width grows with distance below the horizon, capped so near birds never crowd the frame.
  function pondWidthAt(st, y) {
    var t = Math.max(0, (y - st.horizon) / (1 - st.horizon));
    return Math.min(0.15, 0.036 + 0.2 * Math.pow(t, 1.1));
  }
  // Separation is baked per depth tier, by on-stage width: far birds get the heavier contour and stronger lift.
  function pondTier(w) { return w < 0.07 ? 'far' : w < 0.115 ? 'mid' : 'near'; }
  function inZone(z, x, y, w) { return x - w / 2 >= z[0] && x + w / 2 <= z[1] && y >= z[2] && y <= z[3]; }

  // A sprite's box in stage fractions; the waterline sits wl of the way down the sprite.
  function birdBox(b) {
    var top = b.y - b.h * b.wl;
    return [b.x - b.w / 2, top, b.x + b.w / 2, top + b.h];
  }
  // The share of a's box that b covers; a NEARER bird (larger y) paints on top.
  function occludedBy(a, b) {
    var A = birdBox(a), B = birdBox(b);
    var ox = Math.min(A[2], B[2]) - Math.max(A[0], B[0]);
    var oy = Math.min(A[3], B[3]) - Math.max(A[1], B[1]);
    return ox > 0 && oy > 0 ? (ox * oy) / ((A[2] - A[0]) * (A[3] - A[1])) : 0;
  }
  function worstOccluder(a, birds) {
    var worst = { b: null, f: 0 };
    birds.forEach(function (b) {
      if (b === a || b.y <= a.y) return;
      var f = occludedBy(a, b);
      if (f > worst.f) worst = { b: b, f: f };
    });
    return worst;
  }
  function pondOcclusion(a, birds) { return worstOccluder(a, birds).f; }

  var OCCLUDED_MAX = 0.25;
  // clampX(bird, want, dir, occluder) settles where a slide may land; painterly z-order never changes.
  function pondNudge(birds, clampX) {
    birds.forEach(function (a) {
      if (a.pose && a.pose !== 'float') return;
      for (var pass = 0; pass < 3; pass++) {
        var worst = worstOccluder(a, birds);
        if (worst.f <= OCCLUDED_MAX) break;
        var A = birdBox(a), B = birdBox(worst.b);
        var oy = Math.min(A[3], B[3]) - Math.max(A[1], B[1]);
        // The largest overlap that both meets the 25% cap and leaves half the smaller bird's width in the clear.
        var ox = Math.min(OCCLUDED_MAX * (A[2] - A[0]) * (A[3] - A[1]) / oy, Math.min(a.w, worst.b.w) / 2);
        var dir = a.x >= worst.b.x ? 1 : -1;
        var want = worst.b.x + dir * ((a.w + worst.b.w) / 2 - ox);
        var x = clampX ? clampX(a, want, dir, worst.b) : Math.min(Math.max(want, a.w / 2), 1 - a.w / 2);
        if (x === a.x) break;
        a.x = x;
      }
    });
    return birds;
  }

  // The week's pond from the cast; float poses only in water zones, standing ones only on perches, the rest spill to the key.
  function pondCompose(cast, week) {
    var rng = seededRng(week);
    var between = function (a, b) { return a + (b - a) * rng(); };
    var shuffle = function (arr) { return arr.map(function (v) { return [rng(), v]; }).sort(function (p, q) { return p[0] - q[0]; }).map(function (p) { return p[1]; }); };
    var n = issueNumber(week);
    var stageId = n == null ? (rng() < 0.5 ? 'a' : 'b') : (n % 2 ? 'a' : 'b');
    var st = POND.stages[stageId];
    var zoneNames = Object.keys(st.zones);
    var inAnyZone = function (x, y, w) { return zoneNames.some(function (k) { return inZone(st.zones[k], x, y, w); }); };
    var start = {};
    Object.keys(CAST).forEach(function (role) { start[role] = CAST[role].firstPose ? 0 : Math.floor(rng() * CAST[role].art.poses.length); });
    var picks = cast.map(function (c) {
      var poses = CAST[c.role].art.poses;
      return { c: c, sprite: poses[(start[c.role] + c.nth) % poses.length] };
    });
    var floatPoses = {};
    var floatOf = function (role) {
      return floatPoses[role] || (floatPoses[role] = CAST[role].art.poses.filter(function (id) { return POND.ducks[id].pose === 'float'; }));
    };
    var birds = [], spilled = [], perches = shuffle(st.perches.slice());

    function place(p, x, y, slot) {
      var d = POND.ducks[p.sprite];
      // Upright poses are scaled by area, or they tower over the floats at the same depth.
      var base = pondWidthAt(st, y) * Math.min(1, Math.sqrt(d.ar / 2.1));
      var onPerch = slot === 'perch' || slot === 'focal perch';
      if ((d.pose === 'float') === onPerch) return null;
      // Real length ratios: a big bird scales up until its zone no longer holds it, then settles for the largest size that fits.
      var scale = speciesScale(p.sprite), w = base * scale, px = x;
      for (; ; scale = Math.max(1, scale - 0.1), w = base * scale) {
        px = Math.min(Math.max(x, w / 2 + 0.012), 1 - w / 2 - 0.012);
        if (d.pose !== 'float' || inAnyZone(px, y, w) || scale <= 1) break;
      }
      x = px;
      if (d.pose === 'float' && !inAnyZone(x, y, w)) return null;
      var b = { id: p.c.id, key: p.c.key, sprite: p.sprite, pose: d.pose, slot: slot, x: x, y: y, w: w,
        h: w / d.ar * POND.aspect, wl: d.pose === 'float' ? d.wl : 1, tier: pondTier(w) };
      birds.push(b);
      return b;
    }
    function clashes(x, y, w, except, except2) {
      return birds.some(function (o) {
        return o !== except && o !== except2 && Math.abs(o.y - y) < 0.09 && Math.abs(o.x - x) < Math.max(0.08, (o.w + w) / 2 + 0.025);
      });
    }
    // The width the sprite will really be drawn at, so the clash test sees a goose as the goose it is.
    function spriteWidth(sprite, y) {
      return pondWidthAt(st, y) * Math.min(1, Math.sqrt(POND.ducks[sprite].ar / 2.1)) * speciesScale(sprite);
    }
    function sample(name, partner, sprite) {
      var z = st.zones[name];
      for (var k = 0; k < 60; k++) {
        var x, y;
        if (partner) {
          y = partner.y + between(-0.012, 0.018);
          x = partner.x + (rng() < 0.5 ? -1 : 1) * (partner.w + pondWidthAt(st, y)) / 2 * between(0.95, 1.2);
        } else { y = between(z[2], z[3]); x = between(z[0], z[1]); }
        var w = pondWidthAt(st, y);
        if ((partner ? inAnyZone(x, y, w) : inZone(z, x, y, w)) && !clashes(x, y, spriteWidth(sprite, y), partner)) return [x, y];
      }
      return null;
    }

    // The lead (first `big` story, else the first) takes the golden-section focal slot opposite the dominant bank.
    var lead = picks.filter(function (p) { return p.c.size === 'big'; })[0] || picks[0];
    var lb = null;
    if (lead) {
      if (POND.ducks[lead.sprite].pose !== 'float' && floatOf(lead.c.role).length) lead.sprite = floatOf(lead.c.role)[0];
      if (POND.ducks[lead.sprite].pose === 'float') {
        lb = place(lead, st.focal[0] + between(-0.012, 0.012), st.focal[1] + between(-0.01, 0.01), 'focal');
      } else {
        perches.sort(function (a, b) { return Math.hypot(a[0] - st.focal[0], a[1] - st.focal[1]) - Math.hypot(b[0] - st.focal[0], b[1] - st.focal[1]); });
        var fp = perches.shift();
        lb = place(lead, fp[0], fp[1], 'focal perch');
        perches = shuffle(perches);
      }
      if (!lb) spilled.push(lead.c.id);
    }
    var paired = false;
    picks.forEach(function (p) {
      if (p === lead) return;
      if (POND.ducks[p.sprite].pose === 'bank') {
        var pr = perches.shift();
        if (pr && place(p, pr[0], pr[1], 'perch')) return;
        if (!floatOf(p.c.role).length) { spilled.push(p.c.id); return; }
        p.sprite = floatOf(p.c.role)[0];
      }
      var floats = birds.filter(function (b) { return b.pose === 'float'; });
      if (!paired && floats.length && rng() < 0.85) {
        var pos = sample('mid', floats[Math.floor(rng() * floats.length)], p.sprite);
        if (pos && place(p, pos[0], pos[1], 'pair')) { paired = true; return; }
      }
      var order = rng() < 0.5 ? ['mid', 'far', 'near'] : ['far', 'near', 'mid'];
      if (p.c.role === 'breaking') order = ['near', 'mid', 'far'];
      for (var k = 0; k < order.length; k++) {
        var pos2 = sample(order[k], null, p.sprite);
        if (pos2 && place(p, pos2[0], pos2[1], order[k])) return;
      }
      spilled.push(p.c.id);
    });

    // The nudge keeps the zone and clash rules the planner already promised; the occluder itself is exempt, since the slide is what resolves that pair.
    pondNudge(birds, function (b, want, dir, occluder) {
      var lo = b.w / 2 + 0.012, hi = 1 - b.w / 2 - 0.012;
      var ok = function (x) { return inAnyZone(x, b.y, b.w) && !clashes(x, b.y, b.w, b, occluder); };
      var start = Math.min(Math.max(want, lo), hi), x, k;
      // Outward first: past `want` every step only clears more.
      for (x = start, k = 0; k < 160; k++, x += dir * 0.0025) {
        if (x < lo || x > hi) break;
        if (ok(x)) return x;
      }
      // No room outward: the nearest allowed spot short of `want` still beats staying buried.
      for (x = start, k = 0; k < 160; k++, x -= dir * 0.0025) {
        if (x < lo || x > hi || Math.abs(x - occluder.x) <= Math.abs(b.x - occluder.x)) break;
        if (ok(x)) return x;
      }
      return b.x;
    });

    // Facing: edges face inward, the lead faces the centre, and no more than 60% face one way.
    birds.forEach(function (b) {
      b.locked = b.x < 0.15 || b.x > 0.85 || b === lb;
      b.face = b.x < 0.15 ? 'right' : b.x > 0.85 ? 'left' : b === lb ? (b.x > 0.5 ? 'left' : 'right') : (rng() < 0.5 ? 'left' : 'right');
    });
    for (var g = 0; g < 20; g++) {
      var left = birds.filter(function (b) { return b.face === 'left'; }).length;
      var major = left / birds.length > 0.6 ? 'left' : (birds.length - left) / birds.length > 0.6 ? 'right' : null;
      var flip = major && birds.filter(function (b) { return b.face === major && !b.locked; })[0];
      if (!flip) break;
      flip.face = major === 'left' ? 'right' : 'left';
    }
    birds.forEach(function (b) { b.mirror = b.face !== POND.ducks[b.sprite].face; delete b.locked; });

    // One slow one-way drift: a mid or far float other than the lead, along its facing, stopping short of zone edges and birds.
    var drift = null;
    shuffle(birds.filter(function (b) { return b.pose === 'float' && b !== lb && b.slot !== 'near'; })).some(function (b) {
      var z = zoneNames.map(function (k) { return st.zones[k]; }).filter(function (zz) { return inZone(zz, b.x, b.y, b.w); })[0];
      if (!z) return false;
      var dir = b.face === 'right' ? 1 : -1;
      var dist = Math.min(0.085, (dir > 0 ? z[1] - (b.x + b.w / 2) : (b.x - b.w / 2) - z[0]) - 0.01);
      birds.forEach(function (o) {
        if (o === b || Math.abs(o.y - b.y) >= 0.09) return;
        var gap = dir > 0 ? (o.x - o.w / 2) - (b.x + b.w / 2) : (b.x - b.w / 2) - (o.x + o.w / 2);
        if (gap > 0) dist = Math.min(dist, gap - 0.03);
      });
      if (dist < 0.025) return false;
      drift = { id: b.id, dist: dist * dir, delay: between(4, 12) };
      return true;
    });

    // Reeds: at most two clumps, at most one per side, never on a root crowded by a bird; the gust travels left to right.
    var reeds = [], sides = {};
    shuffle(st.roots.slice()).forEach(function (rt) {
      var side = rt[0] < 0.5 ? 'L' : 'R';
      if (sides[side] || reeds.length >= 2) return;
      if (birds.some(function (b) { return Math.abs(b.x - rt[0]) < b.w / 2 + 0.03 && b.y < rt[1] && b.y > rt[1] - 0.25; })) return;
      sides[side] = 1;
      reeds.push({ id: rng() < 0.5 ? 'reeds-a' : 'reeds-c', x: rt[0], y: rt[1] + 0.02, h: between(0.26, 0.38),
        mirror: rng() < 0.5, amp: between(1.2, 1.7), phase: rt[0] * 2.6 + rng() * 0.4 });
    });
    var glints = POND.glints.map(function (p, i) {
      var y = st.glint[1] + (st.glint[2] - st.glint[1]) * (i + rng() * 0.6) / POND.glints.length;
      var w = 0.022 + 0.05 * rng() * (1 - (y - st.glint[1]) / (st.glint[2] - st.glint[1]) * 0.5);
      return { x: st.glint[0] - w / 2 + between(-0.015, 0.015), y: y, w: w, period: p, delay: rng() * p, dx: between(-6, 6) };
    });
    return { stage: stageId, st: st, birds: birds.sort(function (a, b) { return a.y - b.y; }), spilled: spilled, drift: drift, reeds: reeds, glints: glints };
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

  /* ---------- Track B: output tables, typed figures ---------- */

  // The same two patterns check_schema rejects: "W49" and "week 49".
  var WEEK_NUMBER = /\bW\d{1,2}\b|\bweek \d{1,2}\b/i;
  function hasWeekNumber(text) { return WEEK_NUMBER.test(String(text)); }

  function isRule(line) { return /^[-+\s]+$/.test(line) && /-/.test(line); }

  // Parses captured output (the wrapper's "a | b" table or a duckbox frame) into {head, types, rows}; null when it is not a table.
  function parseOutput(text) {
    var lines = String(text || '').split('\n').map(function (l) { return l.replace(/\s+$/, ''); }).filter(function (l) { return l.trim() !== ''; });
    if (!lines.length) return null;
    if (/^[┌╭]/.test(lines[0])) {
      var body = [], sep = -1;
      lines.forEach(function (l) {
        if (/^[├╞]/.test(l)) { sep = body.length; return; }
        if (/^[└╰┌╭]/.test(l)) return;
        body.push(l.replace(/^│|│$/g, '').split('│').map(function (c) { return c.trim(); }));
      });
      if (sep < 1) return null;
      return { head: body[0], types: sep > 1 ? body[1] : null, rows: body.slice(sep) };
    }
    if (lines.length >= 2 && isRule(lines[1])) {
      var cells = function (l) { return l.split(' | ').map(function (c) { return c.trim(); }); };
      var head = cells(lines[0]);
      var rows = lines.slice(2).map(cells);
      if (rows.some(function (r) { return r.length !== head.length; })) return null;
      return { head: head, types: null, rows: rows };
    }
    return null;
  }

  // Every cell of the parsed rows, for matching a predict answer token against whole cells.
  function outputCells(text) {
    var t = parseOutput(text);
    return t ? [].concat.apply([], t.rows) : [];
  }

  function isNumeric(cell) { return /^-?[\d.,]+(e[+-]?\d+)?$/i.test(cell); }

  function escRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  // A token counts as a word when no word character, or digit-joining "." or ",", touches it.
  function hasWord(text, token) {
    return new RegExp('(^|[^\\w.,])' + escRe(token) + '(?![\\w]|[.,]\\d)').test(text);
  }

  // Engraved strata: five textures inked to one tone, so no stratum stands out before it is solved.
  var PATTERNS = [
    { id: 'hh', w: 6, h: 4, strokes: [[6, 0.4]], dots: [] },
    { id: 'dots', w: 4, h: 4, strokes: [], dots: [0.65] },
    { id: 'h45', w: 5, h: 5, strokes: [[5, 0.5]], dots: [] },
    { id: 'hx', w: 6, h: 6, strokes: [[6, 0.3], [6, 0.3]], dots: [] },
    { id: 'hv', w: 4, h: 6, strokes: [[6, 0.4]], dots: [] }
  ];
  function patternTone(p) {
    var ink = 0;
    p.strokes.forEach(function (s) { ink += s[0] * s[1]; });
    p.dots.forEach(function (r) { ink += Math.PI * r * r; });
    return ink / (p.w * p.h);
  }

  var FIG = { stratumH: 26, flowPad: 6, flowFoot: 26, caption: 20, labelPx: 12, notePx: 12 };
  // Rough advance widths (em per character) used only to place brackets and wrap labels; the browser sets the real text.
  var CHAR = { sc: 0.74, serif: 0.46, mono: 0.6 };
  function textW(s, kind, px) { return String(s).length * CHAR[kind] * px; }

  function wrapWords(text, maxChars) {
    var lines = [], cur = '';
    String(text).split(/\s+/).forEach(function (w) {
      if (cur && (cur + ' ' + w).length > maxChars) { lines.push(cur); cur = w; }
      else cur = cur ? cur + ' ' + w : w;
    });
    if (cur) lines.push(cur);
    return lines;
  }

  // Models are flat primitive lists: `answer` items appear once solved, `unsolvedOnly` ones (the ask) vanish, `hit` groups are clickable.
  function flowModel(f, W) {
    var stages = f.stages || [], n = stages.length, narrow = W < 340;
    var x0 = narrow ? 26 : 40, sw = narrow ? 52 : 92, top = FIG.flowPad;
    var H = n * FIG.stratumH + FIG.flowPad + FIG.flowFoot;
    var textX = x0 + sw + (narrow ? 14 : 22), items = [];
    var changed = typeof f.changed === 'number' ? f.changed : -1;
    if (!narrow) {
      items.push({ k: 'text', cls: 'sub', x: 0, y: top + 12, t: 'SQL' });
      items.push({ k: 'text', cls: 'sub', x: 0, y: top + n * FIG.stratumH - 4, t: 'rows' });
    }
    stages.forEach(function (st, i) {
      var y = top + i * FIG.stratumH, mid = y + FIG.stratumH / 2;
      items.push({ k: 'rect', x: x0, y: y, w: sw, h: FIG.stratumH, fill: 'url(#fn-' + PATTERNS[i % PATTERNS.length].id + ')', hit: i });
      if (i === changed) {
        items.push({ k: 'rect', x: x0, y: y, w: sw, h: FIG.stratumH, fill: 'url(#fn-hred)', hit: i, answer: true });
        items.push({ k: 'text', cls: 'key', x: textX - 14, y: mid + 4, t: 'a.', hit: i, answer: true });
      }
      items.push({ k: 'path', d: 'M' + (x0 + sw) + ' ' + mid + ' H' + (x0 + sw + (narrow ? 8 : 14)), sw: 0.6, hit: i });
      if (narrow) {
        items.push({ k: 'text', cls: 'lab', x: textX, y: mid - 1, t: st.label, hit: i });
        items.push({ k: 'text', cls: 'subt', x: textX, y: mid + 10, t: st.note, hit: i });
      } else {
        items.push({ k: 'text', cls: 'lab', x: textX, y: mid + 4, t: st.label, tspan: { cls: 'subt', dx: 10, t: st.note }, hit: i });
      }
    });
    items.push({ k: 'rect', x: x0, y: top, w: sw, h: n * FIG.stratumH, fill: 'none', sw: 1.1 });
    var waves = [];
    for (var i = 1; i < n; i++) {
      var y = top + i * FIG.stratumH;
      waves.push('M' + x0 + ' ' + y + ' Q' + (x0 + sw * 0.25) + ' ' + (y - 3) + ' ' + (x0 + sw * 0.5) + ' ' + y + ' T' + (x0 + sw) + ' ' + y);
    }
    if (waves.length) items.push({ k: 'path', d: waves.join(' '), sw: 0.8 });
    var base = top + n * FIG.stratumH + 18;
    var chars = Math.max(12, Math.floor((W - x0 - 24) / (FIG.notePx * CHAR.serif))), extra = 0;
    if (f.ask) extra = Math.max(extra, wrappedRows(items, f.ask + ' Click a stratum.', chars, x0, base, 'ask', null, true));
    items.push({ k: 'text', cls: 'pencil missline', x: x0, y: base, t: '' });
    if (changed >= 0 && f.changed_note) extra = Math.max(extra, wrappedRows(items, f.changed_note, chars, x0, base, 'note', 'a.', false));
    return { w: W, h: H + extra * LINE_PX, items: items, answerHit: changed };
  }

  var LINE_PX = 14;
  // Wraps a line of figure text into rows under a base line (the first row carries an optional red key) and returns the extra rows it needs.
  function wrappedRows(items, text, chars, x, base, cls, key, unsolvedOnly) {
    var rows = wrapWords(text, chars);
    rows.forEach(function (row, j) {
      var it = { k: 'text', cls: cls, x: j ? x + 14 : x, y: base + j * LINE_PX, t: key && !j ? '' : row };
      if (unsolvedOnly) it.unsolvedOnly = true; else it.answer = true;
      if (key && !j) { it.key = key; it.tspan = { cls: 'plain', dx: 4, t: row }; }
      items.push(it);
    });
    return rows.length - 1;
  }

  function measuresModel(f) {
    return {
      cols: [(f.before && f.before.label) || '', (f.after && f.after.label) || ''],
      rows: f.measures.map(function (m) { return { what: m.what, before: String(m.before), after: String(m.after), unit: m.unit }; })
    };
  }

  // Splits code into lines of {t, ins} tokens; `ins` marks tokens that occur only in `after`.
  function codeDiff(before, after) {
    var re = /[A-Za-z_][A-Za-z0-9_]*|\d+(?:\.\d+)?|\s+|./g;
    var seen = {};
    (String(before).match(re) || []).forEach(function (t) { seen[t] = (seen[t] || 0) + 1; });
    return String(after).split('\n').map(function (line) {
      return (line.match(re) || []).map(function (t) {
        if (/^\s+$/.test(t)) return { t: t, ins: false };
        if (seen[t] > 0) { seen[t]--; return { t: t, ins: false }; }
        return { t: t, ins: /\w/.test(t) };
      });
    });
  }

  // Tree as a bracketed key: leaves take rows, a parent sits at the middle of its children, depth sets the column.
  function treeModel(f, W) {
    var nodes = f.nodes || [], by = {}, kids = {}, root = null;
    nodes.forEach(function (n) { by[n.id] = n; kids[n.id] = []; });
    nodes.forEach(function (n) { if (n.parent && kids[n.parent]) kids[n.parent].push(n.id); else if (!n.parent) root = n.id; });
    var ROW = 30, TOP = 16, row = 0, items = [], pos = {}, maxX = 0;
    function wOf(n) { return Math.max(textW(n.label, 'sc', FIG.labelPx), n.detail ? textW(n.detail, 'mono', 11) : 0); }
    function place(id, x) {
      var n = by[id], w = wOf(n), c = kids[id], mine = { x: x, w: w };
      pos[id] = mine;
      maxX = Math.max(maxX, x + w);
      if (!c.length) { mine.y = TOP + row * ROW; row++; return; }
      mine.bx = x + w + 12;
      c.forEach(function (k) { place(k, mine.bx + 14); });
      mine.y = (pos[c[0]].y + pos[c[c.length - 1]].y) / 2;
    }
    if (root == null) return { w: W, h: 0, items: [], answerHit: -1, maxX: 0 };
    place(root, 6);
    var marks = [], ids = nodes.map(function (n) { return n.id; });
    nodes.forEach(function (n, hit) {
      var p = pos[n.id];
      if (!p) return;
      items.push({ k: 'text', cls: 'lab', x: p.x, y: p.y, t: n.label, hit: hit });
      if (n.detail) items.push({ k: 'text', cls: 'mono', x: p.x, y: p.y + 15, t: n.detail, hit: hit });
      if (kids[n.id].length) {
        var c = kids[n.id], ys = c.map(function (k) { return pos[k].y; });
        var d = 'M' + (p.x + p.w + 3) + ' ' + (p.y - 4) + ' H' + p.bx;
        if (c.length > 1) d += ' M' + p.bx + ' ' + (Math.min.apply(null, ys) - 4) + ' V' + (Math.max.apply(null, ys) - 4);
        c.forEach(function (k) { d += ' M' + p.bx + ' ' + (pos[k].y - 4) + ' H' + (pos[k].x - 4); });
        items.push({ k: 'path', d: d, sw: 1 });
      }
      if (n.mark) {
        var letter = String.fromCharCode(97 + marks.length) + '.', lw = textW(n.label, 'sc', FIG.labelPx);
        marks.push({ letter: letter, note: n.note });
        items.push({ k: 'text', cls: 'key', x: p.x + lw + 4, y: p.y, t: letter, answer: true, hit: hit });
        if (n.mark === 'gone') items.push({ k: 'path', d: 'M' + p.x + ' ' + (p.y - 4) + ' H' + (p.x + lw), sw: 1, answer: true, red: true });
        else items.push({ k: 'path', d: 'M' + p.x + ' ' + (p.y + 2) + ' H' + (p.x + lw), sw: 1.4, answer: true, red: true, dash: n.mark === 'new' ? '2 2' : null });
      }
    });
    if (f.link && pos[f.link.from] && pos[f.link.to]) {
      var a = pos[f.link.from], b = pos[f.link.to];
      var ax = a.x + a.w + 6, bx = b.x + b.w + 6, out = Math.max(ax, bx) + 52;
      items.push({ k: 'path', d: 'M' + ax + ' ' + (a.y - 4) + ' C' + out + ' ' + (a.y - 4) + ' ' + out + ' ' + (b.y - 4) + ' ' + (bx + 2) + ' ' + (b.y - 4), sw: 0.8, dash: '3 3' });
      items.push({ k: 'path', d: 'M' + (bx + 8) + ' ' + (b.y - 8) + ' L' + (bx + 1) + ' ' + (b.y - 4) + ' L' + (bx + 8) + ' ' + b.y, sw: 0.8 });
      items.push({ k: 'text', cls: 'sub', x: out - 8, y: (a.y + b.y) / 2 - 2, t: f.link.label });
      maxX = Math.max(maxX, out + textW(f.link.label, 'serif', FIG.notePx));
    }
    var base = TOP + row * ROW + 4;
    var noteRows = marks.filter(function (m) { return m.note; });
    if (f.ask && marks.length) items.push({ k: 'text', cls: 'ask', x: W / 2, y: base, t: f.ask + ' Click a node.', unsolvedOnly: true, anchor: 'middle' });
    items.push({ k: 'text', cls: 'pencil missline', x: W / 2, y: base, t: '', anchor: 'middle' });
    noteRows.forEach(function (m, i) {
      items.push({ k: 'text', cls: 'note', x: 6, y: base + i * 16, t: '', answer: true, key: m.letter, tspan: { cls: 'plain', dx: 4, t: m.note } });
    });
    var foot = (f.ask || noteRows.length) ? Math.max(1, noteRows.length) * 16 + 4 : 0;
    var first = nodes.filter(function (n) { return n.mark; })[0];
    return { w: W, h: base + foot, maxX: maxX, items: items, answerHit: first ? ids.indexOf(first.id) : -1 };
  }

  // A phenology strip: events along a rule, "now" raised in red, every label hung from one baseline.
  function timelineModel(f, W) {
    var ev = f.events || [], n = ev.length, pad = 40, step = n > 1 ? (W - 2 * pad) / (n - 1) : 0, STRIP = 30, items = [];
    var maxChars = Math.max(10, Math.floor(Math.min(step - 14, 120) / (FIG.notePx * CHAR.serif)));
    var nowIdx = -1, lines = 1;
    ev.forEach(function (e, i) { if (e.state === 'now') nowIdx = i; lines = Math.max(lines, wrapWords(e.label, maxChars).length); });
    function xAt(i) { return n > 1 ? pad + i * step : W / 2; }
    var endX = nowIdx >= 0 ? xAt(nowIdx) : xAt(n - 1);
    items.push({ k: 'path', d: 'M' + xAt(0) + ' ' + STRIP + ' H' + endX, sw: 1.3 });
    items.push({ k: 'path', d: 'M' + xAt(0) + ' ' + (STRIP + 3.5) + ' H' + endX, sw: 0.45 });
    if (nowIdx >= 0 && nowIdx < n - 1) items.push({ k: 'path', d: 'M' + endX + ' ' + STRIP + ' H' + xAt(n - 1), sw: 1.1, dash: '1.5 4' });
    ev.forEach(function (e, i) {
      var x = xAt(i), anchor = i === 0 ? 'start' : (i === n - 1 ? 'end' : 'middle');
      var lx = anchor === 'start' ? x - 6 : anchor === 'end' ? x + 6 : x;
      if (e.state === 'now') {
        items.push({ k: 'path', d: 'M' + x + ' ' + (STRIP - 14) + ' V' + (STRIP + 8), sw: 1.6, red: true });
        items.push({ k: 'text', cls: 'lab nowlab', x: x, y: 9, t: 'now', anchor: 'middle', red: true });
      } else {
        items.push({ k: 'path', d: 'M' + x + ' ' + (STRIP - 6) + ' V' + (STRIP + 6), sw: 1 });
      }
      items.push({ k: 'text', cls: 'when', x: e.state === 'now' ? x + 7 : lx, y: STRIP - 8, t: e.when, anchor: e.state === 'now' ? 'start' : anchor });
      wrapWords(e.label, maxChars).forEach(function (ln, j) {
        items.push({ k: 'text', cls: 'note', x: lx, y: STRIP + 21 + j * 13, t: ln, anchor: anchor });
      });
    });
    var y = STRIP + 21 + (lines - 1) * 13 + 8;
    if (f.note) {
      items.push({ k: 'path', d: 'M' + (W * 0.2) + ' ' + y + ' H' + (W * 0.8), sw: 0.4 });
      items.push({ k: 'text', cls: 'mono', x: W / 2, y: y + 13, t: f.note, anchor: 'middle' });
      y += 17;
      if (f.note_gloss) { items.push({ k: 'text', cls: 'sub', x: W / 2, y: y + 11, t: f.note_gloss, anchor: 'middle' }); y += 13; }
    }
    return { w: W, h: y + 6, items: items, answerHit: -1 };
  }

  function figureModel(f, W) {
    if (f.type === 'flow') return flowModel(f, W);
    if (f.type === 'tree') return treeModel(f, W);
    if (f.type === 'timeline') return timelineModel(f, W);
    return null;
  }

  /* ---------- the record page ---------- */

  var MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  function dayParts(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    return m ? { y: +m[1], mo: +m[2], d: +m[3] } : null;
  }
  // "nov 24, 2026", from an ISO date or datetime; null when it is not one.
  function fmtDay(iso) {
    var p = dayParts(iso);
    return p ? MONTHS[p.mo - 1] + ' ' + p.d + ', ' + p.y : null;
  }
  // One date, or "nov 2 – dec 9, 2026" for two, the way the issue range is written.
  function fmtSpan(a, b) {
    var p = dayParts(a), q = dayParts(b);
    if (!p || !q) return fmtDay(a) || fmtDay(b);
    if (a.slice(0, 10) === b.slice(0, 10)) return fmtDay(a);
    if (p.y !== q.y) return fmtDay(a) + ' – ' + fmtDay(b);
    if (p.mo !== q.mo) return MONTHS[p.mo - 1] + ' ' + p.d + ' – ' + MONTHS[q.mo - 1] + ' ' + q.d + ', ' + q.y;
    return MONTHS[p.mo - 1] + ' ' + p.d + ' – ' + q.d + ', ' + q.y;
  }
  // Up to three names are listed; more become "A, B & N more".
  function authorsText(list) {
    list = (list || []).filter(Boolean);
    if (list.length <= 1) return list.join('');
    if (list.length <= 3) return list.slice(0, -1).join(', ') + ' & ' + list[list.length - 1];
    return list.slice(0, 2).join(', ') + ' & ' + (list.length - 2) + ' more';
  }
  function groupNumber(n) { return String(n).replace(/\B(?=(\d{3})+$)/g, ','); }

  // What the record page shows, from the story alone; a field the sources did not give is simply absent.
  function recordModel(s) {
    var recs = {};
    ((s.record && s.record.prs) || []).forEach(function (r) { recs[r.number] = r; });
    var names = {};
    (s.items || []).forEach(function (it) { names[it.pr] = it.name; });
    var prs = (s.links || []).map(function (l) {
      var m = /(\d+)$/.exec(l.label || '') || /\/pull\/(\d+)/.exec(l.url || ''), n = m ? +m[1] : null, r = recs[n] || {};
      return { number: n, label: l.label, url: l.url, name: names[n] || '', author: r.author || '', opened: r.opened || '', merged: r.merged || '',
        additions: typeof r.additions === 'number' ? r.additions : null, deletions: typeof r.deletions === 'number' ? r.deletions : null };
    });
    var opened = prs.map(function (p) { return p.opened; }).filter(Boolean).sort();
    var merged = prs.map(function (p) { return p.merged; }).filter(Boolean).sort();
    var counted = prs.length > 0 && prs.every(function (p) { return p.additions !== null && p.deletions !== null; });
    var repo = /github\.com\/([^/]+\/[^/]+)/.exec((s.links[0] || {}).url || '');
    return {
      prs: prs, authors: s.authors || [], repo: repo ? repo[1] : '', kind: s.category + (s.breaking ? ', breaking' : ''),
      opened: opened[0] || '', merged: merged[merged.length - 1] || '',
      span: fmtSpan(opened[0], merged[merged.length - 1]) || '',
      added: counted ? prs.reduce(function (t, p) { return t + p.additions; }, 0) : null,
      removed: counted ? prs.reduce(function (t, p) { return t + p.deletions; }, 0) : null
    };
  }

  // Keeps a continued record honest: the last page holds at least `min` rows and the total, never the total alone.
  function mendRecord(chunks, min) {
    function rows(list) { return list.filter(function (b) { return b.row; }); }
    var last = chunks[chunks.length - 1];
    while (chunks.length > 1 && rows(last).length < min) {
      var prev = chunks[chunks.length - 2], at = -1, cap = -1;
      prev.forEach(function (b, i) { if (b.row) at = i; if (b.cap) cap = i; });
      if (at < 0) break;
      if (rows(prev).length > 1) {
        last.unshift(prev.splice(at, 1)[0]);
        continue;
      }
      // One row left behind would be a table of one: the whole table, caption included, moves to the continuation.
      last.unshift.apply(last, prev.splice(cap >= 0 ? cap : at));
      break;
    }
    return chunks;
  }

  // With a predict every figure waits for the card; with an ask it waits for the answer; otherwise it is drawn solved.
  function figureStart(story, f) {
    if (story.snippet && story.snippet.predict) return 'unsolved';
    return f.ask ? 'unsolved' : 'solved';
  }

  var api = {
    hasWeekNumber: hasWeekNumber, parseOutput: parseOutput, outputCells: outputCells, isNumeric: isNumeric, hasWord: hasWord,
    PATTERNS: PATTERNS, patternTone: patternTone, FIG: FIG, textW: textW, wrapWords: wrapWords,
    flowModel: flowModel, treeModel: treeModel, timelineModel: timelineModel, figureModel: figureModel,
    fmtDay: fmtDay, fmtSpan: fmtSpan, authorsText: authorsText, groupNumber: groupNumber, recordModel: recordModel, mendRecord: mendRecord,
    measuresModel: measuresModel, codeDiff: codeDiff, figureStart: figureStart,
    POND: POND, pondCompose: pondCompose, pondTier: pondTier, speciesScale: speciesScale,
    occludedBy: occludedBy, pondOcclusion: pondOcclusion, pondNudge: pondNudge, OCCLUDED_MAX: OCCLUDED_MAX,
    CAST: CAST, PLATE_CROPS: PLATE_CROPS, cropGeometry: cropGeometry, roleOf: roleOf, assignCast: assignCast, joinSetup: joinSetup, findTerm: findTerm, splitCaps: splitCaps, roman: roman, issueNumber: issueNumber,
    paginateMeasured: paginateMeasured, seededRng: seededRng,
    formatDecimal: formatDecimal, formatValue: formatValue
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FieldNotesPure = api;
})(this);
