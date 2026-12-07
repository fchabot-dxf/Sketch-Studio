// tests/rough-order-1077-node.test.js — TASK 1077 (owner, 2026-11-30): Roughing's ORDER (#core/stepped-cut.js ROUGH_ORDER, record field `roughOrder`):
// Shallow first (today's order, the default) | Deepest first (within each AREA the deepest level first, then up to the shallowest; the areas keep their order).
//  1. THE DECLARATION: ROUGH_ORDER's choices and default; the reader roughOrder(rec): none / anything else = Shallow first.
//  2. THE ORDER (#core levelsRoughing, both layouts) on a block with two stepped pockets (three areas: the two pockets and the ring round the outline):
//     Shallow first = today's paths in today's order (none given = 'shallow'); Deepest first = THE SAME paths (the same regions, depths, levels: the set is
//     identical), only the order differs: the areas in the same order, each finished before the next, inside an area the levels deepest first.
//  3. THE APP (Shaper in Node, tests/helpers/node-app.js): an STL dome opened (one Roughing, Terraces): its file with no order stored is TODAY'S BYTES (the md5
//     taken from the code before 1077) and the same with 'shallow' stored; 'deepest': the same elements, the deepest written first; the operation key: Shallow
//     adds nothing, Deepest first is in it; the card's Order row (Passes tab, beside Layout; a part with levels only): its two presets, Deepest first pressed =
//     stored, one undo step; Nested too; Split into files (By levels / By depth) with Deepest first: every element in exactly one file.
import assert from 'node:assert';
import crypto from 'node:crypto';
import { open } from './helpers/node-app.js';
import * as M from './helpers/stl-mesh.js';
import SettingsManager from '#core/settings-manager.js';
import { levelsRoughing, ROUGH_ORDER, roughOrder } from '#core/stepped-cut.js';
import { planEntries } from '../apps/shaper/src/cut-plan.js';
import { shaperSvgOf, exportFileOf } from '../apps/shaper/src/export-payload.js';
import { opKeyOf } from '../apps/shaper/src/operations.js';
import { storeOps } from '../apps/shaper/src/operations-store.js';
import { V2_PLAN } from './helpers/plan-v2.js';
import { addOnRelief } from './relief-op-1078.js'; // TASK 1078: a relief part's Roughing added as the user does
import { editStep } from './helpers/prepare-open.js';
import { PARAM_HINTS, hintText } from '../apps/shaper/src/param-hints.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
SettingsManager.set('DOC_UNIT', 'mm');

// ── 1. the declaration ──
eq(ROUGH_ORDER.choices.map((c) => [c.id, c.label]), [['shallow', 'Shallow first'], ['deepest', 'Deepest first']], '1: the two orders, declared once');
eq(ROUGH_ORDER.defaultId, 'shallow', '1: the default: Shallow first (today\'s order)');
ok(Object.isFrozen(ROUGH_ORDER) && Object.isFrozen(ROUGH_ORDER.choices) && ROUGH_ORDER.choices.every(Object.isFrozen), '1: frozen data');
eq([roughOrder(null), roughOrder({}), roughOrder({ roughOrder: 'shallow' }), roughOrder({ roughOrder: 'deepest' }), roughOrder({ roughOrder: 'nonsense' })], ['shallow', 'shallow', 'shallow', 'deepest', 'shallow'], '1: the reader: none / unknown = Shallow first');

// ── 2. the order, both layouts ──
// a 100 x 50 block (world mm, y down) with two stepped pockets: A (30 x 30 at the top, 20 x 20 from 1 mm, 10 x 10 from 3 mm, its floor at 5) and B (30 x 30 down to 3 mm, 20 x 20
// from 3 mm, its floor at 5); the block's outline cut 6 deep (the ring round it: the third area)
const rect = (x0, y0, x1, y1) => [x0, y0, x1, y0, x1, y1, x0, y1];
const OUT = rect(0, 0, 100, 50);
const LEVELS = [
  { z: 1, loops: [OUT, rect(10, 10, 40, 40), rect(60, 10, 90, 40)] },
  { z: 3, loops: [OUT, rect(15, 15, 35, 35), rect(60, 10, 90, 40)] },
  { z: 5, loops: [OUT, rect(20, 20, 30, 30), rect(65, 15, 85, 35)] },
  { z: 6, loops: [OUT] },
];
const outer = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }, { x: 0, y: 50 }];
const inBox = (b, [x0, y0, x1, y1]) => b[0] >= x0 - 1e-6 && b[1] >= y0 - 1e-6 && b[2] <= x1 + 1e-6 && b[3] <= y1 + 1e-6;
const areaOf = (p) => (inBox(p.box, [10, 10, 40, 40]) ? 'A' : inBox(p.box, [60, 10, 90, 40]) ? 'B' : 'ring');
const canon = (p) => JSON.stringify([p.depth, p.level, p.region, p.regions, p.box]);
const runs = (list) => list.filter((a, i) => i === 0 || a !== list[i - 1]);
for (const layout of ['terraces', 'nested']) {
  const opts = { outer, step: 1, depth: 6, toolDia: 3, allowance: 0, layout };
  const today = levelsRoughing(LEVELS, opts), shallow = levelsRoughing(LEVELS, { ...opts, order: 'shallow' }), deepest = levelsRoughing(LEVELS, { ...opts, order: 'deepest' });
  eq(today.steps.map((s) => s.depth), [1, 3, 5, 6], `2 ${layout}: the levels 1, 3, 5, 6`);
  eq(shallow.paths.map(canon), today.paths.map(canon), `2 ${layout}: Shallow first = today's paths in today's order`);
  eq(shallow.steps, today.steps, `2 ${layout}: Shallow first: today's steps`);
  eq([...deepest.paths.map(canon)].sort(), [...today.paths.map(canon)].sort(), `2 ${layout}: Deepest first: the SAME paths (regions, depths, levels): only the order differs`);
  eq(deepest.steps, today.steps, `2 ${layout}: Deepest first: the same steps`);
  const areasT = today.paths.map(areaOf), areasD = deepest.paths.map(areaOf);
  eq(new Set(areasT).size, 3, `2 ${layout}: three areas (the two pockets, the ring)`);
  eq(runs(areasT).length, 3, `2 ${layout}: today each area is finished before the next`);
  eq(runs(areasD), runs(areasT), `2 ${layout}: Deepest first: the areas in today's order, each finished before the next`);
  for (const a of ['A', 'B', 'ring']) {
    const lt = today.paths.filter((p) => areaOf(p) === a).map((p) => p.depth), ld = deepest.paths.filter((p) => areaOf(p) === a).map((p) => p.depth);
    ok(lt.every((d, i) => i === 0 || d >= lt[i - 1]), `2 ${layout} ${a}: Shallow first: shallow to deep ${lt}`);
    ok(ld.every((d, i) => i === 0 || d <= ld[i - 1]), `2 ${layout} ${a}: Deepest first: deep to shallow ${ld}`);
    eq([...ld].sort((p, q) => p - q), [...lt].sort((p, q) => p - q), `2 ${layout} ${a}: the same depths`);
    console.log(`${layout} area ${a}: shallow first ${lt.join(' ')} | deepest first ${ld.join(' ')}`);
  }
  const A = deepest.paths.filter((p) => areaOf(p) === 'A').map((p) => p.depth);
  eq([A[0], A[A.length - 1]], [5, 1], `2 ${layout}: pocket A, Deepest first: its 5 mm level first, its 1 mm level last`);
  ok(deepest.paths.map(canon).join() !== today.paths.map(canon).join(), `2 ${layout}: Deepest first changes the order`);
}

// ── 3. the app ──
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
// TASK 1138 (advisor's ruling): re-pinned: an STL is sliced every 0.25 mm again (#core/stl-slice.js STL_SLICE.stepMm; its Contour reads its height map): the file before 1124 again (was, 1124: a8bd37fbe3d10cc2082ace5a519923fd)
// TASK 1143: re-pinned (was f776f37f97fbe9ea1b33764bafac2dcb): the dome is an STL, its Roughing is cut on its height grid now (#core/relief-rough.js: pockets and loops, no
// spot dropped); its ORDER (this file's subject) is the same rule (depthFirstPerArea, Shallow / Deepest first), checked below on its pockets and loops alike
const TODAY_MD5 = 'd287b36f75218aae72ac1114cdc5a039'; // the dome's file (Terraces, Step 2, 1/4 in) with no order stored
// TASK 1124: re-pinned (was f776f37f97fbe9ea1b33764bafac2dcb): the STL is now sliced every 0.05 mm (#core/stl-slice.js STL_SLICE.stepMm): the sections at the Roughing's
// depths are the same, byte for byte, but the material at a depth is the union of every section above it (stepped-cut.js levelStack), so the pockets moved by at most
// the slicer's simplifyMm (0.05 mm, measured .evidence/1124 t-dome.mjs), always to the side that keeps more wood
const elems = (svg) => [...svg.matchAll(/<(?:path|circle) [^>]*?\/>/g)].map((m) => m[0]);
// TASK 1143: the dome is an STL: its Roughing is cut on its height grid (#core/relief-rough.js): its paths are POCKETS and LOOPS (On line passes along its thin terraces);
// the file here holds the Roughing alone, so every pocket and On line element is one of its paths
const ROUGH = /cutType="(?:pocket|online)"/;
// (a file's levels in its order: `runs` above, each run of one depth once: a level's several paths)
const depthOf = (e) => Number((/shaper:cutDepth="([\d.]+)/.exec(e) || [])[1]);
V2_PLAN.clear();
const app = await open({ host: 'shaper' });
try {
  app.modes.showMode('prepare');
  const st = app.state, doc = app.document, q = (s) => doc.querySelector(s);
  app.stl.openFile(M.binaryStl(M.dome(20, 16, 48)), 'dome.stl');
  addOnRelief(app); // TASK 1078: the part comes in in no operation: its Roughing added as the user does
  const [key, rec] = [...V2_PLAN.entries()].find(([, r]) => r.levels);
  ok(rec.cutType === 'roughing' && rec.levels.length > 5, '3: the dome in ONE Roughing with its levels (TASK 1078: the user’s)');
  rec.stepDepth = 2; rec.toolDia = 6.35;
  const exportOf = () => shaperSvgOf(st, planEntries());
  const today = exportOf();
  console.log('dome file md5 (no order stored): ' + md5(today));
  eq(md5(today), TODAY_MD5, '3: no order stored: the file is TODAY\'S bytes');
  rec.roughOrder = 'shallow';
  eq(exportOf(), today, '3: Shallow first stored: the same bytes');
  const key0 = opKeyOf(rec);
  delete rec.roughOrder;
  eq(opKeyOf(rec), key0, '3: the operation key: Shallow first adds nothing');
  ok(!/order/.test(key0), '3: ... no order in it: ' + key0);
  rec.roughOrder = 'deepest';
  const deep = exportOf();
  ok(/"order":"deepest"/.test(opKeyOf(rec)), '3: Deepest first is in the operation key: ' + opKeyOf(rec));
  const eT = elems(today).filter((e) => ROUGH.test(e)), eD = elems(deep).filter((e) => ROUGH.test(e));
  eq([...eD].sort(), [...eT].sort(), '3: Deepest first: the SAME elements in the file');
  const dT = eT.map(depthOf), dD = eD.map(depthOf);
  console.log(`dome pockets in file order: shallow first ${dT.join(' ')} | deepest first ${dD.join(' ')}`);
  ok(dT.every((d, i) => i === 0 || d >= dT[i - 1]) && dT[0] < dT[dT.length - 1], '3: Shallow first: written shallow to deep (one area)');
  ok(dD.every((d, i) => i === 0 || d <= dD[i - 1]), '3: Deepest first: written deep to shallow');
  eq([dD[0], dD[dD.length - 1]], [Math.max(...dT), Math.min(...dT)], '3: Deepest first: the deepest level first, the shallowest last');
  rec.roughLayout = 'nested';
  const nT = elems((delete rec.roughOrder, exportOf())).map(depthOf); rec.roughOrder = 'deepest';
  const nD = elems(exportOf()).map(depthOf);
  eq([...nD].sort((a, b) => a - b), [...nT].sort((a, b) => a - b), '3: Nested, Deepest first: the same levels');
  ok(nD.filter(Number.isFinite).every((d, i, a) => i === 0 || d <= a[i - 1]), '3: Nested, Deepest first: the deepest pocket first ' + nD);
  delete rec.roughLayout; delete rec.roughOrder;
  eq(exportOf(), today, '3: back to the defaults: today\'s bytes');

  // the card: the Order row, beside Layout (a part with levels)
  const op = storeOps().find((o) => o.type === 'roughing');
  app.prepare.edit(op.id);
  const rows = () => [...doc.querySelectorAll('.cut-rows .cut-row')].filter((r) => r.style.display !== 'none' && !('off' in r.dataset)).map((r) => r.dataset.row || r.dataset.param);
  const offTab = (row) => 'offTab' in q(`.cut-row[data-row="${row}"]`).dataset;
  const showTab = (id) => app.press(q(`.cut-tab[data-tab="${id}"]`));
  ok(rows().includes('roughOrder') && rows().includes('roughLayout'), '3: the card shows the Order row and the Layout row: ' + rows());
  const all = [...doc.querySelectorAll('.cut-rows .cut-row')].map((r) => r.dataset.row || r.dataset.param);
  eq(all.indexOf('roughOrder'), all.indexOf('roughLayout') + 1, '3: the Order row right after Layout');
  showTab('passes');
  eq([offTab('roughLayout'), offTab('roughOrder')], [false, false], '3: the Passes tab shows Layout and Order');
  showTab('geometry');
  eq([offTab('roughLayout'), offTab('roughOrder')], [true, true], '3: another tab hides both');
  showTab('passes');
  ok(PARAM_HINTS.roughOrder.items.join() === 'roughOrder:shallow,roughOrder:deepest' && hintText('roughOrder:deepest') === 'Each area’s deepest level is cut first, then the levels above it; the top stays whole longest for the Origin to ride on. Set the depth passes on the Origin as usual.', '3: the Deepest first hint (shown as "Deepest first: ..." under the row\'s)');
  eq([...doc.querySelectorAll('.cut-row[data-row="roughOrder"] .cut-preset')].map((b) => [b.dataset.value, b.textContent, b.classList.contains('is-active')]), [['shallow', 'Shallow first', true], ['deepest', 'Deepest first', false]], '3: its presets, Shallow first in effect');
  eq(q('.cut-row[data-row="roughOrder"] .cut-field-label').textContent, 'Order', '3: its label');
  const n0 = st.history.length;
  editStep(app, () => app.press(q('.cut-row[data-row="roughOrder"] .cut-preset[data-value="deepest"]')));
  eq([V2_PLAN.get(key).roughOrder, st.history.length], ['deepest', n0 + 1], '3: Deepest first pressed: stored, one undo step');
  ok(q('.cut-row[data-row="roughOrder"] .cut-preset[data-value="deepest"]').classList.contains('is-active'), '3: Deepest first in effect on the card');
  eq(elems(exportOf()).map(depthOf), dD, '3: the file: deepest first');
  // Split into files (advisor ruling 2026-11-30): with Deepest first the FILES go deepest band first too (the whole job deepest first), every element in exactly one
  // file; Shallow first: top down, the files byte for byte the code before 1077's (md5 of [svg, chunk] per file, taken on 6ea10b88's split-files.js / export-payload.js)
  const SPLIT = [
    ['levels', 'splitLevels', 2, '20 18 | 16 14 | 12 10 | 8 6 | 4 2', '2 4 | 6 8 | 10 12 | 14 16 | 18 20', '02c69f08ee13fae27bca4b1a19f31619'], // TASK 1143: re-pinned (was e3d9377a6aa3d3db69868b978c438b18): the grid Roughing, TODAY_MD5's note; TASK 1124: re-pinned (was e3d9377a6aa3d3db69868b978c438b18): the 0.05 mm levels; TASK 1138: back (0.25 mm levels, 1124's: 8c2aac11), TODAY_MD5's note
    ['depth', 'splitDepth', 6, '20 | 18 16 14 | 12 10 8 | 6 4 2', '2 4 6 | 8 10 12 | 14 16 18 | 20', '4e615bf83c4bbe41fc76a34dd48e4c11'], // TASK 1143: re-pinned (was bc9164c36d4fce3bbe22921cd7b7d168): the grid Roughing, TODAY_MD5's note; TASK 1124: re-pinned (was bc9164c36d4fce3bbe22921cd7b7d168): the 0.05 mm levels; TASK 1138: back (0.25 mm levels, 1124's: 2fe1e346), TODAY_MD5's note
  ];
  const filesDepths = (f) => f.files.map((x) => runs(elems(x.svg).filter((e) => ROUGH.test(e)).map(depthOf)).join(' ')).join(' | ');
  for (const [mode, field, n, deepTxt, shallowTxt, shallowMd5] of SPLIT) {
    V2_PLAN.get(key).splitFiles = mode; V2_PLAN.get(key)[field] = n;
    const f = exportFileOf(st);
    ok(f.files && f.files.length >= 2, `3: Split ${mode}: ${f.files && f.files.length} files`);
    const per = f.files.map((x) => elems(x.svg).filter((e) => ROUGH.test(e)));
    eq(per.flat().sort(), [...eD].sort(), `3: Split ${mode}, Deepest first: every element in exactly one file`);
    console.log(`split ${mode} ${n}, deepest first: the files' depths ${filesDepths(f)}`);
    eq(filesDepths(f), deepTxt, `3: Split ${mode}, Deepest first: the deepest file first, each deepest first`);
    eq(f.files.map((x) => x.chunk.index), [...f.files.map((x) => x.chunk.index)].sort((a, b) => b - a), `3: Split ${mode}, Deepest first: the chunks keep their own numbers, the last band's file first`);
    V2_PLAN.get(key).roughOrder = 'shallow';
    const s = exportFileOf(st);
    console.log(`split ${mode} ${n}, shallow first: the files' depths ${filesDepths(s)}`);
    eq(filesDepths(s), shallowTxt, `3: Split ${mode}, Shallow first: top down`);
    eq(md5(JSON.stringify(s.files.map((x) => [x.svg, x.chunk]))), shallowMd5, `3: Split ${mode}, Shallow first: the files are today's bytes`);
    V2_PLAN.get(key).roughOrder = 'deepest';
    delete V2_PLAN.get(key).splitFiles; delete V2_PLAN.get(key)[field];
  }
  st.undo();
  eq(V2_PLAN.get(key).roughOrder, undefined, '3: undo: Shallow first again (none stored)');
  // no Order row where there is no Layout row: a drawn region's Roughing (no levels)
  delete V2_PLAN.get(key).levels;
  app.prepare.ok(); app.prepare.edit(op.id);
  ok(!rows().includes('roughOrder') && !rows().includes('roughLayout'), '3: a Roughing with no levels: no Layout, no Order row: ' + rows());
} finally { await app.close(); }

console.log(`rough-order-1077-node: ok (${checks} checks)`);
