// tests/prepare-fit-1185-live.test.js — TASK 1185: narrow-screen Prepare fit.
// On narrow screens (@media (max-width: 640px), e.g. 390x844 phone upright), #prepare-panel overlays the canvas instead of
// reserving a 236 px right column when empty, so the drawing centers across the full free canvas width (>= 60% of canvas width).
// On wide screens (1280x800 desktop, 844x390 phone sideways with coarse pointer), the drawing stays clear left of #prepare-panel.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { blockRemote } from './helpers/block-remote.js';

const EVID = path.resolve('.evidence/1185');
fs.mkdirSync(EVID, { recursive: true });
const SAVE_BEFORE = process.env.SAVE_BEFORE === '1';

const cdp = await launchBrowser({ tag: 'prepare-fit-1185', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { port, send, evalJs, waitFor, waitForApp, navigate, close, flushAutosave } = cdp;
await blockRemote(cdp);

const shot = async (name) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(EVID, name), Buffer.from(data, 'base64'));
  console.log('screenshot ' + path.join('.evidence/1185', name));
};

async function setupDesignAndOpenPrepare(metrics, touch) {
  await send('Emulation.setDeviceMetricsOverride', metrics);
  await send('Emulation.setTouchEmulationEnabled', { enabled: touch, maxTouchPoints: touch ? 5 : 1 });

  await resetBufferLive(cdp, { port, host: 'shaper' });
  await evalJs(`localStorage.setItem('shaper-mode', 'design')`);
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000);
  await waitForApp('design-canvas');
  await waitFor(`!!window.__designController`, 'design ready');

  await evalJs(`(() => {
    const st = window.__designController.state;
    const rect = (name, x0, y0, x1, y1) => {
      [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].forEach(([x, y], i) => st.joints.set(name + 'j' + i, { x, y }));
      for (let i = 0; i < 4; i++) st.shapes.push({ id: name + 's' + i, type: 'line', joints: [name + 'j' + i, name + 'j' + ((i + 1) % 4)] });
    };
    rect('PL', 0, 0, 240, 120); rect('PA', 20, 20, 70, 60); rect('PB', 90, 20, 140, 60);
    st.joints.set('HAc', { x: 60, y: 90 }); st.shapes.push({ id: 'HA', type: 'circle', joints: ['HAc'], radius: 8 });
    st.joints.set('SLa', { x: 95, y: 90 }); st.joints.set('SLb', { x: 145, y: 90 }); st.shapes.push({ id: 'SL', type: 'line', joints: ['SLa', 'SLb'] });
    st.saveState('draw');
  })()`);

  await flushAutosave();
  await evalJs(`localStorage.setItem('shaper-mode', 'prepare')`);
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000);
  await waitForApp('design-canvas');
  await waitFor(`!document.getElementById('view-prepare').hidden && !!window.__prepareView && document.querySelectorAll('#prepare-world-group .sk-edge').length >= 4`, 'prepare ready');
  await sleep(300);
}

const readLayout = () => evalJs(`(() => {
  const R = (el) => {
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { left: +b.left.toFixed(1), top: +b.top.toFixed(1), right: +b.right.toFixed(1), bottom: +b.bottom.toFixed(1), width: +b.width.toFixed(1), height: +b.height.toFixed(1), cx: +((b.left + b.right) / 2).toFixed(1), cy: +((b.top + b.bottom) / 2).toFixed(1) };
  };
  const canvas = document.getElementById('prepare-canvas');
  const panel = document.getElementById('prepare-panel');
  const ops = document.getElementById('prepare-ops');
  const ribbon = document.getElementById('prepare-ribbon-frame');
  const edges = [...document.querySelectorAll('#prepare-world-group .sk-edge')].map((e) => e.getBoundingClientRect());
  const draw = {
    left: +Math.min(...edges.map((b) => b.left)).toFixed(1),
    top: +Math.min(...edges.map((b) => b.top)).toFixed(1),
    right: +Math.max(...edges.map((b) => b.right)).toFixed(1),
    bottom: +Math.max(...edges.map((b) => b.bottom)).toFixed(1),
  };
  draw.width = +(draw.right - draw.left).toFixed(1);
  draw.height = +(draw.bottom - draw.top).toFixed(1);
  draw.cx = +((draw.left + draw.right) / 2).toFixed(1);
  draw.cy = +((draw.top + draw.bottom) / 2).toFixed(1);
  const vb = canvas.viewBox.baseVal;
  return {
    coarse: matchMedia('(pointer: coarse)').matches,
    overlaysProp: getComputedStyle(panel).getPropertyValue('--sk-prep-card-overlays').trim(),
    canvas: R(canvas),
    panel: R(panel),
    ops: R(ops),
    ribbon: R(ribbon),
    draw,
    vb: { x: +vb.x.toFixed(2), y: +vb.y.toFixed(2), w: +vb.width.toFixed(2), h: +vb.height.toFixed(2) },
  };
})()`);

try {
  // 1. Wide desktop (1280x800): drawing stays left of #prepare-panel
  await setupDesignAndOpenPrepare({ width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }, false);
  const desk = await readLayout();
  console.log('desktop-1280x800:', JSON.stringify(desk));
  assert.ok(desk.draw.right <= desk.panel.left, `desktop: drawing right (${desk.draw.right}) <= panel left (${desk.panel.left})`);
  assert.ok(desk.draw.left >= desk.ops.right, `desktop: drawing left (${desk.draw.left}) >= ops right (${desk.ops.right})`);

  // 2. Phone sideways (844x390, coarse pointer): drawing stays left of #prepare-panel
  await setupDesignAndOpenPrepare({ width: 844, height: 390, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'landscapePrimary', angle: 90 } }, true);
  const side = await readLayout();
  console.log('phone-sideways-844x390:', JSON.stringify(side));
  assert.strictEqual(side.coarse, true, 'phone-sideways: coarse pointer active');
  assert.ok(side.draw.right <= side.panel.left, `phone-sideways: drawing right (${side.draw.right}) <= panel left (${side.panel.left})`);

  // 3. Phone upright (390x844, coarse pointer): drawing uses full width & centers within +-5% of canvas width
  await setupDesignAndOpenPrepare({ width: 390, height: 844, deviceScaleFactor: 2, mobile: true }, true);
  const phone = await readLayout();
  console.log('phone-upright-390x844:', JSON.stringify(phone));
  if (SAVE_BEFORE) await shot('phone-before.png');

  const centerErr = Math.abs(phone.draw.cx - phone.canvas.cx);
  const widthRatio = phone.draw.width / phone.canvas.width;
  assert.ok(centerErr <= phone.canvas.width * 0.05, `phone-upright: drawing cx (${phone.draw.cx}) within +-5% (${(phone.canvas.width * 0.05).toFixed(1)}px) of canvas cx (${phone.canvas.cx}), got diff ${centerErr.toFixed(1)}px`);
  assert.ok(widthRatio >= 0.60, `phone-upright: drawing width (${phone.draw.width}) >= 60% of canvas width (${(phone.canvas.width * 0.60).toFixed(1)}), got ${(widthRatio * 100).toFixed(1)}%`);
  assert.ok(phone.draw.top >= phone.ribbon.bottom && phone.draw.bottom <= phone.ops.top, `phone-upright: clear vertically (${phone.draw.top}..${phone.draw.bottom}) between ribbon (${phone.ribbon.bottom}) and ops (${phone.ops.top})`);

  await shot('phone-after.png');

  // Open an operation card on 390x844 and verify the card slides over the drawing
  await evalJs(`document.getElementById('op-type-pocket').click()`);
  await waitFor(`!document.querySelector('#prepare-panel .cut-card').hidden`, 'cut card open on phone');
  await sleep(300);
  const cardBox = await evalJs(`(() => { const r = document.querySelector('#prepare-panel .cut-card').getBoundingClientRect(); return { left: +r.left.toFixed(1), top: +r.top.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1) }; })()`);
  console.log('phone-upright card open:', JSON.stringify(cardBox));
  assert.ok(cardBox.left >= 0 && cardBox.right <= 390 && cardBox.top >= 0 && cardBox.bottom <= 844, `phone-upright: open card is on screen: ${JSON.stringify(cardBox)}`);
  assert.ok(phone.draw.right > cardBox.left, `phone-upright: card (${cardBox.left}) overlays full-width drawing (${phone.draw.right})`);
  await shot('phone-after-card-open.png');

  console.log('prepare-fit-1185-live: ok');
} finally {
  await evalJs(`localStorage.setItem('shaper-mode', 'design')`).catch(() => {});
  await close();
}
