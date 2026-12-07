// tests/landscape-card-1098-live.test.js — TASK 1098 (BUG-751): an operation's card in Shaper's Prepare on a SHORT viewport. On a phone held sideways (844 x 390, an STL
// open: its Mesh card folded above the operation card, real touch: tests/helpers/touch-gestures.js) the card showed its title, type, tabs, notes and the Preview / Cancel / OK
// bar but NONE of its rows, and the bar ran past the card's bottom. Asserted by geometry (getBoundingClientRect / elementFromPoint), in each viewport:
//  - the card is inside the Prepare view and its action bar (Preview / Cancel / OK) is inside the card;
//  - its rows get room: the Tool tab's Bit row's trigger has its centre on the card (elementFromPoint there is the trigger, inside the card and inside the rows' box);
//  - a row is tappable and its value changes: the Bit trigger tapped opens the bit list (at its row), another bit tapped is the Bit row's value;
//  - touch: the tabs and the action bar's buttons stay >= 44 px tall (TASK 1105: the title's Duplicate is gone);
//  - (TASK 1105: the "cut type" label, the part that stuck out of the operation card's body at its top, is gone: the overhang checks are the Mesh card's below).
// Viewports: 844 x 390 (the phone turned: the bug), 390 x 844 (upright), desktop 1280 x 800 and a short desktop window 1280 x 500 (its Mesh card folded by the user,
// and open: TASK 1100, BUG-900).
// TASK 1100 (BUG-900): where the Mesh (STL) card is open beside the card (a desktop window: 1280 x 800, 1280 x 500), the operation card's checks above hold AND the Mesh
// card's own content stays reachable: the card inside the view, its header whole, each of its rows (scrolled to, as a finger or the wheel does) with its centre on
// the Mesh card, in its body's box, nothing over it; what sticks out of its body (the "up" label's touch target above it, its focus ring) is not clipped.
// A card that fits is unchanged: its note area keeps its three lines (4.2em) wherever the card's natural height fits its column (390 x 844, 1280 x 800); TASK 1130: an EMPTY note
// area gives way first in a card as tall as its column (BUG-911). The Mesh card is checked alone, before the operation: it is not shown while an operation is open.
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
const inside = (a, b) => a.left >= b.left - 0.5 && a.right <= b.right + 0.5 && a.top >= b.top - 0.5 && a.bottom <= b.bottom + 0.5;
// the card's parts: their rects (null: not shown)
const layout = () => evalJs(`(() => { const R = (q) => { const e = document.querySelector(q); if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect();
    return { left: Math.round(r.left * 10) / 10, top: Math.round(r.top * 10) / 10, right: Math.round(r.right * 10) / 10, bottom: Math.round(r.bottom * 10) / 10, h: Math.round(r.height * 10) / 10 }; };
  const P = '#prepare-panel ';
  return { view: R('#view-prepare'), panel: R('#prepare-panel'), stl: R(P + '.stl-card'), card: R(P + '.cut-card'), head: R(P + '.cut-op-headrow'),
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

// TASK 1098 (advisor review): what sticks out of a card's body is never clipped by its scroll box (TASK 1105: it was the operation card's "cut type" label, gone with
// its row: the checks stay for the Mesh card's): the label's touch target reaching 12 px up into the
// gap above it (its ::before, TASK 805) and its focus ring (outline + offset). At rest (the body not scrolled):
//  - the label focused from the keyboard (:focus-visible): its ring's box (the label grown by outline-width + outline-offset) is inside the body's box (the clip:
//    TASK 1100, every box between the label and the card that clips, intersected) and inside the card; a crop of it is saved (<phase>-<tag>-meshlabel-focus.png);
//  - elementFromPoint 6 px above the label is the label, and a hover (mouse) / long press (touch) there shows its tooltip (#sk-cursor-tip, the cutType hint).
// TASK 1100: the same checks for the Mesh card's body (its first label, "up": the stlUp hint), where its body is its scroll box: overhang(tag, mobile, MESH_PARTS).
const MESH_PARTS = { label: '#prepare-panel .stl-row[data-row="stlUp"] .cut-field-label', body: '#prepare-panel .stl-body', card: '#prepare-panel .stl-card', hint: 'stlUp', shot: 'meshlabel' };
const overhang = async (tag, mobile, { label: LBL, body: BODY, card: CARD, hint: HINT, shot: SHOT }) => {
  const bad = []; // every check is made (a before run shows each): asserted together at the end
  const check = (ok, msg) => { if (!ok) bad.push(msg); };
  const ring = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(LBL)}); e.focus({ focusVisible: true }); const cs = getComputedStyle(e), g = parseFloat(cs.outlineWidth) + parseFloat(cs.outlineOffset), r = e.getBoundingClientRect();
    const R = (q) => { const b = document.querySelector(q).getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom }; };
    // the clip: every box between the label and the card that clips its overflow (the body's scroll box), intersected (TASK 1100: none = nothing clips)
    const card = document.querySelector(${JSON.stringify(CARD)}), clip = { left: -1e9, top: -1e9, right: 1e9, bottom: 1e9 };
    for (let a = e.parentElement; a && a !== card; a = a.parentElement) { const s = getComputedStyle(a); if (s.overflowX === 'visible' && s.overflowY === 'visible') continue; const b = a.getBoundingClientRect();
      clip.left = Math.max(clip.left, b.left); clip.top = Math.max(clip.top, b.top); clip.right = Math.min(clip.right, b.right); clip.bottom = Math.min(clip.bottom, b.bottom); }
    return { focusVisible: e.matches(':focus-visible'), grow: g, ring: { left: r.left - g, top: r.top - g, right: r.right + g, bottom: r.bottom + g }, body: R(${JSON.stringify(BODY)}), clip, card: R(${JSON.stringify(CARD)}) }; })()`);
  console.log(`${tag} the focused label's ring: ${JSON.stringify(ring)}`);
  const clip = { x: Math.max(0, ring.ring.left - 12), y: Math.max(0, ring.ring.top - 12), width: ring.ring.right - ring.ring.left + 24, height: ring.ring.bottom - ring.ring.top + 24, scale: 3 };
  const { data } = await send('Page.captureScreenshot', { format: 'png', clip });
  fs.writeFileSync(path.join(EVID, `${PHASE}-${tag}-${SHOT}-focus.png`), Buffer.from(data, 'base64'));
  await evalJs(`document.activeElement && document.activeElement.blur()`);
  check(ring.focusVisible && ring.grow > 0, `${tag}: the label shows its focus ring: ${JSON.stringify(ring)}`);
  check(inside(ring.ring, ring.clip) && inside(ring.ring, ring.card), `${tag}: the focus ring is whole: inside the box that clips it (the body's scroll box) and the card: ${JSON.stringify(ring)}`);
  const pt = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(LBL)}), r = e.getBoundingClientRect(); const x = Math.round(r.left + Math.min(r.width / 2, 40)), y = Math.round(r.top - 6);
    const hit = document.elementFromPoint(x, y); return { x, y, onLabel: !!hit && (hit === e || e.contains(hit)), hit: hit ? hit.tagName + '.' + hit.className : null, bodyScroll: document.querySelector(${JSON.stringify(BODY)}).scrollTop }; })()`);
  console.log(`${tag} 6 px above the ${HINT} label: ${JSON.stringify(pt)}`);
  check(pt.onLabel, `${tag}: 6 px above the ${HINT} label is its touch target (its ::before): ${JSON.stringify(pt)}`);
  if (mobile) await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pt.x, y: pt.y, id: 0, radiusX: 1, radiusY: 1, force: 1 }] });
  else { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pt.x - 2, y: pt.y - 2, button: 'none', buttons: 0 }); await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pt.x, y: pt.y, button: 'none', buttons: 0 }); }
  await sleep(700); // the declared 400 ms hover delay / 450 ms long press, with room
  const tip = await evalJs(`(() => { const b = document.getElementById('sk-cursor-tip'); return b && !b.hidden ? b.textContent : null; })()`);
  const want = await evalJs(`import('/apps/shaper/src/param-hints.js').then((m) => m.hintText(${JSON.stringify(HINT)}))`);
  if (mobile) { await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(60); } // the finger lifts (a long-pressed tooltip stays until the next tap: the Bit row's below; Esc would cancel the operation)
  else await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 3, y: 3, button: 'none', buttons: 0 });
  await sleep(150);
  console.log(`${tag} its tooltip: ${JSON.stringify(tip)}`);
  check(tip === want, `${tag}: the ${mobile ? 'long press' : 'hover'} 6 px above the ${HINT} label shows its tooltip: ${JSON.stringify(tip)}`);
  assert.deepStrictEqual(bad, [], `${tag}: what sticks out of the card's body is not clipped`);
};

// TASK 1100 (BUG-900): the open Mesh card beside the operation card: inside the view, its header whole, each row reachable (scrolled to: block 'nearest', as a finger or
// the wheel does; its centre on the Mesh card, in its body's box, nothing over it), what sticks out of its body not clipped; then its body back at its top
const meshCheck = async (tag, mobile) => {
  const m = await evalJs(`(() => { const R = (e) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, h: r.height }; };
    const P = document.querySelector('#prepare-panel'), stl = P.querySelector('.stl-card'), body = P.querySelector('.stl-body'), rows = [];
    for (const row of P.querySelectorAll('.stl-row')) {
      row.scrollIntoView({ block: 'nearest' });
      const r = row.getBoundingClientRect(), b = body.getBoundingClientRect(), c = stl.getBoundingClientRect(), x = r.left + Math.min(r.width / 2, 40), y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);
      rows.push({ row: row.dataset.row, y, onTop: !!hit && row.contains(hit), inBody: y > b.top && y < b.bottom, inCard: y > c.top && y < c.bottom, hit: hit ? hit.tagName + '.' + hit.className : null });
    }
    body.scrollTop = 0;
    return { view: R(document.getElementById('view-prepare')), stl: R(stl), head: R(P.querySelector('.stl-head-row')), body: R(body), rows }; })()`);
  console.log(`${tag} the Mesh card: ${JSON.stringify(m)}`);
  assert.ok(inside(m.stl, m.view), `${tag}: the Mesh card is inside the Prepare view: ${JSON.stringify(m.stl)}`);
  assert.ok(inside(m.head, m.stl), `${tag}: the Mesh card's header is whole: ${JSON.stringify(m.head)} in ${JSON.stringify(m.stl)}`);
  for (const r of m.rows) assert.ok(r.onTop && r.inBody && r.inCard, `${tag}: the Mesh card's row ${r.row} is reachable (its centre on the card, in its body): ${JSON.stringify(r)}`);
  await sleep(100);
  await overhang(`${tag}-mesh`, mobile, MESH_PARTS);
};

const checkCard = async ({ w, h, mobile, foldMesh = false }) => {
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
  // TASK 1130: the Mesh card is not shown while an operation is open (index.html), so its own content (TASK 1100) is checked BEFORE the operation is made: it is the only
  // card in the column, open (a desktop window; a phone's is folded: nothing to check)
  if (await evalJs(`document.querySelector('#prepare-panel .stl-card').dataset.open === 'true'`)) await meshCheck(tag, mobile);
  await typeLive(t, 'roughing'); // the toolbar's Roughing: a new operation, its card open
  await waitFor(`!document.querySelector('#prepare-panel .cut-card').hidden && !document.querySelector('#prepare-panel .cut-actions').hidden`, `${tag}: the operation's card`);
  await sleep(300);
  assert.ok(!await evalJs(`document.querySelector('#prepare-panel .stl-card').getClientRects().length > 0`), `${tag}: the Mesh card is not shown while the operation is open (TASK 1130)`);
  if (await evalJs(`(() => { const b = document.querySelector('#prepare-panel .cut-tab[data-tab="tool"]'); return !!b && !b.classList.contains('is-active'); })()`)) await clickEl('#prepare-panel .cut-tab[data-tab="tool"]');
  await sleep(200);
  const L = await layout();
  console.log(`${tag} layout: ${JSON.stringify(L)}`);
  await shot(`${PHASE}-${tag}.png`);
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
  if (mobile) for (const k of ['tab', 'ok', 'cancel', 'preview']) assert.ok(L[k] && L[k].h >= 44 - 0.5, `${tag}: the ${k} target is >= 44 px tall: ${JSON.stringify(L[k])}`);
  // a card that fits its column is unchanged: the note area keeps its three lines
  const natural = await evalJs(`(() => { const c = document.querySelector('#prepare-panel .cut-card'), rows = c.querySelector('.cut-rows'); return rows.scrollHeight <= rows.clientHeight + 0.5; })()`);
  if (natural) assert.ok(Math.abs(L.note.h - 4.2 * L.noteEm) < 1, `${tag}: the card fits: its note area keeps its three lines (4.2em = ${4.2 * L.noteEm} px): ${JSON.stringify(L.note)}`);
  await clickEl('#prepare-panel .cut-cancel');
  return L;
};

try {
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000); await waitForApp('design-canvas');
  const failed = [];
  // 1280 x 500 with the Mesh card OPEN (TASK 1100, BUG-900: before, the open Mesh card (300 px, it never gave way on a wide screen) left the operation's card ~47 px,
  // its title only); the same window with the Mesh card folded is the card's own short case (TASK 1098)
  for (const vp of [{ w: 844, h: 390, mobile: true }, { w: 390, h: 844, mobile: true }, { w: 1280, h: 800, mobile: false }, { w: 1280, h: 500, mobile: false }]) {
    try { await checkCard(vp); } catch (e) { failed.push(`${vp.w}x${vp.h}: ${e.message}`); console.log(`FAIL ${vp.w}x${vp.h}: ${e.message}`); }
  }
  assert.deepStrictEqual(failed, [], 'every viewport');
  assert.deepStrictEqual(problems, [], 'no console error / page exception');
  console.log(`landscape-card-1098-live: ok (${net.blocked().length} non-local requests blocked)`);
} finally {
  await close();
}
