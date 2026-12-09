// tests/bit-step-1104-live.js (outside tests/helpers: a helper there makes every live test a merge-gate pick) — TASK 1104 (owner 2026-12-03: "For roughing it should be using a bit's default") in the real Shaper page, one phase per file
// (tests/bit-step-1104-desktop-live.test.js: 1280 x 800, a real mouse; tests/bit-step-1104-phone-live.test.js: 390 x 844, real touch, tests/helpers/touch-gestures.js), mm:
//   a dome STL (a relief, TASK 1078: no operation) + its Roughing and a Contour added the user's way; My bits (the toolbar's Tools button): the 1/4 in end mill's
//   Step depth typed 1/16 (the field, its placeholder "= diameter (1/4)" while empty), Save (no question: no operation uses it) -> the Contour card picks it: its fine
//   step unchanged -> the Roughing card picks it: its Step depth row shows 0.5 mm (TASK 1124: a relief: the smaller of 1/16 in and 0.5 mm); then the 1/8 in end mill (none set): 0.5 mm too; OK ->
//   the footer's Undo: the bit and the step depth back together (one step), Redo: both again -> a step depth typed on the card (2 mm), OK -> My bits: that bit's
//   diameter changed, Save, the question's Update: the Roughing's bit takes the new diameter, its Step depth stays 2 mm.
// TASK 1112 adapted: the 1/8 in end mill is the user's OWN bit (id my-1-8in: a default bit's diameter is fixed now), so its diameter can still change at the end.
// No console error / page exception. Screenshots .evidence/1104/ (My bits' field, the Roughing's Step depth row before and after the pick).
import assert from 'node:assert';
import { assertPassesFirst } from './passes-first-1172.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import * as M from './helpers/stl-mesh.js';
import { openOpLive, okLive } from './helpers/prepare-open-live.js';
import { addOnReliefLive } from './helpers/relief-op-1078-live.js';
import { bitTabLive, listTabLive } from './bit-menu-1148.js'; // TASK 1148

const EVIDENCE_DIR = path.resolve('.evidence/1104');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const IN = (n) => n * 25.4;

/** ONE phase, on the desktop (1280 x 800, a mouse: `phone` false) or a phone (390 x 844, touch: `phone` true), in its own browser. */
export async function bitStepPhase(phone) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1104-'));
  const STL = path.join(tmp, 'dome.stl');
  fs.writeFileSync(STL, M.binaryStl(M.dome(14, 16, 48)));
  const cdp = await launchBrowser({ tag: '1104-bitstep-' + (phone ? 'phone' : 'desktop'), width: 1280, height: 800 });
  if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); return false; }
  const { port, send, once, ws, evalJs, waitFor, waitForApp, navigate, close } = cdp;
  const problems = [];
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') problems.push('exception: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 400));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + JSON.stringify(m.params.args.map((a) => a.value ?? a.description)).slice(0, 400));
  });
  const touch = phone, sfx = phone ? '-phone' : '-desktop';
  const shot = async (name, sels, scale) => {
    const clip = await evalJs(`(() => { const rs = ${JSON.stringify([].concat(sels))}.map((q) => document.querySelector(q)).filter(Boolean).map((e) => e.getBoundingClientRect());
      const x = Math.max(0, Math.min(...rs.map((r) => r.left)) - 8), y = Math.max(0, Math.min(...rs.map((r) => r.top)) - 8);
      return { x, y, width: Math.min(innerWidth, Math.max(...rs.map((r) => r.right)) + 8) - x, height: Math.min(innerHeight, Math.max(...rs.map((r) => r.bottom)) + 8) - y, scale: ${scale} }; })()`);
    const { data } = await send('Page.captureScreenshot', { format: 'png', clip });
    const file = path.join(EVIDENCE_DIR, `1104-${name}${sfx}.png`), buf = Buffer.from(data, 'base64');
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
    await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (e && e.scrollIntoView) e.scrollIntoView({ block: 'nearest' }); })()`);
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
  const t = { evalJs, waitFor, clickEl };
  const opOf = (type) => evalJs(`import('/apps/shaper/src/operations-store.js').then((m) => m.storeOps().find((o) => o.type === ${JSON.stringify(type)}).id)`);
  const recOf = (id) => evalJs(`import('/apps/shaper/src/operations-store.js').then((m) => { const s = m.storeOps().find((o) => o.id === ${JSON.stringify(id)}).settings; return { bitId: s.bitId ?? null, toolDia: s.toolDia, stepDepth: s.stepDepth }; })`);
  const openStl = async () => {
    await evalJs('delete window.showOpenFilePicker');
    await send('DOM.getDocument', { depth: 0 });
    await send('Page.setInterceptFileChooserDialog', { enabled: true });
    await clickEl(touch ? '.sk-sidebar-chevron' : '.sk-sidebar-btn');
    await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'the drawer opens'); await sleep(300);
    const chooser = once('Page.fileChooserOpened');
    await clickEl('[data-action="open-stl"]');
    const ch = await Promise.race([chooser, sleep(5000).then(() => null)]);
    assert.ok(ch, 'the file chooser opened');
    await send('DOM.setFileInputFiles', { files: [STL], backendNodeId: ch.backendNodeId });
    await waitFor(`!document.getElementById('view-prepare').hidden && document.getElementById('prepare-notice').textContent.includes(': a relief, ')`, 'the import notice', 120000);
    await waitFor(`document.getElementById('prepare-notice').hidden`, 'the import notice gone', 10000);
  };
  const toolbarPick = async (id) => { // the operations toolbar's button (a phone: possibly in its section's dropdown)
    if (await evalJs(`!document.getElementById('${id}').hidden`)) { await clickEl(`#${id}`); return; }
    const sect = await evalJs(`document.getElementById('${id}').closest('.sk-ribbon-group').dataset.section`);
    await clickEl(`#prepare-ribbon .sk-ribbon-group[data-section="${sect}"] button.sk-ribbon-group-label`);
    await waitFor(`document.querySelector('.sk-ribbon-sect-menu').classList.contains('show')`, 'the section dropdown');
    await clickEl(`.sk-ribbon-sect-item[data-id="${id}"]`);
  };
  const cardTab = async (tab) => { if (await evalJs(`!!document.querySelector('.cut-tab[data-tab="${tab}"]') && !document.querySelector('.cut-tabs').hidden`)) await clickEl(`.cut-tab[data-tab="${tab}"]`); };
  const pickBit = async (id, name) => {
    await cardTab('tool');
    await clickEl('#prepare-panel .cut-bit-trigger');
    await waitFor(`!document.querySelector('.cut-bit-pop').hidden`, 'the Bit menu');
    await bitTabLive({ evalJs, clickEl }, id); // TASK 1148: the bit's type tab
    await clickEl(`.cut-bit-opt[data-bit="${id}"]`);
    await waitFor(`document.querySelector('.cut-bit-cur').textContent === ${JSON.stringify(name)}`, `the card names ${name}`);
  };
  // TASK 1172 (owner ruling): the Step depth is on the Passes tab, its first row (then Stock to leave: sides, floor); 1153 PART 3 had it on the Tool tab, under the Tool row
  const stepShown = async () => { await cardTab('passes'); await assertPassesFirst(evalJs, 'the Step depth row'); return evalJs(`document.querySelector('#prepare-panel .cut-step-depth').value`); };
  const stepRowShot = async (name) => { // the card's Bit row (its tool tab), then its Step depth row (TASK 1172: the Passes tab's first row): two pictures of the card
    await cardTab('tool');
    await evalJs(`document.querySelector('#prepare-panel .cut-row[data-row="bit"]').scrollIntoView({ block: 'center' })`); await sleep(250);
    await shot(name + '-bit', '#prepare-panel .cut-row[data-row="bit"]', 2);
    await cardTab('passes') /* TASK 1172: the Step depth is the Passes tab's first row */;
    // the row's top just under the tabs (the desktop card's rows box is short: its scrolling box is the row's nearest scrolled ancestor)
    await evalJs(`(() => { const row = document.querySelector('#prepare-panel .cut-row[data-row="stepDepth"]'), tabs = document.querySelector('#prepare-panel .cut-tabs'); let box = row.parentElement;
      while (box && !(box.scrollHeight > box.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
      if (box) box.scrollTop += row.getBoundingClientRect().top - tabs.getBoundingClientRect().bottom - 16; })()`); await sleep(250);
    await shot(name + '-step', ['#prepare-panel .cut-tabs', '#prepare-panel .cut-row[data-row="stepDepth"]'], 2);
  };
  const myBits = async () => {
    await toolbarPick('op-tool-table');
    await waitFor(`document.getElementById('tool-table-modal').open`, 'My bits opens');
  };
  const closeMyBits = async () => {
    await clickEl('#tool-table-modal .tt-close');
    await waitFor(`!document.getElementById('tool-table-modal').open`, 'My bits closes');
  };
  const editBit = async (id) => {
    await listTabLive({ evalJs, clickEl }, id); // TASK 1148: the list's tab of the bit's type
    await clickEl(`#tool-table-modal .tt-row[data-bit="${id}"] .tt-edit`);
    await waitFor(`!document.querySelector('#tool-table-modal .tt-form').hidden`, 'the bit\'s form');
  };

  try {
    await resetBufferLive(cdp);
    if (phone) {
      await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    }
    await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000);
    await waitForApp('design-canvas'); await sleep(700);
    await evalJs(`import('/packages/core/settings-manager.js').then((m) => { m.default.set('DOC_UNIT', 'mm'); m.default.set('SHAPER_TOOL_TABLE', null, { persist: 'local' }); })`); // first use: the five inch end mills
    // TASK 1112: the 1/8 in end mill is the user's OWN (its diameter changes at the end; a default bit's is fixed)
    await evalJs(`import('/apps/shaper/src/tool-table.js').then((T) => T.saveBits(T.loadBits().map((b) => (b.id === 'em-1-8in' ? { id: 'my-1-8in', name: b.name, type: b.type, unit: b.unit, diameter: b.diameter } : b))))`);
    await openStl();
    await addOnReliefLive(t, 'roughing', null, { bit: false }); // TASK 1111: no bit picked (the test reads them as made)
    await addOnReliefLive(t, 'contour', null, { bit: false });
    const R = await opOf('roughing'), C = await opOf('contour');
    const r0 = await recOf(R), c0 = await recOf(C);
    assert.ok(r0.stepDepth > 0 && c0.stepDepth > 0 && r0.bitId === null, `the Roughing and the Contour start with their own step depth: ${JSON.stringify([r0, c0])}`);

    // My bits: the 1/4 in end mill's Step depth (empty: "= diameter (1/4)"), typed 1/16, Save
    await myBits();
    await editBit('em-1-4in');
    const empty = await evalJs(`(() => { const i = document.getElementById('tt-stepdepth'); return { label: document.querySelector('label[for="tt-stepdepth"]').textContent, value: i.value, placeholder: i.placeholder, unit: i.parentElement.querySelector('.tt-unit').textContent }; })()`);
    assert.deepStrictEqual(empty, { label: 'Step depth', value: '', placeholder: '= diameter (1/4)', unit: 'in' }, 'the field, empty: its placeholder says the diameter');
    await evalJs(`document.getElementById('tt-stepdepth').scrollIntoView({ block: 'center' })`); await sleep(250); // a phone's form scrolls: the field in view
    await shot('mybits-empty', ['#tool-table-modal .tt-sizes', '#tool-table-modal label[for="tt-stepdepth"]', '#tt-stepdepth'], phone ? 2 : 1.5);
    await typeInto('#tt-stepdepth', '1/16');
    await shot('mybits-set', ['#tool-table-modal .tt-sizes', '#tool-table-modal label[for="tt-stepdepth"]', '#tt-stepdepth'], phone ? 2 : 1.5);
    await clickEl('#tool-table-modal .tt-save');
    await waitFor(`!document.querySelector('#tool-table-modal .tt-list').hidden`, 'saved: back to the list (no operation uses it: no question)');
    const saved = await evalJs(`import('/apps/shaper/src/tool-table.js').then((m) => m.loadBits().find((b) => b.id === 'em-1-4in').stepDepth)`);
    assert.ok(Math.abs(saved - IN(1 / 16)) < 1e-9, `saved: 1/16 in in base mm (${saved})`);
    await closeMyBits();

    // the Contour picks it: its fine step unchanged
    await openOpLive(t, C);
    await pickBit('em-1-4in', '1/4 in end mill');
    assert.deepStrictEqual(await recOf(C), { bitId: 'em-1-4in', toolDia: IN(1 / 4), stepDepth: c0.stepDepth }, 'the Contour: the bit, its own fine step');
    await okLive(t);

    // the Roughing: before / after the pick
    await openOpLive(t, R);
    assert.strictEqual(await stepShown(), '1', 'before the pick: the Roughing\'s Step depth 1 mm');
    await stepRowShot('roughing-before');
    await pickBit('em-1-4in', '1/4 in end mill');
    // TASK 1124: the dome is a RELIEF: a Roughing's picked step is no deeper than 0.5 mm there (#core RELIEF_ROUGH; the bit's own step: tests/bit-step-1104-node.test.js)
    assert.deepStrictEqual(await recOf(R), { bitId: 'em-1-4in', toolDia: IN(1 / 4), stepDepth: Math.min(IN(1 / 16), 0.5) }, 'the Roughing (a relief) picks the 1/4 in end mill: its Step depth = the smaller of the bit\'s (1/16 in) and 0.5 mm');
    assert.strictEqual(await stepShown(), '0.5', 'the card\'s Step depth row shows it');
    await stepRowShot('roughing-after-bit-step');
    await pickBit('my-1-8in', '1/8 in end mill');
    assert.deepStrictEqual(await recOf(R), { bitId: 'my-1-8in', toolDia: IN(1 / 8), stepDepth: Math.min(IN(1 / 8), 0.5) }, 'the 1/8 in end mill (no step depth set): its diameter, on the relief no deeper than 0.5 mm (TASK 1124)');
    assert.strictEqual(await stepShown(), '0.5', 'the card shows it');
    await stepRowShot('roughing-after-diameter');
    await okLive(t);

    // the footer's Undo: the bit and the step depth back together; Redo: both again
    await clickEl('#btn-undo');
    await waitFor(`import('/apps/shaper/src/operations-store.js').then((m) => !m.storeOps().find((o) => o.id === ${JSON.stringify(R)}).settings.bitId)`, 'Undo: the bit gone');
    assert.deepStrictEqual(await recOf(R), r0, 'one Undo: the bit and the step depth as before');
    await clickEl('#btn-redo');
    await waitFor(`import('/apps/shaper/src/operations-store.js').then((m) => m.storeOps().find((o) => o.id === ${JSON.stringify(R)}).settings.bitId === 'my-1-8in')`, 'Redo: the bit back');
    assert.deepStrictEqual(await recOf(R), { bitId: 'my-1-8in', toolDia: IN(1 / 8), stepDepth: Math.min(IN(1 / 8), 0.5) }, 'Redo: both again');
    assert.strictEqual((await recOf(C)).stepDepth, c0.stepDepth, 'the Contour\'s step: untouched throughout');

    // a step depth typed after the pick: kept; then My bits' Update (the bit's diameter changed) leaves it alone
    await openOpLive(t, R);
    await cardTab('passes'); await assertPassesFirst(evalJs, 'typing a step depth') /* TASK 1172: the Step depth is the Passes tab's first row */;
    await typeInto('#prepare-panel .cut-step-depth', '2');
    assert.deepStrictEqual(await recOf(R), { bitId: 'my-1-8in', toolDia: IN(1 / 8), stepDepth: 2 }, 'typed 2 mm after the pick: kept, the bit stays');
    await okLive(t);
    await myBits();
    await editBit('my-1-8in');
    await typeInto('#tt-diameter', '3/16');
    await clickEl('#tool-table-modal .tt-save');
    await waitFor(`!document.querySelector('#tool-table-modal .tt-copies').hidden`, 'the question after the save');
    assert.strictEqual(await evalJs(`document.querySelector('#tool-table-modal .tt-copies-text').textContent`), '1 operation in this design uses this bit. Update it to the new settings?', 'the Roughing uses it: the question');
    await clickEl('#tool-table-modal .tt-copies-update');
    await waitFor(`import('/apps/shaper/src/operations-store.js').then((m) => Math.abs(m.storeOps().find((o) => o.id === ${JSON.stringify(R)}).settings.toolDia - ${IN(3 / 16)}) < 1e-9)`, 'Update: the new diameter');
    await closeMyBits();
    assert.deepStrictEqual(await recOf(R), { bitId: 'my-1-8in', toolDia: IN(3 / 16), stepDepth: 2 }, 'My bits\' Update: the new diameter, the Step depth left at 2 mm');
    await openOpLive(t, R);
    assert.strictEqual(await stepShown(), '2', 'the card: Step depth 2 mm');
    await clickEl('#prepare-panel .cut-cancel'); await sleep(300);

    assert.deepStrictEqual(problems, [], 'no console error / page exception');
    console.log(`bit-step-1104-${phone ? 'phone' : 'desktop'}-live.test.js: ok`);
  } finally {
    await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('SHAPER_TOOL_TABLE', null, { persist: 'local' }))`).catch((e) => console.warn('reset the table:', e.message));
    await close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return true;
}
