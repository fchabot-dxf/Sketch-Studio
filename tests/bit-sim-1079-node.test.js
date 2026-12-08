// tests/bit-sim-1079-node.test.js — TASK 1079 (owner 2026-11-30: "there needs to be attention put on bit profiles and cut simulation"): an AUDIT of the BIT SHAPES
// (#core/cutter-profile.js) and the Export SIMULATION's picture of them, through the Shaper node page (tests/helpers/node-app.js) and the app's own derivation
// (cut-plan.js planReliefItems, #core/relief-model.js buildRelief: the wood the 3D Review and the simulation's 3D draw; export-sim.js markerRadius: the Paths
// view's bit; cut-timeline.js: the run and its 3D schedule). Every bit shape: end mill, ball nose, V-bit 60 and 90, tapered ball nose, tapered end mill, bowl.
//  A. THE GROOVE: an On line pass sampled across (TASK 1084: the carved height-map grid, each grid point of the section): its depth = the bit's D(x) at that
//     point (exact), its width at the surface = 2 xMax within the grid's cell (a shallow ball nose sqrt(r^2 - (r-d)^2), a V-bit 2 d tan(half angle), capped).
//     The same wood in an inch document.
//  B. THE WALLS of an Outside / Inside cut: the rule the derivation uses for EVERY bit shape (#core/profile-model.js deriveCutFootprint): the bit CENTRE runs
//     toolDia / 2 (+ the offset) from the line (the Origin offsets by the toolDia it is given; a tapered bit's toolDia is its TIP), so the wall at the board's
//     surface is toolDia / 2 - xMax(depth) off the line (a V-bit / ball / bowl shallower than its radius leaves the part that much bigger; a tapered bit's cone cuts
//     into it: its draft). Measured on the sim's wood.
//  C. THE PATHS VIEW's BIT: markerRadius (the circle drawn on the path) = the bit's half-width where it meets the board at that depth (the 3D's xMax).
//  D. THE SIM's END STATE = the finished part (the 3D Review's build) per bit, with a freehand pocket and an Outside cut; stepping back and forth = the same
//     wood; Show passes' swept volume has the bit's shape (TASK 1084: a pass's own grid: its bottom = the wood's profile, no faces inside it).
//  E. THE TOOL TABLE: a bit's profile fields (inch sizes, angles, the cone, the corner) reach the 3D unchanged; a cut deeper than its cutting length notes it.
//  F. MY BITS: a bit whose TYPE is changed in My bits after operations picked it (the owner's case, 2026-11-30). TASK 1085 (BUG-730 fixed): My bits asks whether the
//     operation takes the new settings; kept, its card says "Changed in My bits" with Update; Update = it cuts with the ball nose.
// Found bugs are KNOWN below (BUG-730..BUG-749, docs/BUG-ARCHIVE.md): their checks run and are expected to fail; one that starts passing fails the test (delete it).
import { openRowSub } from './op-row-1153.js'; // TASK 1153
import assert from 'node:assert';
import { open } from './helpers/node-app.js';
import * as M from './helpers/stl-mesh.js';
import SettingsManager from '#core/settings-manager.js';
import { parse as parseUnit } from '#core/units.js';
import { findLoops } from '#core/loop-finder.js';
import { buildRelief, createReliefCache, boardGrid, planOfItem, carvePieces, carveFills, liveSurface } from '#core/relief-model.js';
import { cutterProfile, vbitHalfAngleTan, pocketScallop } from '#core/cutter-profile.js';
import { addOnRelief } from './relief-op-1078.js'; // TASK 1078: a relief part's Roughing added as the user does
import { V2_PLAN } from './helpers/plan-v2.js';
import { planReliefItems, planEntries } from '../apps/shaper/src/cut-plan.js';
import { resolveStock } from '../apps/shaper/src/stock.js';
import { toolOf } from '../apps/shaper/src/operations.js';
import { storeOps } from '../apps/shaper/src/operations-store.js';
import { exportFileOf, bitCentrePaths, simElements } from '../apps/shaper/src/export-payload.js';
import { parseShaperSvg, previewItems } from '../apps/shaper/src/export-preview.js';
import { buildTimeline, reliefSchedule, createPreviewSession } from '../apps/shaper/src/cut-timeline.js';
import { markerRadius } from '../apps/shaper/src/export-sim.js';
import { DEFAULT_BITS, saveBits, loadBits, recordFieldsOf, normalizeBit, DEFAULT_VBIT_TIP_WIDTH_MM } from '../apps/shaper/src/tool-table.js';
import { createToolTableWindow } from '../apps/shaper/src/tool-table-window.js';
import { pickBit } from './bits-1111.js'; // TASK 1148

// ── KNOWN: the bugs this audit found (docs/BUG-ARCHIVE.md); each name is a check below ──
const KNOWN = {
};
let failures = 0, checks = 0;
const seen = new Set();
const fail = (m) => { failures++; console.log('FAIL ' + m); };
function check(name, ok, detail = '') {
  checks++; seen.add(name);
  if (name in KNOWN) {
    if (ok) fail(`KNOWN entry now PASSES, delete it from KNOWN (${name}: ${KNOWN[name]}) ${detail}`);
    else console.log(`known ${name}  [${KNOWN[name]}]  ${detail}`);
  } else if (!ok) fail(`${name}  ${detail}`);
}
const t0 = Date.now();
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
SettingsManager.set('LENGTH_PRECISION', null);

// the bits (mm; the tool table's record fields)
const IN = (t) => parseUnit(t, 'in');
const BITS = {
  endmill: { cutterShape: 'endmill', toolDia: 6.35 },
  ballnose: { cutterShape: 'ballnose', toolDia: 6.35 },
  vbit60: { cutterShape: 'vbit', toolDia: 12.7, cutterAngle: 60, tipWidth: DEFAULT_VBIT_TIP_WIDTH_MM },
  vbit90: { cutterShape: 'vbit', toolDia: 12.7, cutterAngle: 90, tipWidth: DEFAULT_VBIT_TIP_WIDTH_MM },
  taperball: { cutterShape: 'taperball', toolDia: 1, taperAngle: 10, shankDia: 6.35 },
  taperflat: { cutterShape: 'taperflat', toolDia: 1, taperAngle: 10, shankDia: 6.35 },
  bowl: { cutterShape: 'bowl', toolDia: 12.7, cornerRadius: 3.175 },
};
for (const [k, b] of Object.entries(BITS)) b.bitId = `bit-${k}`; // TASK 1111: an operation's bit is a copy of a bit of My bits (its bitId): without one it makes no toolpath
const extraOf = (b) => (b.cutterShape === 'bowl' ? { cornerRadius: b.cornerRadius } : b.taperAngle ? { taperAngle: b.taperAngle, shankDia: b.shankDia } : b.cutterShape === 'vbit' ? { tipWidth: b.tipWidth } : null); // TASK 1082 (BUG-732): a V-bit's flat tip is in its profile
const profileOf = (b, d) => cutterProfile(b.cutterShape, b.toolDia, b.cutterAngle, d, extraOf(b));
// the widest the bit reaches (its shank for a tapered bit)
const reachOf = (b) => (b.shankDia ? b.shankDia / 2 : b.toolDia / 2);

// the carved height field (TASK 1084: the height-map grid): the depth of its crisp floor at the grid point nearest (x, y); beyond the grid (the cuts' reach) uncut
const depthOf = (g, x, y) => { if (!g) return 0; const i = Math.round((x - g.x0) / g.dx), j = Math.round((y - g.y0) / g.dy); return i < 0 || j < 0 || i >= g.nx || j >= g.ny ? 0 : -g.hc[g.idx(i, j)] || 0; };
const depthAt = (rel, x, y) => depthOf(rel.grid, x, y);
const cellOf = (rel) => (rel.grid ? Math.max(rel.grid.dx, rel.grid.dy) : 0);
const f3 = (v) => (v == null ? '-' : Number(v).toFixed(3));

const app = await open({ host: 'shaper' });
const st = app.state;
const clear = () => { for (const k of [...st.joints.keys()]) st.joints.delete(k); st.shapes.length = 0; st.constraints.length = 0; st.profiles.length = 0; };
const poly = (n, pts) => { pts.forEach(([x, y], i) => st.joints.set(n + 'j' + i, { x, y })); pts.forEach((_, i) => st.shapes.push({ id: n + 's' + i, type: 'line', joints: [n + 'j' + i, n + 'j' + ((i + 1) % pts.length)] })); };
const loopOf = (p) => findLoops(st).find((l) => l.edges.every((e) => e.startsWith(p)));
// the square S (0,0)-(30,30): its bottom edge is y = 0, the outside is y < 0; sections are taken across it at x = 15
function plan(recs) { // [[name, record]] on the squares drawn
  V2_PLAN.use(st).load(recs.map(([n, r]) => ['loop:' + loopOf(n).id, { cutOffset: 0, ...r }]));
  return planReliefItems(st, { ticked: true });
}
const wood = (items) => buildRelief({ stock: resolveStock(st).stock, items, cache: createReliefCache() });
// the section across the edge y = 0 at x = 15: [[y, depth]] at the grid's own points (their exact y)
const section = (rel, from, to) => { const g = rel.grid, out = []; if (!g) return out; const i = Math.round((15 - g.x0) / g.dx); for (let j = 0; j < g.ny; j++) { const y = g.y0 + j * g.dy; if (y >= from - 1e-9 && y <= to + 1e-9) out.push([y, -g.hc[g.idx(i, j)] || 0]); } return out; };
const extent = (sec) => { const c = sec.filter(([, d]) => d > 1e-9); return c.length ? [c[0][0], c[c.length - 1][0]] : null; };

try {
  // ── A. THE GROOVE (On line along the square's edge: its centre ON the line y = 0) ──
  const groove = {};
  console.log('A. bit        depth  cell    xMax    width(sim)  width(2xMax)  maxErr  allowed');
  for (const [name, b] of Object.entries(BITS)) for (const d of [1, 4]) {
    clear(); poly('S', [[0, 0], [30, 0], [30, 30], [0, 30]]);
    const items = plan([['S', { ...b, cutType: 'online', cutDepth: d }]]);
    const rel = wood(items);
    const p = profileOf(b, d), R = reachOf(b) + 0.4;
    const xMax = p ? p.xMax : b.toolDia / 2;
    const allowed = 1e-6, cell = cellOf(rel); // each grid point IS the profile at its distance (TASK 1084; TASK 1146: a cell's height is its centre's)
    const sec = section(rel, -R, R);
    let maxErr = 0;
    for (const [y, got] of sec) {
      const ax = Math.abs(y);
      const want = ax > xMax ? 0 : p ? p.depthAt(ax) : d;
      maxErr = Math.max(maxErr, Math.abs(got - want));
    }
    const ext = extent(sec), width = ext ? ext[1] - ext[0] : 0;
    groove[`${name}|${d}`] = { rel, width, xMax };
    console.log(`A. ${name.padEnd(10)} ${String(d).padEnd(5)}  ${f3(cell)}   ${f3(xMax)}   ${f3(width)}       ${f3(2 * xMax)}         ${f3(maxErr)}   ${f3(allowed)}`);
    check(`A: ${name} ${d} mm groove depth = D(x)`, maxErr <= allowed, `max error ${maxErr.toExponential(1)} mm at the grid's points (allowed ${allowed})`);
    check(`A: ${name} ${d} mm groove width at the surface = 2 xMax`, width <= 2 * xMax + 1e-9 && width >= 2 * xMax - 2 * cell, `${f3(width)} vs ${f3(2 * xMax)} (the last points cut: within a cell of each edge, ${f3(cell)})`);
    if (b.cutterShape === 'ballnose' && d < b.toolDia / 2) check(`A: a shallow ball nose groove is sqrt(r^2 - (r-d)^2) wide`, Math.abs(width / 2 - Math.sqrt((b.toolDia / 2) ** 2 - (b.toolDia / 2 - d) ** 2)) <= cell, `${f3(width / 2)} mm`);
    if (b.cutterShape === 'vbit') {
      const t = vbitHalfAngleTan(b.cutterAngle);
      check(`A: a ${b.cutterAngle} V-bit groove is tipWidth + 2 d tan(half angle) wide (capped at the bit)`, Math.abs(width / 2 - Math.min(b.toolDia / 2, b.tipWidth / 2 + d * t)) <= cell, `${f3(width / 2)} mm`); // TASK 1082 (BUG-732): its flat tip
      if (name === 'vbit90' && d === 1) { // the real bit has a FLAT tip tipWidth wide (tool-table.js, TASK 852d): its groove is tipWidth + 2 d tan wide with a flat floor
        const real = Math.min(b.toolDia, b.tipWidth + 2 * d * t);
        const floor = sec.filter(([, dd]) => Math.abs(dd - d) < 1e-6);
        check('BUG-732 A: a V-bit groove has its flat tip (tipWidth)', Math.abs(width - real) <= 2 * cell && floor.length * cell >= b.tipWidth - cell, `width ${f3(width)} mm, the bit's ${f3(real)} mm (tip ${b.tipWidth}); flat floor ${floor.length} points (${f3(cell)} mm apart)`);
      }
    }
  }
  // the same wood in an inch document (every length is stored in mm: the document's unit only labels them)
  SettingsManager.set('DOC_UNIT', 'in', { persist: false });
  for (const name of ['ballnose', 'vbit90']) {
    clear(); poly('S', [[0, 0], [30, 0], [30, 30], [0, 30]]);
    const rel = wood(plan([['S', { ...BITS[name], cutType: 'online', cutDepth: 4 }]]));
    const mm = groove[`${name}|4`].rel;
    check(`A: ${name}: the same groove in an inch document`, rel.grid.hc.every((v, k) => v === mm.grid.hc[k]) && rel.stats.triangles === mm.stats.triangles, `${rel.grid.nx} x ${rel.grid.ny} points, ${rel.stats.triangles} triangles`);
  }
  SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
  // a Raster pocket with a ball nose: the floor between two passes = the ball's scallop (#core pocketScallop), within the grid's sampling of its crest; a bowl's flats meet
  for (const [name, b] of [['ballnose', BITS.ballnose], ['bowl', BITS.bowl]]) {
    clear(); poly('S', [[0, 0], [40, 0], [40, 30], [0, 30]]);
    const items = plan([['S', { ...b, cutType: 'pocket', cutDepth: 3, clearing: 'raster', stepover: 40, finishAllowance: 0, rasterAngle: 0, loop: false }]]);
    const rel = wood(items);
    const col = []; for (let y = 8; y <= 22; y += 0.02) col.push(depthAt(rel, 20.013, y));
    const got = Math.max(...col) - Math.min(...col), s = b.toolDia * 0.4, want = pocketScallop(b.cutterShape, b.toolDia, s, extraOf(b)).scallopHeight;
    const step = cellOf(rel) / 2; // the crest between two grid points: the profile's slope there is under 1
    check(`A: a ${name} Raster pocket's floor scallops = pocketScallop`, got <= want + 1e-6 && got >= want - step, `${f3(got)} mm vs ${f3(want)} mm (the crest sampled at the grid's points: within ${f3(step)})`);
  }

  // ── B. THE WALLS: Outside / Inside of the square, 4 mm deep; the V-bit pocket ──
  console.log('B. bit        side      centre(from line)  wall@surface(from line)  rule: centre = toolDia/2, wall = toolDia/2 - xMax');
  for (const [name, b] of Object.entries(BITS)) for (const side of ['exterior', 'interior']) {
    clear(); poly('S', [[0, 0], [30, 0], [30, 30], [0, 30]]);
    const rel = wood(plan([['S', { ...b, cutType: side, cutDepth: 4 }]]));
    const sgn = side === 'exterior' ? -1 : 1; // the waste side of the line y = 0 (Outside: y < 0)
    const R = b.toolDia / 2 + reachOf(b) + 0.5;
    const sec = section(rel, sgn < 0 ? -R : -1, sgn < 0 ? 1 : R).map(([y, dd]) => [y * sgn, dd]).sort((a, c) => a[0] - c[0]); // y measured INTO the waste
    const ext = extent(sec), p = profileOf(b, 4), xMax = p ? p.xMax : b.toolDia / 2;
    const centre = (ext[0] + ext[1]) / 2, wall = ext[0];
    console.log(`B. ${name.padEnd(10)} ${side.padEnd(9)} ${f3(centre).padEnd(18)} ${f3(wall).padEnd(24)} want ${f3(b.toolDia / 2)} / ${f3(b.toolDia / 2 - xMax)}`);
    check(`B: ${name} ${side}: the bit centre runs toolDia/2 from the line`, Math.abs(centre - b.toolDia / 2) <= cellOf(rel), `${f3(centre)} mm`);
    check(`B: ${name} ${side}: the wall at the surface is toolDia/2 - xMax from the line`, Math.abs(wall - (b.toolDia / 2 - xMax)) <= cellOf(rel), `${f3(wall)} mm`);
  }
  for (const name of ['vbit60', 'vbit90']) { // the V-bit POCKET: the Origin plans it with the tip width (cut-plan.js pocketToolDia); the V cone above the tip still cuts
    const b = BITS[name], d = 4, t = vbitHalfAngleTan(b.cutterAngle);
    clear(); poly('S', [[0, 0], [30, 0], [30, 30], [0, 30]]);
    const items = plan([['S', { ...b, cutType: 'pocket', cutDepth: d }]]);
    const rel = wood(items);
    const sec = section(rel, -4, 6).sort((a, c) => a[0] - c[0]);
    const ext = extent(sec), wall = ext ? ext[0] : null; // + = inside the pocket (left uncut), - = past the line (overcut)
    const margin = b.tipWidth * 0.25; // the pocket's automatic offset at the planned (tip) diameter
    // the cone's edge at the surface: the bit centre (the tip's radius + the margin in from the line) less the bit's half-width at the board (#core cutterProfile:
    // d tan(half angle) past its flat tip, as the profile reads the bit: task 1082's BUG-732 decides that flat)
    const want = margin + b.tipWidth / 2 - cutterProfile('vbit', b.toolDia, b.cutterAngle, d, { tipWidth: b.tipWidth }).xMax;
    console.log(`B. ${name} pocket ${d} mm: 3D item toolDia ${items[0].shape.toolDia}, wall at the surface ${f3(wall)} mm from the line (the bit's cone: ${f3(want)}; ${f3(margin - d * t)} with a flat tip)`);
    check('BUG-731 B: a V-bit pocket wall at the surface (the V cone)', Math.abs(wall - want) <= cellOf(rel), `${name}: ${f3(wall)} mm vs ${f3(want)} mm`);
  }

  // ── C. THE PATHS VIEW's BIT: markerRadius of the operation's tool (toolOf: what the timeline's operation carries) ──
  for (const [name, b] of Object.entries(BITS)) for (const d of [1, 4]) {
    const tool = toolOf({ cutType: 'online', ...b });
    const want = groove[`${name}|${d}`].xMax, got = markerRadius(tool, d);
    const nm = b.cutterShape === 'bowl' && d < b.cornerRadius ? 'BUG-733 C: a bowl bit\'s Paths circle at a shallow depth' : `C: ${name} ${d} mm: the Paths circle = the groove's half-width`;
    check(nm, Math.abs(got - want) <= 1e-6, `${name} ${d} mm: marker ${f3(got)} vs the 3D's ${f3(want)}`);
  }

  // ── D. THE SIM's END STATE, stepping, Show passes ──
  const timelineOf = () => {
    const p = exportFileOf(st, { preview: true });
    const items = previewItems(parseShaperSvg(p.svg, app.document));
    const bitPaths = bitCentrePaths(st, p.written), elements = simElements(st, p.written, bitPaths);
    return { p, items, bitPaths, elements, tl: buildTimeline({ items, ops: p.ops, bitPaths, elements }) };
  };
  for (const name of ['endmill', 'ballnose', 'vbit90', 'bowl', 'taperball']) {
    const b = BITS[name];
    clear(); poly('P', [[0, 0], [60, 0], [60, 40], [0, 40]]); poly('Q', [[120, 0], [150, 0], [150, 20], [120, 20]]); // Q far enough that its Outside groove stays off P's section
    const relief = plan([['P', { ...b, cutType: 'pocket', cutDepth: 3 }], ['Q', { ...b, cutType: 'exterior', cutDepth: 3 }]]);
    const { tl, p } = timelineOf();
    const sched = reliefSchedule(tl, relief);
    // TASK 1084: the run's end = its schedule carved in time order on the board's grid, each item along its travel (review-view.js setSim); the finished part's grid
    const fin = wood(relief), endG = boardGrid(fin.board);
    for (const x of sched) { const pl = planOfItem(fin, x.item); if (pl) { carvePieces(endG, pl); carveFills(endG, pl); } }
    const end = { grid: endG };
    let diff = 0, outside = 0;
    for (let k = 0; k < endG.hc.length; k++) diff = Math.max(diff, Math.abs(endG.hc[k] - fin.grid.hc[k])); // (TASK 1146: a cells grid holds no smooth field)
    for (let k = 0; k < endG.hl.length; k++) diff = Math.max(diff, Math.abs(endG.hl[k] - fin.grid.hl[k])); // (its samples, corners and centres)
    for (let x = -8; x <= 68; x += 0.5) for (let y = -8; y <= 48; y += 0.5) { const e = depthAt(end, x, y); if (e > 1e-9 && (x < 0 || x > 60 || y < 0 || y > 40)) outside = Math.max(outside, e); }
    const scr = sched.filter((s) => s.item.scribble).length;
    const nm = name === 'endmill' ? 'D: freehand pocket, run end = finished part (endmill)' : `BUG-734 D: freehand pocket, run end = finished part (${name})`;
    check(nm, diff <= 1e-6, `${name}: ${scr} example hand moves; the wood at the run's end differs from the finished part by up to ${f3(diff)} mm deep; carved up to ${f3(outside)} mm deep OUTSIDE the drawn pocket`);
    if (name === 'endmill') { // the run plays the pocket's WALL pass (its bit's edge on the line); the wood along the wall after it
      const wall = tl.steps.find((s) => s.role === 'wall'), wy = Math.min(...wall.path.map((q) => q.y));
      const strip = [0.2, 0.8, 1.4].map((y) => depthAt(end, 30, y));
      check('BUG-736 D: a freehand pocket\'s wall pass is carved', Math.abs(wy - b.toolDia / 2) < 1e-6 && strip.every((d) => Math.abs(d - 3) < 1e-6), `the wall pass's bit centre ${f3(wy)} mm from the line (its edge on the line); the wood 0.2 / 0.8 / 1.4 mm from the line at the run's end: ${strip.join(' / ')} mm deep (the pocket: 3)`);
    }
    // stepping: the wood at a time = the schedule's items done then; back and forth gives the same items
    const S = createPreviewSession({ animate: false });
    S.setTimeline((only) => buildTimeline({ items: timelineOf().items, ops: p.ops, bitPaths: bitCentrePaths(st, exportFileOf(st, { preview: true }).written), only }));
    S.previewAll(tl.ops.map((o) => o.id));
    const doneAt = (v) => sched.filter((s) => v.t >= v.total || (v.t >= s.time && v.t > s.t0)).map((s) => s.item);
    S.seek(tl.total * 0.4); const a1 = doneAt(S.view());
    S.seek(tl.total * 0.8); S.seek(tl.total * 0.4); const a2 = doneAt(S.view());
    check(`D: ${name}: stepping back and forth gives the same wood`, a1.length === a2.length && a1.every((it, i) => it === a2[i]), `${a1.length} items at 40 %`);
  }
  const passWall = {};
  { // Show passes (TASK 1084): a pass is its operation's items carved alone on their own grid (review-view.js syncPasses), drawn as its bottom and a cap at the top
    // (relief-model.js liveSurface cap): its bottom IS the wood's profile, and it has no faces inside it (no vertical faces stacking up translucent)
    for (const name of ['endmill', 'ballnose', 'vbit90']) {
      const b = BITS[name];
      clear(); poly('S', [[0, 0], [30, 0], [30, 30], [0, 30]]);
      const items = plan([['S', { ...b, cutType: 'online', cutDepth: 4 }]]);
      const rel = wood(items), pg = boardGrid(rel.board, false);
      for (const it of items) { const pl = planOfItem(rel, it); if (pl) { carvePieces(pg, pl); carveFills(pg, pl); } }
      check(`D: ${name}: Show passes' swept volume has the bit's shape`, pg.hc.every((v, k) => v === rel.grid.hc[k]), `the pass's bottom = the wood's profile at every one of ${pg.hc.length} points`);
      const m = liveSurface(pg, rel.board, { cap: true });
      let wall = 0;
      for (let t = 0; t < m.indices.length; t += 3) {
        if (m.indices[t] === m.indices[t + 1]) continue; // a hidden quad (the bit did not go there)
        const [a, c, d] = [m.indices[t], m.indices[t + 1], m.indices[t + 2]].map((i) => [m.positions[3 * i], m.positions[3 * i + 1], m.positions[3 * i + 2]]);
        const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], L = Math.hypot(...n);
        if (L > 1e-12 && Math.abs(n[1]) / L < 1e-6) wall += 0.5 * L; // a vertical face
      }
      passWall[name] = wall;
      if (name !== 'endmill') check(`BUG-737 D: ${name}: Show passes' volume is its surface only (no faces inside it)`, wall <= 1.5 * passWall.endmill + 1e-9, `the pass's vertical faces: ${wall.toFixed(0)} mm² (the end mill's groove: ${passWall.endmill.toFixed(0)} mm²)`);
    }
  }

  // ── E. THE TOOL TABLE: inch bits through recordFieldsOf to the 3D; the cutting length ──
  {
    const bits = [
      { id: 'e1', name: 'BN 1/8', type: 'ballnose', unit: 'in', diameter: IN('1/8'), cutLength: IN('1/2') },
      { id: 'e2', name: 'V 1/2 60', type: 'vbit', unit: 'in', diameter: IN('1/2'), angle: 60, tipWidth: IN('0.02') },
      { id: 'e3', name: 'TBN', type: 'taperball', unit: 'in', tipDiameter: IN('1/32'), taperAngle: 3.5, shankDiameter: IN('1/4') },
      { id: 'e4', name: 'Bowl', type: 'bowl', unit: 'in', diameter: IN('1/2'), cornerRadius: IN('1/8') },
    ];
    for (const bit of bits) {
      clear(); poly('S', [[0, 0], [30, 0], [30, 30], [0, 30]]);
      const items = plan([['S', { cutType: 'online', cutDepth: 2, ...recordFieldsOf(normalizeBit(bit)) }]]);
      const sh = items[0].shape, nb = normalizeBit(bit);
      const want = nb.type === 'taperball' ? [nb.tipDiameter, nb.taperAngle, nb.shankDiameter] : nb.type === 'vbit' ? [nb.diameter, nb.angle] : nb.type === 'bowl' ? [nb.diameter, nb.cornerRadius] : [nb.diameter];
      const got = nb.type === 'taperball' ? [sh.toolDia, sh.taperAngle, sh.shankDia] : nb.type === 'vbit' ? [sh.toolDia, sh.cutterAngle] : nb.type === 'bowl' ? [sh.toolDia, sh.cornerRadius] : [sh.toolDia];
      check(`E: ${bit.name}: the bit's profile fields reach the 3D unchanged`, sh.cutterShape === bit.type && JSON.stringify(got) === JSON.stringify(want), `${JSON.stringify(sh)}`);
    }
    // a relief's Roughing and Contour (their depth is the model's: cutDepth 'model') deeper than the bit's cutting length: the one line (task 842; TASK 1153: on its row)
    clear();
    app.stl.openFile(M.binaryStl(M.dome(14, 16, 48)), 'dome.stl');
    addOnRelief(app); // TASK 1078: the part comes in in no operation: its Roughing added as the user does
    const short = recordFieldsOf(normalizeBit({ ...bits[0], cutLength: 8 }));
    const [pk, pr] = [...V2_PLAN.entries()].find(([, r]) => r.levels);
    V2_PLAN.set(pk, { ...pr, ...short });
    V2_PLAN.set(`contour:${pk}`, { cutType: 'contour', cutDepth: 'model', stepDepth: 1.1, ...short });
    app.modes.showMode('prepare');
    for (const type of ['roughing', 'contour']) {
      const notes = openRowSub(app, storeOps().find((o) => o.type === type).id) || ''; // TASK 1153: the card's notes section is gone: the line is on the operation's row
      check(`E: a ${type} 14 mm deep with an 8 mm cutting length notes it`, notes.includes('This cut goes 14 mm deep, deeper than the 8 mm cutting length of BN 1/8.'), JSON.stringify(notes));
    }
    app.modes.showMode('design');
  }

  // ── F. MY BITS: the bit changed after the operations picked it (the owner's case). TASK 1112: a bit's TYPE never changes now and a default bit's sizes are fixed:
  //    the user's OWN 1/8 in bit's DIAMETER changes instead ──
  {
    const doc = app.document, q = (s) => doc.querySelector(s);
    const pressEl = (s) => { const e = q(s); assert.ok(e, s + ' not found'); app.press(e); };
    saveBits([...DEFAULT_BITS.filter((x) => x.id !== 'em-1-8in').map((x) => ({ ...x })), { id: 'my-1-8in', name: '1/8 in end mill', type: 'endmill', unit: 'in', diameter: 3.175 }]); // his own (no source)
    clear(); poly('S', [[0, 0], [30, 0], [30, 30], [0, 30]]);
    plan([['S', { cutType: 'pocket', cutDepth: 3, cutterShape: 'endmill', toolDia: 3.175 }]]);
    app.modes.showMode('prepare');
    const opId = storeOps().find((o) => o.type === 'pocket').id;
    app.prepare.edit(opId);
    pickBit(app, 'my-1-8in'); // TASK 1148: the one picker, through the bit's tab
    app.prepare.ok();
    const win = createToolTableWindow({ doc, changedCopies: (id) => app.prepare.changedCopies(id), updateCopies: (id) => app.prepare.updateCopies(id) }); // wired as shaper-app.js
    if (!win.dialog.isConnected) doc.body.append(win.dialog);
    win.open();
    app.press(win.dialog.querySelector('.tt-row[data-bit="my-1-8in"] .tt-edit'));
    { const i = win.dialog.querySelector('#tt-diameter'); i.value = '1/4'; i.dispatchEvent(new app.window.Event('change')); }
    win.dialog.querySelector('.tt-save').form.dispatchEvent(new app.window.Event('submit', { cancelable: true, bubbles: true }));
    const asked = win.dialog.querySelector('.tt-copies').hidden ? '(no question)' : win.dialog.querySelector('.tt-copies-text').textContent;
    app.press(win.dialog.querySelector('.tt-copies-keep')); // kept: the owner's case (the operation still cuts with its old copy)
    win.close();
    const table = loadBits().find((x) => x.id === 'my-1-8in');
    const rec = storeOps().find((o) => o.id === opId).settings;
    app.prepare.edit(opId);
    const card = `Tool "${q('.cut-bit-cur').textContent}", line "${q('.cut-bit-line').textContent}", `; // TASK 1111: the Tool row and the line under it (no Cutter shape row)
    const changedLine = `${q('.cut-bit-changed').hidden ? 'no Changed line' : `"${q('.cut-bit-changed').textContent}"`}`;
    pressEl('.cut-bit-update');
    const updated = storeOps().find((o) => o.id === opId).settings.toolDia;
    app.prepare.ok();
    check('F: My bits saved the new diameter, the name kept', table.diameter === 6.35 && table.name === '1/8 in end mill', JSON.stringify(table));
    check('F: My bits asks whether the operation takes the new diameter of its bit', asked === '1 operation in this design uses this bit. Update it to the new settings?', asked);
    check('F: a kept copy of a bit changed in My bits says so on its card, and Update follows the bit (BUG-730)', rec.toolDia === 3.175 && card + changedLine === 'Tool "1/8 in end mill", line "", "Changed in My bitsUpdate"' && updated === table.diameter, `the table bit ${table.id} is ${table.diameter} mm; the kept record says ${rec.toolDia}; its card: ${card}; after Update: ${updated}`);
    saveBits(DEFAULT_BITS.map((x) => ({ ...x })));
  }

  // ── G. A SHAPED BIT CUT TO THE BOARD's THICKNESS: what reaches the bottom face is the bit's tip, not its full width ──
  for (const name of ['vbit90', 'ballnose']) {
    const b = BITS[name];
    clear(); poly('S', [[0, 0], [30, 0], [30, 30], [0, 30]]);
    const T = resolveStock(st).stock.thickness;
    const rel = wood(plan([['S', { ...b, cutType: 'exterior', cutDepth: T }]]));
    const sec = section(rel, -b.toolDia - 0.5, 0.5);
    const cell = cellOf(rel), atBottom = sec.filter(([, d]) => d >= T - 1e-9).length * cell; // the width cut all the way through (the points at the bottom, a cell each)
    const p = profileOf(b, T), real = b.cutterShape === 'vbit' ? b.tipWidth : 0; // at the bottom face: the V's flat tip / the ball's lowest point
    const sloped = sec.filter(([, d]) => d > 1e-9 && d < T - 1e-9).length; // its walls: the bit's profile between the top and the bottom
    check(`BUG-735 G: a shaped bit cut to the board's thickness (${name})`, atBottom <= real + 2 * cell && sloped > 4, `${name} to ${f3(T)} mm: cut through over ${f3(atBottom)} mm (the bit's tip: ${f3(real)} mm, its xMax at the surface ${f3(p.xMax)}); ${sloped} points on its sloped walls`);
  }
} finally {
  V2_PLAN.clear();
  saveBits(DEFAULT_BITS.map((x) => ({ ...x })));
  await app.close();
}
for (const k of Object.keys(KNOWN)) if (!seen.has(k)) fail(`KNOWN entry '${k}' matches no check, delete or rename it`);
console.log(`bit-sim-1079-node: ${checks} checks, ${failures} failure(s), ${Object.keys(KNOWN).length} KNOWN findings pinned, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
if (failures) process.exit(1);
