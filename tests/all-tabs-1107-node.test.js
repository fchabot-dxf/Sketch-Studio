// tests/all-tabs-1107-node.test.js — TASK 1107 (owner 2026-12-03: "And dont other ops could use tabs too?" -> "Ok"): EVERY operation card in Shaper's Prepare is
// organised in the tabs only Roughing and Contour had: ONE declared table (apps/shaper/src/cut-panel.js CARD_TABS) of which row lives in which tab, Fusion CAM's
// placement (the bit = Tool; the offset, boundary, walls, hold-part rows = Geometry; the depth rows = Heights; the clearing pattern, stepover, allowances, Loop, raster
// angle, steps, Split into files = Passes).
//  1. the table: every row of the card (its data-row / data-param) is in exactly ONE tab; no row left out; no entry that is no row; the rows Roughing and Contour had
//     (810's table as it was before 1107) are in the same tab as before;
//  2. every cut type (shaper.js CUT_TYPES), its operation open on a relief part: the tab bar offers exactly the tabs its shown rows are on; one tab = no bar (the rows as
//     one panel: the Stock); each offered tab pressed shows its rows only; the Roughing / Contour cards offer what they offered before;
//  3. the tab dots for every type, from each type's declared defaults: a new operation shows none; each row changed (the card's own setter) marks its tab only; set
//     back to its type's default, the dot goes.
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import * as M from './helpers/stl-mesh.js';
import SettingsManager from '#core/settings-manager.js';
import { findLoops } from '#core/loop-finder.js';
import * as cutPanel from '../apps/shaper/src/cut-panel.js';
import { CUT_TYPES } from '../apps/shaper/src/shaper.js';
import { pickOpen } from './bits-1111.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
const t0 = Date.now();
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });

// ── 1. the table ──
const { CARD_TABS } = cutPanel;
ok(Array.isArray(CARD_TABS), 'cut-panel.js exports its ONE table of tabs (CARD_TABS)');
eq(CARD_TABS.map((t) => t.id), ['tool', 'geometry', 'heights', 'passes'], 'the four tabs, in Fusion\'s order');
const tabOf = new Map();
for (const t of CARD_TABS) for (const r of t.rows) { ok(!tabOf.has(r), `${r} is in one tab only (${tabOf.get(r)} and ${t.id})`); tabOf.set(r, t.id); }
// 810's table as it was before task 1107 (Roughing / Contour): each of its rows keeps its tab
const BEFORE_1107 = { tool: ['bit'], geometry: ['boundary', 'boundaryShape', 'boundaryTool', 'boundaryOffset', 'cutOffset', 'minTerraceWidth', 'walls', 'wallSide'], heights: ['cutDepth', 'topDepth', 'floorAllowance'],
  passes: ['roughLayout', 'roughOrder', 'stepDepth', 'adaptiveSteps', 'stepDeviation', 'finishAllowance', 'smoothing', 'splitFiles', 'splitEvery'] };
for (const [tab, rows] of Object.entries(BEFORE_1107)) for (const r of rows) eq(tabOf.get(r), tab, `Roughing / Contour unchanged: ${r} stays on ${tab}`);
// the advisor's placement of the rows 1107 adds
const ADDED_1107 = { geometry: ['holdPart', 'tabCount', 'tabWidth', 'holdThickness'], heights: ['sculptedOn'], passes: ['clearing', 'stepover', 'loop', 'rasterAngle'] };
for (const [tab, rows] of Object.entries(ADDED_1107)) for (const r of rows) eq(tabOf.get(r), tab, `${r} is on ${tab}`);

const app = await open({ host: 'shaper' });
try {
  const doc = app.document, q = (s) => doc.querySelector(s), qa = (s) => [...doc.querySelectorAll(s)];
  const keyOfRow = (r) => r.dataset.row || r.dataset.param;
  const allRows = qa('#prepare-panel .cut-rows > .cut-row').map(keyOfRow);
  ok(allRows.length > 20, `the card's rows are read (${allRows.length})`);
  eq(allRows.filter((r) => !tabOf.has(r)), [], 'no row of the card is left out of the table');
  eq([...tabOf.keys()].filter((r) => !allRows.includes(r)), [], 'every row of the table is a row of the card');
  eq(new Set(allRows).size, allRows.length, 'each row is in the card once');

  // ── 2. every cut type's card ──
  const res = app.stl.openFile(M.binaryStl(M.dome(14, 16, 48)), 'dome.stl');
  ok(/relief/.test(res.message), 'the dome opens as a relief');
  app.modes.showMode('prepare');
  const loop = findLoops(app.state)[0];
  const rowsShown = () => qa('#prepare-panel .cut-rows > .cut-row').filter((r) => r.style.display !== 'none' && !('offTab' in r.dataset)).map(keyOfRow);
  const rowsOfCard = () => qa('#prepare-panel .cut-rows > .cut-row').filter((r) => r.style.display !== 'none').map(keyOfRow); // every tab's (the card logic's rows)
  const bar = () => ({ shown: !q('#prepare-panel .cut-tabs').hidden, tabs: qa('#prepare-panel .cut-tab').filter((b) => !b.hidden).map((b) => b.dataset.tab), dots: qa('#prepare-panel .cut-tab').filter((b) => !b.hidden && !b.querySelector('.cut-tab-dot').hidden).map((b) => b.dataset.tab) });
  const openNew = (type) => {
    app.prepare.ok();
    app.prepare.view().setSelection([{ kind: 'loop', id: loop.id }]);
    app.prepare.addOperation(type);
    pickOpen(app); // TASK 1111: its bit
    ok(app.prepare.openId() && app.prepare.view().activeOp().type === type, `a new ${type} operation, open`);
  };
  const BEFORE_TABS = { roughing: ['tool', 'geometry', 'heights', 'passes'], contour: ['tool', 'geometry', 'heights', 'passes'] }; // what they offered before 1107 on this part
  const noBar = [];
  for (const t of CUT_TYPES) {
    openNew(t.id);
    const rows = rowsOfCard(), want = CARD_TABS.filter((x) => rows.some((r) => tabOf.get(r) === x.id)).map((x) => x.id), b = bar();
    if (want.length < 2) {
      noBar.push(t.id);
      eq([b.shown, rowsShown()], [false, rows], `${t.id}: its rows are on ONE tab (${want}): no tab bar, every row in one panel`);
      continue;
    }
    eq([b.shown, b.tabs], [true, want], `${t.id}: the tab bar offers the tabs its rows are on: ${want}`);
    if (BEFORE_TABS[t.id]) eq(b.tabs, BEFORE_TABS[t.id], `${t.id}: the tabs it offered before 1107`);
    for (const tab of want) {
      app.press(q(`#prepare-panel .cut-tab[data-tab="${tab}"]`));
      eq(rowsShown(), rows.filter((r) => tabOf.get(r) === tab), `${t.id}: the ${tab} tab shows its rows only`);
    }
    console.log(`${t.id}: ${want.map((tab) => `${tab} [${rows.filter((r) => tabOf.get(r) === tab)}]`).join(' ')}`);
  }
  eq(noBar, ['stock'], 'the one card with no tab bar: the Stock (its Thickness and Sculpted parts sit on are both Heights)');

  // ── 3. the tab dots, each type from its declared defaults ──
  // a row changed through the card's own control (its change / press handler: the card's setter, the open operation's session edit)
  const INPUT = { cutOffset: '.cut-offset', stepover: '.cut-stepover', finishAllowance: '.cut-finish-allowance', rasterAngle: '.cut-raster-angle', tabCount: '.cut-tab-count', tabWidth: '.cut-tab-width',
    holdThickness: '.cut-hold-thickness', topDepth: '.cut-top-depth', floorAllowance: '.cut-floor-allowance' };
  const set = (f, v) => {
    if (f === 'clearing') { app.press(q('#prepare-panel .cut-clear-trigger')); app.press(q(`.cut-clear-opt[data-clearing="${v}"]`)); return; }
    if (f === 'holdPart') { app.press(q(`#prepare-panel .cut-row[data-row="holdPart"] .cut-preset[data-value="${v}"]`)); return; }
    if (f === 'loop') { const i = q('#prepare-panel .cut-loop'); i.checked = v; i.dispatchEvent(new app.window.Event('change')); return; }
    const i = q('#prepare-panel ' + INPUT[f]);
    i.value = v === 'auto' || v == null ? '' : String(v); i.dispatchEvent(new app.window.Event('change'));
  };
  const dotCase = (type, changes) => {
    openNew(type);
    eq(bar().dots, [], `a new ${type}: no tab has a dot`);
    for (const [field, changed, back, tab] of changes) {
      set(field, changed);
      eq(bar().dots, [tab], `${type}: ${field} = ${JSON.stringify(changed)} marks its tab (${tab}) only`);
      set(field, back);
      eq(bar().dots, [], `${type}: ${field} back to ${JSON.stringify(back)} (its default): no dot`);
    }
  };
  dotCase('pocket', [['cutOffset', 1, 0, 'geometry'], ['clearing', 'raster', 'freehand', 'passes']]);
  openNew('pocket'); set('clearing', 'linked'); // a computed pattern takes the declared defaults (stepover 40 %, allowance 0.5 mm, Loop off, raster angle Auto): only the Clearing is changed
  eq(bar().dots, ['passes'], 'pocket: Spiral marks Passes (its rows start at the declared defaults)');
  for (const [field, changed, back] of [['stepover', 55, 40], ['finishAllowance', 1, 0.5], ['finishAllowance', 0, 0.5], ['loop', true, false], ['rasterAngle', 30, 'auto']]) {
    set('clearing', 'freehand'); eq(bar().dots, [], `pocket: Freehand again, ${field} at its default: no dot`);
    set('clearing', 'raster'); set(field, changed); set('clearing', 'freehand');
    eq(bar().dots, ['passes'], `pocket: ${field} = ${JSON.stringify(changed)} marks Passes (Freehand: the Clearing is the default)`);
    set(field, back);
  }
  set('clearing', 'freehand'); eq(bar().dots, [], 'pocket: every Passes row back to its default: no dot');
  for (const type of ['exterior', 'interior', 'online']) {
    dotCase(type, [['cutOffset', -1, 0, 'geometry'], ['holdPart', 'tabs', 'off', 'geometry'], ['holdPart', 'skin', 'off', 'geometry']]);
    openNew(type); set('holdPart', 'tabs'); set('holdPart', 'off'); // the tab rows hold the unit's defaults now (the last ones set)
    eq(bar().dots, [], `${type}: Hold part Off again, its rows at the unit's defaults (10 mm wide, 2 mm thick, Auto): no dot`);
    for (const [field, changed, back] of [['tabCount', 5, 'auto'], ['tabWidth', 12, 10], ['holdThickness', 3, 2]]) {
      set(field, changed); eq(bar().dots, ['geometry'], `${type}: ${field} = ${changed} marks Geometry`);
      set(field, back); eq(bar().dots, [], `${type}: ${field} back to ${back}: no dot`);
    }
  }
  dotCase('guide', [['cutOffset', 1, 0, 'geometry']]);
  // Roughing / Contour keep their dots (810): a Roughing's allowance 0 is its default
  dotCase('roughing', [['cutOffset', 1, 0, 'geometry'], ['finishAllowance', 0.5, 0, 'passes'], ['topDepth', 1, null, 'heights']]);
  dotCase('contour', [['cutOffset', 1, 0, 'geometry'], ['floorAllowance', 0.2, 0, 'heights']]);
  // TASK 1118: the arrow keys along the OFFERED tabs (the ONE tab-keys helper): Right from the last wraps to the first, Left from the first wraps to the last, a hidden tab is skipped
  const key = (k) => q('#prepare-panel .cut-tabs').dispatchEvent(new app.window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const activeTabId = () => qa('#prepare-panel .cut-tab').filter((b) => !b.hidden && b.getAttribute('aria-selected') === 'true').map((b) => b.dataset.tab);
  let skipped = 0;
  for (const t of CUT_TYPES) {
    openNew(t.id);
    if (!bar().shown) continue; // one tab: no bar (the Stock)
    const offered = bar().tabs;
    const first = offered[0], last = offered.at(-1);
    if (offered.length < CARD_TABS.length) skipped++;
    app.press(q(`#prepare-panel .cut-tab[data-tab="${last}"]`)); key('ArrowRight');
    eq([activeTabId(), doc.activeElement.dataset.tab], [[first], first], `${t.id}: Right from the last offered tab wraps to the first (${offered}), and takes the focus`);
    key('ArrowLeft'); eq([activeTabId(), doc.activeElement.dataset.tab], [[last], last], `${t.id}: Left from the first wraps to the last`);
    for (let i = offered.length - 2; i >= 0; i--) { key('ArrowLeft'); eq(activeTabId(), [offered[i]], `${t.id}: Left walks the offered tabs only (${offered[i]})`); }
  }
  ok(skipped > 0, 'at least one card has a hidden tab that the arrows skip');
  app.prepare.ok();
} finally {
  await app.close();
}
console.log(`all-tabs-1107-node.test.js: ${checks} checks ok (${Date.now() - t0} ms)`);
