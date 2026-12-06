// packages/core/supports.js — TASK 1122 (owner 2026-12-05: "a column support system for 3d carving, grid of columns to support shaper while carving, we cut out by
// hand after" -> "custom grid in form, allow override per column, allow to move the whole grid as a whole" -> "column is a tab in roughing in my mind" -> "I'd also
// make a grid line support"): SUPPORTS of a relief's ROUGHING. The Origin is handheld and rests its base on the work; carving a relief removes the surface it stands
// on. A support = material left UNCUT at the board's full height across the carved area, so the base keeps resting on wood; the user cuts it off by hand afterwards
// (or lets the Roughing cut it last, "With the Shaper"). PURE (no DOM). The layout only: the cut is #core/stepped-cut.js's (supportedLevelsFor: the supports join the
// part's material in its levels, the ONE place every Roughing / Contour level is read from).
//
// THE MODEL (one support model, two declared SHAPES: SUPPORTS.shapes, as HOLD_PART declares its modes). Record fields of the Roughing (its settings, saved with it):
//   supports        'columns' | 'lines' (anything else = Off: nothing made, the Roughing as before byte for byte)
//   columnDia       a column's diameter (base mm)            ribWidth   a rib's width (base mm)
//   supportSpacingX / supportSpacingY   the grid's spacing (base mm): columns every X across and Y down; ribs along Y every X, ribs along X every Y
//   supportDir      Lines only: 'x' (ribs along X) | 'y' (ribs along Y) | 'both' (a crossed grid; where two ribs cross they are one piece of material)
//   supportX / supportY   the GRID POSITION (base mm): the grid's origin from the CENTRE of the part's outline (its silhouette's bounding box), so the grid follows the
//                   part; a column (a crossing of ribs) stands at it by default
//   supportRot      TASK 1125: the GRID ANGLE (degrees, counter-clockwise on the screen, as the Design tab's typed angle; 0 = not turned): the whole grid turned about the
//                   GRID POSITION (the point above: the part's centre + supportX / supportY). That point is the pivot because it is the one point of the grid that never
//                   depends on which supports exist (the bounding box of the supports made changes as the grid turns: they are clipped to the work area), so turning the
//                   grid twice by 15 deg = once by 30, and moving the grid moves its pivot with it (a rigid move). The canvas draws the supports' box centred on it.
//   supportBy       'hand' | 'shaper': how every support goes unless its own edit says (the card's "All by hand" / "All with the Shaper" set it and clear the edits' own)
//   supportFile     true = the Roughing's Shaper-cut support passes written as their OWN file (the export's Split into files machinery, apps/shaper split-files.js)
// and on the membership (the part in that Roughing: the operations store's geometry ref, as a hold's dragged tabs), `supportEdits` = the PER-SUPPORT EDITS keyed by the
// support's GRID ID: a column 'c:<i>,<j>' (i across, j down, counted from the grid position), a rib along X 'x:<j>', along Y 'y:<i>':
//   { dx, dy (base mm: moved from its grid place), size (its own diameter / width), removed: true, by: 'hand' | 'shaper', rot (TASK 1125: a rib's own angle, degrees
//   counter-clockwise about its own centre; 0 = along its grid direction) }. TASK 1125: an edit is RELATIVE TO ITS GRID PLACE in the grid's own frame (dx along the grid's X,
//   dy along its Y, rot added to the grid's angle), so a turned grid turns every edited support with it. A rib takes dx AND dy: its CENTRE (the pivot of its own turn) is
//   where it crosses the grid's centre line (an X rib: at the grid position's x; a Y rib: its y), moved by its edit. A rib still SPANS THE WHOLE WORK AREA at its angle
//   (an endless strip through its centre, clipped to W): moved along itself it slides on its own line (its material the same; its centre, so its handles and the pivot of
//   its turn, go with it). A column is round: an edit's rot means nothing for it (not read).
// THE RULE OF A CHANGED GRID: an edit stays with its grid id, so a changed spacing or a moved grid carries every edited support with its grid place (its offset kept);
// an edit whose support ends up wholly outside the work area is not made (supportLayout's `unused`: the card says how many), and stays stored: a grid set back brings it back.
//
// WHICH SUPPORTS EXIST: the grid covers the Roughing's WORK AREA W (its boundary grown, #core stepped-cut roughingWorkArea: by default the silhouette grown by the bit
// margin). A column whose circle lies wholly outside W is not made; a rib runs across the whole of W (at its angle), clipped to it (a rib that does not reach W is not made). Supports may
// stand on the part's own detail (owner: allowed; the user moves or removes them).
import { regionsFromRings, intersectRegions, unionRegions, diffRegions, regionsArea } from './plot/clip.js';

const freeze = Object.freeze;
/** THE ORIGIN'S BASE (declared ONCE: the default spacing is derived from it). Shaper publishes NO base size: the specs, the manual, support and the forums give only the
 *  whole tool (339 W x 227 D x 306 H mm) and "the surface should be at least as large as Origin's entire base" (support.shapertools.com, common error messages;
 *  docs/ORIGIN-MANUAL.md: "The whole base must sit on one flat surface at least as big as the base"). The owner: "about 8x8 in" (2026-12-05; his exact measurement is
 *  pending: change THIS number when it arrives). */
export const ORIGIN_BASE = freeze({ widthMm: 8 * 25.4, depthMm: 8 * 25.4 });

/** THE SUPPORTS declaration: the shapes (record field `supports`), how each goes (`supportBy` / an edit's `by`), the ribs' directions (`supportDir`), the default size by
 *  document unit family (a column's diameter, a rib's width: 1/2 in, 12 mm) and the spacing's rounding (the default spacing is ORIGIN_BASE's rule below, rounded DOWN to
 *  the unit's round step: 1/4 in, 10 mm). chordTolMm: a column's circle sampled at this sagitta; sliverMm2: a support's piece in the work area smaller than this is none. */
export const SUPPORTS = freeze({
  shapes: freeze([freeze({ id: 'off', label: 'Off' }), freeze({ id: 'columns', label: 'Columns' }), freeze({ id: 'lines', label: 'Lines' })]),
  by: freeze([freeze({ id: 'hand', label: 'By hand' }), freeze({ id: 'shaper', label: 'With the Shaper' })]),
  dirs: freeze([freeze({ id: 'x', label: 'Along X' }), freeze({ id: 'y', label: 'Along Y' }), freeze({ id: 'both', label: 'Both' })]),
  defaultBy: 'hand', defaultDir: 'both',
  size: freeze({ mm: 12, in: 12.7 }),
  spacingStep: freeze({ mm: 10, in: 25.4 / 4 }),
  chordTolMm: 0.05,
  sliverMm2: 0.01,
});
const family = (unit) => (unit === 'in' ? 'in' : 'mm');
/** THE DEFAULT SPACING (base mm) for a document unit: HALF the base's smaller side, rounded DOWN to the unit's step. The rule: the base's inscribed circle (its smaller side,
 *  whatever way the Origin is turned) holds at least TWO support centres / crosses at least two ribs wherever it sits: the worst place for a square grid of spacing s is
 *  centred on a support (the next ones s away), so the circle's radius must reach s: s <= side / 2. 8 in: 4 in (101.6 mm); in mm: 100 mm. */
export function supportSpacingDefault(unit) {
  const step = SUPPORTS.spacingStep[family(unit)], half = Math.min(ORIGIN_BASE.widthMm, ORIGIN_BASE.depthMm) / 2;
  return Math.floor(half / step + 1e-9) * step;
}
/** The default size (base mm) of a column's diameter / a rib's width for a document unit. */
export const supportSizeDefault = (unit) => SUPPORTS.size[family(unit)];
/** Whether a record has supports: its shape ('columns' | 'lines') or null (Off). */
export const supportShapeOf = (rec) => (rec && (rec.supports === 'columns' || rec.supports === 'lines') ? rec.supports : null);
const pos = (v, d) => (Number(v) > 0 ? Number(v) : d);
const num = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : 0);
const byOf = (v) => (v === 'shaper' || v === 'hand' ? v : null);
const r6 = (v) => Math.round(v * 1e6) / 1e6;
/** TASK 1125: an angle (degrees) as the GRID keeps it: (-180, 180]. */
export const gridAngle = (deg) => { const a = r6(num(deg) - 360 * Math.round(num(deg) / 360)); return a === -180 ? 180 : a || 0; };
/** TASK 1125: an angle (degrees) as a RIB keeps it: (-90, 90] (a strip turned by 180 deg is the same strip). */
export const ribAngle = (deg) => { const a = r6(num(deg) - 180 * Math.round(num(deg) / 180)); return a === -90 ? 90 : a || 0; };
// cos / sin of an angle in degrees, EXACT at the quarter turns (a grid turned by 90 deg puts its supports exactly where another grid's are)
const cosSin = (deg) => {
  const q = deg / 90;
  if (Number.isInteger(q)) return [[1, 0], [0, 1], [-1, 0], [0, -1]][((q % 4) + 4) % 4];
  const t = (deg * Math.PI) / 180;
  return [Math.cos(t), Math.sin(t)];
};
/** TASK 1125: point p turned by `deg` (counter-clockwise on the screen: the world is y down) about point o. deg 0: p itself. */
export function turnAbout(o, deg, p) {
  if (!deg) return p;
  const [c, s] = cosSin(deg), dx = p.x - o.x, dy = p.y - o.y;
  return { x: o.x + c * dx + s * dy, y: o.y - s * dx + c * dy };
}
/** TASK 1125: the unit direction of a rib of grid axis 'x' (along X) | 'y' (along Y) turned by `deg` (its angle on the work). */
export function ribDirection(axis, deg) {
  const [c, s] = cosSin(deg);
  return axis === 'x' ? { x: c, y: s ? -s : 0 } : { x: s, y: c };
}
/** A record's support SPEC, or null (Off): { shape, size, sx, sy, dir, x, y, rot, by, file, edits }. A number not set reads its declared default (mm family: the app writes the
 *  document unit's defaults when Supports is turned on). */
export function supportsOf(rec) {
  const shape = supportShapeOf(rec);
  if (!shape) return null;
  const sp = supportSpacingDefault('mm');
  return {
    shape,
    size: pos(shape === 'columns' ? rec.columnDia : rec.ribWidth, supportSizeDefault('mm')),
    sx: pos(rec.supportSpacingX, sp), sy: pos(rec.supportSpacingY, sp),
    dir: SUPPORTS.dirs.some((d) => d.id === rec.supportDir) ? rec.supportDir : SUPPORTS.defaultDir,
    x: num(rec.supportX), y: num(rec.supportY),
    rot: gridAngle(rec.supportRot), // TASK 1125: the grid's angle
    by: byOf(rec.supportBy) || SUPPORTS.defaultBy,
    file: rec.supportFile === true,
    edits: rec.supportEdits && typeof rec.supportEdits === 'object' ? rec.supportEdits : {},
  };
}

const boxOfRegions = (regions) => {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const g of regions) for (const q of g.outer) { if (q[0] < b[0]) b[0] = q[0]; if (q[1] < b[1]) b[1] = q[1]; if (q[0] > b[2]) b[2] = q[0]; if (q[1] > b[3]) b[3] = q[1]; }
  return b;
};
/** The anchor of a part's grid: the centre of its outline's bounding box (world mm). */
export function supportAnchor(partOuter) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of partOuter) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
}
/** A column's circle as a closed ring [[x, y], ...] (sampled at SUPPORTS.chordTolMm). */
export function columnRing(cx, cy, dia) {
  const r = dia / 2, n = Math.max(16, Math.ceil(Math.PI / Math.acos(Math.max(-1, 1 - SUPPORTS.chordTolMm / Math.max(r, SUPPORTS.chordTolMm)))));
  const ring = [];
  for (let k = 0; k < n; k++) { const t = (2 * Math.PI * k) / n; ring.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]); }
  ring.push(ring[0].slice());
  return ring;
}
const rectRing = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
const parseId = (id) => {
  let m = /^c:(-?\d+),(-?\d+)$/.exec(id);
  if (m) return { kind: 'column', i: Number(m[1]), j: Number(m[2]) };
  m = /^([xy]):(-?\d+)$/.exec(id);
  return m ? { kind: 'rib', axis: m[1], n: Number(m[2]) } : null;
};
/** A support's grid id: a column 'c:<i>,<j>'; a rib along X 'x:<j>', along Y 'y:<i>'. */
export const supportId = (s) => (s.kind === 'column' ? `c:${s.i},${s.j}` : `${s.axis}:${s.n}`);

/** TASK 1125: THE material of a rib (the one place a rib's strip is made: the layout and the canvas's live preview of a dragged rib): the strip of width `size` through
 *  its centre `P` along its grid axis turned by `deg` (its angle on the work), endless, clipped to the work area W (regions). A rib square to the axes (along X or Y on
 *  the work) is the band across W's box (TASK 1122's, exactly). */
export function ribRegions(axis, P, deg, size, W) {
  const [x0, y0, x1, y1] = boxOfRegions(W), h = size / 2, u = ribDirection(axis, deg);
  let ring;
  if (u.y === 0) ring = rectRing(x0 - 1, P.y - h, x1 + 1, P.y + h);
  else if (u.x === 0) ring = rectRing(P.x - h, y0 - 1, P.x + h, y1 + 1);
  else {
    const L = 2 + 2 * Math.max(...[[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => Math.hypot(x - P.x, y - P.y))); // reaches past W wherever its centre is
    const n = { x: -u.y, y: u.x }, at = (a, b) => [P.x + u.x * a + n.x * b, P.y + u.y * a + n.y * b];
    ring = [at(-L / 2, -h), at(L / 2, -h), at(L / 2, h), at(-L / 2, h), at(-L / 2, -h)];
  }
  return intersectRegions(regionsFromRings([ring], 'nonzero'), W);
}
/** TASK 1125: a layout item's CENTRE (world mm): a column's centre; a rib's (the pivot of its own turn: its cx / cy, a null one = the grid position's). */
export const supportCentre = (layout, s) => ({ x: s.cx ?? layout.origin.x, y: s.cy ?? layout.origin.y });

/**
 * supportLayout(spec, anchor, W) -> { items, removed, unused, origin } — the supports of a spec (supportsOf) on a part whose grid anchor is `anchor` (supportAnchor) over the
 * work area W (regions). items = the supports MADE, in grid order: [{ id, kind: 'column' | 'rib', axis (a rib: its grid family, 'x' along the grid's X | 'y' along its
 * Y), by, size, cx, cy (a column's centre; a rib's centre: TASK 1122's centre line, cy for 'x', cx for 'y', and the coordinate along it null while it is the grid position's:
 * supportCentre), rot (TASK 1125: a turned rib's angle on the work, degrees (-90, 90]: the grid's + its own; absent = 0), regions (its material: a column's whole circle; a
 * rib clipped to W), edited ({ moved (moved or turned), sized, by } of its own edit) }]. removed = the ids of the supports removed by an edit (still in the grid's reach); unused = the ids of edits whose support is not made (wholly outside W).
 */
export function supportLayout(spec, anchor, W) {
  const empty = { items: [], removed: [], unused: [], origin: null };
  if (!spec || !Array.isArray(W) || !W.length) return empty;
  const O = { x: anchor.x + spec.x, y: anchor.y + spec.y };
  const g = spec.rot || 0; // TASK 1125: the grid's angle: the grid's places are made square (TASK 1122's), then turned about O
  // the work area's box in the grid's own (square) frame: W's box turned back about O (the grid ids that can reach W)
  const [x0, y0, x1, y1] = g ? boxOfRegions([{ outer: (() => { const b = boxOfRegions(W); return [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(([x, y]) => { const q = turnAbout(O, -g, { x, y }); return [q.x, q.y]; }); })() }]) : boxOfRegions(W);
  const half = spec.size / 2;
  const range = (lo, hi, o, s) => { const out = []; for (let n = Math.ceil((lo - o) / s - 1e-9); n <= Math.floor((hi - o) / s + 1e-9); n++) out.push(n); return out; };
  const ids = [];
  if (spec.shape === 'columns') {
    const is = range(x0 - half, x1 + half, O.x, spec.sx), js = range(y0 - half, y1 + half, O.y, spec.sy);
    for (const j of js) for (const i of is) ids.push(`c:${i},${j}`);
  } else {
    if (spec.dir !== 'y') for (const j of range(y0 - half, y1 + half, O.y, spec.sy)) ids.push(`x:${j}`);
    if (spec.dir !== 'x') for (const i of range(x0 - half, x1 + half, O.x, spec.sx)) ids.push(`y:${i}`);
  }
  const inGrid = new Set(ids);
  for (const id of Object.keys(spec.edits)) { // an edited support moved here from a grid place out of reach
    const p = parseId(id);
    if (!p || inGrid.has(id)) continue;
    if (spec.shape === 'columns' ? p.kind === 'column' : p.kind === 'rib' && (spec.dir === 'both' || spec.dir === p.axis)) { ids.push(id); inGrid.add(id); }
  }
  const items = [], removed = [], unused = [];
  for (const id of ids) {
    const p = parseId(id), e = spec.edits[id] || {};
    const size = Number(e.size) > 0 ? Number(e.size) : spec.size;
    const by = byOf(e.by) || spec.by;
    const own = p.kind === 'rib' ? ribAngle(e.rot) : 0; // TASK 1125: a rib's own angle (a column is round: none)
    const edited = { moved: Boolean(num(e.dx) || num(e.dy) || own), sized: Number(e.size) > 0, by: byOf(e.by) != null }; // TASK 1125: moved = moved or turned (its place on the work)
    let item;
    if (p.kind === 'column') {
      const { x: cx, y: cy } = turnAbout(O, g, { x: O.x + p.i * spec.sx + num(e.dx), y: O.y + p.j * spec.sy + num(e.dy) });
      const circle = regionsFromRings([columnRing(cx, cy, size)], 'nonzero');
      if (regionsArea(intersectRegions(circle, W)) <= SUPPORTS.sliverMm2) { if (spec.edits[id]) unused.push(id); continue; }
      item = { id, kind: 'column', by, size, cx: r6(cx), cy: r6(cy), regions: circle, edited };
    } else {
      // TASK 1125: its centre (where it crosses the grid's centre line, moved by its edit: dx AND dy), turned with the grid; its angle on the work = the grid's + its own
      const P = turnAbout(O, g, p.axis === 'x' ? { x: O.x + num(e.dx), y: O.y + p.n * spec.sy + num(e.dy) } : { x: O.x + p.n * spec.sx + num(e.dx), y: O.y + num(e.dy) });
      const deg = ribAngle(g + own);
      const regions = ribRegions(p.axis, P, deg, size, W);
      if (regionsArea(regions) <= SUPPORTS.sliverMm2) { if (spec.edits[id]) unused.push(id); continue; }
      // its cx / cy: the centre's; the coordinate ALONG a rib square to the axes is null while it is the grid position's (TASK 1122's items, unchanged)
      const u = ribDirection(p.axis, deg);
      item = { id, kind: 'rib', axis: p.axis, by, size, cx: u.y === 0 && P.x === O.x ? null : r6(P.x), cy: u.x === 0 && P.y === O.y ? null : r6(P.y), regions, edited, ...(deg ? { rot: deg } : {}) };
    }
    if (e.removed === true) { removed.push(id); continue; }
    items.push(item);
  }
  return { items, removed, unused, origin: { x: r6(O.x), y: r6(O.y) } };
}

/** The MATERIAL of a layout's supports: { hand, shaper } (regions): the "By hand" supports' union, and the "With the Shaper" ones' union less the hand ones (where a
 *  hand rib crosses a Shaper-cut one, the crossing stays: the hand rib is whole). */
export function supportRegions(layout) {
  const handItems = layout.items.filter((s) => s.by === 'hand'), shaperItems = layout.items.filter((s) => s.by === 'shaper');
  const hand = handItems.length ? unionRegions(...handItems.map((s) => s.regions)) : [];
  const shaperAll = shaperItems.length ? unionRegions(...shaperItems.map((s) => s.regions)) : [];
  const shaper = shaperAll.length && hand.length ? diffRegions(shaperAll, hand) : shaperAll;
  return { hand, shaper: shaper.filter((g) => regionsArea([g]) > SUPPORTS.sliverMm2) };
}
/** A layout's signature (the memo key of the levels its supports join): each support's id, kind, place and size. */
export const layoutKey = (layout) => JSON.stringify(layout.items.map((s) => [s.id, s.by, s.cx, s.cy, r6(s.size), s.kind === 'rib' ? r6(regionsArea(s.regions)) : 0, ...(s.rot ? [s.rot] : [])])); // TASK 1125: + a turned rib's angle

// ── the supports JOIN the part's material: added to its FIRST level (a levels list's material at depth d is the union of every level from the top down to d: #core
// stepped-cut levelStack), so they stand at every depth, from the board's top down. Memoised per levels list and support set (the derivation's caches key on the list) ──
const JOINED = new WeakMap(); // levels -> Map(key -> levels)
const flat = (ring) => { const out = []; for (let i = 0; i + 1 < ring.length; i++) out.push(r6(ring[i][0]), r6(ring[i][1])); return out; };
const ringOfFlat = (f) => { const r = []; for (let i = 0; i + 1 < f.length; i += 2) r.push([f[i], f[i + 1]]); if (r.length) r.push(r[0].slice()); return r; };
/** levels (the record's: [{ z, loops: [flat polygon] }] shallow to deep) with `regions` joined to the first level's material (`key` names the regions: layoutKey). The
 *  same list when there are no regions. */
export function supportedLevels(levels, regions, key) {
  if (!Array.isArray(levels) || !levels.length || !regions || !regions.length) return levels;
  let byKey = JOINED.get(levels);
  if (!byKey) { byKey = new Map(); JOINED.set(levels, byKey); }
  if (!byKey.has(key)) {
    const first = levels[0];
    const M = first.loops.length ? regionsFromRings(first.loops.map(ringOfFlat), 'evenodd') : [];
    const U = M.length ? unionRegions(M, regions) : unionRegions(regions);
    byKey.set(key, [{ z: first.z, loops: U.flatMap((g) => [g.outer, ...g.holes]).map(flat) }, ...levels.slice(1)]);
  }
  return byKey.get(key);
}
