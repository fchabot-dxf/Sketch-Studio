// packages/core/angle.js - TASK 1063: the ANGLE constraint type (the angle dimension between two lines), DECLARED ONCE. PURE (no DOM). Its entry
// (ANGLE_TYPE) is the one place every consumer reads this type from, through #core/constraint-registry.js: the stored record (its measured sector,
// task 553), the duplicate test, the pair order, the solver row, the verifier, the transform effect, the names, and the dimension facets (its kind,
// value refusal, what it measures, the reference rules). Its facets are documented at the registry (the entry shape). Moved verbatim from
// constraints.js (record, duplicate test, geometry), constraint-manager.js (params test, the counter-clockwise pair order), solver/definitions.js
// (the row), constraint-verifier.js (the residual, what it measures) and parameters.js (the value rule). Its sector math stays in
// #core/angle-sector.js.
//
// Stored form (constants.js CONSTRAINT_TYPES.ANGLE): { type: 'angle', shapes: [line1, line2], value (degrees), offset, sector? } with the dimension
// state (#core/dimension-state.js withDimensionState); a DRIVING one stores the sector it measures. The solver reads the two lines' joints
// POSITIONALLY [a, b, c, d] (#core/constraint-forms.js shapeEndJoints).

import { CONSTRAINT_TYPES } from './constants.js';
import { getLineIntersection } from './geometry.js';
import { addGrad } from './solver/grad.js';
import { angleGrad } from './solver/angle-row.js';
import { SolverConfig } from './solver-config.js';
import { withDimensionState } from './dimension-state.js';
import { shapeEndJoints } from './constraint-forms.js';
import { angleSectorOf, angleSectorTarget, angleSectorUnderLabel, angleLabelAngle } from './angle-sector.js';
import { constraintReferencesAxis, sceneJoints, sceneShapes } from './reference-lines.js';
import { dbg } from './debug.js';

/**
 * TASK 1006 (D-4): what an ANGLE dimension between two lines measures NOW, an axis resolved in the scene: { value, sector, parallel }. Two lines
 * that meet: the sector of at most 180 degrees under its label (#core/angle-sector.js, the reference rule), its span the value (measureDimension's).
 * Parallel lines have no sector: the angle between the directions (0 or 180), the CCW sector from line 1's direction, parallel: true. null when
 * its geometry is missing. A reference made Driving (#core/dimension-seams.js toggleDriving) takes this value AND sector, so nothing moves.
 * (Moved verbatim from constraint-verifier.js.)
 */
export function measureAngleDimension(c, joints, shapes) {
    if (!c || c.type !== CONSTRAINT_TYPES.ANGLE || !Array.isArray(c.shapes) || c.shapes.length !== 2) return null;
    if (constraintReferencesAxis(c)) { joints = sceneJoints(joints); shapes = sceneShapes(shapes); }
    const [s1, s2] = c.shapes.map((id) => shapes.find((sh) => sh.id === id));
    if (!s1 || !s2 || !s1.joints || !s2.joints) return null;
    const [a, b, p, q] = [s1.joints[0], s1.joints[1], s2.joints[0], s2.joints[1]].map((id) => joints.get(id));
    if (!a || !b || !p || !q) return null;
    const d1 = Math.atan2(b.y - a.y, b.x - a.x), d2 = Math.atan2(q.y - p.y, q.x - p.x);
    const int = getLineIntersection(a, b, p, q);
    if (!int) {
        const v = Math.abs((d1 - d2) * 180 / Math.PI);
        return { value: v > 180 ? 360 - v : v, sector: angleSectorOf(null), parallel: true };
    }
    const ch = angleSectorUnderLabel(d1, d2, angleLabelAngle(c, int, d1, d2));
    return { value: ch.value, sector: ch.sector, parallel: false };
}

// Reorder `shapeIds` in place so the signed angle from line 1 to line 2 is counter-clockwise (cross >= 0). (Moved verbatim from
// ConstraintManager.orderAnglePairCCW.)
function orderAnglePairCCW(state, shapeIds) {
    const s1 = state.shapes.find(s => s.id === shapeIds[0]);
    const s2 = state.shapes.find(s => s.id === shapeIds[1]);
    if (!s1 || !s2 || s1.type !== 'line' || s2.type !== 'line') return;
    const a = state.joints.get(s1.joints[0]), b = state.joints.get(s1.joints[1]);
    const c = state.joints.get(s2.joints[0]), d = state.joints.get(s2.joints[1]);
    if (!a || !b || !c || !d) return;
    const cross = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
    if (cross < 0) { const t = shapeIds[0]; shapeIds[0] = shapeIds[1]; shapeIds[1] = t; }
}

export const ANGLE_TYPE = Object.freeze({
  type: CONSTRAINT_TYPES.ANGLE,
  label: 'Angle',
  icon: '∠',
  structural: false,

  validate: (params) => params.shapes && Array.isArray(params.shapes) && params.shapes.length === 2 && typeof params.value === 'number',
  record: (params) => {
    if (!params.shapes || params.shapes.length !== 2) return null;
    const angle = withDimensionState({
      type: CONSTRAINT_TYPES.ANGLE,
      shapes: params.shapes.slice(),
      value: params.value,
      offset: Number.isFinite(params.offset) ? params.offset : (SolverConfig.ANGLE_OFFSET || 40)
    }, params);
    // TASK 553: a DRIVING angle measures one stored sector (#core/angle-sector.js), the default when none was given; a reference
    // measures the sector its label sits in and stores none
    if (!angle.isDriven) angle.sector = angleSectorOf(params);
    return angle;
  },
  same: (c, params) => {
    if (c.shapes && params.shapes) {
      const [a,b] = c.shapes; const [x,y] = params.shapes;
      if ((a===x && b===y) || (a===y && b===x)) {
        // TASK 1067: a record duplicates a new one only when both drive or both are references (a REFERENCE never blocks a new DRIVING
        // one: the dimension rule, dimension.heldBy below)
        if (!!(c.isDriven || c.driven) !== !!(params.isDriven || params.driven)) return false;
        dbg.log('constraints', '[hasConstraint] Duplicate found (angle/equal):', c, 'vs params:', params);
        return true;
      }
    }
    return false;
  },
  // the lookup of the one just added: the newest angle (as before task 1063, an undeclared type's lookup)
  sameLogs: true, // its duplicate test logs its own debug line (moved verbatim)
  justAdded: () => true,
  geometry: (c) => ({ joints: [], shapes: c.shapes || [] }),
  // The solver's angle is the SIGNED counter-clockwise angle from line 1 to line 2, while a dimension measures the unsigned interior angle.
  // Store the pair in the order whose signed angle is the measured one, so the stored value is satisfiable at the measured value (a clockwise
  // pair is otherwise unsatisfiable and collapses a line). (A caller that names the measured sector (task 553) has named it for ITS pair order:
  // that order is kept.)
  prepare: (state, normalized) => {
    if (normalized.shapes && normalized.shapes.length === 2 && !normalized.sector) orderAnglePairCCW(state, normalized.shapes);
  },

  // Angle: the angle dimension between two line segments, value in degrees, in its measured sector (solver/angle-row.js angleRow, task 553).
  //
  // Near the answer the row is r = k (cross(u, v) · cos(t) − turn · dot(u, v) · sin(t)) = |u||v| sin(theta − alpha), t = value · π/180.
  // Special cases there:
  //   t = 0°  → r = k cross(u, v)         (same as parallel)
  //   t = 90° → r = −k turn dot(u, v)     (same as perpendicular, no branch lock)
  // Un-normalized — the residual scales with |u|·|v|, but the Jacobian is exact.
  solver: {
    rows: 1,
    // an angle reads its joints POSITIONALLY as [a,b,c,d] (two lines); deduping a shared corner would leave 3 and turn the row into a no-op/NaN.
    operands: shapeEndJoints,
    computeError: (params, positions) => {
      const ax = positions[params.joints[0]*2], ay = positions[params.joints[0]*2+1];
      const bx = positions[params.joints[1]*2], by = positions[params.joints[1]*2+1];
      const cx = positions[params.joints[2]*2], cy = positions[params.joints[2]*2+1];
      const dx = positions[params.joints[3]*2], dy = positions[params.joints[3]*2+1];
      return angleGrad(params, bx - ax, by - ay, dx - cx, dy - cy).r;
    },
    computeJacobian: (params, positions, outRow) => {
      const aI = params.joints[0], bI = params.joints[1], cI = params.joints[2], dI = params.joints[3];
      const ax = positions[aI*2], ay = positions[aI*2+1];
      const bx = positions[bI*2], by = positions[bI*2+1];
      const cx = positions[cI*2], cy = positions[cI*2+1];
      const dx = positions[dI*2], dy = positions[dI*2+1];
      const ux = bx - ax, uy = by - ay;
      const vx = dx - cx, vy = dy - cy;
      const { gu, gv } = angleGrad(params, ux, uy, vx, vy);
      const [drdux, drduy] = gu, [drdvx, drdvy] = gv;
      addGrad(outRow, aI, -drdux, -drduy);
      addGrad(outRow, bI,  drdux,  drduy);
      addGrad(outRow, cI, -drdvx, -drdvy);
      addGrad(outRow, dI,  drdvx,  drdvy);
    }
  },
  residual: (c, joints, shapes) => {
    // EXACTLY the solver's zero set (the row above): the CCW angle theta from u to v equals the measured sector's target alpha
    // (angle-sector.js angleSectorTarget: turn * value + 180 when the sector uses opposite rays) MODULO 360 (task 553: the opposite pose
    // theta = alpha + 180 is no longer a solution). Reported as an angular error in radians (|d|, d = theta - alpha wrapped to (-pi, pi]) so
    // VERIFIER_TOLERANCE keeps meaning "radians".
    let a, b, p, q;
    if (c.joints && c.joints.length >= 4) {
      a = joints.get(c.joints[0]); b = joints.get(c.joints[1]); p = joints.get(c.joints[2]); q = joints.get(c.joints[3]);
    } else {
      if (!c.shapes || c.shapes.length < 2) return 0;
      const s1 = shapes.find(s => s.id === c.shapes[0]);
      const s2 = shapes.find(s => s.id === c.shapes[1]);
      if (!s1 || !s2 || s1.type !== 'line' || s2.type !== 'line') return 0;
      a = joints.get(s1.joints[0]); b = joints.get(s1.joints[1]);
      p = joints.get(s2.joints[0]); q = joints.get(s2.joints[1]);
    }
    if (!a || !b || !p || !q) return 0;
    const ux = b.x - a.x, uy = b.y - a.y, vx = q.x - p.x, vy = q.y - p.y;
    // A zero-length line has NO angle: the solver row (|u||v| sin(theta - t)) is 0 there, so a solve may collapse a line and look
    // satisfied. That is not an angle at all: report the largest angular error so such a solve never counts as converged.
    if (Math.hypot(ux, uy) < 1e-12 || Math.hypot(vx, vy) < 1e-12) return Math.PI / 2;
    const theta = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    let d = theta - angleSectorTarget(angleSectorOf(c), c.value);
    while (d <= -Math.PI) d += 2 * Math.PI;
    while (d > Math.PI) d -= 2 * Math.PI;
    return Math.abs(d);
  },
  // TASK 1068: its creation PLACEMENT group (#core/creation-placement.js placementKey: the fitted who-moves table's key; moved verbatim from
  // placementKey's case)
  placement: { key: (c, q) => (q.isDriving(c) && typeof c.value === 'number' && q.isLine(q.operand(c, 0)) && q.isLine(q.operand(c, 1)) ? 'dim-angle' : null) },
  transform: { rotate: 'keep', scale: 'keep' },
  jointPairs: { 4: [[0, 1], [2, 3]] },

  dimension: {
    kind: 'angle',
    // TASK 550 / 553: an ANGLE dimension takes 0 < value <= 360 (Fusion's dimension box, measured with real keys, task 551: 0 and negative values
    // are refused, 190 / 270 / 360 accepted)
    valueRefusal: (v) => (!(v > 0) ? 'an angle must be more than 0 degrees' : !(v <= 360) ? 'an angle must be at most 360 degrees' : null),
    driven: true,
    // TASK 1067: the DRIVING angle that already holds the angle of these two lines, or null (Fusion's rule for a distance, applied to an angle:
    // the same dimension, driving, blocks a new one; a reference never does; its sector is not another dimension)
    heldBy: (state, params) => (!state || !Array.isArray(state.constraints) || !params.shapes || params.shapes.length !== 2) ? null
      : state.constraints.find((c) => c !== params && c.type === CONSTRAINT_TYPES.ANGLE && !(c.isDriven || c.driven) && c.shapes && c.shapes.length === 2
        && ((c.shapes[0] === params.shapes[0] && c.shapes[1] === params.shapes[1]) || (c.shapes[0] === params.shapes[1] && c.shapes[1] === params.shapes[0]))) || null,
    // what it measures now: its value AND sector (measureAngleDimension; parallel lines: parallel, no value of the dimension)
    measured: measureAngleDimension,
    // TASK 1065: its label (#core/dim-label.js, the renderer): polar about its two lines' crossing ('angular'; while a new one is placed, the
    // sector under the label is what it measures)
    label: { frame: 'angular' },
  },
});
