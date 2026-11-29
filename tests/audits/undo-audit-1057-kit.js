// tests/audits/undo-audit-1057-kit.js — TASK 1057 (AUDIT ONLY, outside the gate): what the undo / redo probes tests/audits/undo-audit-1057-*.mjs share.
// Every probe opens the REAL Design tab of a host in Node through tests/helpers/node-app.js (the page's own pointer / key listeners, the ribbon
// tools, the value boxes, the shared undo history, the footer's Undo / Redo buttons, autosave on the shared project store), DRAWS the scene with
// the real tools, does ONE user action through a real entry point (clicks, keys, the right-click menu, typed boxes), then measures, for that action:
//   (a) ONE Ctrl+Z restores the saved document form EXACTLY (deep compare of the document before the action and after the undo), and the selection /
//       hover / tool state points at nothing the document no longer holds;
//   (b) Ctrl+Y re-applies it exactly (compare with the document right after the action);
//   (c) the number of undo steps the action pushed, and how many Ctrl+Z it takes to get back to the document before it;
//   (d) the solver state after undo (DOF, fully constrained points, unsatisfied constraints, worst residual) equals the one before the action;
//   (e) save + reload (the stored design reopened in a new page, as a reload does): the document, and what Undo can still do;
//   (f) Ctrl+Shift+Z and the footer's Undo / Redo buttons (the phone's only Undo / Redo) give the same documents as Ctrl+Z / Ctrl+Y.
// Nothing is asserted: the probes print one `ROW <id> | ...` line per case and exit 0 whatever they see (docs/UNDO-AUDIT-1057.md reads the rows).
// The drawing helpers follow tests/audits/delete-audit-1042-kit.js (task 1042, branch agents/delete-audit-1042) so both audits draw the same way.
import fs from 'node:fs';
import { open, createProfile, createNamedDesign, loadGlyphSheetFromDisk } from '../helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import { measureResidual, unsatisfiedConstraints } from '#core/constraint-verifier.js';
import { analyzeConstraintStatus } from '#core/constraint-status.js';
import { setConstraintNotifier } from '#core/constraint-manager.js';
import { showNotification } from '#ui/notification-manager.js';
import { arcSweepInfo } from '#core/geometry.js';
import { glyphAt as appGlyphAt } from '#ui/hover-manager.js';

// PROBE-ONLY seam (not the app's code): the Text tool downloads its bundled font with fetch(new URL('./vendor/fonts/...', import.meta.url)); the
// browser serves that URL over http, Node's fetch has no file: scheme. Here a file: URL is answered from disk; every other URL goes to Node's fetch.
const nodeFetch = globalThis.fetch;
globalThis.fetch = async (u, o) => { const s = String(u && u.href ? u.href : u); if (s.startsWith('file:')) { const b = fs.readFileSync(new URL(s)); return new Response(b, { status: 200 }); } return nodeFetch(u, o); };

SettingsManager.set('GRID_MAGNETISM', 0.001, { persist: 'none' }); // no grid magnet: the cursor is what is followed

export const f = (v, d = 3) => (typeof v === 'number' ? (Math.abs(v) < 5e-7 ? '0' : v.toFixed(d).replace(/\.?0+$/, '')) : String(v));
const realLog = console.log, realWarn = console.warn, realInfo = console.info, realErr = console.error;
const errors = [];
/** run fn with the app's console chatter silenced (console.error is KEPT in `errors`: a thrown undo is a finding) */
export async function quiet(fn) {
  console.log = () => {}; console.warn = () => {}; console.info = () => {}; console.debug = () => {};
  console.error = (...a) => errors.push(a.map((x) => (x && x.stack) || String(x)).join(' ').slice(0, 300));
  try { return await fn(); } finally { console.log = realLog; console.warn = realWarn; console.info = realInfo; console.error = realErr; }
}
export const takeErrors = () => errors.splice(0);
export const row = (id, text) => realLog(`ROW ${id} | ${text}`);
export const say = (...a) => realLog(...a);

let glyphsLoaded = false;
let app = null, profile = null;
/** open a host's Design tab on a NEW named design (only a named design autosaves); centre + width of the view in mm */
export async function openBlank({ host = 'sketchstudio', centre = { x: 0, y: 0 }, w = 200, width = 1600, height = 900, designBrowser = false, sidebar = false, doc = null } = {}) {
  if (!glyphsLoaded) { await loadGlyphSheetFromDisk(); glyphsLoaded = true; }
  if (app) { await quiet(() => app.close()); app = null; }
  profile = await createProfile();
  await quiet(async () => {
    await createNamedDesign(profile, host, 'Audit 1057', doc);
    app = await open({ host, profile, width, height, designBrowser, sidebar });
  });
  setConstraintNotifier(showNotification); // the page's wiring (sketch-canvas.js mountSketch does the same)
  setView(centre, w);
  await quiet(() => app.tool('select'));
  return app;
}
export function setView(centre, w) {
  const st = app.state; const r = app.svg.getBoundingClientRect();
  Object.assign(st.view, { x: centre.x, y: centre.y, w }); st.view.h = st.view.w / (r.width / r.height);
  app.svg.setAttribute('viewBox', `${st.view.x - st.view.w / 2} ${st.view.y - st.view.h / 2} ${st.view.w} ${st.view.h}`); app.frames(2);
}
/** re-open the SAME profile (the stored design, as a page reload does): the autosave is flushed through the page-hide path first */
export async function reopen(host = app.host, opts = {}) {
  const v = { ...app.state.view };
  await quiet(async () => { await app.storedDoc(); await app.close(); app = await open({ host, profile, ...opts }); });
  setConstraintNotifier(showNotification);
  setView({ x: v.x, y: v.y }, v.w);
  return app;
}
export async function closeAll() { if (app) { await quiet(() => app.close()); app = null; } }
export const theApp = () => app;
export const st = () => app.state;

// ------------------------------------------------------------------------------------------------ input in WORLD mm
export const W = (x, y) => app.toScreen(x, y);
export const click = (x, y, o) => quiet(() => { const p = W(x, y); app.click(p.x, p.y, o); });
export const move = (x, y, o) => quiet(() => { const p = W(x, y); app.move(p.x, p.y, o); });
export const down = (x, y, o) => quiet(() => { const p = W(x, y); app.down(p.x, p.y, o); });
export const up = (x, y, o) => quiet(() => { const p = W(x, y); app.up(p.x, p.y, o); });
/** a pointer move with the button held (a drag step) */
export const held = (x, y, o) => quiet(() => { const p = W(x, y); app.move(p.x, p.y, { buttons: 1, ...o }); });
export const dblclick = (x, y, o) => quiet(() => { const p = W(x, y); app.dblclick(p.x, p.y, o); });
export const key = (k, o) => quiet(() => app.key(k, o));
export const esc2 = () => quiet(() => { app.esc(); app.esc(); });
export const tool = (n) => quiet(() => app.tool(n));
export const typeText = (t) => quiet(() => app.type(t));
/** a press-drag-release on the canvas from world a to world b */
export const dragW = (a, b, o, steps = 8) => quiet(() => { app.drag(W(...a), W(...b), steps, o); });
/** the world point of joint `id` */
export const jp = (id) => { const j = app.state.joints.get(id); if (!j) throw new Error('no joint ' + id); return [j.x, j.y]; };
/** a world point ON shape `id` at parameter t (line: along it; arc: along its sweep; circle: the rim at angle t * 360; bezier: the curve) */
export function onShape(id, t = 0.5) {
  const s = app.state.shapes.find((x) => x.id === id); if (!s) throw new Error('no shape ' + id);
  const P = (k) => app.state.joints.get(s.joints[k]);
  if (s.type === 'line') { const a = P(0), b = P(1); return [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t]; }
  if (s.type === 'circle') { const c = P(0); const a = t * 2 * Math.PI; return [c.x + s.radius * Math.cos(a), c.y + s.radius * Math.sin(a)]; }
  if (s.type === 'arc') {
    const c = P(0), a = P(1), b = P(2); const r = Math.hypot(a.x - c.x, a.y - c.y);
    const info = arcSweepInfo(c, a, b, { sweep: s.sweep });
    const m = info.a0 + info.dir * info.span * t; return [c.x + r * Math.cos(m), c.y + r * Math.sin(m)];
  }
  if (s.type === 'bezier') {
    const a = P(0), b = P(1), c1 = { x: s.c1[0], y: s.c1[1] }, c2 = { x: s.c2[0], y: s.c2[1] }; const u = 1 - t;
    return [u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x, u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y];
  }
  const a = P(0); return [a.x, a.y];
}
export const clickJoint = (id, o) => click(...jp(id), o);
export const clickShape = (id, t = 0.5, o) => click(...onShape(id, t), o);
/** the shapes (user curves, not the ref axes) matching pred, in creation order */
export const shapesOf = (pred = () => true) => app.state.shapes.filter((s) => !String(s.id).startsWith('ref_') && pred(s));
export const lines = () => shapesOf((s) => s.type === 'line' && !s.isConstruction);
export const con = (pred) => { const c = app.state.constraints.find((x) => x && x.type !== 'mouse_spring' && pred(x)); if (!c) throw new Error('no such constraint'); return c; };

/** a click on a glyph / label: a dimension / pattern label is a DOM pick; a glyph is clicked where its icon is INKED (the app's own glyphAt) */
export const clickConstraint = (c, o = {}) => quiet(() => {
  const idx = app.state.constraints.indexOf(c);
  const label = () => app.svg.querySelector(`.dim-label[data-constraint-idx="${idx}"]`);
  if (label()) { const g = Array.isArray(c.glyphPos) ? c.glyphPos[0] : c.glyphPos; const p = W(g.x, g.y); app.click(p.x, p.y, { ...o, target: label }); return true; }
  const q = glyphInk(c, o.which || 0); if (q) { app.click(q.x, q.y, o); return true; }
  return false;
});
/** the first screen pixel, around each place the renderer drew a glyph of c, that the app's own glyphAt gives c for (null: none) */
export function glyphInk(c, which = 0) {
  const spots = (Array.isArray(c.glyphPos) ? c.glyphPos : c.glyphPos ? [c.glyphPos] : []).map((g) => W(g.x, g.y));
  if (which) spots.push(...spots.splice(0, which));
  for (const p of spots) for (let r = 0; r <= 14; r += 1) for (let a = 0; a < 16; a++) {
    const x = Math.round(p.x + r * Math.cos(a * Math.PI / 8)), y = Math.round(p.y + r * Math.sin(a * Math.PI / 8));
    if (appGlyphAt(app.svg, app.state, x, y) === c) return { x, y };
    if (r === 0) break;
  }
  return null;
}
/** the glyph pick as a user makes it (a Coincident / point-on-line glyph shows only while its point is hovered or selected: the point is clicked first) */
export const pickConstraint = (pred) => async () => {
  await quiet(() => app.frames(2));
  const c = con(pred);
  if (c.type === 'coincident' || c.type === 'pointOnLine') await clickJoint(c.type === 'pointOnLine' ? c.joint : c.joints[c.joints.length - 1]);
  await quiet(() => app.frames(2));
  const n = Array.isArray(c.glyphPos) ? c.glyphPos.length : 1;
  for (let i = 0; i < n; i++) { await clickConstraint(c, { which: i }); if (app.state.selectedConstraints && app.state.selectedConstraints.has(c)) return true; }
  return false;
};
/** the label element of a constraint */
export const labelOf = (c) => () => app.svg.querySelector(`.dim-label[data-constraint-idx="${app.state.constraints.indexOf(c)}"]`);
/** right-click at a screen / world point (target: the element a browser's hit test finds), then the menu row `rowId` (a regex on data-id); returns the row ids */
export async function contextRow(at, rowRe, { target } = {}) {
  const ids = [];
  await quiet(async () => {
    const p = at.screen || W(...at); app.rightClick(p.x, p.y, { target });
    const rows = [...app.document.querySelectorAll('.sk-context-menu .sk-context-item')];
    for (const r of rows) ids.push(r.dataset.id);
    const hit = rows.find((r) => rowRe.test(r.dataset.id || ''));
    if (hit) app.press(hit); else app.esc();
  });
  return ids;
}
/** a press on a DOM element (by id) */
export const pressId = (id) => quiet(() => { const b = app.document.getElementById(id); if (!b) throw new Error('no #' + id); if (b.disabled) return 'DISABLED'; app.press(b); return 'pressed'; });

// ------------------------------------------------------------------------------------------------ drawing with the real tools
export async function line(...pts) { await tool('line'); for (const p of pts) await click(p[0], p[1]); await esc2(); await tool('select'); }
export async function rectMode(mode) { await quiet(() => { app.state.rectMode = mode; }); }
export async function rect2(a, b) { await tool('rect'); app.state.rectMode = 'rect-2pt'; await click(...a); await click(...b); await esc2(); await tool('select'); }
export async function rectCentre(c, corner) { await tool('rect'); app.state.rectMode = 'rect-center'; await click(...c); await click(...corner); await esc2(); await tool('select'); }
export async function rect3(a, b, c) { await tool('rect'); app.state.rectMode = 'rect-3pt'; await click(...a); await click(...b); await click(...c); await esc2(); await tool('select'); }
export async function circle(c, r) { await tool('circle'); await click(...c); await click(c[0] + r, c[1]); await esc2(); await tool('select'); }
export async function polygon(c, r, n = 6) {
  await tool('polygon'); await click(...c); await move(c[0] + r, c[1]);
  const b = app.document.getElementById('dualInput'); const ins = b ? [...b.querySelectorAll('input')] : [];
  if (ins[1] && n !== 6) await quiet(() => { ins[1].focus(); ins[1].select(); app.type(String(n)); });
  await click(c[0] + r, c[1]); await esc2(); await tool('select');
}
/** Center Point Arc: centre, start, end */
export async function arc3(c, s, e) { await tool('arc'); app.state.arcMode = 'arc-cse'; await click(...c); await click(...s); await click(...e); await esc2(); await tool('select'); }
/** 3-Point Arc: start, end, a point on it */
export async function arc3pt(s, e, m) { await tool('arc'); app.state.arcMode = 'arc-3pt'; await click(...s); await click(...e); await click(...m); await esc2(); await tool('select'); }
export async function slot(mode, ...pts) { await tool('slot'); app.state.slotMode = mode; for (const p of pts) await click(...p); await esc2(); await tool('select'); }
export async function slotCC(a, b, w) { await slot('slot-c2c', a, b, [b[0], b[1] + w / 2]); }
/** Fillet: click the corner, type the radius, Enter */
export async function fillet(corner, r) {
  await tool('fillet'); await click(...corner);
  const box = app.document.getElementById('fillet-radius-input');
  if (box) await quiet(() => { box.focus(); box.select(); app.type(String(r)); app.enter(); });
  await esc2(); await tool('select');
}
/** Offset: click a curve, click the side, type the distance, Enter */
export async function offset(curvePt, sidePt, d) {
  await tool('offset'); await click(...curvePt); await click(...sidePt);
  const box = app.document.getElementById('offset-distance-input');
  if (box) await quiet(() => { box.focus(); box.select(); app.type(String(d)); app.enter(); });
  await esc2(); await tool('select');
}
/** select objects with clicks (the first plain, the rest Shift) */
export async function selectAt(pts) { await tool('select'); await esc2(); for (let i = 0; i < pts.length; i++) await click(pts[i][0], pts[i][1], { shift: i > 0 }); }
/** Mirror: select the objects, the ribbon's Mirror, click the mirror line, Enter */
export async function mirror(objPts, linePt) { await selectAt(objPts); await tool('mirror'); await click(...linePt); await quiet(() => app.enter()); await esc2(); await tool('select'); }
/** Rectangular pattern: select objects, the ribbon's tool, Quantity 1 = qty (the spinner), Distance 1 = extent, OK (Enter) */
export async function rectPattern(objPts, qty = 3, extent = 60) {
  await selectAt(objPts); await tool('rectangularPattern');
  const upB = app.document.querySelector('.sk-pattern-dialog [data-spin-for="Quantity 1"][data-spin="up"]');
  for (let i = 2; i < qty && upB; i++) await quiet(() => { upB.click(); app.frames(); });
  const d = app.document.querySelector('.sk-pattern-dialog [data-field="Distance 1"]');
  if (d) await quiet(() => { d.focus(); d.select(); app.type(String(extent)); d.blur(); app.frames(); });
  await quiet(() => app.enter()); await esc2(); await tool('select');
}
/** Circular pattern: select objects, the ribbon's tool, the centre point click, OK (Enter) */
export async function circPattern(objPts, centrePt) {
  await selectAt(objPts); await tool('circularPattern');
  await click(...centrePt);
  await quiet(() => app.enter()); await esc2(); await tool('select');
}
/** a constraint tool: click each pick */
export async function constrain(toolName, ...picks) { await tool(toolName); for (const p of picks) await click(p[0], p[1]); await esc2(); await tool('select'); }
/** the Dimension tool: picks, then the label place, then the typed value, Enter */
export async function dimension(picks, place, value = null) {
  await tool('dim'); for (const p of picks) await click(p[0], p[1]); await click(...place);
  const i = app.document.getElementById('dimInput');
  if (value != null && i && !i.classList.contains('hidden')) await quiet(() => { i.focus(); i.select(); app.type(String(value)); app.enter(); });
  else await quiet(() => app.enter());
  await esc2(); await tool('select');
}
/** Text: click the anchor, type into the inline editor's textarea, Ctrl+Enter (= OK) */
export async function text(at, str = 'Hi') {
  await tool('text'); await click(...at);
  await quiet(async () => { const ed = app.document.querySelector('.sk-text-editor textarea'); if (!ed) throw new Error('no text editor'); ed.focus(); app.type(str); await app.pause(30); app.key('Enter', { ctrl: true }); });
  await esc2(); await tool('select');
}

// ------------------------------------------------------------------------------------------------ reading the document
const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
const asList = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]);
const DROP = new Set(['glyphPos', 'labelPos', 'labelAngle']); // render caches (and every `__` key: the renderer's per-frame flags)
/** the document as plain data (what undo / save must give back): shapes, joints (rounded 1e-6), constraints minus render caches, parameters, groups,
 *  sketches + the active sketch, profiles; and the host's own undoable data when the host declares it (state.hostSnapshot.capture) */
export function docOf(s = app.state) {
  const clean = (o) => JSON.parse(JSON.stringify(o, (k, v) => (DROP.has(k) || k.startsWith('__') ? undefined : typeof v === 'number' ? +v.toFixed(6) : v instanceof Map ? [...v] : v instanceof Set ? [...v] : v)));
  let host, plotter;
  try { host = s.hostSnapshot ? s.hostSnapshot.capture() : undefined; } catch (e) { host = 'capture threw ' + e.message; }
  try { plotter = app && app.plotterDoc ? app.plotterDoc.capturePlotterDoc() : undefined; } catch (e) { plotter = 'capture threw ' + e.message; } // Pen Plotter: its pens / toolpaths (history.js's own stack)
  return clean({
    shapes: s.shapes.filter((x) => !String(x.id).startsWith('ref_')),
    joints: [...s.joints].map(([id, j]) => [id, { ...j }]).sort((a, b) => (a[0] < b[0] ? -1 : 1)),
    constraints: s.constraints.filter((c) => c && c.type !== 'mouse_spring'),
    parameters: s.parameters || [], groups: s.groups || [], sketches: s.sketches || [], activeSketchId: s.activeSketchId || null, profiles: s.profiles || [],
    host, plotter,
  });
}
const typeTag = (c) => `${c.type}${c.name ? ':' + c.name : ''}${c.isRadius ? (c.isDiameter ? 'Ø' : 'R') : ''}${c.isDriven || c.driven ? '(ref)' : ''}`;
export const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b)); // key order is not content
/** where two docs first differ (a short path) */
export function firstDiff(a, b, p = '') {
  if (same(a, b)) return null;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return `${p}: ${JSON.stringify(a)?.slice(0, 90)} vs ${JSON.stringify(b)?.slice(0, 90)}`;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  if (Array.isArray(a) && Array.isArray(b) && a.length !== b.length) {
    const ka = new Set(a.map((x) => JSON.stringify(canon(x)))), kb = new Set(b.map((x) => JSON.stringify(canon(x))));
    const onlyA = a.filter((x) => !kb.has(JSON.stringify(canon(x)))).map((x) => (x && (x.id || x.type || (Array.isArray(x) ? x[0] : ''))) || JSON.stringify(x).slice(0, 40));
    const onlyB = b.filter((x) => !ka.has(JSON.stringify(canon(x)))).map((x) => (x && (x.id || x.type || (Array.isArray(x) ? x[0] : ''))) || JSON.stringify(x).slice(0, 40));
    return `${p}: length ${a.length} vs ${b.length} (only first [${onlyA.slice(0, 4)}] only second [${onlyB.slice(0, 4)}])`;
  }
  for (const k of keys) { const d = firstDiff(a[k], b[k], p + '.' + k); if (d) return d; }
  return p + ': ?';
}
/** what changed between two docOf()s: shapes / points / constraints gone and added, other sections that changed */
export function diff(a, b) {
  const ids = (d) => new Set(d.shapes.map((s) => s.id)), jids = (d) => new Set(d.joints.map((j) => j[0]));
  const ckey = (c) => JSON.stringify(canon(c));
  const minus = (xs, ys) => { const left = ys.map(ckey); return xs.filter((c) => { const k = ckey(c), i = left.indexOf(k); if (i < 0) return true; left.splice(i, 1); return false; }); };
  const sa = ids(a), sb = ids(b), ja = jids(a), jb = jids(b);
  const typeOf = (d, id) => { const s = d.shapes.find((x) => x.id === id); return s ? s.type + (s.isConstruction ? '(c)' : '') : '?'; };
  const addS = [...sb].filter((x) => !sa.has(x)).map((x) => typeOf(b, x)), goneS = [...sa].filter((x) => !sb.has(x)).map((x) => typeOf(a, x));
  const addJ = [...jb].filter((x) => !ja.has(x)).length, goneJ = [...ja].filter((x) => !jb.has(x)).length;
  const addC = minus(b.constraints, a.constraints).map(typeTag), goneC = minus(a.constraints, b.constraints).map(typeTag);
  const movedJ = b.joints.filter(([id, j]) => { const o = a.joints.find((x) => x[0] === id); return o && (o[1].x !== j.x || o[1].y !== j.y); }).length;
  const flagJ = b.joints.filter(([id, j]) => { const o = a.joints.find((x) => x[0] === id); return o && (o[1].x === j.x && o[1].y === j.y) && !same(o[1], j); }).map(([id, j]) => { const o = a.joints.find((x) => x[0] === id)[1]; return Object.keys({ ...o, ...j }).filter((k) => !same(o[k], j[k])).map((k) => k + ':' + JSON.stringify(o[k]) + '->' + JSON.stringify(j[k])).join(','); });
  const changedS = b.shapes.filter((s) => { const o = a.shapes.find((x) => x.id === s.id); return o && !same(o, s); }).length;
  const other = ['parameters', 'groups', 'sketches', 'activeSketchId', 'profiles', 'host', 'plotter'].filter((k) => !same(a[k], b[k]));
  const parts = [];
  if (addS.length) parts.push(`+shapes [${addS}]`); if (goneS.length) parts.push(`-shapes [${goneS}]`);
  if (addJ) parts.push(`+points ${addJ}`); if (goneJ) parts.push(`-points ${goneJ}`); if (movedJ) parts.push(`moved points ${movedJ}`); if (flagJ.length) parts.push(`point fields [${flagJ}]`);
  if (changedS) parts.push(`changed shapes ${changedS}`);
  if (addC.length) parts.push(`+cons [${addC}]`); if (goneC.length) parts.push(`-cons [${goneC}]`);
  if (other.length) parts.push(`changed ${other.join(',')}`);
  return parts.join(' ') || 'no change';
}
/** the solver state: DOF (nullity), fully constrained points, constrained shapes, unsatisfied driving constraints, worst residual */
export function solverSig(s = app.state) {
  let max = 0, worst = null;
  for (const c of s.constraints) {
    if (!c || c.driven || c.isDriven || c.type === 'mouse_spring') continue;
    let r; try { r = measureResidual(c, s.joints, s.shapes); } catch (e) { r = NaN; }
    if (!(r <= max)) { max = r; worst = c; }
  }
  let a = null; try { a = analyzeConstraintStatus({ joints: s.joints, shapes: s.shapes, constraints: s.constraints.filter((c) => c && c.type !== 'mouse_spring'), groups: s.groups, enteredGroupId: s.enteredGroupId }); } catch (e) { return 'status threw ' + e.message; }
  let un = '?'; try { un = unsatisfiedConstraints(s.constraints.filter((c) => c && c.type !== 'mouse_spring' && !c.driven && !c.isDriven), s.joints, s.shapes).length; } catch (e) { un = 'threw'; }
  return `dof ${a.dof} fixedJ ${a.fixedJoints.size} consJ ${a.constrainedJoints.size} consS ${a.constrainedShapes.size} unsat ${un} res ${max < 1e-6 ? 'ok' : f(max, 5) + '@' + (worst && worst.type)}`;
}
/** census: shape kinds, point count, constraint types */
export function census(s = app.state) {
  const k = {}; for (const x of s.shapes) { if (String(x.id).startsWith('ref_')) continue; const t = x.type + (x.isConstruction ? '(c)' : ''); k[t] = (k[t] || 0) + 1; }
  const c = {}; for (const x of s.constraints) { if (!x || x.type === 'mouse_spring') continue; const t = typeTag(x).replace(/:[^(Ø]*/, ''); c[t] = (c[t] || 0) + 1; }
  return `shapes ${JSON.stringify(k)} points ${[...s.joints.keys()].filter((id) => id !== 'j_origin').length} cons ${JSON.stringify(c)}`;
}
/** the session UI that must not point at anything the document no longer holds (each a short tag) */
export function danglingRefs(s = app.state) {
  const out = [];
  const shapeIds = new Set(s.shapes.map((x) => x.id));
  const jl = (id) => s.joints.has(id), sl = (id) => shapeIds.has(id) || String(id).startsWith('ref_');
  for (const id of s.selectedShapes || []) if (!sl(id)) out.push('selectedShape ' + id);
  for (const id of s.selectedJoints || []) if (!jl(id)) out.push('selectedJoint ' + id);
  for (const c of s.selectedConstraints || []) if (!s.constraints.includes(c)) out.push('selectedConstraint ' + (c && c.type));
  if (s.hoveredShape && !sl(s.hoveredShape)) out.push('hoveredShape ' + s.hoveredShape);
  if (s.hoverOwner && !sl(s.hoverOwner)) out.push('hoverOwner ' + s.hoverOwner);
  if (s.hoveredJoint && !jl(s.hoveredJoint)) out.push('hoveredJoint ' + s.hoveredJoint);
  if (s.hoveredConstraint && !s.constraints.includes(s.hoveredConstraint)) out.push('hoveredConstraint (a ' + s.hoveredConstraint.type + ' not in the document)');
  if (s.enteredGroupId && !(s.groups || []).some((g) => g.id === s.enteredGroupId)) out.push('enteredGroupId ' + s.enteredGroupId);
  const pc = s.pendingConstraint && s.pendingConstraint.firstElement;
  if (pc) { const ids = JSON.stringify(pc).match(/"((?:j|s)[\w-]*\d{6,}[\w-]*)"/g) || []; for (const q of ids) { const id = q.slice(1, -1); if (!jl(id) && !sl(id)) out.push('pending pick -> missing ' + id); } }
  if (s.active) for (const v of Object.values(s.active)) if (typeof v === 'string' && /^j\w*\d{6,}/.test(v) && !jl(v)) out.push('active tool work -> missing point ' + v);
  return out;
}
/** the session state in progress (not a stale reference): a drag, a tool's work, a pending pick, the focused field */
export function sessionText(s = app.state) {
  const out = [];
  if (s.drag) out.push('drag ' + s.drag.type);
  if (s.active) out.push('active{' + Object.keys(s.active).slice(0, 3) + '}');
  if (s.pendingConstraint && s.pendingConstraint.firstElement) out.push('pick pending');
  const a = app.document.activeElement; if (a && a !== app.document.body) out.push(`focus ${a.tagName.toLowerCase()}${a.id ? '#' + a.id : a.className ? '.' + String(a.className).split(' ')[0] : ''}`);
  return out.join(' ') || 'idle';
}
/** what the selection is (short) */
export const selText = (s = app.state) => `S${(s.selectedShapes || new Set()).size} J${(s.selectedJoints || new Set()).size} C${(s.selectedConstraints || new Set()).size}`;
const hist = () => app.state.history.length, redoLen = () => app.state.redoStack.length;

const UNDO = () => key('z', { ctrl: true });
const REDO_Y = () => key('y', { ctrl: true });
const REDO_SZ = () => key('Z', { ctrl: true, shift: true });
const FOOT_UNDO = () => pressId('btn-undo');
const FOOT_REDO = () => pressId('btn-redo');

/**
 * ONE case: `scene()` draws, `action()` is the user action under test (real input). Prints
 * ROW id | label | action: <what changed> | steps +n [labels] | undo1: exact / <diff> | undos to before | refs | solver | redo | Ctrl+Shift+Z | footer | reload
 * `host`: the host; `view`: { centre, w }; `extra(ctx)`: an extra text; `afterAction()`: settle (e.g. a timer) before the document is read.
 */
export async function runUndo(id, label, { host = 'sketchstudio', scene = async () => {}, action, view = { centre: { x: 0, y: 0 }, w: 200 }, extra = null, reload = true, openOpts = {}, stack = null } = {}) {
  // `stack`: { name, undo(), redo() } the lengths of the history that owns this action when it is not the shared sketch history (Pen Plotter's
  // Toolpath / Export stages: history.js); default the shared sketch history (state.history / state.redoStack)
  if (process.env.ONLY && !new RegExp(process.env.ONLY).test(id)) return null;
  takeErrors();
  try {
    await openBlank({ host, ...view, ...openOpts });
    await scene();
    await quiet(() => app.frames(2));
    const s = app.state;
    const H = stack ? stack.undo : hist, R = stack ? stack.redo : redoLen;
    const before = docOf(), sBefore = solverSig(), h0 = H(), r0 = R();
    const actOut = await action();
    await quiet(() => app.frames(2));
    const after = docOf(), sAfter = solverSig(), h1 = H();
    const labels = stack ? [stack.name] : h1 > h0 ? s.history.slice(h0, h1).map((e) => e.label) : [];
    const changed = !same(before, after);
    const steps = h1 - h0;
    const tool0 = s.currentTool;
    const what = changed ? diff(before, after) : `NOTHING changed (a no-op: ${steps ? 'yet ' + steps + ' undo step(s) pushed' : 'no undo step, so the Ctrl+Z below undoes the PREVIOUS step'})`;
    // (a) ONE Ctrl+Z
    await UNDO();
    const u1 = docOf(), refsU = danglingRefs();
    const undo1 = same(u1, before) ? 'exact' : same(u1, after) ? 'NOTHING undone' : 'DIFF ' + firstDiff(before, u1) + ' {undo did: ' + diff(after, u1) + '}';
    // (c) how many Ctrl+Z to get back to the document before the action
    let n = 1;
    while (!same(docOf(), before) && n < 6 && H()) { await UNDO(); n++; }
    const reached = same(docOf(), before);
    const nUndo = reached ? n : 0;
    const sU = solverSig(); // the solver once the document is back to the one before the action (or as far as the undos got)
    const refsB = n > 1 ? danglingRefs() : [];
    const overshoot = changed && steps <= 0 ? ` | ONE Ctrl+Z went past the action: it undid {${diff(after, u1)}}` : '';
    const k = Math.max(1, nUndo || n);
    // (b) Ctrl+Y as many times
    for (let i = 0; i < k; i++) await REDO_Y();
    const r = docOf(), refsR = danglingRefs(), sR = solverSig();
    const redo = same(r, after) ? 'exact' : 'DIFF ' + firstDiff(after, r);
    // (f) Ctrl+Z then Ctrl+Shift+Z, then the footer buttons
    for (let i = 0; i < k; i++) await UNDO();
    const u2 = docOf();
    for (let i = 0; i < k; i++) await REDO_SZ();
    const r2 = docOf();
    const sz = `${same(u2, u1) || (k > 1 && same(u2, before)) ? 'undo same' : 'undo DIFF ' + firstDiff(u1, u2)}; Ctrl+Shift+Z ${same(r2, after) ? 'exact' : 'DIFF ' + firstDiff(after, r2)}`;
    const fu = []; for (let i = 0; i < k; i++) fu.push(await FOOT_UNDO());
    const u3 = docOf();
    const fr = []; for (let i = 0; i < k; i++) fr.push(await FOOT_REDO());
    const r3 = docOf();
    const foot = `footer Undo ${fu.join('/')}: ${same(u3, u2) ? 'same as Ctrl+Z' : 'DIFF ' + firstDiff(u2, u3)}; footer Redo ${fr.join('/')}: ${same(r3, after) ? 'exact' : 'DIFF ' + firstDiff(after, r3)}`;
    const extraText = extra ? await extra({ before, after, u1 }) : '';
    // (e) save + reload
    let rel = 'n/a';
    if (reload) {
      try {
        await reopen(host, openOpts);
        const back = docOf();
        const hAfter = H(), rAfter = R();
        await UNDO(); const ur = docOf();
        rel = `${same(after, back) ? 'same' : 'DIFF ' + firstDiff(after, back)}; history after reload undo ${hAfter} redo ${rAfter}; Ctrl+Z after reload ${same(ur, back) ? 'does nothing' : 'CHANGED ' + diff(back, ur)}`;
      } catch (e) { rel = 'threw ' + e.message; }
    }
    const errs = takeErrors();
    const solv = `before ${sBefore} | after-undo${n > 1 ? ' x' + n : ''} ${sU === sBefore ? 'SAME' : 'DIFF ' + sU} | after-redo ${sR === sAfter ? 'SAME as after action' : 'DIFF ' + sR + ' (after action ' + sAfter + ')'}`;
    row(id, `${label} | action: ${what} | steps +${steps} [${labels.join(', ')}] redo before ${r0} | tool after ${tool0} | undo1 ${undo1} | undos to before ${nUndo || 'NEVER (' + n + ' tried)'}${overshoot} | refs after undo ${refsU.length ? '[' + refsU.join('; ') + ']' : 'none'}${refsB.length ? ' (after the last undo [' + refsB.join('; ') + '])' : ''} | refs after redo ${refsR.length ? '[' + refsR.join('; ') + ']' : 'none'} | solver ${solv} | redo ${redo} | ${sz} | ${foot} | reload ${rel}${actOut !== undefined && actOut !== null && typeof actOut !== 'object' ? ' | out ' + JSON.stringify(actOut) : actOut && typeof actOut === 'object' ? ' | out ' + JSON.stringify(actOut) : ''}${extraText ? ' | ' + extraText : ''}${errs.length ? ' | ERRORS ' + JSON.stringify(errs) : ''}`);
    return { before, after, u1 };
  } catch (e) {
    row(id, `${label} | PROBE THREW ${e.stack.split('\n').slice(0, 3).join(' / ')}${errors.length ? ' | ERRORS ' + JSON.stringify(takeErrors()) : ''}`);
    return null;
  }
}

/**
 * A MID-GESTURE case: `scene()` draws, `start()` begins the gesture (a press and moves, a tool's first pick, a typed box value), then the key
 * `keyFn` (default Ctrl+Z) is pressed IN the gesture, then `finish()` (the release, the next pick, Enter) runs. Prints the document against the one
 * before the gesture and against the one before the scene's last step (`prior`: what an undo of the previous finished step gives), the undo / redo
 * stack lengths at each moment, the tool, the drag / active state.
 */
export async function runMid(id, label, { host = 'sketchstudio', scene = async () => {}, start, keyFn = UNDO, finish = async () => {}, view = { centre: { x: 0, y: 0 }, w: 200 }, extra = null, redoFirst = false } = {}) {
  if (process.env.ONLY && !new RegExp(process.env.ONLY).test(id)) return null;
  takeErrors();
  try {
    await openBlank({ host, ...view });
    await scene();
    await quiet(() => app.frames(2));
    const s = app.state;
    // the document an undo of the scene's last finished step gives (measured: undo + redo on the scene itself, so the stacks are as a user has them)
    let prior = null;
    if (s.history.length) { await UNDO(); prior = docOf(); await REDO_Y(); }
    if (redoFirst) { await UNDO(); } // a Redo branch to watch (the scene's last step undone)
    const before = docOf(), h0 = hist(), r0 = redoLen();
    await start();
    const mid = docOf(), hm = hist(), rm = redoLen(), toolM = s.currentTool, sessM = sessionText();
    await keyFn();
    const k = docOf(), hk = hist(), rk = redoLen(), toolK = s.currentTool, sessK = sessionText();
    const refsK = danglingRefs();
    await finish();
    await quiet(() => app.frames(2));
    const end = docOf(), he = hist(), re = redoLen(), toolE = s.currentTool, sessE = sessionText();
    const rel = (d) => (same(d, before) ? 'BEFORE (as before the gesture)' : prior && same(d, prior) ? 'PRIOR (the previous finished step undone)' : same(d, end) ? 'END (as after finishing)' : diff(before, d));
    const extraText = extra ? await extra({ before, mid, k, end, prior }) : '';
    // what the user's NEXT Ctrl+Z and then Ctrl+Y do
    await UNDO(); const nu = docOf(), hnu = hist(), rnu = redoLen();
    await REDO_Y(); const nr = docOf();
    const errs = takeErrors();
    const endTxt = same(end, before) ? 'BEFORE (as before the gesture)' : prior && same(end, prior) ? 'PRIOR (the previous finished step undone)' : diff(before, end);
    row(id, `${label} | stacks before U${h0} R${r0} | in gesture: doc ${rel(mid)} U${hm} R${rm} tool ${toolM} [${sessM}] | after the key: doc ${rel(k)} U${hk} R${rk} tool ${toolK} [${sessK}] stale refs ${refsK.length ? '[' + refsK.join('; ') + ']' : 'none'} | after finishing: doc ${endTxt} U${he} R${re} tool ${toolE} [${sessE}] | then Ctrl+Z: doc ${rel(nu)} U${hnu} R${rnu}; then Ctrl+Y: doc ${rel(nr)}${extraText ? ' | ' + extraText : ''}${errs.length ? ' | ERRORS ' + JSON.stringify(errs) : ''}`);
    return { before, mid, k, end };
  } catch (e) {
    row(id, `${label} | PROBE THREW ${e.stack.split('\n').slice(0, 3).join(' / ')}${errors.length ? ' | ERRORS ' + JSON.stringify(takeErrors()) : ''}`);
    return null;
  }
}

/** the scene's census (a scene draws what it says, before cases run on it) */
export async function sceneCheck(id, scene, view = { centre: { x: 0, y: 0 }, w: 200 }, host = 'sketchstudio') {
  if (process.env.ONLY && !new RegExp(process.env.ONLY).test(id)) return;
  await openBlank({ host, ...view }); await scene();
  row(id, `SCENE ${census()} | undo steps ${hist()} [${app.state.history.map((e) => e.label)}] | ${solverSig()}`);
}
export { asList, UNDO, REDO_Y, REDO_SZ, FOOT_UNDO, FOOT_REDO, hist, redoLen };
