// apps/shaper/src/fusion-import.js — TASK 664: import Fusion `selection_data` payloads (SELECTION-BRIDGE.md §3.2 & §4 SS-3)
// into #core sketch geometry + Shaper Prepare cut plan + stock thickness in ONE undo step. Reuses #core/dxf-import's
// `buildShapesFromPrimitives` for joint merging, Y-up -> Y-down negation, real arcs (`arcShape`), and construction tagging.

import { addSketch, activateSketch } from '#core/sketch-model.js';
import { landImportedGeometry } from '#core/shapes.js'; // TASK 1036: THE import landing (joints, shapes, each arc's structural equal)
import { deserializeDocument } from '#core/document.js';
import { emptyDocument } from '#ui/project-store-core.js'; // TASK 881: the store's engine (not the page's Drive-routed store)
import { buildShapesFromPrimitives } from '#core/dxf-import.js';
import { findLoops, findOpenChains } from '#core/loop-finder.js';
import { loopPolygon } from '#core/loop-geometry.js';
import { makeProfile, directlyContainedLoops } from '#core/profile-model.js';
import { newShapeId } from '#core/shape-id.js';
import { fitToDrawing } from '#ui/input-handlers/pan-zoom.js';
import { keyOf, fileShape, setRegionSource, setRegionFrame } from './cut-plan.js'; // TASK S1: the one writer; the imported cut type / depth of a region
import { storeOps, regionKeys, applyStore, memberOf, opById, renameGeometry, regionOf, setRegion, setOpGeometry, takeSeq, deleteOp } from './operations-store.js'; // TASK S1: the operations + regions store
import { CUT_TYPES, STOCK_TYPE_ID, defaultCutRecord } from './shaper.js';
import { getStock, setStock, resolveStock, tallerNote } from './stock.js'; // TASK 898: the taller note (TASK 1086: against the selection's board)
import { ringWalk, walkPolygon, readLevels } from '#core/stepped-cut.js'; // TASK 792: readLevels (a part's material sections, the payload's `levels`)
import { setStlSource } from './stl-source.js'; // TASK 790: the replaced design's STL source goes with it (an STL import sets its own after)
import { DEFAULT_STOCK } from '#core/relief-model.js'; // TASK 794: the stock thickness of a design that starts over, when the payload has none
import { getSelections, setSelections, makeClearToken } from './selection-list.js'; // TASK 795: the selection list
import { buildEntry, dropPriorSketchOnly, regionSig, payloadSig, selectionCountText } from './selection-edit.js';
import { frameOf, placePoint, placeLevels, IDENTITY } from './relief-frame.js'; // TASK 841: a part with levels keeps its own frame (its levels follow it); an inserted STL is placed

const upsert = (list, entry) => (list.some((e) => e.id === entry.id) ? list.map((e) => (e.id === entry.id ? entry : e)) : [...list, entry]);

const UNIT_SCALE_MM = { mm: 1, cm: 10, in: 25.4, inch: 25.4, inches: 25.4 };
const edgesKey = (ids) => [...new Set((ids || []).filter(Boolean))].sort().join('|');
const samePt = (a, b, tol) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= tol;
const sourcesOf = (item) => {
  if (!item || !Array.isArray(item.sources)) return [];
  const out = [], seen = new Set();
  for (const t of item.sources) {
    if (typeof t === 'string' && t && !seen.has(t)) { seen.add(t); out.push(t); }
  }
  return out;
};

/** Map Fusion `cutType` ('outside' | 'inside' | 'pocket' | 'online' | 'guide') from declared CUT_TYPES. */
export function mapFusionCutType(raw, warnings = null) {
  if (raw == null || raw === '') return null;
  const norm = String(raw).trim().toLowerCase();
  const match = CUT_TYPES.find((t) => t.id !== STOCK_TYPE_ID && (t.cutType === norm || t.id === norm));
  if (match) return match.id;
  if (warnings) warnings.push(`Unknown cutType "${raw}" left unset`);
  return null;
}

function segmentToPrimitive(seg, forceConstruction = false, warnings = null) {
  if (!seg || typeof seg !== 'object') return null;
  const con = Boolean(forceConstruction || seg.construction);
  const type = String(seg.type || '').toLowerCase();
  if (type === 'line') {
    const x1 = Number(seg.x1), y1 = Number(seg.y1), x2 = Number(seg.x2), y2 = Number(seg.y2);
    if (![x1, y1, x2, y2].every(Number.isFinite)) return null;
    if (Math.hypot(x2 - x1, y2 - y1) <= 1e-9) return null;
    return { k: 'line', a: [x1, y1], b: [x2, y2], con };
  }
  if (type === 'circle') {
    const cx = Number(seg.cx), cy = Number(seg.cy), r = Number(seg.r);
    if (![cx, cy, r].every(Number.isFinite) || !(r > 0)) return null;
    return { k: 'circle', c: [cx, cy], r, con };
  }
  if (type === 'arc') {
    const cx = Number(seg.cx), cy = Number(seg.cy), r = Number(seg.r);
    const x1 = Number(seg.x1), y1 = Number(seg.y1), x2 = Number(seg.x2), y2 = Number(seg.y2);
    if (![cx, cy, r, x1, y1, x2, y2].every(Number.isFinite) || !(r > 0)) return null;
    return { k: 'arc', c: [cx, cy], r, s: [x1, y1], e: [x2, y2], ccw: Boolean(seg.ccw), con };
  }
  if (warnings && type) warnings.push(`Unsupported segment type "${seg.type}" skipped`);
  return null;
}

function primitivesMatch(p, q, tol) {
  if (p.k !== q.k) return false;
  if (p.k === 'circle') return samePt(p.c, q.c, tol) && Math.abs(p.r - q.r) <= tol;
  if (p.k === 'line') {
    return (samePt(p.a, q.a, tol) && samePt(p.b, q.b, tol)) || (samePt(p.a, q.b, tol) && samePt(p.b, q.a, tol));
  }
  if (p.k === 'arc') {
    if (!samePt(p.c, q.c, tol) || Math.abs(p.r - q.r) > tol) return false;
    return (samePt(p.s, q.s, tol) && samePt(p.e, q.e, tol) && p.ccw === q.ccw)
      || (samePt(p.s, q.e, tol) && samePt(p.e, q.s, tol) && p.ccw !== q.ccw);
  }
  return false;
}

function dedupTolerance(rawLists) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const ext = (x, y) => { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); };
  for (const prims of rawLists) {
    for (const q of prims) {
      if (q.k === 'line') { ext(q.a[0], q.a[1]); ext(q.b[0], q.b[1]); }
      else if (q.k === 'circle') { ext(q.c[0] - q.r, q.c[1] - q.r); ext(q.c[0] + q.r, q.c[1] + q.r); }
      else if (q.k === 'arc') { ext(q.s[0], q.s[1]); ext(q.e[0], q.e[1]); ext(q.c[0] - q.r, q.c[1] - q.r); ext(q.c[0] + q.r, q.c[1] + q.r); }
    }
  }
  if (!Number.isFinite(minX)) return 1e-5;
  const diag = Math.hypot(maxX - minX, maxY - minY);
  return Math.max(diag * 1e-6, 1e-5);
}

function buildCutRecord(item, warnings, slope = null, levels = null) {
  const rec = defaultCutRecord();
  rec.cutType = mapFusionCutType(item && item.cutType, warnings);
  const depth = item && item.depthMm != null ? Number(item.depthMm) : null;
  rec.cutDepth = depth != null && Number.isFinite(depth) && depth > 0 ? depth : 'unset';
  if (slope) rec.slope = slope; // TASK 714: the wall's rings ride with the record (saved, undone, restored with it); the type stays the plain one
  if (levels) rec.levels = levels; // TASK 792: a part's material sections (the payload's optional `levels`, #core/stepped-cut.js readLevels), the same way
  return rec;
}

/** TASK 1078 / TASK 1086 (owner 2026-11-30: "I dont want any automatic op added", "yes even fusion"): the record the import FILES for a region or a path
 *  (cut-plan.js fileShape): its MODEL with NO cut type, so it is in NO operation. fileShape writes the model to its region (regions[key]: a sculpted part's levels, a
 *  sloped wall's rings: what an operation the user adds on it reads, cut-plan.js recordOf / freshRecord); the payload's cut type and depth stay on the region's `source`
 *  (setRegionSource, before it: a Depth 'model' follows it). Every region and path, a Fusion 2.5D one too (1078 did the relief parts only). */
const filedRecord = (rec) => ({ ...rec, cutType: null });
/** TASK 1089 (advisor ruling 1): a region's SOURCE (regions[key].source, cut-plan.js setRegionSource): the payload's cut type and depth, + `through` when the add-in
 *  says an Outside / Inside region reaches the part's bottom (SELECTION-BRIDGE 3.2 `through: true`): cut as an Outside / Inside it goes through the BOARD
 *  (cut-plan.js placedDepth). */
const sourceOf = (reg, rec) => ({ cutType: rec.cutType ?? null, cutDepth: rec.cutDepth ?? 'unset', ...(reg && reg.through === true && (rec.cutType === 'exterior' || rec.cutType === 'interior') ? { through: true } : {}) });

const SLOPE_KINDS = { pocket: 'pocket', inside: 'inside', outside: 'outside' };
/** A payload segment (SA-7 form: { type, x1, y1, ... } in the payload frame) in WORLD coordinates: the SAME transform the region's geometry gets (#core/dxf-import
 *  buildShapesFromPrimitives: x * scale, y * scale negated for a Y-up payload, an arc's direction flipped with it; `ccw` then means the angle increases in world
 *  coordinates, the #core/stepped-cut.js convention). The one transform of a slope ring (slopeFromRegion) and of a stock outline (boardFromStock). */
function worldSegment(q, { scale = 1, yUp = true } = {}) {
  const ys = yUp ? -1 : 1;
  const t = String((q && q.type) || '').toLowerCase(), n = (k) => Number(q[k]) * scale, y = (k) => ys * Number(q[k]) * scale;
  if (t === 'line') return { type: 'line', x1: n('x1'), y1: y('y1'), x2: n('x2'), y2: y('y2') };
  if (t === 'arc') return { type: 'arc', cx: n('cx'), cy: y('cy'), r: n('r'), x1: n('x1'), y1: y('y1'), x2: n('x2'), y2: y('y2'), ccw: yUp ? !q.ccw : Boolean(q.ccw) };
  if (t === 'circle') return { type: 'circle', cx: n('cx'), cy: y('cy'), r: n('r') };
  return { type: t };
}

/**
 * boardFromStock(stock, { scale, yUp }, warnings) — TASK 1086 (the add-in's SA-42 stock: mode 'sketch', a picked sketch profile): the BOARD a Fusion selection
 * declares beyond its thickness (the thickness stays `stock.thicknessMm`, the selection entry's thicknessMm): { outline, topOffsetMm }; {} when the payload's stock
 * declares neither (an older add-in: the selection board is the design's bounds, cut-plan.js selectionBoard). Every selection the import brings as a FUSION
 * selection (the `stock` option null) keeps one (its entry's `board`: it HAS a selection board); an opened / inserted STL none. `outline` = the board's outline from above, a
 * closed ring [[x, y], ...] in WORLD coordinates (`stock.outline[0].segments`, the payload frame like the regions: worldSegment; arcs sampled at #core/stepped-cut
 * RING_CHORD_TOL_MM), absent when there is none or it does not close (a warning says so). `topOffsetMm` = how far the board's top sits above the part's top (mm,
 * >= 0; 0 when absent).
 */
export function boardFromStock(stock, { scale = 1, yUp = true } = {}, warnings = null) {
  if (!stock || typeof stock !== 'object') return {};
  const ring = Array.isArray(stock.outline) ? stock.outline.find((o) => o && Array.isArray(o.segments) && o.segments.length) : null;
  let outline = null;
  if (ring) {
    const walk = ringWalk(ring.segments.map((q) => worldSegment(q, { scale, yUp })));
    if (walk) { const poly = walkPolygon(walk); outline = [...poly.map((p) => [p.x, p.y]), [poly[0].x, poly[0].y]]; }
    else if (warnings) warnings.push('The stock outline does not close into one ring: the board is the design’s bounds');
  }
  const off = stock.topOffsetMm == null ? null : Number(stock.topOffsetMm);
  const topOffsetMm = off != null && Number.isFinite(off) && off >= 0 ? off : null;
  if (!outline && topOffsetMm == null) return {};
  return { ...(outline ? { outline } : {}), topOffsetMm: topOffsetMm ?? 0 };
}

/**
 * slopeFromRegion(reg, { scale, yUp }, warnings) — TASK 714: a region's `slope` (SA-7, SELECTION-BRIDGE.md rule 3a: rings top-down,
 * { zFromTopMm, segments }) -> the cut record's `slope` = { kind, label, rings: [{ z, segments }] } in WORLD coordinates, the SAME transform
 * the region's geometry gets (#core/dxf-import buildShapesFromPrimitives: x * scale, y * scale negated for a Y-up payload, an arc's direction
 * flipped with it; `ccw` then means the angle increases in world coordinates, the #core/stepped-cut.js convention). z stays mm (the field is
 * named in mm, like depthMm). kind = the region's cutType (pocket | inside | outside): the stepped type that may use it. null when the region
 * has no slope (or under 2 rings), or a ring does not close into one walk (a warning says so; the region imports without it).
 */
export function slopeFromRegion(reg, { scale = 1, yUp = true } = {}, warnings = null) {
  const raw = reg && Array.isArray(reg.slope) ? reg.slope : null;
  if (!raw || raw.length < 2) return null;
  const kind = SLOPE_KINDS[String(reg.cutType || '').trim().toLowerCase()];
  const label = (reg.label && String(reg.label)) || null;
  const name = label || 'A region';
  if (!kind) { if (warnings) warnings.push(`${name}: a slope on a region that is not a pocket, inside or outside cut is ignored`); return null; }
  const seg = (q) => worldSegment(q, { scale, yUp });
  const rings = [];
  for (const r of raw) {
    const z = Number(r && r.zFromTopMm);
    const segments = (Array.isArray(r && r.segments) ? r.segments : []).map(seg);
    if (!Number.isFinite(z) || !ringWalk(segments)) {
      if (warnings) warnings.push(`${name}: slope could not be read (no closed ring at ${Number.isFinite(z) ? z : '?'} mm); imported without its slope`);
      return null;
    }
    rings.push({ z, segments });
  }
  return { kind, label, rings };
}

function matchLoopByGeometry(primIndices, primShapes, loops, candidateLoopIds) {
  const sids = [];
  for (const idx of primIndices) for (const sh of (primShapes[idx] || [])) if (!sh.isConstruction) sids.push(sh.id);
  const k = edgesKey(sids);
  if (!k) return null;
  for (const l of loops) {
    if (candidateLoopIds && !candidateLoopIds.has(l.id)) continue;
    if (edgesKey(l.edges) === k) return l;
  }
  return null;
}

function sameLoopIdSet(a, b) {
  if (a.length !== b.length) return false;
  const setA = new Set(a.map((l) => l.id));
  return b.every((l) => setA.has(l.id));
}

/** TASK 774 (owner turn 2356): the name the design (and so every export file: export-payload.js exportFileName) takes from a Fusion selection: the
 *  Fusion DOCUMENT's name (the add-in's selection_data `source.documentName`, Fusion's Document.name, e.g. "06-countersink v3"), without the
 *  " v<n>" version Fusion appends to it ("06-countersink"); the selection's own name (`source.name`, "Body1") when the payload carries no document
 *  name; "selection" when it carries neither. */
export function selectionDesignName(source) {
  const doc = source && typeof source.documentName === 'string' ? source.documentName.trim().replace(/\s+v\d+$/, '') : '';
  if (doc) return doc;
  return (source && source.name && String(source.name).trim()) || 'selection';
}

/**
 * Import one Fusion `selection_data` payload into the Shaper document in ONE undo step.
 * TASK 712 (owner ruling "Replace"): the selection REPLACES the palette's design: the whole previous document (every sketch, shape,
 * joint, constraint, profile, and every cut-plan record, so the cut settings set on it) goes, as when an empty document is opened
 * (`deserializeDocument(emptyDocument())`), and the selection lands alone in a new named active sketch. Undo gives the previous design
 * back with its cut plan (the snapshot is taken before the reset); redo the new one. To combine things the user selects them together
 * in the add-in's dialog: one payload. A payload with nothing importable changes nothing.
 * Deduplicates shared curves across outer regions and hole loops, files every region / path with its model and NO operation (TASK 1078 / 1086: filedRecord; each
 * region's imported type / depth as its source, the hint a Depth 'model' follows) and `stock.thickness`, fits the view, and
 * refreshes Prepare. Called by the Fusion palette (main.js, Fusion mode) and, TASK 790, by Open STL (stl-import.js: #core/stl-slice.js makes the same
 * payload from an STL); the normal Import SVG / DXF is #ui/sketch-import.js.
 * TASK 841 (Insert STL, stl-import.js): `addAs` = the selection id to ADD the payload as (a new id: a new part; an id already in the list: that part replaced in
 * place, BUG-720: its operations kept), as a payload's own selectionId does, but never sent to the add-in (fusion: false); `place` = the placement (relief-frame.js, a rotation + move) the
 * payload's geometry and levels land at (default: where the payload says); `stock` = 'keep' (the stock thickness is not touched) | 'part' (the declared record's becomes the payload's) | null (a Fusion selection,
 * TASK 1086: no Stock operation: the design's board is its Stock's, else the selection's own: cut-plan.js selectionBoard);
 * `fit: false` = the view is left as it is. Every region with levels keeps its part's own FRAME (relief-frame.js: its levels follow its outline when it moves).
 */
export function importFusionSelection(payload, { controller, prepare = null, onImport = null, addAs = null, place = null, stock = null, fit = true, clearGroup = null } = {}) {
  let data = payload;
  if (typeof data === 'string') {
    try { data = JSON.parse(data); } catch (e) { return { ok: false, message: `Invalid selection_data JSON: ${e.message}` }; }
  }
  if (!data || typeof data !== 'object') return { ok: false, message: 'Invalid selection_data payload' };

  const st = controller && controller.state;
  if (!st || !st.joints || !Array.isArray(st.shapes)) {
    return { ok: false, message: 'Cannot import selection: sketch state is not ready' };
  }

  const regions = Array.isArray(data.regions) ? data.regions : [];
  const chains = Array.isArray(data.chains) ? data.chains : [];
  const sourceName = (data.source && data.source.name && String(data.source.name).trim()) || 'selection';
  const warnings = Array.isArray(data.warnings) ? data.warnings.filter(Boolean).map(String) : [];

  const selectionId = typeof data.selectionId === 'string' && data.selectionId ? data.selectionId : typeof addAs === 'string' && addAs ? addAs : null; // TASK 841: addAs
  const prior = selectionId ? getSelections().find((e) => e.id === selectionId) || null : null;
  const isSameIdUpdate = Boolean(data.selectionId && prior);
  const pSig = payloadSig(data);

  // TASK 795c: a byte-identical (canonically equal) payload on the same selectionId is a strict no-op
  // (leaves plan, operations, stock, SVG export, and redoStack untouched), unless carrying SA-16 `assign`.
  if (isSameIdUpdate && prior.payloadSig && pSig === prior.payloadSig && !data.assign) {
    return {
      ok: true,
      unchanged: true,
      sketch: (st.sketches || []).find((s) => s.id === prior.sketchId) || null,
      imported: 0,
      joints: [],
      shapes: [],
      regionCount: regions.length,
      chainCount: chains.length,
      cutKeys: [...prior.cutKeys],
      warnings,
      name: selectionDesignName(data.source),
      selectionId: prior.id,
      replaced: false,
      message: `Updated ${sourceName}: ${selectionCountText(regions.length, chains.length)}`,
    };
  }

  // TASK S2 (advisor turn 2722): an import is a deliberate action of its own (no edit session): an operation OPEN in Prepare is confirmed first (OK, its own undo step),
  // so an import never lands inside an uncommitted session and a Cancel never undoes part of it
  if (prepare && typeof prepare.ok === 'function') prepare.ok();

  const yUp = !(data.coordSystem && String(data.coordSystem.yAxis).toLowerCase() === 'down');
  const scale = UNIT_SCALE_MM[String(data.units || 'mm').toLowerCase()] || 1;

  const rawLists = [];
  const collectSegs = (segs, forceCon = false) => {
    const out = [];
    for (const s of (Array.isArray(segs) ? segs : [])) {
      const q = segmentToPrimitive(s, forceCon, warnings);
      if (q) out.push(q);
    }
    rawLists.push(out);
    return out;
  };

  const regionRaw = regions.map((reg) => ({
    reg,
    outer: collectSegs(reg && reg.outer && reg.outer.segments, Boolean(reg && reg.construction)),
    holes: (Array.isArray(reg && reg.holes) ? reg.holes : []).map((h) =>
      collectSegs(h && h.segments, Boolean((reg && reg.construction) || (h && h.construction))),
    ),
  }));
  const chainRaw = chains.map((chain) => ({
    chain,
    segs: collectSegs(chain && chain.segments, Boolean(chain && chain.construction)),
  }));

  const tol = dedupTolerance(rawLists);
  const levelsMemo = new Map(); // TASK 792: one read per levels list (an STL's outlines share one), a warning when it does not read
  const at = place || IDENTITY; // TASK 841: where the payload's part lands (its levels with it)
  const levelsOf = (reg) => {
    if (!reg || !Array.isArray(reg.levels)) return null;
    if (!levelsMemo.has(reg.levels)) {
      const l = readLevels(reg.levels, { scale, yUp });
      if (!l) warnings.push(`${reg.label || 'A region'}: its levels could not be read; imported without them`);
      levelsMemo.set(reg.levels, l && place ? placeLevels(l, place) : l);
    }
    return levelsMemo.get(reg.levels);
  };
  const uniquePrims = [];
  const intern = (list) => list.map((q) => {
    for (let i = 0; i < uniquePrims.length; i++) {
      if (primitivesMatch(uniquePrims[i], q, tol)) {
        if (!q.con) uniquePrims[i].con = false; // cuttable curve wins if also referenced as non-construction
        return i;
      }
    }
    uniquePrims.push(q);
    return uniquePrims.length - 1;
  });

  const regionRefs = regionRaw.map((r) => ({
    reg: r.reg,
    outerIndices: intern(r.outer),
    holeIndicesList: r.holes.map((h) => intern(h)),
  }));
  const chainRefs = chainRaw.map((c) => ({
    chain: c.chain,
    indices: intern(c.segs),
  }));

  const counts = selectionCountText(regions.length, chains.length);
  const cSig = payloadSig({ ...data, assign: undefined });
  let clearTok;
  if (isSameIdUpdate && clearGroup) {
    clearTok = makeClearToken({ restoreIds: [selectionId], clearPayload: { selectionId, group: clearGroup } });
  } else if (isSameIdUpdate && data.assign && cSig !== (prior.contentSig || '')) {
    const persistentTokens = Array.isArray(data.assign.persistentTokens)
      ? data.assign.persistentTokens
      : [...new Set([...regions, ...chains].flatMap(sourcesOf))];
    clearTok = makeClearToken({
      restoreIds: [selectionId],
      redoPayloads: [{ action: 'restore_selection', payload: { selectionId, tokens: persistentTokens } }],
    });
  }
  if (uniquePrims.length === 0) {
    // TASK 795c: if an existing selection receives an empty same-id update (e.g. last row removed), clear its regions
    // from operations (keeping emptied ops, EMPTY) and remove the empty selection entry without echoing clear_selection.
    if (isSameIdUpdate) {
      if (typeof st.saveState === 'function') st.saveState('update ' + sourceName, { host: true });
      renameGeometry(new Map(), new Set(prior.cutKeys), { keepEmpty: true });
      dropPriorSketchOnly(st, prior);
      setSelections(getSelections().filter((e) => e.id !== selectionId), {
        sync: false,
        ...(clearTok ? { clearToken: clearTok } : {}),
      });
      if (prepare && typeof prepare.afterRestore === 'function') prepare.afterRestore();
      if (typeof onImport === 'function') onImport({ sketch: null, shapes: [], joints: [], payload: data, warnings });
      return {
        ok: true,
        sketch: null,
        imported: 0,
        joints: [],
        shapes: [],
        regionCount: 0,
        chainCount: 0,
        cutKeys: [],
        warnings,
        name: selectionDesignName(data.source),
        selectionId,
        replaced: false,
        message: `Updated ${sourceName}: ${selectionCountText(0, 0)}`,
      };
    }
    return {
      ok: true,
      sketch: null,
      imported: 0,
      joints: [],
      shapes: [],
      regionCount: regions.length,
      chainCount: chains.length,
      cutKeys: [],
      warnings,
      message: `Added ${sourceName}: ${counts}`, // nothing importable: the design is unchanged (wording as before TASK 712)
    };
  }

  // ONE undo step capturing pre-import sketch geometry + host cut plan snapshot.
  if (typeof st.saveState === 'function') st.saveState('import ' + sourceName, { host: true });

  // TASK 795: a payload WITH a selectionId (the add-in's Add selection) is ADDED to the design (its entry in selection-list.js); the same id again updates that
  // selection in place; a payload without one (Open STL, an old add-in) REPLACES the design as before. (TASK 898: the stock no longer reads whether the design
  // starts over: a Fusion selection's board is its Stock operation's, below.)
  const planEmpty = !storeOps().length && !regionKeys().length;
  // TASK 712: the selection replaces the design (see the doc comment): the empty document, and no cut-plan record.
  const replaced = !selectionId && (st.shapes.length > 0 || !planEmpty);
  if (!selectionId) {
    deserializeDocument(emptyDocument(), st);
    applyStore(null); // TASK S1: no operation, no region
    setStlSource(null); // TASK 790: so is the STL it came from (an STL import, stl-import.js, sets the new one once this returns)
  }
  // TASK 841: an STL RE-SLICE (addAs an id already in the list: stl-import.js) replaces the part in place using the prior STL slot. BUG-720 (task 1078, advisor
  // ruling): it KEEPS the part's operations: its old shapes stay in them until the re-sliced part is filed, then every operation that held one holds the new part
  // (one rename, below: its settings, tick and place kept); its old region data goes.
  const resliced = prior && !isSameIdUpdate ? prior : null;
  if (resliced) dropPriorSketchOnly(st, prior);

  const sketch = addSketch(st, sourceName);
  activateSketch(st, sketch.id);

  const built = buildShapesFromPrimitives(uniquePrims, {
    genJ: () => (typeof st.genJ === 'function' ? st.genJ() : 'j' + st.joints.size),
    idPrefix: newShapeId('fusion'),
    scale,
    yUp,
  });

  const localOf = new Map(built.joints.map((j) => [j.id, [j.x, j.y]])); // TASK 841: each new joint in the part's own frame (the payload's coordinates)
  // TASK 1036 (BUG-373, N-5): the placed joints and the shapes land through THE shared import landing (#core/shapes.js, the SVG / DXF import's too), which gives each arc
  // its structural equal (BUG-046); the state's joints.set / shapes.push stamp them into the active sketch (#core/sketch-state.js)
  const placed = built.joints.map((j) => { const [x, y] = place ? placePoint(place, j.x, j.y) : [j.x, j.y]; return { id: j.id, x, y }; });
  landImportedGeometry(st, placed, built.shapes);

  const allLoops = findLoops(st);
  const newShapeIdSet = new Set(built.shapes.map((s) => s.id));
  const candidateLoops = allLoops.filter((l) => (l.edges || []).some((eid) => newShapeIdSet.has(eid)));
  const candidateLoopIds = new Set(candidateLoops.map((l) => l.id));

  const shapeById = new Map(st.shapes.map((s) => [s.id, s]));
  const loopPolys = Object.fromEntries(allLoops.map((l) => [l.id, loopPolygon(l, st, shapeById)]));

  const matchedRegions = regionRefs.map((r) => ({
    reg: r.reg,
    outerLoop: matchLoopByGeometry(r.outerIndices, built.primShapes, candidateLoops, candidateLoopIds),
    holeLoops: r.holeIndicesList
      .map((hi) => matchLoopByGeometry(hi, built.primShapes, candidateLoops, candidateLoopIds))
      .filter(Boolean),
  }));

  // If Fusion emitted a hole loop as its own standalone region (like a circle disk inside a rectangle in sketch mode),
  // keep the outer region as a derived `loop:<id>` rather than locking the hole inside `makeProfile`, so BOTH stay selectable in Prepare.
  const standaloneOuterIds = new Set(matchedRegions.map((m) => m.outerLoop && m.outerLoop.id).filter(Boolean));
  const cutKeys = [], cutInfo = new Map(), builtRegions = new Map(); // TASK 795: cutInfo: plan key -> raw region / chain

  const priorOpIds = data.assign ? new Set(storeOps().map((o) => o.id)) : null;
  for (const m of matchedRegions) {
    if (!m.outerLoop) {
      if (m.reg && m.reg.label) warnings.push(`Could not match closed loop for "${m.reg.label}"`);
      continue;
    }
    let key;
    const allHolesAlsoStandalone = m.holeLoops.length > 0 && m.holeLoops.every((hl) => standaloneOuterIds.has(hl.id));
    const derivedHoles = allHolesAlsoStandalone ? directlyContainedLoops(m.outerLoop, allLoops, loopPolys, st) : null;
    if (m.holeLoops.length > 0 && !(allHolesAlsoStandalone && sameLoopIdSet(m.holeLoops, derivedHoles))) {
      const prof = makeProfile(st, m.outerLoop, m.holeLoops, (m.reg && m.reg.label) || undefined);
      key = keyOf('profile', prof.id);
    } else {
      key = keyOf('loop', m.outerLoop.id);
    }
    const rec = buildCutRecord(m.reg, warnings, slopeFromRegion(m.reg, { scale, yUp }, warnings), levelsOf(m.reg));
    const sources = sourcesOf(m.reg);
    const regData = {
      source: sourceOf(m.reg, rec), // TASK 1089: + `through`
      ...(sources.length ? { sources } : {}),
      ...(rec.slope ? { slope: rec.slope } : {}),
      ...(rec.levels ? { levels: rec.levels } : {}),
      ...(rec.levels ? { frame: frameOf(st, m.outerLoop.edges, localOf, at) } : {}),
      ...(rec.levels && Number.isFinite(Number(m.reg.zMm)) && Number(m.reg.zMm) !== 0 ? { zMm: Number(m.reg.zMm) } : {}), // TASK 1121: an STL part's Z position (cut-plan.js placedPart places its levels there)
    };
    if (!isSameIdUpdate) {
      setRegionSource(key, regData.source); // TASK S1: what the import said (a Depth of 'model' follows it; TASK 1089: a through region says so)
      fileShape(key, filedRecord(rec), st); // TASK 1078 / 1086: its model on its region, no operation
      if (rec.levels) setRegionFrame(key, regData.frame); // TASK 841: the part's own frame: its levels follow its outline
      if (sources.length) setRegion(key, { ...(regionOf(key) || {}), sources });
      if (regData.zMm !== undefined) setRegion(key, { ...(regionOf(key) || {}), zMm: regData.zMm }); // TASK 1121
    } else {
      builtRegions.set(key, regData);
    }
    cutKeys.push(key); cutInfo.set(key, m.reg);
  }

  // Open non-construction chains become `chain:<id>` targets; construction segments stay `isConstruction: true` only
  // (#core/loop-finder.js excludes `isConstruction` from loops and chains, so they are never cuttable paths).
  const openChains = findOpenChains(st, allLoops);
  const newChains = openChains.filter((c) => (c.shapes || []).some((s) => newShapeIdSet.has(s.id)));
  for (const cr of chainRefs) {
    const sids = [];
    let hasSolid = false;
    for (const idx of cr.indices) {
      for (const sh of (built.primShapes[idx] || [])) {
        if (!sh.isConstruction) { hasSolid = true; sids.push(sh.id); }
      }
    }
    if (!hasSolid) continue;
    const sidSet = new Set(sids);
    const matchedChain = newChains.find((c) => (c.shapes || []).some((s) => sidSet.has(s.id)));
    if (!matchedChain) continue;
    const key = keyOf('chain', matchedChain.id);
    if (!cutKeys.includes(key) && !memberOf(key)) {
      const rec = buildCutRecord(cr.chain, warnings);
      const sources = sourcesOf(cr.chain);
      if (!isSameIdUpdate) {
        setRegionSource(key, rec);
        fileShape(key, filedRecord(rec), st); // TASK 1086: no operation
        if (sources.length) setRegion(key, { ...(regionOf(key) || {}), sources });
      } else {
        builtRegions.set(key, {
          source: { cutType: null, cutDepth: rec.cutDepth ?? 'unset' },
          ...(sources.length ? { sources } : {}),
        });
      }
      cutKeys.push(key); cutInfo.set(key, cr.chain);
    }
  }

  if (resliced) renameGeometry(new Map(resliced.cutKeys.map((k) => [k, cutKeys])), new Set()); // BUG-720: the part's operations hold the re-sliced part

  if (isSameIdUpdate) {
    // TASK 795c (SELECTION-BRIDGE.md 5.5 rule 2): match regions/chains by canonical JSON except `id` and `label`.
    // Same region -> keep ALL operations and settings (rename old key -> new key, keeping empty ops alive).
    // Gone region -> removed from every operation (emptied operations stay listed, EMPTY).
    // New region -> stored in regions only (default settings, in no operation).
    const oldBySig = new Map();
    for (const oldKey of prior.cutKeys) {
      const s = prior.sigs && prior.sigs[oldKey];
      if (!s) continue;
      if (!oldBySig.has(s)) oldBySig.set(s, []);
      oldBySig.get(s).push(oldKey);
    }
    const renameMap = new Map();
    const matchedNew = new Set();
    for (const newKey of cutKeys) {
      const s = regionSig(cutInfo.get(newKey));
      const queue = oldBySig.get(s);
      if (queue && queue.length > 0) {
        renameMap.set(queue.shift(), newKey);
        matchedNew.add(newKey);
      }
    }
    const goneKeys = new Set(prior.cutKeys.filter((k) => !renameMap.has(k)));
    renameGeometry(renameMap, goneKeys, { keepEmpty: true });
    for (const newKey of cutKeys) {
      const regData = builtRegions.get(newKey);
      if (!regData) continue;
      if (matchedNew.has(newKey)) {
        setRegion(newKey, regData);
      } else {
        setRegion(newKey, { ...regData, source: { cutType: null, cutDepth: regData.source ? regData.source.cutDepth : 'unset', ...(regData.source && regData.source.through ? { through: true } : {}) } }); // TASK 1089: the region still reaches the part's bottom
      }
    }
    dropPriorSketchOnly(st, prior);
  }

  // SA-16 / TASK 806: when `assign` targets an operation, replace its geometry refs with every imported shape
  // produced by `assign.tokens` (preserving settings/ticks/order, keeping it EMPTY when 0 match).
  if (data.assign && typeof data.assign === 'object' && typeof data.assign.opKey === 'string') {
    const targetOp = opById(data.assign.opKey);
    if (targetOp) {
      const tokenSet = new Set(Array.isArray(data.assign.tokens) ? data.assign.tokens : []);
      const assignedKeys = cutKeys.filter((k) => sourcesOf(cutInfo.get(k)).some((t) => tokenSet.has(t)));
      const prevByKey = new Map(targetOp.geometry.map((r) => [r.key, r]));
      const assignedSet = new Set(assignedKeys);
      setOpGeometry(targetOp, assignedKeys.map((k) => prevByKey.get(k) || { key: k, seq: takeSeq() }));
      if (!isSameIdUpdate && priorOpIds) {
        for (const op of [...storeOps()]) {
          if (op === targetOp || priorOpIds.has(op.id)) continue;
          const remaining = op.geometry.filter((r) => !assignedSet.has(r.key));
          if (remaining.length !== op.geometry.length) {
            if (remaining.length) setOpGeometry(op, remaining);
            else deleteOp(op);
          }
        }
      }
    }
  }

  // TASK 795: the selection's entry in the list (an update keeps the settings of the regions still there)
  const stockThickness = data.stock && data.stock.thicknessMm != null ? Number(data.stock.thicknessMm) : null;
  const thicknessMm = stockThickness != null && Number.isFinite(stockThickness) && stockThickness > 0 ? stockThickness : null;
  const board = stock === null ? boardFromStock(data.stock, { scale, yUp }, warnings) : null; // TASK 1086 (SA-42): the board the selection declares (its outline, its top offset), its DATA
  const entry = buildEntry({ id: selectionId, data, sourceName, regionCount: regions.length, sketch, shapes: built.shapes, cutKeys, cutInfo, thicknessMm, board });
  setSelections(selectionId ? upsert(getSelections(), entry) : [entry], {
    sync: !selectionId,
    ...(clearTok ? { clearToken: clearTok } : {}),
  });

  // Stock thickness. TASK 841: `stock` 'part' = the declared record becomes this part's (the app's default when the payload has none: TASK 794; Open STL, an opened
  // STL's re-slice), 'keep' = untouched (an inserted STL). TASK 898 (docs/STOCK-MODEL-890.md section 5 row T2): a FUSION SELECTION (null) writes no number: the
  // design's board is its ONE Stock operation's, else (TASK 1086: no automatic Stock operation any more, owner ruling 2026-12-01) the SELECTION BOARD (cut-plan.js
  // selectionBoard: the board the automatic EMPTY Stock gave, its thickness from the parts), so the parts' thickness is re-read at every resolution and a thickness the
  // user typed on a Stock stays; a part added taller than the board is said (tallerNote), never fixed.
  let taller = null;
  if (stock === 'part') setStock({ ...getStock(), thickness: thicknessMm != null ? thicknessMm : DEFAULT_STOCK.thickness });
  else if (stock !== 'keep' && thicknessMm != null) taller = tallerNote(sourceName, thicknessMm, resolveStock(st).board.thickness);

  if (controller.svg && fit) {
    fitToDrawing(controller.svg, Object.create(st, { shapes: { value: selectionId ? st.shapes : built.shapes } })); // an added selection: the view frames the whole design
  }
  if (prepare && typeof prepare.afterRestore === 'function') prepare.afterRestore();
  if (typeof onImport === 'function') onImport({ sketch, shapes: built.shapes, joints: built.joints, payload: data, warnings });

  return {
    ok: true,
    sketch,
    imported: built.shapes.length,
    joints: built.joints,
    shapes: built.shapes,
    regionCount: regions.length,
    chainCount: chains.length,
    cutKeys,
    warnings,
    name: selectionDesignName(data.source), // TASK 767: the design is now this selection: main.js names it so (the export file names follow); TASK 774: the Fusion DOCUMENT's name
    selectionId: entry.id,
    replaced, // TASK 807: the design was replaced (Open STL words its own notice)
    message: `${replaced ? 'Replaced with' : prior ? 'Updated' : 'Added'} ${sourceName}: ${counts}${taller ? ` · ${taller}` : ''}`, // TASK 898: + a part taller than the stock
  };
}
