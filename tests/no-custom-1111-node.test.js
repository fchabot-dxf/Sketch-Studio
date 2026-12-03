// tests/no-custom-1111-node.test.js — TASK 1111 (owner rulings 2026-12-03): no Custom bit.
// An operation picks ONLY a My-bits tool ("Tool" dropdown + one describing line); an operation without a My-bits bit makes no toolpath and asks for a tool.
//  1. bitSummary(..., { forCard: true }) describing line: end mill, ball nose, V-bit, tapered bit, bowl bit, cutting length, and absent when name says it all.
//  2. hasBit / needsBit / missingBit / bitCopyState ('none' | 'gone' | 'same' | 'changed') + no CUSTOM_CLEARS / customFields / VBIT_PRESETS / CUTTER_SHAPES.custom.
//  3. Fresh profile (no memory): new Roughing / Contour / 2D Pocket start with NO bit, ask "Choose a tool", make no paths / Review / export; picking a bit remembers it per kind (Roughing / Contour / 2D); deleted remembered bit -> starts with no bit; Duplicate copies the bit; task 1104 bit step depth applies on Roughing.
//  4. Old document with a Custom operation (stored without bitId): opens broken (no paths in Prepare, nothing in 3D Review / export, named in exportTickLine, "Choose a tool" in Operations row with warning mark and card opened on Tool tab, stored values kept); picking a bit makes it whole in ONE undo step; Undo restores broken state + stored values.
//  5. Deleted-bit operation: still works (paths, Review, export), shows "(not in My bits)" and is NOT broken.
//  6. Tool menu has NO Custom, card has NO diameter presets / shape picker / diameter field, row is labelled "Tool" (label, hintLabel, aria-label), tab stays "tool".
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import * as M from './helpers/stl-mesh.js';
import SettingsManager from '#core/settings-manager.js';
import { parse as parseUnit } from '#core/units.js';
import { findLoops } from '#core/loop-finder.js';
import * as shaperMod from '../apps/shaper/src/shaper.js';
import * as toolTableMod from '../apps/shaper/src/tool-table.js';
import { hintLabel, hintText, PARAM_HINTS } from '../apps/shaper/src/param-hints.js';
import { hintFor } from '../apps/shaper/src/hint.js';
import { storeOps, insertOp, takeSeq } from '../apps/shaper/src/operations-store.js';
import { keyOf, planEntries, planReliefItems, pathsOf, pathsCtx } from '../apps/shaper/src/cut-plan.js';
import { describeOperations } from '../apps/shaper/src/operations.js';
import { exportFileOf, exportTickLine } from '../apps/shaper/src/export-payload.js';
import { captureShaperDoc, applyShaperDoc } from '../apps/shaper/src/shaper-doc.js';
import { addOnRelief } from './relief-op-1078.js';

const { DEFAULT_BITS, saveBits, loadBits, recordFieldsOf, bitCopyState, bitSummary, hasBit, needsBit, missingBit, clearLastBits } = toolTableMod;
const { CUTTER_SHAPES } = shaperMod;

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
const t0 = Date.now();
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
SettingsManager.set('LENGTH_PRECISION', null);
const IN = (t) => parseUnit(t, 'in');

// ── 1. Dead Custom exports removed & describing line (bitSummary forCard) ──
{
  ok(!('CUSTOM_CLEARS' in toolTableMod), 'CUSTOM_CLEARS removed from tool-table.js');
  ok(!('customFields' in toolTableMod), 'customFields removed from tool-table.js');
  ok(!('VBIT_PRESETS' in shaperMod), 'VBIT_PRESETS removed from shaper.js');
  ok(CUTTER_SHAPES.every((s) => !('custom' in s)), 'CUTTER_SHAPES has no custom flag');
  ok(!('bitCustom' in PARAM_HINTS) && !('toolDia' in PARAM_HINTS) && !('cutterShape' in PARAM_HINTS), 'dead Custom/toolDia/cutterShape hints removed from param-hints.js');
  eq(hintLabel('toolBit'), 'Tool', 'toolBit hint label is "Tool"');
  eq(hintLabel('bitMissing'), 'Choose a tool', 'bitMissing hint label is "Choose a tool"');
  ok(!/Custom/i.test(hintText('toolBit')), 'toolBit hint does not mention Custom');
  ok(/Tool row/.test(hintText('toolTable')), 'toolTable hint names the Tool row');

  // hasBit / needsBit / missingBit / bitCopyState
  ok(needsBit('pocket') && needsBit('roughing') && needsBit('contour') && needsBit('exterior') && needsBit('interior') && needsBit('online'), 'cutting types need a bit');
  ok(!needsBit('stock') && !needsBit('guide'), 'Stock and Guide do not need a bit');
  ok(!hasBit({ cutType: 'pocket', toolDia: 3.175 }) && missingBit({ cutType: 'pocket', toolDia: 3.175 }), 'record without bitId is missing a bit');
  ok(!missingBit({ cutType: 'guide', toolDia: 3.175 }) && !missingBit({ cutType: 'stock' }), 'Guide and Stock are never missing a bit');
  ok(hasBit({ cutType: 'pocket', bitId: 'em-1-8in' }) && !missingBit({ cutType: 'pocket', bitId: 'em-1-8in' }), 'record with bitId has a bit');
  eq(bitCopyState({ cutType: 'pocket', toolDia: 3.175 }, DEFAULT_BITS), 'none', 'bitCopyState without bitId is "none"');

  // Describing line: only what the name does not already say
  eq(bitSummary({ id: 'a', name: '1/8 in end mill', type: 'endmill', unit: 'in', diameter: IN('1/8') }, { forCard: true }), '', 'end mill whose name says it all: empty');
  eq(bitSummary({ id: 'b', name: '1/8 upcut', type: 'endmill', unit: 'in', diameter: IN('1/8'), cutLength: IN('1/2') }, { forCard: true }), 'End mill · cuts 1/2 in deep', 'end mill: name says diameter only -> type + cutting length');
  eq(bitSummary({ id: 'c', name: 'My finisher', type: 'ballnose', unit: 'mm', diameter: 3.175, cutLength: 12.7 }, { forCard: true }), 'Ball nose · Ø 3.175 mm · cuts 12.7 mm deep', 'ball nose with custom name: type + diameter + cutting length');
  eq(bitSummary({ id: 'd', name: '1/4 in 60° V-bit', type: 'vbit', unit: 'in', diameter: IN('1/4'), angle: 60, tipWidth: IN('0.005') }, { forCard: true }), 'tip 0.005 in', 'V-bit whose name says diameter, angle, type: only tip width');
  eq(bitSummary({ id: 'e', name: 'Engraver', type: 'vbit', unit: 'in', diameter: IN('1/4'), angle: 60, tipWidth: IN('0.005') }, { forCard: true }), 'V-bit · Ø 1/4 in · 60° · tip 0.005 in', 'V-bit with custom name: type + diameter + angle + tip width');
  eq(bitSummary({ id: 'f', name: '1/16 in 3.6° tapered ball nose', type: 'taperball', unit: 'in', tipDiameter: IN('1/16'), taperAngle: 3.6, shankDiameter: IN('1/4') }, { forCard: true }), 'shank 1/4 in', 'tapered bit whose name says tip, taper, type: only shank');
  eq(bitSummary({ id: 'g', name: 'Carver', type: 'taperball', unit: 'mm', tipDiameter: 1, taperAngle: 3.6, shankDiameter: 6 }, { forCard: true }), 'Tapered ball nose · tip 1 mm · 3.6° per side · shank 6 mm', 'tapered bit with custom name: type + tip + taper per side + shank');
  eq(bitSummary({ id: 'h', name: '1/4 in bowl bit, 1/16 in corner', type: 'bowl', unit: 'in', diameter: IN('1/4'), cornerRadius: IN('1/16') }, { forCard: true }), '', 'bowl bit whose name says it all: empty');
  eq(bitSummary({ id: 'i', name: 'Tray bit', type: 'bowl', unit: 'in', diameter: IN('1/4'), cornerRadius: IN('1/16') }, { forCard: true }), 'Bowl bit · Ø 1/4 in · R 1/16 in', 'bowl bit with custom name: type + diameter + bowl radius');
  eq(bitSummary({ id: 'j', name: '1/4 in end mill', type: 'endmill', unit: 'in', diameter: IN('1/4'), cutLength: IN('1/4') }, { forCard: true }), 'cuts 1/4 in deep', 'equal cutLength still shown when name mentions size once for diameter');
  eq(bitSummary({ id: 'k', name: '1 mm 3.6° tapered ball nose, 6 mm shank', type: 'taperball', unit: 'mm', tipDiameter: 1, taperAngle: 3.6, shankDiameter: 6 }, { forCard: true }), '', 'tapered bit whose name includes shank too: empty');
}

// ── 2. Full app tests (fresh profile, memory, broken Custom doc, deleted bit, UI) ──
const app = await open({ host: 'shaper' });
try {
  clearLastBits();
  const doc = app.document, q = (s) => doc.querySelector(s), qa = (s) => [...doc.querySelectorAll(s)];
  const pressEl = (s) => { const e = q(s); assert.ok(e, s + ' not found'); app.press(e); };
  const BITS = [
    ...DEFAULT_BITS.map((b) => ({ ...b })),
    { id: 'bn-finisher', name: 'My finisher', type: 'ballnose', unit: 'mm', diameter: 3.175, cutLength: 12.7 },
    { id: 'vb-60', name: 'Engraver', type: 'vbit', unit: 'in', diameter: IN('1/4'), angle: 60, tipWidth: IN('0.005') },
    { id: 'tbn-1', name: 'Carver', type: 'taperball', unit: 'mm', tipDiameter: 1, taperAngle: 3.6, shankDiameter: 6 },
    { id: 'em-slow', name: '1/4 in slow', type: 'endmill', unit: 'in', diameter: IN('1/4'), stepDepth: IN('1/16') },
  ];
  saveBits(BITS);

  const res = app.stl.openFile(M.binaryStl(M.dome(14, 16, 48)), 'dome.stl');
  ok(/relief/.test(res.message), 'dome opens as a relief');
  app.modes.showMode('prepare');

  // Fresh profile (no bit memory): new Roughing starts with NO bit and asks
  const reliefKey = keyOf('loop', findLoops(app.state)[0].id);
  app.prepare.view().setSelection([{ kind: 'loop', id: findLoops(app.state)[0].id }]);
  pressEl('#op-type-roughing');
  const R1 = storeOps().find((o) => o.type === 'roughing').id;

  // Card UI checks: no Custom, no presets, no shape picker, no diameter field, labelled "Tool"
  ok(!q('.cut-row[data-param="toolDia"]'), 'no bit diameter row on card');
  ok(!q('.cut-row[data-row="cutterShape"]'), 'no cutter shape row on card');
  ok(!q('.cut-shape-trigger') && !q('.cut-shape-pop'), 'no shape trigger or popover on card');
  ok(!q('.cut-bit'), 'no typed diameter input on card');
  eq(q('.cut-row[data-row="bit"] .cut-field-label').textContent, 'Tool', 'row label is "Tool"');
  eq(q('.cut-bit-trigger').getAttribute('aria-label'), 'Tool', 'trigger aria-label is "Tool"');
  eq(q('.cut-bit-pop').getAttribute('aria-label'), 'Tool', 'listbox aria-label is "Tool"');
  eq(q('.cut-tab[data-tab="tool"]').classList.contains('is-active'), true, 'card opens on the tool tab');
  eq(q('.cut-tool-desc').hidden, false, 'broken op shows describing line');
  eq(q('.cut-tool-desc').textContent, 'Choose a tool', 'broken op shows "Choose a tool" on card');
  pressEl('.cut-bit-trigger');
  ok(!q('.cut-bit-custom'), 'Tool menu has NO Custom option');
  ok(qa('.cut-bit-opt').length === BITS.length && Boolean(q('.cut-bit-edit')), 'Tool menu lists My bits + Edit my bits...');
  pressEl('.cut-bit-trigger'); // close menu
  app.prepare.ok();

  // Broken fresh Roughing: no paths, nothing in Review / export, row asks "Choose a tool"
  eq(planEntries().length, 0, 'broken Roughing produces no planEntries');
  eq(planReliefItems(app.state).length, 0, 'broken Roughing produces no 3D Review items');
  eq(exportFileOf(app.state), null, 'broken Roughing produces no export file');
  {
    const row = app.prepare.opList.inspect().items.find((i) => i.id === R1);
    ok(row && row.missingBit === true && row.sub.includes('Choose a tool'), 'Operations row marks missingBit and says Choose a tool: ' + JSON.stringify(row));
    ok(app.prepare.opList.inspect().items.some((i) => i.heading === 'No tool'), 'heading is "No tool"');
    const line = exportTickLine(describeOperations(app.state));
    ok(line.includes('no tool:') && line.includes('Roughing'), 'exportTickLine names the broken operation: ' + line);
  }

  // Pick a bit on R1 (em-slow with stepDepth 1/16 in) -> remembered for Roughing + task 1104 step depth applies
  app.prepare.edit(R1);
  pressEl('.cut-bit-trigger');
  pressEl('.cut-bit-opt[data-bit="em-slow"]');
  eq(storeOps().find((o) => o.id === R1).settings.stepDepth, IN('1/16'), 'task 1104 bit step depth applies on Roughing pick');
  app.prepare.ok();
  ok(planEntries().length > 0 && planReliefItems(app.state).length > 0 && exportFileOf(app.state) !== null, 'picking a bit makes R1 whole (paths, Review, export)');

  // New Roughing starts with the last picked Roughing bit (em-slow)
  addOnRelief(app, 'roughing');
  const R2 = storeOps().filter((o) => o.type === 'roughing')[1];
  eq([R2.settings.bitId, R2.settings.stepDepth], ['em-slow', IN('1/16')], 'new Roughing starts with last picked Roughing bit + its step depth');

  // New Contour on fresh Contour memory starts with NO bit (no hardcoded 1/8 ball nose!)
  addOnRelief(app, 'contour');
  const C1 = storeOps().find((o) => o.type === 'contour');
  ok(!C1.settings.bitId && missingBit({ cutType: C1.type, ...C1.settings }), 'new Contour with no Contour memory starts with NO bit');

  // Check describing line on card for end mill (name says it all), ball nose, V-bit, tapered bit
  app.prepare.edit(C1.id);
  pressEl('.cut-bit-trigger'); pressEl('.cut-bit-opt[data-bit="em-1-8in"]');
  eq(q('.cut-tool-desc').hidden, true, '1/8 in end mill: name says it all -> describing line absent');
  pressEl('.cut-bit-trigger'); pressEl('.cut-bit-opt[data-bit="bn-finisher"]');
  eq([q('.cut-tool-desc').hidden, q('.cut-tool-desc').textContent, q('.cut-tool-desc').title, hintFor(q('.cut-tool-desc'))],
    [false, 'Ball nose · Ø 3.175 mm · cuts 12.7 mm deep', 'Ball nose · Ø 3.175 mm · cuts 12.7 mm deep', 'Ball nose · Ø 3.175 mm · cuts 12.7 mm deep'],
    'My finisher: describing line + title + tooltip');
  pressEl('.cut-bit-trigger'); pressEl('.cut-bit-opt[data-bit="vb-60"]');
  eq(q('.cut-tool-desc').textContent, 'V-bit · Ø 1/4 in · 60° · tip 0.005 in', 'V-bit describing line');
  pressEl('.cut-bit-trigger'); pressEl('.cut-bit-opt[data-bit="tbn-1"]');
  eq(q('.cut-tool-desc').textContent, 'Tapered ball nose · tip 1 mm · 3.6° per side · shank 6 mm', 'tapered bit describing line');
  app.prepare.ok();

  // New Contour starts with last Contour bit (tbn-1), independent of Roughing (em-slow)
  addOnRelief(app, 'contour');
  const C2 = storeOps().filter((o) => o.type === 'contour')[1];
  eq(C2.settings.bitId, 'tbn-1', 'new Contour starts with last Contour bit');

  // 2D kind memory: fresh 2D starts with NO bit; picking a bit on Pocket is remembered by Outside
  addOnRelief(app, 'pocket');
  const P1 = storeOps().find((o) => o.type === 'pocket');
  ok(!P1.settings.bitId, 'new 2D Pocket with no 2D memory starts with NO bit');
  app.prepare.edit(P1.id);
  pressEl('.cut-bit-trigger'); pressEl('.cut-bit-opt[data-bit="em-1-4in"]');
  app.prepare.ok();
  addOnRelief(app, 'exterior');
  const E1 = storeOps().find((o) => o.type === 'exterior');
  eq(E1.settings.bitId, 'em-1-4in', 'new 2D Outside starts with last picked 2D bit');

  // If the remembered bit is deleted from My bits, the next new op starts with NO bit
  saveBits(BITS.filter((b) => b.id !== 'tbn-1'));
  addOnRelief(app, 'contour');
  const C3 = storeOps().filter((o) => o.type === 'contour')[2];
  ok(!C3.settings.bitId, 'deleted remembered Contour bit -> next Contour starts with NO bit');

  // Meanwhile C1 (which picked tbn-1 before it was deleted) STILL works and is NOT broken!
  ok(!missingBit({ cutType: C1.type, ...C1.settings }), 'deleted-bit op C1 is NOT broken');
  ok(planEntries().some((e) => e.opId === C1.id), 'deleted-bit op C1 still in planEntries');
  ok(planReliefItems(app.state).some((it) => it.opId === C1.id), 'deleted-bit op C1 still in 3D Review');
  app.prepare.edit(C1.id);
  eq(q('.cut-bit-cur').textContent, 'Carver (not in My bits)', 'deleted-bit op card still names its copy');
  eq(q('.cut-tool-desc').textContent, 'Tapered ball nose · tip 1 mm · 3.6° per side · shank 6 mm', 'deleted-bit op still shows describing line from its copy');
  app.prepare.cancel();

  // Duplicate copies the bit
  const dupBefore = storeOps().length;
  pressEl(`#prepare-ops .ops-row[data-id="${R1}"] .ops-pick`);
  pressEl(`#prepare-ops .ops-row[data-id="${R1}"] .ops-dup`);
  app.prepare.ok();
  eq(storeOps().length, dupBefore + 1, 'Duplicate added one op');
  const dupOp = storeOps().find((o) => o.type === 'roughing' && o.id !== R1 && o.id !== R2.id);
  eq([dupOp.settings.bitId, dupOp.settings.toolDia, dupOp.settings.stepDepth], ['em-slow', IN('1/4'), IN('1/16')], 'Duplicate copies the bit and settings');

  // ── 3. Old document with a Custom operation (stored without bitId) ──
  const savedDoc = JSON.parse(JSON.stringify(captureShaperDoc()));
  savedDoc.operations = [
    { id: 'op-old-1', type: 'contour', on: true, settings: { cutDepth: 'model', cutOffset: 0.5, toolDia: 6.35, cutterShape: 'ballnose', cutterAngle: 90, stepDepth: 0.5 }, geometry: [{ key: reliefKey, seq: 1 }] },
    { id: 'op-ok-2', type: 'pocket', on: true, settings: { cutDepth: 5, cutOffset: 0, ...recordFieldsOf(DEFAULT_BITS[1]) }, geometry: [{ key: reliefKey, seq: 2 }] },
  ];
  applyShaperDoc(savedDoc, app.state);
  app.prepare.afterRestore({});

  // Switch active tab to 'passes' on a non-broken tabbed op first (or add one), then open the broken op to verify it forces 'tool' tab!
  // Let's verify broken op state first:
  const oldOp = () => storeOps().find((o) => o.id === 'op-old-1');
  eq([oldOp().settings.toolDia, oldOp().settings.cutterShape, oldOp().settings.cutOffset, oldOp().settings.stepDepth],
    [6.35, 'ballnose', 0.5, 0.5], 'old Custom op keeps its stored values intact (nothing deleted)');
  eq(pathsOf(`contour:${reliefKey}`, { cutType: 'contour', ...oldOp().settings }, pathsCtx(app.state)), null, 'old Custom op has NO paths');
  ok(!planEntries().some((e) => e.opId === 'op-old-1'), 'old Custom op excluded from planEntries');
  ok(planEntries().some((e) => e.opId === 'op-ok-2'), 'valid op still in planEntries');
  ok(!planReliefItems(app.state).some((it) => it.opId === 'op-old-1'), 'old Custom op excluded from 3D Review');
  {
    const exp = exportFileOf(app.state);
    ok(exp && !exp.entries.some((e) => e.opId === 'op-old-1') && exp.entries.some((e) => e.opId === 'op-ok-2'), 'old Custom op left out of exported file, valid op exported');
    const tickLine = exportTickLine(describeOperations(app.state));
    ok(tickLine.includes('Exporting 1 of 2 operations') && tickLine.includes('no tool: 1. Contour'), 'Export note names the skipped op: ' + tickLine);
  }
  {
    const row = app.prepare.opList.inspect().items.find((i) => i.id === 'op-old-1');
    ok(row && row.missingBit === true && row.sub.includes('Choose a tool'), 'old Custom op row shows Choose a tool + missingBit mark');
  }

  // Open old Custom op after leaving another tabbed card on 'passes' -> MUST open on 'tool' tab!
  app.prepare.edit('op-old-1');
  pressEl('.cut-tab[data-tab="passes"]');
  eq(q('.cut-tab[data-tab="passes"]').classList.contains('is-active'), true, 'switched to passes tab');
  app.prepare.cancel();
  app.prepare.edit('op-old-1');
  eq(q('.cut-tab[data-tab="tool"]').classList.contains('is-active'), true, 'broken op reopens on the tool tab');
  eq(q('.cut-tool-desc').textContent, 'Choose a tool', 'broken op card says "Choose a tool"');

  // Picking a bit makes it whole in ONE undo step; Undo breaks it again with stored values preserved!
  const hBefore = app.state.history.length;
  pressEl('.cut-bit-trigger');
  pressEl('.cut-bit-opt[data-bit="bn-finisher"]');
  app.prepare.ok();
  eq(app.state.history.length, hBefore + 1, 'picking a bit is ONE undo step');
  ok(planEntries().some((e) => e.opId === 'op-old-1'), 'after picking bit: op-old-1 has entries');
  ok(planReliefItems(app.state).some((it) => it.opId === 'op-old-1'), 'after picking bit: op-old-1 in 3D Review');
  eq(exportTickLine(describeOperations(app.state)), '', 'after picking bit: Export note cleared');
  eq(app.prepare.opList.inspect().items.find((i) => i.id === 'op-old-1').missingBit, undefined, 'after picking bit: missingBit mark gone');

  app.undo();
  ok(!oldOp().settings.bitId && oldOp().settings.toolDia === 6.35 && oldOp().settings.cutOffset === 0.5, 'Undo restores broken state with original stored values');
  ok(!planEntries().some((e) => e.opId === 'op-old-1'), 'after Undo: op-old-1 excluded again');
} finally {
  clearLastBits();
  saveBits(DEFAULT_BITS.map((b) => ({ ...b })));
  await app.close();
}
console.log(`no-custom-1111-node: ok (${checks} checks, ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
