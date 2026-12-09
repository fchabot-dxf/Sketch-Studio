// tests/hidden-sketch-render-node.test.js — TASK 1165: a sketch whose eye is OFF draws NOTHING on the Design canvas and cannot be picked; the eye back ON restores it.
// Through the node test kit, each host's own canvas code: the rendered SVG of a two-sketch document with sketch 2 hidden holds no element of sketch 2.
import { open, createProfile, createNamedDesign } from './helpers/node-app.js';
import { findLoops } from '#core/loop-finder.js';
import { makeProfile } from '#core/profile-model.js';
import { addSketch, activateSketch, DEFAULT_SKETCH_ID } from '#core/sketch-model.js';

const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); };
function addLine(app, x1, y1, x2, y2) {
  const e = app.engine; const a = e.genJ(), b = e.genJ();
  e.addJoint(a, x1, y1, false); e.addJoint(b, x2, y2, false);
  const id = 'L_' + a + '_' + b; e.addShape({ id, type: 'line', joints: [a, b] });
  return { id, a, b };
}
const svgText = (app) => app.svg.innerHTML;

for (const host of ['sketchstudio', 'shaper', 'penplotter']) {
  const profile = await createProfile();
  await createNamedDesign(profile, host);
  const app = await open({ host, profile });
  try {
    const S = app.state;
    const A = addLine(app, 10, 10, 30, 10);
    const sk2 = addSketch(S, 'Plate'); activateSketch(S, sk2.id);
    const B = addLine(app, 10, 30, 30, 30);
    // a closed triangle in sketch 2, combined into a PROFILE (state.profiles: its tint is drawn from the state, not from the shape list)
    const e = app.engine, j = [e.genJ(), e.genJ(), e.genJ()];
    [[40, 30], [60, 30], [50, 45]].forEach(([x, y], i) => e.addJoint(j[i], x, y, false));
    for (let i = 0; i < 3; i++) e.addShape({ id: 'T' + i, type: 'line', joints: [j[i], j[(i + 1) % 3]] });
    activateSketch(S, DEFAULT_SKETCH_ID);
    app.frames(3);
    const loops = findLoops(S); assert(loops.length === 1, host + ': one closed loop to combine: ' + loops.length);
    makeProfile(S, loops[0]); app.frames(3);
    let t = svgText(app);
    assert(t.includes(`data-shape-id="${A.id}"`) && t.includes(`data-shape-id="${B.id}"`), host + ': both sketches drawn while visible');
    const tinted = t.includes('fill-rule="evenodd"'); // SketchStudio's canvas declares no getState, so it draws no combined-profile tint at all
    sk2.visible = false; app.frames(3);
    t = svgText(app);
    assert(t.includes(`data-shape-id="${A.id}"`), host + ': the visible sketch still draws');
    assert(!t.includes(`data-shape-id="${B.id}"`) && !t.includes('data-shape-id="T0"'), host + ': the hidden sketch draws no shape');
    assert(!t.includes('fill-rule="evenodd"'), host + ': the hidden sketch draws no combined-profile tint');
    for (const jid of [B.a, B.b]) assert(!t.includes(`data-joint-id="${jid}"`), host + ': the hidden sketch draws no joint ' + jid);
    app.tool('select');
    const a = app.state.joints.get(B.a), b = app.state.joints.get(B.b), p = app.toScreen((a.x + b.x) / 2, (a.y + b.y) / 2);
    app.click(p.x, p.y);
    assert(S.selectedShapes.size === 0, host + ': the hidden sketch line cannot be picked');
    sk2.visible = true; app.frames(3);
    t = svgText(app);
    assert(t.includes(`data-shape-id="${B.id}"`), host + ': shown again, the sketch draws again');
    console.log('ROW ' + host + ': hidden sketch draws nothing and is not picked; shown again it is back');
  } finally { await app.close(); }
}
console.log('PASS hidden-sketch-render-node');
