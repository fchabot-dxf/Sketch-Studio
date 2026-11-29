// tests/dimension-touch-second-pick-1069-node.test.js - TASK 1069 (BUG-526), in Node through the app's own pointer listeners (tests/helpers/node-app.js):
// while a dimension is being placed, a press is its DROP unless it is ON another curve / point within the MOUSE reach (SNAP.LINE_PX / AXIS_PX 20 px),
// on touch too (owner ruling 2026-11-29, option b): the touch boost (TOUCH_SNAP_BOOST, 40 px) no longer makes the origin / an axis 29 px away a second
// pick. Every other touch pick keeps the 40 px reach (here: the first tap on the line, 30 px off it).
// Rows (SketchStudio; a free tilted line well clear of the origin; the Dimension tool; press 1 on the line, press 2 beside the X axis):
//   touch 29 px from the X axis -> the box opens, the line's length is DRIVING (was: the line's angle to the X axis, still placing, no box)
//   touch 15 px from the X axis -> the angle to the X axis (a deliberate second pick still upgrades)
//   mouse 29 px -> the box opens; mouse 15 px -> the angle (the desktop unchanged)
//   touch first tap 30 px off the line -> the line is picked (the 40 px touch reach kept outside the placement)
import assert from 'node:assert';
import { open, createProfile, createNamedDesign } from './helpers/node-app.js';

const doc = () => ({
  version: 3, hosts: {},
  geometry: {
    joints: [
      ['j_origin', { x: 0, y: 0, fixed: true, sketchId: 'sketch-1' }],
      ['a', { x: 8, y: 15, sketchId: 'sketch-1' }],
      ['b', { x: 28, y: 13, sketchId: 'sketch-1' }],
    ],
    shapes: [{ id: 'L1', type: 'line', joints: ['a', 'b'], sketchId: 'sketch-1' }],
    constraints: [], parameters: [],
    sketches: [{ id: 'sketch-1', name: 'Sketch 1', visible: true }],
    activeSketchId: 'sketch-1', groups: [], profiles: [],
  },
});

async function openApp() {
  const profile = await createProfile();
  await createNamedDesign(profile, 'sketchstudio', 'T1069', doc());
  const app = await open({ host: 'sketchstudio', profile });
  const r = app.svg.getBoundingClientRect();
  Object.assign(app.state.view, { x: 18, y: 10, w: 200 });
  app.state.view.h = app.state.view.w / (r.width / r.height);
  app.svg.setAttribute('viewBox', `${app.state.view.x - app.state.view.w / 2} ${app.state.view.y - app.state.view.h / 2} ${app.state.view.w} ${app.state.view.h}`);
  app.frames(2);
  return app;
}

const T = { pointerType: 'touch' };
const boxOpen = (app) => { const e = app.document.getElementById('dimInput'); return !!e && !e.classList.contains('hidden') && e.style.display !== 'none'; };
const dims = (app) => app.state.constraints.filter((c) => c.type === 'distance' || c.type === 'angle')
  .map((c) => ({ type: c.type, driven: !!(c.isDriven || c.driven), placing: !!c.__placing }));

// press 1 on the line's middle (or `off` px beside it), press 2 at `fromAxis` px from the X axis (on the line's side), below the line's middle
async function row(name, o, fromAxis, { off = 0 } = {}) {
  const app = await openApp();
  try {
  const O = app.toScreen(0, 0), M = app.toScreen(18, 14);
  const side = Math.sign(M.y - O.y);
  assert(Math.abs(M.y - O.y) > 80 && Math.abs(M.x - O.x) > 100, `${name}: the line is well clear of the origin (${JSON.stringify({ O, M })})`);
  app.tool('dim');
  const p1 = { x: M.x, y: M.y - side * off };
  app.click(p1.x, p1.y, o);
  const after1 = dims(app);
  const p2 = { x: M.x, y: O.y + side * fromAxis };
  if (o !== T) app.move(p2.x, p2.y, o); // a mouse hovers there first (a finger does not)
  app.click(p2.x, p2.y, o);
  const res = { after1, after2: dims(app), box: boxOpen(app) };
  console.log(`${name}: ${JSON.stringify(res)}`);
  return res;
  } finally { app.key('Escape'); app.key('Escape'); await app.close(); } // the Dimension tool's placing state is the module's: end it before the next page
}

const lengthDropped = (r, name) => {
  assert.deepStrictEqual(r.after2, [{ type: 'distance', driven: false, placing: false }], `${name}: the line's length, DRIVING, dropped (not a second pick)`);
  assert.strictEqual(r.box, true, `${name}: its value box opens`);
};
const angleUpgraded = (r, name) => {
  assert.strictEqual(r.after2.length, 1, `${name}: one dimension`);
  assert.strictEqual(r.after2[0].type, 'angle', `${name}: the second pick upgraded the length to the angle to the X axis`);
  assert.strictEqual(r.box, false, `${name}: no box yet (the angle is placed next)`);
};

// the mouse rows first (a mouse press right after a touch is not the case here)
lengthDropped(await row('mouse, press 2 29 px from the X axis', {}, 29), 'mouse 29 px');
angleUpgraded(await row('mouse, press 2 15 px from the X axis', {}, 15), 'mouse 15 px');
let r = await row('touch, press 2 29 px from the X axis', T, 29);
assert.deepStrictEqual(r.after1, [{ type: 'distance', driven: false, placing: true }], 'touch: press 1 starts the line\'s length (driving, placing)');
lengthDropped(r, 'touch 29 px');
angleUpgraded(await row('touch, press 2 15 px from the X axis', T, 15), 'touch 15 px');
r =await row('touch, press 1 30 px off the line', T, 29, { off: 30 });
assert.deepStrictEqual(r.after1, [{ type: 'distance', driven: false, placing: true }], 'touch: a first tap 30 px off the line still picks it (the 40 px touch reach)');
lengthDropped(r, 'touch first tap 30 px off');
console.log('dimension-touch-second-pick-1069-node: ALL CHECKS PASSED');
process.exit(0);
