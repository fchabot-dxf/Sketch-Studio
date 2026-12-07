// tests/bit-step-1104-node.test.js — TASK 1104 (owner 2026-12-03: "For roughing it should be using a bit's default"): every bit of My bits has an optional STEP
// DEPTH (`stepDepth`, base mm, shown in the bit's unit as its cutting length); EMPTY = the bit's diameter (a tapered bit: its tip), the Origin's own AutoPass rule
// (docs/ORIGIN-MANUAL.md: Pass Depth defaults to the bit diameter). Picking a bit in a ROUGHING's Bit menu also sets its Step depth to that (tool-table.js
// bitPickFields: the one rule), in the same undo step; the user can type another after. A Contour, the card's Update and My bits' Update never
// touch an operation's Step depth (it is a STARTING value, not part of the operation's copy of its bit: bitCopyState ignores it).
//  1. the model: normalizeBit keeps it (and drops an empty one), validateBit refuses 0 / negative / not a number, a stored table without it reads as empty,
//     bitStepDepth (with / without, end mill, ball nose, tapered bits, V-bit, bowl), bitPickFields (Roughing only), bitCopyState ignores it.
//  2. the node page (tests/helpers/node-app.js) with the real cut card and My bits window: a dome's Roughing and Contour; the picks; Undo / Redo; a typed step
//     after a pick; (TASK 1111: no Custom); the card's Update and the window's Update leave the step alone; a save that changes only the step depth asks nothing.
// TASK 1112 adapted: the diameter edits are on the user's OWN bit "1/4 in slow" (a default bit's diameter is fixed now); a default bit's step depth is still saved.
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import { elOf, listRow } from './helpers/bit-menu.js'; // TASK 1148
import * as M from './helpers/stl-mesh.js';
import SettingsManager, { createSettingsManager } from '#core/settings-manager.js';
import { parse as parseUnit } from '#core/units.js';
import { DEFAULT_BITS, saveBits, loadBits, normalizeBit, validateBit, recordFieldsOf, bitCopyState, bitStepDepth, bitPickFields, duplicateBit, BIT_RECORD_FIELDS, TOOL_TABLE_KEY } from '../apps/shaper/src/tool-table.js';
import { createToolTableWindow } from '../apps/shaper/src/tool-table-window.js';
import { hintLabel, hintText } from '../apps/shaper/src/param-hints.js';
import { storeOps } from '../apps/shaper/src/operations-store.js';
import { addOnRelief } from './relief-op-1078.js';
import { RELIEF_ROUGH } from '#core/stepped-cut.js'; // TASK 1124: a relief's Roughing step

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
const t0 = Date.now();
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
SettingsManager.set('LENGTH_PRECISION', null);
const IN = (t) => parseUnit(t, 'in');
const memStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

// ── 1. the model ──
{
  const em = normalizeBit({ id: 'em', name: '1/8 upcut', type: 'endmill', unit: 'in', diameter: IN('1/8') });
  const emStep = normalizeBit({ ...em, id: 'em2', name: '1/8 slow', stepDepth: IN('1/16') });
  const bn = normalizeBit({ id: 'bn', name: '1/4 ball', type: 'ballnose', unit: 'in', diameter: IN('1/4') });
  const tb = normalizeBit({ id: 'tb', name: 'TBN', type: 'taperball', unit: 'mm', tipDiameter: 1, taperAngle: 3.5, shankDiameter: 6.35 });
  const tf = normalizeBit({ id: 'tf', name: 'TEM', type: 'taperflat', unit: 'mm', tipDiameter: 0.8, taperAngle: 5, shankDiameter: 6, stepDepth: 0.5 });
  const vb = normalizeBit({ id: 'vb', name: 'V 60', type: 'vbit', unit: 'in', diameter: IN('1/2'), angle: 60, tipWidth: IN('0.01') });
  const bw = normalizeBit({ id: 'bw', name: 'Bowl', type: 'bowl', unit: 'in', diameter: IN('1/2'), cornerRadius: IN('1/8'), stepDepth: 3 });
  eq(emStep.stepDepth, IN('1/16'), 'normalizeBit keeps the step depth (base mm, exact)');
  ok(!('stepDepth' in em), 'no step depth given: none kept (empty)');
  ok(!('stepDepth' in normalizeBit({ ...em, stepDepth: '' })) && !('stepDepth' in normalizeBit({ ...em, stepDepth: null })), 'an emptied step depth: none kept');
  eq(normalizeBit({ ...em, stepDepth: '2.5' }).stepDepth, 2.5, 'a number as text: the number');
  eq(validateBit(emStep), [], 'a step depth > 0: valid');
  eq(validateBit(em), [], 'no step depth: valid (empty = the diameter)');
  for (const bad of [0, -1, NaN]) eq(validateBit({ ...em, stepDepth: bad }), ['The step depth must be more than 0 (or empty).'], `step depth ${bad}: refused`);
  eq(duplicateBit(emStep, [emStep]).stepDepth, IN('1/16'), 'Duplicate keeps the step depth');
  // the starting value: the bit's own, else its diameter (a tapered bit: its tip)
  eq([bitStepDepth(em), bitStepDepth(emStep), bitStepDepth(bn), bitStepDepth(tb), bitStepDepth(tf), bitStepDepth(vb), bitStepDepth(bw)],
    [IN('1/8'), IN('1/16'), IN('1/4'), 1, 0.5, IN('1/2'), 3], 'bitStepDepth: end mill = its diameter; its own when set; ball nose = its diameter; tapered = its tip; V-bit = its diameter; bowl = its own');
  // bitPickFields: a Roughing takes the step depth with the copy; any other type only the copy
  eq(bitPickFields(em, 'roughing'), { ...recordFieldsOf(em), stepDepth: IN('1/8') }, 'a Roughing pick: the copy + the step depth (its diameter)');
  eq(bitPickFields(tb, 'roughing').stepDepth, 1, 'a Roughing pick of a tapered ball nose: its tip diameter');
  eq(bitPickFields(emStep, 'roughing').stepDepth, IN('1/16'), 'a Roughing pick of a bit with a step depth: that');
  for (const type of ['contour', 'pocket', 'outside', 'inside', 'online', 'stock', null]) eq(bitPickFields(emStep, type), recordFieldsOf(emStep), `a ${type} pick: the copy only (its step depth untouched)`);
  ok(!BIT_RECORD_FIELDS.includes('stepDepth') && !('stepDepth' in recordFieldsOf(emStep)), 'the step depth is not part of the operation\'s copy of its bit');
  // bitCopyState ignores it: a bit whose step depth changed is still the same copy
  const rec = { cutType: 'roughing', stepDepth: 1, ...recordFieldsOf(em) };
  eq(bitCopyState(rec, [normalizeBit({ ...em, stepDepth: 2 })]), 'same', 'the step depth set in My bits after the pick: the copy is the same');
  eq(bitCopyState({ ...rec, stepDepth: 7 }, [em]), 'same', 'the operation\'s own step depth: not compared');
  // a stored table without the field reads as empty (= the diameter); with it, kept
  const settings = createSettingsManager({ storage: memStorage() });
  settings.set(TOOL_TABLE_KEY, { v: 1, bits: [{ id: 'a', name: 'old', type: 'endmill', unit: 'mm', diameter: 6 }, { id: 'b', name: 'new', type: 'endmill', unit: 'mm', diameter: 6, stepDepth: 2 }] }, { persist: 'local' });
  const read = loadBits(settings);
  eq([read[0].stepDepth, bitStepDepth(read[0]), read[1].stepDepth], [undefined, 6, 2], 'stored without a step depth: empty (6 mm = its diameter); with one: kept');
  saveBits(read, settings);
  eq(settings.get(TOOL_TABLE_KEY).bits.map((b) => b.stepDepth), [undefined, 2], 're-saved: the old bit still has none, the other keeps its own');
  eq([hintLabel('ttStepDepth'), typeof hintText('ttStepDepth')], ['Step depth', 'string'], 'the field\'s label and hint (param-hints.js)');
}

// ── 2. the page ──
const app = await open({ host: 'shaper' });
try {
  const doc = app.document, q = (s) => doc.querySelector(s), qa = (s) => [...doc.querySelectorAll(s)];
  const pressEl = (s) => { const e = elOf({ q, qa, press: app.press }, s); assert.ok(e, s + ' not found'); app.press(e); }; // TASK 1148: a bit's row: its type's tab first
  const BITS = [...DEFAULT_BITS.map((b) => ({ ...b })),
    { id: 'slow', name: '1/4 in slow', type: 'endmill', unit: 'in', diameter: IN('1/4'), stepDepth: IN('1/16') },
    { id: 'tbn', name: '1 mm tapered ball nose', type: 'taperball', unit: 'mm', tipDiameter: 1, taperAngle: 3.6, shankDiameter: 6.35 }];
  saveBits(BITS);
  const win = createToolTableWindow({ doc, changedCopies: (id) => app.prepare.changedCopies(id), updateCopies: (id) => app.prepare.updateCopies(id) });
  const W = (s) => win.dialog.querySelector(s), WP = { q: W, qa: (s) => [...win.dialog.querySelectorAll(s)], press: app.press };
  const editBit = (id, change) => {
    if (!win.isOpen()) win.open();
    app.press(listRow(WP, id).querySelector('.tt-edit')); // TASK 1148: through its type's tab
    change();
    W('.tt-save').form.dispatchEvent(new app.window.Event('submit', { cancelable: true, bubbles: true }));
  };
  const setField = (field, v) => () => { const i = W(`#tt-${field}`); i.value = v; i.dispatchEvent(new app.window.Event('change')); };

  const res = app.stl.openFile(M.binaryStl(M.dome(14, 16, 48)), 'dome.stl');
  ok(/relief/.test(res.message), 'the dome opens as a relief: ' + res.message);
  app.modes.showMode('prepare');
  addOnRelief(app, 'roughing', undefined, { bit: false }); addOnRelief(app, 'contour', undefined, { bit: false }); // TASK 1111: no bit picked (the test reads the operations as made)
  const opOf = (type) => storeOps().find((o) => o.type === type);
  const R = opOf('roughing').id, C = opOf('contour').id;
  const rec = (id) => storeOps().find((o) => o.id === id).settings;
  const histLen = () => app.state.history.length;
  const stepShown = () => q('.cut-step-depth').value;
  const r0 = rec(R).stepDepth, c0 = rec(C).stepDepth;
  ok(r0 > 0 && c0 > 0, `the Roughing and the Contour start with their step depth (${r0}, ${c0})`);

  // the table gained step depths: an existing operation is unchanged until a bit is picked
  eq([rec(R).stepDepth, rec(C).stepDepth], [r0, c0], 'existing operations: their step depth unchanged by My bits');

  // a Roughing picks a bit with no step depth: its diameter; the card's field shows it; ONE undo step with the bit
  let h = histLen();
  app.prepare.edit(R); pressEl('.cut-bit-trigger'); pressEl('.cut-bit-opt[data-bit="em-1-8in"]');
  // TASK 1124: the dome is a RELIEF: a Roughing's picked step is no deeper than #core RELIEF_ROUGH (0.5 mm) there (bitStepDepth's own values: tested above)
  eq([rec(R).bitId, rec(R).toolDia, rec(R).stepDepth, stepShown()], ['em-1-8in', IN('1/8'), RELIEF_ROUGH.stepMm, '0.5'], 'Roughing (a relief) + 1/8 in end mill: the step depth = the smaller of its diameter and 0.5 mm, shown in the card');
  app.prepare.ok();
  eq(histLen(), h + 1, 'the pick (bit + step depth): one undo step');
  app.undo();
  eq([rec(R).bitId, rec(R).stepDepth], [undefined, r0], 'Undo: the bit and the step depth back together');
  app.redo();
  eq([rec(R).bitId, rec(R).stepDepth], ['em-1-8in', RELIEF_ROUGH.stepMm], 'Redo: both again');

  // a bit with its own step depth; a tapered bit (its tip); the user types another step after the pick
  app.prepare.edit(R); pressEl('.cut-bit-trigger'); pressEl('.cut-bit-opt[data-bit="slow"]');
  eq([rec(R).toolDia, rec(R).stepDepth, stepShown()], [IN('1/4'), RELIEF_ROUGH.stepMm, '0.5'], 'Roughing (a relief) + a bit with a step depth (1/16 in): the smaller, 0.5 mm (TASK 1124)');
  pressEl('.cut-bit-trigger'); pressEl('.cut-bit-opt[data-bit="tbn"]');
  eq([rec(R).toolDia, rec(R).stepDepth], [1, RELIEF_ROUGH.stepMm], 'Roughing (a relief) + a tapered ball nose: the smaller of its tip diameter and 0.5 mm (TASK 1124)');
  const stepIn = q('.cut-step-depth'); stepIn.value = '2.5'; stepIn.dispatchEvent(new app.window.Event('change'));
  eq([rec(R).bitId, rec(R).stepDepth], ['tbn', 2.5], 'a step depth typed after the pick: kept, the bit stays');
  app.prepare.ok();
  // TASK 1111: no Custom any more (the Tool menu lists My bits only)
  app.prepare.edit(R); pressEl('.cut-bit-trigger'); ok(!q('.cut-bit-custom'), 'TASK 1111: no Custom in the Tool menu'); pressEl('.cut-bit-trigger');
  app.prepare.ok();

  // the Contour: a pick never touches its fine step
  app.prepare.edit(C); pressEl('.cut-bit-trigger'); pressEl('.cut-bit-opt[data-bit="slow"]');
  eq([rec(C).bitId, rec(C).stepDepth], ['slow', c0], 'Contour + a bit with a step depth: its own fine step unchanged');
  app.prepare.ok();

  // the card's Update and My bits' Update: the copy only, never the step depth (TASK 1112: on the user's OWN bit "1/4 in slow": a default bit's diameter is fixed)
  app.prepare.edit(R); pressEl('.cut-bit-trigger'); pressEl('.cut-bit-opt[data-bit="slow"]');
  stepIn.value = '2'; stepIn.dispatchEvent(new app.window.Event('change')); app.prepare.ok();
  eq([rec(R).bitId, rec(R).stepDepth], ['slow', 2], 'the Roughing: 1/4 in slow, step 2 typed');
  editBit('slow', setField('diameter', '3/16'));
  ok(!W('.tt-copies').hidden, 'the diameter changed: My bits asks');
  app.press(W('.tt-copies-keep')); win.close();
  app.prepare.edit(R);
  ok(!q('.cut-bit-changed').hidden, 'the card says Changed in My bits');
  pressEl('.cut-bit-update');
  eq([rec(R).toolDia, rec(R).stepDepth], [IN('3/16'), 2], 'the card\'s Update: the new diameter, the step depth left alone');
  app.prepare.ok();
  editBit('slow', setField('diameter', '1/4'));
  ok(!W('.tt-copies').hidden, 'changed again: My bits asks');
  app.press(W('.tt-copies-update')); win.close();
  eq([rec(R).toolDia, rec(R).stepDepth], [IN('1/4'), 2], 'My bits\' Update: the new diameter, the step depth left alone');

  // a save that changes only the bit's step depth: no question, the operation's copy still the same, its step depth untouched
  editBit('slow', setField('stepdepth', '1/8'));
  ok(W('.tt-copies').hidden, 'only the step depth changed: saved, no question');
  eq([loadBits().find((b) => b.id === 'slow').stepDepth, bitCopyState(rec(R), loadBits()), rec(R).stepDepth], [IN('1/8'), 'same', 2], 'saved in My bits; the operation\'s copy the same, its step depth its own');
  editBit('em-1-8in', setField('stepdepth', '1/32')); // TASK 1112: a default (pre-programmed) bit's step depth stays editable
  ok(W('.tt-copies').hidden && loadBits().find((b) => b.id === 'em-1-8in').stepDepth === IN('1/32'), 'a default bit\'s step depth: saved');
  win.close();
  // the window's field: placeholder = the diameter rule, the tapered bit's = its tip; emptied = none
  win.open(); app.press(listRow(WP, 'em-1-4in').querySelector('.tt-edit'));
  eq([W('label[for="tt-stepdepth"]').textContent, W('#tt-stepdepth').value, W('#tt-stepdepth').placeholder], ['Step depth', '', '= diameter (1/4)'], 'an end mill without one: empty, its placeholder says the diameter');
  app.press(W('.tt-cancel'));
  app.press(listRow(WP, 'tbn').querySelector('.tt-edit'));
  eq([W('#tt-stepdepth').value, W('#tt-stepdepth').placeholder], ['', '= tip diameter (1)'], 'a tapered bit: its placeholder says the tip diameter');
  app.press(W('.tt-cancel'));
  editBit('slow', setField('stepdepth', ''));
  ok(!('stepDepth' in loadBits().find((b) => b.id === 'slow')), 'emptied: the bit has none (its diameter)');
  editBit('slow', setField('stepdepth', '0'));
  eq(W('.tt-refusals').textContent, 'The step depth must be more than 0 (or empty).', 'a step depth of 0: refused under the form');
  app.press(W('.tt-cancel')); win.close();
  // the new step depth is the next pick's
  app.prepare.edit(R); pressEl('.cut-bit-trigger'); pressEl('.cut-bit-opt[data-bit="em-1-8in"]');
  eq(rec(R).stepDepth, Math.min(IN('1/32'), RELIEF_ROUGH.stepMm), "picked again: the bit's step depth now (1/32 in; TASK 1124: on the relief no deeper than 0.5 mm)");
  app.prepare.cancel();
  eq(rec(R).stepDepth, 2, 'Cancel: the step depth as it was');
} finally {
  saveBits(DEFAULT_BITS.map((b) => ({ ...b })));
  await app.close();
}
console.log(`bit-step-1104-node: ok (${checks} checks, ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
