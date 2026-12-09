// tests/design-prepare-view-sync-live.test.js — Design -> Toolpath (stage id 'prepare') view sync, desktop 1280 x 800, phone 390 x 844 and the short viewport 844 x 390
// (landscape: Design's canvas beside its rail, Toolpath's under it), plus the Toolpath tab label.
// Merge 6cb67efd + TASK 1172 (BUG-938; advisor rulings P1 and the screen-placement follow): entering Toolpath FROM Design keeps Design's SCREEN placement in
// Toolpath's OWN view object:
//  1. Design zoomed (real wheel), Toolpath entered from Design: each of the rectangle's corners and its centre at the same PAGE point (within 2 px) in Toolpath as
//     in Design (the same px per mm, whatever box each canvas has: BUG-938's second cause, the landscape layout);
//  2. ONE WAY: a zoom in Toolpath leaves Design's view as it was (its state.view and, back on Design, its viewBox);
//  3. Toolpath entered again from Design follows Design again (the same page points, not Toolpath's last zoom);
//  4. every other entry FITS the drawing clear of the cut card's panel, the Operations list and the operations toolbar: from Simulation, a page opened straight
//     on Toolpath (the stored stage), and Fusion mode (no Design stage).
import assert from 'node:assert';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { blockRemote } from './helpers/block-remote.js';

const cdp = await launchBrowser({ tag: 'design-prepare-view-sync', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { port, send, evalJs, waitFor, waitForApp, navigate, close, flushAutosave } = cdp;
await blockRemote(cdp);

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) < tol, `${msg}: ${a} vs ${b}`);
const vbOf = (id) => evalJs(`(() => { const vb = document.getElementById('${id}').viewBox.baseVal; return { x: vb.x, y: vb.y, w: vb.width, h: vb.height, cx: vb.x + vb.width / 2, cy: vb.y + vb.height / 2 }; })()`);
// the page points (CSS px) of the rectangle's corners and centre on a canvas (its svg's screen matrix: the world is the svg's user space)
const PTS = [[10, -15], [40, -15], [40, 15], [10, 15], [25, 0]];
const pageOf = (id) => evalJs(`(() => { const svg = document.getElementById('${id}'), m = svg.getScreenCTM();
  return ${JSON.stringify(PTS)}.map(([x, y]) => { const p = svg.createSVGPoint(); p.x = x; p.y = y; const q = p.matrixTransform(m); return [q.x, q.y]; }); })()`);
const samePage = (a, b, msg) => a.forEach(([x, y], i) => { near(b[i][0], x, 2, `${msg}: world ${PTS[i]} page x`); near(b[i][1], y, 2, `${msg}: world ${PTS[i]} page y`); });
const designView = () => evalJs(`(() => { const v = window.__designController.state.view; return { x: v.x, y: v.y, w: v.w }; })()`);
const goStage = async (phone, tab) => {
  if (phone) {
    await evalJs(`document.querySelector('.sk-stage-switch').click()`);
    await waitFor(`document.querySelector('.sk-context-menu .sk-context-item[data-id="${tab}"]')`, 'stage menu');
    await evalJs(`document.querySelector('.sk-context-menu .sk-context-item[data-id="${tab}"]').click()`);
  } else await evalJs(`document.querySelector('.sk-header-tab[data-tab="${tab}"]').click()`);
  await waitFor(`!document.getElementById('${tab === 'design' ? 'design-view' : 'view-' + tab}').hidden`, tab + ' shown');
  await sleep(200);
};
const wheel = async (id, dy) => {
  const p = await evalJs(`(() => { const r = document.getElementById('${id}').getBoundingClientRect(); return { x: r.left + r.width * 0.6, y: r.top + r.height * 0.45 }; })()`);
  await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: p.x, y: p.y, deltaX: 0, deltaY: dy });
  await sleep(250);
};
// the drawn edges' screen box: on the canvas, clear of the cut card's panel (what it shows), the Operations list and the operations toolbar
const framedClear = async (tag) => {
  const r = await evalJs(`(() => {
    const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 ? { l: b.left, t: b.top, r: b.right, b: b.bottom } : null; };
    const edges = [...document.querySelectorAll('#prepare-world-group .sk-edge')].map((e) => e.getBoundingClientRect());
    if (!edges.length) return null;
    const g = { l: Math.min(...edges.map((b) => b.left)), t: Math.min(...edges.map((b) => b.top)), r: Math.max(...edges.map((b) => b.right)), b: Math.max(...edges.map((b) => b.bottom)) };
    const card = [...document.querySelectorAll('#prepare-panel > *')].filter((e) => !e.hidden).map(box).filter(Boolean);
    return { g, canvas: box(document.getElementById('prepare-canvas')), ops: box(document.querySelector('#prepare-ops .ops-head')), opsBody: box(document.querySelector('#prepare-ops .ops-body:not([hidden])')),
      ribbon: box(document.getElementById('prepare-ribbon-frame')), card };
  })()`);
  assert.ok(r, tag + ': the drawing is drawn in Toolpath');
  const hit = (a, b) => b && a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
  assert.ok(r.g.l >= r.canvas.l && r.g.r <= r.canvas.r && r.g.t >= r.canvas.t && r.g.b <= r.canvas.b, `${tag}: the whole drawing on the canvas: ${JSON.stringify(r.g)} in ${JSON.stringify(r.canvas)}`);
  for (const [k, b] of [['the Operations list', r.ops], ['its body', r.opsBody], ['the operations toolbar', r.ribbon], ...r.card.map((b) => ['the card panel', b])]) {
    assert.ok(!hit(r.g, b), `${tag}: the drawing is not under ${k}: ${JSON.stringify(r.g)} vs ${JSON.stringify(b)}`);
  }
  return r.g;
};

async function syncPhase(tag, phone) {
  await resetBufferLive(cdp, { port, host: 'shaper' });
  await evalJs(`localStorage.setItem('shaper-mode', 'design')`);
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000);
  await waitForApp('design-canvas');
  await waitFor(`document.querySelector('.sk-header-tab[data-tab="prepare"]') && document.querySelector('#design-canvas') && window.__designController`, 'design ready');
  assert.strictEqual(await evalJs(`document.querySelector('.sk-header-tab[data-tab="prepare"]').textContent.trim()`), 'Toolpath', `[${tag}] the prepare tab is labelled Toolpath`);

  // a rectangle offset from the origin, in Design's view (the user draws where he looks): Recenter frames it, then a real wheel zooms Design
  await evalJs(`(() => {
    const st = window.__designController.state;
    [[10, -15], [40, -15], [40, 15], [10, 15]].forEach(([x, y], i) => st.joints.set('vsj' + i, { x, y, sketchId: 'sketch-1' }));
    for (let i = 0; i < 4; i++) st.shapes.push({ id: 'vss' + i, type: 'line', joints: ['vsj' + i, 'vsj' + ((i + 1) % 4)], sketchId: 'sketch-1' });
    st.saveState('rect');
  })()`);
  await evalJs(`document.getElementById('btn-recenter-view').click()`);
  await sleep(150);
  await wheel('design-canvas', -240);
  const d0 = await vbOf('design-canvas'), dv0 = await designView(), dp0 = await pageOf('design-canvas');
  console.log(`[${tag}] Design: ${JSON.stringify(dp0.map((q) => q.map(Math.round)))}`);

  // 1. Toolpath entered from Design: every point at the same page point as in Design
  await goStage(phone, 'prepare');
  await waitFor(`!!window.__prepareView`, 'Toolpath mounted');
  const p1 = await vbOf('prepare-canvas'), pp1 = await pageOf('prepare-canvas');
  console.log(`[${tag}] Toolpath from Design: ${JSON.stringify(pp1.map((q) => q.map(Math.round)))}`);
  samePage(dp0, pp1, `[${tag}] 1: Toolpath keeps Design's screen placement`);

  // 2. one way: a zoom in Toolpath moves Toolpath only
  await wheel('prepare-canvas', 400);
  const p2 = await vbOf('prepare-canvas');
  assert.ok(Math.abs(p2.w - p1.w) > 1, `[${tag}] 2: the wheel zoomed Toolpath: ${p1.w} -> ${p2.w}`);
  assert.deepStrictEqual(await designView(), dv0, `[${tag}] 2: Design's view object is untouched by Toolpath's zoom`);
  await goStage(phone, 'design');
  const d2 = await vbOf('design-canvas');
  for (const k of ['x', 'y', 'w', 'h']) near(d2[k], d0[k], 0.05, `[${tag}] 2: back on Design, its viewBox ${k} is as it was`);

  // 3. entered from Design again: follows Design (not Toolpath's last zoom)
  await goStage(phone, 'prepare');
  const p3 = await vbOf('prepare-canvas');
  samePage(dp0, await pageOf('prepare-canvas'), `[${tag}] 3: again from Design`);
  near(p3.w, p1.w, 0.05, `[${tag}] 3: again from Design: the width it had then (not Toolpath's last zoom, ${p2.w})`);

  // 4a. from Simulation: the fit, clear of the panels
  await goStage(phone, 'review');
  await goStage(phone, 'prepare');
  await framedClear(`[${tag}] 4a from Simulation`);
  assert.deepStrictEqual(await designView(), dv0, `[${tag}] 4a: the fit wrote Toolpath's view only`);

  // 4b. a page opened straight on Toolpath (the stored stage): the fit
  await flushAutosave();
  await evalJs(`localStorage.setItem('shaper-mode', 'prepare')`);
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000);
  await waitForApp('design-canvas');
  await waitFor(`!document.getElementById('view-prepare').hidden && !!window.__prepareView && document.querySelectorAll('#prepare-world-group .sk-edge').length >= 4`, `[${tag}] 4b: the page opens on Toolpath with the rectangle`);
  await sleep(300);
  await framedClear(`[${tag}] 4b opened on Toolpath`);
  await evalJs(`localStorage.setItem('shaper-mode', 'design')`);
}

// 4c. Fusion mode (no Design stage): an added selection is fitted clear of the panels
async function fusionPhase(tag) {
  await resetBufferLive(cdp, { port, host: 'shaper' });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `if (new URLSearchParams(location.search).get('host') === 'fusion') window.adsk = { fusionSendData() { return '{}'; } };` });
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html?host=fusion&analytics=off`, 15000);
  await waitFor(`!!window.fusionJavaScriptHandler && !!document.getElementById('btn-fusion-add-selection')`, 'the Fusion Toolpath bar');
  const line = (x1, y1, x2, y2) => ({ type: 'line', x1, y1, x2, y2 });
  const payload = { action: 'selection_data', version: 1, units: 'mm', coordSystem: { yAxis: 'up', frame: 'plane-2d' }, source: { kind: 'sketch', name: 'Sketch1' }, stock: { thicknessMm: null },
    regions: [{ id: 'reg_0', label: 'Profile 1', cutType: null, depthMm: null, outer: { closed: true, segments: [line(0, 0, 40, 0), line(40, 0, 40, 30), line(40, 30, 0, 30), line(0, 30, 0, 0)] }, holes: [] }],
    chains: [], warnings: [] };
  await evalJs(`window.fusionJavaScriptHandler.handle('selection_data', ${JSON.stringify(JSON.stringify(payload))})`);
  await waitFor(`/Added Sketch1/.test(document.getElementById('prepare-notice').textContent) && document.querySelectorAll('#prepare-world-group .sk-edge').length >= 4`, `[${tag}] the Fusion selection in Toolpath`);
  await sleep(300);
  await framedClear(`[${tag}] 4c Fusion mode`);
}

try {
  await syncPhase('desktop', false);
  await fusionPhase('desktop');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await syncPhase('phone', true);
  // the short viewport (a phone held sideways): Design's canvas beside its tool rail, Toolpath's under its operations rail
  await send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'landscapePrimary', angle: 90 } });
  await syncPhase('landscape', true);
  console.log('design-prepare-view-sync-live.test.js: ok');
} finally {
  await close();
}
