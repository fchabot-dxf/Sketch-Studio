// tests/hover-after-delete-1051-node.test.js — TASK 1051 (BUG-480): after ANY delete, undo or redo, no hover state points at a constraint / shape /
// joint the document no longer holds (the renderer used to keep lighting what a deleted constraint bound until the next mouse move).
// On the REAL Design tab in Node (tests/helpers/node-app.js): the pointer stays still after the delete, as a user's does.
import assert from 'node:assert';
import { open, loadGlyphSheetFromDisk } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import { glyphAt } from '#ui/hover-manager.js';

SettingsManager.set('GRID_MAGNETISM', 0.001, { persist: 'none' });
await loadGlyphSheetFromDisk();

let app = null;
const W = (x, y) => app.toScreen(x, y);
const click = (x, y) => { const p = W(x, y); app.click(p.x, p.y); };
const esc2 = () => { app.esc(); app.esc(); };
const rect2 = (a, b) => { app.tool('rect'); app.state.rectMode = 'rect-2pt'; click(...a); click(...b); esc2(); app.tool('select'); };
const rectCentre = (c, corner) => { app.tool('rect'); app.state.rectMode = 'rect-center'; click(...c); click(...corner); esc2(); app.tool('select'); };
async function openBlank() {
  if (app) await app.close();
  app = await open({ host: 'sketchstudio' });
  const st = app.state, r = app.svg.getBoundingClientRect(), w = 200;
  Object.assign(st.view, { x: 0, y: 0, w }); st.view.h = w / (r.width / r.height);
  app.svg.setAttribute('viewBox', `${-w / 2} ${-st.view.h / 2} ${w} ${st.view.h}`); app.frames(2);
  app.tool('select');
}
// a pixel on the glyph's ink that is off every point's ring (the pick rule is glyphAt)
function inkOf(c) {
  for (const at of (Array.isArray(c.glyphPos) ? c.glyphPos : [c.glyphPos])) for (let rr = 0, g = W(at.x, at.y); rr <= 14; rr++) for (let k = 0; k < 16; k++) {
    const x = Math.round(g.x + rr * Math.cos(k * Math.PI / 8)), y = Math.round(g.y + rr * Math.sin(k * Math.PI / 8));
    if (glyphAt(app.svg, app.state, x, y) === c) return { x, y };
  }
  return null;
}
// the invariant: every hover field is null or names something the state holds
function noStaleHover(label) {
  const s = app.state;
  assert(!s.hoveredConstraint || s.constraints.includes(s.hoveredConstraint), `${label}: hoveredConstraint is null or a live constraint`);
  assert(!s.hoveredShape || s.shapes.some((x) => x.id === s.hoveredShape), `${label}: hoveredShape is null or a live shape`);
  assert(!s.hoverOwner || s.shapes.some((x) => x.id === s.hoverOwner), `${label}: hoverOwner is null or a live shape`);
  assert(!s.hoveredJoint || s.joints.has(s.hoveredJoint), `${label}: hoveredJoint is null or a live joint`);
}
const hoverGlyph = () => {
  rect2([-40, -30], [40, 30]); app.frames(2);
  const c = app.state.constraints.find((x) => x && x.glyphPos && x.type !== 'distance' && inkOf(x));
  assert(c, 'a rectangle constraint with a glyph');
  const ink = inkOf(c); app.move(ink.x, ink.y);
  assert.strictEqual(app.state.hoveredConstraint, c, 'the pointer on the glyph hovers it');
  return { c, ink };
};

// glyph path: hover the glyph, click it (selects), Delete
await openBlank();
{
  const { c, ink } = hoverGlyph();
  app.click(ink.x, ink.y);
  assert(app.state.selectedConstraints.has(c), 'the click selects the hovered glyph');
  app.key('Delete');
  assert(!app.state.constraints.includes(c), 'the constraint is deleted');
  noStaleHover('glyph delete');
  assert.notStrictEqual(app.state.hoveredConstraint, c, 'the deleted constraint is not hovered');
  const gone = app.state.constraints.length;
  app.undo(); app.frames(2);
  noStaleHover('undo of the glyph delete');
  assert(app.state.constraints.length > gone, 'undo gives the constraint back');
  app.redo(); app.frames(2);
  noStaleHover('redo of the glyph delete');
}

// selection path: hover the glyph, pick it from the selection set, Delete (the pointer stays on it)
await openBlank();
{
  const { c } = hoverGlyph();
  app.state.selectedConstraints.add(c);
  app.key('Delete');
  noStaleHover('selection delete');
  assert.notStrictEqual(app.state.hoveredConstraint, c, 'the deleted constraint is not hovered');
}

// undo that REMOVES the hovered item: hover the constraint that a step created, then undo that step
await openBlank();
{
  rect2([-40, -30], [40, 30]); app.frames(2);
  const c = app.state.constraints.find((x) => x && x.glyphPos && x.type !== 'distance' && inkOf(x));
  const ink = inkOf(c); app.move(ink.x, ink.y);
  assert.strictEqual(app.state.hoveredConstraint, c);
  app.undo(); app.frames(2); // the whole rectangle step goes: its constraints with it
  noStaleHover('undo that removes the hovered constraint');
  assert.strictEqual(app.state.hoveredConstraint, null, 'the removed constraint is no longer hovered');
}

// a hovered SHAPE: hover a side, click (select), Delete
await openBlank();
{
  rect2([-40, -30], [40, 30]); app.frames(2);
  const p = W(0, -30); app.move(p.x, p.y);
  const id = app.state.hoveredShape;
  assert(id, 'the pointer on a side hovers the shape');
  app.click(p.x, p.y);
  app.key('Delete');
  assert(!app.state.shapes.some((s) => s.id === id), 'the side is deleted');
  noStaleHover('shape delete');
  assert.notStrictEqual(app.state.hoveredShape, id, 'the deleted shape is not hovered');
  app.undo(); app.frames(2); noStaleHover('undo of the shape delete');
  app.redo(); app.frames(2); noStaleHover('redo of the shape delete');
}

// a hovered JOINT: a free point (the centre rectangle's centre), hover, click, Delete
await openBlank();
{
  rectCentre([0, 0], [30, 20]); app.frames(2);
  const centre = [...app.state.joints].find(([id, j]) => id !== 'j_origin' && Math.hypot(j.x, j.y) < 0.2 && !app.state.shapes.some((s) => s.joints.includes(id)));
  assert(centre, 'the centre rectangle has a free centre point');
  const p = W(0, 0); app.move(p.x, p.y);
  const hovered = app.state.hoveredJoint; assert.strictEqual(hovered, centre[0], 'the pointer on the free point hovers it');
  app.click(p.x, p.y);
  assert(app.state.selectedJoints.has(hovered), 'the click selects the free point');
  app.key('Delete');
  assert(!app.state.joints.has(hovered), 'the free point is deleted');
  noStaleHover('free point delete');
  assert.notStrictEqual(app.state.hoveredJoint, hovered, 'the deleted point is not hovered');
  app.undo(); app.frames(2); noStaleHover('undo');
}
await app.close();
console.log('hover-after-delete-1051 OK');
