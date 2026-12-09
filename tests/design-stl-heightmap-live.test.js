// tests/design-stl-heightmap-live.test.js — STL heightmap under Design geometry in Shaper (draw stock around the STL, constrain to its outline).
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { blockRemote } from './helpers/block-remote.js';
import * as M from './helpers/stl-mesh.js';

const EVIDENCE_DIR = path.resolve('.evidence/design-stl-heightmap');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-dhm-'));
const DOME = path.join(tmp, 'dome.stl');
fs.writeFileSync(DOME, M.binaryStl(M.dome(30, 32, 96)));

const cdp = await launchBrowser({ tag: 'design-heightmap', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(0); }
const { port, send, once, ws, evalJs, waitFor, waitForApp, navigate, close } = cdp;
const net = await blockRemote(cdp);
const problems = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') problems.push('exception: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 400));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + JSON.stringify(m.params.args.map((a) => a.value ?? a.description)).slice(0, 400));
});

const press = async (x, y) => {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', clickCount: 0 });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(200);
};
const clickEl = async (sel) => {
  const p = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const hit = document.elementFromPoint(x, y);
    return { x, y, onTop: !!hit && (hit === e || e.contains(hit)) }; })()`);
  assert.ok(p && p.onTop, `${sel} is on screen and not covered: ${JSON.stringify(p)}`);
  await press(p.x, p.y);
};

try {
  await resetBufferLive(cdp);
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000);
  await waitForApp('design-canvas');
  await evalJs('delete window.showOpenFilePicker');
  await send('DOM.getDocument', { depth: 0 });
  await send('Page.setInterceptFileChooserDialog', { enabled: true });
  await clickEl('.sk-sidebar-btn');
  await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'drawer opens');
  await sleep(250);
  const chooser = once('Page.fileChooserOpened');
  await clickEl('[data-action="open-stl"]');
  const ch = await Promise.race([chooser, sleep(5000).then(() => null)]);
  assert.ok(ch, 'file chooser opened');
  await send('DOM.setFileInputFiles', { files: [DOME], backendNodeId: ch.backendNodeId });
  await waitFor(`!document.getElementById('view-prepare').hidden && /dome\\.stl: a relief, /.test(document.getElementById('prepare-notice').textContent)`, 'STL imported into Prepare', 60000);

  const prepImg = await evalJs(`(() => { const img = document.querySelector('#prepare-heightmap-group image.sk-heightmap');
    return img ? { x: img.getAttribute('x'), y: img.getAttribute('y'), width: img.getAttribute('width'), height: img.getAttribute('height') } : null; })()`);
  assert.ok(prepImg, 'Prepare shows the STL heightmap');

  // Switch to Design tab: the heightmap is rendered under #design-world-group with the same world bounds, alongside the snappable outline
  await clickEl('.sk-header-tab[data-tab="design"]');
  await waitFor(`!document.getElementById('design-view').hidden && !!document.querySelector('#design-heightmap-group image.sk-heightmap')`, 'Design shows the STL heightmap');
  await sleep(300);

  const designCheck = await evalJs(`(() => {
    const svg = document.getElementById('design-canvas');
    const children = [...svg.children].map((c) => c.id);
    const img = svg.querySelector('#design-heightmap-group image.sk-heightmap');
    const st = window.__designController.state;
    return {
      orderOk: children.indexOf('design-heightmap-group') >= 0 && children.indexOf('design-heightmap-group') < children.indexOf('design-world-group'),
      box: img ? { x: img.getAttribute('x'), y: img.getAttribute('y'), width: img.getAttribute('width'), height: img.getAttribute('height') } : null,
      pointerEvents: img ? img.getAttribute('pointer-events') : null,
      opacity: img ? getComputedStyle(img).opacity : null,
      hrefOk: !!(img && img.getAttribute('href') && img.getAttribute('href').startsWith('data:image/png;base64,')),
      shapes: st.shapes.length,
      joints: st.joints.size,
    };
  })()`);
  assert.strictEqual(designCheck.orderOk, true, '#design-heightmap-group renders under #design-world-group');
  assert.deepStrictEqual(designCheck.box, prepImg, 'Design heightmap matches Prepare world bounds');
  assert.strictEqual(designCheck.pointerEvents, 'none', 'heightmap does not intercept pointer events');
  assert.strictEqual(designCheck.opacity, '0.45', 'Design heightmap uses subtle cream-paper opacity');
  assert.strictEqual(designCheck.hrefOk, true, 'heightmap image is a valid PNG');
  assert.ok(designCheck.shapes > 0 && designCheck.joints > 0, 'STL outline geometry is present in Design to constrain to');

  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(EVIDENCE_DIR, 'design-heightmap.png'), Buffer.from(data, 'base64'));
  console.log('screenshot ' + path.join(EVIDENCE_DIR, 'design-heightmap.png'));

  // SketchStudio must not gain Shaper's design heightmap group
  await navigate(`http://127.0.0.1:${port}/apps/sketchstudio/index.html`, 15000);
  await waitForApp('svgCanvas');
  assert.strictEqual(await evalJs(`!!document.getElementById('design-heightmap-group')`), false, 'SketchStudio has no design-heightmap-group');

  assert.deepStrictEqual(problems, [], 'no console error / page exception');
  console.log('design-stl-heightmap-live: ok (' + net.blocked.length + ' non-local requests blocked)');
} finally {
  await close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
