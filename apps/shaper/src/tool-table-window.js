// apps/shaper/src/tool-table-window.js — TASK 842 (TASK 852: "My bits"): the MY BITS window (Shaper's modal style: the Sync dialog's card, header and buttons, desktop and phone).
// A view over tool-table.js: the list of the user's bits (its type's glyph, its name, its size in its own unit with the other unit in brackets), Add / Edit /
// Duplicate / Delete (TASK 852: Add bit first asks the bit TYPE, a template list with each type's glyph and one-line description, then shows that type's form), and the edit form with ONLY the fields of the bit's type (CUTTER_SHAPES[].fields), its unit switch (mm | in, per bit), its cutting length
// TASK 1104: and its optional Step depth (empty = its diameter, a tapered bit's tip: the field's placeholder says which and how much), and notes. Every change is validated by the ONE validation (validateBit: its plain refusal lines under the form) and saved at once for all the user's designs
// (saveBits: the settings store). A length is parsed only when its field is changed (an untouched field keeps its exact stored value: no drift on a re-save).
// Opened from the cut card's Bit menu ("Edit my bits...") and from Prepare's ribbon (TASK S3).
// TASK 1085 (BUG-730): saving a CHANGED bit (its copy's fields: tool-table.js bitCopyState) that operations of the open design use asks, in the window: "N operations
// in this design use this bit. Update them to the new settings?" Update = each takes the new copy (the page's updateCopies: one undo step); Keep their copy (or
// closing the window) = nothing changes (their card and list row then say Changed in My bits).
// TASK 1081: Add from catalogue: the CATALOGUE of common bits (tool-table.js BIT_CATALOGUE) grouped by type, each entry with its type's glyph, its name and size and
// an Add button; Add puts a COPY in the table (catalogueCopy: its own id, editable and deletable as any bit); an entry already in the table (catalogueMatch: the same
// type and sizes) says "In My bits" instead of its Add. Nothing is added unless the user presses Add.
import { CUTTER_SHAPES } from './shaper.js';
import { loadBits, saveBits, validateBit, normalizeBit, newBitId, duplicateBit, bitSummary, suggestBitName, bitNote, bitLengthText, parseBitLength, typeFields, bitToolDia, BIT_UNITS, DEFAULT_VBIT_TIP_WIDTH_MM, BIT_CATALOGUE, catalogueMatch, catalogueCopy, bitCopyState, recordFieldsOf } from './tool-table.js';
import { hintLabel, hintText } from './param-hints.js';
import { bindHint } from './hint.js';
import { docUnit } from '#core/settings-manager.js';

const glyph = (type) => `<svg class="cut-ic tt-glyph" viewBox="0 0 18 18" aria-hidden="true">${(CUTTER_SHAPES.find((s) => s.id === type) || {}).icon || ''}</svg>`;
// the form's rows: each a bit field, its table entry (param-hints.js) and its kind (a length in the bit's unit, an angle in degrees, text)
const FIELD_ROWS = [
  { field: 'diameter', hint: 'ttDiameter', kind: 'length' },
  { field: 'cornerRadius', hint: 'ttCornerRadius', kind: 'length' },
  { field: 'angle', hint: 'ttAngle', kind: 'angle' },
  { field: 'tipWidth', hint: 'ttTipWidth', kind: 'length' },
  { field: 'tipDiameter', hint: 'ttTipDiameter', kind: 'length' },
  { field: 'taperAngle', hint: 'ttTaperAngle', kind: 'angle' },
  { field: 'shankDiameter', hint: 'ttShankDiameter', kind: 'length' },
];

/**
 * createToolTableWindow({ doc, settings, onChange, changedCopies, updateCopies }) -> { open(), close(), isOpen(), dialog, bits() }
 *   settings: the settings store (default: the page's SettingsManager, through tool-table.js); onChange(bits): told after every saved change.
 *   changedCopies(bitId) -> n: TASK 1085, how many operations of the open design have a copy of that bit that differs from it now (prepare-stage.js); none: 0.
 *   updateCopies(bitId): TASK 1085, those operations take the bit's copy now (one undo step).
 */
export function createToolTableWindow({ doc = document, settings, onChange = () => {}, changedCopies = () => 0, updateCopies = () => {} } = {}) {
  const load = () => (settings ? loadBits(settings) : loadBits());
  const save = (bits) => (settings ? saveBits(bits, settings) : saveBits(bits));
  const dlg = doc.createElement('dialog');
  dlg.className = 'sync-modal tt-modal'; dlg.id = 'tool-table-modal'; dlg.setAttribute('aria-labelledby', 'tt-title');
  dlg.innerHTML = `
    <div class="sync-modal-card tt-card">
      <div class="sync-modal-header">
        <h3 class="sync-modal-title" id="tt-title" data-hint="toolTable"></h3>
        <button type="button" class="sync-modal-close tt-close" title="Close" aria-label="Close">✕</button>
      </div>
      <p class="sync-modal-desc tt-desc"></p>
      <div class="tt-list" role="list"></div>
      <div class="tt-list-actions"><button type="button" class="sync-btn-secondary tt-add" data-hint="ttAdd"></button><button type="button" class="sync-btn-secondary tt-catalogue-open" data-hint="ttCatalogue"></button></div>
      <div class="tt-catalogue" hidden>
        <span class="tt-label" data-hint="ttCatalogueTitle"></span>
        <div class="tt-catalogue-list"></div>
        <div class="sync-actions"><button type="button" class="sync-btn-primary tt-catalogue-done" data-hint="ttCatalogueDone"></button></div>
      </div>
      <div class="tt-templates" hidden>
        <span class="tt-label" data-hint="ttPickType"></span>
        <div class="tt-template-list" role="list"></div>
        <div class="sync-actions"><button type="button" class="sync-btn-secondary tt-template-cancel" data-hint="ttCancel"></button></div>
      </div>
      <form class="tt-form" hidden novalidate>
        <div class="sync-field tt-type-field"><span class="tt-label" data-hint="ttType"></span><div class="tt-types" role="radiogroup"></div></div>
        <div class="sync-field"><span class="tt-label" data-hint="ttUnit"></span><div class="tt-units" role="radiogroup"></div></div>
        <div class="tt-sizes"></div>
        <div class="tt-bit-note" role="note"></div>
        <div class="sync-field"><label for="tt-name" data-hint="ttName"></label><input id="tt-name" class="tt-name" type="text" maxlength="60" autocomplete="off"></div>
        <div class="sync-field"><label for="tt-cutlength" data-hint="ttCutLength"></label><div class="tt-num"><input id="tt-cutlength" class="tt-cutlength" type="text" inputmode="decimal" autocomplete="off"><span class="tt-unit"></span></div></div>
        <div class="sync-field"><label for="tt-stepdepth" data-hint="ttStepDepth"></label><div class="tt-num"><input id="tt-stepdepth" class="tt-stepdepth" type="text" inputmode="decimal" autocomplete="off"><span class="tt-unit"></span></div></div>
        <div class="sync-field"><label for="tt-notes" data-hint="ttNotes"></label><textarea id="tt-notes" class="tt-notes" rows="2"></textarea></div>
        <div class="sync-status is-error tt-refusals" role="alert"></div>
        <div class="sync-actions"><button type="button" class="sync-btn-secondary tt-cancel" data-hint="ttCancel"></button><button type="submit" class="sync-btn-primary tt-save" data-hint="ttSave"></button></div>
      </form>
      <div class="tt-copies" role="alertdialog" aria-labelledby="tt-copies-text" hidden>
        <p class="tt-copies-text" id="tt-copies-text"></p>
        <div class="sync-actions"><button type="button" class="sync-btn-secondary tt-copies-keep" data-hint="ttCopiesKeep"></button><button type="button" class="sync-btn-primary tt-copies-update" data-hint="ttCopiesUpdate"></button></div>
      </div>
    </div>`;
  doc.body.appendChild(dlg);
  const $ = (sel) => dlg.querySelector(sel);
  for (const el of dlg.querySelectorAll('[data-hint]')) bindHint({ el });
  $('.tt-desc').textContent = 'Your bits, for all your designs. Add bit starts from a type (a template for a kind of bit); Add from catalogue offers common bits to pick from. An operation keeps its own copy of the bit it uses: when you change a bit here, the operations of the open design that use it can take the new settings (you are asked); any other operation shows Changed in My bits, with Update. Deleting a bit here does not change a design.';
  const listEl = $('.tt-list'), formEl = $('.tt-form'), nameIn = $('.tt-name'), typesEl = $('.tt-types'), unitsEl = $('.tt-units'), sizesEl = $('.tt-sizes'), cutIn = $('.tt-cutlength'), stepIn = $('.tt-stepdepth'), notesIn = $('.tt-notes'), refusalsEl = $('.tt-refusals'), templatesEl = $('.tt-templates'), templateList = $('.tt-template-list'), catalogueEl = $('.tt-catalogue'), catalogueList = $('.tt-catalogue-list'), noteEl = $('.tt-bit-note'), typeField = $('.tt-type-field'), copiesEl = $('.tt-copies'), copiesText = $('.tt-copies-text');
  let bits = load();
  let draft = null; // the bit being edited (lengths in base mm), or null (the list)
  let isNew = false;
  let nameAuto = false; // a new bit's name follows its sizes (suggestBitName) until the user types his own
  let asking = null; // TASK 1085: the id of the saved bit whose operations' copies the window asks about (the question shows), or null

  // ── the list ──
  function renderList() {
    listEl.replaceChildren(...bits.map((b) => {
      const row = doc.createElement('div'); row.className = 'tt-row'; row.setAttribute('role', 'listitem'); row.dataset.bit = b.id;
      row.innerHTML = `${glyph(b.type)}<span class="tt-text"><span class="tt-row-name"></span><span class="tt-row-size"></span></span>
        <button type="button" class="sync-link-btn tt-edit">Edit</button><button type="button" class="sync-link-btn tt-dup">Duplicate</button><button type="button" class="sync-link-btn tt-del" aria-label="Delete">Delete</button>`;
      row.querySelector('.tt-row-name').textContent = b.name;
      row.querySelector('.tt-row-size').textContent = `${hintLabel(`cutterShape:${b.type}`)} · ${bitSummary(b)}`;
      row.querySelector('.tt-edit').addEventListener('click', () => edit(b, false));
      row.querySelector('.tt-dup').addEventListener('click', () => { const copy = duplicateBit(b, bits); commit([...bits.slice(0, bits.indexOf(b) + 1), copy, ...bits.slice(bits.indexOf(b) + 1)]); });
      row.querySelector('.tt-del').addEventListener('click', () => commit(bits.filter((x) => x !== b)));
      return row;
    }));
    if (!bits.length) { const p = doc.createElement('div'); p.className = 'sync-browser-empty'; p.textContent = 'No bits yet: Add bit.'; listEl.appendChild(p); }
  }
  function commit(next) {
    bits = save(next);
    renderList();
    onChange(bits);
  }

  // ── the edit form: only the fields of the draft's type ──
  function renderTypes() {
    typesEl.replaceChildren(...CUTTER_SHAPES.map((t) => {
      const b = doc.createElement('button'); b.type = 'button'; b.className = 'tt-type' + (draft.type === t.id ? ' is-active' : ''); b.dataset.type = t.id;
      b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(draft.type === t.id));
      b.innerHTML = `${glyph(t.id)}<span></span>`; b.querySelector('span').textContent = hintLabel(`cutterShape:${t.id}`); b.dataset.hint = `cutterShape:${t.id}`; // its hint: the type's (the table's cutter shape entry)
      b.addEventListener('click', () => { draft = { ...draft, type: t.id, ...(t.id === 'vbit' && draft.tipWidth == null ? { tipWidth: DEFAULT_VBIT_TIP_WIDTH_MM } : {}) }; renderForm(); });
      return b;
    }));
    unitsEl.replaceChildren(...BIT_UNITS.map((u) => {
      const b = doc.createElement('button'); b.type = 'button'; b.className = 'tt-unit-btn' + (draft.unit === u ? ' is-active' : ''); b.dataset.unit = u; b.textContent = u;
      b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(draft.unit === u));
      b.addEventListener('click', () => { draft = { ...draft, unit: u }; renderForm(); sizesChanged(); }); // re-labels the same stored sizes in the other unit (never resizes the bit)
      return b;
    }));
  }
  // a size or the unit changed: the suggested name (while the name is not the user's own) and the plain note under the sizes
  function sizesChanged() {
    if (nameAuto) { draft = { ...draft, name: suggestBitName(draft) }; nameIn.value = draft.name; }
    noteEl.textContent = bitNote(draft) || '';
    refusalsEl.textContent = ''; // a refusal was about the sizes as they were
    stepIn.placeholder = stepPlaceholder();
  }
  // TASK 1104: an empty Step depth = the bit's diameter (a tapered bit: its tip, bitToolDia): the field's placeholder says it, with its size when it is known
  function stepPlaceholder() {
    const what = hintLabel(typeFields(draft.type).includes('tipDiameter') ? 'ttTipDiameter' : 'ttDiameter').toLowerCase(), dia = Number(bitToolDia(draft));
    return dia > 0 ? `= ${what} (${bitLengthText(dia, draft.unit)})` : `= ${what}`;
  }
  function renderForm() {
    renderTypes();
    typeField.hidden = isNew; // a new bit's type was picked from the templates; an existing bit's type can still be changed here
    const fields = typeFields(draft.type);
    sizesEl.replaceChildren(...FIELD_ROWS.filter((r) => fields.includes(r.field)).map((r) => {
      const wrap = doc.createElement('div'); wrap.className = 'sync-field'; wrap.dataset.field = r.field;
      const id = `tt-${r.field}`;
      wrap.innerHTML = `<label for="${id}" data-hint="${r.hint}"></label><div class="tt-num"><input id="${id}" type="text" inputmode="decimal" autocomplete="off"><span class="tt-unit"></span></div>`;
      bindHint({ el: wrap.querySelector('label') });
      const input = wrap.querySelector('input');
      input.value = r.kind === 'length' ? bitLengthText(draft[r.field], draft.unit) : draft[r.field] == null ? '' : String(draft[r.field]);
      wrap.querySelector('.tt-unit').textContent = r.kind === 'length' ? draft.unit : '°';
      input.addEventListener('change', () => { // parsed only when changed: an untouched size keeps its exact stored value
        const t = input.value.trim();
        draft = { ...draft, [r.field]: t === '' ? null : r.kind === 'length' ? parseBitLength(t, draft.unit) ?? NaN : Number(t.replace('°', '').trim()) };
        sizesChanged();
      });
      return wrap;
    }));
    cutIn.value = draft.cutLength == null ? '' : bitLengthText(draft.cutLength, draft.unit);
    cutIn.parentElement.querySelector('.tt-unit').textContent = draft.unit;
    stepIn.value = draft.stepDepth == null ? '' : bitLengthText(draft.stepDepth, draft.unit); // TASK 1104
    stepIn.parentElement.querySelector('.tt-unit').textContent = draft.unit;
    stepIn.placeholder = stepPlaceholder();
    refusalsEl.textContent = '';
    noteEl.textContent = bitNote(draft) || '';
  }
  function edit(bit, fresh) {
    isNew = fresh;
    draft = { ...normalizeBit(bit) };
    nameIn.value = draft.name; notesIn.value = draft.notes || '';
    nameAuto = fresh; templatesEl.hidden = true;
    formEl.hidden = false; listEl.hidden = true; $('.tt-list-actions').hidden = true;
    renderForm();
    (fresh ? sizesEl.querySelector('input') || nameIn : nameIn).focus();
  }
  // Add bit: the TYPES (CUTTER_SHAPES) are the templates: each with its glyph, its name and its one-line description (the param-hints table)
  function showTemplates() {
    listEl.hidden = true; $('.tt-list-actions').hidden = true; formEl.hidden = true; templatesEl.hidden = false;
    templateList.replaceChildren(...CUTTER_SHAPES.map((t) => {
      const b = doc.createElement('button'); b.type = 'button'; b.className = 'tt-template'; b.dataset.type = t.id; b.setAttribute('role', 'listitem');
      b.innerHTML = `${glyph(t.id)}<span class="tt-text"><span class="tt-template-name"></span><span class="tt-template-desc"></span></span>`;
      b.querySelector('.tt-template-name').textContent = hintLabel(`cutterShape:${t.id}`);
      b.querySelector('.tt-template-desc').textContent = hintText(`cutterShape:${t.id}`);
      b.addEventListener('click', () => edit({ id: newBitId(bits), name: '', type: t.id, unit: docUnit() === 'in' ? 'in' : 'mm', ...(t.id === 'vbit' ? { tipWidth: DEFAULT_VBIT_TIP_WIDTH_MM } : {}) }, true));
      return b;
    }));
  }
  // TASK 1081: Add from catalogue: the catalogue's entries under their type (in the CUTTER_SHAPES order), each with Add, or "In My bits" when the table has it
  function showCatalogue() {
    listEl.hidden = true; $('.tt-list-actions').hidden = true; formEl.hidden = true; templatesEl.hidden = true; catalogueEl.hidden = false;
    renderCatalogue();
  }
  function renderCatalogue() {
    catalogueList.replaceChildren(...CUTTER_SHAPES.filter((t) => BIT_CATALOGUE.some((e) => e.type === t.id)).map((t) => {
      const group = doc.createElement('div'); group.className = 'tt-cat-group'; group.dataset.type = t.id; group.setAttribute('role', 'list');
      group.innerHTML = `<div class="tt-cat-head">${glyph(t.id)}<span></span></div>`;
      group.querySelector('.tt-cat-head span').textContent = hintLabel(`cutterShape:${t.id}`);
      for (const entry of BIT_CATALOGUE.filter((e) => e.type === t.id)) {
        const row = doc.createElement('div'); row.className = 'tt-row tt-cat-row'; row.setAttribute('role', 'listitem'); row.dataset.cat = entry.id;
        const isIn = Boolean(catalogueMatch(entry, bits));
        row.innerHTML = `${glyph(entry.type)}<span class="tt-text"><span class="tt-row-name"></span><span class="tt-row-size"></span></span>${isIn
          ? '<span class="tt-cat-in" data-hint="ttCatalogueIn"></span>' : '<button type="button" class="sync-link-btn tt-cat-add" data-hint="ttCatalogueAdd"></button>'}`;
        row.querySelector('.tt-row-name').textContent = entry.name;
        row.querySelector('.tt-row-size').textContent = bitSummary(entry);
        bindHint({ el: row.querySelector('[data-hint]') });
        row.classList.toggle('is-in', isIn);
        if (!isIn) row.querySelector('.tt-cat-add').addEventListener('click', () => { commit([...bits, catalogueCopy(entry, bits)]); renderCatalogue(); });
        group.appendChild(row);
      }
      return group;
    }));
  }
  function closeForm() {
    draft = null; asking = null; formEl.hidden = true; templatesEl.hidden = true; catalogueEl.hidden = true; copiesEl.hidden = true; listEl.hidden = false; $('.tt-list-actions').hidden = false;
    renderList();
  }
  // TASK 1085: the question after a changed bit was saved, in place of the list (n = the operations of the open design whose copy now differs)
  function askCopies(bitId, n) {
    asking = bitId;
    copiesText.textContent = n === 1 ? '1 operation in this design uses this bit. Update it to the new settings?' : `${n} operations in this design use this bit. Update them to the new settings?`;
    formEl.hidden = true; templatesEl.hidden = true; catalogueEl.hidden = true; listEl.hidden = true; $('.tt-list-actions').hidden = true; copiesEl.hidden = false;
    $('.tt-copies-update').focus();
  }
  nameIn.addEventListener('input', () => { nameAuto = false; if (draft) draft = { ...draft, name: nameIn.value }; });
  notesIn.addEventListener('input', () => { if (draft) draft = { ...draft, notes: notesIn.value }; });
  $('.tt-template-cancel').addEventListener('click', () => closeForm());
  cutIn.addEventListener('change', () => { const t = cutIn.value.trim(); draft = { ...draft, cutLength: t === '' ? null : parseBitLength(t, draft.unit) ?? NaN }; });
  stepIn.addEventListener('change', () => { const t = stepIn.value.trim(); draft = { ...draft, stepDepth: t === '' ? null : parseBitLength(t, draft.unit) ?? NaN }; }); // TASK 1104
  formEl.addEventListener('submit', (e) => {
    e.preventDefault();
    const bit = normalizeBit({ ...draft, name: nameIn.value, notes: notesIn.value });
    const others = bits.filter((b) => b.id !== bit.id);
    const why = validateBit(bit, others);
    if (why.length) { refusalsEl.replaceChildren(...why.map((line) => { const d = doc.createElement('div'); d.textContent = line; return d; })); return; }
    const before = isNew ? null : bits.find((b) => b.id === bit.id);
    commit(isNew ? [...bits, bit] : bits.map((b) => (b.id === bit.id ? bit : b)));
    // TASK 1085: a changed bit (its copy's fields: the one rule, bitCopyState) that operations of the open design use: ask whether they take the new settings
    const n = before && bitCopyState(recordFieldsOf(before), bits) === 'changed' ? changedCopies(bit.id) : 0;
    closeForm();
    if (n > 0) askCopies(bit.id, n);
  });
  $('.tt-copies-update').addEventListener('click', () => { const id = asking; closeForm(); updateCopies(id); });
  $('.tt-copies-keep').addEventListener('click', () => closeForm());
  $('.tt-cancel').addEventListener('click', () => closeForm());
  $('.tt-add').addEventListener('click', () => showTemplates());
  $('.tt-catalogue-open').addEventListener('click', () => showCatalogue());
  $('.tt-catalogue-done').addEventListener('click', () => closeForm());
  $('.tt-close').addEventListener('click', () => api.close());
  dlg.addEventListener('close', () => { if (draft || asking) closeForm(); }); // TASK 1085: closed while asking = Keep their copy

  const api = {
    dialog: dlg,
    open() { bits = load(); closeForm(); if (!dlg.open) dlg.showModal(); },
    close() { if (dlg.open) dlg.close(); },
    isOpen: () => dlg.open,
    bits: () => bits.slice(),
  };
  return api;
}
