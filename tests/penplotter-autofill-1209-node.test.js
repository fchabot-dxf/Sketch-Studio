// tests/penplotter-autofill-1209-node.test.js — TASK 1209:
//   1. collectToolpathShapes / resolveCoreLoopRegions for multi-piece #core loops:
//      - 4 connected lines forming a square -> 1 closed loop region, hatched once; outline toolpath unchanged
//      - open chain -> 0 loop regions, 0 fill strokes
//      - single already-closed shapes (#core circle, art-layer rect, art-layer closed polyline) -> filled ONCE, not twice
//      - 2-bezier closed loop -> 1 closed loop region, hatched
//      - construction lines skipped
//   2. Fill all button (#fillAllTp) in the real Pen Plotter Toolpath stage (via node-app.js):
//      - creates one fill toolpath per fill colour for every filled #core shape, skipping stroke-only shapes
//      - pressing Fill all twice adds nothing and toasts why
import assert from 'node:assert/strict';
import { state, initLayers, makeToolpath, setShapeStyle, makeShapeStyle } from '../apps/penplotter/src/state.js';
import { collectToolpathShapes, resolveCoreLoopRegions } from '../apps/penplotter/src/core-geometry.js';
import { expandLayerWithFill } from '../packages/core/plot/fills/index.js';
import { open } from './helpers/node-app.js';
import { importDrawing } from '../apps/penplotter/src/sketch-stage.js';

function fillStrokesFor(tp) {
  const targetShapes = collectToolpathShapes(tp);
  const expanded = expandLayerWithFill({ ...tp, shapes: targetShapes });
  return expanded.slice(targetShapes.length);
}

// ── 1. Pure core-geometry + fill tests ────────────────────────────────────────
{
  // (a) 4 lines forming a 40x40 square
  initLayers();
  state.artLayers = [];
  state.plotColors = [];
  state.shapeStyles = new Map();
  const joints = new Map([
    ['j0', { x: 10, y: 10 }],
    ['j1', { x: 50, y: 10 }],
    ['j2', { x: 50, y: 50 }],
    ['j3', { x: 10, y: 50 }],
  ]);
  const shapes = [
    { id: 'l0', type: 'line', joints: ['j0', 'j1'] },
    { id: 'l1', type: 'line', joints: ['j1', 'j2'] },
    { id: 'l2', type: 'line', joints: ['j2', 'j3'] },
    { id: 'l3', type: 'line', joints: ['j3', 'j0'] },
  ];
  state.coreSketch = { joints, shapes, constraints: [] };

  const regions = resolveCoreLoopRegions(['l0', 'l1', 'l2', 'l3']);
  assert.equal(regions.length, 1, `4 lines forming a square -> 1 region, got ${regions.length}`);
  assert.equal(regions[0].type, 'polyline');
  assert.equal(regions[0].points.length, 5, 'closed square polygon has 5 points (last == first)');
  assert.deepEqual(regions[0].points[0], regions[0].points[regions[0].points.length - 1]);

  // Outline toolpath is UNCHANGED (returns only the 4 lines, no loop region)
  const outTp = makeToolpath('Outline sq', 'outline');
  outTp.targetShapeIds = ['l0', 'l1', 'l2', 'l3'];
  const outCollected = collectToolpathShapes(outTp);
  assert.equal(outCollected.length, 4, `outline toolpath unchanged: expected 4 shapes, got ${outCollected.length}`);

  // Fill toolpath includes the 1 closed loop region and produces hatch strokes
  const fillTp = makeToolpath('Fill sq', 'fill');
  fillTp.targetShapeIds = ['l0', 'l1', 'l2', 'l3'];
  const fillCollected = collectToolpathShapes(fillTp);
  assert.equal(fillCollected.length, 5, `fill toolpath has 4 lines + 1 loop region, got ${fillCollected.length}`);
  const strokes = fillStrokesFor(fillTp);
  assert.ok(strokes.length > 10, `4-line square fill produced hatch strokes, got ${strokes.length}`);
  // Compare against a single rect of the exact same size to verify it is filled ONCE, not twice
  const singleRectStrokes = expandLayerWithFill({
    ...fillTp,
    shapes: [{ id: 'r0', type: 'rect', x: 10, y: 10, w: 40, h: 40 }],
  }).slice(1);
  assert.equal(strokes.length, singleRectStrokes.length, `4-line square hatch count (${strokes.length}) matches single rect (${singleRectStrokes.length})`);
  console.log(`PASS (a): 4-line square -> 1 loop region, ${strokes.length} hatch strokes (matches single rect), outline unchanged`);
}

{
  // (b) Open chain -> 0 loop regions, 0 fill strokes
  initLayers();
  state.artLayers = [];
  const joints = new Map([
    ['a0', { x: 0, y: 0 }],
    ['a1', { x: 40, y: 0 }],
    ['a2', { x: 40, y: 30 }],
  ]);
  const shapes = [
    { id: 'o0', type: 'line', joints: ['a0', 'a1'] },
    { id: 'o1', type: 'line', joints: ['a1', 'a2'] },
  ];
  state.coreSketch = { joints, shapes, constraints: [] };

  const regions = resolveCoreLoopRegions(['o0', 'o1']);
  assert.equal(regions.length, 0, `open chain -> 0 regions, got ${regions.length}`);
  const fillTp = makeToolpath('Fill open', 'fill');
  fillTp.targetShapeIds = ['o0', 'o1'];
  assert.equal(fillStrokesFor(fillTp).length, 0, 'open chain produces 0 fill strokes');
  console.log('PASS (b): open chain -> 0 loop regions, 0 fill strokes');
}

{
  // (c) Already-closed single shapes: #core circle, art-layer rect, art-layer closed polyline -> filled ONCE (not twice)
  initLayers();
  const joints = new Map([['c0', { x: 50, y: 50 }]]);
  const circleCore = { id: 'sc0', type: 'circle', joints: ['c0'], radius: 15 };
  state.coreSketch = { joints, shapes: [circleCore], constraints: [] };
  state.artLayers = [{
    id: 'al1', name: 'Art', visible: true,
    shapes: [
      { id: 'ar0', type: 'rect', x: 10, y: 10, w: 30, h: 30 },
      { id: 'ap0', type: 'polyline', points: [[60, 10], [90, 10], [90, 40], [60, 40], [60, 10]] },
    ],
  }];

  // #core circle: resolveCoreLoopRegions skips 1-edge circle loop so it's not duplicated
  assert.equal(resolveCoreLoopRegions(['sc0']).length, 0, 'single #core circle produces 0 extra loop regions');
  const tpCircle = makeToolpath('Fill circle', 'fill');
  tpCircle.targetShapeIds = ['sc0'];
  const circleCollected = collectToolpathShapes(tpCircle);
  assert.equal(circleCollected.length, 1, 'circle collected once');
  const circleStrokes = fillStrokesFor(tpCircle);
  const directCircleStrokes = expandLayerWithFill({ ...tpCircle, shapes: circleCollected }).slice(1);
  assert.ok(circleStrokes.length > 0 && circleStrokes.length === directCircleStrokes.length, `circle filled once (${circleStrokes.length} strokes)`);

  // art-layer rect: filled once
  const tpRect = makeToolpath('Fill rect', 'fill');
  tpRect.targetShapeIds = ['ar0'];
  const rectCollected = collectToolpathShapes(tpRect);
  assert.equal(rectCollected.length, 1, 'art rect collected once');
  const rectStrokes = fillStrokesFor(tpRect);
  const directRectStrokes = expandLayerWithFill({ ...tpRect, shapes: rectCollected }).slice(1);
  assert.ok(rectStrokes.length > 0 && rectStrokes.length === directRectStrokes.length, `art rect filled once (${rectStrokes.length} strokes)`);

  // art-layer closed polyline: filled once
  const tpPoly = makeToolpath('Fill poly', 'fill');
  tpPoly.targetShapeIds = ['ap0'];
  const polyCollected = collectToolpathShapes(tpPoly);
  assert.equal(polyCollected.length, 1, 'art closed polyline collected once');
  const polyStrokes = fillStrokesFor(tpPoly);
  assert.equal(polyStrokes.length, rectStrokes.length, `closed polyline filled once (${polyStrokes.length} strokes)`);

  // Mixed: 1 #core circle + 4-line square in the same fill toolpath -> circle once + square once
  state.coreSketch.joints.set('sq0', { x: 100, y: 10 });
  state.coreSketch.joints.set('sq1', { x: 130, y: 10 });
  state.coreSketch.joints.set('sq2', { x: 130, y: 40 });
  state.coreSketch.joints.set('sq3', { x: 100, y: 40 });
  state.coreSketch.shapes.push(
    { id: 'sq_0', type: 'line', joints: ['sq0', 'sq1'] },
    { id: 'sq_1', type: 'line', joints: ['sq1', 'sq2'] },
    { id: 'sq_2', type: 'line', joints: ['sq2', 'sq3'] },
    { id: 'sq_3', type: 'line', joints: ['sq3', 'sq0'] },
  );
  const tpMixed = makeToolpath('Fill mixed', 'fill');
  tpMixed.targetShapeIds = ['sc0', 'sq_0', 'sq_1', 'sq_2', 'sq_3'];
  const mixedStrokes = fillStrokesFor(tpMixed);
  assert.equal(mixedStrokes.length, circleStrokes.length + rectStrokes.length, `mixed circle+square filled once each (${mixedStrokes.length} == ${circleStrokes.length} + ${rectStrokes.length})`);
  console.log(`PASS (c): circle (${circleStrokes.length}), art rect (${rectStrokes.length}), closed poly (${polyStrokes.length}), mixed (${mixedStrokes.length}) — each filled once`);
}

{
  // (d) 2-bezier closed shape -> 1 loop region; construction lines skipped
  initLayers();
  state.artLayers = [];
  const joints = new Map([
    ['b0', { x: 10, y: 30 }],
    ['b1', { x: 50, y: 30 }],
    ['k0', { x: 70, y: 10 }],
    ['k1', { x: 90, y: 10 }],
    ['k2', { x: 90, y: 30 }],
    ['k3', { x: 70, y: 30 }],
  ]);
  const shapes = [
    { id: 'bz0', type: 'bezier', joints: ['b0', 'b1'], c1: [10, 5], c2: [50, 5] },
    { id: 'bz1', type: 'bezier', joints: ['b1', 'b0'], c1: [50, 55], c2: [10, 55] },
    { id: 'ck0', type: 'line', joints: ['k0', 'k1'], isConstruction: true },
    { id: 'ck1', type: 'line', joints: ['k1', 'k2'], isConstruction: true },
    { id: 'ck2', type: 'line', joints: ['k2', 'k3'], isConstruction: true },
    { id: 'ck3', type: 'line', joints: ['k3', 'k0'], isConstruction: true },
  ];
  state.coreSketch = { joints, shapes, constraints: [] };

  const regions = resolveCoreLoopRegions(['bz0', 'bz1', 'ck0', 'ck1', 'ck2', 'ck3']);
  assert.equal(regions.length, 1, `2-bezier loop + construction square -> 1 region, got ${regions.length}`);
  const tpBz = makeToolpath('Fill bezier', 'fill');
  tpBz.targetShapeIds = ['bz0', 'bz1'];
  assert.ok(fillStrokesFor(tpBz).length > 5, '2-bezier closed loop produces hatch strokes');
  console.log(`PASS (d): 2-bezier closed loop -> 1 region (${fillStrokesFor(tpBz).length} strokes), construction loop skipped`);
}

// ── 2. Real Pen Plotter UI stage test for "Fill all" via node-app.js ──────────
{
  const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="120mm" height="80mm" viewBox="0 0 120 80">
    <path d="M 10 10 L 40 10 L 40 40 L 10 40 Z" fill="#e02828" stroke="#e02828"/>
    <path d="M 50 10 L 80 10 L 80 40 L 50 40 Z" fill="#1e48d8" stroke="#1e48d8"/>
    <path d="M 10 60 L 80 60" fill="none" stroke="#000000"/>
  </svg>`;
  const app = await open({ host: 'penplotter' });
  try {
    const doc = app.document;
    const q = (sel) => doc.querySelector(sel);
    const imp = importDrawing(SVG, 'fill-all-node.svg');
    assert.ok(imp.ok, 'SVG imported: ' + imp.message);
    app.press(q('.sk-header-tab[data-tab="toolpath"]'));
    const btn = q('#fillAllTp');
    assert.ok(btn, '#fillAllTp button mounted');
    assert.equal(btn.textContent.trim(), 'Fill all');
    assert.equal(btn.getAttribute('title'), 'One fill toolpath per fill colour, for every shape that has a fill');

    // No selection -> Fill all creates 2 fill toolpaths (red, blue; skips stroke-only black line)
    app.plotter.selectedShapeIds = new Set();
    app.press(btn);
    const fills1 = app.plotter.toolpaths.filter((t) => t.type === 'fill');
    assert.equal(fills1.length, 2, `Fill all created 2 fill toolpaths, got ${fills1.length}`);
    for (const tp of fills1) {
      const s = fillStrokesFor(tp);
      assert.ok(s.length > 5, `Fill all toolpath ${tp.name} generates fill strokes (${s.length})`);
    }
    const countAfter1 = app.plotter.toolpaths.length;

    // Pressing Fill all a second time adds nothing
    app.press(btn);
    assert.equal(app.plotter.toolpaths.length, countAfter1, 'pressing Fill all twice adds no toolpaths');

    // Adding a new filled shape (green) and pressing Fill all again adds ONLY the 1 new colour
    app.state.joints.set('ng0', { x: 90, y: 10 });
    app.state.joints.set('ng1', { x: 110, y: 10 });
    app.state.joints.set('ng2', { x: 110, y: 30 });
    app.state.joints.set('ng3', { x: 90, y: 30 });
    for (const [id, a, b] of [['ng_0', 'ng0', 'ng1'], ['ng_1', 'ng1', 'ng2'], ['ng_2', 'ng2', 'ng3'], ['ng_3', 'ng3', 'ng0']]) {
      app.state.shapes.push({ id, type: 'line', joints: [a, b] });
      setShapeStyle(id, makeShapeStyle('#15803d', '#15803d'));
    }
    app.press(btn);
    const fills3 = app.plotter.toolpaths.filter((t) => t.type === 'fill');
    assert.equal(fills3.length, 3, `pressing Fill all after adding green adds only 1 new fill toolpath, got ${fills3.length}`);
    console.log('PASS (e): Fill all button creates 1 fill per fill colour, idempotent on 2nd click, adds only uncovered shapes on 3rd');
  } finally {
    app.close();
  }
}

console.log('penplotter-autofill-1209-node: ALL PASSED');
