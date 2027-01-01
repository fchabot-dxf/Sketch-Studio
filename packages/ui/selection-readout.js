// packages/ui/selection-readout.js: TASK 1174 (owner: "clicking a sketch line in studio could show the length of the line or arc ... in the bottom corner";
// Fusion parity: Fusion names the selected sketch entity and its measure in the window's lower-right corner). THE selection readout of the shared Design
// tab: a small READ-ONLY line of text in the shared app footer (#ui/app-footer.js mounts it just before the footer's right end, FOOTER_END_CLASS), so every
// host (SketchStudio, Shaper, Pen Plotter, Trace) gets it from the footer it already mounts.
//   one line:    "Line · Length 42.5 mm"
//   one arc:     "Arc · Length 31.416 mm · R 10 mm"
//   one circle:  "Circle · Circumference 62.832 mm · Ø 20 mm"
//   one bezier:  "Bezier · Length 57.3 mm" (the word: #ui/geometry-labels.js shapeWord, THE names of sketch geometry)
//   several:     "3 curves · Total length 120.3 mm" (a circle counts its circumference)
//   nothing selected, or only points / dimensions / constraints / text: no readout (the element is hidden, no empty box).
// The measures are #core/curve-kinds.js curveMeasure's (the curve kinds' declared `length`); every number is lengthText's (#core/settings-manager.js: THE
// length text of the dimensions and the live boxes: the document unit, the Length precision, trailing zeros, inch fractions).
// Where the footer row has no room (a phone held upright: (pointer: coarse) and (max-width: 480px); a phone in landscape: SHORT_VIEWPORT_QUERY) the readout
// floats just above the footer's buttons instead of taking a place in their row, and drops its label WORDS (the numbers stay): "42.5 mm",
// "31.416 mm · R 10 mm", "62.832 mm · Ø 20 mm", "3 · 120.3 mm". It never takes a press (pointer-events: none): dimensions are what edit a curve.
import { curveMeasure } from '#core/curve-kinds.js';
import { artworkSubpathCount } from '#core/artwork.js';
import { lengthText } from '#core/settings-manager.js';
import { SHORT_VIEWPORT_QUERY } from '#ui/short-viewport.js';
import { shapeWord } from '#ui/geometry-labels.js';
const len = (mm) => lengthText(mm, { show: 'unit' });

// The footer checks the readout every frame (#ui/app-footer.js), so a shape's measure is kept until its geometry changes: per shape object, the numbers
// curveMeasure reads (its type, its joints' positions, a bezier's control points, a circle's radius, an arc's direction) and the measure they gave.
// (5000 selected beziers, Chrome: 2.3 ms per frame measured each time; cached: see WORK-LOG TURN 1174.)
const measured = new WeakMap();
function geometryKey(s, J) {
  const k = [s.type, s.radius, s.sweep];
  for (const id of s.joints || []) { const p = J.get(id); k.push(p ? p.x : NaN, p ? p.y : NaN); }
  if (Array.isArray(s.c1)) k.push(s.c1[0], s.c1[1]);
  if (Array.isArray(s.c2)) k.push(s.c2[0], s.c2[1]);
  return k;
}
const sameKey = (a, b) => a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
function measureOf(s, state) {
  const key = geometryKey(s, state.joints);
  const hit = measured.get(s);
  if (hit && sameKey(hit.key, key)) return hit.m;
  const m = curveMeasure(s, state);
  measured.set(s, { key, m });
  return m;
}

/**
 * selectionReadout(state) -> { text, parts } | null: what the readout shows for the current selection (state.selectedShapes of state.shapes), or null for no
 * readout. `parts` = [{ t, word? }]: the text in pieces, a label word marked `word: true` (the pieces a phone drops); `text` = every piece joined.
 */
export function selectionReadout(state) {
  if (!state || !state.selectedShapes || !state.selectedShapes.size || !Array.isArray(state.shapes)) return null;
  // the selected shapes: one pass over state.shapes testing the selection Set (the state keeps no id -> shape map; 5000 shapes: 0.041 ms per pass, a Map
  // built per call 0.16 ms: WORK-LOG TURN 1174)
  const ms = [];
  const artworks = [];
  for (const s of state.shapes) {
    if (!s || !state.selectedShapes.has(s.id)) continue;
    if (s.type === 'artwork') { artworks.push(s); continue; }
    const m = measureOf(s, state);
    if (m) ms.push(m);
  }
  if (!ms.length && artworks.length) {
    let parts;
    if (artworks.length === 1) {
      const n = artworkSubpathCount(artworks[0]);
      parts = [{ t: `${shapeWord('artwork')} · `, word: true }, { t: String(n) }, { t: n === 1 ? ' subpath' : ' subpaths', word: true }];
    } else {
      parts = [{ t: String(artworks.length) }, { t: ' artwork shapes', word: true }];
    }
    return { text: parts.map((p) => p.t).join(''), parts };
  }
  if (!ms.length) return null;
  let parts;
  if (ms.length > 1) {
    const total = ms.reduce((a, m) => a + m.length, 0);
    parts = [{ t: String(ms.length) }, { t: ' curves', word: true }, { t: ' · ' }, { t: 'Total length ', word: true }, { t: len(total) }];
  } else {
    const m = ms[0];
    if (m.type === 'circle') parts = [{ t: 'Circle · Circumference ', word: true }, { t: len(m.length) }, { t: ' · Ø ' }, { t: len(2 * m.radius) }];
    else {
      parts = [{ t: `${shapeWord(m.type)} · Length `, word: true }, { t: len(m.length) }];
      if (m.type === 'arc') parts.push({ t: ' · R ' }, { t: len(m.radius) });
    }
  }
  return { text: parts.map((p) => p.t).join(''), parts };
}

/** The readout's text for `state` ('' = no readout): what a change check compares. */
export const selectionReadoutText = (state) => { const r = selectionReadout(state); return r ? r.text : ''; };

let stylesInjected = false;
function injectStyles() {
  if (stylesInjected || typeof document === 'undefined' || !document.head) return;
  const s = document.createElement('style');
  s.id = 'sk-sel-readout-styles';
  s.textContent = `
.sk-sel-readout { flex: 0 1 auto; min-width: 0; margin-left: auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; pointer-events: none; user-select: none;
  font: 500 12px/1.2 system-ui, -apple-system, 'Segoe UI', sans-serif; letter-spacing: normal; text-transform: none; font-variant-numeric: tabular-nums;
  color: var(--sk-header-fg, #334155); padding: 0 6px; }
.sk-sel-readout[hidden] { display: none; }
.sk-sel-readout:not([hidden]) + .sk-footer-end { margin-left: 0; }
@media (pointer: coarse) and (max-width: 480px) {
  body .sk-sel-readout { position: fixed; right: 8px; bottom: calc(var(--sk-footer-h) + 6px); max-width: calc(100vw - 16px); margin: 0; z-index: 30;
    padding: 4px 8px; border-radius: 6px; background: var(--sk-header-bg, #f1f5f9); border: 1px solid var(--sk-header-sep, #cbd5e1); box-shadow: 0 1px 3px rgba(0,0,0,0.25); }
}
@media ${SHORT_VIEWPORT_QUERY} {
  body .sk-sel-readout { position: fixed; left: calc(var(--sk-rail-w, 0px) + var(--sk-canvas-edge, 0px) + var(--sk-canvas-inset, 8px)); right: auto; bottom: calc(var(--sk-canvas-edge, 0px) + var(--sk-canvas-inset, 8px) + var(--sk-footer-btn-h) + 6px); margin: 0; z-index: 30;
    max-width: calc(100vw - var(--sk-rail-w, 0px) - 2 * var(--sk-canvas-inset, 8px)); padding: 4px 8px; border-radius: 6px;
    background: var(--sk-header-bg, #f1f5f9); border: 1px solid var(--sk-header-sep, #cbd5e1); box-shadow: 0 1px 3px rgba(0,0,0,0.25); }
}
@media (pointer: coarse) and (max-width: 480px), ${SHORT_VIEWPORT_QUERY} {
  body .sk-sel-readout .sk-sel-word { display: none; }
}
`;
  document.head.appendChild(s);
  stylesInjected = true;
}

/** mountSelectionReadout(parent, before) -> { el, show(readout | null), destroy }: the readout element, put in `parent` before `before`, hidden until shown. */
export function mountSelectionReadout(parent, before = null) {
  injectStyles();
  const el = document.createElement('span');
  el.className = 'sk-sel-readout';
  el.hidden = true;
  parent.insertBefore(el, before);
  let shown = '';
  const show = (r) => {
    const text = r ? r.text : '';
    if (text === shown) return;
    shown = text;
    el.hidden = !r;
    el.title = text;
    el.replaceChildren(...(r ? r.parts.map((p) => {
      if (!p.word) return document.createTextNode(p.t);
      const w = document.createElement('span'); w.className = 'sk-sel-word'; w.textContent = p.t; return w;
    }) : []));
  };
  return { el, show, destroy: () => el.remove() };
}
