// packages/core/midpoint.js - TASK 1060: the MIDPOINT constraint type, DECLARED ONCE. PURE (no DOM). Its entry (MIDPOINT_TYPE) is the one place
// every consumer reads this type from, through #core/constraint-registry.js (the entry shape is documented there): the stored record (two forms),
// the duplicate test, the solver rows and their operands, the verifier, the transform effect, the joint pairs, the glyph, the names, and what it
// does when its line is deleted or its arc is split / trimmed.
//
// Stored forms (constants.js CONSTRAINT_TYPES.MIDPOINT):
//   { type: 'midpoint', joints: [a, b, m] }   m halfway from a to b (a line's two ends, or any two points: the Midpoint tool's three points)
//   { type: 'midpoint', joint, shape }        task 875: the point IS the sweep midpoint of the ARC `shape` (Fusion's addMidPoint(point, arc))

import { CONSTRAINT_TYPES } from './constants.js';
import { addGrad } from './solver/grad.js';
import { arcMidpointFromChord, arcSweepInfo, arcSweepMidpoint } from './geometry.js';
import { shapesTouching, jointOnShape } from './constraint-forms.js';

// TASK 875: the rows of the arc midpoint (the midpoint Definition's arc form), f = M - m with M = c + r n, r = |s - c| (the arc's live radius
// through its first rim joint, as _radiusOperand), n = dir R d / |d|, d = e - s, R (x, y) = (y, -x):
//   d f / d m = -I;  d f / d c = I - n u^T (u = (s - c) / r);  d f / d e = r N;  d f / d s = n u^T - r N,  N = d n / d d = (dir / |d|) (R - p dhat^T), p = R dhat
function arcMidpointGrad(joints, dir, positions, outRows) {
  const [c, s, e, m] = joints;
  const cx = positions[c*2], cy = positions[c*2+1], sx = positions[s*2], sy = positions[s*2+1], ex = positions[e*2], ey = positions[e*2+1];
  const r = Math.hypot(sx - cx, sy - cy) || 1e-12, ux = (sx - cx) / r, uy = (sy - cy) / r;
  const dl = Math.hypot(ex - sx, ey - sy) || 1e-12, hx = (ex - sx) / dl, hy = (ey - sy) / dl;
  const px = hy, py = -hx, nx = dir * px, ny = dir * py, k = dir / dl;
  const N00 = k * (0 - px * hx), N01 = k * (1 - px * hy), N10 = k * (-1 - py * hx), N11 = k * (0 - py * hy);
  const [rx, ry] = outRows;
  addGrad(rx, c, 1 - nx * ux, -nx * uy);           addGrad(ry, c, -ny * ux, 1 - ny * uy);
  addGrad(rx, s, nx * ux - r * N00, nx * uy - r * N01); addGrad(ry, s, ny * ux - r * N10, ny * uy - r * N11);
  addGrad(rx, e, r * N00, r * N01);                 addGrad(ry, e, r * N10, r * N11);
  addGrad(rx, m, -1, 0);                            addGrad(ry, m, 0, -1);
}

export const MIDPOINT_TYPE = Object.freeze({
  type: CONSTRAINT_TYPES.MIDPOINT,
  label: 'Midpoint',
  icon: '◐',
  structural: true,

  // three joints (a line's ends + the point), or task 875's point + ARC { joint, shape }
  validate: (params) => (params.joints && Array.isArray(params.joints) && params.joints.length === 3) || (!params.joints && !!(params.joint && params.shape)),
  record: (params) => {
    // task 875: a point on an ARC's sweep midpoint is { joint, shape } (Fusion's addMidPoint(point, arc)); a line's is joints [a, b, m]
    if (params.joint && params.shape && !params.joints) return { type: CONSTRAINT_TYPES.MIDPOINT, joint: params.joint, shape: params.shape };
    if (!params.joints || params.joints.length !== 3) return null;
    return { type: CONSTRAINT_TYPES.MIDPOINT, joints: params.joints.slice() };
  },
  // (moved verbatim from constraints.js hasConstraint)
  same: (c, params) => {
    if (c.joints && params.joints && c.joints.length === 3 && params.joints.length === 3) {
      // joints[2] is the midpoint joint — must match exactly
      if (c.joints[2] !== params.joints[2]) return false;
      // Endpoints (joints[0], joints[1]) can be in either order
      const cEnds = new Set([c.joints[0], c.joints[1]]);
      if (cEnds.has(params.joints[0]) && cEnds.has(params.joints[1])) {
        return true;
      }
    }
    // task 875: the arc form, the same point on the same arc
    return !!(c.joint && c.shape && c.joint === params.joint && c.shape === params.shape);
  },
  // the ConstraintManager's lookup of the one it just added: the newest midpoint (as before task 1060)
  justAdded: () => true,
  // TASK 1068: why it cannot exist at all (ConstraintManager._mathPreCheck: every joint FIXED and the point not at the middle of its two ends /
  // of its arc's sweep; moved verbatim from the pre-check's case)
  impossible: (params, ctx) => {
    const pos = (id) => { const j = ctx.joints.get(id); return j ? { x: j.x, y: j.y } : null; };
    // task 875: the arc form: the arc's three joints and the point all held, the point off the arc's sweep midpoint
    if (params.joint && params.shape && !params.joints) {
      const arc = ctx.shapes.find(s => s && s.id === params.shape);
      if (!arc || arc.type !== 'arc' || !arc.joints || arc.joints.length < 3) return null;
      const ids = [...arc.joints.slice(0, 3), params.joint];
      if (!ids.every(ctx.fixed)) return null;
      const [pc, ps, pe, pm] = ids.map(pos);
      if (!pc || !ps || !pe || !pm) return null;
      const M = arcSweepMidpoint(pc, ps, pe, { sweep: arc.sweep });
      return Math.hypot(pm.x - M.x, pm.y - M.y) > ctx.tol ? 'all joints are fixed and the point is not at the arc midpoint' : null;
    }
    if (!params.joints || params.joints.length !== 3) return null;
    const [ep1, ep2, mid] = params.joints;
    if (ctx.fixed(ep1) && ctx.fixed(ep2) && ctx.fixed(mid)) {
      const p1 = pos(ep1), p2 = pos(ep2), pm = pos(mid);
      if (p1 && p2 && pm) {
        const mx = (p1.x + p2.x) / 2;
        const my = (p1.y + p2.y) / 2;
        if (Math.hypot(pm.x - mx, pm.y - my) > ctx.tol) return 'all joints are fixed and midpoint does not lie at center';
      }
    }
    return null;
  },
  // its joints and every shape with one of them; the arc form: its point and its arc
  geometry: (c, shapes) => ({
    joints: [...(c.joints || []), ...(c.joint ? [c.joint] : [])],
    shapes: [...(c.joints ? shapesTouching(c.joints, shapes) : []), ...(c.shape ? [c.shape] : [])],
  }),

  solver: {
    rows: 2,
    computeError: (params, positions) => {
      if (params.onArc) {
        if (params.joints.length < 4) return [0, 0];
        const [c, s, e, m] = params.joints;
        const M = arcMidpointFromChord(positions[c*2], positions[c*2+1], positions[s*2], positions[s*2+1], positions[e*2], positions[e*2+1], params.dir);
        return [M.x - positions[m*2], M.y - positions[m*2+1]];
      }
      const a = params.joints[0], b = params.joints[1], m = params.joints[2];
      const ax = positions[a*2], ay = positions[a*2+1];
      const bx = positions[b*2], by = positions[b*2+1];
      const mx = positions[m*2], my = positions[m*2+1];
      return [ (ax + bx) * 0.5 - mx, (ay + by) * 0.5 - my ];
    },
    computeJacobian: (params, positions, outRows) => {
      // Full BIDIRECTIONAL Jacobian for residual [(ax+bx)/2 - mx, (ay+by)/2 - my]. Constraining the
      // midpoint (e.g. coincident -> origin to center a shape) now translates the endpoints too, not just
      // slaves m to a,b. Least-change keeps placing-a-marker behaviour: m free + endpoints held -> only m
      // moves; a pinned m -> the endpoints follow.
      if (params.onArc) { if (params.joints.length >= 4) arcMidpointGrad(params.joints, params.dir, positions, outRows); return; }
      const a = params.joints[0], b = params.joints[1], m = params.joints[2];
      addGrad(outRows[0], a, 0.5, 0); addGrad(outRows[0], b, 0.5, 0); addGrad(outRows[0], m, -1, 0);
      addGrad(outRows[1], a, 0, 0.5); addGrad(outRows[1], b, 0, 0.5); addGrad(outRows[1], m, 0, -1);
    },
    // the arc form { joint, shape }: joints [centre, start, end, point] and the arc's direction (#core/geometry.js arcSweepInfo: its stored sweep,
    // or the shortest way for an arc that stores none, at this assembly's positions). An operand that does not resolve leaves no joints: the
    // Definition's explicit zero rows. (Moved verbatim from engine.js _assemble; the joints form needs none: its record names its joints.)
    operandParams: (c, ctx) => {
      if (!(c.joint && c.shape)) return null;
      const jointIndexMap = ctx.jointIndex, densePositions = ctx.positions;
      const shape = ctx.shapeOf(c.shape);
      const params = { onArc: true };
      const ids = shape && shape.type === 'arc' && shape.joints && shape.joints.length >= 3 ? [shape.joints[0], shape.joints[1], shape.joints[2], c.joint].map(id => jointIndexMap.get(id)) : [];
      if (ids.length === 4 && ids.every(i => typeof i === 'number')) {
        const at = (i) => ({ x: densePositions[i*2], y: densePositions[i*2+1] });
        params.joints = ids;
        params.dir = arcSweepInfo(at(ids[0]), at(ids[1]), at(ids[2]), { sweep: shape.sweep }).dir;
      }
      return params;
    },
  },

  // the distance of the point from the middle of its two ends / from its arc's sweep midpoint (moved verbatim from constraint-verifier.js)
  residual: (c, joints, shapes) => {
    // task 875: the arc form { joint, shape }: |point - the arc's sweep midpoint| (geometry.js arcSweepMidpoint, the solver row's point)
    if (c.joint && c.shape && !c.joints) {
        const arc = shapes.find(s => s && s.id === c.shape);
        if (!arc || arc.type !== 'arc' || !arc.joints || arc.joints.length < 3) return 0;
        const [pc, ps, pe] = arc.joints.slice(0, 3).map(id => joints.get(id)), pm = joints.get(c.joint);
        if (!pc || !ps || !pe || !pm) return 0;
        const M = arcSweepMidpoint(pc, ps, pe, { sweep: arc.sweep });
        return Math.hypot(pm.x - M.x, pm.y - M.y);
    }
    if (!c.joints || c.joints.length !== 3) return 0;
    const p1 = joints.get(c.joints[0]), p2 = joints.get(c.joints[1]), mid = joints.get(c.joints[2]);
    if (!p1 || !p2 || !mid) return 0;
    return Math.hypot(mid.x - (p1.x + p2.x) / 2, mid.y - (p1.y + p2.y) / 2);
  },

  // TASK 1068: its creation PLACEMENT group (#core/creation-placement.js placementKey: the fitted who-moves table's key; moved verbatim from
  // placementKey's case)
  placement: Object.freeze({
    key: (c, q) => {
      if (c.joint && c.shape && !c.joints) { const s = q.shape(c.shape); return s && s.type === 'arc' ? 'midpoint-arc' : null; }   // task 875
      return Array.isArray(c.joints) && c.joints.length === 3 && q.lineOfPair(c.joints[0], c.joints[1]) ? 'midpoint' : null;
    },
  }),
  transform: Object.freeze({ rotate: 'keep', scale: 'keep' }),
  // [a, b, m]: the two ends are one operand (a line's own pair)
  jointPairs: Object.freeze({ 3: [[0, 1]] }),
  // the arc form: the point it holds ON its arc (constraint-forms.js jointOnShape)
  onCurve: jointOnShape,
  // the joints form: its point and the two ends it sits halfway between (a line's ends: it goes when that line is deleted, delete-manager.js;
  // the Design panel row names that line, #ui/geometry-labels.js; Break splits the line there, curve-cuts.js)
  pointOnPair: (c) => (Array.isArray(c.joints) && c.joints.length === 3 ? { ends: [c.joints[0], c.joints[1]], point: c.joints[2] } : null),
  // the arc form halves its arc's SWEEP: when that arc is split (break.js) or trimmed (trim.js) the sweep is gone, and so is the midpoint
  halvesSweep: true,
  // one glyph ON its point (glyph.at: its middle point, else its arc-form point, else the middle of its two ends), in its point's glyph bucket
  glyph: Object.freeze({
    id: 'glyph-midpoint', anchor: 'onPoint',
    // (moved verbatim from the renderer's midpoint glyph case)
    at: (c, joints) => {
      let mx, my;
      if (c.joints && c.joints.length >= 3) {
          const midJ = joints.get(c.joints[2]);
          if (midJ) { mx = midJ.x; my = midJ.y; }
      }
      if (mx === undefined && c.joint) {   // task 875: the arc form { joint, shape }: at the point
          const midJ = joints.get(c.joint);
          if (midJ) { mx = midJ.x; my = midJ.y; }
      }
      if (mx === undefined && c.joints && c.joints.length >= 2) {
          const j1 = joints.get(c.joints[0]);
          const j2 = joints.get(c.joints[1]);
          if (j1 && j2) { mx = (j1.x + j2.x)/2; my = (j1.y + j2.y)/2; }
      }
      return mx === undefined ? null : { x: mx, y: my };
    },
  }),
});
