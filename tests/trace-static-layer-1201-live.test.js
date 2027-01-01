// tests/trace-static-layer-1201-live.test.js — TASK 1201: Trace static underlay layer in headless Chrome.
// Verifies:
//   1. Dropping/importing SVG geometry into Trace's Design tab marks it static: rendered on .sk-static-underlay
//      (0 live .shape-elem on #design-canvas when idle) and viewBox stays synced on wheel zoom.
//   2. Hovering or clicking a static shape promotes it live onto #design-canvas (with highlight); pressing Escape
//      returns it to the static underlay.
//   3. Reloading Trace restores hosts.trace.staticShapeIds so reopened geometry stays static on .sk-static-underlay.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep, sendRealKey } from './helpers/cdp-browser.js';
import { installFakeDriveSession } from './helpers/fake-drive-session.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { runHostShow } from './helpers/host-show.js';

const FIXTURE = fs.readFileSync(path.resolve('tests/fixtures/svg/import-basic.svg'), 'utf8');

await (async () => {
  const cdp = await launchBrowser({ tag: '1201-trace-static', width: 1280, height: 800 });
  if (!cdp) { console.log('skipped: no headless Chrome/Edge binary installed'); return; }
  const { port, send, evalJs, waitFor, navigate, waitForApp, flushAutosave } = cdp;
  const traceUrl = `http://127.0.0.1:${port}/apps/trace/index.html`;

  const mouse = (type, p, buttons = 0, clickCount = 1) =>
    send('Input.dispatchMouseEvent', {
      type,
      x: Math.round(p.x),
      y: Math.round(p.y),
      button: type === 'mouseMoved' && !buttons ? 'none' : 'left',
      buttons,
      clickCount: type === 'mouseMoved' ? 0 : clickCount,
    });

  try {
    await installFakeDriveSession(cdp);
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await resetBufferLive(cdp);

    await navigate(traceUrl, 12000);
    await runHostShow(waitFor, `document.querySelector('.sk-header-tab[data-tab="edit"]').click()`);
    await waitForApp('design-canvas');
    await sleep(300);

    // 1. Drop import-basic.svg onto #design-canvas -> 4 whole artwork shapes drawn on .sk-static-underlay, 0 live .shape-elem
    await evalJs(`(() => {
      const dt = new DataTransfer();
      dt.items.add(new File([${JSON.stringify(FIXTURE)}], 'import-basic.svg', { type: 'image/svg+xml' }));
      const c = document.getElementById('design-canvas');
      c.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
      c.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    })()`);
    await waitFor(`document.querySelectorAll('.sk-static-underlay path[data-shape-id]').length === 4`, '4 imported shapes on Trace static underlay', 10000);
    await sleep(200);

    const idleCounts = await evalJs(`({
      underlay: document.querySelectorAll('.sk-static-underlay path[data-shape-id]').length,
      live: document.querySelectorAll('#design-canvas .shape-elem').length,
      underlayVb: document.querySelector('.sk-static-underlay').getAttribute('viewBox'),
      canvasVb: document.getElementById('design-canvas').getAttribute('viewBox'),
    })`);
    assert.strictEqual(idleCounts.underlay, 4, '4 paths on static underlay when idle');
    assert.strictEqual(idleCounts.live, 0, '0 live .shape-elem on #design-canvas when idle');
    assert.strictEqual(idleCounts.underlayVb, idleCounts.canvasVb, 'underlay viewBox matches canvas viewBox');

    // Wheel zoom syncs viewBox on both canvas and underlay
    const canvasCenter = await evalJs(`(() => { const r = document.getElementById('design-canvas').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: Math.round(canvasCenter.x), y: Math.round(canvasCenter.y), deltaX: 0, deltaY: -240 });
    await sleep(200);
    const zoomedVb = await evalJs(`({
      underlayVb: document.querySelector('.sk-static-underlay').getAttribute('viewBox'),
      canvasVb: document.getElementById('design-canvas').getAttribute('viewBox'),
    })`);
    assert.notStrictEqual(zoomedVb.canvasVb, idleCounts.canvasVb, 'wheel zoom changed canvas viewBox');
    assert.strictEqual(zoomedVb.underlayVb, zoomedVb.canvasVb, 'underlay viewBox stayed synced after wheel zoom');

    // 2. Hover + click on a static shape promotes it live onto #design-canvas; Esc returns all to underlay
    const pt = await evalJs(`(() => {
      const cr = document.getElementById('design-canvas').getBoundingClientRect();
      for (const p of document.querySelectorAll('.sk-static-underlay path[data-shape-id]')) {
        const L = p.getTotalLength();
        if (!(L > 0)) continue;
        const mid = p.getPointAtLength(L / 2);
        const q = new DOMPoint(mid.x, mid.y).matrixTransform(p.getScreenCTM());
        if (q.x > cr.left + 280 && q.x < cr.right - 40 && q.y > cr.top + 40 && q.y < cr.bottom - 40) return { x: q.x, y: q.y };
      }
      return null;
    })()`);
    assert(pt, 'found visible static path point clear of SKETCHES browser');
    await mouse('mouseMoved', pt, 0);
    await waitFor(`document.querySelectorAll('#design-canvas .shape-elem').length > 0`, 'hovered static shape promoted live', 5000);
    await mouse('mousePressed', pt, 1);
    await sleep(40);
    await mouse('mouseReleased', pt, 0);
    await sleep(250);
    const selCounts = await evalJs(`({
      live: document.querySelectorAll('#design-canvas .shape-elem').length,
      underlay: document.querySelectorAll('.sk-static-underlay path[data-shape-id]').length,
    })`);
    assert.strictEqual(selCounts.live, 4, 'selecting imported group promotes all 4 shapes live');
    assert.strictEqual(selCounts.underlay, 0, 'selected shapes removed from static underlay');

    // Move cursor to an empty spot inside #design-canvas and press Escape -> returns to static underlay
    await mouse('mouseMoved', { x: canvasCenter.x, y: 730 }, 0);
    await sleep(60);
    await sendRealKey(send, 'Escape', 'Escape', 27);
    await waitFor(`document.querySelectorAll('.sk-static-underlay path[data-shape-id]').length === 4 && document.querySelectorAll('#design-canvas .shape-elem').length === 0`, 'deselect returned all 4 shapes to static underlay', 5000);

    // 3. Reload Trace -> sidecar staticShapeIds persisted & restored so reopened art stays static
    await flushAutosave();
    await navigate(traceUrl, 12000);
    await waitForApp('design-canvas');
    await waitFor(`!document.getElementById('tab-edit').hidden`, 'reloaded Trace opened Edit tab for saved drawing', 10000);
    await waitFor(`document.querySelectorAll('.sk-static-underlay path[data-shape-id]').length === 4`, 'reloaded Trace kept all 4 shapes static on underlay', 10000);
    const reloadedLive = await evalJs(`document.querySelectorAll('#design-canvas .shape-elem').length`);
    assert.strictEqual(reloadedLive, 0, 'reloaded Trace has 0 live shapes on idle canvas');

    console.log('PASS trace-static-layer-1201-live:', JSON.stringify({
      idleUnderlay: idleCounts.underlay,
      idleLive: idleCounts.live,
      selectedLive: selCounts.live,
      reloadedUnderlay: 4,
      reloadedLive,
    }));
  } finally {
    await cdp.close();
  }
})();
