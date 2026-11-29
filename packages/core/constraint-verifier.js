import { getDist } from './geometry.js';
import { constraintReferencesAxis, sceneJoints, sceneShapes } from './reference-lines.js';
import { constraintType, dimensionOf } from './constraint-registry.js'; // TASK 1056: the declared constraint types (#core/constraint-registry.js; TASK 1063: dimensionOf)
import { SolverConfig } from './solver-config.js';

/**
 * TASK 789: the value a dimension shows NOW, read from the geometry (what its canvas label shows while it is a reference): a DISTANCE its
 * measurement (#core/distance.js), an ANGLE between two lines the sector of at most 180 degrees under its label (#core/angle.js
 * measureAngleDimension, the reference rule). null when it cannot be measured (parallel lines, missing geometry, another type). The Parameters table reads it for a reference row
 * after every solve, so a drag shows there as on the canvas.
 */
export function measureDimension(c, joints, shapes) {
    if (!c) return null;
    // TASK 1063: what the dimension measures is its entry's (#core/constraint-registry.js dimension.measured: a distance, an angle)
    const dimension = dimensionOf(c);
    const m = dimension && dimension.measured ? dimension.measured(c, joints, shapes) : null;
    return m && !m.parallel ? m.value : null;
}

export function measureResidual(c, joints, shapes) {
    if (!c) return 0;
    // a constraint that names an axis resolves it in the scene (task 539); every other constraint reads the containers as given
    if (constraintReferencesAxis(c)) { joints = sceneJoints(joints); shapes = sceneShapes(shapes); }

    // TASK 1056: a declared type's residual is its entry's (#core/constraint-registry.js residual: the solver rows' zero set)
    const declared = constraintType(c.type);
    if (declared) return declared.residual(c, joints, shapes);

    return 0;
}

// ---- Degenerate collapse (task 521): no constraint is satisfied by shrinking a shape to a point. ONE shared check, used by every
// "converged, accept" decision (createConstraint's sandbox + post-add solve, commitDimensionEdit). A solve result in which a line
// that had length (or an arc / circle that had a radius) now has under COLLAPSE_RATIO of it is not a solution for ANY constraint type.
export const COLLAPSE_RATIO = 0.01;
const COLLAPSE_ABS_SIZE = 0.02; // world mm: only a line / circle / arc actually reaching ~0 collapses, not a large relative shrink (UX-02)
const MIN_TRACKED_SIZE = 1e-6;

// shape id -> its sizes now, for the shapes that have one: a line [length], a circle [radius], an arc [radius, chord, chord / radius]. The
// chord (the distance between the arc's two end joints, 2R sin(sweep / 2)) vanishes when the sweep goes to 0 or to a full 360: its two ends
// meet (task 550, EA-1: Fusion refuses the coincident of an arc's own ends, "failed to solve").
export function measureShapeSizes(state) {
    const sizes = new Map();
    for (const s of state.shapes || []) {
        if (s.type !== 'line' && s.type !== 'arc' && s.type !== 'circle') continue;
        const a = state.joints.get(s.joints && s.joints[0]);
        const b = state.joints.get(s.joints && s.joints[1]);
        const size = (s.type === 'circle' && typeof s.radius === 'number') ? s.radius : (a && b ? getDist(a, b) : null);
        if (size === null) continue;
        const e = s.type === 'arc' ? state.joints.get(s.joints[2]) : null;
        if (s.type === 'arc' && e) { const chord = getDist(b, e); sizes.set(s.id, [size, chord, size > 0 ? chord / size : 0]); }
        else sizes.set(s.id, [size]);
    }
    return sizes;
}

// The first shape that collapsed since `before` (a measureShapeSizes result), or null. A shape collapses when its size (line length, circle /
// arc radius) falls below COLLAPSE_RATIO of what it was, or -- an arc -- when its two ends meet: its chord AND its chord / radius (the sweep
// as an angle) both fall below COLLAPSE_RATIO (a radius going to 0 shrinks the chord with the same sweep, and a radius growing a lot shrinks
// the angle with the ends apart: neither is the ends meeting). A size the user SET on purpose is exempt: a driving distance dimension on
// exactly the two joints that measure it (a line's ends, an arc's centre and start = its radius, an arc's start and end = its chord) or a
// driving radius dimension on the shape itself (the radius), is the user's own value (0 or tiny included), so it is never judged collapsed.
// `skip`: shape ids judged elsewhere (a fillet radius edit's own tangent legs, which legitimately get very short as R nears its singular
// value: dimension-seams.js judges them by fillet.js filletHasCollapsedLine, an absolute zero length).
export function findCollapsedShape(state, before, skip = null) {
    const after = measureShapeSizes(state);
    // TASK 1065: a driving dimension whose type sets sizes on purpose (#core/constraint-registry.js dimension.setsSize: a distance)
    const driving = (state.constraints || []).filter(c => { const d = dimensionOf(c); return !!(d && d.setsSize) && !c.isDriven && !c.driven; });
    const onPair = (c, p, q) => !c.isRadius && c.joints && c.joints.length === 2 && ((c.joints[0] === p && c.joints[1] === q) || (c.joints[0] === q && c.joints[1] === p));
    const fellSize = (was, now, k) => was[k] >= MIN_TRACKED_SIZE && now[k] < Math.min(COLLAPSE_ABS_SIZE, was[k] * COLLAPSE_RATIO);
    const fellAngle = (was, now, k) => was[k] >= MIN_TRACKED_SIZE && now[k] < was[k] * COLLAPSE_RATIO;
    for (const s of state.shapes || []) {
        const was = before.get(s.id), now = after.get(s.id);
        if (was === undefined || now === undefined || (skip && skip.has(s.id))) continue;
        if (fellSize(was, now, 0) && !driving.some(c => (c.isRadius && c.shape === s.id) || (s.joints && s.joints.length >= 2 && onPair(c, s.joints[0], s.joints[1])))) return s;
        if (was.length === 3 && now.length === 3 && fellSize(was, now, 1) && fellAngle(was, now, 2) && !driving.some(c => onPair(c, s.joints[1], s.joints[2]))) return s;
    }
    return null;
}

/** Task 667: shared indefinite article ("an arc", "a line", "a circle"). */
export function withIndefiniteArticle(noun) {
    const s = String(noun || '');
    return `${/^[aeiou]/i.test(s) ? 'an' : 'a'} ${s}`;
}

// The constraints the geometry does NOT satisfy now: every non-driven constraint whose residual is above the verifier tolerance (the solver's
// own `conflicts`, constraint-solver.js solve, read from the geometry as it stands). A driven dimension is a measurement, never in conflict.
export function unsatisfiedConstraints(constraints, joints, shapes, tolerance = SolverConfig.VERIFIER_TOLERANCE || 0.001) {
    return (constraints || []).filter((c) => !(c.isDriven || c.driven) && measureResidual(c, joints, shapes) > tolerance);
}
