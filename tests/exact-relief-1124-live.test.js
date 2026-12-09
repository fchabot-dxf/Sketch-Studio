// tests/exact-relief-1124-live.test.js — TASK 1124 (owner 2026-12-06: "I want an exact model"; "It could be an adaptive height checkbox?"): a relief Contour's ADAPTIVE HEIGHTS
// and its LEFTOVER in the real page. The STL is BUILT IN THE TEST (tests/helpers/stl-mesh.js lofted: a 10 mm square plateau 1 mm high on a 40 mm square, its slope
// 1.9 degrees down to a 0.5 mm base: ground flatter than the bit's passes follow, so its bands get fill rings), written to a temp file and opened through the drawer's
// Open 3D mesh (never the owner's files).
//  DESKTOP 1280 x 800 (mouse), then PHONE 390 x 844 (touch; resetBufferLive before each phase):
//   the plateau opened; its Roughing added as the user does (its bit picked on the card: the relief's step 0.5 mm, not the bit's diameter); its Contour added: the card's
//   Passes tab shows Adaptive heights OFF (TASK 1172, owner ruling: the default for every project; it was ON) with the Leftover 0.05 mm (Fine); the test ticks it ON
//   (the Step depth live); Medium pressed: Leftover 0.1; OK: its paths (more passes than its levels); Adaptive heights pressed OFF: the Step depth and the Leftover live
//   (TASK 1172: the Leftover was greyed); ON again; the 3D Review built (its grid at the
//   declared 0.2 mm cell), screenshot, and the time between frames while the view turns (desktop / phone, logged).
// No console error / page exception. Evidence: .evidence/1124/live-<device>-card.png, live-<device>-review.png.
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

const EVIDENCE_DIR = path.resolve('.evidence/1124');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1124-'));
const DOME = path.join(tmp, 'plateau.stl');
fs.writeFileSync(DOME, M.binaryStl(M.lofted({ outer: [{ z: 1, pts: M.rect(15, 15, 25, 25) }, { z: 0.5, pts: M.rect(0, 0, 40, 40) }, { z: 0, pts: M.rect(0, 0, 40, 40) }] })));

const cdp = await launchBrowser({ tag: '1124-exact', width: 1280, height: 800 });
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
  const rough = await op('roughing');
  console.log(`${dev} roughing: ${JSON.stringify({ bit: rough.settings.bitId, toolDia: rough.settings.toolDia, step: rough.settings.stepDepth })}`);
  assert.ok(rough.settings.toolDia > 0.5 && rough.settings.stepDepth === Math.min(0.5, rough.settings.toolDia), `${dev}: the relief's Roughing starts at 0.5 mm (its bit ${rough.settings.toolDia} mm across): ${rough.settings.stepDepth}`);
  await addOnReliefLive(t, 'contour');
  const c0 = await op('contour');
  // TASK 1172 (owner ruling on 1a300f7b, every project): a new Contour has Adaptive heights OFF (it was on); its Leftover default stays 0.05
  assert.deepStrictEqual([c0.settings.adaptiveHeights, c0.settings.leftover], [false, 0.05], dev + ': the new Contour: Adaptive heights off (the default), Leftover 0.05');
  await openOpLive(t, c0.id);
  await clickEl('#prepare-panel .cut-tab[data-tab="passes"]'); // TASK 1172 (owner): Adaptive heights, the Step depth and the Ridge between passes are on the Passes tab (1153 had them on Tool)
  const kd = await card();
  assert.deepStrictEqual([kd.checked, kd.leftover, kd.step], [false, { shown: true, off: false }, { shown: true, off: false }], dev + ': the card opens with Adaptive heights off; the Leftover and the Step depth live (1a300f7b: the inner rings read the Leftover with it off too)');
  // this test is about Adaptive heights: it ticks the box itself (the default no longer does)
  await clickEl('#prepare-panel .cut-row[data-row="adaptiveHeights"] .cut-check');
  await sleep(300);
  assert.strictEqual((await op('contour')).settings.adaptiveHeights, true, dev + ': Adaptive heights ticked: stored on');
  const k0 = await card();
  console.log(`${dev} card: ${JSON.stringify(k0)}`);
  assert.deepStrictEqual([k0.label, k0.heights, k0.checked, k0.leftover, k0.leftoverValue, k0.step], ['Adaptive heights', { shown: true, off: false }, true, { shown: true, off: false }, '0.05', { shown: true, off: false }], dev + ': Adaptive heights on, the Leftover 0.05 live, the Step depth live (TASK 1154: the widest spacing; it was greyed)');
  assert.deepStrictEqual(k0.presets, [['0.05', true], ['0.1', false], ['0.25', false]], dev + ': the presets (Fine, Medium, Coarse: their lengths), 0.05 in effect');
  await evalJs(`document.querySelector('#prepare-panel .cut-row[data-row="leftover"]').scrollIntoView({ block: 'nearest' })`); await sleep(200);
  await shot(`live-${dev}-card.png`, '#prepare-panel');
  const m = await clickEl('#prepare-panel .cut-row[data-row="leftover"] .cut-preset[data-value="0.1"]');
  console.log(`${dev}: the Medium preset ${m.w} x ${m.h} px (the card's preset buttons, as every row's)`);
  await sleep(300);
  assert.strictEqual((await op('contour')).settings.leftover, 0.1, dev + ': Medium: Leftover 0.1');
  await okLive(t);
  await openOpLive(t, c0.id);
  await clickEl('#prepare-panel .cut-tab[data-tab="passes"]'); // TASK 1172 (owner): Adaptive heights, the Step depth and the Ridge between passes are on the Passes tab (1153 had them on Tool)
  const k1 = await card();
  const nt = k1.note.join(' '), walls = Number((/(\d+) passes along the walls/.exec(nt) || [])[1]), rings = Number((/and (\d+) rings? over the flatter ground/.exec(nt) || [])[1]), lv = Number((/Contour: (\d+) levels/.exec(nt) || [])[1]);
  console.log(`${dev} contour note: ${JSON.stringify(k1.note)}`);
  // TASK 1138 (re-pinned): the relief Contour from the height map follows this part's 1.9 degree slope with EXTRA HEIGHTS (lines at depths between the levels, on the file's
  // depth grid): more heights than the levels every 0.1 mm, and no ring (no flat ground below the board's top: the plateau's top IS the board's top)
  // TASK 1154: its Step depth (0.25 mm) is the widest spacing: more heights than its levels (4 on this 1 mm part), none closer than the Minimum step (calculated: TASK 1172,
  // owner ruling on 1a300f7b: half the Step depth, 0.125 mm (it was a quarter, 0.0625 mm: at most 16), so at most 8 on 1 mm); the gentle slope gets no ring (only a flat floor does)
  assert.ok(lv > 4 && lv <= 8 && walls >= lv && !(rings > 0), `${dev}: Leftover 0.1: the note counts ${lv} heights (its levels every 0.25 mm and heights added on the Minimum step's grid), ${walls} passes along the walls, no ring`);
  // OFF: the Step depth live, the Leftover live too (TASK 1172: it was greyed); ON again
  await clickEl('#prepare-panel .cut-row[data-row="adaptiveHeights"] .cut-check');
  await sleep(300);
  const k2 = await card();
  assert.deepStrictEqual([k2.checked, k2.step.off, k2.leftover.off, (await op('contour')).settings.adaptiveHeights], [false, false, false, false], dev + ': off: the Step depth in use, the Leftover live (TASK 1172: 1a300f7b, the inner rings read it with Adaptive heights off too; it was greyed)');
  await clickEl('#prepare-panel .cut-row[data-row="adaptiveHeights"] .cut-check');
  await sleep(300);
  assert.deepStrictEqual([(await card()).checked, (await op('contour')).settings.adaptiveHeights], [true, true], dev + ': on again');
  await okLive(t);

  // the 3D Review: built at the declared cell, screenshot, the time between frames while it turns
  await openStage('review');
  const t0 = Date.now();
  await waitFor(REVIEW_BUILT, dev + ': the Review built', 240000);
  const built = Date.now() - t0;
  await sleep(800);
  const grid = await evalJs(`import('/apps/shaper/src/main.js').then((m) => { const v = m.currentReviewView(); const b = v && v.lastBuild; return b ? { ms: b.ms, triangles: b.triangles } : null; }).catch(() => null)`);
  const cc = await evalJs(`(() => { const r = document.getElementById('review-canvas-host').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
  if (!touch) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cc.x, y: cc.y, button: 'none', clickCount: 0 }); for (let i = 0; i < 12; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: cc.x, y: cc.y, deltaX: 0, deltaY: -300 }); await sleep(150); } }
  const turn = (async () => { // the view turned (a drag) while the frames are timed
    await sleep(100);
    if (touch) { await touchGestures(send, { id: 0 }).drag({ x: cc.x - 60, y: cc.y }, { x: cc.x + 60, y: cc.y - 40 }, { steps: 20 }); return; }
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cc.x - 60, y: cc.y, button: 'left', buttons: 1, clickCount: 1 });
    for (let i = 1; i <= 20; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cc.x - 60 + i * 6, y: cc.y - i * 2, button: 'left', buttons: 1 }); await sleep(16); }
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cc.x + 60, y: cc.y - 40, button: 'left', buttons: 0, clickCount: 1 });
  })();
  const frames = (await evalJs(`new Promise((res) => { const f = []; let last = performance.now(); const tick = (now) => { f.push(now - last); last = now; if (f.length < 60) requestAnimationFrame(tick); else res(f); }; requestAnimationFrame(tick); })`)).slice(1);
  await turn;
  await sleep(800);
  const sorted = [...frames].sort((a, b) => a - b), median = sorted[Math.floor(sorted.length / 2)] || 0, p90 = sorted[Math.floor(sorted.length * 0.9)] || 0;
  console.log(`${dev} review: built in ${built} ms ${JSON.stringify(grid)}; ${frames.length} frames while turning: median ${median.toFixed(1)} ms, p90 ${p90.toFixed(1)} ms`);
  assert.ok(frames.length >= 20, dev + ': frames drawn while the view turns');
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
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000); await waitForApp('design-canvas'); await sleep(800);
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('DOC_UNIT', 'mm'))`);
  await phase('phone');

  assert.deepStrictEqual(problems, [], 'no console error / page exception');
  console.log(`exact-relief-1124-live: ok (${net.blocked().length} non-local requests blocked)`);
} finally {
  await close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
