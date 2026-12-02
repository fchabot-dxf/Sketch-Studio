// tests/helpers/dimension-touch-second-pick-1069-live.js (TASK 1088: was tests/dimension-touch-second-pick-1069-live.test.js, ~52 s alone; now
// tests/dimension-touch-second-pick-1069-a-live.test.js (PHASES rows 0-2) and -b-live.test.js (rows 3-6), every check unchanged) - TASK 1069 (BUG-526) in the REAL pages (headless Edge / Chrome via CDP; real touch through
// tests/helpers/touch-gestures.js, real mouse): while a dimension is being placed, a press is its DROP unless it is ON another curve / point within the
// MOUSE reach (20 px), on touch too (owner ruling 2026-11-29, option b). Before: a finger's drop 29 px from the X axis (or on the origin) was a
// second pick within the 40 px touch reach and turned the line's length into an angle / a point-to-line distance, still placing, no box.
// Phases (each: a free tilted line by two presses of the Line tool, the Dimension tool, a press on the line's middle, then):
//   phone 390x844 SketchStudio, Shaper, Trace: the drop 29 px from the X axis (the line's middle above it, 120 px right of the Y axis): the box opens,
//     Enter, ONE label, unbracketed (driving); SketchStudio also: a tap 10 px from the X axis (ON it) still upgrades to the angle "(..°)", no box
//   phone 390x844 Pen Plotter (control, passed before too): the line near the canvas centre (origin in the canvas corner), the drop 50 px below
//   desktop 1280x800 SketchStudio (unchanged): the click 29 px from the X axis drops (box, unbracketed label), 10 px upgrades to the angle
// Screenshots (local only): .evidence/1069/live-<phase>.png.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert';
import { launchBrowser, sleep, sendRealKey } from './cdp-browser.js';
import { touchGestures } from './touch-gestures.js';
import { installFakeDriveSession } from './fake-drive-session.js';
import { resetBufferLive } from './reset-buffer.js';
import { pressRibbonTool } from './ribbon-tool.js';

const EVID = path.resolve('.evidence/1069'); fs.mkdirSync(EVID, { recursive: true });
const HOSTS = {
  sketchstudio: { url: '/apps/sketchstudio/index.html', canvas: '#svgCanvas', enter: null },
  penplotter: { url: '/apps/penplotter/index.html', canvas: '#design-canvas', enter: `document.querySelector('.sk-header-tab[data-tab="design"]').click()` },
  shaper: { url: '/apps/shaper/index.html?analytics=off', canvas: '#design-canvas', enter: `document.querySelector('.sk-header-tab[data-tab="design"]').click()` },
  trace: { url: '/apps/trace/index.html', canvas: '#design-canvas', enter: `document.querySelector('.sk-header-tab[data-tab="edit"]').click()` },
};
// [host, phone, where the line goes ('origin': above the X axis, right of the Y axis; 'centre': the BUG-526 taps), press-2 gap, expect]
const PHASES = [
  ['sketchstudio', true, 'origin', 29, 'drop'], ['sketchstudio', true, 'origin', 10, 'angle'],
  ['shaper', true, 'origin', 29, 'drop'], ['trace', true, 'origin', 29, 'drop'],
  ['penplotter', true, 'centre', 50, 'drop'],
  ['sketchstudio', false, 'origin', 29, 'drop'], ['sketchstudio', false, 'origin', 10, 'angle'],
];

/** The PHASES rows numbered in `pick` (0-based, in order), in its own browser. */
export async function touchSecondPickPhase(pick) {
  const cdp = await launchBrowser({ tag: '1069-touch-pick-' + pick.join(''), width: 1280, height: 800 });
  if (!cdp) { console.log('dimension-touch-second-pick-1069-live: skipped (no headless Edge/Chrome binary installed)'); return false; }
  const { port, send, evalJs, waitFor, navigate } = cdp;
  let phone = false;
  const finger = touchGestures(send, { round: true });
  const mouse = (type, x, y, buttons) => send('Input.dispatchMouseEvent', { type, x: Math.round(x), y: Math.round(y), button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
  const press = async (p) => {
    if (phone) { await finger.tap(p, 70); await sleep(450); return; }
    await mouse('mouseMoved', p.x, p.y, 0); await sleep(60); await mouse('mousePressed', p.x, p.y, 1); await sleep(40); await mouse('mouseReleased', p.x, p.y, 0); await sleep(300);
  };
  const key = (k, code, vk, text = '') => sendRealKey(send, k, code, vk, 0, text).then(() => sleep(300));
  const centre = (sel) => evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  // world (0,0) on screen through the world group's transform
  const originAt = (C) => evalJs(`(() => { const s = document.querySelector('${C}'); const q = new DOMPoint(0, 0).matrixTransform((s.querySelector('g') || s).getScreenCTM()); return { x: Math.round(q.x), y: Math.round(q.y) }; })()`);
  const theLine = (C) => evalJs(`(() => { const e = [...document.querySelectorAll('${C} line.shape-elem')][0]; if (!e) return null; const m = e.getScreenCTM();
    const p = (x, y) => { const q = new DOMPoint(x, y).matrixTransform(m); return { x: Math.round(q.x), y: Math.round(q.y) }; };
    return JSON.stringify({ a: p(+e.getAttribute('x1'), +e.getAttribute('y1')), b: p(+e.getAttribute('x2'), +e.getAttribute('y2')), o: p(0, 0) }); })()`).then((s) => s && JSON.parse(s));
  const boxOpen = () => evalJs(`(() => { const i = document.getElementById('dimInput'); return !!i && !i.classList.contains('hidden'); })()`);
  const labels = (C) => evalJs(`JSON.stringify([...document.querySelectorAll('${C} .dim-label')].map((e) => { const t = e.querySelector('text') || e; const r = t.getBoundingClientRect();
    return { text: t.textContent.trim(), l: r.left, t: r.top, r: r.right, b: r.bottom }; }))`).then(JSON.parse);
  const isRefText = (t) => /^\(.*\)$/.test(t);

  const evidence = [];
  try {
    for (const [host, isPhone, where, gap, expect] of PHASES.filter((_, i) => pick.includes(i))) {
      phone = isPhone;
      const H = HOSTS[host], P = `${host} ${phone ? 'phone 390x844' : 'desktop 1280x800'} (${where}, press 2 ${gap} px: ${expect})`;
      await installFakeDriveSession(cdp);
      if (phone) { await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }); await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); }
      else { await send('Emulation.setTouchEmulationEnabled', { enabled: false }); await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }); }
      await resetBufferLive(cdp);
      await navigate(`http://127.0.0.1:${port}${H.url}`, 15000); await sleep(800);
      if (H.enter) { await evalJs(H.enter); await sleep(1200); }
      await waitFor(`!!document.querySelector('${H.canvas}') && !!document.getElementById('tool-dim')`, `${P}: the canvas`, 15000); await sleep(500);

      // the line: above the X axis and right of the Y axis (its middle 120 px right of the origin, 100 px above; its ends 60 px or more clear of the Y axis, so the Line tool's touch snap leaves them free), or the BUG-526 taps at the canvas centre
      const O = await originAt(H.canvas), r = await centre(H.canvas);
      const [A, B] = where === 'origin' ? [{ x: O.x + 60, y: O.y - 110 }, { x: O.x + 180, y: O.y - 90 }] : [{ x: r.x - 80, y: r.y - 60 }, { x: r.x + 80, y: r.y - 40 }];
      await pressRibbonTool(evalJs, press, 'tool-line'); await press(A); await press(B);
      await pressRibbonTool(evalJs, press, 'tool-select'); await sleep(300);
      const ln = await theLine(H.canvas);
      assert(ln, `${P}: the line is drawn`);
      const M = { x: Math.round((ln.a.x + ln.b.x) / 2), y: Math.round((ln.a.y + ln.b.y) / 2) };
      // press 2: `gap` px from the X axis below the line's middle ('origin'), or `gap` px below the middle ('centre')
      const P2 = where === 'origin' ? { x: M.x, y: ln.o.y - gap } : { x: M.x, y: M.y + gap };
      if (where === 'origin') assert(Math.abs(P2.x - ln.o.x) > 60 && M.y - P2.y < -40, `${P}: press 2 is clear of the Y axis, the origin and the line: ${JSON.stringify({ M, P2, o: ln.o })}`);

      await pressRibbonTool(evalJs, press, 'tool-dim');
      await press(M);
      if (!phone) { await mouse('mouseMoved', P2.x, P2.y, 0); await sleep(200); }
      await press(P2); await sleep(300);
      const opened = await boxOpen();
      let ls = await labels(H.canvas);
      console.log(`${P}: after press 2: box ${opened}, labels ${JSON.stringify(ls.map((l) => l.text))}`);
      if (expect === 'drop') {
        assert.strictEqual(opened, true, `${P}: the value box opens (the press dropped the line's length): labels ${JSON.stringify(ls.map((l) => l.text))}`);
        await key('Enter', 'Enter', 13, '\r'); await sleep(300);
        ls = await labels(H.canvas);
        assert.strictEqual(ls.length, 1, `${P}: one dimension label: ${JSON.stringify(ls)}`);
        assert(!isRefText(ls[0].text) && !/°/.test(ls[0].text), `${P}: the label is the length, unbracketed (driving): "${ls[0].text}"`);
      } else {
        assert.strictEqual(opened, false, `${P}: no box (the press picked the X axis: an angle to place)`);
        assert(ls.length === 1 && /°\)$/.test(ls[0].text), `${P}: the length became the angle to the X axis: ${JSON.stringify(ls.map((l) => l.text))}`);
      }
      // a legible crop of the line, its label and the origin
      const W = phone ? 390 : 1280, Hh = phone ? 844 : 800;
      const xs = [ln.a.x, ln.b.x, P2.x, ...ls.flatMap((l) => [l.l, l.r])], ys = [ln.a.y, ln.b.y, P2.y, ...ls.flatMap((l) => [l.t, l.b])];
      if (where === 'origin') { xs.push(ln.o.x); ys.push(ln.o.y); }
      const x0 = Math.max(0, Math.min(...xs) - 30), y0 = Math.max(0, Math.min(...ys) - 30);
      const clip = { x: x0, y: y0, width: Math.min(W - x0, Math.max(...xs) - x0 + 30), height: Math.min(Hh - y0, Math.max(...ys) - y0 + 30), scale: 2 };
      const shot = await send('Page.captureScreenshot', { format: 'png', clip });
      const buf = Buffer.from(shot.data, 'base64');
      const name = `live-${host}-${phone ? 'phone' : 'desktop'}-${gap}px-${expect}.png`;
      fs.writeFileSync(path.join(EVID, name), buf);
      evidence.push(`${name} md5 ${crypto.createHash('md5').update(buf).digest('hex')}`);
      await key('Escape', 'Escape', 27); await key('Escape', 'Escape', 27);
      console.log(`${P}: ok`);
    }
    console.log(`evidence: ${evidence.join('; ')}`);
    console.log(`dimension-touch-second-pick-1069 rows ${pick.join(' ')}: ALL CHECKS PASSED`);
  } finally {
    await cdp.close();
  }
  return true;
}
