// apps/shaper/src/op-list.js — TASK 743: Prepare's OPERATIONS list (operations.js: a display grouping of the cut plan, the user's job plan; the exported SVG never changes).
// A pure view of the operations it is given (getOps(): planOperations, in order), grouped under tool headings ("Change to ¼″ end mill": one heading per run
// of operations with the same bit). Per row: a drag grip, the number, the operation (type · depth(s) in the doc unit, its regions and steps / tabs); its
// actions are its menu (TASK 1106, below; TASK 745's delete bin is its Delete). A tap on the operation selects its regions on the canvas (onPick(op)). The header folds the list (open by default on a wide screen,
// folded on a phone: the one layout rule below).
// REORDER (TASK 745, owner turns 2171-2173: no arrow buttons; "on phone it's hold and drag so no conflict with scroll"): onMove(keys) gets the whole new order.
//  * Mouse / pen: a drag on the GRIP starts at once (pointer capture on the grip).
//  * Touch (TASK 1106: the Design tab's own list rule, packages/ui/design-info-panel.js: a sketch name is held, then dragged; held STILL it opens its menu):
//    a finger on the row (not its box) that moves out of the hold-still circle (#ui/long-press.js LONG_PRESS_SLOP) before HOLD_MS is a normal scroll of the list
//    (native scrolling: nothing on the list has touch-action none). Held HOLD_MS, the row is ARMED (its touchmoves are cancelled from then on, so the list does not
//    scroll): a move out of the circle then LIFTS it (.ops-lifted, a light haptic through navigator.vibrate where the browser has it) and it follows the finger;
//    release drops it. Held STILL to LONG_PRESS_MS (the ONE hold detector, #ui/long-press.js) it opens the row's MENU instead (below) and lifts nothing. A held
//    release never also fires the row's tap (the click that follows is swallowed).
//  * Keyboard: the grip is focusable; ArrowUp / ArrowDown on it move the row (the grip keeps the focus).
// TASK S2 (owner turns 2716-2719): a tap on a row SELECTS it (onPick: the stage selects its shapes; nothing opens); a double-click on a row opens it (onEdit). The
// TASK 1132 (owner 2026-12-06): ONE lit state: the row the user tapped (isSelected: the selected look, its green border + fill); a shape tapped on the canvas lights NO row
// (S2's isPicked highlight and its reveal() scroll are retired). A row's text is one line each (its full words are its tooltip).
// TASK 1106 (owner 2026-12-03: "Make a right click menu for delete duplicate and edit"): a row's actions are its MENU, the ONE shared context menu
// (#ui/context-menu.js showContextMenu): a right click on the row, a touch held still (above), or the Menu key / Shift+F10 on a focused row (its grip or its
// text). ROW_MENU: Edit (onEdit: opens the operation), Duplicate (onDuplicate: its copy, opened), Delete (onDelete: the stage deletes it, ONE undo step; its shapes
// stay in their other operations). A row has no inline Edit / Duplicate / X any more; in Fusion the selected row keeps its Select in Fusion button (TASK 806).
// TICKS (TASK 798, owner turns 2515-2537): every row has a checkbox (op.on: ticked = shown in Prepare, the 3D Review, Paths / 2D and in the exported SVG; unticked =
// left out, its settings kept: the row stays, dimmed, and its tap still opens its card). Each tool heading has one too: ticked when all its operations are,
// mixed (indeterminate) when some, empty when none; a tap ticks them all, or unticks them all when all were ticked. onTick(ids, on) gets the operation ids. The
// Stock's box is ticked and disabled (op.tickable false: the board is in every file, the guide each export is placed by).
// ONE tap of a box never starts a drag or picks the row (the box is its own control).
import { mountDisclosure, CARET_SVG } from './disclosure.js'; // TASK 757: the fold (open on a wide screen, folded on a phone)
import { bindHint } from './hint.js';
import { showContextMenu } from '#ui/context-menu.js'; // TASK 1106: THE context menu (a row's actions)
import { bindDoubleActivation } from '#ui/double-activation.js'; // TASK 1147: THE double click / double tap detector
import { createLongPress, LONG_PRESS_SLOP } from '#ui/long-press.js'; // TASK 1106: THE touch-and-hold detector (a row held still: its menu)
const DRAG_START_PX = 4;    // a lifted row that moves less than this (vertically) is not moved yet
export const HOLD_MS = 350; // a touch held this long (still) arms the row: a move then lifts it (held still on to LONG_PRESS_MS: its menu)
const GRIP_SVG = '<svg width="10" height="16" viewBox="0 0 10 16" aria-hidden="true"><g fill="currentColor"><circle cx="3" cy="3" r="1.4"/><circle cx="7" cy="3" r="1.4"/><circle cx="3" cy="8" r="1.4"/><circle cx="7" cy="8" r="1.4"/><circle cx="3" cy="13" r="1.4"/><circle cx="7" cy="13" r="1.4"/></g></svg>';
// TASK S3 addition (owner turns 3046-3047, Fusion style): the OUT-OF-DATE mark of a row (op.outOfDate: its inputs changed since its paths were made): a warning-style
// triangle with an exclamation mark, declared once; its tooltip is the table's (param-hints.js opOutOfDate)
export const OUT_OF_DATE_SVG = '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M7 1.6L13 12.4H1z" fill="#f59e0b" stroke="#f59e0b" stroke-width="1.2" stroke-linejoin="round"/><path d="M7 5.4v3.4" stroke="#111" stroke-width="1.6" stroke-linecap="round"/><circle cx="7" cy="10.6" r="0.9" fill="#111"/></svg>';
// TASK 1085 (BUG-730): the CHANGED-BIT mark of a row (its copy of its bit differs from the bit in My bits now: tool-table.js bitCopyState): a bit (shank, flutes) with a
// blue dot, declared once; its tooltip is the table's (param-hints.js bitChanged: the card's words)
export const BIT_CHANGED_SVG = '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M4 1.5h3v4M4 1.5v4M3.2 5.5h4.6v7l-2.3 1-2.3-1zM3.4 8l4.2-1.4M3.4 10.6l4.2-1.4" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/><circle cx="11" cy="3.5" r="2.4" fill="#4c9aff"/></svg>';
// TASK 1111: the MISSING-BIT mark of a row (op.missingBit: an operation without a bit, it makes no toolpath): the same bit with an amber dot; its tooltip param-hints.js
// bitMissing, its row's words "Choose a tool"
export const BIT_MISSING_SVG = BIT_CHANGED_SVG.replace('fill="#4c9aff"', 'fill="#f59e0b"');
const FUSION_SEL_SVG = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2.5 5V2.5H5M11 2.5h2.5V5M13.5 11v2.5H11M5 13.5H2.5V11" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M6.2 5.2l5 4.2-2.4.5.9 2.3-1.2.5-.9-2.3-1.4 1.6z" fill="currentColor"/></svg>';
// TASK 1106: a row's MENU, in this order (plain words; each runs the stage's action of the same name). TASK 1182: exported, the ESP Panel board's row menu is it
export const ROW_MENU = [
  { id: 'ops-edit', label: 'Edit', call: 'onEdit' },
  { id: 'ops-dup', label: 'Duplicate', call: 'onDuplicate' },
  { id: 'ops-suppress', label: 'Suppress', call: 'onSuppress' }, // TASK 1132: reads Unsuppress on a suppressed row
  { id: 'ops-del', label: 'Delete', call: 'onDelete' },
];
/** TASK 1183: the menu of operation `op`'s row: ROW_MENU with Suppress reading Unsuppress on a suppressed row (TASK 1132). The list's menu and the ESP Panel
 *  board's row menu (esp-prepare.js: each row's own menu) are it. */
export const rowMenu = (op) => ROW_MENU.map((m) => (m.id === 'ops-suppress' && op.suppressed ? { ...m, label: 'Unsuppress' } : m));
// TASK 1182: what the list and the ESP Panel board's Operations list (esp-prepare.js) both show and do, declared once here:
/** The words of an operation's row: its number (null: the Stock), its text and its second line (bitHeadings false: the line names its bit). */
export const rowWords = (op, { bitHeadings = true } = {}) => ({ number: op.number, text: op.rowText,
  sub: [bitHeadings ? null : (op.tool ? op.tool.label : null), op.regions, op.detail].filter(Boolean).join(' \u00b7 ') }); // TASK 1132: with no heading rows the row names its bit
/** A row whose tick cannot be changed: the Stock (always exported) and a suppressed operation (TASK 1132: its tick keeps its value, shown disabled). */
export const tickLocked = (op) => op.tickable === false || Boolean(op.suppressed);
/** The keys of a reorder: row `from` moved to index `to` (null: no move: out of range or in place). */
export function movedKeys(keys, from, to) {
  if (to < 0 || to >= keys.length || to === from) return null;
  const k = [...keys];
  const [m] = k.splice(from, 1);
  k.splice(to, 0, m);
  return k;
}
/** The empty list's words. */
export const OPS_EMPTY_WORDS = 'No operations yet: pick a region and give it a cut type.';
// TASK 806: the selected row's inline action in Fusion (its label = aria-label and tooltip)
const ACTIONS = [
  { cls: 'ops-fusion-sel', svg: FUSION_SEL_SVG, words: (w) => `Select in Fusion for ${w}`, call: 'onSelectInFusion', show: true },
];

/**
 * createOpList(hostEl, { getOps, onMove, onPick, isSelected, isOpen, isGenerating, isBitChanged, onEdit, onDuplicate, onDelete, onTick, onSelectInFusion, showSelectInFusion }) -> { refresh(), reveal(), inspect(), inspectActions(), inspectTicks(), setOpen(open), open }
 *   getOps()       the operations, in order (operations.js describeOperations)
 *   onMove(keys)   a reorder: the operation keys in their new order
 *   onPick(op)     a tap on an operation (TASK S2: it selects it)
 *   bitHeadings    TASK 1132: true (default) = the bit-change heading rows ("Change to ¼″ end mill": one per run of one bit, each with a tick); false (Prepare: owner
 *                  2026-12-06, "the change bit label is useless") = no heading rows, each row's second line names its bit instead. THE one declaration of it.
 *   isSelected(op) TASK S2: whether it is the selected row (TASK 806: in Fusion its Select in Fusion button shows)
 *   isOpen(op)     TASK S2: whether it is the operation open in the card
 *   isGenerating(op) TASK 817: whether its paths are being generated (its row spins: a ring over its number, in the number's own box, so nothing moves)
 *   (TASK S3: an operation with op.outOfDate shows the out-of-date mark after its text, its tooltip the table's opOutOfDate)
 *   isBitChanged(op) TASK 1085: whether its copy of its bit differs from the bit in My bits now (the changed-bit mark after its text, its tooltip the table's bitChanged)
 *   onEdit(op) / onDuplicate(op) / onDelete(op)   TASK 1106: a row's menu (TASK S2's Edit, Duplicate; TASK 745's delete)
 *   onTick(ids, on) TASK 798: a row's or a heading's checkbox (the operation ids, ticked or not)
 */
export function createOpList(hostEl, { getOps, onMove, onPick, isSelected = () => false, isChunkSelected = () => false, onPickChunk = () => {}, onTickChunk = () => {}, bitHeadings = true, isOpen = () => false, isGenerating = () => false, isBitChanged = () => false, onEdit = () => {}, onDuplicate = () => {}, onSuppress = () => {}, onDelete = () => {}, onTick = () => {}, onSelectInFusion = null, showSelectInFusion = (op) => op.tickable !== false }) {
  if (!hostEl) return { refresh() {}, inspect: () => null, inspectActions: () => null, inspectTicks: () => null };
  const calls = { onEdit, onDuplicate, onSuppress, onDelete, onSelectInFusion };
  const doc = hostEl.ownerDocument;
  const win = doc.defaultView;
  hostEl.classList.add('ops-panel');
  hostEl.innerHTML = '';
  const headerRow = doc.createElement('div');
  headerRow.className = 'ops-header';
  const head = doc.createElement('button');
  head.type = 'button'; head.className = 'ops-head';
  head.innerHTML = '<span class="ops-title">Operations</span><span class="ops-count"></span>' + CARET_SVG;
  headerRow.append(head);
  const body = doc.createElement('div');
  body.className = 'ops-body';
  hostEl.append(headerRow, body);
  bindHint({ el: head, id: 'operations', iconOnly: true }); // TASK 805: its hint is a tooltip at the cursor (hint.js)
  const fold = mountDisclosure({ host: hostEl, head, body }); // TASK 757: the fold, declared once (disclosure.js), reused by the Export step's 3D info
  const setOpen = (v) => fold.setOpen(v);

  let ops = [];
  const expanded = new Set(); // TASK 1164: split operations whose depth-group sub-list is open (collapsed by default)
  const keys = () => ops.map((op) => op.key);
  const move = (from, to) => {
    const k = movedKeys(keys(), from, to); // TASK 1182: the one reorder rule (above)
    if (!k) return false;
    onMove(k);
    return true;
  };

  // a drag: the row under the pointer is where it goes (above its middle: before it); the gap shows while dragging
  let drag = null;           // { from, y0, x0, pointerId, touch, armed, lifted, moved, menu, timer, row, op, pick }
  let swallowClick = false;  // a held touch's release must not also tap the row
  let lastType = 'mouse';    // the last press's pointer type: a touch hold opens the menu itself, so the browser's own touch `contextmenu` is not a second one
  // TASK 1106: the row's menu (THE shared one): its items run the stage's actions; Escape / a choice gives the focus back to `focusTo`
  const openMenu = (op, x, y, touch, focusTo) => showContextMenu({ x, y, touch, returnFocusTo: focusTo,
    items: rowMenu(op).map((m) => ({ id: m.id, label: m.label, onSelect: () => calls[m.call](op) })) }); // TASK 1183: rowMenu, the one source
  // TASK 1106: a finger held still on a row to LONG_PRESS_MS: its menu, beside the finger (the press lifts nothing; its touchmoves stay cancelled until it is up)
  const hold = createLongPress({ onFire: (x, y) => { const d = drag; if (!d || !d.touch || d.lifted) return; d.menu = true; openMenu(d.op, x, y, true, d.pick); } });
  const rowEls = () => [...body.querySelectorAll('.ops-row')];
  const dropIndex = (y) => {
    const rows = rowEls();
    let at = rows.length;
    for (let i = 0; i < rows.length; i++) { const r = rows[i].getBoundingClientRect(); if (y < r.top + r.height / 2) { at = i; break; } }
    return at; // the index the dragged row goes BEFORE (rows.length = at the end)
  };
  const showDrop = (at) => rowEls().forEach((r, i) => { r.classList.toggle('ops-drop-before', i === at && at !== drag.from && at !== drag.from + 1); r.classList.toggle('ops-drop-after', at === rowEls().length && i === at - 1 && at !== drag.from + 1); });
  const clearMarks = () => { for (const r of rowEls()) r.classList.remove('ops-dragging', 'ops-lifted', 'ops-drop-before', 'ops-drop-after'); };
  // TASK 1156 (BUG-923): a repaint asked for while a drag is live (a paths job's result, a plan change, the Simulation card's refresh: every one ends in refresh()) is held
  // and done ONCE when the drag ends, so the dragged row, its marks and the drop target stay under the finger until it drops
  let repaintWanted = false;
  const endDrag = () => { if (drag && drag.timer) clearTimeout(drag.timer); hold.cancel(); drag = null; clearMarks(); if (repaintWanted) refresh(); };

  function onDown(e, i, op, row, pick) {
    lastType = e.pointerType || 'mouse';
    if (drag || (e.button != null && e.button !== 0)) return;
    if (e.target.closest && e.target.closest('.ops-act, .ops-tick, .ops-expand')) return; // TASK 806 / 798 / 1164: own controls
    const touch = lastType === 'touch';
    if (!touch) {
      if (!(e.target.closest && e.target.closest('.ops-grip'))) return; // a mouse / pen drags by the grip only (a click on the row picks it)
      e.preventDefault();
      const grip = row.querySelector('.ops-grip');
      if (grip.setPointerCapture) grip.setPointerCapture(e.pointerId);
      drag = { from: i, y0: e.clientY, x0: e.clientX, pointerId: e.pointerId, touch: false, armed: true, lifted: true, moved: false, menu: false, row };
      return;
    }
    drag = { from: i, y0: e.clientY, x0: e.clientX, pointerId: e.pointerId, touch: true, armed: false, lifted: false, moved: false, menu: false, row, op, pick, timer: null };
    drag.timer = setTimeout(() => { if (drag && drag.pointerId === e.pointerId) { drag.armed = true; drag.timer = null; } }, HOLD_MS);
    hold.start(e);
  }
  function onMoveEv(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (!drag.lifted) { // a touch not lifted yet
      if (drag.menu) return; // held still: its menu is open, the finger moves nothing
      hold.move(e); // out of the hold-still circle: no menu any more
      if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) <= LONG_PRESS_SLOP) return; // still holding still
      if (!drag.armed) { endDrag(); return; } // moved before the hold: a scroll of the list
      drag.lifted = true; // held, then moved: the row LIFTS and follows the finger
      drag.row.classList.add('ops-lifted');
      if (win.navigator && typeof win.navigator.vibrate === 'function') win.navigator.vibrate(12); // a light haptic where the browser has one
    }
    if (!drag.moved && Math.abs(e.clientY - drag.y0) < DRAG_START_PX) return;
    drag.moved = true;
    drag.row.classList.add('ops-dragging');
    showDrop(dropIndex(e.clientY));
  }
  function onUp(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const d = drag;
    if (d.lifted && d.moved && e.type === 'pointerup') { const at = dropIndex(e.clientY); move(d.from, at > d.from ? at - 1 : at); } // the drag is still live: the repaint the move asks for waits for endDrag
    endDrag();
    if (d.touch && d.armed) { swallowClick = true; setTimeout(() => { swallowClick = false; }, 600); }
  }
  // after the hold the finger drags the row (or holds its menu open), not the list: its touchmoves are cancelled (non-passive), so the browser does not take the
  // gesture for a scroll
  body.addEventListener('touchmove', (e) => { if (drag && drag.touch && drag.armed && e.cancelable) e.preventDefault(); }, { passive: false });
  hostEl.addEventListener('click', (e) => { if (swallowClick) { swallowClick = false; e.stopPropagation(); e.preventDefault(); } }, true);
  win.addEventListener('pointermove', onMoveEv);
  win.addEventListener('pointerup', onUp);
  win.addEventListener('pointercancel', onUp);

  const focusGrip = (key) => { const r = rowEls().find((el) => el.dataset.key === key); if (r) r.querySelector('.ops-grip').focus(); };

  // TASK 798: one checkbox (a native box in a 44 px touch target on a phone; title + aria-label = what a tap does)
  function tickBox(checked, mixed, disabled, title) {
    const wrap = doc.createElement('label'); wrap.className = 'ops-tick'; wrap.title = title;
    const input = doc.createElement('input'); input.type = 'checkbox';
    input.checked = checked; input.indeterminate = mixed; input.disabled = disabled;
    input.setAttribute('aria-label', title);
    wrap.append(input);
    return wrap;
  }

  function refresh() {
    if (!hostEl.isConnected) return; // TASK 1157: a list whose page is gone (a spinner timer that outlived it) paints nothing
    if (drag) { repaintWanted = true; return; } // TASK 1156: held until the drag ends (endDrag)
    repaintWanted = false;
    ops = getOps();
    head.querySelector('.ops-count').textContent = String(ops.length);
    const out = [];
    if (!ops.length) {
      const p = doc.createElement('p'); p.className = 'ops-empty';
      p.textContent = OPS_EMPTY_WORDS;
      out.push(p);
    }
    let lastTool;
    const toolKeyOf = (op) => (op.missingBit ? '__missing__' : op.tool ? op.tool.key : '');
    ops.forEach((op, i) => {
      const toolKey = toolKeyOf(op);
      if (bitHeadings && !op.suppressed && toolKey !== lastTool) { // TASK 1132: a suppressed row has no bit-change heading of its own and never breaks a run
        lastTool = toolKey;
        // TASK 798: the heading's checkbox ticks / unticks this run of operations (the ones with this bit, up to the next heading)
        let end = i; while (end + 1 < ops.length && (ops[end + 1].suppressed || toolKeyOf(ops[end + 1]) === toolKey)) end++;
        const all = ops.slice(i, end + 1).filter((o) => !o.suppressed), run = all.filter((o) => o.tickable !== false);
        const nOn = run.filter((o) => o.on !== false).length;
        const allOn = all.filter((o) => o.on !== false).length; // TASK 825 (V8): the heading's box shows EVERY row under it (the Stock is always on: untick the Guides beside it and the heading is mixed, not empty); a tap still acts on the tickable ones
        const h = doc.createElement('div'); h.className = 'ops-tool';
        const box = tickBox(allOn === all.length, allOn > 0 && allOn < all.length, !run.length,
          !run.length ? 'Always exported' : nOn === run.length ? `Untick all ${run.length}: leave them out of the views and the file` : `Tick all ${run.length}: show and export them`);
        box.dataset.group = op.heading;
        box.querySelector('input').addEventListener('change', () => onTick(run.map((o) => o.id), nOn !== run.length));
        const label = doc.createElement('span'); label.className = 'ops-tool-text'; label.textContent = op.heading;
        h.append(box, label);
        out.push(h);
      }
      const row = doc.createElement('div'); row.className = 'ops-row'; row.dataset.key = op.key; row.dataset.id = op.id;
      // TASK 898 (owner turns 3710-3712): its NUMBER is the operation's own (operations.js listNumbers: the one numbering, the file names' too); an unnumbered row
      // (the Stock: null) shows no number and is named by its text
      const n = op.number, what = n != null ? `operation ${n}` : op.rowText;
      if (isSelected(op)) row.classList.add('is-selected'); // TASK 1132: the tapped row: the ONE lit row (a canvas selection lights none)
      if (isOpen(op)) row.classList.add('is-open'); // TASK S2: the operation open in the card
      if (op.suppressed) row.classList.add('is-suppressed', 'is-off'); // TASK 1132: dimmed as an unticked one, its sub-line says "suppressed"
      if (op.on === false) row.classList.add('is-off'); // TASK 798: unticked (dimmed: left out of the views and the file)
      const grip = doc.createElement('span'); grip.className = 'ops-grip'; grip.tabIndex = 0; grip.setAttribute('role', 'button');
      grip.title = 'Drag to reorder (or Arrow Up / Down)'; grip.setAttribute('aria-label', `Reorder ${what}: Arrow Up / Arrow Down`);
      grip.innerHTML = GRIP_SVG;
      grip.addEventListener('keydown', (e) => {
        const to = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : null;
        if (to === null) return;
        e.preventDefault();
        if (move(i, to)) focusGrip(op.key);
      });
      const pick = doc.createElement('button'); pick.type = 'button'; pick.className = 'ops-pick'; pick.title = n != null ? `${n}. ${op.label}` : op.label;
      const num = doc.createElement('span'); num.className = 'ops-num'; num.textContent = n != null ? String(n) : '';
      if (isGenerating(op)) { row.classList.add('is-generating'); const spin = doc.createElement('span'); spin.className = 'ops-spin'; spin.setAttribute('role', 'img'); spin.setAttribute('aria-label', `${what[0].toUpperCase()}${what.slice(1)}: generating its paths`); num.append(spin); } // TASK 817
      const text = doc.createElement('span'); text.className = 'ops-text';
      const words = rowWords(op, { bitHeadings }); // TASK 1182: the row's words, declared once (above)
      const name = doc.createElement('span'); name.className = 'ops-name'; name.textContent = words.text;
      const sub = doc.createElement('span'); sub.className = 'ops-sub'; sub.textContent = words.sub;
      text.append(name, sub);
      pick.append(num, text);
      if (op.missingBit) { // TASK 1111: no bit: the missing-bit mark, after the text (as TASK 1085's changed-bit mark)
        row.classList.add('is-bit-missing');
        const mark = doc.createElement('span'); mark.className = 'ops-bit-missing'; mark.dataset.hint = 'bitMissing'; mark.setAttribute('role', 'img'); mark.setAttribute('aria-label', `${what[0].toUpperCase()}${what.slice(1)}: choose a tool`); mark.innerHTML = BIT_MISSING_SVG;
        bindHint({ el: mark, iconOnly: true });
        pick.append(mark);
      }
      if (isBitChanged(op)) { // TASK 1085: the changed-bit mark, after the text (before an out-of-date mark; the row's height never changes)
        row.classList.add('is-bit-changed');
        const mark = doc.createElement('span'); mark.className = 'ops-bit-changed'; mark.dataset.hint = 'bitChanged'; mark.setAttribute('role', 'img'); mark.setAttribute('aria-label', `${what[0].toUpperCase()}${what.slice(1)}: its bit was changed in My bits`); mark.innerHTML = BIT_CHANGED_SVG;
        bindHint({ el: mark, iconOnly: true });
        pick.append(mark);
      }
      if (op.outOfDate) { // TASK S3: the out-of-date mark, after the text (the row's height never changes)
        row.classList.add('is-out-of-date');
        const mark = doc.createElement('span'); mark.className = 'ops-stale'; mark.dataset.hint = 'opOutOfDate'; mark.setAttribute('role', 'img'); mark.setAttribute('aria-label', `${what[0].toUpperCase()}${what.slice(1)}: out of date, press Recalculate`); mark.innerHTML = OUT_OF_DATE_SVG;
        bindHint({ el: mark, iconOnly: true });
        pick.append(mark);
      }
      pick.addEventListener('click', () => onPick(op));
      bindDoubleActivation(pick, () => onEdit(op), { key: op.id }); // TASK S2: a double click opens it too; TASK 1147: a double TAP too (iOS sends no dblclick); the id names the row across the re-render of the first click
      // TASK 806: in Fusion the selected row shows its Select in Fusion button, beside its text
      const acts = isSelected(op) ? ACTIONS.filter((a) => !a.show || Boolean(onSelectInFusion && showSelectInFusion(op))).map((a) => {
        const b = doc.createElement('button'); b.type = 'button'; b.className = `ops-act ${a.cls}`;
        b.innerHTML = a.svg;
        b.title = a.words(what); b.setAttribute('aria-label', b.title);
        b.addEventListener('click', () => calls[a.call](op));
        return b;
      }) : [];
      row.addEventListener('pointerdown', (e) => onDown(e, i, op, row, pick));
      // TASK 1106: the row's menu: a right click (a touch hold is the long press above), the Menu key / Shift+F10 on the focused row (under the row)
      row.addEventListener('contextmenu', (e) => { e.preventDefault(); if (lastType !== 'touch') openMenu(op, e.clientX, e.clientY, false, pick); });
      row.addEventListener('keydown', (e) => {
        if (!(e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey))) return;
        e.preventDefault();
        const r = row.getBoundingClientRect();
        openMenu(op, Math.round(r.left + 24), Math.round(r.bottom), false, e.target);
      });
      const tick = tickBox(op.on !== false, false, tickLocked(op), // TASK 1132: a suppressed operation keeps its tick's value, shown disabled (TASK 1182: tickLocked)
        op.tickable === false ? 'The Stock is always exported: every file is placed by it' : op.on === false ? `Tick ${what}: show and export it` : `Untick ${what}: leave it out of the views and the file`);
      tick.querySelector('input').addEventListener('change', (e) => onTick([op.id], e.target.checked));
      const hasChunks = Array.isArray(op.chunks) && op.chunks.length > 0;
      const expandBtn = hasChunks ? (() => {
        const exp = expanded.has(op.id);
        const b = doc.createElement('button'); b.type = 'button'; b.className = 'ops-expand';
        b.setAttribute('aria-expanded', String(exp));
        b.setAttribute('aria-label', `${exp ? 'Collapse' : 'Expand'} depth groups of ${what}`);
        b.title = `${op.chunks.length} files`;
        b.innerHTML = CARET_SVG;
        b.addEventListener('click', (ev) => { ev.stopPropagation(); if (expanded.has(op.id)) expanded.delete(op.id); else expanded.add(op.id); refresh(); });
        return b;
      })() : null;
      row.append(grip, tick, pick, ...(expandBtn ? [expandBtn] : []), ...acts);
      out.push(row);
      if (hasChunks && expanded.has(op.id)) {
        const subList = doc.createElement('div'); subList.className = 'ops-sublist'; subList.dataset.opId = op.id;
        for (const ch of op.chunks) {
          const sr = doc.createElement('div'); sr.className = 'ops-chunk-row'; sr.dataset.opId = op.id; sr.dataset.chunk = ch.key;
          const parentOff = op.on === false || Boolean(op.suppressed);
          const chOn = !parentOff && ch.on !== false;
          if (!chOn) sr.classList.add('is-off');
          if (isChunkSelected(op, ch)) sr.classList.add('is-selected');
          const cTick = tickBox(chOn, false, parentOff, chOn ? `Untick ${ch.label}: leave this file out of views and export` : `Tick ${ch.label}: show and export this file`);
          cTick.querySelector('input').addEventListener('change', (e) => onTickChunk(op.id, ch.key, e.target.checked));
          const cPick = doc.createElement('button'); cPick.type = 'button'; cPick.className = 'ops-chunk-pick';
          cPick.title = `${ch.label} (${ch.subText})`;
          const cLabel = doc.createElement('span'); cLabel.className = 'ops-chunk-name'; cLabel.textContent = ch.label;
          const cMeta = doc.createElement('span'); cMeta.className = 'ops-chunk-meta'; cMeta.textContent = ch.subText;
          cPick.append(cLabel, cMeta);
          cPick.addEventListener('click', () => onPickChunk(op, ch));
          sr.append(cTick, cPick);
          subList.append(sr);
        }
        out.push(subList);
      }
    });
    body.replaceChildren(...out);
  }

  /** What the list shows: { open, items: [{ heading } | { id, text, sub, picked } | { empty }] } (tests). */
  const inspect = () => ({
    open: fold.open,
    items: [...body.children].map((el) => (el.classList.contains('ops-tool') ? { heading: el.textContent }
      : el.classList.contains('ops-row') ? { id: el.dataset.id, text: el.querySelector('.ops-name').textContent, sub: el.querySelector('.ops-sub').textContent, picked: el.classList.contains('is-selected'), ...(el.classList.contains('is-out-of-date') ? { outOfDate: true } : {}), ...(el.classList.contains('is-bit-changed') ? { bitChanged: true } : {}), ...(el.classList.contains('is-bit-missing') ? { missingBit: true } : {}) } : { empty: el.textContent })),
  });
  /** TASK S2: each row's inline actions (TASK 1106: only Fusion's Select in Fusion is left, on the selected row): [{ id, actions: ['ops-fusion-sel'] }] (tests). */
  const inspectActions = () => [...body.querySelectorAll('.ops-row')].map((el) => ({ id: el.dataset.id, actions: [...el.querySelectorAll('.ops-act')].map((b) => b.classList[1]) }));
  /** TASK 798: the checkboxes: { rows: [{ id, on, disabled }], groups: [{ heading, state: 'all' | 'some' | 'none', disabled }] } (tests). */
  const inspectTicks = () => ({
    rows: [...body.querySelectorAll('.ops-row')].map((el) => { const b = el.querySelector('.ops-tick input'); return { id: el.dataset.id, on: b.checked, disabled: b.disabled, off: el.classList.contains('is-off') }; }),
    groups: [...body.querySelectorAll('.ops-tool')].map((el) => { const b = el.querySelector('.ops-tick input'); return { heading: el.textContent, state: b.indeterminate ? 'some' : b.checked ? 'all' : 'none', disabled: b.disabled }; }),
  });
  return { refresh, inspect, inspectActions, inspectTicks, setOpen, get open() { return fold.open; } }; // open: TASK 1106, the fold (prepare-stage.js keeps it while an operation hides the list)
}
