// tests/rim-carve-1095-node.test.js — TASK 1095 (BUG-860, the ball-nose SLOPE SAWTOOTH): a sloped bit's RIM (where its surface ends: its crease on the board's top
// or a floor, its shank wall at its reach) is drawn EXACTLY by both meshes (#core adaptive-mesh partMesh: the Fusion part; #core relief-model settledMeshes: the
// web 3D), from the rule declared once in #core heightmap-carve (createRimRule). Pure node. The passes are carved as the Review carves them (relief-model
// carvePieces, 2 mm pieces) at an angle to the 0.2 mm grid.
//  1. TEETH (BUG-860's metric): along a straight pass, the drawn height at a fixed distance from it varies by at most the mesh's tolerance (RIM.tolMm, + its
//     RTIN's own: 1.25x) wherever the exact flank is at most 45 deg (a 1/4 in ball at 0.5 r, r, 2 r; a 90 deg V-bit, its flanks: its valley is one surface's
//     crease, not a rim), at 23 and 37 deg to the grid. Main drew the rim between two samples: 0.10 / 0.47 / 2.4 mm.
//  2. NEVER DEEPER than the bit: every sample of both meshes at or above the exact carve (main: up to 2.4 mm below, the chord across the rim).
//  3. THE SHANK WALL in its place (a ball at 2 r): just past its reach the wood is the board's top all along the pass; the web's wall faces stand at the reach.
//  4. THE RIM CREASE: the Fusion mesh's vertices on a ball's rim (on the top, at the rim's radius) carry two normals: the top's (straight up) and the flank's.
//  5. WATERTIGHT: the Fusion part of a job with crossing ball passes (shallow and deep), a V-bit, an end-mill pocket and its fill: every directed edge once and
//     its reverse once, wound outward.
//  6. FLATS AND CRISP WALLS UNCHANGED where no sloped bit cut: an end-mill-only job's two meshes are byte for byte main's (bc0a4d0c: md5 pinned below).
//  7. ONE DECLARATION: both meshes read createRimRule from heightmap-carve; the solver (capsuleSpan) lives there only.
import assert from 'node:assert';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createCarveGrid, bitSurface, carvePath, fillRings } from '#core/heightmap-carve.js';
import { partMesh } from '#core/adaptive-mesh.js';
import { settledMeshes, carvePieces, CARVE_STEP_MM } from '#core/relief-model.js';

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const TOL = 0.02, IN = 25.4;
const EMPTY = { positions: new Float32Array(0), normals: new Float32Array(0), indices: new Uint32Array(0) };
const BOARD = { skirt: {}, outside: { top: EMPTY, bottom: EMPTY, side: EMPTY } };
const ball = { cutterShape: 'ballnose', toolDia: IN / 4 }, vbit = { cutterShape: 'vbit', toolDia: IN / 4, cutterAngle: 90 };
// section 6's end-mill-only job on main (bc0a4d0c): the md5 of the Fusion mesh (positions, normals, indices) and of the web's floor / wall / bottom / side
const FUSION_MD5 = '16c3a1526df04d95dc591e1cd81ccd57', WEB_MD5 = '245038b6361792cc147ca542982e4a22';

// a straight pass through the origin at `deg` to the grid, carved in 2 mm pieces (relief-model carvePieces: the Review's carve), past the grid's edges
function passGrid(deg, depth, bit) {
  const g = createCarveGrid({ minX: -10, minY: -10, maxX: 10, maxY: 10, thickness: 19.05 });
  const a = (deg * Math.PI) / 180, U = [Math.cos(a), Math.sin(a)], L = 32, m = Math.ceil(L / CARVE_STEP_MM), mv = [], cum = [];
  for (let k = 0; k < m; k++) mv.push(-16 * U[0] + (L * k / m) * U[0], -16 * U[1] + (L * k / m) * U[1], -16 * U[0] + (L * (k + 1) / m) * U[0], -16 * U[1] + (L * (k + 1) / m) * U[1]), cum.push((L * (k + 1)) / m);
  carvePieces(g, { surf: bitSurface(bit), depth, moves: Float64Array.from(mv), cum: Float64Array.from(cum), length: L, fills: [], box: [-16, -16, 16, 16] });
  return { g, U, N: [-U[1], U[0]] };
}
// the drawn height at (x, y) over a mesh's up-facing triangles (`yUp`: the web's [x, height, y] layout)
function sampler(positions, indices, yUp) {
  const P = (v, c) => positions[3 * v + (yUp ? [0, 2, 1][c] : c)], B = 0.5, cells = new Map(), T = [];
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [indices[t], indices[t + 1], indices[t + 2]];
    let area = (P(b, 0) - P(a, 0)) * (P(c, 1) - P(a, 1)) - (P(c, 0) - P(a, 0)) * (P(b, 1) - P(a, 1));
    if (yUp) area = -area;
    if (!(area > 1e-12)) continue; // up-facing only (the web's frame is mirrored)
    const id = T.length; T.push([a, b, c].map((v) => [P(v, 0), P(v, 1), P(v, 2)]));
    const xs = T[id].map((q) => q[0]), ys = T[id].map((q) => q[1]);
    for (let i = Math.floor(Math.min(...xs) / B); i <= Math.floor(Math.max(...xs) / B); i++) for (let j = Math.floor(Math.min(...ys) / B); j <= Math.floor(Math.max(...ys) / B); j++) {
      const key = i * 100003 + j; if (!cells.has(key)) cells.set(key, []); cells.get(key).push(id);
    }
  }
  return (x, y) => {
    let best = NaN;
    for (const id of cells.get(Math.floor(x / B) * 100003 + Math.floor(y / B)) || []) {
      const [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] = T[id], d = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      const w1 = ((bx - x) * (cy - y) - (cx - x) * (by - y)) / d, w2 = ((cx - x) * (ay - y) - (ax - x) * (cy - y)) / d, w3 = 1 - w1 - w2;
      if (w1 < -1e-9 || w2 < -1e-9 || w3 < -1e-9) continue;
      const z = w1 * az + w2 * bz + w3 * cz; if (!(z <= best)) best = Number.isNaN(best) ? z : Math.max(best, z);
    }
    return best;
  };
}
const meshesOf = (g) => { const f = partMesh(g), w = settledMeshes(g, BOARD); return { f, w, fusion: sampler(f.closed.positions, f.closed.indices, false), web: sampler(w.floor.positions, w.floor.indices, true) }; };

// ── 1-3: teeth, never deeper, the shank wall ──
for (const [name, depth, bit] of [['1/4 in ball at 0.5 r', IN / 16, ball], ['1/4 in ball at r', IN / 8, ball], ['1/4 in ball at 2 r', IN / 4, ball], ['90 deg V-bit 2 mm deep', 2, vbit]]) {
  const surf = bitSurface(bit), R = surf.reach, exact = (d) => (Math.abs(d) <= R ? Math.min(0, -depth + surf.heightAt(Math.abs(d))) : 0);
  const slope = (d) => (exact(d + 1e-4) - exact(d - 1e-4)) / 2e-4;
  for (const deg of [23, 37]) {
    const { g, U, N } = passGrid(deg, depth, bit), M = meshesOf(g);
    for (const mesh of ['fusion', 'web']) {
      const H = M[mesh];
      let tooth = 0, toothAt = 0, deeper = 0, deeperAt = null, wallTop = 0;
      for (let d0 = -(R + 0.4); d0 <= R + 0.4; d0 += 0.01) {
        if (Math.abs(Math.abs(d0) - R) < 0.003) continue; // (the wall's own place)
        let mn = Infinity, mx = -Infinity;
        for (let s = -6; s <= 6; s += 0.02) {
          const z = H(s * U[0] + d0 * N[0], s * U[1] + d0 * N[1]);
          if (Number.isNaN(z)) continue;
          if (z < mn) mn = z; if (z > mx) mx = z;
          if (exact(d0) - z > deeper) { deeper = exact(d0) - z; deeperAt = [+d0.toFixed(3), +s.toFixed(2)]; }
        }
        if (Math.abs(slope(d0)) <= 1 && !(bit === vbit && Math.abs(d0) < 0.3) && mx - mn > tooth) { tooth = mx - mn; toothAt = d0; } // (a V's valley: one surface's crease, not a rim)
      }
      ok(tooth <= 1.25 * TOL, `${name} at ${deg} deg, ${mesh}: the teeth on the flank (up to 45 deg) ${tooth.toFixed(4)} mm (at ${toothAt.toFixed(2)} mm from the pass) <= ${1.25 * TOL}`);
      ok(deeper <= 1e-3, `${name} at ${deg} deg, ${mesh}: never deeper than the bit (${deeper.toFixed(4)} mm below the exact carve${deeperAt ? ' at ' + JSON.stringify(deeperAt) : ''}; a crossing kept RIM.margin inside its edge: < 1 um)`);
      if (depth > R / 1) { // the shank wall: the top just past the reach, all along the pass
        for (let s = -6; s <= 6; s += 0.02) for (const side of [-1, 1]) { const z = H(s * U[0] + side * (R + 0.01) * N[0], s * U[1] + side * (R + 0.01) * N[1]); if (!Number.isNaN(z)) wallTop = Math.max(wallTop, Math.abs(z)); }
        ok(wallTop <= 1e-6, `${name} at ${deg} deg, ${mesh}: 0.01 mm past the reach the wood is the board's top all along the pass (${wallTop.toFixed(4)} mm off)`);
      }
    }
    if (name.endsWith('2 r')) { // the web's walls stand at the reach
      const W = M.w.wall.positions;
      let worst = 0;
      for (let v = 0; v < W.length / 3; v++) worst = Math.max(worst, Math.abs(Math.abs(W[3 * v] * N[0] + W[3 * v + 2] * N[1]) - R));
      ok(W.length > 0 && worst <= 1e-4, `${name} at ${deg} deg, web: ${W.length / 3} wall vertices, all at the reach (worst ${worst.toExponential(2)} mm off)`);
    }
    if (name.endsWith('0.5 r')) { // 4. the rim crease: vertices on the rim (on the top, at the rim's radius) with the top's normal and the flank's
      const rim = Math.sqrt(R * R - (R - depth) * (R - depth)), P = M.f.positions, Nn = M.f.normals;
      let up = 0, tilted = 0;
      for (let v = 0; v < P.length / 3; v++) {
        if (Math.abs(P[3 * v + 2]) > 1e-6 || Math.abs(Math.abs(P[3 * v] * N[0] + P[3 * v + 1] * N[1]) - rim) > 1e-4) continue;
        if (Nn[3 * v + 2] > 1 - 1e-6) up++; else if (Nn[3 * v + 2] < 0.9) tilted++;
      }
      ok(up > 20 && tilted > 20, `${name} at ${deg} deg, fusion: the rim is a crease (${up} vertices on it with the top's normal, ${tilted} with the flank's)`);
    }
  }
}

// ── 5. watertight ──
{
  const g = createCarveGrid({ minX: 0, minY: 0, maxX: 24, maxY: 16, thickness: 6, resolution: { cellMm: 0.2, maxCells: 4096, square: true } });
  const em = bitSurface({ cutterShape: 'endmill', toolDia: 3 }), b4 = bitSurface(ball), v = bitSurface(vbit);
  const sq = [{ x: 3, y: 3 }, { x: 9.3, y: 3.7 }, { x: 8.6, y: 10 }, { x: 2.5, y: 9.1 }];
  carvePath(g, sq, true, 2, em); fillRings(g, [sq], 2);
  carvePath(g, [{ x: 12, y: -1 }, { x: 18, y: 17 }], false, IN / 16, b4);
  carvePath(g, [{ x: 1, y: 13 }, { x: 23, y: 6 }], false, IN / 4, b4);
  carvePath(g, [{ x: 4, y: 1 }, { x: 22, y: 15 }, { x: 22, y: 2 }], false, 2, v);
  const M = partMesh(g), I = M.closed.indices, P = M.closed.positions, dir = new Map();
  for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const key = I[t + e] * 4194304 + I[t + (e + 1) % 3]; dir.set(key, (dir.get(key) || 0) + 1); }
  let odd = 0, vol = 0;
  for (const [key, n] of dir) { const a = Math.floor(key / 4194304), b = key % 4194304; if (n !== 1 || dir.get(b * 4194304 + a) !== 1) odd++; }
  for (let t = 0; t < I.length; t += 3) { const a = 3 * I[t], b = 3 * I[t + 1], c = 3 * I[t + 2]; vol += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6; }
  ok(M.stats.rim > 100, `the job's rims split ${M.stats.rim} cells (${M.stats.junctions} junctions)`);
  ok(odd === 0, `watertight: each of ${dir.size} directed edges once and its reverse once (${odd} not)`);
  ok(vol > 0, `wound outward (volume ${vol.toFixed(1)} mm3)`);
}

// ── 6. flats and crisp walls: byte for byte main's ──
{
  const g = createCarveGrid({ minX: 0, minY: 0, maxX: 20, maxY: 14, thickness: 6, resolution: { cellMm: 0.2, maxCells: 4096, square: true } });
  const em = bitSurface({ cutterShape: 'endmill', toolDia: 3 }), em6 = bitSurface({ cutterShape: 'endmill', toolDia: 6.35 });
  const sq = [{ x: 3, y: 3 }, { x: 9.3, y: 3.7 }, { x: 8.6, y: 10 }, { x: 2.5, y: 9.1 }];
  carvePath(g, sq, true, 2, em); fillRings(g, [sq], 2);
  carvePath(g, [{ x: 12, y: -1 }, { x: 18, y: 15 }], false, 3.5, em6);
  carvePath(g, [{ x: -1, y: 12.9 }, { x: 21, y: 12.2 }], false, 6, em);
  const md5 = (...arrs) => { const h = crypto.createHash('md5'); for (const a of arrs) h.update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)); return h.digest('hex'); };
  const f = partMesh(g), w = settledMeshes(g, BOARD);
  const fusion = md5(f.positions, f.normals, f.indices), web = md5(...['floor', 'wall', 'bottom', 'side'].flatMap((k) => [w[k].positions, w[k].normals, w[k].indices]));
  ok(f.stats.rim === 0, 'an end-mill-only job: no rim cell');
  ok(fusion === FUSION_MD5, `an end-mill-only job: the Fusion mesh is main's byte for byte (md5 ${fusion})`);
  ok(web === WEB_MD5, `an end-mill-only job: the web meshes are main's byte for byte (md5 ${web})`);
}

// ── 7. one declaration ──
{
  const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
  ok(/import \{[^}]*createRimRule[^}]*\} from '\.\/heightmap-carve\.js'/.test(read('../packages/core/relief-model.js')), 'relief-model reads createRimRule from heightmap-carve');
  ok(/import \{[^}]*createRimRule[^}]*\} from '\.\/heightmap-carve\.js'/.test(read('../packages/core/adaptive-mesh.js')), 'adaptive-mesh reads createRimRule from heightmap-carve');
  const hits = [];
  const walk = (dir) => { for (const e of fs.readdirSync(new URL(dir, import.meta.url), { withFileTypes: true })) { const p = `${dir}${e.name}`; if (e.isDirectory()) { if (e.name !== 'node_modules' && e.name !== 'vendor') walk(p + '/'); } else if (p.endsWith('.js') && /function capsuleSpan\(/.test(read(p))) hits.push(p); } };
  walk('../packages/'); walk('../apps/');
  ok(hits.length === 1 && hits[0].endsWith('core/heightmap-carve.js'), `the rim solver is declared once (${hits.join(', ')})`);
}
console.log(`rim-carve-1095-node: ok (${checks} checks)`);
