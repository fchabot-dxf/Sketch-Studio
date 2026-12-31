/**
 * app.js — Image Trace app entry point (SketchStudio monorepo)
 *
 * Tabs: Trace → Edit → Export
 * Trace tab: upload, param controls, scale, preview
 * Edit tab:  shared #core sketch canvas (mounted at boot, bound to the project store), tool ribbon, trim/break
 * Export tab: SVG (Shaper Origin) + DXF (Fusion 360)
 */

import { mountAppChrome }                  from '#ui/app-chrome.js';
import { TRACE_STAGES }                    from './stages.js'; // TASK 707: Trace's stage list (the common step names + Trace's own), declared once
import { SIDEBAR_ICONS }                   from '#ui/app-sidebar.js';
import { getGoogleAccount }                from '#ui/cloud/google-account.js'; // TASK 488: the shared account row
getGoogleAccount().init();
import { applyAppIdentity }                from '#ui/app-registry.js'; // TASK 473: tab title + favicon from the registry
applyAppIdentity('trace');
import { createHistoryRouter } from '#ui/history-control.js'; // TASK 618
import { createStylePanel } from '#ui/style-panel.js';
import { mountAppFooter } from '#ui/app-footer.js'; // TASK 618: Undo / Redo, Recenter in the footer
import { sketchHistory } from '#ui/input-manager.js';
import { createDiagnosticLog }            from '#ui/diagnostic-log.js'; // DIAG-OVERLAY: mobile-usable log + Copy Report
import { initUpload, decodeImageBlob }     from './upload.js';
import { initControls, DEFAULT_PARAMS }    from './controls.js';
import { initColorList }                   from './color-list.js';
import { buildColorGroups, mergeManyInto, separateGroup, reconcileMerges, normalizeMerges, recolorSvg } from '#core/trace/index.js';
import { createTraceSidecar, PHOTO_ATTACHMENT, MASK_ATTACHMENT } from './trace-sidecar.js'; // TASK 1201b / 1206: one revision-tracked store for imageName / params / colorMerges / attachments
import { initScale }                      from './scale.js';
import { initPreview }                    from './preview.js';
import { trace }                          from './tracer.js';
import { downloadSVG, downloadDXF, copySVG } from './export.js';
import { createTraceSession }          from './trace-session.js'; // TASK 605: a document tab's photo, mask, trace and scale, declared once
import { mountEdit, getEditBuffer, getEditState, startEdit, stopEdit, importToEdit } from './edit-view.js';
import { mountImportDrop }                from '#ui/sketch-import.js'; // TASK 566: the ONE SVG / DXF importer's drop on the Edit tab

// ── App chrome (TASK 473, 567, 619) ───────────────────────────────────────────
const _diagLog = createDiagnosticLog({ appId: 'trace', state: () => getEditState() });
const chrome = mountAppChrome({
  appId: 'trace',
  stages: TRACE_STAGES,
  activeStage: 'trace',
  onStageChange: (id) => switchTab(id),
  getBuffer: () => getEditBuffer(),
  importFile: (text, name) => importDrawing(text, name),
  hostActions: [
    { id: 'download-svg', label: 'Download SVG', icon: SIDEBAR_ICONS.download, enabled: () => !!state.svgString, tooltip: 'Trace an image first', onClick: () => downloadSVG(state.svgString, state.imageName, state.scale, state.imageH, state.unit) },
    { id: 'download-dxf', label: 'Download DXF', icon: SIDEBAR_ICONS.download, enabled: () => !!state.svgString, tooltip: 'Trace an image first', onClick: () => downloadDXF(state.svgString, state.imageName, state.scale, state.imageH, state.unit) },
    { divider: true },
    { id: 'log', label: 'Log', icon: SIDEBAR_ICONS.log, onClick: () => _diagLog.toggle() },
  ],
});

// TASK 566: import an SVG / DXF into the Edit tab's sketch (the File menu's entry, and a drop on the Edit tab) and show the Edit tab.
function importDrawing(text, name) {
  const res = importToEdit(text, name);
  toast(res.message, res.ok ? 'success' : 'error');
  if (res.ok) switchTab('edit');
}

// TASK 618: Undo / Redo belong to the Edit tab's sketch (the Trace and Export tabs have no history)
const history = createHistoryRouter({ current: () => (getEditState() && !tabPanes.edit.hidden ? sketchHistory(getEditState()) : null) });
// TASK 726: the footer's Settings gear opens the shared Style panel; Trace's drawer has no Style item, the gear is its only opener
const traceStylePanel = createStylePanel({ hostId: 'trace' });
traceStylePanel.render(document.body);

// ── Event bus ─────────────────────────────────────────────────────────────────
const listeners = {};
const eventBus = {
  on:   (ev, fn) => { (listeners[ev] ??= []).push(fn); },
  emit: (ev, data) => { (listeners[ev] ?? []).forEach(fn => fn(data)); },
};

// ── App state ─────────────────────────────────────────────────────────────────
let getControlParams = null;
const sidecar = createTraceSidecar({ getParams: () => (getControlParams ? getControlParams() : sidecar.params) });
const state = {
  imageCanvas: null,   // the SHOWN tab's photo, decoded
  imageBlob: null,     // its compressed original file: what a tab put aside keeps (TASK 609)
  imageW: 0,
  imageH: 0,
  get imageName() { return sidecar.imageName; },
  set imageName(v) { sidecar.setImageName(v); },
  rawSvgString: null,  // the raw traced SVG from ImageTracer (before colour-merge recolouring)
  svgString: null,     // the active SVG (recoloured when colour merges apply)
  palette: [],         // [{ hex, share, area, pathCount }] from ImageTracer (Color mode only)
  get colorMerges() { return sidecar.colorMerges; },   // [{ target, members }] persisted in doc.hosts.trace.colorMerges; every write bumps sidecar.revision()
  set colorMerges(v) { sidecar.setColorMerges(v); },
  get params() { return sidecar.params; },
  set params(v) { sidecar.params = v; },
  scale: null,   // mm/px — null = unset
  unit: 'mm',
  photoRev: null, // TASK 1206: bumped only when a new photo is loaded ('loaded' when restored from store)
  maskRev: null,  // TASK 1206: bumped only when the mask is painted/edited ('loaded' when restored from store, null when no mask)
};
let attachSeq = 0;
const LOCAL_PHOTO_SAVE_NOTE = 'A file on this device keeps the trace settings and colours, not the photo. Save to Google Drive to keep the photo.';

// ── Tab routing ───────────────────────────────────────────────────────────────
const tabPanes = {
  trace:  document.getElementById('tab-trace'),
  edit:   document.getElementById('tab-edit'),
  export: document.getElementById('tab-export'),
};
if (tabPanes.edit) mountImportDrop(tabPanes.edit, importDrawing); // TASK 566: a drop on the Edit tab imports too

function switchTab(id) {
  chrome.setActiveStage(id);
  Object.entries(tabPanes).forEach(([k, el]) => {
    if (el) el.hidden = k !== id;
  });
  if (id === 'trace') scaleCtl.redrawLine(); // the reference line is drawn in display pixels: it needs the tab showing
  if (id === 'edit') { startEdit(); updateExportButtons(); } // the shared Design canvas draws only while its tab shows (idempotent start)
  else stopEdit();
  history.refresh();
  footer.refresh();
  if (id === 'export') {
    updateExportButtons();
    updateScaleNote();
  }
}

// ── Modules init ──────────────────────────────────────────────────────────────
const preview = initPreview(eventBus);
const footer = mountAppFooter({
  router: history,
  view: () => (
    getEditState() && !tabPanes.edit.hidden
      ? { svg: document.getElementById('design-canvas'), state: getEditState() }
      : (!tabPanes.trace.hidden && state.imageCanvas ? { fit: () => preview.resetView() } : null)
  ),
  parameters: false,
  settings: traceStylePanel,
}); // O14: Trace has no Parameters window (no project file); TASK 677: the opener is the footer's; TASK 1193: Recenter fits the Trace preview panes when a photo is loaded
const scaleCtl = initScale(eventBus);
const { setImageSize } = scaleCtl;
initUpload(eventBus);
const { getParams, setParams } = initControls(eventBus);
getControlParams = getParams;
const colorList = initColorList({
  onMerge: (sourceTargets, destTarget) => {
    state.colorMerges = mergeManyInto(state.colorMerges, sourceTargets, destTarget);
    applyColorMerges();
  },
  onSeparate: (targetHex) => {
    state.colorMerges = separateGroup(state.colorMerges, targetHex);
    applyColorMerges();
  },
});

function refreshColorList() {
  const isColor = state.params.colorMode === 'color';
  if (!isColor || !state.palette.length) {
    colorList.render([], false);
    return;
  }
  colorList.render(buildColorGroups(state.palette, state.colorMerges), true);
}

function applyColorMerges() {
  if (!state.rawSvgString) {
    state.svgString = null;
    refreshColorList();
    return;
  }
  state.svgString = state.params.colorMode === 'color'
    ? recolorSvg(state.rawSvgString, state.colorMerges)
    : state.rawSvgString;
  preview.setSVG(state.svgString);
  refreshColorList();
}

// TASK 567 / 1206: the Edit canvas is mounted now and bound to the project store. doc.hosts.trace keeps the trace parameters,
// colour merges, image name, and attachment names; the original compressed photo and mask PNG are stored as separate binary
// attachments on Google Drive (never in the document JSON and never in the open-tabs buffer).
let traceGen = 0; // bumped when a tab switch replaces the photo: a trace still running for the old photo must not land in the new one
let sidecarName = null; // the image name of the design shown, from its sidecar
let traceTimer = null;
const encodeCanvasPng = (canvas) => new Promise((res) => canvas.toBlob(res, 'image/png'));
const traceSession = createTraceSession({
  state, preview, scale: scaleCtl,
  getAttachment: (id, name) => {
    const b = getEditBuffer();
    return b && b.store && typeof b.store.getAttachment === 'function' ? b.store.getAttachment(id, name) : null;
  },
  codec: {
    decode: decodeImageBlob,
    encode: encodeCanvasPng, // null when the browser cannot encode: the session then keeps the canvas
  },
  ui: {
    onDecodeError: (err) => toast("This tab's photo could not be shown: " + err.message, 'error'),
    cancelTrace: () => { traceGen++; clearTimeout(traceTimer); preview.showTracing(false); },
    showPhotoUi: (has, traced) => {
      const originalEmpty = document.getElementById('original-empty');
      if (originalEmpty) originalEmpty.style.display = has ? 'none' : '';
      const btn = document.getElementById('btn-send-to-edit');
      if (btn) btn.disabled = !traced;
      updateExportButtons(); updateScaleNote();
    },
    fallbackName: () => sidecarName || 'trace',
    onColorsRestored: () => {
      colorList.clearSelection();
      refreshColorList();
    },
    onPhotoRestored: () => { runTrace(); },
    // the Trace tab shows no photo for this design: if the design is a drawing, show it (the same rule as opening a stored design: a design is its sketch)
    onNoPhoto: () => { if (!tabPanes.trace.hidden && getEditState().shapes.length) { switchTab('edit'); toast('This design has no photo: showing its drawing in Design', 'info'); } },
  },
});
mountEdit({
  isActive: () => !tabPanes.edit.hidden,
  getHostData: sidecar.getHostData,
  hostRevision: sidecar.revision,
  session: traceSession, // TASK 605
  attachments: {
    localSaveNote: () => (state.imageBlob || state.photoRev != null ? LOCAL_PHOTO_SAVE_NOTE : null),
    list: () => {
      const items = [];
      if (state.photoRev != null) {
        items.push({ name: PHOTO_ATTACHMENT, rev: state.photoRev, getBlob: () => state.imageBlob });
      }
      if (state.maskRev != null) {
        items.push({
          name: MASK_ATTACHMENT,
          rev: state.maskRev,
          getBlob: () => {
            const c = preview.getMask();
            return c ? encodeCanvasPng(c) : null;
          },
        });
      }
      return items;
    },
    onUnsupported: () => toast('This storage does not keep photos. Save to Google Drive to keep the photo.', 'info'),
  },
  applyHost: (side, reason) => { // a design without a trace sidecar gets the defaults: it must not inherit the previous design's controls
    state.colorMerges = normalizeMerges(side && side.colorMerges);
    colorList.clearSelection();
    setParams({ ...DEFAULT_PARAMS, ...(side && side.params) });
    sidecarName = side && side.imageName ? side.imageName : null;
    const att = side && side.attachments && side.attachments.photo ? side.attachments : null;
    sidecar.setAttachments(att);
    if (reason !== 'switch') {
      state.photoRev = att && att.photo ? 'loaded' : null;
      state.maskRev = att && att.mask ? 'loaded' : null;
    }
    // the name rides the sidecar: a new / switched-to design shows ITS name before the unsaved baseline is taken (an Untitled's name is part of what "changed" means)
    if (reason === 'new' || reason === 'switch' || !state.imageCanvas) { if (sidecarName || reason === 'new' || reason === 'switch') state.imageName = sidecarName || 'trace'; }
    if (reason !== 'switch' && getEditState().shapes.length) switchTab('edit'); // TASK 605: a tab switch stays in the tab the user is in (the photo session decides below)
  },
});

preview.onMaskChanged(() => {
  if (state.imageBlob) {
    if (preview.hasMask()) {
      state.maskRev = ++attachSeq;
      sidecar.setAttachments({ photo: PHOTO_ATTACHMENT, mask: MASK_ATTACHMENT });
    } else {
      state.maskRev = null;
      sidecar.setAttachments({ photo: PHOTO_ATTACHMENT });
    }
  }
  scheduleTrace();
});

// ── Event handlers ────────────────────────────────────────────────────────────
eventBus.on('imageLoaded', ({ blob, canvas, width, height, name }) => {
  traceSession.cancelPending();
  state.imageCanvas = canvas;
  state.imageBlob   = blob;
  state.imageW      = width;
  state.imageH      = height;
  state.imageName   = name;
  state.photoRev    = ++attachSeq;
  state.maskRev     = null;
  sidecar.setAttachments({ photo: PHOTO_ATTACHMENT });
  preview.setImage(canvas);
  preview.updateThresholdOverlay(state.params);
  setImageSize(width, height);
  
  const originalEmpty = document.getElementById('original-empty');
  if (originalEmpty) originalEmpty.style.display = 'none';

  scheduleTrace();
});

eventBus.on('paramsChanged', params => {
  state.params = { ...state.params, ...params };
  if (state.params.colorMode !== 'color') {
    colorList.clearSelection();
    colorList.render([], false);
  }
  preview.updateThresholdOverlay(state.params);
  scheduleTrace();
});

eventBus.on('scaleChanged', ({ scale, unit }) => {
  state.scale = scale;
  state.unit  = unit ?? 'mm';
});

// ── Trace (debounced) ─────────────────────────────────────────────────────────
function scheduleTrace() {
  if (!state.imageCanvas) return;
  clearTimeout(traceTimer);
  traceTimer = setTimeout(runTrace, 300);
}

async function runTrace() {
  const maskedImageData = preview.getMaskedImageData();
  if (!maskedImageData) return;
  
  const gen = traceGen;
  preview.showTracing(true);
  try {
    const { svgStr, palette } = await trace(maskedImageData, state.params);
    if (gen !== traceGen) return; // a tab switch replaced the photo while this trace ran
    state.rawSvgString = svgStr;
    if (state.params.colorMode === 'color') {
      state.palette = palette || [];
      state.colorMerges = reconcileMerges(state.palette, state.colorMerges);
    } else {
      state.palette = [];
    }
    applyColorMerges();
    // Enable "Send to Editor"
    const btn = document.getElementById('btn-send-to-edit');
    if (btn) btn.disabled = false;
  } catch (err) {
    if (err.message === 'CANCELLED') {
      // Just ignore it, a newer trace is already queued or running
      return;
    }
    console.error('Trace failed:', err);
    toast('Trace failed: ' + err.message, 'error');
    preview.showTracing(false);
  }
}

// ── Send to Editor ────────────────────────────────────────────────────────────
document.getElementById('btn-send-to-edit')?.addEventListener('click', () => {
  if (!state.svgString) return toast('Nothing to send — trace an image first', 'error');
  // Apply scale to SVG before importing (so #core gets real-world coords)
  const { downloadSVG: _, copySVG: __, downloadDXF: ___, ...rest } = {};
  // Get the scaled SVG string (same as what would be downloaded)
  const scaledSvg = buildScaledSvg();
  importDrawing(scaledSvg, state.imageName);
});

function buildScaledSvg() {
  if (!state.svgString || !state.scale) return state.svgString;
  // Re-use the applyScaleToSVG logic from export.js by downloading to a blob isn't ideal;
  // instead build the scaled SVG inline.
  const parser = new DOMParser();
  const doc    = parser.parseFromString(state.svgString, 'image/svg+xml');
  const svg    = doc.querySelector('svg');
  if (!svg) return state.svgString;
  const vb  = svg.getAttribute('viewBox')?.split(/[\s,]+/).map(Number) ?? [0,0,100,100];
  const realW = (vb[2] * state.scale).toFixed(4);
  const realH = (vb[3] * state.scale).toFixed(4);
  svg.setAttribute('width',  `${realW}mm`);
  svg.setAttribute('height', `${realH}mm`);
  svg.setAttribute('xmlns',  'http://www.w3.org/2000/svg');
  return new XMLSerializer().serializeToString(doc);
}

// ── Export buttons ────────────────────────────────────────────────────────────
document.getElementById('btn-dl-svg')?.addEventListener('click', () => {
  if (!state.svgString) return toast('No trace yet', 'error');
  downloadSVG(state.svgString, state.imageName, state.scale, state.imageH, state.unit);
  toast('SVG downloaded — ready for Shaper Origin', 'success');
});

document.getElementById('btn-copy-svg')?.addEventListener('click', async () => {
  if (!state.svgString) return toast('No trace yet', 'error');
  try {
    await copySVG(state.svgString, state.scale, state.imageH, state.unit);
    toast('SVG copied to clipboard', 'success');
  } catch { toast('Clipboard copy failed', 'error'); }
});

document.getElementById('btn-dl-dxf')?.addEventListener('click', () => {
  if (!state.svgString) return toast('No trace yet', 'error');
  downloadDXF(state.svgString, state.imageName, state.scale, state.imageH, state.unit);
  toast('DXF downloaded — ready for Fusion 360', 'success');
});

document.getElementById('btn-retrace')?.addEventListener('click', scheduleTrace);

function updateExportButtons() {
  const has = !!state.svgString;
  ['btn-dl-svg','btn-copy-svg','btn-dl-dxf'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.disabled = !has;
  });
}

function updateScaleNote() {
  const note = document.getElementById('export-scale-note');
  if (note) note.hidden = !!state.scale;
}

// ── Toast ─────────────────────────────────────────────────────────────────────
function toast(msg, type = 'info') {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  const icon = type === 'success' ? '✓' : type === 'error' ? '✕' : 'ℹ';
  el.innerHTML = `<span>${icon}</span> ${msg}`;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3000);
}

// Boot on first tab
switchTab('trace');
