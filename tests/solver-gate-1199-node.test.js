// tests/solver-gate-1199-node.test.js — TASK 1199: shared solveWhileEditing gate across all 4 hosts.
// Asserts:
//   1. solveWhileEditing(state) returns false when idle, true on drag / active / selectedShapes.size > 0.
//   2. SketchStudio and Shaper still call engine.solve() on every idle frame (byte-identical).
//   3. Pen Plotter and Trace skip engine.solve() on idle frames, and call engine.solve() when editing
//      (drag, active draw, or selectedShapes non-empty).
//   4. Discrete edits (ConstraintManager.createConstraint, commitDimensionEdit, undo/redo) still move geometry
//      when mounted with solveWhileEditing.
import assert from 'node:assert';
import fs from 'node:fs';
import { Window } from 'happy-dom';
import { open } from './helpers/node-app.js';
import { solveWhileEditing } from '#ui/sketch-canvas.js';
import { ConstraintManager } from '#core/constraint-manager.js';
import { CONSTRAINT_TYPES } from '#core/constants.js';
import { commitDimensionEdit } from '#core/dimension-seams.js';

// 1. Pure predicate tests
assert.strictEqual(solveWhileEditing(null), false, 'null -> false');
assert.strictEqual(solveWhileEditing(undefined), false, 'undefined -> false');
assert.strictEqual(solveWhileEditing({ drag: null, active: null, selectedShapes: new Set() }), false, 'idle -> false');
assert.strictEqual(solveWhileEditing({ drag: { type: 'joint' }, active: null, selectedShapes: new Set() }), true, 'drag -> true');
assert.strictEqual(solveWhileEditing({ drag: null, active: { start: 'j1' }, selectedShapes: new Set() }), true, 'active -> true');
assert.strictEqual(solveWhileEditing({ drag: null, active: null, selectedShapes: new Set(['L1']) }), true, 'selectedShapes -> true');
console.log('PASS solveWhileEditing unit checks');

// Helper: count engine.solve calls across N frames
function countSolves(engine, fn) {
  const orig = engine.solve.bind(engine);
  let calls = 0;
  engine.solve = (...args) => { calls++; return orig(...args); };
  try { fn(); } finally { engine.solve = orig; }
  return calls;
}

// 2. SketchStudio and Shaper: idle frames MUST still solve every frame
for (const host of ['sketchstudio', 'shaper']) {
  const app = await open({ host });
  try {
    app.state.drag = null;
    app.state.active = null;
    app.state.selectedShapes.clear();
    const idleCalls = countSolves(app.engine, () => app.frames(3));
    assert.strictEqual(idleCalls, 3, `${host}: 3 idle frames must call engine.solve 3 times (got ${idleCalls})`);
    console.log(`PASS ${host}: 3 idle frames -> ${idleCalls} solves`);
  } finally {
    await app.close();
  }
}

// 3. Pen Plotter: idle frames skip solve; drag / active / selectedShapes solve
{
  const app = await open({ host: 'penplotter' });
  try {
    app.state.drag = null;
    app.state.active = null;
    app.state.selectedShapes.clear();
    const idleCalls = countSolves(app.engine, () => app.frames(3));
    assert.strictEqual(idleCalls, 0, `penplotter: 3 idle frames must skip solve (got ${idleCalls})`);

    app.state.active = { start: 'j_origin' };
    const activeCalls = countSolves(app.engine, () => app.frames(2));
    app.state.active = null;
    assert.strictEqual(activeCalls, 2, `penplotter: active draw solves every frame (got ${activeCalls})`);

    app.state.selectedShapes.add('L_test');
    const selCalls = countSolves(app.engine, () => app.frames(2));
    app.state.selectedShapes.clear();
    assert.strictEqual(selCalls, 2, `penplotter: selectedShapes solves every frame (got ${selCalls})`);

    app.state.drag = { type: 'joint' };
    const dragCalls = countSolves(app.engine, () => app.frames(2));
    app.state.drag = null;
    assert.strictEqual(dragCalls, 2, `penplotter: drag solves every frame (got ${dragCalls})`);

    console.log(`PASS penplotter: idle=${idleCalls}, active=${activeCalls}, selected=${selCalls}, drag=${dragCalls}`);
  } finally {
    await app.close();
  }
}

// 4. Trace: mount real apps/trace/src/edit-view.js mountEdit and verify idle skip + edit solve + discrete ops
{
  const win = new Window({ url: 'http://127.0.0.1/apps/trace/index.html', width: 1280, height: 800 });
  const rafQueue = [];
  let rafSeq = 0;
  win.requestAnimationFrame = (cb) => { const id = ++rafSeq; rafQueue.push({ id, cb }); return id; };
  win.cancelAnimationFrame = (id) => { const i = rafQueue.findIndex((r) => r.id === id); if (i >= 0) rafQueue.splice(i, 1); };
  const stepFrames = (n) => {
    for (let i = 0; i < n; i++) {
      const batch = rafQueue.splice(0, rafQueue.length);
      for (const item of batch) item.cb(Date.now());
    }
  };
  for (const k of ['document', 'window', 'HTMLElement', 'SVGElement', 'Node', 'navigator', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame', 'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'Event', 'CustomEvent', 'DOMParser', 'XMLSerializer']) {
    try { Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true }); } catch (_) {}
  }
  globalThis.window = win;
  globalThis.document = win.document;
  win.document.body.innerHTML = `
    <div id="tab-edit">
      <div id="edit-empty"></div>
      <div id="design-ribbon" hidden></div>
      <div id="design-body" hidden>
        <svg id="design-canvas" viewBox="-300 -200 600 400"></svg>
      </div>
    </div>`;

  const { mountEdit, startEdit, stopEdit } = await import('../apps/trace/src/edit-view.js');
  const controller = mountEdit({
    isActive: () => true,
    getHostData: () => ({ imageName: 'trace', params: {} }),
    applyHost: () => {},
  });
  assert(controller, 'mountEdit returned designController');
  startEdit();

  // Idle frames must NOT call engine.solve()
  controller.state.drag = null;
  controller.state.active = null;
  controller.state.selectedShapes.clear();
  const idleCalls = countSolves(controller.engine, () => stepFrames(3));
  assert.strictEqual(idleCalls, 0, `trace: 3 idle frames must skip solve (got ${idleCalls})`);

  // Editing states MUST call engine.solve()
  controller.state.active = { start: 'j_origin' };
  const activeCalls = countSolves(controller.engine, () => stepFrames(2));
  controller.state.active = null;
  assert.strictEqual(activeCalls, 2, `trace: active draw solves every frame (got ${activeCalls})`);

  controller.state.selectedShapes.add('tr_1');
  const selCalls = countSolves(controller.engine, () => stepFrames(2));
  controller.state.selectedShapes.clear();
  assert.strictEqual(selCalls, 2, `trace: selectedShapes solves every frame (got ${selCalls})`);

  controller.state.drag = { type: 'joint' };
  const dragCalls = countSolves(controller.engine, () => stepFrames(2));
  controller.state.drag = null;
  assert.strictEqual(dragCalls, 2, `trace: drag solves every frame (got ${dragCalls})`);

  // Discrete ops while idle: create line, add driving distance, edit dimension, undo, redo
  const { state, engine } = controller;
  const a = engine.genJ(), b = engine.genJ();
  engine.addJoint(a, 0, 0, true);
  engine.addJoint(b, 50, 0, false);
  engine.addShape({ id: 'L_trace_1', type: 'line', joints: [a, b] });
  const c = ConstraintManager.createConstraint(state, CONSTRAINT_TYPES.DISTANCE, { joints: [a, b], value: 50 }, { source: 'design' });
  assert(c, 'distance constraint created');
  state.saveState('edit dim');
  const res = commitDimensionEdit(state, c, 90);
  assert.strictEqual(res.reverted, false, 'dimension edit succeeded');
  assert(Math.abs(state.joints.get(b).x - 90) < 0.01, `dim edit moved joint to 90 while idle: got ${state.joints.get(b).x}`);
  state.undo();
  assert(Math.abs(state.joints.get(b).x - 50) < 0.01, `undo restored joint to 50 while idle: got ${state.joints.get(b).x}`);
  state.redo();
  assert(Math.abs(state.joints.get(b).x - 90) < 0.01, `redo restored joint to 90 while idle: got ${state.joints.get(b).x}`);

  stopEdit();
  await win.happyDOM.close();
  console.log(`PASS trace: idle=${idleCalls}, active=${activeCalls}, selected=${selCalls}, drag=${dragCalls}, dim/undo/redo ok`);
}

// 5. Static source check: single shared expression `s.drag || s.active` only in packages/ui/sketch-canvas.js
const sketchCanvasSrc = fs.readFileSync(new URL('../packages/ui/sketch-canvas.js', import.meta.url), 'utf8');
const penStageSrc = fs.readFileSync(new URL('../apps/penplotter/src/sketch-stage.js', import.meta.url), 'utf8');
const traceEditSrc = fs.readFileSync(new URL('../apps/trace/src/edit-view.js', import.meta.url), 'utf8');
assert(sketchCanvasSrc.includes('s.drag || s.active'), 'shared helper holds s.drag || s.active');
assert(!penStageSrc.includes('s.drag || s.active'), 'Pen Plotter no longer hand-rolls s.drag || s.active');
assert(!traceEditSrc.includes('s.drag || s.active'), 'Trace does not hand-roll s.drag || s.active');
assert(penStageSrc.includes('shouldSolve: solveWhileEditing'), 'Pen Plotter uses solveWhileEditing');
assert(traceEditSrc.includes('shouldSolve: solveWhileEditing'), 'Trace uses solveWhileEditing');
console.log('PASS static single-source gate check');
process.exit(0);
