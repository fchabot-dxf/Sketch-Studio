// tests/audits/undo-audit-1057-draw.mjs — TASK 1057 (AUDIT ONLY, outside the gate): undo / redo of every DRAWING tool (rows U-01..U-29).
// SketchStudio in Node (tests/helpers/node-app.js): the shape is drawn with the real ribbon tool and real clicks / typed boxes; the kit measures one
// Ctrl+Z, the undo count, Ctrl+Y, Ctrl+Shift+Z, the footer buttons, the solver and save + reload. Run: node tests/audits/undo-audit-1057-draw.mjs
import * as K from './undo-audit-1057-kit.js';
const { runUndo, tool, click, move, esc2, key, quiet, theApp, line, slot, text, dblclick } = K;
const A = () => theApp();
const enter = () => quiet(() => A().enter());
/** type into the draw box's first / second field (the dual box the drawing tools open after their first click) */
const shown = (e) => !!e && !e.hidden && !e.classList.contains('hidden') && e.style.display !== 'none';
const typeBox = (i, v) => quiet(() => {
  const b = A().document.getElementById('dualInput'); const single = A().document.getElementById('dimInput');
  const ins = shown(b) ? [...b.querySelectorAll('input')] : shown(single) ? [single] : [];
  if (!ins[i]) throw new Error('no box field ' + i); ins[i].focus(); ins[i].select(); A().type(String(v));
});
const sel = () => tool('select');

await runUndo('U-01', 'Line: ONE segment (click, click, Esc)', { action: async () => { await tool('line'); await click(-40, 0); await click(30, 10); await esc2(); await sel(); } });
await runUndo('U-02', 'Line: a 3-segment CHAIN (4 clicks, Esc)', { action: async () => { await tool('line'); for (const p of [[-40, -20], [20, -20], [20, 30], [-30, 30]]) await click(...p); await esc2(); await sel(); } });
await runUndo('U-03', 'Line: a CLOSED chain (back on the first point)', { action: async () => { await tool('line'); for (const p of [[-40, -20], [20, -20], [20, 30], [-40, -20]]) await click(...p); await esc2(); await sel(); } });
await runUndo('U-04', 'Line: typed length 50 (click, type 50, Enter)', { action: async () => { await tool('line'); await click(-40, 0); await move(10, 0); await typeBox(0, 50); await enter(); await esc2(); await sel(); } });
await runUndo('U-05', 'Line: a chain started ON an existing line end (shares / glues the point)', { scene: () => line([-40, 0], [0, 0]), action: async () => { await tool('line'); await click(0, 0); await click(20, 30); await esc2(); await sel(); } });
await runUndo('U-06', 'Rect 2-Point', { action: async () => { await tool('rect'); A().state.rectMode = 'rect-2pt'; await click(-30, -20); await click(30, 20); await esc2(); await sel(); } });
await runUndo('U-07', 'Rect Center Point', { action: async () => { await tool('rect'); A().state.rectMode = 'rect-center'; await click(0, 0); await click(30, 20); await esc2(); await sel(); } });
await runUndo('U-08', 'Rect 3-Point', { action: async () => { await tool('rect'); A().state.rectMode = 'rect-3pt'; await click(-30, -20); await click(30, -10); await click(25, 20); await esc2(); await sel(); } });
await runUndo('U-09', 'Rect 2-Point with typed width 40 + height 25 (Enter)', { action: async () => { await tool('rect'); A().state.rectMode = 'rect-2pt'; await click(-30, -20); await move(10, 10); await typeBox(0, 40); await typeBox(1, 25); await enter(); await esc2(); await sel(); } });
await runUndo('U-10', 'Circle: centre + rim click', { action: async () => { await tool('circle'); await click(0, 0); await click(25, 0); await esc2(); await sel(); } });
await runUndo('U-11', 'Circle: centre + typed diameter 40 (Enter)', { action: async () => { await tool('circle'); await click(0, 0); await move(20, 5); await typeBox(0, 40); await enter(); await esc2(); await sel(); } });
await runUndo('U-12', 'Circle started on a line end (centre on an existing point)', { scene: () => line([-40, 0], [0, 0]), action: async () => { await tool('circle'); await click(0, 0); await click(20, 0); await esc2(); await sel(); } });
await runUndo('U-13', 'Arc: Center Point Arc (centre, start, end)', { action: async () => { await tool('arc'); A().state.arcMode = 'arc-cse'; await click(0, 0); await click(30, 0); await click(0, 30); await esc2(); await sel(); } });
await runUndo('U-14', 'Arc: 3-Point Arc (start, end, through)', { action: async () => { await tool('arc'); A().state.arcMode = 'arc-3pt'; await click(-30, 0); await click(30, 0); await click(0, 20); await esc2(); await sel(); } });
await runUndo('U-15', 'Arc started on a line end (tangent / joined start)', { scene: () => line([-40, 0], [0, 0]), action: async () => { await tool('arc'); A().state.arcMode = 'arc-3pt'; await click(0, 0); await click(30, 20); await click(20, 5); await esc2(); await sel(); } });
await runUndo('U-16', 'Polygon: 6 sides (centre, rim)', { action: async () => { await tool('polygon'); await click(0, 0); await click(25, 0); await esc2(); await sel(); } });
await runUndo('U-17', 'Polygon: 5 sides typed in the box', { action: async () => { await tool('polygon'); await click(0, 0); await move(25, 0); await typeBox(1, 5); await click(25, 0); await esc2(); await sel(); } });
await runUndo('U-18', 'Slot: Center to Center (2 centres, width)', { action: () => slot('slot-c2c', [-30, 0], [30, 0], [30, 8]) });
await runUndo('U-19', 'Slot: Overall (2 ends, width)', { action: () => slot('slot-overall', [-40, 0], [40, 0], [40, 8]) });
await runUndo('U-20', 'Slot: Center Point (centre, end, width)', { action: () => slot('slot-center', [0, 0], [30, 0], [30, 8]) });
await runUndo('U-21', 'Slot: Three Point Arc (start, end, through, width)', { action: () => slot('slot-arc-3pt', [-30, 0], [30, 0], [0, 20], [0, 28]) });
await runUndo('U-22', 'Slot: Center Point Arc (centre, start, end, width)', { action: () => slot('slot-arc-center', [0, 0], [30, 0], [0, 30], [0, 38]) });
await runUndo('U-23', 'Bezier: 3 corner anchors (3 clicks), Enter', { action: async () => { await tool('bezier'); await click(-40, 0); await click(0, 30); await click(40, 0); await enter(); await esc2(); await sel(); } });
await runUndo('U-24', 'Bezier: 2 anchors, each a press-DRAG (smooth handles), Enter', { action: async () => { await tool('bezier'); await K.dragW([-40, 0], [-30, 20]); await K.dragW([40, 0], [50, -20]); await enter(); await esc2(); await sel(); } });
await runUndo('U-25', 'Text: click, type "Hi", OK (Ctrl+Enter)', { action: () => text([-20, 0], 'Hi') });
await runUndo('U-26', 'Text EDIT: double-click an existing text, type "!" , OK (Ctrl+Enter)', { scene: () => text([-20, 0], 'Hi'), action: async () => {
  const t = K.shapesOf((s) => s.type === 'text')[0]; if (!t) return 'no text shape';
  const j = A().state.joints.get(t.joints[0]); await dblclick(j.x + 2, j.y + 2);
  return quiet(async () => { const ed = A().document.querySelector('.sk-text-editor textarea'); if (!ed) return 'no editor opened by the double-click'; ed.focus(); A().type('!'); await A().pause(30); A().key('Enter', { ctrl: true }); return 'edited'; });
} });
await runUndo('U-27', 'Close path: an open 3-line chain, the Close tool on it', { scene: () => line([-40, -20], [20, -20], [20, 30], [-30, 30]), action: async () => { await tool('closePath'); await click(20, 5); await esc2(); await sel(); } });
await runUndo('U-28', 'Close path: the chain SELECTED, then the Close tool (closes the selection at once)', { scene: () => line([-40, -20], [20, -20], [20, 30], [-30, 30]), action: async () => { await click(-10, -20); await click(20, 5, { shift: true }); await click(-5, 30, { shift: true }); await tool('closePath'); await esc2(); await sel(); } });
await runUndo('U-29', 'Paste: a line copied (Ctrl+C) and pasted (Ctrl+V)', { scene: () => line([-40, 0], [0, 0]), action: async () => { await click(-20, 0); await key('c', { ctrl: true }); await key('v', { ctrl: true }); await esc2(); } });
await K.closeAll();
