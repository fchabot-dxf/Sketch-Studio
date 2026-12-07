// tests/bit-tabs-1148-node.test.js — TASK 1148 (owner 2026-12-06: "My bits should also have tabs organisation"): the bits are organised by their TYPE tabs wherever they are listed
// (apps/shaper/src/bit-type-tabs.js: the ONE tab bar over CUTTER_SHAPES):
//  1. My bits' list: a tab per type the user HAS bits of (the CUTTER_SHAPES order), none for a type he has none of; ONE type = no strip; the rows of the open tab only; the
//     open tab is kept while the page lives (the window closed and opened again); a saved / added bit opens its own type's tab; deleting the last bit of a type drops its tab.
//  2. the card's Tool menu: the same bar; it opens on the tab of the operation's CURRENT bit, else the tab chosen last; choosing a bit from another tab sets it (the cut record
//     holds that bit's copy); one type only = no strip.
//  3. the catalogue keeps its six tabs (the same bar, built once for both).
//  4. TASK 1148: the My bits window's intro is ONE short line.
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import SettingsManager, { createSettingsManager } from '#core/settings-manager.js';
import { parse as parseUnit } from '#core/units.js';
import { worldToScreen } from '#ui/coords.js';
import { DEFAULT_BITS, saveBits, TOOL_TABLE_KEY } from '../apps/shaper/src/tool-table.js';
import { CUTTER_SHAPES } from '../apps/shaper/src/shaper.js';
import { createToolTableWindow } from '../apps/shaper/src/tool-table-window.js';
import { storeOps } from '../apps/shaper/src/operations-store.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
const memStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const IN = (t) => parseUnit(t, 'in');
const BN = { id: 'bn-1', name: '1/8 in ball nose', type: 'ballnose', unit: 'in', diameter: IN('1/8') };
const BOWL = { id: 'bowl-1', name: '1/2 in bowl bit, 1/8 in radius', type: 'bowl', unit: 'in', diameter: IN('1/2'), cornerRadius: IN('1/8') };
const TBN = { id: 'tbn-1', name: '1/16 in 5.4° tapered ball nose', type: 'taperball', unit: 'in', tipDiameter: IN('1/16'), taperAngle: 5.4, shankDiameter: IN('1/4') };

const app = await open({ host: 'shaper' });
try {
  const doc = app.document, q = (s) => doc.querySelector(s), qa = (s) => [...doc.querySelectorAll(s)];
  const press = (e) => { assert.ok(e, 'element to press'); app.press(e); };

  // ── 1. My bits' list ──
  {
    const s = createSettingsManager({ storage: memStorage() });
    const win = createToolTableWindow({ doc, settings: s });
    const d = win.dialog, w = (sel) => d.querySelector(sel), wa = (sel) => [...d.querySelectorAll(sel)];
    const tabs = () => wa('.tt-list-tab').map((b) => b.dataset.type), lit = () => wa('.tt-list-tab.is-active').map((b) => b.dataset.type);
    const rows = () => wa('.tt-list .tt-row').map((r) => r.dataset.bit);
    win.open();
    eq(w('.tt-desc').textContent, 'Your bits, for all your designs.', 'the intro of the window is one short line (it was a 70-word paragraph)');
    ok(w('.tt-list-tabs').hidden, 'only end mills (the first-use list): the strip is hidden');
    eq(rows(), DEFAULT_BITS.map((b) => b.id), 'only end mills: all of them listed');
    saveBits([...DEFAULT_BITS, BN, BOWL, TBN], s); win.open();
    eq(tabs(), ['endmill', 'ballnose', 'bowl', 'taperball'], 'a tab per type the user has (the CUTTER_SHAPES order): no V-bit, no tapered end mill tab');
    ok(!w('.tt-list-tabs').hidden && w('.tt-list-tabs').getAttribute('role') === 'tablist', 'the strip shows');
    eq(CUTTER_SHAPES.map((t) => t.id).filter((id) => tabs().includes(id)), tabs(), 'the order is the declared one');
    eq(wa('.tt-list-tab').map((b) => b.textContent), ['End mill', 'Ball nose', 'Bowl bit', 'Tapered ball nose'], 'each tab named by its type');
    eq([lit(), rows()], [['endmill'], DEFAULT_BITS.map((b) => b.id)], 'opens on the first tab: its bits only');
    press(w('.tt-list-tab[data-type="bowl"]'));
    eq([lit(), rows()], [['bowl'], [BOWL.id]], 'the Bowl bit tab: the bowl bits only');
    eq(w('.tt-rows').getAttribute('aria-labelledby'), 'tt-list-tab-bowl', 'the panel is named by its tab');
    win.close(); win.open();
    eq(lit(), ['bowl'], 'the open tab is kept while the page lives (the window closed and opened again)');
    // the catalogue's tabs: all six, the same bar
    press(w('.tt-catalogue-open'));
    eq(wa('.tt-cat-tab').map((b) => b.dataset.type), CUTTER_SHAPES.map((t) => t.id), 'the catalogue: a tab per declared type');
    ok(wa('.tt-cat-tab').every((b) => b.classList.contains('cut-tab') && b.getAttribute('role') === 'tab'), 'the catalogue tabs are the card\'s tab look');
    press(w('.tt-catalogue-done'));
    // an Add from the catalogue: its type's tab opens
    press(w('.tt-catalogue-open')); press(w('.tt-cat-tab[data-type="vbit"]'));
    press(w('.tt-cat-row .tt-cat-add')); press(w('.tt-catalogue-done'));
    eq(tabs(), ['endmill', 'ballnose', 'bowl', 'vbit', 'taperball'], 'a V-bit added: its tab appears, in the declared place');
    eq(lit(), ['vbit'], 'the list opens on the tab of the bit just added');
    // delete the last bowl: its tab goes
    press(w('.tt-list-tab[data-type="bowl"]'));
    press(w('.tt-row .tt-del'));
    eq(tabs(), ['endmill', 'ballnose', 'vbit', 'taperball'], 'the last bowl bit deleted: its tab is gone');
    ok(lit().length === 1 && tabs().includes(lit()[0]), 'and a tab that exists is open');
    // an arrow key moves along the tabs
    press(w('.tt-list-tab[data-type="endmill"]'));
    w('.tt-list-tabs').dispatchEvent(new app.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    eq(lit(), ['ballnose'], 'ArrowRight: the next tab');
    // only end mills again: no strip
    saveBits(DEFAULT_BITS.map((b) => ({ ...b })), s); win.open();
    ok(w('.tt-list-tabs').hidden, 'back to one type: no strip');
    eq(rows(), DEFAULT_BITS.map((b) => b.id), 'and every bit is listed');
    win.close();
  }

  // ── 2. the card's Tool menu ──
  {
    const st = app.state;
    [[0, 0], [40, 0], [40, 30], [0, 30]].forEach(([x, y], i) => st.joints.set(`Aj${i}`, { x, y, sketchId: 'sketch-1' }));
    for (let i = 0; i < 4; i++) st.shapes.push({ id: `As${i}`, type: 'line', joints: [`Aj${i}`, `Aj${(i + 1) % 4}`], sketchId: 'sketch-1' });
    saveBits(DEFAULT_BITS.map((b) => ({ ...b })));
    app.modes.showMode('prepare');
    const pc = doc.getElementById('prepare-canvas');
    const p = worldToScreen(pc, { x: 0, y: 15 }); app.click(Math.round(p.x), Math.round(p.y), { target: pc });
    press(q('#op-type-pocket'));
    const tabs = () => qa('.cut-bit-tab').map((b) => b.dataset.type), lit = () => qa('.cut-bit-tab.is-active').map((b) => b.dataset.type);
    const optIds = () => qa('.cut-bit-opt').map((o) => o.dataset.bit);
    const rec = () => storeOps().find((o) => o.type === 'pocket').settings;
    press(q('.cut-bit-trigger'));
    ok(q('.cut-bit-tabs').hidden && optIds().length === DEFAULT_BITS.length, 'only end mills: no strip, every bit listed');
    press(q('.cut-bit-trigger')); // closed
    saveBits([...DEFAULT_BITS.map((b) => ({ ...b })), BN, BOWL, TBN]);
    press(q('.cut-bit-trigger'));
    ok(!q('.cut-bit-tabs').hidden, 'three types more: the strip');
    eq(tabs(), ['endmill', 'ballnose', 'bowl', 'taperball'], 'the Tool menu: a tab per type the user has, the declared order');
    eq([lit(), optIds()], [['endmill'], DEFAULT_BITS.map((b) => b.id)], 'a new operation (no bit): the first tab, its bits only');
    press(q('.cut-bit-tab[data-type="taperball"]'));
    ok(!q('.cut-bit-pop').hidden, 'a tab pressed: the menu stays open');
    eq([lit(), optIds()], [['taperball'], [TBN.id]], 'the tapered ball nose tab: its bits only');
    press(q(`.cut-bit-opt[data-bit="${TBN.id}"]`));
    eq([rec().bitId, rec().cutterShape, rec().toolDia], [TBN.id, 'taperball', TBN.tipDiameter], 'a bit chosen from another tab: the operation holds its copy');
    ok(q('.cut-bit-pop').hidden, 'the choice closes the menu');
    press(q('.cut-bit-trigger'));
    eq(lit(), ['taperball'], 'the menu opens on the tab of the operation\'s current bit');
    press(q('.cut-bit-tab[data-type="bowl"]'));
    press(q('.cut-bit-trigger')); // close without choosing
    press(q('.cut-bit-trigger'));
    eq(lit(), ['taperball'], 'closed without a choice: the current bit\'s tab again');
    ok(q(`.cut-bit-opt[data-bit="${TBN.id}"]`).classList.contains('is-current'), 'and its row is the current one');
    press(q('.cut-bit-trigger'));
    app.prepare.ok();
  }
  console.log(`bit-tabs-1148-node: ${checks} checks pass`);
} finally {
  saveBits(DEFAULT_BITS.map((b) => ({ ...b })));
  SettingsManager.set(TOOL_TABLE_KEY, null, { persist: 'local' });
  await app.close?.();
}
