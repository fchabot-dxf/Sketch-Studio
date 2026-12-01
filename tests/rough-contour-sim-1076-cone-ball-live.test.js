// tests/rough-contour-sim-1076-cone-ball-live.test.js — TASK 1076: the Export SIMULATION in the real Shaper page (desktop 1280 x 800): BUG-695 on the CONE (PARTS.cone, R 20, 15 mm): Roughing Terraces + a Contour with the default ⅛″ BALL NOSE: the end of the run, the wood alone
// (compare .evidence/1076/cone-endmill-*.png, tests/rough-contour-sim-1076-cone-end-live.test.js: the same with an end mill).
// Roughing: ¼″ end mill, 1 mm step, allowance 0.5; the Contour's step 0.5 mm here (30 levels: the ball nose's shaped 3D terraces are the run's cost); Preview all; 3D with Show passes (and the wood alone). Shots .evidence/1076/cone-ballnose-<frame>.png (captions.txt).
import assert from 'node:assert';
import { openSimPage, partShots } from './helpers/rough-contour-sim-live.js';
import { PARTS } from './helpers/rough-contour-hunt.js';


const BOX = [-2, -42, 42, 2]; // the box (world mm, y down) the bug's frame zooms on
const page = await openSimPage('1076-cone-ball');
if (!page) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
try {
  const r = await partShots(page, { name: 'cone-ballnose', tris: PARTS.cone(), rough: { roughLayout: 'terraces', finishAllowance: 0.5, stepDepth: 1, toolDia: 6.35 }, contour: { stepDepth: 0.5 }, frames: [
    ['contour-mid', 'mid-contour', { zoom: BOX }],
    ['contour-end-wood-bug695', 1, { zoom: BOX, passes: false, px: 760 }],
  ] });
  assert.deepStrictEqual(r.sim.run.map((o) => o.label), ['Roughing', 'Contour'], 'the run');
  console.log('rough-contour-sim-1076-cone-ball-live: ok');
} finally { await page.close(); }
