// packages/core/relief-model.js — TASK 459: the finished WORKPIECE in 3D, for the Shaper Review tab. TASK 1084: CARVED as a height-map grid (#core/heightmap-carve.js)
// by each bit's exact profile, along each cut's bit-centre travel (the DDCS Studio simulator's method), not stacked flat terraces.
// PURE: no DOM, no three, no WebGL (the view only wraps the typed arrays into BufferGeometry). Imports #core/plot/clip.js (Clipper regions: the board, the cuts past
// its edge, a through cut's freed piece) and the vendored earcut only.
//
// ONE DERIVATION: this model takes what the cuts ALREADY derive — each item's `footprints` (output of profile-model.deriveCutFootprint) and its cut depth — and
// nothing else. A footprint's bit-centre TRAVEL (#core deriveCutTravel: the paths the Paths view draws and the simulation plays; without one, its tool paths) is
// carved with its bit (heightmap-carve.js bitSurface: #core cutter-profile's own profile) at the cut's depth; an area the Origin clears inside its bit-centre path (a Pocket written with no programmed clearing:
// a freehand pocket, a Roughing level) is filled; a THROUGH Inside cut's freed piece drops out (TASK 839). The grid covers the cuts' reach (clipped to the board):
// the board beyond it is its plain top, bottom and sides.
//
// TASK 1146: THE GRID IS THE PART. Its cells (heightmap-carve CARVE_GRID, cells: true) hold their corners' and centres' exact carve (no height a cut did not make:
// the settled mesh and its rim rule, TASK 1095, drew the spikes of BUG-921), and the 3D draws the surface through them (apps/shaper/src/review-heightfield.js: the
// grid's textures walked by a shader): no mesh is built for the carved area. The carve is one function, carveRelief (the Review runs it in the background: the
// paths worker). The MESHES are the board BEYOND the grid (its top, bottom and sides). A pass of the simulation ("Show passes") keeps its own surface
// (liveSurface, cap).
//
// WORLD AXES of the output (already three.js's layout, so the view does no swizzling): X = sketch x, Y = HEIGHT (top face y=0, bottom y=-T), Z = sketch y (down
// the screen in a top view with camera up = -Z, so a top view matches Prepare). Every face is wound counter-clockwise seen from outside.
import { regionsFromRings, diffRegions, intersectRegions } from './plot/clip.js';
import earcut from './plot/vendor/earcut.js';
import { deriveCutTravel } from './profile-model.js';
import { createCarveGrid, carveSegment, carveSource, fillRings, bitSurface, CARVE_GRID } from './heightmap-carve.js';

// Declared stock (all BASE mm, like cutDepth). width/height null = derived from the design bounds + margin on every side.
// TASK 879 (owner turn 3480): the margin is 6 in (152.4 mm) round the design; no field sets it, so it is always this declaration's (apps/shaper/src/stock.js setStock).
export const DEFAULT_STOCK = Object.freeze({ thickness: 19.05, width: null, height: null, margin: 152.4 });
/** TASK 1084: a path is carved in pieces of at most this length (mm): the simulation's wood follows the bit piece by piece, and the finished part is the same pieces. */
export const CARVE_STEP_MM = 2;

// Unset-depth labels closer than this share one label (the labels are screen-sized, so nearer cuts would overprint).
const MARK_MERGE_MM = 10;
const finite = (v) => Number.isFinite(Number(v)) && v !== null && v !== '' && v !== true;
// A cut that reaches the board's bottom is THROUGH: within this tolerance (TASK 839: a 3/4 in depth typed in inches is 19.049999999999997 mm, the 3/4 in board 19.05)
const isThrough = (d, T) => d >= T - 1e-9;

/** How one cut item enters the model: { kind: 'cut', depth, through, depthUnset } or { kind: 'skip', reason }. */
export function reliefDepth(cutTypeIn, cutDepth, T) {
  const cutType = cutTypeIn === 'exterior' ? 'outside' : cutTypeIn === 'interior' ? 'inside' : cutTypeIn; // the CUT_TYPES ids and the derived names
  const unset = cutDepth == null || cutDepth === 'unset' || !finite(cutDepth);
  if (cutType === 'outside' || cutType === 'inside') {
    if (unset) return { kind: 'cut', depth: T, through: true, depthUnset: true };   // a cut-out with no depth = through
    const d = Number(cutDepth);
    if (d < 0 || isThrough(d, T)) return { kind: 'cut', depth: T, through: true, depthUnset: false }; // negative: through (UNVERIFIED vs the Origin)
    if (d === 0) return { kind: 'skip', reason: 'zero-depth' };
    return { kind: 'cut', depth: d, through: false, depthUnset: false };
  }
  if (cutType === 'pocket' || cutType === 'online') {                                // a pocket floor / an On Line groove (centred band)
    if (unset) return { kind: 'skip', reason: 'no-depth' };                          // never guess a pocket / groove depth
    const d = Number(cutDepth);
    if (d <= 0) return { kind: 'skip', reason: 'no-depth' };
    return isThrough(d, T) ? { kind: 'cut', depth: T, through: true, depthUnset: false } : { kind: 'cut', depth: d, through: false, depthUnset: false };
  }
  return { kind: 'skip', reason: 'unsupported' };                                    // Guide is never cut
}

const toRing = (ring) => ring.map((p) => (Array.isArray(p) ? [p[0], p[1]] : [p.x, p.y]));
const toPts = (ring) => ring.map((p) => (Array.isArray(p) ? { x: p[0], y: p[1] } : { x: p.x, y: p.y }));
const area2 = (ring) => { let s = 0; const n = ring.length; for (let i = 0; i < n - 1; i++) s += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]; return s; };
const rectRegion = (b) => ({ outer: [[b.minX, b.minY], [b.maxX, b.minY], [b.maxX, b.maxY], [b.minX, b.maxY], [b.minX, b.minY]], holes: [] });
const regionsArea = (rs) => rs.reduce((s, r) => s + Math.abs(area2(r.outer)) / 2 - r.holes.reduce((q, h) => q + Math.abs(area2(h)) / 2, 0), 0);
const evenOdd = (rings, x, y) => { let inside = false; for (const g of rings) for (let i = 0, j = g.length - 1; i < g.length; j = i++) { const a = g[i], b = g[j]; if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside; } return inside; };

// ── mesh buffers (growable typed arrays: a grid mesh has hundreds of thousands of vertices) ──
function newMesh() { return { p: new Float32Array(3 * 1024), n: new Float32Array(3 * 1024), i: new Uint32Array(3 * 1024), np: 0, ni: 0 }; }
function room(m, nv, ni) {
  if ((m.np + nv) * 3 > m.p.length) { let L = m.p.length; while ((m.np + nv) * 3 > L) L *= 2; const p = new Float32Array(L); p.set(m.p); m.p = p; const n = new Float32Array(L); n.set(m.n); m.n = n; }
  if (m.ni + ni > m.i.length) { let L = m.i.length; while (m.ni + ni > L) L *= 2; const i = new Uint32Array(L); i.set(m.i); m.i = i; }
}
function vert(m, x, y, z, nx, ny, nz) { const o = m.np * 3; m.p[o] = x; m.p[o + 1] = y; m.p[o + 2] = z; m.n[o] = nx; m.n[o + 1] = ny; m.n[o + 2] = nz; return m.np++; }
function tri3(m, a, b, c) { m.i[m.ni++] = a; m.i[m.ni++] = b; m.i[m.ni++] = c; }
const finish = (m) => ({ positions: m.p.slice(0, m.np * 3), normals: m.n.slice(0, m.np * 3), indices: m.i.slice(0, m.ni) });
// a flat convex polygon (world [x, z] points) at height y facing up (s = 1) or down (s = -1), fan-triangulated, wound to face that way
function flatPoly(m, pts, y, s) {
  if (pts.length < 3) return;
  let a2 = 0; for (let k = 0; k < pts.length; k++) { const p = pts[k], q = pts[(k + 1) % pts.length]; a2 += p[0] * q[1] - q[0] * p[1]; }
  if (Math.abs(a2) < 1e-12) return;
  room(m, pts.length, 3 * (pts.length - 2));
  const base = m.np;
  for (const p of pts) vert(m, p[0], y, p[1], 0, s, 0);
  // in world (x, z) a polygon of positive area (x->z) faces DOWN seen from +Y (z is down the screen): wind it the other way to face up
  const up = (a2 < 0) === (s > 0);
  for (let k = 1; k + 1 < pts.length; k++) if (up) tri3(m, base, base + k, base + k + 1); else tri3(m, base, base + k + 1, base + k);
}
// a vertical quad from (x1, z1) to (x2, z2), top heights t1 / t2, bottom heights b1 / b2, facing the horizontal normal (nx, nz)
function wallQuad(m, x1, z1, x2, z2, t1, t2, b1, b2, nx, nz) {
  if (Math.hypot(x2 - x1, z2 - z1) * Math.max(t1 - b1, t2 - b2) < 1e-12) return;
  room(m, 4, 6);
  const a = vert(m, x1, t1, z1, nx, 0, nz), b = vert(m, x2, t2, z2, nx, 0, nz), c = vert(m, x2, b2, z2, nx, 0, nz), d = vert(m, x1, b1, z1, nx, 0, nz);
  // (b - a) x (c - a) must point along (nx, 0, nz)
  const ux = x2 - x1, uy = t2 - t1, uz = z2 - z1, vx = x2 - x1, vy = b2 - t1, vz = z2 - z1;
  const cx = uy * vz - uz * vy, cz = ux * vy - uy * vx;
  if (cx * nx + cz * nz >= 0) { tri3(m, a, b, c); tri3(m, a, c, d); } else { tri3(m, a, c, b); tri3(m, a, d, c); }
}
// Flat faces of regions with holes (the board beyond the grid), triangulated once: emitted at height y facing up (s = 1) or down (s = -1)
function flatRegions(m, regions, y, s) {
  for (const r of regions) {
    const rings = [r.outer, ...r.holes].map((g) => g.slice(0, -1));
    const flat = [], holeIdx = [];
    rings.forEach((g, k) => { if (k > 0) holeIdx.push(flat.length / 2); for (const q of g) flat.push(q[0], q[1]); });
    const t = earcut(flat, holeIdx);
    for (let k = 0; k < t.length; k += 3) flatPoly(m, [[flat[2 * t[k]], flat[2 * t[k] + 1]], [flat[2 * t[k + 1]], flat[2 * t[k + 1] + 1]], [flat[2 * t[k + 2]], flat[2 * t[k + 2] + 1]]], y, s);
  }
}
// The directed boundary edges of `regions`, oriented so the material is on the LEFT (outer CCW, holes CW): [[x1,y1,x2,y2],...].
function boundaryEdges(regions) {
  const out = [];
  for (const r of regions) {
    const rings = [r.outer, ...r.holes].map((g, k) => { const ccw = area2(g) > 0; return (k === 0 ? ccw : !ccw) ? g : g.slice().reverse(); });
    for (const g of rings) for (let i = 0; i < g.length - 1; i++) { const p = g[i], q = g[i + 1]; if (Math.hypot(q[0] - p[0], q[1] - p[1]) >= 1e-9) out.push([p[0], p[1], q[0], q[1]]); }
  }
  return out;
}
// the parts of segment (x1, y1)-(x2, y2) OUTSIDE the rectangle r (null: the whole segment): [[t0, t1], ...] parameter intervals
function outsideRect(x1, y1, x2, y2, r) {
  if (!r) return [[0, 1]];
  let t0 = 0, t1 = 1;
  const dx = x2 - x1, dy = y2 - y1;
  for (const [p, q] of [[-dx, x1 - r.minX], [dx, r.maxX - x1], [-dy, y1 - r.minY], [dy, r.maxY - y1]]) {
    if (Math.abs(p) < 1e-15) { if (q < 0) return [[0, 1]]; continue; }
    const t = q / p;
    if (p < 0) { if (t > t0) t0 = t; } else if (t < t1) t1 = t;
  }
  if (t0 >= t1 - 1e-12) return [[0, 1]];
  const out = [];
  if (t0 > 1e-12) out.push([0, t0]);
  if (t1 < 1 - 1e-12) out.push([t1, 1]);
  return out;
}

/**
 * TASK 1084: the CARVE PLAN of one relief item: { surf (its bit's surface), depth, moves (Float64Array [ax, ay, bx, by] per piece of at most CARVE_STEP_MM along its
 * bit-centre travel, in order), cum (the length carved after each piece), length, fills ([{ rings, depth }]: the area an Origin pocket clears inside its bit-centre
 * path), box ([minX, minY, maxX, maxY] of all it can touch) }. Its footprints' travel (#core deriveCutTravel) or, with none, their tool paths (a plain On line, a
 * Roughing level, a held cut's gap strip), as the simulation's timeline plays them (op-derive.js simElements). TASK 1095: + pathOf (each piece's path), paths
 * ([start, end, closed] per path): the carve's source (#core heightmap-carve carveSource: a point's cut reads its neighbouring pieces along its path).
 */
function carvePlan(it, rule) {
  const surf = bitSurface(it.shape);
  const paths = [], fills = [];
  for (const fp of it.footprints || []) {
    if (!fp || fp.kind === 'guide' || (fp.clearing && fp.clearing.role === 'start')) continue;
    let tr = deriveCutTravel([fp]).map((t) => ({ points: t.path, closed: t.closed }));
    if (!tr.length) tr = (fp.toolPaths || []).filter((tp) => tp.points && tp.points.length >= 1).map((tp) => ({ points: tp.points, closed: Boolean(tp.closed) }));
    paths.push(...tr);
    if (fp.cutType === 'pocket' && !fp.clearing) { // a pocket the Origin clears (by hand, or a Roughing level it pockets): all inside its bit-centre path
      const rings = tr.filter((p) => p.closed && p.points.length >= 3).map((p) => p.points);
      if (rings.length) fills.push({ rings, depth: rule.depth });
    }
  }
  const mv = [], cum = [];
  let L = 0;
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  const piece = (ax, ay, bx, by) => {
    const len = Math.hypot(bx - ax, by - ay), m = Math.max(1, Math.ceil(len / CARVE_STEP_MM));
    for (let k = 0; k < m; k++) {
      const x0 = ax + ((bx - ax) * k) / m, y0 = ay + ((by - ay) * k) / m, x1 = k + 1 === m ? bx : ax + ((bx - ax) * (k + 1)) / m, y1 = k + 1 === m ? by : ay + ((by - ay) * (k + 1)) / m;
      mv.push(x0, y0, x1, y1); L += len / m; cum.push(L);
    }
    box[0] = Math.min(box[0], ax, bx); box[1] = Math.min(box[1], ay, by); box[2] = Math.max(box[2], ax, bx); box[3] = Math.max(box[3], ay, by);
  };
  const pathRange = [];
  for (const p of paths) {
    const P = p.points, n = P.length, start = cum.length;
    if (n === 1) piece(P[0].x, P[0].y, P[0].x, P[0].y);
    for (let i = 1; i < n; i++) piece(P[i - 1].x, P[i - 1].y, P[i].x, P[i].y);
    if (p.closed && n > 2) piece(P[n - 1].x, P[n - 1].y, P[0].x, P[0].y);
    pathRange.push(start, cum.length, p.closed && n > 2 ? 1 : 0);
  }
  const pathOf = new Int32Array(cum.length);
  for (let q = 0; q < pathRange.length; q += 3) pathOf.fill(q / 3, pathRange[q], pathRange[q + 1]);
  for (const f of fills) for (const r of f.rings) for (const q of r) { box[0] = Math.min(box[0], q.x); box[1] = Math.min(box[1], q.y); box[2] = Math.max(box[2], q.x); box[3] = Math.max(box[3], q.y); }
  const reach = surf ? surf.reach : 0;
  if (Number.isFinite(box[0])) { box[0] -= reach; box[1] -= reach; box[2] += reach; box[3] += reach; }
  return { surf, bit: it.shape ? { ...it.shape } : null, depth: rule.depth, moves: Float64Array.from(mv), cum: Float64Array.from(cum), length: L, fills, box, pathOf, paths: Int32Array.from(pathRange) }; // (`bit`: the surface's own data, TASK 1146: carveRelief rebuilds `surf` from it in the worker)
}
/** TASK 1084: carve pieces [p0, p1) of a plan into the grid (p1 past its last piece: all the rest) (the simulation plays them in order; the finished part carves them all). True if the wood changed. */
export function carvePieces(g, plan, p0 = 0, p1 = plan.cum.length) {
  if (!plan.surf) return false;
  let changed = false;
  const M = plan.moves, end = Math.min(p1, plan.cum.length), sid = carveSource(g, plan, plan.depth, plan.surf); // (p1 past the last piece: to its end)
  for (let k = p0; k < end; k++) if (carveSegment(g, M[4 * k], M[4 * k + 1], M[4 * k + 2], M[4 * k + 3], plan.depth, plan.surf, sid, k)) changed = true;
  return changed;
}
/** TASK 1084: a plan's areas, once its paths are carved: the pocket an Origin clears, a through Inside cut's freed piece. */
export function carveFills(g, plan) {
  let changed = false;
  for (const f of plan.fills) if (fillRings(g, f.rings, f.depth)) changed = true;
  return changed;
}
/**
 * TASK 1146 (advisor round 3): THE PART'S CARVE, one function for every caller: buildRelief here (node, the Fusion part's inputs) and the 3D Review's background
 * carve (apps/shaper/src/op-derive.js 'carve' job, in the paths worker or the in-process port: buildRelief's `carve` = this job, plain data). `job` = { extent (the
 * grid's rectangle), T, rings (the board's even-odd rings: no board outside them; null: a rectangle), plans (carvePlan's data, in order: its `bit` (the surface is
 * made from it here: #core heightmap-carve bitSurface), depth, moves, cum, pathOf, paths, fills) } -> the carved grid (#core heightmap-carve createCarveGrid at CARVE_GRID).
 */
export function carveRelief({ extent, T, rings, plans }) {
  const grid = createCarveGrid({ ...extent, thickness: T, inBoard: rings ? (x, y) => evenOdd(rings, x, y) : null });
  for (const p of plans) { const plan = { ...p, surf: p.bit ? bitSurface(p.bit) : null }; carvePieces(grid, plan); carveFills(grid, plan); }
  return grid;
}

/** The number of a plan's pieces carved once `length` mm of it has been travelled. */
export function piecesAt(plan, length) {
  const c = plan.cum;
  let lo = 0, hi = c.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (c[m] <= length + 1e-9) lo = m + 1; else hi = m; }
  return lo;
}

// A build CACHE (optional `cache` option of buildRelief): each item's plan and its clip against the board, keyed by the item's `sig` (the caller's signature of
// everything that shapes its footprints); an item without one disables the cache for that build. After each build only the keys it used are kept.
export const createReliefCache = () => ({ item: new Map(), clip: new Map() });
function memo(cache, touched, map, key, make) {
  if (!cache) return make();
  let t = touched.get(map); if (!t) touched.set(map, t = new Set());
  t.add(key);
  if (!cache[map].has(key)) cache[map].set(key, make());
  return cache[map].get(key);
}

// TASK 472: the board profile from a Stock loop: { outer, holes } closed rings [[x,y],...] -> { region, box, sig } or null (fewer than 3 points = no profile, the
// rectangle applies). The signature keys the build cache to this exact shape.
function boardProfile(profile) {
  if (!profile || !Array.isArray(profile.outer) || profile.outer.length < 3) return null;
  const close = (g) => { const r = toRing(g); const a = r[0], z = r[r.length - 1]; return (a[0] === z[0] && a[1] === z[1]) ? r : [...r, [a[0], a[1]]]; };
  const outer = close(profile.outer), holes = (profile.holes || []).filter((g) => g && g.length >= 3).map(close);
  const box = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  for (const q of outer) { box.minX = Math.min(box.minX, q[0]); box.maxX = Math.max(box.maxX, q[0]); box.minY = Math.min(box.minY, q[1]); box.maxY = Math.max(box.maxY, q[1]); }
  let sig = profile.sig;
  if (sig == null) { let h = 2166136261; const str = JSON.stringify([outer, holes]); for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } sig = h.toString(36); }
  return { region: { outer, holes }, box, sig };
}

// TASK 839: + `freed` = the material a THROUGH Inside cut encloses (inside its bit-centre path): it drops out, less the parts cut Outside inside it; `part` = what
// an Outside cut encloses (a part: it stays). A held cut (tabs / onion skin) keeps its piece; a programmed pocket's wall and islands (they carry its `clearing`) and a
// level of a stepped cut (`terrace`) are not cut-outs.
const SIDE = { interior: 'in', inside: 'in', exterior: 'out', outside: 'out' };
function itemRings(it, rule) {
  const bounds = [Infinity, -Infinity, Infinity, -Infinity], freed = [], part = [];
  let regions = null;
  for (const fp of it.footprints || []) {
    for (const g of (fp.rings || []).filter((r) => r.length >= 3)) for (const q of toRing(g)) { bounds[0] = Math.min(bounds[0], q[0]); bounds[1] = Math.max(bounds[1], q[0]); bounds[2] = Math.min(bounds[2], q[1]); bounds[3] = Math.max(bounds[3], q[1]); }
    if (!fp || fp.clearing || fp.terrace || !Array.isArray(fp.center) || fp.center.length < 3) continue;
    const side = SIDE[fp.cutType || it.cutType];
    if (side === 'in' && rule.through && !fp.hold) freed.push(fp.center);
    else if (side === 'out' && (rule.through || fp.hold)) part.push(fp.center);
  }
  const regionsOf = () => regions || (regions = (it.footprints || []).flatMap((fp) => regionsFromRings((fp.rings || []).filter((g) => g.length >= 3).map(toRing), fp.fillRule)));
  let markPoint = null;
  if (rule.depthUnset) { // a vertex of its largest outer ring (the cut's own removed region)
    const rs = regionsOf();
    if (rs.length) { const big = rs.reduce((m, r) => (Math.abs(area2(r.outer)) > Math.abs(area2(m.outer)) ? r : m), rs[0]); markPoint = [big.outer[0][0], big.outer[0][1]]; }
  }
  return { bounds, freed, part, regionsOf, markPoint };
}

/**
 * buildRelief({ stock, items, bounds, cache, carve }) -> { stockBox, levels, meshes:{top,bottom,side}, marks, stats, grid, carve, plans, board }
 *   marks   [{ key, keys, kind:'depth-unset', point:[x,y] }] (one per SPOT; `keys` = every cut sharing it) — an Outside/Inside cut shown THROUGH only because its depth
 *           is unset (the view draws a label there); TASK 778 [{ key, kind: 'pocket-start', point, dia }]
 *   stock   {thickness,width,height,margin,profile?} (defaults DEFAULT_STOCK); all base mm. profile = { outer, holes, sig? } closed rings: the board IS that profile
 *           (a Stock loop: any shape, holes allowed), extruded to the thickness; width/height/margin then do not apply
 *   items   [{ key, cutType, cutDepth: mm | 'unset', footprints:[deriveCutFootprint's], shape?: { cutterShape, toolDia, cutterAngle, tipWidth, taperAngle, shankDia,
 *              cornerRadius } (the bit: heightmap-carve.js bitSurface; none: nothing carved), sig? }]
 *   bounds  optional {minX,maxX,minY,maxY} of the design (joints); merged with the footprint rings for the derived size
 * levels = the distinct depths cut on the board [{ depth, through }]; grid = the carved #core heightmap-carve grid (null: nothing cut on the board): TASK 1146 the
 * PART over the cuts' extent, its cells' surface drawn by the view; `carve` = the job that carves it (carveRelief's, plain data; null: nothing cut): with the
 * option `carve: false` the grid is left to the caller (null here: TASK 1146 round 3, the 3D Review carves it in the background); plans = each item's carve plan (Map item -> plan); board = what the simulation rebuilds its
 * grids from ({ T, extent, inBoard, skirt, outside }). meshes = the board BEYOND the grid (its top, bottom and sides), each { positions, normals, indices } (typed
 * arrays). stats: triangles (the meshes'), cells (the grid's), per-mesh areas, skipped, unsetThrough, outsideStock, partlyOutside, levels, ms, board
 * ('rectangle' | 'profile' | TASK 757 'none': nothing gives a board, stockBox null and every mesh empty).
 */
export function buildRelief({ stock, items = [], bounds = null, cache = null, carve = true } = {}) {
  const S = { ...DEFAULT_STOCK, ...(stock || {}) };
  const ms = { items: 0, clip: 0, carve: 0, mesh: 0 }; let t0 = performance.now(); // per-stage timing (stats.ms)
  const lap = (k) => { const n = performance.now(); ms[k] += n - t0; t0 = n; };
  const T = Number(S.thickness) > 0 ? Number(S.thickness) : DEFAULT_STOCK.thickness;
  const skipped = [], unsetThrough = [], marks = [];
  const touched = new Map();
  let C = cache; // the cache is used only when every cut carries a `sig`
  if (C && items.some((it) => it.sig === undefined)) C = null;
  let hits = 0, misses = 0;
  const memoC = (map, key, make) => { if (C) { if (C[map].has(key)) hits++; else misses++; } return memo(C, touched, map, key, make); };

  const b = bounds ? { ...bounds } : { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  const entries = [], freed = [], parts = [];
  for (const it of items) {
    const sm = (it.footprints || []).find((fp) => fp && fp.clearing && fp.clearing.role === 'start' && fp.clearing.point);
    if (sm) { // TASK 778: a programmed pocket's start mark (guide: never cuts wood; drawn as a 3D target at the derived point)
      marks.push({ key: it.key, kind: 'pocket-start', point: [sm.clearing.point.x, sm.clearing.point.y], dia: sm.clearing.dia });
      continue;
    }
    // TASK 787: every piece of a PROGRAMMED pocket takes the POCKET's depth rule: a depth-unset pocket is never guessed (not shown), never cut through
    const programmed = (it.footprints || []).some((fp) => fp && fp.clearing);
    const rule = reliefDepth(programmed ? 'pocket' : it.cutType, it.cutDepth, T);
    if (rule.kind === 'skip') { skipped.push({ key: it.key, cutType: it.cutType, reason: rule.reason }); continue; }
    const ik = C ? `${it.sig}|${rule.through ? 'T' : 'N'}${rule.depthUnset ? 'u' : ''}|${rule.through ? '' : rule.depth}` : '';
    const r = memoC('item', ik, () => ({ ...itemRings(it, rule), plan: carvePlan(it, rule) }));
    if (rule.through) r.plan.depth = T; // a through cut's depth is the board's (the plan is shared across thicknesses)
    b.minX = Math.min(b.minX, r.bounds[0]); b.maxX = Math.max(b.maxX, r.bounds[1]); b.minY = Math.min(b.minY, r.bounds[2]); b.maxY = Math.max(b.maxY, r.bounds[3]);
    if (!r.plan.cum.length && !r.plan.fills.length) { skipped.push({ key: it.key, cutType: it.cutType, reason: 'nothing-cut' }); continue; }
    if (r.markPoint && !unsetThrough.includes(it.key)) { // one mark per cut (a profile's holes share its key), ON the cut
      unsetThrough.push(it.key);
      const pt = r.markPoint;
      const near = marks.find((m) => m.kind === 'depth-unset' && Math.hypot(m.point[0] - pt[0], m.point[1] - pt[1]) < MARK_MERGE_MM);
      if (near) near.keys.push(it.key); else marks.push({ key: it.key, keys: [it.key], kind: 'depth-unset', point: pt });
    }
    entries.push({ it, ik, rule, r });
    for (const f of r.freed) freed.push({ it, entry: entries[entries.length - 1], ring: toRing(f) });
    for (const p of r.part) { const ring = toRing(p); const bx = [Infinity, Infinity, -Infinity, -Infinity]; for (const q of ring) { bx[0] = Math.min(bx[0], q[0]); bx[1] = Math.min(bx[1], q[1]); bx[2] = Math.max(bx[2], q[0]); bx[3] = Math.max(bx[3], q[1]); } parts.push({ ring, box: bx }); }
  }
  lap('items');
  const prof = boardProfile(S.profile);
  // TASK 757: NO BOARD: nothing to derive one from (no design bounds, no cut footprint, no Stock profile, no explicit width AND height)
  if (!Number.isFinite(b.minX) && !prof && !(Number(S.width) > 0 && Number(S.height) > 0)) {
    const none = finish(newMesh());
    return { stockBox: null, levels: [], meshes: { top: none, bottom: none, side: none }, marks: [], grid: null, carve: null, plans: new Map(), board: null,
      stats: { triangles: 0, cells: 0, areas: { top: 0, bottom: 0, side: 0 }, skipped, unsetThrough, levels: 0, ms: (lap('mesh'), ms), cache: C ? { hits, misses } : null, outsideStock: [], partlyOutside: [], board: 'none' } };
  }
  // The stock box: derived = design/cut bounds + margin; explicit width/height are centred on the bounds.
  if (!Number.isFinite(b.minX)) { b.minX = 0; b.maxX = 0; b.minY = 0; b.maxY = 0; }
  const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2, m = Number(S.margin) || 0;
  const w = Number(S.width) > 0 ? Number(S.width) : (b.maxX - b.minX) + 2 * m;
  const h = Number(S.height) > 0 ? Number(S.height) : (b.maxY - b.minY) + 2 * m;
  let box = { minX: cx - w / 2, maxX: cx + w / 2, minY: cy - h / 2, maxY: cy + h / 2, thickness: T };
  let rect = [rectRegion(box)];
  if (prof) { rect = [prof.region]; box = { ...prof.box, thickness: T }; }
  const bx = prof ? `P${prof.sig}` : `${box.minX},${box.maxX},${box.minY},${box.maxY}`;
  // the cuts against the board: nothing is cut where there is no board. A cut whose rings' box lies inside a RECTANGLE board is wholly on it (no clip needed).
  const outsideStock = [], partlyOutside = [], onBoard = [];
  for (const e of entries) {
    const rb = e.r.bounds;
    const inside = !prof && rb[0] >= box.minX && rb[1] <= box.maxX && rb[2] >= box.minY && rb[3] <= box.maxY;
    const clip = inside ? { on: true, partial: false } : memoC('clip', `${e.ik}@${bx}`, () => {
      const regs = e.r.regionsOf(), on = intersectRegions(regs, rect);
      return { on: on.length > 0, partial: on.length > 0 && regionsArea(regs) - regionsArea(on) > 1e-6 };
    });
    if (!clip.on) { skipped.push({ key: e.it.key, cutType: 'any', reason: 'outside-stock' }); if (!outsideStock.includes(e.it.key)) outsideStock.push(e.it.key); continue; }
    if (clip.partial && !partlyOutside.includes(e.it.key)) partlyOutside.push(e.it.key);
    onBoard.push(e);
  }
  // TASK 839: a through Inside cut's freed piece drops out: filled to the bottom, less every part cut Outside that lies inside it (its holes in the even-odd fill)
  for (const f of freed) {
    if (!onBoard.includes(f.entry)) continue;
    const fb = [Infinity, Infinity, -Infinity, -Infinity]; for (const q of f.ring) { fb[0] = Math.min(fb[0], q[0]); fb[1] = Math.min(fb[1], q[1]); fb[2] = Math.max(fb[2], q[0]); fb[3] = Math.max(fb[3], q[1]); }
    const inner = parts.filter((p) => p.ring !== f.ring && p.box[0] >= fb[0] && p.box[1] >= fb[1] && p.box[2] <= fb[2] && p.box[3] <= fb[3] && p.ring.every((q) => evenOdd([f.ring], q[0], q[1])));
    f.entry.r.plan.fills = [...f.entry.r.plan.fills.filter((x) => !x.freed), { rings: [f.ring, ...inner.map((p) => p.ring)].map(toPts), depth: T, freed: true }];
  }
  lap('clip');
  const levels = [...new Set(onBoard.map((e) => e.rule.depth))].sort((x, y) => x - y).map((d) => ({ depth: d, through: isThrough(d, T) }));
  // THE GRID: the cuts' reach (each plan's box: its paths +- its bit's reach, its fills) + a margin of uncut points, clipped to the board's box
  const ext = [Infinity, Infinity, -Infinity, -Infinity];
  for (const e of onBoard) { const pb = e.r.plan.box; ext[0] = Math.min(ext[0], pb[0]); ext[1] = Math.min(ext[1], pb[1]); ext[2] = Math.max(ext[2], pb[2]); ext[3] = Math.max(ext[3], pb[3]); }
  let board = { T, box, rect, prof, extent: null, inBoard: null, skirt: null, outside: null };
  let grid = null, job = null;
  if (Number.isFinite(ext[0])) {
    const pad = 1 + Math.max((ext[2] - ext[0]), (ext[3] - ext[1])) / 250; // more than a cell of uncut wood round the cuts (a cell is at most 1/255 of the side)
    const extent = { minX: Math.max(box.minX, ext[0] - pad), minY: Math.max(box.minY, ext[1] - pad), maxX: Math.min(box.maxX, ext[2] + pad), maxY: Math.min(box.maxY, ext[3] + pad) };
    if (extent.maxX > extent.minX && extent.maxY > extent.minY) {
      const rings = prof ? [prof.region.outer, ...prof.region.holes] : null;
      board = { ...board, extent, inBoard: rings ? (x, y) => evenOdd(rings, x, y) : null,
        skirt: { minX: extent.minX <= box.minX + 1e-9, maxX: extent.maxX >= box.maxX - 1e-9, minY: extent.minY <= box.minY + 1e-9, maxY: extent.maxY >= box.maxY - 1e-9 } };
      job = { extent, T, rings, plans: onBoard.map(({ r: { plan: p } }) => ({ bit: p.bit, depth: p.depth, moves: p.moves, cum: p.cum, pathOf: p.pathOf, paths: p.paths, fills: p.fills })) }; // (plain data: it crosses to the worker)
      if (carve) grid = carveRelief(job);
    }
  }
  lap('carve');
  board.outside = outsideMeshes(board);
  const meshes = board.outside;
  if (C) for (const map of Object.keys(C)) { const used = touched.get(map); for (const k of [...C[map].keys()]) if (!used || !used.has(k)) C[map].delete(k); } // keep only what this build used
  lap('mesh');
  const triangles = Object.values(meshes).reduce((s, g) => s + g.indices.length / 3, 0);
  const areas = {};
  for (const [k, g] of Object.entries(meshes)) areas[k] = meshArea(g);
  const plans = new Map(onBoard.map((e) => [e.it, e.r.plan])), plansBySig = new Map(onBoard.filter((e) => e.it.sig !== undefined).map((e) => [e.it.sig, e.r.plan]));
  return { stockBox: box, levels, meshes, marks, grid, carve: job, plans, plansBySig, board,
    stats: { triangles, cells: grid ? grid.nx * grid.ny : 0, areas, skipped, unsetThrough, levels: levels.length, ms, cache: C ? { hits, misses } : null, outsideStock, partlyOutside, board: prof ? 'profile' : 'rectangle' } };
}

/**
 * TASK 1084: the carve plan of an item for the simulation: the finished part's own (the same item, or one of the same signature: the simulation's items are another
 * derivation of the same plan), so the run's end is the finished part point for point; an item the finished part does not have (a freehand pocket's example move,
 * cut-timeline.js) gets its own, by the same rule. null: it cuts nothing (no depth, a guide).
 */
const OWN_PLANS = new WeakMap();
export function planOfItem(rel, item) {
  const p = rel.plans.get(item) || (item.sig !== undefined ? rel.plansBySig.get(item.sig) : undefined);
  if (p) return p;
  if (!OWN_PLANS.has(item)) OWN_PLANS.set(item, carvePlanOf(item, rel.board.T));
  return OWN_PLANS.get(item);
}
/** TASK 1154: THE carve plan of an item on a board `T` mm thick (the plan buildRelief carves it by: carvePlan with its depth rule), or null when it cuts nothing (no
 *  depth, a guide). #core/rest-stock.js carves the operations above a rest-machining Contour with it: the stock it sees IS the Review's carve. */
export function carvePlanOf(item, T) {
  const rule = reliefDepth(item.cutType, item.cutDepth, T);
  return rule.kind === 'cut' ? carvePlan(item, rule) : null;
}

/**
 * TASK 1092: the WHOLE board (its box: rel.stockBox) as a grid at `resolution` (#core heightmap-carve createCarveGrid; the Fusion part's square cell), carved by
 * `items` (some or all of the items buildRelief was given: the finished part's, or the operations a simulation has cut so far) with buildRelief's OWN plans (a
 * through cut's freed piece included), so each point is carved exactly as the Review's grid carves it, only sampled elsewhere. An item buildRelief did not cut
 * (no depth, off the board) carves nothing, as there. A point past the board (a profile's outside or holes, the part of a cell past its box) starts at -T.
 * null when buildRelief had no board.
 */
export function carveBoardGrid(rel, items, resolution) {
  if (!rel.board || !rel.stockBox) return null;
  const { T, box, prof } = rel.board;
  const rings = prof ? [prof.region.outer, ...prof.region.holes] : null;
  const inBoard = rings ? (x, y) => evenOdd(rings, x, y) : (x, y) => x >= box.minX - 1e-9 && x <= box.maxX + 1e-9 && y >= box.minY - 1e-9 && y <= box.maxY + 1e-9;
  const g = createCarveGrid({ minX: box.minX, minY: box.minY, maxX: box.maxX, maxY: box.maxY, thickness: T, inBoard, resolution });
  carveItems(rel, g, items);
  return g;
}
/** TASK 1092: carve more of buildRelief's `items` into a grid of carveBoardGrid (a simulation's next operations: every write is a minimum, so carving on gives the
 *  grid carving them all at once would). True if the wood changed. */
export function carveItems(rel, g, items) {
  let changed = false;
  for (const it of items) { const plan = rel.plans.get(it); if (plan) { if (carvePieces(g, plan)) changed = true; if (carveFills(g, plan)) changed = true; } }
  return changed;
}

/** TASK 1084: a new uncut grid of the board's (the simulation's, a pass's own): the same points as the finished part's. `inBoard` false: no board mask (a pass shows
 *  where the bit goes, past the board's edge too). */
export const boardGrid = (board, inBoard = true) => createCarveGrid({ ...board.extent, thickness: board.T, inBoard: inBoard ? board.inBoard : null });
/** TASK 1138: the live SIMULATION's grid of the board (the animation's: its wood and its passes, apps/shaper review-view.js setSim): the board's extent at the
 *  animation's own cap, CARVE_GRID.simMaxCells (heightmap-carve.js: one declaration beside the still Review's maxCells, with the reason). */
export const simGrid = (board, inBoard = true) => createCarveGrid({ ...board.extent, thickness: board.T, inBoard: inBoard ? board.inBoard : null,
  resolution: { ...CARVE_GRID, maxCells: CARVE_GRID.simMaxCells, maxCellsLarge: CARVE_GRID.simMaxCells } });

// the board BEYOND the grid: its top and bottom (the board region less the grid's rectangle) and its sides (less the grid's own skirt there)
function outsideMeshes(board) {
  const top = newMesh(), bottom = newMesh(), side = newMesh(), T = board.T, e = board.extent;
  const rest = e ? diffRegions(board.rect, [rectRegion(e)]) : board.rect;
  flatRegions(top, rest, 0, 1); flatRegions(bottom, rest, -T, -1);
  for (const [x1, y1, x2, y2] of boundaryEdges(board.rect)) {
    const len = Math.hypot(x2 - x1, y2 - y1), nx = (y2 - y1) / len, nz = -(x2 - x1) / len; // material on the LEFT => outward = right
    for (const [ta, tb] of outsideRect(x1, y1, x2, y2, e && grownRect(e))) {
      const ax = x1 + (x2 - x1) * ta, ay = y1 + (y2 - y1) * ta, bx2 = x1 + (x2 - x1) * tb, by2 = y1 + (y2 - y1) * tb;
      wallQuad(side, ax, ay, bx2, by2, 0, 0, -T, -T, nx, nz);
    }
  }
  return { top: finish(top), bottom: finish(bottom), side: finish(side) };
}
const grownRect = (e) => ({ minX: e.minX - 1e-7, minY: e.minY - 1e-7, maxX: e.maxX + 1e-7, maxY: e.maxY + 1e-7 }); // a side ON the grid's edge is the grid's (its skirt)

/**
 * THE LIVE SURFACE (DDCS's mesh of a playing simulation; TASK 1146: the simulation's wood is drawn by the height field, this surface draws a pass of "Show passes"): one
 * vertex per grid point at its height (TASK 1146: `hc`, the cell's: the smooth field is the point grid's), normals from its neighbours, two triangles per quad
 * (none where all four are through, or for a pass: where its bit did not go); for a pass (`cap: true`) also a cap at the top over the same quads (the swept volume's
 * top face); for the wood the skirt where the grid meets the board's edge (`board.skirt`); the board's bottom under it is the view's one flat quad (it faces down:
 * never seen from above; from below a through cut shows closed while the simulation plays). FIXED topology: updateLiveSurface rewrites the heights, normals and
 * the quads' triangles over a rectangle of points in place.
 */
export function liveSurface(g, board, { cap = false } = {}) {
  const { nx, ny } = g, N = nx * ny, Q = (nx - 1) * (ny - 1), QS = cap ? 12 : 6, SV = cap ? 2 * N : N;
  const S = !cap && board.skirt ? board.skirt : {};
  const border = [];
  if (S.minY) for (let i = 0; i < nx; i++) border.push([i, 0, 0, -1]);
  if (S.maxY) for (let i = 0; i < nx; i++) border.push([i, ny - 1, 0, 1]);
  if (S.minX) for (let j = 0; j < ny; j++) border.push([0, j, -1, 0]);
  if (S.maxX) for (let j = 0; j < ny; j++) border.push([nx - 1, j, 1, 0]);
  const nv = SV + 2 * border.length;
  const positions = new Float32Array(3 * nv), normals = new Float32Array(3 * nv), indices = new Uint32Array(QS * Q + 6 * border.length);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = g.x0 + i * g.dx, y = g.y0 + j * g.dy;
    positions[3 * k] = x; positions[3 * k + 2] = y;
    if (cap) { positions[3 * (N + k)] = x; positions[3 * (N + k) + 2] = y; normals[3 * (N + k) + 1] = 1; }
  }
  border.forEach(([i, j, ox, oz], s) => { const v = SV + 2 * s, x = g.x0 + i * g.dx, y = g.y0 + j * g.dy; for (const w of [v, v + 1]) { positions[3 * w] = x; positions[3 * w + 2] = y; normals[3 * w] = ox; normals[3 * w + 2] = oz; } positions[3 * (v + 1) + 1] = -g.T; });
  const mesh = { positions, normals, indices, nx, ny, N, Q, QS, SV, border, cap, T: g.T };
  updateLiveSurface(mesh, g, { i0: 0, i1: nx - 1, j0: 0, j1: ny - 1 });
  return mesh;
}
/** Rewrite the live surface over the rectangle `r` of points (and the ring round it the normals need): returns the vertex rows and index ranges it changed
 *  ({ v0, v1, q0, q1 }: vertices [v0, v1), quad indices [q0, q1); `border`: the skirt's too) for the view to upload. */
export function updateLiveSurface(mesh, g, r) {
  const { nx, ny, N, QS, SV, positions: P, normals: Nn, indices: I, border, cap } = mesh;
  const j0 = Math.max(0, r.j0 - 1), j1 = Math.min(ny - 1, r.j1 + 1), i0 = Math.max(0, r.i0 - 1), i1 = Math.min(nx - 1, r.i1 + 1), h = g.hc, T = g.T; // (TASK 1146: the cells' heights: a CELLS grid writes no smooth field)
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * nx + i;
    P[3 * k + 1] = h[k];
    const il = Math.max(0, i - 1), ir = Math.min(nx - 1, i + 1), jd = Math.max(0, j - 1), ju = Math.min(ny - 1, j + 1);
    const gx = (h[j * nx + ir] - h[j * nx + il]) / ((ir - il) * g.dx), gy = (h[ju * nx + i] - h[jd * nx + i]) / ((ju - jd) * g.dy), L = Math.hypot(gx, 1, gy);
    Nn[3 * k] = -gx / L; Nn[3 * k + 1] = 1 / L; Nn[3 * k + 2] = -gy / L;
  }
  const hidden = cap ? (k) => h[k] >= -1e-9 : (k) => h[k] <= -T + 1e-9; // a pass: where its bit did not go; the wood: all through (open)
  const qj0 = Math.max(0, j0 - 1), qj1 = Math.min(ny - 2, j1), qi0 = Math.max(0, i0 - 1), qi1 = Math.min(nx - 2, i1);
  for (let j = qj0; j <= qj1; j++) for (let i = qi0; i <= qi1; i++) {
    const q = j * (nx - 1) + i, a = j * nx + i, b = a + 1, c = a + nx, d = c + 1, o = QS * q;
    if (hidden(a) && hidden(b) && hidden(c) && hidden(d)) { for (let s = 0; s < QS; s++) I[o + s] = a; continue; }
    I[o] = a; I[o + 1] = c; I[o + 2] = b; I[o + 3] = b; I[o + 4] = c; I[o + 5] = d;
    if (cap) { const A = N + a, B = N + b, C = N + c, D = N + d; I[o + 6] = A; I[o + 7] = C; I[o + 8] = B; I[o + 9] = B; I[o + 10] = C; I[o + 11] = D; }
  }
  if (border.length) { // the skirt: each border point's top follows it; a segment between two through points is open
    const base = QS * mesh.Q;
    for (let s = 0; s < border.length; s++) {
      const [i, j, ox, oz] = border[s], k = j * nx + i, v = SV + 2 * s;
      P[3 * v + 1] = h[k];
      if (s + 1 >= border.length) continue;
      const [i2, j2] = border[s + 1], k2 = j2 * nx + i2, v2 = v + 2, o = base + 6 * s;
      if (Math.abs(i2 - i) + Math.abs(j2 - j) !== 1 || (h[k] <= -T + 1e-9 && h[k2] <= -T + 1e-9)) { for (let t = 0; t < 6; t++) I[o + t] = v; continue; }
      // facing (ox, 0, oz): (v, v2, v2 + 1) has the normal (u, 0, w) x (u, -T, w) ~ (T w, 0, -T u): the sign of (w, -u)
      const cx = -(j2 - j) * g.dy, cz = (i2 - i) * g.dx;
      if (cx * ox + cz * oz > 0) { I[o] = v; I[o + 1] = v2; I[o + 2] = v2 + 1; I[o + 3] = v; I[o + 4] = v2 + 1; I[o + 5] = v + 1; }
      else { I[o] = v; I[o + 1] = v2 + 1; I[o + 2] = v2; I[o + 3] = v; I[o + 4] = v + 1; I[o + 5] = v2 + 1; }
    }
  }
  return { v0: j0 * nx, v1: (j1 + 1) * nx, q0: QS * (qj0 * (nx - 1)), q1: QS * ((qj1 + 1) * (nx - 1)), border: border.length > 0 };
}

/** Total triangle area of a mesh (for tests and stats). */
export function meshArea(g) {
  let s = 0; const P = g.positions, I = g.indices;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    s += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  }
  return s;
}
