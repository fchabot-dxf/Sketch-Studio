// tests/stock-saved-1154.js (outside tests/helpers) — TASK 1154 STEP 1: the SAVED DESIGN of Stock to leave: a design whose Roughings / Contours hold the fields the two
// "Stock to leave" rows replace (a Roughing's Finish allowance, Offset, Floor allowance; a Contour's Offset, Floor allowance) and a Contour with Adaptive heights on (STEP 2),
// built on the Shaper node page (tests/helpers/node-app.js: a dome relief + two drawn squares), and what it exports. The same module, run on origin/main 202e9b1d (the old
// rows still there: tests/stock-saved-1154-make.mjs), wrote tests/fixtures/stock-1154-saved.json; tests/stock-saved-1154-node.test.js builds it again on this branch, saves and
// opens it (applyShaperDoc: the document read) and compares the files byte for byte.
import * as M from './helpers/stl-mesh.js';
import { findLoops } from '#core/loop-finder.js';
import { keyOf } from '../apps/shaper/src/cut-plan.js';
import { insertOp, takeSeq, storeOps } from '../apps/shaper/src/operations-store.js';
import { exportFileOf } from '../apps/shaper/src/export-payload.js';
import { PICKED } from './bits-1111.js';
import { reliefParts } from './relief-op-1078.js';

/** What each operation holds (its type, the shape it is on: 'dome' | 'A' | 'B', the stored values). */
export const SAVED_OPS = [
  { name: 'rough-relief-allow', type: 'roughing', on: 'dome', set: { finishAllowance: 0.5, stepDepth: 1, toolDia: 3.175, cutDepth: 'unset' } },
  { name: 'rough-relief-offset', type: 'roughing', on: 'dome', set: { finishAllowance: 0.2, cutOffset: 0.3, stepDepth: 1.5, toolDia: 6.35, cutDepth: 'unset' } },
  { name: 'rough-relief-floor', type: 'roughing', on: 'dome', set: { floorAllowance: 0.4, stepDepth: 1, toolDia: 3.175, cutDepth: 'unset' } },
  { name: 'rough-drawn', type: 'roughing', on: 'A', set: { finishAllowance: 0.5, cutOffset: 0.25, floorAllowance: 0.3, stepDepth: 1, cutDepth: 4, toolDia: 3.175 } },
  { name: 'rough-drawn-neg', type: 'roughing', on: 'B', set: { cutOffset: -0.2, stepDepth: 1, cutDepth: 3, toolDia: 3.175 } },
  { name: 'contour-relief-offset', type: 'contour', on: 'dome', set: { cutOffset: 0.15, adaptiveHeights: false, stepDepth: 0.5, toolDia: 3.175, cutterShape: 'ballnose', cutDepth: 'unset' } },
  { name: 'contour-relief-floor', type: 'contour', on: 'dome', set: { floorAllowance: 0.5, cutOffset: -0.1, adaptiveHeights: false, stepDepth: 0.75, toolDia: 3.175, cutterShape: 'ballnose', cutDepth: 'unset' } },
  { name: 'contour-relief-adaptive', type: 'contour', on: 'dome', set: { adaptiveHeights: true, leftover: 0.1, stepDepth: 0.25, toolDia: 3.175, cutterShape: 'ballnose', cutDepth: 'unset' } },
  // (round 2) drawn-shape Contours task 1153 keeps as Contours (a Top or a Floor allowance): On line with an Offset (the Origin does not offset an On line path), Inside with both
  { name: 'contour-drawn-online-top', type: 'contour', on: 'A', set: { wallSide: 'online', cutOffset: 0.3, topDepth: 1, stepDepth: 0.25, cutDepth: 3, toolDia: 3.175 } },
  { name: 'contour-drawn-inside-floor', type: 'contour', on: 'B', set: { wallSide: 'inside', cutOffset: 0.2, floorAllowance: 0.5, stepDepth: 0.25, cutDepth: 2.5, toolDia: 3.175 } },
];

function square(st, n, x0, y0, s) {
  [[x0, y0], [x0 + s, y0], [x0 + s, y0 + s], [x0, y0 + s]].forEach(([x, y], i) => st.joints.set(`${n}j${i}`, { x, y, sketchId: 'sketch-1' }));
  for (let i = 0; i < 4; i++) st.shapes.push({ id: `${n}s${i}`, type: 'line', joints: [`${n}j${i}`, `${n}j${(i + 1) % 4}`], sketchId: 'sketch-1' });
}

/** Build the saved design on the node page `app`: the dome, the squares, one operation per SAVED_OPS entry, stored as a saved document holds it (the store's own writer, in
 *  list order: no card). Returns the operations' ids by name. */
export function buildSavedDesign(app) {
  app.modes.showMode('prepare');
  const res = app.stl.insertFile(M.binaryStl(M.dome(20, 16, 48)), 'dome.stl');
  if (!res.ok) throw new Error('stock-saved-1154: the dome did not insert');
  app.modes.showMode('design');
  const st = app.state;
  square(st, 'A', 100, 0, 40); square(st, 'B', 160, 0, 40);
  st.saveState('draw');
  app.modes.showMode('prepare');
  const loops = findLoops(st);
  const keys = { dome: reliefParts().at(-1), ...Object.fromEntries(['A', 'B'].map((n) => [n, keyOf('loop', loops.find((l) => l.edges.includes(`${n}s0`)).id)])) };
  const ids = {};
  for (const o of SAVED_OPS) ids[o.name] = insertOp(storeOps().length, { type: o.type, settings: { ...PICKED, ...o.set }, geometry: [{ key: keys[o.on], seq: takeSeq() }] }).id;
  return ids;
}
/** The files the design exports now: { main: the Shaper SVG, files: the split files' SVGs }. */
export function exportsOf(app) {
  const f = exportFileOf(app.state);
  return { main: f ? f.svg : null, files: f && f.files ? f.files.map((x) => x.svg) : [] };
}
