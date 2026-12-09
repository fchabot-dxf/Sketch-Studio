// tests/relief-contour-1138-live.test.js — TASK 1138 (owner 2026-12-06: the relief toolpaths "take forever" on the phone): a relief CONTOUR made from the part's HEIGHT
// MAP (#core/relief-contour.js) in the real page. The STL is BUILT IN THE TEST (tests/helpers/stl-mesh.js lofted: a 10 mm square plateau 1 mm high on a 40 mm square, its
// slope 1.9 degrees down to a 0.5 mm base: slopes, a flat top, walls), written to a temp file and opened through the drawer's Open 3D mesh (never the owner's files).
//  DESKTOP 1280 x 800 (mouse), then PHONE 390 x 844 (touch, the CPU slowed 4 x for the timing; resetBufferLive before each phase):
//   the plateau opened; its Roughing and its Contour added as the user does (Adaptive heights OFF, Leftover 0.05: the defaults; TASK 1172: it was on); the time from the Contour's OK to its
//   paths generated (in the background worker) logged; the file's Contour paths are ON LINE cuts at offset 0, the bit named (the bit-CENTRE line); the card note counts
//   its levels, passes and rings; the 3D Review built, screenshot (the Review carves the centre lines with the bit).
// No console error / page exception. Evidence: .evidence/1138/live-<device>-card.png, live-<device>-review.png.
import { cardNoteLive } from './op-row-1153-live.js'; // TASK 1153: the card's notes section is gone: its words are cut-plan.js's note functions'
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { blockRemote } from './helpers/block-remote.js';
import { REVIEW_BUILT } from './helpers/review-built.js';
import * as M from './helpers/stl-mesh.js';
import { addOnReliefLive } from './helpers/relief-op-1078-live.js';
import { openOpLive, okLive } from './helpers/prepare-open-live.js';

const EVIDENCE_DIR = path.resolve('.evidence/1138');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1138-'));
const DOME = path.join(tmp, 'plateau.stl');
fs.writeFileSync(DOME, M.binaryStl(M.lofted({ outer: [{ z: 1, pts: M.rect(15, 15, 25, 25) }, { z: 0.5, pts: M.rect(0, 0, 40, 40) }, { z: 0, pts: M.rect(0, 0, 40, 40) }] })));

const cdp = await launchBrowser({ tag: '1138-relief', width: 1280, height: 800 });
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
const op = (type) => evalJs(`import('/apps/shaper/src/operations-store.js').then((o) => { const x = o.storeOps().find((y) => y.type === ${JSON.stringify(type)}); return x && { id: x.id, settings: x.settings }; })`);
const card = async () => ({ ...(await evalJs(`(() => { const row = (n) => document.querySelector('#prepare-panel .cut-row[data-row="' + n + '"]');
  const st = (n) => { const r = row(n); return r ? { shown: r.style.display !== 'none' && !('offTab' in r.dataset), off: 'off' in r.dataset } : null; };
  return { heights: st('adaptiveHeights'), checked: !!document.querySelector('#prepare-panel .cut-adaptive-heights') && document.querySelector('#prepare-panel .cut-adaptive-heights').checked,
    leftover: st('leftover'), leftoverValue: document.querySelector('#prepare-panel .cut-leftover').value, step: st('stepDepth'),
    presets: [...document.querySelectorAll('#prepare-panel .cut-row[data-row="leftover"] .cut-preset')].map((b) => [b.textContent, b.classList.contains('is-active')]),
    label: document.querySelector('#prepare-panel .cut-row[data-row="adaptiveHeights"] [data-hint]').textContent }; })()`)), note: await cardNoteLive(t) }); /* TASK 1153: the card's notes section is gone: the note's words are read off cut-plan.js's note functions (tests/op-row-1153-live.js cardNoteLive) */

async function phase(dev) {
  await openStl(dev);
  await addOnReliefLive(t); // the user's Roughing (its bit picked on the card)
  const t0 = Date.now();
  await addOnReliefLive(t, 'contour'); // its Contour: OK, then its paths generated in the background
  await t.waitFor(`import('/apps/shaper/src/op-paths.js').then((m) => m.generatingCount() === 0)`, dev + ': the Contour generated', 240000);
  const ms = Date.now() - t0;
  const c0 = await op('contour');
  // TASK 1172 (owner ruling on 1a300f7b, every project): a new Contour has Adaptive heights OFF (it was on); its Leftover default stays 0.05 (its inner rings read it)
  assert.deepStrictEqual([c0.settings.adaptiveHeights, c0.settings.leftover], [false, 0.05], dev + ': the new Contour: Adaptive heights off (the default), Leftover 0.05');
  // the file: the Contour's paths are On line cuts at offset 0 (the bit centre's line), the bit still named
  const file = await evalJs(`Promise.all([import('/apps/shaper/src/export-payload.js'), import('/apps/shaper/src/cut-plan.js')]).then(([E, C]) => E.shaperSvgOf(window.__designController.state, C.planEntries({ ticked: true })).split('\\n').filter((l) => /shaper:cutType=/.test(l)).map((l) => [(/shaper:cutType="([^"]+)"/.exec(l) || [])[1], (/shaper:cutOffset="([^"]+)"/.exec(l) || [])[1], /shaper:toolDia=/.test(l)]))`);
  const online = file.filter((e) => e[0] === 'online');
  console.log(`${dev}: the Contour generated in ${ms} ms (from its OK); the file: ${file.length} paths, ${online.length} On line`);
  // (TASK 1154: 10 paths on this plateau: its Step depth the widest spacing, no rings on its gentle slope; 20+ before)
  // TASK 1172 (owner ruling on 1a300f7b: Adaptive heights off by default): its levels every Step depth (0.25 mm) on this 1 mm part: 4 paths, one per level (no height added
  // on the Minimum step's grid: that is Adaptive heights', tests/exact-relief-1124-live.test.js ticks it), no ring (no flat ground below the board's top)
  assert.ok(online.length >= 4 && online.every((e) => e[1] === '0mm' && e[2]), `${dev}: the Contour's ${online.length} paths are On line, offset 0, the bit named`);
  await openOpLive(t, c0.id);
  await clickEl('#prepare-panel .cut-tab[data-tab="passes"]'); // TASK 1172 (owner): Adaptive heights, the Step depth and the Ridge between passes are on the Passes tab (1153 had them on Tool)
  const k = await card();
  const nt = k.note.join(' '), lv = Number((/Contour: (\d+) levels/.exec(nt) || [])[1]);
  console.log(`${dev} contour note: ${JSON.stringify(k.note)}`);
  assert.ok(lv === 4 && /passes along the walls/.test(nt) && !/rings? over the flatter ground/.test(nt), `${dev}: the note counts ${lv} heights and the passes, no ring`); // (TASK 1154: heights on the Minimum step's grid: 9 on this 1 mm part with Adaptive heights on; TASK 1172: off by default: its 4 levels every 0.25 mm)
  await shot(`live-${dev}-card.png`, '#prepare-panel');
  await okLive(t);
  // the 3D Review
  await openStage('review');
  const t1 = Date.now();
  await waitFor(REVIEW_BUILT, dev + ': the Review built', 240000);
  console.log(`${dev} review: built in ${Date.now() - t1} ms`);
  await sleep(800);
  await shot(`live-${dev}-review.png`, '#review-canvas-host');
  await openStage('prepare');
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
  await send('Emulation.setCPUThrottlingRate', { rate: 4 }); // a phone's CPU (the timing logged)
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000); await waitForApp('design-canvas'); await sleep(800);
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('DOC_UNIT', 'mm'))`);
  await phase('phone');

  assert.deepStrictEqual(problems, [], 'no console error / page exception');
  console.log(`relief-contour-1138-live: ok (${net.blocked().length} non-local requests blocked)`);
} finally {
  await close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
