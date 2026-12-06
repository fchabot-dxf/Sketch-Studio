// gate: exclusive
// tests/relief-model.test.js — TASK 459: the 3D Review's model of the finished workpiece (pure #core, no WebGL). TASK 1084: the wood is a HEIGHT-MAP GRID carved
// along each cut's travel by its bit's exact profile (#core/heightmap-carve.js; the terraces are gone): the cuts here come from the REAL derivation (a drawn
// design + its plan, cut-plan.js planReliefItems), as in the app. Read off the carved grid (each point's crisp floor) and the meshes (flat areas, walls, winding).
// TASK 1146: the grid's area is drawn as COLUMNS (apps/shaper/src/review-heightfield.js): the areas read here are the meshes' (the board beyond the grid) plus the
// columns' (tests/helpers/relief-columns.js: the drawing's own geometry, from the grid); each grid cell is the lowest a bit reaches over it.
import assert from 'node:assert';
import { buildRelief, reliefDepth, DEFAULT_STOCK, meshArea, createReliefCache } from '#core/relief-model.js';
import { regionsFromRings, unionRegions, diffRegions } from '#core/plot/clip.js';
import { cutterProfile } from '#core/cutter-profile.js';
import { withPlan } from './helpers/plan-v2.js'; // TASK S1: a plan loaded as a v2 document (applyShaperDoc)
import { planReliefItems } from '../apps/shaper/src/cut-plan.js';
import { findLoops } from '#core/loop-finder.js';
import { columns, columnsFlatAt } from './helpers/relief-columns.js'; // TASK 1146: the columns the 3D draws over the grid

const rect = (x, y, w, h) => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (tol ${tol})`);
const T = 19.05, D = 6.35, R = D / 2;
const stock = { thickness: T, width: 100, height: 100, margin: 0 };
const bounds = { minX: 0, maxX: 100, minY: 0, maxY: 100 };
const area = (x) => x.reduce((s, r) => s + Math.abs(ring2(r.outer)) - r.holes.reduce((q, h) => q + Math.abs(ring2(h)), 0), 0);
function ring2(g) { let s = 0; for (let i = 0; i < g.length - 1; i++) s += g[i][0] * g[i + 1][1] - g[i + 1][0] * g[i][1]; return s / 2; }
// a drawn design: polygons (each its own loop) and open lines; its plan: [[index | the line's shape id, record]] (the bit 1/4 in end mill unless the record says)
function design(polys, lines = []) {
  const st = { joints: new Map(), shapes: [], constraints: [], profiles: [], groups: [] };
  polys.forEach((pts, n) => { pts.forEach((p, i) => st.joints.set(`p${n}j${i}`, p)); pts.forEach((_, i) => st.shapes.push({ id: `p${n}s${i}`, type: 'line', joints: [`p${n}j${i}`, `p${n}j${(i + 1) % pts.length}`] })); });
  lines.forEach(([a, b], n) => { st.joints.set(`l${n}a`, a); st.joints.set(`l${n}b`, b); st.shapes.push({ id: `l${n}s`, type: 'line', joints: [`l${n}a`, `l${n}b`] }); });
  return st;
}
const keyOf = (st, n) => (typeof n === 'string' ? `chain:chain_${n}` : 'loop:' + findLoops(st).find((l) => l.edges.every((e) => e.startsWith(`p${n}s`))).id);
const itemsOf = (st, recs) => withPlan(st, new Map(recs.map(([n, r]) => [keyOf(st, n), { cutOffset: 0, toolDia: D, cutterShape: 'endmill', ...r }])), () => planReliefItems(st));
const relief = (polys, recs, opts = {}) => buildRelief({ stock, bounds, items: itemsOf(design(polys, opts.lines), recs) });
// the carved wood: the depth of the crisp floor at the grid point nearest (x, y) (0 = the top; T = through); beyond the grid (the cuts' reach) the board is uncut
const floorAt = (rel, x, y) => { const g = rel.grid, i = Math.round((x - g.x0) / g.dx), j = Math.round((y - g.y0) / g.dy); return i < 0 || j < 0 || i >= g.nx || j >= g.ny ? 0 : -g.hc[g.idx(i, j)]; };
const cellOf = (rel) => Math.max(rel.grid.dx, rel.grid.dy);
// the area of a mesh's flat faces at height y facing up (s = 1) or down (s = -1)
function flatArea(m, y, s) {
  let a = 0; const P = m.positions, I = m.indices, N = m.normals;
  for (let t = 0; t < I.length; t += 3) {
    const [i0, i1, i2] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3];
    if (i0 === i1 || Math.abs(P[i0 + 1] - y) > 1e-5 || Math.abs(P[i1 + 1] - y) > 1e-5 || Math.abs(P[i2 + 1] - y) > 1e-5 || Math.sign(N[i0 + 1]) !== s) continue;
    a += Math.abs((P[i1] - P[i0]) * (P[i2 + 2] - P[i0 + 2]) - (P[i2] - P[i0]) * (P[i1 + 2] - P[i0 + 2])) / 2;
  }
  return a;
}
const upAt = (rel, y) => Object.values(rel.meshes).reduce((s, m) => s + flatArea(m, y, 1), 0) + columnsFlatAt(rel, y, 1);
const downAt = (rel, y) => Object.values(rel.meshes).reduce((s, m) => s + flatArea(m, y, -1), 0) + columnsFlatAt(rel, y, -1);
const wallArea = (rel) => columns(rel).wall, sideArea = (rel) => rel.stats.areas.side + columns(rel).skirt;

// (0) depth rules, declared once
assert.deepStrictEqual(reliefDepth('inside', 'unset', T), { kind: 'cut', depth: T, through: true, depthUnset: true });
assert.strictEqual(reliefDepth('pocket', 'unset', T).kind, 'skip');
assert.strictEqual(reliefDepth('online', 5, T).kind, 'cut', 'On Line is a groove at its depth');
assert.strictEqual(reliefDepth('online', 'unset', T).reason, 'no-depth', 'On Line with no depth: not shown, never guessed');
assert.strictEqual(reliefDepth('guide', 5, T).reason, 'unsupported', 'a Guide is never cut');
assert.strictEqual(reliefDepth('pocket', 30, T).through, true, 'pocket deeper than the board = through');
assert.strictEqual(reliefDepth('interior', 'unset', T).through, true, 'CUT_TYPES id interior = inside');
assert.strictEqual(reliefDepth('exterior', 4, T).depth, 4);
assert.strictEqual(DEFAULT_STOCK.thickness, 19.05);

// (1) a THROUGH Inside cut (20 x 20): an OPEN hole (TASK 839: the piece it frees drops out): top and bottom both lose the hole, within the grid's resolution
{
  const r = relief([rect(40, 40, 20, 20)], [[0, { cutType: 'interior', cutDepth: T }]]), c = cellOf(r), perim = 80;
  for (const [x, y] of [[50, 50], [41, 41], [59, 50], [50, 40.5]]) near(floorAt(r, x, y), T, 1e-9, `through at (${x}, ${y})`);
  for (const [x, y] of [[38, 50], [50, 62], [30, 30]]) near(floorAt(r, x, y), 0, 1e-9, `untouched at (${x}, ${y})`);
  near(upAt(r, 0), 10000 - 400, perim * c, 'top = board - hole');
  near(downAt(r, -T), 10000 - 400, perim * c, 'bottom = board - hole (open)');
  assert.strictEqual(upAt(r, -T), 0, 'a through cut has NO floor');
  near(wallArea(r), perim * T, 0.1 * perim * T, 'its walls: the perimeter x the thickness');
  near(sideArea(r), 4 * 100 * T, 1e-3, 'four stock sides');
  assert.deepStrictEqual(r.levels, [{ depth: T, through: true }]);
}

// (2) a (freehand) POCKET 30 x 20 to depth 6: a floor at -6 (the Origin clears it all inside the bit-centre path), walls 6 deep, the bottom whole
{
  const r = relief([rect(10, 10, 30, 20)], [[0, { cutType: 'pocket', cutDepth: 6 }]]), c = cellOf(r);
  near(upAt(r, -6), 600 - (4 - Math.PI) * R * R, 100 * c, 'floor area (its corners round the bit\'s radius)');
  near(wallArea(r), 100 * 6, 100 * 6 * 0.05, 'wall = perimeter x depth (TASK 1146: the columns step round the corners: a round corner as long as the square one)');
  near(upAt(r, 0), 10000 - 600, 100 * c, 'top has the pocket cut out');
  near(downAt(r, -T), 10000, 1e-3, 'bottom is whole');
  for (const [x, y] of [[25, 20], [11, 20], [39, 29]]) near(floorAt(r, x, y), 6, 1e-9, `the floor at (${x}, ${y})`);
  const ny = (g) => new Set([...g.normals].filter((_, i) => i % 3 === 1));
  assert.deepStrictEqual([...ny(r.meshes.top)], [1]); assert.deepStrictEqual([...ny(r.meshes.bottom)], [-1]);
}

// (3) a pocket ISLAND stays at FULL HEIGHT (a loop inside the pocket's: the derivation's hole)
{
  const r = relief([rect(10, 10, 80, 60), rect(40, 30, 20, 20)], [[0, { cutType: 'pocket', cutDepth: 6 }]]);
  near(floorAt(r, 50, 40), 0, 1e-9, 'island centre is uncut');
  near(floorAt(r, 20, 20), 6, 1e-9, 'pocket body is cut');
  near(floorAt(r, 38, 40), 6, 1e-9, 'the floor reaches the island\'s wall');
}

// (4) nested depths: pocket 3 deep overlapping pocket 8 deep -> two levels, the deeper wins where they overlap
{
  const r = relief([rect(10, 10, 40, 40), rect(30, 30, 40, 40)], [[0, { cutType: 'pocket', cutDepth: 3 }], [1, { cutType: 'pocket', cutDepth: 8 }]]);
  assert.deepStrictEqual(r.levels.map((l) => l.depth), [3, 8]);
  near(floorAt(r, 20, 20), 3, 1e-9, '3-only'); near(floorAt(r, 40, 40), 8, 1e-9, 'overlap: the deeper'); near(floorAt(r, 60, 60), 8, 1e-9, '8-only');
  near(upAt(r, -3) + upAt(r, -8), 40 * 40 + 40 * 40 - 20 * 20, 240 * cellOf(r), 'floors partition the union');
}

// (5) skipped items are reported, never guessed; an unset Inside is THROUGH, listed and labelled ON the cut; one label per SPOT
{
  const st = design([rect(5, 5, 10, 10), rect(5, 25, 10, 10), rect(5, 45, 10, 10), rect(40, 40, 10, 10)]);
  const r = buildRelief({ stock, bounds, items: itemsOf(st, [[0, { cutType: 'pocket', cutDepth: 'unset' }], [1, { cutType: 'online', cutDepth: 'unset' }], [2, { cutType: 'guide', cutDepth: 3 }], [3, { cutType: 'interior', cutDepth: 'unset' }]]) });
  assert.deepStrictEqual(r.stats.skipped.map((s) => s.reason), ['no-depth', 'no-depth', 'unsupported']);
  assert.strictEqual(r.stats.unsetThrough.length, 1);
  assert.strictEqual(r.marks.length, 1); assert.strictEqual(r.marks[0].kind, 'depth-unset');
  assert.ok(r.marks[0].point[0] >= 39 && r.marks[0].point[0] <= 51 && r.marks[0].point[1] >= 39 && r.marks[0].point[1] <= 51, 'mark sits on the cut: ' + r.marks[0].point);
  near(floorAt(r, 45, 45), T, 1e-9, 'unset Inside is open');
  // two cuts whose labels would overprint (the same shape 3 mm apart: their label points 3 mm apart) share ONE label; a far cut has its own
  const two = relief([rect(40, 40, 20, 20), rect(43, 40, 20, 20), rect(5, 5, 10, 10)], [[0, { cutType: 'interior', cutDepth: 'unset', toolDia: 1 }], [1, { cutType: 'interior', cutDepth: 'unset', toolDia: 1 }], [2, { cutType: 'interior', cutDepth: 'unset' }]]);
  assert.strictEqual(two.marks.length, 2, 'cuts on one spot share ONE label; a far cut has its own: ' + JSON.stringify(two.marks));
  assert.strictEqual(two.marks[0].keys.length, 2); assert.strictEqual(two.stats.unsetThrough.length, 3);
  assert.strictEqual(relief([rect(10, 10, 10, 10)], [[0, { cutType: 'interior', cutDepth: 5 }]]).marks.length, 0, 'a depth that IS set draws no mark');
}

// (6) derived stock size = bounds + margin both sides; an explicit size is centred
{
  const r = buildRelief({ stock: { thickness: T, margin: 12.7 }, items: itemsOf(design([rect(0, 0, 50, 30)]), [[0, { cutType: 'interior', cutDepth: 'unset' }]]) });
  near(r.stockBox.maxX - r.stockBox.minX, 50 + 25.4, 1e-9, 'width'); near(r.stockBox.maxY - r.stockBox.minY, 30 + 25.4, 1e-9, 'height');
}

// (7) budget: a realistic 8 x 11 in sheet (203.2 x 279.4 mm): 40 holes cut Inside, 6 pockets at 6 depths (the grid's cap bounds the mesh)
{
  const polys = [], recs = [];
  for (let i = 0; i < 40; i++) { polys.push(rect(10 + (i % 5) * 36, 10 + Math.floor(i / 5) * 14, 30, 8)); recs.push([polys.length - 1, { cutType: 'interior', cutDepth: 'unset', toolDia: 3.175 }]); }
  for (let i = 0; i < 6; i++) { polys.push(rect(10 + i * 30, 150, 25, 40)); recs.push([polys.length - 1, { cutType: 'pocket', cutDepth: 3 + i }]); }
  const items = itemsOf(design(polys), recs);
  const t0 = performance.now();
  const r = buildRelief({ stock: { thickness: T, margin: 12.7 }, items });
  const ms = performance.now() - t0;
  console.log(`relief budget: ${r.stats.triangles} triangles, ${r.stats.cells} cells, ${r.stats.levels} levels, grid ${r.grid.nx} x ${r.grid.ny}, ${ms.toFixed(0)} ms`);
  assert.ok(r.stats.triangles <= 600000, `triangles ${r.stats.triangles}`);
  assert.ok(ms <= 1500, `build ${ms} ms (node, generous)`);
  assert.strictEqual(r.stats.levels, 7, 'seven depths (the holes through, six pockets)');
}

// (S2) ON LINE grooves: a closed square loop and an OPEN line, 6 mm bit, depth 4: the bit's width centred ON the line, round ends
{
  const r = relief([rect(20, 20, 40, 40)], [[0, { cutType: 'online', cutDepth: 4, toolDia: 6 }]]);
  near(floorAt(r, 40, 20), 4, 1e-9, 'on the line: the cut depth');
  near(floorAt(r, 40, 20 - 2.8), 4, 1e-9, 'the groove spans the bit width (below the line)'); near(floorAt(r, 40, 20 + 2.8), 4, 1e-9, '(above it)');
  near(floorAt(r, 40, 20 - 3.4), 0, 1e-9, 'and no wider'); near(floorAt(r, 40, 40), 0, 1e-9, 'the plug (loop interior) stays at full height');
  const band = 4 * 40 * 6 + Math.PI * 9 - 4 * 9;
  near(upAt(r, -4), band, 160 * 2 * cellOf(r), 'closed groove floor = the swept band');
  const o = relief([], [['l0s', { cutType: 'online', cutDepth: 4, toolDia: 6 }]], { lines: [[{ x: 30, y: 70 }, { x: 70, y: 70 }]] });
  near(floorAt(o, 30 - 2.8, 70), 4, 1e-9, 'the end cap reaches r past the end point');
  near(floorAt(o, 30 - 2.3, 70 + 2.3), 0, 1e-9, 'but the end is ROUND (a square end would cut this corner point)');
  near(floorAt(o, 30 - 3.4, 70), 0, 1e-9, 'and stops at r');
  const t = relief([], [['l0s', { cutType: 'online', cutDepth: T, toolDia: 6 }]], { lines: [[{ x: 30, y: 70 }, { x: 70, y: 70 }]] });
  near(floorAt(t, 50, 70), T, 1e-9, 'an On Line deeper than the board: a slot all the way through');
  assert.strictEqual(upAt(t, -T), 0, 'with no floor');
}

// (S4) CUTTER SHAPES (the bit's exact profile, #core cutterProfile): the cross-section across an On Line groove, point by point
{
  const groove = (shape, Dia, depth, angle) => relief([], [['l0s', { cutType: 'online', cutDepth: depth, toolDia: Dia, cutterShape: shape, cutterAngle: angle }]], { lines: [[{ x: 20, y: 50 }, { x: 80, y: 50 }]] });
  // the cells across the groove (TASK 1146: each the profile at the cell's NEAREST distance to the line: half a cell nearer than its centre)
  const section = (rel, half) => { const g = rel.grid, i = Math.round((50 - g.x0) / g.dx), out = []; for (let j = 0; j < g.ny; j++) { const y = g.y0 + j * g.dy - 50; if (Math.abs(y) <= half) out.push([Math.max(0, Math.abs(y) - g.dy / 2), -g.hc[g.idx(i, j)]]); } return out; };
  near(cutterProfile('ballnose', 6, 90, 1).xMax, Math.sqrt(9 - 4), 1e-9, 'a 1 mm deep cut of a 6 mm ball is only sqrt(r^2-(r-d)^2) wide at the surface');
  // BALL NOSE 6 mm, 4 deep: ROUND: every grid cell = (depth - r) + sqrt(r^2 - x^2) exactly at its nearest distance x (no terraces)
  const ball = groove('ballnose', 6, 4);
  for (const [x, d] of section(ball, 4)) near(d, x < 3 ? 1 + Math.sqrt(9 - x * x) : 0, 1e-9, `ball at ${x.toFixed(3)} mm`);
  assert.deepStrictEqual(ball.levels, [{ depth: 4, through: false }], 'one depth (the profile is the grid\'s, not stacked levels)');
  // V-BIT: the depth falls with distance from the line as cutterProfile says (the cone; its flat tip as the profile reads the bit)
  for (const angle of [90, 60]) {
    const v = groove('vbit', 10, 4, angle), p = cutterProfile('vbit', 10, angle, 4, { tipWidth: 0.508 });
    for (const [x, d] of section(v, 6)) near(d, x <= p.xMax ? p.depthAt(x) : 0, 1e-9, `vbit ${angle} at ${x.toFixed(3)} mm`);
  }
  // an END MILL stays flat across its radius
  for (const [x, d] of section(groove('endmill', 6, 4), 4)) near(d, x <= 3 ? 4 : 0, 1e-9, `end mill at ${x.toFixed(3)}`);
  // TASK 1084 (BUG-735, advisor ruling): a shaped bit cut THROUGH keeps its profile: only the tip reaches the bottom
  const thru = relief([rect(40, 40, 20, 20)], [[0, { cutType: 'interior', cutDepth: T, toolDia: 6, cutterShape: 'ballnose' }]]);
  near(floorAt(thru, 50, 40 + 3), T, 0.01, 'through, on the bit-centre path: at the bottom (the nearest point: within the ball rise over half a cell)'); near(floorAt(thru, 50, 50), T, 1e-9, 'and the freed piece drops');
  assert.ok(floorAt(thru, 50, 40 + 0.5) < T - 1 && floorAt(thru, 50, 40 + 0.5) > 0, 'its outer edge: the ball\'s round side, not a vertical slot');
}

// TASK 741: a V-GROOVE is an On Line cut with the V-bit cutter shape (V-carve was removed): ONE plan item carrying the bit, its V from the profile
{
  const items = itemsOf(design([rect(20, 40, 40, 20)]), [[0, { cutType: 'online', cutDepth: 3, toolDia: 6, cutterShape: 'vbit', cutterAngle: 90 }]]);
  assert.strictEqual(items.length, 1, 'one V-bit On Line cut = one item');
  assert.deepStrictEqual(items[0].shape, { cutterShape: 'vbit', cutterAngle: 90, toolDia: 6, tipWidth: 0.508 }, 'the item carries the V-bit (TASK 852d: its tip width)');
  const rel = buildRelief({ stock, bounds, items });
  near(floorAt(rel, 20, 50), 3, cellOf(rel), 'the tip of the V is on the line, at the cut depth (the nearest point: within the slope over a cell)');
  assert.ok(floorAt(rel, 21.5, 50) < 3 && floorAt(rel, 21.5, 50) > 0, 'the depth falls away from the line (a V wall)');
  near(floorAt(rel, 40, 50), 0, 1e-9, 'the middle of the loop is uncut');
}

// far-apart cuts at different depths: each at its own depth, the top loses both
{
  const r = relief([rect(5, 5, 20, 20), rect(70, 70, 20, 20)], [[0, { cutType: 'pocket', cutDepth: 3 }], [1, { cutType: 'pocket', cutDepth: 8 }]]);
  near(floorAt(r, 15, 15), 3, 1e-9, 'the shallow one'); near(floorAt(r, 80, 80), 8, 1e-9, 'the deep one');
  near(upAt(r, 0), 10000 - 800, 160 * cellOf(r), 'top loses BOTH pockets');
}

// WINDING: every triangle's geometric normal (from its index order, counter-clockwise = front face) agrees with the stored normal, for every mesh
{
  const r = relief([rect(10, 10, 20, 20), rect(50, 10, 30, 30), rect(60, 20, 10, 10), rect(20, 60, 30, 20)], [[0, { cutType: 'interior', cutDepth: T }], [1, { cutType: 'pocket', cutDepth: 5 }], [3, { cutType: 'online', cutDepth: 4, cutterShape: 'ballnose' }]]);
  let checked = 0;
  for (const [name, g] of Object.entries(r.meshes)) {
    for (let t = 0; t < g.indices.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((v) => g.indices[t + v] * 3);
      const P = g.positions, N = g.normals;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx, L = Math.hypot(cx, cy, cz);
      if (L < 1e-9) continue; // a sliver
      const dot = (cx * N[a] + cy * N[a + 1] + cz * N[a + 2]) / L;
      assert.ok(dot > -1e-6, `${name}: triangle ${t / 3} is wound against its normal (${dot})`); checked++;
    }
  }
  assert.ok(checked > 10, `${checked} triangles checked (TASK 1146: the meshes are the board beyond the grid)`);
}

// BUILD CACHE (TASK 471): a cached rebuild is the SAME mesh, byte for byte, as a cold build; an unchanged rebuild redoes no item
{
  const st = design([rect(10, 10, 60, 40), rect(75, 5, 20, 20), rect(75, 35, 10, 10)]);
  const recs = [[0, { cutType: 'online', cutDepth: 4, toolDia: 6, cutterShape: 'vbit', cutterAngle: 90 }], [1, { cutType: 'pocket', cutDepth: 5 }], [2, { cutType: 'interior', cutDepth: 'unset' }]];
  const mk = () => itemsOf(st, recs);
  const same = (a, b, msg) => { for (const k of ['top', 'bottom', 'side']) for (const f of ['positions', 'normals', 'indices']) assert.deepStrictEqual(Array.from(a.meshes[k][f]), Array.from(b.meshes[k][f]), `${msg}: ${k}.${f}`); assert.deepStrictEqual(Array.from(a.grid.hc), Array.from(b.grid.hc), `${msg}: the grid`); };
  const items0 = mk();
  assert.ok(items0.every((i) => typeof i.sig === 'string' && i.sig.length > 3), 'every planned item carries a content signature');
  assert.deepStrictEqual(mk().map((i) => i.sig), items0.map((i) => i.sig), 'signatures are stable across calls');
  const cache = createReliefCache();
  const cold = buildRelief({ stock, bounds, items: mk() });
  const fill = buildRelief({ stock, bounds, items: mk(), cache });
  same(cold, fill, 'cache fill = cold');
  const warm = buildRelief({ stock, bounds, items: mk(), cache });
  same(cold, warm, 'warm = cold');
  assert.strictEqual(warm.stats.cache.misses, 0, 'an unchanged rebuild redoes no item');
  const thick = { ...stock, thickness: 25 };
  same(buildRelief({ stock: thick, bounds, items: mk() }), buildRelief({ stock: thick, bounds, items: mk(), cache }), 'thickness change');
  const narrow = { ...stock, width: 60, height: 60 };
  same(buildRelief({ stock: narrow, bounds, items: mk() }), buildRelief({ stock: narrow, bounds, items: mk(), cache }), 'smaller board');
  buildRelief({ stock, bounds, items: [items0[2]], cache });
  assert.ok(cache.item.size <= 1, 'unused entries are dropped');
  const c2 = createReliefCache();
  const r2 = buildRelief({ stock, bounds, items: mk().map((i) => ({ ...i, sig: undefined })), cache: c2 });
  assert.strictEqual(r2.stats.cache, null); assert.strictEqual(c2.item.size, 0);
  st.joints.get('p0j2').x = 71;
  assert.notStrictEqual(mk()[0].sig, items0[0].sig, 'moving a joint changes the V-groove signature');
}

// (8) determinism
{
  const a = relief([rect(10, 10, 30, 30)], [[0, { cutType: 'pocket', cutDepth: 5 }]]), b = relief([rect(10, 10, 30, 30)], [[0, { cutType: 'pocket', cutDepth: 5 }]]);
  assert.deepStrictEqual(Array.from(a.grid.hc), Array.from(b.grid.hc));
  assert.ok(meshArea(a.meshes.top) > 0);
}

// region helpers: difference of a donut from a square keeps the hole nesting
{
  const donut = regionsFromRings([[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], [[3, 3], [7, 3], [7, 7], [3, 7], [3, 3]]], 'evenodd');
  assert.strictEqual(donut.length, 1); assert.strictEqual(donut[0].holes.length, 1);
  near(area(donut), 100 - 16, 1e-9, 'donut area');
  near(area(diffRegions(donut, regionsFromRings([[[0, 0], [5, 0], [5, 10], [0, 10], [0, 0]]], 'nonzero'))), 42 - 0, 1e-6, 'half the donut');
  near(area(unionRegions(donut, regionsFromRings([[[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]], 'nonzero'))), 84 + 4, 1e-6, 'island filled back');
}
console.log('relief-model OK');
