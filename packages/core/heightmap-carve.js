// packages/core/heightmap-carve.js — TASK 1084: the board as a HEIGHT-MAP GRID carved by each bit's EXACT profile, for Shaper's 3D Review and its simulation.
// PURE: no DOM, no three (the Review wraps the typed arrays #core/relief-model.js meshes from it).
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

/** The grid's resolution, declared once (DDCS's: a 0.2 mm cell, at most 256 points across, 512 on a board larger than 500 mm: a big board coarsens, never slows). */
export const CARVE_GRID = Object.freeze({ cellMm: 0.2, maxCells: 256, maxCellsLarge: 512, largeMm: 500 });
const EPS = 1e-9;

/**
 * TASK 1092: the points of a grid over a W x H rectangle at a resolution: { nx, ny, dx, dy, ox, oy } (ox, oy: the first point's offset from the rectangle's corner).
 *   CARVE_GRID's form (the web's): at most `cellMm` apart, stretched so the first and last points sit on the rectangle's edges, at most `maxCells` (`maxCellsLarge`
 *   past `largeMm`) points across.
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
  const nx = Math.max(2, Math.min(cap, Math.floor(W / res.cellMm) + 1)), ny = Math.max(2, Math.min(cap, Math.floor(H / res.cellMm) + 1));
  return { nx, ny, dx: W / (nx - 1), dy: H / (ny - 1), ox: 0, oy: 0 };
}

/**
 * createCarveGrid({ minX, minY, maxX, maxY, thickness, inBoard, resolution }) -> the uncut grid over that rectangle (base mm). `inBoard(x, y)` (optional): false where
 * there is no board (a Stock loop's outside / its holes): those points start at -T. `resolution` (gridPoints): CARVE_GRID (the web's) unless given (TASK 1092: the
 * Fusion part's). { nx, ny, dx, dy, x0, y0, T, h, hc, cov, flat, idx(i, j), dirty: null }.
 */
export function createCarveGrid({ minX, minY, maxX, maxY, thickness, inBoard = null, resolution = CARVE_GRID }) {
  const W = Math.max(1e-3, maxX - minX), H = Math.max(1e-3, maxY - minY), T = Number(thickness);
  const { nx, ny, dx, dy, ox, oy } = gridPoints(W, H, resolution);
  const n = nx * ny;
  const g = { nx, ny, dx, dy, x0: minX + ox, y0: minY + oy, T, h: new Float64Array(n), hc: new Float64Array(n), cov: new Float64Array(n), flat: new Uint8Array(n).fill(1), dirty: null, idx: (i, j) => j * nx + i };
  if (inBoard) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (!inBoard(g.x0 + i * g.dx, g.y0 + j * g.dy)) { const k = j * nx + i; g.h[k] = g.hc[k] = -T; g.cov[k] = 1; }
  g.seed = { h: g.h.slice(), hc: g.hc.slice(), cov: g.cov.slice() };
  return g;
}
/** TASK 1092: a point's SETTLED height (the finished part's surface): its crisp floor where a flat part of a bit (or the top, a fill) made it, else the smooth field.
 *  Declared once: the settled mesh (#core relief-model createSettledBuilder) and the Fusion part (apps/shaper/src/fusion-part.js) read it. */
export const settledZ = (g, k) => (g.flat[k] ? g.hc[k] : g.h[k]);
/** Two crisp floors this close (mm) are one level (the settled rule's). */
export const LEVEL_EPS = 1e-6;
/**
 * TASK 1094: THE SETTLED RULE's class of the quad (i, j) (points (i, j) .. (i + 1, j + 1)) of `z` (each point's settledZ): 0 open (all four through), 1 one
 * floor (four flat points on one level), 2 two floors (four flat points on two levels: marching squares, a crisp wall between), 3 smooth (the displaced grid).
 * Declared once: #core relief-model createSettledBuilder (the web's settled mesh) and #core adaptive-mesh (the Fusion part's mesh) read it.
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
  g.h.set(g.seed.h); g.hc.set(g.seed.hc); g.cov.set(g.seed.cov); g.flat.fill(1);
  g.dirty = { i0: 0, i1: g.nx - 1, j0: 0, j1: g.ny - 1 };
}
/** The dirty rectangle (points, inclusive) the meshes have taken: cleared. */
export function clearDirty(g) { g.dirty = null; }
function grow(g, i, j) {
  const r = g.dirty;
  if (!r) g.dirty = { i0: i, i1: i, j0: j, j1: j };
  else { if (i < r.i0) r.i0 = i; if (i > r.i1) r.i1 = i; if (j < r.j0) r.j0 = j; if (j > r.j1) r.j1 = j; }
}

// THE ONE WRITE (DDCS lowerCell): point k toward the cut cutZ (<= 0, never below the bottom) with coverage c; `isFlat`: the bit's flat part made it. True if it changed.
function lower(g, k, cutZ, c, isFlat) {
  if (!(c > 0) || !(cutZ < 0)) return false;
  if (cutZ < -g.T) cutZ = -g.T;
  let changed = false;
  const s = c * cutZ;
  if (s < g.h[k]) { g.h[k] = s; changed = true; }
  if (c >= 0.5) {
    const hc = g.hc[k];
    if (cutZ < hc - EPS) { g.hc[k] = cutZ; g.cov[k] = c; g.flat[k] = isFlat ? 1 : 0; changed = true; }
    else if (cutZ <= hc + EPS) { // the same floor again: the largest coverage, flat if any cut made it flat (both independent of the order)
      if (c > g.cov[k]) { g.cov[k] = c; changed = true; }
      if (isFlat && !g.flat[k]) { g.flat[k] = 1; changed = true; }
    }
  }
  return changed;
}

/**
 * Carve the bit along the segment (ax, ay) -> (bx, by) with its tip `depth` mm below the top (> 0), `surf` = #core cutterSurface(bit). True if any point changed.
 * Only the rows the capsule crosses, and in each row only the span within reach of the segment, are visited.
 */
export function carveSegment(g, ax, ay, bx, by, depth, surf) {
  if (!surf || !(depth > 0)) return false;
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
      if (lower(g, k, cutZ, c, d <= flatTo)) { changed = true; grow(g, i, j); }
    }
  }
  return changed;
}

/** Carve a path (points [{ x, y }], closed: back to its first point) segment by segment. True if any point changed. */
export function carvePath(g, pts, closed, depth, surf) {
  let changed = false;
  const n = pts.length;
  if (n === 1) return carveSegment(g, pts[0].x, pts[0].y, pts[0].x, pts[0].y, depth, surf);
  for (let i = 1; i < n; i++) if (carveSegment(g, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y, depth, surf)) changed = true;
  if (closed && n > 2 && carveSegment(g, pts[n - 1].x, pts[n - 1].y, pts[0].x, pts[0].y, depth, surf)) changed = true;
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
      for (let i = i0; i <= i1; i++) if (lower(g, j * g.nx + i, -depth, 1, true)) { changed = true; grow(g, i, j); }
    }
  }
  return changed;
}
