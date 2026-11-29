// tests/undo-fix-1058-node.test.js — TASK 1058: the undo bugs of the undo / redo audit (task 1057, docs/UNDO-AUDIT-1057.md), through the app's own
// listeners (tests/helpers/node-app.js). One case per finding:
//   F-1 Undo (Ctrl+Z and the footer Undo) during a point or line-body DRAG cancels the drag like Esc: back where it started, no step added, none
//       undone, no stale Redo; the NEXT Undo undoes the previous finished step (advisor ruling: a drag is a pending pick, TASK 1030 I-05)
//   F-2 the same for a transform-box handle drag: the previous step (the Group) is NOT undone
//   F-3 Pen Plotter Toolpath: Ctrl+Z after a click on a checkbox is the Toolpath Undo; a text-entry field keeps the browser's own text undo
//   F-4 Pen Plotter Toolpath: a reload starts with an EMPTY Toolpath history (owner ruling "keep it consistent"); the toolpaths come back
//   F-5 undoing the Group while inside it leaves the entered group (state.enteredGroupId null)
//   F-6 the Dimension tool's value box (a placement pending): Ctrl+Z at the opening value and the footer Undo both cancel the placement, no step
// ONLY=F-1,F-6 runs those cases only (the fail-first runs).
import assert from 'node:assert';
import { open, createProfile, createNamedDesign } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import { captureHistorySession } from '../apps/penplotter/src/history.js'; // the module instance the page's stages use (its own stacks)

SettingsManager.set('GRID_MAGNETISM', 0.001, { persist: 'none' }); // no grid magnet: the pointer is followed

const failures = [];
let passed = 0;
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
async function run(name, fn) {
  if (ONLY && !ONLY.some((id) => name.startsWith(id + ' '))) return;
  try { await fn(); passed++; console.log(`  ok: ${name}`); }
  catch (e) { failures.push(`${name}: ${String(e.message).split('\n')[0]}`); console.log(`  FAIL: ${name}: ${String(e.message).split('\n')[0]}`); }
}

async function openFresh({ host = 'sketchstudio', profile } = {}) {
  const app = await open({ host, profile });
  const r = app.svg.getBoundingClientRect();
  Object.assign(app.state.view, { x: 0, y: 0, w: 200 });
  app.state.view.h = app.state.view.w / (r.width / r.height);
  app.svg.setAttribute('viewBox', `${app.state.view.x - app.state.view.w / 2} ${app.state.view.y - app.state.view.h / 2} ${app.state.view.w} ${app.state.view.h}`);
  app.frames(2);
  return app;
}
const P = (app, x, y) => app.toScreen(x, y);
const clickW = (app, x, y, o) => { const p = P(app, x, y); app.click(p.x, p.y, o); };
const downW = (app, x, y, o) => { const p = P(app, x, y); app.down(p.x, p.y, o); };
const heldW = (app, x, y, o) => { const p = P(app, x, y); app.move(p.x, p.y, { buttons: 1, ...o }); };
const upW = (app, x, y, o) => { const p = P(app, x, y); app.up(p.x, p.y, o); };
const dragW = (app, a, b) => app.drag(P(app, ...a), P(app, ...b), 8);
const hist = (app) => ({ U: app.state.history.length, R: app.state.redoStack.length });
const userLines = (app) => app.state.shapes.filter((s) => s.type === 'line' && !String(s.id).startsWith('ref_') && !s.isConstruction);
/** the drawing as a comparable text: every joint's position and every shape (not the session flags) */
const docSig = (app) => JSON.stringify({
  joints: [...app.state.joints].map(([id, j]) => [id, +j.x.toFixed(6), +j.y.toFixed(6)]).sort(),
  shapes: app.state.shapes.map((s) => [s.id, s.type, s.joints, s.userGroupId || null]),
  groups: (app.state.groups || []).map((g) => g.id),
  cons: app.state.constraints.filter((c) => c && c.type !== 'mouse_spring').map((c) => [c.type, c.name || null, c.joints || null]),
});
function line(app, a, b) { app.tool('line'); clickW(app, ...a); clickW(app, ...b); app.esc(); app.esc(); app.tool('select'); }
function rect(app, a, b) { app.tool('rect'); app.state.rectMode = 'rect-2pt'; clickW(app, ...a); clickW(app, ...b); app.esc(); app.esc(); app.tool('select'); }
const footer = (app, which) => { const b = app.document.getElementById('btn-' + which); assert(b, '#btn-' + which); assert(!b.disabled, `footer ${which} enabled`); app.press(b); };
const UNDO_WAYS = [['Ctrl+Z', (app) => app.undo()], ['footer Undo', (app) => footer(app, 'undo')]];

// ── F-1: a point drag and a line-body drag, Undo in the middle (both ways) ──
for (const [way, undo] of UNDO_WAYS) {
  for (const [what, press] of [['point', [20, 5]], ['line body', [-10, -7.5]]]) {
    await run(`F-1 ${what} drag in progress, ${way}: the drag is put back, no step added or undone, no stale Redo; the next Undo undoes the previous step`, async () => {
      const app = await openFresh();
      try {
        line(app, [-60, 30], [-20, 30]); // the previous finished step
        line(app, [-40, -20], [20, 5]);  // the line dragged
        const before = docSig(app), h0 = hist(app);
        downW(app, ...press);
        for (let i = 1; i <= 4; i++) heldW(app, press[0] + i * 3, press[1] + i * 3);
        assert.notStrictEqual(docSig(app), before, 'the drag moved the drawing');
        undo(app);
        assert.strictEqual(docSig(app), before, `${way} mid-drag: the drawing is as before the drag`);
        assert.deepStrictEqual(hist(app), h0, `${way} mid-drag: the history is as before the drag (no step undone, no Redo entry)`);
        assert.strictEqual(app.state.drag, null, 'the drag is over');
        heldW(app, press[0] + 20, press[1] + 20); upW(app, press[0] + 20, press[1] + 20);
        assert.strictEqual(docSig(app), before, 'moving on and releasing moves nothing');
        assert.deepStrictEqual(hist(app), h0, 'the release adds no step');
        app.undo();
        assert.strictEqual(userLines(app).length, 1, 'the next Ctrl+Z undoes the previous finished step (the dragged line goes)');
        assert.deepStrictEqual(hist(app), { U: h0.U - 1, R: 1 }, 'one step undone, one Redo entry');
        app.redo();
        assert.strictEqual(docSig(app), before, 'Ctrl+Y brings back the line where it was before the drag (no mid-drag pose)');
      } finally { await app.close(); }
    });
  }
}

// ── F-2: a transform-box SCALE handle drag, Undo in the middle (both ways) ──
for (const [way, undo] of UNDO_WAYS) {
  await run(`F-2 transform-box scale handle drag in progress, ${way}: the group goes back and the Group step is NOT undone`, async () => {
    const app = await openFresh();
    try {
      rect(app, [-30, -20], [30, 20]);
      dragW(app, [-50, 40], [50, -40]); app.key('g', { ctrl: true }); app.esc(); app.esc(); // the Group: the previous finished step
      assert.strictEqual(app.state.groups.length, 1, 'grouped');
      clickW(app, 0, 20); await app.pause(600); app.frames(2); // the group selected: its transform box shows
      const el = [...app.svg.querySelectorAll('.tbox-handle')].find((e) => String(e.dataset.handle).startsWith('scale-'));
      assert(el, 'a scale handle');
      const m = /translate\(([-\d.e]+)[ ,]([-\d.e]+)\)/.exec(el.getAttribute('transform') || '');
      const H = [+m[1], +m[2]];
      const before = docSig(app), h0 = hist(app);
      downW(app, ...H);
      for (let i = 1; i <= 4; i++) heldW(app, H[0] * (1 + i * 0.08), H[1] * (1 + i * 0.08));
      assert.notStrictEqual(docSig(app), before, 'the handle drag scaled the group');
      undo(app);
      assert.strictEqual(docSig(app), before, `${way} mid-drag: the group is as before the drag (the Group step kept)`);
      assert.deepStrictEqual(hist(app), h0, `${way} mid-drag: no step undone, no Redo entry`);
      assert.strictEqual(app.state.groups.length, 1, 'the group still exists');
      assert.strictEqual(app.state.drag, null, 'the gesture is over');
      upW(app, H[0] * 1.32, H[1] * 1.32);
      assert.strictEqual(docSig(app), before, 'the release scales nothing');
      assert.deepStrictEqual(hist(app), h0, 'the release adds no step');
    } finally { await app.close(); }
  });
}

// ── F-3 / F-4: Pen Plotter's Toolpath history ──
const tab = (app, name) => { const e = app.document.querySelector(`.sk-header-tab[data-tab="${name}"]`); assert(e, 'tab ' + name); app.press(e); app.frames(2); };
const press = (app, sel) => { const e = app.document.querySelector(sel); assert(e, sel); app.press(e); app.frames(2); };
const outlineBox = (app) => { const lab = [...app.document.querySelectorAll('label')].find((l) => l.textContent.trim() === 'Draw outline'); return lab && lab.parentElement.querySelector('input[type="checkbox"]'); };
const tpSig = (app) => JSON.stringify(app.plotter.toolpaths);

await run('F-3 Pen Plotter Toolpath: "Draw outline" checkbox clicked (the focus stays on it), Ctrl+Z undoes the tick', async () => {
  const app = await openFresh({ host: 'penplotter' });
  try {
    rect(app, [-30, -20], [30, 20]);
    tab(app, 'toolpath'); press(app, '#addOutlineTp');
    const box = outlineBox(app); assert(box, 'the Draw outline box');
    const before = tpSig(app), u0 = captureHistorySession().undo.length;
    app.press(box); app.frames(2);
    assert.strictEqual(app.document.activeElement, box, 'the checkbox has the focus');
    assert.notStrictEqual(tpSig(app), before, 'the tick changed the toolpath');
    assert.strictEqual(captureHistorySession().undo.length, u0 + 1, 'the tick is one Toolpath step');
    app.undo();
    assert.strictEqual(tpSig(app), before, 'Ctrl+Z with the checkbox focused undoes the tick');
    app.redo();
    assert.notStrictEqual(tpSig(app), before, 'Ctrl+Y with the focus on the page redoes it');
  } finally { await app.close(); }
});

await run('F-3 Pen Plotter Toolpath: Ctrl+Z in a text-entry (number) field stays the field\'s own (no Toolpath step undone)', async () => {
  const app = await openFresh({ host: 'penplotter' });
  try {
    rect(app, [-30, -20], [30, 20]);
    tab(app, 'toolpath'); press(app, '#addOutlineTp');
    const field = app.document.getElementById('penUpZ'); assert(field, '#penUpZ');
    const before = tpSig(app), u0 = captureHistorySession().undo.length;
    field.focus();
    app.undo();
    assert.strictEqual(tpSig(app), before, 'the toolpaths are untouched');
    assert.strictEqual(captureHistorySession().undo.length, u0, 'no Toolpath step undone');
  } finally { await app.close(); }
});

await run('F-4 Pen Plotter: after a reload the toolpaths are back exactly, the Toolpath history is EMPTY (footer Undo disabled, Ctrl+Z does nothing)', async () => {
  const profile = await createProfile();
  await createNamedDesign(profile, 'penplotter', 'Undo 1058');
  let app = await openFresh({ host: 'penplotter', profile });
  try {
    rect(app, [-30, -20], [30, 20]);
    tab(app, 'toolpath'); press(app, '#addOutlineTp');
    assert(captureHistorySession().undo.length > 0, 'the Toolpath history holds the + Outline');
    const tps = tpSig(app);
    assert(JSON.parse(tps).length >= 1, 'a toolpath');
    await app.storedDoc(); await app.close();
    app = await openFresh({ host: 'penplotter', profile }); // the reload: the same profile's stored design and open tabs
    tab(app, 'toolpath');
    assert.strictEqual(tpSig(app), tps, 'the toolpaths come back exactly');
    assert.deepStrictEqual(captureHistorySession(), { undo: [], redo: [] }, 'the Toolpath history starts empty');
    assert.strictEqual(app.document.getElementById('btn-undo').disabled, true, 'the footer Undo is disabled');
    app.undo();
    assert.strictEqual(tpSig(app), tps, 'Ctrl+Z after the reload changes nothing');
  } finally { await app.close(); }
});

// ── F-5: the entered group undone ──
await run('F-5 a group entered, Ctrl+Z undoes the Group: the entered group is left (null); Ctrl+Y brings the group back, not entered', async () => {
  const app = await openFresh();
  try {
    rect(app, [-30, -20], [30, 20]);
    dragW(app, [-50, 40], [50, -40]); app.key('g', { ctrl: true }); app.esc(); app.esc();
    const gid = app.state.groups[0].id;
    const p = P(app, 0, 20); app.rightClick(p.x, p.y);
    const row = [...app.document.querySelectorAll('.sk-context-menu .sk-context-item')].find((r) => r.dataset.id === 'grp-enter');
    assert(row, 'the menu offers Enter group'); app.press(row);
    assert.strictEqual(app.state.enteredGroupId, gid, 'the group is entered');
    app.undo();
    assert.strictEqual(app.state.groups.length, 0, 'the Group is undone');
    assert.strictEqual(app.state.enteredGroupId, null, 'the removed group is no longer entered');
    app.redo();
    assert.strictEqual(app.state.groups.length, 1, 'Ctrl+Y brings the group back');
    assert.strictEqual(app.state.enteredGroupId, null, 'and it is not entered (entering is session UI, never an undo step)');
  } finally { await app.close(); }
});

// ── F-6: the Dimension tool's value box, a placement pending ──
const dimBox = (app) => { const d = app.document.getElementById('dimInput'); return d && !d.classList.contains('hidden') && d.style.display !== 'none' ? d : null; };
const distances = (app) => app.state.constraints.filter((c) => c && c.type === 'distance');
for (const [way, undo, typed] of [['Ctrl+Z at the opening value', (app) => app.undo(), null], ['the footer Undo', (app) => footer(app, 'undo'), null], ['the footer Undo, 45 typed', (app) => footer(app, 'undo'), '45']]) {
  await run(`F-6 Dimension tool, placed, its value box open: ${way} cancels the placement (no step, nothing to redo, the tool stays)`, async () => {
    const app = await openFresh();
    try {
      line(app, [-60, 30], [-20, 30]);
      line(app, [-40, -20], [20, -5]);
      const before = docSig(app), h0 = hist(app);
      app.tool('dim'); clickW(app, -10, -12.5); clickW(app, -10, -30);
      assert(dimBox(app), 'the value box is open');
      assert.strictEqual(distances(app).length, 1, 'the dimension is placed (pending)');
      if (typed) { app.document.getElementById('dimInput').focus(); app.document.getElementById('dimInput').select(); app.type(typed); }
      undo(app);
      assert.strictEqual(distances(app).length, 0, 'the dimension is gone');
      assert.strictEqual(docSig(app), before, 'the drawing is as before the placement');
      assert.deepStrictEqual(hist(app), h0, 'no step added, none undone, no Redo entry');
      assert.strictEqual(dimBox(app), null, 'the box is closed');
      assert.strictEqual(app.state.currentTool, 'dim', 'the Dimension tool stays');
      app.key('y', { ctrl: true });
      assert.strictEqual(distances(app).length, 0, 'Ctrl+Y brings back no dimension');
      app.esc(); app.esc(); app.tool('select');
      app.undo();
      assert.strictEqual(userLines(app).length, 1, 'the next Ctrl+Z undoes the previous finished step');
    } finally { await app.close(); }
  });
}
await run('F-6 Dimension tool, value box open: Esc still cancels the placement and leaves the tool (I-02, unchanged)', async () => {
  const app = await openFresh();
  try {
    line(app, [-40, -20], [20, -5]);
    const before = docSig(app), h0 = hist(app);
    app.tool('dim'); clickW(app, -10, -12.5); clickW(app, -10, -30);
    assert(dimBox(app), 'the value box is open');
    app.esc();
    assert.strictEqual(docSig(app), before, 'the dimension is gone');
    assert.deepStrictEqual(hist(app), h0, 'no step');
    assert.strictEqual(app.state.currentTool, 'select', 'Esc leaves the tool');
  } finally { await app.close(); }
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) { for (const f of failures) console.log('  - ' + f); process.exit(1); }
