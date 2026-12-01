// tests/rough-contour-sim-1076-rib-live.test.js — TASK 1076: the Export SIMULATION in the real Shaper page (desktop 1280 x 800), the THIN RIB (PARTS.thinRib: a 2 mm wide, 6 mm tall rib on a 60 x 40 x 5 plate, narrower than both bits): Roughing Terraces + Contour.
// Roughing: ¼″ end mill, 1 mm step, allowance 0.5; the Contour cut with a ⅛″ END MILL (the ball nose's shaped 3D terraces made the run too slow for the gate: its finish is BUG-695's own file, -cone-ball-live); Preview all; 3D with Show passes (and the wood alone). Shots .evidence/1076/thinRib-<frame>.png (captions.txt).
import assert from 'node:assert';
import { openSimPage, partShots } from './helpers/rough-contour-sim-live.js';
import { PARTS } from './helpers/rough-contour-hunt.js';

const BOX = [-2, -42, 62, 2]; // the part's box in world mm (y down), for the zoom
const page = await openSimPage('1076-rib');
if (!page) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
try {
  const r = await partShots(page, { name: 'thinRib', tris: PARTS.thinRib(), rough: { roughLayout: 'terraces', finishAllowance: 0.5, stepDepth: 1, toolDia: 6.35 }, contour: { cutterShape: 'endmill' }, frames: [
    ['contour-mid', 'mid-contour', { zoom: BOX }],
    ['contour-end', 1, { zoom: BOX }],
    ['contour-end-wood', 1, { zoom: BOX, passes: false }],
  ] });
  assert.deepStrictEqual(r.sim.run.map((o) => o.label), ['Roughing', 'Contour'], 'the run: the Roughing, then its Contour');
  assert.match(r.labels['contour-end'], /^Operation 2 of 2 · Contour · level 2 of 2$/, 'end: the 2 Contour levels');
  console.log('rough-contour-sim-1076-rib-live: ok');
} finally { await page.close(); }
