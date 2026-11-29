// tests/dimension-held-by-1067-live.test.js - TASK 1067 in the REAL SketchStudio page (headless Edge / Chrome via CDP, real mouse, touch and
// keys), desktop 1280 x 800 and phone 390 x 844: Fusion's row A. A free tilted line gets an aligned dimension on its two ends, which is made a
// REFERENCE through its menu ("Reference dimension": right-click on the desktop, touch-and-hold on the phone); then a new dimension on the
// same two points is ACCEPTED, driving: its value box opens and after Enter the canvas shows two labels, the reference one in parentheses and
// the new one without. The desktop makes the new one from a SELECTION of the two points + D (the path that said "Joints already dimensioned"
// before task 1067); the phone taps the two points with the Dimension tool. Screenshots (local only): .evidence/1067/<phase>-A.png.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert';
import { launchBrowser, sleep, sendRealKey } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { installFakeDriveSession } from './helpers/fake-drive-session.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { pressRibbonTool } from './helpers/ribbon-tool.js';

const EVID = path.resolve('.evidence/1067'); fs.mkdirSync(EVID, { recursive: true });
const cdp = await launchBrowser({ tag: '1067-dim-rule', width: 1280, height: 800 });
if (!cdp) { console.log('dimension-held-by-1067-live: skipped (no headless Edge/Chrome binary installed)'); process.exit(0); }
const { port, send, evalJs, waitFor, navigate, waitForApp } = cdp;
const C = '#svgCanvas';
let phone = false;
const mouse = (type, x, y, buttons, clickCount = 1, button, modifiers = 0) => send('Input.dispatchMouseEvent', { type, x: Math.round(x), y: Math.round(y), modifiers,
  button: button || (type === 'mouseMoved' && !buttons ? 'none' : 'left'), buttons, clickCount: type === 'mouseMoved' ? 0 : clickCount });
const finger = touchGestures(send, { round: true }); // TASK 1064: a finger gesture is sent whole (tests/helpers/touch-gestures.js)
const tap = async (p, hold = 70) => { await finger.tap(p, hold); await sleep(450); };
const click = async (p, modifiers = 0) => { await mouse('mouseMoved', p.x, p.y, 0, 1, null, modifiers); await sleep(40); await mouse('mousePressed', p.x, p.y, 1, 1, null, modifiers); await sleep(40); await mouse('mouseReleased', p.x, p.y, 0, 1, null, modifiers); await sleep(300); };
const press = (p) => (phone ? tap(p) : click(p));
const menuAt = async (p) => {
  if (phone) { await finger.longPress(p, { holdMs: 750 }); await sleep(300); return; }
  await mouse('mouseMoved', p.x, p.y, 0); await sleep(40); await mouse('mousePressed', p.x, p.y, 2, 1, 'right'); await sleep(40); await mouse('mouseReleased', p.x, p.y, 0, 1, 'right'); await sleep(350);
};
const key = (k, code, vk, mods = 0, text = '') => sendRealKey(send, k, code, vk, mods, text).then(() => sleep(300));
const esc = () => key('Escape', 'Escape', 27);
const centre = (sel) => evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; })()`);
const menuRow = (id) => centre(`.sk-context-menu .sk-context-item[data-id="${id}"]`);
const boxOpen = () => evalJs(`(() => { const i = document.getElementById('dimInput'); return !!i && !i.classList.contains('hidden'); })()`);
const toast = () => evalJs(`(document.getElementById('notification-container') || { textContent: '' }).textContent.replace(/\\s+/g, ' ').trim()`);
// the canvas's dimension labels: text and box (a reference label is wrapped in parentheses, svg-renderer.js)
const labels = () => evalJs(`JSON.stringify([...document.querySelectorAll('${C} .dim-label')].map((e) => { const t = e.querySelector('text') || e; const r = t.getBoundingClientRect();
  return { idx: e.dataset.constraintIdx, text: t.textContent.trim(), x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), l: r.left, t: r.top, r: r.right, b: r.bottom }; }))`).then(JSON.parse);
const theLine = () => evalJs(`(() => { const e = [...document.querySelectorAll('${C} line.shape-elem')][0]; if (!e) return null; const m = e.getScreenCTM();
  const p = (x, y) => { const q = new DOMPoint(x, y).matrixTransform(m); return { x: Math.round(q.x), y: Math.round(q.y) }; };
  return JSON.stringify({ a: p(+e.getAttribute('x1'), +e.getAttribute('y1')), b: p(+e.getAttribute('x2'), +e.getAttribute('y2')) }); })()`).then((s) => s && JSON.parse(s));
const isRefText = (t) => /^\(.*\)$/.test(t);

async function openPage(isPhone) {
  phone = isPhone;
  await installFakeDriveSession(cdp);
  if (phone) { await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }); await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); }
  else { await send('Emulation.setTouchEmulationEnabled', { enabled: false }); await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }); }
  await resetBufferLive(cdp);
  await navigate(`http://127.0.0.1:${port}/apps/sketchstudio/index.html`, 10000);
  await waitForApp('svgCanvas'); await sleep(500);
}

const evidence = [];
try {
  for (const isPhone of [false, true]) {
    const P = isPhone ? 'phone 390x844' : 'desktop 1280x800';
    await openPage(isPhone);
    const r = await centre(C);
    // a free tilted line (well inside the canvas, clear of the origin)
    const s = isPhone ? 70 : 160;
    const A0 = { x: r.x - s, y: r.y - s * 0.9 }, B0 = { x: r.x + s * 0.6, y: r.y - s * 0.2 };
    await pressRibbonTool(evalJs, press, 'tool-line');
    await press(A0); await press(B0); await esc(); await esc();
    await pressRibbonTool(evalJs, press, 'tool-select'); await sleep(200);
    const ln = await theLine();
    assert(ln, `${P}: the line is drawn`);
    const { a, b } = ln;
    // the aligned label point: beside the line's middle, perpendicular to it
    const len = Math.hypot(b.x - a.x, b.y - a.y), nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
    const place = { x: Math.round((a.x + b.x) / 2 + nx * 45), y: Math.round((a.y + b.y) / 2 + ny * 45) };
    const place2 = { x: Math.round((a.x + b.x) / 2 - nx * 45), y: Math.round((a.y + b.y) / 2 - ny * 45) };

    // 1. the first dimension: the Dimension tool, the two ends, the label beside the line; Enter keeps its value: a driving aligned one
    await pressRibbonTool(evalJs, press, 'tool-dim');
    await press(a); await press(b);
    if (!phone) { await mouse('mouseMoved', place.x, place.y, 0); await sleep(150); }
    await press(place);
    await waitFor(`(() => { const i = document.getElementById('dimInput'); return !!i && !i.classList.contains('hidden'); })()`, `${P}: the first dimension's value box`, 8000);
    await key('Enter', 'Enter', 13, 0, '\r'); await sleep(300); await esc(); await esc();
    await pressRibbonTool(evalJs, press, 'tool-select'); await sleep(200);
    let ls = await labels();
    assert.strictEqual(ls.length, 1, `${P}: one dimension label: ${JSON.stringify(ls)}`);
    assert(!isRefText(ls[0].text), `${P}: the first dimension is driving: ${ls[0].text}`);

    // 2. made a REFERENCE through its menu
    await menuAt(ls[0]);
    const row = await menuRow('dim-reference');
    assert(row, `${P}: the dimension's menu has "Reference dimension"`);
    await press(row); await sleep(300); await esc();
    ls = await labels();
    assert(ls.length === 1 && isRefText(ls[0].text), `${P}: the first dimension is a reference now: ${JSON.stringify(ls)}`);
    const refText = ls[0].text;

    // 3. a new dimension on the same two points: desktop = the two points selected + D; phone = the Dimension tool's two taps. ACCEPTED,
    // driving: its value box opens, Enter keeps it
    if (!phone) {
      await pressRibbonTool(evalJs, press, 'tool-select'); await esc();
      await click(a); await click(b, 8 /* shift */);
      await mouse('mouseMoved', place2.x, place2.y, 0); await sleep(150);
      await key('d', 'KeyD', 68, 0, 'd');
      await mouse('mouseMoved', place2.x + 2, place2.y + 2, 0); await sleep(150);
      await click({ x: place2.x + 2, y: place2.y + 2 });
    } else {
      await pressRibbonTool(evalJs, press, 'tool-dim');
      await press(a); await press(b); await press(place2);
    }
    const opened = await waitFor(`(() => { const i = document.getElementById('dimInput'); return !!i && !i.classList.contains('hidden'); })()`, `${P}: the new dimension's value box (toast: see below)`, 8000).then(() => true, () => false);
    const t = await toast();
    assert(opened, `${P}: the new dimension's value box opened (a driving one); toast: "${t}"`);
    assert(!/already dimensioned|Already has this dimension/.test(t), `${P}: no refusal notice: "${t}"`);
    await key('Enter', 'Enter', 13, 0, '\r'); await sleep(400); await esc(); await esc();
    ls = await labels();
    const refs = ls.filter((l) => isRefText(l.text)), drv = ls.filter((l) => !isRefText(l.text));
    console.log(`${P}: labels after the second dimension: ${JSON.stringify(ls.map((l) => l.text))}`);
    assert.strictEqual(ls.length, 2, `${P}: two dimension labels: ${JSON.stringify(ls)}`);
    assert(refs.length === 1 && refs[0].text === refText, `${P}: the reference stays: ${JSON.stringify(refs)}`);
    assert.strictEqual(drv.length, 1, `${P}: and the new one is DRIVING (no parentheses): ${JSON.stringify(drv)}`);
    if (phone) {
      // the phone's taps place both labels where the second end was tapped (no finger move between): the new one is dragged aside (Select
      // tool) so the screenshot shows both
      await pressRibbonTool(evalJs, press, 'tool-select'); await sleep(200);
      await finger.drag({ x: drv[0].x, y: drv[0].y }, place2, { steps: 10 }); await sleep(400);
      ls = await labels();
      console.log(`${P}: labels after dragging the new one aside: ${JSON.stringify(ls.map((l) => [l.text, l.x, l.y]))}`);
      assert(ls.length === 2 && Math.hypot(ls[0].x - ls[1].x, ls[0].y - ls[1].y) > 20, `${P}: the two labels apart: ${JSON.stringify(ls)}`);
    }

    // a legible crop of the line and its two labels
    const W = phone ? 390 : 1280, H = phone ? 844 : 800;
    const xs = [a.x, b.x, ...ls.flatMap((l) => [l.l, l.r])], ys = [a.y, b.y, ...ls.flatMap((l) => [l.t, l.b])];
    const x0 = Math.max(0, Math.min(...xs) - 30), y0 = Math.max(0, Math.min(...ys) - 30);
    const clip = { x: x0, y: y0, width: Math.min(W - x0, Math.max(...xs) - x0 + 30), height: Math.min(H - y0, Math.max(...ys) - y0 + 30), scale: 2 };
    const shot = await send('Page.captureScreenshot', { format: 'png', clip });
    const buf = Buffer.from(shot.data, 'base64');
    const name = `${phone ? 'phone' : 'desktop'}-A.png`;
    fs.writeFileSync(path.join(EVID, name), buf);
    evidence.push(`${name} md5 ${crypto.createHash('md5').update(buf).digest('hex')}`);
    console.log(`${P}: A (a reference aligned, then a new dimension on the same points): accepted, driving: ok`);
  }
  console.log(`evidence: ${evidence.join('; ')}`);
  console.log('dimension-held-by-1067-live: ALL CHECKS PASSED');
} finally {
  await cdp.close();
}
