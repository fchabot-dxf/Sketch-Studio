// tests/review-truth-1146-node.test.js — TASK 1146 (BUG-918): the 3D Review's stock is a HEIGHT FIELD and nothing else. Pure node.
//  1. THE PROPERTY, on random paths x every bit kind (end mill, ball, V (sharp and with a flat tip), bowl, tapered flat, tapered ball), random depths (some
//     through): after each carve no cell is HIGHER than before; every cell equals the EXACT lowest the bits reach over its cell (a brute-force reference written
//     here: the nearest distance from each piece to the cell found by a golden-section search along the piece, the profile read from #core cutter-profile), so
//     no cell is lower than the exact carve allows; a cell is never above the exact surface at any point inside it (25 points per cell: no spike can be drawn);
//     a cell no cut reaches keeps the height it had (the board's top, or what an earlier cut left).
//  2. A FILL (an Origin pocket's area) and a through cut on the cells grid: the floor at its depth, the bottom for a through one.
//  3. THE GRID IS CELLS (CARVE_GRID cells: true): they tile the rectangle (the first point half a cell in), at most the declared cell wide, capped.
//  4. THE REVIEW DRAWS THE GRID ONLY: buildRelief's meshes are the board beyond the grid (no floor / wall meshes, no settled mesh, no rim rule read by
//     relief-model); the view draws rel.grid (review-heightfield.js) and holds no other carve.
import assert from 'node:assert';
import fs from 'node:fs';
import { createCarveGrid, carvePath, fillRings, bitSurface, CARVE_GRID, gridPoints, segmentBoxDistance, cellSurfaces, cellSurfaceAt, wallTolOf } from '#core/heightmap-carve.js';
import { cutterProfile } from '#core/cutter-profile.js';
import { buildRelief } from '#core/relief-model.js';

let passed = 0;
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
// the nearest distance from the piece (ax, ay)-(bx, by) to the box [cx +- hx] x [cy +- hy]: the point-to-box distance is convex along the piece: golden section
function refPieceBox(ax, ay, bx, by, cx, cy, hx, hy) {
  const f = (t) => { const x = ax + (bx - ax) * t - cx, y = ay + (by - ay) * t - cy; return Math.hypot(Math.max(0, Math.abs(x) - hx), Math.max(0, Math.abs(y) - hy)); };
  let lo = 0, hi = 1; const G = (Math.sqrt(5) - 1) / 2;
  let m1 = hi - G * (hi - lo), m2 = lo + G * (hi - lo), f1 = f(m1), f2 = f(m2);
  for (let it = 0; it < 80; it++) {
    if (f1 <= f2) { hi = m2; m2 = m1; f2 = f1; m1 = hi - G * (hi - lo); f1 = f(m1); } else { lo = m1; m1 = m2; f1 = f2; m2 = lo + G * (hi - lo); f2 = f(m2); }
  }
  return Math.min(f(0), f(1), f1, f2);
}
const refPieceDist = (ax, ay, bx, by, x, y) => { const vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy; let t = L2 > 1e-18 ? ((x - ax) * vx + (y - ay) * vy) / L2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(x - ax - t * vx, y - ay - t * vy); };

// ── 1. THE PROPERTY ──
{
  const rnd = seeded(1146);
  const T = 12, ext = { minX: 0, minY: 0, maxX: 12.1, maxY: 9.05 };
  let cellsChecked = 0, cut = 0, untouched = 0, pointChecks = 0, maxDiff = 0;
  for (const bit of BITS) {
    for (let trial = 0; trial < 2; trial++) {
      const g = createCarveGrid({ ...ext, thickness: T });
      const surf = bitSurface(bit), rb = refBit(bit);
      const pieces = []; // [ax, ay, bx, by, depth] everything carved so far
      for (let p = 0; p < 4; p++) {
        const n = 2 + Math.floor(rnd() * 4), pts = [];
        for (let k = 0; k < n; k++) pts.push({ x: -1 + rnd() * 14, y: -1 + rnd() * 11 });
        const closed = rnd() < 0.3 && n > 2, depth = rnd() < 0.15 ? T + 1 : 0.3 + rnd() * 6; // some through (deeper than the board)
        const before = g.hc.slice();
        carvePath(g, pts, closed, depth, surf);
        for (let k = 0; k < g.hc.length; k++) assert.ok(g.hc[k] <= before[k], `${bit.cutterShape} trial ${trial}: no cell is higher after a carve (cell ${k})`);
        for (let k = 1; k < n; k++) pieces.push([pts[k - 1].x, pts[k - 1].y, pts[k].x, pts[k].y, depth]);
        if (closed) pieces.push([pts[n - 1].x, pts[n - 1].y, pts[0].x, pts[0].y, depth]);
      }
      const hx = g.dx / 2, hy = g.dy / 2;
      for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) {
        const k = j * g.nx + i, cx = g.x0 + i * g.dx, cy = g.y0 + j * g.dy;
        let ref = 0; // the board's top: no cut reaches the cell
        for (const [ax, ay, bx, by, D] of pieces) {
          if (refPieceDist(ax, ay, bx, by, cx, cy) > rb.reach + Math.hypot(hx, hy) + 1e-9) continue;
          const dc = refPieceBox(ax, ay, bx, by, cx, cy, hx, hy);
          if (dc <= rb.reach + 1e-12) ref = Math.min(ref, Math.max(-T, -D + rb.h(dc)));
        }
        const diff = Math.abs(g.hc[k] - ref);
        maxDiff = Math.max(maxDiff, diff);
        assert.ok(diff <= 1e-6, `${bit.cutterShape} trial ${trial}: cell (${i}, ${j}) = the exact lowest over its cell (${g.hc[k]} vs ${ref})`);
        cellsChecked++; if (ref < 0) cut++; else { untouched++; assert.strictEqual(g.hc[k], 0, 'a cell no cut reaches keeps the board top'); }
        // never above the exact surface anywhere inside the cell (25 points): the drawn column never stands above real wood
        for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) {
          const x = cx - hx + (a / 4) * 2 * hx, y = cy - hy + (b / 4) * 2 * hy;
          let z = 0;
          for (const [ax, ay, bx, by, D] of pieces) { const d = refPieceDist(ax, ay, bx, by, x, y); if (d <= rb.reach) z = Math.min(z, Math.max(-T, -D + rb.h(d))); }
          assert.ok(g.hc[k] <= z + 1e-9, `${bit.cutterShape}: cell (${i}, ${j}) is not above the exact surface at (${x.toFixed(3)}, ${y.toFixed(3)})`);
          pointChecks++;
        }
      }
    }
  }
  ok(cut > 1000 && untouched > 100, `random paths x ${BITS.length} bits: ${cellsChecked} cells checked, ${cut} cut, ${untouched} untouched (the board's top kept)`);
  ok(maxDiff <= 1e-6, `every cell = the exact lowest any bit reaches over it (max difference ${maxDiff.toExponential(2)} mm); never higher after a carve; ${pointChecks} points: never above the exact surface inside its cell`);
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
  ok(g.hc[k] === -8, `a deeper ball takes it to -8 (${g.hc[k]})`);
}

// segmentBoxDistance against the golden-section reference
{
  const rnd = seeded(7);
  let worst = 0;
  for (let n = 0; n < 4000; n++) {
    const s = [rnd() * 4 - 2, rnd() * 4 - 2, rnd() * 4 - 2, rnd() * 4 - 2], hx = 0.05 + rnd() * 0.3, hy = 0.05 + rnd() * 0.3;
    worst = Math.max(worst, Math.abs(segmentBoxDistance(s[0], s[1], s[2], s[3], hx, hy) - refPieceBox(s[0], s[1], s[2], s[3], 0, 0, hx, hy)));
  }
  ok(worst < 1e-9, `segmentBoxDistance = the golden-section nearest distance (4000 random pieces and boxes, worst ${worst.toExponential(2)})`);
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
  ok(!/createRimRule|meshZ|quadClass|isoFromHigh|createSettledBuilder|settledMeshes/.test(rm), 'relief-model builds no settled mesh and reads no rim rule (the heights it invented: BUG-918)');
  ok(!/createSettledBuilder|liveBottom/.test(view) && /createHeightField/.test(view) && /heightField\.setGrid\(grid, rel\.board\.skirt\)/.test(view), 'the Review draws the grid (review-heightfield.js), nothing else, for the part and the simulation');
  ok(/import \{ cellSurfaces, wallTolOf \} from '#core\/heightmap-carve\.js'/.test(hf) && /texelFetch\(hfA/.test(hf) && /texelFetch\(hfB/.test(hf), 'the drawing reads each cell\'s surface from #core cellSurfaces (one model: the shader and cellSurfaceAt)');
  const fp = { kind: 'cut', cutType: 'pocket', rings: [[[0, 0], [20, 0], [20, 20], [0, 20]]], center: [[3, 3], [17, 3], [17, 17], [3, 17]], toolPaths: [{ points: [{ x: 3, y: 3 }, { x: 17, y: 3 }, { x: 17, y: 17 }, { x: 3, y: 17 }], closed: true }] };
  const rel = buildRelief({ stock: { thickness: 19.05 }, items: [{ key: 'p', cutType: 'pocket', cutDepth: 4, footprints: [fp], shape: { cutterShape: 'ballnose', toolDia: 6.35 } }] });
  ok(rel.grid && rel.grid.cells && Object.keys(rel.meshes).sort().join() === 'bottom,side,top', `buildRelief: the grid (cells) and the board beyond it (meshes ${Object.keys(rel.meshes).join(', ')})`);
  ok(rel.stats.cells === rel.grid.nx * rel.grid.ny, `stats.cells = the grid's cells (${rel.stats.cells})`);
  let lowest = 0; for (const v of rel.grid.hc) lowest = Math.min(lowest, v);
  ok(Math.abs(lowest + 4) < 1e-9, `the ball's tip at the pocket's depth (-4): the grid's lowest cell (${lowest})`);
}

// ── 5. THE SURFACE DRAWN (advisor round 2: #core heightmap-carve cellSurfaces / cellSurfaceAt, the shader's own model) ──
{
  const rnd = seeded(2146), T = 12, ext = { minX: 0, minY: 0, maxX: 12.1, maxY: 9.05 };
  let samples = 0, worstSample = -Infinity, worstDense = -Infinity;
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
    const A = new Float32Array(4 * g.nx * g.ny), B = new Float32Array(4 * g.nx * g.ny);
    cellSurfaces(g, A, B);
    const hx = g.dx / 2 * (1 - 1e-6), hy = g.dy / 2 * (1 - 1e-6);
    for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) {
      const cx = g.x0 + i * g.dx, cy = g.y0 + j * g.dy;
      for (const [ox, oy] of [[0, 0], [-hx, -hy], [hx, -hy], [-hx, hy], [hx, hy]]) {
        const v = cellSurfaceAt(g, A, B, cx + ox, cy + oy) - exact(cx + ox, cy + oy);
        worstSample = Math.max(worstSample, v); samples++;
        assert.ok(v <= 1e-5, `${bit.cutterShape}: the drawn surface is above the wood at a sample point of cell (${i}, ${j}) by ${v}`);
      }
      // between the samples (4 more points a cell): a wall's place is a chord of the cut's curved edge: the wood within 0.02 mm of the point counts
      for (let a = 1; a < 4; a += 2) for (let b = 1; b < 4; b += 2) {
        const x = cx + (a / 2 - 1) * hx, y = cy + (b / 2 - 1) * hy;
        let near = -Infinity; for (const ox of [-0.02, 0, 0.02]) for (const oy of [-0.02, 0, 0.02]) near = Math.max(near, exact(x + ox, y + oy));
        worstDense = Math.max(worstDense, cellSurfaceAt(g, A, B, x, y) - near);
      }
    }
  }
  ok(worstSample <= 1e-5 && worstDense <= 0.25 * 0.2, `random paths x ${BITS.length} bits: the drawn surface (planes, edges) never above the exact carve at ${samples} sample points (cell centres and corners; worst ${worstSample.toExponential(2)} mm); between them (4 more points a cell; a wall within 0.02 mm of its place) at most ${worstDense.toFixed(3)} mm (within the wall tolerance, a quarter of the 0.2 mm cell)`);
}
// a ball's scallops JOIN (no wall between most cells); an end mill's wall runs WHERE ITS CUT ENDS (not on the grid's lines)
{
  const g = createCarveGrid({ minX: 0, minY: 0, maxX: 20, maxY: 20, thickness: 19.05 });
  const ball = bitSurface({ cutterShape: 'ballnose', toolDia: 3.175 }), em = bitSurface({ cutterShape: 'endmill', toolDia: 9.525 });
  for (let y = 2; y < 6; y += 0.6) carvePath(g, [{ x: 1, y }, { x: 19, y: y + 1.3 }], false, 1, ball);
  carvePath(g, [{ x: 4, y: 15 }, { x: 16, y: 19 }], false, 3, em); // (apart from the scallops)
  const A = new Float32Array(4 * g.nx * g.ny), B = new Float32Array(4 * g.nx * g.ny);
  cellSurfaces(g, A, B);
  const tol = wallTolOf(g);
  let borders = 0, walls = 0;
  for (let j = Math.ceil((3.5 - g.y0) / g.dy); j < Math.floor((6 - g.y0) / g.dy); j++) for (let i = Math.ceil((3 - g.x0) / g.dx); i < Math.floor((17 - g.x0) / g.dx); i++) { // the scallops' middle
    const x = g.x0 + (i + 0.5) * g.dx, y = g.y0 + j * g.dy, a = cellSurfaceAt(g, A, B, x - 1e-6, y), b = cellSurfaceAt(g, A, B, x + 1e-6, y);
    borders++; if (Math.abs(a - b) > tol) walls++;
  }
  ok(walls <= borders * 0.02, `a ball's scallops join: ${walls} of ${borders} cell borders across the passes are walls (tolerance ${tol.toFixed(3)} mm)`);
  // along the end mill's wall: 0.06 mm inside its reach the floor, 0.06 mm outside the top (the wall within that of the cut's edge, wherever the grid's lines run)
  const ux = 12 / Math.hypot(12, 4), uy = 4 / Math.hypot(12, 4), R = 9.525 / 2;
  let inOk = 0, outOk = 0, n = 0;
  for (let s = 1; s < 12; s += 0.05) for (const side of [-1, 1]) {
    const bx = 4 + s * ux, by = 15 + s * uy, nx = -uy * side, ny = ux * side;
    const yIn = by + ny * (R - 0.06), yOut = by + ny * (R + 0.06);
    if (yIn < 0.5 || yIn > 19.5 || yOut < 0.5 || yOut > 19.5) continue;
    n++;
    if (Math.abs(cellSurfaceAt(g, A, B, bx + nx * (R - 0.06), yIn) + 3) < 1e-6) inOk++;
    if (Math.abs(cellSurfaceAt(g, A, B, bx + nx * (R + 0.06), yOut)) < 1e-6) outOk++;
  }
  ok(n > 150 && inOk >= 0.97 * n && outOk >= 0.97 * n, `an end mill's wall runs where its cut ends: 0.06 mm inside it the floor (${inOk} / ${n}), outside it the top (${outOk} / ${n}) (the cell is ${g.dx.toFixed(3)} mm)`);
}

console.log(`review-truth-1146: ${passed} passed`);
