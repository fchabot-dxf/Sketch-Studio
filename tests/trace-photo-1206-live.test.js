// tests/trace-photo-1206-live.test.js — TASK 1206 end-to-end live test:
//   Phase 1 ("phone", 390x844 touch, fake Drive):
//     - Verify Save as > Local shows NO photo note before loading a photo.
//     - Load a 480x320 6-colour photo, switch to Color mode, set 6 colours, merge 2 reds, paint an Exclude mask stroke.
//     - Do NOT Send to Design. Save to Drive as "Photo 1206". Verify photo + mask stored as separate Drive attachments
//       (zero photo bytes in .sketch.json). Capture phone screenshot (.evidence/1206/phone-after-save.png).
//     - Open Save as > Local on this photo-bearing Trace design: verify the honest local-save note appears, save a local
//       .sketch.json file, and verify it keeps trace settings + merges with NO photo bytes.
//     - Verify another host (SketchStudio) never shows the photo note in Save as > Local.
//   Phase 2 ("PC", fresh browser profile, 1280x800 mouse, SAME fake Drive):
//     - Open "Photo 1206" from Projects.
//     - Assert photo restored with identical 480x320 pixels, mask restored, colours=6, merge kept, traced SVG equals Phase 1's,
//       and opening/autosave triggers ZERO attachment re-uploads.
//     - Capture PC screenshot (.evidence/1206/pc-after-open.png).
//     - Click Send to Design and verify traced shapes land in the Edit canvas.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { installFakeDriveSession } from './helpers/fake-drive-session.js';
import { createFakeDrive } from './harness/fake-drive.js';

const IMG_W = 480;
const IMG_H = 320;
const LOCAL_NOTE = 'A file on this device keeps the trace settings and colours, not the photo. Save to Google Drive to keep the photo.';

const countResumablePuts = (drive) =>
  drive.calls.filter((c) => c.method === 'PUT' && c.path.startsWith('/upload/drive/v3/files')).length;

const shot = async (cdp, name) => {
  if (!process.env.EVIDENCE_DIR) return;
  fs.mkdirSync(process.env.EVIDENCE_DIR, { recursive: true });
  const res = await cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(process.env.EVIDENCE_DIR, name), Buffer.from(res.data, 'base64'));
};

const sharedDrive = createFakeDrive();
let phase1 = null;

// ═══════════════════════════════════════════════════════════════════════════════
// PHASE 1: PHONE (390x844, touch, fake Drive)
// ═══════════════════════════════════════════════════════════════════════════════
{
  const cdp = await launchBrowser({ tag: '1206-phone', width: 390, height: 844 });
  if (!cdp) { console.log('skipped: no headless Chrome/Edge binary installed'); process.exit(0); }
  const { port, send, evalJs, waitFor, navigate } = cdp;
  const traceUrl = `http://127.0.0.1:${port}/apps/trace/index.html`;
  const studioUrl = `http://127.0.0.1:${port}/apps/sketchstudio/index.html`;

  const touchEv = (type, pts) =>
    send('Input.dispatchTouchEvent', {
      type,
      touchPoints: pts.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y), id: p.id, radiusX: 2, radiusY: 2, force: 1 })),
    });

  try {
    await installFakeDriveSession(cdp, { drive: sharedDrive, signedIn: true });
    // Provide a scripted file-picker seam in-page so Save as > Local captures exact written bytes without OS dialogs.
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: `(() => {
        window.__capturedLocalFiles = [];
        window.showSaveFilePicker = async ({ suggestedName }) => ({
          name: suggestedName,
          async createWritable() {
            let text = '';
            return {
              async write(chunk) { text += String(chunk); },
              async close() { window.__capturedLocalFiles.push({ name: suggestedName, text }); },
            };
          },
        });
      })();`,
    });
    await send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
      screenOrientation: { type: 'portraitPrimary', angle: 0 },
    });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

    await navigate(traceUrl, 12000);
    await waitFor(`!!document.getElementById('colors-slider') && !!document.querySelector('.sk-sidebar-chevron')`, 'Trace phone ready', 12000);
    await sleep(400);

    // 1a. Before loading any photo: Save as > Local must NOT show the photo note
    await evalJs(`document.querySelector('.sk-sidebar-chevron').click()`);
    await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'phone drawer open', 5000);
    await evalJs(`document.querySelector('[data-action="save-as"]').click()`);
    await waitFor(`!!document.querySelector('.sk-fd[data-file-dialog="save"]')`, 'Save as dialog (no photo)', 5000);
    await evalJs(`document.querySelector('.sk-fd [data-fd-tab="local"]').click()`);
    await sleep(100);
    const noteWithoutPhoto = await evalJs(`document.querySelector('.sk-fd [data-fd="local-note"]')?.textContent || null`);
    assert.strictEqual(noteWithoutPhoto, null, 'Save as > Local shows NO photo note when Trace has no photo');
    await evalJs(`document.querySelector('.sk-fd [data-choice="__cancel"]').click()`);
    await sleep(150);

    // 1b. Load a 480x320 6-colour photo (3 reds on top, 3 blues on bottom)
    const photoByteSize = await evalJs(`(async () => {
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
      dt.items.add(new File([blob], 'reds-blues-1206.png', { type: 'image/png' }));
      const inp = document.getElementById('file-input');
      inp.files = dt.files;
      inp.dispatchEvent(new Event('change', { bubbles: true }));
      return blob.size;
    })()`);
    await waitFor(
      `document.getElementById('original-canvas').width === ${IMG_W} && !!document.querySelector('#svg-output svg') && !document.getElementById('trace-overlay').classList.contains('visible')`,
      'photo loaded and traced',
      20000
    );

    // 1c. Switch to Color mode, set Colours = 6
    await evalJs(`(() => {
      document.querySelector('.color-mode-btn[data-mode="color"]').click();
      const s = document.getElementById('colors-slider');
      s.value = '6';
      s.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await sleep(450);
    await waitFor(
      `!document.getElementById('trace-overlay').classList.contains('visible') && document.querySelectorAll('#color-list .tr-color-row').length >= 5`,
      'Color trace at 6 colours finished',
      25000
    );

    // Scroll colour list cleanly into view inside the bottom sidebar so touch drag lands on visible rows
    const scrollColorListIntoView = async () => {
      await evalJs(`(() => {
        const sb = document.querySelector('.tr-sidebar');
        const sec = document.getElementById('color-list-section');
        if (!sb || !sec) return;
        const sbRect = sb.getBoundingClientRect();
        const secRect = sec.getBoundingClientRect();
        const bottomOverflow = secRect.bottom - sbRect.bottom;
        if (bottomOverflow > 0) sb.scrollTop += bottomOverflow + 12;
        else if (secRect.top < sbRect.top) sb.scrollTop -= (sbRect.top - secRect.top) + 12;
      })()`);
      await sleep(100);
    };
    await scrollColorListIntoView();

    // 1d. Merge two reds via drag (hold red[0] swatch, then drag onto red[1])
    const rowsBefore = await evalJs(`(() => [...document.querySelectorAll('#color-list .tr-color-row')].map((row) => {
      const r = row.getBoundingClientRect();
      const sw = row.querySelector('.tr-color-swatch').getBoundingClientRect();
      const hex = row.dataset.color;
      const rr = parseInt(hex.slice(1, 3), 16), bb = parseInt(hex.slice(5, 7), 16);
      return { hex, isRed: rr > bb + 40, cx: r.left + r.width / 2, cy: r.top + r.height / 2, sx: sw.left + sw.width / 2, sy: sw.top + sw.height / 2 };
    }))()`);
    const redsBefore = rowsBefore.filter((r) => r.isRed);
    assert.strictEqual(redsBefore.length, 3, `expected 3 reds before merge, got ${redsBefore.length}`);
    const src = redsBefore[0], dst = redsBefore[1];
    await touchEv('touchStart', [{ id: 0, x: src.sx, y: src.sy }]);
    await sleep(400); // hold first: HOLD_MS = 350 (TASK 1207 hold-then-drag rule, packages/ui/hold-drag.js)
    for (let i = 1; i <= 6; i++) {
      const f = i / 6;
      await touchEv('touchMove', [{ id: 0, x: src.sx + (dst.cx - src.sx) * f, y: src.sy + (dst.cy - src.sy) * f }]);
      await sleep(25);
    }
    await touchEv('touchEnd', []);
    await sleep(200);

    const rowsAfterMerge = await evalJs(`(() => [...document.querySelectorAll('#color-list .tr-color-row')].map((row) => ({
      hex: row.dataset.color, merged: row.dataset.merged === 'true', count: Number(row.dataset.count || 1),
    })))()`);
    assert.strictEqual(rowsAfterMerge.length, rowsBefore.length - 1, 'merging 2 reds reduced row count by 1');
    const mergedRow = rowsAfterMerge.find((r) => r.merged && r.count === 2);
    assert.ok(mergedRow && mergedRow.hex === dst.hex, `merged row keeps destination colour ${dst.hex}: ${JSON.stringify(rowsAfterMerge)}`);

    // 1e. Paint a mask stroke across the Original pane (Exclude brush draws solid white onto maskDataCanvas, changing the traced SVG)
    const svgBeforeMask = await evalJs(`document.querySelector('#svg-output svg').outerHTML`);
    await evalJs(`document.querySelector('.tr-mask-btn[data-tool="exclude"]').click()`);
    await sleep(60);
    const pane = await evalJs(`(() => { const r = document.querySelector('#original-pane .tr-pane-inner').getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; })()`);
    const yStroke = pane.t + pane.h * 0.72;
    const x1 = pane.l + pane.w * 0.25;
    const x2 = pane.l + pane.w * 0.75;
    await touchEv('touchStart', [{ id: 0, x: x1, y: yStroke }]);
    await sleep(25);
    for (let i = 1; i <= 5; i++) {
      await touchEv('touchMove', [{ id: 0, x: x1 + ((x2 - x1) * i) / 5, y: yStroke }]);
      await sleep(25);
    }
    await touchEv('touchEnd', []);
    // Wait for debounced re-trace after mask stroke
    await sleep(500);
    await waitFor(`!document.getElementById('trace-overlay').classList.contains('visible') && !!document.querySelector('#svg-output svg')`, 're-trace after mask stroke finished', 25000);
    await evalJs(`document.querySelector('.tr-mask-btn[data-tool="exclude"]').click()`); // turn off mask tool

    const svgAfterMask = await evalJs(`document.querySelector('#svg-output svg').outerHTML`);
    assert.notStrictEqual(svgAfterMask, svgBeforeMask, 'mask stroke visibly changed the traced SVG');

    // Verify NO Send to Design yet (0 shapes in Edit canvas)
    const editShapes = await evalJs(`document.querySelectorAll('#design-canvas .shape-elem, .sk-static-underlay [data-shape-id]').length`);
    assert.strictEqual(editShapes, 0, 'no drawing sent to Design before saving');

    // 1f. Save to Google Drive as "Photo 1206"
    await evalJs(`document.querySelector('.sk-sidebar-chevron').click()`);
    await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'phone drawer open for Save as', 5000);
    await evalJs(`document.querySelector('[data-action="save-as"]').click()`);
    await waitFor(`!!document.querySelector('.sk-fd[data-file-dialog="save"]')`, 'Save as dialog open', 5000);
    await evalJs(`document.querySelector('.sk-fd [data-fd-tab="drive"]').click()`);
    await waitFor(`!!document.querySelector('.sk-fd input.sk-tp-name-input') && document.querySelector('.sk-fd .sk-fd-name').offsetParent !== null`, 'Drive name input ready', 8000);
    await evalJs(`(() => { const inp = document.querySelector('.sk-fd input.sk-tp-name-input'); inp.value = 'Photo 1206'; inp.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await evalJs(`document.querySelector('.sk-fd [data-choice="ok"]').click()`);
    await waitFor(`!document.querySelector('.sk-fd')`, 'Save as dialog closed after Drive save', 15000);
    await sleep(300);

    // Verify Drive files: 1 design JSON (no photo bytes) + 2 separate attachment files (photo + mask)
    const designFiles = sharedDrive.byName('Photo 1206.sketch.json').filter((f) => !f.trashed);
    assert.strictEqual(designFiles.length, 1, 'Photo 1206.sketch.json written to Drive');
    const designJson = String(designFiles[0].content);
    assert.ok(!designJson.includes('data:image'), 'Drive .sketch.json contains NO base64 image data');
    const designObj = JSON.parse(designJson);
    assert.deepStrictEqual(designObj.document.hosts.trace.attachments, { photo: 'photo', mask: 'mask' }, 'hosts.trace records attachment names');
    const driveAtts = [...sharedDrive.files.values()].filter((f) => f.appProperties && f.appProperties.skKind === 'attachment' && f.appProperties.skDesign === designFiles[0].id && !f.trashed);
    assert.strictEqual(driveAtts.length, 2, 'photo and mask stored as 2 separate Drive attachment files');
    const photoDriveFile = driveAtts.find((f) => f.appProperties.skAttach === 'photo');
    const maskDriveFile = driveAtts.find((f) => f.appProperties.skAttach === 'mask');
    assert.strictEqual(photoDriveFile.size, photoByteSize, 'Drive photo attachment has exact original compressed byte size');
    assert.ok(maskDriveFile.size > 100, `Drive mask attachment PNG is non-empty (${maskDriveFile.size} bytes)`);

    // Scroll colour list cleanly into view and capture legible phone screenshot after save
    await scrollColorListIntoView();
    await sleep(120);
    await shot(cdp, 'phone-after-save.png');

    phase1 = {
      designId: designFiles[0].id,
      designJsonBytes: Buffer.byteLength(designJson, 'utf8'),
      photoBytes: photoDriveFile.size,
      maskBytes: maskDriveFile.size,
      svg: svgAfterMask,
      rows: await evalJs(`(() => [...document.querySelectorAll('#color-list .tr-color-row')].map((row) => ({
        hex: row.dataset.color, merged: row.dataset.merged === 'true', count: Number(row.dataset.count || 1),
      })))()`),
      putsAfterSave: countResumablePuts(sharedDrive),
    };

    // 1g. Save as > Local on this photo-bearing Trace design: shows the honest note, and saved file has NO photo bytes
    await evalJs(`document.querySelector('.sk-sidebar-chevron').click()`);
    await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'drawer open for Local save check', 5000);
    await evalJs(`document.querySelector('[data-action="save-as"]').click()`);
    await waitFor(`!!document.querySelector('.sk-fd[data-file-dialog="save"]')`, 'Save as dialog open for Local check', 5000);
    await evalJs(`document.querySelector('.sk-fd [data-fd-tab="local"]').click()`);
    await sleep(100);
    const localNote = await evalJs(`document.querySelector('.sk-fd [data-fd="local-note"]')?.textContent || null`);
    assert.strictEqual(localNote, LOCAL_NOTE, 'Save as > Local shows the exact honest photo note');
    await evalJs(`(() => { const inp = document.querySelector('.sk-fd input.sk-tp-name-input'); inp.value = 'Photo 1206 Local'; inp.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await evalJs(`document.querySelector('.sk-fd [data-choice="ok"]').click()`);
    await waitFor(`!document.querySelector('.sk-fd') && window.__capturedLocalFiles.length === 1`, 'Local file saved', 8000);
    const localSaved = await evalJs(`window.__capturedLocalFiles[0]`);
    assert.ok(!localSaved.text.includes('data:image'), 'Local .sketch.json has NO photo bytes');
    const localParsed = JSON.parse(localSaved.text);
    assert.strictEqual(localParsed.document.hosts.trace.params.colors, 6, 'Local file keeps trace colours setting');
    assert.strictEqual(localParsed.document.hosts.trace.colorMerges.length, 1, 'Local file keeps colour merges');
    phase1.localJsonBytes = Buffer.byteLength(localSaved.text, 'utf8');

    // 1h. Another host (SketchStudio) must NEVER show the local photo note
    await navigate(studioUrl, 12000);
    await waitFor(`!!document.querySelector('.sk-sidebar-chevron')`, 'SketchStudio phone ready', 12000);
    await sleep(300);
    await evalJs(`document.querySelector('.sk-sidebar-chevron').click()`);
    await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'SketchStudio drawer open', 5000);
    await evalJs(`document.querySelector('[data-action="save-as"]').click()`);
    await waitFor(`!!document.querySelector('.sk-fd[data-file-dialog="save"]')`, 'SketchStudio Save as open', 5000);
    await evalJs(`document.querySelector('.sk-fd [data-fd-tab="local"]').click()`);
    await sleep(100);
    const studioNote = await evalJs(`document.querySelector('.sk-fd [data-fd="local-note"]')?.textContent || null`);
    assert.strictEqual(studioNote, null, 'SketchStudio Save as > Local never shows the Trace photo note');

    console.log(`PASS Phase 1 (phone): Drive saved json=${phase1.designJsonBytes}B photo=${phase1.photoBytes}B mask=${phase1.maskBytes}B; Local json=${phase1.localJsonBytes}B (no photo)`);
  } finally {
    await cdp.close();
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// PHASE 2: PC (FRESH BROWSER PROFILE, 1280x800, SAME FAKE DRIVE)
// ═══════════════════════════════════════════════════════════════════════════════
{
  const cdp = await launchBrowser({ tag: '1206-pc', width: 1280, height: 800 });
  if (!cdp) { console.log('skipped: no headless Chrome/Edge binary installed'); process.exit(0); }
  const { port, send, evalJs, waitFor, navigate } = cdp;
  const traceUrl = `http://127.0.0.1:${port}/apps/trace/index.html`;

  try {
    await installFakeDriveSession(cdp, { drive: sharedDrive, signedIn: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

    await navigate(traceUrl, 12000);
    await waitFor(`!!document.querySelector('.sk-sidebar-btn') && !!document.getElementById('colors-slider')`, 'Trace PC ready', 12000);
    await sleep(400);
    assert.notStrictEqual(await evalJs(`document.getElementById('original-empty').style.display`), 'none', 'fresh PC profile starts with no photo');

    const putsBeforeOpen = countResumablePuts(sharedDrive);

    // Open "Photo 1206" from Projects modal
    await evalJs(`document.querySelector('.sk-sidebar-btn').click()`);
    await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'PC drawer open', 5000);
    await evalJs(`document.querySelector('[data-action="projects"]').click()`);
    await waitFor(`!!document.querySelector('.sk-pm')`, 'Projects modal open', 8000);
    // Ensure Google Drive tab is active and tile "Photo 1206" is listed
    await evalJs(`document.querySelector('.sk-pm [data-fd-tab="drive"]')?.click()`);
    await waitFor(
      `[...document.querySelectorAll('.sk-pm-tile [data-name]')].some((e) => e.textContent.trim() === 'Photo 1206')`,
      'Photo 1206 listed in Projects',
      10000
    );
    await evalJs(`[...document.querySelectorAll('.sk-pm-tile')].find((t) => t.querySelector('[data-name]').textContent.trim() === 'Photo 1206').click()`);
    await waitFor(`!document.querySelector('.sk-pm')`, 'Projects modal closed', 10000);

    // Wait for photo + mask to download, decode, and finish re-tracing
    await waitFor(
      `document.getElementById('original-canvas').width === ${IMG_W} && document.getElementById('original-canvas').height === ${IMG_H} && !!document.querySelector('#svg-output svg') && !document.getElementById('trace-overlay').classList.contains('visible') && document.querySelectorAll('#color-list .tr-color-row').length === ${phase1.rows.length}`,
      'PC restored photo, mask, colours, and traced SVG',
      25000
    );
    await sleep(300);

    // Assert Trace tab is active (no drawing yet), photo pixel size matches, original-empty is hidden
    assert.strictEqual(await evalJs(`document.getElementById('tab-trace').hidden`), false, 'PC stays on Trace tab');
    assert.strictEqual(await evalJs(`document.getElementById('original-empty').style.display`), 'none', 'Original empty overlay hidden');
    assert.strictEqual(await evalJs(`document.getElementById('colors-slider').value`), '6', 'Colours slider restored to 6');
    assert.strictEqual(await evalJs(`document.querySelector('.color-mode-btn.active')?.dataset.mode`), 'color', 'Color mode restored');

    const pcRows = await evalJs(`(() => [...document.querySelectorAll('#color-list .tr-color-row')].map((row) => ({
      hex: row.dataset.color, merged: row.dataset.merged === 'true', count: Number(row.dataset.count || 1),
    })))()`);
    assert.deepStrictEqual(pcRows, phase1.rows, `PC colour list and merge match Phase 1: ${JSON.stringify(pcRows)} vs ${JSON.stringify(phase1.rows)}`);

    const pcSvg = await evalJs(`document.querySelector('#svg-output svg').outerHTML`);
    assert.strictEqual(pcSvg, phase1.svg, 'PC traced SVG (including mask effect and colour merge) equals Phase 1 SVG');

    // Wait past one poll interval (1.6s) and verify opening/autosave did ZERO attachment re-uploads
    await sleep(1700);
    assert.strictEqual(countResumablePuts(sharedDrive), putsBeforeOpen, 'opening and polling on PC triggers ZERO attachment re-uploads');

    // Scroll sidebar so colours slider & colour list are clearly visible alongside both previews
    await evalJs(`(() => {
      const sb = document.querySelector('.tr-sidebar');
      const sec = document.getElementById('color-list-section');
      if (sb && sec) sb.scrollTop = Math.max(0, sec.offsetTop - 90);
    })()`);
    await sleep(100);
    await shot(cdp, 'pc-after-open.png');

    // Send to Design works on PC after restoring from Drive
    assert.strictEqual(await evalJs(`document.getElementById('btn-send-to-edit').disabled`), false, 'Send to Design is enabled');
    await evalJs(`document.getElementById('btn-send-to-edit').click()`);
    await waitFor(
      `!document.getElementById('tab-edit').hidden && new Set([...document.querySelectorAll('#design-canvas .shape-elem[data-shape-id], .sk-static-underlay [data-shape-id]')].map((e) => e.dataset.shapeId)).size > 0`,
      'Send to Design imported traced shapes into Edit canvas',
      15000
    );
    const shapeCount = await evalJs(`new Set([...document.querySelectorAll('#design-canvas .shape-elem[data-shape-id], .sk-static-underlay [data-shape-id]')].map((e) => e.dataset.shapeId)).size`);
    console.log(`PASS Phase 2 (PC): restored ${IMG_W}x${IMG_H} photo + mask + 6 colours + merge, identical SVG, 0 re-uploads, Send to Design -> ${shapeCount} shapes`);
  } finally {
    await cdp.close();
  }
}

console.log('trace-photo-1206-live: ALL PASSED');
