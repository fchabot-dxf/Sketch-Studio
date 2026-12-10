// tests/selection-readout-1174-live.test.js: TASK 1174 (live headless, REAL mouse / touch): the selection readout (#ui/selection-readout.js) in the shared
// footer's right side, in the real SketchStudio and on Shaper's Design tab.
//  1. SketchStudio desktop 1440 x 900: hidden on an empty sketch; draw a line, select it: "Line · Length <its length> mm" (the drawn line's own length,
//     read from its SVG); draw a centre arc, select it: "Arc · Length <its path length> mm · R <r> mm"; Shift-select the line too: "2 curves · Total length
//     <the sum> mm"; Esc: hidden; the line again, Shift-drag its end: the text follows DURING the drag (the release leaves nothing selected, TASK 1020:
//     hidden), the line selected again reads the new length; the document unit to inch:
//     the text in inches. The readout sits in the footer row, right of every left-group button and left of the right group, inside the footer.
//  2. Shaper desktop: on its Design tab, a selected line shows "Line · Length ... mm".
//  3. SketchStudio phone 390 x 844 (touch): line and arc selected: the readout without its words ("<n> mm", "<n> mm · R <r> mm"), above the footer, clear
//     of every footer button, inside the screen.
//  4. SketchStudio phone landscape 844 x 390 (touch): a selected line: the same, clear of the floating footer's buttons.
// Screenshots (cropped, legible) in .evidence/1174/.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep, sendRealKey } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { pressRibbonTool } from './helpers/ribbon-tool.js';

const EVID = path.join(process.cwd(), '.evidence', '1174');
fs.mkdirSync(EVID, { recursive: true });

const cdp = await launchBrowser({ tag: '1174-readout', width: 1440, height: 900 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { port, send, evalJs, waitFor, navigate, waitForApp } = cdp;
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
let touch = false;
const finger = touchGestures(send, { id: 0 });
const mouse = (type, p, buttons = 0, modifiers = 0) => send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, modifiers, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
const press = async (p, modifiers = 0) => {
  if (touch) { await finger.tap(p, 40); await sleep(300); return; }
  await mouse('mouseMoved', p); await sleep(40); await mouse('mousePressed', p, 1, modifiers); await sleep(40); await mouse('mouseReleased', p, 0, modifiers); await sleep(250);
};
const hover = async (p) => { if (!touch) { await mouse('mouseMoved', p); await sleep(120); } };
const esc = async () => { await sendRealKey(send, 'Escape', 'Escape', 27, 0, ''); await sleep(200); };
const shot = async (file, clip) => {
  const r = await send('Page.captureScreenshot', { format: 'png', clip: { x: Math.max(0, clip.x), y: Math.max(0, clip.y), width: clip.width, height: clip.height, scale: 2 } });
  fs.writeFileSync(path.join(EVID, file), Buffer.from(r.data, 'base64'));
};

// the readout and the footer's buttons, as drawn
const read = () => evalJs(`(() => {
  const el = document.querySelector('.sk-sel-readout');
  if (!el) return null;
  const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; };
  const shown = !el.hidden && getComputedStyle(el).display !== 'none';
  const f = el.closest('footer');
  const buttons = f ? [...f.querySelectorAll('button')].filter((b) => !b.hidden && b.getClientRects().length && getComputedStyle(b).display !== 'none' && b.getBoundingClientRect().width > 0).map((b) => ({ id: b.id || b.className, ...box(b) })) : [];
  return { shown, text: shown ? el.innerText.replace(/\\s+/g, ' ').trim() : '', full: el.title, box: shown ? box(el) : null, footer: f ? box(f) : null, buttons, vw: innerWidth, vh: innerHeight,
    pe: getComputedStyle(el).pointerEvents };
})()`);
const overlaps = (a, b) => a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
const num = (s) => Number(String(s).replace(/[^0-9.]/g, ''));
const round3 = (v) => Math.round(v * 1000) / 1000;

// the drawn curves (their SVG in world units = mm): the first line's two ends + length, the arc's path length, a point on each (screen)
const geo = (canvas) => evalJs(`(() => {
  const svg = document.querySelector(${JSON.stringify(canvas)});
  const toScreen = (e, x, y) => { const m = e.getScreenCTM(); return { x: Math.round(m.a * x + m.c * y + m.e), y: Math.round(m.b * x + m.d * y + m.f) }; };
  const l = svg.querySelector('line.shape-elem');
  const a = [...svg.querySelectorAll('path.shape-elem')].find((p) => / A /.test(p.getAttribute('d') || ''));
  const out = {};
  if (l) { const v = ['x1', 'y1', 'x2', 'y2'].map((k) => +l.getAttribute(k)); out.line = { len: Math.hypot(v[2] - v[0], v[3] - v[1]), mid: toScreen(l, (v[0] + v[2]) / 2, (v[1] + v[3]) / 2), end: toScreen(l, v[2], v[3]), id: l.dataset.shapeId }; }
  if (a) { const L = a.getTotalLength(), p = a.getPointAtLength(L / 2); out.arc = { len: L, mid: toScreen(a, p.x, p.y), d: a.getAttribute('d') }; }
  return out;
})()`);

const HOSTS = {
  studio: { url: '/apps/sketchstudio/index.html', canvas: '#svgCanvas', enter: null },
  shaper: { url: '/apps/shaper/index.html', canvas: '#design-canvas', enter: '.sk-header-tab[data-tab="design"]' },
};
async function open(name) {
  const h = HOSTS[name];
  await resetBufferLive(cdp); // AGENTS.md: the open-tabs buffer is shared by the apps; every phase starts on a fresh Untitled
  await navigate(`http://127.0.0.1:${port}${h.url}`, 10000);
  if (name === 'studio') await waitForApp('svgCanvas');
  else await waitFor(`!!document.querySelector('${h.enter}')`, name + ' ready');
  if (h.enter) { await evalJs(`document.querySelector(${JSON.stringify(h.enter)}).click()`); await sleep(700); }
  await waitFor(`!!document.querySelector('${h.canvas}') && document.querySelector('${h.canvas}').getBoundingClientRect().width > 100`, name + ' canvas');
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => { m.default.set('DOC_UNIT', 'mm'); m.default.set('LENGTH_PRECISION', null); m.default.set('TRAILING_ZEROS', false); m.default.set('INCH_DISPLAY', 'decimal'); })`);
  await sleep(300);
  const r = await evalJs(`(() => { const r = document.querySelector(${JSON.stringify(h.canvas)}).getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; })()`);
  const at = (fx, fy) => ({ x: Math.round(r.l + r.w * fx), y: Math.round(r.t + r.h * fy) });
  return { h, at };
}
async function drawLine(a, b) {
  await pressRibbonTool(evalJs, press, 'tool-line');
  await press(a); await hover(b); await press(b); await esc(); await esc();
}
async function drawArc(c, s, e) {
  await pressRibbonTool(evalJs, press, 'tool-arc');
  await sleep(150);
  await evalJs(`document.querySelector('.sk-ribbon-menu-item[data-mode="arc-cse"]').click()`);
  await sleep(200);
  await press(c); await hover(s); await press(s);
  if (!touch) for (let i = 1; i <= 6; i++) { await mouse('mouseMoved', { x: s.x + (e.x - s.x) * i / 6, y: s.y + (e.y - s.y) * i / 6 }); await sleep(40); }
  await press(e); await esc(); await esc();
}
const selectTool = () => pressRibbonTool(evalJs, press, 'tool-select');
const waitText = (re, what) => waitFor(`(() => { const e = document.querySelector('.sk-sel-readout'); return !!e && !e.hidden && ${re}.test(e.innerText.replace(/\\s+/g, ' ').trim()); })()`, what, 8000);
const waitHidden = (what) => waitFor(`(() => { const e = document.querySelector('.sk-sel-readout'); return !!e && e.hidden; })()`, what, 8000);
const crop = (r, padX = 120, padY = 30) => ({ x: Math.floor(r.box.l - padX), y: Math.floor(Math.min(r.box.t, r.footer.t) - padY), width: Math.ceil(Math.min(r.vw - (r.box.l - padX), r.box.w + padX + 400)), height: Math.ceil(Math.max(r.box.b, r.footer.b) - Math.min(r.box.t, r.footer.t) + 2 * padY) });

try {
  // ---- 1. SketchStudio desktop
  {
    const { at } = await open('studio');
    let r = await read();
    ok(r && !r.shown, 'studio desktop: no readout on an empty sketch');
    await drawLine(at(0.25, 0.7), at(0.6, 0.55));
    await drawArc(at(0.7, 0.35), at(0.8, 0.35), at(0.7, 0.2));
    await selectTool();
    let g = await geo('#svgCanvas');
    ok(g.line && g.arc, 'studio desktop: a line and an arc drawn: ' + JSON.stringify(g));
    ok((await read()).shown === false, 'studio desktop: drawn, nothing selected: no readout');

    await press(g.line.mid);
    await waitText(/^Line · Length [0-9.]+ mm$/, 'the line readout');
    r = await read();
    ok(num(r.text) === round3(g.line.len), `studio desktop line: ${r.text} = its length ${g.line.len}`);
    ok(r.box.t >= r.footer.t - 0.5 && r.box.b <= r.footer.b + 0.5, 'studio desktop: the readout is inside the footer row ' + JSON.stringify([r.box, r.footer]));
    ok(r.buttons.every((b) => !overlaps(b, r.box)), 'studio desktop: the readout overlaps no footer button');
    const rightGroup = r.buttons.filter((b) => b.l > r.box.l);
    ok(rightGroup.length >= 1 && r.buttons.filter((b) => b.r <= r.box.l).length >= 5, 'studio desktop: left group | readout | right group: ' + JSON.stringify(r.buttons.map((b) => [b.id, Math.round(b.l)])));
    ok(r.pe === 'none', 'studio desktop: the readout takes no press (pointer-events none)');
    await shot('desktop-line-studio.png', crop(r));
    console.log('desktop line:', r.text);

    await press(g.arc.mid);
    await waitText(/^Arc · Length [0-9.]+ mm · R [0-9.]+ mm$/, 'the arc readout');
    r = await read();
    const [arcLen, arcR] = r.text.match(/[0-9.]+(?= mm)/g).map(Number);
    ok(Math.abs(arcLen - g.arc.len) < 0.01, `studio desktop arc: ${r.text} length = its path's ${g.arc.len}`);
    ok(arcLen > 0 && arcLen < 2 * Math.PI * arcR + 0.01, 'studio desktop arc: the length is less than its circle');
    await shot('desktop-arc-studio.png', crop(r));
    console.log('desktop arc:', r.text);

    await press(g.line.mid, 8 /* Shift */);
    await waitText(/^2 curves · Total length [0-9.]+ mm$/, 'two curves');
    r = await read();
    ok(Math.abs(num(r.text.split('length')[1]) - (g.line.len + g.arc.len)) < 0.01, `studio desktop two: ${r.text} = ${g.line.len} + ${g.arc.len}`);
    console.log('desktop two:', r.text);

    await esc();
    await waitHidden('Esc deselects: no readout');
    ok(!(await read()).shown, 'studio desktop: deselected: hidden');

    // the line again, then Shift-drag its end (the line stays selected): the text follows during the drag
    await press(g.line.mid);
    await waitText(/^Line · Length/, 'the line again');
    const before = (await read()).text;
    const a = g.line.end, b = { x: a.x + 90, y: a.y + 40 };
    await mouse('mouseMoved', a); await sleep(60); await mouse('mousePressed', a, 1, 8);
    const during = [];
    for (let i = 1; i <= 10; i++) { await mouse('mouseMoved', { x: a.x + (b.x - a.x) * i / 10, y: a.y + (b.y - a.y) * i / 10 }, 1, 8); await sleep(60); if (i === 5) during.push((await read()).text); }
    await mouse('mouseReleased', b, 0, 8); await sleep(400);
    g = await geo('#svgCanvas');
    ok(during[0] && during[0] !== before && /^Line · Length/.test(during[0]), `studio desktop drag: the text changed mid-drag: ${before} -> ${during[0]}`);
    // a finished drag of a point leaves nothing selected (TASK 1020, selection-tools.js): no readout; the line selected again reads its new length
    await waitHidden('after the point drag: nothing selected');
    await press(g.line.mid);
    await waitText(/^Line · Length/, 'the dragged line selected');
    r = await read();
    ok(num(r.text) === round3(g.line.len) && r.text !== before, `studio desktop drag: the new length ${r.text} = ${g.line.len}`);
    console.log('desktop drag:', before, '->', during[0], '->', r.text);

    // the document unit: inch
    await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('DOC_UNIT', 'in'))`);
    await waitText(/^Line · Length [0-9.]+ in$/, 'the readout in inch');
    r = await read();
    ok(Math.abs(num(r.text) - g.line.len / 25.4) < 0.0006, `studio desktop inch: ${r.text} = ${g.line.len} / 25.4`);
    console.log('desktop inch:', r.text);
    await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('DOC_UNIT', 'mm'))`);
  }

  // ---- 2. Shaper desktop: its Design tab
  {
    const { at } = await open('shaper');
    ok(!(await read()).shown, 'shaper: no readout on an empty sketch');
    await drawLine(at(0.3, 0.6), at(0.6, 0.45));
    await selectTool();
    const g = await geo('#design-canvas');
    await press(g.line.mid);
    await waitText(/^Line · Length [0-9.]+ mm$/, 'shaper: the line readout');
    const r = await read();
    ok(num(r.text) === round3(g.line.len), `shaper line: ${r.text} = ${g.line.len}`);
    ok(r.buttons.every((b) => !overlaps(b, r.box)), 'shaper: the readout overlaps no footer button');
    await shot('desktop-line-shaper.png', crop(r));
    console.log('shaper line:', r.text);
  }

  // ---- 3. / 4. SketchStudio phone, portrait then landscape
  touch = true;
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  for (const [vw, vh, tag] of [[390, 844, 'portrait'], [844, 390, 'landscape']]) {
    await send('Emulation.setDeviceMetricsOverride', { width: vw, height: vh, deviceScaleFactor: 2, mobile: true });
    const { at } = await open('studio');
    ok(!(await read()).shown, `studio ${tag}: no readout on an empty sketch`);
    await drawLine(at(0.25, 0.6), at(0.65, 0.5));
    if (tag === 'portrait') await drawArc(at(0.5, 0.3), at(0.75, 0.3), at(0.5, 0.18));
    await selectTool();
    const g = await geo('#svgCanvas');
    await press(g.line.mid);
    await waitText(/^[0-9.]+ mm$/, `${tag}: the line readout without its words`);
    let r = await read();
    ok(num(r.text) === round3(g.line.len) && r.full === `Line · Length ${r.text}`, `studio ${tag} line: "${r.text}" (full "${r.full}") = ${g.line.len}`);
    ok(r.buttons.length >= 7 && r.buttons.every((b) => !overlaps(b, r.box)), `studio ${tag}: clear of every footer button ` + JSON.stringify({ box: r.box, buttons: r.buttons }));
    ok(r.box.l >= 0 && r.box.r <= r.vw && r.box.t >= 0 && r.box.b <= r.vh, `studio ${tag}: inside the screen ` + JSON.stringify(r.box));
    ok(r.buttons.every((b) => b.r <= r.vw + 0.5), `studio ${tag}: every footer button still on screen`);
    await shot(`${tag}-line-studio.png`, { x: 0, y: Math.floor(r.box.t - 60), width: vw, height: Math.ceil(r.vh - (r.box.t - 60)) });
    console.log(`${tag} line:`, r.text, '| full:', r.full);
    if (tag === 'portrait') {
      await press(g.arc.mid);
      await waitText(/^[0-9.]+ mm · R [0-9.]+ mm$/, 'portrait: the arc readout without its words');
      r = await read();
      ok(Math.abs(num(r.text.split(' · ')[0]) - g.arc.len) < 0.01 && r.buttons.every((b) => !overlaps(b, r.box)), `studio portrait arc: "${r.text}" = ${g.arc.len}, clear of the buttons`);
      await shot('portrait-arc-studio.png', { x: 0, y: Math.floor(r.box.t - 60), width: vw, height: Math.ceil(r.vh - (r.box.t - 60)) });
      console.log('portrait arc:', r.text);
    }
  }
  console.log(`selection-readout-1174-live: ${checks} checks ok`);
} finally {
  await cdp.close();
}
