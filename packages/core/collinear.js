// packages/core/collinear.js - TASK 1059: the COLLINEAR constraint type, DECLARED ONCE. PURE (no DOM). Its entry (COLLINEAR_TYPE) is the one
// place every consumer reads this type from, through #core/constraint-registry.js (the entry shape is documented there): the stored record (two
// forms), the duplicate test, the refusal of a horizontal and a vertical line, the solver rows, the verifier, the transform effect, the glyph,
// the names.
//
// Stored forms (constants.js CONSTRAINT_TYPES.COLLINEAR):
//   { type: 'collinear', shapes: [line1, line2] }   like Fusion's addCollinear(line1, line2): the rows read the lines' UNIQUE joints [A, B, C, ...]
//   { type: 'collinear', joints: [A, B, C, ...] }   (legacy) three or more points on one line, deduplicated (a repeated point is a zero-length
//                                                   baseline: a solver singularity)
// The rows: every point after the first two lies on the line A-B, one row each: cross(B - A, Ci - A) / |B - A| (a length).

import { CONSTRAINT_TYPES } from './constants.js';
import { addGrad } from './solver/grad.js';
import { getDist, projectPointOnLine, perpendicularDistance, resolveJoints } from './geometry.js';
import { sameUnorderedPair, shapeEndJoints, shapesTouching } from './constraint-forms.js';
import { heldAxisOfPair } from './horizontal-vertical.js';

// Which axis a line currently lies on, geometrically: 'H' (~0/180 deg), 'V' (~90 deg), or null (angled). (Moved verbatim from
// ConstraintManager._lineGeometricAxis.)
function lineGeometricAxis(state, sid, tolDeg = 1.5) {
    const sh = state.shapes && state.shapes.find(x => x.id === sid);
    if (!sh || !Array.isArray(sh.joints) || sh.joints.length < 2) return null;
    const a = state.joints.get(sh.joints[0]), b = state.joints.get(sh.joints[1]);
    if (!a || !b) return null;
    const dx = b.x - a.x, dy = b.y - a.y;
    if (Math.hypot(dx, dy) < 1e-9) return null;
    const deg = Math.abs(Math.atan2(dy, dx) * 180 / Math.PI); // 0..180
    if (Math.min(deg, Math.abs(deg - 180)) <= tolDeg) return 'H';
    if (Math.abs(deg - 90) <= tolDeg) return 'V';
    return null;
}
// Axis of a line: prefer a V/H CONSTRAINT signal, fall back to current geometry. 'V' | 'H' | null. (Moved from ConstraintManager._lineAxis; the
// constraint signal is the horizontal / vertical family's own reader, #core/horizontal-vertical.js heldAxisOfPair.)
function lineAxis(state, sid) {
    const sh = state.shapes && state.shapes.find(x => x.id === sid);
    if (sh && Array.isArray(sh.joints) && sh.joints.length >= 2) {
        const held = heldAxisOfPair(state.constraints, sh.joints[0], sh.joints[1]);
        if (held) return held;
    }
    return lineGeometricAxis(state, sid);
}

export const COLLINEAR_TYPE = Object.freeze({
  type: CONSTRAINT_TYPES.COLLINEAR,
  label: 'Collinear',
  icon: '┅',
  structural: true,

  // Shape-pair (2 lines) or joint-based (3+ joints)
  validate: (params) => (params.shapes && Array.isArray(params.shapes) && params.shapes.length >= 2)
    || (params.joints && params.joints.length >= 3),
  record: (params) => {
    if (params.shapes && params.shapes.length >= 2) {
      return { type: CONSTRAINT_TYPES.COLLINEAR, shapes: params.shapes.slice() };
    }
    if (!params.joints) return null;
    // Deduplicate joints to prevent solver singularities (zero-length segments)
    const uniqueJoints = [...new Set(params.joints)];
    if (uniqueJoints.length < 3) return null;
    return { type: CONSTRAINT_TYPES.COLLINEAR, joints: uniqueJoints };
  },
  // the same two lines in either order (a joints-form record is never a duplicate)
  same: (c, params) => !!(c.shapes && params.shapes) && sameUnorderedPair(c.shapes, params.shapes),
  // the ConstraintManager's lookup of the one it just added: the newest collinear (either form)
  justAdded: () => true,
  // its lines; its points and every shape with one of them
  geometry: (c, shapes) => ({ joints: c.joints || [], shapes: [...(c.shapes || []), ...(c.joints ? shapesTouching(c.joints, shapes) : [])] }),
  // Two axis-aligned lines on DIFFERENT axes (one vertical, one horizontal) are perpendicular: making them collinear would force one off its
  // axis. REFUSED up-front (clean pre-add reject: nothing added, the geometry untouched). Which line gives way otherwise is the creation
  // placement's (placeForCreation, the who-moves table of task 525).
  prepare: (state, normalized) => {
    if (!(normalized.shapes && normalized.shapes.length === 2)) return null;
    const axA = lineAxis(state, normalized.shapes[0]);
    const axB = lineAxis(state, normalized.shapes[1]);
    return axA && axB && axA !== axB ? `perpendicular axis-aligned lines (${axA} vs ${axB})` : null;
  },

  solver: {
    // joints-based (N - 2 rows) or shapes-based (the lines' joints - 2): at least 1
    rows: (c, shapes, shapeOf) => {
      if (c.joints && c.joints.length >= 3) return Math.max(1, c.joints.length - 2);
      if (c.shapes && c.shapes.length > 0) {
        let cnt = 0;
        for (const sid of c.shapes) {
          const s = shapeOf(sid);
          if (s && s.joints) cnt += s.joints.length;
        }
        return Math.max(1, cnt - 2);
      }
      return 1;
    },
    // the two lines' UNIQUE points (a shared end once: the rows want a set of points)
    operands: (c, shapeOf) => [...new Set(shapeEndJoints(c, shapeOf))],
    computeError: (params, positions) => {
      const ji = params.joints || [];
      if (!ji || ji.length < 3) return 0.0;
      const ax = positions[ji[0]*2], ay = positions[ji[0]*2+1];
      const bx = positions[ji[1]*2], by = positions[ji[1]*2+1];
      const ux = bx - ax, uy = by - ay;
      const denom = Math.hypot(ux, uy) || 1e-12;
      const out = [];
      for (let k = 2; k < ji.length; ++k) {
        const cx = positions[ji[k]*2], cy = positions[ji[k]*2+1];
        const wx = cx - ax, wy = cy - ay;
        const cross = ux * wy - uy * wx;
        out.push(cross / denom);
      }
      return out;
    },
    computeJacobian: (params, positions, outRows) => {
      const ji = params.joints || [];
      if (!ji || ji.length < 3) return;
      const ax = positions[ji[0]*2], ay = positions[ji[0]*2+1];
      const bx = positions[ji[1]*2], by = positions[ji[1]*2+1];
      const ux = bx - ax, uy = by - ay;
      const denom = Math.hypot(ux, uy) || 1e-12;
      for (let r = 0; r < ji.length - 2; ++r) {
        const ci = ji[2 + r];
        // ∂error/∂Cx = -uy/denom ; ∂error/∂Cy = ux/denom
        addGrad(outRows[r], ci, -uy / denom, ux / denom);
        {
          // the full derivative of r = (u x w)/|u| too: the baseline's own freedom is not hidden and the baseline can move
          const cx = positions[ci*2], cy = positions[ci*2+1];
          const wx = cx - ax, wy = cy - ay;
          const rr = (ux * wy - uy * wx) / denom;
          const dd = (dux, duy) => (dux * ux + duy * uy) / denom; // d|u|/d(var)
          addGrad(outRows[r], ji[0], ((-wy + uy) - rr * dd(-1, 0)) / denom, ((-ux + wx) - rr * dd(0, -1)) / denom);
          addGrad(outRows[r], ji[1], ((wy) - rr * dd(1, 0)) / denom, ((-wx) - rr * dd(0, 1)) / denom);
        }
      }
    }
  },

  // the largest distance of a point from the line (world units)
  residual: (c, joints, shapes) => {
    if (c.shapes && c.shapes.length === 2) {
        const s1 = shapes.find(s => s.id === c.shapes[0]);
        const s2 = shapes.find(s => s.id === c.shapes[1]);
        if (s1 && s2 && s1.type === 'line' && s2.type === 'line') {
            const j1 = joints.get(s1.joints[0]);
            const j2 = joints.get(s1.joints[1]);
            const j3 = joints.get(s2.joints[0]);
            const j4 = joints.get(s2.joints[1]);
            if (j1 && j2 && j3 && j4) {
                const p3 = projectPointOnLine(j3, j1, j2);
                const p4 = projectPointOnLine(j4, j1, j2);
                return Math.max(getDist(j3, p3), getDist(j4, p4));
            }
        }
    } else if (c.joints && c.joints.length >= 3) {
        const pts = resolveJoints(joints, c.joints);
        if (!pts || pts.length < 3) return 0;
        const p1 = pts[0];
        const p2 = pts[1];
        let maxErr = 0;
        for (let i = 2; i < pts.length; i++) {
            // Same sign fix: a point off the line on the negative-normal side must not
            // silently lose to maxErr's 0 starting value.
            const err = Math.abs(perpendicularDistance(pts[i], p1, p2));
            if (err > maxErr) maxErr = err;
        }
        return maxErr;
    }
    return 0;
  },

  // TASK 1068: its creation PLACEMENT group (#core/creation-placement.js placementKey: the fitted who-moves table's key; moved verbatim from
  // placementKey's case)
  placement: Object.freeze({ key: (c, q) => (q.isLine(q.operand(c, 0)) && q.isLine(q.operand(c, 1)) ? 'collinear' : null) }),
  transform: Object.freeze({ rotate: 'keep', scale: 'keep' }),
  // one glyph beside each line (the shape-pair layout parallel and equal share); the joints form: one, at its middle point
  glyph: Object.freeze({ id: 'glyph-collinear', anchor: 'eachShapeOrMiddle' }),
});
