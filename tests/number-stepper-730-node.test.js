// tests/number-stepper-730-node.test.js — TASK 730: the − / + stepper of Shaper's numeric fields (apps/shaper/src/number-stepper.js, ONE widget).
//  1. the step rule (nextValue): a clean multiple of the step in the pressed direction, clamped to min / max, an unset field lands on one step.
//  2. the real cut card (Stepped pocket on the R3 floor fillet, so every stepped row exists): Depth / Offset / Bit diameter / Step depth / Resolution each change by
//     their declared step per press (mm and inches), clamp at their min, ONE undo step per applied press, press-and-hold repeats, a press at the min adds no step,
//     typing still works, and a press steps the record's exact value (not the rounded text).
import assert from 'node:assert';
import fs from 'node:fs';
import { mock } from 'node:test';
import { open } from './helpers/node-app.js';
import { worldToScreen } from '#ui/coords.js';
import SettingsManager from '#core/settings-manager.js';

import { importFusionSelection } from '../apps/shaper/src/fusion-import.js';
import { fileImportedOps } from './fusion-op-1086.js'; // TASK 1086: a Fusion selection comes in with no operation
import { nextValue, stepIn, HOLD_DELAY_MS, HOLD_REPEAT_MS } from '../apps/shaper/src/number-stepper.js';
import { V2_PLAN } from './helpers/plan-v2.js'; // TASK S1: the test's v2 document of the plan, loaded through applyShaperDoc
import { clickOpen, editStep, remakeAs } from './helpers/prepare-open.js'; // TASK S2: a change of the open operation = its own step

let checks = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };
const near = (a, b, m) => { assert.ok(Math.abs(a - b) < 1e-6, `${m}: ${a} vs ${b}`); checks++; };

// ── 1. the rule ──
eq(nextValue(6.3, 1, 0.5), 6.5, '6.3 + 0.5 lands on 6.5 (the next multiple)');
eq(nextValue(6.3, -1, 0.5), 6, '6.3 - 0.5 lands on 6.0');
eq(nextValue(6.5, 1, 0.5), 7, 'on a multiple: one step');
eq(nextValue(6.5, -1, 0.5), 6, 'on a multiple: one step down');
eq(nextValue(0.1 + 0.2, 1, 0.1), 0.4, 'float noise (0.30000000000000004) is a multiple');
eq(nextValue(0.5, -1, 0.5, 0), 0, 'down to the min');
eq(nextValue(0.2, -1, 0.5, 0.1), 0.1, 'below the min clamps to the min');
eq(nextValue(null, 1, 0.5, 0), 0.5, 'unset + lands on one step');
eq(nextValue(null, -1, 0.5, 0), 0.5, 'unset - lands on one step too');
eq(nextValue(-0.1, -1, 0.25), -0.25, 'a field without a min goes negative (the offset)');
eq(nextValue(9, 1, 0.5, 0, 9.2), 9.2, 'a max clamps');
eq([stepIn({ step: { mm: 0.5, in: 1 / 32 } }, 'mm'), stepIn({ step: { mm: 0.5, in: 1 / 32 } }, 'in')], [0.5, 1 / 32], 'step per document unit (TASK 1120: mm | in)');

// ── 2. the card ──
SettingsManager.set('DOC_UNIT', 'mm');
V2_PLAN.clear();
const FIX = new URL('./fixtures/sa7-slope/', import.meta.url);
const app = await open({ host: 'shaper' });
try {
  app.modes.showMode('prepare');
  const doc = app.document, q = (s) => doc.querySelector(s), st = app.state;
  const pc = doc.getElementById('prepare-canvas');
  const pressElRaw = (s) => { const e = q(s); assert(e, s + ' not found'); app.press(e); };
  const pressEl = (s) => editStep(app, () => pressElRaw(s)); // TASK S2: a change of the open operation = its own step (tests/helpers/prepare-open.js)
  importFusionSelection(JSON.parse(fs.readFileSync(new URL('03-pocket-floor-fillet.json', FIX), 'utf8')), { controller: app.controller, prepare: app.prepare }); fileImportedOps(app.state); // TASK 1086: the operations the import filed before (tests/fusion-op-1086.js)
  const p = worldToScreen(pc, { x: 60, y: -40 }); clickOpen(app, () => app.click(Math.round(p.x), Math.round(p.y), { target: pc })); // TASK S2: the imported Pocket opened
  const remake = (type) => editStep(app, () => remakeAs(app, type)); // TASK 1105: no type menu in the card: the operation deleted and one of `type` made of its shape (tests/helpers/prepare-open.js)
  remake('roughing'); // its shape as a Roughing
  const rec = () => [...V2_PLAN.values()].find((r) => r.cutType === 'roughing' || r.cutType === 'pocket'); // (TASK S2: a Pocket for the Depth presses)
  const hist = () => st.history.length;
  const row = (name) => `.cut-row[data-${name.startsWith('cut') || name === 'toolDia' ? 'param' : 'row'}="${name}"]`;
  const step = (name, d) => pressEl(`${row(name)} .cut-step[data-d="${d}"]`);
  const typedRaw = (cls, v) => { const i = q(cls); i.value = v; i.dispatchEvent(new app.window.Event('change')); };
  const typed = (cls, v) => editStep(app, () => typedRaw(cls, v)); // TASK S2: a change of the open operation = its own step (tests/helpers/prepare-open.js)
  eq([...doc.querySelectorAll('.cut-card .cut-step')].map((b) => b.getAttribute('aria-label')),
    ['Decrease depth', 'Increase depth', 'Decrease top', 'Increase top',
      'Decrease step depth', 'Increase step depth', 'Decrease stock to leave on the sides', 'Increase stock to leave on the sides', 'Decrease stock to leave on the floor', 'Increase stock to leave on the floor', /* TASK 1172 (owner ruling): Step depth, Stock to leave: sides, floor are the Passes tab's FIRST rows (the HTML order: after the Heights rows) */
      'Decrease stepover', 'Increase stepover', /* TASK 1154: no Floor / Finish allowance rows (Stock to leave, at the end) */ 'Decrease boundary offset', 'Increase boundary offset', // TASK 745: the programmed pocket's rows (hidden for a stepped type); TASK 1153: no Min terrace width, Smoothing or Raster angle rows
      'Decrease resolution', 'Increase resolution',
      'Decrease tab count', 'Increase tab count', 'Decrease tab width', 'Increase tab width', 'Decrease thickness', 'Increase thickness', // TASK 742: the Hold part rows (hidden for a stepped type)
      'Decrease column diameter', 'Increase column diameter', 'Decrease rib width', 'Increase rib width', 'Decrease spacing x', 'Increase spacing x', 'Decrease spacing y', 'Increase spacing y', 'Decrease grid x', 'Increase grid x', 'Decrease grid y', 'Increase grid y', // TASK 1122: a Roughing's Supports rows (hidden for any other type)
      'Decrease offset', 'Increase offset', 'Decrease minimum step', 'Increase minimum step' /* TASK 1154 */, 'Decrease leftover', 'Increase leftover' /* TASK 1124 */, 'Decrease ignore stock less than', 'Increase ignore stock less than' /* TASK 1154 */], // TASK 1111: no bit diameter row (the bit is picked from My bits); TASK 1153: the Step depth and the Leftover under the Tool row
    'a − / + pair on depth, step depth, resolution, the Hold part rows and offset');

  // depth: unset -> 0.5; ONE undo step per press; - at 0 clamps. TASK S2: on a flat type (a Roughing's Depth emptied is From model, not unset): the operation made a
  // Pocket for these presses, then a Roughing again
  remake('pocket');
  typed('.cut-depth', ''); // a stepped pocket arrives with its slope's depth: clear it to unset
  eq(rec().cutDepth, 'unset', 'depth cleared');
  let h0 = hist();
  step('cutDepth', 1);
  eq([rec().cutDepth, hist()], [0.5, h0 + 1], 'depth: unset + -> 0.5 mm, ONE undo step');
  step('cutDepth', 1); step('cutDepth', 1);
  near(rec().cutDepth, 1.5, 'depth + twice -> 1.5');
  app.undo(); near(rec().cutDepth, 1, 'one undo = one press');
  eq(q('.cut-depth').value, '1', 'the field shows it (trailing zeros dropped by default)');
  step('cutDepth', -1); step('cutDepth', -1);
  eq(rec().cutDepth, 0, 'depth - clamps at 0');
  h0 = hist(); step('cutDepth', -1);
  eq(hist(), h0, 'a press at the min changes nothing and adds no undo step');
  typed('.cut-depth', '6.3'); step('cutDepth', 1);
  near(rec().cutDepth, 6.5, 'typed 6.3 then + -> 6.5');
  typed('.cut-depth', '6.3'); step('cutDepth', -1);
  near(rec().cutDepth, 6, 'typed 6.3 then - -> 6.0');
  remake('roughing'); // (TASK S2: back to a Roughing; TASK 1105: a new one)

  step('cutOffset', 1); near(rec().cutOffset, 0.25, 'offset + -> 0.25');
  step('cutOffset', -1); step('cutOffset', -1); near(rec().cutOffset, -0.25, 'offset goes negative (as typing does)');
  step('stepDepth', 1); near(rec().stepDepth, 1.5, 'step depth 1 + -> 1.5');
  typed('.cut-step-depth', '0.3'); step('stepDepth', -1); near(rec().stepDepth, 0.3, 'step depth 0.3 - 0.5 would be 0: stays (no minimum)');
  const cb = q('.cut-adaptive'); editStep(app, () => { cb.checked = true; cb.dispatchEvent(new app.window.Event('change')); }); // TASK S2: its own step
  step('stepDeviation', 1); near(rec().stepDeviation, 0.3, 'resolution 0.25 + -> 0.3');
  typed('.cut-step-deviation', '0.02'); step('stepDeviation', -1); near(rec().stepDeviation, 0.02, 'resolution 0.02 - 0.05 would be 0: stays (no minimum)');

  // press-and-hold: pointerdown (no pointerup) steps once, then repeats after the delay, one step each. TASK 892: on a FAKE clock (node:test mock.timers: the
  // setTimeout / setInterval the stepper reads), so the count of repeats is exact whatever the machine's load (on real time a loaded machine ran 3 steps)
  typed('.cut-depth', '1');
  const down = q(`${row('cutDepth')} .cut-step[data-d="1"]`);
  const before = rec().cutDepth; h0 = hist();
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  try {
    down.dispatchEvent(new app.window.PointerEvent('pointerdown', { bubbles: true, button: 0, isPrimary: true, pointerType: 'mouse' }));
    near(rec().cutDepth, before + 0.5, 'hold: the press steps at once');
    mock.timers.tick(HOLD_DELAY_MS); // the delay: the repeat starts (a timer a callback sets is run by a LATER tick: one tick per period)
    near(rec().cutDepth, before + 0.5, 'hold: no repeat yet at the end of the delay');
    for (let k = 1; k <= 4; k++) { mock.timers.tick(HOLD_REPEAT_MS); near(rec().cutDepth, before + 0.5 * (1 + k), `hold: repeat ${k}, one step`); }
    mock.timers.tick(40); // less than a 5th period
    doc.dispatchEvent(new app.window.PointerEvent('pointerup', { bubbles: true, button: 0 }));
    const after = rec().cutDepth, n = Math.round((after - before) / 0.5);
    eq(n, 5, 'hold repeated: the press, then one step per repeat period after the delay (4): ' + n + ' steps');
    near(after, before + 0.5 * n, 'each repeat is one step of 0.5');
    eq(hist() - h0, 1, 'TASK S2: the whole hold, in the open operation: ONE undo step (its edit session)');
    mock.timers.tick(3 * HOLD_REPEAT_MS);
    eq(rec().cutDepth, after, 'releasing stops the repeat');
  } finally { mock.timers.reset(); }

  // inches: depth 1/32, offset 1/64, resolution 0.002 (TASK 1111: no bit diameter field) (the display follows the document unit)
  SettingsManager.set('DOC_UNIT', 'in');
  typed('.cut-depth', '0.25');
  step('cutDepth', 1); near(rec().cutDepth, (0.25 + 1 / 32) * 25.4, 'inches: depth + 1/32 in');
  typed('.cut-offset', '0'); step('cutOffset', 1); near(rec().cutOffset, 25.4 / 64, 'inches: offset + 1/64 in');
  typed('.cut-step-deviation', '0.01'); step('stepDeviation', 1); near(rec().stepDeviation, 0.012 * 25.4, 'inches: resolution + 0.002 in');
  SettingsManager.set('DOC_UNIT', 'mm');
} finally { await app.close(); }
console.log(`number-stepper-730-node: ok (${checks} checks)`);
