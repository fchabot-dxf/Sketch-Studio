// packages/core/distance.js - TASK 1063: the DISTANCE constraint type (a dimension: a length, a radius / diameter, a point-to-line or a line-to-line
// distance), DECLARED ONCE. PURE (no DOM). Its entry (DISTANCE_TYPE) is the one place every consumer reads this type from, through
// #core/constraint-registry.js: the stored record, the duplicate test, the solver row and its operands, the verifier, the transform effect, the
// names, and the dimension facets (its kind, value refusal, what it measures, the reference rules). Its facets are documented at the registry
// (the entry shape). Moved verbatim from constraints.js (record, duplicate test, geometry), solver/definitions.js (the row), solver/engine.js
// (the operands), constraint-verifier.js (what it measures), constraint-manager.js (params test, the one driving dimension per quantity) and
// parameters.js (the length rule).
//
// Stored forms (constants.js CONSTRAINT_TYPES.DISTANCE), each with the dimension state (#core/dimension-state.js withDimensionState):
//   { joints: [a, b], value, offset, isRadius: false, dimMode? }   a joint pair's aligned / horizontal / vertical distance
//   { joints: [p, a, b], ... }                                     a point-to-line distance (geometry.js isPointLineDistance)
//   { shapes: [line1, line2], value, offset }                      a line-to-line distance
//   { shape, value, offset, isRadius: true, isDiameter? }          a circle's / an arc's radius (a circle: its diameter, task 1008)

import { CONSTRAINT_TYPES } from './constants.js';
import { getDist, perpendicularDistance, isPointLineDistance } from './geometry.js';
import { addGrad } from './solver/grad.js';
import { SolverConfig } from './solver-config.js';
import { withDimensionState } from './dimension-state.js';
import { shapesTouching, recordsOnPair } from './constraint-forms.js';
import { constraintReferencesAxis, sceneJoints, sceneShapes } from './reference-lines.js';
import { dbg } from './debug.js';

// TASK 782 / 789 / 789b / 1013 (UX-17b): THE length rule of a distance dimension (moved verbatim from #core/parameters.js, which re-exports it:
// previewDimensionInput, evaluateBoxText (draw-time boxes, fillet, offset) and commitDimensionEdits read it there).
export const SIZE_REFUSAL = 'a length must be more than 0';
/** null, or SIZE_REFUSAL when `v` (a number, base unit) is 0 or less. */
export const sizeRefusal = (v) => (Number(v) <= 0 ? SIZE_REFUSAL : null);

// TASK 789: the direction a distance between two joints ON each other is differentiated along (see computeJacobian): a 3-4-5 unit vector.
const COLLAPSED_DIRECTION = { x: 0.6, y: 0.8 };

// What a DISTANCE dimension measures in the geometry now (the same convention as its solver row): a radius / diameter, a point-to-line or a
// line-to-line distance, a joint pair's aligned / horizontal / vertical distance. 0 when its geometry is missing. (Moved verbatim from
// constraint-verifier.js: its residual and its measurement.)
function distanceNow(c, joints, shapes) {
    let currentDist = 0;
    if (c.isRadius && c.shape) {
        const s = shapes.find(sh => sh.id === c.shape);
        if (s) {
            if (typeof s.radius === 'number') currentDist = s.radius;
            else if (s.joints && s.joints.length >= 2) {
                const center = joints.get(s.joints[0]);
                const rim = joints.get(s.joints[1]);
                if (center && rim) currentDist = getDist(center, rim);
            }
            if (c.isDiameter) currentDist *= 2;
        }
    } else if (isPointLineDistance(c)) {
        // Point-to-line: the same convention as the solver row (distance.__lineLine) -- |perpendicular distance| from P to line AB.
        const pt = joints.get(c.joints[0]), a = joints.get(c.joints[1]), b = joints.get(c.joints[2]);
        if (pt && a && b) currentDist = Math.abs(perpendicularDistance(pt, a, b));
    } else if (c.shapes && c.shapes.length === 2 && !(c.joints && c.joints.length >= 2)) {
        // Line-to-line distance: SAME convention as the solver row (the line-line operands below, distance.__lineLine) -- perpendicular
        // distance from line 2's FIRST endpoint to the infinite line 1 -- so verifier and solver can never disagree. (Was unmeasured ->
        // currentDist 0 -> residual == value -> converged=false and the dimension demoted to reference.)
        const s1 = shapes.find(sh => sh.id === c.shapes[0]);
        const s2 = shapes.find(sh => sh.id === c.shapes[1]);
        if (s1 && s2 && s1.joints && s1.joints.length >= 2 && s2.joints && s2.joints.length >= 1) {
            const a = joints.get(s1.joints[0]), b = joints.get(s1.joints[1]), pt = joints.get(s2.joints[0]);
            if (a && b && pt) currentDist = Math.abs(perpendicularDistance(pt, a, b));
        }
    } else if (c.joints && c.joints.length >= 2) {
        const j1 = joints.get(c.joints[0]);
        const j2 = joints.get(c.joints[1]);
        if (j1 && j2) {
            if (c.dimMode === 'horizontal') currentDist = Math.abs(j2.x - j1.x);
            else if (c.dimMode === 'vertical') currentDist = Math.abs(j2.y - j1.y);
            else currentDist = getDist(j1, j2);
        }
    }
    return currentDist;
}

// TASK 1067: THE rule "does an existing dimension block this new one" for a distance (Fusion 360, measured by the advisor 2026-11-29: only
// the SAME dimension that is DRIVING blocks a new one; a reference never does; another orientation is another dimension): the DRIVING
// distance that already holds the quantity `params` describes, or null. The same quantity = the same operands and the same form: one
// radial dimension per circle / arc, one point-to-line per (point, line), one line-line per pair of lines, one per joint pair AND mode (an
// aligned, a horizontal and a vertical dimension on one pair are three dimensions). `params` itself (a dimension being placed, in the list)
// never holds itself. (Was ConstraintManager._edgeHasDrivingDistance, moved verbatim to this entry by task 1063; the line-line form and the
// returned dimension are task 1067's: the Dimension tool re-offers it.)
function drivingDistanceHolding(state, params) {
    if (!state || !Array.isArray(state.constraints)) return null;
    return state.constraints.find(c => {
        if (c === params || c.type !== CONSTRAINT_TYPES.DISTANCE || c.isDriven || c.driven) return false;
        if (params.isRadius || c.isRadius) {
            return !!(params.isRadius && c.isRadius && c.shape && params.shape && c.shape === params.shape);
        }
        if (c.shapes || params.shapes) {
            // line-line: one driving dimension per pair of lines
            if (!(c.shapes && params.shapes && c.shapes.length === 2 && params.shapes.length === 2)) return false;
            const [a, b] = c.shapes; const [x, y] = params.shapes;
            return (a === x && b === y) || (a === y && b === x);
        }
        if (isPointLineDistance(c) || isPointLineDistance(params)) {
            // point-to-line: one driving dimension per (point, line) -- the same three joints
            return isPointLineDistance(c) && isPointLineDistance(params) && c.joints[0] === params.joints[0]
                && ((c.joints[1] === params.joints[1] && c.joints[2] === params.joints[2]) || (c.joints[1] === params.joints[2] && c.joints[2] === params.joints[1]));
        }
        if (c.joints && c.joints.length >= 2 && params.joints && params.joints.length >= 2) {
            const [a, b] = c.joints; const [x, y] = params.joints;
            // Two distances block each other only when they measure the same quantity (a horizontal and a vertical dimension on one pair both drive).
            if ((c.dimMode || 'aligned') !== (params.dimMode || 'aligned')) return false;
            return (a === x && b === y) || (a === y && b === x);
        }
        return false;
    }) || null;
}

const isHV = (c) => c.dimMode === 'horizontal' || c.dimMode === 'vertical';

// TASK 1068: why a new distance cannot exist at all, before any solve (ConstraintManager._mathPreCheck; ctx: #core/constraint-registry.js
// impossible): two pinned joints at another length, a second driving radius of a shape, a driving distance of the same mode on the pair with
// another value, a triangle the lengths cannot close. Rules of a distance with its OWN records (moved verbatim from the pre-check's DISTANCE case
// and ConstraintManager._triangleCheck).
function distanceImpossible(params, ctx) {
    if (params.isDriven || params.driven) return null; // Already driven, no conflict possible
    const constraints = ctx.constraints;
    const getPos = (jid) => { const j = ctx.joints.get(jid); return j ? { x: j.x, y: j.y } : null; };

    // Fixed endpoints with mismatched length → force drive/demote
    // Only treat as immovable when BOTH are explicitly fixed (or origin), not just constrained by chain.
    if (params.joints && params.joints.length === 2 && typeof params.value === 'number') {
        const [j1, j2] = params.joints;
        if (ctx.pinned(j1) && ctx.pinned(j2)) {
            const p1 = getPos(j1);
            const p2 = getPos(j2);
            if (p1 && p2) {
                const actual = Math.hypot(p1.x - p2.x, p1.y - p2.y);
                if (Math.abs(actual - params.value) > ctx.matchTol) {
                    return `joints are fixed at distance ${actual.toFixed(2)}`;
                }
            }
        }
    }

    // Radius: check for duplicate radius constraint on same shape
    if (params.isRadius && params.shape) {
        for (const c of constraints) {
            if (c.type === CONSTRAINT_TYPES.DISTANCE && c.isRadius && c.shape === params.shape) {
                if (!c.isDriven && !c.driven) return 'shape already has a driving radius';
            }
        }
        return null;
    }

    // Joint-pair distance: check for conflicting distance on same pair (a point-to-line dimension is no pair)
    if (params.joints && params.joints.length === 2) {
        const [j1, j2] = params.joints;
        const dimMode = params.dimMode || 'aligned';
        const existing = recordsOnPair(constraints, 'joints', j1, j2);

        for (const c of existing) {
            if (c.type !== CONSTRAINT_TYPES.DISTANCE) continue;
            if (c.isDriven || c.driven) continue;
            const cMode = c.dimMode || 'aligned';

            // Same dimension mode on same pair with different value
            if (cMode === dimMode && typeof c.value === 'number' && typeof params.value === 'number') {
                if (Math.abs(c.value - params.value) > ctx.matchTol) {
                    return `conflicts with existing ${cMode} dimension (${c.value.toFixed(1)})`;
                }
            }
        }

        // Triangle inequality: if both joints connect to a common third fixed joint
        // with known distances, check if the triangle is possible
        if (typeof params.value === 'number') {
            const triConflict = triangleConflict(constraints, j1, j2, params.value, dimMode);
            if (triConflict) return triConflict;
        }
    }
    return null;
}

/**
 * Triangle inequality check for distance constraints.
 * If joints j1 and j2 each have distance constraints to a shared third joint,
 * verify the triangle inequality holds.
 */
function triangleConflict(constraints, j1, j2, newDist, dimMode) {
    if (dimMode !== 'aligned') return null; // Only applies to euclidean distances

    // Find all distance constraints involving j1 or j2
    const distTo = (jid) => {
        const result = [];
        for (const c of constraints) {
            if (c.type !== CONSTRAINT_TYPES.DISTANCE) continue;
            if (c.isDriven || c.driven) continue;
            if (c.dimMode && c.dimMode !== 'aligned') continue;
            if (!c.joints || c.joints.length !== 2) continue;
            if (c.joints[0] === jid) result.push({ other: c.joints[1], dist: c.value });
            else if (c.joints[1] === jid) result.push({ other: c.joints[0], dist: c.value });
        }
        return result;
    };

    const d1 = distTo(j1); // distances from j1 to other joints
    const d2 = distTo(j2); // distances from j2 to other joints

    // Find common third joints
    for (const a of d1) {
        for (const b of d2) {
            if (a.other === b.other && typeof a.dist === 'number' && typeof b.dist === 'number') {
                // Triangle: j1 -- a.dist -- third -- b.dist -- j2, with newDist between j1-j2
                const sides = [a.dist, b.dist, newDist].sort((x, y) => x - y);
                if (sides[2] > sides[0] + sides[1] + (SolverConfig.TRIANGLE_INEQ_TOL || 0.01)) {
                    return `triangle inequality violated (${a.dist.toFixed(1)} + ${b.dist.toFixed(1)} < ${newDist.toFixed(1)})`;
                }
            }
        }
    }
    return null;
}

export const DISTANCE_TYPE = Object.freeze({
  type: CONSTRAINT_TYPES.DISTANCE,
  label: 'Distance',
  icon: '↔',
  structural: false,

  // Joint-pair, radius, OR line-line (shapes) distance
  validate: (params) => (params.joints && (params.joints.length === 2 || params.joints.length === 3))
    || (params.isRadius && params.shape)
    || (params.shapes && Array.isArray(params.shapes) && params.shapes.length === 2),
  // Support both legacy joint-to-joint distance and radius-style distance (shape-based). Preserve 'isDriven' and optional visual placement
  // fields so import/export round-trips keep reference dimensions and label placement intact.
  record: (params) => {
    if (params.isRadius) {
      if (!params.shape) return null;
      return withDimensionState({
        type: CONSTRAINT_TYPES.DISTANCE,
        shape: params.shape,
        value: params.value,
        offset: Number.isFinite(params.offset) ? params.offset : (SolverConfig.DIMENSION_OFFSET || 30),
        isRadius: true
      }, params);
    }
    // Line-Line Distance (Parallel)
    if (params.shapes && params.shapes.length === 2) {
      return withDimensionState({
        type: CONSTRAINT_TYPES.DISTANCE,
        shapes: params.shapes.slice(),
        value: params.value,
        offset: Number.isFinite(params.offset) ? params.offset : (SolverConfig.DIMENSION_OFFSET || 30)
      }, params);
    }
    if (!params.joints || params.joints.length < 2) return null;
    return withDimensionState({
      type: CONSTRAINT_TYPES.DISTANCE,
      joints: params.joints,
      value: params.value,
      offset: Number.isFinite(params.offset) ? params.offset : (SolverConfig.DIMENSION_OFFSET || 30),
      isRadius: params.isRadius || false
    }, params);
  },
  // the duplicate test; null = no duplicate at all, the search stops (the record of the same joints in ANOTHER mode ended the old per-type
  // test with false); it logs its own debug line (sameLogs, moved verbatim). TASK 1067: a record duplicates a new one only when both DRIVE or
  // both are REFERENCES, in every form (radial, line-line, joints): otherwise the search goes on (false), so one further on is still found.
  // Whether a driving one blocks a new dimension is the dimension rule (dimension.heldBy below), not this test.
  same: (c, params) => {
    const referenceUnderDriving = !!(c.isDriven || c.driven) !== !!(params.isDriven || params.driven);
    if (params.isRadius && c.isRadius) {
      if (c.shape && params.shape && c.shape === params.shape) return !referenceUnderDriving;
    } else if (c.shapes && params.shapes) {
      // Line-Line distance check
      const [a, b] = c.shapes; const [x, y] = params.shapes;
      if (((a === x && b === y) || (a === y && b === x)) && !referenceUnderDriving) {
        dbg.log('constraints', '[hasConstraint] Duplicate found (distance shapes):', c);
        return true;
      }
    } else if (c.joints && params.joints) {
      // legacy joint-based distance duplicate check
      const cSet = new Set(c.joints);
      if (params.joints.every(j => cSet.has(j)) && params.joints.length === c.joints.length) {
        // Check dimMode to allow multiple dimensions (Aligned/Horizontal/Vertical) on same joints
        const m1 = c.dimMode || 'aligned';
        const m2 = params.dimMode || 'aligned';
        if (m1 !== m2) return null;
        if (referenceUnderDriving) return false;

        dbg.log('constraints', '[hasConstraint] Duplicate found (distance joints):', c);
        return true;
      }
    }
    return false;
  },
  // the lookup of the one just added: the newest distance (as before task 1063, an undeclared type's lookup)
  sameLogs: true,
  justAdded: () => true,
  impossible: distanceImpossible,
  // its joints and the shapes they lie on, a radius's shape, a line-line distance's lines
  geometry: (c, shapes) => ({ joints: c.joints || [], shapes: [...(c.joints ? shapesTouching(c.joints, shapes) : []), ...(c.shape ? [c.shape] : []), ...(c.shapes || [])] }),

  // Distance constraint:
  //   joint-pair  (joints=[a,b], value):                  |a−b| − value
  //   radius      (joints=[center,rim], value):           |rim−center| − value     (synthesized from {shape, isRadius})
  //   line-line   (joints=[P,A,B], value, __lineLine):    |perp dist from P to line AB| − value
  //
  // The line-line case is synthesized from {shapes:[s1,s2]} (ownOperands) — P is one endpoint of line 2, AB is line 1. Two parallel lines have
  // constant perpendicular distance, so a single point measure is sufficient when the lines are also constrained parallel (which they typically
  // are by shape construction in CAD UIs); without that, this constraint pulls one endpoint of line 2 toward the target distance from line 1.
  solver: {
    rows: 1,
    computeError: (params, positions) => {
      const targetVal = (params.value || 0) * (params.isDiameter ? 0.5 : 1);
      if (typeof params.radiusAt === 'number') return positions[params.radiusAt] - targetVal;   // a circle's radius (or diameter / 2)
      if (typeof params.radius === 'number') return params.radius - targetVal;                  // constant (locked or rigid-block) circle radius
      if (params.__lineLine) {
        const pi = params.joints[0], ai = params.joints[1], bi = params.joints[2];
        const px = positions[pi*2], py = positions[pi*2+1];
        const ax = positions[ai*2], ay = positions[ai*2+1];
        const bx = positions[bi*2], by = positions[bi*2+1];
        const ux = bx - ax, uy = by - ay;
        const wx = px - ax, wy = py - ay;
        const cross = wx * uy - wy * ux;
        const lu = Math.hypot(ux, uy) || 1e-12;
        // Signed perp distance; subtract sign(initial)·value via abs.
        const signed = cross / lu;
        return Math.abs(signed) - (params.value || 0);
      }
      const ia = params.joints[0], ib = params.joints[1];
      const ax = positions[ia*2], ay = positions[ia*2+1];
      const bx = positions[ib*2], by = positions[ib*2+1];
      // HORIZONTAL / VERTICAL dimension (params.dimMode): drives the PROJECTION, signed so a drag cannot flip it.
      // s = params.dimSign (locked by ownOperands at first solve; +1 = b is right of / above-in-y of a).
      if (params.dimMode === 'horizontal') return (params.dimSign || 1) * (bx - ax) - (params.value || 0);
      if (params.dimMode === 'vertical') return (params.dimSign || 1) * (by - ay) - (params.value || 0);
      const dx = ax - bx, dy = ay - by;
      return Math.hypot(dx, dy) - targetVal;
    },
    computeJacobian: (params, positions, outRow) => {
      if (typeof params.radiusAt === 'number') { outRow[params.radiusAt] += 1; return; }
      if (typeof params.radius === 'number') return; // constant radius (locked or rigid-block circle)
      if (params.__lineLine) {
        const pi = params.joints[0], ai = params.joints[1], bi = params.joints[2];
        const px = positions[pi*2], py = positions[pi*2+1];
        const ax = positions[ai*2], ay = positions[ai*2+1];
        const bx = positions[bi*2], by = positions[bi*2+1];
        const ux = bx - ax, uy = by - ay;
        const wx = px - ax, wy = py - ay;
        const cross = wx * uy - wy * ux;
        const lu = Math.hypot(ux, uy) || 1e-12;
        const signed = cross / lu;
        const sgn = signed >= 0 ? 1 : -1;
        // d|signed|/dvar = sgn · d(signed)/dvar
        // d(cross/|u|)/dvar — same chain as in tangent's circle-line case.
        const lu3 = lu * lu * lu;
        addGrad(outRow, pi, sgn * (uy / lu), sgn * (-ux / lu));
        addGrad(outRow, ai, sgn * ((wy - uy) / lu + cross * (ux / lu3)), sgn * ((ux - wx) / lu + cross * (uy / lu3)));
        addGrad(outRow, bi, sgn * ((-wy) / lu + cross * (-ux / lu3)), sgn * ((wx) / lu + cross * (-uy / lu3)));
        return;
      }
      const ia = params.joints[0], ib = params.joints[1];
      const ax = positions[ia*2], ay = positions[ia*2+1];
      const bx = positions[ib*2], by = positions[ib*2+1];
      if (params.dimMode === 'horizontal') { const sg = params.dimSign || 1; addGrad(outRow, ia, -sg, 0); addGrad(outRow, ib, sg, 0); return; }
      if (params.dimMode === 'vertical') { const sg = params.dimSign || 1; addGrad(outRow, ia, 0, -sg); addGrad(outRow, ib, 0, sg); return; }
      const dx = ax - bx, dy = ay - by;
      const r = Math.hypot(dx, dy);
      // TASK 789: two joints ON each other (a collapsed line, e.g. saved by an older version that took a 0 length) have no direction: any unit
      // vector is a gradient of |a - b| there. A zero row made the distance count as already determined (the rank test) and the solve could never
      // move the joints apart, so the line could not be repaired by a valid value. COLLAPSED_DIRECTION is on no axis and no diagonal, so it is
      // independent of the horizontal / vertical / perpendicular rows that hold one coordinate of a joint (an axis direction would be dependent on
      // them, and the solve would stay on that axis): the first step leaves the collapse and the true direction takes over.
      if (r === 0) { addGrad(outRow, ia, COLLAPSED_DIRECTION.x, COLLAPSED_DIRECTION.y); addGrad(outRow, ib, -COLLAPSED_DIRECTION.x, -COLLAPSED_DIRECTION.y); return; }
      addGrad(outRow, ia, dx / r, dy / r);
      addGrad(outRow, ib, -dx / r, -dy / r);
    },
    // the operands its row reads besides the joints its record names (moved verbatim from engine.js _assemble)
    ownOperands: (c, ctx) => {
      const out = {};
      const joints = (c.joints || []).map(id => ctx.jointIndex.get(id));
      // H/V dimension: lock WHICH SIDE b sits on (sign of the projection) on the constraint at first solve, so a drag across a cannot flip it
      // (same idea as the perpendicular branch lock). Re-locked if the mode changes.
      if (isHV(c) && joints.length === 2 && typeof joints[0] === 'number' && typeof joints[1] === 'number') {
        if (c.dimSign !== 1 && c.dimSign !== -1 || c.dimSignMode !== c.dimMode) {
          const k = c.dimMode === 'horizontal' ? 0 : 1;
          const d = ctx.positions[joints[1]*2 + k] - ctx.positions[joints[0]*2 + k];
          c.dimSign = d < 0 ? -1 : 1;
          c.dimSignMode = c.dimMode;
        }
        out.dimSign = c.dimSign;
      }
      // Point-to-line dimension: joints [P, A, B] -> the perpendicular distance from P to line AB (the line-line row).
      if (isPointLineDistance(c)) out.__lineLine = true;
      if (joints.length === 0) {
        // Distance "radius" — {shape, isRadius, value}: a circle's radius unknown (radiusAt), a locked/block circle's constant radius, or an
        // arc's center→rim distance.
        if (c.isRadius && c.shape) {
          const shape = ctx.shapeOf(c.shape);
          if (ctx.radiusAt(shape) !== undefined) out.radiusAt = ctx.radiusAt(shape);
          else if (shape && shape.type === 'circle' && typeof shape.radius === 'number' && Number.isFinite(shape.radius)) {
            out.radius = shape.radius;
          } else if (shape && (shape.type === 'circle' || shape.type === 'arc') && shape.joints && shape.joints.length >= 2) {
            out.joints = [ctx.jointIndex.get(shape.joints[0]), ctx.jointIndex.get(shape.joints[1])];
          }
          if (c.isDiameter) out.isDiameter = true;
        }
        // Distance line-line — {shapes:[s1,s2], value}: perpendicular distance. Synthesized as joints = [P, A, B]: P = s2.joints[0] (one
        // endpoint of line 2); A,B = s1's endpoints (the reference line); the row is the perpendicular distance from P to line AB minus the
        // target (__lineLine).
        else if (c.shapes && c.shapes.length === 2) {
          const s1 = ctx.shapeOf(c.shapes[0]);
          const s2 = ctx.shapeOf(c.shapes[1]);
          if (s1 && s2 && s1.type === 'line' && s2.type === 'line' &&
              s1.joints && s1.joints.length >= 2 && s2.joints && s2.joints.length >= 1) {
            const aIdx = ctx.jointIndex.get(s1.joints[0]);
            const bIdx = ctx.jointIndex.get(s1.joints[1]);
            const pIdx = ctx.jointIndex.get(s2.joints[0]);
            if (typeof aIdx === 'number' && typeof bIdx === 'number' && typeof pIdx === 'number') {
              out.joints = [pIdx, aIdx, bIdx];
              out.__lineLine = true; // sentinel — computeError checks this
            }
          }
        }
      }
      return out;
    },
    // A radius distance whose shape gives neither a radius unknown nor a centre-rim pair (the shape is missing or has no radius) has nothing to
    // measure: an EXPLICIT zero row. computeError would index params.joints[0]/[1] of an empty array -> positions[NaN] -> NaN, and that NaN
    // poisons the gradient (Algebra.atx) of every column it shares.
    zeroRow: (params) => !!params.isRadius && params.radiusAt === undefined && typeof params.radius !== 'number' && (!params.joints || params.joints.length < 2),
  },
  residual: (c, joints, shapes) => Math.abs(distanceNow(c, joints, shapes) - (c.value || 0)),
  // TASK 1068: its creation PLACEMENT group (#core/creation-placement.js placementKey: the fitted who-moves table's key; moved verbatim from
  // placementKey's case)
  // and, when its value is EDITED, its own giving operand (creation-placement.js editGiver; moved verbatim from editGiver's two distance
  // branches): a radius: the rim gives way, the centre stays (a circle's radius unknown; an arc's two ends); a point-to-line distance: the
  // point or the line, by the fitted table's point-on-line ranking (measured for a distance: a lone free point gives way, a line's end point
  // vs a free line is a tie and the line, the second operand, gives way)
  placement: {
    key: (c, q) => {
      if (!q.isDriving(c) || typeof c.value !== 'number') return null;
      if (c.isRadius || !Array.isArray(c.joints) || c.joints.length !== 2) return null;       // radius, point-to-line, line-line: no pair to place
      return 'dim-' + (c.dimMode || 'aligned');
    },
    editGiver: {
      when: (c) => !!c.isRadius || isPointLineDistance(c),
      giver: (c, q) => {
        if (c.isRadius) {
          const sh = q.shape(c.shape);
          if (!sh || !Array.isArray(sh.joints) || !sh.joints.length) return null;
          return sh.type === 'circle' ? { joints: [], circles: [sh.id], anchor: [sh.joints[0]] } : { joints: sh.joints.slice(1), circles: [], anchor: [sh.joints[0]] };
        }
        const line = q.lineOfPair(c.joints[1], c.joints[2]);
        if (!line) return null;
        return q.rankedGiver('pointOnLine', { kind: 'joint', id: c.joints[0] }, { kind: 'shape', id: line.id });
      },
    },
  },
  transform: { rotate: 'keep', scale: 'scaleValue' },           // aligned, point-to-line, line-to-line, radius, diameter
  // a horizontal / vertical dimension (dimMode) is exact at a quarter turn by swapping its mode
  transformRows: { distanceHV: { rotate: 'swapAt90', scale: 'scaleValue' } },
  transformKey: (c) => (isHV(c) ? 'distanceHV' : null),
  quarterTurn: (c) => {
    c.dimMode = c.dimMode === 'horizontal' ? 'vertical' : 'horizontal';
    delete c.dimSign; delete c.dimSignMode; // the engine locks the side again from the turned geometry at the next solve (ownOperands)
  },
  jointPairs: { 2: [[0, 1]], 3: [[1, 2]] },  // a length / a centre-rim radius [a, b]; a point-to-line [p, a, b]
  // TASK 1065: the segment its joints name: a joint pair's [a, b]; a point-to-line's line [a, b] and its point p. It goes when that line is
  // deleted (delete-manager.js), it binds that line (or, a pair no one line holds, the two points only) and its Design panel row names the
  // point, then the line (#ui/geometry-labels.js)
  segmentOf: (c) => (!Array.isArray(c.joints) ? null : c.joints.length === 2 ? { ends: [c.joints[0], c.joints[1]] }
    : c.joints.length === 3 ? { ends: [c.joints[1], c.joints[2]], point: c.joints[0] } : null),
  // TASK 1065: its joints MEASURE a length (a joint pair, a point-to-line): a filleted corner of it stays the sharp corner V (fillet.js), V and
  // its other joints stay while it holds them (delete-manager.js); a radius (isRadius) is no such measure (both readers skip it)
  measuresJoints: (c) => Array.isArray(c.joints) && c.joints.length >= 2,

  dimension: {
    kind: 'length',
    // TASK 789b: every DISTANCE dimension takes the length rule: 0 and negative values are refused (owner ruling, turn 2465)
    valueRefusal: (v) => sizeRefusal(v),
    // a reference (driven) dimension: the rank test brings a determined one in as a reference, a non-converging add keeps it as one, the
    // Driving toggle, a group turn that cannot hold it
    driven: true,
    // TASK 1067: the driving distance that already holds the quantity a new one describes, or null (Fusion's rule: the same dimension, driving)
    heldBy: drivingDistanceHolding,
    // TASK 1065: a DRIVING one sets a size on purpose (its joint pair's length, its shape's radius): the collapse rule never judges that size
    // collapsed (#core/constraint-verifier.js findCollapsedShape)
    setsSize: true,
    // TASK 1065: its label (#core/dim-label.js, the renderer): on its dimension line ('linear'; a radius record, isRadius, is polar about its
    // centre: a form, read first); a new one with no placement of its own takes the default placement, which knows its labels
    // (defaultPlacement); its joint-pair form takes its MODE from where the label is while placing and comes in as a reference on a pair a
    // driving one of the same mode already holds (pairMode)
    label: { frame: 'linear', defaultPlacement: true, pairMode: true },
    // what it measures now, { value } (#core/constraint-verifier.js measureDimension; the Driving toggle takes it): an axis resolved in the scene
    measured: (c, joints, shapes) => {
      if (constraintReferencesAxis(c)) { joints = sceneJoints(joints); shapes = sceneShapes(shapes); }
      return { value: distanceNow(c, joints, shapes) };
    },
  },
});
