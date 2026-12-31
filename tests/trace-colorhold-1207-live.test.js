// tests/trace-colorhold-1207-live.test.js — TASK 1207:
// Phone touch interaction (390x844 portrait, real CDP Input.dispatchTouchEvent) for Trace's colour list:
//   (a) hold ~400 ms on a row's non-swatch (name/share) area, then drag onto another row -> merges, destination keeps its colour;
//       also hold > 500 ms on an unmerged row then drag -> still lifts & merges (no menu blocks it), and multi-select hold-drag carries all selected.
//   (b) quick swipe on the list (including starting on the swatch) -> sidebar scrollTop changes and nothing merges;
//   (c) hold still 600 ms on a merged row -> opens Separate menu, no native contextmenu default survives;
//       hold still 600 ms on an unmerged row -> no menu, nothing merges, no native contextmenu default survives;
//   (d) tap -> toggles selection.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';

const IMG_W = 480;
const IMG_H = 320;

await (async () => {
  const cdp = await launchBrowser({ tag: '1207-colorhold', width: 390, height: 844 });
  if (!cdp) { console.log('skipped: no headless Chrome/Edge binary installed'); return; }
  const { port, send, evalJs, waitFor, navigate } = cdp;
  const traceUrl = `http://127.0.0.1:${port}/apps/trace/index.html`;
  const finger = touchGestures(send, { id: 0, round: true });

  const shot = async (name, clip) => {
    if (!process.env.EVIDENCE_DIR) return;
    fs.mkdirSync(process.env.EVIDENCE_DIR, { recursive: true });
    const params = { format: 'png' };
    if (clip) params.clip = clip;
    const res = await send('Page.captureScreenshot', params);
    fs.writeFileSync(path.join(process.env.EVIDENCE_DIR, name), Buffer.from(res.data, 'base64'));
  };

  const uploadSixColorImage = async () => {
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
      25000
    );
  };

  const setColorMode6 = async () => {
    await evalJs(`(() => {
      const btn = document.querySelector('.color-mode-btn[data-mode="color"]');
      if (btn && !btn.classList.contains('active')) btn.click();
      const s = document.getElementById('colors-slider');
      s.value = '6';
      s.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await sleep(450);
    await waitFor(
      `!document.getElementById('trace-overlay').classList.contains('visible') && document.querySelectorAll('#color-list .tr-color-row').length >= 5`,
      'colour list populated in Color mode',
      25000
    );
  };

  const readColorRows = () =>
    evalJs(`(() => [...document.querySelectorAll('#color-list .tr-color-row')].map((row) => {
      const r = row.getBoundingClientRect();
      const sw = row.querySelector('.tr-color-swatch').getBoundingClientRect();
      const sh = row.querySelector('.tr-color-share').getBoundingClientRect();
      const hex = row.dataset.color;
      const m = hex.match(/^#(..)(..)(..)$/);
      const [rr, gg, bb] = m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [0, 0, 0];
      return {
        hex,
        isRed: rr > bb + 40,
        isBlue: bb > rr + 40,
        merged: row.dataset.merged === 'true',
        selected: row.classList.contains('selected'),
        count: Number(row.dataset.count || 1),
        rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 },
        namePt: { x: Math.round(r.left + r.width * 0.65), y: Math.round(r.top + r.height / 2) },
        swatchPt: { x: Math.round(sw.left + sw.width / 2), y: Math.round(sw.top + sw.height / 2) },
        sharePt: { x: Math.round(sh.left + sh.width / 2), y: Math.round(sh.top + sh.height / 2) },
      };
    }))()`);

  const scrollColorListIntoView = async () => {
    await evalJs(`(() => {
      const sb = document.querySelector('.tr-sidebar');
      const sec = document.getElementById('color-list-section');
      if (!sb || !sec) return;
      const sbRect = sb.getBoundingClientRect();
      const secRect = sec.getBoundingClientRect();
      // Place colour list near the top of the visible sidebar so all 6 rows sit cleanly above the footer
      sb.scrollTop += (secRect.top - sbRect.top) - 8;
    })()`);
    await sleep(100);
  };

  try {
    await resetBufferLive(cdp);
    await send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
      screenOrientation: { type: 'portraitPrimary', angle: 0 },
    });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

    await navigate(traceUrl, 12000);
    await waitFor(`!!document.getElementById('colors-slider') && !!document.getElementById('color-list')`, 'Trace phone ready', 12000);
    await uploadSixColorImage();
    await setColorMode6();
    await scrollColorListIntoView();

    // Install bubble-phase contextmenu monitor on window (runs AFTER listEl's handler)
    await evalJs(`(() => {
      const log = [];
      document.documentElement.dataset.t1207Cm = '[]';
      window.addEventListener('contextmenu', (e) => {
        if (e.target && e.target.closest && e.target.closest('.tr-color-row')) {
          log.push({ defaultPrevented: e.defaultPrevented, color: e.target.closest('.tr-color-row').dataset.color });
          document.documentElement.dataset.t1207Cm = JSON.stringify(log);
        }
      });
    })()`);

    const sidebarInfo = await evalJs(`(() => {
      const sb = document.querySelector('.tr-sidebar');
      return { scrollTop: sb.scrollTop, scrollHeight: sb.scrollHeight, clientHeight: sb.clientHeight };
    })()`);
    assert.ok(sidebarInfo.scrollHeight > sidebarInfo.clientHeight + 80, `sidebar must be scrollable at 390x844: ${JSON.stringify(sidebarInfo)}`);

    // Check CSS anti-callout / no-select and no swatch touch-action: none
    const rowCss = await evalJs(`(() => {
      const row = document.querySelector('#color-list .tr-color-row');
      const sw = row.querySelector('.tr-color-swatch');
      const rs = getComputedStyle(row);
      const ss = getComputedStyle(sw);
      return {
        rowUserSelect: rs.userSelect || rs.webkitUserSelect,
        rowTouchCallout: rs.getPropertyValue('-webkit-touch-callout'),
        swatchTouchAction: ss.touchAction,
      };
    })()`);

    // ── (a) Hold ~400 ms on a row's NAME/share area, then drag onto another row -> merged, destination keeps colour ──
    const rowsA0 = await readColorRows();
    const redsA0 = rowsA0.filter((r) => r.isRed);
    assert.strictEqual(redsA0.length, 3, `expected 3 reds initially, got ${redsA0.length}`);
    const srcA = redsA0[0];
    const dstA = redsA0[1];
    let midDragState = null;

    await finger.drag(srcA.namePt, dstA.namePt, {
      holdMs: 400,
      steps: 10,
      stepMs: 25,
      beforeLift: async () => {
        midDragState = await evalJs(`(() => ({
          liftedCount: document.querySelectorAll('#color-list .tr-color-row.lifted, #color-list .tr-color-row.dragging').length,
          ghostVisible: !!document.querySelector('.tr-color-drag-ghost'),
          dropTargetCount: document.querySelectorAll('#color-list .tr-color-row.drop-target').length,
          dropTargetColor: document.querySelector('#color-list .tr-color-row.drop-target')?.dataset.color || null,
        }))()`);
        await shot('mid-drag-phone.png', { x: 0, y: 380, width: 390, height: 464, scale: 2 });
      },
    });
    await sleep(150);

    assert.ok(midDragState && midDragState.liftedCount >= 1, `(a) hold 400ms on row name area then drag lifts the row: ${JSON.stringify(midDragState)}`);
    assert.strictEqual(midDragState.ghostVisible, true, `(a) drag ghost is visible mid-drag: ${JSON.stringify(midDragState)}`);
    assert.strictEqual(midDragState.dropTargetColor, dstA.hex, `(a) destination row ${dstA.hex} highlighted mid-drag: ${JSON.stringify(midDragState)}`);

    const rowsA1 = await readColorRows();
    const redsA1 = rowsA1.filter((r) => r.isRed);
    assert.strictEqual(redsA1.length, 2, `(a) holding row name area 400ms then dragging merged 2 reds (3 -> 2), got ${redsA1.length}`);
    const mergedRedA = redsA1.find((r) => r.hex === dstA.hex);
    assert.ok(mergedRedA && mergedRedA.merged && mergedRedA.count === 2, `(a) destination ${dstA.hex} kept its colour with count=2: ${JSON.stringify(redsA1)}`);
    console.log(`PASS (a) hold 400ms on row name area + drag merged into destination ${dstA.hex} (count=2)`);

    // ── (b) Quick swipe on the list -> sidebar scrollTop changes and nothing merges ──
    await scrollColorListIntoView();
    const rowsB0 = await readColorRows();
    const scrollBefore = await evalJs(`document.querySelector('.tr-sidebar').scrollTop`);
    // Swipe starting right on a row's swatch (no hold) to confirm even swatch swipes scroll now
    const swipeRow = rowsB0[2];
    const swipeStart = swipeRow.swatchPt;
    const swipeEnd = { x: swipeStart.x, y: swipeStart.y + 130 }; // drag finger DOWN -> scrolls sidebar UP (scrollTop decreases)
    let draggingDuringSwipe = 0;
    await finger.drag(swipeStart, swipeEnd, {
      holdMs: 0,
      steps: 8,
      stepMs: 16,
      onStep: async () => {
        const n = await evalJs(`document.querySelectorAll('#color-list .tr-color-row.dragging, #color-list .tr-color-row.lifted, .tr-color-drag-ghost').length`);
        if (n > draggingDuringSwipe) draggingDuringSwipe = n;
      },
    });
    await sleep(150);
    const scrollAfter = await evalJs(`document.querySelector('.tr-sidebar').scrollTop`);
    const rowsB1 = await readColorRows();
    assert.strictEqual(draggingDuringSwipe, 0, '(b) quick swipe starts no drag or ghost');
    assert.ok(Math.abs(scrollAfter - scrollBefore) >= 30, `(b) quick swipe scrolled sidebar: scrollTop ${scrollBefore} -> ${scrollAfter}`);
    assert.strictEqual(rowsB1.length, rowsB0.length, `(b) quick swipe merged nothing (${rowsB0.length} -> ${rowsB1.length})`);
    console.log(`PASS (b) quick swipe scrolled sidebar (${scrollBefore} -> ${scrollAfter}) with 0 drag/merge`);

    // ── (c) Hold still 600 ms on merged row -> Separate menu; on unmerged row -> no menu, nothing merges, and no native contextmenu default survives ──
    await scrollColorListIntoView();
    const rowsC0 = await readColorRows();
    const mergedRowC = rowsC0.find((r) => r.merged);
    const unmergedRowC = rowsC0.find((r) => !r.merged && r.isBlue);
    assert.ok(mergedRowC && unmergedRowC, 'have both merged and unmerged rows');

    await finger.longPress(mergedRowC.namePt, { holdMs: 600 });
    await waitFor(`!!document.querySelector('.sk-context-menu')`, '(c) 600ms hold on merged row opens Separate menu', 2000);
    const menuItems = await evalJs(`[...document.querySelectorAll('.sk-context-menu .sk-context-item')].map((e) => e.textContent.trim())`);
    assert.ok(menuItems.some((t) => t.includes('Separate')), `(c) menu shows Separate: ${JSON.stringify(menuItems)}`);
    // Close menu by tapping empty preview area (away from header/drawer controls)
    await finger.tap({ x: 350, y: 120 }, 40);
    await waitFor(`!document.querySelector('.sk-context-menu')`, 'menu closed', 2000);

    // Hold still 600 ms on an UNMERGED row -> no menu, nothing merges
    const countBeforeUnmergedHold = (await readColorRows()).length;
    await finger.longPress(unmergedRowC.namePt, { holdMs: 600 });
    await sleep(120);
    assert.strictEqual(await evalJs(`!!document.querySelector('.sk-context-menu')`), false, '(c) 600ms hold on unmerged row opens no menu');
    assert.strictEqual((await readColorRows()).length, countBeforeUnmergedHold, '(c) 600ms hold on unmerged row merges nothing');

    // Also verify holding an UNMERGED row 600ms (past LONG_PRESS_MS) and THEN dragging STILL lifts and merges (menu didn't block drag)
    const bluesC0 = (await readColorRows()).filter((r) => r.isBlue);
    assert.strictEqual(bluesC0.length, 3, '3 unmerged blues before 600ms hold-then-drag');
    await finger.drag(bluesC0[0].namePt, bluesC0[1].namePt, { holdMs: 600, steps: 8, stepMs: 25 });
    await sleep(150);
    const bluesC1 = (await readColorRows()).filter((r) => r.isBlue);
    assert.strictEqual(bluesC1.length, 2, `(c) holding unmerged row 600ms then dragging still merges (3 -> 2), got ${bluesC1.length}`);

    // Verify no native contextmenu default survived any hold on a row, and check an explicit touch contextmenu dispatch is prevented
    const cmCheck = await evalJs(`(() => {
      const row = document.querySelector('#color-list .tr-color-row');
      const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 100, clientY: 500 });
      row.dispatchEvent(ev);
      const observed = JSON.parse(document.documentElement.dataset.t1207Cm || '[]');
      return {
        observed,
        allPrevented: observed.every((x) => x.defaultPrevented === true),
        dispatchedPrevented: ev.defaultPrevented,
      };
    })()`);
    assert.strictEqual(cmCheck.allPrevented, true, `(c) every contextmenu on a row had defaultPrevented=true: ${JSON.stringify(cmCheck)}`);
    assert.strictEqual(cmCheck.dispatchedPrevented, true, '(c) contextmenu on a row is defaultPrevented');
    assert.strictEqual(rowCss.rowUserSelect, 'none', `(c) row has user-select: none (got ${rowCss.rowUserSelect})`);
    assert.notStrictEqual(rowCss.swatchTouchAction, 'none', `(c) swatch no longer forces touch-action: none (got ${rowCss.swatchTouchAction})`);
    console.log(`PASS (c) 600ms hold: merged -> Separate menu; unmerged -> no menu & still draggable; all ${cmCheck.observed.length} contextmenu events defaultPrevented`);

    // ── (d) Tap = select (toggle on & off) ──
    const rowsD0 = await readColorRows();
    const tapRow = rowsD0.find((r) => !r.selected);
    assert.ok(tapRow, 'unselected row available for tap test');
    await finger.tap(tapRow.namePt, 40);
    await sleep(100);
    assert.strictEqual((await readColorRows()).find((r) => r.hex === tapRow.hex).selected, true, '(d) tap selects row');
    await finger.tap(tapRow.namePt, 40);
    await sleep(100);
    assert.strictEqual((await readColorRows()).find((r) => r.hex === tapRow.hex).selected, false, '(d) second tap deselects row');
    console.log('PASS (d) tap toggles row selection on and off');

    console.log('trace-colorhold-1207-live: ok');
  } finally {
    await cdp.close();
  }
})();
