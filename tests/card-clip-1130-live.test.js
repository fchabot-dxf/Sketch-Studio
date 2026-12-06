// tests/card-clip-1130-live.test.js — TASK 1130 (owner 2026-12-06, phone: "the menu still hides part of the form"). A Roughing and a Contour on a relief (an STL open), each tab, in the
// real page at 390 x 844 and 360 x 640 (real touch) and desktop 1280 x 800 (mouse), each phase from a cleared buffer (resetBufferLive). For each tab:
//  1. the form's scroll area runs down to the action bar: the gap between the scroll box's bottom and the bar's top is <= the card's declared spacing (its 12 px gap);
//  2. scrolled to the end, the last visible row's bottom is above the action bar's top (the bar covers no row that cannot be scrolled clear of it);
//  3. a row cut by the scroll box's foot with more below it shows a fade (the app's scroll-fade: packages/ui/scroll-fade.js), none while the rows fit or at the end;
//  4. the Heights tab's Depth placeholder ("From model") is legible in full: its text is not wider than its input's box, and the input's box does not meet the unit's box;
//  5. the form starts with its settings: no shape chip rows (the "shapes" label + list), the canvas toggles shapes.
// Screenshots (.evidence/1130/): <phase>-<w>x<h>-<type>-<tab>.png (PHASE env: before / after).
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
const EVID = path.resolve('.evidence/1130');
fs.mkdirSync(EVID, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1130-'));
const BLOCK = path.join(tmp, 'block.stl');
fs.writeFileSync(BLOCK, M.binaryStl(M.blockPocketHole()));

const cdp = await launchBrowser({ tag: '1130-card-clip', width: 390, height: 844 });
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
const openStl = async () => {
  await evalJs('delete window.showOpenFilePicker');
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

// every measurement of one tab, in one page call: the scroll area (the .cut-body, or .cut-rows where the rows scroll themselves), the action bar, the last visible row
const measure = (tab) => evalJs(`(() => {
  const P = '#prepare-panel ', q = (s) => document.querySelector(P + s), R = (e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, h: r.height }; };
  const card = q('.cut-card'), body = q('.cut-body'), rows = q('.cut-rows'), bar = q('.cut-actions');
  const scrolls = (e) => { const o = getComputedStyle(e).overflowY; return (o === 'auto' || o === 'scroll') && e.scrollHeight > e.clientHeight + 1; };
  // the scroll box whose content is the rows: the innermost scrolling ancestor of the last visible row
  const vis = [...rows.querySelectorAll(':scope > .cut-row, :scope > .cut-geo')].filter((e) => e.getClientRects().length);
  const last = vis[vis.length - 1];
  const box = scrolls(rows) ? rows : body;
  const cs = getComputedStyle(card);
  return { tab: ${JSON.stringify(tab)}, card: R(card), body: R(body), rows: R(rows), bar: R(bar), box: R(box), boxIs: box === rows ? 'rows' : 'body', scrollTop: box.scrollTop, maxScroll: box.scrollHeight - box.clientHeight,
    last: last ? { key: last.dataset.row || last.dataset.param || last.className, ...R(last) } : null, gap: parseFloat(cs.rowGap) || 12, chips: !!q('.cut-geo') && !!q('.cut-geo').getClientRects().length, geoRows: document.querySelectorAll(P + '.cut-geo-shape').length }; })()`);
const endOf = () => evalJs(`(() => { const P = '#prepare-panel ', q = (s) => document.querySelector(P + s), rows = q('.cut-rows'), body = q('.cut-body');
  for (const e of [rows, body]) if (e.scrollHeight > e.clientHeight + 1 && ['auto', 'scroll'].includes(getComputedStyle(e).overflowY)) e.scrollTop = e.scrollHeight; })()`);
const fadeOf = () => evalJs(`(() => { const body = document.querySelector('#prepare-panel .cut-body'), rows = document.querySelector('#prepare-panel .cut-rows');
  return [body, rows].map((e) => ({ cls: e.className, fade: e.dataset.fade || null, more: e.scrollHeight > e.clientHeight + 1 })); })()`);
// the Depth placeholder: its text's width at the field's font against the input's box, and the input's box against the unit's
const placeholder = () => evalJs(`(() => { const i = document.querySelector('#prepare-panel .cut-row[data-param="cutDepth"] .cut-depth'); if (!i || !i.getClientRects().length) return null;
  const u = i.parentElement.querySelector('.cut-unit'), cs = getComputedStyle(i), ph = getComputedStyle(i, '::placeholder'), c = document.createElement('canvas').getContext('2d');
  c.font = (ph.fontStyle) + ' ' + (ph.fontWeight) + ' ' + ph.fontSize + ' ' + cs.fontFamily; const w = c.measureText(i.placeholder).width, r = i.getBoundingClientRect(), ur = u.getBoundingClientRect();
  return { text: i.placeholder, textW: w, inputW: i.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), input: { left: r.left, right: r.right }, unit: { left: ur.left, right: ur.right }, value: i.value }; })()`);

const tabsOf = () => evalJs(`[...document.querySelectorAll('#prepare-panel .cut-tab')].filter((b) => b.getClientRects().length).map((b) => b.dataset.tab)`);
const checkCard = async ({ w, h, mobile }, type, bad) => {
  const tag = `${w}x${h}`;
  await resetBufferLive(cdp);
  touch = mobile;
  await send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: mobile ? 5 : 1 });
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile });
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000); await waitForApp('design-canvas'); await sleep(600);
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('DOC_UNIT', 'in'))`);
  await openStl();
  await typeLive(t, type);
  await waitFor(`!document.querySelector('#prepare-panel .cut-card').hidden && !document.querySelector('#prepare-panel .cut-actions').hidden`, `${tag} ${type}: the card`);
  await sleep(300);
  if (mobile && await evalJs(`document.querySelector('#prepare-panel .cut-card').dataset.open === 'false'`)) { await clickEl('#prepare-panel .cut-op-head'); await sleep(250); }
  const check = (ok, msg) => { if (!ok) bad.push(`${tag} ${type}: ${msg}`); };
  for (const tab of await tabsOf()) {
    await clickEl(`#prepare-panel .cut-tab[data-tab="${tab}"]`); await sleep(250);
    await evalJs(`document.querySelectorAll('#prepare-panel .cut-body, #prepare-panel .cut-rows').forEach((e) => { e.scrollTop = 0; })`); await sleep(100);
    const top = await measure(tab);
    await shot(`${PHASE}-${tag}-${type}-${tab}.png`);
    console.log(`${tag} ${type} ${tab}: ${JSON.stringify(top)}`);
    const gap = top.bar.top - top.box.bottom;
    check(gap <= top.gap + 0.5, `${tab}: the form's scroll box ends ${gap.toFixed(1)} px above the action bar (declared spacing ${top.gap}): box ${JSON.stringify(top.box)} bar ${JSON.stringify(top.bar)}`);
    check(top.geoRows === 0 && !top.chips, `${tab}: the form starts with its settings: no shape chip rows`);
    await endOf(); await sleep(150);
    const end = await measure(tab);
    check(!end.last || end.last.bottom <= end.bar.top + 0.5, `${tab}: scrolled to the end, the last row (${end.last && end.last.key}) ends at ${end.last && end.last.bottom} above the action bar's top ${end.bar.top}`);
    const fade = await fadeOf();
    const more = end.maxScroll > 1;
    if (more) { await evalJs(`document.querySelectorAll('#prepare-panel .cut-body, #prepare-panel .cut-rows').forEach((e) => { e.scrollTop = 0; })`); await sleep(150); }
    const fadeTop = await fadeOf();
    check(!more || fadeTop.some((f) => f.more && f.fade && f.fade.includes('down')), `${tab}: rows continue below the fold: the scroll fade shows: ${JSON.stringify(fadeTop)}`);
    check(more || fade.every((f) => !f.fade), `${tab}: the rows fit: no fade: ${JSON.stringify(fade)}`);
    if (tab === 'heights') {
      const p = await placeholder();
      check(p && p.textW <= p.inputW + 0.5 && p.input.right <= p.unit.left + 0.5, `${tab}: the Depth placeholder reads in full beside its unit: ${JSON.stringify(p)}`);
    }
  }
  await clickEl('#prepare-panel .cut-cancel');
};

try {
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000); await waitForApp('design-canvas');
  const bad = [];
  for (const vp of [{ w: 390, h: 844, mobile: true }, { w: 360, h: 640, mobile: true }, { w: 1280, h: 800, mobile: false }]) {
    for (const type of ['roughing', 'contour']) {
      try { await checkCard(vp, type, bad); } catch (e) { bad.push(`${vp.w}x${vp.h} ${type}: ${e.message}`); }
    }
  }
  for (const b of bad) console.log('FAIL ' + b);
  assert.deepStrictEqual(bad, [], 'every card, every tab');
  assert.deepStrictEqual(problems, [], 'no console error / page exception');
  console.log(`card-clip-1130-live: ok (${net.blocked().length} non-local requests blocked)`);
} finally {
  await close();
}
