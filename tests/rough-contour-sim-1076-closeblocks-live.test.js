// tests/rough-contour-sim-1076-closeblocks-live.test.js — TASK 1076: the Export SIMULATION in the real Shaper page (desktop 1280 x 800), BUG-690: two 10 x 10 blocks 2 mm apart on a plate (PARTS.closeBlocks), a Contour with a ⅛″ END MILL: each block's Outside pass runs 3.175 mm wide
// beside its walls, so it cuts 1.18 mm into the OTHER block's facing wall, the full 6 mm (the node test: 20.4 mm² past the surface). The end frames show the bites.
// Roughing: ¼″ end mill, 1 mm step, allowance 0.5; Preview all; 3D with Show passes (and the wood alone). Shots .evidence/1076/closeBlocks-<frame>.png (captions.txt).
import assert from 'node:assert';
import { openSimPage, partShots } from './helpers/rough-contour-sim-live.js';
import { PARTS } from './helpers/rough-contour-hunt.js';

const BOX = [6, -17, 32, -3]; // the part's box in world mm (y down), for the zoom
const page = await openSimPage('1076-closeblocks');
if (!page) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
try {
  const r = await partShots(page, { name: 'closeBlocks', tris: PARTS.closeBlocks(), rough: { roughLayout: 'terraces', finishAllowance: 0.5, stepDepth: 1, toolDia: 6.35 }, contour: { cutterShape: 'endmill' }, frames: [
    ['contour-mid', 'mid-contour', { zoom: BOX }],
    ['contour-end-wood', 1, { zoom: BOX, passes: false }],
    ['contour-end-top-bug690', 1, { zoom: BOX, top: true, passes: false, px: 900 }],
    ['contour-end-top-passes-bug690', 1, { zoom: BOX, top: true, passes: true, px: 900 }],
    ['design-2d', 1, { view: '2d', scale: 2 }],
  ] });
  assert.deepStrictEqual(r.sim.run.map((o) => o.label), ['Roughing', 'Contour'], 'the run: the Roughing, then its Contour');

  console.log('rough-contour-sim-1076-closeblocks-live: ok');
} finally { await page.close(); }
