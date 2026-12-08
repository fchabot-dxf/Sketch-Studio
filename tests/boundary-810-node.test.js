// gate: exclusive
// tests/boundary-810-node.test.js — TASK 810 (owner turn 2656): Roughing's MACHINING BOUNDARY is the user's choice (#core/stepped-cut.js ROUGH_BOUNDARY, its TASK 810
// header), and the Roughing / Contour cards are TABBED (apps/shaper/src/cut-panel.js CARD_TABS). Every outline and mesh is BUILT IN THE TEST.
//  1. THE DECLARATION: the tool rule's growth (Inside 0.25, On 0.75, Outside 1.25 bits), the calculated offset (0.75 bit + the allowance), and the defaults' growth
//     = TASK 792's (allowance + 2 bits) to the last bit (Object.is).
//  2. MEASURED: each boundary (Silhouette, Bounding box) x tool (Inside, On, Outside) x offset (calculated, 0, +5, -5) roughs a measured area: the work area W is the
//     boundary grown by offset + tool bits (area of a rectangle grown with round corners, or shrunk with sharp ones), the cut = W minus the part's material; the bit
//     centre's area (W shrunk by the bit radius + the Origin's keep-back) is the boundary moved by offset + (-r, 0, +r).
//  3. REFUSED: a boundary that leaves no room for the bit (Inside a 4 mm square with a 6.35 mm bit) roughs nothing: error 'no-room'.
//  4. BYTE-IDENTICAL: the default export of three test reliefs (a dome, a 10-degree drafted pocket, a block with a pocket and a hole) in six configurations (terraces 1/8,
//     terraces 1/4, nested, min terrace width, + Contour, nested + Contour) is the export of commit 81226b7 (before this task): its sha256.
//  5. THE APP (tests/helpers/node-app.js, the real card): a Fusion-style payload (a part with levels, a big rectangle, a smaller one): the Roughing card's tabs (Tool,
//     Geometry, Heights, Passes; Geometry holds the boundary rows), the Stock greyed until a Stock exists, Bounding box / Stock / Shape each change the export,
//     Pick + a click on the smaller rectangle = ONE undo step (the selection unchanged), the shape FOLLOWS an edit of it, a picked key follows a key rename
//     (renamePlanKeys), a typed Offset (Reset = calculated), the refusal (TASK 1153: on the operation's row), operation keys (defaults = the key before 810), save + reload.
import { openRowSub } from './op-row-1153.js'; // TASK 1153: a refusal is on the operation's row
import assert from 'node:assert';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { open } from './helpers/node-app.js';
import * as M from './helpers/stl-mesh.js';
import { worldToScreen } from '#ui/coords.js';
import SettingsManager from '#core/settings-manager.js';
import { ROUGH_BOUNDARY, BOUNDARY_CALC_OFFSET_BITS, boundaryToolBits, roughingWorkGrow, boundaryCalcOffset, levelsRoughingFor, levelsBand, wallsDefault, LEVELS } from '#core/stepped-cut.js';
import { regionsFromRings, offsetRegions, regionsArea } from '#core/plot/clip.js';
import { planEntries, contourKeyOf, renamePlanKeys } from '../apps/shaper/src/cut-plan.js';
import { storeOps } from '../apps/shaper/src/operations-store.js'; // TASK S2: the Contour operation
import { importFusionSelection } from '../apps/shaper/src/fusion-import.js';
import { fileImportedOps } from './fusion-op-1086.js'; // TASK 1086: a Fusion selection comes in with no operation
import { captureShaperDoc, applyShaperDoc } from '../apps/shaper/src/shaper-doc.js';
import { shaperSvgOf } from '../apps/shaper/src/export-payload.js';
import { opKeyOf } from '../apps/shaper/src/operations.js';
import { addOnRelief } from './relief-op-1078.js'; // TASK 1078: a relief part's Roughing added as the user does
import { V2_PLAN, storedRecords, addContourV2 } from './helpers/plan-v2.js'; // TASK S1: the test's v2 document of the plan, loaded through applyShaperDoc
import { clickOpen, editStep } from './helpers/prepare-open.js'; // TASK S2: an operation is opened to edit it
import { cardTypeOf } from './helpers/card-type.js'; // TASK 1105: the card's title names the type (no cut type row)
import { PICKED } from './bits-1111.js'; // TASK 1111

let checks = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
const near = (a, b, tol, m) => { assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} vs ${b} (tol ${tol})`); checks++; };
SettingsManager.set('DOC_UNIT', 'mm');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 24);

// ── 1. the declaration ──
eq(ROUGH_BOUNDARY.kinds.map((k) => k.id), ['silhouette', 'box', 'stock', 'shape'], 'the boundaries');
eq(ROUGH_BOUNDARY.tools.map((t) => [t.id, boundaryToolBits(t.id)]), [['inside', 0.25], ['on', 0.75], ['outside', 1.25]], 'the tool rule: the work area grows by (centre radii)/2 + 1/2 + 1/4 bits');
eq(BOUNDARY_CALC_OFFSET_BITS, 0.75, 'the calculated offset: 2 - 1.25 = 0.75 bit (+ the allowance)');
eq(BOUNDARY_CALC_OFFSET_BITS + boundaryToolBits('outside'), LEVELS.workMarginBits, 'calculated + Outside = TASK 792\'s 2-bit margin, exactly');
for (const [dia, a] of [[3.175, 0], [6.35, 0.5], [12.7, 0.3], [0.508, 0.05], [5.123456789, 0.987654321]]) {
  const rec = { levelsOp: 'roughing', toolDia: dia, stockSides: a }; // TASK 1154: the allowance is the Stock to leave on the sides
  ok(Object.is(roughingWorkGrow(rec), a + LEVELS.workMarginBits * dia), `the defaults grow by allowance + 2 bits to the last bit (bit ${dia}, allowance ${a})`);
}
eq(boundaryCalcOffset({ levelsOp: 'roughing', toolDia: 6.35, stockSides: 0.5 }), 0.5 + 0.75 * 6.35, 'the calculated offset shown on the card (TASK 1154: + the Stock to leave on the sides)');

// ── 2. measured: boundary x tool x offset ──
const ring = (pts) => [...pts.map((p) => [p.x, p.y]), [pts[0].x, pts[0].y]];
const boss = [30, 15, 50, 15, 50, 35, 30, 35]; // the part's material: a 20 x 20 boss at every level (one run, at the depth)
const levels = [{ z: 2, loops: [boss] }, { z: 4, loops: [boss] }];
const rectPoly = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const circlePoly = (cx, cy, R, n = 96) => Array.from({ length: n }, (_, i) => ({ x: cx + R * Math.cos((2 * Math.PI * i) / n), y: cy + R * Math.sin((2 * Math.PI * i) / n) }));
const grownRect = (w, h, g) => (g >= 0 ? (w + 2 * g) * (h + 2 * g) - (4 - Math.PI) * g * g : (w + 2 * g) * (h + 2 * g)); // a rectangle grown (round corners) / shrunk (sharp)
const dia = 6.35, r = dia / 2, m = LEVELS.pocketKeepBackBits * dia;
const CASES = [];
for (const kind of ['silhouette', 'box']) for (const tool of ['inside', 'on', 'outside']) for (const offset of [null, 0, 5, -5]) CASES.push({ kind, tool, offset });
for (const c of CASES) {
  const partOuter = c.kind === 'silhouette' ? rectPoly(0, 0, 80, 50) : circlePoly(40, 25, 30); // Bounding box: of a round part (a 60 x 60 square)
  const [w, h] = c.kind === 'silhouette' ? [80, 50] : [60, 60];
  const rec = { levelsOp: 'roughing', levels, cutDepth: 4, stepDepth: 1, toolDia: dia, roughLayout: 'nested', boundary: c.kind, boundaryTool: c.tool, ...(c.offset != null ? { boundaryOffset: c.offset } : {}) };
  const off = c.offset != null ? c.offset : 0.75 * dia;
  const g = off + boundaryToolBits(c.tool) * dia;
  const R = levelsRoughingFor(rec, partOuter, null, [], {});
  const name = `${c.kind} / ${c.tool} / offset ${c.offset == null ? 'calculated' : c.offset}`;
  eq(R.error, null, `${name}: roughs`);
  const cut = R.paths.reduce((s, p) => s + regionsArea(p.regions), 0);
  near(cut, grownRect(w, h, g) - 400, 0.5, `${name}: the cut area = the boundary grown by ${g.toFixed(4)} mm minus the 20 x 20 boss`);
  // the bit centre's reach: W shrunk by r + m = the boundary moved by offset + (inside -r | on 0 | outside +r)
  const t = { inside: -r, on: 0, outside: r }[c.tool];
  const box = c.kind === 'silhouette' ? rectPoly(0, 0, 80, 50) : rectPoly(10, -5, 70, 55);
  const W = offsetRegions(regionsFromRings([ring(box)], 'nonzero'), g);
  near(regionsArea(offsetRegions(W, -(r + m))), grownRect(w, h, off + t), 0.6, `${name}: the bit centre reaches the boundary moved by ${(off + t).toFixed(4)} mm`);
}

// ── 3. refused: no room for the bit ──
{
  const R = levelsRoughingFor({ levelsOp: 'roughing', levels, cutDepth: 4, toolDia: dia, boundary: 'box', boundaryTool: 'inside', boundaryOffset: 0 }, rectPoly(38, 23, 42, 27), null, [], {});
  eq([R.error, R.paths.length], ['no-room', 0], 'Inside a 4 mm square with a 6.35 mm bit: no room, nothing roughed');
  const R2 = levelsRoughingFor({ levelsOp: 'roughing', levels, cutDepth: 4, toolDia: dia, boundary: 'shape' }, rectPoly(0, 0, 80, 50), null, [], {});
  eq(R2.error, 'no-shape', 'Shape with nothing picked: refused with its reason');
  const R3 = levelsRoughingFor({ levelsOp: 'roughing', levels, cutDepth: 4, toolDia: dia, boundary: 'stock' }, rectPoly(0, 0, 80, 50), null, [], {});
  eq(R3.error, 'no-stock', 'Stock with no Stock: refused with its reason');
}

// ── 4. byte-identical defaults (golden: commit 81226b7, .evidence/810/baseline.mjs). TASK 1082 re-froze the six CONTOUR configs BY NAME (the Contour placed for its
// ball nose, all the level's material together; its Smoothing one-sided: its file changes on purpose); every Roughing config is still 81226b7's, byte for byte ──
// TASK 1143: RE-PINNED, every config: the three parts are STLs, so their Roughing is cut on the part's height grid now (#core/relief-rough.js: pockets and On
// line loops along the thin terraces, no spot dropped; Smoothing fitted one-sided); Layout Nested and Min terrace width are not read for such a part (the owner is
// removing them: nested / minw = terraces14, byte for byte); the Contour files carry those Roughing elements. A part without its mesh (a Fusion part's levels) keeps
// the polygon engine: section 5's payload below. Were: dome/terraces fa933635 75514, dome/terraces14 783b3be8 88010, dome/nested bc0e21d9 68724, dome/minw 78cfd387 5848, dome/contour 740280ee 610562, dome/contourNested d8222196 334535, drafted/terraces 9b7bbc22 3562, drafted/terraces14 b7f1d573 3544, drafted/nested 83f0414f 2510, drafted/minw 597add13 1087, drafted/contour 523a5d3f 11842, drafted/contourNested 77767063 8068, block/terraces 80bb39cb 1693, block/terraces14 8270f041 1640, block/nested bf38cae6 1384, block/minw 8270f041 1640, block/contour e7defb70 19351, block/contourNested c99272e4 12243
const GOLDEN = {
  // TASK 1124: the DOME's re-taken (it is an STL: sliced every 0.05 mm now, #core/stl-slice.js; its Roughing's pockets move by at most the slicer's 0.05 mm simplify
  // tolerance, tests/rough-order-1077-node.test.js TODAY_MD5's note) and the six Contour configs, run with Adaptive heights off (the Contour of before; CONFIGS): every part
  // here is an STL, and a Contour's placement reads every section within its bit's reach above each level (0.05 mm apart now: the ball is fitted to more of the slope);
  // the drafted part's and the block's Roughing configs unchanged, byte for byte. Were: dome/terraces fa933635 75514, terraces14 783b3be8 88010, nested bc0e21d9 68724, minw 78cfd387 5848,
  // contour cf01f304 778956, contourNested 2fc0e7f2 405073; drafted/contour 751a7094 10600, contourNested caeb81e8 9147; block/contour a4c864ef 5084, contourNested cda4a997 4674
  // TASK 1138 (advisor's ruling: an STL is sliced every 0.25 mm again; its Contour reads its height map): the dome's four Roughing configs are 81226b7's again, byte for
  // byte (the "were" above); its two Contour files carry those Roughing elements (were, 1124's slices: contour a7869130 599865, contourNested f6e83075 325013)
  'dome/terraces': '12a05f836405aa00d954cd12 196573', 'dome/terraces14': '68dac111701b95124f15ee02 200124', 'dome/nested': '68dac111701b95124f15ee02 200124',
  'dome/minw': '68dac111701b95124f15ee02 200124', 'dome/contour': '90bd4d06047bbb0f90e5bc40 748003', 'dome/contourNested': 'f31a4aff26325f98dda07bbf 478628', // TASK 1082, 1124, 1138
  'drafted/terraces': 'd51c016b8001d29b92948846 5028', 'drafted/terraces14': 'e63507c8ed65c434aaa0630d 7665', 'drafted/nested': 'e63507c8ed65c434aaa0630d 7665',
  'drafted/minw': 'e63507c8ed65c434aaa0630d 7665', 'drafted/contour': '1378528fcc2154c4c2542d03 16131', 'drafted/contourNested': '161290183abcd682ecc0c8da 13370', // TASK 1082, 1124
  'block/terraces': 'a7350a156bae0e6e5f0e447f 3235', 'block/terraces14': '274bffc26ee2275f8824ebbf 5355', 'block/nested': '274bffc26ee2275f8824ebbf 5355',
  'block/minw': '274bffc26ee2275f8824ebbf 5355', 'block/contour': 'be64a78a9d8871fa26dd8907 22907', 'block/contourNested': '53e805df71d4daf57e25851c 16016', // TASK 1082 (with 1083's Roughing), 1124
};
// TASK 1138 (re-pinned): the six Contour configs (every part here is an STL: its Contour is cut from its height map now, #core/relief-contour.js: the bit-CENTRE lines,
// On line at offset 0, the Smoothing's curves written; each file's Roughing elements unchanged). Were (task 1124): dome/contour 1bfcde69 1047055, contourNested b1f875b9 524025;
// drafted/contour 1be6a5db 12583, contourNested 7cce8b0c 10046; block/contour 41096f57 5657, contourNested 6ede95bb 5280.
// TASK 1083 (BUG-691): block/terraces14, block/minw and block/contour (the 1/4 in bit) were '8778016f5c306191e108c504 1978' / the same / '0887354c513e832597faa83c 3737':
// those files minus their 8 mm crescent in the through hole (a terrace spill into another area of the level, no room for the bit); every other element the same
// (terraces14: byte for byte; contour: the 8 mm pocket the spill came from, its right edge written L where it was a straight C).
const CONFIGS = {
  terraces: () => {},
  terraces14: (rec) => { rec.toolDia = 6.35; },
  nested: (rec) => { rec.toolDia = 6.35; rec.roughLayout = 'nested'; },
  minw: (rec) => { rec.toolDia = 6.35; rec.minTerraceWidth = 2; },
  contour: (rec, key) => { rec.toolDia = 6.35; addContourV2(key); rec.stockSides = 0.5; V2_PLAN.get(contourKeyOf(key)).smoothing = 0.02; V2_PLAN.get(contourKeyOf(key)).adaptiveHeights = false; V2_PLAN.get(contourKeyOf(key)).stepDepth = 0.25; }, /* TASK 1154: its 0.25 mm Step typed again (a plan read as a version 2 document reads an Adaptive heights Contour's Step depth as its Leftover: shaper-doc.js migrateAdaptive) */ // 0.02 = the Contour's default at 81226b7 (owner turn 2688 made it 0.05); TASK 1124: Adaptive heights off (the Contour of before: a new one starts on)
  contourNested: (rec, key) => { rec.toolDia = 6.35; rec.roughLayout = 'nested'; addContourV2(key); rec.stockSides = 0.5; V2_PLAN.get(contourKeyOf(key)).adaptiveHeights = false; V2_PLAN.get(contourKeyOf(key)).stepDepth = 0.5; V2_PLAN.get(contourKeyOf(key)).smoothing = 0.02; }, // TASK 1124: off, as above
};
{
  V2_PLAN.clear();
  const app = await open({ host: 'shaper' });
  try {
    for (const [name, tris] of [['dome', M.dome(30)], ['drafted', M.draftedPocket(10)], ['block', M.blockPocketHole()]]) {
      const bytes = M.binaryStl(tris);
      for (const [cfg, apply] of Object.entries(CONFIGS)) {
        V2_PLAN.clear();
        const res = app.stl.openFile(bytes, `${name}.stl`);
        ok(res.ok, `${name}: opened`);
        addOnRelief(app); // TASK 1078: the part comes in in no operation: its Roughing added as the user does
        const [key, rec] = [...V2_PLAN.entries()].find(([, x]) => x.levels);
        rec.bitId = PICKED.bitId; // TASK 1111: its bit picked (a new operation has none: no toolpath)
        apply(rec, key);
        const svg = shaperSvgOf(app.state, planEntries());
        eq(`${sha(svg)} ${svg.length}`, GOLDEN[`${name}/${cfg}`], `${name} / ${cfg}: the default export is byte for byte the one before task 810`);
      }
    }
  } finally { await app.close(); }
}

// ── 5. the app ──
const line = (x1, y1, x2, y2) => ({ type: 'line', x1, y1, x2, y2 });
const sq = (x0, y0, x1, y1) => ({ closed: true, segments: [line(x0, y0, x1, y0), line(x1, y0, x1, y1), line(x1, y1, x0, y1), line(x0, y1, x0, y0)] });
const payload = () => ({
  action: 'selection_data', version: 1, units: 'mm', coordSystem: { yAxis: 'up', frame: 'plane-2d' }, source: { name: 'Body1', documentName: 'boundary' }, stock: { thicknessMm: 4 },
  regions: [
    { id: 'reg_0', label: 'Part', cutType: 'outside', depthMm: 4, through: false, outer: sq(0, 0, 80, 50), holes: [], levels: [{ zFromTopMm: 2, loops: [sq(30, 15, 50, 35)] }, { zFromTopMm: 4, loops: [sq(30, 15, 50, 35)] }] },
    { id: 'reg_1', label: 'Board', cutType: 'guide', depthMm: 4, through: false, outer: sq(-30, -30, 110, 80), holes: [] },
    { id: 'reg_2', label: 'Window', cutType: 'guide', depthMm: 4, through: false, outer: sq(20, 5, 60, 45), holes: [] },
  ],
  chains: [], warnings: [],
});
{
  V2_PLAN.clear();
  const app = await open({ host: 'shaper' });
  try {
    app.modes.showMode('prepare');
    const st = app.state, doc = app.document, q = (s) => doc.querySelector(s);
    const pressElRaw = (s) => { const e = q(s); assert(e, s + ' not found'); app.press(e); };
    const pressEl = (s) => editStep(app, () => pressElRaw(s)); // TASK S2: a change of the open operation = its own step (tests/helpers/prepare-open.js)
    const pc = doc.getElementById('prepare-canvas');
    const clickRaw = (x, y) => { const p = worldToScreen(pc, { x, y }); app.click(Math.round(p.x), Math.round(p.y), { target: pc }); };
    const clickAt = (x, y) => clickOpen(app, () => clickRaw(x, y)); // TASK S2: OK the open operation, click, open the clicked shape's operation (tests/helpers/prepare-open.js)
    const rows = () => [...doc.querySelectorAll('.cut-rows .cut-row')].filter((x) => x.style.display !== 'none' && !('off' in x.dataset) && !('offTab' in x.dataset)).map((x) => x.dataset.row || x.dataset.param);
    const tabs = () => [...doc.querySelectorAll('.cut-tab')].filter((b) => !b.hidden).map((b) => b.dataset.tab + (b.classList.contains('is-active') ? '*' : ''));
    const note = () => openRowSub(app); // TASK 1153: a refusal is said on the operation's row (the card's notes section is gone)
    const setFieldRaw = (sel, text) => { const inp = q(sel); inp.value = text; inp.dispatchEvent(new app.window.Event('change')); };
    const setField = (sel, text) => editStep(app, () => setFieldRaw(sel, text)); // TASK S2: a change of the open operation = its own step (tests/helpers/prepare-open.js)
    const exportOf = () => shaperSvgOf(st, planEntries());
    const pockets = () => [...exportOf().matchAll(/<path [^>]*shaper:cutType="pocket"[^>]*\/>/g)].map((x) => x[0]);

    const res = importFusionSelection(payload(), { controller: app.controller, prepare: app.prepare });
    ok(res.ok !== false, 'the payload imported');
    fileImportedOps(app.state); // TASK 1086: the operations the import filed before (tests/fusion-op-1086.js)
    addOnRelief(app); // TASK 1078: the part (levels) comes in in no operation: its Roughing added as the user does
    const [pk, prec] = [...V2_PLAN.entries()].find(([, x]) => x.levels);
    prec.cutType = 'roughing'; prec.stepDepth = 1; prec.toolDia = 6.35; prec.bitId = PICKED.bitId; /* TASK 1111 */ prec.roughLayout = 'nested'; prec.smoothing = 0; // Smoothing off: the pockets are the exact polygons (their coordinates read below)
    const keyBefore = opKeyOf(prec);
    clickAt(5, -5); // the part, outside the window and the boss
    eq(cardTypeOf(doc), 'Roughing', 'the part\'s Roughing card');
    eq(tabs(), ['tool*', 'geometry', 'supports', 'heights', 'passes'], 'its tabs: Tool (shown), Geometry, Supports (TASK 1131), Heights, Passes');
    eq(doc.querySelectorAll('.cut-tab-dot').length, 0, 'no tab dot (TASK 1119: the dots are gone; OK lights instead)');
    eq(rows(), ['bit', 'stepDepth', 'stockSides', 'stockFloor'] /* TASK 1154: + Stock to leave */ /* TASK 1111: no Custom diameter / shape rows */ /* TASK 842: the Bit row; TASK 1153: the Step depth under it */, 'the Tool tab: the bit and the Step depth');
    pressEl('.cut-tab[data-tab="geometry"]');
    eq(rows(), ['boundary', 'boundaryOffset'], 'the Geometry tab: Boundary, Clear around part (TASK 1154: no Offset row: Stock to leave) (TASK 1153: no Tool row, no Min terrace width); TASK 1131: Supports on its own tab');
    eq(q('.cut-row[data-row="boundaryOffset"] .cut-field-label').textContent, 'Clear around part', 'TASK 1153 (b): the boundary offset row reads Clear around part');
    eq([...doc.querySelectorAll('.cut-boundary-kinds .cut-preset')].map((b) => b.textContent + (b.classList.contains('is-active') ? '*' : '') + (b.getAttribute('aria-disabled') ? ':off' : '')),
      ['Silhouette*', 'Bounding box', 'Stock:off', 'Shape'], 'Boundary: Silhouette (the default); the Stock greyed (the design has none)');
    eq(q('.cut-boundary-kinds .cut-preset[data-value="stock"]').dataset.hint, 'boundaryNoStock', 'the greyed Stock: its tooltip says why');
    eq([q('.cut-boundary-offset').value, q('.cut-row[data-row="boundaryOffset"] .cut-calc-tag').hidden], ['4.763', false], 'Boundary offset: calculated, 0.75 bit (allowance 0)');
    const area0 = pockets().join('\n');
    // (TASK 1153 (b): the Tool rule's buttons are gone: the bit is outside the boundary; the rule a saved design holds is folded into its offset: tests/cards-settings-1153-node)
    void keyBefore;
    // a typed offset, then Reset to calculated
    setField('.cut-boundary-offset', '-2');
    eq([V2_PLAN.get(pk).boundaryOffset, q('.cut-row[data-row="boundaryOffset"] .cut-calc-tag').hidden, q('.cut-row[data-row="boundaryOffset"] .cut-calc-reset').hidden], [-2, true, false], 'Offset -2 typed: stored, Reset to calculated offered');
    pressEl('.cut-row[data-row="boundaryOffset"] .cut-calc-reset');
    eq(V2_PLAN.get(pk).boundaryOffset, null, 'Reset to calculated: null (calculated)');
    eq(pockets().join('\n'), area0, 'calculated again: the default export');
    delete V2_PLAN.get(pk).boundaryOffset;

    // the Stock: offered once the board is the Stock; its outline is the boundary
    const keys = [...V2_PLAN.keys()].filter((k) => k !== pk && V2_PLAN.get(k).cutType === 'guide');
    eq(keys.length, 2, 'the board and the window regions');
    const [boardKey, windowKey] = keys; // payload order
    V2_PLAN.get(boardKey).cutType = 'stock';
    clickAt(5, -5);
    pressEl('.cut-tab[data-tab="geometry"]');
    eq(q('.cut-boundary-kinds .cut-preset[data-value="stock"]').getAttribute('aria-disabled'), null, 'a Stock exists: the Stock choice is offered');
    pressEl('.cut-boundary-kinds .cut-preset[data-value="stock"]');
    eq(V2_PLAN.get(pk).boundary, 'stock', 'Boundary: Stock');
    const stockPockets = pockets();
    ok(stockPockets.length > 0 && stockPockets.join('\n') !== area0, 'the Stock\'s outline is the boundary: a different export');
    ok(stockPockets.some((p) => /[ML] -42\.7 /.test(p)), 'the pocket reaches the board grown by 0.75 + 1.25 bits (x -30 - 12.7 = -42.7)');
    // Shape: Pick, then a click on the window (the selection stays the part)
    pressEl('.cut-boundary-kinds .cut-preset[data-value="shape"]');
    eq(rows(), ['boundary', 'boundaryShape', 'boundaryOffset'] /* TASK 1154: no Offset row */, 'Shape: its Boundary shape row (Pick)');
    eq(q('.cut-boundary-state').textContent, 'none picked', 'nothing picked yet');
    ok(note().endsWith('nothing to cut: no boundary shape yet: press Pick, then click a closed shape'), 'the row says why nothing is cut: ' + JSON.stringify(note()));
    eq(pockets().length, 0, 'nothing exported for it');
    const n1 = st.history.length;
    pressEl('.cut-boundary-pick');
    eq([q('.cut-boundary-state').textContent, q('.cut-boundary-pick').textContent, pc.classList.contains('is-picking')], ['click a closed shape', 'Cancel pick', true], 'picking: the state, Cancel pick, the crosshair');
    clickRaw(22, -25); // inside the window, outside the boss (a press during the Pick: a plain click)
    eq(V2_PLAN.get(pk).boundaryShape, windowKey, 'the window is the boundary shape');
    eq(st.history.length, n1 + 1, 'the pick: ONE undo step');
    eq([cardTypeOf(doc), pc.classList.contains('is-picking'), q('.cut-boundary-state').textContent], ['Roughing', false, 'picked'], 'the selection is still the part; picking ended');
    const winPockets = pockets();
    ok(winPockets.length > 0, 'the window roughs');
    // the window 40 x 40 grown by 0.75 + 1.25 bits: its pocket's x reaches 20 - 12.7 = 7.3
    ok(winPockets.some((p) => /[ML] 7\.3 /.test(p)), 'the pocket reaches the window grown by 2 bits (x 7.3)');
    // the shape FOLLOWS an edit: move the window's left edge 5 mm left
    const xs = [...st.joints.values()].filter((j) => Math.abs(j.x - 20) < 1e-6);
    ok(xs.length >= 2, 'the window\'s left joints');
    for (const j of xs) j.x = 15;
    ok(pockets().some((p) => /[ML] 2\.3 /.test(p)), 'moved: the pocket follows (x 2.3)');
    for (const j of xs) j.x = 20;
    // a cancelled pick changes nothing
    const before = JSON.stringify([...V2_PLAN]);
    pressEl('.cut-boundary-pick');
    clickRaw(200, -200); // empty space (a press during the Pick: a plain click)
    eq([JSON.stringify([...V2_PLAN]), pc.classList.contains('is-picking')], [before, false], 'a click on nothing cancels the pick: nothing changes');
    pressEl('.cut-boundary-pick'); pressEl('.cut-boundary-pick');
    eq(pc.classList.contains('is-picking'), false, 'Pick pressed again: cancelled');
    // a key rename moves the reference with it
    const plan = new Map([['loop:a', { cutType: 'guide' }], ['loop:b', { cutType: 'roughing', boundary: 'shape', boundaryShape: 'loop:a' }]]);
    renamePlanKeys(new Map([['loop:a', 'profile:p1']]), new Set(), plan);
    eq([[...plan.keys()], plan.get('loop:b').boundaryShape], [['profile:p1', 'loop:b'], 'profile:p1'], 'renamePlanKeys: the record and the boundary shape that names it');
    // Inside a shape smaller than the bit: the refusal note
    V2_PLAN.get(pk).boundaryOffset = -18 - 6.35; // TASK 1153 (b): Inside at -18 = the offset -18 + (0.25 - 1.25) x the 6.35 mm bit, the bit outside the boundary (no Tool rule any more)
    clickAt(5, -5);
    ok(note().endsWith('nothing to cut: the boundary leaves no room for the bit'), 'Inside the window shrunk by 18 mm: no room for the bit: ' + JSON.stringify(note()));
    delete V2_PLAN.get(pk).boundaryOffset;
    // save + reload
    const saved = captureShaperDoc();
    const svgBefore = exportOf();
    applyShaperDoc(JSON.parse(JSON.stringify(saved)), st);
    eq([V2_PLAN.get(pk).boundary, V2_PLAN.get(pk).boundaryShape], ['shape', windowKey], 'reloaded: the boundary and its shape');
    eq(exportOf(), svgBefore, 'reloaded: the same export');
    // the Contour is not affected by the boundary
    addContourV2(pk);
    const contourOnly = () => exportOf().split('\n').filter((l) => /cutType="(outside|inside)"/.test(l)).join('\n');
    const c1 = contourOnly();
    V2_PLAN.get(pk).boundary = 'box';
    eq(contourOnly(), c1, 'the Contour follows the material walls: the same whatever the boundary');
  } finally { await app.close(); }
}

// ── 6. HEIGHTS (Roughing and Contour): Top, Bottom, Floor allowance cut a band of depths ──
eq(levelsBand({}, 7), { top: 0, depth: 7, empty: false }, 'no height set: the depth as it was');
eq(levelsBand({}, 'unset'), { top: 0, depth: 'unset', empty: false }, 'no height set: even an unset depth is passed as it was');
eq(levelsBand({ topDepth: 2, bottomDepth: 5, floorAllowance: 0.5 }, 7), { top: 2, depth: 4.5, empty: false }, 'Top 2, Bottom 5, floor 0.5: levels made down to 4.5, those at or above 2 dropped');
eq(levelsBand({ bottomDepth: 9 }, 7).depth, 7, 'a Bottom below the part: the depth of the part');
eq(levelsBand({ floorAllowance: 1 }, undefined, ).depth, undefined, 'no depth known (a drawn region with its depth unset): nothing to limit');
eq(levelsBand({ floorAllowance: 1, levels: [{ z: 2, loops: [] }, { z: 6, loops: [] }] }, undefined).depth, 5, 'no depth set on a part with levels: its model depth (the deepest level) less the floor allowance');
eq(levelsBand({ topDepth: 5, bottomDepth: 5 }, 7).empty, true, 'Top = Bottom: an empty band');
{
  V2_PLAN.clear();
  const app = await open({ host: 'shaper' });
  try {
    app.modes.showMode('prepare');
    const st = app.state, doc = app.document, q = (s2) => doc.querySelector(s2);
    const pressElRaw = (s2) => { const e = q(s2); assert(e, s2 + ' not found'); app.press(e); };
    const pressEl = (s2) => editStep(app, () => pressElRaw(s2)); // TASK S2: a change of the open operation = its own step (tests/helpers/prepare-open.js)
    const pc = doc.getElementById('prepare-canvas');
    const clickRaw = (x, y) => { const p = worldToScreen(pc, { x, y }); app.click(Math.round(p.x), Math.round(p.y), { target: pc }); };
    const clickAt = (x, y) => clickOpen(app, () => clickRaw(x, y)); // TASK S2: OK the open operation, click, open the clicked shape's operation (tests/helpers/prepare-open.js)
    const rows = () => [...doc.querySelectorAll('.cut-rows .cut-row')].filter((x) => x.style.display !== 'none' && !('off' in x.dataset) && !('offTab' in x.dataset)).map((x) => x.dataset.row || x.dataset.param);
    const note = () => openRowSub(app); // TASK 1153: a refusal is said on the operation's row (the card's notes section is gone)
    const setFieldRaw = (sel, text) => { const inp = q(sel); inp.value = text; inp.dispatchEvent(new app.window.Event('change')); };
    const setField = (sel, text) => editStep(app, () => setFieldRaw(sel, text)); // TASK S2: a change of the open operation = its own step (tests/helpers/prepare-open.js)
    const els = (type) => [...shaperSvgOf(st, planEntries()).matchAll(/<path [^>]*\/>/g)].map((x) => x[0]).filter((x) => new RegExp(`shaper:cutType="(${type})"`).test(x));
    const depthOf = (e) => Number(/shaper:cutDepth="([\d.]+) mm"/.exec(e)[1]);
    const res = app.stl.openFile(M.binaryStl(M.dome(30)), 'dome.stl');
    ok(res.ok, 'the dome');
    addOnRelief(app); // TASK 1078: the part comes in in no operation: its Roughing added as the user does
    const [key, rec] = [...V2_PLAN.entries()].find(([, x]) => x.levels);
    rec.toolDia = 6.35;
    const D = Number(rec.cutDepth);
    const all = els('pocket');
    clickAt(30, -30);
    pressEl('.cut-tab[data-tab="heights"]');
    eq(rows(), ['cutDepth', 'topDepth'], 'the Heights tab: Depth, Top (TASK 1154: the Floor allowance is Stock to leave: floor, on the Tool tab) (TASK S2, owner turn 2740: no Bottom row: the Depth is the one depth)');
    eq([q('.cut-top-depth').value, q('.cut-top-depth').placeholder, q('.cut-stock-floor').value], ['', '0', '0'], 'the defaults: the surface, no floor allowance');
    ok(q('.cut-depth').value === '' ? /^From model( \(\d+(\.\d+)?\))?$/.test(q('.cut-depth').placeholder) /* TASK S2: From model (the part's depth) */ : q('.cut-depth').value === String(+D.toFixed(3)), 'the Depth: From model (or the part\u2019s depth): ' + q('.cut-depth').value);
    const keyBefore = opKeyOf(rec);
    const n0 = st.history.length;
    setField('.cut-top-depth', '3');
    eq([V2_PLAN.get(key).topDepth, st.history.length], [3, n0 + 1], 'Top 3: stored, ONE undo step');
    const top3 = els('pocket');
    eq(top3, all.filter((e) => depthOf(e) > 3), 'Top 3: exactly the paths deeper than 3 mm (the others not cut)');
    ok(top3.length < all.length && top3.length > 0, `fewer paths (${top3.length} of ${all.length})`);
    ok(opKeyOf(V2_PLAN.get(key)) !== keyBefore, 'a Top is part of the operation key');
    pressEl('.cut-row[data-row="topDepth"] .cut-calc-reset');
    eq([V2_PLAN.get(key).topDepth, els('pocket'), opKeyOf(V2_PLAN.get(key))], [null, all, keyBefore], 'Reset to surface: every path again, the key of before');
    setField('.cut-depth', '5'); // TASK S2 (owner turn 2740): a typed Depth = the cut stops there (810's Bottom)
    const b5 = els('pocket').map(depthOf);
    ok(Math.max(...b5) === 5 && b5.every((d) => d <= 5), 'Depth 5: no path deeper, the last level at 5: ' + [...new Set(b5)].join(','));
    setField('.cut-stock-floor', '0.5');
    const f = els('pocket').map(depthOf);
    ok(Math.max(...f) === 4.5, 'Depth 5 + floor allowance 0.5: the deepest level at 4.5');
    setField('.cut-top-depth', '6');
    eq(els('pocket').length, 0, 'Top 6 under a 4.5 depth: nothing cut');
    ok(note().endsWith('nothing to cut: no level between the Top and the Depth (less the floor allowance)'), 'the row says why: ' + JSON.stringify(note()));
    setField('.cut-top-depth', ''); setField('.cut-depth', ''); setField('.cut-stock-floor', '0');
    eq(els('pocket'), all, 'all cleared: the default export');
    // the Contour: its own Heights (TASK S2: its own Depth)
    addContourV2(key);
    const call = els('outside|inside|online'), rough = els('pocket'); // (TASK S2: adding the Contour no longer sets the Roughing's allowance)
    const crec = V2_PLAN.get(contourKeyOf(key));
    crec.topDepth = 2; crec.floorAllowance = 1;
    const c2 = els('outside|inside|online').map(depthOf);
    ok(c2.length > 0 && c2.every((d) => d > 2 && d <= D - 1 + 1e-9) && Math.abs(Math.max(...c2) - (D - 1)) < 1e-6, `the Contour's band: deeper than 2, the last level at the part's depth less 1 (${D - 1})`);
    ok(c2.length < call.length, 'fewer contour passes');
    eq(els('pocket'), rough, 'the Roughing is not affected by the heights of the Contour');
    const saved = captureShaperDoc();
    eq([new Map(storedRecords(saved)).get(contourKeyOf(key)).topDepth, new Map(storedRecords(saved)).get(contourKeyOf(key)).floorAllowance], [2, 1], 'saved with the design');
  } finally { await app.close(); }
}

// ── 7. a Contour's WHICH WALLS: All | Sloped only (Sloped only = TASK 792's skip of the shape's own wall, the default next to a plain Outside / Inside cut) ──
eq([wallsDefault({ slope: {}, baseType: 'exterior' }), wallsDefault({ slope: {}, baseType: 'interior' }), wallsDefault({ slope: {}, baseType: 'pocket' }), wallsDefault({ slope: {}, baseType: 'roughing' }), wallsDefault({ baseType: 'exterior', levels: [{ z: 1, loops: [] }] }), wallsDefault({ slope: {}, baseType: 'exterior', levels: [{ z: 1, loops: [] }] })],
  ['sloped', 'sloped', 'all', 'all', 'all', 'all'], 'the default = the choice of before: Sloped only next to a plain Outside / Inside cut on slope rings, All otherwise');
{
  V2_PLAN.clear();
  const app = await open({ host: 'shaper' });
  try {
    app.modes.showMode('prepare');
    const st = app.state, doc = app.document, q = (s2) => doc.querySelector(s2);
    const pressElRaw = (s2) => { const e = q(s2); assert(e, s2 + ' not found'); app.press(e); };
    const pressEl = (s2) => editStep(app, () => pressElRaw(s2)); // TASK S2: a change of the open operation = its own step (tests/helpers/prepare-open.js)
    const rows = () => [...doc.querySelectorAll('.cut-rows .cut-row')].filter((x) => x.style.display !== 'none' && !('off' in x.dataset) && !('offTab' in x.dataset)).map((x) => x.dataset.row || x.dataset.param);
    const contourEls = () => [...shaperSvgOf(st, planEntries()).matchAll(/<path [^>]*\/>|<circle [^>]*\/>/g)].map((x) => x[0]).filter((x) => /shaper:toolDia="3\.175 mm"/.test(x) && /shaper:cutType="(outside|inside)"/.test(x));
    const fx = JSON.parse(fs.readFileSync(new URL('./fixtures/sa7-slope/01-chamfer-outline.json', import.meta.url), 'utf8'));
    importFusionSelection(fx, { controller: app.controller, prepare: app.prepare }); fileImportedOps(app.state); // TASK 1086: the operations the import filed before (tests/fusion-op-1086.js)
    const [key, rec] = [...V2_PLAN.entries()].find(([, x]) => x.slope);
    eq(rec.cutType, 'exterior', 'the chamfered outline: a plain Outside cut with its slope rings');
    rec.toolDia = 6.35;
    addContourV2(key);
    const ck = contourKeyOf(key), crec = V2_PLAN.get(ck);
    const byDefault = contourEls(), keyDefault = opKeyOf(planEntries().find((e) => e.planKey === ck).rec);
    ok(byDefault.length > 0, `the Contour of the chamfer: ${byDefault.length} passes (Sloped only by default)`);
    const openContour = () => { app.prepare.ok(); app.prepare.edit(storeOps().find((o) => o.type === 'contour').id); }; // TASK S2: the Contour OPERATION opened
    openContour();
    eq(cardTypeOf(doc), 'Contour', 'the Contour card');
    pressEl('.cut-tab[data-tab="geometry"]');
    eq(rows(), ['walls'], 'its Geometry tab: Walls (TASK 1154: no Offset row: its Stock to leave: sides, the Tool tab)');
    eq([...doc.querySelectorAll('.cut-walls .cut-preset')].map((b) => b.textContent + (b.classList.contains('is-active') ? '*' : '')), ['All', 'Sloped only*'], 'Walls: Sloped only (the choice of before, next to an Outside cut)');
    const n0 = st.history.length;
    pressEl('.cut-walls .cut-preset[data-value="all"]');
    eq([V2_PLAN.get(ck).walls, st.history.length], ['all', n0 + 1], 'All: stored, ONE undo step');
    const all = contourEls();
    ok(all.length > byDefault.length, `All: the own wall too (${all.length} passes, ${all.length - byDefault.length} more)`);
    for (const e of byDefault) ok(all.includes(e), 'All keeps every Sloped only pass');
    ok(opKeyOf(planEntries().find((e) => e.planKey === ck).rec) !== keyDefault, 'All (off the default here) is part of the operation key');
    pressEl('.cut-walls .cut-preset[data-value="sloped"]');
    eq([V2_PLAN.get(ck).walls, contourEls(), opKeyOf(planEntries().find((e) => e.planKey === ck).rec)], ['sloped', byDefault, keyDefault], 'Sloped only picked: exactly the default passes, the default key');
    // the same Contour on a Pocket part: All by default (TASK 792 never skipped there); Sloped only skips the pocket's own outline if a level has it
    rec.cutType = 'pocket';
    delete V2_PLAN.get(ck).walls;
    const pocketDefault = contourEls();
    openContour();
    pressEl('.cut-tab[data-tab="geometry"]');
    eq([...doc.querySelectorAll('.cut-walls .cut-preset')].map((b) => b.textContent + (b.classList.contains('is-active') ? '*' : '')), ['All*', 'Sloped only'], 'on a Pocket part: All (as before)');
    ok(pocketDefault.length > 0, 'the Contour of the Pocket part cuts');
  } finally { await app.close(); }
}

console.log(`boundary-810-node: ok (${checks} checks)`);
