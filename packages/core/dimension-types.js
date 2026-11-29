// packages/core/dimension-types.js - TASK 1063: THE index of the DIMENSION facet groups (#core/constraint-registry.js `dimension`: kind, when,
// valueRefusal, driven, heldBy, measured), a LEAF. Every reader of a dimension's facets reads them here (dimensionOf): #core/parameters.js
// (isDimension, dimensionKind, dimensionUnit, dimensionValueRefusal), #core/dimension-seams.js, #core/constraint-verifier.js measureDimension, the
// ConstraintManager, #core/transform.js.
//
// Why a leaf index beside the registry (docs/CONSTRAINT-REGISTRY-1056.md 2d, task 1063): #core/parameters.js is imported by #core/offset.js and
// #core/pattern.js, ENTRIES of the registry; parameters.js reading the registry closes an import cycle (registry -> offset -> parameters ->
// registry) in which the registry's index reads OFFSET_TYPE before offset.js has defined it whenever offset.js is loaded first (reproduced:
// tests/delete.test.js "Cannot access 'OFFSET_TYPE' before initialization"). So the groups are written in leaves (#core/distance.js,
// #core/angle.js, and the offset's here: offset.js imports parameters.js) and indexed here; each entry's `dimension` facet IS its group here (the
// same object: tests/constraint-registry-1056.test.js checks this index against registryFacet('dimension')).

import { DISTANCE_TYPE } from './distance.js';
import { ANGLE_TYPE } from './angle.js';

export const OFFSET_ZERO_REASON = 'an offset distance cannot be 0 (a negative distance puts the offset on the other side)';
/** The OFFSET's dimension facet group (#core/offset.js OFFSET_TYPE.dimension; moved verbatim from #core/parameters.js): an offset IS a driving
 *  distance dimension while its distance is dimensioned (task 667: one whose label was deleted has a free distance and is none); it takes any
 *  value but 0 (TASK 690: a negative one puts the offset on the other side); it is never a reference and measures nothing of its own. */
export const OFFSET_DIMENSION = Object.freeze({
  kind: 'length',
  when: (c) => c.dimensioned !== false,
  valueRefusal: (v) => (!(v !== 0) ? OFFSET_ZERO_REASON : null),
});

export const DIMENSION_GROUPS = Object.freeze({
  [DISTANCE_TYPE.type]: DISTANCE_TYPE.dimension,
  [ANGLE_TYPE.type]: ANGLE_TYPE.dimension,
  offset: OFFSET_DIMENSION,
});

/** The dimension facet group of constraint `c`'s type, or null (not a dimension type). */
export const dimensionOf = (c) => (c && typeof c.type === 'string' && Object.hasOwn(DIMENSION_GROUPS, c.type) ? DIMENSION_GROUPS[c.type] : null);
