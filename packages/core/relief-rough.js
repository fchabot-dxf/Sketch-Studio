// packages/core/relief-rough.js — TASK 1143 (owner 2026-12-06: his Roughing on a relief takes 30+ s on the phone, the Green Man at 183 mm 13.7 s in node with the
// polygon engine, "there must be a way to calculate that's faster"; task 1145 found a REAL defect: a spot whose own level's piece was dropped (narrower than the
// Origin's room, a sliver, the Min terrace width) was left at the FULL board height: a 2.3 x 1.9 mm post, 11.3 mm of wood above the model): a relief ROUGHING
// computed on the part's HEIGHT GRID (task 1138's pieces, #core/relief-contour.js), not from per-level polygon booleans. PURE (no DOM), typed arrays.
//
// THE NUMBERS: r the bit's radius, m + o what the Origin keeps the bit's centre back from a pocket's line beyond r (its automatic offset, a quarter bit, LEVELS
// .pocketKeepBackBits, + the user's Offset): rho = r + m + o; a the SIDE allowance (TASK 1154: the Stock to leave on the sides, SIGNED: the wood left on every wall
// for the Contour, ONE RADIUS added to the material's reach; below 0 the part SHRUNK by -a first, a flat-disc erosion); the FLOOR (TASK 1154: the Stock to leave on the
// floor) is ONE LIFT of the model, applied to every level: the part placed that much higher (#core/stepped-cut.js liftedRec: `place.drop` less it); c the grid's cell (the mesh's, pooled: RELIEF_ROUGH.maxNodes); b the pooling's own half diagonal (a fine node
// lies that far from its pooled node at most); kap = c sqrt(2) / 2 + b, the grid's own slack (a point of a line or an outline within kap of its node); the levels
// d_1 < ... < d_n (stepped-cut.js depthList: the facing level at the part's top, then every step, then the depth).
//
// THE ENGINE (reliefRoughing):
//  1. THE GRID: the part's height map (reliefHeightGrid: the slicer's own grid) placed in the board (place.drop below its top; above 0 raised, cut flat at the
//     surface), every node T = its height from the board's top (<= 0; -Infinity = no part), on a grid that covers the WORK AREA (roughingWorkArea: the boundary
//     grown by its rule) and the bit's reach round it; MAX-POOLED f x f (the highest of each block: never lower than the part) so its cell is never finer than
//     RELIEF_ROUGH.cellMm and it holds at most RELIEF_ROUGH.maxNodes nodes (roughHeights, poolOf). The hand-cut SUPPORTS stand to the board's top inside their regions (T = 0); the Shaper-cut ones too for every
//     pass but their own (step 8).
//  2. TWO SURFACES of the part grown by FLAT DISCS (discMax: the exact flat-disc max, row by row; equal to relief-contour.js dilateBrute's stamp):
//     Cp = T dilated by a + g (the POCKET's surface: a level's pocket may reach a point where Cp <= -d; g = Smoothing's one-sided share, LEVEL_SMOOTH.contourGrowShare
//     of its tolerance, as the relief Contour's: 0 without Smoothing); C = T dilated by R = rho + a + mu (the CENTRE surface: the bit's centre may stand at a node at
//     depth d when C <= -d: the ORIGIN's own pocket rule, the part grown by the allowance at least rho off it; mu = max(0, kap - (m + o)) keeps a loop's bit off the
//     part + allowance even when the Origin's keep-back past the bit is less than the grid's slack: 0 for every bit from 1/16 in). The work area enters after the
//     dilations: Cp = OUT outside the work area shrunk by c/2 (a pocket never past it), C = OUT outside it shrunk by rho + mu (rasterised: maskOfRegions).
//  3. THE LEVEL MAP kc(p) = the number of levels whose depth C(p) reaches (the levels reaching a node are always a prefix: levelMap). The TERRACE Z_k = { kc = k }:
//     the nodes where the bit's centre stands at d_k and at no deeper level; a level no node is in writes nothing (a vertical wall is cut once, at its foot).
//     Every node of every terrace is cut at its level, by a loop or a pocket: NO node is ever dropped (THE POST of task 1145: a spot its own level could not cut
//     is cut by the deepest level whose centre reaches it, whatever its width).
//  4. LOOPS (the owner's rule, turns 4785-4786: "if its loop just clears the material anyway it doesn't need a pocket"), the levels DEEPEST FIRST: where a terrace
//     is a THIN band, ONE pass
//     of the bit along its centreline removes everything a pocket over it would. The band's CENTRELINE = its level's contour of C half way down to the next level
//     (iso_k = -(d_k + d_k+1) / 2; the deepest level half its step below; the slicer's cliff rule, every point on the free half of its grid edge: task 1138's
//     lines): where the band is narrower than a cell (a steep wall: the band breaks into hundreds of 8-connected pieces) the contour still runs along it in one
//     line. THE COVERAGE TEST, per node: a node of Z_k lies within ONE CELL of the written line counted from its own cell (a cell and a half from the node: the bit
//     along the line sweeps every point within r of the node to within that, what a pocket's centre region over the node sweeps; a band's corner nodes so stay on
//     its loop instead of making corner pockets), or lies beside (one of its four neighbours) a deeper level's POCKET node (that pocket's centre
//     region holds the neighbour: its bit passes within a cell of the node, deeper: no pass of its own needed; a node so excused never excuses another, so no
//     level's reach is ever taken from the next one's); every other node is a pocket's (step 5). Which parts of the contour are written: the pieces
//     passing within a cell of a terrace node neither excused nor in a WIDE part (a node whose every node within two cells is of its terrace, and every terrace node
//     within two cells of such a node: no line covers five nodes across within a cell, so a pocket is there anyway and holds the line's nodes); a gap no longer
//     than the bit's radius between two such pieces is written with them (the bit spans it). Each piece is reduced ONE-SIDED within c/2 (never toward the part)
//     and written as an ON LINE cut at the level's depth, the bit's centre on it (stepped-cut.js levelCentreCut: the form task 1138's Contour writes), closed when
//     the whole ring is written, open otherwise.
//  5. A LEVEL'S POCKETS = { Cp <= -d_k } (where the bit may go at d_k) within s + the coarse margin of a pocket node of Z_k (s = rho + eps, eps = kap + the
//     outline's own reduction + Smoothing's tolerance: on its deeper side the Origin's centre region of such a pocket holds its nodes; the distance read on a grid
//     RELIEF_ROUGH.nearCoarse x coarser, its margin = that grid's node half diagonal + a coarse cell), contoured only in the cells round those nodes
//     (contoursInCells). Its outline = the zero line of max(Cp + d_k, near - (s + margin)), every point on the free half of its grid edge (relief-contour.js
//     toFreeHalf), each ring written as relief-contour.js worldLine writes the relief Contour's lines (reduced ONE-SIDED within STL_SLICE.simplifyMm, or with
//     Smoothing fitted once, its curves kept for the file), grouped into regions { outer, holes } by containment (regionsOfLoops: the loops never cross); a region
//     holding no pocket node of its level (a piece of the reach past a thin wall: every node it could cut is cut deeper) is not written.
//  SAFE: every point of a pocket's line lies within half a cell of a node where the part grown by a (+ g) is below d_k: the Origin keeps its bit rho inside it, so
//     the bit stays m + o - kap off the part grown by the allowance (pockets: as every pocket, its keep-back m); every point of a loop lies within 0.71 c of a node
//     whose C is below d_k (the free half, the segment across its cell; its reduction never toward the part): the bit along it stays m + o + mu - kap off it.
//  COMPLETE, to within the grid's slack: a pocket's outline lies up to half a cell + its reduction inside its nodes' reach (on the part's side); a node is cut to
//     within a cell by its loop or by the deeper pocket beside it; so a point the bit could reach at d_k is cut to d_k (or deeper) within 1.5 c + the reduction
//     (+ Smoothing) of it, and every pocket holds a node in its centre region (the test checks the Origin's own offset of each: tests/relief-rough-1143-node).
//  6. THE ORDER (stepped-cut.js depthFirstPerArea, the caller's): the AREAS = the outer loops of the first level's reach { Cp <= -d_1 }, each area's paths shallow
//     to deep, a level's paths nearest-next.
//  7. WHAT IS LEFT (`left`, the card note): a POST = a point no level's centre comes near (none within rho + mu + kap + c: past the bit, the keep-back strip every
//     pocket leaves beside the part and the grid's slack) although the model there is below the first level, inside the bit's reach of the work area: counted
//     (connected pieces), its area and the tallest wood over the model said (posts, postMm2, maxMm). The engine
//     drops no node, so a post is only a spot the bit cannot enter at any level (a hole of the part narrower than the bit with its Origin keep-back).
//  8. THE SHAPER-CUT SUPPORTS (task 1122): a second level map kc0 with only the hand-cut supports raised; Zs_k = { kc0 = k > kc } (the nodes the supports held
//     back), written as above (loops on its own C0, pockets on Cp0) after every other pass, marked `support`.
//
// reliefRoughing(mesh, place, opts) -> { steps, items, areas, supportAreas, left, counts, ms }: see its own comment.
import { reliefHeightGrid, meshContentKey, gridFrame, kernelRows, distanceTransform, toFreeHalf, reduceOneSided, worldLine, minDisc } from './relief-contour.js';
import { LEVEL_SMOOTH } from './level-smooth.js';
import { gridContoursAt, contoursInCells } from './height-map.js';
import { STL_SLICE } from './stl-slice.js';
import { offsetRegions } from './plot/clip.js';

/** TASK 1124 / 1143: the relief Roughing's numbers. `stepMm`: the step a relief's Roughing STARTS with (task 1124: no deeper than this, a depth every finishing bit
 *  takes in one pass; stepped-cut.js reliefRoughStep). The grid engine (header): `cellMm` = its finest cell (the mesh's 0.1 mm grid max-pooled to at least this: a
 *  Roughing leaves wood for the Contour, its walls a keep-back strip; a finer grid only costs time, 4 x the nodes per halving: TASK 1143's merge gate, a 76 mm coin's
 *  grid at 0.1 mm was 1.2 M nodes. Its own number, not the 3D Review's CARVE_GRID.cellMm (equal today): that one is how finely the Review DRAWS, this how finely the
 *  Roughing is MADE), `maxNodes` = the most nodes its grid holds (the mesh's grid max-pooled to fit),
 *  (a 183 x 195 mm part on the slicer's 0.1 mm grid: 0.2 mm), `nearCoarse` = how much coarser the grid that measures a pocket's distance to its nodes is (that distance only bounds the pocket on its deeper
 *  side, which the deeper levels cut again), `batch` = levels contoured at a time (their loops are dropped once read). */
export const RELIEF_ROUGH = Object.freeze({ stepMm: 0.5, cellMm: 0.2, maxNodes: 1500000, nearCoarse: 2, batch: 16 });

const NEG = -Infinity;
const OUT = 1e9; // outside the work area: higher than any level (finite: the contours interpolate it)
const SAME = 1e-6; // a surface within this of a level's depth reaches it (relief-contour.js RELIEF_CONTOUR.sameMm: float noise, a flat face AT a level)
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// ── 1. the grid ──
// THE ONE PLACE the grid's cell is decided: the mesh's cell `c` pooled by a whole number, never finer than RELIEF_ROUGH.cellMm and coarse enough for `nf` fine nodes
// to fit in `maxNodes`
const poolOf = (c, nf, maxNodes) => Math.max(1, Math.ceil(RELIEF_ROUGH.cellMm / c - 1e-9), Math.ceil(Math.sqrt(nf / maxNodes) - 1e-9));
/**
 * roughHeights(mesh, place, { box, hand, keep, maxNodes }) -> { W, H, cell, pool, T (hand + keep raised), T0 (hand only; T when no keep), X0, Y0 (the payload
 * frame's position of node (0, 0)), frame (gridFrame(place.at)), half (the pooling's half diagonal, mm) }: the part's height map placed `place.drop` below the board's
 * top, every height read from the PART's top (T = min(drop, h - zTop): the board's top at `drop`, a raised part cut flat there; the caller compares it with
 * each level's depth less the drop, so a part sunk deeper makes the very same numbers, and the same paths, deeper), max-pooled pool x pool, on a grid covering `box` ([x0, y0, x1, y1] in the payload frame, mm), the supports (world regions)
 * at T = 0 inside them (even-odd per row of nodes, every ring).
 */
export function roughHeights(mesh, place, { box, hand = null, keep = null, maxNodes = RELIEF_ROUGH.maxNodes }) {
  const g = reliefHeightGrid(mesh), c = g.cell, frame = gridFrame(place && place.at);
  // the fine nodes' index range covering the box and the part (node i at x = (i - 0.5) c)
  const fi0 = Math.min(0, Math.floor(box[0] / c + 0.5)), fj0 = Math.min(0, Math.floor(box[1] / c + 0.5));
  const fi1 = Math.max(g.W - 1, Math.ceil(box[2] / c + 0.5)), fj1 = Math.max(g.H - 1, Math.ceil(box[3] / c + 0.5));
  const nf = (fi1 - fi0 + 1) * (fj1 - fj0 + 1);
  const pool = poolOf(c, nf, maxNodes);
  const W = Math.ceil((fi1 - fi0 + 1) / pool), H = Math.ceil((fj1 - fj0 + 1) / pool), cell = c * pool;
  const X0 = (fi0 + (pool - 1) / 2 - 0.5) * c, Y0 = (fj0 + (pool - 1) / 2 - 0.5) * c;
  const T = new Float64Array(W * H).fill(NEG), drop = Number(place && place.drop) || 0;
  for (let j = 0; j < g.H; j++) {
    const J = Math.floor((j - fj0) / pool), o = J * W;
    for (let i = 0; i < g.W; i++) {
      const h = g.h[j * g.W + i];
      if (h === NEG) continue;
      const v = Math.min(drop, h - g.zTop), k = o + Math.floor((i - fi0) / pool);
      if (v > T[k]) T[k] = v;
    }
  }
  const raise = (A, regions) => { const M = maskOfRegions(regions, { W, H, cell, X0, Y0, frame }); for (let k = 0; k < A.length; k++) if (M[k]) A[k] = drop; }; // (to the board's top)
  if (hand && hand.length) raise(T, hand);
  const T0 = keep && keep.length ? T.slice() : T;
  if (keep && keep.length) raise(T, keep);
  return { W, H, cell, pool, T, T0, X0, Y0, frame, half: pool > 1 ? ((pool - 1) / 2) * c * Math.SQRT2 : 0 };
}

/** maskOfRegions(regions, grid) -> Uint8Array: 1 at the nodes inside the world regions (Clipper rings [[x, y], ...]; even-odd over every ring, per row of nodes),
 *  `grid` = { W, H, cell, X0, Y0, frame } (roughHeights'). */
export function maskOfRegions(regions, { W, H, cell, X0, Y0, frame }) {
  const M = new Uint8Array(W * H);
  const rings = (regions || []).flatMap((r) => [r.outer, ...r.holes]).map((ring) => ring.map(([X, Y]) => { const [x, y] = frame.toPayload(X, Y); return [(x - X0) / cell, (y - Y0) / cell]; }));
  if (!rings.length) return M;
  const rows = Array.from({ length: H }, () => []);
  for (const ring of rings) for (let k = 0; k < ring.length; k++) {
    const [xa, ya] = ring[k], [xb, yb] = ring[(k + 1) % ring.length];
    if (ya === yb) continue;
    for (let J = Math.max(0, Math.ceil(Math.min(ya, yb))); J <= Math.min(H - 1, Math.floor(Math.max(ya, yb))); J++) if ((ya > J) !== (yb > J)) rows[J].push(xa + ((J - ya) * (xb - xa)) / (yb - ya));
  }
  for (let J = 0; J < H; J++) {
    const xs = rows[J].sort((p, q) => p - q);
    for (let s = 0; s + 1 < xs.length; s += 2) for (let I = Math.max(0, Math.ceil(xs[s])); I <= Math.min(W - 1, Math.floor(xs[s + 1])); I++) M[J * W + I] = 1;
  }
  return M;
}

// ── 2. the flat-disc max ──
/** discMax(src, W, H, R, cell) -> Float64Array: the max of `src` over a FLAT DISC of radius R (mm) round every node (the nodes kernelRows takes: hypot(dx, dy) cell
 *  <= R); per row offset dy the 1-D sliding max of half width a(dy) (van Herk / Gil-Werman: a prefix and a suffix max per block of 2a + 1), O(N (R / cell)). */
export function discMax(src, W, H, R, c) {
  const rows = kernelRows(() => 0, R, c), N = W * H;
  const out = new Float64Array(N).fill(NEG);
  const S = new Float64Array(N); // every row's sliding max at the current half width
  let wMax = 0;
  for (const r of rows) wMax = Math.max(wMax, W + 2 * r.a);
  const P = new Float64Array(wMax), G = new Float64Array(wMax), Hs = new Float64Array(wMax);
  let aDone = -1;
  for (let dy = 0; dy < rows.length; dy++) {
    const a = rows[dy].a;
    if (a !== aDone) {
      const w = 2 * a + 1, L = W + 2 * a;
      for (let j = 0; j < H; j++) {
        const o = j * W;
        for (let x = 0; x < a; x++) { P[x] = NEG; P[L - 1 - x] = NEG; }
        for (let x = 0; x < W; x++) P[a + x] = src[o + x];
        for (let x = 0; x < L; x++) G[x] = x % w === 0 ? P[x] : (P[x] > G[x - 1] ? P[x] : G[x - 1]);
        for (let x = L - 1; x >= 0; x--) Hs[x] = (x + 1) % w === 0 || x === L - 1 ? P[x] : (P[x] > Hs[x + 1] ? P[x] : Hs[x + 1]);
        for (let x = 0; x < W; x++) { const u = Hs[x], v = G[x + 2 * a]; S[o + x] = u > v ? u : v; }
      }
      aDone = a;
    }
    for (let j = 0; j < H; j++) {
      const o = j * W;
      for (const t of dy ? [j - dy, j + dy] : [j]) {
        if (t < 0 || t >= H) continue;
        const q = t * W;
        for (let x = 0; x < W; x++) if (S[q + x] > out[o + x]) out[o + x] = S[q + x];
      }
    }
  }
  return out;
}

// ── 3. the level map ──
/** levelMap(C, depths) -> Uint8Array (Uint16Array past 255 levels): every node's count of levels (depths shallow to deep, base mm) whose depth C reaches
 *  (C <= -d). */
export function levelMap(C, depths) {
  const n = depths.length, out = n > 255 ? new Uint16Array(C.length) : new Uint8Array(C.length), neg = depths.map((d) => -d);
  for (let p = 0; p < C.length; p++) {
    const v = C[p];
    let a = 0, b = n; // the first level C does not reach (neg decreasing)
    while (a < b) { const m = (a + b) >> 1; if (v <= neg[m] + SAME) a = m + 1; else b = m; }
    out[p] = a;
  }
  return out;
}

// ── 3b. components ──
/** labelComponents(kc, W, H, keepNode) -> { label (Int32Array, -1 = none), comps: [{ k, start, n, box: [i0, j0, i1, j1] }], order (Int32Array: comp c's nodes =
 *  order[start .. start + n)) }: the 8-connected pieces of equal kc >= 1 among the nodes `keepNode(p)` accepts. */
export function labelComponents(kc, W, H, keepNode = null) {
  const N = W * H, label = new Int32Array(N).fill(-1), order = new Int32Array(N), comps = [];
  let fill = 0;
  for (let p0 = 0; p0 < N; p0++) {
    const k = kc[p0];
    if (!k || label[p0] >= 0 || (keepNode && !keepNode(p0))) continue;
    const id = comps.length, start = fill;
    label[p0] = id; order[fill++] = p0;
    let i0 = W, j0 = H, i1 = 0, j1 = 0;
    for (let q = start; q < fill; q++) {
      const p = order[q], i = p % W, j = (p - i) / W;
      if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j;
      for (let dj = -1; dj <= 1; dj++) {
        const jj = j + dj;
        if (jj < 0 || jj >= H) continue;
        for (let di = -1; di <= 1; di++) {
          const ii = i + di;
          if (ii < 0 || ii >= W) continue;
          const t = jj * W + ii;
          if (label[t] < 0 && kc[t] === k && (!keepNode || keepNode(t))) { label[t] = id; order[fill++] = t; }
        }
      }
    }
    comps.push({ k, start, n: fill - start, box: [i0, j0, i1, j1] });
  }
  return { label, comps, order: order.subarray(0, fill) };
}

// ── 4. the loops ──
/** wideNodes(km, W, H) -> Uint8Array: 1 at every node of a WIDE part of its terrace (header 4): a node whose every node within two cells has its value (km > 0),
 *  and every node of that value within two cells of one. */
export function wideNodes(km, W, H) {
  const N = W * H, wide = new Uint8Array(N), core = new Uint8Array(N);
  // the disc of radius two cells: its row 0 spans dx -2..2, rows +-1 dx -1..1, rows +-2 dx 0; `run` = how far a row's value holds each way (0..2)
  const run = new Uint8Array(N);
  for (let j = 0; j < H; j++) {
    const o = j * W;
    for (let i = 0; i < W; i++) {
      const k = km[o + i];
      let l = 0, r = 0;
      if (k) { while (l < 2 && i - l - 1 >= 0 && km[o + i - l - 1] === k) l++; while (r < 2 && i + r + 1 < W && km[o + i + r + 1] === k) r++; }
      run[o + i] = l < r ? l : r;
    }
  }
  for (let j = 2; j < H - 2; j++) for (let i = 2; i < W - 2; i++) {
    const p = j * W + i, k = km[p];
    if (k && run[p] >= 2 && km[p - W] === k && run[p - W] >= 1 && km[p + W] === k && run[p + W] >= 1 && km[p - 2 * W] === k && km[p + 2 * W] === k) core[p] = 1;
  }
  // every node within the disc of a core node (they all have its value: the disc is the core's own)
  const h1 = new Uint8Array(N), h2 = new Uint8Array(N);
  for (let p = 0; p < N; p++) { if (!core[p]) continue; for (let d = -2; d <= 2; d++) { h2[p + d] = 1; if (d >= -1 && d <= 1) h1[p + d] = 1; } }
  for (let p = 0; p < N; p++) wide[p] = h2[p] | (p >= W ? h1[p - W] : 0) | (p + W < N ? h1[p + W] : 0) | (p >= 2 * W ? core[p - 2 * W] : 0) | (p + 2 * W < N ? core[p + 2 * W] : 0);
  return wide;
}
const segDist2 = (px, py, ax, ay, bx, by) => { const vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy; let t = L2 > 1e-18 ? ((px - ax) * vx + (py - ay) * vy) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const dx = px - ax - t * vx, dy = py - ay - t * vy; return dx * dx + dy * dy; };
// the nodes within `rad` of the segment a-b (grid local frame: node (i, j) at ((i - 0.5) c, (j - 0.5) c)) for which `fn(p)` says yes: does one exist?
function nodeNear(a, b, rad, W, H, c, fn) {
  const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - rad) / c + 0.5)), i1 = Math.min(W - 1, Math.ceil((Math.max(a[0], b[0]) + rad) / c + 0.5));
  const j0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - rad) / c + 0.5)), j1 = Math.min(H - 1, Math.ceil((Math.max(a[1], b[1]) + rad) / c + 0.5));
  const r2 = rad * rad + 1e-12;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const p = j * W + i; if (fn(p) && segDist2((i - 0.5) * c, (j - 0.5) * c, a[0], a[1], b[0], b[1]) <= r2) return true; }
  return false;
}
function markNear(a, b, rad, W, H, c, fn) {
  const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - rad) / c + 0.5)), i1 = Math.min(W - 1, Math.ceil((Math.max(a[0], b[0]) + rad) / c + 0.5));
  const j0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - rad) / c + 0.5)), j1 = Math.min(H - 1, Math.ceil((Math.max(a[1], b[1]) + rad) / c + 0.5));
  const r2 = rad * rad + 1e-12;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (segDist2((i - 0.5) * c, (j - 0.5) * c, a[0], a[1], b[0], b[1]) <= r2) fn(j * W + i);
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
export function levelLines(L, { thin, gap, W, H, c }) {
  const m = L.length;
  if (m < 2) return [];
  const use = new Uint8Array(m); // segment s = L[s] -> L[s + 1 mod m]
  let any = false, all = true;
  for (let s = 0; s < m; s++) { use[s] = nodeNear(L[s], L[(s + 1) % m], c, W, H, c, thin) ? 1 : 0; if (use[s]) any = true; else all = false; }
  if (!any) return [];
  if (all) return [{ pts: reduceOneSided(L, c / 2, 0.001, true), closed: true }];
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
  if (use.every(Boolean)) return [{ pts: reduceOneSided(L, c / 2, 0.001, true), closed: true }];
  st = runStart();
  const out = [];
  let cur = null;
  for (let q = 0; q < m; q++) {
    const s = (st + q) % m;
    if (use[s]) { if (!cur) cur = [L[s]]; cur.push(L[(s + 1) % m]); } else if (cur) { out.push({ pts: reduceOneSidedOpen(cur, c / 2, 0.001, true), closed: false }); cur = null; }
  }
  if (cur) out.push({ pts: reduceOneSidedOpen(cur, c / 2, 0.001, true), closed: false });
  return out;
}

// ── 5. pockets ──
const signedArea = (pts) => { let a = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1]; return a / 2; };
const ringBox = (pts) => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const q of pts) { if (q[0] < b[0]) b[0] = q[0]; if (q[1] < b[1]) b[1] = q[1]; if (q[0] > b[2]) b[2] = q[0]; if (q[1] > b[3]) b[3] = q[1]; } return b; };
const inRing = (x, y, pts) => { let s = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const a = pts[i], b = pts[j]; if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) s = !s; } return s; };
/** regionsOfLoops(loops) -> [{ outer, holes, box }]: the FREE regions of contour loops (gridContoursAt's: the material on each loop's left, so a free region's outer
 *  runs clockwise, an island in it counter-clockwise; the loops never cross): every clockwise loop with the counter-clockwise loops directly inside it (each
 *  loop's parent = the smallest loop holding its first point). */
export function regionsOfLoops(loops) {
  const L = loops.map((pts) => ({ pts, area: signedArea(pts), box: ringBox(pts), parent: -1 })).filter((l) => l.area !== 0);
  const bySize = L.map((_, i) => i).sort((a, b) => Math.abs(L[a].area) - Math.abs(L[b].area));
  for (let q = 0; q < bySize.length; q++) {
    const l = L[bySize[q]], [x, y] = l.pts[0];
    for (let t = q + 1; t < bySize.length; t++) {
      const o = L[bySize[t]], b = o.box;
      if (x < b[0] || x > b[2] || y < b[1] || y > b[3] || !inRing(x, y, o.pts)) continue;
      l.parent = bySize[t];
      break;
    }
  }
  const out = new Map();
  L.forEach((l, i) => { if (l.area < 0) out.set(i, { outer: l.pts, holes: [], box: l.box }); });
  L.forEach((l) => { if (l.area > 0 && out.has(l.parent)) out.get(l.parent).holes.push(l.pts); });
  return [...out.values()];
}

// ── the engine ──
// THE MEMO by the mesh's CONTENT (as stepped-cut.js keeps a levels stack by its content): the same triangles opened again (a design reopened, a part read back) find
// their Roughing; its key = relief-contour.js meshContentKey + every input. The last RELIEF_ROUGH_KEEP results.
const RESULTS = new Map(); // content key + inputs -> result
const RELIEF_ROUGH_KEEP = 16;
/**
 * reliefRoughing(mesh, place, { depths, r, keepBack, allowance, workArea, hand, keep, supportKey }) — THE relief Roughing on the height grid (header):
 *   mesh      { tris, rotation, unit, scale } (the STL source's slicing settings: relief-contour.js reliefHeightGrid)
 *   place     { at (the part's placement, relief-frame.js), drop (its top below the board's top, mm; below 0 raised) }
 *   depths    the levels (base mm below the board's top, shallow to deep: stepped-cut.js depthList with its facing level)
 *   r         the bit's radius; keepBack = m + o (the Origin's automatic offset + the user's Offset: its centre kept rho = r + keepBack inside a pocket's line)
 *   allowance the side allowance a (one radius; TASK 1154: signed, the Stock to leave on the sides; its floor: the part placed higher, header)
 *   workArea  the work area (world Clipper regions: stepped-cut.js roughingWorkArea); hand / keep = the hand-cut / Shaper-cut supports (world regions) | null;
 *   supportKey names the supports (the memo's key)
 * -> { steps: [{ depth, pockets, loops }], items: [{ kind: 'pocket', level, depth, region ({ outer, holes }: world Clipper rings, closed), box, support? } |
 *      { kind: 'line', level, depth, line ({ polygon: world [{x,y}], closed }), box, support? }] (unordered), areas (world boxes of the first level's reach: the
 *      cutting order's areas), supportAreas, left: { posts, postMm2, maxMm }, counts, ms }. Memoised by the mesh's content and the inputs (THE MEMO above).
 */
export function reliefRoughing(mesh, place, { depths, r, keepBack = 0, allowance = 0, smoothing = 0, workArea, hand = null, keep = null, supportKey = '' }) {
  const t0 = now();
  const key = JSON.stringify([meshContentKey(mesh), depths, r, keepBack, Number(allowance) || 0, smoothing, (place && place.drop) || 0, (place && place.at) || null, workKey(workArea), supportKey]);
  const byKey = RESULTS;
  if (byKey.has(key)) { const v = byKey.get(key); byKey.delete(key); byKey.set(key, v); return v; }
  const ms = {};
  let tl = t0;
  const lap = (name) => { const t = now(); ms[name] = Math.round(t - tl); tl = t; };
  // TASK 1154: the allowance is the Stock to leave on the sides, SIGNED: a >= 0 grows the part by a (the dilations below); a < 0 SHRINKS it by -a first (a flat-disc
  // erosion of T, a node with no part counting as none: the part's outline shrinks too), then the dilations without it
  const aIn = Number(allowance) || 0, a = Math.max(0, aIn), shrink = Math.max(0, -aIn), rr = Math.max(0, Number(r) || 0), rho = rr + (Number(keepBack) || 0);
  const g = reliefHeightGrid(mesh), frame = gridFrame(place && place.at);
  // the grid: the work area's box in the payload frame and the bit's whole reach round it (a guess of the pooled cell for that reach: one more mm)
  const cellGuess = g.cell * poolOf(g.cell, g.W * g.H, RELIEF_ROUGH.maxNodes);
  const reach = rho + 3 * cellGuess + a + 1;
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const reg of workArea || []) for (const [X, Y] of reg.outer) { const [x, y] = frame.toPayload(X, Y); box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); }
  if (!(box[0] <= box[2]) || !depths.length) return remember(byKey, key, empty(depths, now() - t0));
  const G = roughHeights(mesh, place, { box: [box[0] - reach, box[1] - reach, box[2] + reach, box[3] + reach], hand, keep });
  const { W, H, cell: c, T, T0, X0, Y0, half } = G, N = W * H;
  // the levels in the PART's frame (roughHeights: its heights are read from the part's top): each depth less the drop
  const drop = Number(place && place.drop) || 0, dz = depths.map((d) => d - drop);
  lap('grid');
  // the margins (header 2): eps = a pocket outline's own slack (a cell's half diagonal: its corners inside, the outline inside them; + its one-sided reduction),
  // mu = the grid's margin (half a cell between nodes + the pooling's half diagonal; at least eps, so a pocket outline holds the disc rho round each of its nodes)
  // the margins (header 2): kap = the grid's own slack (a point of a line or an outline lies within half a cell's diagonal of its node, the pooling's half diagonal
  // more from the part's own node); mu = what the centre surface adds so the bit along a loop stays off the part + allowance even when the Origin's keep-back past
  // the bit (m + o) is less than kap (0 for every bit of a quarter inch, whose m is 1.6 mm); Smoothing: the pocket's surface grown by its one-sided share
  // (LEVEL_SMOOTH.contourGrowShare, as the relief Contour's) and its outline fitted within the rest; eps = how far a pocket's outline may fall inside its nodes'
  // reach (kap, the one-sided reduction, the smoothing): its nodes' near side is that much farther out
  const tol = Number(smoothing) > 0 ? Number(smoothing) : 0, grow = tol * LEVEL_SMOOTH.contourGrowShare, fitTol = tol - grow;
  const kap = (c * Math.SQRT2) / 2 + half, eps = kap + STL_SLICE.simplifyMm + tol, mu = Math.max(0, kap - (rho - rr)), s = rho + eps;
  const Rp = a + grow, R = rho + a + mu;
  const inW = maskOfRegions(offsetRegions(workArea, -c / 2), G), inC = maskOfRegions(offsetRegions(workArea, -(rho + mu)), G); // (at the work area's edge a pocket's line is that edge: its centre region reaches rho in)
  const surfaces = (src) => {
    const Cp = discMax(src, W, H, Rp, c), C = discMax(src, W, H, R, c);
    for (let p = 0; p < N; p++) { if (!inW[p]) Cp[p] = OUT; if (!inC[p]) C[p] = OUT; }
    return { Cp, C };
  };
  const shrunk = (src) => (shrink > 0 ? minDisc(src, W, H, shrink, c, -Infinity) : src); // TASK 1154: a negative Stock to leave on the sides
  const main = surfaces(shrunk(T)), zero = T0 !== T ? surfaces(shrunk(T0)) : null;
  lap('surfaces');
  const kc = levelMap(main.C, dz);
  let ks = null, kc0 = null;
  if (zero) { kc0 = levelMap(zero.C, dz); ks = new kc0.constructor(N); for (let p = 0; p < N; p++) if (kc0[p] > kc[p]) ks[p] = kc0[p]; }
  lap('levels');
  const toWorld = (pts) => pts.map(([x, y]) => frame.toWorld(x + X0 + c / 2, y + Y0 + c / 2));
  const toWorldPts = (L) => toWorld(L);
  // a pocket's ring as written, turned to the area sign `sign` in the world (its part side follows: the grid's loops have the part on their left)
  const written = (L, sign) => {
    const w = toWorld(L);
    let ar = 0;
    for (let i = 0, j = w.length - 1; i < w.length; j = i++) ar += w[j].x * w[i].y - w[i].x * w[j].y;
    const flip = ar * sign < 0, Lr = flip ? L.slice().reverse() : L;
    return worldLine(Lr, { toWorld: toWorldPts, partLeft: !flip, fitTol: fitTol });
  };
  const closedRing = (poly) => { const q = poly.map((p) => [p.x, p.y]); q.push(q[0].slice()); return q; };
  const worldBox = (pts) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of pts) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; } return [x0, y0, x1, y1]; };
  const n = depths.length, items = [], steps = depths.map((d) => ({ depth: d, pockets: 0, loops: 0 }));
  const counts = { cell: c, pool: G.pool, nodes: N, levels: n, pockets: 0, loops: 0, supportPockets: 0, supportLoops: 0, loopNodes: 0, pocketNodes: 0 };
  // the levels' lines: each level's contour of C half way down to the next level (the deepest: half its own step below it): its terrace's CENTRELINE
  const lastStep = n > 1 ? dz[n - 1] - dz[n - 2] : dz[0];
  const isos = dz.map((d, k) => -(d + (k + 1 < n ? dz[k + 1] - d : lastStep) / 2));
  // the pocket outline's reach round its nodes, measured on the coarse grid
  const gc = RELIEF_ROUGH.nearCoarse, cc = c * gc, iso = s + cc * Math.SQRT2 / 2 + cc, reachN = Math.ceil(iso / c) + 2;
  // the passes of one level map `km` (the main passes: kc; the Shaper-cut supports': ks) on its surfaces
  const passes = (km, C, Cp, support) => {
    // 4. the loops, deepest level first (a node beside a deeper node whose bit centre truly stands there, a pocket's node (its centre region holds it) or one ON a
    // deeper loop (within half a cell of it), is cut to within a cell and a half by that pass: no loop or pocket of its own needed for it; a node so excused never
    // excuses another, so no level's reach is ever taken from the next one's)
    const wide = wideNodes(km, W, H), covered = new Uint8Array(N), onLine = new Uint8Array(N), pm = new km.constructor(N), excused = new Uint8Array(N);
    const byK = Array.from({ length: n + 1 }, () => []);
    for (let p = 0; p < N; p++) if (km[p]) byK[km[p]].push(p);
    const nb4 = [-1, 1, -W, W]; // (a node a cell away: the four beside it)
    for (let b1 = n; b1 > 0; b1 -= RELIEF_ROUGH.batch) {
      const b0 = Math.max(0, b1 - RELIEF_ROUGH.batch);
      const lv = gridContoursAt({ W, H, h: C, cell: c }, isos.slice(b0, b1), { cliff: STL_SLICE.cliffMm });
      for (let k = b1 - 1; k >= b0; k--) {
        const k1 = k + 1, nodes = byK[k1];
        for (const p of nodes) for (const d of nb4) { const t = p + d; if (km[t] > k1 && pm[t]) { excused[p] = 1; break; } }
        const thin = (p) => km[p] === k1 && !wide[p] && !excused[p], cover = (p) => { if (km[p] === k1) covered[p] = 1; }, on = (p) => { if (km[p] === k1) onLine[p] = 1; };
        for (const L0 of lv[k - b0]) {
          for (const piece of levelLines(toFreeHalf(L0, C, W, c, isos[k]), { thin, gap: rr, W, H, c })) {
            const P = piece.pts, m = piece.closed ? P.length : P.length - 1;
            for (let q = 0; q < m; q++) { markNear(P[q], P[(q + 1) % P.length], 1.5 * c, W, H, c, cover); markNear(P[q], P[(q + 1) % P.length], c / 2, W, H, c, on); } // (the coverage, 1.5 c: header 4)
            const polygon = toWorld(P);
            items.push({ kind: 'line', level: k, depth: depths[k], line: { polygon, closed: piece.closed }, box: worldBox(polygon), ...(support ? { support: true } : {}) });
            steps[k].loops++; counts[support ? 'supportLoops' : 'loops']++;
          }
        }
        lv[k - b0] = null;
        // 5. the level's pocket nodes: its wide parts, and the nodes no loop covers nor a deeper pocket excuses
        for (const p of nodes) { if (wide[p] || (!covered[p] && !excused[p])) { pm[p] = k1; counts.pocketNodes++; } else counts.loopNodes++; }
      }
    }
    const Lc = labelComponents(pm, W, H), byLevel = new Map();
    const field = new Float64Array(N).fill(OUT), done = new Int32Array(N), cellStamp = new Int32Array(N), cellList = new Int32Array(N);
    let stamp = 0;
    for (const cp of Lc.comps) { let l = byLevel.get(cp.k); if (!l) byLevel.set(cp.k, (l = [])); l.push(cp); }
    for (const [k1, comps] of byLevel) {
      const k = k1 - 1, d = depths[k], dk = dz[k];
      let i0 = W, j0 = H, i1 = 0, j1 = 0;
      for (const cp of comps) { i0 = Math.min(i0, cp.box[0]); j0 = Math.min(j0, cp.box[1]); i1 = Math.max(i1, cp.box[2]); j1 = Math.max(j1, cp.box[3]); }
      i0 = Math.max(0, i0 - reachN); j0 = Math.max(0, j0 - reachN); i1 = Math.min(W - 1, i1 + reachN); j1 = Math.min(H - 1, j1 + reachN);
      // the coarse distance to the pocket nodes (coarse node (I, J) holds the fine nodes gc I .. gc I + gc - 1 each way)
      const ci0 = Math.floor(i0 / gc), cj0 = Math.floor(j0 / gc), cw = Math.floor(i1 / gc) - ci0 + 1, ch = Math.floor(j1 / gc) - cj0 + 1;
      const cm = new Uint8Array(cw * ch).fill(1);
      for (const cp of comps) for (let q = cp.start; q < cp.start + cp.n; q++) { const p = Lc.order[q], i = p % W, j = (p - i) / W; cm[(Math.floor(j / gc) - cj0) * cw + Math.floor(i / gc) - ci0] = 0; }
      const dc = distanceTransform(cm, cw, ch);
      for (let q = 0; q < dc.length; q++) dc[q] = Math.sqrt(dc[q]) * cc;
      // the field max(Cp + d, near - iso) (near read bilinearly off the coarse grid: fine node i sits at coarse (i - (gc - 1) / 2) / gc), made only in the blocks of
      // the coarse nodes near enough (elsewhere OUT: the bilinear distance is above iso there, its coarse neighbours being at most a coarse diagonal nearer), its
      // contour read in the cells round them alone (on the grid's own frame: one field for every level, put back to OUT after each)
      const close = iso + 2 * cc;
      let nc = 0, ncell = 0;
      stamp++;
      for (let CJ = 0; CJ < ch; CJ++) for (let CI = 0; CI < cw; CI++) {
        if (dc[CJ * cw + CI] > close) continue;
        const Ia = (CI + ci0) * gc, Ja = (CJ + cj0) * gc;
        for (let j = Ja; j < Ja + gc && j < H - 1; j++) {
          if (j < 1) continue;
          let v = (j - (gc - 1) / 2) / gc - cj0;
          v = v < 0 ? 0 : v > ch - 1 ? ch - 1 : v;
          const va = Math.min(Math.max(0, ch - 2), Math.floor(v)), vb = Math.min(ch - 1, va + 1), tv = v - va;
          for (let i = Ia; i < Ia + gc && i < W - 1; i++) {
            if (i < 1) continue;
            let u = (i - (gc - 1) / 2) / gc - ci0;
            u = u < 0 ? 0 : u > cw - 1 ? cw - 1 : u;
            const ua = Math.min(Math.max(0, cw - 2), Math.floor(u)), ub = Math.min(cw - 1, ua + 1), tu = u - ua;
            const near = (dc[va * cw + ua] * (1 - tu) + dc[va * cw + ub] * tu) * (1 - tv) + (dc[vb * cw + ua] * (1 - tu) + dc[vb * cw + ub] * tu) * tv;
            const p = j * W + i, pv = Cp[p] + dk, nv = near - iso;
            field[p] = pv > nv ? pv : nv; done[nc++] = p;
            if (cellStamp[p] !== stamp) { cellStamp[p] = stamp; cellList[ncell++] = p; }
            if (cellStamp[p - 1] !== stamp) { cellStamp[p - 1] = stamp; cellList[ncell++] = p - 1; }
            if (cellStamp[p - W] !== stamp) { cellStamp[p - W] = stamp; cellList[ncell++] = p - W; }
            if (cellStamp[p - W - 1] !== stamp) { cellStamp[p - W - 1] = stamp; cellList[ncell++] = p - W - 1; }
          }
        }
      }
      const loops = contoursInCells({ W, H, h: field, cell: c }, 0, cellList.subarray(0, ncell)).map((Lp) => toFreeHalf(Lp, field, W, c, 0));
      for (let q = 0; q < nc; q++) field[done[q]] = OUT;
      const regs = regionsOfLoops(loops);
      // a region written only if it holds a pocket node of its level (each component lies in one: its nodes and their neighbours are inside)
      const used = new Uint8Array(regs.length);
      for (const cp of comps) {
        const p = Lc.order[cp.start], i = p % W, j = (p - i) / W, x = (i - 0.5) * c, y = (j - 0.5) * c;
        for (let q = 0; q < regs.length; q++) {
          const b = regs[q].box;
          if (used[q] || x < b[0] || x > b[2] || y < b[1] || y > b[3] || !inRing(x, y, regs[q].outer) || regs[q].holes.some((h) => inRing(x, y, h))) continue;
          used[q] = 1;
          break;
        }
      }
      regs.forEach((rg, q) => {
        if (!used[q]) return;
        // each ring as written (worldLine: reduced one-sided, or with Smoothing fitted once), wound as Clipper winds a region (an outer of positive area, its holes
        // negative: the world frame may turn the grid's way round), its curves kept for the file
        const out = [rg.outer, ...rg.holes].map((L, q2) => written(L, q2 === 0 ? 1 : -1));
        const outer = closedRing(out[0].polygon), holes = out.slice(1).map((w) => closedRing(w.polygon));
        items.push({ kind: 'pocket', level: k, depth: d, region: { outer, holes }, rings: out.map((w) => w.ring), box: worldBox(out[0].polygon), ...(support ? { support: true } : {}) });
        steps[k].pockets++; counts[support ? 'supportPockets' : 'pockets']++;
      });
    }
  };
  passes(kc, main.C, main.Cp, false);
  lap('passes');
  if (ks) passes(ks, zero.C, zero.Cp, true);
  lap('supportPasses');
  // 6. the areas: the outer loops of the first level's reach
  const areaLoops = (Cp) => regionsOfLoops(gridContoursAt({ W, H, h: Cp, cell: c }, [-dz[0]])[0]).map((rg) => worldBox(toWorld(rg.outer)));
  const areas = areaLoops(main.Cp), supportAreas = zero ? areaLoops(zero.Cp) : [];
  // 7. what is left: the posts
  const unreached = new Uint8Array(N);
  for (let p = 0; p < N; p++) unreached[p] = kc[p] > 0 || (ks && ks[p] > 0) ? 0 : 1; // 0 = a centre stands there at some level
  const dist2 = distanceTransform(unreached, W, H), rN2 = ((rho + mu + kap + c) / c) ** 2; // past the bit, its Origin keep-back (the strip every pocket leaves beside the part) and the grid's slack
  const inReach = maskOfRegions(offsetRegions(workArea, -(rho + mu - rr + c)), G); // the bit's reach of the work area (its centre's limit, a cell of the grid's own slack)
  const post = new Uint8Array(N), d1 = dz[0];
  for (let p = 0; p < N; p++) if (inReach[p] && dist2[p] > rN2 + 1e-9 && T0[p] < -d1 - SAME) post[p] = 1;
  let posts = 0, postN = 0, maxMm = 0;
  const stack = [];
  for (let p0 = 0; p0 < N; p0++) {
    if (post[p0] !== 1) continue;
    posts++; post[p0] = 2; stack.push(p0);
    while (stack.length) {
      const p = stack.pop(), i = p % W;
      postN++; maxMm = Math.max(maxMm, T0[p] === NEG ? depths[n - 1] : drop - T0[p]); // (the wood stands to the board's top, at `drop` in the part's frame)
      for (const t of [p - 1, p + 1, p - W, p + W, p - W - 1, p - W + 1, p + W - 1, p + W + 1]) { if (t < 0 || t >= N || Math.abs((t % W) - i) > 1) continue; if (post[t] === 1) { post[t] = 2; stack.push(t); } }
    }
  }
  lap('left');
  const left = { posts, postMm2: Math.round(postN * c * c * 100) / 100, maxMm: Math.round(maxMm * 100) / 100 };
  return remember(byKey, key, { steps, items, areas, supportAreas, left, counts, ms: { ...ms, total: Math.round(now() - t0) } });
}
// the work area's signature (the memo's key): its point count and two weighted sums
function workKey(regions) {
  let k = 0, sx = 0, sy = 0;
  for (const g of regions || []) for (const ring of [g.outer, ...g.holes]) for (const [x, y] of ring) { k++; sx += x * (1 + (k % 7)); sy += y * (1 + (k % 5)); }
  return `${k}|${sx.toFixed(6)}|${sy.toFixed(6)}`;
}
function remember(byKey, key, v) {
  byKey.set(key, v);
  while (byKey.size > RELIEF_ROUGH_KEEP) byKey.delete(byKey.keys().next().value);
  return v;
}
const empty = (depths, ms) => ({ steps: depths.map((d) => ({ depth: d, pockets: 0, loops: 0 })), items: [], areas: [], supportAreas: [], left: { posts: 0, postMm2: 0, maxMm: 0 }, counts: {}, ms: { total: Math.round(ms) } });
