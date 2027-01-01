// tests/paint-1196-node.test.js — TASK 1196 (owner: "the project ends up being an SVG"): a shape's PAINT travels in the shared document.
//   1. #core/document.js: the optional shape field `paint: { stroke, fill }` round-trips exactly (its own copy, never the live object); a document
//      WITHOUT it serializes byte-identically to the build before task 1196 (the repo's document fixtures, hashes recorded on that build).
//   2. ONE paint resolver, #ui/svg-paint.js (inheritPaint / penColorFor moved out of apps/penplotter/src/svg-import.js).
//   3. #ui/sketch-import.js stamps `paint` on every imported SVG shape ONLY when the caller passes inheritPaint (Pen Plotter, Trace); SketchStudio's
//      import (no inheritPaint) carries none, as before.
//   4. Pen Plotter's import output (pens, shapeStyles, static ids) is unchanged by the move (hash recorded on the build before task 1196).
//   5. Pen Plotter opening a design seeds a style + pen for every painted shape the plotter sidecar has no style for, exactly as its import does;
//      hosts.penplotter wins where it has one; a design with no paint and no sidecar opens as before (no pens, no styles).
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { open, createProfile, createNamedDesign } from './helpers/node-app.js';
import { createEngine } from '#core/constraint-solver.js';
import { createSketchState } from '#core/sketch-state.js';
import { serializeDocument, deserializeDocument } from '#core/document.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const quiet = (f) => { const e = console.error, w = console.warn, l = console.log; console.error = console.warn = console.log = () => {}; try { return f(); } finally { console.error = e; console.warn = w; console.log = l; } };
const freshState = () => { const engine = createEngine(); const st = createSketchState(engine, { x: 0, y: 0, w: 20, h: 20 }); engine.init(); return st; };
let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const eq = (a, b, msg) => { assert.deepStrictEqual(a, b, msg); checks++; };

// The test SVG: inherited group fill, an inline style, #rgb shorthand, rgb(), fill none / stroke none, an element with neither (SVG's default
// black fill), a gradient fill (its first stop), an upper-case hex. Every paint the resolver normalises.
const PAINT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="80mm" viewBox="0 0 100 80">
  <defs><linearGradient id="g1"><stop offset="0" stop-color="#3366CC"/><stop offset="1" stop-color="#ffffff"/></linearGradient></defs>
  <g fill="#E02828">
    <rect id="a" x="5" y="5" width="20" height="10"/>
    <circle id="b" cx="40" cy="10" r="5" stroke="#0f1e78"/>
    <g style="fill:none;stroke:#abc">
      <line id="c" x1="5" y1="30" x2="30" y2="30"/>
    </g>
  </g>
  <path id="d" d="M 50 30 L 70 30 L 70 50 Z" fill="rgb(30, 72, 216)" stroke="none"/>
  <polygon id="e" points="5,60 20,60 12,75"/>
  <ellipse id="f" cx="60" cy="65" rx="8" ry="4" fill="url(#g1)"/>
  <polyline id="h" points="80,5 90,15 95,5" fill="none" stroke="#6CB4FF"/>
</svg>`;
// each element's resolved paint, in the order its shapes are made (rect 4 lines, circle, line, path 3 lines, polygon 3, ellipse 64, polyline 2)
const P = (stroke, fill) => ({ stroke, fill });
const EXPECTED_PAINTS = [
  ...Array(4).fill(P(null, '#e02828')), P('#0f1e78', '#e02828'), P('#aabbcc', null), ...Array(3).fill(P(null, '#1e48d8')),
  ...Array(3).fill(P(null, null)), ...Array(64).fill(P(null, '#3366cc')), ...Array(2).fill(P('#6cb4ff', null)),
];

// ── 1a. documents WITHOUT paint: byte-identical to the build before task 1196 (hashes recorded on 8750c8c7 / f4aaf5fb, .evidence/1196/record-before.log) ──
const FIXTURE_HASHES = {
  'tests/fixtures/arc-slots-3-tangents-1038.document.json': 'd9ffa7503ec921b29f4311c937720aeb636cad059ff98a42696e433ec3f0d5de',
  'tests/fixtures/dimension/owner-drag-frozen-589.document.json': 'e00002c69b4854b33fa492fead8b491da2144a54c09b74230a2b4635818e1090',
  'tests/fixtures/dimension/owner-rect-line-line-589.document.json': '9cb965c490cbf96ebc5b2a627c0ceae46bf558d227fe1674fa7e75638624767d',
  'tests/fixtures/owner-trapezoid.document.json': '94b4ce3934930b4ae7592eed102803472f2c9e1257ddff36a80563e9296f711c',
  'tests/fixtures/pattern-params-694-old.document.json': 'efd91eb7c029e8a23552c9bdc0baf1f0db6de38c8fa3a341c6c858f3c0fb03b6',
  'tests/fixtures/pre-577-two-sketches.document.json': '5a3cc109d73218e690cfec31fb0fdbfe623d0a635f649044858234603d925408',
};
for (const [rel, want] of Object.entries(FIXTURE_HASHES)) {
  const doc = JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
  const st = freshState();
  const r = quiet(() => deserializeDocument(doc, st));
  ok(r.ok, rel + ' loads');
  eq(sha(JSON.stringify(serializeDocument(st, { hosts: r.hosts, unit: r.unit }))), want, rel + ': serialized byte-identically to the build before task 1196');
}

// ── 1b. a painted shape round-trips exactly, as its own copy; an unpainted one gets no paint key ──
{
  const st = freshState();
  st.joints.set('ja', { x: 0, y: 0 }); st.joints.set('jb', { x: 10, y: 0 }); st.joints.set('jc', { x: 10, y: 10 });
  st.shapes.push({ id: 'A', type: 'line', joints: ['ja', 'jb'], paint: { stroke: '#e02828', fill: null } });
  st.shapes.push({ id: 'B', type: 'line', joints: ['jb', 'jc'] });
  const doc = serializeDocument(st);
  const [A, B] = doc.geometry.shapes;
  eq(A.paint, { stroke: '#e02828', fill: null }, 'the paint is written');
  ok(A.paint !== st.shapes[0].paint, 'the document holds its own copy of the paint (a later edit of the shape never rewrites a stored document)');
  eq(Object.keys(A).indexOf('paint'), Object.keys(st.shapes[0]).indexOf('paint'), 'the paint keeps its place among the shape fields');
  ok(!('paint' in B), 'a shape without paint gets no paint field');
  const text = JSON.stringify(doc);
  const st2 = freshState();
  const parsed = JSON.parse(text);
  ok(deserializeDocument(parsed, st2).ok, 'the painted document loads');
  eq(st2.shapes.map((s) => s.paint), [{ stroke: '#e02828', fill: null }, undefined], 'the paint is read back exactly');
  ok(st2.shapes[0].paint !== parsed.geometry.shapes[0].paint, 'the loaded shape holds its own copy (the stored document stays as it was)');
  eq(JSON.stringify(serializeDocument(st2)), text, 'save -> load -> save is byte-identical with paint');
  eq(doc.version, 3, 'DOCUMENT_VERSION unchanged');
}

// ── 2. ONE paint resolver: #ui/svg-paint.js ──
{
  const m = await import('#ui/svg-paint.js');
  ok(typeof m.inheritPaint === 'function' && typeof m.penColorFor === 'function', '#ui/svg-paint.js exports inheritPaint and penColorFor');
  const sources = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.name === 'node_modules' || e.name.startsWith('.') ? [] : e.isDirectory() ? sources(path.join(d, e.name)) : (e.name.endsWith('.js') ? [path.join(d, e.name)] : []));
  const all = [...sources(path.join(ROOT, 'apps')), ...sources(path.join(ROOT, 'packages'))];
  for (const fn of ['inheritPaint', 'penColorFor', 'readPaint', 'resolveGradientColor', 'parseStopColor']) {
    const where = all.filter((f) => new RegExp(`function\\s+${fn}\\s*\\(`).test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(ROOT, f).replace(/\\/g, '/'));
    eq(where, ['packages/ui/svg-paint.js'], `${fn} is defined once, in packages/ui/svg-paint.js`);
  }
}

// ── 3 + 4. Pen Plotter's import: whole artwork shapes (TASK 1210), same 7 pens in order, every shape carries its paint ──
const EXPECTED_ELEMENT_PAINTS = [
  P(null, '#e02828'), P('#0f1e78', '#e02828'), P('#aabbcc', null), P(null, '#1e48d8'),
  P(null, null), P(null, '#3366cc'), P('#6cb4ff', null),
];
{
  const app = await open({ host: 'penplotter' });
  try {
    const before = app.state.shapes.length;
    app.importFile(PAINT_SVG, 'paint.svg');
    await app.waitFor(() => app.state.shapes.length > before, 'the Pen Plotter import');
    const p = app.plotter;
    const ids = app.state.shapes.map((s) => s.id);
    const ord = (id) => ids.indexOf(id);
    const snap = {
      plotColors: p.plotColors.map((pc) => ({ name: pc.name, color: pc.color, width: pc.width })),
      shapeStyles: [...p.shapeStyles.entries()].map(([id, st]) => [ord(id), st]),
      staticShapeIds: [...p.staticShapeIds].map(ord),
      shapeTypes: app.state.shapes.map((s) => s.type),
      doc: p.doc,
    };
    eq(snap.plotColors.map((c) => c.color), ['#e02828', '#0f1e78', '#aabbcc', '#1e48d8', '#000000', '#3366cc', '#6cb4ff'], 'the import\'s pens, in order');
    eq(snap.shapeTypes, Array(7).fill('artwork'), 'Pen Plotter imports each SVG element as one whole artwork shape (TASK 1210)');
    eq(snap.staticShapeIds, [0, 1, 2, 3, 4, 5, 6], 'all 7 imported artwork shapes are marked static');
    eq(snap.doc, { w: 100, h: 80 }, 'paper size matches SVG dimensions');
    eq(app.state.shapes.map((s) => s.paint), EXPECTED_ELEMENT_PAINTS, 'every imported shape carries its element\'s resolved paint (lowercase #rrggbb, null when none)');
    ok(app.state.shapes.every((s) => !('descId' in s)), 'descIds are still removed after the import');
  } finally { await app.close(); }
}

// ── 3. no inheritPaint, no paint (SketchStudio's import); the same importer with it stamps paint ──
{
  const app = await open({ host: 'sketchstudio' });
  try {
    const before = app.state.shapes.length;
    await app.importFile(PAINT_SVG, 'paint.svg');
    await app.waitFor(() => app.state.shapes.length > before, 'the SketchStudio import');
    ok(app.state.shapes.length - before === EXPECTED_PAINTS.length, 'SketchStudio imported every shape');
    ok(app.state.shapes.every((s) => !('paint' in s)), 'an import without inheritPaint carries no paint (SketchStudio, as before)');
    const { importIntoSketch } = await import('#ui/sketch-import.js');
    const { inheritPaint } = await import('#ui/svg-paint.js');
    const n = app.state.shapes.length;
    const res = importIntoSketch(PAINT_SVG, 'painted.svg', { state: app.state, svg: app.svg }, { inheritPaint });
    ok(res.ok, 'the shared importer with inheritPaint imports');
    eq(app.state.shapes.slice(n).map((s) => s.paint), EXPECTED_PAINTS, 'the shared importer with inheritPaint stamps each shape\'s paint');
    // TASK 1202: C / S / Q / T land as real bezier shapes: they carry their element's paint too
    const m = app.state.shapes.length;
    const CURVES = '<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="80mm" viewBox="0 0 100 80"><g fill="#E02828">'
      + '<path d="M 10 10 C 20 0 30 20 40 10 S 60 0 70 10"/><path d="M 10 40 Q 25 25 40 40 T 70 40" fill="none" stroke="#1E48D8"/></g></svg>';
    ok(importIntoSketch(CURVES, 'curves.svg', { state: app.state, svg: app.svg }, { inheritPaint }).ok, 'the curves import');
    const curves = app.state.shapes.slice(m);
    ok(curves.filter((s) => s.type === 'bezier').length === 4, 'C, S, Q, T land as 4 bezier shapes: ' + curves.map((s) => s.type).join(','));
    eq(curves.map((s) => [s.type, s.paint]), [['bezier', P(null, '#e02828')], ['bezier', P(null, '#e02828')], ['bezier', P('#1e48d8', null)], ['bezier', P('#1e48d8', null)]], 'every imported bezier carries its element\'s paint');
  } finally { await app.close(); }
}

// ── 5. Pen Plotter opening a design seeds its painted shapes ──
const designDoc = (shapes, hosts) => {
  const st = freshState();
  const pts = [[0, 0], [10, 0], [10, 10], [0, 10], [20, 0]];
  pts.forEach(([x, y], i) => st.joints.set('p' + i, { x, y }));
  st.shapes.push(...shapes);
  return serializeDocument(st, { hosts });
};
const A = { id: 'A', type: 'line', joints: ['p0', 'p1'], paint: { stroke: null, fill: '#e02828' } };
const B = { id: 'B', type: 'line', joints: ['p1', 'p2'], paint: { stroke: '#0f1e78', fill: '#e02828' } };
const C = { id: 'C', type: 'line', joints: ['p2', 'p3'], paint: { stroke: null, fill: null } };
const D = { id: 'D', type: 'line', joints: ['p3', 'p4'] };
const styleOf = (app) => Object.fromEntries([...app.plotter.shapeStyles.entries()]);
let sidecar = null;
{
  const profile = await createProfile();
  await createNamedDesign(profile, 'trace', 'Painted', designDoc([A, B, C, D]));
  const app = await open({ host: 'penplotter', profile });
  try {
    eq(app.state.shapes.map((s) => s.id), ['A', 'B', 'C', 'D'], 'the painted design opened in Pen Plotter');
    eq(styleOf(app), {
      A: { stroke: null, fill: '#e02828', width: 0.5 },
      B: { stroke: '#0f1e78', fill: '#e02828', width: 0.5 },
      C: { stroke: '#000000', fill: null, width: 0.5 }, // neither: SVG's default black, as the import styles it
    }, 'every painted shape got the style its import gives; the unpainted one got none');
    eq(app.plotter.plotColors.map((c) => c.color), ['#e02828', '#0f1e78', '#000000'], 'one pen per colour, in shape order (findOrCreatePlotColor)');
    eq([...app.plotter.staticShapeIds], ['A', 'B', 'C'], 'the painted shapes are static, as imported art is (drawn in their pen colours by the underlay)');
    sidecar = app.plotterDoc.capturePlotterDoc();
  } finally { await app.close(); }
}
{
  // hosts.penplotter wins: A has a style there (green, its own pen); B and C have none -> seeded; D unpainted -> nothing
  const side = JSON.parse(JSON.stringify(sidecar));
  side.plotColors = [{ id: 'pen90', name: 'Green', color: '#00ff00', width: 0.4 }];
  side.shapeStyles = [['A', { stroke: '#00ff00', fill: null, width: 1 }]];
  side.staticShapeIds = ['A'];
  const profile = await createProfile();
  await createNamedDesign(profile, 'penplotter', 'Painted with sidecar', designDoc([A, B, C, D], { penplotter: side }));
  const app = await open({ host: 'penplotter', profile });
  try {
    eq(styleOf(app), {
      A: { stroke: '#00ff00', fill: null, width: 1 },
      B: { stroke: '#0f1e78', fill: '#e02828', width: 0.5 },
      C: { stroke: '#000000', fill: null, width: 0.5 },
    }, 'hosts.penplotter\'s style wins; the shapes it has no style for are seeded from their paint');
    eq(app.plotter.plotColors.map((c) => [c.name, c.color]), [['Green', '#00ff00'], ['#0f1e78', '#0f1e78'], ['#e02828', '#e02828'], ['#000000', '#000000']], 'the sidecar\'s pens first, then one per seeded colour');
    eq([...app.plotter.staticShapeIds], ['A', 'B', 'C'], 'static ids: the sidecar\'s, then the seeded shapes');
  } finally { await app.close(); }
}
{
  // a design with no paint and no plotter sidecar: as before task 1196 (resetPlotterDoc: no pens, no styles, no static ids)
  const profile = await createProfile();
  await createNamedDesign(profile, 'sketchstudio', 'Plain', designDoc([D]));
  const app = await open({ host: 'penplotter', profile });
  try {
    eq(app.state.shapes.map((s) => s.id), ['D'], 'the plain design opened');
    eq([app.plotter.plotColors.length, app.plotter.shapeStyles.size, app.plotter.staticShapeIds.size], [0, 0, 0], 'no paint, no sidecar: no pens, no styles, no static ids (as before)');
  } finally { await app.close(); }
}

console.log(`paint-1196-node: ${checks} checks ok`);
process.exit(0);
