// packages/core/fillet-structure.js - TASK 1068 (batch 2f): the FILLET STRUCTURE's ONE reader. PURE (no DOM), imports nothing but the type ids.
// A fillet (#core/fillet.js applyFillet) MAKES records of other types: its virtual sharp V (`arc.filletSharp`) held on each trimmed leg by a
// point-on-line, one tangent between the fillet arc and each leg (the { line, circle } form for a line leg, the shapes form for an arc leg),
// an equal between two fillet arcs (a second fillet of a pair). The fillet feature and its guards read those records back HERE (fillet.js:
// findCornerAtJoint's V, diagnoseNoFillet, filletLines, equalFilletArcs and applyFillet's own "V already held"; lock-state.js: a fillet's
// tangent end resolves to V; break.js touchesFilletLeg: a split fillet arc keeps V; solver/engine.js _keepsFillets: the drag guard of a fillet
// arc's tangent ends): a feature reading its own makings, not a facet of one stored type (docs/CONSTRAINT-REGISTRY-1056.md section 13).
//
// filletTangent reads BOTH tangent forms (filletLines, so isLiveFillet and diagnoseNoFillet's "already filleted"; touchesFilletLeg).
// TASK 1072 (BUG-560, docs/BUG-ARCHIVE.md): its `viaCircle` (the { line, circle } form's circle only) is gone: diagnoseNoFillet read a fillet by
// it, so a fillet between two ARCS (both tangents in the shapes form) was not one; it reads isLiveFillet now. lineArcTangent reads the
// { line, circle } form ONLY: the drag guard keeps a fillet arc's LINE legs (an arc leg has no such guard; not changed by task 1072).

import { CONSTRAINT_TYPES as T } from './constants.js';

/** c is V's hold on shape `shapeId` (a point-on-line of joint jV on that shape). */
export const isSharpHold = (c, jV, shapeId) => !!c && c.type === T.POINT_ON_LINE && c.joint === jV && c.shape === shapeId;

/** The shapes V (joint jV) is held on: the fillet's legs (every point-on-line of jV that names a shape). */
export const sharpLegs = (constraints, jV) => new Set(constraints.filter((c) => c && c.type === T.POINT_ON_LINE && c.joint === jV && c.shape).map((c) => c.shape));

/**
 * c is a tangent of the fillet arc `arcId`, in either form: { legs: the other shapes it names (its line, in the { line, circle } form; the
 * other shapes of its shapes form) }, or null.
 */
export function filletTangent(c, arcId) {
  if (!c || c.type !== T.TANGENT) return null;
  const viaCircle = c.circle === arcId;
  const inShapes = Array.isArray(c.shapes) && c.shapes.includes(arcId);
  if (!viaCircle && !inShapes) return null;
  return { legs: [...(viaCircle && c.line ? [c.line] : []), ...(inShapes ? c.shapes.filter((id) => id !== arcId) : [])] };
}

/** c is a tangent in the { line, circle } form (a fillet's LINE leg): { line, circle }, or null. The shapes form (an arc leg) is not read here:
 *  the drag guard keeps a fillet's line legs only. */
export const lineArcTangent = (c) => (c && c.type === T.TANGENT && c.line && c.circle ? { line: c.line, circle: c.circle } : null);

/** c is an equal of two shapes, one of them `shapeId`: the other's id, or null (equalFilletArcs: the fillet arcs a pair's equal ties). */
export function equalPartner(c, shapeId) {
  if (!c || c.type !== T.EQUAL || !Array.isArray(c.shapes) || c.shapes.length !== 2) return null;
  return c.shapes[0] === shapeId ? c.shapes[1] : (c.shapes[1] === shapeId ? c.shapes[0] : null);
}
