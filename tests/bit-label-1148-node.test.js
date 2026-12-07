// tests/bit-label-1148-node.test.js — TASK 1148 (owner 2026-12-06: "in the tool drop down bowl bit have too much label"): ONE SHORT SIZE LINE per bit, by ONE rule
// (tool-table.js bitSummary), for every bit type. The tab says the type, so the line never does:
//   end mill / ball nose   "<diameter>"                       1/4 in
//   bowl bit               "<diameter> · R <radius>"           1/2 in · R 1/8 in
//   V-bit                  "<diameter> · <included angle>"     1/4 in · 60°
//   tapered (both)         "tip <tip> · <taper>/side"          tip 1/16 in · 5.4°/side
// The Tool menu shows it in the bit's unit only (it is a narrow menu); My bits' list and the catalogue add the other unit in brackets after the first size ({ other: true }):
//   "1/2 in (12.7 mm) · R 1/8 in". The rows of both carry no type word (the tab does) and the menu's no other unit.
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import SettingsManager, { createSettingsManager } from '#core/settings-manager.js';
import { parse as parseUnit } from '#core/units.js';
import { BIT_CATALOGUE, DEFAULT_BITS, bitSummary, normalizeBit, saveBits, TOOL_TABLE_KEY } from '../apps/shaper/src/tool-table.js';
import { CUTTER_SHAPES } from '../apps/shaper/src/shaper.js';
import { createToolTableWindow } from '../apps/shaper/src/tool-table-window.js';
import { worldToScreen } from '#ui/coords.js';
import { elOf, menuRows } from './helpers/bit-menu.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
SettingsManager.set('LENGTH_PRECISION', null);
const IN = (t) => parseUnit(t, 'in');
const cat = (id) => BIT_CATALOGUE.find((e) => e.id === id);

// ── 1. the rule, every type, both units ──
{
  const line = (b, o) => bitSummary(b, o);
  eq(line(cat('cat-em-1-4in')), '1/4 in', 'end mill (in)');
  eq(line(cat('cat-em-6mm')), '6 mm', 'end mill (mm)');
  eq(line(cat('cat-bn-1-8in')), '1/8 in', 'ball nose');
  eq(line(cat('cat-bowl-1-2in')), '1/2 in · R 1/8 in', 'bowl bit: the owner\'s example');
  eq(line(cat('cat-bowl-7-16in-1-8in')), '7/16 in · R 1/8 in', 'bowl bit 7/16');
  eq(line(cat('cat-vbit-60')), '1/2 in · 60°', 'V-bit');
  eq(line({ name: 'x', type: 'vbit', unit: 'in', diameter: IN('1/4'), angle: 60, tipWidth: IN('0.01') }), '1/4 in · 60°', 'V-bit: the owner\'s example (the tip is in the name, the card\'s own line)');
  eq(line(cat('cat-vbit-3.175mm-30-0.1')), '3.175 mm · 30°', 'V-bit (mm)');
  eq(line(cat('cat-tbn-1-16in-5.4-1-4in')), 'tip 1/16 in · 5.4°/side', 'tapered ball nose');
  eq(line(cat('cat-tem-1-8in-3.6-1-4in')), 'tip 1/8 in · 3.6°/side', 'tapered end mill');
  eq(line(cat('cat-tbn-1mm-5.4-1-4in')), 'tip 1 mm · 5.4°/side', 'tapered (mm tip)');
  // the other unit, in brackets after the FIRST size only
  eq(line(cat('cat-em-1-4in'), { other: true }), '1/4 in (6.35 mm)', 'end mill with the other unit');
  eq(line(cat('cat-em-6mm'), { other: true }), '6 mm (0.236 in)', 'end mill (mm) with the other unit');
  eq(line(cat('cat-bowl-1-2in'), { other: true }), '1/2 in (12.7 mm) · R 1/8 in', 'bowl bit with the other unit: only the first size');
  eq(line(cat('cat-vbit-60'), { other: true }), '1/2 in (12.7 mm) · 60°', 'V-bit with the other unit');
  eq(line(cat('cat-tbn-1-16in-5.4-1-4in'), { other: true }), 'tip 1/16 in (1.587 mm) · 5.4°/side', 'tapered with the other unit');
  // every catalogue entry: a line with no type word, no "per side", at most one bracket pair, never a newline
  const words = CUTTER_SHAPES.map((t) => t.label);
  for (const e of BIT_CATALOGUE) {
    for (const o of [undefined, { other: true }]) {
      const l = line(e, o);
      ok(l && !words.some((w) => l.toLowerCase().includes(w)) && !/per side|radius|\n/.test(l) && (l.match(/\(/g) || []).length <= (o ? 1 : 0), `${e.id}${o ? ' (other)' : ''}: "${l}"`);
    }
  }
  // the describing line under the card's Tool menu (unsaid) is the same function, its own form: unchanged
  eq(bitSummary({ name: 'My finisher', type: 'ballnose', unit: 'mm', diameter: 3.175, cutLength: 12.7 }, { unsaid: true }), 'Ball nose · Ø 3.175 mm · cuts 12.7 mm deep', 'the card\'s describing line is unchanged');
  console.log('1 the rule: ok');
}

// ── 2. the rows ──
const app = await open({ host: 'shaper' });
try {
  const doc = app.document, q = (s) => doc.querySelector(s), qa = (s) => [...doc.querySelectorAll(s)];
  const press = (e) => { assert.ok(e, 'element to press'); app.press(e); };
  const memStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
  const MINE = [cat('cat-em-1-4in'), cat('cat-bn-1-8in'), cat('cat-bowl-1-2in'), cat('cat-vbit-60'), cat('cat-tbn-1-16in-5.4-1-4in'), cat('cat-tem-1-8in-3.6-1-4in')].map((e, i) => ({ ...normalizeBit(e), id: `mine-${i}` }));
  const s = createSettingsManager({ storage: memStorage() });
  saveBits(MINE, s);
  const win = createToolTableWindow({ doc, settings: s });
  win.open();
  const d = win.dialog, w = (sel) => d.querySelector(sel), wa = (sel) => [...d.querySelectorAll(sel)];
  // My bits' list: the line (other unit in brackets), no type word before it
  const listed = wa('.tt-list-tab').map((t) => { press(t); return wa('.tt-list .tt-row').map((r) => [r.querySelector('.tt-row-name').textContent, r.querySelector('.tt-row-size').textContent]); }).flat();
  eq(listed.map((r) => r[1]), ['1/4 in (6.35 mm)', '1/8 in (3.175 mm)', '1/2 in (12.7 mm) · R 1/8 in', '1/2 in (12.7 mm) · 60°', 'tip 1/16 in (1.587 mm) · 5.4°/side', 'tip 1/8 in (3.175 mm) · 3.6°/side'], 'My bits\' list: one short line per bit, the type left to the tab');
  // the catalogue's rows: the same line
  press(w('.tt-catalogue-open')); press(w('.tt-cat-tab[data-type="bowl"]'));
  eq(wa('.tt-cat-row .tt-row-size').map((e) => e.textContent), ['1/4 in (6.35 mm) · R 1/16 in', '7/16 in (11.113 mm) · R 1/8 in', '1/2 in (12.7 mm) · R 1/8 in', '3/4 in (19.05 mm) · R 1/4 in'], 'the catalogue: the same line');
  press(w('.tt-catalogue-done')); win.close();

  // the card's Tool menu: the line in the bit's unit only
  const st = app.state;
  [[0, 0], [40, 0], [40, 30], [0, 30]].forEach(([x, y], i) => st.joints.set(`Aj${i}`, { x, y, sketchId: 'sketch-1' }));
  for (let i = 0; i < 4; i++) st.shapes.push({ id: `As${i}`, type: 'line', joints: [`Aj${i}`, `Aj${(i + 1) % 4}`], sketchId: 'sketch-1' });
  saveBits(MINE);
  app.modes.showMode('prepare');
  const pc = doc.getElementById('prepare-canvas');
  const p = worldToScreen(pc, { x: 0, y: 15 }); app.click(Math.round(p.x), Math.round(p.y), { target: pc });
  press(q('#op-type-pocket'));
  press(q('.cut-bit-trigger'));
  eq(menuRows({ qa, press: app.press }, (o) => o.querySelector('.cut-bit-size').textContent), ['1/4 in', '1/8 in', '1/2 in · R 1/8 in', '1/2 in · 60°', 'tip 1/16 in · 5.4°/side', 'tip 1/8 in · 3.6°/side'], 'the Tool menu: the same line, in the bit\'s unit only, no type word');
  // a bit whose name does not say its type: still no type word in the line (the tab says it)
  press(q('.cut-bit-trigger'));
  saveBits([...MINE, { id: 'up', name: '1/8 upcut', type: 'endmill', unit: 'in', diameter: IN('1/8') }]);
  press(q('.cut-bit-trigger'));
  eq(elOf({ q, qa, press: app.press }, '.cut-bit-opt[data-bit="up"]').querySelector('.cut-bit-size').textContent, '1/8 in', 'a name that does not say its type: its size only');
  app.prepare.cancel();
  console.log(`bit-label-1148-node: ${checks} checks pass`);
} finally {
  saveBits(DEFAULT_BITS.map((b) => ({ ...b })));
  SettingsManager.set(TOOL_TABLE_KEY, null, { persist: 'local' });
  await app.close?.();
}
