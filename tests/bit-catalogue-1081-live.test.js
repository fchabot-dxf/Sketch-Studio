// tests/bit-catalogue-1081-live.test.js — TASK 1081 (owner 2026-11-30) in the real Shaper page: desktop 1280 x 800 (a real mouse) and phone 390 x 844 (real touch,
// tests/helpers/touch-gestures.js). First use (nothing stored): a drawn 40 x 40 mm square, its Contour (the operations toolbar's Contour, open); the card's Bit menu ->
// Edit my bits… -> Add from catalogue: the common bits under their type, each with its shape picture and size; the five default end mills say "In My bits"; Add on the
// 1/8 in ball nose: it is in My bits (a copy with its own id), the entry says In My bits; Done: listed. The Bit menu: every row with its type's shape picture, the new
// ball nose among them; picked: the card's Bit and Cutter shape rows say ball nose, the operation stores cutterShape 'ballnose'; OK: the Operations list's tool change
// says ball nose. On the phone the catalogue and the Bit menu stay on the 390 x 844 screen (they scroll inside). No console error / page exception.
// Screenshots (.evidence/1081/). TASK 1112 adapted: the catalogue shows one TAB per type (each entry listed under its type's tab, the ball nose added from the
// Ball nose tab).
// TASK 1153: a Contour is refused on a drawn shape (it finishes a 3D part): the square's new operation is an OUTSIDE (the toolbar's Outside, open); every bit check
// is the same on it (a new operation asks for a bit: "No tool").
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { okLive } from './helpers/prepare-open-live.js';
import { bitTabLive, menuRowsLive } from './bit-menu-1148.js'; // TASK 1148: the Tool menu's type tabs
import { CARD_TYPE_JS } from './helpers/card-type.js'; // TASK 1105: the card's title names the type (no cut type row)

const EVIDENCE_DIR = path.resolve('.evidence/1081');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

const cdp = await launchBrowser({ tag: '1081-catalogue', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { port, send, ws, evalJs, waitFor, navigate, close } = cdp;
const problems = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') problems.push('exception: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 400));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + JSON.stringify(m.params.args.map((a) => a.value ?? a.description)).slice(0, 400));
});
const TABLE_NULL = `import('/packages/core/settings-manager.js').then((m) => m.default.set('SHAPER_TOOL_TABLE', null, { persist: 'local' }))`; // first use: the defaults

try {
  let touch = false;
  const finger = touchGestures(send, { id: 0 });
  const mouse = (type, x, y, buttons = 0) => send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
  const press = async (x, y) => {
    if (touch) await finger.tap({ x, y }, 40);
    else { await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, 1); await sleep(40); await mouse('mouseReleased', x, y); }
    await sleep(250);
  };
  const shot = async (name, sels, scale = 2) => { // a crop of the elements at twice their size (legible)
    const clip = await evalJs(`(() => { const rs = ${JSON.stringify([].concat(sels))}.map((q) => document.querySelector(q)).filter((e) => e && e.getBoundingClientRect().width > 0).map((e) => e.getBoundingClientRect());
      const x = Math.max(0, Math.min(...rs.map((r) => r.left)) - 4), y = Math.max(0, Math.min(...rs.map((r) => r.top)) - 4);
      return { x, y, width: Math.min(innerWidth, Math.max(...rs.map((r) => r.right)) + 4) - x, height: Math.min(innerHeight, Math.max(...rs.map((r) => r.bottom)) + 4) - y, scale: ${scale} }; })()`);
    const { data } = await send('Page.captureScreenshot', { format: 'png', clip });
    fs.writeFileSync(path.join(EVIDENCE_DIR, name), Buffer.from(data, 'base64'));
    console.log('screenshot ' + path.join(EVIDENCE_DIR, name));
  };
  const boxOf = (sel) => evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; if (e.scrollIntoView) e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const hit = document.elementFromPoint(x, y);
    return { x, y, onTop: !!hit && (hit === e || e.contains(hit)) }; })()`);
  const clickEl = async (sel) => { const p = await boxOf(sel); assert.ok(p && p.onTop, `${sel} is on screen and not covered: ${JSON.stringify(p)}`); await press(p.x, p.y); return p; };
  const t = { evalJs, waitFor, clickEl };
  const screenOf = (x, y) => evalJs(`(() => { const svg = document.getElementById('prepare-canvas'); const pt = svg.createSVGPoint(); pt.x = ${x}; pt.y = ${y}; const s = pt.matrixTransform(svg.getScreenCTM());
    const h = document.elementFromPoint(s.x, s.y); return { x: Math.round(s.x), y: Math.round(s.y), free: !!h && !!h.closest('#prepare-canvas') }; })()`);
  const clickWorld = async (x, y) => { const p = await screenOf(x, y); assert.ok(p.free, `the world point ${x},${y} is on the canvas, uncovered: ${JSON.stringify(p)}`); await press(p.x, p.y); };
  const activeStage = () => evalJs(`(() => { const e = document.querySelector('.sk-sidebar-stage.active') || document.querySelector('.sk-header-tab.active'); return e ? e.dataset.tab : null; })()`);
  const openDrawer = async () => {
    if (!await evalJs(`document.querySelector('.sk-sidebar').classList.contains('open')`)) await clickEl(touch ? '.sk-sidebar-chevron' : '.sk-sidebar-btn');
    await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'the drawer opens'); await sleep(300);
  };
  const openMode = async (mode) => {
    for (let i = 0; i < 5; i++) {
      if (await activeStage() === mode) return;
      if (await evalJs(`!!document.querySelector('.sk-header-tab[data-tab="${mode}"]') && document.querySelector('.sk-header-tab[data-tab="${mode}"]').getBoundingClientRect().width > 0`)) await clickEl(`.sk-header-tab[data-tab="${mode}"]`);
      else { await openDrawer(); await clickEl(`.sk-sidebar-stage[data-tab="${mode}"]`); }
      await sleep(400);
    }
    assert.fail('could not open the ' + mode + ' stage');
  };
  const pressType = async (id) => { // the operations toolbar's button, or (not in the bar: a phone) its row in the Operations dropdown
    if (await evalJs(`!document.getElementById('op-type-${id}').hidden`)) { await clickEl(`#op-type-${id}`); return; }
    await clickEl('#prepare-ribbon .sk-ribbon-group[data-section="operations"] button.sk-ribbon-group-label');
    await clickEl(`.sk-ribbon-sect-menu.show .sk-ribbon-sect-item[data-id="op-type-${id}"]`);
  };
  const draw = () => evalJs(`import('/tests/helpers/plan-v2.js').then((C) => {
    const st = window.__designController.state;
    for (const k of [...st.joints.keys()]) st.joints.delete(k);
    st.shapes.length = 0; st.constraints.length = 0;
    [[0, 0], [40, 0], [40, 40], [0, 40]].forEach(([x, y], i) => st.joints.set('Aj' + i, { x, y }));
    for (let i = 0; i < 4; i++) st.shapes.push({ id: 'As' + i, type: 'line', joints: ['Aj' + i, 'Aj' + ((i + 1) % 4)] });
    st.saveState('draw'); C.V2_PLAN.use(st); C.V2_PLAN.setOrder([]); C.V2_PLAN.clear(); return st.shapes.length; })`);
  const load = async () => {
    await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000);
    await waitFor(`!!document.querySelector('.sk-header-tab[data-tab="design"], .sk-sidebar-chevron')`, 'shaper app ready');
    await waitFor('!!(window.__designController && window.__designController.state)', 'design controller ready');
    await evalJs(`import('/packages/core/settings-manager.js').then((m) => { m.default.set('DOC_UNIT', 'mm'); m.default.set('LENGTH_PRECISION', null); })`);
    await evalJs(TABLE_NULL);
  };
  // the element's box is on the screen (nothing off it) — the viewport of this phase
  const onScreen = (sel) => evalJs(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom), w: innerWidth, h: innerHeight,
    in: r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 && r.width > 0 }; })()`);
  const pathsOf = (sel) => `[...document.querySelectorAll(${JSON.stringify(sel)})].map((e) => [...e.querySelectorAll('path')].map((p) => p.getAttribute('d')))`;
  // TASK 1129: a bit's picture is DRAWN from its profile (bit-profile.js): the path of each default / catalogue bit, by id ('bit-6' = the catalogue's 1/8 in ball nose added in the test)
  const ICONS = `Promise.all([import('/apps/shaper/src/bit-profile.js'), import('/apps/shaper/src/tool-table.js')]).then(([p, t]) => { const o = {}; for (const b of [...t.DEFAULT_BITS, ...t.BIT_CATALOGUE]) o[b.id] = [p.bitProfilePath(t.normalizeBit(b))]; o['bit-6'] = o['cat-bn-1-8in']; return o; })`;

  const phase = async (D) => {
    await resetBufferLive(cdp); await load();
    await openMode('design');
    assert.strictEqual(await draw(), 4, D + ': the square drawn');
    await openMode('prepare');
    await clickWorld(0, 20);
    await pressType('exterior'); // TASK 1153: not a Contour (refused on a drawn shape): an Outside
    await waitFor(`${CARD_TYPE_JS} === 'Outside' && !document.querySelector('#prepare-panel .cut-actions').hidden`, D + ': the new Outside operation, open', 60000);
    if (await evalJs(`!!document.querySelector('.cut-tab[data-tab="tool"]') && !document.querySelector('.cut-tabs').hidden`)) await clickEl('.cut-tab[data-tab="tool"]');
    assert.strictEqual(await evalJs(`document.querySelector('.cut-bit-cur').textContent`), 'No tool', D + ': a new Outside (TASK 1111): no bit, it asks');
    // the Bit menu -> Edit my bits… -> Add from catalogue
    await clickEl('#prepare-panel .cut-bit-trigger');
    await waitFor(`!document.querySelector('.cut-bit-pop').hidden`, D + ': the Bit menu');
    await clickEl('.cut-bit-edit');
    await waitFor(`document.getElementById('tool-table-modal').open`, D + ': My bits opens');
    assert.strictEqual(await evalJs(`document.querySelector('#tool-table-modal .tt-catalogue-open').textContent`), 'Add from catalogue', D + ': the list\'s Add from catalogue');
    assert.ok(await evalJs(`[...document.querySelectorAll('#tool-table-modal .tt-row')].every((r) => r.querySelector('svg.bit-prof').getBoundingClientRect().height >= 36 && r.scrollWidth <= r.clientWidth + 1)`), D + ': My bits list: each profile >= 36 px, no row wider than its list'); // TASK 1129
    await shot(`${D}-mybits-list.png`, '#tool-table-modal .tt-card', touch ? 2 : 1.5);
    await clickEl('#tool-table-modal .tt-catalogue-open');
    await waitFor(`!document.querySelector('#tool-table-modal .tt-catalogue').hidden`, D + ': the catalogue');
    const tabs = await evalJs(`[...document.querySelectorAll('#tool-table-modal .tt-cat-tab')].map((g) => g.dataset.type)`);
    console.log(`${D}: the catalogue's tabs ${JSON.stringify(tabs)}`);
    assert.deepStrictEqual(tabs, ['endmill', 'ballnose', 'bowl', 'vbit', 'taperball', 'taperflat'], D + ': a tab per type');
    const icons = await evalJs(ICONS);
    const types = [], rowPics = [];
    for (const tab of tabs) { // TASK 1112: each tab's entries
      await clickEl(`#tool-table-modal .tt-cat-tab[data-type="${tab}"]`);
      types.push(...await evalJs(`[...document.querySelectorAll('#tool-table-modal .tt-cat-row')].map((r) => r.dataset.cat)`));
      rowPics.push(...await evalJs(pathsOf('#tool-table-modal .tt-cat-row svg.bit-prof')));
    }
    await clickEl('#tool-table-modal .tt-cat-tab[data-type="endmill"]');
    const catTypes = await evalJs(`import('/apps/shaper/src/tool-table.js').then((m) => m.BIT_CATALOGUE.map((e) => [e.id, e.type]))`);
    assert.deepStrictEqual(types, catTypes.map((c) => c[0]), D + ': every catalogue entry listed');
    assert.deepStrictEqual(rowPics, catTypes.map((c) => icons[c[0]]), D + ': each entry with its type\'s shape picture');
    assert.deepStrictEqual(await evalJs(`[...document.querySelectorAll('#tool-table-modal .tt-cat-row.is-in')].map((r) => r.dataset.cat)`), ['cat-em-1-16in', 'cat-em-1-8in', 'cat-em-1-4in', 'cat-em-3-8in', 'cat-em-1-2in'], D + ': the five default end mills: In My bits');
    const card = await onScreen('#tool-table-modal .tt-card');
    const scrolls = await evalJs(`(() => { const c = document.querySelector('#tool-table-modal .tt-card'); return c.scrollHeight > c.clientHeight + 1; })()`);
    console.log(`${D}: the catalogue card ${JSON.stringify(card)}, scrolls inside: ${scrolls}`);
    assert.ok(card.in, D + ': the catalogue\'s card is on the screen: ' + JSON.stringify(card));
    assert.ok(scrolls, D + ': the long catalogue scrolls inside its card');
    assert.ok((await onScreen('#tool-table-modal .tt-catalogue-done')).in, D + ': Done stays on the screen (at the card\'s bottom)');
    await shot(`${D}-catalogue-top.png`, '#tool-table-modal .tt-card', touch ? 2 : 1.5);
    // Add the 1/8 in ball nose (from the Ball nose tab)
    await clickEl('#tool-table-modal .tt-cat-tab[data-type="ballnose"]');
    await clickEl('#tool-table-modal .tt-cat-row[data-cat="cat-bn-1-8in"] .tt-cat-add');
    await waitFor(`!!document.querySelector('#tool-table-modal .tt-cat-row[data-cat="cat-bn-1-8in"].is-in .tt-cat-in')`, D + ': the 1/8 in ball nose: In My bits');
    const stored = await evalJs(`import('/apps/shaper/src/tool-table.js').then((m) => m.loadBits().map((b) => [b.id, b.name, b.type, b.diameter]))`);
    assert.deepStrictEqual(stored[stored.length - 1], ['bit-6', '1/8 in ball nose', 'ballnose', 3.175], D + ': added: a copy with its own id, a ball nose of 1/8 in');
    assert.strictEqual(stored.length, 6, D + ': only it added');
    await evalJs(`(() => { const r = document.querySelector('#tool-table-modal .tt-cat-group[data-type="ballnose"]'); r.scrollIntoView({ block: 'start' }); return true; })()`); await sleep(200);
    await shot(`${D}-catalogue-ballnose-added.png`, '#tool-table-modal .tt-card', touch ? 2 : 1.5);
    await clickEl('#tool-table-modal .tt-catalogue-done');
    await waitFor(`!document.querySelector('#tool-table-modal .tt-list').hidden`, D + ': Done: the list');
    assert.ok(await evalJs(`[...document.querySelectorAll('#tool-table-modal .tt-row .tt-row-name')].some((e) => e.textContent === '1/8 in ball nose')`), D + ': the ball nose is listed in My bits');
    await clickEl('#tool-table-modal .tt-close');
    await waitFor(`!document.getElementById('tool-table-modal').open`, D + ': My bits closes');
    // the Bit menu: each row's shape picture; pick the ball nose
    await clickEl('#prepare-panel .cut-bit-trigger');
    await waitFor(`!document.querySelector('.cut-bit-pop').hidden`, D + ': the Bit menu');
    const menu = await menuRowsLive({ evalJs, clickEl }, `(o) => [o.dataset.bit, o.dataset.type, o.querySelector('.cut-opt-name').textContent, o.querySelector('.cut-bit-size').textContent]`); // TASK 1148: tab by tab
    console.log(`${D}: the Bit menu ${JSON.stringify(menu)}`);
    assert.deepStrictEqual(menu.map((m) => m[2]), ['1/16 in end mill', '1/8 in end mill', '1/4 in end mill', '3/8 in end mill', '1/2 in end mill', '1/8 in ball nose'], D + ': the Bit menu: the five end mills and the ball nose');
    assert.deepStrictEqual(await menuRowsLive({ evalJs, clickEl }, `(o) => [...o.querySelectorAll('svg.bit-prof path')].map((p) => p.getAttribute('d'))`), menu.map((m) => icons[m[0]]), D + ': each row with its type\'s shape picture');
    const pop = await onScreen('.cut-bit-pop');
    console.log(`${D}: the Bit menu box ${JSON.stringify(pop)}`);
    assert.ok(pop.in, D + ': the Bit menu is on the screen: ' + JSON.stringify(pop));
    const icSize = await evalJs(`(() => { const r = document.querySelector('.cut-bit-opt svg.bit-prof').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })()`);
    assert.deepStrictEqual(icSize, [24, 40], D + ': the shape picture is 24 x 40 px');
    // TASK 1129: the profile reads at a glance (>= 36 px tall, its own column at the row's left), every row is >= 44 px, nothing wider than its list, no text clipped
    const rowsBox = await menuRowsLive({ evalJs, clickEl }, `(o) => { const i = o.querySelector('svg.bit-prof').getBoundingClientRect(), t = o.querySelector('.cut-bit-text').getBoundingClientRect(), r = o.getBoundingClientRect();
      return { icH: Math.round(i.height), rowH: Math.round(r.height), iconLeftOfText: i.right <= t.left + 0.5, rowFits: o.scrollWidth <= o.clientWidth, nameFits: [...o.querySelectorAll('.cut-opt-name, .cut-bit-size')].every((e) => e.scrollWidth <= e.clientWidth + 1) }; }`); // TASK 1148: tab by tab
    assert.ok(rowsBox.every((r) => r.icH >= 36 && r.rowH >= 44 && r.iconLeftOfText && r.rowFits && r.nameFits), D + ': each row: profile >= 36 px, row >= 44 px, icon column left of the text, nothing clipped: ' + JSON.stringify(rowsBox));
    assert.strictEqual(await evalJs(`(() => { const p = document.querySelector('.cut-bit-pop'); return p.scrollWidth <= p.clientWidth; })()`), true, D + ': the Bit menu has no sideways overflow');
    await shot(`${D}-bit-menu.png`, ['.cut-bit-pop', '#prepare-panel .cut-row[data-row="bit"]'], touch ? 3 : 2.5);
    await bitTabLive({ evalJs, clickEl }, 'bit-6');
    await clickEl('.cut-bit-opt[data-bit="bit-6"]');
    await sleep(400);
    const cardNow = await evalJs(`({ bit: document.querySelector('.cut-bit-cur').textContent, shape: document.querySelector('.cut-bit-line').hidden ? '' : document.querySelector('.cut-bit-line').textContent, /* TASK 1111: the line under the Tool menu */ pic: [...document.querySelectorAll('.cut-bit-ic path')].map((p) => p.getAttribute('d')) })`);
    assert.deepStrictEqual([cardNow.bit, cardNow.shape], ['1/8 in ball nose', ''], D + ': the card: the Tool row says ball nose (TASK 1111: its name says it all: no line under it)');
    assert.deepStrictEqual(cardNow.pic, icons['bit-6'], D + ': the Bit row\'s picture is the ball nose\'s');
    assert.ok(await evalJs(`document.querySelector('.cut-bit-ic svg.bit-prof').getBoundingClientRect().height >= 36`), D + ': the closed Tool dropdown shows the profile >= 36 px tall');
    await evalJs(`document.querySelector('#prepare-panel .cut-rows').scrollTop = 1e6`); await sleep(200);
    await shot(`${D}-card-ballnose.png`, touch ? '#prepare-panel' : ['#prepare-panel .cut-row[data-row="bit"]'], 2);
    await okLive(t);
    const rec = await evalJs(`import('/apps/shaper/src/operations-store.js').then((m) => { const r = m.storeOps().find((o) => o.type === 'exterior').settings; return [r.bitId, r.bitName, r.cutterShape, r.toolDia]; })`);
    assert.deepStrictEqual(rec, ['bit-6', '1/8 in ball nose', 'ballnose', 3.175], D + ': the operation stores the ball nose (cutterShape ballnose)');
    if (await evalJs(`document.querySelector('#prepare-ops .ops-body').hidden`)) await clickEl('#prepare-ops .ops-head');
    await waitFor(`[...document.querySelectorAll('#prepare-ops .ops-sub')].some((e) => e.textContent.startsWith('1/8 in ball nose'))`, D + ': the Operations list: a row names the 1/8 in ball nose (TASK 1132: no heading rows)');
    await shot(`${D}-ops-list.png`, '#prepare-ops', 2);
    await evalJs(TABLE_NULL);
  };

  await phase('desktop');
  touch = true;
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'portraitPrimary', angle: 0 } });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await phase('phone');
  assert.deepStrictEqual(problems, [], 'no console error / page exception');
  console.log('bit-catalogue-1081-live.test.js: ok');
} finally {
  await evalJs(TABLE_NULL).catch((e) => console.warn('reset the table:', e.message));
  await close();
}
