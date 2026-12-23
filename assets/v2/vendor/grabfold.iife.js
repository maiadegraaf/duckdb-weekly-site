var grabfold = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // package/dist/index.js
  var index_exports = {};
  __export(index_exports, {
    ARRIVAL_SHARE: () => ARRIVAL_SHARE,
    FLICK_SPEED: () => FLICK_SPEED,
    FoldingSheet: () => FoldingSheet,
    Grabfold: () => Grabfold,
    arrivalTime: () => arrivalTime,
    blockCount: () => blockCount,
    clipHalfPlane: () => clipHalfPlane,
    closedShift: () => closedShift,
    easeOut: () => easeOut,
    firstPosition: () => firstPosition,
    foldDepth: () => foldDepth,
    foldGeometry: () => foldGeometry,
    gutterGradient: () => gutterGradient,
    lastPosition: () => lastPosition,
    peekProgress: () => peekProgress,
    reflect: () => reflect,
    releaseSpeed: () => releaseSpeed,
    releaseTarget: () => releaseTarget,
    settleDuration: () => settleDuration,
    stackWidths: () => stackWidths
  });

  // package/dist/model.js
  var cover = (side, face) => ({
    kind: "cover",
    side,
    face
  });
  function firstPosition(layout, shape) {
    if (shape.covers === "hard")
      return -2;
    return layout === "single" && shape.covers === "inside" ? -2 : -1;
  }
  function lastPosition(layout, shape) {
    const last = shape.covers === "hard" ? shape.sheets : shape.covers === "inside" ? shape.sheets - 1 : layout === "spread" && shape.lastBack ? shape.sheets - 1 : shape.sheets - 2;
    return Math.max(firstPosition(layout, shape), last);
  }
  function clampPosition(position, layout, shape) {
    if (!Number.isFinite(position))
      return firstPosition(layout, shape);
    return Math.min(lastPosition(layout, shape), Math.max(firstPosition(layout, shape), Math.trunc(position)));
  }
  function rightRef(leaf, shape) {
    if (leaf >= 0 && leaf < shape.sheets)
      return { kind: "front", sheet: leaf };
    if (leaf === -1) {
      if (shape.covers === "hard")
        return cover("front", "outside");
      if (shape.covers === "inside")
        return cover("front", "inside");
    }
    if (leaf === shape.sheets && shape.covers !== "none")
      return cover("back", "inside");
    return null;
  }
  function leftRef(leaf, shape) {
    if (leaf >= 0 && leaf < shape.sheets)
      return { kind: "back", sheet: leaf };
    if (leaf === -1 && shape.covers !== "none")
      return cover("front", "inside");
    if (leaf === shape.sheets && shape.covers === "hard")
      return cover("back", "outside");
    return null;
  }
  function leafReverse(leaf, lifted, shape) {
    const insideOnly = (leaf === -1 || leaf === shape.sheets) && shape.covers !== "hard";
    if (insideOnly)
      return null;
    return lifted === "front" ? leftRef(leaf, shape) : rightRef(leaf, shape);
  }
  function isHardLeaf(leaf, shape) {
    if (leaf === -1 || leaf === shape.sheets)
      return shape.covers === "hard";
    return leaf >= 0 && leaf < shape.sheets && (shape.hard?.(leaf) ?? false);
  }
  function view(position, layout, shape) {
    if (layout === "spread") {
      return { left: leftRef(position, shape), right: rightRef(position + 1, shape) };
    }
    if (shape.covers === "hard" && position === shape.sheets) {
      return { left: null, right: leftRef(position, shape) };
    }
    return { left: null, right: rightRef(position + 1, shape) };
  }
  function canTurn(position, direction, layout, shape) {
    return direction === "next" ? position < lastPosition(layout, shape) : position > firstPosition(layout, shape);
  }
  function planFlight(from, to, layout, shape) {
    const target = clampPosition(to, layout, shape);
    if (target === from)
      return null;
    const direction = target > from ? "next" : "prev";
    const jump = Math.abs(target - from) > 1;
    const leaf = direction === "next" ? from + 1 : from;
    const hard = !jump && isHardLeaf(leaf, shape);
    const base = { direction, from, to: target, jump, hard };
    const under = view(direction === "next" ? target : from, layout, shape);
    const after = view(target, layout, shape);
    if (layout === "spread") {
      if (direction === "next") {
        return {
          ...base,
          cell: "right",
          spine: "left",
          arriving: false,
          under: { left: leftRef(from, shape), right: under.right },
          resting: rightRef(from + 1, shape),
          turned: leftRef(target, shape)
        };
      }
      return {
        ...base,
        cell: "left",
        spine: "right",
        arriving: false,
        under: { left: after.left, right: rightRef(from + 1, shape) },
        resting: leftRef(from, shape),
        turned: rightRef(target + 1, shape)
      };
    }
    if (direction === "next") {
      const lifting = view(from, layout, shape).right;
      return {
        ...base,
        cell: "right",
        spine: "left",
        arriving: false,
        under: { left: null, right: after.right },
        resting: lifting,
        turned: hard ? null : leafReverse(leaf, "front", shape)
      };
    }
    const arriving = after.right;
    return {
      ...base,
      cell: "right",
      spine: "left",
      arriving: true,
      under: { left: null, right: view(from, layout, shape).right },
      resting: arriving,
      turned: hard ? null : leafReverse(target + 1, "front", shape)
    };
  }
  function route(from, to, layout, shape) {
    const target = clampPosition(to, layout, shape);
    const stops = [];
    if (target === from)
      return stops;
    let at = from;
    if (target > from) {
      for (let leaf = from + 1; leaf <= target; leaf += 1) {
        if (!isHardLeaf(leaf, shape))
          continue;
        if (leaf - 1 > at)
          stops.push(leaf - 1);
        stops.push(leaf);
        at = leaf;
      }
      if (target > at)
        stops.push(target);
    } else {
      for (let leaf = from; leaf > target; leaf -= 1) {
        if (!isHardLeaf(leaf, shape))
          continue;
        if (leaf < at)
          stops.push(leaf);
        stops.push(leaf - 1);
        at = leaf - 1;
      }
      if (target < at)
        stops.push(target);
    }
    return stops;
  }
  function dragDirection(dx, dy, threshold) {
    if (Math.abs(dx) < threshold || Math.abs(dx) <= Math.abs(dy))
      return null;
    return dx < 0 ? "next" : "prev";
  }
  function dragAllowed(direction, side, layout) {
    if (layout === "single")
      return true;
    return direction === "next" === (side === "right");
  }
  function dragProgress(dx, bookWidth, layout) {
    const travel = layout === "spread" ? bookWidth : bookWidth * 0.9;
    if (travel <= 0)
      return 0;
    return Math.min(1, Math.max(0, Math.abs(dx) / travel));
  }
  function easeOut(t) {
    return 1 - (1 - t) ** 3;
  }
  var ARRIVAL_SHARE = 1 - Math.cbrt(1 - 0.95);
  function arrivalTime(durationMs) {
    return ARRIVAL_SHARE * durationMs;
  }

  // package/dist/physics.js
  var FLICK_WINDOW = 90;
  var FLICK_SPEED = 4e-4;
  var FLICK_MIN_PROGRESS = 0.02;
  function releaseSpeed(samples, window2 = FLICK_WINDOW) {
    if (samples.length < 2)
      return 0;
    const last = samples[samples.length - 1];
    let first = last;
    for (let index = samples.length - 2; index >= 0; index -= 1) {
      const sample = samples[index];
      if (last.time - sample.time > window2)
        break;
      first = sample;
    }
    const elapsed = last.time - first.time;
    return elapsed > 0 ? (last.progress - first.progress) / elapsed : 0;
  }
  function releaseTarget(progress, speed, commitAt) {
    if (Math.abs(speed) >= FLICK_SPEED) {
      if (speed > 0 && progress >= FLICK_MIN_PROGRESS)
        return 1;
      if (speed < 0)
        return 0;
    }
    return progress > commitAt ? 1 : 0;
  }
  function settleDuration(remaining, fullTurn, speed = 0, floor = 120) {
    const stock = fullTurn * Math.abs(remaining);
    if (Math.abs(speed) < FLICK_SPEED || remaining === 0)
      return stock;
    const matched = 3 * Math.abs(remaining) / Math.abs(speed);
    return Math.max(Math.min(floor, stock), Math.min(stock, matched));
  }
  var PEEK_MAX = 0.06;
  function peekProgress(distance, zone, max = PEEK_MAX) {
    if (zone <= 0 || distance < 0 || distance > zone)
      return 0;
    const closeness = 1 - distance / zone;
    return max * closeness * closeness * (3 - 2 * closeness);
  }
  function stackWidths(turned, remaining, total, max) {
    if (total <= 0 || max <= 0)
      return { left: 0, right: 0 };
    const full = max * Math.min(1, Math.sqrt(total / 100));
    const side = (count) => count <= 0 ? 0 : Math.max(1, Math.round(full * count / total));
    return { left: side(turned), right: side(remaining) };
  }
  function closedShift(closed, pageWidth) {
    if (closed === "front")
      return -pageWidth / 2;
    if (closed === "back")
      return pageWidth / 2;
    return 0;
  }
  function blockCount(depth, available) {
    if (available <= 0)
      return 0;
    if (available <= 2)
      return available;
    const share = Math.min(1, Math.max(0, depth));
    return Math.max(2, Math.min(available, Math.round(2 + (available - 2) * share * share)));
  }

  // package/dist/space.js
  function computeSize(input) {
    const pages = input.layout === "spread" ? 2 : 1;
    const reserve = input.reserveBefore + input.reserveAfter;
    const top = input.binding === "top";
    const ratio = top ? 1 / input.pageRatio : input.pageRatio;
    const room = Math.max(0, input.width);
    const down = Number.isFinite(input.height) ? Math.max(0, input.height) : Infinity;
    const cellWidth = Math.max(0, top ? Math.min(room * ratio, (down - reserve) / pages) : Math.min((room - reserve) / pages, down * ratio));
    const cellHeight = ratio > 0 ? cellWidth / ratio : 0;
    const bookWidth = pages * cellWidth + reserve;
    const bookHeight = cellHeight;
    const displayWidth = top ? bookHeight : bookWidth;
    const displayHeight = top ? bookWidth : bookHeight;
    return {
      cellWidth,
      cellHeight,
      bookWidth,
      bookHeight,
      displayWidth,
      displayHeight,
      offset: Math.max(0, (room - displayWidth) / 2)
    };
  }
  function bookTransform(binding) {
    if (binding === "right")
      return { transform: "scaleX(-1)", origin: "50% 50%" };
    if (binding === "top")
      return { transform: "matrix(0, 1, 1, 0, 0, 0)", origin: "0 0" };
    return { transform: "none", origin: "50% 50%" };
  }
  function contentTransform(binding, cellWidth, cellHeight) {
    if (binding === "right") {
      return { transform: "scaleX(-1)", origin: "50% 50%", width: "100%", height: "100%" };
    }
    if (binding === "top") {
      return {
        transform: "matrix(0, 1, 1, 0, 0, 0)",
        origin: "0 0",
        width: `${cellHeight}px`,
        height: `${cellWidth}px`
      };
    }
    return { transform: "none", origin: "50% 50%", width: "100%", height: "100%" };
  }
  function toBookPoint(x, y, binding, displayWidth) {
    if (binding === "right")
      return { x: displayWidth - x, y };
    if (binding === "top")
      return { x: y, y: x };
    return { x, y };
  }
  function keyTurn(key, binding) {
    if (key === "PageDown")
      return "next";
    if (key === "PageUp")
      return "prev";
    const forward = binding === "right" ? "ArrowLeft" : binding === "top" ? "ArrowDown" : "ArrowRight";
    const back = binding === "right" ? "ArrowRight" : binding === "top" ? "ArrowUp" : "ArrowLeft";
    if (key === forward)
      return "next";
    if (key === back)
      return "prev";
    return null;
  }

  // package/dist/geometry.js
  var SHADOW_SPAN = 0.42;
  var ROLL_SHARE = 0.75;
  var LEAST_MOVE = 0.5;
  var MAX_LEAN = 1.6;
  function clamp(value, low, high) {
    return Math.min(high, Math.max(low, value));
  }
  function clipHalfPlane(polygon2, side) {
    const kept = [];
    for (let index = 0; index < polygon2.length; index++) {
      const from = polygon2[index];
      const to = polygon2[(index + 1) % polygon2.length];
      const here = side(from);
      const there = side(to);
      if (here >= 0)
        kept.push(from);
      if (here >= 0 !== there >= 0) {
        const at = here / (here - there);
        kept.push({
          x: from.x + (to.x - from.x) * at,
          y: from.y + (to.y - from.y) * at
        });
      }
    }
    return kept;
  }
  function reflect(point, through, normal) {
    const square = normal.x * normal.x + normal.y * normal.y;
    const over = ((point.x - through.x) * normal.x + (point.y - through.y) * normal.y) / square;
    return {
      x: point.x - 2 * over * normal.x,
      y: point.y - 2 * over * normal.y
    };
  }
  function strip(through, normal, span, length) {
    const size = Math.hypot(normal.x, normal.y);
    const acrossX = -normal.x / size;
    const acrossY = -normal.y / size;
    const alongX = -acrossY;
    const alongY = acrossX;
    return {
      x: through.x - alongX * (length / 2),
      y: through.y - alongY * (length / 2),
      angle: Math.atan2(acrossY, acrossX),
      span,
      length
    };
  }
  function foldGeometry(input) {
    const { spine, width, height } = input;
    const progress = clamp(input.progress, 0, 1);
    const carried = Math.max(LEAST_MOVE, width * 2 * progress);
    const grab = { x: spine === "left" ? width : 0, y: input.grabY };
    const reached = spine === "left" ? width - carried : carried;
    const spineX = spine === "left" ? 0 : width;
    const gap = reached - spineX;
    const roomAt = (cornerY) => {
      const bound = Math.hypot(width, input.grabY - cornerY);
      return Math.sqrt(Math.max(0, bound * bound - gap * gap));
    };
    const fromTop = roomAt(0);
    const fromBottom = roomAt(height);
    const lean = MAX_LEAN * carried;
    const point = {
      x: reached,
      y: clamp(input.grabY + input.lift, Math.max(-fromTop, height - fromBottom, input.grabY - lean), Math.min(fromTop, height + fromBottom, input.grabY + lean))
    };
    const normal = { x: point.x - grab.x, y: point.y - grab.y };
    const middle = {
      x: (grab.x + point.x) / 2,
      y: (grab.y + point.y) / 2
    };
    const page = [
      { x: 0, y: 0 },
      { x: width, y: 0 },
      { x: width, y: height },
      { x: 0, y: height }
    ];
    const side = (at) => (at.x - middle.x) * normal.x + (at.y - middle.y) * normal.y;
    const leaf = clipHalfPlane(page, side);
    const uncovered = clipHalfPlane(page, (at) => -side(at));
    const mirror = (at) => ({ x: width - at.x, y: at.y });
    const carry = (at) => reflect(mirror(at), middle, normal);
    const origin = carry({ x: 0, y: 0 });
    const along = carry({ x: 1, y: 0 });
    const depth = Math.sin(Math.PI * progress);
    const span = SHADOW_SPAN * width * depth;
    const reach = 2 * Math.hypot(width, height);
    return {
      leaf,
      uncovered,
      flap: uncovered.map(mirror),
      place: {
        x: origin.x,
        y: origin.y,
        angle: Math.atan2(along.y - origin.y, along.x - origin.x)
      },
      // On the folded face the crease sits at the mirrored midpoint, and the
      // mirroring turns the normal's x about with it.
      roll: strip(mirror(middle), { x: -normal.x, y: normal.y }, span * ROLL_SHARE, reach),
      cast: strip(middle, normal, span, reach),
      crease: {
        through: middle,
        normal: {
          x: normal.x / Math.hypot(normal.x, normal.y),
          y: normal.y / Math.hypot(normal.x, normal.y)
        }
      }
    };
  }
  function foldDepth(progress) {
    return Math.sin(Math.PI * clamp(progress, 0, 1));
  }

  // package/dist/sheet.js
  function polygon(points) {
    if (points.length < 3)
      return "polygon(0 0, 0 0, 0 0)";
    return `polygon(${points.map((point) => `${point.x.toFixed(2)}px ${point.y.toFixed(2)}px`).join(", ")})`;
  }
  function placeBand(band, strip2, gradient) {
    band.style.width = `${strip2.span.toFixed(2)}px`;
    band.style.height = `${strip2.length.toFixed(2)}px`;
    band.style.transform = `translate(${strip2.x.toFixed(2)}px, ${strip2.y.toFixed(2)}px) rotate(${strip2.angle.toFixed(4)}rad)`;
    band.style.backgroundImage = gradient;
  }
  function gutterGradient(side, strength) {
    if (strength <= 0)
      return "none";
    const towards = side === "left" ? "to right" : "to left";
    return `linear-gradient(${towards}, rgba(0,0,0,${strength}), rgba(0,0,0,${(strength * 0.34).toFixed(3)}) 8%, rgba(0,0,0,0) 24%)`;
  }
  function layer(doc, className) {
    const el = doc.createElement("div");
    el.className = className;
    el.style.position = "absolute";
    el.style.left = "0";
    el.style.top = "0";
    el.style.width = "100%";
    el.style.height = "100%";
    return el;
  }
  function overlay(doc, className) {
    const el = doc.createElement("span");
    el.className = className;
    el.style.position = "absolute";
    el.style.left = "0";
    el.style.top = "0";
    el.style.pointerEvents = "none";
    return el;
  }
  var FoldingSheet = class {
    constructor(doc, shading) {
      this.shading = shading;
      this.root = doc.createElement("div");
      this.root.className = "grabfold-sheet";
      this.root.setAttribute("aria-hidden", "true");
      Object.assign(this.root.style, {
        position: "absolute",
        top: "0",
        zIndex: "3",
        pointerEvents: "none",
        display: "none"
      });
      this.cast = layer(doc, "grabfold-cast");
      this.cast.style.pointerEvents = "none";
      this.castBand = overlay(doc, "grabfold-band");
      this.castBand.style.transformOrigin = "0 0";
      this.cast.append(this.castBand);
      this.leaf = layer(doc, "grabfold-leaf");
      this.leaf.style.background = "var(--grabfold-paper, #fbf8f1)";
      this.leaf.style.overflow = "hidden";
      this.restingSlot = layer(doc, "grabfold-slot");
      this.leafGutter = layer(doc, "grabfold-gutter");
      this.leafGutter.style.pointerEvents = "none";
      this.leaf.append(this.restingSlot, this.leafGutter);
      this.flap = layer(doc, "grabfold-flap");
      this.flap.style.transformOrigin = "0 0";
      this.flap.style.overflow = "hidden";
      this.flap.style.willChange = "transform, clip-path";
      this.turnedSlot = layer(doc, "grabfold-slot");
      this.flapGutter = layer(doc, "grabfold-gutter");
      this.flapGutter.style.pointerEvents = "none";
      this.rollBand = overlay(doc, "grabfold-band");
      this.rollBand.style.transformOrigin = "0 0";
      this.flap.append(this.turnedSlot, this.flapGutter, this.rollBand);
      this.root.append(this.cast, this.leaf, this.flap);
    }
    setShading(shading) {
      this.shading = shading;
    }
    // A folding leaf is always paper, never a cover's outside.
    setOutside() {
    }
    /** Puts the sheet over a cell: left offset and size in the book's pixels. */
    place(left, width, height) {
      this.root.style.left = `${left}px`;
      this.root.style.width = `${width}px`;
      this.root.style.height = `${height}px`;
    }
    show() {
      this.root.style.display = "block";
    }
    hide() {
      this.root.style.display = "none";
    }
    /** One frame of the fold. */
    draw(frame) {
      const fold = foldGeometry(frame);
      const depth = foldDepth(frame.progress);
      const dark = this.shading.shadow * depth;
      const { spine } = frame;
      this.cast.style.clipPath = polygon(fold.uncovered);
      const castDark = Math.min(0.55, dark * 2.4); // LOCAL PATCH: a hard crease line and a short, darker cast so the turning leaf reads as an opaque sheet
      placeBand(this.castBand, fold.cast, `linear-gradient(to right, rgba(0,0,0,${(castDark * 1.3).toFixed(3)}) 0, rgba(0,0,0,${castDark.toFixed(3)}) 1.5%, rgba(0,0,0,${(castDark * 0.35).toFixed(3)}) 14%, rgba(0,0,0,0) 45%)`);
      this.leaf.style.clipPath = polygon(fold.leaf);
      this.leafGutter.style.background = gutterGradient(spine, this.shading.gutter);
      this.flap.style.backgroundColor = `color-mix(in oklab, var(--grabfold-lift, #ffffff) ${(this.shading.lift * depth).toFixed(1)}%, var(--grabfold-paper, #fbf8f1))`;
      this.flap.style.clipPath = polygon(fold.flap);
      this.flap.style.transform = `translate(${fold.place.x.toFixed(2)}px, ${fold.place.y.toFixed(2)}px) rotate(${fold.place.angle.toFixed(4)}rad)`;
      if (this.onFlap) this.onFlap(this.flap.style.transform); // LOCAL PATCH: lets the app move riders in the same frame as the fold
      this.flapGutter.style.background = gutterGradient(spine === "left" ? "right" : "left", this.shading.gutter);
      placeBand(this.rollBand, fold.roll, `linear-gradient(to right, rgba(0,0,0,${dark.toFixed(3)}) 0%, rgba(0,0,0,${(dark * 0.62).toFixed(3)}) 7%, rgba(255,255,255,${(0.2 * depth).toFixed(3)}) 18%, rgba(0,0,0,${(dark * 0.4).toFixed(3)}) 40%, rgba(0,0,0,0) 100%)`);
    }
  };

  // package/dist/board.js
  function layer2(doc, className) {
    const el = doc.createElement("div");
    el.className = className;
    Object.assign(el.style, { position: "absolute", left: "0", top: "0", width: "100%", height: "100%" });
    return el;
  }
  var RigidSheet = class {
    constructor(doc, shading) {
      this.outside = { resting: false, turned: false };
      this.shading = shading;
      this.root = doc.createElement("div");
      this.root.className = "grabfold-sheet grabfold-board";
      this.root.setAttribute("aria-hidden", "true");
      Object.assign(this.root.style, {
        position: "absolute",
        top: "0",
        zIndex: "3",
        pointerEvents: "none",
        display: "none"
      });
      this.cast = layer2(doc, "grabfold-cast");
      this.cast.style.pointerEvents = "none";
      this.board = layer2(doc, "grabfold-board-leaf");
      this.board.style.willChange = "transform";
      const face = (turned) => {
        const el = layer2(doc, "grabfold-board-face");
        Object.assign(el.style, {
          background: turned ? "var(--grabfold-back, var(--grabfold-board, var(--grabfold-paper, #fbf8f1)))" : "var(--grabfold-board, var(--grabfold-paper, #fbf8f1))", // LOCAL PATCH: the back face may be paper
          overflow: "hidden",
          // The far face is drawn already turned round, so it reads the right
          // way once the board has swung over.
          transform: turned ? "rotateY(180deg)" : "none"
        });
        const slot = layer2(doc, "grabfold-slot");
        const gutter = layer2(doc, "grabfold-gutter");
        gutter.style.pointerEvents = "none";
        const shade = layer2(doc, "grabfold-shade");
        Object.assign(shade.style, { background: "var(--grabfold-shade, #000)", opacity: "0", pointerEvents: "none" });
        el.append(slot, gutter, shade);
        return { el, slot, gutter, shade };
      };
      const front = face(false);
      const back = face(true);
      this.restingSlot = front.slot;
      this.turnedSlot = back.slot;
      this.frontShade = front.shade;
      this.backShade = back.shade;
      this.frontGutter = front.gutter;
      this.backGutter = back.gutter;
      this.frontFace = front.el;
      this.backFace = back.el;
      this.board.append(front.el, back.el);
      this.root.append(this.cast, this.board);
    }
    setShading(shading) {
      this.shading = shading;
    }
    setOutside(resting, turned) {
      this.outside = { resting, turned };
    }
    place(left, width, height) {
      this.root.style.left = `${left}px`;
      this.root.style.width = `${width}px`;
      this.root.style.height = `${height}px`;
      this.root.style.perspective = `${Math.round(width * 12)}px`; // LOCAL PATCH: was width * 6; a cover swung open overshot the book by ~10% top and bottom
    }
    show() {
      this.root.style.display = "block";
    }
    hide() {
      this.root.style.display = "none";
    }
    draw(frame) {
      const { spine, width } = frame;
      const progress = Math.min(1, Math.max(0, frame.progress));
      const left = spine === "left";
      const angle = (left ? -180 : 180) * progress;
      this.root.style.perspectiveOrigin = left ? "0% 50%" : "100% 50%";
      this.board.style.transformOrigin = left ? "0% 50%" : "100% 50%";
      this.board.style.transform = `rotateY(${angle.toFixed(2)}deg)`;
      // LOCAL PATCH: WebKit paints the turned-away face mirrored for the first frames of a cover flip, so hide it by progress instead of relying on backface culling
      this.frontFace.style.display = progress < 0.5 ? "" : "none"; // display, not visibility: Safari ignored visibility and backface culling here
      this.backFace.style.display = progress < 0.5 ? "none" : "";
      const standing = Math.sin(Math.PI * progress);
      const dark = this.shading.shadow * standing;
      this.frontShade.style.opacity = (dark * 0.9).toFixed(3);
      this.backShade.style.opacity = (dark * 0.9).toFixed(3);
      // LOCAL PATCH: near upright the face is a squeezed sliver; fade its content so the leaf reads as a page edge instead of a flat grey card
      const paper = "var(--grabfold-back, var(--grabfold-board, var(--grabfold-paper, #fbf8f1)))", boardBg = "var(--grabfold-board, var(--grabfold-paper, #fbf8f1))";
      this.frontFace.style.background = left ? boardBg : paper; // opening: front is the cover's outside; closing: it is the paper inside
      this.backFace.style.background = left ? paper : boardBg;
      const away = Math.min(1, Math.max(0, (Math.abs(progress - 0.5) - 0.02) / 0.1));
      const content = (away * away * (3 - 2 * away)).toFixed(3);
      this.restingSlot.style.opacity = content;
      this.turnedSlot.style.opacity = content;
      this.frontGutter.style.background = this.outside.resting ? "none" : gutterGradient(spine, this.shading.gutter);
      this.backGutter.style.background = this.outside.turned ? "none" : gutterGradient(left ? "right" : "left", this.shading.gutter);
      const edge = Math.max(0, width * Math.cos(Math.PI * Math.min(progress, 0.5))); // LOCAL PATCH: the cast starts at the cover's trailing edge (it started at the spine, under the board, and never showed)
      const castDark = Math.min(0.5, dark * 2.2);
      this.cast.style.background = `linear-gradient(${left ? "to right" : "to left"}, transparent ${edge.toFixed(1)}px, rgba(0,0,0,${castDark.toFixed(3)}) ${(edge + 1).toFixed(1)}px, rgba(0,0,0,${(castDark * 0.3).toFixed(3)}) ${(edge + 18).toFixed(1)}px, rgba(0,0,0,0) ${(edge + 50).toFixed(1)}px)`;
      this.cast.style.opacity = progress < 0.5 ? "1" : "0";
      if (this.onFlap) this.onFlap(this.board.style.transform, left, progress); // LOCAL PATCH: lets the app swing riders with the board in the same frame
    }
  };

  // package/dist/book.js
  var DEFAULTS = {
    covers: "inside",
    lastBack: false,
    binding: "left",
    layout: "auto",
    spreadQuery: "(min-width: 640px)",
    pageRatio: 3 / 4,
    fit: "width",
    duration: 680,
    commitAt: 0.4,
    dragThreshold: 10,
    gestures: true,
    flick: true,
    peek: true,
    thickness: 10,
    grabBlock: true,
    center: true,
    reducedMotion: "auto",
    keyboard: true,
    label: "Book",
    shadow: 0.4,
    // Soft enough for light paper; dark paper can take more.
    gutter: 0.3,
    lift: 45
  };
  var KEEP_HIDDEN = 6;
  var BLOCK_ZONE = 18;
  var INTERACTIVE = 'a[href], button, input, select, textarea, label, summary, [contenteditable=""], [contenteditable="true"], [role="button"], [role="link"], [data-grabfold-no-peek]';
  var PEEK_ZONE = 72;
  function pageKey(page) {
    return page.kind === "cover" ? `cover:${page.side}:${page.face}` : `${page.kind}:${page.sheet}`;
  }
  function isOutside(page) {
    return page?.kind === "cover" && page.face === "outside";
  }
  var STYLE_ID = "grabfold-styles";
  function injectStyles(doc) {
    if (doc.getElementById(STYLE_ID))
      return;
    const style = doc.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
:where(.grabfold[data-dragging="true"]), :where(.grabfold[data-dragging="true"] *) { cursor: grabbing !important; }
:where(.grabfold:focus-visible) { outline: 2px solid Highlight; outline-offset: 4px; }
:where(.grabfold-block-label) { font: 600 12px/1 system-ui, sans-serif; color: #fff; background: rgba(0,0,0,.72); padding: 5px 7px; border-radius: 999px; white-space: nowrap; }
`;
    doc.head.append(style);
  }
  var Grabfold = class {
    constructor(container, options) {
      this.painted = /* @__PURE__ */ new Map();
      this.tick = 0;
      this.flight = null;
      this.drag = null;
      this.frameRequest = null;
      this.pending = false;
      this.resolveTurn = null;
      this.routing = false;
      this.dragged = false;
      this.destroyed = false;
      this.peekTarget = { progress: 0, grabY: 0 };
      this.peekRequest = null;
      this.listeners = /* @__PURE__ */ new Map();
      this.cleanups = [];
      this.container = container;
      this.doc = container.ownerDocument;
      this.win = this.doc.defaultView ?? window;
      this.options = { ...DEFAULTS, ...stripUndefined(options) };
      injectStyles(this.doc);
      this.spreadMedia = this.win.matchMedia ? this.win.matchMedia(this.options.spreadQuery) : null;
      this.calmMedia = this.win.matchMedia ? this.win.matchMedia("(prefers-reduced-motion: reduce)") : null;
      this.frame = this.doc.createElement("div");
      this.frame.className = "grabfold-frame";
      Object.assign(this.frame.style, { position: "relative", width: "100%", overflowX: "clip" });
      this.root = this.doc.createElement("div");
      this.root.className = "grabfold";
      this.root.setAttribute("role", "region");
      this.root.setAttribute("aria-roledescription", "book");
      Object.assign(this.root.style, {
        position: "absolute",
        top: "0",
        left: "0",
        userSelect: "none",
        webkitUserSelect: "none"
      });
      this.stage = this.doc.createElement("div");
      this.stage.className = "grabfold-stage";
      Object.assign(this.stage.style, { position: "absolute", left: "0", top: "0", width: "0", height: "0" });
      this.cells = this.doc.createElement("div");
      this.cells.className = "grabfold-pages";
      Object.assign(this.cells.style, { position: "absolute", top: "0", width: "0", height: "0" });
      const makeCell = (side) => {
        const cell = this.doc.createElement("div");
        cell.className = "grabfold-page";
        cell.dataset.side = side;
        Object.assign(cell.style, {
          position: "absolute",
          top: "0",
          overflow: "hidden",
          // Opaque. A transparent page is a hole in the book, and the folded
          // half has to cover the page it lands on.
          background: "var(--grabfold-paper, #fbf8f1)"
        });
        const slot = this.doc.createElement("div");
        slot.className = "grabfold-slot";
        Object.assign(slot.style, { position: "absolute", inset: "0" });
        const gutter = this.doc.createElement("div");
        gutter.className = "grabfold-gutter";
        Object.assign(gutter.style, { position: "absolute", inset: "0", pointerEvents: "none" });
        cell.append(slot, gutter);
        return { cell, slot, gutter };
      };
      const left = makeCell("left");
      const right = makeCell("right");
      this.leftCell = left.cell;
      this.rightCell = right.cell;
      this.leftGutter = left.gutter;
      this.rightGutter = right.gutter;
      this.cells.append(left.cell, right.cell);
      const makeStack = (side) => {
        const stack = this.doc.createElement("div");
        stack.className = "grabfold-stack";
        stack.dataset.side = side;
        stack.setAttribute("aria-hidden", "true");
        Object.assign(stack.style, {
          position: "absolute",
          top: "0",
          pointerEvents: "none",
          // The edges of the leaves, one hairline apart, and darker the further
          // they are from the page on show.
          backgroundColor: "var(--grabfold-edge, var(--grabfold-paper, #fbf8f1))",
          backgroundImage: `repeating-linear-gradient(to right, rgba(0,0,0,.13) 0 1px, rgba(0,0,0,0) 1px 2.5px), linear-gradient(${side === "left" ? "to left" : "to right"}, rgba(0,0,0,.04), rgba(0,0,0,.22))`
        });
        const handle = this.doc.createElement("div");
        handle.className = "grabfold-block-handle";
        handle.dataset.side = side;
        handle.setAttribute("aria-hidden", "true");
        Object.assign(handle.style, { position: "absolute", top: "0", cursor: "grab" });
        return { stack, handle };
      };
      const leftStack = makeStack("left");
      const rightStack = makeStack("right");
      this.stacks = { left: leftStack.stack, right: rightStack.stack };
      this.handles = { left: leftStack.handle, right: rightStack.handle };
      this.blockLabel = this.doc.createElement("div");
      this.blockLabel.className = "grabfold-block-label";
      this.blockLabel.setAttribute("aria-hidden", "true");
      Object.assign(this.blockLabel.style, {
        position: "absolute",
        zIndex: "5",
        pointerEvents: "none",
        display: "none"
      });
      this.soft = this.makeSoft();
      this.rigid = new RigidSheet(this.doc, this.shading());
      this.sheet = this.soft;
      this.cells.append(this.soft.root, this.rigid.root);
      this.stage.append(this.stacks.left, this.stacks.right, this.cells, this.handles.left, this.handles.right, this.blockLabel);
      this.root.append(this.stage);
      this.frame.append(this.root);
      this.container.append(this.frame);
      this.holders = {
        left: { el: left.slot, page: null },
        right: { el: right.slot, page: null },
        resting: { el: this.soft.restingSlot, page: null },
        turned: { el: this.soft.turnedSlot, page: null }
      };
      this.currentLayout = this.resolveLayout();
      this.raw = options.position ?? -2;
      this.size = this.measure();
      this.applyLayout();
      this.applyChrome();
      this.showView(view(this.position, this.currentLayout, this.shape()));
      this.updateCursors();
      this.listen();
    }
    /* ------------------------------------------------------------- reading */
    /** Where the book is open: the index of the sheet whose back is on the left. */
    get position() {
      return clampPosition(this.raw, this.currentLayout, this.shape());
    }
    get layout() {
      return this.currentLayout;
    }
    get binding() {
      return this.options.binding;
    }
    get sheets() {
      return this.options.sheets;
    }
    get isTurning() {
      return this.flight !== null && !this.flight.peek;
    }
    /** The pages on show: `left` is null on a single page. */
    get view() {
      return view(this.position, this.currentLayout, this.shape());
    }
    /** The element the book lives in: what to size, zoom or put in fullscreen. */
    get element() {
      return this.frame;
    }
    /** The book's own element, which takes the gestures and the focus. */
    get bookElement() {
      return this.root;
    }
    /** How large the book is laid out, pages and whole. */
    get dimensions() {
      return { ...this.size };
    }
    /** The first and last positions the book can be open at in its current layout. */
    get bounds() {
      return {
        first: firstPosition(this.currentLayout, this.shape()),
        last: lastPosition(this.currentLayout, this.shape())
      };
    }
    canNext() {
      return canTurn(this.position, "next", this.currentLayout, this.shape());
    }
    canPrev() {
      return canTurn(this.position, "prev", this.currentLayout, this.shape());
    }
    /** The pages a position shows in the current layout, without going there. */
    viewAt(position) {
      return view(clampPosition(position, this.currentLayout, this.shape()), this.currentLayout, this.shape());
    }
    /* -------------------------------------------------------------- events */
    /**
     * Listens for something happening to the book. Returns a function that
     * stops listening.
     *
     * ```ts
     * const off = book.on("turn", (event) => console.log(event.to));
     * ```
     */
    on(type, handler) {
      let set = this.listeners.get(type);
      if (!set) {
        set = /* @__PURE__ */ new Set();
        this.listeners.set(type, set);
      }
      set.add(handler);
      return () => this.off(type, handler);
    }
    off(type, handler) {
      this.listeners.get(type)?.delete(handler);
    }
    emit(type, event) {
      if (type === "turnstart")
        this.options.onTurnStart?.(event);
      if (type === "turn")
        this.options.onTurn?.(event);
      if (type === "layout")
        this.options.onLayoutChange?.(event);
      for (const handler of [...this.listeners.get(type) ?? []]) {
        handler(event);
      }
    }
    emitChange() {
      this.emit("change", { position: this.position, view: this.view });
    }
    /* ------------------------------------------------------------- turning */
    next() {
      return this.turnTo(this.position + 1);
    }
    prev() {
      return this.turnTo(this.position - 1);
    }
    /**
     * Turns to a position, animated. Several pages away is still one turn — or,
     * where a rigid leaf is in the way, one turn either side of it: a closed
     * book going to page 10 opens its cover, then riffles the pages.
     *
     * Resolves true once it has landed, false if there was nowhere to go or a
     * turn was already under way.
     */
    turnTo(position, source = "api") {
      if (this.flight?.peek)
        this.endPeek();
      if (this.destroyed || this.flight || this.routing || this.drag?.decided) {
        return Promise.resolve(false);
      }
      const stops = route(this.position, position, this.currentLayout, this.shape());
      if (stops.length === 0)
        return Promise.resolve(false);
      if (stops.length === 1)
        return this.turnOnce(stops[0], source);
      this.routing = true;
      return (async () => {
        try {
          for (const stop of stops) {
            if (this.destroyed || !await this.turnOnce(stop, source))
              return false;
          }
          return true;
        } finally {
          this.routing = false;
        }
      })();
    }
    turnOnce(target, source) {
      const plan = planFlight(this.position, target, this.currentLayout, this.shape());
      if (!plan)
        return Promise.resolve(false);
      this.begin(plan, source, this.size.cellHeight / 2);
      return this.settle(1);
    }
    /** Opens the book at a position at once: no animation, no turn events. */
    jumpTo(position) {
      if (this.destroyed)
        return;
      this.abandonFlight();
      this.raw = clampPosition(position, this.currentLayout, this.shape());
      this.showView(this.view);
      this.collect();
      this.updateCursors();
      this.emitChange();
    }
    /**
     * Lets go of a page being dragged, dropping it back where it was, and
     * stops a press from becoming a drag. For anything that takes the pointer
     * over — a pinch to zoom, say.
     */
    cancelDrag() {
      const drag = this.drag;
      this.drag = null;
      delete this.root.dataset.dragging;
      if (drag?.decided && this.flight && !this.flight.peek && this.frameRequest === null) {
        void this.settle(0);
      }
      this.endPeek();
    }
    /** Paints every page again, after their content changed. */
    refresh() {
      this.soft.clear?.();
      for (const [key, entry] of this.painted) {
        this.unpaint(entry);
        const page = this.pageFromKey(key);
        if (page)
          this.paint(entry, page);
      }
    }
    /** Changes options on a live book. */
    setOptions(options) {
      if (this.destroyed)
        return;
      const before = this.options;
      this.options = { ...this.options, ...stripUndefined(options) };
      this.rigid.setShading(this.shading());
      if (before.foldRenderer !== this.options.foldRenderer) {
        this.abandonFlight();
        this.soft.root.remove();
        this.soft.destroy?.();
        this.soft = this.makeSoft();
        this.soft.setBinding?.(this.options.binding);
        this.cells.prepend(this.soft.root);
        this.sheet = this.soft;
      }
      this.soft.setShading(this.shading());
      const reshaped = before.sheets !== this.options.sheets || before.covers !== this.options.covers || before.hard !== this.options.hard || before.lastBack !== this.options.lastBack || before.layout !== this.options.layout || before.binding !== this.options.binding;
      const resized = reshaped || before.pageRatio !== this.options.pageRatio || before.fit !== this.options.fit || before.thickness !== this.options.thickness || before.center !== this.options.center;
      if (before.render !== this.options.render) {
        this.abandonFlight();
        this.refresh();
      }
      if (!this.options.gestures || !this.options.peek)
        this.endPeek();
      if (resized) {
        const from = this.position;
        this.abandonFlight();
        this.currentLayout = this.resolveLayout();
        this.size = this.measure();
        this.applyLayout();
        this.showView(this.view);
        this.updateCursors();
        if (reshaped || from !== this.position)
          this.emitChange();
      }
      this.applyChrome();
    }
    destroy() {
      if (this.destroyed)
        return;
      this.abandonFlight();
      this.destroyed = true;
      for (const cleanup of this.cleanups.splice(0))
        cleanup();
      for (const entry of this.painted.values())
        this.unpaint(entry);
      this.painted.clear();
      this.soft.destroy?.();
      this.listeners.clear();
      this.frame.remove();
    }
    /* -------------------------------------------------------------- layout */
    shape() {
      return {
        sheets: Math.max(0, Math.trunc(this.options.sheets)),
        covers: this.options.covers,
        hard: this.options.hard,
        lastBack: this.options.lastBack
      };
    }
    shading() {
      return { shadow: this.options.shadow, gutter: this.options.gutter, lift: this.options.lift };
    }
    makeSoft() {
      const soft = this.options.foldRenderer?.(this.doc, this.shading()) ?? new FoldingSheet(this.doc, this.shading());
      return soft;
    }
    resolveLayout() {
      const wanted = this.options.layout;
      if (wanted !== "auto")
        return wanted;
      return this.spreadMedia && !this.spreadMedia.matches ? "single" : "spread";
    }
    reducedMotion() {
      const wanted = this.options.reducedMotion;
      if (wanted !== "auto")
        return wanted;
      return this.calmMedia?.matches ?? false;
    }
    /** How thick the stack either side can get, which is room kept for it. */
    reserve() {
      const sheets = this.shape().sheets;
      const most = stackWidths(sheets, sheets, sheets, Math.max(0, this.options.thickness));
      if (this.currentLayout !== "spread")
        return { before: 0, after: most.right };
      const blocks = this.options.gestures && this.options.grabBlock && most.right > 0;
      const room = (width) => blocks ? Math.max(width, BLOCK_ZONE) : width;
      return { before: room(most.left), after: room(most.right) };
    }
    measure() {
      const reserve = this.reserve();
      return computeSize({
        width: this.frame.clientWidth,
        height: this.options.fit === "contain" ? this.frame.clientHeight : Infinity,
        layout: this.currentLayout,
        binding: this.options.binding,
        pageRatio: this.options.pageRatio,
        reserveBefore: reserve.before,
        reserveAfter: reserve.after
      });
    }
    applyLayout() {
      const spread = this.currentLayout === "spread";
      const size = this.size;
      const reserve = this.reserve();
      const contain = this.options.fit === "contain";
      this.root.dataset.layout = this.currentLayout;
      this.root.dataset.binding = this.options.binding;
      this.frame.style.height = contain ? "100%" : `${size.displayHeight}px`;
      const top = contain ? Math.max(0, (this.frame.clientHeight - size.displayHeight) / 2) : 0;
      const shown = bookTransform(this.options.binding);
      Object.assign(this.root.style, {
        left: `${size.offset}px`,
        top: `${top}px`,
        width: `${size.bookWidth}px`,
        height: `${size.bookHeight}px`,
        transform: shown.transform,
        transformOrigin: shown.origin,
        // On a single page the sheet turning forward leaves the book over the
        // spine, where the facing page would be; there is no facing page, so it
        // is cut off at the book's edge rather than drawn over whatever is there.
        overflow: spread ? "visible" : "hidden"
      });
      this.cells.style.left = `${reserve.before}px`;
      for (const cell of [this.leftCell, this.rightCell]) {
        Object.assign(cell.style, {
          left: `${cell === this.rightCell && spread ? size.cellWidth : 0}px`,
          width: `${size.cellWidth}px`,
          height: `${size.cellHeight}px`
        });
      }
      this.decorate(this.leftCell, this.leftGutter, this.holders?.left.page ?? null, "right");
      this.soft.setBinding?.(this.options.binding);
      for (const entry of this.painted.values())
        this.placeContent(entry.el);
      const label = contentTransform(this.options.binding, 0, 0);
      this.blockLabel.style.transform = label.transform === "none" ? "" : label.transform;
      this.blockLabel.style.transformOrigin = "50% 50%";
      this.applyInput();
      this.drawStage();
    }
    /** Where each side's stack and grab zone are, and the book's slide. */
    drawStage(progress) {
      const size = this.size;
      const spread = this.currentLayout === "spread";
      const reserve = this.reserve();
      const flight = this.flight;
      const along = progress ?? (flight && !flight.peek ? flight.progress : null);
      const from = this.shiftFor(flight ? flight.plan.from : this.position);
      const to = this.shiftFor(flight ? flight.plan.to : this.position);
      const shift = along === null ? this.shiftFor(this.position) : from + (to - from) * along;
      this.stage.style.transform = shift ? `translateX(${shift.toFixed(2)}px)` : "";
      const turnedAt = (position) => Math.min(this.shape().sheets, Math.max(0, position + 1));
      const widths = (position) => {
        const sheets = this.shape().sheets;
        const turned = turnedAt(position);
        return stackWidths(turned, sheets - turned, sheets, Math.max(0, this.options.thickness));
      };
      let stack = widths(this.position);
      if (flight && along !== null) {
        const a = widths(flight.plan.from);
        const b = widths(flight.plan.to);
        // LOCAL PATCH: a pile shrinks while its leaf lifts (first half) and grows when the leaf lands (second half), so it never changes before the leaf is on it
        const ease = (t) => t * t * (3 - 2 * t);
        const lift = ease(Math.min(1, along / 0.5)), land = ease(Math.max(0, (along - 0.5) / 0.5));
        const forward = flight.plan.to > flight.plan.from;
        stack = {
          left: a.left + (b.left - a.left) * (forward ? land : lift),
          right: a.right + (b.right - a.right) * (forward ? lift : land)
        };
      }
      const left = spread ? stack.left : 0;
      const right = stack.right;
      const pagesWidth = size.cellWidth * (spread ? 2 : 1);
      const taper = (width) => Math.min(3, width * 0.3).toFixed(2);
      Object.assign(this.stacks.left.style, {
        display: left > 0 ? "" : "none",
        left: `${reserve.before - left}px`,
        width: `${left}px`,
        height: `${size.cellHeight}px`,
        clipPath: `polygon(0 ${taper(left)}px, 100% 0, 100% 100%, 0 calc(100% - ${taper(left)}px))`
      });
      Object.assign(this.stacks.right.style, {
        display: right > 0 ? "" : "none",
        left: `${reserve.before + pagesWidth}px`,
        width: `${right}px`,
        height: `${size.cellHeight}px`,
        clipPath: `polygon(0 0, 100% ${taper(right)}px, 100% calc(100% - ${taper(right)}px), 0 100%)`
      });
      this.stacks.left.toggleAttribute("data-thin", left < 3); // LOCAL PATCH: lets the app draw nothing for a pile of one or two leaves
      this.stacks.right.toggleAttribute("data-thin", right < 3);
      const blocks = this.options.gestures && this.options.grabBlock && this.options.thickness > 0;
      const zone = (width) => Math.max(BLOCK_ZONE, width);
      const showLeft = blocks && spread && left > 0 && this.canPrev();
      const showRight = blocks && spread && right > 0 && this.canNext();
      Object.assign(this.handles.left.style, {
        display: showLeft ? "" : "none",
        left: `${reserve.before - zone(left)}px`,
        width: `${zone(left)}px`,
        height: `${size.cellHeight}px`
      });
      Object.assign(this.handles.right.style, {
        display: showRight ? "" : "none",
        left: `${reserve.before + pagesWidth}px`,
        width: `${zone(right)}px`,
        height: `${size.cellHeight}px`
      });
    }
    /** How far the pages slide for the view at a position. */
    shiftFor(position) {
      if (!this.options.center || this.currentLayout !== "spread")
        return 0;
      const pages = view(clampPosition(position, this.currentLayout, this.shape()), this.currentLayout, this.shape());
      const closed = !pages.left && pages.right ? "front" : pages.left && !pages.right ? "back" : null;
      return closedShift(closed, this.size.cellWidth);
    }
    applyInput() {
      const top = this.options.binding === "top";
      this.root.style.touchAction = this.options.gestures ? top ? "pan-x" : "pan-y" : "";
    }
    applyChrome() {
      this.root.setAttribute("aria-label", this.options.label);
      if (this.options.keyboard)
        this.root.tabIndex = 0;
      else
        this.root.removeAttribute("tabindex");
      this.applyInput();
      this.decorate(this.leftCell, this.leftGutter, this.holders?.left.page ?? null, "right");
      this.decorate(this.rightCell, this.rightGutter, this.holders?.right.page ?? null, "left");
      this.updateCursors();
    }
    /**
     * An open hand where there is a page to pull, and only there: the inside
     * cover has nothing behind it, and neither has the last page.
     */
    updateCursors() {
      const spread = this.currentLayout === "spread";
      const gestures = this.options.gestures;
      this.leftCell.style.cursor = gestures && spread && this.canPrev() ? "grab" : "";
      this.rightCell.style.cursor = gestures && (this.canNext() || !spread && this.canPrev()) ? "grab" : "";
      this.drawStage();
    }
    /** Lays the book out again at the size of its container. */
    resize() {
      const size = this.measure();
      const same = Math.abs(size.cellWidth - this.size.cellWidth) < 0.5 && Math.abs(size.cellHeight - this.size.cellHeight) < 0.5 && Math.abs(size.offset - this.size.offset) < 0.5;
      if (same && this.options.fit !== "contain")
        return;
      this.size = size;
      this.applyLayout();
      const flight = this.flight;
      if (flight) {
        flight.grabY *= size.cellHeight / Math.max(1, flight.height);
        flight.width = size.cellWidth;
        flight.height = size.cellHeight;
        this.sheet.place(this.cellLeft(flight.plan.cell), flight.width, flight.height);
        this.drawFlight();
      }
      if (!same)
        this.emit("resize", { ...size });
    }
    /* --------------------------------------------------------------- pages */
    /** The page's own element, painted the first time it is needed. */
    pageElement(page) {
      const key = pageKey(page);
      let entry = this.painted.get(key);
      if (!entry) {
        const el = this.doc.createElement("div");
        el.className = "grabfold-content";
        el.dataset.page = key;
        el.style.position = "absolute";
        this.placeContent(el);
        entry = { el, cleanup: null, lastShown: 0 };
        this.painted.set(key, entry);
        this.paint(entry, page);
      }
      entry.lastShown = ++this.tick;
      return entry.el;
    }
    /** Turns a page's content back the right way round for the binding. */
    placeContent(el) {
      const shown = contentTransform(this.options.binding, this.size.cellWidth, this.size.cellHeight);
      Object.assign(el.style, {
        left: "0",
        top: "0",
        width: shown.width,
        height: shown.height,
        transform: shown.transform === "none" ? "" : shown.transform,
        transformOrigin: shown.origin
      });
    }
    paint(entry, page) {
      const cleanup = this.options.render(entry.el, page);
      entry.cleanup = typeof cleanup === "function" ? cleanup : null;
    }
    unpaint(entry) {
      const cleanup = entry.cleanup;
      entry.cleanup = null;
      if (cleanup)
        cleanup();
      else
        entry.el.replaceChildren();
    }
    pageFromKey(key) {
      const [kind, value, face] = key.split(":");
      if (kind === "cover") {
        return {
          kind: "cover",
          side: value === "back" ? "back" : "front",
          face: face === "outside" ? "outside" : "inside"
        };
      }
      if (kind === "front" || kind === "back")
        return { kind, sheet: Number(value) };
      return null;
    }
    /**
     * Puts a page in a holder, moving its element there if it is elsewhere.
     * Moving is all a turn ever does to a page: it is never painted again.
     */
    put(holder, page) {
      holder.page = page;
      if (!page) {
        holder.el.replaceChildren();
        return;
      }
      const el = this.pageElement(page);
      if (holder.el.childNodes.length === 1 && holder.el.firstChild === el)
        return;
      holder.el.replaceChildren(el);
    }
    /** Lets go of pages long out of sight, keeping the few most recent. */
    collect() {
      const shown = new Set(Object.values(this.holders).map((holder) => holder.page ? pageKey(holder.page) : null).filter((key) => key !== null));
      const hidden = [...this.painted.entries()].filter(([key]) => !shown.has(key)).sort((a, b) => b[1].lastShown - a[1].lastShown);
      for (const [key, entry] of hidden.slice(KEEP_HIDDEN)) {
        this.painted.delete(key);
        entry.el.remove();
        this.unpaint(entry);
      }
    }
    showView(pages) {
      this.put(this.holders.left, pages.left);
      this.put(this.holders.right, pages.right);
      this.decorate(this.leftCell, this.leftGutter, pages.left, "right");
      this.decorate(this.rightCell, this.rightGutter, pages.right, "left");
    }
    /**
     * A side with no page is not there at all — the left of a closed book —
     * rather than a blank page, and a cover's outside has no gutter.
     */
    decorate(cell, gutter, page, spine) {
      const single = cell === this.leftCell && this.currentLayout === "single";
      cell.style.display = page && !single ? "" : "none";
      gutter.style.background = isOutside(page) ? "none" : gutterGradient(spine, this.options.gutter);
    }
    /* -------------------------------------------------------------- flight */
    /** A cell's left edge within the pages. */
    cellLeft(cell) {
      return cell === "right" && this.currentLayout === "spread" ? this.size.cellWidth : 0;
    }
    begin(plan, source, grabY, lift = 0, peek = false) {
      const width = this.size.cellWidth;
      const height = this.size.cellHeight;
      this.sheet = plan.hard ? this.rigid : this.soft;
      this.holders.resting.el = this.sheet.restingSlot;
      this.holders.turned.el = this.sheet.turnedSlot;
      this.sheet.setOutside(isOutside(plan.resting), isOutside(plan.turned));
      this.sheet.setFaces?.(plan.resting, plan.turned, plan.spine);
      this.put(this.holders.resting, plan.resting);
      this.put(this.holders.turned, plan.turned);
      this.showView(plan.under);
      this.sheet.place(this.cellLeft(plan.cell), width, height);
      this.flight = { plan, progress: 0, lift, grabY, width, height, source, peek };
      this.drawFlight();
      this.sheet.show();
      if (!peek)
        this.drawFlight(); // LOCAL PATCH: the first draw ran before the sheet was shown, so a rider could not measure itself until the next frame
      if (!peek)
        this.root.dataset.turning = "true";
      this.sheet.restingSlot.style.pointerEvents = peek ? "auto" : "";
    }
    drawFlight() {
      const flight = this.flight;
      if (!flight)
        return;
      const { plan } = flight;
      this.sheet.draw({
        spine: plan.spine,
        width: flight.width,
        height: flight.height,
        // A sheet arriving on a single page runs the fold backwards.
        progress: plan.arriving ? 1 - flight.progress : flight.progress,
        grabY: flight.grabY,
        lift: flight.lift
      });
      if (!flight.peek)
        this.drawStage(flight.progress);
    }
    /**
     * Runs the fold from where it is now to flat on either side. `speed` is how
     * fast the hand was moving it, in progress per millisecond, towards `target`.
     */
    settle(target, speed = 0) {
      const flight = this.flight;
      if (!flight)
        return Promise.resolve(false);
      flight.peek = false;
      const from = flight.progress;
      const tilt = flight.lift;
      const duration = this.reducedMotion() ? 0 : settleDuration(target - from, this.options.duration, speed);
      const event = {
        direction: flight.plan.direction,
        from: flight.plan.from,
        to: flight.plan.to,
        duration,
        jump: flight.plan.jump,
        hard: flight.plan.hard,
        source: flight.source
      };
      if (target === 1) {
        this.options.sound?.play(event);
        this.emit("turnstart", event);
      }
      const promise = new Promise((resolve) => {
        this.resolveTurn = resolve;
      });
      let started = null; // LOCAL PATCH: the clock starts on the first painted frame, so a slow flight build does not make the first frames jump ahead
      const step = (now) => {
        if (started === null)
          started = now;
        const t = duration <= 0 ? 1 : Math.min(1, (now - started) / (duration * 0.9)); // LOCAL PATCH: a quadratic landing over 90% of the time; the cubic tail left ~120ms of sub-pixel creep that read as a dead beat
        const eased = 1 - (1 - t) * (1 - t);
        flight.progress = from + (target - from) * eased;
        flight.lift = tilt * (1 - eased);
        this.drawFlight();
        if (t < 1) {
          this.frameRequest = this.win.requestAnimationFrame(step);
          return;
        }
        this.frameRequest = null;
        this.finish(target === 1 ? flight.plan.to : null);
        if (target === 1) {
          this.emit("turn", event);
          this.emitChange();
        }
      };
      this.frameRequest = this.win.requestAnimationFrame(step);
      return promise;
    }
    /**
     * Lands the sheet, or puts it back.
     *
     * In one synchronous go, so the pages under the sheet and the sheet itself
     * change in the same frame: the flat sheet is replaced by the identical page
     * it has become, and nothing blinks.
     */
    finish(landedAt) {
      if (landedAt !== null)
        this.raw = landedAt;
      this.hideBlockLabel();
      this.sheet.restingSlot.style.pointerEvents = "";
      this.showView(this.view);
      this.sheet.hide();
      this.put(this.holders.resting, null);
      this.put(this.holders.turned, null);
      this.collect();
      this.flight = null;
      delete this.root.dataset.turning;
      this.updateCursors();
      const resolve = this.resolveTurn;
      this.resolveTurn = null;
      resolve?.(landedAt !== null);
    }
    /** Stops a turn dead, leaving the book where it was. */
    abandonFlight() {
      if (this.frameRequest !== null) {
        this.win.cancelAnimationFrame(this.frameRequest);
        this.frameRequest = null;
      }
      this.stopPeekLoop();
      this.drag = null;
      delete this.root.dataset.dragging;
      if (this.flight)
        this.finish(null);
    }
    /* ----------------------------------------------------------------- peek */
    /** Eases a peeking page towards where the mouse wants it, a frame at a time. */
    runPeek() {
      if (this.peekRequest !== null)
        return;
      const step = () => {
        this.peekRequest = null;
        const flight = this.flight;
        if (!flight?.peek)
          return;
        const target = this.peekTarget;
        flight.progress += (target.progress - flight.progress) * 0.22;
        flight.grabY += (target.grabY - flight.grabY) * 0.3;
        const reach = flight.progress / PEEK_MAX;
        flight.lift = (flight.height / 2 - flight.grabY) * 0.3 * reach;
        if (target.progress === 0 && flight.progress < 2e-3) {
          this.finish(null);
          return;
        }
        this.drawFlight();
        this.peekRequest = this.win.requestAnimationFrame(step);
      };
      this.peekRequest = this.win.requestAnimationFrame(step);
    }
    stopPeekLoop() {
      if (this.peekRequest !== null) {
        this.win.cancelAnimationFrame(this.peekRequest);
        this.peekRequest = null;
      }
    }
    /** Drops a peek at once. */
    endPeek() {
      if (!this.flight?.peek)
        return;
      this.stopPeekLoop();
      this.finish(null);
    }
    /** A mouse moving over the book with no button down. */
    hover(event) {
      const point = this.toBook(event.clientX, event.clientY);
      const onHandle = this.handleAt(event.target);
      if (onHandle) {
        this.showBlockLabel(onHandle, point.x, point.y);
        this.peekTarget.progress = 0;
        if (this.flight?.peek)
          this.runPeek();
        return;
      }
      this.hideBlockLabel();
      if (!this.options.gestures || !this.options.peek || this.reducedMotion())
        return;
      if (this.routing || this.flight && !this.flight.peek)
        return;
      if (event.target instanceof Element && event.target.closest(INTERACTIVE)) {
        if (this.flight?.peek) {
          this.peekTarget.progress = 0;
          this.runPeek();
        }
        return;
      }
      const width = this.size.cellWidth;
      const spread = this.currentLayout === "spread";
      const zone = Math.min(PEEK_ZONE, width * 0.18);
      const x = point.x;
      let direction = null;
      let distance = Infinity;
      if (spread && x >= 0 && x < width) {
        direction = "prev";
        distance = x;
      } else if (x >= (spread ? width : 0) && x <= (spread ? 2 : 1) * width) {
        direction = "next";
        distance = (spread ? 2 : 1) * width - x;
      }
      const progress = direction && point.y >= 0 && point.y <= this.size.cellHeight ? peekProgress(distance, zone) : 0;
      const allowed = direction !== null && progress > 0 && canTurn(this.position, direction, this.currentLayout, this.shape());
      const flight = this.flight;
      if (flight?.peek) {
        if (allowed && flight.plan.direction === direction) {
          this.peekTarget = { progress, grabY: point.y };
        } else {
          this.peekTarget.progress = 0;
        }
        this.runPeek();
        return;
      }
      if (!allowed || !direction)
        return;
      const plan = planFlight(this.position, this.position + (direction === "next" ? 1 : -1), this.currentLayout, this.shape());
      if (!plan || plan.arriving)
        return;
      this.begin(plan, "drag", point.y, 0, true);
      this.peekTarget = { progress, grabY: point.y };
      this.runPeek();
    }
    /* ---------------------------------------------------------------- block */
    handleAt(target) {
      if (target === this.handles.left)
        return "left";
      if (target === this.handles.right)
        return "right";
      return null;
    }
    /** How many steps a grab at a point on a stack's handle takes, and which way. */
    blockAt(side, x) {
      const spread = this.currentLayout === "spread";
      const pagesWidth = this.size.cellWidth * (spread ? 2 : 1);
      const handle = this.handles[side];
      const zone = parseFloat(handle.style.width) || BLOCK_ZONE;
      const depth = side === "right" ? (x - pagesWidth) / zone : -x / zone;
      const direction = side === "right" ? "next" : "prev";
      const far = direction === "next" ? lastPosition(this.currentLayout, this.shape()) : firstPosition(this.currentLayout, this.shape());
      const stops = route(this.position, far, this.currentLayout, this.shape());
      const available = stops.length ? Math.abs(stops[0] - this.position) : 0;
      const first = direction === "next" ? this.position + 1 : this.position;
      const count = isHardLeaf(first, this.shape()) ? Math.min(1, available) : blockCount(depth, available);
      return { count, direction };
    }
    showBlockLabel(side, x, y, block = this.blockAt(side, x)) {
      if (block.count <= 0) {
        this.hideBlockLabel();
        return;
      }
      const pages = block.count * (this.currentLayout === "spread" ? 2 : 1);
      this.blockLabel.textContent = `${block.direction === "next" ? "+" : "\u2212"}${pages}`;
      this.blockLabel.dataset.count = String(pages);
      const reserve = this.reserve();
      const pagesWidth = this.size.cellWidth * (this.currentLayout === "spread" ? 2 : 1);
      const edge = side === "right" ? reserve.before + pagesWidth - 28 : reserve.before + 28;
      Object.assign(this.blockLabel.style, {
        display: "",
        left: `${edge}px`,
        top: `${Math.min(this.size.cellHeight - 12, Math.max(12, y))}px`,
        translate: "-50% -50%"
      });
    }
    hideBlockLabel() {
      this.blockLabel.style.display = "none";
    }
    /* ------------------------------------------------------------- gestures */
    /** A point on screen in the pages' own coordinates: 0 0 is the first page's top left. */
    toBook(clientX, clientY) {
      const box = this.root.getBoundingClientRect();
      const scale = box.width / Math.max(1, this.size.displayWidth) || 1;
      const point = toBookPoint((clientX - box.left) / scale, (clientY - box.top) / scale, this.options.binding, this.size.displayWidth);
      const shift = this.shiftFor(this.position);
      return { x: point.x - this.reserve().before - shift, y: point.y };
    }
    listen() {
      const on = (type, handler, capture = false) => {
        this.root.addEventListener(type, handler, capture);
        this.cleanups.push(() => this.root.removeEventListener(type, handler, capture));
      };
      on("pointerdown", (event) => this.onPointerDown(event));
      on("pointermove", (event) => this.onPointerMove(event));
      on("pointerup", (event) => this.onPointerUp(event));
      on("pointercancel", (event) => this.onPointerUp(event));
      on("pointerleave", (event) => {
        if (event.pointerType !== "mouse" || this.drag)
          return;
        this.hideBlockLabel();
        if (this.flight?.peek) {
          this.peekTarget.progress = 0;
          this.runPeek();
        }
      });
      on("click", (event) => {
        if (!this.dragged)
          return;
        this.dragged = false;
        event.preventDefault();
        event.stopPropagation();
      }, true);
      on("keydown", (event) => this.onKeyDown(event));
      on("dragstart", (event) => event.preventDefault());
      const onLayout = () => {
        const next = this.resolveLayout();
        if (next === this.currentLayout)
          return;
        this.abandonFlight();
        this.currentLayout = next;
        this.size = this.measure();
        this.applyLayout();
        this.applyChrome();
        this.showView(this.view);
        this.updateCursors();
        this.emit("layout", next);
        this.emitChange();
      };
      if (this.spreadMedia) {
        this.spreadMedia.addEventListener("change", onLayout);
        this.cleanups.push(() => this.spreadMedia?.removeEventListener("change", onLayout));
      }
      const Observer = this.win.ResizeObserver;
      if (Observer) {
        let request = null;
        const observer = new Observer(() => {
          if (request !== null)
            return;
          request = this.win.requestAnimationFrame(() => {
            request = null;
            if (!this.destroyed)
              this.resize();
          });
        });
        observer.observe(this.frame);
        this.cleanups.push(() => observer.disconnect());
      }
    }
    onPointerDown(event) {
      this.dragged = false;
      const busy = this.routing || this.flight !== null && !this.flight.peek;
      if (!this.options.gestures || busy || event.pointerType === "mouse" && event.button !== 0) {
        this.drag = null;
        return;
      }
      const point = this.toBook(event.clientX, event.clientY);
      const handle = this.handleAt(event.target);
      const block = handle ? this.blockAt(handle, point.x) : null;
      const width = this.size.cellWidth;
      this.drag = {
        pointerId: event.pointerId,
        startX: point.x,
        startY: point.y,
        // Where on the page the sheet is taken hold of. Grab it high or low and
        // arc the hand, and the crease tilts the way paper does.
        grabY: Math.min(this.size.cellHeight, Math.max(0, point.y)),
        side: handle ?? (this.currentLayout === "spread" && point.x < width ? "left" : "right"),
        decided: false,
        base: 0,
        block: block && block.count > 0 ? block : null,
        samples: []
      };
    }
    onPointerMove(event) {
      const drag = this.drag;
      if (!drag || event.pointerId !== drag.pointerId) {
        if (!drag && event.pointerType === "mouse" && event.buttons === 0)
          this.hover(event);
        return;
      }
      const point = this.toBook(event.clientX, event.clientY);
      const { dx, dy } = { dx: point.x - drag.startX, dy: point.y - drag.startY };
      if (!drag.decided) {
        if (this.flight && !this.flight.peek) {
          this.drag = null;
          return;
        }
        const direction = dragDirection(dx, dy, this.options.dragThreshold);
        if (!direction)
          return;
        if (drag.block && drag.block.direction !== direction) {
          this.drag = null;
          return;
        }
        const steps = drag.block?.count ?? 1;
        const peeking = this.flight?.peek ? this.flight : null;
        const adopt = peeking !== null && !drag.block && peeking.plan.direction === direction && steps === 1;
        if (peeking && !adopt)
          this.endPeek();
        const plan = adopt ? peeking.plan : (drag.block || dragAllowed(direction, drag.side, this.currentLayout)) && canTurn(this.position, direction, this.currentLayout, this.shape()) ? planFlight(this.position, this.position + (direction === "next" ? steps : -steps), this.currentLayout, this.shape()) : null;
        if (!plan) {
          this.drag = null;
          return;
        }
        drag.decided = true;
        this.dragged = true;
        this.root.dataset.dragging = "true";
        try {
          this.root.setPointerCapture(event.pointerId);
        } catch {
        }
        if (adopt && peeking) {
          this.stopPeekLoop();
          peeking.peek = false;
          peeking.source = "drag";
          drag.base = peeking.progress;
          this.root.dataset.turning = "true";
          this.sheet.restingSlot.style.pointerEvents = "";
        } else {
          this.begin(plan, "drag", drag.grabY);
        }
        if (drag.block) {
          this.showBlockLabel(drag.side, point.x, point.y, drag.block);
        }
      }
      const flight = this.flight;
      if (!flight)
        return;
      const pagesWidth = this.size.cellWidth * (this.currentLayout === "spread" ? 2 : 1);
      const onwards = flight.plan.direction === "next" ? -dx : dx;
      flight.progress = Math.min(1, drag.base + dragProgress(Math.max(0, onwards), pagesWidth, this.currentLayout));
      flight.lift = dy;
      drag.samples.push({ time: event.timeStamp, progress: flight.progress });
      if (drag.samples.length > 24)
        drag.samples.splice(0, drag.samples.length - 24);
      if (!this.pending) {
        this.pending = true;
        this.win.requestAnimationFrame(() => {
          this.pending = false;
          if (this.flight === flight && this.drag)
            this.drawFlight();
        });
      }
    }
    onPointerUp(event) {
      const drag = this.drag;
      if (!drag || event.pointerId !== drag.pointerId)
        return;
      this.drag = null;
      delete this.root.dataset.dragging;
      if (!drag.decided || !this.flight)
        return;
      const progress = this.flight.progress;
      const speed = this.options.flick ? releaseSpeed(drag.samples) : 0;
      const target = this.options.flick ? releaseTarget(progress, speed, this.options.commitAt) : progress > this.options.commitAt ? 1 : 0;
      const onwards = target === 1 ? Math.max(0, speed) : Math.max(0, -speed);
      void this.settle(target, onwards);
    }
    onKeyDown(event) {
      if (!this.options.keyboard || event.defaultPrevented)
        return;
      if (event.target !== this.root)
        return;
      let target = null;
      const turn = keyTurn(event.key, this.options.binding);
      if (turn === "next")
        target = this.position + 1;
      if (turn === "prev")
        target = this.position - 1;
      if (event.key === "Home")
        target = firstPosition(this.currentLayout, this.shape());
      if (event.key === "End")
        target = this.options.sheets + 1;
      if (target === null)
        return;
      event.preventDefault();
      void this.turnTo(target, "keyboard");
    }
  };
  function stripUndefined(value) {
    return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== void 0));
  }
  return __toCommonJS(index_exports);
})();
