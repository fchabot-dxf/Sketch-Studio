// packages/core/coincident.js - TASK 1059: the COINCIDENT constraint type, DECLARED ONCE. PURE (no DOM). Its entry (COINCIDENT_TYPE) is the one
// place every consumer reads this type from, through #core/constraint-registry.js (the entry shape is documented there): the stored record and
// the expansion of a multi-joint one, the duplicate test, the solver rows, the verifier, the transform effect, the glyph (a POINT glyph, shown
// on select), the names.
//
// Stored form (constants.js CONSTRAINT_TYPES.COINCIDENT): { type: 'coincident', joints: [a, b] }: the two points are one. Like Fusion's
// addCoincident(point, point). A record of more joints ({ joints: [a, b, c, ...] }, an old file or a maker) is added as the pairs (a, b), (a, c),
// ... (expand). (The readers of the coincidence RELATION, which joints are one point: the solver's clusters, the loop finder, the snaps, the
// fillet's corner cluster, ... read the stored records themselves: docs/CONSTRAINT-REGISTRY-1056.md, the kept references.)

import { CONSTRAINT_TYPES } from './constants.js';
import { addGrad } from './solver/grad.js';
import { getDist, resolveJoints } from './geometry.js';
import { sameUnorderedPair, shapesTouching, holdsJoints } from './constraint-forms.js';
import { dbg } from './debug.js';

export const COINCIDENT_TYPE = Object.freeze({
  type: CONSTRAINT_TYPES.COINCIDENT,
  label: 'Coincident',
  icon: '⊙',
  structural: true,

  validate: (params) => params.joints && Array.isArray(params.joints) && params.joints.length >= 2,
  // (moved verbatim from constraints.js createConstraint, its silent catch included: a joints value Array.from cannot read is kept as given)
  record: (params) => {
    if (!params.joints) return null;
    // Coerce joint references to primitive ids when possible
    let ids = [];
    try{
        ids = Array.isArray(params.joints) ? params.joints.map(j => (j && j.id) ? j.id : j) : Array.from(params.joints);
    }catch(_){ ids = params.joints; }
    // Filter out falsy entries
    ids = ids.filter(Boolean);
    if (ids.length < 2) {
        dbg.warn('app', '[createConstraint] coincident rejected - insufficient joint ids', ids);
        return null;
    }
    if (ids[0] === ids[1]) {
        dbg.warn('app', '[createConstraint] coincident rejected - identical joint ids', ids);
        return null;
    }
    return { type: CONSTRAINT_TYPES.COINCIDENT, joints: ids };
  },
  // a stored object naming more than two joints is added as the pairs (first, each other one); null: add it as it is
  expand: (obj) => {
    if (!Array.isArray(obj.joints)) return null;
    const ids = obj.joints.map(j => (j && j.id) ? j.id : j).filter(Boolean);
    if (ids.length <= 2) return null;
    return ids.slice(1).map((id) => ({ ...obj, joints: [ids[0], id] }));
  },
  // the same two points, either order
  same: (c, params) => !!(c.joints && params.joints) && sameUnorderedPair(c.joints, params.joints),
  justAdded: (c, params) => holdsJoints(c, params.joints),
  // TASK 1068: why it cannot exist at all (ConstraintManager._mathPreCheck: two FIXED joints apart; moved verbatim from the pre-check's case)
  impossible: (params, ctx) => {
    if (!params.joints || params.joints.length < 2) return null;
    const [j1, j2] = params.joints;
    if (!(ctx.fixed(j1) && ctx.fixed(j2))) return null;
    const p1 = ctx.joints.get(j1), p2 = ctx.joints.get(j2);
    if (!p1 || !p2) return null;
    return Math.hypot(p1.x - p2.x, p1.y - p2.y) > ctx.tol ? 'both joints are fixed at different positions' : null;
  },
  // its points, and every shape with one of them
  geometry: (c, shapes) => (c.joints ? { joints: c.joints, shapes: shapesTouching(c.joints, shapes) } : { joints: [], shapes: [] }),

  // P1 - P2 = (0, 0) (two scalar rows)
  solver: {
    rows: 2,
    computeError: (params, positions) => {
      const a = params.joints[0], b = params.joints[1];
      const ax = positions[a*2], ay = positions[a*2+1];
      const bx = positions[b*2], by = positions[b*2+1];
      return [ax - bx, ay - by];
    },
    computeJacobian: (params, positions, outRows) => {
      const a = params.joints[0], b = params.joints[1];
      // first row: x difference
      addGrad(outRows[0], a, 1, 0); addGrad(outRows[0], b, -1, 0);
      // second row: y difference
      addGrad(outRows[1], a, 0, 1); addGrad(outRows[1], b, 0, -1);
    }
  },

  // the distance between the two points
  residual: (c, joints) => {
    const pts = resolveJoints(joints, c.joints);
    if (!pts || pts.length < 2) return 0;
    return getDist(pts[0], pts[1]);
  },

  // TASK 1068: its creation PLACEMENT group (#core/creation-placement.js placementKey: the fitted who-moves table's key; moved verbatim from
  // placementKey's case)
  placement: Object.freeze({ key: (c) => (Array.isArray(c.joints) && c.joints.length === 2 ? 'coincident-pp' : null) }),
  transform: Object.freeze({ rotate: 'keep', scale: 'keep' }),
  // the Design panel row names its joints as POINTS (never as one segment)
  jointsArePoints: true,
  // a POINT glyph: up and right of its first point, in that point's glyph bucket; shown only while its spot (its two points) is hovered /
  // selected (the renderer's show-on-select rule)
  glyph: Object.freeze({
    id: 'glyph-coincident', anchor: 'point',
    joint: (c) => (c.joints && c.joints.length > 0 ? c.joints[0] : null),
    spot: (c) => (c.joints && c.joints.length >= 2 ? [c.joints[0], c.joints[1]] : null),
  }),
});
