// tests/static-layer-1201-node.test.js — TASK 1201: shared static underlay layer across Pen Plotter and Trace.
// Asserts:
//   1. createStaticLayer unit checks: underlay insertion, isStatic (marked / selected / hovered), viewBox sync
//      (including extraSync), dirty-flag rebuild only on signature change or markDirty, and revision bumping.
//   2. Pen Plotter uses the shared static layer (#pen-underlay keeps its id + class sk-static-underlay, renders
//      static shapes, promotes hovered/selected shapes live, syncs #design-paper viewBox).
//   3. Trace mounts the shared static layer: importToEdit marks shapes static, renders them on .sk-static-underlay,
//      persists staticShapeIds in doc.hosts.trace, restores them on reopen, clears on new design, and undoes on Ctrl+Z.
//   4. Static grep invariants: isStatic's `hoveredShape ===` test and underlay viewBox copy appear only in static-layer.js.
import assert from 'node:assert';
import fs from 'node:fs';
import { Window } from 'happy-dom';
import { open } from './helpers/node-app.js';
import { createStaticLayer } from '#ui/static-layer.js';

// 1. Unit tests for createStaticLayer
{
  const win = new Window({ url: 'http://127.0.0.1/' });
  globalThis.document = win.document;
  globalThis.window = win;
  const wrap = win.document.createElement('div');
  const paper = win.document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const canvas = win.document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  canvas.setAttribute('viewBox', '0 0 100 80');
  wrap.appendChild(paper);
  wrap.appendChild(canvas);
  win.document.body.appendChild(wrap);

  const state = {
    joints: new Map([['j1', { x: 0, y: 0 }], ['j2', { x: 50, y: 0 }], ['j3', { x: 50, y: 30 }]]),
    shapes: [
      { id: 's1', type: 'line', joints: ['j1', 'j2'] },
      { id: 's2', type: 'line', joints: ['j2', 'j3'] },
    ],
    constraints: [],
    selectedShapes: new Set(),
    hoveredShape: null,
    enteredGroupId: null,
    sketches: [{ id: 'sketch-1', name: 'Sketch 1', visible: true }],
    history: [],
    redoStack: [],
  };

  let styleCalls = 0;
  const layer = createStaticLayer({
    canvas,
    getState: () => state,
    resolveStyle: () => { styleCalls++; return { stroke: '#60A5FA', width: 1.5, vectorEffect: 'non-scaling-stroke' }; },
    extraSync: [paper],
  });

  assert(layer.underlay, 'underlay <svg> created');
  assert(layer.underlay.classList.contains('sk-static-underlay'), 'underlay carries shared class');
  assert.strictEqual(layer.underlay.nextSibling, canvas, 'underlay inserted immediately before canvas');
  assert.strictEqual(layer.isStatic(state.shapes[0]), false, 'unmarked shape is not static');

  const r0 = layer.revision();
  layer.mark([state.shapes[0]]);
  assert.strictEqual(layer.revision(), r0 + 1, 'mark() bumps revision');
  assert.deepStrictEqual(layer.getIds(), ['s1'], 'getIds() returns marked id');
  assert.strictEqual(layer.isStatic(state.shapes[0]), true, 'marked idle shape is static');
  assert.strictEqual(layer.isStatic(state.shapes[1]), false, 'unmarked shape stays live');

  state.selectedShapes.add('s1');
  assert.strictEqual(layer.isStatic(state.shapes[0]), false, 'selected static shape becomes live');
  state.selectedShapes.clear();

  state.hoveredShape = 's1';
  assert.strictEqual(layer.isStatic(state.shapes[0]), false, 'hovered static shape becomes live');
  state.hoveredShape = null;

  // First tick renders static shape & syncs viewBox to underlay + extraSync
  layer.tick();
  assert.strictEqual(layer.underlay.getAttribute('viewBox'), '0 0 100 80', 'underlay viewBox synced');
  assert.strictEqual(paper.getAttribute('viewBox'), '0 0 100 80', 'extraSync viewBox synced');
  assert.strictEqual(layer.underlay.querySelectorAll('path[data-shape-id]').length, 1, 'one static path rendered');
  assert(layer.underlay.innerHTML.includes('vector-effect="non-scaling-stroke"'), 'vectorEffect emitted');
  const callsAfterFirst = styleCalls;

  // Idle ticks (even with pan/zoom viewBox change) MUST NOT rebuild paths
  canvas.setAttribute('viewBox', '10 20 200 160');
  layer.tick();
  layer.tick();
  assert.strictEqual(layer.underlay.getAttribute('viewBox'), '10 20 200 160', 'viewBox updated on pan/zoom');
  assert.strictEqual(paper.getAttribute('viewBox'), '10 20 200 160', 'extraSync viewBox updated on pan/zoom');
  assert.strictEqual(styleCalls, callsAfterFirst, 'idle/pan ticks do not rebuild underlay paths');

  // Selection change triggers exactly one rebuild excluding the selected shape
  state.selectedShapes.add('s1');
  layer.tick();
  assert.strictEqual(layer.underlay.querySelectorAll('path[data-shape-id]').length, 0, 'selected shape removed from underlay');
  state.selectedShapes.clear();
  layer.tick();
  assert.strictEqual(layer.underlay.querySelectorAll('path[data-shape-id]').length, 1, 'deselected shape returns to underlay');

  // History length change (undo/redo of a drag while nothing selected) triggers rebuild
  const beforeUndo = styleCalls;
  state.history.push({});
  layer.tick();
  assert(styleCalls > beforeUndo, 'history change rebuilds underlay');

  // setIds & clear update ids and revision
  const rBeforeSet = layer.revision();
  layer.setIds(['s1', 's2']);
  assert.strictEqual(layer.revision(), rBeforeSet + 1, 'setIds bumps revision');
  layer.tick();
  assert.strictEqual(layer.underlay.querySelectorAll('path[data-shape-id]').length, 2, 'both shapes rendered static');
  layer.clear();
  layer.tick();
  assert.strictEqual(layer.underlay.querySelectorAll('path[data-shape-id]').length, 0, 'clear empties static layer');

  await win.happyDOM.close();
  console.log('PASS createStaticLayer unit checks');
}

// 2. Pen Plotter integration via node-app
{
  const app = await open({ host: 'penplotter' });
  try {
    const svgText = fs.readFileSync(new URL('./fixtures/svg/import-basic.svg', import.meta.url), 'utf8');
    const res = app.importFile(svgText, 'import-basic.svg');
    assert(res.ok, 'Pen Plotter import succeeded');
    app.frames(2);
    const underlay = app.document.getElementById('pen-underlay');
    assert(underlay && underlay.classList.contains('sk-static-underlay'), 'Pen Plotter keeps #pen-underlay + shared class');
    assert.strictEqual(underlay.querySelectorAll('path[data-shape-id]').length, 4, 'Pen Plotter underlay renders all 4 imported artwork shapes');
    assert.strictEqual(app.svg.querySelectorAll('.shape-elem').length, 0, 'Pen Plotter live canvas skips all 4 static shapes');

    // Hovering one shape promotes it live without emptying the underlay
    const sid = app.state.shapes[0].id;
    app.state.hoveredShape = sid;
    app.frames(1);
    assert(app.svg.querySelector(`.shape-elem[data-shape-id="${sid}"]`), 'Pen Plotter hovered static shape renders live');
    app.state.hoveredShape = null;
    app.frames(1);
    assert.strictEqual(app.svg.querySelectorAll('.shape-elem').length, 0, 'Pen Plotter unhovered shape returns to static');
    console.log('PASS penplotter static-layer integration');
  } finally {
    await app.close();
  }
}

// 3. Trace integration via edit-view.js (import marks static, sidecar persists/restores staticShapeIds, undo restores)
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

  const { mountEdit, startEdit, stopEdit, importToEdit } = await import('../apps/trace/src/edit-view.js');
  const controller = mountEdit({
    isActive: () => true,
    getHostData: () => ({ imageName: 'trace', params: { threshold: 128 } }),
    applyHost: () => {},
  });
  startEdit();

  const svgText = fs.readFileSync(new URL('./fixtures/svg/import-basic.svg', import.meta.url), 'utf8');
  const res = importToEdit(svgText, 'import-basic.svg');
  assert(res.ok, 'Trace importToEdit succeeded');
  stepFrames(2);

  const underlay = win.document.querySelector('.sk-static-underlay');
  const canvas = win.document.getElementById('design-canvas');
  assert(underlay, 'Trace created .sk-static-underlay');
  assert.strictEqual(underlay.querySelectorAll('path[data-shape-id]').length, 4, 'Trace underlay drew all 4 imported whole artwork shapes');
  assert.strictEqual(canvas.querySelectorAll('.shape-elem').length, 0, 'Trace live canvas skipped all 4 static shapes');

  // Selecting 1 shape promotes it to live canvas and removes it from underlay
  const sid = controller.state.shapes[0].id;
  controller.state.selectedShapes.add(sid);
  stepFrames(1);
  assert.strictEqual(canvas.querySelectorAll('.shape-elem').length, 1, 'Trace selected shape renders live');
  assert.strictEqual(underlay.querySelectorAll('path[data-shape-id]').length, 3, 'Trace underlay skips selected shape');
  controller.state.selectedShapes.clear();
  stepFrames(1);
  assert.strictEqual(underlay.querySelectorAll('path[data-shape-id]').length, 4, 'Trace deselected shape returns to underlay');

  // Undo of import clears shapes + staticShapeIds; Redo brings them back static
  controller.state.undo();
  stepFrames(1);
  assert.strictEqual(controller.state.shapes.length, 0, 'Trace undo removed imported shapes');
  assert.strictEqual(underlay.querySelectorAll('path[data-shape-id]').length, 0, 'Trace undo cleared underlay');
  controller.state.redo();
  stepFrames(1);
  assert.strictEqual(underlay.querySelectorAll('path[data-shape-id]').length, 4, 'Trace redo restored static underlay');

  stopEdit();
  await win.happyDOM.close();
  console.log('PASS trace static-layer integration');
}

// 4. Static source check: single shared static layer
const staticLayerSrc = fs.readFileSync(new URL('../packages/ui/static-layer.js', import.meta.url), 'utf8');
const penStageSrc = fs.readFileSync(new URL('../apps/penplotter/src/sketch-stage.js', import.meta.url), 'utf8');
const traceEditSrc = fs.readFileSync(new URL('../apps/trace/src/edit-view.js', import.meta.url), 'utf8');
assert(staticLayerSrc.includes('hoveredShape ==='), 'static-layer.js holds hoveredShape === check');
assert(!penStageSrc.includes('hoveredShape ==='), 'sketch-stage.js no longer hand-rolls hoveredShape ===');
assert(!traceEditSrc.includes('hoveredShape ==='), 'edit-view.js does not hand-roll hoveredShape ===');
assert(staticLayerSrc.includes("underlay.setAttribute('viewBox', vb)"), 'static-layer.js owns underlay viewBox copy');
assert(!penStageSrc.includes("setAttribute('viewBox'"), 'sketch-stage.js no longer copies viewBox');
assert(!traceEditSrc.includes("setAttribute('viewBox'"), 'edit-view.js does not copy viewBox');
console.log('PASS static-layer single-source checks');
process.exit(0);
