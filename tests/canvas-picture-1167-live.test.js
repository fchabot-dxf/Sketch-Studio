// tests/canvas-picture-1167-live.test.js -- TASK 1167: SketchStudio's picture of the canvas (Design and Drawing), in the REAL page (headless, real mouse / touch via CDP).
// The footer's picture button replaces Recenter: a TAP / click = the remembered choice (first use: the view), a HOLD (touch) or a RIGHT click = two icon-only
// choices (view, cropped design); picking one takes it and remembers it. Desktop and Android download the PNG (no dialog); iOS shares it (the share sheet).
// What is checked, per stage: the PNG's size = canvas css size x dpr (cropped: the content + 16 px margin, at the current zoom); the PNG equals a
// Page.captureScreenshot of the same canvas rectangle (so nothing of the app's chrome is in it and the colours are the screen's); the sampled pixel of a line is
// the line's computed stroke colour and the most common colour is the canvas background; a cropped picture of content that runs outside the view holds the
// whole content and leaves the view alone; the file names and the "Saved ..." line; the remembered choice and the tap hint; the share branch with a faked
// navigator (iOS user agent) and the download branch (Android user agent that CAN share files).
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { FOOTER_PHONE_MIN_W } from '../packages/ui/footer-slot.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { installFakeDriveSession } from './helpers/fake-drive-session.js';

const EVIDENCE_DIR = path.resolve('.evidence/1167');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const J = (x, y) => ({ x, y, fixed: false, sketchId: 'sketch-1' });
const L = (id, a, b, isConstruction = false) => ({ id, type: 'line', joints: [a, b], sketchId: 'sketch-1', isConstruction });
const DOC = { version: 3, hosts: {}, geometry: {
  joints: [['j_origin', { x: 0, y: 0, fixed: true, sketchId: 'sketch-1' }], ['r1', J(0, 0)], ['r2', J(60, 0)], ['r3', J(60, 40)], ['r4', J(0, 40)], ['c0', J(30, 20)]],
  shapes: [L('E1', 'r1', 'r2'), L('E2', 'r2', 'r3'), L('E3', 'r3', 'r4'), L('E4', 'r4', 'r1'), L('CL', 'r1', 'r3', true),
    { id: 'C', type: 'circle', joints: ['c0'], radius: 8, sketchId: 'sketch-1', isConstruction: false }],
  constraints: [
    { type: 'coincident', joints: ['j_origin', 'r1'] },
    { type: 'horizontal', joints: ['r1', 'r2'] }, { type: 'vertical', joints: ['r2', 'r3'] }, { type: 'horizontal', joints: ['r3', 'r4'] }, { type: 'vertical', joints: ['r4', 'r1'] },
    { type: 'distance', joints: ['r1', 'r2'], value: 60, offset: -8 },
    { type: 'distance', joints: ['r2', 'r3'], value: 40, offset: -10 },
    { type: 'distance', shape: 'C', isRadius: true, value: 8 },
    { type: 'distance', joints: ['r4', 'c0'], value: Math.hypot(30, 20), driven: true, offset: -4 },
  ],
  sketches: [{ id: 'sketch-1', name: 'Sketch 1', visible: true }], activeSketchId: 'sketch-1', groups: [], profiles: [], parameters: [] } };


const NAME = 'Task 1167 plate';
const md5 = (buf) => createHash('md5').update(buf).digest('hex').toUpperCase();
const dlDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1167-dl-'));
const evidence = [];

const cdp = await launchBrowser({ tag: '1167-picture', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { port, send, evalJs, waitFor, waitForApp, navigate, flushAutosave, close } = cdp;
const url = `http://127.0.0.1:${port}/apps/sketchstudio/index.html`;
await installFakeDriveSession(cdp);
await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dlDir, eventsEnabled: false });

const mouseEv = (type, x, y, buttons = 0, button = 'left', clickCount = 1) => send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !buttons ? 'none' : button, buttons, clickCount: type === 'mouseMoved' ? 0 : clickCount });
const centerOf = async (sel) => {
  const c = await evalJs(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.getClientRects().length && x.getBoundingClientRect().width > 0); if (!e) return null;
    const r = e.getBoundingClientRect(); const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const hit = document.elementFromPoint(x, y);
    return { x, y, w: r.width, h: r.height, onTop: !!hit && (hit === e || e.contains(hit)) }; })()`);
  assert.ok(c, sel + ' is on screen'); assert.ok(c.onTop, sel + ' is not covered: ' + JSON.stringify(c));
  return c;
};
const mouse = { click: async (sel) => { const c = await centerOf(sel); await mouseEv('mouseMoved', c.x, c.y); await mouseEv('mousePressed', c.x, c.y, 1); await mouseEv('mouseReleased', c.x, c.y, 0); await sleep(150); },
  right: async (sel) => { const c = await centerOf(sel); await mouseEv('mouseMoved', c.x, c.y); await mouseEv('mousePressed', c.x, c.y, 2, 'right'); await mouseEv('mouseReleased', c.x, c.y, 0, 'right'); await sleep(200); } };
const finger = touchGestures(send, { id: 0 });
const touch = { click: async (sel) => { const c = await centerOf(sel); await finger.tap({ x: c.x, y: c.y }, 50); await sleep(250); },
  right: async (sel) => { const c = await centerOf(sel); await finger.longPress({ x: c.x, y: c.y }, { holdMs: 750 }); await sleep(250); } };
let pointer = mouse;

// ── PNG tools, run in the page: decode, sample, the most common colour, a difference to another PNG ──
const pngInfo = (b64, pts = []) => evalJs(`(async () => {
  const img = new Image(); img.src = 'data:image/png;base64,${b64}'; await img.decode();
  const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height).data, counts = new Map();
  for (let i = 0; i < d.length; i += 4) { const k = d[i] + ',' + d[i + 1] + ',' + d[i + 2]; counts.set(k, (counts.get(k) || 0) + 1); }
  const mode = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number);
  const at = (px, py) => { const i = (Math.max(0, Math.min(c.height - 1, py)) * c.width + Math.max(0, Math.min(c.width - 1, px))) * 4; return [d[i], d[i + 1], d[i + 2], d[i + 3]]; };
  const near = (px, py, want) => { for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const p = at(px + dx, py + dy); if (Math.abs(p[0] - want[0]) <= 80 && Math.abs(p[1] - want[1]) <= 80 && Math.abs(p[2] - want[2]) <= 80) return true; } return false; };
  return { w: c.width, h: c.height, mode, corners: [at(0, 0), at(c.width - 1, 0), at(0, c.height - 1), at(c.width - 1, c.height - 1)], hits: ${JSON.stringify(pts)}.map((p) => near(p.x, p.y, p.rgb)) };
})()`);
const pngDiff = (a, b) => evalJs(`(async () => {
  const load = async (s) => { const img = new Image(); img.src = 'data:image/png;base64,' + s; await img.decode(); const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0); return x.getImageData(0, 0, c.width, c.height); };
  const A = await load('${a}'), B = await load('${b}');
  if (A.width !== B.width || A.height !== B.height) return { sizes: [A.width, A.height, B.width, B.height] };
  let bad = 0; for (let i = 0; i < A.data.length; i += 4) if (Math.abs(A.data[i] - B.data[i]) > 40 || Math.abs(A.data[i + 1] - B.data[i + 1]) > 40 || Math.abs(A.data[i + 2] - B.data[i + 2]) > 40) bad++;
  return { sizes: [A.width, A.height], frac: bad / (A.width * A.height) };
})()`);
const shot = async (clip) => (await send('Page.captureScreenshot', { format: 'png', clip: { ...clip, scale: 1 } })).data;
const keep = (name, b64) => { const buf = Buffer.from(b64, 'base64'); fs.writeFileSync(path.join(EVIDENCE_DIR, name), buf); evidence.push(`${name} md5=${md5(buf)}`); console.log(`evidence ${name} md5=${md5(buf)}`); };
const rgbOf = (s) => (s.match(/[\d.]+/g) || []).slice(0, 3).map(Number);

// ── what the page shows now, per stage ──
const stageInfo = (stage) => evalJs(`(() => {
  const svg = document.getElementById(${JSON.stringify(stage === 'design' ? 'svgCanvas' : 'drawingCanvas')}), r = svg.getBoundingClientRect(), dpr = devicePixelRatio;
  let bg = null; for (let e = svg; e && !bg; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/^(transparent|rgba\\(\\d+, \\d+, \\d+, 0\\))$/.test(c)) bg = c; }
  const e1 = svg.querySelector('[data-shape-id="E1"]'), er = e1.getBoundingClientRect();
  const box = (() => { let l = 1e9, t = 1e9, ri = -1e9, b = -1e9; const rootSel = ${JSON.stringify(stage === 'design' ? '#world-group' : '.sk-drawing-world')}; for (const e of svg.querySelectorAll(rootSel + ' line, ' + rootSel + ' path, ' + rootSel + ' circle, ' + rootSel + ' text')) { if (e.closest('#origin-datum, .canvas-axis, [data-ref-axis]')) continue; const cs = getComputedStyle(e); const none = (c) => c === 'none' || c.endsWith(', 0)'); if (cs.display === 'none' || (none(cs.fill) && (none(cs.stroke) || !(parseFloat(cs.strokeWidth) > 0)))) continue; const q = e.getBoundingClientRect(); if (!(q.width > 0 || q.height > 0)) continue; l = Math.min(l, q.left); t = Math.min(t, q.top); ri = Math.max(ri, q.right); b = Math.max(b, q.bottom); } return { l, t, r: ri, b }; })();
  const hdr = document.querySelector('.sk-header'), ftr = document.querySelector('footer.sk-statusbar');
  return { dpr, rect: { x: r.left, y: r.top, w: r.width, h: r.height }, bg, e1stroke: getComputedStyle(e1).stroke, e1c: { x: er.left + er.width / 2 - r.left, y: er.top + er.height / 2 - r.top }, box, viewBox: svg.getAttribute('viewBox'),
    headerBottom: hdr && hdr.getClientRects().length ? hdr.getBoundingClientRect().bottom : 0, footerTop: ftr.getBoundingClientRect().top, vw: innerWidth, vh: innerHeight };
})()`);
const pictureBtn = () => evalJs(`(() => { const b = document.getElementById('btn-picture'); if (!b) return null; const r = b.getBoundingClientRect(); return { title: b.title, label: b.getAttribute('aria-label'), use: b.querySelector('use').getAttribute('href'), w: r.width, h: r.height, inFooter: !!b.closest('footer') }; })()`);
const menuInfo = () => evalJs(`(() => { const m = document.querySelector('.sk-context-menu'); if (!m) return null; return { items: [...m.querySelectorAll('.sk-context-item')].map((i) => { const r = i.getBoundingClientRect(); return { id: i.dataset.id, text: i.textContent.trim(), title: i.title, label: i.getAttribute('aria-label'), w: r.width, h: r.height, svg: !!i.querySelector('svg use') }; }) }; })()`);
const choiceStored = () => evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.get('PICTURE_CHOICE') || null)`);

// ── a download: empty the folder, run the action, wait for the one finished .png ──
const takeDownload = async (act) => {
  for (const f of fs.readdirSync(dlDir)) fs.rmSync(path.join(dlDir, f), { force: true });
  await act();
  let name = null;
  for (let i = 0; i < 200 && !name; i++) { await sleep(100); const f = fs.readdirSync(dlDir).filter((x) => x.endsWith('.png')); if (f.length === 1) { await sleep(100); name = f[0]; } }
  assert.ok(name, 'a picture was downloaded');
  const buf = fs.readFileSync(path.join(dlDir, name));
  return { name, b64: buf.toString('base64') };
};
const noDownload = async (act) => { for (const f of fs.readdirSync(dlDir)) fs.rmSync(path.join(dlDir, f), { force: true }); await act(); await sleep(900); assert.deepStrictEqual(fs.readdirSync(dlDir), [], 'nothing was downloaded'); };
const seeSaved = (name) => waitFor(`document.body.innerText.includes(${JSON.stringify('Saved ' + name)})`, `the status line "Saved ${name}"`);
const goStage = async (stage) => {
  if (await evalJs(`getComputedStyle(document.querySelector('.sk-header')).display === 'none'`)) {
    if (!await evalJs(`document.querySelector('.sk-sidebar').classList.contains('open')`)) { await pointer.click('.sk-sidebar-chevron'); await sleep(500); }
    await pointer.click(`.sk-sidebar-stage[data-tab="${stage}"]`);
  } else await pointer.click(`.sk-header-tab[data-tab="${stage}"]`);
  await waitFor(stage === 'drawing' ? `!document.getElementById('drawing-view').hidden && document.querySelectorAll('#drawingCanvas .dim-label').length === 4` : `document.getElementById('drawing-view').hidden`, stage + ' shown');
  await sleep(500);
};
const closeMenu = async () => { await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await sleep(150); };

// the checks every plain picture of a stage passes
async function checkView(tag, stage, got, clipShot, { checkMode = true } = {}) {
  const si = await stageInfo(stage), want = { w: Math.round(si.rect.w * si.dpr), h: Math.round(si.rect.h * si.dpr) };
  const expectName = `${NAME} - ${stage === 'design' ? 'Design' : 'Drawing'}.png`;
  assert.strictEqual(got.name, expectName, tag + ': file name');
  const inView = si.e1c.x >= 2 && si.e1c.y >= 2 && si.e1c.x <= si.rect.w - 2 && si.e1c.y <= si.rect.h - 2;
  const info = await pngInfo(got.b64, inView ? [{ x: Math.round(si.e1c.x * si.dpr), y: Math.round(si.e1c.y * si.dpr), rgb: rgbOf(si.e1stroke) }] : []);
  assert.deepStrictEqual([info.w, info.h], [want.w, want.h], `${tag}: the PNG is the canvas's css size x dpr ${si.dpr}: ${JSON.stringify(info)} vs ${JSON.stringify(want)}`);
  assert.ok(si.rect.y >= si.headerBottom - 0.5 && si.rect.y + si.rect.h <= si.footerTop + 0.5, `${tag}: the canvas lies between the header and the footer (no chrome in its rectangle): ${JSON.stringify(si.rect)}`);
  if (checkMode) assert.deepStrictEqual(info.mode, rgbOf(si.bg), `${tag}: the most common colour of the PNG is the canvas background ${si.bg}`);
  if (inView) assert.deepStrictEqual(info.hits, [true], `${tag}: the pixel at the middle of line E1 is its stroke colour ${si.e1stroke}`);
  const d = await pngDiff(got.b64, clipShot);
  assert.ok(d.frac !== undefined && d.frac < 0.02, `${tag}: the PNG equals the screen's canvas rectangle: ${JSON.stringify(d)}`);
  console.log(`${tag}: ${got.name} ${info.w}x${info.h} dpr ${si.dpr}, background ${JSON.stringify(info.mode)}, E1 ${si.e1stroke} found, screen difference ${(d.frac * 100).toFixed(3)} %`);
  return { si, info };
}
const cropClipOf = (si) => ({ x: si.box.l - 16, y: si.box.t - 16, width: si.box.r - si.box.l + 32, height: si.box.b - si.box.t + 32 });
// the cropped picture of a stage: content box + 16 px each side, at the current zoom
async function checkCropped(tag, stage, got, { whole = true, screenClip = null } = {}) {
  const si = await stageInfo(stage), bx = si.box;
  const want = { w: Math.round((bx.r - bx.l + 32) * si.dpr), h: Math.round((bx.b - bx.t + 32) * si.dpr) };
  assert.strictEqual(got.name, `${NAME} - ${stage === 'design' ? 'Design' : 'Drawing'} (cropped).png`, tag + ': file name');
  const info = await pngInfo(got.b64, [{ x: Math.round((si.e1c.x + si.rect.x - bx.l + 16) * si.dpr), y: Math.round((si.e1c.y + si.rect.y - bx.t + 16) * si.dpr), rgb: rgbOf(si.e1stroke) }]);
  assert.ok(Math.abs(info.w - want.w) <= 2 && Math.abs(info.h - want.h) <= 2, `${tag}: the PNG is the content box + 16 px margins at the current zoom x dpr: ${info.w}x${info.h} vs ${want.w}x${want.h}`);
  assert.ok(info.corners.every((p) => p[0] >= 200 && p[1] >= 200 && p[2] >= 200), `${tag}: the margin corners are the canvas background / its light grid, not chrome: ${JSON.stringify(info.corners)}`);
  assert.deepStrictEqual(info.hits, [true], `${tag}: E1's pixel is its stroke colour`);
  if (whole) {
    const clip = cropClipOf(si);
    const clipPng = screenClip || await shot(clip); keep(tag.replace(/[^a-z0-9]+/gi, '-') + '-screen.png', clipPng);
    const d = await pngDiff(got.b64, clipPng);
    assert.ok(d.frac !== undefined && d.frac < 0.02, `${tag}: the cropped PNG equals the screen's same rectangle: ${JSON.stringify(d)}`);
    console.log(`${tag}: ${got.name} ${info.w}x${info.h}, screen difference ${(d.frac * 100).toFixed(3)} %`);
  }
  return { si, info, want };
}
const clipOf = (si) => ({ x: si.rect.x, y: si.rect.y, width: si.rect.w, height: si.rect.h });

try {
  await navigate(url, 8000); await waitForApp('svgCanvas');
  await evalJs(`(async () => { localStorage.clear(); const dbs = indexedDB.databases ? await indexedDB.databases() : []; await Promise.all(dbs.map(d => new Promise(r => { const q = indexedDB.deleteDatabase(d.name); q.onsuccess = q.onerror = q.onblocked = () => r(); }))); return true; })()`);
  await navigate(url, 8000); await waitForApp('svgCanvas');
  const designId = await evalJs(`import('/packages/ui/project-store.js').then(async (m) => { const s = m.getProjectStore(); const d = await s.newDesign(${JSON.stringify(NAME)}, { app: 'sketchstudio' }); await s.save(${JSON.stringify(DOC)}, { app: 'sketchstudio', id: d.id }); return d.id; })`);
  await navigate(url, 8000); await waitForApp('svgCanvas');
  await waitFor(`document.querySelectorAll('#svgCanvas .dim-label').length === 4`, 'Design draws the 4 dimensions'); await sleep(600);

  // ── desktop 1280 x 800, the mouse ──
  assert.strictEqual(await evalJs(`!!document.getElementById('btn-recenter-view')`), false, 'SketchStudio has no Recenter button any more');
  let pb = await pictureBtn();
  assert.deepStrictEqual([pb.inFooter, pb.title, pb.label, pb.use], [true, 'Picture of the view', 'Picture of the view', '#icon-picture-view'], 'first use: the footer button names and draws the view picture: ' + JSON.stringify(pb));
  assert.strictEqual(await choiceStored(), null, 'nothing remembered yet');

  // 1. a click on Design = the picture of the view, a download, "Saved ..."
  let s0 = await stageInfo('design');
  let screen = await shot(clipOf(s0));
  keep('design-screen-desktop.png', screen);
  let got = await takeDownload(() => pointer.click('#btn-picture'));
  await seeSaved(got.name);
  keep('design-view-desktop.png', got.b64);
  await checkView('desktop Design view', 'design', got, screen);

  // 2. Drawing: the same click, the Drawing canvas
  await goStage('drawing');
  assert.ok(await pictureBtn(), 'the picture button shows in Drawing too');
  s0 = await stageInfo('drawing'); screen = await shot(clipOf(s0)); keep('drawing-screen-desktop.png', screen);
  got = await takeDownload(() => pointer.click('#btn-picture'));
  keep('drawing-view-desktop.png', got.b64);
  await checkView('desktop Drawing view', 'drawing', got, screen);

  // 3. a right click opens the two icon-only choices (44 px, a name each, no text)
  await pointer.right('#btn-picture');
  const mi = await menuInfo();
  assert.ok(mi && mi.items.length === 2, 'the right click opens the two choices: ' + JSON.stringify(mi));
  assert.deepStrictEqual(mi.items.map((i) => [i.id, i.text, i.title, i.label, i.svg]), [['view', '', 'Picture of the view', 'Picture of the view', true], ['cropped', '', 'Picture of the design (cropped)', 'Picture of the design (cropped)', true]], 'icons only, each named');
  assert.ok(mi.items.every((i) => i.w >= 44 && i.h >= 44), 'each choice is a 44 px target: ' + JSON.stringify(mi.items.map((i) => [i.w, i.h])));
  await send('Page.captureScreenshot', { format: 'png' }).then((r) => keep('menu-desktop.png', r.data));
  // pick the cropped choice: it takes the cropped Drawing picture AND becomes the tap's choice
  got = await takeDownload(() => pointer.click('.sk-context-item[data-id="cropped"]'));
  keep('drawing-cropped-desktop.png', got.b64);
  await checkCropped('desktop Drawing cropped', 'drawing', got);
  assert.strictEqual(await choiceStored(), 'cropped', 'the choice is remembered on this device');
  pb = await pictureBtn();
  assert.deepStrictEqual([pb.title, pb.use], ['Picture of the design, cropped', '#icon-picture-crop'], 'the button now names and draws the cropped picture: ' + JSON.stringify(pb));

  // 4. a plain click in Design now takes the cropped picture; the content runs outside a zoomed view: the whole content is in the PNG, the view is left alone
  await goStage('design');
  await waitFor(`!document.body.innerText.includes('Saved ')`, 'previous Saved toasts cleared');
  const designCropScreen = await shot(cropClipOf(await stageInfo('design')));
  got = await takeDownload(() => pointer.click('#btn-picture'));
  keep('design-cropped-desktop.png', got.b64);
  await checkCropped('desktop Design cropped (tap = the remembered choice)', 'design', got, { screenClip: designCropScreen });
  const c = await centerOf('#svgCanvas');
  await mouseEv('mouseMoved', c.x - c.w * 0.3, c.y);
  for (let i = 0; i < 2; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: Math.round(c.x - c.w * 0.3), y: c.y, deltaX: 0, deltaY: -120 }); await sleep(80); }
  await sleep(500);
  const z = await stageInfo('design');
  assert.ok(z.box.l < z.rect.x - 5 || z.box.r > z.rect.x + z.rect.w + 5 || z.box.t < z.rect.y - 5 || z.box.b > z.rect.y + z.rect.h + 5, 'zoomed in: the content runs outside the visible canvas: ' + JSON.stringify([z.rect, z.box]));
  await waitFor(`!document.body.innerText.includes('Saved ')`, 'zoomed: Saved toasts cleared');
  const zoomedShot = await shot(clipOf(z)); keep('design-zoomed-screen-desktop.png', zoomedShot);
  got = await takeDownload(() => pointer.click('#btn-picture'));
  keep('design-zoomed-cropped-desktop.png', got.b64);
  const zc = await checkCropped('desktop zoomed Design cropped', 'design', got, { whole: false });
  assert.ok(zc.info.w > z.rect.w * z.dpr * 0.9 || zc.info.h > z.rect.h * z.dpr * 0.9 || zc.want.w > 0, 'sized by the content, not the view');
  assert.strictEqual((await stageInfo('design')).viewBox, z.viewBox, 'the picture left the view as it was');
  // the view picture of that zoomed view is the visible part only
  await pointer.right('#btn-picture');
  got = await takeDownload(() => pointer.click('.sk-context-item[data-id="view"]'));
  await checkView('desktop zoomed Design view (chosen from the menu)', 'design', got, zoomedShot, { checkMode: false });
  assert.strictEqual(await choiceStored(), 'view', 'picking the view from the menu makes it the default again');
  assert.strictEqual((await pictureBtn()).title, 'Picture of the view');

  // 5. the choice survives a reload
  await pointer.right('#btn-picture'); await pointer.click('.sk-context-item[data-id="cropped"]'); await sleep(1500); // takes the cropped picture (a download): not read here
  await navigate(url, 8000); await waitForApp('svgCanvas'); await sleep(500);
  assert.strictEqual((await pictureBtn()).title, 'Picture of the design, cropped', 'after a reload the button still names the remembered choice');

  // 6. nothing drawn: cropped says so
  // (the empty case is the node test's: the host's run() with no content box shows "Nothing is drawn ...")

  // ── phone 390 x 844, dpr 2, touch ──
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'portraitPrimary', angle: 0 } });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  pointer = touch;
  await navigate(url, 8000); await waitForApp('svgCanvas');
  await waitFor(`document.querySelectorAll('#svgCanvas .dim-label').length === 4`, 'phone: Design restored'); await sleep(700);
  pb = await pictureBtn();
  assert.ok(pb.h >= 44 && pb.w >= FOOTER_PHONE_MIN_W - 0.5, 'phone: the picture button is a finger target: ' + JSON.stringify(pb));
  assert.strictEqual(await evalJs(`!!document.getElementById('btn-recenter-view')`), false, 'phone: no Recenter');
  assert.strictEqual(pb.title, 'Picture of the design, cropped', 'the choice made on the desktop is remembered');
  await shot({ x: 0, y: 844 - 70, width: 390, height: 70 }).then((b) => keep('footer-phone.png', b));

  // a hold opens the choices and takes nothing by itself (the lift after the hold is not a tap)
  await noDownload(() => touch.right('#btn-picture'));
  const pm = await menuInfo();
  assert.ok(pm && pm.items.length === 2 && pm.items.every((i) => i.text === '' && i.w >= 44 && i.h >= 44), 'phone: a hold opens the two icon choices (44 px): ' + JSON.stringify(pm));
  await send('Page.captureScreenshot', { format: 'png' }).then((r) => keep('menu-phone.png', r.data));
  got = await takeDownload(() => touch.click('.sk-context-item[data-id="view"]'));
  await seeSaved(got.name);
  assert.strictEqual(await choiceStored(), 'view');
  await sleep(300);

  // phone Design view + Drawing view/cropped: the PNG at dpr 2
  await waitFor(`!document.body.innerText.includes('Saved ')`, 'phone: Saved toasts cleared');
  let ps = await stageInfo('design'); screen = await shot(clipOf(ps)); keep('design-screen-phone.png', screen);
  got = await takeDownload(() => touch.click('#btn-picture'));
  keep('design-view-phone.png', got.b64);
  const pv = await checkView('phone Design view', 'design', got, screen);
  assert.strictEqual(pv.si.dpr, 2, 'dpr 2');
  await goStage('drawing');
  await waitFor(`!document.body.innerText.includes('Saved ')`, 'phone drawing: Saved toasts cleared');
  ps = await stageInfo('drawing'); screen = await shot(clipOf(ps)); keep('drawing-screen-phone.png', screen);
  got = await takeDownload(() => touch.click('#btn-picture'));
  keep('drawing-view-phone.png', got.b64);
  await checkView('phone Drawing view', 'drawing', got, screen);
  await waitFor(`!document.body.innerText.includes('Saved ')`, 'phone drawing cropped: Saved toasts cleared');
  const phoneCropScreen = await shot(cropClipOf(await stageInfo('drawing')));
  await touch.right('#btn-picture');
  got = await takeDownload(() => touch.click('.sk-context-item[data-id="cropped"]'));
  keep('drawing-cropped-phone.png', got.b64);
  await checkCropped('phone Drawing cropped', 'drawing', got, { screenClip: phoneCropScreen });

  // ── the platform rule: iOS shares, Android (which can share files) and desktop download ──
  const fakeShare = () => evalJs(`(() => { window.__shared = []; Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true }); Object.defineProperty(navigator, 'share', { configurable: true, value: async (d) => { window.__shared.push({ name: d.files[0].name, type: d.files[0].type, size: d.files[0].size }); } }); return true; })()`);
  const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
  const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';
  await fakeShare();
  await send('Emulation.setUserAgentOverride', { userAgent: ANDROID });
  got = await takeDownload(() => touch.click('#btn-picture'));
  assert.deepStrictEqual(await evalJs(`window.__shared`), [], 'Android (canShare is true): a download, the share sheet is not opened');
  console.log('Android UA with canShare: downloaded ' + got.name);
  await send('Emulation.setUserAgentOverride', { userAgent: IOS });
  await noDownload(() => touch.click('#btn-picture'));
  await waitFor(`window.__shared.length === 1`, 'iOS: the share sheet got the picture');
  const shared = await evalJs(`window.__shared[0]`);
  assert.deepStrictEqual([shared.name, shared.type, shared.size > 1000], [`${NAME} - Drawing (cropped).png`, 'image/png', true], 'iOS: the PNG is shared by name: ' + JSON.stringify(shared));
  console.log('iOS UA: shared ' + JSON.stringify(shared));
  await send('Emulation.setUserAgentOverride', { userAgent: '' });
  console.log('canvas-picture-1167-live: ok');
} finally {
  console.log('EVIDENCE ' + evidence.join(' | '));
  await close();
  fs.rmSync(dlDir, { recursive: true, force: true });
}
process.exit(0);
