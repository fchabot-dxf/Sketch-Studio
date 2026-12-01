// tests/rough-contour-sim-1076-dome-label-live.test.js — TASK 1076, BUG-693 in the real Shaper page (desktop 1280 x 800): the DOME (PARTS.dome, R 20), Roughing Terraces
// (1/4 in end mill, 1 mm, allowance 0.5), Preview all: the file has 19 Roughing levels (1..18 and 20: level 19 has no path; tests/rough-contour-hunt-1076-node.test.js; labelled
// level 20 of 20 before task 1083), fixed (task 1083, BUG-693): the simulation labels the Roughing's last path "level 19 of 19". Shot: .evidence/1076/dome-roughing-label.png (captions.txt).
import assert from 'node:assert';
import { openSimPage, openPart, setPlan, simulate, at, shoot } from './helpers/rough-contour-sim-live.js';
import { PARTS } from './helpers/rough-contour-hunt.js';

const BOX = [-2, -42, 42, 2]; // the dome's box in world mm (x 0..40, y -40..0) and a little round it
const page = await openSimPage('1076-dome-label');
if (!page) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
try {
  console.log(await openPart(page, PARTS.dome(), 'dome'));
  await setPlan(page, { roughLayout: 'terraces', finishAllowance: 0.5, stepDepth: 1, toolDia: 6.35 }, null);
  const s = await simulate(page);
  assert.deepStrictEqual(s.run.map((o) => o.label), ['Roughing'], 'the run: the Roughing');
  const last = await at(page, 1);
  console.log(`the end of the Roughing: "${last.label}"`);
  assert.match(last.label, /Roughing · level 19 of 19$/, "BUG-693 fixed (task 1083): the Roughing's last path is labelled level 19 of 19 (the file has 19 levels: tests/rough-contour-hunt-1076-node.test.js)");
  await shoot(page, 'dome-roughing-label.png', { zoom: BOX });
  console.log('rough-contour-sim-1076-dome-label-live: ok');
} finally { await page.close(); }
