// tests/esp-panel-1180-live.test.js — TASK 1180: the optional ESP Panel board in the real pages, against a FAKE board: a node WebSocket server (ws) that
// speaks esp32-lab's panel/SPEC.md (hello, layout, set, event, ping / pong) as the real board does over Wi-Fi. The page is served on http://127.0.0.1, where
// the vendored client may use a WebSocket (an https page only has Bluetooth): the client's own autoConnect reaches the fake board, as on a later visit after
// a WebSocket link (its storage names the last link, which this test writes as that earlier visit would have).
//   A  setting off: the row is there, unticked; the vendored client is never fetched; no Board | Screen switches; nothing on the ribbon changes.
//   B  the user's click on the row: the client is fetched, the switches appear under the row (Bluetooth asks the browser: headless shows no chooser).
//   C  on, linked to the fake board: hello (the app's id and short name), a layout (empty: nothing is placed on the board until the user chooses), the skin
//      read from the page (sectionInk / sectionRule included); the user's switch puts Tools on the board: the ribbon leaves the screen (data-esp-placed)
//      and the canvas grows; a tap on the board's Line tile: the app's tool is Line; L and P pressed in the app: the board's tile lights and the Polygon
//      section appears (Tool options first); a Sides value from the board: the app's side count changes, with no undo step; the board's socket closes:
//      the ribbon is back, showing the current tool, the canvas back to its size, a notice says the link was lost.
//   D  the same on a phone (390 x 844, touch).
//   E  Pen Plotter and Trace: no row, no tab.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { launchBrowser, sendRealKey, sleep } from './helpers/cdp-browser.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { guardBoard, GUARD_ARGS, BOARD_WS } from './esp-board-guard.js'; // TASK 1184: the row's click connects the client's way (Wi-Fi on http): kept on the fake board

const EVID = path.join(process.cwd(), '.evidence', '1180');
fs.mkdirSync(EVID, { recursive: true });

// ── the fake board ──

function fakeBoard() {
  const wss = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  const b = { wss, sock: null, refuse: false, msgs: [], raw: [], layout: null, values: {}, hellos: [] };
  b.ready = new Promise((r) => wss.on('listening', r));
  wss.on('connection', (ws) => {
    if (b.refuse) { ws.close(); return; }
    b.sock = ws;
    ws.on('message', (data) => {
      for (const line of String(data).split('\n')) {
        if (!line.trim()) continue;
        const m = JSON.parse(line);
        b.msgs.push(m);
        b.raw.push({ t: m.t, bytes: Buffer.byteLength(line, 'utf8'), m });
        if (m.t === 'hello') b.hellos.push(m);
        if (m.t === 'layout') b.layout = m;
        if (m.t === 'set') for (const [id, v] of Object.entries(m.values)) b.values[id] = { ...(b.values[id] || {}), ...(v !== null && typeof v === 'object' && !Array.isArray(v) ? v : { value: v }) };
        if (m.t === 'ping') ws.send(JSON.stringify({ t: 'pong', n: m.n }));
      }
    });
    ws.send(JSON.stringify({ t: 'hello', v: 1, role: 'device', device: { name: 'Fake board 1180', kind: 'test' }, screen: { w: 240, h: 320, shape: 'rect', touch: true },
      icon: { size: 32, format: 'a4', formats: ['a4', 'rgba4444'], sizes: [32, 56] }, rows: ['slide', 'divider'], max: 15360, skin: { colors: ['bg', 'sectionInk', 'sectionRule'], radius: [0, 16] } }));
  });
  b.url = () => `ws://127.0.0.1:${wss.address().port}/panel`;
  b.tap = (id) => b.sock.send(JSON.stringify({ t: 'event', rev: b.layout.rev, id, kind: 'tap' }));
  b.value = (id, value) => b.sock.send(JSON.stringify({ t: 'event', rev: b.layout.rev, id, kind: 'value', value, final: true }));
  b.ids = () => { const out = []; const walk = (items) => { for (const it of items || []) { if (it.id) out.push(it.id); walk(it.items); } }; for (const p of (b.layout ? b.layout.pages : [])) walk(p.items); return out; };
  b.pages = () => (b.layout ? b.layout.pages.map((p) => p.id) : []);
  b.waitFor = async (pred, what, ms = 10000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (pred()) return; await sleep(50); } throw new Error('fake board: timed out waiting for ' + what + '; pages ' + JSON.stringify(b.pages())); };
  b.close = () => new Promise((r) => { for (const c of wss.clients) c.terminate(); wss.close(r); });
  return b;
}

const HOSTS = {
  sketchstudio: { url: '/apps/sketchstudio/index.html', canvas: 'svgCanvas', ribbon: 'toolsRibbon', name: 'Sketch' },
  shaper: { url: '/apps/shaper/index.html', canvas: 'design-canvas', ribbon: 'design-ribbon', name: 'Shaper' },
};

async function phase(host, { phone = false } = {}) {
  const H = HOSTS[host];
  const tag = `${host}${phone ? '-phone' : ''}`;
  const cdp = await launchBrowser({ tag: '1180-' + tag, width: phone ? 390 : 1280, height: phone ? 844 : 800, args: GUARD_ARGS });
  if (!cdp) { console.log('skipped: no headless browser'); return; }
  const board = fakeBoard();
  await board.ready;
  const { port, send, evalJs, waitFor, navigate, waitForApp } = cdp;
  try {
    await guardBoard(cdp, { fakeWs: board.url() });
    if (phone) {
      await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    }
    const touch = touchGestures(send);
    const reqs = [];
    await send('Network.enable');
    cdp.ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.method === 'Network.requestWillBeSent') reqs.push(d.params.request.url); });
    const vendorFetched = () => reqs.some((u) => u.includes('/packages/ui/vendor/esp-panel/'));
    const centre = (sel) => evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
    const press = async (sel) => {
      const p = await centre(sel);
      assert(p, 'nothing to press at ' + sel);
      if (phone) await touch.tap(p);
      else for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
      await sleep(300);
    };
    const shot = async (file, sel) => {
      const clip = await evalJs(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: Math.max(0, r.left - 6), y: Math.max(0, r.top - 6), width: Math.min(innerWidth, r.width + 12), height: Math.min(innerHeight, r.height + 12), scale: 2 }; })()`);
      fs.writeFileSync(path.join(EVID, file), Buffer.from((await send('Page.captureScreenshot', { format: 'png', clip })).data, 'base64'));
    };
    const canvasBox = () => evalJs(`(() => { const r = document.getElementById('${H.canvas}').getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; })()`);
    const ribbonShown = () => evalJs(`(() => { const e = document.getElementById('${H.ribbon}'); return !e.hasAttribute('data-esp-placed') && e.getBoundingClientRect().height > 0; })()`);
    const activeTool = () => evalJs(`[...document.querySelectorAll('#${H.ribbon} .sk-ribbon-btn.active')].map((b) => b.id).join(',')`);
    const toasts = () => evalJs(`[...document.querySelectorAll('#notification-container [data-level]')].map((e) => e.dataset.level + ': ' + e.textContent.trim().replace(/^[^A-Za-z]+/, ''))`);
    const settings = (patch) => evalJs(`(() => { const k = 'sketch-studio-settings'; const s = JSON.parse(localStorage.getItem(k) || '{}'); Object.assign(s, ${JSON.stringify(patch)}); localStorage.setItem(k, JSON.stringify(s)); return true; })()`);
    const open = async () => {
      await navigate(`http://127.0.0.1:${port}${H.url}`, 20000);
      if (await evalJs(`!!document.querySelector('.sk-header-tab[data-tab="design"]') && !document.querySelector('#${H.canvas}').getBoundingClientRect().width`)) await evalJs(`document.querySelector('.sk-header-tab[data-tab="design"]').click()`);
      await waitForApp(H.canvas);
      await waitFor(`document.getElementById('${H.ribbon}').querySelector('.sk-ribbon')?.dataset.fitted === '1' || document.getElementById('${H.ribbon}').getAttribute('data-esp-placed') === 'device'`, 'the ribbon fitted or placed on the board');
      await sleep(400);
    };
    const openMenu = async () => {
      if (phone) {
        if (await evalJs(`document.querySelector('.sk-sidebar-chevron')?.getAttribute('aria-expanded') !== 'true'`)) {
          await press('.sk-sidebar-chevron');
          await waitFor(`document.querySelector('.sk-sidebar-chevron')?.getAttribute('aria-expanded') === 'true'`, 'the drawer open');
          await sleep(250);
        }
        await press('.sk-sidebar-slot .esp-connect-button');
        await waitFor(`!!document.querySelector('.esp-menu.esp-menu-sheet')`, 'the Board sheet open');
      } else {
        await press('.sk-footer-end .esp-connect-button');
        await waitFor(`!!document.querySelector('.esp-menu:not(.esp-menu-sheet)')`, 'the Board menu popover open');
      }
    };
    const closeMenu = async () => {
      if (await evalJs(`!!document.querySelector('.esp-menu')`)) {
        if (phone) {
          await touch.tap({ x: 20, y: 20 }); // tap the .esp-menu-back backdrop above the sheet (Escape would switch the active tool to Select)
        } else {
          await press('.sk-footer-end .esp-connect-button'); // clicking the Board button again closes its popover without changing the tool
        }
        await waitFor(`!document.querySelector('.esp-menu')`, 'the Board menu closed');
      }
      if (phone && await evalJs(`document.querySelector('.sk-sidebar-chevron')?.getAttribute('aria-expanded') === 'true'`)) {
        await touch.tap({ x: 350, y: 200 }); // tap .sk-sidebar-backdrop outside the open drawer (which covers the chevron)
        await waitFor(`document.querySelector('.sk-sidebar-chevron')?.getAttribute('aria-expanded') !== 'true'`, 'the drawer closed');
      }
    };
    const menuModes = () => evalJs(`[...document.querySelectorAll('.esp-menu .esp-settings-tile')].map((b) => ({ label: b.textContent.trim(), on: b.getAttribute('aria-checked') === 'true' }))`);
    const menuTypeLabels = () => evalJs(`[...document.querySelectorAll('.esp-menu .esp-settings-type')].map((e) => e.textContent.trim())`);
    const pressMenuMode = async (label) => {
      const ok = await evalJs(`(() => { const b = [...document.querySelectorAll('.esp-menu .esp-settings-tile')].find((x) => x.textContent.trim() === ${JSON.stringify(label)});
        if (!b) return false; b.click(); return true; })()`);
      assert(ok, `${tag}: no mode tile "${label}" in the Board menu`);
      await sleep(200);
    };
    const openSettingsTab = async () => {
      await press('#btn-settings');
      await waitFor(`!document.querySelector('.sk-style-panel').classList.contains('sk-hidden')`, 'the Settings panel open');
      await press('.sk-style-tab[data-tab="esp"]');
    };
    const closeSettings = async () => { await sendRealKey(send, 'Escape', 'Escape', 27, 0); await sleep(250); };

    // ── A. off ──
    await resetBufferLive(cdp);
    await open();
    const offBox = await canvasBox();
    assert.equal(await evalJs(`document.querySelector('[data-row="ESP_PANEL"] input').checked`), false, `${tag} A: the row is there, unticked`);
    assert.equal(await evalJs(`document.querySelector('[data-row="ESP_PANEL"] .sk-style-label').textContent`), 'Connect ESP panel');
    assert.equal(await evalJs(`!!document.querySelector('.esp-place')`), false, `${tag} A: no Board | Screen switches while off`);
    assert.equal(vendorFetched(), false, `${tag} A: the vendored client is never fetched while the setting is off: ${reqs.filter((u) => u.includes('esp-panel'))}`);
    assert.equal(await ribbonShown(), true, `${tag} A: the ribbon is on screen`);
    console.log(`${tag} A ok: off, vendor not fetched (${reqs.filter((u) => u.includes('esp-panel')).join(' ') || 'no esp-panel request'})`);

    // ── B. the user's click turns it on (TASK 1184: the client's connect, Wi-Fi on this http page: the fake board, through the guard) ──
    if (!phone) {
      await openSettingsTab();
      await press('[data-row="ESP_PANEL"] input');
      await waitFor(`!!document.querySelector('[data-row="ESP_PANEL"] .esp-connect:not(.esp-connect-compact)')`, 'the connect control under the row');
      assert.equal(vendorFetched(), true, `${tag} B: the click fetched the client`);
      assert.equal(await evalJs(`!!document.querySelector('[data-row="ESP_PANEL"] .esp-place')`), false, `${tag} B: no Board | Screen switches under the settings row`);
      await shot(`${host}-settings-row-on.png`, '.sk-style-panel');
      await press('[data-row="ESP_PANEL"] input'); // off again (Stop during USB probe: no layout wait needed)
      await waitFor(`!document.querySelector('[data-row="ESP_PANEL"] .esp-connect')`, 'the connect control gone when off');
      await sleep(300); board.hellos.length = 0; board.msgs.length = 0; board.layout = null;
      await closeSettings();
      console.log(`${tag} B ok: the click fetched the client, no switches under the row, Stop left cleanly`);
    }

    // ── C. linked to the fake board (a later visit: the client reconnects to the last link, here a WebSocket) ──
    await settings({ ESP_PANEL: true });
    // the client's own record of the last link (espPanel.js: kind, ws, and auto = '1' after the user linked; B's turning off saved '0')
    await evalJs(`(localStorage.setItem('espPanel.${host}.kind', 'websocket'), localStorage.setItem('espPanel.${host}.ws', '${BOARD_WS}'), localStorage.setItem('espPanel.${host}.auto', '1'), true)`);
    await open();
    await board.waitFor(() => board.layout, 'the first layout');
    await sleep(500);
    assert.equal(board.hellos.length, 1, `${tag} C: ONE connect on page load (ours; the client's own is off: autoConnect false): ${board.hellos.length} hellos ${JSON.stringify(board.hellos)}`);
    const hello = board.hellos[0];
    assert.deepEqual(hello.app, { id: host, name: H.name }, `${tag} C: hello names the app (registry short name)`);
    // TASK 1189: default mode is Tools (board: ['tools'], offSite: ['tools']), so Tools goes to the board and the ribbon leaves the screen on link
    assert.deepEqual(board.pages(), ['tools'], `${tag} C: default Tools mode puts Tools on the board`);
    const skin = board.layout.skin;
    for (const k of ['bg', 'panel', 'text', 'accent', 'onAccent', 'border', 'sectionInk', 'sectionRule', 'radius', 'labelCase', 'labelWeight']) assert(skin[k] !== undefined, `${tag} C: skin.${k} read from the page: ${JSON.stringify(skin)}`);
    assert.equal(skin.sectionInk, await evalJs(`(() => { const c = getComputedStyle(document.querySelector('.sk-ribbon-group-label:not(.active)')).color.match(/\\d+/g).slice(0, 3); return '#' + c.map((n) => (+n).toString(16).padStart(2, '0')).join(''); })()`), `${tag} C: sectionInk = the ribbon's section-name ink`);
    // TASK 1184 (esp32-lab fd8ccf1, owner: no nagging popups): a link made by itself is quiet: the footer's connect button shows it (Board), no notice
    await waitFor(`document.querySelector('.esp-connect-compact')?.dataset.state === 'linked'`, 'the connect button linked');
    assert.equal(await evalJs(`[...document.querySelectorAll('#notification-container [data-level]')].some((e) => /connected/i.test(e.textContent))`), false, `${tag} C: no "connected" notice for a quiet relink`);
    await waitFor(`document.getElementById('${H.ribbon}').getAttribute('data-esp-placed') === 'device'`, 'the ribbon off the screen in default Tools mode');
    assert.equal(await ribbonShown(), false, `${tag} C: default Tools mode hides the ribbon`);

    await openSettingsTab();
    assert.equal(await evalJs(`!!document.querySelector('[data-row="ESP_PANEL"] .esp-place')`), false, `${tag} C: no switches under the settings row`);
    await closeSettings();

    // TASK 1189: Board menu shows Modes (Tools [default], Tools + settings, Everything), live layout picture, Design-only page-by-page rows, no legacy Board | Screen switches
    await openMenu();
    assert.equal(await evalJs(`(() => { const d = [...document.querySelectorAll('.esp-menu button')].find((b) => b.textContent === 'Disconnect'); return !!d && document.activeElement !== d; })()`), true, `${tag} C: after the menu opens, document.activeElement is not Disconnect`);
    if (!phone) assert.equal(await evalJs(`(() => { const m = document.querySelector('.esp-menu').getBoundingClientRect(), b = document.querySelector('.sk-footer-end .esp-connect-button').getBoundingClientRect(); return m.bottom <= b.top; })()`), true, `${tag} C: popover opens above the footer button`);
    assert.equal(await evalJs(`document.querySelectorAll('.esp-menu .esp-menu-row').length`), 0, `${tag} C: legacy per-panel Board | Screen switches are replaced by boardSettings modes`);
    assert.deepEqual(await menuModes(), [
      { label: 'Tools', on: true },
      { label: 'Tools + settings', on: false },
      { label: 'Everything', on: false },
    ], `${tag} C: modes in the Board menu (Tools default)`);
    assert.deepEqual(await menuTypeLabels(), ['Tools', 'Tool options', 'Quick'], `${tag} C: Design stage types only (no Operations on Design)`);
    assert.equal(await evalJs(`!!document.querySelector('.esp-menu .esp-settings-preview svg [stroke-dasharray]')`), true, `${tag} C: preview draws dashed leaving ribbon region`);

    // Mode 3: Everything -> Tools + Quick (Select active, no tool options); ribbon still hidden
    await pressMenuMode('Everything');
    await board.waitFor(() => board.pages().join() === 'tools,quick', 'Everything mode on Design: Tools + Quick');
    assert.equal(await ribbonShown(), false, `${tag} C: Everything mode keeps ribbon off screen`);
    await closeMenu();

    // Reload persistence: Everything mode survives a reload
    board.layout = null;
    await open();
    await board.waitFor(() => board.layout && board.pages().join() === 'tools,quick', 'Everything mode survived reload');
    await waitFor(`document.getElementById('${H.ribbon}').getAttribute('data-esp-placed') === 'device'`, 'ribbon still hidden after reload');
    await openMenu();
    assert.deepEqual(await menuModes(), [
      { label: 'Tools', on: false },
      { label: 'Tools + settings', on: false },
      { label: 'Everything', on: true },
    ], `${tag} C: Everything mode active in Board menu after reload`);

    // Mode 2: Tools + settings -> Select active (no options yet) so board has ['tools']; Line/Polygon brings Tool options
    await pressMenuMode('Tools + settings');
    await board.waitFor(() => board.pages().join() === 'tools', 'Tools + settings on Select: Tools (options hidden until tool has options)');
    assert.deepEqual(await menuModes(), [
      { label: 'Tools', on: false },
      { label: 'Tools + settings', on: true },
      { label: 'Everything', on: false },
    ], `${tag} C: Tools + settings selected`);
    await shot(`${host}${phone ? '-phone' : ''}-placement-control.png`, '.esp-menu');
    await closeMenu();
    assert.equal(await ribbonShown(), false, `${tag} C: the ribbon left the screen (data-esp-placed)`);
    const onBox = await canvasBox();
    assert(onBox.w * onBox.h > offBox.w * offBox.h, `${tag} C: the canvas grew: ${JSON.stringify(offBox)} -> ${JSON.stringify(onBox)}`);
    const vb = await evalJs(`(() => { const s = document.getElementById('${H.canvas}'), v = s.viewBox.baseVal, r = s.getBoundingClientRect(); return Math.abs(v.width / v.height - r.width / r.height); })()`);
    assert(vb < 0.01, `${tag} C: the canvas's viewBox follows its new box (aspect difference ${vb})`);
    for (const id of ['tool.line', 'tool.polygon', 'tool.trim', 'tool.break', 'sketch.fix']) assert(board.ids().includes(id), `${tag} C: the board has ${id}: ${board.ids()}`);
    assert.equal(board.ids().includes('sketch.combine'), host === 'shaper', `${tag} C: Combine only where the host opts in to profiles`);
    if (!phone) await shot(`${host}-ribbon-on-board.png`, 'body');
    // TASK 1189c: Tools page arrives as Palette 1.03 sliding rows (no section titles), dividers between rows, vertical divider after Select
    const toolsPage = board.layout.pages.find((p) => p.id === 'tools');
    assert.deepEqual(toolsPage.items.map((it) => it.type), ['row', 'divider', 'row', 'divider', 'row', 'divider', 'row'], `${tag} C: 4 sliding rows separated by edge-to-edge dividers`);
    const toolRows = toolsPage.items.filter((it) => it.type === 'row');
    assert.deepEqual(toolRows.map((r) => r.id), ['create', 'modify', 'inspect', 'constrain'], `${tag} C: row ids = section keys`);
    for (const r of toolRows) assert.deepEqual([r.scroll, r.show, r.icon, r.labels], ['x', 3.5, 54, false], `${tag} C: row ${r.id} sliding-row properties`);
    assert.equal(toolRows[0].items[0].id, 'tool.select', `${tag} C: Select leads row 1`);
    assert.deepEqual(toolRows[0].items[1], { type: 'divider' }, `${tag} C: vertical divider after Select`);
    assert.equal(board.layout.skin.buttons, 'flat', `${tag} C: skin.buttons is flat`);
    // the board asks for its icons (SPEC 4.3 / TASK 1188c / 1189c): Select comes back as a 54 x 54 rgba4444 colour thumbnail (5832 bytes: #111 outline + white fill),
    // while Line and every other tool come back as a 54 x 54 tinted a4 picture (1458 bytes)
    const iconIdOf = (wid) => { let icon = null; const find = (items) => { for (const it of items || []) { if (it.id === wid && typeof it.icon === 'string') icon = it.icon; find(it.items); } }; board.layout.pages.forEach((p) => find(p.items)); return icon; };
    const iconIds = []; const walkIcons = (items) => { for (const it of items || []) { if (typeof it.icon === 'string') iconIds.push(it.icon); walkIcons(it.items); } }; board.layout.pages.forEach((p) => walkIcons(p.items));
    const iconRawStart = board.raw.length;
    board.sock.send(JSON.stringify({ t: 'need', icons: iconIds }));
    await board.waitFor(() => { const got = new Set(board.msgs.filter((m) => m.t === 'icons').flatMap((m) => m.icons.map((i) => i.id))); return iconIds.every((id) => got.has(id)); }, 'every icon the board asked for');
    const sentIcons = new Map(board.msgs.filter((m) => m.t === 'icons').flatMap((m) => m.icons).map((ic) => [ic.id, ic]));
    const selectIconId = iconIdOf('tool.select'), lineIconId = iconIdOf('tool.line');
    assert(selectIconId && lineIconId, `${tag} C: Select and Line both have board icon ids`);
    const selectIc = sentIcons.get(selectIconId), lineIc = sentIcons.get(lineIconId);
    assert.deepEqual([selectIc.size, selectIc.format], [54, 'rgba4444'], `${tag} C: Select arrives as 54 px colour rgba4444`);
    const selectBytes = Buffer.from(selectIc.data, 'base64');
    assert.equal(selectBytes.length, 54 * 54 * 2, `${tag} C: Select rgba4444 is 54 x 54 x 2 bytes`);
    let darkOutlinePx = 0, whiteFillPx = 0;
    for (let i = 0; i < 54 * 54; i++) {
      const r = selectBytes[i * 2] >> 4, g = selectBytes[i * 2] & 15, b = selectBytes[i * 2 + 1] >> 4, a = selectBytes[i * 2 + 1] & 15;
      if (a >= 12 && r <= 2 && g <= 2 && b <= 2) darkOutlinePx++;
      if (a >= 12 && r === 15 && g === 15 && b === 15) whiteFillPx++;
    }
    assert(darkOutlinePx >= 100 && whiteFillPx >= 100, `${tag} C: Select rgba4444 keeps #111 outline (${darkOutlinePx} px) and white fill (${whiteFillPx} px)`);
    assert.deepEqual([lineIc.size, lineIc.format], [54, 'a4'], `${tag} C: Line arrives as 54 px tinted a4`);
    assert.equal(Buffer.from(lineIc.data, 'base64').length, (54 * 54) / 2, `${tag} C: Line a4 is 54 x 54 / 2 bytes`);
    for (const ic of sentIcons.values()) {
      if (ic.id === selectIconId) continue;
      assert.deepEqual([ic.size, ic.format], [54, 'a4'], `${tag} C: non-Select icon ${ic.id} stays 54 px tinted a4`);
      assert.equal(Buffer.from(ic.data, 'base64').length, (54 * 54) / 2, `${tag} C: icon ${ic.id} is 54 x 54 a4`);
    }
    // Trim and Break apart on a one-colour picture (the board tints the alpha): TASK 1180 made them differ by shape, not only by a dot's colour
    const pic = (wid) => {
      const bytes = Buffer.from(sentIcons.get(iconIdOf(wid)).data, 'base64');
      return [...bytes].flatMap((b) => [b >> 4, b & 15]); };
    const trimPic = pic('tool.trim'), breakPic = pic('tool.break');
    const apart = trimPic.filter((a, i) => Math.abs(a - breakPic[i]) >= 8).length;
    assert(apart >= 150, `${tag} C: Trim and Break differ in ${apart} of ${54 * 54} pixels on the board (>= 150 wanted)`);
    const layoutWireBytes = Buffer.byteLength(JSON.stringify(board.layout), 'utf8');
    const iconMsgs = board.raw.slice(iconRawStart).filter((x) => x.t === 'icons');
    const iconsWireBytes = iconMsgs.reduce((s, x) => s + x.bytes, 0);
    const thumbWireBytes = Buffer.byteLength(JSON.stringify(selectIc), 'utf8');
    const a4WireBytes = [...sentIcons.values()].filter((ic) => ic.id !== selectIconId).reduce((s, ic) => s + Buffer.byteLength(JSON.stringify(ic), 'utf8'), 0);
    console.log(`${tag} C: Select 54px rgba4444 (dark=${darkOutlinePx}px white=${whiteFillPx}px), Line 54px a4; Trim / Break differ in ${apart} of ${54 * 54} px; first-load wire: layout=${layoutWireBytes}B icons=${iconsWireBytes}B (${iconMsgs.length} msgs, ${sentIcons.size} icons: thumb=${thumbWireBytes}B a4=${a4WireBytes}B) total=${layoutWireBytes + iconsWireBytes}B`);

    board.tap('tool.line');
    await waitFor(`${JSON.stringify(`tool-line`)} === [...document.querySelectorAll('#${H.ribbon} .sk-ribbon-btn.active')].map((b) => b.id).join(',')`, 'the board\'s Line tap switches the app to Line');
    await board.waitFor(() => board.values['tool.line'] && board.values['tool.line'].lit === true && board.ids().includes('options.construction'), 'Line lit on the board, its Construction shown');

    // keys in the app: Esc (Select: Tool options leaves the board), L, Esc, then P with the board on its Tools page: Tool options comes to the front
    await sendRealKey(send, 'Escape', 'Escape', 27, 0);
    await board.waitFor(() => board.values['tool.select'].lit === true && board.values['tool.line'].lit === false && board.pages().join() === 'tools', 'Esc: Select lit on the board, Tool options gone');
    await sendRealKey(send, 'l', 'KeyL', 76, 0, 'l');
    await board.waitFor(() => board.values['tool.line'].lit === true && board.pages().join() === 'options,tools', 'L lights Line, Tool options back');
    await sendRealKey(send, 'Escape', 'Escape', 27, 0);
    await board.waitFor(() => board.values['tool.select'].lit === true && board.pages().join() === 'tools', 'Esc again');
    board.sock.send(JSON.stringify({ t: 'page', id: 'tools' })); // the user is looking at the board's Tools page
    await sleep(200);
    const fromP = board.msgs.length;
    await sendRealKey(send, 'p', 'KeyP', 80, 0, 'p');
    await board.waitFor(() => board.values['tool.polygon'] && board.values['tool.polygon'].lit === true && board.values['tool.line'].lit === false, 'P lights Polygon, Line unlit');
    await board.waitFor(() => board.msgs.slice(fromP).some((m) => m.t === 'page' && m.id === 'options'), 'P: the Tool options page brought to the front (front)');
    const sinceP = board.msgs.slice(fromP).map((m) => m.t === 'page' ? 'page:' + m.id : m.t).filter((t) => t !== 'set' && t !== 'ping');
    assert(sinceP.indexOf('page:options') > sinceP.indexOf('layout') && sinceP.includes('layout'), `${tag} C: the page-to-front follows the layout that holds the options page: ${sinceP}`);
    console.log(`${tag} C: P with the board on Tools -> ${sinceP.join(' ')}`);
    // TASK 1181: EVERY change to a tool with options brings the page forward (front: { changes: 'tool' }): Polygon -> Fillet (N; F is Fix) straight,
    // with the board back on its Tools page; a tool without options (Trim, W) brings nothing forward. (Line has options here: Construction.)
    const sinceKey = async (key, code, kc, ch, litId, what) => {
      board.sock.send(JSON.stringify({ t: 'page', id: 'tools' })); // the user went back to the board's Tools page
      await sleep(200);
      const from = board.msgs.length;
      await sendRealKey(send, key, code, kc, 0, ch);
      await board.waitFor(() => board.values[litId] && board.values[litId].lit === true, what);
      await sleep(600);
      return board.msgs.slice(from).filter((m) => m.t === 'page').map((m) => m.id);
    };
    const toFillet = await sinceKey('n', 'KeyN', 78, 'n', 'tool.fillet', 'N lights Fillet');
    assert(toFillet.length > 0 && toFillet.every((id) => id === 'options'), `${tag} C: Polygon -> Fillet brings Tool options to the front again (at once, and with the new layout): ${toFillet}`);
    assert.equal(board.layout.pages[0].header, 'Fillet', `${tag} C: the options page names Fillet`);
    const toTrim = await sinceKey('w', 'KeyW', 87, 'w', 'tool.trim', 'W lights Trim');
    assert(!toTrim.includes('options'), `${tag} C: Trim (no options) brings no page forward: ${toTrim}`);
    assert.equal(board.pages().join(), 'tools', `${tag} C: Trim: Tool options left out, the board stays on Tools`);
    const backToPolygon = await sinceKey('p', 'KeyP', 80, 'p', 'tool.polygon', 'P lights Polygon again');
    assert(backToPolygon.length > 0 && backToPolygon.every((id) => id === 'options'), `${tag} C: Trim -> Polygon brings Tool options forward: ${backToPolygon}`);
    console.log(`${tag} C: front on each tool change: Fillet ${JSON.stringify(toFillet)}, Trim ${JSON.stringify(toTrim)}, Polygon ${JSON.stringify(backToPolygon)}`);
    await board.waitFor(() => board.ids().includes('polygon.sides'), 'the Polygon section on the board');
    assert.equal(board.layout.pages[0].id, 'options', `${tag} C: the tool's options come first`);
    assert.equal(board.layout.pages[0].items.find((s) => s.items && s.items.some((w) => w.id === 'polygon.sides')).title, 'Polygon');
    assert.deepEqual(board.layout.pages.map((p) => p.header), ['Polygon', 'Tools'], `${tag} C: each page's header names its context (Palette 0.22 header), not the app`);
    const sidesBefore = board.values['polygon.sides'].value;

    const undoBefore = await evalJs(`document.getElementById('btn-undo') ? document.getElementById('btn-undo').disabled : null`);
    const histBefore = host === 'shaper' ? await evalJs(`window.__designController.state.history.length`) : null;
    const next = sidesBefore === 9 ? 10 : 9;
    board.value('polygon.sides', next);
    await waitFor(`localStorage.getItem('sk-polygon-sides') === '${next}'`, 'the app applied the board\'s side count');
    assert.equal(board.values['polygon.sides'].value, sidesBefore, `${tag} C: e96a30a: the board's own value is not echoed back`);
    // when the app changes/clamps the value (e.g. 999 -> 64), it DOES send the clamped value back to the board
    board.value('polygon.sides', 999);
    await board.waitFor(() => board.values['polygon.sides'].value === 64, 'clamped side count sent back to the board');
    board.value('polygon.sides', next);
    await waitFor(`localStorage.getItem('sk-polygon-sides') === '${next}'`, 'the app restored next side count');
    // de47270: opening and closing the Board menu must not stop screen values from reaching the fake board
    await openMenu();
    await closeMenu();
    // screen -> board: toggling Construction on the screen (X key) sends the new state to the board
    const constBefore = !!board.values['options.construction']?.lit;
    await sendRealKey(send, 'x', 'KeyX', 88, 0);
    await board.waitFor(() => !!board.values['options.construction']?.lit === !constBefore, 'screen Construction toggle sent to the board');
    await sendRealKey(send, 'x', 'KeyX', 88, 0);
    await board.waitFor(() => !!board.values['options.construction']?.lit === constBefore, 'screen Construction toggle restored on the board');
    assert.equal(await evalJs(`localStorage.getItem('sk-polygon-sides')`), String(next), `${tag} C: remembered as the Polygon box remembers it`);
    if (host === 'shaper') {
      assert.equal(await evalJs(`window.__designController.state.polygonSides`), next, `${tag} C: state.polygonSides`);
      assert.equal(await evalJs(`window.__designController.state.history.length`), histBefore, `${tag} C: no undo step`);
    }
    assert.equal(await evalJs(`document.getElementById('btn-undo') ? document.getElementById('btn-undo').disabled : null`), undoBefore, `${tag} C: the footer's Undo unchanged`);
    console.log(`${tag} C ok: sides ${sidesBefore} -> ${next}, history ${histBefore} unchanged, canvas ${JSON.stringify(offBox)} -> ${JSON.stringify(onBox)}`);

    // a variant chosen on the board: the app's Rect draws it, and the ribbon's Rect button shows it (as after its own menu)
    board.tap('tool.rect');
    await board.waitFor(() => board.ids().includes('rect.mode'), 'the Rect section');
    assert.equal(board.layout.pages[0].header, 'Rect', `${tag} C: the options page's header follows the tool`);
    board.value('rect.mode', 'rect-center');
    await waitFor(`document.querySelector('#tool-rect svg')?.getAttribute('data-lib-icon') === 'sketch-rect-center'`, 'the ribbon\'s Rect button shows the variant');
    // across a layout (switch to Polygon then back to Rect): the select's value on the board stays 'rect-center'
    board.tap('tool.polygon');
    await board.waitFor(() => board.values['tool.polygon'].lit === true, 'Polygon again');
    board.values['rect.mode'] = undefined;
    board.tap('tool.rect');
    await board.waitFor(() => board.values['rect.mode'] && board.values['rect.mode'].value === 'rect-center', 'the Rect variant kept across a layout');
    board.tap('tool.polygon');
    await board.waitFor(() => board.values['tool.polygon'].lit === true, 'Polygon again after Rect check');

    // ── D. another stage (Shaper's Review / Prepare, SketchStudio's Drawing): Design panels leave the board, a Design tap there reaches nothing ──
    const other = host === 'shaper' ? 'review' : 'drawing';
    const stage = (id) => evalJs(`(document.querySelector('.sk-header-tab[data-tab="${id}"]').click(), document.documentElement.dataset.skStage)`);
    const revBefore = board.layout.rev;
    assert.equal(await stage(other), other, `${tag} D: <html data-sk-stage> names ${other}`);
    await board.waitFor(() => board.layout.rev > revBefore && board.pages().length === 0, `no Design panel on the board in ${other}`);
    assert.deepEqual(board.ids(), [], `${tag} D: no Design tool tiles or options on the board in ${other}`);
    const toolIn = host === 'shaper' ? await evalJs(`window.__designController.state.currentTool`) : null;
    board.tap('tool.line'); // as if the board still had the old tile: the app ignores it
    await sleep(600);
    if (host === 'shaper') assert.equal(await evalJs(`window.__designController.state.currentTool`), toolIn, `${tag} D: a tool.line tap in ${other} changes nothing (state.currentTool)`);
    assert.equal(await stage('design'), 'design', `${tag} D: back to Design`);
    await board.waitFor(() => board.pages().join() === 'options,tools' && board.ids().includes('tool.line') && board.ids().includes('polygon.sides'), 'the Design panels back on the board');
    await waitFor(`!!document.getElementById('${H.ribbon}').hasAttribute('data-esp-placed')`, 'the ribbon on the board again');
    assert.equal(await activeTool(), 'tool-polygon', `${tag} D: still Polygon after the ignored Line tap (the ribbon's lit tool)`);
    assert.equal(board.values['tool.polygon'].lit, true, `${tag} D: Polygon lit on the board`);
    console.log(`${tag} D ok: ${other} -> board pages [] (splash), tool.line tap ignored (${toolIn || 'tool-polygon'}), Design -> ${board.pages().join()}`);

    // the board goes away: the ribbon comes back with the current tool, the canvas its size
    board.refuse = true;
    board.sock.close();
    await waitFor(`!document.getElementById('${H.ribbon}').hasAttribute('data-esp-placed')`, 'the ribbon back on screen');
    await sleep(300);
    assert.equal(await ribbonShown(), true, `${tag} C: the ribbon is back`);
    assert.equal(await activeTool(), 'tool-polygon', `${tag} C: the ribbon shows the current tool`);
    const backBox = await canvasBox();
    assert.deepEqual(backBox, offBox, `${tag} C: the canvas is back to its size`);
    await waitFor(`[...document.querySelectorAll('#notification-container [data-level="warning"]')].some((e) => e.textContent.includes('ESP panel connection lost'))`, 'the lost notice');
    console.log(`${tag} C ok: closed -> ribbon back (${await activeTool()}), notices ${JSON.stringify(await toasts())}`);
    if (!phone) await shot(`${host}-board-lost.png`, 'body');

    // off with menu open: link.destroy() closes the menu too (de47270), leaving no menu or control in the page
    board.refuse = false;
    await waitFor(`document.querySelector('.esp-connect-compact')?.dataset.state === 'linked' && document.querySelector('.esp-connect-compact')?.dataset.away !== '1'`, 're-linked before turning off with menu open');
    await openMenu();
    assert.equal(await evalJs(`!!document.querySelector('.esp-menu')`), true, `${tag} C: menu open before turning setting off`);
    await settings({ ESP_PANEL: false });
    await evalJs(`import('/packages/core/settings-manager.js').then((m) => { m.default.load(); return true; })`);
    await waitFor(`!document.querySelector('.esp-connect') && !document.querySelector('.esp-place') && !document.querySelector('.esp-menu')`, 'the ESP controls and open menu gone once off');
    if (phone && await evalJs(`document.querySelector('.sk-sidebar-chevron')?.getAttribute('aria-expanded') === 'true'`)) await press('.sk-sidebar-chevron');
  } finally {
    await board.close();
    await cdp.close();
  }
}

await phase('sketchstudio');
await phase('shaper');
await phase('sketchstudio', { phone: true });

// ── E. Pen Plotter and Trace: no row, no tab ──
{
  const cdp = await launchBrowser({ tag: '1180-others', width: 1280, height: 800 });
  if (cdp) {
    try {
      for (const [app, ready] of [['penplotter', '.sk-style-panel'], ['trace', '.sk-style-panel']]) {
        await cdp.navigate(`http://127.0.0.1:${cdp.port}/apps/${app}/index.html`, 20000);
        await cdp.waitFor(`!!document.querySelector('${ready}')`, app + ' settings panel');
        const r = await cdp.evalJs(`({ row: !!document.querySelector('[data-row="ESP_PANEL"]'), tab: !!document.querySelector('.sk-style-tab[data-tab="esp"]'), settings: !!document.querySelector('.esp-settings'), connect: !!document.querySelector('.esp-connect'), tabs: [...document.querySelectorAll('.sk-style-tab')].map((t) => t.dataset.tab) })`);
        assert.deepEqual([r.row, r.tab, r.settings, r.connect], [false, false, false, false], `${app}: no ESP panel row, tab, boardSettings or connect control: ${JSON.stringify(r)}`);
        console.log(`${app} ok: tabs ${r.tabs.join(',')}`);
      }
    } finally { await cdp.close(); }
  }
}
console.log('esp-panel-1180-live: ok');
