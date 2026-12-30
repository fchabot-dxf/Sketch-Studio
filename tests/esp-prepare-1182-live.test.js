// tests/esp-prepare-1182-live.test.js — TASK 1182: Shaper's Prepare (Toolpath) on the ESP Panel board in the real page, against a FAKE board (a node WebSocket
// server speaking esp32-lab's panel/SPEC.md, as tests/esp-panel-1180-live.test.js), desktop 1280 x 800 and phone 390 x 844 (touch). The real board is not used.
// The user placed Add and the card's tabs on the board before (the client's stored choices); in Prepare he places Operations with its switch:
//   A  entering Prepare: the board shows Operations + Add; the rows' words = the screen list's; the user's switch puts Operations on the board: #prepare-ops
//      leaves the screen and the drawing is fitted again in the room it left (its centre moves toward the canvas's).
//   B  a tick from the board: the operation is off, ONE history entry; a reorder: the order changes, ONE entry; Delete from the row menu: gone, ONE entry.
//   C  an operation opened from the board's row menu: the card context, its pages = the card's tabs; three depth steps then OK: ONE entry, the record holds the
//      depth; three steps then Cancel: none, the record as before; the bit picker: the bit changes (as the card's Tool menu).
//   D  leaving Prepare: the contexts are released (no Prepare page on the board; Design's panels are on screen: no page at all).
// TASK 1183 (esp32-lab Palette 0.29, vendored eed135c), in the same run:
//   A  the Prepare and card pages' switches are there from the start, on Design (profile.contexts); each row carries its own menu = the screen row's.
//   B  Suppress from a row's own menu: ONE history entry, the row's menu then reads Unsuppress, its tick locked (tickEnabled false) as its box on screen;
//      Unsuppress: ONE entry.
//   C  with the card open, a My bits change reaches the board's bit picker as a `set` of its options and a unit change its depth's unit / value, with NO new
//      layout (the board's layouts counted).
// Screenshots and the board's layouts (JSON) to .evidence/1182/ (1183's to .evidence/1183/).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { guardBoard, GUARD_ARGS, BOARD_WS } from './esp-board-guard.js'; // TASK 1184: the client's board look (hideWhenAway) and connect stay on the fake board
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { resetBufferLive } from './helpers/reset-buffer.js';

const EVID = path.join(process.cwd(), '.evidence', '1182');
fs.mkdirSync(EVID, { recursive: true });
const EVID3 = path.join(process.cwd(), '.evidence', '1183');
fs.mkdirSync(EVID3, { recursive: true });

function fakeBoard() {
  const wss = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  const b = { wss, sock: null, msgs: [], raw: [], layout: null, values: {}, layouts: [] };
  b.ready = new Promise((r) => wss.on('listening', r));
  wss.on('connection', (ws) => {
    b.sock = ws;
    ws.on('message', (data) => {
      for (const line of String(data).split('\n')) {
        if (!line.trim()) continue;
        const m = JSON.parse(line);
        b.msgs.push(m);
        b.raw.push({ t: m.t, bytes: Buffer.byteLength(line, 'utf8'), m });
        if (m.t === 'layout') { b.layout = m; b.layouts.push(m); }
        if (m.t === 'set') for (const [id, v] of Object.entries(m.values)) b.values[id] = { ...(b.values[id] || {}), ...(v !== null && typeof v === 'object' && !Array.isArray(v) ? v : { value: v }) };
        if (m.t === 'ping') ws.send(JSON.stringify({ t: 'pong', n: m.n }));
      }
    });
    ws.send(JSON.stringify({ t: 'hello', v: 1, role: 'device', device: { name: 'Fake board 1182', kind: 'test' }, screen: { w: 240, h: 320, shape: 'rect', touch: true },
      icon: { size: 32, format: 'a4', sizes: [32, 56] }, rows: ['slide', 'divider'], max: 15360, skin: { colors: ['bg', 'sectionInk', 'sectionRule'], radius: [0, 16] } }));
  });
  b.url = () => `ws://127.0.0.1:${wss.address().port}/panel`;
  b.event = (id, kind, extra = {}) => b.sock.send(JSON.stringify({ t: 'event', rev: b.layout.rev, id, kind, ...extra }));
  b.pages = () => (b.layout ? b.layout.pages.map((p) => p.id) : []);
  b.item = (id) => { let out = null; const walk = (items) => { for (const it of items || []) { if (it.id === id) out = it; walk(it.items); } }; for (const p of (b.layout ? b.layout.pages : [])) walk(p.items); return out; };
  b.rows = () => (b.values['ops.list'] && b.values['ops.list'].value ? b.values['ops.list'].value.rows : []);
  b.waitFor = async (pred, what, ms = 10000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (pred()) return; await sleep(50); } throw new Error('fake board: timed out waiting for ' + what + '; pages ' + JSON.stringify(b.pages())); };
  b.close = () => new Promise((r) => { for (const c of wss.clients) c.terminate(); wss.close(r); });
  return b;
}

const CARD_PAGES = ['card.tool', 'card.geometry', 'card.supports', 'card.heights', 'card.passes'];

async function phase({ phone = false } = {}) {
  const tag = phone ? 'phone' : 'desktop';
  const cdp = await launchBrowser({ tag: '1182-' + tag, width: phone ? 390 : 1280, height: phone ? 844 : 800, args: GUARD_ARGS });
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
    const shot = async (file) => { fs.writeFileSync(path.join(EVID, file), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); console.log('screenshot ' + file); };
    const hist = () => evalJs(`window.__designController.state.history.length`);
    const stored = () => evalJs(`import('/apps/shaper/src/operations-store.js').then((m) => m.storeOps().map((o) => ({ id: o.id, type: o.type, on: o.on !== false, depth: o.settings.cutDepth, bitId: o.settings.bitId || null })))`);
    const stage = (id) => evalJs(`(document.querySelector('.sk-header-tab[data-tab="${id}"]').click(), document.documentElement.dataset.skStage)`);
    const screenRows = () => evalJs(`[...document.querySelectorAll('#prepare-ops .ops-row')].map((r) => ({ id: r.dataset.id, label: r.querySelector('.ops-num').textContent + '. ' + r.querySelector('.ops-name').textContent, detail: r.querySelector('.ops-sub').textContent, tick: r.querySelector('.ops-tick input').checked }))`);
    const boardRows = () => board.rows().map((r) => ({ id: r.id, label: r.label, detail: r.detail, tick: r.tick }));
    const saveLayout = (name) => fs.writeFileSync(path.join(EVID, `${tag}-${name}.json`), JSON.stringify({ layout: board.layout, values: board.values }, null, 1));

    await resetBufferLive(cdp);
    // the user's earlier link (the client's own storage): the board on, its last link a WebSocket; fresh boardSettings -> default Tools mode
    await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 20000);
    await evalJs(`(() => { const k = 'sketch-studio-settings'; const s = JSON.parse(localStorage.getItem(k) || '{}'); s.ESP_PANEL = true; s.DOC_UNIT = 'mm'; localStorage.setItem(k, JSON.stringify(s));
      const p = (key, v) => localStorage.setItem('espPanel.shaper.' + key, v);
      p('kind', 'websocket'); p('ws', '${BOARD_WS}'); p('auto', '1'); return true; })()`);
    await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 20000);
    if (await evalJs(`!document.querySelector('#design-canvas').getBoundingClientRect().width`)) await stage('design');
    await waitForApp('design-canvas');
    await board.waitFor(() => board.layout && board.pages().join() === 'tools', 'the first layout (Tools mode on Design)');
    const openMenu = async () => {
      if (phone) {
        if (await evalJs(`document.querySelector('.sk-sidebar-chevron')?.getAttribute('aria-expanded') !== 'true'`)) {
          await evalJs(`document.querySelector('.sk-sidebar-chevron').click()`);
          await waitFor(`document.querySelector('.sk-sidebar-chevron')?.getAttribute('aria-expanded') === 'true'`, 'drawer open');
          await sleep(200);
        }
        await evalJs(`document.querySelector('.sk-sidebar-slot .esp-connect-button').click()`);
      } else {
        await evalJs(`document.querySelector('.sk-footer-end .esp-connect-button').click()`);
      }
      await waitFor(`!!document.querySelector('.esp-menu')`, 'Board menu open');
    };
    const closeMenu = async () => {
      if (await evalJs(`!!document.querySelector('.esp-menu')`)) {
        await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
        await waitFor(`!document.querySelector('.esp-menu')`, 'Board menu closed');
      }
      if (phone && await evalJs(`document.querySelector('.sk-sidebar-chevron')?.getAttribute('aria-expanded') === 'true'`)) {
        await evalJs(`document.querySelector('.sk-sidebar-chevron').click()`);
        await waitFor(`document.querySelector('.sk-sidebar-chevron')?.getAttribute('aria-expanded') !== 'true'`, 'drawer closed');
      }
    };
    const menuModes = () => evalJs(`[...document.querySelectorAll('.esp-menu .esp-settings-tile')].map((b) => ({ label: b.textContent.trim(), on: b.getAttribute('aria-checked') === 'true' }))`);
    const menuTypes = () => evalJs(`[...document.querySelectorAll('.esp-menu .esp-settings-type')].map((e) => e.textContent.trim())`);
    const pressMenuMode = async (label) => {
      const ok = await evalJs(`(() => { const b = [...document.querySelectorAll('.esp-menu .esp-settings-tile')].find((x) => x.textContent.trim() === ${JSON.stringify(label)});
        if (!b) return false; b.click(); return true; })()`);
      assert(ok, `${tag}: no mode tile "${label}" in Board menu`);
      await sleep(200);
    };
    // TASK 1189: on Design, Board menu shows Modes (Tools active) and Design types only (no legacy Board | Screen switches)
    assert.equal(await evalJs(`!!document.querySelector('.esp-place')`), false, `${tag} 1189 A: no switches under the settings row`);
    await openMenu();
    assert.equal(await evalJs(`document.querySelectorAll('.esp-menu .esp-menu-row').length`), 0, `${tag} 1189 A: no legacy switches in Board menu`);
    assert.deepEqual(await menuModes(), [
      { label: 'Tools', on: true },
      { label: 'Tools + settings', on: false },
      { label: 'Everything', on: false },
    ], `${tag} 1189 A: Design modes (Tools default)`);
    assert.deepEqual(await menuTypes(), ['Tools', 'Tool options', 'Quick'], `${tag} 1189 A: Design types only (no Operations on Design)`);
    await closeMenu();
    // the design: a plate, a hole, two pockets, a slot line; its plan (tests/helpers/plan-v2.js, as op-list-743-live)
    await evalJs(`Promise.all([import('/packages/core/loop-finder.js'), import('/tests/helpers/plan-v2.js')]).then(([L, C]) => {
      const st = window.__designController.state;
      for (const k of [...st.joints.keys()]) st.joints.delete(k);
      st.shapes.length = 0; st.constraints.length = 0;
      const rect = (name, x0, y0, x1, y1) => { [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].forEach(([x, y], i) => st.joints.set(name + 'j' + i, { x, y }));
        for (let i = 0; i < 4; i++) st.shapes.push({ id: name + 's' + i, type: 'line', joints: [name + 'j' + i, name + 'j' + ((i + 1) % 4)] }); };
      rect('PL', 0, 0, 240, 120); rect('PA', 20, 20, 70, 60); rect('PB', 90, 20, 140, 60);
      st.joints.set('HAc', { x: 60, y: 90 }); st.shapes.push({ id: 'HA', type: 'circle', joints: ['HAc'], radius: 8 });
      st.joints.set('SLa', { x: 95, y: 90 }); st.joints.set('SLb', { x: 145, y: 90 }); st.shapes.push({ id: 'SL', type: 'line', joints: ['SLa', 'SLb'] });
      st.saveState('draw');
      const loops = L.findLoops(st), chains = L.findOpenChains(st, loops);
      const loopKey = (shapeId) => 'loop:' + loops.find((l) => l.edges.includes(shapeId)).id;
      const rec = (cutType, cutDepth, toolDia) => ({ cutType, cutDepth, cutOffset: 0, toolDia, cutterShape: 'endmill', cutterAngle: 90 });
      C.V2_PLAN.clear();
      C.V2_PLAN.set(loopKey('PLs0'), rec('exterior', 19.05, 6.35));
      C.V2_PLAN.set(loopKey('HA'), rec('interior', 19.05, 3.175));
      C.V2_PLAN.set(loopKey('PAs0'), rec('pocket', 6.3, 6.35));
      C.V2_PLAN.set(loopKey('PBs0'), rec('pocket', 3.175, 6.35));
      C.V2_PLAN.set('chain:' + chains.find((c) => c.shapes.some((s) => s.id === 'SL')).id, rec('online', 1.5875, 3.175));
      return true; })`);

    // ── A. entering Prepare (TASK 1189: Tools mode default -> Add on board, #prepare-ribbon-frame hidden, #prepare-ops still on screen) ──
    assert.equal(await stage('prepare'), 'prepare', `${tag} A: Prepare shows`);
    await board.waitFor(() => board.pages().join() === 'add', 'Tools mode on Prepare: Add on the board (Operations still on screen)');
    await waitFor(`document.getElementById('prepare-ribbon-frame').getAttribute('data-esp-placed') === 'device'`, 'the toolbar off the screen');
    assert.equal(await evalJs(`!document.getElementById('prepare-ops').hasAttribute('data-esp-placed')`), true, `${tag} A: Tools mode keeps #prepare-ops on screen`);
    for (const id of ['op-type-pocket', 'op-type-exterior', 'op-recalculate', 'op-tool-table']) assert(board.item(id), `${tag} A: the board's Add has ${id}`);
    assert.equal(board.item('prepare-insert-stl'), null, `${tag} A: Insert STL (a file chooser: a press on the page only) is not on the board`);
    assert.equal(board.layout.pages[0].header, 'Add', `${tag} A: the page's header names it`);
    // TASK 1191: Add page arrives as Palette 1.03 sliding rows (no section titles), edge-to-edge dividers between rows, 54 px a4 icons
    const addPage = board.layout.pages.find((p) => p.id === 'add');
    assert.deepEqual(addPage.items.map((it) => it.type), ['row', 'divider', 'row', 'divider', 'row'], `${tag} A (1191): Add page is 3 sliding rows separated by edge-to-edge dividers (no sections)`);
    const addRows = addPage.items.filter((it) => it.type === 'row');
    assert.deepEqual(addRows.map((r) => r.id), ['operations', 'recalculate', 'tools'], `${tag} A (1191): Add row ids = section keys`);
    for (const r of addRows) {
      assert.deepEqual([r.scroll, r.show, r.icon, r.labels], ['x', 3.5, 54, false], `${tag} A (1191): row ${r.id} sliding-row properties`);
      assert.equal('title' in r, false, `${tag} A (1191): row ${r.id} has no section title`);
      for (const b of r.items) {
        assert.equal(b.type, 'button', `${tag} A (1191): ${b.id} is a button`);
        assert(typeof b.label === 'string' && b.label.length > 0, `${tag} A (1191): ${b.id} carries a label`);
        assert(typeof b.icon === 'string' && b.icon.length > 0, `${tag} A (1191): ${b.id} carries an icon id`);
      }
    }
    assert.equal(board.layout.skin.buttons, 'flat', `${tag} A (1191): skin.buttons is flat`);
    const addIconIds = addRows.flatMap((r) => r.items.map((b) => b.icon));
    const addIconRawStart = board.raw.length;
    board.sock.send(JSON.stringify({ t: 'need', icons: addIconIds }));
    await board.waitFor(() => { const got = new Set(board.msgs.filter((m) => m.t === 'icons').flatMap((m) => m.icons.map((i) => i.id))); return addIconIds.every((id) => got.has(id)); }, 'every Add toolbar icon at 54 px');
    const addSentIcons = new Map(board.msgs.filter((m) => m.t === 'icons').flatMap((m) => m.icons).map((ic) => [ic.id, ic]));
    for (const id of addIconIds) {
      const ic = addSentIcons.get(id);
      assert.deepEqual([ic.size, ic.format], [54, 'a4'], `${tag} A (1191): Add icon ${id} arrives as 54 px a4`);
      const bytes = Buffer.from(ic.data, 'base64');
      assert.equal(bytes.length, (54 * 54) / 2, `${tag} A (1191): Add icon ${id} is 54 x 54 / 2 bytes`);
      const nonZero = [...bytes].filter((v) => v !== 0).length;
      assert(nonZero >= 20, `${tag} A (1191): Add icon ${id} is not blank (${nonZero} non-zero bytes)`);
    }
    const addLayoutWireBytes = Buffer.byteLength(JSON.stringify(board.layout), 'utf8');
    const addIconMsgs = board.raw.slice(addIconRawStart).filter((x) => x.t === 'icons');
    const addIconsWireBytes = addIconMsgs.reduce((s, x) => s + x.bytes, 0);
    console.log(`${tag} A (1191): Add 3 sliding rows (${addIconIds.length} icons @ 54px a4); first-load wire: layout=${addLayoutWireBytes}B icons=${addIconsWireBytes}B (${addIconMsgs.length} msgs) total=${addLayoutWireBytes + addIconsWireBytes}B`);
    // Mode 2 (Tools + settings) on Prepare: opening an operation card sends card.* pages; closing returns Add; #prepare-ops stays on screen
    await openMenu();
    assert.deepEqual(await menuTypes(), ['Tools', 'Tool options', 'Operations'], `${tag} A: Prepare types only (no Quick on Prepare)`);
    await pressMenuMode('Tools + settings');
    await closeMenu();
    assert.equal(await evalJs(`!document.getElementById('prepare-ops').hasAttribute('data-esp-placed')`), true, `${tag} A: Tools + settings keeps #prepare-ops on screen`);
    await evalJs(`(() => { const p = document.querySelector('#prepare-ops .ops-row .ops-pick'); p.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 })); document.querySelector('.sk-context-menu [data-id="ops-edit"]').click(); return true; })()`);
    await board.waitFor(() => board.pages()[0] === 'card.tool', 'Tools + settings on Prepare: open card reaches board');
    assert.equal(await evalJs(`!document.getElementById('prepare-panel').hasAttribute('data-esp-placed')`), true, `${tag} A: #prepare-panel stays on screen (card pages have no element)`);
    await evalJs(`document.querySelector('#prepare-panel .cut-cancel').click()`);
    await board.waitFor(() => board.pages().join() === 'add', 'closing card restores Add in Tools + settings');
    // the drawing's box on screen (Prepare's world group) against the canvas's centre, and the room left free by the list (its box) / the toolbar
    const canvasC = () => evalJs(`(() => { const c = document.getElementById('prepare-canvas').getBoundingClientRect(), d = document.getElementById('prepare-world-group').getBoundingClientRect();
      const o = document.getElementById('prepare-ops').getBoundingClientRect();
      return { dx: Math.round((d.left + d.right) / 2 - (c.left + c.width / 2)), dy: Math.round((d.top + d.bottom) / 2 - (c.top + c.height / 2)), w: Math.round(d.width), h: Math.round(d.height),
        overOps: o.width > 0 && d.left < o.right && d.right > o.left && d.top < o.bottom && d.bottom > o.top, vb: document.getElementById('prepare-canvas').getAttribute('viewBox') }; })()`);
    // TASK 1189b: switching Tools -> Everything RIGHT AFTER entering Prepare (before entry layout resolves) must STILL refit
    await openMenu();
    await pressMenuMode('Tools');
    await closeMenu();
    await stage('review'); await stage('prepare'); // a re-entry not from Design: the stage's first fit (avoidEl, the list's inset), the "before"
    await sleep(400);
    const before = await canvasC();
    await stage('review');
    await board.waitFor(() => board.pages().length === 0, 'Review clears board pages');
    await openMenu();
    const immediateSwitch = await evalJs(`(() => {
      document.querySelector('.sk-header-tab[data-tab="prepare"]').click();
      const b = [...document.querySelectorAll('.esp-menu .esp-settings-tile')].find((x) => x.textContent.trim() === 'Everything');
      if (!b) return false;
      b.click();
      return true;
    })()`);
    assert(immediateSwitch, `${tag} A: immediate Tools -> Everything click right after entering Prepare`);
    await closeMenu();
    await board.waitFor(() => board.pages().join() === 'ops,add', 'Everything mode on Prepare: Operations + Add on the board');
    await waitFor(`document.getElementById('prepare-ops').getAttribute('data-esp-placed') === 'device' && getComputedStyle(document.getElementById('prepare-ops')).display === 'none'`, '#prepare-ops off the screen');
    await waitFor(`document.getElementById('prepare-ribbon-frame').getAttribute('data-esp-placed') === 'device'`, '#prepare-ribbon-frame still off the screen');
    await sleep(400);
    const after = await canvasC();
    const axis = phone ? 'dy' : 'dx';
    console.log(`${tag} A: drawing centre vs canvas centre before ${JSON.stringify(before)} after ${JSON.stringify(after)}`);
    assert.notEqual(after.vb, before.vb, `${tag} A: immediate Tools -> Everything after entering Prepare refitted the view`);
    assert(Math.abs(after[axis]) < Math.abs(before[axis]) || after.w * after.h > before.w * before.h, `${tag} A: the drawing moved into / grew into the room the list left (${JSON.stringify(before)} -> ${JSON.stringify(after)})`);
    await board.waitFor(() => board.rows().length === 5, 'five rows on the board');
    assert.deepEqual(boardRows(), await screenRows(), `${tag} A: the board's rows = the screen list's words and ticks`);
    // TASK 1183 A: each row's own menu (Edit, Duplicate, Suppress, Delete: the screen row's), no list-wide one; no locked tick yet
    assert.equal(board.item('ops.list').menu, undefined, `${tag} 1183 A: no list-wide menu`);
    for (const r of board.rows()) assert.deepEqual([r.menu.map((m) => m.label), r.tickEnabled], [['Edit', 'Duplicate', 'Suppress', 'Delete'], undefined], `${tag} 1183 A: row ${r.label}: its own menu, its tick open`);
    assert.equal(board.layout.pages[0].header, 'Operations', `${tag} A: header`);
    saveLayout('prepare');
    await shot(`${tag}-operations-on-board.png`);

    // ── B. tick, reorder, delete: ONE history entry each ──
    let ops = await stored(), h = await hist();
    const pocket = ops.find((o) => o.type === 'pocket' && o.depth === 6.3);
    board.event('ops.list', 'tick', { row: pocket.id, value: false });
    await waitFor(`import('/apps/shaper/src/operations-store.js').then((m) => m.opById('${pocket.id}').on === false)`, 'the pocket off');
    assert.equal(await hist(), h + 1, `${tag} B: the tick is ONE history entry`);
    await board.waitFor(() => board.rows().find((r) => r.id === pocket.id).tick === false, 'the row unticked on the board');
    assert.equal((await screenRows()).find((r) => r.id === pocket.id).tick, false, `${tag} B: unticked on screen too`);
    board.event('ops.list', 'tick', { row: pocket.id, value: true });
    await board.waitFor(() => board.rows().find((r) => r.id === pocket.id).tick === true, 'ticked again');
    ops = await stored(); h = await hist();
    board.event('ops.list', 'reorder', { row: ops[0].id, to: 1 });
    await board.waitFor(() => board.rows()[1] && board.rows()[1].id === ops[0].id, 'the row moved down on the board');
    assert.deepEqual((await stored()).map((o) => o.id), [ops[1].id, ops[0].id, ...ops.slice(2).map((o) => o.id)], `${tag} B: the order changed`);
    assert.equal(await hist(), h + 1, `${tag} B: the reorder is ONE history entry`);
    const victim = ops.find((o) => o.type === 'online');
    // TASK 1183 B: Suppress / Unsuppress from the row's own menu: ONE entry each; the suppressed row's menu reads Unsuppress, its tick locked as its box on screen
    const rowOf = (id) => board.rows().find((r) => r.id === id);
    const screenBox = (id) => evalJs(`document.querySelector('#prepare-ops .ops-row[data-id="${id}"] .ops-tick input').disabled`);
    h = await hist();
    board.event('ops.list', 'menu', { row: victim.id, item: 'ops-suppress' });
    await board.waitFor(() => rowOf(victim.id).menu.some((m) => m.label === 'Unsuppress'), 'the suppressed row\'s menu reads Unsuppress');
    assert.equal(await hist(), h + 1, `${tag} 1183 B: Suppress from the board is ONE history entry`);
    assert.deepEqual([rowOf(victim.id).tickEnabled, rowOf(victim.id).mark, await screenBox(victim.id)], [false, 'dim', true], `${tag} 1183 B: suppressed: tick locked on the board (tickEnabled false), dimmed, its box disabled on screen`);
    fs.writeFileSync(path.join(EVID3, `${tag}-suppressed-row.json`), JSON.stringify(rowOf(victim.id), null, 1));
    board.event('ops.list', 'menu', { row: victim.id, item: 'ops-suppress' });
    await board.waitFor(() => rowOf(victim.id).menu.some((m) => m.label === 'Suppress'), 'Suppress again');
    assert.equal(await hist(), h + 2, `${tag} 1183 B: Unsuppress from the board is ONE history entry`);
    assert.deepEqual([rowOf(victim.id).tickEnabled, await screenBox(victim.id)], [undefined, false], `${tag} 1183 B: unsuppressed: its tick open on both`);
    console.log(`${tag} 1183 B ok: Suppress / Unsuppress from the row's own menu, one entry each, tick locked while suppressed`);
    h = await hist();
    board.event('ops.list', 'menu', { row: victim.id, item: 'ops-del' });
    await board.waitFor(() => !board.rows().some((r) => r.id === victim.id), 'the deleted row gone from the board');
    assert.equal((await stored()).some((o) => o.id === victim.id), false, `${tag} B: Delete from the row menu: the operation is gone`);
    assert.equal(await hist(), h + 1, `${tag} B: the delete is ONE history entry`);
    assert.deepEqual(boardRows(), await screenRows(), `${tag} B: the rows still = the screen's`);
    console.log(`${tag} B ok: tick, reorder, delete: one entry each`);

    // ── C. an operation open: the card context ──
    board.event('ops.list', 'menu', { row: pocket.id, item: 'ops-edit' });
    await board.waitFor(() => board.pages()[0] === 'card.tool', 'the card on the board');
    const screenTabs = await evalJs(`[...document.querySelectorAll('#prepare-panel .cut-tab')].filter((b) => !b.hidden).map((b) => 'card.' + b.dataset.tab)`);
    assert.deepEqual(board.pages(), screenTabs, `${tag} C: the board's pages = the card's tabs`);
    assert.equal(board.layout.pages[0].header, await evalJs(`document.querySelector('#prepare-panel .cut-op-title').textContent`), `${tag} C: the header = the card's title`);
    saveLayout('card-pocket');
    await shot(`${tag}-card-open.png`);
    h = await hist();
    const depth0 = (await stored()).find((o) => o.id === pocket.id).depth;
    for (let i = 0; i < 3; i++) {
      const cur = board.values['card.cutDepth'].value;
      board.event('card.cutDepth', 'value', { value: cur + 0.5, final: true });
      await board.waitFor(() => board.values['card.cutDepth'].value > cur, 'the depth stepped on the board');
    }
    assert.equal(await hist(), h + 1, `${tag} C: while open: only the session's undo point`);
    board.event(board.layout.pages[0].items[0].items.find((w) => w.id.startsWith('card.ok')).id, 'tap');
    await board.waitFor(() => board.pages()[0] === 'ops', 'the card closed: Operations back');
    assert.equal(await hist(), h + 1, `${tag} C: three steps then OK = ONE history entry`);
    assert.equal((await stored()).find((o) => o.id === pocket.id).depth, 7.5, `${tag} C: the record holds the new depth (6.3 -> 6.5 -> 7 -> 7.5)`);
    h = await hist();
    board.event('ops.list', 'menu', { row: pocket.id, item: 'ops-edit' });
    await board.waitFor(() => board.pages()[0] === 'card.tool', 'the card again');
    for (let i = 0; i < 3; i++) { const cur = board.values['card.cutDepth'].value; board.event('card.cutDepth', 'value', { value: cur + 0.5, final: true }); await board.waitFor(() => board.values['card.cutDepth'].value > cur, 'stepped'); }
    board.event(board.layout.pages[0].items[0].items.find((w) => w.id.startsWith('card.cancel')).id, 'tap');
    await board.waitFor(() => board.pages()[0] === 'ops', 'cancelled');
    assert.equal(await hist(), h, `${tag} C: three steps then Cancel = no history entry`);
    assert.equal((await stored()).find((o) => o.id === pocket.id).depth, 7.5, `${tag} C: the record restored`);
    // the bit picker
    board.event('ops.list', 'menu', { row: pocket.id, item: 'ops-edit' });
    await board.waitFor(() => board.pages()[0] === 'card.tool' && board.item('card.bit'), 'the Tool page');
    const bitSel = board.item('card.bit'), bit0 = (await stored()).find((o) => o.id === pocket.id).bitId;
    assert.equal(bitSel.picker, true, `${tag} C: the bit is a picker`);
    assert.deepEqual(bitSel.options.map((o) => o.id), await evalJs(`import('/apps/shaper/src/tool-table.js').then((m) => m.loadBits().map((b) => b.id))`), `${tag} C: its choices = My bits`);
    // TASK 1183 C: a My bits change and a unit change while the card is open: live `set`s, NO new layout
    const layouts0 = board.layouts.length;
    const bitsBefore = await evalJs(`import('/apps/shaper/src/tool-table.js').then((m) => { const b = m.loadBits(); const n = { ...b[0], id: m.newBitId(b), name: 'Board test bit 1183' }; delete n.source; m.saveBits([...b, n]); return b.map((x) => x.id).concat(n.id); })`);
    await board.waitFor(() => board.values['card.bit'] && Array.isArray(board.values['card.bit'].options) && board.values['card.bit'].options.some((o) => o.label === 'Board test bit 1183'), 'the new bit in the board\'s picker');
    assert.deepEqual(board.values['card.bit'].options.map((o) => o.id), bitsBefore, `${tag} 1183 C: the picker's choices (set) = My bits now`);
    const unitSets0 = board.msgs.filter((m) => m.t === 'set').length;
    await evalJs(`import('/packages/core/settings-manager.js').then((m) => { m.default.set('DOC_UNIT', 'in'); return true; })`);
    await board.waitFor(() => board.values['card.cutDepth'] && board.values['card.cutDepth'].unit === 'in', 'the depth in inches on the board');
    const depthIn = board.values['card.cutDepth'];
    await evalJs(`import('/packages/core/settings-manager.js').then((m) => { m.default.set('DOC_UNIT', 'mm'); return true; })`);
    await board.waitFor(() => board.values['card.cutDepth'].unit === 'mm', 'back in mm');
    assert.equal(board.layouts.length, layouts0, `${tag} 1183 C: My bits and the unit changed with NO new layout (${board.layouts.length - layouts0} new)`);
    console.log(`${tag} 1183 C: layouts ${layouts0} -> ${board.layouts.length}; sets after the unit change ${board.msgs.filter((m) => m.t === 'set').length - unitSets0}; depth in inches ${JSON.stringify({ value: depthIn.value, unit: depthIn.unit, step: depthIn.step, decimals: depthIn.decimals })}`);
    assert(Math.abs(depthIn.value * 25.4 - 7.5) < 0.01, `${tag} 1183 C: the depth's value in inches (${depthIn.value})`);
    fs.writeFileSync(path.join(EVID3, `${tag}-live-options.json`), JSON.stringify({ layoutsBefore: layouts0, layoutsAfter: board.layouts.length, bitOptions: board.values['card.bit'].options, depthIn }, null, 1));
    await evalJs(`import('/apps/shaper/src/tool-table.js').then((m) => { m.saveBits(m.loadBits().filter((b) => b.name !== 'Board test bit 1183')); return true; })`);
    await board.waitFor(() => !board.values['card.bit'].options.some((o) => o.label === 'Board test bit 1183'), 'the test bit gone from the picker');
    const other = bitSel.options.find((o) => o.id !== bit0);
    board.event('card.bit', 'value', { value: other.id, final: true });
    await board.waitFor(() => board.values['card.bit'] && board.values['card.bit'].value === other.id, 'the bit back on the board');
    const label = await evalJs(`document.querySelector('#prepare-panel .cut-bit-cur').textContent`);
    assert.equal(label, other.label, `${tag} C: the card's Tool row names the bit chosen on the board`);
    board.event(board.layout.pages[0].items[0].items.find((w) => w.id.startsWith('card.ok')).id, 'tap');
    await board.waitFor(() => board.pages()[0] === 'ops', 'OK');
    assert.equal((await stored()).find((o) => o.id === pocket.id).bitId, other.id, `${tag} C: the bit changed (${bit0} -> ${other.id})`);
    console.log(`${tag} C ok: pages ${screenTabs}, depth 6.3 -> 7.5 in one entry, Cancel none, bit ${bit0} -> ${other.id}`);

    // ── D. leaving Prepare (Everything mode stays active -> Design gets Tools + Quick, Prepare's elements return to screen) ──
    assert.equal(await stage('design'), 'design', `${tag} D: Design`);
    await board.waitFor(() => board.pages().join() === 'tools,quick', 'Prepare released; Design gets Tools + Quick in Everything mode');
    await waitFor(`!document.getElementById('prepare-ops').hasAttribute('data-esp-placed') && !document.getElementById('prepare-ribbon-frame').hasAttribute('data-esp-placed')`, 'Prepare\'s elements no longer placed');
    await waitFor(`document.getElementById('design-ribbon').getAttribute('data-esp-placed') === 'device'`, 'Design ribbon hidden in Everything mode');
    // TASK 1189b / 1172: entering Prepare from Design with Operations ALREADY off-screen (Everything mode) must NOT refit — Toolpath keeps Design's view
    const dp = await evalJs(`(() => { const r = document.getElementById('design-canvas').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: dp.x, y: dp.y, deltaX: 0, deltaY: -360 });
    await sleep(250);
    const designVb = await evalJs(`document.getElementById('design-canvas').getAttribute('viewBox')`);
    assert.equal(await stage('prepare'), 'prepare', `${tag} D: re-enter Prepare from Design in Everything mode`);
    await board.waitFor(() => board.pages().join() === 'ops,add', 'Everything mode on re-entry: ops,add');
    await waitFor(`document.getElementById('prepare-ops').getAttribute('data-esp-placed') === 'device'`, '#prepare-ops off screen on re-entry');
    await sleep(300);
    const prepVb = await evalJs(`document.getElementById('prepare-canvas').getAttribute('viewBox')`);
    const nums = (s) => s.trim().split(/\s+/).map(Number);
    const maxDiff = Math.max(...nums(designVb).map((v, i) => Math.abs(v - nums(prepVb)[i])));
    assert(maxDiff < 0.05, `${tag} D (1172): entering Prepare with Operations already off-screen keeps Design's view (design=${designVb}, prepare=${prepVb}, maxDiff=${maxDiff})`);
    assert.equal(await stage('design'), 'design', `${tag} D: back to Design before Disconnect`);
    await board.waitFor(() => board.pages().join() === 'tools,quick', 'Design pages back');
    // Leaving the board (Disconnect in Board menu) puts every panel back on screen
    await openMenu();
    await evalJs(`[...document.querySelectorAll('.esp-menu button')].find((b) => b.textContent === 'Disconnect').click()`);
    await closeMenu();
    await waitFor(`!document.getElementById('design-ribbon').hasAttribute('data-esp-placed')`, 'Design ribbon back on screen after Disconnect');
    assert.equal(await evalJs(`!document.getElementById('prepare-ops').hasAttribute('data-esp-placed') && !document.getElementById('prepare-ribbon-frame').hasAttribute('data-esp-placed')`), true, `${tag} D: Prepare elements remain unplaced after Disconnect`);
    saveLayout('design-after');
    console.log(`${tag} D ok: released and disconnected cleanly`);
  } finally {
    await board.close();
    await cdp.close();
  }
}

await phase();
await phase({ phone: true });
console.log('esp-prepare-1182-live: ok');
