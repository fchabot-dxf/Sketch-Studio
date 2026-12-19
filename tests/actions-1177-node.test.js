// tests/actions-1177-node.test.js: TASK 1177, THE action table (packages/ui/actions.js), no browser.
//  1. every action id is a declared shortcut id (shortcuts.js), and an action whose shortcut is not in every app (Combine / Uncombine: Shaper) is
//     opted into only by those apps (`profiles: true`); the all-app Construction is mounted (`construction: true`) by all four;
//  2. every declared shortcut is decided: an action, or listed below with the reason it is not one (yet), so a new shortcut fails here until decided;
//  3. runAction runs the entry (its return value comes back: Fix answers whether it did anything), and an unknown id is reported plainly: no throw
//     into the app, false back, a warning with its code in the Log (the debug sink, the repo's diagnostic channel);
//  4. toggleConstruction (the X key and the canvas button's one body): no selection = the mode for the next draws; a selection = those shapes,
//     ONE undo step;
//  5. the three entry points call runAction: the ribbon's action buttons (Lock / Combine / Uncombine), the canvas keydown (group / ungroup / delete /
//     cancel / undo / redo / fix / mirror finish / combine / uncombine / the tool keys), the Construction button and key; none keeps its own copy.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACTIONS, runAction, toggleConstruction, TOOL_SHORTCUTS } from '#ui/actions.js';
import { SHORTCUTS, APP_HOSTS, defaultShortcut } from '#ui/shortcuts.js';
import { setDebugSink } from '#core/debug.js';
import { createEngine } from '#core/constraint-solver.js';
import { createSketchState } from '#core/sketch-state.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const actionIds = Object.keys(ACTIONS);

// ── 1. ids and hosts ──
for (const id of actionIds) assert.doesNotThrow(() => defaultShortcut(id), 'action without a declared shortcut: ' + id);
assert(Object.isFrozen(ACTIONS), 'the table is frozen');
for (const id of Object.keys(TOOL_SHORTCUTS)) assert(actionIds.includes(id), 'every tool key is an action: ' + id);
const partial = actionIds.filter((id) => defaultShortcut(id).hosts.length !== APP_HOSTS.length);
assert.deepStrictEqual(partial.sort(), ['sketch.combine', 'sketch.uncombine'], 'the actions not in every app');
for (const id of partial) assert.deepStrictEqual(defaultShortcut(id).hosts, ['shaper'], id + ': Shaper only');
const appFiles = (host) => {
  const out = [];
  const walk = (d) => { for (const n of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, n.name); if (n.isDirectory()) { if (!['node_modules', 'dist', 'vendor'].includes(n.name)) walk(p); } else if (/\.m?js$/.test(n.name)) out.push(fs.readFileSync(p, 'utf8')); } };
  walk(path.join(ROOT, 'apps', host));
  return out.join('\n');
};
for (const host of APP_HOSTS) {
  const src = appFiles(host);
  assert.strictEqual(/\bprofiles:\s*true\b/.test(src), host === 'shaper', host + ': the profiles opt-in (Combine / Uncombine) only where its shortcut hosts say');
  assert(/mountDesignBrowser\(\{[^}]*construction:\s*true/.test(src), host + ': mounts the Construction toggle (sketch.construction is in every app)');
}

// ── 2. every declared shortcut is decided ──
const NOT_ACTIONS = {
  'edit.copy': 'clipboard.js: an async copy of the canvas selection (its own key action, clipboardKeyAction), outside this task',
  'edit.cut': 'clipboard.js, as Copy',
  'edit.paste': 'clipboard.js, as Copy',
  'file.save': 'sidebar-projects.js: saves the project (no sketch command)',
  'draw.typeValue': 'the digits typed while drawing are a value, not a command',
  'dim.typeValue': 'the digits typed for a dimension are a value, not a command',
  'dim.place': 'needs the canvas svg and a dimension being placed (input-manager computes both from the key event); not asked in TASK 1177',
  'line.finish': 'handled inside line-tool.js handleLineKeyDown (finishLineChain), a file outside TASK 1177',
  'bezier.finish': 'handled inside bezier-tool.js handleBezierKeyDown (endPath, not exported), a file outside TASK 1177',
  'pattern.ok': 'handled inside pattern-tool.js handlePatternKeyDown (commitPattern), a file outside TASK 1177',
  'fillet.radius': 'opens the Fillet radius box inside fillet-tool.js, a file outside TASK 1177',
  'view.parameters': 'app-footer.js: the key clicks the Parameters button (a window toggle, no sketch command)',
  'view.panHold': 'Pen Plotter Toolpath: a held key (pan while dragging), no command',
};
for (const id of Object.keys(NOT_ACTIONS)) assert(!actionIds.includes(id), id + ' is listed as not an action but is one');
const undecided = SHORTCUTS.map((s) => s.id).filter((id) => !actionIds.includes(id) && !NOT_ACTIONS[id]);
assert.deepStrictEqual(undecided, [], 'declared shortcuts neither an action nor listed with a reason');

// ── 3. runAction ──
const logs = [];
setDebugSink((e) => logs.push(e));
let threw = null, back;
try { back = runAction('no.such', {}); } catch (err) { threw = err; }
assert.strictEqual(threw, null, 'an unknown id does not throw into the app');
assert.strictEqual(back, false, 'an unknown id answers false');
const warn = logs.find((e) => e.level === 'warn' && String(e.args[0]).includes('ERR-ACTION-01'));
assert(warn, 'an unknown id is reported in the Log: ' + JSON.stringify(logs));
assert(String(warn.args[0]).includes('"no.such"'), 'the report names the id');
assert.strictEqual(runAction('toString', {}), false, 'an Object.prototype name is no action');
setDebugSink(null);

function sketch() {
  const engine = createEngine(null); engine.init();
  const state = createSketchState(engine, { x: 0, y: 0, w: 200, h: 200 });
  const a = engine.genJ(); engine.addJoint(a, 0, 0, false);
  const b = engine.genJ(); engine.addJoint(b, 100, 0, false);
  state.shapes.push({ id: 's1', type: 'line', joints: [a, b] });
  return state;
}
{
  const state = sketch();
  assert.strictEqual(runAction('sketch.fix', { state }), false, 'Fix with nothing selected answers false (the key then falls through, as before)');
  state.selectedShapes.add('s1');
  assert.strictEqual(runAction('sketch.fix', { state }), true, 'Fix of a selection answers true');
  assert(state.shapes[0].joints.every((id) => state.joints.get(id).fixed), 'Fix locked the line ends');
  const before = state.history.length;
  runAction('edit.undo', { state });
  assert.strictEqual(state.history.length, before - 1, 'edit.undo undid one step');
  assert(state.shapes[0].joints.every((id) => !state.joints.get(id).fixed), 'the lock is undone');
  runAction('edit.redo', { state });
  assert(state.shapes[0].joints.every((id) => state.joints.get(id).fixed), 'edit.redo locked them again');
}

// ── 4. toggleConstruction ──
{
  const state = sketch();
  const h0 = state.history.length;
  runAction('sketch.construction', { state });
  assert.strictEqual(state.isConstructionMode, true, 'no selection: the mode is on');
  assert.strictEqual(state.history.length, h0, 'the mode is no undo step');
  toggleConstruction(state);
  assert.strictEqual(state.isConstructionMode, false, 'and off again');
  state.selectedShapes.add('s1');
  runAction('sketch.construction', { state });
  assert.strictEqual(state.shapes[0].isConstruction, true, 'a selection: its shapes become construction');
  assert.strictEqual(state.isConstructionMode, false, 'the mode is untouched');
  assert.strictEqual(state.history.length, h0 + 1, 'ONE undo step');
  state.undo();
  assert.strictEqual(!!state.shapes.find((s) => s.id === 's1').isConstruction, false, 'one undo puts it back');
}

// ── 5. the entry points call runAction ──
const ribbon = read('packages/ui/tool-ribbon.js');
assert(/runAction\(t\.shortcut,/.test(ribbon), 'the ribbon action buttons run their shortcut id through runAction');
assert(!/\bdoCombine\(|\bdoUncombine\(|\btoggleFixedSelection\(/.test(ribbon), 'the ribbon keeps no Lock / Combine / Uncombine call of its own');
const im = read('packages/ui/input-manager.js');
for (const id of ['sketch.combine', 'sketch.uncombine', 'sketch.group', 'sketch.ungroup', 'edit.delete', 'edit.cancel', 'sketch.fix', 'mirror.finish']) {
  assert(im.includes(`runAction('${id}'`), 'the keydown runs ' + id + ' through runAction');
}
assert(im.includes("runAction(histAction === 'undo' ? 'edit.undo' : 'edit.redo',"), 'the history keys (undoRedoKeyAction) run edit.undo / edit.redo through runAction');
assert(/runAction\(toolId,/.test(im), 'the tool keys run through runAction');
assert(!/TOOL_SHORTCUTS\s*=/.test(im), 'TOOL_SHORTCUTS is declared once, in actions.js');
const browser = read('packages/ui/design-browser.js');
assert.strictEqual((browser.match(/runAction\('sketch\.construction'/g) || []).length, 1, 'the Construction button and key share one runAction call');
assert(!/constructBtn\.click\(\)/.test(browser), 'the key no longer clicks the button');
assert(!/beginUndoGroup\('toggle construction'\)/.test(browser), 'the construction body lives in toggleConstruction only');

console.log(`actions-1177: ok (${actionIds.length} actions, ${Object.keys(NOT_ACTIONS).length} shortcuts not actions, each with its reason)`);
