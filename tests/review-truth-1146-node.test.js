// tests/review-truth-1146-node.test.js — TASK 1146 (BUG-919): the 3D Review's stock is a HEIGHT FIELD and nothing else. Pure node.
//  1. THE PROPERTY, on random paths x every bit kind (end mill, ball, V (sharp and with a flat tip), bowl, tapered flat, tapered ball), random depths (some
//     through): after each carve no SAMPLE of the cells (advisor round 3: their corners and centres) is HIGHER than before;
//     every sample equals the EXACT carve at its point (a brute-force reference written here, the profile read from #core cutter-profile); a cell's height (hc)
//     is its centre sample; a sample no cut reaches keeps the board's top.
//  2. A FILL (an Origin pocket's area) and a through cut on the cells grid: the floor at its depth, the bottom for a through one.
//  3. THE GRID IS CELLS (CARVE_GRID cells: true): they tile the rectangle (the first point half a cell in), at most the declared cell wide, capped.
//  4. THE REVIEW DRAWS THE GRID ONLY: buildRelief's meshes are the board beyond the grid (no floor / wall meshes, no settled mesh, no rim rule read by
//     relief-model); the view draws rel.grid (review-heightfield.js) and holds no other carve.
//  5. THE SURFACE DRAWN (cellSteps / cellSurfaceAt, the shader's model): equal to the wood at every sample, CONTINUOUS across every cell's side but a true
//     step's, a ball's scallops join, an end mill's wall on the line where its cut ends.
//  6. THE CARVE IN THE BACKGROUND (op-paths carveJob, the paths worker's 'carve'): the same grid as buildRelief's; a later carve supersedes an earlier one.
import assert from 'node:assert';
import fs from 'node:fs';
import { createCarveGrid, carvePath, fillRings, bitSurface, CARVE_GRID, gridPoints, cellSteps, cellSurfaceAt, wallTolOf, NO_STEP, SUB_CELL, carvedGrid } from '#core/heightmap-carve.js';
import { cutterProfile } from '#core/cutter-profile.js';
import { buildRelief } from '#core/relief-model.js';

let passed = 0;
const ABOVE_MM = 0.15; // (the declared tolerance: the drawn surface above the highest wood within half a cell of a point (advisor round 4): the triangles' chord where a
const SPECK_MM = 0.2, SPECKS_MAX = 0.01; // (advisor round 6: a jump past SPECK_MM between two steep neighbours (a wall run) is a SPECK; at most this share of their sides (a pocket's floor-to-floor wall meeting a subdivided cell))
// sloped flank meets a floor below it inside a cell (a tapered bit's flank on the board's bottom: 0.12 mm here) stays within it)
const ok = (c, m) => { assert.ok(c, m); passed++; if (process.env.VERBOSE) console.log("  ok", m); };
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');

// a seeded generator (the same paths every run)
function seeded(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const BITS = [
  { cutterShape: 'endmill', toolDia: 3.175 },
  { cutterShape: 'ballnose', toolDia: 3.175 },
  { cutterShape: 'ballnose', toolDia: 1.5875 },
  { cutterShape: 'vbit', toolDia: 6.35, cutterAngle: 60 },
  { cutterShape: 'vbit', toolDia: 6.35, cutterAngle: 90, tipWidth: 0.5 },
  { cutterShape: 'bowl', toolDia: 6.35, cornerRadius: 1.2 },
  { cutterShape: 'taperflat', toolDia: 0.8, taperAngle: 10, shankDia: 3.175 },
  { cutterShape: 'taperball', toolDia: 1.0, taperAngle: 5, shankDia: 3.175 },
];

// THE REFERENCE (independent of heightmap-carve's carve): the bit's height above its tip at radius x, read from the declared profile; its reach
function refBit(b) {
  const r = b.toolDia / 2, DEEP = 1e4;
  const p = cutterProfile(b.cutterShape, b.toolDia, b.cutterAngle, DEEP, b);
  if (!p) return { reach: r, h: () => 0 };
  return { reach: p.xMax, h: (x) => DEEP - p.depthAt(Math.min(x, p.xMax)) };
}
const refPieceDist = (ax, ay, bx, by, x, y) => { const vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy; let t = L2 > 1e-18 ? ((x - ax) * vx + (y - ay) * vy) / L2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(x - ax - t * vx, y - ay - t * vy); };

// ── 1. THE PROPERTY ──
{
  const rnd = seeded(1146);
  const T = 12, ext = { minX: 0, minY: 0, maxX: 12.1, maxY: 9.05 };
  let checked = 0, cut = 0, untouched = 0, maxDiff = 0;
  for (const bit of BITS) {
    for (let trial = 0; trial < 2; trial++) {
      const g = createCarveGrid({ ...ext, thickness: T });
      const surf = bitSurface(bit), rb = refBit(bit);
      const pieces = []; // [ax, ay, bx, by, depth] everything carved so far
      for (let p = 0; p < 4; p++) {
        const n = 2 + Math.floor(rnd() * 4), pts = [];
        for (let k = 0; k < n; k++) pts.push({ x: -1 + rnd() * 14, y: -1 + rnd() * 11 });
        const closed = rnd() < 0.3 && n > 2, depth = rnd() < 0.15 ? T + 1 : 0.3 + rnd() * 6; // some through (deeper than the board)
        const before = g.hl.slice();
        carvePath(g, pts, closed, depth, surf);
        for (let k = 0; k < g.hl.length; k++) assert.ok(g.hl[k] <= before[k], `${bit.cutterShape} trial ${trial}: no sample is higher after a carve (${k})`);
        for (let k = 1; k < n; k++) pieces.push([pts[k - 1].x, pts[k - 1].y, pts[k].x, pts[k].y, depth]);
        if (closed) pieces.push([pts[n - 1].x, pts[n - 1].y, pts[0].x, pts[0].y, depth]);
      }
      const LX = 2 * g.nx + 1, LY = 2 * g.ny + 1;
      for (let b = 0; b < LY; b++) for (let a = b & 1; a < LX; a += 2) { // (the samples: the cells' corners and centres)
        const x = g.x0 - g.dx / 2 + (a * g.dx) / 2, y = g.y0 - g.dy / 2 + (b * g.dy) / 2;
        let ref = 0; // the board's top: no cut reaches the point
        for (const [ax, ay, bx, by, D] of pieces) { const d = refPieceDist(ax, ay, bx, by, x, y); if (d <= rb.reach) ref = Math.min(ref, Math.max(-T, -D + rb.h(d))); }
        const v = g.hl[b * LX + a], diff = Math.abs(v - ref);
        maxDiff = Math.max(maxDiff, diff);
        assert.ok(diff <= 1e-9, `${bit.cutterShape} trial ${trial}: sample (${a}, ${b}) = the exact carve at its point (${v} vs ${ref})`);
        if (a & 1 && b & 1) assert.strictEqual(g.hc[((b - 1) >> 1) * g.nx + ((a - 1) >> 1)], v, "a cell's height is its centre sample");
        checked++; if (ref < 0) cut++; else { untouched++; assert.strictEqual(v, 0, 'a sample no cut reaches keeps the board top'); }
      }
    }
  }
  ok(cut > 2000 && untouched > 200, `random paths x ${BITS.length} bits: ${checked} samples checked, ${cut} cut, ${untouched} untouched (the board's top kept)`);
  ok(maxDiff <= 1e-9, `every sample = the exact carve at its point (max difference ${maxDiff.toExponential(2)} mm); never higher after a carve; each cell's height is its centre sample`);
}

// a cell an earlier, deeper cut left keeps that height under a shallower cut (min, never raised); a later deeper cut lowers it
{
  const g = createCarveGrid({ minX: 0, minY: 0, maxX: 10, maxY: 10, thickness: 19.05 });
  const em = bitSurface({ cutterShape: 'endmill', toolDia: 6.35 }), ball = bitSurface({ cutterShape: 'ballnose', toolDia: 3.175 });
  carvePath(g, [{ x: 2, y: 5 }, { x: 8, y: 5 }], false, 6, em);
  const k = g.idx(Math.round((5 - g.x0) / g.dx), Math.round((5 - g.y0) / g.dy)), deep = g.hc[k];
  carvePath(g, [{ x: 2, y: 5 }, { x: 8, y: 5 }], false, 2, ball);
  ok(deep === -6 && g.hc[k] === -6, `a shallower ball after a 6 mm end mill leaves the cell at -6 (${g.hc[k]})`);
  carvePath(g, [{ x: 2, y: 5 }, { x: 8, y: 5 }], false, 8, ball);
  const d = Math.abs(g.y0 + Math.round((5 - g.y0) / g.dy) * g.dy - 5), r = 3.175 / 2;
  ok(Math.abs(g.hc[k] - (-8 + r - Math.sqrt(r * r - d * d))) < 1e-12, `a deeper ball takes it to the ball's surface at the cell's centre, ${d.toFixed(3)} mm off its travel (${g.hc[k]})`);
}

// ── 2. a FILL and a through cut ──
{
  const T = 19.05, g = createCarveGrid({ minX: 0, minY: 0, maxX: 20, maxY: 20, thickness: T });
  fillRings(g, [[{ x: 4, y: 4 }, { x: 16, y: 4 }, { x: 16, y: 16 }, { x: 4, y: 16 }]], 5);
  const at = (x, y) => g.hc[g.idx(Math.round((x - g.x0) / g.dx), Math.round((y - g.y0) / g.dy))];
  ok(at(10, 10) === -5 && at(2, 2) === 0, `a fill: its floor at -5 inside (${at(10, 10)}), the top outside (${at(2, 2)})`);
  carvePath(g, [{ x: 10, y: 1 }, { x: 10, y: 19 }], false, 25, bitSurface({ cutterShape: 'endmill', toolDia: 3.175 }));
  ok(at(10, 2) === -T, `a cut deeper than the board: the bottom (-T), no wood (${at(10, 2)})`);
}

// ── 3. THE GRID IS CELLS ──
{
  ok(CARVE_GRID.cells === true, 'CARVE_GRID declares a grid of CELLS (cells: true)');
  const gp = gridPoints(76.2, 72.4);
  ok(gp.nx === 381 && Math.abs(gp.dx - 0.2) < 1e-12 && Math.abs(gp.ox - 0.1) < 1e-12, `the 3 in coin: 381 cells of 0.2 mm, the first point half a cell in (${gp.nx}, ${gp.dx}, ${gp.ox})`);
  const big = gridPoints(300, 120);
  ok(big.nx === CARVE_GRID.maxCells && Math.abs(big.nx * big.dx - 300) < 1e-9, `a 300 mm side: capped at ${CARVE_GRID.maxCells} cells, which tile it (${big.nx} x ${big.dx.toFixed(4)})`);
  const g = createCarveGrid({ minX: 10, minY: 20, maxX: 13, maxY: 21, thickness: 5 });
  ok(g.cells && Math.abs(g.x0 - (10 + g.dx / 2)) < 1e-12 && Math.abs(g.x0 + (g.nx - 0.5) * g.dx - 13) < 1e-12, 'the cells tile the rectangle: the first centre half a cell in, the last cell ends on the edge');
}

// ── 4. THE REVIEW DRAWS THE GRID ONLY ──
{
  const rm = read('../packages/core/relief-model.js'), view = read('../apps/shaper/src/review-view.js'), hf = read('../apps/shaper/src/review-heightfield.js');
  ok(!/createRimRule|meshZ|quadClass|isoFromHigh|createSettledBuilder|settledMeshes/.test(rm), 'relief-model builds no settled mesh and reads no rim rule (the heights it invented: BUG-919)');
  ok(!/createSettledBuilder|liveBottom/.test(view) && /createHeightField/.test(view) && /heightField\.setGrid\(grid, rel\.board\.skirt\)/.test(view), 'the Review draws the grid (review-heightfield.js), nothing else, for the part and the simulation');
  ok(/import \{ wallTolOf, NO_STEP, SUB_CELL \} from '#core\/heightmap-carve\.js'/.test(hf) && /g\.steps\) \{ dataS\.set\(g\.steps\); dataQ\.set\(g\.hq\); \}/.test(hf) && /texelFetch\(hfQ/.test(hf) && /texelFetch\(hfL/.test(hf) && /texelFetch\(hfS/.test(hf), 'the drawing reads the cells\' samples and the part\'s proven steps (#core cellSteps, made in the worker; one model: the shader and cellSurfaceAt)');
  const fp = { kind: 'cut', cutType: 'pocket', rings: [[[0, 0], [20, 0], [20, 20], [0, 20]]], center: [[3, 3], [17, 3], [17, 17], [3, 17]], toolPaths: [{ points: [{ x: 3, y: 3 }, { x: 17, y: 3 }, { x: 17, y: 17 }, { x: 3, y: 17 }], closed: true }] };
  const rel = buildRelief({ stock: { thickness: 19.05 }, items: [{ key: 'p', cutType: 'pocket', cutDepth: 4, footprints: [fp], shape: { cutterShape: 'ballnose', toolDia: 6.35 } }] });
  ok(rel.grid && rel.grid.cells && Object.keys(rel.meshes).sort().join() === 'bottom,side,top', `buildRelief: the grid (cells) and the board beyond it (meshes ${Object.keys(rel.meshes).join(', ')})`);
  ok(rel.stats.cells === rel.grid.nx * rel.grid.ny, `stats.cells = the grid's cells (${rel.stats.cells})`);
  let lowest = 0; for (const v of rel.grid.hc) lowest = Math.min(lowest, v);
  ok(Math.abs(lowest + 4) < 1e-9, `the ball's tip at the pocket's depth (-4): the grid's lowest cell (${lowest})`);
}

// ── 5. THE SURFACE DRAWN (advisor round 3: #core heightmap-carve cellSteps / cellSurfaceAt, the shader's own model) ──
{
  const rnd = seeded(2146), T = 12, ext = { minX: 0, minY: 0, maxX: 12.1, maxY: 9.05 };
  let stepWalls = 0, levels = 0, levelSides = 0, levelWalls = 0, samples = 0, worstSample = -Infinity, worstEqual = 0, sides = 0, worstSide = 0, endSides = 0, endWalls = 0, stepSides = 0, worstStepSide = 0, steps = 0, cells = 0, worstNear = -Infinity, dense = 0, aboveCount = 0, mutantA = 0, mutantB = 0, subs = 0, subSamples = 0, worstSub = 0, steepSides = 0, specks = 0, specksLevel = 0;
  for (const bit of BITS) for (let trial = 0; trial < 2; trial++) {
    const g = createCarveGrid({ ...ext, thickness: T }), surf = bitSurface(bit), rb = refBit(bit), pieces = [];
    for (let p = 0; p < 4; p++) {
      const n = 2 + Math.floor(rnd() * 4), pts = [];
      for (let k = 0; k < n; k++) pts.push({ x: -1 + rnd() * 14, y: -1 + rnd() * 11 });
      const depth = rnd() < 0.15 ? T + 1 : 0.3 + rnd() * 6;
      carvePath(g, pts, false, depth, surf);
      for (let k = 1; k < n; k++) pieces.push([pts[k - 1].x, pts[k - 1].y, pts[k].x, pts[k].y, depth]);
    }
    const exact = (x, y) => { let z = 0; for (const [ax, ay, bx, by, D] of pieces) { const d = refPieceDist(ax, ay, bx, by, x, y); if (d <= rb.reach) z = Math.min(z, Math.max(-T, -D + rb.h(d))); } return z; };
    const S = new Float32Array(4 * g.nx * g.ny);
    cellSteps(g, S);
    const hx = g.dx / 2, hy = g.dy / 2, tol = wallTolOf(g), e = 1e-10, kind = (i, j) => S[4 * (j * g.nx + i)], step = (i, j) => kind(i, j) !== NO_STEP && kind(i, j) !== SUB_CELL && S[4 * (j * g.nx + i) + 1] < 1e8, level = (i, j) => kind(i, j) !== NO_STEP && kind(i, j) !== SUB_CELL && S[4 * (j * g.nx + i) + 1] >= 1e8;
    const LXg = 2 * g.nx + 1, steepCell = (i, j) => { const q = 2 * j * LXg + 2 * i, z = [q, q + 2, q + 2 * LXg, q + 2 * LXg + 2, q + LXg + 1].map((v) => g.hl[v]); return Math.max(...z) - Math.min(...z) > 2 * Math.max(g.dx, g.dy); };
    for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) {
      const cx = g.x0 + i * g.dx, cy = g.y0 + j * g.dy, st = step(i, j) || level(i, j);
      cells++; if (step(i, j)) steps++; if (level(i, j)) levels++;
      // its five samples (read from inside the cell): never above the wood; equal to it where the cell has no step
      for (const [a, b] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const x = cx + a * (hx - e), y = cy + b * (hy - e), v = cellSurfaceAt(g, S, x, y) - exact(cx + a * hx, cy + b * hy);
        worstSample = Math.max(worstSample, v); samples++;
        assert.ok(v <= 1e-6, `${bit.cutterShape}: the drawn surface is above the wood at a sample of cell (${i}, ${j}) by ${v}`);
        if (!st) worstEqual = Math.max(worstEqual, Math.abs(v));
      }
      // round 6: a SUBDIVIDED cell's own samples (its sides' middles, its quarter cells' centres): equal to the wood
      if (kind(i, j) === SUB_CELL) {
        subs++;
        for (const [a, b] of [[0, -1], [1, 0], [0, 1], [-1, 0], [-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) { const x = cx + a * (hx - e), y = cy + b * (hy - e), v = Math.abs(cellSurfaceAt(g, S, x, y) - exact(cx + a * hx, cy + b * hy)); worstSub = Math.max(worstSub, v); subSamples++; }
      }
      // its +x and +y sides (3 points each): the same surface on both sides, but where a step cell meets its neighbour (within the tolerance)
      for (const [di, dj] of [[1, 0], [0, 1]]) {
        if (i + di >= g.nx || j + dj >= g.ny) continue;
        for (const f of [-0.6, 0, 0.6]) {
          const x = cx + (di ? hx : f * hx), y = cy + (dj ? hy : f * hy), d = Math.abs(cellSurfaceAt(g, S, x - di * e, y - dj * e) - cellSurfaceAt(g, S, x + di * e, y + dj * e));
          if (level(i, j) || level(i + di, j + dj)) { levelSides++; if (d > tol) levelWalls++; } else if (st && step(i + di, j + dj)) { stepSides++; if (d > tol) stepWalls++; } else if (st || step(i + di, j + dj)) { endSides++; if (d > tol) endWalls++; } else { sides++; worstSide = Math.max(worstSide, d); }
        }
      }
    }
    // advisor round 4: EVERYWHERE, on a fine grid (a quarter of a cell): the drawn surface no higher than the highest wood within half a cell of the point plus
    // ABOVE_MM; the same check on two mutations must fail (it bites): the steps' high flats raised 0.3 mm; a grid carved without the last piece
    const fine = Math.min(g.dx, g.dy) / 4, FX = Math.floor((ext.maxX - ext.minX) / fine) + 1, FY = Math.floor((ext.maxY - ext.minY) / fine) + 1, ex = new Float64Array(FX * FY);
    for (let b = 0; b < FY; b++) for (let a = 0; a < FX; a++) ex[b * FX + a] = exact(ext.minX + a * fine, ext.minY + b * fine);
    const rad = Math.max(g.dx, g.dy) / 2, rI = Math.ceil(rad / fine);
    // (the wood within half a cell, on the fine grid and at every exact SAMPLE point there (the lattice at half the cell, the quarter cells' centres): a ridge
    // narrower than the fine grid's step stands at its sample)
    const samplesNear = (x, y) => {
      let m = -Infinity; const lx0 = g.x0 - hx, ly0 = g.y0 - hy;
      for (let bb = Math.floor((y - rad - ly0) / hy); bb <= Math.ceil((y + rad - ly0) / hy); bb++) for (let aa = Math.floor((x - rad - lx0) / hx); aa <= Math.ceil((x + rad - lx0) / hx); aa++) { const px = lx0 + aa * hx, py = ly0 + bb * hy; if ((px - x) ** 2 + (py - y) ** 2 <= rad * rad) m = Math.max(m, exact(px, py)); }
      for (let bb = Math.floor((y - rad - ly0) / (hy / 2)); bb <= Math.ceil((y + rad - ly0) / (hy / 2)); bb++) for (let aa = Math.floor((x - rad - lx0) / (hx / 2)); aa <= Math.ceil((x + rad - lx0) / (hx / 2)); aa++) { if (!(aa & 1) || !(bb & 1)) continue; const px = lx0 + aa * hx / 2, py = ly0 + bb * hy / 2; if ((px - x) ** 2 + (py - y) ** 2 <= rad * rad) m = Math.max(m, exact(px, py)); }
      return m;
    };
    const over = (drawn) => { let worst = -Infinity, count = 0; for (let b = 0; b < FY; b++) for (let a = 0; a < FX; a++) { const v = drawn(ext.minX + a * fine, ext.minY + b * fine); if (v <= ex[b * FX + a] + 1e-9) continue; let near = -Infinity; for (let w = Math.max(0, b - rI); w <= Math.min(FY - 1, b + rI); w++) for (let u = Math.max(0, a - rI); u <= Math.min(FX - 1, a + rI); u++) if (((u - a) ** 2 + (w - b) ** 2) * fine * fine <= rad * rad) near = Math.max(near, ex[w * FX + u]); near = Math.max(near, samplesNear(ext.minX + a * fine, ext.minY + b * fine)); const d = v - near; if (d > worst) { worst = d; wx = ext.minX + a * fine; wy = ext.minY + b * fine; wv = v; wn = near; } if (d > ABOVE_MM) count++; } return { worst, count, wx, wy, wv, wn }; }; let wx, wy, wv, wn;
    const real = over((x, y) => cellSurfaceAt(g, S, x, y));
    // the specks along steep walls; and on a mutation (every subdivided cell drawn LEVEL at its lowest sample, round 5's rule for a wall no line holds) (it bites)
    const specksOf = (SS) => { let n = 0, all = 0; for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) for (const [di, dj] of [[1, 0], [0, 1]]) {
      if (i + di >= g.nx || j + dj >= g.ny || !steepCell(i, j) || !steepCell(i + di, j + dj)) continue;
      all++; const cx = g.x0 + i * g.dx, cy = g.y0 + j * g.dy; let jump = 0;
      for (const f of [-0.6, 0, 0.6]) { const x = cx + (di ? hx : f * hx), y = cy + (dj ? hy : f * hy); jump = Math.max(jump, Math.abs(cellSurfaceAt(g, SS, x - di * e, y - dj * e) - cellSurfaceAt(g, SS, x + di * e, y + dj * e))); }
      if (jump > SPECK_MM) n++;
    } return [n, all]; };
    const [sp, sa] = specksOf(S); specks += sp; steepSides += sa;
    const Sl = S.slice(); for (let k = 0; k < g.nx * g.ny; k++) if (Sl[4 * k] === SUB_CELL) { const i = k % g.nx, j = (k / g.nx) | 0, q = 2 * j * LXg + 2 * i, lo = Math.min(g.hl[q], g.hl[q + 2], g.hl[q + 2 * LXg], g.hl[q + 2 * LXg + 2], g.hl[q + LXg + 1]); Sl[4 * k] = 0; Sl[4 * k + 1] = 1e9; Sl[4 * k + 2] = lo; Sl[4 * k + 3] = lo; }
    specksLevel += specksOf(Sl)[0];
    worstNear = Math.max(worstNear, real.worst); dense += FX * FY; aboveCount += real.count;
    const Sm = S.slice(); for (let q = 0; q < Sm.length; q += 4) if (Sm[q] !== NO_STEP) Sm[q + 2] += 0.3;
    mutantA += over((x, y) => cellSurfaceAt(g, Sm, x, y)).count;
    const g2 = createCarveGrid({ ...ext, thickness: T }), keep = pieces.slice(0, -1); // (each kept piece again, the last left out)
    for (const [ax, ay, bx, by, D] of keep) carvePath(g2, [{ x: ax, y: ay }, { x: bx, y: by }], false, D, surf);
    const S2 = cellSteps(g2, new Float32Array(4 * g2.nx * g2.ny));
    mutantB += over((x, y) => cellSurfaceAt(g2, S2, x, y)).count;
  }
  ok(worstSample <= 1e-6 && worstEqual <= 1e-6, `random paths x ${BITS.length} bits: the drawn surface at ${samples} samples: never above the wood (worst ${worstSample.toExponential(2)} mm), equal to it in every cell without a step (worst ${worstEqual.toExponential(2)} mm)`);
  ok(worstSide <= 1e-6 && stepWalls <= 0.2 * stepSides, // (a wall to a sloped top: each cell's high side flat at its own lowest: a small step between them)
     `CONTINUOUS: ${sides} points on cells' sides: the same surface on both sides (worst ${worstSide.toExponential(2)} mm); ${stepSides} between two cells a true step splits (${steps} of ${cells} cells): ${stepWalls} past the wall tolerance (a wall there); where a step ends in a cell it does not split: ${endWalls} of ${endSides} points a wall (the step's own height); beside the ${levels} cells of floors on more levels (drawn level): ${levelWalls} of ${levelSides} points a wall`);
  ok(subs > 0 && worstSub <= 1e-6, `SUBDIVIDED steep cells (${subs}): the surface equal to the wood at their ${subSamples} own samples (sides' middles, quarter cells' centres; worst ${worstSub.toExponential(2)} mm)`);
  // advisor round 6: SPECKS: along a steep wall (two neighbouring cells whose samples are more than 2 cells apart in height) the drawn surface jumps by more than
  // SPECK_MM at a side shared by the two (3 points a side): a dark sliver of wall between them
  ok(specks <= SPECKS_MAX * steepSides && specksLevel > 10 * Math.max(1, specks), `SPECKS: ${specks} of ${steepSides} sides between two steep cells jump by more than ${SPECK_MM} mm (at most ${100 * SPECKS_MAX}%; the walls drawn level instead: ${specksLevel})`);
  ok(aboveCount === 0 && worstNear <= ABOVE_MM, `EVERYWHERE (${dense} points of a quarter-cell grid): never more than ${ABOVE_MM} mm above the highest wood within half a cell (worst ${worstNear.toFixed(4)} mm)`);
  ok(mutantA > 0 && mutantB > 0, `the check bites: the steps' high flats raised 0.3 mm: ${mutantA} points over; a cut left out of the drawn grid: ${mutantB} points over`);
}
// a ball's scallops JOIN (no step, no wall: one continuous surface); an end mill's wall runs WHERE ITS CUT ENDS (not on the grid's lines)
{
  const g = createCarveGrid({ minX: 0, minY: 0, maxX: 20, maxY: 20, thickness: 19.05 });
  const ball = bitSurface({ cutterShape: 'ballnose', toolDia: 3.175 }), em = bitSurface({ cutterShape: 'endmill', toolDia: 9.525 });
  for (let y = 2; y < 6; y += 0.6) carvePath(g, [{ x: 1, y }, { x: 19, y: y + 1.3 }], false, 1, ball);
  carvePath(g, [{ x: 4, y: 15 }, { x: 16, y: 19 }], false, 3, em); // (apart from the scallops)
  const S = new Float32Array(4 * g.nx * g.ny);
  cellSteps(g, S);
  let cells = 0, steps = 0;
  for (let j = Math.ceil((3.5 - g.y0) / g.dy); j < Math.floor((6 - g.y0) / g.dy); j++) for (let i = Math.ceil((3 - g.x0) / g.dx); i < Math.floor((17 - g.x0) / g.dx); i++) { cells++; if (S[4 * (j * g.nx + i)] !== NO_STEP) steps++; }
  ok(steps === 0 && cells > 500, `a ball's scallops join: ${steps} of ${cells} cells across the passes split by a step (the surface is continuous there)`);
  // along the end mill's wall: 0.06 mm inside its reach the floor, 0.06 mm outside the top (the wall within that of the cut's edge, wherever the grid's lines run)
  const ux = 12 / Math.hypot(12, 4), uy = 4 / Math.hypot(12, 4), R = 9.525 / 2;
  let inOk = 0, outOk = 0, n = 0;
  for (let s = 1; s < 12; s += 0.05) for (const side of [-1, 1]) {
    const bx = 4 + s * ux, by = 15 + s * uy, nx = -uy * side, ny = ux * side;
    const yIn = by + ny * (R - 0.06), yOut = by + ny * (R + 0.06);
    if (yIn < 0.5 || yIn > 19.5 || yOut < 0.5 || yOut > 19.5) continue;
    n++;
    if (Math.abs(cellSurfaceAt(g, S, bx + nx * (R - 0.06), yIn) + 3) < 1e-6) inOk++;
    if (Math.abs(cellSurfaceAt(g, S, bx + nx * (R + 0.06), yOut)) < 1e-6) outOk++;
  }
  ok(n > 150 && inOk >= 0.97 * n && outOk >= 0.97 * n, `an end mill's wall runs where its cut ends: 0.06 mm inside it the floor (${inOk} / ${n}), outside it the top (${outOk} / ${n}) (the cell is ${g.dx.toFixed(3)} mm)`);
}

// ── 6. THE CARVE IN THE BACKGROUND (advisor round 3): op-paths carveJob = op-derive's 'carve' job on the paths port (here the in-process localPort: the worker's
// own code on copies of the messages) = #core relief-model carveRelief, the very grid buildRelief carves itself; a later carve supersedes an earlier one ──
{
  const { carveJob, setPathsPort, localPort } = await import('../apps/shaper/src/op-paths.js');
  setPathsPort(localPort({ async: true }));
  const fp = (x0, w) => ({ kind: 'cut', cutType: 'pocket', rings: [[[x0, 0], [x0 + w, 0], [x0 + w, 20], [x0, 20]]], center: [[x0 + 3, 3], [x0 + w - 3, 3], [x0 + w - 3, 17], [x0 + 3, 17]], toolPaths: [{ points: [{ x: x0 + 3, y: 3 }, { x: x0 + w - 3, y: 3 }, { x: x0 + w - 3, y: 17 }, { x: x0 + 3, y: 17 }], closed: true }] });
  const items = [{ key: 'p', cutType: 'pocket', cutDepth: 4, footprints: [fp(0, 20)], shape: { cutterShape: 'ballnose', toolDia: 6.35 } }, { key: 'q', cutType: 'pocket', cutDepth: 2.5, footprints: [fp(25, 15)], shape: { cutterShape: 'endmill', toolDia: 3.175 } }];
  const full = buildRelief({ stock: { thickness: 19.05 }, items }), lazy = buildRelief({ stock: { thickness: 19.05 }, items, carve: false });
  ok(lazy.grid === null && lazy.carve && lazy.carve.plans.length === 2 && full.grid, 'buildRelief with carve: false leaves the grid to the caller and hands it the job (plain data)');
  const g = carvedGrid(await carveJob(lazy.carve)), steps = cellSteps(full.grid, new Float32Array(4 * full.grid.nx * full.grid.ny));
  ok(g.nx === full.grid.nx && g.ny === full.grid.ny && g.hl.every((v, k) => v === Math.fround(full.grid.hl[k])) && g.hc.every((v, k) => v === full.grid.hc[k]) && g.steps.every((v, k) => Object.is(v, steps[k])),
    `the background carve = buildRelief's own grid, sample for sample, and its cells' steps (${g.nx} x ${g.ny} cells)`);
  const first = carveJob(lazy.carve), second = carveJob(lazy.carve);
  ok((await first) === null && (await second) !== null, 'a later carve supersedes an earlier one (it resolves null; the last one carves)');
}

console.log(`review-truth-1146: ${passed} passed`);
