// tests/bit-catalogue-1081-node.test.js — TASK 1081 (owner 2026-11-30: "in the tool table, can you add common tools to add and I'll decide which I want to add in my
// table"): Shaper's My bits gets a CATALOGUE of common bits to ADD from, and the cut card's Bit menu shows each bit's SHAPE and type.
//  1. the catalogue (tool-table.js BIT_CATALOGUE): one frozen list, ids 'cat-...', grouped by type (the CUTTER_SHAPES order); every entry a valid BIT of its type
//     (every size field present and in range), its lengths the units parser's base mm of its size as written, its name its size + its type; the sizes asked for.
//  2. nothing is added by itself: DEFAULT_BITS (first use) exactly as before; nothing stored = the defaults, no catalogue bit; opening My bits and its catalogue
//     writes nothing; a stored table is never touched.
//  3. which entries are "in My bits" (catalogueMatch: the same type and sizes, whatever the name or unit) and the copy an Add makes (catalogueCopy: its own id).
// TASK 1112 adapted this file: the catalogue is the makers' (tests/bit-catalogue-1112-node.test.js checks its lists); a name may add what tells two entries apart
// (a V-bit's flat, a tapered bit's shank); a copy carries its `source` (pre-programmed: its size field shown, not editable); the window shows one TAB per type.
//  4. the My bits window (happy-dom): Add from catalogue lists the entries under their type with their glyph and size; an entry already in the table says
//     "In My bits" (no Add); Add puts a copy in the table (its own id, editable / deletable), the entry then says In My bits; deleting the copy offers Add again.
//  5. the cut card's Bit menu: each row's glyph is its type's shape picture; the type is said where the name does not say it; picking a catalogue-added ball nose
//     stores cutterShape 'ballnose', the card's Bit and Cutter shape rows and the tool change say ball nose.
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import { worldToScreen } from '#ui/coords.js';
import SettingsManager, { createSettingsManager } from '#core/settings-manager.js';
import { parse as parseUnit } from '#core/units.js';
import * as TT from '../apps/shaper/src/tool-table.js';
import { CUTTER_SHAPES } from '../apps/shaper/src/shaper.js';
import { bitProfilePath } from '../apps/shaper/src/bit-profile.js'; // TASK 1129: a bit's picture is DRAWN from its profile
import { planEntries } from '../apps/shaper/src/cut-plan.js';
import { storeOps } from '../apps/shaper/src/operations-store.js';
import { describeOperations, toolOf } from '../apps/shaper/src/operations.js';
import { createToolTableWindow } from '../apps/shaper/src/tool-table-window.js';
import { cardTypeOf } from './helpers/card-type.js'; // TASK 1105: the card's title names the type (no cut type row)
import { elOf, menuRows } from './bit-menu-1148.js'; // TASK 1148

const { DEFAULT_BITS, validateBit, normalizeBit, loadBits, saveBits, suggestBitName, bitLengthText, typeFields, TOOL_TABLE_KEY } = TT;
let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
SettingsManager.set('LENGTH_PRECISION', null);
const memStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const IN = (t) => parseUnit(t, 'in');
const MM = (t) => parseUnit(t, 'mm');

const CAT = TT.BIT_CATALOGUE;
ok(Array.isArray(CAT) && CAT.length > 0, 'tool-table.js declares BIT_CATALOGUE');
ok(typeof TT.catalogueMatch === 'function' && typeof TT.catalogueCopy === 'function' && typeof TT.nameSaysType === 'function', 'and catalogueMatch, catalogueCopy, nameSaysType');
const byId = (id) => CAT.find((e) => e.id === id);
// a shape picture compared by its path (the d): the bit's drawn profile (TASK 1129: bit-profile.js, the one drawing) vs an <svg> on the page
const iconOf = (bit) => [bitProfilePath(normalizeBit(bit))];
const pathsOf = (svg) => (svg ? [...svg.querySelectorAll('path')].map((pa) => pa.getAttribute('d')) : null);

// ── 1. the catalogue ──
{
  ok(Object.isFrozen(CAT) && CAT.every((e) => Object.isFrozen(e)), 'frozen: the list and each entry');
  eq(new Set(CAT.map((e) => e.id)).size, CAT.length, 'ids unique');
  ok(CAT.every((e) => /^cat-[a-z0-9.-]+$/.test(e.id)), 'ids are cat-...');
  const order = CUTTER_SHAPES.map((s) => s.id);
  const runs = CAT.map((e) => e.type).filter((t, i, a) => i === 0 || a[i - 1] !== t);
  eq(runs, order, 'grouped by type, every type once, in the CUTTER_SHAPES order');
  eq(CAT.flatMap((e, i) => validateBit(e, CAT.slice(0, i))), [], 'every entry is a valid BIT (its sizes in range, its name used once)');
  for (const e of CAT) {
    eq(normalizeBit(e), { ...e }, `${e.id}: exactly the BIT form of its type (no extra field, none missing)`);
    ok(typeFields(e.type).every((f) => typeof e[f] === 'number' && e[f] > 0), `${e.id}: every size field of its type present`);
    for (const f of typeFields(e.type).filter((x) => !/angle/i.test(x))) eq(parseUnit(bitLengthText(e[f], e.unit), e.unit), e[f], `${e.id}.${f}: the units parser's base mm of its size as shown (${bitLengthText(e[f], e.unit)} ${e.unit})`);
    ok(e.name.startsWith(suggestBitName(e)) && /^(, \S+ (in|mm) (tip|shank))?$/.test(e.name.slice(suggestBitName(e).length)), `${e.id}: its name is its size + its type (TASK 1112: + its flat tip or its shank): ${e.name}`);
    ok(!('cutLength' in e), `${e.id}: no cutting length assumed`);
    ok(TT.nameSaysType(e), `${e.id}: its name says its type`);
  }
  const sizes = (type, unit, f = 'diameter') => CAT.filter((e) => e.type === type && e.unit === unit).map((e) => e[f]);
  ok(['1/16', '1/8', '3/16', '1/4', '3/8', '1/2'].map(IN).every((d) => sizes('endmill', 'in').includes(d)), 'end mills: 1/16 1/8 3/16 1/4 3/8 1/2 in (still)');
  ok([3, 6, 8].every((d) => sizes('endmill', 'mm').includes(d)), 'end mills: 3 6 8 mm (still)');
  ok(['1/16', '1/8', '1/4', '1/2'].map(IN).every((d) => sizes('ballnose', 'in').includes(d)), 'ball nose: 1/16 1/8 1/4 1/2 in (still)');
  eq(sizes('ballnose', 'mm'), [3, 6], 'ball nose: 3 6 mm');
  ok([30, 60, 90].every((a) => CAT.some((e) => e.type === 'vbit' && e.angle === a)), 'V-bits: 30 60 90 degrees among them');
  ok(CAT.filter((e) => e.type === 'vbit').every((e) => e.tipWidth > 0 && e.tipWidth < 2.3 && e.tipWidth < e.diameter && e.diameter >= IN('1/8')), 'each V-bit: a flat tip (TASK 1112: the makers\' flats, up to 0.09 in) and a real diameter');
  const SHANKS = [IN('1/8'), IN('1/4'), MM('6'), MM('8')];
  const tapered = CAT.filter((e) => e.type === 'taperball' || e.type === 'taperflat');
  ok(tapered.every((e) => SHANKS.includes(e.shankDiameter)), 'every tapered bit on a shank the Origin takes (1/8 in, 1/4 in, 6 mm, 8 mm)');
  ok(CAT.filter((e) => e.type === 'taperball').length >= 3, 'tapered ball noses (TASK 1112: the makers\' carving bits)');
  ok(CAT.filter((e) => e.type === 'taperflat').length >= 1, 'a tapered end mill or two');
  ok([[IN('1/4'), IN('1/16')], [IN('1/2'), IN('1/8')]].every(([d, r]) => CAT.some((e) => e.type === 'bowl' && e.diameter === d && e.cornerRadius === r)), 'bowl bits: 1/4 in (1/16 in radius), 1/2 in (1/8 in radius) among them');
  ok(CAT.filter((e) => e.type === 'bowl').every((e) => TT.bitNote(e) === null), 'a real corner (less than half the diameter: not a ball nose)');
  eq(['cat-bn-1-8in', 'cat-vbit-60', 'cat-tbn-1-32in-6.2-1-4in'].map((id) => byId(id).name), ['1/8 in ball nose', '1/2 in 60° V-bit', '1/32 in 6.2° tapered ball nose, 1/4 in shank'], 'names as the window suggests them (TASK 1112: a tapered bit with its shank)');
  console.log(`1 the catalogue (${CAT.length} bits): ok`);
}

// ── 2. nothing is added by itself ──
{
  eq(DEFAULT_BITS.map((b) => [b.id, b.name, b.type, b.unit, b.diameter]), [
    ['em-1-16in', '1/16 in end mill', 'endmill', 'in', IN('1/16')], ['em-1-8in', '1/8 in end mill', 'endmill', 'in', IN('1/8')], ['em-1-4in', '1/4 in end mill', 'endmill', 'in', IN('1/4')],
    ['em-3-8in', '3/8 in end mill', 'endmill', 'in', IN('3/8')], ['em-1-2in', '1/2 in end mill', 'endmill', 'in', IN('1/2')],
  ], 'DEFAULT_BITS: exactly the five inch end mills (unchanged)');
  const fresh = createSettingsManager({ storage: memStorage() });
  eq(loadBits(fresh).map((b) => b.id), DEFAULT_BITS.map((b) => b.id), 'nothing stored: the defaults, no catalogue bit');
  eq(fresh.get(TOOL_TABLE_KEY), null, 'and reading writes nothing');
  console.log('2 nothing added by itself (model): ok');
}

// ── 3. in My bits, and the copy ──
{
  const bn = byId('cat-bn-1-8in'), em = byId('cat-em-1-8in');
  eq(TT.catalogueMatch(em, DEFAULT_BITS.map((b) => ({ ...b }))).id, 'em-1-8in', 'the default 1/8 in end mill IS the catalogue\'s');
  eq(TT.catalogueMatch(bn, DEFAULT_BITS.map((b) => ({ ...b }))), null, 'no ball nose in the defaults: a 1/8 in end mill is not a 1/8 in ball nose');
  eq(TT.catalogueMatch(em, [{ id: 'x', name: '1/8 upcut', type: 'endmill', unit: 'in', diameter: IN('1/8') }]).id, 'x', 'a renamed copy is still that bit (the same type and sizes)');
  eq(TT.catalogueMatch(byId('cat-em-1-4in'), [{ id: 'y', name: 'six thirty-five', type: 'endmill', unit: 'mm', diameter: 6.35 }]).id, 'y', 'whatever its unit: 6.35 mm is 1/4 in');
  eq(TT.catalogueMatch(byId('cat-vbit-60'), [{ ...byId('cat-vbit-60'), id: 'v', tipWidth: 0.508 }]), null, 'another tip width: another V-bit');
  const table = DEFAULT_BITS.map((b) => ({ ...b }));
  const copy = TT.catalogueCopy(bn, table);
  eq(copy, { ...bn, id: 'bit-6', source: { kind: 'catalogue', id: 'cat-bn-1-8in' } }, 'the copy: the entry\'s bit with its own new id (TASK 1112: and its source)');
  ok(!copy.id.startsWith('cat-') && !table.some((b) => b.id === copy.id), 'an id of the table, not the catalogue\'s');
  eq(byId('cat-bn-1-8in').id, 'cat-bn-1-8in', 'the entry itself unchanged');
  eq(TT.catalogueCopy(bn, [...table, { id: 'z', name: '1/8 in ball nose', type: 'endmill', unit: 'in', diameter: 1 }]).name, '1/8 in ball nose 2', 'its name already used by another bit: the first free "name 2"');
  eq(TT.duplicateBit(table[1], table).name, '1/8 in end mill copy', 'Duplicate names as before');
  console.log('3 match and copy: ok');
}

const app = await open({ host: 'shaper' });
try {
  const doc = app.document;
  // ── 4. the My bits window ──
  {
    const store = memStorage(), s = createSettingsManager({ storage: store });
    const changes = [];
    const tt = createToolTableWindow({ doc, settings: s, onChange: (bits) => changes.push(bits.length) });
    const d = tt.dialog, q = (sel) => d.querySelector(sel), qa = (sel) => [...d.querySelectorAll(sel)];
    tt.open();
    eq(qa('.tt-row').length, 5, 'first use: the five defaults listed');
    eq(q('.tt-catalogue-open').textContent, 'Add from catalogue', 'the list\'s Add from catalogue button');
    ok(q('.tt-catalogue').hidden, 'the catalogue is not shown until asked');
    q('.tt-catalogue-open').click();
    ok(!q('.tt-catalogue').hidden && q('.tt-list').hidden && q('.tt-list-actions').hidden, 'Add from catalogue: the catalogue replaces the list');
    eq(qa('.tt-cat-tab').map((g) => g.dataset.type), CUTTER_SHAPES.map((t) => t.id), 'TASK 1112: a tab per type (the CUTTER_SHAPES order)');
    eq(qa('.tt-cat-tab').map((e) => e.textContent), ['End mill', 'Ball nose', 'Bowl bit', 'V-bit', 'Tapered ball nose', 'Tapered end mill'], 'each tab named by its type');
    const tabRows = CUTTER_SHAPES.flatMap((t) => { q(`.tt-cat-tab[data-type="${t.id}"]`).click(); return qa('.tt-cat-row').map((r) => [r.dataset.cat, pathsOf(r.querySelector('svg.bit-prof'))]); });
    eq(tabRows.map((r) => r[0]), CAT.map((e) => e.id), 'every catalogue entry, once, under its type\'s tab');
    eq(tabRows.map((r) => r[1]), CAT.map((e) => iconOf(e)), 'each entry with its own drawn profile');
    const rowOf = (id) => { q(`.tt-cat-tab[data-type="${byId(id).type}"]`).click(); return q(`.tt-cat-row[data-cat="${id}"]`); }; // its type's tab, then its row
    eq([rowOf('cat-bn-1-8in').querySelector('.tt-row-name').textContent, rowOf('cat-bn-1-8in').querySelector('.tt-row-size').textContent], ['1/8 in ball nose', '1/8 in (3.175 mm)'], 'its name and its size');
    const inMyBits = () => CUTTER_SHAPES.flatMap((t) => { q(`.tt-cat-tab[data-type="${t.id}"]`).click(); return qa('.tt-cat-row').filter((r) => r.querySelector('.tt-cat-in')).map((r) => r.dataset.cat); });
    eq(inMyBits(), ['cat-em-1-16in', 'cat-em-1-8in', 'cat-em-1-4in', 'cat-em-3-8in', 'cat-em-1-2in'], 'the defaults\' five end mills: "In My bits"');
    ok(!rowOf('cat-em-1-8in').querySelector('.tt-cat-add') && rowOf('cat-em-1-8in').querySelector('.tt-cat-in').textContent === 'In My bits', 'an entry in My bits: no Add (adding twice is avoided)');
    eq(s.get(TOOL_TABLE_KEY), null, 'opening My bits and its catalogue wrote nothing (nothing added by itself)');
    eq(changes, [], 'no change told');
    rowOf('cat-bn-1-8in').querySelector('.tt-cat-add').click();
    const stored = s.get(TOOL_TABLE_KEY).bits;
    eq(stored.map((b) => b.id), [...DEFAULT_BITS.map((b) => b.id), 'bit-6'], 'Add: the table = the five + the copy, with its own id');
    eq(stored[5], { ...normalizeBit(byId('cat-bn-1-8in')), id: 'bit-6', source: { kind: 'catalogue', id: 'cat-bn-1-8in' } }, 'the copy: the catalogue bit, exactly (type ballnose, 1/8 in in base mm; TASK 1112: its source)');
    eq(changes, [6], 'the change told once');
    ok(!q('.tt-catalogue').hidden, 'the catalogue stays open (add several)');
    ok(inMyBits().includes('cat-bn-1-8in') && !rowOf('cat-bn-1-8in').querySelector('.tt-cat-add'), 'the entry now says In My bits');
    q('.tt-catalogue-done').click();
    ok(q('.tt-catalogue').hidden && !q('.tt-list').hidden, 'Done: back to the list');
    const added = q('.tt-row[data-bit="bit-6"]');
    ok(added && added.querySelector('.tt-row-name').textContent === '1/8 in ball nose' && added.querySelector('.tt-edit') && added.querySelector('.tt-del'), 'the copy is listed, with Edit and Delete as any bit');
    added.querySelector('.tt-edit').click();
    eq([d.querySelector('#tt-diameter').value, d.querySelector('#tt-diameter').disabled], ['1/8', true], 'its form shows its size (TASK 1112: pre-programmed: shown, not editable)');
    q('.tt-cancel').click();
    q('.tt-row[data-bit="bit-6"] .tt-del').click();
    eq(s.get(TOOL_TABLE_KEY).bits.map((b) => b.id), DEFAULT_BITS.map((b) => b.id), 'deletable');
    q('.tt-catalogue-open').click();
    ok(rowOf('cat-bn-1-8in').querySelector('.tt-cat-add'), 'deleted: the catalogue offers its Add again');
    tt.close(); d.remove();
    // a stored table is never touched by opening the window and its catalogue
    const store2 = memStorage(), s2 = createSettingsManager({ storage: store2 });
    s2.set(TOOL_TABLE_KEY, { v: 1, bits: [{ id: 'mine', name: 'my 3 mm', type: 'endmill', unit: 'mm', diameter: 3 }] }, { persist: 'local' });
    const before = JSON.stringify(s2.get(TOOL_TABLE_KEY));
    const tt2 = createToolTableWindow({ doc, settings: s2 });
    tt2.open(); tt2.dialog.querySelector('.tt-catalogue-open').click();
    eq([...tt2.dialog.querySelectorAll('.tt-cat-row')].filter((r) => r.querySelector('.tt-cat-in')).map((r) => r.dataset.cat), ['cat-em-3mm'], 'a stored table: its own 3 mm end mill is in My bits (whatever its name; the End mill tab)');
    tt2.close();
    eq(JSON.stringify(s2.get(TOOL_TABLE_KEY)), before, 'a stored table: untouched by opening My bits and its catalogue');
    tt2.dialog.remove();
    console.log('4 the window: ok');
  }

  // ── 5. the Bit menu: the shape picture and the type; a catalogue ball nose picked ──
  {
    const st = app.state, q = (sel) => doc.querySelector(sel), qa = (sel) => [...doc.querySelectorAll(sel)];
    const table = DEFAULT_BITS.map((b) => ({ ...b }));
    const bn = TT.catalogueCopy(byId('cat-bn-1-8in'), table); table.push(bn);
    table.push({ id: 'bit-up', name: '1/8 upcut', type: 'endmill', unit: 'in', diameter: IN('1/8') });
    table.push({ id: 'bit-mislabel', name: '1 mm tapered ball nose', type: 'ballnose', unit: 'mm', diameter: 1 });
    saveBits(table); // the user's table (the page's settings store)
    [[0, 0], [40, 0], [40, 40], [0, 40]].forEach(([x, y], i) => st.joints.set(`Aj${i}`, { x, y, sketchId: 'sketch-1' }));
    for (let i = 0; i < 4; i++) st.shapes.push({ id: `As${i}`, type: 'line', joints: [`Aj${i}`, `Aj${(i + 1) % 4}`], sketchId: 'sketch-1' });
    app.modes.showMode('prepare');
    const pc = doc.getElementById('prepare-canvas');
    const p = worldToScreen(pc, { x: 0, y: 20 }); app.click(Math.round(p.x), Math.round(p.y), { target: pc });
    const pressEl = (sel) => { const e = elOf({ q, qa, press: app.press }, sel); assert.ok(e, sel + ' not found'); app.press(e); }; // TASK 1148: a bit's row: its type's tab first
    pressEl('#op-type-pocket'); // TASK 1153 (h): no Contour on a drawn square any more: the Bit menu read in a Pocket's card (the menu is the same for every type)
    eq(cardTypeOf(doc), 'Pocket', 'a new Pocket, open');
    pressEl('.cut-bit-trigger');
    const rows = menuRows({ qa, press: app.press }, (o) => ({ id: o.dataset.bit, type: o.dataset.type, icon: pathsOf(o.querySelector('svg.bit-prof')), size: o.querySelector('.cut-bit-size').textContent })); // TASK 1148: tab by tab
    const typeIx = (b) => CUTTER_SHAPES.findIndex((t) => t.id === b.type);
    eq(rows.map((r) => [r.id, r.type, r.icon]), table.map((b, i) => [i, b]).sort((a, b) => typeIx(a[1]) - typeIx(b[1]) || a[0] - b[0]).map(([, b]) => [b.id, b.type, iconOf(b)]), 'every row shows its bit drawn profile (TASK 1148: the menu lists its tabs in the CUTTER_SHAPES order)');
    ok(JSON.stringify(iconOf(byId('cat-em-1-8in'))) !== JSON.stringify(iconOf(byId('cat-bn-1-8in'))), 'an end mill\'s picture is not a ball nose\'s');
    const sizeOf = (id) => rows.find((r) => r.id === id).size;
    eq([sizeOf('em-1-8in'), sizeOf(bn.id)], ['1/8 in', '1/8 in'], 'a name that says its type: the size only (TASK 1148: the one short line)');
    eq(sizeOf('bit-up'), '1/8 in', 'a name that does not say its type: the size only too (TASK 1148: the tab says the type)');
    eq(sizeOf('bit-mislabel'), '1 mm', 'a name that says ANOTHER type ("tapered ball nose" on a ball nose): its size only (TASK 1148: it is listed under its own type tab)');
    pressEl(`.cut-bit-opt[data-bit="${bn.id}"]`);
    const rec = () => storeOps().find((o) => o.type === 'pocket').settings;
    eq([rec().bitId, rec().bitName, rec().cutterShape, rec().toolDia], [bn.id, '1/8 in ball nose', 'ballnose', IN('1/8')], 'picked: the operation stores cutterShape ballnose (the catalogue copy\'s)');
    eq([q('.cut-bit-cur').textContent, q('.cut-bit-line').hidden], ['1/8 in ball nose', true], 'the card: its Tool row says ball nose (TASK 1111: its name says it all: no line under it; no Cutter shape row)');
    eq(pathsOf(q('.cut-bit-ic svg')), iconOf(bn), 'the Bit row shows the ball nose picture');
    app.prepare.ok();
    const ops = describeOperations(st, planEntries());
    eq([ops[0].heading, toolOf({ cutType: 'pocket', ...rec() }).label], ['Change to 1/8 in ball nose', '1/8 in ball nose'], 'the tool change and the operation say ball nose');
    console.log('5 the Bit menu: ok');
  }
} finally {
  SettingsManager.set(TOOL_TABLE_KEY, null, { persist: 'local' });
  await app.close?.();
}
console.log(`bit-catalogue-1081-node: ${checks} checks pass`);
