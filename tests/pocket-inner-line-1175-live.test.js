// tests/pocket-inner-line-1175-live.test.js — TASK 1175 (owner ruling 2026-12-11) in the real Shaper, desktop 1280 x 800 (real mouse) and phone 390 x 844 (real touch):
// a plate 120 x 80 with a rect inside it; in Prepare, with nothing selected, the Pocket button opens an EMPTY Pocket; then:
//  1. a tap ON THE PLATE'S LINE: its vector goes in: the card's title says "1 shape", ONE loop lit;
//  2. a tap ON THE INNER RECT'S LINE: taken as not selected (cut-plan.js pickRefOf, CUT_TYPES `outlineClears`): the card still says "1 shape", still ONE loop lit
//     (the inner line not lit), no notice;
//  3. OK: one row, "1 shape".
// Screenshots to .evidence/1175/ (the canvas, cropped to the plate).
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { frameDesignLive } from './helpers/frame-design.js'; // TASK 1172: Design framed on the drawing before Toolpath follows it
import { pickOpenLive } from './bits-1111.js';

const EVIDENCE_DIR = path.resolve('.evidence/1175');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const cdp = await launchBrowser({ tag: '1175', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { port, send, evalJs, waitFor, navigate, close } = cdp;
let phone = false;
const finger = touchGestures(send, { id: 0 });
const mouse = (type, x, y, buttons = 0) => send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
try {
  const press = async (x, y) => {
    if (phone) await finger.tap({ x, y }, 40);
    else { await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, 1); await sleep(40); await mouse('mouseReleased', x, y); }
    await sleep(250);
  };
  const boxOf = (sel) => evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const hit = document.elementFromPoint(x, y); return { x, y, onTop: !!hit && (hit === e || e.contains(hit)) }; })()`);
  const clickEl = async (sel) => { const p = await boxOf(sel); assert.ok(p && p.onTop, `${sel} is on screen and not covered: ${JSON.stringify(p)}`); await press(p.x, p.y); };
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
  const draw = () => evalJs(`(() => {
    const st = window.__designController.state;
    for (const k of [...st.joints.keys()]) st.joints.delete(k);
    st.shapes.length = 0; st.constraints.length = 0;
    const rect = (name, x0, y0, x1, y1) => { [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].forEach(([x, y], i) => st.joints.set(name + 'j' + i, { x, y }));
      for (let i = 0; i < 4; i++) st.shapes.push({ id: name + 's' + i, type: 'line', joints: [name + 'j' + i, name + 'j' + ((i + 1) % 4)] }); };
    rect('P', 0, 0, 120, 80); rect('H', 40, 25, 80, 55);
    return true;
  })()`);
  // a world point of the Prepare canvas on screen; asserted on the canvas (no panel over it)
  const screenOf = async (wx, wy) => {
    const p = await evalJs(`(() => { const svg = document.getElementById('prepare-canvas'); const q = svg.createSVGPoint(); q.x = ${wx}; q.y = ${wy}; const r = q.matrixTransform(svg.getScreenCTM());
      const x = Math.round(r.x), y = Math.round(r.y), hit = document.elementFromPoint(x, y); return { x, y, onCanvas: !!hit && !!hit.closest('#prepare-canvas'), hit: hit ? hit.tagName + '#' + hit.id + '.' + hit.className : null }; })()`);
    assert.ok(p.onCanvas, `world ${wx},${wy} is on the canvas, not under a panel: ${JSON.stringify(p)}`);
    return p;
  };
  const tapWorld = async (wx, wy) => { const p = await screenOf(wx, wy); await press(p.x, p.y); };
  const looks = () => evalJs(`(() => { const sub = (sel) => [...document.querySelectorAll(sel + ' path')].map((p) => (p.getAttribute('d').match(/M/g) || []).length);
    const op = window.__prepareView.activeOp();
    return { lit: sub('#prepare-select-group'), title: (document.querySelector('.cut-op-title') || {}).textContent || null, notice: (document.getElementById('prepare-notice') || {}).textContent || '',
      members: op ? op.geometry.map((r) => [r.key, r.pick || null]) : null }; })()`);
  const rows = () => evalJs(`[...document.querySelectorAll('#prepare-ops .ops-row')].map((r) => ({ id: r.dataset.id, sub: r.querySelector('.ops-sub').textContent }))`);
  const shot = async (name) => { // the canvas around the plate, at a legible size
    const a = await evalJs(`(() => { const svg = document.getElementById('prepare-canvas'); const m = svg.getScreenCTM(); const pt = (x, y) => { const q = svg.createSVGPoint(); q.x = x; q.y = y; return q.matrixTransform(m); };
      const a = pt(-15, -15), b = pt(135, 95); return { x: Math.max(0, Math.min(a.x, b.x)), y: Math.max(0, Math.min(a.y, b.y)), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) }; })()`);
    const { data } = await send('Page.captureScreenshot', { format: 'png', clip: { x: a.x, y: a.y, width: a.w, height: a.h, scale: phone ? 1.5 : 1.2 } });
    fs.writeFileSync(path.join(EVIDENCE_DIR, name), Buffer.from(data, 'base64'));
  };
  const shotCard = async (name) => { // the open card's title, at a legible size
    const r = await evalJs(`(() => { const e = document.querySelector('.cut-op-headrow') || document.querySelector('.cut-op-title'); const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; })()`);
    const { data } = await send('Page.captureScreenshot', { format: 'png', clip: { x: Math.max(0, r.x - 8), y: Math.max(0, r.y - 8), width: r.w + 16, height: r.h + 16, scale: 2 } });
    fs.writeFileSync(path.join(EVIDENCE_DIR, name), Buffer.from(data, 'base64'));
  };
  const pressType = async (id) => { // the type's bar button, or (not in the bar: a phone) its row in the Operations dropdown
    if (await evalJs(`!document.getElementById('op-type-${id}').hidden`)) await clickEl(`#op-type-${id}`);
    else { await clickEl('#prepare-ribbon .sk-ribbon-group[data-section="operations"] button.sk-ribbon-group-label'); await clickEl(`.sk-ribbon-sect-menu.show .sk-ribbon-sect-item[data-id="op-type-${id}"]`); }
    await waitFor(`!!window.__prepareView.activeOp()`, `the ${id} operation opens`);
    await pickOpenLive({ evalJs }); // TASK 1111: its bit
    await sleep(200);
  };
  const okCard = async () => { await clickEl('.cut-ok'); await waitFor('!window.__prepareView.activeOp()', 'OK closes the card'); await sleep(300); };
  const openList = async (D) => { if (phone && await evalJs(`document.querySelector('#prepare-ops .ops-body').hidden`)) { await clickEl('#prepare-ops .ops-head'); await waitFor(`!document.querySelector('#prepare-ops .ops-body').hidden`, D + ': the list opens'); } };
  const closeList = async () => { if (phone && !await evalJs(`document.querySelector('#prepare-ops .ops-body').hidden`)) { await clickEl('#prepare-ops .ops-head'); await sleep(300); } };

  const phase = async (D) => {
    await openMode('design');
    await waitFor('!!(window.__designController && window.__designController.state)', 'design controller ready');
    await draw();
    await frameDesignLive(evalJs); await openMode('prepare');
    await waitFor('!!window.__prepareView', D + ': Prepare mounted');
    await sleep(400);
    await closeList();
    // an EMPTY Pocket (nothing selected)
    await pressType('pocket');
    let l = await looks();
    assert.deepStrictEqual(l.members, [], D + ': the Pocket opens empty: ' + JSON.stringify(l));
    // 1. the plate's line
    await tapWorld(60, 80);
    l = await looks();
    console.log(D + ' outer line tapped: ' + JSON.stringify(l));
    assert.ok(l.members.length === 1 && /^loop:/.test(l.members[0][0]) && l.members[0][1] === 'outline', D + ': the plate\'s vector went in');
    assert.ok(/\b1 shape\b/.test(l.title), D + ': the card says 1 shape: ' + l.title);
    assert.deepStrictEqual(l.lit, [1], D + ': ONE loop lit');
    const outerKey = l.members[0][0], noticeBefore = l.notice;
    // 2. the inner rect's line: as if not selected
    await tapWorld(60, 55); // its top line (on a phone the open card covers the lower part of the canvas)
    l = await looks();
    console.log(D + ' inner line tapped: ' + JSON.stringify(l));
    await shot(`${D}-1-inner-line-tapped.png`);
    await shotCard(`${D}-2-card-title.png`);
    assert.deepStrictEqual(l.members, [[outerKey, 'outline']], D + ': the inner line is NOT added to the Pocket');
    assert.ok(/\b1 shape\b/.test(l.title), D + ': the card still says 1 shape: ' + l.title);
    assert.deepStrictEqual(l.lit, [1], D + ': still ONE loop lit (the inner line not lit)');
    assert.strictEqual(l.notice, noticeBefore, D + ': no notice');
    // 3. OK: one row, "1 shape"
    await okCard();
    await openList(D);
    const r = await rows();
    console.log(D + ' rows after OK: ' + JSON.stringify(r));
    assert.strictEqual(r.length, 1, D + ': one row'); assert.ok(/\b1 shape\b/.test(r[0].sub), D + ': the row says 1 shape: ' + r[0].sub);
    await closeList();
  };
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 8000);
  await waitFor(`!!document.querySelector('.sk-header-tab[data-tab="design"]')`, 'shaper app ready');
  await phase('desktop');
  phone = true;
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'portraitPrimary', angle: 0 } });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await resetBufferLive(cdp);
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 8000);
  await waitFor(`!!document.querySelector('.sk-sidebar-chevron')`, 'shaper app ready (phone)');
  await phase('phone');
  await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  console.log('pocket-inner-line-1175-live: ok');
} catch (e) {
  console.log('FAIL', e.stack);
  process.exitCode = 1;
} finally {
  await close();
}
