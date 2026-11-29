// packages/core/constraint-registry.js - TASK 1056: THE declared list of constraint types. PURE (no DOM). A constraint type is ONE entry, written
// in its own module (#core/parallel.js PARALLEL_TYPE, #core/polygon.js POLYGON_TYPE, ...), and every consumer reads that entry from here: a type's
// facet lives in its entry or in its consumer's old per-type code, never both (docs/CONSTRAINT-REGISTRY-1056.md: the survey, the design, the
// phase-2 plan). PHASE 1 declared PARALLEL and POLYGON; TASK 1059 (phase 2, batches 2a + 2b) PERPENDICULAR, COLLINEAR, HORIZONTAL, VERTICAL and
// COINCIDENT; TASK 1060 (batch 2c) EQUAL, MIDPOINT, POINT_ON_LINE and TANGENT; every other CONSTRAINT_TYPES value is still read per type by its
// consumers.
//
// THE ENTRY (each facet is read by exactly the consumer named):
//   type          the CONSTRAINT_TYPES value (the stored `type`)
//   label         its name: the notices (constraint-manager.js _friendlyName) and the Design panel row (#ui/design-info-panel.js TYPE_META)
//   panelLabel    optional: the Design panel row's name where it differs from the notices' (a point-on-line: 'Point on line'; ONE label per
//                 type is an owner ruling, phase 2f: a visible text change)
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
//                 (TASK 1060: a tangent of two circles / arcs locks its branch)
//   curveRefusal  optional: the #core/curve-kinds.js CURVE_REFUSALS row the curve it holds a point on (params.shape) is checked against
//                 (ConstraintManager.pointOnCurveRefusal: a point-on-line on a Bezier is refused with the reason)
//   solver        the solver Definition (solver/definitions.js Definitions[type]): rows (a number, or (c, shapes, shapeOf) -> number), computeError,
//                 computeJacobian, and, when the stored record does not name its row's operands as joints (engine.js _assemble):
//                   operands(c, shapeOf) -> joint ids  (the record names shapes: two lines' joints)
//                   operandParams(c, ctx) -> the params fields its row reads (dense indices: joints, radiusAt / radius / rimJoint, radii /
//                     radiiAt / rimJoints, terms, sharedEnd, onCircle, onArc, dir), or null: none. TASK 1060: a record that names a CURVE
//                     (a point on a circle, a tangent, an equal of circles) needs the assembly's radius operand of that curve; ctx = { shapeOf,
//                     jointIndex (joint id -> dense index), positions (the dense positions), radiusAt(shape), radiusOperand(shape),
//                     sizeTerm(shape) }: the engine's ONE reader of each (shared with symmetric, offset, the patterns)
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
//   TASK 1060, the multi-form types (point-on-line, midpoint: a point ON a curve or halfway between two ends; equal: shapes or joints; tangent):
//   onCurve(c)    optional -> { joint, shape } | null: the point it holds ON the curve 'shape' (the { joint, shape } form, constraint-forms.js
//                 jointOnShape): the points Break splits at (curve-cuts.js heldJointsOn), the holds a break at that point drops (break.js heldBy),
//                 a point that is no open end (#ui/svg-renderer.js), the Design panel row "P on Curve" (#ui/geometry-labels.js)
//   pointOnPair(c) optional -> { ends: [a, b], point } | null: the point it holds relative to two ends (a midpoint [a, b, m]): it goes when the
//                 line a-b is deleted (delete-manager.js), Break splits that line at the point (curve-cuts.js), the renderer's open-end rule,
//                 the Design panel row (its line, "m on Line")
//   halvesSweep   optional: its onCurve form halves its arc's SWEEP: it goes when that arc is split (break.js) or trimmed (trim.js)
//   followSplit(c, split)  optional: when a curve it names is split, re-link c IN PLACE to the piece where it now belongs. split = { from: the
//                 curve's id, to: the new piece's id, holds(jointId): the point lies on the piece, meets(shapeId): that curve meets the piece's
//                 rims (an ARC split only) } (break.js breakLine + splitArcConstraints, trim.js keepLineConstraints)
//   filletLegHold optional: at a filleted corner, one of it on a leg is the fillet's own hold of its virtual sharp V on that leg: dropped, the
//                 fillet makes it (fillet.js applyFillet)
//   measuresJoints(c) optional: its joints MEASURE lengths: a filleted corner of it stays the sharp corner V, its value kept (fillet.js), and V
//                 and its other joints stay while it holds them (delete-manager.js virtualSharpProtectedJoints)
//   ownArcOf(c)   optional -> the centre joint of the arc whose own structural constraint it is (#core/shapes.js makeArc's equal), or null:
//                 a fillet re-links its rim with the arc (fillet.js); a break / trim makes it again per piece (break.js arcOwnEquals)
//   rowJoin       optional: the Design panel row joins its operands with this (' = '; default ' – ', #ui/geometry-labels.js)
//   glyph         { id, anchor, joint?, spot? }: the sheet glyph id (#ui/fusion-glyphs.js CONSTRAINT_GLYPH) and where it sits (#ui/svg-renderer.js
//                 DECLARED_GLYPH, which owns the mechanics of each anchor):
//                   'eachShape'  one glyph beside each of its two shapes (a shape pair's glyph: parallel; equal shares the layout)
//                   'eachShapeOrMiddle'  'eachShape' for two shapes; a joints-form record: one glyph at its middle point (collinear)
//                   'eachLine'   one glyph beside the middle of each of its two lines (perpendicular)
//                   'joint'      one glyph beside the point glyph.joint(c) (in that point's glyph bucket: the polygon's centre)
//                   'point'      a POINT glyph up and right of glyph.joint(c), in that point's bucket (the coincident's; Fusion's
//                                SharedPointCoincident is drawn the same)
//                   'pair'       one glyph beside the middle of its joint pair, along the pair's normal (a horizontal / vertical)
//                   TASK 1060:
//                   'eachSize'   'eachShape' for two shapes of any kind (lines, circles / arcs: equal): a glyph without its own spot sits beside
//                                the middle of its first line, or outside its first circle / arc's rim
//                   'above'      a POINT glyph straight above glyph.joint(c), in that point's bucket, drawn while that point and the curve
//                                glyph.curve(c) are drawn (a point-on-line)
//                   'onPoint'    one glyph ON the point glyph.at(c, joints) -> { x, y } | null (a midpoint)
//                   'touch'      one glyph at the touch point of its two curves, pushed off it along their normal (a tangent)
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
import { EQUAL_TYPE } from './equal.js';
import { MIDPOINT_TYPE } from './midpoint.js';
import { POINT_ON_LINE_TYPE } from './point-on-line.js';
import { TANGENT_TYPE } from './tangent.js';

export const CONSTRAINT_REGISTRY = Object.freeze({
  [PARALLEL_TYPE.type]: PARALLEL_TYPE,
  [POLYGON_TYPE.type]: POLYGON_TYPE,
  [PERPENDICULAR_TYPE.type]: PERPENDICULAR_TYPE,
  [COLLINEAR_TYPE.type]: COLLINEAR_TYPE,
  [HORIZONTAL_TYPE.type]: HORIZONTAL_TYPE,
  [VERTICAL_TYPE.type]: VERTICAL_TYPE,
  [COINCIDENT_TYPE.type]: COINCIDENT_TYPE,
  [EQUAL_TYPE.type]: EQUAL_TYPE,
  [MIDPOINT_TYPE.type]: MIDPOINT_TYPE,
  [POINT_ON_LINE_TYPE.type]: POINT_ON_LINE_TYPE,
  [TANGENT_TYPE.type]: TANGENT_TYPE,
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
