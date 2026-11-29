// tests/dimension-held-by-1067-node.test.js - TASK 1067: the Dimension tool's "already dimensioned" rule is the type's ONE declared rule
// (#core/constraint-registry.js dimension.heldBy), Fusion 360's (measured by the advisor 2026-11-29, two ends of a free line): only the SAME
// dimension (same operands, same kind / orientation) that is DRIVING blocks a new one; a reference never blocks; another orientation is
// another dimension. (A) a reference aligned, then an aligned on the same points: accepted, driving. (B) a driving aligned, then the same:
// refused ("Joints already dimensioned..."). (C) a reference aligned, then a horizontal: accepted, driving. The same rule for a line's length,
// a circle's diameter and an angle (Fusion unmeasured for those). SketchStudio through tests/helpers/node-app.js: the ribbon, the canvas's own
// listeners, the real D / Enter / Esc keys; a reference is made with the Driving toggle (#core/dimension-seams.js toggleDriving, what the
// dimension's context menu "Reference dimension" calls).
// Row D (a driving aligned, then a horizontal: Fusion accepts it, driving) is NOT asserted here: it still comes in as a reference
// ("redundant — already determined"), from the birth rank test, not from this rule (the advisor's ruling, task 1067 report).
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
    assert(!/already dimensioned/.test(toasts()), `A [${name}]: no "already dimensioned" notice: ${toasts()}`);
    console.log(`A [${name}]: a reference aligned, then an aligned: accepted, driving: ok`);
  }

  // B: a driving aligned, then the same aligned on a selection: refused with its notice, nothing added (the wording unchanged)
  {
    lineWithDim(false); const before = dims(); const h = st.history.length;
    bySelection(ALIGNED);
    assert.strictEqual(added(before).length, 0, 'B [select + D]: nothing added: ' + JSON.stringify(dims()));
    assert(toasts().includes('Joints already dimensioned. Click the label to edit existing dimension.'), 'B [select + D]: the notice, verbatim: ' + toasts());
    assert.strictEqual(st.history.length, h, 'B [select + D]: no undo step');
    console.log('B [select + D]: a driving aligned, then an aligned: refused, "Joints already dimensioned...": ok');
  }
  // B by clicks: never a SECOND DRIVER (it comes in as a reference: the birth rank test; Fusion refuses it, task 1067 report)
  {
    lineWithDim(false); const before = dims();
    byClicks(ALIGNED);
    assert(added(before).every(driven), 'B [clicks]: no second driving aligned: ' + JSON.stringify(added(before)));
    console.log('B [clicks]: no second driving aligned: ok');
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

  // E: a line whose length carries only a reference, then a click on the line: a driving length (Fusion?)
  {
    lineWithDim(true); const before = dims();
    const m = { x: (J1.x + J2.x) / 2, y: (J1.y + J2.y) / 2 };
    app.tool('dim'); app.click(m.x, m.y); app.move(ALIGNED.x, ALIGNED.y); app.click(ALIGNED.x, ALIGNED.y); finish();
    const n = added(before);
    assert(n.length === 1 && !driven(n[0]), 'E: the line with a reference length takes a driving one: ' + JSON.stringify(n));
    console.log('E: a line with a reference length, then the line: driving: ok');
  }

  // F / G: a circle with a reference diameter takes a driving one; with a driving one, a click on the rim adds none (Fusion?)
  const C0 = P(700, 300), R = 80;
  for (const [label, reference] of [['F', true], ['G', false]]) {
    clear(); app.tool('circle'); app.click(C0.x, C0.y); app.click(C0.x + R, C0.y); app.esc(); app.tool('select');
    app.tool('dim'); app.click(C0.x + R, C0.y); app.move(C0.x + R + 60, C0.y - 60); app.click(C0.x + R + 60, C0.y - 60); finish();
    const first = dims()[0];
    assert(first && first.isRadius && !driven(first), `${label}: setup, a driving diameter: ${JSON.stringify(dims())}`);
    if (reference) toggleDriving(st, first);
    app.frames(); const before = dims();
    app.tool('dim'); app.click(C0.x - R, C0.y); app.move(C0.x - R - 60, C0.y + 60); app.click(C0.x - R - 60, C0.y + 60); finish();
    const n = added(before);
    if (reference) assert(n.length === 1 && n[0].isRadius && !driven(n[0]), 'F: a driving diameter beside the reference one: ' + JSON.stringify(dims()));
    else assert.strictEqual(n.length, 0, 'G: nothing added beside the driving diameter: ' + JSON.stringify(dims()));
    console.log(`${label}: a circle with a ${reference ? 'reference' : 'driving'} diameter, then the rim: ${reference ? 'a driving one' : 'none added'}: ok`);
  }

  // H / I: two crossing lines with a reference angle take a driving one (was: the reference re-offered, none added); with a driving angle,
  // none is added (it is re-offered) (Fusion?)
  const L1 = [P(150, 450), P(450, 450)], L2 = [P(200, 640), P(420, 500)];
  const midOf = (s) => ({ x: (s[0].x + s[1].x) / 2, y: (s[0].y + s[1].y) / 2 });
  for (const [label, reference] of [['H', true], ['I', false]]) {
    clear(); draw('line', ...L1); draw('line', ...L2);
    const place = P(520, 500);
    app.tool('dim'); app.click(midOf(L1).x, midOf(L1).y); app.click(midOf(L2).x, midOf(L2).y); app.move(place.x, place.y); app.click(place.x, place.y); finish();
    const first = dims()[0];
    assert(first && first.type === 'angle' && !driven(first), `${label}: setup, a driving angle: ${JSON.stringify(dims())}`);
    if (reference) toggleDriving(st, first);
    app.frames(); const before = dims();
    app.tool('dim'); app.click(midOf(L1).x, midOf(L1).y); app.click(midOf(L2).x, midOf(L2).y); app.move(place.x + 10, place.y + 10); app.click(place.x + 10, place.y + 10); finish();
    const n = added(before);
    if (reference) assert(n.length === 1 && n[0].type === 'angle' && !driven(n[0]), 'H: a driving angle beside the reference one: ' + JSON.stringify(dims()));
    else assert.strictEqual(n.length, 0, 'I: nothing added beside the driving angle: ' + JSON.stringify(dims()));
    console.log(`${label}: crossing lines with a ${reference ? 'reference' : 'driving'} angle, then both lines: ${reference ? 'a driving one' : 'none added'}: ok`);
  }

  // J: two parallel lines with a REFERENCE line-line distance: unchanged, it is re-offered and none is added (a line-line distance's duplicate
  // test, DISTANCE_TYPE.same, counts a reference; task 1067 report)
  {
    const A = [P(150, 450), P(450, 450)], B = [P(150, 560), P(450, 560)];
    clear(); draw('line', ...A); draw('line', ...B);
    const place = P(500, 505);
    app.tool('dim'); app.click(midOf(A).x, midOf(A).y); app.click(midOf(B).x, midOf(B).y); app.move(place.x, place.y); app.click(place.x, place.y); finish();
    const first = dims()[0];
    assert(first && first.shapes && !driven(first), 'J: setup, a driving line-line distance: ' + JSON.stringify(dims()));
    toggleDriving(st, first); app.frames();
    const before = dims(); const h = st.history.length;
    app.tool('dim'); app.click(midOf(A).x, midOf(A).y); app.click(midOf(B).x, midOf(B).y); app.move(place.x, place.y + 20); app.click(place.x, place.y + 20); finish();
    assert.strictEqual(added(before).length, 0, 'J: none added beside the reference line-line distance: ' + JSON.stringify(dims()));
    assert.strictEqual(st.history.length, h, 'J: no undo step');
    console.log('J: parallel lines with a reference line-line distance: re-offered, none added (unchanged): ok');
  }
  console.log('dimension-held-by-1067-node: ALL CHECKS PASSED');
} finally {
  await app.close?.();
}
process.exit(0);
