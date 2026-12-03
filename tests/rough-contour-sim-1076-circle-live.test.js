// tests/rough-contour-sim-1076-circle-live.test.js — TASK 1076: the Export SIMULATION of a DRAWN CIRCLE in the real Shaper page (desktop 1280 x 800): r 20 on a
// 120 x 80 plate cut Outside, a Contour with Wall side ON LINE (task 1075), depth 5, ⅛″ end mill (a drawn shape: ONE level at its depth, no level number in the
// label). Frames just past the Contour (3D, Show passes; Top, the wood alone: the groove centred on the circle) and the end of the run.
// Shots .evidence/1076/circle-contour-online-mid.png, -mid-top.png, -end.png (captions.txt).
import assert from 'node:assert';
import { openSimPage, drawPlan, openSimPanel, at, shoot } from './helpers/rough-contour-sim-live.js';

const page = await openSimPage('1076-circle');
if (!page) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { evalJs, waitFor, clickEl } = page;
try {
  await drawPlan(page, {
    shapes: `poly('A', [[0, 0], [120, 0], [120, 80], [0, 80]]); st.joints.set('Cc', { x: 60, y: 40 }); st.shapes.push({ id: 'Cs', type: 'circle', joints: ['Cc'], radius: 20 });`,
    records: `[['loop:' + loopOf('A').id, { cutType: 'exterior', cutDepth: 19.05, cutOffset: 0, toolDia: 6.35, cutterShape: 'endmill' }]]`,
    after: `cp.fileShape(cp.contourKeyOf('loop:' + lf.findLoops(st).find((l) => l.edges.includes('Cs')).id), { cutType: 'contour', cutDepth: 5, cutOffset: 0, toolDia: 3.175, cutterShape: 'endmill', cutterAngle: 90, stepDepth: 1, wallSide: 'online', bitId: 'test-bit' /* TASK 1111: its bit (tests/bits-1111.js PICKED) */ }, st, { join: false });`,
  });
  await openSimPanel(page);
  await evalJs(`(() => { const a = document.getElementById('sim-animate'); if (a.checked) a.click(); const p = document.getElementById('sim-passes'); if (!p.checked) p.click(); })()`);
  await clickEl('#sim-preview-all');
  await waitFor(`import('/apps/shaper/src/main.js').then((m) => { const s = m.currentExportSim().inspect(); return s.active && s.total > 0; })`, 'the run ready', 60000);
  const s = await page.sim();
  const co = s.run.find((o) => o.label === 'Contour');
  assert.ok(co, 'the run has the Contour: ' + JSON.stringify(s.run.map((o) => o.label)));
  const BOX = [30, 10, 90, 70];
  // the scrubber has 1000 steps: a frame is taken a little PAST the time named (an element is carved once the time is past its end)
  const m = await at(page, Math.min(1, co.t1 / s.total + 0.003));
  console.log(`circle mid (the Contour done, the plate's Outside cut not yet): "${m.label}"`);
  assert.match(m.label, /^Operation \d of 2 · Outside$/, 'mid: past the Contour (a drawn shape: ONE level at its depth, #core stepped-cut.js path 3: no level number)');
  await shoot(page, 'circle-contour-online-mid.png', { zoom: BOX });
  await shoot(page, 'circle-contour-online-mid-top.png', { zoom: BOX, top: true, passes: false, px: 600 });
  const e = await at(page, 1);
  console.log(`circle end: "${e.label}"`);
  await shoot(page, 'circle-contour-online-end.png', { zoom: [-4, -4, 124, 84] });
  console.log('rough-contour-sim-1076-circle-live: ok');
} finally { await page.close(); }
