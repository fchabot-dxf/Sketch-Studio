import { angleGrad } from './angle-row.js'; // TASK 1059: THE angle row (shared with #core/perpendicular.js; THE right-angle row is read by #core/tangent.js)
import { symmetricRowCount } from '../symmetric.js';
import { offsetRowCount, offsetRowValues } from '../offset.js';
import { patternRowCount, patternRowValues } from '../pattern.js';
import { addGrad } from './grad.js'; // THE one way a row writes a joint's derivative (task 533; TASK 1056: shared with the constraint-type modules)
import { radiusValue, addRadiusDerivative, sizeValue, addSizeGrad } from './radius-operand.js'; // TASK 1060: THE radius operand and size term (shared with the type modules)
import { registryFacet } from '../constraint-registry.js';

// Constraint definitions: computeError(params, positions) and computeJacobian(params, positions)
// positions: Float64Array [x0,y0, x1,y1, ...] for joints referenced by indices in 'params.joints', followed by the circle radius
// unknowns (engine.js hasRadiusUnknown).
//
// THE radius operand of a row (radiusValue / addRadiusDerivative) and THE size term (sizeValue / addSizeGrad) live in ./radius-operand.js
// (TASK 1060: moved there, shared with #core/point-on-line.js, #core/tangent.js and #core/equal.js).

function idx(positions, jointIndex) { return jointIndex * 2; }

// THE mirror rows of ONE point pair (p, q) across the line through a and b (task 563, the symmetric constraint; every form uses it). With
// u = b - a and n = u turned -90 degrees / |u| (the normal of the cross product (w x u) / |u|), the reflection residual q - mirror(p) written
// in the line's own frame is
//   row 1   ((p - a) x u + (q - a) x u) / |u|   = (q - mirror(p)) . n   the signed distances of p and q sum to 0: their midpoint is on the line
//   row 2   (q - p) . u / |u|                   = (q - mirror(p)) . u/|u|   the segment pq is perpendicular to the line
// Both rows are world units and orthonormal in (p, q) (d/dp = [n, -u/|u|], d/dq = [n, u/|u|]), so the pair is as well-conditioned as a
// coincident whatever the line's length (an axis is 1 unit long, a sketch line any length); |q - mirror(p)| = hypot(row 1, row 2) is what
// the verifier measures. The line's ends take part (full derivative): a free symmetry line can move.
const mirrorPairError = (positions, a, b, p, q) => {
  const ax = positions[a*2], ay = positions[a*2+1], ux = positions[b*2] - ax, uy = positions[b*2+1] - ay;
  const lu = Math.hypot(ux, uy) || 1e-12;
  const px = positions[p*2] - ax, py = positions[p*2+1] - ay, qx = positions[q*2] - ax, qy = positions[q*2+1] - ay;
  return [((px * uy - py * ux) + (qx * uy - qy * ux)) / lu, ((qx - px) * ux + (qy - py) * uy) / lu];
};
const mirrorPairGrad = (positions, a, b, p, q, row1, row2) => {
  const ax = positions[a*2], ay = positions[a*2+1], ux = positions[b*2] - ax, uy = positions[b*2+1] - ay;
  const lu = Math.hypot(ux, uy) || 1e-12, lu3 = lu * lu * lu;
  const px = positions[p*2] - ax, py = positions[p*2+1] - ay, qx = positions[q*2] - ax, qy = positions[q*2+1] - ay;
  // row 1: (s x u) / |u| with s = (p - a) + (q - a):  d/ds = (uy, -ux) / |u|;  d/du = (-sy, sx) / |u| - (s x u) u / |u|^3
  const sx = px + qx, sy = py + qy, c1 = sx * uy - sy * ux;
  const g1ux = -sy / lu - c1 * ux / lu3, g1uy = sx / lu - c1 * uy / lu3;
  addGrad(row1, p, uy / lu, -ux / lu);
  addGrad(row1, q, uy / lu, -ux / lu);
  // s holds -2a (ds/da = -2 I) and u = b - a (du/da = -I, du/db = I)
  addGrad(row1, a, -2 * uy / lu - g1ux, 2 * ux / lu - g1uy);
  addGrad(row1, b, g1ux, g1uy);
  // row 2: (v . u) / |u| with v = q - p:  d/dv = u / |u|;  d/du = v / |u| - (v . u) u / |u|^3
  const vx = qx - px, vy = qy - py, d2 = vx * ux + vy * uy;
  const g2ux = vx / lu - d2 * ux / lu3, g2uy = vy / lu - d2 * uy / lu3;
  addGrad(row2, p, -ux / lu, -uy / lu);
  addGrad(row2, q, ux / lu, uy / lu);
  addGrad(row2, a, -g2ux, -g2uy);
  addGrad(row2, b, g2ux, g2uy);
};

// THE mirrored-point-ON-a-line row (task 572, the line form of symmetric): the reflection R of point q across the symmetry line s1-s2 lies on
// the line A-B. r = ((R - A) x v) / |v|, v = B - A, with R = s1 + 2 k u - w, w = q - s1, u = s2 - s1, k = (w . u) / |u|^2. One row per end of
// the second line: both ends on the mirror of the first line's INFINITE line (Fusion's two-line symmetry, measured), lengths free.
// World units like point_on_line; the reflection is an isometry, so d r / d q has unit length and the two rows of a line (one per end) are
// independent of each other's end: as well-conditioned as two point-on-line rows. (The pair rule does not fit: no point of the first line
// corresponds to an end of the second.) Full derivative on the symmetry line's ends and the first line's ends: they can move too.
const reflectAcross = (positions, s1, s2, q) => {
  const sx = positions[s1*2], sy = positions[s1*2+1], ux = positions[s2*2] - sx, uy = positions[s2*2+1] - sy;
  const l2 = (ux * ux + uy * uy) || 1e-24, wx = positions[q*2] - sx, wy = positions[q*2+1] - sy, k = (wx * ux + wy * uy) / l2;
  return { x: sx + 2 * k * ux - wx, y: sy + 2 * k * uy - wy, ux, uy, l2, wx, wy, k };
};
const mirrorOnLineError = (positions, s1, s2, q, a, b) => {
  const R = reflectAcross(positions, s1, s2, q);
  const ax = positions[a*2], ay = positions[a*2+1], vx = positions[b*2] - ax, vy = positions[b*2+1] - ay;
  return ((R.x - ax) * vy - (R.y - ay) * vx) / (Math.hypot(vx, vy) || 1e-12);
};
const mirrorOnLineGrad = (positions, s1, s2, q, a, b, row) => {
  const R = reflectAcross(positions, s1, s2, q);
  const ax = positions[a*2], ay = positions[a*2+1], vx = positions[b*2] - ax, vy = positions[b*2+1] - ay;
  const lv = Math.hypot(vx, vy) || 1e-12, wx = R.x - ax, wy = R.y - ay, r = (wx * vy - wy * vx) / lv;
  // the line A-B: point_on_line's derivative with the point R held
  const dd = (dvx, dvy) => (dvx * vx + dvy * vy) / lv;
  addGrad(row, a, ((-vy + wy) - r * dd(-1, 0)) / lv, ((-wx + vx) - r * dd(0, -1)) / lv);
  addGrad(row, b, ((-wy) - r * dd(1, 0)) / lv, ((wx) - r * dd(0, 1)) / lv);
  // through R: g = d r / d R = (vy, -vx) / |v|;  dR = ds1 + 2 dk u + 2 k du - dw,  dk = (dw . u + w . du) / |u|^2 - 2 k (u . du) / |u|^2
  const gx = vy / lv, gy = -vx / lv, gu = 2 * (gx * R.ux + gy * R.uy) / R.l2;
  addGrad(row, q, -gx + gu * R.ux, -gy + gu * R.uy);
  addGrad(row, s2, gu * (R.wx - 2 * R.k * R.ux) + 2 * R.k * gx, gu * (R.wy - 2 * R.k * R.uy) + 2 * R.k * gy);
  addGrad(row, s1, 2 * gx - 2 * R.k * gx + gu * (-R.ux - R.wx + 2 * R.k * R.ux), 2 * gy - 2 * R.k * gy + gu * (-R.uy - R.wy + 2 * R.k * R.uy));
};

// TASK 658: the pattern rows (#core/pattern.js patternOperands, engine.js maps them to dense indices).
const patternError = (params, positions) => (params.patternOps ? patternRowValues(params.patternOps,
  (i) => ({ x: positions[i*2], y: positions[i*2+1] }), (o) => radiusValue(positions, o.at, o.radius, o.rim, o.centre)) : []);
function patternJacobian(params, positions, outRows) {
  const ops = params.patternOps;
  if (!ops) return;
  const X = (i) => positions[i*2], Y = (i) => positions[i*2+1];
  const circular = ops.kind === 'circularPattern';
  // a direction's unit vector and, for a line, its ends and length (d u / d b = (I - u u^T) / L, d u / d a = -(that))
  const dirs = circular ? [] : ops.dirs.map((d) => {
    if (d.a === undefined) return { u: { x: d.x, y: d.y } };
    const dx = X(d.b) - X(d.a), dy = Y(d.b) - Y(d.a), L = Math.hypot(dx, dy) || 1e-12;
    return { a: d.a, b: d.b, L, u: { x: dx / L, y: dy / L } };
  });
  let k = 0;
  for (const r of ops.rows) {
    if (r.k === 'pt') {
      const rx = outRows[k], ry = outRows[k + 1];
      k += 2;
      addGrad(rx, r.q, 1, 0); addGrad(ry, r.q, 0, 1);
      if (circular) {
        // q - C - M (p - C), M = rotation by th:  d/dp = -M,  d/dC = M - I
        const co = Math.cos(r.th), si = Math.sin(r.th);
        addGrad(rx, r.p, -co, si); addGrad(ry, r.p, -si, -co);
        addGrad(rx, ops.centre, co - 1, -si); addGrad(ry, ops.centre, si, co - 1);
      } else {
        // q - p - t1 u1 - t2 u2
        addGrad(rx, r.p, -1, 0); addGrad(ry, r.p, 0, -1);
        dirs.forEach((d, n) => {
          if (d.a === undefined || !r.t[n]) return;
          const f = -r.t[n] / d.L, ux = d.u.x, uy = d.u.y;
          addGrad(rx, d.b, f * (1 - ux * ux), f * (-ux * uy)); addGrad(rx, d.a, -f * (1 - ux * ux), -f * (-ux * uy));
          addGrad(ry, d.b, f * (-ux * uy), f * (1 - uy * uy)); addGrad(ry, d.a, -f * (-ux * uy), -f * (1 - uy * uy));
        });
      }
      continue;
    }
    const row = outRows[k++];
    if (r.k === 'rad') {
      addRadiusDerivative(row, positions, 1, r.off.at, r.off.rim, r.off.centre);
      addRadiusDerivative(row, positions, -1, r.src.at, r.src.rim, r.src.centre);
      continue;
    }
    // 'ray': |W| th, th = atan2(A x W, A . W), A = M (p - cs) (M = the rotation, or I), W = q - cq: offset's 'ta' derivative with
    //   d/dW = th W / |W| + (-Wy, Wx) / |W|,  d/dA = |W| (Ay, -Ax) / |A|^2,  d/dp = M^T d/dA,  d/dcs = -M^T d/dA
    const co = circular ? Math.cos(r.th) : 1, si = circular ? Math.sin(r.th) : 0;
    const px = X(r.p) - X(r.cs), py = Y(r.p) - Y(r.cs), ax = co * px - si * py, ay = si * px + co * py;
    const wx = X(r.q) - X(r.cq), wy = Y(r.q) - Y(r.cq);
    const la2 = (ax * ax + ay * ay) || 1e-24, lw = Math.hypot(wx, wy) || 1e-12, th = Math.atan2(ax * wy - ay * wx, ax * wx + ay * wy);
    const gax = lw * ay / la2, gay = -lw * ax / la2, gwx = (th * wx - wy) / lw, gwy = (th * wy + wx) / lw;
    const gpx = co * gax + si * gay, gpy = -si * gax + co * gay;
    addGrad(row, r.q, gwx, gwy); addGrad(row, r.cq, -gwx, -gwy); addGrad(row, r.p, gpx, gpy); addGrad(row, r.cs, -gpx, -gpy);
  }
}

// TASK 789: the direction a distance between two joints ON each other is differentiated along (see distance computeJacobian): a 3-4-5 unit vector.
const COLLAPSED_DIRECTION = { x: 0.6, y: 0.8 };

export const Definitions = {
  // Distance constraint:
  //   joint-pair  (joints=[a,b], value):                  |a−b| − value
  //   radius      (joints=[center,rim], value):           |rim−center| − value     (synthesized from {shape, isRadius})
  //   line-line   (joints=[P,A,B], value, __lineLine):    |perp dist from P to line AB| − value
  //
  // The line-line case is engine-synthesized from {shapes:[s1,s2]} — P is one
  // endpoint of line 2, AB is line 1. Two parallel lines have constant
  // perpendicular distance, so a single point measure is sufficient when the
  // lines are also constrained parallel (which they typically are by shape
  // construction in CAD UIs); without that, this constraint pulls one endpoint
  // of line 2 toward the target distance from line 1.
  distance: {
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
      // s = params.dimSign (locked by the engine at first solve; +1 = b is right of / above-in-y of a).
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
    }
  },

  // Angle: the angle dimension between two line segments, value in degrees, in its measured sector (solver/angle-row.js angleRow, task 553).
  //
  // Near the answer the row is r = k (cross(u, v) · cos(t) − turn · dot(u, v) · sin(t)) = |u||v| sin(theta − alpha), t = value · π/180.
  // Special cases there:
  //   t = 0°  → r = k cross(u, v)         (same as parallel)
  //   t = 90° → r = −k turn dot(u, v)     (same as perpendicular, no branch lock)
  // Un-normalized — the residual scales with |u|·|v|, but the Jacobian is exact.
  angle: {
    rows: 1,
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

  // Symmetric (task 563, #core/symmetric.js): params.joints = [s1, s2 (the symmetry line), the nPairs mirrored pairs p, q (mirrorPair*: 2 rows
  // each), then the points-on-a-mirrored-line q, a1, a2 (mirrorOnLine*: 1 row each, task 572)] from engine.js; the circle form adds
  // params.terms = [size 1, size 2] and one row size 1 - size 2 (radii equal). 2 rows for points, 2 for lines (one per end of the second
  // line), 3 for circles / arcs (centres + radius).
  symmetric: {
    rows: (c, shapes) => symmetricRowCount(c, shapes),
    computeError: (params, positions) => {
      const j = params.joints || [], pairEnd = 2 + 2 * (params.nPairs || 0);
      const out = [];
      for (let k = 2; k + 1 < pairEnd; k += 2) out.push(...mirrorPairError(positions, j[0], j[1], j[k], j[k + 1]));
      for (let k = pairEnd; k + 2 < j.length; k += 3) out.push(mirrorOnLineError(positions, j[0], j[1], j[k], j[k + 1], j[k + 2]));
      if (params.terms) out.push(sizeValue(params.terms[0], positions) - sizeValue(params.terms[1], positions));
      return out;
    },
    computeJacobian: (params, positions, outRows) => {
      const j = params.joints || [], pairEnd = 2 + 2 * (params.nPairs || 0);
      let r = 0;
      for (let k = 2; k + 1 < pairEnd; k += 2, r += 2) mirrorPairGrad(positions, j[0], j[1], j[k], j[k + 1], outRows[r], outRows[r + 1]);
      for (let k = pairEnd; k + 2 < j.length; k += 3, r += 1) mirrorOnLineGrad(positions, j[0], j[1], j[k], j[k + 1], j[k + 2], outRows[r]);
      if (params.terms) { addSizeGrad(outRows[r], params.terms[0], 1, positions); addSizeGrad(outRows[r], params.terms[1], -1, positions); }
    }
  },

  // Offset (task 650, #core/offset.js): params.offsetRows = the stored constraint's rows (offsetOperands) with dense joint indices and, for a
  // radius, the radius operand { at, radius, rim, centre } (engine.js); params.value = the distance d, or params.dAt when the distance
  // is a free scalar unknown (dimensioned === false). The VALUES come from the one formula,
  // #core/offset.js offsetRowValues (the verifier reads the same); the derivatives are here, every operand taking part (a free source moves too).
  offset: {
    rows: (c, shapes) => offsetRowCount(c, shapes),
    scalarUnknown: (c, shapes) => !!c && c.dimensioned === false && offsetRowCount(c, shapes) > 0,
    validScalar: (v) => Number.isFinite(v) && v > 0,
    computeError: (params, positions) => offsetRowValues(params.offsetRows || [],
      params.dAt !== undefined ? positions[params.dAt] : (Number(params.value) || 0),
      (i) => ({ x: positions[i*2], y: positions[i*2+1] }), (o) => radiusValue(positions, o.at, o.radius, o.rim, o.centre)),
    computeJacobian: (params, positions, outRows) => {
      const X = (i) => positions[i*2], Y = (i) => positions[i*2+1];
      const dCol = params.dAt;
      let k = 0;
      for (const r of (params.offsetRows || [])) {
        if (r.k === 'cen') {
          addGrad(outRows[k], r.a, 1, 0); addGrad(outRows[k], r.b, -1, 0);
          addGrad(outRows[k + 1], r.a, 0, 1); addGrad(outRows[k + 1], r.b, 0, -1);
          k += 2; continue;
        }
        const row = outRows[k++];
        if (r.k === 'rad') {
          addRadiusDerivative(row, positions, 1, r.off.at, r.off.rim, r.off.centre);
          addRadiusDerivative(row, positions, -1, r.src.at, r.src.rim, r.src.centre);
          if (dCol !== undefined) row[dCol] += -r.sign;
        } else if (r.k === 'nl') {
          // (q - a) x u / |u|, u = b - a: point_on_line's full derivative
          const ux = X(r.b) - X(r.a), uy = Y(r.b) - Y(r.a), wx = X(r.q) - X(r.a), wy = Y(r.q) - Y(r.a), lu = Math.hypot(ux, uy) || 1e-12;
          const f = (wx * uy - wy * ux) / lu, dd = (dux, duy) => (dux * ux + duy * uy) / lu;
          addGrad(row, r.q, uy / lu, -ux / lu);
          addGrad(row, r.a, ((-uy + wy) - f * dd(-1, 0)) / lu, ((-wx + ux) - f * dd(0, -1)) / lu);
          addGrad(row, r.b, ((-wy) - f * dd(1, 0)) / lu, ((wx) - f * dd(0, 1)) / lu);
          if (dCol !== undefined) row[dCol] += -r.sign;
        } else if (r.k === 'tl') {
          // w . u / |u|, w = q - p, u = b - a:  d/dw = u / |u|,  d/du = w / |u| - (w . u) u / |u|^3
          const ux = X(r.b) - X(r.a), uy = Y(r.b) - Y(r.a), wx = X(r.q) - X(r.p), wy = Y(r.q) - Y(r.p), lu = Math.hypot(ux, uy) || 1e-12;
          const wu = wx * ux + wy * uy, lu3 = lu * lu * lu;
          const gux = wx / lu - wu * ux / lu3, guy = wy / lu - wu * uy / lu3;
          addGrad(row, r.q, ux / lu, uy / lu); addGrad(row, r.p, -ux / lu, -uy / lu);
          addGrad(row, r.a, -gux, -guy); addGrad(row, r.b, gux, guy);
        } else if (r.k === 'na') {
          // |q - c| - R(src) - sign d
          const dx = X(r.q) - X(r.c), dy = Y(r.q) - Y(r.c), l = Math.hypot(dx, dy) || 1e-12;
          addGrad(row, r.q, dx / l, dy / l); addGrad(row, r.c, -dx / l, -dy / l);
          addRadiusDerivative(row, positions, -1, r.src.at, r.src.rim, r.src.centre);
          if (dCol !== undefined) row[dCol] += -r.sign;
        } else if (r.k === 'ta') {
          // |B| th, th = atan2(A x B, A . B) (q on the RAY c -> p, task 654), A = p - c, B = q - c:
          //   d th/dB = (-By, Bx) / |B|^2,  d th/dA = (Ay, -Ax) / |A|^2  ->  d/dB = th B / |B| + (-By, Bx) / |B|,  d/dA = |B| (Ay, -Ax) / |A|^2
          const ax = X(r.p) - X(r.c), ay = Y(r.p) - Y(r.c), bx = X(r.q) - X(r.c), by = Y(r.q) - Y(r.c);
          const la2 = (ax * ax + ay * ay) || 1e-24, lb = Math.hypot(bx, by) || 1e-12, th = Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
          const gax = lb * ay / la2, gay = -lb * ax / la2, gbx = (th * bx - by) / lb, gby = (th * by + bx) / lb;
          addGrad(row, r.p, gax, gay); addGrad(row, r.q, gbx, gby); addGrad(row, r.c, -gax - gbx, -gay - gby);
        } else if (r.k === 'rl') {
          // |W| th, th = atan2(U x W, U . W) (q on the RAY from p along a -> b, task 656), U = b - a, W = q - p: the 'ta' derivative with A = U,
          // B = W:  d/dW = th W / |W| + (-Wy, Wx) / |W|,  d/dU = |W| (Uy, -Ux) / |U|^2
          const ux = X(r.b) - X(r.a), uy = Y(r.b) - Y(r.a), wx = X(r.q) - X(r.p), wy = Y(r.q) - Y(r.p);
          const lu2 = (ux * ux + uy * uy) || 1e-24, lw = Math.hypot(wx, wy) || 1e-12, th = Math.atan2(ux * wy - uy * wx, ux * wx + uy * wy);
          const gux = lw * uy / lu2, guy = -lw * ux / lu2, gwx = (th * wx - wy) / lw, gwy = (th * wy + wx) / lw;
          addGrad(row, r.q, gwx, gwy); addGrad(row, r.p, -gwx, -gwy); addGrad(row, r.b, gux, guy); addGrad(row, r.a, -gux, -guy);
        }
      }
    }
  },

  // Circular / rectangular pattern (task 658, #core/pattern.js): params.patternOps = the stored pattern's rows (patternOperands) with dense
  // indices (engine.js). The VALUES come from the one formula, #core/pattern.js patternRowValues (the verifier reads the same); the derivatives
  // are here (patternJacobian), every operand taking part (a free source, the centre and a direction line move too).
  circularPattern: { rows: (c, shapes) => patternRowCount(c, shapes), computeError: (p, x) => patternError(p, x), computeJacobian: (p, x, out) => patternJacobian(p, x, out) },
  rectangularPattern: { rows: (c, shapes) => patternRowCount(c, shapes), computeError: (p, x) => patternError(p, x), computeJacobian: (p, x, out) => patternJacobian(p, x, out) },

  // Mouse-spring: soft target used by InteractionSolver to represent a drag 'weak constraint'
  mouse_spring: {
    rows: 2,
    computeError: (params, positions) => {
      const pi = params.joints[0];
      const px = positions[pi*2], py = positions[pi*2+1];
      const tx = (params.value && params.value[0]) || 0;
      const ty = (params.value && params.value[1]) || 0;
      const w = Math.sqrt(params.stiffness || 1e4);
      return [ w * (px - tx), w * (py - ty) ];
    },
    computeJacobian: (params, positions, outRows) => {
      const pi = params.joints[0];
      const w = Math.sqrt(params.stiffness || 1e4);
      addGrad(outRows[0], pi, w, 0);
      addGrad(outRows[1], pi, 0, w);
    }
  },

  // TASK 1056: the rows of every constraint type DECLARED in #core/constraint-registry.js (its `solver` facet: rows, computeError,
  // computeJacobian, and operands when the stored record names shapes): parallel (#core/parallel.js), polygon (#core/polygon.js); TASK 1059:
  // perpendicular, collinear, horizontal, vertical, coincident. Written there once, never here.
  ...registryFacet('solver'),
};

// THE body point of a shape (task 538): in a BODY drag the mouse spring pulls the point of the shape that was GRABBED, fixed on the
// shape by ONE number computed once at pointer-down from the hit position (param). One entry per shape kind, declared as data:
//   param(P, hit)                the parameter of the grabbed point: P = the shape's joint positions [{x,y}] in shape.joints order
//   point(op, positions)         the body point [x, y] read from the solver positions (op.target = the spring's target, the cursor)
//   grad(op, positions, rows)    d(point)/d(variables): row 0 = d x, row 1 = d y, ACCUMULATED through addGrad / addRadiusDerivative
// op = { joints: dense joint indices of the shape (shape.joints order), param, target: [x, y] (the spring's target), radiusAt / radius /
// rimJoint (the radius operand, engine._radiusOperand: a circle's radius unknown, an arc's live |rim - centre|) }.
//   prefersHold                  indices into shape.joints held for the drag WHEN the body point can still follow the cursor with them
//                                held (engine.bodyDragTarget); released (least change) when it cannot. A temporary hold: solver rows
//                                only, nothing is written to the document.
// A kind with no entry has no body point (bezier: its control points are shape data, not solver unknowns): its body drag keeps the
// joint drag targets of every member (selection-tools.js).
// The rim point on the TARGET's ray from the centre: P = C + r u, u = (target - C) / |target - C| (the grab angle `param` when the target
// sits on the centre), r = the circle's radius unknown or the arc's live radius. Its angle follows the cursor (like Fusion), so P - target
// = (r - |target - C|) u: the spring makes the circle / arc pass through the cursor. dP/dC = I - (r / d)(I - u u^T), dP/dr = u.
const rimDir = (op, positions) => {
  const c = op.joints[0], dx = op.target[0] - positions[c*2], dy = op.target[1] - positions[c*2+1], d = Math.hypot(dx, dy);
  return d > 0 ? { ux: dx / d, uy: dy / d, d } : { ux: Math.cos(op.param), uy: Math.sin(op.param), d: 0 };
};
const RIM_POINT = {
  // A rim drag changes the RADIUS and keeps the CENTRE (joints[0]) whenever the constraints allow it (owner 2026-11-12, like Fusion).
  prefersHold: [0],
  // A rim point depends on the cursor's ray (rimDir): projecting rank-1 pulls onto f.dir keeps tangential flings on fixed-end arcs bounded.
  projectRank1: true,
  param: (P, hit) => Math.atan2(hit.y - P[0].y, hit.x - P[0].x),
  point: (op, positions) => {
    const c = op.joints[0], r = radiusValue(positions, op.radiusAt, op.radius, op.rimJoint, c), { ux, uy } = rimDir(op, positions);
    return [positions[c*2] + r * ux, positions[c*2+1] + r * uy];
  },
  grad: (op, positions, rows) => {
    const c = op.joints[0], r = radiusValue(positions, op.radiusAt, op.radius, op.rimJoint, c), { ux, uy, d } = rimDir(op, positions);
    const k = d > 0 ? r / d : 0;
    addGrad(rows[0], c, 1 - k * (1 - ux * ux), k * ux * uy);
    addGrad(rows[1], c, k * ux * uy, 1 - k * (1 - uy * uy));
    addRadiusDerivative(rows[0], positions, ux, op.radiusAt, op.rimJoint, c);
    addRadiusDerivative(rows[1], positions, uy, op.radiusAt, op.rimJoint, c);
  },
};
export const BODY_POINTS = {
  // a fixed fraction t along the line: P = (1 - t) A + t B (t = the hit projected on AB, 0..1)
  line: {
    prefersHold: [],   // a line translates: nothing held
    param: (P, hit) => {
      const ux = P[1].x - P[0].x, uy = P[1].y - P[0].y, l2 = ux * ux + uy * uy;
      return l2 > 0 ? Math.min(1, Math.max(0, ((hit.x - P[0].x) * ux + (hit.y - P[0].y) * uy) / l2)) : 0.5;
    },
    point: (op, positions) => {
      const a = op.joints[0], b = op.joints[1], t = op.param;
      return [(1 - t) * positions[a*2] + t * positions[b*2], (1 - t) * positions[a*2+1] + t * positions[b*2+1]];
    },
    grad: (op, positions, rows) => {
      const a = op.joints[0], b = op.joints[1], t = op.param;
      addGrad(rows[0], a, 1 - t, 0); addGrad(rows[0], b, t, 0);
      addGrad(rows[1], a, 0, 1 - t); addGrad(rows[1], b, 0, t);
    },
  },
  circle: RIM_POINT,
  arc: RIM_POINT,
};

// Backwards-compatible aliases (camelCase <-> snake_case): the solver's snake_case name of the point-on-line Definition (TASK 1060: declared
// in #core/point-on-line.js, spread above as Definitions.pointOnLine) and the camelCase name of the drag spring, so a lookup works with either.
Definitions.point_on_line = Definitions.pointOnLine;
Definitions.mouseSpring = Definitions.mouse_spring;
