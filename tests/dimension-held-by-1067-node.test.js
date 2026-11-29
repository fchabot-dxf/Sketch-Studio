// tests/dimension-held-by-1067-node.test.js - TASK 1067: the Dimension tool's "already dimensioned" rule is the type's ONE declared rule
// (#core/constraint-registry.js dimension.heldBy), Fusion 360's (measured by the advisor 2026-11-29, two ends of a free line): only the SAME
// dimension (same operands, same kind / orientation) that is DRIVING blocks a new one; a reference never blocks; another orientation is
// another dimension (then the rank test decides driving or reference). (A) a reference aligned, then an aligned on the same points:
// accepted, driving. (B) a driving aligned, then the same (by clicks or by a selection): refused ("Already has this dimension. Click its label to edit it.", no undo
// step). (C) a reference aligned, then a horizontal: accepted, driving. (D) a driving aligned, then a horizontal: accepted, driving (BUG-611:
// the placement judges the rank test in the mode under the pointer). Also measured in Fusion by the advisor (2026-11-29): a reference
// diameter, then a diameter: accepted, driving; a driving diameter, then the same: refused; a reference angle, then an angle: accepted,
// driving; a driving angle, then the same: refused; parallel lines with a reference distance, then a distance: accepted, driving; a driving
// one, then the same: refused. SketchStudio through tests/helpers/node-app.js: the ribbon, the canvas's own listeners, the real D / Enter /
// Esc keys; a reference is made with the Driving toggle (#core/dimension-seams.js toggleDriving, what the dimension's context menu
// "Reference dimension" calls).
import assert from 'node:assert';
import { open } from './helpers/node-app.js';
import { toggleDriving } from '#core/dimension-seams.js';
import { dimensionOf } from '#core/constraint-registry.js';

// ---- the facet itself (no app): the distance's and the angle's heldBy
{
  const held = (type, constraints, params) => dimensionOf({ type }).heldBy({ constraints }, params);
  const pair = (mode, driven) => ({ type: 'distance', joints: ['a', 'b'], value: 5, dimMode: mode, isDriven: driven, driven });
  const ref = pair('aligned', true), drv = pair('aligned', false), hor = pair('horizontal', false);
  assert.strictEqual(held('distance', [ref], { joints: ['a', 'b'], dimMode: 'aligned' }), null, 'A: a reference aligned never holds a new aligned');
  assert.strictEqual(held('distance', [drv], { joints: ['b', 'a'], dimMode: 'aligned' }), drv, 'B: a driving aligned holds a new aligned (either order): returned');
  assert.strictEqual(held('distance', [ref], { joints: ['a', 'b'], dimMode: 'horizontal' }), null, 'C: a reference aligned never holds a horizontal');
  assert.strictEqual(held('distance', [drv], { joints: ['a', 'b'], dimMode: 'horizontal' }), null, 'D: a driving aligned does not hold a horizontal (another dimension)');
  assert.strictEqual(held('distance', [hor], { joints: ['a', 'b'], dimMode: 'horizontal' }), hor, 'a driving horizontal holds a new horizontal');
  assert.strictEqual(held('distance', [drv], drv), null, 'a dimension never holds itself (one being placed is in the list)');
  const rad = (driven) => ({ type: 'distance', shape: 'c1', isRadius: true, isDiameter: true, value: 10, isDriven: driven, driven });
  const radDrv = rad(false);
  assert.strictEqual(held('distance', [rad(true)], { shape: 'c1', isRadius: true, isDiameter: true }), null, 'a reference diameter never holds a new one');
  assert.strictEqual(held('distance', [radDrv], { shape: 'c1', isRadius: true, isDiameter: true }), radDrv, 'a driving diameter holds a new one');
  const ll = (driven) => ({ type: 'distance', shapes: ['l1', 'l2'], value: 3, isDriven: driven, driven });
  const llDrv = ll(false);
  assert.strictEqual(held('distance', [ll(true)], { shapes: ['l2', 'l1'] }), null, 'a reference line-line distance never holds a new one');
  assert.strictEqual(held('distance', [llDrv], { shapes: ['l2', 'l1'] }), llDrv, 'a driving line-line distance holds a new one (either order)');
  const pl = { type: 'distance', joints: ['p', 'a', 'b'], value: 2 };
  assert.strictEqual(held('distance', [pl], { joints: ['p', 'b', 'a'] }), pl, 'a driving point-to-line distance holds a new one');
  assert.strictEqual(held('distance', [pl], { joints: ['p', 'a'], dimMode: 'aligned' }), null, 'a point-to-line distance does not hold a pair that shares two of its joints');
  const ang = (driven) => ({ type: 'angle', shapes: ['l1', 'l2'], value: 30, isDriven: driven, driven });
  const angDrv = ang(false);
  assert.strictEqual(held('angle', [ang(true)], { shapes: ['l1', 'l2'] }), null, 'a reference angle never holds a new one');
  assert.strictEqual(held('angle', [angDrv], { shapes: ['l2', 'l1'] }), angDrv, 'a driving angle holds a new one (either order)');
  assert.strictEqual(held('angle', [angDrv], { shapes: ['l1', 'l3'] }), null, 'another pair of lines is another angle');
  console.log('facet: distance + angle heldBy rows: ok');
}

const app = await open({ host: 'sketchstudio' });
try {
  const st = app.state;
  const o = app.toScreen(0, 0);
  const P = (dx, dy) => ({ x: o.x + dx, y: o.y + dy });
  const isRef = (c) => (c.shapes || []).some((id) => String(id).startsWith('ref_')) || (c.joints || []).some((j) => j === 'j_origin' || String(j).startsWith('j_ref'));
  const dims = () => st.constraints.filter((c) => (c.type === 'distance' || c.type === 'angle') && !isRef(c));
  const driven = (c) => !!(c.isDriven || c.driven);
  const toasts = () => (app.document.getElementById('notification-container') || { textContent: '' }).textContent.replace(/\s+/g, ' ').trim();
  const clearToasts = () => { const n = app.document.getElementById('notification-container'); if (n) n.innerHTML = ''; };
  const boxOpen = () => !app.document.getElementById('dimInput').classList.contains('hidden');
  const clear = () => { app.esc(); app.tool('select'); app.esc(); st.clearDocument(); app.frames(); clearToasts(); };
  const draw = (tool, ...pts) => { app.tool(tool); for (const p of pts) app.click(p.x, p.y); app.esc(); app.tool('select'); };
  const finish = () => { if (boxOpen()) app.enter(); app.esc(); app.esc(); app.tool('select'); };
  const added = (before) => dims().filter((c) => !before.includes(c));

  const J1 = P(150, 100), J2 = P(450, 250);          // a free diagonal line
  const ALIGNED = P(273, 229), HORIZ = P(470, 330);   // label points: beside the line (aligned), past J2 pulled down (horizontal)
  const lineOf = () => st.shapes.find((s) => s.type === 'line' && !String(s.id).startsWith('ref_'));
  // a free line with an aligned dimension on its two ends (clicks), then (reference) made a reference with the Driving toggle
  const lineWithDim = (reference) => {
    clear(); draw('line', J1, J2);
    app.tool('dim'); app.click(J1.x, J1.y); app.click(J2.x, J2.y); app.move(ALIGNED.x, ALIGNED.y); app.click(ALIGNED.x, ALIGNED.y); finish();
    const c = dims()[0];
    assert(c && c.dimMode === 'aligned' && !driven(c), 'setup: a driving aligned dimension on the two ends: ' + JSON.stringify(dims()));
    if (reference) { const r = toggleDriving(st, c); assert(!r.refused && driven(c), 'setup: made a reference: ' + JSON.stringify(r)); }
    app.frames(); clearToasts();
    return c;
  };
  const byClicks = (place) => { app.tool('dim'); app.click(J1.x, J1.y); app.click(J2.x, J2.y); app.move(place.x, place.y); app.click(place.x, place.y); finish(); };
  const bySelection = (place) => {
    app.tool('select'); app.esc();
    const l = lineOf(); st.selectedJoints.add(l.joints[0]); st.selectedJoints.add(l.joints[1]);
    app.move(place.x, place.y); app.key('d'); app.move(place.x + 1, place.y + 1); app.click(place.x + 1, place.y + 1); finish();
  };
  const PATHS = [['clicks', byClicks], ['select + D', bySelection]];

  // A: a reference aligned, then an aligned on the same points: accepted, driving (was: "Joints already dimensioned" for a selection)
  for (const [name, make] of PATHS) {
    const first = lineWithDim(true); const before = dims();
    make(ALIGNED);
    const n = added(before);
    assert.strictEqual(n.length, 1, `A [${name}]: one new dimension (${JSON.stringify(dims())}; toast: ${toasts()})`);
    assert(n[0].dimMode === 'aligned' && !driven(n[0]), `A [${name}]: the new one is a DRIVING aligned: ${JSON.stringify(n[0])}`);
    assert(driven(first), `A [${name}]: the reference stays a reference`);
    assert(!/already dimensioned|Already has this dimension/.test(toasts()), `A [${name}]: no refusal notice: ${toasts()}`);
    console.log(`A [${name}]: a reference aligned, then an aligned: accepted, driving: ok`);
  }

  // B: a driving aligned, then the same aligned (by clicks: refused when dropped; by a selection: refused at D): the notice, nothing added,
  // no undo step (was, by clicks: a REFERENCE added)
  const NOTICE = 'Already has this dimension. Click its label to edit it.'; // TASK 1067 round 3: was "Joints already dimensioned. Click the label to edit existing dimension."
  const refused = (label, before, h) => {
    assert.strictEqual(added(before).length, 0, `${label}: nothing added: ` + JSON.stringify(dims()));
    assert(toasts().includes(NOTICE), `${label}: the notice, verbatim: ` + toasts());
    assert.strictEqual(st.history.length, h, `${label}: no undo step (history ${h} -> ${st.history.length})`);
  };
  for (const [name, make] of PATHS) {
    lineWithDim(false); const before = dims(); const h = st.history.length;
    make(ALIGNED);
    refused(`B [${name}]`, before, h);
    console.log(`B [${name}]: a driving aligned, then an aligned: refused, "Already has this dimension...", no undo step: ok`);
  }

  // C: a reference aligned, then a horizontal: accepted, driving (was: "Joints already dimensioned" for a selection)
  for (const [name, make] of PATHS) {
    lineWithDim(true); const before = dims();
    make(HORIZ);
    const n = added(before);
    assert.strictEqual(n.length, 1, `C [${name}]: one new dimension (${JSON.stringify(dims())}; toast: ${toasts()})`);
    assert(n[0].dimMode === 'horizontal' && !driven(n[0]), `C [${name}]: the new one is a DRIVING horizontal: ${JSON.stringify(n[0])}`);
    console.log(`C [${name}]: a reference aligned, then a horizontal: accepted, driving: ok`);
  }

  // D: a driving aligned, then a horizontal: accepted, DRIVING (was: a reference, "redundant", by clicks; refused by a selection). BUG-611
  for (const [name, make] of PATHS) {
    lineWithDim(false); const before = dims();
    make(HORIZ);
    const n = added(before);
    assert.strictEqual(n.length, 1, `D [${name}]: one new dimension (${JSON.stringify(dims())}; toast: ${toasts()})`);
    assert(n[0].dimMode === 'horizontal' && !driven(n[0]) && !n[0].drivenReason, `D [${name}]: the new one is a DRIVING horizontal: ${JSON.stringify(n[0])}`);
    console.log(`D [${name}]: a driving aligned, then a horizontal: accepted, driving: ok`);
  }
  // D': the rank test still decides in the mode under the pointer: on a LEVEL line whose aligned length drives, a horizontal is the same
  // quantity (determined): it is placed as a reference, not refused (another mode; Fusion offers it as driven)
  {
    const H1 = P(150, 300), H2 = P(450, 300);
    clear(); draw('line', H1, H2);
    app.tool('dim'); app.click(H1.x, H1.y); app.click(H2.x, H2.y); app.move(300, P(0, 240).y); app.click(300, P(0, 240).y); finish();
    const first = dims()[0];
    assert(first && !driven(first), "D': setup, a driving dimension on a level line: " + JSON.stringify(dims()));
    first.dimMode = 'aligned'; app.frames();
    const before = dims();
    app.tool('dim'); app.click(H1.x, H1.y); app.click(H2.x, H2.y); app.move(H2.x + 20, H2.y + 60); app.click(H2.x + 20, H2.y + 60); finish();
    const n = added(before);
    assert(n.length === 1 && n[0].dimMode === 'horizontal' && driven(n[0]), "D': a horizontal on a level line whose aligned length drives: a reference: " + JSON.stringify(n));
    console.log("D': a horizontal the sketch already determines: a reference (the rank test in this mode): ok");
  }

  // E: a line whose length carries only a reference, then a click on the line: a driving length
  {
    lineWithDim(true); const before = dims();
    const m = { x: (J1.x + J2.x) / 2, y: (J1.y + J2.y) / 2 };
    app.tool('dim'); app.click(m.x, m.y); app.move(ALIGNED.x, ALIGNED.y); app.click(ALIGNED.x, ALIGNED.y); finish();
    const n = added(before);
    assert(n.length === 1 && !driven(n[0]), 'E: the line with a reference length takes a driving one: ' + JSON.stringify(n));
    console.log('E: a line with a reference length, then the line: driving: ok');
  }
  // E': a line whose length DRIVES, then a click on the line: its preview is a reference while placed, REFUSED when dropped (was: a
  // reference added); a second pick still upgrades it (task 589, tests/dimension-d-preselect-node.test.js 6)
  {
    lineWithDim(false); const before = dims(); const h = st.history.length;
    const m = { x: (J1.x + J2.x) / 2, y: (J1.y + J2.y) / 2 };
    app.tool('dim'); app.click(m.x, m.y); app.move(ALIGNED.x, ALIGNED.y);
    assert(st.placingConstraint && driven(st.placingConstraint), "E': a reference preview while it is placed");
    app.click(ALIGNED.x, ALIGNED.y); finish();
    refused("E'", before, h);
    console.log("E': a line with a driving length, then the line, dropped: refused: ok");
  }

  // F / G: a circle with a reference diameter takes a driving one (Fusion: accepted, driving); with a driving one, a click on the rim gives
  // a reference preview (a second pick may still make its centre's distance), REFUSED with the notice when dropped, no undo step (Fusion:
  // refused; was: the existing one re-offered)
  const C0 = P(700, 300), R = 80;
  for (const [label, reference] of [['F', true], ['G', false]]) {
    clear(); app.tool('circle'); app.click(C0.x, C0.y); app.click(C0.x + R, C0.y); app.esc(); app.tool('select');
    app.tool('dim'); app.click(C0.x + R, C0.y); app.move(C0.x + R + 60, C0.y - 60); app.click(C0.x + R + 60, C0.y - 60); finish();
    const first = dims()[0];
    assert(first && first.isRadius && !driven(first), `${label}: setup, a driving diameter: ${JSON.stringify(dims())}`);
    if (reference) toggleDriving(st, first);
    app.frames(); clearToasts(); const before = dims(); const h = st.history.length;
    app.tool('dim'); app.click(C0.x - R, C0.y); app.move(C0.x - R - 60, C0.y + 60); app.click(C0.x - R - 60, C0.y + 60); finish();
    const n = added(before);
    if (reference) assert(n.length === 1 && n[0].isRadius && !driven(n[0]), 'F: a driving diameter beside the reference one: ' + JSON.stringify(dims()));
    else refused('G', before, h);
    console.log(`${label}: a circle with a ${reference ? 'reference' : 'driving'} diameter, then the rim: ${reference ? 'a driving one' : 'refused'}: ok`);
  }

  // H / I: two crossing lines with a reference angle take a driving one (Fusion: accepted, driving; was: the reference re-offered, none
  // added); with a driving angle, refused with the notice (Fusion: refused; was: re-offered)
  const L1 = [P(150, 450), P(450, 450)], L2 = [P(200, 640), P(420, 500)];
  const midOf = (s) => ({ x: (s[0].x + s[1].x) / 2, y: (s[0].y + s[1].y) / 2 });
  for (const [label, reference] of [['H', true], ['I', false]]) {
    clear(); draw('line', ...L1); draw('line', ...L2);
    const place = P(520, 500);
    app.tool('dim'); app.click(midOf(L1).x, midOf(L1).y); app.click(midOf(L2).x, midOf(L2).y); app.move(place.x, place.y); app.click(place.x, place.y); finish();
    const first = dims()[0];
    assert(first && first.type === 'angle' && !driven(first), `${label}: setup, a driving angle: ${JSON.stringify(dims())}`);
    if (reference) toggleDriving(st, first);
    app.frames(); clearToasts(); const before = dims(); const h = st.history.length;
    app.tool('dim'); app.click(midOf(L1).x, midOf(L1).y); app.click(midOf(L2).x, midOf(L2).y); app.move(place.x + 10, place.y + 10); app.click(place.x + 10, place.y + 10); finish();
    const n = added(before);
    if (reference) assert(n.length === 1 && n[0].type === 'angle' && !driven(n[0]), 'H: a driving angle beside the reference one: ' + JSON.stringify(dims()));
    else refused('I', before, h);
    console.log(`${label}: crossing lines with a ${reference ? 'reference' : 'driving'} angle, then both lines: ${reference ? 'a driving one' : 'refused'}: ok`);
  }

  // J / J': two parallel lines with a REFERENCE line-line distance take a driving one (Fusion: accepted, driving; was: the reference
  // re-offered, none added); with a DRIVING one, refused with the notice (Fusion: refused; was: re-offered)
  for (const [label, reference] of [['J', true], ["J'", false]]) {
    const A = [P(150, 450), P(450, 450)], B = [P(150, 560), P(450, 560)];
    clear(); draw('line', ...A); draw('line', ...B);
    const place = P(500, 505);
    app.tool('dim'); app.click(midOf(A).x, midOf(A).y); app.click(midOf(B).x, midOf(B).y); app.move(place.x, place.y); app.click(place.x, place.y); finish();
    const first = dims()[0];
    assert(first && first.shapes && !driven(first), `${label}: setup, a driving line-line distance: ` + JSON.stringify(dims()));
    if (reference) toggleDriving(st, first);
    app.frames(); clearToasts();
    const before = dims(); const h = st.history.length;
    app.tool('dim'); app.click(midOf(A).x, midOf(A).y); app.click(midOf(B).x, midOf(B).y); app.move(place.x, place.y + 20); app.click(place.x, place.y + 20); finish();
    const n = added(before);
    if (reference) assert(n.length === 1 && n[0].shapes && !driven(n[0]), 'J: a driving line-line distance beside the reference one: ' + JSON.stringify(dims()));
    else refused("J'", before, h);
    console.log(`${label}: parallel lines with a ${reference ? 'reference' : 'driving'} line-line distance, then both lines: ${reference ? 'a driving one' : 'refused'}: ok`);
  }

  // K / K': a point and a line with a REFERENCE point-to-line distance take a driving one; with a DRIVING one, refused with the notice
  // (the same rule; was: refused silently as a duplicate either way)
  for (const [label, reference] of [['K', true], ["K'", false]]) {
    const L = [P(150, 450), P(450, 450)], Q = [P(300, 560), P(380, 620)];
    clear(); draw('line', ...L); draw('line', ...Q);
    const pl = () => { app.tool('dim'); app.click(Q[0].x, Q[0].y); app.click(midOf(L).x, midOf(L).y); app.move(500, P(0, 505).y); app.click(500, P(0, 505).y); finish(); };
    pl();
    const first = dims()[0];
    assert(first && first.joints && first.joints.length === 3 && !driven(first), `${label}: setup, a driving point-to-line distance: ` + JSON.stringify(dims()));
    if (reference) toggleDriving(st, first);
    app.frames(); clearToasts();
    const before = dims(); const h = st.history.length;
    pl();
    const n = added(before);
    if (reference) assert(n.length === 1 && n[0].joints.length === 3 && !driven(n[0]), 'K: a driving point-to-line distance beside the reference one: ' + JSON.stringify(dims()));
    else refused("K'", before, h);
    console.log(`${label}: a point-to-line ${reference ? 'reference' : 'driving'} distance, then the point and the line: ${reference ? 'a driving one' : 'refused'}: ok`);
  }

  // M1 (the fold of #core/dim-label.js's own same-edge test into heldBy): a pair that shares the first two joints of a DRIVING point-to-line
  // distance [p, a, b] is not "the same dimension" (was: forced to a reference); the rank test decides: |p - a| is free here, so it drives
  {
    const L = [P(150, 450), P(450, 450)], Q = [P(300, 560), P(380, 620)];
    clear(); draw('line', ...L); draw('line', ...Q);
    app.tool('dim'); app.click(Q[0].x, Q[0].y); app.click(midOf(L).x, midOf(L).y); app.move(500, P(0, 505).y); app.click(500, P(0, 505).y); finish();
    const plc = dims()[0];
    assert(plc && plc.joints.length === 3 && !driven(plc), 'M1: setup, a driving point-to-line distance: ' + JSON.stringify(dims()));
    const [p, a] = plc.joints; const pa = app.toScreen(st.joints.get(a).x, st.joints.get(a).y);
    const before = dims();
    app.tool('dim'); app.click(Q[0].x, Q[0].y); app.click(pa.x, pa.y); app.move(pa.x + 40, pa.y + 90); app.click(pa.x + 40, pa.y + 90); finish();
    const n = added(before);
    assert(n.length === 1 && n[0].joints.length === 2 && n[0].joints.includes(p) && n[0].joints.includes(a) && !driven(n[0]), 'M1: the pair p-a drives: ' + JSON.stringify(n));
    console.log('M1: a pair sharing two joints of a driving point-to-line distance: driving (the rank test): ok');
  }
  // M2: an old save's centre-rim RADIUS record on two joints (isRadius, joints [centre, rim]; no tool makes one any more) is not "the same
  // dimension" as an aligned pair on them (was: forced to a reference by that test); the rank test decides: the same length, so it is a
  // REFERENCE (a truly redundant pair still comes out a reference)
  {
    const H1 = P(150, 300), H2 = P(400, 380);
    clear(); draw('line', H1, H2);
    const l = lineOf();
    st.constraints.push({ type: 'distance', joints: [l.joints[0], l.joints[1]], isRadius: true, value: Math.hypot(st.joints.get(l.joints[1]).x - st.joints.get(l.joints[0]).x, st.joints.get(l.joints[1]).y - st.joints.get(l.joints[0]).y), offset: 1 });
    app.frames();
    const before = dims();
    const lenOf = Math.hypot(H2.x - H1.x, H2.y - H1.y), nx = -(H2.y - H1.y) / lenOf, ny = (H2.x - H1.x) / lenOf;
    const beside = { x: (H1.x + H2.x) / 2 + nx * 60, y: (H1.y + H2.y) / 2 + ny * 60 };
    app.tool('dim'); app.click(H1.x, H1.y); app.click(H2.x, H2.y); app.move(beside.x, beside.y); app.click(beside.x, beside.y); finish();
    const n = added(before);
    assert(n.length === 1 && n[0].dimMode === 'aligned' && driven(n[0]) && n[0].drivenReason && /redundant/.test(n[0].drivenReason), 'M2: the aligned pair on a centre-rim radius record: a reference (redundant): ' + JSON.stringify(n));
    console.log('M2: an aligned pair on an old centre-rim radius record: a reference (the rank test): ok');
  }
  console.log('dimension-held-by-1067-node: ALL CHECKS PASSED');
} finally {
  await app.close?.();
}
process.exit(0);
