// packages/core/constraint-registry.js - TASK 1056: THE declared list of constraint types. PURE (no DOM). A constraint type is ONE entry, written
// in its own module (#core/parallel.js PARALLEL_TYPE, #core/polygon.js POLYGON_TYPE), and every consumer reads that entry from here: a type's
// facet lives in its entry or in its consumer's old per-type code, never both (docs/CONSTRAINT-REGISTRY-1056.md: the survey, the design, the
// phase-2 plan). PHASE 1 declares PARALLEL and POLYGON; every other CONSTRAINT_TYPES value is still read per type by its consumers.
//
// THE ENTRY (each facet is read by exactly the consumer named):
//   type          the CONSTRAINT_TYPES value (the stored `type`)
//   label         its name: the notices (constraint-manager.js _friendlyName) and the Design panel row (#ui/design-info-panel.js TYPE_META)
//   icon          the Design panel row's icon (#ui/design-info-panel.js TYPE_META)
//   structural    true: it cannot be driven, a conflict refuses it (constraint-manager.js STRUCTURAL_TYPES); false: a conflict makes it driven
//   validate(p)   the pick-and-check path takes these params (ConstraintManager.validateParams); absent: that path refuses the type
//   record(p)     the stored record from params, or null (constraints.js createConstraint: a new one, load, undo, paste)
//   same(c, p)    c (stored, of this type) is the constraint p describes (constraints.js hasConstraint; ConstraintManager.createConstraint's
//                 lookup of the one it just added)
//   geometry(c, shapes) -> { joints, shapes }  the joint / shape ids it constrains (constraints.js getConstrainedGeometry)
//   prepare(state, normalized)  optional: what the ConstraintManager does to the geometry / params before it adds a new one
//   solver        the solver Definition (solver/definitions.js Definitions[type]): rows (a number, or (c, shapes) -> number), computeError,
//                 computeJacobian, and operands(c, shapeOf) -> joint ids when the stored record names shapes instead of joints (engine.js)
//   residual(c, joints, shapes)  the verifier's residual (constraint-verifier.js measureResidual), the solver rows' zero set
//   transform     { rotate, scale }: its effect when its group turns / scales (transform.js TRANSFORM_EFFECT)
//   jointPairs    optional { [joint count]: [[i, k], ...] }: the stored joint pairs that are ONE two-point operand (shared-point.js)
//   glyph         { id, anchor }: the sheet glyph id (#ui/fusion-glyphs.js CONSTRAINT_GLYPH) and where it sits (#ui/svg-renderer.js):
//                   'eachShape'  one glyph beside each of its shapes (a shape pair's glyph)
//                   'joint'      one glyph beside the point glyph.joint(c) (in that point's glyph bucket)
//   filletKeepsSharp  optional: a filleted corner of it stays its sharp corner V (fillet.js) and V is kept while all its shapes remain
//                 (delete-manager.js)
//   bodyJoints(c) optional: the lone points that move with its shapes when a creation places them (creation-placement.js bodyOf)

import { PARALLEL_TYPE } from './parallel.js';
import { POLYGON_TYPE } from './polygon.js';

export const CONSTRAINT_REGISTRY = Object.freeze({
  [PARALLEL_TYPE.type]: PARALLEL_TYPE,
  [POLYGON_TYPE.type]: POLYGON_TYPE,
});

/** The declared entry of constraint type `type`, or null (a type not declared here yet: its consumers read it per type). */
export function constraintType(type) {
  return typeof type === 'string' && Object.hasOwn(CONSTRAINT_REGISTRY, type) ? CONSTRAINT_REGISTRY[type] : null;
}

/** { [type]: pick(entry[facet]) } for every declared type that has the facet: a keyed table (solver Definitions, TRANSFORM_EFFECT, ...) takes
 *  its declared rows from here. */
export function registryFacet(facet, pick = (v) => v) {
  const out = {};
  for (const e of Object.values(CONSTRAINT_REGISTRY)) if (e[facet] !== undefined) out[e.type] = pick(e[facet]);
  return out;
}

/** The declared types whose facet `facet` is true (a set such as the ConstraintManager's STRUCTURAL_TYPES). */
export const registryTypesWith = (facet) => Object.values(CONSTRAINT_REGISTRY).filter((e) => e[facet] === true).map((e) => e.type);
