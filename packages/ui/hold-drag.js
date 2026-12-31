// packages/ui/hold-drag.js — the ONE touch hold-then-drag detector for scrollable lists (TASK 1207).
// Owner's phone list rule (reference: apps/shaper/src/op-list.js, TASK 745/1106):
//   - A finger that moves out of the hold-still circle (HOLD_SLOP) BEFORE HOLD_MS yields to native browser scrolling.
//   - Held still for HOLD_MS (350 ms), the press is ARMED: from then on, `touchmove` on `el` is cancelled (passive: false)
//     so the list does not scroll. Moving out of HOLD_SLOP then LIFTS the item and drags it until release.
//   - Held STILL to LONG_PRESS_MS (#ui/long-press.js, 500 ms), `onMenu` fires instead and lifts nothing — UNLESS `onMenu`
//     returns `false` (row has no menu), in which case the press stays armed and a later move still lifts and drags.
//
// Pure timing + distance (runs in Node without DOM when `el` is omitted; only DOM interaction is the non-passive
// `touchmove` listener installed on `el` when given).
//
// API:
//   HOLD_MS = 350        (ms to hold still before arming drag)
//   HOLD_SLOP = 8        (px drift allowed while holding still; equals LONG_PRESS_SLOP)
//   createHoldDrag({ el?, delay?, slop?, menuDelay?, onArm?, onLift?, onScroll?, onMenu? }) -> hd
//     hd.start(e)        finger down (pointerId, clientX, clientY); starts arm timer (+ optional long-press menu timer)
//     hd.move(e)         -> 'ignore' | 'still' | 'scroll' | 'lift' | 'drag' | 'menu'
//     hd.end(e?)         finishes active press -> { armed, lifted, menu, scrolled, held } | null
//     hd.cancel()        disarms timers and resets active press immediately
//     hd.destroy()       cancels active press and removes the touchmove listener from `el`
//     State properties:  hd.active, hd.armed, hd.lifted, hd.menu, hd.scrolled, hd.pointerId, hd.x, hd.y, hd.downEvent

import { createLongPress, LONG_PRESS_MS, LONG_PRESS_SLOP } from './long-press.js';

export const HOLD_MS = 350;
export const HOLD_SLOP = LONG_PRESS_SLOP;

export function createHoldDrag({
  el = null,
  delay = HOLD_MS,
  slop = HOLD_SLOP,
  menuDelay = LONG_PRESS_MS,
  onArm = null,
  onLift = null,
  onScroll = null,
  onMenu = null,
} = {}) {
  let armTimer = null;

  const hd = {
    active: false,
    armed: false,
    lifted: false,
    menu: false,
    scrolled: false,
    pointerId: null,
    x: 0,
    y: 0,
    downEvent: null,
  };

  function clearArmTimer() {
    if (armTimer) {
      clearTimeout(armTimer);
      armTimer = null;
    }
  }

  const lp = createLongPress({
    delay: menuDelay,
    slop,
    onFire: (x, y, downEvent) => {
      if (!hd.active || hd.lifted) return;
      if (typeof onMenu !== 'function') return;
      const opened = onMenu(x, y, downEvent);
      if (opened !== false) {
        clearArmTimer();
        hd.menu = true;
      }
    },
  });

  function reset() {
    clearArmTimer();
    lp.cancel();
    hd.active = false;
    hd.armed = false;
    hd.lifted = false;
    hd.menu = false;
    hd.scrolled = false;
    hd.pointerId = null;
    hd.downEvent = null;
  }

  function onTouchMove(e) {
    if (hd.active && hd.armed && e.cancelable) {
      e.preventDefault();
    }
  }

  if (el && typeof el.addEventListener === 'function') {
    el.addEventListener('touchmove', onTouchMove, { passive: false });
  }

  hd.start = (e) => {
    reset();
    hd.active = true;
    hd.pointerId = e.pointerId;
    hd.x = e.clientX;
    hd.y = e.clientY;
    hd.downEvent = e;
    armTimer = setTimeout(() => {
      armTimer = null;
      if (!hd.active || hd.lifted || hd.menu) return;
      hd.armed = true;
      if (typeof onArm === 'function') onArm(hd.x, hd.y, hd.downEvent);
    }, delay);
    if (typeof onMenu === 'function') {
      lp.start(e);
    }
  };

  hd.move = (e) => {
    if (!hd.active || e.pointerId !== hd.pointerId) return 'ignore';
    if (hd.lifted) return 'drag';
    if (hd.menu) return 'menu';

    lp.move(e);
    if (Math.hypot(e.clientX - hd.x, e.clientY - hd.y) <= slop) return 'still';

    if (!hd.armed) {
      const down = hd.downEvent;
      clearArmTimer();
      lp.cancel();
      hd.active = false;
      hd.scrolled = true;
      hd.pointerId = null;
      hd.downEvent = null;
      if (typeof onScroll === 'function') onScroll(e, down);
      return 'scroll';
    }

    lp.cancel();
    hd.lifted = true;
    if (typeof onLift === 'function') onLift(e, hd.downEvent);
    return 'lift';
  };

  hd.end = (e) => {
    if (!hd.active) return null;
    if (e && e.pointerId !== undefined && e.pointerId !== hd.pointerId) return null;
    const summary = {
      armed: hd.armed,
      lifted: hd.lifted,
      menu: hd.menu,
      scrolled: hd.scrolled,
      held: hd.armed || hd.menu,
    };
    reset();
    return summary;
  };

  hd.cancel = () => {
    reset();
  };

  hd.destroy = () => {
    reset();
    if (el && typeof el.removeEventListener === 'function') {
      el.removeEventListener('touchmove', onTouchMove, { passive: false });
    }
  };

  return hd;
}
