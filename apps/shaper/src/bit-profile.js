// apps/shaper/src/bit-profile.js — TASK 1129 (owner 2026-12-06: "Make bit profile bigger or easier to see"): THE ONE drawing of a bit's side profile, wherever the app
// shows a bit (the card's Tool dropdown: its value and its rows; My bits: its list, the catalogue, the Add bit templates and the edit form's type chip).
// It is drawn from the bit's REAL declared profile: tool-table.js recordFieldsOf (the fields an operation's record carries) read by #core/cutter-profile.js
// cutterProfile (the cutter's own surface, the one the carving and the toolpaths read): end mill flat, ball nose round, bowl its corner radius, V-bit its angle and
// flat tip, tapered bits their cone from the tip to the shank. There is no second, hand-drawn icon set.
// SCALE: SHAPE FIRST. Each bit is drawn to FILL the box (one uniform scale per bit), so rows differ by their shape, not by their size: the diameter is written beside it.
// The bit is seen from the side, its tip down, cut off above (the shank goes on): a shank 1.2 diameters above the cutting part, never taller than 2.5 diameters (a long
// cone of a tapered bit or a narrow V is cropped there: its sides keep their real slope).
// Colours are the card's tokens (CSS, .bit-prof in index.html): the outline in currentColor, a light fill of the same.
import { cutterProfile } from '#core/cutter-profile.js';
import { recordFieldsOf, normalizeBit, BIT_CATALOGUE } from './tool-table.js';

export const BIT_PROFILE_BOX = Object.freeze({ width: 24, height: 40, pad: 2.5 }); // the drawing's viewBox (CSS sets its size on screen)
const SAMPLES = 40;       // points per half-profile
const DEEP_PER_DIA = 1e3; // a cut so deep that cutterProfile reaches the bit's widest radius
const SHANK_DIAS = 1.2;   // the shank drawn above the cutting part, in diameters
const MAX_DIAS = 2.5;     // the drawing is never taller than this many diameters

const num = (v) => (Math.round(v * 10) / 10).toString();

/** The outline of `bit` (a bit of My bits or the catalogue, normalizeBit form) as SVG path data in the box (ONE open path: the fill closes it, the stroke leaves its top open); null when its sizes do not make a profile. */
export function bitProfilePath(bit) {
  const rec = recordFieldsOf(bit), D = Number(rec.toolDia);
  if (!(D > 0)) return null;
  const deep = DEEP_PER_DIA * D;
  const prof = cutterProfile(rec.cutterShape, D, rec.cutterAngle, deep, rec);
  if (rec.cutterShape !== 'endmill' && !prof) return null;
  const R = prof ? prof.xMax : D / 2;                              // the widest radius
  const h = (x) => (prof ? deep - prof.depthAt(x) : 0);            // the cutter's surface above its tip at radius x (mm)
  const wide = 2 * R, hMax = Math.min(h(R) + SHANK_DIAS * wide, MAX_DIAS * wide);
  let xTop = R;                                                    // a cropped cone: the radius where the surface reaches the drawing's top (h rises with x)
  if (h(R) > hMax) { let lo = 0, hi = R; for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (h(mid) > hMax) hi = mid; else lo = mid; } xTop = lo; }
  const { width, height, pad } = BIT_PROFILE_BOX;
  const s = Math.min((width - 2 * pad) / (2 * xTop), (height - 2 * pad) / hMax), cx = width / 2, yBottom = height - pad;
  const half = [];                                                 // the right half, from the tip's centre outwards, then up the shank
  for (let i = 0; i <= SAMPLES; i++) { const x = (xTop * i) / SAMPLES; half.push([cx + x * s, yBottom - h(x) * s]); }
  if (h(xTop) < hMax - 1e-9) half.push([cx + xTop * s, yBottom - hMax * s]);
  const right = half.map(([x, y]) => `${num(x)} ${num(y)}`), left = half.map(([x, y]) => `${num(2 * cx - x)} ${num(y)}`);
  return `M${left.slice().reverse().join('L')}L${right.slice(1).join('L')}`; // the left shank top, down to the tip, up the right side
}

/** The bit's picture: an <svg class="bit-prof"> (an empty one, the same box, when its sizes make no profile). */
export function bitProfileSvg(bit) {
  const d = bitProfilePath(bit), { width, height } = BIT_PROFILE_BOX;
  return `<svg class="bit-prof" viewBox="0 0 ${width} ${height}" aria-hidden="true">${d ? `<path d="${d}"/>` : ''}</svg>`;
}

/** A bit TYPE's picture (the Add bit templates, the edit form's type chip): the first catalogue bit of the type, the type's own example. */
export const typeProfileSvg = (type) => bitProfileSvg(normalizeBit(BIT_CATALOGUE.find((e) => e.type === type) || { type }));
