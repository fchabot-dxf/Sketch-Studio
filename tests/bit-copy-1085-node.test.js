// tests/bit-copy-1085-node.test.js — TASK 1085 (BUG-730, owner 2026-11-30: "ok" to BOTH: saving a changed bit in My bits asks to update the operations that use it,
// and an operation whose copy differs from its bit shows it on its card and its list row with an Update action). The rule is declared ONCE
// (apps/shaper/src/tool-table.js bitCopyState: 'none' (TASK 1111) | 'gone' | 'same' | 'changed'), read by the card's Bit row, the Operations list's mark and My bits' question.
//  1. bitCopyState for each case: no bit, gone, the same copy (also within 1e-9, a unit / notes change, an old V-bit record without its tip width), and changed
//     for each field a bit sets (type, diameter, angle, tip width, tip diameter, taper, shank, corner, cutting length set / cleared, name).
//  2. the node page (tests/helpers/node-app.js) with the real My bits window (tool-table-window.js, wired as shaper-app.js wires it): a dome STL's Roughing and a
//     Contour (TASK 1078: added by the user, tests/relief-op-1078.js) both pick "1/8 in end mill"; its type changed to ball nose in My bits: the question lists 2 operations; Keep = nothing changes (no undo step), both
//     cards say "Changed in My bits" with Update, both list rows carry the mark; the card's Update = the new copy (the card's session: OK = one undo step; Undo
//     brings the old copy and the mark back); the window's Update = every changed copy at once, ONE undo step; with a card open it stays open; one operation =
//     the singular; no question for a save that changes no copy field, a bit no operation uses, a new bit, or an operation on another bit.
//  3. a design opened after the table changed (its saved document applied as a restore does) shows 'changed'; the bit deleted: "(not in My bits)" (today's).
//  4. with TASK 1081's catalogue: a bit added from it, picked, then edited asks the same question; after Update the catalogue still says "In My bits".
// TASK 1112 adapted section 2-3: a bit's type never changes and a default bit's sizes are fixed: the operations use the user's OWN 1/8 in end mill and its DIAMETER
// changes (where its type changed to ball nose before); the catalogue shows one tab per type.
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import { elOf, listRow } from './helpers/bit-menu.js'; // TASK 1148
import * as M from './helpers/stl-mesh.js';
import SettingsManager from '#core/settings-manager.js';
import { parse as parseUnit } from '#core/units.js';
import { DEFAULT_BITS, saveBits, loadBits, recordFieldsOf, normalizeBit, bitCopyState, DEFAULT_VBIT_TIP_WIDTH_MM } from '../apps/shaper/src/tool-table.js';
import { createToolTableWindow } from '../apps/shaper/src/tool-table-window.js';
import { storeOps } from '../apps/shaper/src/operations-store.js';
import { addOnRelief } from './relief-op-1078.js'; // TASK 1078: an opened relief has no operation
import { captureShaperDoc, applyShaperDoc } from '../apps/shaper/src/shaper-doc.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
const t0 = Date.now();
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
SettingsManager.set('LENGTH_PRECISION', null);
const IN = (t) => parseUnit(t, 'in');

// ── 1. bitCopyState ──
{
  const BITS = [
    { id: 'em', name: '1/8 upcut', type: 'endmill', unit: 'in', diameter: IN('1/8'), cutLength: IN('1/2') },
    { id: 'v', name: 'V 60', type: 'vbit', unit: 'in', diameter: IN('1/2'), angle: 60, tipWidth: IN('0.01') },
    { id: 'tb', name: 'TBN', type: 'taperball', unit: 'mm', tipDiameter: 1, taperAngle: 3.5, shankDiameter: 6.35 },
    { id: 'bw', name: 'Bowl', type: 'bowl', unit: 'in', diameter: IN('1/2'), cornerRadius: IN('1/8') },
  ].map(normalizeBit);
  const table = (id, patch) => BITS.map((b) => (b.id === id ? normalizeBit({ ...b, ...patch }) : b));
  const rec = (id) => ({ cutType: 'pocket', cutDepth: 3, ...recordFieldsOf(BITS.find((b) => b.id === id)) });
  eq(bitCopyState({ cutType: 'pocket', toolDia: 3.175, cutterShape: 'endmill' }, BITS), 'none', 'no bitId: no bit (TASK 1111: no Custom any more)');
  eq(bitCopyState(null, BITS), 'none', 'no record: none');
  eq(bitCopyState(rec('em'), BITS.filter((b) => b.id !== 'em')), 'gone', 'the bit deleted from the table: gone');
  for (const b of BITS) eq(bitCopyState(rec(b.id), BITS), 'same', `${b.name}: just picked: the same copy`);
  eq(bitCopyState(rec('em'), table('em', { diameter: IN('1/8') + 1e-12 })), 'same', 'a length within 1e-9 mm: the same');
  eq(bitCopyState(rec('em'), table('em', { unit: 'mm', notes: 'sharp' })), 'same', 'the unit it is shown in, its notes: not in the copy, the same');
  const oldV = { ...rec('v') }; delete oldV.tipWidth;
  eq(bitCopyState(oldV, table('v', { tipWidth: DEFAULT_VBIT_TIP_WIDTH_MM })), 'same', 'a V-bit record without a tip width (before TASK 852d) reads the default, as its cut does');
  const changed = [
    ['em', { type: 'ballnose' }, 'the type'], ['em', { diameter: IN('1/4') }, 'the diameter'], ['em', { cutLength: null }, 'the cutting length cleared'],
    ['em', { cutLength: IN('3/4') }, 'the cutting length'], ['em', { name: '1/8 downcut' }, 'the name'],
    ['v', { angle: 90 }, 'the V angle'], ['v', { tipWidth: IN('0.02') }, 'the tip width'], ['v', { diameter: IN('1/4') }, 'the V diameter'],
    ['tb', { tipDiameter: 0.5 }, 'the tip diameter'], ['tb', { taperAngle: 5 }, 'the taper'], ['tb', { shankDiameter: 3.175 }, 'the shank'], ['tb', { type: 'taperflat' }, 'tapered ball to flat'],
    ['bw', { cornerRadius: IN('1/16') }, 'the corner radius'], ['bw', { diameter: IN('3/4') }, 'the bowl diameter'],
  ];
  for (const [id, patch, what] of changed) eq(bitCopyState(rec(id), table(id, patch)), 'changed', `${what} changed in My bits: changed`);
  eq(bitCopyState({ ...rec('em'), cutLength: undefined }, BITS), 'changed', 'a copy without the cutting length the bit has: changed');
}

// ── 2. the page: My bits' question, the card's line and Update, the list's mark ──
const app = await open({ host: 'shaper' });
try {
  const doc = app.document, q = (s) => doc.querySelector(s), qa = (s) => [...doc.querySelectorAll(s)];
  const pressEl = (s) => { const e = elOf({ q, qa, press: app.press }, s); assert.ok(e, s + ' not found'); app.press(e); }; // TASK 1148: a bit's row: its type's tab first
  // TASK 1112: the bit the operations use is the user's OWN 1/8 in end mill (a default bit's sizes are fixed now, and no bit's type changes): its diameter is what changes
  const MINE = { id: 'my-1-8in', name: '1/8 in end mill', type: 'endmill', unit: 'in', diameter: IN('1/8') };
  saveBits([...DEFAULT_BITS.filter((b) => b.id !== 'em-1-8in').map((b) => ({ ...b })), MINE]);
  // the page's window, wired as shaper-app.js wires it
  const win = createToolTableWindow({ doc, changedCopies: (id) => app.prepare.changedCopies(id), updateCopies: (id) => app.prepare.updateCopies(id) });
  const W = (s) => win.dialog.querySelector(s); const WP = { q: W, qa: (s) => [...app.document.querySelectorAll('#tool-table-modal ' + s)], press: app.press };
  const asking = () => !W('.tt-copies').hidden;
  const editBit = (id, change) => { // Edit, change, Save (the form's submit)
    if (!win.isOpen()) win.open();
    app.press(listRow(WP, id).querySelector('.tt-edit')); // TASK 1148: through its type's tab
    change();
    W('.tt-save').form.dispatchEvent(new app.window.Event('submit', { cancelable: true, bubbles: true }));
  };
  const setField = (field, v) => () => { const i = W(`#tt-${field}`); i.value = v; i.dispatchEvent(new app.window.Event('change')); };

  const res = app.stl.openFile(M.binaryStl(M.dome(14, 16, 48)), 'dome.stl');
  ok(/relief/.test(res.message), 'the dome opens as a relief: ' + res.message);
  app.modes.showMode('prepare');
  addOnRelief(app, 'roughing'); addOnRelief(app, 'contour'); // TASK 1078: the part comes in with no operation: the user adds them (the toolbar, OK)
  const opOf = (type) => storeOps().find((o) => o.type === type);
  const R = opOf('roughing').id, C = opOf('contour').id;
  const rec = (id) => storeOps().find((o) => o.id === id).settings;
  const pick = (id, bitId) => { app.prepare.edit(id); pressEl('.cut-bit-trigger'); pressEl(`.cut-bit-opt[data-bit="${bitId}"]`); app.prepare.ok(); };
  pick(R, 'my-1-8in'); pick(C, 'my-1-8in');
  const histLen = () => app.state.history.length;
  const card = (id) => { // the card of operation `id`, opened then cancelled: its Bit row
    app.prepare.edit(id);
    const out = { bit: q('.cut-bit-cur').textContent, line: q('.cut-bit-line').hidden ? '' : q('.cut-bit-line').textContent, // TASK 1111: the line under the Tool menu (the copy's words its name does not say; no shape row any more)
      changed: !q('.cut-bit-changed').hidden, words: q('.cut-bit-changed-text').textContent, button: q('.cut-bit-update').textContent };
    app.prepare.cancel();
    return out;
  };
  const marks = () => app.prepare.opList.inspect().items.filter((x) => x.id).map((x) => [x.id, Boolean(x.bitChanged)]);
  eq([bitCopyState(rec(R), loadBits()), bitCopyState(rec(C), loadBits())], ['same', 'same'], 'both picked the bit: the same copy');
  eq(card(C), { bit: '1/8 in end mill', line: '', changed: false, words: 'Changed in My bits', button: 'Update' }, 'just picked: no Changed line');
  eq(marks(), [[R, false], [C, false]], 'just picked: no row mark');

  // the DIAMETER changed to 3/16 in in My bits (TASK 1112: was the type, which never changes now): the question (2 operations); KEEP = nothing changes
  let h = histLen();
  editBit('my-1-8in', setField('diameter', '3/16'));
  ok(asking(), 'a changed bit two operations use: the window asks');
  eq([W('.tt-copies-text').textContent, W('.tt-copies-update').textContent, W('.tt-copies-keep').textContent], ['2 operations in this design use this bit. Update them to the new settings?', 'Update', 'Keep their copy'], 'the question and its two answers');
  ok(W('.tt-list').hidden && W('.tt-form').hidden, 'the question shows in place of the list');
  app.press(W('.tt-copies-keep'));
  ok(!asking() && !W('.tt-list').hidden, 'Keep their copy: back to the list');
  eq([rec(R).toolDia, rec(C).toolDia, histLen()], [IN('1/8'), IN('1/8'), h], 'Keep: the copies unchanged, no undo step');
  win.close();
  eq([bitCopyState(rec(R), loadBits()), bitCopyState(rec(C), loadBits())], ['changed', 'changed'], 'Keep: both copies changed against My bits');
  for (const id of [R, C]) eq(card(id), { bit: '1/8 in end mill', line: '', changed: true, words: 'Changed in My bits', button: 'Update' }, `${id}'s card: Changed in My bits + Update`);
  eq(marks(), [[R, true], [C, true]], 'both list rows carry the changed-bit mark');
  { const m = q('#prepare-ops .ops-row .ops-bit-changed'); eq([m.dataset.hint, m.getAttribute('role')], ['bitChanged', 'img'], 'the mark: its tooltip is the card\'s words (bitChanged)'); }

  // the CARD's Update (the Contour): the new copy, in the card's session; OK = one undo step; Undo = the old copy and the mark back
  h = histLen();
  app.prepare.edit(C);
  pressEl('.cut-bit-update');
  eq([rec(C).toolDia, q('.cut-bit-line').textContent, q('.cut-bit-changed').hidden, q('.cut-bit-cur').textContent], [IN('3/16'), 'Ø 3/16 in', true, '1/8 in end mill'], 'Update: the Contour cuts with the 3/16 in, the Changed line gone, the line under the menu says the size its name does not (TASK 1111)');
  app.prepare.ok();
  eq([histLen(), marks()], [h + 1, [[R, true], [C, false]]], 'OK: one undo step; only the Roughing still marked');
  app.undo();
  eq([rec(C).toolDia, marks()], [IN('1/8'), [[R, true], [C, true]]], 'Undo: the old copy and its mark back');
  app.redo();
  eq([rec(C).toolDia, marks()], [IN('3/16'), [[R, true], [C, false]]], 'Redo: the new copy');

  // the WINDOW's Update: every changed copy at once (both diameters), ONE undo step
  editBit('my-1-8in', setField('diameter', '1/4'));
  eq(W('.tt-copies-text').textContent, '2 operations in this design use this bit. Update them to the new settings?', 'the diameter changed: both copies differ again');
  h = histLen();
  app.press(W('.tt-copies-update'));
  ok(!asking() && !W('.tt-list').hidden, 'Update: back to the list');
  win.close();
  const want = [['endmill', 6.35], ['endmill', 6.35]];
  eq([[rec(R).cutterShape, rec(R).toolDia], [rec(C).cutterShape, rec(C).toolDia]], want, 'Update: both took the new copy (1/4 in)');
  eq([histLen(), marks(), card(R).changed], [h + 1, [[R, false], [C, false]], false], 'ONE undo step; no mark, no Changed line');
  app.undo();
  eq([[rec(R).cutterShape, rec(R).toolDia], [rec(C).cutterShape, rec(C).toolDia], marks()], [['endmill', 3.175], ['endmill', IN('3/16')], [[R, true], [C, true]]], 'one Undo: both copies as they were');
  app.redo();
  eq([[rec(R).cutterShape, rec(R).toolDia], [rec(C).cutterShape, rec(C).toolDia]], want, 'Redo: both new again');

  // the window opened from an OPEN card (its Bit menu's Edit my bits...): Update confirms the card first, then it is open again with the new copy
  app.prepare.edit(R); // (the page's Edit my bits... opens the page's window over the card: here the test's own)
  editBit('my-1-8in', setField('cutlength', '1/2'));
  eq(W('.tt-copies-text').textContent, '2 operations in this design use this bit. Update them to the new settings?', 'the cutting length set: the question');
  h = histLen();
  app.press(W('.tt-copies-update'));
  win.close();
  eq([app.prepare.openId(), rec(R).cutLength, rec(C).cutLength, histLen(), q('.cut-bit-changed').hidden], [R, 12.7, 12.7, h + 1, true], 'the Roughing\'s card open again, both with the cutting length, one step');
  app.prepare.cancel();

  // ONE operation: the singular; the Contour on another bit = not counted (TASK 1111: no Custom to go back to)
  app.prepare.edit(C); pressEl('.cut-bit-trigger'); pressEl('.cut-bit-opt[data-bit="em-1-2in"]'); app.prepare.ok();
  eq([rec(C).bitId, bitCopyState(rec(C), loadBits())], ['em-1-2in', 'same'], 'the Contour on another bit');
  editBit('my-1-8in', setField('diameter', '3/8'));
  eq(W('.tt-copies-text').textContent, '1 operation in this design uses this bit. Update it to the new settings?', 'one operation uses it: the singular');
  app.press(W('.tt-copies-keep'));
  eq([card(C).changed, marks()], [false, [[R, true], [C, false]]], 'an operation on another bit: no line, no mark');
  // no question: a save that changes nothing the copy holds (its notes), a bit no operation uses, a new bit
  editBit('my-1-8in', () => {});
  ok(!asking(), 'saved unchanged (the Roughing\'s copy still differs): no question');
  editBit('my-1-8in', () => { W('.tt-notes').value = 'sharp'; W('.tt-notes').dispatchEvent(new app.window.Event('input')); });
  ok(!asking() && loadBits().find((b) => b.id === 'my-1-8in').notes === 'sharp', 'only its notes changed: saved, no question');
  editBit('em-1-4in', setField('cutlength', '1'));
  ok(!asking(), 'a bit no operation uses (a default: its cutting length, TASK 1112): no question');
  win.close();

  // ── 3. a design opened after the table changed: 'changed' (its card and row); the bit deleted: "(not in My bits)" ──
  pick(R, 'my-1-8in');
  eq(bitCopyState(rec(R), loadBits()), 'same', 'the Roughing picks the bit again: the same copy');
  const saved = JSON.parse(JSON.stringify(captureShaperDoc()));
  saveBits(loadBits().map((b) => (b.id === 'my-1-8in' ? { ...b, diameter: IN('5/16') } : b))); // the table changed while the design was closed (another device, a sync)
  applyShaperDoc(saved, app.state); app.prepare.afterRestore({});
  eq([rec(R).cutterShape, card(R).changed, marks()[0]], ['endmill', true, [R, true]], 'the design opened again: its copy kept, Changed in My bits, the row marked');
  saveBits(loadBits().filter((b) => b.id !== 'my-1-8in'));
  eq([card(R).bit, card(R).changed, marks()[0]], ['1/8 in end mill (not in My bits)', false, [R, false]], 'the bit deleted: "(not in My bits)" as today, no Changed line, no mark');

  // ── 4. with TASK 1081's catalogue: a bit ADDED from the catalogue, picked, then edited asks the same question; after Update the catalogue still says "In My bits" ──
  win.open();
  app.press(W('.tt-catalogue-open'));
  app.press(W('.tt-cat-tab[data-type="ballnose"]')); // TASK 1112: its type's tab
  app.press(W('.tt-cat-row[data-cat="cat-bn-1-2in"] .tt-cat-add'));
  ok(Boolean(W('.tt-cat-row[data-cat="cat-bn-1-2in"] .tt-cat-in')), 'the 1/2 in ball nose added from the catalogue: "In My bits"');
  app.press(W('.tt-catalogue-done'));
  win.close();
  const added = loadBits().find((b) => b.name === '1/2 in ball nose');
  ok(added && added.id !== 'cat-bn-1-2in', 'the catalogue gave it an id of its own: ' + (added && added.id));
  pick(R, added.id);
  eq(bitCopyState(rec(R), loadBits()), 'same', 'picked in the Roughing: the same copy');
  editBit(added.id, setField('cutlength', '3/4'));
  eq(W('.tt-copies-text').textContent, '1 operation in this design uses this bit. Update it to the new settings?', 'the catalogue\'s bit edited (its cutting length): the question');
  h = histLen();
  app.press(W('.tt-copies-update'));
  eq([rec(R).cutLength, rec(R).cutterShape, histLen(), marks()[0]], [IN('3/4'), 'ballnose', h + 1, [R, false]], 'Update: the Roughing takes the cutting length, one undo step, no mark');
  app.press(W('.tt-catalogue-open'));
  ok(Boolean(W('.tt-cat-row[data-cat="cat-bn-1-2in"] .tt-cat-in')) && !W('.tt-cat-row[data-cat="cat-bn-1-2in"] .tt-cat-add'), 'after the Update the catalogue still says "In My bits" (the same type and size)');
  app.press(W('.tt-catalogue-done'));
  win.close();
} finally {
  saveBits(DEFAULT_BITS.map((b) => ({ ...b })));
  await app.close();
}
console.log(`bit-copy-1085-node: ok (${checks} checks, ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
