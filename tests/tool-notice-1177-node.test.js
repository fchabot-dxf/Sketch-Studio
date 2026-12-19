// tests/tool-notice-1177-node.test.js: TASK 1177, the tool-change notice of the sketch state (packages/core/sketch-state.js addToolListener).
//  1. a listener hears each REAL change once, with (tool, previous tool); setting the same tool again tells nobody;
//  2. every writer reaches it: a plain write (Pen Plotter's Freehand button writes state.currentTool), switchToTool (input-manager armTool),
//     the Dimension tool's start from a preselection (dimension-tool.js writes state.currentTool itself);
//  3. the returned function removes the listener; two listeners both hear; a state's listeners are its own.
import assert from 'node:assert';
import { createEngine } from '#core/constraint-solver.js';
import { createSketchState } from '#core/sketch-state.js';
import { TOOL_MODES } from '#core/constants.js';

// the DOM bits the Dimension tool's start touches (the numeric box), as tests/dimension-undo-step.test.js stubs them
const box = { id: 'dimInput', classList: { _s: new Set(['hidden']), add(s) { this._s.add(s); }, remove(s) { this._s.delete(s); }, contains(s) { return this._s.has(s); } },
  style: {}, value: '', focus() {}, select() {}, setSelectionRange() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() {} };
const svg = { viewBox: { baseVal: { x: 0, y: 0, width: 800, height: 600 } }, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
  setPointerCapture() {}, releasePointerCapture() {}, addEventListener() {}, removeEventListener() {}, querySelectorAll: () => [] };
globalThis.document = {
  body: { appendChild() {}, insertBefore() {} }, head: { appendChild() {}, querySelector: () => null },
  getElementById: (id) => (id === 'dimInput' ? box : null), querySelector: (sel) => (sel === 'svg' ? svg : null), querySelectorAll: () => [],
  createElement: () => ({ style: {}, classList: { add() {}, remove() {} }, appendChild() {}, addEventListener() {}, querySelector: () => null }),
  createElementNS: () => ({ setAttribute() {}, appendChild() {}, style: {}, querySelector: () => null }),
  addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
};
globalThis.window = { addEventListener() {}, removeEventListener() {}, dispatchEvent() {} };
globalThis.requestAnimationFrame = (cb) => setTimeout(cb, 0);
globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

const { startDimensionFromSelection } = await import('#ui/input-handlers/dimension-tool.js');
const { setupNumericInput } = await import('#ui/numeric-input-manager.js');
const { switchToTool } = await import('#ui/input-manager.js');

function sketch() {
  const engine = createEngine(null); engine.init();
  const state = createSketchState(engine, { x: 0, y: 0, w: 200, h: 200 });
  const a = engine.genJ(); engine.addJoint(a, 0, 0, false);
  const b = engine.genJ(); engine.addJoint(b, 100, 0, false);
  state.shapes.push({ id: 's1', type: 'line', joints: [a, b] });
  return state;
}
const heard = (state) => { const calls = []; const off = state.addToolListener((tool, prev) => calls.push([tool, prev])); return { calls, off }; };

// ── 1. real changes only ──
{
  const state = sketch();
  assert.strictEqual(state.currentTool, TOOL_MODES.SELECT, 'a new state starts in Select');
  const { calls } = heard(state);
  state.currentTool = TOOL_MODES.LINE;
  assert.deepStrictEqual(calls, [[TOOL_MODES.LINE, TOOL_MODES.SELECT]], 'one change, one notice with (tool, previous)');
  state.currentTool = TOOL_MODES.LINE;
  assert.strictEqual(calls.length, 1, 'the same tool again: no notice');
  assert.strictEqual(state.currentTool, TOOL_MODES.LINE, 'the field reads what was written');
  state.currentTool = 'freehand'; // ── 2. Pen Plotter's own tool (apps/penplotter/src/sketch-stage.js writes the field)
  assert.deepStrictEqual(calls[1], ['freehand', TOOL_MODES.LINE], 'a host tool write is heard');
}

// ── 2. switchToTool (armTool writes the field) ──
{
  const state = sketch();
  const { calls } = heard(state);
  switchToTool(state, TOOL_MODES.CIRCLE);
  assert.deepStrictEqual(calls, [[TOOL_MODES.CIRCLE, TOOL_MODES.SELECT]], 'switchToTool: one notice');
  switchToTool(state, TOOL_MODES.CIRCLE);
  assert.strictEqual(calls.length, 1, 'switching to the active tool: no notice');
}

// ── 2. the Dimension tool's own write (a preselected line, then Dimension) ──
{
  const state = sketch();
  setupNumericInput(svg, state);
  const { calls } = heard(state);
  state.selectedShapes.add('s1');
  assert.strictEqual(startDimensionFromSelection(svg, state), true, 'the Dimension tool starts from the selected line');
  assert.strictEqual(state.currentTool, TOOL_MODES.DIMENSION, 'it set the Dimension tool itself');
  assert.deepStrictEqual(calls, [[TOOL_MODES.DIMENSION, TOOL_MODES.SELECT]], 'the Dimension tool write is heard, once');
}

// ── 3. removal, two listeners, per state ──
{
  const state = sketch();
  const other = sketch();
  const one = heard(state), two = heard(state), elsewhere = heard(other);
  state.currentTool = TOOL_MODES.ARC;
  assert.strictEqual(one.calls.length, 1); assert.strictEqual(two.calls.length, 1, 'both listeners hear');
  assert.strictEqual(elsewhere.calls.length, 0, 'another state\'s listener hears nothing');
  assert.strictEqual(one.off(), true, 'the returned function removes the listener');
  state.currentTool = TOOL_MODES.LINE;
  assert.strictEqual(one.calls.length, 1, 'a removed listener hears no more');
  assert.strictEqual(two.calls.length, 2, 'the other still hears');
}

console.log('tool-notice-1177: ok');
