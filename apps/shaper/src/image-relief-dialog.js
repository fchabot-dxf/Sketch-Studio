// apps/shaper/src/image-relief-dialog.js — Modal dialog for Image -> Depth Anything V2 heightmap -> 3D Relief on canvas.
import { processDepthGrid, heightmapToMesh, gridSideForWidth, DEFAULT_PX_PER_MM } from './image-relief.js';
import SettingsManager from '#core/settings-manager.js';
import { basePer } from '#core/units.js';

let worker = null;
let jobSeq = 0;

function getWorker() {
  if (!worker) worker = new Worker(new URL('./depth-worker.js', import.meta.url), { type: 'module' });
  return worker;
}

function injectStyles() {
  if (document.getElementById('sk-img-relief-style')) return;
  const s = document.createElement('style');
  s.id = 'sk-img-relief-style';
  s.textContent = `
    .sk-ir-backdrop { position: fixed; inset: 0; z-index: 9500; background: rgba(7,10,18,0.72); display: flex; align-items: center; justify-content: center; padding: 14px; }
    .sk-ir-dlg { width: min(440px, 100%); max-height: 92dvh; overflow-y: auto; background: var(--sk-prep-card-bg, #151924); color: var(--sk-prep-chip-text, #e2e8f0); border-radius: 14px; padding: 16px; box-shadow: 0 12px 36px rgba(0,0,0,0.55); font: 14px 'IBM Plex Sans', system-ui, sans-serif; display: flex; flex-direction: column; gap: 12px; }
    .sk-ir-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 15px; font-weight: 600; }
    .sk-ir-badge { font-size: 11px; font-weight: 500; padding: 2px 7px; border-radius: 99px; background: rgba(255,255,255,0.08); color: var(--sk-prep-unit, #94a3b8); margin-left: auto; white-space: nowrap; }
    .sk-ir-close { all: unset; width: 36px; height: 36px; display: flex; align-items: center; justify-content: center; border-radius: 8px; cursor: pointer; font-size: 18px; color: var(--sk-prep-unit, #94a3b8); }
    .sk-ir-close:hover { background: rgba(255,255,255,0.08); }
    .sk-ir-preview-wrap { position: relative; width: 100%; min-height: 180px; max-height: 260px; background: repeating-conic-gradient(#1f2636 0% 25%, #181d2a 0% 50%) 0 0 / 16px 16px; border-radius: 10px; display: flex; align-items: center; justify-content: center; overflow: hidden; }
    .sk-ir-canvas { max-width: 100%; max-height: 260px; object-fit: contain; display: block; }
    .sk-ir-status { padding: 16px; text-align: center; color: #cbd5e1; font-size: 13px; display: flex; flex-direction: column; gap: 8px; width: 100%; align-items: center; }
    .sk-ir-bar { width: 80%; height: 6px; border-radius: 99px; background: rgba(255,255,255,0.12); overflow: hidden; }
    .sk-ir-bar-fill { height: 100%; width: 0%; background: var(--sk-prep-focus, #3b82f6); transition: width 150ms ease; }
    .sk-ir-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .sk-ir-field { display: flex; flex-direction: column; gap: 4px; }
    .sk-ir-field.full { grid-column: 1 / -1; }
    .sk-ir-lbl { display: flex; justify-content: space-between; font-size: 12px; color: var(--sk-prep-unit, #94a3b8); }
    .sk-ir-input { width: 100%; box-sizing: border-box; height: 38px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.12); background: var(--sk-prep-field-bg, #1e2433); color: inherit; padding: 0 10px; font-size: 14px; }
    .sk-ir-range { width: 100%; accent-color: var(--sk-prep-focus, #3b82f6); height: 28px; }
    .sk-ir-check { display: flex; align-items: center; gap: 8px; min-height: 36px; cursor: pointer; font-size: 13px; }
    .sk-ir-actions { display: flex; gap: 8px; margin-top: 4px; }
    .sk-ir-actions button { all: unset; flex: 1 1 0; height: 42px; display: flex; align-items: center; justify-content: center; border-radius: 8px; font-weight: 600; cursor: pointer; background: var(--sk-prep-field-bg, #1e2433); }
    .sk-ir-actions .sk-ir-ok { background: var(--sk-prep-focus, #3b82f6); color: #fff; }
    .sk-ir-actions .sk-ir-ok[aria-disabled="true"] { opacity: 0.45; pointer-events: none; }
  `;
  document.head.appendChild(s);
}

/**
 * Pick an image file, analyze depth with Depth Anything V2 in a Web Worker,
 * preview + tune cutoff/smoothing/depth, and call `onInsert({ tris, name, format: 'img' })`.
 */
export async function pickAndImportImage({ onInsert, onError = () => {} }) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  const file = await new Promise((resolve) => {
    input.addEventListener('change', () => resolve(input.files && input.files[0] ? input.files[0] : null), { once: true });
    input.addEventListener('cancel', () => resolve(null), { once: true });
    input.click();
  });
  if (!file) return null;

  injectStyles();
  const unit = SettingsManager.get('DOC_UNIT') === 'in' ? 'in' : 'mm';
  const ul = unit, per = basePer(unit);
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  const maxPxPerMm = isMobile ? 4.5 : 5.0;
  const maxCap = isMobile ? 320 : 500;
  const backdrop = document.createElement('div');
  backdrop.className = 'sk-ir-backdrop';
  backdrop.innerHTML = `
    <div class="sk-ir-dlg" role="dialog" aria-modal="true" aria-label="Image to Relief">
      <div class="sk-ir-head">
        <span>Image to Relief</span>
        <span class="sk-ir-badge">Detecting device…</span>
        <button type="button" class="sk-ir-close" aria-label="Close">&times;</button>
      </div>
      <div class="sk-ir-preview-wrap">
        <div class="sk-ir-status">
          <div class="sk-ir-msg">Loading depth model…</div>
          <div class="sk-ir-bar"><div class="sk-ir-bar-fill"></div></div>
        </div>
        <canvas class="sk-ir-canvas" hidden></canvas>
      </div>
      <div class="sk-ir-grid">
        <label class="sk-ir-field">
          <span class="sk-ir-lbl"><span>Width (${ul})</span></span>
          <input type="number" step="any" min="1" class="sk-ir-input sk-ir-width" value="${Number((120 / per).toFixed(2))}">
        </label>
        <label class="sk-ir-field">
          <span class="sk-ir-lbl"><span>Depth Z (${ul})</span></span>
          <input type="number" step="any" min="0.5" class="sk-ir-input sk-ir-depth" value="${Number((12 / per).toFixed(2))}">
        </label>
        <label class="sk-ir-field full">
          <span class="sk-ir-lbl"><span>Resolution (px/mm)</span><span class="sk-ir-res-val">${DEFAULT_PX_PER_MM.toFixed(1)} px/mm</span></span>
          <input type="range" min="1.5" max="${maxPxPerMm}" step="0.5" value="${DEFAULT_PX_PER_MM}" class="sk-ir-range sk-ir-res">
        </label>
        <label class="sk-ir-field full">
          <span class="sk-ir-lbl"><span>Background cutoff</span><span class="sk-ir-cut-val">15%</span></span>
          <input type="range" min="0" max="85" value="15" class="sk-ir-range sk-ir-cut">
        </label>
        <label class="sk-ir-field full">
          <span class="sk-ir-lbl"><span>Smoothing</span><span class="sk-ir-sm-val">1</span></span>
          <input type="range" min="0" max="4" value="1" class="sk-ir-range sk-ir-sm">
        </label>
        <label class="sk-ir-check">
          <input type="checkbox" class="sk-ir-inv"><span>Invert depth</span>
        </label>
      </div>
      <div class="sk-ir-actions">
        <button type="button" class="sk-ir-cancel">Cancel</button>
        <button type="button" class="sk-ir-ok" aria-disabled="true">Add to Canvas</button>
      </div>
    </div>
  `;
  document.body.appendChild(backdrop);

  const q = (s) => backdrop.querySelector(s);
  const badgeEl = q('.sk-ir-badge');
  const statusEl = q('.sk-ir-status'), msgEl = q('.sk-ir-msg'), barEl = q('.sk-ir-bar-fill');
  const canvasEl = q('.sk-ir-canvas'), okBtn = q('.sk-ir-ok');
  const widthIn = q('.sk-ir-width'), depthIn = q('.sk-ir-depth'), resIn = q('.sk-ir-res');
  const cutIn = q('.sk-ir-cut'), smIn = q('.sk-ir-sm'), invIn = q('.sk-ir-inv');
  const cutVal = q('.sk-ir-cut-val'), smVal = q('.sk-ir-sm-val'), resVal = q('.sk-ir-res-val');

  let raw = null, srcW = 0, srcH = 0, closed = false;
  const close = () => { if (!closed) { closed = true; backdrop.remove(); } };

  const updateResLabel = () => {
    const pxMm = Number(resIn.value) || DEFAULT_PX_PER_MM;
    if (raw) {
      const wMm = Math.max(1, (Number(widthIn.value) || 0) * per || 120);
      const side = gridSideForWidth(wMm, srcW, srcH, pxMm, maxCap);
      const scale = Math.min(1, side / Math.max(srcW, srcH));
      resVal.textContent = `${pxMm.toFixed(1)} px/mm · ${Math.round(srcW * scale)}×${Math.round(srcH * scale)}`;
    } else {
      resVal.textContent = `${pxMm.toFixed(1)} px/mm`;
    }
  };

  const renderPreview = () => {
    updateResLabel();
    if (!raw) return;
    const cutoff = Number(cutIn.value) / 100;
    const smooth = Number(smIn.value);
    const invert = invIn.checked;
    cutVal.textContent = `${cutIn.value}%`;
    smVal.textContent = `${smooth}`;
    const { W, H, data } = processDepthGrid(raw, srcW, srcH, { cutoff, smooth, invert, maxSide: 220 });
    canvasEl.width = W;
    canvasEl.height = H;
    const ctx = canvasEl.getContext('2d');
    const img = ctx.createImageData(W, H);
    for (let i = 0; i < data.length; i++) {
      const v = data[i];
      const p = i * 4;
      if (v <= 0) {
        img.data[p] = 0; img.data[p + 1] = 0; img.data[p + 2] = 0; img.data[p + 3] = 0;
      } else {
        const g = Math.round(35 + v * 220);
        img.data[p] = g; img.data[p + 1] = g; img.data[p + 2] = g; img.data[p + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  };

  for (const el of [cutIn, smIn, invIn, resIn, widthIn]) el.addEventListener('input', renderPreview);

  return new Promise((resolve) => {
    const cancel = () => { close(); resolve(null); };
    q('.sk-ir-close').addEventListener('click', cancel);
    q('.sk-ir-cancel').addEventListener('click', cancel);
    okBtn.addEventListener('click', () => {
      if (!raw || okBtn.getAttribute('aria-disabled') === 'true') return;
      const widthMm = Math.max(1, (Number(widthIn.value) || 0) * per || 120);
      const depthMm = Math.max(0.5, (Number(depthIn.value) || 0) * per || 12);
      const pxPerMm = Number(resIn.value) || DEFAULT_PX_PER_MM;
      const { tris } = heightmapToMesh(raw, srcW, srcH, {
        widthMm,
        depthMm,
        cutoff: Number(cutIn.value) / 100,
        smooth: Number(smIn.value),
        invert: invIn.checked,
        maxSide: gridSideForWidth(widthMm, srcW, srcH, pxPerMm, maxCap),
      });
      const base = String(file.name || 'image').replace(/\.[^.]+$/, '') + '.stl';
      close();
      resolve(onInsert(tris, base));
    });

    (async () => {
      try {
        const bitmap = await createImageBitmap(file);
        const w = getWorker();
        const id = ++jobSeq;
        const onMsg = (ev) => {
          const m = ev.data || {};
          if (m.id !== id) return;
          if (closed) { w.removeEventListener('message', onMsg); return; }
          if (m.deviceLabel && m.backend && m.modelLabel) {
            badgeEl.textContent = `${m.deviceLabel} · ${m.backend.toUpperCase()} · ${m.modelLabel}`;
          }
          if (m.type === 'progress') {
            if (m.phase === 'download' && Number.isFinite(m.progress)) {
              msgEl.textContent = `Loading ${m.modelLabel || ''} model (${m.backend || 'ai'})… ${m.progress}%`;
              barEl.style.width = `${m.progress}%`;
            } else if (m.phase === 'infer') {
              msgEl.textContent = `Analyzing image (${m.backend || 'ai'})…`;
              barEl.style.width = '100%';
            }
          } else if (m.type === 'done') {
            w.removeEventListener('message', onMsg);
            raw = m.data; srcW = m.W; srcH = m.H;
            statusEl.hidden = true;
            canvasEl.hidden = false;
            okBtn.removeAttribute('aria-disabled');
            renderPreview();
          } else if (m.type === 'error') {
            w.removeEventListener('message', onMsg);
            msgEl.textContent = `Depth analysis failed: ${m.message}`;
            onError(m.message);
          }
        };
        w.addEventListener('message', onMsg);
        w.postMessage({ id, bitmap }, [bitmap]);
      } catch (err) {
        msgEl.textContent = `Failed to read image: ${(err && err.message) || err}`;
        onError(err);
      }
    })();
  });
}
