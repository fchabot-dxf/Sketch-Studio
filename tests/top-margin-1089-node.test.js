// tests/top-margin-1089-node.test.js — TASK 1089 (owner 2026-12-01: "Ok"; advisor rulings 1-4): THE BOARD'S TOP IS THE DEPTH ORIGIN. How far the part's top sits
// below the board's top is ONE function (cut-plan.js partTopDepth): a Fusion selection whose stock declares a top margin (the add-in's SA-42 Stock "Top margin":
// payload stock.topOffsetMm = m), else a board operation (a user Stock, the selection board) on Sculpted parts sit on: Floor (the board's thickness - the part's
// height). On the Shaper node page (tests/helpers/node-app.js), the add-in's own payloads (tests/fixtures) with that stock:
//  1. a 2.5D body (sa7-slope 02-drafted-pocket: an Outline outside 19 mm, through + a drafted Pocket 8 mm), m = 2: every Depth From model is the design's + 2 (the
//     Pocket 10), a THROUGH Outline the board's thickness whatever the board (21, 25 thicker: cut through, 20 thinner: not deeper than it); the 3D, the Shaper SVG,
//     the Fusion viewport (partTopOf = 2); a typed Depth written as typed.
//  2. a Fusion relief (fusion-body-relief-887: a 12 mm dome), m = 2 and m = 2.3 (not a multiple of the step): its Roughing's FIRST level is the facing at m over its
//     whole work area, then every level of the part's own grid + m, the same paths; its Contour from the part's top (+ m), never above it; the 3D's board top at 0.
//  3. m = 0 (the add-in's default) and no margin at all: the Shaper SVG, the depths, the levels byte for byte the ones of a payload without the SA-42 stock.
//  4. ONE rule: the same geometry on a user Stock set to Floor (typed 21 under the 19 mm body, 14 under the 12 mm dome) writes the SAME file as the declared margin;
//     the toolbar's Stock on an SA-42 design (From the parts) keeps it too.
//  5. BUG-841: a user Stock on Floor whose drop is not a step multiple (a 20 mm frustum in 30.5 mm, step 1): the facing at the part's top (10.5), then Top's levels
//     + 10.5: no skin over the part's top.
//  6. BUG-840: a typed Depth is the typed value (from the board's top), even when equal to the imported depth: typed 8 -> written 8; typed what From model reads
//     (10) -> From model.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import SettingsManager from '#core/settings-manager.js';
import { open } from './helpers/node-app.js';
import { storeOps } from '../apps/shaper/src/operations-store.js';
import { applyPrepare } from '../apps/shaper/src/shaper-doc.js';
import { planEntries, planReliefItems, partTopDepth, loopsWithPolygons, planOwnedLoops, setOpFields, newOperation, setStock as setStockOp } from '../apps/shaper/src/cut-plan.js';
import { regionKeys, regionOf } from '../apps/shaper/src/operations-store.js';
import { getStock, setStock } from '../apps/shaper/src/stock.js';
import { getSelections } from '../apps/shaper/src/selection-list.js';
import * as MESH from './helpers/stl-mesh.js';
import { shaperSvgOf } from '../apps/shaper/src/export-payload.js';
import { importFusionSelection } from '../apps/shaper/src/fusion-import.js';
import { forget as forgetPaths } from '../apps/shaper/src/op-paths.js';
import { resolveStock } from '../apps/shaper/src/stock.js';
import { effectiveCutRecord } from '../apps/shaper/src/shaper.js';
import { buildRelief } from '#core/relief-model.js';
import { drawingExtent } from '#core/geometry-bounds.js';
import { deriveCuts } from '#core/stepped-cut.js';
import { addOnRelief } from './relief-op-1078.js';
import { pickedFor } from './bits-1111.js'; // TASK 1111: a new operation picks a bit (the test's subject is not the bit)

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
const J = (v) => JSON.stringify(v);
const fixture = (f) => JSON.parse(fs.readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8'));
const r9 = (v) => Math.round(v * 1e9) / 1e9;
const line = (x1, y1, x2, y2) => ({ type: 'line', x1, y1, x2, y2 });
const rectSegs = (x, y, w, h) => [line(x, y, x + w, y), line(x + w, y, x + w, y + h), line(x + w, y + h, x, y + h), line(x, y + h, x, y)];
// the add-in's SA-42 stock (shaper-addin docs/SELECTION-BRIDGE.md 11.1): a picked sketch profile round the part, a Thickness, a Top margin
const sa42 = (thicknessMm, topOffsetMm, [x, y, w, h]) => ({ mode: 'sketch', thicknessMm, topOffsetMm, outline: [{ closed: true, segments: rectSegs(x, y, w, h) }], sourceName: 'Stock' });
const FLAT = { ...fixture('sa7-slope/02-drafted-pocket.json'), selectionId: 'sel-1089-flat' };
const RELIEF = fixture('fusion-body-relief-887.json').payload;
const withStock = (p, stock) => ({ ...JSON.parse(J(p)), stock });

const app = await open({ host: 'shaper' });
try {
  const st = app.state;
  const fresh = () => { app.modes.showMode('design'); app.prepare.ok(); st.clearDocument(); applyPrepare(null); app.modes.showMode('prepare'); };
  const svg = () => { forgetPaths(); return shaperSvgOf(st, planEntries()); };
  const importIt = (p) => { const r = importFusionSelection(JSON.parse(J(p)), { controller: app.controller, prepare: app.prepare }); ok(r.ok, `import: ${r.message}`); return r; };
  const depthsByType = () => Object.fromEntries(planEntries().map((e) => [e.rec.cutType, e.rec.cutDepth]));
  const svgDepths = (s) => [...s.matchAll(/shaper:cutType="([a-z]+)" shaper:cutDepth="([^"]+)"/g)].map((m) => `${m[1]} ${m[2]}`);
  const cutsOf = (type) => {
    const { loops, loopPolys } = loopsWithPolygons(st), owned = planOwnedLoops(st, loops, loopPolys);
    return planEntries().filter((e) => e.rec.cutType === type).flatMap((e) => deriveCuts(e.target, effectiveCutRecord(e.rec), st, loops, loopPolys, owned));
  };
  const levelDepths = (cuts) => [...new Set(cuts.map((c) => c.terrace.depth))].sort((a, b) => a - b);
  const area = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a.x * b.y - b.x * a.y; } return Math.abs(s) / 2; };
  const sigOf = (c) => J([c.isCompound ? c.outerPoly : c.polygon, c.holePolys || null]);
  const relief3d = () => buildRelief({ stock: resolveStock(st).stock, items: planReliefItems(st, { ticked: true }), bounds: drawingExtent(st) });
  // each imported region in its own operation of the payload's type, from the operations toolbar (newOperation: Depth From model)
  const addOps = () => { for (const k of regionKeys()) { const src = (regionOf(k) || {}).source; if (src && src.cutType && !Array.isArray(regionOf(k).levels)) setOpFields(newOperation(src.cutType, [k], st), { ...pickedFor(src.cutType) }, st); /* TASK 1111: its bit */ } };
  const userStock = (thickness) => { const { op } = setStockOp(null, st); if (thickness != null) setOpFields(op, { cutDepth: thickness }, st); return op; }; // the toolbar's Stock (EMPTY, Floor), typed

  // ── 1. a 2.5D body, m = 2 ──
  {
    fresh();
    importIt(FLAT);
    addOps(); // the Outline's Outside and the Pocket's Pocket, as the user adds them (both Depth From model)
    const flat0 = { depths: depthsByType(), svg: svg() };
    eq(flat0.depths, { exterior: 19, pocket: 8 }, '1: (no margin: the Outline 19 mm, the Pocket 8 mm)');

    fresh();
    importIt(withStock(FLAT, sa42(21, 2, [-20, -20, 160, 120])));
    addOps();
    eq(resolveStock(st).board.topOffsetMm, 2, '1: the board declares its top 2 mm above the part');
    eq(storeOps().map((o) => [o.type, o.settings.cutDepth]).sort(), [['exterior', 'model'], ['pocket', 'model']], '1: both Depths stored From model');
    eq(depthsByType(), { exterior: 21, pocket: 10 }, '1: every Depth From model = the design\'s + 2 (the Pocket 10 mm, the Outline 21 mm = the board\'s thickness)');
    const s2 = svg();
    eq(svgDepths(s2).sort(), svgDepths(flat0.svg).map((x) => x.replace('19.000 mm', '21.000 mm').replace('8.000 mm', '10.000 mm')).sort(), '1: the Shaper SVG writes the board-top depths');
    ok(/shaper:cutDepth="10.000 mm"/.test(s2) && /shaper:cutDepth="21.000 mm"/.test(s2), `1: (10 mm and 21 mm in the file: ${J(svgDepths(s2))})`);
    eq(s2.replace(/shaper:cutDepth="21.000 mm"/g, 'shaper:cutDepth="19.000 mm"').replace(/shaper:cutDepth="10.000 mm"/g, 'shaper:cutDepth="8.000 mm"'), flat0.svg, '1: and nothing else changes in the file (the same paths, page, order)');
    const rel = relief3d();
    eq(rel.stockBox.thickness, 21, '1: the 3D board is 21 mm');
    eq(rel.levels, [{ depth: 10, through: false }, { depth: 21, through: true }], '1: the 3D cuts the Pocket 10 mm deep, the Outline through the 21 mm board');
    eq(planEntries().map((e) => partTopDepth(e.key.slice(e.key.indexOf("|") + 1))), [2, 2], '1: the Fusion viewport draws every path from the part\'s top (partTopOf = partTopDepth = 2)');
    // ruling 1: a THROUGH Outline goes through the board whatever its thickness; the Pocket stays the design's + 2
    for (const T of [25, 20]) {
      fresh();
      importIt(withStock(FLAT, sa42(T, 2, [-20, -20, 160, 120])));
      addOps();
      eq(depthsByType(), { exterior: T, pocket: 10 }, `1: a ${T} mm board (${T > 21 ? 'thicker: cut through' : 'thinner: not written deeper than it'}): the through Outline ${T} mm, the Pocket 10 mm`);
      eq(relief3d().levels, [{ depth: 10, through: false }, { depth: T, through: true }], `1: the 3D of the ${T} mm board: the Outline through`);
    }
    fresh();
    importIt(withStock(FLAT, sa42(21, 2, [-20, -20, 160, 120])));
    addOps();
    // a typed Depth is measured from the board's top: written as typed
    setOpFields(storeOps().find((o) => o.type === 'pocket'), { cutDepth: 5 }, st);
    eq(depthsByType().pocket, 5, '1: a typed 5 mm Pocket is written 5 mm (from the board\'s top)');
  }

  // ── 2. a relief, m = 2 and m = 2.3 ──
  const reliefRun = (stock) => {
    fresh();
    importIt(stock ? withStock(RELIEF, stock) : RELIEF);
    const rough = addOnRelief(app, 'roughing');
    setOpFields(rough, { smoothing: 0 }, st);
    const contour = addOnRelief(app, 'contour');
    setOpFields(contour, { smoothing: 0 }, st);
    return { rough: cutsOf('roughing'), contour: cutsOf('contour'), depths: depthsByType(), svg: svg(), rel: relief3d() };
  };
  const today = reliefRun(null);
  const tR = levelDepths(today.rough), tC = levelDepths(today.contour);
  ok(tR.length > 3 && tR[0] > 0 && tR.at(-1) === 12, `2: (no margin: the Roughing ${tR[0]} .. ${tR.at(-1)} mm, ${tR.length} levels)`);
  ok(tC.length > 3 && tC[0] > 0 && tC.at(-1) === 12, `2: (no margin: the Contour ${tC[0]} .. ${tC.at(-1)} mm, ${tC.length} levels)`);
  const box = (r) => { const p = r.stockBox; return [p.minX, p.maxX, p.minY, p.maxY]; };
  for (const m of [2, 2.3]) {
    const T = 12 + m;
    const run = reliefRun(sa42(T, m, [-20, -20, 64, 64]));
    eq(resolveStock(st).board.topOffsetMm, m, `2 (m ${m}): the board declares its top ${m} mm above the part`);
    eq([run.depths.roughing, run.depths.contour], [T, T], `2 (m ${m}): the Roughing / Contour Depth From model = the dome's 12 mm + ${m}`);
    const R = levelDepths(run.rough), C = levelDepths(run.contour);
    eq(R[0], m, `2 (m ${m}): the Roughing's FIRST level is the facing at ${m} mm`);
    eq(R.slice(1), tR.map((d) => r9(d + m)), `2 (m ${m}): then every level of the part's own grid + ${m} (${R.slice(1, 4).join(', ')} ...)`);
    const facing = run.rough.filter((c) => c.terrace.depth === m), next = run.rough.filter((c) => c.terrace.depth === R[1]);
    // the facing reads NO material (the board above the part's top: no island in it), the level below it reads the dome (islands), as today's first level does
    ok(facing.length > 0 && facing.every((c) => c.terrace.islands === 0) && next.every((c) => c.terrace.islands >= 1), `2 (m ${m}): the facing clears the work area with no island (${J(facing.map((c) => c.terrace.islands))}), the next level goes round the dome (${J(next.map((c) => c.terrace.islands))})`);
    ok(today.rough.filter((c) => c.terrace.depth === tR[0]).every((c) => c.terrace.islands >= 1), '2: (without a margin the first level already goes round the dome)');
    eq(run.rough.filter((c) => c.terrace.depth > m).map((c) => [r9(c.terrace.depth), sigOf(c)]), today.rough.map((c) => [r9(c.terrace.depth + m), sigOf(c)]), `2 (m ${m}): below it the same paths as without a margin, ${m} mm deeper`);
    ok(C[0] > m, `2 (m ${m}): the Contour has no pass above the part's top (first ${C[0]} mm)`);
    eq(C, tC.map((d) => r9(d + m)), `2 (m ${m}): the Contour's levels = the part's own + ${m}`);
    eq(run.contour.map((c) => [r9(c.terrace.depth), sigOf(c)]), today.contour.map((c) => [r9(c.terrace.depth + m), sigOf(c)]), `2 (m ${m}): the same Contour paths, ${m} mm deeper`);
    eq(run.rel.stockBox.thickness, T, `2 (m ${m}): the 3D board ${T} mm`);
    eq(box(run.rel), [-20, 44, -44, 20], `2 (m ${m}): the 3D board is the stock sketch's outline`);
    ok(run.rel.levels.some((l) => Math.abs(l.depth - m) < 1e-9) && Math.min(...run.rel.levels.map((l) => l.depth)) === m, `2 (m ${m}): the 3D's shallowest cut is the facing at ${m} mm: the board's top at 0, the dome's top at -${m}`);
  }

  // ── 3. m = 0 / no margin: byte for byte ──
  {
    const flatNone = (() => { fresh(); importIt(FLAT); addOps(); return { depths: depthsByType(), svg: svg() }; })();
    fresh();
    importIt(withStock(FLAT, sa42(19, 0, [-20, -20, 160, 120])));
    addOps();
    eq(resolveStock(st).board.topOffsetMm, 0, '3: m = 0 declared');
    eq(depthsByType(), flatNone.depths, '3: m = 0: the 2.5D depths as without a margin');
    eq(svg(), flatNone.svg, '3: m = 0: the 2.5D Shaper SVG byte for byte');
    const zero = reliefRun(sa42(12, 0, [-20, -20, 64, 64]));
    eq(zero.svg, today.svg, '3: m = 0: the relief\'s Roughing + Contour Shaper SVG byte for byte');
    eq(zero.rough.map((c) => [c.terrace.depth, sigOf(c)]), today.rough.map((c) => [c.terrace.depth, sigOf(c)]), '3: m = 0: the Roughing levels byte for byte');
    eq(zero.contour.map((c) => [c.terrace.depth, sigOf(c)]), today.contour.map((c) => [c.terrace.depth, sigOf(c)]), '3: m = 0: the Contour levels byte for byte');
  }

  // ── 4. ONE rule: a user Stock on Floor and the declared margin write the same file ──
  {
    fresh();
    importIt(withStock(FLAT, sa42(21, 2, [-20, -20, 160, 120])));
    addOps();
    const margin = { depths: depthsByType(), svg: svg() };
    fresh();
    importIt(FLAT); // no SA-42 stock: the body's 19 mm
    addOps();
    const sop = userStock(21);
    eq([sop.settings.sculptedOn ?? 'floor', resolveStock(st).board.thickness], ['floor', 21], '4: a user Stock, typed 21 mm, Sculpted parts sit on Floor');
    eq(planEntries().map((e) => partTopDepth(e.key.slice(e.key.indexOf("|") + 1))), [2, 2], '4: the 19 mm body on its Floor: its top 2 mm below the board\'s top, for every cut');
    eq(depthsByType(), margin.depths, '4: the same depths as the declared 2 mm margin (the Pocket 10, the through Outline 21)');
    eq(svg(), margin.svg, '4: the SAME Shaper SVG as the declared margin, byte for byte (a flat cut is placed as a relief is)');
    const relM = reliefRun(sa42(14, 2, [-20, -20, 64, 64]));
    fresh();
    importIt(RELIEF);
    const rough = addOnRelief(app, 'roughing'); setOpFields(rough, { smoothing: 0 }, st);
    const contour = addOnRelief(app, 'contour'); setOpFields(contour, { smoothing: 0 }, st);
    userStock(14);
    eq(svg(), relM.svg, '4: the dome on the Floor of a user Stock typed 14 mm: the SAME Shaper SVG as the declared 2 mm margin');
    reliefRun(sa42(14, 2, [-20, -20, 64, 64]));
    const before = svg();
    userStock(null);
    eq(storeOps().filter((o) => o.type === 'stock').map((o) => o.settings.cutDepth), ['model'], '4: the toolbar\'s Stock on the SA-42 design (EMPTY, From the parts: 14 mm)');
    eq(planEntries().filter((e) => e.rec.levels).map((e) => partTopDepth(e.key.slice(e.key.indexOf("|") + 1))), [2, 2], '4: the dome (12 mm, its own height) on its Floor: 2 mm below the top');
    eq(svg(), before, '4: the same file as the selection board\'s declared margin');
  }

  // ── 5. BUG-841: a user Stock on Floor, a drop that is not a step multiple ──
  {
    const FRUSTUM = MESH.binaryStl(MESH.lofted({ outer: [{ z: 20, pts: MESH.rect(10, 10, 30, 30) }, { z: 0, pts: MESH.rect(0, 0, 40, 40) }] }));
    const frustumRun = (thickness, on) => {
      fresh();
      app.stl.openFile(FRUSTUM, 'frustum.stl');
      const rough = addOnRelief(app, 'roughing', getSelections()[0].cutKeys[0]);
      setOpFields(rough, { stepDepth: 1, smoothing: 0 }, st);
      setStock({ ...getStock(), thickness });
      const sop = userStock(null);
      setOpFields(sop, { sculptedOn: on }, st);
      return cutsOf('roughing');
    };
    const top = frustumRun(30.5, 'top'), floor = frustumRun(30.5, 'floor');
    const tD = levelDepths(top), fD = levelDepths(floor);
    eq(partTopDepth(getSelections()[0].cutKeys[0]), 10.5, '5: the 20 mm part on the Floor of 30.5 mm: its top 10.5 mm down');
    eq(fD[0], 10.5, `5: the facing at the part's top, 10.5 mm (was 10: a 0.5 mm skin left; levels ${J(fD.slice(0, 4))} ...)`);
    eq(fD.slice(1), tD.map((d) => r9(d + 10.5)), '5: then Top\'s levels, 10.5 mm deeper');
    eq(floor.filter((c) => c.terrace.depth > 10.5).map((c) => [r9(c.terrace.depth), sigOf(c)]), top.map((c) => [r9(c.terrace.depth + 10.5), sigOf(c)]), '5: the same paths');
  }

  // ── 6. BUG-840: a typed Depth is the typed value ──
  {
    fresh();
    importIt(withStock(FLAT, sa42(21, 2, [-20, -20, 160, 120])));
    addOps();
    const pk = storeOps().find((o) => o.type === 'pocket');
    for (const [typed, stored, written] of [[8, 8, 8], [5, 5, 5], [10, 'model', 10]]) {
      setOpFields(pk, { cutDepth: typed }, st);
      eq([pk.settings.cutDepth, depthsByType().pocket], [stored, written], `6: typed ${typed} mm (the imported depth 8, From model reads 10) -> stored ${J(stored)}, written ${written} mm`);
    }
    fresh();
    importIt(FLAT); addOps(); // no margin: as before 1089
    const pk0 = storeOps().find((o) => o.type === 'pocket');
    setOpFields(pk0, { cutDepth: 8 }, st);
    eq([pk0.settings.cutDepth, depthsByType().pocket], ['model', 8], '6: no margin: typed 8 = the model -> From model, as before');
  }
  console.log(`top-margin-1089-node: ${checks} checks OK`);
} finally {
  await app.close();
}
