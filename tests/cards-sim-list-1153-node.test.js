// tests/cards-sim-list-1153-node.test.js — TASK 1153 PART 8 (owner: "Make this card the op card and also keep the tick check box on prepare and simulate" / "But dont keep
// the line about tool change"): the Simulation stage's bottom card IS the Operations list, the same list as Prepare's (prepare-stage.js mountList: one declared list):
//  1. #review-ops holds the list: the same rows, words and ticks as Prepare's; no bit-change heading rows ("Change to <bit>") in either, nor in the page's text;
//  2. a tick there unticks the operation (Prepare's row too) and the Simulation's inputs (planReliefItems / planEntries of the ticked operations) lose it; ticked back, back;
//  3. its row menu (a right click) has Suppress (one undo step), Edit and Duplicate; Edit shows Prepare with that operation open;
//  4. a tap on a row there lights that row in both lists (TASK 1132's selected row);
//  5. the 3D view's inputs carry no notes lines (shaper-app.js reviewInputs: checked in its source: the page's views need three.js, see the live test).
// On the Shaper node page (tests/helpers/node-app.js mounts the card as shaper-app.js does). Fails on main (c7d626f3): no #review-ops, no prepare.mountList.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { open } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import { remakeAs } from './helpers/prepare-open.js';
import { worldToScreen } from '#ui/coords.js';
import { storeOps } from '../apps/shaper/src/operations-store.js';
import { planEntries, planReliefItems, isTicked } from '../apps/shaper/src/cut-plan.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
SettingsManager.set('LENGTH_PRECISION', null);

const src = fs.readFileSync(new URL('../apps/shaper/src/shaper-app.js', import.meta.url), 'utf8');
ok(!/notes:\s*planNotes/.test(src) && !/\bplanNotes\b(?!\s*=)/.test(src.replace(/\/\/.*$/gm, '')), '5: the 3D view\'s inputs have no notes lines (no planNotes in shaper-app.js)');

const app = await open({ host: 'shaper' });
try {
  const st = app.state, doc = app.document;
  const host = doc.getElementById('review-ops');
  ok(Boolean(host) && host.closest('#view-review') !== null, '1: the Simulation stage has its Operations card (#review-ops)');
  ok(typeof app.prepare.mountList === 'function' && Boolean(app.reviewOps), '1: mounted through Prepare\'s one list (prepare.mountList)');
  const sq = (n, x0) => { [[x0, 0], [x0 + 40, 0], [x0 + 40, 40], [x0, 40]].forEach(([x, y], i) => st.joints.set(`${n}j${i}`, { x, y, sketchId: 'sketch-1' })); for (let i = 0; i < 4; i++) st.shapes.push({ id: `${n}s${i}`, type: 'line', joints: [`${n}j${i}`, `${n}j${(i + 1) % 4}`], sketchId: 'sketch-1' }); };
  sq('A', 0); sq('B', 60);
  app.modes.showMode('prepare');
  const clickAt = (x, y) => { const pc = doc.getElementById('prepare-canvas'); const p = worldToScreen(pc, { x, y }); app.click(Math.round(p.x), Math.round(p.y), { target: pc }); };
  clickAt(0, 20); remakeAs(app, 'roughing'); app.press(doc.querySelector('.cut-ok'));
  clickAt(60, 20); remakeAs(app, 'interior'); app.press(doc.querySelector('.cut-ok'));
  const [o1, o2] = storeOps().map((o) => o.id);
  app.modes.showMode('review');
  const rows = (l) => l.inspect().items.filter((i) => i.id).map((i) => [i.id, i.text, i.sub]);
  eq(rows(app.reviewOps), rows(app.prepare.opList), '1: the same rows, in the same words, as Prepare\'s list');
  eq(rows(app.reviewOps).map((r) => r[0]).filter((id) => id === o1 || id === o2), [o1, o2], '1: both operations listed');
  eq([app.reviewOps.inspect().items.filter((i) => 'heading' in i), app.prepare.opList.inspect().items.filter((i) => 'heading' in i)], [[], []], '1: no bit-change heading rows in either list');
  ok(!doc.body.textContent.includes('Change to'), '1: no "Change to <bit>" text anywhere in the page');
  // 2. a tick in the Simulation card
  const relief0 = planReliefItems(st, { ticked: true }).length, entries0 = planEntries({ ticked: true }).filter((e) => e.opId === o2).length;
  ok(relief0 > 0 && entries0 > 0, '2: setup: the Inside is in the Simulation\'s inputs');
  const tick = (id) => host.querySelector(`.ops-row[data-id="${id}"] .ops-tick input`);
  app.press(tick(o2));
  eq([isTicked(storeOps().find((o) => o.id === o2)), app.prepare.opList.inspectTicks().rows.find((r) => r.id === o2).on, app.reviewOps.inspectTicks().rows.find((r) => r.id === o2).on], [false, false, false], '2: unticked there: the operation, Prepare\'s row and its own row');
  eq(planEntries({ ticked: true }).filter((e) => e.opId === o2).length, 0, '2: the Simulation\'s inputs (the ticked plan) lose it');
  ok(planReliefItems(st, { ticked: true }).length < relief0, '2: the 3D view\'s items lose it');
  app.press(tick(o2));
  eq([isTicked(storeOps().find((o) => o.id === o2)), planReliefItems(st, { ticked: true }).length], [true, relief0], '2: ticked back: back in the views\' inputs');
  // 3. the row menu
  const menu = (id) => {
    const pick = host.querySelector(`.ops-row[data-id="${id}"] .ops-pick`), W = app.window;
    const fire = (C, t, o) => pick.dispatchEvent(new C(t, { bubbles: true, cancelable: true, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: 0, clientY: 0, ...o }));
    fire(W.PointerEvent, 'pointerdown', { button: 2, buttons: 2 }); fire(W.PointerEvent, 'pointerup', { button: 2, buttons: 0 }); fire(W.MouseEvent, 'contextmenu', { button: 2, buttons: 0 });
    return [...doc.querySelectorAll('.sk-context-menu [data-id]')];
  };
  const items = menu(o1).map((b) => b.dataset.id);
  ok(['ops-edit', 'ops-dup', 'ops-suppress'].every((k) => items.includes(k)), `3: its menu has Edit, Duplicate and Suppress (${items.join(', ')})`);
  const h0 = st.history.length;
  app.press(doc.querySelector('.sk-context-menu [data-id="ops-suppress"]'));
  eq([storeOps().find((o) => o.id === o1).suppressed, st.history.length], [true, h0 + 1], '3: Suppress from the Simulation card: one undo step');
  app.modes.showMode('prepare'); app.undo(); app.modes.showMode('review'); // the undo itself in Prepare (the Simulation stage's own keys are not this task's)
  eq(Boolean(storeOps().find((o) => o.id === o1).suppressed), false, '3: undone');
  // 4. a tap lights the row in both lists
  app.press(host.querySelector(`.ops-row[data-id="${o2}"] .ops-pick`));
  eq([app.reviewOps.inspect().items.filter((i) => i.picked).map((i) => i.id), app.prepare.opList.inspect().items.filter((i) => i.picked).map((i) => i.id)], [[o2], [o2]], '4: the tapped row is the one lit row, in both lists');
  // 3. Edit goes to Prepare with the operation open
  menu(o1);
  app.press(doc.querySelector('.sk-context-menu [data-id="ops-edit"]'));
  eq([app.modes.current(), app.prepare.openId()], ['prepare', o1], '3: Edit shows Prepare with that operation open');
  app.prepare.cancel();
} finally { await app.close(); }
console.log(`cards-sim-list-1153-node: ${checks} checks passed`);
