// tests/opfirst-relief-live.test.js — TASK S1 (docs/OPERATIONS-MODEL.md section 3, Live): a MIGRATED relief document in the real Shaper page. A version 2 design
// of the corpus (tests/fixtures/opfirst/: the synthetic dome relief, Roughing Nested + its Contour with its own heights / walls / ball nose: frozen on origin/main
// c5d4bb1) is stored as a named design and opened (the page's own restore: applyShaperDoc migrates it), on DESKTOP 1280 x 800 and PHONE 390 x 844:
//   the Operations list rows, the 3D Review's items and the download are the baseline's (eNoId, dContent, a md5s, tests/helpers/opfirst-measure.js);
//   the saved document is version 5 (TASK S2: 4, the Contour's own values, one Depth; TASK 1154: 5, Stock to leave) (the autosave) and opens again the same. No console error / page exception.
// Screenshots (.evidence/S1/): live-desktop-ops.png, live-desktop-review.png, live-phone-ops.png, live-phone-review.png.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { installFakeDriveSession } from './helpers/fake-drive-session.js';
import { md5, canonical } from './helpers/opfirst-measure.js';
import { pickedSidecar } from './bits-1111.js'; // TASK 1111

const CASE = 'matrix__relief-dome-contourSettings';
const DIR = new URL('./fixtures/opfirst/', import.meta.url);
const c = JSON.parse(fs.readFileSync(new URL('cases.json', DIR), 'utf8')).find((x) => x.name === CASE);
const pool = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('pool.json.gz', DIR))));
// TASK 1083 (BUG-693): this case's Contour writes 7 levels; its 3D items' level numbering (terrace k of N) counted 8: they differ from the baseline's only by it
// (tests/helpers/opfirst-corpus.js ROUGHING_FIXES_1083; the node measure of the case; its download and rows are the baseline's)
// TASK 1082: and its Contour placed for its ball nose (the node measure of the case again: .evidence/1082/measure-one.mjs; its download is the baseline's, rebased['1082'])
// TASK 1124: and its relief Contour's DRAWN centre path one-sided and cleaned (BUG-912; tests/helpers/opfirst-corpus.js DRAWN_CENTRES_1124): the node measure again
// (.evidence/1124 scan-one.mjs); was b2a2a6f9a61b4d8943425f776fd923f0; its download and rows still the baseline's
// TASK 1138: the case's Contour is on an STL relief whose mesh the case carries: it is cut from the part's height map now (the bit-centre lines, On line; tests/helpers/
// opfirst-corpus.js RELIEF_CONTOUR_1138): its download and 3D items are the node measure's of the case (.evidence/1138 scan-one.mjs); were (1124) the baseline's download and
// dContent 690129a1c793ab517348bc9dd80324e6; its Operations rows still the baseline's
// TASK 1143: the case's ROUGHING is on that STL relief too: it is cut on the part's height grid now (#core/relief-rough.js: pockets and loops; tests/helpers/
// opfirst-corpus.js RELIEF_ROUGH_1143): its download, 3D items and Operations rows are the node measure's of the case (.evidence/1143 scan-one.mjs); were the
// baseline's rows, dContent 0dbacb6a32afcc561750af25f1950245 (1083), download c40e415c49ad1a9a15de827a3957643d (1138)
// TASK 1154: the Roughing's allowance is its Stock to leave (shaper-doc.js migrateStock: the same cut, download and 3D items): its row says "stock to leave: sides 0.5 mm"
// where it said "allowance 0.5 mm", the only change of the rows (the node measure of the case on origin/main 8db843ce and on the branch: .evidence/1154/rows-relief.mjs);
// were (1143) b00f19a8295696aa33d7b7122de6f05d
const DCONTENT_1083 = '5ce412d0932cb051ac43546ff90b53c3', A_1138 = 'b85c6406effd140f8f7eb9761ab3bea0', ROWS_1154 = '084aeeb4b2bc1f3259754415d50b6d3d';
const sidecar = JSON.parse(JSON.stringify(c.sidecar));
for (const e of sidecar.cutPlan) if (e[1] && e[1].levels && e[1].levels.$levels) e[1].levels = pool.levels[e[1].levels.$levels];
if (sidecar.stl && sidecar.stl.$stl) sidecar.stl = pool.stl[sidecar.stl.$stl];
pickedSidecar(sidecar); // TASK 1111: its records picked a bit (written before My bits: else they make no toolpath)
const document = { version: 3, geometry: pool.geometry[c.geometry], hosts: { shaper: sidecar } };
assert.strictEqual(sidecar.version, 2, 'the stored design is a version 2 one');

const EVIDENCE_DIR = path.resolve('.evidence/S1');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const cdp = await launchBrowser({ tag: 's1-relief', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { port, send, ws, evalJs, waitFor, waitForApp, navigate, close } = cdp;
const problems = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') problems.push('exception: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 400));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + JSON.stringify(m.params.args.map((a) => a.value ?? a.description)).slice(0, 400));
});
const shot = async (name, sel = null) => {
  const clip = sel ? await evalJs(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: Math.max(0, r.left), y: Math.max(0, r.top), width: Math.max(1, r.width), height: Math.max(1, r.height), scale: 1 }; })()`) : null;
  const { data } = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip } : {}) });
  fs.writeFileSync(path.join(EVIDENCE_DIR, name), Buffer.from(data, 'base64'));
  console.log('screenshot ' + path.join(EVIDENCE_DIR, name));
};
const stage = (mode) => evalJs(`(() => { const e = document.querySelector('.sk-header-tab[data-tab="${mode}"]') || document.querySelector('.sk-sidebar-stage[data-tab="${mode}"]'); e.click(); return true; })()`);
const open = async () => { await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 20000); await waitForApp('design-canvas'); await sleep(800); };
// what the page shows, measured as the baseline measures it
const measureNow = async () => {
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => { m.default.set('DOC_UNIT', 'mm', { persist: false }); })`);
  await stage('prepare');
  await waitFor(`document.querySelectorAll('#prepare-ops .ops-row').length > 0`, 'the Operations list rows');
  // TASK 1053: the rows' levels and depths come from the derivation, made in the BACKGROUND (op-paths.js, TASK 817): until it is back a row reads
  // "Roughing · depth unset / 1 shape". The list is read once nothing is generating after its repaint (a result's repaint is a setTimeout 0: prepare-stage.js
  // onPathsChange), not after 300 ms: on a loaded PC the worker was still deriving and the rows were not the baseline's
  await evalJs(`import('/apps/shaper/src/op-paths.js').then(async (m) => { do { await m.idle(); await new Promise((r) => setTimeout(r, 0)); } while (m.generatingCount() > 0); return true; })`);
  // TASK 1132: Prepare's list has no bit-change heading rows (each row's second line starts with its bit); the baseline is the old list's (headings + rows), so the page's
  // rows are put back in that form: a heading "Change to <bit>" where the bit changes, the row's sub-line without its bit
  const rowsNow = await evalJs(`[...document.querySelector('#prepare-ops .ops-body').children].map((el) => el.classList.contains('ops-row') ? { text: el.querySelector('.ops-name').textContent, sub: el.querySelector('.ops-sub').textContent, picked: el.classList.contains('is-selected') } : { empty: el.textContent })`);
  const items = []; let lastBit = null;
  for (const r of rowsNow) {
    if (r.empty !== undefined) { items.push(r); continue; }
    const [bit, ...rest] = r.sub.split(' · ');
    if (bit !== lastBit) { items.push({ heading: `Change to ${bit}` }); lastBit = bit; }
    items.push({ ...r, sub: rest.join(' · ') });
  }
  const svg = await evalJs(`Promise.all([import('/apps/shaper/src/export-payload.js'), import('/apps/shaper/src/cut-plan.js')]).then(([E, C]) => E.shaperSvgOf(window.__designController.state, C.planEntries()))`);
  const relief = await evalJs(`import('/apps/shaper/src/cut-plan.js').then((C) => JSON.parse(JSON.stringify(C.planReliefItems(window.__designController.state).map((i) => ({ cutType: i.cutType, cutDepth: i.cutDepth, footprints: i.footprints, shape: i.shape })))))`);
  return { items, eNoId: md5(items), a: md5(svg), dContent: md5(canonical(relief)) };
};

try {
  await installFakeDriveSession(cdp);
  await resetBufferLive(cdp);
  await open();
  const id = await evalJs(`import('/packages/ui/project-store.js').then(async (m) => { const store = m.getProjectStore(); const d = await store.newDesign('Relief S1', { app: 'shaper' });
    await store.save(${JSON.stringify(document)}, { app: 'shaper', id: d.id }); return d.id; })`);
  assert.ok(id, 'the version 2 design is stored');
  for (const [label, metrics] of [['desktop', null], ['phone', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }]]) {
    if (metrics) { await send('Emulation.setDeviceMetricsOverride', { ...metrics, screenOrientation: { type: 'portraitPrimary', angle: 0 } }); await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); }
    await open();
    const m = await measureNow();
    console.log(`${label}: list ${JSON.stringify(m.items)}`);
    assert.strictEqual(m.eNoId, ROWS_1154, `${label}: the Operations list rows are the node measure's (TASK 1143; TASK 1154: stock to leave)`);
    assert.strictEqual(m.dContent, DCONTENT_1083, `${label}: the 3D Review's items are the node measure's (TASK 1083: the baseline's with the levels numbered as written)`);
    assert.strictEqual(m.a, A_1138, `${label}: the download is the node measure's (TASK 1138) (md5 ${m.a})`);
    if (label === 'phone' && await evalJs(`document.querySelector('#prepare-ops .ops-body').hidden`)) await evalJs(`document.querySelector('#prepare-ops .ops-head').click()`);
    await sleep(300);
    await shot(`live-${label}-ops.png`, '#prepare-ops');
    await stage('review');
    await waitFor(`!!document.querySelector('#review-canvas canvas, #review-view canvas, canvas')`, `${label}: the 3D Review`);
    await sleep(2500);
    await shot(`live-${label}-review.png`);
    console.log(`${label}: list, 3D Review items and download = the baseline (eNoId ${m.eNoId}, dContent ${m.dContent}, a ${m.a})`);
  }
  // the page's own Shaper document (shaper-doc.js captureShaperDoc: what the next save writes) stored in place of the version 2 one: opened again it measures the
  // same (opening alone changes nothing, so the autosave writes nothing until an edit)
  const stored = await evalJs(`Promise.all([import('/packages/ui/project-store.js'), import('/apps/shaper/src/shaper-doc.js')]).then(async ([m, D]) => { const store = m.getProjectStore();
    const doc = (await store.get(${JSON.stringify(id)})).document; doc.hosts.shaper = JSON.parse(JSON.stringify(D.captureShaperDoc())); await store.save(doc, { app: 'shaper', id: ${JSON.stringify(id)} });
    return (await store.get(${JSON.stringify(id)})).document.hosts.shaper; })`);
  assert.strictEqual(stored.version, 6, 'the page writes the design as version 6 (TASK S2, docs/OPERATIONS-MODEL.md 9.5: 4; TASK 1154: 5, Stock to leave; TASK 1163: 6, pick)');
  assert.ok(Array.isArray(stored.operations) && !('cutPlan' in stored), 'with its operations (no cutPlan)');
  await open();
  const again = await measureNow();
  assert.deepStrictEqual([again.eNoId, again.dContent, again.a], [ROWS_1154, DCONTENT_1083, A_1138], 'the version 5 design opened again: the same list, Review and download');
  assert.deepStrictEqual(problems, [], 'no console error / page exception');
  console.log('opfirst-relief-live: ok');
} finally { await close(); }
