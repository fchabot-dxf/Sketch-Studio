// packages/core/constraint-registry.js - TASK 1056: THE declared list of constraint types. PURE (no DOM). A constraint type is ONE entry, written
// in its own module (#core/parallel.js PARALLEL_TYPE, #core/polygon.js POLYGON_TYPE, ...), and every consumer reads that entry from here: a type's
// facet lives in its entry or in its consumer's old per-type code, never both (docs/CONSTRAINT-REGISTRY-1056.md: the survey, the design, the
// phase-2 plan). PHASE 1 declared PARALLEL and POLYGON; TASK 1059 (phase 2, batches 2a + 2b) PERPENDICULAR, COLLINEAR, HORIZONTAL, VERTICAL and
// COINCIDENT; TASK 1060 (batch 2c) EQUAL, MIDPOINT, POINT_ON_LINE and TANGENT; TASK 1062 (batch 2d) SYMMETRIC, CIRCULAR_PATTERN,
// RECTANGULAR_PATTERN and OFFSET; TASK 1063 (batch 2e) DISTANCE and ANGLE, the dimension family (with the offset's dimension facets): every
// CONSTRAINT_TYPES value is declared here.
//
// THE ENTRY (each facet is read by exactly the consumer named):
//   type          the CONSTRAINT_TYPES value (the stored `type`)
//   label         its name: the notices (constraint-manager.js _friendlyName) and the Design panel row (#ui/design-info-panel.js TYPE_META)
//                 (TASK 1062: an offset / a pattern has no name of its own: its type id, as before; it has no panel slot)
//                 (TASK 1068: ONE label per type, the notices' and the panel's: the panel's own wording, panelLabel, is gone; a point-on-line's
//                 notices say 'Point on line' as its panel row does, an owner ruling)
//   icon          optional: the Design panel row's icon (#ui/design-info-panel.js TYPE_META); absent: the type has no panel slot (TASK 1062: an
//                 offset, a pattern: its row takes the panel's fallback, as before)
//   structural    true: it cannot be driven, a conflict refuses it (constraint-manager.js STRUCTURAL_TYPES); false: a conflict makes it driven
//   validate(p)   the pick-and-check path takes these params (ConstraintManager.validateParams); absent: that path refuses the type
//   record(p)     the stored record from params, or null (constraints.js createConstraint: a new one, load, undo, paste)
//   same(c, p)    c (stored, of this type) is the constraint p describes (constraints.js hasConstraint; ConstraintManager.createConstraint's
//                 lookup of the one it just added, unless justAdded says otherwise). TASK 1063: null = no stored one is, the search stops (a
//                 distance on the same joints in another mode, a reference radius under a new driving one: the old per-type test ended there)
//   TASK 1063: sameLogs  optional: its `same` logs its own debug line for a duplicate (moved verbatim: a distance's / an angle's), so hasConstraint
//                 writes none
//   justAdded(c, p) optional: that lookup's test instead of `same` (ConstraintManager.createConstraint: the newest stored record of the type it
//                 holds for is the one just added): a horizontal / vertical / coincident names every joint of p; a collinear: any (the newest)
//   expand(obj)   optional: a stored object that stands for SEVERAL constraints -> the objects to add instead, or null (constraints.js
//                 storeConstraint, TASK 1073: the ONE store step every add / restore path reaches: a coincident of 3+ joints is stored as pairs)
//   geometry(c, shapes) -> { joints, shapes }  the joint / shape ids it constrains (constraints.js getConstrainedGeometry)
//   prepare(state, normalized)  optional: what the ConstraintManager does to the geometry / params before it adds a new one; a returned
//                 reason (a string) REFUSES it: the request would over-constrain the sketch (the over-constrained notice, nothing added)
//                 (TASK 1060: a tangent of two circles / arcs locks its branch)
//   TASK 1062: impossible(params, ctx)  optional: why it cannot exist at all, before any solve, or null (ConstraintManager._mathPreCheck: ctx =
//                 TASK 1068: { joints, shapes, constraints, fixed(jointId) (fixed, or by a coincident chain), pinned(jointId) (itself fixed, or the
//                 origin), tol, matchTol }: a rule of the type with its OWN records or fixed points (a coincident / an H / V / a midpoint of
//                 fixed points, a distance's fixed length, second driving radius, conflicting value on its pair and triangle rule); a rule
//                 BETWEEN two types is a row of #core/constraint-relations.js CONSTRAINT_RELATIONS, read by the same pre-check; the old ctx =
//                 { joints, shapes, constraints, fixed(jointId), tol }: a symmetric of the same point twice, of fixed points not mirrored)
//   pickRefusal(reason)  optional: true when a math pre-check reason is an invalid PICK, told as "<label> rejected - <reason>", not the
//                 over-constrained notice (ConstraintManager.createConstraint; a symmetric's every reason but SYMMETRIC_FIXED_REASON)
//   refuseRedundant  optional: refused when the sketch already determines it (the engine's rank test: no row of it raises the rank of the
//                 driving constraints; ConstraintManager.createConstraint: a symmetric)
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
//                   TASK 1062: ownOperands(c, ctx) -> the params fields its rows read, IN PLACE of the joints its record names (engine.js
//                     _assemble, always): a symmetric's line + mirrored pairs (+ size terms), an offset's rows (+ radius operands), a pattern's
//                     row parts; ctx as operandParams' plus `shapes` (the shape list its operand reader reads)
//                   TASK 1062: dragHolds(c, shapes) -> { line, joints } | null: the line it holds still in a drag unless that line (or a point of
//                     it) is the one dragged (engine.js _mirrorLineDragHolds: a symmetric's free symmetry line)
//                   scalarUnknown(c, shapes), validScalar(v): a free constraint scalar of its own (engine.js: an undimensioned offset's distance)
//                   TASK 1063: zeroRow(params): its operands give it nothing to measure: an explicit zero row (engine.js _assemble: a radius
//                     distance whose shape has neither a radius unknown nor a centre-rim pair)
//   residual(c, joints, shapes)  the verifier's residual (constraint-verifier.js measureResidual), the solver rows' zero set
//   transform     { rotate, scale }: its effect when its group turns / scales (transform.js TRANSFORM_EFFECT)
//   TASK 1063: transformRows { [key]: { rotate, scale } }, transformKey(c) -> one of those keys | null: a record FORM with another effect
//                 (transform.js TRANSFORM_EFFECT, effectKey: a horizontal / vertical distance dimension, 'distanceHV')
//   quarterTurn   optional: the type it becomes when its group turns an exact quarter turn (its transform rotate is 'swapAt90';
//                 transform.js applyGroupTransform: a horizontal becomes a vertical); TASK 1063: or a function (c) that turns the record in
//                 place (a horizontal / vertical distance dimension swaps its mode)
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
//                 and its other joints stay while it holds them (delete-manager.js virtualSharpProtectedJoints) (an equal's joint form; TASK 1065:
//                 a distance's joint pair / point-to-line)
//   TASK 1065: segmentOf(c) optional -> { ends: [a, b], point? } | null: the segment its joints name (a joint-pair distance; a point-to-line's
//                 line, and its point): it goes when the line a-b is deleted (delete-manager.js), it binds that line and its Design panel row
//                 names the point, then the line (#ui/geometry-labels.js constraintTargets, constraintGeometryText)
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
//                   TASK 1062:
//                   'eachEntity' one glyph on each of its two entities (glyph.entities(c, shapes) -> { shapes: [s1, s2] } each beside its
//                                shape, or { points: [p, q], line: [a, b] } each point beside itself away from the line, or null), drawn for
//                                the parent (lit with it) (a symmetric)
//                 optional: absent, the type draws no glyph of its own (TASK 1062: an offset: its dimension label, phase 2e, and its DERIVED
//                 relation glyph, #core/offset.js OFFSET_RELATION; a pattern: its value labels)
//                 joint(c): the point whose glyph bucket it sits in. spot(c): a POINT glyph's spot (its points), or null: it is shown only while
//                 the glyph or a point of its spot is hovered / selected (the show-on-select rule)
//   filletKeepsSharp  optional: a filleted corner of it stays its sharp corner V (fillet.js) and V is kept while all its shapes remain
//                 (delete-manager.js)
//   bodyJoints(c) optional: the lone points that move with its shapes when a creation places them (creation-placement.js bodyOf)
//   TASK 1068: placement { key?, placeAs?, editGiver? }  optional: its creation PLACEMENT (#core/creation-placement.js; view = { shape(id),
//                 operand(c, i) (its i-th shapes operand), shapes, isLine, isCirc, isDriving, lineOfPair(a, b) }):
//                   key(c, view)  the fitted who-moves table's GROUP it is placed by (placementKey: 'parallel', 'equal-circle', 'dim-aligned',
//                                 ...), or null: no who-moves placement (PLACE and WHO_MOVES stay keyed by group: the table is fitted by
//                                 scripts/fusion-oracle/fit-placement-table.mjs)
//                   placeAs(c, view) -> { type, params } | null  the creation it is placed as instead (placeForCreation: an H / V of one line
//                                 starts from its parallel to the axis, task 1052)
//                   editGiver { when(c), giver(c, view) }  when its value is EDITED, its own giving operand { joints, circles, anchor } | null
//                                 (editGiver: a radius, a point-to-line distance, an offset); view.rankedGiver(key, first, second): the fitted
//                                 table's ranking of two operands
//   TASK 1062, the types that already had one module each (symmetric, the patterns, offset):
//   reads(c, shapes, hasRadiusUnknown)  optional -> { joints, circles, references }: what it reads (creation-placement.js constraintOperands, for
//                 the transform's inside constraints, the giving-way solve and the ConstraintManager): a symmetric's mirrored joints and its
//                 symmetry line as a REFERENCE (it stays); a pattern's COPIES only. Absent: its joints / shapes as named
//   aboutLine(c)  optional -> a line id | null: the Design panel row names its two entities, then "about" that line (#ui/geometry-labels.js)
//   trimEnds(state, lineId, gone, kept)  optional: what its constraints become when Trim removes the ends `gone` of line `lineId` (trim.js
//                 keepLineConstraints, once per type: a symmetric's mirror pair becomes the line form)
//   afterDelete(state)  optional: its records follow their OWN rule after a delete (delete-manager.js removeGeometry: skipped by the generic
//                 rule, then each distinct rule runs once, in this index's order: the patterns' (it may remove copies) before the offset's)
//   deleteInPlace(c)  optional: Delete on it changes it in place instead of removing it; true when it did (delete-manager.js deleteConstraints:
//                 an offset's dimension label keeps the relation with a free distance)
//   dissolvesOnDetach(c, curveId, stayIds)  optional: a split of a shared point (shared-point.js detachFromSharedPoint) removes it (an offset whose
//                 chain the split separates, a pattern whose source curve is detached)
//   TASK 1063, the DIMENSION family (distance, angle, the offset's distance):
//   dimension     optional: the type is a DIMENSION (a named value the parameters read; #core/parameters.js isDimension); its facet group, read
//                 through dimensionOf(c) here (no entry module imports #core/parameters.js, which reads it: #core/dimension-names.js,
//                 #core/offset-text.js):
//                   kind          'length' | 'angle': the kind of its value (#core/parameters.js dimensionKind: its unit, the boxes' parse, the
//                                 labels' text, the parameter table)
//                   when(c)       optional: this record is a dimension now (an offset whose distance is free is not); absent: always
//                   valueRefusal(v)  why it cannot take the value v (base mm / degrees), or null (#core/parameters.js dimensionValueRefusal)
//                   driven        true: it can be a REFERENCE (driven): the rank test brings a determined one in as a reference and a
//                                 non-converging add keeps it as one (ConstraintManager.createConstraint), isDimensionDetermined and the
//                                 Driving toggle (#core/dimension-seams.js), a group turn that cannot hold it makes it one (transform.js)
//                   heldBy(state, params) -> dimension | null  optional: THE rule "does an existing dimension block this new one" (TASK
//                                 1067, Fusion 360 measured: only the SAME dimension, same operands and same form / orientation, that is
//                                 DRIVING blocks it; a reference never does): the driving dimension that already holds the quantity params
//                                 describe. Its readers: ConstraintManager.createConstraint (a new driving one comes in as a reference) and
//                                 the Dimension tool (#ui/input-handlers/dimension-tool.js: two points already dimensioned in that mode are
//                                 refused with its notice, a circle's / arc's radius comes in as a reference, two lines re-offer it)
//                   measured(c, joints, shapes) -> { value, sector?, parallel? } | null: what it measures now (#core/constraint-verifier.js
//                                 measureDimension: the value, none for parallel lines; the Driving toggle takes the value and the sector)
//                   TASK 1065:
//                   setsSize      true: a DRIVING one sets a size on purpose (a pair's length, a radius): the collapse rule never judges that
//                                 size collapsed (#core/constraint-verifier.js findCollapsedShape)
//                   geometryRefusal(c, v, joints, shapes, length)  optional: why v cannot be taken in THIS geometry, or null: the cause a
//                                 refused edit names (#core/dimension-seams.js commitDimensionEdits; an offset arc shrunk past its centre)
//                   label { frame, ends?, defaultPlacement?, pairMode? }  its label, read through #core/dim-label.js labelOf(c) (dim-label's
//                                 projection, placing and default placement, constraints.js addConstraint, the renderer's dimension drawing):
//                     frame       'linear' (on its dimension line: offset + labelSlide) | 'angular' (polar about its lines' crossing); a
//                                 radius record (isRadius) is polar about its centre whatever the frame: a record form, read first
//                     ends(c, joints, shapes) -> { j1, j2 }  its own label ends (resolveDimEndpoints; an offset's first piece -> its copy);
//                                 absent: the ends its record's form names
//                     defaultPlacement  true: a new one without a placement of its own takes the default placement, which knows its labels
//                     pairMode    true: its joint-pair form takes its mode from where the label is while placing, and comes in as a reference
//                                 on a pair another driving one of this facet holds in the same mode
//   TASK 1066, the VALUES of a type (a pattern's quantity / angle / distances: named document parameters, dimension ENTRIES of the parameter
//   model, never a dimension record of their own):
//   values        optional: its facet group, read through valuesOf(c) here (no entry module imports a reader of it: #core/pattern-values.js
//                 reads the registry; the entry's own module reads its own slots, the leaf #core/dimension-names.js a record's stored names):
//                   slots         [{ slot, kind: 'count' | 'length' | 'angle', field, k?, label }] in Fusion's order (the order their automatic
//                                 names are given in): #core/pattern-values.js (the parameter model #core/parameters.js, #core/dimension-seams.js,
//                                 the paste #ui/clipboard.js, the pattern tool); the record stores `names: { slot: name }` of these slots only
//                   title         the parameter table's name of the values (#ui/parameter-table.js: "<title>: <slot label>")
//                   undoLabel     the undo step of its tool's create / edit (#ui/input-handlers/pattern-tool.js)
//                   label { handles(state, c), anchor, slots(h), text(c, h, fmt) }  its value labels (#ui/svg-renderer.js, which owns the
//                                 anchors' mechanics: 'beside' up and right of the handle's point, 'pastEnd' past the handle's extent along its
//                                 dir): one per handle, its text `fmt` = the renderer's { angle, length } text, the formula mark 'fx: ' when a
//                                 value slots(h) names is driven by a formula. A value label opens its values' dialog on a double click and has
//                                 no position of its own to drag (the Select and Dimension tools)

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
import { SYMMETRIC_TYPE } from './symmetric.js';
import { CIRCULAR_PATTERN_TYPE, RECTANGULAR_PATTERN_TYPE } from './pattern.js';
import { OFFSET_TYPE } from './offset.js';
import { DISTANCE_TYPE } from './distance.js';
import { ANGLE_TYPE } from './angle.js';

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
  [SYMMETRIC_TYPE.type]: SYMMETRIC_TYPE,
  [CIRCULAR_PATTERN_TYPE.type]: CIRCULAR_PATTERN_TYPE,
  [RECTANGULAR_PATTERN_TYPE.type]: RECTANGULAR_PATTERN_TYPE,
  [OFFSET_TYPE.type]: OFFSET_TYPE,
  [DISTANCE_TYPE.type]: DISTANCE_TYPE,
  [ANGLE_TYPE.type]: ANGLE_TYPE,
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

/** TASK 1063: the dimension facet group of constraint `c`'s type (its entry's `dimension`), or null: the ONE accessor of every dimension reader. */
export const dimensionOf = (c) => { const e = c ? constraintType(c.type) : null; return e && e.dimension ? e.dimension : null; };

/** TASK 1066: the VALUES facet group of constraint `c`'s type (its entry's `values`), or null: the ONE accessor of every value reader. */
export const valuesOf = (c) => { const e = c ? constraintType(c.type) : null; return e && e.values ? e.values : null; };

/** The declared types whose facet `facet` is true (a set such as the ConstraintManager's STRUCTURAL_TYPES). */
export const registryTypesWith = (facet) => Object.values(CONSTRAINT_REGISTRY).filter((e) => e[facet] === true).map((e) => e.type);
