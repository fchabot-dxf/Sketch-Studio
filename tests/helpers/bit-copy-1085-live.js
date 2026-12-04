// tests/helpers/bit-copy-1085-live.js — TASK 1085 (TASK 1088: was tests/bit-copy-1085-live.test.js, ~82 s alone; now tests/bit-copy-1085-desktop-live.test.js and
// -phone-live.test.js, every check unchanged) (BUG-730, the owner's case: "I changed the cutters to ballnose, I just didn't change the name") in the real Shaper page,
// real mouse (DESKTOP 1280 x 800) then real touch (PHONE 390 x 844, tests/helpers/touch-gestures.js), mm:
//   a dome STL (a relief, TASK 1078: no operation) + its Roughing and a Contour added the user's way (the part picked, the operations toolbar, OK); both pick "1/8 in end mill" in their card's Bit row; My bits (the toolbar's
//   Tools button): that bit's type changed to ball nose, Save -> the question "2 operations in this design use this bit. Update them to the new settings?" ->
//   Keep their copy: both list rows carry the changed-bit mark, both cards say "Changed in My bits" with Update, the copies are still end mills, the 3D Review as
//   before -> the Contour card's Update: its Cutter shape row says ball nose, the line is gone, OK -> its row unmarked, the Roughing's still marked; the 3D Review's
//   groove is rounded (the carved height grid along the dome's slope falls between the end mill's 0.25 mm terraces; the Contour's 3D items carry the ball nose).
// No console error / page exception. Screenshots .evidence/1085/ (the question, the marks, the cards, the 3D kept vs updated).
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchBrowser, sleep } from './cdp-browser.js';
import { touchGestures } from './touch-gestures.js';
import { resetBufferLive } from './reset-buffer.js';
import * as M from './stl-mesh.js';
import { openOpLive, okLive } from './prepare-open-live.js';
import { REVIEW_BUILT, REVIEW_BUILD } from './review-built.js';
import { addOnReliefLive } from './relief-op-1078-live.js'; // TASK 1078: an opened relief has no operation
import { showRowLive } from '../card-tab-1107.js'; // TASK 1107: every operation card is tabbed (a row's tab pressed first, as a user does)

const EVIDENCE_DIR = path.resolve('.evidence/1085');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1085-'));
const STL = path.join(tmp, 'dome.stl');
fs.writeFileSync(STL, M.binaryStl(M.dome(14, 16, 48)));

/** ONE phase, on the desktop (1280 x 800, a mouse: `phone` false) or a phone (390 x 844, touch: `phone` true), in its own browser. */
export async function bitCopyPhase(phone) {
  const cdp = await launchBrowser({ tag: '1085-bitcopy-' + (phone ? 'phone' : 'desktop'), width: 1280, height: 800, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); return false; }
  const { port, send, once, ws, evalJs, waitFor, waitForApp, navigate, close } = cdp;
  const problems = [];
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') problems.push('exception: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 400));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + JSON.stringify(m.params.args.map((a) => a.value ?? a.description)).slice(0, 400));
  });
  let touch = false, sfx = '';
  const shot = async (name, sels = null, scale = 1) => {
    let clip = null;
    if (sels) clip = await evalJs(`(() => { const rs = ${JSON.stringify([].concat(sels))}.map((q) => document.querySelector(q)).filter(Boolean).map((e) => e.getBoundingClientRect());
      const x = Math.max(0, Math.min(...rs.map((r) => r.left)) - 8), y = Math.max(0, Math.min(...rs.map((r) => r.top)) - 8);
      return { x, y, width: Math.min(innerWidth, Math.max(...rs.map((r) => r.right)) + 8) - x, height: Math.min(innerHeight, Math.max(...rs.map((r) => r.bottom)) + 8) - y, scale: ${scale} }; })()`);
    const { data } = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip } : {}) });
    const file = path.join(EVIDENCE_DIR, `1085-${name}${sfx}.png`);
    fs.writeFileSync(file, Buffer.from(data, 'base64'));
    console.log('screenshot ' + file);
  };
  const press = async (x, y) => {
    if (touch) { const finger = touchGestures(send, { id: 0 }); await finger.tap({ x, y }, 40); await sleep(350); return; }
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', clickCount: 0 });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(150);
  };
  const clickEl = async (sel) => {
    await showRowLive({ evalJs, clickEl }, sel); // TASK 1107: a row of the card on another tab: its tab pressed first
    await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (e && e.scrollIntoView) e.scrollIntoView({ block: 'nearest' }); })()`);
    const p = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect();
      const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const hit = document.elementFromPoint(x, y);
      return { x, y, onTop: !!hit && (hit === e || e.contains(hit)) }; })()`);
    assert.ok(p && p.onTop, `${sel} is on screen and not covered: ${JSON.stringify(p)}`);
    await press(p.x, p.y);
  };
  const t = { evalJs, waitFor, clickEl };
  const opOf = (type) => evalJs(`import('/apps/shaper/src/operations-store.js').then((m) => m.storeOps().find((o) => o.type === ${JSON.stringify(type)}).id)`);
  const recOf = (id) => evalJs(`import('/apps/shaper/src/operations-store.js').then((m) => { const s = m.storeOps().find((o) => o.id === ${JSON.stringify(id)}).settings; return { bitId: s.bitId, bitName: s.bitName, cutterShape: s.cutterShape, toolDia: s.toolDia }; })`);
  const marks = () => evalJs(`[...document.querySelectorAll('#prepare-ops .ops-row')].map((r) => [r.dataset.id, !!r.querySelector('.ops-bit-changed')])`);
  const openStage = async (id) => { // desktop: the header's stage tab; a phone: the drawer's stage button
    if (touch) { await clickEl('.sk-sidebar-chevron'); await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'the drawer opens'); await sleep(300); await clickEl(`.sk-sidebar-stage[data-tab="${id}"]`); }
    else await clickEl(`.sk-header-tab[data-tab="${id}"]`);
    await waitFor(`!document.getElementById('view-${id}').hidden`, `the ${id} stage`);
  };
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
  const toolTab = async () => { if (await evalJs(`!!document.querySelector('.cut-tab[data-tab="tool"]') && !document.querySelector('.cut-tabs').hidden`)) await clickEl('.cut-tab[data-tab="tool"]'); };
  const pickBit = async (id) => {
    await toolTab();
    await clickEl('#prepare-panel .cut-bit-trigger');
    await waitFor(`!document.querySelector('.cut-bit-pop').hidden`, 'the Bit menu');
    await clickEl(`.cut-bit-opt[data-bit="${id}"]`);
    await waitFor(`document.querySelector('.cut-bit-cur').textContent === '1/8 in end mill'`, 'the card names the picked bit');
  };
  const bitRow = () => evalJs(`({ bit: document.querySelector('.cut-bit-cur').textContent, shape: document.querySelector('.cut-bit-line').textContent, /* TASK 1111: the line under the Tool menu (no Cutter shape row) */ changed: !document.querySelector('.cut-bit-changed').hidden, line: document.querySelector('.cut-bit-changed').textContent })`);
  const rowInView = async (sel) => { // the card's rows scrolled so the element `sel` ends at their bottom (the card's rows scroll in a short box on the desktop)
    await evalJs(`(() => { const rows = document.querySelector('#prepare-panel .cut-rows'), e = rows.querySelector(${JSON.stringify(sel)}); rows.scrollTop += e.getBoundingClientRect().bottom - rows.getBoundingClientRect().bottom + 4; })()`);
    await sleep(250);
  };
  const listOpen = async () => { if (await evalJs(`document.querySelector('#prepare-ops .ops-body').hidden`)) { await clickEl('#prepare-ops .ops-head'); await sleep(300); } };
  const listFold = async () => { if (touch && !await evalJs(`document.querySelector('#prepare-ops .ops-body').hidden`)) { await clickEl('#prepare-ops .ops-head'); await sleep(300); } };
  const review = async (what) => {
    await openStage('review');
    await waitFor(REVIEW_BUILT, what + ': the 3D built', 240000);
    await sleep(800);
    const b = await evalJs(REVIEW_BUILD);
    const items = await evalJs(`Promise.all([import('/apps/shaper/src/cut-plan.js')]).then(([c]) => [...new Set(c.planReliefItems(window.__designController.state, { ticked: true }).map((it) => it.opId + ':' + it.shape.cutterShape))])`);
    // the carved wood the 3D draws (TASK 1084: #core relief-model buildRelief's height grid, from the page's own plan items and stock), sampled along a radius of the dome
    // from its apex: on the slope, an end mill leaves only the Contour's 0.25 mm terraces (every depth a multiple of 0.25); a ball nose's rounded grooves fall between them
    const prof = await evalJs(`Promise.all([import('/apps/shaper/src/cut-plan.js'), import('/packages/core/relief-model.js'), import('/apps/shaper/src/stock.js')]).then(([c, r, s]) => {
      const st = window.__designController.state, rel = r.buildRelief({ stock: s.resolveStock(st).stock, items: c.planReliefItems(st, { ticked: true }) }), g = rel.grid;
      const cx = (rel.stockBox.minX + rel.stockBox.maxX) / 2, cy = (rel.stockBox.minY + rel.stockBox.maxY) / 2, d = [];
      for (let x = 0; x <= 16; x += g.dx) d.push(-g.h[g.idx(Math.round((cx + x - g.x0) / g.dx), Math.round((cy - g.y0) / g.dy))]);
      const slope = d.filter((v) => v > 0.01 && v < 13.9);
      return { slope: slope.length, offTerrace: slope.filter((v) => Math.abs(v / 0.25 - Math.round(v / 0.25)) > 0.04).length }; })`);
    console.log(`${what}${sfx}: 3D levels ${b.levels}, triangles ${b.triangles}, items ${JSON.stringify(items)}, the dome's slope: ${prof.offTerrace} of ${prof.slope} samples between the 0.25 mm terraces`);
    // the view Reset, then zoomed onto the dome (the board's centre; the wheel zooms toward the pointer), the same for both shots
    await clickEl('#review-reset'); await sleep(400);
    const c = await evalJs(`import('/apps/shaper/src/main.js').then((m) => { const v = m.currentReviewView(), b = v.inspect().box, r = document.getElementById('review-canvas-host').getBoundingClientRect();
      const p = v.screenOf([(b.minX + b.maxX) / 2, 0, (b.minZ + b.maxZ) / 2]); return { x: Math.round(r.left + p.x), y: Math.round(r.top + p.y) }; })`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c.x, y: c.y, button: 'none', clickCount: 0 });
    for (let i = 0; i < 16; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: c.x, y: c.y, deltaX: 0, deltaY: -240 }); await sleep(120); }
    await sleep(1000);
    return { levels: b.levels, items, prof };
  };

  async function phase(phone) {
    touch = phone; sfx = phone ? '-phone' : '';
    await resetBufferLive(cdp);
    if (phone) {
      await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    }
    await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000);
    await waitForApp('design-canvas'); await sleep(700);
    await evalJs(`import('/packages/core/settings-manager.js').then((m) => { m.default.set('DOC_UNIT', 'mm'); m.default.set('SHAPER_TOOL_TABLE', null, { persist: 'local' }); })`); // first use: the five inch end mills
    await openStl();
    // TASK 1078: the part comes in with no operation: its Roughing and a Contour are added the user's way (the part picked, the toolbar's button, OK: tests/relief-op-1078.js)
    await addOnReliefLive(t, 'roughing');
    await addOnReliefLive(t, 'contour');
    const R = await opOf('roughing'), C = await opOf('contour');
    for (const id of [C, R]) { await openOpLive(t, id); await pickBit('em-1-8in'); await okLive(t); } // both pick 1/8 in end mill
    assert.deepStrictEqual([await recOf(R), await recOf(C)], [{ bitId: 'em-1-8in', bitName: '1/8 in end mill', cutterShape: 'endmill', toolDia: 3.175 }, { bitId: 'em-1-8in', bitName: '1/8 in end mill', cutterShape: 'endmill', toolDia: 3.175 }], 'both picked the bit');
    await listOpen();
    assert.deepStrictEqual(await marks(), [[R, false], [C, false]], 'just picked: no row mark');
    await listFold();
    // My bits: the bit's TYPE -> ball nose, Save: the question
    await toolbarPick('op-tool-table');
    await waitFor(`document.getElementById('tool-table-modal').open`, 'My bits opens');
    await clickEl('#tool-table-modal .tt-row[data-bit="em-1-8in"] .tt-edit');
    await waitFor(`!document.querySelector('#tool-table-modal .tt-form').hidden`, 'the bit\'s form');
    await clickEl('#tool-table-modal .tt-type[data-type="ballnose"]');
    await clickEl('#tool-table-modal .tt-save');
    await waitFor(`!document.querySelector('#tool-table-modal .tt-copies').hidden`, 'the question after the save');
    const ask = await evalJs(`[...document.querySelectorAll('#tool-table-modal .tt-copies-text, #tool-table-modal .tt-copies button')].map((e) => e.textContent)`);
    assert.deepStrictEqual(ask, ['2 operations in this design use this bit. Update them to the new settings?', 'Keep their copy', 'Update'], 'the question and its two answers');
    assert.ok(await evalJs(`document.querySelector('#tool-table-modal .tt-list').hidden`), 'in place of the list');
    await shot('question', '#tool-table-modal .tt-card', phone ? 2 : 1.5);
    // KEEP their copy
    await clickEl('#tool-table-modal .tt-copies-keep');
    await waitFor(`!document.querySelector('#tool-table-modal .tt-list').hidden`, 'Keep: back to the list');
    assert.ok(await evalJs(`document.querySelector('#tool-table-modal .tt-row[data-bit="em-1-8in"] .tt-row-size').textContent.startsWith('ball nose')`), 'My bits: the bit is a ball nose now');
    await clickEl('#tool-table-modal .tt-close');
    await waitFor(`!document.getElementById('tool-table-modal').open`, 'My bits closes');
    assert.deepStrictEqual([(await recOf(R)).cutterShape, (await recOf(C)).cutterShape], ['endmill', 'endmill'], 'Keep: both copies unchanged');
    await listOpen();
    await waitFor(`document.querySelectorAll('#prepare-ops .ops-row .ops-bit-changed').length === 2`, 'both rows marked');
    assert.deepStrictEqual(await marks(), [[R, true], [C, true]], 'both list rows carry the changed-bit mark');
    assert.strictEqual(await evalJs(`document.querySelector('#prepare-ops .ops-bit-changed').dataset.hint`), 'bitChanged', 'the mark\'s tooltip: the card\'s words');
    await shot('list-marks', '#prepare-ops', 2);
    await listFold();
    for (const [id, name] of [[R, 'roughing'], [C, 'contour']]) {
      await openOpLive(t, id);
      await toolTab();
      assert.deepStrictEqual(await bitRow(), { bit: '1/8 in end mill', shape: '', changed: true, line: 'Changed in My bitsUpdate' } /* TASK 1111: its copy, an end mill its name says */, `the ${name} card: Changed in My bits + Update`);
      await rowInView('.cut-row[data-row="bit"]'); // the bit's name and its Changed line
      await shot(`card-changed-${name}`, phone ? '#prepare-panel' : '#prepare-panel .cut-rows', 2);
      if (id === R) { await clickEl('#prepare-panel .cut-cancel'); await sleep(300); }
    }
    const kept = await review('kept');
    assert.ok(kept.items.every((x) => x.endsWith(':endmill')), 'kept: the 3D cuts with the end mill copies');
    await shot('3d-kept', '#review-canvas-host', 1);
    // the Contour card's UPDATE
    await openStage('prepare');
    await openOpLive(t, C);
    await toolTab();
    await clickEl('#prepare-panel .cut-bit-update');
    await waitFor(`document.querySelector('.cut-bit-line').textContent === 'Ball nose'`, 'Update: the line under the Tool menu says Ball nose (TASK 1111: no Cutter shape row)');
    assert.deepStrictEqual(await bitRow(), { bit: '1/8 in end mill', shape: 'Ball nose', changed: false, line: 'Changed in My bitsUpdate' } /* TASK 1111: the line says the type its name does not */, 'Update: ball nose, the Changed line gone');
    await rowInView('.cut-row[data-row="bit"]'); // no Changed line any more
    await shot('card-updated-contour', phone ? '#prepare-panel' : '#prepare-panel .cut-rows', 2);
    // (TASK 1111: no Cutter shape row any more: the line under the Tool menu, in the shot above, says Ball nose)
    await okLive(t);
    assert.deepStrictEqual([(await recOf(R)).cutterShape, (await recOf(C)).cutterShape], ['endmill', 'ballnose'], 'only the Contour took the new copy');
    await listOpen();
    await waitFor(`document.querySelectorAll('#prepare-ops .ops-row .ops-bit-changed').length === 1`, 'one row marked');
    assert.deepStrictEqual(await marks(), [[R, true], [C, false]], 'the Contour\'s row unmarked, the Roughing\'s still marked');
    await shot('list-after-update', '#prepare-ops', 2);
    await listFold();
    const upd = await review('updated');
    assert.ok(upd.items.includes(`${C}:ballnose`) && upd.items.includes(`${R}:endmill`), 'the 3D: the Contour cuts with the ball nose');
    assert.ok(kept.prof.offTerrace <= 0.2 * kept.prof.slope && upd.prof.offTerrace >= 0.6 * upd.prof.slope, `the 3D groove is rounded: samples of the dome's slope between the end mill's 0.25 mm terraces ${kept.prof.offTerrace}/${kept.prof.slope} -> ${upd.prof.offTerrace}/${upd.prof.slope}`);
    await shot('3d-updated', '#review-canvas-host', 1);
    console.log(`phase${sfx}: ok (the dome's slope between the terraces: kept ${kept.prof.offTerrace}/${kept.prof.slope}, updated ${upd.prof.offTerrace}/${upd.prof.slope})`);
  }

  try {
    await phase(phone);
    assert.deepStrictEqual(problems, [], 'no console error / page exception');
    console.log(`bit-copy-1085-${phone ? 'phone' : 'desktop'}-live.test.js: ok`);
  } finally {
    await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('SHAPER_TOOL_TABLE', null, { persist: 'local' }))`).catch((e) => console.warn('reset the table:', e.message));
    await close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return true;
}
