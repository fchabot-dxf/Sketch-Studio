// tests/audits/undo-audit-1057-modify.mjs — TASK 1057 (AUDIT ONLY, outside the gate): undo / redo of every EDIT of existing geometry: drags (point,
// line body, arc, circle, corner, a selection), Trim, Break, Fillet (and its arc deleted), the fillet that EXTENDS two lines, Mirror, the patterns
// (and a pattern's quantity edited), Offset, the transform box (move / rotate / scale of a group), the delete variants, Group / Ungroup / Enter group,
// Construction, Import SVG / DXF, a template (a new tab): rows U-70..U-119. Run: node tests/audits/undo-audit-1057-modify.mjs
import fs from 'node:fs';
import * as K from './undo-audit-1057-kit.js';
const { runUndo, tool, click, esc2, key, quiet, theApp, line, rect2, circle, polygon, arc3, slotCC, fillet, offset, mirror, rectPattern, circPattern, selectAt,
  dragW, jp, lines, shapesOf, con, pickConstraint, contextRow, onShape, dimension, dblclick, W } = K;
const A = () => theApp();
const T = (type, extra = () => true) => (c) => c.type === type && extra(c);

// ---- drags (the Select tool)
const lineDim = async () => { await line([-40, -20], [20, -20]); await dimension([[-10, -20]], [-10, -32], 60); };
await runUndo('U-70', 'Drag a free line END 20 mm', { scene: () => line([-40, -20], [20, 5]), action: () => dragW([20, 5], [35, 20]) });
await runUndo('U-71', 'Drag a line BODY (mid) 20 mm', { scene: () => line([-40, -20], [20, 5]), action: () => dragW([-10, -7.5], [5, 10]) });
await runUndo('U-72', 'Drag a rectangle CORNER (the rect\'s H/V keep it a rectangle)', { scene: () => rect2([-30, -20], [30, 20]), action: () => dragW([30, 20], [45, 30]) });
await runUndo('U-73', 'Drag a rectangle SIDE (body)', { scene: () => rect2([-30, -20], [30, 20]), action: () => dragW([30, 0], [45, 5]) });
await runUndo('U-74', 'Drag a circle RIM (changes the radius)', { scene: () => circle([0, 0], 20), action: () => dragW([20, 0], [30, 0]) });
await runUndo('U-75', 'Drag a circle CENTRE (moves it)', { scene: () => circle([10, 10], 20), action: () => dragW([10, 10], [25, 20]) });
await runUndo('U-76', 'Drag an arc RIM (body)', { scene: () => arc3([0, 0], [30, 0], [0, 30]), action: async () => { const a = shapesOf((s) => s.type === 'arc')[0]; const p = onShape(a.id, 0.5); await dragW(p, [p[0] + 10, p[1] + 10]); } });
await runUndo('U-77', 'Drag an arc END point', { scene: () => arc3([0, 0], [30, 0], [0, 30]), action: () => dragW([30, 0], [25, -15]) });
await runUndo('U-78', 'Drag a point of a DIMENSIONED line (the dimension holds the length)', { scene: lineDim, action: () => dragW([20, -20], [30, 10]) });
await runUndo('U-79', 'Drag a SELECTION of 2 lines (box-selected, then a body dragged)', { scene: async () => { await line([-40, -20], [-10, -20]); await line([0, 10], [30, 10]); }, action: async () => { await dragW([-50, 30], [40, -30]); await dragW([-25, -20], [-15, -5]); } });
await runUndo('U-80', 'A press with NO move on a point (a click, not a drag)', { scene: () => line([-40, -20], [20, 5]), action: () => dragW([20, 5], [20, 5], undefined, 1) });

// ---- trim / break / extend
const cross = async () => { await line([-40, 0], [40, 0]); await line([0, -30], [0, 30]); };
await runUndo('U-81', 'Trim: a crossing line, one end piece clicked', { scene: cross, action: async () => { await tool('trim'); await click(25, 0); await esc2(); await tool('select'); } });
await runUndo('U-82', 'Trim: a whole line with no crossing (Trim deletes it)', { scene: () => line([-40, 20], [40, 20]), action: async () => { await tool('trim'); await click(0, 20); await esc2(); await tool('select'); } });
await runUndo('U-83', 'Break: a line clicked at a point (split in two)', { scene: () => line([-40, 0], [40, 0]), action: async () => { await tool('break'); await click(10, 0); await esc2(); await tool('select'); } });
await runUndo('U-84', 'Break: at a crossing (split at the intersection)', { scene: cross, action: async () => { await tool('break'); await click(20, 0); await esc2(); await tool('select'); } });
await runUndo('U-85', 'Extend (there is no Extend tool): Fillet on two lines that do NOT touch extends them to the corner', { scene: async () => { await line([-40, 0], [-10, 0]); await line([0, 10], [0, 40]); }, action: async () => { await tool('fillet'); await click(-20, 0); await click(0, 25); const box = A().document.getElementById('fillet-radius-input'); if (box) await quiet(() => { box.focus(); box.select(); A().type('5'); A().enter(); }); await esc2(); await tool('select'); return box ? 'box' : 'no box'; } });

// ---- fillet
await runUndo('U-86', 'Fillet a rectangle corner (click the corner, 6, Enter)', { scene: () => rect2([-30, -20], [30, 20]), action: () => fillet([30, 20], 6) });
await runUndo('U-87', 'Fillet a Line-chain corner (glued)', { scene: () => line([-40, -20], [20, -20], [20, 30]), action: () => fillet([20, -20], 8) });
await runUndo('U-88', 'Delete the FILLET ARC (click the arc, Delete)', { scene: async () => { await rect2([-30, -20], [30, 20]); await fillet([30, 20], 6); }, action: async () => { const a = shapesOf((s) => s.type === 'arc')[0]; await click(...onShape(a.id, 0.5)); await key('Delete'); } });
await runUndo('U-89', 'Fillet radius EDIT (its radius dimension double-clicked, 10, Enter)', { scene: async () => { await rect2([-30, -20], [30, 20]); await fillet([30, 20], 6); }, action: async () => {
  const c = A().state.constraints.find((x) => x.type === 'distance' && x.isRadius); if (!c) return 'the fillet has no radius dimension';
  const idx = A().state.constraints.indexOf(c); const lab = () => A().svg.querySelector(`.dim-label[data-constraint-idx="${idx}"]`); if (!lab()) return 'no label';
  const g = Array.isArray(c.glyphPos) ? c.glyphPos[0] : c.glyphPos; await quiet(async () => { const p = W(g.x, g.y); A().dblclick(p.x, p.y, { target: lab }); const i = A().document.getElementById('dimInput'); i.focus(); i.select(); A().key('a', { ctrl: true }); A().type('10'); A().enter(); });
  return 'edited';
} });

// ---- mirror / patterns / offset
const mirScene = async () => { await line([-40, 30], [-40, -30]); await rect2([-30, -10], [-10, 10]); };
const rectSides = [[-20, -10], [-30, 0], [-20, 10], [-10, 0]];
await runUndo('U-90', 'Mirror: a rectangle about a line (select, Mirror, the line, Enter)', { scene: mirScene, action: () => mirror(rectSides, [-40, 0]) });
await runUndo('U-91', 'Mirror about the Y axis', { scene: () => rect2([10, -10], [30, 10]), action: () => mirror([[20, -10], [10, 0], [20, 10], [30, 0]], [0, 45]) });
const patScene = () => rect2([-90, -10], [-70, 10]);
const patSides = [[-80, -10], [-90, 0], [-80, 10], [-70, 0]];
await runUndo('U-92', 'Rectangular pattern: quantity 3, distance 60, OK', { scene: patScene, action: () => rectPattern(patSides, 3, 60) });
await runUndo('U-93', 'Circular pattern: a line about the origin (default count), OK', { scene: () => line([20, 0], [40, 0]), action: () => circPattern([[30, 0]], [0, 0]) });
await runUndo('U-94', 'Pattern EDIT: double-click the pattern label, quantity +1 (the spinner), OK', { scene: async () => { await patScene(); await rectPattern(patSides, 3, 60); }, action: async () => {
  const c = con(T('rectangularPattern')); const idx = A().state.constraints.indexOf(c); const lab = () => A().svg.querySelector(`.dim-label[data-constraint-idx="${idx}"]`);
  if (!lab()) return 'no pattern label';
  const g = Array.isArray(c.glyphPos) ? c.glyphPos[0] : c.glyphPos; await quiet(() => { const p = W(g.x, g.y); A().tool('select'); A().dblclick(p.x, p.y, { target: lab }); });
  const upB = A().document.querySelector('.sk-pattern-dialog [data-spin-for="Quantity 1"][data-spin="up"]');
  if (!upB) return 'no pattern dialog after the double-click';
  await quiet(() => { upB.click(); A().frames(); A().enter(); }); await esc2(); return 'quantity +1';
} });
await runUndo('U-95', 'Pattern: delete ONE copy (a copy\'s side clicked, Delete: the instance is suppressed)', { scene: async () => { await patScene(); await rectPattern(patSides, 3, 60); }, action: async () => { await click(-20, -10); await key('Delete'); } });
await runUndo('U-96', 'Pattern: delete the pattern label (the copies go)', { scene: async () => { await patScene(); await rectPattern(patSides, 3, 60); }, action: async () => { const ok = await pickConstraint(T('rectangularPattern'))(); await key('Delete'); return ok ? 'picked' : 'PICK FAILED'; } });
const offScene = () => rect2([-20, -10], [20, 20]);
await runUndo('U-97', 'Offset: a rectangle outward 5 (curve, side, 5, Enter)', { scene: offScene, action: () => offset([0, -10], [0, -20], 5) });
await runUndo('U-98', 'Offset: delete the offset COPY (a copy side clicked, Delete)', { scene: async () => { await offScene(); await offset([0, -10], [0, -20], 5); }, action: async () => { await click(0, -15); await key('Delete'); } });
await runUndo('U-99', 'Offset distance EDIT (its dimension double-clicked, 8, Enter)', { scene: async () => { await offScene(); await offset([0, -10], [0, -20], 5); }, action: async () => {
  const c = A().state.constraints.find((x) => x.type === 'offset'); if (!c) return 'no offset relation';
  const idx = A().state.constraints.indexOf(c); const lab = () => A().svg.querySelector(`.dim-label[data-constraint-idx="${idx}"]`); if (!lab()) return 'no label';
  const g = Array.isArray(c.glyphPos) ? c.glyphPos[0] : c.glyphPos; await quiet(async () => { const p = W(g.x, g.y); A().dblclick(p.x, p.y, { target: lab }); const i = A().document.getElementById('dimInput'); i.focus(); i.select(); A().key('a', { ctrl: true }); A().type('8'); A().enter(); });
  return 'edited';
} });

// ---- groups and the transform box
const grouped = async () => { await rect2([-30, -20], [30, 20]); await dragW([-50, 40], [50, -40]); await key('g', { ctrl: true }); await esc2(); };
const selectGroup = async () => { await click(0, 20); await quiet(() => A().pause(600)); }; // a member's click selects the whole group (then a pause: the next press is not a double click)
const handle = (h) => { const e = A().svg.querySelector(`.tbox-handle[data-handle="${h}"]`); if (!e) return null; const m = /translate\(([-\d.e]+)[ ,]([-\d.e]+)\)/.exec(e.getAttribute('transform') || ''); return m ? [+m[1], +m[2]] : null; };
await runUndo('U-100', 'Group: box-select a rectangle, Ctrl+G', { scene: () => rect2([-30, -20], [30, 20]), action: async () => { await dragW([-50, 40], [50, -40]); await key('g', { ctrl: true }); } });
await runUndo('U-101', 'Ungroup: the group selected, Ctrl+Shift+G', { scene: grouped, action: async () => { await selectGroup(); await key('G', { ctrl: true, shift: true }); } });
await runUndo('U-102', 'Enter group (right-click a member > Enter group): session only', { scene: grouped, action: async () => contextRow([0, 20], /^grp-enter$/), extra: () => `enteredGroupId after the probe ${A().state.enteredGroupId}` });
await runUndo('U-103', 'Move a group (drag a member: the group moves as one block)', { scene: grouped, action: async () => { await selectGroup(); await dragW([0, 20], [15, 30]); } });
/** the transform's confirm (a rotate that removes H / V constraints asks first: #ui/template-picker.js openChoiceModal): its first answer pressed */
const confirmRotate = () => quiet(async () => { await A().pause(20); const b = [...A().document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Rotate'); if (!b) return 'no confirm'; A().press(b); await A().pause(20); A().frames(2); return 'confirmed Rotate'; });
await runUndo('U-104', 'Transform box: ROTATE handle dragged (about the box centre), the H/V confirm answered Rotate', { scene: async () => { await grouped(); await selectGroup(); }, action: async () => { const h = handle('rotate'); if (!h) return 'no rotate handle'; await dragW(h, [h[0] + 30, h[1] - 10]); return 'rotated from ' + h.map((v) => v.toFixed(1)) + '; ' + await confirmRotate(); } });
await runUndo('U-104b', 'Transform box: ROTATE handle dragged on a group with NO H/V (a circle + a slanted line: no confirm)', { scene: async () => { await circle([10, 10], 15); await line([-20, -20], [25, -5]); await dragW([-50, 40], [50, -40]); await key('g', { ctrl: true }); await esc2(); await click(25, 10); await quiet(() => A().pause(600)); }, action: async () => { const h = handle('rotate'); if (!h) return 'no rotate handle'; await dragW(h, [h[0] + 30, h[1] - 10]); return 'rotated'; } });
await runUndo('U-105', 'Transform box: a CORNER (scale) handle dragged', { scene: async () => { await grouped(); await selectGroup(); }, action: async () => { const ids = [...A().svg.querySelectorAll('.tbox-handle')].map((e) => e.dataset.handle).filter((x) => x.startsWith('scale-')); const h = ids[0] && handle(ids[0]); if (!h) return 'no scale handle'; await dragW(h, [h[0] * 1.3, h[1] * 1.3]); return ids[0] + ' dragged'; } });
await runUndo('U-106', 'Transform box: rotate handle CLICKED, typed angle 30, Enter', { scene: async () => { await grouped(); await selectGroup(); }, action: async () => { const h = handle('rotate'); if (!h) return 'no rotate handle'; await click(...h); const typed = await quiet(() => { const i = A().document.getElementById('tbox-input'); if (!i || i.classList.contains('hidden')) return 'no typed box'; i.focus(); i.select(); A().type('30'); A().enter(); return 'typed 30'; }); return typed + '; ' + await confirmRotate(); } });
await runUndo('U-107', 'Group lock (right-click > Lock size & angle)', { scene: grouped, action: () => contextRow([0, 20], /^grp-lock-size$/) });

// ---- delete variants
await runUndo('U-108', 'Delete a POINT (the point rule: a line end clicked, Delete)', { scene: () => line([-40, -20], [20, -20], [20, 30]), action: async () => { await click(20, 30); await key('Delete'); } });
await runUndo('U-109', 'Delete a SHAPE (a line clicked, Delete)', { scene: () => line([-40, -20], [20, -20], [20, 30]), action: async () => { await click(-10, -20); await key('Delete'); } });
await runUndo('U-110', 'Delete a BOX SELECTION (half the drawing)', { scene: async () => { await rect2([-60, -20], [-20, 20]); await circle([30, 0], 15); await lineDim(); }, action: async () => { await dragW([-70, 30], [-10, -30]); await key('Delete'); } });
await runUndo('U-111', 'Delete with the footer red X (a circle selected)', { scene: () => circle([0, 0], 20), action: async () => { await click(20, 0); return K.pressId('btn-delete-selection'); } });
await runUndo('U-112', 'Clear sketch (the footer trash, confirm)', { scene: async () => { await rect2([-60, -20], [-20, 20]); await circle([30, 0], 15); }, action: async () => {
  const b = A().document.getElementById('btn-clear-sketch') || A().document.querySelector('[data-action="clear-sketch"]'); if (!b) return 'no clear button: ' + [...A().document.querySelectorAll('.sk-footer button')].map((x) => x.id).join(',');
  await quiet(() => A().press(b)); const ok = [...A().document.querySelectorAll('button')].find((x) => /^(clear|delete|ok|yes)/i.test(x.textContent.trim()) && x !== b && x.closest('.sk-footer-confirm'));
  if (ok) await quiet(() => A().press(ok)); if (ok) await quiet(() => A().pause(30)); return ok ? 'confirmed "' + ok.textContent.trim() + '"' : 'no confirm';
} });

// ---- construction, import, template
await runUndo('U-113', 'Construction ON (a line selected, X)', { openOpts: { designBrowser: true }, scene: () => line([-40, -20], [20, -20]), action: async () => { await click(-10, -20); await key('x'); } });
await runUndo('U-114', 'Construction ON for a 2-line selection (X): one step?', { openOpts: { designBrowser: true }, scene: () => line([-40, -20], [20, -20], [20, 30]), action: async () => { await click(-10, -20); await click(20, 5, { shift: true }); await key('x'); } });
const importVia = (file) => async () => quiet(async () => {
  const d = A().document; d.querySelector('.sk-sidebar-btn') && A().press(d.querySelector('.sk-sidebar-btn')); await A().pause(50);
  const e = d.querySelector('[data-action="import-file"]'); if (!e) return 'no import entry';
  A().press(e); await A().waitFor(() => A().hasFileChooser(), 'the chooser');
  A().chooseFile({ name: file.split('/').pop(), text: fs.readFileSync(file, 'utf8') }); await A().pause(200); A().frames(3);
  return 'imported ' + file.split('/').pop();
});
await runUndo('U-115', 'Import SVG (the sidebar\'s Import SVG / DXF..., the file chooser)', { openOpts: { sidebar: true }, scene: () => line([-40, -20], [20, -20]), action: importVia('tests/fixtures/files-1024/shapes-mm.svg') });
await runUndo('U-116', 'Import DXF (the same entry)', { openOpts: { sidebar: true }, scene: () => line([-40, -20], [20, -20]), action: importVia('tests/fixtures/dxf/part-mm.dxf') });
await runUndo('U-114b', 'Construction ON with the canvas-corner Construction BUTTON (a line selected)', { openOpts: { designBrowser: true }, scene: () => line([-40, -20], [20, -20]), action: async () => { await click(-10, -20); const b = A().document.querySelector('.sk-canvas-corner button[aria-pressed]') || [...A().document.querySelectorAll('.sk-canvas-corner button')].find((x) => /Construction/.test(x.title)); if (!b) return 'no construction button'; await quiet(() => A().press(b)); return 'pressed'; } });
// the SKETCHES browser (the sketch tree: + New sketch, the eye, rename): shown where the host opts in (probe looks for it in each host)
for (const host of ['sketchstudio', 'shaper']) {
  const tree = (sel) => A().document.querySelector(sel);
  await runUndo('U-117-' + host, `${host}: + New sketch in the SKETCHES browser`, { host, openOpts: { designBrowser: true }, scene: () => line([-40, -20], [20, -20]), action: async () => { const b = tree('.sk-tree-add'); if (!b) return 'no sketch tree in this host'; await quiet(() => A().press(b)); return 'pressed +'; } });
  await runUndo('U-118-' + host, `${host}: hide a sketch (its eye)`, { host, openOpts: { designBrowser: true }, scene: () => line([-40, -20], [20, -20]), action: async () => { const b = tree('.sk-sketch-eye'); if (!b) return 'no sketch tree in this host'; await quiet(() => A().press(b)); return 'pressed eye'; } });
  await runUndo('U-119-' + host, `${host}: rename a sketch (double-click its name, type, Enter)`, { host, openOpts: { designBrowser: true }, scene: () => line([-40, -20], [20, -20]), action: async () => {
    const n = tree('.sk-sketch-name'); if (!n) return 'no sketch tree in this host';
    return quiet(() => { n.dispatchEvent(new (A().window.MouseEvent)('dblclick', { bubbles: true })); A().frames(); const i = tree('.sk-sketch-rename'); if (!i) return 'no rename box'; A().key('a', { ctrl: true }); A().type('Base'); A().enter(); return 'renamed'; });
  } });
}
await K.closeAll();
