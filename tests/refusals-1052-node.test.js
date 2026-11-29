// tests/refusals-1052-node.test.js — TASK 1052: two FEASIBLE constraints were refused as over-constrained / a conflict (owner-approved 2026-11-28).
// ONE cause (#core/creation-placement.js placeForCreation): the solve of a new constraint started from a pose it cannot finish from (it collapses
// a side: task 521's refusal) although a start the placement knows reaches a solution. The fix: the start is the first one the solve can
// finish from (startTheSolveFinishes: converged, no shape collapsed), else the old one.
//   A  BUG-471 (docs/COVERAGE-AUDIT.md NEW-12): Parallel between a polygon side and a rectangle top, a driving dimension from a polygon corner to a
//      rectangle corner. The giving operand's start (the rectangle turned off its H / V) collapsed a side; the polygon's start (turned, its rule
//      kept) is solved. Accepted, converged, the rectangle stays a rectangle, the polygon stays regular, the dimension holds; undo restores.
//   B  BUG-490: Horizontal / Vertical on a side of a FREE 3-point rectangle drawn at an angle (Perpendicular + 2 Parallel, task 1049: a rotation
//      DOF, so H / V on any side is feasible). The solve from the drawn pose collapsed the side; the start is now the line turned onto its axis
//      with its body (as its Parallel to that axis is placed). Through the real Rectangle tool (3-point) and the H/V tool's clicks; undo.
//   C  controls: a TRUE conflict is still refused (H on two adjacent sides of a rectangle; V on a 2-point rectangle's top), the document untouched;
//      a lone free line's H keeps Fusion's least change from the drawn pose (both ends to the mean height, x kept: nothing placed).
import assert from 'node:assert';
import { open } from './helpers/node-app.js';
import { CONSTRAINT_TYPES as T, TOOL_MODES } from '#core/constants.js';
import { ConstraintManager, setConstraintNotifier } from '#core/constraint-manager.js';
import { showNotification } from '#ui/notification-manager.js';
import { measureResidual } from '#core/constraint-verifier.js';
import { analyzeConstraintStatus } from '#core/constraint-status.js';
import * as L from './harness/audit/lib.js';
import { build, applyVariant, docOf } from './harness/coverage/matrix-build.js';
import { driveConstraintTool } from './harness/coverage/matrix-run.js';

setConstraintNotifier(showNotification);   // the app's notices in the node kit (as tests/constraint-refusals-871-node.test.js)
const fails = [];
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fails.push(msg); };
const driving = (st) => st.constraints.filter((c) => c && !c.isDriven && !c.driven);
const maxRes = (st) => Math.max(0, ...driving(st).map((c) => measureResidual(c, st.joints, st.shapes)));
const dirOf = (st, l) => { const a = st.joints.get(l.joints[0]), b = st.joints.get(l.joints[1]); return [b.x - a.x, b.y - a.y]; };
const lenOf = (st, l) => Math.hypot(...dirOf(st, l));
const cosOf = (st, l1, l2) => { const u = dirOf(st, l1), v = dirOf(st, l2); return (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v)); };
const sinOf = (st, l1, l2) => { const u = dirOf(st, l1), v = dirOf(st, l2); return (u[0] * v[1] - u[1] * v[0]) / (Math.hypot(...u) * Math.hypot(...v)); };
const degOf = (st, l) => { const [x, y] = dirOf(st, l); return Math.atan2(y, x) * 180 / Math.PI; };
const flat = (deg) => Math.abs(Math.sin(deg * Math.PI / 180)) < 1e-6;   // horizontal (0 or 180)
const upright = (deg) => Math.abs(Math.cos(deg * Math.PI / 180)) < 1e-6; // vertical (90 or -90)
/** four sides in order: every corner 90 degrees (a rectangle) */
const isRect = (st, s) => s.every((l, i) => Math.abs(cosOf(st, l, s[(i + 1) % 4])) < 1e-6);

// ------------------------------------------------------------------------------------------------ the node kit: a 3-point rectangle at an angle
const OX = 50, OY = -40;
async function openApp() {
  const app = await open({ host: 'sketchstudio' });
  const r = app.svg.getBoundingClientRect(), v = app.state.view;
  Object.assign(v, { x: OX, y: OY, w: 160 }); v.h = v.w / (r.width / r.height);
  app.svg.setAttribute('viewBox', `${v.x - v.w / 2} ${v.y - v.h / 2} ${v.w} ${v.h}`);
  app.frames(2);
  return app;
}
const clickAt = (app, w) => { const p = app.toScreen(w.x, w.y); app.move(p.x, p.y); app.click(p.x, p.y); };
/** the Rectangle tool's 3-Point variant, its first side at `deg` degrees: 40 long, 25 wide (real ribbon + clicks) */
function draw3pt(app, deg) {
  app.tool('rect');
  const item = app.document.querySelector('.sk-ribbon-menu-item[data-mode="rect-3pt"]');
  assert(item, 'no rect-3pt variant row'); item.click(); app.frames(2);
  const t = deg * Math.PI / 180, p0 = { x: OX - 20, y: OY }, p1 = { x: p0.x + 40 * Math.cos(t), y: p0.y + 40 * Math.sin(t) };
  const p2 = { x: p1.x - 25 * Math.sin(t), y: p1.y + 25 * Math.cos(t) };
  for (const w of [p0, p1, p2]) clickAt(app, w);
  app.esc(); app.esc(); app.frames(2);
  return app.state.shapes.filter((s) => s.type === 'line' && !s.isConstruction);
}
/** the H/V tool's click on a side's midpoint (the tool picks H when the side is nearer horizontal, else V) */
function hvClick(app, side) {
  app.tool('hv');
  const a = app.state.joints.get(side.joints[0]), b = app.state.joints.get(side.joints[1]);
  clickAt(app, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  app.esc(); app.frames(2);
}
const toasts = (app) => [...app.document.querySelectorAll('#notification-container [data-level]')].map((e) => e.textContent.trim());
const docJSON = (app) => JSON.stringify({ j: [...app.state.joints].map(([id, j]) => [id, +j.x.toFixed(9), +j.y.toFixed(9)]), c: app.state.constraints.map((c) => [c.type, c.joints || c.shapes]) });

// ------------------------------------------------------------------------------------------------ B  BUG-490: H / V on side 2 of a free 3-point rectangle
for (const [deg, want] of [[50, T.HORIZONTAL], [40, T.VERTICAL]]) {
  const app = await openApp();
  try {
    const sides = draw3pt(app, deg), st = app.state;
    const len0 = sides.map((l) => lenOf(st, l)), dof0 = analyzeConstraintStatus(st).dof;
    check(sides.length === 4 && isRect(st, sides) && dof0 === 5, `B ${deg} deg: a free 3-point rectangle (DOF ${dof0}), side 2 at ${degOf(st, sides[1]).toFixed(2)} deg`);
    const before = docJSON(app), h0 = st.history.length, n0 = st.constraints.length;
    hvClick(app, sides[1]);
    const c = st.constraints.slice(n0).find((x) => x && (x.type === T.HORIZONTAL || x.type === T.VERTICAL));
    check(!!c && c.type === want && !c.isDriven && !c.driven && !toasts(app).length, `B ${deg} deg: the H/V tool's ${want} on side 2 is ACCEPTED, no notice (was "Sketch geometry over constrained"); notices ${JSON.stringify(toasts(app))}`);
    const res = app.engine.solve(500);
    check(res.converged === true && maxRes(st) < 1e-6, `B ${deg} deg: the solver converges (max residual ${maxRes(st).toExponential(2)})`);
    check((want === T.HORIZONTAL ? flat : upright)(degOf(st, sides[1])), `B ${deg} deg: side 2 is ${want} (${degOf(st, sides[1]).toFixed(6)} deg)`);
    check(isRect(st, sides) && sides.every((l, i) => Math.abs(lenOf(st, l) - len0[i]) < 1e-6),
      `B ${deg} deg: it stays a rectangle and keeps its size (turned rigidly: ${sides.map((l) => lenOf(st, l).toFixed(4)).join(' ')})`);
    check(analyzeConstraintStatus(st).dof === dof0 - 1, `B ${deg} deg: DOF ${analyzeConstraintStatus(st).dof} (= ${dof0} - 1: the rotation is taken)`);
    check(st.history.length === h0 + 1, `B ${deg} deg: ONE undo step (${st.history.length - h0})`);
    app.undo(); app.frames(2);
    check(docJSON(app) === before, `B ${deg} deg: undo restores the rectangle where it was drawn, without the ${want}`);
  } finally { await app.close(); }
}
{ // the case as task 1049 found it: Horizontal itself on side 2 of the audit's 3-point rectangle (side 2 at -104 deg: a 76 deg turn)
  const app = await openApp();
  try {
    app.tool('rect'); app.document.querySelector('.sk-ribbon-menu-item[data-mode="rect-3pt"]').click(); app.frames(2);
    for (const [x, y] of [[0, 0], [4, 1], [3.5, 3]]) clickAt(app, { x: 50 + 10 * x, y: -40 - 10 * y });
    app.esc(); app.esc(); app.frames(2);
    const st = app.state, sides = st.shapes.filter((s) => s.type === 'line' && !s.isConstruction), len0 = sides.map((l) => lenOf(st, l));
    const deg0 = degOf(st, sides[1]);
    const c = ConstraintManager.createConstraint(st, T.HORIZONTAL, { joints: sides[1].joints.slice() }, { source: 'toolbar' });
    check(!!c && flat(degOf(st, sides[1])) && isRect(st, sides) && sides.every((l, i) => Math.abs(lenOf(st, l) - len0[i]) < 1e-6) && maxRes(st) < 1e-6,
      `B 1049: Horizontal on side 2 (${deg0.toFixed(2)} deg) is accepted, side 2 at ${degOf(st, sides[1]).toFixed(6)} deg, still a rectangle of the same size`);
  } finally { await app.close(); }
}

// ------------------------------------------------------------------------------------------------ C  controls: true conflicts still refused; Fusion's least change kept
{
  const app = await openApp();
  try {
    const sides = draw3pt(app, 50), st = app.state;
    hvClick(app, sides[1]);   // H on side 2: accepted (above)
    const before = docJSON(app), n0 = st.constraints.length;
    const c = ConstraintManager.createConstraint(st, T.HORIZONTAL, { joints: sides[0].joints.slice() }, { source: 'toolbar' });
    app.frames(2);
    check(!c && st.constraints.length === n0 && docJSON(app) === before, 'C: Horizontal on the ADJACENT side (perpendicular to the horizontal side 2) is still REFUSED, the document untouched');
    check(toasts(app).includes('Sketch geometry over constrained'), `C: ... with the over-constrained notice ${JSON.stringify(toasts(app))}`);
  } finally { await app.close(); }
}
{
  const S = L.newSketch(), st = S.state;
  const r = L.rect(S, 0, 0, 60, 40), top = L.shape(S, r.top);
  S.engine.solve(L.ITER);
  const doc0 = docOf(S);
  const c = ConstraintManager.createConstraint(st, T.VERTICAL, { joints: top.joints.slice() }, { source: 'toolbar' });
  check(!c && docOf(S) === doc0, 'C: Vertical on a 2-point rectangle\'s top (held Horizontal) is still REFUSED, the document untouched');
}
{
  const S = L.newSketch(), st = S.state;
  const a = L.point(S, 20, 20), b = L.point(S, 80, 35);
  L.line(S, a, b);
  const c = ConstraintManager.createConstraint(st, T.HORIZONTAL, { joints: [a, b] }, { source: 'toolbar' });
  S.engine.solve(L.ITER);
  const A = st.joints.get(a), B = st.joints.get(b);
  check(!!c && Math.abs(A.x - 20) < 1e-6 && Math.abs(B.x - 80) < 1e-6 && Math.abs(A.y - 27.5) < 1e-6 && Math.abs(B.y - 27.5) < 1e-6,
    `C: a lone free line's Horizontal is the least change from the drawn pose, nothing placed (ends (${A.x.toFixed(3)}, ${A.y.toFixed(3)}) (${B.x.toFixed(3)}, ${B.y.toFixed(3)}))`);
}

// ------------------------------------------------------------------------------------------------ A  BUG-471: the coverage matrix's cell parallel SR dimmed
// (after the node-kit parts: L.newSketch points the constraint notices at its own message list)
{
  // the cell exactly as tests/harness/coverage/matrix-run.js builds it: a pentagon (Polygon tool recipe) at (100,100), the top side of a 2-point
  // rectangle at (250,120), a driving aligned dimension from the polygon side's first corner to the rectangle top's first corner, then the
  // Parallel tool's two picks (the tool handler, handleConstraintPointerDown)
  const S = L.newSketch(), st = S.state;
  const X = build(S, 'S', 100, 100), Y = build(S, 'R', 250, 120, [60, 20]);
  applyVariant(S, 'dimmed', X, Y);
  S.engine.solve(L.ITER);
  const dim = st.constraints.find((c) => c.type === T.DISTANCE);
  const poly = st.constraints.find((c) => c.type === T.POLYGON);
  const rect = Y.extra.rect, sides = [rect.top, rect.right, rect.bottom, rect.left].map((id) => L.shape(S, id));
  const polySides = poly.shapes.map((id) => L.shape(S, id));
  const len0 = polySides.map((l) => lenOf(st, l)), rect0 = sides.map((l) => lenOf(st, l));
  check(Math.abs(degOf(st, L.shape(S, X.shape)) - 126) < 1e-6 && flat(degOf(st, L.shape(S, Y.shape))), `A setup: the polygon side at ${degOf(st, L.shape(S, X.shape)).toFixed(3)} deg, the rectangle top horizontal`);
  const doc0 = docOf(S), nC = st.constraints.length, h0 = st.history ? st.history.length : null;
  S.msgs.length = 0;
  driveConstraintTool(S, { tool: TOOL_MODES.PARALLEL }, [{ shape: X }, { shape: Y }]);
  const par = st.constraints.slice(nC).find((c) => c && c.type === T.PARALLEL);
  check(!!par && !par.isDriven && !par.driven, `A: the Parallel is ACCEPTED, driving (was refused: "Parallel rejected: creates a conflict") msgs ${JSON.stringify(S.msgs)}`);
  const solved = S.engine.solve(L.ITER);
  check(solved.converged === true && maxRes(st) < 1e-6, `A: the solver converges, every driving residual < 1e-6 (max ${maxRes(st).toExponential(2)})`);
  check(Math.abs(sinOf(st, L.shape(S, X.shape), L.shape(S, Y.shape))) < 1e-6, 'A: the polygon side is parallel to the rectangle top');
  // the solve repairs the dimension the polygon's turn changed by the least change of both free shapes: sizes may change, the shapes may not
  check(isRect(st, sides) && flat(degOf(st, sides[0])) && sides.every((l) => lenOf(st, l) > 0.9 * Math.min(...rect0)),
    `A: the rectangle stays a rectangle, its top horizontal, no side collapsed (${rect0.map((x) => x.toFixed(3)).join(' ')} -> ${sides.map((l) => lenOf(st, l).toFixed(3)).join(' ')})`);
  const c = st.joints.get(poly.joints[0]), r = poly.joints.slice(1).map((id) => { const v = st.joints.get(id); return Math.hypot(v.x - c.x, v.y - c.y); });
  const pl = polySides.map((l) => lenOf(st, l));
  check(pl.every((x) => Math.abs(x - pl[0]) < 1e-6) && r.every((x) => Math.abs(x - r[0]) < 1e-6) && pl[0] > 0.9 * len0[0],
    `A: the polygon stays regular (sides ${len0[0].toFixed(3)} -> ${pl.map((x) => x.toFixed(3)).join(' ')}, every corner ${r[0].toFixed(3)} from the centre)`);
  const a = st.joints.get(dim.joints[0]), b = st.joints.get(dim.joints[1]);
  check(Math.abs(Math.hypot(b.x - a.x, b.y - a.y) - dim.value) < 1e-6, `A: the corner-to-corner dimension holds (${Math.hypot(b.x - a.x, b.y - a.y).toFixed(4)} = ${dim.value.toFixed(4)})`);
  if (h0 !== null) check(st.history.length === h0 + 1, `A: ONE undo step (${st.history.length - h0})`);
  st.undo();
  check(docOf(S) === doc0, 'A: undo restores the document exactly (geometry, constraints)');
}

if (fails.length) { console.log(`\nrefusals-1052-node: ${fails.length} FAILED`); process.exit(1); }
console.log('\nrefusals-1052-node: all passed');
process.exit(0);
