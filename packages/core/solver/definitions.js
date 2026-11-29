import { angleGrad } from './angle-row.js'; // TASK 1059: THE angle row (shared with #core/perpendicular.js; THE right-angle row is read by #core/tangent.js)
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

// TASK 789: the direction a distance between two joints ON each other is differentiated along (see distance computeJacobian): a 3-4-5 unit vector.
const COLLAPSED_DIRECTION = { x: 0.6, y: 0.8 };

export const Definitions = {
  // Distance constraint:
  //   joint-pair  (joints=[a,b], value):                  |a−b| − value
  //   radius      (joints=[center,rim], value):           |rim−center| − value     (synthesized from {shape, isRadius})
  //   line-line   (joints=[P,A,B], value, __lineLine):    |perp dist from P to line AB| − value
  //
  // The line-line case is engine-synthesized from {shapes:[s1,s2]} — P is one
  // endpoint of line 2, AB is line 1. Two parallel lines have constant
  // perpendicular distance, so a single point measure is sufficient when the
  // lines are also constrained parallel (which they typically are by shape
  // construction in CAD UIs); without that, this constraint pulls one endpoint
  // of line 2 toward the target distance from line 1.
  distance: {
    rows: 1,
    computeError: (params, positions) => {
      const targetVal = (params.value || 0) * (params.isDiameter ? 0.5 : 1);
      if (typeof params.radiusAt === 'number') return positions[params.radiusAt] - targetVal;   // a circle's radius (or diameter / 2)
      if (typeof params.radius === 'number') return params.radius - targetVal;                  // constant (locked or rigid-block) circle radius
      if (params.__lineLine) {
        const pi = params.joints[0], ai = params.joints[1], bi = params.joints[2];
        const px = positions[pi*2], py = positions[pi*2+1];
        const ax = positions[ai*2], ay = positions[ai*2+1];
        const bx = positions[bi*2], by = positions[bi*2+1];
        const ux = bx - ax, uy = by - ay;
        const wx = px - ax, wy = py - ay;
        const cross = wx * uy - wy * ux;
        const lu = Math.hypot(ux, uy) || 1e-12;
        // Signed perp distance; subtract sign(initial)·value via abs.
        const signed = cross / lu;
        return Math.abs(signed) - (params.value || 0);
      }
      const ia = params.joints[0], ib = params.joints[1];
      const ax = positions[ia*2], ay = positions[ia*2+1];
      const bx = positions[ib*2], by = positions[ib*2+1];
      // HORIZONTAL / VERTICAL dimension (params.dimMode): drives the PROJECTION, signed so a drag cannot flip it.
      // s = params.dimSign (locked by the engine at first solve; +1 = b is right of / above-in-y of a).
      if (params.dimMode === 'horizontal') return (params.dimSign || 1) * (bx - ax) - (params.value || 0);
      if (params.dimMode === 'vertical') return (params.dimSign || 1) * (by - ay) - (params.value || 0);
      const dx = ax - bx, dy = ay - by;
      return Math.hypot(dx, dy) - targetVal;
    },
    computeJacobian: (params, positions, outRow) => {
      if (typeof params.radiusAt === 'number') { outRow[params.radiusAt] += 1; return; }
      if (typeof params.radius === 'number') return; // constant radius (locked or rigid-block circle)
      if (params.__lineLine) {
        const pi = params.joints[0], ai = params.joints[1], bi = params.joints[2];
        const px = positions[pi*2], py = positions[pi*2+1];
        const ax = positions[ai*2], ay = positions[ai*2+1];
        const bx = positions[bi*2], by = positions[bi*2+1];
        const ux = bx - ax, uy = by - ay;
        const wx = px - ax, wy = py - ay;
        const cross = wx * uy - wy * ux;
        const lu = Math.hypot(ux, uy) || 1e-12;
        const signed = cross / lu;
        const sgn = signed >= 0 ? 1 : -1;
        // d|signed|/dvar = sgn · d(signed)/dvar
        // d(cross/|u|)/dvar — same chain as in tangent's circle-line case.
        const lu3 = lu * lu * lu;
        addGrad(outRow, pi, sgn * (uy / lu), sgn * (-ux / lu));
        addGrad(outRow, ai, sgn * ((wy - uy) / lu + cross * (ux / lu3)), sgn * ((ux - wx) / lu + cross * (uy / lu3)));
        addGrad(outRow, bi, sgn * ((-wy) / lu + cross * (-ux / lu3)), sgn * ((wx) / lu + cross * (-uy / lu3)));
        return;
      }
      const ia = params.joints[0], ib = params.joints[1];
      const ax = positions[ia*2], ay = positions[ia*2+1];
      const bx = positions[ib*2], by = positions[ib*2+1];
      if (params.dimMode === 'horizontal') { const sg = params.dimSign || 1; addGrad(outRow, ia, -sg, 0); addGrad(outRow, ib, sg, 0); return; }
      if (params.dimMode === 'vertical') { const sg = params.dimSign || 1; addGrad(outRow, ia, 0, -sg); addGrad(outRow, ib, 0, sg); return; }
      const dx = ax - bx, dy = ay - by;
      const r = Math.hypot(dx, dy);
      // TASK 789: two joints ON each other (a collapsed line, e.g. saved by an older version that took a 0 length) have no direction: any unit
      // vector is a gradient of |a - b| there. A zero row made the distance count as already determined (the rank test) and the solve could never
      // move the joints apart, so the line could not be repaired by a valid value. COLLAPSED_DIRECTION is on no axis and no diagonal, so it is
      // independent of the horizontal / vertical / perpendicular rows that hold one coordinate of a joint (an axis direction would be dependent on
      // them, and the solve would stay on that axis): the first step leaves the collapse and the true direction takes over.
      if (r === 0) { addGrad(outRow, ia, COLLAPSED_DIRECTION.x, COLLAPSED_DIRECTION.y); addGrad(outRow, ib, -COLLAPSED_DIRECTION.x, -COLLAPSED_DIRECTION.y); return; }
      addGrad(outRow, ia, dx / r, dy / r);
      addGrad(outRow, ib, -dx / r, -dy / r);
    }
  },

  // Angle: the angle dimension between two line segments, value in degrees, in its measured sector (solver/angle-row.js angleRow, task 553).
  //
  // Near the answer the row is r = k (cross(u, v) · cos(t) − turn · dot(u, v) · sin(t)) = |u||v| sin(theta − alpha), t = value · π/180.
  // Special cases there:
  //   t = 0°  → r = k cross(u, v)         (same as parallel)
  //   t = 90° → r = −k turn dot(u, v)     (same as perpendicular, no branch lock)
  // Un-normalized — the residual scales with |u|·|v|, but the Jacobian is exact.
  angle: {
    rows: 1,
    computeError: (params, positions) => {
      const ax = positions[params.joints[0]*2], ay = positions[params.joints[0]*2+1];
      const bx = positions[params.joints[1]*2], by = positions[params.joints[1]*2+1];
      const cx = positions[params.joints[2]*2], cy = positions[params.joints[2]*2+1];
      const dx = positions[params.joints[3]*2], dy = positions[params.joints[3]*2+1];
      return angleGrad(params, bx - ax, by - ay, dx - cx, dy - cy).r;
    },
    computeJacobian: (params, positions, outRow) => {
      const aI = params.joints[0], bI = params.joints[1], cI = params.joints[2], dI = params.joints[3];
      const ax = positions[aI*2], ay = positions[aI*2+1];
      const bx = positions[bI*2], by = positions[bI*2+1];
      const cx = positions[cI*2], cy = positions[cI*2+1];
      const dx = positions[dI*2], dy = positions[dI*2+1];
      const ux = bx - ax, uy = by - ay;
      const vx = dx - cx, vy = dy - cy;
      const { gu, gv } = angleGrad(params, ux, uy, vx, vy);
      const [drdux, drduy] = gu, [drdvx, drdvy] = gv;
      addGrad(outRow, aI, -drdux, -drduy);
      addGrad(outRow, bI,  drdux,  drduy);
      addGrad(outRow, cI, -drdvx, -drdvy);
      addGrad(outRow, dI,  drdvx,  drdvy);
    }
  },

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
  // offset rows, its scalar unknown). Written there once, never here.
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
