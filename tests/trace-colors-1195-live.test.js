// tests/trace-colors-1195-live.test.js — TASK 1195 (with Addenda 1–5):
// Live phone + desktop verification of Trace Colours slider (2..64, default 16), colour list with % shares,
// multi-select drag-to-merge (keeping destination colour), Separate via shared context menu (long-press / right-click),
// SVG recolouring without re-quantization, trace timings at 16/32/64 colours, re-trace merge persistence, and Send to Design.
// (Part C stopped per task spec: #core/document.js has no shape-colour field read by Pen Plotter, so this test
// asserts up to Send to Design and verifies the merged SVG sent has one red.)
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { resetBufferLive } from './helpers/reset-buffer.js';

const IMG_W = 480;
const IMG_H = 320;

await (async () => {
  const cdp = await launchBrowser({ tag: '1195-colors', width: 1280, height: 800 });
  if (!cdp) { console.log('skipped: no headless Chrome/Edge binary installed'); return; }
  const { port, send, evalJs, waitFor, navigate } = cdp;
  const traceUrl = `http://127.0.0.1:${port}/apps/trace/index.html`;

  const touchEv = (type, pts) =>
    send('Input.dispatchTouchEvent', {
      type,
      touchPoints: pts.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y), id: p.id, radiusX: 2, radiusY: 2, force: 1 })),
    });

  const mouseEv = (type, x, y, extra = {}) =>
    send('Input.dispatchMouseEvent', { type, x: Math.round(x), y: Math.round(y), ...extra });

  // Generated 480x320 picture with 3 distinct red-ish regions (top row) and 3 distinct blue-ish regions (bottom row).
  const uploadSixColorImage = async () => {
    await evalJs(`(async () => {
      const w = ${IMG_W}, h = ${IMG_H};
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      const cols = [
        // 3 red-ish shades (distinct RGB > 60 apart so ImageTracer finds all 3 cleanly)
        ['#e02828', 0, 0, w / 3, h / 2],
        ['#8e1018', w / 3, 0, w / 3, h / 2],
        ['#ff7a6b', (2 * w) / 3, 0, w / 3, h / 2],
        // 3 blue-ish shades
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

  const setModeAndColors = async (mode, colors) => {
    await evalJs(`(() => {
      const btn = document.querySelector('.color-mode-btn[data-mode="${mode}"]');
      if (btn && !btn.classList.contains('active')) btn.click();
      if (${colors != null}) {
        const s = document.getElementById('colors-slider');
        s.value = String(${colors});
        s.dispatchEvent(new Event('input', { bubbles: true }));
      }
    })()`);
    // Wait for debounce (300ms) + worker trace completion
    await sleep(450);
    await waitFor(
      `!document.getElementById('trace-overlay').classList.contains('visible') && !!document.querySelector('#svg-output svg')`,
      `trace finished (${mode}, colors=${colors})`,
      30000
    );
  };

  const readColorRows = () =>
    evalJs(`(() => [...document.querySelectorAll('#color-list .tr-color-row')].map((row) => {
      const r = row.getBoundingClientRect();
      const sw = row.querySelector('.tr-color-swatch').getBoundingClientRect();
      const hex = row.dataset.color;
      const m = hex.match(/^#(..)(..)(..)$/);
      const [rr, gg, bb] = m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [0, 0, 0];
      return {
        hex,
        r: rr, g: gg, b: bb,
        isRed: rr > bb + 40,
        isBlue: bb > rr + 40,
        merged: row.dataset.merged === 'true',
        selected: row.classList.contains('selected'),
        count: Number(row.dataset.count || 1),
        shareText: row.querySelector('.tr-color-share')?.textContent?.trim() || '',
        rect: { left: r.left, top: r.top, width: r.width, height: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 },
        swatch: { cx: sw.left + sw.width / 2, cy: sw.top + sw.height / 2 },
      };
    }))()`);

  const readPreviewSvgColors = () =>
    evalJs(`(() => {
      const set = new Set();
      for (const p of document.querySelectorAll('#svg-output svg path')) {
        const f = p.getAttribute('fill') || '';
        const m = f.match(/rgb\\(\\s*(\\d+)\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)\\s*\\)/i);
        if (m) {
          const hex = '#' + [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('');
          set.add(hex);
        }
      }
      return [...set].sort();
    })()`);

  const isRedHex = (hex) => {
    const r = parseInt(hex.slice(1, 3), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return r > b + 40;
  };
  const isBlueHex = (hex) => {
    const r = parseInt(hex.slice(1, 3), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return b > r + 40;
  };

  const shot = async (name, clip) => {
    if (!process.env.EVIDENCE_DIR) return;
    fs.mkdirSync(process.env.EVIDENCE_DIR, { recursive: true });
    const params = { format: 'png' };
    if (clip) params.clip = clip;
    const res = await send('Page.captureScreenshot', params);
    fs.writeFileSync(path.join(process.env.EVIDENCE_DIR, name), Buffer.from(res.data, 'base64'));
  };

  const scrollColorListIntoView = async () => {
    await evalJs(`(() => {
      const sb = document.querySelector('.tr-sidebar');
      const sec = document.getElementById('color-list-section');
      if (!sb || !sec) return;
      // Scroll so the entire colour list clears the floating bottom-left footer.
      const footerH = 60;
      const sbRect = sb.getBoundingClientRect();
      const secRect = sec.getBoundingClientRect();
      const bottomOverflow = secRect.bottom - (sbRect.bottom - footerH);
      if (bottomOverflow > 0) sb.scrollTop += bottomOverflow + 8;
      else if (secRect.top < sbRect.top) sb.scrollTop -= (sbRect.top - secRect.top) + 8;
    })()`);
    await sleep(80);
  };

  try {
    // ── PHASE 1: PHONE EMULATION (844x390 landscape touch) ──────────────────────────────────────────────
    await resetBufferLive(cdp);
    await send('Emulation.setDeviceMetricsOverride', {
      width: 844,
      height: 390,
      deviceScaleFactor: 2,
      mobile: true,
      screenOrientation: { type: 'landscapePrimary', angle: 90 },
    });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

    await navigate(traceUrl, 12000);
    await waitFor(`!!document.getElementById('colors-slider') && !!document.getElementById('color-list')`, 'Trace phone ready with colour controls', 12000);

    // Colours slider hidden (and actually not visible, BUG-941) in B&W mode
    assert.strictEqual(await evalJs(`document.getElementById('colors-control-row').hidden`), true, 'Colours slider starts hidden in B&W mode');
    const bwVis = await evalJs(`(() => { const el = document.getElementById('colors-control-row'); const r = el.getBoundingClientRect(); return { offsetParent: el.offsetParent !== null, w: r.width, h: r.height }; })()`);
    assert.strictEqual(bwVis.offsetParent, false, 'Colours slider is not visible in B&W mode (offsetParent === null): ' + JSON.stringify(bwVis));
    assert.ok(bwVis.w === 0 && bwVis.h === 0, 'Colours slider has zero box in B&W mode: ' + JSON.stringify(bwVis));
    await uploadSixColorImage();

    // Switch to Color mode and set slider to 6
    await setModeAndColors('color', 6);
    assert.strictEqual(await evalJs(`document.getElementById('colors-control-row').hidden`), false, 'Colours slider visible in Color mode');
    const colorVis = await evalJs(`(() => { const el = document.getElementById('colors-control-row'); const r = el.getBoundingClientRect(); return { offsetParent: el.offsetParent !== null, w: r.width, h: r.height }; })()`);
    assert.strictEqual(colorVis.offsetParent, true, 'Colours slider is visible in Color mode (offsetParent !== null): ' + JSON.stringify(colorVis));
    assert.ok(colorVis.w > 0 && colorVis.h > 0, 'Colours slider has non-zero box in Color mode: ' + JSON.stringify(colorVis));
    await waitFor(`document.querySelectorAll('#color-list .tr-color-row').length >= 5`, 'colour list populated after Color trace', 10000);
    await scrollColorListIntoView();

    const phoneRowsBefore = await readColorRows();
    const phoneRedsBefore = phoneRowsBefore.filter((r) => r.isRed);
    const phoneBluesBefore = phoneRowsBefore.filter((r) => r.isBlue);
    assert.ok(phoneRowsBefore.length >= 5 && phoneRowsBefore.length <= 7, `slider=6 gives about 6 swatches, got ${phoneRowsBefore.length}`);
    assert.strictEqual(phoneRedsBefore.length, 3, `expected 3 red swatches, got ${phoneRedsBefore.length}`);
    assert.strictEqual(phoneBluesBefore.length, 3, `expected 3 blue swatches, got ${phoneBluesBefore.length}`);
    assert.ok(phoneRowsBefore.every((r) => r.shareText.endsWith('%')), 'every row shows its share in %');

    // Capture legible before-merge phone screenshot showing the sidebar colour list + Original + Traced preview
    const phoneClip = { x: 0, y: 0, width: 844, height: 390, scale: 2 };
    await shot('before-phone-colors.png', phoneClip);

    // Verify vertical touch swipe outside the swatch scrolls the sidebar without dragging a colour
    const scrollBefore = await evalJs(`document.querySelector('.tr-sidebar').scrollTop`);
    const swipeRow = phoneRowsBefore[1];
    const nonSwatchX = Math.round(swipeRow.rect.left + swipeRow.rect.width * 0.78);
    await touchEv('touchStart', [{ id: 0, x: nonSwatchX, y: swipeRow.rect.cy }]);
    for (let i = 1; i <= 4; i++) {
      await touchEv('touchMove', [{ id: 0, x: nonSwatchX, y: swipeRow.rect.cy - i * 15 }]);
      await sleep(20);
    }
    const draggingDuringScroll = await evalJs(`document.querySelectorAll('#color-list .tr-color-row.dragging').length`);
    await touchEv('touchEnd', []);
    await sleep(80);
    assert.strictEqual(draggingDuringScroll, 0, 'touch swipe outside swatch does not start a colour drag');
    await evalJs(`document.querySelector('.tr-sidebar').scrollTop = ${scrollBefore}`);
    await sleep(80);
    await scrollColorListIntoView();

    // Phone multi-select (tap red[0] and red[1] to toggle selection), then drag red[0]'s swatch onto red[2] (destination)
    const tap = async (x, y) => {
      await touchEv('touchStart', [{ id: 0, x, y }]);
      await sleep(30);
      await touchEv('touchEnd', []);
      await sleep(100);
    };
    const phoneRowsNow = await readColorRows();
    const phoneRedsNow = phoneRowsNow.filter((r) => r.isRed);
    assert.strictEqual(phoneRedsNow.length, 3, '3 reds present before multi-select');
    await tap(phoneRedsNow[0].rect.cx, phoneRedsNow[0].rect.cy);
    await tap(phoneRedsNow[1].rect.cx, phoneRedsNow[1].rect.cy);

    const afterPhoneSelect = await readColorRows();
    const selHexes = afterPhoneSelect.filter((r) => r.selected).map((r) => r.hex);
    assert.deepStrictEqual(selHexes.sort(), [phoneRedsNow[0].hex, phoneRedsNow[1].hex].sort(), `phone tap selected the 2 reds: ${JSON.stringify(selHexes)}`);

    const srcRow = afterPhoneSelect.find((r) => r.hex === phoneRedsNow[0].hex);
    const dstRow = afterPhoneSelect.find((r) => r.hex === phoneRedsNow[2].hex);
    const expectedDestHex = dstRow.hex;

    // Hold 400ms (HOLD_MS = 350, TASK 1207 hold-then-drag rule) before dragging onto destination row
    await touchEv('touchStart', [{ id: 0, x: srcRow.rect.cx, y: srcRow.rect.cy }]);
    await sleep(400);
    for (let i = 1; i <= 6; i++) {
      const f = i / 6;
      await touchEv('touchMove', [{
        id: 0,
        x: srcRow.rect.cx + (dstRow.rect.cx - srcRow.rect.cx) * f,
        y: srcRow.rect.cy + (dstRow.rect.cy - srcRow.rect.cy) * f,
      }]);
      await sleep(25);
    }
    const dropHighlightCount = await evalJs(`document.querySelectorAll('#color-list .tr-color-row.drop-target').length`);
    assert.strictEqual(dropHighlightCount, 1, 'clear drop highlight shown on target row while dragging on phone');
    await touchEv('touchEnd', []);
    await sleep(150);

    const phoneRowsAfter = await readColorRows();
    const phoneRedsAfter = phoneRowsAfter.filter((r) => r.isRed);
    const phoneBluesAfter = phoneRowsAfter.filter((r) => r.isBlue);
    assert.strictEqual(phoneRedsAfter.length, 1, `3 reds merged into 1 row on phone, got ${phoneRedsAfter.length}`);
    assert.strictEqual(phoneRedsAfter[0].hex, expectedDestHex, `merged colour kept destination hex ${expectedDestHex}, got ${phoneRedsAfter[0].hex}`);
    assert.strictEqual(phoneRedsAfter[0].merged, true);
    assert.strictEqual(phoneRedsAfter[0].count, 3, 'merged row shows member count 3');
    assert.strictEqual(phoneBluesAfter.length, 3, '3 blues stayed separate');

    const svgColorsAfterPhoneMerge = await readPreviewSvgColors();
    assert.strictEqual(svgColorsAfterPhoneMerge.filter(isRedHex).length, 1, 'preview SVG has 1 red after merge');
    assert.strictEqual(svgColorsAfterPhoneMerge.filter(isRedHex)[0], expectedDestHex, 'preview SVG red matches destination colour');
    assert.strictEqual(svgColorsAfterPhoneMerge.filter(isBlueHex).length, 3, 'preview SVG keeps 3 blues');

    await shot('after-phone-colors.png', phoneClip);
    console.log(`PASS phone multi-select drag merge -> destination ${expectedDestHex}, SVG colours: ${JSON.stringify(svgColorsAfterPhoneMerge)}`);

    // Phone long-press on merged row opens shared context menu with "Separate" (and NO "Merge selected")
    const mergedRowPhone = phoneRedsAfter[0];
    await touchEv('touchStart', [{ id: 0, x: mergedRowPhone.rect.cx, y: mergedRowPhone.rect.cy }]);
    await sleep(600);
    await touchEv('touchEnd', []);
    await waitFor(`!!document.querySelector('.sk-context-menu')`, 'long-press opened shared context menu', 3000);
    const menuLabelsPhone = await evalJs(`[...document.querySelectorAll('.sk-context-menu .sk-context-item')].map((el) => el.textContent.trim())`);
    assert.ok(menuLabelsPhone.some((l) => l.includes('Separate')), `context menu has Separate: ${JSON.stringify(menuLabelsPhone)}`);
    assert.ok(!menuLabelsPhone.some((l) => /merge/i.test(l)), `context menu has no Merge item: ${JSON.stringify(menuLabelsPhone)}`);

    const sepPt = await evalJs(`(() => { const el = document.querySelector('.sk-context-menu [data-id="trace-color-separate"]'); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await tap(sepPt.x, sepPt.y);
    await sleep(120);
    assert.strictEqual((await readColorRows()).filter((r) => r.isRed).length, 3, 'Separate split merged red back into 3 reds');
    assert.strictEqual((await readPreviewSvgColors()).filter(isRedHex).length, 3, 'preview SVG restored 3 reds after Separate');
    console.log('PASS phone long-press Separate restored 3 reds');

    // Re-merge reds on phone and verify Send to Design works (Part C stopped per spec: assert up to Send to Design)
    const rowsBeforeSend = await readColorRows();
    const redsBeforeSend = rowsBeforeSend.filter((r) => r.isRed);
    await tap(redsBeforeSend[0].rect.cx, redsBeforeSend[0].rect.cy);
    await tap(redsBeforeSend[1].rect.cx, redsBeforeSend[1].rect.cy);
    const freshBeforeSend = await readColorRows();
    const s2 = freshBeforeSend.find((r) => r.hex === redsBeforeSend[0].hex);
    const d2 = freshBeforeSend.find((r) => r.hex === redsBeforeSend[2].hex);
    await touchEv('touchStart', [{ id: 0, x: s2.rect.cx, y: s2.rect.cy }]);
    await sleep(400);
    for (let i = 1; i <= 5; i++) {
      await touchEv('touchMove', [{ id: 0, x: s2.rect.cx + (d2.rect.cx - s2.rect.cx) * (i / 5), y: s2.rect.cy + (d2.rect.cy - s2.rect.cy) * (i / 5) }]);
      await sleep(20);
    }
    await touchEv('touchEnd', []);
    await sleep(120);
    assert.strictEqual((await readPreviewSvgColors()).filter(isRedHex).length, 1, 'preview SVG has 1 red before Send to Design');

    await evalJs(`document.getElementById('btn-send-to-edit').click()`);
    await waitFor(`!document.getElementById('tab-edit').hidden && document.querySelectorAll('#design-canvas .shape-elem, .sk-static-underlay [data-shape-id]').length > 0`, 'Send to Design landed shapes in Edit canvas', 15000);
    console.log('PASS phone Send to Design landed merged trace geometry in Edit canvas (Part C stopped per task spec)');

    // ── PHASE 2: DESKTOP (1280x800 mouse) + TIMING BENCHMARK (16 / 32 / 64) ─────────────────────────────
    await resetBufferLive(cdp);
    await send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

    await navigate(traceUrl, 12000);
    await waitFor(`!!document.getElementById('colors-slider') && !!document.getElementById('color-list')`, 'Trace desktop ready', 12000);
    await uploadSixColorImage();

    // Benchmark trace time at 16, 32, and 64 colours (Addendum 2)
    const timings = {};
    for (const n of [16, 32, 64]) {
      await evalJs(`(() => {
        const btn = document.querySelector('.color-mode-btn[data-mode="color"]');
        if (btn && !btn.classList.contains('active')) btn.click();
        const s = document.getElementById('colors-slider');
        s.value = String(${n});
        s.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
      // Wait for debounce to start tracing (overlay visible) or finish
      await sleep(320);
      const t0 = Date.now();
      await waitFor(`!document.getElementById('trace-overlay').classList.contains('visible')`, `trace at ${n} colours`, 60000);
      timings[n] = Date.now() - t0;
    }
    console.log(`BENCHMARK trace times (ms) at 16/32/64 colours: ${JSON.stringify(timings)}`);

    // Now set slider to 6 for desktop interaction checks
    await setModeAndColors('color', 6);
    await waitFor(`document.querySelectorAll('#color-list .tr-color-row').length >= 5`, 'desktop colour list ready', 10000);
    await scrollColorListIntoView();

    const mouseClick = async (x, y, modifiers = 0, button = 'left') => {
      await mouseEv('mouseMoved', x, y, { button: 'none', buttons: 0, modifiers });
      await mouseEv('mousePressed', x, y, { button, buttons: button === 'right' ? 2 : 1, clickCount: 1, modifiers });
      await mouseEv('mouseReleased', x, y, { button, buttons: 0, clickCount: 1, modifiers });
      await sleep(80);
    };

    const mouseDrag = async (from, to) => {
      await mouseEv('mouseMoved', from.x, from.y, { button: 'none', buttons: 0 });
      await mouseEv('mousePressed', from.x, from.y, { button: 'left', buttons: 1, clickCount: 1 });
      for (let i = 1; i <= 5; i++) {
        await mouseEv('mouseMoved', from.x + (to.x - from.x) * (i / 5), from.y + (to.y - from.y) * (i / 5), { button: 'left', buttons: 1 });
        await sleep(20);
      }
      const hi = await evalJs(`document.querySelectorAll('#color-list .tr-color-row.drop-target').length`);
      await mouseEv('mouseReleased', to.x, to.y, { button: 'left', buttons: 0, clickCount: 1 });
      await sleep(120);
      return hi;
    };

    // 2a. Single unselected drag merge on desktop
    const deskRows0 = await readColorRows();
    const deskReds0 = deskRows0.filter((r) => r.isRed);
    assert.strictEqual(deskReds0.length, 3, 'desktop starts with 3 reds');
    const hiSingle = await mouseDrag(
      { x: deskReds0[0].rect.cx, y: deskReds0[0].rect.cy },
      { x: deskReds0[1].rect.cx, y: deskReds0[1].rect.cy }
    );
    assert.strictEqual(hiSingle, 1, 'desktop drag showed drop highlight');
    const deskAfterSingle = (await readColorRows()).filter((r) => r.isRed);
    assert.strictEqual(deskAfterSingle.length, 2, 'single drag merged 2 reds into 1, leaving 2 red rows');
    const mergedDesk1 = deskAfterSingle.find((r) => r.merged);
    assert.strictEqual(mergedDesk1.hex, deskReds0[1].hex, 'single drag kept destination colour');

    // 2b. Desktop right-click -> Separate
    await evalJs(`(() => {
      const row = document.querySelector('#color-list .tr-color-row[data-color="${mergedDesk1.hex}"]');
      const r = row.getBoundingClientRect();
      row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 2 }));
    })()`);
    await waitFor(`!!document.querySelector('.sk-context-menu')`, 'desktop right-click opened context menu', 3000);
    await evalJs(`document.querySelector('.sk-context-menu [data-id="trace-color-separate"]').click()`);
    await sleep(100);
    assert.strictEqual((await readColorRows()).filter((r) => r.isRed).length, 3, 'desktop Separate restored 3 reds');

    // 2c. Desktop Ctrl-click multi-select + drag merge
    const deskRows1 = await readColorRows();
    const deskReds1 = deskRows1.filter((r) => r.isRed);
    await mouseClick(deskReds1[0].rect.cx, deskReds1[0].rect.cy, 0); // select red 0
    await mouseClick(deskReds1[1].rect.cx, deskReds1[1].rect.cy, 2); // Ctrl+click red 1 (modifiers bit 2 = Ctrl)
    const deskSel = (await readColorRows()).filter((r) => r.selected);
    assert.strictEqual(deskSel.length, 2, `desktop Ctrl-click selected 2 reds, got ${deskSel.length}`);

    const deskDestHex = deskReds1[2].hex;
    await mouseDrag(
      { x: deskReds1[0].rect.cx, y: deskReds1[0].rect.cy },
      { x: deskReds1[2].rect.cx, y: deskReds1[2].rect.cy }
    );
    const deskAfterMulti = await readColorRows();
    const deskRedsAfterMulti = deskAfterMulti.filter((r) => r.isRed);
    assert.strictEqual(deskRedsAfterMulti.length, 1, 'desktop multi-select drag merged all 3 reds into 1');
    assert.strictEqual(deskRedsAfterMulti[0].hex, deskDestHex, 'desktop multi-select drag kept destination colour');
    assert.strictEqual(deskRedsAfterMulti[0].count, 3);
    assert.strictEqual((await readPreviewSvgColors()).filter(isRedHex).length, 1, 'desktop preview SVG has 1 red');
    console.log(`PASS desktop Ctrl-click multi-select drag merge -> destination ${deskDestHex}`);

    // 2d. Re-trace re-applies remembered merge automatically
    await evalJs(`document.getElementById('btn-retrace').click()`);
    await sleep(450);
    await waitFor(`!document.getElementById('trace-overlay').classList.contains('visible')`, 're-trace completed', 20000);
    const deskAfterRetrace = (await readColorRows()).filter((r) => r.isRed);
    assert.strictEqual(deskAfterRetrace.length, 1, 'merge re-applied automatically after re-trace');
    assert.strictEqual(deskAfterRetrace[0].count, 3);
    assert.strictEqual((await readPreviewSvgColors()).filter(isRedHex).length, 1, 'preview SVG keeps 1 red after re-trace');
    console.log('PASS merge re-applied automatically after re-trace');
  } finally {
    await cdp.close();
  }
})();
