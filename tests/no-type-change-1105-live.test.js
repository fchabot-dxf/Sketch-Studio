// tests/no-type-change-1105-live.test.js — TASK 1105 (owner 2026-12-03: "I dont need to change a cut type after its created, remove this, id rather delete it and make
// a new one, save the space"; then "Duplicate button too"): an operation's card in Shaper's Prepare has NO "cut type" row and NO Duplicate button; its title names its
// type ("Contour 1 · 1 shape"). In the real page, desktop 1280 x 800 (mouse) and phone 390 x 844 (real touch: tests/helpers/touch-gestures.js), an STL part (the cube
// fixture) in Prepare, each phase from a cleared buffer (resetBufferLive):
//  1. a NEW operation from the operations toolbar still gets its type: the STL outline selected, the toolbar's Contour / Roughing / Pocket / Inside each make an operation
//     of that type (the store's type, the card's title), confirmed with OK;
//  2. each of these EXISTING operations, opened again (its list row's Edit): its card has no cut type row (no type trigger, no "cut type" label, no type menu) and no
//     Duplicate button; the card's parts are measured (logged, and saved to .evidence/1105/<phase>-<device>-cards.json: the before / after heights);
//  3. Delete + a new operation: the Pocket's list row X deletes it; the outline selected again, the toolbar's Pocket makes a new one (another id), open, of its type;
//  4. the Operations list row's Duplicate still makes an OPEN copy (the same type, a new id); Cancel removes the copy;
//  5. (owner: "So top on card is name and tabs directly") the Contour's card: its top is the title line, ONE line of text tall, and DIRECTLY under it the tabs: the tabs'
//     top = the title line's bottom + the card's row gap + the tabs' own margin (computed styles), nothing in between; also on the phone turned (844 x 390: the STL
//     opened upright, then the phone turned, as tests/landscape-card-1098-live.test.js), where steps 1-4 are not repeated.
// Screenshots (.evidence/1105/): <phase>-<device>-contour-card.png (the open Contour's card, 2x; the phone one is the owner's view).
// PHASE env: before / after (default after): the screenshot and measurement file names.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { okLive, openOpLive, rowMenuActionLive } from './helpers/prepare-open-live.js';
import { pickOpenLive } from './bits-1111.js'; // TASK 1111: a new operation picks a bit

const PHASE = process.env.PHASE || 'after';
const EVID = path.resolve('.evidence/1105');
fs.mkdirSync(EVID, { recursive: true });
const STL = fileURLToPath(new URL('./fixtures/mesh-897/cube.stl', import.meta.url));
const TYPES = [['contour', 'Contour'], ['roughing', 'Roughing'], ['pocket', 'Pocket'], ['interior', 'Inside']];

const cdp = await launchBrowser({ tag: '1105-no-type-change', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { port, send, once, ws, evalJs, waitFor, navigate, close } = cdp;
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
  const boxOf = (sel) => evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; if (e.scrollIntoView) e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const hit = document.elementFromPoint(x, y);
    return { x, y, onTop: !!hit && (hit === e || e.contains(hit)) }; })()`);
  const clickEl = async (sel) => { const p = await boxOf(sel); assert.ok(p && p.onTop, `${sel} is on screen and not covered: ${JSON.stringify(p)}`); await press(p.x, p.y); return p; };
  const t = { evalJs, waitFor, clickEl };
  const openDrawer = async () => {
    if (!await evalJs(`document.querySelector('.sk-sidebar').classList.contains('open')`)) await clickEl(touch ? '.sk-sidebar-chevron' : '.sk-sidebar-btn');
    await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'the drawer opens'); await sleep(300);
  };
  const load = async () => {
    await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000);
    await waitFor(`!!document.querySelector('.sk-header-tab[data-tab="design"], .sk-sidebar-chevron')`, 'shaper app ready');
    await waitFor('!!(window.__designController && window.__designController.state)', 'design controller ready');
    await evalJs(`import('/packages/core/settings-manager.js').then((m) => { m.default.set('DOC_UNIT', 'mm'); m.default.set('LENGTH_PRECISION', null); })`);
  };
  const openStl = async (D) => {
    await evalJs('delete window.showOpenFilePicker');
    await send('DOM.getDocument', { depth: 0 });
    await send('Page.setInterceptFileChooserDialog', { enabled: true });
    await openDrawer();
    const chooser = once('Page.fileChooserOpened');
    await clickEl('[data-action="open-stl"]');
    const ch = await Promise.race([chooser, sleep(5000).then(() => null)]);
    assert.ok(ch, D + ': the file chooser opened');
    await send('DOM.setFileInputFiles', { files: [STL], backendNodeId: ch.backendNodeId });
    await waitFor(`!document.getElementById('view-prepare').hidden && import('/apps/shaper/src/operations-store.js').then((m) => m.regionKeys().some((k) => Array.isArray((m.regionOf(k) || {}).levels)))`, D + ': the STL part in Prepare', 120000);
    await waitFor(`document.getElementById('prepare-notice').hidden`, D + ': the import notice gone', 15000);
    await sleep(400);
  };
  // the STL outline selected by a real press on it (a point of its outline on the canvas, nothing over it)
  const selectOutline = async (D) => {
    const at = await evalJs(`Promise.all([import('/tests/helpers/plan-v2.js'), import('/apps/shaper/src/operations-store.js')]).then(([m, O]) => { const k = O.regionKeys().find((x) => Array.isArray((O.regionOf(x) || {}).levels));
      const { loops } = m.loopsWithPolygons(window.__designController.state); const l = loops.find((x) => 'loop:' + x.id === k); const poly = l.polygon;
      const svg = document.getElementById('prepare-canvas');
      const findPt = () => { const M = svg.getScreenCTM();
        for (const q of [...poly].sort((a, b) => a.y - b.y)) { const pt = svg.createSVGPoint(); pt.x = q.x; pt.y = q.y; const s = pt.matrixTransform(M); const x = Math.round(s.x), y = Math.round(s.y);
          const hit = document.elementFromPoint(x, y); if (hit && svg.contains(hit) && x > 60 && y > 60 && x < innerWidth - 60 && y < innerHeight - 60) return { x, y }; }
        return null; };
      let pt = findPt();
      // TASK 1185b: on a narrow screen (e.g. 390x844 upright, including before phone-turned rotates) the open card covers the centered drawing; pan/zoom left of #prepare-panel until uncovered.
      if (!pt) { const pv = window.__prepareView, pr = document.getElementById('prepare-panel')?.getBoundingClientRect();
        if (pv && pr && pr.width > 0) { const sr = svg.getBoundingClientRect();
          const xs = poly.map((p) => p.x), ys = poly.map((p) => p.y), minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
          const left = Math.max(sr.left + 60, 60) + 10, right = pr.left - 10, targetW = Math.max(24, right - left), targetX = (left + right) / 2;
          const newW = Math.max(pv.view.w, Math.max(1e-3, maxX - minX) * sr.width / targetW, Math.max(1e-3, maxY - minY) * sr.width / (sr.height * 0.55));
          pv.setView({ x: (minX + maxX) / 2 + (0.5 - (targetX - sr.left) / sr.width) * newW, y: (minY + maxY) / 2, w: newW, h: newW * sr.height / sr.width });
          pt = findPt(); } }
      return pt; })`);
    assert.ok(at, D + ': a point of the STL outline on the canvas');
    await press(at.x, at.y);
    await waitFor(`window.__prepareView.selectedTargets().length === 1`, D + ': the STL outline selected');
  };
  const pressType = async (id) => { // the operations toolbar's button, or (not in the bar: a phone) its row in the Operations dropdown
    if (await evalJs(`!document.getElementById('op-type-${id}').hidden`)) { await clickEl(`#op-type-${id}`); await pickOpenLive({ evalJs }); return; } // TASK 1111: its bit
    await clickEl('#prepare-ribbon .sk-ribbon-group[data-section="operations"] button.sk-ribbon-group-label');
    await clickEl(`.sk-ribbon-sect-menu.show .sk-ribbon-sect-item[data-id="op-type-${id}"]`);
    await pickOpenLive({ evalJs }); // TASK 1111: its bit
  };
  const openOp = () => evalJs(`(() => { const op = window.__prepareView && window.__prepareView.activeOp(); return op ? { id: op.id, type: op.type } : null; })()`);
  const storeTypes = () => evalJs(`import('/apps/shaper/src/operations-store.js').then((m) => m.storeOps().map((o) => o.id + ':' + o.type))`);
  const title = () => evalJs(`document.querySelector('#prepare-panel .cut-op-title').textContent`);
  // the row's context menu action (TASK 1106: Edit / Duplicate / Delete moved from inline buttons to the context menu)
  const rowAction = async (opId, actionId) => {
    await rowMenuActionLive(t, opId, actionId);
    await sleep(200);
  };
  // the open card: what it has (a cut type row, Duplicate) and its parts' heights
  const cardFacts = () => evalJs(`(() => { const c = document.querySelector('#prepare-panel .cut-card'), H = (q) => { const e = c.querySelector(q); return e && e.getClientRects().length ? Math.round(e.getBoundingClientRect().height * 10) / 10 : null; };
    const body = c.querySelector('.cut-body');
    return { typeTrigger: !!c.querySelector('.cut-type-trigger'), typeLabel: !!c.querySelector('[data-hint="cutType"]'), typeMenu: !!c.querySelector('.cut-type-menu'), dup: !!c.querySelector('.cut-op-dup'),
      firstInBody: (() => { const e = [...body.children].find((x) => x.getClientRects().length); return e ? (e.classList.contains('cut-tabs') && e.getAttribute('role') === 'tablist' ? 'the tab bar' : e.className) : null; })(), // TASK 1131: the tab bar also carries its icon modifier (cut-tabs-icons): it is told by its class cut-tabs and its role, not by the whole class string
      headBottom: c.querySelector('.cut-op-headrow').getBoundingClientRect().bottom, tabsTop: c.querySelector('.cut-tabs') && c.querySelector('.cut-tabs').getClientRects().length ? c.querySelector('.cut-tabs').getBoundingClientRect().top : null,
      rowGap: parseFloat(getComputedStyle(c).rowGap), tabsMargin: parseFloat(getComputedStyle(c.querySelector('.cut-tabs')).marginTop),
      titleH: H('.cut-op-title'), titleLine: parseFloat(getComputedStyle(c.querySelector('.cut-op-title')).lineHeight),
      card: Math.round(c.getBoundingClientRect().height * 10) / 10, head: H('.cut-op-headrow'), typeField: H('.cut-field'), bodyContent: Math.round(body.scrollHeight * 10) / 10,
      // the card's height with room for all of it: padding, its title, the gap, and its body's parts at their own heights (the rows: all of them, scrolled or not) with
      // the body's gaps; the card in a column too short for it is capped (its rows scroll), so its drawn height alone does not show a part gone
      natural: (() => { const cs = getComputedStyle(c), bs = getComputedStyle(body), parts = [...body.children].filter((e) => e.getClientRects().length);
        const inner = parts.reduce((n, e) => n + (e.classList.contains('cut-rows') ? e.scrollHeight : e.getBoundingClientRect().height) + parseFloat(getComputedStyle(e).marginTop) + parseFloat(getComputedStyle(e).marginBottom), 0) + parseFloat(bs.rowGap) * Math.max(0, parts.length - 1);
        return Math.round((parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + c.querySelector('.cut-op-headrow').getBoundingClientRect().height + parseFloat(cs.rowGap) + inner) * 10) / 10; })() }; })()`);

  // 5. the card's top: the title line (one line of text) and the tabs directly under it
  const topCheck = (D, name, f, check) => {
    check(f.firstInBody === 'the tab bar', `${D}: the ${name}'s card: the first part under its title is the tabs (${f.firstInBody})`);
    check(Math.abs(f.head - f.titleLine) < 1 && Math.abs(f.titleH - f.titleLine) < 1, `${D}: the ${name}'s title line is one line of text tall (head ${f.head}, title ${f.titleH}, line ${f.titleLine})`);
    const gap = f.tabsTop - f.headBottom, want = f.rowGap + f.tabsMargin;
    check(f.tabsTop != null && Math.abs(gap - want) < 0.6, `${D}: the ${name}'s tabs sit directly under its title line: ${Math.round(gap * 10) / 10} px = row gap ${f.rowGap} + the tabs' margin ${f.tabsMargin}`);
  };
  const phase = async (D) => {
    const bad = []; // every check is made (a before run shows each), asserted together at the end
    const check = (ok, msg) => { if (!ok) bad.push(msg); console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); };
    await resetBufferLive(cdp); await load();
    await openStl(D);
    // 1. a new operation of each type from the toolbar: its type
    const made = {};
    for (const [id, name] of TYPES) {
      await selectOutline(D);
      await pressType(id);
      await waitFor(`!document.querySelector('#prepare-panel .cut-actions').hidden && !!window.__prepareView.activeOp() && window.__prepareView.activeOp().type === ${JSON.stringify(id)}`, `${D}: the toolbar's ${name}: a new ${name} operation, open`, 60000);
      const op = await openOp(), tt = await title();
      check(op.type === id && tt.startsWith(name + ' '), `${D}: the toolbar's ${name} makes a ${id} operation; its card's title names it: ${JSON.stringify({ op, title: tt })}`);
      made[id] = op.id;
      await okLive(t);
    }
    console.log(`${D}: the operations: ${JSON.stringify(await storeTypes())}`);
    // 2. each existing operation opened again: no cut type row, no Duplicate; its parts measured
    const cards = {};
    for (const [id, name] of TYPES) {
      await openOpLive(t, made[id]);
      await sleep(300);
      const f = await cardFacts();
      cards[id] = { title: await title(), ...f };
      console.log(`${D} ${name} card: ${JSON.stringify(cards[id])}`);
      check(!f.typeTrigger && !f.typeLabel && !f.typeMenu, `${D}: the existing ${name}'s card has no cut type row (trigger ${f.typeTrigger}, label ${f.typeLabel}, menu ${f.typeMenu})`);
      check(!f.dup, `${D}: the existing ${name}'s card has no Duplicate button`);
      if (id === 'contour' || id === 'roughing') topCheck(D, name, f, check);
      if (id === 'contour') await shot(`${PHASE}-${D}-contour-card.png`, '#prepare-panel .cut-card');
      await clickEl('#prepare-panel .cut-cancel');
      await waitFor(`document.querySelector('#prepare-panel .cut-card').hidden`, `${D}: the ${name}'s card closed`);
    }
    fs.writeFileSync(path.join(EVID, `${PHASE}-${D}-cards.json`), JSON.stringify(cards, null, 1));
    // 3. Delete + a new operation: the Pocket deleted (its list row's context menu Delete), the outline selected again, the toolbar's Pocket
    await rowAction(made.pocket, 'ops-del');
    const afterDel = await storeTypes();
    check(!afterDel.some((s) => s.startsWith(made.pocket + ':')) && afterDel.length === 3, `${D}: the Pocket's list row Delete removes it: ${JSON.stringify(afterDel)}`);
    if (touch && !await evalJs(`document.getElementById('prepare-ops').hidden || document.querySelector('#prepare-ops .ops-body').hidden`)) { await clickEl('#prepare-ops .ops-head'); await sleep(250); }
    await selectOutline(D);
    await pressType('pocket');
    await waitFor(`!document.querySelector('#prepare-panel .cut-actions').hidden && !!window.__prepareView.activeOp() && window.__prepareView.activeOp().type === 'pocket'`, `${D}: a new Pocket, open`, 60000);
    const np = await openOp(), npTitle = await title();
    check(np.type === 'pocket' && np.id !== made.pocket && npTitle.startsWith('Pocket ') && npTitle.endsWith('1 shape'), `${D}: Delete + the toolbar's Pocket: a new Pocket (another id), open, holding the outline: ${JSON.stringify({ np, title: npTitle })}`);
    await okLive(t);
    // 4. the Operations list row's Duplicate: an open copy (the same type, a new id); Cancel removes it
    const n0 = (await storeTypes()).length;
    await rowAction(made.contour, 'ops-dup');
    await waitFor(`!document.querySelector('#prepare-panel .cut-actions').hidden && !!window.__prepareView.activeOp() && window.__prepareView.activeOp().id !== ${JSON.stringify(made.contour)}`, `${D}: the list row's Duplicate: the copy, open`, 60000);
    const cp = await openOp(), cpTitle = await title(), n1 = (await storeTypes()).length;
    check(cp.type === 'contour' && cpTitle.startsWith('Contour ') && n1 === n0 + 1, `${D}: the list row's Duplicate makes an open Contour copy: ${JSON.stringify({ cp, title: cpTitle, n0, n1 })}`);
    await clickEl('#prepare-panel .cut-cancel');
    await sleep(300);
    check((await storeTypes()).length === n0, `${D}: Cancel removes the copy`);
    assert.deepStrictEqual(bad, [], `${D}: every check`);
  };

  const failed = [];
  try { await phase('desktop'); } catch (e) { failed.push('desktop: ' + e.message); console.log('FAIL desktop: ' + e.message); }
  touch = true;
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'portraitPrimary', angle: 0 } });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  try { await phase('phone'); } catch (e) { failed.push('phone: ' + e.message); console.log('FAIL phone: ' + e.message); }
  // the phone turned (844 x 390): the STL opened upright, then turned; the toolbar's Contour on the outline: its card's top
  try {
    const D = 'phone-turned', bad = [];
    const check = (ok, msg) => { if (!ok) bad.push(msg); console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); };
    await resetBufferLive(cdp); await load();
    await openStl(D);
    await selectOutline(D); // upright, then the phone turned (the selection stays)
    await send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'landscapePrimary', angle: 90 } }); await sleep(800);
    assert.strictEqual(await evalJs(`window.__prepareView.selectedTargets().length`), 1, D + ': the outline still selected');
    await pressType('contour');
    await waitFor(`!document.querySelector('#prepare-panel .cut-actions').hidden && !!window.__prepareView.activeOp() && window.__prepareView.activeOp().type === 'contour'`, `${D}: the toolbar's Contour, open`, 60000);
    await sleep(300);
    const f = await cardFacts();
    console.log(`${D} Contour card: ${JSON.stringify({ title: await title(), ...f })}`);
    check(!f.typeTrigger && !f.typeLabel && !f.typeMenu && !f.dup, `${D}: the Contour's card has no cut type row and no Duplicate`);
    topCheck(D, 'Contour', f, check);
    await shot(`${PHASE}-${D}-contour-card.png`, '#prepare-panel .cut-card');
    await clickEl('#prepare-panel .cut-cancel');
    assert.deepStrictEqual(bad, [], `${D}: every check`);
  } catch (e) { failed.push('phone-turned: ' + e.message); console.log('FAIL phone-turned: ' + e.message); }
  assert.deepStrictEqual(failed, [], 'every phase');
  assert.deepStrictEqual(problems, [], 'no console error / page exception');
  console.log('no-type-change-1105-live.test.js: ok');
} finally {
  await close();
}
