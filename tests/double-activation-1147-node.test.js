// tests/double-activation-1147-node.test.js — TASK 1147: the ONE double-activation detector (packages/ui/double-activation.js): two activations of one target within the
// window and the slop = ONE double, for mouse, pen and touch; a slow pair, a far pair, another target, a dragged press, a keyboard click = none; a native dblclick adds nothing.
import assert from 'node:assert';
import { bindDoubleActivation, createDoublePairer, DOUBLE_ACTIVATION_MS, DOUBLE_ACTIVATION_SLOP_PX } from '#ui/double-activation.js';

const tap = (el, x, y, pointerType = 'mouse', upAt = [x, y], detail = 1) => {
  el.dispatchEvent(Object.assign(new Event('pointerdown'), { clientX: x, clientY: y, pointerType }));
  el.dispatchEvent(Object.assign(new Event('click'), { clientX: upAt[0], clientY: upAt[1], pointerType, detail }));
};
const make = (opts = {}) => { let t = 1000; const el = new EventTarget(); const fired = []; bindDoubleActivation(el, (e) => fired.push(e), { now: () => t, ...opts }); return { el, fired, at: (ms) => { t = ms; } }; };

// the pure rule
{
  const p = createDoublePairer();
  assert.equal(p.activate({ key: 'a', x: 0, y: 0, time: 0 }), false);
  assert.equal(p.activate({ key: 'a', x: 3, y: 3, time: DOUBLE_ACTIVATION_MS }), true, 'the second activation inside the window pairs');
  assert.equal(p.activate({ key: 'a', x: 3, y: 3, time: DOUBLE_ACTIVATION_MS + 10 }), false, 'a third tap starts a new pair (a pair fires once)');
  p.reset();
  p.activate({ key: 'a', x: 0, y: 0, time: 0 });
  assert.equal(p.activate({ key: 'a', x: 0, y: 0, time: DOUBLE_ACTIVATION_MS + 1 }), false, 'a slow pair is none');
  p.activate({ key: 'a', x: 0, y: 0, time: 0 });
  assert.equal(p.activate({ key: 'a', x: DOUBLE_ACTIVATION_SLOP_PX + 1, y: 0, time: 10 }), false, 'a far pair is none');
  p.activate({ key: 'a', x: 0, y: 0, time: 0 });
  assert.equal(p.activate({ key: 'b', x: 0, y: 0, time: 10 }), false, 'another target is none');
}
// the binding, per pointer type
for (const type of ['mouse', 'pen', 'touch']) {
  const { el, fired, at } = make();
  tap(el, 10, 10, type); at(1200); tap(el, 14, 12, type);
  assert.equal(fired.length, 1, `${type}: two taps = one double`);
  el.dispatchEvent(new Event('dblclick')); // the browser's own dblclick after the two clicks (desktop): nothing listens, so it cannot double-fire
  assert.equal(fired.length, 1, `${type}: a native dblclick after two clicks does not fire it twice`);
  at(1300); tap(el, 10, 10, type);
  assert.equal(fired.length, 1, `${type}: a third tap is not a second double`);
}
{ const { el, fired, at } = make(); tap(el, 10, 10); at(1000 + DOUBLE_ACTIVATION_MS + 50); tap(el, 10, 10); assert.equal(fired.length, 0, 'a slow pair is none'); }
{ const { el, fired, at } = make(); tap(el, 10, 10); at(1100); tap(el, 10 + DOUBLE_ACTIVATION_SLOP_PX + 5, 10); assert.equal(fired.length, 0, 'a far pair is none'); }
{ const { el, fired, at } = make(); tap(el, 10, 10); at(1100); tap(el, 10, 10, 'mouse', [200, 10]); assert.equal(fired.length, 0, 'a press that dragged is not a tap'); }
{ const { el, fired } = make(); el.dispatchEvent(new Event('click')); el.dispatchEvent(new Event('click')); assert.equal(fired.length, 0, 'a keyboard click (no press) is none'); }
// the target is the key, not the element: a list re-renders its rows between the two taps
{ let t = 1000; const a = new EventTarget(), b = new EventTarget(), fired = []; const now = () => t;
  bindDoubleActivation(a, () => fired.push('a'), { key: 'row1', now }); bindDoubleActivation(b, () => fired.push('b'), { key: 'row1', now });
  tap(a, 5, 5); t = 1100; tap(b, 5, 5);
  assert.deepEqual(fired, ['b'], 'the same key on a new element (a re-rendered row) pairs'); }
{ let t = 1000; const a = new EventTarget(), b = new EventTarget(), fired = []; const now = () => t;
  bindDoubleActivation(a, () => fired.push('a'), { key: 'row1', now }); bindDoubleActivation(b, () => fired.push('b'), { key: 'row2', now });
  tap(a, 5, 5); t = 1100; tap(b, 5, 5);
  assert.deepEqual(fired, [], 'two different rows do not pair'); }
console.log('double-activation-1147-node: ok');
