// tests/coincident-pairs-1071-node.test.js - TASK 1071 (constraint registry batch 2g, ruling d): which path can store a coincident of 3+ joints.
// Every path that can put a coincident into state.constraints is tried, through the code the app runs: the ADD paths (the Coincident tool's
// ConstraintManager call, the snap, the tool-ops constrain a template draws with, constraints.addConstraint / addConstraintObject, each given a
// 3-joint request too), RESTORE / LOAD (deserializeDocument of a version 1, 2 and 3 document and of a project file holding a 3-joint record, the
// object form of its joints), PASTE (pasteDocument of a clipboard document holding one), UNDO / REDO (_restoreSnapshot of a snapshot holding one,
// an undo and a redo of a coincident, cancelUndoGroup), TEMPLATES (every template of the bank, built and loaded), IMPORT (the SVG and DXF imports
// through the one import landing, which the Fusion import lands through too), the FUSION bridge's empty document, the MERGES (joints.js mergeJoints,
// the engine store's mergeJoints, a drawing tool's shared point, Close path's join, a fillet at a three-curve corner, a mirror), and every saved
// document in tests/fixtures. Each path prints its line: how many coincidents it stored and how many of them name 3+ joints.
// Found (the ruling's STOP: the coincidence readers are NOT unified, docs/CONSTRAINT-REGISTRY-1056.md 14d): every DATA path stores pairs only; the
// ADD path stores a 3-joint request whole (KNOWN below).
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ops from '#core/tool-ops.js';
import { ConstraintManager } from '#core/constraint-manager.js';
import { addConstraint, addConstraintObject, restoreConstraintObject } from '#core/constraints.js';
import { deserializeDocument, serializeDocument } from '#core/document.js';
import { CONSTRAINT_TYPES, ORIGIN_JOINT_ID } from '#core/constants.js';
import { mergeJoints } from '#core/joints.js';
import { applySnapConstraint, SNAP_JOIN } from '#core/snap-constraints.js';
import { TEMPLATES, buildTemplate } from '#core/templates.js';
import { importSvgGeometry } from '#core/svg-import.js';
import { importDxf } from '#core/dxf-import.js';
import { landImportedGeometry } from '#core/shapes.js';
import { planClosePaths, applyClosePath } from '#core/close-path.js';
import { applyFillet, findCornerAtJoint } from '#core/fillet.js';
import { mirrorObjects } from '#core/mirror.js';
import { pasteDocument } from '#ui/clipboard.js';
import { parseProjectFile, serializeProjectFile } from '#ui/project-file.js';
import { emptyDocument } from '#ui/project-store-core.js';

const T = CONSTRAINT_TYPES;
const here = path.dirname(fileURLToPath(import.meta.url));
const coincidents = (list) => (list || []).filter((c) => c && c.type === T.COINCIDENT);
const multi = (list) => coincidents(list).filter((c) => Array.isArray(c.joints) && c.joints.length > 2);
const failures = [];
// one line per path: what it stored
function report(pathName, list) {
  const all = coincidents(list), many = multi(list);
  console.log(`${pathName}: ${all.length} coincident(s), ${many.length} of 3+ joints${many.length ? ' e.g. ' + JSON.stringify(many[0]) : ''}`);
  if (many.length) failures.push(pathName);
}
// a fresh sketch (the app's own state: #core/sketch-state.js over its own engine store) with three free points a, b, c at one spot and a line
// a-d, a line b-e and a line c-f through it (a corner of three curves)
function corner() {
  const st = ops.newSketchState();
  const at = (x, y) => ops.click(st, x, y);
  const a = at(10, 10), b = at(10, 10), c = at(10, 10), d = at(60, 10), e = at(10, 60), f = at(-30, -30);
  st.shapes.push({ id: 'L1', type: 'line', joints: [a, d] }, { id: 'L2', type: 'line', joints: [b, e] }, { id: 'L3', type: 'line', joints: [c, f] });
  return { st, a, b, c, d, e, f };
}
const doc3 = (version) => {
  const { st, a, b, c } = corner();
  const doc = serializeDocument(st);
  doc.version = version;
  doc.geometry.constraints.push({ type: T.COINCIDENT, joints: [a, b, c] });
  return doc;
};

// ---- ADD
{
  const { st, a, b, c } = corner();
  ConstraintManager.createConstraint(st, T.COINCIDENT, { joints: [a, b] }, { source: 'toolbar' }); // the Coincident tool's call (constraint-tools.js)
  ConstraintManager.createConstraint(st, T.COINCIDENT, { joints: [b, c] }, { source: 'toolbar' });
  report('add: the Coincident tool (ConstraintManager, two picks twice)', st.constraints);
}
{
  const { st, a, b, c } = corner();
  ConstraintManager.createConstraint(st, T.COINCIDENT, { joints: [a, b, c] }, { source: 'toolbar' });
  report('add: ConstraintManager.createConstraint given 3 joints (no caller does)', st.constraints);
}
{
  const { st, a, b, c } = corner();
  addConstraint(st, T.COINCIDENT, { joints: [a, b, c] });
  report('add: constraints.addConstraint given 3 joints (no caller does)', st.constraints);
}
{
  const { st, a, b, c } = corner();
  addConstraintObject(st, { type: T.COINCIDENT, joints: [a, b, c] });
  report('add: constraints.addConstraintObject given 3 joints (expand)', st.constraints);
}
{
  const { st, a, b, c } = corner();
  try { ops.constrain(st, T.COINCIDENT, { joints: [a, b, c] }); } catch (err) { console.log(`  (tool-ops constrain: ${err.message})`); }
  report('add: tool-ops constrain given 3 joints (a template recipe)', st.constraints);
}
{
  const { st, a, b, c } = corner();
  ops.snap(st, b, a); ops.snap(st, c, a); // a snap's glue (SNAP_JOIN.GLUE: a coincident)
  report('add: the snap (glue, twice)', st.constraints);
}

// ---- RESTORE / LOAD
for (const version of [1, 2, 3]) {
  const st = ops.newSketchState();
  const r = deserializeDocument(doc3(version), st);
  assert.ok(r.ok, `version ${version} loads`);
  report(`load: deserializeDocument, a version ${version} document holding a 3-joint record`, st.constraints);
}
{
  const d = doc3(3);
  const c3 = d.geometry.constraints.find((c) => c.type === T.COINCIDENT);
  c3.joints = c3.joints.map((id) => ({ id })); // the object form of a joint (addConstraintObject accepts both)
  const st = ops.newSketchState();
  deserializeDocument(d, st);
  report('load: a 3-joint record with its joints as objects', st.constraints);
}
{
  const text = serializeProjectFile({ app: 'sketchstudio', name: 'probe', document: doc3(3) });
  const st = ops.newSketchState();
  deserializeDocument(parseProjectFile(text).document, st);
  report('load: a project file (.sketch.json) holding a 3-joint record', st.constraints);
}
{
  const st = ops.newSketchState();
  deserializeDocument(emptyDocument(), st); // the Fusion bridge's / a new design's empty document
  report('load: the empty document (the Fusion bridge, a new design)', st.constraints);
}

// ---- PASTE
{
  const st = ops.newSketchState();
  const r = pasteDocument(st, doc3(3));
  assert.ok(r.ok, 'the paste goes in');
  report('paste: a clipboard document holding a 3-joint record', st.constraints);
}

// ---- UNDO / REDO
{
  const { st, a, b, c } = corner();
  const snap = st._captureSnapshot();
  snap.constraints.push({ type: T.COINCIDENT, joints: [a, b, c] });
  st._restoreSnapshot(snap);
  report('undo: _restoreSnapshot of a snapshot holding a 3-joint record', st.constraints);
}
{
  const { st, a, b, c } = corner();
  st.saveState('coincident');
  ConstraintManager.createConstraint(st, T.COINCIDENT, { joints: [a, b] }, { source: 'toolbar' });
  st.saveState('coincident');
  ConstraintManager.createConstraint(st, T.COINCIDENT, { joints: [b, c] }, { source: 'toolbar' });
  st.undo(); st.undo(); st.redo(); st.redo();
  report('undo / redo: two coincidents undone and redone', st.constraints);
}
{
  const { st, a, b, c } = corner();
  const snap = st._captureSnapshot();
  snap.constraints.push({ type: T.COINCIDENT, joints: [a, b, c] });
  st.saveStateForce('probe', snap); // the step BEFORE the group: cancelUndoGroup puts it back
  st.beginUndoGroup('probe');
  ConstraintManager.createConstraint(st, T.COINCIDENT, { joints: [a, b] }, { source: 'toolbar' });
  st.cancelUndoGroup();
  report('undo: cancelUndoGroup back to a snapshot holding a 3-joint record', st.constraints);
}

// ---- TEMPLATES (every template of the bank: its saved document, and the document loaded as Open does)
{
  let stored = [], loaded = [];
  for (const t of TEMPLATES) {
    const doc = buildTemplate(t);
    stored = stored.concat(doc.geometry.constraints);
    const st = ops.newSketchState();
    deserializeDocument(doc, st);
    loaded = loaded.concat(st.constraints);
  }
  report(`templates: the ${TEMPLATES.length} templates' saved documents`, stored);
  report(`templates: the ${TEMPLATES.length} templates loaded`, loaded);
}

// ---- IMPORT (SVG, DXF: static geometry through THE import landing, #core/shapes.js landImportedGeometry, the Fusion import's landing too)
{
  let n = 0;
  const genJ = () => 'i' + (n++);
  const svg = importSvgGeometry([{ tag: 'polyline', attrs: { points: '0,0 10,0 10,10 0,10' } }, { tag: 'path', attrs: { d: 'M0 0 L10 0 A5 5 0 0 1 20 0' } }], { genJ });
  const st = ops.newSketchState();
  landImportedGeometry(st, svg.joints, svg.shapes);
  const dxfDir = path.join(here, 'fixtures', 'dxf');
  for (const f of fs.readdirSync(dxfDir).filter((x) => x.endsWith('.dxf'))) {
    const r = importDxf(fs.readFileSync(path.join(dxfDir, f), 'utf8'), { genJ, idPrefix: 'd' + f.length });
    if (!r.error) landImportedGeometry(st, r.joints, r.shapes);
  }
  report('import: an SVG and every tests/fixtures/dxf file landed', st.constraints);
}

// ---- MERGES
{
  const { st, a, b, c } = corner();
  ConstraintManager.createConstraint(st, T.COINCIDENT, { joints: [a, b] }, { source: 'toolbar' });
  ConstraintManager.createConstraint(st, T.COINCIDENT, { joints: [b, c] }, { source: 'toolbar' });
  mergeJoints(st, c, a); // joints.js: every reference to c becomes a
  report('merge: joints.js mergeJoints of a chain a-b, b-c (c into a)', st.constraints);
  st.mergeJoints(b, a); // the engine store's merge (shapes only)
  report('merge: the engine store mergeJoints', st.constraints);
}
{
  const { st, a, b } = corner();
  applySnapConstraint(st, b, { type: 'joint', targetId: a, pt: { x: 10, y: 10 }, isLocked: true }, { join: SNAP_JOIN.DRAW }); // a drawing tool's new point on an end point
  report('merge: a drawing tool\'s shared point (SNAP_JOIN.DRAW)', st.constraints);
}
{
  const st = ops.newSketchState();
  ops.polyline(st, [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 30 }, { x: 0.005, y: 0.004 }], false);
  for (const plan of planClosePaths(st, st.shapes.map((s) => s.id)).filter((p) => p.ok)) applyClosePath(st, plan);
  report('merge: Close path (its coincident join)', st.constraints);
}
{
  const { st, a, b, c } = corner();
  ConstraintManager.createConstraint(st, T.COINCIDENT, { joints: [a, b] }, { source: 'toolbar' });
  ConstraintManager.createConstraint(st, T.COINCIDENT, { joints: [a, c] }, { source: 'toolbar' });
  const at = findCornerAtJoint(st, a, ['L1', 'L2']);
  if (at) applyFillet(st, at, 5);
  report(`merge: a fillet at a three-curve coincident corner (${at ? 'filleted' : 'no corner'})`, st.constraints);
}
{
  const { st, a, b, c } = corner();
  ConstraintManager.createConstraint(st, T.COINCIDENT, { joints: [a, b] }, { source: 'toolbar' });
  ConstraintManager.createConstraint(st, T.COINCIDENT, { joints: [b, c] }, { source: 'toolbar' });
  const m1 = ops.click(st, 200, -100), m2 = ops.click(st, 200, 100);
  st.shapes.push({ id: 'M', type: 'line', joints: [m1, m2], isConstruction: true });
  const r = mirrorObjects(st, { shapes: ['L1', 'L2', 'L3'], joints: [] }, 'M');
  report(`merge: a mirror of a three-curve coincident corner (${r.ok ? 'mirrored' : r.reason})`, st.constraints);
}

// ---- every saved document in tests/fixtures (an old file included): its stored records, and what a load keeps
{
  const files = [];
  const walk = (dir) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.json')) files.push(p); } };
  walk(path.join(here, 'fixtures'));
  let stored = [], docs = 0;
  const collect = (o) => { if (!o || typeof o !== 'object') return; if (Array.isArray(o)) { o.forEach(collect); return; } if (o.type === T.COINCIDENT) stored.push(o); for (const v of Object.values(o)) collect(v); };
  for (const f of files) {
    let o; try { o = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { continue; } // tests/fixtures/files-1024/not-json.sketch.json is not JSON (its point)
    docs++;
    collect(o);
  }
  report(`fixtures: every coincident record stored in the ${docs} JSON files of tests/fixtures`, stored);
}

// KNOWN (task 1071, ruling d: its STOP): the ADD path stores a 3-joint REQUEST whole. ConstraintManager.createConstraint (and tool-ops constrain,
// which calls it) and constraints.addConstraint take a coincident's joints as given (the entry's record keeps every id); only addConstraintObject
// and restoreConstraintObject (load, paste, undo, mirror) split one into pairs (the entry's expand). No caller makes a 3-joint request today
// (the Coincident tool, the snap, the templates and the design seed pass two joints), so no data path holds one. When the add path guarantees
// pairs too, these three rows go and the list below is empty.
const KNOWN = [
  'add: ConstraintManager.createConstraint given 3 joints (no caller does)',
  'add: constraints.addConstraint given 3 joints (no caller does)',
  'add: tool-ops constrain given 3 joints (a template recipe)',
];
assert.ok(ORIGIN_JOINT_ID);
assert.deepEqual(failures, KNOWN, `the paths that stored a coincident of 3+ joints: ${failures.join('; ')}`);
assert.equal(typeof restoreConstraintObject, 'function'); // the restore path's own entry (deserializeDocument, _restoreSnapshot): exercised above
console.log(`coincident-pairs-1071: no data path (load, paste, undo, templates, import, merges, fixtures) stores a coincident of 3+ joints; ${KNOWN.length} KNOWN: the add path given a 3-joint request`);
