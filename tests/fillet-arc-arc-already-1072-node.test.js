// tests/fillet-arc-arc-already-1072-node.test.js - TASK 1072 (BUG-560): a fillet between two ARCS is a fillet. The same 90-degree corner
// filleted three ways at R 8 (line-line, line-arc, arc-arc); a second Fillet pick at each rim of the fillet arc says "This corner is already
// filleted" (#core/fillet.js diagnoseNoFillet reads isLiveFillet: V and the two tangent legs, either tangent form, #core/fillet-structure.js).
// Was: the arc-arc rims said "These curves already run tangent to each other: nothing to fillet" (only the { line, circle } tangent form was
// read). Also the corners that are no whole fillet (the rows the fix changes or keeps) and the drag guard (_keepsFillets, line legs only:
// unchanged, 1 / 1 / 0). SketchStudio through tests/helpers/node-app.js.
import assert from 'node:assert';
import { open } from './helpers/node-app.js';
import { deserializeDocument } from '#core/document.js';
import { findCornerAtJoint, applyFillet, diagnoseNoFillet } from '#core/fillet.js';
import { createNewtonSolver } from '#core/solver/engine.js';

const ALREADY = 'This corner is already filleted';
const TANGENT = 'These curves already run tangent to each other: nothing to fillet';
const docOf = (joints, shapes, constraints) => ({ version: 3, hosts: {}, geometry: {
  joints: [['j_origin', { x: 0, y: 0, fixed: true, sketchId: 'sketch-1' }], ...joints.map(([id, j]) => [id, { fixed: false, sketchId: 'sketch-1', ...j }])],
  shapes: shapes.map((s) => ({ sketchId: 'sketch-1', ...s })), constraints, parameters: [],
  sketches: [{ id: 'sketch-1', name: 'Sketch 1', visible: true }], activeSketchId: 'sketch-1', groups: [], profiles: [] } });
const CORNERS = {
  'line-line': docOf([['a', { x: -40, y: 0 }], ['k', { x: 0, y: 0 }], ['b', { x: 0, y: 40 }]],
    [{ id: 'A', type: 'line', joints: ['a', 'k'] }, { id: 'B', type: 'line', joints: ['k', 'b'] }], []),
  'line-arc': docOf([['a', { x: -40, y: 0 }], ['k', { x: 0, y: 0 }], ['c', { x: 40, y: 0 }], ['e', { x: 40, y: 40 }]],
    [{ id: 'A', type: 'line', joints: ['a', 'k'] }, { id: 'B', type: 'arc', joints: ['c', 'k', 'e'], sweep: false }], [{ type: 'equal', joints: ['c', 'k', 'c', 'e'] }]),
  'arc-arc': docOf([['c1', { x: -40, y: 0 }], ['s1', { x: -40, y: -40 }], ['k', { x: 0, y: 0 }], ['c2', { x: 0, y: 40 }], ['e2', { x: 40, y: 40 }]],
    [{ id: 'A', type: 'arc', joints: ['c1', 's1', 'k'], sweep: false }, { id: 'B', type: 'arc', joints: ['c2', 'k', 'e2'], sweep: false }],
    [{ type: 'equal', joints: ['c1', 's1', 'c1', 'k'] }, { type: 'equal', joints: ['c2', 'k', 'c2', 'e2'] }]),
};
const TANGENT_LINE_ARC = [[['a', { x: -40, y: 0 }], ['k', { x: 0, y: 0 }], ['c', { x: 0, y: 40 }], ['e', { x: 40, y: 40 }]],
  [{ id: 'A', type: 'line', joints: ['a', 'k'] }, { id: 'B', type: 'arc', joints: ['c', 'k', 'e'], sweep: false }]];
const TANGENT_ARC_ARC = [[['c1', { x: 0, y: -40 }], ['s1', { x: -40, y: -40 }], ['k', { x: 0, y: 0 }], ['c2', { x: 0, y: 40 }], ['e2', { x: 40, y: 40 }]],
  [{ id: 'A', type: 'arc', joints: ['c1', 's1', 'k'], sweep: true }, { id: 'B', type: 'arc', joints: ['c2', 'k', 'e2'], sweep: false }]];

const app = await open({ host: 'sketchstudio' });
const quiet = (fn) => { const l = console.log, w = console.warn; console.log = () => {}; console.warn = () => {}; try { return fn(); } finally { console.log = l; console.warn = w; } };
const load = (doc) => { deserializeDocument(JSON.parse(JSON.stringify(doc)), app.state); return app.state; };
const at = (S, j) => { const p = S.joints.get(j); return diagnoseNoFillet(S, { x: p.x, y: p.y }, 1); };
const fillet = (doc) => {
  const S = load(doc);
  const res = quiet(() => applyFillet(S, findCornerAtJoint(S, 'k'), 8));
  assert(res && res.success !== false, `the corner is filleted (${res && res.reason})`);
  return [S, S.shapes.find((s) => s.type === 'arc' && s.filletSharp)];
};
const dragGuardKeeps = (S) => {
  const eng = createNewtonSolver(S.joints, S.constraints, S.shapes, { maxIter: 1 });
  eng._packX = eng._pack();
  eng._keepsFillets(eng._packX);
  return eng._fillets.length;
};
try {
  // the three fillets: "already filleted" at both rims; the drag guard keeps the fillets with a LINE leg (unchanged by task 1072)
  const KEEPS = { 'line-line': 1, 'line-arc': 1, 'arc-arc': 0 };
  for (const [name, doc] of Object.entries(CORNERS)) {
    const [S, arc] = fillet(doc);
    const rims = [arc.joints[1], arc.joints[2]].map((j) => at(S, j));
    assert.deepStrictEqual(rims, [ALREADY, ALREADY], `${name}: a second Fillet pick at each rim says "${ALREADY}" (got ${JSON.stringify(rims)})`);
    assert.strictEqual(at(S, arc.joints[0]), ALREADY, `${name}: a pick at the fillet arc's centre says "${ALREADY}"`);
    assert.strictEqual(dragGuardKeeps(S), KEEPS[name], `${name}: the drag guard keeps ${KEEPS[name]} fillet(s)`);
  }
  // corners that are no whole fillet: a user Tangent between a line and an arc (the Tangent tool's form) and between two arcs
  let S = load(docOf(...TANGENT_LINE_ARC, [{ type: 'tangent', line: 'A', circle: 'B', shapes: ['A', 'B'] }]));
  assert.strictEqual(at(S, 'k'), TANGENT, 'a line and an arc meeting at an end with a user Tangent: they run tangent (was: "already filleted")');
  S = load(docOf(...TANGENT_ARC_ARC, [{ type: 'tangent', shapes: ['A', 'B'], branch: 'external' }]));
  assert.strictEqual(at(S, 'k'), TANGENT, 'two arcs meeting at an end with a user Tangent: they run tangent (unchanged)');
  // a fillet arc that lost a leg (its tangent and V's hold went with it) is a plain arc
  let arc; [S, arc] = fillet(CORNERS['line-line']);
  const legB = S.shapes.find((s) => s.type === 'line' && s.joints.includes(arc.joints[2]));
  S.shapes = S.shapes.filter((s) => s !== legB);
  S.constraints = S.constraints.filter((c) => c.line !== legB.id && c.shape !== legB.id);
  assert.strictEqual(at(S, arc.joints[1]), TANGENT, 'a fillet arc with one leg left: it runs tangent to that leg (was: "already filleted")');
  console.log('fillet-arc-arc-already-1072: all checks passed');
} finally {
  await app.close();
}
