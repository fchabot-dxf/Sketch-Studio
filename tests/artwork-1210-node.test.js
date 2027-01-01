// tests/artwork-1210-node.test.js — TASK 1210a (Slice 1):
// Whole imported SVG shapes (`type: 'artwork'`), conditional v3/v4 document persistence (R1),
// SketchStudio/Shaper unchanged piece import, Pen Plotter direct regionsFromRings fill (no findLoops),
// Break apart reusing importSvgGeometry (R5) + paint/toolpath remap (R2), and geometry math in #core/artwork.js (R4).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serializeDocument, deserializeDocument, validateDocument, DOCUMENT_VERSION, MAX_DOCUMENT_VERSION } from '#core/document.js';
import { importSvgGeometry, IDENTITY_MATRIX } from '#core/svg-import.js';
import { computeGeometryBounds, drawingExtent } from '#core/geometry-bounds.js';
import { CURVE_REFUSALS, EXPORTED_TYPES, curveRefusal } from '#core/curve-kinds.js';
import { TOOL_MODES } from '#core/constants.js';
import { artworkToPathD, artworkBounds, artworkSubpathPolylines, artworkHasClosedSubpath, breakApartArtwork } from '#core/artwork.js';
import { state as ppState, initLayers, makePlotColor, makeToolpath, remapToolpathTargets } from '../apps/penplotter/src/state.js';
import { collectToolpathShapes } from '../apps/penplotter/src/core-geometry.js';
import { expandLayerWithFill } from '#core/plot/fills/index.js';
import { open } from './helpers/node-app.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIX = (...p) => path.join(REPO_ROOT, 'tests', 'fixtures', ...p);

// ── 1. R1: non-artwork document serializes as version 3, byte-identical to origin/main ───────────
{
  const BASELINE_V3_JSON = '{"version":3,"unit":"mm","geometry":{"joints":[["j_origin",{"x":0,"y":0,"fixed":true}],["j1",{"x":10,"y":20}],["j2",{"x":50,"y":20}]],"shapes":[{"id":"s1","type":"line","joints":["j1","j2"],"sketchId":"sketch-1"},{"id":"s2","type":"circle","joints":["j1"],"radius":12,"sketchId":"sketch-1","paint":{"stroke":"#ff0000","fill":null}}],"constraints":[{"type":"horizontal","joints":["j1","j2"]}],"sketches":[{"id":"sketch-1","name":"Sketch 1","visible":true}],"activeSketchId":"sketch-1","groups":[],"profiles":[],"parameters":[]},"hosts":{"penplotter":{"version":1}}}';
  const state = {
    joints: new Map([['j_origin', { x: 0, y: 0, fixed: true }], ['j1', { x: 10, y: 20 }], ['j2', { x: 50, y: 20 }]]),
    shapes: [
      { id: 's1', type: 'line', joints: ['j1', 'j2'], sketchId: 'sketch-1' },
      { id: 's2', type: 'circle', joints: ['j1'], radius: 12, sketchId: 'sketch-1', paint: { stroke: '#ff0000', fill: null } },
    ],
    constraints: [{ type: 'horizontal', joints: ['j1', 'j2'] }],
    sketches: [{ id: 'sketch-1', name: 'Sketch 1', visible: true }],
    activeSketchId: 'sketch-1',
    groups: [],
    profiles: [],
    parameters: [],
  };
  const doc = serializeDocument(state, { hosts: { penplotter: { version: 1 } }, unit: 'mm' });
  assert.equal(DOCUMENT_VERSION, 3, 'DOCUMENT_VERSION default written stays 3');
  assert.equal(MAX_DOCUMENT_VERSION, 4, 'MAX_DOCUMENT_VERSION is 4');
  assert.equal(doc.version, 3, 'non-artwork doc writes version 3');
  assert.equal(JSON.stringify(doc), BASELINE_V3_JSON, 'non-artwork doc is byte-identical to origin/main');
  assert.equal(validateDocument({ version: 1, geometry: {} }).ok, true);
  assert.equal(validateDocument({ version: 3, geometry: {} }).ok, true);
  assert.equal(validateDocument({ version: 4, geometry: {} }).ok, true);
  const v5 = validateDocument({ version: 5, geometry: {} });
  assert.equal(v5.ok, false);
  assert.equal(v5.newer, true);
  console.log('PASS 1: R1 v3 byte-identical & v1..v4 validation');
}

// ── 2. Whole SVG import -> 1 artwork per element, 0 joints, bounds & pathD ───────────────────────
let ringArtwork = null;
let openArtwork = null;
{
  let jn = 0;
  const genJ = () => 'j' + (++jn);
  const descs = [
    // Ring with hole (evenodd)
    { tag: 'path', descId: 'd0', ctm: IDENTITY_MATRIX, fillRule: 'evenodd', d: 'M 0 0 L 40 0 L 40 40 L 0 40 Z M 10 10 L 30 10 L 30 30 L 10 30 Z' },
    // Cubic + Quad + Smooth curves
    { tag: 'path', descId: 'd1', ctm: IDENTITY_MATRIX, d: 'M 50 0 C 50 20 80 20 80 0 S 110 -20 110 0 Q 120 30 130 0 T 150 0' },
    // Primitives
    { tag: 'rect', descId: 'd2', ctm: IDENTITY_MATRIX, x: '10', y: '50', width: '20', height: '15' },
    { tag: 'circle', descId: 'd3', ctm: IDENTITY_MATRIX, cx: '50', cy: '60', r: '10' },
    { tag: 'ellipse', descId: 'd4', ctm: IDENTITY_MATRIX, cx: '80', cy: '60', rx: '12', ry: '6' },
    { tag: 'line', descId: 'd5', ctm: IDENTITY_MATRIX, x1: '0', y1: '80', x2: '25', y2: '80' },
    { tag: 'polyline', descId: 'd6', ctm: IDENTITY_MATRIX, points: '30,80 40,90 50,80' },
    { tag: 'polygon', descId: 'd7', ctm: IDENTITY_MATRIX, points: '60,80 70,80 65,90' },
  ];
  const res = importSvgGeometry(descs, { genJ, scale: 1, idPrefix: 'art', whole: true });
  assert.equal(res.joints.length, 0, 'whole import creates 0 solver joints');
  assert.equal(res.shapes.length, 8, 'whole import creates 1 artwork shape per SVG element');
  for (const s of res.shapes) {
    assert.equal(s.type, 'artwork', `shape ${s.id} must be type artwork`);
    assert.deepEqual(s.joints, [], `shape ${s.id} must have empty joints`);
    assert.ok(Array.isArray(s.subpaths) && s.subpaths.length >= 1, `shape ${s.id} must have subpaths`);
    assert.ok(artworkToPathD(s).startsWith('M '), `artworkToPathD(${s.id}) must start with M`);
  }
  ringArtwork = res.shapes[0];
  openArtwork = res.shapes[5];
  assert.equal(ringArtwork.subpaths.length, 2, 'ring path keeps 2 subpaths');
  assert.equal(ringArtwork.fillRule, 'evenodd', 'ring path keeps fillRule evenodd');
  assert.equal(artworkHasClosedSubpath(ringArtwork), true);
  assert.equal(artworkHasClosedSubpath(openArtwork), false);

  // Bounds: ring is [0,0]..[40,40]; circle is [40,50]..[60,70]; cubic bulge exceeds endpoints in Y
  const rb = artworkBounds(ringArtwork);
  assert.ok(Math.abs(rb.minX - 0) < 1e-6 && Math.abs(rb.maxX - 40) < 1e-6 && Math.abs(rb.minY - 0) < 1e-6 && Math.abs(rb.maxY - 40) < 1e-6);
  const cb = artworkBounds(res.shapes[3]);
  assert.ok(Math.abs(cb.minX - 40) < 1e-3 && Math.abs(cb.maxX - 60) < 1e-3 && Math.abs(cb.minY - 50) < 1e-3 && Math.abs(cb.maxY - 70) < 1e-3);
  const gb = computeGeometryBounds({ joints: new Map([['j_origin', { x: 0, y: 0, fixed: true }]]), shapes: [ringArtwork] });
  assert.deepEqual({ minX: gb.minX, minY: gb.minY, maxX: gb.maxX, maxY: gb.maxY }, { minX: 0, minY: 0, maxX: 40, maxY: 40 });
  const de = drawingExtent({ joints: new Map([['j_origin', { x: 0, y: 0, fixed: true }]]), shapes: [ringArtwork] });
  assert.deepEqual({ minX: de.minX, minY: de.minY, maxX: de.maxX, maxY: de.maxY }, { minX: 0, minY: 0, maxX: 40, maxY: 40 });

  // Exported types & curve refusals
  assert.ok(EXPORTED_TYPES.includes('artwork'), 'artwork is in EXPORTED_TYPES');
  assert.ok(CURVE_REFUSALS.artwork && curveRefusal(ringArtwork, TOOL_MODES.TRIM), 'Trim refuses artwork with message');
  assert.match(curveRefusal(ringArtwork, TOOL_MODES.TRIM), /Break apart/i, 'Trim refusal mentions Break apart');

  // Default (whole: false) still emits loose pieces
  let jn2 = 0;
  const piecesRes = importSvgGeometry([descs[0]], { genJ: () => 'p' + (++jn2), scale: 1, idPrefix: 'pcs' });
  assert.equal(piecesRes.shapes.length, 8, 'default whole:false still turns ring into 8 line pieces');
  assert.ok(piecesRes.shapes.every((s) => s.type === 'line'));
  console.log('PASS 2: whole import, artwork math, bounds, refusals');
}

// ── 3. R1: artwork document writes version 4 and round-trips without aliasing ────────────────────
{
  const art = { ...ringArtwork, paint: { stroke: '#1e48d8', fill: '#1e48d8' }, sketchId: 'sketch-1' };
  const srcState = {
    joints: new Map([['j_origin', { x: 0, y: 0, fixed: true }]]),
    shapes: [art],
    constraints: [],
    sketches: [{ id: 'sketch-1', name: 'Sketch 1', visible: true }],
    activeSketchId: 'sketch-1',
    groups: [],
    profiles: [],
    parameters: [],
  };
  const doc = serializeDocument(srcState);
  assert.equal(doc.version, 4, 'doc with artwork writes version 4');
  // Mutate source after serialize — serialized doc must not alias
  art.subpaths[0].segs[0][1] = 999;
  assert.equal(doc.geometry.shapes[0].subpaths[0].segs[0][1], 0, 'serialized subpaths do not alias live state');
  art.subpaths[0].segs[0][1] = 0;

  const dstState = {
    joints: new Map(),
    shapes: [],
    constraints: [],
    sketches: [],
    activeSketchId: 'sketch-1',
    groups: [],
    profiles: [],
    parameters: [],
    selectedJoints: new Set(),
    selectedShapes: new Set(),
    selectedConstraints: new Set(),
  };
  const loaded = deserializeDocument(doc, dstState);
  assert.equal(loaded.ok, true, 'v4 doc deserializes cleanly');
  assert.equal(loaded.damagedShapes, 0, 'artwork with empty joints is not damaged');
  assert.equal(dstState.shapes.length, 1);
  assert.deepEqual(dstState.shapes[0].subpaths, ringArtwork.subpaths);
  assert.equal(dstState.shapes[0].fillRule, 'evenodd');
  assert.deepEqual(dstState.shapes[0].paint, { stroke: '#1e48d8', fill: '#1e48d8' });
  // Mutate doc after deserialize — dstState must not alias
  doc.geometry.shapes[0].subpaths[0].segs[0][1] = 777;
  assert.equal(dstState.shapes[0].subpaths[0].segs[0][1], 0, 'deserialized subpaths do not alias doc');
  console.log('PASS 3: R1 v4 artwork round-trip & deep copy');
}

// ── 4. Pen Plotter collectToolpathShapes: outline polylines & direct regionsFromRings fill ───────
{
  initLayers();
  const pen = makePlotColor('Blue', '#1e48d8', 0.5);
  ppState.plotColors = [pen];
  ppState.shapeStyles = new Map([
    [ringArtwork.id, { stroke: '#1e48d8', fill: '#1e48d8', width: 0.5 }],
    [openArtwork.id, { stroke: '#000000', fill: null, width: 0.5 }],
  ]);
  ppState.coreSketch = {
    joints: new Map([['j_origin', { x: 0, y: 0, fixed: true }]]),
    shapes: [ringArtwork, openArtwork],
    constraints: [],
  };
  const outlineTp = makeToolpath('Outline', 'outline');
  outlineTp.plotColorId = pen.id;
  outlineTp.targetShapeIds = [ringArtwork.id];
  const outShapes = collectToolpathShapes(outlineTp);
  assert.equal(outShapes.length, 2, 'outline emits 2 polylines (outer + hole subpaths)');
  assert.ok(outShapes.every((s) => s.type === 'polyline' && s.points.length >= 4));

  const fillTp = makeToolpath('Fill', 'fill');
  fillTp.plotColorId = pen.id;
  fillTp.targetShapeIds = [ringArtwork.id, openArtwork.id];
  const fillShapes = collectToolpathShapes(fillTp);
  const regions = fillShapes.filter((s) => s.type === 'region');
  assert.equal(regions.length, 1, 'fill emits 1 evenodd region straight from artwork subpaths');
  assert.equal(regions[0].holes.length, 1, 'region preserves the 1 hole directly (no findLoops)');

  const expanded = expandLayerWithFill({ shapes: fillShapes, fill: { pattern: 'hatch', spacing: 2, angle: 0, offset: 0 } });
  const strokes = expanded
    .filter((s) => s.type === 'line' || s.type === 'polyline')
    .map((s) => (s.type === 'line' ? [[s.x1, s.y1], [s.x2, s.y2]] : s.points));
  assert.ok(strokes.length > 0, 'hatch produces strokes on artwork region');
  const inHole = ([x, y]) => x > 10.05 && x < 29.95 && y > 10.05 && y < 29.95;
  let holeHits = 0;
  for (const st of strokes) {
    for (let i = 0; i < st.length; i++) {
      if (inHole(st[i])) holeHits++;
      if (i + 1 < st.length && inHole([(st[i][0] + st[i + 1][0]) / 2, (st[i][1] + st[i + 1][1]) / 2])) holeHits++;
    }
  }
  assert.equal(holeHits, 0, `artwork ring hole must stay empty, got ${holeHits} hits`);
  console.log('PASS 4: Pen Plotter outline & direct regionsFromRings fill on artwork');
}

// ── 5. breakApartArtwork reuses importSvgGeometry, keeps paint/group/sketch, remaps toolpaths ────
{
  let jseq = 0;
  const st = {
    joints: new Map([['j_origin', { x: 0, y: 0, fixed: true }]]),
    shapes: [{ ...ringArtwork, paint: { stroke: '#1e48d8', fill: '#1e48d8' }, sketchId: 'sketch-1', userGroupId: 'grp-1' }],
    constraints: [],
    selectedShapes: new Set([ringArtwork.id]),
    selectedJoints: new Set(),
    selectedConstraints: new Set(),
    genJ: () => 'jb_' + (++jseq),
  };
  const tp = makeToolpath('Fill', 'fill');
  tp.targetShapeIds = [ringArtwork.id];
  ppState.toolpaths = [tp];

  const res = breakApartArtwork(st, [ringArtwork.id]);
  assert.equal(res.brokenCount, 1, 'broke 1 artwork shape');
  assert.equal(res.piecesCount, 8, 'ring broke into 8 line pieces');
  assert.equal(st.shapes.length, 8, 'artwork replaced by 8 pieces');
  assert.ok(st.shapes.every((s) => s.type === 'line'), 'all pieces are line shapes');
  assert.ok(st.shapes.every((s) => s.paint && s.paint.fill === '#1e48d8' && s.paint.stroke === '#1e48d8'), 'paint carried to every piece');
  assert.ok(st.shapes.every((s) => s.sketchId === 'sketch-1' && s.userGroupId === 'grp-1'), 'sketchId and userGroupId carried to every piece');
  assert.equal(st.selectedShapes.size, 8, 'new pieces selected');
  assert.equal(st.joints.size, 1 + 8, '8 shared corner joints landed beside j_origin');

  for (const { oldId, newIds } of res.replacements) remapToolpathTargets(oldId, newIds);
  assert.equal(tp.targetShapeIds.length, 8, 'toolpath targetShapeIds remapped to all 8 pieces');
  assert.ok(!tp.targetShapeIds.includes(ringArtwork.id), 'old artwork id removed from toolpath');
  console.log('PASS 5: breakApartArtwork + paint + remapToolpathTargets');
}

// ── 6. SketchStudio & Shaper keep piece import (whole: false); Pen Plotter uses whole: true ──────
{
  const svgText = fs.readFileSync(FIX('svg', 'import-basic.svg'), 'utf8');
  for (const host of ['sketchstudio', 'shaper']) {
    const app = await open({ host });
    try {
      const before = app.state.shapes.length;
      await app.importFile(svgText, 'import-basic.svg');
      assert.equal(app.state.shapes.length - before, 10, `${host}: import-basic.svg still produces 10 pieces`);
      assert.equal(app.state.shapes.filter((s) => s.type === 'artwork').length, 0, `${host}: zero artwork shapes`);
    } finally {
      await app.close();
    }
  }
  const pp = await open({ host: 'penplotter' });
  try {
    const res = pp.importFile(svgText, 'import-basic.svg');
    assert.equal(res.ok, true, 'penplotter: import ok');
    assert.equal(pp.state.shapes.length, 4, 'penplotter: import-basic.svg produces 4 whole artwork shapes');
    assert.ok(pp.state.shapes.every((s) => s.type === 'artwork'), 'penplotter: all 4 shapes are artwork');
    assert.equal(pp.state.joints.size, 1, 'penplotter: 0 solver joints added (only j_origin)');
  } finally {
    await pp.close();
  }
  console.log('PASS 6: SketchStudio & Shaper keep pieces; Pen Plotter imports whole');
}

console.log('artwork-1210-node: ALL PASSED');
