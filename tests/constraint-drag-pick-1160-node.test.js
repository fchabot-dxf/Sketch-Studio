// tests/constraint-drag-pick-1160-node.test.js — TASK 1160: on touch, with a constraint tool active, a press-drag-lift is a pick AT THE LIFT.
// Owner (phone, Coincident): taps a first point, then press-drags onto a second point (it highlights) and lifts: nothing was applied. A tap on that point
// applies. THE rule (input-manager.js, one place, every constraint tool, every host): a finger that leaves its hold-still circle (the TASK 1030 held
// press) is no press at the spot it went down: the tool's pick is made where the finger LIFTS, from the candidate there (the same pick a tap makes,
// toolSnap with the tool's picks: the candidate the hover shows). A drag that ends on nothing picks nothing (a pick already made is kept).
// A hold (500 ms) before the finger moves is still a press at the spot (unchanged); the mouse is unchanged (it picks at the press).
// Runs in the node kit (the app's own pointer listeners, touch pointerType) for SketchStudio, Shaper and Pen Plotter.
import assert from 'node:assert';
import { open, createProfile, loadGlyphSheetFromDisk } from './helpers/node-app.js';
import { TOOL_MODES, CONSTRAINT_TOOLS } from '#core/constants.js';
import { setConstraintNotifier } from '#core/constraint-manager.js';
import { showNotification } from '#ui/notification-manager.js';

await loadGlyphSheetFromDisk();

const HOSTS = ['sketchstudio', 'shaper', 'penplotter'];
const TOUCH = { pointerType: 'touch' };

function addLine(app, x1, y1, x2, y2) {
  const st = app.state;
  const a = st.genJ(), b = st.genJ();
  st.joints.set(a, { x: x1, y: y1, fixed: false, sketchId: st.activeSketchId });
  st.joints.set(b, { x: x2, y: y2, fixed: false, sketchId: st.activeSketchId });
  const id = 'L_' + a + '_' + b;
  st.shapes.push({ id, type: 'line', joints: [a, b], sketchId: st.activeSketchId });
  app.frames(2);
  return { id, ja: a, jb: b, a: [x1, y1], b: [x2, y2], mid: [(x1 + x2) / 2, (y1 + y2) / 2] };
}
function addCircle(app, cx, cy, r) {
  const st = app.state;
  const c = st.genJ();
  st.joints.set(c, { x: cx, y: cy, fixed: false, sketchId: st.activeSketchId });
  const id = 'C_' + c;
  st.shapes.push({ id, type: 'circle', joints: [c], radius: r, sketchId: st.activeSketchId });
  app.frames(2);
  return { id, rim: [cx, cy - r] };
}

let checks = 0;
for (const host of HOSTS) {
  const profile = await createProfile();
  const app = await open({ host, profile });
  setConstraintNotifier(showNotification);
  try {
    const cx = host === 'penplotter' ? 100 : 0;
    const cy = host === 'penplotter' ? 100 : (host === 'shaper' ? 10 : 0);
    const s = host === 'penplotter' ? 20 : (host === 'shaper' ? 10 : 2);
    let l1, l2, l3, c1;
    // a fresh scene for every phase (a made constraint moves the geometry, and a second identical one is a duplicate)
    const scene = () => {
      const st = app.state;
      st.shapes.length = 0; st.constraints.length = 0; [...st.joints.keys()].forEach((id) => { if (id !== 'j_origin') st.joints.delete(id); });
      l1 = addLine(app, cx - 4 * s, cy + s, cx - 2 * s, cy + 1.6 * s);
      l2 = addLine(app, cx + 1 * s, cy + 3 * s, cx + 3 * s, cy + 2 * s);
      l3 = addLine(app, cx - 4 * s, cy + 4 * s, cx - 2 * s, cy + 4.5 * s);
      c1 = addCircle(app, cx + 4 * s, cy - 2 * s, s);
    };
    scene();
    const empty = [cx - 7 * s, cy + 6 * s];   // far from every curve, point and axis (more than the 2x touch reach)
    const S = (p) => app.toScreen(p[0], p[1]);
    const types = () => app.state.constraints.map((c) => c.type);
    const pending = () => app.state.pendingConstraint;

    // [tool, the picks (the last ones by drag-lift), the constraint type it makes]
    const cases = () => [
      [TOOL_MODES.COINCIDENT, [l1.b, l2.a], 'coincident'],
      [TOOL_MODES.COINCIDENT, [l1.a, l2.mid], 'pointOnLine'],
      [TOOL_MODES.HORIZONTAL_VERTICAL, [l1.a, l1.b], null],
      [TOOL_MODES.PARALLEL, [l1.mid, l2.mid], 'parallel'],
      [TOOL_MODES.PERPENDICULAR, [l1.mid, l2.mid], 'perpendicular'],
      [TOOL_MODES.COLLINEAR, [l1.mid, l2.mid], 'collinear'],
      [TOOL_MODES.EQUAL, [l1.mid, l2.mid], 'equal'],
      [TOOL_MODES.TANGENT, [l2.mid, c1.rim], 'tangent'],
      [TOOL_MODES.MIDPOINT, [l1.a, l2.mid], null],
      [TOOL_MODES.SYMMETRIC, [l1.a, l3.a, l2.mid], 'symmetric'],
    ];
    assert.deepStrictEqual([...new Set(cases().map((c) => c[0]))].sort(), [...CONSTRAINT_TOOLS].sort(), 'every one of the 9 constraint tools is covered');

    // TASK 1160 (the owner's second symptom): the hover a finger shows while it is down is gone when it lifts (touch has no pointerleave); the mouse's stays
    {
      const hov = () => [app.state.hoveredJoint, app.state.hoveredShape, app.state.hoveredConstraint];
      scene(); app.esc(); app.tool(TOOL_MODES.COINCIDENT);
      const t0 = S(l2.a);
      app.down(S(empty).x, S(empty).y, TOUCH);
      for (let i = 1; i <= 8; i++) { const a = S(empty); app.move(a.x + (t0.x - a.x) * i / 8, a.y + (t0.y - a.y) * i / 8, { ...TOUCH, buttons: 1 }); }
      assert.strictEqual(app.state.hoveredJoint, l2.ja, `${host}: the finger over the point lights it (hover)`);
      app.up(t0.x, t0.y, TOUCH);
      assert.deepStrictEqual(hov(), [null, null, null], `${host}: touch: after the lift nothing is hover-lit`);
      // a cancelled touch leaves nothing lit either
      app.down(S(empty).x, S(empty).y, TOUCH);
      app.move(t0.x, t0.y, { ...TOUCH, buttons: 1 });
      assert.strictEqual(app.state.hoveredJoint, l2.ja, `${host}: lit again while down`);
      app.svg.dispatchEvent(new app.window.PointerEvent('pointercancel', { bubbles: true, pointerId: 1, pointerType: 'touch', isPrimary: true }));
      assert.deepStrictEqual(hov(), [null, null, null], `${host}: touch: after a cancel nothing is hover-lit`);
      // the mouse: hover follows the pointer and stays where it is (unchanged)
      app.esc(); app.tool(TOOL_MODES.COINCIDENT);
      app.move(t0.x, t0.y);
      assert.strictEqual(app.state.hoveredJoint, l2.ja, `${host}: mouse: hover lights the point`);
      app.down(t0.x, t0.y); app.up(t0.x, t0.y);
      assert.strictEqual(app.state.hoveredJoint, l2.ja, `${host}: mouse: the hover stays under the still pointer (unchanged)`);
      checks += 6;
    }

    for (let ci = 0; ci < cases().length; ci++) {
      const phase = () => { scene(); const c = cases()[ci]; app.esc(); app.tool(c[0]); return c; };
      const [tool, , type] = cases()[ci]; const P0 = tool;
      let picks = cases()[ci][1]; const P = `${host}/${tool}/${picks.length} picks`;
      // 1. the first pick(s) by tap, the last by a press that starts on EMPTY canvas and lifts on the candidate (the owner's gesture)
      picks = phase()[1];
      const before = app.state.constraints.length;
      for (const p of picks.slice(0, -1)) { const q = S(p); app.click(q.x, q.y, TOUCH); }
      assert.strictEqual(app.state.constraints.length, before, `${P}: nothing made before the last pick`);
      assert.ok(pending(), `${P}: the tool holds its first pick(s)`);
      app.drag(S(empty), S(picks[picks.length - 1]), 8, TOUCH);
      assert.strictEqual(app.state.constraints.length, before + 1, `${P}: the lift on the candidate made the constraint (got ${JSON.stringify(types())})`);
      if (type) assert.strictEqual(types()[types().length - 1], type, `${P}: the constraint is ${type}`);
      assert.ok(!pending() || (!pending().firstElement && !(pending().selectionBuffer || []).length), `${P}: the tool is ready for the next constraint`);
      assert.strictEqual(app.state.currentTool, tool, `${P}: the tool stays active`);
      checks += 4;

      // 2. a drag that ends on nothing picks nothing, and the pick already made is kept
      picks = phase()[1];
      const n = app.state.constraints.length;
      const first = S(picks[0]);
      app.click(first.x, first.y, TOUCH);
      const held = JSON.stringify(pending());
      app.drag(S(empty), S([cx - 9 * s, cy + 6.5 * s]), 8, TOUCH);
      assert.strictEqual(app.state.constraints.length, n, `${P}: a drag that ends on nothing makes nothing`);
      assert.strictEqual(JSON.stringify(pending()), held, `${P}: ... and the first pick is kept`);
      checks += 2;

      // 3. a press ON the candidate whose finger drifts away and lifts on nothing picks nothing (the lift decides, not the press)
      if (picks.length === 2) {
        picks = phase()[1];
        const m = app.state.constraints.length;
        const a = S(picks[0]); app.click(a.x, a.y, TOUCH);
        app.drag(S(picks[1]), S(empty), 8, TOUCH);
        assert.strictEqual(app.state.constraints.length, m, `${P}: a press on the candidate lifted on nothing makes nothing`);
        checks++;
      }

      // 4. a TAP on the last pick still makes it (unchanged)
      picks = phase()[1];
      const k = app.state.constraints.length;
      for (const p of picks) { const q = S(p); app.click(q.x, q.y, TOUCH); }
      assert.strictEqual(app.state.constraints.length, k + 1, `${P}: tap, tap still makes the constraint`);
      checks++;

      // 5. the mouse is unchanged: a press on empty canvas dragged onto the candidate picks nothing; a click picks
      picks = phase()[1];
      const j = app.state.constraints.length;
      for (const p of picks.slice(0, -1)) { const q = S(p); app.click(q.x, q.y); }
      app.drag(S(empty), S(picks[picks.length - 1]), 8);
      assert.strictEqual(app.state.constraints.length, j, `${P}: mouse: a drag from empty canvas picks nothing (unchanged)`);
      const lastP = S(picks[picks.length - 1]); app.click(lastP.x, lastP.y);
      assert.strictEqual(app.state.constraints.length, j + 1, `${P}: mouse: a click on the candidate picks`);
      checks += 2;
    }
  } finally {
    await app.close();
  }
}
console.log(`constraint-drag-pick-1160-node: ${checks} checks passed`);
