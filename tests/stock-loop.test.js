// tests/stock-loop.test.js — TASK 472: STOCK as a declared cut type. A closed loop marked Stock IS the board in the Review (any shape,
// holes from an explicit combined profile), extruded to the thickness set on it; the old rectangle is the fallback; the export writes
// it as a GUIDE; it persists and undoes with the cut plan.
// (EXPORT: the owner's final call is a GUIDE: Shaper's docs call a guide uncuttable; the thickness rides in cutDepth.)
import assert from 'node:assert';
import { buildRelief, DEFAULT_STOCK } from '#core/relief-model.js';
import { exportShaperSVG } from '#core/shaper-export.js';
import { findLoops } from '#core/loop-finder.js';
import { makeProfile } from '#core/profile-model.js';
import { CUT_TYPES, STOCK_TYPE_ID, exportEncoding, classify, extractCutRecord, effectiveCutRecord } from '../apps/shaper/src/shaper.js';
import { typeRefusal } from '../apps/shaper/src/cut-plan.js';
import { PARAM_HINTS } from '../apps/shaper/src/param-hints.js'; // TASK 770
import { planReliefItems, planStockProfile, stockKeyOf, keyOf } from '../apps/shaper/src/cut-plan.js';
import { resolveStock } from '../apps/shaper/src/stock.js';
import { captureShaperDoc, applyShaperDoc, capturePrepare, applyPrepare } from '../apps/shaper/src/shaper-doc.js';
import { V2_PLAN } from './helpers/plan-v2.js'; // TASK S1: the test's v2 document of the plan, loaded through applyShaperDoc

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const ptIn = (g, x, y) => { let c = false; for (let i = 0, j = g.length - 1; i < g.length; j = i++) { if ((g[i][1] > y) !== (g[j][1] > y) && x < (g[j][0] - g[i][0]) * (y - g[i][1]) / (g[j][1] - g[i][1]) + g[i][0]) c = !c; } return c; };
const rect = (x, y, w, h) => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];

// a sketch state from closed polygons: [{ id, pts:[[x,y],...] }]
function sketch(polys) {
  const st = { joints: new Map(), shapes: [], constraints: [], profiles: [] };
  for (const { id, pts } of polys) {
    pts.forEach(([x, y], i) => st.joints.set(`${id}${i}`, { x, y }));
    pts.forEach((_, i) => st.shapes.push({ id: `${id}s${i}`, type: 'line', joints: [`${id}${i}`, `${id}${(i + 1) % pts.length}`] }));
  }
  return st;
}
const loopAt = (st, x, y) => findLoops(st).find((l) => l.edges.some((e) => { const s = st.shapes.find((q) => q.id === e); return s && st.joints.get(s.joints[0]).x === x && st.joints.get(s.joints[0]).y === y; }));

// ── the declaration ──
{
  const t = CUT_TYPES.find((c) => c.id === STOCK_TYPE_ID);
  assert.ok(t, 'Stock is a declared cut type');
  assert.deepStrictEqual(t.params, ['cutDepth', 'sculptedOn'], 'its rows: the depth row (thickness) and TASK 898 where a sculpted part sits in it: no offset / bit rows');
  assert.strictEqual(t.depthParam, 'stockDepth'); assert.strictEqual(PARAM_HINTS.stockDepth.label, 'Thickness', 'TASK 770: its depth row is the Thickness (param-hints.js)'); assert.strictEqual(t.targetKind, 'region', 'closed loops only');
  assert.ok(typeRefusal('stock', ['loop:a']) === null && typeRefusal('stock', ['profile:p']) === null, 'a closed shape can be the stock'); // TASK S2: the one compatibility rule (cut-plan.js typeRefusal)
  assert.ok(typeRefusal('stock', ['chain:c']) !== null, 'an open chain cannot be the stock');
  assert.strictEqual(t.cutType, 'guide', 'its export encoding is the Guide'); assert.strictEqual(t.fill, '#0068FF');
  assert.ok(CUT_TYPES.findIndex((c) => c.id === 'stock') > CUT_TYPES.findIndex((c) => c.id === 'guide'), 'declared after the guide');
  assert.strictEqual(effectiveCutRecord({ cutType: 'stock', cutDepth: 19, cutOffset: 3, toolDia: 6 }).cutOffset, 0, 'the preview ignores an offset on a Stock');
}

// ── the relief from a Stock loop: an irregular L-shape with a hole ──
const L = [[0, 0], [60, 0], [60, 30], [30, 30], [30, 60], [0, 60], [0, 0]];                // the L (area 2700)
const HOLE = [[8, 8], [22, 8], [22, 22], [8, 22], [8, 8]];                                 // a 14x14 hole (area 196)
const T = 19.05;
const board = { thickness: T, profile: { outer: L, holes: [HOLE] } };
const areaL = 60 * 30 + 30 * 30, areaHole = 14 * 14;
{
  const r = buildRelief({ stock: board, items: [] });
  assert.strictEqual(r.stats.board, 'profile');
  near(r.stats.areas.top, areaL - areaHole, 1e-6, 'top = the L minus its hole'); near(r.stats.areas.bottom, areaL - areaHole, 1e-6, 'bottom the same');
  near(r.stats.areas.side, (240 + 56) * T, 1e-2, 'the board edge: outer perimeter 240 + hole 56, all x thickness');
  assert.deepStrictEqual([r.stockBox.minX, r.stockBox.maxX, r.stockBox.minY, r.stockBox.maxY], [0, 60, 0, 60]);
  // NO top / bottom triangle outside the board: every centroid is inside the L and outside the hole
  for (const name of ['top', 'bottom']) {
    const m = r.meshes[name];
    for (let t = 0; t < m.indices.length; t += 3) {
      let cx = 0, cz = 0; for (let v = 0; v < 3; v++) { cx += m.positions[m.indices[t + v] * 3] / 3; cz += m.positions[m.indices[t + v] * 3 + 2] / 3; }
      assert.ok(ptIn(L, cx, cz) && !ptIn(HOLE, cx, cz), `${name}: a triangle centroid (${cx.toFixed(2)}, ${cz.toFixed(2)}) lies off the board`);
    }
  }
  // the cut-out corner of the L is empty: a point in it is in no triangle's bbox... check via areas above and via the box corner
  assert.ok(!ptIn(L, 45, 45) && r.stats.areas.top < 60 * 60);
  // every wall faces away from the material: its normal points to the board OUTSIDE (a probe just past the wall is off the board)
  const sd = r.meshes.side;
  for (let t = 0; t < sd.indices.length; t += 3) {
    const a = sd.indices[t] * 3; let mx = 0, mz = 0; for (let v = 0; v < 3; v++) { mx += sd.positions[sd.indices[t + v] * 3] / 3; mz += sd.positions[sd.indices[t + v] * 3 + 2] / 3; } // the triangle centroid: off any corner
    const px = mx + sd.normals[a] * 0.05, pz = mz + sd.normals[a + 2] * 0.05;
    const onBoard = ptIn(L, px, pz) && !ptIn(HOLE, px, pz);
    assert.ok(!onBoard, `side wall at (${mx.toFixed(1)}, ${mz.toFixed(1)}) must face OUT of the material`);
  }
  // TASK 1084: the cuts are the REAL derivation (drawn loops + their plan), carved into the height-map grid: only what lies ON the board is cut; a point of the grid
  // off the board has no wood (its bottom), and no floor is drawn there (within the grid's resolution: one cell)
  const cutItems = (polys, recs) => { const st = sketch(polys); const plan = V2_PLAN.use(st); plan.clear(); plan.load(recs.map(([id, r]) => ['loop:' + loopAt(st, ...polys.find((q) => q.id === id).pts[0]).id, { cutOffset: 0, toolDia: 6.35, cutterShape: 'endmill', ...r }])); const items = planReliefItems(st); plan.clear(); return items; };
  const sq = (id, x, y, w, h) => ({ id, pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] });
  const [pk, off, hole] = cutItems([sq('P', 40, 10, 40, 10), sq('O', 40, 40, 10, 10), sq('H', 10, 10, 10, 10)], [['P', { cutType: 'pocket', cutDepth: 5 }], ['O', { cutType: 'pocket', cutDepth: 5 }], ['H', { cutType: 'pocket', cutDepth: 5 }]]);
  const r2 = buildRelief({ stock: board, items: [pk, off, hole] }), cell = Math.max(r2.grid.dx, r2.grid.dy);
  const floorUp = (r, y) => { let a = 0; const m = r.meshes.floor; for (let t = 0; t < m.indices.length; t += 3) { const P = [0, 1, 2].map((v) => m.indices[t + v] * 3); if (P.some((i) => Math.abs(m.positions[i + 1] - y) > 1e-5)) continue; a += Math.abs((m.positions[P[1]] - m.positions[P[0]]) * (m.positions[P[2] + 2] - m.positions[P[0] + 2]) - (m.positions[P[2]] - m.positions[P[0]]) * (m.positions[P[1] + 2] - m.positions[P[0] + 2])) / 2; } return a; };
  near(floorUp(r2, -5), 20 * 10 - 2 * (4 - Math.PI) * 3.175 ** 2 / 4, 60 * cell, 'only the on-board 20x10 of the pocket is cut (its two corners on the board round the bit)');
  assert.deepStrictEqual(r2.stats.partlyOutside, [pk.key]); assert.deepStrictEqual(r2.stats.outsideStock, [off.key, hole.key]);
  for (let t = 0; t < r2.meshes.floor.indices.length; t += 3) { let cx = 0, cz = 0, cy = 0; for (let v = 0; v < 3; v++) { const i = r2.meshes.floor.indices[t + v] * 3; cx += r2.meshes.floor.positions[i] / 3; cy += r2.meshes.floor.positions[i + 1] / 3; cz += r2.meshes.floor.positions[i + 2] / 3; } if (cy < -1e-6) assert.ok(cx <= 60 + cell && cz <= 30 + cell, `a cut floor triangle lies off the board (${cx.toFixed(2)}, ${cz.toFixed(2)})`); }
  // a through cut across the board's edge leaves the edge intact outside it
  const [tc] = cutItems([sq('T', 50, 5, 20, 10)], [['T', { cutType: 'interior', cutDepth: T }]]);
  const thr = buildRelief({ stock: board, items: [tc] });
  const bottomArea = (r) => { let a = 0; for (const m of [r.meshes.bottom]) for (let t = 0; t < m.indices.length; t += 3) { const P = [0, 1, 2].map((v) => m.indices[t + v] * 3); a += Math.abs((m.positions[P[1]] - m.positions[P[0]]) * (m.positions[P[2] + 2] - m.positions[P[0] + 2]) - (m.positions[P[2]] - m.positions[P[0]]) * (m.positions[P[1] + 2] - m.positions[P[0] + 2])) / 2; } return a; };
  near(bottomArea(thr), areaL - areaHole - 10 * 10, 40 * Math.max(thr.grid.dx, thr.grid.dy), 'a through cut on the board edge opens only the part on the board (within a cell along its edges)');
  // cached builds agree with cold builds for a profile board too
  const items = [pk];
  const { createReliefCache } = await import('#core/relief-model.js');
  const cache = createReliefCache();
  const cold = buildRelief({ stock: board, items }), c1 = buildRelief({ stock: board, items, cache }), c2 = buildRelief({ stock: board, items, cache });
  assert.deepStrictEqual(Array.from(c2.meshes.floor.positions), Array.from(cold.meshes.floor.positions)); assert.strictEqual(c2.stats.cache.misses, 0); assert.ok(c1.stats.cache.misses > 0);
  // another board shape must not reuse the cached clip of the first
  const board2 = { thickness: T, profile: { outer: [[0, 0], [60, 0], [60, 60], [0, 60], [0, 0]], holes: [] } };
  const other = buildRelief({ stock: board2, items, cache });
  near(floorUp(other, -5), 20 * 10 - 2 * (4 - Math.PI) * 3.175 ** 2 / 4, 60 * Math.max(other.grid.dx, other.grid.dy), 'on the full square board the pocket (x 40..80) shows its 20x10 on-board part (not the first board clip)');
}
// FALLBACK: with no Stock loop the board is the rectangle round the cuts (TASK 1084: carved on the grid; the same build twice is the same mesh)
{
  const sq = (id, x, y, w, h) => ({ id, pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] });
  const st = sketch([sq('A', 10, 10, 20, 20), sq('P', 50, 10, 30, 30), sq('Q', 55, 15, 8, 8), sq('U', 10, 60, 15, 15)]);
  const plan = V2_PLAN.use(st); plan.clear();
  const k = (id, x, y) => 'loop:' + loopAt(st, x, y).id;
  plan.load([[k('A', 10, 10), { cutType: 'interior', cutDepth: 19.05, cutOffset: 0, toolDia: 6.35 }], [k('P', 50, 10), { cutType: 'pocket', cutDepth: 5, cutOffset: 0, toolDia: 6.35 }], [k('U', 10, 60), { cutType: 'exterior', cutDepth: 'unset', cutOffset: 0, toolDia: 6.35 }]]);
  const items = planReliefItems(st); plan.clear();
  const r = buildRelief({ stock: { thickness: 19.05, margin: 12.7 }, items }), again = buildRelief({ stock: { thickness: 19.05, margin: 12.7 }, items });
  assert.strictEqual(r.stats.board, 'rectangle');
  for (const m of ['top', 'floor', 'wall', 'bottom', 'side']) assert.deepStrictEqual(Array.from(again.meshes[m].positions), Array.from(r.meshes[m].positions), `the same build twice: ${m}`);
  assert.deepStrictEqual(r.stats.outsideStock, []); assert.deepStrictEqual(r.stats.partlyOutside, []);
}

// ── from the real cut plan: a Stock loop -> profile + thickness; holes only from an explicit combined profile ──
{
  const st = sketch([{ id: 'A', pts: [[0, 0], [60, 0], [60, 30], [30, 30], [30, 60], [0, 60]] }, { id: 'B', pts: [[8, 8], [22, 8], [22, 22], [8, 22]] }, { id: 'C', pts: [[100, 0], [140, 0], [140, 40], [100, 40]] }]);
  const la = loopAt(st, 0, 0), lb = loopAt(st, 8, 8);
  const plan = V2_PLAN.use(st); plan.clear(); // TASK S1: the plan as a v2 document loaded through applyShaperDoc
  assert.strictEqual(stockKeyOf(plan), null); assert.strictEqual(planStockProfile(st, plan), null);
  // a PLAIN Stock loop with another loop merely drawn inside it: that inner loop is a part to cut, NOT a hole of the board
  plan.set(keyOf('loop', la.id), { cutType: 'stock', cutDepth: 15 });
  const sp = planStockProfile(st, plan);
  assert.strictEqual(sp.thickness, 15); assert.strictEqual(sp.holes.length, 0, 'loops drawn inside a plain Stock loop are not holes'); assert.strictEqual(sp.outer.length, 7);
  plan.set(keyOf('loop', la.id), { cutType: 'stock', cutDepth: 'unset' });
  assert.strictEqual(planStockProfile(st, plan).thickness, null, 'thickness unset -> null (the declared default applies)');
  // an explicit combined profile: the inner loop IS a hole
  const prof = makeProfile(st, la, [lb]);
  plan.clear(); plan.set(keyOf('profile', prof.id), { cutType: 'stock', cutDepth: 20 });
  const sp2 = planStockProfile(st, plan);
  assert.strictEqual(sp2.holes.length, 1); assert.strictEqual(sp2.thickness, 20);
  // the planned CUTS never include the Stock loop
  plan.set(keyOf('loop', loopAt(st, 100, 0).id), { cutType: 'pocket', cutDepth: 5, toolDia: 3.175, cutOffset: 0 });
  assert.ok(planReliefItems(st, plan).every((i) => i.key !== keyOf('profile', prof.id)), 'a Stock loop is not a cut item');
  // resolveStock: the loop form carries the profile + thickness; with no Stock loop it is the declared record
  const rs = resolveStock(st, plan);
  assert.strictEqual(rs.board.thickness, 20); assert.strictEqual(rs.board.kind, 'profile'); assert.ok(rs.stock.profile && rs.stock.profile.holes.length === 1); // TASK 894: `board` replaces `fromLoop`
  V2_PLAN.load([[keyOf('loop', la.id), { cutType: 'pocket', cutDepth: 5 }]]);
  const none = resolveStock(st);
  assert.strictEqual(none.board.kind, 'bounds'); assert.strictEqual(none.board.key, null); assert.strictEqual(none.stock.profile, undefined); assert.strictEqual(none.stock.thickness, DEFAULT_STOCK.thickness);
  // ONE stock: a second Stock record does not make two boards (the first in the plan wins)
  const two = new Map([[keyOf('loop', la.id), { cutType: 'stock', cutDepth: 10 }], [keyOf('loop', loopAt(st, 100, 0).id), { cutType: 'stock', cutDepth: 30 }]]);
  V2_PLAN.load([...two]);
  assert.strictEqual(stockKeyOf(), keyOf('loop', la.id));

  // ── the EXPORT: a GUIDE (Studio guide encoding #0068FF), thickness in cutDepth, same order / format as every other cut ──
  const entries = [{ target: { kind: 'loop', id: la.id }, rec: { cutType: 'stock', cutDepth: 15, cutOffset: 0, toolDia: 3.175 } },
    { target: { kind: 'loop', id: loopAt(st, 100, 0).id }, rec: { cutType: 'pocket', cutDepth: 5, cutOffset: 0, toolDia: 3.175 } }];
  const svg = exportShaperSVG({ state: st, entries, encoding: exportEncoding(), docUnit: 'mm' });
  const paths = svg.match(/<path[^>]*>/g) || [];
  const stockPath = paths.find((p) => /d="M\s*0[ ,]0/.test(p));
  assert.ok(stockPath, 'the stock loop is exported: ' + svg);
  assert.ok(/fill="#0068FF"/.test(stockPath) && /stroke="#0068FF"/.test(stockPath), 'the guide colour: ' + stockPath);
  assert.ok(/shaper:cutType="guide"/.test(stockPath), 'shaper:cutType guide: ' + stockPath);
  assert.ok(/shaper:cutDepth="15\.000 mm"/.test(stockPath), 'the thickness rides in cutDepth: ' + stockPath);
  assert.ok(/shaper:cutOffset=/.test(stockPath) && /shaper:toolDia=/.test(stockPath), 'a guide keeps its params');
  assert.ok(/shaper:cutType="guide"[^>]*shaper:cutDepth[^>]*shaper:cutOffset[^>]*shaper:toolDia/.test(stockPath), 'same attribute order as every other cut');
  assert.ok(!/shaper:cutType="stock"/.test(svg), 'no custom stock attribute is invented');
  assert.ok(paths.some((p) => /shaper:cutType="pocket"/.test(p)), 'the other cut keeps its attributes');
  // re-import: that SVG gives a GUIDE (never a Stock; the owner can re-mark it)
  const fake = (attrs) => ({ getAttribute: (n) => attrs[n] || null, attributes: Object.keys(attrs).map((name) => ({ name })) });
  assert.strictEqual(classify(fake({ fill: '#0068FF', stroke: '#0068FF' })), 'guide', 'the guide colour is read back as a Guide, not as Stock');
  const rec = extractCutRecord(fake({ fill: '#0068FF', stroke: '#0068FF', 'shaper:cutType': 'guide', 'shaper:cutDepth': '15.000 mm' }), 'mm');
  assert.strictEqual(rec.cutType, 'guide'); assert.strictEqual(rec.cutDepth, 15, 'the thickness is kept on the re-imported guide');
}

// ── persistence + undo ride the cut plan ──
{
  const saved = capturePrepare();
  try {
    V2_PLAN.clear();
    V2_PLAN.set('loop:loop_x', { cutType: 'stock', cutDepth: 18.5, cutOffset: 0, toolDia: 3.175 });
    V2_PLAN.set('loop:loop_y', { cutType: 'pocket', cutDepth: 5, cutOffset: 0, toolDia: 3.175 });
    const doc = JSON.parse(JSON.stringify(captureShaperDoc()));                 // through JSON, like the sidecar
    V2_PLAN.clear(); assert.strictEqual(stockKeyOf(), null);
    applyShaperDoc(doc);
    assert.strictEqual(stockKeyOf(), 'loop:loop_x'); assert.strictEqual(V2_PLAN.get('loop:loop_x').cutDepth, 18.5, 'the Stock loop and its thickness survive a reload');
    // UNDO: the shared snapshots capture / restore the cut plan (hostSnapshot): move the role, then restore
    const before = capturePrepare();
    V2_PLAN.get('loop:loop_x').cutType = null; V2_PLAN.get('loop:loop_y').cutType = 'stock';
    assert.strictEqual(stockKeyOf(), 'loop:loop_y');
    applyPrepare(before);
    assert.strictEqual(stockKeyOf(), 'loop:loop_x', 'undo restores the Stock role to the previous loop');
  } finally { applyPrepare(saved); }
}
console.log('stock-loop: ok');
