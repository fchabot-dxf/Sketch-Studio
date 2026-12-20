// packages/ui/input-handlers/fillet-tool.js — Corner Fillet Tool (Fusion-style pick)
// Flow: click line 1 (it highlights) -> click line 2 -> an inline radius input opens, pre-filled with the
// remembered radius, with a LIVE PREVIEW of the arc as you type. Enter applies (with the driving radius
// dimension); Esc cancels and leaves no change and no undo step. Clicking directly on a corner is a shortcut
// into the SAME input-first flow (one behaviour, not two).
// Preview at every step goes through ONE renderer, renderFilletOverlay: corner hover, line-2 hover, typing, dragging.
// TASK 646: while the radius input is open a round HANDLE sits on the preview arc's midpoint; dragging it (mouse or finger) sets the
// radius live through the SAME state as typing (_input.radius, written into the box). The preview also shows the two curves as they WILL
// BE: the trimmed part ghosted, and a line the fillet must EXTEND past its far end dashed in the --sk-warning colour. The green check
// button (done-button.js, declared in input-manager DONE_ACTIONS) applies the fillet through commitFilletInput, the function Enter runs.
// The view (wheel, middle drag, two fingers) may move while a fillet is in progress: the box, the preview and the handle follow the corner
// (ONE panzoom:viewportChanged listener); a press on empty canvas abandons the open input only when it is a CLICK (released in place,
// view unmoved), so a pan or pinch that starts on empty canvas keeps the fillet and the typed / dragged radius.
// Connects UI input with #core/fillet.js.

import { screenToWorld, worldToScreen } from '#ui/coords.js';
import { snapBoostFor } from '#ui/snap-detection.js';
import {
  findCornerAtPoint, findCornerAtJoint, findFilletShapeAtPoint, findCornerBetweenLines, cornerFilletGeometry, applyFillet,
  diagnoseNoFillet, T_JUNCTION_MESSAGE, defaultFilletRadius, parseFilletRadius, evaluateFilletRadius
} from '#core/fillet.js';
import { SNAP, TOOL_MODES } from '#core/constants.js';
import { dragArrowSvg, dragArrowHit, dragArrowDirection } from '#ui/drag-arrow-handle.js';
import { arcSweepInfo } from '#core/geometry.js';
import { activeSketchPick, otherSketchPick } from '#core/sketch-model.js'; // TASK 577: a locked / hidden sketch is not filleted; TASK 657: only the active sketch is
import { docUnit } from '#core/settings-manager.js';
import { resolveCanvasSvg, setCanvasCursor } from '#ui/cursor-manager.js';
import { formatConstraintValue, formatLenLabel } from '#ui/svg-renderer.js';
import { showNotification } from '#ui/notification-manager.js';
import { warnOtherSketch } from '#ui/input-handlers/active-sketch-warning.js'; // TASK 660: a press on another sketch's curve warns
import { ensureNumericInputStyles, handleBoxUndoKey, placeAnchoredBox, attachExternalCompletion, boxRefusal } from '#ui/numeric-input-manager.js';
import { applyLiveAssign } from '#ui/input-handlers/base-tool.js';
import { matchesShortcut } from '#ui/shortcuts.js'; // TASK 727: the keys are declared there

const OVERLAY_ID = 'fillet-tool-overlay';
const INPUT_ID = 'fillet-radius-input';

let _ctx = null;
let _state = null;
let hoverCorner = null;
let currentRadius = null; // WORLD mm (1 unit = 1 mm); null until first setup. Survives tool switches.
let _radiusUnit = null;   // doc unit the default was seeded for; a unit change re-seeds it
let _pick = null;         // { line1, at } once the first line is picked (at = the world point it was picked at)
let _input = null;        // { el, corners, radius, ... } while the radius input is open; radius = the ONE radius, typed or dragged
let _hover = null;        // the pending corner whose drag handle is currently hovered (or null)
let _drag = null;         // { pointerId, corner, grab } while a handle is dragged
let _press = null;        // a press on empty canvas while the input is open: a click abandons it on release, a pan / pinch does not
let _viewListening = false;
let _committing = false;  // commitFilletInput is saving its own history step
const PRESS_SLOP_PX = 6;

const fmtRadiusLabel = (mm) => formatConstraintValue({ isRadius: true, value: mm });

function getScale(svg, viewState) {
  if (viewState && typeof viewState.scale === 'number') return viewState.scale;
  if (svg && svg.getBoundingClientRect && svg.viewBox && svg.viewBox.baseVal && svg.viewBox.baseVal.width > 0) {
    const rect = svg.getBoundingClientRect();
    if (rect.width > 0) return rect.width / svg.viewBox.baseVal.width;
  }
  return 1;
}

function ensureRadius() {
  if (currentRadius == null) { currentRadius = defaultFilletRadius(docUnit()); _radiusUnit = docUnit(); }
}

export function setupFilletTool(ctx, state) {
  _ctx = ctx || _ctx;
  _state = state || _state;
  hoverCorner = null;
  if (!_state || _state.currentTool === TOOL_MODES.FILLET) setCanvasCursor(_ctx, 'crosshair');

  // Runs on EVERY activation: only seed the default the first time / when the doc unit changes, so the
  // "last value used" survives tool switches for the session.
  const unit = docUnit();
  if (currentRadius == null || _radiusUnit !== unit) {
    currentRadius = defaultFilletRadius(unit);
    _radiusUnit = unit;
  }
}

export function resetFilletState() {
  hoverCorner = null;
  cancelAll();
  setCanvasCursor(_ctx, '');
}

export function setFilletRadius(val) {
  const num = Number(val);
  if (!isNaN(num) && num > 0) currentRadius = num;
}

/** TASK 1180: the remembered radius (WORLD mm) the next fillet's box opens with: the value setFilletRadius writes (read by the ESP Panel's Radius field). */
export function filletRadius() {
  ensureRadius();
  return currentRadius;
}

// ---- pick / hover -------------------------------------------------------------------------------------------

// The pick filter (task 577, 659): the shared active-sketch rule (#core/sketch-model.js activeSketchPick). A curve of another sketch is not a pick at all
// (as empty canvas: no hover, no pick, no message). The search itself skips them, so one never shadows an active curve. A corner needs both of its curves.
const lineOf = (line, state) => (line && activeSketchPick(state, line) ? line : null);
const curveAt = (state, world, thresh) => findFilletShapeAtPoint(state, world, thresh, (s) => activeSketchPick(state, s));
// the curve of ANOTHER visible, unlocked sketch under a press (task 660): only searched when no active curve is within reach
const otherCurveAt = (state, world, thresh) => findFilletShapeAtPoint(state, world, thresh, (s) => otherSketchPick(state, s));
function cornerOf(corner, state) { return corner && lineOf(corner.lineA.shape, state) && lineOf(corner.lineB.shape, state) ? corner : null; }

function sameCorner(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.cornerJointId && b.cluster) return b.cluster.has(a.cornerJointId);
  return !!(a.cornerPt && b.cornerPt && Math.hypot(a.cornerPt.x - b.cornerPt.x, a.cornerPt.y - b.cornerPt.y) < 1e-6);
}

export function handleFilletPointerMove(e, ctx, state, viewState) {
  _ctx = ctx || _ctx;
  _state = state || _state;
  const svg = resolveCanvasSvg(ctx);
  if (!svg) return;
  if (_input) { // the overlay follows the typed / dragged value while the input is open
    if (_drag && _drag.pointerId === e.pointerId) dragHandleTo(svg, e);
    else if (_press && _press.pointerId === e.pointerId && Math.hypot(e.clientX - _press.x, e.clientY - _press.y) > PRESS_SLOP_PX) _press.moved = true;
    else if (e.pointerType !== 'touch') {
      const hitH = overHandle(svg, e);
      const nextHover = hitH ? hitH.corner : null;
      setCanvasCursor(svg, nextHover ? 'pointer' : 'crosshair');
      const scale = getScale(svg, viewState);
      const world = screenToWorld(svg, e.clientX, e.clientY);
      const thresh = SNAP.JOINT_PX / scale;
      let nextHoverCorner = null;
      if (!nextHover) {
        if (_pick) {
          const line2 = curveAt(state, world, thresh);
          const cand = line2 ? cornerOf(findCornerBetweenLines(state, _pick.line1, line2, [_pick.at, world]), state) : null;
          if (cand && !_input.corners.some((c) => sameCorner(c, cand))) nextHoverCorner = cand;
        } else {
          const cand = cornerOf(findCornerAtPoint(state, world, thresh, (c) => !!lineOf(c, state)), state);
          if (cand && !_input.corners.some((c) => sameCorner(c, cand))) nextHoverCorner = cand;
        }
      }
      const hoverChanged = nextHover !== _hover || !!nextHoverCorner !== !!hoverCorner || (nextHoverCorner && hoverCorner && !sameCorner(nextHoverCorner, hoverCorner));
      if (hoverChanged) { _hover = nextHover; hoverCorner = nextHoverCorner; refreshPreview(); }
    }
    return;
  }
  ensureRadius();
  const scale = getScale(svg, viewState);
  const world = screenToWorld(svg, e.clientX, e.clientY);
  const thresh = SNAP.JOINT_PX / scale;

  if (_pick) {
    // line 1 is picked: preview the arc for the candidate line 2 under the cursor
    const line2 = curveAt(state, world, thresh);
    hoverCorner = line2 ? cornerOf(findCornerBetweenLines(state, _pick.line1, line2, [_pick.at, world]), state) : null;
    renderFilletOverlay(svg, hoverCorner, viewState, { highlight: [_pick.line1] });
    return;
  }
  hoverCorner = cornerOf(findCornerAtPoint(state, world, thresh, (c) => !!lineOf(c, state)), state);
  renderFilletOverlay(svg, hoverCorner, viewState);
}

export function handleFilletPointerDown(e, ctx, state, viewState) {
  if (e.button !== 0) return false;
  const svg = resolveCanvasSvg(ctx);
  if (!svg) return false;
  _ctx = ctx || _ctx;
  _state = state || _state;
  ensureRadius();
  if (_input) {
    // the handle starts a drag; anything else is a press whose meaning (add corner, line-1/2 pick, or empty = abandon; pan / pinch = keep) is known on release
    const hitH = overHandle(svg, e);
    if (hitH) {
      const w = screenToWorld(svg, e.clientX, e.clientY);
      _drag = { pointerId: e.pointerId, corner: hitH.corner, grab: { x: hitH.point.x - w.x, y: hitH.point.y - w.y } };
      refreshPreview(); // the arrow draws darker while dragged
    } else _press = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, moved: false, svg, state, viewState };
    return true;
  }
  return pressAt(svg, state, viewState, e.clientX, e.clientY);
}

function refocusInput() {
  if (!_input || !_input.el) return;
  const el = _input.el;
  const focusIt = () => { if (_input && _input.el === el) { el.focus(); el.select(); } };
  focusIt();
  setTimeout(focusIt, 0);
}

function addPendingCorner(corner) {
  _pick = null;
  hoverCorner = null;
  if (!_input.corners.some((c) => sameCorner(c, corner))) {
    _input.corners.push(corner);
  }
  refreshPreview();
  refocusInput();
}

// A click on the canvas while the radius box is open either adds another corner to the pending fillet (Fusion session)
// or abandons the box when the user clicked empty canvas.
function pickWhileInputOpen(svg, state, viewState, clientX, clientY) {
  const scale = getScale(svg, viewState);
  const world = screenToWorld(svg, clientX, clientY);
  const thresh = SNAP.JOINT_PX / scale;

  if (_pick) {
    const line2 = curveAt(state, world, thresh);
    if (!line2) {
      if (warnOtherSketch(state, 'Fillet', otherCurveAt(state, world, thresh))) { refocusInput(); return; }
      _pick = null; hoverCorner = null; refreshPreview(); refocusInput(); return;
    }
    if (line2.id === _pick.line1.id) { _pick = null; hoverCorner = null; refreshPreview(); refocusInput(); return; }
    const corner = cornerOf(findCornerBetweenLines(state, _pick.line1, line2, [_pick.at, world]), state);
    if (!corner) { showNotification('Curves must meet at a corner to fillet', 'warning'); refocusInput(); return; }
    addPendingCorner(corner);
    return;
  }

  const hit = cornerOf(findCornerAtPoint(state, world, thresh, (c) => !!lineOf(c, state)), state);
  if (hit) { addPendingCorner(hit); return; }

  const why = diagnoseNoFillet(state, world, thresh, (s) => !!lineOf(s, state));
  if (why === T_JUNCTION_MESSAGE) { showNotification(why, 'warning'); refocusInput(); return; }

  const line1 = curveAt(state, world, thresh);
  if (line1) {
    _pick = { line1, at: world };
    hoverCorner = null;
    refreshPreview();
    refocusInput();
    return;
  }
  if (warnOtherSketch(state, 'Fillet', otherCurveAt(state, world, thresh))) { refocusInput(); return; }
  if (why) { showNotification(why, 'warning'); refocusInput(); return; }
  // TASK 1028 (B-19): a click on empty canvas COMMITS the pending fillet with the box's radius, as a click commits a drawing tool's box (it used to cancel it and
  // lose the typed radius). A radius the box refuses keeps it open with its hint; Esc is the one way to cancel.
  commitFilletInput();
  refocusInput();
}

// A fresh click at a client point: pick line 1 / line 2, or a corner (opens the radius input).
function pressAt(svg, state, viewState, clientX, clientY) {
  const scale = getScale(svg, viewState);
  const world = screenToWorld(svg, clientX, clientY);
  const thresh = SNAP.JOINT_PX / scale;

  if (_pick) {
    const line2 = curveAt(state, world, thresh);
    if (!line2) { warnOtherSketch(state, 'Fillet', otherCurveAt(state, world, thresh)); return true; } // empty space (or another sketch's curve, with the warning): keep waiting for line 2 (Esc cancels)
    if (line2.id === _pick.line1.id) { cancelAll(); return true; } // click line 1 again: un-pick
    const corner = cornerOf(findCornerBetweenLines(state, _pick.line1, line2, [_pick.at, world]), state); // two curves meeting twice: the corner nearest the picks
    if (!corner) { showNotification('Curves must meet at a corner to fillet', 'warning'); return true; }
    openInput(svg, state, viewState, corner);
    return true;
  }

  // shortcut: a click on a corner opens the same input-first flow directly
  const hit = cornerOf(findCornerAtPoint(state, world, thresh, (c) => !!lineOf(c, state)), state);
  if (hit) { openInput(svg, state, viewState, hit); return true; }

  // a tap on a T-junction joint (three or more curves) is no corner and must not silently pick one of them: say to pick the two curves, start nothing (task 655)
  const why = diagnoseNoFillet(state, world, thresh, (s) => !!lineOf(s, state)); // a locked / hidden sketch's corner: nothing to say (task 649)
  if (why === T_JUNCTION_MESSAGE) { showNotification(why, 'warning'); return true; }

  const line1 = curveAt(state, world, thresh);
  if (line1) {
    _pick = { line1, at: world };
    ensureViewListener();
    renderFilletOverlay(svg, null, viewState, { highlight: [line1] });
    return true;
  }
  if (warnOtherSketch(state, 'Fillet', otherCurveAt(state, world, thresh))) return true;
  if (why) showNotification(why, 'warning');
  return false;
}

export function handleFilletPointerUp(e) {
  if (_drag && e && _drag.pointerId === e.pointerId) { // releasing the handle keeps the input open; Enter (or the check) applies
    _drag = null;
    if (_input) { refreshPreview(); refocusInput(); }
    return;
  }
  if (_press && e && _press.pointerId === e.pointerId) {
    const p = _press; _press = null;
    if (!p.moved && _input) pickWhileInputOpen(p.svg, p.state, p.viewState, e.clientX, e.clientY);
  }
}

export function handleFilletKeyDown(e, svg, state) {
  if (matchesShortcut(e, 'fillet.radius')) {
    const unit = docUnit();
    const input = prompt('Enter Fillet Radius (' + unit + '):', formatLenLabel(currentRadius));
    if (input !== null) {
      const val = parseFilletRadius(input, unit, state); // world mm; a typed unit suffix or formula resolves in state
      if (val != null) {
        setFilletRadius(val); // TASK 878: the radius just typed: no message
        if (hoverCorner) {
          const sEl = resolveCanvasSvg(_ctx);
          renderFilletOverlay(sEl, hoverCorner, state.view);
        }
      }
    }
    return true;
  }
  return false;
}

// ---- radius input (input BEFORE apply) ------------------------------------------------------------------------

function openInput(svg, state, viewState, corner) {
  ensureNumericInputStyles();
  cancelInput();
  _pick = null;
  hoverCorner = null;
  const el = document.createElement('input');
  el.id = INPUT_ID;
  el.type = 'text';
  el.className = 'dim-input';
  el.setAttribute('aria-label', 'Fillet radius');
  el.setAttribute('aria-invalid', 'false');
  const defaultValue = formatLenLabel(currentRadius);
  el.value = defaultValue;
  el.style.position = 'fixed';
  el.style.width = '90px';
  document.body.appendChild(el);
  // a history change (Undo / Redo) ends the fillet in progress; the corner it was on may be gone
  const unsubHistory = typeof state.addHistoryListener === 'function' ? state.addHistoryListener(() => { if (!_committing) cancelAll(); }) : null;
  _input = { el, corners: [corner], radius: currentRadius, expression: null, name: null, assign: null, invalid: false, svg, state, viewState, unsubHistory, completion: null };
  ensureViewListener();

  const applyInputValue = () => {
    const r = evaluateFilletRadius(state, el.value, docUnit());
    if (r.ok) {
      _input.radius = r.v;
      _input.expression = r.expression;
      _input.name = r.name || null;
      _input.assign = r.assign || null;
      _input.invalid = false;
    } else {
      _input.expression = null;
      _input.name = null;
      _input.assign = null;
      _input.invalid = true;
    }
    if (_input.completion) _input.completion.refuse(_input.invalid ? boxRefusal(el.value, 'length', { state }) : '');   // TASK 1028 (B-18): why, under the box (sets aria-invalid)
    refreshPreview();
  };
  _input.completion = attachExternalCompletion(el, state, () => { applyInputValue(); });
  el.addEventListener('input', () => { applyInputValue(); if (_input && _input.completion) _input.completion.update(); });
  el.addEventListener('keydown', (ev) => {
    ev.stopPropagation(); // typing must never reach the canvas shortcuts (Delete, F, R, ...)
    if (_input && _input.completion && _input.completion.handleKey(ev)) { ev.stopImmediatePropagation(); return; }
    if (handleBoxUndoKey(ev, el, defaultValue, () => { applyInputValue(); if (_input && _input.completion) _input.completion.close(); })) return;
    if (ev.key === 'Enter') { ev.preventDefault(); commitFilletInput(); }
    else if (ev.key === 'Escape') { ev.preventDefault(); window.dispatchEvent(new CustomEvent('liveDimensionCancelled')); }   // the canvas Esc (handleEscape) cancels and leaves the tool: ONE Esc
  });
  refreshPreview();
  syncRadiusBox(); // after the preview: the box keeps off the drag arrow it draws
  // The click that opened the input is still in flight: its pointerup/click would take focus back to the canvas.
  // Focus now AND again once that gesture has finished.
  const focusIt = () => { if (_input && _input.el === el) { el.focus(); el.select(); } };
  focusIt();
  window.addEventListener('pointerup', () => setTimeout(focusIt, 0), { once: true, capture: true });
  setTimeout(focusIt, 60);
}

const syncRadiusBox = () => {
  const { el, corners, svg } = _input || {};
  const corner = corners && corners[0];
  if (el && corner && svg) placeAnchoredBox({ el, svg, world: corner.cornerPt, obstacles: document.querySelector('#fillet-tool-overlay .fillet-handle') });
};

function refreshPreview() {
  if (!_input) return;
  renderFilletOverlay(_input.svg, _input.corners, _input.viewState, {
    radius: _input.invalid ? null : _input.radius,
    handle: !_input.invalid,
    hoverCorner: !_input.invalid && hoverCorner && !_input.corners.some((c) => sameCorner(c, hoverCorner)) ? hoverCorner : null,
    highlight: _pick ? [_pick.line1] : []
  });
}

// ---- the radius handle ------------------------------------------------------------------------------------------

// the point the handle sits on: the midpoint of the preview arc at the current radius (null while that radius has no fillet)
function arcMidpoint(geom) {
  if (!geom || !geom.valid) return null;
  const { tA, tB, centerPt: O, radius } = geom;
  let mx = (tA.x - O.x) + (tB.x - O.x), my = (tA.y - O.y) + (tB.y - O.y);
  let m = Math.hypot(mx, my);
  if (m < 1e-9) { mx = -(tA.y - O.y); my = tA.x - O.x; m = Math.hypot(mx, my); } // a half circle: the normal of its chord
  return { x: O.x + radius * mx / m, y: O.y + radius * my / m };
}

// the handle is the shared drag arrow: any pending corner's handle can be dragged within the arrow's reach
function overHandle(svg, e) {
  if (!_input || _input.invalid) return null;
  const isTouch = e.pointerType === 'touch', boost = snapBoostFor(isTouch);
  for (const corner of _input.corners) {
    const h = arcMidpoint(cornerFilletGeometry(corner, _input.radius));
    if (h && dragArrowHit({ x: e.clientX, y: e.clientY }, worldToScreen(svg, h), isTouch, boost)) {
      return { corner, point: h };
    }
  }
  return null;
}

// The radius whose preview arc midpoint lies nearest the world point q. The midpoints of the fillets of all radii form the corner's
// locus (the bisector for two lines, a curve for a line and an arc): the radii are sampled on a log scale, then the best bracket
// is refined by golden section; a radius with no fillet is skipped. No grid or snap: radius drags have none in this app.
function radiusNearest(corner, q) {
  const dist = (r) => { const m = arcMidpoint(cornerFilletGeometry(corner, r)); return m ? Math.hypot(m.x - q.x, m.y - q.y) : Infinity; };
  const LO = 0.1, HI = 1e5, N = 120, k = Math.log(HI / LO) / N;
  let best = 0, bestD = Infinity;
  for (let i = 0; i <= N; i++) { const d = dist(LO * Math.exp(k * i)); if (d < bestD) { bestD = d; best = i; } }
  if (!isFinite(bestD)) return null;
  let a = LO * Math.exp(k * Math.max(0, best - 1)), b = LO * Math.exp(k * Math.min(N, best + 1));
  const g = (Math.sqrt(5) - 1) / 2;
  for (let i = 0; i < 40; i++) {
    const c = b - g * (b - a), d = a + g * (b - a);
    if (dist(c) < dist(d)) b = d; else a = c;
  }
  return (a + b) / 2;
}

// one drag step: the ONE radius state takes the new value (written into the box, in the box's own formatting), the preview follows
function dragHandleTo(svg, e) {
  const w = screenToWorld(svg, e.clientX, e.clientY);
  const corner = (_drag && _drag.corner) || _input.corners[0];
  const r = radiusNearest(corner, { x: w.x + _drag.grab.x, y: w.y + _drag.grab.y });
  if (r == null) return;
  const unit = docUnit();
  const text = formatLenLabel(r);
  const v = parseFilletRadius(text, unit);
  if (v == null) return;
  _input.el.value = text;
  _input.radius = v;
  _input.expression = null;
  _input.name = null;
  _input.assign = null;
  _input.invalid = false;
  if (_input.completion) _input.completion.close();
  _input.el.setAttribute('aria-invalid', 'false');
  refreshPreview();
}

// ---- the view moves (wheel, middle drag, two fingers): everything in progress follows ---------------------------------

function ensureViewListener() {
  if (_viewListening) return;
  _viewListening = true;
  document.addEventListener('panzoom:viewportChanged', () => {
    if (_press) _press.moved = true; // a pan / pinch that began on empty canvas is not a click
    if (_input) { refreshPreview(); syncRadiusBox(); }
    else if (_pick) renderFilletOverlay(_ctx && resolveCanvasSvg(_ctx), null, _state && _state.view, { highlight: [_pick.line1] });
  });
}

/** The radius input is open (the check button of the Done layer shows). */
export function filletInputOpen() { return !!_input; }
/** TASK 1030 (I-05): a first line is picked or the radius box is open (Undo then cancels that, not an older step). */
export function filletPickPending() { return !!(_pick || _input); }

/** The open radius box currently parses to a valid positive radius (gates the Done button). */
export function filletInputValid() { return !!(_input && !_input.invalid); }

/** The open corner's world point: where the check button sits beside; null when no input is open. */
export function filletCornerPoint() { return (_input && _input.corners[0]) ? _input.corners[0].cornerPt : null; }

/** Enter / the check button: apply all pending corners in ONE undo step (first gets radius dim, rest get EQUAL to the first). */
export function commitFilletInput() {
  if (!_input) return;
  const { el, corners, state } = _input;
  const unit = docUnit();
  const parsed = evaluateFilletRadius(state, el.value, unit);
  if (!parsed.ok) {   // TASK 1028 (B-09 / B-18): refused inline under the box with the draw boxes' wording (the parser's own message, or the size rule), no toast
    _input.invalid = true;
    _input.completion.refuse(boxRefusal(el.value, 'length', { state }));
    return;
  }
  const val = parsed.v;
  for (const c of corners) {
    const pre = cornerFilletGeometry(c, val);
    if (!pre.valid) { showNotification(`Can't fillet: ${pre.reason}`, 'warning'); return; } // input stays open
  }

  const hasSnap = typeof state._captureSnapshot === 'function' && typeof state._restoreSnapshot === 'function';
  const snapBefore = hasSnap ? state._captureSnapshot() : null;
  const histBefore = Array.isArray(state.history) ? state.history.length : 0;

  // One history step for the entire pending fillet set, owned here in the tool layer like every other tool.
  // The step is this fillet's own: it must not end the fillet through the history listener.
  _committing = true;
  let failReason = null;
  try {
    state.saveState?.('fillet');
    if (parsed.assign) applyLiveAssign(state, parsed.assign);
    const res0 = applyFillet(state, corners[0], val, { expression: parsed.expression, name: parsed.name });
    if (!res0 || !res0.success) {
      failReason = (res0 && res0.reason) || 'unknown';
    } else {
      const firstArcId = res0.arc.id;
      for (let i = 1; i < corners.length; i++) {
        const orig = corners[i];
        const liveCorner = cornerOf(findCornerAtJoint(state, orig.cornerJointId, [orig.lineA.shape.id, orig.lineB.shape.id]), state);
        if (!liveCorner) { failReason = 'corner no longer valid'; break; }
        const resI = applyFillet(state, liveCorner, val, { equalTo: firstArcId });
        if (!resI || !resI.success) { failReason = (resI && resI.reason) || 'unknown'; break; }
      }
    }
    if (failReason && hasSnap) {
      state._restoreSnapshot(snapBefore);
      if (Array.isArray(state.history) && state.history.length > histBefore) state.history.length = histBefore;
      if (typeof state._notifyHistory === 'function') state._notifyHistory();
    }
  } finally {
    _committing = false;
  }
  if (failReason) {
    showNotification(`Can't fillet: ${failReason}`, 'warning');
    if (typeof state.triggerDraw === 'function') state.triggerDraw();
    return;
  }

  currentRadius = val; // the value USED becomes the remembered default
  removeInput();
  _pick = null;
  hoverCorner = null;
  clearFilletOverlay();
  if (typeof state.triggerDraw === 'function') state.triggerDraw(); // TASK 878: the fillets show: no message
}

function removeInput() {
  if (_input && _input.completion) _input.completion.detach();
  if (_input && _input.unsubHistory) _input.unsubHistory();
  if (_input && _input.el && _input.el.parentNode) _input.el.parentNode.removeChild(_input.el);
  _input = null;
  _drag = null;
  _hover = null;
  _press = null;
}

function cancelInput() { removeInput(); clearFilletOverlay(); }

function cancelAll() {
  removeInput();
  _pick = null;
  clearFilletOverlay();
}

// ---- the ONE preview renderer ---------------------------------------------------------------------------------

function clearFilletOverlay() {
  const el = document.getElementById(OVERLAY_ID);
  if (el) el.remove();
}

/**
 * Draw the fillet preview. opts.radius overrides the remembered radius (live typing); opts.highlight is a list of
 * line shapes to highlight (the picked first line). With no corner and nothing to highlight, clears the overlay.
 */
function renderFilletOverlay(svg, cornerOrCorners, viewState, opts = {}) {
  let g = document.getElementById(OVERLAY_ID);
  const highlight = opts.highlight || [];
  const pending = Array.isArray(cornerOrCorners) ? cornerOrCorners : (cornerOrCorners ? [cornerOrCorners] : []);
  const targets = pending.map((corner) => ({ corner, allowHandle: true }));
  if (opts.hoverCorner && !pending.some((c) => sameCorner(c, opts.hoverCorner))) {
    targets.push({ corner: opts.hoverCorner, allowHandle: false });
  }
  if (targets.length === 0 && highlight.length === 0) {
    if (g) g.remove();
    return;
  }
  if (!svg) return;

  const scale = getScale(svg, viewState);
  const rDot = 4 / scale;
  const strokeW = 2 / scale;

  if (!g) {
    g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.id = OVERLAY_ID;
    g.style.pointerEvents = 'none';
    svg.appendChild(g);
  }

  let html = '';
  const joints = (_state && _state.joints) || null;
  for (const ln of highlight) {
    const stroke = `stroke="#f59e0b" stroke-width="${strokeW * 2.5}" stroke-linecap="round" opacity="0.75"`;
    if (ln.type === 'arc') {
      const c = joints && joints.get(ln.joints[0]), a = joints && joints.get(ln.joints[1]), b = joints && joints.get(ln.joints[2]);
      if (c && a && b) {
        const info = arcSweepInfo(c, a, b, { sweep: ln.sweep });
        html += `<path d="M ${a.x} ${a.y} A ${Math.hypot(a.x - c.x, a.y - c.y)} ${Math.hypot(a.x - c.x, a.y - c.y)} 0 ${info.large ? 1 : 0} ${info.dir > 0 ? 1 : 0} ${b.x} ${b.y}" fill="none" ${stroke} />`;
      }
      continue;
    }
    const a = joints && joints.get(ln.joints[0]), b = joints && joints.get(ln.joints[1]);
    if (a && b) html += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" ${stroke} />`;
  }

  // The curves as they WILL BE: the part the fillet removes is drawn ghosted (dashed) from the tangent point back to the corner:
  // straight along a line, along the circle for an arc. A LINE whose tangent point lies past its far end is removed whole and
  // EXTENDED: the part beyond that end is drawn dashed in the --sk-warning colour (Fusion extends the line the same way).
  const GHOST = `fill="none" stroke="#f43f5e" stroke-width="${strokeW * 0.75}" stroke-dasharray="${2 / scale} ${2 / scale}" opacity="0.7"`;
  const EXTEND = `fill="none" style="stroke:var(--sk-warning, #f59e0b)" stroke-width="${strokeW * 1.5}" stroke-dasharray="${5 / scale} ${3 / scale}" stroke-linecap="round"`;
  const trimSvg = (curve, t, P) => {
    if (curve && curve.kind === 'arc') {
      const delta = (((Math.atan2(t.y - curve.c.y, t.x - curve.c.x) - curve.aP) * curve.bodyDir) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      return `<path d="M ${t.x} ${t.y} A ${curve.R} ${curve.R} 0 ${delta > Math.PI ? 1 : 0} ${curve.bodyDir > 0 ? 0 : 1} ${P.x} ${P.y}" ${GHOST} />`;
    }
    const far = curve && curve.far;
    if (far && (t.x - P.x) * curve.u.x + (t.y - P.y) * curve.u.y > curve.len) {
      return `<path d="M ${far.x} ${far.y} L ${P.x} ${P.y}" ${GHOST} /><path d="M ${far.x} ${far.y} L ${t.x} ${t.y}" ${EXTEND} />`;
    }
    return `<path d="M ${t.x} ${t.y} L ${P.x} ${P.y}" ${GHOST} />`;
  };

  if (opts.radius !== null) {
    const radiusReq = (typeof opts.radius === 'number') ? opts.radius : currentRadius;
    for (const { corner, allowHandle } of targets) {
      const geom = cornerFilletGeometry(corner, radiusReq);
      if (geom && geom.valid) {
        const { tA, tB, centerPt, radius } = geom;
        let diff = Math.atan2(tB.y - centerPt.y, tB.x - centerPt.x) - Math.atan2(tA.y - centerPt.y, tA.x - centerPt.x);
        while (diff <= -Math.PI) diff += Math.PI * 2;
        while (diff > Math.PI) diff -= Math.PI * 2;
        const sweep = diff > 0 ? 1 : 0;
        const arcD = `M ${tA.x} ${tA.y} A ${radius} ${radius} 0 0 ${sweep} ${tB.x} ${tB.y}`;
        html += `
    <circle cx="${corner.cornerPt.x}" cy="${corner.cornerPt.y}" r="${rDot * 1.5}" fill="none" stroke="#38bdf8" stroke-width="${strokeW}" />
    <circle cx="${tA.x}" cy="${tA.y}" r="${rDot}" fill="#38bdf8" />
    <circle cx="${tB.x}" cy="${tB.y}" r="${rDot}" fill="#38bdf8" />
    <path d="${arcD}" fill="none" stroke="#38bdf8" stroke-width="${strokeW * 1.25}" stroke-dasharray="${4 / scale} ${3 / scale}" />
    ${trimSvg(corner.curveA, tA, corner.cornerPt)}
    ${trimSvg(corner.curveB, tB, corner.cornerPt)}
    <text x="${centerPt.x}" y="${centerPt.y}" fill="#38bdf8" font-size="${11 / scale}" font-family="system-ui, sans-serif" font-weight="600" text-anchor="middle" dominant-baseline="middle">${fmtRadiusLabel(radius)}</text>`;
        const hp = (allowHandle && opts.handle) ? arcMidpoint(geom) : null;
        if (hp) {
          // the drag handle: the shared drag ARROW on the preview arc's midpoint, pointing the way the radius grows (away from the corner);
          // .fillet-handle is what the Done button keeps clear of
          const dir = dragArrowDirection((r) => arcMidpoint(cornerFilletGeometry(corner, r)), radiusReq, radiusReq * 0.02);
          const hState = (_drag && _drag.corner === corner) ? 'drag' : (_hover === corner ? 'hover' : 'idle');
          html += dragArrowSvg({ point: hp, dir, scale, state: hState, className: 'fillet-handle' });
        }
      } else if (geom && geom.reason) {
        // singular radius (a line would collapse) / collinear: say so right at the corner instead of an arc
        html += `
    <circle cx="${corner.cornerPt.x}" cy="${corner.cornerPt.y}" r="${rDot * 1.5}" fill="none" stroke="#f43f5e" stroke-width="${strokeW}" />
    <text x="${corner.cornerPt.x}" y="${corner.cornerPt.y - 10 / scale}" fill="#f43f5e" font-size="${10 / scale}" font-family="system-ui, sans-serif" text-anchor="middle">${geom.reason.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text>`;
      }
    }
  }
  g.innerHTML = html;
}
