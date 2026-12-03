// tests/export-prepare-1113-live.test.js -- TASK 1113 (owner 2026-12-03: "export function should be in prepare directly, simulation tab is simulation"):
//   - PREPARE's header actions are the three export actions (Generate Shaper SVG, Sync to ShaperHub, Open ShaperHub); on a phone the drawer lists them under the stage buttons;
//     Generate works from Prepare (the exporter's file, byte for byte);
//   - the third stage reads "Simulation" (header tab, drawer button), never "Export"; its id stays 'review': a stored 'review' opens it;
//   - Simulation shows ONE export action, the same Generate Shaper SVG (and it downloads the same file).
// Desktop 1280 x 800 and phone 390 x 844 (touch); resetBufferLive before each phase. EVIDENCE_DIR set: screenshots (Prepare's header, the phone drawer on Prepare).
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { pressExportAction } from './helpers/export-actions.js';

const EVIDENCE_DIR = process.env.EVIDENCE_DIR || null;
const CASES = [
  { name: 'desktop-1280', w: 1280, h: 800, mobile: false },
  { name: 'phone-390', w: 390, h: 844, mobile: true },
];
const ACTIONS = ['btn-generate-svg', 'btn-sync-shaper', 'link-shaper-hub'];
const cdp = await launchBrowser({ tag: '1113', width: 1280, height: 800, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { port, send, evalJs, waitFor, navigate, waitForApp, close } = cdp;
const dlDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1113-dl-'));
let touchMode = false;
const finger = touchGestures(send, { id: 0 });
const centre = (sel) => evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const h = document.elementFromPoint(x, y); return { x, y, hit: !!h && (h === e || e.contains(h)) }; })()`);
const press = async (sel) => {
  const c = await centre(sel);
  assert.ok(c, sel + ' not found');
  assert.ok(c.hit, sel + ' is covered at its centre ' + JSON.stringify(c));
  if (touchMode) { await finger.tap(c, 40); await sleep(350); return; }
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c.x, y: c.y, button: 'none', clickCount: 0 });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: c.x, y: c.y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: c.x, y: c.y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(250);
};
const shown = (sel) => evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'; })()`);
const shot = async (name) => {
  if (!EVIDENCE_DIR) return;
  const s = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(EVIDENCE_DIR, name), Buffer.from(s.data, 'base64'));
};
const openStage = async (id) => {
  if (await shown(`.sk-header-tab[data-tab="${id}"]`)) await press(`.sk-header-tab[data-tab="${id}"]`);
  else { await press('.sk-sidebar-chevron'); await waitFor(`!!document.querySelector('.sk-sidebar.open')`, 'the drawer'); await press(`.sk-sidebar-stage[data-tab="${id}"]`); }
  await waitFor(`!document.getElementById('view-${id}').hidden`, 'the ' + id + ' stage');
  await sleep(300);
};
const downloaded = async (fn) => {
  for (const f of fs.readdirSync(dlDir)) fs.rmSync(path.join(dlDir, f));
  await fn();
  let file = null;
  for (let i = 0; i < 150 && !file; i++) { const f = fs.readdirSync(dlDir).find((n) => n.endsWith('.svg')); if (f) file = path.join(dlDir, f); else await sleep(100); }
  assert.ok(file, 'the export downloaded');
  return fs.readFileSync(file, 'utf8');
};
const expectedFile = () => evalJs(`import('/apps/shaper/src/export-payload.js').then((m) => m.exportWhenGenerated(window.__designController.state)).then((p) => p.svg)`);
const stageLabels = (c) => evalJs(`[...document.querySelectorAll(${c.mobile ? "'.sk-sidebar-stage'" : "'.sk-header-tab'"})].map((b) => b.textContent.trim())`);
// the visible actions of the stage group shown now (header on a desktop, the drawer on a phone, opened)
const shownActions = (c) => evalJs(`[...document.querySelectorAll(${c.mobile ? "'.sk-sidebar-stage-actions:not([hidden]) > *'" : "'.sk-header-stage-actions:not([hidden]) > *'"})].map((a) => a.dataset.action)`);
const seed = () => evalJs(`(async () => {
  const st = window.__designController.state;
  for (const k of [...st.joints.keys()]) st.joints.delete(k);
  st.shapes.length = 0; st.constraints.length = 0;
  const rect = (p, x, y, w, h) => { const n = [p+'a', p+'b', p+'c', p+'d']; [[0,0],[w,0],[w,h],[0,h]].forEach(([dx,dy], i) => st.joints.set(n[i], { x: x+dx, y: y+dy })); [0,1,2,3].forEach((i) => st.shapes.push({ id: p+'s'+i, type: 'line', joints: [n[i], n[(i+1)%4]] })); };
  rect('A', 0, 0, 40, 40); rect('B', 70, 0, 50, 60);
  const plan = await import('/tests/helpers/plan-v2.js');
  const { findLoops } = await import('#core/loop-finder.js');
  const { loopPolygon } = await import('#core/loop-geometry.js');
  const loops = findLoops(st).map((l) => ({ ...l, polygon: loopPolygon(l, st, new Map(st.shapes.map((sh) => [sh.id, sh]))) }));
  const minX = (l) => Math.min(...l.polygon.map((p) => p.x));
  const A = loops.find((l) => Math.abs(minX(l)) < 1e-6), B = loops.find((l) => Math.abs(minX(l) - 70) < 1e-6);
  plan.V2_PLAN.set(plan.keyOf('loop', A.id), { cutType: 'interior', cutDepth: 3, cutOffset: 0, toolDia: 3.175, bitId: 'test-bit' }); // TASK 1111: each record picked a bit (else it makes no toolpath)
  plan.V2_PLAN.set(plan.keyOf('loop', B.id), { cutType: 'pocket', cutDepth: 8, cutOffset: 0, toolDia: 6.35, bitId: 'test-bit' });
})()`);

try {
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dlDir });
  for (const c of CASES) {
    const D = c.name;
    touchMode = c.mobile;
    await send('Emulation.setTouchEmulationEnabled', { enabled: c.mobile, maxTouchPoints: c.mobile ? 5 : 0 });
    await send('Emulation.setDeviceMetricsOverride', { width: c.w, height: c.h, deviceScaleFactor: 1, mobile: c.mobile });
    const load = async (mode) => {
      await resetBufferLive(cdp);
      await evalJs(`localStorage.setItem('shaper-mode', ${JSON.stringify(mode)}); localStorage.setItem('shaper-review-view', '2d')`);
      await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 10000);
      await waitForApp('design-canvas');
      await waitFor('!!(window.__designController && window.__designController.state)', D + ': the design');
      await seed();
    };

    // 1. Prepare: the three export actions in the header (the drawer on a phone, under the stage buttons)
    await load('prepare');
    await waitFor(`!document.getElementById('view-prepare').hidden`, D + ': opens on Prepare');
    if (c.mobile) { await press('.sk-sidebar-chevron'); await waitFor(`!!document.querySelector('.sk-sidebar.open')`, D + ': the drawer'); await sleep(300); }
    await shot(`${D}-prepare-${c.mobile ? 'drawer' : 'header'}.png`);
    assert.deepStrictEqual(await shownActions(c), ACTIONS, D + ': Prepare shows the three export actions');
    if (c.mobile) { await finger.tap({ x: c.w - 12, y: Math.round(c.h / 2) }, 40); await sleep(350); await waitFor(`!document.querySelector('.sk-sidebar.open')`, D + ': the drawer closed'); }

    assert.strictEqual(await evalJs(`document.querySelectorAll('#btn-generate-svg').length`), 1, D + ': one element with the id btn-generate-svg');

    // 2. the third stage reads Simulation (never Export)
    assert.deepStrictEqual((await stageLabels(c)).filter((l) => /Simulation|Export/.test(l)), ['Simulation'], D + ': the third stage reads Simulation: ' + JSON.stringify(await stageLabels(c)));
    assert.ok(!(await stageLabels(c)).includes('Export'), D + ': no stage called Export');

    // 3. Generate works from Prepare: the exporter's file, byte for byte
    const file = await downloaded(() => pressExportAction(cdp, press, 'btn-generate-svg'));
    assert.strictEqual(file, await expectedFile(), D + ': Generate from Prepare wrote the exporter\'s file');
    assert.ok(/<svg/.test(file) && /shaper:cutType/.test(file), D + ': a Shaper SVG');

    // 4. Simulation: ONE export action, the same Generate; it downloads the same file
    await openStage('review');
    if (c.mobile) { await press('.sk-sidebar-chevron'); await waitFor(`!!document.querySelector('.sk-sidebar.open')`, D + ': the drawer'); await sleep(300); }
    assert.deepStrictEqual(await shownActions(c), ['btn-generate-svg'], D + ': Simulation shows Generate Shaper SVG only');
    if (c.mobile) { await finger.tap({ x: c.w - 12, y: Math.round(c.h / 2) }, 40); await sleep(350); await waitFor(`!document.querySelector('.sk-sidebar.open')`, D + ': the drawer closed'); }
    assert.strictEqual(await downloaded(() => pressExportAction(cdp, press, 'btn-generate-svg')), file, D + ': Generate from Simulation wrote the same file');

    // 5. a stored 'review' opens Simulation
    await load('review');
    await waitFor(`!document.getElementById('view-review').hidden`, D + ': a stored review opens the third stage');
    if (c.mobile) { await press('.sk-sidebar-chevron'); await waitFor(`!!document.querySelector('.sk-sidebar.open')`, D + ': the drawer'); await sleep(300); }
    const active = await evalJs(`(document.querySelector(${c.mobile ? "'.sk-sidebar-stage.active'" : "'.sk-header-tab.active'"}) || {}).textContent`);
    assert.strictEqual(active && active.trim(), 'Simulation', D + ': it is the Simulation stage');
    console.log(D + ': ok');
  }
  await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  console.log('export-prepare-1113-live: ok');
} finally {
  fs.rmSync(dlDir, { recursive: true, force: true });
  await close();
}
