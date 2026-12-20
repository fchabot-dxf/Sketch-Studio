// packages/ui/style-panel.js — the shared sketcher STYLE panel (S7c-2b).
// The shared panel BUILDS its own DOM from a control SPEC (a bare host has no #s-* markup) and
// owns its open/close. The 16 controls ARE the shared renderer knobs — they read/write the already-shared
// SettingsManager (#core/settings-manager.js), so the shared renderer reacts live. App-agnostic chrome; themed via
// --sk-* (light defaults → SketchStudio); self-contained <style>. Imports ONLY the settings store.

import SettingsManager, { LENGTH_FRACTIONS } from '#core/settings-manager.js';
import { UNITS } from '#core/units.js';
import { UNIT_LABELS, chooseDocUnit } from '#ui/unit-toggle.js'; // TASK 1120: the units' names and THE unit setter, shared with the header toggle
import { listenOutsidePress } from '#ui/outside-press.js';
import { track } from '#ui/analytics.js'; // TASK 738: the panel opened
import { createShortcutsList } from '#ui/shortcuts-list.js'; // TASK 727: the Shortcuts tab (TASK 747: the user changes the keys there)
import { USER_KEYS_SETTING } from '#ui/shortcuts.js'; // TASK 747: the user's own keys survive the look's Reset, like the presets
import { mountHint } from '#ui/hint.js';
import { SETTING_HINTS } from '#ui/design-hints.js';
import { settingsSyncStatus, onSettingsSyncStatus, syncSettingsNow, SYNC_STATUS_TEXT } from '#ui/cloud/settings-sync.js'; // TASK 773: where the settings are kept
import {
  STYLE_TEMPLATES, CUSTOM_TEMPLATE_ID, USER_PRESETS_KEY, activeStyleTemplateId, applyStyleTemplate, userPresetsOf, listUserPresets,
  isUserPresetId, presetNameProblem, findUserPresetByName, saveUserPreset, renameUserPreset, deleteUserPreset,
} from './style-templates.js';

// The shared sketcher-rendering controls. Labels are the EXACT text from #settings-panel (index.html) — faithful
// for the S7c-2c swap. min/max/step carried from the retired settings-panel.js sliderSpecs. SHOW_GRID = checkbox; the rest =
// number + paired range slider. Declared control TYPES: 'checkbox' (boolean), 'select' (an `options: [{value,label}]`
// enum — generic, e.g. GRID_MODE; `numeric: true` stores the option as a number), and the default number+slider (needs
// min/max/step). Any control may declare `showWhen: { key, in: [values] }`: shown only while that setting's value (DOC_UNIT
// defaults to 'mm') is in the list; no showWhen = always shown. TASK 728: showWhen may also be a LIST of such conditions (shown while all hold),
// and `hideWhen` (one condition or a list) hides the row while all of its conditions hold.
// TASK 1180: `hosts: [hostId...]` = the row exists only in those hosts' panels (createStylePanel's hostId); no hosts = in every host.
const sampleNumber = (n) => (n === 0 ? '0' : '0.' + '0'.repeat(n));
const precisionOptions = (max, suffix = '') => Array.from({ length: max + 1 }, (_, n) => ({ value: n, label: sampleNumber(n) + suffix }));
// Task 728: an inch document showing fractions (the length-format decider's own condition, lengthFraction in #core/settings-manager.js)
const FRACTIONAL = [{ key: 'DOC_UNIT', in: ['in'] }, { key: 'INCH_DISPLAY', in: ['fractional'] }];
const CONTROLS = [
  // Task 728: how an inch document shows lengths; the row exists only in an inch document (hidden for mm / cm, which are always decimal).
  { tab: 'units', key: 'INCH_DISPLAY',            label: 'Inch display',         type: 'select', showWhen: { key: 'DOC_UNIT', in: ['in'] },
    options: [{ value: 'decimal', label: 'Decimal (e.g. 1.5 in)' }, { value: 'fractional', label: 'Fractional (e.g. 1 1/2")' }] },
  // Task 724 / 770: display precision (decimals shown), like Fusion's Preferences > General precision; shared by all four apps (default 3 / 1, Auto removed).
  // Task 728: in Fractional the Length precision is a denominator instead (LENGTH_FRACTION, its own setting: back to Decimal restores the decimals picked).
  { tab: 'units', key: 'LENGTH_PRECISION',        label: 'Length precision',     type: 'select', numeric: true, options: precisionOptions(6), hideWhen: FRACTIONAL },
  { tab: 'units', key: 'LENGTH_FRACTION',         label: 'Length precision',     type: 'select', numeric: true, showWhen: FRACTIONAL,
    options: LENGTH_FRACTIONS.map((d) => ({ value: d, label: `1/${d}"` })) },
  { tab: 'units', key: 'ANGLE_PRECISION',         label: 'Angle precision',      type: 'select', numeric: true, options: precisionOptions(4, '°') },
  { tab: 'units', key: 'TRAILING_ZEROS',          label: 'Show trailing zeros',  type: 'checkbox' }, // TASK 774: its hint is SETTING_HINTS.TRAILING_ZEROS (#ui/design-hints.js), the row's "i"
  { tab: 'grid', key: 'SHOW_GRID',               label: 'Show Grid',            type: 'checkbox' },
  { tab: 'grid', key: 'GRID_MODE',               label: 'Grid Style',           type: 'select',
    options: [{ value: 'lines', label: 'Grid' }, { value: 'off', label: 'None' }, { value: 'points', label: 'Draft points' }] },
  { tab: 'grid', key: 'SNAP_MAGNETISM',          label: 'Snap Magnetism',       min: 2,   max: 40,  step: 1 },
  { tab: 'grid', key: 'AXIS_SNAP',               label: 'Snap to X / Y axis',   type: 'checkbox' },
  { tab: 'grid', key: 'GRID_MAGNETISM',          label: 'Grid Magnetism',       min: 2,   max: 40,  step: 1 },
  // The grid pair, per unit system (showWhen: shown only while DOC_UNIT is one of `in`): metric files = the mm-stored
  // GRID_MAJOR_STEP / GRID_SIZE; inch files = INCH_GRID_MAJOR (inches) + INCH_GRID_DIVISIONS (squares per heavy line).
  { tab: 'grid', key: 'GRID_MAJOR_STEP',         label: 'Heavy line every (mm)', min: 1,   max: 500, step: 1,   showWhen: { key: 'DOC_UNIT', in: ['mm'] } },
  { tab: 'grid', key: 'GRID_SIZE',               label: 'Light line every (mm)', min: 0.5, max: 100, step: 0.5, showWhen: { key: 'DOC_UNIT', in: ['mm'] } },
  { tab: 'grid', key: 'INCH_GRID_MAJOR',         label: 'Heavy line every (in)', min: 0.25, max: 24, step: 0.25, showWhen: { key: 'DOC_UNIT', in: ['in'] } },
  { tab: 'grid', key: 'INCH_GRID_DIVISIONS',     label: 'Squares per heavy line', type: 'select', numeric: true, showWhen: { key: 'DOC_UNIT', in: ['in'] },
    options: [10, 2, 4, 8, 16].map((n) => ({ value: n, label: String(n) })) },
  { tab: 'lines', key: 'LINE_STROKE',             label: 'Line Stroke',          min: 0.1, max: 5,   step: 0.1 },
  { tab: 'lines', key: 'JOINT_RADIUS',            label: 'Joint Radius',         min: 0.1, max: 12,  step: 0.1 },
  { tab: 'lines', key: 'JOINT_STROKE_MULT',       label: 'Joint Stroke Mult',    min: 0.1, max: 5,   step: 0.1 },
  { tab: 'lines', key: 'SELECTION_FEEDBACK_MULT', label: 'Selection Stroke Mult', min: 0.1, max: 6,  step: 0.1 },
  { tab: 'lines', key: 'HOVER_FEEDBACK_MULT',     label: 'Hover Stroke Mult',    min: 0.1, max: 6,   step: 0.1 },
  { tab: 'glyphs', key: 'GLYPH_SYMBOL_SIZE_PX',    label: 'Glyph Icon Size',      min: 8,   max: 48,  step: 1 },
  { tab: 'glyphs', key: 'GLYPH_INFERENCE_SIZE_PX', label: 'Glyph Inference Size', min: 8,   max: 64,  step: 1 },
  { tab: 'glyphs', key: 'GLYPH_OFFSET_PX',         label: 'Glyph Offset',         min: 0,   max: 200, step: 1 },
  { tab: 'glyphs', key: 'GLYPH_OUTLINE_PX',        label: 'Glyph Outline',        min: 0.2, max: 4,   step: 0.1 },
  { tab: 'lines', key: 'DASH_LENGTH_PX',          label: 'Dash Length',          min: 1,   max: 40,  step: 1 },
  { tab: 'lines', key: 'DASH_GAP_PX',             label: 'Dash Gap',             min: 1,   max: 40,  step: 1 },
  { tab: 'lines', key: 'PROFILE_FILL',            label: 'Closed Profile Fill',  type: 'select',
    options: [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On (tint every closed loop)' }] },
  { tab: 'lines', key: 'LOCKED_LINE_COLOR',       label: 'Locked Line Colour',   type: 'select',
    options: [{ value: '', label: 'Same as constrained' }, { value: '#8DB84A', label: 'Fusion green' }] },
  { tab: 'lines', key: 'INACTIVE_SKETCH_OPACITY', label: 'Inactive sketch opacity (%)', min: 0, max: 100, step: 1 },
  { tab: 'glyphs', key: 'DIM_LABEL_BOX',          label: 'Dimension Label Box',  type: 'checkbox' },
  { tab: 'glyphs', key: 'LABEL_FONT_FAMILY',      label: 'Dimension Font',       type: 'select',
    options: [{ value: '', label: 'Inherited' }, { value: 'Segoe UI, Arial, Helvetica, sans-serif', label: 'Segoe UI / Arial (sans)' }] },
  // TASK 1180: the ESP Panel board (#ui/esp-panel-design.js: the host wires it, and puts the board's Board | Screen switches under this row). Only the hosts
  // that carry the board's profile; turning it on is the click that asks the browser for the board (Bluetooth).
  { tab: 'esp', key: 'ESP_PANEL',                label: 'Connect ESP panel',    type: 'checkbox', hosts: ['sketchstudio', 'shaper'] },
];

/** TASK 1180: the declared row of setting `key` ({ key, label, type, options?, min?, max?, step? }), or null: another view of the same setting (the ESP
 *  Panel's Quick page) reads its label and choices here instead of typing them again. */
export const settingControl = (key) => CONTROLS.find((c) => c.key === key) || null;

// every condition of a showWhen / hideWhen (one or a list) holds for these settings
const allHold = (conds, all) => [].concat(conds).every((c) => c.in.includes(all[c.key] || 'mm'));

const TABS = [
  { id: 'lines', label: 'Lines & Joints' },
  { id: 'grid', label: 'Grid & Snap' },
  { id: 'glyphs', label: 'Glyphs' },
  { id: 'units', label: 'Units' },
  { id: 'shortcuts', label: 'Shortcuts', own: true }, // TASK 727: this app's keyboard shortcuts (shortcuts-list.js; own: its content is not CONTROLS rows)
  { id: 'esp', label: 'ESP' }, // TASK 1180: the ESP Panel board (its row is in SketchStudio and Shaper only); 'ESP': the six tabs fit one row of the 440 px panel
];

/** TASK 1180: host `hostId`'s rows (a row with `hosts` exists only in those hosts) and its tabs (a tab with none of them is left out, unless its content is
 *  its own), as its Settings panel shows them. */
export function hostSettings(hostId) {
  const controls = CONTROLS.filter((c) => !c.hosts || c.hosts.includes(hostId));
  return { controls, tabs: TABS.filter((t) => t.own || controls.some((c) => c.tab === t.id)) };
}

let stylesInjected = false;
function injectStyles() {
  if (stylesInjected || typeof document === 'undefined' || !document.head) return;
  if (document.getElementById('sk-style-panel-styles')) { stylesInjected = true; return; }
  const s = document.createElement('style');
  s.id = 'sk-style-panel-styles';
  s.textContent = `
.sk-style-panel { position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%); z-index: 10000;
  width: min(440px, calc(100vw - 24px)); max-height: 82vh; overflow: auto; box-sizing: border-box; padding: 14px;
  background: var(--sk-style-bg, #fff); color: var(--sk-style-fg, #334155);
  border: 1px solid var(--sk-style-sep, #cbd5e1); border-radius: 10px; box-shadow: 0 10px 30px rgba(0,0,0,0.25);
  font: 12px system-ui, sans-serif; }
.sk-style-panel.sk-hidden { display: none; }
.sk-style-panel:focus { outline: none; }
.sk-style-panel * { box-sizing: border-box; }
.sk-style-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
.sk-style-title { color: var(--sk-selection, #3B82F6); font-size: 13px; font-weight: 600; text-transform: uppercase; }
.sk-style-close { background: none; border: 0; cursor: pointer; font-size: 18px; line-height: 1;
  color: var(--sk-style-muted, #64748b); }
.sk-style-body { display: flex; flex-direction: column; gap: 8px; }
.sk-style-row, .sk-style-tpl { display: flex; flex-direction: column; gap: 4px; }
.sk-style-tabs { display: flex; flex-wrap: wrap; gap: 4px; border-bottom: 1px solid var(--sk-style-sep, #cbd5e1); }
.sk-style-tab { padding: 4px 8px; border: 0; border-bottom: 2px solid transparent; background: none; color: inherit; cursor: pointer; font: inherit; }
.sk-style-tab.sk-active { color: var(--sk-selection, #3B82F6); border-bottom-color: var(--sk-selection, #3B82F6); }
.sk-style-tabpanel { display: flex; flex-direction: column; gap: 8px; }
.sk-style-tabpanel[hidden], .sk-style-row[hidden] { display: none; }
/* TASK 757: a row whose label and control do not fit on one line puts the control on the next line (right-aligned): a select is as wide as its
   longest option (its own intrinsic width), never wider than the panel, so no choice is cut ("Auto (as each view shows)", "Fractional (e.g. 1 1/2")") */
.sk-style-rowtop { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; }
.sk-style-rowtop > .sk-style-input { margin-left: auto; }
.sk-style-input { text-align: right; padding: 2px 4px; border-radius: 4px; background: transparent;
  color: inherit; border: 1px solid var(--sk-style-sep, #cbd5e1); }
.sk-style-input[type="number"] { width: 80px; }
select.sk-style-input { max-width: 100%; }
.sk-style-hint { font-size: 11px; color: var(--sk-style-muted, #64748b); line-height: 1.35; }
.sk-style-slider { width: 100%; accent-color: var(--sk-selection, #3B82F6); cursor: pointer; }
.sk-style-presetbar { display: flex; flex-wrap: wrap; gap: 6px; }
.sk-style-presetbar [hidden] { display: none; }
.sk-style-ask { display: flex; flex-direction: column; gap: 6px; padding: 8px; border: 1px solid var(--sk-style-sep, #cbd5e1); border-radius: 6px; }
.sk-style-ask-input { width: 100%; text-align: left; }
.sk-style-ask-err { color: #b91c1c; }
.sk-style-ask-btns { display: flex; justify-content: flex-end; gap: 6px; }
.sk-style-foot { display: flex; justify-content: flex-end; gap: 8px; margin-top: 14px; }
/* TASK 773: where the settings are kept (Google Drive / this device), one small line above the buttons, with "Sync now" while signed in */
.sk-style-sync { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; margin-top: 12px; padding-top: 8px;
  border-top: 1px solid var(--sk-style-sep, #cbd5e1); font-size: 11px; color: var(--sk-style-muted, #64748b); }
.sk-style-sync[data-sync-state="retry"] .sk-style-sync-text, .sk-style-sync[data-sync-state="newer"] .sk-style-sync-text { color: #b45309; }
.sk-style-sync [hidden] { display: none; }
.sk-style-btn { padding: 4px 10px; border-radius: 6px; cursor: pointer; background: transparent; color: inherit;
  border: 1px solid var(--sk-style-sep, #cbd5e1); }
.sk-style-btn-primary { background: var(--sk-selection, #3B82F6); color: #fff; border-color: transparent; }
/* TASK 562: a finger: every control >= 44 px, text >= 14 px (a mouse keeps today's size). */
@media (pointer: coarse) {
  .sk-style-close { min-width: 44px; min-height: 44px; font-size: 22px; }
  .sk-style-tab, .sk-style-btn { min-height: 44px; font-size: 14px; padding: 4px 14px; }
  .sk-style-input { min-height: 44px; min-width: 44px; font-size: 14px; }
  .sk-style-slider { height: 44px; }
  .sk-style-row .esp-place-switch { min-height: 44px; } /* TASK 1180: the ESP Panel's Board | Screen switches under its row (the client's own control) */
}
`;
  document.head.appendChild(s);
  stylesInjected = true;
}

/**
 * createStylePanel({ settings, title }) → { el, open, close, toggle, render, destroy }
 *   settings: the SettingsManager-like store (get/set/getAll/subscribe→unsub/resetToDefaults). Defaults to the
 *     shared #core singleton; injectable so a smoke can pass a fresh manager.
 *   (TASK 878: no toast hook any more: saving, deleting and resetting show in the panel itself, so they say nothing.)
 *   title: header text (default 'Settings'; TASK 726: was 'Style').
 *   hostId: names the host so each remembers its own last-open tab (localStorage).
 */
export function createStylePanel({ settings = SettingsManager, title = 'Settings', hostId = 'default' } = {}) {
  injectStyles();
  const { controls, tabs } = hostSettings(hostId); // TASK 1180: this host's rows and tabs
  const controlEls = {}; // key -> { input, slider? }
  let isOpen = false, escHandler = null, stopOutside = null, opener = null;

  const el = document.createElement('div'); el.className = 'sk-style-panel sk-hidden'; el.setAttribute('data-sk-overlay', ''); el.tabIndex = -1;

  // Header
  const head = document.createElement('div'); head.className = 'sk-style-head';
  const titleEl = document.createElement('div'); titleEl.className = 'sk-style-title'; titleEl.textContent = title;
  const closeX = document.createElement('button'); closeX.type = 'button'; closeX.className = 'sk-style-close'; closeX.textContent = '✕';
  closeX.addEventListener('click', () => close());
  head.append(titleEl, closeX);

  // Body (17 controls from the spec)
  const body = document.createElement('div'); body.className = 'sk-style-body';

  // Template select (shared by every host): picking one writes its settings live. Any later knob edit shows
  // "Custom" (the edits are kept).
  const tplRow = document.createElement('div'); tplRow.className = 'sk-style-tpl'; // not a knob row: the shell smoke counts .sk-style-row = 17 knobs
  const tplTop = document.createElement('div'); tplTop.className = 'sk-style-rowtop';
  const tplLab = document.createElement('span'); tplLab.className = 'sk-style-label'; tplLab.textContent = 'Template';
  const tplSelect = document.createElement('select'); tplSelect.className = 'sk-style-input'; tplSelect.dataset.key = 'STYLE_TEMPLATE';
  // The options: the built-ins, then the user's own presets in their own group, then Custom. Rebuilt when the stored presets change.
  let builtRaw;
  const optionsFor = (list) => list.map((t) => { const o = document.createElement('option'); o.value = t.id; o.textContent = t.name; return o; });
  function buildTplOptions() {
    const raw = settings.get(USER_PRESETS_KEY);
    if (raw === builtRaw && tplSelect.options.length) return;
    builtRaw = raw;
    const mine = userPresetsOf(raw);
    const group = (label, list) => { const g = document.createElement('optgroup'); g.label = label; g.append(...optionsFor(list)); return g; };
    tplSelect.replaceChildren(group('Built-in', STYLE_TEMPLATES));
    if (mine.length) tplSelect.appendChild(group('My presets', mine));
    tplSelect.append(...optionsFor([{ id: CUSTOM_TEMPLATE_ID, name: 'Custom' }]));
  }
  tplSelect.addEventListener('change', () => { if (tplSelect.value !== CUSTOM_TEMPLATE_ID) applyStyleTemplate(tplSelect.value, settings); });
  tplTop.append(tplLab, tplSelect); tplRow.appendChild(tplTop);

  // User presets: save the current look under a name, rename / delete the chosen one. Questions are asked INLINE under the picker
  // (no window.prompt / confirm: unsupported in some embedded webviews). One question at a time; a newer one cancels the older.
  const presetBar = document.createElement('div'); presetBar.className = 'sk-style-presetbar';
  const barBtn = (action, text) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'sk-style-btn'; b.dataset.action = action; b.textContent = text; presetBar.appendChild(b); return b; };
  const saveBtn = barBtn('save-preset', 'Save as preset…');
  const renameBtn = barBtn('rename-preset', 'Rename…');
  const deleteBtn = barBtn('delete-preset', 'Delete');
  tplRow.appendChild(presetBar);
  let askSettle = null;
  // ask({ label, value?, okLabel, validate? }) → Promise: with `value` (even '') a text field: resolves the trimmed text, or null on cancel;
  // without it a yes/no: true or null. validate(text) → an error message keeps the question open and shows the message.
  function ask({ label, value = null, okLabel, validate = null }) {
    if (askSettle) askSettle(null);
    return new Promise((resolve) => {
      const row = document.createElement('div'); row.className = 'sk-style-ask'; row.setAttribute('role', value === null ? 'alertdialog' : 'group');
      const lab = document.createElement('span'); lab.textContent = label; row.appendChild(lab);
      const settle = (v) => { if (askSettle !== settle) return; askSettle = null; row.remove(); resolve(v); };
      let inp = null, err = null;
      if (value !== null) {
        inp = document.createElement('input'); inp.type = 'text'; inp.className = 'sk-style-input sk-style-ask-input'; inp.value = value; inp.maxLength = 200; row.appendChild(inp);
        err = document.createElement('span'); err.className = 'sk-style-ask-err'; err.hidden = true; row.appendChild(err);
      }
      const commit = () => {
        if (!inp) { settle(true); return; }
        const text = inp.value.trim(), problem = validate ? validate(text) : null;
        if (problem) { err.textContent = problem; err.hidden = false; inp.focus(); return; }
        settle(text);
      };
      const btns = document.createElement('div'); btns.className = 'sk-style-ask-btns';
      const mk = (cls, text, onClick) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'sk-style-btn ' + cls; b.textContent = text; b.addEventListener('click', onClick); btns.appendChild(b); return b; };
      mk('cancel', 'Cancel', () => settle(null));
      mk('ok sk-style-btn-primary', okLabel, commit);
      if (inp) inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); commit(); }
        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); settle(null); } // cancels the question, not the panel
      });
      row.appendChild(btns);
      askSettle = settle; tplRow.appendChild(row);
      if (inp) { inp.focus(); inp.select(); } else row.querySelector('.ok').focus();
    });
  }
  const chosenPreset = () => listUserPresets(settings).find((p) => p.id === tplSelect.value) || null;
  saveBtn.addEventListener('click', async () => {
    const name = await ask({ label: 'Save the current style as', value: '', okLabel: 'Save', validate: (n) => presetNameProblem(n, settings, { allowExisting: true }) });
    if (name === null) return;
    const clash = findUserPresetByName(name, settings);
    if (clash && !(await ask({ label: 'A preset named "' + clash.name + '" already exists. Overwrite it?', okLabel: 'Overwrite' }))) return;
    saveUserPreset(name, settings);
  });
  renameBtn.addEventListener('click', async () => {
    const p = chosenPreset(); if (!p) return;
    const name = await ask({ label: 'Rename "' + p.name + '" to', value: p.name, okLabel: 'Rename', validate: (n) => presetNameProblem(n, settings, { exceptId: p.id }) });
    if (name !== null) renameUserPreset(p.id, name, settings);
  });
  deleteBtn.addEventListener('click', async () => {
    const p = chosenPreset(); if (!p) return;
    if (await ask({ label: 'Delete the preset "' + p.name + '"?', okLabel: 'Delete' })) { deleteUserPreset(p.id, settings); }
  });
  body.appendChild(tplRow);

  // Tabs: the control->tab mapping is the declared `tab` of each CONTROLS entry; the Units tab holds the document unit.
  const tabBar = document.createElement('div'); tabBar.className = 'sk-style-tabs'; tabBar.setAttribute('role', 'tablist');
  const tabBtns = {}, tabPanels = {};
  for (const t of tabs) {
    const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'sk-style-tab'; btn.textContent = t.label;
    btn.id = 'sk-style-tab-' + t.id; btn.dataset.tab = t.id; btn.setAttribute('role', 'tab');
    btn.addEventListener('click', () => selectTab(t.id));
    btn.addEventListener('keydown', (e) => {
      const i = tabs.findIndex((x) => x.id === t.id);
      const n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : null;
      if (n === null) return;
      e.preventDefault(); const to = tabs[(n + tabs.length) % tabs.length].id; selectTab(to); tabBtns[to].focus();
    });
    const panel = document.createElement('div'); panel.className = 'sk-style-tabpanel'; panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', btn.id); panel.dataset.tab = t.id;
    tabBar.appendChild(btn); tabBtns[t.id] = btn; tabPanels[t.id] = panel;
  }
  const doc = typeof document !== 'undefined' ? document : null;
  // TASK 774: `label` = the row's label, so the "i" is named "About <label>" (not "About control")
  function attachSettingHint(key, labelEl, after, field, label) {
    const text = SETTING_HINTS[key];
    if (!text || !doc) return;
    mountHint({ id: key, label, labelEl, after, fields: field ? [field] : [], text, doc });
  }
  body.appendChild(tabBar);
  for (const spec of controls) tabPanels[spec.tab].appendChild(buildControl(spec));
  const shortcutsList = createShortcutsList({ hostId });
  tabPanels.shortcuts.appendChild(shortcutsList.el);
  for (const t of tabs) body.appendChild(tabPanels[t.id]);

  // ONE document-unit control for every host (writes DOC_UNIT; cut params, dimension edit etc. re-read it on change). TASK 1120: it shows the OPEN design's unit.
  const unitRow = document.createElement('div'); unitRow.className = 'sk-style-tpl';
  const unitTop = document.createElement('div'); unitTop.className = 'sk-style-rowtop';
  const unitLab = document.createElement('span'); unitLab.className = 'sk-style-label'; unitLab.textContent = 'Document Unit';
  const docUnitSelect = document.createElement('select'); docUnitSelect.className = 'sk-style-input'; docUnitSelect.dataset.key = 'DOC_UNIT';
  for (const u of UNITS) { const o = document.createElement('option'); o.value = u; o.textContent = UNIT_LABELS[u] || u; docUnitSelect.appendChild(o); }
  docUnitSelect.addEventListener('change', () => chooseDocUnit(docUnitSelect.value, settings)); // TASK 1120: the open design's unit and new designs' (the header toggle's setter)
  unitTop.append(unitLab, docUnitSelect); unitRow.appendChild(unitTop); attachSettingHint('DOC_UNIT', unitLab, unitTop, docUnitSelect, unitLab.textContent); tabPanels.units.prepend(unitRow); // before the precision rows
  const unitsHint = document.createElement('div'); unitsHint.className = 'sk-style-hint'; unitsHint.textContent = "Trailing zeros are hidden unless 'Show trailing zeros' is on.";
  tabPanels.units.appendChild(unitsHint);

  const tabStoreKey = 'sketch-studio-style-tab:' + hostId;
  function selectTab(id) {
    if (!tabPanels[id]) id = tabs[0].id;
    for (const t of tabs) {
      const on = t.id === id;
      tabPanels[t.id].hidden = !on; tabBtns[t.id].setAttribute('aria-selected', on ? 'true' : 'false'); tabBtns[t.id].tabIndex = on ? 0 : -1;
      tabBtns[t.id].classList.toggle('sk-active', on);
    }
    try { localStorage.setItem(tabStoreKey, id); } catch (_) { /* storage unavailable: the tab just is not remembered */ }
  }
  let savedTab = null;
  try { savedTab = localStorage.getItem(tabStoreKey); } catch (_) { /* storage unavailable */ }
  selectTab(savedTab);

  // Footer (Reset + Close)
  const foot = document.createElement('div'); foot.className = 'sk-style-foot';
  const resetBtn = document.createElement('button'); resetBtn.type = 'button'; resetBtn.className = 'sk-style-btn'; resetBtn.textContent = 'Reset';
  // Reset restores the factory LOOK; the user's saved presets and (TASK 747) own shortcut keys are their data, not look settings, so they are put
  // back after it (the Shortcuts tab has its own "Reset all shortcuts").
  const KEPT_OVER_RESET = [USER_PRESETS_KEY, USER_KEYS_SETTING];
  resetBtn.addEventListener('click', () => {
    const kept = KEPT_OVER_RESET.map((k) => [k, settings.get(k)]);
    settings.resetToDefaults();
    for (const [k, v] of kept) settings.set(k, v, { persist: 'local' });
    populate();
  });
  const closeBtn = document.createElement('button'); closeBtn.type = 'button'; closeBtn.className = 'sk-style-btn'; closeBtn.textContent = 'Close';
  closeBtn.addEventListener('click', () => close());
  foot.append(resetBtn, closeBtn);

  // TASK 773: where the settings are kept, live (#ui/cloud/settings-sync.js), and "Sync now" while signed in
  const syncRow = document.createElement('div'); syncRow.className = 'sk-style-sync'; syncRow.dataset.section = 'settings-sync';
  const syncText = document.createElement('span'); syncText.className = 'sk-style-sync-text'; syncText.setAttribute('role', 'status');
  const syncBtn = document.createElement('button'); syncBtn.type = 'button'; syncBtn.className = 'sk-style-btn'; syncBtn.dataset.action = 'sync-now'; syncBtn.textContent = 'Sync now';
  syncBtn.addEventListener('click', () => { syncSettingsNow(); });
  syncRow.append(syncText, syncBtn);
  function showSync(s = settingsSyncStatus()) {
    syncRow.dataset.syncState = s.state;
    syncText.textContent = SYNC_STATUS_TEXT[s.state] || '';
    syncText.title = s.reason || '';
    syncBtn.hidden = s.state === 'off' || s.state === 'device';
    syncBtn.disabled = s.state === 'saving';
  }
  const unsubSync = onSettingsSyncStatus(showSync);
  showSync();

  el.append(head, body, syncRow, foot);

  function buildControl(spec) {
    const row = document.createElement('div'); row.className = 'sk-style-row';
    row.dataset.row = spec.key;
    const top = document.createElement('div'); top.className = 'sk-style-rowtop';
    const lab = document.createElement('span'); lab.className = 'sk-style-label'; lab.textContent = spec.label;
    top.appendChild(lab);
    let fieldEl;
    if (spec.type === 'checkbox') {
      const input = document.createElement('input'); input.type = 'checkbox'; input.className = 'sk-style-input'; input.dataset.key = spec.key;
      input.addEventListener('change', () => settings.set(spec.key, !!input.checked, { persist: 'local' }));
      top.appendChild(input); row.appendChild(top);
      controlEls[spec.key] = { input, row };
      fieldEl = input;
    } else if (spec.type === 'select') {
      const input = document.createElement('select'); input.className = 'sk-style-input'; input.dataset.key = spec.key;
      for (const o of spec.options) { const opt = document.createElement('option'); opt.value = o.value; opt.textContent = o.label; input.appendChild(opt); }
      input.addEventListener('change', () => settings.set(spec.key, spec.numeric ? (input.value === '' ? null : Number(input.value)) : input.value, { persist: 'local' }));
      top.appendChild(input); row.appendChild(top);
      controlEls[spec.key] = { input, row };
      fieldEl = input;
    } else {
      const input = document.createElement('input'); input.type = 'number'; input.className = 'sk-style-input'; input.dataset.key = spec.key;
      input.min = String(spec.min); input.max = String(spec.max); input.step = String(spec.step);
      const slider = document.createElement('input'); slider.type = 'range'; slider.className = 'sk-style-slider';
      slider.min = String(spec.min); slider.max = String(spec.max); slider.step = String(spec.step);
      const write = (v) => settings.set(spec.key, Number(v), { persist: 'local' });
      input.addEventListener('input', () => { slider.value = input.value; write(input.value); });
      input.addEventListener('change', () => { slider.value = input.value; write(input.value); });
      slider.addEventListener('input', () => { input.value = slider.value; write(slider.value); });
      top.appendChild(input); row.append(top, slider);
      controlEls[spec.key] = { input, slider, row };
      fieldEl = input;
    }
    attachSettingHint(spec.key, lab, row.lastElementChild, fieldEl, spec.label);
    return row;
  }

  // TASK 773: a field the user is editing right now (it has the focus) is never rewritten under him, whatever changed the setting (another device's change
  // arriving from Drive included): it shows the stored value again once he leaves it (focusout below), and what he commits there is the newer change.
  const editing = (...els) => els.some((e) => e && e === el.ownerDocument.activeElement);
  function populate() {
    const all = settings.getAll();
    for (const spec of controls) {
      const c = controlEls[spec.key]; if (!c) continue;
      if (spec.showWhen || spec.hideWhen) c.row.hidden = (!!spec.showWhen && !allHold(spec.showWhen, all)) || (!!spec.hideWhen && allHold(spec.hideWhen, all));
      if (editing(c.input, c.slider)) continue;
      const v = all[spec.key];
      if (spec.type === 'checkbox') { c.input.checked = !!v; }
      else if (spec.type === 'select') { c.input.value = spec.options.some((o) => String(o.value) === String(v ?? '')) ? (v ?? '') : spec.options[0].value; }
      else { c.input.value = v; if (c.slider) c.slider.value = v; }
    }
    if (!editing(docUnitSelect)) docUnitSelect.value = settings.get('DOC_UNIT') || 'mm';
    buildTplOptions();
    if (!editing(tplSelect)) tplSelect.value = activeStyleTemplateId(all);
    const mine = isUserPresetId(tplSelect.value, settings);
    renameBtn.hidden = !mine; deleteBtn.hidden = !mine;
  }

  // Live re-populate on any external change. subscribe RETURNS its unsubscribe — keep it; call it in destroy().
  const unsub = settings.subscribe(() => { try { populate(); } catch (_) {} });
  el.addEventListener('focusout', () => populate()); // TASK 773: a field left after editing shows the stored value (a change that arrived meanwhile)

  function open() {
    if (isOpen) return;
    isOpen = true; el.classList.remove('sk-hidden'); populate();
    // BUG-243: centre ONCE, at the height it opens with, then keep that top. A panel centred by translate(-50%,-50%) moves when its content grows (a hint
    // opening, another tab): the control slides from under a resting pointer, which closes the hint again: a flicker loop and a click that misses.
    // It scrolls inside itself when it grows past the room below its top.
    const top = Math.max(12, Math.round((window.innerHeight - el.offsetHeight) / 2));
    el.style.top = top + 'px'; el.style.transform = 'translateX(-50%)'; el.style.maxHeight = `min(82vh, calc(100vh - ${top + 12}px))`;
    opener = document.activeElement; el.focus(); // TASK 783: the keyboard focus goes INTO the panel (a key then belongs to it, not to the drawing behind it)
    track('settings'); // TASK 738
    escHandler = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', escHandler);
    stopOutside = listenOutsidePress((e) => { if (!e.composedPath().includes(el)) close(); }); // the path, not contains(): a clicked inline-question button is already removed by then
  }
  function close() {
    if (!isOpen) return;
    isOpen = false; el.classList.add('sk-hidden');
    el.style.top = el.style.transform = el.style.maxHeight = '';
    if (opener && opener.isConnected && (el.contains(document.activeElement) || document.activeElement === document.body)) opener.focus(); // the focus goes back where it was
    opener = null;
    if (escHandler) { document.removeEventListener('keydown', escHandler); escHandler = null; }
    if (stopOutside) { stopOutside(); stopOutside = null; }
  }
  function toggle() { isOpen ? close() : open(); }

  populate();
  return {
    el, open, close, toggle,
    render: (container) => { if (container) container.appendChild(el); return el; },
    /** TASK 1180: the row of setting `key` in this host's panel, or null (a row this host does not have): a host puts a row's own extra under it. */
    rowOf: (key) => (controlEls[key] ? controlEls[key].row : null),
    destroy: () => { close(); shortcutsList.destroy(); unsubSync(); try { unsub && unsub(); } catch (_) {} try { el.remove(); } catch (_) {} },
  };
}
