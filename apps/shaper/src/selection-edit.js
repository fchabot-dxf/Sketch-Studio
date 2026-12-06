// apps/shaper/src/selection-edit.js — TASK 795: what the selection list (selection-list.js) does to the design: build an entry for a selection just imported
// (fusion-import.js importFusionSelection), take a selection's geometry + cut-plan records out again (✕, Clear all, and an update in place of the same
// selectionId), and keep the user's Prepare settings of a region that is still there after an update. The history step, the list change and the page's
// refresh are the callers' (one undo step each).
import { removeGeometry } from '#core/delete-manager.js';
import { getCutRecord, fileShape, settleOrder } from './cut-plan.js'; // TASK S1: a shape's record (its operation's, or its imported depth / region data), the one writer
import { renameGeometry } from './operations-store.js';
import { getSelections, setSelections, localSelectionId, makeClearToken } from './selection-list.js';
import { dropStlSource } from './stl-source.js'; // TASK 841: one STL source per relief part

/** Canonical JSON (sorted object keys, undefined properties omitted): one comparator for SA-15 region & payload identity. */
export function canonicalJson(val) {
  if (Array.isArray(val)) return '[' + val.map((v) => (v === undefined ? 'null' : canonicalJson(v))).join(',') + ']';
  if (val && typeof val === 'object') {
    const keys = Object.keys(val).filter((k) => val[k] !== undefined).sort();
    return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalJson(val[k])).join(',') + '}';
  }
  return JSON.stringify(val);
}

/** TASK 795d: the identity a selection entry KEEPS of a value: a fixed-size digest of its canonical JSON (two 32-bit multiply-xor hashes + the length),
 *  equal exactly when the canonical JSON is equal (a collision needs two different texts of the same length to share 64 hash bits). The entry once kept
 *  the canonical JSON itself: an STL relief's entry was 11.8 MB (sigs 5.9 MB + payloadSig 4.9 MB), JSON-cloned by every getSelections() (the document
 *  buffer's poll, every undo snapshot): main-thread long tasks while operation paths generate. */
function identityOf(val) {
  return digestText(canonicalJson(val));
}
/** TASK 1136: that digest of a TEXT (identityOf's, split out): a relief's levels' hash in a document (shaper-doc.js `levelsHash`). */
export function digestText(text) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0') + ':' + text.length.toString(36);
}

/** TASK 1124: what a region is identified by: its body, or, when it says its SOURCE's identity (`sourceSig`: an STL relief, #core/stl-slice.js: the mesh, orientation,
 *  unit, scale, Z position and slicer it is a function of), that alone: equal sources give equal regions, so equal identities, as the body's did; the relief's levels (4 MB
 *  of JSON at 0.05 mm) are never hashed (each slice hashed them several times: the page froze on a Size change). */
const identified = (reg) => (reg && typeof reg.sourceSig === 'string' && reg.sourceSig ? { sourceSig: reg.sourceSig } : reg);
/** A region's (or chain's) canonical identity (TASK 795c / SA-16): everything except `id`, `label`, and `sources` (kept as identityOf, TASK 795d); TASK 1124: identified. */
export function regionSig(reg) {
  if (!reg || typeof reg !== 'object') return '';
  const { id, label, sources, ...rest } = reg;
  return identityOf(identified(rest));
}

/** Canonical identity of a selection_data payload (excluding `action`, kept as identityOf): used to make byte-identical re-sends a no-op. TASK 1124: its regions
 *  identified (a relief by its source). */
export function payloadSig(data) {
  if (!data || typeof data !== 'object') return '';
  const { action, ...rest } = data;
  return identityOf(Array.isArray(rest.regions) ? { ...rest, regions: rest.regions.map(identified) } : rest);
}

/** The row's words: summary.text, else "<source.name> · N regions" (an old add-in sends no summary); an STL is its file name. */
export function selectionText(data, sourceName, regionCount) {
  const t = data && data.summary && typeof data.summary.text === 'string' ? data.summary.text.trim() : '';
  if (t) return t;
  if (data && data.source && data.source.kind === 'stl') return sourceName;
  return `${sourceName} · ${regionCount} ${regionCount === 1 ? 'region' : 'regions'}`;
}

/** The records (and what Fusion said of them) of a selection about to be updated, by region signature, taken BEFORE its geometry goes: for keepSettings. */
export function priorRecords(entry) {
  const out = new Map();
  if (!entry) return out;
  for (const key of entry.cutKeys) {
    const rec = getCutRecord(key), sig = entry.sigs[key];
    if (rec && sig && !out.has(sig)) out.set(sig, { rec: { ...rec }, base: entry.base[key] || {} });
  }
  return out;
}

/** Build the entry of a selection just imported: its shapes, its plan keys (cutInfo: key -> the payload's region / chain), what Fusion said of each. */
/** TASK 1086: `board` = the board a FUSION selection's stock declares beyond its thickness (fusion-import.js boardFromStock: { outline, topOffsetMm }, {} for none),
 *  null for an STL (no selection board): kept on the
 *  entry with its thicknessMm (the selection's DATA the selection board reads: cut-plan.js selectionBoard). */
export function buildEntry({ id: given = null, data, sourceName, regionCount, sketch, shapes, cutKeys, cutInfo, thicknessMm, board = null }) {
  const id = typeof data.selectionId === 'string' && data.selectionId ? data.selectionId : given || localSelectionId(); // TASK 841: `given` = the id the import adds it as (Insert STL)
  const base = {}, sigs = {}, frames = {};
  for (const key of cutKeys) {
    const rec = getCutRecord(key);
    base[key] = { cutType: rec.cutType, cutDepth: rec.cutDepth };
    sigs[key] = regionSig(cutInfo.get(key));
    const reg = cutInfo.get(key);
    if (reg && reg.frame && typeof reg.frame === 'object' && !Array.isArray(reg.frame)) frames[key] = reg.frame; // TASK 891 (add-in SA-36): the frame its body was read in
  }
  const items = data && data.summary && Array.isArray(data.summary.items) ? data.summary.items : [];
  const pSig = data ? payloadSig(data) : '';
  const cSig = data ? payloadSig({ ...data, assign: undefined }) : '';
  return {
    id, fusion: typeof data.selectionId === 'string' && data.selectionId.length > 0, kind: (data.source && data.source.kind) || '',
    text: selectionText(data, sourceName, regionCount), name: sourceName, sketchId: sketch.id,
    shapeIds: shapes.map((s) => s.id), cutKeys: [...cutKeys], base, sigs, thicknessMm, regionCount,
    ...(items.length ? { items } : {}),
    ...(pSig ? { payloadSig: pSig } : {}),
    ...(cSig ? { contentSig: cSig } : {}),
    ...(data && data.frame && typeof data.frame === 'object' && !Array.isArray(data.frame) ? { frame: data.frame } : {}),
    ...(Object.keys(frames).length ? { frames } : {}),
    ...(board ? { board } : {}),
  };
}

/** Remove ONLY a selection's sketch, shapes, and combined profiles (without touching operations-store, used when same-id update already remapped ops). */
export function dropPriorSketchOnly(st, entry) {
  if (!st || !entry) return;
  const profileIds = new Set();
  for (const key of entry.cutKeys) if (key.startsWith('profile:')) profileIds.add(key.slice('profile:'.length));
  if (Array.isArray(st.profiles) && profileIds.size) {
    for (let i = st.profiles.length - 1; i >= 0; i--) if (profileIds.has(st.profiles[i].id)) st.profiles.splice(i, 1);
  }
  removeGeometry(st, entry.shapeIds, []);
  if (st.selectedShapes && typeof st.selectedShapes.delete === 'function') for (const id of entry.shapeIds) st.selectedShapes.delete(id);
  const sketches = Array.isArray(st.sketches) ? st.sketches : [];
  const at = sketches.findIndex((s) => s.id === entry.sketchId);
  if (at >= 0 && sketches.length > 1) {
    sketches.splice(at, 1);
    if (st.activeSketchId === entry.sketchId) st.activeSketchId = (sketches.find((s) => s.locked !== true) || sketches[0]).id;
  }
}

/** An update of the same selectionId: a region that is still there (the same signature) keeps its record, the user's settings. What Fusion changed since the last
 *  send (the cut type, the depth: compared with `base`) follows Fusion; one the user changed stays; the wall's slope always comes from the new payload. */
export function keepSettings(entry, prior, state = null) {
  for (const key of entry.cutKeys) {
    const old = prior.get(entry.sigs[key]);
    if (!old) continue;
    prior.delete(entry.sigs[key]); // two identical regions keep one record each
    const fresh = getCutRecord(key), now = entry.base[key];
    const merged = { ...old.rec };
    for (const f of ['cutType', 'cutDepth']) if (old.rec[f] === old.base[f] || old.base[f] === undefined) merged[f] = fresh[f];
    if (fresh.slope) merged.slope = fresh.slope; else delete merged.slope;
    fileShape(key, merged, state); // TASK S1: the shape moves into the operation of its kept settings
    entry.base[key] = now;
  }
}

/** Take a selection's geometry and cut-plan records out of the design (NO history, NO list change): its plan keys, its combined profiles, its shapes (and the
 *  points, constraints and dimensions only they used: delete-manager.js removeGeometry, THE rule), and the sketch it made. */
export function dropSelectionGeometry(st, entry) {
  const profileIds = new Set();
  renameGeometry(new Map(), new Set(entry.cutKeys)); // TASK S1: its shapes leave every operation, their region data goes
  settleOrder(st); // the list's default order (listOrder 'default') without them
  for (const key of entry.cutKeys) if (key.startsWith('profile:')) profileIds.add(key.slice('profile:'.length));
  if (Array.isArray(st.profiles) && profileIds.size) {
    for (let i = st.profiles.length - 1; i >= 0; i--) if (profileIds.has(st.profiles[i].id)) st.profiles.splice(i, 1);
  }
  removeGeometry(st, entry.shapeIds, []);
  if (st.selectedShapes && typeof st.selectedShapes.delete === 'function') for (const id of entry.shapeIds) st.selectedShapes.delete(id);
  const sketches = Array.isArray(st.sketches) ? st.sketches : [];
  const at = sketches.findIndex((s) => s.id === entry.sketchId);
  if (at >= 0 && sketches.length > 1) {
    sketches.splice(at, 1);
    if (st.activeSketchId === entry.sketchId) st.activeSketchId = (sketches.find((s) => s.locked !== true) || sketches[0]).id;
  }
}

/**
 * Remove ONE selection (✕): its geometry and cut-plan records go, in ONE undo step (Undo gives them back, with the list). The list change tells the add-in
 * (fusion-bridge.js: clear_selection) and the rows. -> { ok, message }
 */
export function removeSelection(controller, id, { prepare = null, onDone = null } = {}) {
  const st = controller && controller.state;
  const entry = getSelections().find((e) => e.id === id);
  if (!st || !entry) return { ok: false, message: 'No such selection' };
  if (typeof st.saveState === 'function') st.saveState('remove selection', { host: true });
  dropSelectionGeometry(st, entry);
  if (entry.kind === 'stl') dropStlSource(entry.id); // an STL's row is its source: the STL card goes with it (TASK 841: that part's only)
  setSelections(getSelections().filter((e) => e.id !== id));
  if (prepare && typeof prepare.afterRestore === 'function') prepare.afterRestore();
  if (typeof onDone === 'function') onDone();
  return { ok: true, message: `Removed ${entry.text}` };
}

/** Remove EVERY selection (Clear all): one undo step. The user's own drawing, if any, stays. */
export function clearSelections(controller, { prepare = null, onDone = null } = {}) {
  const st = controller && controller.state;
  const all = getSelections();
  if (!st || !all.length) return { ok: false, message: 'Nothing to clear' };
  const sa15Ids = all.filter((e) => e.fusion && Array.isArray(e.items) && e.items.length > 0).map((e) => e.id);
  const nextToken = sa15Ids.length ? makeClearToken({ restoreIds: sa15Ids, clearPayload: { selectionId: 'all' } }) : undefined;
  if (typeof st.saveState === 'function') st.saveState('clear selections', { host: true });
  for (const entry of all) {
    dropSelectionGeometry(st, entry);
    if (entry.kind === 'stl') dropStlSource(entry.id);
  }
  setSelections([], { all: true, ...(nextToken ? { clearToken: nextToken } : {}) });
  if (prepare && typeof prepare.afterRestore === 'function') prepare.afterRestore();
  if (typeof onDone === 'function') onDone();
  return { ok: true, message: `Cleared ${all.length} selections` };
}

/** TASK 877: the count text of a selection notice, ONE builder for every "Added / Updated / Replaced with <name>: ..." line: singular or plural, a zero count left out, none at all = "nothing to cut". An open chain is a "path" (the Paths view and the cut panel's own word). */
export const selectionCountText = (regionCount, chainCount) => {
  const parts = [];
  if (regionCount > 0) parts.push(`${regionCount} ${regionCount === 1 ? 'region' : 'regions'}`);
  if (chainCount > 0) parts.push(`${chainCount} ${chainCount === 1 ? 'path' : 'paths'}`);
  return parts.length ? parts.join(', ') : 'nothing to cut';
};
