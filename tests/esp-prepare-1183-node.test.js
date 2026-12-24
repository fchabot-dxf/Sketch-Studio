// tests/esp-prepare-1183-node.test.js — TASK 1183: the ESP Panel API gaps TASK 1182 left, closed with esp32-lab Palette 0.29 (vendored client eed135c), in the node
// page kit (the real Prepare stage, its list and its card in happy-dom), through a stand-in for the board's link (what esp-prepare.js calls: pushContext by id,
// release, refresh). Checked against the SCREEN as ground truth:
//   0. the vendored client: `options` is a live prop; profile.contexts is read (the README names eed135c: tests/esp-panel-1180-node);
//   1. the contexts are DECLARED up front (the profile's `contexts`: Prepare + card, their panels), Shaper's profile carries them, SketchStudio's has no key;
//   2. each row's own menu = the screen row's menu (ids and words: Suppress on an active row, Unsuppress on a suppressed one); Suppress / Unsuppress from the board
//      = ONE undo step each;
//   3. tickEnabled false exactly where the screen's box is disabled (a suppressed row; the Stock, in 5);
//   4. the Clearing choices: the Morphed spiral sent greyed (enabled false) on a pocket with an island, as the card's dropdown greys it; a board tap on it does
//      nothing; My bits / a unit change reach the card's live props with NO refresh (the live test counts the board's layouts);
//   5. a Roughing's Boundary: Stock sent greyed while the design has no Stock (as the card's button), enabled once it has one; the Stock's row: tickEnabled false.
import assert from 'node:assert';
import fs from 'node:fs';
import { open, createProfile } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import { findLoops, findOpenChains } from '#core/loop-finder.js';
import { designProfile } from '#ui/esp-panel-design.js';
import { keyOf } from '../apps/shaper/src/cut-plan.js';
import { V2_PLAN } from './helpers/plan-v2.js';
import { storeOps, opById } from '../apps/shaper/src/operations-store.js';
import { loadBits, saveBits, newBitId } from '../apps/shaper/src/tool-table.js';
import { importFusionSelection } from '../apps/shaper/src/fusion-import.js';
import { fileImportedOps } from './fusion-op-1086.js';
import { addOnRelief } from './relief-op-1078.js';
import { espPrepareContexts, OPS_LIST, PREPARE_CTX, CARD_CTX } from '../apps/shaper/src/esp-prepare.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');

// ── 0. the vendored client ──
const client = read('packages/ui/vendor/esp-panel/panelProfile.js');
ok(/const LIVE = \[[^\]]*'options'/.test(client), '0: the vendored client sends a select\'s options as a live prop (Palette 0.29)');
ok(/const declared = profile\.contexts/.test(client), '0: the vendored client reads profile.contexts (Palette 0.29)');

// a live prop as the client resolves it (panelProfile.js liveOf: a function gives it now)
const live = (x) => (typeof x === 'function' ? x() : x);
// the link the vendored client gives (panelProfile.js mountPanelProfile): a context pushed by id takes the panels the profile declared for it
function standInLink(declared) {
  const L = { state: 'linked', contexts: [], refreshes: 0, leavesScreen: () => false };
  L.pushContext = (ctx) => { const c = { ...ctx, panels: ctx.panels ?? declared.find((d) => d.id === ctx.id).panels }; L.contexts.push(c); return { update() {}, release() { L.contexts.splice(L.contexts.indexOf(c), 1); } }; };
  L.refresh = () => { L.refreshes++; };
  L.top = () => L.contexts[L.contexts.length - 1] || null;
  return L;
}
// a card page's item by id (the page's items are a function: the client calls it for each layout)
const itemOf = (link, id) => { for (const p of link.top().panels) for (const it of live(p.items)) if (it.id === id) return it; return null; };
// the screen row's menu (a right click on its text: THE context menu), its items' ids and words; Escape closes it
function screenMenu(app, opId) {
  const doc = app.document, W = app.window, pick = doc.querySelector(`#prepare-ops .ops-row[data-id="${opId}"] .ops-pick`);
  const fire = (C, t, o) => pick.dispatchEvent(new C(t, { bubbles: true, cancelable: true, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: 0, clientY: 0, ...o }));
  fire(W.PointerEvent, 'pointerdown', { button: 2, buttons: 2 }); fire(W.PointerEvent, 'pointerup', { button: 2, buttons: 0 }); fire(W.MouseEvent, 'contextmenu', { button: 2, buttons: 0 });
  const items = [...doc.querySelectorAll('.sk-context-menu [data-id]')].map((b) => ({ id: b.dataset.id, label: b.textContent }));
  doc.dispatchEvent(new W.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  app.frames();
  return items;
}
const screenTickDisabled = (app, opId) => app.document.querySelector(`#prepare-ops .ops-row[data-id="${opId}"] .ops-tick input`).disabled;

SettingsManager.set('DOC_UNIT', 'mm');
SettingsManager.set('LENGTH_PRECISION', null);

// ── 1-4: a plate, a hole, a pocket with an island, a slot line (esp-prepare-1182-node's design + the island) ──
{
  const profile = await createProfile();
  const app = await open({ host: 'shaper', profile });
  try {
    const doc = app.document, st = app.state, board = app.prepare.board;
    app.press(doc.querySelector('.sk-header-tab[data-tab="design"]'));
    for (const k of [...st.joints.keys()]) st.joints.delete(k);
    st.shapes.length = 0; st.constraints.length = 0;
    const rect = (name, x0, y0, x1, y1) => { [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].forEach(([x, y], i) => st.joints.set(name + 'j' + i, { x, y }));
      for (let i = 0; i < 4; i++) st.shapes.push({ id: name + 's' + i, type: 'line', joints: [name + 'j' + i, name + 'j' + ((i + 1) % 4)] }); };
    rect('PL', 0, 0, 300, 150); rect('PA', 20, 20, 90, 70);
    st.joints.set('ISo', { x: 55, y: 45 }); st.shapes.push({ id: 'IS', type: 'circle', joints: ['ISo'], radius: 6 }); // the pocket's island
    st.joints.set('HAo', { x: 40, y: 110 }); st.shapes.push({ id: 'HA', type: 'circle', joints: ['HAo'], radius: 8 });
    st.joints.set('SLa', { x: 120, y: 110 }); st.joints.set('SLb', { x: 220, y: 110 }); st.shapes.push({ id: 'SL', type: 'line', joints: ['SLa', 'SLb'] });
    st.saveState('draw');
    const loops = findLoops(st), chains = findOpenChains(st, loops);
    const loop = (id) => keyOf('loop', loops.find((l) => l.edges.includes(id)).id);
    const rec = (cutType, cutDepth, toolDia, more = {}) => ({ cutType, cutDepth, cutOffset: 0, toolDia, cutterShape: 'endmill', cutterAngle: 90, ...more });
    V2_PLAN.clear();
    V2_PLAN.set(loop('PLs0'), rec('exterior', 19.05, 6.35, { holdPart: 'off' }));
    V2_PLAN.set(loop('HA'), rec('interior', 19.05, 3.175));
    V2_PLAN.set(loop('PAs0'), rec('pocket', 6.3, 3.175, { clearing: 'linked' }));
    V2_PLAN.set(keyOf('chain', chains.find((c) => c.shapes.some((s) => s.id === 'SL')).id), rec('online', 1.5875, 3.175));
    app.press(doc.querySelector('.sk-header-tab[data-tab="prepare"]')); doc.documentElement.dataset.skStage = 'prepare'; // (the node kit mounts no shell: the stage mark as app-shell.js writes it)

    // 1. declared up front
    const contexts = espPrepareContexts(board);
    eq(contexts.declared.map((c) => c.id), [PREPARE_CTX, CARD_CTX], '1: the Prepare and card contexts are declared');
    eq(contexts.declared[0].panels.map((p) => p.id), ['ops', 'add'], '1: the Prepare context\'s panels');
    eq(contexts.declared[1].panels.map((p) => p.id), ['card.tool', 'card.geometry', 'card.supports', 'card.heights', 'card.passes'], '1: the card context\'s panels (one per card tab)');
    eq(designProfile({ hostId: 'shaper', contexts: contexts.declared }).contexts, contexts.declared, '1: Shaper\'s profile carries them (profile.contexts)');
    ok(!('contexts' in designProfile({ hostId: 'sketchstudio' })), '1: SketchStudio\'s profile has no contexts key (unchanged)');
    const link = standInLink(contexts.declared);
    const stop = contexts.mount(link);
    eq(link.contexts.map((c) => [c.id, c.panels.map((p) => p.id)]), [['prepare', ['ops', 'add']]], '1: entering Prepare pushes the Prepare context by id, with its declared panels');
    const prep = link.top().adapter;
    ok(!('menu' in itemOf(link, OPS_LIST)), '1: the list declares no list-wide menu (each row has its own)');

    // 2-3. each row's menu and tick = the screen's
    const rowsNow = () => prep.get(OPS_LIST).rows;
    const compareRows = (what) => {
      for (const r of rowsNow()) {
        eq(r.menu, screenMenu(app, r.id), `${what}: row "${r.label}": its menu = the screen row's menu`);
        eq(r.tickEnabled === false, screenTickDisabled(app, r.id), `${what}: row "${r.label}": tick locked on the board = its box disabled on screen`);
        ok(!('tickEnabled' in r) || r.tickEnabled === false, `${what}: row "${r.label}": tickEnabled only sent as false`);
      }
    };
    eq(rowsNow().length, 4, '2: four rows');
    compareRows('2 active');
    const words = (id) => rowsNow().find((r) => r.id === id).menu.find((m) => m.id === 'ops-suppress').label;
    const online = storeOps().find((o) => o.type === 'online');
    eq(words(online.id), 'Suppress', '2: an active row\'s menu reads Suppress');
    let h = st.history.length;
    prep.run(OPS_LIST, { kind: 'menu', row: online.id, item: 'ops-suppress' });
    eq([opById(online.id).suppressed, st.history.length], [true, h + 1], '2: Suppress from the board\'s row menu: suppressed, ONE undo step');
    eq(words(online.id), 'Unsuppress', '2: the suppressed row\'s menu reads Unsuppress');
    eq(rowsNow().find((r) => r.id === online.id).tickEnabled, false, '3: the suppressed row\'s tick is locked (tickEnabled false)');
    compareRows('2 suppressed');
    h = st.history.length;
    prep.run(OPS_LIST, { kind: 'tick', row: online.id, value: false });
    eq([opById(online.id).on !== false, st.history.length], [true, h], '3: a tick on the locked row (a board before Palette 0.29) changes nothing: the screen\'s rule wins');
    prep.run(OPS_LIST, { kind: 'menu', row: online.id, item: 'ops-suppress' });
    eq([Boolean(opById(online.id).suppressed), st.history.length], [false, h + 1], '2: Unsuppress from the board: back, ONE undo step');
    eq(words(online.id), 'Suppress', '2: Suppress again');
    ok(!('tickEnabled' in rowsNow().find((r) => r.id === online.id)), '3: its tick open again');
    st.undo(); app.frames();
    eq(Boolean(opById(online.id).suppressed), true, '2: Undo of the board\'s Unsuppress: suppressed again (it was a step of its own)');
    st.redo(); app.frames();

    // 4. the pocket's card: the Clearing choices
    const pocket = storeOps().find((o) => o.type === 'pocket');
    prep.run(OPS_LIST, { kind: 'menu', row: pocket.id, item: 'ops-edit' });
    eq(link.contexts.map((c) => c.id), ['prepare', 'card'], '4: the card context pushed by id');
    const card = () => link.top().adapter;
    const clearSel = itemOf(link, 'card.clearing');
    ok(typeof clearSel.options === 'function', '4: the Clearing choices are a live prop (a function)');
    app.press(doc.querySelector('#prepare-panel .cut-clear-trigger'));
    const screenClear = [...doc.querySelectorAll('#prepare-panel .cut-clear-opt')].map((o) => ({ id: o.dataset.clearing, off: o.getAttribute('aria-disabled') === 'true' }));
    app.press(doc.querySelector('#prepare-panel .cut-clear-trigger')); // closed again (Escape would close the card)
    eq(app.prepare.openId(), pocket.id, '4: the card still open');
    console.log('4: screen clearing ' + JSON.stringify(screenClear) + ' board ' + JSON.stringify(live(clearSel.options)));
    eq(live(clearSel.options).map((o) => ({ id: o.id, off: o.enabled === false })), screenClear, '4: the board\'s Clearing choices = the card\'s dropdown, greyed where it greys');
    ok(screenClear.find((c) => c.id === 'morphed').off, '4: the pocket with an island: the Morphed spiral is greyed (on screen and on the board)');
    const clear0 = card().get('card.clearing');
    card().run('card.clearing', { kind: 'value', value: 'morphed', final: true });
    eq(card().get('card.clearing'), clear0, '4: a tap on the greyed Morphed spiral (a board before Palette 0.29) changes nothing, as the card\'s greyed choice');
    card().run('card.clearing', { kind: 'value', value: 'raster', final: true });
    eq(card().get('card.clearing'), 'raster', '4: an open choice is taken');

    // 4. My bits and the unit: the live props follow, no refresh
    const bitSel = itemOf(link, 'card.bit');
    ok(typeof bitSel.options === 'function', '4: the bit picker\'s choices are a live prop');
    const bits0 = loadBits();
    eq(live(bitSel.options).map((o) => o.id), bits0.map((b) => b.id), '4: its choices = My bits');
    const added = { ...bits0[0], id: newBitId(bits0), name: 'Board test bit 1183' };
    delete added.source;
    saveBits([...bits0, added]);
    app.frames();
    eq(live(bitSel.options).map((o) => [o.id, o.label]), [...bits0, added].map((b) => [b.id, b.name]), '4: a My bits change: the picker\'s choices now (the new bit last)');
    const cutDepth = itemOf(link, 'card.cutDepth');
    eq(live(cutDepth.unit), 'mm', '4: the depth in mm');
    SettingsManager.set('DOC_UNIT', 'in');
    app.frames();
    eq([live(cutDepth.unit), live(cutDepth.decimals) >= 3, live(cutDepth.step) < 0.1], ['in', true, true], '4: a unit change: the depth\'s unit, decimals and step are inch ones now (live props)');
    SettingsManager.set('DOC_UNIT', 'mm');
    saveBits(bits0);
    app.prepare.cancel();
    eq(link.refreshes, 0, '4: no refresh asked by Prepare at all (choices, My bits, the unit: live props sent with set)');
    stop();
  } finally { await app.close(); }
}

// ── 5: a relief part's Roughing: the Boundary's Stock; the Stock's row (boundary-810-node's import) ──
{
  const line = (x1, y1, x2, y2) => ({ type: 'line', x1, y1, x2, y2 });
  const sq = (x0, y0, x1, y1) => ({ closed: true, segments: [line(x0, y0, x1, y0), line(x1, y0, x1, y1), line(x1, y1, x0, y1), line(x0, y1, x0, y0)] });
  const payload = {
    action: 'selection_data', version: 1, units: 'mm', coordSystem: { yAxis: 'up', frame: 'plane-2d' }, source: { name: 'Body1', documentName: 'esp1183' }, stock: { thicknessMm: 4 },
    regions: [
      { id: 'reg_0', label: 'Part', cutType: 'outside', depthMm: 4, through: false, outer: sq(0, 0, 80, 50), holes: [], levels: [{ zFromTopMm: 2, loops: [sq(30, 15, 50, 35)] }, { zFromTopMm: 4, loops: [sq(30, 15, 50, 35)] }] },
      { id: 'reg_1', label: 'Board', cutType: 'guide', depthMm: 4, through: false, outer: sq(-30, -30, 110, 80), holes: [] },
    ],
    chains: [], warnings: [],
  };
  V2_PLAN.clear();
  const app = await open({ host: 'shaper' });
  try {
    const doc = app.document, board = app.prepare.board;
    app.modes.showMode('prepare'); doc.documentElement.dataset.skStage = 'prepare';
    ok(importFusionSelection(payload, { controller: app.controller, prepare: app.prepare }).ok !== false, '5: the payload imported');
    fileImportedOps(app.state);
    const rough = addOnRelief(app);
    const contexts = espPrepareContexts(board), link = standInLink(contexts.declared), stop = contexts.mount(link);
    const prep = link.top().adapter;
    const boundaryOf = () => {
      app.prepare.edit(rough.id);
      app.press(doc.querySelector('#prepare-panel .cut-tab[data-tab="geometry"]'));
      const sel = itemOf(link, 'card.boundary');
      const out = { board: live(sel.options).map((o) => [o.id, o.enabled !== false]), screen: [...doc.querySelectorAll('#prepare-panel .cut-boundary-kinds .cut-preset')].map((b) => [b.dataset.value, b.getAttribute('aria-disabled') !== 'true']),
        live: typeof sel.options === 'function', enabledKeys: live(sel.options).filter((o) => 'enabled' in o).map((o) => [o.id, o.enabled]) };
      app.prepare.cancel();
      return out;
    };
    const noStock = boundaryOf();
    console.log('5: no Stock: ' + JSON.stringify(noStock));
    ok(noStock.live, '5: the Boundary choices are a live prop');
    eq(noStock.board, noStock.screen, '5: no Stock: the board\'s Boundary choices = the card\'s buttons, greyed where they are greyed');
    eq(noStock.enabledKeys, [['stock', false]], '5: no Stock: Stock is sent with enabled false (kept in view), the others with no key');
    // the Board region becomes the Stock
    const boardKey = [...V2_PLAN.keys()].find((k) => V2_PLAN.get(k).cutType === 'guide');
    V2_PLAN.get(boardKey).cutType = 'stock';
    app.frames();
    const withStock = boundaryOf();
    console.log('5: with a Stock: ' + JSON.stringify(withStock));
    eq(withStock.board, withStock.screen, '5: with a Stock: the board\'s Boundary choices = the card\'s buttons');
    eq([withStock.board.find(([id]) => id === 'stock')[1], withStock.enabledKeys], [true, []], '5: with a Stock: Stock enabled (no enabled key on any choice)');
    const stockOp = storeOps().find((o) => o.type === 'stock');
    ok(stockOp, '5: the design has a Stock operation');
    const stockRow = prep.get(OPS_LIST).rows.find((r) => r.id === stockOp.id);
    eq([stockRow.tickEnabled, screenTickDisabled(app, stockOp.id)], [false, true], '5: the Stock\'s row: its tick locked on the board, its box disabled on screen');
    eq(stockRow.menu, screenMenu(app, stockOp.id), '5: the Stock\'s row menu = the screen\'s');
    eq(link.refreshes, 0, '5: no refresh asked by Prepare');
    stop();
  } finally { await app.close(); }
}
console.log(`esp-prepare-1183-node: ok (${checks} checks)`);
