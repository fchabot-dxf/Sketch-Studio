// apps/shaper/src/review-paths3d.js — TASK 1176 (owner 2026-12-14): the 3D view's "Show paths": the TOOLPATHS drawn as lines over the board, each cutting pass at its
// real depth, in its operation's colour. Nothing is computed again here: the passes are the Paths view's own data, the preview copy the page makes ONCE for the 2D /
// Paths views and the simulation (export-payload.js: the file `svg`, the operations listed `ops`, op-derive.js bitCentrePaths `bitPaths` and simElements), read through
// the ONE declared list of passes, the simulation's timeline (cut-timeline.js buildTimeline: each element's bit-centre travel, or, for a cut with none (a Roughing level
// the Origin pockets, a plain On line), the derivation's own tool paths). The preview copy holds the TICKED operations only, so an unticked one draws nothing (the set
// the Paths view shows).
//   * DEPTH: a pass lies at its element's depth as the file writes it (shaper:cutDepth, export-preview.js fileLengthMm, mm): y = -depth in the 3D view's axes (the
//     board's top at y = 0, X = sketch x, Z = sketch y: review-view.js). An element that writes no depth (an unset depth: the file omits it) lies on the board's top.
//   * SKIPPED: the simulation's EXAMPLE hand moves of a freehand pocket (timeline role 'scribble': never in the file nor in the generated paths) and an element with no
//     path at all (a zero-length step). There are no travel / rapid moves in the data: the Shaper is handheld; every path is a cutting pass.
//   * VISIBLE on the carved surface: the lines are drawn with the depth test OFF, above the wood (PATHS3D.renderOrder), as the pocket start marks are
//     (review-view.js startMarkObject). A lift would not do: the wood is a height-map GRID (#core relief-model), sampled at its cells, so the bottom of a narrow
//     V-bit / ball-nose groove (where its pass lies) is drawn ABOVE the pass's true depth by up to a cell's slope, and no fixed lift that keeps the flat floors honest
//     clears it. The lines keep their true depth (their place in perspective); they are seen through the wood instead of hidden in it.
//   * ONE three.js LineSegments per operation (its passColor material, CUT_TYPES: shaper.js), built only when the plan's signature changes (the Review's `sig`).
// Later (not now, TASK 1176 item 4): the timeline's steps carry t0 / t1, so "cut so far" vs "still to cut" at the simulation's time is a split of each operation's
// segments at stepIndexAt(t): the same list, no new data.
import { buildTimeline } from './cut-timeline.js';
import { parseShaperSvg, previewItems, fileLengthMm } from './export-preview.js';
import { cutTypeById } from './shaper.js';

export const PATHS3D = Object.freeze({ renderOrder: 8 }); // drawn after the wood and the simulation's passes (5), before the marks (10)

/**
 * pathLines({ items, ops, bitPaths, simElements }) -> { ops: [{ id, color, positions: Float32Array, segments, passes }], skipped: { scribble, empty } }
 *   items        the preview copy's elements in file order (export-preview.js previewItems)
 *   ops          the operations listed with the preview copy (export-payload.js; their CUT_TYPES id is `cutType`)
 *   bitPaths     op-derive.js bitCentrePaths of the preview copy; simElements: op-derive.js simElements (the tool paths of a cut with no travel)
 * `positions` = x, y, z of each segment's two ends (LineSegments), in the 3D view's axes; a closed pass has its closing segment. One entry per operation that has a
 * pass, in the Operations list order.
 */
export function pathLines({ items, ops, bitPaths, simElements = null }) {
  const tl = buildTimeline({ items, ops, bitPaths, elements: simElements });
  const out = new Map(), skipped = { scribble: 0, empty: 0 };
  const counts = new Map();
  for (const s of tl.steps) {
    if (s.role === 'scribble') { skipped.scribble++; continue; }
    if (!s.path || s.path.length < 2) { skipped.empty++; continue; }
    const n = s.path.length - 1 + (s.closed && s.path.length > 2 ? 1 : 0);
    counts.set(s.op, (counts.get(s.op) || 0) + n);
  }
  for (const [k, n] of counts) {
    const op = tl.ops[k];
    out.set(k, { id: op.id, color: cutTypeById(ops.find((o) => o.id === op.id).cutType).passColor, positions: new Float32Array(n * 6), segments: n, passes: 0, at: 0 });
  }
  for (const s of tl.steps) {
    if (s.role === 'scribble' || !s.path || s.path.length < 2) continue;
    const e = out.get(s.op), P = s.path, depth = fileLengthMm(items[s.element].depth), y = depth === null ? 0 : -depth;
    const seg = (a, b) => { const p = e.positions; p[e.at++] = a.x; p[e.at++] = y; p[e.at++] = a.y; p[e.at++] = b.x; p[e.at++] = y; p[e.at++] = b.y; };
    for (let i = 1; i < P.length; i++) seg(P[i - 1], P[i]);
    if (s.closed && P.length > 2) seg(P[P.length - 1], P[0]);
    e.passes++;
  }
  return { ops: [...out.values()].map(({ at, ...e }) => e), skipped };
}

/**
 * mountPaths3d({ THREE, scene, render, doc }) -> { set({ sig, preview, show }), inspect(), dispose() }   (review-view.js mounts it on its scene)
 *   set: `show` false hides the lines (kept); true shows the lines of `preview` (the page's preview copy { svg, ops, bitPaths, simElements }, null: nothing ticked),
 *   rebuilt only when `sig` (the Review's signature of the plan) is not the one drawn.
 */
export function mountPaths3d({ THREE, scene, render, doc }) {
  const group = new THREE.Group();
  group.name = 'paths3d'; group.visible = false;
  scene.add(group);
  let drawnSig, buildMs = 0, skipped = null;
  function clear() {
    for (const o of [...group.children]) { group.remove(o); o.geometry.dispose(); o.material.dispose(); }
  }
  function build(preview) {
    const t0 = performance.now();
    clear();
    skipped = null;
    if (preview && preview.svg) {
      const lines = pathLines({ items: previewItems(parseShaperSvg(preview.svg, doc)), ops: preview.ops || [], bitPaths: preview.bitPaths || [], simElements: preview.simElements || null });
      for (const op of lines.ops) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(op.positions, 3));
        const obj = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: new THREE.Color(op.color), depthTest: false, depthWrite: false }));
        obj.renderOrder = PATHS3D.renderOrder; obj.frustumCulled = false; obj.userData.op = op.id; obj.userData.passes = op.passes;
        group.add(obj);
      }
      skipped = lines.skipped;
    }
    buildMs = performance.now() - t0;
  }
  function set({ sig, preview = null, show }) {
    if (show && sig !== drawnSig) { build(preview); drawnSig = sig; }
    group.visible = !!show;
    render();
  }
  const inspect = () => ({
    shown: group.visible, sig: drawnSig === undefined ? null : drawnSig, buildMs, skipped,
    ops: group.children.map((o) => ({ op: o.userData.op, color: '#' + o.material.color.getHexString(), vertices: o.geometry.getAttribute('position').count, passes: o.userData.passes, depthTest: o.material.depthTest })),
    vertices: group.children.reduce((n, o) => n + o.geometry.getAttribute('position').count, 0),
  });
  function dispose() { clear(); scene.remove(group); }
  return { set, inspect, dispose };
}
