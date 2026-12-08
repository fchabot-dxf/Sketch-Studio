// tests/export-form-1168-node.test.js — TASK 1168 (owner: "Yes, one export"): SketchStudio has ONE export, the Export… view's form.
//  - the drawer declares Export… and neither Download SVG nor Download DXF (those wrote fixed settings and the name "sketch"); sidebarExport is gone;
//  - the form remembers the settings of the last export (per device: SettingsManager SKETCHSTUDIO_EXPORT) and restores them when it opens; first use = the defaults;
//  - the file name is the open design's name every time it opens; a typed name is for that export only;
//  - a stored value that is not the right type reads as the default of that field.
import assert from 'node:assert';
import fs from 'node:fs';
import SettingsManager from '#core/settings-manager.js';
import { mountExportForm, rememberedExportSettings, EXPORT_FORM_DEFAULTS, EXPORT_SETTING_KEY } from '../apps/sketchstudio/ui/export-form.js';

// ---- 1. the drawer: one Export… entry ----
const main = fs.readFileSync(new URL('../apps/sketchstudio/main.js', import.meta.url), 'utf8');
assert.ok(/id: 'export', label: 'Export…'/.test(main), 'the drawer declares Export…');
assert.ok(!/download-svg|download-dxf|Download SVG|Download DXF/.test(main), 'the drawer declares no Download SVG / Download DXF');
assert.ok(!/sidebarExport/.test(main), 'sidebarExport (the shortcuts\' fixed-settings export) is gone');

// ---- 2. the form, on a fake document ----
const checks = new Set(['export-only-lines', 'export-approx-arcs', 'export-invert-y']);
const els = {};
for (const id of ['export-filename', 'export-type', 'export-only-lines', 'export-precision', 'export-approx-arcs', 'export-arc-segments', 'export-scale', 'export-units', 'export-invert-y', 'export-dxf-version', 'btn-export-do']) {
  els[id] = checks.has(id) ? { checked: false, value: '' } : { value: '' };
}
let click = null;
els['btn-export-do'].addEventListener = (ev, fn) => { assert.strictEqual(ev, 'click'); click = fn; };
const doc = { getElementById: (id) => els[id] };
let designName = 'banc de lamitie';
const calls = [];
const state = { joints: new Map(), shapes: [] }; // nothing to export: runExport reports it through notify (the real exporter runs; no download)
const notes = [];
const form = mountExportForm({ doc, state, getDesignName: () => designName, notify: (m, level) => notes.push([m, level]) });

// first use: today's defaults, the design's name
assert.deepStrictEqual(rememberedExportSettings(), { ...EXPORT_FORM_DEFAULTS }, 'before any export: the defaults');
assert.deepStrictEqual(EXPORT_FORM_DEFAULTS, { type: 'svg', onlyLines: true, precision: 6, arcApprox: false, arcSeg: 32, scale: 1, units: 'design', invertY: false, dxfVersion: 'r12' }, 'the defaults are the form\'s former ones');
assert.strictEqual(els['export-filename'].value, 'banc de lamitie', 'the file name is the open design\'s name, not "sketch"');
assert.strictEqual(els['export-type'].value, 'svg'); assert.strictEqual(els['export-only-lines'].checked, true); assert.strictEqual(els['export-precision'].value, 6);
assert.strictEqual(els['export-scale'].value, 1); assert.strictEqual(els['export-units'].value, 'design'); assert.strictEqual(els['export-dxf-version'].value, 'r12');

// change every setting, type a name, export
Object.assign(els['export-type'], { value: 'dxf' }); els['export-only-lines'].checked = false; els['export-precision'].value = '0';
els['export-approx-arcs'].checked = true; els['export-arc-segments'].value = '64'; els['export-scale'].value = '25.4'; els['export-units'].value = 'in';
els['export-invert-y'].checked = true; els['export-dxf-version'].value = 'r2000'; els['export-filename'].value = '  typed name ';
click();
assert.deepStrictEqual(notes, [['Export failed: No line/arc shapes to export', 'error']], 'the Export button ran the exporter (the empty sketch is told)');
const want = { type: 'dxf', onlyLines: false, precision: 0, arcApprox: true, arcSeg: 64, scale: 25.4, units: 'in', invertY: true, dxfVersion: 'r2000' };
assert.deepStrictEqual(SettingsManager.get(EXPORT_SETTING_KEY), want, 'the settings of the export are stored (precision 0 kept)');

// the form opens again (another design): the settings are restored, the name is that design's
designName = 'second design';
for (const id of Object.keys(els)) if (id !== 'btn-export-do') { if (typeof els[id].checked === 'boolean') els[id].checked = false; els[id].value = 'x'; }
form.open();
assert.deepStrictEqual({ type: els['export-type'].value, onlyLines: els['export-only-lines'].checked, precision: els['export-precision'].value, arcApprox: els['export-approx-arcs'].checked,
  arcSeg: els['export-arc-segments'].value, scale: els['export-scale'].value, units: els['export-units'].value, invertY: els['export-invert-y'].checked, dxfVersion: els['export-dxf-version'].value }, want, 'the form restores the last settings');
assert.strictEqual(els['export-filename'].value, 'second design', 'the name is the open design\'s, the typed one was for that export only');

// an unsaved design is named as its tab is
designName = 'Untitled'; form.open();
assert.strictEqual(els['export-filename'].value, 'Untitled', 'an untitled design: Untitled');

// an out-of-range / blank number reads as its default; a wrong-typed stored field falls back to its default
els['export-scale'].value = '0'; els['export-arc-segments'].value = ''; els['export-precision'].value = '';
click();
assert.deepStrictEqual([SettingsManager.get(EXPORT_SETTING_KEY).scale, SettingsManager.get(EXPORT_SETTING_KEY).arcSeg, SettingsManager.get(EXPORT_SETTING_KEY).precision], [1, 32, 6], 'blank / zero numbers: the defaults');
SettingsManager.set(EXPORT_SETTING_KEY, { type: 7, precision: 'many', scale: NaN, invertY: true }, { persist: false });
assert.deepStrictEqual(rememberedExportSettings(), { ...EXPORT_FORM_DEFAULTS, invertY: true }, 'a stored field of the wrong type is the default; the good one is kept');
SettingsManager.set(EXPORT_SETTING_KEY, 'junk', { persist: false });
assert.deepStrictEqual(rememberedExportSettings(), { ...EXPORT_FORM_DEFAULTS }, 'a stored non-object is the defaults');
console.log('export-form-1168 node: ok');
