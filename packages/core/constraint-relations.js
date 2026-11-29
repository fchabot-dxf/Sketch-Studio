// packages/core/constraint-relations.js - TASK 1068 (batch 2f): the RELATIONS between constraint types, DECLARED ONCE. PURE (no DOM). A rule
// BETWEEN two types (a parallel on a pair that is perpendicular, an angle on two horizontal lines, a vertical across a parallel to a horizontal
// line, an equal of two shapes whose driving sizes differ) is not a facet of ONE type's entry: it is a row of this table, read by the
// ConstraintManager's math pre-check (constraint-manager.js _mathPreCheck: a reason refuses the new constraint before any solve). A type's rule
// with nothing but its own records or fixed points (a coincident of two fixed points, a distance the fixed points contradict) is its entry's
// `impossible` facet (#core/constraint-registry.js). The rows and their reasons moved verbatim from the pre-check's per-type switch (task 1068:
// docs/CONSTRAINT-REGISTRY-1056.md section 13).
//
// A ROW: { adding, existing, on, ..., reason }: `adding` the type being added, `existing` the type of the stored records it is checked against,
// `on` the FORM of the relation (this module owns each form's mechanics, relationConflict below), `reason` the refusal (a string, or a function of
// what the form measured). The forms, each one test of the old pre-check:
//   'samePair'   a stored `existing` record on the same operand pair as the new one: `pair` 'joints' (its first two joints) or 'shapes' (its
//                first two shapes), unordered; `when(value)` optional: only for the new one's value
//   'lineAxes'   the two shapes of the new one, each read for the records of `existing` on its end pair: `test(on1, on2, value)`, on_i(type) =
//                shape i's two ends carry a record of `type`
//   'acrossVia'  the line whose ends are the new one's joint pair, each line a `via` record ties it to, and a stored `existing` record on that
//                line's ends
//   'sameSize'   the size a driving `existing` record gives each of the new one's two shapes (a radius, half a diameter, an aligned length of
//                its ends): `reason(d1, d2)` when both have one and they differ by more than the dimension tolerance

import { CONSTRAINT_TYPES as T } from './constants.js';
import { pairKey, recordsOnPair } from './constraint-forms.js';

// an angle's value that two parallel lines cannot take (not 0 / 180), that two perpendicular ones cannot take (not 90)
const notStraight = (v) => typeof v === 'number' && Math.abs(v % 180) > 0.5;
const notRight = (v) => typeof v === 'number' && Math.abs((v % 180) - 90) > 0.5;

export const CONSTRAINT_RELATIONS = Object.freeze([
  // H vs V on the same joint pair
  { adding: T.HORIZONTAL, existing: T.VERTICAL, on: 'samePair', pair: 'joints', reason: 'conflicts with Vertical' },
  { adding: T.VERTICAL, existing: T.HORIZONTAL, on: 'samePair', pair: 'joints', reason: 'conflicts with Horizontal' },
  // parallel vs perpendicular on the same shape pair
  { adding: T.PARALLEL, existing: T.PERPENDICULAR, on: 'samePair', pair: 'shapes', reason: 'conflicts with Perpendicular' },
  { adding: T.PERPENDICULAR, existing: T.PARALLEL, on: 'samePair', pair: 'shapes', reason: 'conflicts with Parallel' },
  // an angle vs a parallel / a perpendicular on the same shape pair
  { adding: T.ANGLE, existing: T.PARALLEL, on: 'samePair', pair: 'shapes', when: notStraight, reason: 'conflicts with Parallel (angle must be 0° or 180°)' },
  { adding: T.ANGLE, existing: T.PERPENDICULAR, on: 'samePair', pair: 'shapes', when: notRight, reason: 'conflicts with Perpendicular (angle must be 90°)' },
  // a parallel / a perpendicular / an angle vs the H / V of its two lines
  { adding: T.PARALLEL, existing: [T.HORIZONTAL, T.VERTICAL], on: 'lineAxes', test: (a, b) => (a(T.HORIZONTAL) && b(T.VERTICAL)) || (a(T.VERTICAL) && b(T.HORIZONTAL)),
    reason: 'one line is Horizontal, other is Vertical' },
  { adding: T.PERPENDICULAR, existing: [T.HORIZONTAL, T.VERTICAL], on: 'lineAxes', test: (a, b) => (a(T.HORIZONTAL) && b(T.HORIZONTAL)) || (a(T.VERTICAL) && b(T.VERTICAL)),
    reason: 'both lines have same orientation' },
  { adding: T.ANGLE, existing: [T.HORIZONTAL, T.VERTICAL], on: 'lineAxes', test: (a, b, v) => notStraight(v) && a(T.HORIZONTAL) && b(T.HORIZONTAL), reason: 'both lines are Horizontal' },
  { adding: T.ANGLE, existing: [T.HORIZONTAL, T.VERTICAL], on: 'lineAxes', test: (a, b, v) => notStraight(v) && a(T.VERTICAL) && b(T.VERTICAL), reason: 'both lines are Vertical' },
  { adding: T.ANGLE, existing: [T.HORIZONTAL, T.VERTICAL], on: 'lineAxes',
    test: (a, b, v) => notRight(v) && ((a(T.HORIZONTAL) && b(T.VERTICAL)) || (a(T.VERTICAL) && b(T.HORIZONTAL))), reason: 'lines are H and V (angle is 90°)' },
  // an H / V of a line parallel to a V / H line
  { adding: T.VERTICAL, existing: T.HORIZONTAL, on: 'acrossVia', via: T.PARALLEL, reason: 'parallel line is Horizontal' },
  { adding: T.HORIZONTAL, existing: T.VERTICAL, on: 'acrossVia', via: T.PARALLEL, reason: 'parallel line is Vertical' },
  // an equal of two shapes whose driving dimensions differ
  { adding: T.EQUAL, existing: T.DISTANCE, on: 'sameSize', reason: (d1, d2) => `shapes have conflicting fixed dimensions (${d1.toFixed(1)} vs ${d2.toFixed(1)})` },
].map((r) => Object.freeze(r)));

// The size a driving record of type `type` gives shape `sid` (a radius: its value, a diameter's half; an aligned joint-pair length of the shape's
// first two joints), the first such record in `constraints` order, or null (moved verbatim from the pre-check's EQUAL case, getDriving).
function drivingSize(constraints, shapes, type, sid) {
  for (const c of constraints) {
    if (c.type !== type) continue;
    if (c.isDriven || c.driven) continue;
    if (c.isRadius && c.shape === sid && typeof c.value === 'number') return c.isDiameter ? c.value / 2 : c.value; // the radius either way (task 1008: a circle's dimension is a diameter)
    if (c.joints && c.joints.length === 2 && (!c.dimMode || c.dimMode === 'aligned')) {
      const s = shapes.find(sh => sh.id === sid);
      if (s && s.joints && s.joints.length >= 2) {
        const key = pairKey(s.joints[0], s.joints[1]);
        const cKey = pairKey(c.joints[0], c.joints[1]);
        if (key === cKey && typeof c.value === 'number') return c.value;
      }
    }
  }
  return null;
}

// the stored records of `type` on shape s's end pair (its first two joints): none for a shape with fewer
const onEnds = (constraints, s, type) => !!(s.joints && s.joints.length >= 2) && recordsOnPair(constraints, 'joints', s.joints[0], s.joints[1]).some((c) => c.type === type);

/**
 * Why the relations of form `on` refuse a new constraint of type `type` with (normalised) `params`, or null. ctx = { constraints, shapes,
 * matchTol } (the stored records, the shapes, the dimension tolerance). The rows of the form are read in this table's order; within a form the
 * stored records are read in their order, as the per-type pre-check read them.
 */
export function relationConflict(on, type, params, ctx) {
  const rows = CONSTRAINT_RELATIONS.filter((r) => r.on === on && r.adding === type);
  if (rows.length === 0) return null;
  const { constraints, shapes } = ctx;
  if (on === 'samePair') {
    const pair = params[rows[0].pair];
    if (!pair || pair.length < 2) return null;
    for (const c of recordsOnPair(constraints, rows[0].pair, pair[0], pair[1])) {
      for (const r of rows) if (r.existing === c.type && (!r.when || r.when(params.value))) return r.reason;
    }
    return null;
  }
  if (on === 'lineAxes') {
    if (!params.shapes || params.shapes.length < 2) return null;
    const shape1 = shapes.find(s => s.id === params.shapes[0]);
    const shape2 = shapes.find(s => s.id === params.shapes[1]);
    if (!shape1 || !shape2) return null;
    const on1 = (t) => onEnds(constraints, shape1, t), on2 = (t) => onEnds(constraints, shape2, t);
    for (const r of rows) if (r.test(on1, on2, params.value)) return r.reason;
    return null;
  }
  if (on === 'acrossVia') {
    if (!params.joints || params.joints.length < 2) return null;
    const [j1, j2] = params.joints;
    // the line this joint pair is the ends of
    const shape = shapes.find(s => s.joints && s.joints.length >= 2 && pairKey(s.joints[0], s.joints[1]) === pairKey(j1, j2));
    if (!shape) return null;
    for (const c of constraints) {
      const via = rows.filter((r) => r.via === c.type);
      if (via.length === 0 || !c.shapes) continue;
      if (!c.shapes.includes(shape.id)) continue;
      const otherId = c.shapes.find(s => s !== shape.id);
      const otherShape = shapes.find(s => s.id === otherId);
      if (!otherShape || !otherShape.joints || otherShape.joints.length < 2) continue;
      for (const oc of recordsOnPair(constraints, 'joints', otherShape.joints[0], otherShape.joints[1])) {
        for (const r of via) if (r.existing === oc.type) return r.reason;
      }
    }
    return null;
  }
  if (on === 'sameSize') {
    if (!params.shapes || params.shapes.length < 2) return null;
    for (const r of rows) {
      const d1 = drivingSize(constraints, shapes, r.existing, params.shapes[0]);
      const d2 = drivingSize(constraints, shapes, r.existing, params.shapes[1]);
      if (d1 !== null && d2 !== null && Math.abs(d1 - d2) > ctx.matchTol) return r.reason(d1, d2);
    }
    return null;
  }
  return null;
}
