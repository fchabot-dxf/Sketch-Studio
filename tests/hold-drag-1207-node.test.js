// tests/hold-drag-1207-node.test.js — TASK 1207:
// Pure timing + distance unit tests for packages/ui/hold-drag.js:
//   1. Constants match Shaper op-list.js reference (HOLD_MS = 350, HOLD_SLOP = LONG_PRESS_SLOP = 8).
//   2. Move past slop before HOLD_MS -> 'scroll' (native scroll, touchmove NOT prevented, no arm/lift/menu).
//   3. Hold HOLD_MS then move past slop -> arms, touchmove IS prevented (passive: false), lifts -> 'drag', no menu.
//   4. Hold still to LONG_PRESS_MS (500) -> onMenu fires, subsequent moves return 'menu' and do NOT lift.
//   5. Hold still past LONG_PRESS_MS when onMenu returns false (no menu for row) -> stays armed, later move lifts.
//   6. Quick tap (< HOLD_MS, within slop) -> end() reports held=false, lifted=false, scrolled=false.
//   7. destroy() removes the touchmove listener and cancels timers.
import assert from 'node:assert';
import { createHoldDrag, HOLD_MS, HOLD_SLOP } from '../packages/ui/hold-drag.js';
import { LONG_PRESS_MS, LONG_PRESS_SLOP } from '../packages/ui/long-press.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pt = (x, y, pointerId = 1) => ({ pointerId, clientX: x, clientY: y });

function makeMockEl() {
  const listeners = [];
  return {
    listeners,
    addEventListener(type, fn, opts) { listeners.push({ type, fn, opts }); },
    removeEventListener(type, fn) {
      const idx = listeners.findIndex((l) => l.type === type && l.fn === fn);
      if (idx >= 0) listeners.splice(idx, 1);
    },
    fireTouchMove(cancelable = true) {
      let prevented = false;
      const ev = { type: 'touchmove', cancelable, preventDefault() { prevented = true; } };
      for (const l of listeners) if (l.type === 'touchmove') l.fn(ev);
      return prevented;
    },
  };
}

// 1. Constants
assert.strictEqual(HOLD_MS, 350, 'HOLD_MS matches op-list reference (350 ms)');
assert.strictEqual(HOLD_SLOP, LONG_PRESS_SLOP, 'HOLD_SLOP matches LONG_PRESS_SLOP (8 px)');
assert.strictEqual(LONG_PRESS_MS, 500, 'LONG_PRESS_MS is 500 ms');

// Use scaled-down timings in unit tests to stay fast while preserving exact 350/500 ordering ratios
const D_ARM = 40;
const D_MENU = 90;

// 2. Move before HOLD_MS = scroll (touchmove NOT prevented, no arm/lift/menu)
{
  const el = makeMockEl();
  const events = [];
  const hd = createHoldDrag({
    el,
    delay: D_ARM,
    menuDelay: D_MENU,
    onArm: () => events.push('arm'),
    onLift: () => events.push('lift'),
    onScroll: () => events.push('scroll'),
    onMenu: () => events.push('menu'),
  });
  assert.strictEqual(el.listeners.length, 1);
  assert.deepStrictEqual(el.listeners[0].opts, { passive: false }, 'touchmove listener is passive: false');

  hd.start(pt(100, 100));
  assert.strictEqual(el.fireTouchMove(true), false, 'touchmove NOT prevented before arm');
  assert.strictEqual(hd.move(pt(100, 104)), 'still', 'move within slop stays still');
  assert.strictEqual(hd.move(pt(100, 100 + HOLD_SLOP + 2)), 'scroll', 'move past slop before HOLD_MS -> scroll');
  assert.strictEqual(hd.active, false);
  assert.strictEqual(hd.scrolled, true);
  assert.strictEqual(el.fireTouchMove(true), false, 'touchmove NOT prevented after scroll');

  await sleep(D_MENU + 30);
  assert.deepStrictEqual(events, ['scroll'], 'only onScroll fired; arm/lift/menu never fired');
  hd.destroy();
  console.log('PASS 2: move before HOLD_MS yields to scroll');
}

// 3. Hold HOLD_MS then move = arm -> touchmove prevented -> lift -> drag (no menu)
{
  const el = makeMockEl();
  const events = [];
  const hd = createHoldDrag({
    el,
    delay: D_ARM,
    menuDelay: D_MENU,
    onArm: () => events.push('arm'),
    onLift: () => events.push('lift'),
    onScroll: () => events.push('scroll'),
    onMenu: () => events.push('menu'),
  });

  hd.start(pt(50, 50));
  await sleep(D_ARM + 20);
  assert.strictEqual(hd.armed, true, 'armed after HOLD_MS');
  assert.strictEqual(hd.lifted, false, 'not lifted yet while still');
  assert.strictEqual(el.fireTouchMove(true), true, 'touchmove prevented once armed');

  assert.strictEqual(hd.move(pt(50, 53)), 'still', 'small jitter within slop stays still');
  assert.strictEqual(hd.move(pt(50, 50 + HOLD_SLOP + 3)), 'lift', 'moving past slop after arm -> lift');
  assert.strictEqual(hd.lifted, true);
  assert.strictEqual(hd.move(pt(50, 90)), 'drag', 'subsequent move -> drag');
  assert.strictEqual(el.fireTouchMove(true), true, 'touchmove stays prevented while dragging');

  await sleep(D_MENU + 20);
  const res = hd.end(pt(50, 90));
  assert.deepStrictEqual(res, { armed: true, lifted: true, menu: false, scrolled: false, held: true });
  assert.deepStrictEqual(events, ['arm', 'lift'], 'arm then lift; menu cancelled on lift');
  assert.strictEqual(el.fireTouchMove(true), false, 'touchmove no longer prevented after end');
  hd.destroy();
  console.log('PASS 3: hold then move arms, cancels touchmove, lifts, and drags');
}

// 4. Hold still to LONG_PRESS_MS = menu opens, no lift on later move
{
  const el = makeMockEl();
  const events = [];
  const hd = createHoldDrag({
    el,
    delay: D_ARM,
    menuDelay: D_MENU,
    onArm: () => events.push('arm'),
    onLift: () => events.push('lift'),
    onMenu: () => { events.push('menu'); return true; },
  });

  hd.start(pt(20, 20));
  await sleep(D_MENU + 25);
  assert.strictEqual(hd.menu, true, 'menu fired after menuDelay');
  assert.strictEqual(hd.lifted, false, 'holding still lifts nothing');
  assert.strictEqual(hd.move(pt(20, 80)), 'menu', 'moving after menu opened returns menu and does not lift');
  assert.strictEqual(hd.lifted, false);
  const res = hd.end(pt(20, 80));
  assert.deepStrictEqual(res, { armed: true, lifted: false, menu: true, scrolled: false, held: true });
  assert.deepStrictEqual(events, ['arm', 'menu']);
  hd.destroy();
  console.log('PASS 4: hold still to menuDelay opens menu and blocks lift');
}

// 5. Hold still past menuDelay when onMenu returns false (unmerged row) -> does NOT block lift
{
  const el = makeMockEl();
  const events = [];
  const hd = createHoldDrag({
    el,
    delay: D_ARM,
    menuDelay: D_MENU,
    onArm: () => events.push('arm'),
    onLift: () => events.push('lift'),
    onMenu: () => { events.push('menu-skipped'); return false; },
  });

  hd.start(pt(30, 30));
  await sleep(D_MENU + 25);
  assert.strictEqual(hd.armed, true, 'stays armed when onMenu returns false');
  assert.strictEqual(hd.menu, false, 'menu remains false when onMenu returns false');
  assert.strictEqual(hd.move(pt(30, 60)), 'lift', 'later move still lifts and drags');
  const res = hd.end(pt(30, 60));
  assert.deepStrictEqual(res, { armed: true, lifted: true, menu: false, scrolled: false, held: true });
  assert.deepStrictEqual(events, ['arm', 'menu-skipped', 'lift']);
  hd.destroy();
  console.log('PASS 5: onMenu returning false leaves press armed and draggable');
}

// 6. Quick tap -> held=false, lifted=false, scrolled=false; destroy removes listener
{
  const el = makeMockEl();
  const hd = createHoldDrag({ el, delay: D_ARM, menuDelay: D_MENU });
  hd.start(pt(10, 10));
  const res = hd.end(pt(10, 10));
  assert.deepStrictEqual(res, { armed: false, lifted: false, menu: false, scrolled: false, held: false });
  hd.destroy();
  assert.strictEqual(el.listeners.length, 0, 'destroy removed touchmove listener');
  console.log('PASS 6: quick tap and destroy clean');
}

console.log('hold-drag-1207-node: ok');
