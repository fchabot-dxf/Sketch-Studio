// tests/helpers/rough-contour-hunt.js — TASK 1076: the PARTS and the MEASURES of the Roughing / Contour bug hunt (tests/rough-contour-hunt-1076-node.test.js,
// tests/rough-contour-sim-1076-live.test.js). Every part is a closed triangle mesh BUILT HERE (never an owner's file).
//
// PARTS (PARTS below): name -> () => Float32Array triangles (tests/helpers/stl-mesh.js layout, mm, +Z up, x / y from 0).
// THE MEASURES compare what the app CARVES (the Review's / the simulation's wood: #core/relief-model buildRelief's level regions R_k, each carved to its depth)
// with the PART (the mesh itself, rasterised top-down: #core/height-map meshHeightGrid, the highest triangle over each node), on ONE node grid:
//   designRaster(tris, { cellMm, padMm })  -> the grid: s[k] = the part's surface depth below its top at node k (Infinity where no part: waste to any depth)
//   carveRaster(grid, levels)             -> c[k] = the deepest level region holding node k (0 = uncut); `levels` = buildRelief(...).levels ([{ depth, regions }])
//   fileCarveRaster(grid, cuts)           -> c[k] = the deepest THE FILE's cuts reach at node k, each with its own bit's shape (TASK 1082)
//   gouge(grid, c, { xyTolMm, edgeMm })   -> the worst CUT PAST THE SURFACE: max over nodes of c - (the deepest surface within xyTolMm of the node): a cut boundary
//                                            within xyTolMm of the true wall is forgiven (the slicer reads the part off a 0.1 mm grid); nodes within edgeMm of the
//                                            part's own side (where the mesh stops) are not judged
//   idealRoughing(grid, depths, { r, keep, xyTolMm }) -> per node the deepest roughing depth a POCKET at that depth must clear there: at depth d the bit (radius r)
//                                            may stand where it keeps `keep` (the allowance + the Origin's automatic offset) + xyTolMm off every part
//                                            surface shallower than d (the part read off the mesh, NOT the app's levels), and clears the opening of that:
//                                            what a pocket at d reaches (an independent model of "every spot that must be cleared is cleared")
//   missedArea(grid, c, ideal, tol)       -> mm² of the part's footprint where the carve is shallower than the ideal by more than tol (a missed band)
// The node grid is the mesh's own frame (x right, y UP); the app's world is x right, y DOWN (y negated: stl-import.js lands the part at x 0..w, y -h..0).
import { orientMesh } from '#core/stl-slice.js';
import { meshHeightGrid } from '#core/height-map.js';
import { regionsFromRings, offsetRegions, offsetPolygonRound, sweepPaths, unionRegions, ClipperLib, CLIP_SCALE } from '#core/plot/clip.js';
// TASK 1124: a contour line's CENTRE path, as the Origin offsets it: the line cleaned first (Clipper's CleanPolygon: a vertex within Clipper's grid of the line through its
// neighbours goes), else Clipper's offset of a concave vertex in line with its neighbours keeps a needle back to the vertex (a whole bit radius into the material: on the
// 0.05 mm levels of TASK 1124 such vertices are common; the Origin's own offset has no needle). (#core/stepped-cut.js drawnCentres: the same for the drawn path)
const lineCentres = (poly, amount, tolMm) => offsetPolygonRound(ClipperLib.Clipper.CleanPolygon(poly.map((p) => ({ X: Math.round(p.x * CLIP_SCALE), Y: Math.round(p.y * CLIP_SCALE) }))).map((v) => [v.X / CLIP_SCALE, v.Y / CLIP_SCALE]), amount, tolMm);
import { cutterProfile, isShapedCutter } from '#core/cutter-profile.js';
import * as M from './stl-mesh.js';

// ── parts ──
/** A watertight height-field part: the top z = f(x, y) over the grid xs x ys (ascending), four sides down to z = 0, a bottom fan. f > 0 everywhere. */
export function heightField(xs, ys, f) {
  const out = [];
  const tri = (a, b, c) => out.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  const P = (i, j) => [xs[i], ys[j], f(xs[i], ys[j])];
  const nx = xs.length - 1, ny = ys.length - 1;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1); tri(a, b, c); tri(a, c, d); }
  const ring = [];
  for (let i = 0; i < nx; i++) ring.push([i, 0]);
  for (let j = 0; j < ny; j++) ring.push([nx, j]);
  for (let i = nx; i > 0; i--) ring.push([i, ny]);
  for (let j = ny; j > 0; j--) ring.push([0, j]);
  const centre = [(xs[0] + xs[nx]) / 2, (ys[0] + ys[ny]) / 2, 0];
  ring.forEach(([i, j], k) => {
    const [i2, j2] = ring[(k + 1) % ring.length];
    const a = P(i, j), b = P(i2, j2), a0 = [a[0], a[1], 0], b0 = [b[0], b[1], 0];
    tri(a0, b0, b); tri(a0, b, a); tri(centre, b0, a0);
  });
  return new Float32Array(out);
}
const span = (a, b, n, extra = []) => [...new Set([...Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n), ...extra])].sort((p, q) => p - q);
const join = (...meshes) => { const out = new Float32Array(meshes.reduce((s, m) => s + m.length, 0)); let o = 0; for (const m of meshes) { out.set(m, o); o += m.length; } return out; };

/** The bowl: a 60 x 60 x 15 block with an elliptical bowl 20 mm in radius, 12 mm deep, at its centre (a part whose middle is lower). */
export function bowl() {
  const rings = [];
  for (let i = 0; i <= 24; i++) { const t = (11.5 * i) / 24; rings.push({ z: 15 - t, pts: M.circle(30, 30, 20 * Math.sqrt(1 - (t / 12) ** 2), 64) }); }
  return M.lofted({ outer: [{ z: 15, pts: M.rect(0, 0, 60, 60) }, { z: 0, pts: M.rect(0, 0, 60, 60) }], cavities: [{ rings }] });
}
export const PARTS = Object.freeze({
  /** a hemisphere R 20 standing on its flat base (z 0..20) */
  dome: () => M.dome(20, 24, 64),
  /** a cone: base R 20, 15 mm tall (a steady slope, 36.9 degrees) */
  cone: () => M.lofted({ outer: [{ z: 0, pts: M.circle(20, 20, 20, 64) }], apex: [20, 20, 15] }),
  /** a pyramid: 40 x 40 base, 12 mm tall (four flat 31 degree faces, four edges) */
  pyramid: () => M.lofted({ outer: [{ z: 0, pts: M.rect(0, 0, 40, 40) }], apex: [20, 20, 12] }),
  bowl,
  /** a steep (84 degree) 12 mm wall next to a gentle (5.7 degree) slope: z = 3 + 0.1 x for x < 30, up to 15 between x 30 and 31.25, 15 beyond; 60 x 40 */
  steepWall: () => heightField(span(0, 60, 60, [30, 31.25]), span(0, 40, 8), (x) => (x <= 30 ? 3 + 0.1 * x : x >= 31.25 ? 15 : 6 + (9 * (x - 30)) / 1.25)),
  /** a thin rib: a 60 x 40 x 5 plate with a 2 mm wide, 6 mm tall rib along y at x 29..31 (narrower than the bit) */
  thinRib: () => heightField(span(0, 60, 12, [28.98, 29, 31, 31.02]), span(0, 40, 4), (x) => (x >= 29 && x <= 31 ? 11 : x > 28.98 && x < 29 ? 5 + 6 * (x - 28.98) / 0.02 : x > 31 && x < 31.02 ? 11 - 6 * (x - 31) / 0.02 : 5)),
  /** two separate islands: two domes R 12 standing apart (no base between them) */
  twoIslands: () => join(M.dome(12, 16, 48, 12, 12), M.dome(12, 16, 48, 44, 12)),
  /** two islands CLOSER than the Contour's bit: two 10 x 10 blocks standing 6 mm on a 40 x 20 x 3 plate, 2 mm apart (x 8..18 and 20..30) */
  closeBlocks: () => heightField(span(0, 40, 8, [7.98, 8, 18, 18.02, 19.98, 20, 30, 30.02]), span(0, 20, 4, [4.98, 5, 15, 15.02]),
    (x, y) => { const inY = y >= 5 && y <= 15, inX = (x >= 8 && x <= 18) || (x >= 20 && x <= 30); return inY && inX ? 9 : 3; }),
  /** a part with a hole through it (and a vertical pocket): the 120 x 80 x 19 block of tests/helpers/stl-mesh.js */
  holeThrough: () => M.blockPocketHole(),
  /** the same block with the pocket's walls drafted 10 degrees (the slope rings' shape, here as an STL) */
  draftedPocket: () => M.draftedPocket(10),
});

// ── the rasters ──
/** The part's surface depth below its top on a node grid (header). padMm of empty nodes all round (the bit may stand there). block > 1: each node is the
 *  SHALLOWEST of block x block nodes of the 0.1 mm grid (cell = block x cellMm): a coarse grid that still sees a bump smaller than its cell (conservative). */
export function designRaster(tris, { cellMm = 0.1, padMm = 15, block = 1 } = {}) {
  const { P, zTop, sizeMm } = orientMesh(tris);
  const g = meshHeightGrid(P, { width: sizeMm.x, depth: sizeMm.y, cellMm });
  const b = Math.max(1, Math.round(block)), c = g.cell * b, pad = Math.ceil(padMm / c);
  const gw = Math.ceil(g.W / b), gh = Math.ceil(g.H / b);
  const W = gw + 2 * pad, H = gh + 2 * pad, s = new Float64Array(W * H).fill(Infinity);
  for (let j = 0; j < g.H; j++) for (let i = 0; i < g.W; i++) {
    const h = g.h[j * g.W + i];
    if (h === -Infinity) continue;
    const k = (Math.floor(j / b) + pad) * W + Math.floor(i / b) + pad;
    s[k] = Math.min(s[k], zTop - h);
  }
  // fine node i sits at (i - 0.5) * g.cell; coarse node I = the block of fine nodes b I .. b I + b - 1, at their centre: (I + off) * c
  const off = ((b - 1) / 2 - 0.5) / b;
  return { cell: c, W, H, pad, off, s, zTop, sizeMm, x: (i) => (i - pad + off) * c, y: (j) => (j - pad + off) * c,
    inBox: (i, j) => i > pad && j > pad && i < gw - 1 + pad && j < gh - 1 + pad };
}

/** c[k] = the deepest level region (WORLD rings, y down) holding node k; scanline even-odd per level over every ring of its regions. */
export function carveRaster(grid, levels) {
  const { W, H, cell } = grid, out = new Float64Array(W * H);
  const rowY = (j) => grid.y(j);
  for (const lv of [...levels].sort((a, b) => a.depth - b.depth)) {
    const rows = Array.from({ length: H }, () => []);
    for (const reg of lv.regions) for (const ring of [reg.outer, ...reg.holes]) {
      const n = ring.length;
      for (let a = 0; a < n; a++) {
        const p = ring[a], q = ring[(a + 1) % n];
        const y1 = -p[1], y2 = -q[1]; // world -> mesh frame
        if (y1 === y2) continue;
        const lo = Math.min(y1, y2), hi = Math.max(y1, y2);
        const j0 = Math.max(0, Math.ceil(lo / cell + grid.pad - grid.off)), j1 = Math.min(H - 1, Math.floor(hi / cell + grid.pad - grid.off));
        for (let j = j0; j <= j1; j++) { const y = rowY(j); if (y < lo || y >= hi) continue; rows[j].push(p[0] + ((y - y1) / (y2 - y1)) * (q[0] - p[0])); }
      }
    }
    for (let j = 0; j < H; j++) {
      const xs = rows[j].sort((a, b) => a - b);
      for (let t = 0; t + 1 < xs.length; t += 2) {
        const i0 = Math.max(0, Math.ceil(xs[t] / cell + grid.pad - grid.off)), i1 = Math.min(W - 1, Math.floor(xs[t + 1] / cell + grid.pad - grid.off));
        for (let i = i0; i <= i1; i++) { const x = grid.x(i); if (x >= xs[t] && x < xs[t + 1]) { const k = j * W + i; if (lv.depth > out[k]) out[k] = lv.depth; } }
      }
    }
  }
  return out;
}

// squared Euclidean distance transform (Felzenszwalb-Huttenlocher) of a source mask, in nodes²
function edt(mask, W, H) {
  const INF = 1e20, f = new Float64Array(Math.max(W, H)), d = new Float64Array(Math.max(W, H)), v = new Int32Array(Math.max(W, H)), z = new Float64Array(Math.max(W, H) + 1);
  const out = new Float64Array(W * H);
  for (let k = 0; k < W * H; k++) out[k] = mask[k] ? 0 : INF;
  const pass = (n, get, set) => {
    for (let q = 0; q < n; q++) f[q] = get(q);
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < n; q++) {
      let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) ** 2 + f[v[k]]; }
    for (let q = 0; q < n; q++) set(q, d[q]);
  };
  for (let i = 0; i < W; i++) pass(H, (q) => out[q * W + i], (q, val) => { out[q * W + i] = val; });
  for (let j = 0; j < H; j++) pass(W, (q) => out[j * W + q], (q, val) => { out[j * W + q] = val; });
  return out;
}

/** THE FILE's carve (no drawing tolerance): per depth the region an END MILL cuts along each derived cut, at `tolMm` (Clipper round joins): a pocket (a
 *  Roughing level: outerPoly + holePolys) = the region kept back by the bit radius + the Origin's offset (rec.autoOffset) + the cut offset, opened by the
 *  radius (TASK 452's pocket rule); a loop cut = the disc swept along its centre path (Outside: the loop grown by radius + offset; Inside: shrunk; On line:
 *  the loop itself). A ball nose / V-bit removes less than its end mill cylinder, so a gouge-free end mill carve is gouge-free for them too.
 *  -> [{ depth, regions }] for carveRaster. */
export function fileCarveLevels(cuts, tolMm = 0.01) {
  const ringOf = (poly) => [...poly.map((p) => [p.x, p.y]), [poly[0].x, poly[0].y]];
  const byDepth = new Map();
  for (const c of cuts) {
    const rec = c.rec || {}, d = Number(c.terrace ? c.terrace.depth : rec.cutDepth);
    const r = (Number(rec.toolDia) || 0) / 2, off = Number(rec.cutOffset) || 0, m = Number(rec.autoOffset) || 0;
    if (!(d > 0) || !(r > 0)) continue;
    let regs;
    if (c.isCompound) {
      const reg = regionsFromRings([ringOf(c.outerPoly), ...(c.holePolys || []).map(ringOf)], 'evenodd');
      regs = offsetRegions(offsetRegions(reg, -(r + m + off), tolMm), r, tolMm);
    } else if (c.polygon) {
      const t = c.rec.cutType;
      const centres = t === 'online' ? [c.polygon.map((p) => [p.x, p.y])] : lineCentres(c.polygon, (t === 'exterior' ? 1 : -1) * (r + off), tolMm);
      const closed = !(t === 'online' && c.centers && c.centers[0] && c.centers[0].closed === false); // TASK 1143: a relief Roughing's loop may be an OPEN line (its path has no closing Z)
      regs = sweepPaths(centres.map((pts) => ({ points: pts, closed })), r, tolMm);
    } else continue;
    byDepth.set(d, [...(byDepth.get(d) || []), ...regs]);
  }
  return [...byDepth.entries()].map(([depth, regions]) => ({ depth, regions: unionRegions(regions) })); // one union per depth: carveRaster fills even-odd
}

/** TASK 1082: THE FILE's carve on the grid with EACH BIT'S OWN SHAPE (a Contour placed for its ball nose / V-bit sits nearer the wall than its end mill
 *  cylinder would allow: reading it as an end mill is no longer an upper bound of what it cuts): c[k] = the deepest any cut reaches at node k. A flat end
 *  mill's cut (and every pocket) as fileCarveLevels; a shaped bit's loop cut stamped along its centre path (as fileCarveLevels finds it: the Origin's offset):
 *  at distance x from the path the bit cuts to depth - h(x), its declared profile (#core/cutter-profile.js cutterProfile: the same function the Review
 *  carves with), every node within the bit's reach. */
export function fileCarveRaster(grid, cuts, tolMm = 0.01) {
  const shaped = (c) => !c.isCompound && c.polygon && isShapedCutter(c.rec && c.rec.cutterShape);
  const out = carveRaster(grid, fileCarveLevels(cuts.filter((c) => !shaped(c)), tolMm));
  const { W, H, cell, pad, off } = grid;
  for (const c of cuts.filter(shaped)) {
    const rec = c.rec, d = Number(c.terrace ? c.terrace.depth : rec.cutDepth), r = (Number(rec.toolDia) || 0) / 2, o = Number(rec.cutOffset) || 0, t = rec.cutType;
    const prof = cutterProfile(rec.cutterShape, rec.toolDia, rec.cutterAngle, d, rec);
    if (!(d > 0) || !(r > 0) || !prof) continue;
    const centres = t === 'online' ? [c.polygon.map((p) => [p.x, p.y])] : lineCentres(c.polygon, (t === 'exterior' ? 1 : -1) * (r + o), tolMm);
    const X = prof.xMax;
    for (const ring of centres) for (let s = 0; s + 1 < ring.length; s++) {
      const ax = ring[s][0], ay = -ring[s][1], bx = ring[s + 1][0], by = -ring[s + 1][1]; // world -> mesh frame
      const vx = bx - ax, vy = by - ay, L = vx * vx + vy * vy;
      const i0 = Math.max(0, Math.ceil((Math.min(ax, bx) - X) / cell + pad - off)), i1 = Math.min(W - 1, Math.floor((Math.max(ax, bx) + X) / cell + pad - off));
      const j0 = Math.max(0, Math.ceil((Math.min(ay, by) - X) / cell + pad - off)), j1 = Math.min(H - 1, Math.floor((Math.max(ay, by) + X) / cell + pad - off));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = grid.x(i), y = grid.y(j);
        const u = L ? Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / L)) : 0, dist = Math.hypot(x - ax - u * vx, y - ay - u * vy);
        if (dist > X) continue;
        const k = j * W + i, depth = prof.depthAt(dist);
        if (depth > out[k]) out[k] = depth;
      }
    }
  }
  return out;
}

/** TASK 1084 (merged in 1082): the Review's / the simulation's carve is a height GRID (#core/relief-model.js buildRelief: `grid` { x0, y0, dx, dy, nx, ny, hc, idx },
 *  hc = the carved height, 0 = the top): c[k] = its depth at the grid point nearest node k (world y = - the mesh frame's). */
export function reliefRaster(grid, rel) {
  const g = rel.grid, out = new Float64Array(grid.W * grid.H);
  for (let j = 0; j < grid.H; j++) for (let i = 0; i < grid.W; i++) {
    const x = grid.x(i), y = -grid.y(j), a = Math.round((x - g.x0) / g.dx), b = Math.round((y - g.y0) / g.dy);
    out[j * grid.W + i] = a < 0 || b < 0 || a >= g.nx || b >= g.ny ? 0 : Math.max(0, -g.hc[g.idx(a, b)]);
  }
  return out;
}

/** The worst cut past the part's surface (mm) and where (header). */
export function gouge(grid, c, { xyTolMm = 0.1, edgeMm = 0 } = {}) {
  const { W, H, cell, s } = grid, R = Math.ceil(xyTolMm / cell - 1e-9);
  let worst = 0, at = null, area = 0;
  let nearEdge = null; // edgeMm > 0: the nodes within edgeMm of where the part stops (its side walls: the slicer reads them off the grid's half cell) are not judged
  if (edgeMm > 0) { const empty = new Uint8Array(W * H); for (let k = 0; k < W * H; k++) empty[k] = Number.isFinite(s[k]) ? 0 : 1; const de = edt(empty, W, H); nearEdge = (k) => de[k] < (edgeMm / cell) ** 2; }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i, d = c[k];
    if (!(d > 0) || s[k] >= d || (nearEdge && nearEdge(k))) continue;
    let best = s[k];
    for (let b = -R; b <= R && best < d; b++) for (let a = -R; a <= R; a++) {
      if ((a * a + b * b) * cell * cell > xyTolMm * xyTolMm + 1e-12) continue;
      const ii = i + a, jj = j + b;
      if (ii < 0 || jj < 0 || ii >= W || jj >= H) continue;
      if (s[jj * W + ii] > best) best = s[jj * W + ii];
    }
    const g = d - best;
    if (g > 1e-6) { area += cell * cell; if (g > worst) { worst = g; at = { x: +grid.x(i).toFixed(2), worldY: +(-grid.y(j)).toFixed(2), carved: +d.toFixed(3), surface: +s[k].toFixed(3) }; } }
  }
  return { worst, at, area };
}

/** Per node the deepest of `depths` a pocket there must clear (header). */
export function idealRoughing(grid, depths, { r, keep, xyTolMm = 0.15 }) {
  const { W, H, cell, s } = grid, out = new Float64Array(W * H);
  const e = (keep + xyTolMm + r) / cell, rr = (r / cell) ** 2;
  for (const d of [...depths].sort((a, b) => a - b)) {
    const material = new Uint8Array(W * H);
    for (let k = 0; k < W * H; k++) material[k] = s[k] < d - 1e-6 ? 1 : 0;
    const dm = edt(material, W, H);
    const centre = new Uint8Array(W * H);
    for (let k = 0; k < W * H; k++) centre[k] = dm[k] > e * e ? 1 : 0;
    const dc = edt(centre, W, H);
    for (let k = 0; k < W * H; k++) if (dc[k] <= rr + 1e-9) out[k] = d;
  }
  return out;
}

/** mm² (on the part's footprint) where the carve is shallower than the ideal by more than tol, and the worst such node. */
export function missedArea(grid, c, ideal, tol = 0.01) {
  const { W, H, cell } = grid;
  let area = 0, worst = 0, at = null;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i;
    if (!Number.isFinite(grid.s[k])) continue; // only the part's own footprint (outside it the board may not exist: an STL's Stock is its silhouette)
    const m = ideal[k] - c[k];
    if (m > tol) { area += cell * cell; if (m > worst) { worst = m; at = { x: +grid.x(i).toFixed(2), worldY: +(-grid.y(j)).toFixed(2), ideal: ideal[k], carved: c[k] }; } }
  }
  return { area, worst, at };
}

/** The finish left on the part (mm, vertical): percentiles of s - c over the part's nodes (s finite), the worst and where. */
export function leftover(grid, c) {
  const { W, H, s } = grid, v = [];
  let worst = 0, at = null;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i;
    if (!Number.isFinite(s[k])) continue;
    const l = Math.max(0, s[k] - c[k]);
    v.push(l);
    if (l > worst) { worst = l; at = { x: +grid.x(i).toFixed(2), worldY: +(-grid.y(j)).toFixed(2), surface: +s[k].toFixed(3), carved: c[k] }; }
  }
  v.sort((a, b) => a - b);
  const q = (p) => (v.length ? +v[Math.min(v.length - 1, Math.floor(p * v.length))].toFixed(3) : 0);
  return { p50: q(0.5), p95: q(0.95), worst: +worst.toFixed(3), at };
}
