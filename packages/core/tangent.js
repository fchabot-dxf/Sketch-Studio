// packages/core/tangent.js - TASK 1060: the TANGENT constraint type, DECLARED ONCE. PURE (no DOM). Its entry (TANGENT_TYPE) is the one place every
// consumer reads this type from, through #core/constraint-registry.js (the entry shape is documented there): the stored record (two forms), the
// duplicate test, the branch lock of two circles / arcs, the solver row and its operands (the radius operands, the shared-end row), the
// verifier, the transform effect, the glyph, the names, and what it does when its arc is split.
//
// Stored forms (constants.js CONSTRAINT_TYPES.TANGENT):
//   { type: 'tangent', line, circle }        a line tangent to a circle / an arc (the Tangent tool also keeps its picks as `shapes`)
//   { type: 'tangent', shapes: [s1, s2] }    a line and a circle / an arc in either order, or two circles / arcs; `branch` ('external' |
//                                            'internal') is the side two circles / arcs touch on, locked when it is made (lockTangentBranch)

import { CONSTRAINT_TYPES } from './constants.js';
import { addGrad } from './solver/grad.js';
import { rightAngleRow } from './solver/angle-row.js';
import { radiusValue, addRadiusDerivative } from './solver/radius-operand.js';
import { getDist, perpendicularDistance } from './geometry.js';
import { sameUnorderedPair } from './constraint-forms.js';
import { dbg } from './debug.js';

// THE tangent at a shared end (task 1038; ONE rule for line-arc and arc-arc): the two curves share their touch point P (one joint of both),
// so they are tangent when the arc's radius C -> P is at a right angle to the other curve's direction t at P:
//   r = rightAngleRow(P - C, t) / |t|   (a length)
// t = B - A for a line (no branch: either way along it); for an arc t = (P - C2) turned +90 degrees, with the tangent's side as the
// branch (u x t = (P - C) . (P - C2)): 'external', the centres on either side of P, is -1; 'internal' +1.
// The distance forms (|C - line| = r, |C1C2| = r1 + r2 or |r1 - r2|) have a double root when the curves share P (a zero row: the DOF
// counted the tangent as free, BUG-381, audit 1037 N-B). e = params.sharedEnd (sharedEndOperand): { at: P, centre: C, from, to, turned, branch },
// t = to - from, turned +90 degrees when `turned`. (Moved verbatim from solver/definitions.js.)
const sharedEndTangent = (e, positions) => {
  const ux = positions[e.at*2] - positions[e.centre*2], uy = positions[e.at*2+1] - positions[e.centre*2+1];
  const dx = positions[e.to*2] - positions[e.from*2], dy = positions[e.to*2+1] - positions[e.from*2+1];
  const tx = e.turned ? -dy : dx, ty = e.turned ? dx : dy;
  const lt = Math.hypot(tx, ty) || 1e-12;
  const { r, gu, gv } = rightAngleRow(ux, uy, tx, ty, e.branch);
  const value = r / lt;
  // d(value)/dt = gv / |t| - value t / |t|^2; back through the turn (tx = -dy, ty = dx) to d = to - from
  const gtx = gv[0] / lt - value * tx / (lt * lt), gty = gv[1] / lt - value * ty / (lt * lt);
  return { value, gu: [gu[0] / lt, gu[1] / lt], gd: e.turned ? [gty, -gtx] : [gtx, gty] };
};

// THE shared end of a tangent (task 1038, one rule for line-arc and arc-arc): when the other curve (a line's end, an arc's rim) ends ON the
// arc's rim joint P, P is the touch point, and the tangent's row is sharedEndTangent (above): the radius C -> P at a right angle to
// the other curve's direction at P (a line's B - A; an arc's P - C2 turned +90 degrees, with the tangent's side as the branch: -1
// external, +1 internal). The distance rows have a double root there (BUG-381). Returns { at, centre, from, to, turned, branch } as
// dense indices, or null when the two share no such joint (a circle has no rim joint). (Moved verbatim from engine.js _sharedEndTangent.)
function sharedEndOperand(arc, other, jointIndexMap, branch) {
  const rim = arc && arc.type === 'arc' && arc.joints ? arc.joints.slice(1) : [];
  const ends = !other || !other.joints ? [] : other.type === 'line' ? other.joints.slice(0, 2) : other.type === 'arc' ? other.joints.slice(1) : [];
  const p = ends.find(id => rim.includes(id));
  if (p === undefined) return null;
  const [from, to] = other.type === 'line' ? [other.joints[0], other.joints[1]] : [other.joints[0], p];
  const e = { at: jointIndexMap.get(p), centre: jointIndexMap.get(arc.joints[0]), from: jointIndexMap.get(from), to: jointIndexMap.get(to),
    turned: other.type === 'arc', branch: other.type === 'arc' ? branch : null };
  return [e.at, e.centre, e.from, e.to].every(i => typeof i === 'number') ? e : null;
}

// The side of a circle / arc - circle / arc tangent, from the current geometry (TASK 789, Fusion): 'internal' when one is inside the other (the
// smaller one's centre is inside the larger circle: |C1C2| < max(r1, r2), exactly where the internal target |r1 - r2| is nearer than the external
// r1 + r2), else 'external'. Two circles of equal radius cannot be one inside the other (internal would make them one circle): external.
// An arc counts as its whole circle. Writes normalized.branch; a pair that is not two circles / arcs is left without one. (Moved verbatim from
// ConstraintManager.lockTangentBranch: the entry's prepare.)
export function lockTangentBranch(state, normalized) {
    const s1 = state.shapes.find(s => s.id === normalized.shapes[0]);
    const s2 = state.shapes.find(s => s.id === normalized.shapes[1]);
    const isCircular = (s) => !!s && (s.type === 'circle' || s.type === 'arc');
    if (!isCircular(s1) || !isCircular(s2)) return;
    const c1 = state.joints.get(s1.joints && s1.joints[0]);
    const c2 = state.joints.get(s2.joints && s2.joints[0]);
    if (!c1 || !c2) return;
    const radiusOf = (s, c) => {
        if (typeof s.radius === 'number') return s.radius;
        const rim = s.joints.length >= 2 ? state.joints.get(s.joints[1]) : null;
        return rim ? Math.hypot(rim.x - c.x, rim.y - c.y) : 0;
    };
    const r1 = radiusOf(s1, c1), r2 = radiusOf(s2, c2);
    const dist = Math.hypot(c2.x - c1.x, c2.y - c1.y);
    const inside = Math.abs(r1 - r2) > 1e-9 && dist < Math.max(r1, r2);
    normalized.branch = inside ? 'internal' : 'external';
    dbg.log('constraints', '[ConstraintManager] tangent branch locked:', normalized.branch);
}

export const TANGENT_TYPE = Object.freeze({
  type: CONSTRAINT_TYPES.TANGENT,
  label: 'Tangent',
  icon: '◜',
  structural: true,

  // Line+circle OR shapes pair (circle+circle, line+circle)
  validate: (params) => !!(params.line && params.circle)
    || (params.shapes && Array.isArray(params.shapes) && params.shapes.length === 2),
  // (moved verbatim from constraints.js createConstraint)
  record: (params) => {
    // Support multiple parameterizations:
    // - { line: '<id>', circle: '<id>' }
    // - { shapes: ['id1','id2'] } where each shape is a circle or arc or one is a line and the other is a circle/arc
    // Branch lock: preserve 'external' (default) vs 'internal' for circle-circle tangent.
    if (params.line && params.circle) {
      const out = { type: CONSTRAINT_TYPES.TANGENT, line: params.line, circle: params.circle };
      if (Array.isArray(params.shapes) && params.shapes.length === 2) out.shapes = params.shapes.slice();
      if (params.branch === 'external' || params.branch === 'internal') out.branch = params.branch;
      return out;
    }
    if (params.shapes && params.shapes.length === 2) {
      const out = { type: CONSTRAINT_TYPES.TANGENT, shapes: params.shapes.slice() };
      if (params.branch === 'external' || params.branch === 'internal') out.branch = params.branch;
      return out;
    }
    return null;
  },
  // the same line and circle (the line + circle form), or the same two shapes in either order (the shapes form)
  same: (c, params) => !!(c.line && c.circle && params.line && params.circle && c.line === params.line && c.circle === params.circle)
    || (!!(c.shapes && params.shapes) && sameUnorderedPair(c.shapes, params.shapes)),
  // the ConstraintManager's lookup of the one it just added: the newest tangent (as before task 1060)
  justAdded: () => true,
  // its line, its circle, its shapes
  geometry: (c) => ({ joints: [], shapes: [...(c.line ? [c.line] : []), ...(c.circle ? [c.circle] : []), ...(c.shapes || [])] }),
  // Branch lock: a TANGENT between two circles / arcs keeps the side they are on (Fusion): chosen ONCE here from the current geometry
  // (lockTangentBranch: one inside the other = 'internal', else 'external') and stored on the constraint, so it is saved, loaded and undone
  // with it. A tangent without the field (a file saved before task 789) solves external, as it always did (the solver row). (Moved from the
  // ConstraintManager's pre-steps.)
  prepare: (state, normalized) => {
    if (normalized.shapes && normalized.shapes.length === 2 && normalized.branch == null) lockTangentBranch(state, normalized);
    return null;
  },

  solver: {
    rows: 1,
    computeError: (params, positions) => {
      // Curves that share their touch point (a fillet, an arc slot's corner): THE shared-end row (sharedEndTangent), line-arc and arc-arc.
      if (params.sharedEnd) return sharedEndTangent(params.sharedEnd, positions).value;
      // Two modes:
      //   1) circle-circle: params.joints = [C1, C2], params.radii = [r1, r2]
      //      residual = ‖C2−C1‖ − target, target = r1+r2 (external) or |r1−r2| (internal)
      //   2) circle-line:   params.joints = [C, A, B], params.radius = r
      //      residual = (cross² − r²·|u|²) / |u|²  where cross = (C−A) × (B−A), u = B−A
      //      Smooth (no |·|), zero iff distance(C, line) = r.
      if (params.joints && params.joints.length === 2 && Array.isArray(params.radii) && params.radii.length === 2) {
        const i1 = params.joints[0], i2 = params.joints[1];
        const x1 = positions[i1*2], y1 = positions[i1*2+1];
        const x2 = positions[i2*2], y2 = positions[i2*2+1];
        const dx = x2 - x1, dy = y2 - y1;
        const dist = Math.hypot(dx, dy) || 1e-12;
        const at = params.radiiAt || [], rim = params.rimJoints || [];
        const r1 = radiusValue(positions, at[0], params.radii[0], rim[0], i1);
        const r2 = radiusValue(positions, at[1], params.radii[1], rim[1], i2);
        const target = (params.branch === 'internal') ? Math.abs(r1 - r2) : (r1 + r2);
        return dist - target;
      }

      // Circle-line case: residual = |signed_dist(C, line AB)| − radius
      // Linear in |d|, so the gradient stays at unit slope all the way to
      // convergence (unlike d²−r² which shrinks near the optimum and stalls
      // LM at a few-tenths-of-a-percent geometric error).
      const cI = params.joints[0], aI = params.joints[1], bI = params.joints[2];
      const cx = positions[cI*2], cy = positions[cI*2+1];
      const ax = positions[aI*2], ay = positions[aI*2+1];
      const bx = positions[bI*2], by = positions[bI*2+1];
      const ux = bx - ax, uy = by - ay;
      const wx = cx - ax, wy = cy - ay;
      const cross = wx * uy - wy * ux;
      const lu = Math.hypot(ux, uy) || 1e-12;
      const r = radiusValue(positions, params.radiusAt, params.radius, params.rimJoint, cI);
      return Math.abs(cross / lu) - r;
    },
    computeJacobian: (params, positions, outRow) => {
      if (params.sharedEnd) { // u = P - C, d = to - from (ACCUMULATE: P is also `to` of an arc's turned direction)
        const e = params.sharedEnd, { gu, gd } = sharedEndTangent(e, positions);
        addGrad(outRow, e.at, gu[0], gu[1]);
        addGrad(outRow, e.centre, -gu[0], -gu[1]);
        addGrad(outRow, e.to, gd[0], gd[1]);
        addGrad(outRow, e.from, -gd[0], -gd[1]);
        return;
      }
      // circle-circle Jacobian: same as distance w.r.t centers
      if (params.joints && params.joints.length === 2 && Array.isArray(params.radii) && params.radii.length === 2) {
        const i1 = params.joints[0], i2 = params.joints[1];
        const x1 = positions[i1*2], y1 = positions[i1*2+1];
        const x2 = positions[i2*2], y2 = positions[i2*2+1];
        const dx = x2 - x1, dy = y2 - y1;
        const r = Math.hypot(dx, dy) || 1e-12;
        addGrad(outRow, i1, -dx / r, -dy / r);
        addGrad(outRow, i2,  dx / r,  dy / r);
        // each operand's radius (a circle's unknown or an arc's |rim - centre|): target r1 + r2 (external) or |r1 - r2| (internal)
        const at = params.radiiAt || [], rim = params.rimJoints || [];
        const r1 = radiusValue(positions, at[0], params.radii[0], rim[0], i1), r2 = radiusValue(positions, at[1], params.radii[1], rim[1], i2);
        const internal = params.branch === 'internal', s = r1 - r2 >= 0 ? 1 : -1;
        addRadiusDerivative(outRow, positions, internal ? -s : -1, at[0], rim[0], i1);
        addRadiusDerivative(outRow, positions, internal ? s : -1, at[1], rim[1], i2);
        return;
      }

      // Circle-line Jacobian for residual = |s| − r where s = cross/|u|.
      // d|s|/dvar = sgn(s) · ds/dvar.
      const cI = params.joints[0], aI = params.joints[1], bI = params.joints[2];
      const cx = positions[cI*2], cy = positions[cI*2+1];
      const ax = positions[aI*2], ay = positions[aI*2+1];
      const bx = positions[bI*2], by = positions[bI*2+1];
      const ux = bx - ax, uy = by - ay;
      const wx = cx - ax, wy = cy - ay;
      const cross = wx * uy - wy * ux;
      const lu = Math.hypot(ux, uy) || 1e-12;
      const s = cross / lu;
      const sgn = s >= 0 ? 1 : -1;
      // ∂cross/∂{Cx,Cy} = (uy, −ux)
      // ∂cross/∂{Ax,Ay} = (wy − uy,  ux − wx)
      // ∂cross/∂{Bx,By} = (−wy,       wx)
      // ∂(1/|u|)/∂{Ax,Ay} = ( ux/|u|³,  uy/|u|³)
      // ∂(1/|u|)/∂{Bx,By} = (−ux/|u|³, −uy/|u|³)
      // ∂(1/|u|)/∂{Cx,Cy} = 0
      const lu3 = lu * lu * lu;
      addGrad(outRow, cI, sgn * (uy / lu), sgn * (-ux / lu));
      addGrad(outRow, aI, sgn * ((wy - uy) / lu + cross * (ux / lu3)), sgn * ((ux - wx) / lu + cross * (uy / lu3)));
      addGrad(outRow, bI, sgn * ((-wy) / lu + cross * (-ux / lu3)), sgn * ((wx) / lu + cross * (-uy / lu3)));
      addRadiusDerivative(outRow, positions, -1, params.radiusAt, params.rimJoint, cI);
    },
    // Support tangent: circle-circle (via shapes), or line+circle (via {line, circle} or shapes [line, circle] / [circle, line]). (Moved verbatim
    // from engine.js _assemble: the radius operands, ctx.radiusOperand; the shared end, sharedEndOperand.)
    operandParams: (c, ctx) => {
      const jointIndexMap = ctx.jointIndex, shapeOf = ctx.shapeOf;
      const params = {};
      let lineId = c.line;
      let circleId = c.circle;
      if ((!lineId || !circleId) && c.shapes && c.shapes.length === 2) {
        const sA = shapeOf(c.shapes[0]);
        const sB = shapeOf(c.shapes[1]);
        if (sA && sB) {
          if ((sA.type === 'circle' || sA.type === 'arc') && (sB.type === 'circle' || sB.type === 'arc')) {
            const cA = sA.joints && sA.joints.length > 0 ? sA.joints[0] : null;
            const cB = sB.joints && sB.joints.length > 0 ? sB.joints[0] : null;
            if (cA && cB) {
              const idxA = jointIndexMap.get(cA);
              const idxB = jointIndexMap.get(cB);
              if (typeof idxA === 'number' && typeof idxB === 'number') {
                params.joints = [ idxA, idxB ];
                const opA = ctx.radiusOperand(sA), opB = ctx.radiusOperand(sB);
                params.radii = [opA.radius, opB.radius];
                params.radiiAt = [opA.at, opB.at];       // a circle operand reads its radius unknown
                params.rimJoints = [opA.rim, opB.rim];   // an arc operand's radius is live through its rim joint
                const shared = sharedEndOperand(sA, sB, jointIndexMap, c.branch === 'internal' ? 1 : -1);
                if (shared) params.sharedEnd = shared;
              }
            }
          } else if (sA.type === 'line' && (sB.type === 'circle' || sB.type === 'arc')) {
            lineId = sA.id;
            circleId = sB.id;
          } else if (sB.type === 'line' && (sA.type === 'circle' || sA.type === 'arc')) {
            lineId = sB.id;
            circleId = sA.id;
          }
        }
      }
      // Tangent line+circle (created by the UI tool with {line, circle} fields or mapped from shapes).
      // Synthesize joints = [center, A, B] and pass radius via params.radius.
      if (lineId && circleId) {
        const lineShape = shapeOf(lineId);
        const circShape = shapeOf(circleId);
        if (lineShape && lineShape.type === 'line' && lineShape.joints && lineShape.joints.length >= 2 &&
            circShape && (circShape.type === 'circle' || circShape.type === 'arc') && circShape.joints && circShape.joints.length >= 1) {
          const cIdx = jointIndexMap.get(circShape.joints[0]);
          const aIdx = jointIndexMap.get(lineShape.joints[0]);
          const bIdx = jointIndexMap.get(lineShape.joints[1]);
          if (typeof cIdx === 'number' && typeof aIdx === 'number' && typeof bIdx === 'number') {
            params.joints = [cIdx, aIdx, bIdx];
            // Shared endpoint (a fillet: the line ends ON the arc's rim joint): THE shared-end row (sharedEndTangent)
            const shared = sharedEndOperand(circShape, lineShape, jointIndexMap, null);
            if (shared) params.sharedEnd = shared;
            // a circle's radius unknown or an arc's live |rim - centre| takes part in the row
            const op = ctx.radiusOperand(circShape);
            params.radiusAt = op.at; params.radius = op.radius; params.rimJoint = op.rim;
          }
        }
      }
      return params;
    },
  },

  // (moved verbatim from constraint-verifier.js)
  residual: (c, joints, shapes) => {
    const isCircle = s => s && (s.type === 'circle' || s.type === 'arc');
    const isLine = s => s && s.type === 'line';
    const getR = (s, center) => {
        if (typeof s.radius === 'number') return s.radius;
        if (s.joints && s.joints.length > 1) {
            const rim = joints.get(s.joints[1]);
            if (rim) return getDist(center, rim);
        }
        return 0;
    };

    // Line + Circle form (c.line / c.circle)
    if (c.line && c.circle) {
        const lineShape = shapes.find(s => s.id === c.line);
        const circleShape = shapes.find(s => s.id === c.circle);
        if (lineShape && circleShape && lineShape.joints && circleShape.joints) {
            const a = joints.get(lineShape.joints[0]);
            const b = joints.get(lineShape.joints[1]);
            const center = joints.get(circleShape.joints[0]);
            if (a && b && center) {
                const r = getR(circleShape, center);
                // perpendicularDistance is SIGNED (which side of the line the center is on);
                // tangency means |signed dist| == r, so abs the DISTANCE first, then compare --
                // `signed - r` (no inner abs) reads as satisfied/violated by the wrong amount
                // whenever the center is on the negative-normal side (confirmed live: a genuinely
                // near-tangent circle on that side measured ~2r off instead of ~0).
                return Math.abs(Math.abs(perpendicularDistance(center, a, b)) - r);
            }
        }
    }
    // Shapes form (c.shapes)
    if (c.shapes && c.shapes.length === 2) {
        const s1 = shapes.find(s => s.id === c.shapes[0]);
        const s2 = shapes.find(s => s.id === c.shapes[1]);
        if (!s1 || !s2) return 0;
        if ((isLine(s1) && isCircle(s2)) || (isLine(s2) && isCircle(s1))) {
            const lineS = isLine(s1) ? s1 : s2;
            const circS = isCircle(s1) ? s1 : s2;
            const a = joints.get(lineS.joints[0]), b = joints.get(lineS.joints[1]);
            const center = joints.get(circS.joints[0]);
            if (a && b && center) {
                const r = getR(circS, center);
                // Same sign fix as the c.line/c.circle branch above.
                return Math.abs(Math.abs(perpendicularDistance(center, a, b)) - r);
            }
        }
        if (isCircle(s1) && isCircle(s2)) {
            const c1 = joints.get(s1.joints[0]), c2 = joints.get(s2.joints[0]);
            if (c1 && c2) {
                const r1 = getR(s1, c1), r2 = getR(s2, c2);
                const dist = getDist(c1, c2);
                return Math.min(Math.abs(dist - (r1 + r2)), Math.abs(dist - Math.abs(r1 - r2)));
            }
        }
    }
    return 0;
  },

  // TASK 1068: its creation PLACEMENT group (#core/creation-placement.js placementKey: the fitted who-moves table's key; moved verbatim from
  // placementKey's case)
  placement: Object.freeze({
    key: (c, q) => {
      const pair = c.line && c.circle ? [q.shape(c.line), q.shape(c.circle)] : [q.operand(c, 0), q.operand(c, 1)];
      if (pair.some(x => !x)) return null;
      if (pair.some(q.isLine) && pair.some(q.isCirc)) return 'tangent-line-circle';
      return pair.every(q.isCirc) ? 'tangent-circle-circle' : null;
    },
  }),
  transform: Object.freeze({ rotate: 'keep', scale: 'keep' }),
  // when its ARC (or circle) is split (break.js splitArcConstraints, Break / Trim), it follows the piece its line / other curve meets at one of
  // the piece's rims (and not the rest of the arc); a split LINE keeps it on its first piece (split.meets absent)
  followSplit: (c, split) => {
    if (!split.meets) return;
    if (c.circle === split.from && c.line && split.meets(c.line)) c.circle = split.to;
    else if (Array.isArray(c.shapes) && c.shapes.includes(split.from)) {
      const other = c.shapes.find((id) => id !== split.from);
      if (split.meets(other)) c.shapes = c.shapes.map((id) => (id === split.from ? split.to : id));
    }
  },
  // one glyph at the touch point of its two curves, pushed off it along their normal there (the renderer's tangentGlyphSpot, task 1038)
  glyph: Object.freeze({ id: 'glyph-tangent', anchor: 'touch' }),
});
