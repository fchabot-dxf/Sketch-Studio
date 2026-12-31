// tests/trace-paint-1208-live.test.js — TASK 1208: Trace's Design tab draws static traced shapes in their traced
// colours (via penColorFor(sh.paint) from #ui/svg-paint.js), strokes only (no fill), instead of a fixed #60A5FA.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { resetBufferLive } from './helpers/reset-buffer.js';

const IMG_W = 480;
const IMG_H = 320;

await (async () => {
  const cdp = await launchBrowser({ tag: '1208-paint', width: 1280, height: 800 });
  if (!cdp) { console.log('skipped: no headless Chrome/Edge binary installed'); return; }
  const { port, send, evalJs, waitFor, navigate } = cdp;
  const traceUrl = `http://127.0.0.1:${port}/apps/trace/index.html`;

  const shot = async (name) => {
    if (!process.env.EVIDENCE_DIR) return;
    fs.mkdirSync(process.env.EVIDENCE_DIR, { recursive: true });
    const res = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(process.env.EVIDENCE_DIR, name), Buffer.from(res.data, 'base64'));
  };

  try {
    await resetBufferLive(cdp);
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await navigate(traceUrl, 12000);
    await waitFor(`!!document.getElementById('colors-slider') && !!document.getElementById('file-input')`, 'Trace ready', 12000);

    // Load the 6-colour red/blue picture (same fixture pattern as trace-colors-1195-live.test.js)
    await evalJs(`(async () => {
      const w = ${IMG_W}, h = ${IMG_H};
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      const cols = [
        ['#e02828', 0, 0, w / 3, h / 2],
        ['#8e1018', w / 3, 0, w / 3, h / 2],
        ['#ff7a6b', (2 * w) / 3, 0, w / 3, h / 2],
        ['#1e48d8', 0, h / 2, w / 3, h / 2],
        ['#0f1e78', w / 3, h / 2, w / 3, h / 2],
        ['#6cb4ff', (2 * w) / 3, h / 2, w / 3, h / 2],
      ];
      for (const [fill, x, y, rw, rh] of cols) {
        ctx.fillStyle = fill;
        ctx.fillRect(Math.floor(x), Math.floor(y), Math.ceil(rw), Math.ceil(rh));
      }
      const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
      const dt = new DataTransfer();
      dt.items.add(new File([blob], 'reds-blues-6.png', { type: 'image/png' }));
      const inp = document.getElementById('file-input');
      inp.files = dt.files;
      inp.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await waitFor(
      `document.getElementById('original-canvas').width === ${IMG_W} && !!document.querySelector('#svg-output svg') && !document.getElementById('trace-overlay').classList.contains('visible')`,
      '6-colour image loaded and traced',
      20000
    );

    // Switch to Color mode with 6 colours
    await evalJs(`(() => {
      document.querySelector('.color-mode-btn[data-mode="color"]').click();
      const s = document.getElementById('colors-slider');
      s.value = '6';
      s.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await sleep(450);
    await waitFor(
      `!document.getElementById('trace-overlay').classList.contains('visible') && document.querySelectorAll('#color-list .tr-color-row').length >= 5`,
      'Color trace finished',
      25000
    );

    // Send to Design
    await evalJs(`document.getElementById('btn-send-to-edit').click()`);
    await waitFor(
      `!document.getElementById('tab-edit').hidden && document.querySelectorAll('.sk-static-underlay path[data-shape-id]').length > 0`,
      'Design tab shows static underlay paths',
      15000
    );
    await sleep(300);

    await shot(process.env.SHOT_NAME || 'design-colours.png');

    // Read underlay paths and shape paint colours through the real app modules (no hidden globals)
    const info = await evalJs(`(async () => {
      const { getEditState } = await import('/apps/trace/src/edit-view.js');
      const { penColorFor } = await import('/packages/ui/svg-paint.js');
      const st = getEditState();
      const paintById = {};
      const paintSet = new Set();
      for (const sh of st.shapes) {
        const c = sh.paint ? penColorFor(sh.paint) : null;
        paintById[sh.id] = c ? c.toLowerCase() : null;
        if (c) paintSet.add(c.toLowerCase());
      }
      const paths = [...document.querySelectorAll('.sk-static-underlay path[data-shape-id]')].map((p) => ({
        id: p.dataset.shapeId,
        stroke: (p.getAttribute('stroke') || '').toLowerCase(),
        fill: (p.getAttribute('fill') || '').toLowerCase(),
      }));
      const strokeSet = [...new Set(paths.map((p) => p.stroke))].sort();
      return {
        pathCount: paths.length,
        allFillNone: paths.every((p) => p.fill === 'none'),
        strokeSet,
        paintSet: [...paintSet].sort(),
        mismatches: paths.filter((p) => paintById[p.id] && p.stroke !== paintById[p.id]).slice(0, 5),
      };
    })()`);

    assert.ok(info.pathCount > 0, 'static underlay rendered traced paths');
    assert.strictEqual(info.allFillNone, true, 'underlay paths are strokes only (fill="none")');
    assert.ok(info.paintSet.length > 1, `expected multiple traced paint colours, got ${JSON.stringify(info.paintSet)}`);
    assert.ok(
      !(info.strokeSet.length === 1 && info.strokeSet[0] === '#60a5fa'),
      `underlay paths must not all be default #60a5fa: got ${JSON.stringify(info.strokeSet)}`
    );
    assert.ok(info.strokeSet.length > 1, `expected multiple stroke colours on underlay, got ${JSON.stringify(info.strokeSet)}`);
    assert.deepStrictEqual(
      info.strokeSet,
      info.paintSet,
      `underlay stroke colour set must equal shapes' paint colour set: ${JSON.stringify(info.strokeSet)} vs ${JSON.stringify(info.paintSet)}`
    );
    assert.deepStrictEqual(info.mismatches, [], `every painted path must match its shape paint: ${JSON.stringify(info.mismatches)}`);
    console.log(`PASS trace-paint-1208: ${info.pathCount} underlay paths stroked in ${info.strokeSet.length} traced colours: ${JSON.stringify(info.strokeSet)}`);
  } finally {
    await cdp.close();
  }
})();
