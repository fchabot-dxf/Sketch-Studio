// tests/prepare-phone-fold-1080-live.test.js — TASK 1080: Shaper's PREPARE on a PHONE, an STL open (built in the test: tests/helpers/stl-mesh.js), real touch
// (tests/helpers/touch-gestures.js). THE ONE PHONE RULE (apps/shaper/src/disclosure.js: the disclosures inside apps/shaper/index.html's [data-fold-one], the Prepare
// view): the Operations sheet, the open operation's card and the Mesh (STL) card are open ONE AT A TIME on a phone (opening one folds the others: the sheet to its
// header bar, the card to its title, the Mesh card to its header), so they never overlap, and a card's menu is above every panel. Asserted by geometry
// (getBoundingClientRect / elementFromPoint), at 390 x 844 and 360 x 780 (portrait) and 844 x 390 (the phone turned):
//  - in each state (an operation opened from the sheet; its bit list open; the Mesh card opened; the sheet opened; the card's title tapped) the three panels' rects
//    do not intersect and the right one is open;
//  - the bit list is fully inside the viewport and nothing covers it (elementFromPoint at each row's centre is that row), and it covers neither the Operations sheet
//    (its folded bar) nor the Mesh card (TASK 1100, BUG-901: on the phone turned too);
//  - THE CANVAS MINIMUM: with no menu open, at least CANVAS_MIN of the Prepare view's area shows the canvas (sampled every 6 px with elementFromPoint): the strip left
//    of the card column, from under the toolbar to above the folded bar, is never covered;
//  - every panel is inside the view (a card taller than its room scrolls inside itself).
// DESKTOP 1280 x 800 is unchanged: the sheet, the Mesh card and the operation card are open together, the card's title folds nothing.
// Screenshots (.evidence/1080/): after-<w>x<h>-A-bitlist.png, after-<w>x<h>-B-meshcard.png, after-<w>x<h>-C-sheet.png, after-desktop.png.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { blockRemote } from './helpers/block-remote.js';
import { typeLive, rowMenuActionLive } from './helpers/prepare-open-live.js';
import * as M from './helpers/stl-mesh.js';
import { ONE_OPEN_QUERY } from '../apps/shaper/src/disclosure.js'; // THE phone of the one-open rule (upright or turned)

/** The canvas's share of the Prepare view that the phone rule keeps visible (no menu open). */
const CANVAS_MIN = 0.25;
const EVID = path.resolve('.evidence/1080');
fs.mkdirSync(EVID, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1080-'));
const BLOCK = path.join(tmp, 'block.stl');
fs.writeFileSync(BLOCK, M.binaryStl(M.blockPocketHole()));

const cdp = await launchBrowser({ tag: '1080-phone-fold', width: 390, height: 844 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { port, send, once, ws, evalJs, waitFor, waitForApp, navigate, close } = cdp;
const net = await blockRemote(cdp);
const problems = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') problems.push('exception: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 400));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + JSON.stringify(m.params.args.map((a) => a.value ?? a.description)).slice(0, 400));
});
let touch = true;
const press = async (x, y) => {
  if (touch) { await touchGestures(send, { id: 0 }).tap({ x, y }, 40); await sleep(350); return; }
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', clickCount: 0 });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(250);
};
// a real press on the element's centre, after checking nothing covers it there
const clickEl = async (sel) => {
  const p = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; if (e.closest('.sk-sidebar-content')) e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); // TASK 1127: a drawer item below the fold is reached by scrolling the drawer, as a user does
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const hit = document.elementFromPoint(x, y);
    return { x, y, onTop: !!hit && (hit === e || e.contains(hit)), hit: hit ? hit.tagName + '.' + hit.className : null }; })()`);
  assert.ok(p && p.onTop, `${sel} is on screen and not covered: ${JSON.stringify(p)}`);
  await press(p.x, p.y);
};
const t = { evalJs, waitFor, clickEl };
const shot = async (name) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(EVID, name), Buffer.from(data, 'base64'));
  console.log('screenshot ' + path.join(EVID, name));
};
// the three panels: their rects (null: not shown) and whether each is open
const panels = () => evalJs(`(() => { const R = (e) => { if (!e || e.hidden || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; };
  const ops = document.getElementById('prepare-ops'), stl = document.querySelector('#prepare-panel .stl-card'), card = document.querySelector('#prepare-panel .cut-card'), view = document.getElementById('view-prepare');
  return { ops: R(ops), opsOpen: ops.dataset.open === 'true', stl: R(stl), stlOpen: !!stl && stl.dataset.open === 'true', card: R(card), cardOpen: !!card && !card.hidden && card.dataset.open !== 'false', view: R(view) }; })()`);
const meet = (a, b) => !!a && !!b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const inside = (a, b) => a.left >= b.left - 0.5 && a.right <= b.right + 0.5 && a.top >= b.top - 0.5 && a.bottom <= b.bottom + 0.5;
// the canvas's visible share of the Prepare view: every 6 px, is the topmost element the Prepare canvas (or inside it)?
const canvasShare = () => evalJs(`(() => { const v = document.getElementById('view-prepare').getBoundingClientRect(), c = document.getElementById('prepare-canvas'); let n = 0, hit = 0;
  for (let y = v.top + 3; y < v.bottom; y += 6) for (let x = v.left + 3; x < v.right; x += 6) { n++; const e = document.elementFromPoint(x, y); if (e && (e === c || c.contains(e))) hit++; }
  return hit / n; })()`);
const checkState = async (tag, want) => {
  const p = await panels();
  console.log(`${tag}: ${JSON.stringify({ opsOpen: p.opsOpen, stlOpen: p.stlOpen, cardOpen: p.cardOpen, ops: p.ops, stl: p.stl, card: p.card })}`);
  assert.deepStrictEqual({ ops: p.opsOpen, stl: p.stlOpen, card: p.cardOpen }, want, `${tag}: which panel is open`);
  assert.ok(!meet(p.ops, p.stl) && !meet(p.ops, p.card) && !meet(p.stl, p.card), `${tag}: the three panels do not overlap: ${JSON.stringify(p)}`);
  for (const k of ['ops', 'stl', 'card']) if (p[k]) assert.ok(inside(p[k], p.view), `${tag}: the ${k} panel is inside the view: ${JSON.stringify(p[k])} in ${JSON.stringify(p.view)}`);
  // every shown panel's header (its title, the fold) is whole: inside its panel, which keeps the header's height (a folded panel never shrinks under it)
  const heads = await evalJs(`(() => { const R = (q) => { const e = document.querySelector(q); if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; };
    return { ops: R('#prepare-ops .ops-header'), stl: R('#prepare-panel .stl-head-row'), card: R('#prepare-panel .cut-op-headrow') }; })()`);
  for (const k of ['ops', 'stl', 'card']) if (p[k]) assert.ok(heads[k] && inside(heads[k], p[k]), `${tag}: the ${k} panel's header is whole: ${JSON.stringify(heads[k])} in ${JSON.stringify(p[k])}`);
  const share = await canvasShare();
  console.log(`${tag}: the canvas shows on ${(share * 100).toFixed(1)} % of the view`);
  assert.ok(share >= CANVAS_MIN, `${tag}: the canvas keeps at least ${CANVAS_MIN * 100} % of the view (${(share * 100).toFixed(1)} %)`);
  return p;
};
const openStl = async () => {
  await evalJs('delete window.showOpenFilePicker'); // the <input type=file> path (as on a phone): the chooser can be intercepted
  await send('DOM.getDocument', { depth: 0 });
  await send('Page.setInterceptFileChooserDialog', { enabled: true });
  await clickEl(await evalJs(`matchMedia('(max-width: 640px)').matches`) ? '.sk-sidebar-chevron' : '.sk-sidebar-btn');
  await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'the drawer opens'); await sleep(300);
  const chooser = once('Page.fileChooserOpened');
  await clickEl('[data-action="open-stl"]');
  const ch = await Promise.race([chooser, sleep(5000).then(() => null)]);
  assert.ok(ch, 'the file chooser opened');
  await send('DOM.setFileInputFiles', { files: [BLOCK], backendNodeId: ch.backendNodeId });
  await waitFor(`!document.getElementById('view-prepare').hidden && !document.querySelector('#prepare-panel .stl-card').hidden`, 'Prepare with the Mesh card', 30000);
  await sleep(600);
};
// the user's way to the operation's card on a phone: the sheet opened, the operation's row tapped, its Edit; no operation yet (an STL opened without one): the toolbar's Roughing
const openOperation = async (tag, onPhone = true) => {
  if (!(await evalJs(`import('/apps/shaper/src/operations-store.js').then((m) => m.storeOps().some((o) => o.type === 'roughing'))`))) {
    await typeLive(t, 'roughing');
  } else {
    if (!(await panels()).opsOpen) { await clickEl('#prepare-ops .ops-head'); await sleep(250); }
    if (onPhone) await checkState(`${tag} sheet opened`, { ops: true, stl: false, card: false }); // a phone: opening the sheet folded the Mesh card
    const id = await evalJs(`import('/apps/shaper/src/operations-store.js').then((m) => m.storeOps().find((o) => o.type === 'roughing').id)`);
    await rowMenuActionLive(t, id, 'ops-edit'); // TASK 1106: row context menu Edit
  }
  await waitFor(`!document.querySelector('#prepare-panel .cut-card').hidden && !document.querySelector('#prepare-panel .cut-actions').hidden`, `${tag}: the operation's card`);
  await sleep(300);
};
const phone = async (w, h) => {
  const tag = `${w}x${h}`, land = w > h;
  await resetBufferLive(cdp);
  // a phone turned sideways: the STL is opened upright (its drawer button), then the phone is turned
  await send('Emulation.setDeviceMetricsOverride', { width: land ? h : w, height: land ? w : h, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  touch = true;
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000); await waitForApp('design-canvas'); await sleep(600);
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('DOC_UNIT', 'mm'))`);
  await openStl();
  if (land) { await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'landscapePrimary', angle: 90 } }); await sleep(800); }
  assert.ok(await evalJs(`matchMedia(${JSON.stringify(ONE_OPEN_QUERY)}).matches && document.getElementById('view-prepare').dataset.foldOne === 'on'`), `${tag}: a phone: the one-open rule is in force`);
  await openOperation(tag);
  // the card opened: TASK 1106 hides the Operations list (header bar included) while an op is open; the Mesh card folded to its header
  const pOpen = await checkState(`${tag} card open`, { ops: false, stl: false, card: true });
  assert.strictEqual(pOpen.ops, null, `${tag}: TASK 1106: Operations list is hidden while op card is open`);
  // A: its bit list (TASK 1100, BUG-901: also on the phone turned, 844 x 390, where TASK 1098 gave the card's rows room: the list, taller than the room below its row,
  // moved up to the column's top and covered the folded Operations bar beside it)
  await bitList(tag);
  // B: the Mesh card opened: the card folds to its title (Operations list stays hidden while the op is open)
  await clickEl('#prepare-panel .stl-head');
  const pB = await checkState(`${tag} B mesh open`, { ops: false, stl: true, card: false });
  assert.strictEqual(pB.ops, null, `${tag} B: TASK 1106: Operations list stays hidden while op is open`);
  assert.ok(pB.card, `${tag} B: the folded card still shows (its title)`);
  // the folded title is whole (inside its card, inside the view), and the Mesh card's rows stay inside it (it scrolls them when the column is short: the phone turned)
  const fit = await evalJs(`(() => { const R = (q) => { const r = document.querySelector(q).getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; };
    return { head: R('#prepare-panel .cut-op-headrow'), body: R('#prepare-panel .stl-body') }; })()`);
  assert.ok(inside(fit.head, pB.card) && inside(fit.head, pB.view), `${tag} B: the folded card's title is whole: ${JSON.stringify(fit.head)} in ${JSON.stringify(pB.card)}`);
  assert.ok(inside(fit.body, pB.stl), `${tag} B: the Mesh card's rows are inside it: ${JSON.stringify(fit.body)} in ${JSON.stringify(pB.stl)}`);
  assert.strictEqual(await evalJs(`document.querySelector('#prepare-panel .cut-op-title').textContent.startsWith('Roughing')`), true, `${tag} B: the folded card shows its title`);
  await shot(`after-${tag}-B-meshcard.png`);
  // D: the card's title tapped: the card opens, the Mesh card folds
  await clickEl('#prepare-panel .cut-op-head');
  await checkState(`${tag} D card reopened`, { ops: false, stl: false, card: true });
  await clickEl('#prepare-panel .cut-cancel');
  await waitFor(`document.querySelector('#prepare-panel .cut-card').hidden`, `${tag}: card closed`);
  // TASK 1106: the operation closed, the sheet shows again as it was when the operation opened (folded: the toolbar's Roughing was made with the sheet folded)
  const pBack = await checkState(`${tag} after Cancel`, { ops: false, stl: false, card: false });
  assert.ok(pBack.ops, `${tag}: TASK 1106: the Operations sheet's bar shows again after Cancel`);
  // C (TASK 1106: the sheet is hidden while the operation is open, so its one-open check with the Mesh card is made after Cancel): the Mesh card opened folds the
  // sheet; the sheet opened folds the Mesh card
  await clickEl('#prepare-panel .stl-head');
  await checkState(`${tag} C1 mesh open after cancel`, { ops: false, stl: true, card: false });
  await clickEl('#prepare-ops .ops-head');
  await checkState(`${tag} C sheet open`, { ops: true, stl: false, card: false });
  await shot(`after-${tag}-C-sheet.png`);
};
// the bit list: fully on screen, above every panel (each row's centre is that row)
const bitList = async (tag) => {
  if (await evalJs(`(() => { const b = document.querySelector('#prepare-panel .cut-tab[data-tab="tool"]'); return !!b && !b.classList.contains('is-active'); })()`)) await clickEl('#prepare-panel .cut-tab[data-tab="tool"]');
  await evalJs(`document.querySelector('#prepare-panel .cut-bit-trigger').scrollIntoView({ block: 'nearest' })`); await sleep(150);
  await clickEl('#prepare-panel .cut-bit-trigger');
  await waitFor(`!document.querySelector('.cut-bit-pop').hidden`, `${tag}: the bit list`);
  await sleep(200);
  const list = await evalJs(`(() => { const pop = document.querySelector('.cut-bit-pop'), r = pop.getBoundingClientRect();
    const rows = [...pop.querySelectorAll('.cut-type-opt, .cut-bit-edit')].map((o) => { const b = o.getBoundingClientRect(); const x = b.left + b.width / 2, y = b.top + b.height / 2;
      const inView = y >= r.top && y <= r.bottom; const hit = document.elementFromPoint(x, y); return { text: o.textContent.trim().slice(0, 24), inView, onTop: !!hit && (hit === o || o.contains(hit)) }; });
    return { pop: { left: r.left, top: r.top, right: r.right, bottom: r.bottom }, vw: innerWidth, vh: innerHeight, rows }; })()`);
  console.log(`${tag} A: ${JSON.stringify(list)}`);
  assert.ok(list.pop.left >= 0 && list.pop.top >= 0 && list.pop.right <= list.vw && list.pop.bottom <= list.vh, `${tag} A: the bit list is inside the viewport: ${JSON.stringify(list.pop)}`);
  const shown = list.rows.filter((r) => r.inView);
  assert.ok(shown.length >= 3, `${tag} A: the bit list shows its rows`);
  for (const r of shown) assert.ok(r.onTop, `${tag} A: nothing covers the bit list's row "${r.text}"`);
  const pA = await panels();
  assert.ok(!meet(list.pop, pA.ops) && !meet(list.pop, pA.stl), `${tag} A: the bit list meets neither the sheet nor the Mesh card`);
  await shot(`after-${tag}-A-bitlist.png`);
  await clickEl('#prepare-panel .cut-bit-trigger'); // closed again
  await waitFor(`document.querySelector('.cut-bit-pop').hidden`, `${tag}: the bit list closed`);
};

try {
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000); await waitForApp('design-canvas');
  for (const [w, h] of [[390, 844], [360, 780], [844, 390]]) await phone(w, h);

  // DESKTOP 1280 x 800: Mesh card and operation card open together (card's title folds nothing); TASK 1106 hides Operations list while op is open and restores it on Cancel
  await resetBufferLive(cdp);
  touch = false;
  await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000); await waitForApp('design-canvas'); await sleep(600);
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('DOC_UNIT', 'mm'))`);
  await openStl();
  await openOperation('desktop', false);
  let p = await panels();
  assert.deepStrictEqual({ ops: p.ops, stl: p.stlOpen, card: p.cardOpen }, { ops: null, stl: true, card: true }, 'desktop: TASK 1106 hides Operations list while op is open; Mesh card and op card stay open together');
  await clickEl('#prepare-panel .cut-op-head');
  p = await panels();
  assert.deepStrictEqual({ ops: p.ops, stl: p.stlOpen, card: p.cardOpen }, { ops: null, stl: true, card: true }, 'desktop: the card\'s title folds nothing');
  await shot('after-desktop.png');
  await clickEl('#prepare-panel .cut-cancel');
  await waitFor(`document.querySelector('#prepare-panel .cut-card').hidden`, 'desktop: card closed');
  p = await panels();
  assert.deepStrictEqual({ opsOpen: p.opsOpen, stl: p.stlOpen, card: p.cardOpen }, { opsOpen: true, stl: true, card: false }, 'desktop: Cancel brings the Operations list back open');
  assert.deepStrictEqual(problems, [], 'no console error / page exception');
  console.log(`prepare-phone-fold-1080-live: ok (${net.blocked().length} non-local requests blocked)`);
} finally {
  await close();
}
