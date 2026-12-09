// tests/stock-rest-rows-1154-live.test.js — TASK 1154: the NEW ROWS of a relief Roughing's and Contour's cards in the real Shaper page, desktop 1280 x 800 (mouse) then phone
// 390 x 844 (touch; resetBufferLive before each phase). The STL is BUILT IN THE TEST (task 1138's plateau, never the owner's files), opened through the drawer's Open 3D mesh:
//  * the Roughing's Passes tab (TASK 1172: was its Tool tab): Step depth, Stock to leave: sides, Stock to leave: floor its first three rows (no Offset, Finish allowance or Floor allowance row in any tab); typed
//    0.4 / 0.3 and OK: its settings hold them and its paths generate;
//  * the Contour's Passes tab (TASK 1172: was its Tool tab; Adaptive heights OFF by default, the test ticks it): Adaptive heights on: the Step depth live, the Minimum step row
//    (calculated: its tag) and the Ridge between passes; Adaptive heights off: no Minimum step row, the Ridge live (TASK 1172: was greyed); its Passes tab: Only cut what is left (off: the Ignore stock less than row greyed); ticked: the Ignore row live (calculated), OK:
//    its paths generate, its record handed the Roughing above it;
//  * phone: the rows reachable, no sideways scroll. No console error / page exception. Evidence: .evidence/1154/live-<device>-{rough,contour,passes}.png.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { blockRemote } from './helpers/block-remote.js';
import * as M from './helpers/stl-mesh.js';
import { addOnReliefLive } from './helpers/relief-op-1078-live.js';
import { openOpLive, okLive } from './helpers/prepare-open-live.js';
import { assertPassesFirst } from './passes-first-1172.js';

const EVIDENCE_DIR = path.resolve('.evidence/1154');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1154-'));
const DOME = path.join(tmp, 'plateau.stl');
fs.writeFileSync(DOME, M.binaryStl(M.lofted({ outer: [{ z: 1, pts: M.rect(15, 15, 25, 25) }, { z: 0.5, pts: M.rect(0, 0, 40, 40) }, { z: 0, pts: M.rect(0, 0, 40, 40) }] })));

const cdp = await launchBrowser({ tag: '1154-rows', width: 1280, height: 800 });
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
  if (touch) { await touchGestures(send, { id: 0 }).tap({ x, y }, 40); await sleep(350); return; }
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', clickCount: 0 });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(200);
};
const clickEl = async (sel) => {
  const p = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const hit = document.elementFromPoint(x, y);
    return { x, y, w: Math.round(r.width), h: Math.round(r.height), onTop: !!hit && (hit === e || e.contains(hit)), hit: hit ? hit.tagName + '.' + hit.className : null }; })()`);
  assert.ok(p && p.onTop, `${sel} is on screen and not covered: ${JSON.stringify(p)}`);
  await press(p.x, p.y);
  return p;
};
const t = { evalJs, waitFor, clickEl };
const shot = async (name, sel) => {
  const clip = await evalJs(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();
    return { x: Math.max(0, r.left), y: Math.max(0, r.top), width: Math.min(r.width, innerWidth - Math.max(0, r.left)), height: Math.min(r.height, innerHeight - Math.max(0, r.top)), scale: 1 }; })()`);
  const { data } = await send('Page.captureScreenshot', { format: 'png', clip, captureBeyondViewport: true });
  fs.writeFileSync(path.join(EVIDENCE_DIR, name), Buffer.from(data, 'base64'));
  console.log('screenshot ' + path.join(EVIDENCE_DIR, name));
};
const openStage = async (id) => {
  if (touch) { await clickEl('.sk-sidebar-chevron'); await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'the drawer opens'); await sleep(300); await clickEl(`.sk-sidebar-stage[data-tab="${id}"]`); }
  else await clickEl(`.sk-header-tab[data-tab="${id}"]`);
  await waitFor(`!document.getElementById('view-${id}').hidden`, `the ${id} stage`);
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
  await waitFor(`!document.getElementById('view-prepare').hidden && /plateau\\.stl: a relief, /.test(document.getElementById('prepare-notice').textContent)`, what + ': the import notice', 30000);
  await sleep(500);
};
const op = (type) => evalJs(`import('/apps/shaper/src/operations-store.js').then((o) => { const x = o.storeOps().filter((y) => y.type === ${JSON.stringify(type)}).pop(); return x && { id: x.id, settings: x.settings }; })`);
const rows = () => evalJs(`[...document.querySelectorAll('#prepare-panel .cut-rows > .cut-row')].filter((r) => r.style.display !== 'none' && !('offTab' in r.dataset)).map((r) => [r.dataset.row || r.dataset.param, 'off' in r.dataset ? 'greyed' : 'live'])`);
const label = (n) => evalJs(`(document.querySelector('#prepare-panel .cut-row[data-row="${n}"] [data-hint]') || {}).textContent || null`);
const type = (sel, v) => evalJs(`(() => { const i = document.querySelector(${JSON.stringify('#prepare-panel ' + sel)}); i.value = ${JSON.stringify(v)}; i.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
const tab = async (id) => { await clickEl(`#prepare-panel .cut-tab[data-tab="${id}"]`); await sleep(250); };
const noSideScroll = () => evalJs(`document.documentElement.scrollWidth <= innerWidth + 1 && document.querySelector('#prepare-panel').scrollWidth <= document.querySelector('#prepare-panel').clientWidth + 1`);

async function phase(dev) {
  await openStl(dev);
  await addOnReliefLive(t); // the user's Roughing (its bit picked on the card)
  await addOnReliefLive(t, 'contour'); // its Contour
  // the Roughing's Passes tab (TASK 1172, owner ruling: Step depth and Stock to leave are on Passes, its first three rows: Step depth, Stock to leave: sides, floor;
  // 1153 / 1154 had them on the Tool tab, under the Tool row)
  const r0 = await op('roughing');
  await openOpLive(t, r0.id);
  await tab('passes');
  const rr = await rows();
  console.log(`${dev} roughing passes rows: ${JSON.stringify(rr)}`);
  await assertPassesFirst(evalJs, dev + ': the Roughing');
  assert.deepStrictEqual([await label('stockSides'), await label('stockFloor')], ['Stock to leave: sides', 'Stock to leave: floor'], dev + ': their names');
  for (const tb of ['tool', 'geometry', 'heights', 'passes']) { if (await evalJs(`!!document.querySelector('#prepare-panel .cut-tab[data-tab="${tb}"]:not([hidden])')`)) { await tab(tb); const x = (await rows()).map((r) => r[0]); assert.ok(!x.some((n) => ['cutOffset', 'finishAllowance', 'floorAllowance'].includes(n)), `${dev}: no Offset / Finish / Floor allowance row on ${tb}: ${x}`); } }
  await tab('passes');
  await type('.cut-stock-sides', '0.4'); await type('.cut-stock-floor', '0.3');
  await shot(`live-${dev}-rough.png`, '#prepare-panel');
  assert.ok(await noSideScroll(), dev + ': no sideways scroll (the Roughing card)');
  await okLive(t);
  const r1 = await op('roughing');
  assert.deepStrictEqual([r1.settings.stockSides, r1.settings.stockFloor], [0.4, 0.3], dev + ': the Roughing holds its Stock to leave');
  // the Contour's Passes tab (TASK 1172: its Step depth and Stock to leave first; the Adaptive heights rows below them)
  const c0 = await op('contour');
  await openOpLive(t, c0.id);
  await tab('passes');
  await assertPassesFirst(evalJs, dev + ': the Contour');
  // TASK 1172 (owner ruling on 1a300f7b, for every project): a Contour's Adaptive heights is OFF by default: the card opens with it off (no Minimum step row; the Ridge
  // between passes live: 1a300f7b's inner rings always read it); this test checks the ON rows too, so it ticks the box itself
  const def = Object.fromEntries(await rows());
  assert.deepStrictEqual([await evalJs(`document.querySelector('#prepare-panel .cut-adaptive-heights').checked`), def.minimumStep, def.leftover, def.stepDepth], [false, undefined, 'live', 'live'], dev + ': a new Contour: Adaptive heights off (the default), no Minimum step row, the Ridge between passes and the Step depth live');
  await clickEl('#prepare-panel .cut-row[data-row="adaptiveHeights"] .cut-check'); await sleep(300);
  const on = Object.fromEntries(await rows());
  console.log(`${dev} contour passes rows (Adaptive on): ${JSON.stringify(on)}`);
  assert.deepStrictEqual([on.adaptiveHeights, on.stepDepth, on.minimumStep, on.leftover], ['live', 'live', 'live', 'live'], dev + ': Adaptive heights on: Step depth live, Minimum step and Ridge between passes rows');
  assert.strictEqual(await evalJs(`document.querySelector('#prepare-panel .cut-row[data-row="minimumStep"] .cut-calc-tag').hidden`), false, dev + ': the Minimum step calculated (its tag)');
  await shot(`live-${dev}-contour.png`, '#prepare-panel');
  await clickEl('#prepare-panel .cut-row[data-row="adaptiveHeights"] .cut-check'); await sleep(300);
  const off = Object.fromEntries(await rows());
  assert.deepStrictEqual([off.minimumStep, off.leftover, off.stepDepth], [undefined, 'live', 'live'], dev + ': Adaptive heights off: no Minimum step row, the Ridge between passes live (TASK 1172: 1a300f7b, the inner rings read it with Adaptive off too; it was greyed), the Step depth live');
  await clickEl('#prepare-panel .cut-row[data-row="adaptiveHeights"] .cut-check'); await sleep(300);
  // its Passes tab: rest machining
  const p0 = Object.fromEntries(await rows());
  assert.deepStrictEqual([p0.restMachining, p0.restIgnore, await label('restMachining'), await label('restIgnore')], ['live', 'greyed', 'Only cut what is left', 'Ignore stock less than'], dev + ': the Passes tab: Only cut what is left (off), its Ignore row greyed');
  await clickEl('#prepare-panel .cut-row[data-row="restMachining"] .cut-check'); await sleep(300);
  const p1 = Object.fromEntries(await rows());
  assert.deepStrictEqual([p1.restIgnore, await evalJs(`document.querySelector('#prepare-panel .cut-row[data-row="restIgnore"] .cut-calc-tag').hidden`)], ['live', false], dev + ': ticked: the Ignore row live, calculated');
  await shot(`live-${dev}-passes.png`, '#prepare-panel');
  assert.ok(await noSideScroll(), dev + ': no sideways scroll (the Contour card)');
  await okLive(t);
  const c1 = await op('contour');
  assert.strictEqual(c1.settings.restMachining, true, dev + ': the Contour holds Only cut what is left');
  const handed = await evalJs(`import('/apps/shaper/src/cut-plan.js').then((C) => { const e = C.planEntries().find((x) => x.opId === ${JSON.stringify(c1.id)}); return e && Array.isArray(e.rec.restFrom) ? e.rec.restFrom.map((r) => r.cutType) : null; })`);
  assert.deepStrictEqual(handed, ['roughing'], dev + ': its record is handed the Roughing above it');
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
  console.log(`stock-rest-rows-1154-live: ok (${net.blocked().length} non-local requests blocked)`);
} finally {
  await close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
