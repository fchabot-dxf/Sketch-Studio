/**
 * edit-view.js
 * Mounts the shared #core sketch canvas into the Edit tab and imports
 * traced SVG geometry into it via #core/svg-import.js.
 *
 * Uses the shared importer #ui/sketch-import.js (the same one Shaper, Pen Plotter and SketchStudio use).
 */

import { mountSketch, solveWhileEditing } from '#ui/sketch-canvas.js';
import { breakApartArtwork } from '#core/artwork.js'; // TASK 1210c: Break apart whole artwork into editable pieces
import { showNotification } from '#ui/notification-manager.js';
import { createStaticLayer } from '#ui/static-layer.js'; // TASK 1201: shared static underlay layer (with Pen Plotter)
import { createToolRibbon } from '#ui/tool-ribbon.js';
import { importIntoSketch } from '#ui/sketch-import.js';
import { inheritPaint, penColorFor } from '#ui/svg-paint.js'; // TASK 1196 / 1208: THE paint resolver + pen colour rule
import { fitToDrawing } from '#ui/input-handlers/pan-zoom.js'; // TASK 494: frame a restored drawing
import { mountDesignBrowser } from '#ui/design-browser.js'; // task 586: the floating SKETCHES browser over the canvas (the same mount all four apps use)
import { createDocumentBuffer, SAME_TAB_REASONS } from '#ui/document-buffer.js'; // TASK 567: the SAME autosave / project buffer every other app binds its Design canvas to


let designController = null;
let docBuffer        = null;
let sidePanel        = null;
let staticLayer      = null;

// TASK 1201 / 1208b: underlay strokes stay in Trace Design's colour code (#60A5FA underconstrained blue,
// #f97316 construction) at constant 1.5 screen px via non-scaling-stroke; closed traced loops get their
// paint fill behind the strokes via resolveLoopFill below.
const traceUnderlayStyle = (sh) => ({
  stroke: sh.isConstruction ? '#f97316' : '#60A5FA',
  width: 1.5,
  vectorEffect: 'non-scaling-stroke',
});
const traceLoopFill = (sh) => (sh && !sh.isConstruction && sh.paint ? (sh.paint.fill || penColorFor(sh.paint)) : null);

/**
 * Mount the shared sketch canvas into the Edit tab ONCE, at boot (the project buffer must exist before the first tab visit so a saved design
 * is restored whichever tab the page opens on), and bind it to the shared project store through createDocumentBuffer, exactly as Pen Plotter's
 * and Shaper's Design canvases are. The host declares ITS sidecar (doc.hosts.trace): `getHostData()` at save time, `applyHost(hosts.trace | undefined, reason)`
 * after every restore (initial, Open, New, Open from file, a tab switch). `isActive()`: the Edit tab is the showing one (gates the canvas's document-level input).
 */
export function mountEdit({ isActive, getHostData, hostRevision = null, applyHost, session = null, attachments = null, bufferSeams = null }) {
  const svgEl     = document.getElementById('design-canvas');
  const ribbonEl  = document.getElementById('design-ribbon');
  const bodyEl    = document.getElementById('design-body');
  const emptyEl   = document.getElementById('edit-empty');
  if (!svgEl) return null;

  staticLayer = createStaticLayer({
    canvas: svgEl,
    getState: () => designController && designController.state,
    resolveStyle: traceUnderlayStyle,
    resolveLoopFill: traceLoopFill,
  });

  // TASK 1210c (R2): Break apart selected `artwork` shapes (single shape or group) into editable pieces in ONE undo step,
  // dropping the old artwork id(s) from staticLayer and marking the new pieces static (Ctrl+Z restores via hostSnapshot).
  const handleBreakApart = (sketchState, shapeIds) => {
    const res = breakApartArtwork(sketchState, shapeIds, {
      onBreakApart: (replacements) => {
        if (!staticLayer) return;
        const ids = new Set(staticLayer.getIds());
        for (const { oldId, newIds } of replacements) {
          ids.delete(oldId);
          for (const nid of newIds) ids.add(nid);
        }
        staticLayer.setIds([...ids]);
      },
    });
    if (!res.ok) return;
    if (staticLayer) staticLayer.markDirty();
    const sWord = res.brokenCount === 1 ? 'shape' : 'shapes';
    const pWord = res.piecesCount === 1 ? 'piece' : 'pieces';
    showNotification(`Broke ${res.brokenCount.toLocaleString()} ${sWord} into ${res.piecesCount.toLocaleString()} ${pWord}.`);
  };

  designController = mountSketch(svgEl, {
    isActive,
    seedDemo: false,
    grid: true,
    isStatic: staticLayer.isStatic,
    shouldSolve: solveWhileEditing,
    breakApart: handleBreakApart,
    onRender: () => { staticLayer.tick(); if (sidePanel) sidePanel.tick(); },
  }); // the buffer below decides what geometry (if any) to show; TASK 1199/1201: shared solveWhileEditing + staticLayer
  // TASK 1201: one Ctrl+Z of an import also restores staticShapeIds (import snapshot only: `asked`).
  designController.state.hostSnapshot = {
    asked: true,
    capture: () => staticLayer.getIds(),
    restore: (ids) => { staticLayer.setIds(ids); },
  };
  const ribbon = createToolRibbon({ state: designController.state, appId: 'trace', extraGroups: [] }); // TASK 647: appId (the ribbon layout per app). O14 (no Parameters window) is declared on Trace's footer (TASK 677)
  ribbon.render(ribbonEl); // TASK 602: render() also marks #design-ribbon / #tab-edit as the ribbon's host / design frame (the phone-landscape rail)
  ribbonEl.hidden = false;
  bodyEl.hidden   = false;
  emptyEl.style.display = 'none';
  // the Edit tab's SKETCHES browser + Construction toggle float over the canvas (#design-body); safety check verified Trace exports only traced state.svgString, never Edit sketch geometry
  sidePanel = mountDesignBrowser({ container: bodyEl, state: designController.state, engine: designController.engine, construction: true });
  sidePanel.toggleEl.style.display = 'none'; // shown only while the Edit tab shows (startEdit / stopEdit)

  docBuffer = createDocumentBuffer({
    state: designController.state, app: 'trace', canvas: svgEl,
    hostName: 'trace',
    getHostData: () => {
      const base = (getHostData && getHostData()) || {};
      const staticIds = staticLayer ? staticLayer.getIds() : [];
      return staticIds.length ? { ...base, staticShapeIds: staticIds } : base;
    },
    hostRevision: () => `${typeof hostRevision === 'function' ? hostRevision() : 0}.${staticLayer ? staticLayer.revision() : 0}`, // TASK 1201: skips idle 1.5 s re-serialisation (document-buffer-core versionKey)
    session, // TASK 605: the tab's photo / mask / trace / scale (trace-session.js)
    attachments, // TASK 1206: photo + mask PNG synced to store attachments when changed
    onRestored: ({ hosts, reason }) => {
      try { designController.engine.solve(500); } catch (e) { console.error('solve after restore failed', e); }
      const traceSide = hosts && hosts.trace;
      if (staticLayer) staticLayer.setIds(traceSide && Array.isArray(traceSide.staticShapeIds) ? traceSide.staticShapeIds : []);
      if (!SAME_TAB_REASONS.has(reason)) fitToDrawing(svgEl, designController.state); // TASK 587 / 766: the same tab shown again keeps its own view
      applyHost(traceSide, reason);
    },
    ...(bufferSeams || {}),
  });
  docBuffer.restore();
  docBuffer.start();
  return designController;
}

/** The project buffer of this app (the File menu reads it lazily). */
export const getEditBuffer = () => docBuffer;
/** The Edit canvas's sketch state (the diagnostic report's document section reads it). */
export const getEditState = () => designController && designController.state;
/** The render loop runs only while the Edit tab shows (the same start / stop every host gives its Design canvas). */
export const startEdit = () => { if (sidePanel) sidePanel.toggleEl.style.display = ''; if (staticLayer) staticLayer.markDirty(); return designController && designController.start(); };
export const stopEdit  = () => { if (sidePanel) { sidePanel.close(); sidePanel.toggleEl.style.display = 'none'; } return designController && designController.stop(); };

/**
 * Import an SVG (or DXF) text into the shared #core sketch as a new named sketch, through the ONE shared importer (#ui/sketch-import.js);
 * Trace only declares its shape-id prefix, the default sketch name, the static mark (TASK 1201) and the paint resolver (TASK 1196: each shape keeps its element's colour as its
 * #core/document.js `paint`, so the colours the user merged reach Pen Plotter's pens). Used by "Send to Editor" and by the File menu's Import SVG / DXF…
 * Returns the importer's result { ok, message, ... }.
 */
export function importToEdit(text, name) {
  if (!designController) return { ok: false, message: 'Edit canvas not ready' };
  return importIntoSketch(text, name || 'Traced', designController, {
    idPrefix: 'tr',
    whole: true, // TASK 1210c: land each SVG element as ONE whole `artwork` shape (holes native; Break apart to edit)
    inheritPaint, // TASK 1196: each shape keeps its element's colour as its #core/document.js `paint`
    afterImport: ({ shapes }) => { if (staticLayer) staticLayer.mark(shapes); },
  });
}
