// tests/constraint-registry-1056.test.js - TASK 1056 GUARD: ONE declared list of constraint types (#core/constraint-registry.js). TASK 1059 (phase 2,
// batches 2a + 2b): perpendicular, collinear, horizontal, vertical, coincident declared too. TASK 1060 (batch 2c): equal, midpoint, pointOnLine,
// tangent. TASK 1062 (batch 2d): symmetric, circularPattern, rectangularPattern, offset. TASK 1063 (batch 2e, part 1): distance, angle (the
// dimension family: the entries, and the dimension facet group read by the parameters, the seams, the verifier, the ConstraintManager, the transform).
// TASK 1066 (batch 2e, part 3): the patterns' VALUES group (slots, title, undoLabel, label), read by the parameter model, the table, the pattern
// tool, the renderer's value labels and the Select / Dimension tools' value-label rule; no entry module imports a reader of it (the import cycle).
//   A  every declared entry carries the facets the consumers read (docs/CONSTRAINT-REGISTRY-1056.md, the entry shape)
//   B  the keyed tables take a declared type's row from its entry (the same object, nowhere else): solver Definitions, TRANSFORM_EFFECT,
//      CONSTRAINT_GLYPH, the ConstraintManager's names and params test, the Design panel's icon + label; and the consumers read the new facets
//      (TASK 1059: expand, justAdded, a refusing prepare, quarterTurn, lineEnds, jointsArePoints; TASK 1060: the tangent's branch-lock prepare,
//      curveRefusal, solver.operandParams, onCurve, pointOnPair, halvesSweep, followSplit, filletLegHold, measuresJoints, ownArcOf, rowJoin
//      (TASK 1068: panelLabel gone, one label); TASK 1062: impossible, pickRefusal, refuseRedundant, solver.ownOperands, solver.dragHolds, reads, aboutLine, trimEnds,
//      afterDelete, deleteInPlace, dissolvesOnDetach, the 'eachEntity' glyph; TASK 1063: same's null, solver.zeroRow, transformRows /
//      transformKey, a quarterTurn function, the dimension group: kind, when, valueRefusal, driven, heldBy, measured)
//   C  no consumer hand-rolls a declared type again: every reference to a declared type left in packages/ and apps/ is one of the reasons
//      the design keeps per type for now (phase 2), counted per file. A NEW per-type branch for a declared type fails here: read the entry.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONSTRAINT_REGISTRY, constraintType, registryFacet, registryTypesWith } from '#core/constraint-registry.js';
import { CONSTRAINT_TYPES } from '#core/constants.js';
import { Definitions } from '#core/solver/definitions.js';
import { TRANSFORM_EFFECT, effectKey, applyGroupTransform } from '#core/transform.js';
import { ConstraintManager } from '#core/constraint-manager.js';
import { addConstraintObject, getConstrainedGeometry } from '#core/constraints.js';
import { transferOrientationConstraints, arcOwnEquals, breakShape } from '#core/break.js';
import { constraintGeometryText, constraintTargets } from '#ui/geometry-labels.js';
import { heldJointsOn } from '#core/curve-cuts.js';
import { removeGeometry } from '#core/delete-manager.js';
import { createNewtonSolver } from '#core/solver/engine.js';
import { POINT_ON_LINE_TYPE } from '#core/point-on-line.js';
import { CONSTRAINT_GLYPH } from '#ui/fusion-glyphs.js';
import { setConstraintNotifier } from '#core/constraint-manager.js';
import { deleteConstraints } from '#core/delete-manager.js';
import { constraintOperands } from '#core/creation-placement.js';
import { detachFromSharedPoint } from '#core/shared-point.js';
import { createEngine } from '#core/constraint-solver.js';
import { createSketchState } from '#core/sketch-state.js';
import { SYMMETRIC_TYPE } from '#core/symmetric.js';
import { OFFSET_TYPE, offsetsAfterDelete } from '#core/offset.js';
import { CIRCULAR_PATTERN_TYPE, RECTANGULAR_PATTERN_TYPE, patternsAfterDelete } from '#core/pattern.js';
import { DISTANCE_TYPE } from '#core/distance.js';
import { ANGLE_TYPE } from '#core/angle.js';
import { hasConstraint } from '#core/constraints.js';
import { measureDimension } from '#core/constraint-verifier.js';
import { isDimension, dimensionKind, dimensionUnit, dimensionValueRefusal, SIZE_REFUSAL } from '#core/parameters.js';
import { isDimensionDetermined, toggleDriving } from '#core/dimension-seams.js';
import { dimensionOf } from '#core/constraint-registry.js';
import { labelOf, resolveDimEndpoints, projectDimLabel, defaultLabelPlacement } from '#core/dim-label.js';
import { offsetDimensionEnds, offsetValueRefusal } from '#core/offset.js';
import { findCollapsedShape, measureShapeSizes } from '#core/constraint-verifier.js';
import { labelGeometry } from '#ui/geometry-labels.js';
import { valuesOf } from '#core/constraint-registry.js';
import { patternValueSlots, patternSlot, namePatternValues as namePatternValuesPV } from '#core/pattern-values.js';
import { namePatternValues, nextDimensionName, dimensionEntries, entryKind } from '#core/parameters.js';
import { CONSTRAINT_RELATIONS } from '#core/constraint-relations.js';
import { placementKey } from '#core/creation-placement.js';
import { filletTangent, lineArcTangent, sharpLegs, equalPartner } from '#core/fillet-structure.js';
import { nameValueSlots } from '#core/dimension-names.js';
import { patternConstraintRecord } from '#core/pattern.js';
import { buildParameterRows } from '#ui/parameter-table.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const fn = (v) => typeof v === 'function';

// ------------------------------------------------------------------------------------------------ A the entries
const DECLARED = ['parallel', 'polygon', 'perpendicular', 'collinear', 'horizontal', 'vertical', 'coincident', 'equal', 'midpoint', 'pointOnLine', 'tangent',
  'symmetric', 'circularPattern', 'rectangularPattern', 'offset', 'distance', 'angle'];
const declared = Object.values(CONSTRAINT_REGISTRY);
ok(JSON.stringify(Object.keys(CONSTRAINT_REGISTRY)) === JSON.stringify(DECLARED), 'A: phase 1 declares parallel and polygon; TASK 1059 perpendicular, collinear, horizontal, vertical, coincident; TASK 1060 equal, midpoint, pointOnLine, tangent; TASK 1062 symmetric, the patterns, offset; TASK 1063 distance, angle');
const ANCHORS = ['eachShape', 'eachShapeOrMiddle', 'eachLine', 'joint', 'point', 'pair', 'eachSize', 'above', 'onPoint', 'touch', 'eachEntity'];
for (const e of declared) {
  const t = e.type;
  ok(Object.values(CONSTRAINT_TYPES).includes(t) && CONSTRAINT_REGISTRY[t] === e && constraintType(t) === e, `A ${t}: a CONSTRAINT_TYPES value, keyed by itself`);
  ok(Object.isFrozen(e), `A ${t}: the entry is frozen`);
  ok(typeof e.label === 'string' && e.label && (e.icon === undefined || (typeof e.icon === 'string' && e.icon)), `A ${t}: a label, and an icon or none (no panel slot)`);
  ok(typeof e.structural === 'boolean', `A ${t}: structural is declared`);
  ok(e.validate === undefined || fn(e.validate), `A ${t}: validate is a function or absent`);
  ok(fn(e.record) && fn(e.same) && fn(e.geometry) && fn(e.residual), `A ${t}: record, same, geometry, residual`);
  ok(e.justAdded === undefined || fn(e.justAdded), `A ${t}: justAdded is a function or absent`);
  ok(e.expand === undefined || fn(e.expand), `A ${t}: expand is a function or absent`);
  ok(e.prepare === undefined || fn(e.prepare), `A ${t}: prepare is a function or absent`);
  ok(e.solver && (typeof e.solver.rows === 'number' || fn(e.solver.rows)) && fn(e.solver.computeError) && fn(e.solver.computeJacobian)
    && ['operands', 'operandParams', 'ownOperands', 'dragHolds', 'zeroRow'].every((f) => e.solver[f] === undefined || fn(e.solver[f]))
    && ['operands', 'operandParams', 'ownOperands'].filter((f) => e.solver[f]).length <= 1, `A ${t}: the solver Definition (rows, computeError, computeJacobian, one of operands / operandParams / ownOperands)`);
  ok(e.transform && ['keep', 'swapAt90', 'refuse'].includes(e.transform.rotate) && ['keep', 'scaleValue', 'refuse'].includes(e.transform.scale), `A ${t}: the transform effect`);
  ok(e.transformRows === undefined || (fn(e.transformKey) && Object.values(e.transformRows).every((r) => ['keep', 'swapAt90', 'refuse'].includes(r.rotate) && ['keep', 'scaleValue', 'refuse'].includes(r.scale))), `A ${t}: transformRows (with its transformKey) or none`);
  const swaps90 = e.transform.rotate === 'swapAt90' || Object.values(e.transformRows || {}).some((r) => r.rotate === 'swapAt90');
  ok((e.quarterTurn === undefined) === !swaps90 && (e.quarterTurn === undefined || fn(e.quarterTurn) || !!constraintType(e.quarterTurn)), `A ${t}: a quarterTurn exactly when it (or a form of it) swaps at 90 degrees: a declared type, or a record turned in place`);
  const d = e.dimension;
  ok(d === undefined || (['length', 'angle'].includes(d.kind) && fn(d.valueRefusal) && (d.when === undefined || fn(d.when)) && (d.driven === undefined || d.driven === true)
    && (d.heldBy === undefined || fn(d.heldBy)) && (d.measured === undefined || fn(d.measured)) && (d.setsSize === undefined || d.setsSize === true)
    && (d.geometryRefusal === undefined || fn(d.geometryRefusal))
    && d.label && ['linear', 'angular'].includes(d.label.frame) && (d.label.ends === undefined || fn(d.label.ends))
    && ['defaultPlacement', 'pairMode'].every((f) => d.label[f] === undefined || d.label[f] === true) && Object.keys(d.label).every((k) => ['frame', 'ends', 'defaultPlacement', 'pairMode'].includes(k))
    && Object.keys(d).every((k) => ['kind', 'when', 'valueRefusal', 'driven', 'heldBy', 'measured', 'setsSize', 'geometryRefusal', 'label'].includes(k))), `A ${t}: the dimension facet group (kind, valueRefusal, when, driven, heldBy, measured; TASK 1065: setsSize, geometryRefusal, label { frame, ends, defaultPlacement, pairMode }), or none`);
  ok(e.axis === undefined || ['H', 'V'].includes(e.axis), `A ${t}: axis is 'H', 'V' or absent`);
  ok(e.glyph === undefined || (typeof e.glyph.id === 'string' && ANCHORS.includes(e.glyph.anchor) && (!['joint', 'point', 'above'].includes(e.glyph.anchor) || fn(e.glyph.joint))
    && (e.glyph.anchor !== 'above' || fn(e.glyph.curve)) && (e.glyph.anchor !== 'onPoint' || fn(e.glyph.at)) && (e.glyph.anchor !== 'eachEntity' || fn(e.glyph.entities))
    && (e.glyph.spot === undefined || fn(e.glyph.spot))), `A ${t}: the glyph (id, anchor, joint for a glyph at a point, curve, at, entities, spot), or none`);
  ok(e.bodyJoints === undefined || fn(e.bodyJoints), `A ${t}: bodyJoints is a function or absent`);
  ok(e.panelLabel === undefined, `A ${t}: no panelLabel (TASK 1068: ONE label, the notices' and the panel's)`);
  // TASK 1068: the creation PLACEMENT group: key(c, view) (the fitted table's group), placeAs(c, view), editGiver { when(c), giver(c, view) }
  const pl = e.placement;
  ok(pl === undefined || (typeof pl === 'object' && Object.keys(pl).every((k) => ['key', 'placeAs', 'editGiver'].includes(k)) && (pl.key === undefined || fn(pl.key))
    && (pl.placeAs === undefined || fn(pl.placeAs)) && (pl.editGiver === undefined || (fn(pl.editGiver.when) && fn(pl.editGiver.giver)))), `A ${t}: placement { key, placeAs, editGiver { when, giver } } or absent`);
  for (const f of ['onCurve', 'pointOnPair', 'segmentOf', 'followSplit', 'measuresJoints', 'ownArcOf', 'impossible', 'pickRefusal', 'reads', 'aboutLine', 'trimEnds', 'afterDelete', 'deleteInPlace', 'dissolvesOnDetach']) ok(e[f] === undefined || fn(e[f]), `A ${t}: ${f} is a function or absent`);
  ok(e.refuseRedundant === undefined || e.refuseRedundant === true, `A ${t}: refuseRedundant is true or absent`);
  ok(e.sameLogs === undefined || e.sameLogs === true, `A ${t}: sameLogs is true or absent`);
  ok(!e.halvesSweep || fn(e.onCurve), `A ${t}: halvesSweep reads its onCurve form`);
  const known = new Set(['type', 'label', 'icon', 'structural', 'validate', 'record', 'same', 'justAdded', 'expand', 'geometry', 'prepare', 'solver', 'residual',
    'transform', 'quarterTurn', 'axis', 'jointPairs', 'lineEnds', 'jointsArePoints', 'glyph', 'filletKeepsSharp', 'bodyJoints',
    'curveRefusal', 'onCurve', 'pointOnPair', 'halvesSweep', 'followSplit', 'filletLegHold', 'measuresJoints', 'ownArcOf', 'rowJoin',
    'impossible', 'pickRefusal', 'refuseRedundant', 'reads', 'aboutLine', 'trimEnds', 'afterDelete', 'deleteInPlace', 'dissolvesOnDetach',
    'transformRows', 'transformKey', 'dimension', 'sameLogs', 'segmentOf', 'values', 'placement']);
  // TASK 1066: the VALUES group (a pattern's named values): slots (frozen, in order), title, undoLabel, label { handles, anchor, slots, text }
  const v = e.values;
  ok(v === undefined || (Object.isFrozen(v) && Object.isFrozen(v.slots) && v.slots.length > 0 && v.slots.every((s) => Object.isFrozen(s) && typeof s.slot === 'string' && ['count', 'length', 'angle'].includes(s.kind)
    && typeof s.field === 'string' && (s.k === undefined || Number.isInteger(s.k)) && typeof s.label === 'string' && Object.keys(s).every((k) => ['slot', 'kind', 'field', 'k', 'label'].includes(k)))
    && new Set(v.slots.map((s) => s.slot)).size === v.slots.length && typeof v.title === 'string' && v.title && typeof v.undoLabel === 'string' && v.undoLabel
    && Object.isFrozen(v.label) && fn(v.label.handles) && ['beside', 'pastEnd'].includes(v.label.anchor) && fn(v.label.slots) && fn(v.label.text)
    && Object.keys(v.label).every((k) => ['handles', 'anchor', 'slots', 'text'].includes(k)) && Object.keys(v).every((k) => ['slots', 'title', 'undoLabel', 'label'].includes(k))), `A ${t}: the values group (slots, title, undoLabel, label { handles, anchor, slots, text }), or none`);
  ok(!(v && e.dimension), `A ${t}: a type with values is not itself a dimension (its values are the parameter model's entries)`);
  ok(Object.keys(e).every((k) => known.has(k)), `A ${t}: only documented facets (${Object.keys(e).filter((k) => !known.has(k))})`);
}
ok(constraintType('mouse_spring') === null && constraintType('radius') === null && constraintType('constructor') === null && constraintType(undefined) === null, 'A: an undeclared type (or a prototype key) has no entry');

// ------------------------------------------------------------------------------------------------ B the tables read the entries
for (const e of declared) {
  const t = e.type;
  ok(Definitions[t] === e.solver, `B ${t}: Definitions[${t}] IS the entry's solver`);
  ok(TRANSFORM_EFFECT[effectKey({ type: t })] === e.transform, `B ${t}: TRANSFORM_EFFECT row IS the entry's transform`);
  ok(e.glyph ? CONSTRAINT_GLYPH[t] === e.glyph.id : CONSTRAINT_GLYPH[t] === undefined, `B ${t}: CONSTRAINT_GLYPH = the entry's glyph id (none: no row)`);
  ok(ConstraintManager._friendlyName(t) === e.label, `B ${t}: the notices' name = the entry's label`);
}
const kept = { rotate: 'keep', scale: 'keep' }, swaps = { rotate: 'swapAt90', scale: 'keep' };
ok(JSON.stringify(registryFacet('transform')) === JSON.stringify({ parallel: kept, polygon: kept, perpendicular: kept, collinear: kept, horizontal: swaps, vertical: swaps, coincident: kept, equal: kept, midpoint: kept, pointOnLine: kept, tangent: kept,
  symmetric: kept, circularPattern: kept, rectangularPattern: { rotate: 'refuse', scale: 'refuse' }, offset: { rotate: 'keep', scale: 'scaleValue' },
  distance: { rotate: 'keep', scale: 'scaleValue' }, angle: kept }), 'B: registryFacet collects one facet per declared type');
ok(JSON.stringify(registryTypesWith('structural')) === JSON.stringify(['parallel', 'perpendicular', 'collinear', 'horizontal', 'vertical', 'coincident', 'equal', 'midpoint', 'pointOnLine', 'tangent', 'symmetric']), 'B: every declared type but polygon, the patterns and offset is structural (as before task 1056 / 1059 / 1060 / 1062)');
ok(['offset', 'circularPattern', 'rectangularPattern'].every((t) => ConstraintManager._friendlyName(t) === t && !ConstraintManager.validateParams(t, {})), "B: an offset / a pattern keeps its type id as its notices' name and is refused by the params test (as before task 1062)");
ok(Definitions.point_on_line === POINT_ON_LINE_TYPE.solver && Definitions.pointOnLine === POINT_ON_LINE_TYPE.solver, 'B: the solver\'s snake_case point_on_line IS the declared entry\'s solver');
ok(ConstraintManager._friendlyName('pointOnLine') === 'Point on line' && POINT_ON_LINE_TYPE.label === 'Point on line', 'B: a point-on-line has ONE name, the notices\' and the panel\'s (TASK 1068, owner ruling: "Point on line")');
ok(ConstraintManager.validateParams('parallel', { shapes: ['a', 'b'] }) === true && !ConstraintManager.validateParams('parallel', { shapes: ['a'] }), 'B: parallel params test');
ok(ConstraintManager.validateParams('polygon', { joints: ['c', 'a', 'b', 'd'], shapes: ['1', '2', '3'] }) === false, 'B: the ConstraintManager path refuses a polygon (made by its maker only, as before)');
ok(ConstraintManager.validateParams('collinear', { joints: ['a', 'b', 'c'] }) && ConstraintManager.validateParams('collinear', { shapes: ['1', '2'] }) && !ConstraintManager.validateParams('collinear', { joints: ['a', 'b'] }), 'B: collinear params test (two lines, or 3+ points)');
ok(ConstraintManager.validateParams('horizontal', { joints: ['a', 'b'] }) && ConstraintManager.validateParams('coincident', { joints: ['a', 'b'] }) && !ConstraintManager.validateParams('vertical', { joints: ['a'] }), 'B: joint-pair params test');
ok(ConstraintManager.validateParams('equal', { shapes: ['1', '2'] }) && ConstraintManager.validateParams('equal', { joints: ['a', 'b', 'a', 'c'] }) && !ConstraintManager.validateParams('equal', { joints: ['a', 'b', 'c'] })
  && ConstraintManager.validateParams('midpoint', { joints: ['a', 'b', 'm'] }) && ConstraintManager.validateParams('midpoint', { joint: 'm', shape: 'A' }) && !ConstraintManager.validateParams('midpoint', { joints: ['a', 'b'], joint: 'm', shape: 'A' })
  && ConstraintManager.validateParams('pointOnLine', { joint: 'p', shape: 'L' }) && !ConstraintManager.validateParams('pointOnLine', { joint: 'p' })
  && ConstraintManager.validateParams('tangent', { line: 'L', circle: 'C' }) && ConstraintManager.validateParams('tangent', { shapes: ['A', 'B'] }) && !ConstraintManager.validateParams('tangent', { line: 'L' }), 'B: TASK 1060 params tests (both forms of each)');

// TASK 1059: the new facets, read by their consumers
{
  // expand: a 3-joint coincident is added as the pairs (first, each other one)
  const st = { joints: new Map([['a', { x: 0, y: 0 }], ['b', { x: 0, y: 0 }], ['c', { x: 0, y: 0 }]]), shapes: [], constraints: [] };
  ok(addConstraintObject(st, { type: 'coincident', joints: ['a', 'b', 'c'] }) && JSON.stringify(st.constraints) === JSON.stringify([{ type: 'coincident', joints: ['a', 'b'] }, { type: 'coincident', joints: ['a', 'c'] }]), 'B: a 3-joint coincident object is added pairwise (constraints.js addConstraintObject reads expand)');
  // geometry: a joint-pair constraint names its joints and the line with them; a collinear its lines first, then the shapes of its points
  const shapes = [{ id: 'L', type: 'line', joints: ['a', 'b'] }, { id: 'M', type: 'line', joints: ['c', 'd'] }];
  const g = getConstrainedGeometry({ type: 'horizontal', joints: ['a', 'b'] }, shapes);
  ok(JSON.stringify([[...g.joints], [...g.shapes]]) === JSON.stringify([['a', 'b'], ['L']]), 'B: an H names its joints and its line (getConstrainedGeometry reads geometry)');
  const gc = getConstrainedGeometry({ type: 'collinear', shapes: ['M'], joints: ['a', 'c', 'e'] }, shapes);
  ok(JSON.stringify([...gc.shapes]) === JSON.stringify(['M', 'L']), 'B: a collinear names its lines first, then the shapes of its points');
  // justAdded: the joint-pair types find the one just added by "names every joint", a collinear takes the newest
  ok(constraintType('horizontal').justAdded({ joints: ['a', 'b', 'c'] }, { joints: ['b', 'a'] }) && !constraintType('horizontal').same({ joints: ['a', 'b', 'c'] }, { joints: ['b', 'a'] }), 'B: H justAdded (a subset) is not its duplicate test (the same set)');
  ok(constraintType('collinear').justAdded({ joints: ['a', 'b', 'c'] }, { shapes: ['L', 'M'] }) === true && constraintType('perpendicular').justAdded === undefined, 'B: a collinear takes the newest; a perpendicular uses its duplicate test');
  // prepare refusing: a collinear of an H line and a V line is refused with the over-constrained notice, nothing added
  const s2 = { joints: new Map([['a', { x: 0, y: 0 }], ['b', { x: 10, y: 0 }], ['c', { x: 20, y: 0 }], ['d', { x: 20, y: 10 }]]), shapes: [{ id: 'L', type: 'line', joints: ['a', 'b'] }, { id: 'M', type: 'line', joints: ['c', 'd'] }], constraints: [] };
  ok(constraintType('collinear').prepare(s2, { shapes: ['L', 'M'] }) === 'perpendicular axis-aligned lines (H vs V)', 'B: the collinear prepare refuses a level and a plumb line');
  ok(ConstraintManager.createConstraint(s2, 'collinear', { shapes: ['L', 'M'] }, { autoSolve: false }) === null && s2.constraints.length === 0, 'B: the ConstraintManager refuses it (nothing added)');
  // quarterTurn: a quarter turn swaps H and V (transform.js applyGroupTransform)
  const h = { type: 'horizontal', joints: ['a', 'b'] }, v = { type: 'vertical', joints: ['c', 'd'] };
  applyGroupTransform({ joints: new Map(), shapes: [], constraints: [h, v] }, { shapeIds: [], swaps: [h, v], scales: [], references: [], removes: [] }, { pivot: { x: 0, y: 0 }, angle: Math.PI / 2, scale: 1 });
  ok(h.type === 'vertical' && v.type === 'horizontal', 'B: a quarter turn swaps H and V (applyGroupTransform reads quarterTurn)');
  // lineEnds: each piece of a broken line takes the H (break.js transferOrientationConstraints); a perpendicular is not a line's own
  const s3 = { constraints: [{ type: 'horizontal', joints: ['a', 'b'] }, { type: 'perpendicular', shapes: ['L', 'M'] }] };
  transferOrientationConstraints(s3, ['a', 'b'], [['a', 'm'], ['m', 'b']]);
  ok(JSON.stringify(s3.constraints.map((c) => c.joints || c.shapes)) === JSON.stringify([['a', 'm'], ['L', 'M'], ['m', 'b']]), 'B: a break puts the H on each piece (reads lineEnds)');
  // jointsArePoints: the Design panel row names a coincident's two points; an H on the same pair names its line
  const label = (q) => (q.joint ? 'P' + q.joint : 'S' + q.shape);
  ok(constraintGeometryText({ type: 'coincident', joints: ['a', 'b'] }, shapes, label) === 'Pa – Pb' && constraintGeometryText({ type: 'horizontal', joints: ['a', 'b'] }, shapes, label) === 'SL',
    'B: the panel row names a coincident\'s points (geometry-labels reads jointsArePoints), an H its line');
}

// TASK 1060: the facets of batch 2c, read by their consumers
{
  const J = (o) => new Map(Object.entries(o).map(([k, [x, y]]) => [k, { x, y }]));
  // prepare: a tangent of two circles locks its side (one inside the other: internal); a line + circle keeps none
  const sc = { joints: J({ c1: [0, 0], r1: [10, 0], c2: [2, 0], r2: [5, 0] }), shapes: [{ id: 'C1', type: 'circle', joints: ['c1', 'r1'] }, { id: 'C2', type: 'circle', joints: ['c2', 'r2'] }], constraints: [] };
  const p1 = { shapes: ['C1', 'C2'] };
  ok(constraintType('tangent').prepare(sc, p1) === null && p1.branch === 'internal', 'B: the tangent prepare locks its branch (internal), refusing nothing');
  ConstraintManager.createConstraint(sc, 'tangent', { shapes: ['C1', 'C2'] }, { autoSolve: false });
  ok(sc.constraints.length === 1 && sc.constraints[0].branch === 'internal', 'B: the ConstraintManager stores the locked branch (reads prepare)');
  // curveRefusal: a point on a Bezier is refused with the reason (ConstraintManager.pointOnCurveRefusal reads it); a midpoint names no such row
  const sb = { joints: J({ b0: [0, 0], b1: [10, 0] }), shapes: [{ id: 'bz', type: 'bezier', joints: ['b0', 'b1'], controls: [{ x: 3, y: 4 }, { x: 7, y: 4 }] }], constraints: [] };
  ok(typeof ConstraintManager.pointOnCurveRefusal(sb, 'pointOnLine', { joint: 'p', shape: 'bz' }) === 'string' && ConstraintManager.pointOnCurveRefusal(sb, 'midpoint', { joint: 'p', shape: 'bz' }) === null,
    'B: pointOnCurveRefusal reads the declared curveRefusal');
  // operandParams: the engine assembles a point on a circle (|P - C| - r) and an equal of two circles (r1 - r2) through them
  const so = { joints: J({ c: [0, 0], r: [5, 0], p: [0, 7], d: [20, 0], e: [23, 0] }), constraints: [],
    shapes: [{ id: 'C', type: 'circle', joints: ['c', 'r'] }, { id: 'D', type: 'circle', joints: ['d', 'e'] }] };
  const res = (cs) => { const s = createNewtonSolver(so.joints, cs, so.shapes, { maxIter: 1 }); return Array.from(s._assemble(s._pack()).r).map((v) => +v.toFixed(9)); };
  ok(JSON.stringify(res([{ type: 'pointOnLine', joint: 'p', shape: 'C' }])) === '[2]' && JSON.stringify(res([{ type: 'equal', shapes: ['C', 'D'] }])) === '[2]', 'B: the engine reads solver.operandParams (a point on a circle, an equal of circles)');
  // onCurve / pointOnPair: Break's held points, the open-end rule's and the panel row's forms
  const sh = { joints: J({ a: [0, 0], b: [10, 0], m: [5, 0], q: [3, 0] }), shapes: [{ id: 'L', type: 'line', joints: ['a', 'b'] }],
    constraints: [{ type: 'midpoint', joints: ['a', 'b', 'm'] }, { type: 'pointOnLine', joint: 'q', shape: 'L' }] };
  ok(JSON.stringify(heldJointsOn(sh, sh.shapes[0]).map((h) => h.joint)) === '["m","q"]', 'B: curve-cuts heldJointsOn reads pointOnPair and onCurve');
  const lbl = (q) => (q.joint ? 'P' + q.joint : 'S' + q.shape);
  ok(constraintGeometryText(sh.constraints[0], sh.shapes, lbl) === 'Pm on SL' && constraintGeometryText(sh.constraints[1], sh.shapes, lbl) === 'Pq on SL'
    && JSON.stringify([...constraintTargets(sh.constraints[0], sh.shapes).shapes]) === '["L"]', 'B: the panel row reads pointOnPair and onCurve');
  ok(constraintGeometryText({ type: 'equal', shapes: ['L', 'L'] }, sh.shapes, lbl) === 'SL' && constraintGeometryText({ type: 'equal', joints: ['a', 'b', 'a', 'm'] }, sh.shapes, lbl) === 'SL = Pa – Pm', 'B: the panel row joins an equal\'s operands with its rowJoin');
  // pointOnPair: a midpoint goes when its line is deleted (its ends stay: two other lines use them)
  const sd = { joints: J({ a: [0, 0], b: [10, 0], m: [5, 0], x: [10, 9], y: [0, 9] }), constraints: [{ type: 'midpoint', joints: ['a', 'b', 'm'] }],
    shapes: [{ id: 'L', type: 'line', joints: ['a', 'b'] }, { id: 'K', type: 'line', joints: ['b', 'x'] }, { id: 'Z', type: 'line', joints: ['a', 'y'] }] };
  removeGeometry(sd, ['L'], []);
  ok(sd.joints.has('a') && sd.joints.has('b') && !sd.constraints.some((c) => c.type === 'midpoint'), 'B: delete-manager reads pointOnPair (the midpoint goes with its line, its ends stay)');
  // followSplit: a broken line's point past the break follows the new piece
  const sl = { joints: J({ a: [0, 0], b: [10, 0], q: [8, 0] }), shapes: [{ id: 'L', type: 'line', joints: ['a', 'b'] }], constraints: [{ type: 'pointOnLine', joint: 'q', shape: 'L' }], genJ: () => 'n1' };
  const br = breakShape(sl, 'L', 0.5);
  ok(br && sl.constraints[0].shape === br.newShapeId, 'B: break.js reads followSplit (a point-on-line follows the piece it lies on)');
  // halvesSweep + followSplit on an ARC split: the arc's midpoint goes, a point on the new piece and a tangent whose line meets it follow it
  const r10 = (deg) => [10 * Math.cos(deg * Math.PI / 180), 10 * Math.sin(deg * Math.PI / 180)];
  let n = 0;
  const sa = { joints: J({ c: [0, 0], s: [10, 0], e: [0, 10], m: r10(45), q: r10(80), l0: [10, 10] }), constraints: [], genJ: () => 'nj' + (++n),
    shapes: [{ id: 'A', type: 'arc', joints: ['c', 's', 'e'], sweep: true }, { id: 'T', type: 'line', joints: ['l0', 'e'] }] };
  sa.constraints.push({ type: 'midpoint', joint: 'm', shape: 'A' }, { type: 'pointOnLine', joint: 'q', shape: 'A' }, { type: 'tangent', line: 'T', circle: 'A' });
  const ba = breakShape(sa, 'A', 0.5);
  ok(ba && !sa.constraints.some((c) => c.type === 'midpoint') && sa.constraints.find((c) => c.type === 'pointOnLine').shape === ba.newShapeId
    && sa.constraints.find((c) => c.type === 'tangent').circle === ba.newShapeId, 'B: an arc split reads halvesSweep (its midpoint goes) and followSplit (the point and the tangent follow the piece)');
  // ownArcOf: an arc's own structural equal (break / trim make it again per piece)
  const se = { constraints: [{ type: 'equal', joints: ['c', 's', 'c', 'e'] }, { type: 'equal', joints: ['c', 's', 'd', 'e'] }, { type: 'distance', joints: ['c', 's', 'c', 'e'] }] };
  ok(arcOwnEquals(se, 'c', ['s', 'e']).length === 1 && arcOwnEquals(se, 'c', ['s', 'e'])[0] === se.constraints[0], 'B: arcOwnEquals reads ownArcOf');
  // measuresJoints / filletLegHold: the entries the fillet and the delete read
  ok(constraintType('equal').measuresJoints({ joints: ['a', 'b', 'c', 'd'] }) && !constraintType('equal').measuresJoints({ shapes: ['L', 'M'] }) && constraintType('pointOnLine').filletLegHold === true,
    'B: measuresJoints (a joints-form equal) and filletLegHold (a point-on-line)');
}

// TASK 1062: the facets of batch 2d, read by their consumers
{
  const J = (o) => new Map(Object.entries(o).map(([k, [x, y]]) => [k, { x, y }]));
  const notices = [];
  setConstraintNotifier((m, t) => notices.push([m, t]));
  // impossible + pickRefusal: the same point twice is an invalid PICK ("Symmetric rejected - ..."); fixed points not mirrored a conflict (the notice)
  const sp = { joints: J({ a: [0, -10], b: [0, 10], p: [5, 1], q: [-7, 1] }), shapes: [{ id: 'L', type: 'line', joints: ['a', 'b'] }], constraints: [] };
  ok(ConstraintManager.createConstraint(sp, 'symmetric', { joints: ['p', 'p'], line: 'L' }, { autoSolve: false }) === null && sp.constraints.length === 0
    && notices.length === 1 && notices[0][1] === 'error' && /^Symmetric rejected .* the two entities are the same point$/.test(notices[0][0]), 'B: an invalid symmetric pick is told as such (reads impossible + pickRefusal)');
  const sf = { joints: new Map([['a', { x: 0, y: -10, fixed: true }], ['b', { x: 0, y: 10, fixed: true }], ['p', { x: 5, y: 1, fixed: true }], ['q', { x: -7, y: 1, fixed: true }]]),
    shapes: [{ id: 'L', type: 'line', joints: ['a', 'b'] }], constraints: [] };
  notices.length = 0;
  ok(ConstraintManager.createConstraint(sf, 'symmetric', { joints: ['p', 'q'], line: 'L' }, { autoSolve: false }) === null && notices.length === 1 && notices[0][1] === 'overconstrained',
    'B: fixed points not mirrored are a conflict (the over-constrained notice)');
  // refuseRedundant: a symmetric of the two circles' centres, once the circles are symmetric, is refused (the engine's rank test)
  const engine = createEngine(null); engine.init();
  const se = createSketchState(engine, { x: 0, y: 0, w: 200, h: 200 });
  for (const [id, x, y] of [['a', 0, -20], ['b', 0, 20], ['c1', 8, 2], ['c2', -8, 2]]) se.joints.set(id, { x, y });
  se.shapes.push({ id: 'L', type: 'line', joints: ['a', 'b'] }, { id: 'C1', type: 'circle', joints: ['c1'], radius: 3 }, { id: 'C2', type: 'circle', joints: ['c2'], radius: 3 });
  const quiet = (f) => { const l = console.log, w = console.warn; console.log = () => {}; console.warn = () => {}; try { return f(); } finally { console.log = l; console.warn = w; } };
  ok(!!quiet(() => ConstraintManager.createConstraint(se, 'symmetric', { shapes: ['C1', 'C2'], line: 'L' })), 'B: the circles made symmetric');
  notices.length = 0;
  ok(quiet(() => ConstraintManager.createConstraint(se, 'symmetric', { joints: ['c1', 'c2'], line: 'L' })) === null && se.constraints.length === 1 && notices.some((n) => n[1] === 'overconstrained'),
    'B: a symmetric the sketch already determines is refused (reads refuseRedundant)');
  setConstraintNotifier(null);
  // solver.ownOperands: the engine assembles a points form (2 rows), a circles form (3), an unresolved one (0) through it
  const asm = (cs) => { const s = createNewtonSolver(sp.joints, cs, [...sp.shapes, { id: 'K1', type: 'circle', joints: ['p'], radius: 2 }, { id: 'K2', type: 'circle', joints: ['q'], radius: 3 }], { maxIter: 1 }); return s._assemble(s._pack()); };
  ok(asm([{ type: 'symmetric', joints: ['p', 'q'], line: 'L' }]).m === 2 && asm([{ type: 'symmetric', shapes: ['K1', 'K2'], line: 'L' }]).m === 3 && asm([{ type: 'symmetric', joints: ['p', 'q'], line: 'nope' }]).m === 0,
    'B: the engine reads solver.ownOperands (points 2 rows, circles 3, unresolved 0)');
  // solver.dragHolds: the symmetry line held in a drag; reads: what creation placement reads (its line a reference)
  ok(JSON.stringify(Definitions.symmetric.dragHolds({ type: 'symmetric', joints: ['p', 'q'], line: 'L' }, sp.shapes)) === '{"line":"L","joints":["a","b"]}', 'B: dragHolds names the symmetry line and its joints');
  const ops = constraintOperands(sp, { type: 'symmetric', joints: ['p', 'q'], line: 'L' });
  ok(JSON.stringify([[...ops.joints], [...ops.circles], [...ops.references]]) === '[["p","q"],[],["a","b"]]', 'B: constraintOperands reads the entry (the mirrored points; the symmetry line a reference)');
  // aboutLine: the panel row; the glyph's entities
  const lbl = (q) => (q.joint ? 'P' + q.joint : 'S' + q.shape);
  ok(constraintGeometryText({ type: 'symmetric', joints: ['p', 'q'], line: 'L' }, sp.shapes, lbl) === 'Pp – Pq about SL', 'B: the panel row reads aboutLine');
  ok(JSON.stringify(SYMMETRIC_TYPE.glyph.entities({ type: 'symmetric', joints: ['p', 'q'], line: 'L' }, sp.shapes)) === '{"points":["p","q"],"line":["a","b"]}'
    && JSON.stringify(SYMMETRIC_TYPE.glyph.entities({ type: 'symmetric', shapes: ['K1', 'K2'], line: 'L' }, [...sp.shapes, { id: 'K1', type: 'circle', joints: ['p'], radius: 2 }, { id: 'K2', type: 'circle', joints: ['q'], radius: 3 }])) === '{"shapes":["K1","K2"]}',
    "B: the 'eachEntity' glyph's entities (points beside the line, shapes)");
  // trimEnds, afterDelete: who declares them, the delete's rules each once in the index's order (the patterns' first: it may remove copies)
  ok(JSON.stringify(Object.keys(registryFacet('trimEnds'))) === '["symmetric"]', 'B: only the symmetric declares trimEnds');
  const rules = [...new Set(Object.values(registryFacet('afterDelete')))];
  ok(rules.length === 2 && rules[0] === patternsAfterDelete && rules[1] === offsetsAfterDelete && CIRCULAR_PATTERN_TYPE.afterDelete === RECTANGULAR_PATTERN_TYPE.afterDelete, 'B: afterDelete: the patterns\' one rule, then the offset\'s');
  // deleteInPlace: Delete on an offset's label keeps the relation with a free distance; dissolvesOnDetach: a split of its chain dissolves it
  const so = { joints: J({ a: [0, 0], b: [10, 0], c: [10, 10], a2: [0, 2], b2: [8, 2], c2: [8, 10] }), constraints: [], parameters: [],
    shapes: [{ id: 'A', type: 'line', joints: ['a', 'b'] }, { id: 'B', type: 'line', joints: ['b', 'c'] }, { id: 'A2', type: 'line', joints: ['a2', 'b2'] }, { id: 'B2', type: 'line', joints: ['b2', 'c2'] }] };
  so.constraints.push(OFFSET_TYPE.record({ shapes: ['A', 'A2', 'B', 'B2'], sides: [1, 1], joins: ['corner'], value: 2 }));
  ok(deleteConstraints(so, [so.constraints[0]]) === 1 && so.constraints.length === 1 && so.constraints[0].dimensioned === false, 'B: delete-manager reads deleteInPlace (the offset\'s label: a free distance)');
  const d = detachFromSharedPoint(so, 'b', 'A');
  ok(d.ok && d.dissolved.length === 1 && d.dissolved[0].type === 'offset' && so.constraints.length === 0, 'B: shared-point reads dissolvesOnDetach (the offset whose chain the split separates goes)');
  ok(CIRCULAR_PATTERN_TYPE.dissolvesOnDetach({ sources: { shapes: ['S'] } }, 'S') === true && CIRCULAR_PATTERN_TYPE.dissolvesOnDetach({ sources: { shapes: ['S'] } }, 'X') === false, 'B: a pattern dissolves when its source curve is detached');
}

// TASK 1063: the dimension family's facets, read by their consumers
{
  // the ONE accessor of the dimension group (the entry's facet), and the import rule that keeps it possible: no ENTRY module imports
  // #core/parameters.js (it reads the registry: registry -> offset -> parameters -> registry was a cycle, 'Cannot access OFFSET_TYPE before
  // initialization'); the entries name with the leaf #core/dimension-names.js, the Offset box's text lives in #core/offset-text.js
  ok(dimensionOf({ type: 'angle' }) === ANGLE_TYPE.dimension && dimensionOf({ type: 'distance' }) === DISTANCE_TYPE.dimension && dimensionOf({ type: 'offset' }) === OFFSET_TYPE.dimension
    && dimensionOf({ type: 'parallel' }) === null && dimensionOf({ type: 'constructor' }) === null && dimensionOf(null) === null && dimensionOf(5) === null, 'B: dimensionOf(c) = the entry\'s dimension group (none: null)');
  const importsOf = (rel) => [...fs.readFileSync(path.join(ROOT, rel), 'utf8').matchAll(/^\s*(?:import|export)\b[^'";]*?from\s+['"]([^'"]+)['"]/gm)].map((m) => m[1]);
  for (const rel of ['packages/core/offset.js', 'packages/core/pattern.js', 'packages/core/distance.js', 'packages/core/angle.js', 'packages/core/dimension-names.js'])
    ok(!importsOf(rel).some((f) => /(^|\/)parameters\.js$/.test(f)), `B: ${rel} does not import #core/parameters.js (the import cycle through the registry)`);
  const t0 = { type: 'distance', joints: ['a', 'b'] };
  ok(TRANSFORM_EFFECT.distanceHV === DISTANCE_TYPE.transformRows.distanceHV && effectKey({ ...t0, dimMode: 'vertical' }) === 'distanceHV' && effectKey(t0) === 'distance', 'B: an H / V distance takes its own transform row (transformRows, transformKey)');
  ok(ConstraintManager.validateParams('distance', { joints: ['a', 'b'] }) && ConstraintManager.validateParams('distance', { joints: ['p', 'a', 'b'] }) && ConstraintManager.validateParams('distance', { shape: 'C', isRadius: true })
    && ConstraintManager.validateParams('distance', { shapes: ['L', 'M'] }) && !ConstraintManager.validateParams('distance', { joints: ['a'] }), 'B: distance params test (a pair, a point-line, a radius, two lines)');
  ok(ConstraintManager.validateParams('angle', { shapes: ['L', 'M'], value: 30 }) && !ConstraintManager.validateParams('angle', { shapes: ['L', 'M'] }), 'B: angle params test (two lines and a value)');
  // same's null ends the search: a distance on the same pair in another mode stops it before a later exact duplicate (as before task 1063)
  const dup = [{ type: 'distance', joints: ['a', 'b'], dimMode: 'horizontal' }, { type: 'distance', joints: ['a', 'b'] }];
  ok(hasConstraint(dup, 'distance', { joints: ['b', 'a'] }) === false && hasConstraint(dup.slice(1), 'distance', { joints: ['b', 'a'] }) === true, 'B: hasConstraint stops at a null of same (another mode on the same joints)');
  ok(hasConstraint([{ type: 'distance', shape: 'C', isRadius: true, isDriven: true }], 'distance', { shape: 'C', isRadius: true }) === false
    && hasConstraint([{ type: 'distance', shape: 'C', isRadius: true }], 'distance', { shape: 'C', isRadius: true, isDriven: true }) === false
    && hasConstraint([{ type: 'distance', shape: 'C', isRadius: true }], 'distance', { shape: 'C', isRadius: true }) === true
    && hasConstraint([{ type: 'distance', shape: 'C', isRadius: true, isDriven: true }, { type: 'distance', shape: 'C', isRadius: true }], 'distance', { shape: 'C', isRadius: true }) === true,
    'B: a reference radius never blocks a new driving one (TASK 1067: a record duplicates a new one only when both drive or both are references; the search goes on past the reference)');
  // the dimension group: isDimension (an offset whose distance is free is none), the kind / unit, the value rules
  ok(isDimension({ type: 'distance' }) && isDimension({ type: 'angle' }) && isDimension({ type: 'offset' }) && !isDimension({ type: 'offset', dimensioned: false }) && !isDimension({ type: 'parallel' }) && !isDimension(null), 'B: isDimension reads dimension (+ when)');
  ok(dimensionKind({ type: 'angle' }) === 'angle' && dimensionKind({ type: 'distance' }) === 'length' && dimensionKind({ type: 'offset' }) === 'length' && dimensionKind({ type: 'parallel' }) === 'length'
    && dimensionUnit({ type: 'angle' }, 'in') === 'deg' && dimensionUnit({ type: 'distance' }, 'in') === 'in', 'B: the kind and the unit read dimension.kind');
  ok(dimensionValueRefusal({ type: 'distance' }, 0) === SIZE_REFUSAL && dimensionValueRefusal({ type: 'distance' }, '2') === null && dimensionValueRefusal({ type: 'angle' }, 0) === 'an angle must be more than 0 degrees'
    && dimensionValueRefusal({ type: 'angle' }, 361) === 'an angle must be at most 360 degrees' && /cannot be 0/.test(dimensionValueRefusal({ type: 'offset' }, 0)) && dimensionValueRefusal({ type: 'offset' }, -3) === null
    && dimensionValueRefusal({ type: 'parallel' }, 0) === null, 'B: dimensionValueRefusal reads dimension.valueRefusal (a length, an angle, an offset)');
  // measured: measureDimension (a reference's value; none for parallel lines)
  const J = new Map([['a', { x: 0, y: 0 }], ['b', { x: 30, y: 40 }], ['c', { x: 0, y: 10 }], ['d', { x: 10, y: 10 }]]);
  const S = [{ id: 'L', type: 'line', joints: ['a', 'b'] }, { id: 'M', type: 'line', joints: ['c', 'd'] }, { id: 'C', type: 'circle', joints: ['a'], radius: 4 }];
  ok(measureDimension({ type: 'distance', joints: ['a', 'b'] }, J, S) === 50 && measureDimension({ type: 'distance', joints: ['a', 'b'], dimMode: 'horizontal' }, J, S) === 30
    && measureDimension({ type: 'distance', shape: 'C', isRadius: true, isDiameter: true }, J, S) === 8 && measureDimension({ type: 'offset' }, J, S) === null && measureDimension({ type: 'parallel' }, J, S) === null, 'B: measureDimension reads dimension.measured');
  ok(measureDimension({ type: 'angle', shapes: ['M', 'L'] }, J, S) !== null && measureDimension({ type: 'angle', shapes: ['L', 'L'] }, J, S) === null, 'B: an angle measures its sector; parallel lines give none');
  // the engine's zero row: a radius distance on a missing shape is one zero row
  { const eng = createNewtonSolver(new Map([['a', { x: 0, y: 0 }]]), [{ type: 'distance', shape: 'GONE', isRadius: true, value: 3 }], [], { maxIter: 1 }); const a = eng._assemble(eng._pack());
    ok(a.m === 1 && Array.from(a.r).every((v) => v === 0), 'B: engine reads solver.zeroRow (a radius with nothing to measure: one zero row)'); }
  // the ConstraintManager reads heldBy (a 2nd driving distance on a pair comes in as a reference) and the angle's prepare (the CCW pair order);
  // the seams read driven (isDimensionDetermined) and measured (toggleDriving takes the value and the sector)
  const eng = createEngine(null); eng.init();
  const st = createSketchState(eng, { x: 0, y: 0, w: 200, h: 200 });
  setConstraintNotifier(() => {});
  st.joints.set('a', { x: 0, y: 0, fixed: true }); st.joints.set('b', { x: 30, y: 0 }); st.joints.set('c', { x: 0, y: 0, fixed: true }); st.joints.set('d', { x: 0, y: 20, fixed: true });
  st.shapes.push({ id: 'L', type: 'line', joints: ['a', 'b'] }, { id: 'M', type: 'line', joints: ['c', 'd'] });
  const d1 = ConstraintManager.createConstraint(st, 'distance', { joints: ['a', 'b'], value: 30 }, { source: 'toolbar', quietReference: true });
  ok(d1 && !d1.isDriven && DISTANCE_TYPE.dimension.heldBy(st, { joints: ['b', 'a'] }) === d1 && DISTANCE_TYPE.dimension.heldBy(st, { joints: ['b', 'a'], dimMode: 'vertical' }) === null, 'B: heldBy: a driving distance holds its pair (in its own mode; TASK 1067: it returns that dimension, or null)');
  const ang = ConstraintManager.createConstraint(st, 'angle', { shapes: ['M', 'L'], value: 90 }, { source: 'toolbar', quietReference: true });
  ok(ang && JSON.stringify(ang.shapes) === JSON.stringify(['L', 'M']), "B: the angle's prepare stores the pair counter-clockwise");
  ok(isDimensionDetermined(st, { type: 'offset' }) === false && isDimensionDetermined(st, { type: 'parallel', shapes: ['L', 'M'] }) === false, 'B: isDimensionDetermined reads dimension.driven (an offset, a constraint: never)');
  const tg = toggleDriving(st, ang);
  ok(!tg.refused && ang.isDriven === true, 'B: the Driving toggle makes the angle a reference');
  ang.value = 12; delete ang.sector;
  const back = toggleDriving(st, ang);
  ok(back.nowDriving === true && Math.abs(ang.value - 90) < 1e-9 && !!ang.sector, 'B: made Driving again it takes the measured value and sector (dimension.measured)');
  // a distance's quarter turn swaps its mode in place (quarterTurn: a function); an angle keeps (no quarterTurn)
  const hv = { type: 'distance', joints: ['p', 'q'], dimMode: 'horizontal', value: 5, dimSign: 1, dimSignMode: 'horizontal' };
  DISTANCE_TYPE.quarterTurn(hv);
  ok(hv.dimMode === 'vertical' && hv.dimSign === undefined && hv.dimSignMode === undefined && ANGLE_TYPE.quarterTurn === undefined, "B: a distance's quarterTurn swaps its mode in place");
}

// TASK 1065 (batch 2e, part 2): the label facets, the segment, the measure, the sizes a driving distance sets, the offset's geometry refusal
{
  ok(labelOf({ type: 'distance' }) === DISTANCE_TYPE.dimension.label && DISTANCE_TYPE.dimension.label.frame === 'linear' && DISTANCE_TYPE.dimension.label.defaultPlacement === true
    && DISTANCE_TYPE.dimension.label.pairMode === true && ANGLE_TYPE.dimension.label.frame === 'angular' && OFFSET_TYPE.dimension.label.frame === 'linear'
    && OFFSET_TYPE.dimension.label.ends === offsetDimensionEnds && labelOf({ type: 'parallel' }) === null && labelOf(null) === null, 'B: labelOf reads dimension.label (a distance, an angle, an offset with its own ends; no label: none)');
  ok(OFFSET_TYPE.dimension.geometryRefusal === offsetValueRefusal && DISTANCE_TYPE.dimension.geometryRefusal === undefined && DISTANCE_TYPE.dimension.setsSize === true
    && OFFSET_TYPE.dimension.setsSize === undefined && ANGLE_TYPE.dimension.setsSize === undefined, "B: the offset's geometry refusal; only a distance sets sizes");
  const J = new Map([['a', { x: 0, y: 0 }], ['b', { x: 40, y: 0 }], ['c', { x: 0, y: 30 }], ['d', { x: 40, y: 30 }], ['p', { x: 20, y: 10 }]]);
  const S = [{ id: 'L', type: 'line', joints: ['a', 'b'] }, { id: 'R', type: 'line', joints: ['c', 'd'] }, { id: 'D', type: 'line', joints: ['a', 'd'] }];
  const pair = { type: 'distance', joints: ['a', 'b'] }, pl = { type: 'distance', joints: ['p', 'c', 'd'] }, ang = { type: 'angle', shapes: ['L', 'D'] };
  const off = { type: 'offset', shapes: ['L', 'R'], value: 30 };
  ok(JSON.stringify(resolveDimEndpoints(off, J, S)) === JSON.stringify(offsetDimensionEnds(off, J, S)), "B: an offset's label ends are its own (label.ends)");
  const pk = { ...pair }, ak = { ...ang }, xk = { type: 'parallel', shapes: ['L', 'R'] };
  ok(projectDimLabel(pk, { x: 10, y: 5 }, J, S) && pk.offset === 5 && pk.labelSlide === -10 && projectDimLabel(ak, { x: 3, y: 4 }, J, S) && ak.offset === 5 && Math.abs(ak.labelAngle - Math.atan2(4, 3)) < 1e-12
    && projectDimLabel(xk, { x: 1, y: 1 }, J, S) === false, 'B: projectDimLabel reads label.frame (linear, angular about the vertex; no label: nothing)');
  const st = { joints: J, shapes: S, constraints: [] };
  ok(defaultLabelPlacement({ ...pair }, st) !== null && defaultLabelPlacement({ ...off }, st) === null && defaultLabelPlacement({ ...ang }, st) === null, 'B: the default placement is for a type with label.defaultPlacement (a distance)');
  ok(JSON.stringify(DISTANCE_TYPE.segmentOf(pair)) === '{"ends":["a","b"]}' && JSON.stringify(DISTANCE_TYPE.segmentOf(pl)) === '{"ends":["c","d"],"point":"p"}'
    && DISTANCE_TYPE.segmentOf({ type: 'distance', shape: 'C', isRadius: true }) === null && DISTANCE_TYPE.segmentOf({ type: 'distance', shapes: ['L', 'R'] }) === null, "B: a distance's segmentOf (a pair; a point-to-line's line and point)");
  ok(constraintGeometryText(pl, S, labelGeometry(S)) === 'p – Line 2' && [...constraintTargets(pl, S).shapes].join() === 'R' && [...constraintTargets(pair, S).shapes].join() === 'L'
    && [...constraintTargets({ type: 'distance', joints: ['b', 'c'] }, S).shapes].join() === '', 'B: the panel row and targets read segmentOf (the point, then the line; a pair no one line holds binds no shape)');
  ok(DISTANCE_TYPE.measuresJoints(pair) && DISTANCE_TYPE.measuresJoints(pl) && !DISTANCE_TYPE.measuresJoints({ type: 'distance', shape: 'C', isRadius: true }), "B: a distance's joints measure (measuresJoints)");
  // the collapse rule: a driving distance on a line's ends exempts it; a reference one, or an offset record naming the same joints, does not
  const collapsed = (cs) => { const sz = { joints: new Map([...J].map(([k, v]) => [k, { ...v }])), shapes: S, constraints: cs }; const before = measureShapeSizes(sz); sz.joints.get('b').x = 0.0001; const r = findCollapsedShape(sz, before); return r ? r.id : null; };
  ok(collapsed([]) === 'L' && collapsed([{ ...pair, value: 40 }]) === null && collapsed([{ ...pair, value: 40, isDriven: true }]) === 'L' && collapsed([{ ...off, joints: ['a', 'b'] }]) === 'L', 'B: the collapse rule reads dimension.setsSize');
}

// TASK 1066 (2e part 3): the patterns' VALUES group, read by its consumers
{
  const CV = CIRCULAR_PATTERN_TYPE.values, RV = RECTANGULAR_PATTERN_TYPE.values;
  ok(JSON.stringify(Object.entries(registryFacet('values')).map(([k, x]) => [k, x.slots.map((s) => s.slot)])) === JSON.stringify([['circularPattern', ['quantity', 'angle']], ['rectangularPattern', ['quantity1', 'quantity2', 'distance1', 'distance2']]]), "B: the two patterns declare their values (Fusion's order)");
  const cp = { type: 'circularPattern', quantity: 4, angle: 90, symmetric: true }, rp = { type: 'rectangularPattern', quantity: [3, 2], distance: [20, 15], distanceType: 'total' };
  ok(valuesOf(cp) === CV && valuesOf(rp) === RV && valuesOf({ type: 'distance' }) === null && valuesOf({ type: 'nope' }) === null && valuesOf(null) === null, "B: valuesOf(c) = the entry's values group (none: null)");
  ok(patternValueSlots(cp) === CV.slots && patternValueSlots(rp) === RV.slots && patternValueSlots({ type: 'angle' }).length === 0 && patternSlot(rp, 'distance2') === RV.slots[3] && patternSlot({ type: 'angle' }, 'angle') === null, "B: pattern-values' slots are the entry's");
  ok(dimensionEntries([cp, rp, { type: 'parallel' }]).map((x) => x.slot).join() === 'quantity,angle,quantity1,quantity2,distance1,distance2' && entryKind({ c: rp, slot: 'distance1' }) === 'length' && entryKind({ c: cp, slot: 'angle' }) === 'angle', "B: the parameter model's entries are the declared slots");
  // the label: its text through the renderer's fmt, the slots its formula mark reads, its anchor
  const fmt = { angle: (x) => `${x}deg`, length: (x) => `${x}mm` };
  ok(CV.label.text(cp, { point: { x: 0, y: 0 } }, fmt) === '4 × 90deg sym' && JSON.stringify(CV.label.slots({})) === '["quantity","angle"]' && CV.label.anchor === 'beside'
    && RV.label.text(rp, { k: 1 }, fmt) === '2 × 15mm extent' && JSON.stringify(RV.label.slots({ k: 1 })) === '["quantity2","distance2"]' && RV.label.anchor === 'pastEnd', "B: the value labels' text, formula slots and anchors");
  ok(CV.title === 'Circular pattern' && RV.title === 'Rectangular pattern' && CV.undoLabel === 'circular pattern' && RV.undoLabel === 'rectangular pattern', 'B: the table title and the undo label (as before task 1066)');
  // the naming: the stored record keeps only its declared slots' names (so the leaf's nextDimensionName reads a record's `names` as its values'
  // names), namePatternValues = nameValueSlots with the entry's slots
  const rec = patternConstraintRecord({ type: 'rectangularPattern', sources: { shapes: ['L'], points: ['a', 'b'], shapeJoints: [[0, 1]] }, quantity: [2, 2], distance: [1, 1], instances: [],
    names: { quantity1: 'd4', angle: 'd90', junk: 'd91', distance2: '' }, expressions: { quantity: 'x', distance1: 'w' } });
  ok(JSON.stringify(rec.names) === '{"quantity1":"d4"}' && JSON.stringify(rec.expressions) === '{"distance1":"w"}', "B: the record keeps only its declared slots' names / formulas");
  ok(nextDimensionName([rec, { type: 'distance', name: 'd2' }]) === 'd5' && nextDimensionName([{ type: 'distance', name: 'd2' }]) === 'd3', "B: nextDimensionName counts a record's value names");
  ok(namePatternValues === namePatternValuesPV, "B: #core/parameters.js re-exports the values' naming of #core/pattern-values.js");
  const fresh = { type: 'circularPattern' }, given = namePatternValues([rec], fresh);
  ok(JSON.stringify(given) === '["d5","d6"]' && JSON.stringify(fresh.names) === '{"quantity":"d5","angle":"d6"}' && namePatternValues([], { type: 'distance' }).length === 0
    && JSON.stringify(nameValueSlots([], { type: 'x' }, [{ slot: 'a' }])) === '["d1"]', 'B: the naming names the declared slots in order (none for a type without values)');
  // the parameter table's title, through the real rows
  const st = { joints: new Map([['a', { x: 0, y: 0 }]]), shapes: [], constraints: [{ ...cp, names: { quantity: 'd1', angle: 'd2' } }], parameters: [] };
  ok(buildParameterRows(st).dimensions.map((d) => d.measures).join(' | ') === 'Circular pattern: quantity | Circular pattern: total angle', 'B: the table reads values.title and the slot labels');
  // the import rule: no ENTRY module imports a reader of the registry's values (pattern-values.js reads it), the naming leaf imports nothing
  const importsOf = (rel) => [...fs.readFileSync(path.join(ROOT, rel), 'utf8').matchAll(/^\s*(?:import|export)\b[^'";]*?from\s+['"]([^'"]+)['"]/gm)].map((m) => m[1]);
  for (const rel of ['packages/core/offset.js', 'packages/core/pattern.js', 'packages/core/distance.js', 'packages/core/angle.js'])
    ok(!importsOf(rel).some((f) => /(^|\/)pattern-values\.js$/.test(f)), `B: ${rel} does not import #core/pattern-values.js (it reads the registry)`);
  ok(importsOf('packages/core/dimension-names.js').length === 0, 'B: #core/dimension-names.js is a leaf (it imports nothing)');
}

// ------------------------------------------------------------------------------------------------ B TASK 1068 (batch 2f): the cross-type rules
{
  // the RELATIONS table: every row names two declared types (or the H / V pair), a form the pre-check reads, a reason
  const FORMS = ['samePair', 'lineAxes', 'acrossVia', 'sameSize'];
  for (const r of CONSTRAINT_RELATIONS) ok(constraintType(r.adding) && [].concat(r.existing).every(constraintType) && FORMS.includes(r.on) && (typeof r.reason === 'string' || typeof r.reason === 'function')
    && (r.on !== 'acrossVia' || constraintType(r.via)) && (r.on !== 'samePair' || ['joints', 'shapes'].includes(r.pair)) && Object.isFrozen(r), `B: relation row ${r.adding} vs ${[].concat(r.existing).join('/')} (${r.on})`);
  // the pre-check reads it: one scene per form, and a type's own impossible
  const J = (o) => new Map(Object.entries(o).map(([id, [x, y, fixed]]) => [id, { x, y, fixed: !!fixed }]));
  const sh = [{ id: 'L1', type: 'line', joints: ['a', 'b'] }, { id: 'L2', type: 'line', joints: ['c', 'd'] }, { id: 'C1', type: 'circle', joints: ['o', 'r'] }, { id: 'C2', type: 'circle', joints: ['p', 'q'] }];
  const st = (cs, fixed = []) => ({ joints: J({ a: [0, 0, fixed.includes('a')], b: [10, 0, fixed.includes('b')], c: [0, 5], d: [10, 5], o: [30, 0], r: [35, 0], p: [50, 0], q: [56, 0] }), shapes: sh, constraints: cs });
  const pre = (s, type, p) => ConstraintManager._mathPreCheck(s, type, p);
  ok(pre(st([{ type: 'vertical', joints: ['b', 'a'] }]), 'horizontal', { joints: ['a', 'b'] }) === 'conflicts with Vertical', 'B: samePair (H vs V, either order)');
  ok(pre(st([{ type: 'parallel', shapes: ['L2', 'L1'] }]), 'angle', { shapes: ['L1', 'L2'], value: 30 }) === 'conflicts with Parallel (angle must be 0° or 180°)'
    && pre(st([{ type: 'parallel', shapes: ['L2', 'L1'] }]), 'angle', { shapes: ['L1', 'L2'], value: 180 }) === null, "B: samePair's when (an angle vs a parallel)");
  ok(pre(st([{ type: 'horizontal', joints: ['a', 'b'] }, { type: 'vertical', joints: ['c', 'd'] }]), 'parallel', { shapes: ['L1', 'L2'] }) === 'one line is Horizontal, other is Vertical', 'B: lineAxes');
  ok(pre(st([{ type: 'parallel', shapes: ['L1', 'L2'] }, { type: 'horizontal', joints: ['c', 'd'] }]), 'vertical', { joints: ['a', 'b'] }) === 'parallel line is Horizontal', 'B: acrossVia');
  ok(pre(st([{ type: 'distance', shape: 'C1', isRadius: true, value: 5 }, { type: 'distance', shape: 'C2', isRadius: true, isDiameter: true, value: 12 }]), 'equal', { shapes: ['C1', 'C2'] }) === 'shapes have conflicting fixed dimensions (5.0 vs 6.0)', 'B: sameSize');
  ok(pre(st([{ type: 'vertical', joints: ['a', 'b'] }], ['a', 'b']), 'horizontal', { joints: ['a', 'b'] }) === 'conflicts with Vertical', 'B: the pre-check order: a samePair relation before the type\'s impossible');
  ok(pre(st([], ['a', 'b']), 'vertical', { joints: ['a', 'b'] }) === 'joints are fixed and not vertical' && pre(st([], ['a', 'b']), 'coincident', { joints: ['a', 'b'] }) === 'both joints are fixed at different positions'
    && pre(st([], ['a', 'b']), 'distance', { joints: ['a', 'b'], value: 11 }) === 'joints are fixed at distance 10.00', "B: the entries' impossible (H / V, coincident, distance)");
  ok(pre(st([{ type: 'distance', joints: ['a', 'c'], value: 3 }, { type: 'distance', joints: ['b', 'c'], value: 3 }]), 'distance', { joints: ['a', 'b'], value: 7 }) === 'triangle inequality violated (3.0 + 3.0 < 7.0)', "B: the distance's triangle rule");
  // the placement group: placementKey reads the entries
  const ps = { shapes: sh, joints: J({ a: [0, 0], b: [10, 0], c: [0, 5], d: [10, 5], o: [30, 0], r: [35, 0], p: [50, 0], q: [56, 0] }), constraints: [] };
  ok(placementKey(ps, 'parallel', { shapes: ['L1', 'L2'] }) === 'parallel' && placementKey(ps, 'equal', { shapes: ['C1', 'C2'] }) === 'equal-circle' && placementKey(ps, 'horizontal', { joints: ['a', 'b'] }) === 'horizontal-2pt'
    && placementKey(ps, 'distance', { joints: ['a', 'b'], value: 3, dimMode: 'vertical' }) === 'dim-vertical' && placementKey(ps, 'offset', { shapes: ['L1', 'L2'] }) === null && placementKey(ps, 'parallel', { shapes: ['L1', 'C1'] }) === null, "B: placementKey reads the entries' placement.key");
  ok(['horizontal', 'vertical'].every((t) => { const as = constraintType(t).placement.placeAs({ joints: ['a', 'b'] }, { lineOfPair: () => ({ id: 'L1' }) }); return as.type === 'parallel' && as.params.shapes[1] === 'L1'; }), 'B: an H / V of one line is placed as its axis parallel (task 1052)');
  // the fillet structure's one reader: both tangent forms, the line-arc form only (the drag guard's line legs), V's legs, the equal partner
  ok(JSON.stringify(filletTangent({ type: 'tangent', line: 'L', circle: 'F' }, 'F')) === '{"legs":["L"]}' && JSON.stringify(filletTangent({ type: 'tangent', shapes: ['F', 'A'] }, 'F')) === '{"legs":["A"]}'
    && filletTangent({ type: 'tangent', shapes: ['X', 'A'] }, 'F') === null, 'B: filletTangent reads both forms');
  ok(lineArcTangent({ type: 'tangent', shapes: ['F', 'A'] }) === null && JSON.stringify(lineArcTangent({ type: 'tangent', line: 'L', circle: 'F' })) === '{"line":"L","circle":"F"}', 'B: lineArcTangent reads the line-arc form only (the drag guard: the line legs of a fillet)');
  ok(JSON.stringify([...sharpLegs([{ type: 'pointOnLine', joint: 'V', shape: 'L' }, { type: 'pointOnLine', joint: 'W', shape: 'M' }], 'V')]) === '["L"]' && equalPartner({ type: 'equal', shapes: ['F', 'G'] }, 'G') === 'F', "B: V's legs, the equal partner");
}

// ------------------------------------------------------------------------------------------------ C no per-type branch left for a declared type
// Every reference to a declared type's constant or string in packages/ and apps/ (comments skipped), counted per file, must be one of these.
const KEEP = {
  // the entries themselves
  'packages/core/parallel.js': { parallel: 2, why: 'the entry (its type, its record)' },
  'packages/core/polygon.js': { polygon: 2, why: 'the entry (its type) and polygonConstraintRecord' },
  'packages/core/perpendicular.js': { perpendicular: 2, why: 'the entry (its type, its record)' },
  'packages/core/collinear.js': { collinear: 3, why: 'the entry (its type, its record: two forms)' },
  'packages/core/horizontal-vertical.js': { horizontal: 2, vertical: 2, parallel: 1, why: 'the two entries (each type, and the type a quarter turn makes it); TASK 1068: placeAs (on one line it is placed as that line\'s parallel to its axis)' },
  'packages/core/coincident.js': { coincident: 2, why: 'the entry (its type, its record)' },
  'packages/core/equal.js': { equal: 3, why: 'the entry (its type, its record: two forms)' },
  'packages/core/midpoint.js': { midpoint: 3, why: 'the entry (its type, its record: two forms)' },
  'packages/core/point-on-line.js': { pointOnLine: 2, why: 'the entry (its type, its record)' },
  'packages/core/tangent.js': { tangent: 3, why: 'the entry (its type, its record: two forms)' },
  // TASK 1062: the batch-2d types already had one module each: the entry sits in it, beside the module's own readers of its record
  'packages/core/symmetric.js': { symmetric: 6, why: 'the entry (its type, its record: two forms) and transferMirrorPairs (its trimEnds: a mirror pair -> the line form)' },
  'packages/core/offset.js': { offset: 8, why: "the entry (its type, its label: the type id) and the module's own record readers (offsetConstraintRecord, findUndimensionedOffsetPair, undimensionOffset, restoreOffsetDimension, offsetsAfterDelete, offsetRelations)" },
  'packages/core/pattern.js': { circularPattern: 20, rectangularPattern: 3, why: "the two entries (their types) and the pattern family's own math (a circular pattern has a centre, a rectangular one directions: its record, slots, transform, operands, rows, handles, delete rule), PATTERN_TYPES; TASK 1066: ownValues (a record's own values group: its record's names and its new values' naming; the undo labels moved into the entries' values)" },
  // cross-type rules and heuristics (phase 2f)
  'packages/core/constraint-manager.js': { perpendicular: 1, horizontal: 2, vertical: 2, coincident: 1,
    why: "the makers addHorizontal / addVertical / addPerpendicular / addHorizontalOrVertical; the coincidence relation: the math pre-check's fixed-by-a-coincident-chain walk (isEffectivelyFixed). TASK 1068: the pre-check's rules are the relations table and the entries' impossible" },
  // TASK 1068: the RELATIONS table (rules BETWEEN two types, read by the math pre-check): its rows name the two types of each rule
  'packages/core/constraint-relations.js': { parallel: 6, perpendicular: 4, horizontal: 10, vertical: 10, equal: 1, why: 'the RELATIONS table: each row names the type added and the type it is checked against' },
  'packages/core/constraint-status.js': { parallel: 1, perpendicular: 1, collinear: 1, horizontal: 5, vertical: 4, coincident: 3, equal: 1, midpoint: 1, pointOnLine: 2, tangent: 3, why: "the DOF heuristic's propagation rules (the line-orientation family, H / V axis locks, coincident clusters, point-on-line / midpoint / tangent / equal reductions; phase 2f: a dofRule facet, or retire it)" },
  'packages/core/creation-placement.js': { parallel: 1, perpendicular: 1, collinear: 1, horizontal: 1, vertical: 1, coincident: 3, midpoint: 4, pointOnLine: 3, symmetric: 1, why: "creation placement: PLACE, keyed by the fitted placement GROUP (its keys parallel, perpendicular, collinear, pointOnLine, midpoint, symmetric are group names, as the fitted WHO_MOVES table's: scripts/fusion-oracle/fit-placement-table.mjs), the hold classes (hv, centred, the coincident partners, the points a body carries; the coincidence relation). TASK 1068: placementKey, the H / V of one line placed as its axis parallel (task 1052) and the offset's / a radius's / a point-to-line's edit giver are the entries' placement group" },
  'packages/core/creation-placement-table.js': { parallel: 1, perpendicular: 1, collinear: 1, midpoint: 1, pointOnLine: 1, symmetric: 1, why: 'the placement table FITTED from the Fusion oracle (scripts/fusion-oracle/fit-placement-table.mjs writes it)' },
  // TASK 1066: the pattern's VALUES (the parameter table's titles, PATTERN_VALUES) read the entries' values group now
  // not the constraint type: a string compare that names something else
  'apps/shaper/src/cut-plan.js': { offset: 1, why: "not the constraint type: a tab hold's error kind 'offset' (task 787)" },
  // the coincidence RELATION (which joints are one point): topology readers of the stored coincidents, each reads it its own way (pairs or every
  // joint of a 3+ joint record): one cluster reader is a behaviour decision (phase 2f), not a facet of one constraint
  'packages/core/solver/engine.js': { coincident: 1, why: "the coincidence relation: the solver packs a coincident cluster as one unknown (_pack). TASK 1068: the drag guard of a fillet arc's tangent ends reads the fillet structure's one reader" },
  'packages/core/joints.js': { coincident: 1, why: 'the coincidence relation: getCoincidentJoints' },
  'packages/core/loop-finder.js': { coincident: 1, why: 'the coincidence relation: the loop finder joins coincident ends' },
  // TASK 1060: the FILLET structure (the records applyFillet MAKES: V held on each leg by a point-on-line, one tangent per leg, an equal between two
  // fillet arcs), read back by the fillet feature and its guards: a maker reading its own output, like the coincidence relation. TASK 1068: ONE
  // reader, #core/fillet-structure.js (its legs, its V's holds, its tangents in either form or the line-arc form only (the drag guard's line legs), its equal
  // arcs), read by the fillet, the lock rule, the drag guard and a split arc's V
  'packages/core/fillet-structure.js': { pointOnLine: 2, tangent: 2, equal: 1, why: "the FILLET structure's ONE reader: V's hold on a leg (a point-on-line), the fillet arc's tangents, the equal of two fillet arcs" },
  'packages/core/fillet.js': { coincident: 2, pointOnLine: 1, equal: 1, why: "the coincidence relation: the fillet's corner cluster and its internal coincidents; the FILLET structure's makers (V held on each leg, the equal of a second fillet); TASK 1068: its readers read #core/fillet-structure.js" },
  'packages/core/break.js': { collinear: 1, why: "maker: a broken line's two pieces are made collinear (TASK 1068: touchesFilletLeg reads #core/fillet-structure.js)" },
  'packages/core/shared-point.js': { coincident: 1, why: 'the coincidence relation: joinsAt, the coincidents that glue a spot' },
  'packages/core/close-path.js': { coincident: 3, why: 'the coincidence relation (its cluster index) and the maker (Close Path joins the ends with a coincident)' },
  'packages/ui/profile-fill.js': { coincident: 1, why: "the coincidence relation: the profile cache's hash of the coincident joints" },
  'packages/ui/snap-detection.js': { coincident: 1, why: "the coincidence relation: a snap's coincident cluster" },
  'packages/ui/input-handlers/selection-tools.js': { coincident: 1, horizontal: 1, vertical: 1, midpoint: 8, pointOnLine: 2, why: "the coincidence relation (a cluster's coincident glyphs shown on select), the drag's H / V and midpoint INFERENCE (it creates the constraint), the snap kind 'midpoint' (a snap, not the constraint), the drag's guide line (a DOF heuristic, phase 2f) and the Center Rectangle's centre handle (its maker's two point-on-lines)" },
  // makers (they name a type to CREATE it) and the TOOLS / inference (about a tool, not the stored constraint)
  'packages/core/shapes.js': { parallel: 4, polygon: 1, horizontal: 3, vertical: 2, perpendicular: 2, pointOnLine: 2, why: 'makers: the rectangles (the Center Rectangle\'s centre on its diagonals) and the polygon create these constraints' },
  'packages/core/slot.js': { parallel: 1, tangent: 8, pointOnLine: 5, midpoint: 1, why: 'maker: the slot recipes create these constraints' },
  'packages/core/templates.js': { parallel: 1, horizontal: 2, vertical: 2, coincident: 1, equal: 1, midpoint: 1, symmetric: 1, circularPattern: 3, rectangularPattern: 1, why: 'maker: the template recipe builder (d.parallel, d.h / d.v, d.coincident, d.equal, d.midpoint; TASK 1062: a symmetric pair, the patterns)' },
  'packages/core/mirror.js': { symmetric: 2, why: 'maker: Mirror ties each copy to its source by a symmetric (a point pair, a circle / arc pair)' },
  'packages/core/snap-constraints.js': { coincident: 4, pointOnLine: 3, midpoint: 6, why: "maker: a snap creates a coincident / a point-on-line / a midpoint (and its preview); the snap kind 'midpoint' (a snap, not the constraint)" },
  'packages/ui/sketch-canvas.js': { coincident: 2, why: 'maker: the design seed creates coincidents' },
  'packages/ui/design-info-panel.js': { parallel: 1, perpendicular: 1, collinear: 1, horizontal: 1, vertical: 1, coincident: 1, tangent: 1, pointOnLine: 1, equal: 1, midpoint: 1, why: "the panel's ORDER slot (GROUP_ORDER): its icon + label come from the entry (declaredMeta)" },
  'packages/ui/design-hints.js': { parallel: 1, perpendicular: 1, collinear: 1, coincident: 1, tangent: 1, equal: 1, midpoint: 1, symmetric: 1, offset: 1, circularPattern: 1, why: "the TOOLS' ribbon hints (RIBBON_HINTS, keyed by tool)" },
  'packages/ui/input-handlers/pattern-tool.js': { circularPattern: 9, rectangularPattern: 6, symmetric: 1, why: "the pattern TOOLS (their dialog: a circular pattern's centre step, a rectangular one's directions; the dialog's 'symmetric' option value, not the type)" },
  'packages/ui/hover-manager.js': { midpoint: 1, why: "the snap kind 'midpoint' (a snap, not the constraint)" },
  'packages/ui/input-manager.js': { midpoint: 5, why: "the snap kind 'midpoint' (a snap, not the constraint)" },
  'packages/ui/input-handlers/arc-tool.js': { pointOnLine: 1, why: "the Arc tool's snap creates a point-on-line" },
  'packages/ui/input-handlers/constraint-tools.js': { parallel: 1, perpendicular: 1, collinear: 1, horizontal: 4, vertical: 2, coincident: 1, equal: 2, midpoint: 2, pointOnLine: 2, tangent: 2, symmetric: 1, why: 'the constraint TOOLS (their picks create the constraint; the Coincident tool refuses a second point-on-line of the cluster on its curve)' },
  'packages/ui/input-handlers/line-tool.js': { parallel: 3, perpendicular: 2, horizontal: 2, vertical: 2, tangent: 3, midpoint: 3, why: "the Line tool's inference creates these constraints" },
  'packages/ui/svg-renderer.js': { parallel: 5, perpendicular: 2, collinear: 6, horizontal: 1, vertical: 1, coincident: 9, equal: 1, midpoint: 4, pointOnLine: 3, tangent: 5,
    why: "the TOOLS' previews, the snap preview icons, the constraint-tool list and the inference hint glyphs (tool / inference side); the coincidence relation (the closed-shape clusters, the origin's coincident points); the debug overlay's freedom direction (a DOF heuristic, phase 2f) (TASK 1065: an offset's dimension drawing reads its dimension.label; TASK 1066: a pattern's value labels read its values.label)" },
};
// TASK 1063 (batch 2e, part 1): the distance / angle references left, each with its reason. PART 2 (docs/CONSTRAINT-REGISTRY-1056.md section 10)
// moves the dimension facets these consumers still read per type: the label placement (dim-label), the renderer's dimension drawing, the
// Dimension tool's picks, the panel row's text, the relinks (delete, fillet), the size a driving distance sets (the collapse rule), the
// template's dimensions, the dimension edit handler.
const DIM2 = "the DIMENSION family's facets still read per type (2e part 2: label placement, drawing, the tool's picks, the panel row, relinks, the size a driving distance sets)";
const KEEP_1063 = {
  'packages/core/distance.js': { distance: 8, why: "the entry (its type, its record: three forms) and the one-driving-distance-per-edge rule reading the type's own records (heldBy); TASK 1068: its impossible (a second driving radius, a conflicting distance on the pair, the triangle rule) reading its own records" },
  'packages/core/constraint-relations.js': { distance: 1, angle: 5, why: "the RELATIONS table: an angle vs a parallel / perpendicular / its lines' H / V, an equal vs the driving distances" },
  'packages/core/angle.js': { angle: 4, why: "the entry (its type, its record), measureAngleDimension reading its own record and (TASK 1067) the one-driving-angle-per-pair-of-lines rule reading the type's own records (heldBy)" },
  'packages/core/angle-sector.js': { angle: 2, why: "the angle's sector module: reverseLineInAngleSectors and legacyAngleSector read the angle's own record" },
  'packages/core/constraint-status.js': { distance: 5, why: "the DOF heuristic's distance / radius reductions (phase 2f)" },
  'packages/core/creation-placement.js': { distance: 3, why: 'creation placement: the hold class (a radius dimension holds its circle) and the temporary radius distances of a giving-way solve (a maker); TASK 1068: placementKey (dim-* groups) and the edit givers are the entries\' placement group' },
  // TASK 1065 (2e part 2): the label frame / ends / default placement (dim-label, constraints.js), the renderer's dimension drawing, the panel row,
  // the delete / fillet relinks and the collapse rule read the entries now (dimension.label, segmentOf, measuresJoints, dimension.setsSize); left:
  'packages/core/fillet.js': { distance: 1, why: "maker: the fillet's radius dimension" },
  'packages/ui/svg-renderer.js': { distance: 1, why: "the debug overlay's radial-lock whisker: the anchor of a joint a distance / radius holds (a DOF heuristic, phase 2f with the dofRule)" },
  'packages/ui/input-handlers/dimension-tool.js': { distance: 11, angle: 2, why: `the Dimension TOOL: its picks create the dimension, and it reads its OWN making (the pending dimension's form while it is placed: a pair's length, a radius); TASK 1067: what it would make again is the type's dimension.heldBy, its two own "already has one" tests are gone` },
  'packages/ui/template-picker.js': { distance: 1, angle: 1, why: "the template PREVIEW: a second renderer of a template recipe's dimensions (templates.js makes distances and angles only), drawn by its own lane rule from the distance's own forms (a gap between two lines, a joint pair, a radius): one dimension drawing for both renderers is a visible change (2f / an owner ruling)" },
  'packages/core/templates.js': { distance: 4, why: `maker: the template recipe's dimensions and their label lanes (${DIM2})` },
  'packages/core/tool-ops.js': { distance: 5, angle: 1, why: "maker: the headless Dimension tool's picks create the dimension (and read whether a shape has one)" },
  'packages/core/slot.js': { distance: 1, why: "maker: the slot's typed width dimension" },
  'packages/ui/input-handlers/arc-tool.js': { distance: 2, why: "maker: the Arc tool's typed radius / chord" },
  'packages/ui/input-handlers/circle-tool.js': { distance: 1, why: "maker: the circle's typed size" },
  'packages/ui/input-handlers/line-tool.js': { distance: 1, why: "maker: the line's typed length" },
  'packages/ui/input-handlers/live-dimension-input.js': { distance: 1, why: "maker: the draw-time box's test distance" },
  'packages/ui/input-handlers/polygon-tool.js': { distance: 1, why: "maker: the polygon's typed size" },
  'packages/ui/input-handlers/rect-tool.js': { distance: 2, why: "maker: the rectangle's typed width / height" },
  'packages/ui/input-handlers/slot-tool.js': { distance: 2, why: "maker: the slot's typed size / width" },
  'packages/ui/sketch-canvas.js': { distance: 2, why: 'maker: the design seed creates distances' },
};
for (const [f, m] of Object.entries(KEEP_1063)) KEEP[f] = KEEP[f] ? { ...KEEP[f], ...m, why: `${KEEP[f].why}; TASK 1063: ${m.why}` } : m;
const KEYS = { parallel: 'PARALLEL', perpendicular: 'PERPENDICULAR', collinear: 'COLLINEAR', horizontal: 'HORIZONTAL', vertical: 'VERTICAL', coincident: 'COINCIDENT',
  equal: 'EQUAL', midpoint: 'MIDPOINT', pointOnLine: 'POINT_ON_LINE', tangent: 'TANGENT' };
const RE = Object.fromEntries(Object.entries(KEYS).map(([t, K]) => [t, new RegExp(`\\b(CONSTRAINT_TYPES|T|CT)\\.${K}\\b|type\\s*[!=]==?\\s*['"]${t}['"]|['"]${t}['"]\\s*[!=]==?|case ['"]${t}['"]|^\\s*['"]?${t}['"]?\\s*:|\\[\\s*CONSTRAINT_TYPES\\.${K}\\s*\\]`)]));
// TASK 1062: the batch-2d types: a keyed row only when its value is a table / a string (an `offset:` / `symmetric:` FIELD of a dimension or a pattern
// record is not the type), and a string compare on either side
for (const [t, K] of Object.entries({ symmetric: 'SYMMETRIC', offset: 'OFFSET', circularPattern: 'CIRCULAR_PATTERN', rectangularPattern: 'RECTANGULAR_PATTERN' })) {
  RE[t] = new RegExp(`\\b(CONSTRAINT_TYPES|T|CT)\\.${K}\\b|['"]${t}['"]\\s*[!=]==?|[!=]==?\\s*['"]${t}['"]|case ['"]${t}['"]|^\\s*['"]?${t}['"]?\\s*:\\s*[{'"]|\\[\\s*CONSTRAINT_TYPES\\.${K}\\s*\\]`);
}
// TASK 1063: distance and angle: a TYPE compare (`type` / `t` on its left, or a string compared with a `.type`), never a value KIND ('angle' is
// also a dimension's kind and a pattern value's: `kind === 'angle'`), and a keyed row only when its value is a table / a string
for (const [t, K] of Object.entries({ distance: 'DISTANCE', angle: 'ANGLE' })) {
  RE[t] = new RegExp(`\\b(CONSTRAINT_TYPES|T|CT)\\.${K}\\b|\\b(type|t)\\s*[!=]==?\\s*['"]${t}['"]|['"]${t}['"]\\s*[!=]==?\\s*[\\w.]*\\btype\\b|case ['"]${t}['"]|^\\s*['"]?${t}['"]?\\s*:\\s*[{'"]|\\[\\s*CONSTRAINT_TYPES\\.${K}\\s*\\]`);
}
RE.polygon = /\b(CONSTRAINT_TYPES|T|CT)\.POLYGON\b|type\s*[!=]==?\s*['"]polygon['"]\s*&&\s*\w+\.(joints|shapes)|case CONSTRAINT_TYPES\.POLYGON|^\s*polygon\s*:\s*\{\s*(rows|rotate|icon)|\[\s*CONSTRAINT_TYPES\.POLYGON\s*\]/;
ok(JSON.stringify(Object.keys(RE).sort()) === JSON.stringify([...DECLARED].sort()), 'C: the scan covers every declared type');
const files = [];
const walk = (d) => { for (const x of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) { const rel = d + '/' + x.name; if (x.isDirectory()) { if (!/^(node_modules|tests|vendor|dist)$/.test(x.name)) walk(rel); } else if (rel.endsWith('.js')) files.push(rel); } };
walk('packages'); walk('apps');
const found = {};
for (const f of files) {
  fs.readFileSync(path.join(ROOT, f), 'utf8').split(/\r?\n/).forEach((l) => {
    if (/^\s*(\/\/|\*)/.test(l)) return;
    // TOOL_MODES.<X> (a tool: PERPENDICULAR = 'perp', HORIZONTAL_VERTICAL = 'hv', ...) and INFERENCE_TYPES.<X> (an inference) are not the constraint type
    const line = l.replace(/\b(TOOL_MODES|INFERENCE_TYPES)\.[A-Z_]+\b/g, '');
    for (const [t, re] of Object.entries(RE)) if (re.test(line)) ((found[f] ||= {})[t] = (found[f]?.[t] || 0) + 1);
  });
}
for (const [f, m] of Object.entries(found)) for (const [t, n] of Object.entries(m)) {
  const keep = KEEP[f] && KEEP[f][t];
  ok(keep === n, `C ${f}: ${n} reference(s) to the declared type '${t}' (kept by the design: ${keep || 0}). A new per-type branch? Read #core/constraint-registry.js instead${KEEP[f] ? ' (' + KEEP[f].why + ')' : ''}`);
}
for (const [f, m] of Object.entries(KEEP)) for (const t of DECLARED) if (m[t]) ok(found[f] && found[f][t] === m[t], `C ${f}: the kept '${t}' references are still there (${m[t]}): update KEEP when phase 2 moves them`);

console.log(`constraint-registry-1056: ${checks} checks passed (${declared.length} declared types: ${declared.map((e) => e.type).join(', ')})`);
