// tests/dxf-units-1169-live.test.js — TASK 1169: live SketchStudio test (desktop + phone 390x844)
// Exports an inch design (72 in arc + 18 in line) through the Export view and verifies the downloaded DXF writes inch coordinates.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { installFakeDriveSession } from './helpers/fake-drive-session.js';
import { blockRemote } from './helpers/block-remote.js';
import { basePer } from '../packages/core/units.js';

const IN_MM = basePer('in');
const DOC = {
  version: 1,
  geometry: {
    joints: [
      ['c', { x: 0, y: 0, fixed: true }],
      ['a', { x: 72 * IN_MM, y: 0 }],
      ['b', { x: 0, y: -72 * IN_MM }],
      ['p0', { x: 0, y: 0 }],
      ['p1', { x: 18 * IN_MM, y: 0 }],
    ],
    shapes: [
      { id: 'arc1', type: 'arc', subType: 'CENTER', joints: ['c', 'a', 'b'], sweep: false },
      { id: 'line1', type: 'line', joints: ['p0', 'p1'] },
    ],
    constraints: [],
  },
  hosts: {},
};

const dlDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1169-dl-'));
const cdp = await launchBrowser({ tag: '1169-dxf-units', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }

const { port, send, evalJs, waitFor, navigate, close } = cdp;
await blockRemote(cdp);
await installFakeDriveSession(cdp, { signedIn: true });
await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dlDir, eventsEnabled: true });

async function takeDownload(act) {
  const before = new Set(fs.readdirSync(dlDir));
  await act();
  const t0 = Date.now();
  while (Date.now() - t0 < 8000) {
    const now = fs.readdirSync(dlDir).filter((n) => !before.has(n) && !n.endsWith('.crdownload') && !n.endsWith('.tmp'));
    if (now.length) {
      const p = path.join(dlDir, now[0]);
      const data = fs.readFileSync(p, 'utf8');
      if (data.length > 0) { fs.unlinkSync(p); return { name: now[0], text: data }; }
    }
    await sleep(60);
  }
  throw new Error('timed out waiting for DXF download');
}

async function runPhase(tag, metrics) {
  await send('Emulation.setDeviceMetricsOverride', metrics);
  await resetBufferLive(cdp);
  await navigate(`http://127.0.0.1:${port}/apps/sketchstudio/index.html`, 10000);
  await waitFor(`document.getElementById('svgCanvas').dataset.docReady === '1'`, `${tag}: ready`);
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('DOC_UNIT', 'in', { persist: false }))`);
  await evalJs(`import('/packages/ui/project-store.js').then(async (m) => { const s = m.getProjectStore(); const d = await s.newDesign('Inch Part', { app: 'sketchstudio' }); await s.save(${JSON.stringify(DOC)}, { app: 'sketchstudio', id: d.id }); })`);
  await navigate(`http://127.0.0.1:${port}/apps/sketchstudio/index.html`, 10000);
  await waitFor(`document.getElementById('svgCanvas').dataset.docReady === '1'`, `${tag}: reloaded`);
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('DOC_UNIT', 'in', { persist: false }))`);

  // Open Export… from the drawer
  await evalJs(`[...document.querySelectorAll('.sk-sidebar-btn, .sk-sidebar-chevron')].find((e) => e.offsetParent !== null).click()`);
  await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, `${tag}: drawer open`);
  await sleep(350);
  await evalJs(`document.querySelector('.sk-sidebar [data-action="export"]').click()`);
  await waitFor(`!document.getElementById('export-panel').hidden`, `${tag}: export panel open`);

  const defaults = await evalJs(`({ units: document.getElementById('export-units').value, ver: document.getElementById('export-dxf-version').value, scale: document.getElementById('export-scale').value })`);
  assert.deepStrictEqual(defaults, { units: 'design', ver: 'r12', scale: '1' }, `${tag}: defaults: ${JSON.stringify(defaults)}`);

  await evalJs(`document.getElementById('export-type').value = 'dxf';`);
  const dl = await takeDownload(() => evalJs(`document.getElementById('btn-export-do').click()`));
  assert.strictEqual(dl.name, 'Inch Part.dxf', `${tag}: file name`);
  assert.ok(dl.text.includes('72.000000') && dl.text.includes('18.000000'), `${tag}: DXF coordinates in inches (72 and 18)`);
  assert.ok(!dl.text.includes('1828.800000'), `${tag}: DXF does not write mm 1828.8 for an inch design`);
  console.log(`${tag}: ok (${dl.name}, ${dl.text.length} bytes)`);
}

try {
  await runPhase('desktop', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await runPhase('phone', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  console.log('dxf-units-1169-live: ok');
} finally {
  await close();
  fs.rmSync(dlDir, { recursive: true, force: true });
}
process.exit(0);
