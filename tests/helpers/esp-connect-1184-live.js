// tests/helpers/esp-connect-1184-live.js — TASK 1184 (split per host in 1187f: one file ran 2 hosts x 3 views + 2 apps and hit the gate's 90 s file limit in
// every merge run of 2026-12-23; tests/esp-connect-1184-{sketchstudio,shaper}-{desktop,away,phone}-live.test.js each run one share; 66-69 s per host, then 56-59 s per desktop half, alone, were still too near the limit): the ESP Panel client's own connect controls in SketchStudio and Shaper, against a FAKE board (a node ws
// server speaking esp32-lab's panel/SPEC.md as the real board does over Wi-Fi). Never the real board:
//   The page is served on http://127.0.0.1, where the client's connect (link.connect, via 'auto') goes Wi-Fi to ws://esp32-lab.local:82/panel and its
//   hideWhenAway look (the footer button) fetches http://esp32-lab.local/panel. tests/esp-board-guard.js (THIS TEST's browser, not the app) sends both to the
//   fake board, refuses any other WebSocket, and makes esp32-lab.local resolve to nothing. The app's code is the same as on the live site.
//   A  setting off: no connect button beside the footer's Settings gear, the client never fetched.
//   A2 setting on with the board AWAY (off): the client hides the footer button (hideWhenAway) while the Settings control shows "off"; the board comes ON:
//      the client's look finds it (a probe that reaches the fake board) and the button shows Connect, without a hello (finding it never takes it).
//   B  the user's click on the row (Settings > ESP): the client's connect control under the row, above the Board | Screen switches; the compact connect
//      button just left of the gear. The fake board stays silent: both show "connecting" (the button: Connecting…).
//   C  a click on the button while connecting stops (Connect, state off); a click on Connect links (Board, state linked); a click while linked disconnects
//      (Connect again); the Settings control shows the same state each time (both follow one link).
//   D  (esp32-lab fd8ccf1: a user's Connect TAKES the board) another app takes it from this page: ONE notice "B-spline took the board", the panels back on
//      screen, the button plain Connect (the control too); Connect takes it back (the FAKE board only): ONE notice "Took the board from B-spline".
//   D2 a quiet reconnect (page load) meets the board held by another app: it never takes (hello without take): busy, ONE notice (ours), the button Connect;
//      the user's Connect takes it: ONE notice "Took the board from Pen Plotter" (pictured). Every event: exactly one notice (C too: Stop, Connect, Disconnect).
//   E  setting off: the button, the control and the switches go.
//   F  the footer fits with the button: desktop 1280 x 800, phone 390 x 844, phone sideways 844 x 390 (no horizontal overflow, the button inside the
//      viewport, on the gear's row, overlapping nothing).
//   G  Pen Plotter and Trace: no button, the client never fetched, even with the setting stored on.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { launchBrowser, sendRealKey, sleep } from './cdp-browser.js';
import { resetBufferLive } from './reset-buffer.js';
import { touchGestures } from './touch-gestures.js';
import { guardBoard, GUARD_ARGS, BOARD_WS } from '../esp-board-guard.js';
import { LIBRARY_URL as ICON_LIBRARY_URL } from '../../packages/ui/vendor/icon-loader/icon-loader.js';

const EVID = path.join(process.cwd(), '.evidence', '1184');
fs.mkdirSync(EVID, { recursive: true });

// ── the fake board (SPEC 8.3, esp32-lab fd8ccf1 / Palette 0.31): mode 'normal' or 'silent' (accepts the socket, never answers). heldBy: another app's name
// while it holds the board: a hello without take gets error busy (for the app, with the holder); a hello with take: true takes it (the device hello says
// took: whose it was). takeAway(name): another app takes it from this page (error taken, for this app, by that app), then the link is dropped. ──
function fakeBoard() {
  const wss = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  const b = { wss, mode: 'normal', power: true, heldBy: null, hellos: [], conns: 0, sock: null, appId: null };
  b.ready = new Promise((r) => wss.on('listening', r));
  const helloOf = (extra = {}) => JSON.stringify({ t: 'hello', v: 1, role: 'device', device: { name: 'Fake board 1184', kind: 'test' }, screen: { w: 240, h: 320, shape: 'rect', touch: true },
    icon: { size: 32, format: 'a4' }, max: 15360, ...extra });
  wss.on('connection', (ws) => {
    if (!b.power) { ws.terminate(); return; } // off: nothing answers
    b.conns++;
    const mode = b.mode;
    ws.on('message', (data) => {
      for (const line of String(data).split('\n')) {
        if (!line.trim()) continue;
        const m = JSON.parse(line);
        if (m.t === 'ping') ws.send(JSON.stringify({ t: 'pong', n: m.n }));
        if (m.t !== 'hello') continue;
        b.hellos.push(m);
        if (mode === 'silent') continue;
        if (b.heldBy && !m.take) { ws.send(JSON.stringify({ t: 'error', code: 'busy', for: m.app.id, msg: `held by ${b.heldBy}`, holder: { app: { id: 'other', name: b.heldBy }, via: 'bluetooth', for_s: 42 } })); continue; }
        const took = b.heldBy && m.take ? { took: { app: { name: b.heldBy } } } : {};
        b.heldBy = null; b.sock = ws; b.appId = m.app.id;
        ws.send(helloOf(took));
      }
    });
  });
  b.takeAway = (name) => {
    const ws = b.sock;
    ws.send(JSON.stringify({ t: 'error', code: 'taken', for: b.appId, msg: `taken over by ${name}`, by: { app: { id: 'bspline', name } } }));
    b.heldBy = name; b.sock = null;
    setTimeout(() => ws.close(), 100);
  };
  b.url = () => `ws://127.0.0.1:${wss.address().port}/panel`;
  b.close = () => new Promise((r) => { for (const c of wss.clients) c.terminate(); wss.close(r); });
  return b;
}

const HOSTS = {
  sketchstudio: { url: '/apps/sketchstudio/index.html', canvas: 'svgCanvas', ribbon: 'toolsRibbon' },
  shaper: { url: '/apps/shaper/index.html', canvas: 'design-canvas', ribbon: 'design-ribbon' },
};
const VIEWS = {
  desktop: { width: 1280, height: 800, phone: false },
  phone: { width: 390, height: 844, phone: true },
  sideways: { width: 844, height: 390, phone: true },
};

const md5s = [];
async function session(host, viewName, run) {
  const V = VIEWS[viewName];
  const cdp = await launchBrowser({ tag: `1184-${host}-${viewName}`, width: V.width, height: V.height, args: GUARD_ARGS });
  if (!cdp) { console.log('skipped: no headless browser'); return false; }
  const board = fakeBoard();
  await board.ready;
  const { port, send, evalJs, waitFor, navigate, waitForApp } = cdp;
  try {
    if (V.phone) {
      await send('Emulation.setDeviceMetricsOverride', { width: V.width, height: V.height, deviceScaleFactor: 2, mobile: true });
      await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    }
    const guard = await guardBoard(cdp, { fakeWs: board.url(), power: () => board.power });
    // the notices each page shows, in order, from its first script on (TEST bookkeeping: one notice per event is asserted from it)
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__notes1184 = []; window.__espStatuses = []; new MutationObserver((ms) => { for (const m of ms) {
      const target = m.target && m.target.nodeType === 3 ? m.target.parentElement : m.target;
      if (target && target.matches && target.matches('.esp-connect-button') && target.title && window.__espStatuses[window.__espStatuses.length - 1] !== target.title) window.__espStatuses.push(target.title);
      for (const n of m.addedNodes) { if (n.nodeType !== 1) continue;
        const btn = n.matches && n.matches('.esp-connect-button') ? n : n.querySelector && n.querySelector('.esp-connect-button');
        if (btn && btn.title && window.__espStatuses[window.__espStatuses.length - 1] !== btn.title) window.__espStatuses.push(btn.title);
        const e = n.matches('[data-level]') ? n : n.querySelector('[data-level]'); if (e && e.closest('#notification-container')) window.__notes1184.push(e.dataset.level + ': ' + e.textContent.trim().replace(/^[^A-Za-z]+/, '')); } } })
      .observe(document, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['title'] });` });
    const reqs = [];
    await send('Network.enable');
    cdp.ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.method === 'Network.requestWillBeSent') reqs.push(d.params.request.url); });
    const touch = touchGestures(send);
    const H = HOSTS[host] || { url: `/apps/${host}/index.html` };
    const t = {
      cdp, board, guard, reqs, H, V, tag: `${host}-${viewName}`,
      vendorFetched: () => reqs.some((u) => u.includes('/packages/ui/vendor/esp-panel/')),
      async press(sel) {
        const p = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
        assert(p, 'nothing to press at ' + sel);
        if (V.phone) await touch.tap(p);
        else for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
        await sleep(250);
      },
      // a crop around the footer's right end (the button and the gear), at 3x so it reads; `wide` takes the whole footer row
      async shot(file, sel = '.sk-footer-end', { pad = 10, scale = 3 } = {}) {
        const clip = await evalJs(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); const x = Math.max(0, r.left - ${pad}), y = Math.max(0, r.top - ${pad}); return { x, y, width: Math.min(innerWidth - x, r.width + ${2 * pad}), height: Math.min(innerHeight - y, r.height + ${2 * pad}), scale: ${scale} }; })()`);
        const buf = Buffer.from((await send('Page.captureScreenshot', { format: 'png', clip })).data, 'base64');
        fs.writeFileSync(path.join(EVID, file), buf);
        md5s.push(file);
      },
      settings: (patch) => evalJs(`(() => { const k = 'sketch-studio-settings'; const s = JSON.parse(localStorage.getItem(k) || '{}'); Object.assign(s, ${JSON.stringify(patch)}); localStorage.setItem(k, JSON.stringify(s)); return true; })()`),
      async open() {
        await navigate(`http://127.0.0.1:${port}${H.url}`, 20000);
        if (!H.canvas) return;
        if (await evalJs(`!!document.querySelector('.sk-header-tab[data-tab="design"]') && !document.querySelector('#${H.canvas}').getBoundingClientRect().width`)) await evalJs(`document.querySelector('.sk-header-tab[data-tab="design"]').click()`);
        await waitForApp(H.canvas);
        await waitFor(`!!document.getElementById('btn-settings')`, 'the footer gear');
        await sleep(400);
      },
      mark: () => evalJs(`window.__notes1184.length`),
      // the notices since `from`, after the event has settled
      async notesSince(from) { await sleep(1200); return evalJs(`window.__notes1184.slice(${from})`); },
      // the header button's state and word, the Settings control's state and button text
      button: () => evalJs(`(() => { const r = document.querySelector('.sk-footer-end .esp-connect-compact'); if (!r) return null; const b = r.querySelector('.esp-connect-button');
        return { state: r.dataset.state, away: r.dataset.away === '1', shown: r.getBoundingClientRect().width > 0, word: b ? r.querySelector('.esp-connect-word').textContent : null, title: b ? b.title : null, next: r.parentElement.nextElementSibling && r.parentElement.nextElementSibling.id, parent: r.parentElement.className }; })()`),
      // how many connect buttons the user can see (the footer's and the drawer's): exactly one per layout
      visibleButtons: () => evalJs(`[...document.querySelectorAll('.esp-connect-compact')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right > 0 && r.left < innerWidth; }).map((e) => e.closest('.sk-footer-end') ? 'footer' : e.closest('.sk-sidebar-slot') ? 'drawer' : 'elsewhere')`),
      control: () => evalJs(`(() => { const r = document.querySelector('[data-row="ESP_PANEL"] .esp-connect:not(.esp-connect-compact)'); if (!r) return null;
        return { state: r.dataset.state, text: r.querySelector('.esp-connect-text').textContent, button: (r.querySelector('.esp-connect-button') || {}).textContent }; })()`),
      async waitState(state, what) { await waitFor(`(() => { const r = document.querySelector('.sk-footer-end .esp-connect-compact'); return !!r && r.dataset.state === ${JSON.stringify(state)} && r.dataset.away !== '1'; })()`, what, 8000); },
      async waitAway(away, what) { await waitFor(`(() => { const r = document.querySelector('.sk-footer-end .esp-connect-compact'); return !!r && (r.dataset.away === '1') === ${away}; })()`, what, 15000); },
      // the footer fits: no sideways overflow, the button inside the viewport, on the gear's row, overlapping no other footer control
      fit: () => evalJs(`(() => {
        const end = document.querySelector('.sk-footer-end'), foot = end.parentElement, btn = document.querySelector('.sk-footer-end .esp-connect-compact'), gear = document.getElementById('btn-settings');
        const R = (e) => { const r = e.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }; };
        const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
        const others = [...foot.querySelectorAll('button, a, .sk-account, .sk-save')].filter((e) => shown(e) && !btn.contains(e) && !e.contains(btn) && !e.closest('.sk-footer-controls-card'));
        const bb = btn.getBoundingClientRect();
        const overlaps = others.filter((e) => { const r = e.getBoundingClientRect(); return r.left < bb.right - 0.5 && r.right > bb.left + 0.5 && r.top < bb.bottom - 0.5 && r.bottom > bb.top + 0.5; }).map((e) => e.id || e.className);
        const g = gear.getBoundingClientRect();
        return { footer: R(foot), scrollW: foot.scrollWidth, clientW: foot.clientWidth, endScrollW: end.scrollWidth, endClientW: end.clientWidth, button: R(btn), gear: R(gear), vw: innerWidth, vh: innerHeight,
          sameRow: Math.abs((bb.top + bb.bottom) / 2 - (g.top + g.bottom) / 2) <= 2, overlaps, pointer: getComputedStyle(btn.querySelector('.esp-connect-button')).pointerEvents,
          hitIsButton: btn.contains(document.elementFromPoint((bb.left + bb.right) / 2, (bb.top + bb.bottom) / 2)) };
      })()`),
      async openSettingsEsp() {
        await t.press('#btn-settings');
        await waitFor(`!document.querySelector('.sk-style-panel').classList.contains('sk-hidden')`, 'the Settings panel open');
        await t.press('.sk-style-tab[data-tab="esp"]');
      },
      closeSettings: async () => { await sendRealKey(send, 'Escape', 'Escape', 27, 0); await sleep(250); },
      async openMenu(sel = '.sk-footer-end .esp-connect-button') {
        await t.press(sel);
        await waitFor(`!!document.querySelector('.esp-menu')`, 'the Board menu opened');
      },
      async closeMenu() {
        if (await evalJs(`!!document.querySelector('.esp-menu')`)) {
          await sendRealKey(send, 'Escape', 'Escape', 27, 0);
          await waitFor(`!document.querySelector('.esp-menu')`, 'the Board menu closed');
        }
      },
      async pressMenuAct(label) {
        const ok = await evalJs(`(() => { const b = [...document.querySelectorAll('.esp-menu button')].find((x) => x.textContent === ${JSON.stringify(label)});
          if (!b) return false; b.click(); return true; })()`);
        assert(ok, `${t.tag}: no action "${label}" in the Board menu`);
        await sleep(250);
      },
      async pressMenuMode(label) {
        const ok = await evalJs(`(() => { const b = [...document.querySelectorAll('.esp-menu .esp-settings-tile')].find((x) => x.textContent.trim() === ${JSON.stringify(label)});
          if (!b) return false; b.click(); return true; })()`);
        assert(ok, `${t.tag}: no mode tile "${label}" in the Board menu`);
        await sleep(250);
      },
    };
    await run(t);
    assert.deepEqual(cdp.dialogs.filter((d) => d !== 'beforeunload'), [], `${t.tag}: no prompt/alert/confirm dialog opened during Connect`);
    // TASK 1188: app-icons.js requests ICON_LIBRARY_URL on load (blocked locally by the guard and host-resolver-rules; nothing leaves the browser).
    // Any OTHER request to pages.dev (such as the Material Symbols font or Lucide SVGs) must remain zero.
    assert.deepEqual(guard.assetRequests.filter((u) => u !== ICON_LIBRARY_URL), [], `${t.tag}: no non-icon-library request to pages.dev (e.g. font)`);
    assert.deepEqual(guard.cloudRequests, [], `${t.tag}: no request to workers.dev left the browser`);
    return true;
  } finally {
    await board.close();
    await cdp.close();
  }
}

function assertFits(f, tag) {
  assert(f.scrollW <= f.clientW + 1, `${tag}: the footer does not overflow sideways: ${JSON.stringify(f)}`);
  assert(f.endScrollW <= f.endClientW + 1, `${tag}: the footer's right end does not overflow: ${JSON.stringify(f)}`);
  assert(f.button.l >= 0 && f.button.r <= f.vw && f.button.t >= 0 && f.button.b <= f.vh, `${tag}: the button is inside the viewport: ${JSON.stringify(f)}`);
  assert(f.button.r <= f.gear.l, `${tag}: the button is left of the gear: ${JSON.stringify(f)}`);
  assert(f.sameRow, `${tag}: the button is on the gear's row (no wrap): ${JSON.stringify(f)}`);
  assert.deepEqual(f.overlaps, [], `${tag}: the button overlaps no footer control: ${JSON.stringify(f)}`);
  assert(f.hitIsButton, `${tag}: a press on the button reaches it (pointer-events ${f.pointer}): ${JSON.stringify(f)}`);
}

/** Runs, for each of `hosts`, A-D and F on the desktop (`desktop`), A2, D2 and E on the desktop (`away`) and F on the phone, portrait and sideways (`phone`); G for each of `others` (apps without the board). */
export async function runEspConnect1184({ hosts, desktop = false, away = false, phone = false, others = [], name }) {
// ── A-E on the desktop, per host ──
for (const host of desktop ? hosts : []) {
  await session(host, 'desktop', async (t) => {
    const { tag, board } = t;
    const { evalJs, waitFor } = t.cdp;
    await resetBufferLive(t.cdp);
    await t.settings({ ESP_PANEL: false });
    await t.open();
    // A. off
    assert.equal(await t.button(), null, `${tag} A: no connect button while the setting is off`);
    assert.equal(await evalJs(`!!document.querySelector('.esp-connect')`), false, `${tag} A: no connect control anywhere`);
    assert.equal(t.vendorFetched(), false, `${tag} A: the client is not fetched while off`);
    const offFooter = await evalJs(`(() => { const r = document.querySelector('.sk-footer-end').parentElement.getBoundingClientRect(); return { h: Math.round(r.height), t: Math.round(r.top) }; })()`);
    await t.shot(`${host}-desktop-1-off.png`);
    console.log(`${tag} A ok: off, no button, client not fetched`);

    // B. the row's click (silent board): the control under the row above the switches, the button left of the gear, both connecting
    board.mode = 'silent';
    await t.openSettingsEsp();
    await t.press('[data-row="ESP_PANEL"] input');
    await t.waitState('connecting', 'the button connecting after the row click');
    // the client gives a silent board 4 s for its hello: read and picture both controls at once
    let b = await t.button(), c = await t.control();
    await t.shot(`${host}-desktop-3-connecting.png`);
    await t.shot(`${host}-settings-esp-connecting.png`, '[data-row="ESP_PANEL"]', { scale: 2 });
    assert.equal(t.vendorFetched(), true, `${tag} B: the row's click fetched the client`);
    const order = await evalJs(`[...document.querySelector('[data-row="ESP_PANEL"]').children].map((e) => e.className.split(' ')[0])`);
    const ci = order.indexOf('esp-connect'), pi = order.indexOf('esp-place');
    assert(ci >= 0 && pi === -1, `${tag} B: the connect control is under the row and the switches are absent: ${JSON.stringify(order)}`);
    assert.deepEqual([b.next, b.parent], ['btn-settings', 'sk-footer-item'], `${tag} B: the button sits just left of the gear: ${JSON.stringify(b)}`);
    assert.equal(b.word, 'Connecting…', `${tag} B: the button says Connecting…`);
    assert.equal(c.state, 'connecting', `${tag} B: the Settings control is connecting too: ${JSON.stringify(c)}`);
    assert.equal(c.button, 'Stop', `${tag} B: the control offers Stop`);
    await t.closeSettings();
    // USB-first probe (navigator.serial.getPorts) takes ~1.7 s in headless before falling back to Wi-Fi
    for (let i = 0; i < 100 && board.hellos.length === 0; i++) await sleep(50);
    assert(board.hellos.length >= 1 && board.hellos[0].app.id === host, `${tag} B: the click reached the FAKE board through the client's auto (Wi-Fi on http): ${JSON.stringify(board.hellos)}`);
    console.log(`${tag} B ok: row order ${order.join(' > ')}; button ${JSON.stringify(b)}; control ${JSON.stringify(c)}; statuses ${JSON.stringify(await evalJs('window.__espStatuses'))}; dialogs=${JSON.stringify(t.cdp.dialogs)}`);

    // C. clicking the Board button opens the menu; the menu acts on the link; the control follows; ONE notice per event
    let mark = await t.mark();
    await t.openMenu(); // Connecting… (or Retrying… once the silent board's 4 s are up) -> Stop in menu
    await t.pressMenuAct('Stop');
    await t.waitState('off', 'Stop: off');
    let notes = await t.notesSince(mark);
    assert.deepEqual(notes, ['info: ESP panel not connected (turned off).'], `${tag} C: Stop: one notice: ${JSON.stringify(notes)}`);
    b = await t.button();
    assert.equal(b.word, 'Connect', `${tag} C: off says Connect: ${JSON.stringify(b)}`);
    await t.closeMenu();
    await t.shot(`${host}-desktop-2-connect.png`);
    board.mode = 'normal';
    const hellosBefore = board.hellos.length;
    mark = await t.mark();
    await t.openMenu();
    await t.pressMenuAct('Connect'); // Connect -> linked
    await t.waitState('linked', 'Connect: linked to the fake board');
    await t.closeMenu();
    notes = await t.notesSince(mark);
    assert.deepEqual(notes, ['success: Board connected'], `${tag} C: Connect: one notice, the client's text: ${JSON.stringify(notes)}`);
    assert.equal(board.hellos.length, hellosBefore + 1, `${tag} C: one hello to the fake board`);
    assert.equal(board.hellos[hellosBefore].take, true, `${tag} C: a user's Connect takes (hello take: true)`);
    b = await t.button();
    assert.equal(b.word, 'Board', `${tag} C: linked says Board: ${JSON.stringify(b)}`);
    assert(/click for the board menu/.test(b.title), `${tag} C: the tooltip says a click opens the board menu: ${b.title}`);
    await t.shot(`${host}-desktop-4-board.png`);
    await t.openSettingsEsp();
    c = await t.control();
    assert.deepEqual([c.state, c.text, c.button], ['linked', 'Board: linked (Wi-Fi)', 'Disconnect'], `${tag} C: the Settings control shows the same link: ${JSON.stringify(c)}`);
    await t.shot(`${host}-settings-esp-linked.png`, '[data-row="ESP_PANEL"]', { scale: 2 });
    await t.closeSettings();
    mark = await t.mark();
    await t.openMenu();
    assert.equal(await evalJs(`(() => { const d = [...document.querySelectorAll('.esp-menu button')].find((b) => b.textContent === 'Disconnect'); return !!d && document.activeElement !== d; })()`), true, `${tag} C: after the menu opens, document.activeElement is not Disconnect`);
    await t.pressMenuAct('Disconnect'); // linked -> disconnect
    await t.waitState('off', 'Disconnect in menu disconnects');
    await t.closeMenu();
    notes = await t.notesSince(mark);
    assert.deepEqual(notes, ['info: ESP panel not connected (turned off).'], `${tag} C: Disconnect: one notice: ${JSON.stringify(notes)}`);
    c = await t.control();
    assert.deepEqual([c.state, c.button], ['off', 'Connect'], `${tag} C: the Settings control is off too (in step): ${JSON.stringify(c)}`);
    console.log(`${tag} C ok: Connecting… -> Stop -> Connect -> Board -> Disconnect; control ${JSON.stringify(c)}`);

    // D. another app takes the board from this page (SPEC 8.3 taken): "B-spline took the board" (one notice), the panels back on screen, the button Connect;
    // Take over in the Board menu takes it back (the FAKE board only): "Took the board from B-spline" (one notice)
    await t.openMenu();
    await t.pressMenuAct('Connect');
    await t.waitState('linked', 'linked again');
    // TASK 1189: Tools mode is active by default (no legacy Board | Screen switches); ribbon leaves screen when linked
    assert.equal(await evalJs(`document.querySelector('.esp-menu .esp-settings-tile[aria-checked="true"]')?.textContent.trim()`), 'Tools', `${tag} D: Tools mode active by default`);
    assert.equal(await evalJs(`document.querySelectorAll('.esp-menu .esp-menu-row').length`), 0, `${tag} D: no legacy Board | Screen switches`);
    await t.closeMenu();
    await waitFor(`document.getElementById('${t.H.ribbon}').getAttribute('data-esp-placed') === 'device'`, 'the ribbon on the board');
    mark = await t.mark();
    board.takeAway('B-spline');
    await t.waitState('taken', 'taken by another app');
    notes = await t.notesSince(mark);
    assert.deepEqual(notes, ['info: B-spline took the board'], `${tag} D: taken: one notice, the client's text: ${JSON.stringify(notes)}`);
    await waitFor(`!document.getElementById('${t.H.ribbon}').hasAttribute('data-esp-placed')`, 'the ribbon back on screen once taken');
    b = await t.button();
    assert.deepEqual([b.state, b.word], ['taken', 'Connect'], `${tag} D: taken: the button is plain Connect: ${JSON.stringify(b)}`);
    assert(/taken by B-spline/.test(b.title), `${tag} D: the tooltip names who took it: ${b.title}`);
    await t.shot(`${host}-desktop-5-taken.png`);
    await t.openSettingsEsp();
    c = await t.control();
    assert.deepEqual([c.state, c.text, c.button], ['taken', 'Board: taken by B-spline', 'Connect'], `${tag} D: the Settings control shows the same: ${JSON.stringify(c)}`);
    await t.shot(`${host}-settings-esp-taken.png`, '[data-row="ESP_PANEL"]', { scale: 2 });
    await t.closeSettings();
    let before = board.hellos.length;
    mark = await t.mark();
    await t.openMenu();
    await t.pressMenuAct('Take over'); // Take over takes it back, from the FAKE board's other app
    await t.waitState('linked', 'Take over takes it back');
    await t.closeMenu();
    notes = await t.notesSince(mark);
    assert.deepEqual(notes, ['success: Took the board from B-spline'], `${tag} D: taken back: one notice: ${JSON.stringify(notes)}`);
    assert.equal(board.hellos[before].take, true, `${tag} D: Connect says hello with take: true`);
    await waitFor(`document.getElementById('${t.H.ribbon}').getAttribute('data-esp-placed') === 'device'`, 'the ribbon on the board again');
    console.log(`${tag} D ok: taken (${b.title}) -> Connect -> linked, notices one per event`);

    // F (desktop): the footer fits, its height unchanged
    const f = await t.fit();
    assertFits(f, `${tag} F`);
    assert.equal(f.footer.h, offFooter.h, `${tag} F: the footer's height is unchanged by the button: ${JSON.stringify(f)}`);
    assert.deepEqual(await t.visibleButtons(), ['footer'], `${tag} F: exactly one connect button shows (the footer's; the drawer's copy is a phone-upright one)`);
    console.log(`${tag} F ok desktop: ${JSON.stringify(f)}`);
    await t.shot(`${host}-desktop-footer-linked-wide.png`, ':has(> .sk-footer-end)', { pad: 0, scale: 2 });

  });
}

// ── A2, D2, E on the desktop, per host: from a page that links on load (the client's own record names the board, as F on the phone) ──
for (const host of away ? hosts : []) {
  await session(host, 'desktop', async (t) => {
    const { tag, board } = t;
    const { evalJs, waitFor } = t.cdp;
    let b, c, before, mark, notes;
    await resetBufferLive(t.cdp);
    await t.settings({ ESP_PANEL: true });
    await evalJs(`(localStorage.setItem('espPanel.${host}.kind', 'websocket'), localStorage.setItem('espPanel.${host}.ws', '${BOARD_WS}'), localStorage.setItem('espPanel.${host}.auto', '1'), true)`);
    await t.open();
    await t.waitState('linked', 'linked on load');

    // A2. the board goes AWAY (off) while the setting is on: the client hides the footer button, the Settings control still shows the status; the board
    // comes back ON: the client's look finds it (its probe reaches the fake board) and the button shows Connect, with no hello (it never takes the board)
    await t.openMenu();
    assert.equal(await evalJs(`(() => { const d = [...document.querySelectorAll('.esp-menu button')].find((b) => b.textContent === 'Disconnect'); return !!d && document.activeElement !== d; })()`), true, `${tag} C: after the menu opens, document.activeElement is not Disconnect`);
    await t.pressMenuAct('Disconnect'); // linked -> disconnect
    await t.closeMenu();
    await t.waitState('off', 'disconnected before the board goes away');
    board.power = false;
    const probesBefore = t.guard.probes.length, hellosAway = board.hellos.length;
    await t.waitAway(true, 'the button hidden while the board is away');
    let away = await t.button();
    assert.deepEqual([away.away, away.shown], [true, false], `${tag} A2: away: the button is hidden by the client: ${JSON.stringify(away)}`);
    await t.shot(`${host}-desktop-0-away.png`);
    await t.openSettingsEsp();
    c = await t.control();
    assert.deepEqual([c.state, c.text, c.button], ['off', 'Board: off', 'Connect'], `${tag} A2: the Settings control always shows (status visible): ${JSON.stringify(c)}`);
    assert.equal(await evalJs(`document.querySelector('[data-row="ESP_PANEL"] .esp-connect:not(.esp-connect-compact)').getBoundingClientRect().height > 0`), true, `${tag} A2: the Settings control is on screen while the board is away`);
    await t.shot(`${host}-settings-esp-away.png`, '[data-row="ESP_PANEL"]', { scale: 2 });
    await t.closeSettings();
    board.power = true;
    await t.waitAway(false, 'the button back once the board is on');
    away = await t.button();
    assert.deepEqual([away.state, away.word, away.shown], ['off', 'Connect', true], `${tag} A2: on again: the button shows Connect: ${JSON.stringify(away)}`);
    const probes = t.guard.probes.slice(probesBefore);
    assert(probes.some((p) => !p.on) && probes.some((p) => p.on), `${tag} A2: the client looked while away and found the board on: ${JSON.stringify(probes)}`);
    assert(probes.every((p) => p.url === 'http://esp32-lab.local/panel'), `${tag} A2: every look is the board's /panel page (sent to the fake board by the guard): ${JSON.stringify(probes)}`);
    assert.equal(board.hellos.length, hellosAway, `${tag} A2: finding the board said no hello (it never takes it)`);
    console.log(`${tag} A2 ok: away -> hidden, on -> Connect; probes ${JSON.stringify(probes)}`);

    // D2. busy: a QUIET reconnect (a page load with the setting on) meets a board another app holds: it never takes (hello without take), one notice
    // (ours: it was not taken), the button says Connect; the user's Connect takes it (the FAKE board only): "Took the board from Pen Plotter", one notice
    board.heldBy = 'Pen Plotter';
    await evalJs(`(localStorage.setItem('espPanel.${host}.kind', 'websocket'), localStorage.setItem('espPanel.${host}.ws', '${BOARD_WS}'), localStorage.setItem('espPanel.${host}.auto', '1'), true)`);
    before = board.hellos.length;
    await t.open(); // the page again (notices counted from here)
    await t.waitState('busy', 'the quiet reconnect finds the board held');
    assert.equal(board.hellos.length, before + 1, `${tag} D2: one quiet reconnect`);
    assert.equal(!!board.hellos[before].take, false, `${tag} D2: a reconnect by itself never takes: ${JSON.stringify(board.hellos[before])}`);
    notes = await t.notesSince(0);
    assert.deepEqual(notes, ['warning: The ESP panel is in use by another app: held by Pen Plotter. It was not taken.'], `${tag} D2: busy: one notice: ${JSON.stringify(notes)}`);
    b = await t.button();
    assert.deepEqual([b.state, b.word], ['busy', 'Connect'], `${tag} D2: busy: the button says Connect: ${JSON.stringify(b)}`);
    assert(/in use by Pen Plotter/.test(b.title) && /click for the board menu/.test(b.title), `${tag} D2: the tooltip names the holder: ${b.title}`);
    await t.shot(`${host}-desktop-6-busy.png`);
    await t.openSettingsEsp();
    c = await t.control();
    assert.deepEqual([c.state, c.text, c.button], ['busy', 'Board: in use by Pen Plotter', 'Connect'], `${tag} D2: the Settings control shows the same: ${JSON.stringify(c)}`);
    await t.shot(`${host}-settings-esp-busy.png`, '[data-row="ESP_PANEL"]', { scale: 2 });
    await t.closeSettings();
    before = board.hellos.length;
    mark = await t.mark();
    await t.openMenu();
    await t.pressMenuAct('Take over'); // Take over takes it, from the FAKE board's other app
    await t.waitState('linked', 'Connect takes the held board');
    await t.closeMenu();
    // the notice as it shows (the toast), pictured before it fades
    await waitFor(`[...document.querySelectorAll('#notification-container [data-level]')].some((e) => e.textContent.includes('Took the board from Pen Plotter'))`, 'the toast on screen');
    await sleep(600); // its fade-in done
    await t.shot(`${host}-desktop-7-took-toast.png`, '#notification-container', { pad: 8, scale: 2 });
    notes = await t.notesSince(mark);
    assert.deepEqual(notes, ['success: Took the board from Pen Plotter'], `${tag} D2: took it: one notice: ${JSON.stringify(notes)}`);
    assert.equal(board.hellos[before].take, true, `${tag} D2: the user's Connect says hello with take: true`);
    console.log(`${tag} D2 ok: quiet reconnect -> busy (no take), Connect -> took it from Pen Plotter; notices one per event`);

    // E. setting off: the button, the control and the menu go, and the client's board look stops (link.destroy). First the look runs: off, the board away
    await t.openMenu();
    assert.equal(await evalJs(`(() => { const d = [...document.querySelectorAll('.esp-menu button')].find((b) => b.textContent === 'Disconnect'); return !!d && document.activeElement !== d; })()`), true, `${tag} C: after the menu opens, document.activeElement is not Disconnect`);
    await t.pressMenuAct('Disconnect'); // linked -> disconnect
    await t.closeMenu();
    await t.waitState('off', 'disconnected');
    board.power = false;
    const probesRunning = t.guard.probes.length;
    await t.waitAway(true, 'away: the look is running');
    const t0 = Date.now();
    while (t.guard.probes.length < probesRunning + 2 && Date.now() - t0 < 15000) await sleep(200);
    assert(t.guard.probes.length >= probesRunning + 2, `${tag} E: the board look runs while the setting is on and the board away: ${t.guard.probes.length - probesRunning} looks`);
    await t.openSettingsEsp();
    await t.press('[data-row="ESP_PANEL"] input');
    await waitFor(`!document.querySelector('.esp-connect') && !document.querySelector('.esp-place') && !document.querySelector('.esp-menu')`, 'the button, control and menu gone once off');
    const probesAtOff = t.guard.probes.length;
    await sleep(8000); // the look runs every 3 s while away: two would have come
    assert.equal(t.guard.probes.length, probesAtOff, `${tag} E: no board look after the setting went off (link.destroy): ${JSON.stringify(t.guard.probes.slice(probesAtOff))}`);
    board.power = true;
    assert.equal(await evalJs(`!!document.querySelector('.sk-footer-item') || !!document.querySelector('.sk-sidebar-slot > *')`), false, `${tag} E: nothing left beside the gear or in the drawer`);
    await t.closeSettings();
    console.log(`${tag} E ok: off -> no button, no control, no switches; looks before off +${probesAtOff - probesRunning}, after off +0 in 8 s`);
  });
}

// ── F on the phone, portrait and sideways, per host: linked on load (a later visit after a Wi-Fi link: the client's own record names it) ──
for (const host of phone ? hosts : []) {
  for (const viewName of ['phone', 'sideways']) {
    await session(host, viewName, async (t) => {
      const { tag } = t;
      const { evalJs } = t.cdp;
      await resetBufferLive(t.cdp);
      await t.settings({ ESP_PANEL: false });
      await t.open();
      assert.equal(await t.button(), null, `${tag}: no button while off`);
      const offFit = await evalJs(`(() => { const end = document.querySelector('.sk-footer-end'), foot = end.parentElement; return { scrollW: foot.scrollWidth, clientW: foot.clientWidth, h: Math.round(foot.getBoundingClientRect().height), buttons: [...foot.querySelectorAll('button, .sk-account')].filter((e) => e.getBoundingClientRect().width > 0).map((e) => (e.id || e.className.split(' ')[0]) + ':' + Math.round(e.getBoundingClientRect().width)) }; })()`);
      console.log(`${tag} off footer: ${JSON.stringify(offFit)}`);
      await t.shot(`${host}-${viewName}-off.png`, '.sk-footer-end', { pad: 6 });
      await t.shot(`${host}-${viewName}-off-wide.png`, ':has(> .sk-footer-end)', { pad: 0, scale: 2 });
      await t.settings({ ESP_PANEL: true });
      await evalJs(`(localStorage.setItem('espPanel.${host}.kind', 'websocket'), localStorage.setItem('espPanel.${host}.ws', '${BOARD_WS}'), localStorage.setItem('espPanel.${host}.auto', '1'), true)`);
      await t.open();
      await t.waitState('linked', 'linked on load');
      await t.shot(`${host}-${viewName}-board-wide.png`, ':has(> .sk-footer-end)', { pad: 0, scale: 2 });
      const foot = await evalJs(`(() => { const foot = document.querySelector('.sk-footer-end').parentElement; return { scrollW: foot.scrollWidth, clientW: foot.clientWidth }; })()`);
      assert(foot.scrollW <= foot.clientW + 1, `${tag} F: the footer does not overflow sideways: ${JSON.stringify(foot)}`);
      if (viewName === 'sideways') {
        // the phone sideways: in the floating footer cluster, left of the gear, on a tile, taking the pointer
        const f = await t.fit();
        await t.shot(`${host}-${viewName}-board.png`, '.sk-footer-end', { pad: 6 });
        assertFits(f, `${tag} F`);
        assert.deepEqual(await t.visibleButtons(), ['footer'], `${tag} F: exactly one connect button shows (the footer's)`);
        await t.openMenu('.sk-footer-end .esp-connect-button'); // a tap opens the Board menu popover; Disconnect inside disconnects
        assert.equal(await evalJs(`!!document.querySelector('.esp-menu:not(.esp-menu-sheet)')`), true, `${tag} F: popover on 844 px sideways`);
        await t.pressMenuAct('Disconnect');
        await t.closeMenu();
        await t.waitState('off', 'Disconnect in menu disconnects');
        console.log(`${tag} F ok: ${JSON.stringify(f)}`);
      } else {
        // the phone upright: the footer row is full (nine buttons), so the footer's item is hidden and the drawer's copy shows, under the stage buttons
        assert.deepEqual(await t.visibleButtons(), [], `${tag} F: no connect button in the footer on a phone upright (the drawer is closed)`);
        await t.press('.sk-sidebar-chevron');
        await t.cdp.waitFor(`document.querySelector('.sk-sidebar-chevron').getAttribute('aria-expanded') === 'true'`, 'the drawer open');
        await sleep(400);
        assert.deepEqual(await t.visibleButtons(), ['drawer'], `${tag} F: exactly one connect button shows (the drawer's)`);
        const d = await evalJs(`(() => { const r = document.querySelector('.sk-sidebar-slot .esp-connect-compact'), b = r.querySelector('button').getBoundingClientRect(), st = document.querySelector('.sk-sidebar-stages');
          return { state: r.dataset.state, look: r.dataset.look, word: r.querySelector('.esp-connect-word').textContent, h: Math.round(b.height), l: Math.round(b.left), r: Math.round(b.right), vw: innerWidth, underStages: !st || st.getBoundingClientRect().bottom <= b.top + 1 }; })()`);
        assert.deepEqual([d.state, d.look, d.word, d.underStages], ['linked', 'plain', 'Board', true], `${tag} F: the drawer's button: linked, plain, under the stage buttons: ${JSON.stringify(d)}`);
        assert(d.h >= 44 && d.l >= 0 && d.r <= d.vw, `${tag} F: the drawer's button is a 44 px touch target inside the screen: ${JSON.stringify(d)}`);
        await t.shot(`${host}-${viewName}-drawer-board.png`, '.sk-sidebar', { pad: 0, scale: 2 });
        await t.openMenu('.sk-sidebar-slot .esp-connect-button'); // a tap opens the bottom sheet; Disconnect inside disconnects
        assert.equal(await evalJs(`!!document.querySelector('.esp-menu.esp-menu-sheet')`), true, `${tag} F: bottom sheet on 390 px upright`);
        await t.pressMenuAct('Disconnect');
        await t.closeMenu();
        await t.waitState('off', 'Disconnect in bottom sheet disconnects');
        assert.equal(await evalJs(`document.querySelector('.sk-sidebar-slot .esp-connect-compact').dataset.state`), 'off', `${tag} F: the drawer's button is off too (in step)`);
        console.log(`${tag} F ok: drawer ${JSON.stringify(d)}, footer ${JSON.stringify(foot)}`);
      }
    });
  }
}

// ── G. Pen Plotter and Trace: nothing, even with the setting stored on ──
for (const app of others) {
  await session(app, 'desktop', async (t) => {
    await t.open();
    await t.settings({ ESP_PANEL: true });
    await t.open();
    await t.cdp.waitFor(`!!document.getElementById('btn-settings')`, app + ' footer gear');
    await sleep(800);
    const r = await t.cdp.evalJs(`({ button: !!document.querySelector('.esp-connect'), row: !!document.querySelector('[data-row="ESP_PANEL"]'), settings: !!document.querySelector('.esp-settings') })`);
    assert.deepEqual(r, { button: false, row: false, settings: false }, `${app} G: no connect button, no row, no boardSettings: ${JSON.stringify(r)}`);
    assert.equal(t.vendorFetched(), false, `${app} G: the client is never fetched`);
    console.log(`${app} G ok: ${JSON.stringify(r)}, client not fetched`);
  });
}

const crypto = await import('node:crypto');
for (const f of md5s) console.log(`md5 ${crypto.createHash('md5').update(fs.readFileSync(path.join(EVID, f))).digest('hex')}  .evidence/1184/${f}`);
console.log(`${name}: ok`);
}
