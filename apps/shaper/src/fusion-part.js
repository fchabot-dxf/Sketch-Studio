// apps/shaper/src/fusion-part.js — TASK 1092 (owner 2026-12-01: "like CAM: the sim plays only if I hit play, but the machined part is still rendered as cut"): the
// Fusion panel SENDS the MACHINED PART to the add-in (D:/APPS/shaper-addin docs/SELECTION-BRIDGE.md 10: show_machined_part / hide_machined_part, SA-41 + SA-43
// floors; 10.3 SA-44: a large part in PIECES, show_machined_part_begin / _piece / _end), so Fusion shows the job as solid wood.
//
// THE GRID (fusionPartGrid): the Review's own carve (#core relief-model carveBoardGrid: buildRelief's plans, #core heightmap-carve) on ONE fine grid over the WHOLE
// board, its cell the setting "Fusion part detail" (SHAPER_FUSION_PART_DETAIL_MM, default 0.2 mm), one SQUARE cell (the add-in's contract), at most
// FUSION_PART.maxCells points per axis (the add-in's MACHINED_MAX_CELLS_PER_AXIS). The web's 3D keeps its own CARVE_GRID (its own cap, #core/heightmap-carve.js).
// THE MESSAGE (machinedPartFields, machinedPartMessages): the settled heights (#core heightmap-carve settledZ: hc where flat, else h), the floors { flat, coverage },
// the board (resolveStock: its outline = the grid's board mask, its thickness, its top margin: the frame moved up to the board's top), the selection's frame. Fusion
// is Y up (y_fusion = -y_palette): the rows are sent from the palette's largest y to its smallest. One message when it fits MACHINED_PIECE_MAX_CHARS, else the
// pieced transfer (begin, pieces of whole rows in order, end), each message awaited before the next (the add-in's replies are the flow control).
// WHEN (createFusionPartSync, the owner's CAM rule): while "Show in Fusion" is on, Fusion shows the FINISHED part (every ticked operation cut), sent again
// FUSION_PART.debounceMs after the last change; one transfer in flight, the latest wins. While a Simulate run is under way (simStepOf), Fusion follows it: the
// board after each finished operation (a Roughing / Contour: after each level), at most one send every FUSION_PART.stepMs; the run's end or Reset: the finished part
// again. Off: hide_machined_part. Only the Fusion PANEL declares it (fusion-main.js showInFusion: shaper-app.js mounts the toggle); the website has none.
// TASK 1094: THE MESH FORM (machinedMeshFields, machinedMeshMessages; SELECTION-BRIDGE 10.4, proposed in task 1094's contract-proposal.md): the palette builds the
// part's mesh itself (#core adaptive-mesh partMesh: adaptive, crisp walls, creased normals, one closed solid) and sends its arrays in pieces (begin / pieces of
// vertices then of triangles / end); an add-in without it answers the begin `Unknown action`: that part, and every later one, goes in the grid form above.

import { buildRelief, carveBoardGrid, carveItems, createReliefCache } from '#core/relief-model.js';
import { settledZ } from '#core/heightmap-carve.js';
import { toBase64 } from '#core/height-map.js';
import SettingsManager, { docUnit, lengthText } from '#core/settings-manager.js';
import { parse as parseUnit } from '#core/units.js';
import { bindHint } from './hint.js';
import { reliefSchedule } from './cut-timeline.js';
import { cutTypeById } from './shaper.js';
import { FUSION_ACTIONS, unknownActionReply } from './fusion-bridge.js';
import { partMesh } from '#core/adaptive-mesh.js';

/** The Fusion part's declared values: the add-in's per-axis cap (SA-44 bridge MACHINED_MAX_CELLS_PER_AXIS), the debounce after a change, the least time between two
 *  sends while a simulation steps. */
export const FUSION_PART = Object.freeze({ maxCells: 2048, debounceMs: 1000, stepMs: 2000 });
/** The largest message (its JSON text, characters) sent over the palette channel: the add-in's bridge.MACHINED_PIECE_MAX_CHARS (SA-44, measured: final). */
export const MACHINED_PIECE_MAX_CHARS = 1000000;
/** The setting (#core settings-manager) holding the cell, mm. */
export const PART_DETAIL_KEY = 'SHAPER_FUSION_PART_DETAIL_MM';
/** The cell the user set (mm): a positive number (the field accepts nothing else). */
export const partDetail = () => Number(SettingsManager.get(PART_DETAIL_KEY));
/** The grid's resolution at a cell (#core heightmap-carve gridPoints' square form). */
export const partResolution = (detailMm) => ({ cellMm: detailMm, maxCells: FUSION_PART.maxCells, square: true });

/** The fine grid of `rel` (buildRelief's result) carved by `items` (some or all of the items it was built with), at the cell `detailMm`; null: no board. */
export const fusionPartGrid = (rel, items, detailMm) => carveBoardGrid(rel, items, partResolution(detailMm));

const add3 = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
/**
 * The part's fields from a grid: { header (the contract's fields but heights / floors: frame, originMm, cellMm, cols, rows, stockThicknessMm, visible), heights
 * (Float32Array), flat (Uint8Array), coverage (Float32Array) } in the add-in's row order (row 0 = the palette's largest y). `frame` = the selection's (6.1);
 * `topOffsetMm` (resolveStock board.topOffsetMm, task 1086 / 1089: the board's top above the part's top) moves it up its normal, so its plane is the board's top
 * (the grid's 0).
 */
export function machinedPartFields(g, { frame, topOffsetMm = 0 }) {
  const { nx, ny } = g, n = nx * ny;
  const heights = new Float32Array(n), coverage = new Float32Array(n), flat = new Uint8Array(n);
  for (let r = 0; r < ny; r++) {
    const j = ny - 1 - r; // Fusion's row r = the palette's row ny - 1 - r (Y up)
    for (let i = 0; i < nx; i++) { const k = j * nx + i, o = r * nx + i; heights[o] = settledZ(g, k); flat[o] = g.flat[k]; coverage[o] = g.cov[k]; }
  }
  const m = Number(topOffsetMm) || 0;
  const f = m ? { ...frame, originMm: add3(frame.originMm, frame.normal, m), topHeightMm: frame.topHeightMm + m } : frame;
  return {
    header: { frame: f, originMm: [g.x0, -(g.y0 + (ny - 1) * g.dy)], cellMm: g.dx, cols: nx, rows: ny, stockThicknessMm: g.T, visible: true },
    heights, flat, coverage,
  };
}

const b64Len = (bytes) => 4 * Math.ceil(bytes / 3);
const rowsOf = (part, r0, rc) => {
  const c = part.header.cols, a = r0 * c, b = (r0 + rc) * c;
  return { heights: toBase64(new Uint8Array(part.heights.buffer, a * 4, (b - a) * 4)),
    floors: { flat: toBase64(part.flat.subarray(a, b)), coverage: toBase64(new Uint8Array(part.coverage.buffer, a * 4, (b - a) * 4)) } };
};
// the JSON length of a message whose base64 strings are empty, plus `rc` rows of them (the base64 lengths are exact)
const sizeWith = (shell, cols, rc) => JSON.stringify(shell).length + 2 * b64Len(4 * cols * rc) + b64Len(cols * rc);

/**
 * The message(s) of a part: [{ action, payload }] in order (the payload without `action`: the bridge adds it). ONE show_machined_part when its JSON fits `maxChars`;
 * else show_machined_part_begin { id, ...header, pieces }, show_machined_part_piece { id, index, row0, rowCount, heights, floors } per piece (as many whole rows
 * as fit `maxChars`), show_machined_part_end { id }.
 */
export function machinedPartMessages(part, { id, maxChars = MACHINED_PIECE_MAX_CHARS }) {
  const { cols, rows } = part.header;
  const single = { action: FUSION_ACTIONS.SHOW_MACHINED_PART, ...part.header, heights: '', floors: { flat: '', coverage: '' } };
  if (sizeWith(single, cols, rows) <= maxChars) return [{ action: FUSION_ACTIONS.SHOW_MACHINED_PART, payload: { ...part.header, ...rowsOf(part, 0, rows) } }];
  const shell = { action: FUSION_ACTIONS.SHOW_MACHINED_PART_PIECE, id, index: rows, row0: rows, rowCount: rows, heights: '', floors: { flat: '', coverage: '' } }; // the widest numbers
  let per = 0;
  while (per < rows && sizeWith(shell, cols, per + 1) <= maxChars) per++;
  if (per < 1) throw new Error(`one row of the Fusion part (${cols} points) does not fit a message of ${maxChars} characters`);
  const pieces = [];
  for (let r0 = 0, index = 0; r0 < rows; r0 += per, index++) {
    const rowCount = Math.min(per, rows - r0);
    pieces.push({ action: FUSION_ACTIONS.SHOW_MACHINED_PART_PIECE, payload: { id, index, row0: r0, rowCount, ...rowsOf(part, r0, rowCount) } });
  }
  return [{ action: FUSION_ACTIONS.SHOW_MACHINED_PART_BEGIN, payload: { id, ...part.header, pieces: pieces.length } }, ...pieces,
    { action: FUSION_ACTIONS.SHOW_MACHINED_PART_END, payload: { id } }];
}

/**
 * TASK 1094: the part's MESH from a grid (#core adaptive-mesh partMesh) in the add-in's frame: { header ({ frame (the selection's, moved up to the board's top as
 * machinedPartFields does), stockThicknessMm, vertexCount, triangleCount, visible }), positions (Float32Array x, y, z mm: x along the frame's uAxis, y along its
 * vAxis (y_fusion = -y_palette), z along its normal, 0 = the board's top), normals (Int8Array, each unit normal x 127, the same frame), indices (Uint32Array, 3 per
 * triangle, counter-clockwise seen from outside in that frame: the Y flip mirrors, so each triangle's last two corners swap), stats (partMesh's) }.
 */
export function machinedMeshFields(g, { frame, topOffsetMm = 0 }) {
  const M = partMesh(g), nv = M.positions.length / 3;
  const positions = new Float32Array(3 * nv), normals = new Int8Array(3 * nv), indices = new Uint32Array(M.indices.length);
  for (let v = 0; v < nv; v++) {
    positions[3 * v] = M.positions[3 * v]; positions[3 * v + 1] = -M.positions[3 * v + 1]; positions[3 * v + 2] = M.positions[3 * v + 2];
    normals[3 * v] = Math.round(127 * M.normals[3 * v]); normals[3 * v + 1] = Math.round(-127 * M.normals[3 * v + 1]); normals[3 * v + 2] = Math.round(127 * M.normals[3 * v + 2]);
  }
  for (let t = 0; t < indices.length; t += 3) { indices[t] = M.indices[t]; indices[t + 1] = M.indices[t + 2]; indices[t + 2] = M.indices[t + 1]; }
  const m = Number(topOffsetMm) || 0;
  const f = m ? { ...frame, originMm: add3(frame.originMm, frame.normal, m), topHeightMm: frame.topHeightMm + m } : frame;
  return { header: { frame: f, stockThicknessMm: g.T, vertexCount: nv, triangleCount: indices.length / 3, visible: true }, positions, normals, indices, stats: M.stats };
}

/**
 * TASK 1094: the mesh's messages, in order: show_machined_mesh_begin { id, ...header, pieces }, then show_machined_mesh_piece { id, index, kind: 'vertices', first,
 * count, positions, normals } (base64 of the vertices first .. first + count - 1: Float32 xyz, Int8 xyz) until every vertex is sent, then { id, index, kind:
 * 'triangles', first, count, indices } (base64 of those triangles' Uint32 corner indices), each message's JSON at most `maxChars`; show_machined_mesh_end { id }.
 */
export function machinedMeshMessages(mesh, { id, maxChars = MACHINED_PIECE_MAX_CHARS }) {
  const { vertexCount: nv, triangleCount: nt } = mesh.header, big = Math.max(nv, nt);
  // the JSON length of a piece whose base64 strings are empty, with the widest numbers; each vertex adds 20 base64 characters (12 + 3 bytes), each triangle 16 (12)
  const shell = (kind) => JSON.stringify({ action: FUSION_ACTIONS.SHOW_MACHINED_MESH_PIECE, id, index: big, kind, first: big, count: big,
    ...(kind === 'vertices' ? { positions: '', normals: '' } : { indices: '' }) }).length;
  const perV = Math.floor((maxChars - shell('vertices')) / 20), perT = Math.floor((maxChars - shell('triangles')) / 16);
  if (perV < 1 || perT < 1) throw new Error(`one vertex or triangle of the Fusion part does not fit a message of ${maxChars} characters`);
  const pieces = [];
  const piece = (payload) => pieces.push({ action: FUSION_ACTIONS.SHOW_MACHINED_MESH_PIECE, payload: { id, index: pieces.length, ...payload } });
  for (let first = 0; first < nv; first += perV) {
    const count = Math.min(perV, nv - first);
    piece({ kind: 'vertices', first, count, positions: toBase64(new Uint8Array(mesh.positions.buffer, 12 * first, 12 * count)),
      normals: toBase64(new Uint8Array(mesh.normals.buffer, 3 * first, 3 * count)) });
  }
  for (let first = 0; first < nt; first += perT) {
    const count = Math.min(perT, nt - first);
    piece({ kind: 'triangles', first, count, indices: toBase64(new Uint8Array(mesh.indices.buffer, 12 * first, 12 * count)) });
  }
  return [{ action: FUSION_ACTIONS.SHOW_MACHINED_MESH_BEGIN, payload: { id, ...mesh.header, pieces: pieces.length } }, ...pieces,
    { action: FUSION_ACTIONS.SHOW_MACHINED_MESH_END, payload: { id } }];
}

/**
 * Where a Simulate run has got to, as the Fusion part shows it: null = the FINISHED part (no preview, Reset, or the run at its end); else { key, items } = the relief
 * items cut so far (`all`: the simulation's relief items, cut-plan.js planReliefItems): every item of the operations earlier previews cut, then the run's: an
 * operation's items once it is done, a Roughing's / Contour's (shaper.js levelsOp) level by level. `key` names that set. `v` = export-sim's session view.
 */
export function simStepOf(v, all) {
  if (!v || !v.active || !v.run || !(v.t < v.total)) return null;
  const run = v.run, opById = new Map(run.ops.map((o) => [o.id, o]));
  const done = new Set(all.filter((it) => v.carved.has(it.opId)));
  for (const s of reliefSchedule(run, all)) {
    if (s.item.scribble || v.carved.has(s.opId)) continue; // a freehand pocket's example moves: its own item clears the pocket at its end
    const op = opById.get(s.opId), byLevel = Boolean((cutTypeById(op.cutType) || {}).levelsOp);
    if ((byLevel ? s.time : op.t1) <= v.t) done.add(s.item);
  }
  const items = all.filter((it) => done.has(it));
  return { key: items.map((it) => all.indexOf(it)).join(','), items };
}

/**
 * createFusionPartSync({ bridge, ready, inputs, sig, timers }) — the sender. `ready()` -> a promise that resolves once the operations' paths are generated
 * (export-payload.js whenGenerated); `inputs()` -> the Review's buildRelief inputs { stock, items, bounds } and `board` (stock.js resolveStock's: topOffsetMm),
 * `frame` (the selection's), `detail` (mm); `sig()` -> the finished part's signature (what it is made of: a send happens only when it changed); `timers` =
 * { setTimeout, clearTimeout, now }. Returns { setOn(on), isOn(), changed(), simStep(step | null), inspect() }.
 */
export function createFusionPartSync({ bridge, ready, inputs, sig, timers = globalThis, debounceMs = FUSION_PART.debounceMs, stepMs = FUSION_PART.stepMs, maxChars = MACHINED_PIECE_MAX_CHARS }) {
  const now = () => (timers.performance || globalThis.performance).now();
  const cache = createReliefCache();
  let on = false, target = null, shown = null, busy = false, again = false, timer = null, lastSend = -Infinity, transfers = 0, sim = null;
  const log = []; // what was sent: { kind: 'finished' | 'step' | 'hide', key, messages, ms }
  const want = () => (target ? `S|${sig()}|${target.key}` : `F|${sig()}`);
  function schedule(delay) { if (timer !== null) timers.clearTimeout(timer); timer = timers.setTimeout(() => { timer = null; flush(); }, Math.max(0, delay)); }
  let meshForm = null; // TASK 1094: null = not known yet, true = the add-in takes the mesh form, false = it answered `Unknown action` (the grid form)
  // each message awaited before the next (SA-44: the add-in's replies are the flow control); turned off meanwhile: the rest is not sent (hide_machined_part dropped
  // the part). 'unknown': the add-in refused the first message as an unknown action (nothing else sent)
  async function sendAll(msgs) {
    for (const m of msgs) {
      if (!on) return false;
      const r = bridge.send(m.action, m.payload);
      if (!r || !r.ok) return false;
      const reply = await r.promise;
      if (m === msgs[0] && unknownActionReply(reply, m.action)) return 'unknown';
    }
    return true;
  }
  // the part of grid `g`: the mesh form unless the add-in has none, else (or when it answers the mesh's begin `Unknown action`) the grid form
  async function sendPart(g, inp) {
    const id = `part-${++transfers}`, where = { frame: inp.frame, topOffsetMm: inp.board.topOffsetMm };
    if (meshForm !== false) {
      const mesh = machinedMeshFields(g, where), msgs = machinedMeshMessages(mesh, { id, maxChars });
      lastSend = now();
      const res = await sendAll(msgs);
      if (res !== 'unknown') { if (res) meshForm = true; return { res, form: 'mesh', msgs, triangles: mesh.header.triangleCount }; }
      meshForm = false;
    }
    const part = machinedPartFields(g, where), msgs = machinedPartMessages(part, { id, maxChars });
    lastSend = now();
    return { res: await sendAll(msgs), form: 'grid', msgs, cols: part.header.cols, rows: part.header.rows };
  }
  async function flush() {
    if (!on || !bridge.canSend()) return;
    if (busy) { again = true; return; }
    busy = true;
    try {
      await ready();
      if (!on) return;
      const key = want();
      if (key === shown) return;
      const t0 = now(), step = target, inp = inputs();
      let g = null;
      if (step) { // the simulation's items: ONE grid carved on as the run goes on (every write is a minimum: the order and the pieces do not matter)
        if (!sim || sim.all !== step.all || sim.detail !== inp.detail || [...sim.done].some((it) => !step.items.includes(it))) {
          const rel = buildRelief({ stock: inp.stock, items: step.all, bounds: inp.bounds, cache });
          sim = { all: step.all, detail: inp.detail, rel, grid: fusionPartGrid(rel, [], inp.detail), done: new Set() };
        }
        const fresh = step.items.filter((it) => !sim.done.has(it));
        if (sim.grid) { carveItems(sim.rel, sim.grid, fresh); for (const it of fresh) sim.done.add(it); g = sim.grid; }
      } else {
        const rel = buildRelief({ stock: inp.stock, items: inp.items, bounds: inp.bounds, cache });
        g = fusionPartGrid(rel, inp.items, inp.detail);
      }
      if (!g) { // no board: the shown part goes
        lastSend = now();
        if (!shown) return;
        const msgs = [{ action: FUSION_ACTIONS.HIDE_MACHINED_PART, payload: {} }];
        if (!await sendAll(msgs)) return;
        log.push({ kind: 'hide', key, messages: msgs.map((m) => m.action), cols: 0, rows: 0, ms: Math.round(lastSend - t0) });
        shown = null;
        return;
      }
      const sent = await sendPart(g, inp); // (lastSend: once its messages are built, as they go)
      if (!sent.res) return; // the bridge refused (it said why): nothing is shown as sent, the next change tries again
      log.push({ kind: step ? 'step' : 'finished', key, form: sent.form, messages: sent.msgs.map((m) => m.action), cols: sent.cols || 0, rows: sent.rows || 0,
        triangles: sent.triangles || 0, ms: Math.round(lastSend - t0) });
      shown = key;
    } finally {
      busy = false;
      if (again) { again = false; schedule(target ? lastSend + stepMs - now() : 0); }
    }
  }
  return {
    setOn(v) {
      const was = on;
      on = Boolean(v);
      if (on && !was) { shown = null; schedule(0); }
      if (!on && was) {
        if (timer !== null) { timers.clearTimeout(timer); timer = null; }
        shown = null; sim = null; target = null; // (a run going on meanwhile is followed again from its next frame)
        if (bridge.canSend()) { bridge.send(FUSION_ACTIONS.HIDE_MACHINED_PART, {}); log.push({ kind: 'hide', key: null, messages: [FUSION_ACTIONS.HIDE_MACHINED_PART], ms: 0 }); }
      }
    },
    isOn: () => on,
    /** The operations, the board, the selection or the detail changed: the finished part again, debounceMs after the last change. */
    changed() { if (on) schedule(debounceMs); },
    /** The simulation's step (simStepOf, with `all`: its items), or null (the finished part). A new step is sent at most once every stepMs. */
    simStep(step) {
      if (!on) return;
      const next = step ? { key: step.key, items: step.items, all: step.all } : null;
      if ((next ? next.key : null) === (target ? target.key : null) && (!next || next.all === target.all)) return;
      target = next;
      if (timer === null) schedule(lastSend + stepMs - now());
    },
    inspect: () => ({ on, busy, shown, target: target ? target.key : null, sent: log.slice() }),
  };
}

/**
 * The Simulate panel's Fusion controls (the Fusion panel only: shaper-app.js mounts them when the page declares showInFusion): "Show in Fusion" (on at first) under
 * the panel's label, "Fusion part detail" (the setting, in the document unit) in its "more" fold. onToggle(on); a typed detail > 0 is stored (the setting's
 * subscribers see it). Returns { toggle, detail, show() (the field from the setting again) }.
 */
export function mountFusionPartControls({ label, more, onToggle }) {
  const doc = label.ownerDocument;
  const row = doc.createElement('div');
  row.className = 'sim-opts sim-fusion';
  row.innerHTML = '<label class="sim-check"><input type="checkbox" id="sim-show-fusion" checked> <span data-hint="simShowInFusion"></span></label>';
  label.after(row);
  const field = doc.createElement('label');
  field.className = 'sim-fusion-detail';
  field.innerHTML = '<span class="review-label-line"><span data-hint="fusionPartDetail" id="sim-fusion-detail-label"></span></span> <input id="sim-fusion-detail" type="text" inputmode="decimal" aria-labelledby="sim-fusion-detail-label">';
  more.querySelector('.sim-opts').after(field);
  for (const el of [row, field].flatMap((e) => [...e.querySelectorAll('[data-hint]')])) bindHint({ el });
  const toggle = row.querySelector('input'), detail = field.querySelector('input');
  const show = () => { detail.value = lengthText(partDetail()); };
  show();
  toggle.addEventListener('change', () => onToggle(toggle.checked));
  detail.addEventListener('change', () => {
    const v = parseUnit(detail.value, docUnit());
    if (v != null && v > 0) SettingsManager.set(PART_DETAIL_KEY, v);
    show();
  });
  return { toggle, detail, show };
}
