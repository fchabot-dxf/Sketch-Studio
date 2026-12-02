// tests/fusion-part-mesh-1094-node.test.js — TASK 1094: the Fusion panel sends the machined part as the palette's own MESH (apps/shaper/src/fusion-part.js
// machinedMeshFields / machinedMeshMessages: #core adaptive-mesh partMesh in the add-in's frame, in pieces; the contract: SELECTION-BRIDGE 10.4, proposed in task
// 1094's contract-proposal.md); an add-in without it answers `Unknown action` and gets the grid form (10.1 / 10.3). Pure, no DOM.
//  1. THE FIELDS: positions = partMesh's with y flipped (Fusion Y up), normals = its unit normals x 127 as Int8 (y flipped), indices = its triangles with the last
//     two corners swapped (the mirror): still wound outward (positive volume) in the add-in's frame; the frame moved up to the board's top (task 1086 / 1089).
//  2. THE MESSAGES: begin (exactly its keys), pieces in order (the vertices, then the triangles; `first` / `count` tile them; exactly their keys), end; every
//     message's JSON <= maxChars; the pieces' base64 decode back to the arrays, byte for byte.
//  3. LIGHTER: the mesh form of a 175 x 225 board at 0.2 mm carries fewer triangles than the add-in's grid mesh and fewer characters than the grid form.
//  4. THE SENDER: an add-in with the mesh form gets begin / pieces / end (no grid message); an add-in WITHOUT it answers the begin `Unknown action` (the bridge's
//     returnData): that part goes in the grid form at once, and every later part too (the begin is not tried again).
//  5. THE BRIDGE: unknownActionReply true only for the add-in's `Unknown action` refusal of that action; the bridge ignores that refusal of a mesh action (no error
//     shown), as it does the grid form's.
import assert from 'node:assert';
import { buildRelief } from '#core/relief-model.js';
import { partMesh } from '#core/adaptive-mesh.js';
const fromBase64 = (s) => new Uint8Array(Buffer.from(s, 'base64'));
import { fusionPartGrid, machinedMeshFields, machinedMeshMessages, machinedPartFields, machinedPartMessages, createFusionPartSync, MACHINED_PIECE_MAX_CHARS } from '../apps/shaper/src/fusion-part.js';
import { FUSION_ACTIONS, unknownActionReply, createFusionBridge } from '../apps/shaper/src/fusion-bridge.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };

const FRAME = { units: 'mm', yAxis: 'up', originMm: [10, 20, 19], uAxis: [1, 0, 0], vAxis: [0, 1, 0], normal: [0, 0, 1], topHeightMm: 19 };
const T = 19;
const line = (pts, closed = false) => ({ points: pts.map(([x, y]) => ({ x, y })), closed });
const item = (key, opId, cutType, depth, shape, tp) => ({ key, opId, member: `${opId}|${key}`, ord: 0, cutType, cutDepth: depth, shape, footprints: [{ kind: 'band', cutType, fillRule: 'nonzero', rings: [], center: null, toolPaths: [tp] }] });
const END = { cutterShape: 'endmill', toolDia: 6.35 }, BALL = { cutterShape: 'ballnose', toolDia: 6.35 };
const small = [item('s1', 'op-1', 'online', 2, END, line([[5, 5], [35, 5]])), item('s2', 'op-2', 'online', 3, BALL, line([[5, 15], [35, 22]])), item('s3', 'op-3', 'pocket', 4, END, line([[8, 24], [20, 24], [20, 28], [8, 28]], true))];
const smallStock = { thickness: T, width: 40, height: 30 }, smallBounds = { minX: 0, maxX: 40, minY: 0, maxY: 30 };
const relS = buildRelief({ stock: smallStock, items: small, bounds: smallBounds });
const gS = fusionPartGrid(relS, small, 0.5);

// ── 1. the fields ──
const M = partMesh(gS), F = machinedMeshFields(gS, { frame: FRAME, topOffsetMm: 2 });
eq(Object.keys(F.header).sort(), ['frame', 'stockThicknessMm', 'triangleCount', 'vertexCount', 'visible'], 'the header\'s keys');
eq([F.header.vertexCount, F.header.triangleCount], [M.positions.length / 3, M.indices.length / 3], 'its counts = partMesh\'s');
eq(F.header.frame.originMm, [10, 20, 21], 'the frame moved 2 mm up its normal (the board\'s top above the part\'s)');
eq(F.header.frame.topHeightMm, 21, 'topHeightMm too');
eq(F.header.stockThicknessMm, T, 'stockThicknessMm = the board\'s thickness');
let flipOk = true, nOk = true;
for (let v = 0; v < F.header.vertexCount; v++) {
  if (F.positions[3 * v] !== M.positions[3 * v] || F.positions[3 * v + 1] !== -M.positions[3 * v + 1] || F.positions[3 * v + 2] !== M.positions[3 * v + 2]) flipOk = false;
  for (let a = 0; a < 3; a++) { const want = (a === 1 ? -1 : 1) * M.normals[3 * v + a] * 127; if (Math.abs(F.normals[3 * v + a] - want) > 0.5 + 1e-9) nOk = false; }
}
ok(flipOk, 'positions: x, -y, z (the add-in\'s Y up)');
ok(nOk && F.normals instanceof Int8Array, 'normals: Int8, the unit normal x 127, y flipped');
const vol = (P, I) => { let s = 0; for (let t = 0; t < I.length; t += 3) { const a = 3 * I[t], b = 3 * I[t + 1], c = 3 * I[t + 2]; s += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6; } return s; };
const v0 = vol(M.positions, M.indices), v1 = vol(F.positions, F.indices);
ok(v0 > 0 && Math.abs(v1 - v0) < 1e-6 * v0, `the mirror keeps it wound outward: the same positive volume (${v0.toFixed(1)} / ${v1.toFixed(1)} mm3)`);

// ── 2. the messages ──
const MAX = 20000, msgs = machinedMeshMessages(F, { id: 'p-7', maxChars: MAX });
eq(msgs[0].action, FUSION_ACTIONS.SHOW_MACHINED_MESH_BEGIN, 'begin first');
eq(Object.keys(msgs[0].payload).sort(), ['frame', 'id', 'pieces', 'stockThicknessMm', 'triangleCount', 'vertexCount', 'visible'], 'the begin\'s keys');
eq(msgs.at(-1), { action: FUSION_ACTIONS.SHOW_MACHINED_MESH_END, payload: { id: 'p-7' } }, 'end last, with the id');
const pieces = msgs.slice(1, -1);
eq(msgs[0].payload.pieces, pieces.length, `pieces = ${pieces.length}`);
ok(pieces.length > 3, 'a small limit: several pieces');
let nextV = 0, nextT = 0, sawT = false, keysOk = true, orderOk = true;
const pos = new Uint8Array(F.positions.byteLength), nor = new Uint8Array(F.normals.byteLength), idx = new Uint8Array(F.indices.byteLength);
pieces.forEach((m, i) => {
  const p = m.payload;
  if (m.action !== FUSION_ACTIONS.SHOW_MACHINED_MESH_PIECE || p.index !== i || p.id !== 'p-7') orderOk = false;
  if (p.kind === 'vertices') {
    if (sawT || p.first !== nextV) orderOk = false;
    if (Object.keys(p).sort().join() !== 'count,first,id,index,kind,normals,positions') keysOk = false;
    pos.set(fromBase64(p.positions), 12 * p.first); nor.set(fromBase64(p.normals), 3 * p.first); nextV += p.count;
  } else {
    sawT = true;
    if (p.kind !== 'triangles' || p.first !== nextT) orderOk = false;
    if (Object.keys(p).sort().join() !== 'count,first,id,index,indices,kind') keysOk = false;
    idx.set(fromBase64(p.indices), 12 * p.first); nextT += p.count;
  }
});
ok(orderOk, 'the pieces in order: index 0, 1, ...; the vertices first, then the triangles, each `first` right after the last');
ok(keysOk, 'each piece has exactly its kind\'s keys');
eq([nextV, nextT], [F.header.vertexCount, F.header.triangleCount], 'they tile every vertex and every triangle');
ok(msgs.every((m) => JSON.stringify({ ...m.payload, action: m.action }).length <= MAX), `every message's JSON <= ${MAX} characters`);
ok(Buffer.from(pos).equals(Buffer.from(F.positions.buffer)) && Buffer.from(nor).equals(Buffer.from(F.normals.buffer)) && Buffer.from(idx).equals(Buffer.from(F.indices.buffer)), 'the pieces decode back to the arrays, byte for byte');

// ── 3. lighter ──
const ITEMS = [item('edge', 'op-a', 'online', 3, END, line([[0, 0], [175, 0], [175, 225], [0, 225]], true)), item('diag', 'op-b', 'online', 4, BALL, line([[30, 40], [150, 190]])),
  item('pocket', 'op-c', 'pocket', 6, END, line([[40, 120], [90, 120], [90, 170], [40, 170]], true))];
const relB = buildRelief({ stock: { thickness: T, width: 175, height: 225 }, items: ITEMS, bounds: { minX: 0, maxX: 175, minY: 0, maxY: 225 } });
const gB = fusionPartGrid(relB, ITEMS, 0.2);
const FB = machinedMeshFields(gB, { frame: FRAME }), mB = machinedMeshMessages(FB, { id: 'b' }), gridMsgs = machinedPartMessages(machinedPartFields(gB, { frame: FRAME }), { id: 'b' });
const chars = (ms) => ms.reduce((s, m) => s + JSON.stringify({ ...m.payload, action: m.action }).length, 0);
const gridTris = 2 * (gB.nx - 1) * (gB.ny - 1);
ok(FB.header.triangleCount < gridTris / 4, `the mesh: ${FB.header.triangleCount} triangles vs the grid's ${gridTris} on top alone (876 x 1126)`);
ok(chars(mB) < chars(gridMsgs), `the mesh form: ${chars(mB)} characters in ${mB.length} messages vs the grid form's ${chars(gridMsgs)} in ${gridMsgs.length}`);
ok(mB.every((m) => JSON.stringify({ ...m.payload, action: m.action }).length <= MACHINED_PIECE_MAX_CHARS), 'each <= MACHINED_PIECE_MAX_CHARS');

// ── 4. the sender ──
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
const timers = { performance: { now: () => 0 }, setTimeout: (fn) => { setImmediate(fn); return 1; }, clearTimeout: () => {} };
const run = async (withMesh) => {
  const sent = [];
  const bridge = { canSend: () => true, send: (action, payload) => {
    sent.push(action);
    const unknown = !withMesh && action.startsWith('show_machined_mesh');
    return { ok: true, promise: Promise.resolve(JSON.stringify(unknown ? { action: 'error', message: `Unknown action: '${action}'`, receivedAction: action } : { ok: true })) };
  } };
  let sig = 1;
  const sync = createFusionPartSync({ bridge, ready: async () => {}, inputs: () => ({ stock: smallStock, bounds: smallBounds, items: small, board: { thickness: T }, frame: FRAME, detail: 0.5 }), sig: () => `s${sig}`, timers, debounceMs: 0 });
  sync.setOn(true); await settle();
  const first = sent.splice(0);
  sig = 2; sync.changed(); await settle();
  return { first, second: sent.splice(0), log: sync.inspect().sent };
};
{
  const r = await run(true);
  ok(r.first[0] === 'show_machined_mesh_begin' && r.first.at(-1) === 'show_machined_mesh_end' && r.first.slice(1, -1).every((a) => a === 'show_machined_mesh_piece'), `an add-in with the mesh form: begin, ${r.first.length - 2} piece(s), end`);
  ok(!r.first.some((a) => a.startsWith('show_machined_part')), 'no grid message');
  eq(r.log.map((l) => l.form), ['mesh', 'mesh'], 'both parts sent as meshes');
  ok(r.log[0].triangles > 0, `the log names the triangles (${r.log[0].triangles})`);
}
{
  const r = await run(false);
  eq(r.first, ['show_machined_mesh_begin', 'show_machined_part'], 'an add-in WITHOUT the mesh form: the begin answered `Unknown action`, then the grid form at once');
  eq(r.second, ['show_machined_part'], 'the next part: the grid form only (the mesh is not tried again)');
  eq(r.log.map((l) => l.form), ['grid', 'grid'], 'both parts sent as grids');
}

// ── 5. the bridge ──
const err = (action, message) => JSON.stringify({ action: 'error', message, receivedAction: action });
ok(unknownActionReply(err('show_machined_mesh_begin', "Unknown action: 'show_machined_mesh_begin'"), 'show_machined_mesh_begin'), 'the add-in\'s Unknown action refusal: yes');
ok(!unknownActionReply(JSON.stringify({ ok: true }), 'show_machined_mesh_begin'), 'an accepted message: no');
ok(!unknownActionReply(undefined, 'show_machined_mesh_begin') && !unknownActionReply('{}', 'show_machined_mesh_begin'), 'no reply: no');
ok(!unknownActionReply(err('show_machined_mesh_begin', 'show_machined_mesh_begin vertexCount must be ...'), 'show_machined_mesh_begin'), 'another refusal: no');
ok(!unknownActionReply(err('show_machined_part', "Unknown action: 'show_machined_part'"), 'show_machined_mesh_begin'), 'another action\'s: no');
const errors = [];
const fakeWindow = { adsk: { fusionSendData: () => '{}' } };
const br = createFusionBridge({ globalTarget: fakeWindow, onError: (m) => errors.push(m) });
br.handle('error', err('show_machined_mesh_begin', "Unknown action: 'show_machined_mesh_begin'"));
eq(errors, [], 'the bridge ignores an add-in\'s Unknown action for the mesh form (no error shown)');
br.handle('error', err('show_machined_mesh_piece', 'show_machined_mesh_piece index must be 3, got 5'));
eq(errors.length, 1, 'any other refusal is said');

console.log(`fusion-part-mesh-1094-node: ok (${checks} checks; the 175 x 225 board at 0.2 mm: ${FB.header.triangleCount} triangles, ${mB.length} messages, ${chars(mB)} characters vs the grid form's ${chars(gridMsgs)})`);
