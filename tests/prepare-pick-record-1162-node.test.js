// tests/prepare-pick-record-1162-node.test.js — TASK 1162: while an operation card is open, the picked look is on the loops IN the operation's record only.
// A `loop:<outer>` record of a frame (outer 60x60, one inner 30x30) lights ONE loop (the outer outline); the inner loop is the derived face's hole, not in the record.
// With no card open (a selection) the face (outer + hole) is drawn as before.
import assert from 'node:assert';
import { findLoops } from '#core/loop-finder.js';
import { mountPrepareView } from '../apps/shaper/src/prepare-view.js';
import { keyOf, newOperation, setOpFields } from '../apps/shaper/src/cut-plan.js';
import { PICKED } from './bits-1111.js';

const els = new Map();
const makeEl = (tag, ns) => {
  const attrs = new Map(), listeners = new Map(), children = [];
  const el = {
    tagName: String(tag).toUpperCase(), namespaceURI: ns, style: {}, innerHTML: '', children, dataset: {},
    get id() { return attrs.get('id') || ''; }, set id(v) { attrs.set('id', String(v)); els.set(String(v), el); },
    viewBox: { baseVal: { x: -60, y: -45, width: 120, height: 90 } },
    getAttribute: (k) => attrs.get(k) || null,
    setAttribute(k, v) { attrs.set(k, String(v)); if (k === 'viewBox') { const p = String(v).trim().split(/[\s,]+/).map(Number); if (p.length === 4 && p.every(Number.isFinite)) el.viewBox.baseVal = { x: p[0], y: p[1], width: p[2], height: p[3] }; } },
    hasAttribute: (k) => attrs.has(k), removeAttribute: (k) => attrs.delete(k),
    appendChild(c) { children.push(c); c.parentNode = el; return c; },
    removeChild(c) { const i = children.indexOf(c); if (i !== -1) children.splice(i, 1); c.parentNode = null; return c; },
    querySelector(sel) { if (sel.startsWith('#')) return els.get(sel.slice(1)) || null; return makeEl('g'); },
    querySelectorAll: () => [], closest: () => null,
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    addEventListener(t, f) { if (!listeners.has(t)) listeners.set(t, []); listeners.get(t).push(f); },
    removeEventListener() {}, dispatchEvent(ev) { (listeners.get(ev.type) || []).forEach((f) => f(ev)); },
    getScreenCTM: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 120, height: 90 }),
    createSVGPoint: () => ({ x: 0, y: 0, matrixTransform() { return { x: this.x, y: this.y }; } }),
    setPointerCapture() {}, hasPointerCapture: () => false, releasePointerCapture() {},
  };
  return el;
};
globalThis.document = { createElement: (t) => makeEl(t), createElementNS: (n, t) => makeEl(t, n), getElementById: (id) => els.get(id) || null, addEventListener() {}, removeEventListener() {} };

const state = {
  joints: new Map([['O0', { x: 0, y: 0 }], ['O1', { x: 60, y: 0 }], ['O2', { x: 60, y: 60 }], ['O3', { x: 0, y: 60 }], ['I0', { x: 15, y: 15 }], ['I1', { x: 45, y: 15 }], ['I2', { x: 45, y: 45 }], ['I3', { x: 15, y: 45 }]]),
  constraints: [],
  shapes: [['so1', 'O0', 'O1'], ['so2', 'O1', 'O2'], ['so3', 'O2', 'O3'], ['so4', 'O3', 'O0'], ['si1', 'I0', 'I1'], ['si2', 'I1', 'I2'], ['si3', 'I2', 'I3'], ['si4', 'I3', 'I0']].map(([id, a, b]) => ({ id, type: 'line', joints: [a, b] })),
  groups: [], profiles: [],
};
const outer = findLoops(state).find((l) => l.edges.includes('so1'));
const svgEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
let rowId = null; // the stage's tapped list row (prepare-stage.js rowId)
const view = mountPrepareView(state, svgEl, { rowOpId: () => rowId });
const subpaths = () => (svgEl.querySelector('#prepare-select-group').innerHTML.match(/M /g) || []).length;

view.setSelection([{ kind: 'loop', id: outer.id }]);
assert.strictEqual(subpaths(), 2, 'no card open: a selected loop still lights its face (outer + hole)');

for (const type of ['stock', 'exterior', 'pocket']) {
  const op = newOperation(type, [keyOf('loop', outer.id)], state);
  setOpFields(op, { ...PICKED }, state);
  view.openOp(op.id);
  assert.strictEqual(subpaths(), 1, `${type} card open with only the outer loop in its record: exactly ONE loop carries the picked look, got ${subpaths()}`);
  view.closeOp();
}
// no card open, an operation's LIST ROW tapped (rowOpId): an Outside on the outer loop whose inner loop is owned by a Pocket lights the outer loop only
{
  const inner = findLoops(state).find((l) => l.edges.includes('si1'));
  const out = newOperation('exterior', [keyOf('loop', outer.id)], state); setOpFields(out, { ...PICKED }, state);
  const pk = newOperation('pocket', [keyOf('loop', inner.id)], state); setOpFields(pk, { ...PICKED }, state);
  view.setSelection([{ kind: 'loop', id: outer.id }]);
  assert.strictEqual(subpaths(), 2, 'a plain selection (no operation shown) keeps the area look');
  rowId = out.id; view.refreshLook();
  assert.strictEqual(subpaths(), 1, "the Outside's row tapped: its record's one loop is lit, not the Pocket-owned inner loop");
  rowId = null; view.refreshLook();
  assert.strictEqual(subpaths(), 2, 'a canvas selection again: the area look');
}
console.log('prepare-pick-record-1162-node: ok');
process.exit(0);
