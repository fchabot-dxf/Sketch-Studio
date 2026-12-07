// packages/core/heightmap-carve.js — TASK 1084: the board as a HEIGHT-MAP GRID carved by each bit's EXACT profile, for Shaper's 3D Review and its simulation.
// PURE: no DOM, no three (TASK 1146: the Review draws a CELLS grid's heights as columns, apps/shaper/src/review-heightfield.js; the Fusion part meshes a point grid).
//
// THE METHOD is the owner's DDCS Studio simulator's (DDCS-Studio web/engine/stockRemoval.js, class HeightmapCarve: reseed, carveSegment, lowerCell, _tipOffset,
// the one-cell coverage ramp, the two fields h / hc, the cell size and its caps, the dirty rectangle), ported into this repo's own declarations: the bit's profile
// is READ from #core/cutter-profile.js (cutterProfile: one declared function per profile; bitSurface below only reads it, never restates it), the depths are Shaper's (each path at its own depth:
// the tip is level along a move).
//
// THE GRID (Float64: the fields are compared exactly; only the mesh is single precision): points (i, j) at x = x0 + i dx, y = y0 + j dy over a rectangle of the board (relief-model.js picks it: the cuts' reach, clipped to the board), the board's
// top at 0, its bottom at -T (a value of -T = cut through, or no board there). Each point holds:
//   h     the SMOOTH field (anti-aliased by the coverage ramp: the displaced-grid mesh)
//   hc    the CRISP floor (the bit covers the point: the vertical-wall mesh), with `cov` (the coverage of the cut that made it) and `flat` (1: it was made by a
//         FLAT part of a bit, the board's top or a fill: a floor; 0: a sloped part, a ball's or a V's: no crisp wall belongs there)
// A CARVE of a segment at a tip depth: each point within the bit's reach (plus half a cell) of the segment gets the cutter's surface at its exact distance to the
// segment: cutZ = -depth + heightAt(min(d, reach)), and the COVERAGE c = clamp(1/2 + (reach - d) / cell, 0, 1) (1 inside, 1/2 on the bit's edge, 0 half a cell
// past it: DDCS's ramp). The crisp floor takes cutZ where c >= 1/2 (the bit covers the point); the smooth field takes c x cutZ.
// ONE DIFFERENCE from DDCS, deliberate: DDCS blends a partly covered point toward its CURRENT height (h0 + c (cutZ - h0)), so a point carved again (the simulation
// carves a path in pieces as it plays) or in another order ends deeper. Here it blends toward the board's TOP (c x cutZ): every write is a plain minimum, so the
// wood does not depend on the order or the pieces: the simulation's end state IS the finished part, point for point. Never deeper than the true bit: c x cutZ >=
// cutZ, and past the bit's reach cutZ is its widest point's height, never below the bit anywhere inside the point's cell.
// TASK 1095 (BUG-860, the slope sawtooth): each point also records WHICH cut made its crisp floor (`own`: its source, `ownPiece`: the piece of that source's
// travel; -1 the seed: the uncut board), so the meshes can draw a sloped bit's RIM exactly (rimRule below): where two different surfaces meet on a cell's edge
// (a ball's flank and the board's top or a floor, two passes' cusp, a shank wall) is SOLVED on that edge from the two cuts' exact profiles, not read off the
// samples. The crisp floor `hc` is the exact carve at every point (a cut writes it only where its bit truly covers the point: d <= reach), so the meshes draw `hc`.
// ARCS: the travel (#core deriveCutTravel, the paths the timeline plays) is the derivation's polylines; each segment is carved exactly (its distance), so the wood
// follows those chords exactly; how far a chord stands from the drawn arc is the derivation's sampling (loop polygons), not this grid's.

import { cutterProfile } from './cutter-profile.js';

const DEEP = 1e4; // a depth past any bit's shank: cutterProfile there spans the bit's whole width
/**
 * The bit's SURFACE as the carve reads it, from #core/cutter-profile.js cutterProfile (the one declaration of each profile): { reach (its widest cutting radius:
 * the shank of a tapered bit, the flutes of a V-bit), heightAt(x) (the cutter's height above its tip at radius x <= reach), flatTo (the radius its flat tip spans:
 * an end mill all of it, a ball or a pointed V none) } or null for an invalid bit. `bit` = { cutterShape, toolDia, cutterAngle, taperAngle, shankDia, cornerRadius,
 * tipWidth } (an item's `shape`), handed to cutterProfile whole as its extra fields. An end mill (cutterProfile: null) is flat across its radius.
 */
export function bitSurface(bit) {
  const shape = (bit && bit.cutterShape) || 'endmill', r = (Number(bit && bit.toolDia) || 0) / 2;
  if (!(r > 0)) return null;
  if (shape === 'endmill') return { reach: r, flatTo: r, heightAt: () => 0 };
  const p = cutterProfile(shape, bit.toolDia, bit.cutterAngle, DEEP, bit);
  if (!p) return null;
  const reach = p.xMax, heightAt = (x) => DEEP - p.depthAt(Math.min(Math.abs(x), reach));
  let lo = 0, hi = reach; // the flat tip: the widest x the surface is still at the tip's height
  if (heightAt(hi) <= 1e-12) lo = hi; else for (let it = 0; it < 60; it++) { const m = (lo + hi) / 2; if (heightAt(m) <= 1e-12) lo = m; else hi = m; }
  return { reach, flatTo: lo, heightAt };
}

/** The grid's resolution, declared once (DDCS's: a 0.2 mm cell, at most maxCells points across, maxCellsLarge on a board larger than 500 mm: a big board coarsens,
 *  never slows). TASK 1124: maxCells 256 -> 512 (an exact relief Contour must LOOK exact: the 3 in coin's cells 0.40 -> 0.20 mm, its declared cell; that cell now holds
 *  to 102 mm, was 51 mm); maxCellsLarge stays 512 (it is never below maxCells). */
// TASK 1138 (advisor's ruling): `simMaxCells` = the cap of the live SIMULATION's grid (the animation: #core relief-model simGrid, apps/shaper review-view.js setSim), the
// cap the animation had before task 1124 (256): the still 3D Review keeps maxCells (512), but the animation redraws its dirty rectangle every frame, and at 512 (with a
// relief Contour's tight extents) a redraw costs 10-12 ms under software GL, over the simulation's degrade net (review-view.js SIM_HEAVY_MS 8 ms): it fell back to the
// run's end state. Its end (the run over) shows the still Review's finished part, the fine grid.
// TASK 1146: `cells: true` = the still Review's and the animation's grid are CELLS (gridPoints): each point stands for a square cell of the rectangle, the column
// the 3D draws (apps/shaper/src/review-heightfield.js), its crisp floor the lowest a bit reaches over that cell (carveSegment).
export const CARVE_GRID = Object.freeze({ cellMm: 0.2, maxCells: 512, maxCellsLarge: 512, largeMm: 500, simMaxCells: 256, cells: true });
const EPS = 1e-9;

/**
 * TASK 1092: the points of a grid over a W x H rectangle at a resolution: { nx, ny, dx, dy, ox, oy } (ox, oy: the first point's offset from the rectangle's corner).
 *   { cellMm, maxCells, maxCellsLarge, largeMm }: at most `cellMm` apart, stretched so the first and last points sit on the rectangle's edges, at most `maxCells`
 *   (`maxCellsLarge` past `largeMm`) points across.
 *   TASK 1146, + `cells: true` (CARVE_GRID's form, the web's): CELLS that tile the rectangle, at most `cellMm` wide, at most `maxCells` (`maxCellsLarge`) across,
 *   one point at the centre of each (the first half a cell in from the edge).
 *   { cellMm, maxCells, square: true } (the Fusion part, apps/shaper/src/fusion-part.js: the add-in draws ONE square cell): every cell `cellMm` square (coarser when
 *   `maxCells` points would not reach across: the side / (maxCells - 1)), a whole number of cells covering the rectangle, centred on it (at most half a cell past
 *   each edge; none when the side is a multiple of the cell).
 */
export function gridPoints(W, H, res = CARVE_GRID) {
  if (res.square) {
    const cell = Math.max(res.cellMm, W / (res.maxCells - 1), H / (res.maxCells - 1));
    const kx = Math.max(1, Math.ceil(W / cell - 1e-6)), ky = Math.max(1, Math.ceil(H / cell - 1e-6));
    return { nx: kx + 1, ny: ky + 1, dx: cell, dy: cell, ox: (W - kx * cell) / 2, oy: (H - ky * cell) / 2 };
  }
  const cap = Math.max(W, H) > res.largeMm ? res.maxCellsLarge : res.maxCells;
  if (res.cells) {
    const nx = Math.max(1, Math.min(cap, Math.ceil(W / res.cellMm - 1e-9))), ny = Math.max(1, Math.min(cap, Math.ceil(H / res.cellMm - 1e-9)));
    return { nx, ny, dx: W / nx, dy: H / ny, ox: W / nx / 2, oy: H / ny / 2 };
  }
  const nx = Math.max(2, Math.min(cap, Math.floor(W / res.cellMm) + 1)), ny = Math.max(2, Math.min(cap, Math.floor(H / res.cellMm) + 1));
  return { nx, ny, dx: W / (nx - 1), dy: H / (ny - 1), ox: 0, oy: 0 };
}

/**
 * createCarveGrid({ minX, minY, maxX, maxY, thickness, inBoard, resolution }) -> the uncut grid over that rectangle (base mm). `inBoard(x, y)` (optional): false where
 * there is no board (a Stock loop's outside / its holes): those points start at -T. `resolution` (gridPoints): CARVE_GRID (the web's) unless given (TASK 1092: the
 * Fusion part's). { nx, ny, dx, dy, x0, y0, T, cells (TASK 1146: each point a cell, gridPoints), h, hc, cov, flat, own, ownPiece, sources, sourceOf, idx(i, j), dirty: null } (TASK 1095: own / ownPiece / sources:
 * carveSource).
 */
export function createCarveGrid({ minX, minY, maxX, maxY, thickness, inBoard = null, resolution = CARVE_GRID }) {
  const W = Math.max(1e-3, maxX - minX), H = Math.max(1e-3, maxY - minY), T = Number(thickness);
  const { nx, ny, dx, dy, ox, oy } = gridPoints(W, H, resolution);
  const n = nx * ny;
  const g = { nx, ny, dx, dy, x0: minX + ox, y0: minY + oy, T, cells: Boolean(resolution.cells), h: new Float64Array(n), hc: new Float64Array(n), cov: new Float64Array(n), flat: new Uint8Array(n).fill(1),
    own: new Int32Array(n).fill(-1), ownPiece: new Int32Array(n), sources: [], sourceOf: new Map(), dirty: null, idx: (i, j) => j * nx + i };
  if (inBoard) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (!inBoard(g.x0 + i * g.dx, g.y0 + j * g.dy)) { const k = j * nx + i; g.h[k] = g.hc[k] = -T; g.cov[k] = 1; }
  g.seed = { h: g.h.slice(), hc: g.hc.slice(), cov: g.cov.slice() };
  if (g.cells) { // TASK 1146 (advisor round 2): what the cutters' SURFACE does in each cell (cellSurfaces below): its centre and its corners carved exactly, the slope
    // of the cut that is lowest at the centre, the edge of the lowest cut that does not reach the centre
    g.zc = g.hc.slice(); g.gx = new Float32Array(n); g.gy = new Float32Array(n);
    g.wnx = new Float32Array(n); g.wny = new Float32Array(n); g.wb = new Float32Array(n).fill(-Infinity); // (the centre's cut: its direction from the travel, how far past the centre it ends)
    g.w2x = new Float32Array(n); g.w2y = new Float32Array(n); g.w2b = new Float32Array(n).fill(-Infinity); // (as low from another direction: a second candidate edge)
    g.wam = new Uint8Array(n); // (1: as low from a third direction: no edge line of the centre's cut holds)
    g.wz = new Float64Array(n).fill(Infinity); g.oz = new Float64Array(n).fill(Infinity); // (the lowest over the cell of the centre's cut; of every other cut over the centre)
    g.e2z = new Float64Array(n).fill(Infinity); g.e2x = new Float32Array(n); g.e2y = new Float32Array(n); g.e2e = new Float32Array(n); g.eam = new Uint8Array(n); // (cuts missing the centre from a second direction; a third)
    g.edz = new Float64Array(n).fill(Infinity); g.enx = new Float32Array(n); g.eny = new Float32Array(n); g.ee = new Float32Array(n);
    const NX = nx + 1, NY = ny + 1;
    g.hn = new Float64Array(NX * NY);
    g.ncv = new Float32Array(4 * NX * NY); // (each corner: how far along its 4 sides (+x, -x, +y, -y) the flat cuts lowest at it reach: where a step crosses)
    if (inBoard) for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) if (!inBoard(g.x0 - dx / 2 + i * dx, g.y0 - dy / 2 + j * dy)) g.hn[j * NX + i] = -T;
    g.seed.zc = g.zc.slice(); g.seed.hn = g.hn.slice();
  }
  return g;
}
/** TASK 1092: a point's SETTLED height (the finished part's surface): its crisp floor where a flat part of a bit (or the top, a fill) made it, else the smooth field.
 *  Declared once: the Fusion part's GRID form (apps/shaper/src/fusion-part.js machinedPartFields: the add-in draws the grid by its own rule) reads it. TASK 1095:
 *  the Fusion part's mesh (#core adaptive-mesh partMesh) draws meshZ (the exact carve) and the rim rule instead (TASK 1146: the web 3D draws its CELLS grid's
 *  `hc` as columns, apps/shaper/src/review-heightfield.js). */
export const settledZ = (g, k) => (g.flat[k] ? g.hc[k] : g.h[k]);
/** Two crisp floors this close (mm) are one level (the settled rule's). */
export const LEVEL_EPS = 1e-6;
/**
 * TASK 1094: THE SETTLED RULE's class of the quad (i, j) (points (i, j) .. (i + 1, j + 1)) of `z` (each point's height: TASK 1095 meshZ): 0 open (all four through), 1 one
 * floor (four flat points on one level), 2 two floors (four flat points on two levels: marching squares, a crisp wall between), 3 smooth (the displaced grid).
 * Declared once: #core adaptive-mesh (the Fusion part's mesh) reads it (TASK 1146: the web's settled mesh, its other reader, is gone).
 */
export function quadClass(g, z, i, j) {
  const nx = g.nx, T = g.T, a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
  if (z[a] <= -T + 1e-9 && z[b] <= -T + 1e-9 && z[c] <= -T + 1e-9 && z[d] <= -T + 1e-9) return 0;
  if (!(g.flat[a] && g.flat[b] && g.flat[c] && g.flat[d])) return 3;
  const lv = [z[a]];
  for (const k of [b, c, d]) if (!lv.some((v) => Math.abs(v - z[k]) <= LEVEL_EPS)) lv.push(z[k]);
  return lv.length === 1 ? 1 : lv.length === 2 ? 2 : 3;
}
/** TASK 1094 (the settled rule's, declared once): the crisp wall's place on an edge of length `len` from its HIGH point to its LOW point `low` (0 at the high
 *  point), from the low point's coverage: the bit's edge is (cov - 1/2) cells from it; a coverage of 1 (the point well inside) says only "at least half a cell":
 *  the middle. */
export function isoFromHigh(g, low, len) {
  const c = g.cov[low], cell = Math.max(g.dx, g.dy);
  return c < 1 - 1e-9 ? Math.min(1, Math.max(0, 1 - ((c - 0.5) * cell) / len)) : 0.5;
}
/** Back to the uncut board (its seed); all of it dirty. */
export function resetCarveGrid(g) {
  g.h.set(g.seed.h); g.hc.set(g.seed.hc); g.cov.set(g.seed.cov); g.flat.fill(1); g.own.fill(-1); g.sources.length = 0; g.sourceOf.clear();
  if (g.cells) { g.zc.set(g.seed.zc); g.gx.fill(0); g.gy.fill(0); g.wb.fill(-Infinity); g.w2b.fill(-Infinity); g.wam.fill(0); g.wz.fill(Infinity); g.oz.fill(Infinity); g.edz.fill(Infinity); g.e2z.fill(Infinity); g.eam.fill(0); g.ncv.fill(0); g.hn.set(g.seed.hn); }
  g.dirty = { i0: 0, i1: g.nx - 1, j0: 0, j1: g.ny - 1 };
}
/** The dirty rectangle (points, inclusive) the meshes have taken: cleared. */
export function clearDirty(g) { g.dirty = null; }
// the cells round corner (i, j) (TASK 1146: a corner's value is read by its four cells)
function growCorner(g, i, j) { grow(g, Math.max(0, i - 1), Math.max(0, j - 1)); grow(g, Math.min(g.nx - 1, i), Math.min(g.ny - 1, j)); }
function grow(g, i, j) {
  const r = g.dirty;
  if (!r) g.dirty = { i0: i, i1: i, j0: j, j1: j };
  else { if (i < r.i0) r.i0 = i; if (i > r.i1) r.i1 = i; if (j < r.j0) r.j0 = j; if (j > r.j1) r.j1 = j; }
}

// THE ONE WRITE (DDCS lowerCell): point k toward the cut: the smooth field toward cutZ (<= 0, never below the bottom) with coverage c; the crisp floor to `crisp`
// (the bit's surface where it reaches the point: TASK 1146 on a CELLS grid, the lowest it reaches over the point's cell; NaN where it does not reach; never below
// the bottom); `isFlat`: the bit's flat part made it; `sid` / `piece`: the source (carveSource) and piece that cut it (TASK 1095: recorded with the crisp floor it
// makes). True if it changed.
function lower(g, k, cutZ, c, crisp, isFlat, sid, piece) {
  let changed = false;
  if (c > 0 && cutZ < 0) {
    const s = c * (cutZ < -g.T ? -g.T : cutZ);
    if (s < g.h[k]) { g.h[k] = s; changed = true; }
  }
  if (crisp < 0) {
    if (crisp < -g.T) crisp = -g.T;
    const hc = g.hc[k];
    if (crisp < hc - EPS) { g.hc[k] = crisp; g.cov[k] = c; g.flat[k] = isFlat ? 1 : 0; g.own[k] = sid; g.ownPiece[k] = piece; changed = true; }
    else if (crisp <= hc + EPS) { // the same floor again: the largest coverage, flat if any cut made it flat (both independent of the order)
      if (c > g.cov[k]) { g.cov[k] = c; changed = true; }
      if (isFlat && !g.flat[k]) { g.flat[k] = 1; changed = true; }
    }
  }
  return changed;
}
/** TASK 1146: the distance from the segment (x1, y1)-(x2, y2) to the box [-hx, hx] x [-hy, hy] (0 where it crosses it): the nearest of its two ends to the box
 *  and the box's four corners to it (two disjoint convex shapes are nearest at a vertex of one). */
export function segmentBoxDistance(x1, y1, x2, y2, hx, hy) {
  const vx = x2 - x1, vy = y2 - y1;
  let t0 = 0, t1 = 1, meets = true; // the segment clipped to the box (Liang-Barsky): a part left = it crosses the box
  if (vx === 0) { if (x1 < -hx || x1 > hx) meets = false; } else { let a = (-hx - x1) / vx, b = (hx - x1) / vx; if (a > b) { const s = a; a = b; b = s; } if (a > t0) t0 = a; if (b < t1) t1 = b; }
  if (meets) { if (vy === 0) { if (y1 < -hy || y1 > hy) meets = false; } else { let a = (-hy - y1) / vy, b = (hy - y1) / vy; if (a > b) { const s = a; a = b; b = s; } if (a > t0) t0 = a; if (b < t1) t1 = b; } }
  if (meets && t0 <= t1) return 0;
  const ex1 = Math.max(0, Math.abs(x1) - hx), ey1 = Math.max(0, Math.abs(y1) - hy), ex2 = Math.max(0, Math.abs(x2) - hx), ey2 = Math.max(0, Math.abs(y2) - hy);
  let best = Math.min(ex1 * ex1 + ey1 * ey1, ex2 * ex2 + ey2 * ey2);
  const L2 = vx * vx + vy * vy;
  for (let q = 0; q < 4; q++) {
    const cx = q & 1 ? hx : -hx, cy = q & 2 ? hy : -hy;
    let t = L2 > 1e-18 ? ((cx - x1) * vx + (cy - y1) * vy) / L2 : 0;
    if (t < 0) t = 0; else if (t > 1) t = 1;
    const dx = cx - x1 - t * vx, dy = cy - y1 - t * vy, d2 = dx * dx + dy * dy;
    if (d2 < best) best = d2;
  }
  return Math.sqrt(best);
}

/**
 * TASK 1095: the SOURCE of a carve: a travel's pieces (a plan of #core relief-model: { moves (Float64Array, [ax, ay, bx, by] per piece), pathOf? (Int32Array: each
 * piece's path; none: one path), paths? (Int32Array [start, end, closed] per path; none: one open path over all the pieces) }) cut at `depth` with `surf`, or a
 * FILL's rings (`surf` null: a flat floor at `depth`). Registered once per grid (a plan carved again at the same depth is the same source) -> its index in g.sources:
 * { src, depth, surf, lo, hi (the pieces carved so far: a simulation carves a path in order) }.
 */
export function carveSource(g, src, depth, surf) {
  let ids = g.sourceOf.get(src);
  if (!ids) g.sourceOf.set(src, ids = []);
  for (const id of ids) { const e = g.sources[id]; if (e.depth === depth && e.surf === surf) return id; }
  const id = g.sources.length;
  g.sources.push({ src, depth, surf, lo: Infinity, hi: -Infinity });
  ids.push(id);
  return id;
}

/**
 * Carve the bit along the segment (ax, ay) -> (bx, by) with its tip `depth` mm below the top (> 0), `surf` = #core cutterSurface(bit). True if any point changed.
 * Only the rows the capsule crosses, and in each row only the span within reach of the segment, are visited. `sid` / `piece` (TASK 1095): the segment is piece
 * `piece` of source `sid` (carveSource); none: a source of its own.
 */
export function carveSegment(g, ax, ay, bx, by, depth, surf, sid = -1, piece = 0) {
  if (!surf || !(depth > 0)) return false;
  if (sid < 0) { sid = carveSource(g, { moves: Float64Array.of(ax, ay, bx, by) }, depth, surf); piece = 0; }
  const e = g.sources[sid];
  if (piece < e.lo) e.lo = piece;
  if (piece > e.hi) e.hi = piece;
  if (g.cells) return carveCells(g, ax, ay, bx, by, depth, surf);
  const cell = Math.max(g.dx, g.dy), R = surf.reach, band = R + cell / 2, flatTo = surf.flatTo;
  const vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy;
  const j0 = Math.max(0, Math.floor((Math.min(ay, by) - band - g.y0) / g.dy)), j1 = Math.min(g.ny - 1, Math.ceil((Math.max(ay, by) + band - g.y0) / g.dy));
  let changed = false;
  for (let j = j0; j <= j1; j++) {
    const py = g.y0 + j * g.dy;
    // the segment's part within `band` of this row (in y), then its x extent +- band: the row's span (conservative; each point is then measured exactly)
    let ta = 0, tb = 1;
    if (Math.abs(vy) > 1e-12) { const t1 = (py - band - ay) / vy, t2 = (py + band - ay) / vy; ta = Math.max(0, Math.min(t1, t2)); tb = Math.min(1, Math.max(t1, t2)); if (ta > tb) continue; }
    else if (Math.abs(py - ay) > band) continue;
    const xa = ax + ta * vx, xb = ax + tb * vx;
    const i0 = Math.max(0, Math.floor((Math.min(xa, xb) - band - g.x0) / g.dx)), i1 = Math.min(g.nx - 1, Math.ceil((Math.max(xa, xb) + band - g.x0) / g.dx));
    for (let i = i0; i <= i1; i++) {
      const px = g.x0 + i * g.dx;
      let t = L2 > 1e-18 ? ((px - ax) * vx + (py - ay) * vy) / L2 : 0;
      if (t < 0) t = 0; else if (t > 1) t = 1;
      const ex = px - (ax + t * vx), ey = py - (ay + t * vy), d = Math.sqrt(ex * ex + ey * ey);
      if (d > band) continue;
      const c = Math.min(1, Math.max(0, 0.5 + (R - d) / cell));
      const cutZ = -depth + surf.heightAt(d < R ? d : R);
      const k = j * g.nx + i;
      if (lower(g, k, cutZ, c, c >= 0.5 ? cutZ : NaN, d <= flatTo, sid, piece)) { changed = true; grow(g, i, j); }
    }
  }
  return changed;
}
// TASK 1146: the carve of a CELLS grid (g.cells: each point stands for its cell, drawn by the 3D Review: apps/shaper/src/review-heightfield.js). Per cell, plain
// minima (order-independent):
//   hc   the LOWEST the bit reaches over the cell (its surface at the cell's nearest distance to the segment);
//   zc, gx, gy   the cut that is lowest at the cell's CENTRE: its surface there (exact) and its slope there (the bit's own profile's slope, toward the travel);
//   edz, enx, eny, ee   the lowest cut that reaches the cell but NOT its centre (its lowest over the cell), and where its edge crosses the cell: the line
//        (p - c) . n = e (n: from the travel toward the centre; e = reach - the centre's distance, < 0), the tangent of its capsule there (all of the cut lies beyond it);
//   hn   at the cells' CORNERS (a grid of (nx + 1) x (ny + 1) nodes): the bit's surface at the corner (exact).
// The smooth field, the coverage, the floors' flags and owners are the POINT grid's (the Fusion part's surface and its rim rule read them; nothing reads them on a
// cells grid). cellSurfaces turns these into the surface the 3D draws.
const SAME_DIR = Math.cos((10 * Math.PI) / 180); // two cuts' directions closer than this: one edge line (a pass's next piece)
const slopeAt = (surf, d) => { const h = 1e-4, a = Math.max(0, d - h), b = Math.min(surf.reach, d + h); return b > a ? (surf.heightAt(b) - surf.heightAt(a)) / (b - a) : 0; };
function carveCells(g, ax, ay, bx, by, depth, surf) {
  const R = surf.reach, hx = g.dx / 2, hy = g.dy / 2, diag = Math.hypot(hx, hy), band = R + diag, hc = g.hc, zFloor = Math.max(-g.T, -depth), flat = surf.flatTo >= R, T = g.T;
  const vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy;
  // each cell's nearest distance, exactly: a cell whose whole box projects within the segment's span: its centre's distance across the segment less the box's
  // half-width across it; one wholly before the start (past the end): the start's (the end's) distance to the box; one across an end: segmentBoxDistance
  const Lv = Math.sqrt(L2), ux = Lv > 1e-9 ? vx / Lv : 0, uy = Lv > 1e-9 ? vy / Lv : 0, halfAlong = Math.abs(ux) * hx + Math.abs(uy) * hy, halfAcross = Math.abs(uy) * hx + Math.abs(ux) * hy;
  const zc = g.zc, edz = g.edz;
  let changed = false;
  let j0 = Math.max(0, Math.floor((Math.min(ay, by) - band - g.y0) / g.dy)), j1 = Math.min(g.ny - 1, Math.ceil((Math.max(ay, by) + band - g.y0) / g.dy));
  for (let j = j0; j <= j1; j++) {
    const py = g.y0 + j * g.dy;
    let ta = 0, tb = 1;
    if (Math.abs(vy) > 1e-12) { const t1 = (py - band - ay) / vy, t2 = (py + band - ay) / vy; ta = Math.max(0, Math.min(t1, t2)); tb = Math.min(1, Math.max(t1, t2)); if (ta > tb) continue; }
    else if (Math.abs(py - ay) > band) continue;
    const xa = ax + ta * vx, xb = ax + tb * vx;
    const i0 = Math.max(0, Math.floor((Math.min(xa, xb) - band - g.x0) / g.dx)), i1 = Math.min(g.nx - 1, Math.ceil((Math.max(xa, xb) + band - g.x0) / g.dx));
    for (let i = i0; i <= i1; i++) {
      const k = j * g.nx + i;
      // (already as deep as this cut's tip, or deeper, over the cell and at its centre, and the centre's cut ends beyond the cell: nothing this cut can change)
      if (hc[k] <= zFloor && zc[k] <= zFloor && g.wb[k] >= diag) continue;
      const px = g.x0 + i * g.dx, along = (px - ax) * ux + (py - ay) * uy;
      let dc;
      if (Lv <= 1e-9 || along + halfAlong <= 0) { const ox = Math.max(0, Math.abs(ax - px) - hx), oy = Math.max(0, Math.abs(ay - py) - hy); dc = Math.sqrt(ox * ox + oy * oy); } // all of it before the start: from a
      else if (along - halfAlong >= Lv) { const ox = Math.max(0, Math.abs(bx - px) - hx), oy = Math.max(0, Math.abs(by - py) - hy); dc = Math.sqrt(ox * ox + oy * oy); } // all past the end: from b
      else if (along >= halfAlong && along + halfAlong <= Lv) dc = Math.max(0, Math.abs((px - ax) * uy - (py - ay) * ux) - halfAcross); // beside it
      else { // across an end: the exact solver, unless the cell's centre is within reach and even the nearest the cell could come (its centre's distance less
        // half its diagonal) cannot lower its lowest: then that bound stands for the cut's lowest over the cell (only ever lower than the truth: conservative)
        let t0 = Lv > 1e-9 ? along / Lv : 0; if (t0 < 0) t0 = 0; else if (t0 > 1) t0 = 1;
        const cx0 = px - ax - t0 * vx, cy0 = py - ay - t0 * vy, d0 = Math.sqrt(cx0 * cx0 + cy0 * cy0);
        if (d0 <= R && (flat || -depth + surf.heightAt(Math.max(0, d0 - diag)) >= hc[k])) dc = Math.max(0, d0 - diag);
        else dc = segmentBoxDistance(ax - px, ay - py, bx - px, by - py, hx, hy);
      }
      if (dc > R) continue;
      const z = flat ? zFloor : Math.max(-T, -depth + surf.heightAt(dc));
      if (z < hc[k]) { hc[k] = z; changed = true; grow(g, i, j); }
      // the centre: the cut's surface and slope there, or (out of its reach) its edge across the cell
      let t = Lv > 1e-9 ? along / Lv : 0; if (t < 0) t = 0; else if (t > 1) t = 1;
      const fx = ax + t * vx, fy = ay + t * vy, ex = px - fx, ey = py - fy, d = Math.sqrt(ex * ex + ey * ey);
      if (d <= R) {
        const zcut = flat ? zFloor : Math.max(-T, -depth + surf.heightAt(d)), b = d > 1e-9 ? R - d : Infinity;
        // the lowest at the centre; on a tie (pieces of one pass, one depth) the one whose edge lies farthest past the centre: the union of their reaches ends there
        const tie = zcut >= zc[k] - EPS && zcut <= zc[k] + EPS, ux1 = d > 1e-9 ? ex / d : 0, uy1 = d > 1e-9 ? ey / d : 0;
        if (zcut < zc[k] - EPS) { // lower: this cut alone, its slope, where it ends past the centre
          if (g.wz[k] < g.oz[k]) g.oz[k] = g.wz[k]; // (the cut it replaces still lies over the cell)
          g.wz[k] = z; zc[k] = zcut;
          const s = flat || d < 1e-9 || zcut <= -T ? 0 : slopeAt(surf, d) / d; // (the profile's slope, along the direction away from the travel)
          g.gx[k] = s * ex; g.gy[k] = s * ey; g.wb[k] = b; g.wnx[k] = ux1; g.wny[k] = uy1; g.w2b[k] = -Infinity; g.wam[k] = 0; changed = true; grow(g, i, j);
        } else if (!tie) { if (z < g.oz[k]) { g.oz[k] = z; changed = true; grow(g, i, j); } // (a cut over the centre, not the lowest there: how low it goes in the cell)
        } else if (tie && b > -Infinity) {
          if (z < g.wz[k]) g.wz[k] = z; // as low (a pass's next piece, another pass at that depth): where it ends, in its own direction: the two directions whose ends
          // lie farthest past the centre are kept (cellSurfaces keeps the one whose line the corners agree with)
          if (!Number.isFinite(g.wb[k]) || ux1 * g.wnx[k] + uy1 * g.wny[k] >= SAME_DIR) { if (b > g.wb[k]) { g.wb[k] = b; g.wnx[k] = ux1; g.wny[k] = uy1; changed = true; grow(g, i, j); } }
          else if (!Number.isFinite(g.w2b[k]) || ux1 * g.w2x[k] + uy1 * g.w2y[k] >= SAME_DIR) { if (b > g.w2b[k]) { g.w2b[k] = b; g.w2x[k] = ux1; g.w2y[k] = uy1; changed = true; grow(g, i, j); } }
          else if (!g.wam[k]) { g.wam[k] = 1; changed = true; grow(g, i, j); } // (a third direction: no one line holds)
        }
      } else {
        // the cuts that miss the centre, by direction: the first direction's lowest (on a tie the one whose edge comes nearest the centre), a second direction's
        // lowest likewise, a third: flagged (no one edge line holds)
        const nx1 = ex / d, ny1 = ey / d, ee1 = R - d;
        if (!Number.isFinite(edz[k]) || nx1 * g.enx[k] + ny1 * g.eny[k] >= SAME_DIR) {
          if (z < edz[k] - EPS || (z <= edz[k] + EPS && ee1 > g.ee[k])) { edz[k] = Math.min(edz[k], z); g.enx[k] = nx1; g.eny[k] = ny1; g.ee[k] = ee1; changed = true; grow(g, i, j); }
        } else if (!Number.isFinite(g.e2z[k]) || nx1 * g.e2x[k] + ny1 * g.e2y[k] >= SAME_DIR) {
          if (z < g.e2z[k] - EPS || (z <= g.e2z[k] + EPS && ee1 > g.e2e[k])) { g.e2z[k] = Math.min(g.e2z[k], z); g.e2x[k] = nx1; g.e2y[k] = ny1; g.e2e[k] = ee1; changed = true; grow(g, i, j); }
        } else if (!g.eam[k]) { g.eam[k] = 1; changed = true; grow(g, i, j); }
      }
    }
  }
  // the corners (nodes at x0 - dx / 2 + i dx, y0 - dy / 2 + j dy): the bit's surface at each, exact
  const hn = g.hn, NX = g.nx + 1, nx0 = g.x0 - hx, ny0 = g.y0 - hy;
  j0 = Math.max(0, Math.floor((Math.min(ay, by) - R - ny0) / g.dy)); j1 = Math.min(g.ny, Math.ceil((Math.max(ay, by) + R - ny0) / g.dy));
  for (let j = j0; j <= j1; j++) {
    const py = ny0 + j * g.dy;
    let ta = 0, tb = 1;
    if (Math.abs(vy) > 1e-12) { const t1 = (py - R - ay) / vy, t2 = (py + R - ay) / vy; ta = Math.max(0, Math.min(t1, t2)); tb = Math.min(1, Math.max(t1, t2)); if (ta > tb) continue; }
    else if (Math.abs(py - ay) > R) continue;
    const xa = ax + ta * vx, xb = ax + tb * vx;
    const i0 = Math.max(0, Math.floor((Math.min(xa, xb) - R - nx0) / g.dx)), i1 = Math.min(g.nx, Math.ceil((Math.max(xa, xb) + R - nx0) / g.dx));
    for (let i = i0; i <= i1; i++) {
      const q = j * NX + i;
      if (hn[q] < zFloor - EPS) continue;
      if (hn[q] <= zFloor + EPS && g.ncv[4 * q] >= g.dx && g.ncv[4 * q + 1] >= g.dx && g.ncv[4 * q + 2] >= g.dy && g.ncv[4 * q + 3] >= g.dy) continue; // (this low, its sides all reached)
      const px = nx0 + i * g.dx;
      let t = L2 > 1e-18 ? ((px - ax) * vx + (py - ay) * vy) / L2 : 0; if (t < 0) t = 0; else if (t > 1) t = 1;
      const ex = px - ax - t * vx, ey = py - ay - t * vy, d2 = ex * ex + ey * ey;
      if (d2 > R * R) continue;
      const z = flat ? zFloor : Math.max(-T, -depth + surf.heightAt(Math.sqrt(d2)));
      const lowerHere = z < hn[q] - EPS;
      if (!lowerHere && !(flat && z <= hn[q] + EPS)) continue;
      if (lowerHere) hn[q] = z;
      // a flat cut: how far along each side from this corner it reaches (the step's crossing); kept as the farthest of the flat cuts this low
      const cv = g.ncv, dq = Math.sqrt(d2);
      let moved = lowerHere;
      for (let s4 = 0; s4 < 4; s4++) {
        const len = s4 < 2 ? g.dx : g.dy;
        if (!lowerHere && cv[4 * q + s4] >= len) continue; // (already the whole side)
        let reach = 0;
        if (flat) {
          if (dq + len <= R) reach = len; // (the whole side within reach: no need to solve)
          else { const sx = s4 === 0 ? len : s4 === 1 ? -len : 0, sy = s4 === 2 ? len : s4 === 3 ? -len : 0, sp = capsuleSpan(px, py, sx, sy, ax, ay, bx, by, R); reach = sp && sp[0] <= 1e-9 ? sp[1] * len : 0; }
        }
        if (lowerHere || reach > cv[4 * q + s4]) { cv[4 * q + s4] = reach; moved = true; }
      }
      if (moved) { changed = true; growCorner(g, i, j); }
    }
  }
  return changed;
}

/** Carve a path (points [{ x, y }], closed: back to its first point) segment by segment (one source: TASK 1095). True if any point changed. */
export function carvePath(g, pts, closed, depth, surf) {
  const n = pts.length;
  if (n === 1) return carveSegment(g, pts[0].x, pts[0].y, pts[0].x, pts[0].y, depth, surf);
  const mv = [];
  for (let i = 1; i < n; i++) mv.push(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y);
  if (closed && n > 2) mv.push(pts[n - 1].x, pts[n - 1].y, pts[0].x, pts[0].y);
  const m = mv.length / 4, src = { moves: Float64Array.from(mv), paths: Int32Array.of(0, m, closed && n > 2 ? 1 : 0) }, sid = carveSource(g, src, depth, surf);
  let changed = false;
  for (let p = 0; p < m; p++) if (carveSegment(g, mv[4 * p], mv[4 * p + 1], mv[4 * p + 2], mv[4 * p + 3], depth, surf, sid, p)) changed = true;
  return changed;
}

/**
 * FILL the area inside `rings` ([[{ x, y }]], EVEN-ODD: a ring inside another is a hole) at `depth` (the bit's tip sweeps all of it: a flat floor, full coverage):
 * the area an Origin pocket clears inside its bit-centre path, or (at the board's thickness) the piece a through Inside cut frees. Its edge is the path's own
 * carve (the caller carves the ring as a path too). True if any point changed.
 */
export function fillRings(g, rings, depth) {
  if (!(depth > 0)) return false;
  const edges = [];
  for (const r of rings) for (let a = 0, n = r.length; a < n; a++) { const p = r[a], q = r[(a + 1) % n]; if (p.y !== q.y) edges.push(p.x, p.y, q.x, q.y); }
  if (!edges.length) return false;
  const sid = carveSource(g, rings, depth, null); // (a fill: no bit)
  let minY = Infinity, maxY = -Infinity;
  for (let e = 1; e < edges.length; e += 2) { if (edges[e] < minY) minY = edges[e]; if (edges[e] > maxY) maxY = edges[e]; }
  const j0 = Math.max(0, Math.ceil((minY - g.y0) / g.dy)), j1 = Math.min(g.ny - 1, Math.floor((maxY - g.y0) / g.dy));
  let changed = false;
  const xs = [];
  for (let j = j0; j <= j1; j++) {
    const py = g.y0 + j * g.dy;
    xs.length = 0;
    for (let e = 0; e < edges.length; e += 4) {
      const x1 = edges[e], y1 = edges[e + 1], x2 = edges[e + 2], y2 = edges[e + 3];
      if ((y1 > py) !== (y2 > py)) xs.push(x1 + ((py - y1) * (x2 - x1)) / (y2 - y1));
    }
    xs.sort((a, b) => a - b);
    for (let q = 0; q + 1 < xs.length; q += 2) {
      const i0 = Math.max(0, Math.ceil((xs[q] - g.x0) / g.dx)), i1 = Math.min(g.nx - 1, Math.floor((xs[q + 1] - g.x0) / g.dx));
      for (let i = i0; i <= i1; i++) {
        const k = j * g.nx + i;
        if (lower(g, k, -depth, 1, -depth, true, sid, 0)) { changed = true; grow(g, i, j); }
        if (g.cells && Math.max(-g.T, -depth) < g.zc[k]) { g.zc[k] = Math.max(-g.T, -depth); g.gx[k] = 0; g.gy[k] = 0; g.wb[k] = Infinity; g.w2b[k] = -Infinity; g.wam[k] = 0; if (g.wz[k] < g.oz[k]) g.oz[k] = g.wz[k]; g.wz[k] = g.zc[k]; changed = true; grow(g, i, j); } // (TASK 1146: its centre: a flat floor)
      }
    }
  }
  if (g.cells) { // TASK 1146: the cells' corners inside the rings: the floor
    const NX = g.nx + 1, nx0 = g.x0 - g.dx / 2, ny0 = g.y0 - g.dy / 2, z = Math.max(-g.T, -depth);
    const n0 = Math.max(0, Math.ceil((minY - ny0) / g.dy)), n1 = Math.min(g.ny, Math.floor((maxY - ny0) / g.dy));
    for (let j = n0; j <= n1; j++) {
      const py = ny0 + j * g.dy;
      xs.length = 0;
      for (let e = 0; e < edges.length; e += 4) {
        const x1 = edges[e], y1 = edges[e + 1], x2 = edges[e + 2], y2 = edges[e + 3];
        if ((y1 > py) !== (y2 > py)) xs.push(x1 + ((py - y1) * (x2 - x1)) / (y2 - y1));
      }
      xs.sort((p, q) => p - q);
      for (let q = 0; q + 1 < xs.length; q += 2) {
        const i0 = Math.max(0, Math.ceil((xs[q] - nx0) / g.dx)), i1 = Math.min(g.nx, Math.floor((xs[q + 1] - nx0) / g.dx));
        for (let i = i0; i <= i1; i++) {
          const k = j * NX + i, lowerHere = z < g.hn[k] - EPS;
          if (!lowerHere && z > g.hn[k] + EPS) continue;
          if (lowerHere) { g.hn[k] = z; g.ncv[4 * k + 2] = 0; g.ncv[4 * k + 3] = 0; }
          const px = nx0 + i * g.dx, rR = Math.min(g.dx, xs[q + 1] - px), rL = Math.min(g.dx, px - xs[q]); // (along x: to the ring's crossings on this row)
          if (lowerHere || rR > g.ncv[4 * k]) g.ncv[4 * k] = rR;
          if (lowerHere || rL > g.ncv[4 * k + 1]) g.ncv[4 * k + 1] = rL;
          changed = true; growCorner(g, i, j);
        }
      }
    }
  }
  return changed;
}

// ── TASK 1146 (advisor round 2): THE SURFACE THE 3D DRAWS over a CELLS grid. Each cell is drawn as a PLANE through its centre with the slope of the cut that is
// lowest there (a ball's or a V's own slope; 0 for a flat floor, the board's top, a fill), and where the lowest cut that does not reach the centre makes a real
// step inside the cell, its EDGE splits the cell: beyond that line (the cut's side) a flat floor at that cut's lowest over the cell. Each piece is then lowered
// until it is at or below the exact carve at every corner of the cell on its side (the corners are carved exactly: hn), so the drawn surface is never above the
// wood at the cell's sample points (its centre: exact; its corners). A wall is drawn only where two pieces disagree by more than `wallTolCells` of a cell
// (apps/shaper/src/review-heightfield.js: at a cell's edge line, or between two cells): a real step (an end mill's wall, a terrace's edge); planes that nearly
// meet (a ball's scallops) join. A cell steeper than `maxSlope` (a flank near the vertical: its tangent turns faster than a cell can show, the neighbours'
// tangents would not meet) is drawn as the plane through its four corners (exact, shared with its neighbours: a V's wall is one slope), no higher than its
// centre. A cell whose lowest (hc) lies below its pieces by more than the tolerance (a cut narrower than the samples, between them) is drawn level at that lowest:
// it is never drawn above that cut.
export const CELL_SURFACE = Object.freeze({ wallTolCells: 0.25, maxSlope: 0.7 });
/** The wall tolerance of a grid (mm): CELL_SURFACE.wallTolCells of its cell. */
export const wallTolOf = (g) => CELL_SURFACE.wallTolCells * Math.max(g.dx, g.dy);
/**
 * cellSurfaces(g, A, B, r): the drawn surface of the cells of rectangle r ({ i0, i1, j0, j1 }, inclusive, clamped to the grid; the whole grid when left out) of a CELLS grid into A, B (Float32Array, 4 per cell, row-major: the 3D's two textures):
 * A = [the main plane's height at the cell's centre, its slope x, its slope y, 1 when the cell has an edge], B = [the edge's normal x, y (toward the centre), its
 * offset e (the line (p - c) . n = e; the other side: below e), the flat height on the other side]. The edge is either a cut that does not reach the centre (its
 * floor beyond, lower) or the centre's own cut ending inside the cell (beyond, the wood it did not cut: flat at the lowest of the cell's corners there).
 */
export function cellSurfaces(g, A, B, r = { i0: 0, i1: g.nx - 1, j0: 0, j1: g.ny - 1 }) {
  const { nx, dx, dy } = g, hx = dx / 2, hy = dy / 2, NX = nx + 1, tol = wallTolOf(g), hn = g.hn;
  const OX = [-hx, hx, -hx, hx], OY = [-hy, -hy, hy, hy], corner = [0, 0, 0, 0], z = [0, 0, 0, 0], low = [false, false, false, false]; // (one cell's, reused)
  for (let j = Math.max(0, r.j0); j <= Math.min(g.ny - 1, r.j1); j++) for (let i = Math.max(0, r.i0); i <= Math.min(nx - 1, r.i1); i++) {
    const k = j * nx + i, steep = Math.hypot(g.gx[k], g.gy[k]) > CELL_SURFACE.maxSlope;
    corner[0] = j * NX + i; corner[1] = j * NX + i + 1; corner[2] = (j + 1) * NX + i; corner[3] = (j + 1) * NX + i + 1;
    for (let q = 0; q < 4; q++) z[q] = hn[corner[q]];
    let zH = g.zc[k], gx = g.gx[k], gy = g.gy[k];
    if (steep) { // a steep flank: its tangent turns faster than a cell shows (neighbours' tangents would not meet): the plane through its four corners (exact; shared
      // with the neighbours: they meet), no higher than its centre (exact)
      gx = (z[1] + z[3] - z[0] - z[2]) / (2 * dx); gy = (z[2] + z[3] - z[0] - z[1]) / (2 * dy);
      const mean = (z[0] + z[1] + z[2] + z[3]) / 4;
      zH = Math.min(mean, g.zc[k]);
      // one slope only: the corners on one plane and the centre on it (within the tolerance); else (a step, a crease in the cell) level at the cell's lowest
      if (Math.abs(z[0] + z[3] - z[1] - z[2]) / 4 > tol || Math.abs(mean - g.zc[k]) > tol) {
        A[4 * k] = g.hc[k]; A[4 * k + 1] = 0; A[4 * k + 2] = 0; A[4 * k + 3] = 0; B[4 * k] = 0; B[4 * k + 1] = 0; B[4 * k + 2] = 0; B[4 * k + 3] = 0;
        continue;
      }
      // and no higher than the centre cut's tangent at any corner: the bit's surface is convex (it lies over its tangent), so the plane lies under it everywhere
      let over = 0;
      for (let q = 0; q < 4; q++) over = Math.max(over, zH + gx * OX[q] + gy * OY[q] - (g.zc[k] + g.gx[k] * OX[q] + g.gy[k] * OY[q]));
      zH -= over;
    }
    let edge = false, n0 = 0, n1 = 0, e = 0, zL = 0;
    if (!steep) { // a STEP between flat floors through the cell: its corners on two levels, the crossing on each side where the lower floor's cuts end (exact: ncv); the
      // line through the two crossings (the neighbour cell shares each crossing: the wall runs on unbroken)
      const lo = Math.min(z[0], z[1], z[2], z[3]), hi = Math.max(z[0], z[1], z[2], z[3]);
      let twoLevels = true, nLow = 0;
      for (let q = 0; q < 4; q++) { if (!(z[q] - lo <= tol || hi - z[q] <= tol)) twoLevels = false; low[q] = z[q] - lo <= tol; if (low[q]) nLow++; }
      if (hi - lo > tol && twoLevels) {
        if (!(nLow === 2 && low[0] === low[3])) { // (not a saddle)
          const SIDES = [[0, 1, 0, 1], [1, 3, 2, 3], [3, 2, 1, 0], [2, 0, 3, 2]]; // [from corner, to corner, the from-corner's side slot toward it, the to-corner's toward the from]
          const pts = [];
          for (const [a, b, sa, sb] of SIDES) {
            if (low[a] === low[b]) continue;
            const from = low[a] ? a : b, to = low[a] ? b : a, slot = low[a] ? sa : sb, len = Math.hypot(OX[to] - OX[from], OY[to] - OY[from]);
            const r = g.ncv[4 * corner[from] + slot];
            if (!(r > 0)) { pts.length = 0; break; }
            const t = Math.min(0.98, Math.max(0.02, r / len));
            pts.push([OX[from] + (OX[to] - OX[from]) * t, OY[from] + (OY[to] - OY[from]) * t]);
          }
          if (pts.length === 2) {
            let m0 = -(pts[1][1] - pts[0][1]), m1 = pts[1][0] - pts[0][0];
            const L = Math.hypot(m0, m1); m0 /= L; m1 /= L;
            let f = pts[0][0] * m0 + pts[0][1] * m1;
            if (0 < f) { m0 = -m0; m1 = -m1; f = -f; } // (the centre on the main side: (c - c) . n = 0 >= e)
            let zOther = Infinity, otherHas = false, mainLow = null;
            for (let q = 0; q < 4; q++) if (OX[q] * m0 + OY[q] * m1 < f) { zOther = Math.min(zOther, z[q]); otherHas = true; } else mainLow = low[q];
            // the other side's corners all on one level, the main side's on the other
            let consistent = otherHas && mainLow !== null;
            for (let q = 0; q < 4 && consistent; q++) if ((OX[q] * m0 + OY[q] * m1 < f) === (low[q] === mainLow)) consistent = false;
            if (consistent) { edge = true; n0 = m0; n1 = m1; e = f; zL = zOther; }
          }
        }
      }
    }
    if (!steep && !edge && Number.isFinite(g.edz[k])) {
      n0 = g.enx[k]; n1 = g.eny[k]; e = g.ee[k];
      edge = g.edz[k] < zH + e * (gx * n0 + gy * n1) - tol; // (a real step where the edge crosses: the cut's floor below the main plane there)
      zL = g.edz[k];
      // the corners must agree: on the main side none below the main plane (no other cut there), on the cut's side none above the main plane
      for (let q = 0; q < 4 && edge; q++) { const side = OX[q] * n0 + OY[q] * n1 < e, zp = zH + gx * OX[q] + gy * OY[q], w = hn[corner[q]]; if (side ? w > zp - tol : w < zp - tol) edge = false; }
      // a cut from another direction (each lies beyond its own tangent line, seen from the centre): it must not reach the main side (its corners, where the
      // line crosses the cell's sides); a third direction: no edge
      if (edge && (g.eam[k] || (Number.isFinite(g.e2z[k]) && g.e2z[k] < zH + tol && !sideClear(OX, OY, n0, n1, e, g.e2x[k], g.e2y[k], g.e2e[k])))) edge = false;
    }
    for (let c = 0; c < 2 && !steep && !edge && !g.wam[k]; c++) { // the centre's own cut ENDS inside the cell (two directions kept): beyond its edge the wood is higher (another floor, the top),
      // flat at its corners' lowest; the line the corners agree with (beyond it all higher than the main plane, before it none)
      const b = c ? g.w2b[k] : g.wb[k], ux = c ? g.w2x[k] : g.wnx[k], uy = c ? g.w2y[k] : g.wny[k];
      if (!Number.isFinite(b)) continue;
      let zB = Infinity, agree = true;
      for (let q = 0; q < 4; q++) {
        const beyond = OX[q] * ux + OY[q] * uy > b, zp = zH + gx * OX[q] + gy * OY[q], w = hn[corner[q]];
        if (beyond) { zB = Math.min(zB, w); if (w < zp + tol) agree = false; } else if (w > zp + tol) agree = false;
      }
      // with two directions kept, the region beyond this line must lie beyond the other's line too (else that cut takes some of it): the region's corners and
      // where the line crosses the cell's sides
      const ob = c ? g.wb[k] : g.w2b[k], ox2 = c ? g.wnx[k] : g.w2x[k], oy2 = c ? g.wny[k] : g.w2y[k];
      if (agree && Number.isFinite(ob)) {
        const pts = [];
        for (let q = 0; q < 4; q++) {
          const ax = OX[q], ay = OY[q], bx = OX[(q === 0 ? 1 : q === 1 ? 3 : q === 3 ? 2 : 0)], by = OY[(q === 0 ? 1 : q === 1 ? 3 : q === 3 ? 2 : 0)];
          const fa = ax * ux + ay * uy - b, fb = bx * ux + by * uy - b;
          if (fa > 0) pts.push([ax, ay]);
          if ((fa > 0) !== (fb > 0)) { const t = fa / (fa - fb); pts.push([ax + (bx - ax) * t, ay + (by - ay) * t]); }
        }
        for (const [px, py] of pts) if (px * ox2 + py * oy2 < ob - 1e-9) agree = false;
      }
      // (not when a cut that misses the centre goes lower than that: it may cut there, between the corners)
      if (agree && Number.isFinite(zB) && zB > zH + b * (gx * ux + gy * uy) + tol && !(g.edz[k] < zB - tol) && !(g.oz[k] < zB - tol)) { edge = true; n0 = -ux; n1 = -uy; e = -b; zL = zB; }
    }
    let lowH = 0, lowL = 0;
    for (let q = 0; q < 4; q++) {
      const ox = OX[q], oy = OY[q], wood = hn[corner[q]];
      if (edge && ox * n0 + oy * n1 < e) lowL = Math.max(lowL, zL - wood);
      else lowH = Math.max(lowH, zH + gx * ox + gy * oy - wood);
    }
    // a cut the pieces do not show (narrower than the samples: it passes between the centre and the corners) still takes the cell's lowest (hc) below them
    let hMin = Infinity;
    for (let q = 0; q < 4; q++) hMin = Math.min(hMin, zH - lowH + gx * OX[q] + gy * OY[q]);
    const drawnMin = edge ? Math.min(hMin, zL - lowL) : hMin;
    // (or a cut over the centre that is not the lowest there yet dips below the main plane in the cell: the plane does not hold)
    if (g.hc[k] < drawnMin - tol || g.oz[k] < hMin - tol) { // such a cut: level, at the lowest the cuts reach over the cell (hc: never above the wood anywhere in it)
      A[4 * k] = g.hc[k]; A[4 * k + 1] = 0; A[4 * k + 2] = 0; A[4 * k + 3] = 0; B[4 * k] = 0; B[4 * k + 1] = 0; B[4 * k + 2] = 0; B[4 * k + 3] = 0;
      continue;
    }
    A[4 * k] = zH - lowH; A[4 * k + 1] = gx; A[4 * k + 2] = gy; A[4 * k + 3] = edge ? 1 : 0;
    B[4 * k] = edge ? n0 : 0; B[4 * k + 1] = edge ? n1 : 0; B[4 * k + 2] = e; B[4 * k + 3] = edge ? zL - lowL : 0;
  }
}
// does the part of the cell (corners OX, OY) where (p . n) >= e lie wholly where (p . m) >= f? (its corners there, and where the line crosses the cell's sides)
function sideClear(OX, OY, n0, n1, e, m0, m1, f) {
  const ring = [0, 1, 3, 2];
  for (let r = 0; r < 4; r++) {
    const a = ring[r], b = ring[(r + 1) % 4], fa = OX[a] * n0 + OY[a] * n1 - e, fb = OX[b] * n0 + OY[b] * n1 - e;
    if (fa >= 0 && OX[a] * m0 + OY[a] * m1 < f - 1e-9) return false;
    if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb), px = OX[a] + (OX[b] - OX[a]) * t, py = OY[a] + (OY[b] - OY[a]) * t; if (px * m0 + py * m1 < f - 1e-9) return false; }
  }
  return true;
}
/** The drawn surface at (x, y) (cellSurfaces' A, B): the piece of its cell there (no lower than the board's bottom: -T = no wood). The 3D's shader draws the same. */
export function cellSurfaceAt(g, A, B, x, y) {
  const i = Math.min(g.nx - 1, Math.max(0, Math.floor((x - g.x0) / g.dx + 0.5))), j = Math.min(g.ny - 1, Math.max(0, Math.floor((y - g.y0) / g.dy + 0.5))), k = j * g.nx + i;
  const rx = x - (g.x0 + i * g.dx), ry = y - (g.y0 + j * g.dy);
  const z = A[4 * k + 3] > 0.5 && rx * B[4 * k] + ry * B[4 * k + 1] < B[4 * k + 2] ? B[4 * k + 3] : A[4 * k] + A[4 * k + 1] * rx + A[4 * k + 2] * ry;
  return Math.max(-g.T, Math.min(0, z));
}

// ── TASK 1095 (BUG-860, the slope sawtooth): THE RIM RULE, read by the Fusion part's mesh (#core adaptive-mesh partMesh; TASK 1146: no longer by the web 3D, which
// draws its cells grid as columns: this rule's `top` clamp drew BUG-918's false spikes there; the Fusion part still reads it). A sloped bit's RIM is where its surface ENDS: on a flat surface (the board's top, a floor: a crease, the ball's kink) or at
// its reach (a ball at or past its radius: its SHANK WALL, the wood beyond). A cell edge with a sloped point (flat 0) whose two points were cut by different
// surfaces holds it: its place on the edge is SOLVED from the two points' own cuts (each a bit's exact profile at its exact distance to its travel, read from
// the cut's source; the seed's: the board's top), not read off the samples: where the travel's capsules of the radius at that height end (exact), with each
// side's height there: one height (a crease) or two (a wall between). The cell is then split along that line (two pieces at their exact heights, the wall
// between), as marching squares splits a quad on two crisp floors (quadClass / isoFromHigh: the flat bits' rule, unchanged: an edge of two flat points keeps
// it). Two passes side by side (a CUSP: each bit's surface reaches past the other's point) stay a straight edge, as before (the passes' scallops). Every vertex
// is on the exact carve; each piece is one bit's surface (convex: its chords lie above it), so a piece is never deeper than its bit.

/** The rim rule's values: `tolMm` the mesh's tolerance (the largest vertical distance from the exact carve a straight edge may keep: a crease gentler than
 *  that is drawn straight; #core adaptive-mesh ADAPTIVE_MESH.maxErrorMm reads it); `window` the pieces of a travel either side of a point's own piece its
 *  surface reads (a point near a piece's end may be nearer the next one); `margin` how far (a fraction of the edge) a crossing stays inside its edge (each
 *  piece keeps an area). */
export const RIM = Object.freeze({ tolMm: 0.02, window: 2, margin: 1e-3 });
/** TASK 1095: the height the meshes draw at a point: its crisp floor, the exact carve there (the smooth field `h` is the live surface's: settledZ, the add-in's
 *  grid form's). */
export const meshZ = (g, k) => g.hc[k];

// the pieces of source `e` whose surface a point of piece `piece` reads: its own and RIM.window either side along its path (round a closed one), carved only
function windowPieces(e, piece, out) {
  const src = e.src, np = src.moves.length / 4;
  let st = 0, en = np, closed = false;
  if (src.paths) { const p = src.pathOf ? src.pathOf[piece] : 0; st = src.paths[3 * p]; en = src.paths[3 * p + 1]; closed = src.paths[3 * p + 2] === 1; }
  out.length = 0;
  for (let dj = -RIM.window; dj <= RIM.window; dj++) {
    let q = piece + dj;
    if (q < st || q >= en) { if (!closed || en - st <= 2 * RIM.window) continue; q = st + ((((q - st) % (en - st)) + (en - st)) % (en - st)); }
    if (q >= e.lo && q <= e.hi) out.push(q);
  }
  return out;
}
const WIN = [];
// the distance from (x, y) to the travel of point k's cut (its window: windowPieces)
function distOf(g, k, x, y) {
  const e = g.sources[g.own[k]], M = e.src.moves;
  let best = Infinity;
  for (const q of windowPieces(e, g.ownPiece[k], WIN)) {
    const ax = M[4 * q], ay = M[4 * q + 1], vx = M[4 * q + 2] - ax, vy = M[4 * q + 3] - ay, L2 = vx * vx + vy * vy;
    let t = L2 > 1e-18 ? ((x - ax) * vx + (y - ay) * vy) / L2 : 0;
    if (t < 0) t = 0; else if (t > 1) t = 1;
    const d = Math.hypot(x - ax - t * vx, y - ay - t * vy);
    if (d < best) best = d;
  }
  return best;
}
// does point k's cut reach (x, y)? (its own piece first: most points are well inside it)
function reaches(g, k, x, y) {
  const e = g.sources[g.own[k]], M = e.src.moves, q = g.ownPiece[k], R = e.surf.reach;
  const ax = M[4 * q], ay = M[4 * q + 1], vx = M[4 * q + 2] - ax, vy = M[4 * q + 3] - ay, L2 = vx * vx + vy * vy;
  let t = L2 > 1e-18 ? ((x - ax) * vx + (y - ay) * vy) / L2 : 0;
  if (t < 0) t = 0; else if (t > 1) t = 1;
  return Math.hypot(x - ax - t * vx, y - ay - t * vy) <= R || distOf(g, k, x, y) <= R;
}
// the exact surface of point k's cut at (x, y): Infinity where its bit does not reach; the seed's (the uncut board) for an uncut point; a fill's floor
function surfaceOf(g, k, x, y) {
  const sid = g.own[k];
  if (sid < 0) return g.seed.hc[k];
  const e = g.sources[sid];
  if (!e.surf) return Math.max(-g.T, -e.depth);
  const d = distOf(g, k, x, y);
  return d <= e.surf.reach ? Math.max(-g.T, -e.depth + e.surf.heightAt(d)) : Infinity;
}
// the ONE height of point k's surface when it is flat (the seed: the uncut board; a fill's floor; a flat bit's floor (an end mill's), within its reach), else null
function levelOf(g, k) {
  const sid = g.own[k];
  if (sid < 0) return g.seed.hc[k];
  const e = g.sources[sid];
  return !e.surf || e.surf.flatTo >= e.surf.reach ? Math.max(-g.T, -e.depth) : null;
}
// the radius (<= reach) where source e's surface reaches height z (its profile inverted: monotone), cached per height; `wall`: the surface stops below z
function radiusAt(e, z) {
  if (!e.rho) e.rho = new Map();
  let r = e.rho.get(z);
  if (r) return r;
  const R = e.surf.reach, want = e.depth + z;
  if (e.surf.heightAt(R) < want - 1e-12) r = { rho: R, wall: true, slope: Infinity };
  else {
    let lo = 0, hi = R;
    for (let it = 0; it < 50; it++) { const m = (lo + hi) / 2; if (e.surf.heightAt(m) < want) lo = m; else hi = m; }
    const rho = (lo + hi) / 2, a = Math.max(0, rho - 1e-5), b = Math.min(R, rho + 1e-5);
    r = { rho, wall: false, slope: b > a ? (e.surf.heightAt(b) - e.surf.heightAt(a)) / (b - a) : 0 }; // (the kink's slope: the bit's there, the level's 0)
  }
  e.rho.set(z, r);
  return r;
}
// the part [t0, t1] of the segment (px, py) + t (vx, vy), t in [0, 1], within `rho` of the segment (ax, ay)-(bx, by) (a capsule: convex, so one interval), or null
function capsuleSpan(px, py, vx, vy, ax, ay, bx, by, rho) {
  let t0 = Infinity, t1 = -Infinity;
  const disk = (cx, cy) => { // |p + t v - c| = rho
    const ox = px - cx, oy = py - cy, A = vx * vx + vy * vy, B = 2 * (ox * vx + oy * vy), C = ox * ox + oy * oy - rho * rho, D = B * B - 4 * A * C;
    if (A < 1e-30 || D < 0) return;
    const q = Math.sqrt(D);
    t0 = Math.min(t0, (-B - q) / (2 * A)); t1 = Math.max(t1, (-B + q) / (2 * A));
  };
  disk(ax, ay); disk(bx, by);
  const wx = bx - ax, wy = by - ay, W = Math.hypot(wx, wy);
  if (W > 1e-12) { // the band beside the segment: |cross| <= rho and the foot within it
    const ux = wx / W, uy = wy / W, c0 = (px - ax) * uy - (py - ay) * ux, c1 = vx * uy - vy * ux, f0 = (px - ax) * ux + (py - ay) * uy, f1 = vx * ux + vy * uy;
    let lo = -Infinity, hi = Infinity;
    const clip = (a, b, min, max) => { // min <= a + b t <= max
      if (Math.abs(b) < 1e-30) { if (a < min || a > max) { lo = Infinity; hi = -Infinity; } return; }
      const u = (min - a) / b, w = (max - a) / b;
      lo = Math.max(lo, Math.min(u, w)); hi = Math.min(hi, Math.max(u, w));
    };
    clip(c0, c1, -rho, rho); clip(f0, f1, 0, W);
    if (lo <= hi) { t0 = Math.min(t0, lo); t1 = Math.max(t1, hi); }
  }
  if (!(t0 <= t1) || t1 < 0 || t0 > 1) return null;
  return [Math.max(0, t0), Math.min(1, t1)];
}
// where the edge from (xs, ys) (point k's end) leaves the union of k's window capsules of radius rho: t in [0, 1], or -1 (it starts outside them)
function exitSpan(g, k, xs, ys, xe, ye, rho) {
  const e = g.sources[g.own[k]], M = e.src.moves, spans = [];
  const x0 = Math.min(xs, xe) - rho, x1 = Math.max(xs, xe) + rho, y0 = Math.min(ys, ye) - rho, y1 = Math.max(ys, ye) + rho;
  for (const q of windowPieces(e, g.ownPiece[k], WIN)) {
    const ax = M[4 * q], ay = M[4 * q + 1], bx = M[4 * q + 2], by = M[4 * q + 3];
    if (Math.max(ax, bx) < x0 || Math.min(ax, bx) > x1 || Math.max(ay, by) < y0 || Math.min(ay, by) > y1) continue; // (too far to reach the edge)
    const sp = capsuleSpan(xs, ys, xe - xs, ye - ys, ax, ay, bx, by, rho);
    if (sp) spans.push(sp);
  }
  spans.sort((p, q) => p[0] - q[0]);
  let cur = -1;
  for (const [a, b] of spans) { if (cur < 0) { if (a > 1e-12) break; cur = b; } else if (a <= cur + 1e-12) cur = Math.max(cur, b); else break; }
  return cur;
}
// where the edge from point k (at its start) leaves the region its cut takes below the height z: [t, the cut's height there (z; at a wall: the bit's height
// at its reach, it stops below z)], or null. A crease whose slope s a straight edge follows within RIM.tolMm (it leaves a crease by up to s / 4 of the cell) is
// drawn straight: null (decided by the bit, its depth and the level alone, so every cell along that rim agrees)
function exitBelow(g, k, xs, ys, xe, ye, z) {
  const e = g.sources[g.own[k]], { rho, wall, slope } = radiusAt(e, z);
  if (!wall && (slope * Math.max(g.dx, g.dy)) / 4 <= RIM.tolMm) return null;
  const t = exitSpan(g, k, xs, ys, xe, ye, rho);
  return t < 0 ? null : [t, wall ? Math.max(-g.T, -e.depth + e.surf.heightAt(rho)) : z];
}
// do points ka, kb lie on ONE surface (the same source, pieces within the window along one path)?
function oneSurface(g, ka, kb) {
  const sa = g.own[ka];
  if (ka === kb) return true;
  if (sa !== g.own[kb]) return false;
  if (sa < 0 || !g.sources[sa].surf) return true;
  const pa = g.ownPiece[ka], pb = g.ownPiece[kb];
  const src = g.sources[sa].src;
  if (Math.abs(pa - pb) <= RIM.window && (!src.pathOf || src.pathOf[pa] === src.pathOf[pb])) return true; // (both carved: they own points)
  return windowPieces(g.sources[sa], pa, WIN).includes(pb);
}
/**
 * TASK 1095: the rim rule over a carved grid: createRimRule(g) -> { edge(ka, kb), cell(i, j, isoOn), same(ka, kb) }.
 *   edge(ka, kb) (ka < kb, neighbours): null, or the crossing { t (from ka), x, y, za (ka's side's height), zb (kb's side's), wall (za != zb) }: on an edge with a
 *     sloped point (flat 0) whose two points are on different surfaces, where a sloped bit's surface ends: on a flat one (the board's top, a fill's or a flat
 *     bit's floor; the flat bit's own wall where its floor ends) or at its reach (its shank wall). Exact: where the edge leaves the travel's capsules (the radius
 *     at that height, or the reach). Cached: each edge is solved once, the same for both cells that share it.
 *   same(ka, kb): the two points lie on one surface (one source, neighbouring pieces of one path).
 *   cell(i, j, isoOn) -> null (no crossing on the quad (i, j)'s edges: the mesh draws it as before) or { polys, walls }: polys = the quad's pieces, each a convex
 *     ring (counter-clockwise, z up) of points { x, y, z, key, k } (key: one vertex per key (a grid point: its index; a crossing's side: 'x' + edge + side,
 *     one for a crease); k: the grid point whose cut the point lies on, for its normal); walls = [p1, q1, q2, p2] quads (p: the first piece's side, q: the
 *     second's) facing `f` ([fx, fy]: toward the lower side). `isoOn(ka, kb, e)` (e: the quad's edge 0 (j), 1 (i + 1), 2 (j + 1), 3 (i), counter-clockwise from
 *     (i, j)): an edge of two flat points with a crisp neighbour (quadClass 2): its iso point
 *     ({ iso: [ka, kb] }, placed by the mesh as the crisp quad places it) is a point of the ring. A quad crossed by other than one line (two in a saddle) is a
 *     fan round its centre (a junction of three surfaces).
 */
export function createRimRule(g) {
  const { nx, dx, dy, x0, y0, flat, hc, own } = g, slot = new Int32Array(2 * nx * g.ny), found = []; // per edge: 0 unsolved, 1 none, n + 2: found[n]
  const X = (k) => x0 + (k % nx) * dx, Y = (k) => y0 + ((k - (k % nx)) / nx) * dy;
  const reachOf = (k) => g.sources[own[k]].surf.reach;
  // the crossing where the cut of point k (its end at (xs, ys)) STOPS at its reach on the way to the other point ko: [t from k, k's side's height, the other's],
  // or null when the two surfaces meet before it (a cusp)
  function stopAt(k, ko, xs, ys, xe, ye, top) {
    const t = exitSpan(g, k, xs, ys, xe, ye, reachOf(k));
    if (t < 0 || t >= 1) return null;
    const e = g.sources[own[k]], hk = Math.max(-g.T, -e.depth + e.surf.heightAt(e.surf.reach)), ho = Math.min(top, surfaceOf(g, ko, xs + (xe - xs) * t, ys + (ye - ys) * t));
    return hk <= ho + LEVEL_EPS ? [t, hk, ho] : null;
  }
  function solve(ka, kb) {
    if (flat[ka] && flat[kb]) return null;
    if (oneSurface(g, ka, kb)) return null;
    const xa = X(ka), ya = Y(ka), xb = X(kb), yb = Y(kb), top = Math.max(g.seed.hc[ka], g.seed.hc[kb]);
    const la = levelOf(g, ka), lb = levelOf(g, kb);
    let t, hA, hB;
    if (la === null && lb === null) { // two sloped cuts: side by side (each reaches the other's point: a cusp, drawn straight as the passes' scallops), or the
      // wall where one stops at its reach (a ball at or past its radius: its shank)
      const rA = reaches(g, ka, xb, yb), rB = reaches(g, kb, xa, ya);
      if (rA && rB) return null;
      let r = !rA ? stopAt(ka, kb, xa, ya, xb, yb, top) : null;
      if (r) [t, hA, hB] = r;
      else if (!rB && (r = stopAt(kb, ka, xb, yb, xa, ya, top))) { t = 1 - r[0]; hB = r[1]; hA = r[2]; }
      else return null;
    } else if (la === null || lb === null) { // a sloped cut against a FLAT surface (the board's top, a floor): where it leaves the region below that level
      const fromA = lb !== null, k = fromA ? ka : kb, ko = fromA ? kb : ka, level = fromA ? lb : la;
      const xs = fromA ? xa : xb, ys = fromA ? ya : yb, xe = fromA ? xb : xa, ye = fromA ? yb : ya;
      const flatBit = own[ko] >= 0 && g.sources[own[ko]].surf; // a flat bit's floor ends at its reach (its wall: below)
      const r = hc[k] < level ? exitBelow(g, k, xs, ys, xe, ye, level) : null; // (a floor is most often many passes and a fill: one level, whichever made it there)
      let tk, hk, ho;
      if (r) { tk = r[0]; hk = r[1]; ho = level; }
      else if (flatBit) { // the flat bit's own wall: where its floor ends, toward the sloped cut (above it there)
        const w = stopAt(ko, k, xe, ye, xs, ys, top);
        if (!w) return null;
        tk = 1 - w[0]; ho = w[1]; hk = w[2];
      } else return null;
      t = fromA ? tk : 1 - tk;
      if (fromA) { hA = hk; hB = ho; } else { hA = ho; hB = hk; }
    } else return null;
    return finish(t, hA, hB, xa, ya, xb, yb, top);
  }
  function finish(t, hA, hB, xa, ya, xb, yb, top) {
    hA = Math.min(top, hA); hB = Math.min(top, hB);
    t = Math.min(1 - RIM.margin, Math.max(RIM.margin, t));
    const wall = Math.abs(hA - hB) > LEVEL_EPS;
    return { t, x: xa + (xb - xa) * t, y: ya + (yb - ya) * t, za: hA, zb: wall ? hB : hA, wall };
  }
  function edge(ka, kb) {
    const id = kb - ka === 1 ? 2 * ka : 2 * ka + 1, c = slot[id];
    if (c) return c === 1 ? null : found[c - 2];
    const r = solve(ka, kb);
    if (r) { slot[id] = found.length + 2; found.push(r); } else slot[id] = 1;
    return r;
  }
  function cell(i, j, isoOn) {
    const a = j * nx + i, ks = [a, a + 1, a + nx + 1, a + nx];
    const cr = [null, null, null, null];
    let n = 0;
    for (let e = 0; e < 4; e++) { const p = ks[e], q = ks[(e + 1) % 4]; if ((cr[e] = edge(Math.min(p, q), Math.max(p, q)))) n++; }
    if (!n) return null;
    // the ring round the quad: corners, and on each edge its crossing (its two sides in ring order) or its iso point; T = the transitions [start, end] in it
    const ring = [], T = [];
    for (let e = 0; e < 4; e++) {
      const p = ks[e], q = ks[(e + 1) % 4];
      ring.push({ x: X(p), y: Y(p), z: hc[p], key: p, k: p });
      const r = cr[e];
      if (r) {
        const lo = Math.min(p, q), id = q - p === 1 || p - q === 1 ? 2 * lo : 2 * lo + 1, pFirst = p === lo;
        const side = (s) => ({ x: r.x, y: r.y, z: s ? r.zb : r.za, key: r.wall ? `x${id}.${s}` : `x${id}`, k: s ? Math.max(p, q) : lo });
        const sp = side(pFirst ? 0 : 1), sq = side(pFirst ? 1 : 0);
        T.push([ring.length, ring.length + 1]); ring.push(sp, sq);
      } else if (isoOn(p, q, e)) { T.push([ring.length, ring.length]); ring.push({ iso: [p, q], k: p }); }
    }
    const L = ring.length, arc = (from, to) => { const out = []; for (let s = from; ; s = (s + 1) % L) { out.push(ring[s]); if (s === to) break; } return out; };
    const wallOf = (A, B) => { // the chord from transition A to B: the first piece's sides (A's end, B's start), the second's (B's end, A's start)
      const p1 = ring[A[1]], q1 = ring[B[0]], q2 = ring[B[1]], p2 = ring[A[0]];
      if (p1.key === p2.key && q1.key === q2.key) return null;
      const lowFirst = p1.z + q1.z < p2.z + q2.z;
      let fx = -(q1.y - p1.y), fy = q1.x - p1.x; // the left of p1 -> q1: toward the second piece (the first runs q1 -> p1, counter-clockwise)
      if (lowFirst) { fx = -fx; fy = -fy; }
      return { quad: [p1, q1, q2, p2], f: [fx, fy] };
    };
    if (T.length === 2) {
      const polys = [arc(T[0][1], T[1][0]), arc(T[1][1], T[0][0])], w = wallOf(T[0], T[1]);
      return { polys, walls: w ? [w] : [] };
    }
    if (T.length === 4) { // a saddle: the two opposite parts that are deeper at the centre join through it; each other part is cut off by its own chord
      const cx = X(a) + dx / 2, cy = Y(a) + dy / 2;
      const zc = (s) => surfaceOf(g, ring[(T[s][1] + 1) % L].k, cx, cy); // the part after transition s: its first corner's cut at the centre
      const o = Math.min(zc(0), zc(2)) <= Math.min(zc(1), zc(3)) ? 1 : 0; // parts o and o + 2 are cut off
      const A = T[o], B = T[(o + 1) % 4], C = T[(o + 2) % 4], D = T[(o + 3) % 4];
      const polys = [arc(A[1], B[0]), arc(C[1], D[0]), [...arc(B[1], C[0]), ...arc(D[1], A[0])]], walls = [];
      for (const [P, Q] of [[A, B], [C, D]]) { const w = wallOf(P, Q); if (w) walls.push(w); }
      return { polys, walls };
    }
    // a junction (three surfaces meet in the quad): a fan round the crossings' mean point, at the exact carve there (the lowest of the corners' cuts)
    let jx = 0, jy = 0, nj = 0;
    for (const p of ring) if (typeof p.key === 'string') { jx += p.x; jy += p.y; nj++; }
    if (!nj) { jx = X(a) + dx / 2; jy = Y(a) + dy / 2; nj = 1; }
    jx /= nj; jy /= nj;
    let jz = Math.max(g.seed.hc[ks[0]], g.seed.hc[ks[1]], g.seed.hc[ks[2]], g.seed.hc[ks[3]]);
    for (const k of ks) jz = Math.min(jz, surfaceOf(g, k, jx, jy));
    const c = { x: jx, y: jy, z: Math.max(-g.T, jz), key: null, k: a };
    const polys = [], walls = [];
    for (let s = 0; s < L; s++) {
      const p = ring[s], q = ring[(s + 1) % L];
      if (p.key !== undefined && p.key === q.key) continue; // (a crease's one point)
      if (p.x !== q.x || p.y !== q.y) { polys.push([c, p, q]); continue; }
      // a wall's two sides: the vertical triangle up to the centre, facing the lower side (p's: before the ray from the centre, counter-clockwise)
      const ux = p.x - c.x, uy = p.y - c.y;
      walls.push({ quad: [c, p, q, c], f: p.z < q.z ? [uy, -ux] : [-uy, ux] });
    }
    return { polys, walls, fan: true };
  }
  return { edge, cell, same: (ka, kb) => oneSurface(g, ka, kb) };
}
