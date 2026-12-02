// tests/helpers/fillet-arc-arc-already-1072-live.js - TASK 1072 (TASK 1088: was tests/fillet-arc-arc-already-1072-live.test.js, ~49 s alone; now
// tests/fillet-arc-arc-already-1072-desktop-live.test.js and -phone-live.test.js, every check unchanged) (BUG-560) in the REAL page (headless Edge / Chrome via CDP, real mouse and real
// touch), SketchStudio and Pen Plotter (the shared Design tab), desktop 1280 x 800 and phone 390 x 844: two ARCS drawn with the Arc tool meeting
// at a corner; Fillet, the corner, a radius, Enter: a fillet arc; then the Fillet tool picks the same corner again: the notice says "This corner
// is already filleted" (was, before task 1072: "Fillet needs a corner between two lines or arcs that meet at an end", the arc-arc fillet was no
// fillet to #core/fillet.js diagnoseNoFillet). The pick is the fillet arc's centre point (a joint of the corner off every curve, so the pick
// is no curve pick: the Fillet tool tells why there is no corner; a pick ON a curve starts the two-curve pick instead). Screenshots (local only):
// .evidence/1072/<host>-<phase>.png.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert';
import { launchBrowser, sleep, sendRealKey } from './cdp-browser.js';
import { touchGestures } from './touch-gestures.js';
import { installFakeDriveSession } from './fake-drive-session.js';
import { resetBufferLive } from './reset-buffer.js';
import { pressRibbonTool } from './ribbon-tool.js';

const ALREADY = 'This corner is already filleted';
const EVID = path.resolve('.evidence/1072'); fs.mkdirSync(EVID, { recursive: true });
/** Both hosts on the desktop (1280 x 800, a mouse: `onPhone` false) or a phone (390 x 844, touch: `onPhone` true), in its own browser. */
export async function filletArcArcPhase(onPhone) {
  const cdp = await launchBrowser({ tag: '1072-fillet-arc-arc-' + (onPhone ? 'phone' : 'desktop'), width: 1280, height: 800 });
  if (!cdp) { console.log('fillet-arc-arc-already-1072-live: skipped (no headless Edge/Chrome binary installed)'); return false; }
  const { port, send, evalJs, waitFor, navigate, waitForApp } = cdp;
  let phone = false, C = '#svgCanvas';
  const mouse = (type, x, y, buttons) => send('Input.dispatchMouseEvent', { type, x: Math.round(x), y: Math.round(y),
    button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
  const finger = touchGestures(send, { round: true }); // TASK 1064: a finger gesture is sent whole (tests/helpers/touch-gestures.js)
  const click = async (p) => { await mouse('mouseMoved', p.x, p.y, 0); await sleep(60); await mouse('mousePressed', p.x, p.y, 1); await sleep(40); await mouse('mouseReleased', p.x, p.y, 0); await sleep(300); };
  const press = async (p) => { if (phone) { await finger.tap(p, 70); await sleep(450); } else await click(p); };
  const key = (k, code, vk, text = '') => sendRealKey(send, k, code, vk, 0, text).then(() => sleep(300));
  const esc = () => key('Escape', 'Escape', 27);
  const centre = (sel) => evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
  // the newest toast's text and how many show
  const toasts = () => evalJs(`(() => { const c = document.getElementById('notification-container'); return JSON.stringify({ n: c ? c.children.length : 0,
    last: c && c.lastElementChild ? c.lastElementChild.textContent.replace(/\\s+/g, ' ').trim() : '' }); })()`).then(JSON.parse);
  // the canvas's arcs, read from the SVG path's A command (screen: start, end, radius, centre: the SVG arc's endpoint-to-centre form, rx = ry)
  const arcs = () => evalJs(`JSON.stringify([...document.querySelectorAll('${C} path.shape-elem')].map((e) => { const m = e.getScreenCTM(); const d = e.getAttribute('d');
    const n = d.match(/-?\\d+(\\.\\d+)?(e-?\\d+)?/g).map(Number); const p = (x, y) => { const q = new DOMPoint(x, y).matrixTransform(m); return { x: Math.round(q.x), y: Math.round(q.y) }; };
    const [x1, y1, r, , , large, sweep, x2, y2] = n; const hx = (x1 - x2) / 2, hy = (y1 - y2) / 2, h2 = hx * hx + hy * hy;
    const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (r * r - h2) / h2));
    return { id: e.dataset.shapeId, d, s: p(x1, y1), e: p(x2, y2), c: p(k * hy + (x1 + x2) / 2, -k * hx + (y1 + y2) / 2), r: r * m.a }; }))`).then(JSON.parse);
  const worldPerPx = () => evalJs(`(() => { const e = document.querySelector('${C} path.shape-elem'); return e ? 1 / e.getScreenCTM().a : null; })()`);

  async function openPage(host, isPhone) {
    phone = isPhone;
    await installFakeDriveSession(cdp);
    if (phone) { await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }); await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); }
    else { await send('Emulation.setTouchEmulationEnabled', { enabled: false }); await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }); }
    await resetBufferLive(cdp);
    await navigate(`http://127.0.0.1:${port}/apps/${host}/index.html`, 10000);
    if (host === 'sketchstudio') { C = '#svgCanvas'; await waitForApp('svgCanvas'); }
    else {
      C = '#design-canvas';
      await waitFor(`!!document.querySelector('.sk-header-tab[data-tab="design"]')`, `${host}: the Design tab button`);
      // the Design stage: its header button (on the phone the stage buttons live in the closed drawer: Design is the stage it opens on)
      const tab = await evalJs(`(() => { const b = document.querySelector('.sk-header-tab[data-tab="design"]'); const r = b.getBoundingClientRect(); return { w: r.width, active: b.classList.contains('active') }; })()`);
      if (tab.w > 0) await press(await centre('.sk-header-tab[data-tab="design"]'));
      else assert(tab.active, `${host}: the Design stage is the one open`);
      await waitForApp('design-canvas');
      await waitFor(`document.querySelector('#design-canvas').getBoundingClientRect().width > 0`, `${host}: the design canvas`);
    }
    await sleep(500);
  }

  const evidence = [];
  try {
    for (const host of ['sketchstudio', 'penplotter']) {
      for (const isPhone of [onPhone]) {
        const P = `${host} ${isPhone ? 'phone 390x844' : 'desktop 1280x800'}`;
        await openPage(host, isPhone);
        const r = await centre(C);
        const s = isPhone ? 110 : 130;
        // the corner K; arc A: centre K - (s, 0), from the point above its centre to K; arc B: centre K + (0, s), from K to the point right of
        // its centre. At K, A runs vertical and B horizontal: a 90-degree corner of two arcs. B starts on A's end as drawn (a grid snap may move it)
        const K0 = { x: r.x + (isPhone ? 10 : 40), y: r.y - 60 };
        const cA = { x: K0.x - s, y: K0.y }, sA = { x: K0.x - s, y: K0.y - s };
        await pressRibbonTool(evalJs, press, 'tool-arc');
        await press(cA); await press(sA);
        if (!phone) { await mouse('mouseMoved', (sA.x + K0.x) / 2 + s * 0.2, (sA.y + K0.y) / 2 - s * 0.2, 0); await sleep(80); }
        await press(K0); await esc();
        const arcA = await arcs();
        assert.strictEqual(arcA.length, 1, `${P}: arc A is drawn: ${JSON.stringify(arcA)}`);
        const K = arcA[0].e, cB = { x: K.x, y: K.y + s }, eB = { x: K.x + s, y: K.y + s };
        await pressRibbonTool(evalJs, press, 'tool-arc');
        await press(cB); await press(K);
        if (!phone) { await mouse('mouseMoved', (K.x + eB.x) / 2 + s * 0.2, (K.y + eB.y) / 2 - s * 0.2, 0); await sleep(80); }
        await press(eB); await esc(); await esc();
        const drawn = await arcs();
        console.log(`${P}: arcs drawn: ${JSON.stringify(drawn.map((a) => ({ s: a.s, e: a.e, r: Math.round(a.r) })))}`);
        assert.strictEqual(drawn.length, 2, `${P}: two arcs are drawn: ${JSON.stringify(drawn)}`);
        assert(drawn.some((d) => d.id !== arcA[0].id && Math.hypot(d.s.x - K.x, d.s.y - K.y) <= 1), `${P}: arc B starts at arc A's end K: ${JSON.stringify(drawn)}`);

        // Fillet the corner K with a radius of about 0.4 of the arcs' (in document units, 2 decimals): its centre is farther from every curve than
        // a pick reaches (SNAP.JOINT_PX 30 px)
        const R = +((s * 0.4) * (await worldPerPx())).toFixed(2);
        await pressRibbonTool(evalJs, press, 'tool-fillet');
        await press(K);
        await waitFor(`!!document.getElementById('fillet-radius-input')`, `${P}: the fillet radius box`, 8000);
        await evalJs(`(() => { const i = document.getElementById('fillet-radius-input'); i.focus(); i.select(); })()`);
        for (const ch of String(R)) await send('Input.dispatchKeyEvent', { type: 'char', text: ch });
        await key('Enter', 'Enter', 13, '\r');
        await waitFor(`!document.getElementById('fillet-radius-input')`, `${P}: the radius box closes`, 8000);
        const after = await arcs();
        assert.strictEqual(after.length, 3, `${P}: the fillet arc is added: ${JSON.stringify(after)}`);
        const fil = after.reduce((a, b) => (a.r < b.r ? a : b));
        const fc = fil.c;
        const off = (p, q) => Math.abs(Math.hypot(p.x - q.x, p.y - q.y) - fil.r);
        console.log(`${P}: fillet R ${R} (screen r ${Math.round(fil.r)} px), rims ${JSON.stringify([fil.s, fil.e])}, centre ${JSON.stringify(fc)}`);
        assert(off(fc, fil.s) < 3 && off(fc, fil.e) < 3, `${P}: the fillet arc's centre is r from both rims: ${JSON.stringify(fil)}`);

        // the Fillet tool, the same corner again (the fillet arc's centre): the notice
        await esc();
        await pressRibbonTool(evalJs, press, 'tool-fillet');
        const n0 = (await toasts()).n;
        await press(fc);
        await sleep(300);
        const t = await toasts();
        console.log(`${P}: the second Fillet pick at the corner: toast "${t.last}" (toasts ${n0} -> ${t.n})`);
        // a legible crop of the two arcs, the fillet and the toast
        const W = phone ? 390 : 1280, H = phone ? 844 : 800;
        const toastBox = await evalJs(`(() => { const c = document.getElementById('notification-container'); const e = c && c.lastElementChild; if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; })()`);
        const xs = [cA.x, sA.x, eB.x, K.x, ...(toastBox ? [toastBox.l, toastBox.r] : [])], ys = [sA.y, eB.y, K.y, ...(toastBox ? [toastBox.t, toastBox.b] : [])];
        const x0 = Math.max(0, Math.min(...xs) - 20), y0 = Math.max(0, Math.min(...ys) - 20);
        const clip = { x: x0, y: y0, width: Math.min(W - x0, Math.max(...xs) - x0 + 20), height: Math.min(H - y0, Math.max(...ys) - y0 + 20), scale: phone ? 1 : 1.5 };
        const shot = await send('Page.captureScreenshot', { format: 'png', clip });
        const buf = Buffer.from(shot.data, 'base64');
        const name = `${host}-${phone ? 'phone' : 'desktop'}.png`;
        fs.writeFileSync(path.join(EVID, name), buf);
        evidence.push(`${name} md5 ${crypto.createHash('md5').update(buf).digest('hex')}`);
        assert(t.n > n0 && t.last.includes(ALREADY), `${P}: the notice says "${ALREADY}": "${t.last}"`);
        assert.strictEqual(await evalJs(`!!document.getElementById('fillet-radius-input')`), false, `${P}: no fillet radius box opens`);

        await esc(); await esc();
        console.log(`${P}: two arcs filleted, the same corner again: "${ALREADY}": ok`);
      }
    }
    console.log(`evidence: ${evidence.join('; ')}`);
    console.log(`fillet-arc-arc-already-1072-${onPhone ? 'phone' : 'desktop'}-live: ALL CHECKS PASSED`);
  } finally {
    await cdp.close();
  }
  return true;
}
