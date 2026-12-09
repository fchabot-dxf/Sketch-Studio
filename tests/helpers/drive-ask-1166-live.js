// tests/helpers/drive-ask-1166-live.js — TASK 1166, in a real browser with the FAKE Drive (tests/helpers/fake-drive-session.js; every non-local request blocked): the
// question the store asks when ANOTHER DEVICE changed a Drive design this page has an unsaved edit of. One host, desktop 1280 x 800 then phone 390 x 844:
//   save a drawing to the fake Drive through THE Save as dialog; "another device" writes the fake Drive file; this page draws one more line; the question shows
//   (nothing written, no copy); then each button: Overwrite with my version (Drive holds mine), Keep both (a conflicted copy), Open the other version (the tab shows
//   Drive's version), the menu's Refresh (Up to date / Updated to the version saved on another device), and another page's editor mark (the work area dimmed with one line; a tap takes control).
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep, sendRealKey } from './cdp-browser.js';
import { installFakeDriveSession } from './fake-drive-session.js';
import { blockRemote } from './block-remote.js';
import { resetBufferLive } from './reset-buffer.js';
import { parseProjectFile, serializeProjectFile } from '../../packages/ui/project-file.js';

export async function driveAskLive({ app, canvas, tag }) {
  const EVID = path.resolve(process.env.EVIDENCE_DIR || '.evidence/1166');
  fs.mkdirSync(EVID, { recursive: true });
  const cdp = await launchBrowser({ tag, width: 1280, height: 800 });
  if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); return; }
  const { port, send, evalJs, waitFor, navigate } = cdp;
  const t0 = Date.now();
  try {
    const net = await blockRemote(cdp);
    const session = await installFakeDriveSession(cdp, { signedIn: true });
    const drive = session.drive;
    const file = () => [...drive.files.values()].find((f) => f.name === 'door.sketch.json' && !f.trashed);
    const copies = () => [...drive.files.values()].filter((f) => !f.trashed && /door \(conflicted copy/.test(f.name));
    const driveShapes = (f = file()) => parseProjectFile(f.content).document.geometry.shapes.length;
    // "another device" saves a drawing of THREE lines (zz*) over the design
    const otherDevice = () => { const f = file(); const p = parseProjectFile(f.content); const joints = [], shapes = [];
      for (let i = 0; i < 3; i++) { joints.push([`zz${i}a`, { x: i * 10, y: 0 }], [`zz${i}b`, { x: i * 10, y: 5 }]); shapes.push({ id: `zz${i}`, type: 'line', joints: [`zz${i}a`, `zz${i}b`] }); }
      p.document.geometry = { joints, shapes, constraints: [] }; f.content = serializeProjectFile(p); f.version++; };
    const undo = () => sendRealKey(send, 'z', 'KeyZ', 90, 2); // ONE key press is the edit: nothing else is pressed while the question can open
    const shot = async (name) => { const { data } = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(EVID, name), Buffer.from(data, 'base64')); console.log('screenshot ' + path.join(EVID, name)); };
    const mouse = (type, x, y, buttons = 0) => send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
    const click = async (x, y) => { await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, 1); await sleep(30); await mouse('mouseReleased', x, y); await sleep(200); };
    const press = async (sel) => {
      const p = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
      assert.ok(p, sel + ' exists'); await click(p.x, p.y);
    };
    const shapes = () => evalJs(`document.querySelectorAll('#${canvas} .shape-elem').length`);
    const menu = async () => {
      if (!(await evalJs(`document.querySelector('.sk-sidebar').classList.contains('open')`))) await evalJs(`[...document.querySelectorAll('.sk-sidebar-btn, .sk-sidebar-chevron')].find((e) => e.offsetParent !== null).click()`);
      await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'the menu open');
      await sleep(500); // the drawer slides in: pressed only once it stands still
    };
    const flushDrive = () => evalJs(`import('/packages/ui/project-store.js').then((m) => m.getProjectStore().flushDrive())`);
    const drawLine = async (fy) => {
      await evalJs(`document.getElementById('tool-line').click()`); await sleep(150);
      const r = await evalJs(`(() => { const b = document.getElementById('${canvas}').getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; })()`);
      await click(Math.round(r.x + r.w * 0.3), Math.round(r.y + r.h * fy)); await click(Math.round(r.x + r.w * 0.6), Math.round(r.y + r.h * (fy + 0.05)));
      await sendRealKey(send, 'Escape', 'Escape', 27); await sleep(150);
    };
    const asked = () => evalJs(`(() => { const d = document.querySelector('.sk-tp-backdrop [role=dialog]'); return d ? { label: d.getAttribute('aria-label'), choices: [...d.querySelectorAll('button')].map((b) => b.dataset.choice + '=' + b.textContent) } : null; })()`);
    const conflictQuestion = async (label) => { await sleep(1700); await flushDrive(); await waitFor(`!!document.querySelector('.sk-tp-backdrop [role=dialog]')`, label + ': the question shows'); return asked(); };
    const status = () => evalJs(`(() => { const s = document.querySelector('.sk-sidebar [data-section="status"]'); return s ? s.textContent : null; })()`);

    for (const [phase, metrics] of [['desktop', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }], ['phone', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }]]) {
      for (const f of [...drive.files.keys()]) drive.files.delete(f); // each phase starts with a fresh fake Drive
      await send('Emulation.setDeviceMetricsOverride', metrics);
      await resetBufferLive(cdp);
      await navigate(`http://127.0.0.1:${port}/apps/${app}/index.html`, 10000);
      await waitFor(`document.getElementById('${canvas}').dataset.docReady === '1'`, `${phase}: ${app} ready`);
      await drawLine(0.4);
      await menu(); await press('[data-action="save-as"]');
      await waitFor(`!!document.querySelector('.sk-fd[data-file-dialog="save"]')`, `${phase}: the Save as dialog`);
      if (await evalJs(`document.querySelector('.sk-fd').dataset.fdTab`) !== 'drive') await press('.sk-fd [data-fd-tab="drive"]');
      await evalJs(`(() => { const i = document.querySelector('.sk-fd input'); i.focus(); i.select(); })()`);
      for (const ch of 'door') await sendRealKey(send, ch, '', ch.toUpperCase().charCodeAt(0), 0, ch);
      await press('.sk-fd [data-choice="ok"]');
      await waitFor(`!document.querySelector('.sk-fd') && !!document.querySelector('.sk-doctab.active .sk-doctab-home[data-home="drive"]')`, `${phase}: door saved to the (fake) Drive`);
      await flushDrive(); await sleep(300);
      assert.strictEqual(driveShapes(), 1, `${phase}: Drive holds the drawing`);

      // ---- Overwrite with my version ----
      await drawLine(0.55); await sleep(1700); await flushDrive(); await sleep(400);
      assert.strictEqual(driveShapes(), 2, `${phase}: a plain autosave while nobody else changed it: no question`);
      otherDevice(); const v = file().version;
      await undo();
      const q = await conflictQuestion(`${phase}/overwrite`);
      assert.match(q.label, /^This design was changed on another device since you opened it\./, 'the question');
      assert.deepStrictEqual(q.choices.map((c) => c.split('=')[0]), ['both', 'overwrite', 'other', '__cancel'], 'three answers and Cancel');
      assert.deepStrictEqual(q.choices.slice(0, 3).map((c) => c.split('=')[1]), ['Keep both', 'Overwrite with my version', 'Open the other version']);
      assert.strictEqual(driveShapes(), 3, `${phase}: nothing written while asking (the other device's 3 lines stand)`); assert.strictEqual(file().version, v); assert.strictEqual(copies().length, 0);
      await shot(`question-${app}-${phase}.png`);
      await press('.sk-tp-backdrop [data-choice="overwrite"]');
      await waitFor(`!document.querySelector('.sk-tp-backdrop')`, `${phase}: the question closed`); await sleep(500);
      assert.strictEqual(driveShapes(), 1, `${phase}: Overwrite wrote my version (1 line)`); assert.strictEqual(copies().length, 0);

      // ---- Keep both ----
      await drawLine(0.7); await sleep(1700); await flushDrive(); await sleep(400); assert.strictEqual(driveShapes(), 2);
      otherDevice(); await undo();
      await conflictQuestion(`${phase}/both`);
      await press('.sk-tp-backdrop [data-choice="both"]');
      await waitFor(`!document.querySelector('.sk-tp-backdrop')`, `${phase}: closed`); await sleep(500);
      assert.strictEqual(copies().length, 1, `${phase}: Keep both made ONE conflicted copy`); assert.strictEqual(driveShapes(copies()[0]), 1, `${phase}: the copy holds my 1 line`); assert.strictEqual(driveShapes(), 3, `${phase}: Drive's version stays`);

      // ---- Open the other version ----
      otherDevice(); await drawLine(0.25);
      await conflictQuestion(`${phase}/other`);
      await press('.sk-tp-backdrop [data-choice="other"]');
      await waitFor(`!document.querySelector('.sk-tp-backdrop')`, `${phase}: closed`);
      await waitFor(`document.querySelectorAll('#${canvas} .shape-elem').length === 3`, `${phase}: the tab shows the other version (3 lines)`);
      assert.strictEqual(copies().length, 2, `${phase}: my edit is kept as a conflicted copy first`); assert.strictEqual(driveShapes(), 3);

      // ---- the menu's Get the latest version ----
      await menu(); await press('[data-action="refresh-drive"]');
      await waitFor(`/Up to date/.test((document.querySelector('.sk-sidebar [data-section="status"]') || {}).textContent || '')`, `${phase}: "Up to date"`);
      const w = drive.requests.filter((r) => r.method !== 'GET').length;
      const f = file(); const p = parseProjectFile(f.content); p.document.geometry = { joints: [['zz1', { x: 0, y: 0 }], ['zz2', { x: 10, y: 0 }]], shapes: [{ id: 'zz', type: 'line', joints: ['zz1', 'zz2'] }], constraints: [] }; f.content = serializeProjectFile(p); f.version++;
      await press('[data-action="refresh-drive"]');
      await waitFor(`document.querySelectorAll('#${canvas} .shape-elem').length === 1`, `${phase}: the newer version loaded in place`);
      await waitFor(`/Updated to the version saved on another device/.test((document.querySelector('.sk-sidebar [data-section="status"]') || {}).textContent || '')`, `${phase}: the one-line note`);
      assert.strictEqual(drive.requests.filter((r) => r.method !== 'GET').length, w, `${phase}: a clean refresh writes nothing`);
      await shot(`refreshed-${app}-${phase}.png`);
      // ---- ONE EDITOR AT A TIME: another page's editor mark covers the view; closing the pop-up (Escape) takes control and the held edit goes on ----
      if (await evalJs(`document.querySelector('.sk-sidebar').classList.contains('open')`)) { await sendRealKey(send, 'Escape', 'Escape', 27); await sleep(300); }
      const f2 = file(); f2.appProperties = { ...f2.appProperties, skEditor: 'other-device' }; f2.version++;
      const before = driveShapes();
      await drawLine(0.45);
      await sleep(1700); await flushDrive();
      await waitFor(`!!document.querySelector('.sk-editing-elsewhere:not([hidden])')`, `${phase}: the dimmed work area`);
      assert.strictEqual(driveShapes(), before, `${phase}: nothing written while another device is editing`); assert.strictEqual(file().appProperties.skEditor, 'other-device');
      const cover = await evalJs(`(() => { const e = document.querySelector('.sk-editing-elsewhere'); const r = e.getBoundingClientRect(), c = document.getElementById('${canvas}').getBoundingClientRect(); return { text: e.textContent, covers: r.left <= c.left && r.right >= c.right && r.bottom >= c.bottom && r.top <= c.top + 1, chromeFree: document.querySelector('.sk-doctab-new') ? !e.contains(document.querySelector('.sk-doctab-new')) && document.elementFromPoint(Math.round(document.querySelector('.sk-doctab-new').getBoundingClientRect().left + 4), Math.round(document.querySelector('.sk-doctab-new').getBoundingClientRect().top + 4)) !== e : true }; })()`);
      assert.strictEqual(cover.text, 'Being edited on another device. Tap to edit here.'); assert.ok(cover.covers, `${phase}: the work area is covered`); assert.ok(cover.chromeFree, `${phase}: the tab strip stays usable`);
      await shot(`editing-elsewhere-${app}-${phase}.png`);
      await press('.sk-editing-elsewhere'); // a tap anywhere on the dimmed design takes control
      await waitFor(`document.querySelector('.sk-editing-elsewhere').hidden`, `${phase}: the cover went`);
      await sleep(800); await flushDrive(); await sleep(400);
      assert.ok(file().appProperties.skEditor && file().appProperties.skEditor !== 'other-device', `${phase}: closing took control (the mark is this page's)`);
      assert.strictEqual(driveShapes(), 2, `${phase}: the held edit (the 2nd line) was written after the take-over`);
      console.log(`${phase}: ${app} ok; status: ${await status()}`);
    }
    console.log(`BLOCKED non-local requests: ${net.blocked().length}`);
    console.log(`drive-ask-1166-${app}-live: ok (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  } finally { await cdp.close(); }
}
