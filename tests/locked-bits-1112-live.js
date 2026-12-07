// tests/locked-bits-1112-live.js (outside tests/helpers: a helper there makes every live test a merge-gate pick) — TASK 1112 (owner 2026-12-03: "In my bit i dont want
// to change a preprogrammed bit either"; "a bit profile can never be edited"; "add tabs to the catalogue"; "Diameter and radius") in the real Shaper page, one phase
// per file (tests/locked-bits-1112-desktop-live.test.js: 1280 x 800, a real mouse; tests/locked-bits-1112-phone-live.test.js: 390 x 844, real touch,
// tests/helpers/touch-gestures.js), mm, first use (the five inch end mills):
//   the Prepare toolbar's Tools button opens My bits: Add from catalogue is the first, primary button, New bit second -> Add from catalogue: one TAB per type
//   (CUTTER_SHAPES order and labels; 44 px tall on the phone, the bar scrolls sideways there when the six do not fit), each tab lists its type only -> the Bowl
//   tab's 3/4 in bowl bit (1/4 in radius): Add, "In My bits" -> Done -> its Edit: its Diameter and Radius shown, NOT editable (a press on the field changes
//   nothing), the plain "Pre-programmed bit" line, its type shown (not offered) -> its cutting length and step depth typed, Save: stored, its sizes unchanged ->
//   New bit, Ball nose, 5 mm: saved -> its Edit: its diameter editable (typed 4.5, saved), its type shown, not offered.
// No console error / page exception. Screenshots .evidence/1112/ (the catalogue's tabs, the locked form, the user's bit's form).
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { listTabLive } from './bit-menu-1148.js'; // TASK 1148

const EVIDENCE_DIR = path.resolve('.evidence/1112');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const IN = (n) => n * 25.4;
const M = '#tool-table-modal';

/** ONE phase, on the desktop (1280 x 800, a mouse: `phone` false) or a phone (390 x 844, touch: `phone` true), in its own browser. */
export async function lockedBitsPhase(phone) {
  const cdp = await launchBrowser({ tag: '1112-lockedbits-' + (phone ? 'phone' : 'desktop'), width: 1280, height: 800 });
  if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); return false; }
  const { port, send, ws, evalJs, waitFor, waitForApp, navigate, close } = cdp;
  const problems = [];
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') problems.push('exception: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 400));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + JSON.stringify(m.params.args.map((a) => a.value ?? a.description)).slice(0, 400));
  });
  const touch = phone, sfx = phone ? '-phone' : '-desktop';
  const shot = async (name, sel, scale) => { // the element (clipped to the screen), at `scale` (legible)
    const clip = await evalJs(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();
      const x = Math.max(0, r.left - 4), y = Math.max(0, r.top - 4); return { x, y, width: Math.min(innerWidth, r.right + 4) - x, height: Math.min(innerHeight, r.bottom + 4) - y, scale: ${scale} }; })()`);
    const { data } = await send('Page.captureScreenshot', { format: 'png', clip });
    const file = path.join(EVIDENCE_DIR, `1112-${name}${sfx}.png`), buf = Buffer.from(data, 'base64');
    fs.writeFileSync(file, buf);
    console.log(`screenshot ${file} md5 ${crypto.createHash('md5').update(buf).digest('hex')}`);
  };
  const press = async (x, y) => {
    if (touch) { const finger = touchGestures(send, { id: 0 }); await finger.tap({ x, y }, 40); await sleep(350); return; }
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', clickCount: 0 });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(150);
  };
  const clickEl = async (sel) => {
    await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (e && e.scrollIntoView) e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); })()`);
    const p = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect();
      const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const hit = document.elementFromPoint(x, y);
      return { x, y, onTop: !!hit && (hit === e || e.contains(hit)) }; })()`);
    assert.ok(p && p.onTop, `${sel} is on screen and not covered: ${JSON.stringify(p)}`);
    await press(p.x, p.y);
  };
  // a real typing: the field tapped / clicked, its text selected, the keys' text inserted, then the field left (its change)
  const typeInto = async (sel, text) => {
    await clickEl(sel);
    await evalJs(`document.querySelector(${JSON.stringify(sel)}).select()`);
    await send('Input.insertText', { text });
    await evalJs(`document.querySelector(${JSON.stringify(sel)}).blur()`);
    await sleep(250);
  };
  const activeStage = () => evalJs(`(() => { const e = document.querySelector('.sk-sidebar-stage.active') || document.querySelector('.sk-header-tab.active'); return e ? e.dataset.tab : null; })()`);
  const openPrepare = async () => {
    for (let i = 0; i < 5 && await activeStage() !== 'prepare'; i++) {
      if (await evalJs(`!!document.querySelector('.sk-header-tab[data-tab="prepare"]') && document.querySelector('.sk-header-tab[data-tab="prepare"]').getBoundingClientRect().width > 0`)) await clickEl('.sk-header-tab[data-tab="prepare"]');
      else {
        if (!await evalJs(`document.querySelector('.sk-sidebar').classList.contains('open')`)) await clickEl(touch ? '.sk-sidebar-chevron' : '.sk-sidebar-btn');
        await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'the drawer opens'); await sleep(300);
        await clickEl('.sk-sidebar-stage[data-tab="prepare"]');
      }
      await sleep(400);
    }
    assert.strictEqual(await activeStage(), 'prepare', 'the Prepare stage');
  };
  const toolbarPick = async (id) => { // the operations toolbar's button (a phone: possibly in its section's dropdown)
    if (await evalJs(`!document.getElementById('${id}').hidden`)) { await clickEl(`#${id}`); return; }
    const sect = await evalJs(`document.getElementById('${id}').closest('.sk-ribbon-group').dataset.section`);
    await clickEl(`#prepare-ribbon .sk-ribbon-group[data-section="${sect}"] button.sk-ribbon-group-label`);
    await waitFor(`document.querySelector('.sk-ribbon-sect-menu').classList.contains('show')`, 'the section dropdown');
    await clickEl(`.sk-ribbon-sect-item[data-id="${id}"]`);
  };
  const stored = (id) => evalJs(`import('/apps/shaper/src/tool-table.js').then((m) => { const b = m.loadBits().find((x) => x.id === ${JSON.stringify(id)}); return b ? JSON.parse(JSON.stringify(b)) : null; })`);
  const near = (a, b) => Math.abs(a - b) < 1e-9;

  try {
    await resetBufferLive(cdp);
    if (phone) {
      await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    }
    await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000);
    await waitForApp('design-canvas'); await sleep(700);
    await evalJs(`import('/packages/core/settings-manager.js').then((m) => { m.default.set('DOC_UNIT', 'mm'); m.default.set('SHAPER_TOOL_TABLE', null, { persist: 'local' }); })`); // first use: the five inch end mills
    await openPrepare();
    await toolbarPick('op-tool-table');
    await waitFor(`document.getElementById('tool-table-modal').open`, 'My bits opens');
    // the catalogue leads
    const acts = await evalJs(`[...document.querySelectorAll('${M} .tt-list-actions button')].map((b) => [b.textContent, b.classList.contains('sync-btn-primary')])`);
    assert.deepStrictEqual(acts, [['Add from catalogue', true], ['New bit', false]], 'Add from catalogue first and primary, New bit second');
    // the catalogue's tabs
    await clickEl(`${M} .tt-catalogue-open`);
    await waitFor(`!document.querySelector('${M} .tt-catalogue').hidden`, 'the catalogue');
    const tabs = await evalJs(`[...document.querySelectorAll('${M} .tt-cat-tab')].map((b) => { const r = b.getBoundingClientRect(); return [b.dataset.type, b.textContent, Math.round(r.height)]; })`);
    assert.deepStrictEqual(tabs.map((x) => [x[0], x[1]]), [['endmill', 'End mill'], ['ballnose', 'Ball nose'], ['bowl', 'Bowl bit'], ['vbit', 'V-bit'], ['taperball', 'Tapered ball nose'], ['taperflat', 'Tapered end mill']], 'one tab per type, in the CUTTER_SHAPES order');
    const bar = await evalJs(`(() => { const e = document.querySelector('${M} .tt-cat-tabs'), r = e.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), w: innerWidth, scrollW: e.scrollWidth, clientW: e.clientWidth, overflowX: getComputedStyle(e).overflowX }; })()`);
    console.log(`${sfx}: tab heights ${JSON.stringify(tabs.map((x) => x[2]))}, the bar ${JSON.stringify(bar)}`);
    assert.ok(bar.left >= 0 && bar.right <= bar.w && bar.overflowX === 'auto', 'the tab bar stays on the screen and scrolls sideways (overflow-x auto)');
    if (phone) {
      assert.ok(tabs.every((x) => x[2] >= 44), 'phone: 44 px tabs');
      assert.ok(bar.scrollW > bar.clientW, 'phone: the six tabs do not fit: the bar scrolls sideways');
    }
    const CAT = await evalJs(`import('/apps/shaper/src/tool-table.js').then((m) => m.BIT_CATALOGUE.map((e) => [e.id, e.type]))`);
    for (const [type] of tabs) {
      await clickEl(`${M} .tt-cat-tab[data-type="${type}"]`);
      const rows = await evalJs(`[...document.querySelectorAll('${M} .tt-cat-row')].map((r) => r.dataset.cat)`);
      assert.deepStrictEqual(rows, CAT.filter((c) => c[1] === type).map((c) => c[0]), `the ${type} tab lists its type only (${rows.length})`);
      if (type === 'endmill' || type === 'vbit' || type === 'taperball') await shot(`catalogue-${type}`, `${M} .tt-card`, phone ? 2 : 1.5);
    }
    // Add from the Bowl tab
    await clickEl(`${M} .tt-cat-tab[data-type="bowl"]`);
    await shot('catalogue-bowl', `${M} .tt-card`, phone ? 2 : 1.5);
    await clickEl(`${M} .tt-cat-row[data-cat="cat-bowl-3-4in-1-4in"] .tt-cat-add`);
    await waitFor(`!!document.querySelector('${M} .tt-cat-row[data-cat="cat-bowl-3-4in-1-4in"] .tt-cat-in')`, 'the 3/4 in bowl bit: In My bits');
    const id = await evalJs(`import('/apps/shaper/src/tool-table.js').then((m) => m.loadBits().at(-1).id)`);
    const added = await stored(id);
    assert.deepStrictEqual([added.name, added.source, added.diameter, added.cornerRadius], ['3/4 in bowl bit, 1/4 in radius', { kind: 'catalogue', id: 'cat-bowl-3-4in-1-4in' }, IN(3 / 4), IN(1 / 4)], 'added: pre-programmed, its sizes the entry\'s');
    await clickEl(`${M} .tt-catalogue-done`);
    await waitFor(`!document.querySelector('${M} .tt-list').hidden`, 'Done: the list');
    // its Edit: the sizes locked
    await listTabLive({ evalJs, clickEl }, id); // TASK 1148: the list's tab of the bit's type
    await clickEl(`${M} .tt-row[data-bit="${id}"] .tt-edit`);
    await waitFor(`!document.querySelector('${M} .tt-form').hidden`, 'its form');
    const form = await evalJs(`({ sizes: [...document.querySelectorAll('${M} .tt-sizes .sync-field')].map((f) => [f.querySelector('label').textContent, f.querySelector('input').value, f.querySelector('input').disabled]),
      note: document.querySelector('${M} .tt-preset-note').hidden ? null : document.querySelector('${M} .tt-preset-note').textContent,
      type: [...document.querySelectorAll('${M} .tt-types .tt-type')].map((c) => [c.tagName, c.textContent]), typeHidden: document.querySelector('${M} .tt-type-field').hidden })`);
    assert.deepStrictEqual(form, { sizes: [['Diameter', '3/4', true], ['Radius', '1/4', true]], note: 'Pre-programmed bit: its size can’t be changed. Duplicate it to make your own.', type: [['SPAN', 'bowl bit']], typeHidden: false }, 'a pre-programmed bowl bit: Diameter and Radius shown, not editable, the plain line, its type shown only');
    await evalJs(`document.querySelector('${M} .tt-card').scrollTop = 0`); await sleep(200);
    await shot('locked-form', `${M} .tt-card`, phone ? 2 : 1.5);
    // a press on the locked Diameter: nothing to type in
    const dia = await evalJs(`(() => { const e = document.getElementById('tt-diameter'); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
    await press(dia.x, dia.y);
    await send('Input.insertText', { text: '1' });
    assert.deepStrictEqual(await evalJs(`[document.activeElement === document.getElementById('tt-diameter'), document.getElementById('tt-diameter').value]`), [false, '3/4'], 'pressed and typed on the locked Diameter: it takes no focus, its value stays');
    // its cutting length and step depth: typed, Save
    await typeInto('#tt-cutlength', '5/8');
    await typeInto('#tt-stepdepth', '1/8');
    await clickEl(`${M} .tt-save`);
    await waitFor(`!document.querySelector('${M} .tt-list').hidden`, 'saved: the list');
    const after = await stored(id);
    assert.ok(near(after.cutLength, IN(5 / 8)) && near(after.stepDepth, IN(1 / 8)) && near(after.diameter, IN(3 / 4)) && near(after.cornerRadius, IN(1 / 4)), `its cutting length and step depth saved, its sizes unchanged: ${JSON.stringify(after)}`);
    // New bit: a 5 mm ball nose (in no catalogue)
    await clickEl(`${M} .tt-add`);
    await waitFor(`!document.querySelector('${M} .tt-templates').hidden`, 'the templates');
    await clickEl(`${M} .tt-template[data-type="ballnose"]`);
    await waitFor(`!document.querySelector('${M} .tt-form').hidden`, 'the New bit form');
    await clickEl(`${M} .tt-unit-btn[data-unit="mm"]`);
    await typeInto('#tt-diameter', '5');
    assert.strictEqual(await evalJs(`document.getElementById('tt-name').value`), '5 mm ball nose', 'its suggested name');
    await clickEl(`${M} .tt-save`);
    await waitFor(`!document.querySelector('${M} .tt-list').hidden`, 'the New bit saved');
    const five = await evalJs(`import('/apps/shaper/src/tool-table.js').then((m) => JSON.parse(JSON.stringify(m.loadBits().find((b) => b.name === '5 mm ball nose') || null)))`);
    assert.ok(five && five.type === 'ballnose' && five.diameter === 5 && !five.source, 'New bit: a 5 mm ball nose, the user\'s own: ' + JSON.stringify(five));
    // its Edit: everything editable but its type
    await listTabLive({ evalJs, clickEl }, five.id); // TASK 1148
    await clickEl(`${M} .tt-row[data-bit="${five.id}"] .tt-edit`);
    await waitFor(`!document.querySelector('${M} .tt-form').hidden`, 'its form');
    assert.deepStrictEqual(await evalJs(`[document.getElementById('tt-diameter').disabled, document.querySelector('${M} .tt-preset-note').hidden, [...document.querySelectorAll('${M} .tt-types button')].length, document.querySelector('${M} .tt-types .tt-type').textContent]`), [false, true, 0, 'ball nose'], 'the user\'s bit: its diameter editable, no line, its type shown only');
    await evalJs(`document.querySelector('${M} .tt-card').scrollTop = 0`); await sleep(200);
    await shot('own-form', `${M} .tt-card`, phone ? 2 : 1.5);
    await typeInto('#tt-diameter', '4.5');
    await clickEl(`${M} .tt-save`);
    await waitFor(`!document.querySelector('${M} .tt-list').hidden`, 'saved');
    assert.strictEqual((await stored(five.id)).diameter, 4.5, 'its diameter changed and saved');
    await shot('list', `${M} .tt-card`, phone ? 2 : 1.5);
    await clickEl(`${M} .tt-close`);
    await waitFor(`!document.getElementById('tool-table-modal').open`, 'My bits closes');
    assert.deepStrictEqual(problems, [], 'no console error / page exception');
    console.log(`locked-bits-1112-${phone ? 'phone' : 'desktop'}-live.test.js: ok`);
    return true;
  } finally {
    await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('SHAPER_TOOL_TABLE', null, { persist: 'local' }))`).catch((e) => console.warn('reset the table:', e.message));
    await close();
  }
}
