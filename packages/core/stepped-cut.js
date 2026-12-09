// packages/core/stepped-cut.js — TASK 714: STEPPED cuts. A wall that is not vertical (a drafted pocket, a chamfered / filleted / countersunk
// edge) cut with a straight end mill as a stair of plain cuts, from the wall's shape by height (the Fusion add-in's `slope` rings, SA-7,
// docs/SELECTION-BRIDGE.md rule 3a, stored with the cut record). PURE (no DOM). The ONE place terraces are made: deriveCuts below is the
// cut derivation the export (#core/shaper-export), the Prepare preview and the 3D Review (apps/shaper cut-plan.js deriveKeyFootprints) call:
// #core/profile-model deriveProfileCuts for every cut, with a stepped cut's outer cut replaced by its terraces (steppedTerraces).
// (Not inside profile-model itself: the booleans need Clipper (#core/plot/clip.js), which profile-model's many importers do not load.)
//
// A slope = { kind, label, rings: [{ z, segments }] }: z = depth from the part's top (mm, 0 = top), segments = one closed walk in WORLD
// coordinates (base mm, y down; the importer converts the payload): { type:'line', x1,y1,x2,y2 } | { type:'arc', cx,cy,r, x1,y1,x2,y2, ccw }
// (ccw = the angle atan2(y - cy, x - cx) INCREASES from (x1,y1) to (x2,y2), in world coordinates) | { type:'circle', cx,cy,r }.
//
// THE RULES (steppedTerraces):
//  * Step k is cut at depth k * step (the last one at the cut's depth); its outline is the region the cutter may clear to that depth without
//    cutting past the design surface ANYWHERE above it: for a pocket / an inside cut the INTERSECTION of the rings from the top to that depth,
//    for an outside cut their UNION (envelope). So the stair stays in the material side of the slope (the outline at the BOTTOM of each step),
//    and an UNDERCUT (a bottom chamfer / fillet: the wall comes back below material already left above) is cut straight at the outline above
//    it (`undercutBelow` = the depth below which the design cannot be reached from the top).
//  * A ring between two read rings is INTERPOLATED (same walk structure: each line / arc / circle moves linearly; exact for a draft or a
//    chamfer, a chord for a fillet, which the add-in reads every 0.25 mm). Two read rings of a different structure: the deeper one is used
//    for the depths between them (conservative: never past the surface).
//  * Consecutive steps whose outlines are the same (every boundary point of each within SAME_OUTLINE_TOL_MM of the other's boundary) are ONE
//    cut at the deeper depth: a vertical stretch of wall is one cut, a new step exists only where the outline changes.
//  * TASK 716: no spacing setting. Every distinct step is kept (the task 714 output); `stepGaps` gives the spacing that results (the closest
//    approach, outlineGap, of each step's outline to the next), which the card note shows. A record saved by task 715 has a stepSpacing: nothing
//    here reads it, so it is ignored (it cuts the same as before 715).
//  * An outline that equals one ring (read or interpolated) keeps that ring's exact walk (lines / arcs / circles) for the export; an outline
//    the boolean actually made (an undercut, rings that cross) is the Clipper polygon (#core/plot/clip.js, 1e-3 mm grid).
import { regionsFromRings, intersectRegions, unionRegions, diffRegions, offsetRegions, offsetPolygonRound, sweepPaths, regionsArea, ClipperLib, CLIP_SCALE } from './plot/clip.js';
import { num, polyToPathD, compoundPathD } from './loop-geometry.js';
import { deriveProfileCuts, deriveCutFootprint } from './profile-model.js'; // TASK 1154: + the footprints the rest machining's stock is carved from
import { applyHoldPart } from './hold-part.js'; // TASK 742: tabs / onion skin on a plain Outside / Inside cut
import { applyPocketClearing } from './pocket-clearing.js'; // TASK 745: a plain Pocket's programmed clearing (Spiral / Raster / Morphed spiral)
import { smoothRegions, smoothRing, intersectSmoothed, unionSmoothed, ringPathD, smoothingOf, LEVEL_SMOOTH } from './level-smooth.js'; // TASK 809: Smoothing, a toolpath setting of Roughing / Contour
import { cutterReach, cutterSurface } from './cutter-profile.js'; // TASK 1082: the Contour places each bit by its own side profile
import { reliefContour, reliefHeightGrid, gridFrame, meshContentKey } from './relief-contour.js';
import { stockGrid } from './rest-stock.js'; // TASK 1154: the stock a rest-machining operation looks behind at (the Review's carve) // TASK 1138: a relief Contour from its part's height map
import { reliefRoughing, RELIEF_ROUGH } from './relief-rough.js'; // TASK 1143: a relief Roughing on its part's height grid (RELIEF_ROUGH: declared there, with the engine's numbers)
import { supportsOf, supportAnchor, supportLayout, supportRegions, supportedLevels, layoutKey } from './supports.js'; // TASK 1122: a Roughing's supports (columns / ribs left standing)

/** The step depth a stepped cut takes (base mm): `defaultMm` when a record has none yet. */
export const STEP_DEPTH = Object.freeze({ defaultMm: 1 });
/** TASK 717: ADAPTIVE stepping's RESOLUTION = the maximum DEVIATION of the stair from the true slope (base mm; the CAM scallop / cusp height,
 *  see stepDeviation): the named levels, the default (Medium) and a typed (Custom) value is kept as typed. */
export const STEP_RESOLUTION = Object.freeze({
  levels: Object.freeze([Object.freeze({ id: 'coarse', label: 'Coarse', mm: 0.5 }), Object.freeze({ id: 'medium', label: 'Medium', mm: 0.25 }), Object.freeze({ id: 'fine', label: 'Fine', mm: 0.1 })]),
  defaultMm: 0.25,
});
/** The named level of a deviation (base mm), or null for a typed (Custom) value. */
export const resolutionLevel = (mm) => STEP_RESOLUTION.levels.find((l) => Math.abs(l.mm - Number(mm)) < 1e-9) || null;
/** Two outlines are the SAME step when every boundary point of each lies within this distance (mm) of the other's boundary. */
export const SAME_OUTLINE_TOL_MM = 0.01;
/** Arcs and circles are sampled for the booleans and the preview with this chord sagitta (mm). */
export const RING_CHORD_TOL_MM = 0.005;
const JOIN_TOL_MM = 1e-3;   // two segment ends closer than this are one point of a ring walk
const Z_EPS = 1e-9;

const P = (x, y) => ({ x, y });
const near = (a, b, tol) => Math.hypot(a.x - b.x, a.y - b.y) <= tol;
const fin = (...v) => v.every(Number.isFinite);

function directed(seg) {
  if (!seg || typeof seg !== 'object') return null;
  const t = String(seg.type || '').toLowerCase();
  const n = (k) => Number(seg[k]);
  if (t === 'line') { const s = { type: 'line', a: P(n('x1'), n('y1')), b: P(n('x2'), n('y2')) }; return fin(s.a.x, s.a.y, s.b.x, s.b.y) && !near(s.a, s.b, 1e-9) ? s : null; }
  if (t === 'arc') { const s = { type: 'arc', c: P(n('cx'), n('cy')), r: n('r'), a: P(n('x1'), n('y1')), b: P(n('x2'), n('y2')), ccw: Boolean(seg.ccw) }; return fin(s.c.x, s.c.y, s.r, s.a.x, s.a.y, s.b.x, s.b.y) && s.r > 0 ? s : null; }
  if (t === 'circle') { const s = { type: 'circle', c: P(n('cx'), n('cy')), r: n('r') }; return fin(s.c.x, s.c.y, s.r) && s.r > 0 ? s : null; }
  return null;
}
const reversed = (s) => (s.type === 'line' ? { type: 'line', a: s.b, b: s.a } : s.type === 'arc' ? { ...s, a: s.b, b: s.a, ccw: !s.ccw } : s);

// The signed sweep (radians) of an arc segment from a to b in its direction.
function arcSweep(s) {
  const ta = Math.atan2(s.a.y - s.c.y, s.a.x - s.c.x), tb = Math.atan2(s.b.y - s.c.y, s.b.x - s.c.x);
  let sw = tb - ta;
  if (s.ccw) { while (sw <= 1e-12) sw += 2 * Math.PI; } else { while (sw >= -1e-12) sw -= 2 * Math.PI; }
  return sw;
}
const maxAngle = (r, tol) => (r <= tol ? Math.PI / 4 : Math.min(Math.PI / 4, 2 * Math.acos(1 - tol / r)));

/** A ring's segments -> its closed WALK (directed segments end to end, wound with a positive signed area in world x / y), or null when the
 *  segments do not form one closed ring. */
export function ringWalk(segments) {
  const segs = (Array.isArray(segments) ? segments : []).map(directed);
  if (!segs.length || segs.some((s) => !s)) return null;
  if (segs.length === 1) return segs[0].type === 'circle' ? [segs[0]] : null;
  if (segs.some((s) => s.type === 'circle')) return null;
  const used = new Array(segs.length).fill(false);
  const walk = [segs[0]]; used[0] = true;
  let end = segs[0].b;
  for (let k = 1; k < segs.length; k++) {
    let next = null;
    for (let i = 0; i < segs.length && !next; i++) {
      if (used[i]) continue;
      if (near(segs[i].a, end, JOIN_TOL_MM)) next = segs[i];
      else if (near(segs[i].b, end, JOIN_TOL_MM)) next = reversed(segs[i]);
      if (next) used[i] = true;
    }
    if (!next) return null;
    walk.push(next); end = next.b;
  }
  if (!near(end, walk[0].a, JOIN_TOL_MM)) return null;
  return signedArea(walkPolygon(walk)) < 0 ? walk.slice().reverse().map(reversed) : walk;
}

/** A walk -> its polygon [{x,y}] (open: the closing point is not repeated); arcs and circles sampled at `tol` chord sagitta. */
export function walkPolygon(walk, tol = RING_CHORD_TOL_MM) {
  const out = [];
  for (const s of walk) {
    if (s.type === 'line') { out.push(P(s.a.x, s.a.y)); continue; }
    if (s.type === 'circle') {
      const n = Math.max(8, Math.ceil((2 * Math.PI) / maxAngle(s.r, tol)));
      for (let k = 0; k < n; k++) { const t = (2 * Math.PI * k) / n; out.push(P(s.c.x + s.r * Math.cos(t), s.c.y + s.r * Math.sin(t))); }
      continue;
    }
    const sw = arcSweep(s), ta = Math.atan2(s.a.y - s.c.y, s.a.x - s.c.x);
    const n = Math.max(1, Math.ceil(Math.abs(sw) / maxAngle(s.r, tol)));
    out.push(P(s.a.x, s.a.y));
    for (let k = 1; k < n; k++) { const t = ta + (sw * k) / n; out.push(P(s.c.x + s.r * Math.cos(t), s.c.y + s.r * Math.sin(t))); }
  }
  return out;
}

export function signedArea(poly) {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += poly[j].x * poly[i].y - poly[i].x * poly[j].y;
  return a / 2;
}

/** A walk -> a closed SVG path "d" (lines `L`, arcs `A` with the SVG sweep flag = the walk's own direction, a circle as two half arcs).
 *  `reverse` walks it the other way (a compound path's hole). A line closing edge is left to Z, as #core/loop-geometry loopToPathD does. */
export function walkPathD(walk, { reverse = false } = {}) {
  if (!walk || !walk.length) return '';
  if (walk.length === 1 && walk[0].type === 'circle') {
    const { c, r } = walk[0], sw = reverse ? 0 : 1;
    return `M ${num(c.x - r)} ${num(c.y)} A ${num(r)} ${num(r)} 0 1 ${sw} ${num(c.x + r)} ${num(c.y)} A ${num(r)} ${num(r)} 0 1 ${sw} ${num(c.x - r)} ${num(c.y)} Z`;
  }
  const w = reverse ? walk.slice().reverse().map(reversed) : walk;
  let d = `M ${num(w[0].a.x)} ${num(w[0].a.y)}`;
  w.forEach((s, i) => {
    if (s.type === 'line') { if (i < w.length - 1) d += ` L ${num(s.b.x)} ${num(s.b.y)}`; return; }
    const sw = arcSweep(s);
    d += ` A ${num(s.r)} ${num(s.r)} 0 ${Math.abs(sw) > Math.PI ? 1 : 0} ${sw > 0 ? 1 : 0} ${num(s.b.x)} ${num(s.b.y)}`;
  });
  return d + ' Z';
}

/** A ring between two read rings: the walk at fraction t (0 = a, 1 = b) when both walks have the same structure (the same segment types in
 *  the same cyclic order and direction; the cyclic shift that pairs the closest segment starts), else null. */
export function interpolateWalk(A, B, t) {
  if (!A || !B || A.length !== B.length) return null;
  const L = (p, q) => P(p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t), l = (u, v) => u + (v - u) * t;
  if (A.length === 1) return A[0].type === 'circle' && B[0].type === 'circle' ? [{ type: 'circle', c: L(A[0].c, B[0].c), r: l(A[0].r, B[0].r) }] : null;
  const n = A.length;
  let best = -1, bestCost = Infinity;
  for (let s = 0; s < n; s++) {
    let cost = 0, ok = true;
    for (let i = 0; i < n && ok; i++) {
      const a = A[i], b = B[(i + s) % n];
      if (a.type !== b.type || (a.type === 'arc' && a.ccw !== b.ccw)) ok = false;
      else cost += (a.a.x - b.a.x) ** 2 + (a.a.y - b.a.y) ** 2;
    }
    if (ok && cost < bestCost) { bestCost = cost; best = s; }
  }
  if (best < 0) return null;
  return A.map((a, i) => {
    const b = B[(i + best) % n];
    return a.type === 'line' ? { type: 'line', a: L(a.a, b.a), b: L(a.b, b.b) } : { type: 'arc', c: L(a.c, b.c), r: l(a.r, b.r), a: L(a.a, b.a), b: L(a.b, b.b), ccw: a.ccw };
  });
}

// ── outline comparison ──
function distToSeg(p, a, b) {
  const vx = b.x - a.x, vy = b.y - a.y, len2 = vx * vx + vy * vy;
  let t = len2 > 0 ? ((p.x - a.x) * vx + (p.y - a.y) * vy) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy));
}
// TASK 792 (performance): every vertex of A within `tol` of B's boundary. B's edges are binned once in a uniform grid (each edge in every cell its
// box grown by tol touches), so a vertex is tested only against the edges of its own cell: an edge outside that cell is farther than tol from the
// vertex, so the answer is exactly the all-pairs one (the same distToSeg test, the same <= tol), in about O(n) instead of O(n x m). Small rings
// keep the plain loop. The 790 rose's 2,700-point outlines took ~0.1 s per comparison all-pairs.
const GRID_MIN = 64;
const EDGE_GRID = new WeakMap(); // B -> Map(tol -> grid)
function edgeGrid(B, tol) {
  let byTol = EDGE_GRID.get(B);
  if (!byTol) { byTol = new Map(); EDGE_GRID.set(B, byTol); }
  let g = byTol.get(tol);
  if (g) return g;
  const bx = boxOf(B), n = B.length;
  const w = Math.max(bx[2] - bx[0], bx[3] - bx[1], tol);
  const h = Math.max(tol * 2, w / Math.max(1, Math.sqrt(n)));
  const cols = Math.max(1, Math.ceil((bx[2] - bx[0] + 2 * tol) / h) + 1), rows = Math.max(1, Math.ceil((bx[3] - bx[1] + 2 * tol) / h) + 1);
  const x0 = bx[0] - tol, y0 = bx[1] - tol;
  const cells = new Map();
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const a = B[j], b = B[i];
    const c0 = Math.floor((Math.min(a.x, b.x) - tol - x0) / h), c1 = Math.floor((Math.max(a.x, b.x) + tol - x0) / h);
    const r0 = Math.floor((Math.min(a.y, b.y) - tol - y0) / h), r1 = Math.floor((Math.max(a.y, b.y) + tol - y0) / h);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const k = r * cols + c; let l = cells.get(k); if (!l) cells.set(k, (l = [])); l.push(j); }
  }
  g = { x0, y0, h, cols, rows, cells };
  byTol.set(tol, g);
  return g;
}
function allWithin(A, B, tol) {
  if (A.length * B.length < GRID_MIN * GRID_MIN) {
    for (const p of A) {
      let ok = false;
      for (let i = 0, j = B.length - 1; i < B.length && !ok; j = i++) if (distToSeg(p, B[j], B[i]) <= tol) ok = true;
      if (!ok) return false;
    }
    return true;
  }
  const g = edgeGrid(B, tol), n = B.length;
  for (const p of A) {
    const c = Math.floor((p.x - g.x0) / g.h), r = Math.floor((p.y - g.y0) / g.h);
    const list = c >= 0 && r >= 0 && c < g.cols && r < g.rows ? g.cells.get(r * g.cols + c) : null;
    let ok = false;
    if (list) for (let k = 0; k < list.length && !ok; k++) { const j = list[k]; if (distToSeg(p, B[j], B[(j + 1) % n]) <= tol) ok = true; }
    if (!ok) return false;
  }
  return true;
}
/** The closest approach (mm) of two closed outlines' boundaries: the minimum over the vertices of each of the distance to the other's boundary. */
export function outlineGap(A, B) {
  let m = Infinity;
  for (const [P1, P2] of [[A, B], [B, A]]) {
    for (const p of P1) for (let i = 0, j = P2.length - 1; i < P2.length; j = i++) { const d = distToSeg(p, P2[j], P2[i]); if (d < m) m = d; }
  }
  return m;
}
const gapOutlines = (A, B) => Math.min(...A.flatMap((a) => B.map((b) => outlineGap(a.polygon, b.polygon))));
/** TASK 716: the closest approach (mm) between each step's outlines and the next step's: [gap(step 0, step 1), ...] (one fewer than the steps). */
export const stepGaps = (steps) => steps.slice(1).map((st, i) => gapOutlines(steps[i].outlines, st.outlines));
const BOX = new WeakMap();
function boxOf(poly) {
  let b = BOX.get(poly);
  if (!b) { b = [Infinity, Infinity, -Infinity, -Infinity]; for (const p of poly) { b[0] = Math.min(b[0], p.x); b[1] = Math.min(b[1], p.y); b[2] = Math.max(b[2], p.x); b[3] = Math.max(b[3], p.y); } BOX.set(poly, b); }
  return b;
}
/** Are two closed outlines the same within `tol` (mm)? Every vertex of each lies within tol of the other's boundary. */
export function sameOutline(A, B, tol = SAME_OUTLINE_TOL_MM) {
  if (A === B) return true;
  if (!A || !B || A.length < 3 || B.length < 3) return false;
  const a = boxOf(A), b = boxOf(B);
  for (let i = 0; i < 4; i++) if (Math.abs(a[i] - b[i]) > tol) return false;
  return allWithin(A, B, tol) && allWithin(B, A, tol);
}

const ringOf = (poly) => { const r = poly.map((p) => [p.x, p.y]); r.push([poly[0].x, poly[0].y]); return r; };
const regionOf = (poly) => regionsFromRings([ringOf(poly)], 'nonzero');
const outerPoly = (region) => region.outer.slice(0, -1).map((q) => P(q[0], q[1]));

// Parse a slope + build the per-ring ENVELOPE (the cuttable region down to each read ring) ONCE per (slope object, kind): records are never
// mutated, so the parsed form is reused across the preview, the Review and the export.
const PARSED = new WeakMap(); // slope -> Map(kind -> parsed)
function parse(slope, kind) {
  let byKind = PARSED.get(slope);
  if (!byKind) { byKind = new Map(); PARSED.set(slope, byKind); }
  if (byKind.has(kind)) return byKind.get(kind);
  const rings = [];
  for (const r of (Array.isArray(slope.rings) ? slope.rings : [])) {
    const z = Number(r && r.z);
    const walk = Number.isFinite(z) ? ringWalk(r.segments) : null;
    if (!walk) { byKind.set(kind, { error: `no closed ring at ${Number.isFinite(z) ? z : '?'} mm` }); return byKind.get(kind); }
    rings.push({ z, walk, poly: walkPolygon(walk) });
  }
  rings.sort((p, q) => p.z - q.z);
  if (rings.length < 2) { byKind.set(kind, { error: 'fewer than 2 rings' }); return byKind.get(kind); }
  const combine = kind === 'outside' ? unionRegions : intersectRegions;
  const env = [], exact = [];
  let undercutBelow = null;
  rings.forEach((ring, i) => {
    if (i === 0) { env.push(regionOf(ring.poly)); exact.push(0); return; }
    const E = combine(env[i - 1], regionOf(ring.poly));
    env.push(E);
    const one = E.length === 1 ? outerPoly(E[0]) : null;
    const ex = one && sameOutline(one, ring.poly) ? i : (one && exact[i - 1] >= 0 && sameOutline(one, rings[exact[i - 1]].poly) ? exact[i - 1] : -1);
    exact.push(ex);
    if (ex !== i && undercutBelow === null) undercutBelow = rings[i - 1].z; // this ring reaches past what the top lets the cutter reach
  });
  const parsed = { rings, env, exact, undercutBelow, combine };
  byKind.set(kind, parsed);
  return parsed;
}

// The cuttable outlines at depth d: [{ polygon, walk|null }] (walk = the exact ring when the outline is one).
function outlinesAt(pr, d) {
  const { rings, env, exact, combine } = pr;
  const last = rings.length - 1;
  const fromEnv = (i) => {
    if (exact[i] >= 0) return [{ polygon: rings[exact[i]].poly, walk: rings[exact[i]].walk }];
    return env[i].map((r) => ({ polygon: outerPoly(r), walk: null }));
  };
  if (d <= rings[0].z + Z_EPS) return fromEnv(0);
  let j = 0;
  while (j < last && rings[j + 1].z <= d + Z_EPS) j++;
  if (j === last || Math.abs(rings[j].z - d) <= Z_EPS) return fromEnv(j);
  const w = interpolateWalk(rings[j].walk, rings[j + 1].walk, (d - rings[j].z) / (rings[j + 1].z - rings[j].z));
  if (!w) return fromEnv(j + 1); // different structures: the deeper read ring (conservative)
  const wp = walkPolygon(w);
  const E = combine(env[j], regionOf(wp));
  const one = E.length === 1 ? outerPoly(E[0]) : null;
  if (one && sameOutline(one, wp)) return [{ polygon: wp, walk: w }];
  if (one && exact[j] >= 0 && sameOutline(one, rings[exact[j]].poly)) return [{ polygon: rings[exact[j]].poly, walk: rings[exact[j]].walk }];
  return E.map((r) => ({ polygon: outerPoly(r), walk: null }));
}

// ── TASK 717: ADAPTIVE stepping (the step placement by a RESOLUTION, the CAM scallop / cusp height) ──
// THE DEVIATION of one step, from depth a (the previous step's floor, or the part's top) to depth b (this step's floor), the step cut at the
// conservative bottom-of-step outline O(b) as every step is: in the PROFILE PLANE at a point q of O(b)'s boundary, with u = the distance from q
// to the boundary of the cuttable outline O(t) at the depth t, the TRUE WALL is the curve (u_q(t), t) for t from a to b (u_q(b) = 0), and the
// STAIR is the TREAD at depth a (from the wall to q) and the RISER through q (from a down to b). The wall never moves away from the riser as t
// grows (the outlines are nested: O(b) inside O(t) for a pocket / an inside cut, around it for an outside cut, so u_q does not increase), and
// for such a wall the farthest point of either curve from the other is the stair's INNER CORNER (q at depth a): the deviation (the HAUSDORFF
// distance of the two profile curves) = the distance from that corner to the wall (WORK-LOG TURN 717 gives the proof). A straight wall at the
// angle A from vertical: h * sin(A) for a step of height h.
// Evaluated on the slope rings: the wall is the polyline through t = a, every read ring depth between, and b (u is linear between read rings:
// the rings are interpolated linearly), plus the deeper read ring just below a read ring whose next ring does not interpolate (the
// conservative jump of outlinesAt); the corner distance = the min over that polyline's segments of the point-to-segment distance; the step's
// deviation = the MAX over every vertex q of O(b)'s outlines (the ring walks' polygons: arcs sampled at RING_CHORD_TOL_MM).
const JUMP_DZ_MM = 1e-6;  // the deeper ring is sampled this far below a read ring that does not interpolate to the next one
const ORIGIN = P(0, 0);
function boundaryDist(p, polys) {
  let m = Infinity;
  for (const Q of polys) for (let i = 0, j = Q.length - 1; i < Q.length; j = i++) { const d = distToSeg(p, Q[j], Q[i]); if (d < m) m = d; }
  return m;
}
// The deviation of the step a -> b (mm); `at(t)` = the outlines at depth t (memoised by the caller). Stops early once it exceeds `limit`.
function deviationOf(pr, a, b, at, limit = Infinity) {
  const { rings } = pr;
  if (!pr.jumps) pr.jumps = rings.map((r, j) => j < rings.length - 1 && !interpolateWalk(r.walk, rings[j + 1].walk, 0.5));
  const ts = [a];
  rings.forEach((r, j) => {
    if (r.z > a + Z_EPS && r.z < b - Z_EPS) ts.push(r.z);
    if (pr.jumps[j] && r.z >= a - Z_EPS && r.z + JUMP_DZ_MM < b - Z_EPS) ts.push(r.z + JUMP_DZ_MM);
  });
  ts.push(b);
  ts.sort((p, q) => p - q);
  const polys = ts.map((t) => at(t).map((o) => o.polygon));
  let worst = 0;
  for (const o of at(b)) {
    for (const q of o.polygon) {
      let r = Infinity, prev = null;
      for (let i = 0; i < ts.length && r > 0; i++) {
        const pt = P(boundaryDist(q, polys[i]), ts[i] - a);
        if (prev) { const d = distToSeg(ORIGIN, prev, pt); if (d < r) r = d; }
        prev = pt;
      }
      if (r > worst) { worst = r; if (worst > limit) return worst; }
    }
  }
  return worst;
}
const memoAt = (pr) => {
  const zMax = pr.rings[pr.rings.length - 1].z, memo = new Map();
  return (t) => { const k = Math.min(t, zMax); let o = memo.get(k); if (!o) { o = outlinesAt(pr, k); memo.set(k, o); } return o; };
};
// THE PLACEMENT: walking down from the slope's top, each next step at the DEEPEST depth (to 0.001 mm) whose step stays within `tol`: the
// cut's full depth when that step is within it, else the bisection between the previous floor (a step of 0: within) and the full depth (not).
// The deviation grows with b (a deeper floor only widens the leftover), so the bisection finds that depth. A wall that jumps right below a
// (a flat shelf: no step can stay within) gets a 0.001 mm step, so the walk always ends. Memoised per (parsed slope, tol, depth).
const UM = 1000;
const ADAPTIVE = new WeakMap(); // parsed slope -> Map(`${tol}|${D}` -> depths)
function adaptiveDepths(pr, tol, D) {
  let byKey = ADAPTIVE.get(pr);
  if (!byKey) { byKey = new Map(); ADAPTIVE.set(pr, byKey); }
  const key = `${tol}|${D}`;
  if (byKey.has(key)) return byKey.get(key);
  const at = memoAt(pr), within = (a, b) => deviationOf(pr, a, b, at, tol) <= tol;
  const um = (a, n) => Math.round(a * UM + n) / UM;
  const depths = [];
  let a = pr.rings[0].z;
  while (a < D - Z_EPS) {
    if (within(a, D)) { depths.push(D); break; }
    let lo = 0, hi = Math.ceil((D - a) * UM - 1e-6); // in 0.001 mm below a: lo is within, hi is not (it reaches D)
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (within(a, um(a, mid))) lo = mid; else hi = mid; }
    a = um(a, Math.max(1, lo));
    depths.push(a);
  }
  if (!depths.length) depths.push(D);
  byKey.set(key, depths);
  return depths;
}
/** TASK 717: the deviation (mm) of the step from depth `from` to depth `to` of a slope (the ONE measure adaptive stepping places steps by). */
export function stepDeviation(slope, { kind = 'pocket', from, to } = {}) {
  const k = kind === 'outside' ? 'outside' : kind === 'inside' ? 'inside' : 'pocket';
  const pr = slope && typeof slope === 'object' ? parse(slope, k) : { error: 'no slope' };
  if (pr.error) return null;
  return deviationOf(pr, Number(from), Number(to), memoAt(pr));
}

/** The slope rule a plain cut type follows: 'pocket' | 'inside' | 'outside' (the CUT_TYPES ids and the Shaper names both read). */
export function terraceKind(cutType) {
  if (cutType === 'exterior' || cutType === 'outside') return 'outside';
  if (cutType === 'interior' || cutType === 'inside') return 'inside';
  return 'pocket';
}

const sameOutlines = (A, B) => A.length === B.length && A.every((o, i) => sameOutline(o.polygon, B[i].polygon));

/** TASK 717: a stepped cut record -> its steppedTerraces options (the ONE mapping, for the derivation and the card note): the step depth, the
 *  cut depth, and when the record has `adaptiveSteps` ON its `stepDeviation` (base mm; STEP_RESOLUTION.defaultMm when it has none). */
export function terraceOptions(rec) {
  const o = { kind: terraceKind(rec.terraceAs), step: rec.stepDepth, depth: rec.levelsOp === 'contour' ? rec.baseDepth : rec.cutDepth }; // TASK 792: a Contour runs to its part's depth
  if (rec.adaptiveSteps === true) o.deviation = Number(rec.stepDeviation) > 0 ? Number(rec.stepDeviation) : STEP_RESOLUTION.defaultMm;
  if (Number(rec.partTop) > 0) { o.top = Number(rec.partTop); o.face = rec.levelsOp === 'roughing' || rec.partFace === true; } // TASK 1089: the level grid's origin (a Roughing faces it)
  return o;
}

/**
 * steppedTerraces(slope, { kind, step, depth, deviation }) -> { steps, undercutBelow, zTop, zMax, error } (+ `deviation` when adaptive)
 *   kind   'pocket' | 'inside' | 'outside' (pocket and inside clear the INTERSECTION of the rings above a depth, outside keeps their UNION)
 *   step   the step depth (base mm; STEP_DEPTH.defaultMm when missing)
 *   deviation  TASK 717: ADAPTIVE stepping when > 0: the steps are placed by this maximum deviation (base mm;
 *          adaptiveDepths) instead of every `step`; everything else (outlines, merge, undercut) is the same
 *   depth  the cut's full depth (base mm); missing / unset = the slope's deepest ring. Below the deepest ring the wall is vertical.
 *   top, face  TASK 1089: the level grid's origin and the facing level (depthList)
 *   steps  [{ depth, outlines: [{ polygon:[{x,y}], walk|null }] }], shallow to deep, identical consecutive steps merged into the deeper one
 *   undercutBelow  the depth (mm) below which the wall comes back under material left above (cut straight there), or null
 *   error  why there are no steps (a ring that does not close, fewer than 2 rings), else null
 */
export function steppedTerraces(slope, { kind = 'pocket', step, depth, deviation, top = 0, face = false } = {}) {
  const none = (error) => ({ steps: [], undercutBelow: null, zTop: null, zMax: null, error });
  if (!slope || typeof slope !== 'object') return none('no slope');
  const k = kind === 'outside' ? 'outside' : kind === 'inside' ? 'inside' : 'pocket';
  const pr = parse(slope, k);
  if (pr.error) return none(pr.error);
  const zMax = pr.rings[pr.rings.length - 1].z;
  const D = Number(depth) > 0 && depth !== true ? Number(depth) : zMax;
  const tol = Number(deviation) > 0 ? Number(deviation) : null;
  let depths;
  if (tol !== null) { // (adaptive: walked from the slope's first ring, already the part's top: TASK 1089's facing level first when asked)
    depths = adaptiveDepths(pr, tol, D);
    if (face && Number(top) > 0 && depths[0] > Number(top) + Z_EPS) depths = [Number(top), ...depths];
  } else depths = depthList(step, D, top, face); // THE level grid (TASK 1089: its origin `top`)
  // identical steps merge into the DEEPER one (the bottom-of-step rule), compared with the run's FIRST outline (its reference), never with the step just merged:
  // a gradual slope otherwise creeps into one step, so a smaller step could give fewer steps. Drift inside one merged step stays within SAME_OUTLINE_TOL_MM.
  const steps = [];
  let reference = null;
  for (const d of depths) {
    const outlines = outlinesAt(pr, Math.min(d, zMax));
    if (steps.length && sameOutlines(reference, outlines)) steps[steps.length - 1] = { depth: d, outlines };
    else { steps.push({ depth: d, outlines }); reference = outlines; }
  }
  const undercut = pr.undercutBelow !== null && pr.undercutBelow < D - Z_EPS ? pr.undercutBelow : null;
  const out = { steps, undercutBelow: undercut, zTop: pr.rings[0].z, zMax, error: null };
  if (tol !== null) out.deviation = tol;
  return out;
}

/**
 * deriveCuts(target, rec, state, loops, loopPolys, ownedLoops) — THE cut derivation of a plan entry (same arguments and result as
 * #core/profile-model deriveProfileCuts, which it returns unchanged for every record without `terraceAs`).
 * A STEPPED cut: `rec.terraceAs` = the plain type each step is cut as (the app injects it from its cut type's declaration:
 * 'pocket' | 'interior' | 'exterior'), `rec.slope` = the wall's rings (#core/stepped-cut.js). The plain type's own cuts (this function with
 * rec.cutType = terraceAs), with its OUTER cut replaced by one cut per terrace from steppedTerraces (THE one terrace derivation), shallow to
 * deep: a copy of that cut with the step's outline (`polygon`, or `outerPoly` for a pocket, which keeps its islands), its depth
 * (rec.cutDepth), `geom` (the exported element: the ring's exact lines / arcs / circle, or the boolean's polygon) and
 * `terrace` = { index, count, depth, undercutBelow, label }. The plain cut's other cuts (an Outside plate's holes) are kept as they are.
 * No slope, or a slope that does not read (steppedTerraces error): no cut at all (never a straight cut in its place).
 * TASK 742: a plain record's cuts go through #core/hold-part applyHoldPart (tabs / onion skin; the same array when the record holds nothing).
 * A stepped record never holds its part (holdMode is 'off' for it).
 * TASK 745: then through #core/pocket-clearing applyPocketClearing (a plain Pocket's programmed clearing; the same array when the record is Freehand).
 * A stepped pocket is never programmed (clearingPattern is 'freehand' for it).
 */
export function deriveCuts(target, rec, state, loops, loopPolys, ownedLoops) {
  if (rec && rec.levelsOp) return deriveLevelsCuts(target, rec, state, loops, loopPolys, ownedLoops); // TASK 792: Roughing / Contour
  if (!rec || !rec.terraceAs) return applyPocketClearing(applyHoldPart(deriveProfileCuts(target, rec, state, loops, loopPolys, ownedLoops), rec, state), rec, state); // TASK 742 / 745: unchanged unless the record holds its part / programs its pocket
  const { terraceAs, slope, ...rest } = rec;
  if (!slope) return [];
  const plain = deriveProfileCuts(target, { ...rest, cutType: terraceAs }, state, loops, loopPolys, ownedLoops);
  const outer = plain.find((c) => !c.isHole && c.kind !== 'chain');
  if (!outer) return [];
  const T = steppedTerraces(slope, terraceOptions(rec)); // TASK 717: the step depth, or the adaptive deviation
  if (!T.steps.length) return [];
  const ref = outer.isCompound ? outer.outerPoly : outer.polygon;
  const flip = ref && ref.length >= 3 && signedArea(ref) < 0; // wind each outline like the target's own outer loop (a pocket's holes go the other way)
  const terraced = [];
  T.steps.forEach((st, index) => {
    for (const o of st.outlines) {
      const polygon = flip ? o.polygon.slice().reverse() : o.polygon;
      const d = o.walk ? walkPathD(o.walk, { reverse: flip }) : polyToPathD(polygon);
      const terrace = { index, count: T.steps.length, depth: st.depth, undercutBelow: T.undercutBelow, label: slope.label || null };
      const r = { ...outer.rec, cutDepth: st.depth };
      if (outer.isCompound) {
        const full = compoundPathD(outer.outerLoop, outer.holeLoops, state, { outerD: d }); // TASK 786: each island wound opposite to THIS terrace's outline
        terraced.push({ ...outer, outerPoly: polygon, d: full, geom: { tag: 'path', a: `d="${full}"` }, rec: r, terrace });
      } else {
        const c = o.walk && o.walk.length === 1 && o.walk[0].type === 'circle' ? o.walk[0] : null;
        const geom = c ? { tag: 'circle', a: `cx="${num(c.c.x)}" cy="${num(c.c.y)}" r="${num(c.r)}"` } : { tag: 'path', a: `d="${d}"` };
        terraced.push({ ...outer, polygon, geom, rec: r, terrace });
      }
    }
  });
  return [...plain.filter((c) => c !== outer), ...terraced];
}

// ═══ TASK 792: ROUGHING and CONTOUR (owner turns 2474-2512) ═══════════════════════════════════════════════════════════════════════════════════════
// Two OPERATIONS for any part with depth information, each a set of plain XY cuts at fixed depths (the Origin cuts every path at ONE depth). The app
// declares them on its cut types (`levelsOp`, injected into the record as `terraceAs` was): deriveCuts above sends such a record here.
//  * ROUGHING ('roughing'; it REPLACES the stepped types of TASK 714: a stepped record opens as Roughing with allowance 0, which IS the stepped cut):
//    clear what lies above each level of the rough step (`stepDepth`), leaving `finishAllowance` on every wall for the Contour.
//  * CONTOUR ('contour'): the FINISH: an XY pass ALONG the walls at each level of the fine step (its own `stepDepth`, LEVELS.contourStepMm by
//    default), offset by the bit radius on the waste side (the Origin's Outside / Inside cut: material inside the loop = Outside cut, a hole in the
//    material = Inside cut), no clearing, its own bit (a ball nose is modelled by the 3D Review: relief-model's shaped-cutter terraces). The app keeps
//    it as its own record next to the part's (cut-plan.js: key `contour:<the part's key>`) and hands it the part's `slope` / `levels` / depth as
//    `baseDepth` / `baseType`.
// WHERE THE LEVELS COME FROM (both operations read them the same way):
//  1. `rec.levels` (readLevels: the payload's optional `levels` field, an STL's sections: #core/stl-slice.js): the part's MATERIAL SECTIONS by depth.
//     "The material at d" = the UNION of every section from the top down to d (the bottom-of-step rule of steppedTerraces applied to material: a cut
//     at d never touches what any section above d keeps; an undercut is cut straight). Roughing at d = ONE POCKET over the WORK AREA W minus that
//     material grown by the allowance, every material island a hole (each connected area is one pocket element: its outer + its holes). W = the part's
//     outline (the target's outer loop) grown by the allowance + LEVELS.workMarginBits bit diameters: the bit itself + the Origin's automatic pocket
//     offset (a quarter bit, apps/shaper shaper.js autoOffsetFraction) on each side take 1.5 bits; the half bit more lets the bit TRAVEL round the part at
//     its deepest level (at 1.5 the band only just holds the bit: the Origin could not move it, and the drawn footprint is empty).
//     Not the Stock outline: an STL has none, and wood farther out than one bit from the part is not in the part's way. Contour at d = an Outside cut
//     along each outer loop of that material and an Inside cut along each of its holes.
//     TASK 1138: a Contour whose part carries its MESH (an STL / OBJ / 3MF relief) is cut from the part's height map instead (reliefContourCuts, #core/relief-contour.js).
//     TASK 810 (owner turn 2656): that work area is the USER'S choice (ROUGH_BOUNDARY, roughingBoundary / roughingWorkGrow below): the BOUNDARY (the part's
//     silhouette, its bounding box, the Stock outline, or a closed shape the user picked), the TOOL rule (the bit inside / centred on / outside the boundary) and
//     an OFFSET; the defaults (Silhouette, Outside, the offset calculated: allowance + 3/4 bit) ARE the work area above, to the bit.
//  2. else `rec.slope` (a Fusion region's rings, SA-7): THE stepped engine above, unchanged: steppedTerraces at the step, every level cut as the
//     region's own plain type (levelsCutAs: pocket / inside / outside); Roughing's allowance goes into the cut OFFSET (the Origin leaves it on every
//     wall), so allowance 0 is byte for byte the stepped cut of TASKS 714-717. Contour = the same terraces at its fine step as Inside cuts (a pocket,
//     a hole) or Outside cuts (an outline); next to a plain Outside / Inside cut (which cuts its own wall) the level whose outline IS that wall is
//     not cut again. A plain Pocket does not finish its wall (the Origin keeps it back by its automatic offset): the Contour does.
//  3. else the drawn region is ONE level at its depth: Roughing = the pocket with the allowance (offset), Contour = its wall (an Inside cut along the
//     outer, an Outside cut round each island).
// Consecutive identical levels are ONE cut at the deeper depth (a vertical wall is cut once), as in steppedTerraces.
// drawTolMm: the round joins of the DRAWN footprints (Prepare, the 3D Review) are within this of the true arc, and a contour's drawn centre path within
// this of its offset (a display tolerance: a part's levels are thousands of points; at the 0.005 mm of the exported shapes' sampling the rose's first Review
// build took 90 s, at 0.05 mm 14 s, at 0.1 mm 8 s; the export never reads it).
// pocketKeepBackBits: the Origin's automatic pocket offset (a quarter of the bit: apps/shaper shaper.js CUT_TYPES pocket autoOffsetFraction, the same
// number), which a terrace's spill must cross; sliverMm2: a terrace / path piece smaller than this is boolean noise (the 1e-3 mm grid), not a path.
export const LEVELS = Object.freeze({ contourStepMm: 0.25, workMarginBits: 2, drawTolMm: 0.1, pocketKeepBackBits: 0.25, sliverMm2: 0.01 });

// ── TASK 1124 (owner 2026-12-06: "I don't mind more loops, I want an exact model"; "It could be an adaptive height checkbox?"): a relief Contour's ADAPTIVE
// HEIGHTS (record field `adaptiveHeights`: true = on; a new Contour starts on, apps/shaper cut-plan.js CONTOUR_DEFAULTS; a Contour saved before 1124 has none: off,
// cut exactly as before at its Step depth) with its ACCURACY, the LEFTOVER (record field `leftover`, base mm) = the most wood a ridge between two passes may
// leave. On, it drives the relief Contour (path 1) whole:
//  * its LEVEL STEP = the leftover. Between two levels the ground is cut at the SHALLOWER level's depth (the deeper one would cut into it), so wherever it is
//    flatter than the bit's own passes follow, one level step is what such a band can keep: whatever the bit, the level step IS the leftover;
//  * its FILL STEPOVER (contourStepover) = twice the bit's radius at the leftover's height above its tip (#core/cutter-profile.js cutterReach radiusAt: two
//    passes that far apart leave a ridge of exactly that height between them): a ball of radius R 2 sqrt(2 R h - h^2), a tapered ball its tip's while the
//    leftover is within the tip, a flat end mill its full width (its floor is flat);
//  * at every level the BAND it owns (the ground between its edge and the next deeper level's edge) gets FILL RINGS at its depth, one stepover apart
//    (levelsContour, the header there).
// TASK 1154: the Step depth is read with Adaptive heights on too: the WIDEST spacing (CONTOUR_MIN_STEP below); off, or a drawn shape's or a sloped region's
// Contour (no levels: no band): its Step depth, no fill. `levels` = the card's presets (Fine = the default); minMm = the finest Leftover offered
// (TASK 1124 read it off the slicer's step, STL_SLICE.stepMm 0.05; task 1138: its own number, the slicer back at 0.25 mm: an STL part's Contour reads its height map).
export const CONTOUR_LEFTOVER = Object.freeze({
  levels: Object.freeze([Object.freeze({ id: 'fine', label: 'Fine', mm: 0.05 }), Object.freeze({ id: 'medium', label: 'Medium', mm: 0.1 }), Object.freeze({ id: 'coarse', label: 'Coarse', mm: 0.25 })]),
  defaultMm: 0.05,
  minMm: 0.05,
});
/** TASK 1124 (task 1123's finding: a Roughing that starts at its bit's diameter, 6.35 mm for a 1/4 in end mill, is deeper than a coin's whole 4.6 mm face: it
 *  removes nothing from it and the Contour meets towers of the board up to 3.9 mm tall): the ROUGHING STEP a part with levels (a relief) STARTS with = the smaller
 *  of its bit's own step (tool-table.js bitStepDepth) and stepMm, a depth every finishing bit takes in one pass (a ball nose from 1 mm across: its radius or more),
 *  so the Contour never meets wood taller than that above a level. A starting value only: a step the user types wins, a stored step is kept. (TASK 1143: RELIEF_ROUGH is
 *  declared in #core/relief-rough.js beside the relief Roughing engine's own numbers.) */
export { RELIEF_ROUGH };
export const reliefRoughStep = (bitStep) => Math.min(Number(bitStep) > 0 ? Number(bitStep) : RELIEF_ROUGH.stepMm, RELIEF_ROUGH.stepMm);
/** TASK 1124: a Contour record's leftover (base mm): its own when set, else CONTOUR_LEFTOVER.defaultMm. */
export const contourLeftover = (rec) => (rec && Number(rec.leftover) > 0 ? Number(rec.leftover) : CONTOUR_LEFTOVER.defaultMm);
/** TASK 1124: are a Contour record's heights adaptive (its Leftover sets its levels and fill)? Only when it says so (a record without the field: off). */
export const adaptiveHeights = (rec) => Boolean(rec && rec.adaptiveHeights === true);
// ── TASK 1154 (owner rulings 2026-12-07, turns 4822-4823: "lets keep it like fusion but add finest" -> "Name it Minimum step"): ADAPTIVE HEIGHTS LIKE FUSION. A relief
// Contour's Step depth is the WIDEST spacing of its heights (Fusion's maximum stepdown): its levels are every Step depth, Adaptive on or off. Adaptive heights ON adds
// CLOSER heights between them where the ground is gentle (the Ridge between passes, `leftover`, decides where: relief-contour.js header 5), and the rings over the
// flatter ground, never closer to each other or to a level than the MINIMUM STEP (record field `minimumStep`, base mm; Fusion's minimum stepdown): every height it adds
// lies on the Minimum step's grid from the part's top. Unset = CALCULATED: CONTOUR_MIN_STEP.shareOfStep of the Step depth; 0 = as fine as the file writes a depth (the
// heights of before 1154: a Contour saved with Adaptive heights on is read so, its Step depth its old Leftover: apps/shaper shaper-doc.js migrateAdaptive). Adaptive OFF =
// the plain Step depth everywhere, no fill. A relief WITHOUT its mesh (a Fusion part's levels: levelsContour) has no chooser: its levels every Step depth and their fill
// rings (the Minimum step is not read there). ──
export const CONTOUR_MIN_STEP = Object.freeze({ shareOfStep: 0.5 });
/** TASK 1154: a relief Contour's Step depth (base mm): its own, else LEVELS.contourStepMm. */
export const contourStep = (rec) => (rec && Number(rec.stepDepth) > 0 ? Number(rec.stepDepth) : LEVELS.contourStepMm);
/** TASK 1154: a Contour record's Minimum step (base mm): its own (0 = the file's own depth step), else calculated (CONTOUR_MIN_STEP.shareOfStep of its Step depth). */
// ── TASK 1154 (owner 2026-12-07: "Is it possible that contour 2 only machines the places that didn't get machined? ... rest machining has to 'look behind' ... there can be
// an 'ignore stock less than' ... Default should be depending on both contour bit size"): REST MACHINING, record fields `restMachining` (true = on: "Only cut what is left";
// none = off, every operation as before) and `restIgnore` (base mm; none = CALCULATED: restIgnoreOf). The operation LOOKS BEHIND at the stock every non-suppressed operation
// ABOVE it in the Operations list on its part leaves (the app hands their effective records as `restFrom`, in list order, ticked or not: apps/shaper cut-plan.js
// restSourcesOf; its paths' signature changes whenever anything above changes), carved by the Review's own carve (restStockOf: #core/rest-stock.js) and cuts only where
// that stock stands above its own target by more than the ignore value (the relief Contour: relief-contour.js `rest`). No other operation is read, nothing is detected.
// THE CALCULATED IGNORE (restIgnoreOf): the tallest ridge the Contours involved leave by design: of this operation and each Contour above, its Ridge between passes with
// Adaptive heights on, else the ridge its bit leaves between two passes a Step depth apart on a wall (its surface's height at half the Step depth: a ball's
// R - sqrt(R^2 - (step / 2)^2), so it depends on each bit's size); never below CONTOUR_LEFTOVER.minMm (an end mill leaves no ridge there). ──
const contourRidge = (rec) => (adaptiveHeights(rec) ? contourLeftover(rec) : cutterSurface(rec.cutterShape, rec.toolDia, rec.cutterAngle, rec).heightAt(contourStep(rec) / 2));
/** TASK 1154: a rest-machining record's "Ignore stock less than" (base mm): its own when set (>= 0), else calculated (the header). */
export function restIgnoreOf(rec) {
  if (rec && rec.restIgnore != null && rec.restIgnore !== '' && Number(rec.restIgnore) >= 0) return Number(rec.restIgnore);
  const contours = [rec, ...(Array.isArray(rec && rec.restFrom) ? rec.restFrom : [])].filter((r) => r && r.levelsOp === 'contour');
  return Math.max(CONTOUR_LEFTOVER.minMm, ...contours.map(contourRidge));
}
/** TASK 1154: is rest machining on for this record ("Only cut what is left")? Only when it says so. */
export const restMachining = (rec) => Boolean(rec && rec.restMachining === true);
export const contourMinStep = (rec) => (rec && rec.minimumStep != null && rec.minimumStep !== '' && Number(rec.minimumStep) >= 0 ? Number(rec.minimumStep) : CONTOUR_MIN_STEP.shareOfStep * contourStep(rec));
/** TASK 1124: the FILL STEPOVER (base mm) of a bit (cutterReach's `reach`, or the cutter fields { toolDia, shape, angle, extra }) for a leftover `h`: twice its
 *  radius `h` above its tip (the ridge two passes that far apart leave is `h` high). */
export function contourStepover(cutter, h) {
  const reach = cutter && typeof cutter.radiusAt === 'function' ? cutter : cutterReach(cutter && cutter.shape, cutter && cutter.toolDia, cutter && cutter.angle, (cutter && cutter.extra) || null);
  return Number(h) > 0 ? 2 * reach.radiusAt(Number(h)) : 0;
}

const r6 = (v) => Math.round(v * 1e6) / 1e6;
// one loop of the payload (its segments, in the payload frame) -> its polygon as a flat [x0, y0, x1, y1, ...] in WORLD mm (the same transform as
// fusion-import.js slopeFromRegion: x * scale, y * scale negated for a Y-up payload, an arc's direction flipped with it), or null when it does not close
function loopFlat(segments, scale, ys) {
  const raw = (Array.isArray(segments) ? segments : []).map((q) => {
    const t = String((q && q.type) || '').toLowerCase(), n = (k) => Number(q[k]) * scale, y = (k) => ys * Number(q[k]) * scale;
    if (t === 'line') return { type: 'line', x1: n('x1'), y1: y('y1'), x2: n('x2'), y2: y('y2') };
    if (t === 'arc') return { type: 'arc', cx: n('cx'), cy: y('cy'), r: n('r'), x1: n('x1'), y1: y('y1'), x2: n('x2'), y2: y('y2'), ccw: ys < 0 ? !q.ccw : Boolean(q.ccw) };
    if (t === 'circle') return { type: 'circle', cx: n('cx'), cy: y('cy'), r: n('r') };
    return { type: t };
  });
  const segs = raw.map(directed);
  if (!segs.length || segs.some((s) => !s)) return null;
  const inOrder = segs.length > 1 && !segs.some((s) => s.type === 'circle') && segs.every((s, i) => near(s.a, segs[(i + segs.length - 1) % segs.length].b, JOIN_TOL_MM));
  const walk = segs.length === 1 && segs[0].type === 'circle' ? segs : inOrder ? segs : ringWalk(raw); // the slicer writes a loop end to end: no search
  if (!walk) return null;
  const out = [];
  for (const p of walkPolygon(walk)) out.push(r6(p.x), r6(p.y));
  return out.length >= 6 ? out : null;
}
/** The payload's `levels` (TASK 792: [{ zFromTopMm, loops: [{ segments }] }], see #core/stl-slice.js) -> the cut record's `levels` = [{ z, loops: [flat
 *  polygon [x0, y0, ...] in world mm] }] shallow to deep (plain JSON: saved and undone with the record), or null when there are none or a loop does not
 *  close (the importer warns and imports the region without them). */
export function readLevels(raw, { scale = 1, yUp = true } = {}) {
  if (!Array.isArray(raw) || !raw.length) return null;
  const ys = yUp ? -1 : 1, out = [];
  for (const lv of raw) {
    const z = Number(lv && lv.zFromTopMm);
    if (!Number.isFinite(z)) return null;
    const loops = [];
    for (const L of (Array.isArray(lv.loops) ? lv.loops : [])) { const f = loopFlat(L && L.segments, scale, ys); if (!f) return null; loops.push(f); }
    out.push({ z, loops });
  }
  return out.sort((a, b) => a.z - b.z);
}
export const hasLevels = (rec) => Boolean(rec && Array.isArray(rec.levels) && rec.levels.length);

/** The plain type each level of a Roughing / Contour record is cut as: 'pocket' | 'interior' | 'exterior' (a levels Contour mixes Outside and Inside
 *  cuts: 'exterior' is returned for it, its holes are Inside cuts) | 'online' (TASK 1075: a drawn shape's Contour with Wall side On line). */
export function levelsCutAs(rec) {
  if (!rec) return 'pocket';
  const kind = rec.slope && rec.slope.kind;
  if (rec.levelsOp === 'contour') {
    if (hasLevels(rec)) return 'exterior';
    // TASK S2 (docs/OPERATIONS-MODEL.md 1.4): a Contour's own WALL SIDE (`wallSide`, CONTOUR_WALL_SIDES: the plain type each side is cut as) where the region's slope /
    // levels do not say it (a drawn shape); `baseType` = the part's cut type, the v2 migration's reading of a stored part (cut-plan.js v2PlanEntries) only
    if (kind) return kind === 'outside' ? 'exterior' : 'interior';
    const side = CONTOUR_WALL_SIDES.find((w) => w.id === rec.wallSide);
    return side ? side.cutAs : rec.baseType === 'exterior' ? 'exterior' : 'interior';
  }
  if (hasLevels(rec)) return 'pocket';
  return kind === 'outside' ? 'exterior' : kind === 'inside' ? 'interior' : 'pocket';
}
// ── TASK 1154 (owner 2026-12-07: "the roughing could have a setting for material to leave: axial and radial ... user responsibility"; "Does contour have stock to leave
// field? I want it"): STOCK TO LEAVE, ONE declared pair on every Roughing and Contour (record fields, base mm):
//  * `stockSides` (signed): the wood left on the walls, measured sideways (a negative value cuts that much into them). The part is read as the model GROWN SIDEWAYS by it:
//    a Roughing's allowance (roughingAllowance: the relief grid engine's material grown by it, #core/relief-rough.js; the polygon engines' material grown by it, a drawn
//    or sloped region's as its cut offset, levelsWorkRecord) and a Contour's offset (levelsWorkRecord: what every Contour engine keeps its bit off the wall by).
//  * `stockFloor` (>= 0): the wood left on every floor, measured up. The part is read as the model LIFTED by it (liftedRec: its levels / slope / height map placed that
//    much higher, so every terrace and slope keeps it), the deepest level that much higher too (levelsBand).
// They replace a Roughing's Finish allowance (`finishAllowance`), Offset (`cutOffset`) and Floor allowance (`floorAllowance`) and a Contour's Offset and Floor allowance
// (apps/shaper shaper-doc.js migrateStock reads a saved design's old fields into the pair where its paths stay byte for byte; what it cannot say is kept and honoured).
// `reliefDefault` = what a NEW Roughing of a relief starts with (sides = floor, by the document's unit): 0 / 0 (what a new Roughing's Finish allowance was), until the
// owner rules on the proposal 0.5 mm / 1/64 in (advisor's ruling Q2: its floor = its sides); a new Contour starts with none (0 / 0).
export const STOCK_TO_LEAVE = Object.freeze({ fields: Object.freeze(['stockSides', 'stockFloor']), reliefDefault: Object.freeze({ mm: 0, in: 0 }) });
const isLevelsOp = (rec) => Boolean(rec && (rec.levelsOp === 'roughing' || rec.levelsOp === 'contour'));
/** TASK 1154: a Roughing / Contour record's Stock to leave on the sides (base mm, signed; 0 for any other record). */
export const stockSidesOf = (rec) => (isLevelsOp(rec) ? Number(rec.stockSides) || 0 : 0);
/** TASK 1154: a Roughing / Contour record's Stock to leave on the floor (base mm, >= 0; 0 for any other record). */
export const stockFloorOf = (rec) => (isLevelsOp(rec) ? Math.max(0, Number(rec.stockFloor) || 0) : 0);
/** TASK 1154: what a new Roughing of a relief starts with on its sides and floor (STOCK_TO_LEAVE.reliefDefault in the document's unit). */
export const stockReliefDefault = (unit) => (unit === 'in' ? STOCK_TO_LEAVE.reliefDefault.in : STOCK_TO_LEAVE.reliefDefault.mm);
/** A Roughing record's allowance (base mm; TASK 1154: its Stock to leave on the sides, signed; 0 for any other record). */
export const roughingAllowance = (rec) => (rec && rec.levelsOp === 'roughing' ? stockSidesOf(rec) : 0);
/** The record a Roughing / Contour record's cuts are made AND drawn with: a Roughing record without `levels` takes its allowance as cut offset (path 2 / 3
 *  of the header); a Contour (its card has no depth row) its part's depth (`baseDepth`: the depth Prepare's chip shows) and (TASK 1154) its Stock to leave on the sides
 *  as its offset (every Contour engine keeps its bit that much farther off the wall). Every other record as it is. */
export function levelsWorkRecord(rec) {
  if (rec && rec.levelsOp === 'contour') { const s = stockSidesOf(rec); return { ...rec, cutDepth: rec.baseDepth, ...(s ? { cutOffset: (Number(rec.cutOffset) || 0) + s } : {}) }; }
  const a = roughingAllowance(rec);
  return a !== 0 && !hasLevels(rec) ? { ...rec, cutOffset: (Number(rec.cutOffset) || 0) + a } : rec;
}
// TASK 1154: THE PLACEMENT of a part's model, declared once (moved here from apps/shaper cut-plan.js, TASK 898 / 1089 / 1121, so the Stock to leave on the floor lifts
// the model the same way the app places it): placeLevels(levels, drop, floor) = every section `drop` deeper (drop > 0: the board above its top a first empty section;
// drop < 0: that much shallower, those above the board's top gone, the first at or below it kept: the material at the board's top); `floor` (a sunk part: the board's
// bottom) = the sections below it gone, the first at or below it put at it. placeSlope(slope, drop) = a sloped wall's rings `drop` deeper (z = depth from the part's top;
// above its first ring the wall is that ring). Memoised per levels / slope and drop.
const PLACED = new WeakMap(); // levels -> Map(drop|floor -> placed levels)
export function placeLevels(levels, drop, floor = null) {
  if ((drop === 0 && floor == null) || !Array.isArray(levels)) return levels;
  let byDrop = PLACED.get(levels);
  if (!byDrop) { byDrop = new Map(); PLACED.set(levels, byDrop); }
  const key = `${drop}|${floor}`;
  if (!byDrop.has(key)) {
    let out = [...(drop > 0 ? [{ z: drop, loops: [] }] : []), ...levels.map((lv) => ({ z: lv.z + drop, loops: lv.loops }))];
    if (drop < 0) { const i = out.findIndex((lv) => lv.z >= -Z_EPS_PLACE); out = i < 0 ? [] : out.slice(i); }
    if (floor != null) { const i = out.findIndex((lv) => lv.z >= floor - Z_EPS_PLACE); if (i >= 0) out = [...out.slice(0, i), { z: floor, loops: out[i].loops }]; }
    byDrop.set(key, out);
  }
  return byDrop.get(key);
}
const Z_EPS_PLACE = 1e-9;
const PLACED_SLOPE = new WeakMap(); // slope -> Map(drop -> placed slope)
export function placeSlope(slope, drop) {
  if (!drop || !slope || !Array.isArray(slope.rings)) return slope;
  let byDrop = PLACED_SLOPE.get(slope);
  if (!byDrop) { byDrop = new Map(); PLACED_SLOPE.set(slope, byDrop); }
  if (!byDrop.has(drop)) byDrop.set(drop, { ...slope, rings: slope.rings.map((r) => ({ ...r, z: Number(r.z) + drop })) });
  return byDrop.get(drop);
}
/** TASK 1154: a Roughing / Contour record whose model is LIFTED by its Stock to leave on the floor `f` (> 0): its levels and slope placed f higher (placeLevels /
 *  placeSlope), its part's height map too (`reliefPlace.drop` less f: #core/relief-contour.js / relief-rough.js read every height from it), the level grid's origin
 *  (`partTop`) f higher (none once at or above the board's top). The record itself when f is 0. Its depth is levelsBand's (the deepest level f higher). */
export function liftedRec(rec, f) {
  if (!(f > 0)) return rec;
  const out = { ...rec };
  if (hasLevels(rec)) out.levels = placeLevels(rec.levels, -f);
  if (rec.slope) out.slope = placeSlope(rec.slope, -f);
  if (rec.reliefPlace) out.reliefPlace = { ...rec.reliefPlace, drop: (Number(rec.reliefPlace.drop) || 0) - f };
  const top = (Number(rec.partTop) || 0) - f;
  if (top > 0) out.partTop = top; else delete out.partTop;
  return out;
}

// ── the section STACK of a levels list: per section its depth and the CUMULATIVE material (the union of every section from the top down to it) ──
const flatRing = (f) => { const r = []; for (let i = 0; i + 1 < f.length; i += 2) r.push([f[i], f[i + 1]]); if (r.length) r.push(r[0].slice()); return r; };
const STACKS = new WeakMap(); // levels array (never mutated) -> stack
// TASK 1082: the same levels reach a derivation as COPIES (the record cloned for the paths worker, a reloaded plan): one stack per CONTENT (the levels' JSON,
// exact), so every memo of the stack (the Contour's placement, the Roughing's levels) is made once per content; the last STACKS_BY_CONTENT_MAX contents kept
const STACKS_BY_CONTENT = new Map(), STACKS_BY_CONTENT_MAX = 8;
function levelStack(levels) {
  let s = STACKS.get(levels);
  if (s) return s;
  const content = JSON.stringify(levels);
  s = STACKS_BY_CONTENT.get(content);
  if (s) { STACKS.set(levels, s); return s; }
  const zs = [], cumulative = [];
  let C = [];
  for (const lv of levels) {
    const M = lv.loops.length ? regionsFromRings(lv.loops.map(flatRing), 'evenodd') : [];
    C = !C.length ? M : M.length ? unionRegions(C, M) : C;
    zs.push(lv.z); cumulative.push(C);
  }
  s = { zs, cumulative, cid: contentIds(cumulative), memo: new Map() };
  STACKS.set(levels, s);
  STACKS_BY_CONTENT.set(content, s);
  if (STACKS_BY_CONTENT.size > STACKS_BY_CONTENT_MAX) STACKS_BY_CONTENT.delete(STACKS_BY_CONTENT.keys().next().value);
  return s;
}
// TASK 1103: section k's CONTENT id: section k - 1's when its cumulative material is the same, point for point (the levels of a vertical wall: one section read
// again), else k. Work on a section that depends only on its content (and its neighbours') is then shared by such a run (standingAt, contourSeeds' terms)
const sameRing = (a, b) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i][0] !== b[i][0] || a[i][1] !== b[i][1]) return false; return true; };
const sameRegionsExact = (A, B) => A.length === B.length && A.every((g, i) => sameRing(g.outer, B[i].outer) && g.holes.length === B[i].holes.length && g.holes.every((h, j) => sameRing(h, B[i].holes[j])));
function contentIds(C) {
  const id = C.map((_, k) => k);
  for (let k = 1; k < C.length; k++) if (sameRegionsExact(C[k], C[k - 1])) id[k] = id[k - 1];
  return id;
}
// the section a cut at depth d reads: the first at or below d (its cumulative material holds everything above d: conservative), else the deepest
const sectionAt = (st, d) => { for (let i = 0; i < st.zs.length; i++) if (st.zs[i] >= d - Z_EPS) return i; return st.zs.length - 1; };
const ptsOf = (ring) => ring.slice(0, -1).map((q) => P(q[0], q[1]));
const POLYS = new WeakMap(); // regions -> [{ polygon, outer }] (one per ring; the polygons are reused, so their boxes / edge grids are built once)
function regionLoops(regions) {
  let l = POLYS.get(regions);
  if (!l) { l = regions.flatMap((g) => [{ polygon: ptsOf(g.outer), outer: true }, ...g.holes.map((h) => ({ polygon: ptsOf(h), outer: false }))]); POLYS.set(regions, l); }
  return l;
}
function sameRegionSets(A, B) {
  if (A === B) return true;
  const a = regionLoops(A), b = regionLoops(B);
  if (a.length !== b.length) return false;
  const used = new Uint8Array(b.length);
  for (const p of a) {
    let hit = -1;
    for (let i = 0; i < b.length && hit < 0; i++) if (!used[i] && b[i].outer === p.outer && sameOutline(p.polygon, b[i].polygon)) hit = i;
    if (hit < 0) return false;
    used[hit] = 1;
  }
  return true;
}
// THE level grid of a levels operation (and a stepped cut's fixed step): one level every `step` down to D, then D. TASK 1089: `top` (base mm, > 0: the part's top
// that far below the board's top, the app's declared top margin: record field `partTop`) = the grid's ORIGIN: every level of the part's own grid that much deeper
// (top + step, top + 2 step, ...), and with `face` (a Roughing) first the FACING level at `top` (the board above the part's top, cleared over the work area). No
// `top` (or one not above D): the grid from the board's top, as before.
function depthList(step, D, top = 0, face = false) {
  const s = Number(step) > 0 ? Number(step) : STEP_DEPTH.defaultMm, out = [];
  const t = Number(top) > 0 && Number(top) < D - Z_EPS ? Number(top) : 0;
  if (t && face) out.push(t);
  for (let i = 1; t + i * s < D - Z_EPS; i++) out.push(Math.round((t + i * s) * 1e9) / 1e9);
  out.push(D);
  return out;
}
const narrowerThan = (ring, dia) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of ring) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); } return Math.min(x1 - x0, y1 - y0) < dia; };

// ── TASK 792 (owner turns 2600-2602): the cutting ORDER of a levels operation: DEPTH-FIRST PER AREA. An area = one connected piece of the part's
// top removal region (Roughing) / of its deepest material (Contour); the areas in travel order (the top-left one first, then always the nearest next);
// inside an area its paths shallow to deep, the paths of one level nearest-next. (For AutoPass the order changes no depth: every path is cut from the
// surface; depth-first keeps the bit in one area, shallow before deep as the owner reads a part.) TASK 1077: `deepestFirst` (a Roughing's Deepest first,
// ROUGH_ORDER) = inside an area its levels deep to shallow; the areas, and which paths, unchanged. ──
const boxOfRing = (ring) => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const q of ring) { if (q[0] < b[0]) b[0] = q[0]; if (q[1] < b[1]) b[1] = q[1]; if (q[0] > b[2]) b[2] = q[0]; if (q[1] > b[3]) b[3] = q[1]; } return b; };
const centreOf = (b) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
const boxIn = (a, b, eps = 1e-3) => a[0] >= b[0] - eps && a[1] >= b[1] - eps && a[2] <= b[2] + eps && a[3] <= b[3] + eps;
// the area of a path: the smallest area box that holds its box
const areaOfBox = (box, areaBoxes) => { let best = -1, size = Infinity; areaBoxes.forEach((b, i) => { const s = (b[2] - b[0]) * (b[3] - b[1]); if (boxIn(box, b) && s < size) { size = s; best = i; } }); return best < 0 ? 0 : best; };
function depthFirstPerArea(items, areaBoxes, { deepestFirst = false } = {}) {
  const boxes = areaBoxes.length ? areaBoxes : [[-Infinity, -Infinity, Infinity, Infinity]];
  const byArea = boxes.map(() => []);
  for (const it of items) byArea[areaOfBox(it.box, boxes)].push(it);
  const out = [];
  let at = null;
  const nearestFirst = (list) => {
    const left = list.slice(), seq = [];
    while (left.length) {
      let k = 0;
      if (at) { let d = Infinity; left.forEach((x, i) => { const c = centreOf(x.box), e = Math.hypot(c[0] - at[0], c[1] - at[1]); if (e < d) { d = e; k = i; } }); }
      else left.forEach((x, i) => { if (x.box[1] < left[k].box[1] - 1e-9 || (Math.abs(x.box[1] - left[k].box[1]) <= 1e-9 && x.box[0] < left[k].box[0])) k = i; });
      const [x] = left.splice(k, 1); seq.push(x); at = centreOf(x.box);
    }
    return seq;
  };
  for (const area of nearestFirst(byArea.map((list, i) => ({ box: boxes[i], list })).filter((a) => a.list.length))) {
    for (const lv of [...new Set(area.list.map((x) => x.level))].sort((p, q) => (deepestFirst ? q - p : p - q))) {
      const at = area.list.filter((x) => x.level === lv); // TASK 1124: a Contour level's edge loops, then its fill rings ring by ring (`fill`: 1 the first out)
      for (const f of [...new Set(at.map((x) => x.fill || 0))].sort((p, q) => p - q)) out.push(...nearestFirst(at.filter((x) => (x.fill || 0) === f)));
    }
  }
  return out;
}

// ── TASK 810 (owner turn 2656: "is the machining area outside or inside the geometry, and any offset from that" is the user's decision): Roughing's MACHINING
// BOUNDARY, a part with levels (a sloped or drawn region's Roughing cuts its own region). Record fields: `boundary` (ROUGH_BOUNDARY.kinds; none = Silhouette),
// `boundaryShape` (the plan key of the picked closed shape, 'loop:<id>' | 'profile:<id>': the app resolves it, and the Stock's, into `boundaryTarget`), `boundaryTool`
// (ROUGH_BOUNDARY.tools; none = Outside), `boundaryOffset` (base mm, signed: + moves the boundary out, - in, before the tool rule; none / null = CALCULATED).
// THE RULE: the bit's CENTRE may go as far as the boundary moved by the offset, then by the tool rule (Inside: one bit radius in, so its edge stays inside the
// line; On: on it; Outside: one bit radius out, so its edge just touches the line from outside). The pocket written (the work area W) is that limit grown by
// what the Origin keeps its bit back from a pocket's line: the bit radius + its automatic offset (LEVELS.pocketKeepBackBits). So W = the boundary grown by
// offset + boundaryToolBits(tool) bit diameters, boundaryToolBits = (centre in radii) / 2 + 1/2 + 1/4: Inside 0.25, On 0.75, Outside 1.25.
// THE DEFAULTS reproduce TASK 792's work area exactly (the silhouette grown by the allowance + LEVELS.workMarginBits = 2 bits): Silhouette, Outside, and the
// calculated offset = the allowance + BOUNDARY_CALC_OFFSET_BITS bit diameters, BOUNDARY_CALC_OFFSET_BITS = 2 - 1.25 = 0.75; the growth is then written
// allowance + (0.75 + 1.25) * bit = allowance + 2 * bit, the same floating-point operations as before (0.75 + 1.25 is exactly 2), so the export is byte for byte the same.
export const ROUGH_BOUNDARY = Object.freeze({
  kinds: Object.freeze([Object.freeze({ id: 'silhouette', label: 'Silhouette' }), Object.freeze({ id: 'box', label: 'Bounding box' }), Object.freeze({ id: 'stock', label: 'Stock' }), Object.freeze({ id: 'shape', label: 'Shape' })]),
  tools: Object.freeze([Object.freeze({ id: 'inside', label: 'Inside', centreRadii: -1 }), Object.freeze({ id: 'on', label: 'On', centreRadii: 0 }), Object.freeze({ id: 'outside', label: 'Outside', centreRadii: 1 })]),
  defaultKind: 'silhouette', defaultTool: 'outside',
});
/** The work area's growth past the (offset) boundary for a tool rule, in bit diameters (the rule above). */
export const boundaryToolBits = (toolId) => (ROUGH_BOUNDARY.tools.find((t) => t.id === toolId) || ROUGH_BOUNDARY.tools.find((t) => t.id === ROUGH_BOUNDARY.defaultTool)).centreRadii / 2 + 0.5 + LEVELS.pocketKeepBackBits;
/** The calculated offset's bit diameters (+ the wall allowance): what makes the defaults TASK 792's work area. */
export const BOUNDARY_CALC_OFFSET_BITS = LEVELS.workMarginBits - boundaryToolBits(ROUGH_BOUNDARY.defaultTool);
/** A Roughing record's boundary: { kind, tool, offset (base mm, or null = calculated), shape (plan key | null) } (unset fields = the defaults). */
export function boundaryOf(rec) {
  const r = rec || {};
  const kind = ROUGH_BOUNDARY.kinds.some((k) => k.id === r.boundary) ? r.boundary : ROUGH_BOUNDARY.defaultKind;
  const tool = ROUGH_BOUNDARY.tools.some((t) => t.id === r.boundaryTool) ? r.boundaryTool : ROUGH_BOUNDARY.defaultTool;
  const offset = r.boundaryOffset != null && Number.isFinite(Number(r.boundaryOffset)) ? Number(r.boundaryOffset) : null;
  return { kind, tool, offset, shape: typeof r.boundaryShape === 'string' && r.boundaryShape ? r.boundaryShape : null };
}
/** The calculated offset (base mm): the wall allowance + BOUNDARY_CALC_OFFSET_BITS bit diameters (what an empty Offset row means). */
export const boundaryCalcOffset = (rec) => roughingAllowance(rec) + BOUNDARY_CALC_OFFSET_BITS * Math.max(0, Number(rec && rec.toolDia) || 0);
/** The work area's growth past the boundary (base mm): the offset + the tool rule (the defaults: allowance + 2 bits, written as TASK 792 wrote it). */
export function roughingWorkGrow(rec) {
  const b = boundaryOf(rec), dia = Math.max(0, Number(rec && rec.toolDia) || 0), tb = boundaryToolBits(b.tool);
  return b.offset == null ? roughingAllowance(rec) + (BOUNDARY_CALC_OFFSET_BITS + tb) * dia : b.offset + tb * dia;
}
/** The boundary's outline (world mm polygon) of a Roughing record whose part outline (its target's outer loop) is `partOuter`: { polygon } or { error }:
 *  'no-stock' (Stock chosen, the document has none), 'no-shape' (Shape chosen, none picked), 'shape-gone' (the picked shape / the Stock no longer derives). */
export function roughingBoundary(rec, partOuter, state, loops, loopPolys) {
  const b = boundaryOf(rec);
  if (b.kind === 'silhouette') return { polygon: partOuter };
  if (b.kind === 'box') { const [x0, y0, x1, y1] = boxOf(partOuter); return { polygon: [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)] }; }
  const t = rec && rec.boundaryTarget;
  if (!t) return { error: b.kind === 'stock' ? 'no-stock' : 'no-shape' };
  const own = deriveProfileCuts(t, { cutType: 'pocket', cutDepth: 1, cutOffset: 0, toolDia: 0 }, state, loops, loopPolys).find((c) => !c.isHole && c.kind !== 'chain');
  const polygon = own && (own.isCompound ? own.outerPoly : own.polygon);
  return polygon && polygon.length >= 3 ? { polygon } : { error: 'shape-gone' };
}
/** The Roughing of a record with levels (levelsRoughing on its boundary, work area growth, step, depth, bit, allowance, layout, min width, order), or the boundary's error.
 *  TASK 1122: on its levels with its SUPPORTS (supportedLevelsFor: the hand-cut ones joined to the material, the Shaper-cut ones kept by its passes and cut in its last ones). */
export function levelsRoughingFor(rec, partOuter, state, loops, loopPolys, rest = null) {
  if (rec.reliefMesh) return reliefRoughingFor(rec, partOuter, state, loops, loopPolys, rest); // TASK 1143: a part WITH its mesh (below); TASK 1154: its rest machining (restStockOf)
  const b = roughingBoundary(rec, partOuter, state, loops, loopPolys);
  if (b.error) return { steps: [], paths: [], layout: roughLayout(rec), zMax: null, error: b.error };
  const S = supportedLevelsFor(rec, partOuter, state, loops, loopPolys);
  return levelsRoughing(S.levels, { outer: b.polygon, grow: roughingWorkGrow(rec), step: rec.stepDepth, depth: rec.cutDepth, toolDia: rec.toolDia, allowance: roughingAllowance(rec), layout: roughLayout(rec), minWidth: rec.minTerraceWidth, order: roughOrder(rec), top: rec.partTop, ...(S.keep.length ? { keep: S.keep, keepKey: S.key } : {}) }); // TASK 1089: + the level grid's origin
}

// ── TASK 1122: SUPPORTS (#core/supports.js: the layout). THE ONE PLACE the supports enter the cut: the levels a Roughing / Contour reads (path 1: a part with levels) are
// the part's levels with the supports JOINED to its material (supportedLevels: added to its first level, so they stand at every depth from the board's top down):
//  * a Roughing: its "By hand" supports joined; its "With the Shaper" ones (`keep`) are material for all its passes too (levelsRoughing: the removal less them), then cut
//    by its LAST passes (levelsRoughing's support passes: nested pockets over each, from its first level down to what it leaves elsewhere);
//  * a Contour: the "By hand" supports of its part's Roughings (`supportsFrom`: the app hands it each Roughing of the part that has supports, cut-plan.js frameEntry); the
//    Shaper-cut spots are carved like the rest. No Roughing with supports: none (the levels as they are).
// So every pass (Roughing, Contour, the 3D Review's carving, the export: all derive here) stays off a hand-cut support by the bit's own reach, at every level: the support
// IS material, and each operation already keeps its bit off material (the Roughing's pocket by the bit radius + the Origin's offset, the Contour by its bit's profile,
// cutterReach). A support narrower than the bit is left standing all the same (an island the pocket goes round; the card's note counts it among the islands narrower
// than the bit). The work area the grid covers = the Roughing's (roughingWorkArea). ──
// ── TASK 1143: THE RELIEF ROUGHING ON THE HEIGHT GRID (#core/relief-rough.js: the engine, its header). ONE declared decision, in levelsRoughingFor: a Roughing record whose
// part carries its MESH (`reliefMesh`, as a relief Contour's: apps/shaper cut-plan.js placedRec hands it, with `reliefPlace`, to a Roughing of an STL / OBJ / 3MF part) is
// roughed on the part's height grid; every other Roughing (a Fusion part's levels payload, a sloped region, a drawn shape) keeps the polygon engine above, byte for byte.
// Its settings mean what they meant: the boundary and its rule (the work area, roughingWorkArea; a work area the bit's centre has no room in: 'no-room'), the step and
// the depth (depthList with its facing level at the part's top), the bit, its Offset (the Origin's keep-back: the bit radius + the Offset + its automatic quarter bit),
// the wall allowance (one radius), the supports (the hand-cut ones stand, the Shaper-cut ones cut by its last passes), Order (Shallow / Deepest first: the same areas,
// depthFirstPerArea). NOT read (the owner is removing them, 2026-12-06): Layout Nested (a relief is roughed in terraces) and Min terrace width (no spot is ever left
// uncut: the post of task 1145). Its paths: pockets ({ regions: [one region] }) and LOOPS ({ line: { polygon, closed }, regions: [] }: an On line pass along a thin
// terrace's centreline), the support passes last; `left` = what no level reaches (the card note). The levels' facts the note read (islands, small) are not made: null.
function reliefRoughingFor(rec, partOuter, state, loops, loopPolys, rest = null) {
  const W = roughingWorkArea(rec, partOuter, state, loops, loopPolys);
  if (W.error) return { steps: [], paths: [], layout: 'terraces', zMax: null, error: W.error };
  const zMax = rec.levels[rec.levels.length - 1].z, D = Number(rec.cutDepth) > 0 && rec.cutDepth !== true ? Number(rec.cutDepth) : zMax;
  const dia = Math.max(0, Number(rec.toolDia) || 0), m = LEVELS.pocketKeepBackBits * dia;
  if (!W.regions.length || (dia > 0 && !offsetRegions(W.regions, -(dia / 2 + m), LEVELS.drawTolMm).length)) return { steps: [], paths: [], layout: 'terraces', zMax, error: 'no-room' }; // levelsRoughing's rule
  const L = supportLayoutFor(rec, partOuter, state, loops, loopPolys);
  const S = L && L.layout.items.length ? { ...supportRegions(L.layout), key: layoutKey(L.layout) } : null;
  const G = reliefRoughing(rec.reliefMesh, rec.reliefPlace || {}, { depths: depthList(rec.stepDepth, D, rec.partTop, true), r: dia / 2, keepBack: m + (Number(rec.cutOffset) || 0),
    allowance: roughingAllowance(rec), smoothing: smoothingOf('roughing', rec.smoothing), workArea: W.regions, hand: S && S.hand.length ? S.hand : null, keep: S && S.shaper.length ? S.shaper : null, supportKey: S ? S.key : '', rest: rest ? { ...rest, ignore: restIgnoreOf(rec) } : null });
  // a pocket's path: its rings' curves where Smoothing fitted them (the engine's: one-sided, as the relief Contour's lines), else its polygon
  const dOf = (it) => [it.region.outer, ...it.region.holes].map((ring, q) => (it.rings[q] ? ringPathD(it.rings[q].segs) : polyToPathD(ptsOf(ring)))).join(' ');
  const pathOf = (it) => ({ depth: it.depth, level: it.level, regions: it.kind === 'pocket' ? [it.region] : [], ...(it.kind === 'pocket' && it.rings.some(Boolean) ? { d: dOf(it) } : {}), ...(it.kind === 'line' ? { line: it.line } : {}), box: it.box, ...(it.support ? { support: true } : {}) });
  const main = G.items.filter((it) => !it.support).map(pathOf), sup = G.items.filter((it) => it.support).map(pathOf);
  const paths = [...depthFirstPerArea(main, G.areas, { deepestFirst: roughOrder(rec) === 'deepest' }), ...depthFirstPerArea(sup, G.supportAreas)];
  return { steps: G.steps.map((st) => ({ depth: st.depth, pieces: st.pockets + st.loops, pockets: st.pockets, loops: st.loops, thin: 0, islands: null, small: null })), paths, layout: 'terraces', zMax, error: null, left: G.left, grid: G.counts, ms: G.ms };
}
/** TASK 1122: a Roughing record's WORK AREA (levelsRoughing's W: its boundary grown by roughingWorkGrow): { regions, error }. */
export function roughingWorkArea(rec, partOuter, state, loops, loopPolys) {
  const b = roughingBoundary(rec, partOuter, state, loops, loopPolys);
  if (b.error) return { regions: [], error: b.error };
  return { regions: offsetRegions(regionsFromRings([ringOf(b.polygon)], 'nonzero'), roughingWorkGrow(rec)), error: null };
}
/** TASK 1122: the supports of a Roughing record on a part whose outline is `partOuter`: { layout (#core/supports.js supportLayout), W (its work area) }, or null (Off, or
 *  no work area). What Prepare draws and the cut below are made of. */
export function supportLayoutFor(rec, partOuter, state, loops, loopPolys) {
  const spec = supportsOf(rec);
  if (!spec || !Array.isArray(partOuter) || partOuter.length < 3) return null;
  const W = roughingWorkArea(rec, partOuter, state, loops, loopPolys);
  if (W.error || !W.regions.length) return null;
  return { layout: supportLayout(spec, supportAnchor(partOuter), W.regions), W: W.regions };
}
/** TASK 1122: the levels a Roughing / Contour record cuts with its supports (see above): { levels, keep (a Roughing's Shaper-cut supports: regions), key }. */
export function supportedLevelsFor(rec, partOuter, state, loops, loopPolys) {
  const none = { levels: rec.levels, keep: [], key: '' };
  if (!hasLevels(rec)) return none;
  if (rec.levelsOp === 'contour') {
    const hand = [], keys = [];
    for (const src of Array.isArray(rec.supportsFrom) ? rec.supportsFrom : []) {
      const L = supportLayoutFor(src, partOuter, state, loops, loopPolys);
      if (!L) continue;
      const R = supportRegions(L.layout);
      if (R.hand.length) { hand.push(R.hand); keys.push(layoutKey({ items: L.layout.items.filter((s) => s.by === 'hand') })); }
    }
    if (!hand.length) return none;
    const key = 'C' + keys.join('+'), regions = hand.length > 1 ? unionRegions(...hand) : hand[0];
    return { levels: supportedLevels(rec.levels, regions, key), keep: [], key, hand: regions }; // TASK 1138: + the regions (the height-map Contour raises its map in them)
  }
  const L = supportLayoutFor(rec, partOuter, state, loops, loopPolys);
  if (!L || !L.layout.items.length) return none;
  const R = supportRegions(L.layout), key = layoutKey(L.layout);
  return { levels: supportedLevels(rec.levels, R.hand, 'H' + key), keep: R.shaper, key };
}

// ── TASK 810 (owner turns 2657-2658): the HEIGHTS of a Roughing / Contour (any source: levels, slope rings, a drawn region): it cuts only a BAND of depths.
// Record fields: `topDepth` (base mm below the surface where it starts; none = the Surface: a level at or above it is not cut), `bottomDepth` (the depth it stops
// at; none = the part's depth: the Roughing's Depth, the Contour's part's: "From model" for a part read from Fusion or an STL), `floorAllowance` (base mm >= 0: the
// deepest level stops that much above the bottom; separate from the wall allowance; none / 0 = none). The levels are made as before down to the band's bottom
// (bottom - floor allowance: its last level there), then the levels shallower than or at the top are dropped. None of them set: the depth as it was (byte for byte).
const modelDepth = (rec) => (hasLevels(rec) ? rec.levels[rec.levels.length - 1].z : rec.slope && Array.isArray(rec.slope.rings) && rec.slope.rings.length ? Math.max(...rec.slope.rings.map((r) => Number(r && r.z)).filter(Number.isFinite)) : null);
/** levelsBand(rec, partDepth) -> { top (base mm, 0 = the surface), depth (the depth the levels are made to: partDepth itself when no height is set), empty (no level
 *  can be cut between the top and the bottom) }. */
export function levelsBand(rec, partDepth) {
  const r = rec || {};
  const top = Number(r.topDepth) > 0 ? Number(r.topDepth) : 0;
  const bottom = r.bottomDepth != null && Number(r.bottomDepth) > 0 ? Number(r.bottomDepth) : null;
  const floor = (Number(r.floorAllowance) > 0 ? Number(r.floorAllowance) : 0) + stockFloorOf(r); // TASK 1154: + the Stock to leave on the floor (the model lifted by it: liftedRec)
  if (!top && bottom == null && !floor) return { top: 0, depth: partDepth, empty: false };
  const part = Number(partDepth) > 0 && partDepth !== true ? Number(partDepth) : modelDepth(r);
  const stop = bottom != null ? (part != null ? Math.min(part, bottom) : bottom) : part;
  if (stop == null) return { top, depth: partDepth, empty: false }; // no depth known (a drawn region with its depth unset): nothing to limit
  const depth = stop - floor;
  return { top, depth, empty: !(depth > top + Z_EPS) };
}
// ── TASK 810 (docs/OPERATIONS-MODEL.md 1.4 / 5): a Contour's WHICH WALLS, record field `walls`: 'all' (every level's pass) | 'sloped' (Sloped only: the level whose
// outline IS the shape's own outline is not cut: the straight wall a plain Outside / Inside cut already makes; exactly TASK 792's own-wall rule, `sameOutline`).
// None stored = TODAY'S choice (wallsDefault): Sloped only for the Contour of a plain Outside / Inside cut on a sloped region (its slope rings, no levels), All
// otherwise; so a Contour cuts byte for byte what it cut before until the user picks.
export const CONTOUR_WALLS = Object.freeze({ choices: Object.freeze([Object.freeze({ id: 'all', label: 'All' }), Object.freeze({ id: 'sloped', label: 'Sloped only' })]) });
/** TASK S2 (owner turn 2713): a Contour's own WALL SIDE, record field `wallSide` (levelsCutAs): the side of the shape its walls are cut on where the shape's model does not
 *  say it (a drawn shape: no slope, no levels). None stored = Inside (what a drawn shape's Contour cut before S2: its part could only be a Roughing). `cutAs` = the plain
 *  cut type its pass is made as. TASK 1075 (owner ruling 2026-11-30): On line = the bit centred on the shape's outline (the plain On line cut). */
export const CONTOUR_WALL_SIDES = Object.freeze([Object.freeze({ id: 'inside', label: 'Inside', cutAs: 'interior' }), Object.freeze({ id: 'online', label: 'On line', cutAs: 'online' }), Object.freeze({ id: 'outside', label: 'Outside', cutAs: 'exterior' })]);
export const wallsDefault = (rec) => (rec && rec.slope && !hasLevels(rec) && (rec.baseType === 'exterior' || rec.baseType === 'interior') ? 'sloped' : 'all');
export const wallsOf = (rec) => (rec && (rec.walls === 'all' || rec.walls === 'sloped') ? rec.walls : wallsDefault(rec));
/** The depth a cut of a Roughing / Contour is made at (its level's, else its record's). */
const cutLevelDepth = (c) => Number(c.terrace ? c.terrace.depth : c.rec && c.rec.cutDepth);

/** TASK 792 (owner turn 2604): Roughing's two LAYOUTS, the record field `roughLayout` (a part with levels; a sloped region's Roughing is the stepped engine,
 *  nested by nature). `terraces` (the default): every spot cut ONCE, from the surface to its own floor (no air passes; best on deep or gentle reliefs).
 *  `nested`: level k = one pocket over everything that must reach at least d_k (fewer, bigger, continuous paths; best on steep or blocky parts). */
export const ROUGH_LAYOUT = Object.freeze({ layouts: Object.freeze([Object.freeze({ id: 'terraces', label: 'Terraces' }), Object.freeze({ id: 'nested', label: 'Nested' })]), defaultId: 'terraces' });
export const roughLayout = (rec) => (rec && rec.roughLayout === 'nested' ? 'nested' : 'terraces');
/** TASK 1077 (owner, 2026-11-30): Roughing's ORDER, the record field `roughOrder` (a part with levels, beside its Layout). `shallow` (the default: today's order)
 *  = each area's levels from the top down. `deepest` = each area's deepest level first, then the levels above it (the Origin's own depth passes take each path
 *  down; the wide top stays whole longest for the base to ride on, the later wider levels pass over the deep spots in air). The areas keep their order (each
 *  finished before the next); the paths, their regions and depths are the same: only their order changes (depthFirstPerArea). */
export const ROUGH_ORDER = Object.freeze({ choices: Object.freeze([Object.freeze({ id: 'shallow', label: 'Shallow first' }), Object.freeze({ id: 'deepest', label: 'Deepest first' })]), defaultId: 'shallow' });
export const roughOrder = (rec) => (rec && ROUGH_ORDER.choices.some((c) => c.id === rec.roughOrder) ? rec.roughOrder : ROUGH_ORDER.defaultId);
// what the Origin's pocket clears inside a region (TASK 452's footprint rule: the bit kept back from the boundary by its radius + the automatic offset,
// opened by its radius): erode by r + m, grow by r
// TASK 807: a TERRACE piece narrower than the drawing tolerance (LEVELS.drawTolMm: nothing left once shrunk by half of it) is the offsets' own noise,
// not a band to cut: E_k and E_k+1 are offsets whose round joins are only within drawTolMm of the true arcs, so where two levels' walls are closer
// than that (a near-vertical wall; levels read off a grid, an STL's: the owner's rose made 1449 terrace paths, 127 without them) their difference is
// a string of slivers. Such a piece lies within the Origin's offset m of the wall at its depth, where no pocket cuts to that depth anyway.
const thinnerThanTol = (g) => !offsetRegions([g], -LEVELS.drawTolMm / 2, LEVELS.drawTolMm).length;
const pocketClears = (regions, r, m) => (r > 0 ? offsetRegions(offsetRegions(regions, -(r + m), LEVELS.drawTolMm), r, LEVELS.drawTolMm) : regions);
// TASK 1083 (BUG-691): a terrace piece's AREA = the connected piece of the removal R_k it lies in (one: the piece is connected and inside R_k). Its spill (2) keeps
// only its regions in that area: clipped to the whole R_k, it took a piece of ANOTHER area within 2 (r + m) of it (a through hole beside a pocket: a crescent
// narrower than the bit, in the hole). Each region of a clip to R_k lies in ONE connected piece of R_k (they are disjoint), so this is the spill clipped to the
// area, written as before wherever no region was elsewhere. (1) never leaves the area: the piece lies m inside R_k (E_k = R_k shrunk by m).
const inAreaOf = (piece, Rk, regions) => {
  const b = boxOfRing(piece.outer), area = Rk.filter((g) => boxIn(b, boxOfRing(g.outer)) && intersectRegions([g], [piece]).length > 0);
  return regions.filter((g) => intersectRegions([g], area).length > 0);
};

/**
 * levelsRoughing(levels, { outer, grow, step, depth, toolDia, allowance, layout, minWidth, order }) -> { steps, paths, layout, zMax, error } — Roughing from a levels list (header,
 * path 1). Levels: one every `step` (base mm, STEP_DEPTH.defaultMm when missing) down to `depth` (the part's depth; missing = the deepest section);
 * identical consecutive levels (the same cumulative material within SAME_OUTLINE_TOL_MM, compared with the run's FIRST level) are ONE level at the deeper
 * depth. REMOVAL R_k = the work area W minus the material at d_k grown by the allowance (R_1 holds R_2 ...). W = `outer` grown by `grow` (base mm; TASK 810: the
 * boundary and its growth, roughingWorkGrow; missing = the allowance + LEVELS.workMarginBits bits, TASK 792's). A W the bit's centre has no room in (nothing left once
 * shrunk by the bit radius + the Origin's offset: a boundary smaller than the bit, Inside) is refused: error 'no-room', no path.
 *  * layout 'nested': every connected piece of R_k is a path (a pocket at d_k); a piece the next level has too (the same outline, holes included) is cut
 *    there, not here (the same outline over consecutive levels = ONE path at the deepest of them).
 *  * layout 'terraces' (owner turns 2601-2603): TERRACE T_k = E_k minus E_k+1 (the deepest level's = its E), E_k = R_k shrunk by the Origin's automatic
 *    pocket offset m (a quarter bit: no pocket ever cuts within m of its boundary, so a spot within m of the wall at d_k cannot have the floor d_k): the
 *    spots whose floor is d_k, exactly what nested pocket k clears and pocket k+1 does not (the m strip on every design wall is left, as by any pocket,
 *    for the finish). Each connected piece is a path. Its cut region = the piece SPILLED over DEEPER wood (inside R_k: never a shallower terrace, the
 *    design or its allowance) only where needed: (1) round the piece by m (the pocket keeps its bit m back: without it the piece's own border would be
 *    left), (2) round every spot of the piece a pocket over (1) still cannot clear (thinner than the bit, a narrow end) by 2 (r + m), the width the bit
 *    needs to enter; both inside the piece's own AREA (its connected piece of R_k: TASK 1083, never another area of the level). Overlap = the cut area
 *    minus the terrace area. MIN TERRACE WIDTH (`minWidth`, base mm; owner turns 2605-2607): a piece narrower than
 *    it (nothing left after shrinking it by half of it) is not roughed at all (no path, no spill; counted in its step's `thin`); 0 = every piece.
 * steps: [{ depth, pieces, islands, small, area (R_k), cut (the area its paths cut) }] (islands = material standing in R_k, small = those narrower than
 * the bit); paths in cutting order (depthFirstPerArea over the pieces of R_1; TASK 1077: `order` 'deepest' = each area's levels deep to shallow, ROUGH_ORDER): [{ depth, level, region (the terrace / nested piece), regions (the pocket
 * elements written), box }].
 */
export function levelsRoughing(levels, { outer, grow, step, depth, toolDia, allowance = 0, layout = 'terraces', minWidth = 0, order = ROUGH_ORDER.defaultId, top = 0, keep = null, keepKey = '' } = {}) {
  if (!Array.isArray(levels) || !levels.length) return { steps: [], paths: [], layout, zMax: null, error: 'no levels' };
  if (!Array.isArray(outer) || outer.length < 3) return { steps: [], paths: [], layout, zMax: null, error: 'no outline' };
  const st = levelStack(levels), zMax = st.zs[st.zs.length - 1];
  const D = Number(depth) > 0 && depth !== true ? Number(depth) : zMax;
  const dia = Math.max(0, Number(toolDia) || 0), a = Number(allowance) || 0; // TASK 1154: signed (the Stock to leave on the sides: a negative one shrinks the material)
  const nested = layout === 'nested', deepestFirst = order === 'deepest';
  const minW = !nested && Number(minWidth) > 0 ? Number(minWidth) : 0;
  const g = grow != null && Number.isFinite(Number(grow)) ? Number(grow) : a + LEVELS.workMarginBits * dia; // TASK 810: the boundary's growth (roughingWorkGrow)
  const t = Number(top) > 0 ? Number(top) : 0; // TASK 1089: the level grid's origin (depthList), the facing first
  const K = Array.isArray(keep) && keep.length ? keep : null; // TASK 1122: the Shaper-cut supports (material for every pass, cut by the last ones)
  const key = ['R', nested ? 'N' : 'T', deepestFirst ? 'D' : 'S', step, D, dia, a, minW, g, outer.length, ...boxOf(outer), ...(t ? ['top', t] : []), ...(K ? ['keep', keepKey] : [])].join('|');
  if (st.memo.has(key)) return st.memo.get(key);
  const W = offsetRegions(regionsFromRings([ringOf(outer)], 'nonzero'), g);
  if (!W.length || (dia > 0 && !offsetRegions(W, -(dia / 2 + LEVELS.pocketKeepBackBits * dia), LEVELS.drawTolMm).length)) { // TASK 810: no room for the bit's centre
    const none = { steps: [], paths: [], layout: nested ? 'nested' : 'terraces', zMax, error: 'no-room' };
    st.memo.set(key, none);
    return none;
  }
  const runs = [];
  let ref = -1;
  for (const d of depthList(step, D, t, true)) {
    const i = sectionAt(st, Math.min(d, zMax));
    if (runs.length && sameRegionSets(st.cumulative[ref], st.cumulative[i])) runs[runs.length - 1] = { depth: d, section: i }; // compared with the run's FIRST level
    else { runs.push({ depth: d, section: i }); ref = i; }
  }
  const R0 = runs.map(({ section }) => { const C = st.cumulative[section]; const M = a !== 0 && C.length ? offsetRegions(C, a) : C; return M.length ? diffRegions(W, M) : W; });
  const KM = K ? (a !== 0 ? offsetRegions(K, a) : K) : null; // TASK 1122: the Shaper-cut supports with the allowance (as the rest of the material)
  const R = KM ? R0.map((g) => diffRegions(g, KM)) : R0;
  const r = dia / 2, m = LEVELS.pocketKeepBackBits * dia;
  // terraces: the spot's floor counts the Origin's automatic offset m (every pocket keeps its bit m back from its boundary, so nothing within m of the
  // wall at d_k is ever cut to d_k): E_k = R_k shrunk by m, T_k = E_k minus E_k+1 (exactly the spots a nested pocket k clears and pocket k+1 does not)
  const E = !nested && m > 0 ? R.map((g) => offsetRegions(g, -m, LEVELS.drawTolMm)) : R;
  const steps = [], items = [];
  runs.forEach(({ depth: d }, k) => {
    const pieces = (nested ? R[k].filter((g) => !(k + 1 < runs.length && R[k + 1].some((h) => sameRegionSets([g], [h]))))
      : (k + 1 < runs.length ? diffRegions(E[k], E[k + 1]) : E[k])).filter((g) => regionsArea([g]) > LEVELS.sliverMm2 && (nested || !thinnerThanTol(g)));
    let cut = 0, thin = 0;
    for (const piece of pieces) {
      if (minW > 0 && !offsetRegions([piece], -minW / 2, LEVELS.drawTolMm).length) { thin++; continue; } // (owner turns 2605-2607) narrower than the Min terrace width: not roughed
      let regions = [piece];
      if (!nested && dia > 0) {
        const base = intersectRegions(offsetRegions([piece], m, LEVELS.drawTolMm), R[k]); // (1) its own area + the Origin's offset round it, inside R_k
        const missed = diffRegions([piece], pocketClears(base, r, m)).filter((g) => regionsArea([g]) > LEVELS.sliverMm2);
        regions = missed.length ? unionRegions(base, inAreaOf(piece, R[k], intersectRegions(offsetRegions(missed, 2 * (r + m), LEVELS.drawTolMm), R[k]))) : base; // (2) room for the bit, only there, in its own area
      }
      cut += regionsArea(regions);
      items.push({ depth: d, level: k, region: piece, regions, box: boxOfRing(piece.outer) });
    }
    const holes = R[k].flatMap((g) => g.holes);
    steps.push({ depth: d, pieces: pieces.length, thin, islands: holes.length, small: holes.filter((h) => narrowerThan(h, dia)).length, area: regionsArea(R[k]), cut });
  });
  const paths = depthFirstPerArea(items, R.length ? R[0].map((g) => boxOfRing(g.outer)) : [], { deepestFirst });
  if (K) { // TASK 1122: the SUPPORT PASSES, after every other pass: over each Shaper-cut support grown by the allowance + the room the bit needs to enter (2 (r + m)), a
    // NESTED pocket at every level down to what the Roughing leaves elsewhere (R0: the removal without them); a piece the next level has too is cut there, not here
    const G = intersectRegions(offsetRegions(K, a + 2 * (r + m), LEVELS.drawTolMm), W);
    const at = R0.map((Rk) => intersectRegions(Rk, G).filter((g) => regionsArea([g]) > LEVELS.sliverMm2));
    const sitems = [];
    runs.forEach(({ depth: d }, k) => {
      for (const piece of at[k]) {
        if (k + 1 < runs.length && at[k + 1].some((h) => sameRegionSets([piece], [h]))) continue;
        sitems.push({ depth: d, level: k, region: piece, regions: [piece], box: boxOfRing(piece.outer), support: true });
      }
    });
    paths.push(...depthFirstPerArea(sitems, G.map((g) => boxOfRing(g.outer))));
  }
  const out = { steps, paths, layout: nested ? 'nested' : 'terraces', zMax, error: null };
  st.memo.set(key, out);
  return out;
}

/**
 * levelsContour(levels, { step, depth, smoothing, cutter }) -> { steps: [{ depth, loops: [{ polygon:[{x,y}], outer }], outline }], paths, zMax, error } — Contour
 * from a levels list (header, path 1): a level every `step` (LEVELS.contourStepMm when missing) down to `depth`; its loops = the LINES WRITTEN for the bit at
 * that level (TASK 1082, the placement below: with no `cutter`, or a flat end mill whose loops are never nearer each other than its width, the boundary of the
 * cumulative material there, as before; outer = an outer loop: Outside cut; else a hole: Inside cut). A loop the next deeper level has too (within
 * SAME_OUTLINE_TOL_MM) is cut there, not here (the same outline over consecutive levels = ONE path at the deepest of them: a vertical wall once, at its
 * bottom); a level left with no loop is no level. `paths` = every loop in cutting order, DEPTH-FIRST PER AREA (TASK 1082, BUG-696: the areas = the outer
 * loops of the deepest level, the same loops the passes are, so a smoothed pass is in its own area): [{ depth, level, polygon, outer, box, ring }].
 * `cutter` = { toolDia, shape, angle, extra (the record: taperAngle, shankDia, cornerRadius), offset (the Contour's Offset, base mm) }.
 * TASK 809: `smoothing` (base mm, 0 = off) = the Contour's Smoothing: each level's region is then SMOOTHED (smoothedLevels: one-sided, TASK 1082), its loops
 * the smoothed rings (`ring`: #core/level-smooth.js, `polygon` its sampled curve); the same rule of the same outline (on the smoothed loops) and order.
 * TASK 1124: `leftover` (base mm, CONTOUR_LEFTOVER; none / 0 = as before: `step`, no fill) = the relief Contour's accuracy: (TASK 1154: the levels every `step`, the
 * widest spacing: this engine has no chooser of closer heights) every level but the deepest gets the FILL RINGS of the band it owns (fillRings: at its depth, one contourStepover apart). A level's
 * fill rings come right after its edge loops, ring by ring AWAY from the material (inside out: every ring after the edge loop cuts a stepover-wide strip beside
 * the groove just cut, never a full-width slot, and the next ring to follow is the groove's own shape one stepover out). A ring's path carries `fill` (its
 * number, 1 = the first ring out); a step's loops hold its rings too.
 */
export function levelsContour(levels, { step, depth, smoothing = 0, cutter = null, top = 0, leftover = 0 } = {}) {
  if (!Array.isArray(levels) || !levels.length) return { steps: [], paths: [], zMax: null, error: 'no levels' };
  const st = levelStack(levels), zMax = st.zs[st.zs.length - 1];
  const D = Number(depth) > 0 && depth !== true ? Number(depth) : zMax;
  const h = Number(leftover) > 0 ? Number(leftover) : 0; // TASK 1124
  const s = Number(step) > 0 ? Number(step) : LEVELS.contourStepMm; // TASK 1154: the Step depth, Adaptive heights on or off (on: its fill rings at every level)
  const tol = Number(smoothing) > 0 ? Number(smoothing) : 0;
  const c = cutter || {}, x = c.extra || {};
  const reach = cutterReach(c.shape, c.toolDia, c.angle, c.extra || null);
  const rho = reach.r + (Number(c.offset) || 0); // how far the Origin puts the bit's centre off a written line
  const over = h > 0 ? contourStepover(reach, h) : 0; // TASK 1124: the fill stepover
  const t = Number(top) > 0 ? Number(top) : 0; // TASK 1089: the level grid's origin (depthList; no facing: a Contour has no pass above the part's top)
  const key = ['C', s, D, tol, reach.r, c.shape, c.angle, x.taperAngle, x.shankDia, x.cornerRadius, rho, ...(t ? ['top', t] : []), ...(over ? ['fill', over] : [])].join('|');
  if (st.memo.has(key)) return st.memo.get(key);
  const depths = depthList(s, D, t);
  const seeds = contourSeeds(st, depths, reach, h > 0 ? CONTOUR_PLACE.termShare * h : 0); // per level (shallow to deep) the region Y whose lines are written
  const loopsAt = tol > 0 ? smoothedLevels(seeds, tol, rho) : seeds.map((Y) => plainPasses(Y, rho));
  // TASK 1082: a pass whose bit is narrower near its tip (a ball, a V ...) is placed differently at each level of a VERTICAL wall (a level within the cutter's
  // height below the wall's top sees the wall shorter): such a pass is still the wall's, cut once at the deepest level: a loop whose material (every loop
  // of the level's section of its side within the bit's reach of it, + the Smoothing) is all the next level's section's too is not cut here (the next
  // level's pass of that wall reaches all of it: a cutter's radius never grows less with height, so the deeper pass keeps nearer the wall at every height)
  const sec = depths.map((d) => sectionAt(st, Math.min(d, zMax))), reachMm = reach.r + Math.max(LEVELS.drawTolMm, tol);
  const persists = new Map(); // level k -> per loop of its section: is it a loop of the next level's section too (found once per level)
  const wallOnly = (l, k) => {
    const M = regionLoops(st.cumulative[sec[k]]), N = regionLoops(st.cumulative[sec[k + 1]]);
    if (M === N) return true; // one section read at both levels
    if (!persists.has(k)) persists.set(k, M.map((m) => N.some((q) => q.outer === m.outer && sameOutline(m.polygon, q.polygon))));
    const kept = persists.get(k), b = boxOf(l.polygon);
    let any = false; // the loops of l's side within reach of l (a box test, then the exact one): one that does not go on deeper keeps l here
    for (let i = 0; i < M.length; i++) {
      const m = M[i];
      if (m.outer !== l.outer) continue;
      const c = boxOf(m.polygon);
      if (c[0] > b[2] + reachMm || b[0] > c[2] + reachMm || c[1] > b[3] + reachMm || b[1] > c[3] + reachMm) continue;
      if (kept[i] && any) continue; // already guarded by one that goes on: only a near one that stops can change the answer
      if (!nearestPoints(m.polygon, l.polygon, reachMm, true)) continue;
      if (!kept[i]) return false;
      any = true;
    }
    return any;
  };
  const steps = [], items = [];
  depths.forEach((d, k) => {
    const next = k + 1 < depths.length ? loopsAt[k + 1] : null;
    const edge = !next ? loopsAt[k] : next === loopsAt[k] ? [] : loopsAt[k].filter((l) => !next.some((q) => q.outer === l.outer && sameOutline(l.polygon, q.polygon)) && !wallOnly(l, k));
    const loops = next && over > 0 ? [...edge, ...fillRings(loopsAt[k], next, over, rho)] : edge; // TASK 1124: + the band's fill rings
    if (!loops.length) return;
    for (const l of loops) items.push({ depth: d, level: steps.length, polygon: l.polygon, outer: l.outer, box: boxOf(l.polygon), ring: l.ring || null, ...(l.fill ? { fill: l.fill } : {}) });
    steps.push({ depth: d, loops, outline: loopsAt[k] }); // TASK 809: outline = every loop of the level (those cut deeper too: the material it nests in)
  });
  const deepest = loopsAt.length ? loopsAt[loopsAt.length - 1].filter((l) => l.outer) : [];
  const out = { steps, paths: depthFirstPerArea(items, deepest.map((l) => boxOf(l.polygon))), zMax, error: null };
  st.memo.set(key, out);
  return out;
}

// ── TASK 1082 (BUG-690, BUG-695, BUG-696, Smoothing past the surface): THE CONTOUR'S PLACEMENT, ONE rule for every bit ──
// THE RULE: a pass at depth d puts the bit's tip at d and its CENTRE where the cutter (its side profile, #core/cutter-profile.js cutterReach: the radius
// rho(h) of its cross-section h above its tip) touches the design without entering it anywhere: the centre stays out of F(d) = the union, over the material
// standing at a depth u <= d, of that material grown by rho(d - u): the tool-centre field T(p) = max over q within the bit of (H(q) - h(|p - q|)) (the
// inverse offset / drop cutter) read at d, of every island and hole of the level TOGETHER (so a pass never enters a neighbouring island: BUG-690).
// WHAT THE LEVELS SAY (the only height data a levels part has: each section's cumulative material C_j, the material at depth z_j): the design surface passes
// through C_j's outline at z_j where that outline is a slope's level line; between two lines it is not known. Read as the lines alone (the drop cutter on
// the sections), a round tip would dip into the band between two lines: on a plane whose two lines are rho(band) apart, a ball's tip goes a quarter of the
// band's height (dz / 4, whatever its radius) under the plane between them; so each line is read CONTOUR_PLACE.bandShare of its band (the height to the
// section above it) higher: a ball then never enters a planar slope, and a surface that bulges between two sections is followed to within that bulge less
// a quarter band (a V-bit's straight sides never dip between two lines of a plane: for it the share is margin). Where an outline is a WALL (within CONTOUR_PLACE.wallTolMm
// of the next deeper section's: a vertical or near-vertical wall) the wall's top edge may stand anywhere in the band above it, so the pieces of that band
// which touch a wall are read at the band's top (standingAt); a level between two sections reads the deeper section's material at the shallower one's depth.
// A flat end mill (rho = r at every height) reads C at d alone: today's offset by r, exactly.
// THE LINE WRITTEN: a Contour pass is an Outside / Inside cut the ORIGIN offsets by r (+ the Offset), one line at a time; so the line is the boundary of a
// region Y with dilate(Y, r) covering F: each term (X, rho) is X grown by rho - r where rho > r (a tapered bit's cone), shrunk by r - rho where rho < r but
// never losing what is thinner than that (shrinkSafe), Y = their union; each level's Y also holds the shallower level's (a level's passes nest in the next
// deeper level's: Smoothing's nesting holds). Then (bridgesOf) two loops bordering the same free space nearer than 2 (r + offset) are joined by a BRIDGE (a
// CONTOUR_PLACE.bridgeMm wide strip between their nearest points: the Origin offsets them as ONE line, so neither pass enters the other's band), and a hole
// with no room for the bit's centre is no pass.
// wallTolMm: an outline this near the next deeper section's is a wall; arcTolMm: the placement's offsets' round joins within this of the true arc (a grown
// region is short of it by at most this); residueMm: a part of a term's material thinner than this (the drawing tolerance: the slicer's stair-step, a
// polygon's chord) is noise, not a feature the bit must keep off; bridgeMm: a bridge's width; bandShare: the share of a section's band its line is read higher.
// TASK 1124: termShare: with a Leftover (a relief's fine levels: a tall bit reads dozens of sections above each level), the terms whose radii lie within this share
// of the leftover of the radius their run starts at are read as ONE (contourSeeds): the run's deepest material at the run's largest radius. It holds every term
// of the run (the bit kept off by at most that share of the leftover more, where those terms are the ones the bit touches: a steep wall), and the unions of
// dozens of nearly coincident outlines (most of the time a fine Contour took) are gone. Without a Leftover: every term, as before.
export const CONTOUR_PLACE = Object.freeze({ wallTolMm: LEVELS.drawTolMm, arcTolMm: 0.01, residueMm: LEVELS.drawTolMm, bridgeMm: 0.01, bandShare: 0.25, termShare: 0.5 });

// the material that may stand at z_j or shallower (the header): C_j + the pieces of the band below it (C_j+1 minus C_j) that touch a WALL of section j+1
// (where it is within wallTolMm of section j+2's outline; the deepest band: every piece, nothing below it is known). Memoised per stack; TASK 1103: made once per
// CONTENT of the three sections it reads (standingKey): a section of the same content as one made before takes its pieces (a copy of the list: each section's
// own object, as when made)
const standingKey = (st, j) => { const n = st.cid.length; return `A${st.cid[j]}|${j + 1 < n ? st.cid[j + 1] : ''}|${j + 2 < n ? st.cid[j + 2] : ''}`; };
function standingAt(st, j) {
  const key = 'A|' + j;
  if (st.memo.has(key)) return st.memo.get(key);
  const C = st.cumulative, n = C.length, tol = CONTOUR_PLACE.arcTolMm, ck = standingKey(st, j);
  let A = C[j];
  if (st.memo.has(ck)) { const made = st.memo.get(ck); if (made) A = made.slice(); } // made = null: no piece of the band stands (C_j itself)
  else {
    if (j + 1 < n) {
      const band = diffRegions(C[j + 1], C[j]).filter((g) => regionsArea([g]) > LEVELS.sliverMm2);
      if (band.length) {
        const wall = j + 2 < n ? diffRegions(C[j + 1], offsetRegions(C[j + 2], -CONTOUR_PLACE.wallTolMm, tol)) : C[j + 1];
        const touch = wall.length ? intersectRegions(band, wall).filter((g) => regionsArea([g]) > LEVELS.sliverMm2) : [];
        const boxes = touch.map((g) => boxOfRing(g.outer));
        const meets = (b) => boxes.some((t) => t[0] <= b[2] && b[0] <= t[2] && t[1] <= b[3] && b[1] <= t[3]);
        const at = band.filter((g) => meets(boxOfRing(g.outer)) && regionsArea(intersectRegions([g], touch)) > LEVELS.sliverMm2);
        if (at.length) A = unionRegions(C[j], at);
      }
    }
    st.memo.set(ck, A === C[j] ? null : A);
  }
  st.memo.set(key, A);
  return A;
}
// X shrunk by a (> 0) without losing its parts thinner than 2 a: its eroded core + what the opening of X drops (whole, less its noise: what is thinner than
// CONTOUR_PLACE.residueMm), so dilate(result, a + rho) covers dilate(X, rho) for any rho >= 0 (to that noise)
function shrinkSafe(X, a) {
  const tol = CONTOUR_PLACE.arcTolMm, h = CONTOUR_PLACE.residueMm / 2;
  const E = offsetRegions(X, -a, tol);
  const rest = (E.length ? diffRegions(X, offsetRegions(E, a, tol)) : X).filter((g) => regionsArea([g]) > LEVELS.sliverMm2);
  const kept = rest.length ? offsetRegions(offsetRegions(rest, -h, tol), h, tol) : [];
  return [...E, ...kept];
}
// per level depth (shallow to deep) the region Y of the header. A level whose only term is the cumulative material at its depth read at the bit's own radius
// (a flat end mill) is that material ITSELF (the same object: its loops are found once, and two levels of one section are one). TASK 1103: a term's region
// (its material grown / shrunk) and a level's union of terms are made once per CONTENT in this call (`made`: keyed by the sections' content ids, contentIds,
// and the radius): the levels of a vertical wall read the same sections at the same heights; a union made before is taken as a copy (each level's own object)
function contourSeeds(st, depths, reach, merge = 0) { // TASK 1124: merge = the radius span of a run of terms read as one (CONTOUR_PLACE.termShare)
  const zs = st.zs, C = st.cumulative, r = reach.r, cid = st.cid;
  const isMaterial = (Y) => C.includes(Y);
  const made = new Map(), once = (key, make) => { if (!made.has(key)) made.set(key, make()); return made.get(key); };
  const out = [];
  for (const d of depths) {
    const i = sectionAt(st, d), terms = []; // nested: each term's region holds the next one's (C_i holds A_i-1 holds C_i-1 ...)
    // the band holding d: a section at d (or d below every section) stands at its own depth; else the deeper section's material may stand as high as the one above
    const lift = (k) => CONTOUR_PLACE.bandShare * (zs[k] - (k > 0 ? zs[k - 1] : 0)); // a line read a share of its band higher (the header)
    terms.push({ X: () => C[i], id: 'C' + cid[i], h: zs[i] > d + Z_EPS ? d - (i > 0 ? zs[i - 1] : 0) : Math.max(0, d - zs[i]) + lift(i) });
    let j = i - 1;
    for (; j >= 0 && !(terms[terms.length - 1].h >= reach.height); j--) { const k = j; terms.push({ X: () => standingAt(st, k), id: standingKey(st, k), h: d - zs[k] + lift(k) }); }
    if (j < 0 && !(terms[terms.length - 1].h >= reach.height)) terms.push({ X: () => C[0], id: 'C' + cid[0], h: d }); // the top: the first section's material may stand at the surface
    let kept = [];
    let most = -Infinity;
    for (const t of terms) { // a radius within half the noise of the bit's (residueMm / 2) is read as the bit's: its material itself, not shrunk (a term less)
      const at = reach.radiusAt(t.h), rho = at < r && at >= r - CONTOUR_PLACE.residueMm / 2 ? r : at;
      if (rho > most + 1e-9) { kept.push({ X: t.X, id: t.id, rho }); most = rho; }
    }
    if (merge > 0) { // TASK 1124: a run of terms whose radii lie within `merge` of its first's = its first (deepest) material at its last (largest) radius
      const runs = [];
      for (const t of kept) { const run = runs[runs.length - 1]; if (run && t.rho - run.from <= merge) run.rho = t.rho; else runs.push({ X: t.X, id: t.id, rho: t.rho, from: t.rho }); }
      kept = runs;
    }
    const region = ({ X, id, rho }) => (rho > r + 1e-9 ? once(`G${id}|${rho - r}`, () => offsetRegions(X(), rho - r, CONTOUR_PLACE.arcTolMm)) : rho < r - 1e-9 ? once(`S${id}|${r - rho}`, () => shrinkSafe(X(), r - rho)) : X());
    let Y = kept.length === 1 && Math.abs(kept[0].rho - r) <= 1e-9 ? kept[0].X() // the material itself (a flat end mill)
      : once('U' + kept.map((t) => `${t.id}@${t.rho}`).join(';'), () => unionRegions(kept.flatMap(region))).slice();
    const prev = out[out.length - 1];
    if (prev && prev !== Y && !(isMaterial(prev) && isMaterial(Y))) Y = unionRegions(Y, prev); // the shallower level's region nests in this one's
    out.push(Y);
  }
  return out;
}

// the BRIDGES of a level's loops for a centre rho off its lines (the header): rings [{ polygon: [{x,y}], outer, region (the index of its region) }] -> regions:
// a strip joining each two rings of different regions that border the same free space (the outside, or one hole and the islands in it) nearer than 2 rho, where
// no other loop stands between their nearest points (that loop's own bridges join them)
function bridgesOf(rings, rho) {
  const out = [];
  if (!(rho > 0) || rings.length < 2) return out;
  const W = 2 * rho, n = rings.length;
  const box = rings.map((l) => boxOf(l.polygon));
  const area = rings.map((l) => Math.abs(signedArea(l.polygon)));
  // the free space each ring borders: a hole's own (its index), an outer's = the smallest hole of another region it lies in (else -1: the outside). TASK 1124: an island
  // lies in a hole when ANY of its points does (its box meeting the hole's): two Smoothing curves may cross where an island touches its hole's wall (0.05 mm levels: a
  // smoothed island 0.36 mm across met the wall of the trough it stands in, its first point just outside it), and read as outside, the two were never joined: the
  // island's pass, cut alone, swung its bit into the wood round the trough (0.28 mm into the wave part, task 1124's 1076 hunt)
  const space = rings.map((l, a) => {
    if (!l.outer) return a;
    let best = -1;
    for (let b = 0; b < n; b++) {
      if (rings[b].outer || rings[b].region === l.region) continue;
      const B = box[b], A = box[a];
      if (A[0] > B[2] || B[0] > A[2] || A[1] > B[3] || B[1] > A[3] || !l.polygon.some((q) => inPoly(q, rings[b].polygon))) continue;
      if (best < 0 || area[b] < area[best]) best = b;
    }
    return best;
  });
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
    if (space[a] !== space[b] || rings[a].region === rings[b].region) continue;
    const A = box[a], B = box[b];
    if (A[0] > B[2] + W || B[0] > A[2] + W || A[1] > B[3] + W || B[1] > A[3] + W) continue;
    const near = nearestPoints(rings[a].polygon, rings[b].polygon, W);
    if (!near || near.d >= W - 1e-6) continue;
    if (rings.some((l, k) => k !== a && k !== b && space[k] === space[a] && crossesRing(near.p, near.q, l.polygon, box[k]))) continue;
    out.push(...strip(near.p, near.q, CONTOUR_PLACE.bridgeMm));
  }
  return out;
}
// the holes among the rings whose bit centre (rho inside them) has no room: no pass. TASK 1103: read from the loop's own centre path (contourCentres: the same
// offset the hole's Inside cut draws and its bit room reads, made once)
const roomlessOf = (rings, rho) => new Set(rho > 0 ? rings.map((l, a) => (!l.outer && !contourCentres(l.polygon, -rho).length ? a : -1)).filter((a) => a >= 0) : []);
const inPoly = (p, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; };
// the nearest points of two closed polygons when nearer than W (a grid of A's edges, W cells): { p (on A), q (on B), d } | null. TASK 1103: `any` = only WHETHER
// they are nearer than W (the first pair found nearer). A pair of edges whose boxes stand farther apart than the nearest pair found yet (or than W) is not
// measured: the boxes' gap is never more than the edges' distance, so it could not be nearer (NEAR_SLACK_MM covers the rounding): the same answer, pair for pair
const NEAR_SLACK_MM = 1e-9;
function nearestPoints(A, B, W, any = false) {
  const cells = new Map(), key = (i, j) => i * 1048576 + j, cell = Math.max(W, 1e-3), nA = A.length;
  A.forEach((a, k) => { const b = A[(k + 1) % nA]; for (let i = Math.floor(Math.min(a.x, b.x) / cell); i <= Math.floor(Math.max(a.x, b.x) / cell); i++) for (let j = Math.floor(Math.min(a.y, b.y) / cell); j <= Math.floor(Math.max(a.y, b.y) / cell); j++) { const kk = key(i, j); let l = cells.get(kk); if (!l) cells.set(kk, (l = [])); l.push(k); } });
  let best = null, bound = W + NEAR_SLACK_MM;
  const seen = new Set();
  for (let m = 0; m < B.length; m++) {
    const c = B[m], e = B[(m + 1) % B.length];
    const cx0 = Math.min(c.x, e.x), cx1 = Math.max(c.x, e.x), cy0 = Math.min(c.y, e.y), cy1 = Math.max(c.y, e.y);
    seen.clear();
    for (let i = Math.floor(cx0 / cell) - 1; i <= Math.floor(cx1 / cell) + 1; i++) for (let j = Math.floor(cy0 / cell) - 1; j <= Math.floor(cy1 / cell) + 1; j++) {
      for (const k of cells.get(key(i, j)) || []) {
        if (seen.has(k)) continue;
        seen.add(k);
        const a = A[k], b = A[(k + 1) % nA];
        const gx = Math.max(0, cx0 - Math.max(a.x, b.x), Math.min(a.x, b.x) - cx1), gy = Math.max(0, cy0 - Math.max(a.y, b.y), Math.min(a.y, b.y) - cy1);
        if (gx * gx + gy * gy > bound * bound) continue;
        const s = segSegNearest(a, b, c, e);
        if (!best || s.d < best.d) {
          best = s;
          if (s.d < W) { if (any) return s; bound = s.d + NEAR_SLACK_MM; }
        }
      }
    }
  }
  return best && best.d < W ? best : null;
}
// the nearest points of segments ab and ce (they do not cross: the loops of one region set never do): the first nearest of the four end-to-segment feet
function segSegNearest(a, b, c, e) {
  let bp = null, bq = null, bd = Infinity, fx = 0, fy = 0;
  const foot = (p, u, v) => { const vx = v.x - u.x, vy = v.y - u.y, L = vx * vx + vy * vy; const t = L ? Math.max(0, Math.min(1, ((p.x - u.x) * vx + (p.y - u.y) * vy) / L)) : 0; fx = u.x + t * vx; fy = u.y + t * vy; };
  const end = (p, onA) => { const d = onA ? Math.hypot(p.x - fx, p.y - fy) : Math.hypot(fx - p.x, fy - p.y); if (bp === null || d < bd) { bd = d; if (onA) { bp = p; bq = P(fx, fy); } else { bp = P(fx, fy); bq = p; } } };
  foot(a, c, e); end(a, true);
  foot(b, c, e); end(b, true);
  foot(c, a, b); end(c, false);
  foot(e, a, b); end(e, false);
  return { p: bp, q: bq, d: bd };
}
// does the open segment pq cross the polygon (its box given)?
function crossesRing(p, q, poly, b) {
  if (Math.max(p.x, q.x) < b[0] || Math.min(p.x, q.x) > b[2] || Math.max(p.y, q.y) < b[1] || Math.min(p.y, q.y) > b[3]) return false;
  const o = (a, c, e) => (c.x - a.x) * (e.y - a.y) - (c.y - a.y) * (e.x - a.x);
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j], c = poly[i];
    if ((o(p, q, a) > 0) !== (o(p, q, c) > 0) && (o(a, c, p) > 0) !== (o(a, c, q) > 0)) return true;
  }
  return false;
}
// a strip w wide along pq, reaching w past each end (into the loops it joins) -> regions; BUG-772: two loops that touch (their nearest points nearer than w: no
// direction to run along) get a square 2 w wide over the point, which overlaps both (a strip of no length had no area: the touching loops stayed two)
function strip(p, q, w) {
  const L0 = Math.hypot(q.x - p.x, q.y - p.y);
  if (L0 < w) { const c = P((p.x + q.x) / 2, (p.y + q.y) / 2); return regionsFromRings([[[c.x - w, c.y - w], [c.x + w, c.y - w], [c.x + w, c.y + w], [c.x - w, c.y + w], [c.x - w, c.y - w]]], 'nonzero'); }
  const L = L0, ux = (q.x - p.x) / L, uy = (q.y - p.y) / L, nx = -uy * (w / 2), ny = ux * (w / 2);
  const a = P(p.x - ux * w, p.y - uy * w), b = P(q.x + ux * w, q.y + uy * w);
  return regionsFromRings([[[a.x + nx, a.y + ny], [b.x + nx, b.y + ny], [b.x - nx, b.y - ny], [a.x - nx, a.y - ny], [a.x + nx, a.y + ny]]], 'nonzero');
}
// the loops of a plain level's region (Smoothing off): bridged (bridgesOf, until none is left), the roomless holes dropped; a region that needs neither keeps
// its own loops (regionLoops)
const PASSES = new WeakMap(); // region list -> Map(rho -> { loops, roomless })
const BRIDGE_ROUNDS = 8;      // bridging joins loops; a join that makes another pair of loops bridgeable is found in the next round
// TASK 1124: + the roomless holes themselves (`roomless`: their polygons), which a closing fill ring's last loop is made from (fillRings)
function bridgedPasses(Y, rho) {
  let byRho = PASSES.get(Y);
  if (!byRho) { byRho = new Map(); PASSES.set(Y, byRho); }
  if (byRho.has(rho)) return byRho.get(rho);
  let R = Y, loops = regionLoops(R);
  for (let it = 0; it < BRIDGE_ROUNDS; it++) {
    const b = bridgesOf(loops.map((l, k) => ({ ...l, region: regionOfLoop(R, k) })), rho);
    if (!b.length) break;
    R = unionRegions(R, b); loops = regionLoops(R);
  }
  const roomless = roomlessOf(loops, rho);
  const out = { loops: roomless.size ? loops.filter((l, k) => !roomless.has(k)) : loops, roomless: loops.filter((l, k) => roomless.has(k)).map((l) => l.polygon) };
  byRho.set(rho, out);
  return out;
}
const plainPasses = (Y, rho) => bridgedPasses(Y, rho).loops;

// ── TASK 1124: the FILL RINGS of a level (CONTOUR_LEFTOVER, the header there; levelsContour) ──
// THE BAND a level k owns = the ground between its lines and the next deeper level's: B (the region the next level's lines bound) minus A (this level's).
// Its surface stands between the two levels' depths: it is cut at THIS level's depth (no deeper: the ground there may stand up to it). Outside B nothing stands
// above the next level's depth, so a pass at this level's depth may cross B's edge freely; inside A it may not (A's lines are the placement's: the bit
// touches the design there without entering it).
// THE RINGS: ring i (i = 1, 2, ...) = the loops of A grown by i x the stepover (A's own lines are ring 0: the level's edge loops), so ring i's centre path is i
// stepovers off the edge loop's, and a point of the band within half a stepover of a centre path keeps at most the leftover under the bit there (contourStepover).
// Ring i is made only while some of the band lies beyond ring i - 1's reach (NEED_i = B minus A grown by i s + r - s / 2: r the bit's offset from a line), and
// of its loops only those with some of NEED_i within their reach (an outer loop: NEED_i within r + s / 2 outside it; a hole: NEED_i inside it): a ring never
// goes on round an island whose own band is filled. A ring's loops are the bridged passes of its region (bridgedPasses: two loops nearer than 2 r joined, as a
// level's own: the Origin offsets each line alone). A hole of a ring the bit has no room in (narrower than the bit) still holding some of NEED_i gets ONE
// CLOSING loop instead: that hole grown by the least amount (to 0.01 mm, at most one stepover) that gives the bit room, so the band's last strip in a narrow
// hole is reached too.
// A ring never comes nearer the material than the edge loop: its region holds A (every ring's lines are on the wood-free side of A's), the same placement.
const AREA = new WeakMap(); // a level's loops (never mutated) -> the region they bound
const loopsArea = (loops) => { let a = AREA.get(loops); if (!a) { a = loops.length ? regionsFromRings(loops.map((l) => ringOf(l.polygon)), 'evenodd') : []; AREA.set(loops, a); } return a; };
const FILL_CLOSE_UM = 10; // the closing loop's growth is found to 0.01 mm (bisection in 10 micron steps)
function fillRings(Aloops, Bloops, over, rho) {
  const out = [];
  if (!(over > 0) || !Aloops.length || Aloops === Bloops) return out;
  const A = loopsArea(Aloops), B = loopsArea(Bloops), tol = CONTOUR_PLACE.arcTolMm, half = over / 2;
  let closed = []; // the holes a closing loop was made for: no later ring's (they only shrink there)
  let G = A; // ring i's region: A grown by i stepovers, each from the last (a grown region is smooth: growing it again is quick; the round joins short of the
  // true arc by at most arcTolMm each time keep a ring nearer the last, never nearer A)
  for (let i = 1; ; i++) {
    G = offsetRegions(G, over, tol);
    let need = diffRegions(B, offsetRegions(G, rho - half, tol));
    if (closed.length && need.length) need = diffRegions(need, closed);
    need = need.length ? offsetRegions(need, -CONTOUR_PLACE.residueMm / 2, tol).filter((g) => regionsArea([g]) > LEVELS.sliverMm2) : need; // what is thinner than the residue is noise
    if (!need.length) break;
    const needBoxes = need.map((g) => boxOfRing(g.outer)), needPolys = need.map((g) => ptsOf(g.outer));
    const { loops, roomless } = bridgedPasses(G, rho);
    const near = (l) => {
      const b = boxOf(l.polygon), w = l.outer ? rho + half : 0;
      return needBoxes.some((n, k) => (l.outer
        ? n[0] <= b[2] + w && b[0] <= n[2] + w && n[1] <= b[3] + w && b[1] <= n[3] + w && (inPoly(needPolys[k][0], l.polygon) === false) && (nearestPoints(needPolys[k], l.polygon, w, true) || inPoly(l.polygon[0], needPolys[k]))
        : boxIn([n[0], n[1], n[2], n[3]], b) && inPoly(needPolys[k][0], l.polygon)));
    };
    for (const l of loops) if (near(l)) out.push({ polygon: l.polygon, outer: l.outer, ring: null, fill: i });
    for (const H of roomless) { // a hole the bit has no room in: its closing loop, when some of NEED_i lies inside it
      const h = { polygon: H, outer: false };
      if (!near(h)) continue;
      const grown = (um) => { const g = offsetPolygonRound(H.map((p) => [p.x, p.y]), um / 1000, tol); return g.length === 1 ? ptsOf(g[0]) : null; };
      const roomy = (poly) => poly && contourCentres(poly, -rho).length > 0;
      let lo = 0, hi = Math.ceil(over * 1000 / FILL_CLOSE_UM) * FILL_CLOSE_UM; // the hole grown by hi microns (one stepover, rounded up) had room: ring i - 1's
      closed = unionRegions(closed, regionOf(H));
      if (!roomy(grown(hi))) continue;
      while (hi - lo > FILL_CLOSE_UM) { const mid = Math.round((lo + hi) / 2 / FILL_CLOSE_UM) * FILL_CLOSE_UM; if (mid <= lo || mid >= hi) break; if (roomy(grown(mid))) hi = mid; else lo = mid; }
      out.push({ polygon: grown(hi), outer: false, ring: null, fill: i });
    }
  }
  return out;
}
// the index of the region loop k of regionLoops(Y) belongs to
function regionOfLoop(Y, k) { let n = 0; for (let g = 0; g < Y.length; g++) { n += 1 + Y[g].holes.length; if (k < n) return g; } return -1; }

// a smoothed ring's sampled polygon without the vertices the booleans leave within Clipper's grid of a neighbour or of the line through its neighbours (a
// crossing's lone point beside a run: ClipperLib CleanPolygon at its default distance, sqrt 2 grid steps): its offset (the drawn centre path, the 3D) is then
// Clipper's clean one (such a vertex left a spike back to it in the offset); the written curve (`ring`) is unchanged
const cleanPts = (ring) => ClipperLib.Clipper.CleanPolygon(ring.slice(0, -1).map((q) => ({ X: Math.round(q[0] * CLIP_SCALE), Y: Math.round(q[1] * CLIP_SCALE) }))).map((v) => P(v.X / CLIP_SCALE, v.Y / CLIP_SCALE));
// TASK 809 / 1082: the SMOOTHED passes of each level (seeds: the regions Y, shallow to deep, each holding the one before), deepest first: S_k = Y_k grown by
// LEVEL_SMOOTH.contourGrowShare of the tolerance, fitted within the rest (#core/level-smooth.js smoothRegions: each loop, outer minus holes, one union: so
// the curve stays on the wood-free side of Y_k's lines, never into them), then INTERSECTED with the next deeper level's S (intersectSmoothed: a level's loops
// never cross the next level's; where they meet they share the deeper curve; it holds Y_k: Y_k is inside Y_k+1, inside S_k+1). A loop that IS a loop of
// the next deeper level (the same outline, SAME_OUTLINE_TOL_MM: a vertical wall) takes that loop's fitted ring, so the same wall is the same curve at both
// levels (and the rule of the same outline still finds it). Then each level's loops bridged (bridgesOf: straight strips, unionSmoothed) and its roomless
// holes dropped. -> per level [{ polygon, outer, ring }].
function smoothedLevels(seeds, tol, rho) {
  const grow = tol * LEVEL_SMOOTH.contourGrowShare, fitTol = tol - grow;
  const out = new Array(seeds.length);
  let deeper = null; // { Y, regions (smoothed), fits: [{ outer, poly, ring }], loops }
  for (let k = seeds.length - 1; k >= 0; k--) {
    const Y = seeds[k];
    if (deeper && deeper.Y === Y) { out[k] = deeper.loops; continue; } // the same region (a flat end mill's two levels of one section)
    const grown = offsetRegions(Y, grow, CONTOUR_PLACE.arcTolMm);
    const fits = [];
    const fit = (ring, isOuter) => {
      const poly = ptsOf(ring);
      const same = deeper && deeper.fits.find((f) => f.outer === isOuter && sameOutline(poly, f.poly));
      const sm = same ? same.ring : smoothRing(ring, fitTol);
      fits.push({ outer: isOuter, poly, ring: sm });
      return sm;
    };
    const own = smoothRegions(grown, fitTol, { fit });
    const regions = deeper ? intersectSmoothed(own, deeper.regions, fitTol, grown) : own;
    const ringsOf = (R) => R.flatMap((g, i) => [{ polygon: cleanPts(g.outer.poly), outer: true, ring: g.outer, region: i }, ...g.holes.map((h) => ({ polygon: cleanPts(h.poly), outer: false, ring: h, region: i }))]);
    let R = regions, rings = ringsOf(R);
    for (let it = 0; it < BRIDGE_ROUNDS; it++) {
      const b = bridgesOf(rings, rho);
      if (!b.length) break;
      R = unionSmoothed(R, smoothRegions(unionRegions(b), 0), fitTol); rings = ringsOf(R);
    }
    const roomless = roomlessOf(rings, rho);
    const loops = rings.filter((l, a) => !roomless.has(a)).map(({ polygon, outer, ring }) => ({ polygon, outer, ring }));
    out[k] = loops;
    deeper = { Y, regions, fits, loops };
  }
  return out;
}

// ── the CUTS (deriveCuts' result for a Roughing / Contour record): what the export writes (`geom`), what Prepare and the 3D Review draw (the footprint
// comes from `centers` / `sweep`, #core/profile-model deriveCutFootprint: Clipper offsets, so a wavy part outline or an island narrower than the bit is
// drawn too, where the simple-loop #core/polygon-offset returns nothing); `terrace` = its level { index, count, depth, label } as a stepped cut's ──
const lazy = (o, name, make) => { let v; Object.defineProperty(o, name, { enumerable: true, configurable: true, get: () => (v === undefined ? (v = make()) : v) }); return o; };
// TASK 1083: a level's element's CENTRE geometry (a pocket element's centre regions, a contour loop's centre rings), made ONCE per source and signed keep-back
// (the bit radius + the Origin's offset): the bit room rule (bitHasRoom) reads every element's centre path on every derivation (an export too). The sources are a
// memoised levels result's regions / loop polygons (levelsRoughing's paths, smoothedRoughing's, levelsContour's), never mutated; so is what is kept here.
const CENTRES = new WeakMap(); // source -> Map(keep -> centre geometry)
function centresOnce(source, keep, make) {
  let byKeep = CENTRES.get(source);
  if (!byKeep) { byKeep = new Map(); CENTRES.set(source, byKeep); }
  if (!byKeep.has(keep)) byKeep.set(keep, make());
  return byKeep.get(keep);
}
function levelPocketCut(reg, rec, terrace, smoothD = null) { // TASK 809: smoothD = the smoothed region's path (its rings' cubics), reg its sampled rings
  const outerPoly = ptsOf(reg.outer), holePolys = reg.holes.map(ptsOf);
  const d = smoothD || [outerPoly, ...holePolys].map(polyToPathD).join(' '); // Clipper winds a hole opposite to its outer (TASK 786's rule holds)
  const r = (Number(rec.toolDia) || 0) / 2, margin = (Number(rec.cutOffset) || 0) + (Number(rec.autoOffset) || 0); // the pocket footprint's rule (TASK 452)
  const cut = { kind: 'profile', cutType: 'pocket', isCompound: true, isHole: false, outerPoly, holePolys, outerOffsetSide: -1, holeOffsetSide: 1,
    rec: { ...rec, cutType: 'pocket', cutDepth: terrace.depth }, d, geom: { tag: 'path', a: `d="${d}"` }, terrace };
  let centre = null;
  const centreOf = () => centre || (centre = r > 0 ? centresOnce(reg, r + margin, () => offsetRegions([reg], -(r + margin), LEVELS.drawTolMm)) : []);
  const memo = new Map();
  lazy(cut, 'centers', () => centreOf().flatMap((g) => [g.outer, ...g.holes]).map((ring) => ({ points: ptsOf(ring), closed: true })));
  cut.sweep = (w) => { if (!memo.has(w)) memo.set(w, w > 0 ? offsetRegions(centreOf(), w, LEVELS.drawTolMm).flatMap((g) => [g.outer, ...g.holes]).map(ptsOf) : []); return memo.get(w); };
  // TASK 1083 (bitHasRoom): the ORIGIN's room: the element kept back by the bit radius + the user's offset + the Origin's automatic offset (LEVELS.pocketKeepBackBits:
  // always applied by the Origin, never written; the drawn `centers` above take it from the record, which only the app's effective record carries, not the export's)
  const keep = r + ((Number(rec.cutOffset) || 0) + 2 * r * LEVELS.pocketKeepBackBits); // = r + margin on the app's effective record (autoOffset = toolDia x the same quarter)
  lazy(cut, 'room', () => !(r > 0) || centresOnce(reg, keep, () => offsetRegions([reg], -keep, LEVELS.drawTolMm)).length > 0);
  return cut;
}
// a closed ring [[x,y],...] (closing point repeated) reduced to the fewest points within `tol` of it (Douglas-Peucker, split at its point farthest from the
// first): the DRAWN centre path of a contour (LEVELS.drawTolMm; sweeping a 2,700-point loop for each slice of a ball nose made the rose's Review take a minute)
function reduceRing(ring, tol) {
  const pts = ring.slice(0, -1), n = pts.length;
  if (n <= 8) return ring;
  const seg = (p, a, b) => distToSeg(P(p[0], p[1]), P(a[0], a[1]), P(b[0], b[1]));
  let far = 0, fd = -1;
  for (let k = 1; k < n; k++) { const d = Math.hypot(pts[k][0] - pts[0][0], pts[k][1] - pts[0][1]); if (d > fd) { fd = d; far = k; } }
  const keep = new Uint8Array(n); keep[0] = 1; keep[far] = 1;
  const stack = [[0, far], [far, n]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let worst = -1, at = -1;
    for (let k = a + 1; k < b; k++) { const d = seg(pts[k], pts[a], pts[b % n]); if (d > worst) { worst = d; at = k; } }
    if (worst > tol) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  const out = pts.filter((_, k) => keep[k]);
  return out.length >= 3 ? [...out, out[0]] : ring;
}
// a contour loop's CENTRE path: its polygon offset by `keep` (signed: the bit radius + the Offset, + outside, - inside) at the drawing tolerance, each ring reduced
// (reduceRing); made once per polygon and keep (centresOnce: TASK 1083 the cut's centres and bit room, TASK 1103 the placement's roomless holes read the same one)
const contourCentres = (polygon, keep) => centresOnce(polygon, keep, () => offsetPolygonRound(polygon.map((p) => [p.x, p.y]), keep, LEVELS.drawTolMm).map((ring) => reduceRing(ring, LEVELS.drawTolMm)));
// TASK 1124 (task 1123 E: hairline overcuts in the 3D Review at steep walls, never in the file): the DRAWN centre path of a contour (its `centers`: Prepare, the 3D Review)
// is ONE-SIDED: the offset pushed off the material by what its round joins (arcTolMm, short of the arc) and its reduction (half the drawing tolerance) may take back,
// so it stays between `keep` and keep + arcTolMm + 2 DRAWN_REDUCE_MM = 0.11 mm (never nearer the material than the Origin's own path: the Review shows at most that
// much more wood there, never a cut the file does not make). The bit room rule keeps reading contourCentres (what the export writes is unchanged).
// The line is first CLEANED (Clipper's CleanPolygon, as cleanPts below: a vertex within Clipper's grid of the line through its neighbours goes): Clipper's offset of a
// concave vertex that lies in line with its neighbours keeps a NEEDLE back to the vertex itself (the drawn centre path then dips a whole bit radius into the material:
// the 3D Review carved a needle-thin cut the file never makes; 0.05 mm levels have many such vertices). The written line is unchanged.
const DRAWN_REDUCE_MM = LEVELS.drawTolMm / 2, DRAWN_SLACK_MM = CONTOUR_PLACE.arcTolMm + DRAWN_REDUCE_MM; // (reduced within 0.02 mm instead: the coin's Review took 6.1 s to build, 2.9 s so)
const cleanLine = (polygon) => ClipperLib.Clipper.CleanPolygon(polygon.map((p) => ({ X: Math.round(p.x * CLIP_SCALE), Y: Math.round(p.y * CLIP_SCALE) }))).map((v) => [v.X / CLIP_SCALE, v.Y / CLIP_SCALE]);
const drawnCentres = (polygon, keep) => centresOnce(polygon, `drawn${keep}`, () => offsetPolygonRound(cleanLine(polygon), keep + Math.sign(keep) * DRAWN_SLACK_MM, CONTOUR_PLACE.arcTolMm).map((ring) => reduceRing(ring, DRAWN_REDUCE_MM)));
function levelContourCut(polygon, outer, rec, terrace, ring = null) { // TASK 809: ring = the smoothed ring (its cubics are the path), polygon its sampled curve
  const cutType = outer ? 'exterior' : 'interior', side = outer ? 1 : -1;
  const r = (Number(rec.toolDia) || 0) / 2, off = Number(rec.cutOffset) || 0;
  const cut = { kind: 'loop', polygon, cutType, offsetSide: side, isHole: !outer, isCompound: false, rec: { ...rec, cutType, cutDepth: terrace.depth },
    geom: { tag: 'path', a: `d="${ring && ring.segs ? ringPathD(ring.segs) : polyToPathD(polygon)}"` }, terrace };
  const memo = new Map();
  lazy(cut, 'centers', () => (r > 0 ? drawnCentres(polygon, side * (r + off)).map((ring) => ({ points: ptsOf(ring), closed: true })) : [])); // TASK 1083: made once (centresOnce); TASK 1124: one-sided (drawnCentres)
  lazy(cut, 'room', () => !(r > 0) || contourCentres(polygon, side * (r + off)).length > 0); // TASK 1083 (bitHasRoom): the Origin's room = its centre path (an Outside / Inside cut has no automatic offset)
  cut.sweep = (w) => { // the band the bit sweeps along its centre path (hold-part sweeper's rule, at the drawing tolerance)
    if (!memo.has(w)) memo.set(w, w > 0 ? sweepPaths(cut.centers.map((c) => ({ points: c.points.map((p) => [p.x, p.y]), closed: true })), w, LEVELS.drawTolMm).flatMap((g) => [g.outer, ...g.holes]).map(ptsOf) : []);
    return memo.get(w);
  };
  return cut;
}

// ── TASK 1138: THE RELIEF CONTOUR FROM THE HEIGHT MAP (#core/relief-contour.js: the engine, its header). ONE declared decision, the path a Contour record takes in
// deriveLevelsCutsTo: a record whose part has levels (path 1) AND carries its part's MESH (`reliefMesh`: the app hands it for a part whose STL / OBJ / 3MF source is
// known, apps/shaper cut-plan.js reliefOf, with `reliefPlace` { at, drop } and `depthStepMm`, the file's depth step) is cut from the height map; every other Contour (a
// relief without its mesh: a Fusion part's `levels` payload; a sloped region's rings; a drawn shape) keeps its polygon path, byte for byte. The settings mean what
// they meant (TASK 1124): its levels every Leftover (Adaptive heights on, with the fill) or every Step depth (off, no fill) from the part's top down to its depth;
// its Smoothing; its Offset (more or less wood left). Each line is the BIT CENTRE's: written as an ON LINE cut at offset 0 (levelCentreCut), the order depth-first
// per area (the areas: the deepest level's outer loops).
function reliefContourCuts(rec, work, depth, tol, S, label, rest = null) {
  const h = contourLeftover(rec);
  const adapt = adaptiveHeights(rec);
  const s = contourStep(rec); // TASK 1154: the Step depth is the widest spacing, Adaptive on or off
  const t = Number(rec.partTop) > 0 ? Number(rec.partTop) : 0;
  const D = Number(depth) > 0 && depth !== true ? Number(depth) : rec.levels[rec.levels.length - 1].z;
  const reach = cutterReach(work.cutterShape, work.toolDia, work.cutterAngle, work);
  const m = adapt ? contourMinStep(rec) : 0, grid = m > 0 ? depthList(m, D, t) : null; // TASK 1154: the Minimum step's grid (0: every file depth)
  const R = reliefContour(rec.reliefMesh, rec.reliefPlace || {}, { depths: depthList(s, D, t), leftover: h, stepover: contourStepover(reach, h), adaptive: adapt, grid, resolution: rec.depthStepMm,
    smoothing: tol, cutter: { toolDia: work.toolDia, shape: work.cutterShape, angle: work.cutterAngle, extra: work }, offset: Number(work.cutOffset) || 0, supports: S.hand ? { regions: S.hand, key: S.key } : null, top: t, rest: rest ? { ...rest, ignore: restIgnoreOf(rec) } : null });
  const items = R.steps.flatMap((st, k) => st.loops.map((l) => ({ depth: st.depth, level: k, polygon: l.polygon, outer: l.outer, box: boxOf(l.polygon), ring: l.ring, closed: l.closed !== false, ...(l.fill ? { fill: l.fill } : {}) })));
  const last = R.steps.length ? R.steps[R.steps.length - 1].loops.filter((l) => l.outer && !l.fill) : [];
  return depthFirstPerArea(items, last.map((l) => boxOf(l.polygon))).map((p) => levelCentreCut(p.polygon, work, { index: p.level, count: R.steps.length, depth: p.depth, undercutBelow: null, label, ...(p.fill ? { fill: p.fill } : {}) }, p.ring, p.closed)); // TASK 1154: a rest piece may be open
}
// TASK 1154: THE STOCK a rest-machining record looks behind at (header: REST MACHINING): every `restFrom` record derived as the app derives it (deriveCuts on the same
// part: the memoised engines), its footprints as the Review carves them (deriveCutFootprint with its work record; each item's bit: its record's own), carved on a grid at
// the part's height-map cell over the part's box and the bit's reach (#core/rest-stock.js). { stockAt, key } (key = its sources' signature), memoised by it.
const RESTS = new Map(), RESTS_KEEP = 4;
const BIG = new Set(['levels', 'reliefMesh', 'supportEdits']);
const restKeyOf = (srcs) => JSON.stringify(srcs, (k, v) => (BIG.has(k) && v && typeof v === 'object' ? (k === 'reliefMesh' ? meshContentKey(v) : k === 'levels' ? `L${v.length}|${v.length ? v[v.length - 1].z : ''}` : JSON.stringify(v).length) : v));
function restStockOf(target, rec, state, loops, loopPolys, ownedLoops) {
  const srcs = Array.isArray(rec.restFrom) ? rec.restFrom : [];
  const key = restKeyOf(srcs) + '|' + meshContentKey(rec.reliefMesh) + '|' + JSON.stringify(rec.reliefPlace || null);
  if (RESTS.has(key)) { const v = RESTS.get(key); RESTS.delete(key); RESTS.set(key, v); return v; }
  const items = [];
  for (const src of srcs) {
    const cuts = deriveCuts(target, src, state, loops, loopPolys, ownedLoops) || [];
    const w = levelsWorkRecord(src);
    const shape = { cutterShape: src.cutterShape || 'endmill', cutterAngle: src.cutterAngle, toolDia: src.toolDia, tipWidth: src.tipWidth, taperAngle: src.taperAngle, shankDia: src.shankDia, cornerRadius: src.cornerRadius };
    for (const fp of deriveCutFootprint(cuts, w, state)) items.push({ cutType: fp.cutType, cutDepth: fp.terrace ? fp.terrace.depth : fp.hold && fp.hold.depth != null ? fp.hold.depth : w.cutDepth, footprints: [fp], shape });
  }
  const g = reliefHeightGrid(rec.reliefMesh), fr = gridFrame(rec.reliefPlace && rec.reliefPlace.at), pad = Math.max(0, ...srcs.map((r) => Number(r.toolDia) || 0), Number(rec.toolDia) || 0) + 2;
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of [[0, 0], [g.W * g.cell, 0], [0, g.H * g.cell], [g.W * g.cell, g.H * g.cell]]) { const w = fr.toWorld(x, y); box[0] = Math.min(box[0], w.x); box[1] = Math.min(box[1], w.y); box[2] = Math.max(box[2], w.x); box[3] = Math.max(box[3], w.y); }
  const out = { ...stockGrid({ items, box: [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad], cell: g.cell, T: 1e6 }), key };
  RESTS.set(key, out);
  while (RESTS.size > RESTS_KEEP) RESTS.delete(RESTS.keys().next().value);
  return out;
}
// TASK 1138: a relief Contour's line, the BIT CENTRE's path: an On line cut (offset 0: the Origin centres the bit on it, its bit-diameter setting moves nothing; the file
// still names the bit). Its centre path is the line itself (Prepare, the 3D Review, the Paths view), the band its bit sweeps along it; the bit has room by construction.
const LINE_GEOM = new WeakMap(); // a line's polygon (the engine's result: memoised, never mutated) -> its written element { tag, a } (made once, never mutated: every
// derivation and every export read the same object, so the exporter boxes it once: #core/shaper-export.js elementBox)
// TASK 1143: `closed` false = an OPEN line (a relief Roughing's loop along a piece of a thin terrace): its path ends where it ends (no closing Z), its centre path and band open.
const openPathD = (pts) => pts.map((p, k) => `${k ? 'L' : 'M'} ${num(p.x)} ${num(p.y)}`).join(' ');
function levelCentreCut(polygon, rec, terrace, ring = null, closed = true) {
  let geom = LINE_GEOM.get(polygon);
  if (geom === undefined) { geom = Object.freeze({ tag: 'path', a: `d="${ring && ring.segs ? ringPathD(ring.segs) : closed ? polyToPathD(polygon) : openPathD(polygon)}"` }); LINE_GEOM.set(polygon, geom); }
  const cut = { kind: 'loop', polygon, cutType: 'online', offsetSide: 0, isHole: false, isCompound: false, rec: { ...rec, cutType: 'online', cutDepth: terrace.depth, cutOffset: 0 },
    geom, terrace, room: true, centers: [{ points: polygon, closed }] };
  const memo = new Map();
  cut.sweep = (w) => { if (!memo.has(w)) memo.set(w, w > 0 ? sweepPaths([{ points: polygon.map((p) => [p.x, p.y]), closed }], w, LEVELS.drawTolMm).flatMap((g) => [g.outer, ...g.holes]).map(ptsOf) : []); return memo.get(w); };
  return cut;
}

// TASK 809: a Roughing's paths SMOOTHED at tol (#core/level-smooth.js smoothRegions: each pocket element's rings fitted, its outer minus its holes):
// per path, its pocket elements [{ reg: { outer, holes } (the sampled curves, Clipper's ring form), d (the cubics' path) }]. Made once per Roughing
// result and tolerance (both never mutated). A pocket element narrower than about the tolerance may vanish.
const SMOOTHED_ROUGHING = new WeakMap(); // levelsRoughing result -> Map(tol -> per path list)
function smoothedRoughing(R, tol) {
  let byTol = SMOOTHED_ROUGHING.get(R);
  if (!byTol) { byTol = new Map(); SMOOTHED_ROUGHING.set(R, byTol); }
  if (!byTol.has(tol)) {
    byTol.set(tol, R.paths.map((p) => p.regions.flatMap((reg) => smoothRegions([reg], tol).map((g) => ({
      reg: { outer: g.outer.poly, holes: g.holes.map((h) => h.poly) }, d: [g.outer, ...g.holes].map((r) => ringPathD(r.segs)).join(' '),
    })))));
  }
  return byTol.get(tol);
}

/** TASK 1083 (BUG-694): THE BIT ROOM rule of a Roughing / Contour element made from levels (path 1; declared ONCE here): the element is written only if the bit's
 *  centre has room in it, i.e. the element kept back by what the ORIGIN keeps the bit back from it (the bit radius + the user's offset + a pocket's automatic offset)
 *  is not empty: each level element carries it as `room` (levelPocketCut: its region kept back so; levelContourCut: its centre path, so the Contour's placement,
 *  task 1082's, is read by this same rule). A piece narrower than the bit (a Roughing valley, an Inside pass round a hole smaller than the bit) is a path the Origin
 *  cannot cut. No bit (toolDia 0): nothing to measure. (Terraces' Min terrace width stays the user's own extra rule, levelsRoughing.) */
export const bitHasRoom = (cut) => cut.room;
/** TASK 1083 (BUG-693): THE numbering of a Roughing's / Contour's levels, `level k of N` (`terrace.index` / `count`: the preview's data-step, #core/shaper-export):
 *  the levels its cuts WRITE, shallow to deep, after every rule that drops one (the heights' top, Sloped only's own wall, the bit room, a level whose pieces were
 *  all filtered). The cuts are the ones deriveLevelsCutsTo just made (never shared): their `terrace` is replaced. */
function numberWrittenLevels(cuts) {
  const written = [...new Set(cuts.filter((c) => c.terrace).map((c) => c.terrace.index))].sort((a, b) => a - b);
  const rank = new Map(written.map((index, k) => [index, k]));
  for (const c of cuts) if (c.terrace) c.terrace = { ...c.terrace, index: rank.get(c.terrace.index), count: written.length };
  return cuts;
}
// deriveCuts for a record with `levelsOp` (header). The record carries `levels` and / or `slope` (a Contour: its part's, with `baseDepth` / `baseType`).
// TASK 810: only the band of its heights (levelsBand): made down to the band's depth, the levels at or above its top dropped; an empty band cuts nothing.
// TASK 1083: a level's element the bit has no room in is not written (bitHasRoom, path 1); the levels numbered as written (numberWrittenLevels).
// TASK 1154: the model LIFTED by the Stock to leave on the floor (liftedRec), the band's depth that much higher (levelsBand): every floor keeps it.
function deriveLevelsCuts(target, rec, state, loops, loopPolys, ownedLoops) {
  const band = levelsBand(rec, rec.levelsOp === 'contour' ? rec.baseDepth : rec.cutDepth);
  if (band.empty) return [];
  const cuts = deriveLevelsCutsTo(target, liftedRec(rec, stockFloorOf(rec)), band.depth, state, loops, loopPolys, ownedLoops);
  const inBand = band.top > 0 ? cuts.filter((c) => cutLevelDepth(c) > band.top + Z_EPS) : cuts;
  return numberWrittenLevels(hasLevels(rec) ? inBand.filter(bitHasRoom) : inBand);
}
// TASK 1122: the support fields of a Roughing (#core/supports.js) and a Contour's `supportsFrom`: inputs of the levels, never of a cut's own record
const SUPPORT_FIELDS = ['supports', 'columnDia', 'ribWidth', 'supportSpacingX', 'supportSpacingY', 'supportDir', 'supportX', 'supportY', 'supportBy', 'supportFile', 'supportEdits', 'supportsFrom'];
function deriveLevelsCutsTo(target, rec, depth, state, loops, loopPolys, ownedLoops) {
  const op = rec.levelsOp;
  const label = (rec.slope && rec.slope.label) || null;
  const work = { ...levelsWorkRecord(rec), cutDepth: depth };
  // TASK 810: a Contour's Sloped only (wallsOf): the levels whose outline IS the shape's own outline (its own cut as `as`) are not cut (TASK 792's rule, any source)
  const ownWallSkipped = (cuts, as) => {
    if (op !== 'contour' || wallsOf(rec) !== 'sloped') return cuts;
    const own = deriveProfileCuts(target, { ...work, cutType: as }, state, loops, loopPolys, ownedLoops).find((c) => !c.isHole && c.kind !== 'chain');
    const wall = own && (own.isCompound ? own.outerPoly : own.polygon);
    return wall ? cuts.filter((c) => !c.terrace || !sameOutline(c.isCompound ? c.outerPoly : c.polygon, wall)) : cuts;
  };
  for (const k of ['levelsOp', 'levels', 'terraceAs', 'baseType', 'baseDepth', 'finishAllowance', 'roughLayout', 'roughOrder', 'minTerraceWidth', 'smoothing', 'leftover', 'adaptiveHeights', 'boundary', 'boundaryShape', 'boundaryTarget', 'boundaryTool', 'boundaryOffset', 'topDepth', 'bottomDepth', 'floorAllowance', 'walls', 'reliefMesh', 'reliefPlace', 'depthStepMm', 'minimumStep', 'restMachining', 'restIgnore', 'restFrom', ...STOCK_TO_LEAVE.fields, ...SUPPORT_FIELDS]) delete work[k]; // TASK 810: + the boundary's, the heights' and the walls' fields // `slope` stays: the stepped engine reads it
  if (hasLevels(rec)) { // path 1
    const plain = deriveProfileCuts(target, { ...work, cutType: 'pocket' }, state, loops, loopPolys, ownedLoops).find((c) => c.isCompound);
    if (!plain) return [];
    delete work.slope;
    const tol = smoothingOf(op, rec.smoothing); // TASK 809: the operation's Smoothing (0 = its polylines)
    if (op === 'contour') { // its paths in cutting order (depth-first per area)
      const S = supportedLevelsFor(rec, plain.outerPoly, state, loops, loopPolys);
      if (rec.reliefMesh) return ownWallSkipped(reliefContourCuts(rec, work, depth, tol, S, label, restMachining(rec) ? restStockOf(target, rec, state, loops, loopPolys, ownedLoops) : null), levelsCutAs(rec)); // TASK 1138: a part WITH its mesh (header there); TASK 1154: its rest machining
      const T = levelsContour(S.levels, { step: rec.stepDepth, leftover: adaptiveHeights(rec) ? contourLeftover(rec) : 0, depth, smoothing: tol, cutter: { toolDia: work.toolDia, shape: work.cutterShape, angle: work.cutterAngle, extra: work, offset: work.cutOffset }, top: rec.partTop }); // TASK 1124: Adaptive heights on: its Leftover (its step and fill; its Step depth not read) // TASK 1082: placed for its bit; TASK 1089: the grid's origin; TASK 1122: on its levels with its part's Roughings' hand-cut supports
      return ownWallSkipped(T.paths.map((p) => levelContourCut(p.polygon, p.outer, work, { index: p.level, count: T.steps.length, depth: p.depth, undercutBelow: null, label, ...(p.fill ? { fill: p.fill } : {}) }, p.ring)), levelsCutAs(rec)); // TASK 810: Sloped only; TASK 1124: a fill ring's level says its ring (`fill`: the card note counts them)
    }
    const R = levelsRoughingFor({ ...rec, cutDepth: depth }, plain.outerPoly, state, loops, loopPolys, rec.reliefMesh && restMachining(rec) ? restStockOf(target, rec, state, loops, loopPolys, ownedLoops) : null); // TASK 810: on its boundary (an error: no path); TASK 1154: its rest machining
    const S = tol > 0 && !R.grid ? smoothedRoughing(R, tol) : null; // TASK 1143: a relief's grid Roughing comes smoothed (its rings' curves: `d`)
    return R.paths.flatMap((p, i) => {
      const terrace = { index: p.level, count: R.steps.length, depth: p.depth, undercutBelow: null, label, islands: R.steps[p.level].islands, small: R.steps[p.level].small, ...(p.support ? { support: true } : {}), ...(R.left ? { left: R.left } : {}) }; // TASK 1122: a support pass is marked (its own file: apps/shaper split-files.js); TASK 1143: a relief's `left` (the card note)
      if (p.line) return [levelCentreCut(p.line.polygon, work, terrace, null, p.line.closed)]; // TASK 1143: a relief Roughing's loop (relief-rough.js header 4)
      return (S ? S[i] : p.regions.map((reg) => ({ reg, d: p.d || null }))).map(({ reg, d }) => levelPocketCut(reg, work, terrace, d));
    });
  }
  const as = levelsCutAs(rec);
  if (rec.slope) { // path 2: THE stepped engine (allowance 0: the stepped cut of 714 byte for byte)
    return ownWallSkipped(deriveCuts(target, { ...work, terraceAs: as, ...(op === 'roughing' && Number(work.partTop) > 0 ? { partFace: true } : {}) }, state, loops, loopPolys, ownedLoops), as); // TASK 810: Sloped only = TASK 792's skip next to a plain Outside / Inside cut (its default there); TASK 1089: a Roughing faces the grid's origin (terraceOptions)
  }
  return deriveProfileCuts(target, { ...work, cutType: as }, state, loops, loopPolys, ownedLoops); // path 3: one level, the drawn region at its depth
}
