// tests/cards-sim-list-1153-live.test.js — TASK 1153 PART 8 (owner: "Make this card the op card and also keep the tick check box on prepare and simulate" / "But dont
// keep the line about tool change"): the Simulation stage's bottom card IS the Operations list (the same list as Prepare's: prepare-stage.js mountList), in the real
// Shaper page, desktop 1280 x 800 (a mouse, inches) then phone 390 x 844 (touch, mm; resetBufferLive between). A 160 x 100 mm Stock board, a part outline (Outside), a
// pocket and a round hole (Inside):
//  * the card shows in the Simulation stage with Prepare's rows (the same ids and words) and ticks; no "Change to <bit>" text in the page, in the 3D, 2D and Paths views;
//  * its tick unticks the Outside: the 3D is rebuilt (its triangles change), the 2D and Paths lists lose it; ticked back (from the Paths view): back;
//  * its row menu (a right click; a finger held still on the phone) has Suppress: it suppresses (the 2D list loses it), then Unsuppress brings it back;
//  * phone: the card is folded at first, its head opens it; its head, rows and ticks are 44 px targets; no sideways scroll.
// Screenshots to .evidence/1153/ (after-*-sim-*.png).
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';

const EVIDENCE_DIR = process.env.EVIDENCE_DIR || path.resolve('.evidence/1153');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

const cdp = await launchBrowser({ tag: '1153-sim-list', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { port, send, evalJs, waitFor, navigate, close } = cdp;
try {
  const shot = async (name, sel = null, scale = 1) => {
    const clip = sel ? await evalJs(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); const x = Math.max(0, r.left - 4), y = Math.max(0, r.top - 4);
      return { x, y, width: Math.min(innerWidth, r.right + 4) - x, height: Math.min(innerHeight, r.bottom + 4) - y, scale: ${scale} }; })()`) : null;
    const { data } = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip } : {}) });
    fs.writeFileSync(path.join(EVIDENCE_DIR, name), Buffer.from(data, 'base64'));
    console.log('screenshot ' + path.join(EVIDENCE_DIR, name));
  };
  let phone = false;
  const finger = touchGestures(send, { id: 0 });
  const mouse = (type, x, y, buttons = 0, button = 'left') => send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !buttons ? 'none' : button, buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
  const press = async (x, y) => {
    if (phone) await finger.tap({ x, y }, 40);
    else { await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, 1); await sleep(40); await mouse('mouseReleased', x, y); }
    await sleep(250);
  };
  const boxOf = (sel) => evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const hit = document.elementFromPoint(x, y);
    return { x, y, w: Math.round(r.width), h: Math.round(r.height), onTop: !!hit && (hit === e || e.contains(hit)) }; })()`);
  const clickEl = async (sel) => { const p = await boxOf(sel); assert.ok(p && p.onTop, `${sel} is on screen and not covered: ${JSON.stringify(p)}`); await press(p.x, p.y); return p; };
  const activeStage = () => evalJs(`(() => { const e = document.querySelector('.sk-sidebar-stage.active') || document.querySelector('.sk-header-tab.active'); return e ? e.dataset.tab : null; })()`);
  const openMode = async (mode) => {
    for (let i = 0; i < 5; i++) {
      if (await activeStage() === mode) return;
      if (phone) {
        if (!await evalJs(`document.querySelector('.sk-sidebar').classList.contains('open')`)) await clickEl('.sk-sidebar-chevron');
        await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'the drawer opens'); await sleep(300);
        await clickEl(`.sk-sidebar-stage[data-tab="${mode}"]`);
      } else await clickEl(`.sk-header-tab[data-tab="${mode}"]`);
      await sleep(400);
    }
    assert.fail('could not open the ' + mode + ' stage');
  };
  const view = async (v) => {
    if (await evalJs(`document.getElementById('review-view-${v}').getAttribute('aria-pressed')`) !== 'true') await clickEl(`#review-view-${v}`);
    await sleep(500);
  };
  const drawAndPlan = () => evalJs(`Promise.all([import('/packages/core/loop-finder.js'), import('/tests/helpers/plan-v2.js')]).then(([L, C]) => {
    const st = window.__designController.state;
    for (const k of [...st.joints.keys()]) st.joints.delete(k);
    st.shapes.length = 0; st.constraints.length = 0;
    const rect = (name, x0, y0, x1, y1) => { [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].forEach(([x, y], i) => st.joints.set(name + 'j' + i, { x, y }));
      for (let i = 0; i < 4; i++) st.shapes.push({ id: name + 's' + i, type: 'line', joints: [name + 'j' + i, name + 'j' + ((i + 1) % 4)] }); };
    rect('SB', 0, 0, 160, 100); rect('PT', 20, 20, 140, 80); rect('PK', 35, 35, 75, 65);
    st.joints.set('HLc', { x: 110, y: 50 }); st.shapes.push({ id: 'HL', type: 'circle', joints: ['HLc'], radius: 10 });
    const loops = L.findLoops(st);
    const loopKey = (shapeId) => 'loop:' + loops.find((l) => l.edges.includes(shapeId)).id;
    const rec = (cutType, cutDepth, toolDia) => ({ cutType, cutDepth, cutOffset: 0, toolDia, cutterShape: 'endmill', cutterAngle: 90 });
    C.V2_PLAN.use(st); C.V2_PLAN.setOrder([]); C.V2_PLAN.clear();
    C.V2_PLAN.set(loopKey('SBs0'), rec('stock', 19.05, 6.35));
    C.V2_PLAN.set(loopKey('PTs0'), rec('exterior', 19.05, 3.175));
    C.V2_PLAN.set(loopKey('PKs0'), rec('pocket', 6.35, 6.35));
    C.V2_PLAN.set(loopKey('HL'), rec('interior', 19.05, 6.35));
    return true;
  })`);
  const ops = () => evalJs(`import('/apps/shaper/src/operations-store.js').then((m) => m.storeOps().map((o) => ({ id: o.id, type: o.type, on: o.on, suppressed: Boolean(o.suppressed) })))`);
  const idOf = async (type) => (await ops()).find((o) => o.type === type).id;
  const rowsOf = (host) => evalJs(`[...document.querySelectorAll('${host} .ops-row')].map((r) => [r.dataset.id, r.querySelector('.ops-name').textContent, r.querySelector('.ops-sub').textContent, r.querySelector('.ops-tick input').checked])`);
  const noChangeTo = () => evalJs(`!document.body.textContent.includes('Change to')`);
  const triangles = () => evalJs(`import('/apps/shaper/src/main.js').then((m) => m.currentReviewView() && m.currentReviewView().lastBuild ? m.currentReviewView().lastBuild.triangles : null)`);
  const removed = () => evalJs(`import('/apps/shaper/src/main.js').then((m) => m.currentReviewView() && m.currentReviewView().lastBuild ? m.currentReviewView().lastBuild.removed : null)`); // (TASK 1146: the wood the grid removed: the 3D's carve is a grid, its board's triangles do not change)
  const list2d = () => evalJs(`[...document.querySelectorAll('#review-cuts-list .rv2d-op')].map((e) => e.firstChild.textContent)`);
  const openCard = async () => { if (await evalJs(`document.querySelector('#review-ops .ops-body').hidden`)) { await clickEl('#review-ops .ops-head'); await waitFor(`!document.querySelector('#review-ops .ops-body').hidden`, 'the card opens'); } };
  const menuIds = () => evalJs(`[...document.querySelectorAll('.sk-context-menu [data-id]')].map((b) => b.dataset.id)`);
  const openMenu = async (id) => {
    const p = await boxOf(`#review-ops .ops-row[data-id="${id}"] .ops-pick`);
    assert.ok(p && p.onTop, 'the row is on screen ' + JSON.stringify(p));
    if (phone) await finger.longPress({ x: p.x, y: p.y }, { holdMs: 750 });
    else { await mouse('mouseMoved', p.x, p.y); await mouse('mousePressed', p.x, p.y, 2, 'right'); await sleep(40); await mouse('mouseReleased', p.x, p.y, 0, 'right'); }
    await waitFor(`!!document.querySelector('.sk-context-menu [data-id]')`, 'the row menu opens');
    return menuIds();
  };

  const phase = async (label, D) => {
    await openMode('design');
    await waitFor('!!(window.__designController && window.__designController.state)', 'design controller ready');
    await drawAndPlan();
    await openMode('prepare');
    await waitFor(`document.querySelectorAll('#prepare-ops .ops-row').length === 4`, label + ': 4 operations listed');
    const prepRows = await rowsOf('#prepare-ops');
    await openMode('review');
    await view('3d');
    await waitFor(`import('/apps/shaper/src/main.js').then((m) => !!(m.currentReviewView() && m.currentReviewView().lastBuild))`, label + ': the 3D built');
    await sleep(800);
    // the card: there, the same rows (folded at first on the phone)
    const folded = await evalJs(`document.querySelector('#review-ops .ops-body').hidden`);
    console.log(label + ': the card folded at first: ' + folded);
    assert.strictEqual(folded, phone, label + ': the card is open on the desktop, folded on the phone (the shared fold)');
    await shot(`after-${D}-sim-3d-folded.png`);
    await openCard();
    const simRows = await rowsOf('#review-ops');
    console.log(label + ': the Simulation card: ' + JSON.stringify(simRows));
    assert.deepStrictEqual(simRows, prepRows, label + ': the Simulation card has Prepare\'s rows (ids, words, ticks)');
    assert.strictEqual(await evalJs(`document.querySelectorAll('#review-ops .ops-tool, #prepare-ops .ops-tool, .rv2d-tool').length`), 0, label + ': no bit-change heading rows');
    assert.ok(await noChangeTo(), label + ': 3D: no "Change to" text in the page');
    if (phone) {
      const t = await evalJs(`({ head: Math.round(document.querySelector('#review-ops .ops-head').getBoundingClientRect().height),
        rows: [...document.querySelectorAll('#review-ops .ops-row')].map((r) => Math.round(r.getBoundingClientRect().height)),
        ticks: [...document.querySelectorAll('#review-ops .ops-row .ops-tick')].map((b) => { const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }) })`);
      console.log(label + ': targets ' + JSON.stringify(t));
      assert.ok(t.head >= 44 && t.rows.every((h) => h >= 44) && t.ticks.every(([w, h]) => w >= 44 && h >= 44), label + ': 44 px targets ' + JSON.stringify(t));
    }
    await shot(`after-${D}-sim-3d.png`);
    await shot(`after-${D}-sim-card.png`, '#review-ops', 2);
    const tri0 = await triangles(), rem0 = await removed();
    // a tick there: the Outside unticked
    const ext = await idOf('exterior');
    await clickEl(`#review-ops .ops-row[data-id="${ext}"] .ops-tick`);
    await waitFor(`import('/apps/shaper/src/operations-store.js').then((m) => m.storeOps().find((o) => o.type === 'exterior').on === false)`, label + ': the Outside unticked from the Simulation card');
    await waitFor(`import('/apps/shaper/src/main.js').then((m) => m.currentReviewView().lastBuild && m.currentReviewView().lastBuild.removed !== ${rem0})`, label + ': the 3D rebuilt without it', 20000);
    const tri1 = await triangles(), rem1 = await removed();
    console.log(label + `: 3D triangles all ticked ${tri0}, Outside unticked ${tri1}; wood removed ${rem0} / ${rem1} mm3`);
    assert.ok(await evalJs(`document.querySelector('#review-ops .ops-row[data-id="${ext}"]').classList.contains('is-off') && document.querySelector('#prepare-ops .ops-row[data-id="${ext}"]').classList.contains('is-off')`), label + ': its row dims in both lists');
    await shot(`after-${D}-sim-3d-outside-unticked.png`);
    await view('2d');
    await waitFor(`document.querySelectorAll('#review-cuts-list .rv2d-op').length > 0`, label + ': the 2D list');
    const l2 = await list2d();
    console.log(label + ': 2D list ' + JSON.stringify(l2));
    assert.ok(l2.length === 3 && !l2.some((t) => /Outside/.test(t)), label + ': 2D: no Outside');
    assert.ok(await noChangeTo(), label + ': 2D: no "Change to" text in the page');
    await shot(`after-${D}-sim-2d-outside-unticked.png`);
    await view('paths');
    await waitFor(`document.querySelectorAll('#review-cuts-list .rv2d-op').length > 0`, label + ': the Paths list');
    assert.deepStrictEqual(await list2d(), l2, label + ': Paths: no Outside');
    assert.ok(await noChangeTo(), label + ': Paths: no "Change to" text in the page');
    // ticked back from the Paths view
    await openCard();
    await clickEl(`#review-ops .ops-row[data-id="${ext}"] .ops-tick`);
    await waitFor(`import('/apps/shaper/src/operations-store.js').then((m) => m.storeOps().every((o) => o.on))`, label + ': ticked back');
    await waitFor(`document.querySelectorAll('#review-cuts-list .rv2d-op').length === 4`, label + ': the Paths list has it again');
    assert.ok((await list2d()).some((t) => /Outside/.test(t)), label + ': Paths: the Outside back');
    await shot(`after-${D}-sim-paths.png`);
    // the row menu: Suppress, then Unsuppress
    const pk = await idOf('pocket');
    const ids = await openMenu(pk);
    console.log(label + ': the row menu ' + JSON.stringify(ids));
    assert.ok(['ops-edit', 'ops-dup', 'ops-suppress'].every((k) => ids.includes(k)), label + ': the menu has Edit, Duplicate and Suppress');
    await shot(`after-${D}-sim-row-menu.png`);
    await clickEl('.sk-context-menu [data-id="ops-suppress"]');
    await waitFor(`import('/apps/shaper/src/operations-store.js').then((m) => m.storeOps().find((o) => o.type === 'pocket').suppressed === true)`, label + ': suppressed from the Simulation card');
    await waitFor(`document.querySelectorAll('#review-cuts-list .rv2d-op').length === 3`, label + ': the Paths list loses the suppressed pocket');
    await openMenu(pk);
    assert.strictEqual(await evalJs(`document.querySelector('.sk-context-menu [data-id="ops-suppress"]').textContent`), 'Unsuppress', label + ': the menu then says Unsuppress');
    await clickEl('.sk-context-menu [data-id="ops-suppress"]');
    await waitFor(`import('/apps/shaper/src/operations-store.js').then((m) => !m.storeOps().find((o) => o.type === 'pocket').suppressed)`, label + ': unsuppressed');
    await waitFor(`document.querySelectorAll('#review-cuts-list .rv2d-op').length === 4`, label + ': back in the Paths list');
    await view('3d');
    await openMode('prepare');
  };

  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 8000);
  await waitFor(`!!document.querySelector('.sk-header-tab[data-tab="design"]')`, 'shaper app ready');
  await resetBufferLive(cdp);
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 8000);
  await waitFor(`!!document.querySelector('.sk-header-tab[data-tab="design"]')`, 'shaper app ready');
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => { m.default.set('DOC_UNIT', 'in'); })`);
  await phase('desktop (in)', 'desktop');

  phone = true;
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'portraitPrimary', angle: 0 } });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await resetBufferLive(cdp);
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 8000);
  await waitFor(`!!document.querySelector('.sk-sidebar-chevron')`, 'shaper app ready (phone)');
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => { m.default.set('DOC_UNIT', 'mm'); })`);
  await phase('phone (mm)', 'phone');
  const side = await evalJs(`({ doc: document.documentElement.scrollWidth, vw: innerWidth })`);
  assert.ok(side.doc <= side.vw, 'phone: no sideways scroll ' + JSON.stringify(side));
  console.log('cards-sim-list-1153-live: ok');
} finally { await close(); }
