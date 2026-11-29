// tests/audits/undo-audit-1057-constraints.mjs — TASK 1057 (AUDIT ONLY, outside the gate): undo / redo of every CONSTRAINT tool (add, glyph delete,
// Delete Coincident split, Lock) and of DIMENSIONS (add, edit value, delete, driving / driven, label move): rows U-30..U-69.
// SketchStudio in Node: scenes drawn with the real tools, picks with real clicks (glyph ink, label DOM targets), the right-click menu's rows.
// Run: node tests/audits/undo-audit-1057-constraints.mjs
import * as K from './undo-audit-1057-kit.js';
const { runUndo, tool, click, esc2, key, quiet, theApp, line, rect2, circle, polygon, slotCC, arc3, constrain, dimension, pickConstraint, con, contextRow, labelOf, jp, lines, shapesOf } = K;
const A = () => theApp();
const T = (type, extra = () => true) => (c) => c.type === type && extra(c);
const del = () => key('Delete');
/** pick a constraint the user's way, then Delete */
const pickDel = (pred) => async () => { const ok = await pickConstraint(pred)(); await del(); return ok ? 'picked' : 'PICK FAILED'; };

const two = async () => { await line([-40, -20], [20, -5]); await line([-40, 20], [20, 40]); };
const glued2 = async () => { await line([-40, 10], [10, 10]); await line([20, 30], [40, -20]); };

// ---- constraint tools: ADD
await runUndo('U-30', 'Coincident tool: two separate line ends', { scene: glued2, action: () => constrain('coincident', [10, 10], [20, 30]) });
await runUndo('U-31', 'H/V tool on a slanted line', { scene: () => line([-40, -20], [20, 5]), action: () => constrain('hv', [-10, -7.5]) });
await runUndo('U-32', 'Parallel tool', { scene: two, action: () => constrain('parallel', [-10, -12.5], [-10, 30]) });
await runUndo('U-33', 'Perpendicular tool', { scene: two, action: () => constrain('perp', [-10, -12.5], [-10, 30]) });
await runUndo('U-34', 'Collinear tool', { scene: async () => { await line([-40, -20], [-10, -18]); await line([10, 10], [40, 20]); }, action: () => constrain('collinear', [-25, -19], [25, 15]) });
await runUndo('U-35', 'Tangent tool: a line and a circle', { scene: async () => { await line([-40, -30], [40, -25]); await circle([0, 10], 20); }, action: () => constrain('tangent', [-20, -28.75], [20, 10]) });
await runUndo('U-36', 'Equal tool: two lines', { scene: two, action: () => constrain('equal', [-10, -12.5], [-10, 30]) });
await runUndo('U-37', 'Midpoint tool: a line end onto another line', { scene: async () => { await line([-40, -20], [40, -20]); await line([10, 30], [15, 5]); }, action: () => constrain('midpoint', [15, 5], [-20, -20]) });
await runUndo('U-38', 'Symmetric tool: 2 line ends about a vertical line', { scene: async () => { await line([0.5, 40], [0.5, -40]); await line([-30, 10], [-20, 30]); await line([30, 12], [20, -30]); }, action: () => constrain('symmetric', [-30, 10], [30, 12], [0.5, 25]) });
await runUndo('U-39', 'Lock (F key) on a selected line end', { scene: () => line([-40, 10], [20, 10]), action: async () => { await click(20, 10); await key('f'); await esc2(); } });
await runUndo('U-40', 'Lock from the right-click menu on a line end', { scene: () => line([-40, 10], [20, 10]), action: async () => contextRow([20, 10], /^geo-lock$/) });
await runUndo('U-41', 'A constraint the solver REFUSES (Parallel on two lines already perpendicular)', { scene: async () => { await two(); await constrain('perp', [-10, -12.5], [-10, 30]); }, action: () => constrain('parallel', [-10, -12.5], [-10, 30]) });

// ---- constraint glyphs: DELETE
await runUndo('U-42', 'Delete the Horizontal glyph (click its ink, Delete)', { scene: () => line([-40, 10], [20, 10]), action: pickDel(T('horizontal')) });
await runUndo('U-43', 'Delete the Coincident glyph of 2 glued ends', { scene: async () => { await glued2(); await constrain('coincident', [10, 10], [20, 30]); }, action: pickDel(T('coincident')) });
await runUndo('U-44', 'Delete the Parallel glyph', { scene: async () => { await two(); await constrain('parallel', [-10, -12.5], [-10, 30]); }, action: pickDel(T('parallel')) });
await runUndo('U-45', 'Delete a Tangent glyph of a slot (side + cap)', { scene: () => slotCC([-30, 10], [20, 10], 16), action: pickDel(T('tangent')) });
await runUndo('U-46', 'Delete the Equal glyph', { scene: async () => { await two(); await constrain('equal', [-10, -12.5], [-10, 30]); }, action: pickDel(T('equal')) });
await runUndo('U-47', 'Delete the Symmetric glyph', { scene: async () => { await line([0.5, 40], [0.5, -40]); await line([-30, 10], [-20, 30]); await line([30, 12], [20, -30]); await constrain('symmetric', [-30, 10], [30, 12], [0.5, 25]); }, action: pickDel(T('symmetric')) });
await runUndo('U-48', 'Delete the Polygon constraint mark (frees the polygon)', { scene: () => polygon([-30, 10], 20), action: pickDel(T('polygon')) });
await runUndo('U-49', 'Delete a glyph through the right-click menu (Tangent > Delete constraint)', { scene: () => slotCC([-30, 10], [20, 10], 16), action: async () => { await quiet(() => A().frames(2)); const c = con(T('tangent')); return contextRow({ screen: K.glyphInk(c) }, /^con-delete$/); } });
await runUndo('U-50', 'Delete Coincident (right-click a Line-chain corner > Delete Coincident): the corner splits', { scene: () => line([-40, 10], [10, 10], [10, 40]), action: async () => { await click(10, 10); return contextRow([10, 10], /^geo-delete-coincident$/); } });
await runUndo('U-51', 'Delete Coincident on a SHARED polygon corner (split the point)', { scene: () => polygon([-30, 10], 20), action: async () => { const p = jp(lines()[0].joints[0]); await click(...p); return contextRow(p, /^geo-delete-coincident$/); } });
// ---- dimensions
const lineDim = async () => { await line([-40, -20], [20, -20]); await dimension([[-10, -20]], [-10, -32], 60); };
const dimC = () => con(T('distance'));
/** double-click the label, type, Enter (the dimension edit box) */
const editDim = (text) => async () => {
  const c = dimC(); const lab = labelOf(c); if (!lab()) return 'no label';
  const g = Array.isArray(c.glyphPos) ? c.glyphPos[0] : c.glyphPos;
  await quiet(async () => { const p = K.W(g.x, g.y); A().tool('select'); A().esc(); A().dblclick(p.x, p.y, { target: lab }); });
  return quiet(async () => {
    const i = A().document.getElementById('dimInput'); if (!i || i.classList.contains('hidden')) return 'edit box did not open';
    i.focus(); i.select(); A().key('a', { ctrl: true }); A().type(text); A().enter();
    return 'edited, box ' + (i.classList.contains('hidden') ? 'closed' : 'STILL OPEN');
  });
};
await runUndo('U-53', 'Dimension ADD: line length, typed 60, Enter', { scene: () => line([-40, -20], [20, -20]), action: () => dimension([[-10, -20]], [-10, -32], 60) });
await runUndo('U-54', 'Dimension ADD: the measured value kept (Enter, nothing typed)', { scene: () => line([-40, -20], [20, -20]), action: () => dimension([[-10, -20]], [-10, -32]) });
await runUndo('U-55', 'Dimension ADD: angle between two lines, typed 30', { scene: two, action: () => dimension([[-10, -12.5], [-10, 30]], [30, 15], 30) });
await runUndo('U-56', 'Dimension ADD: arc radius, typed 25', { scene: () => arc3([10, 10], [30, 10], [10, 30]), action: async () => dimension([K.onShape(shapesOf((s) => s.type === 'arc')[0].id, 0.5)], [35, 35], 25) });
await runUndo('U-57', 'Dimension ADD: circle diameter, typed 40', { scene: () => circle([10, 10], 15), action: () => dimension([[25, 10]], [40, 30], 40) });
await runUndo('U-58', 'Dimension ADD: point to point (two line ends), typed 50', { scene: two, action: () => dimension([[-40, -20], [20, 40]], [40, 0], 50) });
await runUndo('U-59', 'Dimension ADD: a REDUNDANT one (the same line length again: placed driven)', { scene: lineDim, action: () => dimension([[-10, -20]], [-10, -45]) });
await runUndo('U-60', 'Dimension EDIT value: double-click the label, type 45, Enter', { scene: lineDim, action: editDim('45') });
await runUndo('U-61', 'Dimension EDIT to a formula: d1 = 20 + 25', { scene: lineDim, action: editDim('20 + 25') });
await runUndo('U-62', 'Dimension EDIT refused (0: a line collapses)', { scene: lineDim, action: editDim('0') });
await runUndo('U-63', 'Dimension DELETE: the label picked, Delete', { scene: lineDim, action: pickDel(T('distance')) });
await runUndo('U-64', 'Dimension DELETE: right-click the label > Delete dimension', { scene: lineDim, action: async () => { const c = dimC(); const g = Array.isArray(c.glyphPos) ? c.glyphPos[0] : c.glyphPos; return contextRow([g.x, g.y], /^dim-delete$/, { target: labelOf(c) }); } });
await runUndo('U-65', 'Dimension driving -> REFERENCE (right-click > Reference dimension)', { scene: lineDim, action: async () => { const c = dimC(); const g = Array.isArray(c.glyphPos) ? c.glyphPos[0] : c.glyphPos; return contextRow([g.x, g.y], /^dim-reference$/, { target: labelOf(c) }); } });
await runUndo('U-66', 'Dimension reference -> DRIVING (right-click > Driving dimension)', { scene: async () => { await lineDim(); const c = dimC(); const g = Array.isArray(c.glyphPos) ? c.glyphPos[0] : c.glyphPos; await contextRow([g.x, g.y], /^dim-reference$/, { target: labelOf(c) }); }, action: async () => { const c = dimC(); const g = Array.isArray(c.glyphPos) ? c.glyphPos[0] : c.glyphPos; return contextRow([g.x, g.y], /^dim-driving$/, { target: labelOf(c) }); } });
await runUndo('U-67', 'Dimension label MOVE: drag the label 15 mm down', { scene: lineDim, action: async () => { const c = dimC(); const g = Array.isArray(c.glyphPos) ? c.glyphPos[0] : c.glyphPos; const lab = labelOf(c); await quiet(() => { const a = K.W(g.x, g.y), b = K.W(g.x + 5, g.y - 15); A().drag(a, b, 8, { target: lab }); }); } });
/** the Parameters window (Shift+P, the footer's key), a row's Expression cell typed, Enter */
const paramCell = (name, text) => async () => {
  await key('P', { shift: true });
  return quiet(async () => {
    const win = A().document.querySelector('.sk-pwin'); if (!win) return 'no Parameters window';
    const cell = win.querySelector(`tr[data-name="${name}"] input[data-col="expression"]`); if (!cell) return 'no expression cell for ' + name;
    A().press(cell); cell.focus(); cell.select(); A().key('a', { ctrl: true }); A().type(text); A().enter();
    const close = win.querySelector('.sk-dock-close'); if (close) A().press(close);
    return 'typed ' + text;
  });
};
await runUndo('U-68', 'Dimension EDIT in the Parameters window (Shift+P, d1 Expression cell, 70, Enter)', { scene: lineDim, action: paramCell('d1', '70') });
await runUndo('U-68b', 'User parameter ADD in the Parameters window (+ Add, name w, Enter, 12, Enter)', { scene: lineDim, action: async () => { await key('P', { shift: true }); return quiet(() => { const b = A().document.querySelector('.sk-pwin .pt-add'); if (!b) return 'no + Add'; A().press(b); A().type('w'); A().enter(); A().type('12'); A().enter(); const close = A().document.querySelector('.sk-pwin .sk-dock-close'); if (close) A().press(close); return 'added w = 12'; }); } });
await runUndo('U-69', 'Dimension drives a SECOND line by formula (d2 = d1 * 2), then d1 edited to 40', { scene: async () => { await lineDim(); await line([-40, 20], [20, 20]); await dimension([[-10, 20]], [-10, 32], 'd1 * 2'); }, action: async () => {
  const c = con((x) => x.name === 'd1'); const lab = labelOf(c); const g = Array.isArray(c.glyphPos) ? c.glyphPos[0] : c.glyphPos;
  await quiet(async () => { const p = K.W(g.x, g.y); A().dblclick(p.x, p.y, { target: lab }); const i = A().document.getElementById('dimInput'); i.focus(); i.select(); A().key('a', { ctrl: true }); A().type('40'); A().enter(); });
} });
await K.closeAll();
