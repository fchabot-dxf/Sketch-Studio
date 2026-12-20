import { dbg } from '#core/debug.js';
import { DEFAULT_VIEW } from '#core/constants.js';
import { createSketchState } from '#core/sketch-state.js';
import { setupInput, sketchHistory } from '#ui/input-manager.js';
import { createHistoryRouter } from '#ui/history-control.js'; // TASK 618
import { mountAppFooter } from '#ui/app-footer.js'; // TASK 618/619: Undo / Redo / Delete / Clear sketch (left), Recenter (right) in the footer
import { fitToDrawing } from '#ui/input-handlers/pan-zoom.js'; // TASK 494: frame a restored drawing
import { CANVAS_ID, createStudioImporter, initStudioCanvas, mountStudioBrowser, studioBufferOptions, studioFrame } from './design-canvas.js'; // TASK 569: the Design canvas setup, declared once (the node test kit reads it too)
import { setupUI } from './ui/ui-manager.js';
import { STUDIO_STAGES, STAGE_KEY, initialStage, isStage } from './stages.js'; // TASK 725: Design | Drawing, declared once
import { canvasPictureAction } from './canvas-picture-actions.js'; // TASK 1167: Picture of the view / of the design (cropped), both steps
import { mountDrawingView } from './drawing-view.js'; // TASK 725: the Drawing step (the clean, read-only drawing)
import { createEngine } from '#core/constraint-solver.js';
import { setConstraintNotifier } from '#core/constraint-manager.js';
import { showNotification } from '#ui/notification-manager.js';
import { mountAppChrome } from '#ui/app-chrome.js';
import { SIDEBAR_ICONS } from '#ui/app-sidebar.js';
import { getGoogleAccount } from '#ui/cloud/google-account.js'; // TASK 488: probe the server session once at start (signing in syncs nothing)
getGoogleAccount().init();
import { applyAppIdentity } from '#ui/app-registry.js'; // TASK 473: tab title + favicon from the registry
applyAppIdentity('sketchstudio');
import { mountExportForm } from './ui/export-form.js'; // TASK 1168: the Export view's form: remembered settings, the design's name
import { createStylePanel } from '#ui/style-panel.js';
import { mountEspPanelSetting, ESP_PANEL_SETTING } from '#ui/esp-panel-design.js'; // TASK 1180: the optional ESP Panel board (nothing loads while its setting is off)
import { bindTemplateTokens } from '#ui/style-templates.js';
import { createDocumentBuffer } from '#ui/document-buffer.js'; // PERSIST-2: autosave + cross-app carry
import { createDiagnosticLog } from '#ui/diagnostic-log.js'; // DIAG-OVERLAY: mobile-usable log + Copy Report
import './debug-overlay.js'; // side-effect: registers window.ug.debug + the spring overlay (split from core/debug.js)
import { loadFusionGlyphs } from '#ui/fusion-glyphs.js';
loadFusionGlyphs(); // the owner's constraint-glyph sheet, fetched once; the render loop picks it up when it arrives

let svg = document.getElementById('svgCanvas');
let worldGroup = svg ? document.getElementById('world-group') : null;
let view = { ...DEFAULT_VIEW };
let docBuffer = null; // TASK 474: the autosave buffer / project actions of this app; a sidebar reads it lazily
let exportForm = null; // TASK 1168: the Export view's form (ui/export-form.js), mounted with the buffer
let sidePanel = null; // task 586: the floating Design browser (SKETCHES tree + constraint lists); the render loop ticks it
let toolRibbon = null; // S7c-2d: the shared tool ribbon (from setupUI); the render loop refreshes its active highlight
let drawingView = null; // TASK 725: the Drawing step's view; while it shows, the render loop draws it instead of Design

function updateView(){ 
  if(!svg) return;
  // Match viewBox aspect ratio to SVG element
  const rect = svg.getBoundingClientRect();
  const aspectRatio = rect.width / rect.height;
  view.h = view.w / aspectRatio;
  svg.setAttribute('viewBox', `${view.x-view.w/2} ${view.y-view.h/2} ${view.w} ${view.h}`); 
}

// Update on resize
window.addEventListener('resize', updateView);
setTimeout(updateView, 0); // Initial update after layout

// create engine instance bound to this svg
const engine = createEngine({
  // Forward solver metrics to the tuning wizard (lazy-loaded, dev-only). The wizard
  // registers window.__updateSolverMetrics when it mounts; the core no longer touches
  // window — the shell injects this callback and keeps the window glue here.
  onMetrics: (stats) => {
    if (typeof window !== 'undefined' && window.__updateSolverMetrics) {
      window.__updateSolverMetrics(stats);
    }
  }
});

// Wire the brain's notification seam to the shell's toast UI. The core stays
// headless (it only knows the injected notifier, not the UI module); without
// this call conflict notifications would silently no-op.
setConstraintNotifier(showNotification);

// shared app state passed to input and ui modules
const state = createSketchState(engine, view);
// TASK 566: Import SVG / DXF -> a new sketch, through the shared importer (the file menu's entry; a drop on the canvas is the second way in).
// SketchStudio declares no options: its sketch state is what the importer works on, and the result is shown as a notification.

// initialize
function initApp(){
  svg = svg || document.getElementById('svgCanvas');
  if(!svg){
    dbg.warn('main', '[main] svgCanvas not found yet; aborting init');
    return;
  }
  // Ensure we have a reference to the drawing layer group (world-group)
  worldGroup = document.getElementById('world-group');
  
  // Make SVG focusable to capture keyboard events reliably
  if (!svg.hasAttribute('tabindex')) {
      svg.setAttribute('tabindex', '0');
      svg.style.outline = 'none';
  }
  dbg.log('main', '[main] initApp starting, svg found:', !!svg);
  const importer = createStudioImporter({ state, svg, showDesign }); // TASK 610: design-canvas.js (the node test kit calls it too): the file menu's entry + the drop; TASK 706: an import shows Design
  // design-canvas.js: the state defaults, the empty store (only j_origin), the initial view and its viewBox
  initStudioCanvas(state, engine, document.getElementById(CANVAS_ID));
  
  // 6. Initialize Tuning Wizard (dev-only)
  let shouldLoadTuning = false;
  let toggleTune = null;
  try {
    const urlSearch = (typeof location !== 'undefined' && location.search) ? location.search : '';
    const tuningQuery = urlSearch.includes('tuning=1') || urlSearch.includes('enable_tuning=1') || urlSearch.includes('enable_tuning=true');
    shouldLoadTuning = (typeof window !== 'undefined') && !!(
      window.__ENABLE_TUNING_WIZARD__ ||
      tuningQuery ||
      location.hostname === 'localhost' ||
      location.hostname === '127.0.0.1' ||
      location.port === '5500'
    );

    if (shouldLoadTuning) {
      (typeof require !== 'undefined' ? Promise.resolve(require('./ui/tuning-wizard.js')) : import('./ui/tuning-wizard.js'))
        .then(m => {
          if (m && typeof m.setupTuningWizard === 'function') m.setupTuningWizard(state);
          if (m && typeof m.toggleTuningPanel === 'function') toggleTune = m.toggleTuningPanel;
        })
        .catch(() => {});
    }
  } catch (e) { /* no-op in production */ }

  // Initialize Debug Panel (always available)
  let toggleDebug = null;
  try {
    (typeof require !== 'undefined' ? Promise.resolve(require('./ui/debug-panel.js')) : import('./ui/debug-panel.js'))
      .then(m => {
        if (m && typeof m.setupDebugPanel === 'function') m.setupDebugPanel(state);
        if (m && typeof m.toggleDebugPanel === 'function') toggleDebug = m.toggleDebugPanel;
      })
      .catch(() => {});
  } catch (e) { /* ignore */ }

  // ════════════════════════════════════════════════════════════════════════

  const ui = setupUI(state);
  toolRibbon = (ui && ui.ribbon) || null; // S7c-2d: the shared tool ribbon; the render loop syncs its highlight

  // ── S7c-2c: the shared app header (Design|Export tabs + Style/Debug actions) + the shared style panel + a
  // Design↔Export view router. The tool ribbon + canvas + footer stay AS-IS in the Design view (the shared-ribbon
  // swap is S7c-2d; the faithful Export popup→tab cleanup is S7c-2e).
  const stylePanel = createStylePanel({
    hostId: 'sketchstudio',
  });
  stylePanel.render(document.body);
  bindTemplateTokens(document.getElementById('svgCanvas'));

  const ribbonEl = document.getElementById('toolsRibbon');
  const mainEl = document.querySelector('main');
  const footerEl = document.querySelector('footer');
  const exportPanelEl = document.getElementById('export-panel');
  let storedStage = null;
  try { storedStage = localStorage.getItem(STAGE_KEY); } catch (_) { /* storage blocked: open on Design */ }
  const firstStage = initialStage(storedStage); // TASK 725: the stored step restores (Design | Drawing)
  let viewMode = firstStage; // the view that shows: a step ('design' | 'drawing') or the ☰ 'export' view
  function showView(mode) {
    viewMode = mode;
    const design = mode === 'design';
    if (ribbonEl) ribbonEl.style.display = design ? '' : 'none';
    if (mainEl) mainEl.style.display = design ? '' : 'none';
    if (sidePanel) { sidePanel.close(); sidePanel.toggleEl.style.display = design ? '' : 'none'; }
    if (footerEl) footerEl.style.display = design || mode === 'drawing' ? '' : 'none'; // TASK 776: Drawing shows the footer too (Save, Settings, the account)
    if (exportPanelEl) exportPanelEl.classList.toggle('hidden', mode !== 'export'); // Export view = the existing export form
    if (drawingView) drawingView.setShown(mode === 'drawing'); // TASK 725: the Drawing step (its own view; Design's view is left as it was)
    if (isStage(mode)) { try { localStorage.setItem(STAGE_KEY, mode); } catch (_) { /* storage blocked: the step is not remembered */ } }
    if (design) setTimeout(updateView, 0); // recompute the canvas viewBox aspect once it reflows back in
  }

  const diagLog = createDiagnosticLog({ appId: 'sketchstudio', state });

  // THE mode router (TASK 602/619): Design is the one stage tab; Export, Style, Log, Debug and Tune solver live in the ☰ menu.
  const route = (mode) => { chrome.setActiveStage(mode); showView(mode); };
  // TASK 706 ("everything in Design"): how this page shows its Design view, declared to the shared importer and buffer: an import, or a design the user
  // opens (new / Open / Open from file), started from the Export view lands in Design, shown. On Design nothing changes (the Sketches browser stays open).
  function showDesign() { if (viewMode !== 'design') route('design'); }
  const chrome = mountAppChrome({
    appId: 'sketchstudio',
    container: document.getElementById('app-header-host'),
    stages: STUDIO_STAGES, // TASK 725: Design | Drawing (stages.js)
    activeStage: firstStage,
    onStageChange: showView,
    getBuffer: () => docBuffer,
    importFile: importer.importFile,
    unitToggle: true, // TASK 1120: the open design's unit in the header
    hostActions: [
      { id: 'export', label: 'Export…', icon: SIDEBAR_ICONS.download, onClick: () => { exportForm.open(); route('export'); } }, // TASK 1168: the ONE export (the form: remembered settings, the design's name)
      { divider: true },
      { id: 'style', label: 'Settings', icon: SIDEBAR_ICONS.style, onClick: () => stylePanel.toggle() },
      { id: 'log', label: 'Log', icon: SIDEBAR_ICONS.log, onClick: () => diagLog.toggle() },
      { id: 'debug', label: 'Debug', icon: SIDEBAR_ICONS.debug, onClick: () => toggleDebug && toggleDebug() },
      { id: 'tune', label: 'Tune solver', icon: SIDEBAR_ICONS.gear, visible: () => shouldLoadTuning, onClick: () => toggleTune && toggleTune() },
    ],
  });
  mountAppFooter({ router: createHistoryRouter({ current: () => sketchHistory(state) }), view: () => (viewMode === 'drawing' ? null : { svg, state }), footer: document.querySelector('footer.sk-statusbar'), settings: stylePanel, recenter: false, pictureAction: canvasPictureAction({ getStage: () => viewMode, svgOf: (stage) => (stage === 'drawing' ? drawingView.svg : svg), getName: () => (docBuffer ? docBuffer.designName() : ''), notify: showNotification }) }); // TASK 1167: the picture button takes Recenter's slot; TASK 726: the gear at the footer's right end = the drawer's Style panel
  // TASK 618/619: Undo / Redo / Delete / Clear (left), Recenter (right); Construction lives in .sk-canvas-corner (design-browser.js)
  // the SKETCHES browser floats over the canvas's top-left; at phone width it is a slide-over drawer
  sidePanel = mountStudioBrowser({ svg, state, engine }); // design-canvas.js
  drawingView = mountDrawingView({ state, getName: () => (docBuffer ? docBuffer.designName() : ''), footer: footerEl }); // TASK 725: the Drawing step (drawing-view.js)
  showView(firstStage);
  // TASK 1180: Settings > ESP panel > "Connect ESP panel" (off: nothing happens); its Board | Screen switches go under that row
  mountEspPanelSetting({ hostId: 'sketchstudio', state, ribbon: toolRibbon, ribbonEl, canvas: svg, settingsRow: stylePanel.rowOf(ESP_PANEL_SETTING) });

  // TASK 602 (owner): no "Saved" text in the header: the document tab's dot shows unsaved / saving / failed (document-tabs.js)
  docBuffer = createDocumentBuffer(studioBufferOptions({ state, engine, svg, showDesign })); // design-canvas.js
  docBuffer.restore();
  docBuffer.start();
  exportForm = mountExportForm({ state, getDesignName: () => docBuffer.designName(), notify: showNotification }); // TASK 1168 (replaces the #btn-export-do handler of ui-manager.js)

  // S7c-2e: the Export view's Cancel/Export return to the Design tab via the router (single source of truth).
  ['btn-export-cancel', 'btn-export-do'].forEach((id) => {
    const b = document.getElementById(id);
    if (b) b.addEventListener('click', () => route('design'));
  });

  setupInput(svg, state, { isActive: () => viewMode !== 'drawing' }); // TASK 725: no Design key / pointer listener acts while Drawing shows (read-only)
  importer.mountDrop(); // TASK 566: a drop on the canvas imports too

  // Auto-focus SVG when window regains focus to ensure shortcuts work immediately
  window.addEventListener('focus', () => {
      // Only steal focus if it's currently on the body (lost)
      if (document.activeElement === document.body && svg) {
          svg.focus();
      }
  });
}

if(!svg){
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}

// Render loop: solve → draw
function loop(){
  if (drawingView && drawingView.isShown()) { drawingView.frame(); requestAnimationFrame(loop); return; } // TASK 725: Drawing draws the live document, read-only (no solve)
  if (sidePanel) sidePanel.tick();
  studioFrame({ engine, state, svg, worldGroup, ribbon: toolRibbon, onSolved: () => {
    // Expose latest solve stats for debug/UI consumers (AI Vision reads window.__lastSolveStats)
    try { if (typeof window !== 'undefined') window.__lastSolveStats = engine.getSolveStats(); } catch(_) {}
  } }); // design-canvas.js: solve, draw, ribbon highlight
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// Export function for tests/external use
if(typeof module !== 'undefined' && module.exports) {
  module.exports = { state, engine };
}