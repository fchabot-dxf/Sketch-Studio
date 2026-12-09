// packages/core/relief-contour.js — TASK 1138 (owner 2026-12-06: his relief toolpaths "take forever" on the phone; "there must be a way to calculate that's faster"):
// a relief CONTOUR computed from the part's HEIGHT MAP (task 1131's prototype), not from per-level polygon booleans. PURE (no DOM), typed arrays.
//
// THE ENGINE (#core/stepped-cut.js deriveLevelsCutsTo sends a relief Contour here when its record carries the part's mesh: `reliefMesh`, the app's STL / OBJ / 3MF source):
//  1. THE HEIGHT MAP: the mesh's own grid (#core/height-map.js meshHeightGrid on #core/stl-slice.js orientMesh: the grid the relief's levels were sliced from, cell
//     MESH_GRID.cellMm), made once per mesh (reliefHeightGrid).
//  2. THE PART IN THE BOARD (placedPart's numbers, apps/shaper cut-plan.js: ONE place): every node's height is read from the BOARD's top: T = S - zTop - drop (drop = the
//     part's top below the board's top; below 0: raised, its top cut flat at the surface: T never above 0). Inside the hand-cut SUPPORTS (task 1122 / 1125: the
//     Roughings' "By hand" columns / ribs, world regions) T = 0: they stand to the board's top (the Shaper-cut ones are carved like the rest).
//  3. THE TOOL-CENTRE SURFACE C = T DILATED by the bit (#core/cutter-profile.js cutterSurface: g(r), the height of the cutter's surface above its tip at radius r):
//     C(p) = max over nodes q within the bit of T(q) - g(|p - q|): the lowest the TIP may sit with its centre at p without entering the part (drop cutter). The
//     Contour's Offset is EXTRA RADIUS (the bit widened by it: more wood left; a negative Offset narrows the surface's free region by that much: a flat erosion), and so is
//     the one-sided share of its Smoothing (LEVEL_SMOOTH.contourGrowShare, task 1082's: the smoothed curve then stays off the part). O(N K): the kernel's row sections
//     are CONVEX (every catalogue bit's g is convex and never decreasing), so each row offset is a 1-D max-plus dilation whose best source moves monotonically with x
//     (the upper envelope of translated copies, Felzenszwalb-Huttenlocher's stack; the crossing of two copies found by bisection on the row's table): K + 1 row passes
//     per input row (dilateRows), equal to the brute stamp (dilateBrute) value for value. Made once per (mesh, place, supports, bit, offset): memoised.
//  4. THE LINES: a pass at depth d puts the bit's tip at d and its CENTRE on the line C = -d (#core/height-map.js gridContoursAt; a rise of more than STL_SLICE.cliffMm
//     between two nodes put half way: the slicer's own wall rule, so a wall of C is the SAME loop at every depth it spans). THE SAFETY: C is made for the bit widened
//     by HALF A CELL, and every point of a line is put on the free half of its grid edge (toFreeHalf): a point within half a cell of a node the widened bit may stand
//     at is a point the bit itself may stand at, whatever the part does between the nodes (g never decreases). The line IS the bit-centre path: it is
//     written as an ON LINE cut (stepped-cut.js levelCentreCut). A loop the next deeper height also has (the same points within SAME_OUTLINE_TOL_MM, compared with the
//     run's first) is cut there, not here: a vertical wall once, at its deepest (sameLoops). Written lines are reduced (Douglas-Peucker within STL_SLICE.simplifyMm, ONE-
//     SIDED: a dropped point never lies on the part's side of its chord by more than RELIEF_CONTOUR.safeMm) or, with Smoothing, fitted once per loop (level-smooth.js
//     smoothRing within the rest of the tolerance).
//  5. THE FILL (Adaptive heights on: the Leftover h, "Ridge between passes"; task 1124's stepover s = contourStepover: twice the bit's radius h above its tip). TASK 1154
//     (owner rulings 2026-12-07 turns 4822-4823, "like Fusion, plus a Minimum step"): the LEVELS are every Step depth (the WIDEST spacing, Fusion's maximum stepdown); the
//     fill ADDS heights between them where the ground asks, each on the MINIMUM STEP grid (`grid`: the depths every Minimum step from the part's top, those closer than it
//     to a level left out; none = every file depth, as before 1154), so no two heights are closer than it, but a truly FLAT floor (below), cut at its own height as
//     Fusion's flat area detection does (a floor left a Minimum step high is wood a later pass must take). A node p is SERVED by a line at
//     height z within half a stepover of it, z between the lowest C within half a stepover of p (Cmin) and min(the highest there (Cmax), C(p) + the file's depth step):
//     the bit passing there cuts p to within h (+ that step) of what it can reach. The levels serve most nodes; the others get EXTRA HEIGHTS: the fewest heights of the
//     grid (TASK 1154: the Minimum step's; none: the FILE's depth grid, origin-rules.js paramFormat: 0.001 of the document's unit, fileDepthStepMm) that serve them all
//     (their intervals sorted by top, each new height the grid height at or under the first one not served: the greedy stabbing, optimal); at an extra height only the
//     loops passing within half a stepover of a node it serves are written. A node whose interval holds no grid height (C varies less than the grid's step over half a
//     stepover: GENTLE ground for that grid) gets nothing more (TASK 1154: it keeps what the heights round it leave, at most a Minimum step more: Fusion's contour, the
//     owner's thousands of passes were these rings); a node no FILE depth serves (truly FLAT ground) gets RINGS: each connected flat patch (split in bands of h when
//     it is not that flat overall) is cut at the file depth at or above its highest C (its
//     loops of that height near it, and RINGS one stepover apart inside it: the contours of its own distance to its edge, from its edge inward; where two edges' rings
//     meet (a ridge of that distance) and leave a node farther than half a stepover from both, RIDGE rings between them).
//
// reliefContour(mesh, place, opts) -> { steps: [{ depth, loops: [{ polygon (world [{x,y}]), ring (smoothed ring | null), outer, fill }] }], zMax, counts, ms }.
import { orientMesh, STL_SLICE } from './stl-slice.js';
import { meshHeightGrid, gridContoursAt } from './height-map.js';
import { cutterSurface } from './cutter-profile.js';
import { smoothRing, LEVEL_SMOOTH } from './level-smooth.js';
import { exportForm } from './origin-rules.js';
import { basePer } from './units.js';

export const RELIEF_CONTOUR = Object.freeze({
  sameMm: 1e-6,      // a node within this of a height is not above it (height-map.js's own `same`): the deepest level does not wrap a floor that is only float noise above it
  safeMm: 0.001,     // a reduced line's dropped point may lie this far on the part's side of its chord (float noise; Clipper's grid)
  sameLoopMm: 0.01,  // two loops are the same outline when every point is within this of its counterpart (stepped-cut.js SAME_OUTLINE_TOL_MM)
  keepSurfaces: 4,   // tool-centre surfaces kept per mesh (a bit, an offset, a place each)
  fitMm: STL_SLICE.simplifyMm, // a loop is SIMPLIFIED within this on its free side before Smoothing fits it (the slicer's rule for its levels: the fit reads a few points where
                     // the grid gave hundreds, and follows the line, not the grid's stair-step: fewer curves in the file)
  drawMm: 0.05,      // a smoothed line's POLYGON (its curves sampled at level-smooth's 0.004 mm chord; what Prepare, the 3D Review, the footprints read) reduced within
                     // this on its free side: half the drawing tolerance, as a contour's drawn centre path (stepped-cut.js DRAWN_REDUCE_MM); the file writes the curves
  batch: 32,         // heights contoured at a time (their loops are dropped once written)
  joinShare: 1.5,    // TASK 1154: the longest link joining a ring to the next one in, in stepovers (the next ring lies one stepover in)
});
const NEG = -Infinity;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** TASK 1138: the depth step (base mm) the Shaper file writes a depth to in `docUnit` (origin-rules.js paramFormat: its decimals of the unit): the finest height a pass can have. */
export const fileDepthStepMm = (docUnit) => basePer(docUnit) * 10 ** -exportForm('paramFormat').decimals;

// ── 1. the height map (the slicer's own grid) ──
/** TASK 1143: a mesh's CONTENT key: its triangles' count and FNV-1a hash (made once per mesh object) + its slicing settings: the same triangles opened again (a design
 *  reopened, a part read back: a new mesh object) are the same part, so their height map and their Roughing are found again (relief-rough.js THE MEMO). */
const CONTENT = new WeakMap(); // mesh -> its content key
export function meshContentKey(mesh) {
  let k = CONTENT.get(mesh);
  if (k === undefined) {
    const t = mesh.tris, u = new Uint32Array(t.buffer, t.byteOffset, t.length);
    let h = 2166136261;
    for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u[i], 16777619);
    k = JSON.stringify([u.length, h >>> 0, mesh.rotation, mesh.unit, mesh.scale]);
    CONTENT.set(mesh, k);
  }
  return k;
}
const GRIDS = new WeakMap(); // mesh descriptor -> { cell, W, H, h, zTop }
const GRIDS_BY_CONTENT = new Map(), GRIDS_BY_CONTENT_MAX = 4; // TASK 1143: the last height maps by their mesh's content (meshContentKey)
/** The mesh's height map: mesh = { tris (Float32Array, 9 per triangle), rotation, unit, scale } (the STL source's slicing settings) -> meshHeightGrid's grid + zTop. */
export function reliefHeightGrid(mesh) {
  let g = GRIDS.get(mesh);
  if (g) return g;
  const ck = meshContentKey(mesh);
  g = GRIDS_BY_CONTENT.get(ck);
  if (!g) {
    const { P, zTop, sizeMm } = orientMesh(mesh.tris, { rotation: mesh.rotation, unit: mesh.unit, scale: mesh.scale });
    g = { ...meshHeightGrid(P, { width: sizeMm.x, depth: sizeMm.y }), zTop };
    GRIDS_BY_CONTENT.set(ck, g);
    while (GRIDS_BY_CONTENT.size > GRIDS_BY_CONTENT_MAX) GRIDS_BY_CONTENT.delete(GRIDS_BY_CONTENT.keys().next().value);
  }
  GRIDS.set(mesh, g);
  return g;
}

// ── 3. the kernel and the dilation ──
/** The bit's kernel on a grid of cell c: rows dy = 0..K, each { a (its half width in nodes), k (Float64Array a + 1: g at hypot(dx, dy) c) }; a node (dx, dy) is in it
 *  when hypot(dx, dy) c <= R. `heightAt` = the bit's surface (g), `R` its reach (mm). */
export function kernelRows(heightAt, R, c) {
  const K = Math.max(0, Math.floor(R / c + 1e-9)), rows = [];
  for (let dy = 0; dy <= K; dy++) {
    let a = 0;
    while (Math.hypot(a + 1, dy) * c <= R + 1e-9) a++;
    if (Math.hypot(0, dy) * c > R + 1e-9) break;
    const k = new Float64Array(a + 1);
    for (let dx = 0; dx <= a; dx++) k[dx] = heightAt(Math.hypot(dx, dy) * c);
    rows.push({ a, k });
  }
  return rows;
}
/** bitKernel(cutter, extra, cell) -> { rows (kernelRows), reach (mm) }: the bit (cutterSurface: { shape, toolDia, angle, extra }) widened by `extra` mm (>= 0):
 *  g(max(0, r - extra)), its reach widest + extra. */
export function bitKernel(cutter, extra, c) {
  const s = cutterSurface(cutter.shape, cutter.toolDia, cutter.angle, cutter.extra || null), o = Math.max(0, extra);
  return { rows: kernelRows((r) => s.heightAt(Math.max(0, r - o)), s.widest + o, c), reach: s.widest + o };
}
const flatKernel = (R, c) => kernelRows(() => 0, R, c);

/** dilateBrute(src, W, H, rows) -> out: out[p] = max over the kernel's nodes q of src[q] - k(q - p) (the plain stamp; -Infinity = no part). The test's reference. */
export function dilateBrute(src, W, H, rows) {
  const out = new Float64Array(W * H).fill(NEG);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    let best = NEG;
    for (let dy = -(rows.length - 1); dy < rows.length; dy++) {
      const jj = j + dy;
      if (jj < 0 || jj >= H) continue;
      const { a, k } = rows[dy < 0 ? -dy : dy];
      for (let dx = -a; dx <= a; dx++) { const ii = i + dx; if (ii < 0 || ii >= W) continue; const v = src[jj * W + ii] - k[dx < 0 ? -dx : dx]; if (v > best) best = v; }
    }
    out[j * W + i] = best;
  }
  return out;
}

/** dilateRows(src, W, H, rows) -> the same as dilateBrute, in O(N K): per input row and row offset dy, the 1-D max-plus dilation by the row's convex section (header 3). */
export function dilateRows(src, W, H, rows) {
  const out = new Float64Array(W * H).fill(NEG);
  const E = new Float64Array(W), v = new Int32Array(W), z = new Int32Array(W + 1);
  const LOW = -(1 << 30);
  for (let m = 0; m < H; m++) {
    const off = m * W;
    let x0 = -1, x1 = -1;
    for (let x = 0; x < W; x++) if (src[off + x] !== NEG) { if (x0 < 0) x0 = x; x1 = x; }
    if (x0 < 0) continue;
    for (let dy = 0; dy < rows.length; dy++) {
      const { a, k } = rows[dy];
      // the upper envelope of the copies f[u] - k(x - u), u = x0..x1 with a part: v = their sources in order, z = where each starts winning
      let n = -1;
      for (let u = x0; u <= x1; u++) {
        const fu = src[off + u];
        if (fu === NEG) continue;
        let s = LOW;
        while (n >= 0) {
          const w = v[n], fw = src[off + w];
          // the first x (in [u - a, w + a + 1]) where u's copy is at least w's: past w's reach it is; inside both, k(x - w) - k(x - u) grows with x (convex k)
          let lo = u - a, hi = w + a + 1;
          if (lo < hi) {
            while (lo < hi) {
              const x = (lo + hi) >> 1, tw = x - w, tu = x - u;
              if (fu - k[tu < 0 ? -tu : tu] >= fw - k[tw < 0 ? -tw : tw]) hi = x; else lo = x + 1;
            }
          }
          s = lo;
          if (s <= z[n]) n--; else break;
        }
        n++; v[n] = u; z[n] = n === 0 ? LOW : s;
      }
      // the sweep over the row's reach
      const xa = Math.max(0, x0 - a), xb = Math.min(W - 1, x1 + a);
      let q = 0;
      for (let x = xa; x <= xb; x++) {
        while (q < n && z[q + 1] <= x) q++;
        const u = v[q], t = x - u;
        E[x] = t <= a && t >= -a ? src[off + u] - k[t < 0 ? -t : t] : NEG;
      }
      for (const tr of dy ? [m - dy, m + dy] : [m]) {
        if (tr < 0 || tr >= H) continue;
        const o = tr * W;
        for (let x = xa; x <= xb; x++) if (E[x] > out[o + x]) out[o + x] = E[x];
      }
    }
  }
  return out;
}
/** maxDisc(src, W, H, R, cell) / minDisc(src, W, H, R, cell, floor): the max / min of a grid over a FLAT DISC of radius R (mm) round every node (dilateRows with a flat
 *  kernel: O(N R / cell)); minDisc counts a -Infinity node (no part) as `floor`. */
export const maxDisc = (src, W, H, R, c) => dilateRows(src, W, H, flatKernel(R, c));
export function minDisc(src, W, H, R, c, floor) {
  const neg = new Float64Array(src.length);
  for (let i = 0; i < src.length; i++) neg[i] = src[i] === NEG ? -floor : -src[i];
  const d = dilateRows(neg, W, H, flatKernel(R, c));
  for (let i = 0; i < d.length; i++) d[i] = -d[i];
  return d;
}

// ── placement: the grid's frame (the slicer's payload frame, Y up) <-> the world (readLevels' frame (x, -y), then the part's placement `at`: relief-frame.js) ──
const IDENT = [1, 0, 0, 1, 0, 0];
/** gridFrame(at) -> { toWorld(x, y) -> {x, y}, toPayload(X, Y) -> [x, y] }: the grid's frame (the slicer's payload frame, Y up) to the world and back, `at` = the part's
 *  placement (relief-frame.js: a rotation and a move of its levels' frame, readLevels' (x, -y)); null = where it was sliced. */
export function gridFrame(at) {
  const m = Array.isArray(at) && at.length === 6 && at.every(Number.isFinite) ? at : IDENT;
  const det = m[0] * m[3] - m[1] * m[2];
  const inv = [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det];
  return {
    toWorld: (x, y) => ({ x: m[0] * x - m[2] * y + m[4], y: m[1] * x - m[3] * y + m[5] }), // payload (x, y): local (x, -y), then m
    toPayload: (X, Y) => { const dx = X - m[4], dy = Y - m[5]; const lx = inv[0] * dx + inv[2] * dy, ly = inv[1] * dx + inv[3] * dy; return [lx, -ly]; },
  };
}

// ── the PART IN THE BOARD (header 2) ──
/**
 * placedHeights(mesh, place, { pad, supports }) -> { W, H, cell, T (Float64Array: each node's height from the BOARD's top, mm, <= 0; -Infinity = no part), ox, oy (the
 * part's grid node (i, j) is node (i + ox, j + oy) here), frame (gridFrame(place.at)) }: the part's height map (reliefHeightGrid) placed `place.drop` below the board's
 * top (below 0: raised, its top cut flat at the surface), the hand-cut SUPPORTS (world Clipper regions) standing to the board's top inside them (even-odd per row of
 * nodes over every ring), the grid grown to hold every support and `pad` mm more all round (a bit's reach: nothing it would touch falls off the grid).
 */
export function placedHeights(mesh, place, { pad = 0, supports = null } = {}) {
  const g = reliefHeightGrid(mesh), c = g.cell, frame = gridFrame(place && place.at);
  const P = Math.ceil(Math.max(0, pad) / c) + 2;
  let i0 = 0, j0 = 0, i1 = g.W - 1, j1 = g.H - 1;
  const supRings = supports && supports.regions ? supports.regions.flatMap((r) => [r.outer, ...r.holes]).map((ring) => ring.map(([X, Y]) => { const [x, y] = frame.toPayload(X, Y); return [x / c + 0.5, y / c + 0.5]; })) : [];
  for (const ring of supRings) for (const [fi, fj] of ring) { i0 = Math.min(i0, Math.floor(fi)); i1 = Math.max(i1, Math.ceil(fi)); j0 = Math.min(j0, Math.floor(fj)); j1 = Math.max(j1, Math.ceil(fj)); }
  const ox = P - i0, oy = P - j0, W = i1 - i0 + 1 + 2 * P, H = j1 - j0 + 1 + 2 * P;
  const T = new Float64Array(W * H).fill(NEG), drop = Number(place && place.drop) || 0;
  for (let j = 0; j < g.H; j++) for (let i = 0; i < g.W; i++) { const h = g.h[j * g.W + i]; if (h !== NEG) T[(j + oy) * W + i + ox] = Math.min(0, h - g.zTop - drop); }
  for (let J = 0; J < H && supRings.length; J++) {
    const fj = J - oy, xs = [];
    for (const ring of supRings) for (let k = 0; k + 1 < ring.length; k++) {
      const [xa, ya] = ring[k], [xb, yb] = ring[k + 1];
      if ((ya > fj) !== (yb > fj)) xs.push(xa + ((fj - ya) * (xb - xa)) / (yb - ya));
    }
    xs.sort((p, q) => p - q);
    for (let s = 0; s + 1 < xs.length; s += 2) for (let I = Math.max(0, Math.ceil(xs[s] + ox)); I <= Math.min(W - 1, Math.floor(xs[s + 1] + ox)); I++) T[J * W + I] = 0;
  }
  return { W, H, cell: c, T, ox, oy, frame };
}

// ── the TOOL-CENTRE SURFACE (header 2 / 3), memoised per mesh ──
const SURFACES = new WeakMap(); // mesh -> Map(key -> surface) (the last RELIEF_CONTOUR.keepSurfaces)
/**
 * toolCentreSurface(mesh, place, { cutter, extra, supports }) -> { W, H, cell, C (Float64Array), ox, oy (the padding: grid node (i, j) is padded node (i + ox, j + oy)), frame, ms }
 *   place    { at (the part's placement, relief-frame.js), drop (its top below the board's top, mm; below 0 raised) }
 *   cutter   { shape, toolDia, angle, extra }; `extra` = mm of extra radius (the Offset + Smoothing's share: below 0 narrows by a flat erosion)
 *   supports { regions (world Clipper regions [{ outer, holes }], rings [[x, y], ...] closed), key } | null
 */
export function toolCentreSurface(mesh, place, { cutter, extra = 0, supports = null }) {
  const sup = supports && supports.regions && supports.regions.length ? supports : null;
  const key = JSON.stringify([place.drop || 0, sup ? place.at || null : null, sup ? sup.key : '', cutter.shape, cutter.toolDia, cutter.angle, cutter.extra ? [cutter.extra.taperAngle, cutter.extra.shankDia, cutter.extra.cornerRadius, cutter.extra.tipWidth] : null, extra]);
  let byKey = SURFACES.get(mesh);
  if (!byKey) { byKey = new Map(); SURFACES.set(mesh, byKey); }
  if (byKey.has(key)) { const s = byKey.get(key); byKey.delete(key); byKey.set(key, s); return s; }
  const t0 = now();
  const kern = bitKernel(cutter, extra, reliefHeightGrid(mesh).cell);
  const { W, H, cell: c, T, ox, oy, frame } = placedHeights(mesh, place, { pad: kern.reach + Math.max(0, -extra), supports: sup });
  const C = centreSurfaceOf(T, W, H, c, kern, extra);
  const out = { W, H, cell: c, C, ox, oy, frame, reach: kern.reach, kern, extra, kernelRows: kern.rows.length, ms: now() - t0 };
  byKey.set(key, out);
  while (byKey.size > RELIEF_CONTOUR.keepSurfaces) byKey.delete(byKey.keys().next().value);
  return out;
}

/** centreSurfaceOf(T, W, H, cell, kern, extra) -> C: THE tool-centre surface of a height field T (header 3): T dilated by the bit's kernel (bitKernel's), and with a
 *  negative `extra` (a negative Offset) the free region grown by it (C eroded by a flat disc). TASK 1154: the rest machining's stock is made the same way. */
export function centreSurfaceOf(T, W, H, c, kern, extra) {
  let C = dilateRows(T, W, H, kern.rows);
  if (extra < 0) {
    let lowest = 0;
    for (let i = 0; i < T.length; i++) if (T[i] !== NEG && T[i] < lowest) lowest = T[i];
    lowest -= 1e3;
    C = minDisc(C, W, H, -extra, c, lowest);
    for (let i = 0; i < C.length; i++) if (C[i] <= lowest) C[i] = NEG;
  }
  return C;
}

// ── lines ──
const signedArea = (pts) => { let a = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1]; return a / 2; };
/** reduceOneSided(loop, tol, safe, partLeft): ONE-SIDED Douglas-Peucker on a closed loop [[x, y], ...]: a dropped point lies within `tol` of its chord on the FREE side
 *  and within `safe` on the other (the part's: `partLeft` = the part is on the loop's left), so the reduced line never comes nearer the part than `safe`. */
export function reduceOneSided(pts, tol, safe, partLeft) {
  const n = pts.length;
  if (n <= 4) return pts;
  const keep = new Uint8Array(n);
  const worstOf = (a, b) => {
    const A = pts[a], B = pts[b % n], vx = B[0] - A[0], vy = B[1] - A[1], L = Math.hypot(vx, vy);
    let worst = 0, at = -1;
    for (let k = a + 1; k < b; k++) {
      const p = pts[k];
      let d, side;
      if (L < 1e-12) { d = Math.hypot(p[0] - A[0], p[1] - A[1]); side = 1; } else { const cr = (vx * (p[1] - A[1]) - vy * (p[0] - A[0])) / L; d = Math.abs(cr); side = cr > 0 ? 1 : -1; } // side 1 = left of the chord
      // the point left of the chord with the part on the left: the chord passes on its free side (fine up to tol); right of it: the chord is on the part's side of it
      const lim = (side > 0) === partLeft ? tol : safe;
      const e = d / lim;
      if (e > worst) { worst = e; at = k; }
    }
    return [worst, at];
  };
  let far = 0, fd = -1;
  for (let k = 1; k < n; k++) { const d = Math.hypot(pts[k][0] - pts[0][0], pts[k][1] - pts[0][1]); if (d > fd) { fd = d; far = k; } }
  keep[0] = 1; keep[far] = 1;
  const stack = [[0, far], [far, n]];
  while (stack.length) {
    const [a, b] = stack.pop();
    if (b - a < 2) continue;
    const [w, at] = worstOf(a, b);
    if (w > 1) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  const out = pts.filter((_, k) => keep[k]);
  return out.length >= 3 ? out : pts;
}
/** toFreeHalf(loop, field, W, cell, iso): a contour's points (gridContoursAt's, of `field` at `iso`) each moved onto the FREE half of its grid edge (in place; returns
 *  it) */
// a contour's points each on the FREE half of its grid edge (within half a cell of the edge's node where C <= iso: gridContoursAt interpolates linearly, and puts a
// point half way on a wall (its cliff rule) or next to an empty node; between two nodes C is only known to the half cell the surface was widened by)
export function toFreeHalf(L, C, W, c, iso) {
  for (const p of L) {
    const fx = p[0] / c + 0.5, fy = p[1] / c + 0.5, rx = Math.round(fx), ry = Math.round(fy);
    let a, b, t, horiz;
    if (Math.abs(fy - ry) < 1e-6) { horiz = true; a = ry * W + Math.floor(fx); b = a + 1; t = fx - Math.floor(fx); }
    else if (Math.abs(fx - rx) < 1e-6) { horiz = false; a = Math.floor(fy) * W + rx; b = a + W; t = fy - Math.floor(fy); }
    else continue;
    const freeB = !(C[b] > iso), freeA = !(C[a] > iso);
    if (freeA === freeB) continue;
    const tt = freeB ? Math.max(t, 0.5) : Math.min(t, 0.5);
    if (tt === t) continue;
    if (horiz) p[0] = (Math.floor(fx) + tt - 0.5) * c; else p[1] = (Math.floor(fy) + tt - 0.5) * c;
  }
  return L;
}
/**
 * worldLine(loop, { toWorld, partLeft, fitTol }) -> { polygon (world [{x,y}]), ring ({ segs } | null) }: a grid loop as the line WRITTEN: with a fit tolerance (Smoothing's
 * share), the loop reduced within RELIEF_CONTOUR.fitMm on its free side, in the world, fitted ONCE (level-smooth.js smoothRing: it stays within its share of the
 * tolerance of that line, never nearer the part than the loop by more than that: the one-sided grow the caller gave it keeps the margin); its curves are the file's path,
 * its POLYGON (what Prepare, the 3D Review, the footprints read) the curves' samples reduced within RELIEF_CONTOUR.drawMm on the free side (the world frame turns the grid's
 * way round: the part on the other side). Without one: the loop reduced within STL_SLICE.simplifyMm on its free side. `partLeft` = the part on the loop's left (the grid's).
 */
export function worldLine(L, { toWorld, partLeft, fitTol = 0 }) {
  if (fitTol > 0) {
    const w = toWorld(reduceOneSided(L, RELIEF_CONTOUR.fitMm, RELIEF_CONTOUR.safeMm, partLeft)).map((p) => [p.x, p.y]);
    const ring = smoothRing([...w, w[0]], fitTol);
    if (ring) return { polygon: reduceOneSided(ring.poly.slice(0, -1), RELIEF_CONTOUR.drawMm, RELIEF_CONTOUR.safeMm, !partLeft).map(([x, y]) => ({ x, y })), ring: { segs: ring.segs } };
  }
  return { polygon: toWorld(reduceOneSided(L, STL_SLICE.simplifyMm, RELIEF_CONTOUR.safeMm, partLeft)), ring: null };
}
// TASK 1154 (moved here from relief-rough.js, task 1143's: the relief Roughing's loops and the relief Contour's rest machining write OPEN pieces of a loop)
export const segDist2 = (px, py, ax, ay, bx, by) => { const vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy; let t = L2 > 1e-18 ? ((px - ax) * vx + (py - ay) * vy) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const dx = px - ax - t * vx, dy = py - ay - t * vy; return dx * dx + dy * dy; };
// the nodes within `rad` of the segment a-b (grid local frame: node (i, j) at ((i - 0.5) c, (j - 0.5) c)) for which `fn(p)` says yes: does one exist?
function nodeNear(a, b, rad, W, H, c, fn) {
  const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - rad) / c + 0.5)), i1 = Math.min(W - 1, Math.ceil((Math.max(a[0], b[0]) + rad) / c + 0.5));
  const j0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - rad) / c + 0.5)), j1 = Math.min(H - 1, Math.ceil((Math.max(a[1], b[1]) + rad) / c + 0.5));
  const r2 = rad * rad + 1e-12;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const p = j * W + i; if (fn(p) && segDist2((i - 0.5) * c, (j - 0.5) * c, a[0], a[1], b[0], b[1]) <= r2) return true; }
  return false;
}
/** reduceOneSidedOpen(pts, tol, safe, partLeft): relief-contour.js reduceOneSided's rule on an OPEN line (its two ends kept): a dropped point lies within `tol` of
 *  its chord on the free side and within `safe` on the part's (`partLeft` = the part on the line's left). */
export function reduceOneSidedOpen(pts, tol, safe, partLeft) {
  const n = pts.length;
  if (n <= 2) return pts;
  const keep = new Uint8Array(n); keep[0] = 1; keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    if (b - a < 2) continue;
    const A = pts[a], B = pts[b], vx = B[0] - A[0], vy = B[1] - A[1], L = Math.hypot(vx, vy);
    let worst = 0, at = -1;
    for (let k = a + 1; k < b; k++) {
      const p = pts[k];
      let d, side;
      if (L < 1e-12) { d = Math.hypot(p[0] - A[0], p[1] - A[1]); side = 1; } else { const cr = (vx * (p[1] - A[1]) - vy * (p[0] - A[0])) / L; d = Math.abs(cr); side = cr > 0 ? 1 : -1; }
      const e = d / ((side > 0) === partLeft ? tol : safe);
      if (e > worst) { worst = e; at = k; }
    }
    if (worst > 1) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return pts.filter((_, k) => keep[k]);
}
/**
 * levelLines(loop, { thin, gap, W, H, c }) -> [{ pts, closed }]: the pieces of one contour loop (the grid's local frame, the part on its left) to WRITE (header 4):
 * its segments passing within a cell of a node `thin(p)` accepts, a gap no longer than `gap` (mm) between two such runs written with them; the whole loop when
 * every segment is (closed), else open runs; each reduced one-sided within c/2.
 */
export function levelLines(L, { thin, gap, W, H, c, reduce = true }) {
  const m = L.length;
  // TASK 1154: reduce false = the pieces as they are on the grid (the relief Contour reduces its own lines, worldLine)
  const red = reduce ? (P) => reduceOneSided(P, c / 2, 0.001, true) : (P) => P, redOpen = reduce ? (P) => reduceOneSidedOpen(P, c / 2, 0.001, true) : (P) => P;
  if (m < 2) return [];
  const use = new Uint8Array(m); // segment s = L[s] -> L[s + 1 mod m]
  let any = false, all = true;
  for (let s = 0; s < m; s++) { use[s] = nodeNear(L[s], L[(s + 1) % m], c, W, H, c, thin) ? 1 : 0; if (use[s]) any = true; else all = false; }
  if (!any) return [];
  if (all) return [{ pts: red(L), closed: true }];
  // bridge the short gaps (circular): a run of unused segments no longer than `gap` between two used ones
  const len = (s) => Math.hypot(L[(s + 1) % m][0] - L[s][0], L[(s + 1) % m][1] - L[s][1]);
  const runStart = () => { let st = 0; while (!(use[st] && !use[(st + m - 1) % m])) st++; return st; }; // a used segment after an unused one
  let st = runStart();
  for (let q = 0; q < m;) {
    const s = (st + q) % m;
    if (use[s]) { q++; continue; }
    let l = 0, k = 0;
    while (!use[(s + k) % m]) { l += len((s + k) % m); k++; }
    if (l <= gap) for (let u = 0; u < k; u++) use[(s + u) % m] = 1;
    q += k;
  }
  if (use.every(Boolean)) return [{ pts: red(L), closed: true }];
  st = runStart();
  const out = [];
  let cur = null;
  for (let q = 0; q < m; q++) {
    const s = (st + q) % m;
    if (use[s]) { if (!cur) cur = [L[s]]; cur.push(L[(s + 1) % m]); } else if (cur) { out.push({ pts: redOpen(cur), closed: false }); cur = null; }
  }
  if (cur) out.push({ pts: redOpen(cur), closed: false });
  return out;
}

/** sameLoop(A, B, tol): THE rule of the same outline on the grid's loops (below) */
// the same loop (THE rule of the same outline, on the grid's loops: one crossed edge each, so a loop of a wall is the same points at every height it spans)
export function sameLoop(A, B, tol) {
  if (A.length !== B.length) return false;
  for (let i = 0; i < A.length; i++) if (Math.abs(A[i][0] - B[i][0]) > tol || Math.abs(A[i][1] - B[i][1]) > tol) return false;
  return true;
}

// a node index set as buckets (for "a loop passing within r of one of them")
function nodeBuckets(nodes, W, cell, r) {
  const B = Math.max(1, Math.ceil(r / cell)), map = new Map();
  for (const p of nodes) { const i = p % W, j = (p - i) / W, k = Math.floor(i / B) * 1048576 + Math.floor(j / B); let l = map.get(k); if (!l) map.set(k, (l = [])); l.push(p); }
  return { B, map, W, cell, r };
}
function loopNear(loop, nb) {
  const { B, map, W, cell, r } = nb, r2 = (r / cell) ** 2;
  for (const [x, y] of loop) {
    const fi = x / cell + 0.5, fj = y / cell + 0.5, bi = Math.floor(fi / B), bj = Math.floor(fj / B);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      const l = map.get((bi + di) * 1048576 + bj + dj);
      if (l) for (const p of l) { const i = p % W, j = (p - i) / W; if ((i - fi) ** 2 + (j - fj) ** 2 <= r2) return true; }
    }
  }
  return false;
}

/** distanceTransform(mask, W, H) -> Float64Array: each node's SQUARED distance (in nodes^2) to the nearest node of the mask that is 0 (Felzenszwalb-Huttenlocher, exact,
 *  O(N)); a mask with no 0 node gives 1e10 + ... (more than any distance on the grid). */
export function distanceTransform(mask, W, H) {
  const BIG = 1e10, d = new Float64Array(W * H); // (more than any squared distance on a grid, and BIG + q^2 exact)
  for (let i = 0; i < d.length; i++) d[i] = mask[i] ? BIG : 0;
  const n = Math.max(W, H), f = new Float64Array(n), g = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  // one 1-D pass over f[0 .. len) into g (TASK 1143: direct indexing, no closures: the same operations, the same numbers)
  const pass = (len) => {
    let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let q = 1; q < len; q++) {
      let s;
      for (;;) { const p = v[k]; s = ((f[q] + q * q) - (f[p] + p * p)) / (2 * q - 2 * p); if (s <= z[k] && k > 0) k--; else break; }
      if (s <= z[k]) { v[0] = q; z[0] = -Infinity; z[1] = Infinity; k = 0; continue; }
      k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
    }
    k = 0;
    for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; const p = v[k]; g[q] = (q - p) * (q - p) + f[p]; }
  };
  for (let j = 0; j < H; j++) { const o = j * W; for (let i = 0; i < W; i++) f[i] = d[o + i]; pass(W); for (let i = 0; i < W; i++) d[o + i] = g[i]; }
  for (let i = 0; i < W; i++) { for (let j = 0; j < H; j++) f[j] = d[j * W + i]; pass(H); for (let j = 0; j < H; j++) d[j * W + i] = g[j]; }
  return d;
}

const RESULTS = new WeakMap(); // surface -> Map(key -> result)
/**
 * reliefContour(mesh, place, { depths, leftover, stepover, resolution, smoothing, cutter, offset, supports, top }) — THE relief Contour (header):
 *   depths     the levels (base mm below the board's top, shallow to deep: stepped-cut.js depthList); each is put on the file's depth grid (`resolution`, fileDepthStepMm),
 *              the deepest never deeper than it was
 *   leftover   Adaptive heights' Leftover (mm; 0 = off: the levels alone, no fill); stepover = its fill stepover (contourStepover)
 *   grid       TASK 1154: the depths (base mm, shallow to deep) its fill's heights may take: every Minimum step from the part's top (stepped-cut.js); null = every file depth
 *   smoothing  the Contour's Smoothing (mm, 0 = off: the lines reduced instead); cutter { shape, toolDia, angle, extra }; offset = its Offset (mm)
 *   supports   { regions, key } (the Roughings' hand-cut supports) | null; top = the part's top below the board's top (no height at or above it is cut)
 *   rest       TASK 1154: REST MACHINING ("Only cut what is left") | null: { stockAt(X, Y) (the board as the operations above leave it: #core/rest-stock.js, a world point's
 *              carved height, <= 0), key (its signature), ignore (mm: the stock thinner than this is left) }: A = that stock's tool-centre surface (centreSurfaceOf, this bit);
 *              where A stands above this Contour's C by more than `ignore` there is work (the bit there would take more than that off), that region OPENED by max(ignore,
 *              a cell) (no specks) and GROWN by the bit's reach; only the pieces of its lines inside it are written (a whole loop: closed; else OPEN pieces: `closed`
 *              false, written as On line lines as the relief Roughing's loops), and the fill serves only nodes inside it
 * -> { steps: [{ depth, loops: [{ polygon, ring, outer, fill, kind ('level' | 'extra' | 'flat' | 'ring') }] }] shallow to deep, counts, ms }
 */
export function reliefContour(mesh, place, { depths, leftover = 0, stepover = 0, adaptive = true, grid = null, resolution = fileDepthStepMm('mm'), smoothing = 0, cutter, offset = 0, supports = null, top = 0, rest = null }) {
  const t0 = now();
  const tol = Number(smoothing) > 0 ? Number(smoothing) : 0, grow = tol * LEVEL_SMOOTH.contourGrowShare;
  // + HALF A CELL (the lines' safety, header 4): a point within half a cell of a node the bit so widened may stand at is a point the bit itself may stand at (anywhere
  // between the nodes, whatever the part does there: g never decreases), and every point of a line is put within half a cell of its edge's free node (toFreeHalf)
  const S = toolCentreSurface(mesh, place, { cutter, extra: (Number(offset) || 0) + grow + reliefHeightGrid(mesh).cell / 2, supports });
  const key = JSON.stringify([depths, leftover, stepover, Boolean(adaptive), grid, resolution, tol, top, rest ? [rest.key, rest.ignore] : null]);
  let byKey = RESULTS.get(S);
  if (!byKey) { byKey = new Map(); RESULTS.set(S, byKey); }
  if (byKey.has(key)) return byKey.get(key);
  const { W, H, cell: c, C, ox, oy, frame } = S, N = W * H, delta = Number(resolution) > 0 ? Number(resolution) : fileDepthStepMm('mm');
  const tTop = Number(top) > 0 ? Number(top) : 0;
  // the levels on the file's grid (integers: depth / delta), shallow to deep, the deepest never deeper than asked
  const D = depths.length ? depths[depths.length - 1] : 0;
  const kD = Math.floor(D / delta + 1e-9);
  const levelK = [...new Set(depths.map((d) => Math.min(kD, Math.round(d / delta))).filter((k) => k * delta > tTop + 1e-9 && k > 0))].sort((a, b) => a - b);
  const counts = { levels: levelK.length, extraHeights: 0, flatPatches: 0, ringLoops: 0, levelLoops: 0, extraLoops: 0, flatLoops: 0, merged: 0, surfaceMs: Math.round(S.ms) };
  // TASK 1154: REST MACHINING: the nodes where there is work (header: rest)
  let mask = null;
  if (rest) {
    const t3 = now(), Sg = new Float64Array(N), ig = Math.max(0, Number(rest.ignore) || 0);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const w = frame.toWorld((i - 0.5 - ox) * c, (j - 0.5 - oy) * c); Sg[j * W + i] = Math.min(0, rest.stockAt(w.x, w.y)); }
    // the wood that COUNTS: stock standing more than `ignore` above the part grown SIDEWAYS by the slack every relief pass keeps off it (a cell: its own half a cell and
    // the free half of its grid edge; its one-sided reduction; its Smoothing's tolerance): wood within that slack of the part is the part's for every relief Contour,
    // wood in a groove wider than it is not. Its tool-centre surface A (this bit, centreSurfaceOf); there is work where A stands above this Contour's C (the bit at
    // its own target meets counted wood)
    const slack = c + STL_SLICE.simplifyMm + tol;
    const Tg = maxDisc(placedHeights(mesh, place, { pad: S.reach + Math.max(0, -S.extra), supports: supports && supports.regions && supports.regions.length ? supports : null }).T, W, H, slack, c);
    const Se = new Float64Array(N);
    for (let p = 0; p < N; p++) Se[p] = Sg[p] > (Tg[p] === NEG ? -Infinity : Tg[p]) + ig ? Sg[p] : NEG;
    const A = centreSurfaceOf(Se, W, H, c, S.kern, S.extra);
    const work = new Float64Array(N);
    for (let p = 0; p < N; p++) work[p] = A[p] !== NEG && A[p] > (C[p] === NEG ? -Infinity : C[p]) + 1e-6 ? 1 : 0;
    const ro = Math.max(ig, c), inv = new Float64Array(N);
    for (let p = 0; p < N; p++) inv[p] = 1 - work[p];
    const eroded = maxDisc(inv, W, H, ro, c);
    for (let p = 0; p < N; p++) eroded[p] = 1 - eroded[p];
    const grown = maxDisc(eroded, W, H, ro + S.reach, c);
    mask = new Uint8Array(N);
    let n = 0;
    for (let p = 0; p < N; p++) if (grown[p] > 0.5) { mask[p] = 1; n++; }
    counts.rest = { ignore: ig, share: Math.round((1000 * n) / N) / 1000, ms: Math.round(now() - t3) };
  }
  const heights = new Map(); // k -> { kind set, nodes (a served node list, for the loops near them) }
  for (const k of levelK) heights.set(k, { level: true, nodes: [] });
  const rings = []; // [{ k, fill, loop (padded frame), group (its patch band) }]
  const groupOf = new Int32Array(N).fill(-1); // TASK 1154: each flat / gentle patch band's nodes (the ring JOINING's ground)
  let groups = 0;
  const h = Number(leftover) > 0 ? Number(leftover) : 0, s = Number(stepover) > 0 ? Number(stepover) : 0;
  if (h > 0 && s > 0 && levelK.length) {
    const t1 = now();
    // TASK 1154: the heights the fill may take (in depth units, ascending): the Minimum step's grid less its heights closer than its step to a level; none: every file
    // depth (candAt(k) = the deepest allowed height at or above depth k, -1 none)
    let candAt = (k) => k;
    if (Array.isArray(grid) && grid.length) {
      const gap = grid.length > 1 ? grid[1] - grid[0] : 0, near = gap / delta - 1e-6;
      const cand = [...new Set(grid.map((d) => Math.min(kD, Math.round(d / delta))))].filter((k) => k * delta > tTop + 1e-9 && k > 0 && !levelK.some((L) => Math.abs(L - k) < near && L !== k)).sort((a, b) => a - b);
      candAt = (k) => { let a = 0, b = cand.length; while (a < b) { const m = (a + b) >> 1; if (cand[m] <= k) a = m + 1; else b = m; } return a ? cand[a - 1] : -1; };
    }
    counts.grid = Array.isArray(grid) ? grid.length : 0;
    const lowest = -(kD * delta) - 1e3;
    const Cmin = minDisc(C, W, H, s / 2, c, lowest), Cmax = maxDisc(C, W, H, s / 2, c);
    const zBottom = -kD * delta, zTopCut = -tTop - delta, kTop = Math.floor(tTop / delta + 1e-9); // a node is served between the deepest level and the part's top
    const iv = []; // unserved: [node, kLo, kHi]
    const flat = new Uint8Array(N);
    for (let p = 0; p < N; p++) {
      const cp = C[p];
      if (cp === NEG || cp <= zBottom + RELIEF_CONTOUR.sameMm || cp > zTopCut || (mask && !mask[p])) continue; // TASK 1154: rest: only where there is work
      // a line at height z (its loop: C = z + sameMm) passes within half a stepover when a node there is free (C <= z + sameMm) and one is not (C > z + sameMm)
      const lo = Cmin[p] - RELIEF_CONTOUR.sameMm, hi = Math.min(Cmax[p] - 2 * RELIEF_CONTOUR.sameMm, cp + delta);
      const kLo = Math.max(kTop + 1, Math.ceil(-hi / delta - 1e-9)), kHi = Math.min(kD, Math.floor(-lo / delta + 1e-9)); // in depth units (deeper = larger k), never above the part's top nor below the deepest level
      // a level in [kLo, kHi] (levelK sorted ascending): the first level >= kLo
      let a = 0, b = levelK.length;
      while (a < b) { const m = (a + b) >> 1; if (levelK[m] < kLo) a = m + 1; else b = m; }
      if (a < levelK.length && levelK[a] <= kHi) continue;
      if (kLo > kHi) { flat[p] = 1; continue; } // truly FLAT ground (no file depth serves it): rings at its own height (Fusion's flat area detection)
      if (adaptive) {
        const kc = candAt(kHi); // TASK 1154: the deepest grid height in the interval
        if (kc >= kLo) iv.push(p, kLo, kc); // none: GENTLE ground for the Minimum step's grid: no height of it serves the node: it keeps what the heights round it leave (no ring: Fusion's contour)
      }
    }
    // the GREEDY STABBING (the fewest points hitting every interval: intervals by their right end, each new point the right end of the first one not hit): in depth
    // units an interval is [kLo, kHi], sorted by kHi; a chosen depth k serves every later interval with kLo <= k (they all reach at least k: sorted)
    const M = iv.length / 3, order = new Int32Array(M);
    for (let i = 0; i < M; i++) order[i] = i;
    order.sort((x, y) => iv[3 * x + 2] - iv[3 * y + 2]);
    let chosen = -Infinity, cur = null;
    for (let q = 0; q < M; q++) {
      const i = order[q], p = iv[3 * i], kLo = iv[3 * i + 1], kHi = iv[3 * i + 2];
      if (kLo > chosen) { chosen = kHi; cur = heights.get(chosen); if (!cur) { cur = { level: false, nodes: [] }; heights.set(chosen, cur); counts.extraHeights++; } cur.extra = true; }
      cur.nodes.push(p);
    }
    // the FLAT patches: connected (4) flat nodes, split in bands of h, each cut at the file depth at or above its highest C: its loops there near it, and rings inside it
    const label = new Int32Array(N).fill(-1), queue = new Int32Array(N);
    let nl = 0;
    for (let p0 = 0; p0 < N; p0++) {
      if (!flat[p0] || label[p0] >= 0) continue;
      let qh = 0, qt = 0; queue[qt++] = p0; label[p0] = nl;
      const comp = [];
      while (qh < qt) {
        const p = queue[qh++]; comp.push(p);
        const i = p % W;
        for (const q of [p - 1, p + 1, p - W, p + W]) { if (q < 0 || q >= N || (q === p - 1 && i === 0) || (q === p + 1 && i === W - 1)) continue; if (flat[q] && label[q] < 0) { label[q] = nl; queue[qt++] = q; } }
      }
      nl++;
      let mn = Infinity;
      for (const p of comp) mn = Math.min(mn, C[p]);
      const bands = new Map();
      for (const p of comp) { const bnd = Math.floor((C[p] - mn) / h); let l = bands.get(bnd); if (!l) bands.set(bnd, (l = [])); l.push(p); }
      for (const nodes of bands.values()) {
        const group = groups++;
        for (const p of nodes) groupOf[p] = group;
        let mx = -Infinity;
        for (const p of nodes) mx = Math.max(mx, C[p]);
        const k = Math.floor(-mx / delta + 1e-9); // the file depth at or above the highest C (k delta <= -mx)
        if (k * delta <= tTop + 1e-9 || k <= 0) continue;
        counts.flatPatches++;
        let e = heights.get(k);
        if (!e) { e = { level: false, nodes: [] }; heights.set(k, e); }
        e.flat = true;
        for (const p of nodes) e.nodes.push(p);
        // rings: the patch's own distance to its edge, contoured at one cell (its edge nodes) + i stepovers, inside it (every ring point between patch nodes)
        let bi0 = W, bj0 = H, bi1 = 0, bj1 = 0;
        for (const p of nodes) { const i = p % W, j = (p - i) / W; bi0 = Math.min(bi0, i); bi1 = Math.max(bi1, i); bj0 = Math.min(bj0, j); bj1 = Math.max(bj1, j); }
        const sw = bi1 - bi0 + 3, sh = bj1 - bj0 + 3, mask = new Uint8Array(sw * sh);
        for (const p of nodes) { const i = p % W, j = (p - i) / W; mask[(j - bj0 + 1) * sw + i - bi0 + 1] = 1; }
        const d2 = distanceTransform(mask, sw, sh);
        let maxD = 0;
        const Dg = new Float64Array(sw * sh);
        for (let q = 0; q < Dg.length; q++) { Dg[q] = Math.sqrt(d2[q]) * c; if (Dg[q] > maxD) maxD = Dg[q]; }
        if (maxD < c) continue;
        const isos = [];
        for (let r = 0; c + r * s <= maxD + s / 2 + 1e-9; r++) isos.push(c + r * s);
        // a ring at distance v reaches every node of distance v to v + s / 2 within half a stepover (down the distance, it falls one for one); a node beyond that is
        // reached by the next ring only when one comes within half a stepover of it (the distance there reaches it: Dmax). Where two edges' rings meet (a ridge of the
        // distance) neither may: such nodes get RIDGE rings, the fewest distances (greedy stabbing again) each in [D - s / 2, D] of the nodes it serves
        const Dmax = maxDisc(Dg, sw, sh, s / 2, c), ridge = [];
        for (let q = 0; q < Dg.length; q++) {
          if (!mask[q]) continue;
          const D0 = Dg[q], r = Math.max(0, Math.floor((D0 - c) / s + 1e-9)), v = c + r * s;
          if (D0 - v <= s / 2 + 1e-9 || Dmax[q] >= v + s - 1e-9) continue;
          ridge.push(q);
        }
        ridge.sort((a, b2) => Dg[a] - Dg[b2]);
        const extraIso = [], served = [];
        let w = -Infinity;
        for (const q of ridge) { if (Dg[q] - s / 2 > w) { w = Dg[q] - 1e-6; extraIso.push(w); served.push([]); } served[served.length - 1].push(q); }
        const all = [...isos.map((v) => ({ v, nodes: null })), ...extraIso.map((v, i) => ({ v, nodes: served[i] }))].sort((a, b2) => a.v - b2.v);
        const lv = gridContoursAt({ W: sw, H: sh, h: Dg, cell: c }, all.map((x) => x.v - 1e-9));
        const dx = (bi0 - 1) * c, dy = (bj0 - 1) * c; // the sub-grid's node (I, J) is the padded node (I + bi0 - 1, J + bj0 - 1)
        lv.forEach((loops, r) => {
          const nb = all[r].nodes ? nodeBuckets(all[r].nodes, sw, c, s / 2 + c) : null;
          for (const L of loops) if (Math.abs(signedArea(L)) >= STL_SLICE.sliverMm2 && (!nb || loopNear(L, nb))) rings.push({ k, fill: r + 1, group, loop: L.map(([x, y]) => [x + dx, y + dy]) });
        });
      }
    }
    counts.fillMs = Math.round(now() - t1);
  }
  // every height's loops (one pass over the grid for all of them)
  const ks = [...heights.keys()].sort((a, b) => a - b); // shallow to deep
  const isos = ks.map((k) => -k * delta + RELIEF_CONTOUR.sameMm);
  // the lines in the world: smoothed once per loop (Smoothing), else reduced one-sided
  const fitTol = tol - grow;
  const toWorld = (L) => L.map(([x, y]) => frame.toWorld(x - ox * c, y - oy * c));
  const line = (L, partLeft, smooth = true) => worldLine(L, { toWorld, partLeft, fitTol: smooth ? fitTol : 0 });
  // TASK 1154: a loop as WRITTEN: whole (closed), or with rest machining its pieces where there is work (levelLines: a whole loop inside closed, else open pieces, a gap
  // no longer than the bit's reach bridged); an open piece reduced one-sided (its part on the same side as the loop's) and written as it is (no smoothing: it has no curve fit)
  const pieces = (L, partLeft, smooth = true) => (!mask ? [{ ...line(L, partLeft, smooth), closed: true }]
    : levelLines(L, { thin: (p) => mask[p] === 1, gap: S.reach, W, H, c, reduce: false }).map((pc) => (pc.closed ? { ...line(pc.pts, partLeft, smooth), closed: true }
      : { polygon: toWorld(reduceOneSidedOpen(pc.pts, STL_SLICE.simplifyMm, RELIEF_CONTOUR.safeMm, partLeft)), ring: null, closed: false })));
  const steps = [], stepOf = new Map();
  const emit = (i, all, written) => {
    const k = ks[i], e = heights.get(k), loops = [];
    all.forEach((L, j) => {
      if (!written[j]) return;
      const outer = signedArea(L) > 0, kind = e.level ? 'level' : e.extra ? 'extra' : 'flat';
      for (const pc of pieces(L, true)) { counts[kind === 'level' ? 'levelLoops' : kind === 'extra' ? 'extraLoops' : 'flatLoops']++; loops.push({ ...pc, outer: outer && pc.closed, fill: 0, kind }); }
    });
    const st = { depth: Math.round(k * delta * 1e9) / 1e9, loops };
    stepOf.set(k, st);
    steps.push(st);
  };
  // the heights in BATCHES (RELIEF_CONTOUR.batch at a time: the loops of every height at once are hundreds of megabytes on a big part), each height's loops: a level writes
  // all; an extra / flat height those within half a stepover (+ a cell) of a node it serves; THE SAME OUTLINE ONCE: a written loop the next deeper height has too
  // (compared with its run's first) is written there instead (so a height is written once the next one is known)
  let prev = null; // { i, all, written, refs }
  let contourMs = 0;
  for (let b0 = 0; b0 < ks.length; b0 += RELIEF_CONTOUR.batch) {
    const b1 = Math.min(ks.length, b0 + RELIEF_CONTOUR.batch), t2 = now();
    const batch = gridContoursAt({ W, H, h: C, cell: c }, isos.slice(b0, b1), { cliff: STL_SLICE.cliffMm }).map((loops, q) => loops.map((L) => toFreeHalf(L, C, W, c, isos[b0 + q])));
    contourMs += now() - t2;
    for (let i = b0; i < b1; i++) {
      const all = batch[i - b0], e = heights.get(ks[i]);
      let written;
      if (e.level) written = all.map(() => true);
      else { const nb = nodeBuckets(e.nodes, W, c, s / 2 + c); written = all.map((L) => loopNear(L, nb)); }
      const refs = all.map(() => null);
      if (prev) {
        const byLen = new Map();
        all.forEach((L, j) => { let l = byLen.get(L.length); if (!l) byLen.set(L.length, (l = [])); l.push(j); });
        prev.all.forEach((L, j) => {
          if (!prev.written[j]) return;
          const ref = prev.refs[j] || L, cand = byLen.get(L.length);
          if (!cand) return;
          for (const q of cand) if (sameLoop(ref, all[q], RELIEF_CONTOUR.sameLoopMm)) { prev.written[j] = false; written[q] = true; refs[q] = ref; counts.merged++; return; }
        });
        emit(prev.i, prev.all, prev.written);
      }
      prev = { i, all, written, refs };
    }
  }
  if (prev) emit(prev.i, prev.all, prev.written);
  counts.contourMs = Math.round(contourMs);
  // TASK 1154 STEP 5 (owner: thousands of passes, "crazy"): FEWER STARTS. A patch band's rings (one height, one stepover apart, from its edge inward) are JOINED into one
  // pass where the join is SAFE: ring f is walked whole and back to the point it was entered at, the link goes straight to the nearest point of ring f + 1, no longer than RELIEF_CONTOUR.joinShare
  // stepovers, every point of it over a node of the SAME band (the bit at that height is never below its C there: it never enters the model; and that strip lies between
  // two rings a stepover apart: ground those rings cut). Exactly one ring of fill f + 1 may take the link (a split patch's rings stay passes of their own). The joined pass
  // is OPEN (it ends inside its last ring). With rest machining (`rest`) the rings are pieces: not joined.
  const ringLine = (L) => line(L, false, false).polygon;
  const safeLink = (a, b, g) => {
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (c / 2)));
    for (let q = 0; q <= n; q++) { const [x, y] = frame.toPayload(a.x + ((b.x - a.x) * q) / n, a.y + ((b.y - a.y) * q) / n); const i = Math.round(x / c + 0.5 + ox), j = Math.round(y / c + 0.5 + oy); if (i < 0 || j < 0 || i >= W || j >= H || groupOf[j * W + i] !== g) return false; }
    return true;
  };
  const byGroup = new Map();
  for (const r of rings) { let l = byGroup.get(r.group); if (!l) byGroup.set(r.group, (l = [])); l.push(r); }
  for (const list of byGroup.values()) {
    const st = stepOf.get(list[0].k);
    if (mask) { for (const r of list) for (const pc of pieces(r.loop, false, false)) { st.loops.push({ ...pc, ring: null, outer: false, fill: r.fill, kind: 'ring' }); counts.ringLoops++; } continue; }
    const polys = list.map((r) => ({ r, poly: ringLine(r.loop), used: false }));
    polys.sort((a, b) => a.r.fill - b.r.fill);
    for (const head of polys) {
      if (head.used) continue;
      head.used = true;
      let path = [...head.poly, head.poly[0]], at = head.poly[0], fill = head.r.fill, n = 1;
      for (;;) {
        const next = polys.filter((q) => !q.used && q.r.fill === fill + 1);
        let best = null;
        for (const q of next) { let d = Infinity, k0 = 0; q.poly.forEach((p, k) => { const e = Math.hypot(p.x - at.x, p.y - at.y); if (e < d) { d = e; k0 = k; } }); if (d <= RELIEF_CONTOUR.joinShare * s && safeLink(at, q.poly[k0], head.r.group) && (!best || d < best.d)) best = { q, d, k0 }; }
        if (!best || next.filter((q) => q !== best.q).some((q) => q.poly.some((p) => Math.hypot(p.x - at.x, p.y - at.y) <= RELIEF_CONTOUR.joinShare * s))) break; // (two rings could take it: a split patch, no join)
        best.q.used = true;
        const P = best.q.poly, k0 = best.k0;
        path = [...path, ...P.slice(k0), ...P.slice(0, k0), P[k0]];
        at = P[k0]; fill++; n++;
      }
      st.loops.push(n > 1 ? { polygon: path, ring: null, closed: false, outer: false, fill: head.r.fill, kind: 'ring' } : { polygon: head.poly, ring: null, closed: true, outer: false, fill: head.r.fill, kind: 'ring' });
      counts.ringLoops += n; if (n > 1) counts.ringsJoined = (counts.ringsJoined || 0) + n - 1;
    }
  }
  for (const st of steps) st.loops.sort((a, b) => a.fill - b.fill);
  const out = { steps: steps.filter((st) => st.loops.length), counts, ms: Math.round(now() - t0) };
  byKey.set(key, out);
  return out;
}
