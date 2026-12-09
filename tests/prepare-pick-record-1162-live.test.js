// tests/prepare-pick-record-1162-live.test.js — TASK 1162 in the real Shaper, desktop 1280 x 800 (real mouse) and phone 390 x 844 (real touch):
// three designs, each an outer rectangle with a middle rectangle inside it and a circle inside that; a Stock, an Outside and a Pocket each hold ONLY the outer
// rectangle's `loop:` key. With that operation's card open (Edit from its row's menu) exactly ONE loop carries the picked look (#prepare-select-group: one
// path, one subpath, its bbox the outer rectangle's), never the derived face's holes. Screenshots to .evidence/1162/.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { CARD_TYPE_JS } from './helpers/card-type.js';

const EVIDENCE_DIR = path.resolve('.evidence/1162');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const cdp = await launchBrowser({ tag: '1162', width: 1280, height: 800 });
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
  const rowMenu = async (rowSelector, item) => {
    const p = await boxOf(rowSelector + ' .ops-name');
    assert.ok(p && p.onTop, `${rowSelector} on screen: ${JSON.stringify(p)}`);
    if (phone) await finger.longPress({ x: p.x, y: p.y }, { holdMs: 650 });
    else { await mouse('mouseMoved', p.x, p.y); await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'right', buttons: 2, clickCount: 1 }); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'right', buttons: 0, clickCount: 1 }); }
    await waitFor(`!!document.querySelector('.sk-context-menu [data-id="${item}"]')`, `the row menu's ${item}`);
    await clickEl(`.sk-context-menu [data-id="${item}"]`);
  };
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
  const draw = () => evalJs(`Promise.all([import('/packages/core/loop-finder.js'), import('/tests/helpers/plan-v2.js')]).then(([L, C]) => {
    const st = window.__designController.state;
    for (const k of [...st.joints.keys()]) st.joints.delete(k);
    st.shapes.length = 0; st.constraints.length = 0;
    const rect = (name, x0, y0, x1, y1) => { [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].forEach(([x, y], i) => st.joints.set(name + 'j' + i, { x, y }));
      for (let i = 0; i < 4; i++) st.shapes.push({ id: name + 's' + i, type: 'line', joints: [name + 'j' + i, name + 'j' + ((i + 1) % 4)] }); };
    ['A', 'B', 'C'].forEach((n, i) => { const x = i * 130; rect(n + 'o', x, 0, x + 110, 80); rect(n + 'm', x + 10, 10, x + 100, 70); st.joints.set(n + 'c', { x: x + 55, y: 40 }); st.shapes.push({ id: n + 'k', type: 'circle', joints: [n + 'c'], radius: 12 }); });
    const loops = L.findLoops(st), key = (sid) => 'loop:' + loops.find((l) => l.edges.includes(sid)).id;
    const rec = (cutType, cutDepth, toolDia) => ({ cutType, cutDepth, cutOffset: 0, toolDia, cutterShape: 'endmill', cutterAngle: 90 });
    C.V2_PLAN.clear();
    C.V2_PLAN.set(key('Aos0'), rec('stock', 19.05, 0));
    C.V2_PLAN.set(key('Bos0'), rec('exterior', 6.35, 6.35));
    C.V2_PLAN.set(key('Cos0'), rec('pocket', 6.35, 6.35));
    C.V2_PLAN.set(key('Bms0'), rec('pocket', 3.175, 3.175)); // the Outside's inner loop is owned by a Pocket (the owner's screenshot)
    return [...C.V2_PLAN.keys()];
  })`);
  const phase = async (D) => {
    await openMode('design');
    await waitFor('!!(window.__designController && window.__designController.state)', 'design controller ready');
    const keys = await draw();
    await openMode('prepare');
    await waitFor(`document.querySelectorAll('#prepare-ops .ops-row').length === 4`, D + ': 4 operations listed');
    if (phone) { await clickEl('#prepare-ops .ops-head'); await waitFor(`!document.querySelector('#prepare-ops .ops-body').hidden`, D + ': the list opens'); }
    const rowIds = await evalJs(`[...document.querySelectorAll('#prepare-ops .ops-row')].map((r) => r.dataset.id)`);
    assert.strictEqual(rowIds.length, 4);
    const lit = () => evalJs(`[...document.querySelectorAll('#prepare-select-group path')].map((p) => [(p.getAttribute('d').match(/M/g) || []).length, Math.round(p.getBBox().width), Math.round(p.getBBox().height)])`);
    // no card: a tapped list row lights its record's loops only (an Outside whose inner loop a Pocket owns: ONE loop)
    for (const id of rowIds) {
      await clickEl(`#prepare-ops .ops-row[data-id="${id}"] .ops-pick`); await sleep(300);
      const l = await lit();
      console.log(D + ' row tapped: ' + JSON.stringify(l));
      assert.strictEqual(l.length, 1, `${D}: a tapped row lights one path`);
      assert.strictEqual(l[0][0], 1, `${D}: a tapped row lights ONE loop (one subpath)`);
    }
    for (let i = 0; i < 4; i++) {
      await rowMenu(`#prepare-ops .ops-row[data-id="${rowIds[i]}"]`, 'ops-edit');
      await waitFor(`!document.querySelector('#prepare-panel .cut-actions').hidden`, D + ': the card opens');
      await sleep(300);
      const got = await evalJs(`(() => ({ card: ${CARD_TYPE_JS}, title: document.querySelector('.cut-op-title').textContent, paths: [...document.querySelectorAll('#prepare-select-group path')].map((p) => { const b = p.getBBox(); return [(p.getAttribute('d').match(/M/g) || []).length, [b.x, b.y, b.width, b.height].map((v) => Math.round(v))]; }), sel: [...window.__prepareView.selection.keys()] }))()`);
      console.log(D + ' card: ' + JSON.stringify(got));
      assert.ok(/1 region/.test(got.title), `${D}: the card says 1 region (TASK 1163: an area, the record's one key: a saved plan's): ${got.title}`);
      assert.strictEqual(got.sel.length, 1, `${D}: ${got.card}: one key in the record`);
      assert.strictEqual(got.paths.length, 1, `${D}: ${got.card}: one picked path`);
      assert.strictEqual(got.paths[0][0], 1, `${D}: ${got.card}: exactly one loop (one subpath) carries the picked look`);
      assert.ok(Math.abs(got.paths[0][1][2] - 110) <= 1 || Math.abs(got.paths[0][1][2] - 90) <= 1, `${D}: ${got.card}: the lit loop is a rectangle in the record (110 or 90 wide), got ${got.paths[0][1]}`);
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(EVIDENCE_DIR, `${D}-${got.card.toLowerCase()}-open.png`), Buffer.from(data, 'base64'));
      await clickEl('.cut-cancel'); // Cancel
      await waitFor(`document.querySelector('#prepare-panel .cut-card').hidden || document.querySelector('#prepare-panel .cut-actions').hidden`, D + ': the card closes');
      await sleep(200);
    }
    return keys;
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
  console.log('prepare-pick-record-1162-live: ok');
} catch (e) {
  console.log('FAIL', e.stack);
  process.exitCode = 1;
} finally {
  await close();
}
