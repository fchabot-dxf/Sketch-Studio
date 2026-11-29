// tests/refusals-1052-live.test.js — TASK 1052 (live headless, real mouse and real touch via CDP, SketchStudio desktop 1280 x 800 and phone 390 x 844):
// BUG-490. A FREE 3-point rectangle drawn at an angle (the Rectangle tool's 3-Point row: Perpendicular + 2 Parallel, a rotation DOF), then the
// H/V tool on its side 2 (nearer horizontal: the tool makes a Horizontal). Before task 1052 it was refused ("Sketch geometry over constrained":
// the solve from the drawn pose collapsed the side); now it is accepted, side 2 is horizontal and the rectangle stays a rectangle of the same
// size (turned). The node twin (A BUG-471, B, the controls, undo): tests/refusals-1052-node.test.js. Screenshots: .evidence/1052/live-*.png
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser, sleep, sendRealKey } from './helpers/cdp-browser.js';
import { resetBufferLive } from './helpers/reset-buffer.js';

const EVIDENCE_DIR = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), '.evidence', '1052');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const failures = [];
const check = (ok, msg) => { if (!ok) { failures.push(msg); console.log('  FAIL ' + msg); } else console.log('  ok ' + msg); };

async function run({ width, height, tag }) {
  const isPhone = width <= 640;
  const cdp = await launchBrowser({ tag: `1052-${tag}`, width, height });
  if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
  const { port, send, evalJs, waitFor, waitForApp, navigate, close, flushAutosave } = cdp;
  const mouse = (type, p) => send('Input.dispatchMouseEvent', { type, x: Math.round(p.x), y: Math.round(p.y), button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1 });
  const touch = (type, p) => send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: Math.round(p.x), y: Math.round(p.y), id: 1, radiusX: 1, radiusY: 1, force: 1 }] });
  const move = async (p) => { if (!isPhone) { await mouse('mouseMoved', p); await sleep(60); } };
  const tap = async (p) => {
    if (isPhone) { await touch('touchStart', p); await sleep(60); await touch('touchEnd', p); }
    else { await mouse('mouseMoved', p); await sleep(50); await mouse('mousePressed', p); await sleep(40); await mouse('mouseReleased', p); }
    await sleep(250);
  };
  const esc = async () => { await sendRealKey(send, 'Escape', 'Escape', 27, 0, ''); await sleep(150); };
  const readDoc = async () => {
    await flushAutosave();
    return evalJs(`import('/packages/ui/project-store.js').then(async (m) => { const buf = await m.getProjectStore().readBuffer(); const t = buf && buf.tabs ? (buf.tabs[buf.active || 0] || buf.tabs[0]) : null; return t && t.doc ? t.doc.geometry : null; })`);
  };
  const rectOf = (sel) => evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2) }; })()`);
  const shot = async (name, pts, pad = 60) => {
    await sleep(250);
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const x = Math.max(0, Math.min(...xs) - pad), y = Math.max(0, Math.min(...ys) - pad);
    const clip = { x, y, width: Math.min(width - x, Math.max(...xs) - Math.min(...xs) + 2 * pad), height: Math.min(height - y, Math.max(...ys) - Math.min(...ys) + 2 * pad), scale: isPhone ? 2 : 2.5 };
    const { data } = await send('Page.captureScreenshot', { format: 'png', clip });
    const file = path.join(EVIDENCE_DIR, `live-${name}-${tag}.png`);
    fs.writeFileSync(file, Buffer.from(data, 'base64'));
    console.log('  screenshot', path.relative(process.cwd(), file));
  };
  /** a ribbon tool's button, or its row in its section's dropdown when the bar has no room for it */
  const pickTool = async (tool) => {
    const hidden = await evalJs(`(() => { const b = document.getElementById('tool-${tool}'); return !b || b.hidden || b.getBoundingClientRect().width === 0; })()`);
    if (hidden) {
      const section = await evalJs(`document.getElementById('tool-${tool}').closest('.sk-ribbon-group').dataset.section`);
      const sec = await rectOf(`.sk-ribbon-group[data-section="${section}"] .sk-ribbon-group-label`);
      await tap({ x: sec.cx, y: sec.cy });
      await waitFor(`!!document.querySelector('.sk-ribbon-sect-menu.show')`, 'the section dropdown');
      const row = await rectOf(`.sk-ribbon-sect-menu.show .sk-ribbon-sect-item[data-id="tool-${tool}"]`);
      await tap({ x: row.cx, y: row.cy });
    } else {
      const b = await rectOf(`#tool-${tool}`);
      await tap({ x: b.cx, y: b.cy });
    }
    await waitFor(`!document.querySelector('.sk-ribbon-sect-menu.show')`, 'the dropdown closed');
  };
  const pickVariant = async (tool, variant) => {
    await pickTool(tool);
    await waitFor(`!!document.querySelector('.sk-ribbon-menu.show [data-mode="${variant}"]')`, `the ${tool} variant menu`);
    const row = await rectOf(`.sk-ribbon-menu.show [data-mode="${variant}"]`);
    await tap({ x: row.cx, y: row.cy });
    await waitFor(`!document.querySelector('.sk-ribbon-menu.show')`, 'the variant menu closed');
  };
  // the document's sides, in drawing order, as world segments
  const toScreen = (j) => evalJs(`import('/packages/ui/coords.js').then((m) => { const p = m.worldToScreen(document.getElementById('svgCanvas'), { x: ${j.x}, y: ${j.y} }); return { x: p.x, y: p.y }; })`);
  const jointOf = (g, id) => (g.joints || []).find((j) => (Array.isArray(j) ? j[0] : j.id) === id);
  const xy = (j) => (Array.isArray(j) ? { x: j[1].x, y: j[1].y } : { x: j.x, y: j.y });
  const sideDirs = (g, sides) => sides.map((s) => { const a = xy(jointOf(g, s.joints[0])), b = xy(jointOf(g, s.joints[1])); return { dx: b.x - a.x, dy: b.y - a.y, len: Math.hypot(b.x - a.x, b.y - a.y), a, b }; });
  const toasts = () => evalJs(`[...document.querySelectorAll('#notification-container [data-level]')].map((e) => e.textContent.trim())`);

  try {
    if (isPhone) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'portraitPrimary', angle: 0 } });
      await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    }
    await resetBufferLive(cdp);
    await navigate(`http://127.0.0.1:${port}/apps/sketchstudio/index.html`, 10000);
    await waitForApp('svgCanvas');
    await sleep(300);
    const r = await evalJs(`(() => { const r = document.getElementById('svgCanvas').getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; })()`);

    // 1. a 3-Point Rectangle, its first side up at 50 degrees (screen), the second side across at -40 (nearer horizontal)
    await pickVariant('rect', 'rect-3pt');
    const s = Math.min(r.w, r.h), t = 50 * Math.PI / 180, L1 = 0.26 * s, W = 0.16 * s;
    const p0 = { x: Math.round(r.l + r.w * 0.38), y: Math.round(r.t + r.h * 0.62) };
    const p1 = { x: Math.round(p0.x + L1 * Math.cos(t)), y: Math.round(p0.y - L1 * Math.sin(t)) };
    const p2 = { x: Math.round(p1.x + W * Math.sin(t)), y: Math.round(p1.y + W * Math.cos(t)) };
    for (const p of [p0, p1, p2]) { await move(p); await tap(p); }
    await esc(); await esc();
    const g0 = await readDoc();
    const sides = (g0.shapes || []).filter((x) => x.type === 'line' && !x.isConstruction);
    check(sides.length === 4 && (g0.constraints || []).map((c) => c.type).sort().join(',') === 'parallel,parallel,perpendicular', `[${tag}] a free 3-point rectangle: 4 sides, Perpendicular + 2 Parallel (${(g0.constraints || []).map((c) => c.type).join(',')})`);
    const d0 = sideDirs(g0, sides);
    const ang0 = Math.atan2(d0[1].dy, d0[1].dx) * 180 / Math.PI;
    check(Math.abs(Math.sin(ang0 * Math.PI / 180)) > 0.5 && Math.abs(d0[1].dx) > Math.abs(d0[1].dy), `[${tag}] side 2 is drawn at ${ang0.toFixed(2)} deg (off horizontal, nearer horizontal than vertical: the H/V tool makes a Horizontal)`);
    const corners = [p0, p1, p2, { x: p0.x + p2.x - p1.x, y: p0.y + p2.y - p1.y }];
    await shot('before', corners);

    // 2. the H/V tool, a tap on side 2's midpoint
    await pickTool('hv');
    const mid = await toScreen({ x: (d0[1].a.x + d0[1].b.x) / 2, y: (d0[1].a.y + d0[1].b.y) / 2 });
    await move(mid); await tap(mid);
    const notices = await toasts();
    await esc();
    const g1 = await readDoc();
    const hv = (g1.constraints || []).slice((g0.constraints || []).length);
    const same = (c) => Array.isArray(c.joints) && c.joints.length === 2 && c.joints.every((j) => sides[1].joints.includes(j));
    check(hv.length === 1 && hv[0].type === 'horizontal' && same(hv[0]), `[${tag}] the Horizontal on side 2 is ACCEPTED (${JSON.stringify(hv.map((c) => c.type))}; was refused "Sketch geometry over constrained")`);
    check(!notices.includes('Sketch geometry over constrained'), `[${tag}] no over-constrained notice (${JSON.stringify(notices)})`);
    const d1 = sideDirs(g1, sides);
    check(Math.abs(d1[1].dy) < 1e-6 * d1[1].len, `[${tag}] side 2 is horizontal (dy ${d1[1].dy.toExponential(2)})`);
    const right = d1.every((d, i) => { const e = d1[(i + 1) % 4]; return Math.abs(d.dx * e.dx + d.dy * e.dy) < 1e-6 * d.len * e.len; });
    check(right && d1.every((d, i) => Math.abs(d.len - d0[i].len) < 1e-6), `[${tag}] it stays a rectangle of the same size, turned (${d0.map((d) => d.len.toFixed(3)).join(' ')} -> ${d1.map((d) => d.len.toFixed(3)).join(' ')})`);
    const after = [];
    for (const d of d1) after.push(await toScreen(d.a));
    await shot('after', after);
  } finally {
    await close();
  }
}

await run({ width: 1280, height: 800, tag: 'desktop' });
await run({ width: 390, height: 844, tag: 'phone' });
assert.deepStrictEqual(failures, [], `${failures.length} check(s) failed`);
console.log('refusals-1052-live: PASS');
