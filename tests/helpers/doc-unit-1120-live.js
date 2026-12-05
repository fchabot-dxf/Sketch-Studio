// tests/helpers/doc-unit-1120-live.js — TASK 1120 (BUG-909): a design CARRIES its unit, in a real browser (the files audit kit: the FAKE Google session only,
// every non-local request blocked; no real Drive), desktop 1280 x 800 or phone 390 x 844 (taps through tests/helpers/touch-gestures.js).
//   This computer (unit inches): in `app` (SketchStudio or Shaper) a rectangle with its W x H typed (36.5 x 16.875: two dimensions) and a strip whose width is
//   the formula d1 (fx), saved to a file (Save as > Local): the file says unit "in".
//   ANOTHER computer (a FRESH browser profile, unit mm): an mm design drawn there, then that file opened (Open > Local): its dimension labels read inches,
//   Settings > Units shows Inches, its geometry (world mm) is the file's; the mm tab, clicked, shows mm again (each tab keeps its own unit).
// The open-tabs buffer is reset before each app phase (resetBufferLive, the kit's open()).
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { startKit, sleep, CANVAS, REPO_ROOT } from '../audits/files-audit-1024-kit.js';
import { touchGestures } from './touch-gestures.js';
import { pressRibbonTool } from './ribbon-tool.js';

const EVID = path.join(REPO_ROOT, '.evidence', '1120');
export const labelsOf = (k, canvas) => k.evalJs(`[...document.querySelectorAll('#${canvas} .dim-label text')].map((t) => t.textContent)`);
export const unitShown = (k) => k.evalJs(`import('/packages/core/settings-manager.js').then((m) => m.docUnit())`);

/** a tap (phone, a finger: touch-gestures.js) or a click (desktop) at a page point */
async function press(k, finger, p) { if (finger) { await finger.tap(p, 40); await sleep(250); } else await k.click(p.x, p.y); }
export async function pressSel(k, finger, sel) { const c = await k.center(sel); assert.ok(c, sel + ' is shown'); await press(k, finger, c); }

/** a rectangle with the Rectangle tool, its W x H typed into the creation box (a formula may be typed); at = fractions of the canvas */
export async function typedRect(k, finger, canvas, at, w, h) {
  await pressRibbonTool(k.evalJs, (p) => press(k, finger, p), 'tool-rect'); await sleep(150);
  // a finger on the Rect button opens its kinds: the user picks 2-Point (Corner)
  if (await k.evalJs(`!!document.querySelector('.sk-ribbon-menu.show .sk-ribbon-menu-item')`)) await pressSel(k, finger, '.sk-ribbon-menu.show .sk-ribbon-menu-item');
  const r = await k.evalJs(`(() => { const b = document.getElementById(${JSON.stringify(canvas)}).getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; })()`);
  await press(k, finger, { x: Math.round(r.x + r.w * at[0]), y: Math.round(r.y + r.h * at[1]) });
  await k.waitFor(`!!document.querySelector('#dualInput:not(.hidden) input')`, 'the W x H box');
  if (finger) { // a finger taps each field (a phone box does not take the keyboard on its own)
    const field = async (n, text) => { // tapped, its live value selected (the user's select-all), then typed over
      const sel = `#dualInput input:nth-of-type(${n})`;
      await pressSel(k, finger, sel); await k.evalJs(`document.querySelector('${sel}').select()`); await k.typeText(text);
    };
    await field(1, w); await field(2, h);
  } else { await k.typeText(w); await k.key('Tab'); await k.typeText(h); }
  await k.enter(); await sleep(200);
  await k.esc(); await k.esc(); await sleep(150);
}

/** Save as > Local under `name`: the downloaded file's text */
export async function saveAsFile(k, finger, name, n) {
  await k.menu('save-as');
  await k.waitFor(`!!document.querySelector('.sk-fd[data-file-dialog="save"]')`, 'the Save as dialog');
  await sleep(200);
  await k.evalJs(`(() => { const i = document.querySelector('.sk-fd input'); i.focus(); i.select(); })()`);
  await k.typeText(name); await k.enter();
  const f = await k.waitDownload(n, 'save as ' + name);
  assert.ok(f && f.text, 'the design was downloaded as a file');
  return f.text;
}

/** the union box of the canvas's dimension labels, cropped from a screenshot (legible: the phone renders at 2x) -> its md5 */
async function shotLabels(k, canvas, file) {
  const r = await k.evalJs(`(() => { const ls = [...document.querySelectorAll('#${canvas} .dim-label')].map((e) => e.getBoundingClientRect()).filter((b) => b.width > 0);
    if (!ls.length) return null; const x0 = Math.min(...ls.map((b) => b.left)), y0 = Math.min(...ls.map((b) => b.top)), x1 = Math.max(...ls.map((b) => b.right)), y1 = Math.max(...ls.map((b) => b.bottom));
    return { x: Math.max(0, x0 - 30), y: Math.max(0, y0 - 30), w: Math.min(innerWidth, x1 + 30) - Math.max(0, x0 - 30), h: Math.min(innerHeight, y1 + 30) - Math.max(0, y0 - 30) }; })()`);
  assert.ok(r, 'the reopened design shows dimension labels');
  const s = await k.send('Page.captureScreenshot', { format: 'png', clip: { x: r.x, y: r.y, width: r.w, height: r.h, scale: 1 } });
  const buf = Buffer.from(s.data, 'base64');
  fs.mkdirSync(EVID, { recursive: true });
  fs.writeFileSync(path.join(EVID, file), buf);
  const md5 = crypto.createHash('md5').update(buf).digest('hex');
  console.log(`screenshot .evidence/1120/${file} md5=${md5}`);
  return md5;
}

/**
 * ONE phase: `app` ('sketchstudio' | 'shaper'), desktop or `phone`. `check` false = report only (the evidence run on the code before the fix: the screenshot of
 * the reopened design is taken, nothing is asserted about the unit). `shot` = the screenshot's name part ('after' | 'before').
 */
export async function docUnitPhase({ app, phone = false, check = true, shot = 'after' }) {
  const canvas = CANVAS[app];
  const mode = phone ? 'phone' : 'desktop';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1120-'));
  let A = null, B = null;
  try {
    // ---- this computer: unit inches; draw, dimension (typed), a formula; Save as > Local ----
    A = await startKit({ tag: '1120a' });
    await A.phone(phone);
    await A.open(app);
    const fingerA = phone ? touchGestures(A.send, { id: 0 }) : null;
    await A.setting('DOC_UNIT', 'in');
    await typedRect(A, fingerA, canvas, [0.3, 0.3], '36.5', '16.875');
    await typedRect(A, fingerA, canvas, [0.3, 0.7], 'd1', '1.75');
    const inLabels = await labelsOf(A, canvas);
    console.log(`${mode} ${app}: drawn in inches, labels ${JSON.stringify(inLabels)}`);
    const text = await saveAsFile(A, fingerA, 'Inch part', 1);
    const doc = JSON.parse(text).document;
    console.log(`${mode} ${app}: the saved file's unit: ${JSON.stringify(doc.unit)}`);
    if (check) {
      assert.ok(inLabels.includes('36.5') && inLabels.includes('16.875') && inLabels.includes('fx: 36.5'), `${mode} ${app}: drawn in inches: ${JSON.stringify(inLabels)}`);
      assert.strictEqual(doc.unit, 'in', `${mode} ${app}: the saved file carries its unit`);
    }
    const file = path.join(dir, 'Inch part.sketch.json');
    fs.writeFileSync(file, text);
    await A.close(); A = null;

    // ---- another computer: a fresh profile whose unit is mm; an mm design, then the file opened next to it ----
    B = await startKit({ tag: '1120b' });
    await B.phone(phone);
    await B.open(app);
    const fingerB = phone ? touchGestures(B.send, { id: 0 }) : null;
    await B.setting('DOC_UNIT', 'mm');
    await typedRect(B, fingerB, canvas, [0.3, 0.4], '50', '20');
    const mmTab = (await B.active()).key;
    await B.menu('open-file');
    await B.waitFor(`!!document.querySelector('.sk-fd[data-file-dialog="open"]')`, 'the Open dialog');
    assert.ok(await B.chooseFile(file), 'the file chooser answered');
    await B.waitFor(`[...document.querySelectorAll('.sk-doctab.active .sk-doctab-name')].some((e) => e.textContent === 'Inch part')`, 'the file opened as the active tab');
    await sleep(700);
    const reopened = await labelsOf(B, canvas);
    const md5 = await shotLabels(B, canvas, `${mode}-${app}-reopened-${shot}.png`);
    const unit = await unitShown(B);
    await pressSel(B, fingerB, '#btn-settings');
    await B.waitFor(`!document.querySelector('.sk-style-panel').classList.contains('sk-hidden')`, 'the Settings panel');
    await pressSel(B, fingerB, '.sk-style-tab[data-tab="units"]');
    const settingsShows = await B.evalJs(`(() => { const s = document.querySelector('.sk-style-panel select[data-key="DOC_UNIT"]'); return s.options[s.selectedIndex].textContent; })()`);
    await B.esc(); await sleep(200);
    console.log(`${mode} ${app}: on the mm computer the file shows unit ${unit}, labels ${JSON.stringify(reopened)}, Settings > Units: ${settingsShows} (md5 ${md5})`);
    await B.flush();
    const buf = await B.buffer();
    const tab = buf.tabs.find((t) => t.name === 'Inch part');
    const jointsOf = (d) => new Map(d.geometry.joints.filter(([id]) => d.geometry.shapes.some((s) => s.joints.includes(id))));
    const want = jointsOf(doc), got = jointsOf(tab.doc);
    const sameGeometry = [...want].every(([id, j]) => got.has(id) && Math.abs(got.get(id).x - j.x) < 1e-6 && Math.abs(got.get(id).y - j.y) < 1e-6);
    console.log(`${mode} ${app}: every joint of the file at the same world mm: ${sameGeometry} (${want.size} joints)`);
    await pressSel(B, fingerB, `.sk-doctab[data-key="${mmTab}"] .sk-doctab-name`);
    await B.waitFor(`!!document.querySelector('.sk-doctab.active[data-key="${mmTab}"]')`, 'the mm tab active');
    await sleep(500);
    const mmLabels = await labelsOf(B, canvas), mmUnit = await unitShown(B);
    console.log(`${mode} ${app}: back on the mm tab: unit ${mmUnit}, labels ${JSON.stringify(mmLabels)}`);
    if (check) {
      assert.strictEqual(unit, 'in', `${mode} ${app}: the file opens in its own unit`);
      assert.ok(reopened.includes('36.5') && reopened.includes('16.875') && reopened.includes('fx: 36.5'), `${mode} ${app}: its labels read inches: ${JSON.stringify(reopened)}`);
      assert.strictEqual(settingsShows, 'Inches', `${mode} ${app}: Settings > Units shows Inches`);
      assert.ok(sameGeometry, `${mode} ${app}: the geometry is the file's`);
      assert.strictEqual(mmUnit, 'mm', `${mode} ${app}: the mm tab shows mm`);
      assert.ok(mmLabels.includes('50') && mmLabels.includes('20'), `${mode} ${app}: the mm tab's labels: ${JSON.stringify(mmLabels)}`);
    }
    return { md5, reopened, unit, settingsShows, sameGeometry, mmUnit, mmLabels };
  } finally {
    if (A) await A.close();
    if (B) await B.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
