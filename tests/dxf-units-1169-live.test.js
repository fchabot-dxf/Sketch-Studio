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

// TASK 1190: wait for CDP's own download completion (Browser.downloadWillBegin -> Browser.downloadProgress state='completed'),
// rather than polling fs.readdirSync and unlinking early (on Windows, unlinking before Chromium finishes post-rename
// finalization lets the file reappear in dlDir, so the phone phase's `before` set filters out its own download).
const begun = new Map();
let onDownload = null;
cdp.ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.method === 'Browser.downloadWillBegin') begun.set(m.params.guid, m.params.suggestedFilename);
  if (m.method === 'Browser.downloadProgress' && begun.has(m.params.guid) && (m.params.state === 'completed' || m.params.state === 'canceled')) {
    const name = begun.get(m.params.guid);
    begun.delete(m.params.guid);
    if (onDownload) onDownload({ state: m.params.state, name, filePath: m.params.filePath || path.join(dlDir, name) });
  }
});

async function takeDownload(act) {
  let early = null;
  onDownload = (info) => { early = info; };
  try {
    await act();
    const info = early || await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { onDownload = null; reject(new Error('timed out waiting for DXF download')); }, 8000);
      onDownload = (v) => { clearTimeout(timer); onDownload = null; resolve(v); };
    });
    if (info.state !== 'completed') throw new Error(`DXF download ${info.state}`);
    const data = fs.readFileSync(info.filePath, 'utf8');
    fs.unlinkSync(info.filePath);
    return { name: path.basename(info.filePath), text: data };
  } finally {
    onDownload = null;
  }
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
