// apps/shaper/src/op-list.js — TASK 743: Prepare's OPERATIONS list (operations.js: a display grouping of the cut plan, the user's job plan; the exported SVG never changes).
// A pure view of the operations it is given (getOps(): planOperations, in order), grouped under tool headings ("Change to ¼″ end mill": one heading per run
// of operations with the same bit). Per row: a drag grip, the number, the operation (type · depth(s) in the doc unit, its regions and steps / tabs), and
// TASK 745 a delete bin. A tap on the operation selects its regions on the canvas (onPick(op)). The header folds the list (open by default on a wide screen,
// folded on a phone: the one layout rule below).
// REORDER (TASK 745, owner turns 2171-2173: no arrow buttons; TASK 1106: the ⋮⋮ grip drags at once on mouse, pen AND touch, matching Design's handle-grabs-at-once
// rule in input-manager.js, while the row body keeps native scrolling and touch-and-hold opens the shared context menu via #ui/long-press.js): onMove(keys) gets the
// whole new order.
//  * Mouse / pen / touch on the GRIP (.ops-grip, 44 px on phone, touch-action: none): lifts at once (.ops-lifted + haptic on touch) and drags to reorder; release drops it.
//  * Touch on the row body (.ops-pick): quick swipe = native scroll (no touch-action: none); tap = select (onPick); hold still (LONG_PRESS_MS, #ui/long-press.js) = context menu.
//  * Keyboard: the grip is focusable (ArrowUp / ArrowDown move the row); ContextMenu / Shift+F10 on a focused row open its context menu.
// ROW ACTIONS (TASK 1106): Edit, Duplicate and Delete live in the ONE shared context menu (#ui/context-menu.js showContextMenu: right click on desktop, touch-and-hold
// on a phone, ContextMenu / Shift+F10 on keyboard); no inline Edit / Duplicate / Delete buttons remain in a row. (In Fusion mode only, the Fusion-specific Select in
// Fusion button stays on the selected row.) Double-click on a row still opens Edit.
// TICKS (TASK 798, owner turns 2515-2537): every row has a checkbox (op.on: ticked = shown in Prepare, the 3D Review, Paths / 2D and in the exported SVG; unticked =
// left out, its settings kept: the row stays, dimmed, and its tap still opens its card). Each tool heading has one too: ticked when all its operations are,
// mixed (indeterminate) when some, empty when none; a tap ticks them all, or unticks them all when all were ticked. onTick(ids, on) gets the operation ids. The
// Stock's box is ticked and disabled (op.tickable false: the board is in every file, the guide each export is placed by).
// ONE tap of a box never starts a drag or picks the row (the box is its own control).
import { mountDisclosure, CARET_SVG } from './disclosure.js'; // TASK 757: the fold (open on a wide screen, folded on a phone)
import { bindHint } from './hint.js';
import { showContextMenu } from '#ui/context-menu.js'; // TASK 1106: the ONE shared context menu
import { createLongPress } from '#ui/long-press.js';   // TASK 1106: the ONE touch-and-hold detector
const DRAG_START_PX = 4;    // a grip press that moves less than this is not a drag
const GRIP_SVG = '<svg width="10" height="16" viewBox="0 0 10 16" aria-hidden="true"><g fill="currentColor"><circle cx="3" cy="3" r="1.4"/><circle cx="7" cy="3" r="1.4"/><circle cx="3" cy="8" r="1.4"/><circle cx="7" cy="8" r="1.4"/><circle cx="3" cy="13" r="1.4"/><circle cx="7" cy="13" r="1.4"/></g></svg>';
// TASK S3 addition (owner turns 3046-3047, Fusion style): the OUT-OF-DATE mark of a row (op.outOfDate: its inputs changed since its paths were made): a warning-style
// triangle with an exclamation mark, declared once; its tooltip is the table's (param-hints.js opOutOfDate)
export const OUT_OF_DATE_SVG = '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M7 1.6L13 12.4H1z" fill="#f59e0b" stroke="#f59e0b" stroke-width="1.2" stroke-linejoin="round"/><path d="M7 5.4v3.4" stroke="#111" stroke-width="1.6" stroke-linecap="round"/><circle cx="7" cy="10.6" r="0.9" fill="#111"/></svg>';
// TASK 1085 (BUG-730): the CHANGED-BIT mark of a row (its copy of its bit differs from the bit in My bits now: tool-table.js bitCopyState): a bit (shank, flutes) with a
// blue dot, declared once; its tooltip is the table's (param-hints.js bitChanged: the card's words)
export const BIT_CHANGED_SVG = '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M4 1.5h3v4M4 1.5v4M3.2 5.5h4.6v7l-2.3 1-2.3-1zM3.4 8l4.2-1.4M3.4 10.6l4.2-1.4" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/><circle cx="11" cy="3.5" r="2.4" fill="#4c9aff"/></svg>';
const FUSION_SEL_SVG = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2.5 5V2.5H5M11 2.5h2.5V5M13.5 11v2.5H11M5 13.5H2.5V11" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M6.2 5.2l5 4.2-2.4.5.9 2.3-1.2.5-.9-2.3-1.4 1.6z" fill="currentColor"/></svg>';
// TASK 1106: Edit, Duplicate, Delete live in the shared context menu (no inline buttons in web mode); Fusion-only Select in Fusion stays on the selected Fusion row
const ROW_MENU = [
  { id: 'ops-edit', label: 'Edit', call: 'onEdit' },
  { id: 'ops-dup', label: 'Duplicate', call: 'onDuplicate' },
  { id: 'ops-del', label: 'Delete', call: 'onDelete' },
];
const ACTIONS = [
  { cls: 'ops-fusion-sel', svg: FUSION_SEL_SVG, words: (w) => `Select in Fusion for ${w}`, call: 'onSelectInFusion', show: true },
];

/**
 * createOpList(hostEl, { getOps, onMove, onPick, isPicked, isSelected, isOpen, isGenerating, isBitChanged, onEdit, onDuplicate, onDelete, onTick, onSelectInFusion, showSelectInFusion }) -> { refresh(), reveal(), inspect(), inspectActions(), inspectTicks(), setOpen(open) }
 *   getOps()       the operations, in order (operations.js describeOperations)
 *   onMove(keys)   a reorder: the operation keys in their new order
 *   onPick(op)     a tap on an operation (TASK S2: it selects it)
 *   isPicked(op)   TASK S2: whether one of its shapes is selected (the row is highlighted)
 *   isSelected(op) TASK S2: whether it is the selected row (its actions show)
 *   isOpen(op)     TASK S2: whether it is the operation open in the card
 *   isGenerating(op) TASK 817: whether its paths are being generated (its row spins: a ring over its number, in the number's own box, so nothing moves)
 *   (TASK S3: an operation with op.outOfDate shows the out-of-date mark after its text, its tooltip the table's opOutOfDate)
 *   isBitChanged(op) TASK 1085: whether its copy of its bit differs from the bit in My bits now (the changed-bit mark after its text, its tooltip the table's bitChanged)
 *   onEdit(op) / onDuplicate(op) / onDelete(op)   TASK S2: the selected row's actions (TASK 745: the delete)
 *   onTick(ids, on) TASK 798: a row's or a heading's checkbox (the operation ids, ticked or not)
 */
export function createOpList(hostEl, { getOps, onMove, onPick, isPicked = () => false, isSelected = () => false, isOpen = () => false, isGenerating = () => false, isBitChanged = () => false, onEdit = () => {}, onDuplicate = () => {}, onDelete = () => {}, onTick = () => {}, onSelectInFusion = null, showSelectInFusion = (op) => op.tickable !== false }) {
  if (!hostEl) return { refresh() {}, reveal() {}, inspect: () => null, inspectActions: () => null, inspectTicks: () => null };
  const calls = { onEdit, onDuplicate, onDelete, onSelectInFusion };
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
  const keys = () => ops.map((op) => op.key);
  const move = (from, to) => {
    if (to < 0 || to >= ops.length || to === from) return false;
    const k = keys();
    const [m] = k.splice(from, 1);
    k.splice(to, 0, m);
    onMove(k);
    return true;
  };

  // a drag: the row under the pointer is where it goes (above its middle: before it); the gap shows while dragging
  let drag = null;           // { from, y0, x0, pointerId, touch, lifted, moved, row }
  let swallowClick = false;  // a lifted grip's or fired hold's release must not also tap the row
  let holdOp = null, holdPick = null, activeTouchRow = false, lastTouchRowAt = 0;
  const openMenu = (op, x, y, touch, returnFocusTo) => showContextMenu({
    x, y, touch, returnFocusTo,
    items: ROW_MENU.map((m) => ({ id: m.id, label: m.label, onSelect: () => calls[m.call](op) })),
  });
  // TASK 1106: the ONE touch-and-hold detector (#ui/long-press.js): holding still on a row opens its context menu; moving > LONG_PRESS_SLOP disarms it for native scroll
  const hold = createLongPress({
    onFire: (x, y) => {
      const op = holdOp, ret = holdPick;
      holdOp = null; holdPick = null;
      if (!op) return;
      swallowClick = true; setTimeout(() => { swallowClick = false; }, 600);
      openMenu(op, x, y, true, ret);
    },
  });
  const cancelHold = () => { hold.cancel(); holdOp = null; holdPick = null; };
  const rowEls = () => [...body.querySelectorAll('.ops-row')];
  const dropIndex = (y) => {
    const rows = rowEls();
    let at = rows.length;
    for (let i = 0; i < rows.length; i++) { const r = rows[i].getBoundingClientRect(); if (y < r.top + r.height / 2) { at = i; break; } }
    return at; // the index the dragged row goes BEFORE (rows.length = at the end)
  };
  const showDrop = (at) => rowEls().forEach((r, i) => { r.classList.toggle('ops-drop-before', i === at && at !== drag.from && at !== drag.from + 1); r.classList.toggle('ops-drop-after', at === rowEls().length && i === at - 1 && at !== drag.from + 1); });
  const clearMarks = () => { for (const r of rowEls()) r.classList.remove('ops-dragging', 'ops-lifted', 'ops-drop-before', 'ops-drop-after'); };
  const endDrag = () => { drag = null; clearMarks(); };

  function onDown(e, i, op, row, pick) {
    swallowClick = false;
    if (drag || (e.button != null && e.button !== 0)) return;
    if (e.target.closest && e.target.closest('.ops-act, .ops-tick')) return; // the Fusion action and (TASK 798) the checkbox are controls of their own
    const touch = e.pointerType === 'touch';
    if (touch) { activeTouchRow = true; lastTouchRowAt = Date.now(); }
    const grip = e.target.closest && e.target.closest('.ops-grip');
    if (grip) { // TASK 1106: the ⋮⋮ grip lifts at once on mouse, pen AND touch (matches Design's handle-grabs-at-once rule; row body keeps scroll + hold menu)
      cancelHold();
      e.preventDefault();
      if (!touch && grip.setPointerCapture) grip.setPointerCapture(e.pointerId);
      drag = { from: i, y0: e.clientY, x0: e.clientX, pointerId: e.pointerId, touch, lifted: true, moved: false, row };
      if (touch) {
        row.classList.add('ops-lifted');
        if (win.navigator && typeof win.navigator.vibrate === 'function') win.navigator.vibrate(12); // a light haptic where the browser has one
      }
      return;
    }
    if (!touch) return; // mouse / pen: a click on the row picks it, right click opens the context menu
    holdOp = op; holdPick = pick;
    hold.start(e);
  }
  function onMoveEv(e) {
    if (e.pointerType === 'touch' && hold.pending) {
      if (!hold.move(e)) { holdOp = null; holdPick = null; } // left slop circle: cancel hold so native scroll takes over
    }
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (!drag.moved && Math.abs(e.clientY - drag.y0) < DRAG_START_PX) return;
    drag.moved = true;
    drag.row.classList.add('ops-dragging');
    showDrop(dropIndex(e.clientY));
  }
  function onUp(e) {
    if (e.pointerType === 'touch') {
      activeTouchRow = false; lastTouchRowAt = Date.now();
      if (hold.pointerId === e.pointerId) cancelHold();
    }
    if (!drag || e.pointerId !== drag.pointerId) return;
    const d = drag;
    endDrag();
    if (d.touch && d.lifted) { swallowClick = true; setTimeout(() => { swallowClick = false; }, 600); }
    if (!d.lifted || !d.moved || e.type !== 'pointerup') return;
    const at = dropIndex(e.clientY);
    move(d.from, at > d.from ? at - 1 : at);
  }
  // while dragging a grip on touch, cancel touchmoves (non-passive) so the browser does not scroll the list
  body.addEventListener('touchmove', (e) => { if (drag && drag.touch && drag.lifted && e.cancelable) e.preventDefault(); }, { passive: false });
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
    endDrag();
    cancelHold();
    ops = getOps();
    head.querySelector('.ops-count').textContent = String(ops.length);
    const out = [];
    if (!ops.length) {
      const p = doc.createElement('p'); p.className = 'ops-empty';
      p.textContent = 'No operations yet: pick a region and give it a cut type.';
      out.push(p);
    }
    let lastTool;
    const toolKeyOf = (op) => (op.tool ? op.tool.key : '');
    ops.forEach((op, i) => {
      const toolKey = toolKeyOf(op);
      if (toolKey !== lastTool) {
        lastTool = toolKey;
        // TASK 798: the heading's checkbox ticks / unticks this run of operations (the ones with this bit, up to the next heading)
        let end = i; while (end + 1 < ops.length && toolKeyOf(ops[end + 1]) === toolKey) end++;
        const all = ops.slice(i, end + 1), run = all.filter((o) => o.tickable !== false);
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
      if (isPicked(op)) row.classList.add('is-picked');
      if (isOpen(op)) row.classList.add('is-open'); // TASK S2: the operation open in the card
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
      const name = doc.createElement('span'); name.className = 'ops-name'; name.textContent = op.rowText;
      const sub = doc.createElement('span'); sub.className = 'ops-sub'; sub.textContent = [op.regions, op.detail].filter(Boolean).join(' · ');
      text.append(name, sub);
      pick.append(num, text);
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
      pick.addEventListener('dblclick', () => onEdit(op)); // TASK S2: a double-click opens it too
      // TASK S2: the selected row alone shows its actions, beside its text
      const acts = isSelected(op) ? ACTIONS.filter((a) => !a.show || Boolean(onSelectInFusion && showSelectInFusion(op))).map((a) => {
        const b = doc.createElement('button'); b.type = 'button'; b.className = `ops-act ${a.cls}`;
        if (a.svg) b.innerHTML = a.svg; else b.textContent = a.glyph;
        b.title = a.words(what); b.setAttribute('aria-label', b.title);
        b.addEventListener('click', () => calls[a.call](op));
        return b;
      }) : [];
      row.addEventListener('pointerdown', (e) => onDown(e, i, op, row, pick));
      row.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (e.pointerType === 'touch' || activeTouchRow || hold.pending || hold.fired || Date.now() - lastTouchRowAt < 700) return;
        openMenu(op, e.clientX, e.clientY, false, pick);
      });
      row.addEventListener('keydown', (e) => {
        if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
          e.preventDefault();
          const r = row.getBoundingClientRect();
          openMenu(op, Math.round(r.left + 24), Math.round(r.bottom), false, e.target);
        }
      });
      const tick = tickBox(op.on !== false, false, op.tickable === false,
        op.tickable === false ? 'The Stock is always exported: every file is placed by it' : op.on === false ? `Tick ${what}: show and export it` : `Untick ${what}: leave it out of the views and the file`);
      tick.querySelector('input').addEventListener('change', (e) => onTick([op.id], e.target.checked));
      row.append(grip, tick, pick, ...acts);
      out.push(row);
    });
    body.replaceChildren(...out);
  }

  /** TASK S2 (owner turn 2718): the first highlighted row in view, while the list is open (a folded list, e.g. the phone's closed sheet: nothing). */
  function reveal() {
    if (hostEl.hidden || !fold.open) return;
    const row = body.querySelector('.ops-row.is-picked');
    if (!row) return;
    const r = row.getBoundingClientRect(), b = body.getBoundingClientRect();
    if (r.top < b.top || r.bottom > b.bottom) row.scrollIntoView({ block: 'nearest' });
  }
  /** What the list shows: { open, items: [{ heading } | { id, text, sub, picked } | { empty }] } (tests). */
  const inspect = () => ({
    open: fold.open,
    items: [...body.children].map((el) => (el.classList.contains('ops-tool') ? { heading: el.textContent }
      : el.classList.contains('ops-row') ? { id: el.dataset.id, text: el.querySelector('.ops-name').textContent, sub: el.querySelector('.ops-sub').textContent, picked: el.classList.contains('is-picked'), ...(el.classList.contains('is-out-of-date') ? { outOfDate: true } : {}), ...(el.classList.contains('is-bit-changed') ? { bitChanged: true } : {}) } : { empty: el.textContent })),
  });
  /** TASK S2: each row's actions (the selected row's Edit, Duplicate, X): [{ id, actions: ['ops-edit', ...] }] (tests). */
  const inspectActions = () => [...body.querySelectorAll('.ops-row')].map((el) => ({ id: el.dataset.id, actions: [...el.querySelectorAll('.ops-act')].map((b) => b.classList[1]) }));
  /** TASK 798: the checkboxes: { rows: [{ id, on, disabled }], groups: [{ heading, state: 'all' | 'some' | 'none', disabled }] } (tests). */
  const inspectTicks = () => ({
    rows: [...body.querySelectorAll('.ops-row')].map((el) => { const b = el.querySelector('.ops-tick input'); return { id: el.dataset.id, on: b.checked, disabled: b.disabled, off: el.classList.contains('is-off') }; }),
    groups: [...body.querySelectorAll('.ops-tool')].map((el) => { const b = el.querySelector('.ops-tick input'); return { heading: el.textContent, state: b.indeterminate ? 'some' : b.checked ? 'all' : 'none', disabled: b.disabled }; }),
  });
  return { refresh, reveal, inspect, inspectActions, inspectTicks, setOpen };
}
