// tests/all-tabs-1107-live.test.js — TASK 1107 (owner 2026-12-03: "And dont other ops could use tabs too?" -> "Ok"): EVERY operation card in Shaper's Prepare is organised
// in the tabs that only Roughing and Contour had (apps/shaper/src/cut-panel.js CARD_TABS: Tool / Geometry / Heights / Passes, as Fusion CAM's dialogs). In the real page,
// desktop 1280 x 800 (mouse), phone 390 x 844 and the phone turned 844 x 390 (real touch: tests/helpers/touch-gestures.js), each phase from a cleared buffer
// (resetBufferLive), a drawing of three rectangles and an open line; for a Pocket, an Inside, an Outside and an On line operation (the operations toolbar's button on the
// selected shape, its bit picked):
//  1. the card shows the tab bar, with the tabs that type has rows on (Pocket: tool, geometry, heights, passes; Inside / Outside / On line: tool, geometry, heights);
//  2. each tab, pressed (a real press), shows exactly its rows (this file's own map of the rows, in the card's order) and no row of another tab;
//  3. rows changed (the Offset's + pressed (Geometry); on the Pocket, Spiral picked in Clearing (Passes)): TASK 1119 (owner 2026-12-04: "forget the dot. Remove it"):
//     no tab has a dot, before or after (OK lights instead: tests/ok-lit-1119-node.test.js, tests/ok-lit-1119-live.test.js);
//  4. OK / Cancel / Preview reachable: each one's centre on screen with nothing over it;
//  5. the card no taller than before: its height now <= the height the same card had with every row in one panel (its rows' heights measured tab by tab, their gaps,
//     less the tab bar and its gap), and (a PHASE=after run after a PHASE=before run) <= the before run's measured card.
// Screenshots (.evidence/1107/): <phase>-<device>-pocket-card.png (the open Pocket's card, 2x; the phone's is the owner's view); measurements <phase>-<device>-cards.json.
// PHASE env: before / after (default after).
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { okLive } from './helpers/prepare-open-live.js';
import { pickOpenLive } from './bits-1111.js'; // TASK 1111: a new operation picks a bit

const PHASE = process.env.PHASE || 'after';
const EVID = path.resolve('.evidence/1107');
fs.mkdirSync(EVID, { recursive: true });
// the expected tabs of each card and their rows, in the card's order (the test's own map: the advisor's placement, task 1107)
const HOLD = ['holdPart', 'tabCount', 'tabWidth', 'holdThickness'];
const EXPECT = {
  pocket: { name: 'Pocket', at: [60, 10], tabs: { tool: ['bit'], geometry: ['cutOffset'], heights: ['cutDepth'], passes: ['clearing', 'stepover', 'loop'] } }, // TASK 1153 (e): no Finish allowance or Raster angle row on a Pocket
  interior: { name: 'Inside', at: [60, 90], tabs: { tool: ['bit'], geometry: [...HOLD, 'cutOffset'], heights: ['cutDepth'] } },
  exterior: { name: 'Outside', at: [190, 0], tabs: { tool: ['bit'], geometry: [...HOLD, 'cutOffset'], heights: ['cutDepth'] } },
  online: { name: 'On line', at: [190, 90], tabs: { tool: ['bit'], geometry: [...HOLD], heights: ['cutDepth'] } }, // TASK 1153 (a): no Offset row on an On line
};

const cdp = await launchBrowser({ tag: '1107-all-tabs', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { port, send, ws, evalJs, waitFor, waitForApp, navigate, close } = cdp;
const problems = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') problems.push('exception: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 400));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + JSON.stringify(m.params.args.map((a) => a.value ?? a.description)).slice(0, 400));
});

try {
  let touch = false;
  const finger = touchGestures(send, { id: 0 });
  const mouse = (type, x, y, buttons = 0) => send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
  const press = async (x, y) => {
    if (touch) await finger.tap({ x, y }, 40);
    else { await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, 1); await sleep(40); await mouse('mouseReleased', x, y); }
    await sleep(250);
  };
  const shot = async (name, sel, scale = 2) => { // a crop of the element at twice its size (legible)
    const clip = await evalJs(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); const x = Math.max(0, r.left - 4), y = Math.max(0, r.top - 4);
      return { x, y, width: Math.min(innerWidth, r.right + 4) - x, height: Math.min(innerHeight, r.bottom + 4) - y, scale: ${scale} }; })()`);
    const { data } = await send('Page.captureScreenshot', { format: 'png', clip });
    fs.writeFileSync(path.join(EVID, name), Buffer.from(data, 'base64'));
    console.log('screenshot ' + path.join(EVID, name));
  };
  const boxOf = (sel) => evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e || !e.getClientRects().length) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const hit = document.elementFromPoint(x, y);
    return { x, y, inView: x >= 0 && y >= 0 && x < innerWidth && y < innerHeight, onTop: !!hit && (hit === e || e.contains(hit)), hit: hit ? hit.tagName + '.' + hit.className : null }; })()`);
  const clickEl = async (sel) => { const p = await boxOf(sel); assert.ok(p && p.onTop, `${sel} is on screen and not covered: ${JSON.stringify(p)}`); await press(p.x, p.y); return p; };
  const t = { evalJs, waitFor, clickEl };
  const activeStage = () => evalJs(`(() => { const e = document.querySelector('.sk-sidebar-stage.active') || document.querySelector('.sk-header-tab.active'); return e ? e.dataset.tab : null; })()`);
  const openMode = async (mode) => {
    for (let i = 0; i < 5 && await activeStage() !== mode; i++) {
      if (!await evalJs(`(() => { const h = document.querySelector('.sk-header-tab[data-tab="${mode}"]'); return !!h && h.getClientRects().length > 0; })()`)) { // no header tab (a phone): the drawer's stage
        if (!await evalJs(`document.querySelector('.sk-sidebar').classList.contains('open')`)) await clickEl('.sk-sidebar-chevron');
        await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'the drawer opens'); await sleep(300);
        await clickEl(`.sk-sidebar-stage[data-tab="${mode}"]`);
      } else await clickEl(`.sk-header-tab[data-tab="${mode}"]`);
      await sleep(400);
    }
    assert.strictEqual(await activeStage(), mode, 'the ' + mode + ' stage opens');
  };
  const load = async () => {
    await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000);
    await waitForApp('design-canvas');
    await waitFor(`!!document.querySelector('.sk-header-tab[data-tab="design"], .sk-sidebar-chevron')`, 'shaper app ready');
    await waitFor('!!(window.__designController && window.__designController.state)', 'design controller ready');
    await evalJs(`import('/packages/core/settings-manager.js').then((m) => { m.default.set('DOC_UNIT', 'mm'); m.default.set('LENGTH_PRECISION', null); })`);
  };
  // three rectangles (Pocket, Inside, Outside) and an open line (On line)
  const draw = () => evalJs(`(() => {
    const st = window.__designController.state;
    for (const k of [...st.joints.keys()]) st.joints.delete(k);
    st.shapes.length = 0; st.constraints.length = 0;
    const poly = (name, pts, closed = true) => { pts.forEach(([x, y], i) => st.joints.set(name + 'j' + i, { x, y })); for (let i = 0; i < (closed ? pts.length : pts.length - 1); i++) st.shapes.push({ id: name + 's' + i, type: 'line', joints: [name + 'j' + i, name + 'j' + ((i + 1) % pts.length)] }); };
    poly('P', [[0, 0], [120, 0], [120, 70], [0, 70]]);
    poly('I', [[0, 90], [120, 90], [120, 150], [0, 150]]);
    poly('O', [[140, 0], [240, 0], [240, 70], [140, 70]]);
    poly('N', [[140, 90], [240, 90], [240, 150]], false);
    st.saveState('draw');
    return st.shapes.length; })()`);
  // the shape at world (x, y) selected by a real press on it (the view centred on it; on a phone left of the card's column)
  const selectAt = async (D, [x, y]) => {
    const w = 160;
    await evalJs(`window.__prepareView.setView({ x: ${x} + ${touch ? 0.22 : 0} * ${w}, y: ${y}, w: ${w} })`);
    await sleep(200);
    const p = await evalJs(`(() => { const svg = document.getElementById('prepare-canvas'); const pt = svg.createSVGPoint(); pt.x = ${x}; pt.y = ${y};
      const s = pt.matrixTransform(svg.getScreenCTM()), x = Math.round(s.x), y = Math.round(s.y), hit = document.elementFromPoint(x, y);
      return { x, y, onCanvas: !!hit && svg.contains(hit), hit: hit ? hit.tagName + '.' + hit.className.baseVal ?? hit.className : null }; })()`);
    assert.ok(p.onCanvas, `${D}: the shape at ${x}, ${y} is on the canvas, nothing over it: ${JSON.stringify(p)}`);
    await press(p.x, p.y);
    await waitFor(`window.__prepareView.selectedTargets().length === 1`, `${D}: the shape at ${x}, ${y} selected`);
  };
  const pressType = async (id) => { // the operations toolbar's button, or (not in the bar: a phone) its row in the Operations dropdown
    if (await evalJs(`!document.getElementById('op-type-${id}').hidden && !!document.getElementById('op-type-${id}').getClientRects().length`)) await clickEl(`#op-type-${id}`);
    else {
      await clickEl('#prepare-ribbon .sk-ribbon-group[data-section="operations"] button.sk-ribbon-group-label');
      await clickEl(`.sk-ribbon-sect-menu.show .sk-ribbon-sect-item[data-id="op-type-${id}"]`);
    }
    await waitFor(`!document.querySelector('#prepare-panel .cut-actions').hidden && !!window.__prepareView.activeOp() && window.__prepareView.activeOp().type === ${JSON.stringify(id)}`, `the toolbar's ${id}: a new operation, open`, 60000);
    await pickOpenLive({ evalJs }); // TASK 1111: its bit
    await sleep(300);
  };
  // the card now: its tab bar, the offered tabs (the active one), the tab dots in the card (TASK 1119: none), the rows shown (in the card's order), its parts' heights
  const cardNow = () => evalJs(`(() => { const c = document.querySelector('#prepare-panel .cut-card'), bar = c.querySelector('.cut-tabs'), rows = c.querySelector('.cut-rows');
    const vis = (e) => !!e && e.getClientRects().length > 0;
    const shown = [...rows.querySelectorAll(':scope > .cut-row')].filter(vis);
    return { bar: vis(bar), tabs: [...bar.querySelectorAll('.cut-tab')].filter(vis).map((b) => b.dataset.tab), active: (bar.querySelector('.cut-tab.is-active') || {}).dataset?.tab ?? null,
      dots: c.querySelectorAll('.cut-tab-dot').length,
      rows: shown.map((r) => r.dataset.row || r.dataset.param), rowsH: shown.reduce((n, r) => n + r.getBoundingClientRect().height, 0),
      geoH: 0, // TASK 1130: the card has no shape rows any more
      rowGap: parseFloat(getComputedStyle(rows).rowGap), cardGap: parseFloat(getComputedStyle(c).rowGap),
      card: Math.round(c.getBoundingClientRect().height * 10) / 10, panel: rows.getBoundingClientRect().height, barH: vis(bar) ? bar.getBoundingClientRect().height + parseFloat(getComputedStyle(bar).marginTop) : 0 }; })()`);

  const phase = async (D, size) => {
    const bad = []; // every check is made (a before run shows each), asserted together at the end
    const check = (ok, msg) => { if (!ok) bad.push(msg); console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); };
    await resetBufferLive(cdp);
    if (touch) await send('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: touch ? 2 : 1, mobile: touch, screenOrientation: { type: size[0] > size[1] ? 'landscapePrimary' : 'portraitPrimary', angle: size[0] > size[1] ? 90 : 0 } });
    if (touch) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); // (the desktop phase runs first, with the browser's own mouse)
    await load();
    await openMode('design'); // (the page may open on the stage it was left on: Prepare reads the drawing when it opens)
    assert.strictEqual(await draw(), 14, D + ': drawn');
    await openMode('prepare');
    if (touch && !await evalJs(`document.querySelector('#prepare-ops .ops-body').hidden`)) await clickEl('#prepare-ops .ops-head'); // the folded Operations bar keeps the canvas free
    const before = (() => { try { return JSON.parse(fs.readFileSync(path.join(EVID, `before-${D}-cards.json`), 'utf8')); } catch { return null; } })(); // (an after run after a before run)
    const cards = {};
    for (const [id, x] of Object.entries(EXPECT)) {
      await selectAt(D, x.at);
      await pressType(id);
      const f0 = await cardNow();
      const want = Object.keys(x.tabs);
      // 1. the tab bar and its tabs
      check(f0.bar && JSON.stringify(f0.tabs) === JSON.stringify(want), `${D}: the ${x.name} card shows the tab bar with ${want.join(', ')}: ${JSON.stringify({ bar: f0.bar, tabs: f0.tabs })}`);
      check(f0.dots === 0, `${D}: a new ${x.name}: no tab dot (${f0.dots})`);
      if (id === 'pocket') await shot(`${PHASE}-${D}-pocket-card.png`, '#prepare-panel .cut-card');
      // 2. each tab pressed: exactly its rows; the rows measured (the one-panel height, below)
      let rowsH = 0, nRows = 0, geoH = f0.geoH, tallest = 0;
      if (f0.bar) {
        for (const tab of want) {
          if (!f0.tabs.includes(tab)) continue;
          await clickEl(`#prepare-panel .cut-tab[data-tab="${tab}"]`);
          const f = await cardNow();
          check(f.active === tab && JSON.stringify(f.rows) === JSON.stringify(x.tabs[tab]), `${D}: the ${x.name}'s ${tab} tab pressed shows its rows ${x.tabs[tab].join(', ')}: ${JSON.stringify({ active: f.active, rows: f.rows })}`);
          rowsH += f.rowsH; nRows += f.rows.length; tallest = Math.max(tallest, f.panel);
          check(Math.abs(f.card - f0.card) < 0.6, `${D}: the ${x.name}'s ${tab} tab: the card keeps its height (${f.card} = ${f0.card}): switching tabs moves nothing outside it`);
        }
      } else { rowsH = f0.rowsH; nRows = f0.rows.length; }
      // 5. the card's height in one panel: its rows area held every row (and the shapes list) with their gaps, and no tab bar
      const onePanel = Math.round((f0.card - f0.panel - (f0.bar ? f0.barH + f0.cardGap : 0) + geoH + rowsH + f0.rowGap * Math.max(0, nRows + (geoH ? 1 : 0) - 1)) * 10) / 10;
      // 3. rows changed: the Offset's + (Geometry); the Pocket's Clearing: Spiral (Passes): still no tab dot (TASK 1119)
      if (x.tabs.geometry.includes('cutOffset')) { // TASK 1153 (a): an On line has no Offset row any more
        if (f0.bar) await clickEl(`#prepare-panel .cut-tab[data-tab="geometry"]`);
        await clickEl('#prepare-panel .cut-row[data-param="cutOffset"] .cut-step[data-d="1"]');
        await sleep(300);
        const f1 = await cardNow();
        check(f1.dots === 0, `${D}: the ${x.name}'s Offset + : no tab dot (${f1.dots})`);
      }
      if (id === 'pocket') {
        if (f0.bar) await clickEl(`#prepare-panel .cut-tab[data-tab="passes"]`);
        await clickEl('#prepare-panel .cut-clear-trigger');
        await waitFor(`!document.querySelector('.cut-clear-pop').hidden`, D + ': the Clearing menu');
        await clickEl('.cut-clear-opt[data-clearing="linked"]');
        await waitFor(`document.querySelector('.cut-clear-pop').hidden`, D + ': the Clearing menu closes');
        await sleep(300);
        const f2 = await cardNow();
        check(f2.dots === 0, `${D}: the Pocket's Clearing: Spiral: no tab dot (${f2.dots})`);
      }
      // 4. OK / Cancel / Preview reachable
      for (const sel of ['.cut-preview', '.cut-cancel', '.cut-ok']) {
        const p = await boxOf('#prepare-panel ' + sel);
        check(!!p && p.inView && p.onTop, `${D}: the ${x.name}'s ${sel.slice(5)} is on screen, nothing over it: ${JSON.stringify(p)}`);
      }
      const f3 = await cardNow();
      cards[id] = { card: f0.card, onePanel, tallestPanel: tallest, tabs: f0.tabs, rows: nRows };
      console.log(`${D} ${x.name} card: ${JSON.stringify(cards[id])}`);
      check(f0.card <= onePanel + 0.6, `${D}: the ${x.name} card is no taller than in one panel: ${f0.card} <= ${onePanel}`);
      if (before && before[id]) check(f0.card <= before[id].card + 0.6, `${D}: the ${x.name} card is no taller than the before run's: ${f0.card} <= ${before[id].card}`);
      check(Math.abs(f3.card - f0.card) < 0.6 || !f0.bar, `${D}: the ${x.name} card's height after the changes: ${f3.card} (opened ${f0.card})`);
      await okLive(t);
      await waitFor(`document.querySelector('#prepare-panel .cut-card').hidden || document.querySelector('#prepare-panel .cut-actions').hidden`, `${D}: the ${x.name}'s card closed`);
    }
    fs.writeFileSync(path.join(EVID, `${PHASE}-${D}-cards.json`), JSON.stringify(cards, null, 1));
    assert.deepStrictEqual(bad, [], `${D}: every check`);
  };

  const failed = [];
  for (const [D, size, finger] of [['desktop', [1280, 800], false], ['phone', [390, 844], true], ['phone-turned', [844, 390], true]]) {
    if (process.env.DEVICES && !process.env.DEVICES.split(',').includes(D)) continue; // (DEVICES env: run only these phases)
    touch = finger;
    try { await phase(D, size); } catch (e) { failed.push(D + ': ' + e.message); console.log(`FAIL ${D}: ` + e.message); }
  }
  assert.deepStrictEqual(failed, [], 'every phase');
  assert.deepStrictEqual(problems, [], 'no console error / page exception');
  console.log('all-tabs-1107-live.test.js: ok');
} finally {
  await close();
}
