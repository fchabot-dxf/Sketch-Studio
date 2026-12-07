// tests/helpers/rough-sim.js — TASK 1143: an INDEPENDENT simulator of a Roughing's written cuts on the part's height map (none of #core/relief-rough.js's code: its
// own rasteriser, its own flat-disc max, the Origin's offset by Clipper), for the relief Roughing's node test (tests/relief-rough-1143-node.test.js) and the
// acceptance runs (.evidence/1143). What the ORIGIN does with each cut:
//   * a POCKET (cutType 'pocket': outerPoly + holePolys, world mm): its bit's CENTRE covers the region kept back by r + keepBack (the bit radius + the Origin's
//     automatic offset + the user's Offset), every point of it (Clipper's offset, its rings sampled too: a sliver narrower than a cell is still cut);
//   * an ON LINE cut (cutType 'online', a relief Roughing's loop / line: its polygon, closed or open): the bit's centre ON the line;
//   * the bit is a flat end mill of radius r at the cut's depth: a point is cut to the deepest depth of a centre within r of it.
// The model = the part's height map nodes (the slicer's grid: relief-contour.js reliefHeightGrid, placed in the board: T = min(0, h - zTop - drop), -Infinity = no part),
// on that grid padded round; the cuts are brought to its frame (gridFrame(at).toPayload). Centres are put on their nearest node (0.71 cell at most).
import { offsetRegions } from '#core/plot/clip.js';
import { reliefHeightGrid, gridFrame } from '#core/relief-contour.js';

const NEG = -Infinity;
/** The part's model grid placed in the board, padded `pad` mm round: { W, H, cell, z (Float64Array, <= 0 or -Infinity), toNode(X, Y) -> [fi, fj] (fractional node
 *  index of a world point), nodeWorld(i, j) -> {x, y} }. */
export function modelGrid(mesh, place, pad) {
  const g = reliefHeightGrid(mesh), c = g.cell, frame = gridFrame(place && place.at), P = Math.ceil(pad / c);
  const W = g.W + 2 * P, H = g.H + 2 * P, z = new Float64Array(W * H).fill(NEG), drop = Number(place && place.drop) || 0;
  for (let j = 0; j < g.H; j++) for (let i = 0; i < g.W; i++) { const h = g.h[j * g.W + i]; if (h !== NEG) z[(j + P) * W + i + P] = Math.min(0, h - g.zTop - drop); }
  const toNode = (X, Y) => { const [x, y] = frame.toPayload(X, Y); return [x / c + 0.5 + P, y / c + 0.5 + P]; };
  const nodeWorld = (i, j) => frame.toWorld((i - P - 0.5) * c, (j - P - 0.5) * c);
  return { W, H, cell: c, z, toNode, nodeWorld };
}

/** The exact max over a flat disc of radius R (mm) round every node (the nodes with hypot(dx, dy) cell <= R): per row offset, a monotone-deque sliding max. */
export function simDiscMax(src, W, H, R, c) {
  const out = new Float64Array(W * H).fill(NEG);
  const K = Math.floor(R / c + 1e-9), tmp = new Float64Array(W), dq = new Int32Array(W);
  for (let dy = 0; dy <= K; dy++) {
    let a = 0;
    while (Math.hypot(a + 1, dy) * c <= R + 1e-9) a++;
    if (Math.hypot(0, dy) * c > R + 1e-9) break;
    for (let j = 0; j < H; j++) {
      // the sliding max of row j over [x - a, x + a]
      let h = 0, t = 0, x = 0;
      const o = j * W;
      for (let u = 0; u < W + a; u++) {
        if (u < W) { const v = src[o + u]; while (t > h && src[o + dq[t - 1]] <= v) t--; dq[t++] = u; }
        const cx = u - a;
        if (cx < 0) continue;
        while (dq[h] < cx - a) h++;
        tmp[cx] = src[o + dq[h]];
        x = cx;
      }
      void x;
      for (const jj of dy ? [j - dy, j + dy] : [j]) { if (jj < 0 || jj >= H) continue; const q = jj * W; for (let i = 0; i < W; i++) if (tmp[i] > out[q + i]) out[q + i] = tmp[i]; }
    }
  }
  return out;
}

/**
 * simulateCuts(model, cuts, { r, keepBack }) -> { cd (each node's deepest CENTRE depth, mm > 0; 0 none), depth (each node's carved depth: the deepest centre within r;
 * 0 uncut) }: the Origin's run of `cuts` (deriveCuts' plain cuts: pockets and On line cuts at their rec.cutDepth).
 */
export function simulateCuts(model, cuts, { r, keepBack = 0 }) {
  const { W, H, cell: c, toNode } = model, cd = new Float64Array(W * H);
  const put = (X, Y, d) => { const [fi, fj] = toNode(X, Y), i = Math.round(fi), j = Math.round(fj); if (i >= 0 && j >= 0 && i < W && j < H && d > cd[j * W + i]) cd[j * W + i] = d; };
  const line = (pts, closed, d) => { const n = pts.length; for (let k = 0; k < (closed ? n : n - 1); k++) { const a = pts[k], b = pts[(k + 1) % n], L = Math.hypot(b.x - a.x, b.y - a.y), m = Math.max(1, Math.ceil(L / (c / 2))); for (let s = 0; s <= m; s++) put(a.x + ((b.x - a.x) * s) / m, a.y + ((b.y - a.y) * s) / m, d); } if (n === 1) put(pts[0].x, pts[0].y, d); };
  for (const cut of cuts) {
    const d = Number(cut.rec.cutDepth);
    if (cut.cutType === 'online') { const pts = cut.polygon, closed = !(cut.centers && cut.centers[0] && cut.centers[0].closed === false); line(pts, closed, d); continue; }
    if (cut.cutType !== 'pocket') continue;
    const ring = (poly) => { const q = poly.map((p) => [p.x, p.y]); q.push(q[0].slice()); return q; };
    const centre = offsetRegions([{ outer: ring(cut.outerPoly), holes: cut.holePolys.map(ring) }], -(r + keepBack), 0.005);
    for (const g of centre) {
      const rings = [g.outer, ...g.holes].map((rg) => rg.map(([X, Y]) => toNode(X, Y)));
      for (const rg of [g.outer, ...g.holes]) line(rg.map(([x, y]) => ({ x, y })), true, d);
      // even-odd scanline at the nodes
      let j0 = Infinity, j1 = -Infinity;
      for (const rg of rings) for (const [, fj] of rg) { j0 = Math.min(j0, fj); j1 = Math.max(j1, fj); }
      for (let j = Math.max(0, Math.ceil(j0)); j <= Math.min(H - 1, Math.floor(j1)); j++) {
        const xs = [];
        for (const rg of rings) for (let k = 0; k + 1 < rg.length; k++) { const [xa, ya] = rg[k], [xb, yb] = rg[k + 1]; if ((ya > j) !== (yb > j)) xs.push(xa + ((j - ya) * (xb - xa)) / (yb - ya)); }
        xs.sort((p, q) => p - q);
        for (let s = 0; s + 1 < xs.length; s += 2) for (let i = Math.max(0, Math.ceil(xs[s])); i <= Math.min(W - 1, Math.floor(xs[s + 1])); i++) if (d > cd[j * W + i]) cd[j * W + i] = d;
      }
    }
  }
  return { cd, depth: simDiscMax(cd, W, H, r, c) };
}

/**
 * measure(model, sim, { allowance, depths, r, rho, inCentre, slack }) -> the facts of a carved part:
 *   safe      { cells, worstMm }: nodes cut below the model grown by the allowance (more than 0.001 mm)
 *   leftover  { maxMm, meanMm, cells }: the wood above the model + allowance over the part's nodes
 *   complete  { cells, worstMm }: nodes the bit COULD reach deeper (a centre within r of them legal at a deeper level: the part grown by rho + allowance below that
 *             level there, the centre inside `inCentre`) left more than one level step above that level; `slack` (mm) = the bit's reach taken that much short (a
 *             grid engine's own cell: its lines and outlines lie up to a cell inside what they stand for)
 *   spots1145 [{ x, y, areaMm2, aboveModelMm }]: small spots (< 4 mm2) standing more than 2 mm above the model AND above the lowest wood within 2 mm (task 1145's rule:
 *             it also finds the strip every pocket leaves beside a steep wall, the Origin's keep-back, where the bit cannot reach)
 *   posts     the same small spots among the nodes COMPLETE finds (wood more than 2 mm above where the bit could have cut it: task 1145's defect, a dropped piece)
 */
export function measure(model, sim, { allowance = 0, depths, r, rho, inCentre = null, slack = 0 }) {
  const { W, H, cell: c, z } = model, N = W * H;
  const Ma = allowance > 0 ? simDiscMax(z, W, H, allowance, c) : z;
  const top = (p) => -sim.depth[p]; // the carved wood's height (0 = the board's top)
  let unsafe = 0, worstUnsafe = 0, leftMax = 0, leftSum = 0, leftN = 0;
  for (let p = 0; p < N; p++) {
    if (Ma[p] !== NEG && top(p) < Ma[p] - 1e-3) { unsafe++; worstUnsafe = Math.max(worstUnsafe, Ma[p] - top(p)); }
    if (z[p] !== NEG) { const l = top(p) - Ma[p]; leftMax = Math.max(leftMax, l); leftSum += l; leftN++; }
  }
  // the reach: the deepest level a centre within r of a node may stand at (the Origin's rule: the part + allowance at least rho off it)
  const Ct = simDiscMax(z, W, H, rho + allowance, c), kt = new Float64Array(N);
  for (let p = 0; p < N; p++) { if (inCentre && !inCentre[p]) continue; let k = 0; while (k < depths.length && Ct[p] <= -depths[k] + 1e-6) k++; kt[p] = k; }
  const reach = simDiscMax(kt, W, H, r - slack, c);
  let incomplete = 0, worstIncomplete = 0;
  const where = [], excess = new Float64Array(N);
  for (let p = 0; p < N; p++) {
    const k = reach[p];
    if (!(k > 0)) continue;
    const d = depths[k - 1], step = k > 1 ? depths[k - 1] - depths[k - 2] : depths[0];
    const want = Math.max(-d, Ma[p] === NEG ? -d : Ma[p]); // never below the model
    if (top(p) > want + step + 1e-6) { excess[p] = top(p) - want; incomplete++; worstIncomplete = Math.max(worstIncomplete, top(p) - want); if (incomplete % 37 === 1) { const i = p % W, w = model.nodeWorld(i, (p - i) / W); where.push([+w.x.toFixed(2), +w.y.toFixed(2), +(top(p) - want).toFixed(2), z[p] === NEG ? null : +z[p].toFixed(2), k]); } }
  }
  // posts (task 1145's rule): the lowest wood within 2 mm
  const neg = new Float64Array(N);
  for (let p = 0; p < N; p++) neg[p] = sim.depth[p]; // -top
  const low = simDiscMax(neg, W, H, 2, c); // the deepest cut within 2 mm: -low = the lowest wood
  const groups = (pick) => {
  const cand = new Uint8Array(N);
  for (let p = 0; p < N; p++) if (z[p] !== NEG && top(p) - z[p] > 2 && top(p) - -low[p] > 2 && pick(p)) cand[p] = 1;
  const posts = [];
  for (let p0 = 0; p0 < N; p0++) {
    if (cand[p0] !== 1) continue;
    const stack = [p0]; cand[p0] = 2; let n = 0, best = p0;
    while (stack.length) {
      const p = stack.pop(), i = p % W; n++;
      if (top(p) - z[p] > top(best) - z[best]) best = p;
      for (const t of [p - 1, p + 1, p - W, p + W]) { if (t < 0 || t >= N || Math.abs((t % W) - i) > 1) continue; if (cand[t] === 1) { cand[t] = 2; stack.push(t); } }
    }
    const area = n * c * c;
    if (area < 4) { const i = best % W, j = (best - i) / W, w = model.nodeWorld(i, j); posts.push({ x: Math.round(w.x * 100) / 100, y: Math.round(w.y * 100) / 100, areaMm2: Math.round(area * 100) / 100, aboveModelMm: Math.round((top(best) - z[best]) * 100) / 100 }); }
  }
  return posts;
  };
  const spots1145 = groups(() => true), posts = groups((p) => excess[p] > 2);
  return { safe: { cells: unsafe, worstMm: worstUnsafe }, leftover: { maxMm: leftMax, meanMm: leftN ? leftSum / leftN : 0, cells: leftN }, complete: { cells: incomplete, worstMm: worstIncomplete, where }, posts, spots1145 };
}
