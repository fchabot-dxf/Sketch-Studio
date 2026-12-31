// tests/paint-1196-live.test.js — TASK 1196 (owner: "the project ends up being an SVG"): the colours survive the whole chain, END TO END in the
// real apps. Trace: a generated picture with 3 reds + 3 blues, Color mode, Colours slider 6, the 3 reds merged into one (Ctrl-click two, drag
// onto the third: the destination's colour stays) -> Send to Design -> every shape carries its colour (#core/document.js `paint`) -> saved as
// a named design. Pen Plotter (another page, buffer reset in between, AGENTS.md): Open that design -> 4 pens, the merged red + the 3 blues
// (plotter-doc.js seedPaintedShapes) -> one Outline toolpath per pen -> Export plot file (.svg), caught as a real download
// (Browser.downloadProgress, as tests/plot-svg-1192-live.test.js) -> one <g> per pen, stroke = the merged red + the 3 blues, each with polylines.
// No request leaves the machine but the ImageTracer CDN script Trace loads; the design is saved on the fake Drive (signed in, tests/helpers/fake-drive-session.js).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { installFakeDriveSession } from './helpers/fake-drive-session.js';

const IMG_W = 480;
const IMG_H = 320;
const DESIGN = 'Paint 1196';

const dlDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1196-dl-'));
const cdp = await launchBrowser({ tag: '1196-paint', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { port, send, evalJs, waitFor, navigate, close } = cdp;
// Every request off this machine is failed, except the ONE script Trace's page and its trace worker load from a CDN (ImageTracer, apps/trace/index.html
// and src/tracer-worker.js; the repo holds no copy of it): the same file tests/trace-colors-1195-live.test.js loads.
const IMAGETRACER = 'https://cdn.jsdelivr.net/npm/imagetracerjs@1.2.6/imagetracer_v1.2.6.js';
const remote = { blockedUrls: [], blocked() { return [...this.blockedUrls]; } };
cdp.ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.method !== 'Fetch.requestPaused') return;
  const { requestId, request } = m.params;
  const local = /^(https?|wss?):\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?\//.test(request.url) || /^(data|blob|about|chrome|edge|devtools):/.test(request.url);
  if (local || request.url === IMAGETRACER) { send('Fetch.continueRequest', { requestId }); return; }
  remote.blockedUrls.push(request.url);
  send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
});
await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
await installFakeDriveSession(cdp, { signedIn: true }); // a new named design goes to (the fake) Drive: the store routes every new design there
await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dlDir, eventsEnabled: true });

// the plot file download, caught as tests/plot-svg-1192-live.test.js does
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
      const timer = setTimeout(() => { onDownload = null; reject(new Error('timed out waiting for the plot.svg download')); }, 10000);
      onDownload = (v) => { clearTimeout(timer); onDownload = null; resolve(v); };
    });
    if (info.state !== 'completed') throw new Error(`plot.svg download ${info.state}`);
    const text = fs.readFileSync(info.filePath, 'utf8');
    fs.unlinkSync(info.filePath);
    return { name: path.basename(info.filePath), text };
  } finally { onDownload = null; }
}

const shot = async (name, clip) => {
  if (!process.env.EVIDENCE_DIR) return;
  fs.mkdirSync(process.env.EVIDENCE_DIR, { recursive: true });
  const res = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip } : {}) });
  fs.writeFileSync(path.join(process.env.EVIDENCE_DIR, name), Buffer.from(res.data, 'base64'));
};
const mouseEv = (type, x, y, extra = {}) => send('Input.dispatchMouseEvent', { type, x: Math.round(x), y: Math.round(y), ...extra });
const mouseClick = async (x, y, modifiers = 0) => {
  await mouseEv('mouseMoved', x, y, { button: 'none', buttons: 0, modifiers });
  await mouseEv('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1, modifiers });
  await mouseEv('mouseReleased', x, y, { button: 'left', buttons: 0, clickCount: 1, modifiers });
  await sleep(80);
};
const mouseDrag = async (from, to) => {
  await mouseEv('mouseMoved', from.x, from.y, { button: 'none', buttons: 0 });
  await mouseEv('mousePressed', from.x, from.y, { button: 'left', buttons: 1, clickCount: 1 });
  for (let i = 1; i <= 5; i++) {
    await mouseEv('mouseMoved', from.x + (to.x - from.x) * (i / 5), from.y + (to.y - from.y) * (i / 5), { button: 'left', buttons: 1 });
    await sleep(20);
  }
  await mouseEv('mouseReleased', to.x, to.y, { button: 'left', buttons: 0, clickCount: 1 });
  await sleep(150);
};
const isRedHex = (hex) => parseInt(hex.slice(1, 3), 16) > parseInt(hex.slice(5, 7), 16) + 40;
const isBlueHex = (hex) => parseInt(hex.slice(5, 7), 16) > parseInt(hex.slice(1, 3), 16) + 40;
const readColorRows = () => evalJs(`(() => [...document.querySelectorAll('#color-list .tr-color-row')].map((row) => {
  const r = row.getBoundingClientRect();
  return { hex: row.dataset.color, selected: row.classList.contains('selected'), merged: row.dataset.merged === 'true', count: Number(row.dataset.count || 1),
    rect: { cx: r.left + r.width / 2, cy: r.top + r.height / 2 } };
}))()`);
// the colours of the traced SVG the Trace tab shows (what Send to Design sends), as lowercase #rrggbb
const readPreviewSvgColors = () => evalJs(`(() => {
  const set = new Set();
  for (const p of document.querySelectorAll('#svg-output svg path')) {
    const m = (p.getAttribute('fill') || '').match(/rgb\\(\\s*(\\d+)\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)\\s*\\)/i);
    if (m) set.add('#' + [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join(''));
  }
  return [...set].sort();
})()`);

try {
  // ── 1. Trace: 3 reds + 3 blues, Color mode, slider 6, the reds merged into one ──
  await resetBufferLive(cdp);
  await navigate(`http://127.0.0.1:${port}/apps/trace/index.html`, 15000);
  await waitFor(`!!document.getElementById('colors-slider') && !!document.getElementById('color-list') && document.getElementById('design-canvas')?.dataset.docReady === '1'`, 'Trace ready', 15000);
  await evalJs(`(async () => {
    const w = ${IMG_W}, h = ${IMG_H};
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    for (const [fill, x, y] of [['#e02828', 0, 0], ['#8e1018', w / 3, 0], ['#ff7a6b', 2 * w / 3, 0], ['#1e48d8', 0, h / 2], ['#0f1e78', w / 3, h / 2], ['#6cb4ff', 2 * w / 3, h / 2]]) {
      ctx.fillStyle = fill; ctx.fillRect(Math.floor(x), Math.floor(y), Math.ceil(w / 3), Math.ceil(h / 2));
    }
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const dt = new DataTransfer(); dt.items.add(new File([blob], 'reds-blues-6.png', { type: 'image/png' }));
    const inp = document.getElementById('file-input'); inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await waitFor(`document.getElementById('original-canvas').width === ${IMG_W} && !!document.querySelector('#svg-output svg') && !document.getElementById('trace-overlay').classList.contains('visible')`, 'the picture traced', 25000);
  await evalJs(`(() => {
    const btn = document.querySelector('.color-mode-btn[data-mode="color"]'); if (btn && !btn.classList.contains('active')) btn.click();
    const s = document.getElementById('colors-slider'); s.value = '6'; s.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await sleep(450);
  await waitFor(`!document.getElementById('trace-overlay').classList.contains('visible') && document.querySelectorAll('#color-list .tr-color-row').length >= 5`, 'the Color trace at 6 colours', 30000);
  await evalJs(`(() => { const sb = document.querySelector('.tr-sidebar'), sec = document.getElementById('color-list-section'); if (sb && sec) sec.scrollIntoView({ block: 'center' }); })()`);
  await sleep(100);
  const reds = (await readColorRows()).filter((r) => isRedHex(r.hex));
  assert.equal(reds.length, 3, 'the trace found 3 reds');
  await mouseClick(reds[0].rect.cx, reds[0].rect.cy, 0);
  await mouseClick(reds[1].rect.cx, reds[1].rect.cy, 2); // Ctrl+click (CDP modifier 2)
  assert.equal((await readColorRows()).filter((r) => r.selected).length, 2, 'two reds selected');
  await mouseDrag({ x: reds[0].rect.cx, y: reds[0].rect.cy }, { x: reds[2].rect.cx, y: reds[2].rect.cy });
  const mergedRed = reds[2].hex; // the destination keeps its colour (task 1195)
  const rowsAfter = await readColorRows();
  assert.deepEqual(rowsAfter.filter((r) => isRedHex(r.hex)).map((r) => [r.hex, r.count]), [[mergedRed, 3]], 'the 3 reds are one row, the destination colour');
  const sent = await readPreviewSvgColors();
  const blues = sent.filter(isBlueHex);
  assert.deepEqual(sent.filter(isRedHex), [mergedRed], 'the traced SVG has the one merged red');
  assert.equal(blues.length, 3, 'the traced SVG keeps the 3 blues');
  const expected = [mergedRed, ...blues].sort();
  assert.deepEqual(sent, expected, 'the traced SVG has exactly the merged red + the 3 blues');
  await shot('1-trace-merged.png', { x: 0, y: 0, width: 1280, height: 800, scale: 1 });
  console.log(`trace: merged red ${mergedRed}, blues ${blues.join(' ')}`);

  // ── 2. Send to Design: every shape carries its colour; saved as a named design ──
  await evalJs(`document.getElementById('btn-send-to-edit').click()`);
  await waitFor(`!document.getElementById('tab-edit').hidden && document.querySelectorAll('#design-canvas .shape-elem, .sk-static-underlay [data-shape-id]').length > 0`, 'Send to Design landed the shapes', 15000);
  const edit = await evalJs(`import('/apps/trace/src/edit-view.js').then(({ getEditState }) => {
    const shapes = getEditState().shapes.filter((s) => s.id.startsWith('tr'));
    return { n: shapes.length, unpainted: shapes.filter((s) => !s.paint).length, colours: [...new Set(shapes.flatMap((s) => [s.paint && s.paint.fill, s.paint && s.paint.stroke]).filter(Boolean))].sort() };
  })`);
  assert.ok(edit.n > 0 && edit.unpainted === 0, `every sent shape carries a paint (${edit.n} shapes, ${edit.unpainted} without)`);
  assert.deepEqual(edit.colours, expected, 'the shapes\' paint colours are the merged red + the 3 blues');
  const designId = await evalJs(`import('/apps/trace/src/edit-view.js').then(async ({ getEditBuffer }) => { const b = getEditBuffer(); await b.saveAs(${JSON.stringify(DESIGN)}); await b.flush(); return b.designId(); })`);
  assert.ok(designId, 'the design was saved with a name');
  const stored = await evalJs(`import('/packages/ui/project-store.js').then(async (m) => { const d = await m.getProjectStore().open(${JSON.stringify(designId)}); const sh = d.document.geometry.shapes.filter((s) => s.paint); return { painted: sh.length, colours: [...new Set(sh.flatMap((s) => [s.paint.fill, s.paint.stroke]).filter(Boolean))].sort() }; })`);
  assert.equal(stored.painted, edit.n, 'the stored document keeps every shape\'s paint');
  assert.deepEqual(stored.colours, expected, 'the stored document\'s paint colours');
  console.log(`trace: Send to Design -> ${edit.n} painted shapes, saved as "${DESIGN}" (${designId})`);

  // ── 3. Pen Plotter opens the design: one pen per colour ──
  await resetBufferLive(cdp);
  await navigate(`http://127.0.0.1:${port}/apps/penplotter/index.html`, 15000);
  await waitFor(`!!window.__sketch && document.getElementById('design-canvas')?.dataset.docReady === '1'`, 'Pen Plotter ready', 15000);
  await evalJs(`import('/apps/penplotter/src/sketch-stage.js').then(({ getDocBuffer }) => getDocBuffer().openDesign(${JSON.stringify(designId)}))`);
  await waitFor(`window.__sketch.controller.state.shapes.length === ${edit.n}`, 'the design opened in Pen Plotter', 15000);
  const pens = await evalJs(`import('/apps/penplotter/src/state.js').then(({ state }) => state.plotColors.map((p) => p.color))`);
  assert.deepEqual([...pens].sort(), expected, `4 pens: the merged red + the 3 blues (got ${JSON.stringify(pens)})`);
  await sleep(300);
  await shot('2-penplotter-design.png', { x: 0, y: 0, width: 1280, height: 800, scale: 1 });

  // ── 4. one Outline toolpath per pen (its shapes = those its colour maps to), Export plot file (.svg) ──
  const tps = await evalJs(`import('/apps/penplotter/src/state.js').then(({ state, makeToolpath, penIdForShape }) => {
    const shapes = window.__sketch.controller.state.shapes;
    state.toolpaths = state.plotColors.map((pen) => {
      const tp = makeToolpath(pen.name + ' outline', 'outline');
      tp.targetShapeIds = shapes.filter((s) => penIdForShape(s.id) === pen.id).map((s) => s.id);
      tp.plotColorId = pen.id;
      return tp;
    });
    document.querySelector('.sk-header-tab[data-tab="export"]').click();
    return state.toolpaths.map((t) => [t.name, t.targetShapeIds.length]);
  })`);
  assert.equal(tps.length, 4, 'one toolpath per pen');
  assert.ok(tps.every(([, n]) => n > 0), 'every pen has shapes: ' + JSON.stringify(tps));
  await waitFor(`!!document.getElementById('exportPlotSvgBtn')`, 'Export plot file button');
  const dl = await takeDownload(() => evalJs(`document.getElementById('exportPlotSvgBtn').click()`));
  assert.equal(dl.name, 'plot.svg', 'the plot file downloaded');
  if (process.env.EVIDENCE_DIR) fs.writeFileSync(path.join(process.env.EVIDENCE_DIR, 'plot.svg'), dl.text);
  const parsed = await evalJs(`(() => {
    const doc = new DOMParser().parseFromString(${JSON.stringify(dl.text)}, 'image/svg+xml');
    if (doc.querySelector('parsererror')) return { error: doc.querySelector('parsererror').textContent };
    return { groups: [...doc.documentElement.querySelectorAll(':scope > g')].map((g) => ({ name: g.getAttribute('data-pen-name'), stroke: g.getAttribute('stroke'), polylines: g.querySelectorAll('polyline').length })) };
  })()`);
  assert.ok(!parsed.error, 'plot.svg parses: ' + parsed.error);
  assert.equal(parsed.groups.length, 4, 'one <g> per pen: ' + JSON.stringify(parsed.groups));
  assert.deepEqual(parsed.groups.map((g) => g.stroke.toLowerCase()).sort(), expected, 'the groups\' strokes are the merged red + the 3 blues');
  assert.ok(parsed.groups.every((g) => g.polylines > 0), 'every pen group has its polylines');
  assert.ok(!parsed.groups.some((g) => g.name === 'No pen'), 'no "No pen" group');
  console.log(`penplotter: plot.svg groups ${parsed.groups.map((g) => `${g.stroke}:${g.polylines}`).join(', ')}`);
  console.log(`remote requests blocked: ${remote.blocked().length}`);
  console.log('paint-1196-live: ok');
} finally {
  await close();
  fs.rmSync(dlDir, { recursive: true, force: true });
}
process.exit(0);
