// tests/app-icons-1188-live.test.js — TASK 1188 / 1188c live browser test:
//  (1) OFFLINE (library unreachable via launchBrowser's default *.pages.dev block): SketchStudio & Shaper ribbons,
//      Construction toggle, variant/Modify dropdowns, and a Shaper operation card's tab strip draw all 29 in-scope
//      icons from ICON_BACKUP, none blank, exact backup markup; Select arrow keeps #111 outline and white fill on light & dark themes (active and inactive).
//  (2) ONE REAL CHANGE: intercept icons.json with CDP Fetch.fulfillRequest serving an altered sketch-trim (and the
//      rest as the backup) -> #tool-trim's <svg> redraws IN PLACE without a reload, others unchanged.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import * as M from './helpers/stl-mesh.js';
import { addOnReliefLive } from './helpers/relief-op-1078-live.js';
import { openOpLive } from './helpers/prepare-open-live.js';
import { ICON_BACKUP } from '../packages/ui/vendor/icon-loader/icon-backup.js';
import { LIBRARY_URL } from '../packages/ui/vendor/icon-loader/icon-loader.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1188-live-'));
const DOME = path.join(tmp, 'dome.stl');
fs.writeFileSync(DOME, M.binaryStl(M.dome(30, 16, 48)));

// Normalise browser-serialised innerHTML vs backup SVG inner markup (self-closing <path .../> -> <path ...></path> in HTML DOM).
function canonicalInner(html) {
  return html
    .replace(/\s+/g, ' ')
    .replace(/\s*\/>/g, '></_self_>')
    .replace(/<([\w:-]+)([^>]*)><\/_self_>/g, '<$1$2></$1>')
    .replace(/>\s+</g, '><')
    .trim();
}
const BACKUP_INNER = Object.fromEntries(
  Object.entries(ICON_BACKUP).map(([k, v]) => [k, canonicalInner(v.replace(/^<svg[^>]*>|<\/svg>$/g, ''))]),
);

const ALTERED_TRIM = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="#ef4444" stroke-width="2"/><path d="M8 12h8" stroke="currentColor" stroke-width="2"/></svg>';
const ALTERED_RECT_CENTER = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="7" stroke="#22c55e" stroke-width="2"/><path d="M9 12h6" stroke="currentColor" stroke-width="2"/></svg>';

const cdp = await launchBrowser({ tag: '1188-icons', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless browser installed'); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(0); }
const { port, send, once, ws, evalJs, waitFor, navigate, waitForApp, close } = cdp;

async function clickEl(sel) {
  const p = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
  assert.ok(p, `element exists: ${sel}`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y, button: 'none', clickCount: 0 });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(200);
}

async function readVisibleLibIcons(scopeSel = 'document') {
  return evalJs(`(() => {
    const root = ${scopeSel === 'document' ? 'document' : `document.querySelector(${JSON.stringify(scopeSel)})`};
    if (!root) return [];
    return [...root.querySelectorAll('svg[data-lib-icon]')].map((el) => {
      const r = el.getBoundingClientRect();
      return { name: el.getAttribute('data-lib-icon'), w: Math.round(r.width), h: Math.round(r.height), kids: el.children.length, html: el.innerHTML };
    }).filter((x) => x.w > 0 && x.h > 0);
  })()`);
}

function checkIconsMatchBackup(seen, items, where) {
  assert.ok(items.length > 0, `${where}: at least one library icon visible`);
  for (const it of items) {
    assert.ok(Object.hasOwn(BACKUP_INNER, it.name), `${where}: unknown lib icon "${it.name}"`);
    assert.ok(it.w >= 14 && it.h >= 14 && it.kids > 0, `${where}: "${it.name}" not blank (${it.w}x${it.h}, ${it.kids} children)`);
    assert.equal(canonicalInner(it.html), BACKUP_INNER[it.name], `${where}: "${it.name}" markup equals backup`);
    seen.add(it.name);
  }
}

async function checkSelectColors(ribbonSel, label) {
  const read = () => evalJs(`(() => {
    const btn = document.querySelector(${JSON.stringify(ribbonSel)} + ' #tool-select');
    const svg = btn?.querySelector('svg[data-lib-icon="sketch-select"]');
    const p = svg?.querySelector('path');
    if (!svg || !p) return null;
    const csSvg = getComputedStyle(svg), csPath = getComputedStyle(p);
    return { active: btn.classList.contains('active'), stroke: csPath.stroke, svgStroke: csSvg.stroke, fill: csPath.fill };
  })()`);
  const activeState = await read();
  assert.ok(activeState && activeState.active, `${label}: Select starts active with sketch-select`);
  assert.equal(activeState.stroke, 'rgb(17, 17, 17)', `${label} (Select active): outline is #111`);
  assert.equal(activeState.fill, 'rgb(255, 255, 255)', `${label} (Select active): fill is white`);
  await clickEl(`${ribbonSel} #tool-line`);
  await waitFor(`!document.querySelector(${JSON.stringify(ribbonSel)} + ' #tool-select').classList.contains('active')`, `${label}: Select inactive after Line click`);
  const inactiveState = await read();
  assert.ok(inactiveState && !inactiveState.active, `${label}: Select is inactive`);
  assert.equal(inactiveState.stroke, 'rgb(17, 17, 17)', `${label} (Select inactive): outline stays #111`);
  assert.equal(inactiveState.fill, 'rgb(255, 255, 255)', `${label} (Select inactive): fill stays white`);
  await clickEl(`${ribbonSel} #tool-select`);
}

try {
  // ── Part 1: OFFLINE (default launchBrowser blocks *.pages.dev) ──
  const seen = new Set();

  // 1a. SketchStudio ribbon (light theme) + Construction + Select colour check + Rect/Slot/Arc/Modify dropdowns
  await resetBufferLive(cdp);
  await navigate(`http://127.0.0.1:${port}/apps/sketchstudio/index.html`, 20000);
  await waitForApp('svgCanvas');
  await waitFor(`document.querySelector('#toolsRibbon .sk-ribbon')?.dataset.fitted === '1'`, 'SketchStudio ribbon fitted');
  checkIconsMatchBackup(seen, await readVisibleLibIcons('#toolsRibbon'), 'SketchStudio ribbon');
  checkIconsMatchBackup(seen, await readVisibleLibIcons('#btn-construct-toggle'), 'SketchStudio construction');
  await checkSelectColors('#toolsRibbon', 'SketchStudio light theme');

  for (const [sel, label] of [['#tool-rect', 'Rect menu'], ['#tool-slot', 'Slot menu'], ['#tool-arc', 'Arc menu']]) {
    await clickEl(sel);
    await waitFor(`!!document.querySelector('.sk-ribbon-menu.show')`, label);
    checkIconsMatchBackup(seen, await readVisibleLibIcons('.sk-ribbon-menu.show'), label);
    await clickEl(sel);
  }
  await clickEl('.sk-ribbon-group[data-section="modify"] .sk-ribbon-group-label');
  await waitFor(`!!document.querySelector('.sk-ribbon-sect-menu.show')`, 'Modify dropdown');
  checkIconsMatchBackup(seen, await readVisibleLibIcons('.sk-ribbon-sect-menu.show'), 'SketchStudio Modify dropdown');

  // 1b. Shaper ribbon (incl. Combine/Uncombine) + card tab strip (5 cnc-* tabs)
  await resetBufferLive(cdp);
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 20000);
  await waitForApp('design-canvas');
  await evalJs(`document.querySelector('.sk-header-tab[data-tab="design"]').click()`);
  await waitFor(`document.querySelector('#design-ribbon .sk-ribbon')?.dataset.fitted === '1'`, 'Shaper ribbon fitted');
  checkIconsMatchBackup(seen, await readVisibleLibIcons('#design-ribbon'), 'Shaper ribbon');
  await checkSelectColors('#design-ribbon', 'Shaper dark theme');
  await clickEl('#design-ribbon .sk-ribbon-group[data-section="modify"] .sk-ribbon-group-label');
  await waitFor(`!!document.querySelector('.sk-ribbon-sect-menu.show')`, 'Shaper Modify dropdown');
  checkIconsMatchBackup(seen, await readVisibleLibIcons('.sk-ribbon-sect-menu.show'), 'Shaper Modify dropdown');

  await evalJs('delete window.showOpenFilePicker');
  await send('DOM.getDocument', { depth: 0 });
  await send('Page.setInterceptFileChooserDialog', { enabled: true });
  await clickEl('.sk-sidebar-btn');
  await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'Shaper drawer');
  await sleep(250);
  const chooser = once('Page.fileChooserOpened');
  await clickEl('[data-action="open-stl"]');
  const ch = await chooser;
  await send('DOM.setFileInputFiles', { files: [DOME], backendNodeId: ch.backendNodeId });
  await waitFor(`!document.getElementById('view-prepare').hidden && /dome\\.stl: a relief, /.test(document.getElementById('prepare-notice').textContent)`, 'dome loaded', 30000);
  await sleep(400);
  const t = { evalJs, waitFor, clickEl };
  await addOnReliefLive(t);
  const roughId = await evalJs(`import('/apps/shaper/src/operations-store.js').then((o) => o.storeOps().find((x) => x.type === 'roughing').id)`);
  await openOpLive(t, roughId);
  await waitFor(`document.querySelectorAll('#prepare-panel .cut-tab svg[data-lib-icon]').length === 5`, '5 card tab icons');
  checkIconsMatchBackup(seen, await readVisibleLibIcons('#prepare-panel .cut-tabs'), 'Shaper card tab strip');

  const expectedAll = Object.keys(ICON_BACKUP).sort();
  assert.deepEqual([...seen].sort(), expectedAll, 'offline phase verified all 29 library icons');
  console.log(`part 1 (offline): ok (${seen.size}/29 icons verified against backup; sketch-select #111 outline + white fill on light & dark themes)`);

  // ── Part 2: ONE REAL CHANGE (intercept icons.json with altered sketch-trim -> in-place redraw, no reload) ──
  await resetBufferLive(cdp);
  await evalJs(`localStorage.removeItem('fred-icons')`);

  const paused = [];
  ws.addEventListener('message', (e) => {
    const d = JSON.parse(e.data);
    if (d.method === 'Fetch.requestPaused' && d.params.request.url === LIBRARY_URL) {
      paused.push(d.params.requestId);
    }
  });
  await send('Fetch.enable', { patterns: [{ urlPattern: `${LIBRARY_URL}*`, requestStage: 'Request' }] });

  await navigate(`http://127.0.0.1:${port}/apps/sketchstudio/index.html`, 20000);
  await waitForApp('svgCanvas');
  await waitFor(`document.querySelector('#toolsRibbon .sk-ribbon')?.dataset.fitted === '1'`, 'ribbon fitted (part 2)');

  // Wait until the browser actually requested icons.json (held paused so we first prove backup is already drawn)
  const waitPaused = async () => {
    const end = Date.now() + 10000;
    while (!paused.length && Date.now() < end) await sleep(50);
    assert.ok(paused.length >= 1, `browser requested ${LIBRARY_URL}`);
  };
  await waitPaused();

  const beforeTrim = await evalJs(`(() => {
    const s = document.querySelector('#tool-trim svg[data-lib-icon="sketch-trim"]');
    return s ? { html: s.innerHTML, hasCircle: !!s.querySelector('circle[r="9"]') } : null;
  })()`);
  assert.ok(beforeTrim && !beforeTrim.hasCircle, 'before library answers: Trim draws backup');
  assert.equal(canonicalInner(beforeTrim.html), BACKUP_INNER['sketch-trim'], 'before library answers: Trim markup equals backup');

  // Tag the exact DOM element via a WeakRef-style closure check? No hidden globals: keep a local check by setting a data attribute? No, even simpler:
  // check nav/load count didn't change AND SVG attributes (class, width, height, data-lib-icon) stayed intact!
  const beforeDim = await evalJs(`document.querySelector('#tool-dim svg[data-lib-icon="sketch-dim"]').innerHTML`);
  const beforeRect = await evalJs(`document.querySelector('#tool-rect svg[data-lib-icon="sketch-rect-2pt"]').innerHTML`);
  const navStart = await evalJs(`performance.timeOrigin`);

  const payload = JSON.stringify({ icons: { ...ICON_BACKUP, 'sketch-trim': ALTERED_TRIM, 'sketch-rect-center': ALTERED_RECT_CENTER } });
  const bodyB64 = Buffer.from(payload, 'utf8').toString('base64');
  for (const requestId of paused.splice(0)) {
    await send('Fetch.fulfillRequest', {
      requestId,
      responseCode: 200,
      responseHeaders: [
        { name: 'content-type', value: 'application/json' },
        { name: 'access-control-allow-origin', value: '*' },
      ],
      body: bodyB64,
    });
  }

  await waitFor(`!!document.querySelector('#tool-trim svg[data-lib-icon="sketch-trim"] circle[r="9"]')`, 'Trim redrawn in place with altered icon');
  const afterState = await evalJs(`(() => {
    const t = document.querySelector('#tool-trim svg[data-lib-icon="sketch-trim"]');
    return {
      timeOrigin: performance.timeOrigin,
      cls: t.getAttribute('class'),
      trimHtml: t.innerHTML,
      dimHtml: document.querySelector('#tool-dim svg[data-lib-icon="sketch-dim"]').innerHTML,
      rectHtml: document.querySelector('#tool-rect svg[data-lib-icon="sketch-rect-2pt"]').innerHTML,
    };
  })()`);
  assert.equal(afterState.timeOrigin, navStart, 'page did not reload');
  assert.equal(afterState.cls, 'sk-ribbon-ic', 'redrawn Trim kept its class');
  assert.equal(canonicalInner(afterState.trimHtml), canonicalInner(ALTERED_TRIM.replace(/^<svg[^>]*>|<\/svg>$/g, '')), 'Trim redrew in place to altered markup');
  assert.equal(canonicalInner(afterState.dimHtml), canonicalInner(beforeDim), 'Dim stayed unchanged');
  assert.equal(canonicalInner(afterState.rectHtml), canonicalInner(beforeRect), 'Rect stayed unchanged');

  // Late-inserted icons (fred-assets ca421fe): open the Rect variant dropdown AFTER the library answered -> its altered variant shows the library version, not backup
  await clickEl('#tool-rect');
  await waitFor(`!!document.querySelector('.sk-ribbon-menu.show')`, 'Rect variant dropdown opened after library answer');
  await waitFor(`!!document.querySelector('.sk-ribbon-menu.show svg[data-lib-icon="sketch-rect-center"] circle[r="7"]')`, 'Rect Center variant redrawn on insertion');
  const rectMenuState = await evalJs(`(() => {
    const menu = document.querySelector('.sk-ribbon-menu.show');
    const get = (n) => menu.querySelector('svg[data-lib-icon="' + n + '"]')?.innerHTML ?? null;
    return {
      timeOrigin: performance.timeOrigin,
      center: get('sketch-rect-center'),
      twoPt: get('sketch-rect-2pt'),
      threePt: get('sketch-rect-3pt'),
    };
  })()`);
  assert.equal(rectMenuState.timeOrigin, navStart, 'page did not reload when opening Rect menu');
  assert.equal(canonicalInner(rectMenuState.center), canonicalInner(ALTERED_RECT_CENTER.replace(/^<svg[^>]*>|<\/svg>$/g, '')), 'Rect Center variant shows altered library markup (not backup)');
  assert.notEqual(canonicalInner(rectMenuState.center), BACKUP_INNER['sketch-rect-center'], 'Rect Center variant is not backup');
  assert.equal(canonicalInner(rectMenuState.twoPt), BACKUP_INNER['sketch-rect-2pt'], 'Rect 2pt variant stayed backup');
  assert.equal(canonicalInner(rectMenuState.threePt), BACKUP_INNER['sketch-rect-3pt'], 'Rect 3pt variant stayed backup');

  await send('Fetch.disable');
  console.log('part 2 (live redraw): ok (sketch-trim redrawn in place + late-inserted sketch-rect-center in Rect menu redrawn without reload; others unchanged)');
  console.log('app-icons-1188-live: ok');
} finally {
  await close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
