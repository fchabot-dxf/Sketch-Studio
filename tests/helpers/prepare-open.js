// tests/helpers/prepare-open.js — TASK S2 (docs/OPERATIONS-MODEL.md 4.2-4.4, owner rulings turns 2716-2719): editing is deliberate. An operation is OPENED (the Operations
// list's Edit button), edited and confirmed (OK); a click on the canvas only selects. The node tests written before S2 clicked a shape to see and edit its settings,
// then clicked the next shape. clickOpen(app, click) stands for the user's steps of today, through the page's own calls (the buttons' calls, prepare-stage.js):
//   OK on the operation open now (the previous pick's), the click, and, when it picked exactly ONE shape that is already in an operation, that operation opened (its
//   first in the list: the row's Edit). A click on a shape in no operation, on several, or on nothing only selects (the quick flow's type menu).
// remakeAs(app, type) (TASK 1105) stands for what a user does today where the tests changed the OPEN operation's type in its card (the card's type menu is gone, owner:
//   "id rather delete it and make a new one"): the card's Cancel, the operation (when it is still there: it was not this session's new one) deleted by its list row's X,
//   its shapes selected again, then the operations toolbar's button of `type` (a NEW operation of the type holding them, open). No operation open: the button alone.
import { membersOf } from '../../apps/shaper/src/operations-store.js';
import { keyOf } from '../../apps/shaper/src/cut-plan.js';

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

/** TASK 1106: open an Operations list row's context menu and press one of its items ('ops-edit' | 'ops-dup' | 'ops-del'). */
export function rowMenuAction(app, opId, actionId) {
  const doc = app.document, row = doc.querySelector(`#prepare-ops .ops-row[data-id="${opId}"]`);
  if (!row) throw new Error(`#prepare-ops .ops-row[data-id="${opId}"] not found`);
  row.dispatchEvent(new app.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 50, clientY: 50, button: 2 }));
  const item = doc.querySelector(`.sk-context-menu [data-id="${actionId}"]`);
  if (!item) throw new Error(`.sk-context-menu [data-id="${actionId}"] not found`);
  app.press(item);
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
}
