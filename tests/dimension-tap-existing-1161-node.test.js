// tests/dimension-tap-existing-1161-node.test.js -- TASK 1161 (node, through tests/helpers/node-app.js, Shaper's Design tab): with the DIMENSION tool
// active, the owner tapped a dimension he had just placed to select it ("I mostly was trying to select the dim I had placed but instead points are
// inserted"). Reduced from his report (rect 2 of the session: (-200,-280)-(400,120) mm, its 400 vertical and 600 horizontal dimensions; a free line for E):
//  A. a tap ON the dimension's label selects it (the Select tool's press: selection-tools.js), on a finger and with a mouse;
//  B. a tap on its dimension LINE selects it (the label-or-line pick of the value box, numeric-input-manager.js dimensionAt);
//  C. a tap / a press-drag on empty ground leaves NO grid-snap dot (the "point" he saw) and no snap held after the lift;
//  D. a double tap on the label opens its value box (500 ms / 22 px on a finger, the Select tool's rule);
//  E. while a new dimension's value box is open, a tap on the existing dimension's line still puts its name in the box (task 866);
//  and no tap of the tool adds a joint or a constraint.
import assert from 'node:assert';
import { open, createProfile, createNamedDesign } from './helpers/node-app.js';

const S = 'sketch-1';
const J = (id, x, y) => [id, { x, y, fixed: false, sketchId: S }];
const DOC = {
  version: 3, hosts: {},
  geometry: {
    joints: [['j_origin', { x: 0, y: 0, fixed: true, sketchId: S }], J('a', -200, -280), J('b', 400, -280), J('c', 400, 120), J('d', -200, 120), J('e', -150, -200), J('f', -50, -150)],
    shapes: [
      { id: 'L1', type: 'line', joints: ['a', 'b'], sketchId: S }, { id: 'L2', type: 'line', joints: ['b', 'c'], sketchId: S },
      { id: 'L3', type: 'line', joints: ['d', 'c'], sketchId: S }, { id: 'L4', type: 'line', joints: ['a', 'd'], sketchId: S },
      { id: 'L5', type: 'line', joints: ['e', 'f'], sketchId: S }, // a free line: its length dimension drives (task E)
    ],
    constraints: [
      { type: 'horizontal', joints: ['a', 'b'] }, { type: 'vertical', joints: ['b', 'c'] }, { type: 'horizontal', joints: ['d', 'c'] }, { type: 'vertical', joints: ['a', 'd'] },
      { type: 'distance', joints: ['b', 'c'], value: 400, offset: -15.7794885990686, isRadius: false, isDriven: false, driven: false, dimMode: 'vertical', name: 'd1', dimSign: 1, dimSignMode: 'vertical' },
      { type: 'distance', joints: ['d', 'c'], value: 600, offset: 159.27547924432417, isRadius: false, isDriven: false, driven: false, dimMode: 'horizontal', name: 'd2', dimSign: 1, dimSignMode: 'horizontal' },
    ],
    sketches: [{ id: S, name: 'Sketch 1', visible: true }], activeSketchId: S, groups: [], profiles: [], parameters: [],
  },
};

const quiet = async (fn) => { const l = console.log, w = console.warn, i = console.info; console.log = () => {}; console.warn = () => {}; console.info = () => {}; try { return await fn(); } finally { console.log = l; console.warn = w; console.info = i; } };
const profile = await createProfile();
await createNamedDesign(profile, 'shaper', 'Dim taps 1161', DOC);
const app = await open({ host: 'shaper', profile });
const failures = [];
const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); if (!ok) failures.push(msg); };
try {
  const st = app.state, svg = app.svg;
  Object.assign(st.view, { x: 100, y: -60, w: 1000 }); const rc = svg.getBoundingClientRect(); st.view.h = st.view.w / (rc.width / rc.height);
  svg.setAttribute('viewBox', `${st.view.x - st.view.w / 2} ${st.view.y - st.view.h / 2} ${st.view.w} ${st.view.h}`);
  app.frames(2);
  const dimIdx = st.constraints.findIndex((c) => c.name === 'd2');
  const dim = () => st.constraints[dimIdx];
  const label = () => svg.querySelector(`.dim-label[data-constraint-idx="${dimIdx}"]`);
  const counts = () => `${st.joints.size} joints, ${st.constraints.length} constraints`;
  const before = counts();
  const selectedDim = () => st.selectedConstraints && st.selectedConstraints.has(dim()) && st.selectedConstraints.size === 1;
  // the grid-snap dot svg-renderer.js draws (a filled #2563eb circle at opacity 0.8): what the owner saw as an inserted point
  const gridDots = () => (svg.innerHTML.match(/<circle[^>]*--sk-constraint-stroke, #2563eb[^>]*opacity="0\.8"/g) || []).length;
  const boxOpen = () => { const el = app.document.getElementById('dimInput'); return !!(el && !el.classList.contains('hidden')); };
  const clear = () => { st.selectedConstraints.clear(); st.selectedShapes.clear(); st.selectedJoints.clear(); app.frames(); };
  const tap = (p, o) => { app.down(p.x, p.y, o); app.up(p.x, p.y, o); };
  const gp = dim().glyphPos; const onLabel = app.toScreen(gp.x, gp.y);
  // a point ON the 600 dimension line, a third of the way along (away from its label): the line runs at the label's height
  const onLine = app.toScreen(-200 + 600 / 6, gp.y);
  const empty = app.toScreen(190, 350); // the empty ground of his screenshot's dot

  app.tool('dim');
  check(!!label(), 'the 600 dimension has its label in the canvas');
  for (const pointerType of ['touch', 'mouse']) {
    clear(); await app.pause(550);
    await quiet(() => tap(onLabel, { pointerType, target: label }));
    check(selectedDim(), `A (${pointerType}): a tap on the dimension's label selects it (selected: ${st.selectedConstraints.size})`);
    check(!boxOpen(), `A (${pointerType}): a single tap does not open the value box`);
    clear(); await app.pause(550);
    await quiet(() => tap(onLine, { pointerType }));
    check(selectedDim(), `B (${pointerType}): a tap on its dimension line selects it (selected: ${st.selectedConstraints.size})`);
    clear(); await app.pause(550);
    await quiet(() => tap(empty, { pointerType }));
    check(gridDots() === 0, `C (${pointerType}): a tap on empty ground leaves no grid-snap dot (dots drawn: ${gridDots()})`);
    check(!(st.snapTarget && st.snapTarget.type === 'grid') && !(st.activeSnap && st.activeSnap.type === 'grid'), `C (${pointerType}): no grid snap held after the lift (${JSON.stringify(st.snapTarget && st.snapTarget.type)})`);
  }
  // C2: his press-drag on empty ground (112.475 -> 113.377 in the trace)
  await quiet(() => { const a = app.toScreen(90, 300), b = app.toScreen(190, 370); app.down(a.x, a.y, { pointerType: 'touch' }); for (let i = 1; i <= 8; i++) app.move(a.x + (b.x - a.x) * i / 8, a.y + (b.y - a.y) * i / 8, { pointerType: 'touch', buttons: 1 }); app.up(b.x, b.y, { pointerType: 'touch' }); });
  check(gridDots() === 0, `C2: a press-drag on empty ground leaves no grid-snap dot (dots drawn: ${gridDots()})`);
  check(counts() === before, `A-C: no joint or constraint added by the taps (${before} -> ${counts()})`);
  // D: his double tap (117.232 + 117.411: 179 ms apart, 4 px apart)
  clear(); await app.pause(550);
  await quiet(async () => { tap(onLabel, { pointerType: 'touch', target: label }); await app.pause(150); tap({ x: onLabel.x + 3, y: onLabel.y - 3 }, { pointerType: 'touch', target: label }); });
  check(boxOpen(), 'D: a double tap on the label opens its value box');
  check(counts() === before, `D: still no joint or constraint added (${counts()})`);
  // E: while a NEW dimension's value box is open, a tap on the existing dimension's line still puts its name in the box (task 866), not a selection
  await quiet(() => app.esc()); app.tool('dim'); clear(); await app.pause(550);
  await quiet(() => { const e1 = app.toScreen(-100, -175), drop = app.toScreen(-80, -215); tap(e1, { pointerType: 'touch' }); app.move(drop.x, drop.y, { pointerType: 'touch' }); tap(drop, { pointerType: 'touch' }); });
  check(boxOpen(), 'E: the new dimension\'s value box is open');
  const box = app.document.getElementById('dimInput'); box.select();
  await quiet(() => tap(onLine, { pointerType: 'touch' }));
  check(box.value === 'd2' && boxOpen(), `E: a tap on the 600 dimension's line inserts its name into the open box (box: ${JSON.stringify(box.value)})`);
  check(!st.selectedConstraints.has(dim()), 'E: and does not select it');
  await quiet(() => app.esc());
} finally {
  await app.close();
}
if (failures.length) { console.log(`\n${failures.length} FAILED`); process.exit(1); }
console.log('\ndimension-tap-existing-1161-node: all checks passed');
