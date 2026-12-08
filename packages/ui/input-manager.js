// ═══════════════════════════════════════════════════════════════════════════════
// INPUT MANAGER - Central coordinator
// ═══════════════════════════════════════════════════════════════════════════════
// Shared UI (#ui/input-manager.js). Relocated from apps/sketchstudio in slice S4f (the cluster ROOT).
// TODO(shaper): parameterize the ~54 DOM-id reaches before Shaper adopts this input layer (relocation only).

import { pickableShapes } from '#core/reference-lines.js';
import { pickScene, snapIsInert, asPositionSnap, isConstraintInert, inertEntities, moveSelectionToSketch, moveSelectionToNewSketch, moveTargets, activeSketchScene, otherSketchScene, inActiveSketch, recordUndo } from '#core/sketch-model.js'; // TASK 577: locked / hidden sketches are out of reach of a pick
import { dbg, logDiagnostic } from '#core/debug.js';
import { TOOL_MODES, SNAP, INFERENCE_TYPES, CONSTRAINT_TYPES, DRAG_TYPES, AXIS_SNAP_TARGETS, CONSTRAINT_TOOLS, ACTIVE_SKETCH_SNAP_TOOLS, MIRROR_STEPS } from '#core/constants.js';
import { undoRedoKeyAction } from '#ui/history-control.js';
import { findSnap, snapBoostFor, findCoincidentCluster } from '#ui/snap-detection.js';
import { gridSpacing } from '#ui/canvas-grid.js';
import { deleteSelection } from '#core/delete-manager.js';
import { joinsAt } from '#core/shared-point.js'; // TASK 1041: a point's "Delete Coincident" (its joins: shared-point glyphs + glue coincidents)
import { deactivateLineTool } from '#ui/input-handlers/line-tool.js';
import { findInference } from '#core/inference-engine.js';
import { screenToWorld, worldToScreen } from '#ui/coords.js';
import { toggleDriving } from '#core/dimension-seams.js';
import { isJointLocked, lockTargets } from '#core/lock-state.js';
import { showContextMenu, contextMenuItems, CONSTRAINT_MENU_TYPES } from '#ui/context-menu.js';

import { setupSelectionTools, handleSelectionPointerDown, handleSelectionPointerMove, handleSelectionPointerUp, resetSelectionState, cancelPointDrag } from '#ui/input-handlers/selection-tools.js';
import { stepOutOfGroup, pickOwner, selectUnit, shapesInGroup, enteredGroup, isInGroup, leaveGroups, leaveRemovedGroup } from '#core/group-model.js'; // TASK 751: Esc steps out of the entered user group, one level; a group is no constraint operand
import { groupSelection, ungroupSelection, groupMenuActions } from '#ui/group-actions.js'; // TASK 756: THE group commands (keys + menus), every app
import { beginClosePath, handleClosePathPointerDown, closePathMenuActions } from '#ui/close-path-actions.js'; // TASK 760: Close path (the tool, its menu entry), every app
import { handleTextPointerDown, commitTextEditor, cancelTextEditor, textEditorOpen, textMenuActions } from '#ui/input-handlers/text-tool.js'; // TASK 845: the Text tool and its editor, every app
import { watchTextOutlines } from '#ui/text-fonts.js'; // TASK 845: a text's letters are rebuilt whenever its shape comes back without them (an undo)
import { transformBoxPointerDown, transformBoxPointerMove, transformBoxPointerUp, cancelTransformGesture, closeTransformInput } from '#ui/transform-box.js'; // TASK 753: a group's transform box, every app
import { updateHover, clearHover, dropStaleHover, constraintAt, glyphOrJointPick } from '#ui/hover-manager.js';
import { setupDrawingTools, handleDrawingPointerDown, handleDrawingPointerMove, handleDrawingPointerUp, resetDrawingState } from '#ui/input-handlers/drawing-tools.js';
import { setupConstraintTools, activateConstraintTool, handleConstraintPointerDown, handleConstraintPointerMove, handleConstraintPointerUp, resetConstraintState, constraintToolPicks, constraintPickPending } from '#ui/input-handlers/constraint-tools.js';
import { setupPanZoom, handlePanZoomPointerDown, handlePanZoomPointerMove, handlePanZoomPointerUp, resetPanZoomState, handlePanZoomWheel } from '#ui/input-handlers/pan-zoom.js';
import { setupDimensionTool, handleDimensionPointerDown, handleDimensionPointerMove, handleDimensionPointerUp, startDimensionFromSelection, anchorPlacingDimension, isDimensionPlacing, getPlacingConstraint, resetDimensionState } from '#ui/input-handlers/dimension-tool.js';
import { setupNumericInput, placementBoxOpen, cancelPlacementBox } from '#ui/numeric-input-manager.js';
import { setupNotifications, showNotification } from '#ui/notification-manager.js';
import { curveRefusal } from '#core/curve-kinds.js'; // TASK 762: the uses a curve kind refuses
import { updatePreview, clearPreview, getPreviewData } from '#ui/preview-manager.js';
import { handleLineKeyDown, finishLineChain, lineChainAnchor, rightClickLine } from '#ui/input-handlers/line-tool.js';
import { createLongPress, LONG_PRESS_MS, LONG_PRESS_SLOP } from '#ui/long-press.js';
import { dragArrowUnder } from '#ui/drag-arrow-handle.js';
import { createDoneButton } from '#ui/done-button.js';
import { handleMirrorPointerDown, mirrorDone, mirrorStep, beginMirror } from '#ui/input-handlers/mirror-tool.js'; // TASK 585
import { handleRectKeyDown } from '#ui/input-handlers/rect-tool.js';
import { handleSlotKeyDown, isSlotActive, finishSlotStep, slotAnchorPoint } from '#ui/input-handlers/slot-tool.js';
import { CIRCLE } from '#ui/input-handlers/circle-tool.js'; // TASK 1034: the Circle tool's description (it runs in the tool session)
import { ARC } from '#ui/input-handlers/arc-tool.js'; // TASK 1039: the Arc tool's description (both variants run in the tool session)
import { toolSession, cancelToolSessions } from '#ui/tool-session.js';
import { desktopTranslator } from '#ui/input-translate-desktop.js';
import { touchTranslator } from '#ui/input-translate-touch.js';
import { sessionCanvasKey } from '#ui/input-translate-box.js';
import { setupBezierTool, handleBezierPointerDown, handleBezierPointerMove, handleBezierPointerUp, handleBezierKeyDown, resetBezierState } from '#ui/input-handlers/bezier-tool.js';
import { setupBreakTool, handleBreakPointerDown, handleBreakPointerMove, handleBreakPointerUp, resetBreakState } from '#ui/input-handlers/break-tool.js';  // TRACE-1
import { setupTrimTool, handleTrimPointerDown, handleTrimPointerMove, handleTrimPointerUp, resetTrimState } from '#ui/input-handlers/trim-tool.js';   // TRACE-1
import { setupFilletTool, handleFilletPointerDown, handleFilletPointerMove, handleFilletPointerUp, handleFilletKeyDown, resetFilletState, filletInputOpen, filletPickPending, filletInputValid, filletCornerPoint, commitFilletInput } from '#ui/input-handlers/fillet-tool.js';
import { setupOffsetTool, handleOffsetPointerDown, handleOffsetPointerMove, handleOffsetPointerUp, resetOffsetState, offsetInputOpen, offsetAnchorPoint, commitOffsetInput, OFFSET_INPUT_ID } from '#ui/input-handlers/offset-tool.js'; // TASK 650
import { isDimension } from '#core/parameters.js';
import { setupPatternTool, beginCircularPattern, beginRectangularPattern, patternSessionOpen, handlePatternPointerDown, handlePatternPointerMove, handlePatternPointerUp, handlePatternKeyDown, resetPatternState, commitPattern, patternAnchorPoint, patternDoneOpen, patternDoneLabel, PATTERN_DIALOG_CLASS, PATTERN_INLINE_CLASS } from '#ui/input-handlers/pattern-tool.js'; // TASK 658 + 662
import { initCursors } from '#ui/cursor-manager.js';
import { setupLiveDimensionInput, handleLiveRectKeyDown, updateLiveRectPreview, applyLiveRectConstraints, hideLiveInputs, getLiveLockedPoint } from '#ui/input-handlers/live-dimension-input.js';
import { SolverConfig } from '#core/solver-config.js';
import { analyzeConstraintStatus } from '#core/constraint-status.js';
import SettingsManager, { docUnit } from '#core/settings-manager.js';
import { getMagnetThreshold, isWithinMagnet } from '#ui/snap-magnet.js';
import { doCombine, doUncombine } from '#ui/profile-actions.js';
import { createClipboard, clipboardKeyAction, isTextEditingTarget, isTextEntryTarget } from '#ui/clipboard.js'; // TASK 559: Ctrl+C / Ctrl+X / Ctrl+V
import { matchesShortcut, matchShortcut } from '#ui/shortcuts.js'; // TASK 727: THE declaration of every key below

// Apply some visual settings to CSS variables at startup and when changed
function applyVisualSettings(settings) {
    try {
        const root = document.documentElement.style;
        if (settings.LINE_STROKE !== undefined) root.setProperty('--line-stroke', settings.LINE_STROKE + 'px');
        if (settings.JOINT_RADIUS !== undefined) root.setProperty('--joint-radius', settings.JOINT_RADIUS + 'px');
        if (settings.LABEL_FONT_SIZE !== undefined) root.setProperty('--label-font-size', settings.LABEL_FONT_SIZE + 'px');
        if (typeof settings.GLYPH_SYMBOL_SIZE_PX === 'number') {
            root.setProperty('--glyph-icon-size', settings.GLYPH_SYMBOL_SIZE_PX + 'px');
            const bg = Math.round(settings.GLYPH_SYMBOL_SIZE_PX * 1.6);
            root.setProperty('--glyph-bg-diameter', bg + 'px');
        }
        if (settings.BACKGROUND) document.body.setAttribute('data-bg', settings.BACKGROUND);
    } catch(_) {}
}
applyVisualSettings(SettingsManager.getAll());
SettingsManager.subscribe((k, v, all) => applyVisualSettings(all));

// Pixels to shift interaction above the finger to avoid occlusion
// Set to 0 - magnifier removes the need for global negative offset
const TOUCH_OFFSET_Y = 0; // global touch offset used for snap/drag/draw

// P4a DOM parameterization: the input layer's IN-CANVAS reaches, factored into an input context so a host
// (e.g. Shaper) can supply its own (or {} to skip). Default = today's SketchStudio reaches → byte-identical.
// setupInput captures the canvas svg so getCanvasSvg() returns the svg the input was BOUND to — fixing the old
// document.querySelector('svg') that grabbed the first svg globally (wrong in a multi-svg host like Shaper).
let canvasSvg = null;
export const defaultInputCtx = {
  getCanvasSvg() { return canvasSvg || ((typeof document !== 'undefined' && document.querySelector) ? document.querySelector('svg') : null); },
  getWorldGroup() { return (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('world-group') : null; },
  getMagEls() {
    if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return {};
    return { mag: document.getElementById('magnifier'), magContent: document.getElementById('mag-content') };
  },
  getInputHost() { return (typeof document !== 'undefined') ? document.body : null; },
  // highlightActiveTool — sync active highlight on toolbar/ribbon buttons immediately on programmatic tool switch.
  highlightActiveTool(toolName) {
    if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
    document.querySelectorAll('.tool-btn, .sk-ribbon-btn[data-tool]').forEach(b => {
      b.classList.toggle('active', b.dataset?.tool === toolName || b.id === 'tool-' + toolName);
    });
  },
};
let inputCtx = defaultInputCtx;
// P5b: gate the DOCUMENT-level listeners (keydown/wheel/contextmenu/pointerdown) to the active surface so a
// multi-surface host (Shaper: SVG editor + Design canvas) doesn't have the inactive Design hijack global input.
// Default ()=>true → SketchStudio (passes no isActive) is byte-identical. Shaper passes () => Design visible.
let isActiveFn = () => true;
// TASK 756: the host's status line (opts.notify: Shaper's one-line toast; else the shared notification), for what the canvas menu runs (the group commands)
let hostNotify = showNotification;

// TASK 562/619: automatic touch lens — a finger is down on the canvas; the lens is ON while it draws or drags (finger hides the point it works on, lens shows it 80 px above).
let touchPointerDown = false;
const LENS_RADIUS_PX = 50;
const LENS_OFFSET_PX = 80;

// Helper to sync magnifier portal: shows 1:1 view of the area under the finger,
// offset above the pointer so touch users can see the snap area.
// Called from updateSnapTarget so it always has fresh snap state.
function updateMagnifier(svg, state) {
    const { mag, magContent } = inputCtx.getMagEls ? inputCtx.getMagEls() : {};
    const worldGroup = inputCtx.getWorldGroup ? inputCtx.getWorldGroup() : null;
    if (!mag || !magContent || !worldGroup) return;

    // Show while a finger is drawing / dragging (follows the finger's point, snapped when a snap is active)
    const snap = state && state.activeSnap;
    const hasSnap = snap && snap.pt && typeof snap.pt.x === 'number';
    const drawingTools = [TOOL_MODES.LINE, TOOL_MODES.RECT, TOOL_MODES.SLOT, TOOL_MODES.CIRCLE, TOOL_MODES.ARC, TOOL_MODES.POLYGON, TOOL_MODES.DIMENSION, TOOL_MODES.BEZIER];
    const fingerWorking = touchPointerDown && !!state && !!(state.drag || state.active || drawingTools.includes(state.currentTool)) && !!state.lastMouse;
    const showLens = fingerWorking;

    if (!showLens) {
        mag.style.display = 'none';
        // Clear any children only if populated (avoid unnecessary DOM write)
        if (magContent.firstChild) magContent.innerHTML = '';
        return;
    }

    const focus = hasSnap ? snap.pt : screenToWorld(svg, state.lastMouse.x, state.lastMouse.y);
    const focusX = focus.x;
    const focusY = focus.y;
    dbg.log('magnifier', 'focus', focusX, focusY, hasSnap ? snap.type : 'finger', hasSnap ? snap.targetId : null);

    // Viewbox-units-per-pixel for zoom-independent sizing
    const vb = svg.viewBox.baseVal;
    const bRect = svg.getBoundingClientRect();
    const pxScale = vb.width / bRect.width;

    // Lens size: always ~50 screen pixels regardless of zoom
    const lensR = LENS_RADIUS_PX * pxScale;
    const clipR = lensR - 2 * pxScale;
    const strokeW = 2 * pxScale;
    const c1 = mag.querySelector(':scope > circle');
    const c2 = mag.querySelector('mask circle'); // the lens's clip: the page's #mag-mask circle (it used to be looked up as a clipPath that does not exist, so the copy of the drawing was never clipped to the lens)
    if (c1) { c1.setAttribute('r', lensR); c1.setAttribute('stroke-width', strokeW); }
    if (c2) { c2.setAttribute('r', clipR); }

    // Position the lens above the point (80 screen pixels up); under it when the canvas top edge would cut it off
    const focusScreenY = worldToScreen(svg, { x: focusX, y: focusY }).y;
    const above = !fingerWorking || focusScreenY - LENS_OFFSET_PX - LENS_RADIUS_PX >= bRect.top;
    const offY = (above ? LENS_OFFSET_PX : -LENS_OFFSET_PX) * pxScale;
    mag.setAttribute('transform', 'translate(' + focusX + ',' + (focusY - offY) + ')');
    mag.style.display = 'block';

    // PERFORMANCE FIX: Use SVG <use> to reference the live world-group content
    // instead of cloning innerHTML every frame. The <use> element creates a
    // shadow copy that stays in sync with the original without any DOM copying.
    // We wrap it in a translated <g> so the snap point sits at lens center.
    const useEl = magContent.querySelector('use');
    if (!useEl) {
        // First time: create the <use> element
        magContent.innerHTML = `<g id="mag-translate"><use href="#${worldGroup.id}"/></g>`;
    }
    // Update translation to center on the snap point
    const translateG = magContent.querySelector('#mag-translate');
    if (translateG) {
        translateG.setAttribute('transform', 'translate(' + (-focusX) + ',' + (-focusY) + ')');
    }
}

// Edge Panning State
let edgePanFrame = null;
let edgePanStartTime = 0;
let edgePanDirection = { x: 0, y: 0 };
const EDGE_MARGIN_PCT = 0.05;
const EDGE_DELAY_MS = 200;

function stopEdgePan() {
    if (edgePanFrame) {
        cancelAnimationFrame(edgePanFrame);
        edgePanFrame = null;
    }
    edgePanStartTime = 0;
    edgePanDirection = { x: 0, y: 0 };
}

function edgePanLoop(svg, state) {
    if (!edgePanDirection.x && !edgePanDirection.y) {
        stopEdgePan();
        return;
    }

    // Check delay
    if (Date.now() - edgePanStartTime < EDGE_DELAY_MS) {
        edgePanFrame = requestAnimationFrame(() => edgePanLoop(svg, state));
        return;
    }

    // Perform Pan
    const rect = svg.getBoundingClientRect();
    const pxScale = state.view.w / rect.width;
    const speedPx = 5; 
    const speedWorld = speedPx * pxScale;

    state.view.x += edgePanDirection.x * speedWorld;
    state.view.y += edgePanDirection.y * speedWorld;

    // Update SVG ViewBox
    updateViewBox(svg, state.view);

    // Trigger viewport update event so tools update their previews
    if (state.lastMouse) {
        document.dispatchEvent(new CustomEvent('panzoom:viewportChanged', { 
            detail: { screenX: state.lastMouse.x, screenY: state.lastMouse.y } 
        }));
    }

    edgePanFrame = requestAnimationFrame(() => edgePanLoop(svg, state));
}

export function setupInput(svg, state, opts = {}) {
    // P4a: bind the canvas svg + the (optional) host input context. Defaults = SketchStudio globals → byte-identical.
    canvasSvg = svg;
    inputCtx = opts.inputCtx || defaultInputCtx;
    isActiveFn = opts.isActive || (() => true); // P5b: gate predicate (default-on → byte-identical)
    hostNotify = typeof opts.notify === 'function' ? opts.notify : showNotification; // TASK 756
    setupSelectionTools(svg, state);
    setupDrawingTools(svg, state);
    watchTextOutlines(state, { notify: hostNotify }); // TASK 845
    // TASK 1051: every delete, undo and redo ends with the hover dropped from what is gone; TASK 1058 (F-5): and an entered group that is gone left
    state.addHistoryListener(() => { dropStaleHover(state); leaveRemovedGroup(state); });
    setupConstraintTools(svg, state);
    setupBezierTool(svg, state);
    try { setupBreakTool(svg, state); } catch(_) {}  // TRACE-1
    try { setupTrimTool(svg, state);  } catch(_) {}  // TRACE-1
    setupFilletTool(svg, state);
    setupPanZoom(svg, state);
    setupDimensionTool(svg, state);
    setupNumericInput(svg, state);
    setupNotifications();
    try { initCursors(); } catch(e) { console.error('Failed to init cursors:', e); }
    try { setupLiveDimensionInput(); } catch(e) { console.error('Failed to init live dim:', e); }
    
    // Apply initial zoom: 50 pixels per unit
    // Only apply if view is at default large scale (e.g. > 400) to avoid compounding on reloads
    if (state.view && state.view.w > 400) {
        try { 
            const r = svg.getBoundingClientRect();
            if (r.width > 0 && r.height > 0) {
                state.view.w = r.width / 50; // 50px per unit
                updateViewBox(svg, state.view);
            }
        } catch(_) {}
    }

    setupEventListeners(svg, state);
    setupKeyboardShortcuts(state, opts);

    // GRIEVANCE-1: keep the viewBox aspect synced to the canvas ELEMENT on ANY size change. updateViewBox
    // only ran at init/zoom/pan; SketchStudio also had a window-resize handler but Shaper had NONE, and
    // neither catches an ELEMENT-only resize (a docked side-panel opening / drag-resizing the canvas, a tab
    // show/hide). A stale viewBox aspect leaves the render correct (preserveAspectRatio=meet) but makes
    // screenToWorld (independent scaleX/scaleY, no centering) read the wrong world point -> the cursor
    // offset. DECLARE the invariant in ONE shared place: a ResizeObserver on the canvas svg here in
    // setupInput, so BOTH hosts get it. ADDITIVE - a superset of Studio's window handler (kept). Guards a
    // zero-size (hidden-tab) rect; the initial observe() fire also syncs the aspect at load.
    try {
      if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(() => {
          try {
            const r = svg.getBoundingClientRect();
            if (!(r.width > 0 && r.height > 0)) return; // hidden / not yet laid out
            updateViewBox(svg, state.view);
            if (state.lastMouse) {
              document.dispatchEvent(new CustomEvent('panzoom:viewportChanged', {
                detail: { screenX: state.lastMouse.x, screenY: state.lastMouse.y }
              }));
            }
          } catch (_) { }
        });
        ro.observe(svg);
      }
    } catch (_) { }

    // Dev helper: concise snap logger similar to 'ug log' for quick debugging
    try {
        if (typeof window !== 'undefined') {
            window.ug = window.ug || {};
            window.ug.snap = {
                log: function() {
                    // Build a safe summary and return it so the console call shows a value
                    const s = {
                        activeSnap: (state && state.activeSnap) ? { type: state.activeSnap.type, targetId: state.activeSnap.targetId, isLocked: state.activeSnap.isLocked, pt: state.activeSnap.pt ? { x: state.activeSnap.pt.x, y: state.activeSnap.pt.y } : null } : null,
                        snapTarget: (state && state.snapTarget) ? { type: state.snapTarget.type, targetId: state.snapTarget.targetId, isLocked: state.snapTarget.isLocked } : null,
                        mouse: (state && state.lastMouse) ? { x: state.lastMouse.x, y: state.lastMouse.y } : null
                    };
                    // Use console.log directly (no swallowing) so errors surface in DevTools
                    dbg.log('snap','[ug.snap]', s);
                    return s;
                },
                start: function(ms = 1000) { if (this._id) return; this._id = setInterval(() => { try { this.log(); } catch (err) { console.error('[ug.snap] interval error', err); } }, ms); },
                stop: function() { if (this._id) { clearInterval(this._id); this._id = null; } }
            };

            window.ug.debug = window.ug.debug || {};
            window.ug.debug.fixed = {
                logSelection: function() {
                    const selJ = state.selectedJoints ? Array.from(state.selectedJoints) : [];
                    const selS = state.selectedShapes ? Array.from(state.selectedShapes) : [];
                    const joints = selJ.map(id => {
                        const j = state.joints.get(id);
                        return { id, fixed: !!(j && j.fixed), x: j ? j.x : null, y: j ? j.y : null };
                    });
                    const shapes = selS.map(id => {
                        const s = state.shapes.find(x => x.id === id);
                        if (!s || !s.joints) return { id, fixed: false, joints: [] };
                        const fixed = s.joints.every(jid => {
                            const j = state.joints.get(jid);
                            return !!(j && j.fixed);
                        });
                        return { id, type: s.type, fixed, joints: s.joints.slice() };
                    });
                    const out = { joints, shapes };
                    dbg.log('debug', '[ug.debug.fixed] selection', out);
                    return out;
                },
                logAll: function() {
                    const all = [];
                    for (const [id, j] of state.joints) {
                        all.push({ id, fixed: !!j.fixed, x: j.x, y: j.y });
                    }
                    dbg.log('debug', '[ug.debug.fixed] all joints', all);
                    return all;
                }
            };

            window.ug.debug.dof = {
                logAll: function() {
                    const activeConstraints = (state.constraints || []).filter(c => !c.isDriven && !c.driven);
                    const res = analyzeConstraintStatus({ joints: state.joints, shapes: state.shapes, constraints: activeConstraints, groups: state.groups, enteredGroupId: state.enteredGroupId });
                    const out = [];
                    for (const [id, j] of state.joints) {
                        const dof = res.jointDOFs && res.jointDOFs.has(id) ? res.jointDOFs.get(id) : 2;
                        out.push({ id, dof, fixed: !!j.fixed, x: j.x, y: j.y });
                    }
                    dbg.log('debug', '[ug.debug.dof] all joints', out);
                    return out;
                },
                logSelection: function() {
                    const activeConstraints = (state.constraints || []).filter(c => !c.isDriven && !c.driven);
                    const res = analyzeConstraintStatus({ joints: state.joints, shapes: state.shapes, constraints: activeConstraints, groups: state.groups, enteredGroupId: state.enteredGroupId });
                    const sel = state.selectedJoints ? Array.from(state.selectedJoints) : [];
                    const out = sel.map(id => {
                        const j = state.joints.get(id);
                        const dof = res.jointDOFs && res.jointDOFs.has(id) ? res.jointDOFs.get(id) : 2;
                        return { id, dof, fixed: !!(j && j.fixed), x: j ? j.x : null, y: j ? j.y : null };
                    });
                    dbg.log('debug', '[ug.debug.dof] selection', out);
                    return out;
                }
            };
        }
    } catch (err) { console.error('[ug.snap] attach error', err); }
}

// The grid intersection nearest the pointer (world gx, gy) and its screen distance from the pointer.
function nearestGridPoint(svg, e) {
    const w = screenToWorld(svg, e.clientX, e.clientY);
    const { GRID_SIZE } = gridSpacing(docUnit(), { GRID_SIZE: Number(SettingsManager.get('GRID_SIZE') || SettingsManager.getDefault('GRID_SIZE')), GRID_MAJOR_STEP: Number(SettingsManager.get('GRID_MAJOR_STEP') || SettingsManager.getDefault('GRID_MAJOR_STEP')), INCH_GRID_DIVISIONS: SettingsManager.get('INCH_GRID_DIVISIONS'), INCH_GRID_MAJOR: SettingsManager.get('INCH_GRID_MAJOR') });
    const gx = Math.round(w.x / GRID_SIZE) * GRID_SIZE;
    const gy = Math.round(w.y / GRID_SIZE) * GRID_SIZE;
    const screenGrid = worldToScreen(svg, { x: gx, y: gy });
    return { gx, gy, dist: Math.hypot(e.clientX - screenGrid.x, e.clientY - screenGrid.y) };
}

// Helper: Centralized snap update logic
// TASK 577: the snap a tool gets. The tools that DRAW (a new shape's point) may snap to a locked or hidden sketch as a REFERENCE: the
// pointer lands on its place (a position-only snap) and binds to nothing, so no point is shared and no constraint ties the new shape to
// it. Every other tool (select, dimension, constraints, ...) searches only what is editable and visible.
// TASK 1034 (plan docs/INPUT-UNIFY-PLAN-1031.md 5.1): the tools that run in the tool session (#ui/tool-session.js), by their description. Their
// pointer, key and box input reaches them only through the translators (#ui/input-translate-*.js); the routing in front of them (pinch, middle
// button, menu target, the ignored right press, the snap, the pattern session, the transform box, the curve refusal) is the same as for every tool.
// The list grows by one tool per migration merge.
const SESSION_TOOLS = Object.freeze({ [TOOL_MODES.CIRCLE]: CIRCLE, [TOOL_MODES.ARC]: ARC });
const activeSession = (state) => (SESSION_TOOLS[state.currentTool] ? toolSession(state, SESSION_TOOLS[state.currentTool]) : null);
const pointerTranslator = (e) => (e.pointerType === 'touch' ? touchTranslator : desktopTranslator);   // the device's translator

const DRAW_SNAP_TOOLS = [TOOL_MODES.LINE, TOOL_MODES.RECT, TOOL_MODES.SLOT, TOOL_MODES.CIRCLE, TOOL_MODES.ARC, TOOL_MODES.POLYGON, TOOL_MODES.TEXT];
// TASK 845: a snap onto a TEXT's letter (its point or its curve: textOutline) is a POSITION only for a drawing tool, as a locked sketch's is: the point
// lands there, nothing ties it (a letter takes no constraint: #core/text.js; the text's anchor is no letter and binds as any point does)
const onTextLetter = (state, snap) => !!snap && (snap.type === 'joint' ? !!(state.joints.get(snap.targetId) || {}).textOutline : !!(snap.shape && snap.shape.textOutline));
function toolSnap(state, svg, pt, excludeIds, boost, otherSketch = false) {
    const shapes = pickableShapes(state);
    const picked = pickScene(state, shapes);
    const scene = otherSketch ? otherSketchScene(state, picked) : (ACTIVE_SKETCH_SNAP_TOOLS.includes(state.currentTool) ? activeSketchScene(state, picked) : picked);
    if (!DRAW_SNAP_TOOLS.includes(state.currentTool)) return findSnap(scene.joints, scene.shapes, svg, pt, excludeIds, false, false, boost, constraintToolPicks(state)); // TASK 1020: what the tool takes
    const snap = findSnap(state.joints, shapes, svg, pt, excludeIds, false, false, boost);
    return snapIsInert(scene.inert, snap) || onTextLetter(state, snap) ? asPositionSnap(snap) : snap;
}

function updateSnapTarget(e, svg, state) {
    const isTouch = e.isTouch || e.pointerType === 'touch';
    const snapBoost = snapBoostFor(isTouch);

    // Determine if we need snap (active operation) or just hover (idle)
    const isDrawingTool = [TOOL_MODES.LINE, TOOL_MODES.RECT, TOOL_MODES.SLOT, TOOL_MODES.CIRCLE, TOOL_MODES.ARC, TOOL_MODES.POLYGON, TOOL_MODES.DIMENSION, TOOL_MODES.TEXT, TOOL_MODES.BEZIER].includes(state.currentTool); // TASK 845: the Text tool's anchor snaps; TASK 872: the Bezier pen's anchors
    // BUG-1: a box-select MARQUEE must show ONLY the selection box — never a snap/coincident glyph. The marquee sets
    // state.active.type='marquee' (with NO state.drag), which would otherwise make needsSnap true → a leaked snapTarget
    // → the renderer's icon-coincident near a line. A marquee is NOT a drag-to-snap op, so exclude it.
    const isMarquee = !!(state.active && state.active.type === 'marquee');
    const needsSnap = !isMarquee && !!(state.drag || state.active || state.placingConstraint || isDrawingTool);
    
    if (needsSnap) {
        // ACTIVE OPERATION: Compute snap targets for magnetic attraction
        const baseExclude = (state.drag && state.drag.jointIds) ? state.drag.jointIds : [];
        const excludeSet = new Set(baseExclude);
        if (baseExclude.length) {
            // UX-03: an arc's dragged endpoint must never snap-weld onto its own opposite endpoint (nor anything coincident with it).
            const baseSet = new Set(baseExclude);
            for (const s of (state.shapes || [])) {
                if (!s || s.type !== 'arc' || !Array.isArray(s.joints) || s.joints.length < 3) continue;
                const d1 = baseSet.has(s.joints[1]), d2 = baseSet.has(s.joints[2]);
                if (d1 === d2) continue;
                for (const jid of findCoincidentCluster(d1 ? s.joints[2] : s.joints[1], state.constraints)) excludeSet.add(jid);
            }
        }
        const excludeIds = Array.from(excludeSet);
        let snapResult = toolSnap(state, svg, { x: e.clientX, y: e.clientY }, excludeIds, snapBoost);
        
        // Explicitly check for origin snap if findSnap didn't return a joint.
        // This ensures the origin is always snappable even if findSnap logic skips it.
        // TASK 584: except for a drag that holds the origin itself (a joint coincident with it: its cluster includes j_origin), as findSnap.
        if ((!snapResult || snapResult.type !== 'joint') && state.joints.has('j_origin') && !excludeIds.includes('j_origin')) {
            const origin = state.joints.get('j_origin');
            const sOrigin = worldToScreen(svg, origin);
            const dOrigin = Math.hypot(e.clientX - sOrigin.x, e.clientY - sOrigin.y);
            if (dOrigin <= getMagnetThreshold('snap')) {
                snapResult = { type: 'joint', targetId: 'j_origin', pt: origin };
            }
        }
        
        // Check for constraints only when not dragging
        let hitConstraint = null;
        if (!state.drag) {
            hitConstraint = constraintAt(svg, state, e.clientX, e.clientY, isTouch); // THE constraint pick: a glyph's drawn icon, else a dimension's label (task 603)
        }

        const isDrawing = isDrawingTool;
        const isDimensioning = state.currentTool === TOOL_MODES.DIMENSION;

        let target = null;
        if (isDrawing || isDimensioning) {
            // Drawing/Dimension tools: prioritize geometry over constraints
            if (snapResult) target = snapResult;
            else if (hitConstraint) target = { type: 'constraint', constraint: hitConstraint, pt: Array.isArray(hitConstraint.glyphPos) ? hitConstraint.glyphPos[0] : hitConstraint.glyphPos };
        } else {
            // Select mode: prefer constraints, then geometry
            if (hitConstraint) target = { type: 'constraint', constraint: hitConstraint, pt: Array.isArray(hitConstraint.glyphPos) ? hitConstraint.glyphPos[0] : hitConstraint.glyphPos };
            else if (snapResult) target = snapResult;
        }

        // GRID SNAP FALLBACK: If no geometry/constraint snap, check for grid intersection. TASK 1161: not for the Dimension tool: none of its picks
        // takes a grid point, and its dot stayed drawn on empty ground after a finger lifted (the owner's "point inserted").
        if (!target && !isDimensioning) {
            const { gx, gy, dist } = nearestGridPoint(svg, e);
            if (dist <= getMagnetThreshold('grid')) {
                target = { type: 'grid', pt: { x: gx, y: gy } };
            }
        }

        // AXIS SNAP (task 537): the point stays free ALONG the axis, and still obeys the grid there: when a grid line crosses
        // the axis within the grid magnet's reach, the point lands on that crossing (coordinate across the axis stays exactly 0).
        if (target && AXIS_SNAP_TARGETS[target.type]) {
            const { gx, gy } = nearestGridPoint(svg, e);
            const across = AXIS_SNAP_TARGETS[target.type].across;
            const onAxis = { x: gx, y: gy }; onAxis[across] = 0;
            const screenOnAxis = worldToScreen(svg, onAxis);
            const along = across === 'y' ? Math.abs(e.clientX - screenOnAxis.x) : Math.abs(e.clientY - screenOnAxis.y);
            if (along <= getMagnetThreshold('grid') && Math.hypot(e.clientX - screenOnAxis.x, e.clientY - screenOnAxis.y) <= getMagnetThreshold('snap')) target = Object.assign({}, target, { pt: onAxis, x: onAxis.x, y: onAxis.y });
        }

        if (target) {
            const pt = target.pt ? target.pt : (target.x !== undefined && target.y !== undefined ? { x: target.x, y: target.y } : null);
            const screenSnap = pt ? worldToScreen(svg, pt) : null;
            const dist = screenSnap ? Math.hypot(e.clientX - screenSnap.x, e.clientY - screenSnap.y) : Infinity;
            
            // HYSTERESIS: If we are already snapped to this target, widen the threshold
            // to prevent flickering/loss on micro-movements (jitter).
            let useHysteresis = false;
            if (state.activeSnap && state.activeSnap.isLocked) {
                const prevId = state.activeSnap.targetId || state.activeSnap.id || (state.activeSnap.shape && state.activeSnap.shape.id);
                const currId = target.targetId || target.id || (target.shape && target.shape.id);
                if (prevId && currId && prevId === currId) useHysteresis = true;
            }

            const isLocked = isWithinMagnet(dist, 'snap', useHysteresis);
            if (isLocked) {
                const tId = target.targetId || target.id || (target.shape ? target.shape.id : null) || null;
                state.snapTarget = Object.assign({}, target, {
                    targetId: tId,
                    id: tId, // Ensure id is present for consumers expecting it (like applySnapConstraint)
                    pt: pt,
                    isLocked: true
                });
                // TRACK HISTORY: Save valid snap for recovery on jittery release
                state.lastLockedSnap = state.snapTarget;
                state.lastLockedTime = Date.now();
            } else {
                state.snapTarget = null;
            }
        } else {
            state.snapTarget = null;
        }

        // The snap the cursor shows: the click reads it here, and Enter in a value box reads it through base-tool `shownSnap` (TASK 1033, X-01: it was
        // copied onto state.active.preview, which every tool's updatePreview rebuilds on the same move, so Enter never saw it).
        state.activeSnap = state.snapTarget;
    } else {
        // IDLE: No snap needed, just clear snap state
        state.snapTarget = null;
        state.activeSnap = null;
    }

    // Unified magnifier update — always runs after snap state is fresh
    try { updateMagnifier(svg, state); } catch(_) { }
}


// TASK 1030 (I-19): the panels a press into keeps the keyboard focus in (the user went there on purpose)
const FOCUS_KEEPING_PANELS = '.sk-pwin, .sk-browser';
// ... and the bar a press on gives the keyboard back to the value box being typed in
const FOCUS_RETURNING_BARS = '.sk-footer';

// TASK 1030 (I-17): the right button reaches only the Select tool (and the menus above); every other tool ignores its press and release.
const rightPressIgnored = (e, state) => e.button === 2 && state.currentTool !== TOOL_MODES.SELECT;

function handlePointerDown(e, svg, state) {
    e.preventDefault();
    try { svg.setPointerCapture(e.pointerId); } catch (_) {}

    // Apply touch offset to pointerdown so selection/snap/drag use same virtual coordinates
    let screenX = e.clientX, screenY = e.clientY;
    if (e.pointerType === 'touch') screenY += TOUCH_OFFSET_Y;
    const isTouch = e.pointerType === 'touch';
    state.lastMouse = { x: screenX, y: screenY };
    const w = screenToWorld(svg, screenX, screenY);

    // Two-finger touch gestures (pinch/pan) should take priority over tool actions. TASK 753: a second finger during a transform-box handle
    // gesture cancels it (the group goes back) and pinches / pans as always.
    if (isTouch) {
        try { if (handlePanZoomPointerDown(e, svg, state)) { cancelTransformGesture(state); return true; } } catch (_) { }
    }

    // Navigation Priority: Middle Mouse Button always pans, regardless of active tool
    if (e.button === 1) {
        if (handlePanZoomPointerDown(e, svg, state)) return true;
    }

    // Right-click opens the context menu (select / dimension tools): consume the press so it neither drags nor
    // reselects; the menu itself opens from the contextmenu event.
    if (e.button === 2 && (state.currentTool === TOOL_MODES.SELECT || state.currentTool === TOOL_MODES.DIMENSION) && pickContextTarget(svg, state, e)) return true;
    // TASK 1030 (I-17): in every other tool a right press is never a left press: it places, picks and completes nothing (a pending pick stays).
    // Line: it ends the chain, a typed length committed first (rightClickLine, TASK 1028 B-05).
    if (rightPressIgnored(e, state)) {
        if (state.currentTool === TOOL_MODES.LINE) rightClickLine(svg, state);
        return true;
    }

    // Update snap target using virtual pointer coords
    try { updateSnapTarget({ clientX: screenX, clientY: screenY, isTouch }, svg, state); } catch(_) { state.snapTarget = null; }

    // Debug: log full hit-detection and snap decision for pointerdown (safe fields only)
    try{
        const inputVerbose = (typeof window !== 'undefined' && window.ug && window.ug.debug && window.ug.debug.verboseInputLogs) ? true : false;
        if(inputVerbose){ dbg.log('joints', '[input-manager] hit detection', { snapTarget: state.snapTarget ? { type: state.snapTarget.type, targetId: state.snapTarget.targetId, isLocked: state.snapTarget.isLocked } : null, jointCount: state.joints ? state.joints.size : 0, shapeCount: state.shapes ? state.shapes.length : 0, constraintCount: state.constraints ? state.constraints.length : 0 }); }
    }catch(_){ }


    // Determine whether the current snap is within locking distance (visual lock)
    if (state.snapTarget && state.snapTarget.pt) {
        try {
            const screenPt = worldToScreen(svg, state.snapTarget.pt);
            const dist = Math.hypot(screenX - screenPt.x, screenY - screenPt.y);
            state.snapTarget.isLocked = isWithinMagnet(dist, 'snap');
        } catch (_) {
            state.snapTarget.isLocked = false;
        }
    } else if (state.snapTarget) {
        // If no explicit pt (e.g., some constraint glyphs), mark as not locked
        state.snapTarget.isLocked = false;
    }

    // activeSnap is now managed by updateSnapTarget based on active operations

    // Backward-compatible hit objects for existing handlers
    // NOTE: For pointerdown we must run hit-detection directly because updateSnapTarget
    // may clear snap state when idle. Use findSnap() like the hover manager so clicks
    // detect shapes even when not in active snap mode. Fall back to state.snapTarget
    // only if findSnap didn't return anything.
    let hitJoint = null;
    let hitShape = null;
    let clickSnap = null;
    try {
        // If the user already has a LOCKED snap from hovering (the magnetic
        // visual indicator that locks within SNAP_MAGNETISM px), honor it
        // over a fresh findSnap. Otherwise rapid hover-lock → click sequences
        // can lose the lock to a geometrically-closer entity at the exact
        // click pixel.
        if (state.snapTarget && state.snapTarget.isLocked) {
            clickSnap = state.snapTarget;
            if (state.snapTarget.type === 'joint') {
                const jid = state.snapTarget.targetId;
                hitJoint = { id: jid, j: state.joints.get(jid) };
            } else if (state.snapTarget.type === 'line' || state.snapTarget.type === 'shape' || state.snapTarget.type === 'midpoint') {
                hitShape = { shape: state.snapTarget.shape, pt: state.snapTarget.pt };
            }
        }
        // A LOCKED axis snap (task 537) is kept as is: it carries the grid-aligned point and the lock a drawing tool's
        // first point needs (a fresh findSnap below would return the bare, unlocked candidate).
        const keepLockedAxisSnap = !!(clickSnap && AXIS_SNAP_TARGETS[clickSnap.type]);
        if (!hitJoint && !hitShape && !keepLockedAxisSnap) {
            // TASK 1069 (BUG-526, owner ruling 2026-11-29): while a dimension is being placed, a press is its DROP unless it is ON another curve or
            // point within the mouse reach: its second pick takes no touch boost (the boost made the origin / an axis 40 px away a pick, so a
            // finger's drop turned the length into an angle or a point-to-line distance). Every other touch pick keeps the boosted reach.
            const snapBoost = snapBoostFor(isTouch && !isDimensionPlacing(state));
            clickSnap = toolSnap(state, svg, { x: screenX, y: screenY }, [], snapBoost);
            if (clickSnap) {
                if (clickSnap.type === 'joint') {
                    const jid = clickSnap.targetId;
                    hitJoint = { id: jid, j: state.joints.get(jid) };
                } else if (clickSnap.type === 'line' || clickSnap.type === 'shape' || clickSnap.type === 'midpoint') {
                    hitShape = { shape: clickSnap.shape, pt: clickSnap.pt || { x: clickSnap.x, y: clickSnap.y } };
                }
            } else if (state.snapTarget) {
                clickSnap = state.snapTarget; // Unlocked-snapTarget fallback
                if (state.snapTarget.type === 'joint') {
                    const jid = state.snapTarget.targetId;
                    hitJoint = { id: jid, j: state.joints.get(jid) };
                } else if (state.snapTarget.type === 'line' || state.snapTarget.type === 'shape' || state.snapTarget.type === 'midpoint') {
                    hitShape = { shape: state.snapTarget.shape, pt: state.snapTarget.pt };
                }
            }
        }
    } catch (err) {
        console.error('[DEBUG input-manager] findSnap error:', err);
        // Fallback to existing snapTarget if findSnap fails for any reason
        if (state.snapTarget) {
            clickSnap = state.snapTarget;
            if (state.snapTarget.type === 'joint') {
                const jid = state.snapTarget.targetId;
                hitJoint = { id: jid, j: state.joints.get(jid) };
            } else if (state.snapTarget.type === 'line' || state.snapTarget.type === 'shape' || state.snapTarget.type === 'midpoint') {
                hitShape = { shape: state.snapTarget.shape, pt: state.snapTarget.pt };
            }
        }
    }

    // TASK 660: Offset and Mirror (task 658: and the pattern tools) found nothing in the ACTIVE sketch: a curve of another visible, unlocked sketch within reach is what the tool warns about
    let otherShape = null;
    if (!hitJoint && !hitShape && ACTIVE_SKETCH_SNAP_TOOLS.includes(state.currentTool)) {
        const other = toolSnap(state, svg, { x: screenX, y: screenY }, [], snapBoostFor(isTouch), true);
        otherShape = other && (other.shape || (other.type === 'joint' ? state.shapes.find((s) => !s.reference && s.joints.includes(other.targetId) && !inActiveSketch(state, s)) : null)) || null; // an end point of that curve: the curve
    }

    // Use virtual coords for constraint hit-testing as well
    let hitConstraint = null;
    try { hitConstraint = constraintAt(svg, state, screenX, screenY, isTouch); } catch(_) { hitConstraint = null; }

    // TASK 658: while a pattern dialog is open (its tool, or an edit from a label under Select) its canvas picks come first
    if (patternSessionOpen() && handlePatternPointerDown(e, svg, state, hitJoint, hitShape, otherShape)) return true;

    // TASK 753: the selected / hovered group's transform box (#ui/transform-box.js): a press on a padlock, the rotate handle or a corner is the
    // box's (its handles lie off the geometry, where a press would otherwise pan)
    if (transformBoxPointerDown(e, svg, state, hostNotify)) return true;

    // If clicking empty canvas while in SELECT or PAN, begin panning immediately
    if (!hitJoint && !hitShape && !hitConstraint && (state.currentTool === TOOL_MODES.SELECT || state.currentTool === TOOL_MODES.PAN)){
        const ph = handlePanZoomPointerDown(e, svg, state);
        if(ph) return true;
    }

    // TASK 762: a press on the BODY of a curve whose kind the tool has no maths for (#core/curve-kinds.js CURVE_REFUSALS: a Bezier for Trim, Break,
    // Fillet, Dimension and the constraint tools) is refused with the reason, the tool kept, nothing changed. (A dimension being placed, or a glyph / label under the pointer, takes the press.)
    // TASK 845: and a press on a TEXT's letter, its curve or its point (marked textOutline: the uses #core/curve-kinds.js TEXT_OUTLINE_REFUSALS lists)
    const refusedOn = hitConstraint || state.placingConstraint ? null : (!hitJoint && hitShape && hitShape.shape) ? hitShape.shape : (hitJoint && hitJoint.j && hitJoint.j.textOutline ? hitJoint.j : null);
    const refused = refusedOn ? curveRefusal(refusedOn, state.currentTool) : null;
    if (refused) { showNotification(refused, 'warning'); return true; }

    let handled = false;
    const session = activeSession(state);
    // Since TOUCH_OFFSET_Y is 0, pass the original PointerEvent `e` directly to preserve prototype properties like pointerId and shiftKey
    if (session) handled = pointerTranslator(e).down(e, state, session, clickSnap || state.snapTarget, w); // TASK 1034: the click's snap, as for every drawing tool
    else switch (state.currentTool) {
        case TOOL_MODES.SELECT:
            handled = handleSelectionPointerDown(e, svg, state, hitJoint, hitShape, hitConstraint);
            break;
        case TOOL_MODES.DIMENSION:
            handled = handleDimensionPointerDown(e, svg, state, hitJoint, hitShape, hitConstraint);
            break;
        case TOOL_MODES.LINE:
        case TOOL_MODES.RECT:
        case TOOL_MODES.SLOT:
        case TOOL_MODES.POLYGON:
            // Use fresh clickSnap (from findSnap) instead of possibly-stale state.snapTarget
            handled = handleDrawingPointerDown(e, svg, state, clickSnap || state.snapTarget, w);
            break;
        case TOOL_MODES.BEZIER:
            handled = handleBezierPointerDown(e, svg, state, clickSnap || state.snapTarget, w);
            break;
        case TOOL_MODES.TEXT: // TASK 845: the anchor where the press is (snapped like a drawing tool's point), then the editor
            handled = handleTextPointerDown(e, svg, state, clickSnap || state.snapTarget, w, hostNotify);
            break;
        case TOOL_MODES.BREAK:  // TRACE-1
            try { handled = handleBreakPointerDown(e, svg, state, state.view); } catch(_) {}
            break;
        case TOOL_MODES.TRIM:   // TRACE-1
            try { handled = handleTrimPointerDown(e, svg, state, state.view); } catch(_) {}
            break;
        case TOOL_MODES.FILLET:
            handled = handleFilletPointerDown(e, svg, state, state.view);
            break;
        case TOOL_MODES.MIRROR: // TASK 585: the objects, then the mirror line (a click on nothing pans)
            handled = handleMirrorPointerDown(e, svg, state, hitJoint, hitShape, otherShape);
            break;
        case TOOL_MODES.OFFSET: // TASK 650: a curve picks its chain; a press elsewhere pans (a click there sets the side, on release)
            handled = handleOffsetPointerDown(e, svg, state, hitShape, otherShape);
            break;
        case TOOL_MODES.CLOSE_PATH: // TASK 760: a curve (or its end point) closes its chain; a press elsewhere pans
            handled = handleClosePathPointerDown(e, state, hitJoint, hitShape, otherShape, hostNotify);
            break;
        case TOOL_MODES.COINCIDENT:
        case TOOL_MODES.HORIZONTAL_VERTICAL:
        case TOOL_MODES.PARALLEL:
        case TOOL_MODES.PERPENDICULAR:
        case TOOL_MODES.COLLINEAR:
        case TOOL_MODES.TANGENT:
        case TOOL_MODES.EQUAL:
        case TOOL_MODES.MIDPOINT:
        case TOOL_MODES.SYMMETRIC:
            // TASK 1005 (B-15, owner ruling turn 3741): constraint tools stay active after every use or refusal; only Esc or picking another tool exits.
            handled = handleConstraintPointerDown(e, svg, state, hitJoint, hitShape, hitConstraint);
            break;
    }

    if (!handled) handled = handlePanZoomPointerDown(e, svg, state);
    return handled; 
}

function handlePointerMove(e, svg, state) {
        if (patternSessionOpen() && handlePatternPointerMove(e, svg)) return true; // TASK 658: a pattern arrow drag
        // If a pan is active, let pan-zoom handle movement regardless of tool
        try{
            if(handlePanZoomPointerMove(e, svg, state)) return true;
        }catch(_){ }
        e.preventDefault();
    if (state.drag && state.drag.type === DRAG_TYPES.TRANSFORM) return transformBoxPointerMove(e, svg, state); // TASK 753: a box handle dragged
    // Apply unified touch offset: keep the preview above the finger
    let screenX = e.clientX, screenY = e.clientY;
    if (e.pointerType === 'touch') screenY += TOUCH_OFFSET_Y;
    const isTouch = e.pointerType === 'touch';
    state.lastMouse = { x: screenX, y: screenY };
    const w = screenToWorld(svg, screenX, screenY);

    // Keep the snap target updated consistently while moving (use shifted coords)
    try { updateSnapTarget({ clientX: screenX, clientY: screenY, isTouch }, svg, state); } catch(_) { state.snapTarget = state.snapTarget || null; }

    // Note: magnifier visibility is now owned by updateSnapTarget via updateMagnifier

    // Backward-compatible hit objects for handlers
    // When ACTIVE (snap mode): use snapTarget for hit detection
    // When IDLE (hover mode): compute separate hit detection
    let hitJoint = null;
    let hitShape = null;
    
    const needsSnap = !!(state.drag || state.active || state.placingConstraint);
    
    if (needsSnap && state.snapTarget) {
        // ACTIVE: Use snap target
        if (state.snapTarget.type === 'joint') {
            const jid = state.snapTarget.targetId; 
            hitJoint = { id: jid, j: state.joints.get(jid) };
        } else if (state.snapTarget.type === 'line' || state.snapTarget.type === 'shape') {
            hitShape = { shape: state.snapTarget.shape, pt: state.snapTarget.pt };
        }

        // Keep `state.activeSnap` in sync during pointer moves so render/logic read same source
        state.activeSnap = state.snapTarget || null;
    }

    // Only update hover when idle (no active snap/drag), otherwise active tools manage hover via snapTarget
    if (!needsSnap) {
        try { updateHover(svg, screenX, screenY, state); } catch(_) { }
    }

    // EDGE PANNING CHECK
    const isDragging = !!state.drag;
    const isDrawing = state.active && (state.currentTool === TOOL_MODES.LINE || state.currentTool === TOOL_MODES.RECT || state.currentTool === TOOL_MODES.SLOT || state.currentTool === TOOL_MODES.CIRCLE || state.currentTool === TOOL_MODES.ARC || state.currentTool === TOOL_MODES.POLYGON || state.currentTool === TOOL_MODES.DIMENSION);
    
    if (isDragging || isDrawing) {
        const rect = svg.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const w = rect.width;
        const h = rect.height;
        
        let dx = 0;
        let dy = 0;
        const marginX = w * EDGE_MARGIN_PCT;
        const marginY = h * EDGE_MARGIN_PCT;
        
        if (x < marginX) dx = -1;
        else if (x > w - marginX) dx = 1;
        
        if (y < marginY) dy = -1;
        else if (y > h - marginY) dy = 1;
        
        if (dx !== 0 || dy !== 0) {
            if (edgePanDirection.x !== dx || edgePanDirection.y !== dy) {
                edgePanDirection = { x: dx, y: dy };
                if (!edgePanFrame) {
                    edgePanStartTime = Date.now();
                    edgePanFrame = requestAnimationFrame(() => edgePanLoop(svg, state));
                }
            }
        } else {
            stopEdgePan();
        }
    } else {
        stopEdgePan();
    }

    
    let handled = false;
    const session = activeSession(state);
    // Pass original PointerEvent to preserve prototype-backed properties
    if (session) handled = pointerTranslator(e).move(e, state, session, w); // TASK 1034
    else switch (state.currentTool) {
        case TOOL_MODES.SELECT: handled = handleSelectionPointerMove(e, svg, state); break;
        case TOOL_MODES.DIMENSION: handled = handleDimensionPointerMove(e, svg, state, w); break;
        case TOOL_MODES.LINE:
        case TOOL_MODES.RECT:
        case TOOL_MODES.SLOT:
        case TOOL_MODES.POLYGON: 
            handled = handleDrawingPointerMove(e, svg, state, w); 
            if (state.currentTool === TOOL_MODES.RECT) {
                // Always update preview to respect locked dimensions (phantom rect) even if inputs are hidden
                updateLiveRectPreview(svg, state);
            }
            break;
        case TOOL_MODES.BEZIER: handled = handleBezierPointerMove(e, svg, state, w); break;
        case TOOL_MODES.BREAK:  // TRACE-1
            try { handleBreakPointerMove(e, svg, state, state.view); handled = true; } catch(_) {} break;
        case TOOL_MODES.TRIM:   // TRACE-1
            try { handleTrimPointerMove(e, svg, state, state.view); handled = true; } catch(_) {} break;
        case TOOL_MODES.FILLET:
            handleFilletPointerMove(e, svg, state, state.view); handled = true; break;
        case TOOL_MODES.OFFSET: // TASK 650: the side follows the cursor; a pan started on empty canvas keeps panning
            handleOffsetPointerMove(e, svg); handled = handlePanZoomPointerMove(e, svg, state); break;
        default: handled = handlePanZoomPointerMove(e, svg, state);
    }
    return handled; 
}

function handlePointerUp(e, svg, state) {
    e.preventDefault();
    stopEdgePan();
    if (rightPressIgnored(e, state)) return true; // TASK 1030 (I-17): its release neither (handlePointerDown)
    const wasDragging = state.drag !== null;

    // Allow pinch/pan gestures to clean up before tool-specific pointer-up logic
    if (e.pointerType === 'touch') {
        try { if (handlePanZoomPointerUp(e, svg, state)) return true; } catch (_) { }
    }
    if (patternSessionOpen() && handlePatternPointerUp(e)) return true; // TASK 658: a pattern arrow drag ends (the dialog stays; after the finger's pan-zoom bookkeeping)
    if (state.drag && state.drag.type === DRAG_TYPES.TRANSFORM) { // TASK 753: a box handle released (the transform runs, or a click opens the typed value)
        transformBoxPointerUp(e, svg, state);
        if (typeof svg.hasPointerCapture === 'function' && svg.hasPointerCapture(e.pointerId)) svg.releasePointerCapture(e.pointerId);
        return true;
    }

    // Apply touch offset to pointerup coords so finalization uses virtual coords too
    let screenX = e.clientX, screenY = e.clientY;
    if (e.pointerType === 'touch') screenY += TOUCH_OFFSET_Y;
    const w = screenToWorld(svg, screenX, screenY);

    // RECOVERY: If snap was lost just now (e.g. < 200ms ago), recover it.
    // This handles "release jitter" where the mouse slips slightly while clicking.
    // We apply this globally so ALL tools (Line, Rect, Select) benefit from sticky snapping.
    // A slip, not a move (task 546): the release must still be within the snap's release (hysteresis) distance of the lost
    // point. A fast drag AWAY from a snapped press point (press on the origin, flick, release in < 200 ms) is not jitter:
    // recovering there put the drag's end back on its start, so a polygon/circle got a zero radius and drew nothing.
    const lostSnapScreen = state.lastLockedSnap && state.lastLockedSnap.pt ? worldToScreen(svg, state.lastLockedSnap.pt) : null;
    const releaseIsSlip = !!lostSnapScreen && isWithinMagnet(Math.hypot(screenX - lostSnapScreen.x, screenY - lostSnapScreen.y), 'snap', true);
    if (!state.snapTarget && releaseIsSlip && (Date.now() - (state.lastLockedTime || 0) < 200)) {
        state.snapTarget = state.lastLockedSnap;
        state.activeSnap = state.snapTarget;
        try{ dbg.log('input', '[input-manager] recovered lost snap on pointerUp'); }catch(_){}
    }

    // FIX: Prioritize Pan/Zoom cleanup. 
    // If a pan operation is active (e.g. via MMB), we must catch the release event here 
    // before the active tool consumes it (and potentially ignores the button index).
    // EXCEPTION: If we are actively dragging geometry, we must allow the tool to handle the release
    // to ensure the drag is dropped (preventing sticky drag).
    const isGeometryDrag = state.drag && (
        state.drag.type === DRAG_TYPES.JOINT || 
        state.drag.type === DRAG_TYPES.CLUSTER || 
        state.drag.type === DRAG_TYPES.LINE || 
        state.drag.type === DRAG_TYPES.DIMENSION
    );

    if (!isGeometryDrag) {
        try {
            if (handlePanZoomPointerUp(e, svg, state)) return true;
        } catch (_) { }
    }

    // Note: updateMagnifier is driven from updateSnapTarget; force-hide on pointer-up below

    let handled = false;
    const session = activeSession(state);
    // Pass original PointerEvent so handlers receive pointerId and other prototype properties
    if (session) handled = pointerTranslator(e).up(e, state, session, state.snapTarget, w); // TASK 1034
    else switch (state.currentTool) {
        case TOOL_MODES.SELECT: handled = handleSelectionPointerUp(e, svg, state); break;
        case TOOL_MODES.DIMENSION: handled = handleDimensionPointerUp(e, svg, state); break;
        case TOOL_MODES.LINE:
        case TOOL_MODES.RECT:
        case TOOL_MODES.SLOT:
        case TOOL_MODES.POLYGON:
            if (state.currentTool === TOOL_MODES.LINE) dbg.log('input', '[input-manager] Line Tool PointerUp', { snap: state.snapTarget, isLocked: state.snapTarget && state.snapTarget.isLocked });
            const prevShapeCount = state.shapes ? state.shapes.length : 0;
            
            // If live dimensions are active, override the mouse position with the locked preview point
            const lockedW = (state.currentTool === TOOL_MODES.RECT) ? getLiveLockedPoint(state) : null;
            const effectiveW = lockedW || w;

            handled = handleDrawingPointerUp(e, svg, state, state.snapTarget, effectiveW, wasDragging); 
            if (state.currentTool === TOOL_MODES.RECT && state.shapes && state.shapes.length > prevShapeCount) {
                applyLiveRectConstraints(state);
            }
            if (state.currentTool === TOOL_MODES.RECT && !state.active) hideLiveInputs();
            break;
        case TOOL_MODES.BEZIER: handled = handleBezierPointerUp(e, svg, state, w); break;
        case TOOL_MODES.BREAK:  // TRACE-1
            try { handleBreakPointerUp(e, svg, state, state.view); } catch(_) {} break;
        case TOOL_MODES.TRIM:   // TRACE-1
            try { handleTrimPointerUp(e, svg, state, state.view); } catch(_) {} break;
        case TOOL_MODES.FILLET:
            handleFilletPointerUp(e, svg, state, state.view); break;
        case TOOL_MODES.OFFSET: handleOffsetPointerUp(e, svg); break; // TASK 650: a click / tap on the canvas sets the side
    }
    if (!handled) handled = handlePanZoomPointerUp(e, svg, state);
    // Force-hide magnifier on pointer up to ensure it doesn't persist after drag ends
    try {
        const { mag, magContent } = inputCtx.getMagEls ? inputCtx.getMagEls() : {};
        if (mag) mag.style.display = 'none';
        if (magContent) magContent.innerHTML = '';
    } catch(_) { }
    try { svg.releasePointerCapture(e.pointerId); } catch (_) {}
    return handled;
}

function setupEventListeners(svg, state) {
    dbg.log('input', '[input-manager] Attaching pointer listeners to svg', !!svg);
    if(!svg) return;
    setupOffsetTool({ exit: () => switchToTool(state, TOOL_MODES.SELECT) }); // TASK 667: Offset ends after OK (Fusion parity)
    setupPatternTool({ exit: () => switchToTool(state, TOOL_MODES.SELECT), canvas: () => svg }); // TASK 658: the pattern dialog's tool exit and canvas
        // TASK 562: touch and hold = the right-click menu. ONE detector (#ui/long-press.js) owns the hold on every browser: iOS Safari fires no
        // `contextmenu` for it and Android Chrome does (that one is swallowed in the contextmenu listener below, so the menu opens once).
        // While a finger on a context target (shape / joint / dimension, Select or Dimension tool) is still a hold candidate its moves are
        // not forwarded, so the press can neither start a drag / pan / marquee nor draw; once the finger leaves the slop circle the moves
        // flow as always. When the hold fires, the press the pointerdown started is cancelled (no drag, no half-picked dimension) and the
        // shared menu opens beside the finger. The release of a hold that fired is consumed here: it is not a click.
        let holdWasPlacing = false;
        let lastTouchAt = 0; // ms of the last touch pointer event: a `contextmenu` right after it belongs to the touch hold
        const endTouchPress = () => { touchPointerDown = false; lastTouchAt = Date.now(); clearHover(state); }; // TASK 1160: a finger hovers only while it is down: its lift or cancel leaves nothing lit (no pointer ever "leaves" after a lift)
        const hold = createLongPress({
            onFire: (x, y, down) => {
                if (!isActiveFn()) return;
                releaseHeldTouch(); // TASK 1030: a press still held back runs first (a hold is the press of ONE finger)
                if (state.drag && state.drag.type === DRAG_TYPES.TRANSFORM) { hold.cancel(); return; } // TASK 753: a finger on a transform-box handle is turning / scaling, never a hold (its release is its own)
                try { svg.releasePointerCapture(down.pointerId); } catch (_) { }
                state.drag = null; state.inference = null; state.snapTarget = null; state.activeSnap = null;
                resetSelectionState();
                stopEdgePan();
                if (!holdWasPlacing && isDimensionPlacing(state)) resetDimensionState(state); // a dimension this press half-picked
                try { updateMagnifier(svg, state); } catch (_) { }
                openContextMenuFor({ clientX: x, clientY: y, target: down.target, pointerType: 'touch' }, svg, state, { touch: true });
            },
        });
        // TASK 562 / 642: the green check-mark "Done" button does what Enter does, for any pointer type: it ends a Line chain
        // (finishLineChain) and, TASK 585, ends a Mirror step (mirrorDone). DONE_ACTIONS declares, per tool, when it shows and what it does.
        // Built on the first press of any pointer, so a host / test that never sees a press never gets the element.
        const DONE_ACTIONS = {
            [TOOL_MODES.LINE]: { open: () => !!state.active && state.active.mode === TOOL_MODES.LINE, done: () => finishLineChain(state), label: 'Finish the line chain',
                // a point the cursor does not move (see lineChainAnchor); Mirror has none, so it keeps the corner
                end: () => lineChainAnchor(state) },
            [TOOL_MODES.MIRROR]: { open: () => mirrorStep(state) !== null, done: () => finishMirrorStep(state), label: 'Mirror: next step' },
            // TASK 646: the open radius input; the check applies the fillet exactly as Enter does (commitFilletInput), beside the corner
            [TOOL_MODES.FILLET]: { open: filletInputOpen, enabled: filletInputValid, done: commitFilletInput, label: 'Apply the fillet', end: filletCornerPoint },
            // TASK 650: the open distance box; the check applies the offset exactly as Enter does (commitOffsetInput), beside the preview's anchor
            [TOOL_MODES.OFFSET]: { open: offsetInputOpen, done: commitOffsetInput, label: 'Apply the offset', end: offsetAnchorPoint },
            [TOOL_MODES.SLOT]: { open: () => isSlotActive(state), done: () => finishSlotStep(svg, state), label: 'Finish the slot', end: () => slotAnchorPoint(state) },
        };
        // TASK 658: an open pattern dialog (its tool, or an edit from a label under any tool): the check does what its OK / Enter does
        const PATTERN_DONE = { open: patternDoneOpen, done: commitPattern, label: patternDoneLabel(), end: patternAnchorPoint };
        const doneAction = () => (isActiveFn() ? (patternSessionOpen() ? { ...PATTERN_DONE, label: patternDoneLabel() } : DONE_ACTIONS[state.currentTool] || null) : null);
        let doneButton = null;
        const syncDone = (e) => {
            if (!doneButton) {
                doneButton = createDoneButton({
                    svg,
                    isChainOpen: () => !!doneAction() && doneAction().open(),
                    enabled: () => { const a = doneAction(); return !!(a && (!a.enabled || a.enabled())); },
                    onDone: () => doneAction().done(),
                    label: () => doneAction().label,
                    anchor: () => { const a = doneAction(); const w = a && a.end && a.end(); return w ? worldToScreen(svg, w) : null; },
                    avoid: () => [...document.querySelectorAll(`.sk-dual-input, #liveDimSingleInput, #fillet-radius-input, #fillet-tool-overlay .fillet-handle, #offset-tool-overlay .offset-handle, #${OFFSET_INPUT_ID}, .${PATTERN_DIALOG_CLASS}, .${PATTERN_INLINE_CLASS}, #pattern-tool-overlay .pattern-handle`)].filter((el) => el.getClientRects().length > 0).map((el) => el.getBoundingClientRect()),
                });
            }
            // TASK 701: the press's points (down starts a new press): the check never appears under the finger whose click is still to come
            if (doneButton) doneButton.sync(e.pointerType === 'touch', { x: e.clientX, y: e.clientY, start: e.type === 'pointerdown' });
        };
        const holdTools = () => state.currentTool === TOOL_MODES.SELECT || state.currentTool === TOOL_MODES.DIMENSION;
        const runPointerDown = (e) => {
            syncDone(e);
            try{ handlePointerDown(e, svg, state); } catch(err){
                console.error('[input-manager] handlePointerDown error', err);
                showNotification("Input Error: " + err.message, "error");
            }
        };
        // TASK 1030 (I-21): a finger's press is held back until it is the press of ONE finger: the finger lifts, leaves the LONG_PRESS_SLOP circle,
        // or LONG_PRESS_MS pass (the hold's own window, #ui/long-press.js). A second finger in that time makes the gesture a pinch / pan: the held
        // press never reaches the tool (no point, no completed shape, no trim, no pick). The finger is known to the pinch at once. A finger on a tool's
        // drag arrow (Fillet / Offset / Pattern, #ui/drag-arrow-handle.js) is a drag of that arrow: its press is not held.
        // The fingers of a pinch / pan (every finger after the first, and a first finger whose held press was dropped) are the pinch's only: their
        // releases go to the pan / zoom alone, never to the tool as a click.
        let heldTouch = null; // { e, timer }
        // TASK 1160: a constraint tool's finger that left its hold-still circle before the hold timer: the pointer id, or null. Its pick is made where it LIFTS
        // (the owner's press-drag onto a highlighted point, then lift), by the very press a tap makes, with the lift's own coordinates; where it went down
        // is no pick (the drag has no other meaning with these tools: nothing pans or moves). A hold of LONG_PRESS_MS first still presses at the spot.
        let dragPick = null;
        const pinchFingers = new Set();
        function releaseHeldTouch() {
            const h = heldTouch;
            if (!h) return;
            heldTouch = null; clearTimeout(h.timer);
            runPointerDown(h.e);
        }
        const dropHeldTouch = () => { if (heldTouch) { clearTimeout(heldTouch.timer); heldTouch = null; } };
        svg.addEventListener('pointerdown', (e) => {
            dbg.log('input', '[input-manager] svg pointerdown', {x: e.clientX, y: e.clientY, target: e.target && e.target.nodeName});
            holdWasPlacing = isDimensionPlacing(state);
            if (e.pointerType === 'touch') {
                lastTouchAt = Date.now();
                touchPointerDown = e.isPrimary; // a second finger is a pinch / pan, not a draw
                if (!e.isPrimary) {
                    hold.cancel();
                    pinchFingers.add(e.pointerId);
                    if (dragPick !== null) { pinchFingers.add(dragPick); dragPick = null; } // a second finger: a pinch / pan, no pick
                    if (heldTouch) { pinchFingers.add(heldTouch.e.pointerId); dropHeldTouch(); }
                }
                else if (!dragArrowUnder(svg, { x: e.clientX, y: e.clientY }, true, snapBoostFor(true))) { // a finger on a drag arrow grabs it at once
                    e.preventDefault();
                    handlePanZoomPointerDown(e, svg, state);
                    heldTouch = { e, timer: setTimeout(releaseHeldTouch, LONG_PRESS_MS) };
                    if (isActiveFn() && holdTools() && pickContextTarget(svg, state, e)) hold.start(e);
                    return;
                }
            }
            runPointerDown(e);
        });
        svg.addEventListener('pointermove', (e) => {
            if (e.pointerType === 'touch' && (hold.fired && hold.pointerId === e.pointerId || hold.move(e))) { e.preventDefault(); return; }
            if (heldTouch && heldTouch.e.pointerId === e.pointerId) {
                if (Math.hypot(e.clientX - heldTouch.e.clientX, e.clientY - heldTouch.e.clientY) <= LONG_PRESS_SLOP) { e.preventDefault(); return; }
                if (CONSTRAINT_TOOLS.includes(state.currentTool)) { dragPick = heldTouch.e.pointerId; dropHeldTouch(); } // TASK 1160: the pick waits for the lift
                else releaseHeldTouch(); // the finger moves away: a one-finger press (a drag, a draw), from where it went down
            }
            try{ handlePointerMove(e, svg, state); } catch(err){ console.error('[input-manager] handlePointerMove error', err); }
        });
        svg.addEventListener('pointerup', (e) => {
            dbg.log('input', 'svg pointerup', {x: e.clientX, y: e.clientY});
            if (pinchFingers.delete(e.pointerId)) { // a pinch / pan finger lifts (TASK 1030, I-21)
                endTouchPress(); hold.cancel();
                e.preventDefault();
                handlePanZoomPointerUp(e, svg, state);
                if (svg.hasPointerCapture(e.pointerId)) svg.releasePointerCapture(e.pointerId);
                return;
            }
            if (heldTouch && heldTouch.e.pointerId === e.pointerId) releaseHeldTouch(); // a tap: its press, then its release
            else if (dragPick === e.pointerId) { dragPick = null; runPointerDown(e); } // TASK 1160: the lift is the pick: the press a tap makes, here
            if (e.pointerType === 'touch') {
                endTouchPress();
                const consumed = hold.fired && hold.pointerId === e.pointerId;
                hold.cancel();
                if (consumed) {
                    e.preventDefault();
                    try { handlePanZoomPointerUp(e, svg, state); } catch (_) { }
                    try { svg.releasePointerCapture(e.pointerId); } catch (_) { }
                    return;
                }
            }
            try{ handlePointerUp(e, svg, state); } catch(err){ console.error('[input-manager] handlePointerUp error', err); }
            syncDone(e);
        });
        svg.addEventListener('pointercancel', (e) => {
            if (e.pointerType !== 'touch') return;
            if (heldTouch && heldTouch.e.pointerId === e.pointerId) dropHeldTouch();
            if (dragPick === e.pointerId) dragPick = null;
            pinchFingers.delete(e.pointerId);
            endTouchPress(); hold.cancel();
            try { handlePanZoomPointerUp(e, svg, state); } catch (_) { }
            try { updateMagnifier(svg, state); } catch (_) { }
        });
svg.addEventListener('wheel', (e) => { console.debug && console.debug('[input-manager] svg wheel', {deltaY: e.deltaY, x: e.clientX, y: e.clientY, target: e.target && e.target.nodeName}); try { handleWheel(e, svg, state); } catch(err) { console.warn('[input-manager] handleWheel failed:', err); } }, { passive: false });

        // Track whether pointer is over the SVG so we can optionally delegate document wheel events
        svg.addEventListener('pointerenter', () => { try{ state._isPointerOverSvg = true; }catch(_){ } });
        svg.addEventListener('pointerleave', () => { try{ state._isPointerOverSvg = false; }catch(_){ } });

        // Document-level wheel fallback: if wheel events don't reach the svg (overlays/extensions),
        // delegate zoom when we know the cursor is over the SVG.
        const docWheelHandler = (e) => {
            if (!isActiveFn()) return; // P5b gate (default-on)
            try {
                if (state._isPointerOverSvg && e.target !== svg) {
                    console.debug && console.debug('[input-manager] document wheel delegated to svg', { deltaY: e.deltaY, x: e.clientX, y: e.clientY, target: e.target && e.target.nodeName });
                    handleWheel(e, svg, state);
                }
            } catch(_){}
        };
        document.addEventListener('wheel', docWheelHandler, { passive: false });

        // Cleanup: remove doc handler when svg removed from DOM (best-effort)
        try { const obs = new MutationObserver((mut) => { if (!document.body.contains(svg)) { document.removeEventListener('wheel', docWheelHandler); obs.disconnect(); } }); obs.observe(document.body, { childList: true, subtree: true }); } catch(_){ }

    // Right-click finishes a line segment while drawing (native menu suppressed); on a dimension / shape / joint
    // in select mode it opens the shared context menu; anywhere else the native behaviour is untouched.
    document.addEventListener('contextmenu', (e) => {
        if (!isActiveFn()) return; // P5b gate (default-on)
        if (state.currentTool === TOOL_MODES.LINE && state.active) { e.preventDefault(); return; }
        if (!(state.currentTool === TOOL_MODES.SELECT || state.currentTool === TOOL_MODES.DIMENSION)) return;
        if (!(e.target instanceof Node) || !svg.contains(e.target)) return;
        // TASK 562: a `contextmenu` that belongs to a finger (Android Chrome sends one during / just after a hold) is the browser's twin of
        // the hold detector above, which owns touch: suppress the native menu and open nothing here, so the menu never opens twice.
        if (e.pointerType === 'touch' || touchPointerDown || Date.now() - lastTouchAt < 700) { e.preventDefault(); return; }
        if (openContextMenuFor(e, svg, state)) e.preventDefault();
    });

    // Listen for viewport changes coming from pan-zoom so active tool previews update during navigation
    try {
        document.addEventListener('panzoom:viewportChanged', (ev) => {
            try {
                const sx = ev && ev.detail ? ev.detail.screenX : null;
                const sy = ev && ev.detail ? ev.detail.screenY : null;
                if (sx === null || sy === null) return;
                try { updateSnapTarget({ clientX: sx, clientY: sy }, svg, state); } catch(_) { state.snapTarget = null; }
                state.lastMouse = { x: sx, y: sy };
                const w = screenToWorld(svg, sx, sy);
                const drawingTools = [TOOL_MODES.LINE, TOOL_MODES.RECT, TOOL_MODES.SLOT, TOOL_MODES.POLYGON];
                const session = activeSession(state);
                if (session) desktopTranslator.hover(state, session, { x: sx, y: sy }, w); // TASK 1034: the re-preview after a pan is a hover
                else if (drawingTools.includes(state.currentTool)) {
                    try { handleDrawingPointerMove({ clientX: sx, clientY: sy, pointerType: 'mouse' }, svg, state, w); } catch(_) { }
                } else if (state.drag && state.currentTool === TOOL_MODES.SELECT) {
                    // TASK 1096 (BUG-820): a Select-tool drag held still while the view moves (the edge pan) follows the pointer's new world point,
                    // as a pointer move there would (handlePointerMove's routing): the dragged geometry stays under the cursor while the view scrolls.
                    const at = { clientX: sx, clientY: sy, pointerType: 'mouse' };
                    if (state.drag.type === DRAG_TYPES.TRANSFORM) transformBoxPointerMove(at, svg, state);
                    else handleSelectionPointerMove(at, svg, state);
                } else {
                    // Update hover using centralized hover manager
                    try { updateHover(svg, sx, sy, state); } catch(_) { }
                }

            } catch(_) { }
        });
    } catch(_) { }

    // Listen for Live Dimension Commit (Enter key from input boxes)
    window.addEventListener('live-rect-commit', (e) => {
        dbg.log('input', '[DEBUG INPUT] live-rect-commit', e.detail);
        if (state.currentTool === TOOL_MODES.RECT && state.active) {
            // Simulate a pointer up event at the locked position
            const lockedPt = getLiveLockedPoint(state);
            dbg.log('input', '[DEBUG INPUT] Locked Point for commit:', lockedPt);
            if (lockedPt) {
                handlePointerUp({ clientX: 0, clientY: 0, pointerId: -1, preventDefault: ()=>{} }, svg, state);
            }
        }
    });

    // Also attach keyboard shortcuts at document-level (already handled) - ensure focus doesn't steal keys
        // TASK 1030 (I-19): the on-canvas value box the user is typing in keeps the keyboard across a press that is not the tool's: a middle-button pan
        // of the canvas, a press on the footer bar. A press INTO the Parameters window or the Sketches browser keeps the focus there (the user went there
        // on purpose); the next press on the canvas gives it back. A press of the tool on the canvas is the tool's own; any other press is as before.
        let typingBox = null, boxLeftForPanel = false;
        const isValueBox = (el) => !!el && typeof el.matches === 'function' && el.matches('.dim-input, .sk-dual-input input');
        const boxShown = (el) => el.isConnected && el.getClientRects().length > 0;
        document.addEventListener('pointerdown',(e)=>{
            if (!isActiveFn()) return; // P5b gate (default-on)
            if (isValueBox(document.activeElement)) { typingBox = document.activeElement; boxLeftForPanel = false; }
            const t = e.target;
            if (t && typeof t.closest === 'function' && t.closest(FOCUS_KEEPING_PANELS)) { boxLeftForPanel = !!typingBox; return; }
            // Don't steal focus if user is clicking an input
            if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
            const onCanvas = !!t && svg.contains(t);
            const onBar = !!t && typeof t.closest === 'function' && !!t.closest(FOCUS_RETURNING_BARS);
            const box = typingBox && (onBar || (onCanvas && (e.button === 1 || boxLeftForPanel))) ? typingBox : null;
            if (onCanvas && e.button !== 1) { typingBox = null; boxLeftForPanel = false; }
            // the press's own focus change (to the page) comes after this listener: the box takes the focus back once it is done
            if (box) { setTimeout(() => { if (boxShown(box)) box.focus(); }, 0); return; }
            try{ svg.focus(); }catch(_){ } 
        });

}

function handleWheel(e, svg, state) {
    handlePanZoomWheel(e, svg, state);

    // After zooming, refresh snap/preview at last mouse position so active tools update live
    try {
        if (state.lastMouse) {
            const sx = state.lastMouse.x, sy = state.lastMouse.y;
            try { updateSnapTarget({ clientX: sx, clientY: sy }, svg, state); } catch(_) { state.snapTarget = null; }
            const w = screenToWorld(svg, sx, sy);
            const drawingTools = [TOOL_MODES.LINE, TOOL_MODES.RECT, TOOL_MODES.SLOT, TOOL_MODES.POLYGON];
            const session = activeSession(state);
            if (session) desktopTranslator.hover(state, session, { x: sx, y: sy }, w); // TASK 1034: the re-preview after a zoom is a hover
            else if (drawingTools.includes(state.currentTool)) {
                try { handleDrawingPointerMove({ clientX: sx, clientY: sy, pointerType: 'mouse' }, svg, state, w); } catch(_) { }
            } else {
                // Update hover using centralized hover manager
                try { updateHover(svg, sx, sy, state); } catch(_) { }
            }
        }
    } catch (_) { }
}

// Export core input handlers to allow programmatic tests and external wiring
export { handlePointerDown, handlePointerMove, handlePointerUp, setupEventListeners, handleWheel, setupKeyboardShortcuts };

export function updateViewBox(svg, view) {
    const rect = svg.getBoundingClientRect();
    view.h = view.w / (rect.width / rect.height);
    svg.setAttribute('viewBox', `${view.x - view.w/2} ${view.y - view.h/2} ${view.w} ${view.h}`);

}

// TASK 618: the history key mapping moved to #ui/history-control.js (one mapping for every host); re-exported here for its callers.
export { undoRedoKeyAction };

const DRAWING_TOOLS = [TOOL_MODES.LINE, TOOL_MODES.RECT, TOOL_MODES.SLOT, TOOL_MODES.POLYGON, TOOL_MODES.BEZIER];
const sketchHistories = new WeakMap();
/** TASK 618: the sketch state as a history source (history-control.js): THE Undo / Redo of the Design surface, called by the Ctrl+Z / Ctrl+Y keys
 *  below and by the header buttons. TASK 549 (Fusion, measured): undo while a drawing tool is mid-draw removes NOTHING committed (the
 *  uncommitted rubber-band segment / half-drawn element goes, every committed segment stays); the NEXT undo undoes one element. TASK 1030:
 *  the tool stays (owner ruling I-05), for every tool's pending pick (toolPickPending). */
export function sketchHistory(state) {
    let h = sketchHistories.get(state);
    if (!h) {
        h = {
            // TASK 1030 (I-05, owner ruling): Undo with a pick pending cancels that pick / half-made shape and STAYS in the tool, with no undo step
            // (the NEXT Undo undoes the previous finished step); Redo with a pick pending does nothing (I-15).
            undo: () => { if (toolPickPending(state)) cancelPendingPick(state); else state.undo(); },
            redo: () => { if (!toolPickPending(state)) state.redo(); },
            canUndo: () => state.canUndo(),
            canRedo: () => state.canRedo(),
            subscribe: (fn) => state.addHistoryListener(fn),
        };
        sketchHistories.set(state, h);
    }
    return h;
}

// TASK 727 / 1005: the tool each declared tool key opens (the keys themselves are in shortcuts.js). Every ribbon tool and constraint
// (including H and E) runs switchToTool — the ONE activation path shared by ribbon buttons and keyboard shortcuts across all hosts.
export const TOOL_SHORTCUTS = Object.freeze({
    'tool.line': 'line', 'tool.rect': 'rect', 'tool.circle': 'circle', 'tool.arc': 'arc', // drawing tools
    'tool.slot': TOOL_MODES.SLOT, 'tool.polygon': TOOL_MODES.POLYGON, 'tool.bezier': TOOL_MODES.BEZIER, 'tool.text': TOOL_MODES.TEXT, // TASK 845
    'tool.trim': TOOL_MODES.TRIM, 'tool.break': TOOL_MODES.BREAK, 'tool.fillet': TOOL_MODES.FILLET, 'tool.offset': TOOL_MODES.OFFSET, // modify
    'tool.closePath': TOOL_MODES.CLOSE_PATH, // TASK 760
    'tool.mirror': TOOL_MODES.MIRROR, 'tool.circularPattern': TOOL_MODES.CIRCULAR_PATTERN, 'tool.rectangularPattern': TOOL_MODES.RECTANGULAR_PATTERN,
    'tool.select': 'select', 'tool.pan': 'pan', // selection and navigation (V for View)
    'tool.coincident': TOOL_MODES.COINCIDENT, 'tool.horizontalVertical': TOOL_MODES.HORIZONTAL_VERTICAL, 'tool.equal': TOOL_MODES.EQUAL,
    'tool.perpendicular': TOOL_MODES.PERPENDICULAR, 'tool.tangent': TOOL_MODES.TANGENT,
    'tool.collinear': TOOL_MODES.COLLINEAR, 'tool.parallel': TOOL_MODES.PARALLEL,
    'tool.midpoint': TOOL_MODES.MIDPOINT, 'tool.symmetric': TOOL_MODES.SYMMETRIC,
    'tool.dimension': 'dim',
}); // exported for tests/shortcuts.test.js (each ribbon button's key opens that button's tool)

// TASK 740: the tools that START a pick when switched to (Mirror's objects step, a pattern's dialog: TASK 585 / 658), declared once. The
// ribbon button and the key both reach it: switchToTool runs it (below); a ribbon whose host activates tools itself (onToolClick) runs it after.
export const TOOL_BEGIN = Object.freeze({
    [TOOL_MODES.MIRROR]: beginMirror,
    [TOOL_MODES.CIRCULAR_PATTERN]: beginCircularPattern,
    [TOOL_MODES.RECTANGULAR_PATTERN]: beginRectangularPattern,
    [TOOL_MODES.CLOSE_PATH]: (state) => beginClosePath(state, hostNotify), // TASK 760: a selection's open chains are closed at once
});

function setupKeyboardShortcuts(state, opts = {}) {
    const profilesEnabled = !!(opts && opts.profiles);
    const notifyFn = (opts && typeof opts.notify === 'function') ? opts.notify : showNotification;
    const clipboard = createClipboard({ state, notify: notifyFn, unit: docUnit });
    // TASK 596: Esc inside an on-canvas value box (the box swallows the key) is the SAME Esc as on the canvas: one code path, handleEscape. TASK 1030
    // (I-02): in EVERY tool (the Dimension value box, the Text editor too: one Esc cancels and leaves the tool, owner ruling BUG-105). In the Select
    // tool a box's Esc (the dimension edit box, a text edited from its menu) only closes that box.
    window.addEventListener('liveDimensionCancelled', (e) => {
        if (!isActiveFn()) return;
        if (state.currentTool === TOOL_MODES.SELECT) return;
        if (e.detail && e.detail.undo) sketchHistory(state).undo(); // Ctrl+Z in a box at its opening value: the canvas Undo (I-05: the tool stays)
        else handleEscape(state);
    });
    document.addEventListener('keydown', (e) => {
        if (!isActiveFn()) return; // P5b gate (default-on)
        // CRITICAL: If the target is an INPUT, the dimension input, or a TEXTAREA, do not process global shortcuts. TASK 1058 (owner ruling "keep it
        // consistent"): the history keys (Ctrl+Z / Ctrl+Y) follow THE text-field rule of every history handler (isTextEntryTarget): a text field keeps
        // its own text undo, a checkbox / radio / range / colour input does not hold them back. Every other shortcut keeps the guard as it was.
        const historyKey = !!undoRedoKeyAction(e);
        if (historyKey ? isTextEntryTarget(e.target) : (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.id === 'dimInput'))) return;

        // TASK 559: Ctrl/Cmd+C / X / V act on the canvas selection. A text control (isTextEditingTarget, the guard above for the common ones) and
        // selected page text keep the browser's own copy / paste. Not mid-draw: a paste is its own undo step.
        const clipAction = clipboardKeyAction(e);
        if (clipAction) {
            if (isTextEditingTarget(e.target)) return;
            if (clipAction === 'copy' && typeof window !== 'undefined' && String(window.getSelection && window.getSelection()).length > 0) return;
            e.preventDefault();
            if (typeof state.isUndoGroupOpen === 'function' && state.isUndoGroupOpen()) return;
            clipboard[clipAction]().catch((err) => notifyFn('Clipboard ' + clipAction + ' failed: ' + (err && err.message ? err.message : err), 'error'));
            return;
        }

        // Profile actions (Ctrl+Shift+C / Ctrl+Shift+U) opt-in
        if (profilesEnabled) {
            if (matchesShortcut(e, 'sketch.combine')) {
                e.preventDefault();
                doCombine(state, notifyFn);
                return;
            }
            if (matchesShortcut(e, 'sketch.uncombine')) {
                e.preventDefault();
                doUncombine(state, notifyFn);
                return;
            }
        }
        // Route to focused tool handlers first
        // Dimension tool placing: Enter or click anchors & opens edit; digits open quick edit
        if (state.currentTool === TOOL_MODES.DIMENSION && isDimensionPlacing(state)) {
            if (matchesShortcut(e, 'dim.place')) {
                e.preventDefault();
                const svgEl = canvasSvg || inputCtx.getCanvasSvg?.() || (typeof document !== 'undefined' ? (document.getElementById('svgCanvas') || document.querySelector('svg')) : null);
                anchorPlacingDimension(svgEl, state);
                return;
            }
            if (matchesShortcut(e, 'dim.typeValue')) {
                const pc = getPlacingConstraint(state);
                if (pc && !pc.isDriven && !pc.driven) {
                    try {
                        const svgEl = canvasSvg || inputCtx.getCanvasSvg?.() || (typeof document !== 'undefined' ? (document.getElementById('svgCanvas') || document.querySelector('svg')) : null);
                        anchorPlacingDimension(svgEl, state, e.key);
                    } catch(_){ }
                    e.preventDefault();
                    return;
                }
            }
        }

        if (state.currentTool === TOOL_MODES.LINE) {
            try{ if (handleLineKeyDown(e, inputCtx.getCanvasSvg(), state)) { e.preventDefault(); return; } }catch(_){ }
        }
        if (state.currentTool === TOOL_MODES.RECT) {
            // Use new live dimension handler instead of the old one
            dbg.log('input', '[DEBUG INPUT] Calling handleLiveRectKeyDown', e.key);
            if (handleLiveRectKeyDown(e, inputCtx.getCanvasSvg(), state)) { e.preventDefault(); return; }
        }
        if (state.currentTool === TOOL_MODES.SLOT) {
            try { if (handleSlotKeyDown(e, inputCtx.getCanvasSvg(), state)) { e.preventDefault(); return; } } catch(_) {}
        }
        const session = activeSession(state);
        if (session && sessionCanvasKey(e, session)) { e.preventDefault(); return; } // TASK 1034: a session tool's canvas keys (a value key goes into its box: B-4)
        if (state.currentTool === TOOL_MODES.BEZIER) {
            try{ if (handleBezierKeyDown(e, inputCtx.getCanvasSvg(), state)) { e.preventDefault(); return; } }catch(_){ }
        }
        if (state.currentTool === TOOL_MODES.FILLET) {
            if (handleFilletKeyDown(e, inputCtx.getCanvasSvg(), state)) { e.preventDefault(); return; }
        }
        if (state.currentTool === TOOL_MODES.MIRROR && matchesShortcut(e, 'mirror.finish')) { finishMirrorStep(state); e.preventDefault(); return; } // TASK 585
        if (patternSessionOpen() && handlePatternKeyDown(e)) { e.preventDefault(); return; } // TASK 658: Enter = OK, Esc = Cancel
        // TASK 756: Group / Ungroup in every app (moved here from apps/shaper/src/main.js): the same functions as the menus' entries
        if (matchesShortcut(e, 'sketch.group')) { e.preventDefault(); groupSelection(state, notifyFn); return; }
        if (matchesShortcut(e, 'sketch.ungroup')) { e.preventDefault(); ungroupSelection(state, notifyFn); return; }
        if (matchesShortcut(e, 'edit.delete')) { handleDelete(state); e.preventDefault(); } // TASK 727: not a Delete aimed at a focused document tab (it closes that tab)
        if (matchesShortcut(e, 'edit.cancel')) { handleEscape(state); e.preventDefault(); }
        const histAction = undoRedoKeyAction(e);
        if (histAction) { sketchHistory(state)[histAction](); e.preventDefault(); } // TASK 618: the same function the header buttons call

        // Toggle fixed on selection
        if (matchesShortcut(e, 'sketch.fix')) {
            if (toggleFixedSelection(state)) {
                e.preventDefault();
                return;
            }
        }

        // Tool switching shortcuts (declared in shortcuts.js; TASK 740/1005: all tools including H and E go through switchToTool)
        const toolId = matchShortcut(e, Object.keys(TOOL_SHORTCUTS));
        if (toolId) { switchToTool(state, TOOL_SHORTCUTS[toolId]); e.preventDefault(); }
    });
}


// What a right click at (clientX, clientY) is on: a dimension label, a joint, a shape, or a dimension's glyph
// position. null = empty canvas (no menu, the native / line-tool right-click behaviour stays).
function pickContextTarget(svg, state, e) {
    const label = (e.target && typeof e.target.closest === 'function') ? e.target.closest('.dim-label') : null;
    if (label) {
        const c = state.constraints[parseInt(label.dataset.constraintIdx, 10)];
        if (c && !isConstraintInert(inertEntities(state), c)) return { kind: 'dimension', constraint: c };
    }
    // A constraint GLYPH is drawn on top of the geometry, so the pointer ON one means the glyph (task 571): it is picked before the joint /
    // shape under it, by THE glyph-over-point rule the left click and the hover use too (hover-manager glyphOrJointPick, TASK 1044 BUG-D); a
    // pointer merely NEAR a glyph (on a line beside it) keeps the geometry's menu. A glyph with no menu of its own leaves the geometry's.
    const touch = e.pointerType === 'touch';
    const scene = pickScene(state);
    const snap = findSnap(scene.joints, scene.shapes, svg, { x: e.clientX, y: e.clientY }, [], false, false, snapBoostFor(touch));
    const hitJoint = snap && snap.type === 'joint' && snap.targetId !== 'j_origin' ? { id: snap.targetId } : null;
    const pick = glyphOrJointPick(svg, state, hitJoint, e.clientX, e.clientY, touch);
    const glyph = pick && pick.constraint;
    if (glyph && isDimension(glyph)) return { kind: 'dimension', constraint: glyph }; // a distance / angle / offset (task 650): its own menu
    if (glyph && CONSTRAINT_MENU_TYPES.includes(glyph.type)) return { kind: 'constraint', constraint: glyph };
    if (hitJoint) return { kind: 'joint', id: hitJoint.id };
    if (snap && snap.shape && (snap.type === 'line' || snap.type === 'shape' || snap.type === 'midpoint')) return { kind: 'shape', id: snap.shape.id };
    return null;
}

// Right click on a target: make it the selection (Fusion: an item outside the selection replaces it; one inside
// keeps the whole selection), then open the menu declared for its kind.
function openContextMenuFor(e, svg, state, { touch = false } = {}) {
    const target = pickContextTarget(svg, state, e);
    if (!target) return false;
    const sel = { j: state.selectedJoints, s: state.selectedShapes, c: state.selectedConstraints };
    const replaceSelection = () => { sel.j.clear(); sel.s.clear(); sel.c.clear(); };
    // TASK 756: with the Select tool, a right click (touch hold) on a member of a user group, or on one of its points, is on the group a click
    // there selects (#core/group-model.js selectUnit, the click's rule; outside the entered group it leaves that group first, as the click
    // does): outside the selection, that whole group becomes the selection, so the menu's entries act on it. (The Dimension tool picks singles.)
    const groupPick = state.currentTool === TOOL_MODES.SELECT;
    const owner = !groupPick ? null : target.kind === 'shape' ? target.id : target.kind === 'joint' ? pickOwner(state, null, target.id) : null;
    if (owner && enteredGroup(state) && !isInGroup(state, owner, enteredGroup(state))) leaveGroups(state);
    const unit = owner ? selectUnit(state, owner) : null;
    if (target.kind === 'dimension' || target.kind === 'constraint') {
        if (!(sel.c.has(target.constraint) && sel.c.size === 1 && !sel.j.size && !sel.s.size)) { replaceSelection(); sel.c.add(target.constraint); }
    } else if (unit) {
        if (!sel.s.has(owner)) { replaceSelection(); for (const id of shapesInGroup(state, unit)) sel.s.add(id); }
    } else if (target.kind === 'joint') {
        const onSelectedShape = [...sel.s].some(sid => { const s = state.shapes.find(x => x.id === sid); return s && s.joints && s.joints.includes(target.id); });
        if (!sel.j.has(target.id) && !onSelectedShape) { replaceSelection(); sel.j.add(target.id); }
    } else if (!sel.s.has(target.id)) {
        replaceSelection(); sel.s.add(target.id);
    }
    const actions = {
        toggleDriving: (c) => {
            const res = toggleDriving(state, c);
            if (res.refused) showNotification(res.nowDriving ? `Cannot make this a reference dimension: ${res.reason}.` : 'Cannot make this dimension driving: the sketch already determines it.', 'warning');
            if (res.error === 'ERR-DRIVE-02') {
                logDiagnostic('constraints', 'ERR-DRIVE-02', 'Solver did not converge after toggling driving.', { constraintId: c && c.id, res }, 'warn');
                showNotification('Cannot make this dimension driving: it conflicts with existing constraints.', 'warning');
            }
        },
        deleteSelection: () => handleDelete(state),
        // TASK 1041 (Fusion, owner-checked: a joined corner point's menu "Delete Coincident" = the same split as deleting its glyph): the point's
        // joins (#core/shared-point.js joinsAt) become the selection and go through the ONE Delete (one undo step)
        hasJoin: (jointId) => joinsAt(state, jointId).length > 0,
        deleteCoincident: (jointId) => { const joins = joinsAt(state, jointId); replaceSelection(); joins.forEach((c) => sel.c.add(c)); handleDelete(state); },
        toggleLock: () => toggleFixedSelection(state),
        lockState: () => selectionLockState(state),
        sketchTargets: () => moveTargets(state), // TASK 577: sketches as layers
        moveToNewSketch: () => { const r = moveSelectionToNewSketch(state); if (!r.ok) showNotification('Cannot move to a new sketch: ' + r.reason + '.', 'warning'); },
        moveToSketch: (id) => { const r = moveSelectionToSketch(state, id); if (!r.ok) showNotification('Cannot move to that sketch: ' + r.reason + '.', 'warning'); },
        ...groupMenuActions(state, hostNotify), // TASK 756: Group / Ungroup / Enter group / Leave group
        ...textMenuActions(state, () => canvasSvg || inputCtx.getCanvasSvg?.(), hostNotify), // TASK 845: Edit text / Convert to shapes (one text selected)
        ...closePathMenuActions(state, hostNotify), // TASK 760: Close path
    };
    const items = contextMenuItems(target.kind === 'dimension' || target.kind === 'constraint' ? target.kind : 'geometry', { target, actions });
    showContextMenu({ x: e.clientX, y: e.clientY, items, returnFocusTo: svg, touch });
    return true;
}

// { has, locked }: is there anything to lock, and is all of it already locked?
// Uses #core/lock-state.js (the one source of truth shared with toggleFixedSelection and svg-renderer).
export function selectionLockState(state, selectionOnly = true) {
    const { joints, circles } = lockTargets(state, selectionOnly);
    const has = joints.length > 0 || circles.length > 0;
    const locked = has
        && joints.every((id) => isJointLocked(state.joints, id))
        && circles.every((s) => s.fixed === true);
    return { has, locked };
}

// The one Lock / Unlock: the F key, the ribbon Lock button and the context menu all call this.
// TASK 1006 (UX-08 / B-4): a Lock / Unlock that changes a point or circle is ONE undo step (recordUndo before the change).
// TASK 1012 (UX-06 / B-1, UX-26): fixes both centre and radius on circles, and honours filleted locked lines' virtual sharps.
export function toggleFixedSelection(state) {
    const { joints, circles } = lockTargets(state, false);
    if (joints.length === 0 && circles.length === 0) return false;

    const allFixed = joints.every((id) => isJointLocked(state.joints, id))
        && circles.every((s) => s.fixed === true);

    const nextFixed = !allFixed;
    const changedJoints = joints.filter((id) => { const j = id === 'j_origin' ? null : state.joints.get(id); return j && !!j.fixed !== nextFixed; });
    const changedCircles = circles.filter((s) => !!s.fixed !== nextFixed);
    if (changedJoints.length || changedCircles.length) recordUndo(state, nextFixed ? 'lock' : 'unlock');
    for (const id of changedJoints) state.joints.get(id).fixed = nextFixed;
    for (const s of changedCircles) s.fixed = nextFixed;

    try { dbg.log('debug', '[fixed] toggle', { ids: joints, circles: circles.map((s) => s.id), fixed: nextFixed }); } catch(_) {}
    try { if (state.engine) state.engine.solve(SolverConfig.ITERATIONS || 500); } catch(_) {}

    return true;
}


// TASK 1030: THE cancel of what the active tool holds: a pick, a half-made shape and its value boxes, a placement, a drag (put back where it
// started: I-08 / I-12), the transform box's typed value (I-09), the text editor. Nothing made, no undo step, Redo untouched (a committed Bezier /
// Line chain is kept). Shared by Esc (then the Select tool), another tool picked (then that tool: leaveActiveTool) and Undo with a pick pending
// (then the same tool again: restartActiveTool). The selection is not touched here (a tool switch keeps it: Dimension / Mirror / a constraint
// start from it); Esc and Undo clear it themselves.
function cancelActiveWork(state) {
    cancelToolSessions(state); // TASK 1034: FIRST, while state.active still holds a session tool's picks (the resets below drop state.active): its picks, typed values and boxes go
    cancelTransformGesture(state); // TASK 753: a box handle drag: the group goes back
    cancelPointDrag(state);        // a point / shape drag: everything goes back
    closeTransformInput();
    cancelTextEditor(); // TASK 845: Esc while the text editor is open (the canvas had the keys) cancels the edit
    if (state.currentTool === TOOL_MODES.DIMENSION) { // a placing preview or a first pick waiting for the second (task 555); TASK 1058 (F-6): a placement
        cancelPlacementBox();                          // whose value box is open is pending too: it goes (removed, its birth step dropped, the box closed)
        resetDimensionState(state);
    }
    try{ if(state.currentTool === TOOL_MODES.LINE) deactivateLineTool(state); }catch(_){ }
    try{ resetBezierState(state); }catch(_){ } // end/clear any in-progress bezier pen path
    try{ resetBreakState(); }catch(_){ }  // TRACE-1
    try{ resetTrimState(); }catch(_){ }   // TRACE-1
    resetFilletState();
    resetOffsetState(); // TASK 650
    resetPatternState(); // TASK 658
    try{ resetDrawingState(state); }catch(_){ }
    try{ resetSelectionState(); }catch(_){ }
    if (typeof state.closeDrawStep === 'function') state.closeDrawStep(); // TASK 549: a draw cancelled leaves nothing and no undo step (a committed bezier / line chain is kept)
    try{ state.tempMousePos = null; }catch(_){ }
    try{ clearPreview(state); }catch(_){ }
    state.active = null; state.drag = null;
    resetConstraintState(state); // the constraint tools' pick buffers
}

function clearSelectionSets(state) {
    if (state.selectedJoints) state.selectedJoints.clear();
    if (state.selectedConstraints) state.selectedConstraints.clear();
    if (state.selectedShapes) state.selectedShapes.clear();
}

// Shared exit cleanup when switching tools (both switchToTool and tool-ribbon's host-owned onToolClick path).
export function leaveActiveTool(state, nextTool) {
    commitTextEditor(); // TASK 845: another tool (its button or its key) keeps the text being edited, as a press outside the editor does
    // TASK 1004 (B-7/D-20, D-6): leaving Dimension mid-placement or mid-pick cancels it like Esc (a new dim removed, an existing one kept).
    if (nextTool !== TOOL_MODES.DIMENSION) resetDimensionState(state);
    cancelActiveWork(state); // TASK 1030 (I-01, I-09, I-12): the old tool's boxes, drag and picks go with it, as with Esc
}

// TASK 1030 (I-05): what each tool holds between its picks. Undo with one of these pending cancels it and stays in the tool (no undo step, the
// NEXT Undo undoes the previous finished step); Redo with one pending does nothing. A tool not listed holds nothing between clicks.
// TASK 1058 (F-1, F-2, advisor ruling): the Select tool's DRAG in progress (a point, a body, a dimension label, a transform-box handle) is pending
// too; Undo cancels it with Esc's own cancel (TOOL_PENDING_CANCEL below). A box selection is not (F-7).
const drawPending = (state) => !!state.active;
const TOOL_PENDING = Object.freeze({
    [TOOL_MODES.SELECT]: (state) => !!state.drag,
    ...Object.fromEntries(DRAWING_TOOLS.map((t) => [t, drawPending])),
    ...Object.fromEntries(Object.values(SESSION_TOOLS).map((d) => [d.tool, (state) => toolSession(state, d).pending()])), // TASK 1034: derived from the session
    [TOOL_MODES.TEXT]: () => textEditorOpen(),
    [TOOL_MODES.DIMENSION]: (state) => !!state.active || isDimensionPlacing(state) || placementBoxOpen(), // TASK 1058 (F-6): or its value box open
    ...Object.fromEntries(CONSTRAINT_TOOLS.map((t) => [t, constraintPickPending])),
    [TOOL_MODES.FILLET]: () => filletPickPending(),
    [TOOL_MODES.OFFSET]: () => offsetInputOpen(),
    [TOOL_MODES.MIRROR]: (state) => mirrorStep(state) === MIRROR_STEPS.LINE || state.selectedShapes.size + state.selectedJoints.size > 0,
    [TOOL_MODES.CIRCULAR_PATTERN]: () => patternDoneOpen(),
    [TOOL_MODES.RECTANGULAR_PATTERN]: () => patternDoneOpen(),
});
export function toolPickPending(state) {
    const pending = TOOL_PENDING[state.currentTool];
    return !!pending && pending(state);
}
// What Undo runs for a pending item: the tool starts again from its first pick (restartActiveTool, I-05), except where a tool declares its own
// cancel here. TASK 1058 (advisor ruling): the Select tool's drag is cancelled EXACTLY as Esc cancels it (handleEscape itself, not a copy: a
// transform-box drag goes back and the selection stays; a point / body drag goes back and the selection is cleared, as Esc does).
const TOOL_PENDING_CANCEL = Object.freeze({
    [TOOL_MODES.SELECT]: (state) => handleEscape(state),
});
function cancelPendingPick(state) {
    (TOOL_PENDING_CANCEL[state.currentTool] || restartActiveTool)(state);
}

// TASK 1030 (I-05): the active tool starts again from its first pick: what it held is cancelled (cancelActiveWork) and the selection its picks lit
// is cleared; the tool stays. Undo with a pick pending and a Rect / Slot variant changed mid-draw call it.
export function restartActiveTool(state) {
    const tool = state.currentTool;
    cancelActiveWork(state);
    clearSelectionSets(state);
    armTool(state, tool);
}

// Helper: Switch the active tool programmatically with UI update fallback
export function switchToTool(state, toolName) {
    // TASK 1005 / 1030 (I-04, owner ruling turn 3741): re-clicking the active tool's button or pressing its key stays in the tool and keeps what it
    // holds (a half-made draw, a typed box value, a pick): it never exits or restarts the tool.
    if (state.currentTool === toolName) {
        inputCtx.highlightActiveTool?.(toolName);
        return;
    }
    leaveActiveTool(state, toolName);
    armTool(state, toolName);
}

// The tool `toolName` becomes the active one, armed for its first pick (the old tool's work is already cancelled).
function armTool(state, toolName) {
    // Primary path: let the host's toolbar handle the switch (default = SketchStudio's #tool-<name> button click +
    // active-state sync). Returns true when handled; a host without a toolbar omits it -> we fall through.
    if (inputCtx.setActiveTool && inputCtx.setActiveTool(toolName)) return;

    state.currentTool = toolName;
    state.active = null;
    try { clearHover(state); state.tempMousePos = null; } catch(_) {}
    if (typeof state.resetPolyline === 'function') state.resetPolyline();
    state._clearPolylineRequest = true;

    const targetSvg = canvasSvg || inputCtx.getCanvasSvg?.();
    if (toolName === TOOL_MODES.TRIM) {
        try { setupTrimTool(targetSvg, state); } catch(_) {}
    } else if (toolName === TOOL_MODES.BREAK) {
        try { setupBreakTool(targetSvg, state); } catch(_) {}
    } else if (toolName === TOOL_MODES.FILLET) {
        setupFilletTool(targetSvg, state);
    }
    // Clear any preview state when switching tools
    try { clearPreview(state); } catch(_) {}
    if (toolName === TOOL_MODES.DIMENSION || toolName === 'dim') {
        const svgEl = targetSvg || (typeof document !== 'undefined' ? (document.getElementById('svgCanvas') || document.getElementById('design-canvas') || document.querySelector('svg:not([aria-hidden="true"])')) : null);
        if (svgEl && !state.placingConstraint) {
            try { startDimensionFromSelection(svgEl, state); } catch(_) {}
        }
    }
    inputCtx.highlightActiveTool?.(toolName);

    // TASK 751: a constraint / dimension takes single curves and points, never a user group.
    // TASK 1005: ONE constraint activation path (validates preselection, applies immediate H/V line & Equal 2-shape).
    if (CONSTRAINT_TOOLS.includes(toolName)) {
        activateConstraintTool(state, toolName);
    }
    if (TOOL_BEGIN[toolName]) TOOL_BEGIN[toolName](state); // TASK 740: Mirror / a pattern starts its pick (the ribbon used to run it itself)
}

// TASK 585: Enter / the touch Done button in the Mirror tool. The tool ends (back to Select) once the copy is made, like Fusion's command.
function finishMirrorStep(state) {
    if (mirrorDone(state) === 'mirrored') switchToTool(state, TOOL_MODES.SELECT);
}

// THE Delete (the Delete key, Backspace, the right-click / touch-and-hold menu's Delete, the footer red X): #core deleteSelection, then the hint
// of a Delete the point rule refused (TASK 1044: a curve's point or the origin is never deleted; the hint says what to select instead)
export function handleDelete(state) {
    try {
        const res = deleteSelection(state);
        if (res.hint) showNotification(res.hint, 'info');
    } catch (err) {
        console.error('[handleDelete] delete helpers failed', err);
    }
}

function handleEscape(state) {
    if (cancelTransformGesture(state)) return; // TASK 753: Esc during a box handle drag puts the group back (the selection stays)
    cancelActiveWork(state); // TASK 1030: ONE Esc cancels what the tool holds (a point drag goes back where it started: I-08) ...
    // TASK 751: Esc in the Select tool steps out of the entered user group, one level (nothing entered: nothing changes here)
    if (state.currentTool === TOOL_MODES.SELECT) stepOutOfGroup(state);
    clearSelectionSets(state);
    // ... and leaves the tool (owner ruling BUG-105): the Select tool, through the toolbar's reset (app-specific; default = SketchStudio toolbar)
    // or the shared switch
    if (!(inputCtx.resetToSelectTool && inputCtx.resetToSelectTool())) switchToTool(state, TOOL_MODES.SELECT);
}
