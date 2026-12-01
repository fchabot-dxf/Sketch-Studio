// tests/rough-contour-sim-1076-drawn-live.test.js — TASK 1076: the Export SIMULATION of DRAWN shapes in the real Shaper page (desktop 1280 x 800):
//  1. a drawn CIRCLE (r 20, on a 120 x 80 plate cut Outside) with a Contour, Wall side ON LINE (task 1075), depth 5, ⅛″ end mill (a drawn shape: ONE level at its depth): mid and end frames
//     (3D, Show passes; the mid also Top, the wood alone): the groove is centred on the circle.
//  2. (advisor addition) a FREEHAND pocket (task 801d) with an island, as tests/export-sim-801d-live.test.js draws it: Preview selected, paused half way through its
//     example hand moves (the scribble): the Paths view and the 3D TOP view at the SAME time, and the numbers: the scribble passes played so far (their bit-centre
//     points, the Paths view's own drawn scribble) and the relief items carved by then (cut-timeline.js reliefSchedule: each pass's swept footprint) in the same
//     world box. Shots .evidence/1076/circle-contour-online-*.png, scribble-paths-mid.png, scribble-3d-top-mid.png (captions.txt).
import assert from 'node:assert';
import { sleep } from './helpers/cdp-browser.js';
import { openSimPage, at, shoot } from './helpers/rough-contour-sim-live.js';

const page = await openSimPage('1076-drawn');
if (!page) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { evalJs, waitFor, clickEl, openStage } = page;
const draw = (plan) => evalJs(`(async () => {
  const st = window.__designController.state;
  for (const k of [...st.joints.keys()]) st.joints.delete(k);
  st.shapes.length = 0; st.constraints.length = 0; st.profiles.length = 0;
  const poly = (n, pts) => { pts.forEach(([x, y], i) => st.joints.set(n + 'j' + i, { x, y })); pts.forEach((_, i) => st.shapes.push({ id: n + 's' + i, type: 'line', joints: [n + 'j' + i, n + 'j' + ((i + 1) % pts.length)] })); };
  ${plan.shapes}
  st.saveState('1076 drawing');
  const lf = await import('/packages/core/loop-finder.js');
  const cp = await import('/tests/helpers/plan-v2.js');
  cp.V2_PLAN.clear();
  const loopOf = (p) => lf.findLoops(st).find((l) => l.edges.every((e) => e.startsWith(p)));
  cp.V2_PLAN.use(st).load(${plan.records});
  ${plan.after || ''}
})()`);
const openSim = async () => {
  await openStage('review');
  await waitFor(`!document.getElementById('sim-preview-all').disabled`, 'the Simulate card ready', 120000);
  if (await evalJs(`document.getElementById('review-sim').hidden`)) await clickEl('#review-sim-toggle');
  await waitFor(`import('/apps/shaper/src/main.js').then((m) => !!(m.currentReviewView() && m.currentReviewView().lastBuild))`, 'the 3D built', 120000);
};
try {
  await openStage('design');
  await waitFor('!!(window.__designController && window.__designController.state)', 'design controller ready');
  // ── 1. the circle, Contour On line ──
  await draw({
    shapes: `poly('A', [[0, 0], [120, 0], [120, 80], [0, 80]]); st.joints.set('Cc', { x: 60, y: 40 }); st.shapes.push({ id: 'Cs', type: 'circle', joints: ['Cc'], radius: 20 });`,
    records: `[['loop:' + loopOf('A').id, { cutType: 'exterior', cutDepth: 19.05, cutOffset: 0, toolDia: 6.35, cutterShape: 'endmill' }]]`,
    after: `cp.fileShape(cp.contourKeyOf('loop:' + lf.findLoops(st).find((l) => l.edges.includes('Cs')).id), { cutType: 'contour', cutDepth: 5, cutOffset: 0, toolDia: 3.175, cutterShape: 'endmill', cutterAngle: 90, stepDepth: 1, wallSide: 'online' }, st, { join: false });`,
  });
  await openSim();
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

  // ── 2. the freehand pocket's scribble: Paths vs 3D at the same time ──
  await openStage('design');
  await draw({
    shapes: `poly('A', [[0, 0], [220, 0], [220, 140], [0, 140]]); poly('P', [[30, 25], [190, 25], [190, 115], [30, 115]]); poly('I', [[95, 55], [125, 55], [125, 85], [95, 85]]);`,
    records: `[['loop:' + loopOf('P').id, { cutOffset: 0, toolDia: 6.35, cutterShape: 'endmill', cutType: 'pocket', cutDepth: 5 }], ['loop:' + loopOf('A').id, { cutOffset: 0, toolDia: 6.35, cutterShape: 'endmill', cutType: 'exterior', cutDepth: 18 }]]`,
  });
  await openSim();
  const pocket = (await page.sim()).ops.find((o) => /Pocket/.test(o.text));
  assert.ok(pocket, 'the freehand pocket is an operation');
  await evalJs(`(() => { const s = document.getElementById('sim-op'); s.value = ${JSON.stringify(pocket.id)}; s.dispatchEvent(new Event('change')); const a = document.getElementById('sim-animate'); if (a.checked) a.click(); const p = document.getElementById('sim-passes'); if (p.checked) p.click(); })()`);
  await clickEl('#sim-preview-sel');
  await waitFor(`import('/apps/shaper/src/main.js').then((m) => { const s = m.currentExportSim().inspect(); return s.active && s.total > 0; })`, 'the pocket run ready', 60000);
  // half way through the scribble (the run's scribble steps: the timeline the page plays, rebuilt here from the same modules and the same preview copy)
  const facts = await evalJs(`(async () => {
    const st = window.__designController.state;
    const ep = await import('/apps/shaper/src/export-payload.js'), pv = await import('/apps/shaper/src/export-preview.js'), tlm = await import('/apps/shaper/src/cut-timeline.js'), cp = await import('/apps/shaper/src/cut-plan.js');
    const p = ep.exportFileOf(st, { preview: true });
    const items = pv.previewItems(pv.parseShaperSvg(p.svg, document));
    const bitPaths = ep.bitCentrePaths(st, p.written);
    const pocketOp = p.ops.find((o) => o.cutType === 'pocket');
    const tl = tlm.buildTimeline({ items, ops: p.ops, bitPaths, elements: ep.simElements(st, p.written, bitPaths), only: new Set([pocketOp.id]) });
    const scr = tl.steps.filter((x) => x.role === 'scribble');
    const half = scr[Math.floor(scr.length / 2)].t1;
    const box = (pts) => { const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map((v) => +v.toFixed(2)); };
    const played = scr.filter((x) => x.t1 <= half);
    const sched = tlm.reliefSchedule(tl, cp.planReliefItems(st, { ticked: true }));
    const carved = sched.filter((x) => x.time <= half && x.item.scribble);
    return { total: tl.total, half, passes: scr.length, played: played.length, playedBox: box(played.flatMap((x) => x.path)), carved: carved.length,
      carvedBox: box(carved.flatMap((x) => x.item.footprints.flatMap((f) => f.rings.flat()))), depth: carved.length ? carved[0].item.cutDepth : null, pocketDepth: sched.find((x) => !x.item.scribble && x.item.cutType === 'pocket').item.cutDepth };
  })()`);
  console.log('scribble half way:', JSON.stringify(facts));
  const run = await page.sim();
  assert.ok(Math.abs(run.total - facts.total) < 1e-6, `the page's run is the timeline rebuilt here (${run.total} vs ${facts.total})`);
  await at(page, facts.half / facts.total);
  console.log(`scribble mid: "${(await page.sim()).label}"`);
  if (await evalJs(`import('/apps/shaper/src/main.js').then((m) => m.currentExportSim().inspect().playing)`)) await clickEl('#sim-play');
  const drawn = await evalJs(`(() => { if (document.getElementById('review-view-paths').getAttribute('aria-pressed') !== 'true') document.getElementById('review-view-paths').click(); return true; })()`);
  await sleep(1500);
  const pathsBox = await evalJs(`(() => { const sc = [...document.querySelectorAll('#review-2d-canvas .rv2d-sim-scribble')]; if (!sc.length) return null; const b = sc.map((e) => e.getBBox()); return [Math.min(...b.map((r) => r.x)), Math.min(...b.map((r) => r.y)), Math.max(...b.map((r) => r.x + r.width)), Math.max(...b.map((r) => r.y + r.height))].map((v) => +v.toFixed(2)); })()`);
  console.log('the Paths view\'s drawn scribble box (file units):', JSON.stringify(pathsBox), drawn);
  await shoot(page, 'scribble-paths-mid.png', { view: 'paths' });
  await shoot(page, 'scribble-3d-top-mid.png', { view: '3d', top: true, passes: false, zoom: [0, 0, 220, 140], px: 760 });
  assert.ok(facts.carved === facts.played && facts.depth === facts.pocketDepth, 'every played pass carved, at the pocket\'s depth');
  const within = (a, b, tol) => a.every((v, i) => Math.abs(v - b[i]) <= tol);
  assert.ok(within(facts.carvedBox, [facts.playedBox[0] - 3.175, facts.playedBox[1] - 3.175, facts.playedBox[2] + 3.175, facts.playedBox[3] + 3.175], 0.05), 'the carved footprints = the played passes grown by the bit radius (the same place, the bit\'s width)');
  console.log('rough-contour-sim-1076-drawn-live: ok');
} finally { await page.close(); }
