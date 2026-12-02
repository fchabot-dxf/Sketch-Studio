// tests/adaptive-mesh-1094-node.test.js — TASK 1094: the machined part's ADAPTIVE MESH (#core/adaptive-mesh.js, the b-spline generator's RTIN ported): from a carved
// grid (#core/heightmap-carve.js) ONE closed mesh: crisp walls where the floors say so (the settled rule, #core relief-model createSettledBuilder's), adaptive
// triangles elsewhere within a declared tolerance, creased normals. Pure, no DOM.
//  1. the RTIN (rtinTriangles): EVERY grid point inside each triangle within the tolerance of its plane (several tolerances, a ball's groove and a gentle slope);
//     a FORCED point keeps full resolution round it; a flat grid collapses to its boundary's triangles.
//  2. the PART MESH (partMesh) of a job (an end-mill pocket with a fill, a ball-nose groove, a through slot along the board's edge): WATERTIGHT (every directed edge
//     once, its reverse once: closed and consistently wound), wound OUTWARD (positive volume = the grid's own volume within the tolerance's), no degenerate
//     triangle; every grid point within the tolerance of the top face over it; fewer triangles than the plain grid.
//  3. CRISP WALLS KEPT: the mesh's vertical faces inside the grid have exactly the area of the settled mesh's walls (its walls and gap triangles), and the same
//     crisp cells (quadClass 2) as the settled rule.
//  4. NORMALS: unit; a flat floor's straight up; each corner's normal within the crease angle of its face's; a wall's top edge split (two normals there).
//  5. the settled rule is ONE declaration: relief-model imports quadClass / isoFromHigh from heightmap-carve (no copy).
// TASK 1095: the grid's heights the mesh is checked against are the exact carve it draws (heightmap-carve meshZ), no longer the smooth field.
import assert from 'node:assert';
import fs from 'node:fs';
import { createCarveGrid, carvePath, fillRings, bitSurface, meshZ, quadClass } from '#core/heightmap-carve.js';
import { ADAPTIVE_MESH, rtinTriangles, partMesh } from '#core/adaptive-mesh.js';
import { settledMeshes, meshArea } from '#core/relief-model.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
const near = (a, b, tol, m) => { assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} vs ${b} (tol ${tol})`); checks++; };

function job() {
  const g = createCarveGrid({ minX: 0, minY: 0, maxX: 20, maxY: 14, thickness: 6, resolution: { cellMm: 0.2, maxCells: 4096, square: true } });
  const em = bitSurface({ cutterShape: 'endmill', toolDia: 3 }), ball = bitSurface({ cutterShape: 'ballnose', toolDia: 4 });
  const sq = [{ x: 3, y: 3 }, { x: 9.3, y: 3.7 }, { x: 8.6, y: 10 }, { x: 2.5, y: 9.1 }];
  carvePath(g, sq, true, 2, em); fillRings(g, [sq], 2);
  carvePath(g, [{ x: 12, y: -1 }, { x: 18, y: 15 }], false, 2.5, ball);
  carvePath(g, [{ x: -1, y: 12.9 }, { x: 21, y: 12.2 }], false, 6, em); // through, along the board's edge
  return g;
}
const zOf = (g) => Float64Array.from({ length: g.nx * g.ny }, (_, k) => Math.max(-g.T, meshZ(g, k))); // TASK 1095: the meshes draw the exact carve (meshZ)

// ── 1. the RTIN ──
{
  const g = job(), z = zOf(g);
  for (const tol of [ADAPTIVE_MESH.maxErrorMm, 0.005, 0.1]) {
    let worst = 0, n = 0;
    rtinTriangles(z, g.nx, g.ny, { maxError: tol, emit(ax, ay, bx, by, cx, cy) {
      n++;
      const ux = ax - cx, uy = ay - cy, vx = bx - cx, vy = by - cy, L2 = ux * ux + uy * uy;
      for (let y = Math.min(ay, by, cy); y <= Math.max(ay, by, cy); y++) for (let x = Math.min(ax, bx, cx); x <= Math.max(ax, bx, cx); x++) {
        const sn = (x - cx) * ux + (y - cy) * uy, tn = (x - cx) * vx + (y - cy) * vy;
        if (sn < 0 || tn < 0 || sn + tn > L2) continue;
        const zc = z[cy * g.nx + cx], zi = zc + (sn / L2) * (z[ay * g.nx + ax] - zc) + (tn / L2) * (z[by * g.nx + bx] - zc);
        worst = Math.max(worst, Math.abs(z[y * g.nx + x] - zi));
      }
    } });
    ok(worst <= tol + 1e-12, `RTIN at ${tol} mm: every grid point within the tolerance of its triangle (worst ${worst.toFixed(5)})`);
    ok(n < 2 * (g.nx - 1) * (g.ny - 1), `RTIN at ${tol} mm: ${n} triangles, fewer than the plain grid's ${2 * (g.nx - 1) * (g.ny - 1)}`);
  }
  // a flat grid: only the boundary keeps full resolution (the sides use every boundary point)
  const nx = 65, ny = 40, flat = new Float64Array(nx * ny);
  let n = 0, inner = 0;
  rtinTriangles(flat, nx, ny, { emit(ax, ay, bx, by, cx, cy) { n++; if (Math.abs(ax - cx) + Math.abs(ay - cy) > 1 || Math.abs(bx - cx) + Math.abs(by - cy) > 1) inner++; } });
  ok(n < 2 * 2 * (nx + ny) * 4 && inner > 0, `a flat ${nx} x ${ny} grid: ${n} triangles (big ones inside, ${inner})`);
  // a FORCED point: every triangle touching it is a half cell
  const forced = new Uint8Array(nx * ny); forced[20 * nx + 30] = 1;
  let big = 0;
  rtinTriangles(flat, nx, ny, { forced, emit(ax, ay, bx, by, cx, cy) {
    const has = [[ax, ay], [bx, by], [cx, cy]].some(([x, y]) => x === 30 && y === 20), leg = Math.abs(ax - cx) + Math.abs(ay - cy);
    const inside = Math.min(ax, bx, cx) <= 30 && Math.max(ax, bx, cx) >= 30 && Math.min(ay, by, cy) <= 20 && Math.max(ay, by, cy) >= 20;
    if ((has || inside) && leg > 1) big++;
  } });
  eq(big, 0, 'a forced point: no triangle larger than a half cell round it');
}

// ── 2. the part mesh ──
const g = job(), M = partMesh(g), { positions: P, indices: I } = M.closed;
{
  const dir = new Map();
  for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const key = I[t + e] * 1048576 + I[t + (e + 1) % 3]; dir.set(key, (dir.get(key) || 0) + 1); }
  let odd = 0;
  for (const [key, n] of dir) { const a = Math.floor(key / 1048576), b = key % 1048576; if (n !== 1 || dir.get(b * 1048576 + a) !== 1) odd++; }
  eq(odd, 0, `watertight by index: each of ${dir.size} directed edges once and its reverse once`);
  let degen = 0, vol = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = 3 * I[t], b = 3 * I[t + 1], c = 3 * I[t + 2];
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    if (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) < 1e-12) degen++;
    vol += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6;
  }
  eq(degen, 0, 'no degenerate triangle');
  // the solid's volume (the board's box T deep less the carved wood), from the grid's own surface: the settled mesh's region integral at the same points
  let gridVol = 0;
  const z = zOf(g);
  for (let j = 0; j + 1 < g.ny; j++) for (let i = 0; i + 1 < g.nx; i++) { const a = j * g.nx + i; gridVol += g.dx * g.dy * (g.T + (z[a] + z[a + 1] + z[a + g.nx] + z[a + g.nx + 1]) / 4); }
  const boxArea = g.dx * (g.nx - 1) * g.dy * (g.ny - 1);
  ok(vol > 0, `wound outward: the signed volume is positive (${vol.toFixed(2)} mm3)`);
  near(vol, gridVol, boxArea * ADAPTIVE_MESH.maxErrorMm + 0.02 * gridVol, 'its volume = the grid\'s (within the tolerance over the board and the walls\' half-cell placement)');
  // every grid point within the tolerance of the top face over it
  const N = g.nx * g.ny, err = new Float64Array(N).fill(Infinity);
  for (let t = 0; t < I.length; t += 3) {
    const a = 3 * I[t], b = 3 * I[t + 1], c = 3 * I[t + 2], area = (P[b] - P[a]) * (P[c + 1] - P[a + 1]) - (P[c] - P[a]) * (P[b + 1] - P[a + 1]);
    if (!(area > 1e-12)) continue;
    for (let j = Math.ceil((Math.min(P[a + 1], P[b + 1], P[c + 1]) - g.y0) / g.dy - 1e-9); j <= Math.floor((Math.max(P[a + 1], P[b + 1], P[c + 1]) - g.y0) / g.dy + 1e-9); j++) {
      for (let i = Math.ceil((Math.min(P[a], P[b], P[c]) - g.x0) / g.dx - 1e-9); i <= Math.floor((Math.max(P[a], P[b], P[c]) - g.x0) / g.dx + 1e-9); i++) {
        const x = g.x0 + i * g.dx, y = g.y0 + j * g.dy;
        const w1 = ((P[b] - x) * (P[c + 1] - y) - (P[c] - x) * (P[b + 1] - y)) / area, w2 = ((P[c] - x) * (P[a + 1] - y) - (P[a] - x) * (P[c + 1] - y)) / area, w3 = 1 - w1 - w2;
        if (w1 < -1e-9 || w2 < -1e-9 || w3 < -1e-9) continue;
        const k = j * g.nx + i; err[k] = Math.min(err[k], Math.abs(w1 * P[a + 2] + w2 * P[b + 2] + w3 * P[c + 2] - z[k]));
      }
    }
  }
  let worst = 0, missing = 0;
  for (let k = 0; k < N; k++) { if (err[k] === Infinity) missing++; else worst = Math.max(worst, err[k]); }
  eq(missing, 0, 'every grid point lies under a top face');
  ok(worst <= ADAPTIVE_MESH.maxErrorMm + 1e-6, `every grid point within ${ADAPTIVE_MESH.maxErrorMm} mm of the mesh (worst ${worst.toFixed(5)})`);
  ok(M.stats.triangles < 2 * (g.nx - 1) * (g.ny - 1), `${M.stats.triangles} triangles (top, sides, bottom) < the plain grid's ${2 * (g.nx - 1) * (g.ny - 1)} (top only)`);
}

// ── 3. crisp walls kept ──
{
  const empty = { positions: new Float32Array(0), normals: new Float32Array(0), indices: new Uint32Array(0) };
  const S = settledMeshes(g, { skirt: {}, outside: { top: empty, bottom: empty, side: empty } });
  let wallArea = 0;
  const inside = (x, y) => x > g.x0 + 1e-6 && x < g.x0 + (g.nx - 1) * g.dx - 1e-6 && y > g.y0 + 1e-6 && y < g.y0 + (g.ny - 1) * g.dy - 1e-6;
  for (let t = 0; t < I.length; t += 3) {
    const a = 3 * I[t], b = 3 * I[t + 1], c = 3 * I[t + 2];
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, L = Math.hypot(nx, ny, nz);
    if (Math.abs(nz) > 1e-9 * L) continue;
    if (!inside((P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3)) continue; // the board's sides
    wallArea += L / 2;
  }
  const settledWall = meshArea(S.wall);
  ok(settledWall > 1, `the job has crisp walls (${settledWall.toFixed(3)} mm2)`);
  near(wallArea, settledWall, 1e-3 * settledWall, 'the mesh\'s vertical faces inside the board = the settled mesh\'s walls (walls and gap triangles), area for area');
  const z = zOf(g);
  let crisp = 0;
  for (let j = 0; j + 1 < g.ny; j++) for (let i = 0; i + 1 < g.nx; i++) if (quadClass(g, z, i, j) === 2) crisp++;
  eq(M.stats.crisp, crisp, `the crisp cells are the settled rule's (${crisp})`);
}

// ── 4. normals ──
{
  const { positions: p, normals: n, indices: idx } = M;
  let worstLen = 0, worstCrease = 0;
  for (let v = 0; v < n.length / 3; v++) worstLen = Math.max(worstLen, Math.abs(Math.hypot(n[3 * v], n[3 * v + 1], n[3 * v + 2]) - 1));
  ok(worstLen < 1e-5, `every normal is unit (worst ${worstLen})`);
  let flatUp = 0, flatAll = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = 3 * idx[t], b = 3 * idx[t + 1], c = 3 * idx[t + 2];
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    let fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx; const L = Math.hypot(fx, fy, fz); fx /= L; fy /= L; fz /= L;
    for (const q of [a, b, c]) worstCrease = Math.max(worstCrease, Math.acos(Math.min(1, n[q] * fx + n[q + 1] * fy + n[q + 2] * fz)) * 180 / Math.PI);
    if (Math.abs(p[a + 2] - p[b + 2]) < 1e-9 && Math.abs(p[a + 2] - p[c + 2]) < 1e-9 && fz > 0.999 && p[a + 2] === 0) { flatAll++; if ([a, b, c].every((q) => n[q + 2] > 1 - 1e-6)) flatUp++; }
  }
  ok(worstCrease <= ADAPTIVE_MESH.creaseDeg + 1e-3, `each corner's normal within the ${ADAPTIVE_MESH.creaseDeg} deg crease of its face (worst ${worstCrease.toFixed(3)} deg)`);
  ok(flatAll > 0 && flatUp === flatAll, `the board's top: every corner's normal straight up (${flatUp} / ${flatAll} triangles)`);
  ok(M.positions.length / 3 > M.closed.positions.length / 3, `creased: vertices split at the walls' edges (${M.closed.positions.length / 3} -> ${M.positions.length / 3})`);
}

// ── 5. one declaration of the settled rule ──
{
  const src = fs.readFileSync(new URL('../packages/core/relief-model.js', import.meta.url), 'utf8');
  ok(/import \{[^}]*quadClass[^}]*isoFromHigh[^}]*\} from '\.\/heightmap-carve\.js'/.test(src), 'relief-model imports quadClass / isoFromHigh from heightmap-carve');
  ok(!/lv\.length === 1 \? 1 : lv\.length === 2 \? 2 : 3/.test(src), 'relief-model keeps no copy of the class rule');
}

console.log(`adaptive-mesh-1094-node: ok (${checks} checks; the job: ${M.stats.triangles} triangles, ${M.stats.crisp} crisp cells, ${M.stats.ms} ms)`);
