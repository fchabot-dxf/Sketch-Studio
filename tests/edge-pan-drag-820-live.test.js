// tests/edge-pan-drag-820-live.test.js — TASK 1096 (BUG-820) in the REAL Shaper Design canvas (headless, real CDP mouse on desktop 1280x800, real
// CDP touch on a phone 390x844): a sketch line dragged into the canvas's EDGE-PAN band (the bottom 5 %) and HELD there still for 1 s. The edge pan
// scrolls the view (after its 200 ms delay) and the dragged geometry follows it, as in Fusion: it stays under the cursor while the view scrolls.
// Two drags: a BODY drag (the line pressed at its middle: its end keeps the cursor's offset) and a POINT drag (the line's end pressed: the end is at
// the cursor). Checked while the pointer is still held (after the 1 s) and again after the release. Before (BUG-820): the view moved from y -8 to
// about 18 while the line stayed where the last pointer move had put it (26 world units away from the cursor on release).
// Evidence: .evidence/1096/edge-<tag>-<kind>-held.png (the canvas around the held pointer, zoomed 2x).
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep, sendRealKey } from './helpers/cdp-browser.js';
import { installFakeDriveSession } from './helpers/fake-drive-session.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { pressRibbonTool } from './helpers/ribbon-tool.js';
import { touchGestures } from './helpers/touch-gestures.js';

const EVIDENCE_DIR = path.resolve('.evidence/1096');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const failures = [];
const check = (ok, msg) => { if (!ok) { failures.push(msg); console.log('  FAIL ' + msg); } else console.log('  ok ' + msg); };
const ST = 'window.__designController.state';
const P = { x: 20, y: 10 }, Q = { x: 45, y: 20 }; // world mm: the line, clear of the origin's axes
const HOLD_MS = 1000; // the pointer held still in the band (EDGE_DELAY_MS is 200)

async function run({ width, height, tag }) {
  const label = `${width}x${height}`;
  const isPhone = width <= 640;
  const cdp = await launchBrowser({ tag: `820-${tag}`, width, height,
    args: ['--host-resolver-rules=MAP *googleapis.com ~NOTFOUND, MAP *google.com ~NOTFOUND, MAP *gstatic.com ~NOTFOUND, MAP *shapertools.com ~NOTFOUND'] });
  if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
  const { port, send, evalJs, waitFor, waitForApp, navigate, close } = cdp;
  const mouse = (type, p, buttons) => send('Input.dispatchMouseEvent', { type, x: Math.round(p.x), y: Math.round(p.y), button: type === 'mouseMoved' && !buttons ? 'none' : 'left',
    buttons: buttons !== undefined ? buttons : type === 'mousePressed' ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1 });
  const finger = touchGestures(send, { round: true });
  const tap = async (p) => {
    if (isPhone) await finger.tap(p, 60);
    else { await mouse('mouseMoved', p); await sleep(40); await mouse('mousePressed', p); await sleep(40); await mouse('mouseReleased', p); }
    await sleep(200);
  };
  const w2s = (wx, wy) => evalJs(`(() => { const svg = document.getElementById('design-canvas'); const pt = svg.createSVGPoint(); pt.x = ${wx}; pt.y = ${wy}; const p = pt.matrixTransform(svg.getScreenCTM()); return { x: p.x, y: p.y }; })()`);
  const esc = async () => { await sendRealKey(send, 'Escape', 'Escape', 27, 0, ''); await sleep(150); };
  const view = () => evalJs(`(() => { const v = ${ST}.view; return { x: v.x, y: v.y, w: v.w }; })()`);
  const joints = () => evalJs(`(() => { const st = ${ST}; const s = st.shapes.find((x) => x.type === 'line'); return s.joints.map((j) => ({ id: j, x: st.joints.get(j).x, y: st.joints.get(j).y })); })()`);
  // One synchronous JS turn: edgePanLoop updates view, joints, and screenCTM together, so split evalJs calls can straddle a pan step.
  const snapshot = (qid, p) => evalJs(`(() => {
    const st = ${ST}, svg = document.getElementById('design-canvas'), ctm = svg.getScreenCTM();
    const toPt = (m, x, y) => { const pt = svg.createSVGPoint(); pt.x = x; pt.y = y; const r = pt.matrixTransform(m); return { x: r.x, y: r.y }; };
    const j = st.joints.get(${JSON.stringify(qid)});
    const q = j ? { id: ${JSON.stringify(qid)}, x: j.x, y: j.y } : null;
    const d = st.drag ? { type: st.drag.type, body: !!st.drag.body, startWorld: st.drag.startWorld ? { x: st.drag.startWorld.x, y: st.drag.startWorld.y } : null } : null;
    return { v: { x: st.view.x, y: st.view.y, w: st.view.w }, d, q, cw: toPt(ctm.inverse(), ${Math.round(p.x)}, ${Math.round(p.y)}), qs: q ? toPt(ctm, q.x, q.y) : null };
  })()`);
  const canvasRect = () => evalJs(`(() => { const r = document.getElementById('design-canvas').getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; })()`);
  const resetView = () => evalJs(`(async () => { const st = ${ST}; st.view.x = 30; st.view.y = 15; st.view.w = 110;
      const { updateViewBox } = await import('/packages/ui/input-handlers/pan-zoom.js'); updateViewBox(document.getElementById('design-canvas'), st.view); })()`);
  const shot = async (name, at) => {
    const R = 70; const { data } = await send('Page.captureScreenshot', { format: 'png', clip: { x: Math.max(0, at.x - R), y: Math.max(0, at.y - R), width: 2 * R, height: 2 * R, scale: 2 } });
    const f = path.join(EVIDENCE_DIR, `${name}.png`); fs.writeFileSync(f, Buffer.from(data, 'base64')); return f;
  };

  try {
    await installFakeDriveSession(cdp);
    if (isPhone) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true });
      await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      await send('Emulation.setEmitTouchEventsForMouse', { enabled: false });
    }
    await resetBufferLive(cdp);
    await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000);
    await waitFor(`!!document.querySelector('.sk-header-tab[data-tab="design"]')`, 'shaper design tab', 12000);
    await evalJs(`document.querySelector('.sk-header-tab[data-tab="design"]').click()`);
    await waitForApp('design-canvas');
    await waitFor(`!!(${ST}) && document.getElementById('design-canvas').getBoundingClientRect().width > 0`, 'design controller', 12000);
    await sleep(400);
    if (!isPhone) await evalJs(`(() => { const b = document.querySelector('.sk-browser'); const t = document.querySelector('.sk-browser-toggle'); if (b && t && !b.classList.contains('collapsed')) t.click(); })()`);
    await esc();
    const magnet = await evalJs(`import('/packages/ui/snap-magnet.js').then((m) => m.getMagnetThreshold('grid', true))`); // the grid magnet, held (screen px)
    for (const kind of ['body', 'point']) { // each drag on a fresh line, drawn with the Line tool
      await evalJs(`(async () => { const st = ${ST}; const m = await import('/packages/ui/input-manager.js'); m.switchToTool(st, 'select'); st.clearDocument(); })()`);
      await resetView(); await sleep(200);
      await pressRibbonTool(evalJs, tap, 'tool-line'); await sleep(120);
      await tap(await w2s(P.x, P.y)); await tap(await w2s(Q.x, Q.y)); await esc();
      await pressRibbonTool(evalJs, tap, 'tool-select'); await sleep(150); await esc();
      const J0 = await joints();
      const q0 = J0.reduce((a, b) => (b.x > a.x ? b : a)), p0 = J0.find((j) => j !== q0);
      const grab = kind === 'body' ? { x: (p0.x + q0.x) / 2, y: (p0.y + q0.y) / 2 } : { x: q0.x, y: q0.y };
      const r = await canvasRect();
      const a = await w2s(grab.x, grab.y);
      // the held pointer: inside the bottom 5 % band (12 px above the canvas's bottom), a little left of the press (no H / V with the press)
      const b = { x: Math.round(a.x - 23), y: Math.round(r.top + r.height - 12) };
      const pts = []; for (let i = 1; i <= 16; i++) pts.push({ x: Math.round(a.x + (b.x - a.x) * i / 16), y: Math.round(a.y + (b.y - a.y) * i / 16) });
      let held = null;
      const readHeld = async () => {
        held = { ...(await snapshot(q0.id, b)), shot: await shot(`edge-${tag}-${kind}-held`, b) };
      };
      const v0 = await view();
      if (isPhone) await finger.drag(a, b, { path: pts, pressMs: 40, stepMs: 25, endMs: HOLD_MS, beforeLift: readHeld });
      else {
        await mouse('mouseMoved', a); await sleep(60); await mouse('mousePressed', a); await sleep(60);
        for (const p of pts) { await mouse('mouseMoved', p, 1); await sleep(25); }
        await sleep(HOLD_MS); await readHeld();
        await mouse('mouseReleased', b);
      }
      await sleep(300);
      const { q: q1, cw: cw1, qs: q1s } = await snapshot(q0.id, b);
      const sw = held.d && held.d.startWorld;
      // where q must be: a body drag keeps the press's offset (q0 - startWorld), a point drag puts q at the cursor
      const want = (cw) => kind === 'body' ? { x: q0.x + cw.x - sw.x, y: q0.y + cw.y - sw.y } : { x: cw.x, y: cw.y };
      const wHeld = sw ? want(held.cw) : null, wRel = sw ? want(cw1) : null;
      const fx = (p) => p ? `(${p.x.toFixed(4)}, ${p.y.toFixed(4)})` : 'null';
      console.log(`[${label} ${kind}] view y ${v0.y.toFixed(2)} -> ${held.v.y.toFixed(2)}; held: q ${fx(held.q)} want ${fx(wHeld)} cursor ${fx(held.cw)}; released: q ${fx(q1)} want ${fx(wRel)}; evidence ${held.shot}`);
      check(held.d && (kind === 'body' ? held.d.type === 'line' && held.d.body : held.d.type === 'joint' || held.d.type === 'cluster'), `[${label} ${kind}] the press is a ${kind} drag (${JSON.stringify(held.d && { type: held.d.type, body: held.d.body })})`);
      check(held.v.y - v0.y > 3, `[${label} ${kind}] the edge pan scrolled the view while the pointer was held (view y ${v0.y.toFixed(2)} -> ${held.v.y.toFixed(2)})`);
      if (kind === 'body') { // a body drag takes no snap (TASK 1032): exactly the cursor's offset
        check(wHeld && Math.hypot(held.q.x - wHeld.x, held.q.y - wHeld.y) < 1e-3, `[${label} ${kind}] while held after the pan, the dragged end follows the cursor: ${fx(held.q)} vs ${fx(wHeld)}`);
        check(wRel && Math.hypot(q1.x - wRel.x, q1.y - wRel.y) < 1e-3, `[${label} ${kind}] after the release, the dragged end is at the cursor: ${fx(q1)} vs ${fx(wRel)}`);
      } else { // a point drag snaps to the grid crossing the cursor is within the grid magnet of: the end is at the cursor or on that crossing
        const dHeld = Math.hypot(held.qs.x - b.x, held.qs.y - b.y), dRel = Math.hypot(q1s.x - b.x, q1s.y - b.y);
        check(dHeld <= magnet, `[${label} ${kind}] while held after the pan, the dragged end follows the cursor: ${fx(held.q)} vs ${fx(wHeld)}, ${dHeld.toFixed(1)} px from the cursor (grid magnet ${magnet} px)`);
        check(dRel <= magnet, `[${label} ${kind}] after the release, the dragged end is at the cursor: ${fx(q1)} vs ${fx(wRel)}, ${dRel.toFixed(1)} px from the cursor (grid magnet ${magnet} px)`);
      }
      await esc();
    }
    console.log(`[${label}] done`);
  } finally {
    await close();
  }
}

await run({ width: 1280, height: 800, tag: 'desktop' });
await run({ width: 390, height: 844, tag: 'phone' });
assert.deepStrictEqual(failures, [], `${failures.length} check(s) failed`);
console.log('edge-pan-drag-820-live: PASS');
