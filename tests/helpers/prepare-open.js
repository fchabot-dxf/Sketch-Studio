// tests/helpers/prepare-open.js — TASK S2 (docs/OPERATIONS-MODEL.md 4.2-4.4, owner rulings turns 2716-2719): editing is deliberate. An operation is OPENED (the Operations
// list row's Edit: TASK 1106, its menu), edited and confirmed (OK); a click on the canvas only selects. The node tests written before S2 clicked a shape to see and edit its settings,
// then clicked the next shape. clickOpen(app, click) stands for the user's steps of today, through the page's own calls (the buttons' calls, prepare-stage.js):
//   OK on the operation open now (the previous pick's), the click, and, when it picked exactly ONE shape that is already in an operation, that operation opened (its
//   first in the list: the row's Edit). A click on a shape in no operation, on several, or on nothing only selects (the quick flow's type menu).
// remakeAs(app, type) (TASK 1105) stands for what a user does today where the tests changed the OPEN operation's type in its card (the card's type menu is gone, owner:
//   "id rather delete it and make a new one"): the card's Cancel, the operation (when it is still there: it was not this session's new one) deleted by its list row's
//   menu (TASK 1106: rowMenuAction below, its Delete),
//   its shapes selected again, then the operations toolbar's button of `type` (a NEW operation of the type holding them, open). No operation open: the button alone.
import { membersOf } from '../../apps/shaper/src/operations-store.js';
import { keyOf } from '../../apps/shaper/src/cut-plan.js';
import { pickOpen } from '../bits-1111.js'; // TASK 1111: the bit a test's new operation picks when its subject is not the bit

export function clickOpen(app, click) {
  app.prepare.ok();
  click();
  const pv = app.prepare.view(), ts = pv ? pv.selectedTargets() : [];
  if (ts.length !== 1) return;
  const m = membersOf(keyOf(ts[0].kind, ts[0].id))[0];
  if (m) app.prepare.edit(m.op.id);
}

/** editStep(app, change) — the node tests written before S2 made each card change its own undo step and kept the card open. This stands for the same steps today: when
 *  the change made one (it took its session's undo point, or a quick-flow pick created an operation, open), OK on that operation (one undo step) and the operation
 *  opened again (no undo point until its next change). A press that changes nothing (a tab, a menu opening) leaves the card as it is. */
export function editStep(app, change) {
  const id = app.prepare.openId(), h = app.state.history.length;
  change();
  const now = app.prepare.openId();
  if (now && (now !== id || app.state.history.length > h)) { app.prepare.ok(); app.prepare.edit(now); }
}

/** TASK 1106 (owner: "Make a right click menu for delete duplicate and edit"): a row's action is in its MENU. rowMenuAction(app, opId, item) = the user's steps: a
 *  right click on the row (the mouse's press, release, then the `contextmenu` event, the Windows order, as node-app.js rightClick), then the menu's item pressed
 *  ('ops-edit' Edit, 'ops-dup' Duplicate, 'ops-del' Delete). The list must be showing: while an operation is open it is hidden (TASK 1106), so a user presses OK or
 *  Cancel first. */
export function rowMenuAction(app, opId, item) {
  const doc = app.document, W = app.window;
  if (doc.getElementById('prepare-ops').hidden) throw new Error(`rowMenuAction(${opId}, ${item}): the Operations list is hidden (an operation is open: OK or Cancel it first)`);
  const pick = doc.querySelector(`#prepare-ops .ops-row[data-id="${opId}"] .ops-pick`);
  if (!pick) throw new Error(`#prepare-ops .ops-row[data-id="${opId}"] not found`);
  const fire = (C, type, o) => pick.dispatchEvent(new C(type, { bubbles: true, cancelable: true, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: 0, clientY: 0, ...o }));
  fire(W.PointerEvent, 'pointerdown', { button: 2, buttons: 2 }); fire(W.PointerEvent, 'pointerup', { button: 2, buttons: 0 }); fire(W.MouseEvent, 'contextmenu', { button: 2, buttons: 0 });
  const el = doc.querySelector(`.sk-context-menu [data-id="${item}"]`);
  if (!el) throw new Error(`the row menu of ${opId} has no ${item}`);
  app.press(el);
}

export function remakeAs(app, type) {
  const doc = app.document, pv = app.prepare.view(), op = pv ? pv.activeOp() : null;
  const press = (sel) => { const e = doc.querySelector(sel); if (!e) throw new Error(sel + ' not found'); app.press(e); };
  if (op) {
    const keys = op.geometry.map((r) => r.key);
    press('.cut-cancel');
    if (doc.querySelector(`#prepare-ops .ops-row[data-id="${op.id}"]`)) rowMenuAction(app, op.id, 'ops-del');
    pv.setSelection(keys.map((k) => { const i = k.indexOf(':'); return { kind: k.slice(0, i), id: k.slice(i + 1) }; }));
  }
  press(`#op-type-${type}`);
  // TASK 1111: a new operation has no bit (it makes no toolpath and asks): the user then picks one; these tests' subject is not the bit: it picks PICKED (its sizes
  // the record's own, the default 1/8 in end mill's: tests/bits-1111.js), as the open operation's field (the card's session)
  pickOpen(app);
}
