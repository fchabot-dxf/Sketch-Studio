// tests/op-row-pick-1132-live.test.js — TASK 1132 (owner 2026-12-06) in the real Shaper page, desktop 1280 x 800 (a real mouse) and phone 390 x 844 (real touch):
//  * the model tapped BEFORE a new operation: the new Roughing / Contour / 2D cut opens with that shape in it, its paths derive;
//  * two operations (Roughing + Contour) on one shape: a tapped ROW is the one lit row (is-selected) and the canvas draws only its operation's paths; a tap on the
//    shape on the canvas selects the shape and lights NO row; the other row then.
// Screenshots to .evidence/1132/.
// TASK 1153: a Contour is refused on a drawn shape (it finishes a 3D part): the second operation on the drawn square C is an INSIDE (Roughing + Inside on one shape).
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { frameDesignLive } from './helpers/frame-design.js'; // TASK 1172: Design framed on the drawing before Toolpath follows it
import { okLive, typeLive, rowMenuActionLive } from './helpers/prepare-open-live.js';

const EVIDENCE_DIR = process.env.EVIDENCE_DIR || path.resolve('.evidence/1132');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

const cdp = await launchBrowser({ tag: '1132-rowpick', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { port, send, evalJs, waitFor, navigate, close } = cdp;

try {
  let phone = false;
  const shot = async (name, sels = null, scale = 1) => {
    let clip = null;
    if (sels) clip = await evalJs(`(() => { const rs = ${JSON.stringify([].concat(sels))}.map((q) => document.querySelector(q)).filter((e) => e && e.getBoundingClientRect().width > 0).map((e) => e.getBoundingClientRect());
      const x = Math.max(0, Math.min(...rs.map((r) => r.left)) - 4), y = Math.max(0, Math.min(...rs.map((r) => r.top)) - 4);
      return { x, y, width: Math.min(innerWidth, Math.max(...rs.map((r) => r.right)) + 4) - x, height: Math.min(innerHeight, Math.max(...rs.map((r) => r.bottom)) + 4) - y, scale: ${scale} }; })()`);
    const { data } = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip } : {}) });
    fs.writeFileSync(path.join(EVIDENCE_DIR, name), Buffer.from(data, 'base64'));
    console.log('screenshot ' + path.join(EVIDENCE_DIR, name));
  };
  const T = (type, pts) => send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p.x, y: p.y, id: i, radiusX: 1, radiusY: 1, force: 1 })) });
  const finger = touchGestures(send, { id: 0 }); // TASK 1064: a finger gesture is sent whole (tests/helpers/touch-gestures.js)
  const mouse = (type, x, y, buttons = 0, clickCount = 1) => send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : clickCount });
  const press = async (x, y) => {
    if (phone) { await finger.tap({ x, y }, 40); }
    else { await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, 1); await sleep(40); await mouse('mouseReleased', x, y); }
    await sleep(250);
  };
  const boxOf = (sel) => evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const hit = document.elementFromPoint(x, y);
    return { x, y, w: Math.round(r.width), h: Math.round(r.height), onTop: !!hit && (hit === e || e.contains(hit)) }; })()`);
  const clickEl = async (sel) => { const p = await boxOf(sel); assert.ok(p && p.onTop, `${sel} is on screen and not covered: ${JSON.stringify(p)}`); await press(p.x, p.y); return p; };
  const screenOf = (x, y) => evalJs(`(() => { const svg = document.getElementById('prepare-canvas'); const pt = svg.createSVGPoint(); pt.x = ${x}; pt.y = ${y}; const s = pt.matrixTransform(svg.getScreenCTM());
    const h = document.elementFromPoint(s.x, s.y); return { x: Math.round(s.x), y: Math.round(s.y), free: !!h && !!h.closest('#prepare-canvas') && s.x > 4 && s.x < innerWidth - 4 }; })()`);
  // a shape under a panel: the user pans the drawing until it is uncovered. TASK 1172 (advisor ruling P1): Toolpath entered from Design shows Design's view, so a
  // shape can sit under the Operations list (desktop, left) or the open card (phone, right); the pan is the user's: desktop, a MIDDLE-button drag (pan-zoom.js: it
  // always pans), phone, a two-finger stroke; both start on the canvas BELOW the operations toolbar (a stroke that starts on the toolbar pans nothing) and move the
  // covered point toward the free canvas spot it starts from, as often as needed
  const reveal = async (x, y) => {
    for (let i = 0; i < 4; i++) {
      const p = await screenOf(x, y);
      if (p.free) return p;
      const g = await evalJs(`(() => { const c = document.getElementById('prepare-canvas').getBoundingClientRect(), f = document.getElementById('prepare-ribbon-frame'), fb = f ? f.getBoundingClientRect() : null;
        const top = Math.max(c.top, fb && fb.height > 0 ? fb.bottom : c.top) + 24, cx = Math.round((c.left + c.right) / 2), on = (u, v) => { const h = document.elementFromPoint(u, v); return !!h && !!h.closest('#prepare-canvas'); };
        for (let v = top; v < c.bottom - 90; v += 10) for (const u of [cx, cx - 60, cx + 60]) if (on(u, v) && on(u, v + 60)) return { x: u, y: Math.round(v), cx };
        return null; })()`);
      assert.ok(g, `a spot on the canvas to pan from (revealing ${x},${y})`);
      const dx = Math.max(-200, Math.min(200, g.x - p.x)); // the point is moved toward the free spot found (a side panel covers it)
      if (phone) {
        await T('touchStart', [{ x: g.x, y: g.y }, { x: g.x, y: g.y + 60 }]);
        for (let k = 1; k <= 8; k++) { await T('touchMove', [{ x: g.x + k * dx / 8, y: g.y }, { x: g.x + k * dx / 8, y: g.y + 60 }]); await sleep(16); }
        await T('touchEnd', []);
      } else {
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: g.x, y: g.y, button: 'none' });
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: g.x, y: g.y, button: 'middle', buttons: 4, clickCount: 1 });
        for (let k = 1; k <= 8; k++) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: g.x + k * dx / 8, y: g.y, button: 'middle', buttons: 4 }); await sleep(16); }
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: g.x + dx, y: g.y, button: 'middle', buttons: 0, clickCount: 1 });
      }
      await sleep(250);
    }
    assert.fail(`the world point ${x},${y} stays covered`);
  };
  const clickWorld = async (x, y) => { const p = await reveal(x, y); await press(p.x, p.y); };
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
  const listOpen = async (open) => { if (phone && await evalJs(`!document.getElementById('prepare-ops').hidden && document.querySelector('#prepare-ops .ops-body').hidden === ${open}`)) { await clickEl('#prepare-ops .ops-head'); await sleep(300); } };
  const t = { get phone() { return phone; }, evalJs, send, waitFor, clickEl, clickWorld };
  const draw = () => evalJs(`import('/tests/helpers/plan-v2.js').then((C) => {
    const st = window.__designController.state;
    for (const k of [...st.joints.keys()]) st.joints.delete(k);
    st.shapes.length = 0; st.constraints.length = 0;
    const rect = (n, x0, y0, x1, y1) => { [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].forEach(([x, y], i) => st.joints.set(n + 'j' + i, { x, y }));
      for (let i = 0; i < 4; i++) st.shapes.push({ id: n + 's' + i, type: 'line', joints: [n + 'j' + i, n + 'j' + ((i + 1) % 4)] }); };
    rect('A', 0, 0, 40, 40); rect('B', 60, 0, 100, 40); rect('C', 120, 0, 160, 40);
    st.joints.set('Lj0', { x: 0, y: 70 }); st.joints.set('Lj1', { x: 160, y: 70 }); st.shapes.push({ id: 'Ls0', type: 'line', joints: ['Lj0', 'Lj1'] });
    st.saveState('draw');
    C.V2_PLAN.use(st); C.V2_PLAN.setOrder([]); C.V2_PLAN.clear();
    return st.shapes.length; })`);
  const store = () => evalJs(`import('/apps/shaper/src/operations-store.js').then((m) => JSON.stringify(m.captureStore().operations))`);
  const ops = () => evalJs(`import('/apps/shaper/src/operations-store.js').then((m) => m.storeOps().map((o) => ({ id: o.id, type: o.type, n: o.geometry.length, settings: o.settings })))`);
  const hist = () => evalJs(`window.__designController.state.history.length`);
  const cardState = () => evalJs(`(() => { const c = document.querySelector('#prepare-panel .cut-card'); if (!c || c.hidden) return 'hidden';
    return !document.querySelector('#prepare-panel .cut-actions').hidden ? 'open' : document.querySelector('#prepare-panel .cut-rows').hidden && document.querySelector('#prepare-panel .cut-op-headrow').hidden ? 'type menu' : 'other'; })()`);
  const head = () => evalJs(`document.querySelector('#prepare-panel .cut-op-head').textContent`);
  const shapes = () => evalJs(`[...document.querySelectorAll('#prepare-panel .cut-geo-shape .cut-geo-name')].map((e) => e.textContent)`);
  const opsNow = () => evalJs(`import('/apps/shaper/src/operations-store.js').then((m) => m.storeOps().map((o) => ({ id: o.id, type: o.type, n: o.geometry.length })))`);
  const rows = () => evalJs(`[...document.querySelectorAll('#prepare-ops .ops-row')].map((r) => ({ id: r.dataset.id, lit: r.classList.contains('is-selected') }))`);
  const drawn = () => evalJs(`document.querySelectorAll('#prepare-cut-group > g').length`);
  // TASK 1130: the card has no shape chip rows (a shape is added / removed by tapping it): the open operation's own record (its geometry refs) and the card's title say it
  const shapesInCard = () => evalJs(`(() => { const op = window.__prepareView.activeOp(); const h = document.querySelector('#prepare-panel .cut-op-head'); return [op ? op.geometry.length : -1, h ? /1 (?:shape|region)/.test(h.textContent) : false]; })()`);
  const pickType = async (id) => { await typeLive(t, id); await sleep(200); };

  const phase = async (label) => {
    const D = phone ? 'phone' : 'desktop';
    await openMode('design');
    await waitFor('!!(window.__designController && window.__designController.state)', 'design controller ready');
    assert.strictEqual(await draw(), 13, label + ': drawn');
    await frameDesignLive(evalJs); await openMode('prepare');
    await listOpen(false);
    // the model tapped, then a new operation: its card holds that shape (each type), its paths derive
    for (const [type, at] of [['roughing', [120, 20]], ['interior', [120, 20]], ['pocket', [0, 20]]]) { // TASK 1153: an Inside, not a Contour (refused on a drawn shape)
      await clickWorld(at[0], at[1]);
      await pickType(type);
      assert.deepStrictEqual(await shapesInCard(), [1, true], `${label}: a new ${type} opens with the tapped shape (its record holds 1 shape; the card title says 1 shape)`);
      assert.ok(await drawn() >= 1, `${label}: its paths derive`);
      await okLive(t);
      if (phone) await listOpen(false);
    }
    // the bit is on each row's second line (no heading rows): nothing clipped at this width
    assert.deepStrictEqual(await evalJs(`[...document.querySelectorAll('#prepare-ops .ops-sub')].filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent)`), [], label + ': no second line is clipped');
    const all = await opsNow();
    assert.deepStrictEqual(all.map((o) => o.n), [1, 1, 1], label + ': three operations of one shape each');
    const r1 = all.find((o) => o.type === 'roughing').id, r2 = all.find((o) => o.type === 'interior').id; // Roughing + Inside (TASK 1153: was a Contour), both on C
    await listOpen(true);
    await clickEl(`#prepare-ops .ops-row[data-id="${r2}"] .ops-pick`);
    assert.deepStrictEqual([(await rows()).filter((r) => r.lit).map((r) => r.id), await drawn()], [[r2], 1], label + ': a tapped row: only it lit, the canvas draws its paths only');
    await shot(`${D}-after-row-tap.png`, '#prepare-ops', 2);
    await listOpen(false); await clickWorld(120, 20); await listOpen(true);
    assert.deepStrictEqual([(await rows()).filter((r) => r.lit).map((r) => r.id), await drawn()], [[], 2], label + ': the shape tapped: NO row lit, the canvas draws both operations');
    await shot(`${D}-after-shape-tap.png`, '#prepare-ops', 2);
    await clickEl(`#prepare-ops .ops-row[data-id="${r1}"] .ops-pick`);
    assert.deepStrictEqual([(await rows()).filter((r) => r.lit).map((r) => r.id), await drawn()], [[r1], 1], label + ': the other row: only it');
    // Suppress (the row's menu: right click / long press open it: list-menu-1106-live): the row greys and says so, nothing of it is drawn; Unsuppress brings it back
    await rowMenuActionLive(t, r1, 'ops-suppress');
    assert.deepStrictEqual(await evalJs(`(() => { const r = document.querySelector('#prepare-ops .ops-row[data-id="${r1}"]'); return [r.classList.contains('is-suppressed'), /suppressed/.test(r.querySelector('.ops-sub').textContent)]; })()`), [true, true], label + ': the suppressed row is greyed and says suppressed');
    await shot(`${D}-suppressed-row.png`, '#prepare-ops', 2);
    await rowMenuActionLive(t, r1, 'ops-suppress');
    assert.strictEqual(await evalJs(`document.querySelector('#prepare-ops .ops-row[data-id="${r1}"]').classList.contains('is-suppressed')`), false, label + ': Unsuppress brings it back');
  };


  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 8000);
  await waitFor(`!!document.querySelector('.sk-header-tab[data-tab="design"]')`, 'shaper app ready');
  await resetBufferLive(cdp);
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 8000);
  await waitFor(`!!document.querySelector('.sk-header-tab[data-tab="design"]')`, 'shaper app ready');
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => { m.default.set('DOC_UNIT', 'mm'); })`);
  await phase('desktop');

  phone = true;
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'portraitPrimary', angle: 0 } });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await resetBufferLive(cdp);
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 8000);
  await waitFor(`!!document.querySelector('.sk-sidebar-chevron')`, 'shaper app ready (phone)');
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => { m.default.set('DOC_UNIT', 'mm'); })`);
  await phase('phone');
  const side = await evalJs(`({ doc: document.documentElement.scrollWidth, vw: innerWidth })`);
  assert.ok(side.doc <= side.vw, 'phone: no sideways scroll ' + JSON.stringify(side));
  await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  console.log('op-row-pick-1132-live: ok');
} finally { await close(); }
