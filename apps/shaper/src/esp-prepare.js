// apps/shaper/src/esp-prepare.js — TASK 1182: Shaper's PREPARE stage (shown as "Toolpath") on the optional ESP Panel board (esp32-lab panel/SPEC.md: a 240 x 320
// touch screen), phase 2 of the plan. The WEBSITE's (main.js passes espPrepareContexts(prepare.board) to the Design panel's opt-in, esp-panel-design.js
// mountEspPanelSetting `contexts`): nothing here runs while Settings > ESP > "Connect ESP panel" is off, and the Fusion panel build never reaches this file.
//
// The board is OVERFLOW (owner ruling): every control on screen stays complete and unchanged; the board offers the SAME commands again. CONTEXT FIRST: the
// board shows what fits the moment, as panes pushed on the board's link (panelProfile.js pushContext) and released:
//   Prepare shown      the "Prepare" context: Operations (the operations list: its rows, ticks, the tapped row, the row menu, Move up / down) and Add (the
//                      operations toolbar: a new operation of each cut type, Recalculate, the Tool table).
//   an operation open  the "card" context on top: one page per tab of its card (cut-panel.js CARD_TABS, only the tabs its card offers), each tab's rows as the
//                      card shows them (cut-panel.js cardRows: hidden, shown, or greyed), with OK / Cancel / Preview. Released by OK, Cancel, a delete, Undo,
//                      leaving Prepare: whatever closes the card on screen.
// Each page is placed by the USER (the Board | Screen switches under the setting's row: the client lists every panel it has seen; nothing moves until he
// chooses). Operations placed on the board takes #prepare-ops off the screen, Add the toolbar's frame (#prepare-ribbon-frame); the drawing is fitted again in
// the room there is then (prepare-stage.js fit: the mount's own first fit).
// NOTHING OF ITS OWN: the rows, their words, the card model, every action are prepare-stage.js `board` (the list's own options, the card's own actions, the
// toolbar's own sections), the card's rows / values / steppers cut-panel.js's (cardRows, cardStepper: the board's - / + land on number-stepper.js stepFrom's
// values, as the card's buttons). So a tick is ONE undo step (the list's onTick: cutEdit), a reorder one, a delete one; a card's values are its session's
// (onSetField: nothing in the history until OK, nothing at all on Cancel). Lengths are in the document unit.
// TASK 1183 (esp32-lab Palette 0.29): each row carries its own menu (op-list.js rowMenu: Suppress or Unsuppress) and a locked tick says so (tickEnabled false: the
// Stock, a suppressed row: op-list.js tickLocked); a choice the card greys is sent greyed (enabled false: cut-panel.js boundaryPresets' disabled, clearingChoices'
// why), not left out; every choice list, label, range and unit is a LIVE prop (a function: the client sends it with `set` when it changes, no new layout), so My
// bits, a unit change, a Stock appearing reach the board without a refresh; both contexts are DECLARED up front (espPrepareContexts().declared: the profile's
// `contexts`), so their Board | Screen switches show from the start, and are pushed by id.
// The look: the Design panel's skin (esp-panel-design.js DESIGN_SKIN: the profile's, so every context has it).
// What the board's API cannot say is left out and listed in WORK-LOG TURN 1182 / 1183 (never worked around here).

import { docUnit, lengthDecimals } from '#core/settings-manager.js';
import { shownStage, onStageChange, idsInUserOrder, TOOL_ICON_PX } from '#ui/esp-panel-design.js';
import { CARD_TABS, CARD_CHOICES, COUNT_PRESETS, boundaryPresets, clearingChoices, cardCurrent, cardRows, cardStepper, rowHint, bitPickOf } from './cut-panel.js';
import { stepFrom, stepIn } from './number-stepper.js';
import { rowWords, rowMenu, tickLocked, movedKeys, OPS_EMPTY_WORDS } from './op-list.js';
import { hintLabel, choiceId } from './param-hints.js';
import { cutTypeById } from './shaper.js';
import { missingBit } from './tool-table.js';

/** The Prepare (Toolpath) stage's id on <html data-sk-stage> (modes.js SHAPER_STAGES). */
export const PREPARE_STAGE = 'prepare';
/** The toolbar's layout key (prepare-stage.js createToolRibbon appId): the board lists a section's buttons in the user's own order there. */
const TOOLBAR_APP = 'shaper-prepare';

// ── the Prepare context: Operations + Add ──────────────────────────────────────────────────────────────────────────────
export const OPS_LIST = 'ops.list';
const OPS_NONE = 'ops.none', OPS_NONE_TEXT = 'ops.noneText';
/** The board's contexts' ids (declared up front: espPrepareContexts().declared, pushed by id). */
export const PREPARE_CTX = 'prepare', CARD_CTX = 'card';
export const PREPARE_PANELS = (board) => [
  { id: 'ops', title: 'Operations', header: 'Operations', element: '#prepare-ops',
    items: [
      { type: 'text', id: OPS_NONE_TEXT, bind: OPS_NONE_TEXT, wrap: true, when: OPS_NONE }, // the empty list's words (op-list.js)
      { type: 'list', id: OPS_LIST, tick: true, reorder: true, bind: OPS_LIST, action: OPS_LIST }, // each row's menu is its own (opsRows: the screen row's menu)
    ] },
  // TASK 1191 (Palette 1.03): the Prepare toolbar as sliding rows (no section titles), one row per toolbar section, edge-to-edge divider between rows;
  // each button keeps its label (shown until the icon arrives) and svg (drawn at TOOL_ICON_PX); userGesture buttons (the file chooser) stay off the board
  { id: 'add', title: 'Add', header: 'Add', element: '#prepare-ribbon-frame',
    items: () => addRows(board) },
];
function addRows(board) {
  const out = [];
  for (const g of toolbarSections(board)) {
    if (out.length) out.push({ type: 'divider' });
    out.push({
      type: 'row', id: g.key, scroll: 'x', show: 3.5, icon: TOOL_ICON_PX, labels: false,
      items: g.buttons.map((b) => ({ type: 'button', id: b.id, label: b.label, svg: b.svg, action: b.id })),
    });
  }
  return out;
}
/** The toolbar's sections as the board lists them: the ribbon's declared groups (keyed as tool-ribbon.js keys them), each in the user's bar order. */
export function toolbarSections(board) {
  return board.toolbar().map((g, i) => {
    const key = String(g.label || 'group-' + i).toLowerCase();
    const buttons = g.buttons.filter((b) => !b.userGesture);
    const byId = new Map(buttons.map((b) => [b.id, b]));
    const order = idsInUserOrder(TOOLBAR_APP, key, g.buttons.map((b) => b.id), { fixed: Boolean(g.fixed), defaultInBar: g.defaultInBar });
    return { key, label: g.label, buttons: order.filter((id) => byId.has(id)).map((id) => byId.get(id)) };
  }).filter((g) => g.buttons.length);
}
/** The list's value on the board: { rows, selected } (SPEC 5.2 list): each row's words as the screen's row (op-list.js rowWords, Prepare's: no bit headings); TASK
 *  1183: its menu = the screen row's menu (op-list.js rowMenu: Suppress or Unsuppress), its tick locked where the screen's box is (op-list.js tickLocked). */
export function opsRows(board) {
  const ops = board.ops(), list = board.list;
  const sel = ops.find((op) => list.isSelected(op));
  return {
    rows: ops.map((op) => {
      const w = rowWords(op, { bitHeadings: list.bitHeadings });
      const mark = op.suppressed ? 'dim' : op.outOfDate ? 'warn' : null; // its state: suppressed (dimmed on screen), out of date (the screen's warning mark)
      return { id: op.id, label: w.number != null ? `${w.number}. ${w.text}` : w.text, detail: w.sub, tick: op.on !== false, ...(tickLocked(op) ? { tickEnabled: false } : {}),
        menu: rowMenu(op).map((m) => ({ id: m.id, label: m.label })), ...(mark ? { mark } : {}) };
    }),
    selected: sel ? sel.id : null,
  };
}

// ── the card context: an open operation's card, a page per tab ─────────────────────────────────────────────────────────
// Each card row's widget on the board (the card's own control, as the board can show it): a stepper (number: STEPPERS), a check (toggle), a choice (select of the
// card's preset buttons / menu), the bit (a picker from My bits), a canvas pick (a button lit while picking), Reset supports (a button). null: not on the board.
const NUMBER = 'number', TOGGLE = 'toggle', CHOICE = 'choice', BIT = 'bit', PICK = 'pick', RESET = 'reset';
export const ROW_WIDGETS = Object.freeze({
  bit: BIT,
  boundary: CHOICE, boundaryShape: PICK, boundaryOffset: NUMBER, walls: CHOICE, wallSide: CHOICE, holdPart: CHOICE, tabCount: NUMBER, tabWidth: NUMBER, holdThickness: NUMBER, cutOffset: NUMBER,
  supports: CHOICE, columnDia: NUMBER, ribWidth: NUMBER, supportDir: CHOICE, supportSpacingX: NUMBER, supportSpacingY: NUMBER, supportX: NUMBER, supportY: NUMBER, supportBy: CHOICE, supportsReset: RESET,
  cutDepth: NUMBER, sculptedOn: CHOICE, topDepth: NUMBER,
  stepDepth: NUMBER, stockSides: NUMBER, stockFloor: NUMBER, clearing: CHOICE, stepover: NUMBER, loop: TOGGLE, adaptiveSteps: TOGGLE, stepDeviation: NUMBER,
  adaptiveHeights: TOGGLE, minimumStep: NUMBER, leftover: NUMBER, splitFiles: null /* typed only (empty = one file): the board cannot type */, supportFile: CHOICE, restMachining: TOGGLE, restIgnore: NUMBER,
});
const cardId = (row) => `card.${row}`;
const DEPTH_FROM_MODEL = 'card.depthFromModel', TAB_AUTO = 'card.tabCountAuto';
const ACTIONS = [
  { act: 'card.preview', hint: 'opPreview', call: 'onPreview', lit: { bind: 'card.preview', eq: 'fresh' } }, // TASK 817: lit while its paths show the card's settings now
  { act: 'card.cancel', hint: 'opCancel', call: 'onCancel' },
  { act: 'card.ok', hint: 'opOk', call: 'onOk', lit: 'card.changed' }, // TASK 1119: lit while the operation holds a change OK would save
];

/** The view of the open operation the board shows: the card's own model, what the card holds, its rows / values / facts, and the tabs it offers (null: no card). */
export function cardView(board) {
  const model = board.card();
  if (!model) return null;
  const current = cardCurrent(model), { rows, values, f } = cardRows(current);
  const offered = current.cutType && cutTypeById(current.cutType) ? CARD_TABS.filter((t) => t.rows.some((r) => rows[r] !== false)) : [];
  return { model, current, rows, values, f, offered };
}
/** A choice row's choices on the board: [{ id (a string), label, value (what the card stores), enabled }]: the card's presets / menu, each greyed where the card
 *  greys it (TASK 1183: enabled false, by the card's own rule: the Boundary's Stock while the design has none, boundaryPresets; the Morphed spiral a pocket cannot
 *  take, clearingChoices). */
export function choicesOf(v, row) {
  if (row === 'clearing') return clearingChoices(v.current).map((c) => ({ id: c.id, label: hintLabel(choiceId('clearing', c.id)), value: c.id, enabled: !c.why }));
  const presets = row === 'boundary' ? boundaryPresets(v.current.boundaryCtx.hasStock) : CARD_CHOICES[row];
  return presets.map((p) => ({ id: String(p.value), label: p.label, value: p.value, enabled: !p.disabled }));
}
/** A choice row's options as the board takes them (SPEC 5.2 select: { id, label, enabled? }; enabled false: greyed). */
const optionsOf = (v, row) => (v ? choicesOf(v, row).map(({ id, label, enabled }) => ({ id, label, ...(enabled ? {} : { enabled: false }) })) : []);
const bitChoices = (board) => board.getBits().map((b) => ({ id: b.id, label: b.name }));
/** The board's range of a stepped row now (its spec, in the stepping unit): min / max / step. */
function rangeOf(s) {
  const step = stepIn(s.spec, s.unit), min = typeof s.spec.min === 'function' ? s.spec.min() : s.spec.min, max = typeof s.spec.max === 'function' ? s.spec.max() : s.spec.max;
  return { step, min: min != null ? s.toDoc(min) : s.spec.positive ? step : undefined, max: max != null ? s.toDoc(max) : undefined };
}
const unitOf = (row) => (row === 'stepover' ? '%' : row === 'tabCount' ? '' : docUnit());

/** One tab's page items: the card's actions, then its rows (each `when` it is on this card, `enabled` while not greyed), in the card's row order. Labels, ranges,
 *  units and choice lists are functions: live props (the client sends their changes with `set`; TASK 1183: the choices too, no new layout). */
function pageItems(board, view, tab) {
  const cur = () => (view() || { current: cardCurrent(null) }).current; // (a label read as the card closes: no card)
  const items = [{ type: 'row', items: ACTIONS.map((a) => ({ type: 'button', id: `${a.act}.${tab.id}`, label: hintLabel(a.hint), action: a.act, ...(a.lit ? { toggle: true, lit: a.lit } : {}) })) }];
  for (const row of tab.rows) {
    const kind = ROW_WIDGETS[row];
    if (!kind) continue;
    const id = cardId(row), base = { id, bind: id, action: id, when: `card.row.${row}`, enabled: `card.on.${row}`, label: () => hintLabel(rowHint(cur(), row)) };
    if (kind === NUMBER) {
      const s = () => cardStepper(cur(), row);
      items.push({ ...base, type: 'number', inline: true, step: () => rangeOf(s()).step, min: () => rangeOf(s()).min, max: () => rangeOf(s()).max,
        decimals: () => (row === 'tabCount' ? 0 : row === 'stepover' ? 2 : lengthDecimals()), unit: () => unitOf(row) });
      if (row === 'cutDepth') items.push({ type: 'toggle', id: DEPTH_FROM_MODEL, label: hintLabel('depthFromModel'), bind: DEPTH_FROM_MODEL, action: DEPTH_FROM_MODEL, when: { all: [`card.row.${row}`, 'card.heights'] }, enabled: `card.on.${row}` });
      if (row === 'tabCount') items.push({ type: 'button', id: TAB_AUTO, label: COUNT_PRESETS[0].label, action: TAB_AUTO, when: `card.row.${row}`, enabled: `card.on.${row}` });
    } else if (kind === TOGGLE) items.push({ ...base, type: 'toggle' });
    else if (kind === CHOICE) items.push({ ...base, type: 'select', inline: true, options: () => optionsOf(view(), row) });
    else if (kind === BIT) items.push({ ...base, type: 'select', picker: true, options: () => bitChoices(board) }); // My bits now (a table change: a live set)
    else if (kind === PICK) items.push({ ...base, type: 'button', toggle: true, lit: 'card.picking', label: () => hintLabel(cur().boundaryCtx.picking ? 'boundaryPickCancel' : 'boundaryPick') });
    else if (kind === RESET) items.push({ ...base, type: 'button', label: hintLabel('supportsReset') });
  }
  return items;
}
export const CARD_PANELS = (board, view) => CARD_TABS.map((tab) => ({
  id: `card.${tab.id}`, title: hintLabel(tab.hint), header: (get) => get('card.title'), when: `card.tab.${tab.id}`,
  ...(tab.id === 'tool' ? { front: 'card.missingBit' } : {}), // TASK 1111: an operation without a bit opens on its Tool tab, which asks for one (as the card)
  items: () => pageItems(board, view, tab),
}));

/** The card adapter's read of a key (the card view `v`). */
function cardGet(board, v, key) {
  if (!v) return undefined;
  if (key === 'card.title') return v.model.title;
  if (key === 'card.picking') return v.current.boundaryCtx.picking;
  if (key === 'card.changed') return v.model.changed === true;
  if (key === 'card.preview') return v.model.preview || 'idle';
  if (key === 'card.missingBit') return missingBit(v.current.record);
  if (key === 'card.heights') return Boolean(v.f.heights);
  if (key === DEPTH_FROM_MODEL) return v.current.depthFromModel;
  if (key.startsWith('card.tab.')) return v.offered.some((t) => t.id === key.slice(9));
  if (key.startsWith('card.row.')) return v.rows[key.slice(9)] !== false;
  if (key.startsWith('card.on.')) return v.rows[key.slice(8)] === true;
  const row = key.slice(5), kind = ROW_WIDGETS[row];
  if (kind === NUMBER) { const n = cardStepper(v.current, row).read(); return n == null || !Number.isFinite(n) ? undefined : n; }
  if (kind === TOGGLE) return Boolean(v.values[row]);
  if (kind === CHOICE) return v.values[row] == null ? undefined : String(v.values[row]);
  if (kind === BIT) return v.current.record.bitId || '';
  return undefined;
}
/** The card adapter's run of a board event: every value through the card's own actions (prepare-stage.js cardActions: the session's onSetField / onSetFields). */
function cardRun(board, v, action, ev) {
  if (!v) return;
  const A = board.cardActions;
  const act = ACTIONS.find((a) => a.act === action);
  if (act) { if (ev.kind === 'tap') A[act.call](); return; }
  if (action === DEPTH_FROM_MODEL) {
    if (ev.kind !== 'value' || v.rows.cutDepth !== true || !v.f.heights) return;
    // on: From model (a Roughing's / Contour's emptied Depth, as the card's); off: the depth the model gives, typed (the part's depth), else the stepper's first step
    if (ev.value === true) A.onSetField('cutDepth', null);
    else { const s = cardStepper(v.current, 'cutDepth'); A.onSetField('cutDepth', v.current.partDepth || s.value(stepFrom(null, 1, s.spec, s.unit, s.toDoc))); }
    return;
  }
  if (action === TAB_AUTO) { if (ev.kind === 'tap' && v.rows.tabCount === true) A.onSetField('tabCount', 'auto'); return; }
  const row = action.slice(5), kind = ROW_WIDGETS[row];
  if (!kind || v.rows[row] !== true) return; // not on this card, or greyed: inert, as the card's row
  if (kind === NUMBER && ev.kind === 'value') {
    // a - / + on the board: ONE step in that direction from the exact value, as the card's own button (number-stepper.js stepFrom)
    const s = cardStepper(v.current, row), cur = s.read(), dir = cur == null ? 1 : Math.sign(Number(ev.value) - cur);
    if (!dir) return;
    const next = stepFrom(cur, dir, s.spec, s.unit, s.toDoc);
    if (next != null) A.onSetField(row, s.value(next));
  } else if (kind === TOGGLE && ev.kind === 'value') A.onSetField(row, ev.value === true);
  // a greyed choice is inert, as the card's greyed button (a board before Palette 0.29 does not grey it: the card's rule wins)
  else if (kind === CHOICE && ev.kind === 'value') { const c = choicesOf(v, row).find((o) => o.id === ev.value); if (c && c.enabled) A.onSetField(row, c.value); }
  else if (kind === BIT && ev.kind === 'value') { const bit = board.getBits().find((b) => b.id === ev.value); if (bit) A.onSetFields(bitPickOf(v.current, bit)); }
  else if (kind === PICK && ev.kind === 'tap') A.onPickBoundary();
  else if (kind === RESET && ev.kind === 'tap') A.onResetSupports();
}

/**
 * espPrepareContexts(board) -> { declared, mount }: esp-panel-design.js mountEspPanelSetting's `contexts` for Shaper's Prepare. board = prepare-stage.js `board`.
 *   declared: [{ id, panels }] of the Prepare and card contexts (TASK 1183: the profile's `contexts`: their Board | Screen switches show from the start).
 *   mount(link) -> stop: while Prepare shows, its context is on the board's link (pushed by id); while an operation is open, the card's on top; both follow every
 *   refresh of the Prepare lists (prepare-stage.js onRefresh: also a unit, precision or My bits change).
 */
export function espPrepareContexts(board) {
  let view = null;
  const viewNow = () => view || (view = cardView(board)); // read once per change (prepare-stage.js tells every change: onRefresh)
  const declared = [{ id: PREPARE_CTX, panels: PREPARE_PANELS(board) }, { id: CARD_CTX, panels: CARD_PANELS(board, viewNow) }];
  return { declared, mount: (link) => {
    let prepCtx = null, cardCtx = null, placed = '';
    const PREP_IDS = ['ops', 'add'];
    const prepareAdapter = {
      get(key) {
        if (key === OPS_LIST) return opsRows(board);
        if (key === OPS_NONE) return board.ops().length === 0;
        if (key === OPS_NONE_TEXT) return OPS_EMPTY_WORDS;
        return undefined;
      },
      run(action, ev) {
        if (action === OPS_LIST) {
          const ops = board.ops(), op = ops.find((o) => o.id === ev.row), list = board.list;
          if (!op) return;
          if (ev.kind === 'select') list.onPick(op);
          // the Stock / a suppressed row: its box is disabled on screen, and sent locked (tickEnabled false); a board before Palette 0.29 does not lock it: the
          // screen's rule wins (TASK 1183: kept)
          else if (ev.kind === 'tick') { if (!tickLocked(op)) list.onTick([op.id], ev.value === true); }
          else if (ev.kind === 'reorder') { const keys = movedKeys(ops.map((o) => o.key), ops.indexOf(op), Number(ev.to)); if (keys) list.onMove(keys); }
          else if (ev.kind === 'menu') { const m = rowMenu(op).find((x) => x.id === ev.item); if (m) list[m.call](op); } // the row's own menu (Suppress / Unsuppress)
          return;
        }
        if (ev.kind !== 'tap') return;
        const b = toolbarSections(board).flatMap((g) => g.buttons).find((x) => x.id === action);
        if (b) b.onClick();
      },
      // Operations or Add left the screen for the board (or came back) while the Prepare pages show: the drawing is fitted again in the room there is now. Entering
      // Prepare with them already off the screen is no change (`placed`: read from link.leavesScreen before pushContext), so Toolpath keeps following Design's view (TASK 1172)
      onLayoutChange(onDevice, offScreen) {
        if (cardCtx) return; // an open card's pages replace them for a while: no fit (they come back when it closes)
        const off = offScreen || onDevice;
        const now = PREP_IDS.filter((id) => off.has(id)).join();
        if (now !== placed) board.fit();
        placed = now;
      },
    };
    const cardAdapter = {
      get: (key) => cardGet(board, viewNow(), key),
      run: (action, ev) => cardRun(board, viewNow(), action, ev),
      onLayoutChange() {}, // the card's pages have no element on screen (WORK-LOG 1182: one element cannot belong to several pages); the Prepare pages' fit waits for them
    };
    // TASK 1183: no link.refresh here any more: what a layout's words hang on (choices, My bits, the unit's labels / ranges / steps) are live props, sent with `set`
    function sync() {
      view = null;
      const inPrepare = shownStage() === PREPARE_STAGE;
      if (inPrepare && !prepCtx) {
        placed = link.state === 'linked' ? PREP_IDS.filter((id) => link.leavesScreen(id)).join() : '';
        prepCtx = link.pushContext({ id: PREPARE_CTX, adapter: prepareAdapter });
      }
      const open = inPrepare && viewNow() !== null;
      if (open && !cardCtx) cardCtx = link.pushContext({ id: CARD_CTX, adapter: cardAdapter });
      else if (!open && cardCtx) { const c = cardCtx; cardCtx = null; c.release(); }
      if (!inPrepare && prepCtx) { const c = prepCtx; prepCtx = null; placed = ''; c.release(); }
      else if (prepCtx) prepCtx.update();
    }
    const offs = [board.onRefresh(sync), onStageChange(sync)];
    sync();
    return () => {
      offs.forEach((off) => off());
      if (cardCtx) { cardCtx.release(); cardCtx = null; }
      if (prepCtx) { prepCtx.release(); prepCtx = null; }
    };
  } };
}
