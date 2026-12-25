// tests/esp-prepare-1182-node.test.js — TASK 1182: Shaper's Prepare on the ESP Panel board (apps/shaper/src/esp-prepare.js), in the node page kit (the real Prepare
// stage, its list and its card in happy-dom), through a stand-in for the board's link (the vendored client's pushContext / release / refresh: what esp-prepare.js
// calls). Checked against the SCREEN as ground truth:
//   1. the declarations: every card row (cut-panel.js CARD_TABS) has its board widget (or none, said), every board stepper is a STEPPERS field of the card;
//   2. entering Prepare pushes the Prepare context; the Operations rows' words = the screen list's (number, text, second line), the tapped row = the list's lit row;
//   3. a tick from the board = the row's box (ONE undo step); a reorder = ONE step; the Stock's / a suppressed row's tick does nothing (disabled on screen);
//   4. an operation opened from the board's row menu: the card context, its pages = the card's tabs, each page's rows = the card's shown rows in their order,
//      greyed where the card greys them, for Outside, Inside, Pocket, On line;
//   5. the board's - / + land on the card's own stepper's values (three steps each way, mm and inch, from an odd value); three steps then OK = ONE undo step,
//      the record holds the depth; Cancel = no step, the record as before;
//   6. leaving Prepare releases both contexts.
import assert from 'node:assert';
import fs from 'node:fs';
import { open, createProfile } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import { findLoops, findOpenChains } from '#core/loop-finder.js';
import { keyOf } from '../apps/shaper/src/cut-plan.js';
import { V2_PLAN } from './helpers/plan-v2.js';
import { storeOps, opById } from '../apps/shaper/src/operations-store.js';
import { CARD_TABS, STEPPERS } from '../apps/shaper/src/cut-panel.js';
import { SHAPER_STAGES } from '../apps/shaper/src/modes.js';
import { espPrepareContexts, ROW_WIDGETS, OPS_LIST, PREPARE_STAGE, cardView, toolbarSections } from '../apps/shaper/src/esp-prepare.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };

// ── 1. the declarations ──
const cardRowsAll = CARD_TABS.flatMap((t) => t.rows);
eq(Object.keys(ROW_WIDGETS).sort(), [...cardRowsAll].sort(), 'every card row has its board widget entry (null: not on the board), and no other');
eq(Object.keys(ROW_WIDGETS).filter((r) => ROW_WIDGETS[r] === 'number').sort(), Object.keys(STEPPERS).sort(), 'the board\'s steppers = the card\'s stepped fields (STEPPERS)');
ok(SHAPER_STAGES.some((s) => s.id === PREPARE_STAGE), `the Prepare stage id "${PREPARE_STAGE}" is modes.js's`);
// the website's Shaper alone reaches it: no other host, and not the Fusion panel build (tests/fusion-panel-881-node.test.js lists it unused there)
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
ok(read('apps/shaper/src/main.js').includes("from './esp-prepare.js'"), 'the website\'s Shaper main.js mounts it');
for (const f of ['apps/sketchstudio/main.js', 'apps/penplotter/src/main.js', 'apps/trace/src/app.js', 'apps/shaper/src/shaper-app.js', 'packages/ui/esp-panel-design.js']) ok(!read(f).includes("esp-prepare.js'"), `${f}: does not import esp-prepare.js`);

// the link the vendored client gives (panelProfile.js mountPanelProfile): what esp-prepare.js uses of it. TASK 1183: a context pushed by id takes the panels the
// profile declared for it (panelProfile.js pushContext: profile.contexts)
function standInLink(declared) {
  const L = { state: 'linked', contexts: [], refreshes: 0, leavesScreen: () => false };
  L.pushContext = (ctx) => { const c = { ...ctx, panels: ctx.panels ?? declared.find((d) => d.id === ctx.id).panels, released: false }; L.contexts.push(c); return { update() {}, release() { c.released = true; L.contexts.splice(L.contexts.indexOf(c), 1); } }; };
  L.refresh = () => { L.refreshes++; };
  L.top = () => L.contexts[L.contexts.length - 1] || null;
  return L;
}

// the design: a plate, two holes, a pocket, a slot line (op-list-743's)
function design(st) {
  for (const k of [...st.joints.keys()]) st.joints.delete(k);
  st.shapes.length = 0; st.constraints.length = 0;
  const rect = (name, x0, y0, x1, y1) => { [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].forEach(([x, y], i) => st.joints.set(name + 'j' + i, { x, y }));
    for (let i = 0; i < 4; i++) st.shapes.push({ id: name + 's' + i, type: 'line', joints: [name + 'j' + i, name + 'j' + ((i + 1) % 4)] }); };
  rect('PL', 0, 0, 300, 150); rect('PA', 20, 20, 70, 60);
  st.joints.set('HAo', { x: 40, y: 110 }); st.shapes.push({ id: 'HA', type: 'circle', joints: ['HAo'], radius: 8 });
  st.joints.set('SLa', { x: 100, y: 110 }); st.joints.set('SLb', { x: 200, y: 110 }); st.shapes.push({ id: 'SL', type: 'line', joints: ['SLa', 'SLb'] });
  st.saveState('draw');
  const loops = findLoops(st), chains = findOpenChains(st, loops);
  const loop = (id) => keyOf('loop', loops.find((l) => l.edges.includes(id)).id);
  const rec = (cutType, cutDepth, toolDia, more = {}) => ({ cutType, cutDepth, cutOffset: 0, toolDia, cutterShape: 'endmill', cutterAngle: 90, ...more });
  V2_PLAN.clear();
  V2_PLAN.set(loop('PLs0'), rec('exterior', 19.05, 6.35, { holdPart: 'off' }));
  V2_PLAN.set(loop('HA'), rec('interior', 19.05, 3.175));
  V2_PLAN.set(loop('PAs0'), rec('pocket', 6.3, 6.35));
  V2_PLAN.set(keyOf('chain', chains.find((c) => c.shapes.some((s) => s.id === 'SL')).id), rec('online', 1.5875, 3.175));
}

SettingsManager.set('DOC_UNIT', 'mm');
SettingsManager.set('LENGTH_PRECISION', null);
const profile = await createProfile();
const app = await open({ host: 'shaper', profile });
try {
  const doc = app.document, st = app.state, board = app.prepare.board;
  app.press(doc.querySelector('.sk-header-tab[data-tab="design"]'));
  design(st);
  // the stage mark the page's shell writes (app-shell.js markStage: the node kit mounts no shell, so the test writes it as the shell does on each stage change)
  const showStage = (id) => { app.press(doc.querySelector(`.sk-header-tab[data-tab="${id}"]`)); doc.documentElement.dataset.skStage = id; };
  showStage('prepare');
  ok(globalThis.document === doc, 'the kit\'s page is the module\'s document');
  const contexts = espPrepareContexts(board);
  const link = standInLink(contexts.declared);
  const stop = contexts.mount(link);
  eq(link.contexts.map((c) => c.id), ['prepare'], '2: entering Prepare (already shown) pushes the Prepare context');
  eq(link.top().panels.map((p) => [p.id, p.element]), [['ops', '#prepare-ops'], ['add', '#prepare-ribbon-frame']], '2: its pages and their places on screen');
  // 2b. TASK 1191: the Add (Toolpath toolbar) page as Palette 1.03 sliding rows (no section titles), dividers between rows only
  const sections = toolbarSections(board);
  eq(sections.map((g) => g.key), ['operations', 'recalculate', 'tools'], '2b: toolbarSections exposes each group\'s stable key');
  const addItems = link.top().panels.find((p) => p.id === 'add').items();
  eq(addItems.map((it) => it.type), ['row', 'divider', 'row', 'divider', 'row'], '2b: Add page is sliding rows separated by edge-to-edge dividers (no section wrappers)');
  const addRows = addItems.filter((it) => it.type === 'row');
  eq(addRows.map((r) => r.id), sections.map((g) => g.key), '2b: each sliding row id = its toolbarSections key');
  for (let i = 0; i < addRows.length; i++) {
    const r = addRows[i], g = sections[i];
    eq([r.scroll, r.show, r.icon, r.labels], ['x', 3.5, 54, false], `2b: row ${r.id} sliding-row properties`);
    ok(!('title' in r), `2b: row ${r.id} has no section title`);
    eq(r.items.map((b) => b.id), g.buttons.map((b) => b.id), `2b: row ${r.id} keeps the user's button order`);
    for (const b of r.items) {
      eq(b.type, 'button', `2b: ${b.id} is a button`);
      ok(typeof b.label === 'string' && b.label.length > 0, `2b: ${b.id} has a label (shown until icon arrives)`);
      ok(typeof b.svg === 'string' && b.svg.includes('<svg'), `2b: ${b.id} carries its svg`);
      eq(b.action, b.id, `2b: ${b.id} action matches id`);
    }
  }
  ok(!addRows.flatMap((r) => r.items).some((b) => b.id === 'prepare-insert-stl'), '2b: userGesture Insert STL stays off the board');
  const prep = link.top().adapter;

  // 2. the rows = the screen's
  const screenRows = () => [...doc.querySelectorAll('#prepare-ops .ops-row')].map((r) => ({ id: r.dataset.id, label: `${r.querySelector('.ops-num').textContent}. ${r.querySelector('.ops-name').textContent}`, detail: r.querySelector('.ops-sub').textContent, tick: r.querySelector('.ops-tick input').checked, lit: r.classList.contains('is-selected') }));
  const boardRows = () => { const v = prep.get(OPS_LIST); return v.rows.map((r) => ({ id: r.id, label: r.label, detail: r.detail, tick: r.tick, lit: v.selected === r.id })); };
  console.log('screen rows: ' + JSON.stringify(screenRows()));
  eq(screenRows().length, 4, '2: four operations on screen');
  eq(boardRows(), screenRows(), '2: the board\'s rows = the screen list\'s words, ticks and lit row');
  const ids = () => storeOps().map((o) => o.id);
  const pocket = () => storeOps().find((o) => o.type === 'pocket');
  prep.run(OPS_LIST, { kind: 'select', row: pocket().id });
  eq(boardRows(), screenRows(), '2: a select from the board = the row tapped (the lit row)');
  ok(screenRows().find((r) => r.id === pocket().id).lit, '2: the Pocket row is lit on screen');

  // 3. tick, reorder: ONE undo step each
  let h = st.history.length;
  prep.run(OPS_LIST, { kind: 'tick', row: pocket().id, value: false });
  eq([opById(pocket().id).on, st.history.length], [false, h + 1], '3: a tick from the board: the operation is off, ONE undo step');
  eq(boardRows(), screenRows(), '3: the rows again = the screen\'s (unticked)');
  prep.run(OPS_LIST, { kind: 'tick', row: pocket().id, value: true });
  const order0 = ids();
  h = st.history.length;
  prep.run(OPS_LIST, { kind: 'reorder', row: order0[0], to: 1 });
  eq([ids(), st.history.length], [[order0[1], order0[0], ...order0.slice(2)], h + 1], '3: Move down from the board: the order changes, ONE undo step');
  prep.run(OPS_LIST, { kind: 'reorder', row: order0[0], to: 0 });
  eq(ids(), order0, '3: Move up: back');
  // suppressed: its box is disabled on screen; the board's tick does nothing
  app.prepare.board.list.onSuppress(storeOps().find((o) => o.type === 'online'));
  const online = storeOps().find((o) => o.type === 'online');
  h = st.history.length;
  prep.run(OPS_LIST, { kind: 'tick', row: online.id, value: false });
  eq([opById(online.id).on !== false, st.history.length], [true, h], '3: a suppressed row\'s tick from the board changes nothing (no step)');
  eq(prep.get(OPS_LIST).rows.find((r) => r.id === online.id).mark, 'dim', '3: a suppressed row is marked dim');
  app.prepare.board.list.onSuppress(online);

  // 4. open each type from the board's row menu: the card context, its pages / rows = the card's
  const TAB_OF = new Map(CARD_TABS.flatMap((t) => t.rows.map((r) => [r, t.id])));
  const rowKey = (el) => el.dataset.row || el.dataset.param;
  const cardOnScreen = () => {
    const rows = [...doc.querySelectorAll('#prepare-panel .cut-rows > .cut-row')].filter((el) => el.style.display !== 'none');
    const tabs = [...doc.querySelectorAll('#prepare-panel .cut-tab')].filter((b) => !b.hidden).map((b) => b.dataset.tab);
    const offered = doc.querySelector('#prepare-panel .cut-tabs').hidden ? [...new Set(rows.map((el) => TAB_OF.get(rowKey(el))))] : tabs;
    return offered.map((t) => [t, rows.filter((el) => TAB_OF.get(rowKey(el)) === t).map((el) => (el.classList.contains('is-off') ? '~' : '') + rowKey(el))]);
  };
  const cardOnBoard = () => {
    const v = cardView(board), card = link.top();
    const get = (k) => card.adapter.get(k);
    return card.panels.filter((p) => get(p.when) === true).map((p) => [p.id.slice(5), CARD_TABS.find((t) => `card.${t.id}` === p.id).rows.filter((r) => v.rows[r] !== false).map((r) => (get(`card.on.${r}`) ? '' : '~') + r)]);
  };
  for (const type of ['exterior', 'interior', 'pocket', 'online']) {
    const op = storeOps().find((o) => o.type === type);
    prep.run(OPS_LIST, { kind: 'menu', row: op.id, item: 'ops-edit' });
    eq(app.prepare.openId(), op.id, `4: ${type}: Edit from the board's row menu opens it`);
    eq(link.contexts.map((c) => c.id), ['prepare', 'card'], `4: ${type}: the card context on top`);
    const screen = cardOnScreen(), onBoard = cardOnBoard();
    console.log(`${type}: ${JSON.stringify(onBoard)}`);
    eq(onBoard, screen, `4: ${type}: the board's pages = the card's tabs, each with the card's shown rows (~ greyed) in order`);
    eq(link.top().panels.find((p) => p.id === 'card.tool').header(link.top().adapter.get), doc.querySelector('#prepare-panel .cut-op-title').textContent, `4: ${type}: the header = the card's title`);
    app.prepare.cancel();
    eq(link.contexts.map((c) => c.id), ['prepare'], `4: ${type}: Cancel releases the card context`);
  }

  // 5. steps: the board's = the card's own buttons'; OK = ONE step; Cancel = none
  const card = () => link.top().adapter;
  const depthMm = () => Number(opById(pocket().id).settings.cutDepth);
  const boardSteps = (dir, n) => { for (let i = 0; i < n; i++) { const cur = card().get('card.cutDepth'); card().run('card.cutDepth', { kind: 'value', value: cur + dir * 0.4, final: true }); } };
  const screenSteps = (dir, n) => { for (let i = 0; i < n; i++) app.press(doc.querySelector(`#prepare-panel .cut-row[data-param="cutDepth"] .cut-step[data-d="${dir}"]`)); };
  for (const unit of ['mm', 'in']) {
    SettingsManager.set('DOC_UNIT', unit);
    for (const dir of [1, -1]) {
      app.prepare.edit(pocket().id);
      const start = depthMm();
      boardSteps(dir, 3); const viaBoard = depthMm();
      app.prepare.cancel();
      eq(depthMm(), start, `5: ${unit} ${dir}: Cancel puts the depth back`);
      app.prepare.edit(pocket().id);
      screenSteps(dir, 3); const viaScreen = depthMm();
      app.prepare.cancel();
      console.log(`5: ${unit} ${dir > 0 ? '+' : '-'}x3 from ${start} mm: board ${viaBoard}, card ${viaScreen}`);
      ok(viaBoard !== start, `5: ${unit} ${dir}: the board's steps changed the depth`);
      eq(viaBoard, viaScreen, `5: ${unit} ${dir}: three board steps land where three presses of the card's own button land`);
    }
  }
  SettingsManager.set('DOC_UNIT', 'mm');
  h = st.history.length;
  app.prepare.edit(pocket().id);
  const d0 = depthMm();
  boardSteps(1, 3);
  card().run('card.ok.heights', { kind: 'tap' }); // (not an action: a page-suffixed id is the widget's; the action is card.ok)
  eq(app.prepare.openId(), pocket().id, '5: a widget id is not an action: still open');
  card().run('card.ok', { kind: 'tap' });
  eq([app.prepare.openId(), st.history.length, depthMm()], [null, h + 1, 7.5], `5: three steps from ${d0} mm then OK: closed, ONE undo step, depth 7.5 mm`);
  h = st.history.length;
  app.prepare.edit(pocket().id);
  boardSteps(1, 3);
  card().run('card.cancel', { kind: 'tap' });
  eq([app.prepare.openId(), st.history.length, depthMm()], [null, h, 7.5], '5: three steps then Cancel: no undo step, the depth as before');

  // 6. leaving Prepare releases the contexts
  app.prepare.edit(pocket().id);
  eq(link.contexts.map((c) => c.id), ['prepare', 'card'], '6: the card open');
  showStage('design');
  await new Promise((r) => setTimeout(r, 50)); // the stage mark is watched (a MutationObserver)
  eq(link.contexts.length, 0, '6: leaving Prepare releases the card and Prepare contexts');
  stop();
} finally { await app.close(); }
console.log(`esp-prepare-1182-node: ok (${checks} checks)`);
