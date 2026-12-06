// tests/list-menu-1106-live.test.js — TASK 1106 (Shaper Prepare):
//  (A) While an operation is open (its edit session: Preview / Cancel / OK), the Operations list (#prepare-ops, including its header bar) is NOT shown on
//      any screen size (desktop 1280 x 800, phone 390 x 844, phone landscape 844 x 390). Closing the operation (OK or Cancel) brings the list back in the
//      exact state it was in before (open or folded).
//  (B) The Operations list row's inline Edit / Duplicate / Delete buttons are gone; they live in the shared context menu (.sk-context-menu, packages/ui/context-menu.js):
//      - desktop: right click a row (and keyboard ContextMenu / Shift+F10 on a focused row) -> Edit, Duplicate, Delete; each performs its action (Delete is undoable);
//      - phone: touch-and-hold on a row (.ops-pick, packages/ui/long-press.js) -> the same menu in touch mode (>= 44 px rows), each performs its action;
//      - touch reorder (op-list.js, the Design tab's sketch list rule): a finger held HOLD_MS (350 ms) then moved lifts the row and reorders (no menu); a quick
//        swipe on a row reorders nothing and opens no menu;
//      - zero inline action buttons (.ops-act) in web mode on unselected or selected rows.
// Screenshots (.evidence/1106/): <PHASE>-phone-390x844-list-row.png, <PHASE>-phone-390x844-op-open.png, <PHASE>-phone-390x844-row-menu.png (PHASE=before|after).
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { blockRemote } from './helpers/block-remote.js';

const PHASE = process.env.PHASE || 'after';
const EVID = path.resolve('.evidence/1106');
fs.mkdirSync(EVID, { recursive: true });

const cdp = await launchBrowser({ tag: '1106-list-menu', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { port, send, ws, evalJs, waitFor, waitForApp, navigate, close } = cdp;
const net = await blockRemote(cdp);
const problems = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') problems.push('exception: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 400));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + JSON.stringify(m.params.args.map((a) => a.value ?? a.description)).slice(0, 400));
});

try {
  let touch = false;
  const finger = touchGestures(send, { id: 0 });
  const mouse = (type, x, y, button = 'left', buttons = 0, clickCount = 1) =>
    send('Input.dispatchMouseEvent', { type, x, y, button, buttons, clickCount });
  const press = async (x, y) => {
    if (touch) { await finger.tap({ x, y }, 40); await sleep(280); return; }
    await mouse('mouseMoved', x, y, 'none', 0, 0);
    await mouse('mousePressed', x, y, 'left', 1, 1);
    await sleep(30);
    await mouse('mouseReleased', x, y, 'left', 0, 1);
    await sleep(220);
  };
  const rightClick = async (x, y) => {
    await mouse('mouseMoved', x, y, 'none', 0, 0);
    await mouse('mousePressed', x, y, 'right', 2, 1);
    await sleep(30);
    await mouse('mouseReleased', x, y, 'right', 0, 1);
    await sleep(220);
  };
  const boxOf = (sel) => evalJs(`(() => {
    const e = document.querySelector(${JSON.stringify(sel)});
    if (!e) return null;
    e.scrollIntoView({ block: 'nearest' });
    const r = e.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
    const hit = document.elementFromPoint(x, y);
    return { x, y, w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom), onTop: !!hit && (hit === e || e.contains(hit)), hit: hit ? hit.tagName + '.' + hit.className : null };
  })()`);
  const clickEl = async (sel) => {
    const p = await boxOf(sel);
    assert.ok(p && p.onTop, `${sel} is clickable: ${JSON.stringify(p)}`);
    await press(p.x, p.y);
    return p;
  };
  const shot = async (name, sel = null, scale = 1) => {
    let clip = null;
    if (sel) {
      clip = await evalJs(`(() => {
        const rs = ${JSON.stringify([].concat(sel))}.map((q) => document.querySelector(q)).filter((e) => e && e.getBoundingClientRect().width > 0).map((e) => e.getBoundingClientRect());
        if (!rs.length) return null;
        const x = Math.max(0, Math.min(...rs.map((r) => r.left)) - 6), y = Math.max(0, Math.min(...rs.map((r) => r.top)) - 6);
        return { x, y, width: Math.min(innerWidth, Math.max(...rs.map((r) => r.right)) + 6) - x, height: Math.min(innerHeight, Math.max(...rs.map((r) => r.bottom)) + 6) - y, scale: ${scale} };
      })()`);
    }
    const { data } = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip } : {}) });
    const out = path.join(EVID, name);
    fs.writeFileSync(out, Buffer.from(data, 'base64'));
    console.log('screenshot ' + out);
  };
  const opsState = () => evalJs(`(() => {
    const el = document.getElementById('prepare-ops');
    const head = el && el.querySelector('.ops-head');
    const body = el && el.querySelector('.ops-body');
    const r = el ? el.getBoundingClientRect() : null;
    const hr = head ? head.getBoundingClientRect() : null;
    const shown = !!el && !el.hidden && getComputedStyle(el).display !== 'none' && r.width > 0 && r.height > 0;
    const headShown = !!head && shown && hr.width > 0 && hr.height > 0;
    return { shown, headShown, hiddenAttr: !!el && el.hidden, open: el ? el.dataset.open === 'true' : null, bodyHidden: !!body && body.hidden };
  })()`);
  const menuItems = () => evalJs(`(() => {
    const m = document.querySelector('.sk-context-menu');
    if (!m) return null;
    return { touch: m.classList.contains('touch'), items: [...m.querySelectorAll('.sk-context-item')].map((it) => ({ id: it.dataset.id, label: it.textContent.trim(), h: Math.round(it.getBoundingClientRect().height) })) };
  })()`);
  const storeIds = () => evalJs(`import('/apps/shaper/src/operations-store.js').then((m) => m.storeOps().map((o) => o.id + ':' + o.type))`);
  const activeOpId = () => evalJs(`(() => { const op = window.__prepareView && window.__prepareView.activeOp(); return op ? op.id : null; })()`);
  const openStage = async (tab) => {
    const viewId = tab === 'design' ? 'design-view' : `view-${tab}`;
    for (let i = 0; i < 5; i++) {
      if (!await evalJs(`document.getElementById(${JSON.stringify(viewId)}).hidden`)) return;
      if (touch) {
        if (!await evalJs(`document.querySelector('.sk-sidebar').classList.contains('open')`)) {
          await clickEl('.sk-sidebar-chevron');
          await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'drawer open');
          await sleep(400);
        }
        await clickEl(`.sk-sidebar-stage[data-tab="${tab}"]`);
      } else {
        await clickEl(`.sk-header-tab[data-tab="${tab}"]`);
      }
      await sleep(400);
    }
    assert.fail(`could not open stage ${tab}`);
  };
  const setupTwoOps = async () => {
    await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000);
    await waitForApp('design-canvas');
    await sleep(400);
    await openStage('design');
    await waitFor('!!(window.__designController && window.__designController.state)', 'design controller ready');
    await evalJs(`Promise.all([import('/packages/core/settings-manager.js'), import('/packages/core/loop-finder.js'), import('/tests/helpers/plan-v2.js')]).then(([S, L, C]) => {
      S.default.set('DOC_UNIT', 'mm');
      const st = window.__designController.state;
      for (const k of [...st.joints.keys()]) st.joints.delete(k);
      st.shapes.length = 0; st.constraints.length = 0;
      const rect = (n, x0, y0, x1, y1) => { [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].forEach(([x, y], i) => st.joints.set(n + 'j' + i, { x, y }));
        for (let i = 0; i < 4; i++) st.shapes.push({ id: n + 's' + i, type: 'line', joints: [n + 'j' + i, n + 'j' + ((i + 1) % 4)] }); };
      rect('A', 0, 0, 50, 40); rect('B', 70, 0, 120, 40);
      st.saveState('two-rects');
      const loops = L.findLoops(st);
      const lk = (s) => 'loop:' + loops.find((l) => l.edges.includes(s)).id;
      C.V2_PLAN.use(st); C.V2_PLAN.setOrder([]); C.V2_PLAN.clear();
      C.V2_PLAN.set(lk('As0'), { cutType: 'pocket', cutDepth: 5, cutOffset: 0, toolDia: 6.35, cutterShape: 'endmill', cutterAngle: 90 });
      C.V2_PLAN.set(lk('Bs0'), { cutType: 'exterior', cutDepth: 12, cutOffset: 0, toolDia: 6.35, cutterShape: 'endmill', cutterAngle: 90 });
    })`);
    await openStage('prepare');
    await waitFor(`!document.getElementById('view-prepare').hidden && document.querySelectorAll('#prepare-ops .ops-row').length === 2`,
      'Prepare with 2 ops (now: ' + JSON.stringify(await evalJs(`({ hidden: document.getElementById('view-prepare').hidden, rows: document.querySelectorAll('#prepare-ops .ops-row').length, drawer: document.querySelector('.sk-sidebar')?.className })`)) + ')');
    await sleep(300);
    return evalJs(`import('/apps/shaper/src/operations-store.js').then((m) => m.storeOps().map((o) => o.id))`);
  };
  const openToolbarPocket = async () => {
    if (await evalJs(`(() => { const b = document.getElementById('op-type-pocket'); return !b || b.hidden; })()`)) {
      await clickEl('#prepare-ribbon .sk-ribbon-group[data-section="operations"] button.sk-ribbon-group-label');
      await waitFor(`!!document.querySelector('.sk-ribbon-sect-menu.show .sk-ribbon-sect-item[data-id="op-type-pocket"]')`, 'dropdown pocket');
      await clickEl('.sk-ribbon-sect-menu.show .sk-ribbon-sect-item[data-id="op-type-pocket"]');
    } else {
      await clickEl('#op-type-pocket');
    }
    await waitFor(`!document.querySelector('#prepare-panel .cut-card').hidden`, 'new pocket card open');
    await sleep(200);
  };

  const bad = [];
  const check = (cond, msg) => { if (!cond) bad.push(msg); console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`); };

  // ── PHASE 1: DESKTOP 1280 x 800 ──
  {
    const D = 'desktop';
    await resetBufferLive(cdp);
    touch = false;
    await send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    const [op1, op2] = await setupTwoOps();

    // No inline action buttons on unselected or selected row
    await clickEl(`#prepare-ops .ops-row[data-id="${op1}"] .ops-pick`);
    const acts = await evalJs(`document.querySelectorAll('#prepare-ops .ops-act').length`);
    check(acts === 0, `${D}: zero inline .ops-act buttons on selected row (got ${acts})`);

    // Right click row 1 -> context menu with Edit / Duplicate / Delete
    const r1 = await boxOf(`#prepare-ops .ops-row[data-id="${op1}"] .ops-pick`);
    await rightClick(r1.x, r1.y);
    const m1 = await menuItems();
    check(!!m1 && JSON.stringify(m1.items.map((x) => [x.id, x.label])) === JSON.stringify([['ops-edit', 'Edit'], ['ops-dup', 'Duplicate'], ['ops-suppress', 'Suppress'], ['ops-del', 'Delete']]),
      `${D}: right-click opens menu [Edit, Duplicate, Suppress, Delete]: ${JSON.stringify(m1)}`);

    if (m1) {
      // Edit -> (A) Operations list + bar hidden; Cancel -> back OPEN
      await clickEl('.sk-context-menu [data-id="ops-edit"]');
      await waitFor(`!document.querySelector('#prepare-panel .cut-card').hidden`, `${D}: Edit opens card`);
      const stOpen = await opsState();
      check(!stOpen.shown && !stOpen.headShown, `${D}: while op is open, Operations list and bar are hidden: ${JSON.stringify(stOpen)}`);
      await clickEl('#prepare-panel .cut-cancel');
      await waitFor(`document.querySelector('#prepare-panel .cut-card').hidden`, `${D}: Cancel closes card`);
      const stBack = await opsState();
      check(stBack.shown && stBack.open === true, `${D}: after Cancel, Operations list comes back OPEN: ${JSON.stringify(stBack)}`);

      // Fold list, open op via toolbar -> hidden; Cancel -> back FOLDED
      await clickEl('#prepare-ops .ops-head');
      await waitFor(`document.getElementById('prepare-ops').dataset.open === 'false'`, `${D}: list folded`);
      await openToolbarPocket();
      const stFoldOpen = await opsState();
      check(!stFoldOpen.shown && !stFoldOpen.headShown, `${D}: folded list also hidden while op is open: ${JSON.stringify(stFoldOpen)}`);
      await clickEl('#prepare-panel .cut-cancel');
      await waitFor(`document.querySelector('#prepare-panel .cut-card').hidden`, `${D}: Cancel closes toolbar op`);
      const stFoldBack = await opsState();
      check(stFoldBack.shown && stFoldBack.open === false && stFoldBack.bodyHidden === true, `${D}: after Cancel, Operations list comes back FOLDED: ${JSON.stringify(stFoldBack)}`);
      await clickEl('#prepare-ops .ops-head');
      await waitFor(`document.getElementById('prepare-ops').dataset.open === 'true'`, `${D}: list reopened`);

      // Duplicate -> copy open, list hidden; OK -> copy kept, list back OPEN
      const r1b = await boxOf(`#prepare-ops .ops-row[data-id="${op1}"] .ops-pick`);
      await rightClick(r1b.x, r1b.y);
      await waitFor(`!!document.querySelector('.sk-context-menu [data-id="ops-dup"]')`, `${D}: menu for Duplicate`);
      await clickEl('.sk-context-menu [data-id="ops-dup"]');
      await waitFor(`!document.querySelector('#prepare-panel .cut-card').hidden`, `${D}: Duplicate opens copy`);
      const copyId = await activeOpId();
      check(!!copyId && copyId !== op1 && !(await opsState()).shown, `${D}: Duplicate opened new copy ${copyId} with list hidden`);
      await clickEl('#prepare-panel .cut-ok');
      await waitFor(`document.querySelector('#prepare-panel .cut-card').hidden`, `${D}: OK closes copy`);
      const afterDup = await storeIds();
      check(afterDup.length === 3 && (await opsState()).shown && (await opsState()).open === true, `${D}: OK keeps copy and restores open list: ${JSON.stringify(afterDup)}`);

      // Delete copy via menu -> deleted; Undo -> restored; Redo -> deleted again
      const rc = await boxOf(`#prepare-ops .ops-row[data-id="${copyId}"] .ops-pick`);
      await rightClick(rc.x, rc.y);
      await waitFor(`!!document.querySelector('.sk-context-menu [data-id="ops-del"]')`, `${D}: menu for Delete`);
      await clickEl('.sk-context-menu [data-id="ops-del"]');
      await waitFor(`!document.querySelector('#prepare-ops .ops-row[data-id="${copyId}"]')`, `${D}: copy deleted`);
      check((await storeIds()).length === 2, `${D}: Delete removes op`);
      await clickEl('#btn-undo');
      await waitFor(`!!document.querySelector('#prepare-ops .ops-row[data-id="${copyId}"]')`, `${D}: Undo restores deleted op`);
      check((await storeIds()).length === 3, `${D}: Delete is undoable`);
      await clickEl('#btn-redo');
      await waitFor(`!document.querySelector('#prepare-ops .ops-row[data-id="${copyId}"]')`, `${D}: Redo deletes again`);

      // Keyboard: Shift+F10 and ContextMenu key on focused row open menu
      await evalJs(`document.querySelector('#prepare-ops .ops-row[data-id="${op2}"] .ops-pick').focus()`);
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'F10', code: 'F10', modifiers: 8, windowsVirtualKeyCode: 121 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'F10', code: 'F10', modifiers: 8, windowsVirtualKeyCode: 121 });
      await sleep(150);
      const km = await menuItems();
      check(!!km && km.items.length === 3, `${D}: Shift+F10 on focused row opens menu: ${JSON.stringify(km)}`);
      if (km) {
        await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
        await sleep(120);
      }
      await evalJs(`document.querySelector('#prepare-ops .ops-row[data-id="${op2}"] .ops-pick').focus()`);
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'ContextMenu', code: 'ContextMenu', windowsVirtualKeyCode: 93 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ContextMenu', code: 'ContextMenu', windowsVirtualKeyCode: 93 });
      await sleep(150);
      const km2 = await menuItems();
      check(!!km2 && km2.items.length === 3, `${D}: ContextMenu key on focused row opens menu: ${JSON.stringify(km2)}`);
      if (km2) {
        await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 });
        await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
        await waitFor(`!document.querySelector('#prepare-panel .cut-card').hidden`, `${D}: Enter on Edit opens op`);
        await clickEl('#prepare-panel .cut-cancel');
        await waitFor(`document.querySelector('#prepare-panel .cut-card').hidden`, `${D}: Cancel closes keyboard-opened op`);
      }

      // Mouse drag grip still reorders
      const g1 = await boxOf(`#prepare-ops .ops-row[data-id="${op1}"] .ops-grip`);
      const r2 = await boxOf(`#prepare-ops .ops-row[data-id="${op2}"]`);
      await mouse('mouseMoved', g1.x, g1.y, 'none', 0, 0);
      await mouse('mousePressed', g1.x, g1.y, 'left', 1, 1);
      for (let k = 1; k <= 6; k++) { await mouse('mouseMoved', g1.x, Math.round(g1.y + (r2.bottom - 2 - g1.y) * k / 6), 'left', 1, 0); await sleep(25); }
      await mouse('mouseReleased', g1.x, r2.bottom - 2, 'left', 0, 1);
      await sleep(250);
      const ord = await evalJs(`[...document.querySelectorAll('#prepare-ops .ops-row')].map((r) => r.dataset.id)`);
      check(JSON.stringify(ord) === JSON.stringify([op2, op1]), `${D}: mouse grip drag reorders: ${JSON.stringify(ord)}`);
    } else {
      // before-phase fallback: check (A) directly via toolbar op
      await openToolbarPocket();
      const stOpen = await opsState();
      check(!stOpen.shown && !stOpen.headShown, `${D}: while op is open, Operations list and bar are hidden: ${JSON.stringify(stOpen)}`);
      await clickEl('#prepare-panel .cut-cancel');
    }
  }

  // ── PHASE 2: PHONE PORTRAIT 390 x 844 ──
  {
    const D = 'phone-390x844';
    await resetBufferLive(cdp);
    touch = true;
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'portraitPrimary', angle: 0 } });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    const [op1, op2] = await setupTwoOps();

    // List starts folded on phone; open it and select row 1
    check((await opsState()).open === false, `${D}: list starts folded on phone`);
    await clickEl('#prepare-ops .ops-head');
    await waitFor(`document.getElementById('prepare-ops').dataset.open === 'true'`, `${D}: list opened`);
    await clickEl(`#prepare-ops .ops-row[data-id="${op1}"] .ops-pick`);
    await sleep(200);
    await shot(`${PHASE}-${D}-list-row.png`, '#prepare-ops', 2);
    const acts = await evalJs(`document.querySelectorAll('#prepare-ops .ops-act').length`);
    check(acts === 0, `${D}: zero inline .ops-act buttons on selected row (got ${acts})`);

    // Touch-and-hold on row 1 (.ops-pick) -> shared context menu in touch mode (>= 44 px rows)
    const p1 = await boxOf(`#prepare-ops .ops-row[data-id="${op1}"] .ops-pick`);
    await finger.longPress({ x: p1.x, y: p1.y }, { holdMs: 650 });
    await sleep(250);
    const pm = await menuItems();
    check(!!pm && pm.touch === true && JSON.stringify(pm.items.map((x) => [x.id, x.label])) === JSON.stringify([['ops-edit', 'Edit'], ['ops-dup', 'Duplicate'], ['ops-suppress', 'Suppress'], ['ops-del', 'Delete']]) && pm.items.every((x) => x.h >= 44),
      `${D}: touch hold opens touch menu (>= 44 px): ${JSON.stringify(pm)}`);

    if (pm) {
      await shot(`${PHASE}-${D}-row-menu.png`);
      // Tap Edit -> card opens, Operations list + bar NOT shown
      await clickEl('.sk-context-menu [data-id="ops-edit"]');
      await waitFor(`!document.querySelector('#prepare-panel .cut-card').hidden`, `${D}: Edit opens card`);
      await sleep(250);
      await shot(`${PHASE}-${D}-op-open.png`);
      const stOpen = await opsState();
      check(!stOpen.shown && !stOpen.headShown, `${D}: while op is open, Operations list and bar are hidden: ${JSON.stringify(stOpen)}`);
      // Cancel -> Operations list comes back OPEN (as it was when Edit was tapped)
      await clickEl('#prepare-panel .cut-cancel');
      await waitFor(`document.querySelector('#prepare-panel .cut-card').hidden`, `${D}: Cancel closes card`);
      const stBack = await opsState();
      check(stBack.shown && stBack.open === true, `${D}: after Cancel, Operations list comes back OPEN: ${JSON.stringify(stBack)}`);

      // Fold list, open op from toolbar -> hidden; Cancel -> comes back FOLDED
      await clickEl('#prepare-ops .ops-head');
      await waitFor(`document.getElementById('prepare-ops').dataset.open === 'false'`, `${D}: list folded`);
      await openToolbarPocket();
      const stFoldOpen = await opsState();
      check(!stFoldOpen.shown && !stFoldOpen.headShown, `${D}: folded list hidden while op is open: ${JSON.stringify(stFoldOpen)}`);
      await clickEl('#prepare-panel .cut-cancel');
      await waitFor(`document.querySelector('#prepare-panel .cut-card').hidden`, `${D}: Cancel closes toolbar op`);
      const stFoldBack = await opsState();
      check(stFoldBack.shown && stFoldBack.open === false && stFoldBack.bodyHidden === true, `${D}: after Cancel, Operations list comes back FOLDED: ${JSON.stringify(stFoldBack)}`);

      // Reopen list -> Duplicate via touch hold -> OK -> Delete via touch hold -> Undo
      await clickEl('#prepare-ops .ops-head');
      await waitFor(`document.getElementById('prepare-ops').dataset.open === 'true'`, `${D}: list reopened`);
      const p1b = await boxOf(`#prepare-ops .ops-row[data-id="${op1}"] .ops-pick`);
      await finger.longPress({ x: p1b.x, y: p1b.y }, { holdMs: 650 });
      await waitFor(`!!document.querySelector('.sk-context-menu [data-id="ops-dup"]')`, `${D}: hold menu for Duplicate`);
      await clickEl('.sk-context-menu [data-id="ops-dup"]');
      await waitFor(`!document.querySelector('#prepare-panel .cut-card').hidden`, `${D}: Duplicate opens copy`);
      const copyId = await activeOpId();
      await clickEl('#prepare-panel .cut-ok');
      await waitFor(`document.querySelector('#prepare-panel .cut-card').hidden`, `${D}: OK closes copy`);
      check((await storeIds()).length === 3 && (await opsState()).shown && (await opsState()).open === true, `${D}: Duplicate + OK keeps copy and restores open list`);

      const pc = await boxOf(`#prepare-ops .ops-row[data-id="${copyId}"] .ops-pick`);
      await finger.longPress({ x: pc.x, y: pc.y }, { holdMs: 650 });
      await waitFor(`!!document.querySelector('.sk-context-menu [data-id="ops-del"]')`, `${D}: hold menu for Delete`);
      await clickEl('.sk-context-menu [data-id="ops-del"]');
      await waitFor(`!document.querySelector('#prepare-ops .ops-row[data-id="${copyId}"]')`, `${D}: copy deleted`);
      await clickEl('#btn-undo');
      await waitFor(`!!document.querySelector('#prepare-ops .ops-row[data-id="${copyId}"]')`, `${D}: Undo restores deleted copy`);
      await clickEl('#btn-redo');
      await waitFor(`!document.querySelector('#prepare-ops .ops-row[data-id="${copyId}"]')`, `${D}: Redo removes copy`);

      // Touch reorder: a finger held 400 ms (past op-list.js HOLD_MS 350, inside long-press.js LONG_PRESS_MS 500) on row 1's text, then moved below row 2: it
      // lifts and reorders, and no menu opens
      const n1 = await boxOf(`#prepare-ops .ops-row[data-id="${op1}"] .ops-name`);
      const r2 = await boxOf(`#prepare-ops .ops-row[data-id="${op2}"]`);
      const pathPts = Array.from({ length: 8 }, (_, k) => ({ x: n1.x, y: Math.round(n1.y + (r2.bottom - 2 - n1.y) * (k + 1) / 8) }));
      let lifted = null;
      await finger.drag({ x: n1.x, y: n1.y }, { x: n1.x, y: r2.bottom - 2 }, { path: pathPts, holdMs: 400, stepMs: 30,
        beforeLift: async () => { lifted = await evalJs(`({ lifted: [...document.querySelectorAll('#prepare-ops .ops-row.ops-lifted')].map((r) => r.dataset.id), menu: !!document.querySelector('.sk-context-menu') })`); } });
      await sleep(300);
      const ord = await evalJs(`[...document.querySelectorAll('#prepare-ops .ops-row')].map((r) => r.dataset.id)`);
      check(JSON.stringify(lifted) === JSON.stringify({ lifted: [op1], menu: false }), `${D}: held then moved: row 1 lifted, no menu: ${JSON.stringify(lifted)}`);
      check(JSON.stringify(ord) === JSON.stringify([op2, op1]) && !(await menuItems()), `${D}: hold then move reorders (no menu): ${JSON.stringify(ord)}`);
      // the grip held then moved: the same (row 2, now first, back below row 1)
      const g2 = await boxOf(`#prepare-ops .ops-row[data-id="${op2}"] .ops-grip`);
      const r1 = await boxOf(`#prepare-ops .ops-row[data-id="${op1}"]`);
      const gPts = Array.from({ length: 8 }, (_, k) => ({ x: g2.x, y: Math.round(g2.y + (r1.bottom - 2 - g2.y) * (k + 1) / 8) }));
      await finger.drag({ x: g2.x, y: g2.y }, { x: g2.x, y: r1.bottom - 2 }, { path: gPts, holdMs: 400, stepMs: 30 });
      await sleep(300);
      const ordG = await evalJs(`[...document.querySelectorAll('#prepare-ops .ops-row')].map((r) => r.dataset.id)`);
      check(JSON.stringify(ordG) === JSON.stringify([op1, op2]) && !(await menuItems()), `${D}: the grip held then moved reorders too (no menu): ${JSON.stringify(ordG)}`);

      // a hold released still: the menu, and the release is no tap (the selection is unchanged)
      const sel0 = await evalJs(`window.__prepareView.selection.size`);
      const p2 = await boxOf(`#prepare-ops .ops-row[data-id="${op2}"] .ops-pick`);
      await finger.longPress({ x: p2.x, y: p2.y }, { holdMs: 650 });
      await sleep(250);
      check(!!(await menuItems()) && await evalJs(`window.__prepareView.selection.size`) === sel0 && JSON.stringify(await evalJs(`[...document.querySelectorAll('#prepare-ops .ops-row')].map((r) => r.dataset.id)`)) === JSON.stringify([op1, op2]),
        `${D}: a hold released still: its menu, nothing selected or moved`);
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await sleep(150);
      check(!(await menuItems()), `${D}: Escape closes the menu`);

      // Quick swipe on .ops-pick reorders nothing and opens no menu
      const s2 = await boxOf(`#prepare-ops .ops-row[data-id="${op2}"] .ops-pick`);
      await finger.drag({ x: s2.x, y: s2.y }, { x: s2.x, y: s2.y - 60 }, { steps: 6, pressMs: 0, stepMs: 16 });
      await sleep(700);
      const ordAfterSwipe = await evalJs(`[...document.querySelectorAll('#prepare-ops .ops-row')].map((r) => r.dataset.id)`);
      check(JSON.stringify(ordAfterSwipe) === JSON.stringify([op1, op2]) && !(await menuItems()), `${D}: quick swipe on row reorders nothing and opens no menu: ${JSON.stringify(ordAfterSwipe)}`);
    } else {
      // before-phase screenshot: open an op and capture the phone screen showing the Operations bar/sheet still present
      await openToolbarPocket();
      await sleep(250);
      await shot(`${PHASE}-${D}-op-open.png`);
      const stOpen = await opsState();
      check(!stOpen.shown && !stOpen.headShown, `${D}: while op is open, Operations list and bar are hidden: ${JSON.stringify(stOpen)}`);
      await clickEl('#prepare-panel .cut-cancel');
    }
  }

  // ── PHASE 3: PHONE LANDSCAPE 844 x 390 ──
  {
    const D = 'phone-844x390';
    await resetBufferLive(cdp);
    touch = true;
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'portraitPrimary', angle: 0 } });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    const [op1] = await setupTwoOps();
    await send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'landscapePrimary', angle: 90 } });
    await sleep(700);

    // Open list -> touch hold -> Edit -> list + bar hidden -> Cancel -> list back OPEN
    if ((await opsState()).open === false) {
      await clickEl('#prepare-ops .ops-head');
      await waitFor(`document.getElementById('prepare-ops').dataset.open === 'true'`, `${D}: list opened`);
    }
    const p1 = await boxOf(`#prepare-ops .ops-row[data-id="${op1}"] .ops-pick`);
    await finger.longPress({ x: p1.x, y: p1.y }, { holdMs: 650 });
    await sleep(250);
    const lm = await menuItems();
    check(!!lm && lm.items.length === 3, `${D}: touch hold opens context menu in landscape: ${JSON.stringify(lm)}`);
    if (lm) {
      await clickEl('.sk-context-menu [data-id="ops-edit"]');
      await waitFor(`!document.querySelector('#prepare-panel .cut-card').hidden`, `${D}: Edit opens card`);
      const stOpen = await opsState();
      check(!stOpen.shown && !stOpen.headShown, `${D}: landscape: Operations list and bar hidden while op is open: ${JSON.stringify(stOpen)}`);
      await clickEl('#prepare-panel .cut-cancel');
      await waitFor(`document.querySelector('#prepare-panel .cut-card').hidden`, `${D}: Cancel closes card`);
      const stBack = await opsState();
      check(stBack.shown && stBack.open === true, `${D}: landscape: list restored OPEN after Cancel: ${JSON.stringify(stBack)}`);

      // Fold list, open from toolbar -> hidden; Cancel -> back FOLDED
      await clickEl('#prepare-ops .ops-head');
      await waitFor(`document.getElementById('prepare-ops').dataset.open === 'false'`, `${D}: landscape list folded`);
      await openToolbarPocket();
      check(!(await opsState()).shown, `${D}: landscape: folded list hidden while op is open`);
      await clickEl('#prepare-panel .cut-cancel');
      await waitFor(`document.querySelector('#prepare-panel .cut-card').hidden`, `${D}: Cancel closes toolbar op`);
      const stFoldBack = await opsState();
      check(stFoldBack.shown && stFoldBack.open === false, `${D}: landscape: list restored FOLDED after Cancel: ${JSON.stringify(stFoldBack)}`);
    } else {
      await openToolbarPocket();
      const stOpen = await opsState();
      check(!stOpen.shown && !stOpen.headShown, `${D}: landscape: Operations list and bar hidden while op is open: ${JSON.stringify(stOpen)}`);
      await clickEl('#prepare-panel .cut-cancel');
    }
  }

  assert.deepStrictEqual(bad, [], 'every 1106 check');
  assert.deepStrictEqual(problems, [], 'no console error / page exception');
  console.log(`list-menu-1106-live: ok (${net.blocked().length} non-local requests blocked)`);
} finally {
  await close();
}
