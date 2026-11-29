// packages/core/point-on-line.js - TASK 1060: the POINT ON LINE constraint type (a point held on a line, a circle or an arc), DECLARED ONCE.
// PURE (no DOM). Its entry (POINT_ON_LINE_TYPE) is the one place every consumer reads this type from, through #core/constraint-registry.js (the
// entry shape is documented there): the stored record, the duplicate test, the solver row and its operands, the verifier, the transform effect,
// the joint pairs, the glyph (a POINT glyph, shown on select), the names, the curve-kind refusal, and what it does when its curve is split or
// filleted.
//
// Stored form (constants.js CONSTRAINT_TYPES.POINT_ON_LINE): { type: 'pointOnLine', joint, shape }: the point `joint` lies on the curve `shape`
// (Fusion's addCoincident(point, curve)). The row: on a LINE A-B the signed distance ((P - A) x (B - A)) / |B - A|; on a CIRCLE / an ARC
// |P - centre| - radius (THE radius operand, solver/radius-operand.js: a circle's unknown, an arc's live |rim - centre|).

import { CONSTRAINT_TYPES } from './constants.js';
import { addGrad } from './solver/grad.js';
import { radiusValue, addRadiusDerivative } from './solver/radius-operand.js';
import { getDist, perpendicularDistance } from './geometry.js';
import { jointOnShape } from './constraint-forms.js';

export const POINT_ON_LINE_TYPE = Object.freeze({
  type: CONSTRAINT_TYPES.POINT_ON_LINE,
  // TASK 1068 (owner ruling 2026-11-29): ONE name, the panel's wording, for the notices and the Design panel (the notices said 'Point on Line')
  label: 'Point on line',
  icon: '•',
  structural: true,

  validate: (params) => !!(params.joint && params.shape),
  record: (params) => {
    if (!params.joint || !params.shape) return null;
    const pol = { type: CONSTRAINT_TYPES.POINT_ON_LINE, joint: params.joint, shape: params.shape };
    return pol;
  },
  // the same point on the same curve
  same: (c, params) => c.joint === params.joint && c.shape === params.shape,
  // the ConstraintManager's lookup of the one it just added: the newest point-on-line (as before task 1060)
  justAdded: () => true,
  // its point and its curve
  geometry: (c) => ({ joints: c.joint ? [c.joint] : [], shapes: c.shape ? [c.shape] : [] }),
  // a point cannot be held on a curve whose kind holds none (#core/curve-kinds.js CURVE_REFUSALS: a Bezier)
  curveRefusal: 'pointOnCurve',

  solver: {
    rows: 1,
    computeError: (params, positions) => {
      // Point-on-circle/arc target: residual = dist(point, center) - radius.
      if (params.onCircle) {
        const dx = positions[params.joints[0]*2] - positions[params.joints[1]*2];
        const dy = positions[params.joints[0]*2+1] - positions[params.joints[1]*2+1];
        return Math.hypot(dx, dy) - radiusValue(positions, params.radiusAt, params.radius, params.rimJoint, params.joints[1]);
      }
      const pi = params.joints[0], ai = params.joints[1], bi = params.joints[2];
      const px = positions[pi*2], py = positions[pi*2+1];
      const ax = positions[ai*2], ay = positions[ai*2+1];
      const bx = positions[bi*2], by = positions[bi*2+1];
      const ux = bx - ax, uy = by - ay;
      const wx = px - ax, wy = py - ay;
      const cross = wx * uy - wy * ux; // signed area
      const denom = Math.hypot(ux, uy) || 1e-12;
      return cross / denom;
    },
    computeJacobian: (params, positions, outRow) => {
      // Point-on-circle/arc: r = |P - C| - R, the full derivative (the centre takes part, so a circle can move to meet its point).
      if (params.onCircle) {
        const pi = params.joints[0], ci = params.joints[1];
        const dx = positions[pi*2] - positions[ci*2];
        const dy = positions[pi*2+1] - positions[ci*2+1];
        const d = Math.hypot(dx, dy) || 1e-12;
        addGrad(outRow, pi, dx / d, dy / d);
        addGrad(outRow, ci, -dx / d, -dy / d);
        addRadiusDerivative(outRow, positions, -1, params.radiusAt, params.rimJoint, ci);
        return;
      }
      const pi = params.joints[0], ai = params.joints[1], bi = params.joints[2];
      const px = positions[pi*2], py = positions[pi*2+1];
      const ax = positions[ai*2], ay = positions[ai*2+1];
      const bx = positions[bi*2], by = positions[bi*2+1];
      const ux = bx - ax, uy = by - ay;
      const wx = px - ax, wy = py - ay;
      const denom = Math.hypot(ux, uy) || 1e-12;

      // FULL derivative of r = (w x u)/|u|: the point AND both line endpoints take part, so a point on a line that can still move
      // can move the line (like Fusion), and the DOF analysis reads the same rows the solver steps with.
      const r = (wx * uy - wy * ux) / denom;
      const dd = (dux, duy) => (dux * ux + duy * uy) / denom; // d|u|/d(var)
      addGrad(outRow, pi, uy / denom, -ux / denom);
      addGrad(outRow, ai, ((-uy + wy) - r * dd(-1, 0)) / denom, ((-wx + ux) - r * dd(0, -1)) / denom);
      addGrad(outRow, bi, ((-wy) - r * dd(1, 0)) / denom, ((wx) - r * dd(0, 1)) / denom);
    },
    // the record names its curve (shape): joints [P, A, B] on a line; [P, centre] and the curve's radius operand on a circle / an arc. (Moved
    // verbatim from engine.js _assemble.) Unresolved: no operands.
    operandParams: (c, ctx) => {
      if (!(c.joint && c.shape)) return null;
      const jointIndexMap = ctx.jointIndex;
      const shape = ctx.shapeOf(c.shape);
      if (shape && shape.type === 'line' && shape.joints && shape.joints.length >= 2) {
        return { joints: [ jointIndexMap.get(c.joint), jointIndexMap.get(shape.joints[0]), jointIndexMap.get(shape.joints[1]) ] };
      }
      // Point-on-circle/arc: |P - centre| = radius. joints = [point, center]; a circle's radius is its unknown (radiusAt),
      // an arc's is live through its rim joint (rimJoint). (Without this branch a circle target left params.joints empty
      // -> NaN -> the constraint was silently ignored.)
      else if (shape && (shape.type === 'circle' || shape.type === 'arc') && shape.joints && shape.joints.length >= 1) {
        const op = ctx.radiusOperand(shape);
        return { joints: [ jointIndexMap.get(c.joint), jointIndexMap.get(shape.joints[0]) ], radiusAt: op.at, radius: op.radius, rimJoint: op.rim, onCircle: true };
      }
      return null;
    },
  },

  // the distance of the point from its line / its circle (world units; moved verbatim from constraint-verifier.js)
  residual: (c, joints, shapes) => {
    const pt = joints.get(c.joint);
    const shape = shapes.find(s => s.id === c.shape);
    if (pt && shape) {
        if (shape.type === 'line' && shape.joints.length >= 2) {
            const p1 = joints.get(shape.joints[0]);
            const p2 = joints.get(shape.joints[1]);
            // perpendicularDistance is SIGNED -- point-on-line is satisfied at distance 0
            // regardless of which side, so a negative signed value must be abs'd or a point
            // sitting well off the line on one particular side reads as "satisfied".
            if (p1 && p2) return Math.abs(perpendicularDistance(pt, p1, p2));
        } else if (shape.type === 'circle' || shape.type === 'arc') {
            const center = joints.get(shape.joints[0]);
            let radius = shape.radius;
            if (typeof radius !== 'number' && shape.joints.length > 1) {
                const rim = joints.get(shape.joints[1]);
                if (center && rim) radius = getDist(center, rim);
            }
            if (center && typeof radius === 'number') {
                const dist = getDist(pt, center);
                return Math.abs(dist - radius);
            }
        }
    }
    return 0;
  },

  // TASK 1068: its creation PLACEMENT group (#core/creation-placement.js placementKey: the fitted who-moves table's key; moved verbatim from
  // placementKey's case)
  placement: Object.freeze({ key: (c, q) => { const s = c.shape ? q.shape(c.shape) : null; return q.isLine(s) ? 'pointOnLine' : q.isCirc(s) ? 'pointOnCircle' : null; } }),
  transform: Object.freeze({ rotate: 'keep', scale: 'keep' }),
  // [p, a, b] (a joints form the solver reads): the line's two ends are one operand
  jointPairs: Object.freeze({ 3: [[1, 2]] }),
  // the point it holds ON its curve (the { joint, shape } form, constraint-forms.js jointOnShape)
  onCurve: jointOnShape,
  // a point-on-line at a filleted corner, on one of the two legs, is how the fillet holds its virtual sharp V on that leg: the fillet makes V's
  // own (fillet.js applyFillet), so the stored one is dropped, not doubled (any other constraint naming the corner by `joint` follows V)
  filletLegHold: true,
  // when its curve is split (break.js: a line, an arc, a circle; trim.js: a line's kept right piece), it follows the piece its point lies on
  followSplit: (c, split) => {
    if (c.shape === split.from && c.joint && split.holds(c.joint)) c.shape = split.to;
  },
  // a POINT glyph straight above its point, in that point's glyph bucket, drawn while its point and its curve are drawn; shown only while its
  // point is hovered / selected (the renderer's show-on-select rule)
  glyph: Object.freeze({
    id: 'glyph-coincident', anchor: 'above',
    joint: (c) => c.joint,
    curve: (c) => c.shape,
    spot: (c) => (c.joint ? [c.joint] : null),
  }),
});
