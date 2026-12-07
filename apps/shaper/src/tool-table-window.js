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
// TASK 1112 (owner 2026-12-03: "In my bit i dont want to change a preprogrammed bit either", "a bit profile can never be edited"): a PRE-PROGRAMMED bit (a default
// or a catalogue copy: tool-table.js presetOf) shows its sizes LOCKED (shown, not editable) with one plain line under them; its name, unit, cutting length, step
// depth and notes stay editable. EVERY bit's type is shown, never offered for a change, once it is made (New bit picks it from the templates). Duplicate = the
// user's own copy (its sizes editable). The catalogue leads (its Add from catalogue is the first, primary button; New bit second) and shows ONE TAB PER TYPE
// (the operation card's tab bar look, .cut-tabs / .cut-tab; the tab chosen last is kept while the page lives).
import { CUTTER_SHAPES } from './shaper.js';
import { loadBits, saveBits, validateBit, changeRefusals, normalizeBit, newBitId, duplicateBit, bitSummary, suggestBitName, bitNote, bitLengthText, parseBitLength, typeFields, bitToolDia, BIT_UNITS, DEFAULT_VBIT_TIP_WIDTH_MM, BIT_CATALOGUE, catalogueMatch, catalogueCopy, bitCopyState, recordFieldsOf, isPreset } from './tool-table.js';
import { bitProfileSvg, typeProfileSvg } from './bit-profile.js'; // TASK 1129
import { hintLabel, hintText } from './param-hints.js';
import { bindHint } from './hint.js';
import { createTypeTabs, ownedTypes, tabToShow } from './bit-type-tabs.js'; // TASK 1148: the ONE type-tab bar (the list's, the catalogue's, the card's Tool dropdown)
import { docUnit } from '#core/settings-manager.js';

// TASK 1129: a bit's picture = its drawn profile (bit-profile.js, the ONE drawing); a TYPE (templates, the edit form's chip) = the type's example bit
const glyph = (bit) => bitProfileSvg(normalizeBit(bit));
const typeGlyph = (type) => typeProfileSvg(type);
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
      <div class="tt-list"><div class="cut-tabs bit-type-tabs tt-list-tabs" role="tablist" aria-label="Bit types" hidden></div><div class="tt-rows" role="tabpanel"></div></div>
      <div class="tt-list-actions"><button type="button" class="sync-btn-primary tt-catalogue-open" data-hint="ttCatalogue"></button><button type="button" class="sync-btn-secondary tt-add" data-hint="ttAdd"></button></div>
      <div class="tt-catalogue" hidden>
        <span class="tt-label" data-hint="ttCatalogueTitle"></span>
        <div class="cut-tabs bit-type-tabs tt-cat-tabs" role="tablist" aria-label="Bit types"></div>
        <div class="tt-catalogue-list" role="tabpanel"></div>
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
        <div class="tt-preset-note" role="note" data-hint="ttPreset" hidden></div>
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
  $('.tt-desc').textContent = 'Your bits, for all your designs. Add from catalogue offers common bits to pick from, each with the real bit’s sizes; New bit starts from a type, for a bit the catalogue does not have. An operation keeps its own copy of the bit it uses: when you change a bit here, the operations of the open design that use it can take the new settings (you are asked); any other operation shows Changed in My bits, with Update. Deleting a bit here does not change a design.';
  const listEl = $('.tt-list'), rowsEl = $('.tt-rows'), listTabsEl = $('.tt-list-tabs'), formEl = $('.tt-form'), nameIn = $('.tt-name'), typesEl = $('.tt-types'), unitsEl = $('.tt-units'), sizesEl = $('.tt-sizes'), cutIn = $('.tt-cutlength'), stepIn = $('.tt-stepdepth'), notesIn = $('.tt-notes'), refusalsEl = $('.tt-refusals'), templatesEl = $('.tt-templates'), templateList = $('.tt-template-list'), catalogueEl = $('.tt-catalogue'), catalogueList = $('.tt-catalogue-list'), catTabsEl = $('.tt-cat-tabs'), presetNoteEl = $('.tt-preset-note'), noteEl = $('.tt-bit-note'), typeField = $('.tt-type-field'), copiesEl = $('.tt-copies'), copiesText = $('.tt-copies-text');
  let bits = load();
  let draft = null; // the bit being edited (lengths in base mm), or null (the list)
  let isNew = false;
  let nameAuto = false; // a new bit's name follows its sizes (suggestBitName) until the user types his own
  let asking = null; // TASK 1085: the id of the saved bit whose operations' copies the window asks about (the question shows), or null
  const catTypes = CUTTER_SHAPES.filter((t) => BIT_CATALOGUE.some((e) => e.type === t.id)).map((t) => t.id); // TASK 1112: the catalogue's tabs (CUTTER_SHAPES order)
  let listTab = null; // TASK 1148: the My bits list's open type tab; kept while the page lives (the window opens on the tab chosen last, or the tab of the bit saved / added last)
  let catTab = catTypes[0]; // TASK 1112: the catalogue tab shown; kept while the page lives (the window opens the catalogue on the tab chosen last)

  // ── the list ──
  // TASK 1148: one TAB per bit type the user HAS (bit-type-tabs.js: CUTTER_SHAPES order; one type only = no strip); the rows of the open tab
  const listTabs = createTypeTabs({ doc, bar: listTabsEl, idPrefix: 'tt-list-tab', cls: 'tt-list-tab', select: (id) => { listTab = id; renderList(); } });
  function renderList() {
    const types = ownedTypes(bits);
    listTab = tabToShow(types, listTab);
    listTabs.render(types, listTab);
    if (listTab) rowsEl.setAttribute('aria-labelledby', `tt-list-tab-${listTab}`); else rowsEl.removeAttribute('aria-labelledby');
    rowsEl.replaceChildren(...bits.filter((b) => b.type === listTab).map((b) => {
      const row = doc.createElement('div'); row.className = 'tt-row'; row.setAttribute('role', 'listitem'); row.dataset.bit = b.id;
      row.innerHTML = `${glyph(b)}<span class="tt-text"><span class="tt-row-name"></span><span class="tt-row-size"></span></span>
        <button type="button" class="sync-link-btn tt-edit">Edit</button><button type="button" class="sync-link-btn tt-dup">Duplicate</button><button type="button" class="sync-link-btn tt-del" aria-label="Delete">Delete</button>`;
      row.querySelector('.tt-row-name').textContent = b.name;
      row.querySelector('.tt-row-size').textContent = bitSummary(b, { other: true }); // TASK 1148: the tab says the type
      row.querySelector('.tt-edit').addEventListener('click', () => edit(b, false));
      row.querySelector('.tt-dup').addEventListener('click', () => { const copy = duplicateBit(b, bits); commit([...bits.slice(0, bits.indexOf(b) + 1), copy, ...bits.slice(bits.indexOf(b) + 1)]); });
      row.querySelector('.tt-del').addEventListener('click', () => commit(bits.filter((x) => x !== b)));
      return row;
    }));
    if (!bits.length) { const p = doc.createElement('div'); p.className = 'sync-browser-empty'; p.textContent = 'No bits yet: Add bit.'; rowsEl.appendChild(p); }
  }
  function commit(next) {
    bits = save(next);
    renderList();
    onChange(bits);
  }

  // ── the edit form: only the fields of the draft's type ──
  function renderTypes() {
    // TASK 1112: the bit's type, SHOWN (its glyph and name), never changed: it was picked when the bit was made (tool-table.js changeRefusals)
    const t = CUTTER_SHAPES.find((x) => x.id === draft.type) || { id: draft.type };
    const chip = doc.createElement('span'); chip.className = 'tt-type is-active is-fixed'; chip.dataset.type = t.id; chip.dataset.hint = `cutterShape:${t.id}`; // its hint: the type's (the table's cutter shape entry)
    chip.innerHTML = `${typeGlyph(t.id)}<span></span>`; chip.querySelector('span').textContent = hintLabel(`cutterShape:${t.id}`);
    typesEl.replaceChildren(chip);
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
    typeField.hidden = isNew; // a new bit's type was picked from the templates; an existing bit's type is shown (TASK 1112: never changed)
    const locked = isPreset(draft); // TASK 1112: a pre-programmed bit's sizes are shown, not editable
    presetNoteEl.hidden = !locked;
    const fields = typeFields(draft.type);
    sizesEl.replaceChildren(...FIELD_ROWS.filter((r) => fields.includes(r.field)).map((r) => {
      const wrap = doc.createElement('div'); wrap.className = 'sync-field'; wrap.dataset.field = r.field;
      const id = `tt-${r.field}`;
      wrap.innerHTML = `<label for="${id}" data-hint="${r.hint}"></label><div class="tt-num"><input id="${id}" type="text" inputmode="decimal" autocomplete="off"><span class="tt-unit"></span></div>`;
      bindHint({ el: wrap.querySelector('label') });
      const input = wrap.querySelector('input');
      input.value = r.kind === 'length' ? bitLengthText(draft[r.field], draft.unit) : draft[r.field] == null ? '' : String(draft[r.field]);
      wrap.querySelector('.tt-unit').textContent = r.kind === 'length' ? draft.unit : '°';
      input.disabled = locked; wrap.classList.toggle('is-locked', locked); // TASK 1112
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
      b.innerHTML = `${typeGlyph(t.id)}<span class="tt-text"><span class="tt-template-name"></span><span class="tt-template-desc"></span></span>`;
      b.querySelector('.tt-template-name').textContent = hintLabel(`cutterShape:${t.id}`);
      b.querySelector('.tt-template-desc').textContent = hintText(`cutterShape:${t.id}`);
      b.addEventListener('click', () => edit({ id: newBitId(bits), name: '', type: t.id, unit: docUnit() === 'in' ? 'in' : 'mm', ...(t.id === 'vbit' ? { tipWidth: DEFAULT_VBIT_TIP_WIDTH_MM } : {}) }, true));
      return b;
    }));
  }
  // TASK 1081: Add from catalogue: the catalogue's entries of a type, each with Add, or "In My bits" when the table has it. TASK 1112: one TAB per type (the CUTTER_SHAPES
  // order and labels; the operation card's tab bar look, .cut-tabs / .cut-tab), its panel the entries of that type only
  function showCatalogue() {
    listEl.hidden = true; $('.tt-list-actions').hidden = true; formEl.hidden = true; templatesEl.hidden = true; catalogueEl.hidden = false;
    renderCatalogue();
  }
  const catTabs = createTypeTabs({ doc, bar: catTabsEl, idPrefix: 'tt-cat-tab', cls: 'tt-cat-tab', select: (id) => showCatTab(id) }); // TASK 1148: the same bar as the list's
  // a tab chosen: its entries from the top (the card scrolls back to the tab bar), the tab in view in the bar (it scrolls sideways on a narrow screen)
  function showCatTab(id) {
    catTab = id; renderCatalogue();
    $('.tt-card').scrollTop = 0;
    catTabsEl.querySelector(`[data-type="${id}"]`).scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function renderCatalogue() {
    catTabs.render(catTypes, catTab);
    catalogueList.setAttribute('aria-labelledby', `tt-cat-tab-${catTab}`);
    catalogueList.replaceChildren(...CUTTER_SHAPES.filter((t) => t.id === catTab).map((t) => {
      const group = doc.createElement('div'); group.className = 'tt-cat-group'; group.dataset.type = t.id; group.setAttribute('role', 'list');
      for (const entry of BIT_CATALOGUE.filter((e) => e.type === t.id)) {
        const row = doc.createElement('div'); row.className = 'tt-row tt-cat-row'; row.setAttribute('role', 'listitem'); row.dataset.cat = entry.id;
        const isIn = Boolean(catalogueMatch(entry, bits));
        row.innerHTML = `${glyph(entry)}<span class="tt-text"><span class="tt-row-name"></span><span class="tt-row-size"></span></span>${isIn
          ? '<span class="tt-cat-in" data-hint="ttCatalogueIn"></span>' : '<button type="button" class="sync-link-btn tt-cat-add" data-hint="ttCatalogueAdd"></button>'}`;
        row.querySelector('.tt-row-name').textContent = entry.name;
        row.querySelector('.tt-row-size').textContent = bitSummary(entry, { other: true }); // TASK 1148
        bindHint({ el: row.querySelector('[data-hint]') });
        row.classList.toggle('is-in', isIn);
        if (!isIn) row.querySelector('.tt-cat-add').addEventListener('click', () => { listTab = entry.type; commit([...bits, catalogueCopy(entry, bits)]); renderCatalogue(); });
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
    const why = [...validateBit(bit, others), ...changeRefusals(bit, isNew ? null : bits.find((b) => b.id === bit.id) || null)]; // TASK 1112: what never changes
    if (why.length) { refusalsEl.replaceChildren(...why.map((line) => { const d = doc.createElement('div'); d.textContent = line; return d; })); return; }
    const before = isNew ? null : bits.find((b) => b.id === bit.id);
    listTab = bit.type; // TASK 1148: the list opens on the tab of the bit just saved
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
