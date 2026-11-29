// packages/core/equal.js - TASK 1060: the EQUAL constraint type, DECLARED ONCE. PURE (no DOM). Its entry (EQUAL_TYPE) is the one place every
// consumer reads this type from, through #core/constraint-registry.js (the entry shape is documented there): the stored record (two forms), the
// duplicate test, the solver row and its operands (the size terms of a circle operand), the verifier, the transform effect, the joint pairs, the
// glyph, the names, and how a fillet / a delete / a break treats it.
//
// Stored forms (constants.js CONSTRAINT_TYPES.EQUAL):
//   { type: 'equal', shapes: [s1, s2] }        two lines the same length, or two circles / arcs the same radius (the Equal tool)
//   { type: 'equal', joints: [a, b, c, d] }    |a - b| = |c - d|: an arc's own structural equal [centre, rim, centre, rim] (#core/shapes.js
//                                              makeArc keeps the arc a circle), a measurement whose ends a fillet keeps at the sharp corner

import { CONSTRAINT_TYPES } from './constants.js';
import { addGrad } from './solver/grad.js';
import { sizeValue, addSizeGrad } from './solver/radius-operand.js';
import { getDist } from './geometry.js';
import { sameUnorderedPair, shapeEndJoints, shapesTouching } from './constraint-forms.js';

export const EQUAL_TYPE = Object.freeze({
  type: CONSTRAINT_TYPES.EQUAL,
  label: 'Equal',
  icon: '=',
  structural: true,

  // Shapes (the usual case) OR explicit joints [a,b,c,d] -> len(a,b)==len(c,d) -- an arc's structural center<->rim equal-radius has only ONE
  // shape, so it uses the definition's other input mode directly (mirrors DISTANCE's joints/shapes dual mode).
  validate: (params) => (params.shapes && Array.isArray(params.shapes) && params.shapes.length === 2)
    || (params.joints && Array.isArray(params.joints) && params.joints.length >= 4),
  record: (params) => {
    // Equality normally operates on two shapes (lines or circles) -- engine.js synthesizes joints from `shapes` at solve time. An arc's two rim
    // points are ONE shape apiece (no second shape to be equal to), so makeArc()'s structural equal-radius constraint needs the definition's
    // OTHER supported input mode directly: explicit joints [a,b,c,d] -> len(a,b) == len(c,d) (the solver row prefers this form when present).
    // Mirrors DISTANCE's existing joints/shapes dual mode.
    if (params.joints && params.joints.length >= 4) {
      return { type: CONSTRAINT_TYPES.EQUAL, joints: params.joints.slice() };
    }
    if (!params.shapes || params.shapes.length < 2) return null;
    return { type: CONSTRAINT_TYPES.EQUAL, shapes: params.shapes.slice() };
  },
  // the same two shapes in either order; the joints form: the same two pairs (each in either order) in either order (moved verbatim from
  // constraints.js hasConstraint)
  same: (c, params) => {
    if (c.shapes && params.shapes) {
      return sameUnorderedPair(c.shapes, params.shapes);
    } else if (c.joints && params.joints && c.joints.length === 4 && params.joints.length === 4) {
      // Joints-based EQUAL (an arc's structural center<->rim pair) -- same 4 joints, either pair order, is the same constraint.
      const cP1 = [c.joints[0], c.joints[1]], cP2 = [c.joints[2], c.joints[3]];
      const pP1 = [params.joints[0], params.joints[1]], pP2 = [params.joints[2], params.joints[3]];
      return (sameUnorderedPair(cP1, pP1) && sameUnorderedPair(cP2, pP2)) || (sameUnorderedPair(cP1, pP2) && sameUnorderedPair(cP2, pP1));
    }
    return false;
  },
  // the ConstraintManager's lookup of the one it just added: the newest equal (as before task 1060)
  justAdded: () => true,
  // its shapes; the joints form: its joints and every shape with one of them
  geometry: (c, shapes) => ({ joints: c.joints || [], shapes: [...(c.shapes || []), ...(c.joints ? shapesTouching(c.joints, shapes) : [])] }),

  solver: {
    rows: 1,
    computeError: (params, positions) => {
      // A circle operand (engine.js): params.terms = [t1, t2], each { at } (a circle's radius unknown) or { a, b } (|a - b|).
      if (params.terms) return sizeValue(params.terms[0], positions) - sizeValue(params.terms[1], positions);
      // Prefer explicit joint pairs when present: [a,b,c,d] -> len(a,b) - len(c,d)
      if (params.joints && params.joints.length >= 4) {
        const a = params.joints[0], b = params.joints[1], c = params.joints[2], d = params.joints[3];
        const ax = positions[a*2], ay = positions[a*2+1];
        const bx = positions[b*2], by = positions[b*2+1];
        const cx = positions[c*2], cy = positions[c*2+1];
        const dx = positions[d*2], dy = positions[d*2+1];
        const l1 = Math.hypot(ax - bx, ay - by) || 0;
        const l2 = Math.hypot(cx - dx, cy - dy) || 0;
        return l1 - l2;
      }
      return 0;
    },
    computeJacobian: (params, positions, outRow) => {
      if (params.terms) {
        // ACCUMULATE: the two terms may share a joint (see below).
        params.terms.forEach((t, i) => addSizeGrad(outRow, t, i === 0 ? 1 : -1, positions));
        return;
      }
      if (params.joints && params.joints.length >= 4) {
        const a = params.joints[0], b = params.joints[1], c = params.joints[2], d = params.joints[3];
        const ax = positions[a*2], ay = positions[a*2+1];
        const bx = positions[b*2], by = positions[b*2+1];
        const cx = positions[c*2], cy = positions[c*2+1];
        const dx = positions[d*2], dy = positions[d*2+1];
        const dx1 = ax - bx, dy1 = ay - by;
        const dx2 = cx - dx, dy2 = cy - dy;
        const l1 = Math.hypot(dx1, dy1) || 1e-12;
        const l2 = Math.hypot(dx2, dy2) || 1e-12;
        // ACCUMULATE (+= / -=), never assign: the two lengths may share a joint. Every arc is
        // equal [centre, rim1, centre, rim2] (shapes.js makeArc), so a === c, and an assignment let the
        // second length's partial overwrite the first on the centre -> wrong Jacobian -> drags stalled
        // (turn 404). The row starts at zero (addGrad), so this is exact for distinct joints too.
        // ∂len1/∂a = (dx1/l1, dy1/l1); ∂len1/∂b = (-dx1/l1, -dy1/l1)
        addGrad(outRow, a, dx1 / l1, dy1 / l1);
        addGrad(outRow, b, -dx1 / l1, -dy1 / l1);
        // subtract derivatives for second length (len1 - len2)
        addGrad(outRow, c, -dx2 / l2, -dy2 / l2);
        addGrad(outRow, d, dx2 / l2, dy2 / l2);
      }
    },
    // the shapes form (moved verbatim from engine.js _assemble): with a CIRCLE operand, one size term per shape, a circle's radius (unknown or
    // locked constant) or the length of a line / an arc's centre-rim pair (its first two joints), so equal(circle, circle) is r1 - r2 and
    // equal(circle, arc) r - |rim - centre| (ctx.radiusAt, ctx.sizeTerm); else the two lines' joints, read POSITIONALLY as [a,b,c,d]
    // (constraint-forms.js shapeEndJoints: deduping a shared corner would leave 3 and turn the row into a no-op/NaN). The joints form needs
    // none: its record names its joints.
    operandParams: (c, ctx) => {
      const shapeOf = ctx.shapeOf, jointIndexMap = ctx.jointIndex;
      if (c.shapes && c.shapes.length === 2 && c.shapes.some(sid => {
        const sh = shapeOf(sid);
        return ctx.radiusAt(sh) !== undefined || (sh && sh.type === 'circle' && typeof sh.radius === 'number' && Number.isFinite(sh.radius));
      })) {
        const terms = c.shapes.map(sid => ctx.sizeTerm(shapeOf(sid)));
        return terms.every(Boolean) ? { terms } : null;
      }
      if (c.shapes && c.shapes.length > 0) {
        return { joints: shapeEndJoints(c, shapeOf).map(id => jointIndexMap.get(id)).filter(idx => typeof idx === 'number') };
      }
      return null;
    },
  },

  // | |ab| - |cd| | (the joints form), | size(s1) - size(s2) | (moved verbatim from constraint-verifier.js)
  residual: (c, joints, shapes) => {
    // Joint form [a,b,c,d]: | |ab| - |cd| | -- exactly the solver row (definitions.js equal). makeArc and every
    // fillet emit this form for the arc's centre-to-rim equality; it used to fall through to 0 (never verified).
    if (c.joints && c.joints.length >= 4) {
        const a = joints.get(c.joints[0]), b = joints.get(c.joints[1]);
        const p = joints.get(c.joints[2]), q = joints.get(c.joints[3]);
        if (!a || !b || !p || !q) return 0;
        return Math.abs(getDist(a, b) - getDist(p, q));
    }
    if (!c.shapes || c.shapes.length < 2) return 0;
    const s1 = shapes.find(s => s.id === c.shapes[0]);
    const s2 = shapes.find(s => s.id === c.shapes[1]);
    if (!s1 || !s2) return 0;
    const getLen = (s) => {
        if (s.type === 'line' && s.joints && s.joints.length >= 2) {
            const a = joints.get(s.joints[0]), b = joints.get(s.joints[1]);
            if (a && b) return getDist(a, b);
        }
        if ((s.type === 'circle' || s.type === 'arc') && s.joints) {
            if (typeof s.radius === 'number') return s.radius;
            const center = joints.get(s.joints[0]);
            if (s.joints.length >= 2) {
                const rim = joints.get(s.joints[1]);
                if (center && rim) return getDist(center, rim);
            }
        }
        return 0;
    };
    return Math.abs(getLen(s1) - getLen(s2));
  },

  // TASK 1068: its creation PLACEMENT group (#core/creation-placement.js placementKey: the fitted who-moves table's key; moved verbatim from
  // placementKey's case)
  placement: Object.freeze({
    key: (c, q) => (q.isLine(q.operand(c, 0)) && q.isLine(q.operand(c, 1)) ? 'equal-line-line' : q.isCirc(q.operand(c, 0)) && q.isCirc(q.operand(c, 1)) ? 'equal-circle' : null),
  }),
  transform: Object.freeze({ rotate: 'keep', scale: 'keep' }),
  // [a, b, c, d]: two lengths / radii, each one operand
  jointPairs: Object.freeze({ 4: [[0, 1], [2, 3]] }),
  // the joints form MEASURES two lengths: a filleted corner of it is re-linked to the virtual sharp V and its value kept (fillet.js), and V and its
  // other joints stay while it holds them (delete-manager.js virtualSharpProtectedJoints)
  measuresJoints: (c) => Array.isArray(c.joints) && c.joints.length >= 4,
  // the arc whose own structural equal it is ([centre, rim, centre, rim], #core/shapes.js makeArc): that arc's centre joint, or null. A fillet
  // re-links its corner rim with the arc (fillet.js); a break / trim of the arc makes it again per piece (break.js arcOwnEquals)
  ownArcOf: (c) => (Array.isArray(c.joints) && c.joints.length === 4 && c.joints[0] === c.joints[2] ? c.joints[0] : null),
  // the Design panel row joins its two operands with ' = ' (#ui/geometry-labels.js)
  rowJoin: ' = ',
  // one glyph beside each of its two shapes (the shape-pair layout, lines or circles / arcs); the joints form draws none
  glyph: Object.freeze({ id: 'glyph-equal', anchor: 'eachSize' }),
});
