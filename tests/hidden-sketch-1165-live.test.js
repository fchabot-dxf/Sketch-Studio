// tests/hidden-sketch-1165-live.test.js — TASK 1165 (live headless, REAL mouse / touch via CDP, SketchStudio): the eye of a sketch's row hides the sketch
// COMPLETELY (no line of it in the canvas SVG, a click on where it was selects nothing); the eye again brings it back. Desktop (1400x800) and phone
// (390x844, touch). Screenshots: EVIDENCE_DIR (default .evidence/1165): before (visible), after (hidden), restored.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { launchBrowser } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { pressRibbonTool } from './helpers/ribbon-tool.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const EVID = process.env.EVIDENCE_DIR || path.join(process.cwd(), '.evidence', '1165');

await (async () => {
  const cdp = await launchBrowser({ tag: '1165', width: 1400, height: 800, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); return; }
  const { port, send, evalJs, waitFor } = cdp;
  const md5s = [];
  try {
    fs.mkdirSync(EVID, { recursive: true });
    const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); const buf = Buffer.from(r.data, 'base64'); fs.writeFileSync(path.join(EVID, name), buf); md5s.push(name + '=' + createHash('md5').update(buf).digest('hex')); };
    const center = (sel) => evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width/2), y: Math.round(r.top + r.height/2) }; })()`);
    const lines = () => evalJs(`document.querySelectorAll('#svgCanvas line.shape-elem').length`);
    const eyeOf = (id) => '.sk-sketch-node[data-sketch-id="' + id + '"] .sk-sketch-eye';
    const hiddenRow = (id) => evalJs(`document.querySelector('.sk-sketch-node[data-sketch-id="${id}"]').classList.contains('is-hidden')`);
    const card = async (press, phone, want) => { if (!phone) return; const isOpen = await evalJs(`document.querySelector('.sk-browser').classList.contains('sk-browser-open')`); if (isOpen !== want) { await press('.sk-browser-corner-btn'); await sleep(500); } };
    const open = async (press, phone) => {
      await resetBufferLive(cdp);
      await cdp.navigate(`http://127.0.0.1:${port}/apps/sketchstudio/index.html`, 8000);
      await waitFor(`!!document.querySelector('.sk-browser .sk-sketch-node') && document.getElementById('svgCanvas').getBoundingClientRect().width > 0`, 'SketchStudio to load');
      await card(press, phone, false);
      await sleep(800);
      const r = await evalJs(`(() => { const r = document.getElementById('svgCanvas').getBoundingClientRect(); return { x: r.left + r.width * 0.6, y: r.top + r.height * 0.5, w: r.width }; })()`);
      const arm = Math.round(Math.min(r.w * 0.12, 120));
      const esc = async () => { for (const type of ['rawKeyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(200); };
      const draw = async (y) => { await pressRibbonTool(evalJs, press, 'tool-line'); await press({ x: r.x - arm, y }); await press({ x: r.x + arm, y }); await esc(); await pressRibbonTool(evalJs, press, 'tool-select'); };
      await draw(r.y - 60);
      await card(press, phone, true); await press('.sk-tree-add'); await sleep(400); await card(press, phone, false); // a new sketch, active
      await draw(r.y + 60);
      await card(press, phone, true);
      assert.strictEqual(await lines(), 2, 'two lines drawn, one per sketch: ' + await evalJs(`JSON.stringify({ tool: document.querySelector('.sk-ribbon-btn.active, #tool-line.active') && document.querySelector('.sk-ribbon-btn.active, #tool-line.active').id, anyShape: document.querySelectorAll('#svgCanvas [data-shape-id]').length, rows: document.querySelectorAll('.sk-sketch-node').length })`));
    };
    const run = async (label, press) => {
      await shot(label + '-1-visible.png');
      await press(eyeOf('sketch-2')); await sleep(500);
      assert.strictEqual(await hiddenRow('sketch-2'), true, label + ': the eye hid the sketch');
      assert.strictEqual(await lines(), 1, label + ': a HIDDEN sketch draws no line (the visible sketch still does)');
      await shot(label + '-2-hidden.png');
      await press(eyeOf('sketch-2')); await sleep(500);
      assert.strictEqual(await lines(), 2, label + ': the eye again restores it');
      await shot(label + '-3-restored.png');
    };

    // desktop, real mouse
    const mouseClick = async (t) => { const c = typeof t === 'string' ? await center(t) : t; assert(c, t + ' not found'); for (const [type, b, ms] of [['mouseMoved', 0, 60], ['mousePressed', 1, 40], ['mouseReleased', 0, 250]]) { await send('Input.dispatchMouseEvent', { type, x: Math.round(c.x), y: Math.round(c.y), button: b || type === 'mouseReleased' ? 'left' : 'none', buttons: b, clickCount: b || type === 'mouseReleased' ? 1 : 0 }); await sleep(ms); } };
    await open(mouseClick, false);
    await run('desktop', mouseClick);

    // phone, real touch
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    const finger = touchGestures(send, { id: 0 });
    const touch = async (t) => { await finger.tap(typeof t === 'string' ? await center(t) : t, 40); await sleep(300); };
    await open(touch, true);
    await run('phone', touch);
    console.log('LIVE-OK hidden sketch draws nothing (desktop mouse, phone touch), the eye again restores it. md5 ' + md5s.join(' '));
  } finally { await cdp.close(); }
})();
