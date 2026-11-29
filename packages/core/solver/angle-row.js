// packages/core/solver/angle-row.js - TASK 1059: THE angle row and THE right-angle row, written ONCE. PURE (imports only the angle sector reader):
// the solver Definitions (solver/definitions.js: the angle constraint, a tangent at a shared end) and the constraint-type modules
// (#core/perpendicular.js: the perpendicular's row) read them from here. Moved verbatim from definitions.js (no import cycle: a type module
// cannot import definitions.js, which reads the declared types through #core/constraint-registry.js).

import { angleSectorOf } from '../angle-sector.js';

// THE angle row (task 553): the measured SECTOR (#core/angle-sector.js: rays of line 1 and line 2 + the way it turns) holds the CCW angle
// alpha from u (line 1's direction) to v (line 2's) at  turn * value + (ray1 != ray2 ? 180 : 0)  modulo 360. With k = ray1 * ray2 = +-1:
//   S = |u||v| sin(theta - alpha) = k (cross cos t - turn dot sin t),   C = |u||v| cos(theta - alpha) = k (dot cos t + turn cross sin t)
// (t = value in radians; written with cos t / sin t of the VALUE so a sector-less or task-543 row is the same floating-point row as before,
// up to its sign). Where C >= 0 (within 90 degrees of the target) the residual is S: exactly the row of every build before this one, so a
// solve near the answer is unchanged. Where C < 0 that row would pull to the OPPOSITE ray (theta = alpha + 180, the modulo-180 twin); the
// residual continues monotonically instead,  r = 2 sgn(S) |u||v| - S  (|r| grows from |u||v| at 90 degrees to 2|u||v| at 180), so the only
// zero is theta == alpha: a 190 degree dimension is not satisfied by the 10 or 170 degree pose. Continuous (C1) at C = 0; it jumps only at
// the exactly opposite pose, which is no solution either way.
const angleRow = (params, ux, uy, vx, vy) => {
  const { ray1, ray2, turn } = angleSectorOf(params);
  const k = ray1 * ray2;
  const t = ((Number(params.value) || 0) * Math.PI) / 180;
  const ct = Math.cos(t), st = turn * Math.sin(t);
  const cross = ux * vy - uy * vx, dot = ux * vx + uy * vy;
  const S = k * (cross * ct - dot * st), C = k * (dot * ct + cross * st);
  return { k, ct, st, S, C, far: C < 0, sgn: S < 0 ? -1 : 1, lu: Math.hypot(ux, uy), lv: Math.hypot(vx, vy) };
};

// THE angle row's value and derivatives (the angle constraint; a branch-locked perpendicular is this row at 90 degrees, rightAngleRow):
// r = S = k (cross ct - dot st) where the pair is on the sector's side (C >= 0), else folded: 2 sgn(S) |u||v| - S.
export const angleGrad = (params, ux, uy, vx, vy) => {
  const g = angleRow(params, ux, uy, vx, vy);
  const { k, ct, st } = g;
  // S = k (cross·ct − dot·st)
  // ∂cross/∂(ux,uy) = (vy, −vx); ∂dot/∂(ux,uy) = (vx, vy)
  // ∂cross/∂(vx,vy) = (−uy, ux); ∂dot/∂(vx,vy) = (ux, uy)
  let drdux = k * ( vy * ct - vx * st);
  let drduy = k * (-vx * ct - vy * st);
  let drdvx = k * (-uy * ct - ux * st);
  let drdvy = k * ( ux * ct - uy * st);
  if (g.far) {
    // r = 2 sgn(S) |u||v| − S:  ∂(|u||v|)/∂u = |v| u/|u|,  ∂(|u||v|)/∂v = |u| v/|v|
    const lu = g.lu || 1e-12, lv = g.lv || 1e-12, w = 2 * g.sgn;
    drdux = w * lv * ux / lu - drdux;
    drduy = w * lv * uy / lu - drduy;
    drdvx = w * lu * vx / lv - drdvx;
    drdvy = w * lu * vy / lv - drdvy;
  }
  return { r: g.far ? 2 * g.sgn * g.lu * g.lv - g.S : g.S, gu: [drdux, drduy], gv: [drdvx, drdvy] };
};

// THE right angle of two vectors u and v (task 1038): ONE row for the perpendicular constraint and for a tangent at a shared end
// (#core/tangent.js sharedEndTangent). Returns its value r and the derivatives gu = dr/du, gv = dr/dv.
//   no branch:   r = u . v   (zero at +90 or -90 degrees)
//   branch +-1:  the turn from u to v is locked to that sign: it IS the angle constraint's row (angleGrad) at 90 degrees with that turn,
//                regular at the solution and folded on the other half-plane, so the mirrored right angle is no solution. (The old
//                branched row u x v - branch |u||v| is never above 0 and touches 0 at the solution: a double root, its derivative vanishes
//                there, so the DOF counted a perpendicular that holds as free and the solve stopped short of 90 degrees: BUG-380, audit
//                1037 N-A.)
export const rightAngleRow = (ux, uy, vx, vy, branch) => ((branch !== 1 && branch !== -1)
  ? { r: ux * vx + uy * vy, gu: [vx, vy], gv: [ux, uy] }
  : angleGrad({ value: 90, sector: { ray1: 1, ray2: 1, turn: branch } }, ux, uy, vx, vy));
