// tests/plot-svg-1192-live.test.js — TASK 1192: live Pen Plotter test for "Export plot file (.svg)".
// Sets up two shapes, two toolpaths on two pens + one toolpath with no pen (+ one disabled toolpath),
// clicks Export plot file (.svg), catches the download via CDP Browser.downloadProgress completed,
// verifies groups / order / stroke / point counts / unflipped Y match per-pen G-code, and asserts the button
// is absent in SketchStudio.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { blockRemote } from './helpers/block-remote.js';
import { installFakeDriveSession } from './helpers/fake-drive-session.js';

const dlDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1192-dl-'));
const cdp = await launchBrowser({ tag: '1192-plot-svg', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }

const { port, send, evalJs, waitFor, navigate, close } = cdp;
await blockRemote(cdp);
const fakeDrive = await installFakeDriveSession(cdp, { signedIn: true });
await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dlDir, eventsEnabled: true });

// Same CDP download completion pattern as tests/dxf-units-1169-live.test.js (TASK 1190)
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
      const timer = setTimeout(() => { onDownload = null; reject(new Error('timed out waiting for plot.svg download')); }, 8000);
      onDownload = (v) => { clearTimeout(timer); onDownload = null; resolve(v); };
    });
    if (info.state !== 'completed') throw new Error(`plot.svg download ${info.state}`);
    const data = fs.readFileSync(info.filePath, 'utf8');
    fs.unlinkSync(info.filePath);
    return { name: path.basename(info.filePath), text: data };
  } finally {
    onDownload = null;
  }
}

function parseGcodeStrokes(gc) {
  const strokes = [];
  let cur = null, lastRapid = null;
  for (const line of gc.split(/\r?\n/)) {
    const m0 = /^G0 X([-\d.]+) Y([-\d.]+)/.exec(line);
    if (m0) { lastRapid = [+m0[1], +m0[2]]; continue; }
    if (/^G1 Z-/.test(line)) { cur = lastRapid ? [lastRapid] : []; continue; }
    if (/^G[01] Z\d/.test(line)) { if (cur && cur.length >= 2) strokes.push(cur); cur = null; continue; }
    const m1 = /^G1 X([-\d.]+) Y([-\d.]+)/.exec(line);
    if (m1 && cur) cur.push([+m1[1], +m1[2]]);
  }
  return strokes;
}

try {
  // ── 1. Pen Plotter: Export plot file (.svg) — signed in on fake Drive ──
  await resetBufferLive(cdp);
  await navigate(`http://127.0.0.1:${port}/apps/penplotter/index.html`, 15000);
  await waitFor(`!!window.__sketch && document.getElementById('design-canvas')?.dataset.docReady === '1'`, 'Pen Plotter ready');
  // Name the current design on the fake Drive store so the plot file lands at "Sketch Studio/Plot files/Plot Demo.svg"
  await evalJs(`import('/apps/penplotter/src/sketch-stage.js').then(async ({ getDocBuffer }) => {
    const b = getDocBuffer();
    await b.saveAs('Plot Demo');
    return b.designName();
  })`);

  // Populate two shapes in the shared sketch + two pens + two toolpaths on those pens + one toolpath with no pen (+ one disabled)
  const gcodeEntries = await evalJs(`import('/apps/penplotter/src/state.js').then(async ({ state, makeToolpath, makePlotColor }) => {
    const sk = window.__sketch.controller.state;
    for (const k of [...sk.joints.keys()]) sk.joints.delete(k);
    sk.shapes.length = 0; sk.constraints.length = 0;
    // Shape 1: rectangle (20,15) -> (90,65)
    [['r0', 20, 15], ['r1', 90, 15], ['r2', 90, 65], ['r3', 20, 65]].forEach(([id, x, y]) => sk.joints.set(id, { x, y }));
    sk.shapes.push(
      { id: 'rect_0', type: 'line', joints: ['r0', 'r1'] },
      { id: 'rect_1', type: 'line', joints: ['r1', 'r2'] },
      { id: 'rect_2', type: 'line', joints: ['r2', 'r3'] },
      { id: 'rect_3', type: 'line', joints: ['r3', 'r0'] },
    );
    // Shape 2: circle at (145,50) r=25 (closed shape for fill)
    sk.joints.set('c0', { x: 145, y: 50 });
    sk.shapes.push({ id: 'circ_0', type: 'circle', joints: ['c0'], radius: 25 });
    // Shape 3: open polyline (25,110) -> (105,140) -> (175,115)
    [['l0', 25, 110], ['l1', 105, 140], ['l2', 175, 115]].forEach(([id, x, y]) => sk.joints.set(id, { x, y }));
    sk.shapes.push(
      { id: 'diag_0', type: 'line', joints: ['l0', 'l1'] },
      { id: 'diag_1', type: 'line', joints: ['l1', 'l2'] },
    );
    state.doc = { w: 200, h: 160 };
    const red = makePlotColor('Red Fine', '#e11d48');
    const blue = makePlotColor('Blue Marker', '#2563eb');
    state.plotColors = [red, blue];

    const tpRed = makeToolpath('Box Outline', 'outline');
    tpRed.targetShapeIds = ['rect_0', 'rect_1', 'rect_2', 'rect_3'];
    tpRed.plotColorId = red.id;

    const tpBlue = makeToolpath('Circle Fill', 'fill');
    tpBlue.targetShapeIds = ['circ_0'];
    tpBlue.plotColorId = blue.id;
    tpBlue.fill = { pattern: 'hatch', angle: 45, spacing: 6, offset: 0 };

    const tpNone = makeToolpath('Loose Lines', 'outline');
    tpNone.targetShapeIds = ['diag_0', 'diag_1'];
    tpNone.plotColorId = null;

    const tpOff = makeToolpath('Disabled Op', 'outline');
    tpOff.targetShapeIds = ['diag_0'];
    tpOff.plotColorId = red.id;
    tpOff.export = false;

    state.toolpaths = [tpRed, tpBlue, tpNone, tpOff];
    state.settings.export_files = 'pen';

    document.querySelector('.sk-header-tab[data-tab="export"]').click();
    return window.__export.buildGcodeEntries();
  })`);

  await waitFor(`!!document.getElementById('exportPlotSvgBtn')`, 'Export plot file button mounted');
  const ui = await evalJs(`(() => {
    const g = document.getElementById('exportBtn');
    const s = document.getElementById('exportPlotSvgBtn');
    const gr = g.getBoundingClientRect(), sr = s.getBoundingClientRect();
    return {
      text: s.textContent.trim(),
      belowGcode: sr.top >= gr.bottom - 1,
      hasSidebarItem: !!document.querySelector('.sk-sidebar [data-action="download-svg"]'),
      hasPlotSvgSeam: typeof window.__export?.buildPlotSvg === 'function',
    };
  })()`);
  assert.equal(ui.text, 'Export plot file (.svg)', 'button label');
  assert.equal(ui.belowGcode, true, 'button sits under Export G-code (.zip)');
  assert.equal(ui.hasPlotSvgSeam, true, 'window.__export exposes buildPlotSvg');

  const dl = await takeDownload(() => evalJs(`document.getElementById('exportPlotSvgBtn').click()`));
  assert.equal(dl.name, 'plot.svg', 'downloaded file name is plot.svg');
  assert(dl.text.includes('width="200mm" height="160mm" viewBox="0 0 200 160"'), 'root svg dimensions match doc mm');
  assert(!dl.text.includes('transform='), 'no transform in plot.svg');
  assert(!dl.text.includes('<text'), 'no text in plot.svg');

  // Parse the downloaded SVG in the real browser DOMParser to verify valid standalone XML/SVG
  const parsed = await evalJs(`(() => {
    const doc = new DOMParser().parseFromString(${JSON.stringify(dl.text)}, 'image/svg+xml');
    const err = doc.querySelector('parsererror');
    if (err) return { error: err.textContent };
    const root = doc.documentElement;
    const groups = [...root.querySelectorAll(':scope > g')].map((g) => ({
      id: g.getAttribute('id'),
      penName: g.getAttribute('data-pen-name'),
      stroke: g.getAttribute('stroke'),
      fill: g.getAttribute('fill'),
      childTags: [...g.children].map((c) => c.tagName),
      polylines: [...g.querySelectorAll('polyline')].map((p) =>
        p.getAttribute('points').trim().split(/\\s+/).map((pt) => pt.split(',').map(Number))
      ),
    }));
    return { tag: root.tagName, width: root.getAttribute('width'), height: root.getAttribute('height'), viewBox: root.getAttribute('viewBox'), groups };
  })()`);
  assert(!parsed.error, 'plot.svg parses as valid XML/SVG: ' + parsed.error);
  assert.deepEqual([parsed.tag, parsed.width, parsed.height, parsed.viewBox], ['svg', '200mm', '160mm', '0 0 200 160']);
  assert.deepEqual(parsed.groups.map(g => [g.penName, g.stroke, g.fill]), [
    ['Red Fine', '#e11d48', 'none'],
    ['Blue Marker', '#2563eb', 'none'],
    ['No pen', '#000000', 'none'],
  ], 'groups, order, stroke, and fill match');
  assert.equal(parsed.groups.length, gcodeEntries.length, 'group count matches per-pen G-code');

  for (let i = 0; i < parsed.groups.length; i++) {
    const g = parsed.groups[i];
    assert(g.childTags.length > 0 && g.childTags.every(t => t === 'polyline'), `group ${g.penName}: only <polyline>`);
    const gcStrokes = parseGcodeStrokes(gcodeEntries[i].content);
    assert.equal(g.polylines.length, gcStrokes.length, `group ${g.penName}: polyline count matches G-code strokes`);
    for (let j = 0; j < g.polylines.length; j++) {
      assert.equal(g.polylines[j].length, gcStrokes[j].length, `group ${g.penName} poly ${j}: point count matches G-code`);
      for (let k = 0; k < g.polylines[j].length; k++) {
        const [sx, sy] = g.polylines[j][k];
        const [gx, gy] = gcStrokes[j][k];
        assert(Math.abs(sx - gx) <= 0.002, `group ${g.penName} poly ${j} pt ${k} x match (${sx} vs ${gx})`);
        assert(Math.abs(sy - (160 - gy)) <= 0.002, `group ${g.penName} poly ${j} pt ${k} y unflipped (${sy} vs ${160 - gy})`);
      }
    }
  }
  console.log(`penplotter: ok (plot.svg, ${dl.text.length} bytes, ${parsed.groups.map(g => `${g.penName}:${g.polylines.length}`).join(', ')})`);

  // Signed in on fake Drive: verify "Sketch Studio/Plot files/Plot Demo.svg" was written with the exact SVG
  const waitDriveFile = async (pred, what, ms = 8000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { if (pred()) return; await sleep(50); }
    throw new Error('timed out waiting for fake Drive: ' + what);
  };
  await waitDriveFile(
    () => [...fakeDrive.drive.files.values()].some(f => !f.trashed && f.appProperties?.skKind === 'plotfile' && f.name === 'Plot Demo.svg'),
    'Sketch Studio/Plot files/Plot Demo.svg'
  );
  const drivePlotFiles = [...fakeDrive.drive.files.values()].filter(f => !f.trashed && f.appProperties?.skKind === 'plotfile');
  assert.equal(drivePlotFiles.length, 1, 'fake Drive has 1 plot file');
  const dFile = drivePlotFiles[0];
  const dFolder = fakeDrive.drive.files.get(dFile.parents[0]);
  const dRoot = fakeDrive.drive.files.get(dFolder.parents[0]);
  assert.equal(dRoot.name, 'Sketch Studio', 'Drive root is Sketch Studio');
  assert.equal(dFolder.name, 'Plot files', 'Drive folder is Plot files');
  assert.equal(dFolder.appProperties.skKind, 'plotfiles', 'Drive folder skKind=plotfiles');
  assert.equal(dFile.name, 'Plot Demo.svg', 'Drive file is Plot Demo.svg');
  assert.equal(dFile.mimeType, 'image/svg+xml', 'Drive file mimeType is image/svg+xml');
  assert.equal(dFile.content, dl.text, 'Drive plot file content matches downloaded plot.svg');
  console.log(`penplotter drive: ok (Sketch Studio/${dFolder.name}/${dFile.name}, ${dFile.content.length} bytes)`);

  // ── 2. SketchStudio: Export plot file button is ABSENT ──
  await resetBufferLive(cdp);
  await navigate(`http://127.0.0.1:${port}/apps/sketchstudio/index.html`, 15000);
  await waitFor(`document.getElementById('svgCanvas')?.dataset.docReady === '1'`, 'SketchStudio ready');
  const studio = await evalJs(`(() => ({
    btn: !!document.getElementById('exportPlotSvgBtn'),
    anyPlotBtn: [...document.querySelectorAll('button')].some((b) => /export plot file|download plot file/i.test(b.textContent || '')),
  }))()`);
  assert.deepEqual(studio, { btn: false, anyPlotBtn: false }, 'SketchStudio must not show Export plot file button');
  console.log('sketchstudio: absent ok');
  console.log('plot-svg-1192-live: ok');
} finally {
  await close();
  fs.rmSync(dlDir, { recursive: true, force: true });
}
process.exit(0);
