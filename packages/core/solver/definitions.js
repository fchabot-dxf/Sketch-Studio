import { addGrad } from './grad.js'; // THE one way a row writes a joint's derivative (task 533; TASK 1056: shared with the constraint-type modules)
import { radiusValue, addRadiusDerivative } from './radius-operand.js'; // TASK 1060: THE radius operand (shared with the type modules; TASK 1062: and THE size term, read there only)
import { registryFacet } from '../constraint-registry.js';

// Constraint definitions: computeError(params, positions) and computeJacobian(params, positions)
// positions: Float64Array [x0,y0, x1,y1, ...] for joints referenced by indices in 'params.joints', followed by the circle radius
// unknowns (engine.js hasRadiusUnknown).
//
// THE radius operand of a row (radiusValue / addRadiusDerivative) and THE size term (sizeValue / addSizeGrad) live in ./radius-operand.js
// (TASK 1060: moved there, shared with #core/point-on-line.js, #core/tangent.js and #core/equal.js).

function idx(positions, jointIndex) { return jointIndex * 2; }

export const Definitions = {
  // Mouse-spring: soft target used by InteractionSolver to represent a drag 'weak constraint'
  mouse_spring: {
    rows: 2,
    computeError: (params, positions) => {
      const pi = params.joints[0];
      const px = positions[pi*2], py = positions[pi*2+1];
      const tx = (params.value && params.value[0]) || 0;
      const ty = (params.value && params.value[1]) || 0;
      const w = Math.sqrt(params.stiffness || 1e4);
      return [ w * (px - tx), w * (py - ty) ];
    },
    computeJacobian: (params, positions, outRows) => {
      const pi = params.joints[0];
      const w = Math.sqrt(params.stiffness || 1e4);
      addGrad(outRows[0], pi, w, 0);
      addGrad(outRows[1], pi, 0, w);
    }
  },

  // TASK 1056: the rows of every constraint type DECLARED in #core/constraint-registry.js (its `solver` facet: rows, computeError,
  // computeJacobian, and operands when the stored record names shapes): parallel (#core/parallel.js), polygon (#core/polygon.js); TASK 1059:
  // perpendicular, collinear, horizontal, vertical, coincident; TASK 1060: equal, midpoint, pointOnLine, tangent; TASK 1062: symmetric
  // (#core/symmetric.js, its mirror rows), circularPattern, rectangularPattern (#core/pattern.js, the pattern rows), offset (#core/offset.js, the
  // offset rows, its scalar unknown); TASK 1063: distance (#core/distance.js, its row and operands), angle (#core/angle.js). Written there once, never here.
  ...registryFacet('solver'),
};

// THE body point of a shape (task 538): in a BODY drag the mouse spring pulls the point of the shape that was GRABBED, fixed on the
// shape by ONE number computed once at pointer-down from the hit position (param). One entry per shape kind, declared as data:
//   param(P, hit)                the parameter of the grabbed point: P = the shape's joint positions [{x,y}] in shape.joints order
//   point(op, positions)         the body point [x, y] read from the solver positions (op.target = the spring's target, the cursor)
//   grad(op, positions, rows)    d(point)/d(variables): row 0 = d x, row 1 = d y, ACCUMULATED through addGrad / addRadiusDerivative
// op = { joints: dense joint indices of the shape (shape.joints order), param, target: [x, y] (the spring's target), radiusAt / radius /
// rimJoint (the radius operand, engine._radiusOperand: a circle's radius unknown, an arc's live |rim - centre|) }.
//   prefersHold                  indices into shape.joints held for the drag WHEN the body point can still follow the cursor with them
//                                held (engine.bodyDragTarget); released (least change) when it cannot. A temporary hold: solver rows
//                                only, nothing is written to the document.
// A kind with no entry has no body point (bezier: its control points are shape data, not solver unknowns): its body drag keeps the
// joint drag targets of every member (selection-tools.js).
// The rim point on the TARGET's ray from the centre: P = C + r u, u = (target - C) / |target - C| (the grab angle `param` when the target
// sits on the centre), r = the circle's radius unknown or the arc's live radius. Its angle follows the cursor (like Fusion), so P - target
// = (r - |target - C|) u: the spring makes the circle / arc pass through the cursor. dP/dC = I - (r / d)(I - u u^T), dP/dr = u.
const rimDir = (op, positions) => {
  const c = op.joints[0], dx = op.target[0] - positions[c*2], dy = op.target[1] - positions[c*2+1], d = Math.hypot(dx, dy);
  return d > 0 ? { ux: dx / d, uy: dy / d, d } : { ux: Math.cos(op.param), uy: Math.sin(op.param), d: 0 };
};
const RIM_POINT = {
  // A rim drag changes the RADIUS and keeps the CENTRE (joints[0]) whenever the constraints allow it (owner 2026-11-12, like Fusion).
  prefersHold: [0],
  // A rim point depends on the cursor's ray (rimDir): projecting rank-1 pulls onto f.dir keeps tangential flings on fixed-end arcs bounded.
  projectRank1: true,
  param: (P, hit) => Math.atan2(hit.y - P[0].y, hit.x - P[0].x),
  point: (op, positions) => {
    const c = op.joints[0], r = radiusValue(positions, op.radiusAt, op.radius, op.rimJoint, c), { ux, uy } = rimDir(op, positions);
    return [positions[c*2] + r * ux, positions[c*2+1] + r * uy];
  },
  grad: (op, positions, rows) => {
    const c = op.joints[0], r = radiusValue(positions, op.radiusAt, op.radius, op.rimJoint, c), { ux, uy, d } = rimDir(op, positions);
    const k = d > 0 ? r / d : 0;
    addGrad(rows[0], c, 1 - k * (1 - ux * ux), k * ux * uy);
    addGrad(rows[1], c, k * ux * uy, 1 - k * (1 - uy * uy));
    addRadiusDerivative(rows[0], positions, ux, op.radiusAt, op.rimJoint, c);
    addRadiusDerivative(rows[1], positions, uy, op.radiusAt, op.rimJoint, c);
  },
};
export const BODY_POINTS = {
  // a fixed fraction t along the line: P = (1 - t) A + t B (t = the hit projected on AB, 0..1)
  line: {
    prefersHold: [],   // a line translates: nothing held
    param: (P, hit) => {
      const ux = P[1].x - P[0].x, uy = P[1].y - P[0].y, l2 = ux * ux + uy * uy;
      return l2 > 0 ? Math.min(1, Math.max(0, ((hit.x - P[0].x) * ux + (hit.y - P[0].y) * uy) / l2)) : 0.5;
    },
    point: (op, positions) => {
      const a = op.joints[0], b = op.joints[1], t = op.param;
      return [(1 - t) * positions[a*2] + t * positions[b*2], (1 - t) * positions[a*2+1] + t * positions[b*2+1]];
    },
    grad: (op, positions, rows) => {
      const a = op.joints[0], b = op.joints[1], t = op.param;
      addGrad(rows[0], a, 1 - t, 0); addGrad(rows[0], b, t, 0);
      addGrad(rows[1], a, 0, 1 - t); addGrad(rows[1], b, 0, t);
    },
  },
  circle: RIM_POINT,
  arc: RIM_POINT,
};

// Backwards-compatible aliases (camelCase <-> snake_case): the solver's snake_case name of the point-on-line Definition (TASK 1060: declared
// in #core/point-on-line.js, spread above as Definitions.pointOnLine) and the camelCase name of the drag spring, so a lookup works with either.
Definitions.point_on_line = Definitions.pointOnLine;
Definitions.mouseSpring = Definitions.mouse_spring;
