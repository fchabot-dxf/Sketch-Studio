// tests/svg-import-curves-1202-node.test.js — TASK 1202:
// SVG import keeps C, S, Q, T curves as real #core bezier shapes (matching DXF via shared #core/import-arcs.js
// bezierShape + quadToCubic) instead of flattening each curve into 16 lines.
// Exercises every bezier reader and refusal across SketchStudio, Shaper, and Pen Plotter:
//   1. Pure svg-import + shared bezierShape/quadToCubic (C/S/Q/T abs+rel, chained joint sharing, single curve + Z,
//      affine CTM including skew/flip, L/H/V/Z and A unchanged, DXF parity).
//   2. Pen Plotter toolpath + plot SVG (coreShapeToPolyline + buildPlotSvg).
//   3. Shaper Prepare / cut plan: Outside outline and Pocket on an imported C/S/Q/T closed profile.
//   4. SketchStudio SVG / DXF export on imported C/S/Q/T closed & open paths.
//   5. Picking, snapping, hover, groupImported profiles, "Close them" near-closed offer, selection readout length.
//   6. CURVE_REFUSALS: Trim on an imported SVG curve shows its refusal message with no crash.
import assert from 'node:assert';
import { importSvgGeometry, parseTransform, multiplyMatrix } from '#core/svg-import.js';
import { bezierShape, quadToCubic } from '#core/import-arcs.js';
import { importDxf } from '#core/dxf-import.js';
import { findLoops, findOpenChains } from '#core/loop-finder.js';
import { coreShapeToPolyline } from '#core/core-shape-to-polyline.js';
import { CURVE_KINDS, CURVE_REFUSALS, CURVE_TOLERANCE_MM, curveMeasure } from '#core/curve-kinds.js';
import { TOOL_MODES } from '#core/constants.js';
import { nearClosedChains } from '#core/close-path.js';
import { findSnap } from '#ui/snap-detection.js';
import { selectionReadoutText } from '#ui/selection-readout.js';
import { buildSVG, buildDXF } from '../apps/sketchstudio/ui/export-manager.js';
import { shaperSvgOf } from '../apps/shaper/src/export-payload.js';
import { state as ppState, initLayers as ppInitLayers, makePlotColor, makeToolpath } from '../apps/penplotter/src/state.js';
import { buildPlotSvg } from '../apps/penplotter/src/export.js';
import { open } from './helpers/node-app.js';
import { PICKED } from './bits-1111.js';

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

const evalCubic = (p0, c1, c2, p3, t) => {
  const u = 1 - t;
  return [
    u * u * u * p0[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * p3[0],
    u * u * u * p0[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * p3[1],
  ];
};
const evalQuad = (p0, q, p3, t) => {
  const u = 1 - t;
  return [
    u * u * p0[0] + 2 * u * t * q[0] + t * t * p3[0],
    u * u * p0[1] + 2 * u * t * q[1] + t * t * p3[1],
  ];
};

// Small test SVG with C, S, Q, T in a closed profile (top C+S wave, right/bottom Q+T wave back to start)
// AND an open path with C, S, Q, T segments.
const CURVES_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="120mm" height="100mm" viewBox="0 0 120 100">
  <path id="curved-profile" d="M 10 40 C 20 10 40 10 50 40 S 80 70 90 40 Q 70 90 50 75 T 10 40 Z" />
  <path id="curved-open" d="M 10 85 C 20 75 30 75 40 85 S 60 95 70 85 Q 80 75 90 85 T 110 85" />
</svg>`;

const NEAR_CLOSED_CURVE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="100mm" viewBox="0 0 100 100">
  <path id="nearly" d="M 10 40 C 20 10 40 10 50 40 S 80 70 90 40 Q 50 90 10.04 40.02" />
</svg>`;

// ── 1. Pure svg-import + shared bezierShape / quadToCubic ──────────────────────────────────────────────
{
  let jn = 0;
  const genJ = () => 'j' + (++jn);

  // 1a. Closed profile with C, S, Q, T -> 4 bezier shapes, 4 shared joints, 0 lines
  const res = importSvgGeometry([
    { tag: 'path', d: 'M 10 40 C 20 10 40 10 50 40 S 80 70 90 40 Q 70 90 50 75 T 10 40 Z' },
  ], { genJ, scale: 1 });
  eq(res.shapes.length, 4, '1a: C+S+Q+T closed profile -> 4 bezier shapes');
  eq(res.joints.length, 4, '1a: 4 shared joints (no duplicate start/end joint)');
  ok(res.shapes.every((s) => s.type === 'bezier'), '1a: every segment is a real bezier');
  // Connectivity: each segment's end joint IS the next segment's start joint, wrapping back to start
  for (let i = 0; i < 4; i++) {
    eq(res.shapes[i].joints[1], res.shapes[(i + 1) % 4].joints[0], `1a: segment ${i} shares joint with ${(i + 1) % 4}`);
  }
  // Exact S reflection: previous C had c2=(40,10), end=(50,40) -> reflected c1=(60,70)
  eq(res.shapes[1].c1, [60, 70], '1a: S reflects previous c2 about (50,40)');
  eq(res.shapes[1].c2, [80, 70], '1a: S keeps explicit c2');
  // Exact Q degree elevation: p0=(90,40), q=(70,90), p3=(50,75)
  const qElev = quadToCubic([90, 40], [70, 90], [50, 75]);
  ok(near(res.shapes[2].c1[0], qElev.c1[0]) && near(res.shapes[2].c1[1], qElev.c1[1]), '1a: Q c1 matches quadToCubic');
  ok(near(res.shapes[2].c2[0], qElev.c2[0]) && near(res.shapes[2].c2[1], qElev.c2[1]), '1a: Q c2 matches quadToCubic');
  // Exact T reflection: previous Q had q=(70,90), end=(50,75) -> reflected q=(30,60), p3=(10,40)
  const tElev = quadToCubic([50, 75], [30, 60], [10, 40]);
  ok(near(res.shapes[3].c1[0], tElev.c1[0]) && near(res.shapes[3].c1[1], tElev.c1[1]), '1a: T c1 matches reflected quadToCubic');
  ok(near(res.shapes[3].c2[0], tElev.c2[0]) && near(res.shapes[3].c2[1], tElev.c2[1]), '1a: T c2 matches reflected quadToCubic');
  // Verify exact curve equivalence between original quadratic and elevated cubic at t = 0.25, 0.5, 0.75
  for (const t of [0.25, 0.5, 0.75]) {
    const pq = evalQuad([90, 40], [70, 90], [50, 75], t);
    const pc = evalCubic([90, 40], res.shapes[2].c1, res.shapes[2].c2, [50, 75], t);
    ok(near(pq[0], pc[0], 1e-9) && near(pq[1], pc[1], 1e-9), `1a: Q elevated cubic matches quadratic at t=${t}`);
  }

  // 1b. Single curve + Z (D-shape): must still emit closing line!
  for (const [label, d] of [['C+Z', 'M 0 0 C 0 20 30 20 30 0 Z'], ['Q+Z', 'M 0 0 Q 15 20 30 0 Z']]) {
    const dz = importSvgGeometry([{ tag: 'path', d }], { genJ, scale: 1 });
    eq(dz.shapes.map((s) => s.type), ['bezier', 'line'], `1b ${label}: 1 bezier + 1 closing line`);
    eq(dz.joints.length, 2, `1b ${label}: 2 shared joints`);
    eq(dz.shapes[0].joints[0], dz.shapes[1].joints[1], `1b ${label}: closing line returns to start joint`);
    eq(dz.shapes[0].joints[1], dz.shapes[1].joints[0], `1b ${label}: closing line starts at curve end`);
    const st = { joints: new Map(dz.joints.map((j) => [j.id, j])), shapes: dz.shapes, constraints: [] };
    eq(findLoops(st).length, 1, `1b ${label}: findLoops sees 1 closed loop`);
  }

  // 1c. Affine CTM (translate + non-uniform scale + skew) maps endpoints and control points identically
  const ctm = multiplyMatrix(parseTransform('translate(10, 20)'), parseTransform('scale(2, -1.5) skewX(15)'));
  const tfRes = importSvgGeometry([{ tag: 'path', d: 'M 0 0 C 4 10 12 10 16 0', ctm }], { genJ, scale: 0.5 });
  eq(tfRes.shapes.length, 1, '1c: transformed cubic -> 1 bezier');
  const b = tfRes.shapes[0];
  const jMap = new Map(tfRes.joints.map((j) => [j.id, j]));
  const p0 = jMap.get(b.joints[0]), p3 = jMap.get(b.joints[1]);
  const tx = (x, y) => [0.5 * (ctm[0] * x + ctm[2] * y + ctm[4]), 0.5 * (ctm[1] * x + ctm[3] * y + ctm[5])];
  const midOrig = evalCubic([0, 0], [4, 10], [12, 10], [16, 0], 0.5);
  const midExpect = tx(midOrig[0], midOrig[1]);
  const midActual = evalCubic([p0.x, p0.y], b.c1, b.c2, [p3.x, p3.y], 0.5);
  ok(near(midActual[0], midExpect[0], 1e-9) && near(midActual[1], midExpect[1], 1e-9), '1c: CTM + scale transform bezier midpoint exactly');

  // 1d. L/H/V/Z and circular A stay unchanged alongside beziers
  const mix = importSvgGeometry([{ tag: 'path', d: 'M 0 0 H 20 V 10 A 5 5 0 0 1 10 10 L 0 10 Z' }], { genJ, scale: 1 });
  eq(mix.shapes.map((s) => s.type), ['line', 'line', 'arc', 'line', 'line'], '1d: H/V/A/L/Z unchanged');

  // 1e. DXF parity: a clamped degree-2 DXF SPLINE lands via the exact same bezierShape + quadToCubic
  const dxfQuad = [
    '0', 'SECTION', '2', 'ENTITIES',
    '0', 'SPLINE', '70', '8', '71', '2', '72', '6', '73', '3',
    '40', '0', '40', '0', '40', '0', '40', '1', '40', '1', '40', '1',
    '10', '0', '20', '0', '10', '5', '20', '-10', '10', '10', '20', '0',
    '0', 'ENDSEC', '0', 'EOF',
  ].join('\n');
  const dxfRes = importDxf(dxfQuad, { genJ, idPrefix: 'dxf' });
  const svgQuad = importSvgGeometry([{ tag: 'path', d: 'M 0 0 Q 5 10 10 0' }], { genJ, scale: 1, idPrefix: 'svg' });
  eq(dxfRes.shapes.length, 1, '1e: DXF quad spline -> 1 bezier');
  eq(svgQuad.shapes.length, 1, '1e: SVG Q -> 1 bezier');
  eq(Object.keys(svgQuad.shapes[0]).sort(), Object.keys(dxfRes.shapes[0]).sort(), '1e: SVG and DXF bezier shapes have identical schema');
  ok(near(svgQuad.shapes[0].c1[0], dxfRes.shapes[0].c1[0]) && near(svgQuad.shapes[0].c1[1], dxfRes.shapes[0].c1[1]), '1e: SVG Q and DXF degree-2 SPLINE produce identical c1');
  ok(near(svgQuad.shapes[0].c2[0], dxfRes.shapes[0].c2[0]) && near(svgQuad.shapes[0].c2[1], dxfRes.shapes[0].c2[1]), '1e: SVG Q and DXF degree-2 SPLINE produce identical c2');

  // Direct helper check
  eq(bezierShape('b1', 'j1', 'j2', [1, 2], [3, 4]), { id: 'b1', type: 'bezier', joints: ['j1', 'j2'], c1: [1, 2], c2: [3, 4] }, '1e: bezierShape contract');
  console.log('PASS 1: pure svg-import C/S/Q/T real beziers, shared helper, CTM, D-shape Z, DXF parity');
}

// ── 2. SketchStudio: import, groupImported, SVG/DXF export, picking/snapping/hover, selection readout, Close them, Trim refusal ──
{
  const app = await open({ host: 'sketchstudio', sidebar: true });
  try {
    const st = app.state;
    const before = new Set(st.shapes.map((s) => s.id));
    app.importFile(CURVES_SVG, 'curves.svg');
    const imported = st.shapes.filter((s) => !before.has(s.id));
    eq(imported.length, 8, '2: 4 closed-profile beziers + 4 open-chain beziers');
    ok(imported.every((s) => s.type === 'bezier'), '2: all 8 imported shapes are real beziers');

    // groupImported profiles: closed profile + open chain grouped under the file group
    const groups = st.groups || [];
    ok(groups.length >= 2, `2: groupImported created file + profile/chain groups (got ${groups.length})`);
    ok(imported.every((s) => !!s.userGroupId), '2: every imported bezier belongs to a group');
    const profileShapes = imported.slice(0, 4);
    const openShapes = imported.slice(4, 8);
    eq(new Set(profileShapes.map((s) => s.userGroupId)).size, 1, '2: closed curved profile shapes share one group');
    eq(new Set(openShapes.map((s) => s.userGroupId)).size, 1, '2: open curved chain shapes share one group');
    ok(profileShapes[0].userGroupId !== openShapes[0].userGroupId, '2: closed profile and open chain are distinct groups');

    // Loop finder sees 1 closed curved loop and 1 open curved chain
    const loops = findLoops({ joints: st.joints, shapes: imported, constraints: st.constraints });
    const chains = findOpenChains({ joints: st.joints, shapes: imported, constraints: st.constraints }, loops);
    eq(loops.length, 1, '2: findLoops finds 1 closed C/S/Q/T profile');
    eq(loops[0].edges.length, 4, '2: closed profile has 4 bezier edges');
    eq(chains.length, 1, '2: findOpenChains finds 1 open C/S/Q/T chain');
    eq(chains[0].edges.length, 4, '2: open chain has 4 bezier edges');

    // SketchStudio SVG and DXF export
    const svgOut = buildSVG(st, { precision: 4 });
    ok(svgOut && / C /.test(svgOut), '2: SketchStudio SVG export emits real C cubic commands');
    const cCount = (svgOut.match(/ C /g) || []).length;
    eq(cCount, 8, `2: SketchStudio SVG export preserves all 8 cubic segments (got ${cCount})`);
    const dxfOut = buildDXF(st);
    ok(dxfOut && dxfOut.includes('ENTITIES') && dxfOut.includes('LINE'), '2: SketchStudio DXF export succeeds on imported beziers');

    // Selection readout length (curveMeasure + live selection readout element)
    const qBezier = profileShapes[2]; // Q 70 90 50 75 from (90,40)
    const m = curveMeasure(qBezier, st);
    const chord = Math.hypot(50 - 90, 75 - 40);
    ok(m && m.type === 'bezier' && m.length > chord + 2, `2: curveMeasure computes true curve length (${m && m.length.toFixed(2)} > chord ${chord.toFixed(2)})`);
    // Enter the file/profile group so individual curve clicks target the bezier directly
    st.enteredGroupId = profileShapes[0].userGroupId;
    app.frames(2);

    // Picking, snapping, and hover at the curve midpoint (t = 0.5) of the first C bezier (10,40)->(50,40) with c1=(20,10), c2=(40,10)
    // At t = 0.5: x = 30, y = 17.5 (22.5 mm above the straight chord y = 40!)
    const cBezier = profileShapes[0];
    const screenPt = (wx, wy) => {
      const r = app.svg.getBoundingClientRect();
      const vb = app.svg.viewBox.baseVal;
      return { x: r.left + ((wx - vb.x) / vb.width) * r.width, y: r.top + ((wy - vb.y) / vb.height) * r.height };
    };
    const midScreen = screenPt(30, 17.5);
    const snapMid = findSnap(st.joints, st.shapes, app.svg, midScreen, [], false, false);
    ok(snapMid && snapMid.targetId === cBezier.id && snapMid.type === 'shape', `2: findSnap picks imported bezier body at midpoint (got ${JSON.stringify(snapMid)})`);
    const endScreen = screenPt(50, 40);
    const snapEnd = findSnap(st.joints, st.shapes, app.svg, endScreen, [], false, false);
    ok(snapEnd && snapEnd.type === 'joint' && snapEnd.targetId === cBezier.joints[1], '2: findSnap snaps to imported bezier shared end joint');

    // Real pointer hover + click selects the imported bezier and updates the selection readout
    app.move(midScreen.x, midScreen.y);
    app.frames(2);
    eq(st.hoveredShape, cBezier.id, '2: pointer hover highlights imported bezier');
    app.click(midScreen.x, midScreen.y);
    app.frames(2);
    ok(st.selectedShapes.has(cBezier.id), '2: clicking imported bezier selects it');
    const readoutText = selectionReadoutText(st);
    ok(/Bezier\s*·\s*Length\s+[\d.]+\s*mm/.test(readoutText), `2: selection readout shows imported bezier length (${readoutText})`);
    // Multi-select all 4 closed-profile beziers -> "4 curves · Total length ... mm"
    for (const s of profileShapes) st.selectedShapes.add(s.id);
    const multiReadout = selectionReadoutText(st);
    ok(/4 curves\s*·\s*Total length\s+[\d.]+\s*mm/.test(multiReadout), `2: selection readout totals 4 imported beziers (${multiReadout})`);
    st.selectedShapes.clear(); st.selectedShapes.add(cBezier.id);

    // Requirement 4: Trim on an imported bezier shows its CURVE_REFUSALS message, no crash, shape intact
    const countBeforeTrim = st.shapes.length;
    app.tool('trim');
    app.click(midScreen.x, midScreen.y);
    app.frames(2);
    eq(st.shapes.length, countBeforeTrim, '2: Trim refusal leaves imported bezier untouched');
    const toastText = [...app.document.querySelectorAll('#notification-container [data-level]')]
      .map((e) => e.textContent).join(' | ');
    const expectedTrimMsg = CURVE_REFUSALS.bezier[TOOL_MODES.TRIM];
    ok(toastText.includes(expectedTrimMsg), `2: Trim refusal notice shown (${expectedTrimMsg}); got: ${toastText}`);

    // "Close them" near-closed offer on an imported C/S/Q curved outline with a 0.05 mm gap
    const beforeNear = new Set(st.shapes.map((s) => s.id));
    app.importFile(NEAR_CLOSED_CURVE_SVG, 'near-curved.svg');
    const nearShapes = st.shapes.filter((s) => !beforeNear.has(s.id));
    eq(nearShapes.length, 3, '2: near-closed C+S+Q path -> 3 beziers');
    const offer = nearClosedChains(st, nearShapes.map((s) => s.id));
    eq(offer.offered.length, 1, '2: nearClosedChains offers the near-closed curved outline');
    ok(offer.largestGap > 0.03 && offer.largestGap < 0.06, `2: near-closed curved gap ~0.045 mm (got ${offer.largestGap.toFixed(4)})`);
    const closeBtn = [...app.document.querySelectorAll('button')].find((b) => /Close them/i.test(b.textContent));
    ok(closeBtn, '2: "Close them" button shown in notification for near-closed curved SVG');
    closeBtn.click();
    app.frames(2);
    const closedLoopsAfter = findLoops({ joints: st.joints, shapes: st.shapes.filter((s) => s.sketchId === nearShapes[0].sketchId), constraints: st.constraints });
    eq(closedLoopsAfter.length, 1, '2: clicking "Close them" closes the curved outline into 1 real loop');

    console.log('PASS 2: SketchStudio import, groups, SVG/DXF export, pick/snap/hover, readout, Close them, Trim refusal');
  } finally {
    await app.close();
  }
}

// ── 3. Shaper Prepare / cut plan: outline + pocket on imported curved profile ───────────────────────────
{
  const app = await open({ host: 'shaper', sidebar: true });
  try {
    app.importFile(CURVES_SVG, 'curves.svg');
    app.modes.showMode('prepare');
    app.frames(2);
    const view = app.prepare.view();
    eq(view.loops.length, 1, '3: Shaper Prepare finds 1 closed curved loop');
    eq(findOpenChains(app.state, view.loops).length, 1, '3: Shaper Prepare finds 1 open curved chain');
    const loop = view.loops[0];
    ok(loop.area > 500, `3: Shaper Prepare computes positive area for curved loop (${loop.area.toFixed(1)} mm²)`);

    // Outline (exterior -> shaper:cutType="outside") and Pocket (plain + linked clearing) on the imported curved profile
    const outsideSvg = shaperSvgOf(app.state, [{ target: { kind: 'loop', id: loop.id }, rec: { cutType: 'exterior', cutDepth: 6, cutOffset: 0, toolDia: 3.175, cutterShape: 'endmill', cutterAngle: 90, ...PICKED } }]);
    ok(outsideSvg.includes('shaper:cutType="outside"') && outsideSvg.includes(' C '), '3: Shaper Outside export writes exact C curves');
    const pocketSvg = shaperSvgOf(app.state, [{ target: { kind: 'loop', id: loop.id }, rec: { cutType: 'pocket', cutDepth: 5, cutOffset: 0, toolDia: 3.175, cutterShape: 'endmill', cutterAngle: 90, ...PICKED } }]);
    ok(pocketSvg.includes('shaper:cutType="pocket"') && pocketSvg.includes(' C '), '3: Shaper Pocket export writes exact C curves');
    const linkedPocketSvg = shaperSvgOf(app.state, [{ target: { kind: 'loop', id: loop.id }, rec: { cutType: 'pocket', cutDepth: 5, cutOffset: 0, toolDia: 3.175, cutterShape: 'endmill', cutterAngle: 90, clearing: 'linked', ...PICKED } }]);
    ok(linkedPocketSvg.includes('shaper:cutType="online"') && linkedPocketSvg.includes('shaper:cutType="inside"'), '3: Shaper linked-clearing Pocket generates clearing + finish passes on imported curved profile');
    console.log('PASS 3: Shaper Prepare finds curved loop/chain and exports Outside + Pocket cuts');
  } finally {
    await app.close();
  }
}

// ── 4. Pen Plotter: coreShapeToPolyline + toolpath + plot SVG on imported C/S/Q/T curves ─────────────
{
  let jn = 0;
  const res = importSvgGeometry([
    { tag: 'path', d: 'M 10 40 C 20 10 40 10 50 40 S 80 70 90 40 Q 70 90 50 75 T 10 40 Z' },
    { tag: 'path', d: 'M 10 85 C 20 75 30 75 40 85 S 60 95 70 85 Q 80 75 90 85 T 110 85' },
  ], { genJ: () => 'pj' + (++jn), scale: 1 });
  const jMap = new Map(res.joints.map((j) => [j.id, j]));
  for (const s of res.shapes) {
    const poly = coreShapeToPolyline(s, jMap);
    ok(poly.length > 4, `4: coreShapeToPolyline samples imported bezier ${s.id} smoothly (${poly.length} pts)`);
  }
  // Verify exact midpoint accuracy of coreShapeToPolyline on first cubic (10,40)->(50,40), peak (30, 17.5)
  const poly0 = coreShapeToPolyline(res.shapes[0], jMap);
  const minY = Math.min(...poly0.map((p) => p[1]));
  ok(Math.abs(minY - 17.5) <= CURVE_TOLERANCE_MM * 2, `4: coreShapeToPolyline follows curve peak 17.5 within tolerance (got ${minY.toFixed(4)})`);

  // End-to-end Pen Plotter toolpath + buildPlotSvg over those imported core shapes
  ppInitLayers();
  ppState.doc.w = 120;
  ppState.doc.h = 100;
  ppState.coreSketch = { shapes: res.shapes, joints: jMap };
  const pen = makePlotColor('Curve Pen', '#1d4ed8');
  ppState.plotColors = [pen];
  const tp = makeToolpath('Curves Outline', 'outline', null);
  tp.plotColorId = pen.id;
  tp.targetShapeIds = res.shapes.map((s) => s.id);
  tp.export = true;
  ppState.toolpaths = [tp];
  const plotSvg = buildPlotSvg();
  ok(plotSvg && plotSvg.includes('stroke="#1d4ed8"') && plotSvg.includes('<polyline '), '4: Pen Plotter buildPlotSvg writes curved toolpath polylines for imported SVG beziers');
  const polyMatches = [...plotSvg.matchAll(/<polyline\s+points="([^"]+)"/g)];
  ok(polyMatches.length >= 2, `4: plot SVG contains polylines for both closed and open paths (got ${polyMatches.length})`);
  const totalPlotPts = polyMatches.reduce((n, m) => n + m[1].trim().split(/\s+/).length, 0);
  ok(totalPlotPts > 40, `4: plot SVG polylines preserve smooth curve resolution (${totalPlotPts} points)`);
  console.log('PASS 4: Pen Plotter coreShapeToPolyline + toolpath + buildPlotSvg on imported C/S/Q/T curves');
}

console.log(`svg-import-curves-1202-node: ${checks} checks passed`);
