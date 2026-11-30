// tests/coincident-store-1073-node.test.js - TASK 1073 (step 1): a coincident of 3+ joints is stored as PAIRS by every add path. The ONE store
// step every path reaches (#core/constraints.js storeConstraint) applies the entry's expand (#core/coincident.js: the pairs (first, each other
// one)), so the add paths (ConstraintManager.createConstraint: every tool's; tool-ops constrain: a template recipe's; constraints.addConstraint;
// addConstraintObject: a mirror, a paste) store the same pairs as the restore path (restoreConstraintObject: a load, an undo) already did.
// Before task 1073 the first three stored a 3-joint request whole (tests/coincident-pairs-1071-node.test.js, its 3 KNOWN rows).
import assert from 'node:assert';
import * as ops from '#core/tool-ops.js';
import { ConstraintManager } from '#core/constraint-manager.js';
import { addConstraint, addConstraintObject, restoreConstraintObject } from '#core/constraints.js';
import { CONSTRAINT_TYPES } from '#core/constants.js';
import { coincidentClusters } from '#core/coincident-clusters.js';
import { getCoincidentJoints } from '#core/joints.js';
import { buildNodeMap } from '#core/loop-finder.js';
import { getCoincidentCluster } from '#core/fillet.js';
import { findCoincidentCluster } from '#ui/snap-detection.js';

const T = CONSTRAINT_TYPES;
// a fresh sketch with three free points a, b, c at one spot, each the end of its own line (a corner of three curves)
function corner() {
  const st = ops.newSketchState();
  const at = (x, y) => ops.click(st, x, y);
  const a = at(10, 10), b = at(10, 10), c = at(10, 10), d = at(60, 10), e = at(10, 60), f = at(-30, -30);
  st.shapes.push({ id: 'L1', type: 'line', joints: [a, d] }, { id: 'L2', type: 'line', joints: [b, e] }, { id: 'L3', type: 'line', joints: [c, f] });
  return { st, a, b, c };
}
const stored = (st) => st.constraints.filter((x) => x.type === T.COINCIDENT).map((x) => x.joints);

const PATHS = [
  ['ConstraintManager.createConstraint (every tool)', (st, j) => ConstraintManager.createConstraint(st, T.COINCIDENT, { joints: j }, { source: 'toolbar' })],
  ['tool-ops constrain (a template recipe)', (st, j) => ops.constrain(st, T.COINCIDENT, { joints: j })],
  ['constraints.addConstraint', (st, j) => addConstraint(st, T.COINCIDENT, { joints: j })],
  ['constraints.addConstraint, the joints as a Set', (st, j) => addConstraint(st, T.COINCIDENT, { joints: new Set(j) })],
  ['constraints.addConstraint, the joints as objects', (st, j) => addConstraint(st, T.COINCIDENT, { joints: j.map((id) => ({ id })) })],
  ['constraints.addConstraintObject (a mirror, a paste)', (st, j) => addConstraintObject(st, { type: T.COINCIDENT, joints: j })],
  ['constraints.restoreConstraintObject (a load, an undo)', (st, j) => restoreConstraintObject(st, { type: T.COINCIDENT, joints: j })],
];

const wrong = [];
for (const [name, add] of PATHS) {
  const { st, a, b, c } = corner();
  add(st, [a, b, c]);
  const got = stored(st);
  const ok = JSON.stringify(got) === JSON.stringify([[a, b], [a, c]]);
  console.log(`${ok ? 'PAIRS' : 'WRONG'} ${name}: ${JSON.stringify(got)}`);
  if (!ok) wrong.push(name);
}
assert.deepEqual(wrong, [], `the add paths that did not store a 3-joint request as the pairs (a, b), (a, c): ${wrong.join('; ')}`);

// a pair already stored is not stored twice by a NEW add (the duplicate test, per pair), and is by a restore (no duplicate test: task 1019)
{
  const { st, a, b, c } = corner();
  addConstraint(st, T.COINCIDENT, { joints: [a, b] });
  addConstraint(st, T.COINCIDENT, { joints: [a, b, c] });
  assert.deepEqual(stored(st), [[a, b], [a, c]], 'a new add skips the pair already stored');
  restoreConstraintObject(st, { type: T.COINCIDENT, joints: [a, b, c] });
  assert.deepEqual(stored(st), [[a, b], [a, c], [a, b], [a, c]], 'a restore puts back what it is given');
}
// a pair is stored as given (the entry's record: one record, its two ids)
{
  const { st, a, b } = corner();
  addConstraint(st, T.COINCIDENT, { joints: [a, b] });
  assert.deepEqual(stored(st), [[a, b]]);
}

// TASK 1073 (step 2): THE reader of the coincidence relation (#core/coincident-clusters.js coincidentClusters): a record links its first joint
// with each other one (a list made by hand can still hold a 3-joint record: every joint of it is read), a joint's direct partners in link order,
// its cluster in the order the links are swept (itself first), one leader per cluster
{
  const list = [{ type: 'coincident', joints: ['c', 'd'] }, { type: 'coincident', joints: ['b', 'c'] }, { type: 'coincident', joints: ['a', 'b'] },
    { type: 'coincident', joints: ['x', 'y', 'z'] }, { type: 'horizontal', joints: ['a', 'x'] }];
  const cc = coincidentClusters(list);
  assert.deepEqual(cc.links.map(([a, b]) => [a, b]), [['c', 'd'], ['b', 'c'], ['a', 'b'], ['x', 'y'], ['x', 'z']], 'the links, in record order');
  assert.ok(cc.links.every(([, , c]) => list.includes(c)), 'each link carries its record');
  assert.deepEqual([...cc.clusterOf('a')], ['a', 'b', 'c', 'd'], 'a cluster in the sweep order (from a)');
  assert.deepEqual([...cc.clusterOf('d')], ['d', 'c', 'b', 'a'], 'a cluster in the sweep order (from d)');
  assert.deepEqual([...cc.clusterOf('q')], ['q'], 'a joint in no link is its own cluster');
  assert.deepEqual(cc.partnersOf('b'), ['c', 'a'], 'the direct partners, in link order');
  assert.deepEqual(cc.partnersOf('q'), []);
  assert.ok(['a', 'b', 'c', 'd'].every((j) => cc.leaderOf(j) === 'a') && cc.leaderOf('z') === 'x' && cc.leaderOf('q') === 'q', 'one leader per cluster');
  // every reader reads every joint of the record (before task 1073 joints.js, the snap and the engine read its first pair only)
  assert.deepEqual([...getCoincidentJoints('z', list)], ['z', 'x', 'y'], 'getCoincidentJoints reads every joint');
  assert.deepEqual([...findCoincidentCluster('z', list)], ['z', 'x', 'y'], 'the snap cluster reads every joint');
  const st = { joints: new Map([['x', { x: 0, y: 0 }], ['y', { x: 5, y: 0 }], ['z', { x: 9, y: 9 }]]), shapes: [], constraints: list }; // apart: no spot joins them
  assert.deepEqual([...getCoincidentCluster(st, 'z')].sort(), ['x', 'y', 'z'], "the fillet's corner cluster reads every joint");
  const node = buildNodeMap(st);
  assert.ok(node('y') === node('z') && node('x') === node('z'), 'the loop finder reads every joint');
}
console.log(`coincident-store-1073: every add path (${PATHS.length}) stores a 3-joint coincident request as its pairs; coincidentClusters reads every joint of a record`);
