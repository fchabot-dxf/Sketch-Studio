// TASK 1168: the Export view's form (#export-panel in index.html), the ONE way SketchStudio exports (the drawer's Download SVG / Download DXF shortcuts, which
// ignored this form and wrote the fixed name "sketch", are gone).
//  - the settings the user exported with last time are REMEMBERED (SettingsManager key SKETCHSTUDIO_EXPORT, per DEVICE and not per design: how a person
//    exports - a file type, a precision, a scale - follows his habit, not one design; not synced to his other devices, like the other device-only choices),
//    restored when the form opens; before the first export they are EXPORT_FORM_DEFAULTS;
//  - the file name is the OPEN DESIGN's name each time the form opens (an unsaved design is "Untitled", the name its tab shows); a name typed in the
//    form is for that export only and is not remembered.
import SettingsManager from '#core/settings-manager.js';
import { runExport } from './export-manager.js';

export const EXPORT_SETTING_KEY = 'SKETCHSTUDIO_EXPORT';

/** The form's settings before the first export (what the form always opened with). */
export const EXPORT_FORM_DEFAULTS = Object.freeze({
  type: 'svg', onlyLines: true, precision: 6, arcApprox: false, arcSeg: 32, scale: 1, units: 'design', invertY: false, dxfVersion: 'r12',
});

// the form's fields: setting -> its element id and kind: 'check' (a box), 'text' (a select), 'digits' (an integer >= 0), 'count' (an integer > 0), 'factor' (a number > 0);
// a number field that is blank or out of range reads as its default
const FIELDS = Object.freeze({
  type: ['export-type', 'text'], onlyLines: ['export-only-lines', 'check'], precision: ['export-precision', 'digits'], arcApprox: ['export-approx-arcs', 'check'],
  arcSeg: ['export-arc-segments', 'count'], scale: ['export-scale', 'factor'], units: ['export-units', 'text'], invertY: ['export-invert-y', 'check'],
  dxfVersion: ['export-dxf-version', 'text'],
});
const READ = Object.freeze({
  check: (e) => e.checked,
  text: (e) => e.value,
  digits: (e, d) => { const v = Math.trunc(parseFloat(e.value)); return v >= 0 ? v : d; },
  count: (e, d) => { const v = Math.trunc(parseFloat(e.value)); return v > 0 ? v : d; },
  factor: (e, d) => { const v = parseFloat(e.value); return v > 0 ? v : d; },
});

/** The remembered settings: each stored field that has the type of its default, the default for the others. */
export function rememberedExportSettings() {
  const stored = SettingsManager.get(EXPORT_SETTING_KEY);
  const out = { ...EXPORT_FORM_DEFAULTS };
  if (!stored || typeof stored !== 'object') return out;
  for (const k of Object.keys(EXPORT_FORM_DEFAULTS)) if (typeof stored[k] === typeof EXPORT_FORM_DEFAULTS[k] && (typeof stored[k] !== 'number' || Number.isFinite(stored[k]))) out[k] = stored[k];
  return out;
}

/**
 * Mount the form on `doc`: fill it (settings + design name) and wire the Export button.
 *   state          the sketch state the export reads;  getDesignName  () => the open design's name;  notify  the shell's notice (a failed export)
 * -> { open }: fill the form again (the Export view is opening).
 */
export function mountExportForm({ doc = document, state, getDesignName, notify }) {
  const el = (id) => doc.getElementById(id);
  const open = () => {
    const s = rememberedExportSettings();
    for (const [k, [id, kind]] of Object.entries(FIELDS)) { const e = el(id); if (kind === 'check') e.checked = s[k]; else e.value = s[k]; }
    el('export-filename').value = getDesignName();
  };
  el('btn-export-do').addEventListener('click', () => {
    const s = {};
    for (const [k, [id, kind]] of Object.entries(FIELDS)) {
      s[k] = READ[kind](el(id), EXPORT_FORM_DEFAULTS[k]);
    }
    SettingsManager.set(EXPORT_SETTING_KEY, s);
    const opts = { precision: s.precision, arcApprox: s.arcApprox, arcSeg: s.arcSeg, scale: s.scale, units: s.units, invertY: s.invertY, dxfVersion: s.dxfVersion };
    runExport(state, el('export-filename').value.trim(), s.type, opts, notify);
  });
  open();
  return { open };
}
