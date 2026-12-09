// apps/shaper/src/operations-store.js — TASK S1 (docs/OPERATIONS-MODEL.md 1.2-1.6): the OPERATIONS + REGIONS store, the one place Shaper's cut plan lives
// (it replaces the per-geometry CUT_PLAN map). Plain JSON-safe data, module-level (it persists across Prepare re-mounts), saved in the Shaper sidecar (version 3,
// shaper-doc.js) and in the shared undo snapshots:
//   operations: [{ id, type, on, settings, geometry: [{ key, seq, tabsAt? }] }]   array order = the Operations list order (no separate opOrder)
//     id        'op-<n>', stable for life (the preview's data-op, the list rows)
//     on        TASK 798: the Operations list's tick (true for every new / migrated operation; false = left out of the views and the file: setOpsOn)
//     suppressed TASK 1132: true = SUPPRESSED (Fusion's Suppress): as if the operation were not there (never generated, drawn, exported, or read by another operation:
//               cut-plan.js planMembers) but kept with its settings and its place in the list; absent = false: setOpsSuppressed
//     type      a CUT_TYPES id ('contour': TASK S2, a plain operation with its own settings; its memberships are named `contour:<key>` in Prepare)
//     settings  the operation's settings, base mm, today's record field names (no cutType, no region data); cutDepth 'model' = each shape's
//               own imported depth (regions[key].source.cutDepth)
//     geometry  the shapes it cuts (TASK S2: possibly none: an EMPTY operation; a shape may be in several operations): `seq` = the FILE order (one counter per document, nextSeq: a new membership takes the next number, a moved one keeps its
//               own), `tabsAt` (TASK 822) = its dragged TABS: every tab's centre
//               as a perimeter fraction of that shape's outline (the record's tabsAt; #core/hold-part tabLayout `at`), set once one tab of it is dragged;
//               `supportEdits` (TASK 1122) = its Roughing's PER-SUPPORT edits ({ <grid id>: { dx, dy, size, removed, by } }, #core/supports.js), set once one is edited;
//               `pick` (TASK 1163, document version 6) = 'outline' when the LINE was tapped: that loop alone (#core profile-model.js OUTLINE_PICK, cut-plan.js THE PICK
//               RULE); absent = the AREA (the loop with its direct holes: every membership saved before 1163, cut exactly as before)
//   regions: { [geometry key]: { slope?, levels?, source? } }  the data that belongs to a GEOMETRY whatever operations use it (entries replaced, never mutated:
//            undo snapshots share them by reference); source = { cutType, cutDepth } as the import gave them
//   nextSeq: the next file-order number
//   listOrder: 'default' | 'stored' (advisor ruling, task S1 turn 2702): 'default' while the user has never reordered the list: the operations are kept in the
//            default order (operations.js defaultOpOrder, re-sorted after every change: the part-freeing Outside last, after the holes); 'stored' once the
//            user reorders (op-list's drag / arrows: reorderOps), or migrated from a version 2 document with a stored opOrder
// This module holds the data and its primitives only; the rules of WHICH operation a shape goes into are cut-plan.js's (fileShape), the one writer.

const S = { ops: [], regions: {}, nextSeq: 1, listOrder: 'default' };
let version = 0;          // bumped on every change: the lookup index below is rebuilt once per version
let index = null;         // { version, byPlanKey: Map(planKey -> { op, ref }) }
export const CONTOUR_TYPE = 'contour';
export const CONTOUR_PREFIX = 'contour:';

const cloneOp = (op) => ({ id: op.id, type: op.type, on: op.on !== false, ...(op.suppressed ? { suppressed: true } : {}), ...(Array.isArray(op.offChunks) && op.offChunks.length ? { offChunks: [...op.offChunks] } : {}), settings: { ...op.settings }, geometry: op.geometry.map((r) => ({ ...r })) });
const bump = () => { version++; index = null; };
/** TASK 1136: the store's change mark (bumped on every change): part of the Shaper document's revision (shaper-doc.js shaperDocRevision). */
export const storeVersion = () => version;

/** The stored operations, in list order (live objects: read them, change them only through this module). */
export const storeOps = () => S.ops;
/** The region data of a geometry key, or null. */
export const regionOf = (key) => S.regions[key] || null;
/** Every region key. */
export const regionKeys = () => Object.keys(S.regions);

/** The plan key of a membership: the geometry key, or `contour:<key>` for a Contour operation's (the Prepare selection's names, cut-plan.js). */
export const planKeyOf = (op, ref) => (op.type === CONTOUR_TYPE ? CONTOUR_PREFIX + ref.key : ref.key);
/** { op, ref } of a plan key: its FIRST membership in list order, or null (TASK S2: a geometry may be in several operations; membersOf lists them all). */
export function memberOf(planKey) {
  if (!index || index.version !== version) {
    const byPlanKey = new Map();
    for (const op of S.ops) for (const ref of op.geometry) { const k = planKeyOf(op, ref); if (!byPlanKey.has(k)) byPlanKey.set(k, { op, ref }); }
    index = { version, byPlanKey };
  }
  return index.byPlanKey.get(planKey) || null;
}
/** TASK S2: every membership of a GEOMETRY key (whatever the operation's type, a Contour's included), in list order: [{ op, ref }]. */
export function membersOf(key) {
  const out = [];
  for (const op of S.ops) for (const ref of op.geometry) if (ref.key === key) out.push({ op, ref });
  return out;
}
/** TASK S2: the stored operation of an id, or null. */
export const opById = (id) => S.ops.find((op) => op.id === id) || null;
/** Every membership in FILE order (seq): [{ op, ref }]. */
export function membersInFileOrder() {
  const out = [];
  for (const op of S.ops) for (const ref of op.geometry) out.push({ op, ref });
  return out.sort((a, b) => a.ref.seq - b.ref.seq);
}

/** The next file-order number (taken). */
export const takeSeq = () => S.nextSeq++;
/** A new operation id: one more than the highest stored 'op-<n>'. */
function newId() {
  let n = 0;
  for (const op of S.ops) { const m = /^op-(\d+)$/.exec(op.id); if (m) n = Math.max(n, Number(m[1])); }
  return `op-${n + 1}`;
}
/** Insert a NEW operation at list position `at` (its id minted here); returns it. */
export function insertOp(at, { type, settings, geometry = [] }) {
  const op = { id: newId(), type, on: true, settings: { ...settings }, geometry: geometry.map((r) => ({ ...r })) };
  S.ops.splice(Math.max(0, Math.min(at, S.ops.length)), 0, op);
  bump();
  return op;
}
/** Put a membership into an operation (kept in seq order). */
export function addRef(op, ref) {
  op.geometry.push({ ...ref });
  op.geometry.sort((a, b) => a.seq - b.seq);
  bump();
}
/** Take a membership out of its operation. TASK S2: the operation stays, possibly EMPTY (docs/OPERATIONS-MODEL.md 1.6: an operation may have no geometry); the
 *  writer that MOVES a shape (cut-plan.js fileShape: an import's regrouping) removes the operation it emptied itself (deleteOp). */
export function removeRef(op, ref) {
  op.geometry = op.geometry.filter((r) => r !== ref);
  bump();
}
/** TASK S2: delete an operation (the Operations list's bin; its shapes stay in their other operations). */
export function deleteOp(op) {
  S.ops = S.ops.filter((o) => o !== op);
  bump();
}
/** TASK 798: tick / untick operations (the Operations list's checkboxes: `on` false = left out of Prepare's look, the 3D Review, Paths / 2D and the exported file;
 *  cut-plan.js planEntries({ ticked: true }) is the one filter). `ids` = the operation ids; an unknown id is ignored. Saved and undone with the store (captureStore). */
export function setOpsOn(ids, on) {
  const want = new Set(ids);
  for (const op of S.ops) if (want.has(op.id)) op.on = Boolean(on);
  bump();
}
/** TASK 1164: tick / untick depth-group chunks of a split operation (`offChunks` = unticked chunk keys; absent = all ticked). */
export function setOpChunkOn(opId, keys, on) {
  const op = opById(opId);
  if (!op) return;
  const off = new Set(Array.isArray(op.offChunks) ? op.offChunks : []);
  for (const k of keys) { if (on) off.delete(k); else off.add(k); }
  if (off.size) op.offChunks = [...off]; else delete op.offChunks;
  bump();
}
/** TASK 1132: suppress / unsuppress operations (the row menu's Suppress / Unsuppress). */
export function setOpsSuppressed(ids, suppressed) {
  const want = new Set(ids);
  for (const op of S.ops) if (want.has(op.id)) { if (suppressed) op.suppressed = true; else delete op.suppressed; }
  bump();
}
/** Replace an operation's settings. */
export function setOpSettings(op, settings) { op.settings = { ...settings }; bump(); }
/** TASK 1153 (h): an operation's TYPE, as a document is read (shaper-doc.js fixRemovedSettings: a saved Contour on a drawn shape is the plain cut it always was); its id, tick, place and memberships kept. */
export function setOpType(op, type) { op.type = type; bump(); }
/** TASK 1163: give a membership another FILE place (cut-plan.js areaHolesOperation: an area's outline written after the holes it gave their own operation). */
export function setRefSeq(op, ref, seq) {
  ref.seq = seq;
  op.geometry.sort((a, b) => a.seq - b.seq);
  bump();
}
/** Replace an operation's geometry refs array cleanly (bumps store version/index). */
export function setOpGeometry(op, refs) { op.geometry = refs.map((r) => ({ ...r })); bump(); }
/** TASK 822: set / clear (undefined) a membership's dragged tab centres (a NEW array: undo snapshots share the refs' values by reference). */
export function setRefTabsAt(ref, tabsAt) {
  if (tabsAt === undefined) delete ref.tabsAt; else ref.tabsAt = [...tabsAt];
  bump();
}
/** TASK 1122: set / clear (undefined) a membership's per-support edits (a Roughing's supports: #core/supports.js `supportEdits`; a NEW object, as setRefTabsAt). */
export function setRefSupportEdits(ref, edits) {
  if (edits === undefined) delete ref.supportEdits; else ref.supportEdits = JSON.parse(JSON.stringify(edits));
  bump();
}
/** 'default' | 'stored': whether the list is the default order of its operations or the user's (see the header). */
export const listOrder = () => S.listOrder;
/** The USER's reorder (the Operations list's drag / arrows): the list order becomes stored ('stored'); see setOpsOrder. */
export function reorderOps(ids) { S.listOrder = 'stored'; setOpsOrder(ids); }
/** The list order: `ids` first (in that order), the operations not named keep their order after them (listOrder unchanged). */
export function setOpsOrder(ids) {
  const byId = new Map(S.ops.map((op) => [op.id, op]));
  const head = [];
  for (const id of ids) if (byId.has(id) && !head.includes(byId.get(id))) head.push(byId.get(id));
  S.ops = [...head, ...S.ops.filter((op) => !head.includes(op))];
  bump();
}
/** Replace a geometry's region data (null / {} = none). */
export function setRegion(key, region) {
  const clean = region && Object.fromEntries(Object.entries(region).filter(([, v]) => v != null));
  if (clean && Object.keys(clean).length) S.regions[key] = clean; else delete S.regions[key];
  bump();
}

/**
 * renameGeometry(rename, remove) — docs/OPERATIONS-MODEL.md 1.6: rename geometry keys (`rename`: old -> new, or old -> [new...]: TASK 832, a shape split in pieces,
 * each piece a membership of the operation, at the old one's file place) and drop some (`remove`): in every operation's refs, in
 * `regions` and in any setting that holds a key (TASK 810's Roughing boundary shape, `boundaryShape`). The one place keys move. An operation this call empties is
 * removed (as before task S2: a stale shape dropped on load, a selection taken out); one that was already empty stays.
 */
export function renameGeometry(rename, remove = new Set(), { keepEmpty = false } = {}) {
  if (!rename.size && !remove.size) return;
  const to = (k) => [].concat(rename.get(k)); // TASK 832: a key may become SEVERAL (a shape split in pieces): its membership is one per piece
  const emptied = new Set(); // TASK S2: only an operation THIS call empties goes (an operation saved empty stays)
  for (const op of S.ops) {
    const had = op.geometry.length, seen = new Set();
    op.geometry = op.geometry.filter((r) => !remove.has(r.key))
      .flatMap((r) => (rename.has(r.key) ? to(r.key).map((key, i) => (i ? { key, seq: r.seq } : { ...r, key })) : [r])) // the first piece keeps the dragged tabs
      .filter((r) => !seen.has(r.key) && seen.add(r.key)); // TASK 832: two shapes of one operation that became the same shape (merged): one membership
    if (had && !op.geometry.length && !keepEmpty) emptied.add(op);
    if (typeof op.settings.boundaryShape === 'string' && rename.has(op.settings.boundaryShape)) op.settings = { ...op.settings, boundaryShape: to(op.settings.boundaryShape)[0] };
  }
  if (emptied.size) S.ops = S.ops.filter((op) => !emptied.has(op));
  const regions = {};
  for (const [k, v] of Object.entries(S.regions)) {
    if (remove.has(k)) continue;
    for (const nk of (rename.has(k) ? to(k) : [k])) if (!(nk in regions) || nk === k) regions[nk] = v;
  }
  S.regions = regions;
  bump();
}

/** The store as plain data: what the document (v3) and the undo snapshots keep. Regions are shared by reference (never mutated). */
export const captureStore = () => ({ operations: S.ops.map(cloneOp), regions: { ...S.regions }, nextSeq: S.nextSeq, listOrder: S.listOrder });
/** Replace the store from captureStore()'s form (anything missing: empty). */
export function applyStore(d) {
  S.ops = Array.isArray(d && d.operations) ? d.operations.filter((op) => op && typeof op.id === 'string' && typeof op.type === 'string' && Array.isArray(op.geometry))
    .map((op) => cloneOp({ ...op, settings: op.settings || {} })) : [];
  S.regions = d && d.regions && typeof d.regions === 'object' ? { ...d.regions } : {};
  S.listOrder = d && d.listOrder === 'stored' ? 'stored' : 'default';
  const maxSeq = Math.max(0, ...S.ops.flatMap((op) => op.geometry.map((r) => Number(r.seq) || 0)));
  const next = Number(d && d.nextSeq);
  S.nextSeq = Number.isFinite(next) && next > maxSeq ? next : maxSeq + 1;
  bump();
}

// a token per region OBJECT (entries are replaced, never mutated: an equal token = the same slope / levels / source), for a reader's change signature (main.js reviewSig)
const TOKENS = new WeakMap();
let tokenCount = 0;
/** The store as a short change signature: the operations as JSON + a token per region entry (no levels stringified). */
export function storeSignature() {
  const regions = Object.entries(S.regions).map(([k, v]) => { if (!TOKENS.has(v)) TOKENS.set(v, ++tokenCount); return [k, TOKENS.get(v)]; });
  return JSON.stringify([S.ops, regions]);
}
