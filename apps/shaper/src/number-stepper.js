// apps/shaper/src/number-stepper.js — the ONE − / + stepper of Shaper's numeric fields (TASK 730; generalised from the cut card's depth stepper).
// A host DECLARES per field a spec { step: { mm, in }, min, max } and the field's own read / commit; this file holds the only press / hold / snap code.
//   positive  (instead of min) no app minimum, only > 0: the − stops at the smallest positive multiple of the step (TASK 734); with a min (TASK 787) the min applies
//   step  the increment in the DOCUMENT unit (mm | in); min / max in BASE mm (omit = unbounded)
//   a step lands on the next clean MULTIPLE of the step in the direction pressed (6.3 + 0.5 -> 6.5, 6.3 - 0.5 -> 6.0); a value already on a multiple moves by one step
//   from an unset field (read() === null) the first press lands on one step; a value at its min / max stays (nothing is committed, so no undo step)
//   press-and-hold: after HOLD_DELAY_MS the step repeats every HOLD_REPEAT_MS; each applied step is one commit (the host's own undo step)
// Typing is untouched: the buttons only call commit(docUnitNumber) with an exact computed value; an untouched field never writes back.
//   preview (TASK 1108, opt-in; absent: all of the above, unchanged) for a field whose commit is slow (the Mesh card's size: a re-slice, seconds on a big part):
//   a POINTER press steps a pending value, shown by preview(docNumber) at each step (the hold repeats it), and commits it ONCE on release (pointerup); a
//   pointercancel (a touch that became a scroll) drops it and shows read() again (nothing committed). A key press (Enter / Space) commits at once.
export const HOLD_DELAY_MS = 400;
export const HOLD_REPEAT_MS = 80;
const EPS = 1e-6;

/** The step of a spec in the document unit ('mm' | 'in'): the declared value. */
export const stepIn = (spec, unit) => (unit === 'in' ? spec.step.in : spec.step.mm);

/** The value one press in direction `dir` (+1 / -1) gives: cur and the result in the document unit; null cur = unset. */
export function nextValue(cur, dir, step, min = -Infinity, max = Infinity) {
  let n;
  if (cur == null) n = step;
  else {
    const q = cur / step, r = Math.round(q);
    n = (Math.abs(q - r) < EPS ? r + dir : (dir > 0 ? Math.ceil(q) : Math.floor(q))) * step;
  }
  return Math.min(max, Math.max(min, +n.toFixed(6)));
}

/** TASK 1182: the value ONE step of a field gives (the press rule above, the one place it is written): cur = the field's exact value in the document unit (null =
 *  unset), dir +1 / -1, spec = the field's declared spec, unit = 'mm' | 'in', toDoc(baseMm) -> the document unit. Returns the number to commit, or null: nothing
 *  to commit (at its min / max, or a `positive` field's smallest step). The stepper's buttons below and the ESP Panel board's steppers (esp-prepare.js) call it. */
export function stepFrom(cur, dir, spec, unit, toDoc) {
  const step = stepIn(spec, unit);
  const rawMin = typeof spec.min === 'function' ? spec.min() : spec.min;
  // spec.positive with no min: the value only stays > 0: the smallest allowed value is the smallest positive multiple of the step, and a − at or below it stays.
  // TASK 787: a declared min wins: the − clamps to it (it stopped at one step above it)
  if (spec.positive && rawMin == null && cur != null && dir < 0 && cur <= step + EPS) return null;
  const rawMax = typeof spec.max === 'function' ? spec.max() : spec.max;
  const next = nextValue(cur, dir, step, rawMin != null ? toDoc(rawMin) : spec.positive ? step : -Infinity, rawMax == null ? Infinity : toDoc(rawMax));
  return cur == null || Math.abs(next - cur) > EPS ? next : null;
}

/** attachStepper(input, spec, { unit, toDoc, read, commit }, { label, box, before, preview }) -> { refresh, destroy }
 *  unit(): the document unit; toDoc(baseMm): base mm -> the document unit number; read(): the field's exact value in the document unit (null = unset);
 *  commit(docNumber): store it (the host converts to base mm). label: the buttons' accessible name ("depth" -> "Decrease depth"). The − button goes before `before` (default the input) in `box` (default the input's parent), the + at the box's end.
 *  preview(docNumber): TASK 1108, opt-in: show a pointer press's pending value (committed once on release; see above).
 *  refresh(): re-sync the buttons' disabled state with the input's; destroy(): remove the buttons. */
export function attachStepper(input, spec, { unit, toDoc, read, commit }, { label, box = input.parentNode, before = input, preview = null } = {}) {
  const make = (d, label, text) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'cut-step'; b.dataset.d = String(d); b.setAttribute('aria-label', label); b.textContent = text;
    return b;
  };
  const minus = make(-1, 'Decrease ' + label, '−'), plus = make(1, 'Increase ' + label, '+');
  box.insertBefore(minus, before); box.appendChild(plus);

  let pending = null; // TASK 1108 (preview): the pointer press's value, not committed yet
  // held: a pointer press of a field with `preview` (the value is pending until the release)
  const stepOnce = (dir, held = false) => {
    if (input.disabled) return;
    const cur = held && pending != null ? pending : read();
    const next = stepFrom(cur, dir, spec, unit(), toDoc); // TASK 1182: the one step rule (above)
    if (next != null) { if (held) { pending = next; preview(next); } else commit(next); }
  };

  let delay = null, repeat = null, swallowClick = false;
  const stop = () => { clearTimeout(delay); clearInterval(repeat); delay = repeat = null; };
  // TASK 1108 (preview): the release commits the pending value once; a cancel drops it and shows the stored value again
  const release = () => { stop(); if (pending == null) return; const v = pending; pending = null; const cur = read(); if (cur == null || Math.abs(v - cur) > EPS) commit(v); };
  const cancel = () => { stop(); if (pending == null) return; pending = null; preview(read()); };
  const ends = preview ? { pointerup: release, pointercancel: cancel } : { pointerup: stop, pointercancel: stop };
  for (const b of [minus, plus]) {
    const dir = Number(b.dataset.d);
    b.addEventListener('pointerdown', (e) => {
      if (e.button != null && e.button !== 0) return;
      const held = Boolean(preview);
      swallowClick = true; stepOnce(dir, held); stop();
      delay = setTimeout(() => { repeat = setInterval(() => stepOnce(dir, held), HOLD_REPEAT_MS); }, HOLD_DELAY_MS);
      for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, ends[t], { once: true });
    });
    b.addEventListener('keydown', () => { swallowClick = false; });   // Enter / Space: the click that follows is the press
    b.addEventListener('click', () => { if (swallowClick) { swallowClick = false; return; } stepOnce(dir); }); // a pointer press already stepped on pointerdown
    b.addEventListener('contextmenu', (e) => e.preventDefault());       // a touch long-press is a hold, not a menu
  }
  return { refresh() { minus.disabled = plus.disabled = input.disabled; }, destroy() { stop(); pending = null; box.removeChild(minus); box.removeChild(plus); } };
}
