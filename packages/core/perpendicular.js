// packages/core/perpendicular.js - TASK 1059: the PERPENDICULAR constraint type, DECLARED ONCE. PURE (no DOM). Its entry (PERPENDICULAR_TYPE) is
// the one place every consumer reads this type from, through #core/constraint-registry.js (the entry shape is documented there): the stored
// record (with its branch lock), the duplicate test, the solver row, the verifier, the transform effect, the glyph, the names.
//
// Stored form (constants.js CONSTRAINT_TYPES.PERPENDICULAR): { type: 'perpendicular', shapes: [line1, line2], branch?: +1 | -1 }. Like Fusion's
// addPerpendicular(line1, line2). `branch` locks the turn from line 1 to line 2 it was made with (lockPerpendicularBranch, at creation), so a drag
// cannot fold the right angle through 180 degrees. The row reads the two lines' joints POSITIONALLY [a, b, c, d] (#core/constraint-forms.js
// shapeEndJoints); a file that stored the joints themselves is read through them (the jointPairs facet: two two-point operands).

import { CONSTRAINT_TYPES } from './constants.js';
import { addGrad } from './solver/grad.js';
import { rightAngleRow } from './solver/angle-row.js';
import { sameUnorderedPair, shapeEndJoints } from './constraint-forms.js';
import { dbg } from './debug.js';

/** Auto-detect and store the handedness sign of a new perpendicular (moved verbatim from ConstraintManager.lockPerpendicularBranch): branch is +1
 *  if line 2 is turned CCW from line 1 (cross > 0), -1 otherwise. Skipped when the lines are nearly parallel: the branch is undefined there (the
 *  user can re-add once it is clearer). Writes normalized.branch. */
export function lockPerpendicularBranch(state, normalized) {
    try {
        const s1 = state.shapes.find(s => s.id === normalized.shapes[0]);
        const s2 = state.shapes.find(s => s.id === normalized.shapes[1]);
        if (!s1 || !s2 || s1.type !== 'line' || s2.type !== 'line') return;
        if (!s1.joints || s1.joints.length < 2 || !s2.joints || s2.joints.length < 2) return;
        const a = state.joints.get(s1.joints[0]);
        const b = state.joints.get(s1.joints[1]);
        const c = state.joints.get(s2.joints[0]);
        const d = state.joints.get(s2.joints[1]);
        if (!a || !b || !c || !d) return;
        const ux = b.x - a.x, uy = b.y - a.y;
        const vx = d.x - c.x, vy = d.y - c.y;
        const lenU = Math.hypot(ux, uy), lenV = Math.hypot(vx, vy);
        if (lenU < 1e-9 || lenV < 1e-9) return;
        const cross = ux * vy - uy * vx;
        // Skip near-parallel: |sin θ| < ~0.1 means the branch is ambiguous.
        if (Math.abs(cross) < 0.1 * lenU * lenV) return;
        normalized.branch = cross >= 0 ? 1 : -1;
        dbg.log('constraints', '[ConstraintManager] perpendicular branch locked:', normalized.branch);
    } catch (e) {
        dbg.warn('constraints', '[ConstraintManager] lockPerpendicularBranch error:', e);
    }
}

export const PERPENDICULAR_TYPE = Object.freeze({
  type: CONSTRAINT_TYPES.PERPENDICULAR,
  label: 'Perpendicular',
  icon: '⊥',
  structural: true,

  validate: (params) => params.shapes && Array.isArray(params.shapes) && params.shapes.length === 2,
  record: (params) => {
    if (!params.shapes || params.shapes.length < 2) return null;
    const out = { type: CONSTRAINT_TYPES.PERPENDICULAR, shapes: params.shapes };
    // Branch lock: preserve handedness sign (+1 or -1) for perpendicular.
    if (params.branch === 1 || params.branch === -1) out.branch = params.branch;
    return out;
  },
  same: (c, params) => !!(c.shapes && params.shapes) && sameUnorderedPair(c.shapes, params.shapes),
  geometry: (c) => ({ joints: [], shapes: c.shapes || [] }),
  // Branch lock: the solver cannot turn one line through 180 degrees mid-drag and snap the sketch inside-out (lockPerpendicularBranch)
  prepare: (state, normalized) => {
    if (normalized.shapes && normalized.shapes.length === 2 && normalized.branch == null) lockPerpendicularBranch(state, normalized);
  },

  // (B - A) . (D - C) = 0, branch-locked (c.branch +-1, lockPerpendicularBranch) to the turn it was made with: THE right-angle row
  // (solver/angle-row.js rightAngleRow) of u = B - A and v = D - C.
  solver: {
    rows: 1,
    operands: shapeEndJoints,
    rows: 1,
    computeError: (params, positions) => {
      const [a, b, c, d] = params.joints;
      return rightAngleRow(positions[b*2] - positions[a*2], positions[b*2+1] - positions[a*2+1],
        positions[d*2] - positions[c*2], positions[d*2+1] - positions[c*2+1], params.branch).r;
    },
    computeJacobian: (params, positions, outRow) => {
      const [a, b, c, d] = params.joints;
      const { gu, gv } = rightAngleRow(positions[b*2] - positions[a*2], positions[b*2+1] - positions[a*2+1],
        positions[d*2] - positions[c*2], positions[d*2+1] - positions[c*2+1], params.branch);
      // u = b - a, v = d - c (ACCUMULATE: the two lines may share a joint)
      addGrad(outRow, a, -gu[0], -gu[1]);
      addGrad(outRow, b,  gu[0],  gu[1]);
      addGrad(outRow, c, -gv[0], -gv[1]);
      addGrad(outRow, d,  gv[0],  gv[1]);
    }
  },

  // the angular error from the right angle (radians), on the locked side when it has a branch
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
                // Mirrors the solver residual (definitions.js perpendicular): no branch -> u.v (zero at +90 OR -90);
                // branch +-1 -> u x v - branch|u||v| (zero ONLY at theta == branch*90 deg, the locked handedness).
                // theta = signed angle u -> v; reported as an angular error in radians so VERIFIER_TOLERANCE keeps its meaning.
                const ux = j2.x - j1.x, uy = j2.y - j1.y, vx = j4.x - j3.x, vy = j4.y - j3.y;
                if (Math.hypot(ux, uy) < 1e-12 || Math.hypot(vx, vy) < 1e-12) return 0; // degenerate line: angle undefined
                const theta = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
                if (c.branch === 1 || c.branch === -1) {
                    let d = theta - c.branch * Math.PI / 2;
                    while (d <= -Math.PI) d += 2 * Math.PI;
                    while (d > Math.PI) d -= 2 * Math.PI;
                    return Math.abs(d);
                }
                return Math.abs(Math.PI / 2 - Math.abs(theta));
            }
        }
    }
    return 0;
  },

  // TASK 1068: its creation PLACEMENT group (#core/creation-placement.js placementKey: the fitted who-moves table's key; moved verbatim from
  // placementKey's case)
  placement: Object.freeze({ key: (c, q) => (q.isLine(q.operand(c, 0)) && q.isLine(q.operand(c, 1)) ? 'perpendicular' : null) }),
  transform: Object.freeze({ rotate: 'keep', scale: 'keep' }),
  jointPairs: Object.freeze({ 4: [[0, 1], [2, 3]] }),
  glyph: Object.freeze({ id: 'glyph-perpendicular', anchor: 'eachLine' }),
});
