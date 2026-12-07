// tests/locked-bits-1112-node.test.js — TASK 1112 (owner 2026-12-03: "In my bit i dont want to change a preprogrammed bit either"; "a bit profile can never be
// edited"; "consider adding more bits in catalogue, and add tabs to the catalogue"; "Diameter and radius"; "Look at common brands library"):
//  1. where a bit came from, declared once (tool-table.js `source`): DEFAULT_BITS and catalogueCopy set it, normalizeBit keeps it (a bad one dropped), the table saves it
//     (v 2); Duplicate makes the user's OWN bit (no source).
//  2. a table stored before (v 1, no source): a bit whose type and sizes ARE a default or catalogue entry reads as pre-programmed (legacySource); every default and
//     every catalogue entry is recognised; anything else stays the user's own; a v 2 table is read as saved (no guessing); reading writes nothing.
//  3. LOCKED: a pre-programmed bit's sizes are refused by the one validation and by the save path even when forced (saveBits on a changed size, a dropped source);
//     EVERY bit's type is refused a change by the save path; the store is unchanged after a refusal. Still saved: its name, unit, cutting length, step depth, notes.
//  4. the user's own bit: its sizes change and save, its type never; New bit makes any type at any size (a 5 mm ball nose, in no catalogue).
//  5. the catalogue: every entry valid (validateBit), ids unique, only its type's fields, no two the same bit, each default matching exactly ONE entry; the 1081 ids
//     kept where a maker sells the bit; its counts per type (the REPORT's).
//  6. the My bits window (happy-dom): a pre-programmed bit's sizes shown and disabled with the plain line; its type shown, never offered for a change (every bit);
//     a forced change of a disabled size is refused under the form; the user's bit edits everything; New bit makes a 5 mm ball nose; Add from catalogue leads
//     (first, primary), New bit second; the catalogue's TABS (one per type, CUTTER_SHAPES order and labels, each lists its type only, Add from a tab, the tab chosen
//     last kept for the session); a bowl bit's two sizes are "Diameter" and "Radius".
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import { listRow } from './helpers/bit-menu.js';
import SettingsManager, { createSettingsManager } from '#core/settings-manager.js';
import { parse as parseUnit } from '#core/units.js';
import * as TT from '../apps/shaper/src/tool-table.js';
import { CUTTER_SHAPES } from '../apps/shaper/src/shaper.js';
import { hintLabel } from '../apps/shaper/src/param-hints.js';
import { createToolTableWindow } from '../apps/shaper/src/tool-table-window.js';

const { DEFAULT_BITS, BIT_CATALOGUE: CAT, TOOL_TABLE_KEY, normalizeBit, validateBit, loadBits, saveBits, catalogueCopy, catalogueMatch, duplicateBit, typeFields } = TT;
let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
SettingsManager.set('LENGTH_PRECISION', null);
const memStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const store = () => createSettingsManager({ storage: memStorage() });
const IN = (t) => parseUnit(t, 'in');
const byId = (id) => CAT.find((e) => e.id === id);
const throws = (fn, re, m) => { assert.throws(fn, re, m); checks++; };
ok(['presetOf', 'isPreset', 'legacySource', 'changeRefusals'].every((f) => typeof TT[f] === 'function'), 'tool-table.js declares presetOf, isPreset, legacySource, changeRefusals');
eq(TT.TOOL_TABLE_VERSION, 2, 'the table is saved as v 2 (it carries each bit\'s source)');

// ── 1. the source ──
{
  eq(DEFAULT_BITS.map((b) => b.source), DEFAULT_BITS.map((b) => ({ kind: 'default', id: b.id })), 'every default bit: source default (its own entry)');
  ok(DEFAULT_BITS.every((b) => TT.isPreset(b) && TT.presetOf(b) === b), 'a default bit is pre-programmed: its entry is itself');
  const s = store();
  ok(loadBits(s).every((b) => TT.isPreset(b)), 'nothing stored: the first-use bits are pre-programmed');
  const table = loadBits(s);
  const copy = catalogueCopy(byId('cat-bowl-3-4in-1-4in'), table);
  eq(copy.source, { kind: 'catalogue', id: 'cat-bowl-3-4in-1-4in' }, 'Add from catalogue: the copy carries its entry');
  ok(TT.isPreset(copy) && TT.presetOf(copy) === byId('cat-bowl-3-4in-1-4in'), 'and is pre-programmed');
  saveBits([...table, copy], s);
  const saved = s.get(TOOL_TABLE_KEY);
  eq([saved.v, saved.bits.map((b) => b.source)], [2, [...DEFAULT_BITS.map((b) => ({ kind: 'default', id: b.id })), { kind: 'catalogue', id: 'cat-bowl-3-4in-1-4in' }]], 'saved: v 2, every bit with its source');
  eq(normalizeBit({ ...copy, source: { kind: 'brand', id: 'x' } }).source, undefined, 'a source of an unknown kind is dropped');
  eq(normalizeBit({ ...copy, source: 'cat-bowl-3-4in-1-4in' }).source, undefined, 'a source that is not { kind, id } is dropped');
  eq(TT.presetOf({ ...copy, source: { kind: 'catalogue', id: 'cat-gone' } }), null, 'an entry no longer in the catalogue: not pre-programmed');
  const dup = duplicateBit(copy, [...table, copy]);
  eq([dup.source, TT.isPreset(dup), dup.name, dup.type, dup.diameter, dup.cornerRadius], [undefined, false, '3/4 in bowl bit, 1/4 in radius copy', 'bowl', IN('3/4'), IN('1/4')], 'Duplicate of a pre-programmed bit: the user\'s OWN copy (no source), same type and sizes');
  console.log('1 the source: ok');
}

// ── 2. a table stored before (v 1) ──
{
  let n = 0;
  for (const [kind, list] of [['default', DEFAULT_BITS], ['catalogue', CAT]]) {
    for (const e of list) {
      const { source, ...plain } = normalizeBit(e); // eslint-disable-line no-unused-vars
      const legacy = { ...plain, id: `old-${n}`, name: `old ${n}`, unit: e.unit === 'in' ? 'mm' : 'in' }; // another id, name and unit: its sizes are what count
      const src = TT.legacySource(legacy);
      ok(src && (kind === 'default' ? src.kind === 'default' && src.id === e.id : (src.kind === 'catalogue' && src.id === e.id) || (src.kind === 'default' && catalogueMatch(e, DEFAULT_BITS.map((b) => ({ ...b }))))), `${e.id}: recognised by its sizes (${JSON.stringify(src)})`);
      n++;
    }
  }
  console.log(`2 legacy rule: recognises ${DEFAULT_BITS.length} of ${DEFAULT_BITS.length} default entries and ${CAT.length} of ${CAT.length} catalogue entries`);
  const s = store();
  const old = [
    { id: 'em-1-8in', name: '1/8 in end mill', type: 'endmill', unit: 'in', diameter: IN('1/8') }, // the old default, never changed
    { id: 'bit-6', name: 'my bowl', type: 'bowl', unit: 'in', diameter: IN('3/4'), cornerRadius: IN('1/4') }, // an old catalogue copy (or typed: the same bit)
    { id: 'bit-7', name: '5 mm ball', type: 'ballnose', unit: 'mm', diameter: 5 }, // his own size
    { id: 'bit-8', name: '1/8 upcut', type: 'endmill', unit: 'in', diameter: IN('1/8') + 0.01 }, // close, not equal
  ];
  s.set(TOOL_TABLE_KEY, { v: 1, bits: old }, { persist: 'local' });
  const before = JSON.stringify(s.get(TOOL_TABLE_KEY));
  eq(loadBits(s).map((b) => b.source || null), [{ kind: 'default', id: 'em-1-8in' }, { kind: 'catalogue', id: 'cat-bowl-3-4in-1-4in' }, null, null], 'v 1: the default and the catalogue sizes pre-programmed; his own sizes stay his');
  eq(JSON.stringify(s.get(TOOL_TABLE_KEY)), before, 'reading wrote nothing');
  const v2 = store();
  v2.set(TOOL_TABLE_KEY, { v: 2, bits: [{ id: 'mine', name: 'my 1/4', type: 'endmill', unit: 'in', diameter: IN('1/4') }] }, { persist: 'local' });
  eq(loadBits(v2)[0].source, undefined, 'v 2: a bit saved without a source is the user\'s own, even with a catalogue size (New bit)');
  console.log('2 the stored table before: ok');
}

// ── 3. locked ──
{
  const s = store();
  const table = loadBits(s);
  const bowl = catalogueCopy(byId('cat-bowl-1-2in'), table), tbn = catalogueCopy(byId('cat-tbn-1-8in-3.6-1-4in'), [...table, bowl]), v = catalogueCopy(byId('cat-vbit-1-4in-60-02'), [...table, bowl, tbn]);
  saveBits([...table, bowl, tbn, v], s);
  const stored = () => JSON.stringify(s.get(TOOL_TABLE_KEY));
  const LOCK = 'A pre-programmed bit’s size can’t be changed. Duplicate it to make your own.';
  for (const b of [table[1], bowl, tbn, v]) {
    for (const f of typeFields(b.type)) {
      const changed = { ...b, [f]: b[f] * 1.25 };
      ok(validateBit(changed).includes(LOCK), `${b.name}: its ${f} changed: refused by the validation`);
      const was = stored();
      throws(() => saveBits(loadBits(s).map((x) => (x.id === b.id ? changed : x)), s), /pre-programmed bit’s size/, `${b.name}: its ${f} changed, saved by force: refused`);
      eq(stored(), was, `${b.name} (${f}): the store unchanged`);
    }
  }
  const was = stored();
  throws(() => saveBits(loadBits(s).map((x) => (x.id === bowl.id ? { ...x, source: undefined, diameter: IN('5/8') } : x)), s), /stays pre-programmed/, 'its source dropped (to unlock it): refused');
  throws(() => saveBits(loadBits(s).map((x) => (x.id === 'em-1-4in' ? { ...x, type: 'ballnose' } : x)), s), /type can’t be changed/, 'a default end mill made a ball nose (the same diameter): refused');
  eq(stored(), was, 'the store unchanged');
  // still editable: name, unit, cutting length, step depth, notes
  const edited = { ...loadBits(s).find((x) => x.id === bowl.id), name: 'tray bit', unit: 'mm', cutLength: IN('1/2'), stepDepth: IN('1/16'), notes: 'sharp' };
  eq(validateBit(edited), [], 'a pre-programmed bit with its name, unit, cutting length, step depth and notes changed: valid');
  saveBits(loadBits(s).map((x) => (x.id === bowl.id ? edited : x)), s);
  const back = loadBits(s).find((x) => x.id === bowl.id);
  eq([back.name, back.unit, back.cutLength, back.stepDepth, back.notes, back.diameter, back.cornerRadius, back.source], ['tray bit', 'mm', IN('1/2'), IN('1/16'), 'sharp', IN('1/2'), IN('1/8'), { kind: 'catalogue', id: 'cat-bowl-1-2in' }], 'saved: those changed, its sizes and source kept');
  console.log('3 locked: ok');
}

// ── 4. the user's own bit ──
{
  const s = store();
  const mine = { id: 'bit-9', name: '5 mm ball nose', type: 'ballnose', unit: 'mm', diameter: 5 };
  ok(!CAT.some((e) => catalogueMatch(e, [mine])), 'a 5 mm ball nose is in no catalogue');
  eq(validateBit(mine), [], 'New bit: a 5 mm ball nose is valid');
  saveBits([...loadBits(s), mine], s);
  ok(!TT.isPreset(loadBits(s).find((x) => x.id === 'bit-9')), 'saved: the user\'s own (not pre-programmed)');
  saveBits(loadBits(s).map((x) => (x.id === 'bit-9' ? { ...x, diameter: 4.5 } : x)), s);
  eq(loadBits(s).find((x) => x.id === 'bit-9').diameter, 4.5, 'its size changes and saves');
  throws(() => saveBits(loadBits(s).map((x) => (x.id === 'bit-9' ? { ...x, type: 'endmill' } : x)), s), /type can’t be changed/, 'its type: refused');
  eq(TT.changeRefusals({ ...mine, type: 'endmill' }, mine), ['A bit’s type can’t be changed. Make a new bit of the other type.'], 'the plain line');
  eq(TT.changeRefusals(mine, null), [], 'a new bit: any type');
  console.log('4 the user\'s bit: ok');
}

// ── 5. the catalogue ──
const COUNTS = Object.fromEntries(CUTTER_SHAPES.map((t) => [t.id, CAT.filter((e) => e.type === t.id).length]));
{
  eq(new Set(CAT.map((e) => e.id)).size, CAT.length, 'ids unique');
  eq(CAT.flatMap((e, i) => validateBit(e, CAT.slice(0, i)).map((w) => `${e.id}: ${w}`)), [], 'every entry valid by validateBit (and its name used once)');
  for (const e of CAT) eq(normalizeBit(e), { ...e }, `${e.id}: its type's fields only`);
  eq(CAT.filter((e, i) => CAT.some((o, j) => j !== i && catalogueMatch(o, [e]))).map((e) => e.id), [], 'no two entries are the same bit (type and sizes)');
  for (const d of DEFAULT_BITS) eq(CAT.filter((e) => catalogueMatch(e, [d])).map((e) => e.id), [`cat-${d.id}`], `${d.id}: exactly ONE catalogue entry is it`);
  const kept1081 = ['em-1-16in', 'em-1-8in', 'em-3-16in', 'em-1-4in', 'em-3-8in', 'em-1-2in', 'em-3mm', 'em-6mm', 'em-8mm', 'bn-1-16in', 'bn-1-8in', 'bn-1-4in', 'bn-1-2in', 'bn-3mm', 'bn-6mm', 'bowl-1-4in', 'bowl-1-2in', 'vbit-30', 'vbit-60', 'vbit-90'].map((x) => `cat-${x}`);
  ok(kept1081.every((id) => byId(id)), 'the 1081 ids a maker sells: kept');
  eq(['cat-vbit-120', 'cat-tbn-1-32in', 'cat-tbn-1-16in', 'cat-tbn-0.5mm', 'cat-tem-1-16in', 'cat-tem-1mm'].filter((id) => byId(id)), [], 'the 1081 entries no maker sells: dropped');
  eq(['1/8', '1/4', '3/8', '1/2', '5/8', '3/4', '1'].map((f) => Boolean(byId(`cat-em-${f.replace('/', '-')}in`))), [true, true, true, true, true, true, true], 'end mills every 1/8 in to 1 in the makers sell (7/8 in: none found)');
  ok(CAT.filter((e) => e.type === 'bowl').every((e) => e.cornerRadius < e.diameter / 2 && / bowl bit, .+ radius$/.test(e.name)), 'bowl bits: a real radius, named "… bowl bit, … radius"');
  const SHANKS = [IN('1/8'), IN('1/4'), 6, 8];
  ok(CAT.filter((e) => typeFields(e.type).includes('shankDiameter')).every((e) => SHANKS.includes(e.shankDiameter)), 'every tapered bit on a shank the Origin takes');
  ok(CAT.every((e) => (TT.bitToolDia(e) <= IN('1') + 1e-9)), 'no cutter over 1 in');
  eq(COUNTS, { endmill: 21, ballnose: 12, bowl: 4, vbit: 38, taperball: 21, taperflat: 5 }, 'the counts per type');
  console.log(`5 the catalogue: ${CAT.length} entries ${JSON.stringify(COUNTS)}: ok`);
}

// ── 6. the window ──
const app = await open({ host: 'shaper' });
try {
  const doc = app.document;
  const s = store();
  const tt = createToolTableWindow({ doc, settings: s });
  const d = tt.dialog, q = (sel) => d.querySelector(sel), qa = (sel) => [...d.querySelectorAll(sel)], P = { q, qa, press: (e) => e.click() }; // TASK 1148: P: the list's rows through their type's tab
  const submit = () => q('.tt-save').form.dispatchEvent(new app.window.Event('submit', { cancelable: true, bubbles: true }));
  const setVal = (sel, v) => { const i = q(sel); i.value = v; i.dispatchEvent(new app.window.Event('input')); i.dispatchEvent(new app.window.Event('change')); };
  tt.open();
  // the list's actions: the catalogue leads
  const acts = qa('.tt-list-actions button');
  eq(acts.map((b) => [b.textContent, b.classList.contains('sync-btn-primary')]), [['Add from catalogue', true], ['New bit', false]], 'Add from catalogue first and primary, New bit second');
  // Add the 3/4 in bowl bit from its tab
  q('.tt-catalogue-open').click();
  eq(qa('.tt-cat-tab').map((b) => [b.dataset.type, b.textContent]), CUTTER_SHAPES.map((t) => [t.id, hintLabel(`cutterShape:${t.id}`).replace(/^./, (c) => c.toUpperCase())]), 'one tab per type: the CUTTER_SHAPES order and labels');
  eq(qa('.tt-cat-tab').map((b) => b.textContent), ['End mill', 'Ball nose', 'Bowl bit', 'V-bit', 'Tapered ball nose', 'Tapered end mill'], 'the tab names');
  eq([q('.tt-cat-tabs').getAttribute('role'), qa('.tt-cat-tab').every((b) => b.getAttribute('role') === 'tab' && b.classList.contains('cut-tab')), q('.tt-cat-tabs').classList.contains('cut-tabs')], ['tablist', true, true], 'the operation card\'s tab bar (cut-tabs / cut-tab, the tablist pattern)');
  for (const t of CUTTER_SHAPES) {
    q(`.tt-cat-tab[data-type="${t.id}"]`).click();
    const rows = qa('.tt-cat-row').map((r) => r.dataset.cat);
    eq(rows, CAT.filter((e) => e.type === t.id).map((e) => e.id), `the ${t.id} tab lists its type only`);
    eq(qa('.tt-cat-tab').filter((b) => b.getAttribute('aria-selected') === 'true').map((b) => b.dataset.type), [t.id], `${t.id}: its tab selected`);
  }
  q('.tt-cat-tab[data-type="bowl"]').click();
  q('.tt-cat-row[data-cat="cat-bowl-3-4in-1-4in"] .tt-cat-add').click();
  ok(q('.tt-cat-row[data-cat="cat-bowl-3-4in-1-4in"] .tt-cat-in'), 'Add from the Bowl tab: In My bits');
  const added = loadBits(s).at(-1);
  eq([added.name, added.source], ['3/4 in bowl bit, 1/4 in radius', { kind: 'catalogue', id: 'cat-bowl-3-4in-1-4in' }], 'added: pre-programmed');
  q('.tt-catalogue-done').click();
  tt.close(); tt.open(); q('.tt-catalogue-open').click();
  eq(qa('.tt-cat-tab.is-active').map((b) => b.dataset.type), ['bowl'], 'the tab chosen last is kept (the window closed and opened again)');
  // TASK 1118: the arrow keys along the type tabs (the ONE tab-keys helper): Right from the last wraps to the first, Left from the first wraps to the last
  const key = (k) => q('.tt-cat-tabs').dispatchEvent(new app.window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const types = CUTTER_SHAPES.map((t) => t.id), activeType = () => qa('.tt-cat-tab.is-active').map((b) => b.dataset.type);
  q(`.tt-cat-tab[data-type="${types.at(-1)}"]`).click(); key('ArrowRight');
  eq([activeType(), doc.activeElement.dataset.type], [[types[0]], types[0]], 'Right from the last tab wraps to the first, and takes the focus');
  key('ArrowLeft');
  eq([activeType(), doc.activeElement.dataset.type], [[types.at(-1)], types.at(-1)], 'Left from the first tab wraps to the last, and takes the focus');
  key('ArrowLeft'); eq(activeType(), [types.at(-2)], 'Left moves to the previous tab');
  key('Home'); eq(activeType(), [types.at(-2)], 'other keys do nothing');
  q('.tt-cat-tab[data-type="bowl"]').click();
  q('.tt-catalogue-done').click();
  // edit it: the sizes locked, the plain line; Diameter and Radius; the type shown, not offered
  listRow(P, added.id).querySelector('.tt-edit').click();
  eq(qa('.tt-sizes .sync-field').map((f) => [f.dataset.field, f.querySelector('label').textContent, f.querySelector('input').disabled]), [['diameter', 'Diameter', true], ['cornerRadius', 'Radius', true]], 'a bowl bit: Diameter and Radius, shown, not editable');
  eq([q('#tt-diameter').value, q('#tt-cornerRadius').value], ['3/4', '1/4'], 'its sizes shown');
  eq([q('.tt-preset-note').hidden, q('.tt-preset-note').textContent], [false, 'Pre-programmed bit: its size can’t be changed. Duplicate it to make your own.'], 'the plain line under the locked sizes');
  eq([q('.tt-type-field').hidden, qa('.tt-types .tt-type').map((c) => [c.tagName, c.dataset.type, c.textContent]), qa('.tt-types button, .tt-types [role="radio"]').length], [false, [['SPAN', 'bowl', 'bowl bit']], 0], 'its type shown (one chip, not a button): never offered for a change');
  // the editable fields save
  setVal('#tt-name', 'tray 3/4'); setVal('#tt-cutlength', '5/8'); setVal('#tt-stepdepth', '1/8'); setVal('#tt-notes', 'carbide');
  submit();
  const after = loadBits(s).find((b) => b.id === added.id);
  eq([q('.tt-form').hidden, after.name, after.cutLength, after.stepDepth, after.notes, after.diameter], [true, 'tray 3/4', IN('5/8'), IN('1/8'), 'carbide', IN('3/4')], 'its name, cutting length, step depth and notes saved; its diameter kept');
  // a forced change of a locked size (the disabled input enabled by hand): refused under the form, nothing saved
  listRow(P, added.id).querySelector('.tt-edit').click();
  q('#tt-diameter').disabled = false; setVal('#tt-diameter', '1');
  const was = JSON.stringify(s.get(TOOL_TABLE_KEY));
  submit();
  eq([q('.tt-form').hidden, q('.tt-refusals').textContent], [false, 'A pre-programmed bit’s size can’t be changed. Duplicate it to make your own.'], 'forced: refused under the form');
  eq(JSON.stringify(s.get(TOOL_TABLE_KEY)), was, 'nothing saved');
  q('.tt-cancel').click();
  // a default bit: locked too
  listRow(P, 'em-1-4in').querySelector('.tt-edit').click();
  eq([q('#tt-diameter').disabled, q('.tt-preset-note').hidden], [true, false], 'a default bit: its diameter locked too');
  q('.tt-cancel').click();
  // Duplicate: the user's own copy, its sizes editable, its type still shown only
  listRow(P, added.id).querySelector('.tt-dup').click();
  const dup = loadBits(s).find((b) => b.name === 'tray 3/4 copy');
  ok(dup && !dup.source, 'Duplicate: the user\'s own copy');
  listRow(P, dup.id).querySelector('.tt-edit').click();
  eq([q('#tt-diameter').disabled, q('#tt-cornerRadius').disabled, q('.tt-preset-note').hidden, qa('.tt-types .tt-type').length], [false, false, true, 1], 'its sizes editable, no line, its type shown');
  setVal('#tt-cornerRadius', '3/16'); submit();
  eq(loadBits(s).find((b) => b.id === dup.id).cornerRadius, IN('3/16'), 'its radius changed and saved');
  // New bit: a 5 mm ball nose (in no catalogue)
  q('.tt-add').click();
  q('.tt-template[data-type="ballnose"]').click();
  ok(q('.tt-type-field').hidden && !q('#tt-diameter').disabled, 'New bit: its type picked from the templates, its size editable');
  q('.tt-unit-btn[data-unit="mm"]').click();
  setVal('#tt-diameter', '5');
  eq(q('#tt-name').value, '5 mm ball nose', 'the suggested name');
  submit();
  const five = loadBits(s).find((b) => b.name === '5 mm ball nose');
  eq([five && five.type, five && five.diameter, five && five.source], ['ballnose', 5, undefined], 'New bit: a 5 mm ball nose, the user\'s own');
  // the New bit's own form, opened again: its type shown, not offered; its size editable
  listRow(P, five.id).querySelector('.tt-edit').click();
  eq([q('.tt-type-field').hidden, qa('.tt-types button').length, q('#tt-diameter').disabled], [false, 0, false], 'opened again: its type shown, not offered; its size editable');
  q('.tt-cancel').click();
  tt.close(); d.remove();
  console.log('6 the window: ok');
} finally {
  SettingsManager.set(TOOL_TABLE_KEY, null, { persist: 'local' });
  await app.close?.();
}
console.log(`locked-bits-1112-node: ${checks} checks pass; catalogue ${CAT.length} entries ${JSON.stringify(COUNTS)}`);
