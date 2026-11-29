// packages/core/horizontal-vertical.js - TASK 1059: the HORIZONTAL and VERTICAL constraint types, DECLARED ONCE (one family: two joints held level
// or plumb). PURE (no DOM). Their entries (HORIZONTAL_TYPE, VERTICAL_TYPE) are the one place every consumer reads these types from, through
// #core/constraint-registry.js (the entry shape is documented there): the stored record, the duplicate test, the solver row, the verifier, the
// transform effect (the quarter-turn swap), the glyph, the names, and the rules of the line they hold (a delete of it, a break of it).
//
// Stored form (constants.js CONSTRAINT_TYPES.HORIZONTAL / VERTICAL): { type, joints: [a, b] }: a and b at the same y (horizontal) / the same x
// (vertical). Like Fusion's addHorizontal(line) / addVertical(line), stored by the line's two ends (a horizontal of two points is the same record).

import { CONSTRAINT_TYPES, AXIS_SNAP_TARGETS } from './constants.js';
import { addGrad } from './solver/grad.js';
import { resolveJoints } from './geometry.js';
import { shapesTouching, holdsJoints } from './constraint-forms.js';

// The facets the two share; `own` = the type's own: type, label, icon, axis, the type a quarter turn makes it, its solver row, its residual.
const axisType = (own) => Object.freeze({
  type: own.type,
  label: own.label,
  icon: own.icon,
  structural: true,

  validate: (params) => params.joints && Array.isArray(params.joints) && params.joints.length >= 2,
  record: (params) => (!params.joints || params.joints.length < 2 ? null : { type: own.type, joints: params.joints.slice() }),
  // the same joints in any order (and as many)
  same: (c, params) => {
    if (!(c.joints && params.joints)) return false;
    const cSet = new Set(c.joints);
    return params.joints.every(j => cSet.has(j)) && params.joints.length === c.joints.length;
  },
  justAdded: (c, params) => holdsJoints(c, params.joints),
  // TASK 1068: why it cannot exist at all (ConstraintManager._mathPreCheck: two FIXED joints off its axis; moved verbatim from the pre-check's
  // H / V case, its rules with another type are #core/constraint-relations.js rows)
  impossible: (params, ctx) => {
    if (!params.joints || params.joints.length < 2) return null;
    const [j1, j2] = params.joints;
    if (!(ctx.fixed(j1) && ctx.fixed(j2))) return null;
    const p1 = ctx.joints.get(j1), p2 = ctx.joints.get(j2);
    if (!p1 || !p2) return null;
    return Math.abs(own.axis === 'H' ? p1.y - p2.y : p1.x - p2.x) > ctx.tol ? own.fixedOffAxis : null;
  },
  // its joints, and every shape with one of them (the line it holds)
  geometry: (c, shapes) => (c.joints ? { joints: c.joints, shapes: shapesTouching(c.joints, shapes) } : { joints: [], shapes: [] }),

  solver: own.solver,
  residual: own.residual,

  axis: own.axis,
  // TASK 1068: its creation PLACEMENT group (#core/creation-placement.js placementKey: the fitted who-moves table's key) and (TASK 1052,
  // BUG-490) placeAs: on the two ends of ONE line it is that line's PARALLEL to its axis (the built-in reference line, task 539, which never
  // gives way): the solve starts from that parallel's placement (moved verbatim from creation-placement.js placementKey's case and
  // lineAxisParallel)
  placement: Object.freeze({
    key: (c) => (Array.isArray(c.joints) && c.joints.length === 2 ? own.type + '-2pt' : null),
    placeAs: (c, q) => {
      if (!Array.isArray(c.joints) || c.joints.length !== 2) return null;
      const line = q.lineOfPair(c.joints[0], c.joints[1]);
      return line ? { type: CONSTRAINT_TYPES.PARALLEL, params: { shapes: [AXIS_SNAP_TARGETS[own.axisLine].shapeId, line.id] } } : null;
    },
  }),
  transform: Object.freeze({ rotate: 'swapAt90', scale: 'keep' }),
  quarterTurn: own.quarterTurn,
  jointPairs: Object.freeze({ 2: [[0, 1]] }),
  lineEnds: true,
  glyph: Object.freeze({ id: own.glyphId, anchor: 'pair' }),
});

export const HORIZONTAL_TYPE = axisType({
  type: CONSTRAINT_TYPES.HORIZONTAL,
  label: 'Horizontal', icon: '─', axis: 'H', quarterTurn: CONSTRAINT_TYPES.VERTICAL, glyphId: 'glyph-horizontal', fixedOffAxis: 'joints are fixed and not horizontal', axisLine: 'axis-x',
  // the same y for the two joints
  solver: {
    rows: 1,
    computeError: (params, positions) => {
      const a = params.joints[0], b = params.joints[1];
      const ay = positions[a*2 + 1], by = positions[b*2 + 1];
      return ay - by;
    },
    computeJacobian: (params, positions, outRow) => {
      const a = params.joints[0], b = params.joints[1];
      addGrad(outRow, a, 0, 1); addGrad(outRow, b, 0, -1);
    }
  },
  residual: (c, joints) => {
    const pts = resolveJoints(joints, c.joints);
    if (!pts || pts.length < 2) return 0;
    return Math.abs(pts[0].y - pts[1].y);
  },
});

export const VERTICAL_TYPE = axisType({
  type: CONSTRAINT_TYPES.VERTICAL,
  label: 'Vertical', icon: '│', axis: 'V', quarterTurn: CONSTRAINT_TYPES.HORIZONTAL, glyphId: 'glyph-vertical', fixedOffAxis: 'joints are fixed and not vertical', axisLine: 'axis-y',
  // the same x for the two joints
  solver: {
    rows: 1,
    computeError: (params, positions) => {
      const a = params.joints[0], b = params.joints[1];
      const ax = positions[a*2 + 0], bx = positions[b*2 + 0];
      return ax - bx;
    },
    computeJacobian: (params, positions, outRow) => {
      const a = params.joints[0], b = params.joints[1];
      addGrad(outRow, a, 1, 0); addGrad(outRow, b, -1, 0);
    }
  },
  residual: (c, joints) => {
    const pts = resolveJoints(joints, c.joints);
    if (!pts || pts.length < 2) return 0;
    return Math.abs(pts[0].x - pts[1].x);
  },
});

/** The axis ('H' | 'V') a horizontal / vertical constraint holds the joint pair (a, b) on, either order (the first such constraint in
 *  `constraints`), or null: the collinear's refusal of a horizontal and a vertical line (#core/collinear.js). Moved verbatim from
 *  ConstraintManager._lineAxis. */
export function heldAxisOfPair(constraints, a, b) {
  for (const c of constraints) {
    if (!c.joints || c.joints.length < 2) continue;
    const match = (c.joints[0] === a && c.joints[1] === b) || (c.joints[0] === b && c.joints[1] === a);
    if (!match) continue;
    if (c.type === VERTICAL_TYPE.type) return VERTICAL_TYPE.axis;
    if (c.type === HORIZONTAL_TYPE.type) return HORIZONTAL_TYPE.axis;
  }
  return null;
}
