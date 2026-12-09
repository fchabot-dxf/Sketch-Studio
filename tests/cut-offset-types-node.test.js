// tests/cut-offset-types-node.test.js — TASK 583 (node port of tests/cut-offset-types.test.js, TASK 450 + 450b + 456): On line and Guide take NO offset in Shaper Origin's
// own rules, but Studio shows and writes all three params for both. Declared on CUT_TYPES (params); read by the cut card, the export and the preview.
//  A. the declaration, the export and the preview rule (pure)
//  B. the cut card in the app (Shaper's declared Prepare stage through tests/helpers/node-app.js): the param rows follow the declaration for On line / Guide /
//     Inside / Pocket / Outside.
import assert from 'node:assert';
import { exportShaperSVG } from '#core/shaper-export.js';
import { findLoops } from '#core/loop-finder.js';
import { worldToScreen } from '#ui/coords.js';
import { CUT_TYPES, cutTypeHasParam, effectiveCutRecord, exportEncoding } from '../apps/shaper/src/shaper.js';
import { open } from './helpers/node-app.js';

// ── declaration + export + preview (pure) ──
const ALL3 = ['cutDepth', 'cutOffset', 'toolDia'];
const decl = Object.fromEntries(CUT_TYPES.map((t) => [t.id, t.params]));
const ROUGHING = [...ALL3, 'stepDepth', 'adaptiveSteps', 'stepDeviation', 'stockSides', 'stockFloor', 'restMachining', 'restIgnore', 'boundary', 'boundaryOffset', 'topDepth', 'bottomDepth', 'splitFiles', 'splitDepth', 'splitLevels', 'supports', 'columnDia', 'ribWidth', 'supportSpacingX', 'supportSpacingY', 'supportDir', 'supportX', 'supportY', 'supportBy', 'supportFile']; // TASK 1164: Split into files returned; TASK 1122: its Supports; TASK 1077: Roughing's Order; TASK 888: Split into files; TASK 810: the machining boundary and the Heights; TASK 809: Smoothing (a part with levels); TASK 714: a stepped type adds its step depth row (task 715's Min spacing row was removed by 716); TASK 717: the Adaptive stepping checkbox + its Resolution row; TASK 792: Roughing replaced the 3 stepped types: + its allowance and the Contour row; TASK 1153: no Layout, Order, Min terrace width, Smoothing, boundary Tool rows
const HOLD = [...ALL3, 'holdPart', 'tabCount', 'tabWidth', 'holdThickness']; // TASK 742: a plain Outside / Inside declares its Hold part rows (never exported as attributes)
const POCKET = [...ALL3, 'clearing', 'stepover', 'loop']; // TASK 1153 (e): no Finish allowance / Raster angle rows // TASK 745: the plain Pocket declares its Clearing rows (never exported as attributes); TASK 750: Loop, no depth per pass; TASK 778: pocket lead-in removed (replaced by start mark)
const ONLINE = ['cutDepth', 'toolDia', 'holdPart', 'tabCount', 'tabWidth', 'holdThickness']; // TASK 775: On line takes the Hold part rows (its tabs are gaps in the line); TASK 836: its Lead-in rows removed; TASK 1153 (a): no Offset row (its file still writes it: exportParams)
assert.deepStrictEqual(decl, { exterior: HOLD, interior: HOLD, pocket: POCKET, online: ONLINE, guide: ALL3, stock: ['cutDepth', 'sculptedOn'] /* TASK 898 */, roughing: ROUGHING, contour: ['cutDepth', 'cutOffset', 'toolDia', 'stepDepth', 'adaptiveHeights', 'minimumStep' /* TASK 1154 */, 'leftover' /* TASK 1124 */, 'stockSides', 'stockFloor', 'restMachining', 'restIgnore' /* TASK 1154 */, 'topDepth', 'bottomDepth', 'walls', 'wallSide', 'splitFiles', 'splitDepth', 'splitLevels'] /* TASK S2: its own Depth and Wall side; TASK 1075: its Offset; TASK 1153: no Smoothing row; TASK 1164: Split into files returned */ }, 'ONE params declaration per cut type (TASK 472: Stock has the thickness row; TASK 898: + where a sculpted part sits)');
assert.ok(exportEncoding().find((t) => t.id === 'online').params.includes('cutOffset') && !cutTypeHasParam('online', 'cutOffset'), 'TASK 1153 (a): On line has no Offset row, its file still writes the offset (exportParams)');
assert.ok(cutTypeHasParam('exterior', 'cutOffset') && cutTypeHasParam('online', 'toolDia') && cutTypeHasParam('guide', 'cutDepth') && cutTypeHasParam('guide', 'cutOffset') && cutTypeHasParam('guide', 'toolDia'), 'guide keeps all three (Studio allows it)');
assert.ok(cutTypeHasParam(null, 'cutOffset'), 'no type chosen yet: nothing hidden');
assert.deepStrictEqual(effectiveCutRecord({ cutType: 'guide', cutDepth: 5, cutOffset: 2, toolDia: 6 }), { cutType: 'guide', cutDepth: 5, cutOffset: 2, toolDia: 6, autoOffset: 0 }, 'a guide keeps its params (and has no automatic offset)');
assert.strictEqual(effectiveCutRecord({ cutType: 'online', cutOffset: 2, cutDepth: 5, toolDia: 6 }).cutOffset, 0, 'on line: the PREVIEW ignores the offset (offsetMovesCut:false, Studio keeps the band centred)');
assert.strictEqual(CUT_TYPES.find((t) => t.id === 'online').offsetMovesCut, false);
assert.deepStrictEqual(CUT_TYPES.filter((t) => t.offsetMovesCut === false).map((t) => t.id), ['online']);
assert.strictEqual(effectiveCutRecord({ cutType: 'online', cutOffset: 2, cutDepth: 5, toolDia: 6 }).toolDia, 6, 'on line keeps the bit');
assert.strictEqual(effectiveCutRecord({ cutType: 'exterior', cutOffset: 2, cutDepth: 5, toolDia: 6 }).cutOffset, 2, 'outside keeps its offset');
{
  const state = { joints: new Map([['a', { x: 0, y: 0 }], ['b', { x: 40, y: 0 }], ['c', { x: 40, y: 20 }], ['d', { x: 0, y: 20 }]]),
    shapes: [['s1', 'a', 'b'], ['s2', 'b', 'c'], ['s3', 'c', 'd'], ['s4', 'd', 'a']].map(([id, p, q]) => ({ id, type: 'line', joints: [p, q] })), constraints: [] };
  const loop = findLoops(state)[0];
  const exp = (cutType, extra = {}) => exportShaperSVG({ state, entries: [{ target: { kind: 'loop', id: loop.id }, rec: { cutType, cutDepth: 5, cutOffset: 1.5, toolDia: 3.175, ...extra } }], encoding: exportEncoding(), docUnit: 'mm' }); // TASK 1153 (a): the app's export encoding (exportParams)
  const attrs = (svg) => ['cutDepth', 'cutOffset', 'toolDia'].filter((k) => svg.includes('shaper:' + k));
  assert.deepStrictEqual(attrs(exp('guide')), ['cutDepth', 'cutOffset', 'toolDia'], 'Guide keeps and exports all three (the type may be changed on the tool later)');
  assert.deepStrictEqual(attrs(exp('online')), ['cutDepth', 'cutOffset', 'toolDia'], 'On line: all three (Studio shows and writes an offset on On Line)');
  assert.ok(exp('online').includes('shaper:cutOffset="1.500 mm"'), 'On line writes its offset');
  for (const t of ['exterior', 'interior', 'pocket']) assert.deepStrictEqual(attrs(exp(t)), ['cutDepth', 'cutOffset', 'toolDia'], t + ' writes all three');
}

// ── the cut card in the app: the param rows shown follow the params declaration, for every type ──
const app = await open({ host: 'shaper' });
try {
  const doc = app.document;
  const q = (sel) => doc.querySelector(sel);
  const pressEl = (sel) => { const e = q(sel); assert(e, sel + ' not found'); app.press(e); };
  pressEl('.sk-header-tab[data-tab="design"]');
  const st = app.state;
  for (const k of [...st.joints.keys()]) st.joints.delete(k);
  st.shapes.length = 0; st.constraints.length = 0;
  const J = (id, x, y) => st.joints.set(id, { x, y });
  J('a', 0, 0); J('b', 60, 0); J('c', 60, 40); J('d', 0, 40);
  [['s1', 'a', 'b'], ['s2', 'b', 'c'], ['s3', 'c', 'd'], ['s4', 'd', 'a']].forEach(([id, p, q2]) => st.shapes.push({ id, type: 'line', joints: [p, q2] }));
  pressEl('.sk-header-tab[data-tab="prepare"]');
  const pc = doc.getElementById('prepare-canvas');
  const inside = worldToScreen(pc, { x: 30, y: 20 });
  const select = () => app.click(Math.round(inside.x), Math.round(inside.y), { target: pc }); // select the loop
  const rowsNow = () => [...doc.querySelectorAll('.cut-row[data-param]')].filter((r) => doc.defaultView.getComputedStyle(r).display !== 'none').map((r) => r.dataset.param);
  // TASK 1107: every operation card is tabbed (cut-panel.js CARD_TABS): its rows are read tab by tab, each tab pressed as a user does (in the card's order)
  const rowsShown = () => { const tabs = [...doc.querySelectorAll('.cut-tab')].filter((b) => !b.hidden && !q('.cut-tabs').hidden); if (!tabs.length) return rowsNow();
    const seen = new Set(); for (const b of tabs) { app.press(b); for (const r of rowsNow()) seen.add(r); } return [...doc.querySelectorAll('.cut-row[data-param]')].map((r) => r.dataset.param).filter((r) => seen.has(r)); };
  const shown = {};
  for (const [typeId, label] of [['online', 'On line'], ['guide', 'Guide'], ['interior', 'Inside'], ['pocket', 'Pocket'], ['exterior', 'Outside']]) {
    // TASK 1105: an operation's type is the operations toolbar's (the card has no type menu): the loop selected, the toolbar's button = a NEW operation of the type,
    // open; its card's rows read; Cancel removes it (and the selection) for the next type
    select();
    pressEl(`#op-type-${typeId}`);
    assert(app.prepare.openId() && !q('.cut-card').hidden, `${label}: a new operation, its card open`);
    shown[typeId] = rowsShown();
    pressEl('.cut-cancel');
    console.log(`${label}: rows ${JSON.stringify(shown[typeId])}`);
  }
  const CARD = ALL3.filter((p) => p !== 'toolDia'); // TASK 1111: the bit's size (toolDia) has no row any more: the Tool row picks a bit of My bits (its data-row 'bit')
  assert.deepStrictEqual(shown, { online: ['cutDepth'] /* TASK 1153 (a): no Offset row */, guide: CARD, interior: CARD, pocket: CARD, exterior: CARD }, 'card rows follow the params declaration (Guide shows its depth and offset; the bit is the Tool row)');
  console.log('cut-offset-types-node: ok');
} finally {
  await app.close();
}
