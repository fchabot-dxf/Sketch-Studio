// packages/core/constraint-registry.js - TASK 1056: THE declared list of constraint types. PURE (no DOM). A constraint type is ONE entry, written
// in its own module (#core/parallel.js PARALLEL_TYPE, #core/polygon.js POLYGON_TYPE, ...), and every consumer reads that entry from here: a type's
// facet lives in its entry or in its consumer's old per-type code, never both (docs/CONSTRAINT-REGISTRY-1056.md: the survey, the design, the
// phase-2 plan). PHASE 1 declared PARALLEL and POLYGON; TASK 1059 (phase 2, batches 2a + 2b) PERPENDICULAR, COLLINEAR, HORIZONTAL, VERTICAL and
// COINCIDENT; every other CONSTRAINT_TYPES value is still read per type by its consumers.
//
// THE ENTRY (each facet is read by exactly the consumer named):
//   type          the CONSTRAINT_TYPES value (the stored `type`)
//   label         its name: the notices (constraint-manager.js _friendlyName) and the Design panel row (#ui/design-info-panel.js TYPE_META)
//   icon          the Design panel row's icon (#ui/design-info-panel.js TYPE_META)
//   structural    true: it cannot be driven, a conflict refuses it (constraint-manager.js STRUCTURAL_TYPES); false: a conflict makes it driven
//   validate(p)   the pick-and-check path takes these params (ConstraintManager.validateParams); absent: that path refuses the type
//   record(p)     the stored record from params, or null (constraints.js createConstraint: a new one, load, undo, paste)
//   same(c, p)    c (stored, of this type) is the constraint p describes (constraints.js hasConstraint; ConstraintManager.createConstraint's
//                 lookup of the one it just added, unless justAdded says otherwise)
//   justAdded(c, p) optional: that lookup's test instead of `same` (ConstraintManager.createConstraint: the newest stored record of the type it
//                 holds for is the one just added): a horizontal / vertical / coincident names every joint of p; a collinear: any (the newest)
//   expand(obj)   optional: a stored object that stands for SEVERAL constraints -> the objects to add instead, or null (constraints.js
//                 addConstraintObject / restoreConstraintObject: a coincident of 3+ joints is added as pairs)
//   geometry(c, shapes) -> { joints, shapes }  the joint / shape ids it constrains (constraints.js getConstrainedGeometry)
//   prepare(state, normalized)  optional: what the ConstraintManager does to the geometry / params before it adds a new one; a returned
//                 reason (a string) REFUSES it: the request would over-constrain the sketch (the over-constrained notice, nothing added)
//   solver        the solver Definition (solver/definitions.js Definitions[type]): rows (a number, or (c, shapes, shapeOf) -> number), computeError,
//                 computeJacobian, and operands(c, shapeOf) -> joint ids when the stored record names shapes instead of joints (engine.js)
//   residual(c, joints, shapes)  the verifier's residual (constraint-verifier.js measureResidual), the solver rows' zero set
//   transform     { rotate, scale }: its effect when its group turns / scales (transform.js TRANSFORM_EFFECT)
//   quarterTurn   optional: the type it becomes when its group turns an exact quarter turn (its transform rotate is 'swapAt90';
//                 transform.js applyGroupTransform: a horizontal becomes a vertical)
//   axis          optional 'H' | 'V': the axis it holds its joint pair on (#core/horizontal-vertical.js heldAxisOfPair: the collinear's refusal)
//   jointPairs    optional { [joint count]: [[i, k], ...] }: the stored joint pairs that are ONE two-point operand (shared-point.js)
//   lineEnds      optional: its two joints are a LINE's ends, the constraint is that line's (an H / V): it goes when the line is deleted
//                 (delete-manager.js removeGeometry), each piece of a broken / trimmed line takes one (break.js transferOrientationConstraints),
//                 and the line takes no H / V inference (inference-engine.js)
//   jointsArePoints optional: its joints are separate POINTS, never one segment (the Design panel row's text: #ui/geometry-labels.js)
//   glyph         { id, anchor, joint?, spot? }: the sheet glyph id (#ui/fusion-glyphs.js CONSTRAINT_GLYPH) and where it sits (#ui/svg-renderer.js
//                 DECLARED_GLYPH, which owns the mechanics of each anchor):
//                   'eachShape'  one glyph beside each of its two shapes (a shape pair's glyph: parallel; equal shares the layout)
//                   'eachShapeOrMiddle'  'eachShape' for two shapes; a joints-form record: one glyph at its middle point (collinear)
//                   'eachLine'   one glyph beside the middle of each of its two lines (perpendicular)
//                   'joint'      one glyph beside the point glyph.joint(c) (in that point's glyph bucket: the polygon's centre)
//                   'point'      a POINT glyph up and right of glyph.joint(c), in that point's bucket (the coincident's; Fusion's
//                                SharedPointCoincident is drawn the same)
//                   'pair'       one glyph beside the middle of its joint pair, along the pair's normal (a horizontal / vertical)
//                 joint(c): the point whose glyph bucket it sits in. spot(c): a POINT glyph's spot (its points), or null: it is shown only while
//                 the glyph or a point of its spot is hovered / selected (the show-on-select rule)
//   filletKeepsSharp  optional: a filleted corner of it stays its sharp corner V (fillet.js) and V is kept while all its shapes remain
//                 (delete-manager.js)
//   bodyJoints(c) optional: the lone points that move with its shapes when a creation places them (creation-placement.js bodyOf)

import { PARALLEL_TYPE } from './parallel.js';
import { POLYGON_TYPE } from './polygon.js';
import { PERPENDICULAR_TYPE } from './perpendicular.js';
import { COLLINEAR_TYPE } from './collinear.js';
import { HORIZONTAL_TYPE, VERTICAL_TYPE } from './horizontal-vertical.js';
import { COINCIDENT_TYPE } from './coincident.js';

export const CONSTRAINT_REGISTRY = Object.freeze({
  [PARALLEL_TYPE.type]: PARALLEL_TYPE,
  [POLYGON_TYPE.type]: POLYGON_TYPE,
  [PERPENDICULAR_TYPE.type]: PERPENDICULAR_TYPE,
  [COLLINEAR_TYPE.type]: COLLINEAR_TYPE,
  [HORIZONTAL_TYPE.type]: HORIZONTAL_TYPE,
  [VERTICAL_TYPE.type]: VERTICAL_TYPE,
  [COINCIDENT_TYPE.type]: COINCIDENT_TYPE,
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
