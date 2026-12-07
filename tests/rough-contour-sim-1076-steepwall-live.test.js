// tests/rough-contour-sim-1076-steepwall-live.test.js — TASK 1076: the Export SIMULATION in the real Shaper page (desktop 1280 x 800), the STEEP WALL next to a gentle slope (PARTS.steepWall: an 84 degree 12 mm wall beside a 5.7 degree slope, 60 x 40): Roughing Terraces + Contour.
// Roughing: ¼″ end mill, 1 mm step, allowance 0.5; the Contour cut with a ⅛″ END MILL (the ball nose's shaped 3D terraces made the run too slow for the gate: its finish is BUG-695's own file, -cone-ball-live); Preview all; 3D with Show passes (and the wood alone). Shots .evidence/1076/steepWall-<frame>.png (captions.txt).
import assert from 'node:assert';
import { openSimPage, partShots } from './helpers/rough-contour-sim-live.js';
import { PARTS } from './helpers/rough-contour-hunt.js';

const BOX = [-2, -42, 62, 2]; // the part's box in world mm (y down), for the zoom
const page = await openSimPage('1076-steepwall');
if (!page) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
try {
  const r = await partShots(page, { name: 'steepWall', tris: PARTS.steepWall(), rough: { roughLayout: 'terraces', finishAllowance: 0.5, stepDepth: 1, toolDia: 6.35 }, contour: { cutterShape: 'endmill' }, frames: [
    ['roughing-mid', 'mid-rough', { zoom: BOX }],
    ['contour-mid', 'mid-contour', { zoom: BOX }],
    ['contour-end-wood', 1, { zoom: BOX, passes: false }],
  ] });
  assert.deepStrictEqual(r.sim.run.map((o) => o.label), ['Roughing', 'Contour'], 'the run: the Roughing, then its Contour');
  // TASK 1138: 25 levels (were 26): the height-map Contour writes an outline once (its deepest level): the 12 mm level's line (the slope meets the part's left side at
  // 12 mm) is the 15 mm level's line (the sides vertical from 12 down), so it is cut once, at 15 (node, mm design: depths 0.5 ... 11.75, 15; the polygon engine: + 12)
  assert.match(r.labels['contour-mid'], /^Operation 2 of 2 · Contour · level \d+ of 25$/, 'mid: a Contour level');
  console.log('rough-contour-sim-1076-steepwall-live: ok');
} finally { await page.close(); }
