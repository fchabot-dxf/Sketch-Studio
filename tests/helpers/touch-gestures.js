// tests/helpers/touch-gestures.js — TASK 1064: THE finger gestures of the live tests (tap, double tap, long press, drag), sent through CDP
// Input.dispatchTouchEvent so that a stalled test process cannot change which gesture the app sees.
//
// WHY: the app classifies a finger by the time between the events AS THEY REACH THE PAGE (page timers and Date.now(), not event.timeStamp). The
// tests used to build a tap as touchStart, a node sleep of 35-70 ms, touchEnd: on a loaded PC the test process stalls between the two, the lift
// reaches the page late and the tap is a long press (boundary-810, task 1061), or a double tap's second press comes after the pairing window
// (dim-box-outside-press-723: "[touch] the box on label 0").
//
// THE WINDOWS a finger gesture falls in (the app's own constants; the ones exported are imported below, so this file follows them):
//   cursor-tooltip.js LONG_PRESS_MS 450, TOUCH_SLOP_PX 10      a touch on a [data-hint] element held 450 ms within 10 px shows the hint and SWALLOWS the click
//   long-press.js LONG_PRESS_MS 500, LONG_PRESS_SLOP 8         a canvas finger held 500 ms within 8 px is a long press (the context menu); input-manager.js also
//                                                              holds a finger's press back until it lifts, leaves the 8 px circle or 500 ms pass (TASK 1030)
//   selection-tools.js DOUBLE_CLICK_MS 500, DOUBLE_TAP_SLOP_PX 22   two presses on the same label / shape body within 500 ms and 22 px: a double tap
//   dimension-tool.js 400 ms                                   two presses on the same dimension label within 400 ms (the Dimension tool's value edit)
//   bezier-tool.js TIME.DOUBLE_CLICK 300 ms                    a second press on the last anchor within 300 ms ends the pen
//   hold-then-drag targets (a hold of at least): design-info-panel.js DRAG_HOLD_MS 250 (a sketch name), tool-ribbon.js HOLD_MS 300 (a grip),
//                                                apps/shaper/src/op-list.js HOLD_MS 350 (an operation row)
// So each gesture is sent as:
//   tap        touchStart + touchEnd in ONE tick (both CDP commands written before this process can be descheduled): the page gets the lift right
//              after the press, far inside every hold window; their timestamps carry the tap's nominal hold (holdMs) for the browser's own gesture detector.
//   doubleTap  both taps (4 events) in ONE tick: the second press reaches the page at once, inside every pairing window (300 / 400 / 500 ms);
//              the timestamps carry the nominal hold and gap.
//   longPress  touchStart, then the hold (a node sleep of holdMs, which must pass every long-press window), then touchEnd: a stall only makes the
//              hold longer, it stays a long press.
//   drag       touchStart and the first moves up to the one that leaves the largest slop circle (TOUCH_SLOP_PX) in ONE tick (a stall after the press
//              cannot make it a long press), then the rest of the moves paced by stepMs (a stall there is a finger that pauses mid-drag: still a
//              drag), then touchEnd. With holdMs (a hold-then-drag on purpose: a grip, an operation row, a sketch name) the press is held first.
// Every event carries an explicit timestamp, increasing within each helper (CDP `timestamp`, seconds since the epoch).
import { LONG_PRESS_MS as TIP_LONG_PRESS_MS, TOUCH_SLOP_PX } from '#ui/cursor-tooltip.js';
import { LONG_PRESS_MS as HOLD_LONG_PRESS_MS, LONG_PRESS_SLOP } from '#ui/long-press.js';
import { sleep } from './cdp-browser.js';

/** The shortest hold that is a long press everywhere (the tooltip's and the canvas long press's windows). */
export const LONG_PRESS_WINDOW_MS = Math.max(TIP_LONG_PRESS_MS, HOLD_LONG_PRESS_MS);
/** A finger farther than this from its press has left every hold-still circle. */
export const GESTURE_SLOP_PX = Math.max(TOUCH_SLOP_PX, LONG_PRESS_SLOP);

/**
 * The finger gestures of one CDP page session.
 * @param {(method: string, params?: object) => Promise<any>} send  cdp-browser.js send (writes the command synchronously, resolves on the reply)
 * @param {{ id?: number, radius?: number, round?: boolean }} [opts]  the touch point's id and radiusX / radiusY; round: Math.round the coordinates
 */
export function touchGestures(send, { id = 1, radius = 1, round = false } = {}) {
  let last = 0; // ms: the timestamp of the last event this helper sent (each new one is later)
  // a point's own integer id is its finger (a two-finger test); any other `id` on a point (a shape id a test read with it) is not a touch id
  const point = (p) => ({ x: round ? Math.round(p.x) : p.x, y: round ? Math.round(p.y) : p.y, id: Number.isInteger(p.id) ? p.id : id, radiusX: radius, radiusY: radius, force: 1 });
  // cdp-browser.js send resolves with the reply's result: none means the browser refused the command (it dispatched nothing): that is an error here
  const dispatch = async (type, pts, at) => {
    last = Math.max(at, last + 1);
    const r = await send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(point), timestamp: last / 1000 });
    if (r === undefined) throw new Error(`touch-gestures: the browser refused Input.dispatchTouchEvent ${type} ${JSON.stringify(pts.map(point))}`);
    return r;
  };
  // ONE tick: every event of `events` ([type, points, ms offset]) is written before the first reply is awaited; the last one is stamped now
  const burst = (events) => {
    const t0 = Date.now() - events[events.length - 1][2];
    return Promise.all(events.map(([type, pts, at]) => dispatch(type, pts, t0 + at)));
  };

  /** A finger tap at p (lift with the press). holdMs: the nominal press-to-lift time in the events' timestamps. */
  const tap = (p, holdMs = 40) => {
    if (!(holdMs < 250)) throw new Error(`touch-gestures: a tap of ${holdMs} ms is not a tap (the hold-then-drag windows start at 250 ms)`);
    return burst([['touchStart', [p], 0], ['touchEnd', [], holdMs]]);
  };

  /** Two taps, at p and at `second` (default p), in one tick. holdMs: each press; gapMs: the first lift to the second press. */
  const doubleTap = (p, { holdMs = 40, gapMs = 90, second = p } = {}) => burst([
    ['touchStart', [p], 0], ['touchEnd', [], holdMs], ['touchStart', [second], holdMs + gapMs], ['touchEnd', [], 2 * holdMs + gapMs]]);

  /** A finger held at p for holdMs (past every long-press window), then lifted. midHold: runs halfway through the hold; whileHeld: runs after the
   *  hold, before the lift (reads a menu the hold opened); longPress resolves to what whileHeld returned. */
  const longPress = async (p, { holdMs = 750, midHold = null, whileHeld = null } = {}) => {
    if (!(holdMs > LONG_PRESS_WINDOW_MS)) throw new Error(`touch-gestures: a long press of ${holdMs} ms is inside the ${LONG_PRESS_WINDOW_MS} ms long-press window`);
    await dispatch('touchStart', [p], Date.now());
    if (midHold) { await sleep(holdMs / 2); await midHold(); await sleep(holdMs / 2); } else await sleep(holdMs);
    const held = whileHeld ? await whileHeld() : undefined;
    await dispatch('touchEnd', [], Date.now());
    return held;
  };

  /**
   * A one-finger drag from a: through `path` (the move points), or `steps` even steps to b. pressMs: press to first move, stepMs: between moves
   * (both in the timestamps; the paced moves also wait stepMs). holdMs > 0: the press is held that long first (a hold-then-drag). endMs: the finger
   * rests that long on the last point before the lift. onStep(p, i): awaited after each paced move (for the burst, once, after its last move).
   * beforeLift: awaited with the finger still down at the end (a screenshot of the live readout). lift: false leaves the finger down (the caller
   * reads the page, then calls lift()).
   */
  const drag = async (a, b, { steps = 8, path = null, pressMs = 40, stepMs = 30, holdMs = 0, endMs = 0, onStep = null, beforeLift = null, lift: up = true } = {}) => {
    const moves = path || Array.from({ length: steps }, (_, k) => ({ x: a.x + (b.x - a.x) * (k + 1) / steps, y: a.y + (b.y - a.y) * (k + 1) / steps }));
    let i = 0;
    if (holdMs > 0) {
      await dispatch('touchStart', [a], Date.now());
      await sleep(holdMs);
    } else {
      // the press and its moves until the finger is past the slop circles, in one tick
      const n = Math.max(1, moves.findIndex((m) => Math.hypot(m.x - a.x, m.y - a.y) > GESTURE_SLOP_PX) + 1 || moves.length);
      await burst([['touchStart', [a], 0], ...moves.slice(0, n).map((m, k) => ['touchMove', [m], pressMs + k * stepMs])]);
      i = n;
      await sleep(stepMs);
      if (onStep) await onStep(moves[n - 1], n - 1);
    }
    for (; i < moves.length; i++) {
      await dispatch('touchMove', [moves[i]], Date.now());
      await sleep(stepMs);
      if (onStep) await onStep(moves[i], i);
    }
    if (endMs) await sleep(endMs);
    if (beforeLift) await beforeLift();
    if (up) await lift();
  };

  /** Lifts the finger a drag({ lift: false }) left down. */
  const lift = () => dispatch('touchEnd', [], Date.now());

  return { tap, doubleTap, longPress, drag, lift };
}
