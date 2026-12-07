// packages/core/heightmap-carve.js — TASK 1084: the board as a HEIGHT-MAP GRID carved by each bit's EXACT profile, for Shaper's 3D Review and its simulation.
// PURE: no DOM, no three (TASK 1146: the Review draws a CELLS grid's surface through its samples, apps/shaper/src/review-heightfield.js; the Fusion part meshes a point grid).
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
// TASK 1146: `cells: true` = the still Review's and the animation's grid are CELLS (gridPoints): each point stands for a square cell of the rectangle; its corners
// and centre are carved exactly (carveCells) and the 3D draws the surface through them (cellSteps, apps/shaper/src/review-heightfield.js).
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
  const m = resolution.cells ? 0 : n; // (TASK 1146 round 4: a CELLS grid has no smooth field, coverage, flags or owners: the point grid's, the Fusion part's)
  const g = { nx, ny, dx, dy, x0: minX + ox, y0: minY + oy, T, cells: Boolean(resolution.cells), inBoard, h: new Float64Array(m), hc: new Float64Array(n), cov: new Float64Array(m), flat: new Uint8Array(m).fill(1),
    own: new Int32Array(m).fill(-1), ownPiece: new Int32Array(m), sources: [], sourceOf: new Map(), dirty: null, idx: (i, j) => j * nx + i };
  if (inBoard) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (!inBoard(g.x0 + i * g.dx, g.y0 + j * g.dy)) { const k = j * nx + i; g.hc[k] = -T; if (m) { g.h[k] = -T; g.cov[k] = 1; } }
  g.seed = { h: g.h.slice(), hc: g.hc.slice(), cov: g.cov.slice() };
  if (g.cells) { // TASK 1146 (advisor round 3): the cells' SAMPLES (carveCells): a lattice at half the cell, and how far each side sample's flat cut reaches along the sides
    const LX = 2 * nx + 1, LY = 2 * ny + 1;
    g.hl = new Float64Array(LX * LY); g.lflat = new Uint8Array(LX * LY).fill(1); // (lflat: the sample is a FLOOR: a bit's flat part (an end mill's, a bowl's bottom), the board's top, a fill)
    g.qb = 2 * Math.max(dx, dy); g.qx0 = minX; g.qy0 = minY; g.qnx = Math.floor(W / g.qb) + 1; g.qny = Math.floor(H / g.qb) + 1; g.qcell = new Array(g.qnx * g.qny); g.qfills = []; g.qR = 0; g.qH = 0; // (the pieces by place: indexPiece)
    g.bnx = Math.ceil(LX / CARVE_BLOCK); const nb = g.bnx * Math.ceil(LY / CARVE_BLOCK);
    g.bmax = new Float64Array(nb); g.bdirty = new Uint8Array(nb).fill(1); g.bfresh = new Int32Array(nb).fill(-1e9); g.bskip = new Uint8Array(nb); g.bcall = 0; // (carveCells' blocks)
    if (inBoard) for (let b = 0; b < LY; b++) for (let a = 0; a < LX; a++) if (!inBoard(g.x0 - dx / 2 + (a * dx) / 2, g.y0 - dy / 2 + (b * dy) / 2)) g.hl[b * LX + a] = -T;
    g.seed.hl = g.hl.slice();
  }
  return g;
}
/** TASK 1092: a point's SETTLED height (the finished part's surface): its crisp floor where a flat part of a bit (or the top, a fill) made it, else the smooth field.
 *  Declared once: the Fusion part's GRID form (apps/shaper/src/fusion-part.js machinedPartFields: the add-in draws the grid by its own rule) reads it. TASK 1095:
 *  the Fusion part's mesh (#core adaptive-mesh partMesh) draws meshZ (the exact carve) and the rim rule instead (TASK 1146: the web 3D draws its CELLS grid's
 *  surface through its cells' samples, apps/shaper/src/review-heightfield.js). */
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
/** TASK 1146 (advisor round 3): a CELLS grid's carve as it crosses to the page (the 3D Review's background carve, apps/shaper/src/op-derive.js): its size, place,
 *  samples and its cells' steps (cellSteps: made where the carve's sources are; typed arrays: transferred, not copied, from the worker). */
export const gridParts = (g) => { const steps = cellSteps(g, new Float32Array(4 * g.nx * g.ny)); return { nx: g.nx, ny: g.ny, dx: g.dx, dy: g.dy, x0: g.x0, y0: g.y0, T: g.T, hl: Float32Array.from(g.hl), hc: g.hc, hq: Float32Array.from(g.hq), steps }; }; // (the samples in single precision: what the 3D draws (cellSteps adds the subdivided cells' samples: first); the carve's bookkeeping stays behind)
/** ...and back: the grid the page draws and reads (its `steps`, cellSurfaceAt, its cells' `hc`); it is not carved further. */
export const carvedGrid = (p) => ({ ...p, cells: true, dirty: null, idx: (i, j) => j * p.nx + i });
/** Back to the uncut board (its seed); all of it dirty. */
export function resetCarveGrid(g) {
  g.h.set(g.seed.h); g.hc.set(g.seed.hc); g.cov.set(g.seed.cov); g.flat.fill(1); g.own.fill(-1); g.sources.length = 0; g.sourceOf.clear();
  if (g.cells) { g.hl.set(g.seed.hl); g.lflat.fill(1); g.bdirty.fill(1); g.qcell = new Array(g.qnx * g.qny); g.qfills = []; g.qR = 0; g.qH = 0; }
  g.dirty = { i0: 0, i1: g.nx - 1, j0: 0, j1: g.ny - 1 };
}
/** The dirty rectangle (points, inclusive) the meshes have taken: cleared. */
export function clearDirty(g) { g.dirty = null; }
// the cells round lattice sample (a, b) (TASK 1146: a sample on a cell's side or corner is read by the cells round it)
function growLattice(g, a, b) { grow(g, Math.max(0, (a - 1) >> 1), Math.max(0, (b - 1) >> 1)); grow(g, Math.min(g.nx - 1, a >> 1), Math.min(g.ny - 1, b >> 1)); }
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
  if (g.cells) { indexPiece(g, sid, piece, ax, ay, bx, by, surf.reach); return carveCells(g, ax, ay, bx, by, depth, surf); }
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
/** The blocks of samples carveCells bounds (lattice points a side): a block is skipped when the cut cannot lower any sample in it. */
const CARVE_BLOCK = 8, CARVE_BLOCK_REFRESH = 32;
// the highest sample of block (ba, bb) (its corners' and centres' points of the lattice)
function blockMax(g, ba, bb) {
  const LX = 2 * g.nx + 1, LY = 2 * g.ny + 1, BS = CARVE_BLOCK, hl = g.hl;
  let m = -Infinity;
  for (let b = bb * BS; b < Math.min(LY, (bb + 1) * BS); b++) for (let a = ba * BS + ((ba * BS + b) & 1); a < Math.min(LX, (ba + 1) * BS); a += 2) if (hl[b * LX + a] > m) m = hl[b * LX + a];
  return m;
}
// TASK 1146 (advisor round 3): the carve of a CELLS grid (g.cells: each point stands for its cell, drawn by the 3D Review: apps/shaper/src/review-heightfield.js).
// The cells' SAMPLES are their CORNERS and their CENTRES: the points (a, b), a + b even, of a lattice at half the cell (g.hl: (2 nx + 1) x (2 ny + 1) points at
// x0 - dx / 2 + a dx / 2, y0 - dy / 2 + b dy / 2: a, b even a corner, SHARED by the four cells round it; both odd a centre; the others are not carved), each the
// EXACT carve there: the lowest any bit's surface is at that point (its profile at the point's exact distance to the travel), a plain minimum (order-independent).
// `hc` = each cell's centre sample (the cell's own height: the passes' surface and the tests read it); `lflat` = the sample is a FLOOR (a bit's flat part at least a cell
// wide: an end mill's, a bowl's bottom, not a V's tip; the board's top; a fill). Every piece carved is also filed by place (indexPiece: cellSteps asks where the wood is low between samples).
function carveCells(g, ax, ay, bx, by, depth, surf) {
  const R = surf.reach, R2 = R * R, F2 = surf.flatTo >= Math.max(g.dx, g.dy) ? surf.flatTo * surf.flatTo : -1, hx = g.dx / 2, hy = g.dy / 2, zFloor = Math.max(-g.T, -depth), flat = surf.flatTo >= R, T = g.T;
  const LX = 2 * g.nx + 1, LY = 2 * g.ny + 1, lx0 = g.x0 - hx, ly0 = g.y0 - hy, hl = g.hl, lflat = g.lflat;
  const vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy;
  const b0 = Math.max(0, Math.floor((Math.min(ay, by) - R - ly0) / hy)), b1 = Math.min(LY - 1, Math.ceil((Math.max(ay, by) + R - ly0) / hy));
  // THE BLOCKS' BOUND: a block of samples is skipped when no sample in it is above the lowest this cut can reach over the block (its tip's depth for a flat cut;
  // else its surface at the block's nearest distance to the piece): g.bmax[block] is never below its highest sample (lowered only when measured again)
  const BS = CARVE_BLOCK, nbx = g.bnx, bmax = g.bmax, bdirty = g.bdirty, bskip = g.bskip, bd = Math.hypot(((BS - 1) / 2) * hx, ((BS - 1) / 2) * hy), call = ++g.bcall;
  const xL = Math.max(0, Math.floor((Math.min(ax, bx) - R - lx0) / hx)), xH = Math.min(LX - 1, Math.ceil((Math.max(ax, bx) + R - lx0) / hx));
  for (let bb = (b0 / BS) | 0; bb <= ((b1 / BS) | 0); bb++) for (let ba = (xL / BS) | 0; ba <= ((xH / BS) | 0); ba++) {
    const k = bb * nbx + ba, cx = lx0 + (ba * BS + (BS - 1) / 2) * hx, cy = ly0 + (bb * BS + (BS - 1) / 2) * hy; // (no sample of the block nearer the piece than its centre's distance less its half-diagonal)
    let t = L2 > 1e-18 ? ((cx - ax) * vx + (cy - ay) * vy) / L2 : 0; if (t < 0) t = 0; else if (t > 1) t = 1;
    const dlb = Math.max(0, Math.hypot(cx - ax - t * vx, cy - ay - t * vy) - bd);
    let skip = dlb > R;
    if (!skip) {
      const zlb = flat ? zFloor - EPS : Math.max(-T, -depth + surf.heightAt(dlb)); // (a flat cut: a sample as deep as its tip may still become a floor)
      if (bdirty[k] && call - g.bfresh[k] >= CARVE_BLOCK_REFRESH) { bmax[k] = blockMax(g, ba, bb); bdirty[k] = 0; g.bfresh[k] = call; } // (measured again at most every so many pieces)
      skip = flat ? bmax[k] < zlb : bmax[k] <= zlb;
    }
    bskip[k] = skip ? 1 : 0;
  }
  let changed = false;
  for (let b = b0; b <= b1; b++) {
    const py = ly0 + b * hy, bb = (b / BS) | 0;
    let ta = 0, tb = 1;
    if (Math.abs(vy) > 1e-12) { const t1 = (py - R - ay) / vy, t2 = (py + R - ay) / vy; ta = Math.max(0, Math.min(t1, t2)); tb = Math.min(1, Math.max(t1, t2)); if (ta > tb) continue; }
    else if (Math.abs(py - ay) > R) continue;
    const xa = ax + ta * vx, xb = ax + tb * vx;
    let a0 = Math.max(0, Math.floor((Math.min(xa, xb) - R - lx0) / hx)); const a1 = Math.min(LX - 1, Math.ceil((Math.max(xa, xb) + R - lx0) / hx));
    if ((a0 & 1) !== (b & 1)) a0++; // (an even row: the cells' corners (a even); an odd row: their centres (a odd))
    for (let a = a0; a <= a1; a += 2) {
      if ((a % BS < 2 || a === a0) && bskip[bb * nbx + ((a / BS) | 0)]) { a = (((a / BS) | 0) + 1) * BS + (b & 1) - 2; continue; } // (a block it cannot lower: on to the next block's first sample)
      const q = b * LX + a, cur = hl[q];
      if (cur < zFloor - EPS || (cur <= zFloor + EPS && (!flat || lflat[q]))) continue; // (as deep already: nothing this cut changes)
      const px = lx0 + a * hx;
      let t = L2 > 1e-18 ? ((px - ax) * vx + (py - ay) * vy) / L2 : 0; if (t < 0) t = 0; else if (t > 1) t = 1;
      const ex = px - ax - t * vx, ey = py - ay - t * vy, d2 = ex * ex + ey * ey;
      if (d2 > R2) continue;
      const z = flat ? zFloor : Math.max(-T, -depth + surf.heightAt(Math.sqrt(d2)));
      if (z < cur - EPS) {
        hl[q] = z; lflat[q] = flat || d2 <= F2 ? 1 : 0; bdirty[bb * nbx + ((a / BS) | 0)] = 1;
        if (b & 1) g.hc[((b - 1) >> 1) * g.nx + ((a - 1) >> 1)] = z;
      } else if (flat && z <= cur + EPS) lflat[q] = 1; // (a flat cut as deep: a floor there)
      else continue;
      changed = true; growLattice(g, a, b);
    }
  }
  return changed;
}
// ── TASK 1146 (advisor round 4): THE PIECES BY PLACE, for cellSteps' questions between the samples. Each piece carved on a cells grid (its source and index:
// carveSource) is filed ONCE, in the bucket (`g.qb` mm square) of its middle; the grid keeps the widest reach and the longest half-piece filed (a question
// looks that much round itself); a fill's source once. The wood a question sees is the board's top less every cut filed.
function indexPiece(g, sid, piece, ax, ay, bx, by, R) {
  const i = Math.min(g.qnx - 1, Math.max(0, Math.floor(((ax + bx) / 2 - g.qx0) / g.qb))), j = Math.min(g.qny - 1, Math.max(0, Math.floor(((ay + by) / 2 - g.qy0) / g.qb))), k = j * g.qnx + i;
  (g.qcell[k] || (g.qcell[k] = [])).push(sid * PIECE_CODE + piece);
  if (R > g.qR) g.qR = R;
  const h = Math.hypot(bx - ax, by - ay) / 2; if (h > g.qH) g.qH = h;
}
const PIECE_CODE = 4194304; // (a filed piece: its source x this + its index)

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
  if (g.cells && !g.qfills.includes(sid)) g.qfills.push(sid); // (TASK 1146: filed for cellSteps' questions)
  let minY = Infinity, maxY = -Infinity;
  for (let e = 1; e < edges.length; e += 2) { if (edges[e] < minY) minY = edges[e]; if (edges[e] > maxY) maxY = edges[e]; }
  // the rows of the grid's points (TASK 1146: of a CELLS grid, its lattice of samples, carveCells), each one's crossings with the rings (even-odd)
  const lat = g.cells, sx = lat ? g.dx / 2 : g.dx, sy = lat ? g.dy / 2 : g.dy, X0 = lat ? g.x0 - sx : g.x0, Y0 = lat ? g.y0 - sy : g.y0;
  const NXp = lat ? 2 * g.nx + 1 : g.nx, NYp = lat ? 2 * g.ny + 1 : g.ny, z = Math.max(-g.T, -depth);
  const j0 = Math.max(0, Math.ceil((minY - Y0) / sy)), j1 = Math.min(NYp - 1, Math.floor((maxY - Y0) / sy));
  let changed = false;
  const xs = [];
  for (let j = j0; j <= j1; j++) {
    const py = Y0 + j * sy;
    xs.length = 0;
    for (let e = 0; e < edges.length; e += 4) {
      const x1 = edges[e], y1 = edges[e + 1], x2 = edges[e + 2], y2 = edges[e + 3];
      if ((y1 > py) !== (y2 > py)) xs.push(x1 + ((py - y1) * (x2 - x1)) / (y2 - y1));
    }
    xs.sort((a, b) => a - b);
    for (let q = 0; q + 1 < xs.length; q += 2) {
      let i0 = Math.max(0, Math.ceil((xs[q] - X0) / sx)); const i1 = Math.min(NXp - 1, Math.floor((xs[q + 1] - X0) / sx));
      if (lat && (i0 & 1) !== (j & 1)) i0++; // (the lattice's samples: a + b even, its corners and centres)
      for (let i = i0; i <= i1; i += lat ? 2 : 1) {
        if (!lat) { if (lower(g, j * g.nx + i, -depth, 1, -depth, true, sid, 0)) { changed = true; grow(g, i, j); } continue; }
        // a sample: the floor
        const k = j * NXp + i, lowerHere = z < g.hl[k] - EPS;
        if (!lowerHere && z > g.hl[k] + EPS) continue;
        let moved = lowerHere;
        if (!g.lflat[k]) { g.lflat[k] = 1; moved = true; }
        if (lowerHere) { g.hl[k] = z; g.bdirty[((j / CARVE_BLOCK) | 0) * g.bnx + ((i / CARVE_BLOCK) | 0)] = 1; if (j & 1) g.hc[((j - 1) >> 1) * g.nx + ((i - 1) >> 1)] = z; }
        if (moved) { changed = true; growLattice(g, i, j); }
      }
    }
  }
  return changed;
}

// ── TASK 1146 (advisor round 4): WHERE THE WOOD IS LOW between the samples, asked of the pieces filed (indexPiece). A source's cut leaves the wood below a height Z
// within the radius where its profile rises to Z (rhoBelow: its whole reach where its side is a wall from below Z; none where its tip is not below Z).
function rhoBelow(e, Z, T) {
  if (!e.surf) return Math.max(-T, -e.depth) < Z ? Infinity : -1; // (a fill: its rings)
  if (!(Math.max(-T, -e.depth) < Z)) return -1;
  const want = Z + e.depth, R = e.surf.reach;
  if (e.surf.heightAt(R) < want) return R;
  let lo = 0, hi = R;
  for (let it = 0; it < 40; it++) { const m = (lo + hi) / 2; if (e.surf.heightAt(m) < want) lo = m; else hi = m; }
  return lo;
}
// the pieces filed where the rectangle [x0, x1] x [y0, y1] lies (once each), with each source's radius below Z: calls fn(ax, ay, bx, by, rho, wall)
let QSTAMP = 0, QRHO = new Float64Array(64), QRHOAT = new Int32Array(64); // (each source's radius below Z, once per question)
// every piece filed whose reach may meet the rectangle (once each: a piece is filed in one bucket): fn(code)
function forEachFiled(g, x0, y0, x1, y1, fn) {
  const qb = g.qb, m = g.qR + g.qH;
  const i0 = Math.max(0, Math.floor((x0 - m - g.qx0) / qb)), i1 = Math.min(g.qnx - 1, Math.floor((x1 + m - g.qx0) / qb)), j0 = Math.max(0, Math.floor((y0 - m - g.qy0) / qb)), j1 = Math.min(g.qny - 1, Math.floor((y1 + m - g.qy0) / qb));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const l = g.qcell[j * g.qnx + i]; if (l) for (let n = 0; n < l.length; n++) fn(l[n]); }
}
function piecesNear(g, x0, y0, x1, y1, Z, fn) {
  const stamp = ++QSTAMP;
  if (QRHO.length < g.sources.length) { QRHO = new Float64Array(2 * g.sources.length); QRHOAT = new Int32Array(2 * g.sources.length); }
  forEachFiled(g, x0, y0, x1, y1, (code) => {
    const sid = Math.floor(code / PIECE_CODE), e = g.sources[sid];
    let r;
    if (QRHOAT[sid] === stamp) r = QRHO[sid]; else { r = rhoBelow(e, Z, g.T); QRHO[sid] = r; QRHOAT[sid] = stamp; }
    if (r < 0) return;
    const M = e.src.moves, q = 4 * (code - sid * PIECE_CODE);
    if (Math.max(M[q], M[q + 2]) + r < x0 || Math.min(M[q], M[q + 2]) - r > x1 || Math.max(M[q + 1], M[q + 3]) + r < y0 || Math.min(M[q + 1], M[q + 3]) - r > y1) return;
    fn(M[q], M[q + 1], M[q + 2], M[q + 3], r, r >= e.surf.reach - 1e-12);
  });
  for (const sid of g.qfills) { const e = g.sources[sid]; if (rhoBelow(e, Z, g.T) >= 0) fn(NaN, sid, 0, 0, Infinity, true); } // (a fill: the caller tests its rings)
}
// the part [t0, t1] of p + t v, t in [0, 1], within rho of the segment a-b (a capsule: one interval), or null; into `out`
function spanOf(px, py, vx, vy, ax, ay, bx, by, rho) {
  let t0 = Infinity, t1 = -Infinity;
  const A = vx * vx + vy * vy;
  if (A < 1e-30) return null;
  for (let c = 0; c < 2; c++) { // the two end disks
    const cx = c ? bx : ax, cy = c ? by : ay, ox = px - cx, oy = py - cy, B = 2 * (ox * vx + oy * vy), C = ox * ox + oy * oy - rho * rho, D = B * B - 4 * A * C;
    if (D < 0) continue;
    const s = Math.sqrt(D), u = (-B - s) / (2 * A), w = (-B + s) / (2 * A);
    if (u < t0) t0 = u; if (w > t1) t1 = w;
  }
  const wx = bx - ax, wy = by - ay, W = Math.hypot(wx, wy);
  if (W > 1e-12) { // the band beside the segment
    const ux = wx / W, uy = wy / W, c0 = (px - ax) * uy - (py - ay) * ux, c1 = vx * uy - vy * ux, f0 = (px - ax) * ux + (py - ay) * uy, f1 = vx * ux + vy * uy;
    let lo = -Infinity, hi = Infinity;
    for (let c = 0; c < 2; c++) { // (|across| <= rho, 0 <= along <= W)
      const a = c ? f0 : c0, b2 = c ? f1 : c1, mn = c ? 0 : -rho, mx = c ? W : rho;
      if (Math.abs(b2) < 1e-30) { if (a < mn || a > mx) { lo = Infinity; hi = -Infinity; } continue; }
      const u = (mn - a) / b2, w = (mx - a) / b2;
      lo = Math.max(lo, Math.min(u, w)); hi = Math.min(hi, Math.max(u, w));
    }
    if (lo <= hi) { if (lo < t0) t0 = lo; if (hi > t1) t1 = hi; }
  }
  if (!(t0 <= t1) || t1 < 0 || t0 > 1) return null;
  return [Math.max(0, t0), Math.min(1, t1)];
}
// a fill's rings by place (made once per fill: its box, its edges in rows of FILL_ROW mm), for the questions below
const FILL_ROW = 2;
function fillIndex(e) {
  if (e.fx) return e.fx;
  const rows = new Map();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of e.src) for (let a = 0, n = r.length; a < n; a++) {
    const P = r[a], Q = r[(a + 1) % n];
    x0 = Math.min(x0, P.x); x1 = Math.max(x1, P.x); y0 = Math.min(y0, P.y); y1 = Math.max(y1, P.y);
    for (let k = Math.floor(Math.min(P.y, Q.y) / FILL_ROW); k <= Math.floor(Math.max(P.y, Q.y) / FILL_ROW); k++) { let l = rows.get(k); if (!l) rows.set(k, l = []); l.push(P.x, P.y, Q.x, Q.y); }
  }
  return (e.fx = { x0, y0, x1, y1, rows });
}
// the fill's edges in the rows y0..y1 (each edge maybe more than once: callers count crossings by y-row only once: fillInside reads one row)
function fillEdges(fx, y0, y1, fn) { for (let k = Math.floor(y0 / FILL_ROW); k <= Math.floor(y1 / FILL_ROW); k++) { const l = fx.rows.get(k); if (l) for (let i = 0; i < l.length; i += 4) fn(l[i], l[i + 1], l[i + 2], l[i + 3]); } }
function fillInside(fx, x, y) {
  if (x < fx.x0 || x > fx.x1 || y < fx.y0 || y > fx.y1) return false;
  let c = false;
  const l = fx.rows.get(Math.floor(y / FILL_ROW));
  if (l) for (let i = 0; i < l.length; i += 4) { const px = l[i], py = l[i + 1], qx = l[i + 2], qy = l[i + 3]; if ((py > y) !== (qy > y) && x < ((qx - px) * (y - py)) / (qy - py) + px) c = !c; }
  return c;
}
/**
 * lowAlong(g, ax, ay, bx, by, Z): where the wood along the segment a-b lies below Z (every cut filed): its disjoint parts [t0, t1, wall] in order (t in [0, 1];
 * `wall`: the part's end is a cut's wall, not its sloped side rising past Z).
 */
export function lowAlong(g, ax, ay, bx, by, Z) {
  const vx = bx - ax, vy = by - ay, spans = [];
  piecesNear(g, Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by), Z, (px, py, qx, qy, rho, wall) => {
    if (Number.isNaN(px)) { // a fill: where the segment is inside its rings (along it, every crossing of a ring's edge)
      const fx = fillIndex(g.sources[py]);
      if (Math.max(ax, bx) < fx.x0 || Math.min(ax, bx) > fx.x1 || Math.max(ay, by) < fx.y0 || Math.min(ay, by) > fx.y1) return;
      const ts = [0, 1];
      fillEdges(fx, Math.min(ay, by), Math.max(ay, by), (Px, Py, Qx, Qy) => { const ex = Qx - Px, ey = Qy - Py, den = vx * ey - vy * ex; if (Math.abs(den) < 1e-15) return; const t = ((Px - ax) * ey - (Py - ay) * ex) / den, u = ((Px - ax) * vy - (Py - ay) * vx) / den; if (t > 0 && t < 1 && u >= 0 && u <= 1) ts.push(t); });
      ts.sort((p, q) => p - q);
      for (let n = 0; n + 1 < ts.length; n++) { const m = (ts[n] + ts[n + 1]) / 2; if (ts[n + 1] > ts[n] + 1e-12 && fillInside(fx, ax + m * vx, ay + m * vy)) spans.push([ts[n], ts[n + 1], true]); }
      return;
    }
    const s = spanOf(ax, ay, vx, vy, px, py, qx, qy, rho);
    if (s) spans.push([s[0], s[1], wall]);
  });
  spans.sort((p, q) => p[0] - q[0]);
  const out = [];
  for (const s of spans) { const l = out[out.length - 1]; if (l && s[0] <= l[1] + 1e-9) { if (s[1] > l[1]) { l[1] = s[1]; l[2] = s[2]; } } else out.push([s[0], s[1], s[2]]); }
  return out;
}
// the distance from the segment a-b to the convex polygon P ([x, y, x, y, ...], counter-clockwise): 0 when they meet
function segPolyDistance(ax, ay, bx, by, P) {
  const n = P.length / 2, inside = (x, y) => { for (let i = 0; i < n; i++) { const x1 = P[2 * i], y1 = P[2 * i + 1], x2 = P[(2 * i + 2) % P.length], y2 = P[(2 * i + 3) % P.length]; if ((x2 - x1) * (y - y1) - (y2 - y1) * (x - x1) < 0) return false; } return true; };
  if (inside(ax, ay) || inside(bx, by)) return 0;
  const segSeg = (x1, y1, x2, y2) => { const d1x = bx - ax, d1y = by - ay, d2x = x2 - x1, d2y = y2 - y1, den = d1x * d2y - d1y * d2x; if (Math.abs(den) < 1e-18) return false; const t = ((x1 - ax) * d2y - (y1 - ay) * d2x) / den, u = ((x1 - ax) * d1y - (y1 - ay) * d1x) / den; return t >= 0 && t <= 1 && u >= 0 && u <= 1; };
  const ptSeg = (px, py, x1, y1, x2, y2) => { const wx = x2 - x1, wy = y2 - y1, L2 = wx * wx + wy * wy; let t = L2 > 1e-18 ? ((px - x1) * wx + (py - y1) * wy) / L2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(px - x1 - t * wx, py - y1 - t * wy); };
  let d = Infinity;
  for (let i = 0; i < n; i++) {
    const x1 = P[2 * i], y1 = P[2 * i + 1], x2 = P[(2 * i + 2) % P.length], y2 = P[(2 * i + 3) % P.length];
    if (segSeg(x1, y1, x2, y2)) return 0;
    d = Math.min(d, ptSeg(ax, ay, x1, y1, x2, y2), ptSeg(bx, by, x1, y1, x2, y2), ptSeg(x1, y1, ax, ay, bx, by));
  }
  return d;
}
/**
 * minWithin(g, P, slack): the LOWEST the wood is inside the convex polygon P (counter-clockwise [x, y, ...]): every cut filed, each at its profile at its nearest
 * distance to P (exact) less `slack(reach)` mm nearer (a capsule's arc between two crossings may pass their chord by its sagitta: within that, it is the other
 * side's); a fill at its floor where it meets P; `start` where nothing cuts lower (the board's top, or a height already known: the cell's lowest sample).
 */
export function minWithin(g, P, slack, start = 0) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < P.length; i += 2) { x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); y0 = Math.min(y0, P[i + 1]); y1 = Math.max(y1, P[i + 1]); }
  let low = start; // (what is known already: only a cut lower than this is measured)
  const T = g.T, pcx = (x0 + x1) / 2, pcy = (y0 + y1) / 2, prad = Math.hypot(x1 - x0, y1 - y0) / 2;
  piecesNearAll(g, x0, y0, x1, y1, (px, py, qx, qy, e) => {
    if (Number.isNaN(px)) { // a fill: where it meets P (a corner of P inside its rings, or one of its edges crossing P)
      const z = Math.max(-T, -e.depth);
      if (z >= low) return;
      const fx = fillIndex(e);
      if (x1 < fx.x0 || x0 > fx.x1 || y1 < fx.y0 || y0 > fx.y1) return;
      let meets = false;
      for (let i = 0; i < P.length && !meets; i += 2) if (fillInside(fx, P[i], P[i + 1])) meets = true;
      if (!meets) fillEdges(fx, y0, y1, (Px, Py, Qx, Qy) => { if (!meets && Math.max(Px, Qx) >= x0 && Math.min(Px, Qx) <= x1 && segPolyDistance(Px, Py, Qx, Qy, P) === 0) meets = true; });
      if (meets) low = z;
      return;
    }
    const R = e.surf.reach, tip = Math.max(-T, -e.depth);
    if (tip >= low) return; // (its lowest is no lower than what is known)
    // (a bound first: no nearer P than its distance to P's centre less P's radius; its surface there no lower than what is known: nothing to measure)
    const wx = qx - px, wy = qy - py, W2 = wx * wx + wy * wy;
    let t = W2 > 1e-18 ? ((pcx - px) * wx + (pcy - py) * wy) / W2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const sl = slack(R), dl = Math.max(0, Math.hypot(pcx - px - t * wx, pcy - py - t * wy) - prad) + sl;
    if (dl > R || Math.max(-T, -e.depth + e.surf.heightAt(dl)) >= low) return;
    const d = segPolyDistance(px, py, qx, qy, P) + sl;
    if (d > R) return;
    const z = Math.max(-T, -e.depth + e.surf.heightAt(d));
    if (z < low) low = z;
  });
  return low;
}
// every piece filed where the rectangle lies (once each) and every fill: fn(ax, ay, bx, by, source) (a fill: ax NaN)
function piecesNearAll(g, x0, y0, x1, y1, fn) {
  forEachFiled(g, x0, y0, x1, y1, (code) => {
    const sid = Math.floor(code / PIECE_CODE), e = g.sources[sid], M = e.src.moves, q = 4 * (code - sid * PIECE_CODE), R = e.surf.reach;
    if (Math.max(M[q], M[q + 2]) + R < x0 || Math.min(M[q], M[q + 2]) - R > x1 || Math.max(M[q + 1], M[q + 3]) + R < y0 || Math.min(M[q + 1], M[q + 3]) - R > y1) return;
    fn(M[q], M[q + 1], M[q + 2], M[q + 3], e);
  });
  for (const sid of g.qfills) fn(NaN, 0, 0, 0, g.sources[sid]);
}
// ── TASK 1146 (advisor rounds 3, 4): THE SURFACE THE 3D DRAWS over a CELLS grid, CONTINUOUS BY CONSTRUCTION. Inside a cell it is interpolated through the cell's
// exact samples (carveCells: its four corners and its centre): FOUR TRIANGLES, each from the centre to one side's two corners. A corner is shared by the four
// cells round it, so along every cell's side the surface is the same line from both sides. It equals the wood at every sample and only interpolates between
// them (a ball's scallop: facets; a V's or a steep flank: steep triangles). THE SAFE DEFAULT: every cell is these triangles unless a split is PROVEN.
// A STEP (a cut's wall, or its sloped side rising to a floor beside it: a crease) is drawn on its line: a cell whose HIGH samples (within the wall tolerance,
// `wallTolCells` of a cell, of its highest; all on a FLOOR or the top: lflat) and LOW samples part round its corners exactly twice; each change's CROSSING is
// where the wood along that side, from the low corner, stops being low (lowAlong over every cut filed, the union of their reaches: exact; a wall's at its middle
// height, a crease's where it reaches the high side), nothing low beyond it to the high corner; the split line runs through the two crossings (the neighbour cell
// shares each: the wall runs on unbroken). PROVEN, or not drawn: the high side flat at its lowest high sample, but never above the lowest the wood is anywhere on
// it (minWithin: exact; a capsule's arc between the crossings may pass the line by its sagitta, at most `slackCells` of a cell), and still clearly above the low
// side; at a wall the low side's triangles (its high samples taken at their lowest low neighbours) no higher than the wood on it by more than `aboveMm`; at a
// crease no wall inside the low side (its samples less than `wallCells` cells apart in height). A vertical wall on the line. A low centre the line leaves on the
// high side moves the line through it. In a STEEP cell (its samples more than `wallCells` cells apart in height) only a wall between two FLOORS (a pocket's side:
// its neighbours along the wall split alike). TASK 1146 round 6: any other steep cell is SUBDIVIDED: four quarter cells through exact samples (its sides'
// middles, shared with the neighbour, and its quarter cells' centres): a wall leans by at most a quarter cell and never stands above the highest wood within
// half a cell, by construction; no cell of a wall is drawn level or split differently from its neighbours (round 5's specks). LEVEL, at the lowest the wood is
// in the cell (minWithin: the round-1 rule): FLOORS on more levels in a cell that is not steep. Anything else: the triangles (they only interpolate between exact
// samples).
export const CELL_SURFACE = Object.freeze({ wallTolCells: 0.25, aboveMm: 0.05, slackCells: 0.25, wallCells: 2 });
/** The wall tolerance of a grid (mm): CELL_SURFACE.wallTolCells of its cell. */
export const wallTolOf = (g) => CELL_SURFACE.wallTolCells * Math.max(g.dx, g.dy);
/** cellSteps' angle where a cell has no step (its surface: the four triangles through its samples). */
export const NO_STEP = 99;
const LEVEL_CELL = 1e9; // (a step whose line lies far outside its cell: all of it on the low side, every sample taken at the lowest: level)
const CREASE = 1; // (a step's low height above the top: a CREASE's cell, its low side's samples as they are)
const RING = [[0, 0], [2, 0], [2, 2], [0, 2]]; // a cell's corners (lattice offsets from its corner (2i, 2j)), counter-clockwise; [4]: its centre (1, 1)
/** cellSteps' angle for a SUBDIVIDED cell (a steep cell no step holds: four quarter cells, each four triangles through exact samples: g.hq). */
export const SUB_CELL = 98;
// a cell's sides' middles (lattice offsets from its corner (2i, 2j)), in ring order of the sides: -y (corners 00-10), +x (10-11), +y (11-01), -x (01-00)
const MIDS = [[1, 0], [2, 1], [1, 2], [0, 1]];
/**
 * cellSteps(g, S, r): the SURFACE of the cells of rectangle r ({ i0, i1, j0, j1 }, inclusive, clamped; the whole grid when left out) of a CELLS grid into S
 * (Float32Array, 4 per cell, row-major: the 3D's cell texture), one of:
 *  - a STEP: [the line's normal angle, its offset e (the line (p - c) . n = e, c the cell's centre; (p - c) . n >= e: the HIGH side), the high side's flat height,
 *    the low side's lowest sample: the low side is the triangles with every sample at or above the high height less the tolerance taken at its lowest low
 *    neighbour round the cell (lowSide); a CREASE (CREASE there): the low samples as they are]; LEVEL (offset LEVEL_CELL: all of it at the lowest);
 *  - SUBDIVIDED (TASK 1146 round 6): [SUB_CELL, 0, 0, 0]: a STEEP cell (its samples more than `wallCells` cells apart in height) no wall step holds: its four
 *    quarter cells, each the four triangles through its corners (the cell's corners, its sides' middles, its centre) and its own centre, all EXACT (the sides'
 *    middles into g.hl's lattice (a + b odd), the quarter cells' centres into g.hq, 4 per cell: 00, 10, 11, 01). Every point of a quarter cell's triangle is
 *    within half a cell of each of its three samples (its sides: a quarter cell's side, half a cell; its half-diagonal), so the triangles never stand above the
 *    highest wood within half a cell of any point: a wall leans by at most a quarter cell, drawn through the wood's own samples, with no rule to place it;
 *  - the TRIANGLES: [NO_STEP, sides, 0, 0]: `sides` the bits (1 << side, ring order of MIDS) of its sides shared with a subdivided cell, drawn through that
 *    side's exact middle (the same line as the subdivided cell's: continuous).
 * Returns S.
 */
export function cellSteps(g, S, r = { i0: 0, i1: g.nx - 1, j0: 0, j1: g.ny - 1 }) {
  const { nx, ny } = g, LX = 2 * nx + 1, hl = g.hl, tol = wallTolOf(g), hx = g.dx / 2, hy = g.dy / 2, margin = 1e-3 * Math.min(hx, hy), cell = Math.max(g.dx, g.dy);
  const diag2 = g.dx * g.dx + g.dy * g.dy, slack = (rho) => Math.min(diag2 / (8 * rho), CELL_SURFACE.slackCells * cell); // (a capsule's sagitta over a cell's diagonal)
  const z = new Float64Array(5), high = new Uint8Array(5), qs = new Int32Array(5), P = new Float64Array(4), near = new Map(), steepMm = CELL_SURFACE.wallCells * cell;
  if (!g.hq || g.hq.length !== 4 * nx * ny) g.hq = new Float64Array(4 * nx * ny);
  const steep = (i, j) => { // (its samples more than wallCells cells apart in height)
    const q = 2 * j * LX + 2 * i; let lo = Infinity, hi = -Infinity;
    for (const v of [hl[q], hl[q + 2], hl[q + 2 * LX], hl[q + 2 * LX + 2], hl[q + LX + 1]]) { if (v < lo) lo = v; if (v > hi) hi = v; }
    return hi - lo > steepMm;
  };
  const midDone = new Set(); // (a side's middle carved once: the two cells share it)
  const mid = (i, j, s) => {
    const q = (2 * j + MIDS[s][1]) * LX + 2 * i + MIDS[s][0];
    if (!midDone.has(q)) { midDone.add(q); hl[q] = woodAt(g, g.x0 + i * g.dx + (MIDS[s][0] - 1) * hx, g.y0 + j * g.dy + (MIDS[s][1] - 1) * hy, i, j, near); }
  };
  const i0 = Math.max(0, r.i0), i1 = Math.min(nx - 1, r.i1), j0 = Math.max(0, r.j0), j1 = Math.min(ny - 1, r.j1);
  for (let j = j0; j <= j1; j++) cells: for (let i = i0; i <= i1; i++) {
    if (i === i0 && j % LEAN_BLOCK === 0) near.clear(); // (a new row of blocks: the last row's cuts no longer needed)
    const k = j * nx + i, base = 2 * j * LX + 2 * i, cx = g.x0 + i * g.dx, cy = g.y0 + j * g.dy;
    S[4 * k] = NO_STEP; S[4 * k + 1] = 0; S[4 * k + 2] = 0; S[4 * k + 3] = 0;
    let lo = Infinity, hi = -Infinity;
    for (let s = 0; s < 5; s++) {
      qs[s] = s < 4 ? base + RING[s][1] * LX + RING[s][0] : base + LX + 1;
      z[s] = hl[qs[s]]; if (z[s] < lo) lo = z[s]; if (z[s] > hi) hi = z[s];
    }
    if (hi - lo <= tol) continue;
    const isSteep = hi - lo > steepMm;
    // a step up to a FLOOR or the top (its high samples within the tolerance of the highest); in a steep cell only a WALL (a crease's low side, its samples as
    // they are, may run a wall's height through the cell)
    let zHi = Infinity;
    for (let s = 0; s < 5; s++) { high[s] = hi - z[s] <= tol ? 1 : 0; if (high[s]) zHi = Math.min(zHi, z[s]); }
    split: {
      if (isSteep) for (let s = 0; s < 5; s++) if (!g.lflat[qs[s]]) break split; // (a steep cell: a wall between two FLOORS only (a pocket's side): its neighbours along the wall split alike)
      for (let s = 0; s < 5; s++) if (high[s] && !g.lflat[qs[s]] && z[s] < -tol) break split; // (the high side is a FLOOR or the top (a cut grazing it within the tolerance): a slope's upper part is no step)
      // the corners change between high and low exactly twice round the cell; each crossing where the wood along that side stops being low (exact)
      let n = 0, crease = false, zLmax = -Infinity;
      for (let s = 0; s < 5; s++) if (!high[s]) zLmax = Math.max(zLmax, z[s]);
      const Zw = (zHi + zLmax) / 2, Zc = zHi - CELL_SURFACE.aboveMm; // (a wall's place: where the wood crosses its middle; a crease's: where it reaches the high side)
      for (let s = 0; s < 4; s++) {
        const t = (s + 1) & 3;
        if (high[s] === high[t]) continue;
        if (n === 2) break split;
        const from = high[s] ? t : s, to = high[s] ? s : t;
        const fx = (RING[from][0] - 1) * hx, fy = (RING[from][1] - 1) * hy, tx = (RING[to][0] - 1) * hx, ty = (RING[to][1] - 1) * hy;
        let spans = lowAlong(g, cx + fx, cy + fy, cx + tx, cy + ty, Zw);
        if (spans.length === 1 && !spans[0][2]) { if (isSteep) break split; spans = lowAlong(g, cx + fx, cy + fy, cx + tx, cy + ty, Zc); } // (a sloped side: where it reaches the high side)
        if (spans.length !== 1 || spans[0][0] > 1e-6 || !(spans[0][1] < 1)) break split; // (low from the low corner to one place, high from there to the high corner)
        const f = Math.max(0.02, spans[0][1]); // (never nearer the low corner: the high side only shrinks)
        if (!spans[0][2]) crease = true;
        P[2 * n] = fx + (tx - fx) * f; P[2 * n + 1] = fy + (ty - fy) * f; n++;
      }
      if (n !== 2) break split;
      let m0 = -(P[3] - P[1]), m1 = P[2] - P[0];
      const L = Math.hypot(m0, m1);
      if (L < 1e-12) break split;
      m0 /= L; m1 /= L;
      let e = P[0] * m0 + P[1] * m1;
      // the high side in front ((p - c) . n >= e): the corners between the crossings lie on one side
      for (let s = 0; s < 4; s++) if (high[s]) { if ((RING[s][0] - 1) * hx * m0 + (RING[s][1] - 1) * hy * m1 < e) { m0 = -m0; m1 = -m1; e = -e; } break; }
      if (!high[4] && 0 > e - 2 * margin) e = 2 * margin; // (a low centre in front: the line just past it)
      // the line as the texture holds it (single precision); a sample within `margin` of it may be read on either side: a low one there: no step; the high side
      // flat at the lowest high sample that may be read in front
      const th = Math.fround(Math.atan2(m1, m0)); e = Math.fround(e); m0 = Math.cos(th); m1 = Math.sin(th);
      let zH = Infinity, zL = Infinity;
      for (let s = 0; s < 5; s++) {
        const ox = s < 4 ? (RING[s][0] - 1) * hx : 0, oy = s < 4 ? (RING[s][1] - 1) * hy : 0, d = ox * m0 + oy * m1 - e;
        if (!high[s]) { if (d >= -margin) break split; zL = Math.min(zL, z[s]); } else if (d >= -margin) zH = Math.min(zH, z[s]);
      }
      if (!Number.isFinite(zH)) break split;
      // the high side flat no higher than the wood anywhere on it (the cell beyond the line, the margin in: exact, minWithin), and still clearly above the low side
      zH = minWithin(g, frontPolygon(cx, cy, hx, hy, m0, m1, e - margin), slack, zH);
      if (!(zH - zLmax > tol)) break split;
      // the low side: at a WALL its triangles (at most its highest low sample) no higher than the wood anywhere on it by more than aboveMm (exact: minWithin); at
      // a CREASE (its side rising to the high one) no wall inside it (its samples less than wallCells cells apart in height)
      if (crease ? zLmax - zL > CELL_SURFACE.wallCells * cell : zLmax - minWithin(g, frontPolygon(cx, cy, hx, hy, -m0, -m1, -e - margin), slack, zLmax - CELL_SURFACE.aboveMm) > CELL_SURFACE.aboveMm + 1e-12) break split;
      S[4 * k] = th; S[4 * k + 1] = e; S[4 * k + 2] = zH; S[4 * k + 3] = crease ? CREASE : zL; // (a crease: the low side's samples as they are: the surface rises to the floor at the line)
      continue cells;
    }
    // a steep cell no wall step holds: SUBDIVIDED (exact samples: its sides' middles, its quarter cells' centres)
    if (isSteep) {
      S[4 * k] = SUB_CELL;
      for (let s = 0; s < 4; s++) mid(i, j, s);
      for (let s = 0; s < 4; s++) g.hq[4 * k + s] = woodAt(g, cx + (RING[s][0] - 1) * hx / 2, cy + (RING[s][1] - 1) * hy / 2, i, j, near);
      continue;
    }
    // FLOORS on more levels (every sample a floor): LEVEL at the lowest the wood is in the cell (exact: minWithin; the round-1 rule); anything else: the triangles
    let floors = true;
    for (let s = 0; s < 5; s++) if (!g.lflat[qs[s]]) floors = false;
    if (floors) { const zm = minWithin(g, [cx - hx, cy - hy, cx + hx, cy - hy, cx + hx, cy + hy, cx - hx, cy + hy], () => 0, lo); S[4 * k] = 0; S[4 * k + 1] = LEVEL_CELL; S[4 * k + 2] = zm; S[4 * k + 3] = zm; }
  }
  // the triangles' sides shared with a subdivided cell: through that side's exact middle
  const NB = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * nx + i;
    if (S[4 * k] !== NO_STEP) continue;
    let sides = 0;
    if (i === i0 && j % LEAN_BLOCK === 0) near.clear();
    for (let s = 0; s < 4; s++) {
      const a = i + NB[s][0], b = j + NB[s][1];
      if (a < 0 || b < 0 || a >= nx || b >= ny) continue;
      if (a >= i0 && a <= i1 && b >= j0 && b <= j1 ? S[4 * (b * nx + a)] !== SUB_CELL : !steep(a, b)) continue; // (a neighbour outside r: subdivided if steep)
      mid(i, j, s); sides |= 1 << s;
    }
    S[4 * k + 1] = sides;
  }
  return S;
}
// the cuts near a block of LEAN_BLOCK x LEAN_BLOCK cells (gathered once for all of them: cache), each with the LOWEST it reaches anywhere in the block (its
// profile at its nearest distance to the block; a fill: its floor), lowest first: [{ lb, ax, ay, bx, by, e }] (a fill: ax NaN)
const LEAN_BLOCK = 8;
function cutsNear(g, i, j, cache) {
  const bi = (i / LEAN_BLOCK) | 0, bj = (j / LEAN_BLOCK) | 0, key = bj * 65536 + bi, hx = g.dx / 2, hy = g.dy / 2, T = g.T;
  let near = cache.get(key);
  if (!near) { // the cuts that reach the block (its box round its centre)
    near = [];
    const B = LEAN_BLOCK, bx0 = g.x0 - hx + bi * B * 2 * hx, by0 = g.y0 - hy + bj * B * 2 * hy, bcx = bx0 + B * hx, bcy = by0 + B * hy, bdiag = Math.hypot(B * hx, B * hy);
    piecesNearAll(g, bx0, by0, bx0 + 2 * B * hx, by0 + 2 * B * hy, (ax, ay, bx, by, e) => {
      if (Number.isNaN(ax)) { near.push({ lb: Math.max(-T, -e.depth), ax, ay, bx, by, e }); return; }
      const wx = bx - ax, wy = by - ay, W2 = wx * wx + wy * wy;
      let t = W2 > 1e-18 ? ((bcx - ax) * wx + (bcy - ay) * wy) / W2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dn = Math.hypot(bcx - ax - t * wx, bcy - ay - t * wy) - bdiag;
      if (dn <= e.surf.reach) near.push({ lb: Math.max(-T, -e.depth + e.surf.heightAt(Math.max(0, dn))), ax, ay, bx, by, e });
    });
    near.sort((p, q) => p.lb - q.lb);
    cache.set(key, near);
  }
  return near;
}
// the EXACT carve at (x, y) in cell (i, j) (carveCells' own: the lowest any cut's surface is there, its profile at its exact distance; a fill's floor inside its
// rings; the board's top, or its bottom outside the board's outline). The cuts lowest-first: none past one that cannot go below what is found
function woodAt(g, x, y, i, j, cache) {
  const T = g.T, near = cutsNear(g, i, j, cache);
  let w = g.inBoard && !g.inBoard(x, y) ? -T : 0;
  for (const c of near) {
    if (c.lb >= w) break;
    const e = c.e;
    if (Number.isNaN(c.ax)) { if (fillInside(fillIndex(e), x, y)) w = c.lb; continue; }
    const wx = c.bx - c.ax, wy = c.by - c.ay, W2 = wx * wx + wy * wy;
    let t = W2 > 1e-18 ? ((x - c.ax) * wx + (y - c.ay) * wy) / W2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const d = Math.hypot(x - c.ax - t * wx, y - c.ay - t * wy);
    if (d > e.surf.reach) continue;
    const v = Math.max(-T, -e.depth + e.surf.heightAt(d));
    if (v < w) w = v;
  }
  return w;
}
// the cell (centre c, half-sides hx, hy) where (p - c) . n >= e: a convex polygon [x, y, ...], counter-clockwise
function frontPolygon(cx, cy, hx, hy, n0, n1, e) {
  const box = [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]], out = [];
  for (let s = 0; s < 4; s++) {
    const [ax, ay] = box[s], [bx, by] = box[(s + 1) & 3], fa = ax * n0 + ay * n1 - e, fb = bx * n0 + by * n1 - e;
    if (fa >= 0) out.push(cx + ax, cy + ay);
    if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push(cx + ax + (bx - ax) * t, cy + ay + (by - ay) * t); }
  }
  return out;
}
// a step's cell, its low side: each HIGH sample (at or above `high`) taken at its lowest low neighbour round the cell (shared with the cell across that side: the two
// agree there), else (the centre, a corner between two high ones) at the low side's lowest `zL`. Corners in ring order (00, 10, 11, 01), then the centre.
function lowSide(a, b, c, d, e, high, zL) {
  const r = [a, b, c, d], lowOf = (v) => (v >= high ? Infinity : v), out = r.map((v, s) => { if (v < high) return v; const m = Math.min(lowOf(r[(s + 3) & 3]), lowOf(r[(s + 1) & 3])); return Number.isFinite(m) ? m : zL; });
  out.push(e >= high ? zL : e);
  return out;
}
/** The drawn surface at (x, y) (the samples, cellSteps' S; a subdivided cell's quarter centres g.hq): its cell's high side, or the triangle of its cell it lies in (in a
 *  step's cell, through its low samples; a subdivided cell: its quarter cell's) (no lower than the board's bottom: -T = no wood). The 3D's shader draws the same
 *  (apps/shaper/src/review-heightfield.js). */
export function cellSurfaceAt(g, S, x, y) {
  const LX = 2 * g.nx + 1, hl = g.hl, tol = wallTolOf(g);
  const i = Math.min(g.nx - 1, Math.max(0, Math.floor((x - g.x0) / g.dx + 0.5))), j = Math.min(g.ny - 1, Math.max(0, Math.floor((y - g.y0) / g.dy + 0.5))), k = j * g.nx + i;
  const rx = x - (g.x0 + i * g.dx), ry = y - (g.y0 + j * g.dy), kind = S[4 * k], step = kind !== NO_STEP && kind !== SUB_CELL;
  if (step && rx * Math.cos(S[4 * k]) + ry * Math.sin(S[4 * k]) >= S[4 * k + 1]) return Math.max(-g.T, Math.min(0, S[4 * k + 2]));
  const q = 2 * j * LX + 2 * i, u = Math.min(1, Math.max(-1, rx / (g.dx / 2))), v = Math.min(1, Math.max(-1, ry / (g.dy / 2)));
  let z00 = hl[q], z10 = hl[q + 2], z11 = hl[q + 2 * LX + 2], z01 = hl[q + 2 * LX], zc = hl[q + LX + 1], z;
  const midOf = (s) => hl[q + MIDS[s][1] * LX + MIDS[s][0]];
  if (kind === SUB_CELL) z = subAt(z00, z10, z11, z01, zc, midOf(0), midOf(1), midOf(2), midOf(3), g.hq, 4 * k, u, v);
  else if (!step) { const m = S[4 * k + 1]; z = fanAt(z00, z10, z11, z01, zc, u, v, m & 1 ? midOf(0) : NaN, m & 2 ? midOf(1) : NaN, m & 4 ? midOf(2) : NaN, m & 8 ? midOf(3) : NaN); }
  else {
    if (S[4 * k + 3] < CREASE) [z00, z10, z11, z01, zc] = lowSide(z00, z10, z11, z01, zc, S[4 * k + 2] - tol, S[4 * k + 3]);
    z = fanAt(z00, z10, z11, z01, zc, u, v);
  }
  return Math.max(-g.T, Math.min(0, z));
}
// a cell's triangles through its corners (00, 10, 11, 01) and centre, at (u, v) in its own frame (its corners at +-1): one triangle a side from the centre to
// its two corners, or, where the side's middle m is given (not NaN), two (centre, corner, middle) (no middle: the corners' mean, the same plane)
function fanAt(z00, z10, z11, z01, zc, u, v, m0 = NaN, m1 = NaN, m2 = NaN, m3 = NaN) {
  const au = Math.abs(u), av = Math.abs(v);
  if (u >= av) { const m = m1 === m1 ? m1 : (z10 + z11) / 2; return zc + u * (m - zc) + av * ((v < 0 ? z10 : z11) - m); } // the +x side's
  if (-u >= av) { const m = m3 === m3 ? m3 : (z00 + z01) / 2; return zc - u * (m - zc) + av * ((v < 0 ? z00 : z01) - m); } // -x
  if (v >= 0) { const m = m2 === m2 ? m2 : (z01 + z11) / 2; return zc + v * (m - zc) + au * ((u < 0 ? z01 : z11) - m); } // +y
  const m = m0 === m0 ? m0 : (z00 + z10) / 2; return zc - v * (m - zc) + au * ((u < 0 ? z00 : z10) - m); // -y
}
// a SUBDIVIDED cell at (u, v): its quarter cell's triangles (corners: the cell's corner, its sides' middles m0..m3 (ring order of MIDS), its centre; centre:
// hq[o + quarter], quarters 00, 10, 11, 01)
function subAt(z00, z10, z11, z01, zc, m0, m1, m2, m3, hq, o, u, v) {
  const R = u >= 0, U = v >= 0, uu = R ? 2 * u - 1 : 2 * u + 1, vv = U ? 2 * v - 1 : 2 * v + 1;
  if (!R && !U) return fanAt(z00, m0, zc, m3, hq[o], uu, vv);
  if (R && !U) return fanAt(m0, z10, m1, zc, hq[o + 1], uu, vv);
  if (R && U) return fanAt(zc, m1, z11, m2, hq[o + 2], uu, vv);
  return fanAt(m3, zc, m2, z01, hq[o + 3], uu, vv);
}

// ── TASK 1095 (BUG-860, the slope sawtooth): THE RIM RULE, read by the Fusion part's mesh (#core adaptive-mesh partMesh; TASK 1146: no longer by the web 3D, which
// draws its cells grid's samples: this rule's `top` clamp drew BUG-919's false spikes there; the Fusion part still reads it). A sloped bit's RIM is where its surface ENDS: on a flat surface (the board's top, a floor: a crease, the ball's kink) or at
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
