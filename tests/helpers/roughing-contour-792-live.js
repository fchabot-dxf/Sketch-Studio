// tests/helpers/roughing-contour-792-live.js — TASK 792 (TASK 1088: was tests/roughing-contour-792-live.test.js, ~47 s alone; now
// tests/roughing-contour-792-desktop-live.test.js and -phone-live.test.js, every check unchanged): ROUGHING + CONTOUR on an STL part in the real Shaper page (web mode), real clicks / touches.
// The part (built here, tests/helpers/stl-mesh.js): a RELIEF, a dome (R 20 mm, 20 mm high) on a sloped skirt (R 20 -> 30 mm over the last 4 mm): its
// levels change at every step (no flat shoulder, so the STL gives ONE region: the outline). `node tests/roughing-contour-792-live.test.js <file.stl>` runs the same steps on another STL (the owner's rose, local evidence only: its
// numbers are printed, the relief's own counts are not asserted).
//  TASK 807: an STL opens as a RELIEF (TASK 1078: in no operation; its ONE Roughing (Terraces) on its work area added from the toolbar); the run also switches the Layout to Nested and reviews it
//  (screenshots <name>-nested-review-*.png) and prints the Operations count. `node tests/roughing-contour-792-live.test.js <file.stl> [name]`.
//  TASK S3: a press on the outline shows no card (its row lit); the types are the operations toolbar's buttons (#op-type-<id>; on a phone one may be in its dropdown).
//  DESKTOP 1280 x 800: the drawer's Open STL -> the part (TASK 1078: its Roughing added from the toolbar) -> TASK S2: the outline pressed: the type menu (Contour in it) -> the Roughing operation
//   opened (its list row, Edit): its card (Depth, Finish allowance 0, Step depth, bit) -> the bit 1/4 in -> OK -> the outline, Contour in the type menu: a NEW Contour
//   operation, open: its card (its Depth, step 0.25, 1/8 in, ball nose) -> OK -> the Operations list (two operations under two bit headings, the Contour after the
//   Roughing) -> the 3D Review (levels, zoomed top + angled screenshots); the time of each OK printed (TIMINGS roughingOk / contourOk)
//   -> Generate Shaper SVG (the roughing pockets at their levels with the 1/4 in bit, the contour passes with the 1/8 in bit).
//  G (both): Prepare draws the part's HEIGHT MAP (#core/height-map.js: one PNG image) under every cut layer, no pointer events; a drawn design has none.
//  PHONE 390 x 844 (touch): the same up to the Operations list and the Review.
// No console error / page exception. Screenshots (.evidence/792/<name>-*.png).
// TASK 1153 (owner's settings audit): the cards lost the Layout, Order, boundary Tool, Min terrace width, Smoothing and Split into files rows (and a relief Contour's
// Walls row): the expected row lists drop them; the Roughing's Nested layout is set as a saved design holds it (in the store, the operation open, then its OK). The relief
// Contour's Adaptive heights box stays (owner), with its Step depth and Ridge between passes rows on the Tool tab (TASK 1153 PART 3).
import { cardNoteLive, rowWordsLive } from '../op-row-1153-live.js'; // TASK 1153: the card's notes section is gone: its words are cut-plan.js's note functions' (or the operation's row)
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchBrowser, sleep } from './cdp-browser.js';
import { touchGestures } from './touch-gestures.js';
import { resetBufferLive } from './reset-buffer.js';
import * as M from './stl-mesh.js';
import { openOpLive, okLive, previewLive } from './prepare-open-live.js'; // TASK S2: an operation is opened, changed, confirmed; TASK 817: its Preview
import { addOnReliefLive } from './relief-op-1078-live.js'; // TASK 1078: a relief part's Roughing added as the user does
import { REVIEW_BUILT } from './review-built.js'; // TASK 880: the 3D build is waited for through lastBuild (no build line on screen)
import { pressExportAction } from './export-actions.js'; // TASK 880: the Export actions are the header's (the drawer's on a phone)
import { CARD_TYPE_JS } from './card-type.js'; // TASK 1105: the card's title names the type (no cut type row)
import { pickBitLive } from '../bits-1111.js'; // TASK 1111: a bit of My bits picked in the card
import { pickOpenLive } from '../bits-1111.js'; // TASK 1111: a new operation picks a bit

const EVIDENCE_DIR = path.resolve('.evidence/792');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-792-'));
// the relief: dome rings (apex down to its base at z 4) then the skirt down to R 30 at z 0, 64 sides each
const relief = () => {
  const outer = [];
  for (let i = 1; i <= 24; i++) { const a = (Math.PI / 2) * (i / 24); outer.push({ z: 4 + 20 * Math.cos(a), pts: M.circle(30, 30, 20 * Math.sin(a), 64) }); }
  outer.push({ z: 0, pts: M.circle(30, 30, 30, 64) });
  return M.lofted({ outer, apex: [30, 30, 24] });
};
const OWN = process.argv[2] ? path.resolve(process.argv[2]) : null;
const STL = OWN || path.join(tmp, 'relief.stl');
if (!OWN) fs.writeFileSync(STL, M.binaryStl(relief()));
const NAME = OWN ? path.basename(OWN, '.stl') : 'relief';

/** ONE part, `part` 'desktop' (1280 x 800: the stage, the operations, the export) or 'phone' (390 x 844, touch), in its own browser. */
export async function roughingContourPhase(part) {
  const cdp = await launchBrowser({ tag: '792-rough-' + part, width: 1280, height: 800 });
  if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); return false; }
  const { port, send, once, ws, evalJs, waitFor, waitForApp, navigate, close } = cdp;
  const dlDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-792-dl-'));
  const problems = [];
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') problems.push('exception: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 400));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + JSON.stringify(m.params.args.map((a) => a.value ?? a.description)).slice(0, 400));
  });
  const shot = async (name, sels = null) => {
    let clip = null;
    if (sels) clip = await evalJs(`(() => { const rs = ${JSON.stringify([].concat(sels))}.map((q) => document.querySelector(q).getBoundingClientRect());
      const x = Math.max(0, Math.min(...rs.map((r) => r.left)) - 8), y = Math.max(0, Math.min(...rs.map((r) => r.top)) - 8);
      return { x, y, width: Math.max(...rs.map((r) => r.right)) + 8 - x, height: Math.max(...rs.map((r) => r.bottom)) + 8 - y, scale: 1 }; })()`);
    const { data } = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip } : {}) });
    fs.writeFileSync(path.join(EVIDENCE_DIR, `${NAME}-${name}`), Buffer.from(data, 'base64'));
    console.log('screenshot ' + path.join(EVIDENCE_DIR, `${NAME}-${name}`));
  };
  let touch = false;
  const press = async (x, y) => {
    if (touch) {
      const finger = touchGestures(send, { id: 0 }); // TASK 1064: a finger gesture is sent whole (tests/helpers/touch-gestures.js)
      await finger.tap({ x, y }, 40); await sleep(350);
      return;
    }
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', clickCount: 0 });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(150);
  };
  const clickEl = async (sel) => {
    await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (e && e.scrollIntoView) e.scrollIntoView({ block: 'nearest' }); })()`);
    const p = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect();
      const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const hit = document.elementFromPoint(x, y);
      return { x, y, onTop: !!hit && (hit === e || e.contains(hit)) }; })()`);
    assert.ok(p && p.onTop, `${sel} is on screen and not covered: ${JSON.stringify(p)}`);
    await press(p.x, p.y);
  };
  // TASK S2: an operation is opened (its list row, then Edit) and confirmed (OK) through the page's own buttons (tests/helpers/prepare-open-live.js)
  const t = { evalJs, waitFor, clickEl };
  const opOf = (type) => evalJs(`import('/apps/shaper/src/operations-store.js').then((m) => m.storeOps().find((o) => o.type === ${JSON.stringify(type)}).id)`);
  const plan = () => evalJs(`import('/tests/helpers/plan-v2.js').then((m) => [...m.V2_PLAN.entries()].map(([k, r]) => (k.startsWith('contour:') ? 'contour:' : '') + r.cutType))`);
  const outlineKey = () => evalJs(`import('/tests/helpers/plan-v2.js').then((m) => [...m.V2_PLAN.entries()].find(([, r]) => r.levels)[0])`);
  const openStage = async (id) => { // desktop: the header's stage tab; a phone has no header: the drawer's stage button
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
    const t0 = Date.now();
    await send('DOM.setFileInputFiles', { files: [STL], backendNodeId: ch.backendNodeId });
    await waitFor(`!document.getElementById('view-prepare').hidden && document.getElementById('prepare-notice').textContent.includes(': a relief, ')`, what + ': the import notice', 120000);
    const ms = Date.now() - t0;
    console.log(`${what}: open STL -> notice ${ms} ms: ${await evalJs(`document.getElementById('prepare-notice').textContent`)}`);
    await sleep(400);
    return ms;
  };
  // the outline: a press on its edge, at the first of its vertices (top-most first) that is on the canvas, not under a panel
  const pressOutline = async () => {
    const p = await evalJs(`import('/tests/helpers/plan-v2.js').then((m) => { const k = [...m.V2_PLAN.entries()].find(([, r]) => r.levels)[0];
      const { loops } = m.loopsWithPolygons(window.__designController.state); const l = loops.find((x) => 'loop:' + x.id === k); const poly = l.polygon;
      const svg = document.getElementById('prepare-canvas'), M = svg.getScreenCTM();
      for (const q of [...poly].sort((a, b) => a.y - b.y)) { const pt = svg.createSVGPoint(); pt.x = q.x; pt.y = q.y; const s = pt.matrixTransform(M); const x = Math.round(s.x), y = Math.round(s.y);
        const hit = document.elementFromPoint(x, y); if (hit && svg.contains(hit) && x > 60 && y > 60 && x < innerWidth - 60 && y < innerHeight - 60) return { x, y }; } // away from the edges (a phone's drawer handle)
      return null; })`);
    assert.ok(p, 'a point of the outline on the canvas');
    console.log('outline press at ' + JSON.stringify(p));
    await press(p.x, p.y);
    // TASK S3: a press SELECTS the outline and shows NO card: the rows of its operations are lit (the Roughing's)
    await waitFor(`window.__prepareView.selection.size > 0 && document.querySelector('#prepare-panel .cut-card').hidden`, 'the outline selected (its operation\'s row lit, no card)'); // TASK 1132: a canvas tap selects the shape only; no row is lit any more (S2's highlight retired)
  };
  // TASK S3: the operations toolbar's button (on a phone held upright a type that does not fit is in the Operations section's dropdown)
  const toolbarPick = async (id) => {
    if (await evalJs(`!document.getElementById('op-type-${id}').hidden`)) { await clickEl(`#op-type-${id}`); await pickOpenLive({ evalJs }); return; } // TASK 1111: its bit
    await clickEl('#prepare-ribbon .sk-ribbon-group[data-section="operations"] button.sk-ribbon-group-label');
    await waitFor(`document.querySelector('.sk-ribbon-sect-menu').classList.contains('show')`, 'the Operations dropdown');
    await clickEl(`.sk-ribbon-sect-item[data-id="op-type-${id}"]`);
    await pickOpenLive({ evalJs }); // TASK 1111: its bit
  };
  const tab = async (id) => { await clickEl(`.cut-tab[data-tab="${id}"]`); await waitFor(`document.querySelector('.cut-tab[data-tab="${id}"]').classList.contains('is-active')`, `the ${id} tab`); }; // TASK 810: the Roughing / Contour cards are tabbed
  const rows = () => evalJs(`[...document.querySelectorAll('#prepare-panel .cut-rows .cut-row')].filter((r) => r.style.display !== 'none' && !('off' in r.dataset)).map((r) => r.dataset.row || r.dataset.param)`);
  const ops = () => evalJs(`[...document.querySelectorAll('#prepare-ops .ops-tool, #prepare-ops .ops-row')].map((e) => e.classList.contains('ops-tool') ? '# ' + e.textContent : e.querySelector('.ops-name').textContent + ' | ' + e.querySelector('.ops-sub').textContent)`);
  const review = async (what) => {
    const t0 = Date.now();
    await openStage('review');
    await waitFor(REVIEW_BUILT, what + ': the Review built', 180000);
    const ms = Date.now() - t0;
    const info = await evalJs(`document.getElementById('review-info').textContent`);
    console.log(`${what}: Review ${ms} ms: ${info.slice(0, 300)}`);
    await sleep(600);
    return { ms, info };
  };
  const zoomReview = async (top, steps = 3) => {
    const c = await evalJs(`(() => { const r = document.getElementById('review-canvas-host').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
    await clickEl(top ? '#review-top' : '#review-reset');
    if (!touch) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c.x, y: c.y, button: 'none', clickCount: 0 });
      for (let i = 0; i < steps; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: c.x, y: c.y, deltaX: 0, deltaY: -300 }); await sleep(150); }
    }
    await sleep(500);
  };

  const timings = {};
  const roughNotes = {}; // TASK 1143: each phase's Roughing note (the desktop's export is checked against it)
  async function phase(what) {
    timings[what] = {};
    timings[what].open = await openStl(what);
    assert.deepStrictEqual(await plan(), [], what + ': TASK 1078: the STL (a relief, TASK 807) opens in no operation');
    // G: the HEIGHT MAP under the cut lines (always shown for a part with levels; TASK 1078: read from the part, so shown in no operation): one image, the first layer of the canvas, never taking a press
    const hm = await evalJs(`(() => { const svg = document.getElementById('prepare-canvas'), g = svg.querySelector('#prepare-heightmap-group'), im = g && g.querySelector('image');
      const kids = [...svg.children].map((c) => c.id || c.tagName); return { images: g ? g.querySelectorAll('image').length : 0, under: kids.indexOf('prepare-heightmap-group') < kids.indexOf('prepare-world-group') && kids.indexOf('prepare-heightmap-group') < kids.indexOf('prepare-cut-group'),
        png: !!im && im.getAttribute('href').startsWith('data:image/png;base64,'), pe: im && im.getAttribute('pointer-events') }; })()`);
    console.log(`${what}: height map ${JSON.stringify(hm)}`);
    assert.deepStrictEqual(hm, { images: 1, under: true, png: true, pe: 'none' }, what + ': the height map: one PNG under the edges and the cut layers, no pointer events');
    await waitFor(`document.getElementById('prepare-notice').hidden`, what + ': the import notice gone', 10000); // (it covers the canvas on a phone)
    await addOnReliefLive(t, 'roughing'); // TASK 1078: its Roughing added as the user does
    assert.deepStrictEqual(await plan(), ['roughing'], what + ': ONE Roughing (the user’s)');
    await shot(`${what}-heightmap.png`, '#prepare-canvas');
    // TASK S2 (docs/OPERATIONS-MODEL.md 9.1-9.3): a press on the outline only SELECTS it; TASK S3: no card, the types are the operations toolbar's buttons (every type, the Contour one of them)
    await pressOutline();
    const menu = await evalJs(`[...document.querySelectorAll('#prepare-ribbon .sk-ribbon-group[data-section="operations"] .sk-ribbon-btn')].map((b) => b.id.replace('op-type-', ''))`);
    assert.deepStrictEqual(menu, ['exterior', 'interior', 'pocket', 'online', 'guide', 'stock', 'roughing', 'contour'] /* TASK S3: CUT_TYPES' order */, what + ': the toolbar: every type, Roughing and Contour among them');
    // the STL's Roughing operation OPENED (its list row, then Edit): its card
    let t0 = Date.now();
    await openOpLive(t, await opOf('roughing'));
    await waitFor(`${CARD_TYPE_JS} === 'Roughing'`, what + ': the Roughing card', 60000);
    timings[what].roughing = Date.now() - t0;
    // TASK 1172 (owner ruling): Step depth and Stock to leave: sides, floor are the Passes tab's FIRST rows (the card's rows in its order, every tab: the Heights rows, then
    // those three, then the Geometry, Supports and Tool rows, then the rest of Passes); TASK 1164 (bc77cebc): a relief Roughing's Split into files row is back (Passes)
    assert.deepStrictEqual(await rows(), ['cutDepth', 'topDepth', 'stepDepth', 'stockSides', 'stockFloor', 'boundary', 'boundaryOffset', 'supports', 'bit', 'splitFiles', 'restMachining'] /* TASK 1154: Stock to leave (sides, floor) replaces the Floor / Finish allowance and Offset rows; Only cut what is left (Passes) */ /* TASK 1153 PART 3: the Step depth right under the Tool row */ /* TASK 1111: no Custom diameter / shape rows */ /* TASK 842: the Bit row; TASK 1122: Supports (its rows greyed while Off) */ /* TASK 1153: no Layout, Order, boundary Tool, Min terrace width, Smoothing or Split into files rows */, what + ': the Roughing card of a part with levels (its Boundary and Clear around part; TASK 810: its Heights; TASK S2: one Depth, no Contour row)');
    await tab('tool');
    assert.strictEqual(await evalJs(`document.querySelector('.cut-stock-sides').value`), '0', what + ': allowance 0 (TASK 1154: its Stock to leave: sides)');
    await pickBitLive({ evalJs, waitFor, clickEl }, 'em-1-4in'); // TASK 1111: the 1/4 in end mill of My bits (no diameter presets)
    await waitFor(`document.querySelector('.cut-bit-cur').textContent === '1/4 in end mill'`, what + ': the 1/4 in bit');
    await evalJs(`(() => { const i = document.querySelector('#prepare-panel .cut-step-depth'); i.value = '1'; i.dispatchEvent(new Event('change')); })()`); // (TASK 1104: a Roughing picking a bit takes its step depth, its diameter: the 1 mm step it had typed again)
    // TASK 817: the open operation's new paths (and the levels note they carry) are made on request: the card's Preview, in the background
    await previewLive({ clickEl, waitFor }, what + ': the preview of the 1/4 in bit');
    await tab('passes');
    const note = await cardNoteLive({ evalJs }); // TASK 1153: the card's notes section is gone: the levels' words are cut-plan.js levelsNoteItems'
    console.log(`${what}: Roughing note ${JSON.stringify(note)}`);
    roughNotes[what] = note;
    assert.ok(note.some((n) => /^Roughing: \d+ levels?, /.test(n)), what + ': the note: its levels');
    await shot(`${what}-roughing-card.png`, '#prepare-panel .cut-card');
    await shot(`${what}-heightmap-selected.png`, '#prepare-canvas'); // the outline's operation open over the height map: its band, edges and chip on top
    t0 = Date.now();
    await okLive(t); // OK: the Roughing's change confirmed (ONE undo step), its derivations rebuilt
    timings[what].roughingOk = Date.now() - t0;
    // the CONTOUR, an operation of its own (TASK S2): the outline selected, the toolbar's Contour (TASK S3) = a NEW operation, open
    await pressOutline();
    t0 = Date.now();
    await toolbarPick('contour');
    await waitFor(`${CARD_TYPE_JS} === 'Contour' && !document.querySelector('#prepare-panel .cut-actions').hidden`, what + ': the new Contour operation, open', 60000);
    timings[what].contour = Date.now() - t0;
    await pickBitLive({ evalJs, waitFor, clickEl }, 'bn-1-8in'); // TASK 1111: the 1/8 in ball nose (a Contour has no default bit any more: it asks)
    const crows = await rows();
    console.log(`${what}: the Contour card ${JSON.stringify(crows)}`);
    assert.deepStrictEqual([crows, await evalJs(`[document.querySelector('.cut-step-depth').value, document.querySelector('.cut-bit-cur').textContent]`)],
      [['cutDepth', 'topDepth', 'stepDepth', 'stockSides', 'stockFloor', 'bit', 'adaptiveHeights', 'leftover', 'splitFiles', 'restMachining'] /* TASK 1172 (owner rulings): Step depth, Stock to leave first on Passes; Adaptive heights OFF by default for every project: no Minimum step row, the Ridge between passes live (1a300f7b); TASK 1164: Split into files */ /* TASK 1154: the Step depth live (the widest spacing), its Minimum step; Stock to leave instead of the Floor allowance and Offset; Only cut what is left */ /* TASK 1111: no Custom diameter / shape rows */ /* TASK 1075: the Offset */ /* TASK 1124: a relief Contour's Adaptive heights (on: its Step depth greyed, its Leftover live) */ /* TASK 1153: no Walls (a relief), Smoothing or Split into files rows; Adaptive heights, the Step depth and the Ridge between passes under the Tool row */, ['0.25', '1/8 in ball nose']],
      what + ': the Contour card (its Heights, then its Offset, its bit, Adaptive heights and its Ridge between passes)');
    await shot(`${what}-contour-card.png`, '#prepare-panel .cut-card');
    // this test reads the Contour of before (its Step depth 0.25, Adaptive heights off): TASK 1172 (owner ruling on 1a300f7b, every project): a new Contour starts with
    // Adaptive heights OFF, so no press (TASK 1124 had it on: the box was pressed off here)
    assert.strictEqual(await evalJs(`document.querySelector('#prepare-panel .cut-adaptive-heights').checked`), false, what + ': the new Contour: Adaptive heights off (the default)');
    await waitFor(`import('/apps/shaper/src/operations-store.js').then((m) => m.storeOps().some((o) => o.type === 'contour' && o.settings.adaptiveHeights === false))`, what + ': Adaptive heights off');
    t0 = Date.now();
    await okLive(t); // OK: the new Contour confirmed, its passes derived
    timings[what].contourOk = Date.now() - t0;
    const list = await ops();
    console.log(`${what}: Operations ${JSON.stringify(list)}`);
    const iR = list.findIndex((x) => x.startsWith('Roughing')), iC = list.findIndex((x) => x.startsWith('Contour'));
    assert.ok(iR >= 0 && iC > iR, what + ': the Contour after the Roughing');
    // TASK 1132 (owner 2026-12-06): Prepare's list has no bit-change heading rows; each row's second line names its bit (TASK 1111: the picked bits' names)
    assert.ok(list[iR].includes('| 1/4 in end mill · ') && list[iC].includes('| 1/8 in ball nose · '), what + ': each row names its own bit: ' + JSON.stringify(list));
    assert.ok(/levels?$/.test(list[iR]) && /levels?$/.test(list[iC]), what + ': the rows say their levels');
    await shot(`${what}-operations.png`, '#prepare-ops');
    await shot(`${what}-prepare.png`);
    const r = await review(what);
    timings[what].review = r.ms;
    assert.ok(await evalJs(`import('/apps/shaper/src/main.js').then((m) => m.currentReviewView().lastBuild.levels > 0)`) && !/\d+ levels?/.test(r.info), what + ': the Review has levels (its build; TASK 1153 PART 8: the info line no longer repeats the levels note)');
    await zoomReview(true);
    await shot(`${what}-review-top.png`, '#review-canvas-host');
    await zoomReview(false);
    await shot(`${what}-review-angled.png`, '#review-canvas-host');
    // TASK 807: the Nested layout, reviewed too
    await openStage('prepare');
    await openOpLive(t, await opOf('roughing')); // TASK S2: the Roughing operation opened
    // TASK 1153: no Layout row any more: Nested set as a saved design holds it (the store), then the operation's OK generates it
    await evalJs(`import('/apps/shaper/src/operations-store.js').then((m) => { const o = window.__prepareView.activeOp(); m.setOpSettings(o, { ...o.settings, roughLayout: 'nested' }); return true; })`);
    await waitFor(`import('/apps/shaper/src/operations-store.js').then((m) => m.storeOps().some((o) => o.type === 'roughing' && o.settings.roughLayout === 'nested'))`, what + ': Nested', 60000);
    await okLive(t);
    const listN = await ops();
    console.log(`${what}: Operations (Nested) ${JSON.stringify(listN)}`);
    timings[what].operations = list.filter((x) => !x.startsWith('# ')).length;
    const rn = await review(what + ' nested');
    timings[what].reviewNested = rn.ms;
    await zoomReview(true);
    await shot(`${what}-nested-review-top.png`, '#review-canvas-host');
    await zoomReview(false);
    await shot(`${what}-nested-review-angled.png`, '#review-canvas-host'); // (the export below is the Nested layout's)
  }

  try {
    await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dlDir });
    if (part === 'desktop') {
      await resetBufferLive(cdp);
      await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000);
      await waitForApp('design-canvas'); await sleep(600);
      await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('DOC_UNIT', 'mm'))`);
      // a drawn design has no height map
      await openStage('prepare');
      assert.strictEqual(await evalJs(`document.querySelectorAll('#prepare-heightmap-group image').length`), 0, 'a drawn (empty) design: no height map');
      await phase('desktop');
      // Generate Shaper SVG: the roughing pockets (1/4 in) and the contour passes (1/8 in)
      const t0 = Date.now();
      await pressExportAction({ evalJs, waitFor }, clickEl, 'btn-generate-svg');
      let svgFile = null;
      for (let i = 0; i < 600 && !svgFile; i++) { const f = fs.readdirSync(dlDir).find((n) => n.endsWith('.svg')); if (f) svgFile = path.join(dlDir, f); else await sleep(100); }
      assert.ok(svgFile, 'the export downloaded');
      timings.desktop.generate = Date.now() - t0;
      const svg = fs.readFileSync(svgFile, 'utf8');
      fs.writeFileSync(path.join(EVIDENCE_DIR, `${NAME}-export.svg`), svg);
      let g = '';
      const raw = svg.split('\n').flatMap((line) => { if (/^\s*<g[ >]/.test(line)) { g = line; return []; } if (/^\s*<\/g>/.test(line)) { g = ''; return []; } const m = /<(path|circle) ([^>]*?)\/>/.exec(line); return m ? [m[2] + ' ' + g] : []; });
      const els = raw.map((a) => `${(/shaper:cutType="([^"]+)"/.exec(a) || [])[1]}@${(/shaper:toolDia="([^"]+)"/.exec(a) || [])[1]}`);
      const roughDepths = [...new Set(raw.filter((a) => /shaper:toolDia="6\.350 mm"/.test(a)).map((a) => parseFloat((/shaper:cutDepth="([^"]+)"/.exec(a) || [])[1])))].sort((a, b) => a - b);
      const count = (k) => els.filter((e) => e === k).length;
      console.log(`desktop: export ${svg.length} bytes, ${els.length} elements: pockets 1/4 ${count('pocket@6.350 mm')}, contour on line ${count('online@3.175 mm')} outside ${count('outside@3.175 mm')} inside ${count('inside@3.175 mm')}`);
      timings.desktop.bytes = svg.length; timings.desktop.elements = els.length;
      // TASK 1138: a relief Contour writes its bit-centre lines, On line cuts (#core/relief-contour.js); before: Outside cuts round the material
      assert.ok(count('pocket@6.350 mm') >= 2 && count('online@3.175 mm') >= 2, 'the export: the roughing pockets with the 1/4 in bit, the contour passes with the 1/8 in bit');
      if (!OWN) {
        // TASK 1143: the relief's Roughing is cut on its height grid (#core/relief-rough.js): each level is pockets and / or On line loops (a terrace its loop clears
        // is a loop), so the file writes what the card's note says: its levels, its pockets, its loops (one source: the same cuts). Before 1143: 24 levels, one pocket
        // each. Now 22 levels, 1..17 and 20..24: 18 and 19 are the dome's near-vertical foot (its radius 19.90 / 19.97 mm there, 20 at 20 mm): the band level 20 leaves
        // them is 0.1 mm wide, under one of the grid's 0.2 mm cells (RELIEF_ROUGH.cellMm), inside the engine's coverage (1.5 cells), so they write nothing; 21 pockets and 24 loops (.evidence/1143/r3-792-export-levels.txt).
        const nm = /^Roughing: (\d+) levels?, .*: (\d+) pockets? and (\d+) loops?$/.exec(roughNotes.desktop.find((n) => /^Roughing: /.test(n)) || '');
        assert.ok(nm, 'the desktop Roughing note names its pockets and loops: ' + JSON.stringify(roughNotes.desktop));
        assert.deepStrictEqual([roughDepths.length, count('pocket@6.350 mm'), count('online@6.350 mm')], [Number(nm[1]), Number(nm[2]), Number(nm[3])], 'the export writes the levels, pockets and loops the Roughing note says');
        assert.deepStrictEqual(roughDepths, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 20, 21, 22, 23, 24], 'the relief at 1 mm: 22 Roughing levels (18, 19: the dome\'s near-vertical foot, cut by level 20)');
        assert.deepStrictEqual([count('pocket@6.350 mm'), count('online@6.350 mm')], [21, 24], 'the relief at 1 mm: 21 Roughing pockets and 24 loops');
        assert.strictEqual(count('inside@3.175 mm') + count('outside@3.175 mm'), 0, 'the relief Contour writes no Outside / Inside cut (TASK 1138: its passes are On line)');
      }
    }

    // PHONE
    if (part === 'phone') {
      await resetBufferLive(cdp);
      await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      touch = true;
      await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000); await waitForApp('design-canvas'); await sleep(800);
      await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('DOC_UNIT', 'mm'))`);
      await phase('phone');
    }
    console.log('TIMINGS ' + JSON.stringify(timings));
    assert.deepStrictEqual(problems, [], 'no console error / page exception');
    console.log(`roughing-contour-792-${part}-live.test.js: ok`);
  } finally {
    await close();
  }
  return true;
}
