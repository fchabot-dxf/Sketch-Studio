// tests/pick-rule-1163-live.test.js — TASK 1163 in the real Shaper, desktop 1280 x 800 (real mouse) and phone 390 x 844 (real touch): a plate 120 x 80 with two square
// holes; in Prepare:
//  1. a tap ON THE PLATE'S LINE picks the vector: the selection is the plate's loop with pick 'outline', ONE path with ONE subpath lit, no area fill;
//  2. the Outside button + OK: one row, "1 shape";
//  3. a tap INSIDE the plate picks the area: the area's quiet fill (one path: the outline + its 2 holes) and its loops lit (outline + holes);
//  4. the Outside button + OK: TWO more rows, the Outside "1 shape" and an Inside of its holes "2 shapes"; tapping the Inside row lights its two hole outlines only;
//  5. a tap inside + Pocket + OK: one row "1 region"; its row tapped: its outline lit (task 1162) and the area's quiet fill (its islands left out).
// Screenshots to .evidence/1163/ (the canvas, cropped to the plate).
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { frameDesignLive } from './helpers/frame-design.js'; // TASK 1172: Design framed on the drawing before Toolpath follows it
import { pickOpenLive } from './bits-1111.js';

const EVIDENCE_DIR = path.resolve('.evidence/1163');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const cdp = await launchBrowser({ tag: '1163', width: 1280, height: 800 });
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
    rect('P', 0, 0, 120, 80); rect('H', 20, 25, 50, 55); rect('K', 70, 25, 100, 55);
    return true;
  })()`);
  // a world point of the Prepare canvas on screen; asserted on the canvas (no panel over it)
  const screenOf = async (wx, wy) => {
    const p = await evalJs(`(() => { const svg = document.getElementById('prepare-canvas'); const q = svg.createSVGPoint(); q.x = ${wx}; q.y = ${wy}; const r = q.matrixTransform(svg.getScreenCTM());
      const x = Math.round(r.x), y = Math.round(r.y), hit = document.elementFromPoint(x, y); return { x, y, onCanvas: !!hit && !!hit.closest('#prepare-canvas') }; })()`);
    assert.ok(p.onCanvas, `world ${wx},${wy} is on the canvas, not under a panel: ${JSON.stringify(p)}`);
    return p;
  };
  const tapWorld = async (wx, wy) => { const p = await screenOf(wx, wy); await press(p.x, p.y); };
  const looks = () => evalJs(`(() => { const sub = (sel) => [...document.querySelectorAll(sel + ' path')].map((p) => (p.getAttribute('d').match(/M/g) || []).length);
    return { lit: sub('#prepare-select-group'), area: sub('#prepare-area-group'), sel: [...window.__prepareView.selection.values()].map((t) => [t.kind, t.pick || null]) }; })()`);
  const rows = () => evalJs(`[...document.querySelectorAll('#prepare-ops .ops-row')].map((r) => ({ id: r.dataset.id, sub: r.querySelector('.ops-sub').textContent }))`);
  const shot = async (name) => { // the canvas around the plate, at a legible size
    const a = await evalJs(`(() => { const svg = document.getElementById('prepare-canvas'); const m = svg.getScreenCTM(); const pt = (x, y) => { const q = svg.createSVGPoint(); q.x = x; q.y = y; return q.matrixTransform(m); };
      const a = pt(-15, -15), b = pt(135, 95); return { x: Math.max(0, Math.min(a.x, b.x)), y: Math.max(0, Math.min(a.y, b.y)), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) }; })()`);
    const { data } = await send('Page.captureScreenshot', { format: 'png', clip: { x: a.x, y: a.y, width: a.w, height: a.h, scale: phone ? 1.5 : 1.2 } });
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
  const tapRow = async (id) => { await clickEl(`#prepare-ops .ops-row[data-id="${id}"] .ops-pick`); await sleep(300); };

  const phase = async (D) => {
    await openMode('design');
    await waitFor('!!(window.__designController && window.__designController.state)', 'design controller ready');
    await draw();
    await frameDesignLive(evalJs); await openMode('prepare');
    await waitFor('!!window.__prepareView', D + ': Prepare mounted');
    await sleep(400);
    await closeList();
    // 1. the plate's line
    await tapWorld(60, 80);
    let l = await looks();
    console.log(D + ' line tapped: ' + JSON.stringify(l));
    assert.deepStrictEqual(l.sel, [['loop', 'outline']], D + ': a tap on the line picks the vector (pick outline)');
    assert.deepStrictEqual([l.lit, l.area], [[1], []], D + ': the vector lights ONE loop (one subpath), no area fill');
    await shot(`${D}-1-line-picked.png`);
    // 2. Outside + OK: one row, "1 shape"
    await pressType('exterior'); await okCard();
    await openList(D);
    let r = await rows();
    console.log(D + ' rows after the vector Outside: ' + JSON.stringify(r));
    assert.strictEqual(r.length, 1, D + ': one row'); assert.ok(/1 shape/.test(r[0].sub), D + ': the row says 1 shape: ' + r[0].sub);
    await closeList();
    // 3. inside the plate
    await tapWorld(10, 10);
    l = await looks();
    console.log(D + ' inside tapped: ' + JSON.stringify(l));
    assert.deepStrictEqual(l.sel, [['loop', null]], D + ': a tap inside picks the area (no pick)');
    assert.deepStrictEqual([l.lit, l.area], [[3], [3]], D + ': the area: its loops lit (outline + 2 holes) and its quiet fill (one path: outline + 2 holes)');
    await shot(`${D}-2-area-picked.png`);
    // 4. Outside + OK: two more rows
    await pressType('exterior'); await okCard();
    await openList(D);
    r = await rows();
    console.log(D + ' rows after the area Outside: ' + JSON.stringify(r));
    assert.strictEqual(r.length, 3, D + ': two more rows (the Outside and its holes\' Inside)');
    const ins = r.find((x) => /2 shapes/.test(x.sub));
    assert.ok(ins && /Inside/.test(await evalJs(`document.querySelector('#prepare-ops .ops-row[data-id="${ins.id}"] .ops-name').textContent`)), D + ': an Inside row of 2 shapes');
    assert.strictEqual(r.filter((x) => /1 shape\b/.test(x.sub)).length, 2, D + ': two Outside rows of 1 shape');
    await tapRow(ins.id);
    l = await looks();
    console.log(D + ' the Inside row tapped: ' + JSON.stringify(l));
    assert.deepStrictEqual([l.lit, l.area], [[1, 1], []], D + ': the Inside row lights its two hole outlines only (no area)');
    await shot(`${D}-3-inside-row.png`);
    await closeList();
    // 5. Pocket on the area: one row, "1 region"
    await tapWorld(10, 10);
    await pressType('pocket'); await okCard();
    await openList(D);
    r = await rows();
    const pk = r.find((x) => /1 region/.test(x.sub));
    assert.ok(pk && r.length === 4, D + ': the area Pocket is one row, "1 region": ' + JSON.stringify(r));
    await tapRow(pk.id);
    l = await looks();
    console.log(D + ' the Pocket row tapped: ' + JSON.stringify(l));
    assert.deepStrictEqual([l.lit, l.area], [[1], [3]], D + ': the area Pocket: its outline lit, the area\'s quiet fill (islands left out)');
    await shot(`${D}-4-pocket-row.png`);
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
  console.log('pick-rule-1163-live: ok');
} catch (e) {
  console.log('FAIL', e.stack);
  process.exitCode = 1;
} finally {
  await close();
}
