// tests/helpers/prepare-open-live.js — TASK S2 (docs/OPERATIONS-MODEL.md 9.1, owner rulings turns 2716-2720): editing is deliberate in the real Shaper page. An operation
// is OPENED (the Operations list: its row's Edit, TASK 1106: in its menu), edited and confirmed (the card's OK); a click on the canvas only selects. The live tests written before
// S2 clicked a shape to see and edit its settings; these helpers stand for the user's steps today, through the page's own buttons (real mouse / touch, t.clickEl):
//   okLive(t)               the card's OK, when an operation is open; TASK 817: then waits until its paths are generated (in the background) as before they were at once
//   openOpLive(t, opId)     its list row's menu, Edit (TASK 1106: rowMenuActionLive below; a folded list, the phone's closed sheet, is opened for it: it is hidden
//                           while the operation is open and shows again, open, when it closes)
//   clickOpenLive(t, click) OK, the click (t.clickWorld ...), and when it picked exactly ONE shape that is already in an operation, that operation opened (its first in
//                           the list); a shape in no operation, several, or nothing: only selected (TASK S3: no card; a new operation: typeLive below)
//   stepLive(t, change)     a change made in the open operation, then OK and the operation opened again: its own undo step (as each card change was before S2)
//   previewLive(t, what)    TASK 817: the open operation's Preview (the card's button), then waits until its paths for the card's settings now are drawn (the
//                           button's state 'fresh'): the open operation's paths, tab marks, direction legend and levels / clearing notes show after it (or OK)
import { sleep } from './cdp-browser.js';
import { primeBitLive } from '../bits-1111.js'; // TASK 1111: a new operation starts with a bit (the test's subject is not the bit)

const openId = (t) => t.evalJs(`(() => { const op = window.__prepareView && window.__prepareView.activeOp(); return op ? op.id : null; })()`); // the operation open now (null: none)

// TASK 1106: a folded list (the phone's closed sheet) a helper OPENED to reach a row's Edit / Duplicate: the list is hidden while that operation is open and shows
// again, open, when it closes; the user folds it back then (the steps before 1106 folded it right after Edit). foldBack(t) does that once the operation is closed.
let refold = false;
async function foldBack(t) {
  if (!refold) return;
  refold = false;
  if (await t.evalJs(`!document.getElementById('prepare-ops').hidden && !document.querySelector('#prepare-ops .ops-body').hidden`)) { await t.clickEl('#prepare-ops .ops-head'); await sleep(250); }
}

export async function okLive(t) {
  if (await openId(t)) {
    await t.clickEl('#prepare-panel .cut-ok'); await sleep(200);
    await t.waitFor(`import('/apps/shaper/src/op-paths.js').then((m) => m.generatingCount() === 0)`, 'the paths of OK generated (TASK 817: in the background)', 120000);
  }
  await foldBack(t);
}

export async function previewLive(t, what = 'the preview') {
  await t.clickEl('#prepare-panel .cut-preview');
  await t.waitFor(`document.querySelector('#prepare-panel .cut-preview').dataset.state === 'fresh'`, `${what} drawn (TASK 817: generated in the background)`, 120000);
}

/** TASK 1106 (owner: "Make a right click menu for delete duplicate and edit"): a row's action is in its MENU. rowMenuActionLive(t, opId, item): a folded list (the
 *  phone's closed sheet) opened for the row, the row's text focused and its Menu key pressed (op-list.js: the same menu a right click and a finger held still open;
 *  those two gestures are tests/list-menu-1106-live.test.js's: this helper needs only t's evalJs, waitFor, clickEl), then the menu's item clicked / tapped for real
 *  (t.clickEl): 'ops-edit' Edit, 'ops-dup' Duplicate, 'ops-del' Delete. Returns whether the list was folded. The list must be showing: while an operation is open it
 *  is hidden (TASK 1106), so a user presses OK or Cancel first. */
export async function rowMenuActionLive(t, opId, item) {
  if (await t.evalJs(`document.getElementById('prepare-ops').hidden`)) throw new Error(`rowMenuActionLive(${opId}, ${item}): the Operations list is hidden (an operation is open: OK or Cancel it first)`);
  const folded = await t.evalJs(`document.querySelector('#prepare-ops .ops-body').hidden`);
  if (folded) { await t.clickEl('#prepare-ops .ops-head'); await sleep(250); }
  await t.waitFor(`!!document.querySelector('#prepare-ops .ops-row[data-id="${opId}"]')`, `the list row of ${opId} (listed: ` + JSON.stringify(await t.evalJs(`[...document.querySelectorAll('#prepare-ops .ops-row')].map((r) => r.dataset.id + ' ' + r.textContent)`)) + ')');
  await t.evalJs(`(() => { const p = document.querySelector('#prepare-ops .ops-row[data-id="${opId}"] .ops-pick'); p.scrollIntoView({ block: 'nearest' }); p.focus();
    p.dispatchEvent(new KeyboardEvent('keydown', { key: 'ContextMenu', code: 'ContextMenu', bubbles: true, cancelable: true })); })()`);
  await t.waitFor(`!!document.querySelector('.sk-context-menu [data-id="${item}"]')`, `the row menu of ${opId}: ${item}`);
  await t.clickEl(`.sk-context-menu [data-id="${item}"]`);
  if (folded && item !== 'ops-del') refold = true; // its operation opens: folded back when it closes (foldBack)
  return folded;
}

export async function openOpLive(t, opId) {
  await rowMenuActionLive(t, opId, 'ops-edit');
  await t.waitFor(`(() => { const a = document.querySelector('#prepare-panel .cut-actions'); return a && !a.hidden && window.__prepareView.activeOp() && window.__prepareView.activeOp().id === ${JSON.stringify(opId)}; })()`, `operation ${opId} open`);
}

export async function clickOpenLive(t, click) {
  await okLive(t);
  await click();
  await sleep(150);
  const opId = await t.evalJs(`import('/apps/shaper/src/operations-store.js').then((m) => { const ts = window.__prepareView.selectedTargets(); if (ts.length !== 1) return null;
    const mm = m.membersOf(ts[0].kind + ':' + ts[0].id)[0]; return mm ? mm.op.id : null; })`);
  if (opId) await openOpLive(t, opId);
}

// TASK S3 (owner turns 2944-2950): a NEW operation comes from Prepare's operations toolbar (#prepare-ribbon: #op-type-<id>), and a click on a shape shows no card.
// typeLive(t, id) = the type pick the tests made in the card before S3: the toolbar's button (the selected shapes' NEW operation, opened; nothing selected: an empty
// one). TASK 1105 (owner: "I dont need to change a cut type after its created ... id rather delete it and make a new one"): the card has no type menu; with an
// operation open, the user's steps: the card's Cancel, the operation (when it is still there: it was not this session's new one) deleted by its list row's Delete, its
// shapes selected again, then the button. A button that does not fit the toolbar (a phone held upright) is in its section's dropdown (the section's name button), as
// in Design's ribbon. selectedLive(t, what) waits until the click selected a shape.
export async function typeLive(t, id, { bit = true } = {}) {
  const open = await t.evalJs(`(() => { const op = window.__prepareView && window.__prepareView.activeOp(); return op ? { id: op.id, keys: op.geometry.map((r) => r.key) } : null; })()`);
  if (open) {
    await t.clickEl('#prepare-panel .cut-cancel'); await sleep(200);
    if (await t.evalJs(`!!document.querySelector('#prepare-ops .ops-row[data-id="${open.id}"]')`)) {
      const folded = await rowMenuActionLive(t, open.id, 'ops-del');
      await t.waitFor(`!document.querySelector('#prepare-ops .ops-row[data-id="${open.id}"]')`, `operation ${open.id} deleted`);
      if (folded) refold = true;
    }
    await foldBack(t);
    await t.evalJs(`window.__prepareView.setSelection(${JSON.stringify(open.keys)}.map((k) => { const i = k.indexOf(':'); return { kind: k.slice(0, i), id: k.slice(i + 1) }; }))`);
  }
  if (bit) await primeBitLive(t, id); // TASK 1111: the new operation starts with a bit (tests/bits-1111.js primeBitLive; `bit: false`: none, it asks)
  if (await t.evalJs(`(() => { const b = document.getElementById('op-type-${id}'); return !b || b.hidden; })()`)) {
    const name = await t.evalJs(`(() => { const b = document.getElementById('op-type-${id}'), g = b && b.closest('.sk-ribbon-group'); return g ? '#prepare-ribbon .sk-ribbon-group[data-section="' + g.dataset.section + '"] button.sk-ribbon-group-label' : null; })()`);
    await t.clickEl(name);
    await t.waitFor(`!!document.querySelector('.sk-ribbon-sect-menu.show .sk-ribbon-sect-item[data-id="op-type-${id}"]')`, `the toolbar's dropdown row of ${id}`);
    await t.clickEl(`.sk-ribbon-sect-menu.show .sk-ribbon-sect-item[data-id="op-type-${id}"]`);
  } else await t.clickEl(`#op-type-${id}`);
  await sleep(150);
}
export async function selectedLive(t, what = 'the click picks a shape') {
  await t.waitFor(`!!window.__prepareView && window.__prepareView.selectedTargets().length > 0`, what);
}

export async function stepLive(t, change) {
  const before = await openId(t), h = await t.evalJs(`window.__designController && window.__designController.state ? window.__designController.state.history.length : 0`);
  const out = await change();
  const now = await openId(t);
  if (now && (now !== before || await t.evalJs(`window.__designController.state.history.length`) > h)) { await okLive(t); await openOpLive(t, now); }
  return out;
}
