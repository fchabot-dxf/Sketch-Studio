// tests/doc-unit-1120-node.test.js — TASK 1120: a design CARRIES its unit (owner: "the saved project opened on another computer dont use the project units").
//   1. #core/document.js: the envelope's optional `unit` round-trips; a document saved before (no field) reads unit null; DOCUMENT_VERSION unchanged.
//   2. #core/settings-manager.js: the open design's unit (what docUnit() reads) vs the user's DOC_UNIT setting (the unit NEW designs start in, synced):
//      Settings > Units changes both, a design read changes only the shown one, a synced setting only the setting.
//   3. SketchStudio, the real app in Node (tests/helpers/node-app.js): an inch design drawn with typed sizes and a formula, saved to a file, opened on
//      "another computer" whose unit is mm: its labels and Settings read inches and its geometry (world mm) is the same; the mm tab next to it stays mm;
//      an old file (no unit) opens in the device's unit and its next save writes it; the Units control changes the open design's unit and autosaves it,
//      and a new tab starts in it; a synced unit from another device changes only the unit new designs start in.
import assert from 'node:assert/strict';
import { open, createProfile, createNamedDesign } from './helpers/node-app.js';
import { findLabel } from './helpers/node-dom-read.js';
import SettingsManager, { docUnit, newDesignUnit, createSettingsManager } from '#core/settings-manager.js';
import { serializeDocument, deserializeDocument, validateDocument, DOCUMENT_VERSION } from '#core/document.js';
import { serializeProjectFile, parseProjectFile } from '#ui/project-file.js';
import * as ops from '#core/tool-ops.js';

SettingsManager.set('GRID_MAGNETISM', 0.001, { persist: 'none' });
const failures = [];
async function run(name, fn) {
  try { await fn(); console.log(`  ok: ${name}`); }
  catch (e) { failures.push(`${name}: ${String(e.message).split('\n')[0]}`); console.log(`  FAIL: ${name}: ${String(e.stack || e.message)}`); }
}
const quiet = async (fn) => { const l = console.log, w = console.warn; console.log = () => {}; console.warn = () => {}; try { return await fn(); } finally { console.log = l; console.warn = w; } };

// ── 1. the document field ──
await run('1 document: the unit round-trips; none given = no field; an old document reads null; version unchanged', () => {
  const s = ops.newSketchState();
  ops.rect(s, 0, 0, 927.1, 428.625);
  const doc = JSON.parse(JSON.stringify(serializeDocument(s, { unit: 'in' })));
  assert.equal(doc.unit, 'in', 'serializeDocument writes the unit');
  assert.equal(doc.version, 3, 'DOCUMENT_VERSION stays 3');
  assert.equal(DOCUMENT_VERSION, 3);
  assert.deepEqual(validateDocument(doc), { ok: true }, 'the document with a unit is valid');
  const t = ops.newSketchState();
  const r = deserializeDocument(doc, t);
  assert.equal(r.ok, true); assert.equal(r.unit, 'in', 'deserializeDocument gives the unit back');
  assert.ok(!('unit' in serializeDocument(s)), 'no unit given: no field');
  assert.ok(!('unit' in serializeDocument(s, { unit: 'ft' })), 'a unit the app has not: no field');
  const old = { ...doc }; delete old.unit;
  assert.equal(deserializeDocument(old, ops.newSketchState()).unit, null, 'a document saved before: unit null');
});

// ── 2. the settings: the open design's unit vs the unit new designs start in ──
function memStorage() { const map = new Map(); return { map, getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) }; }
await run('2 settings: Units control = both; a design read = shown only; a synced unit = new designs only', () => {
  const m = createSettingsManager({ storage: memStorage() });
  const heard = []; m.subscribe((k, v, _all, meta) => { if (k === 'DOC_UNIT') heard.push(`${v}:${meta.source}`); });
  m.set('DOC_UNIT', 'in', { persist: 'local' });
  assert.deepEqual([m.get('DOC_UNIT'), m.newDesignUnit()], ['in', 'in'], 'Settings > Units: the open design and new designs');
  m.showDesignUnit('mm');
  assert.deepEqual([m.get('DOC_UNIT'), m.newDesignUnit(), m.getAll().DOC_UNIT], ['mm', 'in', 'mm'], 'a design read in mm: shown mm, new designs still in');
  m.set('DOC_UNIT', 'in', { persist: 'local' });
  assert.deepEqual([m.get('DOC_UNIT'), m.newDesignUnit()], ['in', 'in'], 'choosing the unit the setting already has still changes the open design');
  const changed = m.applySynced({ DOC_UNIT: { value: 'mm', at: Date.now() + 1e6, by: 'dev-B' } });
  assert.deepEqual([m.get('DOC_UNIT'), m.newDesignUnit(), changed], ['in', 'mm', []], 'a synced unit: the open design keeps in, new designs start in mm');
  m.showDesignUnit('mm');
  assert.deepEqual(heard, ['in:local', 'mm:design', 'in:local', 'mm:design'], 'subscribers heard each change of the SHOWN unit: ' + heard.join(' '));
});

// ── 2b. TASK 1120 point 12 (owner: "yes no cm"): the design unit is mm | in; a stored cm (setting or design) reads as mm ──
await run('2b cm is no design unit: a cm setting and a cm design read as mm; typing 5 cm still works', async () => {
  const m = createSettingsManager({ storage: memStorage() });
  m.set('DOC_UNIT', 'cm', { persist: 'local' });
  assert.deepEqual([m.get('DOC_UNIT'), m.newDesignUnit(), m.getAll().DOC_UNIT], ['mm', 'mm', 'mm'], 'a stored DOC_UNIT cm reads as mm');
  m.set('DOC_UNIT', 'in', { persist: 'local' });
  m.applySynced({ DOC_UNIT: { value: 'cm', at: Date.now() + 1e6, by: 'dev-B' } });
  assert.deepEqual([m.get('DOC_UNIT'), m.newDesignUnit()], ['in', 'mm'], 'a synced cm reads as mm (new designs); the open design keeps in');
  const s = ops.newSketchState();
  assert.equal(deserializeDocument({ version: 3, unit: 'cm', geometry: {}, hosts: {} }, s).unit, 'mm', 'a design saved in cm reads as mm');
  assert.ok(!('unit' in serializeDocument(s, { unit: 'cm' })), 'cm is never written as a design unit');
  const { parse } = await import('#core/units.js');
  assert.deepEqual([parse('5 cm', 'mm'), parse('5 cm', 'in')], [50, 50], 'typing 5 cm still means 50 mm');
});

// ── 3. SketchStudio ──
const shownLabels = (app) => [...app.document.querySelectorAll('.dim-label text')].map((t) => t.textContent);
function frameView(app, cx, cy, w) {
  const r = app.svg.getBoundingClientRect();
  Object.assign(app.state.view, { x: cx, y: cy, w }); app.state.view.h = app.state.view.w / (r.width / r.height);
  app.svg.setAttribute('viewBox', `${app.state.view.x - app.state.view.w / 2} ${app.state.view.y - app.state.view.h / 2} ${app.state.view.w} ${app.state.view.h}`);
  app.frames(2);
}
/** a rectangle drawn with the Rectangle tool, its W x H typed (a formula may be typed in either box) */
function typedRect(app, at, w, h) {
  const p = app.toScreen(at.x, at.y), q = app.toScreen(at.x + 300, at.y - 300);
  app.tool('rect'); app.click(p.x, p.y); app.move(q.x, q.y); app.type(w); app.key('Tab'); app.type(h); app.enter(); app.esc(); app.tool('select'); app.esc();
}
const fileSeam = (name, text, saved) => ({
  open: async () => ({ name, text, handle: null }),
  save: async (t, n) => { saved.push({ name: n, text: t }); return { name: n, handle: null }; },
  write: async () => null,
});
const shapeJoints = (doc) => doc.geometry.joints.filter(([id]) => doc.geometry.shapes.some((s) => s.joints.includes(id)));
const sameGeometry = (doc, state) => shapeJoints(doc).every(([id, j]) => { const k = state.joints.get(id); return k && Math.abs(k.x - j.x) < 1e-6 && Math.abs(k.y - j.y) < 1e-6; });

let inchDoc = null;
await run('3a an inch design (typed 36.5 x 16.875, a strip whose width is the formula d1) saves its unit', async () => {
  SettingsManager.set('DOC_UNIT', 'in', { persist: 'none' }); // this computer's unit
  const profile = await createProfile();
  await createNamedDesign(profile, 'sketchstudio', 'Inch part');
  const app = await quiet(() => open({ host: 'sketchstudio', profile }));
  try {
    frameView(app, 500, -300, 2000);
    typedRect(app, { x: 100, y: -100 }, '36.5', '16.875');
    typedRect(app, { x: 100, y: -800 }, 'd1', '1.75');
    const d = Object.fromEntries(app.state.constraints.filter((c) => c.name).map((c) => [c.name, c]));
    assert.ok(Math.abs(d.d1.value - 927.1) < 1e-6 && Math.abs(d.d2.value - 428.625) < 1e-6, 'typed inches are stored as mm');
    assert.equal(d.d3.expression, 'd1', 'the strip width is the formula d1');
    inchDoc = await app.storedDoc();
    assert.equal(inchDoc.unit, 'in', 'the autosaved design carries its unit: ' + inchDoc.unit);
  } finally { await quiet(() => app.close()); }
});

await run('3b another computer (unit mm): the inch file opens in inches next to an mm tab, same geometry; tabs keep their own unit', async () => {
  assert.ok(inchDoc, 'needs 3a');
  SettingsManager.set('DOC_UNIT', 'mm', { persist: 'none' }); // the other computer's unit
  const profile = await createProfile();
  await createNamedDesign(profile, 'sketchstudio', 'Mm part');
  const app = await quiet(() => open({ host: 'sketchstudio', profile }));
  try {
    frameView(app, 500, -300, 2000);
    typedRect(app, { x: 100, y: -100 }, '50', '20');
    const mmTab = app.buffer.tabs().find((t) => t.active).key;
    assert.equal((await app.storedDoc()).unit, 'mm', 'the mm design saves mm');
    const text = serializeProjectFile({ app: 'sketchstudio', name: 'Inch part', document: inchDoc });
    await quiet(() => app.buffer.openFileTab(fileSeam('Inch part.sketch.json', text, [])));
    app.frames(3);
    assert.equal(docUnit(), 'in', 'the opened file shows its own unit');
    assert.equal(SettingsManager.get('DOC_UNIT'), 'in', 'Settings > Units shows Inches');
    assert.equal(newDesignUnit(), 'mm', 'this computer still starts new designs in mm');
    assert.ok(sameGeometry(inchDoc, app.state), 'every joint at the same world mm');
    const inLabels = shownLabels(app);
    assert.ok(inLabels.includes('36.5') && inLabels.includes('16.875') && inLabels.includes('fx: 36.5'), 'the labels read inches: ' + inLabels.join(' | '));
    const fileTab = app.buffer.tabs().find((t) => t.active).key;
    await quiet(() => app.buffer.activate(mmTab)); app.frames(3);
    assert.equal(docUnit(), 'mm', 'the mm tab shows mm');
    assert.ok(shownLabels(app).includes('50'), 'mm labels: ' + shownLabels(app).join(' | '));
    await quiet(() => app.buffer.activate(fileTab)); app.frames(3);
    assert.equal(docUnit(), 'in', 'back on the file tab: inches');
    assert.ok(findLabel(app, (t) => t === '16.875'), 'its label reads 16.875 again');
  } finally { await quiet(() => app.close()); }
});

await run('3c an old file (no unit) opens in this device\'s unit; its next save writes that unit; nothing else changes', async () => {
  const old = JSON.parse(JSON.stringify(inchDoc)); delete old.unit;
  SettingsManager.set('DOC_UNIT', 'mm', { persist: 'none' });
  const profile = await createProfile();
  await createNamedDesign(profile, 'sketchstudio', 'Old part', old);
  const app = await quiet(() => open({ host: 'sketchstudio', profile }));
  try {
    assert.equal(docUnit(), 'mm', 'the old design shows this device\'s unit');
    const shown = await app.storedDoc();
    assert.ok(!('unit' in shown), 'showing it writes nothing');
    assert.deepEqual(shown.geometry, old.geometry, 'the stored design is unchanged');
    frameView(app, 500, -300, 2000);
    typedRect(app, { x: 1500, y: -100 }, '10', '10');
    assert.equal((await app.storedDoc()).unit, 'mm', 'its next save writes mm');
    const saved = [];
    // advisor review: an INCH tab shown first; the old file still opens in this device's unit (mm), not in the unit the previous tab showed
    await quiet(() => app.buffer.openFileTab(fileSeam('Inch part.sketch.json', serializeProjectFile({ app: 'sketchstudio', name: 'Inch part', document: inchDoc }), [])));
    assert.equal(docUnit(), 'in', 'the inch tab shows in');
    const text = serializeProjectFile({ app: 'sketchstudio', name: 'Old part', document: old });
    await quiet(() => app.buffer.openFileTab(fileSeam('Old part.sketch.json', text, saved)));
    assert.equal(docUnit(), 'mm', 'the old FILE opens in this device\'s mm after an inch tab');
    await quiet(() => app.buffer.saveHome(fileSeam('Old part.sketch.json', text, saved)));
    assert.equal(parseProjectFile(saved.at(-1).text).document.unit, 'mm', 'saving the file writes mm into it');
  } finally { await quiet(() => app.close()); }
});

await run('3d the Units control changes the open design (autosaved) and the unit new designs start in; a synced unit only the latter', async () => {
  SettingsManager.set('DOC_UNIT', 'mm', { persist: 'none' });
  const profile = await createProfile();
  await createNamedDesign(profile, 'sketchstudio', 'Unit change', inchDoc);
  const app = await quiet(() => open({ host: 'sketchstudio', profile }));
  try {
    const { createStylePanel } = await import('#ui/style-panel.js');
    const panel = createStylePanel({ hostId: 'sketchstudio' });
    app.document.body.appendChild(panel.el);
    const sel = panel.el.querySelector('select[data-key="DOC_UNIT"]');
    assert.equal(sel.value, 'in', 'the Units control shows the design\'s unit');
    assert.deepEqual([...sel.options].map((o) => o.value), ['mm', 'in'], 'Settings offers mm and in (TASK 1120: no cm)');
    sel.value = 'mm'; sel.dispatchEvent(new app.window.Event('change', { bubbles: true }));
    assert.deepEqual([docUnit(), newDesignUnit()], ['mm', 'mm'], 'the open design and new designs: mm');
    assert.equal((await app.storedDoc()).unit, 'mm', 'the autosave wrote the design\'s new unit');
    await quiet(() => app.buffer.newTab()); app.frames(2);
    assert.equal(docUnit(), 'mm', 'a new tab starts in mm');
    SettingsManager.applySynced({ DOC_UNIT: { value: 'in', at: Date.now() + 1e7, by: 'dev-other' } });
    assert.deepEqual([docUnit(), newDesignUnit()], ['mm', 'in'], 'a synced unit: the open design keeps mm, new designs start in in');
    await quiet(() => app.buffer.newTab()); app.frames(2);
    assert.equal(docUnit(), 'in', 'the next new tab starts in in');
    panel.destroy && panel.destroy();
  } finally { await quiet(() => app.close()); }
});

await run('3e advisor ruling: the unit of an EMPTY Untitled is not a change (no Save prompt); with a drawing it is', async () => {
  SettingsManager.set('DOC_UNIT', 'mm', { persist: 'none' });
  const profile = await createProfile(); // no named design: the page shows an empty Untitled
  const app = await quiet(() => open({ host: 'sketchstudio', profile }));
  try {
    assert.equal(app.buffer.needsSavePrompt(), null, 'a fresh empty Untitled asks nothing');
    SettingsManager.set('DOC_UNIT', 'in', { persist: 'local' }); // the Units control / the header toggle
    assert.deepEqual([docUnit(), newDesignUnit()], ['in', 'in'], 'the empty Untitled shows in, and new designs start in it');
    assert.equal(app.buffer.needsSavePrompt(), null, 'its unit change is not content: closing it asks nothing');
    frameView(app, 500, -300, 2000);
    typedRect(app, { x: 100, y: -100 }, '2', '1');
    assert.equal(app.buffer.needsSavePrompt(), 'unsaved', 'a drawing is content');
    // a design with a drawing: its unit change IS a change (a file home: clean after opening, dirty after the unit change)
    const text = serializeProjectFile({ app: 'sketchstudio', name: 'Inch part', document: inchDoc });
    const seam = fileSeam('Inch part.sketch.json', text, []);
    await quiet(() => app.buffer.openFileTab(seam));
    assert.equal(app.buffer.needsSavePrompt(), null, 'the opened file is clean');
    SettingsManager.set('DOC_UNIT', 'mm', { persist: 'local' });
    assert.equal(app.buffer.needsSavePrompt(), 'unsaved', 'its unit change is a change (its tab asks Save / Don\'t save)');
  } finally { await quiet(() => app.close()); }
});

SettingsManager.set('DOC_UNIT', 'mm', { persist: 'none' });
if (failures.length) { console.error(`doc-unit-1120: ${failures.length} failed\n` + failures.join('\n')); process.exitCode = 1; }
else console.log('doc-unit-1120: all passed');
