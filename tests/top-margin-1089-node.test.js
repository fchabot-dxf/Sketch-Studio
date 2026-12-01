// tests/top-margin-1089-node.test.js — TASK 1089 (owner 2026-12-01: "Ok"): THE STOCK TOP MARGIN APPLIES. A Fusion selection whose stock declares a top margin (the
// add-in's SA-42 Stock "Top margin": payload stock.topOffsetMm = m, the board's top m above the part's top; tests/fixtures payloads, the add-in's own, with that stock)
// is cut from the BOARD'S top (cut-plan.js boardTopMargin / reliefDrop, the one place), on the Shaper node page (tests/helpers/node-app.js):
//  1. a 2.5D body (sa7-slope 02-drafted-pocket: an Outline outside 19 mm + a drafted Pocket 8 mm) on a 21 mm board, m = 2: every Depth From model is the design's + 2
//     (the Pocket 10, the Outline 21 = through the board), the 3D cuts those depths in the 21 mm board, the Shaper SVG writes them, the Fusion viewport draws each
//     path from the part's top (fusion-toolpaths.js partTopOf = 2); a typed Depth is written as typed (measured from the board's top).
//  2. a Fusion relief (fusion-body-relief-887: a 12 mm dome) on a 14 mm board, m = 2, and m = 2.3 (not a multiple of the step): its Roughing's FIRST level is the
//     facing at m over its whole work area, then every level of the part's own grid + m, the same paths; its Contour from the part's top (+ m), never above it,
//     its levels the part's own + m; the 3D board's top at 0, the dome's top at -m.
//  3. m = 0 (the add-in's default) and no margin at all (an older payload): the Shaper SVG, the depths, the levels byte for byte the ones of a payload without the
//     SA-42 stock.
//  4. a Stock the user adds (the toolbar) replaces the selection board: its own rule (898's Sculpted parts sit on), the declared margin no longer applies.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import SettingsManager from '#core/settings-manager.js';
import { open } from './helpers/node-app.js';
import { storeOps } from '../apps/shaper/src/operations-store.js';
import { applyPrepare } from '../apps/shaper/src/shaper-doc.js';
import { planEntries, planReliefItems, reliefDrop, loopsWithPolygons, planOwnedLoops, setOpFields } from '../apps/shaper/src/cut-plan.js';
import { fileImportedOps } from './fusion-op-1086.js';
import { shaperSvgOf } from '../apps/shaper/src/export-payload.js';
import { importFusionSelection } from '../apps/shaper/src/fusion-import.js';
import { forget as forgetPaths } from '../apps/shaper/src/op-paths.js';
import { resolveStock } from '../apps/shaper/src/stock.js';
import { effectiveCutRecord } from '../apps/shaper/src/shaper.js';
import { buildRelief } from '#core/relief-model.js';
import { drawingExtent } from '#core/geometry-bounds.js';
import { deriveCuts } from '#core/stepped-cut.js';
import { addOnRelief } from './relief-op-1078.js';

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

  // ── 1. a 2.5D body, m = 2 ──
  {
    fresh();
    importIt(FLAT);
    fileImportedOps(st); // the Outline's Outside and the Pocket's Pocket, as the user adds them (both Depth From model)
    const flat0 = { depths: depthsByType(), svg: svg() };
    eq(flat0.depths, { exterior: 19, pocket: 8 }, '1: (no margin: the Outline 19 mm, the Pocket 8 mm)');

    fresh();
    importIt(withStock(FLAT, sa42(21, 2, [-20, -20, 160, 120])));
    fileImportedOps(st);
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
    eq(planEntries().map((e) => reliefDrop(e.rec.cutType, e.planKey)), [2, 2], '1: the Fusion viewport draws every path from the part\'s top (partTopOf = reliefDrop = 2)');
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
    const flatNone = (() => { fresh(); importIt(FLAT); fileImportedOps(st); return { depths: depthsByType(), svg: svg() }; })();
    fresh();
    importIt(withStock(FLAT, sa42(19, 0, [-20, -20, 160, 120])));
    fileImportedOps(st);
    eq(resolveStock(st).board.topOffsetMm, 0, '3: m = 0 declared');
    eq(depthsByType(), flatNone.depths, '3: m = 0: the 2.5D depths as without a margin');
    eq(svg(), flatNone.svg, '3: m = 0: the 2.5D Shaper SVG byte for byte');
    const zero = reliefRun(sa42(12, 0, [-20, -20, 64, 64]));
    eq(zero.svg, today.svg, '3: m = 0: the relief\'s Roughing + Contour Shaper SVG byte for byte');
    eq(zero.rough.map((c) => [c.terrace.depth, sigOf(c)]), today.rough.map((c) => [c.terrace.depth, sigOf(c)]), '3: m = 0: the Roughing levels byte for byte');
    eq(zero.contour.map((c) => [c.terrace.depth, sigOf(c)]), today.contour.map((c) => [c.terrace.depth, sigOf(c)]), '3: m = 0: the Contour levels byte for byte');
  }

  // ── 4. a Stock the user adds: its own rule (898) ──
  {
    reliefRun(sa42(14, 2, [-20, -20, 64, 64]));
    app.prepare.ok(); app.prepare.view().setSelection([]); app.prepare.addOperation('stock'); app.prepare.ok();
    eq(storeOps().filter((o) => o.type === 'stock').map((o) => o.settings.cutDepth), ['model'], '4: the toolbar\'s Stock (EMPTY, From the parts)');
    eq(resolveStock(st).board.topOffsetMm, undefined, '4: the board is the user Stock\'s: it declares no top margin');
    eq(planEntries().filter((e) => e.rec.levels).map((e) => reliefDrop(e.rec.cutType, e.planKey)), [0, 0], '4: the part on the Floor of a board as thick as the parts (14 mm, the payload\'s thickness): no drop (898\'s rule, unchanged)');
  }
  console.log(`top-margin-1089-node: ${checks} checks OK`);
} finally {
  await app.close();
}
