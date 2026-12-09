// tests/cards-settings-1153-node.test.js — TASK 1153 PART 2 (the owner's settings audit, items a-h, plus his two extra removals): the rows leave the operation cards, the values
// are FIXED, and a SAVED design that holds another value still opens and cuts. On the Shaper node page (tests/helpers/node-app.js):
//  1. the rows are ABSENT (in no card): Layout, Order, Min terrace width, Smoothing, the boundary Tool rule, Split into files (+ its number), Raster angle (item 2g's Adaptive
//     heights removal was CANCELLED by the owner: the box stays; its Leftover row is renamed);
//     the On line card has no Offset row; a Pocket has no Finish allowance row (its Spiral rows: Stepover, Loop); a Roughing on a DRAWN shape has no Adaptive stepping /
//     Resolution rows; a relief Contour has no Walls row and its Leftover row reads "Ridge between passes"; the boundary offset row reads "Clear around part";
//  2. the FIXED values of a new operation: a programmed Pocket's Finish allowance = the unit's default and its Raster angle Auto, also after a Roughing's allowance was set
//     (the memory that carried it is gone); a new Contour is Adaptive heights; a new On line's offset 0;
//  3. the Contour is refused on a drawn shape (the toolbar's button with a drawn square selected: nothing made, the notice says why); on the relief it is made;
//  4. the SAVED design (tests/cards-saved-1153.js: every removed value stored, 3 Contours on drawn squares) saved and opened again (applyShaperDoc): its download and its split
//     files BYTE-IDENTICAL to what origin/main exported for it (made on c7d626f3; remade on b0aa521c after task 1143 changed the relief Roughing's paths) (tests/fixtures/cards-1153-saved.json, tests/cards-saved-1153-make.mjs); the drawn Contours are now
//     Outside / On line / Inside operations (ids kept), the boundary rules folded into the offset; opening it again changes nothing.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { open } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import { findLoops } from '#core/loop-finder.js';
import { allowanceDefault } from '#core/pocket-clearing.js';
import { keyOf } from '../apps/shaper/src/cut-plan.js';
import { storeOps, opById } from '../apps/shaper/src/operations-store.js';
import { captureShaperDoc, applyShaperDoc } from '../apps/shaper/src/shaper-doc.js';
import { hintLabel } from '../apps/shaper/src/param-hints.js';
import { CUT_TYPES } from '../apps/shaper/src/shaper.js';
import { pickOpen } from './bits-1111.js';
import { addOnRelief } from './relief-op-1078.js';
import { buildSavedDesign, exportsOf, SAVED_OPS } from './cards-saved-1153.js';
import * as MESH from './helpers/stl-mesh.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
SettingsManager.set('LENGTH_PRECISION', null);
const GONE = ['roughLayout', 'roughOrder', 'minTerraceWidth', 'smoothing', 'boundaryTool', 'splitEvery', 'rasterAngle']; // TASK 1164: splitFiles returned (simple depth row)

// ── 4 first (a fresh page): the saved design ──
const FIX = JSON.parse(fs.readFileSync(new URL('./fixtures/cards-1153-saved.json', import.meta.url), 'utf8'));
{
  const app = await open({ host: 'shaper' });
  try {
    const ids = buildSavedDesign(app);
    const saved = captureShaperDoc();
    applyShaperDoc(JSON.parse(JSON.stringify(saved)), app.state); app.prepare.afterRestore(); // the design opened again
    const now = exportsOf(app);
    eq(now.main === FIX.main, true, `4: the saved design's download is byte-identical to origin/main's (${now.main.length} vs ${FIX.main.length} bytes)`);
    eq([now.files.length, now.files.every((f, i) => f === FIX.files[i])], [FIX.files.length, true], `4: its ${FIX.files.length} split files byte-identical (Split into files is kept and honoured)`);
    const t = (n) => opById(ids[n]);
    eq(['contour-drawn-outside', 'contour-drawn-online', 'contour-drawn-inside', 'contour-off'].map((n) => t(n).type), ['exterior', 'online', 'interior', 'contour'], '4: the drawn Contours are now Outside / On line / Inside (their ids kept); the relief Contour stays');
    eq([t('contour-drawn-outside').settings.cutOffset, t('contour-drawn-outside').settings.cutDepth, 'stepDepth' in t('contour-drawn-outside').settings, 'wallSide' in t('contour-drawn-outside').settings], [0.3, 5, false, false], '4: its depth and offset kept, the Contour\'s own fields dropped');
    eq(['rough-nested', 'rough-terraces'].map((n) => 'boundaryTool' in t(n).settings), [false, false], '4: the Roughings\' boundary rules folded into their offsets');
    ok(Math.abs(t('rough-nested').settings.boundaryOffset - (1 + (0.25 - 1.25) * 3.175)) < 1e-9, `4: Inside, offset 1, a 3.175 mm bit -> offset 1 - 3.175 = ${t('rough-nested').settings.boundaryOffset}`);
    eq([t('rough-nested').settings.roughLayout, t('rough-nested').settings.roughOrder, t('rough-nested').settings.smoothing, t('rough-terraces').settings.minTerraceWidth, t('contour-off').settings.adaptiveHeights, t('pocket-raster').settings.rasterAngle, t('online-offset').settings.cutOffset],
      ['nested', 'deepest', 0.2, 3, false, 30, 0.5], '4: every other removed value is kept as stored (it cuts as it did)');
    const again = captureShaperDoc();
    applyShaperDoc(JSON.parse(JSON.stringify(again)), app.state); app.prepare.afterRestore();
    eq(JSON.stringify(captureShaperDoc().operations), JSON.stringify(again.operations), '4: opened once more: nothing changes (the fix is made once)');
    eq(SAVED_OPS.length, storeOps().length, '4: (every saved operation there)');
  } finally { await app.close(); }
}

// ── 1-3: the cards ──
function rect(st, n, x0, y0, x1, y1) {
  [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].forEach(([x, y], i) => st.joints.set(`${n}j${i}`, { x, y, sketchId: 'sketch-1' }));
  for (let i = 0; i < 4; i++) st.shapes.push({ id: `${n}s${i}`, type: 'line', joints: [`${n}j${i}`, `${n}j${(i + 1) % 4}`], sketchId: 'sketch-1' });
}
const app = await open({ host: 'shaper' });
try {
  const st = app.state, doc = app.document, q = (s) => doc.querySelector(s);
  app.modes.showMode('prepare');
  eq(app.stl.insertFile(M_dome(), 'dome.stl').ok, true, 'setup: the dome');
  app.modes.showMode('design');
  rect(st, 'A', 100, 0, 140, 40); rect(st, 'B', 160, 0, 200, 40);
  st.saveState('draw');
  app.modes.showMode('prepare');
  const pv = () => app.prepare.view();
  const loops = findLoops(st), K = Object.fromEntries(['A', 'B'].map((n) => [n, keyOf('loop', loops.find((l) => l.edges.includes(`${n}s0`)).id)]));
  const sel = (key) => { const i = key.indexOf(':'); pv().setSelection([{ kind: key.slice(0, i), id: key.slice(i + 1) }]); };
  const notice = () => (q('#prepare-notice').hidden ? null : q('#prepare-notice').textContent);
  // a row of the open card: 'absent' (not in the card), 'none' (not shown here), 'greyed', 'live'
  const rowState = (name) => { const r = q(`#prepare-panel .cut-row[data-row="${name}"], #prepare-panel .cut-row[data-param="${name}"]`); return !r ? 'absent' : r.style.display === 'none' ? 'none' : 'off' in r.dataset ? 'greyed' : 'live'; };
  const label = (name) => q(`#prepare-panel .cut-row[data-row="${name}"] .cut-field-label`).textContent;
  eq(GONE.map(rowState), GONE.map(() => 'absent'), '1: the removed rows are in no card: ' + GONE.join(', '));
  for (const id of ['roughing', 'contour', 'online', 'pocket']) ok(!CUT_TYPES.find((x) => x.id === id).params.some((p) => ['roughLayout', 'roughOrder', 'minTerraceWidth', 'smoothing', 'boundaryTool', 'rasterAngle'].includes(p)), `1: ${id} declares none of the removed rows (CUT_TYPES params)`);

  // the relief Roughing: no Layout / Order / Min width / Smoothing / Tool / Split rows; the boundary offset is "Clear around part"
  const rough = addOnRelief(app);
  app.prepare.edit(rough.id);
  eq([rowState('boundary'), rowState('boundaryOffset'), label('boundaryOffset'), rowState('adaptiveSteps'), rowState('stepDeviation')], ['live', 'live', 'Clear around part', 'none', 'none'], '1: the relief Roughing: Boundary, Clear around part (the Tool rule merged in); no Adaptive stepping rows (a part with levels)');
  { const i = q('#prepare-panel .cut-stock-sides'); i.value = '2'; i.dispatchEvent(new app.window.Event('change')); } // a Roughing's allowance typed in its card (it used to be the next Pocket's too; TASK 1154: its Stock to leave: sides)
  app.prepare.ok();
  // the relief Contour: Adaptive heights on (a new one), its box kept (owner); its Leftover row renamed; no Walls row
  const contour = addOnRelief(app, 'contour');
  eq(opById(contour.id).settings.adaptiveHeights, false, '2: a new Contour starts with Adaptive heights off');
  app.prepare.edit(contour.id);
  eq([rowState('adaptiveHeights'), rowState('leftover'), label('leftover'), rowState('stepDepth'), rowState('walls')], ['live', 'live', 'Ridge between passes', 'live', 'none'], '1: the relief Contour: its Adaptive heights box (kept), "Ridge between passes" (was Leftover), the Step depth live (TASK 1154: the widest spacing), no Walls row');
  app.prepare.ok();
  // a Roughing on a DRAWN shape: no Adaptive stepping / Resolution rows
  sel(K.A); app.prepare.addOperation('roughing'); pickOpen(app);
  eq([rowState('adaptiveSteps'), rowState('stepDeviation'), rowState('stepDepth')], ['none', 'none', 'live'], '1: a Roughing on a drawn shape: its Step depth, no Adaptive stepping / Resolution rows');
  app.prepare.cancel();
  // On line: no Offset row; a new one's offset 0
  sel(K.B); app.prepare.addOperation('online'); pickOpen(app);
  eq([rowState('cutOffset'), pv().activeOp().settings.cutOffset || 0], ['none', 0], '1-2: On line: no Offset row; its offset 0');
  app.prepare.ok();
  // Pocket: Spiral: Stepover + Loop; no Finish allowance / Raster angle rows; the fixed allowance (the unit's default, NOT the Roughing's 2 mm) and Auto
  sel(K.A); app.prepare.addOperation('pocket'); pickOpen(app);
  app.press(q('#prepare-panel .cut-clear-trigger')); app.press(q('#prepare-panel .cut-clear-opt[data-clearing="raster"]')); // the card's Clearing menu
  eq([rowState('stepover'), rowState('loop'), rowState('finishAllowance'), rowState('rasterAngle')], ['live', 'live', 'absent', 'absent'], '1: a Raster pocket: Stepover, Loop; no Finish allowance row (TASK 1154: in no card now: on a Roughing it is Stock to leave), no Raster angle row');
  const ps = pv().activeOp().settings;
  eq([ps.finishAllowance, ps.rasterAngle], [allowanceDefault('mm'), 'auto'], `2: its Finish allowance fixed at the unit's default (${allowanceDefault('mm')} mm: not the Roughing's 2 mm) and its Raster angle Auto`);
  app.prepare.ok();
  // 3. a Contour of a drawn shape: refused, nothing made
  const n0 = storeOps().length;
  sel(K.B); app.prepare.addOperation('contour');
  eq([storeOps().length, notice()], [n0, 'A Contour finishes a 3D part (a relief or a sloped shape): for a drawn shape use Inside, On line or Outside'], '3: a Contour of a drawn square: nothing made, the notice says why');
  ok(hintLabel('cutType:contour') === 'Contour', '3: (the Contour button stays: for a relief)');
} finally { await app.close(); }
function M_dome() { return MESH.binaryStl(MESH.dome(20, 16, 48)); }
console.log(`cards-settings-1153-node: ${checks} checks passed`);
