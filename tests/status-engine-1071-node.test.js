// tests/status-engine-1071-node.test.js - TASK 1071 (constraint registry batch 2g, ruling b): the status heuristic is RETIRED; the status and the
// debug overlay read the ENGINE (the nullspace of the constraint Jacobian, NewtonSolver.jointFreedom).
//   A analyzeConstraintStatus: no heuristic outputs (radialLocked, radialConstraints, dofSources); freedomDir = the engine's one direction of each
//     joint of freedom 1: along a line a point is held on, along the axis an H / V line from a fixed point leaves free, the tangent of the circle a
//     distance / a radius holds a point on about a fixed point; none for a joint of freedom 0 or 2.
//   B the debug overlay (SHOW_DEBUG_OVERLAY + SHOW_FREEDOM + SHOW_HEALTH): a joint of freedom 1 has its two whiskers along that direction (an H
//     line's free end: HORIZONTAL whiskers; the old overlay drew them across the locked axis), a point held about a fixed point has them along the
//     circle's tangent (no arc whisker), a free joint an X and a Y whisker, a fixed one none; no `src:` (provenance) line; a failing constraint's
//     residual on every point it binds.
// Fail-first: before task 1071 freedomDir did not exist and the H / V lines' whiskers were drawn across their free axis.
import assert from 'node:assert';
import { analyzeConstraintStatus } from '#core/constraint-status.js';
import { draw } from '#ui/svg-renderer.js';
import SettingsManager from '#core/settings-manager.js';

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const scenes = {
  distance: [[['a', { x: 0, y: 0, fixed: true }], ['j1', { x: 100, y: 0 }]], [], [{ id: 'D1', type: 'distance', joints: ['a', 'j1'], value: 100 }]],
  slanted: [[['a', { x: 0, y: 0, fixed: true }], ['b', { x: 10, y: 10, fixed: true }], ['j1', { x: 5, y: 5 }]], [{ id: 'L1', type: 'line', joints: ['a', 'b'] }], [{ type: 'pointOnLine', joint: 'j1', shape: 'L1' }]],
  radius: [[['c', { x: 0, y: 0, fixed: true }], ['r', { x: 10, y: 0 }]], [{ id: 'C1', type: 'circle', joints: ['c', 'r'] }], [{ type: 'distance', isRadius: true, shape: 'C1', value: 10 }]],
  hLine: [[['j_origin', { x: 0, y: 0, fixed: true }], ['p', { x: 30, y: 0 }]], [{ id: 'L', type: 'line', joints: ['j_origin', 'p'] }], [{ type: 'horizontal', joints: ['j_origin', 'p'] }]],
  vLine: [[['a', { x: 0, y: 0, fixed: true }], ['p', { x: 0, y: 30 }]], [{ id: 'L', type: 'line', joints: ['a', 'p'] }], [{ type: 'vertical', joints: ['a', 'p'] }]],
  free: [[['j1', { x: 100, y: 50 }]], [], []],
};
const status = (name) => { const [j, shapes, constraints] = scenes[name]; return analyzeConstraintStatus({ joints: new Map(j), shapes, constraints }); };
const along = (d, x, y) => { const m = Math.hypot(x, y) * Math.hypot(d.x, d.y); return Math.abs(Math.abs((d.x * x + d.y * y) / m) - 1) < 1e-9; }; // parallel, either way

// ---- A the status
{
  const s = status('distance');
  ok(!('radialLocked' in s) && !('radialConstraints' in s) && !('dofSources' in s), 'A: no heuristic output (radialLocked, radialConstraints, dofSources)');
  ok(s.jointDOFs.get('j1') === 1 && s.freedomDir.has('j1') && along(s.freedomDir.get('j1'), 0, 1), `A: a point a distance holds about a fixed point moves along the tangent (${JSON.stringify(s.freedomDir.get('j1'))})`);
  ok(!s.freedomDir.has('a') && s.jointDOFs.get('a') === 0, 'A: a fixed point has no direction');
}
ok(along(status('slanted').freedomDir.get('j1'), 1, 1), 'A: a point on a slanted fixed line moves along the line');
ok(along(status('radius').freedomDir.get('r'), 0, 1), "A: a circle's rim with a fixed centre and a radius moves along the tangent");
ok(along(status('hLine').freedomDir.get('p'), 1, 0) && status('hLine').lockedAxisY.has('p'), "A: an H line's free end moves along X (Y locked)");
ok(along(status('vLine').freedomDir.get('p'), 0, 1) && status('vLine').lockedAxisX.has('p'), "A: a V line's free end moves along Y (X locked)");
ok(status('free').jointDOFs.get('j1') === 2 && !status('free').freedomDir.has('j1'), 'A: a free point (freedom 2) has no one direction');

// ---- B the debug overlay
SettingsManager.set('SHOW_DEBUG_OVERLAY', true); SettingsManager.set('SHOW_FREEDOM', true); SettingsManager.set('SHOW_HEALTH', true);
globalThis.window = globalThis.window || {};
function overlay(name, stats = null) {
  const [j, shapes, constraints] = scenes[name];
  window.__lastSolveStats = stats;
  const svg = { viewBox: { baseVal: { x: -200, y: -200, width: 400, height: 400 } }, getBoundingClientRect: () => ({ x: 0, y: 0, width: 400, height: 400 }), innerHTML: '' };
  draw(new Map(j), shapes, svg, null, null, constraints, new Set(), new Set(), null, null, new Set(), null, null, null, null, false, null);
  const out = (svg.innerHTML.match(/<g class="debug-joint-label-overlay"[\s\S]*$/) || [''])[0];
  return {
    labels: [...out.matchAll(/class="debug-joint-label">([^<]*)</g)].map((x) => x[1]),
    whiskers: [...out.matchAll(/<line class="debug-whisker" x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)"/g)].map((x) => x.slice(1).map(Number)),
    arcs: (out.match(/debug-whisker-arc/g) || []).length,
  };
}
const dirOf = ([x1, y1, x2, y2]) => [x2 - x1, y2 - y1];
const at = (w, x, y) => Math.hypot(w[0] - x, w[1] - y) < 3;
{
  const o = overlay('hLine');
  const mine = o.whiskers.filter((w) => at(w, 30, 0));
  ok(mine.length === 2 && mine.every((w) => along({ x: 1, y: 0 }, ...dirOf(w))), `B: an H line's free end: two HORIZONTAL whiskers (${JSON.stringify(mine)})`);
  ok(o.whiskers.length === 2, 'B: none at the fixed origin');
}
{
  const o = overlay('vLine');
  ok(o.whiskers.length === 2 && o.whiskers.every((w) => at(w, 0, 30) && along({ x: 0, y: 1 }, ...dirOf(w))), `B: a V line's free end: two VERTICAL whiskers (${JSON.stringify(o.whiskers)})`);
}
{
  const o = overlay('distance');
  ok(o.arcs === 0 && o.whiskers.length === 2 && o.whiskers.every((w) => at(w, 100, 0) && along({ x: 0, y: 1 }, ...dirOf(w))), `B: a point held about a fixed point: two whiskers along the tangent, no arc (${JSON.stringify(o.whiskers)})`);
  ok(o.labels.includes('j1 (I) d1 [X]') && !o.labels.some((l) => l.startsWith('src:')), `B: the label is the engine's DOF and locked axis, no src: line (${JSON.stringify(o.labels)})`);
}
{
  const o = overlay('slanted');
  ok(o.whiskers.length === 2 && o.whiskers.every((w) => along({ x: 1, y: 1 }, ...dirOf(w))), 'B: a point on a slanted line: its whiskers along the line');
}
{
  const o = overlay('free');
  ok(o.whiskers.length === 2 && along({ x: 1, y: 0 }, ...dirOf(o.whiskers[0])) && along({ x: 0, y: 1 }, ...dirOf(o.whiskers[1])), 'B: a free point: an X and a Y whisker');
}
{
  const o = overlay('distance', { constraintErrors: [{ id: 'D1', residual: 0.5, satisfied: false }] });
  ok(o.labels.filter((l) => l === 'res: 0.5000').length === 2, `B: a failing distance's residual on both its points (${JSON.stringify(o.labels)})`);
  const quiet = overlay('distance', { constraintErrors: [{ id: 'D1', residual: 0.0001, satisfied: true }] });
  ok(!quiet.labels.some((l) => l.startsWith('res:')), 'B: no residual line under the tolerance');
}
window.__lastSolveStats = null;
SettingsManager.set('SHOW_HEALTH', false);
console.log(`status-engine-1071: ${checks} checks passed`);
