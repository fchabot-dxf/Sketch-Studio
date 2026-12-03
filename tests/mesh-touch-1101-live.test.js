// tests/mesh-touch-1101-live.test.js — TASK 1101: on a touch screen the Mesh card's buttons (.stl-ups .cut-preset, .stl-orient, .stl-units .cut-preset) are
// 44 px tall (matching the operation card's touch buttons under `@media (max-width: 640px), (pointer: coarse)`), while desktop (fine pointer, wider than 640 px)
// keeps them at 30 px. Task 1100's room rule (the open Mesh card above an open operation card) reads the same CSS custom property (--stl-btn-h), so its floor
// grows from 115 px (desktop) to 129 px (touch) — keeping the Mesh card's header + one full row reachable on touch without a second magic number.
// Viewports:
//  - 390 x 844 touch (phone portrait): all 9 Mesh buttons >= 44 px, rows/buttons reachable, real touch switches Up and Units;
//  - 844 x 390 touch (phone landscape, data-fold-one="on"): operation card open -> rows reachable (1098); Mesh card open (op card folded) -> all 9 Mesh buttons >= 44 px,
//    rows/buttons reachable and overhang not clipped (1100); reopening operation card -> rows still reachable;
//  - 1280 x 520 touch (short touch screen where ONE_OPEN_QUERY is off: BOTH Mesh card and operation card open simultaneously under pointer: coarse):
//    all 9 Mesh buttons >= 44 px, Task 1100 floor is 129 px (header + one 44 px row, Units row fits whole in visible body content), both cards' rows stay reachable;
//  - 1280 x 800 desktop mouse: all 9 Mesh buttons stay 30 px, both cards open and reachable; the Mesh card's height: its natural 300 px before TASK 1108; TASK 1108's
//    size rows (Width / Length / Height) made it taller than the column's room beside the open operation card, so TASK 1100's rule gives it that room (the column
//    less the operation card's floor and the 12 px gap; TASK 1105: that floor is 260 px (no cut type row, a one-line title; it was 344): 659 - 272 = 387 px),
//    its body scrolling;
//  - 1280 x 500 short desktop mouse: all 9 Mesh buttons stay 30 px, Task 1100 floor stays 115 px, both cards open and reachable.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { blockRemote } from './helpers/block-remote.js';
import { typeLive } from './helpers/prepare-open-live.js';
import * as M from './helpers/stl-mesh.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1101-'));
const BLOCK = path.join(tmp, 'block.stl');
fs.writeFileSync(BLOCK, M.binaryStl(M.blockPocketHole()));

const cdp = await launchBrowser({ tag: '1101-mesh-touch', width: 390, height: 844 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(0); }
const { port, send, once, ws, evalJs, waitFor, waitForApp, navigate, close } = cdp;
const net = await blockRemote(cdp);
const problems = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') problems.push('exception: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 400));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + JSON.stringify(m.params.args.map((a) => a.value ?? a.description)).slice(0, 400));
});

let touch = true;
const press = async (x, y) => {
  if (touch) { await touchGestures(send, { id: 0 }).tap({ x, y }, 40); await sleep(350); return; }
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', clickCount: 0 });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(250);
};
const clickEl = async (sel) => {
  const p = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const hit = document.elementFromPoint(x, y);
    return { x, y, onTop: !!hit && (hit === e || e.contains(hit)), hit: hit ? hit.tagName + '.' + hit.className : null }; })()`);
  assert.ok(p && p.onTop, `${sel} is on screen and not covered: ${JSON.stringify(p)}`);
  await press(p.x, p.y);
};
const t = { evalJs, waitFor, clickEl };
const inside = (a, b) => a.left >= b.left - 0.5 && a.right <= b.right + 0.5 && a.top >= b.top - 0.5 && a.bottom <= b.bottom + 0.5;

const openStl = async () => {
  await evalJs('delete window.showOpenFilePicker');
  await send('DOM.getDocument', { depth: 0 });
  await send('Page.setInterceptFileChooserDialog', { enabled: true });
  await clickEl(await evalJs(`matchMedia('(max-width: 640px)').matches`) ? '.sk-sidebar-chevron' : '.sk-sidebar-btn');
  await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'the drawer opens'); await sleep(300);
  const chooser = once('Page.fileChooserOpened');
  await clickEl('[data-action="open-stl"]');
  const ch = await Promise.race([chooser, sleep(5000).then(() => null)]);
  assert.ok(ch, 'the file chooser opened');
  await send('DOM.setFileInputFiles', { files: [BLOCK], backendNodeId: ch.backendNodeId });
  await waitFor(`!document.getElementById('view-prepare').hidden && !document.querySelector('#prepare-panel .stl-card').hidden`, 'Prepare with the Mesh card', 30000);
  await sleep(600);
};

const MESH_BTN_SEL = '#prepare-panel .stl-card .stl-ups .cut-preset, #prepare-panel .stl-card .stl-orient, #prepare-panel .stl-card .stl-units .cut-preset';

const checkMeshButtons = async (tag, expectedH, exact = false) => {
  const btns = await evalJs(`(() => [...document.querySelectorAll(${JSON.stringify(MESH_BTN_SEL)})].map((b) => {
    const r = b.getBoundingClientRect();
    return { cls: b.className, text: b.textContent.trim(), w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 };
  }))()`);
  console.log(`${tag} mesh buttons (${btns.length}): ${JSON.stringify(btns)}`);
  assert.strictEqual(btns.length, 9, `${tag}: expected 9 Mesh card action buttons (6 Up + Orient + 2 Units)`);
  for (const b of btns) {
    if (exact) assert.ok(Math.abs(b.h - expectedH) < 0.5, `${tag}: button "${b.text}" (${b.cls}) is ${expectedH} px tall (got ${b.h})`);
    else assert.ok(b.h >= expectedH - 0.5, `${tag}: button "${b.text}" (${b.cls}) is >= ${expectedH} px tall (got ${b.h})`);
  }
  return btns;
};

// TASK 1100 / 1101: open Mesh card checks: inside view, header whole, each row & button reachable when scrolled to,
// one-row room fits the Units row whole below .stl-body's 12 px overhang padding, and overhang above "up" label is not clipped.
const meshCheck = async (tag, mobile) => {
  const m = await evalJs(`(() => {
    const R = (e) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, h: Math.round(r.height * 10) / 10 }; };
    const P = document.querySelector('#prepare-panel'), stl = P.querySelector('.stl-card'), body = P.querySelector('.stl-body');
    const padTop = parseFloat(getComputedStyle(body).paddingTop);
    const rows = [];
    for (const row of P.querySelectorAll('.stl-row')) {
      row.scrollIntoView({ block: 'nearest' });
      const r = row.getBoundingClientRect(), b = body.getBoundingClientRect(), c = stl.getBoundingClientRect();
      const x = r.left + Math.min(r.width / 2, 40), y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);
      rows.push({ row: row.dataset.row, h: Math.round(r.height * 10) / 10, y, onTop: !!hit && row.contains(hit), inBody: y > b.top && y < b.bottom, inCard: y > c.top && y < c.bottom, hit: hit ? hit.tagName + '.' + hit.className : null });
    }
    const btns = [];
    for (const btn of document.querySelectorAll(${JSON.stringify(MESH_BTN_SEL)})) {
      btn.scrollIntoView({ block: 'nearest' });
      const r = btn.getBoundingClientRect(), b = body.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);
      btns.push({ text: btn.textContent.trim(), onTop: !!hit && (hit === btn || btn.contains(hit)), wholeInBody: r.top >= b.top - 0.5 && r.bottom <= b.bottom + 0.5 });
    }
    body.scrollTop = 0;
    const unitsRow = P.querySelector('.stl-row[data-row="stlUnits"]');
    return {
      view: R(document.getElementById('view-prepare')),
      stl: R(stl),
      head: R(P.querySelector('.stl-head-row')),
      body: R(body),
      visibleContentH: Math.round((body.clientHeight - padTop) * 10) / 10,
      unitsRowH: Math.round(unitsRow.getBoundingClientRect().height * 10) / 10,
      rows,
      btns,
    };
  })()`);
  console.log(`${tag} meshCheck: ${JSON.stringify({ stl: m.stl, visibleContentH: m.visibleContentH, unitsRowH: m.unitsRowH, rows: m.rows })}`);
  assert.ok(inside(m.stl, m.view), `${tag}: Mesh card inside Prepare view: ${JSON.stringify(m.stl)}`);
  assert.ok(inside(m.head, m.stl), `${tag}: Mesh card header whole: ${JSON.stringify(m.head)} in ${JSON.stringify(m.stl)}`);
  assert.ok(m.visibleContentH >= m.unitsRowH - 0.5, `${tag}: Mesh body keeps at least one full row (${m.unitsRowH} px) below overhang padding (got ${m.visibleContentH} px)`);
  for (const r of m.rows) assert.ok(r.onTop && r.inBody && r.inCard, `${tag}: Mesh row ${r.row} reachable: ${JSON.stringify(r)}`);
  for (const b of m.btns) assert.ok(b.onTop && b.wholeInBody, `${tag}: Mesh button "${b.text}" whole and tappable: ${JSON.stringify(b)}`);

  // Overhang check on "up" label (focus ring + 6 px above touch target -> tooltip)
  const LBL = '#prepare-panel .stl-row[data-row="stlUp"] .cut-field-label';
  const ring = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(LBL)}); e.focus({ focusVisible: true }); const cs = getComputedStyle(e), g = parseFloat(cs.outlineWidth) + parseFloat(cs.outlineOffset), r = e.getBoundingClientRect();
    const card = document.querySelector('#prepare-panel .stl-card'), clip = { left: -1e9, top: -1e9, right: 1e9, bottom: 1e9 };
    for (let a = e.parentElement; a && a !== card; a = a.parentElement) { const s = getComputedStyle(a); if (s.overflowX === 'visible' && s.overflowY === 'visible') continue; const b = a.getBoundingClientRect();
      clip.left = Math.max(clip.left, b.left); clip.top = Math.max(clip.top, b.top); clip.right = Math.min(clip.right, b.right); clip.bottom = Math.min(clip.bottom, b.bottom); }
    const cr = card.getBoundingClientRect();
    return { focusVisible: e.matches(':focus-visible'), grow: g, ring: { left: r.left - g, top: r.top - g, right: r.right + g, bottom: r.bottom + g }, clip, card: { left: cr.left, top: cr.top, right: cr.right, bottom: cr.bottom } }; })()`);
  await evalJs(`document.activeElement && document.activeElement.blur()`);
  assert.ok(ring.focusVisible && ring.grow > 0 && inside(ring.ring, ring.clip) && inside(ring.ring, ring.card), `${tag}: Mesh "up" label focus ring unclipped: ${JSON.stringify(ring)}`);
  const pt = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(LBL)}), r = e.getBoundingClientRect(); const x = Math.round(r.left + Math.min(r.width / 2, 40)), y = Math.round(r.top - 6);
    const hit = document.elementFromPoint(x, y); return { x, y, onLabel: !!hit && (hit === e || e.contains(hit)) }; })()`);
  assert.ok(pt.onLabel, `${tag}: 6 px above Mesh "up" label hits its touch target: ${JSON.stringify(pt)}`);
  return m;
};

// TASK 1098 / 1100: open operation card checks: card inside view, actions inside card, Bit row reachable & tappable.
const opCardCheck = async (tag) => {
  if (await evalJs(`(() => { const b = document.querySelector('#prepare-panel .cut-tab[data-tab="tool"]'); return !!b && !b.classList.contains('is-active'); })()`)) await clickEl('#prepare-panel .cut-tab[data-tab="tool"]');
  await sleep(150);
  const L = await evalJs(`(() => { const R = (q) => { const e = document.querySelector(q); if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, h: Math.round(r.height * 10) / 10 }; };
    return { view: R('#view-prepare'), card: R('#prepare-panel .cut-card'), actions: R('#prepare-panel .cut-actions') }; })()`);
  assert.ok(L.card && inside(L.card, L.view), `${tag}: op card inside Prepare view: ${JSON.stringify(L.card)} in ${JSON.stringify(L.view)}`);
  assert.ok(L.actions && inside(L.actions, L.card), `${tag}: action bar inside op card: ${JSON.stringify(L.actions)} in ${JSON.stringify(L.card)}`);
  await evalJs(`document.querySelector('#prepare-panel .cut-bit-trigger').scrollIntoView({ block: 'nearest' })`); await sleep(150);
  const bitHit = await evalJs(`(() => { const e = document.querySelector('#prepare-panel .cut-bit-trigger'), rows = document.querySelector('#prepare-panel .cut-rows'), card = document.querySelector('#prepare-panel .cut-card');
    const r = e.getBoundingClientRect(), rr = rows.getBoundingClientRect(), cr = card.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; const hit = document.elementFromPoint(x, y);
    return { x, y, onTop: !!hit && (hit === e || e.contains(hit)), inRows: y > rr.top && y < rr.bottom, inCard: y > cr.top && y < cr.bottom, hit: hit ? hit.tagName + '.' + hit.className : null }; })()`);
  assert.ok(bitHit.onTop && bitHit.inRows && bitHit.inCard, `${tag}: op card Bit row reachable: ${JSON.stringify(bitHit)}`);
  const before = await evalJs(`document.querySelector('#prepare-panel .cut-bit-cur').textContent`);
  await clickEl('#prepare-panel .cut-bit-trigger');
  await waitFor(`!document.querySelector('.cut-bit-pop').hidden`, `${tag}: bit list opens`); await sleep(200);
  const other = await evalJs(`(() => { const o = [...document.querySelectorAll('.cut-bit-pop .cut-bit-opt')].find((b) => b.querySelector('.cut-opt-name').textContent !== ${JSON.stringify(before)});
    if (!o) return null; o.scrollIntoView({ block: 'nearest' }); return { id: o.dataset.bit, name: o.querySelector('.cut-opt-name').textContent }; })()`);
  assert.ok(other, `${tag}: bit list offers another bit`);
  await sleep(150);
  await clickEl(`.cut-bit-pop .cut-bit-opt[data-bit="${other.id}"]`);
  await waitFor(`document.querySelector('#prepare-panel .cut-bit-cur').textContent === ${JSON.stringify(other.name)}`, `${tag}: bit changed`);
};

const setupVp = async ({ w, h, mobile, land = false }) => {
  await resetBufferLive(cdp);
  touch = mobile;
  await send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: mobile ? 5 : 1 });
  await send('Emulation.setDeviceMetricsOverride', { width: land ? h : w, height: land ? w : h, deviceScaleFactor: mobile ? 2 : 1, mobile });
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000); await waitForApp('design-canvas'); await sleep(600);
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('DOC_UNIT', 'mm'))`);
  await openStl();
  if (land) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'landscapePrimary', angle: 90 } });
    await sleep(800);
  }
};

try {
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000); await waitForApp('design-canvas');
  const failed = [];
  const runCase = async (name, fn) => {
    try { await fn(); console.log(`PASS ${name}`); }
    catch (e) { failed.push(`${name}: ${e.message}`); console.log(`FAIL ${name}: ${e.message}`); }
  };

  // 1. 390 x 844 phone portrait touch
  await runCase('390x844-touch', async () => {
    await setupVp({ w: 390, h: 844, mobile: true });
    await clickEl('#prepare-panel .stl-head'); await sleep(250);
    await checkMeshButtons('390x844-touch', 44);
    await meshCheck('390x844-touch', true);
    // Real touch tap on -Z and in
    await clickEl('#prepare-panel .stl-ups .cut-preset[data-value="-Z"]');
    await waitFor(`document.querySelector('#prepare-panel .stl-ups .is-active')?.dataset.value === '-Z'`, '390x844: -Z tapped');
    await clickEl('#prepare-panel .stl-units .cut-preset[data-value="in"]');
    await waitFor(`document.querySelector('#prepare-panel .stl-units .is-active')?.dataset.value === 'in'`, '390x844: in tapped');
  });

  // 2. 844 x 390 phone landscape touch (data-fold-one="on": op card open / Mesh card open)
  await runCase('844x390-touch', async () => {
    await setupVp({ w: 844, h: 390, mobile: true, land: true });
    await typeLive(t, 'roughing');
    await waitFor(`!document.querySelector('#prepare-panel .cut-card').hidden && !document.querySelector('#prepare-panel .cut-actions').hidden`, '844x390: op card');
    await sleep(300);
    await opCardCheck('844x390-touch');
    // Open Mesh card (folds op card per TASK 1080)
    await clickEl('#prepare-panel .stl-head'); await sleep(300);
    await checkMeshButtons('844x390-touch', 44);
    await meshCheck('844x390-touch', true);
    // Reopen op card (folds Mesh card) and verify rows stay reachable
    await clickEl('#prepare-panel .cut-op-head'); await sleep(300);
    await opCardCheck('844x390-touch-reopen');
    await clickEl('#prepare-panel .cut-cancel');
  });

  // 3. 1280 x 520 short touch screen (pointer: coarse, ONE_OPEN_QUERY off: BOTH Mesh card AND op card open simultaneously)
  await runCase('1280x520-touch-both-open', async () => {
    await setupVp({ w: 1280, h: 520, mobile: true });
    await typeLive(t, 'roughing');
    await waitFor(`!document.querySelector('#prepare-panel .cut-card').hidden && !document.querySelector('#prepare-panel .cut-actions').hidden`, '1280x520: op card');
    await sleep(300);
    const state = await evalJs(`({ coarse: matchMedia('(pointer: coarse)').matches, foldOne: document.getElementById('view-prepare').dataset.foldOne,
      stlOpen: document.querySelector('#prepare-panel .stl-card').dataset.open, cutOpen: document.querySelector('#prepare-panel .cut-card').dataset.open })`);
    assert.strictEqual(state.coarse, true, '1280x520: coarse pointer');
    assert.strictEqual(state.foldOne, 'off', '1280x520: one-open rule off');
    assert.strictEqual(state.stlOpen, 'true', '1280x520: Mesh card open');
    assert.notStrictEqual(state.cutOpen, 'false', '1280x520: op card open');
    await checkMeshButtons('1280x520-touch', 44);
    const m = await meshCheck('1280x520-touch', true);
    assert.ok(m.stl.h >= 129 - 0.5, `1280x520-touch: Mesh floor leaves header + one 44 px row (>= 129 px, got ${m.stl.h})`);
    await opCardCheck('1280x520-touch');
    await clickEl('#prepare-panel .cut-cancel');
  });

  // 4. 1280 x 800 desktop mouse (unchanged: 30 px buttons; TASK 1108: the card is the room TASK 1100's rule leaves it, 387 px (TASK 1105; 303 before), no longer its natural 300 px)
  await runCase('1280x800-mouse', async () => {
    await setupVp({ w: 1280, h: 800, mobile: false });
    await typeLive(t, 'roughing');
    await waitFor(`!document.querySelector('#prepare-panel .cut-card').hidden && !document.querySelector('#prepare-panel .cut-actions').hidden`, '1280x800: op card');
    await sleep(300);
    await checkMeshButtons('1280x800-mouse', 30, true);
    const m = await meshCheck('1280x800-mouse', false);
    const room = await evalJs(`document.querySelector('#prepare-panel').getBoundingClientRect().height - 12 - 260`); // TASK 1105: the operation card's floor (apps/shaper/index.html, task 1100's rule) is 260 px
    assert.ok(Math.abs(m.stl.h - room) < 0.5 && Math.abs(room - 387) < 0.5, `1280x800-mouse: Mesh card is the room TASK 1100 leaves it beside the operation card (387 px; got ${m.stl.h}, room ${room})`);
    await opCardCheck('1280x800-mouse');
    await clickEl('#prepare-panel .cut-cancel');
  });

  // 5. 1280 x 500 short desktop mouse (unchanged: 30 px buttons, 115 px floor)
  await runCase('1280x500-mouse', async () => {
    await setupVp({ w: 1280, h: 500, mobile: false });
    await typeLive(t, 'roughing');
    await waitFor(`!document.querySelector('#prepare-panel .cut-card').hidden && !document.querySelector('#prepare-panel .cut-actions').hidden`, '1280x500: op card');
    await sleep(300);
    await checkMeshButtons('1280x500-mouse', 30, true);
    const m = await meshCheck('1280x500-mouse', false);
    assert.ok(Math.abs(m.stl.h - 115) < 0.5, `1280x500-mouse: Mesh card keeps its 115 px floor (got ${m.stl.h})`);
    await opCardCheck('1280x500-mouse');
    await clickEl('#prepare-panel .cut-cancel');
  });

  assert.deepStrictEqual(failed, [], 'every viewport');
  assert.deepStrictEqual(problems, [], 'no console error / page exception');
  console.log(`mesh-touch-1101-live: ok (${net.blocked().length} non-local requests blocked)`);
} finally {
  await close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
