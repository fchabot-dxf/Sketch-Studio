// packages/core/dimension-determined.js - TASK 1067: a LEAF (it imports the registry index only), so #core/dim-label.js (the placement) and
// #core/dimension-seams.js (the value box, the Driving toggle, the edits) read the ONE redundancy test without an import cycle
// (dimension-seams imports dim-label). #core/dimension-seams.js re-exports isDimensionDetermined: its callers are unchanged.
import { dimensionOf } from './constraint-registry.js';

// The reasons ConstraintManager.createConstraint gives a dimension it brings in as a REFERENCE because the sketch already holds it (its
// notices are the manager's): a driving one of the same kind holds it (dimension.heldBy), or the rank test finds it determined.
export const EDGE_REFERENCE = 'edge already has a driving dimension — added as reference';
export const REDUNDANT_REFERENCE = 'redundant — already determined by existing dimensions/constraints';

// THE redundancy test for a dimension (owner ruling, task 516): is this dimension's quantity already DETERMINED by the other
// DRIVING constraints of the sketch? One engine rank test (engine.isDistanceRedundant, which reads the constraint's own Jacobian
// row(s), so it covers every mode: aligned / horizontal / vertical, point-to-line, line-line, angle, radius). The dimension is
// lifted out of the constraint list for the test so it is never compared with itself. Every caller (placement, the value box,
// the Driving toggle) asks THIS function.
export function isDimensionDetermined(state, c) {
  if (!c || !(dimensionOf(c) || {}).driven) return false; // TASK 1063: a dimension that can be a reference (dimension.driven)
  if (!state || !state.engine || typeof state.engine.isDistanceRedundant !== 'function') return false;
  const idx = state.constraints.indexOf(c);
  if (idx !== -1) state.constraints.splice(idx, 1);
  try {
    return state.engine.isDistanceRedundant({ ...c, isDriven: false, driven: false });
  } finally {
    if (idx !== -1) state.constraints.splice(idx, 0, c);
  }
}
