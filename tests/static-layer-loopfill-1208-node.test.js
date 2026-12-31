// tests/static-layer-loopfill-1208-node.test.js — TASK 1208b/c: optional resolveLoopFill(shape) hook on
// packages/ui/static-layer.js createStaticLayer + isolated cache factory createProfileFillLoops():
//   (a) without resolveLoopFill, rendered markup for a closed 4-line loop is byte-identical to origin/main;
//   (b) with resolveLoopFill, emits one <path class="sk-static-fill" ... fill-opacity="0.35" fill-rule="evenodd"
//       stroke="none" pointer-events="none"/> per closed loop BEFORE the stroke paths, respects entered groups
//       (dimmed), excludes construction / null returns, and keeps the loop fill across selection changes;
//   (c) an open chain produces no sk-static-fill path;
//   (d) createProfileFillLoops() cache is isolated from default profileFillLoops (=== same array returned), and
//       static-layer re-renders after a selection change without re-running findLoops (=== same array returned).
import assert from 'node:assert';
import { createStaticLayer } from '../packages/ui/static-layer.js';
import { createProfileFillLoops, profileFillLoops } from '../packages/ui/profile-fill.js';

function makeFakeSvg() {
  const attrs = new Map();
  const classes = new Set();
  const styleProps = new Map();
  return {
    innerHTML: '',
    classList: { add: (c) => classes.add(c), has: (c) => classes.has(c) },
    getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
    setAttribute: (k, v) => attrs.set(k, String(v)),
    style: { setProperty: (k, v) => styleProps.set(k, String(v)) },
  };
}

function rectState(paint = { fill: '#e02828', stroke: '#e02828' }, { construction = false } = {}) {
  const joints = new Map([
    ['j0', { x: 0, y: 0 }],
    ['j1', { x: 100, y: 0 }],
    ['j2', { x: 100, y: 50 }],
    ['j3', { x: 0, y: 50 }],
  ]);
  const shapes = [
    { id: 's0', type: 'line', joints: ['j0', 'j1'], paint, ...(construction ? { isConstruction: true } : {}) },
    { id: 's1', type: 'line', joints: ['j1', 'j2'], paint, ...(construction ? { isConstruction: true } : {}) },
    { id: 's2', type: 'line', joints: ['j2', 'j3'], paint, ...(construction ? { isConstruction: true } : {}) },
    { id: 's3', type: 'line', joints: ['j3', 'j0'], paint, ...(construction ? { isConstruction: true } : {}) },
  ];
  return { joints, shapes, constraints: [], selectedShapes: new Set(), hoveredShape: null, history: [], redoStack: [] };
}

// Pinned byte-exact output of origin/main's packages/ui/static-layer.js for the 4-line closed loop above.
const ORIGIN_MAIN_RECT_MARKUP =
  '<path data-shape-id="s0" d="M 0 0 L 100 0" fill="none" stroke="#60A5FA" stroke-width="1.5" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"/>' +
  '<path data-shape-id="s1" d="M 100 0 L 100 50" fill="none" stroke="#60A5FA" stroke-width="1.5" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"/>' +
  '<path data-shape-id="s2" d="M 100 50 L 0 50" fill="none" stroke="#60A5FA" stroke-width="1.5" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"/>' +
  '<path data-shape-id="s3" d="M 0 50 L 0 0" fill="none" stroke="#60A5FA" stroke-width="1.5" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"/>';

// (a) Without resolveLoopFill: byte-identical to origin/main
{
  const state = rectState();
  const underlay = makeFakeSvg();
  const layer = createStaticLayer({ canvas: makeFakeSvg(), underlay, getState: () => state });
  layer.mark(state.shapes);
  layer.render();
  assert.strictEqual(underlay.innerHTML, ORIGIN_MAIN_RECT_MARKUP, '(a) without resolveLoopFill, markup is byte-identical to origin/main');
  console.log('PASS (a): without resolveLoopFill, markup is byte-identical to origin/main');
}

// (b) With resolveLoopFill: one sk-static-fill path in the loop's colour BEFORE the strokes
{
  const state = rectState({ fill: '#e02828', stroke: '#e02828' });
  const underlay = makeFakeSvg();
  const layer = createStaticLayer({
    canvas: makeFakeSvg(),
    underlay,
    getState: () => state,
    resolveLoopFill: (sh) => (sh && !sh.isConstruction && sh.paint ? sh.paint.fill : null),
  });
  layer.mark(state.shapes);
  layer.render();

  const fillMatches = [...underlay.innerHTML.matchAll(/<path class="sk-static-fill"[^>]*\/>/g)];
  assert.strictEqual(fillMatches.length, 1, `(b) closed 4-line loop emits exactly 1 sk-static-fill path, got ${fillMatches.length}: ${underlay.innerHTML}`);
  const fillPath = fillMatches[0][0];
  assert.ok(fillPath.includes('fill="#e02828"'), 'fill path uses loop paint colour: ' + fillPath);
  assert.ok(fillPath.includes('fill-opacity="0.35"'), 'fill path uses default 0.35 opacity: ' + fillPath);
  assert.ok(fillPath.includes('fill-rule="evenodd"'), 'fill path uses evenodd rule: ' + fillPath);
  assert.ok(fillPath.includes('stroke="none"'), 'fill path has stroke="none": ' + fillPath);
  assert.ok(fillPath.includes('pointer-events="none"'), 'fill path has pointer-events="none": ' + fillPath);

  const fillIdx = underlay.innerHTML.indexOf('class="sk-static-fill"');
  const firstStrokeIdx = underlay.innerHTML.indexOf('data-shape-id="s0"');
  assert.ok(fillIdx >= 0 && firstStrokeIdx > fillIdx, 'sk-static-fill sits BEFORE the stroke paths');
  assert.ok(underlay.innerHTML.endsWith(ORIGIN_MAIN_RECT_MARKUP), 'stroke paths remain unchanged after the fill path');

  // Selecting one edge leaves s0 off the static strokes while keeping the loop's fill (TASK 1208c)
  state.selectedShapes.add('s0');
  layer.render();
  assert.strictEqual(underlay.innerHTML.includes('data-shape-id="s0"'), false, 'selected edge s0 leaves static strokes');
  assert.strictEqual(underlay.innerHTML.includes('sk-static-fill'), true, 'selected loop keeps its fill in the underlay');
  state.selectedShapes.clear();

  // Construction loop -> no fill
  const cState = rectState({ fill: '#e02828', stroke: '#e02828' }, { construction: true });
  const cUnderlay = makeFakeSvg();
  const cLayer = createStaticLayer({
    canvas: makeFakeSvg(),
    underlay: cUnderlay,
    getState: () => cState,
    resolveLoopFill: (sh) => (sh && !sh.isConstruction && sh.paint ? sh.paint.fill : null),
  });
  cLayer.mark(cState.shapes);
  cLayer.render();
  assert.strictEqual(cUnderlay.innerHTML.includes('sk-static-fill'), false, 'construction loop gets no fill');

  // Entered group: a loop outside the entered group goes into <g class="sketch-inactive"> before dimmed strokes
  const gState = rectState({ fill: '#1e48d8', stroke: '#1e48d8' });
  gState.joints.set('j4', { x: 200, y: 0 });
  gState.joints.set('j5', { x: 250, y: 0 });
  gState.shapes.push({ id: 's4', type: 'line', joints: ['j4', 'j5'] });
  gState.groups = [{ id: 'g1', shapeIds: ['s4'], children: [] }];
  gState.enteredGroupId = 'g1';
  const gUnderlay = makeFakeSvg();
  const gLayer = createStaticLayer({
    canvas: makeFakeSvg(),
    underlay: gUnderlay,
    getState: () => gState,
    resolveLoopFill: (sh) => (sh && !sh.isConstruction && sh.paint ? sh.paint.fill : null),
  });
  gLayer.mark(gState.shapes);
  gLayer.render();
  const inactiveMatch = gUnderlay.innerHTML.match(/<g class="sketch-inactive">([\s\S]*?)<\/g>/);
  assert.ok(inactiveMatch, 'outside loop goes into sketch-inactive group');
  const inactiveBody = inactiveMatch[1];
  const dimFillIdx = inactiveBody.indexOf('class="sk-static-fill"');
  const dimStrokeIdx = inactiveBody.indexOf('data-shape-id="s0"');
  assert.ok(dimFillIdx >= 0 && dimStrokeIdx > dimFillIdx, 'dimmed fill sits before dimmed strokes inside sketch-inactive');
  console.log('PASS (b): with resolveLoopFill, fill path sits before strokes, keeps fill on select, skips construction, dims outside entered group');
}

// (c) Open chain: no sk-static-fill path
{
  const state = {
    joints: new Map([['j0', { x: 0, y: 0 }], ['j1', { x: 50, y: 0 }], ['j2', { x: 50, y: 40 }]]),
    shapes: [
      { id: 'o0', type: 'line', joints: ['j0', 'j1'], paint: { fill: '#e02828', stroke: '#e02828' } },
      { id: 'o1', type: 'line', joints: ['j1', 'j2'], paint: { fill: '#e02828', stroke: '#e02828' } },
    ],
    constraints: [], selectedShapes: new Set(), hoveredShape: null, history: [], redoStack: [],
  };
  const underlay = makeFakeSvg();
  const layer = createStaticLayer({
    canvas: makeFakeSvg(),
    underlay,
    getState: () => state,
    resolveLoopFill: (sh) => (sh && !sh.isConstruction && sh.paint ? sh.paint.fill : null),
  });
  layer.mark(state.shapes);
  layer.render();
  assert.strictEqual(underlay.innerHTML.includes('sk-static-fill'), false, '(c) open chain produces no sk-static-fill path');
  assert.ok(underlay.innerHTML.includes('data-shape-id="o0"') && underlay.innerHTML.includes('data-shape-id="o1"'), '(c) open chain strokes still render');
  console.log('PASS (c): open chain gives no fill');
}

// (d) TASK 1208c: isolated cache instance + zero findLoops recompute on selection change
{
  const state = rectState({ fill: '#e02828', stroke: '#e02828' });
  const otherJoints = new Map([['a', { x: 0, y: 0 }], ['b', { x: 10, y: 0 }]]);
  const otherShapes = [{ id: 'x0', type: 'line', joints: ['a', 'b'] }];

  // 1. Standalone createProfileFillLoops() instance keeps === same array even when default profileFillLoops runs in between
  const ownFinder = createProfileFillLoops();
  const first = ownFinder(state.joints, state.shapes, state.constraints);
  const defOut = profileFillLoops(otherJoints, otherShapes, []); // simulates main renderer calling default instance
  assert.strictEqual(defOut.length, 0);
  const second = ownFinder(state.joints, state.shapes, state.constraints);
  assert.strictEqual(first, second, '(d1) createProfileFillLoops instance returns === same array after default profileFillLoops runs on other shapes');

  // 2. static-layer re-render after selection change reuses the exact cached array (===, zero new findLoops)
  const finder = createProfileFillLoops();
  const seenArrays = [];
  const spyFinder = (j, s, c) => {
    const res = finder(j, s, c);
    seenArrays.push(res);
    return res;
  };
  const underlay = makeFakeSvg();
  const layer = createStaticLayer({
    canvas: makeFakeSvg(),
    underlay,
    getState: () => state,
    resolveLoopFill: (sh) => (sh && !sh.isConstruction && sh.paint ? sh.paint.fill : null),
    loopFills: spyFinder,
  });
  layer.mark(state.shapes);
  layer.render();
  // Interleave default profileFillLoops (main renderer frame) + select an edge + re-render static layer
  profileFillLoops(state.joints, [state.shapes[0]], []);
  state.selectedShapes.add('s0');
  layer.render();
  assert.strictEqual(seenArrays.length, 2, '(d2) spyFinder called twice across two renders');
  assert.strictEqual(seenArrays[0], seenArrays[1], '(d2) selection change hit cache (=== same array, no new findLoops)');
  assert.strictEqual(underlay.innerHTML.includes('data-shape-id="s0"'), false, '(d2) selected stroke s0 moved off underlay');
  assert.strictEqual(underlay.innerHTML.includes('sk-static-fill'), true, '(d2) loop fill stays rendered from cached loops');
  console.log('PASS (d): isolated createProfileFillLoops cache + zero findLoops recompute on selection change');
}

console.log('static-layer-loopfill-1208-node: ALL PASSED');
