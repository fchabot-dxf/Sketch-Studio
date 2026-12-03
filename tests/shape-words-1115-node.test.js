// tests/shape-words-1115-node.test.js — TASK 1115 (owner 2026-12-03: "Shape 10x10 maybe be more explicit about what the shape is, 3d model? Vector line? Etc"): the words of a
// shape in an operation card (prepare-view shapeLabel -> apps/shaper/src/shape-words.js: ONE table), for EVERY source a shape can come from, each built the way the app builds
// it, on the Shaper node page (tests/helpers/node-app.js): drawn with the Design tools (tool-ops: a rectangle, a circle, a Polygon constraint, a closed chain of lines
// and an arc, an open line), a Combined shape (makeProfile), an imported SVG (tests/fixtures/files-1024/shapes-mm.svg) and DXF (tests/fixtures/dxf/part-mm.dxf), a mesh
// (tests/fixtures/mesh-897/cube.stl, Insert STL), a Fusion selection (a payload of the add-in's form: source.kind 'face' / 'body' / 'sketch'), a text. The labels' words, the size
// in the document unit (mm / in), an open line's LENGTH (never "x 0"), a shape gone from the design, and the table's rows.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { open } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import { rect, circle, polygon, polyline, click } from '#core/tool-ops.js';
import { findOpenChains } from '#core/loop-finder.js';
import { makeProfile } from '#core/profile-model.js';
import { addText } from '#core/text.js';
import { fileURLToPath } from 'node:url';
import { createFontLibrary } from '#ui/text-fonts.js';
import { importFusionSelection } from '../apps/shaper/src/fusion-import.js';
import { SHAPE_WORDS } from '../apps/shaper/src/shape-words.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });

const readBytes = async (u) => { const b = fs.readFileSync(fileURLToPath(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const rectSegs = (x0, y0, x1, y1) => [
  { type: 'line', x1: x0, y1: y0, x2: x1, y2: y0 }, { type: 'line', x1: x1, y1: y0, x2: x1, y2: y1 },
  { type: 'line', x1: x1, y1: y1, x2: x0, y2: y1 }, { type: 'line', x1: x0, y1: y1, x2: x0, y2: y0 },
];
const fusion = (id, kind, name, x0) => ({ action: 'selection_data', version: 1, selectionId: id, units: 'mm', coordSystem: { yAxis: 'up', frame: 'plane-2d' },
  source: { kind, name, documentName: 'Doc v1' }, stock: { thicknessMm: null },
  regions: [{ id: 'reg_0', label: 'Outline', cutType: 'outside', depthMm: 6, through: true, outer: { closed: true, segments: rectSegs(x0, 300, x0 + 40, 330) }, holes: [] }], chains: [], warnings: [] });

const app = await open({ host: 'shaper' });
try {
  const st = app.state;
  const toPrepare = () => { app.modes.showMode('design'); app.modes.showMode('prepare'); };
  const pv = () => app.prepare.view();
  const loopKey = (shapeId) => { const l = pv().loops.find((x) => x.edges.includes(shapeId)); return l ? `loop:${l.id}` : null; };
  const label = (key) => pv().shapeLabel(key);

  // ---- drawn in Design: the tools' own shapes
  const R = rect(st, 0, 0, 40, 30);                                                      // a rectangle (4 lines at right angles)
  const rectId = R.lines[0].id || R.lines[0];
  const C = circle(st, 100, 15, 10);                                                     // a circle
  const circId = typeof C === 'string' ? C : (C && C.id) || st.shapes.find((s) => s.type === 'circle').id;
  const c0 = click(st, 200, 0), v0 = click(st, 220, 0);                                  // a hexagon (the Polygon constraint)
  const hex = polygon(st, c0, v0, 6);
  const tri = polyline(st, [[0, 100], [60, 100], [60, 145]], true);                      // a closed outline of three lines: a drawn shape
  polyline(st, [[100, 100], [160, 100], [160, 130]], false);                               // an open chain of two lines (an open line)
  const trapezoid = polyline(st, [[200, 100], [260, 100], [250, 145], [210, 145]], true); // a 4-sided outline that is no rectangle
  toPrepare();
  const chains = findOpenChains(st, pv().loops);
  eq(chains.length, 1, 'the one open line is a chain');
  eq(label(loopKey(rectId)), 'Rectangle 40 \u00d7 30 mm', 'a drawn rectangle: its form, its size');
  eq(label(loopKey(circId)), 'Circle \u00d8 20 mm', 'a drawn circle: its diameter (not W x H)');
  const hexKey = loopKey(hex.shapes[0].id);
  ok(/^Polygon \(6 sides\) [\d.]+ \u00d7 [\d.]+ mm$/.test(label(hexKey)), 'a Polygon constraint: ' + label(hexKey));
  eq(label(loopKey(tri[0].id)), 'Drawn shape 60 \u00d7 45 mm', 'a closed outline of three lines: Drawn shape');
  eq(label(loopKey(trapezoid[0].id)), 'Drawn shape 60 \u00d7 45 mm', 'four lines but not a rectangle: Drawn shape');
  eq(label('chain:' + chains[0].id), 'Open line 90 mm', 'an open line: its LENGTH (60 + 30 = 90 mm), never a 0 height');
  eq(label('loop:nope'), 'Shape (no longer in the design)', 'a loop gone from the design');
  eq(label('chain:nope'), 'Open line (no longer in the design)', 'a chain gone from the design');
  eq(label('profile:nope'), 'Combined shape (no longer in the design)', 'a profile gone from the design');

  // ---- a Combined shape: a plate with a hole (makeProfile)
  const outer = rect(st, 300, 0, 380, 60), hole = rect(st, 320, 20, 340, 40);
  toPrepare();
  const lo = pv().loops.find((l) => l.edges.includes(outer.lines[0].id || outer.lines[0])), lh = pv().loops.find((l) => l.edges.includes(hole.lines[0].id || hole.lines[0]));
  const prof = makeProfile(st, lo, [lh]);
  toPrepare();
  eq(label('profile:' + prof.id), 'Combined shape 80 \u00d7 60 mm', 'a Combined shape: its word and its outer size');

  // ---- a text: its letters (the bundled Inter face)
  const face = await createFontLibrary({ readBytes }).load('Inter');
  const t = addText(st, { x: 0, y: -80 }, { text: 'Hello\nsecond', size: 10, font: 'Inter', fontKind: 'outline' }, face);
  toPrepare();
  const letter = st.shapes.find((s) => s.textOutline && s.userGroupId === t.userGroupId);
  ok(letter, 'the text has letters');
  const letterLoop = pv().loops.find((l) => l.edges.includes(letter.id));
  ok(letterLoop && label('loop:' + letterLoop.id).startsWith('Text ') && label('loop:' + letterLoop.id).endsWith(' · "Hello"'), 'a text letter: "Text", the first line, its size: ' + (letterLoop && label('loop:' + letterLoop.id)));

  // ---- an imported SVG (a new sketch named after the file) and DXF
  const svgText = fs.readFileSync(new URL('./fixtures/files-1024/shapes-mm.svg', import.meta.url), 'utf8');
  const svgRes = app.importFile(svgText, 'shapes-mm.svg');
  ok(svgRes === undefined || svgRes === null || svgRes.ok !== false, 'the SVG imports');
  toPrepare();
  const svgShapes = st.shapes.filter((s) => /^svg\d/.test(s.id));
  ok(svgShapes.length > 0, 'the SVG left shapes with the importer\'s ids');
  const svgCircle = svgShapes.find((s) => s.type === 'circle');
  eq(label(loopKey(svgCircle.id)), 'Imported SVG 16 \u00d7 16 mm \u00b7 shapes-mm', 'an imported SVG circle: the format, the sketch the import named after the file, its size');
  const svgChain = findOpenChains(st, pv().loops).find((c) => (c.shapes || []).some((s) => /^svg\d/.test(s.id)));
  ok(/^Open line [\d.]+ mm \u00b7 shapes-mm$/.test(label('chain:' + svgChain.id)), 'an imported open line keeps its form word and adds the file: ' + label('chain:' + svgChain.id));
  const dxfText = fs.readFileSync(new URL('./fixtures/dxf/part-mm.dxf', import.meta.url), 'utf8');
  app.importFile(dxfText, 'part-mm.dxf');
  toPrepare();
  const dxfShape = st.shapes.find((s) => /^dxf\d/.test(s.id));
  ok(dxfShape, 'the DXF left shapes with the importer\'s ids');
  ok(/^Imported DXF [\d.]+ \u00d7 [\d.]+ mm \u00b7 part-mm$/.test(label(loopKey(dxfShape.id))), 'an imported DXF shape: ' + label(loopKey(dxfShape.id)));

  // ---- a Fusion selection: body / face / sketch, its name
  for (const [i, [kind, name]] of [['face', 'Tray'], ['body', 'Bracket Body'], ['sketch', 'Flat']].entries()) {
    const res = importFusionSelection(fusion('sel-1115-' + i, kind, name, i * 60), { controller: app.controller, prepare: app.prepare });
    ok(res.ok, 'the Fusion ' + kind + ' imports: ' + res.message);
  }
  toPrepare();
  const fusionLabels = pv().loops.map((l) => label('loop:' + l.id)).filter((s) => s.startsWith('Fusion'));
  eq(fusionLabels.sort(), ['Fusion body 40 \u00d7 30 mm \u00b7 Bracket Body', 'Fusion face 40 \u00d7 30 mm \u00b7 Tray', 'Fusion sketch 40 \u00d7 30 mm \u00b7 Flat'], 'a Fusion selection: its kind, its name, its size');

  // ---- a mesh: Insert STL (a fixture file)
  const stl = fs.readFileSync(new URL('./fixtures/mesh-897/cube.stl', import.meta.url));
  const res = app.stl.insertFile(new Uint8Array(stl), 'cube.stl');
  ok(res.ok, 'the mesh inserts: ' + res.message);
  toPrepare();
  const meshLabels = pv().loops.map((l) => label('loop:' + l.id)).filter((s) => s.startsWith('3D model'));
  ok(meshLabels.length >= 1 && meshLabels.every((s) => /^3D model 10 \u00d7 10 mm \u00b7 cube\.stl$/.test(s)), 'a mesh part: "3D model", its file name, its size: ' + JSON.stringify(meshLabels));

  // ---- the document unit: inches
  SettingsManager.set('DOC_UNIT', 'in', { persist: false });
  eq(label(loopKey(circId)), 'Circle \u00d8 0.787 in', 'in inches the sizes and the unit follow the document unit');
  SettingsManager.set('DOC_UNIT', 'mm', { persist: false });

  // ---- the table: one declaration, nothing else names a shape
  eq(Object.keys(SHAPE_WORDS.forms).sort(), ['chain', 'circle', 'drawn', 'loop', 'polygon', 'profile', 'rectangle'], 'the forms declared');
  eq(Object.keys(SHAPE_WORDS.sources).sort(), ['dxf', 'fusion', 'stl', 'svg', 'text'], 'the sources declared');
  console.log(`shape-words-1115-node: ${checks} checks passed`);
} finally { await app.close(); }
