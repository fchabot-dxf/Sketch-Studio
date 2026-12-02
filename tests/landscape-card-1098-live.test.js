// tests/landscape-card-1098-live.test.js — TASK 1098 (BUG-751): an operation's card in Shaper's Prepare on a SHORT viewport. On a phone held sideways (844 x 390, an STL
// open: its Mesh card folded above the operation card, real touch: tests/helpers/touch-gestures.js) the card showed its title, type, tabs, notes and the Preview / Cancel / OK
// bar but NONE of its rows, and the bar ran past the card's bottom. Asserted by geometry (getBoundingClientRect / elementFromPoint), in each viewport:
//  - the card is inside the Prepare view and its action bar (Preview / Cancel / OK) is inside the card;
//  - its rows get room: the Tool tab's Bit row's trigger has its centre on the card (elementFromPoint there is the trigger, inside the card and inside the rows' box);
//  - a row is tappable and its value changes: the Bit trigger tapped opens the bit list (at its row), another bit tapped is the Bit row's value;
//  - touch: the title's Duplicate, the tabs and the action bar's buttons stay >= 44 px tall.
// Viewports: 844 x 390 (the phone turned: the bug), 390 x 844 (upright), desktop 1280 x 800 and a short desktop window 1280 x 500 (its Mesh card folded by the user;
// with the Mesh card open it is measured only: BUG-900).
// A card that fits is unchanged: its note area keeps its three lines (4.2em) wherever the card's natural height fits its column (390 x 844, 1280 x 800).
// Screenshots (.evidence/1098/): <phase>-<w>x<h>.png as opened, <phase>-<w>x<h>-bitrow.png scrolled to the Bit row (PHASE env: before / after; default after).
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { blockRemote } from './helpers/block-remote.js';
import { typeLive } from './helpers/prepare-open-live.js';
import * as M from './helpers/stl-mesh.js';

const PHASE = process.env.PHASE || 'after';
const EVID = path.resolve('.evidence/1098');
fs.mkdirSync(EVID, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1098-'));
const BLOCK = path.join(tmp, 'block.stl');
fs.writeFileSync(BLOCK, M.binaryStl(M.blockPocketHole()));

const cdp = await launchBrowser({ tag: '1098-landscape-card', width: 390, height: 844 });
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
  const p = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect();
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
const inside = (a, b) => a.left >= b.left - 0.5 && a.right <= b.right + 0.5 && a.top >= b.top - 0.5 && a.bottom <= b.bottom + 0.5;
// the card's parts: their rects (null: not shown)
const layout = () => evalJs(`(() => { const R = (q) => { const e = document.querySelector(q); if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect();
    return { left: Math.round(r.left * 10) / 10, top: Math.round(r.top * 10) / 10, right: Math.round(r.right * 10) / 10, bottom: Math.round(r.bottom * 10) / 10, h: Math.round(r.height * 10) / 10 }; };
  const P = '#prepare-panel ';
  return { view: R('#view-prepare'), panel: R('#prepare-panel'), stl: R(P + '.stl-card'), card: R(P + '.cut-card'), head: R(P + '.cut-op-headrow'), dup: R(P + '.cut-op-dup'), type: R(P + '.cut-field'),
    tabs: R(P + '.cut-tabs'), tab: R(P + '.cut-tab.is-active'), rows: R(P + '.cut-rows'), bit: R(P + '.cut-bit-trigger'), note: R(P + '.cut-note'), noteWrap: R(P + '.cut-note-wrap'),
    actions: R(P + '.cut-actions'), ok: R(P + '.cut-ok'), cancel: R(P + '.cut-cancel'), preview: R(P + '.cut-preview'), noteEm: parseFloat(getComputedStyle(document.querySelector(P + '.cut-note')).fontSize) }; })()`);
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

const checkCard = async ({ w, h, mobile, foldMesh = false, measureOnly = false }) => {
  const tag = `${w}x${h}${foldMesh ? '-meshfolded' : ''}`, land = mobile && w > h;
  await resetBufferLive(cdp);
  touch = mobile;
  await send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: mobile ? 5 : 1 });
  // the phone turned: the STL opened upright (its drawer button), then the phone turned (as in tests/prepare-phone-fold-1080-live.test.js)
  await send('Emulation.setDeviceMetricsOverride', { width: land ? h : w, height: land ? w : h, deviceScaleFactor: mobile ? 2 : 1, mobile });
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000); await waitForApp('design-canvas'); await sleep(600);
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('DOC_UNIT', 'mm'))`);
  await openStl();
  if (land) { await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'landscapePrimary', angle: 90 } }); await sleep(800); }
  await typeLive(t, 'roughing'); // the toolbar's Roughing: a new operation, its card open
  await waitFor(`!document.querySelector('#prepare-panel .cut-card').hidden && !document.querySelector('#prepare-panel .cut-actions').hidden`, `${tag}: the operation's card`);
  await sleep(300);
  // a desktop window: the user folds the open Mesh card (its header), leaving the column to the operation's card
  if (foldMesh) { await clickEl('#prepare-panel .stl-head'); await waitFor(`document.querySelector('#prepare-panel .stl-card').dataset.open === 'false'`, `${tag}: the Mesh card folded`); await sleep(200); }
  if (await evalJs(`(() => { const b = document.querySelector('#prepare-panel .cut-tab[data-tab="tool"]'); return !!b && !b.classList.contains('is-active'); })()`)) await clickEl('#prepare-panel .cut-tab[data-tab="tool"]');
  await sleep(200);
  const L = await layout();
  console.log(`${tag} layout: ${JSON.stringify(L)}`);
  await shot(`${PHASE}-${tag}.png`);
  if (measureOnly) return L; // measured and shown only (see the viewport list)
  // the card is inside the view, its action bar inside the card
  assert.ok(L.card && inside(L.card, L.view), `${tag}: the card is inside the Prepare view: ${JSON.stringify(L.card)} in ${JSON.stringify(L.view)}`);
  assert.ok(L.actions && inside(L.actions, L.card), `${tag}: the action bar is inside the card: ${JSON.stringify(L.actions)} in ${JSON.stringify(L.card)}`);
  // the rows get room: the Bit row's trigger, scrolled to (as a finger or the wheel does: block 'nearest', every scroll of the card), has its centre on the card,
  // inside the rows' box, nothing over it
  await evalJs(`document.querySelector('#prepare-panel .cut-bit-trigger').scrollIntoView({ block: 'nearest' })`); await sleep(150);
  const bitHit = await evalJs(`(() => { const e = document.querySelector('#prepare-panel .cut-bit-trigger'), rows = document.querySelector('#prepare-panel .cut-rows'), card = document.querySelector('#prepare-panel .cut-card');
    const r = e.getBoundingClientRect(), rr = rows.getBoundingClientRect(), cr = card.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; const hit = document.elementFromPoint(x, y);
    return { x, y, onTop: !!hit && (hit === e || e.contains(hit)), inRows: y > rr.top && y < rr.bottom, inCard: y > cr.top && y < cr.bottom, hit: hit ? hit.tagName + '.' + hit.className : null }; })()`);
  console.log(`${tag} bit row: ${JSON.stringify(bitHit)}`);
  await shot(`${PHASE}-${tag}-bitrow.png`);
  assert.ok(bitHit.onTop && bitHit.inRows && bitHit.inCard, `${tag}: the Bit row's centre is on the card, in its rows: ${JSON.stringify(bitHit)}`);
  // a row tapped, its value changed: the bit list, another bit
  const before = await evalJs(`document.querySelector('#prepare-panel .cut-bit-cur').textContent`);
  await clickEl('#prepare-panel .cut-bit-trigger');
  await waitFor(`!document.querySelector('.cut-bit-pop').hidden`, `${tag}: the bit list`); await sleep(200);
  // the list sits at its row as drawn (its top at the row's top, or moved up to end above the column's foot: cut-panel.js keepOnScreen), whichever box scrolled
  const at = await evalJs(`(() => { const p = document.querySelector('.cut-bit-pop').getBoundingClientRect(), r = document.querySelector('#prepare-panel .cut-row[data-row="bit"]').getBoundingClientRect();
    return { popTop: p.top, popBottom: p.bottom, rowTop: r.top }; })()`);
  assert.ok(at.popTop <= at.rowTop + 1 && at.popBottom >= at.rowTop, `${tag}: the bit list sits at its row: ${JSON.stringify(at)}`);
  const other = await evalJs(`(() => { const o = [...document.querySelectorAll('.cut-bit-pop .cut-bit-opt')].find((b) => b.querySelector('.cut-opt-name').textContent !== ${JSON.stringify(before)});
    if (!o) return null; o.scrollIntoView({ block: 'nearest' }); return { id: o.dataset.bit, name: o.querySelector('.cut-opt-name').textContent }; })()`);
  assert.ok(other, `${tag}: the bit list offers another bit than "${before}"`);
  await sleep(150);
  await clickEl(`.cut-bit-pop .cut-bit-opt[data-bit="${other.id}"]`);
  await waitFor(`document.querySelector('#prepare-panel .cut-bit-cur').textContent === ${JSON.stringify(other.name)}`, `${tag}: the Bit row shows the bit tapped ("${other.name}", was "${before}")`);
  console.log(`${tag}: the Bit row changed: "${before}" -> "${other.name}"`);
  // touch targets
  if (mobile) for (const k of ['dup', 'tab', 'ok', 'cancel', 'preview']) assert.ok(L[k] && L[k].h >= 44 - 0.5, `${tag}: the ${k} target is >= 44 px tall: ${JSON.stringify(L[k])}`);
  // a card that fits its column is unchanged: the note area keeps its three lines
  const natural = await evalJs(`(() => { const c = document.querySelector('#prepare-panel .cut-card'), rows = c.querySelector('.cut-rows'); return rows.scrollHeight <= rows.clientHeight + 0.5; })()`);
  if (natural) assert.ok(Math.abs(L.note.h - 4.2 * L.noteEm) < 1,`${tag}: the card fits: its note area keeps its three lines (4.2em = ${4.2 * L.noteEm} px): ${JSON.stringify(L.note)}`);
  await clickEl('#prepare-panel .cut-cancel');
  return L;
};

try {
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000); await waitForApp('design-canvas');
  const failed = [];
  // 1280 x 500 with the Mesh card OPEN: measured only: the open Mesh card (300 px, it never gives way on a wide screen) leaves the operation's card ~47 px, its title
  // only, before and after this task (BUG-900: the Mesh card's rule, not the card's); the same window with the Mesh card folded is the card's own short case
  for (const vp of [{ w: 844, h: 390, mobile: true }, { w: 390, h: 844, mobile: true }, { w: 1280, h: 800, mobile: false }, { w: 1280, h: 500, mobile: false, foldMesh: true }, { w: 1280, h: 500, mobile: false, measureOnly: true }]) {
    try { await checkCard(vp); } catch (e) { failed.push(`${vp.w}x${vp.h}: ${e.message}`); console.log(`FAIL ${vp.w}x${vp.h}: ${e.message}`); }
  }
  assert.deepStrictEqual(failed, [], 'every viewport');
  assert.deepStrictEqual(problems, [], 'no console error / page exception');
  console.log(`landscape-card-1098-live: ok (${net.blocked().length} non-local requests blocked)`);
} finally {
  await close();
}
