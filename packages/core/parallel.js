// packages/core/parallel.js - TASK 1056: the PARALLEL constraint type, DECLARED ONCE. PURE (no DOM). Its entry (PARALLEL_TYPE) is the one place
// every consumer reads this type from, through #core/constraint-registry.js: the stored record, the duplicate test, the solver rows, the
// verifier, the transform effect, the glyph, the names. Its facets are documented at the registry (the entry shape).
//
// Stored form (constants.js CONSTRAINT_TYPES.PARALLEL): { type: 'parallel', shapes: [line1, line2] }. Like Fusion's addParallel(line1, line2).
// The solver reads the two lines' joints POSITIONALLY [a, b, c, d] (#core/constraint-forms.js shapeEndJoints); a file that stored the joints
// themselves ({ joints: [a, b, c, d] }) is read through them (the jointPairs facet: two two-point operands).

import { CONSTRAINT_TYPES } from './constants.js';
import { addGrad } from './solver/grad.js';
import { sameUnorderedPair, shapeEndJoints } from './constraint-forms.js';
import { reverseLineInAngleSectors } from './angle-sector.js';
import { dbg } from './debug.js';

// Turn the second line round when the two point opposite ways (their dot product < 0), so the solver's cross-product row never flips an
// anti-parallel pair through 180 degrees (it would otherwise satisfy the row by turning a line half-way round mid-drag).
function alignParallelOrientation(state, shapeIds) {
  try {
    const s1 = state.shapes.find(s => s.id === shapeIds[0]);
    const s2 = state.shapes.find(s => s.id === shapeIds[1]);
    if (!s1 || !s2 || s1.type !== 'line' || s2.type !== 'line') return;

    const j1a = state.joints.get(s1.joints[0]);
    const j1b = state.joints.get(s1.joints[1]);
    const j2a = state.joints.get(s2.joints[0]);
    const j2b = state.joints.get(s2.joints[1]);

    if (!j1a || !j1b || !j2a || !j2b) return;

    const dx1 = j1b.x - j1a.x;
    const dy1 = j1b.y - j1a.y;
    const dx2 = j2b.x - j2a.x;
    const dy2 = j2b.y - j2a.y;

    // Dot product < 0 means vectors are roughly opposing (anti-parallel)
    if (dx1 * dx2 + dy1 * dy2 < 0) {
      dbg.log('constraints', '[ConstraintManager] Auto-aligning anti-parallel lines to prevent flip');
      const temp = s2.joints[0];
      s2.joints[0] = s2.joints[1];
      s2.joints[1] = temp;
      // the line now points the other way: an angle dimension on it keeps its sector (task 553)
      reverseLineInAngleSectors(state.constraints, s2.id);
    }
  } catch (e) {
    dbg.warn('constraints', '[ConstraintManager] Error aligning parallel lines:', e);
  }
}

export const PARALLEL_TYPE = Object.freeze({
  type: CONSTRAINT_TYPES.PARALLEL,
  label: 'Parallel',
  icon: '∥',
  structural: true,

  validate: (params) => params.shapes && Array.isArray(params.shapes) && params.shapes.length === 2,
  record: (params) => (!params.shapes || params.shapes.length < 2 ? null : { type: CONSTRAINT_TYPES.PARALLEL, shapes: params.shapes }),
  same: (c, params) => !!(c.shapes && params.shapes) && sameUnorderedPair(c.shapes, params.shapes),
  geometry: (c) => ({ joints: [], shapes: c.shapes || [] }),
  prepare: (state, normalized) => { if (normalized.shapes && normalized.shapes.length === 2) alignParallelOrientation(state, normalized.shapes); },

  // cross(u, v) = 0 where u = B - A, v = D - C. The un-normalized cross product (not cross / |u||v|): the residual scales with |u| |v| but the
  // Jacobian is exact and clean. The earlier normalized form had a sign bug in d/dcy and an approximate Jacobian that ignored the denominator's
  // derivative, causing the solver to step in the wrong direction and "converge" at the initial state.
  solver: {
    rows: 1,
    operands: shapeEndJoints,
    computeError: (params, positions) => {
      const ax = positions[params.joints[0]*2], ay = positions[params.joints[0]*2+1];
      const bx = positions[params.joints[1]*2], by = positions[params.joints[1]*2+1];
      const cx = positions[params.joints[2]*2], cy = positions[params.joints[2]*2+1];
      const dx = positions[params.joints[3]*2], dy = positions[params.joints[3]*2+1];
      const ux = bx - ax, uy = by - ay;
      const vx = dx - cx, vy = dy - cy;
      return ux * vy - uy * vx;
    },
    computeJacobian: (params, positions, outRow) => {
      const aI = params.joints[0], bI = params.joints[1], cI = params.joints[2], dI = params.joints[3];
      const ax = positions[aI*2], ay = positions[aI*2+1];
      const bx = positions[bI*2], by = positions[bI*2+1];
      const cx = positions[cI*2], cy = positions[cI*2+1];
      const dx = positions[dI*2], dy = positions[dI*2+1];
      const ux = bx - ax, uy = by - ay;
      const vx = dx - cx, vy = dy - cy;
      // r = ux*vy − uy*vx, with u = b−a, v = d−c. Chain rule:
      //   ∂r/∂ax = −vy   ∂r/∂ay = vx     (∂u/∂a = −I)
      //   ∂r/∂bx =  vy   ∂r/∂by = −vx    (∂u/∂b = +I)
      //   ∂r/∂cx =  uy   ∂r/∂cy = −ux    (∂v/∂c = −I)
      //   ∂r/∂dx = −uy   ∂r/∂dy =  ux    (∂v/∂d = +I)
      // ACCUMULATE: the two lines may share a joint (b === c at a corner), each part adds its own partial (addGrad).
      addGrad(outRow, aI, -vy,  vx);
      addGrad(outRow, bI,  vy, -vx);
      addGrad(outRow, cI,  uy, -ux);
      addGrad(outRow, dI, -uy,  ux);
    }
  },

  // the angle between the two lines mod 180 degrees (radians)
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
          // Solver residual is cross(u,v) = |u||v| sin(theta): exactly 0 when either line is zero-length (angle undefined),
          // so the verifier must not invent an atan2(0,0) angle there. Otherwise the same angular distance mod 180 deg.
          if (Math.hypot(j2.x - j1.x, j2.y - j1.y) < 1e-12 || Math.hypot(j4.x - j3.x, j4.y - j3.y) < 1e-12) return 0;
          const a1 = Math.atan2(j2.y - j1.y, j2.x - j1.x);
          const a2 = Math.atan2(j4.y - j3.y, j4.x - j3.x);
          let diff = Math.abs(a1 - a2);
          while (diff > Math.PI / 2) diff = Math.abs(diff - Math.PI);
          return diff;
        }
      }
    }
    return 0;
  },

  // TASK 1068: its creation PLACEMENT group (#core/creation-placement.js placementKey: the fitted who-moves table's key; moved verbatim from
  // placementKey's case)
  placement: Object.freeze({ key: (c, q) => (q.isLine(q.operand(c, 0)) && q.isLine(q.operand(c, 1)) ? 'parallel' : null) }),
  transform: Object.freeze({ rotate: 'keep', scale: 'keep' }),
  jointPairs: Object.freeze({ 4: [[0, 1], [2, 3]] }),
  glyph: Object.freeze({ id: 'glyph-parallel', anchor: 'eachShape' }),
});
