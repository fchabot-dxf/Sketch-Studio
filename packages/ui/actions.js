// packages/ui/actions.js: THE action table (TASK 1177), shared by the four apps. One entry per command a key, a ribbon button, the canvas
// Construction button or (later) the ESP Panel runs: the action id (its shortcut id in #ui/shortcuts.js) -> the existing function that does it.
// Every entry point calls runAction(id, ctx), so they all run the same code; none keeps its own copy.
//
//   ctx = { state, notify? }   state: the sketch state; notify: the host's notifier (Group / Combine messages; absent = that function's own default)
//   runAction(id, ctx)         runs the entry and returns what it returns (sketch.fix answers whether anything was locked / unlocked); an id the table
//                              does not have returns false and is reported in the Log (ERR-ACTION-01), never thrown into the app.
//
// The apps an action is in are its shortcut's `hosts` (shortcuts.js), not repeated here; a caller still decides when an action applies (Combine only
// where the host opts in to profiles, a canvas key only while the Design canvas has the keys). tests/actions-1177-node.test.js holds the shortcuts
// that are not actions, each with its reason.
//
// Import cycle: input-manager.js and design-browser.js import runAction, and the entries call input-manager's functions. Each entry is an arrow
// function that reaches those functions only when it runs, so neither module reads the other's bindings while it loads.

import { TOOL_MODES } from '#core/constants.js';
import { dbg, logDiagnostic } from '#core/debug.js';
import { switchToTool, sketchHistory, handleDelete, handleEscape, toggleFixedSelection, finishMirrorStep } from '#ui/input-manager.js';
import { groupSelection, ungroupSelection } from '#ui/group-actions.js';
import { doCombine, doUncombine } from '#ui/profile-actions.js';

// TASK 727 / 1005: the tool each declared tool key opens (the keys themselves are in shortcuts.js). Every ribbon tool and constraint
// (including H and E) runs switchToTool, the ONE activation path shared by ribbon buttons and keyboard shortcuts across all hosts.
// TASK 1177: moved here from input-manager.js (each id becomes the action that switches to its tool).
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
}); // tests/shortcuts.test.js: each ribbon button's key opens that button's tool

/** Construction on / off (the X key and the canvas Construction button; TASK 1177: their one body, moved out of design-browser.js's click handler).
 *  Shapes selected: THEIR construction state flips, as ONE undo step. Nothing selected: the mode for the next draws flips (no undo step). */
export function toggleConstruction(state) {
  if (state.selectedShapes && state.selectedShapes.size > 0) {
    state.beginUndoGroup('toggle construction');
    for (const sid of state.selectedShapes) { const s = state.shapes.find((x) => x.id === sid); if (s) s.isConstruction = !s.isConstruction; }
    state.saveState();
    state.endUndoGroup();
  } else state.isConstructionMode = !state.isConstructionMode;
  dbg.log('ui', '[ui] isConstructionMode set to', state.isConstructionMode);
}

export const ACTIONS = Object.freeze({
  'edit.undo': (ctx) => sketchHistory(ctx.state).undo(), // TASK 618 / 1030: the Design tab's history (a pending pick is cancelled first)
  'edit.redo': (ctx) => sketchHistory(ctx.state).redo(),
  'edit.delete': (ctx) => handleDelete(ctx.state),
  'edit.cancel': (ctx) => handleEscape(ctx.state),
  'sketch.fix': (ctx) => toggleFixedSelection(ctx.state),
  'sketch.construction': (ctx) => toggleConstruction(ctx.state),
  'sketch.group': (ctx) => groupSelection(ctx.state, ctx.notify),
  'sketch.ungroup': (ctx) => ungroupSelection(ctx.state, ctx.notify),
  'sketch.combine': (ctx) => doCombine(ctx.state, ctx.notify),
  'sketch.uncombine': (ctx) => doUncombine(ctx.state, ctx.notify),
  'mirror.finish': (ctx) => finishMirrorStep(ctx.state), // TASK 585: Enter in the Mirror tool
  ...Object.fromEntries(Object.entries(TOOL_SHORTCUTS).map(([id, tool]) => [id, (ctx) => switchToTool(ctx.state, tool)])),
});

/** Run action `id` with `ctx` ({ state, notify? }); returns what the action returns, or false (reported in the Log) for an id the table does not have. */
export function runAction(id, ctx) {
  if (!Object.prototype.hasOwnProperty.call(ACTIONS, id)) {
    logDiagnostic('ui', 'ERR-ACTION-01', `No action "${id}" is declared in packages/ui/actions.js; nothing was run.`, { id }, 'warn');
    return false;
  }
  return ACTIONS[id](ctx);
}
