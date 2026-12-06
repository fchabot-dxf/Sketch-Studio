// tests/op-suppress-1132-node.test.js — TASK 1132 (owner 2026-12-06: "Add a suppress option in right click"): Suppress / Unsuppress on an Operations row's menu.
// A suppressed operation is as if it were not there (cut-plan.js planMembers: no entry, no paths job, no hole ownership, not drawn, not exported), kept with its
// settings and its place in the list (greyed, "suppressed"), saved with the design, one undo step. The row's TICK is NOT the same (it only leaves an operation out of
// the views and the file: it is still generated and owns its holes).
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import { remakeAs, rowMenuAction } from './helpers/prepare-open.js';
import { worldToScreen } from '#ui/coords.js';
import { storeOps, captureStore } from '../apps/shaper/src/operations-store.js';
import { planEntries, planMemberItems } from '../apps/shaper/src/cut-plan.js';
import { shaperSvgOf } from '../apps/shaper/src/export-payload.js';
import { captureShaperDoc, applyShaperDoc } from '../apps/shaper/src/shaper-doc.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
SettingsManager.set('LENGTH_PRECISION', null);

const app = await open({ host: 'shaper' });
try {
  const st = app.state, doc = app.document;
  const sq = (n, x0) => { [[x0, 0], [x0 + 40, 0], [x0 + 40, 40], [x0, 40]].forEach(([x, y], i) => st.joints.set(`${n}j${i}`, { x, y, sketchId: 'sketch-1' })); for (let i = 0; i < 4; i++) st.shapes.push({ id: `${n}s${i}`, type: 'line', joints: [`${n}j${i}`, `${n}j${(i + 1) % 4}`], sketchId: 'sketch-1' }); };
  sq('A', 0); sq('B', 60);
  app.modes.showMode('prepare');
  const clickAt = (x, y) => { const pc = doc.getElementById('prepare-canvas'); const p = worldToScreen(pc, { x, y }); app.click(Math.round(p.x), Math.round(p.y), { target: pc }); };
  clickAt(0, 20); remakeAs(app, 'roughing'); app.press(doc.querySelector('.cut-ok'));
  clickAt(60, 20); remakeAs(app, 'roughing'); app.press(doc.querySelector('.cut-ok'));
  const [o1, o2] = storeOps().map((o) => o.id);
  const svgAll = shaperSvgOf(st, planEntries());
  const items = () => app.prepare.opList.inspect().items.filter((i) => i.id);
  const settings2 = JSON.stringify(storeOps().find((o) => o.id === o2).settings);
  const h0 = st.history.length;

  rowMenuAction(app, o2, 'ops-suppress');
  eq(st.history.length, h0 + 1, 'Suppress is ONE undo step');
  eq(planEntries().some((e) => e.opId === o2), false, 'no plan entry of the suppressed operation');
  eq(planMemberItems().some((i) => i.opId === o2), false, 'no paths job input (planMemberItems): nothing is generated for it');
  eq(items().map((i) => i.id), [o1, o2], 'its row stays in the list, in place');
  ok_(doc.querySelector(`#prepare-ops .ops-row[data-id="${o2}"]`).classList.contains('is-suppressed'), 'greyed');
  eq(/suppressed/.test(items().find((i) => i.id === o2).sub), true, 'its row says "suppressed"');
  eq(app.prepare.opList.inspectTicks().rows.filter((r) => r.id === o2).map((r) => [r.on, r.disabled]), [[true, true]], 'its tick keeps its value, shown disabled');
  // the export = the design without it
  const withSuppressed = shaperSvgOf(st, planEntries());
  assert.notEqual(withSuppressed, svgAll); checks++;
  const saved = JSON.parse(JSON.stringify(captureShaperDoc()));
  eq(saved.operations.find((o) => o.id === o2).suppressed, true, 'saved with the design');
  eq(JSON.stringify(storeOps().find((o) => o.id === o2).settings), settings2, 'its settings are kept');
  applyShaperDoc(JSON.parse(JSON.stringify(saved)), st); app.prepare.mount();
  eq(storeOps().find((o) => o.id === o2).suppressed, true, 'reopened: still suppressed');
  // deleting it gives the same file
  const s1 = JSON.stringify(captureStore());
  rowMenuAction(app, o2, 'ops-del');
  eq(shaperSvgOf(st, planEntries()), withSuppressed, 'the file is byte-identical to the design without the operation');
  app.undo();
  eq(JSON.stringify(captureStore()), s1, 'Undo of the delete');
  // Unsuppress
  const menuLabel = () => { const pick = doc.querySelector(`#prepare-ops .ops-row[data-id="${o2}"] .ops-pick`); const W = app.window; const fire = (C, t, o) => pick.dispatchEvent(new C(t, { bubbles: true, cancelable: true, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: 0, clientY: 0, ...o })); fire(W.PointerEvent, 'pointerdown', { button: 2, buttons: 2 }); fire(W.PointerEvent, 'pointerup', { button: 2, buttons: 0 }); fire(W.MouseEvent, 'contextmenu', { button: 2, buttons: 0 }); const t = doc.querySelector('.sk-context-menu [data-id="ops-suppress"]').textContent; app.press(doc.querySelector('.sk-context-menu [data-id="ops-suppress"]')); return t; };
  eq(menuLabel(), 'Unsuppress', 'the menu item reads Unsuppress');
  eq(planEntries().some((e) => e.opId === o2), true, 'unsuppressed: it is generated and in the plan again');
  eq(shaperSvgOf(st, planEntries()), svgAll, 'the file is as before the suppress');
  eq(JSON.stringify(storeOps().find((o) => o.id === o2).settings), settings2, 'settings survived');
  app.undo();
  eq(storeOps().find((o) => o.id === o2).suppressed, true, 'Undo of Unsuppress: suppressed again');
  console.log(`op-suppress-1132-node: ${checks} checks passed`);
} finally { app.close(); }
function ok_(c, m) { assert.ok(c, m); checks++; }
