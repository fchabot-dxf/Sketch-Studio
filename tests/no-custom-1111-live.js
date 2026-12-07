// tests/no-custom-1111-live.js (outside tests/helpers: a helper there makes every live test a merge-gate pick) — TASK 1111 (owner 2026-12-03: "remove custom bit and
// let toolpath break, ask to change bit") in the real Shaper page, one phase per file (tests/no-custom-1111-desktop-live.test.js: 1280 x 800, a real mouse;
// tests/no-custom-1111-phone-live.test.js: 390 x 844, real touch, tests/helpers/touch-gestures.js), mm, My bits = the five inch end mills + three bits of the test's:
//   a dome STL (a relief, no operation) -> a Roughing added the user's way on a fresh page: NO bit -> its Operations list row says "Choose a tool" with the missing-bit
//   mark, its card opens on its Tool tab: the menu shows "No tool", the line under it "Choose a tool"; no diameter field, presets or shape picker; no paths -> the
//   Tool menu: My bits and Edit my bits..., no Custom -> picks: the line for an end mill whose name says it all (none), a ball nose, a V-bit, a tapered bit -> OK:
//   paths -> a second Roughing starts with the last bit picked -> the design stored with the first Roughing as an OLD Custom record (no bitId, 6.35 mm ball nose)
//   and opened again (the page's own restore): it is broken (no paths, its row and card ask), its values kept -> a pick makes it whole; the footer's Undo: broken
//   again, its values as stored -> the second Roughing's bit deleted from My bits: it keeps its copy and still cuts ("(not in My bits)").
// No console error / page exception. Screenshots .evidence/1111/ (the Tool tab, a broken operation's row and card).
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { installFakeDriveSession } from './helpers/fake-drive-session.js';
import * as M from './helpers/stl-mesh.js';
import { openOpLive, okLive } from './helpers/prepare-open-live.js';
import { addOnReliefLive } from './helpers/relief-op-1078-live.js';
import { bitTabLive, menuRowsLive } from './bit-menu-1148.js'; // TASK 1148

const EVIDENCE_DIR = path.resolve('.evidence/1111');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const IN = (n) => n * 25.4;
const EXTRA_BITS = [
  { id: 'bn-finisher', name: 'My finisher', type: 'ballnose', unit: 'mm', diameter: 3.175, cutLength: 12.7 },
  { id: 'vb-60', name: 'Engraver', type: 'vbit', unit: 'in', diameter: IN(1 / 4), angle: 60, tipWidth: IN(0.005) },
  { id: 'tem-1', name: 'Carver', type: 'taperflat', unit: 'mm', tipDiameter: 1, taperAngle: 5, shankDiameter: 6 },
];

/** ONE phase, on the desktop (1280 x 800, a mouse: `phone` false) or a phone (390 x 844, touch: `phone` true), in its own browser. */
export async function noCustomPhase(phone) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1111-'));
  const STL = path.join(tmp, 'dome.stl');
  fs.writeFileSync(STL, M.binaryStl(M.dome(14, 16, 48)));
  const cdp = await launchBrowser({ tag: '1111-nocustom-' + (phone ? 'phone' : 'desktop'), width: 1280, height: 800 });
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
    const file = path.join(EVIDENCE_DIR, `1111-${name}${sfx}.png`), buf = Buffer.from(data, 'base64');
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
  const t = { evalJs, waitFor, clickEl };
  const STORE = `import('/apps/shaper/src/operations-store.js')`, PLAN = `import('/apps/shaper/src/cut-plan.js')`;
  const recOf = (id) => evalJs(`${STORE}.then((m) => { const s = m.storeOps().find((o) => o.id === ${JSON.stringify(id)}).settings; return { bitId: s.bitId ?? null, toolDia: s.toolDia, cutterShape: s.cutterShape }; })`);
  const hasEntries = (id) => evalJs(`${PLAN}.then((m) => m.planEntries().some((e) => e.opId === ${JSON.stringify(id)}))`);
  const card = () => evalJs(`(() => { const c = document.querySelector('#prepare-panel'), line = c.querySelector('.cut-bit-line');
    return { cur: c.querySelector('.cut-bit-cur').textContent, aria: c.querySelector('.cut-bit-trigger').getAttribute('aria-label'), label: c.querySelector('.cut-row[data-row="bit"] .cut-field-label').textContent,
      line: line.hidden ? null : line.textContent, missing: line.classList.contains('is-missing'), toolTab: !!c.querySelector('.cut-tab[data-tab="tool"].is-active'),
      custom: !!c.querySelector('.cut-row[data-param="toolDia"], .cut-row[data-row="cutterShape"], .cut-bit, .cut-shape-trigger, .cut-dia-prefix') || !!document.querySelector('.cut-shape-pop') }; })()`);
  const row = (id) => evalJs(`(() => { const r = document.querySelector('#prepare-ops .ops-row[data-id="${id}"]'); return r && { sub: r.querySelector('.ops-sub').textContent, mark: !!r.querySelector('.ops-bit-missing') }; })()`);
  const showList = async () => { if (await evalJs(`document.querySelector('#prepare-ops .ops-body').hidden`)) { await clickEl('#prepare-ops .ops-head'); await sleep(300); } };
  const cardTab = async (tab) => { if (await evalJs(`!!document.querySelector('.cut-tab[data-tab="${tab}"]') && !document.querySelector('.cut-tabs').hidden`)) await clickEl(`.cut-tab[data-tab="${tab}"]`); };
  const pickBit = async (id, name) => {
    await cardTab('tool');
    await clickEl('#prepare-panel .cut-bit-trigger');
    await waitFor(`!document.querySelector('.cut-bit-pop').hidden`, 'the Tool menu');
    await bitTabLive({ evalJs, clickEl }, id); // TASK 1148: the bit's type tab
    await clickEl(`.cut-bit-opt[data-bit="${id}"]`);
    await waitFor(`document.querySelector('.cut-bit-cur').textContent === ${JSON.stringify(name)}`, `the card names ${name}`);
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
  // the card's title, tabs and its rows box as shown (a short desktop card scrolls its rows: the line under the Tool menu scrolled into view first)
  const shotToolTab = async (name) => {
    await evalJs(`document.querySelector('#prepare-panel .cut-bit-line').scrollIntoView({ block: 'nearest' })`); await sleep(250);
    await shot(name, ['#prepare-panel .cut-op-headrow', '#prepare-panel .cut-tabs', '#prepare-panel .cut-rows'], 2);
  };
  const setBits = (bits) => evalJs(`import('/apps/shaper/src/tool-table.js').then((m) => { m.saveBits(${bits}); return m.loadBits().length; })`);

  try {
    await installFakeDriveSession(cdp); // the page's project store (the old design is stored and opened again)
    await resetBufferLive(cdp);
    if (phone) {
      await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    }
    await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000);
    await waitForApp('design-canvas'); await sleep(700);
    await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('DOC_UNIT', 'mm'))`);
    assert.strictEqual(await setBits(`[...m.DEFAULT_BITS.map((b) => ({ ...b })), ...${JSON.stringify(EXTRA_BITS)}]`), 8, 'My bits: the five end mills + three');
    await openStl();

    // a fresh page: the new Roughing has no bit, and asks
    await addOnReliefLive(t, 'roughing', null, { bit: false });
    const R = await evalJs(`${STORE}.then((m) => m.storeOps().find((o) => o.type === 'roughing').id)`);
    assert.strictEqual((await recOf(R)).bitId, null, 'a new Roughing on a fresh page: no bit');
    assert.strictEqual(await hasEntries(R), false, 'no entry: no paths');
    await showList();
    const r0 = await row(R);
    assert.ok(r0 && r0.mark && r0.sub.startsWith('Choose a tool'), `its row asks, with the mark: ${JSON.stringify(r0)}`);
    await shot('broken-row', `#prepare-ops .ops-row[data-id="${R}"]`, 2);
    await openOpLive(t, R);
    const c0 = await card();
    assert.deepStrictEqual(c0, { cur: 'No tool', aria: 'Tool: No tool', label: 'Tool', line: 'Choose a tool', missing: true, toolTab: true, custom: false }, 'its card: on its Tool tab, asking; no Custom rows');
    await shotToolTab('broken-card');
    await clickEl('#prepare-panel .cut-bit-trigger');
    await waitFor(`!document.querySelector('.cut-bit-pop').hidden`, 'the Tool menu');
    const menu = [...await menuRowsLive({ evalJs, clickEl }, `(e) => e.dataset.bit`), ...await evalJs(`[...document.querySelectorAll('.cut-bit-pop > .cut-bit-edit')].map((e) => e.textContent)`)]; // TASK 1148: the bits tab by tab, then the entry
    assert.deepStrictEqual(menu, ['em-1-16in', 'em-1-8in', 'em-1-4in', 'em-3-8in', 'em-1-2in', 'bn-finisher', 'vb-60', 'tem-1', 'Edit my bits…'], 'the Tool menu: My bits and Edit my bits..., no Custom');
    await shot('tool-menu', ['#prepare-panel .cut-row[data-row="bit"]', '.cut-bit-pop'], phone ? 2 : 1.5);
    await evalJs(`document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))`); // TASK 1148: a press outside the card closes the menu (on a phone it covers its Tool row)
    await waitFor(`document.querySelector('.cut-bit-pop').hidden`, 'the Tool menu closes');
    // the describing line
    await pickBit('em-1-4in', '1/4 in end mill');
    assert.strictEqual((await card()).line, null, 'the 1/4 in end mill: its name says it all, no line');
    await pickBit('vb-60', 'Engraver');
    assert.strictEqual((await card()).line, 'V-bit · Ø 1/4 in · 60° · tip 0.005 in', 'the V-bit line');
    await pickBit('tem-1', 'Carver');
    assert.strictEqual((await card()).line, 'Tapered end mill · tip 1 mm · 5° per side · shank 6 mm', 'the tapered bit line');
    if (phone) {
      const one = await evalJs(`(() => { const l = document.querySelector('#prepare-panel .cut-bit-line'), s = getComputedStyle(l); return { nowrap: s.whiteSpace, ellipsis: s.textOverflow, lines: Math.round(l.getBoundingClientRect().height / parseFloat(s.lineHeight || '15')) }; })()`);
      assert.strictEqual(`${one.nowrap} ${one.ellipsis}`, 'nowrap ellipsis', `a phone: one line, ellipsised: ${JSON.stringify(one)}`);
      assert.strictEqual(await evalJs(`document.querySelector('#prepare-panel .cut-bit-line').title`), 'Tapered end mill · tip 1 mm · 5° per side · shank 6 mm', 'its whole text in its title');
    }
    await pickBit('bn-finisher', 'My finisher');
    const c1 = await card();
    assert.deepStrictEqual([c1.line, c1.missing, c1.aria], ['Ball nose · Ø 3.175 mm · cuts 12.7 mm deep', false, 'Tool: My finisher'], 'the ball nose line (the owner\'s example)');
    await shotToolTab('tool-tab');
    await okLive(t);
    assert.strictEqual(await hasEntries(R), true, 'picked: paths');
    assert.ok(!(await row(R)).mark, 'its row no longer asks');

    // the next new Roughing starts with the last bit picked for a Roughing
    await addOnReliefLive(t, 'roughing', null, { bit: false });
    const R2 = await evalJs(`${STORE}.then((m) => m.storeOps().filter((o) => o.type === 'roughing').pop().id)`);
    assert.strictEqual((await recOf(R2)).bitId, 'bn-finisher', 'a new Roughing starts with the last bit picked');

    // the design stored with R as an OLD Custom record (no bitId), opened again by the page's own restore
    const id = await evalJs(`Promise.all([import('/packages/ui/project-store.js'), import('/apps/shaper/src/shaper-doc.js'), import('/packages/core/document.js')]).then(async ([P, D, C]) => {
      const side = JSON.parse(JSON.stringify(D.captureShaperDoc())), op = side.operations.find((o) => o.id === ${JSON.stringify(R)});
      for (const f of ['bitId', 'bitName', 'cutLength']) delete op.settings[f];
      Object.assign(op.settings, { toolDia: 6.35, cutterShape: 'ballnose' });
      const doc = C.serializeDocument(window.__designController.state, { hosts: { shaper: side } });
      const store = P.getProjectStore(), d = await store.newDesign('Old Custom 1111', { app: 'shaper' }); await store.save(doc, { app: 'shaper', id: d.id }); return d.id; })`);
    assert.ok(id, 'the old design stored');
    await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 20000);
    await waitFor(`${STORE}.then((m) => m.storeOps().some((o) => o.id === ${JSON.stringify(R)}))`, 'the old design restored', 30000);
    await evalJs(`(() => { const e = document.querySelector('.sk-header-tab[data-tab="prepare"]') || document.querySelector('.sk-sidebar-stage[data-tab="prepare"]'); e.click(); return true; })()`);
    await waitFor(`!document.getElementById('view-prepare').hidden && !!document.querySelector('#prepare-ops .ops-row')`, 'Prepare');
    await evalJs(`import('/apps/shaper/src/op-paths.js').then(async (m) => { do { await m.idle(); await new Promise((r) => setTimeout(r, 0)); } while (m.generatingCount() > 0); return true; })`);
    assert.deepStrictEqual(await recOf(R), { bitId: null, toolDia: 6.35, cutterShape: 'ballnose' }, 'its values as stored');
    assert.deepStrictEqual([await hasEntries(R), await hasEntries(R2)], [false, true], 'it makes no paths; the other one does');
    await showList();
    assert.ok((await row(R)).mark, 'its row asks');
    await openOpLive(t, R);
    assert.deepStrictEqual([(await card()).cur, (await card()).line, (await card()).toolTab], ['No tool', 'Choose a tool', true], 'its card asks, on its Tool tab');
    await pickBit('em-1-8in', '1/8 in end mill');
    await okLive(t);
    assert.deepStrictEqual([await hasEntries(R), (await recOf(R)).bitId], [true, 'em-1-8in'], 'a pick makes it whole');
    await clickEl('#btn-undo');
    await waitFor(`${STORE}.then((m) => !m.storeOps().find((o) => o.id === ${JSON.stringify(R)}).settings.bitId)`, 'Undo: the bit gone');
    assert.deepStrictEqual(await recOf(R), { bitId: null, toolDia: 6.35, cutterShape: 'ballnose' }, 'ONE Undo: broken again, its values as stored');
    assert.strictEqual(await hasEntries(R), false, 'no paths again');

    // R2's bit deleted from My bits: it keeps its copy and still cuts
    await setBits(`m.loadBits().filter((b) => b.id !== 'bn-finisher')`);
    assert.strictEqual(await hasEntries(R2), true, 'a deleted bit: the operation keeps its copy and cuts');
    await openOpLive(t, R2);
    assert.deepStrictEqual([(await card()).cur, (await card()).line], ['My finisher (not in My bits)', 'Ball nose · Ø 3.175 mm · cuts 12.7 mm deep'], 'its card names its copy and describes it');
    await clickEl('#prepare-panel .cut-cancel');

    assert.deepStrictEqual(problems, [], 'no console error / page exception');
    console.log(`no-custom-1111 ${phone ? 'phone 390x844' : 'desktop 1280x800'}: ok`);
    return true;
  } finally {
    await close();
  }
}
