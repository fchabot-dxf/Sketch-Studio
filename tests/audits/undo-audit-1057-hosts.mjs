// tests/audits/undo-audit-1057-hosts.mjs — TASK 1057 (AUDIT ONLY, outside the gate): undo / redo in the OTHER hosts (rows H-01..H-16): the shared
// Design tab in Shaper and Pen Plotter (the same draws as SketchStudio), and the host-only edits that join undo, named from the code:
//   Shaper (apps/shaper/src): prepare-stage.js cutEdit / the open operation's session ('cut plan edit'), stock-card.js ('stock thickness'),
//     selection-edit.js ('remove selection', 'clear selections': Fusion selections only, not reachable without the add-in), the SVG import
//     (cut-import.js, the host's data in the same step), fusion-import.js ('import' / 'update': the add-in only);
//   Pen Plotter (apps/penplotter/src): history.js, its OWN stack on the Toolpath / Export stages (toolpath-layers-panel.js + Outline / + Fill,
//     active-layer-panel.js, plot-colors-panel.js, interaction.js); the Design stage = the shared sketch history (hostSnapshot `asked`: only an import
//     carries the plotter's data);
//   Trace: the Edit tab = the shared sketch history; the Trace / Export tabs have no history (apps/trace/src/app.js:56-57). node-app has no Trace host:
//     the live probe covers it.
// The document compared includes the host's data (state.hostSnapshot.capture(): Shaper's cut plan) and Pen Plotter's plotter document.
// Run: node tests/audits/undo-audit-1057-hosts.mjs
import fs from 'node:fs';
import * as K from './undo-audit-1057-kit.js';
import { captureHistorySession } from '../../apps/penplotter/src/history.js'; // the same module instance the page's stages use (its OWN stack's lengths)
const PLOT = { name: 'history.js', undo: () => captureHistorySession().undo.length, redo: () => captureHistorySession().redo.length };
const { runUndo, tool, click, esc2, key, quiet, theApp, line, rect2, circle, fillet, dimension } = K;
const A = () => theApp();
const tab = (name) => quiet(() => { const e = A().document.querySelector(`.sk-header-tab[data-tab="${name}"]`); if (!e) throw new Error('no tab ' + name); A().press(e); A().frames(2); });
const pressSel = (sel) => quiet(() => { const e = A().document.querySelector(sel); if (!e) return 'no ' + sel; A().press(e); A().frames(2); return 'pressed ' + sel; });

// ---- the shared Design tab in the other hosts
for (const host of ['shaper', 'penplotter']) {
  const H = host === 'shaper' ? 'S' : 'P';
  await runUndo(`H-${H}01`, `${host}: Rect 2-Point (the shared Design tab)`, { host, action: async () => { await tool('rect'); A().state.rectMode = 'rect-2pt'; await click(-30, -20); await click(30, 20); await esc2(); await tool('select'); } });
  await runUndo(`H-${H}02`, `${host}: Line chain of 2 segments`, { host, action: async () => { await tool('line'); for (const p of [[-40, -20], [20, -20], [20, 30]]) await click(...p); await esc2(); await tool('select'); } });
  await runUndo(`H-${H}03`, `${host}: Dimension add (typed 60)`, { host, scene: () => line([-40, -20], [20, -20]), action: () => dimension([[-10, -20]], [-10, -32], 60) });
  await runUndo(`H-${H}04`, `${host}: Fillet a rectangle corner`, { host, scene: () => rect2([-30, -20], [30, 20]), action: () => fillet([30, 20], 6) });
  await runUndo(`H-${H}05`, `${host}: Drag a line end`, { host, scene: () => line([-40, -20], [20, 5]), action: () => K.dragW([20, 5], [35, 20]) });
  await runUndo(`H-${H}06`, `${host}: Delete a line`, { host, scene: () => line([-40, -20], [20, -20], [20, 30]), action: async () => { await click(-10, -20); await key('Delete'); } });
}

// ---- Shaper: Prepare (the cut plan rides the shared history) and the stock
const loop = () => rect2([-30, -20], [30, 20]);
const pickLoop = () => quiet(async () => { const pc = A().document.getElementById('prepare-canvas'); const { worldToScreen } = await import('#ui/coords.js'); const p = worldToScreen(pc, { x: 0, y: 0 }); A().click(Math.round(p.x), Math.round(p.y), { target: pc }); A().frames(2); });
await runUndo('H-S10', 'shaper Prepare: the loop picked, Pocket (the operations toolbar), OK (the operation\'s OK: prepare.ok, the button\'s call)', { host: 'shaper', scene: loop, action: async () => { await tab('prepare'); await pickLoop(); const r = await pressSel('#op-type-pocket'); await quiet(() => A().prepare.ok()); return r + ` | ops ${A().prepare.view() ? 'view' : 'no view'}`; } });
await runUndo('H-S11', 'shaper Prepare: Ctrl+Z pressed ON Prepare after Pocket (the router of the Prepare stage)', { host: 'shaper', scene: loop, action: async () => { await tab('prepare'); await pickLoop(); await pressSel('#op-type-pocket'); await quiet(() => A().prepare.ok()); }, extra: () => `stage after ${A().modes.current()}` });
await runUndo('H-S12', 'shaper Prepare: Pocket then a DEPTH step in the open operation (.cut-step), OK', { host: 'shaper', scene: async () => { await loop(); await tab('prepare'); await pickLoop(); await pressSel('#op-type-pocket'); await quiet(() => A().prepare.ok()); await tab('design'); }, action: async () => { await tab('prepare'); const { storeOps } = await import('../../apps/shaper/src/operations-store.js'); const op = storeOps()[0]; if (!op) return 'no operation'; await quiet(() => A().prepare.edit(op.id)); const r = await pressSel('.cut-card .cut-step[data-d="1"]') /* TASK 1108: the cut card's (the Mesh card's size fields have the same stepper) */; await quiet(() => A().prepare.ok()); return r; } });
await runUndo('H-S13', 'shaper: stock THICKNESS 12 (#review-stock-thickness: its value set + its change event; the Review view is not mounted in node, so the field cannot be typed into)', { host: 'shaper', scene: loop, action: async () => quiet(() => { const i = A().document.getElementById('review-stock-thickness'); if (!i) return 'no stock field'; i.value = '12'; i.dispatchEvent(new (A().window.Event)('change', { bubbles: true })); A().frames(2); return 'set 12'; }) });
await runUndo('H-S14', 'shaper: SVG import from the file menu (the host data in the same step)', { host: 'shaper', openOpts: { sidebar: true }, scene: loop, action: async () => quiet(async () => {
  const d = A().document; A().press(d.querySelector('.sk-sidebar-btn')); await A().pause(50);
  const e = d.querySelector('[data-action="import-file"]'); if (!e) return 'no import entry';
  A().press(e); await A().waitFor(() => A().hasFileChooser(), 'the chooser');
  A().chooseFile({ name: 'shapes-mm.svg', text: fs.readFileSync('tests/fixtures/files-1024/shapes-mm.svg', 'utf8') }); await A().pause(300); A().frames(3); return 'imported';
}) });

// ---- Pen Plotter: the Toolpath stage's OWN history (history.js), and the import
await runUndo('H-P10', 'penplotter Toolpath stage: + Outline (a toolpath added; history.js)', { host: 'penplotter', stack: PLOT, scene: loop, action: async () => { await tab('toolpath'); return pressSel('#addOutlineTp'); } });
await runUndo('H-P11', 'penplotter Toolpath stage: + Fill', { host: 'penplotter', stack: PLOT, scene: loop, action: async () => { await tab('toolpath'); return pressSel('#addFillTp'); } });
await runUndo('H-P11b', 'penplotter Toolpath stage: the active layer "Draw outline" box unticked (active-layer-panel.js)', { host: 'penplotter', stack: PLOT, scene: async () => { await loop(); await tab('toolpath'); await pressSel('#addOutlineTp'); }, action: async () => quiet(() => {
  const lab = [...A().document.querySelectorAll('label')].find((l) => l.textContent.trim() === 'Draw outline'); const box = lab && lab.parentElement.querySelector('input[type="checkbox"]');
  if (!box) return 'no Draw outline box'; A().press(box); A().frames(2); return 'unticked (checked now ' + box.checked + ')';
}) });
await runUndo('H-P12', 'penplotter: + Outline on Toolpath, then BACK on Design, Ctrl+Z there (which history?)', { host: 'penplotter', scene: loop, action: async () => { await tab('toolpath'); await pressSel('#addOutlineTp'); await tab('design'); }, extra: () => `stage ${A().router.currentStageId()}` });
await runUndo('H-P13', 'penplotter: SVG import into Design (the import carries the plotter data: hostSnapshot asked)', { host: 'penplotter', openOpts: { sidebar: true }, scene: loop, action: async () => quiet(async () => {
  const d = A().document; const b = d.querySelector('.sk-sidebar-btn'); if (!b) return 'no sidebar'; A().press(b); await A().pause(50);
  const e = d.querySelector('[data-action="import-file"]'); if (!e) return 'no import entry';
  A().press(e); await A().waitFor(() => A().hasFileChooser(), 'the chooser');
  A().chooseFile({ name: 'shapes-mm.svg', text: fs.readFileSync('tests/fixtures/files-1024/shapes-mm.svg', 'utf8') }); await A().pause(300); A().frames(3); return 'imported';
}) });
await K.closeAll();
