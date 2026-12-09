// tests/export-form-1168-live.test.js — TASK 1168 (owner, phone: "Why is there an Export and a Download SVG option?" -> "Yes, one export"), in the REAL SketchStudio page
// (headless Edge), desktop 1280 x 800 and phone 390 x 844 touch:
//   - the drawer lists Export… and neither Download SVG nor Download DXF;
//   - the Export view's file name is the open design's name ("banc de lamitie", named through Save as); its other fields start as the defaults;
//   - the settings changed there (every field) and an export under a typed name: the download is that name + type; the view returns to Design;
//   - Export… again: every setting is as last used, the name is the design's again (the typed one was for that export only); exported under the remembered settings;
//   - a page reload keeps the settings (per device);
//   - the header's stage switch (the pill, shown on a phone) names the stage the user came from on the Export view (it was a blank pill).
// Downloads are caught in a temp folder (the file name and its first lines are read). EVIDENCE_DIR set: cropped screenshots.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchBrowser, sendRealKey, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';

const EVID = process.env.EVIDENCE_DIR ? path.resolve(process.env.EVIDENCE_DIR) : null;
if (EVID) fs.mkdirSync(EVID, { recursive: true });
const NAME = 'banc de lamitie';

await (async () => {
  const cdp = await launchBrowser({ tag: '1168', width: 1280, height: 800 });
  if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); return; }
  const { port, send, evalJs, waitFor, navigate, waitForApp } = cdp;
  const dl = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1168-dl-'));
  const problems = [];
  cdp.ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') problems.push('exception: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 400));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + JSON.stringify(m.params.args.map((a) => a.value ?? a.description)).slice(0, 400));
  });
  const t0 = Date.now();
  try {
    await send('Runtime.enable');
    await send('Page.enable');
    // a browser without the File System Access API: Save as downloads a project file, Export downloads its file (both caught)
    await send('Page.addScriptToEvaluateOnNewDocument', { source: 'delete window.showSaveFilePicker; delete window.showOpenFilePicker; delete window.showDirectoryPicker;' });
    await send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dl });
    const downloads = [];
    const begun = new Map();
    cdp.ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method === 'Page.downloadWillBegin') begun.set(m.params.guid, m.params.suggestedFilename);
      if (m.method === 'Page.downloadProgress' && m.params.state === 'completed' && begun.has(m.params.guid)) {
        const name = begun.get(m.params.guid); begun.delete(m.params.guid);
        downloads.push({ name, text: fs.readFileSync(path.join(dl, name), 'utf8') });
      }
    });
    const waitDownload = async (n, what) => { const end = Date.now() + 10000; while (downloads.length < n) { if (Date.now() > end) throw new Error('timed out waiting for the download: ' + what); await sleep(50); } return downloads[n - 1]; };

    let touch = false;
    const center = async (sel) => {
      const c = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const h = document.elementFromPoint(x, y); return { x, y, hit: !!h && (h === e || e.contains(h)) }; })()`);
      assert(c, sel + ' exists'); assert(c.hit, sel + ' is covered at its centre ' + JSON.stringify(c)); return c;
    };
    const click = async (x, y) => {
      if (touch) { await touchGestures(send, { id: 0 }).tap({ x, y }, 40); await sleep(300); return; }
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', clickCount: 0 }); await sleep(20);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 }); await sleep(20);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 }); await sleep(250);
    };
    const press = async (sel) => { const c = await center(sel); await click(c.x, c.y); };
    const typeText = async (text) => { for (const ch of text) await sendRealKey(send, ch, '', ch.toUpperCase().charCodeAt(0), 0, ch === ' ' ? ' ' : ch); };
    const shot = async (name, sel, pad = 12) => {
      if (!EVID) return;
      await sleep(150);
      const r = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; })()`);
      const vw = await evalJs('innerWidth'), vh = await evalJs('innerHeight');
      const x = Math.max(0, r.x - pad), y = Math.max(0, r.y - pad);
      const s = await send('Page.captureScreenshot', { format: 'png', clip: { x, y, width: Math.min(vw - x, r.w + 2 * pad), height: Math.min(vh - y, r.h + 2 * pad), scale: 2 } });
      fs.writeFileSync(path.join(EVID, name), Buffer.from(s.data, 'base64'));
    };
    const menuOpen = () => evalJs(`document.querySelector('.sk-sidebar').classList.contains('open')`);
    const openMenu = async () => {
      if (!(await menuOpen())) await press(touch ? '.sk-sidebar-chevron' : '.sk-sidebar-btn');
      await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'the menu opens'); await sleep(250);
    };
    const exportOpen = () => evalJs(`!document.getElementById('export-panel').classList.contains('hidden')`);
    const openExport = async () => { await openMenu(); await press('.sk-sidebar-item[data-action="export"]'); await waitFor(`!document.getElementById('export-panel').classList.contains('hidden')`, 'the Export view'); await sleep(250); };
    const form = () => evalJs(`(() => { const v = (id) => document.getElementById(id); return { name: v('export-filename').value, type: v('export-type').value, onlyLines: v('export-only-lines').checked, precision: v('export-precision').value,
      arcApprox: v('export-approx-arcs').checked, arcSeg: v('export-arc-segments').value, scale: v('export-scale').value, units: v('export-units').value, invertY: v('export-invert-y').checked, dxfVersion: v('export-dxf-version').value }; })()`);
    const setForm = (o) => evalJs(`(() => { const o = ${JSON.stringify(o)}; const v = (id) => document.getElementById(id); v('export-type').value = o.type; v('export-only-lines').checked = o.onlyLines; v('export-precision').value = o.precision;
      v('export-approx-arcs').checked = o.arcApprox; v('export-arc-segments').value = o.arcSeg; v('export-scale').value = o.scale; v('export-units').value = o.units; v('export-invert-y').checked = o.invertY; v('export-dxf-version').value = o.dxfVersion; })()`);
    const stageNames = () => evalJs(`({ pill: document.querySelector('.sk-stage-switch-name').textContent, tabs: [...document.querySelectorAll('.sk-header-tab')].map((b) => b.dataset.tab + (b.classList.contains('active') ? '*' : '')) })`);
    const items = () => evalJs(`[...document.querySelectorAll('.sk-sidebar-item[data-action]')].map((b) => b.dataset.action)`);
    const DEFAULTS = { type: 'svg', onlyLines: true, precision: '6', arcApprox: false, arcSeg: '32', scale: '1', units: 'design', invertY: false, dxfVersion: 'r12' };
    const CHANGED = { type: 'dxf', onlyLines: false, precision: '3', arcApprox: true, arcSeg: '16', scale: '25.4', units: 'mm', invertY: true, dxfVersion: 'r2000' };

    const phase = async (label, w, h, isTouch) => {
      touch = isTouch;
      await resetBufferLive(cdp);
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: isTouch ? 2 : 1, mobile: isTouch });
      await send('Emulation.setTouchEmulationEnabled', { enabled: isTouch, maxTouchPoints: isTouch ? 5 : 0 });
      await navigate(`http://127.0.0.1:${port}/apps/sketchstudio/index.html`, 12000);
      await waitForApp('svgCanvas'); await sleep(400);
      await evalJs(`localStorage.removeItem('sketch-studio-settings')`); // first use on this device
      await navigate(`http://127.0.0.1:${port}/apps/sketchstudio/index.html`, 12000);
      await waitForApp('svgCanvas'); await sleep(400);
      const n0 = downloads.length;

      // a line, then the design named by Save as
      await evalJs(`document.getElementById('tool-line').click()`); await sleep(120);
      const r = await evalJs(`(() => { const b = document.getElementById('svgCanvas').getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; })()`);
      await click(Math.round(r.x + r.w * 0.35), Math.round(r.y + r.h * 0.4)); await click(Math.round(r.x + r.w * 0.6), Math.round(r.y + r.h * 0.5));
      await sendRealKey(send, 'Escape', 'Escape', 27); await sleep(150);
      await openMenu(); await press('.sk-sidebar-item[data-action="save-as"]');
      await waitFor(`!!document.querySelector('.sk-fd[data-file-dialog="save"]')`, label + ': the Save as dialog');
      await evalJs(`(() => { const i = document.querySelector('.sk-fd input'); i.focus(); i.select(); })()`);
      await typeText(NAME); await sendRealKey(send, 'Enter', 'Enter', 13, 0, '\r');
      await waitDownload(n0 + 1, label + ': the Save as file');
      await waitFor(`!document.querySelector('.sk-fd')`, label + ': Save as closed'); await sleep(300);

      // the drawer: ONE export entry
      await openMenu();
      const ids = await items();
      console.log(label + ' drawer: ' + JSON.stringify(ids));
      assert.ok(ids.includes('export'), label + ': Export… is in the drawer');
      assert.ok(!ids.includes('download-svg') && !ids.includes('download-dxf'), label + ': no Download SVG / Download DXF in the drawer: ' + JSON.stringify(ids));
      assert.strictEqual(await evalJs(`[...document.querySelectorAll('.sk-sidebar-item')].filter((b) => /^Download/.test(b.textContent.trim())).length`), 0, label + ': no entry is labelled Download…');
      await shot(`${label}-drawer.png`, '.sk-sidebar');
      await press('.sk-sidebar-item[data-action="export"]');
      await waitFor(`!document.getElementById('export-panel').classList.contains('hidden')`, label + ': the Export view'); await sleep(300);

      // the Export view: the design's name, the defaults; the stage switch names the stage the user came from
      assert.deepStrictEqual(await form(), { name: NAME, ...DEFAULTS }, label + ': first use: the design\'s name, the defaults');
      const names = await stageNames();
      console.log(label + ' on the Export view: ' + JSON.stringify(names));
      assert.strictEqual(names.pill, 'Design', label + ': the stage switch names the stage the user came from, not blank');
      if (isTouch) {
        assert.strictEqual(await evalJs(`getComputedStyle(document.querySelector('.sk-stage-switch')).display !== 'none'`), true, label + ': the stage switch is shown on the phone');
        await shot(`${label}-export-pill.png`, '.sk-doctabs', 4);
      }
      await shot(`${label}-export-view.png`, '#export-panel', 0);

      // change every setting and the name, export: the download is the typed name, the chosen type
      await setForm(CHANGED);
      await evalJs(`document.getElementById('export-filename').value = 'typed once'`);
      await press('#btn-export-do');
      const f1 = await waitDownload(n0 + 2, label + ': the export');
      assert.strictEqual(f1.name, 'typed once.dxf', label + ': the file is the typed name with the chosen type');
      assert.ok(/^0\r\nSECTION/.test(f1.text), label + ': a DXF');
      await waitFor(`document.getElementById('export-panel').classList.contains('hidden')`, label + ': back to Design'); await sleep(300);

      // Export… again: the settings are as last used, the name is the design's
      await openExport();
      assert.deepStrictEqual(await form(), { name: NAME, ...CHANGED }, label + ': the last settings are restored, the name is the design\'s again');
      await shot(`${label}-export-restored.png`, '#export-panel', 0);
      await press('#btn-export-do');
      const f2 = await waitDownload(n0 + 3, label + ': the second export');
      assert.strictEqual(f2.name, NAME + '.dxf', label + ': exported under the remembered type and the design\'s name');
      await waitFor(`document.getElementById('export-panel').classList.contains('hidden')`, label + ': back to Design'); await sleep(300);

      // a reload: per device
      await navigate(`http://127.0.0.1:${port}/apps/sketchstudio/index.html`, 12000);
      await waitForApp('svgCanvas'); await sleep(600);
      await openExport();
      const after = await form();
      assert.deepStrictEqual({ ...after, name: undefined }, { ...CHANGED, name: undefined }, label + ': after a reload the settings are still the last ones');
      assert.strictEqual(after.name, NAME, label + ': and the name is the open design\'s');
      assert.strictEqual(await exportOpen(), true);
    };

    await phase('desktop', 1280, 800, false);
    await phase('phone', 390, 844, true);
    assert.deepStrictEqual(problems, [], 'no console error, no page exception');
    console.log(`export-form-1168-live: ok (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  } finally {
    fs.rmSync(dl, { recursive: true, force: true });
    await cdp.close();
  }
})();
