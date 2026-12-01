// tests/rough-contour-sim-1076-bowl-live.test.js — TASK 1076: the Export SIMULATION in the real Shaper page (desktop 1280 x 800), the BOWL (PARTS.bowl: a 60 x 60 x 15 block with a 12 mm deep bowl in it): Roughing Terraces + its Contour (the default ⅛″ ball nose).
// Roughing: ¼″ end mill, 1 mm step, allowance 0.5; the Contour cut with a ⅛″ END MILL (the ball nose's shaped 3D terraces made the run too slow for the gate: its finish is BUG-695's own file, -cone-ball-live); Preview all; 3D with Show passes (and the wood alone). Shots .evidence/1076/bowl-<frame>.png (captions.txt).
import assert from 'node:assert';
import { openSimPage, partShots } from './helpers/rough-contour-sim-live.js';
import { PARTS } from './helpers/rough-contour-hunt.js';

const BOX = [-2, -62, 62, 2]; // the part's box in world mm (y down), for the zoom
const page = await openSimPage('1076-bowl');
if (!page) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
try {
  const r = await partShots(page, { name: 'bowl', tris: PARTS.bowl(), rough: { roughLayout: 'terraces', finishAllowance: 0.5, stepDepth: 1, toolDia: 6.35 }, contour: { cutterShape: 'endmill' }, frames: [
    ['roughing-mid', 'mid-rough', { zoom: BOX }],
    ['contour-end', 1, { zoom: BOX }],
    ['contour-end-wood', 1, { zoom: BOX, passes: false }],
    ['contour-end-top', 1, { zoom: BOX, top: true, passes: false }],
  ] });
  assert.deepStrictEqual(r.sim.run.map((o) => o.label), ['Roughing', 'Contour'], 'the run: the Roughing, then its Contour');
  assert.match(r.labels['roughing-mid'], /^Operation 1 of 2 · Roughing · level \d+ of 12$/, 'mid: a Roughing level');
  assert.match(r.labels['contour-end'], /^Operation 2 of 2 · Contour · level 47 of 47$/, 'end: the last Contour level');
  console.log('rough-contour-sim-1076-bowl-live: ok');
} finally { await page.close(); }
