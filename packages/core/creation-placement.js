// TASK 525 -- WHO MOVES at constraint creation, like Fusion (owner ruling 2026-11-12: "do it like Fusion").
//
// One mechanism, three declared parts:
//   1. holdClass(): ONE classifier, operand -> hold class ("line:free", "line:hv+pinned", "circle:sized", "point:fixed", ...), derived from the
//      solver (engine.jointFreedom: which joints / radii can still move) and the constraints on the operand.
//   2. WHO_MOVES (./creation-placement-table.js): per table key the order of the hold classes, lowest tier gives way first, and the tie
//      rule (which pick gives way when both are in one tier or a class is not ranked; Fusion's usual: the second, the first pick stays).
//      The table is DATA generated from the recorded Fusion cells by scripts/fusion-oracle/fit-placement-table.mjs (a test asserts the
//      module equals the script's output).
//   3. PLACE (below): per table key, which operands are the first / second pick and the motion that places the mover: ONE similarity
//      (rotate / scale about a pivot, or a translation) of the mover's body, its held points staying and coincident partners outside the
//      body dragged along; or (SOLVE_ALONE) the least-change solve of the mover with the anchor frozen. A placement counts only when it
//      satisfies the new constraint and leaves every existing driving constraint as satisfied as it was; otherwise the other operand is
//      tried; if neither can, the solve starts from the giving operand's placement and repairs the rest (TASK 1052: from the other
//      operand's placement when the solve can finish only from that one, startTheSolveFinishes).
// The solver rows are not touched: the placement only chooses the pose the solve starts from.
import { CONSTRAINT_TYPES as T, AXIS_SNAP_TARGETS } from './constants.js';
import { measureResidual, measureShapeSizes, findCollapsedShape, unsatisfiedConstraints } from './constraint-verifier.js';
import { snapshotSolverState, restoreSolverState, hasRadiusUnknown } from './solver/engine.js';
import { SolverConfig } from './solver-config.js';
import { WHO_MOVES } from './creation-placement-table.js';
import { symmetricOperands, mirrorPoint } from './symmetric.js';
import { isPatternConstraint, patternCopyOperands } from './pattern.js';
import { getCoincidentJoints } from './joints.js';
import { findShapeById, referenceView } from './reference-lines.js';
import { isPointLineDistance, arcSweepMidpoint } from './geometry.js';
import { rigidBlocks } from './group-model.js';
import { constraintType } from './constraint-registry.js'; // TASK 1056: the declared constraint types (their `bodyJoints` facet)

const EPS_SAT = 1e-6;     // a residual at or below this (mm or rad) is satisfied
const EPS_WORSE = 1e-7;   // a placement may not raise an existing constraint's residual by more than this
const EPS_POS = 1e-9;     // a held point "stays" when it moves less than this

const isDriving = (c) => !!c && !c.isDriven && !c.driven;
const shapeOf = (state, id) => state.shapes.find(s => s.id === id) || null;
const isCirc = (s) => !!s && (s.type === 'circle' || s.type === 'arc');
const isLine = (s) => !!s && s.type === 'line' && Array.isArray(s.joints) && s.joints.length >= 2;
const samePair = (j, a, b) => Array.isArray(j) && j.length >= 2 && ((j[0] === a && j[1] === b) || (j[0] === b && j[1] === a));
const lineOfPair = (state, a, b) => state.shapes.find(s => isLine(s) && samePair(s.joints, a, b)) || null;
const pos = (state, id) => { const j = state.joints.get(id); return j ? { x: j.x, y: j.y } : null; };
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const len = (v) => Math.hypot(v.x, v.y);
const ang = (v) => Math.atan2(v.y, v.x);
const wrapPi = (a) => { let x = a; while (x <= -Math.PI) x += 2 * Math.PI; while (x > Math.PI) x -= 2 * Math.PI; return x; };
const halfTurn = (a) => { let x = wrapPi(a); if (x > Math.PI / 2) x -= Math.PI; else if (x <= -Math.PI / 2) x += Math.PI; return x; };   // a line turn, mod 180, in (-90, 90]
const radiusOf = (state, s) => (typeof s.radius === 'number' ? s.radius : len(sub(pos(state, s.joints[1]), pos(state, s.joints[0]))));

// ---------------------------------------------------------------------------------------------------------- 1. the classifier
// The solver's view of what can still move: one jointFreedom() per creation (nullspace of the constraint Jacobian).
export function freedomOf(state) { return state.engine.jointFreedom(); }
const jointFree = (fr, id) => (fr.freedom.get(id) || 0) > 0;

// Operand = { kind: 'shape', id } | { kind: 'joint', id }. The shape a picked point belongs to (a drawn shape before a construction one).
function ownerShape(state, jointId) {
  const owners = state.shapes.filter(s => Array.isArray(s.joints) && s.joints.includes(jointId));
  return owners.find(s => !s.isConstruction) || owners[0] || null;
}

// Hold class of a shape: family + the features that hold it, in a fixed order. "full" = no joint (and no radius) of it can move.
function shapeClass(state, fr, sh) {
  const family = isLine(sh) ? 'line' : sh.type;
  const js = sh.joints || [];
  const pinned = js.filter(id => !jointFree(fr, id)).length;
  const radiusHeld = sh.type !== 'circle' || !fr.radiusFree.has(sh.id);
  if (js.length && pinned === js.length && radiusHeld) return family + ':full';
  const cs = state.constraints.filter(isDriving);
  const f = [];
  if (isLine(sh) && cs.some(c => (c.type === T.HORIZONTAL || c.type === T.VERTICAL) && samePair(c.joints, js[0], js[1]))) f.push('hv');
  // a fixed point the shape passes through that is not one of its own joints (a line centred on the origin, a line through a fixed point)
  if (cs.some(c => (c.type === T.MIDPOINT && isLine(sh) && samePair(c.joints, js[0], js[1]) && !jointFree(fr, c.joints[2]))
    || (c.type === T.POINT_ON_LINE && c.shape === sh.id && !js.includes(c.joint) && !jointFree(fr, c.joint)))) f.push('centred');
  if (pinned) f.push('pinned');
  if (cs.some(c => c.type === T.DISTANCE && ((c.isRadius && c.shape === sh.id)
    || (!c.isRadius && isLine(sh) && (c.dimMode || 'aligned') === 'aligned' && c.joints && c.joints.length === 2 && samePair(c.joints, js[0], js[1]))))) f.push('sized');
  // attached: own joints (still free) shared with another shape or coincident with a joint of another shape
  const attached = js.filter(id => jointFree(fr, id) && (
    state.shapes.some(o => o !== sh && Array.isArray(o.joints) && o.joints.includes(id))
    || cs.some(c => c.type === T.COINCIDENT && Array.isArray(c.joints) && c.joints.includes(id)
      && c.joints.some(o => o !== id && !js.includes(o) && state.shapes.some(t => t !== sh && Array.isArray(t.joints) && t.joints.includes(o)))))).length;
  if (attached === 1) f.push('corner'); else if (attached >= 2) f.push('chain');
  return family + ':' + (f.length ? f.join('+') : 'free');
}

// THE classifier. A picked point that cannot move is "point:fixed"; otherwise a point takes the class of the shape it belongs to.
export function holdClass(state, fr, op) {
  if (op.kind === 'shape') { const sh = shapeOf(state, op.id); return sh ? shapeClass(state, fr, sh) : 'unknown'; }
  if (!jointFree(fr, op.id)) return 'point:fixed';
  const sh = ownerShape(state, op.id);
  return sh ? shapeClass(state, fr, sh) : 'point:free';
}

// ---------------------------------------------------------------------------------------------------------- 3. the placements
// The mover's body, by mode: 'shape' = its shape(s) and everything that shares a joint with them; 'component' = also what is coincident
// with one of its joints (a rectangle / polyline saved before task 1045, glued by coincidents; a new one SHARES its corners, so its 'shape' body
// is the whole outline already). Never crossing into the anchor.
function bodyOf(state, op, anchorJoints, mode) {
  const coincident = mode === 'component' ? state.constraints.filter(c => isDriving(c) && c.type === T.COINCIDENT && Array.isArray(c.joints)) : [];
  const joints = new Set(), shapes = [];
  const start = op.kind === 'shape' ? [shapeOf(state, op.id)].filter(Boolean)
    : state.shapes.filter(s => Array.isArray(s.joints) && s.joints.includes(op.id) && !s.joints.some(x => anchorJoints.has(x)));
  if (op.kind === 'joint') joints.add(op.id);
  const seen = new Set();
  const queue = [...start];
  while (queue.length) {
    const s = queue.shift();
    if (seen.has(s.id)) continue;
    seen.add(s.id); shapes.push(s);
    for (const j of s.joints) {
      joints.add(j);
      if (anchorJoints.has(j)) continue;
      const linked = [j];
      for (const c of coincident) if (c.joints.includes(j)) for (const o of c.joints) if (!anchorJoints.has(o) && !linked.includes(o)) linked.push(o);
      for (const k of linked) for (const t of state.shapes) if (!seen.has(t.id) && Array.isArray(t.joints) && t.joints.includes(k) && !t.joints.some(x => anchorJoints.has(x))) queue.push(t);
    }
  }
  // TASK 1050: a polygon's lone CENTRE is part of its body (#core/polygon.js: its one constraint ties the centre to the corners; the construction
  // radii of a polygon saved before task 1050 brought it in as a shape): it moves with the polygon, or holds it as a pivot when it cannot move.
  // TASK 1056: declared by the type (#core/constraint-registry.js bodyJoints: the lone points that move with its shapes)
  for (const c of state.constraints) {
    const declared = constraintType(c.type);
    if (isDriving(c) && declared && declared.bodyJoints && Array.isArray(c.shapes) && c.shapes.some(id => seen.has(id))) for (const j of declared.bodyJoints(c)) joints.add(j);
  }
  return { joints, shapes };
}

// Mover = the body plus what holds it: hard pivots (points that cannot move: a joint with no freedom, an anchor joint, a fixed point the body
// passes through) and soft attachments (free joints coincident with a joint outside the body: dragged along, or a pivot for a pure turn).
// rigid (TASK 752): the member joints of the rigid blocks (rigidJoints), which no placement moves (tryMotion).
function moverOf(state, fr, op, anchorOp, mode, rigid) {
  const anchorJoints = new Set(anchorOp.kind === 'joint' ? [anchorOp.id] : ((shapeOf(state, anchorOp.id) || {}).joints || []));
  const body = bodyOf(state, op, anchorJoints, mode);
  const hardIds = [...body.joints].filter(j => !jointFree(fr, j) || anchorJoints.has(j));
  const hard = hardIds.map(j => pos(state, j));
  const cs = state.constraints.filter(isDriving);
  for (const c of cs) {
    if (c.type === T.POINT_ON_LINE && body.shapes.some(s => s.id === c.shape) && !body.joints.has(c.joint) && !jointFree(fr, c.joint)) hard.push(pos(state, c.joint));
    if (c.type === T.MIDPOINT && c.joints && c.joints.length === 3 && body.joints.has(c.joints[0]) && body.joints.has(c.joints[1]) && !body.joints.has(c.joints[2]) && !jointFree(fr, c.joints[2])) hard.push(pos(state, c.joints[2]));
    // task 875: a held point at the sweep midpoint of an arc of the body (the arc form { joint, shape })
    if (c.type === T.MIDPOINT && c.joint && body.shapes.some(s => s.id === c.shape) && !body.joints.has(c.joint) && !jointFree(fr, c.joint)) hard.push(pos(state, c.joint));
  }
  const pivots = [];
  for (const p of hard) if (p && !pivots.some(q => len(sub(p, q)) < EPS_POS)) pivots.push(p);
  // coincident partners outside the body, transitively (a coincident cluster moves together)
  const partners = new Map();
  for (const j of body.joints) {
    if (hardIds.includes(j)) continue;
    const cl = new Set([j]); const q = [j];
    while (q.length) { const x = q.shift(); for (const c of cs) if (c.type === T.COINCIDENT && Array.isArray(c.joints) && c.joints.includes(x)) for (const o of c.joints) if (!cl.has(o) && !body.joints.has(o)) { cl.add(o); q.push(o); } }
    cl.delete(j);
    if (cl.size) partners.set(j, [...cl]);
  }
  return { op, body, pivots, hardIds, partners, anchorJoints, rigid };
}

// TASK 752: the joints of the shapes of every rigid block (#core/group-model.js rigidBlocks: each group that is not entered). The solver only
// translates a block, from the positions it starts from: a placement that moved some of its members would reshape the block, so a
// placement never moves one (tryMotion); the new constraint then goes to the solve, which translates the block or moves the outside geometry
// (or reports the conflict).
function rigidJoints(state) {
  const out = new Set();
  for (const b of rigidBlocks(state)) for (const s of b.shapes) for (const j of (s.joints || [])) out.add(j);
  return out;
}

// Similarity x -> P + s R(th) (x - P) + t.
const motion = (P, s, th, t = { x: 0, y: 0 }) => ({ P, s, c: Math.cos(th), n: Math.sin(th), t });
const moveTo = (m, x) => { const dx = x.x - m.P.x, dy = x.y - m.P.y; return { x: m.P.x + m.s * (m.c * dx - m.n * dy) + m.t.x, y: m.P.y + m.s * (m.n * dx + m.c * dy) + m.t.y }; };
const translation = (t) => motion({ x: 0, y: 0 }, 1, 0, t);

// The one pivot of a pure turn: the single hard pivot, else (softPivot) the single attached joint of the mover's own shape, else `fallback`.
function turnPivot(state, M, ownJoints, fallback, softPivot) {
  if (M.pivots.length > 1) return null;
  if (M.pivots.length === 1) return M.pivots[0];
  if (softPivot) { const att = ownJoints.filter(j => M.partners.has(j)); if (att.length === 1) return pos(state, att[0]); }
  return fallback;
}
// The motion that takes the point Q (of the mover) to T: a translation when nothing holds the mover, else the turn + scale about its one pivot.
function pointMotion(M, Q, T) {
  if (M.pivots.length > 1) return null;
  if (M.pivots.length === 0) return translation(sub(T, Q));
  const H = M.pivots[0], q = sub(Q, H), t = sub(T, H);
  if (len(q) < EPS_POS) return null;
  return motion(H, len(t) / len(q), ang(t) - ang(q));
}
const lineEnds = (state, sh) => [pos(state, sh.joints[0]), pos(state, sh.joints[1])];
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const project = (X, a, b) => { const u = sub(b, a), l2 = u.x * u.x + u.y * u.y; const k = ((X.x - a.x) * u.x + (X.y - a.y) * u.y) / l2; return { x: a.x + k * u.x, y: a.y + k * u.y }; };
const arcMid = (state, sh) => arcSweepMidpoint(pos(state, sh.joints[0]), pos(state, sh.joints[1]), pos(state, sh.joints[2]), { sweep: sh.sweep });
const unitNormal = (a, b) => { const u = sub(b, a), l = len(u); return { x: -u.y / l, y: u.x / l }; };

// The placement that is not one similarity: the least-change solve of the mover alone (trySolveAlone), the anchor frozen. Fusion moves the
// mover this way for tangents, equal circles and angle dimensions (a free line stretches, a circle slides AND resizes).
const SOLVE_ALONE = Object.freeze({ solveAlone: true });

// direction placements: turn the mover line by `th(moverDir, anchorDir)` about its pivot
const turnLine = (thOf, softPivot) => (state, M, A, c) => {
  const ms = shapeOf(state, M.op.id), as = shapeOf(state, A.id);
  if (!isLine(ms) || !isLine(as)) return null;
  const [p, q] = lineEnds(state, ms), [a, b] = lineEnds(state, as);
  const th = thOf(sub(q, p), sub(b, a), M.op.id === c.shapes[1], c);
  if (th == null) return null;
  const P = turnPivot(state, M, ms.joints, mid(p, q), softPivot);
  return P ? motion(P, 1, th) : null;
};
const parallelTurn = (u, d) => halfTurn(ang(d) - ang(u));
// perpendicular: the smaller turn to 90 degrees; exactly parallel is a tie and turns counter-clockwise (+90)
const perpendicularTurn = (u, d) => { const th = halfTurn(ang(d) + Math.PI / 2 - ang(u)); return Math.abs(Math.abs(th) - Math.PI / 2) < 1e-12 ? Math.PI / 2 : th; };
const turnPerpendicular = turnLine(perpendicularTurn, true);

export const PLACE = {
  parallel: { operands: (s, c) => shapesOp(c), place: turnLine(parallelTurn, true) },
  // perpendicular: the mover turns rigidly to 90 degrees (Fusion), with or without a locked handedness (#core/perpendicular.js
  // lockPerpendicularBranch, read from the same geometry: the smaller turn lands on the locked side; a turn that did not would not satisfy
  // the constraint and is not taken). TASK 1038: the branched solver row is regular at 90 degrees now (solver/angle-row.js rightAngleRow, the angle
  // row), so the least-change solve that stood in for the turn while it was stationary there is gone.
  perpendicular: { operands: (s, c) => shapesOp(c), place: turnPerpendicular },
  // collinear: turn parallel about the hard pivot (else the midpoint), then slide onto the anchor's line (only when nothing holds the mover)
  collinear: {
    operands: (s, c) => shapesOp(c),
    place: (state, M, A) => {
      const ms = shapeOf(state, M.op.id), as = shapeOf(state, A.id);
      if (!isLine(ms) || !isLine(as)) return null;
      return ontoLine(M, lineEnds(state, ms), lineEnds(state, as));
    },
  },
  // equal lines: scale the mover about its held point (else its single attached end, else its start): one end slides along the line
  'equal-line-line': {
    operands: (s, c) => shapesOp(c),
    place: (state, M, A) => {
      const ms = shapeOf(state, M.op.id), as = shapeOf(state, A.id);
      if (!isLine(ms) || !isLine(as)) return null;
      const [p, q] = lineEnds(state, ms), [a, b] = lineEnds(state, as);
      const l = len(sub(q, p));
      if (l < EPS_POS) return null;
      const P = turnPivot(state, M, ms.joints, p, true);
      return P ? motion(P, len(sub(b, a)) / l, 0) : null;
    },
  },
  // equal circles / arcs: the mover alone takes the anchor's radius by least change (Fusion moves a free arc's centre too)
  'equal-circle': { operands: (s, c) => shapesOp(c), place: () => SOLVE_ALONE },
  // point-point: the mover's point goes onto the anchor's point / row / column, at the dimension's distance
  'coincident-pp': { body: 'component', operands: (s, c) => jointsOp(c), place: (state, M, A) => pointMotion(M, pos(state, M.op.id), pos(state, A.id)) },
  'horizontal-2pt': { body: 'component', operands: (s, c) => jointsOp(c), place: (state, M, A) => toRow(state, M, A) },
  'vertical-2pt': { body: 'component', operands: (s, c) => jointsOp(c), place: (state, M, A) => toColumn(state, M, A) },
  'dim-aligned': { body: 'component', operands: (s, c) => jointsOp(c), place: (state, M, A, c) => atDistance(state, M, A, c) },
  'dim-horizontal': { body: 'component', operands: (s, c) => jointsOp(c), place: (state, M, A, c) => atDistance(state, M, A, c) },
  'dim-vertical': { body: 'component', operands: (s, c) => jointsOp(c), place: (state, M, A, c) => atDistance(state, M, A, c) },
  // angle: the mover alone takes the new angle by least change (Fusion stretches a free line, swings a pinned one)
  'dim-angle': { operands: (s, c) => shapesOp(c), place: () => SOLVE_ALONE },
  // point on a line: the point moves onto the line (its foot), or the line moves through the point (slides along its normal, or turns
  // about its held point)
  pointOnLine: {
    body: 'component',
    operands: (s, c) => [{ kind: 'joint', id: c.joint }, { kind: 'shape', id: c.shape }],
    place: (state, M, A) => {
      if (M.op.kind === 'joint') { const as = shapeOf(state, A.id); const [a, b] = lineEnds(state, as); return pointMotion(M, pos(state, M.op.id), project(pos(state, M.op.id), a, b)); }
      const ms = shapeOf(state, M.op.id), X = pos(state, A.id), [p, q] = lineEnds(state, ms);
      if (M.pivots.length > 1) return null;
      if (!M.pivots.length) return translation(sub(X, project(X, p, q)));
      const H = M.pivots[0];
      if (len(sub(X, H)) < EPS_POS) return null;
      return motion(H, 1, halfTurn(ang(sub(X, H)) - ang(sub(q, p))));
    },
  },
  // point on a circle / arc: the point moves radially onto the rim, or the circle slides along the centre line, or (centre held) resizes
  pointOnCircle: {
    body: 'component',
    operands: (s, c) => [{ kind: 'joint', id: c.joint }, { kind: 'shape', id: c.shape }],
    place: (state, M, A) => {
      if (M.op.kind === 'joint') {
        const as = shapeOf(state, A.id), C = pos(state, as.joints[0]), Q = pos(state, M.op.id), d = sub(Q, C), l = len(d), R = radiusOf(state, as);
        return l < EPS_POS ? null : pointMotion(M, Q, { x: C.x + d.x / l * R, y: C.y + d.y / l * R });
      }
      return circleThrough(state, M, shapeOf(state, M.op.id), pos(state, A.id));
    },
  },
  // midpoint: the point moves to the line's midpoint, or the line moves (slides, or turns + scales about its held point) so its midpoint lands on the point
  midpoint: {
    body: 'component',
    operands: (s, c) => { const l = lineOfPair(s, c.joints[0], c.joints[1]); return l ? [{ kind: 'joint', id: c.joints[2] }, { kind: 'shape', id: l.id }] : null; },
    place: (state, M, A) => {
      if (M.op.kind === 'joint') { const [a, b] = lineEnds(state, shapeOf(state, A.id)); return pointMotion(M, pos(state, M.op.id), mid(a, b)); }
      const [p, q] = lineEnds(state, shapeOf(state, M.op.id));
      return pointMotion(M, mid(p, q), pos(state, A.id));
    },
  },
  // midpoint of an ARC (task 875, { joint, shape }): the point moves to the arc's sweep midpoint, or the arc moves (slides, or turns + scales
  // about its held point) so its midpoint lands on the point (a similarity keeps the arc's shape and direction: its midpoint goes with it)
  'midpoint-arc': {
    body: 'component',
    operands: (s, c) => [{ kind: 'joint', id: c.joint }, { kind: 'shape', id: c.shape }],
    place: (state, M, A) => {
      if (M.op.kind === 'joint') return pointMotion(M, pos(state, M.op.id), arcMid(state, shapeOf(state, A.id)));
      return pointMotion(M, arcMid(state, shapeOf(state, M.op.id)), pos(state, A.id));
    },
  },
  'tangent-line-circle': {
    operands: (s, c) => (Array.isArray(c.shapes) && c.shapes.length === 2 ? shapesOp(c) : (c.line && c.circle ? [{ kind: 'shape', id: c.line }, { kind: 'shape', id: c.circle }] : null)),
    place: (state, M, A) => {
      const ms = shapeOf(state, M.op.id), as = shapeOf(state, A.id);
      const line = isLine(ms) ? ms : as, circ = isLine(ms) ? as : ms;
      if (!isLine(line) || !isCirc(circ)) return null;
      const [a, b] = lineEnds(state, line), C = pos(state, circ.joints[0]), R = radiusOf(state, circ), n = unitNormal(a, b);
      const d = (C.x - a.x) * n.x + (C.y - a.y) * n.y, dt = (d < 0 ? -1 : 1) * R;
      if (ms === line) return SOLVE_ALONE;      // Fusion stretches a free line onto the circle, slides an H/V one, swings a pinned one
      if (M.pivots.length > 1) return null;
      if (!M.pivots.length) return translation({ x: (dt - d) * n.x, y: (dt - d) * n.y });
      if (len(sub(M.pivots[0], C)) > EPS_POS || R < EPS_POS) return null;
      return motion(C, Math.abs(d) / R, 0);
    },
  },
  // tangent circles: the mover alone by least change (Fusion slides and resizes a free circle, resizes one whose centre is held)
  'tangent-circle-circle': { operands: (s, c) => shapesOp(c), place: () => SOLVE_ALONE },
  // symmetric (task 563, #core/symmetric.js): the mover becomes the MIRROR IMAGE of the anchor across the symmetry line (the line stays). A point
  // goes to the anchor point's mirror (its body translates, or turns + scales about its one held point); a line goes onto the anchor line's
  // mirrored INFINITE line like a collinear mover (turned about its held point, else its midpoint, then slid on: its length kept); a free circle
  // / arc is taken by ONE similarity (centre and radius); a held circle / arc by the least-change solve of the mover alone.
  symmetric: {
    body: 'component',
    operands: (s, c) => {
      const o = symmetricOperands(c, s.shapes);
      if (!o) return null;
      return o.form === 'points' ? jointsOp(c) : shapesOp(c);
    },
    place: (state, M, A, c) => {
      const o = symmetricOperands(c, state.shapes);
      const la = pos(state, o.line[0]), lb = pos(state, o.line[1]);
      const R = (id) => mirrorPoint(pos(state, id), la, lb);
      if (o.form === 'points') return pointMotion(M, pos(state, M.op.id), R(A.id));
      // lines (task 572): the mover goes onto the anchor line's MIRROR the way a collinear mover goes onto its anchor (same length)
      if (o.form === 'lines') { const as = shapeOf(state, A.id); return ontoLine(M, lineEnds(state, shapeOf(state, M.op.id)), [R(as.joints[0]), R(as.joints[1])]); }
      if (M.pivots.length) return SOLVE_ALONE;
      const ms = shapeOf(state, M.op.id), as = shapeOf(state, A.id), C = pos(state, ms.joints[0]), rm = radiusOf(state, ms);
      return rm < EPS_POS ? null : motion(C, radiusOf(state, as) / rm, 0, sub(R(as.joints[0]), C));
    },
  },
};
// THE motion that puts a mover line [p, q] onto the infinite line through [a, b] (collinear, and symmetric's mirrored line): turn it parallel
// about its one hard pivot (else its midpoint); with no pivot, then slide it along the normal onto the line. Two pivots: none.
function ontoLine(M, [p, q], [a, b]) {
  if (M.pivots.length > 1) return null;
  const P = M.pivots.length ? M.pivots[0] : mid(p, q);
  const turn = motion(P, 1, parallelTurn(sub(q, p), sub(b, a)));
  if (M.pivots.length) return turn;
  const m2 = moveTo(turn, mid(p, q)), n = unitNormal(a, b), off = (m2.x - a.x) * n.x + (m2.y - a.y) * n.y;
  return { ...turn, t: { x: -off * n.x, y: -off * n.y } };
}
function toRow(state, M, A) { const Q = pos(state, M.op.id); return pointMotion(M, Q, { x: Q.x, y: pos(state, A.id).y }); }
function toColumn(state, M, A) { const Q = pos(state, M.op.id); return pointMotion(M, Q, { x: pos(state, A.id).x, y: Q.y }); }
// the mover's point at the dimension's value from the anchor's point: along the line joining them (aligned), or along x / y
function atDistance(state, M, A, c) {
  const Q = pos(state, M.op.id), P = pos(state, A.id), d = sub(Q, P), v = c.value, mode = c.dimMode || 'aligned';
  if (mode === 'horizontal') return pointMotion(M, Q, { x: P.x + (d.x < 0 ? -v : v), y: Q.y });
  if (mode === 'vertical') return pointMotion(M, Q, { x: Q.x, y: P.y + (d.y < 0 ? -v : v) });
  const l = len(d);
  return l < EPS_POS ? null : pointMotion(M, Q, { x: P.x + d.x / l * v, y: P.y + d.y / l * v });
}
function shapesOp(c) { return Array.isArray(c.shapes) && c.shapes.length === 2 ? [{ kind: 'shape', id: c.shapes[0] }, { kind: 'shape', id: c.shapes[1] }] : null; }
function jointsOp(c) { return Array.isArray(c.joints) && c.joints.length === 2 ? [{ kind: 'joint', id: c.joints[0] }, { kind: 'joint', id: c.joints[1] }] : null; }
// the circle (mover) passes through X: slide its centre along the centre line, or (centre held) change its radius
function circleThrough(state, M, sh, X) {
  const C = pos(state, sh.joints[0]), R = radiusOf(state, sh), d = sub(C, X), l = len(d);
  if (M.pivots.length > 1 || l < EPS_POS) return null;
  if (!M.pivots.length) return translation({ x: X.x + d.x / l * R - C.x, y: X.y + d.y / l * R - C.y });
  if (len(sub(M.pivots[0], C)) > EPS_POS || R < EPS_POS) return null;
  return motion(C, l / R, 0);
}

// Which table key a creation belongs to (the graded Fusion groups), or null when no who-moves placement applies.
export function placementKey(state, type, c) {
  const shp = (i) => (Array.isArray(c.shapes) ? shapeOf(state, c.shapes[i]) : null);
  switch (type) {
    case T.PARALLEL: case T.PERPENDICULAR: return isLine(shp(0)) && isLine(shp(1)) ? type : null;
    case T.COLLINEAR: return isLine(shp(0)) && isLine(shp(1)) ? 'collinear' : null;
    case T.EQUAL: return isLine(shp(0)) && isLine(shp(1)) ? 'equal-line-line' : isCirc(shp(0)) && isCirc(shp(1)) ? 'equal-circle' : null;
    case T.COINCIDENT: return Array.isArray(c.joints) && c.joints.length === 2 ? 'coincident-pp' : null;
    case T.HORIZONTAL: case T.VERTICAL:
      return Array.isArray(c.joints) && c.joints.length === 2 ? type + '-2pt' : null;
    case T.POINT_ON_LINE: { const s = c.shape ? shapeOf(state, c.shape) : null; return isLine(s) ? 'pointOnLine' : isCirc(s) ? 'pointOnCircle' : null; }
    case T.DISTANCE: {
      if (!isDriving(c) || typeof c.value !== 'number') return null;
      if (c.isRadius || !Array.isArray(c.joints) || c.joints.length !== 2) return null;       // radius, point-to-line, line-line: no pair to place
      return 'dim-' + (c.dimMode || 'aligned');
    }
    case T.ANGLE: return isDriving(c) && typeof c.value === 'number' && isLine(shp(0)) && isLine(shp(1)) ? 'dim-angle' : null;
    case T.MIDPOINT:
      if (c.joint && c.shape && !c.joints) { const s = shapeOf(state, c.shape); return s && s.type === 'arc' ? 'midpoint-arc' : null; }   // task 875
      return Array.isArray(c.joints) && c.joints.length === 3 && lineOfPair(state, c.joints[0], c.joints[1]) ? 'midpoint' : null;
    case T.SYMMETRIC: return symmetricOperands(c, state.shapes) ? 'symmetric' : null;
    case T.TANGENT: {
      const pair = c.line && c.circle ? [shapeOf(state, c.line), shapeOf(state, c.circle)] : [shp(0), shp(1)];
      if (pair.some(x => !x)) return null;
      if (pair.some(isLine) && pair.some(isCirc)) return 'tangent-line-circle';
      return pair.every(isCirc) ? 'tangent-circle-circle' : null;
    }
    default: return null;
  }
}

// The shapes an operand belongs to: a shape is itself; a picked point belongs to every shape that has it as a joint.
const shapesOfOperand = (state, op) => (op.kind === 'shape' ? [op.id] : state.shapes.filter(s => Array.isArray(s.joints) && s.joints.includes(op.id)).map(s => s.id));

// The creation as the table sees it: { key, ops: [first pick, second pick] } or null. "Who moves" is a question between two DIFFERENT
// bodies: when both operands belong to the SAME shape (two points of one line / arc / circle: H / V of a line, its length, an arc's centre
// and end, a radius), there is no anchor and no giver: nothing is placed and the constraint goes to the solve from the untouched pose.
export function creationOperands(state, type, c) {
  const key = placementKey(state, type, c);
  const spec = key && PLACE[key];
  const ops = spec ? spec.operands(state, c) : null;
  if (!ops) return null;
  const first = new Set(shapesOfOperand(state, ops[0]));
  if (shapesOfOperand(state, ops[1]).some(id => first.has(id))) return null;
  return { key, ops };
}

// ---------------------------------------------------------------------------------------------------------- 2. reading the table
const rankOf = (entry, cls) => { const i = entry ? entry.tiers.findIndex(t => t.includes(cls)) : -1; return i < 0 ? null : i; };
// A key with no recorded Fusion cell that reads another key's ranking: 'midpoint-arc' (task 875) ranks as a point on a circle (the one Fusion
// check, advisor 2026-11-24: a free point and a free arc -> the point moved to the arc's midpoint, the arc stayed, as a point goes onto a circle).
const RANKED_AS = Object.freeze({ 'midpoint-arc': 'pointOnCircle' });
// true when the FIRST pick is the one that gives way: its class is in a lower tier; the same tier, or a class the table does not rank,
// follows the key's tie rule (Fusion's usual: the second pick gives way; a key without an entry uses that too)
export function firstGivesWay(key, clsFirst, clsSecond) {
  const e = WHO_MOVES[RANKED_AS[key] || key], rf = rankOf(e, clsFirst), rs = rankOf(e, clsSecond);
  if (rf != null && rs != null && rf !== rs) return rf < rs;
  return !!e && e.tie === 'first';
}

// The least-change move of the mover alone: the anchor is frozen (its joints held, a circle's radius held by a temporary radius
// dimension), the new constraint is added and the sketch solved; kept only when the solve converges without collapsing a shape.
function trySolveAlone(state, anchorOp, cand) {
  const anchorShapes = anchorOp.kind === 'shape' ? [shapeOf(state, anchorOp.id)] : [];
  const anchorJoints = anchorOp.kind === 'joint' ? [anchorOp.id] : (anchorShapes[0] ? anchorShapes[0].joints : []);
  const snap = snapshotSolverState(state.joints, state.shapes, state.constraints), sizes = measureShapeSizes(state);
  const freed = anchorJoints.map(id => state.joints.get(id)).filter(j => j && !j.fixed);
  const temps = [cand, ...anchorShapes.filter(hasRadiusUnknown).map(s => ({ type: T.DISTANCE, shape: s.id, isRadius: true, value: s.radius }))];
  let res = null;
  try {
    for (const j of freed) j.fixed = true;
    state.constraints.push(...temps);
    res = state.engine.solve(SolverConfig.ITERATIONS || 500);
  } finally {
    for (const j of freed) j.fixed = false;
    for (const t of temps) { const i = state.constraints.indexOf(t); if (i >= 0) state.constraints.splice(i, 1); }
  }
  const ok = !!(res && res.converged) && !findCollapsedShape(state, sizes);
  if (!ok) restoreSolverState(state.joints, state.shapes, snap);
  return ok;
}

// Apply `mo` to the mover; keep it only if the new constraint is satisfied and (unless `force`) no existing driving constraint got worse.
// Returns true when kept.
function tryMotion(state, M, mo, cand, before, force = false) {
  if (!mo || ![mo.s, mo.c, mo.n, mo.t.x, mo.t.y].every(Number.isFinite) || mo.s <= 0) return false;
  for (const id of M.hardIds) { const p = pos(state, id), q = moveTo(mo, p); if (len(sub(p, q)) > EPS_POS * Math.max(1, len(p))) return false; }
  if (M.rigid.size) for (const id of M.body.joints) if (!M.hardIds.includes(id) && [id, ...(M.partners.get(id) || [])].some(j => M.rigid.has(j))) return false; // TASK 752
  const saved = new Map(), radii = new Map();
  const put = (id, x) => { const j = state.joints.get(id); if (!saved.has(id)) saved.set(id, { x: j.x, y: j.y }); j.x = x.x; j.y = x.y; };
  for (const id of M.body.joints) {
    if (M.hardIds.includes(id)) continue;
    const p = pos(state, id), q = moveTo(mo, p);
    put(id, q);
    for (const o of M.partners.get(id) || []) { const j = state.joints.get(o); put(o, { x: j.x + q.x - p.x, y: j.y + q.y - p.y }); }
  }
  if (Math.abs(mo.s - 1) > 1e-15) for (const s of M.body.shapes) if (s.type === 'circle' && typeof s.radius === 'number') { radii.set(s, s.radius); s.radius *= mo.s; }
  const ok = measureResidual(cand, state.joints, state.shapes) <= EPS_SAT
    && (force || before.every(([c, r]) => measureResidual(c, state.joints, state.shapes) <= r + EPS_WORSE));
  if (!ok) {
    for (const [id, p] of saved) { const j = state.joints.get(id); j.x = p.x; j.y = p.y; }
    for (const [s, r] of radii) s.radius = r;
  }
  return ok;
}

// THE start test (TASK 1052): from the current pose, the solve of the sketch with `cand` added ends as createConstraint accepts a new constraint:
// no shape collapsed against `ref.sizes` (task 521) and the solve converged or left no constraint newly unsatisfied against `ref.unsatisfied`
// (both measured at the pose before any start). The pose is restored either way.
function solvesFrom(state, cand, ref) {
  const snap = snapshotSolverState(state.joints, state.shapes, state.constraints);
  let res = null, ok = false;
  state.constraints.push(cand);
  try {
    res = state.engine.solve(SolverConfig.ITERATIONS || 500);
    const newly = unsatisfiedConstraints(state.constraints, state.joints, state.shapes).some(c => c === cand || !ref.unsatisfied.has(c));
    ok = !!res && (res.converged || !newly) && !findCollapsedShape(state, ref.sizes);
  } finally {
    const i = state.constraints.indexOf(cand);
    if (i >= 0) state.constraints.splice(i, 1);
  }
  restoreSolverState(state.joints, state.shapes, snap);
  return ok;
}
// THE start of the solve when no placement satisfies the new constraint cleanly (TASK 1052, BUG-471 / BUG-490): the start it had before
// (`asBefore`: puts the sketch in that pose and says whether it placed an operand; it always leaves a pose, the drawn one when it cannot place)
// when the solve can finish from it (solvesFrom); else the first of `others` (each places a start and says whether it could) the solve can
// finish from; else the start before. A start the solve cannot finish from (it collapses a side) refused a feasible constraint although
// another start the placement knows reaches a solution. Returns true when an operand was placed.
function startTheSolveFinishes(state, cand, asBefore, others) {
  const snap = snapshotSolverState(state.joints, state.shapes, state.constraints);
  const ref = { sizes: measureShapeSizes(state), unsatisfied: new Set(unsatisfiedConstraints(state.constraints, state.joints, state.shapes)) };
  const placed = asBefore();
  if (solvesFrom(state, cand, ref)) return placed;
  for (const other of others) {
    restoreSolverState(state.joints, state.shapes, snap);
    if (other() && solvesFrom(state, cand, ref)) return true;
  }
  restoreSolverState(state.joints, state.shapes, snap);
  return asBefore();
}
// THE creation placement. Called by ConstraintManager.placeForCreation (createConstraint before the solve, its sandbox check, and a
// dimension's value edit). Returns true when an operand was placed.
export function placeForCreation(state, type, normalized) {
  if (!state || !state.engine || typeof state.engine.jointFreedom !== 'function') return false;
  const cand = { ...normalized, type };
  if (measureResidual(cand, state.joints, state.shapes) <= EPS_SAT) return false;        // already satisfied: nothing moves
  // H / V of one line: no pair of bodies, nothing placed (Fusion: the least change from the drawn pose, a polygon side's polygon shrinks and
  // turns); when the solve cannot finish from the drawn pose (BUG-490: a free 3-point rectangle's steep side collapses), the start is the
  // line turned onto its axis with its body, as its parallel to that axis is placed
  const onAxis = lineAxisParallel(state, type, normalized);
  if (onAxis) return startTheSolveFinishes(state, cand, () => false, [() => placeForCreation(referenceView(state), T.PARALLEL, onAxis)]);
  const co = creationOperands(state, type, normalized);
  if (!co) return false;
  const fr = freedomOf(state);
  const [first, second] = co.ops;
  const order = firstGivesWay(co.key, holdClass(state, fr, first), holdClass(state, fr, second)) ? [first, second] : [second, first];
  const before = state.constraints.filter(isDriving).map(c => [c, measureResidual(c, state.joints, state.shapes)]);
  const forced = [];
  const rigid = rigidJoints(state);
  for (const [mover, anchor] of [order, [order[1], order[0]]]) {
    const M = moverOf(state, fr, mover, anchor, PLACE[co.key].body || 'shape', rigid);
    const mo = PLACE[co.key].place(state, M, anchor, normalized);
    if (mo === SOLVE_ALONE ? trySolveAlone(state, anchor, cand) : tryMotion(state, M, mo, cand, before)) return true;
    if (mo && mo !== SOLVE_ALONE) forced.push(() => tryMotion(state, M, mo, cand, before, true));
  }
  // neither operand can satisfy it alone: the solve starts from the giving operand's placement and repairs the rest (from the unplaced pose
  // the solve may not leave a stationary start, e.g. a perpendicular from exactly parallel lines; the drawn pose when that placement cannot be
  // applied), else from the other operand's when the solve can finish only from that one (BUG-471: a rectangle top turned off its H / V
  // collapses a side; the polygon turned keeps its rule). Only for a NEW constraint (createConstraint and its sandbox check: the plain solve
  // follows); a dimension's value edit (the dimension is in the sketch already) keeps the giving operand's placement: its solve is the staged
  // solveGivingWay, not the plain one.
  const asBefore = () => forced.length > 0 && forced[0]();
  return state.constraints.includes(normalized) ? asBefore() : startTheSolveFinishes(state, cand, asBefore, forced.slice(1));
}

// TASK 1052 (BUG-490): a Horizontal / Vertical on the two ends of ONE line is that line's PARALLEL to its axis (the built-in reference line,
// task 539, which never gives way): the parallel's params { shapes: [axis, line] }, or null.
function lineAxisParallel(state, type, c) {
  if ((type !== T.HORIZONTAL && type !== T.VERTICAL) || !Array.isArray(c.joints) || c.joints.length !== 2) return null;
  const line = lineOfPair(state, c.joints[0], c.joints[1]);
  return line ? { shapes: [AXIS_SNAP_TARGETS[type === T.HORIZONTAL ? 'axis-x' : 'axis-y'].shapeId, line.id] } : null;
}

// ---------------------------------------------------------------------------------------------------------- 4. editing a dimension's value
// TASK 611 -- WHO MOVES when the value of an existing dimension is typed, like Fusion (measured with the real mouse in Fusion 2706.1.17,
// docs/FUSION-COMPARISON.md "Dimension edit: what moves (task 611)"): the operand that GIVES WAY moves, with what must follow it; the rest of
// the sketch stays. A free construction line that a line's end sits on stays where it is (before, the least-change solve of the whole sketch
// turned it: every free unknown took a share of the change). Measured: a line's length moves its FREE end (the end attached to other geometry
// stays; both attached: the line's end point gives way, whichever was picked first); what is joined to the moving end follows (a chain corner,
// a mirror copy); the end slides along a line it sits on; a point-to-line distance moves the operand the point-on-line ranking gives way.
//
// The giving operand of an edit: { joints, circles (radius unknowns that may change), anchor (joints that stay) } or null (no rule: the
// plain solve). The freedom is read with the edited dimension lifted out (what could move if this value changes).
const isCircleShape = (s) => !!s && s.type === 'circle';
const operandJoints = (state, op) => (op.kind === 'joint' ? [op.id] : ((shapeOf(state, op.id) || {}).joints || []).slice());
const operandCircles = (state, op) => (op.kind === 'shape' && isCircleShape(shapeOf(state, op.id)) ? [op.id] : []);
// the point-to-line distance has the operands of a point on a line: it reads the pointOnLine ranking of the table (measured for a distance:
// a lone free point gives way, a line's end point vs a free line is a tie and the line, the second operand, gives way)
const EDIT_RANK_KEY = Object.freeze({ 'dim-point-line': 'pointOnLine' });

// How held ONE point of a shape is, for the two points of one shape: 2 = cannot move, 1 = attached to geometry outside the shape (another
// shape's joint, a coincident partner, a point on another curve, a dimension or symmetry to another point), 0 = free.
function pointHold(state, fr, id, sh, edited) {
  if (!jointFree(fr, id)) return 2;
  const cs = state.constraints.filter(isDriving);
  const cluster = getCoincidentJoints(id, cs);
  const own = new Set(sh.joints);
  if (state.shapes.some(s => s !== sh && Array.isArray(s.joints) && s.joints.some(j => cluster.has(j)))) return 1;
  for (const c of cs) {
    if (c === edited) continue;
    const o = constraintOperands(state, c);
    if ([...o.joints].some(j => cluster.has(j)) && ([...o.joints].some(j => !own.has(j) && !cluster.has(j)) || o.references.size)) return 1;
  }
  return 0;
}

export function editGiver(state, c) {
  if (!state || !state.engine || typeof state.engine.jointFreedom !== 'function' || !isDriving(c)) return null;
  const idx = state.constraints.indexOf(c);
  if (idx !== -1) state.constraints.splice(idx, 1);
  let fr;
  try { fr = freedomOf(state); } finally { if (idx !== -1) state.constraints.splice(idx, 0, c); }
  const pick = (mover, anchor) => ({ joints: operandJoints(state, mover), circles: operandCircles(state, mover), anchor: operandJoints(state, anchor) });
  // a radius: the rim gives way, the centre stays (a circle's radius unknown; an arc's two ends)
  if (c.type === T.DISTANCE && c.isRadius) {
    const sh = shapeOf(state, c.shape);
    if (!sh || !Array.isArray(sh.joints) || !sh.joints.length) return null;
    return isCircleShape(sh) ? { joints: [], circles: [sh.id], anchor: [sh.joints[0]] } : { joints: sh.joints.slice(1), circles: [], anchor: [sh.joints[0]] };
  }
  // an offset distance (task 650): the offset pieces give way, their sources stay (Fusion: the offset curves move with the dimension)
  if (c.type === T.OFFSET && Array.isArray(c.shapes)) {
    const own = (k) => c.shapes.filter((_, i) => i % 2 === k).map(id => shapeOf(state, id)).filter(Boolean);
    return { joints: [...new Set(own(1).flatMap(s => s.joints))], circles: own(1).filter(isCircleShape).map(s => s.id), anchor: [...new Set(own(0).flatMap(s => s.joints))] };
  }
  // a point-to-line distance: the point or the line, by the table's point-on-line ranking
  if (c.type === T.DISTANCE && isPointLineDistance(c)) {
    const line = lineOfPair(state, c.joints[1], c.joints[2]);
    if (!line) return null;
    const P = { kind: 'joint', id: c.joints[0] }, Lop = { kind: 'shape', id: line.id };
    return firstGivesWay(EDIT_RANK_KEY['dim-point-line'], holdClass(state, fr, P), holdClass(state, fr, Lop)) ? pick(P, Lop) : pick(Lop, P);
  }
  // two different bodies: the who-moves table (the creation order)
  const co = creationOperands(state, c.type, c);
  if (co) {
    const [first, second] = co.ops;
    return firstGivesWay(co.key, holdClass(state, fr, first), holdClass(state, fr, second)) ? pick(first, second) : pick(second, first);
  }
  // two points of ONE shape (a line's length, its H / V extent): the less held point gives way; a tie, the later point of the shape
  if (Array.isArray(c.joints) && c.joints.length === 2 && placementKey(state, c.type, c)) {
    const [a, b] = c.joints;
    const sh = state.shapes.find(s => Array.isArray(s.joints) && s.joints.includes(a) && s.joints.includes(b));
    if (!sh) return null;
    const ha = pointHold(state, fr, a, sh, c), hb = pointHold(state, fr, b, sh, c);
    const aGives = ha !== hb ? ha < hb : sh.joints.indexOf(a) > sh.joints.indexOf(b);
    return aGives ? { joints: [a], circles: [], anchor: [b] } : { joints: [b], circles: [], anchor: [a] };
  }
  return null;
}

// What a constraint reads: its joints, the circles whose radius unknown it reads, and its REFERENCES (a symmetric's line: the symmetry line
// stays, as the symmetric placement keeps it, task 563).
export function constraintOperands(state, c) {
  const joints = new Set(), circles = new Set(), references = new Set();
  const addShape = (id) => {
    const s = findShapeById(state.shapes, id);
    if (!s) return;
    for (const j of s.joints || []) joints.add(j);
    if (hasRadiusUnknown(s)) circles.add(s.id);
  };
  if (isPatternConstraint(c)) {
    // task 658: what follows a pattern's edited source is its COPIES (their points and circle radii); the sources, the centre and the
    // direction lines are never brought in by the pattern
    const o = patternCopyOperands(c, state.shapes);
    o.joints.forEach((j) => joints.add(j));
    o.circles.forEach((s) => circles.add(s));
  } else if (c.type === T.SYMMETRIC) {
    const o = symmetricOperands(c, state.shapes);
    if (o) {
      for (const p of o.pairs) for (const j of p) joints.add(j);
      for (const [q, a1, a2] of o.onLine) { joints.add(q); joints.add(a1); joints.add(a2); }
      for (const s of o.sizes || []) if (hasRadiusUnknown(s)) circles.add(s.id);
      for (const j of o.line) references.add(j);
    }
  } else {
    for (const j of Array.isArray(c.joints) ? c.joints : []) joints.add(j);
    if (c.joint) joints.add(c.joint);
    for (const id of [c.shape, c.line, c.circle, ...(Array.isArray(c.shapes) ? c.shapes : [])]) if (id) addShape(id);
  }
  for (const j of [...joints]) if (!state.joints.has(j)) joints.delete(j);   // an axis's reserved points: never unknowns
  return { joints, circles, references };
}

// THE solve of one step of a dimension's value edit (commitDimensionEdits, a single edit). Stage by stage: only the GIVING operand and what has
// had to follow it so far are unknowns (every other joint held, every other circle radius held), the sketch solved; when that cannot satisfy
// every driving constraint, the constraints left unsatisfied bring their operands in (never a symmetric's line; the anchor only through a
// constraint of its own, never through the edited dimension) and the stage is solved again; when nothing more can come in, the anchor gives
// way too; when even that cannot, the plain solve of the whole sketch (least change over every unknown, as before task 611).
// memo (one per edit, kept across its value steps): { giver, joints, circles, anchor } -- the giver read once, the unknowns grown so far.
// Returns the solve result of the stage that was kept.
export function solveGivingWay(state, c, memo, iter = SolverConfig.ITERATIONS || 500) {
  if (!('giver' in memo)) memo.giver = editGiver(state, c);
  const g = memo.giver;
  if (!g) return state.engine.solve(iter);
  const cs = () => state.constraints.filter(isDriving);
  const cluster = (ids) => { const out = new Set(); const list = cs(); for (const id of ids) for (const j of getCoincidentJoints(id, list)) out.add(j); return out; };
  if (!memo.joints) { memo.joints = cluster(g.joints); memo.circles = new Set(g.circles); memo.anchor = cluster(g.anchor); }
  const anchor = memo.anchor;
  for (;;) {
    const snap = snapshotSolverState(state.joints, state.shapes, state.constraints);
    const held = [...state.joints].filter(([id, j]) => j && !j.fixed && !memo.joints.has(id)).map(([, j]) => [j, j.fixed]);
    const temps = state.shapes.filter(s => hasRadiusUnknown(s) && !memo.circles.has(s.id)).map(s => ({ type: T.DISTANCE, shape: s.id, isRadius: true, value: s.radius }));
    let res = null;
    try {
      for (const [j] of held) j.fixed = true;
      state.constraints.push(...temps);
      res = state.engine.solve(iter);
    } finally {
      for (const [j, was] of held) j.fixed = was;
      for (const t of temps) { const i = state.constraints.indexOf(t); if (i >= 0) state.constraints.splice(i, 1); }
    }
    const unsatisfied = cs().filter(k => measureResidual(k, state.joints, state.shapes) > EPS_SAT);
    if (res && res.converged && !res.stalled && !unsatisfied.length) return res;
    // bring in the operands of what could not be kept
    const n = memo.joints.size + memo.circles.size;
    for (const k of unsatisfied) {
      if (k === c) continue;   // the edited dimension: its operands are the giver and the anchor
      const o = constraintOperands(state, k);
      for (const j of o.joints) if (!o.references.has(j)) for (const m of cluster([j])) { memo.joints.add(m); anchor.delete(m); }
      for (const s of o.circles) memo.circles.add(s);
    }
    restoreSolverState(state.joints, state.shapes, snap);
    if (memo.joints.size + memo.circles.size > n) continue;
    // nothing more can come in: the anchor gives way too (it could not stay)
    if (!anchor.size) break;
    for (const j of anchor) memo.joints.add(j);
    anchor.clear();
  }
  memo.giver = null;   // the rest of this edit is the plain solve
  return state.engine.solve(iter);
}
