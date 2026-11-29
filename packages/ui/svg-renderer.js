// Shared SVG renderer (#ui/svg-renderer.js) — used by SketchStudio today; Shaper's Design tab adopts it
// in a later slice. Relocated VERBATIM from apps/sketchstudio in slice S3 (no logic change).
// TODO(shaper): parameterize the remaining DOM-id reaches (world-group, magnifier, dimInput, window) before
// Shaper adopts this renderer — they currently assume the SketchStudio index.html DOM. (The grid is no longer one of
// them: it is created inside the canvas svg by #ui/canvas-grid.js, shared by SketchStudio and any mountSketch host.)
import { dbg } from '#core/debug.js';
import { updateGridFromSettings, gridSpacingFromSettings } from '#ui/canvas-grid.js';
import { worldToScreen } from '#ui/coords.js';
import { calculateArcPath, cubicPathD, perpendicularNormal, resolveJoints, isCoincidentConstraint, getFannedPosition, getLineIntersection, arcSweepInfo, getDist, angleInArcSweep, isPointLineDistance } from '#core/geometry.js';
import { REFERENCE_SHAPES, isReferenceShapeId, sceneJoints, sceneShapes } from '#core/reference-lines.js';
import { curveEnds } from '#core/loop-finder.js';
import { CONSTRAINT_TYPES, TOOL_MODES, INFERENCE_TYPES, AXIS_SNAP_TARGETS } from '#core/constants.js';
import { SolverConfig } from '#core/solver-config.js';
import SettingsManager, { docUnit, lengthText, angleText } from '#core/settings-manager.js';
import { fusionGlyphMarkup, glyphHitMarkup } from '#ui/fusion-glyphs.js';
import { placeDimText, placeDimTextCentred, centredRect, dimTextWidth, DIM_TEXT_GAP_PX, freeGlyphSpot } from '#ui/dim-placement.js';
import { angleDimensionSector, angleLabelAngle, angleSectorArc, angleSectorOf } from '#core/angle-sector.js';
import { linearDimFrame, linearParamsToPoint, linearPointToParams, polarPointToParams, resolveDimEndpoints } from '#core/dim-label.js';
import { symmetricOperands } from '#core/symmetric.js';
import { isPatternConstraint, patternHandles, patternSpacing } from '#core/pattern.js';
import { axisRect, linearLead, radialLead, isNarrowDim, DIM_ARROW_PX, DIM_NARROW_STUB_PX, DIM_LEAD_MIN_PX } from '#ui/dimension-lead.js';
import { quantityText, dimensionUnit } from '#core/parameters.js';
import { isAutoDimName } from '#core/expression.js';
import { isShapeLocked } from '#core/lock-state.js';
import { SHARED_POINT_COINCIDENT, sharedPointCoincidents } from '#core/shared-point.js'; // TASK 1041: the SharedPointCoincident glyphs of the scene's shared points
import { offsetRelations, offsetRelationCurves } from '#core/offset.js'; // TASK 1046: the offset RELATION glyphs (derived from the stored offset records)
import { constraintType } from '#core/constraint-registry.js'; // TASK 1056: a declared type's glyph (its `glyph` facet: sheet id, anchor)

// U3c: LENGTH dimension labels display in the document unit (base = world units = 1 mm). Angle labels stay degrees.
// At DOC_UNIT='mm' + decimals 1, formatUnit(v,'mm',{decimals:1}) === v.toFixed(1) → byte-identical to the old label.
// The Design canvas renders on a continuous solve→draw RAF, so labels re-label on the next frame after a unit toggle
// (no explicit re-render wire needed).
// TASK 728 / 770: the text itself is lengthText's (#core/settings-manager.js, the one length-format decider: decimals or an inch fraction).
export const formatLenLabel = (v) => lengthText(v);

/**
 * Shared formatter for constraint / dimension values (S5b / TASK 439).
 * Single source of truth for both canvas dimension labels and the side panel's sketch tree.
 * Covers: distance (aligned, horizontal, vertical), radius, diameter, and angle.
 * Lengths format in the document unit (SettingsManager DOC_UNIT); angles are never unit-converted.
 */
export function formatConstraintValue(c, options = {}) {
  const text = constraintValueText(c, options);
  // TASK 535: a dimension driven by a formula (and not being placed) shows Fusion's mark in front of its value: 'fx: 60.0'
  return text && c && typeof c.expression === 'string' && c.expression !== '' && !(c.isDriven || c.driven) && !(typeof options === 'object' && options.isPlacing) ? `fx: ${text}` : text;
}
/**
 * TASK 677 (owner ruling, Fusion measured): the hover tag of a NAMED dimension (one renamed from its automatic dN, e.g. by typing
 * `thickness = 18` into its box): "name : expression", or "name : value unit" when it holds a plain value (Fusion: 'param : 2"'). Its label
 * shows the plain value (no fx:); the dimensions that read its name show fx:. '' for an automatic name. ONE definition, every dimension label.
 */
export function dimensionNameTag(c) {
  if (!c || typeof c.name !== 'string' || c.name === '' || isAutoDimName(c.name)) return '';
  const u = dimensionUnit(c, docUnit());
  const what = typeof c.expression === 'string' && c.expression !== '' ? c.expression : quantityText(c.value, u, 'unit');
  return `${c.name} : ${what}`;
}
const dimensionNameTitle = (c) => { const t = dimensionNameTag(c); return t ? `<title>${t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</title>` : ''; };
function constraintValueText(c, options) {
  if (!c) return '';
  const val = (typeof options === 'number') ? options :
    (typeof options.value === 'number') ? options.value :
    (typeof c.value === 'number') ? c.value : (typeof c === 'number' ? c : null);
  if (val == null || !Number.isFinite(val)) return '';

  const isPlacing = typeof options === 'object' && !!options.isPlacing;
  const isDrivenFlag = typeof options === 'object' && options.driven !== undefined
    ? !!options.driven
    : !!(c.isDriven || c.driven);
  const wrapParens = isDrivenFlag || isPlacing;

  if (c.type === CONSTRAINT_TYPES.ANGLE || c.type === 'angle') {
    const s = angleText(val, { show: 'deg' });
    return wrapParens ? `(${s})` : s;
  }
  const prefix = (c.isDiameter || c.dimMode === 'diameter' || c.type === 'diameter') ? 'Ø ' : (c.isRadius || c.type === 'radius') ? 'R ' : '';
  const text = prefix + formatLenLabel(val);
  return wrapParens ? `(${text})` : text;   // a reference reads (R 15) / (Ø 5): the whole label in the parentheses (R2-11)
}


export { angleDimensionSector };

export function computeBaseJointRadiusFor(settingVal) { const v = (typeof settingVal === 'number') ? settingVal * 4 : 0; return Math.max(0.4, v); }
// THE drawn radius (screen px) of a point's marker ring (the JOINT_RADIUS setting): draw() draws every point at it, and the select pick takes a
// pointer inside it as ON the point before any glyph drawn over it (TASK 1044, #ui/hover-manager.js glyphOrJointPick).
export function pointMarkRadiusPx() {
  const v = Number(SettingsManager.get('JOINT_RADIUS'));
  return computeBaseJointRadiusFor(Number.isFinite(v) ? v : 4);
}
import { updateCursor } from './cursor-manager.js';
import { analyzeConstraintStatus } from '#core/constraint-status.js';
import { unsatisfiedConstraints } from '#core/constraint-verifier.js';
import { previewSnapConstraint } from '#core/snap-constraints.js';
import { computeTrueVertexSet } from '#core/joints.js';
import { resolveProfileViews } from '#core/profile-model.js';
import { constraintTargets } from '#ui/geometry-labels.js';
import { profileFillLoops } from '#ui/profile-fill.js';
import { sketchOf, inActiveSketch, constraintSketch, hiddenSketchIds, DEFAULT_SKETCH_ID } from '#core/sketch-model.js';
import { ORIGIN_JOINT_ID } from '#core/constants.js';
import { transformBoxMarkup } from '#ui/transform-box.js'; // TASK 753: a group's transform box
import { enteredShapes, shapesInGroup, hoveredUnit } from '#core/group-model.js'; // TASK 751: the entered user group (the rest draws dimmed); TASK 756: the hovered group

// TASK 661: the markup collector. Behaves as the plain array draw() always built (push / join); while `dim` names a sketch, the chunks pushed
// are gathered into ONE run drawn inside a <g class="sketch-inactive"> (the group opacity is the CSS token --sk-inactive-sketch-opacity,
// sketcher.css): the ONE place an inactive sketch is dimmed. Group opacity, so overlapping strokes of the sketch do not double-darken. A run
// ends when `dim` changes, so the drawing order (z-order) is exactly what it was.
class MarkupLayers {
  constructor() { this.chunks = []; this.dim = null; this.run = null; }
  push(...markup) {
    if (this.dim == null) { this.run = null; return this.chunks.push(...markup); }
    if (!this.run || this.run.sketchId !== this.dim) { this.run = { sketchId: this.dim, items: [] }; this.chunks.push(this.run); }
    return this.run.items.push(...markup);
  }
  join(sep) {
    return this.chunks.map((c) => (typeof c === 'string' ? c : `<g class="sketch-inactive" data-sketch-id="${c.sketchId}">${c.items.join(sep)}</g>`)).join(sep);
  }
}

// P2 theming: route a canvas color through its --sk-* theme var. var() is INVALID in SVG presentation
// attributes, so emissions use inline style — `style="fill:${skv(color)}"`. A known canvas color maps to
// `var(--sk-NAME, <color>)` (fallback = the original color → SketchStudio resolves to exactly today's color,
// byte-identical; each app's :root override retints it). Unknown/debug colors + 'none' pass through unchanged.
// Value-based (not role-based): a hex shared across roles maps to one var (acceptable; defaults match anyway).
const SK_VAR = {
  '#60A5FA': '--sk-constraint-fill',
  '#2563eb': '--sk-constraint-stroke',
  '#1e40af': '--sk-selection',
  '#017AFD': '--sk-selection',
  '#017afd': '--sk-selection',
  '#3B82F6': '--sk-origin',
  '#3b82f6': '--sk-geo-free',
  '#202020': '--sk-geo-fixed',
  '#333333': '--sk-joint-ring',
  '#10b981': '--sk-geo-fully',
  '#f97316': '--sk-construction',
  '#9ca3af': '--sk-muted',
  '#9CA3AF': '--sk-muted',
  '#0891b2': '--sk-perpendicular-stroke',
  'white': '--sk-joint-fill',
  '#7aa7e0': '--sk-profile-fill',
};
// TASK 588: the geometry a constraint binds is lit in the GLYPH colours (sketcher.css --sk-glyph-hover / --sk-glyph-selected), never in the
// geometry blues: blue means the geometry itself is hovered or selected, and only that.
// (the tokens themselves, not hex keys of SK_VAR: their warm yellow is also the crossing-marquee fill's hex, which must not follow them)
const GLYPH_HOVER_COLOR = 'var(--sk-glyph-hover, #eab308)';
const GLYPH_SELECTED_COLOR = 'var(--sk-glyph-selected, #ca8a04)';
const SELECTED_JOINT_FILL = 'var(--sk-joint-selected, #76A4E4)';
// UX-20: geometry whose constraint the solver could not satisfy (a conflict) is drawn in the app's error red, the one the over-constrained notice and
// the Design panel's failing-constraint rows use (--sk-error).
const CONFLICT_COLOR = 'var(--sk-error, #ef4444)';
export function skv(color) {
  if (typeof color !== 'string') return color;
  const v = SK_VAR[color];
  return v ? `var(${v}, ${color})` : color;
}

// P3 DOM parameterization: the renderer's app-specific ANCILLARY reaches, factored into a render context so a
// host (e.g. Shaper) can supply its own (or {} to skip). All are no-op-safe + behavior-preserving — the default
// does EXACTLY what the inline blocks did, reading SketchStudio's globals/DOM. draw() takes ctx = defaultRenderCtx
// as a trailing optional param, so existing SketchStudio callers (which pass nothing) stay byte-identical.
export const defaultRenderCtx = {
  // (a) Mount + retune the shared canvas grid (#ui/canvas-grid.js — the ONE grid: GRID_MODE lines/off/points, retuned to
  // the current grid sizes / zoom so strokes don't saturate). `svg` is the canvas draw() was handed; the grid's
  // <defs>/<rect> are created inside it (no longer hardcoded in apps/sketchstudio/index.html).
  updateGrid({ GRID_SIZE, GRID_MAJOR_STEP, lodRatio, unitScale, scale, svg }) {
    try {
      updateGridFromSettings({ svgEl: svg, GRID_SIZE, GRID_MAJOR_STEP, lodRatio, unitScale, scale });
    } catch (_) {}
  },
  // (b) Read the engine's last solve stats (written elsewhere by the solver) for the debug/AI-vision residual labels.
  getSolverStats() {
    return (typeof window !== 'undefined' && window.__lastSolveStats) ? window.__lastSolveStats : null;
  },
  // (c) Inject the one-time debug-joint-label stylesheet into <head> (guarded for headless/test DOM stubs).
  injectDebugStyle() {
    if (typeof document !== 'undefined' &&
        typeof document.getElementById === 'function' &&
        document.head &&
        !document.getElementById('debug-joint-label-style')) {
      const style = document.createElement('style');
      style.id = 'debug-joint-label-style';
      style.innerHTML = `.debug-joint-label { pointer-events: none; }
        svg .debug-joint-label { }
      `;
      document.head.appendChild(style);
    }
  },
};

// TASK 725: the DISPLAY PROFILES of this ONE renderer. A host picks one through its render context (`ctx.display`); a context without one draws
// EDIT_DISPLAY (Design: everything, exactly as before). Each field names one layer of the drawing; false leaves that layer out of the markup:
//   grid           the canvas grid (ctx.updateGrid is not called)
//   axes           the red / green origin axes and a lit reference line
//   points         every point: the origin, the joint dots, the virtual-sharp crosses, the endpoint handle rings, the red origin-coincident discs
//   glyphs         every constraint glyph (coincident, parallel, perpendicular, H / V, tangent, equal, symmetric, midpoint, point-on-line...) and the
//                  snap / inference / constraint-preview glyphs (all drawn through drawUnifiedGlyph / drawConstraintGlyph)
//   construction   construction geometry (shapes with isConstruction)
//   fills          the closed-loop tint, the PROFILE_FILL tint, the profile tints and the invalid-profile outline
//   statusColors   geometry coloured by its constraint status (blue free / black fully constrained / LOCKED_LINE_COLOR); false: every curve is drawn
//                  in the fully-constrained ink (#202020, the --sk-geo-fixed token)
//   debug          the SHOW_DEBUG_OVERLAY labels
// Dimensions (linear, radius / diameter, angle, offset, a pattern's count label: driving and reference) are drawn by every profile.
export const EDIT_DISPLAY = Object.freeze({ grid: true, axes: true, points: true, glyphs: true, construction: true, fills: true, statusColors: true, debug: true });
/** The CLEAN drawing (SketchStudio's Drawing step): the solid geometry and its dimensions only. */
export const CLEAN_DISPLAY = Object.freeze({ grid: false, axes: false, points: false, glyphs: false, construction: false, fills: false, statusColors: false, debug: false });

// TASK 429: the last {total, visible} constraint summary draw() logged (-1 never matches a real count).
let lastLoggedConstraints = { total: -1, visible: -1 };

// THE spot of a tangent's glyph (task 1038, audit 1037 N-C: every tangent draws one): the touch point { x, y } and the unit normal { nx, ny }
// to push the glyph along, or null when an operand is missing. The operands are { line, circle } or shapes [s1, s2] (a line and a circle /
// arc, or two circles / arcs; the Tangent tool's seam and the arc slot store two circular operands as shapes).
//   line + circle / arc: the foot of the perpendicular from the centre onto the line, pushed away from the centre (outside the curve).
//   two circles / arcs: their shared rim joint (an arc slot's corner, a fillet between arcs), else the point on the line of centres; pushed
//   away from the centre of the smaller (outside it, the larger is past the touch point) or, internal (one inside the other), of the larger
//   (outside both).
function tangentGlyphSpot(c, opShapes, opJoints) {
  const shapeOf = (id) => opShapes.find(s => s.id === id);
  const circular = (s) => !!s && (s.type === 'circle' || s.type === 'arc') && !!s.joints && s.joints.length >= 1;
  const pair = c.line && c.circle ? [shapeOf(c.line), shapeOf(c.circle)] : Array.isArray(c.shapes) && c.shapes.length === 2 ? c.shapes.map(shapeOf) : [];
  if (pair.length !== 2 || !pair[0] || !pair[1]) return null;
  const lineShape = pair.find(s => s.type === 'line');
  if (lineShape) {
    const circleShape = pair.find(s => s !== lineShape);
    if (!circular(circleShape) || !lineShape.joints) return null;
    const la = opJoints.get(lineShape.joints[0]); const lb = opJoints.get(lineShape.joints[1]); const center = opJoints.get(circleShape.joints[0]);
    if (!la || !lb || !center) return null;
    const { nx, ny } = perpendicularNormal(la, lb);
    const ldx = lb.x - la.x, ldy = lb.y - la.y, ll = ldx * ldx + ldy * ldy;
    const tt = ll > 1e-9 ? ((center.x - la.x) * ldx + (center.y - la.y) * ldy) / ll : 0.5;
    const tx = la.x + ldx * tt, ty = la.y + ldy * tt;
    const side = ((center.x - tx) * nx + (center.y - ty) * ny) > 0 ? -1 : 1;
    return { x: tx, y: ty, nx: nx * side, ny: ny * side };
  }
  if (!pair.every(circular)) return null;
  const ops = pair.map(s => {
    const centre = opJoints.get(s.joints[0]);
    const rim = s.type === 'arc' && s.joints.length >= 2 ? opJoints.get(s.joints[1]) : null;
    return { s, centre, r: typeof s.radius === 'number' ? s.radius : (centre && rim ? getDist(centre, rim) : 0) };
  });
  if (!ops[0].centre || !ops[1].centre) return null;
  const internal = c.branch === 'internal';
  const [small, large] = ops[1].r < ops[0].r ? [ops[1], ops[0]] : [ops[0], ops[1]];
  const away = internal ? large : small;   // the centre the glyph is pushed away from
  const sharedId = ops[0].s.type === 'arc' && ops[1].s.type === 'arc' ? ops[0].s.joints.slice(1).find(id => ops[1].s.joints.slice(1).includes(id)) : undefined;
  let touch = sharedId !== undefined ? opJoints.get(sharedId) : null;
  if (!touch) { // on the line of centres: r from `away` toward the other centre (external: `away` is the smaller; internal: the larger)
    const other = away === small ? large : small;
    const dx = other.centre.x - away.centre.x, dy = other.centre.y - away.centre.y, d = Math.hypot(dx, dy);
    const ux = d > 1e-12 ? dx / d : 1, uy = d > 1e-12 ? dy / d : 0;
    touch = { x: away.centre.x + ux * away.r, y: away.centre.y + uy * away.r };
  }
  const nx = touch.x - away.centre.x, ny = touch.y - away.centre.y, nl = Math.hypot(nx, ny);
  return nl > 1e-12 ? { x: touch.x, y: touch.y, nx: nx / nl, ny: ny / nl } : { x: touch.x, y: touch.y, nx: 0, ny: -1 };
}

function radiusLabelPos(c, center, offset) {
  if (c && c.__pos) return { x: c.__pos.x, y: c.__pos.y };
  const legacy = (c && c.labelPos && !Number.isFinite(c.labelAngle)) ? polarPointToParams(center, c.labelPos) : null;
  const effOffset = legacy ? legacy.offset : offset;
  const angle = Number.isFinite(c.labelAngle) ? c.labelAngle : (legacy ? legacy.labelAngle : 0);
  return { x: center.x + Math.cos(angle) * effOffset, y: center.y + Math.sin(angle) * effOffset };
}

function radiusDimInfoFor(c, j1, j2, opJoints, opShapes, offset) {
  const center = j1;
  const shape = opShapes.find(s => s.id === c.shape);
  const arcStart = (shape && shape.type === 'arc' && shape.joints && shape.joints[1]) ? opJoints.get(shape.joints[1]) : null;
  const actualRadius = (shape && typeof shape.radius === 'number') ? shape.radius : (arcStart ? getDist(center, arcStart) : 0);
  const radius = actualRadius;
  const isPlacing = !!c.__placing;
  const isDrivenFlag = !!(c.isDriven || c.driven);
  const hasValue = (typeof c.value === 'number');
  const actualVal = c.isDiameter ? actualRadius * 2 : actualRadius;
  const valToShow = (!isDrivenFlag && !isPlacing && hasValue) ? c.value : actualVal;
  const displayVal = formatConstraintValue(c, { value: valToShow, isPlacing });
  const legacyRad = (c.labelPos && !Number.isFinite(c.labelAngle)) ? polarPointToParams(center, c.labelPos) : null;
  const angle = Number.isFinite(c.labelAngle) ? c.labelAngle : (legacyRad ? legacyRad.labelAngle : (j2 ? Math.atan2(j2.y - center.y, j2.x - center.x) : 0));
  const { x: labelX, y: labelY } = radiusLabelPos(c, center, offset);
  return { center, shape, radius, isPlacing, isDrivenFlag, displayVal, angle, labelX, labelY };
}

function linearDimGeomFor(c, j1, j2, defaultOffset, scaleFn, boxMode) {
  const frame = linearDimFrame(c, j1, j2);
  const { dimMode, len, ax: adx, ay: ady, nx, ny } = frame;
  const legacy = (c && c.labelPos) ? linearPointToParams(frame, c.labelPos) : null;
  const offset = legacy ? legacy.offset : defaultOffset;
  const hasSlide = Number.isFinite(c.labelSlide) || !!legacy;
  const slide = legacy ? legacy.labelSlide : (Number.isFinite(c.labelSlide) ? c.labelSlide : 0);
  const isPlacing = !!c.__placing;
  const isDrivenFlag = !!(c.isDriven || c.driven);
  const hasValue = (typeof c.value === 'number');

  let projDist, ext1End, ext2End;
  if (dimMode === 'horizontal') {
    projDist = Math.abs(j2.x - j1.x);
    const dimY = frame.mid.y + offset;
    ext1End = { x: j1.x, y: dimY };
    ext2End = { x: j2.x, y: dimY };
  } else if (dimMode === 'vertical') {
    projDist = Math.abs(j2.y - j1.y);
    const dimX = frame.mid.x + offset;
    ext1End = { x: dimX, y: j1.y };
    ext2End = { x: dimX, y: j2.y };
  } else {
    projDist = len;
    ext1End = { x: j1.x + nx * offset, y: j1.y + ny * offset };
    ext2End = { x: j2.x + nx * offset, y: j2.y + ny * offset };
  }

  const valToShow = (!isDrivenFlag && !isPlacing && hasValue) ? c.value : projDist;
  const displayVal = formatConstraintValue(c, { value: valToShow, isPlacing });
  const ext1Start = { x: j1.x, y: j1.y };
  const ext2Start = { x: j2.x, y: j2.y };
  const dimLineStart = ext1End;
  const dimLineEnd = ext2End;

  let { x: annotX, y: annotY } = (c && c.__pos)
    ? { x: c.__pos.x, y: c.__pos.y }
    : linearParamsToPoint(frame, offset, slide);

  const narrow = isNarrowDim(Math.hypot(dimLineEnd.x - dimLineStart.x, dimLineEnd.y - dimLineStart.y), scaleFn(1));
  if (narrow && !hasSlide && !(c && c.__pos)) {
    const alongHalf = boxMode ? Math.abs(adx) * scaleFn(20) + Math.abs(ady) * scaleFn(9) : dimTextWidth(displayVal, scaleFn(11)) / 2;
    const reach = scaleFn(DIM_ARROW_PX + DIM_NARROW_STUB_PX) + alongHalf;
    annotX = dimLineEnd.x + adx * reach;
    annotY = dimLineEnd.y + ady * reach;
  }
  return { displayVal, nx, ny, annotX, annotY, ext1Start, ext1End, ext2Start, ext2End, dimLineStart, dimLineEnd, adx, ady, narrow, centred: false };
}

function angleDimGeomFor(c, opJoints, opShapes) {
  if (!c || c.type !== CONSTRAINT_TYPES.ANGLE || !c.shapes || c.shapes.length !== 2) return null;
  const s1 = opShapes.find(s => s.id === c.shapes[0]);
  const s2 = opShapes.find(s => s.id === c.shapes[1]);
  if (!s1 || !s2 || !s1.joints || !s2.joints) return null;
  const j1 = opJoints.get(s1.joints[0]), j2 = opJoints.get(s1.joints[1]);
  const j3 = opJoints.get(s2.joints[0]), j4 = opJoints.get(s2.joints[1]);
  if (!j1 || !j2 || !j3 || !j4) return null;
  const int = getLineIntersection(j1, j2, j3, j4);
  if (!int) return null;
  const legacyAngle = (c.labelPos && !Number.isFinite(c.labelAngle)) ? polarPointToParams(int, c.labelPos) : null;
  const radius = legacyAngle ? Math.max(0.01, legacyAngle.offset) : (Number.isFinite(c.offset) ? Math.max(0.01, c.offset) : (SolverConfig.ANGLE_OFFSET || 40));
  const a1 = Math.atan2(j2.y - j1.y, j2.x - j1.x);
  const a2 = Math.atan2(j4.y - j3.y, j4.x - j3.x);
  const { start: startAngle, end: endAngle } = (c.isDriven || c.driven)
    ? angleDimensionSector(a1, a2, angleLabelAngle(c, int, a1, a2), null)
    : angleSectorArc(angleSectorOf(c), a1, a2);
  const bisect = (startAngle + endAngle) / 2;
  const theta = Number.isFinite(c.labelAngle) ? c.labelAngle : (legacyAngle ? legacyAngle.labelAngle : bisect);
  const labelX = int.x + Math.cos(theta) * radius;
  const labelY = int.y + Math.sin(theta) * radius;
  let delta = endAngle - startAngle;
  while (delta < 0) delta += Math.PI * 2;
  while (delta >= Math.PI * 2) delta -= Math.PI * 2;
  const isPlacing = !!c.__placing;
  const isDrivenFlag = !!(c.isDriven || c.driven);
  const hasValue = (typeof c.value === 'number');
  const currentAngleDeg = delta * 180 / Math.PI;
  const currentAngleShown = (currentAngleDeg > 180) ? (360 - currentAngleDeg) : currentAngleDeg;
  const valToShow = (!isDrivenFlag && !isPlacing && hasValue) ? c.value : currentAngleShown;
  const displayVal = formatConstraintValue(c, { value: valToShow, isPlacing });
  return { int, radius, startAngle, endAngle, theta, labelX, labelY, delta, isPlacing, isDrivenFlag, displayVal };
}

function patternDimItemsFor(sc, c, scaleFn) {
  // TASK 694: Fusion draws no dimension for a pattern's values (advisor's API run): the label stays, and shows Fusion's formula mark when a value it
  // shows is driven by a formula (the same 'fx: ' as a dimension label, formatConstraintValue)
  const fx = (...slots) => (slots.some((s) => c.expressions && c.expressions[s]) ? 'fx: ' : '');
  const items = c.type === CONSTRAINT_TYPES.CIRCULAR_PATTERN
    ? patternHandles(sc, c).map((h) => ({ x: h.point.x + scaleFn(34), y: h.point.y - scaleFn(26), text: `${fx('quantity', 'angle')}${c.quantity} × ${angleText(c.angle, { show: 'deg' })}${c.symmetric ? ' sym' : ''}` }))
    : patternHandles(sc, c).map((h) => ({
        x: h.point.x + h.dir.x * (h.extent + scaleFn(70)),
        y: h.point.y + h.dir.y * (h.extent + scaleFn(70)),
        text: `${fx(`quantity${h.k + 1}`, `distance${h.k + 1}`)}${c.quantity[h.k]} × ${formatLenLabel(Math.abs(c.distanceType === 'total' ? c.distance[h.k] : patternSpacing(c, h.k)))}${c.distanceType === 'total' ? ' extent' : ''}`,
      }));
  return items.map((it) => ({ ...it, w: scaleFn(Math.max(50, 7 * it.text.length + 10)) }));
}

function placeDimLabelFor(cx, cy, dirX, dirY, text, { scaleFn, boxMode, boxW = scaleFn(40), centred = false, textColor = '#2563eb', dimFont = '', dimTextAttrs = '', outward } = {}) {
  const fontPx = scaleFn(11);
  const textAttrs = boxMode ? dimTextAttrs : `style="fill:${skv(textColor)}"`;
  const base = `text-anchor="middle" font-size="${fontPx}" ${dimFont}${textAttrs}`;
  if (boxMode) return { attrs: `x="${cx}" y="${cy + scaleFn(4)}" ${base}`, bounds: centredRect(cx, cy, boxW, scaleFn(18)), rect: axisRect(cx, cy, boxW, scaleFn(18)) };
  if (dirX === null) return { attrs: `x="${cx}" y="${cy + scaleFn(4)}" ${base}`, bounds: centredRect(cx, cy, dimTextWidth(text, fontPx), fontPx), rect: axisRect(cx, cy, dimTextWidth(text, fontPx), fontPx) };
  const p = (centred ? placeDimTextCentred : placeDimText)({ cx, cy, dirX, dirY, text, fontPx, gap: scaleFn(DIM_TEXT_GAP_PX), outward });
  const rot = p.deg ? ` transform="rotate(${p.deg} ${p.x} ${p.y})"` : '';
  return { attrs: `x="${p.x}" y="${p.y}"${rot} ${base}`, bounds: p.bounds, rect: p.rect };
}

/**
 * Axis-aligned world bounds `{ minX, minY, maxX, maxY }` covering all visible `.dim-label` boxes rendered for `state`
 * at `zoom` (world units per screen px), or `null` when no visible dimension labels exist.
 */
export function computeDimLabelBounds(state, zoom = 0) {
  if (!state || !state.joints || !Array.isArray(state.constraints) || state.constraints.length === 0) return null;
  const scaleFn = (px) => px * zoom;
  const boxMode = SettingsManager.get('DIM_LABEL_BOX') !== false;
  const hidden = hiddenSketchIds(state);
  const joints = state.joints;
  const shapes = state.shapes || [];
  const opJoints = sceneJoints(joints);
  const opShapes = sceneShapes(shapes);
  const constraints = state.constraints;
  const shapeById = new Map(opShapes.map((s) => [s.id, s]));
  const sc = { joints: opJoints, shapes: opShapes, constraints };
  const isConstraintHidden = (c) => {
    if (c.__visible === false) return true;
    if (!hidden.size) return false;
    if (isPatternConstraint(c)) {
      const sIds = c.sources && c.sources.shapes;
      return Array.isArray(sIds) && sIds.length > 0 && sIds.every((id) => { const sh = shapeById.get(id); return sh && hidden.has(sketchOf(sh)); });
    }
    if (Array.isArray(c.joints) && c.joints.length > 0) {
      return c.joints.every((jid) => { const j = joints.get(jid); return j && hidden.has(sketchOf(j)); });
    }
    if (c.shape) { const sh = shapeById.get(c.shape); return !!sh && hidden.has(sketchOf(sh)); }
    if (Array.isArray(c.shapes) && c.shapes.length > 0) {
      return c.shapes.every((id) => { if (id == null) return true; const sh = shapeById.get(id); return sh && hidden.has(sketchOf(sh)); }); // TASK 1046: a deleted offset piece is null
    }
    return false;
  };

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let hasLabel = false;
  const padPx = boxMode ? 1.5 : 4; // covers rect stroke or SVG text ascenders/descenders beyond 0.8em
  const addBox = (b, text = '') => {
    if (!b) return;
    let x0 = b.x0, y0 = b.y0, x1 = b.x1, y1 = b.y1;
    if (boxMode && text) {
      const textW = dimTextWidth(text, scaleFn(11));
      const curW = x1 - x0;
      if (textW > curW) {
        const extra = (textW - curW) / 2;
        x0 -= extra; x1 += extra;
      }
      y0 -= scaleFn(1); y1 -= scaleFn(1); // dimLabelRect shifts rect -zoom vertically
    }
    const pad = scaleFn(padPx);
    if (x0 - pad < minX) minX = x0 - pad;
    if (y0 - pad < minY) minY = y0 - pad;
    if (x1 + pad > maxX) maxX = x1 + pad;
    if (y1 + pad > maxY) maxY = y1 + pad;
    hasLabel = true;
  };

  for (const c of constraints) {
    if (!c || isConstraintHidden(c)) continue;
    if (isPatternConstraint(c)) {
      for (const it of patternDimItemsFor(sc, c, scaleFn)) {
        addBox(placeDimLabelFor(it.x, it.y, null, null, it.text, { scaleFn, boxMode: false, boxW: it.w }).bounds, it.text);
        if (boxMode) addBox(centredRect(it.x, it.y, it.w, scaleFn(18)), it.text);
      }
      continue;
    }
    if (c.type === CONSTRAINT_TYPES.DISTANCE || (c.type === CONSTRAINT_TYPES.OFFSET && c.dimensioned !== false)) {
      const { j1, j2 } = resolveDimEndpoints(c, opJoints, opShapes);
      if (!j1) continue;
      const offset = Number.isFinite(c.offset) ? c.offset : (SolverConfig.DIMENSION_OFFSET || 30);
      if (c.isRadius) {
        const r = radiusDimInfoFor(c, j1, j2, opJoints, opShapes, offset);
        addBox(placeDimLabelFor(r.labelX, r.labelY, Math.cos(r.angle), Math.sin(r.angle), r.displayVal, { scaleFn, boxMode, boxW: scaleFn(50) }).bounds, r.displayVal);
      } else if (j2) {
        const g = linearDimGeomFor(c, j1, j2, offset, scaleFn, boxMode);
        addBox(placeDimLabelFor(g.annotX, g.annotY, g.adx, g.ady, g.displayVal, { scaleFn, boxMode, centred: g.centred }).bounds, g.displayVal);
      }
    } else if (c.type === CONSTRAINT_TYPES.ANGLE && c.shapes && c.shapes.length === 2) {
      const a = angleDimGeomFor(c, opJoints, opShapes);
      if (!a) continue;
      addBox(placeDimLabelFor(a.labelX, a.labelY, -Math.sin(a.theta), Math.cos(a.theta), a.displayVal, { scaleFn, boxMode, outward: { x: Math.cos(a.theta), y: Math.sin(a.theta) } }).bounds, a.displayVal);
    }
  }
  return hasLabel ? { minX, minY, maxX, maxY } : null;
}

/**
 * Single point-visibility rule (Fusion-style):
 * hidden follower duplicates are skipped; a regular point is drawn only if it is
 * hovered, selected, active snap target, an open curve end, an arc/circle center, or a lone point.
 */
export function isPointVisible({ isHovered, isSelected, isActiveSnap, isOpenEnd, isCenter, isLone, isHiddenFollower }) {
  if (isHiddenFollower) return false;
  return !!(isHovered || isSelected || isActiveSnap || isOpenEnd || isCenter || isLone);
}

// TASK 661 / 756: write the --sk-inactive-sketch-opacity token (the .sketch-inactive rule, sketcher.css) on `el` from its ONE source, the
// INACTIVE_SKETCH_OPACITY setting (percent). draw() writes it on its render target; a host layer that draws Design geometry itself
// (Pen Plotter's static underlay: what lies outside an entered user group) writes it on that layer.
export function setInactiveOpacityToken(el) {
  const v = Number(SettingsManager.get('INACTIVE_SKETCH_OPACITY'));
  if (el && el.style) el.style.setProperty('--sk-inactive-sketch-opacity', String((Number.isFinite(v) ? v : 33) / 100));
}

export function draw(joints, shapes, svg, active, snapTarget, constraints=[], selectedJoints=new Set(), selectedConstraints=new Set(), currentTool=null, inference=null, selectedShapes=new Set(), hoveredShape=null, hoveredJoint=null, hoveredConstraint=null, activeSnap=null, tempMousePos=null, isDragging=false, renderTarget, ctx=defaultRenderCtx){ 
  // Update cursor based on tool
  if (svg) {
    updateCursor(svg, currentTool);
  }

  // Analyze constraint status for visualization (Green/Black/Blue)
  // Filter out driven dimensions (reference only) so they don't affect DOF calculation
  const activeConstraints = constraints.filter(c => !c.isDriven && !c.driven);
  // TASK 752: the user groups: a member of a group that is not entered has its block's DOF. TASK 756: read through ctx.getGroups (the state
  // holding groups / enteredGroupId / hoverOwner), which every app's Design canvas declares (sketch-canvas.js, SketchStudio design-canvas.js);
  // a render without it (Drawing) has no groups, no entered group and no hover. ONE read, used for the DOF colours, the dimming and the hover.
  const groupState = ctx.getGroups ? ctx.getGroups() : null;
  const { fixedJoints, constrainedJoints, fixedShapes, constrainedShapes, jointDOFs, lockedAxisX, lockedAxisY, radialLocked, dofSources } = analyzeConstraintStatus({ joints, shapes, constraints: activeConstraints, groups: groupState && groupState.groups, enteredGroupId: groupState && groupState.enteredGroupId });

  // Accumulate SVG markup and set once at the end to avoid partial-frame renders
  const out = new MarkupLayers();
  // TASK 661: an inactive sketch's drawing is dimmed (Fusion's way of showing which sketch is being edited). Only a host that names its active
  // sketch (ctx.getActiveSketchId) dims; `dimUnless*` set which sketch the markup pushed next belongs to (null = full strength): its entity is
  // not in the active sketch and is not lit (hovered / selected / bound by the hovered or selected constraint stays fully visible).
  const dimsSketches = typeof ctx.getActiveSketchId === 'function';
  const activeSketchState = { activeSketchId: (dimsSketches && ctx.getActiveSketchId()) || DEFAULT_SKETCH_ID };
  // TASK 751: while the Select tool has ENTERED a user group (#core/group-model.js), the geometry outside that group draws dimmed the same
  // way (the same run, the same --sk-inactive-sketch-opacity token), unless lit (groupState: read once above).
  const insideShapes = groupState ? enteredShapes(groupState) : null; // TASK 756: the one answer Pen Plotter's static layer reads too
  const insideJoints = insideShapes ? new Set(shapes.filter((s) => insideShapes.has(s.id)).flatMap((s) => (s.joints || []).map((jid) => joints.get(jid)))) : null;
  const outsideEntered = (entity) => !!insideShapes && !insideJoints.has(entity) && !(entity.id !== undefined && insideShapes.has(entity.id));
  const dimUnlessLit = (entity, lit) => { out.dim = (!lit && entity && ((dimsSketches && !inActiveSketch(activeSketchState, entity)) || outsideEntered(entity))) ? sketchOf(entity) : null; };
  // A constraint / dimension belongs to its sketch (the origin belongs to none); one spanning sketches shows with each, so it dims only when the active sketch is none of them.
  const dimConstraintUnlessLit = (c, lit) => {
    out.dim = null;
    if (!dimsSketches || lit || !c || c.__isPreview) return;
    // a pattern (task 658) names its operands in `sources.shapes`; its label belongs to the sketch of those
    const operands = isPatternConstraint(c) ? { shapes: c.sources.shapes } : { ...c, joints: (c.joints || []).filter((id) => id !== ORIGIN_JOINT_ID) };
    const own = constraintSketch(operands, { joints, shapes });
    const ids = own instanceof Set ? [...own] : (own ? [own] : []);
    if (ids.length && !ids.includes(activeSketchState.activeSketchId)) out.dim = ids[0];
  };
  // Constraint / dimension OPERANDS (the shapes and joints a constraint names) are resolved through the scene (task 539): the real containers
  // read live + the two built-in reference lines. Shape DRAWING loops stay on `shapes` / `joints`, so an axis is never drawn as geometry.
  const opJoints = sceneJoints(joints), opShapes = sceneShapes(shapes);
  // Container for overlays that must be drawn last (ensures top-most stacking)
  let lateOverlay = '';
  const show = ctx.display || EDIT_DISPLAY; // TASK 725: the display profile (which layers of the drawing are drawn)
  // UX-20: the shapes bound by a constraint the geometry does not satisfy now (hover / selection still win over this colour)
  const conflictShapes = new Set();
  if (show.statusColors) for (const c of unsatisfiedConstraints(activeConstraints, joints, shapes)) constraintTargets(c, shapes).shapes.forEach((id) => conflictShapes.add(id));
  // Calculate zoom factor to keep stroke widths constant in screen space
  const vb = svg.viewBox.baseVal;
  const rect = svg.getBoundingClientRect();
  const zoomX = vb.width / rect.width;
  const zoomY = vb.height / rect.height;
  const zoom = Math.max(zoomX, zoomY); // Use larger zoom to ensure visibility
  
  // Base sizes in screen pixels - will be scaled by inverse zoom
  // Read UI-configurable multipliers from SettingsManager so user changes apply immediately
  const getNum = (key, fallback) => {
    const v = Number(SettingsManager.get(key));
    return Number.isFinite(v) ? v : fallback;
  };
  const LINE_STROKE_MULT = Math.max(0.25, getNum('LINE_STROKE', 1.0));
  const SELECTION_FEEDBACK_MULT = Math.max(0.1, getNum('SELECTION_FEEDBACK_MULT', 2));
  const HOVER_FEEDBACK_MULT = Math.max(0.1, getNum('HOVER_FEEDBACK_MULT', 3));
  const JOINT_STROKE_MULT = Math.max(0.25, getNum('JOINT_STROKE_MULT', 1.0));
  const { GRID_SIZE, GRID_MAJOR_STEP, lodRatio, unitScale } = gridSpacingFromSettings(SettingsManager, docUnit());
  const getStr = (key, fallback) => { const v = SettingsManager.get(key); return typeof v === 'string' && v ? v : fallback; };
  const PROFILE_FILL_ON = getStr('PROFILE_FILL', 'off') === 'on';
  const LOCKED_LINE_COLOR = getStr('LOCKED_LINE_COLOR', ''); // '' = a locked line looks like any fully constrained one
  const DIM_LABEL_BOX = SettingsManager.get('DIM_LABEL_BOX') !== false;
  const LABEL_FONT_FAMILY = getStr('LABEL_FONT_FAMILY', ''); // '' = no font-family attribute (inherits the host's font)
  const DIM_FONT = LABEL_FONT_FAMILY ? `font-family="${LABEL_FONT_FAMILY}" ` : '';
  const HOVER_COLOR = '#017AFD'; // not a setting: skv() maps this hex to the shared --sk-selection token
  const JOINT_RING = '#333333'; // ring of a point at rest: skv() maps it to --sk-joint-ring
  const JOINT_RING_HOVER = 'var(--sk-joint-ring-hover, #000000)'; // hovered point (not in SK_VAR: that map is by hex and #000000 is used elsewhere)

  const BASE_LINE_STROKE = 6 * LINE_STROKE_MULT;
  const BASE_LINE_STROKE_SELECTED = BASE_LINE_STROKE * SELECTION_FEEDBACK_MULT;
  const BASE_LINE_STROKE_HOVERED = BASE_LINE_STROKE * HOVER_FEEDBACK_MULT;
  const BASE_JOINT_RADIUS = pointMarkRadiusPx(); // screen px (JOINT_RADIUS down to 0.1 => base >= 0.4), the pick's point ring too
  const BASE_JOINT_STROKE = BASE_LINE_STROKE * JOINT_STROKE_MULT;
  const BASE_JOINT_STROKE_SELECTED = BASE_JOINT_STROKE * SELECTION_FEEDBACK_MULT;
  const BASE_JOINT_STROKE_HOVERED = BASE_JOINT_STROKE * HOVER_FEEDBACK_MULT;
  
  // --- UNIFIED VISUAL CONFIGURATION (Screen Pixels) ---
  // SYMBOL_SIZE_PX is the icon size (screen px) of an outlined glyph (its longer side)
  const SYMBOL_SIZE_PX = getNum('GLYPH_SYMBOL_SIZE_PX', 20);       // Icon size (screen px)
  const GLYPH_OUTLINE_PX = getNum('GLYPH_OUTLINE_PX', 1);     // Fusion glyph outline width (screen px)
  const INFERENCE_SIZE_PX = getNum('GLYPH_INFERENCE_SIZE_PX', 24);    // Inference hint icon size
  const GLYPH_OFFSET_PX = getNum('GLYPH_OFFSET_PX', 40);      // Offset from joints/shapes (increased to avoid overlap)
  const TANGENT_GLYPH_OFFSET_PX = 6;                          // A tangent glyph sits this far (screen px) off its tangency point, outside the curve

  // Dimension value label: a filled box with white bold text (default), or — DIM_LABEL_BOX off — plain text in the
  // dimension colour straight on the dimension line.
  const dimLabelRect = (cx, cy, w, h, rx, strokeColor, strokeW) => (DIM_LABEL_BOX
    ? `<rect x="${cx - w/2}" y="${cy - h/2 - zoom}" width="${w}" height="${h}" style="fill:${skv('#9ca3af')}; stroke:${skv(strokeColor)}" fill-opacity="0.9" rx="${rx}" stroke-width="${strokeW}"/>`
    : '');
  const DIM_TEXT_ATTRS = DIM_LABEL_BOX ? `style="fill:${skv('white')}" font-weight="bold"` : `style="fill:${skv('#2563eb')}"`;

  // Scale function to convert screen-space sizes to world-space
  const scale = (screenSize) => screenSize * zoom;
  // THE mark of a point (a joint): its disc at the point size and the point ring width (TASK 1034: shared by the joints and a session's held picks)
  const pointMark = (p, fill, stroke) => `<circle cx="${p.x}" cy="${p.y}" r="${scale(BASE_JOINT_RADIUS)}" style="cursor:pointer; fill:${skv(fill)}; stroke:${skv(stroke)}" stroke-width="${scale(BASE_JOINT_STROKE)}"/>`;
  
  // Dash pattern size constants in screen pixels (converted to world units with scale())
  const DASH_LENGTH_PX = getNum('DASH_LENGTH_PX', 8);    // Length of dashes in screen pixels
  const DASH_GAP_PX = getNum('DASH_GAP_PX', 8);       // Length of gaps in screen pixels
  
  // Derived sizes
  // glyphSize kept for legacy scale relationships in some calculations (kept similar to prior behavior)
  const glyphSize = scale(9.72);
  // Icon pixel size for sprite use (world-space units derived from screen pixels)
  const ICON_PX = scale(SYMBOL_SIZE_PX); // smaller white icon inside the blue circle
  const INFERENCE_ICON_PX = scale(INFERENCE_SIZE_PX); // inference sprite world size

  // Build coincident clusters so closed shapes treat coincident joints as sealed
  const clusterParent = new Map();
  const clusterMembers = new Map();
  const clusterPos = new Map();
  const findCluster = (id) => {
    if (!clusterParent.has(id)) clusterParent.set(id, id);
    const p = clusterParent.get(id);
    if (p !== id) {
      const root = findCluster(p);
      clusterParent.set(id, root);
      return root;
    }
    return p;
  };
  const unionCluster = (a, b) => {
    const ra = findCluster(a);
    const rb = findCluster(b);
    if (ra !== rb) clusterParent.set(rb, ra);
  };

  for (const id of joints.keys()) findCluster(id);
  for (const c of constraints) {
    if (c.type !== CONSTRAINT_TYPES.COINCIDENT || !c.joints || c.joints.length < 2) continue;
    const base = c.joints[0];
    for (let i = 1; i < c.joints.length; i++) unionCluster(base, c.joints[i]);
  }

  for (const id of joints.keys()) {
    const root = findCluster(id);
    if (!clusterMembers.has(root)) clusterMembers.set(root, []);
    clusterMembers.get(root).push(id);
  }
  for (const [root, members] of clusterMembers.entries()) {
    let sx = 0; let sy = 0; let count = 0;
    for (const id of members) {
      const j = joints.get(id);
      if (!j) continue;
      sx += j.x; sy += j.y; count++;
    }
    if (count > 0) clusterPos.set(root, { x: sx / count, y: sy / count });
  }
  const getClusterLeader = (id) => findCluster(id);

  // Helper: Build data-* attributes for constraint glyphs for hit-testing
  function buildDataAttrs(c){
    if(!c) return '';
    const parts = [];
    parts.push(`data-ctype="${c.type}"`);
    if(c.joints && c.joints.length >= 2){ parts.push(`data-cj0="${c.joints[0]}"`); parts.push(`data-cj1="${c.joints[1]}"`); }
    if(c.joint) parts.push(`data-cjoint="${c.joint}"`);
    if(c.shape) parts.push(`data-cshape="${c.shape}"`);
    if(c.shapes && c.shapes.length >= 2){ parts.push(`data-cs0="${c.shapes[0]}"`); parts.push(`data-cs1="${c.shapes[1]}"`); }
    if(c.line) parts.push(`data-cline="${c.line}"`);
    if(c.circle) parts.push(`data-ccircle="${c.circle}"`);
    if(c.joints && c.joints.length > 2) parts.push(`data-cjoints="${c.joints.join(',')}"`);
    return parts.join(' ');
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // LOCAL HELPERS — extracted from repeated inline patterns
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Get construction style attributes for shapes.
   * Construction shapes use dashed orange lines with reduced opacity.
   */
  function getConstructionStyles(shape, strokeWidth, strokeColor, scale) {
    if (!shape.isConstruction) {
      return { attr: '', strokeW: strokeWidth, color: strokeColor };
    }
    return {
      attr: ` stroke-dasharray="${scale(DASH_LENGTH_PX)},${scale(DASH_GAP_PX)}" stroke-opacity="0.5"`,
      strokeW: strokeWidth * 0.8,
      color: '#f97316' // Orange for construction
    };
  }

  /**
   * Determine interaction state for constraint glyphs (hover/selection).
   * @param {object} c - Constraint object
   * @param {object} highlight - Current highlight state {kind, id}
   * @param {Set} selectedConstraints - Set of selected constraints
   * @param {boolean} preview - Is this a preview constraint?
   * @param {object} opts - Options {parent?: constraint}
   * @returns {{isHovered: boolean, isSelected: boolean, active: boolean}}
   */
  function getConstraintInteraction(c, highlight, selectedConstraints, preview, opts = {}) {
    const isHovered = !preview && highlight.kind === 'constraint'
      && (highlight.id === c || (opts.parent && highlight.id === opts.parent));
    const isSelected = !preview && selectedConstraints && selectedConstraints.has(c);
    return { isHovered, isSelected, active: isHovered || isSelected };
  }

  // --- Dimension geometry, shared by the dimension drawing below and the glyph/label overlap rule ---
  const resolveDimEnds = (c) => resolveDimEndpoints(c, opJoints, opShapes);
  const linearDimGeom = (c, j1, j2, defaultOffset) => linearDimGeomFor(c, j1, j2, defaultOffset, scale, DIM_LABEL_BOX);
  const placeDimLabel = (cx, cy, dirX, dirY, text, boxW = scale(40), centred = false, textColor = '#2563eb', outward) =>
    placeDimLabelFor(cx, cy, dirX, dirY, text, { scaleFn: scale, boxMode: DIM_LABEL_BOX, boxW, centred, textColor, dimFont: DIM_FONT, dimTextAttrs: DIM_TEXT_ATTRS, outward });

  // The thin dimension lines a moved or narrow value needs (see dimension-lead.js): an extension of the dimension line and/or
  // a leader to the text. Both stay out of the markup when the value sits where it normally does.
  const leadLines = (lead, strokeColor, visualOpacity, cIdx = null) => [lead.extension, lead.leader].filter(Boolean).map(s =>
    `<line class="dim-lead" x1="${s.x1}" y1="${s.y1}" x2="${s.x2}" y2="${s.y2}" style="stroke:${skv(strokeColor)}" stroke-width="${scale(1)}" stroke-opacity="${visualOpacity}"${cIdx != null ? ` data-constraint-idx="${cIdx}"` : ''}/>`);

  // Fusion: the dimension labels no glyph may cover (see freeGlyphSpot). Default keeps its glyph positions untouched.
  const dimLabelBounds = [];
  {
    for (const c of constraints) {
      if (c.type !== CONSTRAINT_TYPES.DISTANCE && (c.type !== CONSTRAINT_TYPES.OFFSET || c.dimensioned === false)) continue;
      const { j1, j2 } = resolveDimEnds(c);
      if (!j1) continue;
      const offset = Number.isFinite(c.offset) ? c.offset : (SolverConfig.DIMENSION_OFFSET || 30);
      if (c.isRadius) {
        const p = radiusLabelPos(c, j1, offset);
        const ang = Number.isFinite(c.labelAngle) ? c.labelAngle : Math.atan2(p.y - j1.y, p.x - j1.x);
        dimLabelBounds.push(placeDimLabel(p.x, p.y, Math.cos(ang), Math.sin(ang), formatConstraintValue(c, { value: typeof c.value === 'number' ? c.value : 0 }), scale(50)).bounds);
      } else if (j2) {
        const g = linearDimGeom(c, j1, j2, offset);
        dimLabelBounds.push(placeDimLabel(g.annotX, g.annotY, g.adx, g.ady, g.displayVal, undefined, g.centred).bounds);
      }
    }
  }

  // Unified glyph drawing helper - background first, icon last (ensures consistent layering)
  const drawUnifiedGlyph = (c, x, y, iconId = null, rotateDeg = 0, opts = {}) => {
    if (!show.glyphs) return; // TASK 725: the clean profile draws no glyph
    if (dimLabelBounds.length) ({ x, y } = freeGlyphSpot(x, y, ICON_PX, dimLabelBounds, ICON_PX / 2));
    // c may be null for non-constraint uses (inference previews)
    const isPreview = !!(opts.isPreview || (c && c.__isPreview));
    const isHovered = !isPreview && c && highlight.kind === 'constraint' && (highlight.id === c || (opts.parent && highlight.id === opts.parent));
    const isSelected = !isPreview && c && selectedConstraints && selectedConstraints.has(c);

    // Sync pos for hit testing if we have a constraint object
    try{ if(c) c.glyphPos = { x, y }; }catch(_){ }

    // A: an invisible hit element (the icon's outlines with a transparent pick-pad stroke, fusion-glyphs glyphHitMarkup) keeps the DOM hit area of the glyph group (pointer-events:all); the pick itself (hover-manager glyphAt) is geometric.
    const hitDisc = glyphHitMarkup(c && c.type, ICON_PX, SYMBOL_SIZE_PX, GLYPH_OUTLINE_PX);

    // B: Top layer: the outlined icon (white fill, dark outline that turns the hover / selection colour with a thicker stroke; no halo disc)
    const iconOutlinePx = isPreview
      ? GLYPH_OUTLINE_PX
      : isHovered
        ? GLYPH_OUTLINE_PX * HOVER_FEEDBACK_MULT
        : isSelected
          ? GLYPH_OUTLINE_PX * SELECTION_FEEDBACK_MULT
          : GLYPH_OUTLINE_PX;
    const icon = fusionGlyphMarkup(c && c.type, ICON_PX, SYMBOL_SIZE_PX, iconOutlinePx, 'var(--sk-glyph-fill, white)',
      isHovered ? skv(GLYPH_HOVER_COLOR) : isSelected ? skv(GLYPH_SELECTED_COLOR) : 'var(--sk-glyph-outline, #000)');

    // Data attrs and interaction styling
    const dataAttrs = (typeof buildDataAttrs === 'function' && c) ? buildDataAttrs(c) : '';
    // Preview visuals: explicit opacity and pointer-events so previews are visible but non-interactive
    const opacity = isPreview ? 0.8 : 1.0;
    const groupStyle = isPreview ? 'pointer-events:none' : 'cursor:pointer; pointer-events:all';
    // Force white icon color and accent variables on the group so referenced <symbol> uses them reliably
    const colorOverrides = 'color: white !important; --icon-accent: white !important;';
    const styleStr = `opacity:${opacity}; ${groupStyle}; ${colorOverrides}`;

    out.push(`<g class="constraint-glyph"${dataAttrs ? ' ' + dataAttrs : ''} transform="translate(${x},${y})" style="${styleStr}">${hitDisc}${icon}</g>`);
  };

  // Update SVG pattern grid stroke widths to maintain constant screen pixel width
  // This replaces the manual JS grid loop and fixes the "zooming in" stroke issue.
  // Ancillary (P3): the host's render ctx mounts + retunes the shared canvas grid (default ctx → #ui/canvas-grid.js on `svg`).
  if (show.grid) ctx.updateGrid?.({ GRID_SIZE, GRID_MAJOR_STEP, lodRatio, unitScale, scale, svg });

  // Closed-shape fills: build simple loops from grouped line shapes
  if (show.fills) try {
    const groupLines = new Map();
    for (const s of shapes) {
      if (!s || s.type !== 'line' || !s.groupId || s.isConstruction) continue;
      if (!groupLines.has(s.groupId)) groupLines.set(s.groupId, []);
      groupLines.get(s.groupId).push(s);
    }

    for (const [, lines] of groupLines.entries()) {
      if (lines.length < 3) continue;

      const adj = new Map();
      const addEdge = (a, b) => {
        if (!adj.has(a)) adj.set(a, new Set());
        if (!adj.has(b)) adj.set(b, new Set());
        adj.get(a).add(b);
        adj.get(b).add(a);
      };

      for (const l of lines) {
        if (!l.joints || l.joints.length < 2) continue;
        const a = getClusterLeader(l.joints[0]);
        const b = getClusterLeader(l.joints[1]);
        if (!a || !b || a === b) continue;
        addEdge(a, b);
      }

      // Require a simple closed loop: every vertex degree == 2
      let isLoop = true;
      for (const [, neighbors] of adj.entries()) {
        if (neighbors.size !== 2) { isLoop = false; break; }
      }
      if (!isLoop || adj.size < 3) continue;

      const start = adj.keys().next().value;
      const points = [];
      let current = start;
      let prev = null;
      let guard = 0;
      const maxSteps = adj.size + 2;

      while (guard < maxSteps) {
        guard++;
        const jp = clusterPos.get(current) || joints.get(current);
        if (!jp) { points.length = 0; break; }
        points.push(`${jp.x},${jp.y}`);
        const neighbors = Array.from(adj.get(current));
        const next = (neighbors[0] !== prev) ? neighbors[0] : neighbors[1];
        if (!next || next === start) break;
        prev = current;
        current = next;
      }

      if (points.length >= 3) {
        const d = `M ${points[0]} L ${points.slice(1).join(' ')} Z`;
        dimUnlessLit(lines[0], false);
        out.push(`<path d="${d}" style="fill:${skv('#60A5FA')}" fill-opacity="0.2" stroke="none"/>`);
      }
    }
  } catch (_){ }
  out.dim = null;

  // PROFILE_FILL: every closed loop (rectangle, circle, polygon, closed line/arc chain) gets a translucent tint behind the
  // geometry; overlapping loops stack a little darker. Loops are cached against the geometry (profile-fill.js).
  if (PROFILE_FILL_ON && show.fills) {
    try {
      const fillShapeById = new Map(shapes.map((sh) => [sh.id, sh]));
      for (const { d, shapeId } of profileFillLoops(joints, shapes, constraints)) {
        dimUnlessLit(fillShapeById.get(shapeId), false);
        out.push(`<path class="profile-fill" d="${d}" style="fill:var(--sk-profile-tint, #3AA0DC)" fill-opacity="0.12" stroke="none" pointer-events="none"/>`);
      }
    } catch (err) {
      dbg.error('renderer', '[svg-renderer] profile fill render error', err);
    }
    out.dim = null;
  }

  // Combined profile background tints (evenodd, holes open; warning fill if invalid, dashed stroke drawn above shapes)
  const invalidProfileDs = [];
  try {
    const st = ctx?.getState ? ctx.getState() : null;
    if (show.fills && st && Array.isArray(st.profiles) && st.profiles.length > 0) {
      const views = resolveProfileViews(st);
      for (const p of st.profiles) {
        const view = views.get(p.id);
        if (view && view.d) {
          dimUnlessLit(shapes.find((sh) => sh.id === (p.outerShapes && p.outerShapes[0])), false);
          if (view.invalid) {
            out.push(`<path d="${view.d}" fill="rgba(239, 68, 68, 0.18)" stroke="none" fill-rule="evenodd" pointer-events="none"/>`);
            invalidProfileDs.push(view.d);
          } else {
            out.push(`<path d="${view.d}" style="fill:${skv('#7aa7e0')}" fill-opacity="0.18" stroke="none" fill-rule="evenodd" pointer-events="none"/>`);
          }
        }
      }
    }
  } catch (err) {
    dbg.error('renderer', '[svg-renderer] profile tint render error', err);
  }
  out.dim = null;
  
  // Draw origin axes with zoom-scaled stroke
  const originStroke = scale(1.5);
  const AXIS_COLOR = { x: '#ef4444', y: '#22c55e' }; // the one source of the axis colour: plain axes and both lit cases
  const litAxisStroke = scale(BASE_LINE_STROKE_HOVERED);
  if (show.axes) {
  // X axis (horizontal, red)
  out.push(`<line x1="${vb.x}" y1="0" x2="${vb.x+vb.width}" y2="0" stroke="${AXIS_COLOR.x}" stroke-width="${originStroke}" stroke-opacity="0.6"/>`);
  // Y axis (vertical, green)  
  out.push(`<line x1="0" y1="${vb.y}" x2="0" y2="${vb.y+vb.height}" stroke="${AXIS_COLOR.y}" stroke-width="${originStroke}" stroke-opacity="0.6"/>`);
  }

  // Reference lines (task 539): an axis is lit ONLY while a tool is asking for a target and it is hovered, or it is the pending
  // first target (the tool put its id in the selected set). Never lit in any other mode: it is not selectable geometry there.
  for (const ref of (show.axes ? REFERENCE_SHAPES : [])) {
    const lit = (hoveredShape === ref.id && !hoveredConstraint && !hoveredJoint) || (selectedShapes && selectedShapes.has(ref.id));
    if (!lit) continue;
    const hl = ref.axis === 'axis-x'
      ? `x1="${vb.x}" y1="0" x2="${vb.x+vb.width}" y2="0"`
      : `x1="0" y1="${vb.y}" x2="0" y2="${vb.y+vb.height}"`;
    out.push(`<line ${hl} data-ref-axis="${ref.id}" stroke="${ref.axis === 'axis-x' ? AXIS_COLOR.x : AXIS_COLOR.y}" stroke-width="${litAxisStroke}"/>`);
  }

  // Debug overlay: show joint fixed status and ids
  const showDebugOverlay = show.debug && !!SettingsManager.get('SHOW_DEBUG_OVERLAY');
  if (showDebugOverlay) {
    // Precompute true-vertex set once per frame to avoid per-joint checks inside tight loops
    const trueVertices = computeTrueVertexSet(shapes);
    const showFreedom = !!SettingsManager.get('SHOW_FREEDOM');
    const showHealth = !!SettingsManager.get('SHOW_HEALTH');
    const debugFontPx = Number(SettingsManager.get('DEBUG_LABEL_FONT_SIZE') || 12);
    const fontSize = scale(debugFontPx);
    const labelOffset = scale(Number(SettingsManager.get('DEBUG_OFFSET_X') || 23)); // horizontal gutter for debug labels
    // Allow AI Vision to force denser spacing for OCR/AI use-cases
    let labelClusterSpacing = Number(SettingsManager.get('DEBUG_LABEL_LINE_SPACING') || 1.1); // multiplier for vertical spacing BETWEEN stacked labels (cluster spacing)
    let labelInnerSpacing = Number(SettingsManager.get('DEBUG_LABEL_INTRA_LINE_SPACING') || 0.9); // spacing WITHIN a multi-line label (minimal)
    const AI_VISION = !!SettingsManager.get('AI_VISION');
    if (AI_VISION) { labelInnerSpacing = 0.9; labelClusterSpacing = 1.1; }
    const labelPerSrcGap = Number(SettingsManager.get('DEBUG_LABEL_PER_SRC_GAP') || 1.0); // multiplier for additional 'src:' lines inside a label
    // Group joints by proximity (cluster radius = 16 screen px)
    const clusterRadius = scale(16);
    const jointArr = Array.from(joints.entries());
    const clustered = [];
    for (let i = 0; i < jointArr.length; ++i) {
      const [jid, j] = jointArr[i];
      let found = false;
      for (const cluster of clustered) {
        const [cx, cy] = cluster.center;
        if (Math.hypot(j.x - cx, j.y - cy) < clusterRadius) {
          cluster.joints.push([jid, j]);
          found = true;
          break;
        }
      }
      if (!found) clustered.push({ center: [j.x, j.y], joints: [[jid, j]] });
    }
    // Collect debug label groups (no background) to render at the end for highest z-index
    const debugLabelGroups = [];
    for (const cluster of clustered) {
      const n = cluster.joints.length;
      // Determine if any joint in the cluster is fixed
      let clusterIsFixed = false;
      for (let k = 0; k < n; ++k) {
        const [jid, j] = cluster.joints[k];
        if (!!j.fixed || fixedJoints.has(jid)) {
          clusterIsFixed = true;
          break;
        }
      }
      // Stack vertically, center on cluster center
      const [cx, cy] = cluster.center;
      // First pass: compute per-label metrics so spacing can adapt to content size
      const labelEntries = [];
      for (let k = 0; k < n; ++k) {
        const [jid, j] = cluster.joints[k];
        const dof = jointDOFs && jointDOFs.has(jid) ? jointDOFs.get(jid) : 2;

        // Expose axis locks in the label
        const lockList = [];
        if (lockedAxisX && lockedAxisX.has && lockedAxisX.has(jid)) lockList.push('X');
        if (lockedAxisY && lockedAxisY.has && lockedAxisY.has(jid)) lockList.push('Y');
        const lockStr = lockList.length ? ` [${lockList.join('')}]` : '';

        // Show DOF source(s) for traceability
        const sources = (dofSources && dofSources.has && dofSources.has(jid)) ? dofSources.get(jid) : [];

        // Color by DOF: 0 -> black, 1 -> orange, 2 -> blue
        const color = (dof === 0) ? '#000000' : (dof === 1 ? '#f97316' : '#3b82f6');

        // Primary text + one 'src:' line per source entry
        const showFreedom = !!SettingsManager.get('SHOW_FREEDOM');
        const isVertexFlag = showFreedom ? (trueVertices && trueVertices.has(jid)) : false;
        const vertexMark = showFreedom ? (isVertexFlag ? ' (V)' : ' (I)') : '';
        const primaryText = `${jid}${vertexMark}${clusterIsFixed ? ' F' : ''} d${dof}${lockStr}`;
        const linesArr = (sources && sources.length) ? [primaryText, ...sources.map(s => `src: ${s}`)] : [primaryText];
        const linesCount = linesArr.length;

        // Positioning origin for this label (anchor point at cluster)
        const lx = cx + labelOffset;

        // Measure widest line using offscreen canvas (screen px). In a non-DOM
        // environment (tests), document.createElement isn't available — fall
        // back to a character-count estimate so headless renders still work.
        if (!draw._measureCtx) {
          if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
            const _c = document.createElement('canvas');
            draw._measureCtx = (_c && typeof _c.getContext === 'function') ? _c.getContext('2d') : null;
          }
          if (!draw._measureCtx) draw._measureCtx = null;
        }
        const measureCtx = draw._measureCtx;
        const baseFontPx = debugFontPx; // screen px used for label font
        if (measureCtx) measureCtx.font = `${baseFontPx}px monospace`;
        let maxMeasuredPx = 0;
        for (const ln of linesArr) {
          const wpx = measureCtx
            ? Math.ceil(measureCtx.measureText(ln).width)
            : Math.ceil(ln.length * baseFontPx * 0.6); // rough monospace heuristic
          if (wpx > maxMeasuredPx) maxMeasuredPx = wpx;
        }
        const measuredPx = Math.max(4, maxMeasuredPx);
        const paddingXPx = 4;
        const paddingYPx = 2;

        // World-space sizes for this label
        const labelWidth = (measuredPx + paddingXPx * 2) * zoom;
        const lineHeightWorld = fontSize * labelInnerSpacing; // baseline spacing inside a label
        const labelHeight = (baseFontPx * zoom * linesCount * labelInnerSpacing) + (paddingYPx * 2 * zoom);

        labelEntries.push({ jid, j, color, lx, linesArr, linesCount, labelWidth, labelHeight, baseFontPx, paddingXPx, paddingYPx, lineHeightWorld });
      }

      // Stack labels using each label's computed height so labels with many src lines expand spacing
      const gap = fontSize * Math.max(0, labelClusterSpacing - 1); // world units gap between label blocks
      const totalHeight = labelEntries.reduce((s, e) => s + e.labelHeight, 0) + Math.max(0, labelEntries.length - 1) * gap;
      let cursorY = cy - labelOffset - totalHeight / 2; // top of first label rect (world units)

      // Second pass: render each label at the stacked position
      // Build a single rounded background card for the whole cluster (improves legibility)
      const maxLabelWidth = labelEntries.reduce((m, x) => Math.max(m, x.labelWidth), 0);
      const groupPaddingX = 6 * zoom; // extra horizontal padding around card
      const groupPaddingY = 4 * zoom; // extra vertical padding around card
      const groupRectWidth = maxLabelWidth + groupPaddingX;
      const groupRectHeight = totalHeight + groupPaddingY;
      const groupRectX = cx + labelOffset - (4 * zoom) - (groupPaddingX / 2);
      let groupRectY = cursorY - (groupPaddingY / 2);
      const groupCorner = 0; // simple rectangle (no rounded corners)

      // Determine selection/overlay state for group opacity/positioning
      const clusterIsSelected = cluster.joints.some(jt => (selectedJoints && selectedJoints.has && selectedJoints.has(jt[0])));
      const overlayState = (dbg && dbg.overlay && typeof dbg.overlay.getState === 'function') ? dbg.overlay.getState() : null;
      const groupBgOpacity = clusterIsSelected ? Number((overlayState && typeof overlayState.focusOpacity === 'number') ? overlayState.focusOpacity : 1.0) : 0.5;

      // If overlay is focused, anchor the group to the overlay Y
      if (clusterIsSelected && overlayState && typeof overlayState.currentScreenY === 'number') {
        const screenY = overlayState.currentScreenY;
        const overlayTopWorld = vb.y + (screenY * (vb.height / rect.height)) - totalHeight / 2;
        groupRectY = overlayTopWorld - (groupPaddingY / 2);
      }

      // Push the group background card first (simple rectangle)
      const cardFilter = showHealth ? ` style="filter: drop-shadow(0 0 8px rgba(59,130,246,0.32));"` : '';
      debugLabelGroups.push(`<rect class="debug-joint-label-card" x="${groupRectX}" y="${groupRectY}" width="${groupRectWidth}" height="${groupRectHeight}" fill="#fbbf24" opacity="${groupBgOpacity}"${cardFilter} />`);

      // Optionally render movement whiskers when 'Show Freedom' is enabled
      if (showFreedom) {
        let whiskerMarkup = '';
        const whiskerLen = scale(10);
        const whiskerOffset = scale(2); // start 2px radially away from joint center
        const WHISKER_STROKE_PX = Math.max(0.001, getNum('DEBUG_WHISKER_STROKE_PX', 0.03));
        const WHISKER_STROKE = scale(WHISKER_STROKE_PX);
        for (const [jid, jpt] of cluster.joints) {
          const jdof = jointDOFs && jointDOFs.has(jid) ? jointDOFs.get(jid) : 2;
          const allowX = jdof === 2 || (jdof === 1 && !(lockedAxisX && lockedAxisX.has && lockedAxisX.has(jid))) || (jdof === 1 && !(lockedAxisX && lockedAxisX.has && lockedAxisX.has(jid)) ? true : false);
          const allowY = jdof === 2 || (jdof === 1 && !(lockedAxisY && lockedAxisY.has && lockedAxisY.has(jid))) || (jdof === 1 && !(lockedAxisY && lockedAxisY.has && lockedAxisY.has(jid)) ? true : false);

          // Absolute suppression: do not render any whiskers for fully grounded joints (d0)
          if (jdof === 0) continue;

          // If this joint is radial-locked, render an arc whisker (orbital) later and
          // skip linear whisker rendering here so the arc fully *replaces* linear whiskers.
          const isRadial = (radialLocked && radialLocked.has && radialLocked.has(jid));

          // Basic axis-/vector-aligned whiskers are only rendered when NOT radial-locked
          if (!isRadial) {
            // If joint has exactly 1 DOF try to compute the actual freedom direction (line/tangent/axis)
            let freedomDir = null;
            if (jdof === 1) {
              // axis locks take precedence
              if (lockedAxisX && lockedAxisX.has && lockedAxisX.has(jid)) freedomDir = { x: 1, y: 0 };
              else if (lockedAxisY && lockedAxisY.has && lockedAxisY.has(jid)) freedomDir = { x: 0, y: 1 };
              else {
                // Inspect nearby constraints for a line-like direction (POINT_ON_LINE / COLLINEAR / referenced line shape)
                for (const c of activeConstraints) {
                  if (!c) continue;
                  if (c.type === CONSTRAINT_TYPES.POINT_ON_LINE && (c.joint === jid || (c.joints && c.joints.includes && c.joints.includes(jid)))) {
                    if (c.shape) {
                      const s = opShapes.find(sh => sh.id === c.shape);
                      if (s && s.type === 'line' && s.joints && s.joints.length >= 2) {
                        const a = opJoints.get(s.joints[0]), b = opJoints.get(s.joints[1]);
                        if (a && b) {
                          const vx = b.x - a.x, vy = b.y - a.y; const m = Math.hypot(vx, vy);
                          if (m > 1e-6) { freedomDir = { x: vx / m, y: vy / m }; break; }
                        }
                      }
                    }
                  }
                  if (c.type === CONSTRAINT_TYPES.COLLINEAR) {
                    // prefer explicit line reference
                    const lineId = c.line || (c.shapes && c.opShapes.find(id => opShapes.find(s => s.id === id && s.type === 'line')));
                    if (lineId) {
                      const s = opShapes.find(sh => sh.id === lineId);
                      if (s && s.type === 'line' && s.joints && s.joints.length >= 2) {
                        const a = opJoints.get(s.joints[0]), b = opJoints.get(s.joints[1]);
                        if (a && b) { const vx = b.x - a.x, vy = b.y - a.y; const m = Math.hypot(vx, vy); if (m > 1e-6) { freedomDir = { x: vx / m, y: vy / m }; break; } }
                      }
                    } else if (c.joints && c.joints.length >= 2) {
                      const other = c.joints.find(id => id !== jid);
                      if (other && joints.has(other)) {
                        const ov = opJoints.get(other); const vx = ov.x - jpt.x, vy = ov.y - jpt.y; const m = Math.hypot(vx, vy);
                        if (m > 1e-6) { freedomDir = { x: vx / m, y: vy / m }; break; }
                      }
                    }
                  }
                }

                // fallback: check dofSources provenance for constraint ids we can resolve
                if (!freedomDir && dofSources && dofSources.has && dofSources.has(jid)) {
                  for (const ds of dofSources.get(jid)) {
                    const matchC = activeConstraints.find(c => `${c.type}:${c.id || 'auto'}` === ds);
                    if (!matchC) continue;
                    if (matchC.type === CONSTRAINT_TYPES.POINT_ON_LINE && matchC.shape) {
                      const s = opShapes.find(sh => sh.id === matchC.shape);
                      if (s && s.type === 'line' && s.joints && s.joints.length >= 2) {
                        const a = opJoints.get(s.joints[0]), b = opJoints.get(s.joints[1]);
                        if (a && b) { const vx = b.x - a.x, vy = b.y - a.y; const m = Math.hypot(vx, vy); if (m > 1e-6) { freedomDir = { x: vx / m, y: vy / m }; break; } }
                      }
                    }
                    if (matchC.type === CONSTRAINT_TYPES.COLLINEAR && matchC.line) {
                      const s = opShapes.find(sh => sh.id === matchC.line);
                      if (s && s.type === 'line' && s.joints && s.joints.length >= 2) {
                        const a = opJoints.get(s.joints[0]), b = opJoints.get(s.joints[1]);
                        if (a && b) { const vx = b.x - a.x, vy = b.y - a.y; const m = Math.hypot(vx, vy); if (m > 1e-6) { freedomDir = { x: vx / m, y: vy / m }; break; } }
                      }
                    }
                  }
                }
              }
            }

            // Render whiskers aligned to the freedom vector when we have a single DOF
            if (jdof === 1 && freedomDir) {
              const dx = freedomDir.x, dy = freedomDir.y;
              const sx = jpt.x + dx * whiskerOffset;
              const sy = jpt.y + dy * whiskerOffset;
              // forward direction
              whiskerMarkup += `<line class="debug-whisker" x1="${sx}" y1="${sy}" x2="${sx + dx * whiskerLen}" y2="${sy + dy * whiskerLen}" stroke="#9CA3AF" stroke-opacity="0.6" stroke-width="${WHISKER_STROKE}" stroke-linecap="round" />`; 
              // backward direction
              const bx = jpt.x - dx * whiskerOffset;
              const by = jpt.y - dy * whiskerOffset;
              whiskerMarkup += `<line class="debug-whisker" x1="${bx}" y1="${by}" x2="${bx - dx * whiskerLen}" y2="${by - dy * whiskerLen}" stroke="#9CA3AF" stroke-opacity="0.6" stroke-width="${WHISKER_STROKE}" stroke-linecap="round" />`; 
            } else {
              // Basic axis-aligned whiskers (fallback / 2-DOF case)
              if (allowX) {
                const sx = jpt.x + whiskerOffset;
                // Minimal, unobtrusive stroke for line whiskers
                whiskerMarkup += `<line class="debug-whisker" x1="${sx}" y1="${jpt.y}" x2="${sx + whiskerLen}" y2="${jpt.y}" stroke="#9CA3AF" stroke-opacity="0.6" stroke-width="${WHISKER_STROKE}" stroke-linecap="round" />`;
              }
              if (allowY) {
                const sy = jpt.y - whiskerOffset; // draw upward whisker by default
                whiskerMarkup += `<line class="debug-whisker" x1="${jpt.x}" y1="${sy}" x2="${jpt.x}" y2="${sy - whiskerLen}" stroke="#9CA3AF" stroke-opacity="0.6" stroke-width="${WHISKER_STROKE}" stroke-linecap="round" />`;
              }
            }
          }

          // (Whisker rendering for the freedom vector / axis fallback was
          // duplicated from the inner block above — removed as dead code.
          // The duplicate referenced `freedomDir` which lives in an inner
          // scope and was undefined here, throwing on every render in any
          // sketch with at least one joint and the debug overlay enabled.)

          // Dynamic arc whisker for radial-locked joints (unchanged)
          if (radialLocked && radialLocked.has && radialLocked.has(jid) && jdof > 0) {
            try {
              // Resolve an anchor joint for the radial lock. Prefer provenance recorded in dofSources
              // (e.g. `anchor:<id>`). Fall back to searching nearby distance/radius constraints.
              let anchor = null;

              try {
                if (dofSources && dofSources.has && dofSources.has(jid)) {
                  for (const src of dofSources.get(jid)) {
                    if (typeof src === 'string' && src.startsWith('anchor:')) {
                      const aid = src.split(':')[1];
                      if (aid && joints.has(aid)) { anchor = joints.get(aid); break; }
                    }
                  }
                }
              } catch (_) { /* noop */ }

              if (!anchor) {
                for (const c of activeConstraints) {
                  if (c.type === CONSTRAINT_TYPES.DISTANCE) {
                    if (c.joints && c.joints.includes(jid)) {
                      const other = c.joints.find(id => id !== jid);
                      if (other && joints.has(other)) { anchor = opJoints.get(other); break; }
                    }
                    if (c.isRadius && c.shape) {
                      const s = opShapes.find(sh => sh.id === c.shape);
                      if (s && s.joints && s.joints.length > 1 && s.joints.includes(jid)) {
                        const centerId = s.joints[0];
                        if (centerId && joints.has(centerId)) { anchor = opJoints.get(centerId); break; }
                      }
                    }
                  }
                }
              }

              if (anchor) {
                const dx = jpt.x - anchor.x;
                const dy = jpt.y - anchor.y;
                const distWorld = Math.hypot(dx, dy);
                if (Number.isFinite(distWorld) && distWorld > 1e-6) {
                  // screen-space distance (px)
                  const distScreen = Math.abs(distWorld / zoom) || 0;
                  // clamp between 10px and 40px (screen space)
                  const radiusPx = Math.max(10, Math.min(40, distScreen));
                  const rWorld = scale(radiusPx);

                  const baseAng = Math.atan2(dy, dx);
                  const angDelta = 15 * (Math.PI / 180); // ±15°
                  const a1 = baseAng - angDelta;
                  const a2 = baseAng + angDelta;

                  const sx = anchor.x + rWorld * Math.cos(a1);
                  const sy = anchor.y + rWorld * Math.sin(a1);
                  const ex = anchor.x + rWorld * Math.cos(a2);
                  const ey = anchor.y + rWorld * Math.sin(a2);

                  const arcD = `M ${sx} ${sy} A ${rWorld} ${rWorld} 0 0 1 ${ex} ${ey}`;
                  // Use an ultra-minimal stroke for arc whiskers
                  whiskerMarkup += `<path class="debug-whisker-arc" d="${arcD}" stroke="#3B82F6" stroke-opacity="1.0" stroke-width="${WHISKER_STROKE}" stroke-linecap="round" fill="none"/>`; 
                }
              }
            } catch (e) { /* defensive: don't fail render on debug visuals */ }
          }
        }
        if (whiskerMarkup) debugLabelGroups.push(`<g class="debug-whisker-group" style="pointer-events:none;">${whiskerMarkup}</g>`);
      }

      // Now render text lines for each label block (no per-label background)
      for (let k = 0; k < labelEntries.length; ++k) {
        const e = labelEntries[k];
        const rectX = e.lx - (e.paddingXPx * zoom);
        let rectY = cursorY;

        if (clusterIsSelected && overlayState && typeof overlayState.currentScreenY === 'number') {
          const screenY = overlayState.currentScreenY;
          const overlayTopWorld = vb.y + (screenY * (vb.height / rect.height)) - totalHeight / 2;
          rectY = overlayTopWorld + labelEntries.slice(0, k).reduce((s, x) => s + x.labelHeight, 0);
        }

        const outLy = rectY + (e.baseFontPx * zoom) - (e.paddingYPx * zoom) / 2 + (fontSize * 0.28);
        const textLines = e.linesArr.map((ln, i) => {
          let lineY = outLy + (i * e.lineHeightWorld);
          if (i === 0 && showFreedom) lineY -= scale(12); // lift primary line when freedom whiskers are shown
          const fillColor = i === 0 ? e.color : '#6b7280';
          return `<text x="${e.lx}" y="${lineY}" fill="${fillColor}" font-size="${fontSize}" font-family="monospace" class="debug-joint-label">${ln}</text>`;
        }).join('');

        // AI Vision / Health reporting: append failing residual(s) (bold red) when present
        let residualMarkup = '';
        try {
          const solverStats = ctx.getSolverStats ? ctx.getSolverStats() : null; // ancillary (P3): default reads window.__lastSolveStats
          const tol = Number(SolverConfig.VERIFIER_TOLERANCE || 0.001);
          if ((showHealth || AI_VISION) && solverStats && Array.isArray(solverStats.constraintErrors) && dofSources && dofSources.has && dofSources.has(e.jid)) {
            // Look for constraint provenance entries (distance:ID, radius:ID, etc.) and match against solverStats
            const srcs = dofSources.get(e.jid) || [];
            let worst = null;
            for (const s of srcs) {
              if (!s || typeof s !== 'string') continue;
              const parts = s.split(':');
              const cid = parts.length > 1 ? parts.slice(1).join(':') : null;
              if (!cid || cid === 'auto') continue;
              const match = solverStats.constraintErrors.find(x => String(x.id) === String(cid));
              if (match && typeof match.residual === 'number' && match.residual > tol) {
                if (!worst || match.residual > worst) worst = match.residual;
              }
            }
            if (worst) {
              const rStr = worst < 0.0001 ? worst.toExponential(2) : worst.toFixed(4);
              const resY = outLy + (e.linesCount * e.lineHeightWorld) + (showFreedom ? -scale(12) : 0);
              residualMarkup = `<text x="${e.lx}" y="${resY}" fill="#ef4444" font-weight="700" font-size="${fontSize}" font-family="monospace" class="debug-joint-label">res: ${rStr}</text>`;
            }
          }
        } catch (_) {}

        debugLabelGroups.push(`<g class="debug-joint-label-group" style="pointer-events:none;">${textLines}${residualMarkup}</g>`);
        cursorY += e.labelHeight + gap;
      }
    }
    // Do NOT push the debug label groups here — store them to be rendered last so they always sit on top
    if (debugLabelGroups.length > 0) {
      lateOverlay = `<g class="debug-joint-label-overlay" style="pointer-events:none;">${debugLabelGroups.join('')}</g>`;
    }
    // Add style for high z-index (SVG: later in DOM = higher z-order). Ancillary (P3): the host's render ctx
    // injects it (default = SketchStudio's <head>; guarded for headless/test DOM stubs).
    ctx.injectDebugStyle?.();
  }
  
  // Determine which joints and shapes are part of the selected constraint (for highlighting)
  let constraintJoints = new Set();
  let constraintShapes = new Set();
  // The selected constraints AND the hovered one (the canvas glyph hover, or the Design panel's row hover) light up
  // the geometry they bind; one shared resolver (geometry-labels.js) names what a constraint binds.
  for(const hc of [...(selectedConstraints || []), ...(hoveredConstraint ? [hoveredConstraint] : [])]){
    const bound = constraintTargets(hc, shapes);
    bound.joints.forEach(jid => constraintJoints.add(jid));
    bound.shapes.forEach(sid => constraintShapes.add(sid));
  }
  // TASK 588: what the HOVERED constraint binds (GLYPH_HOVER_COLOR); the rest of constraintJoints / constraintShapes is bound by a selected
  // one (GLYPH_SELECTED_COLOR). The hover is the preview, so it wins over the geometry's own selection; the geometry's own hover or selection
  // (blue) wins over a selected constraint's colour.
  const hoverBound = hoveredConstraint ? constraintTargets(hoveredConstraint, shapes) : { joints: [], shapes: [] };
  const hoverBoundJoints = new Set(hoverBound.joints), hoverBoundShapes = new Set(hoverBound.shapes);
  // TASK 756: the Select tool's hover on a member of a user group lights the whole group a click there selects (#ui/hover-manager.js
  // hoverOwner, #core/group-model.js hoveredUnit at the current level; read through ctx.getGroups)
  const hoverUnit = groupState ? hoveredUnit(groupState) : null;
  const hoveredGroupShapes = new Set(hoverUnit ? shapesInGroup(groupState, hoverUnit) : []);
  
  // draw shapes (clickable for selection)
  for(const s of shapes){ 
    if (!show.construction && s.isConstruction) continue; // TASK 725: the clean profile draws no construction geometry
    const isSelected = selectedShapes && selectedShapes.has(s.id);
    const isHovered = (hoveredShape === s.id || hoveredGroupShapes.has(s.id)) && !hoveredConstraint && !hoveredJoint; // TASK 756: + the hovered group
    const isConstraintPart = constraintShapes.has(s.id);
    
    let strokeWidth = scale(BASE_LINE_STROKE);
    let strokeColor = '#60A5FA'; // base blue (paler)
    
    // Color rule: black ONLY when the shape is fully rigid (all joints DOF=0
    // → fixedShapes). `constrainedShapes` includes shapes whose joints have
    // ANY constraint (e.g. one V/H lock leaves the joint at DOF 1) — those
    // can still move and should stay blue, otherwise the user has no visual
    // signal that the sketch isn't done.
    if (fixedShapes.has(s.id)) {
        // LOCKED (one source of truth in #core/lock-state.js) vs merely fully constrained (DOF 0): both sit in fixedShapes.
        const locked = LOCKED_LINE_COLOR && isShapeLocked({ joints, shapes, constraints: activeConstraints }, s);
        strokeColor = locked ? LOCKED_LINE_COLOR : '#202020'; // Black — fully rigid
    } else {
        strokeColor = '#60A5FA'; // Blue (paler) — under-constrained, can still move
    }
    if (conflictShapes.has(s.id)) strokeColor = CONFLICT_COLOR; // UX-20 (conflictShapes is empty without statusColors)
    if (!show.statusColors) strokeColor = '#202020'; // TASK 725: one ink for every curve (the fully-constrained black, --sk-geo-fixed)

    if(hoverBoundShapes.has(s.id)){
      strokeWidth = scale(BASE_LINE_STROKE_HOVERED);
      strokeColor = GLYPH_HOVER_COLOR; // bound by the hovered constraint
    } else if(isHovered){
      strokeWidth = scale(BASE_LINE_STROKE_HOVERED);
      strokeColor = HOVER_COLOR; // bright Fusion blue
    } else if(isSelected){
      strokeWidth = scale(BASE_LINE_STROKE_SELECTED);
      strokeColor = '#017AFD'; // bright Fusion blue (routes through --sk-selection)
    } else if(isConstraintPart){
      // Highlight shapes that are part of a selected constraint
      strokeWidth = scale(BASE_LINE_STROKE_SELECTED);
      strokeColor = GLYPH_SELECTED_COLOR;
    }
    
    dimUnlessLit(s, hoverBoundShapes.has(s.id) || isHovered || isSelected || isConstraintPart);
    if(s.type==='line'){
      const a = s.joints && s.joints[0] ? joints.get(s.joints[0]) : null;
      const b = s.joints && s.joints[1] ? joints.get(s.joints[1]) : null;
      if(!a || !b) continue;
      // Use unified construction style helper
      const { attr: constructionAttr, strokeW: effStrokeW, color: effStrokeColor } = getConstructionStyles(s, strokeWidth, strokeColor, scale);
      out.push(`<line class="shape-elem" data-shape-id="${s.id}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" style="cursor:pointer; stroke:${skv(effStrokeColor)}" stroke-width="${effStrokeW}" stroke-linecap="round"${constructionAttr}/>`);
    } else if(s.type==='circle'){
      const c = s.joints && s.joints[0] ? joints.get(s.joints[0]) : null;
      if(!c) continue;
      // Radius must be stored on the shape now (center-only circles). Legacy radius joint (joints[1]) is ignored.
      let r = 0;
      if (typeof s.radius === 'number') r = s.radius;
      // If radius is missing or non-positive, treat as zero
      if(isNaN(r) || r <= 0) r = 0;
      // Use unified construction style helper
      const { attr: constructionAttr, strokeW: effStrokeW, color: effStrokeColor } = getConstructionStyles(s, strokeWidth, strokeColor, scale);
      out.push(`<circle class="shape-elem" data-shape-id="${s.id}" cx="${c.x}" cy="${c.y}" r="${r}" fill="none" style="cursor:pointer; stroke:${skv(effStrokeColor)}" stroke-width="${effStrokeW}"${constructionAttr}/>`);
    }
    else if (s.type === 'arc') {
      const [p1, p2, p3] = s.joints.map(id => joints.get(id));
      if (!p1 || !p2 || !p3) continue;

      const opts = { sweep: s.sweep };   // TASK 550: direction only; the large-arc choice is derived (geometry.js arcSweepInfo)
      const pathData = calculateArcPath(p1, p2, p3, s.subType, opts);

      // Use unified construction style helper
      const { attr: constructionAttr, strokeW: effStrokeW, color: effStrokeColor } = getConstructionStyles(s, strokeWidth, strokeColor, scale);

      // Draw the actual arc path
      out.push(`<path class="shape-elem" data-shape-id="${s.id}" d="${pathData}" fill="none" style="cursor:pointer; stroke:${skv(effStrokeColor)}" stroke-width="${effStrokeW}" stroke-linecap="round"${constructionAttr}/>`);
    }
    else if (s.type === 'bezier') {
      // UNIFY-3: cubic bezier — endpoints are joints[0]/joints[1]; control points are shape DATA (s.c1/s.c2 = [x,y]).
      const p0 = s.joints && s.joints[0] ? joints.get(s.joints[0]) : null;
      const p3 = s.joints && s.joints[1] ? joints.get(s.joints[1]) : null;
      if (!p0 || !p3 || !s.c1 || !s.c2) continue;
      const c1 = { x: s.c1[0], y: s.c1[1] }, c2 = { x: s.c2[0], y: s.c2[1] };
      const pathData = cubicPathD(p0, c1, c2, p3);

      const { attr: constructionAttr, strokeW: effStrokeW, color: effStrokeColor } = getConstructionStyles(s, strokeWidth, strokeColor, scale);
      out.push(`<path class="shape-elem" data-shape-id="${s.id}" d="${pathData}" fill="none" style="cursor:pointer; stroke:${skv(effStrokeColor)}" stroke-width="${effStrokeW}" stroke-linecap="round"${constructionAttr}/>`);
    }
  }
  out.dim = null;
  
  // Draw preview constraint glyph when setting up a constraint
  if(active && active.mode){
    const constraintModes = [CONSTRAINT_TYPES.COINCIDENT, CONSTRAINT_TYPES.PARALLEL, TOOL_MODES.PERPENDICULAR, TOOL_MODES.HORIZONTAL_VERTICAL, CONSTRAINT_TYPES.COLLINEAR, CONSTRAINT_TYPES.TANGENT, CONSTRAINT_TYPES.EQUAL];
    if(constraintModes.includes(active.mode)){
      // Show preview glyph at first selected element
      if(active.mode === CONSTRAINT_TYPES.COINCIDENT && active.j1){
        const j1 = joints.get(active.j1);
        if(j1){
          const offset = scale(GLYPH_OFFSET_PX);
          const x = j1.x + offset, y = j1.y - offset;
          const previewC = { type: CONSTRAINT_TYPES.COINCIDENT, joints: [active.j1, active.j1], __isPreview: true, __pos: { x, y } };
          // Use unified glyph (default Blue) for preview
          drawUnifiedGlyph(previewC, x, y, 'icon-coincident', 0, { isPreview: true });
        }
      } else if(active.mode === CONSTRAINT_TYPES.PARALLEL && active.shape1){
        const shape = opShapes.find(s => s.id === active.shape1);
        if(shape && shape.joints){
          const a = opJoints.get(shape.joints[0]), b = opJoints.get(shape.joints[1]);
          if(a && b){
            const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
            const { nx, ny, len } = perpendicularNormal(a, b);
            const offset = scale(GLYPH_OFFSET_PX);
            const gx = mx + nx * offset, gy = my + ny * offset;
            const previewC = { type: CONSTRAINT_TYPES.PARALLEL, shapes: [active.shape1, active.shape1], __isPreview: true, __pos: { x: gx, y: gy } };
            // Use unified glyph (default Blue) for preview
            drawUnifiedGlyph(previewC, gx, gy, 'icon-parallel', 0, { isPreview: true });
          }
        }
      } else if(active.mode === TOOL_MODES.PERPENDICULAR && active.shape1){
        const shape = opShapes.find(s => s.id === active.shape1);
        if(shape && shape.joints){
          const a = opJoints.get(shape.joints[0]), b = opJoints.get(shape.joints[1]);
          if(a && b){
            const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
            const { nx, ny, len } = perpendicularNormal(a, b);
            const offset = scale(GLYPH_OFFSET_PX);
            const gx = mx + nx * offset, gy = my + ny * offset;
            const previewC = { type: CONSTRAINT_TYPES.PERPENDICULAR, shapes: [active.shape1, active.shape1], __isPreview: true, __pos: { x: gx, y: gy } };
            // Use unified glyph (default Blue) for preview
            drawUnifiedGlyph(previewC, gx, gy, 'icon-perpendicular', 0, { isPreview: true });
          }
        }
      } else if(active.mode === TOOL_MODES.HORIZONTAL_VERTICAL){
        // H/V will show on the line being evaluated
      } else if(active.mode === CONSTRAINT_TYPES.COLLINEAR && active.joints && active.joints.length > 0){
        const lastJoint = opJoints.get(active.joints[active.joints.length - 1]);
        if(lastJoint){
          const offset = scale(GLYPH_OFFSET_PX);
          const x = lastJoint.x + offset, y = lastJoint.y - offset;
          const previewC = { type: CONSTRAINT_TYPES.COLLINEAR, joints: active.joints.slice(), __isPreview: true, __pos: { x, y } };
          // Use unified glyph (default Blue) for preview
          drawUnifiedGlyph(previewC, x, y, 'icon-collinear', 0, { isPreview: true });
        }
      } else if(active.mode === CONSTRAINT_TYPES.TANGENT && (active.line || active.circle)){
        // Show on line or circle
        if(active.line){
          const shape = opShapes.find(s => s.id === active.line);
          if(shape && shape.joints){
            const a = opJoints.get(shape.joints[0]), b = opJoints.get(shape.joints[1]);
            if(a && b){
              const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
              const { nx, ny, len } = perpendicularNormal(a, b);
              const offset = scale(GLYPH_OFFSET_PX);
              const gx = mx + nx * offset, gy = my + ny * offset;
              const previewC = { type: CONSTRAINT_TYPES.TANGENT, line: active.line, circle: active.circle, __isPreview: true, __pos: { x: gx, y: gy } };
              // Use unified glyph (default Blue) for preview
              drawUnifiedGlyph(previewC, gx, gy, 'icon-tangent', 0, { isPreview: true });
            }
          }
        }
      }
    }
  }
  if (show.fills && invalidProfileDs.length > 0) {
    const invStrokeW = scale(Math.max(3.5, BASE_LINE_STROKE + 0.5));
    for (const invD of invalidProfileDs) {
      out.push(`<path d="${invD}" fill="none" stroke="#ef4444" stroke-width="${invStrokeW}" stroke-dasharray="${scale(10)} ${scale(8)}" fill-rule="evenodd" pointer-events="none"/>`);
    }
  }
  
  // draw origin first (underneath everything)
  // Check which points are coincident to origin (via constraints, not distance)
  const pointsCoincidentToOrigin = new Set();
  for(const c of constraints){
    if(c.type === CONSTRAINT_TYPES.COINCIDENT && c.joints){
      const [j1, j2] = c.joints;
      if(j1 === 'j_origin') pointsCoincidentToOrigin.add(j2);
      if(j2 === 'j_origin') pointsCoincidentToOrigin.add(j1);
    }
  }

  const origin = joints.get('j_origin');
  const isSnap = activeSnap && activeSnap.type === 'joint' && activeSnap.targetId === 'j_origin';
  const isHover = hoveredJoint === 'j_origin';
  const isSelected = selectedJoints.has('j_origin');
  let originHasCoincident = false;
  for (const c of constraints) {
    if (c.type === CONSTRAINT_TYPES.COINCIDENT && c.joints && c.joints.length >= 2) {
      if (c.joints[0] === 'j_origin' || c.joints[1] === 'j_origin') { originHasCoincident = true; break; }
    }
  }
  // Draw red overlay for joints coincident to origin *beneath* joints (above grid)
  for (const pid of (show.points ? pointsCoincidentToOrigin : [])) {
    const pj = joints.get(pid);
    if (!pj) continue;
    out.push(`<circle cx="${pj.x}" cy="${pj.y}" r="${scale(6)}" fill="#ef4444" style="pointer-events:none; opacity:0.95"/>`);
  }

  // Origin will be rendered as a joint (so it sits in the same z-order as joints and is interactable)
  // We no longer draw the origin here; it will be handled in the joints loop below.
  
  // pointsCoincidentToOrigin computed above (moved up to draw origin beneath joints)

  // --- Point visibility precomputation (Fusion-style: single rule via isPointVisible) ---
  // Always keep visible any joint that acts as a circle center or an arc center.
  // Also mark arc endpoints so we can draw larger, easier-to-drag handles when visible.
  const centerJoints = new Set();
  const centerClusters = new Set();
  const endpointJoints = new Set();
  const curveJoints = new Set();
  const curveEndJoints = new Set();
  const clusterEndCount = new Map();
  const shapeById = new Map();
  for (const s of shapes) {
    if (!s || !s.type) continue;
    if (s.id) shapeById.set(s.id, s);
    if (Array.isArray(s.joints)) {
      for (const jid of s.joints) { if (jid) curveJoints.add(jid); }
    }
    if ((s.type === 'circle' || s.type === 'text') && s.joints && s.joints[0]) { // TASK 845: a text's anchor shows like a centre (the point it takes constraints at)
      centerJoints.add(s.joints[0]);
      centerClusters.add(getClusterLeader(s.joints[0]));
    }
    if (s.type === 'arc') {
      if (s.subType === 'CENTER' && s.joints && s.joints[0]) {
        centerJoints.add(s.joints[0]);
        centerClusters.add(getClusterLeader(s.joints[0]));
      }
      if (s.joints && s.joints[1]) endpointJoints.add(s.joints[1]);
      if (s.joints && s.joints[2]) endpointJoints.add(s.joints[2]);
    }
    const ends = curveEnds(s);
    if (ends) {
      for (const eid of ends) {
        if (!eid) continue;
        curveEndJoints.add(eid);
        const leader = getClusterLeader(eid);
        clusterEndCount.set(leader, (clusterEndCount.get(leader) || 0) + 1);
      }
    }
  }
  const onCurveClusters = new Set();
  for (const c of constraints) {
    if (!c) continue;
    if (c.type === CONSTRAINT_TYPES.POINT_ON_LINE) {
      if (c.joint && c.shape && !isReferenceShapeId(c.shape) && shapeById.has(c.shape)) {
        onCurveClusters.add(getClusterLeader(c.joint));
      } else if (!c.shape && Array.isArray(c.joints) && c.joints.length >= 3) {
        onCurveClusters.add(getClusterLeader(c.joints[0]));
      }
    } else if (c.type === CONSTRAINT_TYPES.MIDPOINT) {
      if (Array.isArray(c.joints) && c.joints.length >= 3 && c.joints[2]) {
        onCurveClusters.add(getClusterLeader(c.joints[2]));
      } else if (c.joint && c.shape && !isReferenceShapeId(c.shape) && shapeById.has(c.shape)) {
        onCurveClusters.add(getClusterLeader(c.joint));
      }
    }
  }
  const isClusterSelected = (id) => {
    if (!selectedJoints || !selectedJoints.has) return false;
    const leader = getClusterLeader(id);
    const members = clusterMembers.get(leader) || [];
    for (const m of members) { if (selectedJoints.has(m)) return true; }
    return false;
  };
  const smartGlyphPosMap = new Map();
  
  // draw joints

  
  // Determine single-frame highlight priority: activeSnap > hovered > (constraint-hover handled separately)
  const highlight = { kind: null, id: null };
  if (activeSnap) { highlight.kind = activeSnap.type; highlight.id = activeSnap.targetId; }
  else if (hoveredJoint) { highlight.kind = 'joint'; highlight.id = hoveredJoint; }
  else if (hoveredConstraint) { highlight.kind = 'constraint'; highlight.id = hoveredConstraint; }
  // THE show-on-select rule of a POINT glyph (a coincident, a point-on-line, TASK 1041 a SharedPointCoincident): it is shown only while the glyph
  // itself is hovered / selected, or while ANY point of the coincident cluster at its spot is hovered / selected (TASK 1041, BUG-410: it read only
  // the glyph's own joints, so with 3+ ends glued at one spot (A-B, B-C) selecting the spot, which picks ONE of the stacked joints, hid the glyphs
  // that do not name that joint). `parent`: the constraint a split glyph is drawn for. Any other glyph: true. drawConstraintGlyph reads it, and
  // the SharedPointCoincident glyphs are filtered by it before they are placed (only the shown ones cost a frame).
  const pointGlyphShown = (c, parent = null) => {
    const spotJoints = (c.type === CONSTRAINT_TYPES.COINCIDENT && c.joints && c.joints.length >= 2) ? [c.joints[0], c.joints[1]]
      : (c.type === CONSTRAINT_TYPES.POINT_ON_LINE && c.joint) ? [c.joint]
      : (c.type === SHARED_POINT_COINCIDENT) ? [c.joints[0]] : null;
    if (!spotJoints) return true;
    if (highlight.kind === 'constraint' && (highlight.id === c || (parent && highlight.id === parent))) return true;
    if (selectedConstraints && selectedConstraints.has(c)) return true;
    const hoveredLeader = hoveredJoint ? getClusterLeader(hoveredJoint) : null;
    return spotJoints.some((j) => (!!hoveredLeader && getClusterLeader(j) === hoveredLeader) || isClusterSelected(j));
  };

  // Map joint highlights to cluster leaders so the visible leader shows hover/active glow when a follower is hovered
  if (highlight.kind === 'joint' && highlight.id) { highlight.id = getClusterLeader(highlight.id); }

  let originDrawn = false;
  for(const [id,j] of (show.points ? joints.entries() : [])){ 
    // Render the origin as part of the joint pass so it shares the same z-order and is interactable
    out.dim = null; // the origin belongs to no sketch: never dimmed
    if(id === 'j_origin'){
      // If there are no other joints coincident to origin, origin is 'single' and should behave like an endpoint (visible + handle).
      // If there are coincident joints, hide the origin unless it is hovered/selected/part-of-constraint/activeSnap.
      const originIsSingle = (pointsCoincidentToOrigin.size === 0);
      const isSelectedOrigin = isClusterSelected(id);
      const isHoverOrigin = (hoveredJoint && getClusterLeader(hoveredJoint) === id) && !hoveredConstraint && !hoveredShape;
      const isConstraintPartOrigin = constraintJoints.has(id);

      if (!originIsSingle && originHasCoincident && !isHoverOrigin && !isSelectedOrigin && !isConstraintPartOrigin && !(activeSnap && activeSnap.type === 'joint' && activeSnap.targetId === id)) {
        // Origin is coincident with others and not actively interacted with; hide it like other coincident joints
        continue;
      }

      // Use the same sizing as other joints
      const r = scale(BASE_JOINT_RADIUS);

      // Determine default styling (reuse joint logic) but override fill
      let stroke = '#60A5FA';
      if (fixedJoints.has(id)) stroke = '#202020';
      else if (constrainedJoints.has(id)) stroke = '#202020';

      let strokeW = scale(BASE_JOINT_STROKE);
      if (hoverBoundJoints.has(id)) { stroke = GLYPH_HOVER_COLOR; strokeW = scale(BASE_JOINT_STROKE_HOVERED); }
      else if (isHoverOrigin) { stroke = HOVER_COLOR; strokeW = scale(BASE_JOINT_STROKE_HOVERED); }
      else if (isSelectedOrigin) { stroke = '#017AFD'; strokeW = scale(BASE_JOINT_STROKE_SELECTED); }
      else if (isConstraintPartOrigin) { stroke = GLYPH_SELECTED_COLOR; strokeW = scale(BASE_JOINT_STROKE_SELECTED); }

      // Use the standard joint fill (no red disc) so origin behaves visually like other joints
      const fill = 'white';

      // Draw the origin as a normal joint (white fill) with the shared stroke
      originDrawn = true;
      out.push(`<circle cx="${j.x}" cy="${j.y}" r="${r}" style="cursor:pointer; fill:${skv(fill)}; stroke:${skv(stroke)}" stroke-width="${strokeW}"/>`);

      // If origin is single, behave like an endpoint: add larger invisible hit-target + subtle ring
      if (originIsSingle) {
        const hitR = r * 1.9;
        out.push(`<circle class="joint-handle" data-joint-id="${id}" cx="${j.x}" cy="${j.y}" r="${hitR}" fill="rgba(0,0,0,0)" style="cursor:pointer"/>`);
        out.push(`<circle cx="${j.x}" cy="${j.y}" r="${r * 1.6}" fill="none" style="stroke:${skv('#9ca3af')}" stroke-width="${scale(1)}" stroke-opacity="0.12"/>`);
      }

      // continue to next joint (we don't want the regular joint rendering duplicated)
      continue;
    }

    const leader = getClusterLeader(id);
    const isSelected = isClusterSelected(id);
    const isHovered = !!(hoveredJoint && getClusterLeader(hoveredJoint) === leader && !hoveredConstraint && !hoveredShape);
    const isConstraintPart = constraintJoints.has(id);
    const isActiveSnap = !!(activeSnap && activeSnap.type === 'joint' && getClusterLeader(activeSnap.targetId) === leader);
    const isHiddenFollower = (leader !== id) && (leader !== 'j_origin' || originDrawn);
    dimUnlessLit(j, isSelected || isHovered || isActiveSnap || isConstraintPart || hoverBoundJoints.has(id) || (highlight.kind === 'joint' && highlight.id === leader));

    // Fillet virtual-sharp joint V (the corner as it was; overall dimensions attach here): a small CROSS, never
    // hidden, with the usual transparent hit target so it stays hoverable/snappable as a dimension target.
    if (j.virtualSharp) {
      if (isHiddenFollower) continue;
      const arm = scale(5);
      const vStroke = hoverBoundJoints.has(id) ? GLYPH_HOVER_COLOR : (isSelected || isHovered) ? '#1e40af' : isConstraintPart ? GLYPH_SELECTED_COLOR : '#64748B';
      out.push(`<circle class="joint-handle" data-joint-id="${id}" cx="${j.x}" cy="${j.y}" r="${scale(BASE_JOINT_RADIUS) * 1.9}" fill="rgba(0,0,0,0)" style="cursor:pointer"/>`);
      out.push(`<path d="M ${j.x - arm} ${j.y - arm} L ${j.x + arm} ${j.y + arm} M ${j.x - arm} ${j.y + arm} L ${j.x + arm} ${j.y - arm}" fill="none" style="stroke:${skv(vStroke)}" stroke-width="${scale(1.5)}" stroke-linecap="round"/>`);
      continue;
    }

    const isCenter = centerJoints.has(id) || (leader === id && centerClusters.has(leader));
    const isLone = !curveJoints.has(id) && !(clusterMembers.get(leader) || []).some((m) => curveJoints.has(m));
    const isOpenEnd = (clusterEndCount.get(leader) || 0) === 1 && !onCurveClusters.has(leader) && !j.textOutline; // TASK 845: a single-line font's stroke ends are no open ends
    if (!isPointVisible({ isHovered, isSelected, isActiveSnap, isOpenEnd, isCenter, isLone, isHiddenFollower })) continue;

    // Hover only makes a hidden point appear (isPointVisible); a hovered visible point differs from rest only by a 100% black ring. Selected: same 100% black ring, blue-tint fill.
    const r = scale(BASE_JOINT_RADIUS);
    const fill = isSelected ? SELECTED_JOINT_FILL : 'white';
    const isHighlight = (highlight.kind === 'joint' && highlight.id === leader);
    const isPointHovered = isHovered || isHighlight || isActiveSnap;
    const stroke = (isSelected || isPointHovered) ? JOINT_RING_HOVER : JOINT_RING;
    const strokeW = scale(BASE_JOINT_STROKE);

    // Main joint circle
    out.push(pointMark(j, fill, stroke));

    // If this joint is an arc/circle endpoint, draw an expanded invisible hit-target and subtle ring to make dragging easier
    try {
      if (endpointJoints && endpointJoints.has(id)) {
        // Slightly larger transparent fill for easy mouse capture
        const hitR = r * 1.9;
        out.push(`<circle class="joint-handle" data-joint-id="${id}" cx="${j.x}" cy="${j.y}" r="${hitR}" fill="rgba(0,0,0,0)" style="cursor:pointer"/>`);
        // More visible ring to indicate a draggable handle for arc endpoints
        out.push(`<circle cx="${j.x}" cy="${j.y}" r="${r * 1.6}" fill="none" style="stroke:${skv('#2563eb')}" stroke-width="${scale(1.5)}" stroke-opacity="0.18"/>`);
      }
    } catch (_){ }
    
    // Check if this joint is coincident to origin (used for other UX flows)
    const isOrigin = pointsCoincidentToOrigin.has(id);
  }
  out.dim = null;
  // TASK 1034: the points a tool session holds until its build (a circle's centre, #ui/tool-session.js) are drawn as the lone point each becomes
  if (active && Array.isArray(active.heldPoints)) for (const p of active.heldPoints) out.push(pointMark(p, 'white', JOINT_RING));

  // TASK 760: while the Close path tool is on, every free end of every open chain of the active sketch is marked: a ring in the warning token
  // (--sk-warning), on top of the points, so the user sees WHY an outline takes no inside / outside cut. The ends come from the host's render
  // context (ctx.openEnds: #core/close-path.js openChainEnds over the WHOLE sketch state, so a host's static underlay geometry is marked too);
  // nothing is drawn for any other tool.
  if (currentTool === TOOL_MODES.CLOSE_PATH && typeof ctx.openEnds === 'function') {
    for (const p of ctx.openEnds()) {
      out.push(`<circle class="open-end-marker" data-joint-id="${p.joint}" cx="${p.x}" cy="${p.y}" r="${scale(8)}" fill="none" style="stroke:var(--sk-warning, #f59e0b)" stroke-width="${scale(2.5)}" pointer-events="none"/>`);
    }
  }

  // draw preview (tool previews)
  if(active && active.preview){
    const p = active.preview.pt;
    const previewStroke = '#2563eb';
    const previewOpacity = 0.5;
    const previewDash = `${scale(6)},${scale(6)}`;

    // Arc preview handled independently (does not require active.start/startPt)
    if(active.preview.type === 'arc'){
      const p1 = (active.preview.p1 && joints.has(active.preview.p1)) ? joints.get(active.preview.p1) : null;
      const p2 = (active.preview.p2 && joints.has(active.preview.p2)) ? joints.get(active.preview.p2) : null;
      if (p1) {
        // Draw simple line from first fixed point to cursor while user positions the second point
        out.push(`<line x1="${p1.x}" y1="${p1.y}" x2="${p.x}" y2="${p.y}" style="stroke:${skv(previewStroke)}" stroke-width="${scale(2)}" stroke-dasharray="${previewDash}" stroke-opacity="${previewOpacity}"/>`);
      } else if (active.preview.center && typeof active.preview.radius === 'number'){
        // TASK 470: preview.center is a resolved {x,y} (preview-manager.js contract) - never a joint id to look up here.
        const centerPt = active.preview.center;
        if(centerPt){
          const radius = active.preview.radius;
          const startAngle = active.preview.startAngle !== undefined ? active.preview.startAngle : Math.atan2((p.y - centerPt.y),(p.x - centerPt.x));
          const endAngle = active.preview.endAngle !== undefined ? active.preview.endAngle : (startAngle + Math.PI);

          const startX = centerPt.x + radius * Math.cos(startAngle);
          const startY = centerPt.y + radius * Math.sin(startAngle);
          const endX = centerPt.x + radius * Math.cos(endAngle);
          const endY = centerPt.y + radius * Math.sin(endAngle);

          // Prioritize explicit winding flags from the tool (fixes flipping during drag)
          let largeArc, sweep;
          if (active.preview.largeArc !== undefined && active.preview.sweep !== undefined) {
            largeArc = active.preview.largeArc ? 1 : 0;
            sweep = active.preview.sweep ? 1 : 0;
          } else {
            largeArc = Math.abs(endAngle - startAngle) > Math.PI ? 1 : 0;
            sweep = endAngle > startAngle ? 1 : 0;
          }

          const pathData = `M ${startX},${startY} A ${radius},${radius} 0 ${largeArc},${sweep} ${endX},${endY}`;

          out.push(`<path d="${pathData}" style="stroke:${skv(previewStroke)}" stroke-width="${scale(2)}" stroke-dasharray="${previewDash}" stroke-opacity="${previewOpacity}" fill="none"/>`);
          out.push(`<circle cx="${centerPt.x}" cy="${centerPt.y}" r="${scale(3)}" style="fill:${skv(previewStroke)}" fill-opacity="${previewOpacity}"/>`);
          out.push(`<circle cx="${startX}" cy="${startY}" r="${scale(2)}" style="fill:${skv(previewStroke)}" fill-opacity="${previewOpacity * 0.8}"/>`);
          out.push(`<circle cx="${endX}" cy="${endY}" r="${scale(2)}" style="fill:${skv(previewStroke)}" fill-opacity="${previewOpacity * 0.8}"/>`);
          out.push(`<line x1="${centerPt.x}" y1="${centerPt.y}" x2="${startX}" y2="${startY}" style="stroke:${skv(previewStroke)}" stroke-width="${scale(1)}" stroke-dasharray="${scale(2)},${scale(2)}" stroke-opacity="${previewOpacity * 0.6}"/>`);
        }
      }
    }

    // UNIFY-3-tool: shared bezier PEN preview — the pending cubic (dashed) + the dragged anchor's tangent handles +
    // dots on every placed anchor. ADDITIVE: only fires while the bezier tool is mid-path (preview.type==='bezier');
    // never for existing Studio/Shaper content, so all existing previews/output are byte-identical.
    if (active.preview.type === 'bezier') {
      const bp = active.preview;
      if (bp.seg) {
        const s = bp.seg;
        out.push(`<path d="M ${s.p0.x},${s.p0.y} C ${s.c1.x},${s.c1.y} ${s.c2.x},${s.c2.y} ${s.p3.x},${s.p3.y}" fill="none" style="stroke:${skv(previewStroke)}" stroke-width="${scale(2)}" stroke-dasharray="${previewDash}" stroke-opacity="${previewOpacity}"/>`);
      }
      (bp.handles || []).forEach(h => {
        out.push(`<line x1="${h.ax}" y1="${h.ay}" x2="${h.hx}" y2="${h.hy}" style="stroke:${skv(previewStroke)}" stroke-width="${scale(1)}" stroke-opacity="${previewOpacity * 0.8}"/>`);
        out.push(`<circle cx="${h.hx}" cy="${h.hy}" r="${scale(3)}" style="fill:${skv(previewStroke)}" fill-opacity="${previewOpacity}"/>`);
      });
      (bp.anchorDots || []).forEach(d => {
        out.push(`<rect x="${d.x - scale(3)}" y="${d.y - scale(3)}" width="${scale(6)}" height="${scale(6)}" style="fill:${skv(previewStroke)}" fill-opacity="${previewOpacity}"/>`);
      });
    }

    if (active.preview.type === 'slot') {
      const sp = active.preview;
      const drawArcD = (c, s, e, sweepFlag) => calculateArcPath(c, s, e, 'CENTER', { sweep: !!sweepFlag });
      if (sp.phase === 'span' || sp.phase === 'span2') {
        const { cl1, cl2, centerPt, span } = sp;
        if (cl1 && cl2) {
          out.push(`<line x1="${cl1.x}" y1="${cl1.y}" x2="${cl2.x}" y2="${cl2.y}" style="stroke:${skv(previewStroke)}" stroke-width="${scale(2)}" stroke-dasharray="${previewDash}" stroke-opacity="${previewOpacity}"/>`);
          out.push(`<circle cx="${cl1.x}" cy="${cl1.y}" r="${scale(3)}" style="fill:${skv(previewStroke)}" fill-opacity="${previewOpacity}"/>`);
          out.push(`<circle cx="${cl2.x}" cy="${cl2.y}" r="${scale(3)}" style="fill:${skv(previewStroke)}" fill-opacity="${previewOpacity}"/>`);
          if (centerPt) out.push(`<circle cx="${centerPt.x}" cy="${centerPt.y}" r="${scale(3.5)}" style="fill:${skv(previewStroke)}" fill-opacity="${previewOpacity * 0.9}"/>`);
          if (span > 0.5) {
            const mx = (cl1.x + cl2.x) / 2, my = (cl1.y + cl2.y) / 2;
            out.push(`<text x="${mx}" y="${my - scale(10)}" style="fill:${skv(previewStroke)}" font-size="${scale(12)}" font-weight="bold" text-anchor="middle">${formatLenLabel(span)}</text>`);
          }
        }
      } else if (sp.phase === 'arc3' && sp.arc) {
        const a = sp.arc;
        if (a.collinear && a.c1 && a.c2) {
          out.push(`<line x1="${a.c1.x}" y1="${a.c1.y}" x2="${a.c2.x}" y2="${a.c2.y}" style="stroke:${skv(previewStroke)}" stroke-width="${scale(2)}" stroke-dasharray="${previewDash}" stroke-opacity="${previewOpacity}"/>`);
        } else if (a.center && a.c1 && a.c2) {
          const d = drawArcD(a.center, a.c1, a.c2, a.sweep);
          out.push(`<path d="${d}" fill="none" style="stroke:${skv(previewStroke)}" stroke-width="${scale(2)}" stroke-dasharray="${previewDash}" stroke-opacity="${previewOpacity}"/>`);
          out.push(`<circle cx="${a.center.x}" cy="${a.center.y}" r="${scale(3)}" style="fill:${skv(previewStroke)}" fill-opacity="${previewOpacity}"/>`);
          out.push(`<circle cx="${a.c1.x}" cy="${a.c1.y}" r="${scale(2.5)}" style="fill:${skv(previewStroke)}" fill-opacity="${previewOpacity}"/>`);
          out.push(`<circle cx="${a.c2.x}" cy="${a.c2.y}" r="${scale(2.5)}" style="fill:${skv(previewStroke)}" fill-opacity="${previewOpacity}"/>`);
        } else if (a.center && a.c1) {
          out.push(`<line x1="${a.center.x}" y1="${a.center.y}" x2="${a.c1.x}" y2="${a.c1.y}" style="stroke:${skv(previewStroke)}" stroke-width="${scale(1.5)}" stroke-dasharray="${previewDash}" stroke-opacity="${previewOpacity * 0.7}"/>`);
        }
      } else if (sp.phase === 'width' && sp.straightGeom) {
        const g = sp.straightGeom;
        const e1D = drawArcD(g.c1, g.a1, g.a2, true);
        const e2D = drawArcD(g.c2, g.b1, g.b2, false);
        const drawSegs = (wPx, op, dash = null) => {
          const dAttr = dash ? ` stroke-dasharray="${dash}"` : '';
          out.push(`<line x1="${g.a1.x}" y1="${g.a1.y}" x2="${g.b1.x}" y2="${g.b1.y}" style="stroke:${skv(previewStroke)}" stroke-width="${wPx}"${dAttr} stroke-opacity="${op}" stroke-linecap="round"/>`);
          out.push(`<line x1="${g.b2.x}" y1="${g.b2.y}" x2="${g.a2.x}" y2="${g.a2.y}" style="stroke:${skv(previewStroke)}" stroke-width="${wPx}"${dAttr} stroke-opacity="${op}" stroke-linecap="round"/>`);
          out.push(`<path d="${e1D}" fill="none" style="stroke:${skv(previewStroke)}" stroke-width="${wPx}"${dAttr} stroke-opacity="${op}" stroke-linecap="round"/>`);
          out.push(`<path d="${e2D}" fill="none" style="stroke:${skv(previewStroke)}" stroke-width="${wPx}"${dAttr} stroke-opacity="${op}" stroke-linecap="round"/>`);
        };
        drawSegs(scale(20), 0.2);
        drawSegs(scale(2), previewOpacity, previewDash);
        out.push(`<line x1="${g.cl1.x}" y1="${g.cl1.y}" x2="${g.cl2.x}" y2="${g.cl2.y}" style="stroke:${skv(previewStroke)}" stroke-width="${scale(1.5)}" stroke-dasharray="${scale(4)},${scale(4)}" stroke-opacity="${previewOpacity * 0.7}"/>`);
        if (g.m) out.push(`<circle cx="${g.m.x}" cy="${g.m.y}" r="${scale(3)}" style="fill:${skv(previewStroke)}" fill-opacity="${previewOpacity}"/>`);
        out.push(`<text x="${(g.a1.x + g.b1.x) / 2}" y="${(g.a1.y + g.b1.y) / 2 - scale(10)}" style="fill:${skv(previewStroke)}" font-size="${scale(12)}" font-weight="bold" text-anchor="middle">Ø ${formatLenLabel(g.width)}</text>`);
      } else if (sp.phase === 'width' && sp.arcGeom) {
        const g = sp.arcGeom;
        const acD = drawArcD(g.center, g.c1, g.c2, g.sweep);
        const aoD = drawArcD(g.center, g.o1, g.o2, g.sweep);
        const aiD = drawArcD(g.center, g.i1, g.i2, g.sweep);
        const e1D = drawArcD(g.c1, g.i1, g.o1, g.sweep);
        const e2D = drawArcD(g.c2, g.o2, g.i2, g.sweep);
        for (const d of [aoD, e2D, aiD, e1D]) {
          out.push(`<path d="${d}" fill="none" style="stroke:${skv(previewStroke)}" stroke-width="${scale(20)}" stroke-opacity="0.2" stroke-linecap="round"/>`);
          out.push(`<path d="${d}" fill="none" style="stroke:${skv(previewStroke)}" stroke-width="${scale(2)}" stroke-dasharray="${previewDash}" stroke-opacity="${previewOpacity}"/>`);
        }
        out.push(`<path d="${acD}" fill="none" style="stroke:${skv(previewStroke)}" stroke-width="${scale(1.5)}" stroke-dasharray="${scale(4)},${scale(4)}" stroke-opacity="${previewOpacity * 0.7}"/>`);
        out.push(`<circle cx="${g.center.x}" cy="${g.center.y}" r="${scale(3)}" style="fill:${skv(previewStroke)}" fill-opacity="${previewOpacity}"/>`);
        out.push(`<text x="${g.o1.x}" y="${g.o1.y - scale(10)}" style="fill:${skv(previewStroke)}" font-size="${scale(12)}" font-weight="bold" text-anchor="middle">Ø ${formatLenLabel(g.width)}</text>`);
      }
    }

    // Resolve active.start safely (ensure joint exists) or fall back to transient startPt
    let a = null;
    if(active.start){ a = joints.has(active.start) ? joints.get(active.start) : null; }
    else if(active.startPt){ a = active.startPt; }
    if(a){
      const p = active.preview.pt;
      const previewStroke = '#2563eb';
      const previewOpacity = 0.5;
      const previewDash = `${scale(6)},${scale(6)}`;
      if(active.preview.type === 'line'){
        out.push(`<line x1="${a.x}" y1="${a.y}" x2="${p.x}" y2="${p.y}" style="stroke:${skv(previewStroke)}" stroke-width="${scale(2)}" stroke-dasharray="${previewDash}" stroke-opacity="${previewOpacity}"/>`);
      } else if(active.preview.type === 'circle'){
        // TASK 1034 (N-2): the radius the build will make (a typed diameter's half, else the cursor's: #ui/input-handlers/circle-tool.js preview)
        const r = typeof active.preview.radius === 'number' ? active.preview.radius : Math.hypot(p.x - a.x, p.y - a.y);
        out.push(`<circle cx="${a.x}" cy="${a.y}" r="${r}" fill="none" style="stroke:${skv(previewStroke)}" stroke-width="${scale(2)}" stroke-dasharray="${previewDash}" stroke-opacity="${previewOpacity}"/>`);
      } else if(active.preview.type === 'polygon'){
        // Draw regular polygon preview using center 'a' and preview point 'p'
        const sides = active.preview.sides || 6;
        const r = Math.hypot(p.x - a.x, p.y - a.y);
        const startAngle = Math.atan2(p.y - a.y, p.x - a.x);
        const pts = [];
        for(let i=0;i<sides;i++){
          const ang = startAngle + (i * 2 * Math.PI / sides);
          pts.push(`${(a.x + Math.cos(ang)*r).toFixed(2)},${(a.y + Math.sin(ang)*r).toFixed(2)}`);
        }
        const ptsStr = pts.join(' ');
        out.push(`<polygon points="${ptsStr}" fill="none" style="stroke:${skv(previewStroke)}" stroke-width="${scale(20)}" stroke-opacity="0.2" stroke-linejoin="round"/>`);
        out.push(`<polygon points="${ptsStr}" fill="none" style="stroke:${skv(previewStroke)}" stroke-width="${scale(2)}" stroke-dasharray="${previewDash}" stroke-opacity="${previewOpacity}"/>`);
      } else if(active.preview.type === 'rect'){
        const minX = Math.min(a.x, p.x);
        const minY = Math.min(a.y, p.y);
        const w = Math.abs(p.x - a.x);
        const h = Math.abs(p.y - a.y);
        
        out.push(`<rect x="${minX}" y="${minY}" width="${w}" height="${h}" fill="none" style="stroke:${skv(previewStroke)}" stroke-width="${scale(20)}" stroke-opacity="0.2" stroke-linecap="round"/>`);
        out.push(`<rect x="${minX}" y="${minY}" width="${w}" height="${h}" fill="none" style="stroke:${skv(previewStroke)}" stroke-width="${scale(2)}" stroke-dasharray="${previewDash}" stroke-opacity="${previewOpacity}"/>`);
        
        // Hovering Dimensions (TASK 769: the text of a committed dimension label, formatLenLabel: the document unit and the display settings)
        const fs = scale(12);
        const off = scale(10);
        // Width (Top)
        out.push(`<text x="${minX + w/2}" y="${minY - off}" style="fill:${skv(previewStroke)}" font-size="${fs}" font-weight="bold" text-anchor="middle">${formatLenLabel(w)}</text>`);
        // Height (Left)
        out.push(`<text x="${minX - off}" y="${minY + h/2}" style="fill:${skv(previewStroke)}" font-size="${fs}" font-weight="bold" text-anchor="end" dominant-baseline="middle">${formatLenLabel(h)}</text>`);

      } else if(active.preview.type === 'rect-center'){
        const dx = p.x - a.x, dy = p.y - a.y;
        const w = Math.abs(dx) * 2;
        const h = Math.abs(dy) * 2;
        const minX = a.x - Math.abs(dx);
        const minY = a.y - Math.abs(dy);
        
        out.push(`<rect x="${minX}" y="${minY}" width="${w}" height="${h}" fill="none" style="stroke:${skv(previewStroke)}" stroke-width="${scale(20)}" stroke-opacity="0.2" stroke-linecap="round"/>`);
        out.push(`<rect x="${minX}" y="${minY}" width="${w}" height="${h}" fill="none" style="stroke:${skv(previewStroke)}" stroke-width="${scale(2)}" stroke-dasharray="${previewDash}" stroke-opacity="${previewOpacity}"/>`);
        out.push(`<circle cx="${a.x}" cy="${a.y}" r="${scale(4)}" style="fill:${skv(previewStroke)}" fill-opacity="0.5"/>`);

        // Hovering Dimensions
        const fs = scale(12);
        const off = scale(10);
        // Width (Top)
        out.push(`<text x="${a.x}" y="${minY - off}" style="fill:${skv(previewStroke)}" font-size="${fs}" font-weight="bold" text-anchor="middle">${formatLenLabel(w)}</text>`);
        // Height (Left)
        out.push(`<text x="${minX - off}" y="${a.y}" style="fill:${skv(previewStroke)}" font-size="${fs}" font-weight="bold" text-anchor="end" dominant-baseline="middle">${formatLenLabel(h)}</text>`);

      // arc preview handled above when present
      } else if(active.preview.type === 'rect-3pt'){
        const b = active.secondPt ? (joints.has(active.secondPt) ? joints.get(active.secondPt) : null) : null;
        if(b){
          const { nx: px, ny: py, len } = perpendicularNormal(a, b);
            if(len > 0.001){
            const h = (p.x - a.x) * px + (p.y - a.y) * py;
            const c3 = { x: b.x + px * h, y: b.y + py * h };
            const c4 = { x: a.x + px * h, y: a.y + py * h };
            out.push(`<polygon points="${a.x},${a.y} ${b.x},${b.y} ${c3.x},${c3.y} ${c4.x},${c4.y}" fill="none" style="stroke:${skv(previewStroke)}" stroke-width="${scale(20)}" stroke-opacity="0.2" stroke-linejoin="round"/>`);
            out.push(`<polygon points="${a.x},${a.y} ${b.x},${b.y} ${c3.x},${c3.y} ${c4.x},${c4.y}" fill="none" style="stroke:${skv(previewStroke)}" stroke-width="${scale(2)}" stroke-dasharray="${previewDash}" stroke-opacity="${previewOpacity}"/>`);
            
            // Hovering Dimensions
            const fs = scale(12);
            const off = scale(15);
            
            // Width (Base a->b)
            const midBase = { x: (a.x + b.x)/2, y: (a.y + b.y)/2 };
            // Normal points towards c4/c3, so reverse it for "outside" label or keep it? 
            // Let's push it "out" away from the rect. If h is positive, normal points in.
            const outDir = h >= 0 ? -1 : 1; 
            out.push(`<text x="${midBase.x + px * off * outDir}" y="${midBase.y + py * off * outDir}" style="fill:${skv(previewStroke)}" font-size="${fs}" font-weight="bold" text-anchor="middle" dominant-baseline="middle">${formatLenLabel(len)}</text>`);

            // Height (Side b->c3)
            const midSide = { x: (b.x + c3.x)/2, y: (b.y + c3.y)/2 };
            // Direction of base vector (normalized)
            const bx = (b.x - a.x) / len;
            const by = (b.y - a.y) / len;
            out.push(`<text x="${midSide.x + bx * off}" y="${midSide.y + by * off}" style="fill:${skv(previewStroke)}" font-size="${fs}" font-weight="bold" text-anchor="middle" dominant-baseline="middle">${formatLenLabel(Math.abs(h))}</text>`);
          }
        } else {
          out.push(`<line x1="${a.x}" y1="${a.y}" x2="${p.x}" y2="${p.y}" style="stroke:${skv(previewStroke)}" stroke-width="${scale(2)}" stroke-dasharray="${previewDash}" stroke-opacity="${previewOpacity}"/>`);
        }
      }
    }
  }

  if (active && active.type === 'marquee' && active.start && active.end) {
        // Directional Selection Marquee
        const x = Math.min(active.start.x, active.end.x);
        const y = Math.min(active.start.y, active.end.y);
        const w = Math.abs(active.end.x - active.start.x);
        const h = Math.abs(active.end.y - active.start.y);
        
        const isWindow = active.selectMode === 'window';
        // Window (L->R): Purple outline, Orange fill
        // Crossing (R->L): Blue dashed outline, Yellow fill
        const stroke = isWindow ? '#9333ea' : '#3B82F6';
        const fill = isWindow ? '#f97316' : '#eab308';
        const dash = isWindow ? '' : `stroke-dasharray="${scale(8)},${scale(8)}"`;
        
        out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" style="fill:${skv(fill)}; stroke:${skv(stroke)}" fill-opacity="0.2" stroke-width="${scale(1.5)}" ${dash} />`);
  }
  
  // Draw dimension preview while dragging
  if(active && (active.mode === 'dim-line' || (active.mode === 'dim-p2p' && active.j2))){
    const j1 = joints.get(active.joints[0]), j2 = joints.get(active.joints[1]);
    if(j1 && j2){
      const mx = (j1.x + j2.x)/2, my = (j1.y + j2.y)/2;
      const dx = j2.x - j1.x, dy = j2.y - j1.y;
      const len = Math.hypot(dx, dy);
      const offset = Number.isFinite(active.offset) ? active.offset : (SolverConfig.DIMENSION_OFFSET || 30);
      const dist = active.value ? formatLenLabel(active.value) : formatLenLabel(len);
      
      let nx = 0, ny = -1;
      if(len > 0.01){ nx = -dy / len; ny = dx / len; }
      
      const annotX = mx + nx * offset;
      const annotY = my + ny * offset;
      const ext1End = { x: j1.x + nx * offset, y: j1.y + ny * offset };
      const ext2End = { x: j2.x + nx * offset, y: j2.y + ny * offset };
      const ext1Start = { x: j1.x, y: j1.y };
      const ext2Start = { x: j2.x, y: j2.y };
      
      // Preview extension lines
      out.push(`<line x1="${ext1Start.x}" y1="${ext1Start.y}" x2="${ext1End.x}" y2="${ext1End.y}" style="stroke:${skv('#10b981')}" stroke-width="${scale(1)}" stroke-dasharray="${scale(4)}"/>`);
      out.push(`<line x1="${ext2Start.x}" y1="${ext2Start.y}" x2="${ext2End.x}" y2="${ext2End.y}" style="stroke:${skv('#10b981')}" stroke-width="${scale(1)}" stroke-dasharray="${scale(4)}"/>`);
      // Preview dimension line
      out.push(`<line x1="${ext1End.x}" y1="${ext1End.y}" x2="${ext2End.x}" y2="${ext2End.y}" style="stroke:${skv('#10b981')}" stroke-width="${scale(2)}" stroke-dasharray="${scale(4)}"/>`);
      // Preview text
      const pLabelW = scale(36);
      const pLabelH = scale(14);
      out.push(`<rect x="${annotX - pLabelW/2}" y="${annotY - pLabelH/2 - scale(1)}" width="${pLabelW}" height="${pLabelH}" style="fill:${skv('#10b981')}" fill-opacity="0.2" rx="${scale(2)}"/>`);
      out.push(`<text x="${annotX}" y="${annotY + scale(3)}" text-anchor="middle" font-size="${scale(11)}" style="fill:${skv('#10b981')}" font-weight="bold">${dist}</text>`);
    }
  } else if (active && active.mode === 'dim-angle' && active.shapes && active.shapes.length === 2) {
    // Draw Angle Dimension Preview
    const s1 = opShapes.find(s => s.id === active.shapes[0]);
    const s2 = opShapes.find(s => s.id === active.shapes[1]);
    if (s1 && s2 && s1.joints && s2.joints) {
      const j1 = opJoints.get(s1.joints[0]), j2 = opJoints.get(s1.joints[1]);
      const j3 = opJoints.get(s2.joints[0]), j4 = opJoints.get(s2.joints[1]);
      if (j1 && j2 && j3 && j4) {
        const int = getLineIntersection(j1, j2, j3, j4);
        if (int) {
          const mp = active.preview && active.preview.pt ? active.preview.pt : (tempMousePos || int);
          const radius = Math.hypot(mp.x - int.x, mp.y - int.y);
          
          const a1 = Math.atan2(j2.y - j1.y, j2.x - j1.x);
          const a2 = Math.atan2(j4.y - j3.y, j4.x - j3.x);
          
          // The sector under the cursor: the label's spot at creation decides what the dimension measures (#core/angle-sector.js)
          const labelAngle = Math.atan2(mp.y - int.y, mp.x - int.x);
          const { start: startAngle, end: endAngle } = angleDimensionSector(a1, a2, labelAngle, null);
          
          const sx = int.x + Math.cos(startAngle) * radius;
          const sy = int.y + Math.sin(startAngle) * radius;
          const ex = int.x + Math.cos(endAngle) * radius;
          const ey = int.y + Math.sin(endAngle) * radius;
          
          const previewColor = '#10b981';
          // Normalize delta angle and compute SVG arc flags so the arc follows the sector we chose
          let delta = endAngle - startAngle;
          while (delta < 0) delta += Math.PI * 2;
          while (delta >= Math.PI * 2) delta -= Math.PI * 2;
          const largeArcFlag = (delta > Math.PI) ? 1 : 0;
          const sweepFlag = 1; // draw in positive (CCW) direction from start->end
          out.push(`<path d="M ${sx} ${sy} A ${radius} ${radius} 0 ${largeArcFlag} ${sweepFlag} ${ex} ${ey}" fill="none" style="stroke:${skv(previewColor)}" stroke-width="${scale(1.5)}" stroke-opacity="0.6"/>`);
          // Dashed lines to center
          out.push(`<line x1="${int.x}" y1="${int.y}" x2="${sx}" y2="${sy}" style="stroke:${skv(previewColor)}" stroke-width="${scale(1)}" stroke-dasharray="${scale(4)}" stroke-opacity="0.3"/>`);
          out.push(`<line x1="${int.x}" y1="${int.y}" x2="${ex}" y2="${ey}" style="stroke:${skv(previewColor)}" stroke-width="${scale(1)}" stroke-dasharray="${scale(4)}" stroke-opacity="0.3"/>`);
        }
      }
    }
  }

  // (legacy rubber-band preview removed) — previews handled in the main preview block above
  
  // Use the unified active snap (computed by input-manager) if present, otherwise fall back to snapTarget
  const effectiveSnap = activeSnap || snapTarget;
  // The ONE place a snap / inference preview glyph is drawn (constraint type -> icon); `lifted` puts it GLYPH_OFFSET_PX above the point like the inference glyphs
  const PREVIEW_GLYPH_ICONS = {
    [CONSTRAINT_TYPES.COINCIDENT]: 'icon-coincident',
    [CONSTRAINT_TYPES.POINT_ON_LINE]: 'icon-coincident',
    [CONSTRAINT_TYPES.MIDPOINT]: 'icon-midpoint',
  };
  const drawPreviewGlyph = (cType, x, y, lifted) => {
    const icon = PREVIEW_GLYPH_ICONS[cType];
    if (!icon) return;
    drawUnifiedGlyph({ type: cType, __isPreview: true }, x, lifted ? y - scale(GLYPH_OFFSET_PX) : y, icon, 0, { isPreview: true });
  };
  // draw snap indicator - show when a snap target is present
  if(effectiveSnap){
    // Normalize snap point into `p` (support .pt, {x,y}, id/targetId resolving)
    let p = null;
    try{
      if (effectiveSnap.pt) p = effectiveSnap.pt;
      else if (typeof effectiveSnap.x === 'number' && typeof effectiveSnap.y === 'number') p = { x: effectiveSnap.x, y: effectiveSnap.y };
      else if (effectiveSnap.targetId && joints && joints.has(effectiveSnap.targetId)) { const j = joints.get(effectiveSnap.targetId); p = { x: j.x, y: j.y }; }
      else if (effectiveSnap.id && joints && joints.has(effectiveSnap.id)) { const j = joints.get(effectiveSnap.id); p = { x: j.x, y: j.y }; }
    }catch(_){ p = null; }

    const isConstraintTool = [CONSTRAINT_TYPES.COINCIDENT, TOOL_MODES.HORIZONTAL_VERTICAL, CONSTRAINT_TYPES.PARALLEL, TOOL_MODES.PERPENDICULAR, CONSTRAINT_TYPES.COLLINEAR, CONSTRAINT_TYPES.TANGENT].includes(currentTool);
    
    if (effectiveSnap.type === 'joint'){
      const canUseJoint = !isConstraintTool || currentTool === CONSTRAINT_TYPES.COINCIDENT;
      if (canUseJoint && p) {
        // If user is actively dragging (snap-on-release), show a double-ring indicator to
        // differentiate from a simple hover/selection. Otherwise draw the small center dot.
        if (isDragging) {
          // Prominent outer ring (much thicker) and darker, matching selection color for strong contrast
          out.push(`<circle cx="${p.x}" cy="${p.y}" r="${scale(18)}" fill="none" style="stroke:${skv('#1e40af')}" stroke-width="${scale(8)}" stroke-opacity="0.95"/>`);
          // Subtle larger halo to expand visual footprint while remaining unobtrusive
          out.push(`<circle cx="${p.x}" cy="${p.y}" r="${scale(30)}" fill="none" style="stroke:${skv('#1e40af')}" stroke-width="${scale(2)}" stroke-opacity="0.06"/>`);
        } else {
          // Use the same prominent outer ring even when not actively dragging to keep visuals consistent
          out.push(`<circle cx="${p.x}" cy="${p.y}" r="${scale(18)}" fill="none" style="stroke:${skv('#1e40af')}" stroke-width="${scale(8)}" stroke-opacity="0.95"/>`);
          out.push(`<circle cx="${p.x}" cy="${p.y}" r="${scale(30)}" fill="none" style="stroke:${skv('#1e40af')}" stroke-width="${scale(2)}" stroke-opacity="0.06"/>`);
        }
      }
    } else if (effectiveSnap.type === 'line'){
      // Highlight the line being snapped to
      const shape = effectiveSnap.shape;
      if(shape && shape.joints){
        const a = joints.get(shape.joints[0]), b = joints.get(shape.joints[1]);
        if(a && b){
          out.push(`<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" style="stroke:${skv('#2563eb')}" stroke-width="${scale(4)}" stroke-opacity="0.5"/>`);
        }
      }
      // Only show diamond and X for drawing tools, not constraint tools
      if(!isConstraintTool){
        // Diamond indicator for line snap point
        const diamondSize = 6;
        const diamondStroke = scale(2);
        out.push(`<rect x="${p.x-scale(diamondSize)}" y="${p.y-scale(diamondSize)}" width="${scale(diamondSize*2)}" height="${scale(diamondSize*2)}" style="fill:${skv('#2563eb')}; stroke:${skv('#2563eb')}" fill-opacity="0.3" stroke-width="${diamondStroke}" transform="rotate(45 ${p.x} ${p.y})"/>`);
        // Small X to indicate coincident will be added
        const xSize = 4;
        const xStroke = scale(2);
        out.push(`<line x1="${p.x-scale(xSize)}" y1="${p.y-scale(xSize)}" x2="${p.x+scale(xSize)}" y2="${p.y+scale(xSize)}" style="stroke:${skv('#2563eb')}" stroke-width="${xStroke}"/>`);
        out.push(`<line x1="${p.x+scale(xSize)}" y1="${p.y-scale(xSize)}" x2="${p.x-scale(xSize)}" y2="${p.y+scale(xSize)}" style="stroke:${skv('#2563eb')}" stroke-width="${xStroke}"/>`);
      }
    } else if (AXIS_SNAP_TARGETS[effectiveSnap.type]) {
      // Axis snap (task 537): the same language as a line snap — the snapped-to line (here the X or Y axis, drawn full
      // width) highlighted, plus the diamond + X at the snap point — so it says WHICH axis the point will sit on.
      const onX = AXIS_SNAP_TARGETS[effectiveSnap.type].across === 'y';
      const hl = onX
        ? `x1="${vb.x}" y1="0" x2="${vb.x+vb.width}" y2="0"`
        : `x1="0" y1="${vb.y}" x2="0" y2="${vb.y+vb.height}"`;
      out.push(`<line ${hl} data-snap-axis="${effectiveSnap.type}" stroke="${onX ? AXIS_COLOR.x : AXIS_COLOR.y}" stroke-width="${litAxisStroke}"/>`);
      if(!isConstraintTool && p){
        const diamondSize = 6;
        const diamondStroke = scale(2);
        out.push(`<rect x="${p.x-scale(diamondSize)}" y="${p.y-scale(diamondSize)}" width="${scale(diamondSize*2)}" height="${scale(diamondSize*2)}" style="fill:${skv('#2563eb')}; stroke:${skv('#2563eb')}" fill-opacity="0.3" stroke-width="${diamondStroke}" transform="rotate(45 ${p.x} ${p.y})"/>`);
      }
    } else if (effectiveSnap.type === 'grid') {
      // Grid snap indicator: Small solid dot
      if(!isConstraintTool && p){
        out.push(`<circle cx="${p.x}" cy="${p.y}" r="${scale(4)}" style="fill:${skv('#2563eb')}" stroke="none" opacity="0.8"/>`);
      }
    } else {
      // Generic snap indicator
      if(!isConstraintTool){
        const diamondSize = 6;
        const diamondStroke = scale(2);
        out.push(`<rect x="${p.x-scale(diamondSize)}" y="${p.y-scale(diamondSize)}" width="${scale(diamondSize*2)}" height="${scale(diamondSize*2)}" fill="none" style="stroke:${skv('#2563eb')}" stroke-width="${diamondStroke}" transform="rotate(45 ${p.x} ${p.y})"/>`);
      }
    }

    // snap-state label removed per UX request; keep only the double-ring indicator above
  }

  // Draw a preview of the constraint that would be created by this snap (red X for coincident, orange diamond for point-on-line)
  try{
    const effectivePreviewSnap = activeSnap || snapTarget;
    if(effectivePreviewSnap && (active || isDragging)){
      let previewJointId = null;
      if (active && active.mode === TOOL_MODES.LINE && active.preview) previewJointId = 'preview_end';
      else if (active && active.mode === TOOL_MODES.RECT && active.preview) previewJointId = 'preview_corner';
      else if (active && active.mode === TOOL_MODES.CIRCLE && active.preview) previewJointId = 'preview_radius';
      else previewJointId = '__preview__';

      const preview = previewSnapConstraint(effectivePreviewSnap, previewJointId, { allowPointOnLine: true });
      if (preview) {
        // Normalize preview point (support .pt, x/y, id/targetId)
        let pt = null;
        try{
          if (effectivePreviewSnap.pt) pt = effectivePreviewSnap.pt;
          else if (typeof effectivePreviewSnap.x === 'number' && typeof effectivePreviewSnap.y === 'number') pt = { x: effectivePreviewSnap.x, y: effectivePreviewSnap.y };
          else if (effectivePreviewSnap.targetId && joints && joints.has(effectivePreviewSnap.targetId)) { const j = joints.get(effectivePreviewSnap.targetId); pt = { x: j.x, y: j.y }; }
          else if (effectivePreviewSnap.id && joints && joints.has(effectivePreviewSnap.id)) { const j = joints.get(effectivePreviewSnap.id); pt = { x: j.x, y: j.y }; }
        }catch(_){ pt = null; }

        if(!pt) return;

        // Every snap / inference preview glyph goes through drawPreviewGlyph (declared above the snap block)
        if (preview.type === CONSTRAINT_TYPES.MIDPOINT) {
          // The drag's midpoint INFERENCE draws the same glyph at the same spot below
          if (!(inference && inference.type === INFERENCE_TYPES.MIDPOINT)) drawPreviewGlyph(CONSTRAINT_TYPES.MIDPOINT, pt.x, pt.y, true);
        } else {
          drawPreviewGlyph(preview.type, pt.x, pt.y, false);
        }
      }
    }
  }catch(_){ }
  
  // Draw inference hint (horizontal, vertical, perpendicular) - use unified glyphs mapped to constraint types
  if(inference && inference.type === INFERENCE_TYPES.MIDPOINT && inference.pos){
    drawPreviewGlyph(CONSTRAINT_TYPES.MIDPOINT, inference.pos.x, inference.pos.y, true);
  } else if(inference && ((active && active.start) || inference.origin)){
    const start = (active && active.start) ? joints.get(active.start) : inference.origin;
    if(start){
      const offset = scale(GLYPH_OFFSET_PX);
      const ip = inference.pos || inference.pt || { x: start.x, y: start.y };
      let mx = (start.x + ip.x) / 2;
      let my = (start.y + ip.y) / 2;

      if(inference.type === INFERENCE_TYPES.HORIZONTAL) my -= offset;
      else if(inference.type === INFERENCE_TYPES.VERTICAL) mx += offset;
      else if(inference.type === INFERENCE_TYPES.PERPENDICULAR) my -= offset;
      else if(inference.type === INFERENCE_TYPES.TANGENT) my -= offset;

      let cType = null;
      let icon = null;
      let rotation = 0;

      if(inference.type === INFERENCE_TYPES.HORIZONTAL){
        cType = CONSTRAINT_TYPES.HORIZONTAL; icon = 'icon-hv'; rotation = 0;
      } else if(inference.type === INFERENCE_TYPES.VERTICAL){
        cType = CONSTRAINT_TYPES.VERTICAL; icon = 'icon-hv'; rotation = 0;
      } else if(inference.type === INFERENCE_TYPES.PERPENDICULAR){
        cType = CONSTRAINT_TYPES.PERPENDICULAR; icon = 'icon-perpendicular'; rotation = 0;
      } else if(inference.type === INFERENCE_TYPES.PARALLEL){
        cType = CONSTRAINT_TYPES.PARALLEL; icon = 'icon-parallel'; rotation = 0;
      } else if(inference.type === INFERENCE_TYPES.TANGENT){
        cType = CONSTRAINT_TYPES.TANGENT; icon = 'icon-tangent'; rotation = 0;
      }

      if(cType && icon){
        const dummyC = { type: cType, __isPreview: true };
        // Build options for preview. For PARALLEL inference we use a teal hint color; otherwise default to unified blue
        const opts = { isPreview: true };
        drawUnifiedGlyph(dummyC, mx, my, icon, rotation, opts);
      }
    }
  }
  
  // Draw a single constraint glyph (handles preview visuals when c.__isPreview is set)
  // The glyph of a constraint on a pair of lines, drawn once (a parallel's each-shape glyph, a perpendicular's): at its explicit c.__pos (the
  // each-shape layout gives every copy its own), else beside the midpoint of its first real (non-axis) line, offset along that line's normal.
  // -> the spot (also stored as c.glyphPos), or null when the line is not drawn.
  function lineNormalGlyphPos(c){
    const s1 = opShapes.find(s => s.id === c.shapes.find(id => !isReferenceShapeId(id)));
    if(!s1 || !s1.joints) return null;
    const j1 = opJoints.get(s1.joints[0]), j2 = opJoints.get(s1.joints[1]);
    if(!j1 || !j2) return null;
    const mx = (j1.x + j2.x)/2, my = (j1.y + j2.y)/2;
    const { nx, ny } = perpendicularNormal(j1, j2);
    const offset = scale(GLYPH_OFFSET_PX);
    let gx = mx + nx * offset, gy = my + ny * offset;
    // Allow explicit placement via c.__pos
    if(c.__pos){ gx = c.__pos.x; gy = c.__pos.y; }
    const pos = { x: gx, y: gy };
    try{ c.glyphPos = pos; }catch(_){ }
    return pos;
  }
  // TASK 1056: where a DECLARED type's glyph sits (#core/constraint-registry.js glyph.anchor) -> the spot, or null (nothing to draw it beside)
  const DECLARED_GLYPH_POS = {
    eachShape: (c) => lineNormalGlyphPos(c),
    // beside the point glyph.joint(c), in that point's glyph bucket (the smart layout: alone, up and right of the point like a point's glyph;
    // fanned with the other glyphs of that point)
    joint: (c, glyph) => {
      const at = opJoints.get(glyph.joint(c));
      if (!at) return null;
      const smartPos = smartGlyphPosMap.get(c), offset = scale(GLYPH_OFFSET_PX);
      return c.__pos ? { x: c.__pos.x, y: c.__pos.y } : (smartPos ? { x: smartPos.x, y: smartPos.y } : { x: at.x + offset, y: at.y - offset });
    },
  };
  const declaredGlyph = (c) => { const e = c && constraintType(c.type); return e ? e.glyph : null; };

  function drawConstraintGlyph(svg, c, opts = {}){
    if (!show.glyphs) return; // TASK 725: the clean profile draws no glyph (and stamps no __visible)
    const preview = !!c.__isPreview || !!opts.isPreview;
    const previewAttr = preview ? ' data-preview="1"' : '';
    
    const isGlyphHovered = !preview && highlight.kind === 'constraint' && (highlight.id === c || (opts && opts.parent && highlight.id === opts.parent));
    const isGlyphSelected = !preview && selectedConstraints && selectedConstraints.has(c);

    // Default: render glyphs; a point glyph by THE show-on-select rule (pointGlyphShown)
    const visible = preview || pointGlyphShown(c, opts && opts.parent);
    try{ c.__visible = !!visible; }catch(_){ }

    // Enforce visibility: if the glyph should be hidden (e.g. unselected coincident), do not render it at all.
    if (!visible) { return; }

    // TASK 1056: a declared type's glyph sits where its entry's anchor says (DECLARED_GLYPH_POS); its icon is the sheet glyph of its type
    const declared = declaredGlyph(c);
    if (declared) {
      const pos = DECLARED_GLYPH_POS[declared.anchor](c, declared);
      if (pos) drawUnifiedGlyph(c, pos.x, pos.y);
      return;
    }
    
switch(c.type){
      case SHARED_POINT_COINCIDENT: // TASK 1041: drawn as a coincident at its joint (its spot comes from the joint's glyph bucket)
      case CONSTRAINT_TYPES.COINCIDENT: {
        const smartPos = smartGlyphPosMap.get(c);
        let posObj;
        if (smartPos) {
          posObj = { x: smartPos.x, y: smartPos.y };
        } else if (c.__pos) {
          posObj = { x: c.__pos.x, y: c.__pos.y };
        } else {
          const j1 = joints.get(c.joints && c.joints[0]) || joints.get(c.joints && c.joints[1]);
          if(!j1) return; const offset = scale(GLYPH_OFFSET_PX);
          posObj = { x: j1.x + offset, y: j1.y - offset };
        }
        // Ensure the computed position is tracked for hit-testing
        try{ c.glyphPos = { x: posObj.x, y: posObj.y }; }catch(_){ }
        const x = posObj.x, y = posObj.y;
        // Respect centralized highlight precedence (computed outside)
        const isHovered = isGlyphHovered;
        const isSelected = isGlyphSelected;
        // Render coincident glyph with unified helper (bg first, icon last)
        drawUnifiedGlyph(c, posObj.x, posObj.y, 'icon-coincident');
        break;
      }

      case CONSTRAINT_TYPES.HORIZONTAL: {
        const j1 = joints.get(c.joints[0]), j2 = joints.get(c.joints[1]);
        if(!j1 || !j2) return;
        const mx = (j1.x + j2.x)/2, my = (j1.y + j2.y)/2;
        const { nx, ny } = perpendicularNormal(j1, j2);
        const perpOffset = scale(GLYPH_OFFSET_PX);
        const smartPos = smartGlyphPosMap.get(c);
        const pos = c.__pos ? { x: c.__pos.x, y: c.__pos.y } : (smartPos ? { x: smartPos.x, y: smartPos.y } : { x: mx + nx * perpOffset, y: my + ny * perpOffset });
        try{ c.glyphPos = pos; }catch(_){ }
        const isHovered = !preview && highlight.kind === 'constraint' && (highlight.id === c || (opts && opts.parent && highlight.id === opts.parent));
        const isSelected = !preview && selectedConstraints && selectedConstraints.has(c);
        // Draw unified horizontal glyph (bg first, icon last)
        drawUnifiedGlyph(c, pos.x, pos.y, 'icon-hv', 0);
        break;
      }

      case CONSTRAINT_TYPES.VERTICAL: {
        const j1 = joints.get(c.joints[0]), j2 = joints.get(c.joints[1]);
        if(!j1 || !j2) return;
        const mx = (j1.x + j2.x)/2, my = (j1.y + j2.y)/2;
        const { nx, ny } = perpendicularNormal(j1, j2);
        const perpOffset = scale(GLYPH_OFFSET_PX);
        const smartPos = smartGlyphPosMap.get(c);
        const pos = c.__pos ? { x: c.__pos.x, y: c.__pos.y } : (smartPos ? { x: smartPos.x, y: smartPos.y } : { x: mx + nx * perpOffset, y: my + ny * perpOffset });
        try{ c.glyphPos = pos; }catch(_){ }
        const isHovered = !preview && highlight.kind === 'constraint' && (highlight.id === c || (opts && opts.parent && highlight.id === opts.parent));
        const isSelected = !preview && selectedConstraints && selectedConstraints.has(c);
        // Draw unified vertical glyph (bg first, icon last)
        drawUnifiedGlyph(c, pos.x, pos.y, 'icon-hv', 0);
        break;
      }

      case CONSTRAINT_TYPES.PERPENDICULAR: {
        const pos = lineNormalGlyphPos(c); // the one spot of a line-pair glyph (TASK 1056: a parallel's too)
        if(!pos) return;
        // Perpendicular: use helper to ensure consistent layering
        drawUnifiedGlyph(c, pos.x, pos.y, 'icon-perpendicular');
        break;
      }

      case CONSTRAINT_TYPES.POINT_ON_LINE: {
        const pt = opJoints.get(c.joint); if(!pt) return;
        const isHovered = isGlyphHovered;
        const isSelected = isGlyphSelected;

        // Draw selection halo (offset upwards to sit above the joint)

        const smartPos = smartGlyphPosMap.get(c);
        const pos = c.__pos ? { x: c.__pos.x, y: c.__pos.y } : (smartPos ? { x: smartPos.x, y: smartPos.y } : { x: pt.x, y: pt.y - scale(GLYPH_OFFSET_PX) });
        try{ c.glyphPos = { x: pos.x, y: pos.y }; }catch(_){ }

        // Draw point-on-line using unified helper (badge look keeps the coincident sprite; fusion has its own glyph)
        drawUnifiedGlyph(c, pos.x, pos.y, 'icon-coincident');
        break;
      }

      case CONSTRAINT_TYPES.COLLINEAR: {
        // Allow preview-only position via c.__pos or fall back to middle joint
        let px, py;
        let nx = 0, ny = -1;

        if(c.__pos){ px = c.__pos.x; py = c.__pos.y; }
        else {
          if(c.shapes && c.shapes.length >= 2){
             // Position at midpoint of first line
             const s1 = opShapes.find(s => s.id === c.shapes.find(id => !isReferenceShapeId(id)));
             if(s1 && s1.joints){
                 const j1 = opJoints.get(s1.joints[0]), j2 = opJoints.get(s1.joints[1]);
                 if(j1 && j2){
                     px = (j1.x + j2.x)/2; py = (j1.y + j2.y)/2;
                     const n = perpendicularNormal(j1, j2); nx = n.nx; ny = n.ny;
                 }
             }
          } else if(c.joints && c.joints.length >= 3) {
             const midIdx = Math.floor(c.joints.length / 2);
             const midJoint = opJoints.get(c.joints[midIdx]); if(!midJoint) return;
             px = midJoint.x; py = midJoint.y;
             // Compute normal from neighbors
             const a = opJoints.get(c.joints[Math.max(0, midIdx - 1)]);
             const b = opJoints.get(c.joints[Math.min(c.joints.length - 1, midIdx + 1)]);
             if(a && b){
                const n = perpendicularNormal(a, b); nx = n.nx; ny = n.ny;
             }
          }
        }
        if (px === undefined || py === undefined) return;

        const perpOffset = scale(GLYPH_OFFSET_PX);
        const smartPos = smartGlyphPosMap.get(c);
        const pos = c.__pos ? { x: c.__pos.x, y: c.__pos.y } : (smartPos ? { x: smartPos.x, y: smartPos.y } : { x: px + nx * perpOffset, y: py + ny * perpOffset });
        try{ c.glyphPos = pos; }catch(_){ }
        // Render standard collinear icon
        drawUnifiedGlyph(c, pos.x, pos.y, 'icon-collinear');
        break;
      }

      case CONSTRAINT_TYPES.TANGENT: {
        // The ONE tangent glyph sits at the touch point, pushed TANGENT_GLYPH_OFFSET_PX off it along the curves' normal there
        // (tangentGlyphSpot: every tangent, line-circle and circle / arc pairs, task 1038).
        const spot = tangentGlyphSpot(c, opShapes, opJoints);
        if (!spot) return;
        const offset = scale(TANGENT_GLYPH_OFFSET_PX);
        const gx = spot.x + spot.nx * offset, gy = spot.y + spot.ny * offset;
        const isHovered = !preview && highlight.kind === 'constraint' && (highlight.id === c || (opts && opts.parent && highlight.id === opts.parent));
        const isSelected = !preview && selectedConstraints && selectedConstraints.has(c);
        const pos = c.__pos ? { x: c.__pos.x, y: c.__pos.y } : { x: gx, y: gy };
        drawUnifiedGlyph(c, pos.x, pos.y, 'icon-tangent');
        break;
      }

      case CONSTRAINT_TYPES.EQUAL: {
        // Equal glyph: midpoint of first shape (usually a line)
        let gx = null, gy = null;
        if (c.__pos) { gx = c.__pos.x; gy = c.__pos.y; }
        else if (c.shapes && c.shapes.length > 0) {
          const s0 = opShapes.find(s => s.id === c.shapes[0]);
          if (s0) {
            if (s0.type === 'line' && s0.joints && s0.joints.length >= 2) {
                const a0 = opJoints.get(s0.joints[0]); const b0 = opJoints.get(s0.joints[1]);
                if (a0 && b0) { 
                    gx = (a0.x + b0.x)/2; gy = (a0.y + b0.y)/2; 
                    const { nx, ny } = perpendicularNormal(a0, b0);
                    const offset = scale(GLYPH_OFFSET_PX);
                    gx += nx * offset; gy += ny * offset;
                }
            } else if ((s0.type === 'circle' || s0.type === 'arc') && s0.joints && s0.joints.length >= 1) {
                const center = joints.get(s0.joints[0]);
                if (center) {
                    let r = s0.radius;
                    let angle = -Math.PI / 4;
                    if (typeof r !== 'number' && s0.joints.length >= 2) {
                        const rim = joints.get(s0.joints[1]);
                        if (rim) {
                            r = Math.hypot(rim.x - center.x, rim.y - center.y);
                            angle = Math.atan2(rim.y - center.y, rim.x - center.x);
                        }
                    }
                    if (typeof r === 'number' || r > 0) {
                        const offset = scale(GLYPH_OFFSET_PX);
                        gx = center.x + Math.cos(angle) * (r + offset);
                        gy = center.y + Math.sin(angle) * (r + offset);
                    }
                }
            }
          }
        }
        if (gx === null) break;
        const smartPos = smartGlyphPosMap.get(c);
        const pos = c.__pos ? { x: c.__pos.x, y: c.__pos.y } : (smartPos ? { x: smartPos.x, y: smartPos.y } : { x: gx, y: gy });
        try{ c.glyphPos = pos; }catch(_){ }
        drawUnifiedGlyph(c, pos.x, pos.y);
        break;
      }

      case CONSTRAINT_TYPES.SYMMETRIC: {
        // one of the two glyphs (the caller passes each entity's anchor as __pos)
        if (!c.__pos) return;
        drawUnifiedGlyph(c, c.__pos.x, c.__pos.y, 'icon-symmetric', 0, { parent: opts.parent });
        break;
      }

      case 'midpoint': {
        // Midpoint glyph: positioned at the midpoint joint (usually index 2) or average of endpoints
        let mx, my;
        if (c.joints && c.joints.length >= 3) {
            const midJ = joints.get(c.joints[2]);
            if (midJ) { mx = midJ.x; my = midJ.y; }
        }
        if (mx === undefined && c.joint) {   // task 875: the arc form { joint, shape }: at the point
            const midJ = joints.get(c.joint);
            if (midJ) { mx = midJ.x; my = midJ.y; }
        }
        if (mx === undefined && c.joints && c.joints.length >= 2) {
            const j1 = joints.get(c.joints[0]);
            const j2 = joints.get(c.joints[1]);
            if (j1 && j2) { mx = (j1.x + j2.x)/2; my = (j1.y + j2.y)/2; }
        }
        if (mx === undefined) {
          return;
        }

        const smartPos = smartGlyphPosMap.get(c);
        const pos = c.__pos ? { x: c.__pos.x, y: c.__pos.y } : (smartPos ? { x: smartPos.x, y: smartPos.y } : { x: mx, y: my });
        try{ c.glyphPos = pos; }catch(_){ }

        drawUnifiedGlyph(c, pos.x, pos.y, 'icon-midpoint');
        break;
      }

      default: return;
    }
  }

  // CONSTRAINT GLYPHS - Rendered last so they appear on top of everything
  // glyphSize already defined at top of function
  // TASK 1041: the derived SharedPointCoincident glyphs of this scene (#core/shared-point.js) that the show-on-select rule shows (pointGlyphShown):
  // placed in their joint's glyph bucket and drawn through drawConstraintGlyph like a coincident (its look). The hidden ones are marked hidden for
  // the pick (hover-manager glyphAt) and cost nothing more (a big import has one per joined corner).
  const sharedGlyphs = sharedPointCoincidents(joints, shapes).filter((g) => { const shown = pointGlyphShown(g); if (!shown) g.__visible = false; return shown; });

  // Smart Glyph Layout (Anti-overlap): group constraints by visual target and compute glyph positions
  try {
    const buckets = new Map();
    const push = (k, v) => { if(!buckets.has(k)) buckets.set(k, []); buckets.get(k).push(v); };

    for (const c of [...constraints, ...sharedGlyphs]) {
      // Respect explicit placements: if a constraint already has an explicit __pos, leave it alone
      if (c && c.__pos) { continue; }

      let key = null;
      
      // GLOBAL BUCKETING STRATEGY: Group by visual anchor, regardless of type.
      // Priority: Joint (Cluster) > Shape > Pair

      // 1. Joint-anchored constraints (Coincident, Point-on-Line, etc.)
      // Check if constraint is primarily attached to a single joint (or cluster)
      let primaryJoint = null;
      const dg = declaredGlyph(c); // TASK 1056: a declared type's glyph (#core/constraint-registry.js)
      if ((c.type === CONSTRAINT_TYPES.COINCIDENT || c.type === SHARED_POINT_COINCIDENT) && c.joints && c.joints.length > 0) primaryJoint = c.joints[0];
      else if (c.type === CONSTRAINT_TYPES.POINT_ON_LINE && c.joint) primaryJoint = c.joint;
      else if (dg && dg.anchor === 'joint' && dg.joint(c)) primaryJoint = dg.joint(c); // TASK 1050: the polygon's centre (a declared 'joint' glyph)
      else if (c.joint) primaryJoint = c.joint; // Fallback for generic joint constraints

      if (primaryJoint) {
          const leader = getClusterLeader(primaryJoint);
          
          key = `joint:${leader}`;
      }
      
      // 2. Shape-anchored constraints
      if (!key) {
          if (c.shape) key = `shape:${c.shape}`;
          else if (c.shapes && c.shapes.length > 0) key = `shape:${c.shapes[0]}`;
          else if (c.line) key = `shape:${c.line}`;
          else if (c.circle) key = `shape:${c.circle}`;
          // 3. Pair-anchored constraints (Horizontal/Vertical on 2 joints)
          else if (c.joints && c.joints.length >= 2) {
            // Prefer grouping by shape if a line/shape contains both joints
            const aId = c.joints[0], bId = c.joints[1];
            const shapeMatch = opShapes.find(s => s.joints && s.joints.length >= 2 && s.joints.includes(aId) && s.joints.includes(bId));
            if (shapeMatch) key = `shape:${shapeMatch.id}`;
            else { const [mn, mx] = [aId, bId].sort(); key = `pair:${mn}|${mx}`; }
          } else {
            key = 'misc';
          }
      }
      push(key, c);
    }

    // Distribute glyphs inside each bucket to avoid overlap
    for (const [k, arr] of buckets) {
      const n = arr.length;
      if (n <= 0) continue;

      if (k.startsWith('shape:')) {
        const sid = k.slice(6);
        const s = opShapes.find(ss => ss.id === sid);
        if (s && s.joints && s.joints.length >= 2) {
          // Treat as line: fan around midpoint (radial distribution)
          const jA = opJoints.get(s.joints[0]), jB = opJoints.get(s.joints[1]);
          if (jA && jB) {
            const mx = (jA.x + jB.x) / 2, my = (jA.y + jB.y) / 2;
            const r = Math.max(scale(GLYPH_OFFSET_PX), glyphSize * 2);
            for (let i = 0; i < n; i++) {
              const angle = -Math.PI/4 + (i * (2 * Math.PI / n));
              const c = arr[i];
              if (!c.__pos) { smartGlyphPosMap.set(c, { x: mx + Math.cos(angle) * r, y: my + Math.sin(angle) * r }); }
            }
            continue;
          }
        }
        if (s && s.joints && s.joints.length === 1) {
          // Circle: fan radially around center
          const center = joints.get(s.joints[0]);
          const radius = (typeof s.radius === 'number') ? s.radius : Math.max(scale(16), glyphSize * 3);
          for (let i = 0; i < n; i++) {
            const angle = -Math.PI/2 + (i * (2 * Math.PI / n));
            const r = radius + glyphSize * 2;
            const c = arr[i];
            if (!c.__pos) { smartGlyphPosMap.set(c, { x: center.x + Math.cos(angle) * r, y: center.y + Math.sin(angle) * r }); }
          }
          continue;
        }
      }

      // Joint bucket -> fan around joint
      if (k.startsWith('joint:')) {
        const jid = k.substring(6); // Remove 'joint:' prefix (IDs are strings)
        const center = joints.get(jid);
        if (center) {
          // If only 1 glyph, use the standard tight diagonal offset
          if (n === 1) {
             const c = arr[0];
             const offset = scale(GLYPH_OFFSET_PX);
             if (!c.__pos) { smartGlyphPosMap.set(c, { x: center.x + offset, y: center.y - offset }); }
             continue;
          }

          const r = Math.max(scale(GLYPH_OFFSET_PX), glyphSize * 2);
          for (let i = 0; i < n; i++) {
            const angle = -Math.PI/4 + (i * (2 * Math.PI / n)); // Start at -45deg (diagonal)
            const c = arr[i];
            if (!c.__pos) { smartGlyphPosMap.set(c, { x: center.x + Math.cos(angle) * r, y: center.y + Math.sin(angle) * r }); }
          }
          continue;
        }
      }

      // Pair bucket (two joints) - distribute along their line
      if (k.startsWith('pair:')) {
        const parts = k.substring(5).split('|'); 
        const j0 = parts[0], j1 = parts[1];
        const a = joints.get(j0), b = joints.get(j1);
        if (a && b) {
          const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
          const dx = b.x - a.x, dy = b.y - a.y; const len = Math.hypot(dx, dy);
          const ux = len > 0 ? dx / len : 1, uy = len > 0 ? dy / len : 0;
          const spacing = Math.max(ICON_PX * 0.8, scale(12));
          // Calculate normal for offset
          const { nx, ny } = perpendicularNormal(a, b);
          const perpOffset = scale(GLYPH_OFFSET_PX);
          for (let i = 0; i < n; i++) {
            const off = (i - (n - 1) / 2) * spacing;
            const c = arr[i];
            if (!c.__pos) { smartGlyphPosMap.set(c, { x: mx + ux * off + nx * perpOffset, y: my + uy * off + ny * perpOffset }); }
          }
          continue;
        }
      }

      // Fallback: distribute vertically near the view center of the first constraint
      for (let i = 0; i < n; i++) {
        const c = arr[i];
        if (!c.glyphPos && !c.__pos) try { c.glyphPos = { x: (c.__pos ? c.__pos.x : 0) + (i * glyphSize * 1.6), y: (c.__pos ? c.__pos.y : 0) - (i * glyphSize * 1.6) }; } catch (_) {}
      }
    }
  } catch (_){ /* layout pass is best-effort; swallow any errors */ }

  // The glyph anchor of a constraint operand SHAPE (a dual-glyph constraint draws one per operand): a line's midpoint pushed out along its
  // normal; a circle / arc just outside its rim at a stable angle. { x, y, dir } or null.
  const glyphAnchorOfShape = (shape, offsetPx = GLYPH_OFFSET_PX) => {
    const offset = scale(offsetPx);
    if (!shape || !shape.joints || shape.joints.length < 1) return null;
    if (shape.type === 'line' && shape.joints.length >= 2) {
      const a = opJoints.get(shape.joints[0]);
      const b = opJoints.get(shape.joints[1]);
      if (!a || !b) return null;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const { nx, ny } = perpendicularNormal(a, b);
      return { x: mx + nx * offset, y: my + ny * offset, dir: { x: b.x - a.x, y: b.y - a.y } };
    }
    // Circles/arcs: place glyph just outside radius along a stable angle
    const center = opJoints.get(shape.joints[0]);
    if (!center) return null;
    let r = shape.radius;
    let angle = -Math.PI / 4;
    if (typeof r !== 'number' && shape.joints.length >= 2) {
      const rim = opJoints.get(shape.joints[1]);
      if (rim) {
        r = Math.hypot(rim.x - center.x, rim.y - center.y);
        angle = Math.atan2(rim.y - center.y, rim.x - center.x);
      }
    }
    const radius = (typeof r === 'number' && r > 0) ? r : scale(20);
    return { x: center.x + Math.cos(angle) * (radius + offset), y: center.y + Math.sin(angle) * (radius + offset), dir: { x: Math.cos(angle), y: Math.sin(angle) } };
  };
  // SYMMETRIC (task 563): one glyph on EACH entity, like Fusion (the symmetry line has none). A point's glyph sits beside it on the side away
  // from the line, so the two glyphs mirror each other; a line / circle / arc takes its shape anchor. Operands through the scene (opShapes /
  // opJoints: an axis line resolves). [{ x, y }, { x, y }] or null.
  const symmetricGlyphAnchors = (c) => {
    const o = symmetricOperands(c, opShapes);
    if (!o) return null;
    if (o.form !== 'points') {
      const p = c.shapes.map(id => glyphAnchorOfShape(opShapes.find(s => s.id === id)));
      return p.every(Boolean) ? p.map(q => ({ x: q.x, y: q.y })) : null;
    }
    const a = opJoints.get(o.line[0]), b = opJoints.get(o.line[1]);
    const pts = o.pairs[0].map(id => opJoints.get(id));
    if (!a || !b || pts.some(q => !q)) return null;
    const { nx, ny } = perpendicularNormal(a, b), offset = scale(GLYPH_OFFSET_PX);
    return pts.map(q => { const side = (q.x - a.x) * nx + (q.y - a.y) * ny < 0 ? -1 : 1; return { x: q.x + side * nx * offset, y: q.y + side * ny * offset }; });
  };

  // TASK 658: a pattern's label(s) (no glyph): circular "N x A deg" beside the centre; rectangular "N x d" past each direction's last instance
  // (d = the distance the dialog shows: the spacing, or the total). A `.dim-label`: a double-click / double-tap opens the pattern dialog on it.
  const patternLabels = (c) => {
    const cIdx = constraints.indexOf(c);
    const isHovered = highlight.kind === 'constraint' && highlight.id === c, isSelected = selectedConstraints && selectedConstraints.has(c);
    const color = isHovered ? HOVER_COLOR : isSelected ? '#1e40af' : '#2563eb', strokeW = (isHovered || isSelected) ? scale(2.5) : scale(1.5);
    const sc = { joints: opJoints, shapes: opShapes, constraints };
    const items = patternDimItemsFor(sc, c, scale);
    items.forEach((it, i) => {
      out.push(`<g class="dim-label pattern-label" data-constraint-idx="${cIdx}" data-part="${i}" style="cursor:${(currentTool === 'select' || currentTool === TOOL_MODES.DIMENSION) ? 'pointer' : 'default'}">
        ${dimLabelRect(it.x, it.y, it.w, scale(18), scale(2), color, strokeW)}
        <text ${placeDimLabel(it.x, it.y, null, null, it.text, it.w, false, color).attrs}>${it.text}</text>
      </g>`);
      if (i === 0) { try { c.glyphPos = { x: it.x, y: it.y }; } catch (_) { } }
    });
  };

  for(const c of constraints){
    dimConstraintUnlessLit(c, (selectedConstraints && selectedConstraints.has(c)) || hoveredConstraint === c);
    if (isPatternConstraint(c)) { patternLabels(c); continue; }
    const dg = declaredGlyph(c); // TASK 1056: a declared type's glyph anchor (#core/constraint-registry.js)
    if(c.type === CONSTRAINT_TYPES.COINCIDENT && c.joints && c.joints.length >= 2){
      const a = getClusterLeader(c.joints[0]);
      const b = getClusterLeader(c.joints[1]);
      // Default anchor (if not explicitly placed) will be computed dynamically in drawConstraintGlyph
      drawConstraintGlyph(svg, c);
    } else if(c.type === CONSTRAINT_TYPES.MIDPOINT || (dg && dg.anchor === 'joint')){
      drawConstraintGlyph(svg, c); // TASK 1050: a polygon has ONE glyph, at its centre (a declared 'joint' glyph)
    } else if(((dg && dg.anchor === 'eachShape') || c.type === CONSTRAINT_TYPES.EQUAL || c.type === CONSTRAINT_TYPES.COLLINEAR) && c.shapes && c.shapes.length >= 2){
      // Dual-glyph rendering for shape-pair constraints (parallel, equal, collinear)
      // Draw two glyphs - one attached to each shape involved in the parallel constraint
      const s1 = opShapes.find(s => s.id === c.shapes[0]);
      const s2 = opShapes.find(s => s.id === c.shapes[1]);
      if(s1 && s1.joints && s2 && s2.joints){
        const p1 = glyphAnchorOfShape(s1);
        const p2 = glyphAnchorOfShape(s2);
        if(p1 && p2){
          const c1 = { ...c, __pos: { x: p1.x, y: p1.y } };
          const c2 = { ...c, __pos: { x: p2.x, y: p2.y } };
          try{ c.glyphPos = [{ x: p1.x, y: p1.y }, { x: p2.x, y: p2.y }]; }catch(_){ }
          if (!s1.reference) drawConstraintGlyph(svg, c1, { parent: c }); // an axis gets no glyph (task 539): the real line carries it
          if (!s2.reference) drawConstraintGlyph(svg, c2, { parent: c });
        }
      }
    } else if(c.type === CONSTRAINT_TYPES.SYMMETRIC){
      const anchors = symmetricGlyphAnchors(c);
      if (anchors) {
        try{ c.glyphPos = anchors.map(p => ({ x: p.x, y: p.y })); }catch(_){ }
        for (const p of anchors) drawConstraintGlyph(svg, { ...c, __pos: { x: p.x, y: p.y } }, { parent: c });
      }
    } else if(c.type === CONSTRAINT_TYPES.PERPENDICULAR && c.shapes && c.shapes.length >= 2){
        // Draw glyph on both shapes participating in perpendicular constraint
        const s1 = opShapes.find(s => s.id === c.shapes[0]);
        const s2 = opShapes.find(s => s.id === c.shapes[1]);
        if(s1 && s1.joints && s2 && s2.joints){
          const j1a = opJoints.get(s1.joints[0]), j1b = opJoints.get(s1.joints[1]);
          const j2a = opJoints.get(s2.joints[0]), j2b = opJoints.get(s2.joints[1]);
          if(j1a && j1b && j2a && j2b){
            const mx1 = (j1a.x + j1b.x)/2, my1 = (j1a.y + j1b.y)/2;
            const { nx: nx1, ny: ny1, len: len1 } = perpendicularNormal(j1a, j1b);
            const offset = scale(GLYPH_OFFSET_PX);
            const gx1 = mx1 + nx1 * offset, gy1 = my1 + ny1 * offset;

            const mx2 = (j2a.x + j2b.x)/2, my2 = (j2a.y + j2b.y)/2;
            const { nx: nx2, ny: ny2, len: len2 } = perpendicularNormal(j2a, j2b);
            const gx2 = mx2 + nx2 * offset, gy2 = my2 + ny2 * offset;

            const c1 = { ...c, __pos: { x: gx1, y: gy1 } };
            const c2 = { ...c, __pos: { x: gx2, y: gy2 } };
            try{ c.glyphPos = [{ x: gx1, y: gy1 }, { x: gx2, y: gy2 }]; }catch(_){ }
            if (!s1.reference) drawConstraintGlyph(svg, c1, { parent: c }); // an axis gets no glyph (task 539): the real line carries it
            if (!s2.reference) drawConstraintGlyph(svg, c2, { parent: c });
          }
        }
    } else if(c.type === CONSTRAINT_TYPES.DISTANCE || (c.type === CONSTRAINT_TYPES.OFFSET && c.dimensioned !== false)){
      // Dimension annotation with leader lines (an OFFSET, task 650: the linear dimension from its first source piece to its offset)
      const { j1, j2 } = resolveDimEnds(c);
      if(j1){
        const offset = Number.isFinite(c.offset) ? c.offset : (SolverConfig.DIMENSION_OFFSET || 30);
        const cIdx = constraints.indexOf(c);
        const canEdit = currentTool === 'select' || currentTool === TOOL_MODES.DIMENSION;

        if(c.isRadius){
          const { center, shape, radius, isPlacing, isDrivenFlag, displayVal, angle, labelX, labelY } = radiusDimInfoFor(c, j1, j2, opJoints, opShapes, offset);

          // Leader line from circle edge to label (ghost appearance when placing)
          const visualOpacity = isPlacing ? 0.4 : 1.0;
          const strokeColor = isPlacing ? '#3B82F6' : '#2563eb';
          const edgeX = center.x + Math.cos(angle) * radius;
          const edgeY = center.y + Math.sin(angle) * radius;

          out.push(`<line x1="${edgeX}" y1="${edgeY}" x2="${labelX}" y2="${labelY}" style="stroke:${skv(strokeColor)}" stroke-width="${scale(1.5)}" stroke-opacity="${visualOpacity}" data-constraint-idx="${cIdx}"/>`);

          // TASK 448: on an ARC, a leader outside the arc's sweep still meets the arc's CIRCLE at that angle; a thin dashed
          // EXTENSION of the circle runs from the nearest arc end to that point (inside the sweep: none; circle: none).
          if (shape && shape.type === 'arc' && shape.joints && shape.joints.length >= 3 && radius > 0) {
            const pS = joints.get(shape.joints[1]), pE = joints.get(shape.joints[2]);
            if (pS && pE) {
              const info = arcSweepInfo(center, pS, pE, { sweep: shape.sweep });
              if (!angleInArcSweep(info, angle)) {
                const TAU = Math.PI * 2;
                const wrap = (v) => { v = ((v % TAU) + TAU) % TAU; return v > Math.PI ? v - TAU : v; }; // signed short-way angle
                const aStart = info.a0, aEnd = info.a0 + info.span * info.dir;
                const dS = wrap(angle - aStart), dE = wrap(angle - aEnd);
                const fromStart = Math.abs(dS) <= Math.abs(dE);
                const from = fromStart ? pS : pE, d = fromStart ? dS : dE;
                out.push(`<path d="M ${from.x} ${from.y} A ${radius} ${radius} 0 0 ${d > 0 ? 1 : 0} ${edgeX} ${edgeY}" fill="none" class="dim-arc-extension" data-constraint-idx="${cIdx}" style="stroke:${skv(strokeColor)}" stroke-width="${scale(1)}" stroke-dasharray="${scale(3)},${scale(2)}" stroke-opacity="${visualOpacity * 0.8}"/>`);
              }
            }
          }

          // Draw radius line
          out.push(`<line x1="${center.x}" y1="${center.y}" x2="${edgeX}" y2="${edgeY}" style="stroke:${skv(strokeColor)}" stroke-width="${scale(1)}" stroke-dasharray="${scale(3)},${scale(2)}" stroke-opacity="${visualOpacity * 0.6}"/>`);

          // Arrow at circle edge
          const arrowSize = scale(6);
          out.push(`<polygon points="${edgeX},${edgeY} ${edgeX - Math.cos(angle)*arrowSize + Math.sin(angle)*arrowSize/2},${edgeY - Math.sin(angle)*arrowSize - Math.cos(angle)*arrowSize/2} ${edgeX - Math.cos(angle)*arrowSize - Math.sin(angle)*arrowSize/2},${edgeY - Math.sin(angle)*arrowSize + Math.cos(angle)*arrowSize/2}" style="fill:${skv(strokeColor)}" opacity="${visualOpacity}" data-constraint-idx="${cIdx}"/>`);
          // Label with "R" prefix (wrap in parentheses when driven = false)
          const labelW = scale(50);
          const labelH = scale(18);
          const labelRx = scale(2);
          
          const isHovered = highlight.kind === 'constraint' && highlight.id === c;
          const isSelected = selectedConstraints && selectedConstraints.has(c);
          const labelStrokeColor = isHovered ? HOVER_COLOR : isSelected ? '#1e40af' : '#2563eb';
          const labelStrokeWidth = (isHovered || isSelected) ? scale(2.5) : scale(1.5);
          
          const canEdit = (currentTool === 'select' || currentTool === TOOL_MODES.DIMENSION) && !isDrivenFlag;
          const labelHtml = `<g class="dim-label" data-constraint-idx="${cIdx}" style="cursor:${canEdit ? 'pointer' : 'default'}">${dimensionNameTitle(c)}
            ${dimLabelRect(labelX, labelY, labelW, labelH, labelRx, labelStrokeColor, labelStrokeWidth)}
            <text ${placeDimLabel(labelX, labelY, Math.cos(angle), Math.sin(angle), displayVal, scale(50), false, labelStrokeColor).attrs}>${displayVal}</text>
          </g>`;
          try{ c.glyphPos = { x: labelX, y: labelY }; }catch(_){ }
          if (!c.__editing) { out.push(labelHtml); }
        } else if(j2){
          // Linear dimension (line or point-to-point)
          const isPlacing = !!c.__placing;
          const isDrivenFlag = !!(c.isDriven || c.driven);
          const { displayVal, nx, ny, annotX, annotY, ext1Start, ext1End, ext2Start, ext2End, dimLineStart, dimLineEnd, adx, ady, narrow, centred } = linearDimGeom(c, j1, j2, offset);

          // Visual ghosting when placing
          const visualOpacity = isPlacing ? 0.4 : 1.0;
          const strokeColor = isPlacing ? '#3B82F6' : '#2563eb';

          // Draw extension lines
          out.push(`<line x1="${ext1Start.x}" y1="${ext1Start.y}" x2="${ext1End.x}" y2="${ext1End.y}" style="stroke:${skv(strokeColor)}" stroke-width="${scale(1)}" stroke-opacity="${0.6 * visualOpacity}"/>`);
          out.push(`<line x1="${ext2Start.x}" y1="${ext2Start.y}" x2="${ext2End.x}" y2="${ext2End.y}" style="stroke:${skv(strokeColor)}" stroke-width="${scale(1)}" stroke-opacity="${0.6 * visualOpacity}"/>`);

          // Draw dimension line with arrows
          out.push(`<line x1="${dimLineStart.x}" y1="${dimLineStart.y}" x2="${dimLineEnd.x}" y2="${dimLineEnd.y}" style="stroke:${skv(strokeColor)}" stroke-width="${scale(1.5)}" stroke-opacity="${visualOpacity}" data-constraint-idx="${cIdx}"/>`);

          // Arrow markers (small triangles at ends). Too narrow for two: they flip OUTSIDE the extension lines, pointing in,
          // each with a short stub of dimension line (Fusion).
          const arrowSizeLin = scale(DIM_ARROW_PX);
          const sa = narrow ? -1 : 1;
          const aax = adx * sa, aay = ady * sa;
          out.push(`<polygon points="${dimLineStart.x},${dimLineStart.y} ${dimLineStart.x + aax*arrowSizeLin + nx*arrowSizeLin/2},${dimLineStart.y + aay*arrowSizeLin + ny*arrowSizeLin/2} ${dimLineStart.x + aax*arrowSizeLin - nx*arrowSizeLin/2},${dimLineStart.y + aay*arrowSizeLin - ny*arrowSizeLin/2}" style="fill:${skv(strokeColor)}" data-constraint-idx="${cIdx}"/>`);
          out.push(`<polygon points="${dimLineEnd.x},${dimLineEnd.y} ${dimLineEnd.x - aax*arrowSizeLin + nx*arrowSizeLin/2},${dimLineEnd.y - aay*arrowSizeLin + ny*arrowSizeLin/2} ${dimLineEnd.x - aax*arrowSizeLin - nx*arrowSizeLin/2},${dimLineEnd.y - aay*arrowSizeLin - ny*arrowSizeLin/2}" style="fill:${skv(strokeColor)}" data-constraint-idx="${cIdx}"/>`);
          let leadStart = dimLineStart, leadEnd = dimLineEnd;
          if (narrow) {
            const stub = scale(DIM_ARROW_PX + DIM_NARROW_STUB_PX);
            leadStart = { x: dimLineStart.x - adx * stub, y: dimLineStart.y - ady * stub };
            leadEnd = { x: dimLineEnd.x + adx * stub, y: dimLineEnd.y + ady * stub };
            out.push(`<line class="dim-stub" x1="${dimLineStart.x}" y1="${dimLineStart.y}" x2="${leadStart.x}" y2="${leadStart.y}" style="stroke:${skv(strokeColor)}" stroke-width="${scale(1.5)}" stroke-opacity="${visualOpacity}" data-constraint-idx="${cIdx}"/>`);
            out.push(`<line class="dim-stub" x1="${dimLineEnd.x}" y1="${dimLineEnd.y}" x2="${leadEnd.x}" y2="${leadEnd.y}" style="stroke:${skv(strokeColor)}" stroke-width="${scale(1.5)}" stroke-opacity="${visualOpacity}" data-constraint-idx="${cIdx}"/>`);
          }

          // Clickable text label with background (only editable in select or dim tool)
          const labelW = scale(40);
          const labelH = scale(18);
          const labelRx = scale(2);
          
          const isHovered = highlight.kind === 'constraint' && highlight.id === c;
          const isSelected = selectedConstraints && selectedConstraints.has(c);
          const labelStrokeColor = isHovered ? HOVER_COLOR : isSelected ? '#1e40af' : '#2563eb';
          const labelStrokeWidth = (isHovered || isSelected) ? scale(2.5) : scale(1.5);

          const placed = placeDimLabel(annotX, annotY, adx, ady, displayVal, undefined, centred, labelStrokeColor);
          out.push(...leadLines(linearLead(leadStart, leadEnd, placed.rect, scale(DIM_LEAD_MIN_PX), { underline: !DIM_LABEL_BOX }), strokeColor, visualOpacity, cIdx));

          const canEdit = (currentTool === 'select' || currentTool === TOOL_MODES.DIMENSION) && !isDrivenFlag;
          const labelHtml = `<g class="dim-label" data-constraint-idx="${cIdx}" style="cursor:${canEdit ? 'pointer' : 'default'}">${dimensionNameTitle(c)}
            ${dimLabelRect(annotX, annotY, labelW, labelH, labelRx, labelStrokeColor, labelStrokeWidth)}
            <text ${placed.attrs}>${displayVal}</text>
          </g>`;
          try{ c.glyphPos = { x: annotX, y: annotY }; }catch(_){ }
          if (!c.__editing) {
            out.push(labelHtml);
          }
        }
      }
    } else if (c.type === CONSTRAINT_TYPES.ANGLE && c.shapes && c.shapes.length === 2) {
      // Angle Dimension
      const angGeom = angleDimGeomFor(c, opJoints, opShapes);
      if (angGeom) {
            const { int, radius, startAngle, endAngle, theta, labelX, labelY, delta, isPlacing, isDrivenFlag, displayVal } = angGeom;
            
            // Draw Arc
            const sx = int.x + Math.cos(startAngle) * radius;
            const sy = int.y + Math.sin(startAngle) * radius;
            const ex = int.x + Math.cos(endAngle) * radius;
            const ey = int.y + Math.sin(endAngle) * radius;
            
            const strokeColor = isPlacing ? '#3B82F6' : '#2563eb';
            const visualOpacity = isPlacing ? 0.4 : 1.0;
            
            const cIdx = constraints.indexOf(c);
            const largeArcFlag = (delta > Math.PI) ? 1 : 0;
            const sweepFlag = 1;
            out.push(`<path d="M ${sx} ${sy} A ${radius} ${radius} 0 ${largeArcFlag} ${sweepFlag} ${ex} ${ey}" fill="none" style="stroke:${skv(strokeColor)}" stroke-width="${scale(1.5)}" stroke-opacity="${visualOpacity}" data-constraint-idx="${cIdx}"/>`);
            // If the label was slid past either arrow along the circle, extend the arc from the nearest arrow tip to reach it
            const TAU = Math.PI * 2;
            const normA = (v) => ((v % TAU) + TAU) % TAU;
            const relTheta = normA(theta - startAngle);
            if (relTheta > delta + 1e-6 && relTheta < TAU - 1e-6) {
              const wrapA = (v) => { const w = normA(v); return w > Math.PI ? w - TAU : w; };
              const dS = wrapA(theta - startAngle), dE = wrapA(theta - (startAngle + delta));
              const fromStart = Math.abs(dS) <= Math.abs(dE);
              const fromPt = fromStart ? { x: sx, y: sy } : { x: ex, y: ey };
              const dExt = fromStart ? dS : dE;
              out.push(`<path d="M ${fromPt.x} ${fromPt.y} A ${radius} ${radius} 0 0 ${dExt > 0 ? 1 : 0} ${labelX} ${labelY}" fill="none" class="dim-arc-extension" data-constraint-idx="${cIdx}" style="stroke:${skv(strokeColor)}" stroke-width="${scale(1.5)}" stroke-opacity="${visualOpacity}"/>`);
            }
            
            // Draw Arrows
            const arrowSize = scale(6);
            // The arc runs from startAngle to endAngle in the +angle direction, so each arrow points ALONG the arc, out of its
            // end (tangent t = (-sin a, cos a); the base sits one arrow length back along the arc, spread across the radial r).
            const arcArrow = (px, py, a, back) => {
              const rx = Math.cos(a), ry = Math.sin(a), bx = px - Math.sin(a) * back * arrowSize, by = py + Math.cos(a) * back * arrowSize;
              return `<polygon points="${px},${py} ${bx + rx*arrowSize/2},${by + ry*arrowSize/2} ${bx - rx*arrowSize/2},${by - ry*arrowSize/2}" style="fill:${skv(strokeColor)}" opacity="${visualOpacity}" data-constraint-idx="${cIdx}"/>`;
            };
            out.push(arcArrow(sx, sy, startAngle, 1));
            out.push(arcArrow(ex, ey, endAngle, -1));
            
            const labelW = scale(40);
            const labelH = scale(18);
            const labelRx = scale(2);
            
            const isHovered = highlight.kind === 'constraint' && highlight.id === c;
            const isSelected = selectedConstraints && selectedConstraints.has(c);
            const labelStrokeColor = isHovered ? HOVER_COLOR : isSelected ? '#1e40af' : '#2563eb';
            const labelStrokeWidth = (isHovered || isSelected) ? scale(2.5) : scale(1.5);

            const placedAngle = placeDimLabel(labelX, labelY, -Math.sin(theta), Math.cos(theta), displayVal, undefined, false, labelStrokeColor, { x: Math.cos(theta), y: Math.sin(theta) });

            const canEdit = (currentTool === 'select' || currentTool === TOOL_MODES.DIMENSION) && !isDrivenFlag;
            const labelHtml = `<g class="dim-label" data-constraint-idx="${cIdx}" style="cursor:${canEdit ? 'pointer' : 'default'}">${dimensionNameTitle(c)}
                ${dimLabelRect(labelX, labelY, labelW, labelH, labelRx, labelStrokeColor, labelStrokeWidth)}
                <text ${placedAngle.attrs}>${displayVal}</text>
            </g>`;
            
            // Store computed label position for hit testing and dragging
            try{ c.glyphPos = { x: labelX, y: labelY }; }catch(_){ }
            if (!c.__editing) {
              out.push(labelHtml);
            }
          }
    } else if(c.type === CONSTRAINT_TYPES.POINT_ON_LINE){
      // Small circle with dot for point-on-line constraint
      // FIGURATIVE COINCIDENT: Hidden by default; drawConstraintGlyph will reveal when the attached joint/cluster is selected
      const pt = opJoints.get(c.joint);
      const shape = opShapes.find(s => s.id === c.shape);
      if(pt && shape){
        const isHovered = highlight.kind === 'constraint' && highlight.id === c;
        const isSelected = selectedConstraints && selectedConstraints.has(c);
        const stroke = (isHovered || isSelected) ? '#1e40af' : '#f97316';
        const strokeW = (isHovered || isSelected) ? scale(2.5) : scale(1.5);
        const bgOpacity = (isHovered || isSelected) ? '0.95' : '0.85';
        const bgColor = '#fb923c'; // orange for point-on-line
        drawConstraintGlyph(svg, c);
      }
    } else if(c.type === CONSTRAINT_TYPES.COLLINEAR){
      // Three dots in a line for collinear constraint
      if(c.shapes && c.shapes.length >= 2){
          // Shape-based collinear
          const s1 = opShapes.find(s => s.id === c.shapes[0]);
          if(s1 && s1.joints){
             const j1 = opJoints.get(s1.joints[0]);
             if(j1){
                 // Just trigger the draw call, position logic is inside drawConstraintGlyph
                 drawConstraintGlyph(svg, c);
             }
          }
      }
      else if(c.joints && c.joints.length >= 3){
        // Legacy Joint-based Position at the middle joint
        const midIdx = Math.floor(c.joints.length / 2);
        const midJoint = opJoints.get(c.joints[midIdx]);
        if(midJoint){
          drawConstraintGlyph(svg, c);
        }
      }
    } else if(c.type === CONSTRAINT_TYPES.TANGENT){
      // every tangent (line-circle, circle / arc pairs): its spot and operands are resolved by drawConstraintGlyph (tangentGlyphSpot, task 1038)
      drawConstraintGlyph(svg, c);
    }
    else if(c.type === CONSTRAINT_TYPES.HORIZONTAL && c.joints && c.joints.length >= 2){
      // Horizontal constraint glyph (single midpoint glyph)
      drawConstraintGlyph(svg, c);
    } else if(c.type === CONSTRAINT_TYPES.VERTICAL && c.joints && c.joints.length >= 2){
      // Vertical constraint glyph (single midpoint glyph)
      drawConstraintGlyph(svg, c);
    }

  }
  for (const c of sharedGlyphs) drawConstraintGlyph(svg, c); // TASK 1041: the SharedPointCoincident glyphs (one per non-owner curve of a shared point)
  // TASK 1046: the offset RELATION glyphs (#core/offset.js offsetRelations, derived from each stored offset record; Fusion's Offset constraint
  // glyph): TWO, one beside a source curve and one beside its copy (offsetRelationCurves), JUST beside each curve's middle (Fusion: about 7 px
  // off the line; here half the icon + 4 px, OFFSET_RELATION_GLYPH_PX, so the icon clears the line and stays clear of the curve's own glyphs at
  // GLYPH_OFFSET_PX), each on the side AWAY from the other curve (so the two never sit on each other or on the other curve, at any offset
  // distance); on a LINE it sits one icon and a quarter along from the middle (OFFSET_RELATION_ALONG_PX: the line's own glyph, an H / V,
  // sits AT the middle), drawn by the ONE glyph helper. Both glyphs are the SAME entity: hovering / selecting either lights both, and
  // constraintTargets lights its curves.
  const OFFSET_RELATION_GLYPH_PX = SYMBOL_SIZE_PX / 2 + 4, OFFSET_RELATION_ALONG_PX = SYMBOL_SIZE_PX * 1.25;
  const offsetRelationAnchors = (pair) => {
    const on = pair.map((sh) => glyphAnchorOfShape(sh, 0)), out = pair.map((sh) => glyphAnchorOfShape(sh, OFFSET_RELATION_GLYPH_PX));
    if (!on.every(Boolean) || !out.every(Boolean)) return null;
    return [0, 1].map((k) => {
      const nx = out[k].x - on[k].x, ny = out[k].y - on[k].y, other = on[1 - k];
      const side = (other.x - on[k].x) * nx + (other.y - on[k].y) * ny > 0 ? -1 : 1;
      const d = pair[k].type === 'line' ? on[k].dir : null, dl = d ? Math.hypot(d.x, d.y) : 0, along = dl ? scale(OFFSET_RELATION_ALONG_PX) / dl : 0;
      return { x: on[k].x + side * nx + (d ? d.x * along : 0), y: on[k].y + side * ny + (d ? d.y * along : 0) };
    });
  };
  for (const g of offsetRelations(constraints)) {
    const pair = show.glyphs ? offsetRelationCurves(g.offset, opShapes) : null;
    const anchors = pair ? offsetRelationAnchors(pair) : null;
    if (!anchors) { g.__visible = false; continue; }
    dimConstraintUnlessLit(g, (selectedConstraints && selectedConstraints.has(g)) || hoveredConstraint === g);
    g.glyphPos = anchors.map((p) => { drawUnifiedGlyph(g, p.x, p.y); return g.glyphPos; });
    g.__visible = true;
  }
  out.dim = null;

  // Debug: constraint visibility summary (use: ug.debug.enable('renderer')). Logged only when {total, visible} CHANGES —
  // draw() runs every frame, and a per-frame line flooded the Diagnostic Log buffer (TASK 429).
  const constraintSummary = { total: (constraints || []).length, visible: (constraints || []).filter(c => c && (c.__isPreview || c.__visible !== false)).length };
  if (constraintSummary.total !== lastLoggedConstraints.total || constraintSummary.visible !== lastLoggedConstraints.visible) {
    lastLoggedConstraints = constraintSummary;
    dbg.log('renderer', 'constraints', constraintSummary);
  }

  // TASK 753: the transform box of the selected / hovered user group (#ui/transform-box.js: Select tool only; nothing for a host without groups)
  out.dim = null;
  if (groupState) out.push(transformBoxMarkup(groupState, zoom, { x0: vb.x, x1: vb.x + vb.width }));

  // Apply accumulated SVG markup in a single DOM update to avoid partial-frame painting.
  // Ensure overlays that must be on top are appended last (guarantees highest stacking within this SVG)
  if (lateOverlay) out.push(lateOverlay);
  // PERFORMANCE: Skip the expensive innerHTML write if the markup is identical to last frame.
  // This avoids full DOM teardown/rebuild when the model is static (no drag, no hover change).
  const markup = out.join('');
  const target = (renderTarget && renderTarget instanceof Element) ? renderTarget : svg;
  // TASK 661: the INACTIVE_SKETCH_OPACITY setting (percent) is the ONE source of the token the .sketch-inactive rule (sketcher.css) reads.
  if (dimsSketches) setInactiveOpacityToken(target);
  if (target._lastMarkup !== markup) {
    target.innerHTML = markup;
    target._lastMarkup = markup;
  }

}