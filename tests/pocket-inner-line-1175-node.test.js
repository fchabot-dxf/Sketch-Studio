// tests/pocket-inner-line-1175-node.test.js — TASK 1175 (owner ruling 2026-12-11, closes the OPEN item of TASK 1163's pick rule): in Shaper's Prepare, when an operation of a
// type whose VECTOR clears its whole inside (shaper.js CUT_TYPES `outlineClears`: the Pocket) already holds the vector (pick 'outline') of a closed loop, the LINE of a
// smaller loop lying inside it is taken "as if not selected": no membership, the card count unchanged. An AREA tap is unchanged (islands). On the Shaper node page
// (tests/helpers/node-app.js), through the page's own Prepare resolver (prepare-view.js resolveTarget at a world point) and cut-plan.js THE PICK RULE, on an outer
// rect 100 x 60 holding an inner rect, and a separate rect beside them:
//  1. togglePick of the inner line into an open Pocket holding the outer vector: nothing added ({ key: null, removed: false, area: null }), the row says "1 shape";
//     pickKeyOf with the operation's memberships = null (the stage's onToggleShape: no edit, no notice);
//  2. newPickedOperation(Pocket, [outer line, inner line]) and ([inner line, outer line]): ONE membership (the outer vector);
//  3. the inner line into a Pocket that does NOT hold the loop around it (empty; holding the separate rect's vector; holding the outer AREA): still added, as before;
//  4. the same taps into an Inside (a vector type that does not clear its inside): still added, as before (togglePick and the quick flow);
//  5. an AREA tap inside the inner loop into the Pocket holding the outer vector: added as before (the area, no pick);
//  6. the inner loop already a membership (it went in before the outer: unchanged by this task) is still taken out by a tap on its line.
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import { rect } from '#core/tool-ops.js';
import { findLoops } from '#core/loop-finder.js';
import { describeOperations } from '../apps/shaper/src/operations.js';
import { storeOps, applyStore } from '../apps/shaper/src/operations-store.js';
import * as CP from '../apps/shaper/src/cut-plan.js';
const { keyOf, newOperation, togglePick, newPickedOperation, pickKeyOf } = CP;

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });

const app = await open({ host: 'shaper' });
try {
  const st = app.state;
  const pv = () => app.prepare.view();
  app.modes.showMode('design');
  const outer = rect(st, 0, 0, 100, 60), inner = rect(st, 20, 20, 40, 40), side = rect(st, 120, 0, 160, 40);
  app.engine.solve(500);
  const loopOf = (r) => findLoops(st).find((l) => r.lines.every((e) => l.edges.includes(e)) && l.edges.length === r.lines.length).id;
  const O = loopOf(outer), I = loopOf(inner), S = loopOf(side);
  const toPrepare = () => { app.modes.showMode('design'); app.modes.showMode('prepare'); };
  const fresh = () => { app.prepare.ok(); applyStore(null); toPrepare(); };
  const pick = (x, y) => pv().resolveTarget({ x, y });
  const members = (op) => op.geometry.map((r) => [r.key, r.pick]);
  const rowOf = (op) => describeOperations(st).find((d) => d.id === op.id).regions.split(' · ').pop(); // its count (an operation made here has no bit yet: "Choose a tool · 1 shape")
  toPrepare();
  const failed = [];
  const section = (n, fn) => { try { fn(); } catch (e) { failed.push(n); console.log(`FAIL section ${n}: ${String(e.message).split(String.fromCharCode(10))[0]}`); app.prepare.cancel(); } };
  const OUT = pick(50, 0), IN = pick(30, 20), SIDE = pick(140, 0), IN_AREA = pick(30, 30), OUT_AREA = pick(10, 10);
  eq([OUT.id, OUT.pick, IN.id, IN.pick, SIDE.id, IN_AREA.id, IN_AREA.pick, OUT_AREA.id, OUT_AREA.pick], [O, 'outline', I, 'outline', S, I, undefined, O, undefined], '0: the resolver: the lines are vectors, inside = the area');

  // 1. togglePick of the inner line after the outer
  section(1, () => {
    fresh();
    const op = newOperation('pocket', [], st);
    togglePick(op, OUT, st);
    eq(members(op), [[keyOf('loop', O), 'outline']], '1: the outer line into an open Pocket: its vector goes in');
    eq(pickKeyOf('pocket', IN, st, op.geometry), null, '1: the inner line picks nothing for that Pocket (the stage makes no edit)');
    const r = togglePick(op, IN, st);
    eq(r, { key: null, removed: false, area: null }, '1: togglePick of the inner line: no add, no removal');
    eq(members(op), [[keyOf('loop', O), 'outline']], '1: the Pocket still holds the outer vector only');
    eq(rowOf(op), '1 shape', '1: its row still says "1 shape"');
  });

  // 2. the quick flow, both orders
  section(2, () => {
    for (const [name, targets] of [['[outer, inner]', [OUT, IN]], ['[inner, outer]', [IN, OUT]]]) {
      fresh();
      const { op, areas } = newPickedOperation('pocket', targets, st);
      eq([members(op), areas], [[[keyOf('loop', O), 'outline']], []], `2: newPickedOperation(Pocket, ${name}): ONE membership, the outer vector`);
      eq(rowOf(op), '1 shape', `2: ${name}: its row says "1 shape"`);
    }
  });

  // 3. a Pocket that does NOT hold the loop around it: added as before
  section(3, () => {
    fresh();
    let op = newOperation('pocket', [], st);
    togglePick(op, IN, st);
    eq(members(op), [[keyOf('loop', I), 'outline']], '3: the inner line into an EMPTY Pocket: added');
    fresh();
    op = newOperation('pocket', [], st);
    togglePick(op, SIDE, st);
    const r = togglePick(op, IN, st);
    eq([r.key, r.removed, members(op)], [keyOf('loop', I), false, [[keyOf('loop', S), 'outline'], [keyOf('loop', I), 'outline']]], '3: into a Pocket holding another loop\'s vector: added');
    fresh();
    op = newOperation('pocket', [], st);
    togglePick(op, OUT_AREA, st);
    togglePick(op, IN, st);
    eq(members(op), [[keyOf('loop', O), undefined], [keyOf('loop', I), 'outline']], '3: into a Pocket holding the outer AREA (not its vector): added');
    fresh();
    eq(members(newPickedOperation('pocket', [SIDE, IN], st).op), [[keyOf('loop', S), 'outline'], [keyOf('loop', I), 'outline']], '3: quick flow with a loop that is not around it: both');
  });

  // 4. an Inside (vector type that does not clear its inside): added as before
  section(4, () => {
    fresh();
    const op = newOperation('interior', [], st);
    togglePick(op, OUT, st);
    const r = togglePick(op, IN, st);
    eq([r.key, r.removed, members(op)], [keyOf('loop', I), false, [[keyOf('loop', O), 'outline'], [keyOf('loop', I), 'outline']]], '4: the inner line into an Inside holding the outer vector: added');
    eq(rowOf(op), '2 shapes', '4: its row says "2 shapes"');
    fresh();
    eq(members(newPickedOperation('interior', [IN, OUT], st).op), [[keyOf('loop', I), 'outline'], [keyOf('loop', O), 'outline']], '4: quick flow Inside [inner, outer]: both');
  });

  // 5. an AREA tap: unchanged
  section(5, () => {
    fresh();
    const op = newOperation('pocket', [], st);
    togglePick(op, OUT, st);
    const r = togglePick(op, IN_AREA, st);
    eq([r.key, r.removed, members(op)], [keyOf('loop', I), false, [[keyOf('loop', O), 'outline'], [keyOf('loop', I), undefined]]], '5: an area tap inside the inner loop into the Pocket holding the outer vector: added as before (the area)');
  });

  // 6. the inner loop already a membership: a tap on its line still takes it out
  section(6, () => {
    fresh();
    const op = newOperation('pocket', [], st);
    togglePick(op, IN, st);
    togglePick(op, OUT, st);
    eq(members(op), [[keyOf('loop', I), 'outline'], [keyOf('loop', O), 'outline']], '6: inner line THEN outer line in one open Pocket: both kept (unchanged by 1175)');
    const r = togglePick(op, IN, st);
    eq([r.key, r.removed, members(op)], [keyOf('loop', I), true, [[keyOf('loop', O), 'outline']]], '6: a tap on the held inner line takes it out');
  });
  assert.deepEqual(failed, [], `sections failed: ${failed.join(', ')}`);
  console.log(`pocket-inner-line-1175-node: ${checks} checks passed`);
} finally {
  await app.close?.();
}
process.exit(0);
