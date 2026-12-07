// packages/ui/double-activation.js — the ONE double-activation detector for controls (task 1147). iOS WebKit sends no reliable `dblclick` for a
// double tap (the double tap is its zoom gesture), so no control listens for `dblclick`: this pairs two ACTIVATIONS (a `click` that follows a
// press that did not drag) on the same target within DOUBLE_ACTIVATION_MS and DOUBLE_ACTIVATION_SLOP_PX of each other, for mouse, pen and touch alike.
// A native `dblclick` is never listened to, so it cannot fire a second time. The pair is remembered here, not on the element, because a
// list re-renders its rows on the first click (the second click lands on a NEW element: the caller's `key` names the target across that).
//   bindDoubleActivation(el, (clickEvent) => ..., { key })     key: what the target is (default: the element itself)
// The canvas's own pairing (input-handlers/selection-tools.js) is press-based on the same 500 ms, 22 px numbers.

export const DOUBLE_ACTIVATION_MS = 500;     // the app's one pairing window (selection-tools.js DOUBLE_CLICK_MS)
export const DOUBLE_ACTIVATION_SLOP_PX = 22; // a finger's two taps land apart (selection-tools.js DOUBLE_TAP_SLOP_PX); also the drift a press may have and stay a tap

/** The pairing rule, pure (tests): `pairer.activate({ key, x, y, time })` is true on the SECOND activation of a pair (then forgets it); `pairer.reset()`. */
export function createDoublePairer({ ms = DOUBLE_ACTIVATION_MS, slop = DOUBLE_ACTIVATION_SLOP_PX } = {}) {
  let last = null;
  return {
    activate({ key, x, y, time }) {
      const prev = last;
      if (prev && prev.key === key && time - prev.time <= ms && Math.hypot(x - prev.x, y - prev.y) <= slop) { last = null; return true; }
      last = { key, x, y, time };
      return false;
    },
    reset() { last = null; },
  };
}

const pairer = createDoublePairer();

export function bindDoubleActivation(el, onDouble, { key = el, now = () => Date.now() } = {}) {
  // The presses that no click has answered yet, oldest first: a browser may hold the first tap's click back (waiting to see whether a second tap follows),
  // so both presses can arrive before either click. A press older than twice the window never gets its click (a drag that ended elsewhere).
  const downs = [];
  el.addEventListener('pointerdown', (e) => {
    const t = now();
    while (downs.length && t - downs[0].time > 2 * DOUBLE_ACTIVATION_MS) downs.shift();
    downs.push({ x: e.clientX, y: e.clientY, time: t });
  });
  el.addEventListener('click', (e) => {
    const p = downs.shift();
    if (!p) { pairer.reset(); return; } // no press before it: a keyboard-made click, not a tap
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > DOUBLE_ACTIVATION_SLOP_PX) { pairer.reset(); return; } // a press that dragged (a pan, an orbit) is not an activation
    if (pairer.activate({ key, x: e.clientX, y: e.clientY, time: now() })) onDouble(e);
  });
}
