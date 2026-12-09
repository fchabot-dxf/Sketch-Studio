// tests/design-prepare-view-sync-live.test.js — Design <-> Toolpath (prepare) view position & zoom stay aligned on desktop and phone, plus Toolpath tab label.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { blockRemote } from './helpers/block-remote.js';
import * as M from './helpers/stl-mesh.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-view-sync-'));
const DOME = path.join(tmp, 'dome.stl');
fs.writeFileSync(DOME, M.binaryStl(M.dome(24, 18, 36)));

const cdp = await launchBrowser({ tag: 'design-prepare-view-sync', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(0); }
const { port, send, evalJs, waitFor, waitForApp, navigate, close } = cdp;
await blockRemote(cdp);

async function runPhase(tag, phone) {
  await resetBufferLive(cdp, { port, host: 'shaper' });
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000);
  await waitForApp('design-canvas');
  const tabSel = '.sk-header-tab[data-tab="prepare"]';
  await waitFor(`document.querySelector('${tabSel}') && document.querySelector('#design-canvas') && window.__designController`, 'design ready');

  // Verify the stage tab is labelled Toolpath (id stays 'prepare')
  const stageLabel = await evalJs(`document.querySelector('${tabSel}').textContent.trim()`);
  assert.strictEqual(stageLabel, 'Toolpath', `[${tag}] prepare tab label is Toolpath`);

  // Draw a rectangle offset from origin, then zoom/pan Design view with real wheel input
  await evalJs(`(() => {
    const dc = window.__designController;
    const st = dc.state;
    const pts = [[10, -15], [40, -15], [40, 15], [10, 15]];
    pts.forEach(([x, y], i) => st.joints.set('vsj' + i, { x, y, sketchId: 'sketch-1' }));
    for (let i = 0; i < 4; i++) st.shapes.push({ id: 'vss' + i, type: 'line', joints: ['vsj' + i, 'vsj' + ((i + 1) % 4)], sketchId: 'sketch-1' });
    st.saveState('rect');
  })()`);
  const canvasMid = await evalJs(`(() => { const r = document.getElementById('design-canvas').getBoundingClientRect(); return { x: r.left + r.width * 0.65, y: r.top + r.height * 0.4 }; })()`);
  await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: canvasMid.x, y: canvasMid.y, deltaX: 0, deltaY: -240 });
  await sleep(150);
  await sleep(150);

  const designBox = await evalJs(`(() => {
    const svg = document.getElementById('design-canvas');
    const sr = svg.getBoundingClientRect();
    const vb = svg.viewBox.baseVal;
    return { sr: { x: sr.x, y: sr.y, w: sr.width, h: sr.height }, vb: { x: vb.x, y: vb.y, w: vb.width, h: vb.height } };
  })()`);

  // Switch to Toolpath (prepare) tab
  if (phone) {
    await evalJs(`document.querySelector('.sk-stage-switch').click()`);
    await waitFor(`document.querySelector('.sk-context-menu .sk-context-item[data-id="prepare"]')`, 'stage menu');
    await evalJs(`document.querySelector('.sk-context-menu .sk-context-item[data-id="prepare"]').click()`);
  } else {
    await evalJs(`document.querySelector('.sk-header-tab[data-tab="prepare"]').click()`);
  }
  await waitFor(`!document.getElementById('view-prepare').hidden && window.__prepareView`, 'prepare shown');
  await sleep(150);

  const prepBox = await evalJs(`(() => {
    const svg = document.getElementById('prepare-canvas');
    const sr = svg.getBoundingClientRect();
    const vb = svg.viewBox.baseVal;
    return { sr: { x: sr.x, y: sr.y, w: sr.width, h: sr.height }, vb: { x: vb.x, y: vb.y, w: vb.width, h: vb.height } };
  })()`);

  const dCx = designBox.vb.x + designBox.vb.w / 2;
  const dCy = designBox.vb.y + designBox.vb.h / 2;
  const pCx = prepBox.vb.x + prepBox.vb.w / 2;
  const pCy = prepBox.vb.y + prepBox.vb.h / 2;
  assert.ok(Math.abs(dCx - pCx) < 0.05, `[${tag}] view center X preserved: design=${dCx}, prepare=${pCx}`);
  assert.ok(Math.abs(dCy - pCy) < 0.05, `[${tag}] view center Y preserved: design=${dCy}, prepare=${pCy}`);
  assert.ok(Math.abs(designBox.vb.w - prepBox.vb.w) < 0.05, `[${tag}] view width preserved: design=${designBox.vb.w}, prepare=${prepBox.vb.w}`);
}

try {
  await runPhase('desktop', false);
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await runPhase('phone', true);
  console.log('design-prepare-view-sync-live.test.js: ok');
} finally {
  await close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
