// tests/trace-stack-1197-live.test.js — TASK 1197 + 1197b:
//  - TASK 1197: Trace's ORIGINAL / TRACED preview panes stack vertically (ORIGINAL on top, each the full
//    preview-column width) when the preview area is taller than wide, and stay side by side otherwise.
//    Pinch zoom and the mask brush must still work (and hit the right image pixel) stacked.
//  - TASK 1197b: On an upright phone (390x844, HEADER_NARROW_QUERY <= 640px), the preview area moves above
//    the sidebar at full viewport width, and the sidebar scrolls independently below so every control
//    (down to #btn-send-to-edit) is reachable. Phone landscape (844x390) and desktop (1280x800) stay
//    side-by-side with the 260px left sidebar.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { resetBufferLive } from './helpers/reset-buffer.js';

const IMG_W = 800;
const IMG_H = 600;

await (async () => {
  const cdp = await launchBrowser({ tag: '1197-stack', width: 1280, height: 800 });
  if (!cdp) { console.log('skipped: no headless Chrome/Edge binary installed'); return; }
  const { port, send, evalJs, waitFor, navigate } = cdp;
  const traceUrl = `http://127.0.0.1:${port}/apps/trace/index.html`;

  const touchEv = (type, pts) =>
    send('Input.dispatchTouchEvent', {
      type,
      touchPoints: pts.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y), id: p.id, radiusX: 2, radiusY: 2, force: 1 })),
    });

  const uploadTestPhoto = async () => {
    await evalJs(`(async () => {
      const w = ${IMG_W}, h = ${IMG_H};
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      // White background with subtle light-gray reference grid (lum > 128 so B&W threshold ignores it,
      // while giving crisp visual detail when zoomed in screenshots).
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#dcdcdc';
      ctx.lineWidth = 2;
      for (let gx = 0; gx <= w; gx += 50) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, h); ctx.stroke(); }
      for (let gy = 0; gy <= h; gy += 50) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke(); }
      // Black landmarks in corners/quadrants; keep image center (400, 300) and (200, 150) white for brush accuracy checks.
      ctx.fillStyle = '#000000';
      // Top-left ring (outer r=70, inner r=35) centered at (140, 120)
      ctx.beginPath(); ctx.arc(140, 120, 70, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(140, 120, 35, 0, Math.PI * 2); ctx.fill();
      // Top-right rectangle
      ctx.fillStyle = '#000000';
      ctx.fillRect(580, 70, 150, 110);
      // Bottom-left triangle
      ctx.beginPath(); ctx.moveTo(150, 390); ctx.lineTo(260, 530); ctx.lineTo(60, 530); ctx.closePath(); ctx.fill();
      // Bottom-right star/diamond
      ctx.beginPath(); ctx.moveTo(640, 370); ctx.lineTo(720, 460); ctx.lineTo(640, 550); ctx.lineTo(560, 460); ctx.closePath(); ctx.fill();

      const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
      const dt = new DataTransfer();
      dt.items.add(new File([blob], 'panzoom-test.png', { type: 'image/png' }));
      const inp = document.getElementById('file-input');
      inp.files = dt.files;
      inp.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await waitFor(
      `document.getElementById('original-canvas').width === ${IMG_W} && !!document.querySelector('#svg-output svg') && !document.getElementById('trace-overlay').classList.contains('visible')`,
      'test photo loaded and traced',
      20000
    );
  };

  const readTransforms = () =>
    evalJs(`(() => {
      const parse = (id) => {
        const t = getComputedStyle(document.getElementById(id)).transform;
        if (!t || t === 'none') return { scale: 1, tx: 0, ty: 0 };
        const m = new DOMMatrixReadOnly(t);
        return { scale: m.a, tx: m.e, ty: m.f };
      };
      const paneRect = (id) => {
        const r = document.querySelector('#' + id + ' .tr-pane-inner').getBoundingClientRect();
        return { left: r.left, top: r.top, width: r.width, height: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
      };
      return { orig: parse('original-viewport'), svg: parse('svg-output'), origPane: paneRect('original-pane'), svgPane: paneRect('svg-pane') };
    })()`);

  const screenToExpectedImagePx = (pane, tr, clientX, clientY) => {
    const fitScale = Math.min(pane.width / IMG_W, pane.height / IMG_H);
    const offX = (pane.width - IMG_W * fitScale) / 2;
    const offY = (pane.height - IMG_H * fitScale) / 2;
    const vx = (clientX - pane.left - tr.tx) / tr.scale;
    const vy = (clientY - pane.top - tr.ty) / tr.scale;
    return { x: (vx - offX) / fitScale, y: (vy - offY) / fitScale };
  };

  const overlayAlphaAt = (x, y) =>
    evalJs(`document.getElementById('threshold-overlay').getContext('2d').getImageData(${Math.round(x)}, ${Math.round(y)}, 1, 1).data[3]`);

  const layout = () =>
    evalJs(`(() => {
      const r = (sel) => { const b = document.querySelector(sel).getBoundingClientRect(); return { l: b.left, t: b.top, w: b.width, h: b.height, r: b.right, b: b.bottom }; };
      const sbStyle = getComputedStyle(document.querySelector('.tr-sidebar'));
      return {
        vp: { w: window.innerWidth, h: window.innerHeight },
        prev: r('.tr-preview'),
        side: r('.tr-sidebar'),
        sideBorder: { right: parseFloat(sbStyle.borderRightWidth), top: parseFloat(sbStyle.borderTopWidth) },
        o: r('#original-pane'),
        s: r('#svg-pane'),
      };
    })()`);

  const shot = async (name) => {
    if (!process.env.EVIDENCE_DIR) return;
    fs.mkdirSync(process.env.EVIDENCE_DIR, { recursive: true });
    const res = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(process.env.EVIDENCE_DIR, name), Buffer.from(res.data, 'base64'));
  };

  const phone = async (width, height, landscape) => {
    await resetBufferLive(cdp);
    await send('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: 2, mobile: true,
      screenOrientation: landscape ? { type: 'landscapePrimary', angle: 90 } : { type: 'portraitPrimary', angle: 0 },
    });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await navigate(traceUrl, 12000);
    await waitFor(`!!document.getElementById('file-input') && !!document.getElementById('original-viewport')`, 'Trace ready', 12000);
    await uploadTestPhoto();
  };

  try {
    // ── Phone portrait (390x844, touch): previews full width on top, scrollable sidebar below ──
    await phone(390, 844, false);
    const L = await layout();
    await shot(process.env.SHOT_NAME || 'portrait-390x844-top.png');
    // TASK 1197b: preview full width on top, sidebar full width below with top border and no right border
    assert.ok(Math.abs(L.prev.w - L.vp.w) <= 2, `portrait: preview width = viewport width ±2px: ${JSON.stringify(L)}`);
    assert.ok(L.side.t >= L.prev.b - 0.5, `portrait: sidebar top >= preview bottom: ${JSON.stringify(L)}`);
    assert.ok(Math.abs(L.side.w - L.vp.w) <= 2, `portrait: sidebar full width: ${JSON.stringify(L)}`);
    assert.strictEqual(L.sideBorder.right, 0, `portrait: sidebar has no right border: ${JSON.stringify(L.sideBorder)}`);
    assert.ok(L.sideBorder.top >= 1, `portrait: sidebar has a top border: ${JSON.stringify(L.sideBorder)}`);
    // TASK 1197: ORIGINAL stacked over TRACED inside .tr-preview
    assert.ok(L.o.b <= L.s.t + 1.5, `portrait: ORIGINAL above TRACED: ${JSON.stringify(L)}`);
    assert.ok(Math.abs(L.o.w - L.prev.w) < 1.5 && Math.abs(L.s.w - L.prev.w) < 1.5, `portrait: each pane full preview-column width: ${JSON.stringify(L)}`);
    assert.ok(Math.abs(L.o.h - L.s.h) < 1.5 && Math.abs(L.o.h - (L.prev.h - 1) / 2) < 1.5, `portrait: each pane half the column height: ${JSON.stringify(L)}`);
    assert.ok(Math.abs(L.o.l - L.s.l) < 1, 'portrait: panes share the same left edge');
    const lab = await evalJs(`(() => {
      const p = (id) => document.querySelector('#' + id).getBoundingClientRect();
      const l = (id) => document.querySelector('#' + id + ' .tr-pane-label').getBoundingClientRect();
      return { oDx: l('original-pane').left - p('original-pane').left, oDy: l('original-pane').top - p('original-pane').top,
               sDx: l('svg-pane').left - p('svg-pane').left, sDy: l('svg-pane').top - p('svg-pane').top };
    })()`);
    assert.ok(lab.oDx < 14 && lab.oDy < 14 && lab.sDx < 14 && lab.sDy < 14, 'portrait: labels stay at each pane top-left: ' + JSON.stringify(lab));
    console.log(`PASS portrait stacked: preview ${L.prev.w.toFixed(0)}x${L.prev.h.toFixed(0)} above sidebar ${L.side.w.toFixed(0)}x${L.side.h.toFixed(0)}; ORIGINAL ${L.o.w.toFixed(0)}x${L.o.h.toFixed(0)} over TRACED ${L.s.w.toFixed(0)}x${L.s.h.toFixed(0)}`);

    // TASK 1197b: scrolling the sidebar brings its last control (#btn-send-to-edit) fully into view and uncovered
    const scrolled = await evalJs(`(() => {
      const sb = document.querySelector('.tr-sidebar');
      const btn = document.getElementById('btn-send-to-edit');
      const footer = document.querySelector('.sk-footer');
      sb.scrollTop = sb.scrollHeight;
      const sr = sb.getBoundingClientRect();
      const br = btn.getBoundingClientRect();
      const fr = footer ? footer.getBoundingClientRect() : { top: window.innerHeight };
      const hit = document.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2);
      return {
        scrollTop: sb.scrollTop,
        scrollHeight: sb.scrollHeight,
        clientHeight: sb.clientHeight,
        sr: { t: sr.top, b: sr.bottom },
        br: { t: br.top, b: br.bottom, w: br.width, h: br.height },
        footerTop: fr.top,
        hitSelf: hit === btn || btn.contains(hit),
        hitTag: hit ? hit.tagName + (hit.id ? '#' + hit.id : '') : null,
      };
    })()`);
    await sleep(60);
    await shot('portrait-390x844-bottom.png');
    assert.ok(scrolled.scrollTop > 0 && scrolled.scrollHeight > scrolled.clientHeight, `portrait: sidebar scrolls independently: ${JSON.stringify(scrolled)}`);
    assert.ok(scrolled.br.t >= scrolled.sr.t - 1 && scrolled.br.b <= scrolled.sr.b + 1, `portrait: last control (#btn-send-to-edit) inside sidebar viewport: ${JSON.stringify(scrolled)}`);
    assert.ok(scrolled.br.b <= scrolled.footerTop + 1, `portrait: last control clears footer: ${JSON.stringify(scrolled)}`);
    assert.ok(scrolled.hitSelf, `portrait: last control is uncovered and tappable (hit=${scrolled.hitTag}): ${JSON.stringify(scrolled)}`);
    console.log(`PASS portrait sidebar scroll: scrollTop=${scrolled.scrollTop}, #btn-send-to-edit bottom=${scrolled.br.b.toFixed(0)} <= footer top=${scrolled.footerTop.toFixed(0)}`);
    await evalJs(`document.querySelector('.tr-sidebar').scrollTop = 0`);
    await sleep(40);

    // Pinch in the stacked Original pane zooms both panes in step
    const t0 = await readTransforms();
    const mx = t0.origPane.cx, my = t0.origPane.cy;
    await touchEv('touchStart', [{ id: 0, x: mx - 12, y: my }, { id: 1, x: mx + 12, y: my }]);
    for (let i = 1; i <= 5; i++) {
      const half = 12 + i * 14;
      await touchEv('touchMove', [{ id: 0, x: mx - half, y: my }, { id: 1, x: mx + half, y: my }]);
      await sleep(25);
    }
    await touchEv('touchEnd', []);
    await sleep(120);
    const tp = await readTransforms();
    assert.ok(tp.orig.scale > 2, `portrait pinch zoomed Original: ${tp.orig.scale}`);
    assert.ok(Math.abs(tp.orig.scale - tp.svg.scale) < 0.01, `portrait: both panes same zoom: ${tp.orig.scale} vs ${tp.svg.scale}`);
    assert.ok(Math.abs(tp.orig.tx - tp.svg.tx) < 1.5 && Math.abs(tp.orig.ty - tp.svg.ty) < 1.5, 'portrait: both panes aligned after pinch');
    console.log(`PASS portrait pinch: both panes ${tp.orig.scale.toFixed(2)}x in step`);

    // Brush at zoom lands on the expected image pixel
    let px = tp.origPane.cx + 20, py = tp.origPane.cy + 15;
    let target = screenToExpectedImagePx(tp.origPane, tp.orig, px, py);
    if (await overlayAlphaAt(target.x, target.y) !== 0) {
      px = tp.origPane.cx - 20; py = tp.origPane.cy - 15;
      target = screenToExpectedImagePx(tp.origPane, tp.orig, px, py);
    }
    assert.strictEqual(await overlayAlphaAt(target.x, target.y), 0, 'target pixel starts unpainted');
    await evalJs(`document.querySelector('.tr-mask-btn[data-tool="include"]').click()`);
    await sleep(60);
    await touchEv('touchStart', [{ id: 0, x: px - 8, y: py }]);
    await sleep(25);
    await touchEv('touchMove', [{ id: 0, x: px, y: py }]);
    await sleep(25);
    await touchEv('touchMove', [{ id: 0, x: px + 8, y: py }]);
    await sleep(25);
    await touchEv('touchEnd', []);
    await waitFor(
      `document.getElementById('threshold-overlay').getContext('2d').getImageData(${Math.round(target.x)}, ${Math.round(target.y)}, 1, 1).data[3] > 0`,
      'portrait brush stroke painted at expected image pixel', 5000);
    console.log(`PASS portrait zoomed brush painted image pixel (${target.x.toFixed(1)}, ${target.y.toFixed(1)})`);
    await evalJs(`document.querySelector('.tr-mask-btn[data-tool="include"]').click()`);

    // ── Phone landscape (844x390, touch): sidebar left, previews side by side ─
    await phone(844, 390, true);
    const Ll = await layout();
    assert.ok(Math.abs(Ll.side.w - 260) <= 1.5 && Ll.side.l <= 1 && Ll.side.r <= Ll.prev.l + 1.5, `landscape: 260px sidebar on the left: ${JSON.stringify(Ll)}`);
    assert.ok(Ll.o.r <= Ll.s.l + 1.5, `landscape: ORIGINAL left of TRACED: ${JSON.stringify(Ll)}`);
    assert.ok(Math.abs(Ll.o.t - Ll.s.t) < 1 && Math.abs(Ll.o.h - Ll.prev.h) < 1.5, 'landscape: panes share the full height');
    console.log(`PASS phone landscape: sidebar ${Ll.side.w.toFixed(0)}px left, ORIGINAL/TRACED side by side`);

    // ── Desktop (1280x800): sidebar 260px left, previews side by side ──────
    await resetBufferLive(cdp);
    await send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await navigate(traceUrl, 12000);
    await waitFor(`!!document.getElementById('file-input') && !!document.getElementById('original-viewport')`, 'Trace desktop ready', 12000);
    await uploadTestPhoto();
    const Ld = await layout();
    await shot('desktop-1280x800.png');
    assert.ok(Math.abs(Ld.side.w - 260) <= 1.5 && Ld.side.l <= 1 && Ld.side.r <= Ld.prev.l + 1.5, `desktop: 260px sidebar on the left: ${JSON.stringify(Ld)}`);
    assert.ok(Ld.sideBorder.right >= 1, `desktop: sidebar keeps right border: ${JSON.stringify(Ld.sideBorder)}`);
    assert.ok(Ld.o.r <= Ld.s.l + 1.5, `desktop: ORIGINAL left of TRACED: ${JSON.stringify(Ld)}`);
    assert.ok(Math.abs(Ld.o.t - Ld.s.t) < 1 && Math.abs(Ld.o.h - Ld.prev.h) < 1.5, 'desktop: panes share the full height');
    console.log(`PASS desktop: sidebar ${Ld.side.w.toFixed(0)}px left, ORIGINAL/TRACED side by side`);
  } finally {
    await cdp.close();
  }
})();
