// tests/fusion-part-1092-node.test.js — TASK 1092: the Fusion panel SENDS the machined part to the add-in (apps/shaper/src/fusion-part.js; the add-in's contract:
// D:/APPS/shaper-addin docs/SELECTION-BRIDGE.md 10.1 show_machined_part, 10.3 the pieced transfer of SA-44; bridge.py MACHINED_*_FIELDS). Pure, no DOM.
//  1. THE FINE GRID at 0.2 mm on a 175 x 225 board: 876 x 1126 points, one square 0.2 mm cell, its first / last samples on the board's edges; a board past the cap
//     (2048 per axis) coarsens its cell; the web's grid (CARVE_GRID, 256) unchanged.
//  2. SETTLED HEIGHTS: the message's heights = #core heightmap-carve settledZ (hc where flat, else h) of the fine grid, rows flipped (Fusion Y up); TASK 1146: the
//     web's Review grid is CELLS (each the lowest a bit reaches over it): a cell is never above the fine grid's surface at a point of its edge, and equal to it on
//     one floor (the same carve, only sampled otherwise).
//  3. FLOORS: flat (0 / 1: 0 on a ball's flank) and coverage (0..1), in the heights' row order.
//  4. THE MESSAGES: one show_machined_part with exactly the contract's keys when it fits MACHINED_PIECE_MAX_CHARS; else begin / pieces / end with exactly the
//     contract's keys, the pieces in order, tiling the rows, each message's JSON <= MACHINED_PIECE_MAX_CHARS, the pieces' arrays = the single message's arrays.
//  5. THE BOARD's top margin (task 1086 / 1089): the frame moved up its normal to the board's top.
//  6. PLAY STEPS (simStepOf): nothing / an operation once done / a Roughing level by level / the run's end, Reset or no preview = the finished part (null).
//  7. THE SENDER (createFusionPartSync, fake clock + bridge): on -> one finished-part send; changes debounced 1 s, an unchanged part not sent again; one transfer
//     in flight, the latest wins; simulation steps at most one send every 2 s, the latest; the run's end -> the finished part; off -> hide_machined_part.
import assert from 'node:assert';
import { buildRelief, carveBoardGrid } from '#core/relief-model.js';
import { CARVE_GRID, settledZ } from '#core/heightmap-carve.js';
import { buildTimeline } from '../apps/shaper/src/cut-timeline.js';
import { FUSION_PART, MACHINED_PIECE_MAX_CHARS, fusionPartGrid, machinedPartFields, machinedPartMessages, simStepOf, createFusionPartSync } from '../apps/shaper/src/fusion-part.js';
import { FUSION_ACTIONS } from '../apps/shaper/src/fusion-bridge.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };

// the add-in's keys (bridge.py on origin/agents/fine-part-SA44, MACHINED_PART_FIELDS / MACHINED_BEGIN_FIELDS / MACHINED_PIECE_FIELDS / MACHINED_END_FIELDS)
const PART_FIELDS = ['action', 'frame', 'originMm', 'cellMm', 'cols', 'rows', 'heights', 'stockThicknessMm', 'visible', 'floors'];
const BEGIN_FIELDS = ['action', 'id', 'frame', 'originMm', 'cellMm', 'cols', 'rows', 'stockThicknessMm', 'pieces', 'visible'];
const PIECE_FIELDS = ['action', 'id', 'index', 'row0', 'rowCount', 'heights', 'floors'];
const END_FIELDS = ['action', 'id'];
eq(MACHINED_PIECE_MAX_CHARS, 1000000, 'the piece limit is the add-in\'s measured MACHINED_PIECE_MAX_CHARS');
eq(FUSION_PART.maxCells, 2048, 'the cap is the add-in\'s MACHINED_MAX_CELLS_PER_AXIS');

const FRAME = { units: 'mm', yAxis: 'up', originMm: [10, 20, 19], uAxis: [1, 0, 0], vAxis: [0, 1, 0], normal: [0, 0, 1], topHeightMm: 19 };
const T = 19;
const line = (pts, closed = false) => ({ points: pts.map(([x, y]) => ({ x, y })), closed });
const item = (key, opId, cutType, depth, shape, tp, extra = {}) => ({ key, opId, member: `${opId}|${key}`, ord: 0, cutType, cutDepth: depth, shape, footprints: [{ kind: 'band', cutType, fillRule: 'nonzero', rings: [], center: null, toolPaths: [tp] }], ...extra });
const END = { cutterShape: 'endmill', toolDia: 6.35 }, BALL = { cutterShape: 'ballnose', toolDia: 6.35 };
// a 175 x 225 board: an end-mill groove round its edge (so the web's grid spans the whole board too), a ball-nose diagonal, an end-mill pocket the Origin clears
const ITEMS = [
  item('edge', 'op-a', 'online', 3, END, line([[0, 0], [175, 0], [175, 225], [0, 225]], true)),
  item('diag', 'op-b', 'online', 4, BALL, line([[30, 40], [150, 190]])),
  item('pocket', 'op-c', 'pocket', 6, END, line([[40, 120], [90, 120], [90, 170], [40, 170]], true)),
];
const STOCK = { thickness: T, width: 175, height: 225 };
const BOUNDS = { minX: 0, maxX: 175, minY: 0, maxY: 225 };
const rel = buildRelief({ stock: STOCK, items: ITEMS, bounds: BOUNDS });
eq([rel.stockBox.minX, rel.stockBox.maxX, rel.stockBox.minY, rel.stockBox.maxY], [0, 175, 0, 225], 'the board: 175 x 225');

// ── 1. the fine grid ──
const g = fusionPartGrid(rel, ITEMS, 0.2);
eq([g.nx, g.ny], [876, 1126], 'at 0.2 mm a 175 x 225 board is 876 x 1126 points');
ok(Math.abs(g.dx - 0.2) < 1e-12 && g.dx === g.dy, `one square cell of 0.2 mm (${g.dx} x ${g.dy})`);
ok(Math.abs(g.x0) < 1e-9 && Math.abs(g.y0) < 1e-9 && Math.abs(g.x0 + (g.nx - 1) * g.dx - 175) < 1e-9 && Math.abs(g.y0 + (g.ny - 1) * g.dy - 225) < 1e-9, 'its first and last samples on the board\'s edges');
eq([rel.grid.nx, rel.grid.ny], [CARVE_GRID.maxCells, CARVE_GRID.maxCells], 'the web\'s Review grid keeps CARVE_GRID (256 cap)');
const big = buildRelief({ stock: { thickness: T, width: 600, height: 300 }, items: [ITEMS[1]], bounds: { minX: 0, maxX: 600, minY: 0, maxY: 300 } });
const gb = fusionPartGrid(big, [ITEMS[1]], 0.2);
ok(gb.nx === 2048 && gb.dx === gb.dy && Math.abs(gb.dx - 600 / 2047) < 1e-12, `a 600 mm board past the cap: 2048 points across, the cell ${gb.dx.toFixed(4)} mm (${gb.nx} x ${gb.ny})`);
const odd = fusionPartGrid(buildRelief({ stock: { thickness: T, width: 100.1, height: 50 }, items: [ITEMS[1]], bounds: { minX: 0, maxX: 100.1, minY: 0, maxY: 50 } }), [], 0.2);
ok(odd.nx === 502 && Math.abs(odd.x0 - (100.1 - 501 * 0.2) / 2) < 1e-9, `a side not a multiple of the cell: whole cells, centred (x0 ${odd.x0.toFixed(4)})`);
ok(odd.h[0] === -T && odd.h[1] === 0, 'a point past the board\'s edge (half a cell out) is no board: -T');

// ── 2. settled heights ──
const part = machinedPartFields(g, { frame: FRAME });
const N = g.nx * g.ny;
eq([part.heights.length, part.flat.length, part.coverage.length], [N, N, N], 'one value per point');
let flipped = 0;
for (let r = 0; r < g.ny; r += 37) for (let i = 0; i < g.nx; i += 11) { const k = (g.ny - 1 - r) * g.nx + i; assert.strictEqual(part.heights[r * g.nx + i], Math.fround(settledZ(g, k))); flipped++; }
ok(flipped > 2000, `heights[r][i] = settledZ at the palette's row ny - 1 - r (${flipped} points)`);
eq(part.header.originMm, [0, -225], 'originMm = the first sample in Fusion\'s Y up: (minX, -maxY)');
eq(part.header.cellMm, g.dx, 'cellMm');
eq(part.header.stockThicknessMm, T, 'stockThicknessMm = the board\'s thickness');
eq(part.header.frame, FRAME, 'the frame is the selection\'s');
// the same carve, sampled otherwise. TASK 1146: on a 100 x 100 board the web's grid is 500 x 500 CELLS of 0.2 mm (the fine grid's 501 points are their corners): each
// cell is the lowest any bit reaches over it, so it is never above the fine grid's settled surface at any of its four corners, and equals it where the cell and the
// corner lie on one end-mill floor (or the uncut top)
const ITEMS2 = [
  item('edge', 'op-a', 'online', 3, END, line([[0, 0], [100, 0], [100, 100], [0, 100]], true)),
  item('diag', 'op-b', 'online', 4, BALL, line([[15, 20], [85, 80]])),
  item('pocket', 'op-c', 'pocket', 6, END, line([[30, 55], [60, 55], [60, 85], [30, 85]], true)),
];
const rel2 = buildRelief({ stock: { thickness: T, width: 100, height: 100 }, items: ITEMS2, bounds: { minX: 0, maxX: 100, minY: 0, maxY: 100 } });
const w = rel2.grid, g2 = fusionPartGrid(rel2, ITEMS2, 0.2);
eq([w.nx, w.ny, g2.nx, g2.ny], [500, 500, 501, 501], 'a 100 mm board: the web grid 500 cells of the declared 0.2 mm, the fine grid their 501 corners');
ok(Math.abs(w.x0 - 0.1) < 1e-9 && Math.abs(w.y0 - 0.1) < 1e-9 && Math.abs(w.x0 + (w.nx - 0.5) * w.dx - 100) < 1e-9, 'the web grid\'s cells tile the board (the first centre half a cell in)');
let corners = 0, equal = 0, cutEq = 0, worstAbove = -Infinity;
for (let j = 0; j < w.ny; j += 3) for (let i = 0; i < w.nx; i += 3) {
  const kw = j * w.nx + i;
  for (const [fi, fj] of [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]]) {
    const kf = fj * g2.nx + fi, zf = settledZ(g2, kf);
    worstAbove = Math.max(worstAbove, w.hc[kw] - zf); corners++;
    if (g2.flat[kf] && w.flat[kw] && Math.abs(w.hc[kw] - zf) < 1e-9) { equal++; if (zf < 0) cutEq++; }
  }
}
ok(worstAbove <= 1e-9, `a web cell is never above the fine grid's surface at its corners (${corners} corners, worst ${worstAbove.toExponential(2)} mm)`);
ok(equal > corners / 2 && cutEq >= 10, `... and equal to it on one floor (${equal} corners, ${cutEq} of them cut)`);

// ── 3. floors ──
let zeros = 0, ones = 0, covOk = true;
for (let k = 0; k < N; k++) { if (part.flat[k] === 0) zeros++; else if (part.flat[k] === 1) ones++; if (!(part.coverage[k] >= 0 && part.coverage[k] <= 1)) covOk = false; }
ok(zeros + ones === N && zeros > 100 && ones > zeros, `flat: 0 / 1 only (${zeros} sloped points: the ball's flank)`);
ok(covOk, 'coverage in 0..1');
{ const r = 0, i = 437, k = (g.ny - 1 - r) * g.nx + i; eq([part.flat[r * g.nx + i], part.coverage[r * g.nx + i]], [g.flat[k], Math.fround(g.cov[k])], 'floors in the heights\' row order'); }

// ── 4. the messages ──
const decode = (b64) => new Uint8Array(Buffer.from(b64, 'base64'));
const f32 = (b64) => { const u = decode(b64); return new Float32Array(u.buffer, u.byteOffset, u.length / 4); };
const small = buildRelief({ stock: { thickness: T, width: 40, height: 30 }, items: [item('s', 'op-s', 'online', 2, END, line([[5, 5], [35, 25]]))], bounds: { minX: 0, maxX: 40, minY: 0, maxY: 30 } });
const sp = machinedPartFields(fusionPartGrid(small, [...small.plans.keys()], 0.2), { frame: FRAME });
const one = machinedPartMessages(sp, { id: 'x' });
eq(one.map((m) => m.action), ['show_machined_part'], 'a small part: ONE show_machined_part');
eq(Object.keys({ action: one[0].action, ...one[0].payload }).sort(), [...PART_FIELDS].sort(), 'exactly the contract\'s keys (10.1)');
eq(Object.keys(one[0].payload.floors).sort(), ['coverage', 'flat'], 'floors: flat, coverage');
eq([...f32(one[0].payload.heights)], [...sp.heights], 'heights: base64 of the Float32 heights');
ok(JSON.stringify({ action: one[0].action, ...one[0].payload }).length <= MACHINED_PIECE_MAX_CHARS, 'it fits one message');

const msgs = machinedPartMessages(part, { id: 'part-7' });
const kinds = msgs.map((m) => m.action);
eq([kinds[0], kinds[kinds.length - 1]], ['show_machined_part_begin', 'show_machined_part_end'], 'the 876 x 1126 part: begin ... end (10.3)');
const pieces = msgs.slice(1, -1);
ok(pieces.length >= 2 && pieces.every((m) => m.action === 'show_machined_part_piece'), `${pieces.length} pieces between`);
eq(Object.keys({ action: msgs[0].action, ...msgs[0].payload }).sort(), [...BEGIN_FIELDS].sort(), 'begin: exactly MACHINED_BEGIN_FIELDS');
eq(msgs[0].payload.pieces, pieces.length, 'begin.pieces = the number of pieces');
eq([msgs[0].payload.id, msgs[0].payload.cols, msgs[0].payload.rows, msgs[0].payload.cellMm], ['part-7', 876, 1126, g.dx], 'begin: the id and the grid');
for (const p of pieces) eq(Object.keys({ action: p.action, ...p.payload }).sort(), [...PIECE_FIELDS].sort(), 'a piece: exactly MACHINED_PIECE_FIELDS');
eq(Object.keys({ action: msgs[msgs.length - 1].action, ...msgs[msgs.length - 1].payload }).sort(), [...END_FIELDS].sort(), 'end: exactly MACHINED_END_FIELDS');
let row = 0;
pieces.forEach((p, n) => { eq([p.payload.index, p.payload.row0, p.payload.id], [n, row, 'part-7'], `piece ${n} in order, from the row after the last`); row += p.payload.rowCount; });
eq(row, 1126, 'the pieces tile the rows');
const longest = Math.max(...msgs.map((m) => JSON.stringify({ ...m.payload, action: m.action }).length));
ok(longest <= MACHINED_PIECE_MAX_CHARS && longest > MACHINED_PIECE_MAX_CHARS * 0.95, `every message's JSON <= ${MACHINED_PIECE_MAX_CHARS} (the longest ${longest})`);
const cat = (k, sub) => Buffer.concat(pieces.map((p) => decode(sub ? p.payload.floors[k] : p.payload[k])));
eq(Buffer.compare(cat('heights'), Buffer.from(part.heights.buffer)), 0, 'the pieces\' heights = the whole grid\'s, in order');
eq(Buffer.compare(cat('flat', true), Buffer.from(part.flat.buffer)), 0, 'the pieces\' floors.flat = the whole grid\'s');
eq(Buffer.compare(cat('coverage', true), Buffer.from(part.coverage.buffer)), 0, 'the pieces\' floors.coverage = the whole grid\'s');

// ── 5. the board's top margin ──
const lifted = machinedPartFields(g, { frame: { ...FRAME, normal: [0, 0, 1] }, topOffsetMm: 2 });
eq([lifted.header.frame.originMm, lifted.header.frame.topHeightMm], [[10, 20, 21], 21], 'a 2 mm top margin: the frame\'s plane at the board\'s top (origin + 2 x normal)');
eq(machinedPartFields(g, { frame: FRAME, topOffsetMm: 0 }).header.frame, FRAME, 'no margin: the selection\'s frame as it is');

// ── 6. play steps ──
// a timeline: op-p (a pocket, one element) then op-r (a Roughing, 3 levels = 3 elements), each element a 10 mm travel
const tlItems = [{ op: 'op-p', cutType: 'pocket' }, { op: 'op-r', cutType: 'pocket', step: { k: 1, n: 3 } }, { op: 'op-r', cutType: 'pocket', step: { k: 2, n: 3 } }, { op: 'op-r', cutType: 'pocket', step: { k: 3, n: 3 } }];
const ops = [{ id: 'op-p', cutType: 'pocket', typeLabel: 'Pocket' }, { id: 'op-r', cutType: 'roughing', typeLabel: 'Roughing' }];
const bitPaths = tlItems.map((_, i) => ({ index: i, travel: [{ role: 'wall', direction: null, path: [{ x: 0, y: i }, { x: 10, y: i }], closed: false }] }));
const elements = [{ key: 'op-p|a', ord: 0 }, { key: 'op-r|b', ord: 0 }, { key: 'op-r|b', ord: 1 }, { key: 'op-r|b', ord: 2 }];
const all = [{ opId: 'op-p', member: 'op-p|a', ord: 0 }, { opId: 'op-r', member: 'op-r|b', ord: 0 }, { opId: 'op-r', member: 'op-r|b', ord: 1 }, { opId: 'op-r', member: 'op-r|b', ord: 2 }];
const runAll = buildTimeline({ items: tlItems, ops, bitPaths, elements });
const view = (t, extra = {}) => ({ active: true, carved: new Set(), run: runAll, t, total: runAll.total, ...extra });
const ids = (s) => (s ? s.items.map((it) => all.indexOf(it)) : null);
eq(runAll.total, 40, 'the run: 4 elements of 10 mm');
eq(ids(simStepOf(view(5), all)), [], 'inside the first operation: the uncut board');
eq(ids(simStepOf(view(10), all)), [0], 'the pocket done: its item');
eq(ids(simStepOf(view(25), all)), [0, 1], 'a Roughing: level by level (level 1 of 3 done)');
eq(ids(simStepOf(view(30), all)), [0, 1, 2], 'level 2 of 3 done');
eq(simStepOf(view(40), all), null, 'the run at its end: the finished part');
eq(simStepOf(view(5, { active: false }), all), null, 'no preview: the finished part');
eq(simStepOf(view(0, { run: null, total: 0 }), all), null, 'Reset preview (no run): the finished part');
const onlyR = buildTimeline({ items: tlItems, ops, bitPaths, elements, only: new Set(['op-r']) });
eq(ids(simStepOf({ active: true, carved: new Set(['op-p']), run: onlyR, t: 1, total: onlyR.total }, all)), [0], 'an operation an earlier preview cut stays cut');
const contourOps = [{ id: 'op-p', cutType: 'pocket' }, { id: 'op-r', cutType: 'outside' }];
const plainRun = buildTimeline({ items: tlItems, ops: contourOps, bitPaths, elements });
eq(ids(simStepOf({ active: true, carved: new Set(), run: plainRun, t: 25, total: 40 }, all)), [0], 'any other operation: only once it is done');
ok(simStepOf(view(25), all).key !== simStepOf(view(30), all).key && simStepOf(view(25), all).key === simStepOf(view(26), all).key, 'the key names the set cut');

// ── 7. the sender ──
function fakeClock() {
  let t = 0, seq = 0; const q = new Map();
  return { performance: { now: () => t }, setTimeout: (fn, ms) => { const id = ++seq; q.set(id, { at: t + Math.max(0, ms), fn }); return id; }, clearTimeout: (id) => q.delete(id),
    async advance(ms) { const end = t + ms; for (;;) { const due = [...q.entries()].filter(([, v]) => v.at <= end).sort((a, b) => a[1].at - b[1].at)[0]; if (!due) break; t = due[1].at; q.delete(due[0]); due[1].fn(); await settle(); } t = end; await settle(); } };
}
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
const smallInputs = { stock: { thickness: T, width: 40, height: 30 }, bounds: { minX: 0, maxX: 40, minY: 0, maxY: 30 } };
const sItems = [item('s1', 'op-1', 'online', 2, END, line([[5, 5], [35, 5]])), item('s2', 'op-2', 'online', 3, END, line([[5, 15], [35, 15]])), item('s3', 'op-3', 'online', 4, END, line([[5, 25], [35, 25]]))];
let sigN = 1, hold = null;
const sent = [];
// TASK 1094: these fakes are an add-in WITHOUT the mesh form (SA-44's): it answers show_machined_mesh_begin `Unknown action` (the bridge's returnData), so the
// sender sends the grid form (tests/fusion-part-mesh-1094-node.test.js: the mesh form and this fallback)
const older = (action) => (action.startsWith('show_machined_mesh') ? { ok: true, promise: Promise.resolve(JSON.stringify({ action: 'error', message: `Unknown action: '${action}'`, receivedAction: action })) } : null);
const bridge = { canSend: () => true, send: (action, payload) => { const o = older(action); if (o) return o; sent.push({ action, payload }); const promise = hold ? new Promise((r) => { hold.push(r); }) : Promise.resolve(); return { ok: true, promise }; } };
const clock = fakeClock();
const sync = createFusionPartSync({ bridge, ready: async () => {}, inputs: () => ({ ...smallInputs, items: sItems, board: { thickness: T }, frame: FRAME, detail: 0.5 }), sig: () => `sig${sigN}`, timers: clock });
const actions = () => sent.map((m) => m.action);
sync.setOn(true);
await clock.advance(0);
eq(actions(), ['show_machined_part'], 'on: ONE finished-part send');
const heightsOf = (m) => f32(m.payload.heights);
ok(Math.min(...heightsOf(sent[0])) === -4, 'the finished part: every operation cut (the deepest groove at 4 mm)');
sent.length = 0;
sync.changed(); await clock.advance(400); sync.changed(); await clock.advance(400);
eq(actions(), [], 'a change: nothing sent within the debounce');
sigN = 2; sync.changed(); await clock.advance(999);
eq(actions(), [], 'still nothing 999 ms after the last change');
await clock.advance(1);
eq(actions(), ['show_machined_part'], '1 s after the last change: ONE send');
sent.length = 0;
sync.changed(); await clock.advance(1000);
eq(actions(), [], 'a change that leaves the part as it is: not sent again');
// one transfer in flight, the latest wins
hold = [];
sigN = 3; sync.changed(); await clock.advance(1000);
eq(actions(), ['show_machined_part'], 'a send in flight');
sigN = 4; sync.changed(); await clock.advance(1000);
sigN = 5; sync.changed(); await clock.advance(1000);
eq(actions(), ['show_machined_part'], 'while it is in flight: nothing more');
const release = async () => { while (hold && hold.length) hold.shift()(); await settle(); };
hold.shift()(); hold = null; await settle(); await clock.advance(0);
eq(actions(), ['show_machined_part', 'show_machined_part'], 'once it is done: ONE more send, the latest');
eq(sync.inspect().shown, 'F|sig5', 'the latest part is shown');
await release();
// the simulation steps
sent.length = 0;
const allS = sItems;
const step = (n) => { const items = allS.slice(0, n); return { key: items.map((_, i) => i).join(','), items, all: allS }; };
await clock.advance(3000);
sync.simStep(step(0)); await clock.advance(0);
eq(actions(), ['show_machined_part'], 'Play: the run\'s first state (the uncut board) at once (2 s since the last send)');
ok(Math.min(...heightsOf(sent[0])) === 0, 'the uncut board');
sync.simStep(step(1)); await clock.advance(500); sync.simStep(step(2)); await clock.advance(500);
eq(actions().length, 1, 'two operations end within 1 s: nothing more yet (one send every 2 s)');
await clock.advance(1000);
eq(actions().length, 2, '2 s after the last send: one send');
ok(Math.min(...heightsOf(sent[1])) === -3 && heightsOf(sent[1]).includes(0), 'the latest step: operations 1 and 2 cut (3 mm deep), operation 3 not');
sync.simStep(step(3)); await clock.advance(2000);
ok(actions().length === 3 && Math.min(...heightsOf(sent[2])) === -4, 'the next operation done: one more step');
sync.simStep(null); await clock.advance(2000);
eq(actions().length, 4, 'the run\'s end: the finished part again');
eq(sync.inspect().shown, 'F|sig5', 'Fusion shows the finished part');
sent.length = 0;
sync.setOn(false); await clock.advance(5000);
eq(actions(), ['hide_machined_part'], 'off: hide_machined_part');
sigN = 6; sync.changed(); sync.simStep(step(1)); await clock.advance(5000);
eq(actions(), ['hide_machined_part'], 'off: nothing else is sent');
sync.setOn(true); await clock.advance(0);
eq(actions(), ['hide_machined_part', 'show_machined_part'], 'on again: the part again');

// a large part goes in pieces through the sender, each awaited before the next
const sentBig = [];
let pending = null;
const slowBridge = { canSend: () => true, send: (action, payload) => { const o = older(action); if (o) return o; sentBig.push(action); const promise = new Promise((r) => { pending = r; }); return { ok: true, promise }; } };
const clock2 = fakeClock();
const bigSync = createFusionPartSync({ bridge: slowBridge, ready: async () => {}, inputs: () => ({ stock: STOCK, bounds: BOUNDS, items: ITEMS, board: { thickness: T }, frame: FRAME, detail: 0.2 }), sig: () => 'big', timers: clock2 });
bigSync.setOn(true); await clock2.advance(0);
eq(sentBig, ['show_machined_part_begin'], 'the pieced transfer: begin, then it waits for the add-in\'s reply');
pending(); await settle();
eq(sentBig, ['show_machined_part_begin', 'show_machined_part_piece'], 'the reply: the first piece');
while (sentBig[sentBig.length - 1] !== FUSION_ACTIONS.SHOW_MACHINED_PART_END) { pending(); await settle(); }
eq(sentBig.length, msgs.length, `then every piece and the end, one at a time (${sentBig.length} messages)`);
pending(); await settle();
// turned off in the middle of a transfer: hide, and the rest of it is not sent
sentBig.length = 0;
bigSync.setOn(false); bigSync.setOn(true); await clock2.advance(0); // (a new transfer: off and on again)
eq(sentBig, ['hide_machined_part', 'show_machined_part_begin'], 'off and on: hide, then a new transfer begins');
pending(); await settle();
bigSync.setOn(false);
for (let i = 0; i < 5; i++) { pending(); await settle(); }
eq(sentBig, ['hide_machined_part', 'show_machined_part_begin', 'show_machined_part_piece', 'hide_machined_part'], 'off in the middle of a transfer: hide, the rest of its pieces and its end not sent');

console.log(`fusion-part-1092-node: ok (${checks} checks)`);
