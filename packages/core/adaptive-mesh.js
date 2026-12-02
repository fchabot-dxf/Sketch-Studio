// packages/core/adaptive-mesh.js — TASK 1094 (owner 2026-12-01, idea 1 of the DDCS / b-spline survey): the MACHINED PART as ONE closed, ADAPTIVE triangle mesh built
// from a carved grid (#core heightmap-carve), for the Fusion part (apps/shaper/src/fusion-part.js sends it: SELECTION-BRIDGE 10.4, the mesh form). PURE: no DOM.
//
// THE TOP: the grid's heights (TASK 1095: #core heightmap-carve meshZ, the exact carve) and floors, by the SETTLED RULE (heightmap-carve quadClass / isoFromHigh, the same rule as
// #core relief-model createSettledBuilder): a quad on TWO crisp floors is cut by marching squares into its two floors and a VERTICAL wall between (the iso point
// on each edge from the low point's coverage); every other quad is the displaced grid, here ADAPTIVE: an RTIN (right-triangulated irregular network, the Martini
// scheme) over the grid's own points, PORTED from the owner's b-spline generator (D:/APPS/b-spline-generator-web-addin, bspline-frame-builder/b-spline-gen/html/
// core/preview/adaptive-mesh.js adaptiveGridIndices: its strict error check, the split flags shared across a hypotenuse, the virtual (2^k + 1)^2 square, the
// boundary kept at full resolution): a triangle is kept only if EVERY grid point inside it lies within `maxErrorMm` of its plane (vertically), so a flat floor or
// a gentle slope takes few big triangles and a ball's scallops keep full resolution. A crisp quad, and a smooth quad beside one (it takes the step's point on
// their edge: fanned from its centre, the two gap triangles of the settled builder close the step), are FORCED to full resolution. A through point is drawn at
// the board's bottom (the add-in's rule, SELECTION-BRIDGE 10.1: the part has no holes).
// TASK 1095 (BUG-860): the heights are the EXACT carve (#core heightmap-carve meshZ: each point's crisp floor), and a smooth cell a sloped bit's RIM crosses
// (heightmap-carve createRimRule: a ball's crease on the board's top or a floor, its shank wall) is SPLIT along it: its pieces at their exact heights and the
// wall between, its corners vertices of every triangle round them (the RTIN's `corners`).
// THE SOLID: the top, the four sides (each point of the grid's edge, and each wall's point on it, down to the bottom) and the bottom: ONE closed mesh, watertight
// (every edge in exactly two triangles, before the normals split the vertices), wound counter-clockwise seen from outside.
// THE NORMALS: CREASED (b-spline's core/preview/frame-mesh.js creasedNormals, ported): each corner averages (area-weighted) the faces round its vertex whose
// normal is within `creaseDeg` of its own face's; a vertex whose corners differ is split (a wall's edge stays sharp, a ball's flank smooth).
// FRAME: the GRID's, millimetres: x, y as the grid's points (x0 + i dx, y0 + j dy), z = the height (0 = the board's top, -T its bottom), right-handed, z up.
// The caller maps it to its own frame (fusion-part.js: the add-in's Y-up frame flips y and the winding).
import { meshZ, quadClass, isoFromHigh, LEVEL_EPS, createRimRule, RIM } from './heightmap-carve.js';

/** The mesh's declared values: the largest vertical distance (mm) from any grid point to the adaptive surface (the carve's mesh tolerance, #core heightmap-carve
 *  RIM.tolMm: the rim rule's too); the crease angle (degrees) of the normals; how far
 *  (a fraction of the edge) a wall's point stays inside its edge so every piece keeps an area (the add-in's ISO_EDGE_MARGIN, SELECTION-BRIDGE 10.2). */
export const ADAPTIVE_MESH = Object.freeze({ maxErrorMm: RIM.tolMm, creaseDeg: 30, isoMargin: 1e-3 });

/**
 * THE RTIN (b-spline adaptiveGridIndices, ported): the adaptive triangles of an nx x ny height grid `z` (z[j * nx + i]) as grid points [ax, ay, bx, by, cx, cy]
 * (a, b the hypotenuse, c the right angle) handed to `emit`, crack-free (a conforming triangulation: the split flags are shared across each hypotenuse).
 * A triangle is split while a grid point inside it (its edges included) lies more than `maxError` from its plane, it touches a `forced` point (Uint8Array per
 * point, 1: keep full resolution round it), a `corners` point (TASK 1095: 1: a vertex of every triangle round it, of any size) lies inside it or on an edge
 * of it, it has an edge on the grid's boundary, or it straddles the grid's edge. The leaves are half cells.
 */
export function rtinTriangles(z, nx, ny, { maxError = ADAPTIVE_MESH.maxErrorMm, forced = null, corners = null, emit }) {
  if (nx < 2 || ny < 2) return;
  const maxI = nx - 1, maxJ = ny - 1;
  let tile = 1;
  while (tile < Math.max(maxI, maxJ)) tile *= 2;
  const size = tile + 1, split = new Uint8Array(size * size);
  const onLine = (p, q, r, line) => (p === line) + (q === line) + (r === line) >= 2;
  const exceeds = (ax, ay, bx, by, cx, cy) => {
    const ux = ax - cx, uy = ay - cy, vx = bx - cx, vy = by - cy, L2 = ux * ux + uy * uy;
    const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx), y0 = Math.min(ay, by, cy), y1 = Math.max(ay, by, cy);
    const za = z[ay * nx + ax], zb = z[by * nx + bx], zc = z[cy * nx + cx];
    for (let y = y0; y <= y1; y++) {
      const dy = y - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx, sn = dx * ux + dy * uy, tn = dx * vx + dy * vy;
        if (sn < 0 || tn < 0 || sn + tn > L2) continue;
        const k = y * nx + x;
        if (forced && forced[k]) return true;
        if (corners && corners[k] && !((x === ax && y === ay) || (x === bx && y === by) || (x === cx && y === cy))) return true;
        if (Math.abs(z[k] - (zc + (sn / L2) * (za - zc) + (tn / L2) * (zb - zc))) > maxError) return true;
      }
    }
    return false;
  };
  // phase 1, bottom-up one depth at a time (the finest parents first), so each child's flag is final before its parent reads it
  const flag = (ax, ay, bx, by, cx, cy) => {
    const mid = ((ay + by) >> 1) * size + ((ax + bx) >> 1);
    if (split[mid]) return;
    if (Math.max(ax, bx, cx) > maxI || Math.max(ay, by, cy) > maxJ) { split[mid] = 1; return; }
    if (onLine(ax, bx, cx, 0) || onLine(ax, bx, cx, maxI) || onLine(ay, by, cy, 0) || onLine(ay, by, cy, maxJ)) { split[mid] = 1; return; }
    if (!(Math.abs(ax - cx) === 1 && Math.abs(ay - cy) === 1)
      && (split[((ay + cy) >> 1) * size + ((ax + cx) >> 1)] || split[((by + cy) >> 1) * size + ((bx + cx) >> 1)])) { split[mid] = 1; return; }
    if (exceeds(ax, ay, bx, by, cx, cy)) split[mid] = 1;
  };
  const descend = (ax, ay, bx, by, cx, cy, depth) => {
    if (Math.min(ax, bx, cx) > maxI || Math.min(ay, by, cy) > maxJ) return;
    if (depth === 0) { flag(ax, ay, bx, by, cx, cy); return; }
    const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
    descend(cx, cy, ax, ay, mx, my, depth - 1);
    descend(bx, by, cx, cy, mx, my, depth - 1);
  };
  const leafDepth = 2 * Math.round(Math.log2(tile));
  for (let depth = leafDepth - 1; depth >= 0; depth--) {
    descend(0, 0, tile, tile, tile, 0, depth);
    descend(tile, tile, 0, 0, 0, tile, depth);
  }
  // phase 2, top-down: the kept triangles
  const walk = (ax, ay, bx, by, cx, cy) => {
    if (Math.min(ax, bx, cx) > maxI || Math.min(ay, by, cy) > maxJ) return;
    const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
    if (Math.abs(ax - cx) + Math.abs(ay - cy) > 1 && split[my * size + mx]) { walk(cx, cy, ax, ay, mx, my); walk(bx, by, cx, cy, mx, my); }
    else if (Math.max(ax, bx, cx) <= maxI && Math.max(ay, by, cy) <= maxJ) emit(ax, ay, bx, by, cx, cy);
  };
  walk(0, 0, tile, tile, tile, 0);
  walk(tile, tile, 0, 0, 0, tile);
}

/**
 * CREASED NORMALS (b-spline core/preview/frame-mesh.js creasedNormals, ported): indexed triangles -> { positions, normals (Float32Array), indices (Uint32Array),
 * source (Int32Array: the input vertex each output vertex came from) }. Each face corner averages (area-weighted) the normals of the faces round its vertex within
 * `creaseDeg` of its own face's; corners of one vertex that end with different normals get separate vertices.
 */
export function creasedNormals(positions, index, creaseDeg = ADAPTIVE_MESH.creaseDeg) {
  const cosMax = Math.cos((creaseDeg * Math.PI) / 180);
  const nv = positions.length / 3, nc = index.length, nf = nc / 3;
  const fn = new Float64Array(nf * 3), fa = new Float64Array(nf);
  for (let f = 0; f < nf; f++) {
    const a = 3 * index[3 * f], b = 3 * index[3 * f + 1], c = 3 * index[3 * f + 2];
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, w = ux * vy - uy * vx, len = Math.hypot(x, y, w);
    fa[f] = len / 2;
    if (len > 0) { fn[3 * f] = x / len; fn[3 * f + 1] = y / len; fn[3 * f + 2] = w / len; }
  }
  const rowStart = new Int32Array(nv + 1);
  for (let k = 0; k < nc; k++) rowStart[index[k] + 1]++;
  for (let v = 0; v < nv; v++) rowStart[v + 1] += rowStart[v];
  const fill = rowStart.slice(0, nv), corners = new Int32Array(nc);
  for (let k = 0; k < nc; k++) corners[fill[index[k]]++] = k;
  const outIndex = new Uint32Array(nc), outPos = new Float32Array(nc * 3), outN = new Float32Array(nc * 3), source = new Int32Array(nc);
  let nOut = 0;
  const made = [], seenMask = new Int32Array(32), seenId = new Int32Array(32);
  for (let v = 0; v < nv; v++) {
    const r0 = rowStart[v], r1 = rowStart[v + 1], masks = r1 - r0 <= 31;
    let nm = 0, ns = 0;
    for (let r = r0; r < r1; r++) {
      const f = (corners[r] / 3) | 0, fx = fn[3 * f], fy = fn[3 * f + 1], fz = fn[3 * f + 2];
      let x = 0, y = 0, w = 0, mask = 0;
      for (let q = r0; q < r1; q++) {
        const h = (corners[q] / 3) | 0;
        if (h !== f && fx * fn[3 * h] + fy * fn[3 * h + 1] + fz * fn[3 * h + 2] < cosMax) continue;
        x += fn[3 * h] * fa[h]; y += fn[3 * h + 1] * fa[h]; w += fn[3 * h + 2] * fa[h];
        if (masks) mask |= 1 << (q - r0);
      }
      let id = -1;
      if (masks) for (let s = 0; s < ns; s++) if (seenMask[s] === mask) { id = seenId[s]; break; }
      if (id < 0) {
        const len = Math.hypot(x, y, w) || 1;
        x /= len; y /= len; w /= len;
        for (let m = 0; m < nm; m++) if (Math.abs(made[4 * m] - x) < 1e-9 && Math.abs(made[4 * m + 1] - y) < 1e-9 && Math.abs(made[4 * m + 2] - w) < 1e-9) { id = made[4 * m + 3]; break; }
        if (id < 0) {
          id = nOut++;
          made[4 * nm] = x; made[4 * nm + 1] = y; made[4 * nm + 2] = w; made[4 * nm + 3] = id; nm++;
          outPos[3 * id] = positions[3 * v]; outPos[3 * id + 1] = positions[3 * v + 1]; outPos[3 * id + 2] = positions[3 * v + 2];
          outN[3 * id] = x; outN[3 * id + 1] = y; outN[3 * id + 2] = w;
          source[id] = v;
        }
        if (masks) { seenMask[ns] = mask; seenId[ns] = id; ns++; }
      }
      outIndex[corners[r]] = id;
    }
  }
  return { positions: outPos.slice(0, 3 * nOut), normals: outN.slice(0, 3 * nOut), indices: outIndex, source: source.slice(0, nOut) };
}

/**
 * partMesh(g, { maxErrorMm, creaseDeg }) -> { positions (Float32Array xyz), normals (Float32Array, unit), indices (Uint32Array, 3 per triangle), closed
 * ({ positions (Float64Array), indices }: the same mesh before the normals split its vertices: watertight by index), stats { triangles, vertices, cells, crisp,
 * fanned, rtin, ms } } for a carved grid `g` (#core heightmap-carve). See the header.
 */
export function partMesh(g, { maxErrorMm = ADAPTIVE_MESH.maxErrorMm, creaseDeg = ADAPTIVE_MESH.creaseDeg } = {}) {
  const t0 = performance.now();
  const { nx, ny, dx, dy, x0, y0, T } = g, N = nx * ny, CX = nx - 1, CY = ny - 1, m = ADAPTIVE_MESH.isoMargin;
  const z = new Float64Array(N);
  for (let k = 0; k < N; k++) z[k] = Math.max(-T, meshZ(g, k));
  const X = (i) => x0 + i * dx, Y = (j) => y0 + j * dy;
  // the cells: 2 = crisp (the settled rule's two floors), 3 = smooth, 1 = one floor (an open one too: drawn at the bottom)
  const cls = new Uint8Array(CX * CY);
  for (let j = 0; j < CY; j++) for (let i = 0; i < CX; i++) { const c = quadClass(g, z, i, j); cls[j * CX + i] = c === 0 ? 1 : c; }
  const cellAt = (i, j) => (i < 0 || j < 0 || i >= CX || j >= CY ? 0 : cls[j * CX + i]);
  // the four edges of cell (i, j) in order round it (counter-clockwise, z up): [corner a, corner b, neighbour cell i, j, outward x, y]
  const edgesOf = (i, j) => [
    [j * nx + i, j * nx + i + 1, i, j - 1, 0, -1], [j * nx + i + 1, (j + 1) * nx + i + 1, i + 1, j, 1, 0],
    [(j + 1) * nx + i + 1, (j + 1) * nx + i, i, j + 1, 0, 1], [(j + 1) * nx + i, j * nx + i, i - 1, j, -1, 0]];
  const stepped = (ka, kb) => Math.abs(z[ka] - z[kb]) > LEVEL_EPS;
  // TASK 1095: a smooth cell an exact RIM crosses (#core heightmap-carve createRimRule: the rim rule) is split along it (rimc)
  const rule = createRimRule(g), rimc = new Uint8Array(CX * CY);
  for (let j = 0; j < CY; j++) for (let i = 0; i < CX; i++) {
    if (cls[j * CX + i] !== 3) continue;
    const a = j * nx + i;
    if (rule.edge(a, a + 1) || rule.edge(a + 1, a + nx + 1) || rule.edge(a + nx, a + nx + 1) || rule.edge(a, a + nx)) rimc[j * CX + i] = 1;
  }
  // a smooth cell beside a crisp one across a stepped edge is FANNED (it takes the step's point), unless the rim splits it (its ring takes the point)
  const fan = new Uint8Array(CX * CY);
  for (let j = 0; j < CY; j++) for (let i = 0; i < CX; i++) {
    if (cls[j * CX + i] !== 3 || rimc[j * CX + i]) continue;
    for (const [ka, kb, ni, nj] of edgesOf(i, j)) if (cellAt(ni, nj) === 2 && stepped(ka, kb)) { fan[j * CX + i] = 1; break; }
  }
  const forced = new Uint8Array(N), corners = new Uint8Array(N);
  for (let j = 0; j < CY; j++) for (let i = 0; i < CX; i++) if (cls[j * CX + i] === 2 || fan[j * CX + i]) { const a = j * nx + i; forced[a] = forced[a + 1] = forced[a + nx] = forced[a + nx + 1] = 1; }
  // a rim cell's corners are vertices of every triangle round them (so no larger triangle covers the cell: it is drawn as its pieces), the triangles there as
  // large as the tolerance allows
  for (let j = 0; j < CY; j++) for (let i = 0; i < CX; i++) if (rimc[j * CX + i]) { const a = j * nx + i; corners[a] = corners[a + 1] = corners[a + nx] = corners[a + nx + 1] = 1; }

  // vertices (grid points on demand; the steps' points by edge and level) and triangles
  const P = [], I = [];
  const add = (x, y, w) => { P.push(x, y, w); return P.length / 3 - 1; };
  const gv = new Int32Array(N).fill(-1);
  const vtx = (k) => (gv[k] >= 0 ? gv[k] : (gv[k] = add(X(k % nx), Y((k - (k % nx)) / nx), z[k])));
  // a stepped edge's point: the iso place from its HIGH end (the low point's coverage), kept `m` inside the edge; key = the edge's ends (lower index first)
  const isoV = new Map();
  const isoPlace = (ka, kb) => { // { x, y, s (fraction from the lower-index end), zHi, zLo, zMid }
    const lo = Math.min(ka, kb), hi = Math.max(ka, kb), high = z[lo] > z[hi] ? lo : hi, low = high === lo ? hi : lo;
    const len = hi - lo === 1 ? dx : dy;
    const t = Math.min(1 - m, Math.max(m, isoFromHigh(g, low, len))), s = high === lo ? t : 1 - t;
    const xa = X(lo % nx), ya = Y((lo - (lo % nx)) / nx), xb = X(hi % nx), yb = Y((hi - (hi % nx)) / nx);
    return { x: xa + (xb - xa) * s, y: ya + (yb - ya) * s, zHi: z[high], zLo: z[low], zMid: z[lo] + (z[hi] - z[lo]) * s };
  };
  const iso = (ka, kb, level) => { // level 0: the high floor, 1: the low floor, 2: on the smooth neighbour's straight edge
    const key = (Math.min(ka, kb) * 2 + (Math.max(ka, kb) - Math.min(ka, kb) === 1 ? 0 : 1)) * 3 + level;
    let v = isoV.get(key);
    if (v === undefined) { const p = isoPlace(ka, kb); v = add(p.x, p.y, level === 0 ? p.zHi : level === 1 ? p.zLo : p.zMid); isoV.set(key, v); }
    return v;
  };
  // TASK 1095: a rim point (a crossing's side: its key, one vertex per key) and a rim cell's ring point (a grid point, a crossing side, a crisp neighbour's iso
  // point at its straight edge's height, a junction's centre) as a vertex
  const rimV = new Map();
  const ringV = (p) => {
    if (p.iso) return iso(p.iso[0], p.iso[1], 2);
    if (typeof p.key === 'number') return vtx(p.key);
    if (p.key === null) return add(p.x, p.y, p.z);
    let v = rimV.get(p.key);
    if (v === undefined) { v = add(p.x, p.y, Math.max(-T, p.z)); rimV.set(p.key, v); }
    return v;
  };
  // a triangle facing (nx, ny, nz) (its winding chosen from its geometry)
  const tri = (a, b, c, fx, fy, fz) => {
    const ux = P[3 * b] - P[3 * a], uy = P[3 * b + 1] - P[3 * a + 1], uz = P[3 * b + 2] - P[3 * a + 2];
    const vx = P[3 * c] - P[3 * a], vy = P[3 * c + 1] - P[3 * a + 1], vz = P[3 * c + 2] - P[3 * a + 2];
    if ((uy * vz - uz * vy) * fx + (uz * vx - ux * vz) * fy + (ux * vy - uy * vx) * fz >= 0) I.push(a, b, c); else I.push(a, c, b);
  };
  const up = (a, b, c) => tri(a, b, c, 0, 0, 1);
  const fanUp = (ring) => { for (let s = 1; s + 1 < ring.length; s++) up(ring[0], ring[s], ring[s + 1]); };
  // two vertical chains (each from its top down) zipped into triangles facing (fx, fy)
  const ladder = (A, B, fx, fy) => {
    let a = 0, b = 0;
    while (a < A.length - 1 || b < B.length - 1) {
      if (b === B.length - 1 || (a < A.length - 1 && P[3 * A[a + 1] + 2] >= P[3 * B[b + 1] + 2])) { tri(A[a], B[b], A[a + 1], fx, fy, 0); a++; }
      else { tri(A[a], B[b], B[b + 1], fx, fy, 0); b++; }
    }
  };
  const stats = { cells: CX * CY, crisp: 0, fanned: 0, rtin: 0, rim: 0, junctions: 0 };

  // THE TOP, adaptive: the RTIN's triangles; a forced cell's leaves give way to its crisp quad / its fan (drawn once below)
  rtinTriangles(z, nx, ny, {
    maxError: maxErrorMm, forced, corners,
    emit(ax, ay, bx, by, cx, cy) {
      const ci = Math.min(ax, bx, cx), cj = Math.min(ay, by, cy);
      if (Math.abs(ax - cx) + Math.abs(ay - cy) === 1 && (cls[cj * CX + ci] === 2 || fan[cj * CX + ci] || rimc[cj * CX + ci])) return;
      stats.rtin++;
      up(vtx(ay * nx + ax), vtx(by * nx + bx), vtx(cy * nx + cx));
    },
  });
  for (let j = 0; j < CY; j++) for (let i = 0; i < CX; i++) {
    const c = j * CX + i;
    if (cls[c] === 2) { stats.crisp++; crispCell(i, j); }
    else if (rimc[c]) { // TASK 1095: split along the rim: its pieces (each one surface) and the wall between
      stats.rim++;
      const E = edgesOf(i, j), cut = rule.cell(i, j, (ka, kb, e) => cellAt(E[e][2], E[e][3]) === 2 && stepped(ka, kb));
      if (cut.fan) stats.junctions++;
      const V = (p) => (p.v === undefined ? (p.v = ringV(p)) : p.v); // (each ring point once: a junction's centre is one vertex)
      for (const poly of cut.polys) fanUp(poly.map(V));
      for (const { quad, f } of cut.walls) {
        const [p1, q1, q2, p2] = quad.map(V);
        if (p1 !== q1 && q1 !== q2 && p1 !== q2) tri(p1, q1, q2, f[0], f[1], 0);
        if (p1 !== q2 && q2 !== p2 && p1 !== p2) tri(p1, q2, p2, f[0], f[1], 0);
      }
    } else if (fan[c]) { // the smooth cell fanned from its centre, the step's point on each edge it shares with a crisp cell (at the height of its straight edge)
      stats.fanned++;
      const ring = [], E = edgesOf(i, j);
      let zs = 0;
      for (const [ka, kb, ni, nj] of E) { ring.push(vtx(ka)); zs += z[ka]; if (cellAt(ni, nj) === 2 && stepped(ka, kb)) ring.push(iso(ka, kb, 2)); }
      const C = add(X(i) + dx / 2, Y(j) + dy / 2, zs / 4);
      for (let s = 0; s < ring.length; s++) up(C, ring[s], ring[(s + 1) % ring.length]);
    }
  }
  // a crisp cell (#core relief-model createSettledBuilder crispQuad's geometry): its two floors, its wall(s), and the gap triangles toward a smooth neighbour
  function crispCell(i, j) {
    const E = edgesOf(i, j), ks = E.map((e) => e[0]);
    const hi = Math.max(...ks.map((k) => z[k])), lo = Math.min(...ks.map((k) => z[k]));
    const isHi = ks.map((k) => z[k] > (hi + lo) / 2);
    const isoAt = E.map(([ka, kb]) => (stepped(ka, kb) ? { ka, kb } : null));
    const saddle = isHi[0] === isHi[2] && isHi[1] === isHi[3] && isHi[0] !== isHi[1];
    const lvl = (e, high) => iso(isoAt[e].ka, isoAt[e].kb, high ? 0 : 1);
    if (saddle) { // the LOW side joins through the middle: each high corner is its own triangle
      const ring = [];
      for (let e = 0; e < 4; e++) {
        if (isHi[e]) up(vtx(ks[e]), lvl(e, true), lvl((e + 3) % 4, true)); else ring.push(vtx(ks[e]));
        if (isoAt[e]) ring.push(lvl(e, false));
      }
      fanUp(ring);
    } else {
      const hiR = [], loR = [];
      for (let e = 0; e < 4; e++) { (isHi[e] ? hiR : loR).push(vtx(ks[e])); if (isoAt[e]) { hiR.push(lvl(e, true)); loR.push(lvl(e, false)); } }
      fanUp(hiR); fanUp(loR);
    }
    // the walls: between two step points, from the high floor down to the low, facing the low side; each end also passes through its point on a smooth
    // neighbour's straight edge (the gap triangles' vertex) so every edge is shared
    const chain = (e) => { const { ka, kb } = isoAt[e], [, , ni, nj] = E[e], out = [iso(ka, kb, 0)]; if (cellAt(ni, nj) === 3) out.push(iso(ka, kb, 2)); out.push(iso(ka, kb, 1)); return out; };
    const segs = saddle ? [0, 1, 2, 3].filter((e) => isHi[e]).map((e) => [(e + 3) % 4, e, e]) : [[...[0, 1, 2, 3].filter((e) => isoAt[e]), isHi.indexOf(true)]];
    for (const [ea, eb, hc] of segs) {
      const A = chain(ea), B = chain(eb);
      const px = P[3 * A[0]], py = P[3 * A[0] + 1], qx = P[3 * B[0]], qy = P[3 * B[0] + 1];
      let fx = -(qy - py), fy = qx - px;
      const hcx = X(i + (hc === 1 || hc === 2 ? 1 : 0)), hcy = Y(j + (hc >= 2 ? 1 : 0));
      if ((hcx - (px + qx) / 2) * fx + (hcy - (py + qy) / 2) * fy > 0) { fx = -fx; fy = -fy; }
      ladder(A, B, fx, fy);
    }
    // the gap triangles where a step meets a smooth neighbour's straight edge: above that edge and under the high floor (seen from the neighbour's side when the
    // edge's first corner is the high one), below it and over the low floor
    for (let e = 0; e < 4; e++) {
      if (!isoAt[e]) continue;
      const [ka, kb, ni, nj, ox, oy] = E[e];
      if (cellAt(ni, nj) !== 3) continue;
      const aHigh = z[ka] > z[kb], M = iso(ka, kb, 2), s = aHigh ? 1 : -1;
      tri(vtx(ka), iso(ka, kb, aHigh ? 0 : 1), M, s * ox, s * oy, 0);
      tri(M, iso(ka, kb, aHigh ? 1 : 0), vtx(kb), -s * ox, -s * oy, 0);
    }
  }

  // THE SIDES and THE BOTTOM: along each edge of the grid, its points (and a step's two points where a crisp cell meets it) down to the bottom; a point already at
  // the bottom is its own bottom vertex
  const bottomRing = [], botOf = new Map(); // a top vertex's bottom vertex (shared by the two sides meeting at a corner)
  const bottom = (v) => { if (P[3 * v + 2] <= -T + 1e-9) return v; let w = botOf.get(v); if (w === undefined) { w = add(P[3 * v], P[3 * v + 1], -T); botOf.set(v, w); } return w; };
  const side = (ks, cells, ox, oy) => { // ks: the edge's grid points in order; cells: the cell along each segment
    const col = []; // per position: its vertices from the top down to the bottom
    const at = (verts, step, rimHigh = 0) => { const b = bottom(verts[verts.length - 1]); col.push({ step, rimHigh, v: b === verts[verts.length - 1] ? verts : [...verts, b] }); };
    for (let s = 0; s < ks.length; s++) {
      at([vtx(ks[s])], false);
      if (s + 1 < ks.length && cells[s] === 2 && stepped(ks[s], ks[s + 1])) at([iso(ks[s], ks[s + 1], 0), iso(ks[s], ks[s + 1], 1)], true);
      else if (s + 1 < ks.length) { // TASK 1095: a rim crossing on the edge: its point (a crease) or its wall's two points (the cell's own vertices)
        const lo = Math.min(ks[s], ks[s + 1]), hi = Math.max(ks[s], ks[s + 1]), r = rule.edge(lo, hi);
        if (r) {
          const id = hi - lo === 1 ? 2 * lo : 2 * lo + 1, here = ks[s] === lo ? 0 : 1; // the side of this segment's first point
          const pt = (sd) => ringV({ x: r.x, y: r.y, z: sd ? r.zb : r.za, key: r.wall ? `x${id}.${sd}` : `x${id}` });
          if (!r.wall) at([pt(0)], false);
          else { const vPrev = pt(here), vNext = pt(1 - here), prevHigh = P[3 * vPrev + 2] > P[3 * vNext + 2]; at(prevHigh ? [vPrev, vNext] : [vNext, vPrev], false, prevHigh ? -1 : 1); }
        }
      }
    }
    // each segment between two positions; a step's column (its high and low points): toward its high corner all of it, toward its low corner from the low point;
    // a rim wall's column (rimHigh: its high side, -1 toward the previous position, 1 the next): all of it toward its high side, from its low point toward the other
    const part = (c, o, dir) => (c.rimHigh ? (c.rimHigh === dir ? c.v : c.v.slice(1)) : c.step && Math.abs(P[3 * c.v[0] + 2] - P[3 * o.v[0] + 2]) > LEVEL_EPS ? c.v.slice(1) : c.v);
    for (let s = 0; s + 1 < col.length; s++) ladder(part(col[s], col[s + 1], 1), part(col[s + 1], col[s], -1), ox, oy);
    for (let s = 0; s < col.length - 1; s++) bottomRing.push(col[s].v[col[s].v.length - 1]);
  };
  const rowK = (j) => Array.from({ length: nx }, (_, i) => j * nx + i), colK = (i) => Array.from({ length: ny }, (_, j) => j * nx + i);
  const rowC = (j) => Array.from({ length: CX }, (_, i) => cls[j * CX + i]), colC = (i) => Array.from({ length: CY }, (_, j) => cls[j * CX + i]);
  side(rowK(0), rowC(0), 0, -1);
  side(colK(nx - 1), colC(CX - 1), 1, 0);
  side(rowK(ny - 1).reverse(), rowC(CY - 1).reverse(), 0, 1);
  side(colK(0).reverse(), colC(0).reverse(), -1, 0);
  const Cb = add(X(0) + (X(nx - 1) - X(0)) / 2, Y(0) + (Y(ny - 1) - Y(0)) / 2, -T);
  for (let s = 0; s < bottomRing.length; s++) tri(Cb, bottomRing[s], bottomRing[(s + 1) % bottomRing.length], 0, 0, -1);

  const closedPos = Float64Array.from(P), closedIdx = Uint32Array.from(I);
  const out = creasedNormals(closedPos, closedIdx, creaseDeg);
  return { positions: out.positions, normals: out.normals, indices: out.indices, closed: { positions: closedPos, indices: closedIdx },
    stats: { ...stats, triangles: closedIdx.length / 3, vertices: out.positions.length / 3, ms: Math.round(performance.now() - t0) } };
}
