// tests/no-custom-1111-node.test.js — TASK 1111 (owner 2026-12-03: "custom bits are confusing me ... remove custom bit and let toolpath break, ask to change bit"):
// an operation picks ONLY a bit of My bits (the card's "Tool" menu, one describing line under it); an operation WITHOUT a bit (no bitId: it used Custom, or predates My
// bits, or was made with nothing to start from) makes no toolpath and asks for a tool. (The Gemini seat's first draft of this file was rewritten by the Claude seat.)
//  1. the rule (tool-table.js missingBit) and the describing line (bitSummary unsaid): end mill, ball nose, V-bit, tapered, bowl, cutting length, absent when the
//     name says it all; the dead Custom exports are gone.
//  2. the card: no Custom in the Tool menu, no diameter field / presets / shape picker; the row is "Tool" (label, hint label, aria name); the tab stays "tool".
//  3. a fresh page (no memory): a new Roughing / Contour / Pocket starts with NO bit, asks ("Choose a tool" in its row and card, the card on its Tool tab), makes no
//     paths / Review items / file, the Export line names it; picking a bit makes paths; the next new one of that kind starts with it (a Roughing with its step depth,
//     TASK 1104); kinds are separate; a deleted remembered bit = no bit; a Duplicate copies the bit.
//  4. an old document with a Custom operation (a stored record without bitId): broken, its values kept, its hole still its own (the frame); a pick makes it whole in
//     ONE undo step.
//  5. an operation whose bit was later DELETED from My bits keeps its copy and still cuts.
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import { elOf, menuRows } from './bit-menu-1148.js'; // TASK 1148
import * as M from './helpers/stl-mesh.js';
import SettingsManager from '#core/settings-manager.js';
import { parse as parseUnit } from '#core/units.js';
import { findLoops } from '#core/loop-finder.js';
import * as shaperMod from '../apps/shaper/src/shaper.js';
import * as toolTableMod from '../apps/shaper/src/tool-table.js';
import { hintLabel, hintText } from '../apps/shaper/src/param-hints.js';
import { storeOps } from '../apps/shaper/src/operations-store.js';
import { keyOf, planEntries, frameEntries, planReliefItems, planOwnedLoops, loopsWithPolygons } from '../apps/shaper/src/cut-plan.js';
import * as cutPlanMod from '../apps/shaper/src/cut-plan.js';
import { describeOperations } from '../apps/shaper/src/operations.js';
import { exportFileOf, exportTickLine } from '../apps/shaper/src/export-payload.js';
import { captureShaperDoc, applyShaperDoc } from '../apps/shaper/src/shaper-doc.js';
import { addOnRelief } from './relief-op-1078.js';
import { rowMenuAction } from './helpers/prepare-open.js'; // TASK 1106: a row's actions are its menu

const { DEFAULT_BITS, saveBits, recordFieldsOf, bitCopyState, bitSummary, missingBit, needsBit } = toolTableMod;

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
const t0 = Date.now();
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
const IN = (t) => parseUnit(t, 'in');
const line = (bit) => bitSummary(bit, { unsaid: true });

// ── 1. the rule, the describing line, the dead exports ──
{
  ok(!('CUSTOM_CLEARS' in toolTableMod) && !('customFields' in toolTableMod), 'no Custom fields in tool-table.js');
  ok(!('VBIT_PRESETS' in shaperMod) && shaperMod.CUTTER_SHAPES.every((s) => !('custom' in s)), 'no V-bit presets, no custom flags (the shape popover is gone)');
  ok('BIT_PRESETS' in shaperMod, 'BIT_PRESETS stays (operations.js names a bit by it)');
  ok(!('TOOLDIA_DEFAULT_MM' in cutPlanMod) && !('toolDia' in cutPlanMod.CONTOUR_DEFAULTS) && !('cutterShape' in cutPlanMod.CONTOUR_DEFAULTS), 'a Contour starts with no 1/8 in ball nose');
  eq([hintLabel('toolBit'), hintLabel('bitMissing'), hintLabel('tabTool')], ['Tool', 'Choose a tool', 'Tool'], 'the row is "Tool"; the ask is "Choose a tool"; the tab stays');
  ok(!/Custom/.test(hintText('toolBit')) && /Tool row/.test(hintText('toolTable')), 'no Custom in the hints; My bits names the Tool row');
  ok(['exterior', 'interior', 'pocket', 'online', 'roughing', 'contour'].every(needsBit) && !needsBit('guide') && !needsBit('stock'), 'every cut type needs a bit; Guide / Stock do not');
  ok(missingBit({ cutType: 'pocket', toolDia: 3.175 }) && !missingBit({ cutType: 'pocket', bitId: 'em-1-8in' }) && !missingBit({ cutType: 'guide', toolDia: 3.175 }), 'missingBit reads the bitId only');
  eq(bitCopyState({ cutType: 'pocket', toolDia: 3.175 }, DEFAULT_BITS), 'none', 'no bitId: copy state none');

  eq(line({ name: '1/8 in end mill', type: 'endmill', unit: 'in', diameter: IN('1/8') }), '', 'end mill whose name says it all: no line');
  eq(line({ name: '1/8 upcut', type: 'endmill', unit: 'in', diameter: IN('1/8'), cutLength: IN('1/2') }), 'End mill · cuts 1/2 in deep', 'end mill: its type and cutting length (the name says 1/8)');
  eq(line({ name: 'Flat 6', type: 'endmill', unit: 'mm', diameter: 6.35 }), 'End mill · Ø 6.35 mm', 'end mill: its type and diameter');
  eq(line({ name: 'My finisher', type: 'ballnose', unit: 'mm', diameter: 3.175, cutLength: 12.7 }), 'Ball nose · Ø 3.175 mm · cuts 12.7 mm deep', 'the owner\'s example');
  eq(line({ name: '1/4 in 30° V-bit', type: 'vbit', unit: 'in', diameter: IN('1/4'), angle: 30, tipWidth: IN('0.005') }), 'tip 0.005 in', 'V-bit: only its tip width (the name says the rest)');
  eq(line({ name: 'Engraver', type: 'vbit', unit: 'in', diameter: IN('1/4'), angle: 60, tipWidth: IN('0.005') }), 'V-bit · Ø 1/4 in · 60° · tip 0.005 in', 'V-bit: type, diameter, angle, tip width');
  eq(line({ name: '1/16 in 3.6° tapered ball nose', type: 'taperball', unit: 'in', tipDiameter: IN('1/16'), taperAngle: 3.6, shankDiameter: IN('1/4') }), 'shank 1/4 in', 'tapered: only its shank');
  eq(line({ name: 'Carver', type: 'taperflat', unit: 'mm', tipDiameter: 1, taperAngle: 5, shankDiameter: 6 }), 'Tapered end mill · tip 1 mm · 5° per side · shank 6 mm', 'tapered: tip, taper per side, shank');
  eq(line({ name: '1/4 in bowl bit, 1/16 in radius', type: 'bowl', unit: 'in', diameter: IN('1/4'), cornerRadius: IN('1/16') }), '', 'bowl bit whose name says it all');
  eq(line({ name: 'Tray', type: 'bowl', unit: 'in', diameter: IN('1/4'), cornerRadius: IN('1/16') }), 'Bowl bit · Ø 1/4 in · 1/16 in radius', 'bowl bit: type, diameter, radius (TASK 1112)');
  eq(line({ name: '1/16 in end mill', type: 'endmill', unit: 'in', diameter: IN('1/8') }), 'Ø 1/8 in', 'a number inside another is not said (1/16 does not say 1/8 nor 1/1)');
  eq(bitSummary({ name: 'x', type: 'vbit', unit: 'in', diameter: IN('1/4'), angle: 60 }), '1/4 in · 60°', 'the listed size is the one short line (TASK 1148: bit-label-1148-node.test.js)');
}

// ── 2-5: the page ──
const BITS = [
  ...DEFAULT_BITS.map((b) => ({ ...b })),
  { id: 'bn-finisher', name: 'My finisher', type: 'ballnose', unit: 'mm', diameter: 3.175, cutLength: 12.7 },
  { id: 'vb-60', name: 'Engraver', type: 'vbit', unit: 'in', diameter: IN('1/4'), angle: 60, tipWidth: IN('0.005') },
  { id: 'tem-1', name: 'Carver', type: 'taperflat', unit: 'mm', tipDiameter: 1, taperAngle: 5, shankDiameter: 6 },
  { id: 'em-slow', name: '1/4 in slow', type: 'endmill', unit: 'in', diameter: IN('1/4'), stepDepth: IN('1/16') },
];
const app = await open({ host: 'shaper' });
try {
  saveBits(BITS);
  const doc = app.document, q = (s) => doc.querySelector(s), qa = (s) => [...doc.querySelectorAll(s)];
  const pressEl = (s) => { const e = elOf({ q, qa, press: app.press }, s); assert.ok(e, s + ' not found'); app.press(e); }; // TASK 1148: a bit's row: its type's tab first
  const pick = (bitId) => { pressEl('.cut-bit-trigger'); pressEl(`.cut-bit-opt[data-bit="${bitId}"]`); };
  const row = (id) => app.prepare.opList.inspect().items.find((i) => i.id === id);
  const opOf = (id) => storeOps().find((o) => o.id === id);
  const broken = (id) => missingBit({ cutType: opOf(id).type, ...opOf(id).settings });
  const lineEl = () => q('.cut-bit-line');
  const tabOn = (t) => q(`.cut-tab[data-tab="${t}"]`).classList.contains('is-active');

  const res = app.stl.openFile(M.binaryStl(M.dome(14, 16, 48)), 'dome.stl');
  ok(/relief/.test(res.message), 'the dome opens as a relief');
  app.modes.showMode('prepare');
  const reliefLoop = findLoops(app.state)[0], reliefKey = keyOf('loop', reliefLoop.id);

  // ── 3. a fresh page: a new Roughing starts with NO bit and asks ──
  app.prepare.view().setSelection([{ kind: 'loop', id: reliefLoop.id }]);
  app.prepare.addOperation('roughing'); // the toolbar's button: a NEW operation, open
  const R1 = app.prepare.openId();
  ok(R1 && broken(R1), 'a new Roughing on a fresh page has no bit');
  // ── 2. the card ──
  ok(!q('.cut-row[data-param="toolDia"]') && !q('.cut-row[data-row="cutterShape"]') && !q('.cut-bit') && !q('.cut-shape-trigger') && !q('.cut-shape-pop') && !q('.cut-dia-prefix'), 'no bit diameter, presets or shape picker on the card');
  eq(q('.cut-row[data-row="bit"] .cut-field-label').textContent, 'Tool', 'the row label is Tool');
  eq(q('.cut-bit-trigger').getAttribute('aria-label'), 'Tool: No tool', 'the menu button\'s aria name');
  eq(q('.cut-bit-cur').textContent, 'No tool', 'the closed menu shows No tool');
  ok(tabOn('tool') && q('.cut-tab[data-tab="tool"]').getAttribute('aria-label') === 'Tool', 'the card shows its Tool tab (TASK 1131: an icon, its name the aria-label)');
  eq([lineEl().hidden, lineEl().textContent, lineEl().classList.contains('is-missing')], [false, 'Choose a tool', true], 'the line asks: Choose a tool');
  eq(qa('.cut-tab:not([hidden])').filter((t) => t.dataset.tab === 'tool').length, 1, 'the tab is still "tool"');
  ok(qa('.cut-rows > .cut-row').filter((r) => r.dataset.offTab === undefined && r.style.display !== 'none').map((r) => r.dataset.row || r.dataset.param).join() === 'bit,stepDepth,stockSides,stockFloor', 'the Tool tab: the Tool menu, then (TASK 1153) the Roughing’s Step depth, then (TASK 1154) its Stock to leave');
  pressEl('.cut-bit-trigger');
  ok(!q('.cut-bit-custom') && !qa('.cut-bit-pop .cut-type-opt').some((o) => /Custom/.test(o.textContent)), 'the Tool menu has no Custom');
  eq(menuRows({ qa, press: app.press }, (o) => o.dataset.bit).sort(), BITS.map((b) => b.id).sort(), 'the Tool menu lists My bits (TASK 1148: tab by tab)');
  ok(Boolean(q('.cut-bit-edit')), 'and its Edit my bits... entry');
  pressEl('.cut-bit-trigger');
  app.prepare.ok();
  ok(!planEntries().some((e) => e.opId === R1) && frameEntries().some((e) => e.opId === R1), 'no entry (no paths) while it stays in the frame');
  ok(!planReliefItems(app.state).some((it) => it.opId === R1), 'nothing in the 3D Review');
  eq(exportFileOf(app.state), null, 'no file (it is the only operation)');
  ok(row(R1).missingBit && row(R1).sub.startsWith('Choose a tool'), 'its row asks, with the mark: ' + JSON.stringify(row(R1)));
  ok(!app.prepare.opList.inspect().items.some((i) => i.heading), 'TASK 1132: Prepare list has no bit-change heading rows');
  eq(exportTickLine(describeOperations(app.state)), 'Exporting 0 of 1 operation (no tool: 1. Roughing · 14 mm). Choose a tool for it in Prepare to export it.', 'the Export step\'s line names it and asks');
  // a pick makes it whole; TASK 1104: a Roughing takes the bit's step depth
  app.prepare.edit(R1);
  pick('em-slow');
  eq(opOf(R1).settings.stepDepth, Math.min(IN('1/16'), 0.5), 'TASK 1104: the bit\'s step depth (TASK 1124: on a relief no deeper than 0.5 mm)');
  eq([q('.cut-bit-cur').textContent, lineEl().textContent, lineEl().classList.contains('is-missing')], ['1/4 in slow', 'End mill', false], 'the menu names the bit; the line says what the name does not');
  eq(lineEl().title, 'End mill', 'the line title is its whole text (ellipsised on a phone)');
  app.prepare.ok();
  ok(planEntries().some((e) => e.opId === R1) && planReliefItems(app.state).some((it) => it.opId === R1) && exportFileOf(app.state), 'picking a bit makes paths, Review items and a file');
  ok(!row(R1).missingBit, 'its row no longer asks');
  // the next new Roughing starts with that bit (and its step depth)
  const R2 = addOnRelief(app, 'roughing', undefined, { bit: false });
  eq([R2.settings.bitId, R2.settings.stepDepth, broken(R2.id)], ['em-slow', Math.min(IN('1/16'), 0.5), false], 'a new Roughing starts with the last bit picked for a Roughing (TASK 1124: on the relief its step no deeper than 0.5 mm)');
  // kinds are separate: a new Contour has no Contour memory yet
  const C1 = addOnRelief(app, 'contour', undefined, { bit: false });
  ok(broken(C1.id) && !('toolDia' in C1.settings && C1.settings.cutterShape === 'ballnose' && C1.settings.bitId), 'a new Contour starts with no bit (no 1/8 in ball nose)');
  // ── 7. the describing line for a picked end mill / ball nose / V-bit / tapered bit ──
  app.prepare.edit(C1.id);
  ok(tabOn('tool'), 'a Contour without a bit opens on its Tool tab');
  pick('em-1-8in');
  eq([lineEl().hidden, lineEl().textContent], [true, ''], '1/8 in end mill: the name says it all, no line');
  pick('bn-finisher');
  eq(lineEl().textContent, 'Ball nose · Ø 3.175 mm · cuts 12.7 mm deep', 'ball nose line');
  eq(lineEl().title, 'Ball nose · Ø 3.175 mm · cuts 12.7 mm deep', 'its title: the whole text');
  pick('vb-60');
  eq(lineEl().textContent, 'V-bit · Ø 1/4 in · 60° · tip 0.005 in', 'V-bit line');
  pick('tem-1');
  eq(lineEl().textContent, 'Tapered end mill · tip 1 mm · 5° per side · shank 6 mm', 'tapered bit line');
  app.prepare.ok();
  const C2 = addOnRelief(app, 'contour', undefined, { bit: false });
  eq(C2.settings.bitId, 'tem-1', 'a new Contour starts with the last bit picked for a Contour');
  // a 2D type: its own memory
  const P1 = addOnRelief(app, 'pocket', undefined, { bit: false });
  ok(broken(P1.id), 'a new Pocket has no 2D memory yet: no bit');
  app.prepare.edit(P1.id); pick('em-1-4in'); app.prepare.ok();
  const E1 = addOnRelief(app, 'exterior', undefined, { bit: false });
  eq(E1.settings.bitId, 'em-1-4in', 'a new Outside starts with the last bit picked for a 2D type');
  // a Duplicate copies the bit
  const before = storeOps().length;
  rowMenuAction(app, R1, 'ops-dup'); // TASK 1106: its row's menu, Duplicate
  app.prepare.ok();
  const dup = storeOps().find((o) => o.type === 'roughing' && o.id !== R1 && o.id !== R2.id);
  eq([storeOps().length, dup.settings.bitId, dup.settings.toolDia], [before + 1, 'em-slow', IN('1/4')], 'a Duplicate copies the bit');
  // ── 5. a bit DELETED from My bits: the remembered one is gone (the next Contour asks), its operations keep their copy and cut ──
  saveBits(BITS.filter((b) => b.id !== 'tem-1'));
  const C3 = addOnRelief(app, 'contour', undefined, { bit: false });
  ok(broken(C3.id), 'the remembered Contour bit was deleted: the next Contour asks');
  ok(!broken(C2.id) && planEntries().some((e) => e.opId === C2.id) && planReliefItems(app.state).some((it) => it.opId === C2.id), 'an operation whose bit was deleted keeps its copy and cuts');
  app.prepare.edit(C2.id);
  eq([q('.cut-bit-cur').textContent, lineEl().textContent], ['Carver (not in My bits)', 'Tapered end mill · tip 1 mm · 5° per side · shank 6 mm'], 'its card names its copy and describes it');
  app.prepare.cancel();

  // ── 4. an old document with a Custom operation (a stored Pocket record without bitId) ──
  const saved = JSON.parse(JSON.stringify(captureShaperDoc()));
  const oldOp = { id: 'op-old', type: 'pocket', on: true, settings: { cutDepth: 3, cutOffset: 0.5, toolDia: 6.35, cutterShape: 'ballnose', cutterAngle: 90 }, geometry: [{ key: reliefKey, seq: 1 }] };
  applyShaperDoc({ ...saved, operations: [oldOp] }, app.state); // alone first: the loop's only operation
  app.prepare.afterRestore({});
  { const { loops: lp, loopPolys } = loopsWithPolygons(app.state); ok(!planEntries().length && planOwnedLoops(app.state, lp, loopPolys).has(reliefLoop.id), 'no entry, but its loop is still its own (the frame): a hole of it is never cut by its plate meanwhile'); }
  saved.operations = [
    { id: 'op-old', type: 'pocket', on: true, settings: { cutDepth: 3, cutOffset: 0.5, toolDia: 6.35, cutterShape: 'ballnose', cutterAngle: 90 }, geometry: [{ key: reliefKey, seq: 1 }] },
    { id: 'op-ok', type: 'roughing', on: true, settings: { cutDepth: 'unset', cutOffset: 0, ...recordFieldsOf(DEFAULT_BITS[1]), stepDepth: 1 }, geometry: [{ key: reliefKey, seq: 2 }] },
  ];
  applyShaperDoc(saved, app.state);
  app.prepare.afterRestore({});
  const old = () => opOf('op-old').settings;
  eq([old().toolDia, old().cutterShape, old().cutOffset, old().cutDepth, 'bitId' in old()], [6.35, 'ballnose', 0.5, 3, false], 'its stored values are kept');
  ok(!planEntries().some((e) => e.opId === 'op-old') && planEntries().some((e) => e.opId === 'op-ok'), 'it has no entry; the other operation has');
  ok(!planReliefItems(app.state).some((it) => it.opId === 'op-old'), 'nothing of it in the 3D Review');
  { const f = exportFileOf(app.state); ok(f && !f.entries.some((e) => e.opId === 'op-old') && f.entries.some((e) => e.opId === 'op-ok'), 'the file leaves it out'); }
  eq(exportTickLine(describeOperations(app.state)), 'Exporting 1 of 2 operations (no tool: 1. Pocket · 3 mm). Choose a tool for it in Prepare to export it. Place it with the same anchor as the earlier file.', 'the Export step names it and asks');
  ok(row('op-old').missingBit && row('op-old').sub.startsWith('Choose a tool'), 'its row asks: ' + JSON.stringify(row('op-old')));
  app.prepare.edit('op-old');
  eq([q('.cut-bit-cur').textContent, lineEl().textContent], ['No tool', 'Choose a tool'], 'its card asks');
  pick('bn-finisher');
  app.prepare.ok();
  ok(!broken('op-old') && planEntries().some((e) => e.opId === 'op-old') && planReliefItems(app.state).some((it) => it.opId === 'op-old'), 'a pick makes it whole');
  eq(exportTickLine(describeOperations(app.state)), '', 'nothing left out of the file');
  app.undo();
  eq([broken('op-old'), old().toolDia, old().cutOffset, old().cutterShape], [true, 6.35, 0.5, 'ballnose'], 'ONE undo step: broken again, its values as stored');
  app.redo();
  ok(!broken('op-old') && old().bitId === 'bn-finisher', 'redo: whole again');
  // a Roughing card left on its Passes tab: an operation without a bit still opens on its Tool tab
  app.prepare.edit('op-ok'); pressEl('.cut-tab[data-tab="passes"]'); ok(tabOn('passes'), 'Passes shown'); app.prepare.cancel();
  app.undo();
  ok(broken('op-old'), 'broken again');
  const C4 = addOnRelief(app, 'contour', undefined, { bit: false }); app.prepare.edit(C4.id);
  ok(broken(C4.id) && tabOn('tool'), 'an operation without a bit opens on its Tool tab, whichever tab was shown before');
  app.prepare.cancel();
} finally {
  saveBits(DEFAULT_BITS.map((b) => ({ ...b })));
  await app.close();
}
console.log(`no-custom-1111-node: ok (${checks} checks, ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
