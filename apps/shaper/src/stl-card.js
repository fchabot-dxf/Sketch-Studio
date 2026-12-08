// apps/shaper/src/stl-card.js — TASK 790: the STL CARD of Prepare (a view, like stock-card.js): while the design came from an STL (stl-source.js) it
// shows the file name, the Up side, the Units and the size the part was sliced at; a press on another Up side or unit calls onChange({ up } | { unit })
// (stl-import.js slices it again and REPLACES that part, one undo step; TASK 841: the card's source is the relief selected in Prepare, stl-source.js getStlSource).
// No STL source: the card is hidden. It follows the source (stl-source.js). It sits above the cut card in Prepare's
// right column (#prepare-panel) and folds like the Operations sheet (disclosure.js: open on a wide screen, folded on a phone). Built from the cut
// card's own parts: its row labels (.cut-field-label, in .stl-row rows laid out as its .cut-row), its preset buttons (.cut-presets / .cut-preset), the one hint binding (hint.js bindHint: its hints are the cursor tooltip)
// with the labels and hints of THE table (param-hints.js).
// TASK 897: the source may be an STL, an OBJ or a 3MF: the head shows the file name and its format (mesh-formats.js, the format's label).
// TASK 1108 (owner 2026-12-03): the SIZE is three number fields, Width / Length / Height (the turned part's x / y / z) in the document unit, each the app's ONE
// number field + stepper (the cut card's .cut-inline box, number-stepper.js attachStepper) in a row of its own (no row is taller than the room TASK 1100 leaves the
// card beside an open operation: one row), under the Size label, the unit (once) and the LINK toggle (on by default: a new size on one axis scales all three
// by the same ratio, keeping the proportions; off: that axis alone). A typed size calls onChange({ size: { axis, mm, linked } }) (stl-import.js: the part's scale, sliced
// again in place, one undo step); a value that is not a size above 0 is put back. The toggle is the card's own state (not saved: it starts linked).
// TASK 1121 (owner 2026-12-05): the Z POSITION, ONE more row under the sizes: its label and the unit, then the one number field + stepper (any sign; 1 mm / 1/16 in a
// step): where the part's top sits relative to the board's top (0 = flush, minus = sunk, plus = raised). A typed value calls onChange({ zMm }) (stl-import.js: sliced
// again in place, one undo step; cut-plan.js places and clips it in the board); a value that is not a number is put back. The stepper shows each step of a hold and
// re-slices once on release, as the sizes'.
// TASK 1126 (owner 2026-12-06: "the stepper changes a preview of the stl not the actual thing and an OK button confirms?"): every change of the card (Up, Orient's
// Done, Units, a size or its stepper, the Z position) is PENDING (stl-import.js edit): the card shows it at once (read(): the part with the change, `pending: true`),
// with a line saying it is not applied yet (param-hints.js stlPending) and the operation card's action buttons (cut-panel.js .cut-actions: Cancel, OK lit: a change
// OK would save, TASK 1119; the same rules, index.html, under their own names .stl-actions / .stl-cancel / .stl-ok: this card is first in #prepare-panel), 44 px on a phone; OK = onOk (ONE slice, one undo step; TASK 1153: then the card folds, a refused OK keeps it open), Cancel or closing the card = onCancel (nothing sliced).
// A stepper steps the pending value (each step, a hold's too: no slice, so no wait for the release).
import { STL_UP_SIDES, STL_UNITS } from '#core/stl-slice.js';
import SettingsManager, { lengthText, isPrecisionKey, docUnit } from '#core/settings-manager.js';
import { parse as parseUnit, unitNumber } from '#core/units.js';
import { attachStepper } from './number-stepper.js';
import { getStlSource, onStlSourceChange } from './stl-source.js';
import { bindHint } from './hint.js';
import { hintLabel, PARAM_HINTS } from './param-hints.js';
import { mountDisclosure, CARET_SVG } from './disclosure.js';
import { meshFormatById } from './mesh-formats.js';

const UP_LABEL = (id) => id.replace('-', '−'); // the sign as a real minus
// TASK 1108: a size field's − / + step (document unit; a size: any value above 0, as the stock thickness's)
const SIZE_STEPPER = { step: { mm: 1, in: 1 / 16 }, positive: true };
// TASK 1121: the Z position's − / + step (document unit; any sign)
const Z_STEPPER = { step: { mm: 1, in: 1 / 16 } };
// the size fields: the turned part's axis (#core/stl-slice.js STL_AXES) and the table entry of its name and hint (param-hints.js)
const SIZE_FIELDS = Object.freeze([{ axis: 'x', hint: 'stlWidth' }, { axis: 'y', hint: 'stlLength' }, { axis: 'z', hint: 'stlHeight' }]);
// the link toggle's icon: two chain links (linked); the links apart (not linked)
const LINK_SVG = '<svg class="stl-link-on" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M6.5 9.5l3-3M7 4.5l1.2-1.2a2.6 2.6 0 0 1 3.7 3.7L10.7 8.2M9 11.5l-1.2 1.2a2.6 2.6 0 0 1-3.7-3.7L5.3 7.8"/></svg>'
  + '<svg class="stl-link-off" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M7 4.5l1.2-1.2a2.6 2.6 0 0 1 3.7 3.7L10.7 8.2M9 11.5l-1.2 1.2a2.6 2.6 0 0 1-3.7-3.7L5.3 7.8M2.5 2.5l2 2M13.5 13.5l-2-2"/></svg>';

/** mountStlCard(hostEl, { read, onChange, onOk, onCancel, onOrient }) -> { refresh(), el }. The card is put FIRST in hostEl. read(): the part as the card shows it (TASK 1126:
 *  stl-import.js shown, with its pending change; default: the source). */
export function mountStlCard(hostEl, { read = getStlSource, onChange = () => {}, onOk = () => {}, onCancel = () => {}, onOrient = () => {} } = {}) {
  if (!hostEl) return { refresh() {}, el: null };
  const doc = hostEl.ownerDocument;
  const card = doc.createElement('div');
  card.className = 'stl-card';
  card.hidden = true;
  card.innerHTML = `
    <div class="stl-head-row"><button type="button" class="stl-head"><span class="stl-title"></span><span class="stl-name"></span><span class="stl-format"></span>${CARET_SVG}</button></div>
    <div class="stl-body">
      <div class="stl-row" data-row="stlUp"><button type="button" class="cut-field-label" data-hint="stlUp"></button><div class="cut-presets stl-ups" role="group"></div></div>
      <div class="stl-row" data-row="stlOrient"><button type="button" class="stl-orient" data-hint="stlOrient"></button></div>
      <div class="stl-row" data-row="stlUnits"><button type="button" class="cut-field-label" data-hint="stlUnits"></button><div class="cut-presets stl-units" role="group"></div></div>
      <div class="stl-row" data-row="stlSize"><div class="stl-size-head"><button type="button" class="cut-field-label" data-hint="stlSize"></button><span class="stl-size-unit">mm</span><button type="button" class="stl-link" data-hint="stlLink" aria-pressed="true">${LINK_SVG}</button></div></div>
      ${SIZE_FIELDS.map((f) => `<div class="stl-row stl-dim-row" data-row="${f.hint}"><div class="cut-inline cut-box stl-dim" data-axis="${f.axis}"><button type="button" class="stl-axis" data-hint="${f.hint}"></button><input type="text" class="cut-num" inputmode="decimal"></div></div>`).join('')}
      <div class="stl-row" data-row="stlZ"><div class="stl-size-head"><button type="button" class="cut-field-label" data-hint="stlZ"></button><span class="stl-size-unit">mm</span></div><div class="cut-inline cut-box stl-dim stl-z"><input type="text" class="cut-num" inputmode="decimal"></div></div>
    </div>
    <div class="stl-apply" data-pending="false"><div class="stl-pending" data-hint="stlPending"></div><div class="stl-actions"><button type="button" class="stl-cancel" data-hint="stlCancel"></button><button type="button" class="stl-ok" data-hint="stlOk"></button></div></div>`;
  hostEl.prepend(card);
  const head = card.querySelector('.stl-head'), body = card.querySelector('.stl-body');
  card.querySelector('.stl-title').textContent = hintLabel('stlCard');
  bindHint({ el: head, id: 'stlCard', iconOnly: true }); // TASK 805: its hint is a tooltip at the cursor (hint.js)
  const fold = mountDisclosure({ host: card, head, body, onToggle: (open) => { if (!open) onCancel(); } }); // TASK 1126: closing the card = Cancel
  const orientBtn = card.querySelector('.stl-orient');
  orientBtn.addEventListener('click', () => onOrient());
  const ups = card.querySelector('.stl-ups'), units = card.querySelector('.stl-units'), linkBtn = card.querySelector('.stl-link');
  // TASK 1126: the pending change's line and the action buttons (Cancel / OK: their labels from the table, as the operation card's)
  const applyEl = card.querySelector('.stl-apply'), pendingEl = card.querySelector('.stl-pending'), actions = card.querySelector('.stl-actions');
  pendingEl.textContent = PARAM_HINTS[pendingEl.dataset.hint].hint; // the line IS the entry's hint (laid out: it says what OK / Cancel will do), no tooltip of its own
  for (const b of actions.querySelectorAll('button')) b.textContent = hintLabel(b.dataset.hint);
  // TASK 1153 (owner: "Ok should close the card"): an OK that sliced the part FOLDS the card (nothing is pending any more: no Cancel); a refused OK (an error, said in the
  // notice) keeps it open with its change
  const okBtn = actions.querySelector('.stl-ok');
  okBtn.addEventListener('click', () => { const res = onOk(); if (res && res.ok) fold.setOpen(false); });
  actions.querySelector('.stl-cancel').addEventListener('click', () => onCancel());
  for (const t of card.querySelectorAll('.stl-body [data-hint], .stl-apply [data-hint]')) {
    const row = t.closest('.stl-row');
    if (t === pendingEl) continue;
    if (!row) { bindHint({ el: t }); continue; } // TASK 1126: Cancel / OK
    bindHint({ el: t, iconOnly: t === linkBtn });
    if (!t.classList.contains('cut-field-label')) continue; // a button of its own (Orient, the link toggle, a size field's axis), not a row label
    t.id = `stl-${t.dataset.hint}-label`;
    const group = row.querySelector('.cut-presets');
    if (group) group.setAttribute('aria-labelledby', t.id);
  }
  // TASK 1108: the link toggle (on: the three sizes keep their proportions)
  let linked = true;
  const showLink = () => { linkBtn.setAttribute('aria-pressed', String(linked)); linkBtn.setAttribute('aria-label', linked ? 'Proportions kept: press to size each axis alone' : 'Each axis alone: press to keep the proportions'); };
  linkBtn.addEventListener('click', () => { linked = !linked; showLink(); });
  showLink();
  // TASK 1108: the three size fields (the document unit; base mm to onChange), each with the ONE stepper
  const dims = {}, sizeUnit = card.querySelector('.stl-size-unit');
  const sizeMmOf = (axis) => { const s = read(); return s ? s.sizeMm[axis] : null; };
  const setSize = (axis, mm) => {
    const cur = sizeMmOf(axis);
    if (mm != null && Number.isFinite(mm) && mm > 0 && cur != null && Math.abs(mm - cur) > 1e-9) onChange({ size: { axis, mm, linked } });
    else refresh(); // not a size, or the same one: the field shows the part's size again
  };
  for (const { axis, hint } of SIZE_FIELDS) {
    const box = card.querySelector(`.stl-dim[data-axis="${axis}"]`), input = box.querySelector('.cut-num'), axisEl = box.querySelector('.stl-axis');
    input.setAttribute('aria-labelledby', axisEl.id = `stl-${hint}-label`);
    input.addEventListener('change', () => setSize(axis, parseUnit(input.value, docUnit())));
    attachStepper(input, SIZE_STEPPER, {
      unit: docUnit, toDoc: (mm) => unitNumber(mm, docUnit()),
      read: () => { const mm = sizeMmOf(axis); return mm == null ? null : unitNumber(mm, docUnit()); },
      commit: (docNum) => setSize(axis, parseUnit(String(docNum), docUnit())), // -> base mm
    }, { label: hintLabel(hint).toLowerCase(), box, before: axisEl }); // TASK 1126: each step is a pending change (no slice): a hold steps it live
    dims[axis] = input;
  }
  // TASK 1121: the Z position field (the document unit; base mm to onChange), with the ONE stepper
  const zRow = card.querySelector('[data-row="stlZ"]'), zInput = zRow.querySelector('.cut-num'), zUnit = zRow.querySelector('.stl-size-unit');
  const zMmNow = () => { const s = read(); return s ? s.zMm : null; };
  const setZ = (mm) => {
    const cur = zMmNow();
    if (mm != null && Number.isFinite(mm) && cur != null && Math.abs(mm - cur) > 1e-9) onChange({ zMm: mm });
    refresh(); // the field shows the part's Z position (not a number, the same one, or one the slicer refused: put back)
  };
  zInput.setAttribute('aria-labelledby', 'stl-stlZ-label');
  zInput.addEventListener('change', () => setZ(parseUnit(zInput.value, docUnit())));
  attachStepper(zInput, Z_STEPPER, {
    unit: docUnit, toDoc: (mm) => unitNumber(mm, docUnit()),
    read: () => { const mm = zMmNow(); return mm == null ? null : unitNumber(mm, docUnit()); },
    commit: (docNum) => setZ(parseUnit(String(docNum), docUnit())),
  }, { label: hintLabel('stlZ').toLowerCase(), box: zRow.querySelector('.stl-z') }); // TASK 1126: as the sizes'
  // ONE preset row per choice list: a button per choice, the current one active; a press on another one calls onChange
  const presets = (wrap, list, field, current) => {
    wrap.replaceChildren(...list.map((c) => {
      const b = doc.createElement('button');
      b.type = 'button'; b.className = 'cut-preset' + (c.id === current ? ' is-active' : ''); b.dataset.value = c.id; b.textContent = c.label;
      b.setAttribute('aria-pressed', String(c.id === current));
      b.addEventListener('click', () => { if (c.id !== current) onChange({ [field]: c.id }); });
      return b;
    }));
  };
  let off = () => {};
  const refresh = () => {
    if (!card.isConnected) { off(); return; } // a card whose page is gone (a closed window) stops following the source
    const s = read();
    card.hidden = !s;
    if (!s) return;
    // TASK 1158: Cancel / OK are ALWAYS laid out, below the scrolling rows (like the operation card's), never over them: a bar appearing over the row pressed put OK where the Z + had been
    // pressed (a phone's tap is hit-tested after the pointerdown's layout change: the click landed on OK and folded the card). A pending change only lights OK and shows the line.
    applyEl.dataset.pending = String(Boolean(s.pending));
    okBtn.classList.toggle('is-lit', Boolean(s.pending));
    card.querySelector('.stl-name').textContent = s.name;
    card.querySelector('.stl-name').title = s.name;
    const fmt = meshFormatById(s.format); // TASK 897: none stored = an STL; an id this version does not know (a newer one's) is shown as stored
    card.querySelector('.stl-format').textContent = fmt ? fmt.label : String(s.format);
    presets(ups, STL_UP_SIDES.map((id) => ({ id, label: UP_LABEL(id) })), 'up', s.up);
    presets(units, STL_UNITS.map((u) => ({ id: u.id, label: u.label })), 'unit', s.unit);
    // TASK 1108: the one length formatter, the number in a field whose unit is printed beside it (once, after the Size label: three in a 200 px card left the
    // numbers too little room)
    for (const { axis } of SIZE_FIELDS) dims[axis].value = lengthText(s.sizeMm[axis], { show: 'field' });
    sizeUnit.textContent = docUnit();
    zInput.value = lengthText(s.zMm, { show: 'field' }); // TASK 1121
    zUnit.textContent = docUnit();
  };
  // the size follows the document unit and the display precision (the one length formatter), like the cut card's notes
  SettingsManager.subscribe((key) => { if (key === null || key === 'DOC_UNIT' || isPrecisionKey(key)) refresh(); });
  off = onStlSourceChange(refresh); // the card follows its source wherever it changes (an import, undo / redo, a document opened, a design replaced)
  refresh();
  return { refresh, el: card };
}
