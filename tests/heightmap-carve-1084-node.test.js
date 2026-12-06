// tests/heightmap-carve-1084-node.test.js — TASK 1084: the Shaper 3D simulation / Review carves the wood as a HEIGHT-MAP GRID (#core/heightmap-carve.js, the method of
// the owner's DDCS Studio simulator) with each bit's EXACT profile (#core/cutter-profile.js cutterSurface: the cutter's own height above its tip at radius x, capped
// by the shank). Pure, no DOM.
//  1. each profile's CROSS-SECTION: a straight pass, per bit shape (end mill, ball nose shallow and deep, V-bit with and without a tip width, tapered ball / flat,
//     bowl shallow and deep): the crisp floor at every grid point = depth - the cutter's height at its distance from the pass (exact, 1e-9 mm), untouched past the
//     bit; the smooth field the same where the bit covers the whole cell.
//  2. NEVER BELOW THE BIT: no grid value is deeper than the true bit anywhere inside its cell (the crisp floor: at the point itself).
//  3. a CAPSULE SWEEP: a diagonal segment: every point's crisp floor = the profile at its exact distance to the segment (its round ends included).
//  4. an ARC (a polyline, the travel's own form): the crisp floor = the profile at the distance to the polyline; the groove's floor lies on the arc within the
//     chord's sagitta.
//  5. the DIRTY RECTANGLE: the bounds of the points a carve changed; cleared; a carve above the board or off the grid changes nothing.
//  6. the COVERAGE RAMP: one cell wide, centred on the bit's edge: the smooth field = coverage x the cut depth there; the crisp floor only where the bit covers
//     the point (coverage >= 1/2).
//  7. ORDER: two passes in either order, or a pass in two pieces, give the same wood (the end state of the simulation = the finished part).
//  8. a FILL (the area an Origin pocket clears inside its bit-centre path): even-odd, with a hole; the grid's SIZE (CARVE_GRID: the declared cell, capped).
// TASK 1146: CARVE_GRID's grid is CELLS now (each the lowest a bit reaches over its cell: tests/review-truth-1146-node.test.js); these sections read the POINT form
// (each point the bit's surface at the point itself: the form the Fusion part's square grid carves), its declaration CARVE_GRID less `cells`.
import assert from 'node:assert';
import { CARVE_GRID, createCarveGrid, carveSegment, carvePath, fillRings, clearDirty, resetCarveGrid, bitSurface as cutterSurface } from '#core/heightmap-carve.js';
import { cutterProfile } from '#core/cutter-profile.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
const near = (a, b, tol, m) => { assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} vs ${b} (tol ${tol})`); checks++; };

const BITS = [
  { name: 'end mill 1/4', bit: { cutterShape: 'endmill', toolDia: 6.35 }, depths: [3] },
  { name: 'ball nose 1/4', bit: { cutterShape: 'ballnose', toolDia: 6.35 }, depths: [1.5, 5] },
  { name: 'V-bit 90 1/2 tip 0.5', bit: { cutterShape: 'vbit', toolDia: 12.7, cutterAngle: 90, tipWidth: 0.5 }, depths: [3, 8] },
  { name: 'V-bit 60 no tip', bit: { cutterShape: 'vbit', toolDia: 12.7, cutterAngle: 60 }, depths: [4] },
  { name: 'tapered ball 1 mm 5 deg', bit: { cutterShape: 'taperball', toolDia: 1, taperAngle: 5, shankDia: 6.35 }, depths: [6, 40] },
  { name: 'tapered end mill 1 mm 10 deg', bit: { cutterShape: 'taperflat', toolDia: 1, taperAngle: 10, shankDia: 6.35 }, depths: [5] },
  { name: 'bowl 1/2 corner 3', bit: { cutterShape: 'bowl', toolDia: 12.7, cornerRadius: 3 }, depths: [2, 5] },
];
const T = 19.05;
const POINTS = { ...CARVE_GRID, cells: false };
const grid = (w = 40, h = 40) => createCarveGrid({ minX: -w / 2, minY: -h / 2, maxX: w / 2, maxY: h / 2, thickness: T, resolution: POINTS });
const at = (g, i, j) => g.idx(i, j);
const X = (g, i) => g.x0 + i * g.dx, Y = (g, j) => g.y0 + j * g.dy;
const segDist = (px, py, ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
  let t = L2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
};
const polyDist = (px, py, pts) => { let d = Infinity; for (let i = 1; i < pts.length; i++) d = Math.min(d, segDist(px, py, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y)); return d; };
// the TRUE bit: the surface depth at distance d from the bit's axis (null = the bit does not reach there or stays above the board)
const trueZ = (s, depth, d) => { if (d > s.reach + 1e-12) return null; const z = -depth + s.heightAt(d); return z < 0 ? Math.max(z, -T) : null; };

// ── 1. each profile's cross-section (a pass along x at y = 0, its middle far from the ends) ──
for (const { name, bit, depths } of BITS) {
  const s = cutterSurface(bit);
  ok(s && s.reach > 0 && s.heightAt(0) === 0, `${name}: a cutter surface, its tip at height 0 (reach ${s && s.reach})`);
  for (const depth of depths) {
    const g = grid();
    carveSegment(g, -15, 0, 15, 0, depth, s);
    const i = Math.round((0 - g.x0) / g.dx); // the column through x = 0
    const cell = Math.max(g.dx, g.dy);
    let crispPts = 0, smoothPts = 0;
    for (let j = 0; j < g.ny; j++) {
      const d = Math.abs(Y(g, j)), z = trueZ(s, depth, d), k = at(g, i, j);
      if (z === null) { if (d > s.reach + cell) { eq([g.h[k], g.hc[k]], [0, 0], `${name} ${depth} mm: untouched at ${d.toFixed(3)} mm (past the bit and its ramp)`); } continue; }
      near(g.hc[k], z, 1e-9, `${name} ${depth} mm: the crisp floor at ${d.toFixed(3)} mm = depth - the cutter's height there`); crispPts++;
      if (d <= s.reach - cell / 2) { near(g.h[k], z, 1e-9, `${name} ${depth} mm: the smooth field where the bit covers the cell (${d.toFixed(3)} mm)`); smoothPts++; }
    }
    ok(crispPts >= 5 && smoothPts >= 3, `${name} ${depth} mm: the section is sampled (${crispPts} crisp, ${smoothPts} smooth points; cell ${cell.toFixed(3)} mm)`);
    // the section's width at the board = cutterProfile's half-width (the one profile, read by the Paths view's bit marker): the last point cut is within a cell of it
    const p = cutterProfile(bit.cutterShape, bit.toolDia, bit.cutterAngle, depth, bit);
    if (p) { let w = 0; for (let j = 0; j < g.ny; j++) if (g.hc[at(g, i, j)] < 0) w = Math.max(w, Math.abs(Y(g, j))); ok(w <= p.xMax + 1e-9 && w >= p.xMax - cell, `${name} ${depth} mm: the groove reaches ${w.toFixed(3)} mm, cutterProfile's half-width ${p.xMax.toFixed(3)} (within a cell)`); }
  }
}
// the surface is READ from #core/cutter-profile.js (never restated): the ball's height, the tapered ball's shank, the bowl's corner, the flat tips
{
  const b = cutterSurface({ cutterShape: 'ballnose', toolDia: 6 });
  near(b.heightAt(3), 3, 1e-9, 'ball: its edge is r above its tip'); near(b.heightAt(1.5), 3 - Math.sqrt(9 - 2.25), 1e-9, 'ball: r - sqrt(r^2 - x^2)');
  eq(b.reach, 3, 'ball: as wide as its radius'); near(b.flatTo, 0, 1e-5, 'ball: no flat (a point)');
  const e = cutterSurface({ cutterShape: 'endmill', toolDia: 6.35 });
  eq([e.reach, e.flatTo, e.heightAt(2)], [3.175, 3.175, 0], 'end mill: flat across its width');
  const v = cutterSurface({ cutterShape: 'vbit', toolDia: 12.7, cutterAngle: 90 });
  eq(v.reach, 6.35, 'V-bit: as wide as its flutes'); near(v.heightAt(2), 2 - cutterProfile('vbit', 12.7, 90, 2, null).depthAt(2), 1e-9, 'V-bit: the cone of cutterProfile');
  const tb = cutterSurface({ cutterShape: 'taperball', toolDia: 1, taperAngle: 5, shankDia: 6.35 });
  eq(tb.reach, 3.175, 'tapered ball: capped by its shank');
  const bw = cutterSurface({ cutterShape: 'bowl', toolDia: 12.7, cornerRadius: 3 });
  eq(bw.heightAt(3.35), 0, 'bowl: flat out to r - c'); near(bw.flatTo, 6.35 - 3, 1e-5, 'bowl: its flat floor'); near(bw.heightAt(6.35), 3, 1e-9, 'bowl: c up at its edge');
  eq(cutterSurface({ cutterShape: 'bowl', toolDia: 6, cornerRadius: 4 }), null, 'a bowl corner wider than the radius: no surface (never guessed)');
}

// ── 2. never below the bit (every bit, every depth, a diagonal pass): the crisp floor at the point, the smooth field anywhere inside its cell ──
for (const { name, bit, depths } of BITS) {
  const s = cutterSurface(bit);
  for (const depth of depths) {
    const g = grid();
    carveSegment(g, -12, -7, 11, 9, depth, s);
    const half = Math.hypot(g.dx, g.dy) / 2;
    let worst = Infinity;
    for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) {
      const k = at(g, i, j), d = segDist(X(g, i), Y(g, j), -12, -7, 11, 9);
      const zc = trueZ(s, depth, d), zIn = trueZ(s, depth, Math.max(0, d - half));
      if (g.hc[k] < 0) { assert.ok(zc !== null && g.hc[k] >= zc - 1e-9, `${name} ${depth}: crisp ${g.hc[k]} below the bit ${zc} at ${d}`); }
      if (g.h[k] < 0) { assert.ok(zIn !== null && g.h[k] >= zIn - 1e-9, `${name} ${depth}: smooth ${g.h[k]} below the bit inside its cell ${zIn} at ${d}`); worst = Math.min(worst, g.h[k] - zIn); }
    }
    checks++;
    ok(worst >= -1e-9, `${name} ${depth} mm: never deeper than the true bit (smooth margin ${worst.toFixed(4)} mm)`);
  }
}

// ── 3. a capsule sweep: a diagonal segment, the round ends included ──
{
  const s = cutterSurface({ cutterShape: 'ballnose', toolDia: 6.35 }), depth = 2.5, g = grid();
  const changed = carveSegment(g, -8, -6, 7, 5, depth, s);
  ok(changed, 'the segment carved');
  let n = 0;
  for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) {
    const d = segDist(X(g, i), Y(g, j), -8, -6, 7, 5), z = trueZ(s, depth, d), k = at(g, i, j);
    if (z === null) { if (g.hc[k] !== 0) assert.fail(`crisp lowered where the bit does not reach (${d})`); continue; }
    if (Math.abs(g.hc[k] - z) > 1e-9) assert.fail(`capsule: ${g.hc[k]} vs ${z} at ${d}`);
    n++;
  }
  checks++;
  ok(n > 1000, `every point of the capsule (${n}) = the ball's profile at its distance to the segment, its round ends included`);
}

// ── 4. an arc, as the travel holds it (a polyline: the derivation's points), and the chord's sagitta ──
{
  const s = cutterSurface({ cutterShape: 'endmill', toolDia: 3.175 }), depth = 2, g = grid(60, 60), R = 20, N = 48;
  const pts = Array.from({ length: N / 4 + 1 }, (_, q) => ({ x: R * Math.cos((q / N) * 2 * Math.PI), y: R * Math.sin((q / N) * 2 * Math.PI) }));
  carvePath(g, pts, false, depth, s);
  let n = 0, worst = 0;
  for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) {
    const k = at(g, i, j), d = polyDist(X(g, i), Y(g, j), pts), z = trueZ(s, depth, d);
    if (z === null) continue;
    if (Math.abs(g.hc[k] - z) > 1e-9) assert.fail(`arc: ${g.hc[k]} vs ${z}`);
    n++;
    const off = Math.abs(Math.hypot(X(g, i), Y(g, j)) - R);
    const ang = Math.atan2(Y(g, j), X(g, i));
    if (off <= 0.5 && ang >= 0 && ang <= Math.PI / 2) worst = Math.max(worst, Math.abs(d - off)); // within the arc's sweep
  }
  const sagitta = R * (1 - Math.cos(Math.PI / N));
  checks++;
  ok(n > 500 && worst <= sagitta + 1e-9, `the arc's groove: every point = the profile at its distance to the polyline (${n}); that distance is within the chord's sagitta of the true arc's (${worst.toFixed(4)} <= ${sagitta.toFixed(4)} mm)`);
}

// ── 5. the dirty rectangle ──
{
  const s = cutterSurface({ cutterShape: 'endmill', toolDia: 6.35 }), g = grid();
  eq(g.dirty, null, 'a new grid: nothing dirty');
  carveSegment(g, -3, 2, 4, 2, 3, s);
  let i0 = Infinity, i1 = -1, j0 = Infinity, j1 = -1;
  for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) if (g.h[at(g, i, j)] !== 0 || g.hc[at(g, i, j)] !== 0) { i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j); }
  eq(g.dirty, { i0, i1, j0, j1 }, 'the dirty rectangle = the bounds of the points the carve changed');
  clearDirty(g); eq(g.dirty, null, 'cleared');
  eq(carveSegment(g, -3, 2, 4, 2, 3, s), false, 'the same pass again: nothing changes');
  eq(g.dirty, null, 'and nothing is dirty');
  eq(carveSegment(g, 100, 100, 120, 100, 3, s), false, 'a pass off the grid: nothing');
  eq(carveSegment(g, -3, -8, 4, -8, 0, s), false, 'a pass at depth 0 (above the board): nothing');
  eq(g.dirty, null, 'still nothing dirty');
  carveSegment(g, -3, -8, 4, -8, 2, s); ok(g.dirty && g.dirty.j1 < Math.round((0 - g.y0) / g.dy), 'a second pass: only its own rows');
  resetCarveGrid(g);
  ok(g.h.every((v) => v === 0) && g.hc.every((v) => v === 0) && g.dirty && g.dirty.i0 === 0 && g.dirty.i1 === g.nx - 1, 'reset: the uncut board, all of it dirty');
}

// ── 6. the coverage ramp (an end mill: the wall is at its radius) ──
{
  const s = cutterSurface({ cutterShape: 'endmill', toolDia: 6.35 }), depth = 4, g = grid();
  carveSegment(g, -15, 0, 15, 0, depth, s);
  const i = Math.round((0 - g.x0) / g.dx), cell = Math.max(g.dx, g.dy);
  let ramp = 0;
  for (let j = 0; j < g.ny; j++) {
    const d = Math.abs(Y(g, j)), c = Math.min(1, Math.max(0, 0.5 + (s.reach - d) / cell)), k = at(g, i, j);
    near(g.h[k], c > 0 ? -depth * c : 0, 1e-9, `the smooth field at ${d.toFixed(3)} mm = coverage ${c.toFixed(3)} x the depth`);
    eq(g.hc[k], c >= 0.5 ? -depth : 0, `the crisp floor at ${d.toFixed(3)} mm: ${c >= 0.5 ? 'cut (the bit covers the point)' : 'untouched'}`);
    if (c > 0 && c < 1) ramp++;
  }
  ok(ramp >= 1 && ramp <= 2 * 2, `the ramp is about one cell wide on each side (${ramp} points)`);
}

// ── 7. order: two passes either way, or one pass in two pieces: the same wood ──
{
  const s = cutterSurface({ cutterShape: 'ballnose', toolDia: 6.35 }), e = cutterSurface({ cutterShape: 'endmill', toolDia: 3.175 });
  const a = grid(), b = grid(), c = grid();
  carveSegment(a, -10, -2, 10, -2, 3, s); carveSegment(a, -10, 1, 10, 3, 5, e);
  carveSegment(b, -10, 1, 10, 3, 5, e); carveSegment(b, -10, -2, 10, -2, 3, s);
  eq([[...a.h], [...a.hc]], [[...b.h], [...b.hc]], 'two passes in either order: the same smooth and crisp fields');
  carveSegment(c, -10, 1, 10, 3, 5, e); carveSegment(c, -10, -2, 0, -2, 3, s); carveSegment(c, -10, -2, 10, -2, 3, s);
  let diff = 0; for (let k = 0; k < a.h.length; k++) diff = Math.max(diff, Math.abs(c.h[k] - a.h[k]), Math.abs(c.hc[k] - a.hc[k]));
  ok(diff <= 1e-12, `a pass carved part way, then whole: the same wood as carved whole once (largest difference ${diff} mm: the rounding of the part's own end)`);
}

// ── 8. a fill (even-odd, with a hole) and the grid's size ──
{
  const g = grid();
  const sq = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  fillRings(g, [sq(-10, -10, 10, 10), sq(-4, -4, 4, 4)], 6);
  const val = (x, y) => g.hc[at(g, Math.round((x - g.x0) / g.dx), Math.round((y - g.y0) / g.dy))];
  eq([val(-8, 0), val(0, 0), val(15, 0), val(7, 7)], [-6, 0, 0, -6], 'filled inside the outer ring, not in the hole, not outside');
  fillRings(g, [sq(-4, -4, 4, 4)], 30);
  eq(val(0, 0), -T, 'a fill deeper than the board stops at its bottom (through)');
  const big = createCarveGrid({ minX: 0, minY: 0, maxX: 1000, maxY: 300, thickness: 10, resolution: POINTS });
  eq([big.nx, big.ny], [CARVE_GRID.maxCellsLarge, Math.min(CARVE_GRID.maxCellsLarge, Math.floor(300 / CARVE_GRID.cellMm) + 1)], `a 1000 mm board: capped at ${CARVE_GRID.maxCellsLarge} points across (larger than ${CARVE_GRID.largeMm} mm)`);
  const small = createCarveGrid({ minX: 0, minY: 0, maxX: 30, maxY: 20, thickness: 10, resolution: POINTS });
  eq([small.nx, small.ny], [Math.floor(30 / CARVE_GRID.cellMm) + 1, Math.floor(20 / CARVE_GRID.cellMm) + 1], `a small board: the declared ${CARVE_GRID.cellMm} mm cell`);
  const mid = createCarveGrid({ minX: 0, minY: 0, maxX: 120, maxY: 80, thickness: 10, resolution: POINTS });
  eq(mid.nx, CARVE_GRID.maxCells, `a 120 mm board: capped at ${CARVE_GRID.maxCells} points`);
  const prof = createCarveGrid({ minX: 0, minY: 0, maxX: 20, maxY: 20, thickness: 10, inBoard: (x, y) => x + y <= 20, resolution: POINTS });
  eq([prof.hc[prof.idx(0, 0)], prof.hc[prof.idx(prof.nx - 1, prof.ny - 1)]], [0, -10], 'a board profile: a point off the board has no wood (its bottom)');
  // TASK 1146: CARVE_GRID's own form: CELLS tiling the rectangle, capped the same
  const cbig = createCarveGrid({ minX: 0, minY: 0, maxX: 1000, maxY: 300, thickness: 10 }), csmall = createCarveGrid({ minX: 0, minY: 0, maxX: 30, maxY: 20, thickness: 10 });
  eq([cbig.nx, cbig.ny, csmall.nx, csmall.ny], [CARVE_GRID.maxCellsLarge, CARVE_GRID.maxCellsLarge, 150, 100], `CARVE_GRID's cells: a 1000 x 300 mm board capped at ${CARVE_GRID.maxCellsLarge}; a 30 x 20 mm one in 0.2 mm cells`);
}
console.log(`heightmap-carve-1084-node.test.js: ok (${checks} checks)`);
