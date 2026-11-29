// packages/core/polygon.js - TASK 1050: the POLYGON constraint, like Fusion 360's Polygon constraint. PURE (no DOM). THE one reader of a stored
// polygon constraint. TASK 1056: and its type, DECLARED ONCE (POLYGON_TYPE, below): every consumer reads it through #core/constraint-registry.js
// (the record: constraints.js createConstraint, load, undo, paste; the duplicate test; the solver rows; the verifier; the transform effect; the
// glyph; the names; the fillet / delete / creation-placement rules of its corners and its centre). The maker is shapes.js makePolygon.
//
// FUSION (recorded by the advisor with Fusion's own commands, ShapePolygonInscribed / Circumscribed / Edge, 6 sides; docs/RECIPE-PARITY-1037.md
// D-5): 6 lines (not construction) sharing their 6 corners, the centre a LONE point, the constraint list ["Polygon()"] and nothing else (no
// dimension, no construction line, no H / V); DOF 4: the centre (2), the size, the rotation.
//
// Stored form (constants.js CONSTRAINT_TYPES.POLYGON):
//   { type: 'polygon', joints: [centre, v0, v1, ..., v(N-1)], shapes: [side0, ..., side(N-1)] }
//   The corners in order of increasing WORLD angle about the centre (makePolygon: world y runs down, so clockwise on screen); side i runs from
//   v(i) to v(i+1), the last one back to v0. The rows read the joints only; the sides name the curves the constraint belongs to (a deleted side
//   takes the constraint with it: #core/delete-manager.js removeGeometry, the generic rule for a constraint naming a deleted shape).
//
// THE rule: a REGULAR N-gon about the centre: every corner is the first one turned about the centre by i 2 pi / N:
//   v(i) - c - R(2 pi i / N) (v0 - c) = 0,   i = 1 .. N-1   (two rows each, x and y; R(t) the world rotation [[cos, -sin], [sin, cos]])
// so the corners lie on one circle about the centre and are evenly spaced. EQUATION COUNT: 2 (N - 1) rows over the 2 (N + 1) unknowns of the
// centre and the corners. The rows are LINEAR in the joints and each v(i), i >= 1, appears in its own two rows only, with the identity: they are
// independent wherever the polygon is (rank 2 (N - 1): the solver is never fed a redundant row) and leave exactly 4 degrees of freedom, the
// centre (2), the size and the rotation (v0 about the centre), Fusion's 4.

import { CONSTRAINT_TYPES } from './constants.js';
import { addGrad } from './solver/grad.js';

const isId = (j) => typeof j === 'string' && j.length > 0;

/** The stored record of a polygon constraint from its params (a new one, or a saved / undone / pasted one), or null when it is not one: a
 *  centre and at least 3 distinct corners, and one side per corner. Fields in this one order (byte-stable saves). */
export function polygonConstraintRecord(params) {
  const joints = params && params.joints, shapes = params && params.shapes;
  if (!Array.isArray(joints) || joints.length < 4 || !joints.every(isId) || new Set(joints).size !== joints.length) return null;
  if (!Array.isArray(shapes) || shapes.length !== joints.length - 1 || !shapes.every(isId)) return null;
  return { type: CONSTRAINT_TYPES.POLYGON, joints: joints.slice(), shapes: shapes.slice() };
}

/** The solver rows of a stored polygon constraint: 2 (N - 1) for N corners (0 when it is not a polygon record). */
export function polygonRowCount(c) {
  return Array.isArray(c && c.joints) && c.joints.length >= 4 ? 2 * (c.joints.length - 2) : 0;
}

/** The turn of corner i of an N-gon (radians, world): i 2 pi / N. */
export const polygonCornerTurn = (i, n) => (2 * Math.PI * i) / n;

/**
 * THE rows' values (world units), the ONE formula the solver (dense joint indices) and the verifier (joint ids) read: `refs` = [centre, v0, ...,
 * v(N-1)], `at(ref)` -> { x, y }. [row x of v1, row y of v1, ..., row x of v(N-1), row y of v(N-1)].
 */
export function polygonRowValues(refs, at) {
  const n = refs.length - 1, c = at(refs[0]), v0 = at(refs[1]);
  const dx = v0.x - c.x, dy = v0.y - c.y;
  const out = [];
  for (let i = 1; i < n; i++) {
    const t = polygonCornerTurn(i, n), cos = Math.cos(t), sin = Math.sin(t), v = at(refs[i + 1]);
    out.push(v.x - c.x - (cos * dx - sin * dy), v.y - c.y - (sin * dx + cos * dy));
  }
  return out;
}

/** The residual the verifier reports (world units): the largest distance of a corner from where the rule puts it (the rows' zero set). 0 when a
 *  joint is missing (nothing to measure: the delete rule removes such a constraint). */
export function polygonResidual(c, joints) {
  if (polygonRowCount(c) === 0 || !c.joints.every((id) => joints.has(id))) return 0;
  const r = polygonRowValues(c.joints, (id) => joints.get(id));
  let worst = 0;
  for (let k = 0; k + 1 < r.length; k += 2) worst = Math.max(worst, Math.hypot(r[k], r[k + 1]));
  return worst;
}

export const POLYGON_TYPE = Object.freeze({
  type: CONSTRAINT_TYPES.POLYGON,
  label: 'Polygon',
  icon: '⬡',
  structural: false,

  // no `validate`: a polygon is made by its maker (shapes.js makePolygon through constraints.js addConstraint), never through the
  // ConstraintManager's pick-and-check path (ConstraintManager.validateParams: false, as for a type it does not take)
  record: (params) => polygonConstraintRecord(params),
  // the same centre and the same corners in the same order
  same: (c, params) => Array.isArray(c.joints) && Array.isArray(params.joints) && c.joints.length === params.joints.length
    && c.joints.every((j, i) => j === params.joints[i]),
  // the centre and the corners, and the sides
  geometry: (c) => ({ joints: c.joints || [], shapes: c.shapes || [] }),

  // params.joints = [centre, v0, ..., v(N-1)] as dense indices (engine.js, the stored joints). The VALUES come from the one formula,
  // polygonRowValues (the verifier reads the same): v(i) - c - R(t_i)(v0 - c), t_i = i 2 pi / N, i = 1 .. N-1, two rows each (x, y). Linear,
  // so the derivatives are the constant coefficients: d/dv(i) = I, d/dv0 = -R(t_i), d/dc = R(t_i) - I.
  solver: {
    rows: (c) => polygonRowCount(c),
    computeError: (params, positions) => polygonRowValues(params.joints, (i) => ({ x: positions[i*2], y: positions[i*2+1] })),
    computeJacobian: (params, positions, outRows) => {
      const j = params.joints, n = j.length - 1, c = j[0], v0 = j[1];
      for (let i = 1; i < n; i++) {
        const t = polygonCornerTurn(i, n), cos = Math.cos(t), sin = Math.sin(t);
        const rx = outRows[2 * (i - 1)], ry = outRows[2 * (i - 1) + 1];
        // row x = vi.x - c.x - (cos (v0.x - c.x) - sin (v0.y - c.y));  row y = vi.y - c.y - (sin (v0.x - c.x) + cos (v0.y - c.y))
        addGrad(rx, j[i + 1], 1, 0); addGrad(rx, v0, -cos, sin); addGrad(rx, c, cos - 1, -sin);
        addGrad(ry, j[i + 1], 0, 1); addGrad(ry, v0, -sin, -cos); addGrad(ry, c, sin, cos - 1);
      }
    }
  },
  // the largest distance of a corner from where the regular N-gon puts it (polygonRowValues: the solver rows' formula)
  residual: (c, joints) => polygonResidual(c, joints),

  transform: Object.freeze({ rotate: 'keep', scale: 'keep' }),   // a regular N-gon stays one under a turn and a uniform scale
  // ONE glyph per polygon (Fusion shows one Polygon constraint), beside its centre: the centre's joint glyph bucket
  glyph: Object.freeze({ id: 'glyph-polygon', anchor: 'joint', joint: (c) => (c.joints && c.joints.length > 0 ? c.joints[0] : null) }),

  // its corners are POINTS of the regular N-gon: a filleted corner stays one of them as the sharp corner V (fillet.js re-links it), and V is
  // kept while the polygon's sides all remain, so deleting the fillet arc leaves the polygon whole (delete-manager.js; the construction radial
  // of a polygon saved before task 1050 kept that V the same way)
  filletKeepsSharp: true,
  // its lone CENTRE belongs to the body of its sides (creation-placement.js bodyOf: the constraint ties the centre to the corners; the
  // construction radii of a polygon saved before task 1050 brought it in as a shape): it moves with the polygon, or holds it as a pivot
  bodyJoints: (c) => [c.joints[0]],
});
