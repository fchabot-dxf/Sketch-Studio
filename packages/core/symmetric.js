// packages/core/symmetric.js - task 563: the SYMMETRIC constraint (like Fusion's Symmetric: entity 1, entity 2, then the symmetry line).
// PURE (no DOM). THE one reader of a stored symmetric constraint: the solver rows (engine.js / definitions.js), the verifier, the creation
// placement, the renderer's glyphs and the tool all resolve it here. TASK 1062: the type DECLARED ONCE, its entry SYMMETRIC_TYPE (read through
// #core/constraint-registry.js, the entry shape documented there): the stored record, the duplicate test, the solver rows (the mirror rows,
// moved verbatim from solver/definitions.js) and their operands (moved verbatim from engine.js), the drag's held symmetry line, the verifier, the
// ConstraintManager's refusals, the transform effect, the glyph, the names, the Design panel row and what a trim does to a mirror pair.
//
// Stored forms (constants.js CONSTRAINT_TYPES.SYMMETRIC), `line` = the symmetry line (any sketch line, a construction line, or an axis
// ref_axis_x / ref_axis_y of #core/reference-lines.js):
//   points   { joints: [p, q], line }                    p and q mirror across the line
//   lines    { shapes: [l1, l2], line }                  the INFINITE lines mirror (task 572, like Fusion, measured): both ends of l2 lie on the
//                                                        mirror image of l1's line; the lengths and where each segment sits on its line stay free
//   circles  { shapes: [c1, c2], line }                  the centres mirror and the radii are equal (circles or arcs)
// Two rules (definitions.js): the point-PAIR rule (q - mirror(p) = 0: points, circle centres) and the point-ON-MIRRORED-LINE rule (the
// distance of mirror(q) from l1's line = 0, once per end q of l2: lines), plus the size equality of the circle form.
// A file saved by task 563 stored the line form with its end pairs { joints: [p1, q1, p2, q2], shapes, line }: the joints are dropped where a
// stored constraint becomes one (constraints.js createConstraint), so it loads as this form.
import { getCoincidentJoints } from './joints.js';
import { CONSTRAINT_TYPES } from './constants.js';
import { getDist } from './geometry.js';
import { addGrad } from './solver/grad.js';
import { sizeValue, addSizeGrad } from './solver/radius-operand.js';

const isLine = (s) => !!s && s.type === 'line' && Array.isArray(s.joints) && s.joints.length >= 2;
const isCirc = (s) => !!s && (s.type === 'circle' || s.type === 'arc') && Array.isArray(s.joints) && s.joints.length >= 1;
const find = (shapes, id) => (shapes && id != null ? shapes.find(s => s && s.id === id) || null : null);

// The operands of a symmetric constraint: { form, line: [a, b] (the symmetry line's joint ids), pairs: [[p, q], ...] (joint ids that mirror),
// onLine: [[q, a1, a2], ...] (joint q whose mirror lies on the line through a1, a2), sizes: [shape1, shape2] | null (the circle form's radius
// equality) } or null when it cannot be resolved (a missing shape, a wrong kind).
export function symmetricOperands(c, shapes) {
  if (!c || !c.line) return null;
  const L = find(shapes, c.line);
  if (!isLine(L)) return null;
  const line = [L.joints[0], L.joints[1]];
  if (Array.isArray(c.shapes) && c.shapes.length === 2) {
    const s1 = find(shapes, c.shapes[0]), s2 = find(shapes, c.shapes[1]);
    if (isLine(s1) && isLine(s2)) return { form: 'lines', line, pairs: [], onLine: s2.joints.slice(0, 2).map(q => [q, s1.joints[0], s1.joints[1]]), sizes: null };
    if (isCirc(s1) && isCirc(s2)) return { form: 'circles', line, pairs: [[s1.joints[0], s2.joints[0]]], onLine: [], sizes: [s1, s2] };
    return null;
  }
  if (Array.isArray(c.joints) && c.joints.length === 2) return { form: 'points', line, pairs: [[c.joints[0], c.joints[1]]], onLine: [], sizes: null };
  return null;
}

// Solver rows of a constraint: 2 per mirrored pair, 1 per point on a mirrored line, + 1 for the radius equality (0 when unresolved).
// Points 2, lines 2, circles / arcs 3.
export function symmetricRowCount(c, shapes) {
  const o = symmetricOperands(c, shapes);
  return o ? 2 * o.pairs.length + o.onLine.length + (o.sizes ? 1 : 0) : 0;
}

// The mirror image of the point X across the line through a and b (a degenerate line leaves X where it is).
export function mirrorPoint(X, a, b) {
  const ux = b.x - a.x, uy = b.y - a.y, l2 = ux * ux + uy * uy;
  if (!(l2 > 0)) return { x: X.x, y: X.y };
  const k = ((X.x - a.x) * ux + (X.y - a.y) * uy) / l2;
  const fx = a.x + k * ux, fy = a.y + k * uy;
  return { x: 2 * fx - X.x, y: 2 * fy - X.y };
}

// The residual the verifier reports (world units): the largest |q - mirror(p)| over the pairs, the largest distance of a mirrored point from its
// line, and the radius difference of the circle form. Exactly the solver rows' zero set (definitions.js mirrorPair* / mirrorOnLine*).
export function symmetricResidual(c, joints, shapes, radiusOf) {
  const o = symmetricOperands(c, shapes);
  if (!o) return 0;
  const a = joints.get(o.line[0]), b = joints.get(o.line[1]);
  if (!a || !b) return 0;
  let worst = 0;
  for (const [p, q] of o.pairs) {
    const P = joints.get(p), Q = joints.get(q);
    if (!P || !Q) return 0;
    const m = mirrorPoint(P, a, b);
    worst = Math.max(worst, Math.hypot(Q.x - m.x, Q.y - m.y));
  }
  for (const [q, l1, l2] of o.onLine) {
    const Q = joints.get(q), A = joints.get(l1), B = joints.get(l2);
    if (!Q || !A || !B) return 0;
    const m = mirrorPoint(Q, a, b), ux = B.x - A.x, uy = B.y - A.y, lu = Math.hypot(ux, uy) || 1e-12;
    worst = Math.max(worst, Math.abs(((m.x - A.x) * uy - (m.y - A.y) * ux) / lu));
  }
  if (o.sizes) worst = Math.max(worst, Math.abs(radiusOf(o.sizes[0]) - radiusOf(o.sizes[1])));
  return worst;
}

// The one reason below that is a conflict with the sketch (the user sees the over-constrained notice); the others are an invalid pick.
export const SYMMETRIC_FIXED_REASON = 'the points are fixed and not symmetric';

// Why a symmetric constraint cannot exist at all, before any solve (ConstraintManager._mathPreCheck), or null. `fixed(id)` says whether a
// joint cannot move, `tol` the distance under which two points count as one. The two entities must be two different things of one family,
// and the symmetry line must not be one of them.
export function symmetricImpossible(c, joints, shapes, constraints, fixed, tol) {
  const o = symmetricOperands(c, shapes);
  if (!o) return 'pick two points, two lines or two circles / arcs, then a line';
  if (o.form === 'points') {
    const [p, q] = o.pairs[0];
    if (p === q || getCoincidentJoints(p, constraints).has(q)) return 'the two entities are the same point';
  } else if (c.shapes[0] === c.shapes[1]) return `the two entities are the same ${o.form === 'lines' ? 'line' : 'circle'}`;
  if (Array.isArray(c.shapes) && c.shapes.includes(c.line)) return 'the symmetry line cannot be one of the two entities';
  // everything fixed and not mirrored: nothing can move to satisfy it
  const all = [...o.line, ...o.pairs.flat(), ...o.onLine.flat()];
  if (!o.sizes && all.every(fixed) && symmetricResidual(c, joints, shapes, () => 0) > tol) return SYMMETRIC_FIXED_REASON;
  return null;
}

// ---------------------------------------------------------------------------------------------------------- the solver rows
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


// ---------------------------------------------------------------------------------------------------------- the declared type
export const SYMMETRIC_TYPE = Object.freeze({
  type: CONSTRAINT_TYPES.SYMMETRIC,
  label: 'Symmetric',
  icon: '⇹',
  structural: true,

  // two points { joints: [p, q] } or two shapes { shapes: [s1, s2] }, and the symmetry line (moved verbatim from ConstraintManager.validateParams)
  validate: (params) => !!params.line && ((Array.isArray(params.shapes) && params.shapes.length === 2)
    || (!params.shapes && Array.isArray(params.joints) && params.joints.length === 2)),
  // task 563: points { joints: [p, q], line }; lines and circles / arcs { shapes, line }. Fields in this one order (byte-stable saves). Task 572:
  // the line form mirrors the infinite lines, so it has no end pairs; the joints a task-563 file stored with two lines ([p1, q1, p2, q2]) are
  // dropped here, where every stored constraint (load, undo, paste) becomes one. (Moved verbatim from constraints.js createConstraint.)
  record: (params) => {
    if (!params.line) return null;
    if (Array.isArray(params.shapes) && params.shapes.length === 2) return { type: CONSTRAINT_TYPES.SYMMETRIC, shapes: params.shapes.slice(), line: params.line };
    if (Array.isArray(params.joints) && params.joints.length === 2) return { type: CONSTRAINT_TYPES.SYMMETRIC, joints: params.joints.slice(), line: params.line };
    return null;
  },
  // the same symmetry line and the same two entities, in either pick order (moved verbatim from constraints.js hasConstraint)
  same: (c, params) => {
    if (c.line !== params.line) return false;
    const pair = (x) => (Array.isArray(x.shapes) && x.shapes.length === 2 ? x.shapes : Array.isArray(x.joints) && x.joints.length === 2 ? x.joints : null);
    const a = pair(c), b = pair(params);
    return !!(a && b && ((a[0] === b[0] && a[1] === b[1]) || (a[0] === b[1] && a[1] === b[0])));
  },
  // the ConstraintManager's lookup of the one it just added: the newest symmetric (as before task 1062)
  justAdded: () => true,
  // the two entities (points, or shapes) and the symmetry line
  geometry: (c) => ({ joints: c.joints || [], shapes: [...(c.shapes || []), ...(c.line ? [c.line] : [])] }),
  // the ConstraintManager's math pre-check (_mathPreCheck): why it cannot exist at all (symmetricImpossible); a reason other than
  // SYMMETRIC_FIXED_REASON is an invalid PICK, told as such ("Symmetric rejected - the two entities are the same point"), not a conflict with the
  // sketch; and it is refused when the sketch already determines it (the engine's rank test: already symmetric, or a contradiction)
  impossible: (params, ctx) => symmetricImpossible(params, ctx.joints, ctx.shapes, ctx.constraints, ctx.fixed, ctx.tol),
  pickRefusal: (reason) => reason !== SYMMETRIC_FIXED_REASON,
  refuseRedundant: true,

  // Symmetric (task 563, #core/symmetric.js): params.joints = [s1, s2 (the symmetry line), the nPairs mirrored pairs p, q (mirrorPair*: 2 rows
  // each), then the points-on-a-mirrored-line q, a1, a2 (mirrorOnLine*: 1 row each, task 572)] from engine.js; the circle form adds
  // params.terms = [size 1, size 2] and one row size 1 - size 2 (radii equal). 2 rows for points, 2 for lines (one per end of the second
  // line), 3 for circles / arcs (centres + radius).
  solver: {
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
    },
    // the operands (moved verbatim from engine.js _assemble): ONE operand reader (symmetricOperands) -> joints [line s1, line s2, the mirrored
    // pairs (nPairs), the points on a mirrored line (task 572: q, a1, a2 each)] and, for circles / arcs, the two size terms of the radius
    // equality. Unresolved -> no joints: the rows above return none (and counted none).
    ownOperands: (c, ctx) => {
      const params = {};
      const o = symmetricOperands(c, ctx.shapes);
      params.joints = o ? [...o.line, ...o.pairs.flat(), ...o.onLine.flat()].map(id => ctx.jointIndex.get(id)) : [];
      params.nPairs = o ? o.pairs.length : 0;
      if (o && o.sizes) params.terms = o.sizes.map(sh => ctx.sizeTerm(sh));
      return params;
    },
    // UX-10 / B-12d (engine.js _mirrorLineDragHolds): a FREE symmetry line holds still in a drag unless it is the line being dragged: the line
    // and its two joints, or null (unresolved)
    dragHolds: (c, shapes) => { const o = symmetricOperands(c, shapes); return o && o.line ? { line: c.line, joints: o.line } : null; },
  },

  // task 563: the largest |q - mirror(p)| over the mirrored pairs (+ the radius difference of the circle form): the solver rows' zero set (moved
  // verbatim from constraint-verifier.js)
  residual: (c, joints, shapes) => symmetricResidual(c, joints, shapes, (s) => {
    if (typeof s.radius === 'number') return s.radius;
    const center = joints.get(s.joints[0]), rim = joints.get(s.joints[1]);
    return center && rim ? getDist(center, rim) : 0;
  }),

  // TASK 1068: its creation PLACEMENT group (#core/creation-placement.js placementKey: the fitted who-moves table's key; moved verbatim from
  // placementKey's case)
  placement: Object.freeze({ key: (c, q) => (symmetricOperands(c, q.shapes) ? 'symmetric' : null) }),
  transform: Object.freeze({ rotate: 'keep', scale: 'keep' }),
  // what creation-placement.js constraintOperands reads (moved verbatim from there): the mirrored joints, the circles whose radius unknown it
  // reads, and its REFERENCES (the symmetry line stays, as the symmetric placement keeps it, task 563)
  reads: (c, shapes, hasRadiusUnknown) => {
    const joints = [], circles = [], references = [];
    const o = symmetricOperands(c, shapes);
    if (o) {
      for (const p of o.pairs) for (const j of p) joints.push(j);
      for (const [q, a1, a2] of o.onLine) { joints.push(q); joints.push(a1); joints.push(a2); }
      for (const s of o.sizes || []) if (hasRadiusUnknown(s)) circles.push(s.id);
      for (const j of o.line) references.push(j);
    }
    return { joints, circles, references };
  },
  // task 563: the Design panel row names the two entities, then "about" the symmetry line (#ui/geometry-labels.js)
  aboutLine: (c) => c.line || null,
  // TASK 1018 (R2-03): a trim's removed end turns a mirror pair into the line form (trim.js keepLineConstraints; transferMirrorPairs below, moved
  // verbatim from trim.js)
  trimEnds: (state, lineId, gone, kept) => transferMirrorPairs(state, lineId, gone, kept),
  // one glyph on EACH entity, like Fusion (the symmetry line has none): glyph.entities(c, shapes) -> { shapes: [s1, s2] } (a line, a circle, an
  // arc: each at its shape's anchor) or { points: [p, q], line: [a, b] } (each point beside itself, away from the line), or null
  glyph: Object.freeze({
    id: 'glyph-symmetric', anchor: 'eachEntity',
    entities: (c, shapes) => {
      const o = symmetricOperands(c, shapes);
      if (!o) return null;
      return o.form !== 'points' ? { shapes: c.shapes.slice() } : { points: o.pairs[0].slice(), line: o.line.slice() };
    },
  }),
});

/**
 * TASK 1018 (R2-03): Mirror ties a mirrored line to its original by its two END pairs (point symmetric { joints: [p, p'], line }: Fusion's,
 * #core/mirror.js), nothing else. When Trim removes one of those ends, its pair would go with it and leave the copy free to turn. The two
 * lines WERE mirror images (both end pairs about the same line), so they stay mirror images AS LINES: the removed end's pair becomes the line
 * form { shapes: [this line, the other], line } (#core/symmetric.js: the infinite lines mirror; where each segment ends stays free, so each
 * keeps its own cut). Only when the other line's other end is the mirror of this line's kept end: a lone pair names no line, and goes as before.
 */
function transferMirrorPairs(state, lineId, gone, kept) {
  if (!gone.length || !kept.length || !Array.isArray(state.constraints)) return;
  const isPair = (c) => c && c.type === CONSTRAINT_TYPES.SYMMETRIC && c.line && Array.isArray(c.joints) && c.joints.length === 2;
  const pairOf = (p, q, line) => state.constraints.some((c) => isPair(c) && c.line === line && c.joints.includes(p) && c.joints.includes(q));
  const linesForm = (s1, s2, line) => state.constraints.some((c) => c && c.type === CONSTRAINT_TYPES.SYMMETRIC && c.line === line
    && Array.isArray(c.shapes) && c.shapes.includes(s1) && c.shapes.includes(s2));
  for (const c of state.constraints.filter(isPair)) {
    const g = gone.find((j) => c.joints.includes(j));
    if (!g) continue;
    const q = c.joints.find((j) => j !== g);
    const other = state.shapes.find((s) => s && s.type === 'line' && s.id !== lineId && Array.isArray(s.joints) && s.joints.includes(q));
    if (!other) continue;
    const q2 = other.joints.find((j) => j !== q);
    if (!kept.some((k) => pairOf(k, q2, c.line)) || linesForm(lineId, other.id, c.line)) continue;
    state.constraints.push({ type: CONSTRAINT_TYPES.SYMMETRIC, shapes: [lineId, other.id], line: c.line });
  }
}
