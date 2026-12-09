// Shaper Prepare view — a Prepare-LOCAL render of the shared #core sketch + LOOP hover-highlight (SP1a + SP1c).
// Draws the EDGES (lines/arcs/circles) from the SHARED designController.state — NO joints — then finds the
// topological LOOPS (#core/loop-finder) once on mount and, on mousemove, highlights the loop under the cursor
// (point-in-loop; smallest-area on overlap). Render-on-demand: no RAF — the highlight redraws only on hover-CHANGE.
// It does NOT call the shared `#ui/svg-renderer.draw()` (which draws joints + is SketchStudio's), so the shared
// renderer stays byte-identical.

import { calculateArcPath } from '#core/geometry.js';
import { findLoops, findOpenChains } from '#core/loop-finder.js';
import { cutTypeById, STOCK_TYPE_ID, effectiveCutRecord } from './shaper.js'; // SP1f: cut-type declarations
import { keyOf, parseKey, targetOf, recordOf, getCutRecord, getPlanRecord, planRecords, planMemberItems, pathsCtx, pathsOf, pathsSigOf, itemOutOfDate, planOwnedLoops, stockKeyOf, rememberStepDepth, rememberAdaptiveSteps, rememberStepDeviation,
  holdSummary, lastTabCount, rememberTabCount, lastTabWidth, rememberTabWidth, lastHoldThickness, rememberHoldThickness,
  clearingSummary, clearingAvailability, lastStepover, rememberStepover, lastLoop, rememberLoop, pocketFixed,
  CONTOUR_KIND, rememberContour, rememberBit, resolveEntry, frameEntry, setOpFields, supportsOfMember, setShapeSupportEdits, isTicked } from './cut-plan.js'; // SP1j-4: shared cut-plan store; TASK 742: Hold part; TASK 745: the programmed pocket; TASK 792: Roughing / Contour; TASK S2: the operation writers; TASK 1111: the bit a new operation starts with
import { CONTOUR_TYPE, opById, membersOf, planKeyOf, regionKeys, regionOf, setRefSupportEdits } from './operations-store.js'; // TASK S2: the active operation, a shape's memberships; TASK 1078: the parts' levels (the height map)
import { resultOf, staleOf } from './op-paths.js'; // TASK 817: the generated paths by their signature (the open operation's: as opened, its Preview)
import { holdMode, tabHandles, holdTabDragAt } from '#core/hold-part.js'; // TASK 822: draggable tabs (the hold's own layout, ONE pure derivation)
import { hasLevels, wallsOf, wallsDefault } from '#core/stepped-cut.js'; // TASK 792: a record that carries a part's levels; TASK 810: a Contour's walls
import { chunkMask } from './split-files.js'; // TASK 1164: filter unticked / tapped depth-group chunks
import { levelsHeightMap } from '#core/height-map.js'; // TASK 792: its height map, drawn under the cut lines
import SettingsManager, { docUnit, lengthText, isPrecisionKey } from '#core/settings-manager.js'; // SP1h4: read DOC_UNIT for the depth label
import { loopPolygon, polyArea, pointInPolygon, loopToPathD, chainToPathD } from '#core/loop-geometry.js'; // SKETCH-4a: lifted to #core
import { describeShape } from './shape-words.js';
import { hintLabel } from './param-hints.js'; // TASK 1122: a support's menu (its entries' words) // TASK 1115: a shape's words in the operation card
import { getSelections } from './selection-list.js';
import { stlSourceOf } from './stl-source.js';
import { curveKind } from '#core/curve-kinds.js'; // TASK 761: each curve kind's points / path
import { resolveProfileViews, resolveProfileForLoop, resolveProfileAtPoint, derivedProfileForLoop, resolveTargetKey, deriveCutTravel, nearestPointOnPaths, thinTravel, OUTLINE_PICK } from '#core/profile-model.js'; // TASK 1163: OUTLINE_PICK (the line tapped)
import { handlePanZoomPointerDown, handlePanZoomPointerMove, handlePanZoomPointerUp, handlePanZoomWheel, fitViewToExtents } from '#ui/input-handlers/pan-zoom.js';
import { screenToWorld } from '#ui/coords.js';
import { supportShapeOf, supportSizeDefault, supportSpacingDefault, columnRing } from '#core/supports.js'; // TASK 1122: a Roughing's supports (their defaults, a dragged column's circle)
import { showContextMenu } from '#ui/context-menu.js'; // TASK 1122: a support's menu (THE shared one: a right click, a finger held still)
import { createLongPress } from '#ui/long-press.js'; // TASK 1122: THE touch-and-hold detector
import { matchesShortcut } from '#ui/shortcuts.js'; // TASK 1122: the Delete shortcut removes the selected support
import { updateViewBox } from '#ui/input-manager.js'; // TASK 605: put a document tab's own Prepare view back

const SVG_NS = 'http://www.w3.org/2000/svg';
// TASK 455: every colour/width of the Prepare look is a CSS class + --sk-prep-* token in apps/shaper/index.html (no hex here).
const EDGE_CLASS = 'sk-edge'; // idle: ONLY the thin white svg line (guide targets add sk-edge-guide)

// ── Edge render (SP1a) ───────────────────────────────────────────────────────
// TASK 788: a bezier edge's path (M a, its kind's cubic C): ONE builder for the idle edge and for the highlight / centreline strokes
function bezierPathD(s, state) {
  const k = curveKind(s), [ja, jb] = k ? k.ends(s.joints) : [], a = ja && state.joints.get(ja), b = jb && state.joints.get(jb);
  return (a && b) ? `M ${a.x} ${a.y} ${k.pathSeg(s, state, a, b)}` : '';
}
function edgesMarkup(state) {
  const J = state.joints, out = [];
  for (const s of (state.shapes || [])) {
    if (s.isConstruction) continue; // TASK 757: construction geometry (a Slot's centre line, a centreline) is never a cut edge: the loop finder ignores it (TASK 478), Prepare does not draw it
    if (s.type === 'line') {
      const a = s.joints && J.get(s.joints[0]); const b = s.joints && J.get(s.joints[1]);
      if (a && b) out.push(`<line data-shape-id="${s.id}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" class="${EDGE_CLASS}"/>`);
    } else if (s.type === 'circle') {
      const c = s.joints && J.get(s.joints[0]); const r = (typeof s.radius === 'number' && s.radius > 0) ? s.radius : 0;
      if (c && r) out.push(`<circle data-shape-id="${s.id}" cx="${c.x}" cy="${c.y}" r="${r}" class="${EDGE_CLASS}"/>`);
    } else if (s.type === 'arc') {
      const [p1, p2, p3] = (s.joints || []).map((id) => J.get(id));
      if (p1 && p2 && p3) out.push(`<path data-shape-id="${s.id}" d="${calculateArcPath(p1, p2, p3, s.subType, { sweep: s.sweep })}" class="${EDGE_CLASS}"/>`);
    } else if (s.type === 'bezier') { // TASK 761: a bezier edge, its kind's path (#core/curve-kinds: a cubic C); Prepare did not draw it before
      const d = bezierPathD(s, state);
      if (d) out.push(`<path data-shape-id="${s.id}" d="${d}" class="${EDGE_CLASS}"/>`);
    }
  }
  return out.join('');
}

export function renderPrepareGeometry(state, svgEl) {
  if (!state || !svgEl) return null;
  let g = svgEl.querySelector('#prepare-world-group');
  if (!g) { g = document.createElementNS(SVG_NS, 'g'); g.id = 'prepare-world-group'; svgEl.appendChild(g); }
  g.innerHTML = edgesMarkup(state);
  return g;
}

// ── Loop boundary polygons + hit-test — LIFTED to #core/loop-geometry.js (SKETCH-4a); re-imported above. ──

const SVG_NS_G = SVG_NS;
const mkGroup = (id) => { const g = document.createElementNS(SVG_NS_G, 'g'); g.id = id; return g; };
const polyMarkup = (poly, cls) => `<polygon points="${poly.map((p) => p.x + ',' + p.y).join(' ')}" class="${cls}"/>`;
const polyRingD = (poly) => (poly && poly.length >= 3) ? ('M ' + poly.map((p) => p.x + ' ' + p.y).join(' L ') + ' Z') : '';
// TASK 745: a tool-centre path ({ points, closed }) and regions ({ outer, holes }: closed [[x,y]] rings) as path text
const toolPathD = (tp) => (tp.closed ? polyRingD(tp.points) : (tp.points.length >= 2 ? 'M ' + tp.points.map((p) => p.x + ' ' + p.y).join(' L ') : ''));
const regionsD = (regions) => regions.flatMap((r) => [r.outer, ...r.holes]).map((g) => 'M ' + g.map((q) => q[0] + ' ' + q[1]).join(' L ') + ' Z').join(' ');
const CLEAR_PATH_ROLES = new Set(['linked', 'raster', 'cleanup', 'morphed', 'loop']); // TASK 749: a Spiral line ('linked'), the Morphed spiral ('morphed'); TASK 750: a closed loop
const profilePathMarkup = (outerPoly, holePolys, cls) => {
  const parts = [polyRingD(outerPoly), ...(holePolys || []).map(polyRingD)].filter(Boolean);
  return parts.length ? `<path d="${parts.join(' ')}" fill-rule="evenodd" class="${cls}"/>` : '';
};
// SP1h4 (pocket): area-weighted centroid for label placement (vertex-average fallback for a near-degenerate ring).
function polyCentroid(poly) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const f = poly[j].x * poly[i].y - poly[i].x * poly[j].y;
    a += f; cx += (poly[j].x + poly[i].x) * f; cy += (poly[j].y + poly[i].y) * f;
  }
  if (Math.abs(a) < 1e-9) return poly.reduce((s, p) => ({ x: s.x + p.x / poly.length, y: s.y + p.y / poly.length }), { x: 0, y: 0 });
  return { x: cx / (3 * a), y: cy / (3 * a) };
}
// Keep pocket depth label inside the cleared material when holes open the centroid (e.g. concentric ring/frame).
function pocketLabelPoint(clearedOuter, clearedHoles) {
  const c = polyCentroid(clearedOuter);
  const inRing = (pt) => pointInPolygon(clearedOuter, pt) && !(clearedHoles || []).some((hp) => pointInPolygon(hp, pt));
  if (!clearedHoles || !clearedHoles.length || inRing(c)) return c;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of clearedOuter) {
    if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
  }
  const N = 64;
  // Probe vertical line through c.x (top band first), then horizontal line through c.y
  for (const probe of [
    (k) => ({ x: c.x, y: minY + (k / N) * (maxY - minY) }),
    (k) => ({ x: minX + (k / N) * (maxX - minX), y: c.y }),
  ]) {
    let bestStart = -1, bestLen = 0, curStart = -1, curLen = 0;
    for (let k = 0; k <= N; k++) {
      if (inRing(probe(k))) {
        if (curStart < 0) curStart = k;
        curLen++;
        if (curLen > bestLen) { bestLen = curLen; bestStart = curStart; }
      } else {
        curStart = -1; curLen = 0;
      }
    }
    if (bestLen > 0) return probe(bestStart + (bestLen - 1) / 2);
  }
  return c;
}
// TASK 455: the depth chip — a rounded dark rect with white text "↓ 0.300 in" (arrow, BOLD value, lighter unit); "↓ unset" when unset. TASK 1131 (owner 2026-12-06: "↓ unset"
// on a relief's Roughing read as "something is not set"): a Roughing's / Contour's Depth with no value is From model (the derivation cuts each shape to its own model
// depth): the chip says so in the card's own words (param-hints.js depthFromModel: the card's empty Depth field reads the same label). `look.depth` = FROM_MODEL then.
const CHIP_H_PX = 16;
const FROM_MODEL = Symbol('from model');
const lookDepth = (rec) => (rec.levelsOp && !(Number(rec.cutDepth) > 0) ? FROM_MODEL : rec.cutDepth);
const chipParts = (cutDepth) => {
  const v = cutDepth === FROM_MODEL ? NaN : Number(cutDepth);
  const set = cutDepth != null && cutDepth !== 'unset' && Number.isFinite(v);
  let val = cutDepth === FROM_MODEL ? hintLabel('depthFromModel') : 'unset', unit = '';
  if (set) { val = lengthText(v, { show: 'field' }); unit = ' ' + docUnit(); } // TASK 728 / 770: the value's text is the one length-format decider's
  return { val, unit, w: (2 + val.length + unit.length) * 6.3 + 10 };
};
// TASK 780: a chip that would cover the cut's pocket START MARK (a world-size square of half-width mark.arm) moves straight up, in screen px, until its box clears the mark's.
const CHIP_MARK_GAP_PX = 2;
const clearOfStartMark = (pos, mark, w, k) => {
  if (!mark) return pos;
  const armPx = mark.arm / k, dx = Math.abs(pos.x - mark.point.x) / k, dy = (pos.y - mark.point.y) / k;
  if (dx >= w / 2 + armPx || Math.abs(dy) >= CHIP_H_PX / 2 + armPx) return pos;
  return { x: pos.x, y: mark.point.y - (armPx + CHIP_H_PX / 2 + CHIP_MARK_GAP_PX) * k };
};
const depthChip = (x, y, cutDepth, k) => {
  const { val, unit, w } = chipParts(cutDepth);
  // TASK 731: CONSTANT SCREEN SIZE. The chip is laid out in screen px (font 11 = the dimension labels', height 16, 6.3 px per glyph + 10 padding)
  // inside a <g> scaled by k = world units per screen px (worldTolerance(svg, 1), the one zoom-stable conversion), so it never grows with zoom or a small design.
  const h = CHIP_H_PX;
  return `<g class="sk-chip" transform="translate(${x} ${y}) scale(${k})"><rect class="sk-chip-bg" x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="4"/>` +
    `<text class="sk-chip-text" x="0" y="0" text-anchor="middle" dominant-baseline="central">↓ <tspan class="sk-chip-val">${val}</tspan><tspan class="sk-chip-unit">${unit}</tspan></text></g>`;
};
const EDGE_TOL_PX = 6; // on-stroke hit tolerance, in SCREEN px (converted to world per-call → zoom-stable)
// TASK 777: ONE declaration of the travel direction mark pattern (screen px + period duration).
// mountPrepareView pushes --sk-travel-* onto svgEl so .sk-travel and @keyframes sk-march read the SAME constants;
// TRAVEL_MIN_GAP_PX (TASK 757) and the Export Paths view's dart spacing derive from it — no second number anywhere.
export const TRAVEL_STYLE = Object.freeze({
  dashPx: 8,            // short dash length on screen (px)
  gapPx: 28,            // sparse gap between dashes on screen (px)
  durationSec: 5,       // one period (36 px) per 5 s -> 7.2 px/s
  arrowEveryPeriods: 2, // one dart arrowhead every 2 dash periods (72 px on screen)
  arrowMinPathPx: 10,   // paths shorter than this on screen get no arrowhead
});
export const TRAVEL_PERIOD_PX = TRAVEL_STYLE.dashPx + TRAVEL_STYLE.gapPx; // 36 px
export const TRAVEL_MIN_GAP_PX = 2 * TRAVEL_STYLE.dashPx; // TASK 757 / 777: two dash lengths of .sk-travel (16 px)
export const TRAVEL_ARROW_SPACING_PX = TRAVEL_STYLE.arrowEveryPeriods * TRAVEL_PERIOD_PX; // 72 px
/** TASK 793: push the ONE travel declaration (TRAVEL_STYLE) onto an <svg> as the --sk-travel-* custom properties .sk-travel / @keyframes sk-march read:
 *  Prepare's canvas and the Export step's Paths view both call it. */
export function applyTravelStyle(svgEl) {
  if (!svgEl.style || typeof svgEl.style.setProperty !== 'function') return;
  svgEl.style.setProperty('--sk-travel-dash', String(TRAVEL_STYLE.dashPx));
  svgEl.style.setProperty('--sk-travel-gap', String(TRAVEL_STYLE.gapPx));
  svgEl.style.setProperty('--sk-travel-period', String(TRAVEL_PERIOD_PX));
  svgEl.style.setProperty('--sk-travel-duration', `${TRAVEL_STYLE.durationSec}s`);
}
// TASK 821: Prepare draws no arrowheads; the Export step's Paths view (export-preview.js) still uses these. Screen-px dart arrowhead geometry per travel kind: tip forward (+x), swept tail wings, notched rear
export const DART_DIMS = Object.freeze({
  wall:   Object.freeze({ tip: 3.8, tail: -2.85, halfW: 2.6, notch: -1.5 }),
  clear:  Object.freeze({ tip: 3.0, tail: -2.25, halfW: 2.1, notch: -1.1 }),
  online: Object.freeze({ tip: 3.6, tail: -2.7,  halfW: 2.5, notch: -1.4 }),
});
export const dartSeg = (a, dims, k) => {
  const c = Math.cos(a.angle), s = Math.sin(a.angle);
  const tx = (x, y) => `${(a.x + (x * c - y * s) * k).toFixed(3)} ${(a.y + (x * s + y * c) * k).toFixed(3)}`;
  return `M ${tx(dims.tip, 0)} L ${tx(dims.tail, dims.halfW)} L ${tx(dims.notch, 0)} L ${tx(dims.tail, -dims.halfW)} Z `;
};

// World-space tolerance from screen px, derived from the live CTM scale (zoom-stable).
function worldTolerance(svgEl, screenPx) {
  try { const ctm = svgEl.getScreenCTM && svgEl.getScreenCTM(); if (ctm) { const sx = Math.hypot(ctm.a, ctm.b); if (sx > 0) return screenPx / sx; } } catch (_) {}
  return screenPx;
}
// point → segment distance (world units)
function distPointSeg(p, a, b) {
  const vx = b.x - a.x, vy = b.y - a.y, wx = p.x - a.x, wy = p.y - a.y;
  const len2 = vx * vx + vy * vy; let t = len2 > 0 ? (wx * vx + wy * vy) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy));
}
// distance from a world point to a precomputed edge-hit struct (line: segment; circle: |d−r|; arc: nearest sample seg)
function edgeDistAt(h, pt) {
  if (h.kind === 'seg') return distPointSeg(pt, h.a, h.b);
  if (h.kind === 'circle') return Math.abs(Math.hypot(pt.x - h.c.x, pt.y - h.c.y) - h.r);
  if (h.kind === 'poly') { let best = Infinity; for (let i = 0; i < h.samples.length - 1; i++) best = Math.min(best, distPointSeg(pt, h.samples[i], h.samples[i + 1])); return best; }
  return Infinity;
}
// edge highlight markup — the TRUE geometry as a stroke (reuses the renderer's path builders / calculateArcPath)
function edgeStrokeMarkup(s, state, cls) {
  const J = state.joints;
  if (s.type === 'line') { const a = J.get(s.joints[0]), b = J.get(s.joints[1]); return (a && b) ? `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" class="${cls}"/>` : ''; }
  if (s.type === 'circle') { const c = J.get(s.joints[0]); const r = (s.radius > 0) ? s.radius : 0; return (c && r) ? `<circle cx="${c.x}" cy="${c.y}" r="${r}" class="${cls}"/>` : ''; }
  if (s.type === 'arc') { const [p1, p2, p3] = (s.joints || []).map((id) => J.get(id)); return (p1 && p2 && p3) ? `<path d="${calculateArcPath(p1, p2, p3, s.subType, { sweep: s.sweep })}" class="${cls}"/>` : ''; }
  if (s.type === 'bezier') { const d = bezierPathD(s, state); return d ? `<path d="${d}" class="${cls}"/>` : ''; } // TASK 788: an open bezier chain's highlight / centreline
  return '';
}

// ── Cut plan (SP1f; extracted to ./cut-plan.js in SP1j-4): the per-target store + its keyOf/getCutRecord/setFieldFor
// now live in a shared module read by BOTH this look AND the SVG exporter. Behaviour unchanged — same Map. ──
// TASK 798: the look (bands, tool paths, chips, tab handles, guide / Stock edges, height maps, the direction legend) shows the TICKED operations only
// (cut-plan.js planRecords' ticked filter, the one the export and the 3D Review read); an unticked operation's shapes are still picked and edited as before.
const TICKED = Object.freeze({ ticked: true });

// ── Mount: render edges + compute loops + wire kind-aware hover + click-to-select + cut-plan preview ──
export function mountPrepareView(state, svgEl, opts = {}) {
  if (!state || !svgEl) return { loops: [], selection: new Map(), destroy() {} };
  const onSelectionChange = opts.onSelectionChange || (() => {});
  const rowOpId = opts.rowOpId || (() => null); // TASK 1132: the Operations list row the user TAPPED (the stage's state: null when the selection came from the canvas): with no operation open, the selected shapes show THAT operation's paths only
  const rowChunk = opts.rowChunk || (() => null); // TASK 1164: tapped depth-group sub-row ({ opId, key } | null)
  const onNotice = opts.onNotice || (() => {}); // TASK 472: a transient one-line notice (the Stock role moved)
  const onCommitTabs = opts.onCommitTabs || (() => {}); // TASK 822: dragging a tab handle: an edit of the open operation's session (opId, geometry key, tabsAt)
  const onToggleShape = opts.onToggleShape || (() => {}); // TASK S2: Add shapes mode: a click on a shape (opId, target); the stage puts it in / takes it out (one undo step)
  svgEl.innerHTML = ''; // clean re-mount
  // TASK 777: push ONE declaration of the travel dash pattern to CSS custom properties on svgEl so .sk-travel and @keyframes sk-march share TRAVEL_STYLE
  applyTravelStyle(svgEl);

  // TASK 1172 (BUG-934): Toolpath's OWN view object, never Design's `state.view` (shared, a Toolpath pan / zoom moved Design, its viewBox rewrote Design's h, a
  // tab-session restore wrote Design's view). opts.follow ({ view: Design's view { x, y, w, h }, box: Design's canvas page box }: the stage passes it when Toolpath is
  // entered FROM Design): Design's SCREEN placement kept, ONE WAY (Design -> Toolpath: merge 6cb67efd's sync): the same px per mm, and the world point at the centre
  // of Design's canvas box (its view's x, y: the viewBox centre, xMidYMid) at that same page point, whatever box Toolpath's canvas has (BUG-938's second cause:
  // copying x, y, w drew the part bigger and shifted where the two canvases' boxes differ: landscape, Design's canvas beside its rail, Toolpath's under it). No
  // follow, or a box of no size (Design never laid out): the drawing FITTED clear of the cut card (avoidEl) and the operations toolbar (inset), as before.
  const view = { x: 0, y: 0, w: 120, h: 90 };
  const viewState = {
    view,
    allowEmptyPan: true,
    _panZoom: {
      isPanning: false,
      lastPanPoint: null,
      lastTouchDistance: null,
      touchPoints: new Map(),
      isPinching: false,
      lastPinchCenter: null,
      lastPinchDistance: null,
    },
  };
  const own = svgEl.getBoundingClientRect(), from = opts.follow && opts.follow.box;
  if (from && from.width > 0 && from.height > 0 && own.width > 0 && own.height > 0) {
    const d = opts.follow.view, px = Math.min(from.width / d.w, from.height / d.h); // Design's px per mm (preserveAspectRatio meet)
    view.w = own.width / px;
    view.x = d.x + (own.left + own.width / 2 - (from.left + from.width / 2)) / px;
    view.y = d.y + (own.top + own.height / 2 - (from.top + from.height / 2)) / px;
    updateViewBox(svgEl, view); // (h: this canvas's shape, at the same px per mm)
  } else fitViewToExtents(svgEl, view, state, { avoidEl: opts.avoidEl, inset: opts.inset, avoidGap: opts.avoidGap });
  // SP1h4: a diagonal HATCH pattern (pocket preview colour) for the cleared region. userSpaceOnUse → world-unit
  // spacing (scales with the geometry). One <defs> per mount; referenced by the pocket cleared-region fill.
  const defs = document.createElementNS(SVG_NS, 'defs');
  // TASK 455: pocket marks = short white diagonal strokes in a regular grid, alternating "\" and "/" (a sparse X-hatch)
  defs.innerHTML = `<pattern id="prepare-pocket-marks" patternUnits="userSpaceOnUse" width="12" height="12"><g class="sk-mark">` +
    `<line x1="1.8" y1="1.8" x2="4.2" y2="4.2"/><line x1="10.2" y1="1.8" x2="7.8" y2="4.2"/>` +
    `<line x1="1.8" y1="10.2" x2="4.2" y2="7.8"/><line x1="10.2" y1="10.2" x2="7.8" y2="7.8"/></g></pattern>`;
  svgEl.appendChild(defs);
  // z-order (later = on top): cut TINT (behind) < edges < toolpath (tool-aware look) < selected < hover. Joints hidden.
  // TASK 792: a part's HEIGHT MAP (#core/height-map.js, from its levels) UNDER everything: the cut tint, the edges, the tool paths and chips stay on top
  const heightG = mkGroup('prepare-heightmap-group');  svgEl.appendChild(heightG);
  const cutG = mkGroup('prepare-cut-group');           svgEl.appendChild(cutG);
  const areaG = mkGroup('prepare-area-group');         svgEl.appendChild(areaG); // TASK 1163: a picked AREA's quiet fill (the area pick), under the edges
  renderPrepareGeometry(state, svgEl);                 // edges — above the cut tint
  const selectG = mkGroup('prepare-select-group');     svgEl.appendChild(selectG);
  const hoverG = mkGroup('prepare-hover-group');       svgEl.appendChild(hoverG);
  // TASK 455: the tool path + depth chip sit ABOVE the highlighted boundary (an On Line's black dashes ride on its bold mint line)
  const toolpathG = mkGroup('prepare-toolpath-group'); svgEl.appendChild(toolpathG);
  const chipG = mkGroup('prepare-chip-group');         svgEl.appendChild(chipG); // the depth chip rides on the tool path
  const supportG = mkGroup('prepare-support-group');   svgEl.appendChild(supportG); // TASK 1122: a Roughing's supports (the open one's: selectable, draggable; its grid handle)
  const dragG = mkGroup('prepare-lead-drag-group');    svgEl.appendChild(dragG); // TASK 778 / 822: live preview while dragging a tab handle
  const handleG = mkGroup('prepare-handle-group');     svgEl.appendChild(handleG); // TASK 778: draggable junction handle (44 px hit area)
  const meshPreviewG = mkGroup('prepare-mesh-preview-group'); svgEl.appendChild(meshPreviewG); // TASK 1126: the Mesh card's pending change (setMeshPreview)

  const shapeById = new Map((state.shapes || []).map((s) => [s.id, s]));
  const loops = findLoops(state).map((l) => { const polygon = loopPolygon(l, state, shapeById); return { ...l, polygon, area: polyArea(polygon) }; });
  const loopById = new Map(loops.map((l) => [l.id, l]));
  const loopPolys = Object.fromEntries(loops.map((l) => [l.id, l.polygon]));
  const profileViews = resolveProfileViews(state, loops, loopPolys);
  const chains = findOpenChains(state, loops);
  const chainById = new Map(chains.map((c) => [c.id, c]));
  const chainByShapeId = new Map();
  for (const c of chains) {
    for (const s of (c.shapes || [])) chainByShapeId.set(s.id, c);
  }

  // Selection model: a target is { kind: 'loop' | 'profile' | 'chain', id } keyed by `${kind}:${id}`:
  //   • derived profile → `loop:<outerLoopId>` (preserves saved cut plans)
  //   • combined profile → `profile:<profileId>`
  //   • open chain → `chain:<chainId>`
  //   • TASK 1163: the LINE of a closed shape tapped → { kind: 'loop', id: <that loop>, pick: 'outline', area: <what a tap inside it picks> } (the vector: that loop alone,
  //     #core profile-model.js OUTLINE_PICK); keyed by its geometry key `loop:<id>` like the area (one entry per shape: the last pick of it wins)
  // Shift+click (e.shiftKey) toggles targets in `selection`; plain click selects one (or clears on empty space).
  // TASK S2 (docs/OPERATIONS-MODEL.md 4.2-4.4, owner rulings turns 2716-2718): the selection holds GEOMETRY keys only (a Contour is an operation of its own, never a
  // selected target); a click only SELECTS. The OPEN operation (`active`: { opId }, opened by the stage: openOp) is what the card edits: its shapes are the
  // selection; a click on a shape puts it in / takes it out (opts.onToggleShape: an edit of its session), a press on empty canvas pans, Esc = Cancel (opts.onEscape).
  const selection = new Map(); // key -> { kind, id }
  const targetKey = (t) => keyOf(t.kind, t.id);
  let active = null;
  const activeOp = () => { const op = active ? opById(active.opId) : null; if (active && !op) active = null; return op; };

  const profileLoopsForTarget = (t) => {
    if (!t) return null;
    const spec = resolveTargetKey(t, state, loops, loopPolys);
    if (!spec || spec.invalid || !spec.outer) return null;
    const outer = loopById.get(spec.outer);
    if (!outer || outer.polygon.length < 3) return null;
    const holes = (spec.inners || []).map((hid) => loopById.get(hid)).filter((hl) => hl && hl.polygon.length >= 3);
    return { outer, holes, isDerived: Boolean(spec.isDerived), profileId: spec.profileId };
  };

  // Precompute per-edge hit geometry once (Prepare geometry is static) — lines/circles analytic, arcs sampled.
  const edgeHits = (state.shapes || []).map((s) => {
    if (s.type === 'line') { const a = state.joints.get(s.joints[0]), b = state.joints.get(s.joints[1]); return (a && b) ? { id: s.id, kind: 'seg', a, b } : null; }
    if (s.type === 'circle') { const c = state.joints.get(s.joints[0]); const r = (s.radius > 0) ? s.radius : 0; return (c && r) ? { id: s.id, kind: 'circle', c, r } : null; }
    if (s.type === 'arc' || s.type === 'bezier') { const samples = curveKind(s) ? curveKind(s).points(s, state, 32) : []; return (samples.length >= 2) ? { id: s.id, kind: 'poly', samples } : null; } // TASK 761: a bezier's points too (#core/curve-kinds)
    return null;
  }).filter(Boolean);

  // STEP 3: Picking.
  // (a) INK: nearest shape within tol.
  //     - If in some loop's edges: smallest-area loop, return its profile via resolveProfileForLoop.
  //     - If in an open chain: return { kind: 'chain', id: chain.id }.
  // (b) INTERIOR: resolveProfileAtPoint.
  // Map profile: derived -> { kind: 'loop', id: profile.outer }; combined -> { kind: 'profile', id: profile.id }.
  // TASK 1163: (a) on a closed loop's line = the VECTOR { kind: 'loop', id: the smallest loop, pick: 'outline', area: its profile's target } (cut-plan.js pickRefOf
  //   reads `area` for a type that takes no vector); (b) inside = the AREA, as before.
  // NEVER return kind 'edge'.
  function resolveTarget(worldPt) {
    const mapProfileToTarget = (prof) => {
      if (!prof || !prof.outer) return null;
      if (prof.isDerived) return { kind: 'loop', id: prof.outer };
      const v = profileViews.get(prof.id);
      if (!v || v.invalid) return null;
      return { kind: 'profile', id: prof.id };
    };

    // (a) INK
    const tol = worldTolerance(svgEl, EDGE_TOL_PX);
    let bestEdge = null, bestDist = tol;
    for (const h of edgeHits) { const d = edgeDistAt(h, worldPt); if (d <= bestDist) { bestDist = d; bestEdge = h; } }
    if (bestEdge) {
      const inLoops = loops.filter((l) => (l.edges || []).includes(bestEdge.id));
      if (inLoops.length > 0) {
        inLoops.sort((a, b) => a.area - b.area);
        const smallestLoop = inLoops[0];
        const prof = resolveProfileForLoop(smallestLoop.id, state, loops, loopPolys);
        const tgt = mapProfileToTarget(prof);
        if (tgt) return { kind: 'loop', id: smallestLoop.id, pick: OUTLINE_PICK, area: tgt }; // TASK 1163: the line tapped: that loop (its area kept for a type that takes no vector)
      }
      const chain = chainByShapeId.get(bestEdge.id);
      if (chain) {
        return { kind: 'chain', id: chain.id };
      }
    }

    // (b) INTERIOR
    const prof = resolveProfileAtPoint(worldPt, state, loops, loopPolys);
    return mapProfileToTarget(prof);
  }

  // STEP 4: Highlight markup.
  //   - kind 'loop' -> ONE <path fill-rule="evenodd"> = outer loop polygon + DIRECT holes open;
  //   - kind 'profile' -> resolveProfileViews.get(id).d, evenodd style;
  //   - kind 'chain' -> edgeStrokeMarkup for each member shape.
  // TASK 1162: `withHoles` = draw a `loop:` key as its AREA (outline + the derived face's direct holes, the default) or as its own OUTLINE only (false)
  // TASK 1163: a VECTOR pick (pick 'outline') is always its own outline only
  const targetMarkup = (t, cls, withHoles = true) => {
    if (!t) return '';
    if (t.kind === CONTOUR_KIND) return targetMarkup(parseKey(t.id), cls, withHoles); // TASK 792: a part's Contour highlights the part
    if (t.kind === 'loop') {
      const outerLoop = loopById.get(t.id);
      if (!outerLoop) return '';
      const prof = derivedProfileForLoop(t.id, loops, loopPolys, state);
      const holePolys = !withHoles || t.pick === OUTLINE_PICK ? [] : (prof && prof.inners ? prof.inners : []).map((hid) => loopPolys[hid]).filter((p) => p && p.length >= 3);
      return profilePathMarkup(outerLoop.polygon, holePolys, cls);
    }
    if (t.kind === 'profile') {
      const v = profileViews.get(t.id);
      if (!v || !v.d) return '';
      return `<path d="${v.d}" fill-rule="evenodd" class="${cls}"/>`;
    }
    if (t.kind === 'chain') {
      const chain = chainById.get(t.id);
      if (!chain) return '';
      return (chain.shapes || []).map((s) => edgeStrokeMarkup(s, state, cls)).join('');
    }
    return '';
  };

  // SP1h5: per-target cut LOOK = the CUTTER PATH, cached by (cutType,toolDia,cutOffset,cutDepth,docUnit).
  const lookCache = new Map(); // membership id -> Map(paths signature|unit -> look) (TASK 817: a few per membership: the open operation shows its paths as opened, its Preview)
  // TASK 711: which loops have their own record (a hole with one is not cut again by its enclosing target) follows the ASSIGNED keys:
  // derived once per change of that key list, and part of every look's signature (assigning a hole's cut changes its plate's look).
  let owned = { keys: null, set: null };
  const ownedNow = () => {
    const keys = planRecords().filter(([, r]) => r && r.cutType).map(([k, r]) => `${k}=${r.cutType}`).sort().join(' '); // TASK 798: every operation's, ticked or not (the hole ownership is the whole plan's); TASK S2: a type change of an operation changes it too (a Guide owns no loop)
    if (owned.keys !== keys) owned = { keys, set: planOwnedLoops(state, loops, loopPolys) };
    return owned;
  };
  // TASK S2: one look per membership (planMemberItems: a shape in two operations has two). TASK 817: `derived` = its GENERATED paths (cut-plan.js pathsOf: the one
  // composition, deriveKeyFootprints, made in the background on OK; shared with the 3D Review)
  const computeLook = (it, derived) => {
    if (!derived) return { region: '', path: '', toolPaths: [] };
    const { rec, footprints } = derived;
    const ct = rec && rec.cutType ? cutTypeById(rec.cutType) : null;
    if (!ct) return { region: '', path: '', toolPaths: [] };
    // TASK 455: the idle state is ONLY the svg line, so a look exists only to be drawn in the hover / selected states. Every
    // type uses the same state model; only the SHAPE differs. A Guide is a line only (no band, dashes or chip).
    if (ct.id === 'guide' || ct.id === STOCK_TYPE_ID) return { region: '', path: '', hasTravel: false, toolPaths: [] }; // a Guide / the Stock: a line only (the Stock has its label)
    // TASK 447: the FOOTPRINT of the round bit (what it really removes) comes from ONE core derivation
    // (#core/profile-model deriveCutFootprint); this view only draws the rings it returns. Uncut material (corners the
    // bit cannot reach) is simply the area the footprint does not cover — never highlighted.
    const isOnline = ct.id === 'online';
    const tpClass = isOnline ? 'sk-tp sk-tp-online' : 'sk-tp';
    let region = '', path = '', hasTravel = false, chip = null, startMark = null;
    const toolPaths = [];
    // TASK 449 / 777: travel marks (sparse slow marching dashes); TASK 757: a STEPPED cut's (a terrace's)
    // go to `stepped`, thinned at draw time (renderStepTravel: outlines closer on screen than TRAVEL_MIN_GAP_PX carry none).
    const stepped = [];
    const addTravel = (fp, t) => {
      const d = toolPathD({ points: t.path, closed: t.closed });
      if (!d) return;
      const cls = t.role === 'stroke' ? 'sk-travel sk-travel-online'
        : CLEAR_PATH_ROLES.has(t.role) ? 'sk-travel sk-travel-clear' : 'sk-travel';
      const markup = `<path class="${cls}" d="${d}"/>`;
      if (fp.terrace) stepped.push({ ring: t.path, markup });
      else path += markup;
    };
    for (const fp of footprints) {
      // TASK 745 / 777 / 778: a programmed pocket: clearing paths (thin continuous guide + sparse slow travel dashes), swept band, leftover, walls / islands, and start mark target
      if (fp.clearing) {
        const cl = fp.clearing;
        if (cl.role === 'start') { // TASK 778: pocket start mark (circle + cross, declared once)
          path += `<path class="sk-pocket-start" d="${cl.d}"/>`;
          startMark = { point: cl.point, arm: cl.dia / 2 };
          continue;
        }
        toolPaths.push(...(fp.toolPaths || []));
        if (cl.summary) { // the cut that carries the plan: the wall's (TASK 749: a Spiral's last line when its wall is in the line)
          if (cl.summary.swept && cl.summary.swept.length) region += `<path d="${regionsD(cl.summary.swept)}" fill-rule="evenodd" class="sk-band"/>`;
          if (cl.summary.leftover && cl.summary.leftover.regions.length) region += `<path d="${regionsD(cl.summary.leftover.regions)}" fill-rule="evenodd" class="sk-leftover"/>`;
        }
        if (CLEAR_PATH_ROLES.has(cl.role)) {
          for (const tp of fp.toolPaths || []) {
            path += `<path class="sk-clear-path${cl.role === 'cleanup' ? ' sk-clear-cleanup' : ''}${cl.role === 'loop' ? ' sk-clear-loop' : ''}" d="${toolPathD(tp)}"/>`;
          }
          const travel = deriveCutTravel([fp]);
          for (const t of travel) { addTravel(fp, t); hasTravel = true; }
          if (!chip && fp.anchor) chip = fp.anchor;
          continue;
        }
        const travel = deriveCutTravel([fp]);
        for (const t of travel) { addTravel(fp, t); hasTravel = true; }
        if (!travel.length) for (const tp of fp.toolPaths || []) path += `<path class="${tpClass}" d="${toolPathD(tp)}"/>`;
        if (!chip && fp.anchor) chip = fp.anchor;
        continue;
      }
      const rings = fp.rings.filter((ring) => ring.length >= 3);
      // TASK 452: the pocket's FINISH ring (the Inside/Outside band at zero offset, wall -> 2r in) under the clearing area
      const finish = (fp.finishRings || []).filter((ring) => ring.length >= 3);
      if (finish.length) region += `<path d="${finish.map(polyRingD).join(' ')}" fill-rule="nonzero" class="sk-finish"/>`;
      if (rings.length) {
        const d = rings.map(polyRingD).join(' ');
        region += `<path d="${d}" fill-rule="${fp.fillRule}" class="sk-band"/>`;
        if (fp.kind === 'pocket') region += `<path d="${d}" fill-rule="${fp.fillRule}" class="sk-pocket-marks" fill="url(#prepare-pocket-marks)"/>`;
      }
      // TASK 449 / 777: travel marks (one core derivation): sparse slow marching dashes (CSS animation, no RAF).
      toolPaths.push(...(fp.toolPaths || []));
      // TASK 742: a held cut: its tabs marked on the outline (an onion skin: the whole outline), each gap strip drawn as it is exported (its own
      // band shows what the bit removes; no travel marks on the strips, their loops are too small to read)
      if (fp.hold && (fp.hold.role === 'pass' || fp.hold.role === 'stroke')) for (const d of fp.hold.marks || []) path += `<path class="${fp.hold.mode === 'skin' ? 'sk-skin-mark' : 'sk-tab-mark'}" d="${d}"/>`;
      if (fp.hold && fp.hold.role === 'strip') { path += `<path class="sk-strip" d="${fp.hold.d}"/>`; continue; }
      if (fp.hold && fp.hold.role === 'stroke') { // TASK 775 / 777: an On line cut's tabs: each stroke as exported, with its travel marks
        path += `<path class="sk-stroke" d="${fp.hold.d}"/>`;
        const travel = deriveCutTravel([fp]);
        for (const t of travel) { addTravel(fp, t); hasTravel = true; }
        if (!chip && fp.anchor) chip = fp.anchor;
        continue;
      }
      const travel = deriveCutTravel([fp]);
      for (const t of travel) { addTravel(fp, t); hasTravel = true; }
      // TASK 889: a stepped cut's pass (a Contour level, a terrace) is drawn as a line of its own, the thin continuous guide of the many-pass paths (.sk-clear-path):
      // its travel marks are thinned on screen (renderStepTravel), so they alone left the crowded passes undrawn (a relief's Contour: 4 of 218)
      if (fp.terrace && fp.kind === 'band') for (const tp of fp.toolPaths || []) path += `<path class="sk-clear-path" d="${toolPathD(tp)}"/>`;
      if (fp.kind === 'pocket') {
        if (rings.length && !chip) chip = pocketLabelPoint(rings[0], rings.slice(1));
      } else if (fp.chain) {
        path += (fp.chain.shapes || []).map((s) => edgeStrokeMarkup(s, state, tpClass)).join('');
        if (!chip && fp.anchor) chip = fp.anchor;
      } else if (fp.center && !travel.length) {
        path += polyMarkup(fp.center, tpClass);
      }
      if (!chip && fp.anchor) chip = fp.anchor;
    }
    return { region, path, hasTravel, toolPaths, anchor: chip, startMark, depth: lookDepth(rec), stepped, steppedGaps: new Map() }; // TASK 1131: From model said as the card says it
  };
  // TASK 817 (owner turns 2745-2748): a look is drawn from the GENERATED paths (op-paths.js: content-addressed, generated in the background on OK), cached per
  // membership under its paths' signature (+ the unit its chip is written in). Paths not generated yet: nothing is drawn (the look follows when they arrive: the stage
  // repaints). The OPEN operation (openLookOf) draws no new paths until OK: its paths as it was opened, FAINT; its Preview (the stage's setPreview) drawn as any look,
  // and faint again (stale) after a later change in the card.
  let ctxNow = null;
  const viewCtx = () => { const o = ownedNow(); if (!ctxNow || ctxNow.ownedKeys !== o.keys) ctxNow = { ownedKeys: o.keys, ctx: pathsCtx(state, { loops, loopPolys, owned: o.set }) }; return ctxNow.ctx; };
  const EMPTY_LOOK = Object.freeze({ region: '', path: '', toolPaths: [] });
  const lookAt = (it, sig, derived) => {
    const op = opById(it.opId), rc = rowChunk();
    const sel = rc && rc.opId === it.opId ? rc : null;
    const offKey = op && Array.isArray(op.offChunks) && op.offChunks.length ? op.offChunks.join(',') : '';
    const k = `${sig}|${docUnit()}|${offKey}|${sel ? sel.key : ''}`;
    let byItem = lookCache.get(it.id);
    if (!byItem) { byItem = new Map(); lookCache.set(it.id, byItem); }
    let look = byItem.get(k);
    if (!look) {
      const mask = op && derived && Array.isArray(derived.cuts) ? chunkMask(op, derived.cuts, { onlyChunk: sel, unit: docUnit(), supportsOwn: Boolean(op.settings && op.settings.supports && op.settings.supportFile === true) }) : null;
      const filtered = mask ? { ...derived, cuts: derived.cuts.filter((_, i) => mask[i]), footprints: derived.footprints.filter((_, i) => mask[i]) } : derived;
      look = computeLook(it, filtered);
      byItem.set(k, look);
      while (byItem.size > 3) byItem.delete(byItem.keys().next().value);
    }
    return look;
  };
  // TASK S3: { look, faint }: an OUT-OF-DATE membership (its inputs changed since it was generated: op-paths.js) draws its last generated paths FAINT (the open
  // operation's faint look: no depth chip), never as current
  const getLook = (it) => {
    const ctx = viewCtx(), sig = pathsSigOf(it.planKey, it.rec, ctx);
    if (sig === null) return { look: EMPTY_LOOK, faint: false };
    const d = pathsOf(it.planKey, it.rec, ctx, { opId: it.opId, item: it.id }); // a miss asks for it (generated in the background), unless it is out of date
    if (d !== undefined) return { look: lookAt(it, sig, d), faint: false };
    const was = itemOutOfDate(it.planKey, it.rec, ctx, it.id, it.opId) ? staleOf(it.id) : null, r = was ? resultOf(was) : undefined;
    return r === undefined ? { look: EMPTY_LOOK, faint: false } : { look: lookAt(it, was, r.paths), faint: true };
  };
  let preview = null; // the stage's Preview of the open operation: { sigs: Map(membership id -> signature) } (setPreview)
  const openSigs = new Map(); // the open operation's memberships -> their signature when it was opened (its paths as they were: drawn faint)
  const openLookOf = (it) => {
    const ctx = viewCtx(), cur = pathsSigOf(it.planKey, it.rec, ctx);
    const pv = preview && preview.sigs ? preview.sigs.get(it.id) || null : null;
    const at = (sig) => { if (!sig) return null; const r = resultOf(sig); return r === undefined ? null : lookAt(it, sig, r.paths); };
    if (pv && pv === cur) { const l = at(cur); if (l) return { look: l, faint: false }; } // the Preview of these very settings
    const stale = at(pv);
    if (stale) return { look: stale, faint: true }; // a Preview made before a later change
    const was = at(openSigs.get(it.id));
    return was ? { look: was, faint: true } : null; // its paths as it was opened
  };

  // TASK 455: the SAME state model for every cut type — idle: only the svg line; hover: dark band + bold white boundary +
  // dashed tool path + depth chip; selected: teal band + bold mint boundary + the same path/chip; selected+hover: selected with
  // a slightly brighter band. The colours are the --sk-prep-* tokens (apps/shaper/index.html).
  let hovered = null; // current hovered target { kind, id } | null
  let lastZoomK = null; // TASK 777: skip zoom-dependent DOM rebuilds during a pure pan (k unchanged)
  const stateOf = (key) => {
    const sel = selection.has(key), hov = !!hovered && targetKey(hovered) === key;
    return sel ? (hov ? 'hot' : 'sel') : (hov ? 'hover' : null);
  };
  // TASK S2: the memberships the look draws, each with its state: a selected / hovered shape's every operation; while an operation is active, its shapes show
  // only its own (a shape it shares with another operation shows that one when it is hovered and not one of the active operation's shapes)
  // TASK 817: each with its look and whether it is drawn faint (the open operation's, see openLookOf); `open` = a membership of the open operation
  const drawnItems = () => {
    const op = activeOp(), row = op ? null : rowOpId(), out = [];
    for (const it of planMemberItems(TICKED)) {
      if (!(it.rec && it.rec.cutType)) continue;
      const st = stateOf(it.key);
      if (!st || (op && selection.has(it.key) && it.opId !== op.id) || (row && selection.has(it.key) && it.opId !== row)) continue; // TASK 1132: a tapped row's selection shows its own operation only
      if (op && it.opId === op.id) { const o = openLookOf(it); out.push({ it, st, look: o ? o.look : EMPTY_LOOK, faint: Boolean(o && o.faint), open: true }); continue; }
      const g = getLook(it); out.push({ it, st, look: g.look, faint: g.faint, open: false });
    }
    return out;
  };
  const renderCuts = () => {
    let out = '';
    for (const { st, look, faint } of drawnItems()) out += `<g class="sk-st-${st}${faint ? ' sk-faint' : ''}">${look.region}</g>`;
    cutG.innerHTML = out;
  };
  const renderToolpaths = () => {
    let out = '';
    for (const { look, faint } of drawnItems()) out += faint ? `<g class="sk-faint">${look.path}</g>` : look.path;
    toolpathG.innerHTML = out + '<g class="sk-travel-steps"></g>';
    lastZoomK = null;
    renderStepTravel();
  };
  // TASK 757 / 777: stepped travel marks thinned by TRAVEL_MIN_GAP_PX (#core thinTravel). TASK 821: Prepare draws NO arrowheads; the marching dashes show the direction.
  const renderStepTravel = () => {
    const stepLayer = toolpathG.querySelector('.sk-travel-steps');
    if (!stepLayer) return;
    const k = worldTolerance(svgEl, 1);
    const minGap = k * TRAVEL_MIN_GAP_PX;
    let stepOut = '';
    for (const { look, faint } of drawnItems()) {
      if (look.stepped && look.stepped.length) {
        let marks = '';
        for (const i of thinTravel(look.stepped.map((t) => t.ring), minGap, look.steppedGaps)) marks += look.stepped[i].markup;
        stepOut += faint ? `<g class="sk-faint">${marks}</g>` : marks; // TASK 817: the open operation's paths as opened (or a stale Preview): faint
      }
    }
    stepLayer.innerHTML = stepOut;
    lastZoomK = k;
  };
  // TASK 822: the active TAB handle drag { pointerId, id, opId, key, rec, loop, fromAt (the tab's centre when the drag began), point (the handle), previewCuts (the hold
  // with the tab there), lastGood (every tab's centre), refused }
  let tabDrag = null;
  const handleMarkup = (id, p, k, extra = '', tabAt = null) => `<g class="sk-lead-handle${tabAt != null ? ' sk-tab-handle' : ''}${extra}" data-lead-key="${id}"${tabAt != null ? ` data-tab-at="${tabAt}"` : ''} transform="translate(${p.x} ${p.y}) scale(${k})"><circle class="sk-lead-hit" r="22"/><circle class="sk-lead-knob" r="6"/></g>`;
  // TASK 822: a membership's tab handles (where the hold's layout put its tabs); TASK 817: from its record NOW (the open operation's look is its paths as opened),
  // made once per record (its JSON)
  const tabCache = new Map(); // membership id -> { key, handles }
  const tabHandlesOf = (it) => {
    if (!resolveEntry(it.planKey, it.rec)) return []; // TASK 1111: an operation without a bit has no entry (the gate): no tabs to drag
    const key = JSON.stringify(it.rec, (k, v) => (k === 'levels' || k === 'slope' ? undefined : v));
    const hit = tabCache.get(it.id);
    if (hit && hit.key === key) return hit.handles;
    const rec = effectiveCutRecord(it.rec), pl = holdMode(rec) === 'tabs' ? profileLoopsForTarget(targetOf(it.key, it.rec)) : null; // TASK 1163: a vector's own loop
    const handles = pl && pl.outer ? tabHandles(pl.outer, rec, state) : [];
    tabCache.set(it.id, { key, handles });
    return handles;
  };
  // ── TASK 1122: a Roughing's SUPPORTS on the canvas (#core/supports.js; cut-plan.js supportsOfMember: the derivation's own layout, so what is drawn is what is cut).
  // Drawn for the OPEN Roughing (each of its parts: editable) and, with no operation open, for every ticked Roughing whose part is selected (the Operations list row's tap
  // selects its parts): each support in its kind's declared look (sk-support-hand / sk-support-shaper: index.html's --sk-prep-support-* tokens). The open one's: a press on
  // a support SELECTS it and a drag MOVES that one (its edit's dx / dy; a rib only across itself); TASK 1125: no size of its own (every support has the Roughing's Column
  // diameter / Rib width: the card's rows); the grid has ONE handle at its position (a drag moves the whole grid: the Roughing's Grid X / Y); a right click, or a finger held still on a support, opens its menu
  // (By hand | With the Shaper | Remove); Delete / Backspace removes the selected one. Every commit is an edit of the open operation's session (OK keeps it: one undo step).
  // Touch targets: a hit circle of 22 px radius at least (44 px), as the tab handles.
  const onCommitSupports = opts.onCommitSupports || (() => {}); // (opId, geometry key, edits): a membership's per-support edits
  const onCommitSupportGrid = opts.onCommitSupportGrid || (() => {}); // (opId, { supportX, supportY }): the whole grid moved
  const supCache = new Map(); // membership id -> { key, sup } (made once per record: its JSON without the levels)
  const supportsOfIt = (it) => {
    const key = JSON.stringify(it.rec, (k, v) => (k === 'levels' || k === 'slope' ? undefined : v));
    const hit = supCache.get(it.id);
    if (hit && hit.key === key) return hit.sup;
    const sup = supportShapeOf(it.rec) ? supportsOfMember(it.planKey, it.rec, state, loops, loopPolys, ownedNow().set) : null;
    supCache.set(it.id, { key, sup });
    return sup;
  };
  const supportItems = () => {
    const open = activeOp(), out = [];
    if (open) { if (open.type === 'roughing') for (const it of planMemberItems()) if (it.opId === open.id) out.push({ it, editable: true }); return out; }
    const row = rowOpId(); // TASK 1132: a tapped row's selection shows its own operation's supports only
    for (const it of planMemberItems(TICKED)) if (it.rec.cutType === 'roughing' && selection.has(it.key) && (!row || it.opId === row)) out.push({ it, editable: false });
    return out;
  };
  let supSel = null;  // { member: '<op id>|<geometry key>', id } the selected support (the open Roughing's)
  let supDrag = null; // { pointerId, mode: 'move' | 'grid', member, opId, key, id, from (world), now (world), item, origin, moved, touch, menu }
  const supHold = createLongPress({ onFire: (x, y) => { const d = supDrag; if (!d || !d.touch || d.moved || d.mode !== 'move') return; d.menu = true; openSupportMenu(d, x, y, true); } });
  const ringD = (ring) => ring.map((q, i) => `${i ? 'L' : 'M'}${q[0]} ${q[1]}`).join(' ') + ' Z';
  const regionsD = (regions) => regions.flatMap((g) => [g.outer, ...g.holes]).map(ringD).join(' ');
  const boxOfItem = (s) => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const g of s.regions) for (const q of g.outer) { b[0] = Math.min(b[0], q[0]); b[1] = Math.min(b[1], q[1]); b[2] = Math.max(b[2], q[0]); b[3] = Math.max(b[3], q[1]); } return b; };
  // the drag's change in world mm (a rib moves only across itself)
  const dragDelta = (d) => {
    const dx = d.now.x - d.from.x, dy = d.now.y - d.from.y;
    if (d.mode === 'move' && d.item.kind === 'rib') return d.item.axis === 'x' ? { dx: 0, dy } : { dx, dy: 0 };
    return { dx, dy };
  };
  const supportMarkup = (s, member, editable, k) => {
    const sel = editable && supSel && supSel.member === member && supSel.id === s.id;
    const d = supDrag && supDrag.member === member && supDrag.id === s.id ? supDrag : null;
    const cls = `sk-support sk-support-${s.by}${sel ? ' is-selected' : ''}${editable ? ' is-editable' : ''}${d ? ' is-dragging' : ''}`;
    const data = `data-member="${member}" data-sup="${s.id}" data-sup-by="${s.by}"`;
    let body;
    if (s.kind === 'column') {
      const move = d && d.mode === 'move' ? dragDelta(d) : { dx: 0, dy: 0 };
      const cx = s.cx + move.dx, cy = s.cy + move.dy;
      body = `<circle class="sk-support-hit" cx="${cx}" cy="${cy}" r="${Math.max(s.size / 2, 22 * k)}"/><circle class="sk-support-body" cx="${cx}" cy="${cy}" r="${s.size / 2}"/>`;
    } else {
      const b = boxOfItem(s), move = d && d.mode === 'move' ? dragDelta(d) : null;
      const c = s.axis === 'x' ? s.cy : s.cx;
      const line = s.axis === 'x' ? `M${b[0]} ${c} L${b[2]} ${c}` : `M${c} ${b[1]} L${c} ${b[3]}`;
      body = `<g${move ? ` transform="translate(${move.dx} ${move.dy})"` : ''}><path class="sk-support-hit-line" d="${line}"/><path class="sk-support-body" d="${regionsD(s.regions)}" fill-rule="evenodd"/></g>`;
    }
    return `<g class="${cls}" ${data}>${body}</g>`;
  };
  const supHandle = (cls, member, p, k, extra = '') => `<g class="sk-lead-handle ${cls}" data-member="${member}"${extra} transform="translate(${p.x} ${p.y}) scale(${k})"><circle class="sk-lead-hit" r="22"/><circle class="sk-lead-knob" r="6"/></g>`;
  const renderSupports = () => {
    const k = worldTolerance(svgEl, 1);
    let out = '';
    for (const { it, editable } of supportItems()) {
      const sup = supportsOfIt(it);
      if (!sup) continue;
      const member = it.id, grid = supDrag && supDrag.member === member && supDrag.mode === 'grid' ? dragDelta(supDrag) : null;
      let g = '';
      for (const s of sup.layout.items) g += supportMarkup(s, member, editable, k);
      if (editable) {
        if (sup.layout.origin) g += supHandle('sk-support-grid', member, sup.layout.origin, k, ` data-hint="supportHandle"`);
      }
      out += `<g class="sk-support-set${editable ? ' is-open' : ''}"${grid ? ` transform="translate(${grid.dx} ${grid.dy})"` : ''}>${g}</g>`;
    }
    supportG.innerHTML = out;
  };
  // a membership's support (member: '<op id>|<geometry key>', id): { op, ref, sup, item }, or null
  const supportAt = (member, id) => {
    const bar = member ? member.indexOf('|') : -1, opId = bar > 0 ? member.slice(0, bar) : null, key = bar > 0 ? member.slice(bar + 1) : null;
    const op = opId ? opById(opId) : null, ref = op ? op.geometry.find((r) => r.key === key) : null;
    if (!ref) return null;
    const it = planMemberItems().find((x) => x.id === member), sup = it ? supportsOfIt(it) : null;
    const item = sup && id ? sup.layout.items.find((s) => s.id === id) || null : null;
    return { op, ref, key, sup, item };
  };
  // the membership's edits with `change` applied to support `id` (a key set to undefined is dropped; an edit left empty goes). TASK 1125: a `size` stored by TASK 1122's
  // size handle is dropped here (the layout never reads it: #core/supports.js editOf), so the support's next edit writes it without one
  const editsWith = (ref, id, change) => {
    const all = { ...(ref.supportEdits || {}) }, { size, ...kept } = all[id] || {}, e = { ...kept, ...change }; // eslint-disable-line no-unused-vars
    for (const f of Object.keys(e)) if (e[f] === undefined || e[f] === 0 && (f === 'dx' || f === 'dy')) delete e[f];
    if (Object.keys(e).length) all[id] = e; else delete all[id];
    return all;
  };
  const setSupportBy = (member, id, by) => {
    const a = supportAt(member, id);
    if (!a || !a.item) return;
    const deflt = a.op.settings.supportBy === 'shaper' ? 'shaper' : 'hand';
    onCommitSupports(a.op.id, a.key, editsWith(a.ref, id, { by: by === deflt ? undefined : by }));
  };
  const removeSupport = (member, id) => {
    const a = supportAt(member, id);
    if (!a || !a.item) return;
    supSel = null;
    onCommitSupports(a.op.id, a.key, editsWith(a.ref, id, { removed: true }));
  };
  function openSupportMenu(d, x, y, touch) {
    const a = supportAt(d.member, d.id);
    if (!a || !a.item) return;
    supSel = { member: d.member, id: d.id }; renderSupports();
    showContextMenu({ x, y, touch, items: [
      { id: 'support-hand', label: hintLabel('supportByHand'), checked: a.item.by === 'hand', onSelect: () => setSupportBy(d.member, d.id, 'hand') },
      { id: 'support-shaper', label: hintLabel('supportByShaper'), checked: a.item.by === 'shaper', onSelect: () => setSupportBy(d.member, d.id, 'shaper') },
      { id: 'support-remove', label: hintLabel('supportRemove'), onSelect: () => removeSupport(d.member, d.id) },
    ] });
  }
  // a press on a support / the grid handle of the open Roughing: true when it took the press
  const supportDown = (e) => {
    const el = e.target && e.target.closest ? e.target.closest('.sk-support.is-editable, .sk-support-grid') : null;
    if (!el || (e.button != null && e.button !== 0 && e.button !== 2)) return false;
    const member = el.getAttribute('data-member'), id = el.getAttribute('data-sup');
    const mode = el.classList.contains('sk-support-grid') ? 'grid' : 'move';
    const a = supportAt(member, id);
    if (!a || (mode !== 'grid' && !a.item)) return false;
    e.stopPropagation(); e.preventDefault();
    const typing = document.activeElement; // the press keeps the browser's focus where it was (preventDefault): a card field typed in is left first, as a press elsewhere does, so the Delete key reaches the support
    if (typing && typing !== document.body && /^(INPUT|TEXTAREA|SELECT)$/.test(typing.tagName || '') && typeof typing.blur === 'function') typing.blur();
    const wp = screenToWorld(svgEl, e.clientX, e.clientY);
    if (mode !== 'grid') supSel = { member, id };
    if (e.button === 2) { renderSupports(); return true; } // a right click: its menu (contextmenu below)
    try { svgEl.setPointerCapture(e.pointerId); } catch (_) {}
    supDrag = { pointerId: e.pointerId, mode, member, opId: a.op.id, key: a.key, id, from: wp, now: wp, item: a.item, origin: a.sup && a.sup.layout.origin, moved: false, touch: e.pointerType === 'touch', menu: false };
    if (supDrag.touch && mode === 'move') supHold.start(e);
    renderSupports();
    return true;
  };
  const supportMove = (e) => {
    const d = supDrag;
    if (!d || e.pointerId !== d.pointerId) return false;
    e.stopPropagation(); e.preventDefault();
    if (d.menu) return true;
    if (d.touch && d.mode === 'move' && supHold.move(e)) return true; // still a hold candidate: nothing moves yet
    const wp = screenToWorld(svgEl, e.clientX, e.clientY);
    if (!wp) return true;
    d.now = wp;
    if (Math.hypot(wp.x - d.from.x, wp.y - d.from.y) > worldTolerance(svgEl, 3)) d.moved = true;
    renderSupports();
    return true;
  };
  const supportUp = (e, commit) => {
    const d = supDrag;
    if (!d || (e && e.pointerId !== d.pointerId)) return false;
    supDrag = null; supHold.cancel();
    try { if (e && svgEl.hasPointerCapture && svgEl.hasPointerCapture(e.pointerId)) svgEl.releasePointerCapture(e.pointerId); } catch (_) {}
    if (commit && d.moved && !d.menu) {
      const op = opById(d.opId), ref = op ? op.geometry.find((r) => r.key === d.key) : null;
      if (op && ref) {
        const { dx, dy } = dragDelta(d);
        if (d.mode === 'grid') onCommitSupportGrid(op.id, { supportX: (Number(op.settings.supportX) || 0) + dx, supportY: (Number(op.settings.supportY) || 0) + dy });
        else { const e0 = (ref.supportEdits || {})[d.id] || {}; onCommitSupports(op.id, d.key, editsWith(ref, d.id, { dx: (Number(e0.dx) || 0) + dx, dy: (Number(e0.dy) || 0) + dy })); }
        return true;
      }
    }
    renderSupports();
    return true;
  };
  const onSupportMenu = (e) => { // a right click on a support of the open Roughing: its menu (a finger's hold opens it itself: supHold)
    const el = e.target && e.target.closest ? e.target.closest('.sk-support.is-editable') : null;
    if (!el || e.pointerType === 'touch') return;
    e.preventDefault();
    openSupportMenu({ member: el.getAttribute('data-member'), id: el.getAttribute('data-sup') }, e.clientX, e.clientY, false);
  };
  const onSupportKey = (e) => { // the Delete shortcut (Delete / Backspace: #ui/shortcuts.js edit.delete): the selected support of the open Roughing goes (not while typing in a field)
    if (!supSel || !activeOp() || !matchesShortcut(e, 'edit.delete')) return;
    const t = e.target, typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''));
    if (typing) return;
    e.preventDefault(); e.stopPropagation();
    removeSupport(supSel.member, supSel.id);
  };
  svgEl.addEventListener('contextmenu', onSupportMenu);
  const renderHandles = () => {
    const k = worldTolerance(svgEl, 1);
    if (tabDrag) {
      const j = tabDrag.point;
      handleG.innerHTML = j ? handleMarkup(tabDrag.id, j, k, ` is-dragging${tabDrag.refused ? ' is-refused' : ''}`, tabDrag.fromAt) : '';
      return;
    }
    let out = '';
    const open = activeOp(); // TASK S2 / 822: a tab handle is dragged in its operation's edit session only
    // TASK 817: at the tabs the open operation's settings make NOW (#core hold-part tabHandles: the outline's own light derivation, read here while the card is
    // open; its paths wait for OK), so they are adjusted before OK
    for (const { it, open: isOpen } of drawnItems()) {
      if (!open || !isOpen || !selection.has(it.key)) continue;
      for (const h of tabHandlesOf(it)) out += handleMarkup(it.id, h.point, k, '', h.at);
    }
    handleG.innerHTML = out;
  };
  const renderDragPreview = () => {
    toolpathG.classList.toggle('is-tab-dragging', Boolean(tabDrag)); // TASK 822: the tabs and strips as they are fade; the dragged layout is drawn on top
    if (tabDrag) {
      let out = '';
      for (const c of tabDrag.previewCuts || []) {
        if (!c.hold) continue;
        if (c.hold.role === 'pass' || c.hold.role === 'stroke') for (const d of c.hold.marks || []) out += `<path class="sk-tab-mark" d="${d}"/>`;
        if (c.hold.role === 'strip') out += `<path class="sk-strip" d="${c.hold.d}"/>`;
        if (c.hold.role === 'stroke') out += `<path class="sk-stroke" d="${c.hold.d}"/>`;
      }
      dragG.innerHTML = out;
      renderHandles();
      return;
    }
    dragG.innerHTML = '';
    renderHandles();
  };
  const renderZoomed = () => { // what a zoom/resize changes (skipped on pure pan when k is unchanged): thinned stepped marks, chips, tab handle size
    const k = worldTolerance(svgEl, 1);
    if (lastZoomK === null || Math.abs(k - lastZoomK) > 1e-9) { renderStepTravel(); renderChips(); renderHandles(); renderSupports(); } // TASK 1122: the supports' hit sizes
  };
  // TASK 455: the depth chip sits ON the tool path (centred on the dashed line) at the point NEAREST THE CURSOR and follows the cursor
  // along it while hovering; selected-but-not-hovered it STAYS at its last spot (a target's first appearance uses the stable
  // default anchor the footprint derivation provides).
  let hoverPt = null;
  const lastChip = new Map();
  const renderChips = () => {
    let out = '';
    for (const { it, look, faint } of drawnItems()) {
      if (faint) continue; // TASK 817: a faint look (the open operation's paths as opened, a stale Preview) has no depth chip
      if (!look.anchor && !(look.toolPaths && look.toolPaths.length)) continue;
      const hov = hovered && targetKey(hovered) === it.key && hoverPt;
      const near = hov ? nearestPointOnPaths(look.toolPaths, hoverPt) : null;
      const pos = near || lastChip.get(it.id) || look.anchor;
      if (!pos) continue;
      lastChip.set(it.id, pos);
      const ck = worldTolerance(svgEl, 1);
      const at = clearOfStartMark(pos, look.startMark, chipParts(look.depth).w, ck);
      out += depthChip(at.x, at.y, look.depth, ck);
    }
    // TASK 472: the Stock loop always carries its label (it is the board): "STOCK <thickness>" just above the loop's top-left corner
    const sk = stockKeyOf();
    if (sk) {
      const spec = resolveTargetKey(parseKey(sk), state, loops, loopPolys);
      const poly = spec && !spec.invalid && spec.outer ? loopPolys[spec.outer] : null;
      if (poly && poly.length >= 3) {
        const x0 = Math.min(...poly.map((p) => p.x)), y0 = Math.min(...poly.map((p) => p.y));
        const t = Number(getPlanRecord(sk).cutDepth), set = getPlanRecord(sk).cutDepth !== 'unset' && Number.isFinite(t);
        const txt = 'STOCK ' + (set ? lengthText(t, { show: 'unit' }) : '(thickness unset)');
        out += `<text class="sk-stock-label" x="${x0}" y="${y0 - 2.5}">${txt}</text>`;
      }
    }
    chipG.innerHTML = out;
  };
  // idle guide lines are the one coloured exception: thin blue
  const shapeIdsOfType = (cutType) => {
    const ids = new Set();
    for (const it of planMemberItems(TICKED)) {
      if (!(it.rec && it.rec.cutType === cutType)) continue;
      const { kind, id } = parseKey(it.key);
      const addLoop = (lid) => { const l = loopById.get(lid); if (l) for (const e of (l.edges || [])) ids.add(e); };
      if (kind === 'loop') addLoop(id);
      else if (kind === 'chain') { const c = chainById.get(id); if (c) for (const sh of (c.shapes || [])) ids.add(sh.id); }
      else if (kind === 'profile') { const v = profileViews.get(id); if (v) { addLoop(v.outerLoopId); for (const h of (v.innerLoopIds || [])) addLoop(h); } }
    }
    return ids;
  };
  const refreshEdgeClasses = () => {
    const guides = shapeIdsOfType('guide'), stocks = shapeIdsOfType('stock'); // TASK 472: the Stock loop is drawn distinctly (warm tan, dashed)
    svgEl.querySelectorAll('[data-shape-id]').forEach((el) => {
      const sid = el.getAttribute('data-shape-id');
      el.classList.toggle('sk-edge-guide', guides.has(sid)); el.classList.toggle('sk-edge-stock', stocks.has(sid));
    });
  };
  // ONE reactive refresh: repaint the look layers (getLook recomputes only the changed target — its sig changed). Wired
  // to every cut-field change AND to hover / selection changes so the look follows the state.
  // TASK 792 (owner turns 2484-2485): every part with LEVELS (an STL's outline, a Fusion part that sends them) shows its height map, always (no toggle), never
  // for a drawn design (no part has levels). TASK 1078 (advisor ruling): read from the PART (its region: regions[key].levels, where the part keeps its model), not
  // from the operations' records, so a relief shows it as soon as it comes in (in no operation). Rebuilt only when the set of levels lists changes (each map is
  // memoised).
  let heightLists = [];
  const renderHeightMap = () => {
    const lists = [];
    for (const key of regionKeys()) { const reg = regionOf(key); if (reg && hasLevels(reg) && !lists.includes(reg.levels)) lists.push(reg.levels); }
    if (lists.length === heightLists.length && lists.every((l, i) => l === heightLists[i])) return;
    heightLists = lists;
    heightG.innerHTML = lists.map((l) => levelsHeightMap(l)).filter(Boolean)
      .map((m) => `<image class="sk-heightmap" href="${m.href}" x="${m.x0}" y="${m.y0}" width="${m.width}" height="${m.height}" preserveAspectRatio="none" pointer-events="none"/>`).join('');
  };
  const refreshLook = () => {
    renderHeightMap();
    renderSelection(); renderCuts(); renderToolpaths(); renderChips(); renderHandles(); renderSupports(); refreshEdgeClasses(); // TASK 1122: + the supports
    // TASK 449: the one-line direction legend shows only while a visible (hovered / selected) cut has a travel direction
    const legend = document.getElementById('prepare-dir-legend');
    if (legend) legend.hidden = !drawnItems().some(({ look }) => look.hasTravel); // TASK 817: a faint look's dashes march too (faintly): the legend explains them
  };

  const renderSelection = () => {
    let out = '';
    // TASK 1162: an OPERATION's own display (its card open, or its list row tapped: rowOpId) lights the loops IN its record: a `loop:` key its own outline, never the derived
    // face's holes (not in the record: another operation may own them). A plain selection (no operation shown: the pick preview) keeps the AREA look (outline + holes).
    const ofOperation = Boolean(activeOp() || rowOpId());
    for (const t of selection.values()) out += targetMarkup(t, 'sk-hl sk-hl-select', !ofOperation);
    selectG.innerHTML = out;
    // TASK 1163 (owner: "the canvas lights the outline only for an outline pick, the area for an area pick"): a picked AREA (no pick: a tap inside, every membership
    // saved before 1163) also shows the area itself as a quiet fill (its outline minus its direct holes), under the edges; a vector (the line tapped) shows its line only
    let area = '';
    for (const t of selection.values()) if (t.pick !== OUTLINE_PICK && (t.kind === 'loop' || t.kind === 'profile')) area += targetMarkup(t, 'sk-hl-area', true);
    areaG.innerHTML = area;
  };
  const renderHover = () => {
    // Show the hover highlight UNLESS that target is already selected (selected style wins — no double-draw).
    const k = hovered ? targetKey(hovered) : null;
    const cut = k ? membersOf(k).length > 0 : false; // TASK S2: a shape in any operation
    hoverG.innerHTML = (hovered && !selection.has(k)) ? targetMarkup(hovered, 'sk-hl ' + (cut ? 'sk-hl-hover-cut' : 'sk-hl-hover')) : '';
    refreshLook();
  };

  const setHover = (t) => {
    const k = t ? targetKey(t) : null, pk = hovered ? targetKey(hovered) : null;
    if (k !== pk) { hovered = t; renderHover(); } // redraw on hover-CHANGE only
  };
  const onWheel = (e) => {
    handlePanZoomWheel(e, svgEl, viewState);
    renderZoomed(); // TASK 731: the chip keeps its screen size across a zoom; TASK 757: the stepped travel marks re-thin
  };
  const finishTabDrag = (e, commit) => {
    if (!tabDrag || (e && e.pointerId !== tabDrag.pointerId)) return false;
    const d = tabDrag;
    tabDrag = null;
    try { if (e && svgEl.hasPointerCapture && svgEl.hasPointerCapture(e.pointerId)) svgEl.releasePointerCapture(e.pointerId); } catch (_) {}
    renderDragPreview();
    if (commit && d.lastGood) onCommitTabs(d.opId, d.key, d.lastGood); // TASK 822: the last place the tab fitted (a refused spot never moves it)
    return true;
  };
  const onMove = (e) => {
    if (supportMove(e)) return; // TASK 1122: a support / the grid of the open Roughing being dragged
    if (tabDrag && e.pointerId === tabDrag.pointerId) {
      e.stopPropagation(); e.preventDefault();
      const wp = screenToWorld(svgEl, e.clientX, e.clientY);
      if (!wp) return;
      // TASK 822: the tab goes to the outline's point nearest the pointer where its gap strips fit; elsewhere the handle shows refused and the tab stays
      const res = holdTabDragAt(tabDrag.loop, effectiveCutRecord(tabDrag.rec), state, tabDrag.fromAt, wp);
      if (res && res.ok) { tabDrag.lastGood = res.at; tabDrag.point = res.point; tabDrag.previewCuts = res.cuts; tabDrag.refused = false; }
      else if (res) { tabDrag.point = res.point; tabDrag.refused = true; }
      renderDragPreview();
      return;
    }
    if (handlePanZoomPointerMove(e, svgEl, viewState)) { renderZoomed(); return; } // a pinch changes the zoom
    const wp = screenToWorld(svgEl, e.clientX, e.clientY);
    if (!wp) return;
    hoverPt = wp;
    setHover(resolveTarget(wp));
    if (hovered) renderChips(); // the chip follows the cursor along the path
  };
  const onLeave = () => { if (!tabDrag) { hoverPt = null; setHover(null); } };
  // TASK 810: a Roughing boundary PICK (prepare-stage.js): the next press on a closed shape (a loop or a combined profile) is handed to onPick as its plan key and the
  // selection stays as it is; a press on nothing or on an open path, Esc, or stopBoundaryPick() cancels. Either way onEnd is told once.
  let boundaryPick = null;
  const onPickKey = (e) => { if (boundaryPick && e.key === 'Escape') { e.preventDefault(); endBoundaryPick(); } };
  function endBoundaryPick() {
    if (!boundaryPick) return;
    const { onEnd } = boundaryPick;
    boundaryPick = null;
    svgEl.classList.remove('is-picking');
    document.removeEventListener('keydown', onPickKey, true);
    onEnd();
  }
  const onDown = (e) => {
    if (boundaryPick && (e.button == null || e.button === 0)) { // TASK 810: the pick takes this press
      const wp = screenToWorld(svgEl, e.clientX, e.clientY);
      const t = wp ? resolveTarget(wp) : null;
      const pick = boundaryPick;
      e.stopPropagation(); e.preventDefault();
      const a = t && t.pick === OUTLINE_PICK ? t.area : t; // TASK 1163: a Roughing's boundary is a closed shape's area, wherever it is tapped (as before)
      if (a && (a.kind === 'loop' || a.kind === 'profile')) pick.onPick(targetKey(a));
      else if (t && pick.onRefuse) pick.onRefuse(t); // TASK S2: an open line: the card's line says why
      endBoundaryPick();
      return;
    }
    if (supportDown(e)) return; // TASK 1122: a support of the open Roughing (select / move / its menu), the grid's handle: never a pan
    if (supSel && (e.button == null || e.button === 0)) { supSel = null; renderSupports(); } // a press elsewhere: no support selected
    // TASK 822: dragging a tab handle of the open operation slides the tab along the outline and NEVER pans the view (mouse or touch)
    const handleEl = e.target && e.target.closest ? e.target.closest('.sk-lead-handle') : null;
    if (handleEl && (e.button == null || e.button === 0)) {
      const id = handleEl.getAttribute('data-lead-key'); // TASK S2: '<op id>|<geometry key>'
      const bar = id ? id.indexOf('|') : -1, opId = bar > 0 ? id.slice(0, bar) : null, key = bar > 0 ? id.slice(bar + 1) : null;
      const op = opId ? opById(opId) : null, ref = op ? op.geometry.find((r) => r.key === key) : null;
      const pl = ref ? profileLoopsForTarget(targetOf(key, ref)) : null; // TASK 1163: a vector's own loop
      const rec = ref ? recordOf(op, ref) : null;
      const tabAt = handleEl.getAttribute('data-tab-at'); // TASK 822: a tab's handle (its centre, a perimeter fraction)
      if (pl && pl.outer && rec && tabAt != null) {
        e.stopPropagation(); e.preventDefault();
        try { svgEl.setPointerCapture(e.pointerId); } catch (_) {}
        const h = tabHandles(pl.outer, effectiveCutRecord(rec), state).find((x) => String(x.at) === tabAt);
        const here = h ? holdTabDragAt(pl.outer, effectiveCutRecord(rec), state, Number(tabAt), h.point) : null; // the layout as it is: drawn until the tab is moved (a refused spot keeps showing it)
        tabDrag = { pointerId: e.pointerId, id, opId, key, rec, loop: pl.outer, fromAt: Number(tabAt), point: h ? h.point : screenToWorld(svgEl, e.clientX, e.clientY), lastGood: null, previewCuts: here ? here.cuts : null, refused: false };
        renderDragPreview();
        return;
      }
    }
    // Two-finger touch pinch or middle-button drag: always pan/zoom
    if (e.pointerType === 'touch' && handlePanZoomPointerDown(e, svgEl, viewState)) {
      return;
    }
    if (e.button === 1) {
      handlePanZoomPointerDown(e, svgEl, viewState);
      return;
    }
    const wp = screenToWorld(svgEl, e.clientX, e.clientY);
    const t = wp ? resolveTarget(wp) : null;
    const op = activeOp(); // TASK S2: the open operation (see `active` above): a shape goes in / out (the stage's session edit, then syncActive); a press on nothing pans
    if (op) {
      if (t) onToggleShape(op.id, t); else handlePanZoomPointerDown(e, svgEl, viewState);
      return;
    }
    if (e.shiftKey) {
      if (t) {
        const k = targetKey(t);
        if (selection.has(k)) selection.delete(k);
        else selection.set(k, t);
      }
    } else {
      selection.clear();
      if (t) {
        selection.set(targetKey(t), t);
      } else {
        // Click empty canvas: cleared selection and initiate empty-canvas pan drag
        handlePanZoomPointerDown(e, svgEl, viewState);
      }
    }
    onSelectionChange(t || selectedTarget()); // notify the cut panel (last clicked target, or selected target | null); TASK 1132: BEFORE the redraw (the stage drops the tapped row there: the canvas then shows every operation of the shape)
    renderSelection(); renderHover();        // (renderHover also repaints the look layers) redraw on selection-CHANGE; refresh hover (a now-selected profile drops its hover)
  };
  const onUp = (e) => {
    if (supportUp(e, true)) return; // TASK 1122
    if (finishTabDrag(e, true)) return;
    handlePanZoomPointerUp(e, svgEl, viewState);
  };
  const onCancel = (e) => {
    if (supportUp(e, false)) return; // TASK 1122
    if (finishTabDrag(e, false)) return;
    handlePanZoomPointerUp(e, svgEl, viewState);
  };
  svgEl.addEventListener('wheel', onWheel, { passive: false });
  svgEl.addEventListener('pointermove', onMove);
  svgEl.addEventListener('pointerleave', onLeave);
  svgEl.addEventListener('pointerdown', onDown);
  svgEl.addEventListener('pointerup', onUp);
  svgEl.addEventListener('pointercancel', onCancel);

  const selectedTarget = () => {
    let last = null;
    for (const v of selection.values()) last = v;
    return last;
  };
  const selectedTargets = () => [...selection.values()];
  // TASK 605: a document tab keeps its Prepare selection and view aside while another tab shows (prepare-session.js); these put them back on a fresh mount.
  const setSelection = (targets) => {
    selection.clear();
    for (const t of targets) selection.set(targetKey(t), t);
    renderSelection(); renderHover();
    onSelectionChange(selectedTarget());
  };
  const setView = (v) => { Object.assign(view, v); updateViewBox(svgEl, view); renderZoomed(); };
  // TASK S2: an open operation shows on the canvas (its cursor: a click adds / takes out a shape) and listens for Esc (= Cancel) while it is open
  let escOn = false;
  const onOpenKey = (e) => { if (e.key === 'Escape' && active && !boundaryPick && !e.defaultPrevented) { // (Esc of a boundary Pick cancels the pick only)
    e.preventDefault(); opts.onEscape && opts.onEscape(); } };
  function showOpen(on) {
    if (on === escOn) return;
    escOn = on;
    svgEl.classList.toggle('is-adding', on);
    if (on) document.addEventListener('keydown', onOpenKey, true); else document.removeEventListener('keydown', onOpenKey, true);
    if (on) document.addEventListener('keydown', onSupportKey, true); else document.removeEventListener('keydown', onSupportKey, true); // TASK 1122: a selected support's Delete, while an operation is open
  }
  // TASK S2: the ACTIVE operation (see `active` above): its shapes are the selection; syncActive() after any store change (an edit, an undo) re-reads it (gone: none)
  const syncActive = () => {
    const op = activeOp();
    if (op) {
      selection.clear();
      for (const r of op.geometry) selection.set(r.key, targetOf(r.key, r)); // TASK 1163: with its pick (a vector lights its line only)
    }
    showOpen(Boolean(op));
    renderSelection(); renderHover();
  };
  // TASK 817: opening keeps each membership's signature as it is now (its paths as opened, drawn faint while it is open); closing drops them and the Preview
  const openOp = (opId) => {
    active = opById(opId) ? { opId } : null;
    openSigs.clear(); preview = null;
    if (active) { const ctx = viewCtx(); for (const it of planMemberItems()) if (it.opId === opId) openSigs.set(it.id, pathsSigOf(it.planKey, it.rec, ctx)); }
    syncActive();
  };
  const closeOp = () => { active = null; openSigs.clear(); preview = null; showOpen(false); };

  // TASK S2 / 1115: a shape's words in the operation card's list: what it is (its source, else its form), its name, its size in the document unit (shape-words.js: ONE table)
  function shapeLabel(key) {
    const t = parseKey(key);
    let shapes = [], polygon = null, length = null;
    if (t.kind === 'chain') {
      const c = chainById.get(t.id);
      if (c) {
        shapes = (c.shapes || []).map((sh) => shapeById.get(sh.id)).filter(Boolean);
        const ids = new Set(shapes.map((sh) => sh.id));
        length = edgeHits.filter((h) => ids.has(h.id)).reduce((sum, h) => sum + (h.kind === 'seg' ? Math.hypot(h.b.x - h.a.x, h.b.y - h.a.y) : h.samples.reduce((n, q, i) => (i ? n + Math.hypot(q.x - h.samples[i - 1].x, q.y - h.samples[i - 1].y) : n), 0)), 0);
      }
    } else {
      const pl = profileLoopsForTarget(t);
      if (pl) { polygon = pl.outer.polygon; shapes = pl.outer.edges.map((id) => shapeById.get(id)).filter(Boolean); }
    }
    return describeShape({ kind: t.kind, shapes, polygon, length, state, selections: getSelections(), stlSourceOf }, { fmt: (mm) => lengthText(mm, { show: 'field' }), unit: docUnit() });
  }
  // the facts the card shows of one membership (`key` in `op`; no key: the operation's own settings, an empty operation)
  const factsOf = (op, key) => {
    const ref = key ? op.geometry.find((r) => r.key === key) : null;
    if (!ref) return { kind: null, record: { cutType: op.type, ...op.settings }, hold: null, clearing: null, levels: false, partDepth: null, walls: null };
    const pk = planKeyOf(op, ref), rec = recordOf(op, ref), own = ownedNow().set, e = frameEntry(pk, rec), contour = op.type === CONTOUR_TYPE; // TASK 1111: the card's facts of the entry whatever its bit (its derivations gate themselves: resolveEntry)
    const hold = holdSummary(pk, rec, state, loops, loopPolys, own);
    // TASK 817: the clearing summary reads the GENERATED paths of these very settings (a peek: the open operation's edits are generated on OK or by its Preview): the
    // Tool row's line under a V-bit / ball nose pocket (cut-panel.js bitNote). TASK 1153: the card has no notes section any more (a refusal is said on the operation's row)
    const peek = { ctx: viewCtx(), request: false };
    const clearSum = clearingSummary(pk, rec, state, loops, loopPolys, own, peek);
    const sup = op.type === 'roughing' && supportShapeOf(rec) ? supportsOfMember(pk, rec, state, loops, loopPolys, own) : null; // TASK 1122: its supports (the canvas's layout)
    const d = e ? (contour ? e.rec.baseDepth : e.rec.cutDepth) : null;
    let clearAvail;
    const getClearingAvail = () => (clearAvail !== undefined ? clearAvail : (clearAvail = clearingAvailability(pk, rec, state, loops, loopPolys)));
    return { kind: parseKey(ref.key).kind, record: rec, hold, clearing: getClearingAvail, clearingSum: clearSum,
      levels: Boolean(e && hasLevels(e.rec)), partDepth: Number(d) > 0 ? Number(d) : null, // TASK 809: it (a Contour: its part) cuts a part's levels; TASK 810: the part's depth
      walls: contour && e ? { shown: Boolean(e.rec.slope) && !hasLevels(e.rec), value: wallsOf(e.rec), defaultId: wallsDefault(e.rec) } : null, // TASK 810: a Contour's walls; TASK 1153 (d): no row on a relief (fixed at its default, All; a stored choice is kept)
      supportBy: sup ? { hand: sup.layout.items.filter((x) => x.by === 'hand').length, shaper: sup.layout.items.filter((x) => x.by === 'shaper').length } : null, // TASK 1122: its supports by kind (the Cut off shortcut in effect)
      supportEdited: sup ? sup.layout.items.filter((x) => x.edited.moved).length + sup.layout.removed.length : 0 }; // TASK 1122: how many supports are moved or removed (what Reset puts back; TASK 1125: none has a size of its own)
  };
  const chipResizeObs = typeof ResizeObserver === 'function' ? new ResizeObserver(() => renderZoomed()) : null; // TASK 731: a resize changes world-per-px
  if (chipResizeObs) chipResizeObs.observe(svgEl);

  refreshLook(); // paint the persisted cut plan — flat tint + tool-aware look
  const unsubDocUnit = SettingsManager && SettingsManager.subscribe
    ? SettingsManager.subscribe((key) => { if (key === null || key === 'DOC_UNIT' || isPrecisionKey(key)) refreshLook(); }) // TASK 825 (V3): key null = a reset or a load: any setting, the unit too, may have changed
    : null;

  return {
    loops, selection, resolveTarget, selectedTarget, selectedTargets, profileLoopsForTarget, setSelection, setView,
    view, viewState,
    recordFor: (t) => (t ? getCutRecord(targetKey(t)) : null), // a shape's record in its first operation (else a fresh one)
    // TASK S2: the active operation and its Add shapes mode; the facts and the shapes' words the card shows
    activeOp, openOp, closeOp, syncActive,
    setPreview: (p) => { preview = p; refreshLook(); }, // TASK 817: the open operation's Preview ({ sigs: Map(membership id -> signature) }, or null)
    /** TASK 1126: the Mesh card's pending change drawn over everything (stl-import.js previewOf: { paths: [[[x, y]...]...] in world units, box }), or null (none). */
    setMeshPreview(p) {
      meshPreviewG.replaceChildren(...(p ? p.paths : []).map((pts) => {
        const el = document.createElementNS(SVG_NS, 'path');
        el.setAttribute('class', 'sk-mesh-preview' + (p.box ? ' sk-mesh-preview-box' : ''));
        el.setAttribute('d', pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(''));
        return el;
      }));
    },
    pathsContext: () => viewCtx(), // TASK 817: this view's reading pass (the stage's Preview asks for the open operation's paths in it)
    openSignatures: () => [...openSigs.values()].filter(Boolean), // TASK 817: the open operation's paths as it was opened (kept while it is open)
    factsOf, shapeLabel,
    hoverKey: (key) => { hoverPt = null; setHover(key ? parseKey(key) : null); }, // TASK S2: the card's shape row under the pointer shows its shape on the canvas
    startBoundaryPick({ onPick, onRefuse = null, onEnd = () => {} }) { // TASK 810: see boundaryPick above
      endBoundaryPick();
      boundaryPick = { onPick, onRefuse, onEnd };
      svgEl.classList.add('is-picking');
      document.addEventListener('keydown', onPickKey, true);
    },
    stopBoundaryPick: () => endBoundaryPick(),
    refreshLook, // TASK 463: repaint after an undo/redo restored the cut plan
    /** TASK S2: set a field of the ACTIVE operation (every one of its shapes), with the remembered-defaults rules of before (a field's last value is the next
     *  operation's start; a pattern / Hold part turned on without its own values takes the last ones). Returns the operation, or null (none active, or
     *  the Morphed spiral where one of its shapes cannot take it: never a silent fallback). */
    setOpField(field, value) {
      const op = activeOp();
      if (!op) return null;
      const contour = op.type === CONTOUR_TYPE;
      if (field === 'stepDepth' && !contour) value = rememberStepDepth(value); // TASK 714: the next Roughing starts from it; a Contour's fine step is its own (rememberContour)
      if (field === 'adaptiveSteps') value = rememberAdaptiveSteps(value); // TASK 717
      if (field === 'stepDeviation') value = rememberStepDeviation(value);
      if (field === 'tabCount') value = rememberTabCount(value); // TASK 742
      if (field === 'tabWidth') value = rememberTabWidth(value);
      if (field === 'holdThickness') value = rememberHoldThickness(value);
      if (field === 'stepover') value = rememberStepover(value); // TASK 745
      if (field === 'loop') value = rememberLoop(value); // TASK 750
      if (field === 'bitId') rememberBit(op.type, value); // TASK 1111: the next new operation of its kind (a Roughing, a Contour, a 2D type) starts with this bit
      if (contour) rememberContour(field, value); // TASK 792: the next Contour starts from this one's step
      const r = op.settings, patch = {};
      if (field === 'clearing' && value !== 'freehand') { // TASK 745: the Morphed spiral only where every shape can take it; a computed pattern without its own values takes the last ones
        if (value === 'morphed' && op.geometry.some((ref) => { const av = clearingAvailability(ref.key, recordOf(op, ref), state, loops, loopPolys); return !av || av.morphed; })) return null;
        if (!(Number(r.stepover) > 0)) patch.stepover = lastStepover();
        const fixed = pocketFixed(); // TASK 1153 (e): no Finish allowance / Raster angle rows: a new pattern takes the fixed values (a stored one is kept)
        if (!(r.finishAllowance != null && Number(r.finishAllowance) >= 0)) patch.finishAllowance = fixed.finishAllowance;
        if (typeof r.loop !== 'boolean') patch.loop = lastLoop(); // TASK 750
        if (r.rasterAngle !== 'auto' && (!Number.isFinite(Number(r.rasterAngle)) || r.rasterAngle === null)) patch.rasterAngle = fixed.rasterAngle;
      }
      if (field === 'holdPart' && value !== 'off') { // TASK 742: Tabs / Onion skin without its own values take the last ones set (or the unit's defaults)
        if (!(r.tabCount === 'auto' || Number(r.tabCount) >= 1)) patch.tabCount = lastTabCount();
        if (!(Number(r.tabWidth) > 0)) patch.tabWidth = lastTabWidth();
        if (!(Number(r.holdThickness) > 0)) patch.holdThickness = lastHoldThickness();
      }
      if (field === 'supports' && supportShapeOf({ supports: value })) { // TASK 1122: Supports turned on without its own numbers: the document unit's defaults
        const u = docUnit();
        if (!(Number(r.columnDia) > 0)) patch.columnDia = supportSizeDefault(u);
        if (!(Number(r.ribWidth) > 0)) patch.ribWidth = supportSizeDefault(u);
        if (!(Number(r.supportSpacingX) > 0)) patch.supportSpacingX = supportSpacingDefault(u, { ...r, supports: value });
        if (!(Number(r.supportSpacingY) > 0)) patch.supportSpacingY = supportSpacingDefault(u, { ...r, supports: value });
      }
      setOpFields(op, { ...patch, [field]: value }, state);
      if (field === 'supportBy') for (const ref of op.geometry) { // TASK 1122: All by hand / All with the Shaper: every support of every part (each one's own choice cleared)
        if (!ref.supportEdits) continue;
        const edits = Object.fromEntries(Object.entries(ref.supportEdits).map(([id, e]) => { const { by, ...rest } = e; return [id, rest]; }).filter(([, e]) => Object.keys(e).length)); // eslint-disable-line no-unused-vars
        setRefSupportEdits(ref, Object.keys(edits).length ? edits : undefined);
      }
      refreshLook();
      return op;
    },
    /** TASK 1122: Reset supports: every support of the ACTIVE Roughing back on its grid (moved and removed ones too; TASK 1125: every one has the grid's size); how each is cut off is
     *  kept. Returns the operation, or null (none active). */
    resetSupports() {
      const op = activeOp();
      if (!op) return null;
      supSel = null;
      for (const ref of op.geometry) {
        if (!ref.supportEdits) continue;
        const edits = Object.fromEntries(Object.entries(ref.supportEdits).filter(([, e]) => e.by).map(([id, e]) => [id, { by: e.by }]));
        setShapeSupportEdits(op, ref.key, edits, state);
      }
      refreshLook();
      return op;
    },
    destroy() {
      endBoundaryPick(); // TASK 810: a pick does not outlive its view
      showOpen(false); // TASK S2: its Esc listener
      if (unsubDocUnit) unsubDocUnit();
      if (chipResizeObs) chipResizeObs.disconnect();
      svgEl.removeEventListener('wheel', onWheel);
      svgEl.removeEventListener('pointermove', onMove);
      svgEl.removeEventListener('pointerleave', onLeave);
      svgEl.removeEventListener('pointerdown', onDown);
      svgEl.removeEventListener('pointerup', onUp);
      svgEl.removeEventListener('pointercancel', onCancel);
      svgEl.removeEventListener('contextmenu', onSupportMenu); // TASK 1122 (its Delete listener goes with showOpen(false) above)
      supHold.cancel();
    },
  };
}
