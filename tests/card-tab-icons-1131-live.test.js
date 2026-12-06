// tests/card-tab-icons-1131-live.test.js — TASK 1131 (owner 2026-12-06: "I think support should be its own tab"; "Tabs should have icons instead of labels, look in ddcs, I
// have them"): the operation card's tab bar in the real page. The STL is BUILT IN THE TEST (tests/helpers/stl-mesh.js: a dome), opened through the drawer's Open 3D mesh.
//  DESKTOP 1280 x 800 (mouse), then PHONE 390 x 844 (touch; resetBufferLive first): the dome's Roughing opened (its list row's Edit): the bar offers Tool | Geometry |
//  Supports | Heights | Passes, ICONS ONLY: each tab one icon (an <svg>), no visible text, its name its aria-label; every tab the SAME width (within 1 px); the bar does
//  not scroll sideways (its content fits); a phone: each tab 44 px tall; each tab pressed is the one shown (aria-selected) and the Supports tab shows the Supports rows;
//  Supports in their own file stays on Passes. Screenshots of the bar (zoomed) and of the card on the Supports tab, per device, with their md5.
// No console error / page exception. Evidence: .evidence/1131/tabs-<device>-bar.png, tabs-<device>-supports.png.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { blockRemote } from './helpers/block-remote.js';
import * as M from './helpers/stl-mesh.js';
import { addOnReliefLive } from './helpers/relief-op-1078-live.js';
import { openOpLive, okLive } from './helpers/prepare-open-live.js';

const EVIDENCE_DIR = path.resolve('.evidence/1131');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1131-tabs-'));
const DOME = path.join(tmp, 'dome.stl');
fs.writeFileSync(DOME, M.binaryStl(M.dome(30, 16, 48)));

const cdp = await launchBrowser({ tag: '1131-tab-icons', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(0); }
const { port, send, once, ws, evalJs, waitFor, waitForApp, navigate, close } = cdp;
const net = await blockRemote(cdp);
const problems = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') problems.push('exception: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 400));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + JSON.stringify(m.params.args.map((a) => a.value ?? a.description)).slice(0, 400));
});

let touch = false;
const press = async (x, y) => {
  if (touch) { await touchGestures(send, { id: 0 }).tap({ x, y }, 40); await sleep(300); return; }
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', clickCount: 0 });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(200);
};
const clickEl = async (sel) => {
  const p = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const hit = document.elementFromPoint(x, y);
    return { x, y, onTop: !!hit && (hit === e || e.contains(hit)), hit: hit ? hit.tagName + '.' + hit.getAttribute('class') : null }; })()`);
  assert.ok(p && p.onTop, `${sel} is on screen and not covered: ${JSON.stringify(p)}`);
  await press(p.x, p.y);
};
const t = { evalJs, waitFor, clickEl };
const shot = async (name, sel, scale) => {
  const clip = await evalJs(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();
    return { x: Math.max(0, r.left - 4), y: Math.max(0, r.top - 4), width: Math.min(r.width + 8, innerWidth), height: Math.min(r.height + 8, innerHeight), scale: ${scale} }; })()`);
  const { data } = await send('Page.captureScreenshot', { format: 'png', clip, captureBeyondViewport: true });
  const buf = Buffer.from(data, 'base64');
  fs.writeFileSync(path.join(EVIDENCE_DIR, name), buf);
  console.log(`screenshot ${path.join(EVIDENCE_DIR, name)} md5 ${crypto.createHash('md5').update(buf).digest('hex')}`);
};
const openStl = async (what) => {
  await evalJs('delete window.showOpenFilePicker');
  await send('DOM.getDocument', { depth: 0 });
  await send('Page.setInterceptFileChooserDialog', { enabled: true });
  await clickEl(touch ? '.sk-sidebar-chevron' : '.sk-sidebar-btn');
  await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, what + ': the drawer opens'); await sleep(300);
  const chooser = once('Page.fileChooserOpened');
  await clickEl('[data-action="open-stl"]');
  const ch = await Promise.race([chooser, sleep(5000).then(() => null)]);
  assert.ok(ch, what + ': the file chooser opened');
  await send('DOM.setFileInputFiles', { files: [DOME], backendNodeId: ch.backendNodeId });
  await waitFor(`!document.getElementById('view-prepare').hidden && /dome\\.stl: a relief, /.test(document.getElementById('prepare-notice').textContent)`, what + ': the import notice', 30000);
  await sleep(500);
};
// the bar as laid out: each shown tab's id, name (aria-label), visible text, icons, box; the bar's own widths
const bar = () => evalJs(`(() => { const b = document.querySelector('#prepare-panel .cut-tabs'), r = b.getBoundingClientRect();
  return { hidden: b.hidden, w: r.width, scrollW: b.scrollWidth, clientW: b.clientWidth,
    tabs: [...b.querySelectorAll('.cut-tab')].filter((x) => !x.hidden).map((x) => { const q = x.getBoundingClientRect(), s = x.querySelector('svg');
      return { id: x.dataset.tab, name: x.getAttribute('aria-label'), text: x.innerText.trim(), svgs: x.querySelectorAll('svg').length, w: Math.round(q.width * 100) / 100, h: Math.round(q.height * 100) / 100,
        icon: s ? Math.round(s.getBoundingClientRect().width) : 0, selected: x.getAttribute('aria-selected') }; }) }; })()`);
const rowsShown = () => evalJs(`[...document.querySelectorAll('#prepare-panel .cut-rows > .cut-row')].filter((r) => r.style.display !== 'none' && !('offTab' in r.dataset)).map((r) => r.dataset.row || r.dataset.param)`);

async function phase(dev) {
  await openStl(dev);
  await addOnReliefLive(t);
  const roughId = await evalJs(`import('/apps/shaper/src/operations-store.js').then((o) => o.storeOps().find((x) => x.type === 'roughing').id)`);
  await openOpLive(t, roughId);
  const b = await bar();
  console.log(`${dev} bar: ${b.w} px wide (content ${b.scrollW} / ${b.clientW}); tabs ${JSON.stringify(b.tabs.map((x) => [x.id, x.name, x.w, x.h, x.icon]))}`);
  assert.deepStrictEqual(b.tabs.map((x) => [x.id, x.name]), [['tool', 'Tool'], ['geometry', 'Geometry'], ['supports', 'Supports'], ['heights', 'Heights'], ['passes', 'Passes']], dev + ': the five tabs, each one\'s name its aria-label');
  assert.ok(b.tabs.every((x) => x.svgs === 1 && x.text === '' && x.icon >= 18), dev + ': icons only (one svg each, no visible text): ' + JSON.stringify(b.tabs.map((x) => [x.id, x.svgs, x.text, x.icon])));
  const ws = b.tabs.map((x) => x.w);
  assert.ok(Math.max(...ws) - Math.min(...ws) <= 1, dev + ': every tab the same width: ' + ws);
  assert.ok(b.scrollW <= b.clientW + 1, dev + `: nothing scrolls sideways (${b.scrollW} <= ${b.clientW})`);
  if (touch) assert.ok(b.tabs.every((x) => x.h >= 44), dev + ': 44 px tall tabs: ' + b.tabs.map((x) => x.h));
  for (const id of ['geometry', 'supports', 'heights', 'passes', 'tool']) {
    await clickEl(`#prepare-panel .cut-tab[data-tab="${id}"]`);
    const now = await bar();
    assert.deepStrictEqual(now.tabs.filter((x) => x.selected === 'true').map((x) => x.id), [id], `${dev}: the ${id} tab pressed is the one shown`);
  }
  await clickEl('#prepare-panel .cut-tab[data-tab="supports"]');
  const rows = await rowsShown();
  assert.deepStrictEqual(rows, ['supports', 'columnDia', 'ribWidth', 'supportDir', 'supportSpacingX', 'supportSpacingY', 'supportX', 'supportY', 'supportBy', 'supportsReset'], dev + ': the Supports tab shows the Supports rows: ' + rows);
  await shot(`tabs-${dev}-bar.png`, '#prepare-panel .cut-tabs', 3);
  await shot(`tabs-${dev}-supports.png`, '#prepare-panel .cut-card', touch ? 2 : 1.5);
  await clickEl('#prepare-panel .cut-tab[data-tab="passes"]');
  assert.ok((await rowsShown()).includes('supportFile'), dev + ': Supports in their own file stays on Passes');
  await clickEl('#prepare-panel .cut-tab[data-tab="geometry"]');
  assert.ok(!(await rowsShown()).some((r) => /^support|^column|^rib/.test(r)), dev + ': no supports row on Geometry');
  await okLive(t);
}

try {
  await resetBufferLive(cdp);
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000); await waitForApp('design-canvas'); await sleep(600);
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('DOC_UNIT', 'mm'))`);
  await phase('desktop');

  await resetBufferLive(cdp);
  touch = true;
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000); await waitForApp('design-canvas'); await sleep(800);
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('DOC_UNIT', 'mm'))`);
  await phase('phone');

  assert.deepStrictEqual(problems, [], 'no console error / page exception');
  console.log(`card-tab-icons-1131-live: ok (${net.blocked().length} non-local requests blocked)`);
} finally {
  await close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
