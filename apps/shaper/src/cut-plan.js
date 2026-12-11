// apps/shaper/src/cut-plan.js — the Shaper Prepare CUT-PLAN store. Per-target cut assignments keyed by
// `${kind}:${id}`:
//   • `loop:<outerLoopId>`  — a derived profile (keeps its outer loop's key so saved plans still load)
//   • `profile:<profileId>` — an explicit combined profile (created via Combine)
//   • `chain:<chainId>`     — an open vector chain (replaces legacy edge:<shapeId>)
// Module-level so it PERSISTS across Prepare re-mounts (Design↔Prepare, re-enter). This is app STATE (not #core).
// Extracted from prepare-view.js (SP1j-4) so it is the SINGLE source of truth read by BOTH Prepare AND shaper-export.

import { defaultCutRecord, effectiveCutRecord, STOCK_TYPE_ID, cutTypeById, cutTypeHasParam, CUT_TYPES, sculptedOnOf, HOLD_PARAMS } from './shaper.js'; // TASK 1163: HOLD_PARAMS (an area's holes row holds no part) // TASK 898: sculptedOnOf (where a sculpted part sits)
import { deriveProfileCuts, makeProfile, ownedLoopIds, resolveProfileForLoop, derivedProfileForLoop, shapeIndexOf, resolveTargetKey, OUTLINE_PICK } from '#core/profile-model.js'; // TASK 1163: what a pick picks
import { steppedTerraces, stepGaps, terraceOptions, deriveCuts, STEP_DEPTH, STEP_RESOLUTION, resolutionLevel, LEVELS, CONTOUR_LEFTOVER, hasLevels, roughingAllowance, roughLayout, boundaryOf, levelsCutAs, supportLayoutFor, placeLevels, placeSlope, stockReliefDefault } from '#core/stepped-cut.js'; // TASK 1122: a Roughing's supports // TASK 810: a Roughing's boundary (TASK 817: the levels facts and the footprints are op-derive.js's)
import { docUnit, lengthText, angleText, areaText as coreAreaText } from '#core/settings-manager.js';
import { findLoops, findOpenChains } from '#core/loop-finder.js';
import { loopPolygon, pointInPolygon, polygonContains, loopSuccessors } from '#core/loop-geometry.js'; // TASK 832: loopSuccessors (followDesign); TASK 1175: polygonContains (a loop inside a held vector, pickRefOf)
import { holdMode, holdDefaults } from '#core/hold-part.js'; // TASK 742: tabs / onion skin on an Outside / Inside cut
import { supportShapeOf } from '#core/supports.js'; // TASK 1122: a Roughing's supports (its Contour follows them)
import { POCKET_CLEARING, clearingPattern, allowanceDefault, morphedBlocker, finishInLoop, autoRasterAngle, pocketRings } from '#core/pocket-clearing.js'; // TASK 745: the programmed pocket; TASK 853: autoRasterAngle
import { CONTOUR_TYPE, memberOf, membersOf, membersInFileOrder, planKeyOf, regionOf, setRegion, storeOps, insertOp, addRef, removeRef, setRefSeq, deleteOp, setOpSettings, setOpsOn, setOpsSuppressed, setRefTabsAt, setRefSupportEdits, takeSeq, renameGeometry, regionKeys, listOrder, setOpsOrder, opById } from './operations-store.js'; // TASK S1: the operations + regions store
import { getSelections } from './selection-list.js'; // TASK 894: the parts' thickness (a Stock's 'model')
import { reliefMeshOf } from './stl-source.js'; // TASK 1138: a relief part's mesh (its Contour is cut from its height map)
import { fileDepthStepMm } from '#core/relief-contour.js'; // TASK 1138: the file's depth step (the finest height of a relief Contour's pass)
import { boardThickness } from './stock.js'; // TASK 898: the board a part sits in (partTopDepth); stock.js imports this module too (functions only, read at call time)
import { opKeyOf, newOpPlace, defaultOrderIds } from './operations.js'; // TASK S1: which operation a shape goes into (the operation key), where a new one goes
import { isTaperedCutter } from '#core/cutter-profile.js'; // TASK 842: a tapered bit's cone goes to the 3D Review with its shape
import { DEFAULT_VBIT_TIP_WIDTH_MM, vbitTipWidth, missingBit, needsBit, loadBits, bitPickFields } from './tool-table.js'; // TASK 852d: V-bit tipWidth; TASK 1111: an operation without a bit (the gate: resolveEntry), the bit a new operation starts with
import { chunkMask } from './split-files.js'; // TASK 1164: filter unticked / tapped depth-group chunks
import { loopsWithPolygons, deriveFootprints } from './op-derive.js'; // TASK 817: THE derivation, shared with the background worker (paths-worker.js)
import { followReliefs } from './relief-frame.js'; // TASK 841: a part's levels follow the part (followDesign)
import { lookup as lookupPaths, pathsContext, pathsSig as pathsSigFn, isOutOfDate, followRenames } from './op-paths.js'; // TASK 817: the GENERATED paths (on OK, in the background)
import { COMMON_STEPS } from '#ui/stage-names.js'; // TASK 1172: the Toolpath stage's word (the stage label, declared once) in the sentences that name the stage
export { loopsWithPolygons };

export const keyOf = (kind, id) => kind + ':' + id;
export const parseKey = (key) => { const i = key.indexOf(':'); return { kind: key.slice(0, i), id: key.slice(i + 1) }; };
/** TASK 1163: the derivation's TARGET of a geometry key: { kind, id } + the PICK of `from` (a membership, or its record: recordOf copies it) when it has one
 *  ({ pick: 'outline' }: the line was tapped, that loop alone, #core profile-model.js OUTLINE_PICK). No pick (every membership saved before 1163) = the area: { kind, id }
 *  exactly as before (the same paths signature, the same file). THE one place a key becomes a target with its pick. */
export const targetOf = (key, from = null) => { const t = parseKey(key); return from && from.pick === OUTLINE_PICK ? { ...t, pick: OUTLINE_PICK } : t; };

// TASK S1 (docs/OPERATIONS-MODEL.md section 2): the plan lives in the OPERATIONS + REGIONS store (operations-store.js); a shape's RECORD (what every derivation
// takes) is rebuilt from its operation and its region: recordOf(op, ref) = { cutType: the operation's type, ...its settings, ...the region's slope / levels,
// tabsAt (TASK 822): the ref's dragged tabs }, cutDepth 'model' -> the shape's imported depth. The per-shape names of today's Prepare (S1 behaves as before) stay:
// a geometry key ('loop:<id>' ...) for its operation, `contour:<key>` for its part's Contour.
const SHAPE_FIELDS = new Set(['cutType', 'slope', 'levels', 'tabsAt', 'supportEdits', 'pick']); // TASK 1122: + its Roughing's per-support edits (the membership's, as its tabs); TASK 1163: + its pick
/** The settings part of a record (everything but the cut type, the region data and the dragged tabs). */
export const settingsPart = (rec) => Object.fromEntries(Object.entries(rec || {}).filter(([k]) => !SHAPE_FIELDS.has(k)));
const sourceDepth = (key) => { const s = (regionOf(key) || {}).source; return s && s.cutDepth != null ? s.cutDepth : undefined; };
// TASK 894 (docs/STOCK-MODEL-890.md 2.3): the PARTS' thickness = the largest thicknessMm of the selection entries (each selection's part: an STL's height, a Fusion
// body's; add-in SA-37: a several-body selection's is its thickest body's), undefined when no part has one (sketch-only parts, a drawn design). Re-read, never copied.
const partsThickness = () => { let t; for (const e of getSelections()) if (Number.isFinite(e.thicknessMm) && e.thicknessMm > 0 && !(t >= e.thicknessMm)) t = e.thicknessMm; return t; };
/** TASK 894: what a Depth of 'model' reads, per operation type (THE one place): a Stock's = the parts' thickness; any other type's = the shape's (`key`) imported
 *  depth placed in the board (placedDepth: TASK 898 / 1089, partTopDepth deeper; a THROUGH Outside / Inside: the board's thickness). undefined = nothing to read
 *  ('model' then reads as 'unset'). TASK 1089 (BUG-840): normalizeDepth stores a typed Depth as 'model' only when it equals THIS (what From model reads). */
const modelDepth = (op, key) => (op.type === STOCK_TYPE_ID ? partsThickness() : placedDepth(op.type, key));
// ── TASK 898 + TASK 1089 (owner 2026-12-01: "Ok"; advisor rulings 1-4): THE BOARD'S TOP IS THE DEPTH ORIGIN. partTopDepth(key) = how far the part's top sits below the
// board's top, THE one place (one rule for the board above the part, whoever declares it):
//  * the selection board DECLARES it (no Stock operation, a Fusion selection whose stock says its top margin: the add-in's SA-42 topOffsetMm, cut-plan.js
//    selectionBoard): that margin;
//  * else the board's operation (a user Stock, or the selection board) set to Sculpted parts sit on: Floor (its default, shaper.js SCULPTED_ON): the board's thickness
//    (stock.js boardThickness) - the part's height (the part's bottom on the board's bottom), when that is > 0;
//  * else 0 (no board operation: an STL opened on the website, a drawn design; Top; a board not thicker; a shape that is no part: no selection, no levels).
// The part's height = its selection's thicknessMm (the STL's height, the Fusion body's), else its levels' deepest (a relief region is its whole part). Its readers, for
// EVERY cut type (a flat one too, TASK 1089 ruling 4): placedDepth (a Depth From model: the design's depth + it; a THROUGH Outside / Inside: the board's thickness,
// ruling 1), placedPart (a relief's levels / a sloped wall's rings placed that much deeper, and the level grid's ORIGIN there: #core stepped-cut depthList, the
// Roughing's facing at it, then the part's own grid; ruling 3, BUG-841) and fusion-toolpaths.js (the Fusion viewport draws every path from its PART's top). A TYPED
// Depth is measured from the board's top (written as typed). The region keeps its levels / rings / depth as imported (the plan, the save, the Prepare height map read
// them so); only what the derivation is handed is placed. 0 everywhere = byte for byte as before. ──
// A part's own height told by a region: a relief's deepest level, or a THROUGH region's depth (the add-in's `through`: an Outline / a through hole reaches the
// body's bottom, SELECTION-BRIDGE 3.2: its depth = the body's height); null otherwise. The part's height of a shape: its selection's thicknessMm, except for a
// selection whose stock DECLARES its board (the add-in's SA-42: its thicknessMm is then the BOARD's): the tallest of its regions' own heights; a selection that
// tells none (several bodies: SA-37, no stock thickness): the shape's own height.
const ownHeight = (key) => {
  const reg = regionOf(key) || {}, src = reg.source || {}, d = Number(src.cutDepth);
  return hasLevels(reg) ? reg.levels[reg.levels.length - 1].z : src.through === true && Number.isFinite(d) && d > 0 ? d : null;
};
const partHeightOf = (key) => {
  const e = getSelections().find((s) => Array.isArray(s.cutKeys) && s.cutKeys.includes(key));
  if (e && e.board && e.board.topOffsetMm != null) { const hs = e.cutKeys.map(ownHeight).filter((h) => h != null); return hs.length ? Math.max(...hs) : null; }
  if (e && Number.isFinite(e.thicknessMm) && e.thicknessMm > 0) return e.thicknessMm;
  return ownHeight(key);
};
function restingTop(key) {
  if (!key) return 0;
  const sop = boardOpNow();
  if (!sop) return 0; // no board operation (the website's default): nowhere to see the choice, so the part's top at the board's top, as before 898 (advisor ruling)
  const declared = sop.board && sop.board.topOffsetMm != null ? Number(sop.board.topOffsetMm) : null; // the selection board's declared margin (an operation has none)
  if (declared != null && Number.isFinite(declared)) return declared > 1e-9 ? declared : 0;
  if (sculptedOnOf(sop.settings) !== 'floor') return 0;
  const h = partHeightOf(key);
  const drop = h != null ? boardThickness() - h : 0;
  return drop > 1e-9 ? drop : 0;
}
// ── TASK 1121 (owner 2026-12-05: "Below zero cuts it yes, above board cuts it too yes, but it also raises its bottom"): an STL part's Z POSITION (its STL source's
// zMm, carried by its region: regions[key].zMm, written by the import from the slice's payload; none = 0) MOVES the part from where the rules above rest it: its
// top `zMm` higher (plus: raised) or lower (minus: sunk). So partTopDepth is SIGNED: below 0 = the part's top above the board's top. THE CLIP, here where every
// derivation is handed a part's levels and its From-model depth (placedPart / placedDepth), reading the board's thickness NOW (a typed Stock thickness, a Stock
// operation's, the declared record's: it can change after the slice, so the slicer cannot clip at it):
//  * raised (the top above the board's top): every section above the board's top is gone; the first section at or below it is the material at the board's top
//    (the levels' own reading rule, #core stepped-cut sectionAt: a depth reads the first section at or below it), so the part's top is cut flat at the surface;
//    its bottom rises with it: the deepest section, and a From-model depth (the floor Roughing cuts round the part), at its height - zMm;
//  * sunk (zMm < 0): every section below the board's BOTTOM is gone, the first section at or below it is put AT the bottom (the material left there: where the
//    part's surface is lower, it is cut through), and a From-model depth is never deeper than the board.
// zMm 0 (every part before 1121): nothing moves, nothing is clipped (a part taller than its board stays as before: said, never cut silently, TASK 841). ──
const zOf = (key) => { const z = Number((regionOf(key) || {}).zMm); return Number.isFinite(z) ? z : 0; };
/** How far a shape's part's TOP sits below the board's top (base mm; TASK 1121: signed, below 0 = above the board's top): the rules above, moved by its Z position. */
export function partTopDepth(key) {
  const top = restingTop(key) - zOf(key);
  return Math.abs(top) > 1e-9 ? top : 0;
}
/** TASK 1121: the deepest a sunk part reaches (the board's bottom, base mm), or null (not sunk: nothing clipped there). */
const partFloor = (key) => (zOf(key) < 0 ? boardThickness() : null);
// TASK 1089 (ruling 1): a THROUGH cut's region (the payload's `through`, an Outside / Inside the add-in says reaches the part's bottom: regions[key].source.through)
// cut as an Outside / Inside goes through the BOARD: its From-model depth = the board's thickness, whatever the part's top.
const THROUGH_TYPES = new Set(['exterior', 'interior']);
const placedDepth = (type, key) => {
  const d = sourceDepth(key);
  if (THROUGH_TYPES.has(type) && ((regionOf(key) || {}).source || {}).through === true) return boardThickness();
  const drop = partTopDepth(key), floor = partFloor(key); // TASK 1121: a raised part's drop is below 0 (its bottom rises); a sunk one's depth stops at the board's bottom
  if ((drop === 0 && floor == null) || d === 'unset' || !Number.isFinite(Number(d))) return d;
  return floor != null ? Math.min(floor, Number(d) + drop) : Number(d) + drop;
};
// a levels list (never mutated) placed `drop` deeper: every section `drop` deeper, and first an EMPTY section at the part's top (z = drop): there is no part above
// it, so a level from the stock's top down to the part's top reads no material (#core stepped-cut sectionAt: the first section at or below the level): the
// Roughing clears its whole work area there (its first levels: the stock above the part), a Contour has no pass there. Memoised per list and drop, so the
// derivation's caches (by the list's identity) keep working.
// TASK 1121: `drop` below 0 (a raised part) = every section that much shallower, those above the board's top gone (the first at or below it kept: the material at
// the board's top); `floor` (a sunk part: the board's bottom) = the sections below it gone, the first at or below it put at it (THE CLIP, see partTopDepth).
// TASK 1154: the placement itself is declared in #core stepped-cut.js (placeLevels / placeSlope: the Stock to leave on the floor lifts the model the same way); a sloped
// wall's rings move only DOWN here (a raised part's slope stays where it was, as before)
const placedLevels = placeLevels;
const placedSlope = (slope, drop) => (drop > 0 ? placeSlope(slope, drop) : slope);
// TASK 1089: what the derivation is handed for a shape `key`: its levels / slope placed (partTopDepth) and `partTop` = that depth: the ORIGIN of a Roughing's /
// Contour's level grid (#core stepped-cut depthList: the facing at it, then every level of the part's own grid that much deeper; BUG-841: no skin over the part's top).
// TASK 1138: `mesh` (a relief Contour's part's mesh, reliefOf) = the part placed for its HEIGHT MAP too: `reliefPlace` = { at (where its levels are: its frame's placement,
// relief-frame.js), drop (the same drop: its top below the board's top, below 0 raised) } and `depthStepMm` (the file's depth step, #core relief-contour fileDepthStepMm: the
// finest height a pass can have); the clip at the board's bottom is the Contour's depth (placedDepth), as for its levels.
function placedPart(key, levels, slope, mesh = null) {
  const drop = partTopDepth(key);
  const relief = mesh ? { reliefMesh: mesh, reliefPlace: { at: ((regionOf(key) || {}).frame || {}).at || null, drop }, depthStepMm: fileDepthStepMm(docUnit()) } : {};
  return { ...(slope ? { slope: placedSlope(slope, drop) } : {}), ...(levels ? { levels: placedLevels(levels, drop, partFloor(key)) } : {}), ...(drop > 0 ? { partTop: drop } : {}), ...relief }; // TASK 1121: + the clip
}
// TASK 1138: the mesh of a relief part (its selection entry's STL / OBJ / 3MF source: stl-source.js reliefMeshOf), or null (a part from no mesh: a Fusion part's levels)
function reliefOf(key) {
  const e = getSelections().find((x) => Array.isArray(x.cutKeys) && x.cutKeys.includes(key));
  return e ? reliefMeshOf(e.id) : reliefMeshOf(null);
}
// a record carrying levels / a slope, placed (placedPart); the record itself when nothing moves (no drop: the same object, as before 1089). TASK 1143: a ROUGHING of a
// relief part whose mesh is known gets the mesh as its Contour does (#core stepped-cut levelsRoughingFor roughs it on the part's height grid)
function placedRec(rec, key) {
  const mesh = rec.levels && (cutTypeById(rec.cutType) || {}).levelsOp === 'roughing' ? reliefOf(key) : null;
  const p = placedPart(key, rec.levels, rec.slope, mesh);
  return p.levels === rec.levels && p.slope === rec.slope && p.partTop === undefined && !mesh ? (rec.levels ? { ...rec, levels: p.levels } : rec) : { ...rec, ...p };
}
/** TASK 894: whether 'model' reads a value for the WHOLE operation: a Stock's, when the parts have a thickness (an EMPTY Stock too); any other's, when every shape has an
 *  imported depth. */
const hasModelDepth = (op) => (op.type === STOCK_TYPE_ID ? partsThickness() !== undefined : op.geometry.length > 0 && op.geometry.every((r) => sourceDepth(r.key) !== undefined));
/** The record of a membership (see above). TASK 894: `ref` null = an operation's own record with no shape (an EMPTY Stock: its thickness is the board's). */
export function recordOf(op, ref = null) {
  const r = { cutType: op.type, ...op.settings };
  if (r.cutDepth === 'model') r.cutDepth = modelDepth(op, ref && ref.key) ?? 'unset';
  if (r.cutterShape === 'vbit' && (r.tipWidth == null || r.tipWidth === '')) r.tipWidth = DEFAULT_VBIT_TIP_WIDTH_MM; // TASK 852d: read-time default for old documents without tipWidth
  if (ref && op.type !== CONTOUR_TYPE) { const reg = regionOf(ref.key); if (reg) { if (reg.slope) r.slope = reg.slope; if (reg.levels) r.levels = reg.levels; } }
  if (ref && Array.isArray(ref.tabsAt)) r.tabsAt = [...ref.tabsAt]; // TASK 822: the shape's dragged tabs (#core/hold-part tabsAtOf)
  if (ref && ref.pick === OUTLINE_PICK) r.pick = OUTLINE_PICK; // TASK 1163: the line was tapped: that loop alone (frameEntry's target, targetOf)
  if (ref && ref.supportEdits && typeof ref.supportEdits === 'object') r.supportEdits = ref.supportEdits; // TASK 1122: its Roughing's per-support edits (never mutated: setRefSupportEdits replaces them)
  return r;
}
/** The record of a plan key (a geometry key: its operation's; `contour:<key>`: its Contour's), or null when it is in no operation. */
export function getPlanRecord(planKey) { const m = memberOf(planKey); return m ? recordOf(m.op, m.ref) : null; }
/** The record Prepare shows / edits for a plan key: its operation's, else a fresh default record carrying the geometry's region data and its imported depth (a shape
 *  in no operation: an imported region without a cut type keeps the depth the import gave it, as its record did before task S1). */
export function getCutRecord(key) {
  return getPlanRecord(key) || freshRecord(key);
}
/** TASK S2: the record a shape in no operation has, and the one a NEW operation starts from (the quick flow, 4.4): a fresh default record carrying the geometry's
 *  region data and its imported depth. */
export function freshRecord(key) {
  const out = defaultCutRecord(), reg = isContourKey(key) ? null : regionOf(key);
  if (reg) { if (reg.source && reg.source.cutDepth != null) out.cutDepth = reg.source.cutDepth; if (reg.slope) out.slope = reg.slope; if (reg.levels) out.levels = reg.levels; }
  return out;
}
// ── TASK 798 (owner turns 2515-2537): the Operations list's TICKS. An operation's `on` (operations-store.js) decides whether it is shown and exported: `ticked: true`
// keeps the ticked operations only (Prepare's look, the 3D Review, the Export step's Paths / 2D and the exported SVG read the plan through it); without it, every
// operation (the Operations list itself, the hole ownership and the page of the file: the WHOLE design's, so every export lines up on the Origin). The STOCK is
// always ticked: it is the board, the guide every export is placed by (the Origin's anchors fall on the same points in every file; a design with no Stock: a partial
// file gets the frame guide instead, #core exportShaperSVG options.frame, advisor turn 2705). THE one filter: isTicked. ──
/** TASK 798: whether an operation is ticked (its `on`; the Stock always is). */
export const isTicked = (op) => !op.suppressed && (op.type === STOCK_TYPE_ID || op.on !== false);
// TASK 1132: THE suppress filter: a suppressed operation is in NO plan read (entries, paths jobs, hole ownership, the frame, the views, the file): as if it were not there
const planMembers = ({ ticked = false } = {}) => membersInFileOrder().filter(({ op }) => !op.suppressed && (!ticked || isTicked(op)));
/** The plan as [planKey, record] in FILE order (every membership, or with `ticked: true` the ticked operations' only; a Contour's record as stored, not resolved). */
export const planRecords = (opts) => planMembers(opts).map(({ op, ref }) => [planKeyOf(op, ref), recordOf(op, ref)]);
/** TASK S2: the memberships as Prepare's look draws them (a shape in two operations is drawn once per operation), in FILE order: [{ id: '<op id>|<geometry key>',
 *  opId, key (the geometry key), planKey, rec }] (`opts` = planRecords'). */
export const planMemberItems = (opts) => planMembers(opts).map(({ op, ref }) => ({ id: `${op.id}|${ref.key}`, opId: op.id, key: ref.key, planKey: planKeyOf(op, ref), rec: recordOf(op, ref) }));
/**
 * planEntries({ ticked }) — THE one reader (docs/OPERATIONS-MODEL.md section 2; it replaces cutPlanEntries): one entry per membership, in FILE order (seq), as the derivation
 * takes it: { key: '<op id>|<geometry key>', opId, planKey, target, rec } (resolveEntry: a Contour cuts its part's target with its part's depth / type / slope /
 * levels). A Contour whose part is in no operation derives nothing (no entry). TASK 798: `ticked: true` = the ticked operations' entries only (see above).
 */
export function planEntries(opts) { return entriesOf(planMembers(opts), resolveEntry); }
function entriesOf(members, resolve) {
  const out = [];
  for (const { op, ref } of members) {
    const planKey = planKeyOf(op, ref);
    const e = resolve(planKey, recordOf(op, ref), op); // TASK 1154: + its operation (a rest-machining one looks behind at those above it)
    if (e) out.push({ key: `${op.id}|${ref.key}`, opId: op.id, planKey, target: e.target, rec: e.rec });
  }
  return out;
}
/** TASK 1111: the plan's FRAME: planEntries() (every membership, ticked or not) WITH the operations without a bit (resolveEntry's gate leaves them out of every
 *  derivation): the whole design's page and hole ownership (#core ownedLoopIds) read it, so a hole whose operation has no bit yet stays its own cut (left out, as an
 *  unticked one: TASK 798), never cut by its plate. */
export const frameEntries = () => entriesOf(planMembers(), frameEntry);

// ── TASK 792: a part's CONTOUR (the finish of its sloped walls: #core/stepped-cut.js, its TASK 792 header) is its OWN operation (type 'contour'); Prepare names its
// membership `contour:<the shape's key>` (e.g. 'contour:loop:loop_a-b'). TASK S2 (owner ruling turn 2713): a plain operation with its OWN settings, linked to no other
// operation: its Depth (typed, or 'model' = each shape's imported depth, as any Depth), its Walls (810) and its Wall side (`wallSide`, a drawn shape: #core
// levelsCutAs); resolveEntry hands the derivation the shape's target, its Depth as `baseDepth` and the shape's `slope` / `levels`. (S1 read them LIVE from the
// part's operation; a document saved before S2 gets explicit values equal to that reading: shaper-doc.js migrateV3.) ──
export const CONTOUR_KIND = 'contour';
export const contourKeyOf = (key) => keyOf(CONTOUR_KIND, key);
export const isContourKey = (key) => typeof key === 'string' && key.startsWith(CONTOUR_KIND + ':');
export const partKeyOf = (key) => (isContourKey(key) ? key.slice(CONTOUR_KIND.length + 1) : key);
/** The part's Contour record (with a cut type), or null. */
export const contourOf = (key) => getPlanRecord(contourKeyOf(key));
/** A plan entry as the derivation takes it: { key, target, rec }. A Contour record gets its shape's target, and its record its own depth as `baseDepth` (TASK S2)
 *  and the shape's `slope` and `levels`. Every other record: its own key's target, its record as stored (TASK 810: a
 *  Roughing whose boundary is the Stock or a picked shape gets that shape's target as `boundaryTarget`: withBoundaryTarget). */
/** TASK 852d: the area-clearing cut types ('pocket', or 'roughing' when it clears as a pocket). */
export function isPocketType(rec) {
  if (!rec || !rec.cutType) return false;
  if (rec.cutType === 'pocket') return true;
  if (rec.cutType === 'roughing') return levelsCutAs({ ...rec, levelsOp: 'roughing' }) === 'pocket';
  return false;
}
/** TASK 852d: tool diameter used to plan / export a cut: a V-bit in a pocket-type cut plans with tipWidth (0.508 mm fallback); all others keep toolDia. */
export function pocketToolDia(rec) {
  if (!rec || rec.cutterShape !== 'vbit' || !isPocketType(rec)) return Number(rec && rec.toolDia) || 0;
  return vbitTipWidth(rec);
}
const withPocketTool = (rec) => (rec && rec.cutterShape === 'vbit' && isPocketType(rec) ? { ...rec, toolDia: vbitTipWidth(rec) } : rec);

/** TASK 1111: THE GATE of an operation WITHOUT A BIT (tool-table.js missingBit): it has no entry, so nothing is derived for it: no paths in Prepare, nothing in the 3D
 *  Review, the export or the Fusion panel, no level / clearing / hold facts. Its memberships stay in the FRAME (frameEntries: the page and the hole ownership, as an
 *  unticked operation's), so a hole of it is never cut by its plate meanwhile. */
export function resolveEntry(key, rec, op = null) { return missingBit(rec) ? null : frameEntry(key, rec, op); }
/** TASK 1111: the entry of a plan key and its record whatever its bit (resolveEntry without its gate): the FRAME's (frameEntries: the page and the hole ownership) and the operation key's. */
export function frameEntry(key, rec, op = null) {
  if (!isContourKey(key)) { // TASK 898: a sculpted part's levels where it sits in the stock (TASK 1089: a sloped wall's rings too, and the level grid's origin)
    const rest = op && rec && rec.restMachining === true && rec.levels && rec.cutType === 'roughing' ? restSourcesOf(key, op) : null; // TASK 1154: a relief Roughing's rest machining
    return { key, target: targetOf(key, rec), rec: withPocketTool(withBoundaryTarget(rec && (rec.levels || rec.slope) ? { ...placedRec(rec, key), ...(rest ? { restFrom: rest } : {}) } : rec)) };
  }
  if (!rec) return null;
  const pk = partKeyOf(key), reg = regionOf(pk) || {};
  const from = reg.levels ? supportSourcesOf(pk) : [];
  const rest = op && rec.restMachining === true && reg.levels ? restSourcesOf(pk, op) : null; // TASK 1154: rest machining looks behind at the operations above it
  return { key, target: parseKey(pk), rec: { ...rec, baseDepth: rec.cutDepth, ...placedPart(pk, reg.levels, reg.slope, reg.levels ? reliefOf(pk) : null), ...(from.length ? { supportsFrom: from } : {}), ...(rest ? { restFrom: rest } : {}) } }; // TASK 898: placed (partTopDepth); TASK 1089: its slope too, and the level grid's origin; TASK 1122: its part's Roughings' supports
}
// ── TASK 1122 (owner 2026-12-05: "column is a tab in roughing"): a part's CONTOUR follows the SUPPORTS of the part's ROUGHING automatically (no setting on the Contour): it is
// handed `supportsFrom` = every Roughing of the part that has supports and a bit (an operation without one derives nothing: TASK 1111), ticked or not (the tick shows / writes an
// operation; the job is still cut with its supports), in the list's order: what its supports are made of (the Roughing's own record, as its derivation takes it: its bit,
// boundary, allowance, support spec and the part's own edits; no levels). #core stepped-cut supportedLevelsFor joins their "By hand" supports to the Contour's material
// (several Roughings: every hand-cut support of them all); the Shaper-cut spots are carved like the rest. The Operations list order is the user's: a Contour put before its
// Roughing still leaves the supports (it follows the Roughing's settings, wherever it is in the list). ──
// what a support source keeps of the Roughing's record: what its supports' layout reads (#core stepped-cut roughingWorkArea: its boundary, bit and allowance; #core supports.js
// supportsOf: its support spec and the part's edits), so a Roughing setting that moves no support (its step, its layout ...) leaves the Contour's paths up to date
const SUPPORT_SOURCE_KEEP = ['boundary', 'boundaryShape', 'boundaryTarget', 'boundaryTool', 'boundaryOffset', 'toolDia', 'stockSides', 'supports', 'columnDia', 'ribWidth', 'supportSpacingX', 'supportSpacingY', 'supportDir', 'supportX', 'supportY', 'supportBy', 'supportEdits'];
function supportSourcesOf(partKey) {
  const out = [];
  for (const { op, ref } of membersOf(partKey)) {
    if (op.suppressed || op.type !== 'roughing' || !supportShapeOf(op.settings)) continue; // TASK 1132: a suppressed Roughing leaves no supports
    const rec = recordOf(op, ref);
    if (missingBit(rec)) continue;
    const eff = withPocketTool(withBoundaryTarget(rec));
    out.push({ ...Object.fromEntries(SUPPORT_SOURCE_KEEP.filter((k) => eff[k] !== undefined).map((k) => [k, eff[k]])), levelsOp: 'roughing' });
  }
  return out;
}
// ── TASK 1154: REST MACHINING ("Only cut what is left", #core stepped-cut REST MACHINING): an operation with it on is handed `restFrom` = the effective records of every
// operation ABOVE it in the Operations list (the store's order) that is not suppressed and cuts its part (a Roughing or a Contour of the same shape), in list order, ticked or
// not (the tick shows / writes an operation; the job still cuts them all), each as the derivation takes it (resolveEntry with its own operation: its own rest sources too);
// so its paths' signature changes whenever anything above it changes. ──
function restSourcesOf(partKey, op) {
  const out = [];
  for (const o of storeOps()) {
    if (o === op || o.id === op.id) break;
    if (o.suppressed || (o.type !== 'roughing' && o.type !== CONTOUR_TYPE)) continue;
    for (const ref of o.geometry) {
      if (ref.key !== partKey) continue;
      const e = resolveEntry(planKeyOf(o, ref), recordOf(o, ref), o);
      if (e) out.push(effectiveCutRecord(e.rec));
    }
  }
  return out;
}
/** TASK 810: a Roughing record whose boundary (#core boundaryOf) is the Stock or a picked Shape, with that shape's target `boundaryTarget` ({ kind, id }: the Stock
 *  of the plan, stockKeyOf; the picked `boundaryShape` key); without one (no Stock, nothing picked) the record as stored: the derivation then refuses with its reason.
 *  Every other record: itself (the same object). */
export function withBoundaryTarget(rec) {
  if (!rec || !(cutTypeById(rec.cutType) || {}).levelsOp || !hasLevels(rec)) return rec;
  const b = boundaryOf(rec);
  const key = b.kind === 'stock' ? stockKeyOf() : b.kind === 'shape' ? b.shape : null;
  return key ? { ...rec, boundaryTarget: parseKey(key) } : rec;
}
/** TASK 810: why a Roughing has nothing to cut (#core levelsRoughingFor's error), in the card note's words (a fact, not a nag). */
export const ROUGHING_REFUSED = {
  'no-stock': 'the design has no Stock: mark a closed shape as Stock, or pick another boundary',
  'no-shape': 'no boundary shape yet: press Pick, then click a closed shape',
  'shape-gone': 'the boundary shape is no longer in the design',
  'no-room': 'the boundary leaves no room for the bit',
  band: 'no level between the Top and the Depth (less the floor allowance)', // the Heights (Roughing and Contour); TASK S2: the Depth (810's Bottom row is gone)
};
/** TASK 810: rename the keys of a STORED v2 plan map (`rename`: old key -> new key) and drop some (`remove`), in place, the map's order kept: the records AND every
 *  reference to a key a record holds (`boundaryShape`). The v2 migration's (shaper-doc.js); the store renames through renameGeometry. */
export function renamePlanKeys(rename, remove, plan) {
  if (!rename.size && !remove.size) return;
  const entries = [...plan];
  plan.clear();
  for (const [key, rec] of entries) {
    if (remove.has(key)) continue;
    if (rec && typeof rec.boundaryShape === 'string' && rename.has(rec.boundaryShape)) rec.boundaryShape = rename.get(rec.boundaryShape);
    plan.set(rename.get(key) || key, rec);
  }
}

// ── TASK S1: THE writer. A shape's record changes (a card edit, a type pick, the bin, an import): the shape MOVES into the operation of the resulting settings
// (docs/OPERATIONS-MODEL.md section 6, S1: the list and the files stay today's):
//  * the same operation key as before (operations.js opKeyOf: tool + type + declared settings): it stays, and the operation takes the record's settings (one
//    settings set per operation: a value that is not part of the key is the operation's, advisor ruling 4, task S1);
//  * else it leaves its operation (removed when empty) and joins the first operation whose shapes have that key (taking its settings), or a NEW operation placed by
//    the default-order rule (operations.js newOpIndex: the 743 rule applied once at creation); it keeps its file place (`seq`) when it had one, else takes the next;
//  * no cut type (the bin, a Stock moved away): it leaves its operation and keeps no place (advisor ruling 2, task S1: assigned again, it goes to the end of the file).
// cutDepth is stored 'model' while every shape of the
// operation has an imported depth equal to it (normalizeDepth). Returns the shape's record now (null when it left every operation). `state` = the solved sketch
// (a new operation's place reads the derived cuts' ranks).
const memberKey = (planKey, rec) => { const e = isContourKey(planKey) ? frameEntry(planKey, rec) : null; return opKeyOf(e ? e.rec : withBoundaryTarget(rec)); }; // TASK 1111: the key whatever the bit (frameEntry)
function normalizeDepth(op) {
  const refs = op.type === STOCK_TYPE_ID ? [null] : op.geometry; // TASK 894: a Stock's 'model' is the parts' thickness, one value for the operation (an EMPTY one too)
  if (!refs.length || op.settings.cutDepth === undefined) return;
  // TASK 1089 (BUG-840): compared with what From model READS (modelDepth: placed in the board), so a typed Depth is the typed value (from the board's top) unless it is
  // exactly what From model gives; with the part's top at the board's top (every design before 898's drop / 1089's margin) the same comparison as before
  const d = op.settings.cutDepth === 'model' ? modelDepth(op, refs[0] && refs[0].key) ?? 'unset' : recordOf(op, refs[0]).cutDepth;
  const model = d !== 'unset' && Number.isFinite(Number(d)) && refs.every((r) => { const s = modelDepth(op, r && r.key); return s !== undefined && s !== 'unset' && Number(s) === Number(d); });
  const next = model ? 'model' : d;
  if (op.settings.cutDepth !== next) setOpSettings(op, { ...op.settings, cutDepth: next });
}
function writeRegionData(key, rec) {
  const reg = regionOf(key) || {};
  if ((rec.slope || undefined) !== reg.slope || (rec.levels || undefined) !== reg.levels) setRegion(key, { ...reg, slope: rec.slope || undefined, levels: rec.levels || undefined });
}
/** TASK S1: the imported cut type / depth of a geometry (regions[key].source: what Fusion / the STL said; a Depth of 'model' follows it). TASK 1089: + `through` (a
 *  through Outside / Inside region: placedDepth), kept only when true. */
export function setRegionSource(key, source) { setRegion(key, { ...(regionOf(key) || {}), source: source ? { cutType: source.cutType ?? null, cutDepth: source.cutDepth ?? 'unset', ...(source.through === true ? { through: true } : {}) } : undefined }); }
/** TASK 841: the part's own frame of a geometry with levels (relief-frame.js: its outline's points in the part's frame + where its levels are placed). */
export function setRegionFrame(key, frame) { setRegion(key, { ...(regionOf(key) || {}), frame: frame || undefined }); }
/** TASK S1 (advisor ruling turn 2702): while the user has never reordered the list (listOrder 'default'), it is re-sorted by the default rule after every change
 *  (operations.js defaultOrderIds), as before S1: the part-freeing Outside after the holes. A stored order ('stored') is left as it is. */
export function settleOrder(state = null) {
  if (listOrder() !== 'default') return;
  const { ids, waits } = defaultOrderIds(state);
  orderWaits = waits; // TASK 817: a Roughing's / Contour's rank waits for its generated cuts: sorted again when they are there (settleWaiting)
  if (ids && ids.join('\n') !== storeOps().map((op) => op.id).join('\n')) setOpsOrder(ids);
}
// TASK 817: the ORDER that waits for generated paths. A Roughing / Contour ranks by the cuts it makes (operations.js levelsRank), and its cuts are generated in the
// background (op-paths.js): the default order is sorted again (settleOrder), and a NEW operation in a user-ordered list ('stored') is placed by the rule once more
// (as newOpIndex places it: the rule applied once, when it is made), when they are there. A placement waits only while nothing else moved in the list (the list
// order at the placement is kept with it): the user's own order always wins.
let orderWaits = false;
const placing = new Map(); // op id -> the list order (ids) when it was placed with its rank not known
const orderNow = () => storeOps().map((op) => op.id).join('\n');
function placeNew(state, draft) {
  const { index, known } = newOpPlace(state, draft);
  const op = insertOp(index, draft);
  if (!known && listOrder() === 'stored') placing.set(op.id, orderNow());
  return op;
}
/** TASK 817: do what waited for generated paths (see above), on the solved sketch `state`. Returns true when the list order changed (the caller refreshes). */
export function settleWaiting(state) {
  const before = orderNow();
  if (orderWaits) settleOrder(state);
  for (const [id, at] of [...placing]) {
    const op = opById(id), now = orderNow();
    if (!op || listOrder() !== 'stored' || now !== at) { placing.delete(id); continue; }
    const { index, known } = newOpPlace(state, { type: op.type, settings: op.settings, geometry: op.geometry }, { without: id });
    if (!known) continue;
    placing.delete(id);
    const ids = storeOps().map((o) => o.id).filter((x) => x !== id);
    ids.splice(index, 0, id);
    if (ids.join('\n') !== now) setOpsOrder(ids);
  }
  return orderNow() !== before;
}
/** TASK 817: whether something waits for generated paths (settleWaiting has work). */
export const orderWaiting = () => orderWaits || placing.size > 0;
// TASK 841: `join: false` = a shape that goes into an operation goes into a NEW one, never into another shape's (an inserted STL relief: its own Roughing)
export function fileShape(planKey, rec, state = null, { join = true } = {}) {
  const out = fileShapeOnly(planKey, rec, state, join);
  settleOrder(state);
  return out;
}
function fileShapeOnly(planKey, rec, state, join) {
  const contour = isContourKey(planKey), key = partKeyOf(planKey);
  if (!contour && rec) writeRegionData(key, rec);
  const cur = memberOf(planKey);
  if (!rec || !rec.cutType) { if (cur) leaveOp(cur.op, cur.ref); return null; }
  const settings = settingsPart(rec);
  const tabsAt = !contour && Array.isArray(rec.tabsAt) ? rec.tabsAt : undefined; // TASK 822: the shape's dragged tabs stay with it
  const pick = !contour && rec.pick === OUTLINE_PICK ? OUTLINE_PICK : undefined; // TASK 1163: and its pick (a moved vector stays a vector)
  const supportEdits = !contour && rec.supportEdits && typeof rec.supportEdits === 'object' ? rec.supportEdits : undefined; // TASK 1122: and its per-support edits
  const newKey = memberKey(planKey, rec);
  let seq;
  if (cur) {
    const others = cur.op.geometry.filter((r) => r !== cur.ref);
    const opKeyNow = others.length ? memberKey(planKeyOf(cur.op, others[0]), recordOf(cur.op, others[0])) : memberKey(planKey, recordOf(cur.op, cur.ref));
    if (cur.op.type === rec.cutType && opKeyNow === newKey) {
      setOpSettings(cur.op, cur.op.settings.cutDepth === 'model' && settings.cutDepth === recordOf(cur.op, cur.ref).cutDepth ? { ...settings, cutDepth: 'model' } : settings);
      setRefTabsAt(cur.ref, tabsAt);
      if (supportEdits !== cur.ref.supportEdits) setRefSupportEdits(cur.ref, supportEdits);
      normalizeDepth(cur.op);
      return getPlanRecord(planKey);
    }
    seq = cur.ref.seq;
    leaveOp(cur.op, cur.ref);
  } else seq = takeSeq();
  const ref = { key, seq, ...(pick ? { pick } : {}), ...(tabsAt !== undefined ? { tabsAt: [...tabsAt] } : {}), ...(supportEdits !== undefined ? { supportEdits } : {}) };
  const target = join && storeOps().find((op) => op.type === rec.cutType && op.geometry.length && !op.geometry.some((r) => r.key === key) && memberKey(planKeyOf(op, op.geometry[0]), recordOf(op, op.geometry[0])) === newKey);
  if (target) { addRef(target, ref); normalizeDepth(target); }
  else { const draft = { type: rec.cutType, settings, geometry: [ref] }; normalizeDepth(placeNew(state, draft)); }
  return getPlanRecord(planKey);
}
// fileShape MOVES a shape: the operation it leaves goes when it is left empty (as before task S2; an EMPTY operation made by the user stays: TASK S2)
function leaveOp(op, ref) { removeRef(op, ref); if (!op.geometry.length) deleteOp(op); }
/** Set one field of a shape's record (Prepare's card edits): fileShape with the resulting record. */
export function setFieldFor(key, field, value, state = null) { return fileShape(key, { ...getCutRecord(key), [field]: value }, state); }

// The Contour defaults: the last step set on any Contour (owner's example: 0.25 mm). App state, like the step depth. TASK 1111: no bit here any more (it was a 1/8 in
// ball nose that is no bit of My bits): a new Contour starts with the last bit picked for a Contour (lastBitFor), else with none.
export const CONTOUR_DEFAULTS = Object.freeze({ stepDepth: LEVELS.contourStepMm, adaptiveHeights: false, leftover: CONTOUR_LEFTOVER.defaultMm }); // Adaptive heights off by default (user toggles on for variable Z-heights)
let lastContourV = { ...CONTOUR_DEFAULTS };
export const lastContour = () => ({ ...lastContourV });
export function rememberContour(field, value) {
  if (field in lastContourV && value != null) lastContourV = { ...lastContourV, [field]: value };
  return lastContour();
}
// ── TASK S2 (docs/OPERATIONS-MODEL.md 4.2-4.4, section 6 S2): the OPERATION-FIRST writers. Prepare edits OPERATIONS: the active operation's settings are every one
// of its shapes' (no per-shape regrouping any more: an edited operation keeps its id, tick and place), shapes are added to / taken out of an operation, a shape in
// several operations has one membership per operation, the quick flow (a type picked for selected shapes) ALWAYS makes a NEW operation, the bin deletes the
// operation. Each writer is one step of the caller's undo (prepare-stage.js cutEdit). While the list keeps the default order (listOrder 'default') it is re-sorted
// after every change (settleOrder, as since S1). fileShape above stays the import's writer (it regroups imported shapes by their settings). ──
const closedOnly = (t) => Boolean(t) && t.targetKind !== 'path'; // a region type (and the Contour: a part's walls) needs a closed shape
/** TASK S2: why the shapes `keys` (geometry keys) cannot be an operation of `type`, or null when they can: THE one rule (the type's declared targetKind); its words are
 *  the one plain line the card shows when such a pick is refused (owner ruling turn 2716: never greyed). An empty list can take any type. */
export function typeRefusal(type, keys) {
  const t = cutTypeById(type);
  if (!t) return 'unknown type';
  const open = keys.filter((k) => parseKey(k).kind === 'chain').length, an = /^[aeiou]/i.test(t.menuLabel) ? 'an' : 'a', needs = `${an} ${t.menuLabel.toLowerCase()} needs a closed shape`;
  if (closedOnly(t) && open) return keys.length === 1 ? `This open line can’t be ${an} ${t.menuLabel}: ${needs}` : `${open === keys.length ? `These ${open} open lines` : `${open} of the ${keys.length} shapes are open lines and`} can’t be ${an} ${t.menuLabel}: ${needs}`; // owner turn 2716's wording
  if (type === STOCK_TYPE_ID && keys.length > 1) return `The Stock is one shape, not ${keys.length}`;
  // TASK 1153 (h): a Contour only on a 3D part (a relief's levels, a Fusion slope): on a drawn shape it is the plain Inside / On line / Outside cut (those buttons)
  if (type === CONTOUR_TYPE) {
    const flat = keys.filter((k) => { const r = regionOf(k) || {}; return !r.slope && !(Array.isArray(r.levels) && r.levels.length); }).length;
    if (flat) return keys.length === 1 ? CONTOUR_FLAT_WORDS : `${flat} of the ${keys.length} shapes ${flat === 1 ? 'is a drawn shape' : 'are drawn shapes'}: ${CONTOUR_FLAT_WORDS.charAt(0).toLowerCase()}${CONTOUR_FLAT_WORDS.slice(1)}`;
  }
  return null;
}
/** TASK 1153 (h): the plain line when a Contour is asked for a drawn shape. */
export const CONTOUR_FLAT_WORDS = 'A Contour finishes a 3D part (a relief or a sloped shape): for a drawn shape use Inside, On line or Outside';
// TASK 1111: THE BIT A NEW OPERATION STARTS WITH: the last bit picked from My bits (the card's Tool menu) for an operation of its KIND (a Roughing, a Contour, or one
// of the 2D types: their levelsOp, else '2d'), while that bit is still in My bits; none (nothing picked yet on this page, or the bit was deleted) = no bit: the new
// operation asks for one. App state, like the step depth above: ONE memory per kind.
const lastBitIdOf = { roughing: null, contour: null, '2d': null };
const bitKindOf = (type) => (cutTypeById(type) || {}).levelsOp || '2d';
export function rememberBit(type, bitId) { if (needsBit(type) && bitId) lastBitIdOf[bitKindOf(type)] = bitId; }
export function lastBitFor(type, bits = loadBits()) {
  const id = needsBit(type) ? lastBitIdOf[bitKindOf(type)] : null;
  return (id && bits.find((b) => b.id === id)) || null;
}
// what a record of `type` starts with, as a type pick set it before task S2: a Roughing takes the last step depth / adaptive choice / resolution used and
// (TASK 1154) its Stock to leave (a relief's: #core stockReliefDefault, sides = floor; a drawn shape's none; the Contour never sets it: owner rule "no setting silently
// changes another"); a Contour the last Contour's step
// (lastContour) and the depth `rec` has (the shape's imported depth). TASK 1111: every type that is cut takes its kind's last bit (lastBitFor), as its pick sets it
// (bitPickFields: a Roughing also its Step depth, TASK 1104), else no bit.
function startRecord(type, rec) {
  const bit = lastBitFor(type), bitFields = bit ? Object.fromEntries(Object.entries(bitPickFields(bit, type, { relief: hasLevels(rec) })).filter(([, v]) => v !== undefined)) : {}; // (a field the bit has not: not set)
  if (type === CONTOUR_TYPE) return { ...defaultCutRecord(), cutDepth: rec.cutDepth ?? 'unset', ...lastContour(), ...bitFields, cutType: type };
  const r = { ...rec, ...bitFields, cutType: type };
  if ((cutTypeById(type) || {}).levelsOp === 'roughing') {
    if (!(Number(r.stepDepth) > 0)) r.stepDepth = lastStepDepth();
    if (typeof r.adaptiveSteps !== 'boolean') r.adaptiveSteps = lastAdaptiveSteps();
    if (!(Number(r.stepDeviation) > 0)) r.stepDeviation = lastStepDeviation();
    const stock = hasLevels(r) ? stockReliefDefault(docUnit()) : 0; // TASK 1154: a relief's Roughing starts with its Stock to leave (sides = floor, by the unit); a drawn shape's with none
    r.stockSides = stock; r.stockFloor = stock;
  }
  return r;
}
/**
 * newOperation(type, keys, state) — TASK S2, the QUICK FLOW (4.4, owner turns 2682-2684): a NEW operation of `type` holding the shapes `keys` (none = an empty one;
 * TASK 1163: a key, or a membership { key, pick } as pickRefOf makes it),
 * its settings from the first shape's fresh record (freshRecord + the remembered defaults, startRecord); Depth "From model" ('model') when every shape has an
 * imported depth (each is cut to its own, as each kept its own before). Its memberships take the next file places; it goes into the list by the default rule
 * (newOpIndex). Returns the operation. The Stock is never made here (setStock: one per document).
 */
export function newOperation(type, keysOrRefs, state = null) {
  const refs = keysOrRefs.map((k) => (typeof k === 'string' ? { key: k } : k)), keys = refs.map((r) => r.key); // TASK 1163
  const rec = startRecord(type, keys.length ? freshRecord(keys[0]) : defaultCutRecord());
  const settings = settingsPart(rec);
  if (cutTypeHasParam(type, 'cutDepth') && keys.length && keys.every((k) => sourceDepth(k) !== undefined)) settings.cutDepth = 'model';
  const draft = { type, settings, geometry: refs.map((r) => ({ key: r.key, ...(r.pick === OUTLINE_PICK ? { pick: OUTLINE_PICK } : {}), seq: takeSeq() })) };
  const op = placeNew(state, draft);
  settleOrder(state);
  return op;
}
/** TASK S2: the STOCK pick keeps the one-Stock move of before (task 472): the Stock operation holds the shape `key` alone (a previous Stock operation goes; the shape's
 *  other operations are untouched). Returns { op, moved } (moved = another shape was the Stock); the Stock as it is when `key` already is it. TASK S3: `key` null = an
 *  EMPTY Stock (the toolbar's Stock with nothing selected: a shape click then puts one in), replacing the Stock (one per document). */
export function setStock(key, state = null) {
  const prev = storeOps().find((op) => op.type === STOCK_TYPE_ID) || null;
  if (key && prev && prev.geometry.length === 1 && prev.geometry[0].key === key) return { op: prev, moved: false };
  const moved = Boolean(prev && prev.geometry.length);
  if (prev) deleteOp(prev);
  const op = placeNew(state, stockDraft(key));
  settleOrder(state);
  return { op, moved };
}
// a NEW Stock operation holding the shape `key` (null: EMPTY), its settings from the shape's fresh record (setStock); TASK 1086: in a design with a Fusion selection,
// its thickness the SELECTION BOARD's (FROM THE PARTS: 'model'): the toolbar's Stock proposes the board the design already has (selectionBoard below)
const stockDraft = (key) => ({ type: STOCK_TYPE_ID, settings: { ...settingsPart({ ...(key ? freshRecord(key) : defaultCutRecord()), cutType: STOCK_TYPE_ID }), ...(hasFusionSelection() ? { cutDepth: SELECTION_BOARD_DEPTH } : {}) }, geometry: key ? [{ key, seq: takeSeq() }] : [] });
/** TASK S2: set an operation's settings (`patch`: field -> value, base mm): they apply to ALL its shapes. A typed depth equal to every shape's imported depth is stored 'model' (as since S1). TASK 822: a tab count set (a number or Auto)
 *  lays the tabs out again: every shape's dragged tabs (`tabsAt`) are dropped. */
export function setOpFields(op, patch, state = null) {
  const rest = { ...patch };
  // TASK S2 (owner turns 2730-2731): a Depth set back to the model (null: a Roughing's / Contour's Bottom emptied or Reset) = 'model' where every shape has an imported
  // depth, else unset (a part's own levels / slope depth)
  if (Object.hasOwn(rest, 'cutDepth') && rest.cutDepth === null) rest.cutDepth = hasModelDepth(op) ? 'model' : 'unset';
  if (Object.keys(rest).length) setOpSettings(op, Object.fromEntries(Object.entries({ ...op.settings, ...rest }).filter(([, v]) => v !== undefined))); // TASK 842: a field set to undefined is removed (a bit's fields the next bit does not have)
  if (Object.hasOwn(rest, 'tabCount')) for (const ref of op.geometry) if (Object.hasOwn(ref, 'tabsAt')) setRefTabsAt(ref, undefined); // TASK 822
  if (Object.hasOwn(rest, 'cutDepth')) normalizeDepth(op);
  settleOrder(state);
  return op;
}
/** TASK 822: the dragged tabs of ONE membership (its tab handles): every tab's centre as a perimeter fraction of its outline (#core/hold-part holdTabDragAt `at`). */
export function setShapeTabsAt(op, key, tabsAt, state = null) {
  const ref = op.geometry.find((r) => r.key === key);
  if (ref) setRefTabsAt(ref, tabsAt);
  settleOrder(state);
}
/** TASK 1122: the per-support edits of ONE membership of a Roughing (its supports on the canvas: moved, removed, by hand / with the Shaper; TASK 1125: no size of its own; #core/supports.js),
 *  undefined = none (Reset). */
export function setShapeSupportEdits(op, key, edits, state = null) {
  const ref = op.geometry.find((r) => r.key === key);
  if (ref) setRefSupportEdits(ref, edits && Object.keys(edits).length ? edits : undefined);
  settleOrder(state);
}
/** TASK S2: put the shape `key` into the operation (a new membership: the next file place); false when it is already in it. */
export function addShapeToOp(op, key, state = null) {
  if (op.geometry.some((r) => r.key === key)) return false;
  addRef(op, { key, seq: takeSeq() });
  settleOrder(state);
  return true;
}
/** TASK S2: take the shape `key` out of the operation (the operation stays, possibly empty; the shape stays in its other operations). */
export function removeShapeFromOp(op, key, state = null) {
  const ref = op.geometry.find((r) => r.key === key);
  if (!ref) return false;
  removeRef(op, ref);
  settleOrder(state);
  return true;
}
// ── TASK 1163 (owner rulings turns 4947-4959: "every Operations row does exactly what its name says to every loop in it"): THE PICK RULE, what a tap on the canvas puts
// into an operation (prepare-view.js resolveTarget: a tap ON THE LINE of a closed shape = { kind: 'loop', id, pick: 'outline', area: what a tap inside it would pick };
// a tap INSIDE = the area { kind: 'loop' | 'profile', id }; an open line = { kind: 'chain', id }), by the type's declaration (shaper.js CUT_TYPES outlinePick / areaHoles):
//  * the LINE, into a type that declares `outlinePick` (Outside, Inside, On line, Pocket, Guide): that loop ALONE (membership pick 'outline': no automatic hole,
//    no island). Into a type that does not (Stock, Roughing, Contour): the area, as before 1163.
//  * the AREA, into a type that declares `areaHoles` (the Outside): its outline (pick 'outline') now, and, when the operation's edit is confirmed (OK: areaHolesOperation,
//    in the same undo step), a NEW operation of that type (an Inside) holding the area's direct holes (each its own outline) that no operation owns then; into any other
//    type: the area as before (a Pocket's / Roughing's islands; an Inside's / On line's area keeps cutting its holes automatically: OPEN, the owner decides).
//  * TASK 1175 (owner ruling 2026-12-11, closes 1163's OPEN item): the LINE of a loop lying inside a loop whose VECTOR (pick 'outline') the operation already holds,
//    into a type that declares `outlineClears` (the Pocket: its vector clears its whole inside), is taken "as if not selected": no membership, its line not lit, the
//    count unchanged; the Pocket clears it with everything else, as it did. To keep an inner shape standing the user taps INSIDE the area (its islands): unchanged.
//    Decided here, in pickRefOf, and nowhere else (`held` = the operation's memberships, or the other picks of a quick flow). A loop already held is not refused
//    (a tap on its line still takes it out: togglePick).
// No marker (every membership saved before 1163) = the area: cut exactly as before. ──
/** TASK 1163: the membership a pick `t` makes in an operation of `type` on the sketch `state`: { ref: { key, pick? }, area: the area target whose holes the operation's
 *  areaHoles type takes on OK (areaHolesOperation), else null }. TASK 1175: `held` = the memberships the operation holds (or gets with it); { ref: null, area: null } =
 *  the pick picks nothing (a line inside a held vector of an `outlineClears` type). */
export function pickRefOf(type, t, state = null, held = []) {
  const decl = cutTypeById(type) || {};
  if (t.pick === OUTLINE_PICK) {
    const key = keyOf('loop', t.id);
    if (decl.outlinePick) return decl.outlineClears && insideHeldVector(t.id, key, held, state) ? { ref: null, area: null } : { ref: { key, pick: OUTLINE_PICK }, area: null };
    t = t.area || { kind: t.kind, id: t.id }; // a type that takes no vector: what a tap there picked before 1163
  }
  if (decl.areaHoles && (t.kind === 'loop' || t.kind === 'profile')) {
    const area = { kind: t.kind, id: t.id }, spec = resolveTargetKey(area, state);
    if (spec && !spec.invalid && spec.outer) return { ref: { key: keyOf('loop', spec.outer), pick: OUTLINE_PICK }, area };
  }
  return { ref: { key: keyOf(t.kind, t.id) }, area: null };
}
// TASK 1175: the loop `id` (geometry key `key`) lies inside a loop whose vector (pick 'outline') is in `held`, and is not itself held (#core polygonContains: strictly inside)
function insideHeldVector(id, key, held, state) {
  const around = held.filter((r) => r.pick === OUTLINE_PICK);
  if (!around.length || held.some((r) => r.key === key)) return false;
  const { loopPolys } = loopsWithPolygons(state), poly = loopPolys[id];
  return around.some((r) => polygonContains(loopPolys[parseKey(r.key).id], poly));
}
/** TASK 1163: the quick flow with picks (prepare-stage.js addOperation): a NEW operation of `type` holding the picks `targets` (pickRefOf; two picks of one loop: one
 *  membership). Returns { op, areas } (areas: what areaHolesOperation takes on OK). TASK 1175: each pick is read with the other picks held (whatever their order). */
export function newPickedOperation(type, targets, state = null) {
  const refs = [], areas = [], alone = targets.map((t) => pickRefOf(type, t, state).ref);
  targets.forEach((t, i) => {
    const { ref, area } = pickRefOf(type, t, state, alone.filter((r) => r.key !== alone[i].key));
    if (ref && !refs.some((r) => r.key === ref.key)) refs.push(ref);
    if (area) areas.push(area);
  });
  return { op: newOperation(type, refs, state), areas };
}
/** TASK 1163: the geometry key a pick `t` puts into an operation of `type` (pickRefOf's): what the caller of togglePick refuses first (typeRefusal). TASK 1175: with the
 *  operation's memberships `held`, null = the pick picks nothing. */
export const pickKeyOf = (type, t, state = null, held = []) => { const { ref } = pickRefOf(type, t, state, held); return ref ? ref.key : null; };
/** TASK 1163: a tap `t` on the canvas while the operation `op` is open (prepare-stage.js onToggleShape): the shape it picks goes in, or comes out when that loop is
 *  already in it (whatever its pick). Returns { key, removed, area } (area: as newPickedOperation's); TASK 1175: { key: null, removed: false, area: null } = the tap
 *  picks nothing (no change). */
export function togglePick(op, t, state = null) {
  const { ref, area } = pickRefOf(op.type, t, state, op.geometry);
  if (!ref) return { key: null, removed: false, area: null };
  if (op.geometry.some((r) => r.key === ref.key)) { removeShapeFromOp(op, ref.key, state); return { key: ref.key, removed: true, area: null }; }
  addRef(op, { ...ref, seq: takeSeq() });
  settleOrder(state);
  return { key: ref.key, removed: false, area };
}
/** TASK 1163: on OK of the edit that tapped AREAS (`areas`) into the operation `op` of a type declaring `areaHoles` (the Outside): a NEW operation of that type (an Inside)
 *  holding the areas' direct holes that no operation owns now (#core ownedLoopIds: a hole in its own operation, or tapped into this one, is not taken again), each its own
 *  outline; an area whose outline was taken out again before OK gives none. Its settings = the operation's as they are now, without Hold part (an automatic hole was never
 *  held), its Depth "From model" read as this operation reads it for that outline (the holes were cut at it). Its memberships take the next file places and the areas'
 *  outlines the places after them: the file writes the holes first, then the outline, as the one-row area did. Returns the new operation, or null (no hole). */
export function areaHolesOperation(op, areas, state = null) {
  const type = (cutTypeById(op.type) || {}).areaHoles;
  if (!type || !areas || !areas.length || !opById(op.id) || !state) return null;
  const { loops, loopPolys } = loopsWithPolygons(state);
  const owned = planOwnedLoops(state, loops, loopPolys);
  const outlines = [], holes = [];
  for (const a of areas) {
    const spec = resolveTargetKey(a, state, loops, loopPolys);
    const ref = spec && !spec.invalid && spec.outer ? op.geometry.find((r) => r.key === keyOf('loop', spec.outer) && r.pick === OUTLINE_PICK) : null;
    if (!ref) continue;
    if (!outlines.includes(ref)) outlines.push(ref);
    for (const h of spec.inners || []) if (!owned.has(h) && !holes.includes(h)) holes.push(h);
  }
  if (!holes.length) return null;
  const hold = new Set(HOLD_PARAMS);
  const settings = Object.fromEntries(Object.entries(op.settings).filter(([k]) => !hold.has(k)));
  if (settings.cutDepth === 'model') settings.cutDepth = recordOf(op, outlines[0]).cutDepth;
  const geometry = holes.map((h) => ({ key: keyOf('loop', h), pick: OUTLINE_PICK, seq: takeSeq() }));
  for (const ref of outlines.sort((a, b) => a.seq - b.seq)) setRefSeq(op, ref, takeSeq());
  const made = placeNew(state, { type, settings, geometry });
  normalizeDepth(made);
  settleOrder(state);
  return made;
}
/** TASK S2 (owner turns 2710-2712, "I usually copy a toolpath and differentiate them separately", as Fusion's Duplicate): a NEW operation with the same type, settings,
 *  tick and shapes (each a new membership: the next file place, its dragged tabs kept), placed right after the original while the list order is the
 *  user's ('stored'), else by the default rule. Returns the copy. */
export function duplicateOperation(op, state = null) {
  const draft = { type: op.type, settings: { ...op.settings }, geometry: op.geometry.map((r) => ({ key: r.key, seq: takeSeq(), ...(r.pick ? { pick: r.pick } : {}), ...(Array.isArray(r.tabsAt) ? { tabsAt: [...r.tabsAt] } : {}), ...(r.supportEdits ? { supportEdits: r.supportEdits } : {}) })) }; // TASK 1122: + its per-support edits
  const at = listOrder() === 'stored' ? storeOps().indexOf(op) + 1 : newOpPlace(state, draft).index; // (the default order: settleOrder below, or when the ranks are generated)
  const copy = insertOp(at, draft);
  if (op.on === false) setOpsOn([copy.id], false);
  if (op.suppressed) setOpsSuppressed([copy.id], true);
  settleOrder(state);
  return copy;
}
/** TASK S2: the bin: delete the operation (its shapes stay in their other operations). */
export function deleteOperation(op, state = null) {
  deleteOp(op);
  settleOrder(state);
}

// TASK 714: the STEP DEPTH a target switched to a stepped type gets when its record has none: the last step depth the user set on any stepped
// cut (owner turn 1947), STEP_DEPTH.defaultMm (#core/stepped-cut.js) until one is set. Base mm. App state, like the plan.
let lastStep = STEP_DEPTH.defaultMm;
export const lastStepDepth = () => lastStep;
export function rememberStepDepth(mm) { const n = Number(mm); if (n > 0) lastStep = n; return lastStep; }
// TASK 717: ADAPTIVE stepping, per record (`adaptiveSteps`, default OFF) with its RESOLUTION (`stepDeviation`, base mm, #core STEP_RESOLUTION): the last
// values set on any stepped cut are the next record's (switched to a stepped type) defaults, as for the step depth.
let lastAdaptive = false;
let lastDeviation = STEP_RESOLUTION.defaultMm;
export const lastAdaptiveSteps = () => lastAdaptive;
export function rememberAdaptiveSteps(on) { lastAdaptive = on === true; return lastAdaptive; }
export const lastStepDeviation = () => lastDeviation;
export function rememberStepDeviation(mm) { const n = Number(mm); if (n > 0) lastDeviation = n; return lastDeviation; }
/**
 * steppedSummary(storedRec) — TASK 714: what a STEPPED record's terraces are (the same steppedTerraces call #core/stepped-cut deriveCuts makes, through
 * the effective record): { count, depths (base mm, shallow to deep), undercutBelow (mm | null), label, error, deviation (TASK 717: the adaptive
 * resolution, base mm, or null when the steps are every Step depth) }, or null for any other record.
 */
export function steppedSummary(storedRec) {
  if (missingBit(storedRec)) return null; // TASK 1111: resolveEntry's gate (this summary derives its record directly, with no entry)
  const rec = effectiveCutRecord(storedRec);
  if (!rec || !rec.terraceAs || !rec.slope) return null;
  const T = steppedTerraces(rec.slope, terraceOptions(rec));
  return { count: T.steps.length, gaps: stepGaps(T.steps), depths: T.steps.map((st) => st.depth), undercutBelow: T.undercutBelow, label: rec.slope.label || null, error: T.error, deviation: T.deviation ?? null };
}
// TASK 742: HOLD PART. The last tab count / width / thickness set on any record are the next record's when its Hold part is first turned on (null = never set:
// the declared default of the document unit, #core/hold-part holdDefaults; count Auto). App state, like the step depth above.
let lastTabCountV = 'auto', lastTabWidthV = null, lastHoldThicknessV = null;
export const lastTabCount = () => lastTabCountV;
export function rememberTabCount(v) { if (v === 'auto' || Number(v) >= 1) lastTabCountV = v === 'auto' ? 'auto' : Math.floor(Number(v)); return lastTabCountV; }
export const lastTabWidth = () => lastTabWidthV ?? holdDefaults(docUnit()).tabWidth;
export function rememberTabWidth(mm) { const n = Number(mm); if (n > 0) lastTabWidthV = n; return lastTabWidth(); }
export const lastHoldThickness = () => lastHoldThicknessV ?? holdDefaults(docUnit()).thickness;
export function rememberHoldThickness(mm) { const n = Number(mm); if (n > 0) lastHoldThicknessV = n; return lastHoldThickness(); }

/**
 * holdSummary(key, storedRec, state, loops, loopPolys, owned) — TASK 742: what a record's Hold part does, read off THE derivation (deriveCuts through
 * the effective record, as Prepare / Review / the export cut it): the `hold` of its outline cut (#core/hold-part applyHoldPart: role 'pass' with
 * depth / count / requested ..., or 'refused' with its error), or null when the record holds nothing.
 */
export function holdSummary(key, storedRec, state, loops, loopPolys, owned) {
  if (missingBit(storedRec)) return null; // TASK 1111: resolveEntry's gate (this summary derives its record directly, with no entry)
  const rec = effectiveCutRecord(storedRec);
  if (holdMode(rec) === 'off') return null;
  const cuts = deriveCuts(targetOf(key, storedRec), rec, state, loops, loopPolys, owned) || [];
  const c = cuts.find((x) => x.hold && x.hold.role !== 'strip');
  return c ? c.hold : null;
}
const HOLD_REFUSED = {
  'no cut depth': 'set a cut depth first',
  'open chain': 'tabs need a closed outline: this is an open line', // TASK 775: an On line cut's tabs
  'no thickness': 'set a thickness',
  'no tab width': 'set a tab width',
  thickness: 'nothing to hold',
  outline: 'the outline could not be read',
  strip: 'the outline is too tight for the gap strips here (or the offset is wider than the strip allows)',
};
/** TASK 1122: the SUPPORTS of a Roughing membership (#core stepped-cut supportLayoutFor on its part's outline, the derivation's own reading): { layout, W }, or null (no
 *  entry: an operation without a bit; not a Roughing of a part with levels; Supports Off; no work area). What Prepare draws and the card's note counts. */
export function supportsOfMember(planKey, storedRec, state, loops, loopPolys, owned) {
  const e = resolveEntry(planKey, storedRec);
  if (!e) return null;
  const rec = effectiveCutRecord(e.rec);
  if (rec.levelsOp !== 'roughing' || !hasLevels(rec) || !supportShapeOf(rec)) return null;
  const plain = deriveProfileCuts(e.target, { ...rec, cutType: 'pocket' }, state, loops, loopPolys, owned).find((c) => c.isCompound);
  return plain ? supportLayoutFor(rec, plain.outerPoly, state, loops, loopPolys) : null;
}
/** TASK 1122: what the card's note says of a Roughing's supports (supportsOfMember's result): how many stand, how many the Roughing cuts last, and the edits that make no
 *  support now (off the work area: kept, a grid set back brings them back). */
export function supportsNoteItems(sup) {
  if (!sup) return [];
  const { items, unused } = sup.layout, n = items.length, shaper = items.filter((s) => s.by === 'shaper').length;
  const kind = items.length && items[0].kind === 'rib' ? 'rib' : 'column';
  const out = [{ text: n ? `Supports: ${n} ${kind}${n === 1 ? '' : 's'}${shaper ? `, ${shaper === n ? 'all' : shaper} cut last by this Roughing` : ', cut off by hand afterwards'}` : 'Supports: none in the work area' }];
  if (unused.length) out.push({ text: `${unused.length} support edit${unused.length === 1 ? ' is' : 's are'} off the work area (kept)` });
  return out;
}
/** TASK 1153: why a cut's Hold part was REFUSED (its holdSummary / its cut's `hold`, role 'refused'), in plain words: "tabs refused: <why>; cut without them". THE words of
 *  the refusal (the Operations list row, operations.js describe, and holdNoteItems). */
export function holdRefusalWords(hold) {
  const u = docUnit(), f = (mm) => lengthText(mm, { unit: u, show: 'field' });
  const what = hold.mode === 'skin' ? 'onion skin' : 'tabs';
  const why = hold.error === 'thickness' ? `${hold.mode === 'skin' ? 'skin' : 'tab'} thickness ${f(hold.thickness)} ${u} is not less than the cut depth ${f(Number(hold.fullDepth))} ${u}: nothing to hold`
    : hold.error === 'no room' ? `no straight or curved stretch is long enough for a ${f(hold.width)} ${u} tab`
    : hold.error === 'tab narrow' ? `the tab width ${f(hold.width)} ${u} is not wider than the ${f(hold.toolDia)} ${u} bit: no wood would stay` // TASK 775
    : hold.error === 'offset' ? (hold.written > 0 // TASK 787: the Origin offsets every gap's ends by the cut offset: the gaps are laid out round tabs of the tab width - 2 x the offset
      ? `with the ${f(hold.offset)} ${u} offset each tab needs ${f(hold.written)} ${u} of outline (the tab width - 2 x the offset) and they do not fit`
      : `the ${f(hold.offset)} ${u} offset is half the ${f(hold.width)} ${u} tab width or more: no tab would stay`)
    : HOLD_REFUSED[hold.error] || hold.error;
  return `${what} refused: ${why}; cut without them`;
}
/** TASK 1153: fewer tabs than asked (a pass / an On line cut's strokes: `count` < `requested`), in plain words, else null: "only 2 of 4 tabs fit" (TASK 822: kept off a
 *  narrow part of the outline: ": part of the outline is too narrow for a gap strip"). THE words (the Operations list row and holdNoteItems). */
export function holdShortfallWords(hold) {
  if (!hold || !(hold.count < hold.requested)) return null;
  return `only ${hold.count} of ${hold.requested} tabs fit${hold.narrow && hold.role !== 'stroke' ? ': part of the outline is too narrow for a gap strip' : ''}`;
}
/**
 * holdNoteItems(storedRec, hold) — TASK 742: the card note of a held record (doc unit), from its holdSummary: "Outside: 4 tabs, 10 mm wide, 2 mm thick:
 * 1 pass at 16 mm + 4 gaps at 18 mm", then "Gaps: cut the side against the part; the return leg is optional"; an onion skin "Outside: onion skin 2 mm:
 * 1 pass at 16 mm"; fewer tabs than asked: "only 2 of 4 tabs fit" (warning colour); a refused hold says why (warning colour; the cut is made without it). TASK 822:
 * tabs kept off the stretches where a gap strip does not fit (hold.narrow) say so (warning colour): "only 4 of 5 tabs fit: part of the outline is too narrow for
 * a gap strip", or with every tab placed "placed where a gap strip fits: part of the outline is too narrow for one".
 */
export function holdNoteItems(storedRec, hold) {
  if (!hold || !storedRec) return [];
  // each length's text is lengthText's (the one decider, TASK 728: an inch fraction in Fractional); the unit is written after it. TASK 757: at the card's precision
  // (3 decimals while Length precision is Auto, as its tab width / thickness / depth fields and the Operations list show them: "0.063 in thick", not 0.0625)
  const u = docUnit(), f = (mm) => lengthText(mm, { unit: u, show: 'field' });
  const name = (cutTypeById(storedRec.cutType) || {}).menuLabel || 'Cut';
  if (hold.role === 'refused') {
    const text = `${name}: ${holdRefusalWords(hold)}`;
    return [{ text, warn: text.slice(name.length + 2), title: 'Hold part is not applied to this cut' }];
  }
  if (hold.mode === 'skin') return [{ text: `${name}: onion skin ${f(hold.thickness)} ${u}: 1 pass at ${f(hold.depth)} ${u}` }];
  if (hold.role === 'stroke') { // TASK 775: an On line cut's tabs: the gaps between its strokes are left uncut (the owner's wording)
    const n = hold.count, items = [{ text: `Tabs: ${n} gap${n === 1 ? '' : 's'} of ${f(hold.width)} ${u} left uncut; cut them by hand afterwards` }];
    if (n < hold.requested) { const t = `Only ${n} of ${hold.requested} tabs fit`; items.push({ text: t, warn: t, title: 'the outline has too few stretches long enough for a tab' }); } // TASK 825 (V1): its own warning line (the card lists warnings first), not the tail of the long first line
    items.push({ text: `Each gap keeps ${f(hold.left)} ${u} of wood with a ${f(hold.toolDia)} ${u} bit (the gap minus the bit)` });
    return items;
  }
  const n = hold.count, gaps = `${n} gap${n === 1 ? '' : 's'}`;
  const items = [{ text: `${name}: ${n} tab${n === 1 ? '' : 's'}, ${f(hold.width)} ${u} wide, ${f(hold.thickness)} ${u} thick: 1 pass at ${f(hold.depth)} ${u} + ${gaps} at ${f(Number(hold.fullDepth))} ${u}` }];
  if (hold.narrow && n < hold.requested) { // TASK 822: tabs kept off the stretches too narrow for a gap strip (a stem, a neck); TASK 825: a warning line of its own (the card lists warnings first)
    const t = `Only ${n} of ${hold.requested} tabs fit: part of the outline is too narrow for a gap strip`;
    items.push({ text: t, warn: t, title: 'a gap strip needs the strip width clear beside the outline' });
  } else if (hold.narrow) { // TASK 878: every tab asked for is placed, only kept off the narrow part: a plain card line, never in the warning style (nothing is wrong)
    items.push({ text: 'Placed where a gap strip fits: part of the outline is too narrow for one' });
  } else if (n < hold.requested) { const t = `Only ${n} of ${hold.requested} tabs fit`; items.push({ text: t, warn: t, title: 'the outline has too few stretches long enough for a tab' }); } // TASK 825 (V1): its own warning line (the card lists warnings first), not the tail of the long first line
  items.push({ text: `Gaps: cut the side against the part; the return leg is optional`, once: true }); // TASK 839: the same for every operation (planNotes: once)
  return items;
}
/** TASK 742: the hold note items of every held record of the plan (the 3D Review's info, through planNotes; TASK 798: `opts` = planRecords' { ticked }). */
function planHoldNoteItems(state, opts) {
  const out = [];
  let geo = null;
  for (const [key, rec] of planRecords(opts)) {
    if (!rec || !rec.cutType || holdMode(effectiveCutRecord(rec)) === 'off') continue;
    if (!geo) { const { loops, loopPolys } = loopsWithPolygons(state); geo = { loops, loopPolys, owned: planOwnedLoops(state, loops, loopPolys) }; }
    out.push(...holdNoteItems(rec, holdSummary(key, rec, state, geo.loops, geo.loopPolys, geo.owned)));
  }
  return out;
}

/** TASK 777: the short note line for an open toolpath (e.g. Loop-off programmed clearing). */
export const OPEN_PATH_AUTOPASS_NOTE = 'AutoPass runs back along it on the next pass';

// TASK 745: the PROGRAMMED POCKET. The last stepover / Loop (TASK 750) set on any record are the next record's when its Clearing is first set to a computed pattern
// (null = never set: the declared default, #core POCKET_CLEARING; Loop off). A new pocket's Clearing is Freehand (the default). App state, like the step depth above.
// TASK 1153 (e): a new programmed pocket's Finish allowance and Raster angle are FIXED (no rows): the document unit's default allowance (allowanceDefault) and Auto
// (POCKET_CLEARING.rasterAngle.default): pocketFixed below; a stored value is kept and honoured.
let lastStepoverV = POCKET_CLEARING.stepoverPct.default, lastLoopV = false;
export const lastStepover = () => lastStepoverV;
export function rememberStepover(pct) { const n = Number(pct); if (n > 0) lastStepoverV = n; return lastStepoverV; }
export const lastLoop = () => lastLoopV;
export function rememberLoop(on) { lastLoopV = on === true; return lastLoopV; }
/** TASK 1153 (e): the FIXED settings of a programmed pocket (its card has no rows for them): { finishAllowance, rasterAngle }. */
export const pocketFixed = () => ({ finishAllowance: allowanceDefault(docUnit()), rasterAngle: POCKET_CLEARING.rasterAngle.default });

/**
 * clearingSummary(key, storedRec, state, loops, loopPolys, owned) — TASK 745: what a programmed pocket's clearing is, read off THE derivation (deriveCuts through
 * the effective record, as Prepare / Review / the export cut it): the plan carried by its wall cut ({ pattern, levels, passes, turns, length, leftover,
 * settings, depths, ... }: #core/pocket-clearing applyPocketClearing), or for a refused one the pocket cut's { refused, summary }; null when the record is Freehand.
 * TASK 817: read off the GENERATED paths (pathsOf; `ctx` = a reading pass, `request` false = a peek): undefined while they are not there.
 */
export function clearingSummary(key, storedRec, state, loops, loopPolys, owned, { ctx = null, request = true } = {}) {
  const rec = effectiveCutRecord(storedRec);
  if (clearingPattern(rec) === 'freehand') return null;
  const d = pathsOf(key, storedRec, ctx || pathsCtx(state, { loops, loopPolys, owned }), { request }); // TASK 817: the generated paths (the same derivation)
  if (d === undefined) return undefined; // not generated (yet): no note
  const cuts = d ? d.cuts : [];
  const c = cuts.find((x) => x.clearing && x.clearing.summary); // the wall cut, a refused pocket, or (TASK 749) a Spiral's last line when its wall is in the line
  return c ? { ...c.clearing.summary, refused: c.clearing.role === 'refused' ? c.clearing.refused : null } : null;
}
/** TASK 745: why the Morphed spiral is not possible on a target ({ morphed: null | 'islands' | 'splits' | another refusal }) for its record's settings, or null
 *  for a target that is not a pocket region. */
const pocketFor = (key, rec, state, loops, loopPolys) => (deriveProfileCuts(targetOf(key, rec), rec, state, loops, loopPolys) || []).find((c) => c.isCompound) || null;
const autoAngleOf = (pocket, rec, state) => {
  if (!pocket || clearingPattern(rec) !== 'raster' || rec.rasterAngle !== 'auto') return null;
  const rings = pocketRings(pocket, state);
  return rings ? autoRasterAngle(rings.outer) : null;
};
/** TASK 853: resolved Auto raster angle for a target (degrees), or null when not a Raster Auto pocket; O(V) without morphedBlocker. */
export function pocketAutoAngle(key, storedRec, state, loops, loopPolys) {
  const rec = effectiveCutRecord(withPocketTool(storedRec));
  if (!rec || rec.cutType !== 'pocket' || clearingPattern(rec) !== 'raster' || rec.rasterAngle !== 'auto') return null;
  return autoAngleOf(pocketFor(key, rec, state, loops, loopPolys), rec, state);
}
export function clearingAvailability(key, storedRec, state, loops, loopPolys) {
  const rec = effectiveCutRecord(withPocketTool(storedRec));
  if (!rec || rec.cutType !== 'pocket') return null;
  const pocket = pocketFor(key, rec, state, loops, loopPolys);
  if (!pocket) return null;
  const autoAngle = autoAngleOf(pocket, rec, state);
  return { morphed: morphedBlocker(pocket, rec, state), ...(Number.isFinite(autoAngle) ? { autoAngle } : {}) };
}
/** TASK 745: the words of a refusal / a disabled choice. */
export const CLEARING_REFUSED = {
  islands: 'has islands: use Spiral or Raster',
  // TASK 804: a pocket whose rings split is no longer refused (one morphed spiral per area); what remains refused says what really happens
  area: 'the morphed turns of one area would cross each other: use Spiral or Raster',
  'morphed islands': 'has islands: use Spiral or Raster',
  'morphed area': 'the morphed turns of one area would cross each other: use Spiral or Raster',
  'raster join': 'a raster pass cannot be joined to the next inside the pocket; cut as open passes + the wall',
  'loop cross': 'its way back would cross the turns on this shape; cut as open paths + the wall', // TASK 804: never a crossing loop
  'islands close': 'an island is closer to the wall or to another island than the bit: the finish pass would cut it',
  'bit too big': 'the bit does not fit in the pocket',
  'no bit': 'set a bit diameter',
  outline: 'the outline could not be read',
};
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
/** TASK 745: a pocket's clearing in a few words: "spiral, 12 turns in 1 line + wall" (TASK 749; several lines say why: "spiral, 14 turns in 3 lines (the
 *  pocket has islands) + wall"), "raster 0°: 22 passes + 1 ring + wall", "morphed spiral: 13 turns + wall"; TASK 750 Loop on: the turns + wall, then
 *  "one closed loop" ("3 closed loops (the pocket has islands)"; TASK 775: a closed loop has no start point on the Origin, so nothing says where it
 *  starts or ends). */
const LINES_WHY = { splits: ' (the pocket narrows: one per area)', islands: ' (the pocket has islands)' }; // TASK 804: "one per area"
export function clearingWords(sum) {
  if (!sum || sum.refused) return null;
  const angle = sum.pattern === 'raster' ? (sum.settings && sum.settings.angle === 'auto' ? `auto (${angleText(sum.angle, { show: 'deg' })})` : angleText(Number(sum.settings.angle), { show: 'deg' })) : '';
  const what = sum.pattern === 'raster' ? `raster ${angle}: ${plural(sum.passes, 'pass', 'passes')} + ${plural(sum.cleanup, 'ring', 'rings')}`
    : sum.pattern === 'morphed' ? `morphed spiral: ${plural(sum.turns, 'turn', 'turns')}${!sum.loop && sum.lines > 1 ? ` in ${sum.lines} paths${sum.linesWhy ? LINES_WHY[sum.linesWhy] : ''}` : ''}` // TASK 804: one per area
    : `spiral, ${plural(sum.loops, 'turn', 'turns')}${sum.loop ? '' : ` in ${plural(sum.lines, 'line', 'lines')}${sum.linesWhy ? LINES_WHY[sum.linesWhy] : ''}`}`;
  if (!sum.loop) return `${what} + wall`;
  const why = sum.linesWhy && sum.loopCount > 1 ? LINES_WHY[sum.linesWhy] : '';
  return `${what} + wall: ${sum.loopCount === 1 ? 'one closed loop' : `${sum.loopCount} closed loops${why}`}`;
}
// an area (mm²) in the document unit's area rule: mm² (under 1 cm²) / cm², or in²; formatted with the ONE length precision rule
export function areaText(mm2, u) {
  return u === 'in' ? coreAreaText(mm2, { unit: 'in' }) : coreAreaText(mm2, { unit: mm2 < 100 ? 'mm' : 'cm' });
}
/**
 * clearingNoteItems(storedRec, sum) — TASK 745: the card note of a programmed pocket (doc unit), from its clearingSummary: "Pocket: spiral, 12 turns in 1 line + wall, stepover
 * 2.4 mm, 3.4 m of path, about 4 min at 1000 mm/min" (the path = every clearing path at every depth pass + the finish pass; the time at the declared feed
 * POCKET_CLEARING.feedMmPerMin), the depth passes, then "Drawn for a 6 mm bit: a smaller bit leaves ridges" (the rings follow the card's bit; the wall does
 * not), then the leftover (warning colour) "7.8 mm² not reached by a 6 mm bit (sharp inside corners, necks narrower than the bit)" (or how much the pattern
 * missed); a refused clearing says why (warning colour; the pocket is cut Freehand).
 */
export function clearingNoteItems(storedRec, sum) {
  if (!sum || !storedRec) return [];
  const u = docUnit(), f = (mm) => lengthText(mm, { unit: u, show: 'field', fractions: false });
  const label = (POCKET_CLEARING.patterns.find((p) => p.id === clearingPattern(effectiveCutRecord(storedRec))) || {}).label || 'Clearing';
  if (sum.refused) {
    const text = `Pocket: ${label} refused: ${CLEARING_REFUSED[sum.refused] || sum.refused}; cut as Freehand`;
    return [{ text, warn: text.slice('Pocket: '.length), title: 'the clearing is not programmed: the Origin clears this pocket by hand' }];
  }
  const st = sum.settings, bit = `${lengthText(st.toolDia, { unit: u, show: 'field' })} ${u}`; // the bit as its field shows it
  const total = sum.length + (sum.finishLength || 0);
  const pathWords = u === 'in' ? `${(total / 304.8).toFixed(1)} ft` : `${(total / 1000).toFixed(1)} m`;
  const feed = u === 'in' ? `${Math.round(POCKET_CLEARING.feedMmPerMin / 25.4)} in/min` : `${POCKET_CLEARING.feedMmPerMin} mm/min`;
  const minutes = total / POCKET_CLEARING.feedMmPerMin;
  const items = [{ text: `Pocket: ${clearingWords(sum)}, stepover ${f(st.stepover)} ${u}, ${pathWords} of path, about ${minutes < 1 ? 1 : Math.round(minutes)} min at ${feed}` }];
  // TASK 839: `once` = a line that says the same for every operation (the bit's, the Origin's): the 3D Review's info writes it once (planNotes)
  if (sum.clear.length) items.push({ text: `Drawn for a ${bit} bit: a smaller bit leaves ridges`, once: true });
  if (finishInLoop(sum.pattern, sum.loop)) items.push({ text: `Wall cut in the same line: exact for a ${bit} bit only`, once: true }); // TASK 750: the Origin does not offset an on-line path (TASK 835e: a Raster loop's wall is the Origin's inside cut)
  if (sum.loopRefused) { const t = `Loop refused: ${CLEARING_REFUSED[sum.loopRefused] || sum.loopRefused}`; items.push({ text: t, warn: t, title: 'the pocket is cut with open paths + the Origin\'s inside cut on the wall' }); }
  items.push({ text: 'Depth passes: set Pass Depth or AutoPass on the Origin', once: true }); // TASK 750: the clearing is written once, at the full depth
  if (!sum.loop && Array.isArray(sum.clear) && sum.clear.some((c) => !c.closed)) items.push({ text: OPEN_PATH_AUTOPASS_NOTE, once: true }); // TASK 777: open clearing paths reverse on AutoPass
  const lo = sum.leftover;
  if (lo && lo.area > POCKET_CLEARING.leftoverTolMm2) {
    // TASK 825 (V1): the warning is the leftover itself (two lines on the card); WHY it is left is the line after it (the card's area is three lines: a four-line warning was cut)
    const t = `${areaText(lo.area, u)} not reached by a ${bit} bit`;
    items.push({ text: `Leftover: ${t}`, warn: t, title: `material the bit does not reach (orange in ${COMMON_STEPS.toolpath})` });
    const why = lo.missed > POCKET_CLEARING.leftoverTolMm2 ? `${areaText(lo.missed, u)} of it missed between passes: lower the stepover` : 'Sharp inside corners, necks narrower than the bit';
    items.push({ text: why, warn: why, title: `material the bit does not reach (orange in ${COMMON_STEPS.toolpath})` }); // a warning line too: it stays right under the leftover
  }
  return items;
}
/** TASK 745: the clearing note items of every programmed pocket of the plan (the 3D Review's info, through planNotes; TASK 798: `opts` = planRecords' { ticked }). */
function planClearingNoteItems(state, opts) {
  const out = [];
  let geo = null;
  for (const [key, rec] of planRecords(opts)) {
    if (!rec || !rec.cutType || clearingPattern(effectiveCutRecord(rec)) === 'freehand') continue;
    if (!geo) { const { loops, loopPolys } = loopsWithPolygons(state); geo = { loops, loopPolys, owned: planOwnedLoops(state, loops, loopPolys) }; geo.ctx = pathsCtx(state, geo); }
    out.push(...clearingNoteItems(rec, clearingSummary(key, rec, state, geo.loops, geo.loopPolys, geo.owned, { ctx: geo.ctx })));
  }
  return out;
}

/** Outlines closer than this (base mm, 1/16 in) are flagged on the card: hard to pick one by one on the Origin (advisor hint, owner may remove). */
export const CLOSE_OUTLINES_MM = 25.4 / 16;
/**
 * The note of a stepped record as items { text, warn?, title? } (the card shows `warn` in the warning colour with `title`; `text` is the whole line,
 * what the 3D Review's info shows). Doc unit. "Pocket 1 (8mm): 8 steps, 1 to 8 mm · outlines 0.18 mm apart" (one value when
 * evenly spaced, "min–max" otherwise), then "undercut below ..." when there is one. TASK 717, adaptive stepping: "Pocket 1 (8mm): adaptive,
 * Medium (0.25 mm): 7 steps at 6.19 · 6.69 · 7.07 · 7.39 · 7.67 · 7.93 · 8 mm · outlines 0.21–0.5 mm apart" (the level's name, or Custom).
 */
export function steppedNoteItems(storedRec) {
  const s = steppedSummary(storedRec);
  if (!s) return [];
  // the text of each length is lengthText's (the one decider); the unit is written once after the list. g: adaptive depths, gTol: the resolution and the
  // outline spacing (tolerances finer than any inch fraction: always decimals)
  const u = docUnit(), f = (mm) => lengthText(mm, { unit: u, show: 'field' });
  const name = s.label || (cutTypeById(storedRec.cutType) || {}).menuLabel || 'Stepped cut';
  if (s.error) return [{ text: `${name}: ${slopeErrorWords(s.error)}: nothing is cut` }];
  const n = `${s.count} step${s.count === 1 ? '' : 's'}`;
  const g = f;
  const gTol = (mm) => lengthText(mm, { unit: u, show: 'field', fractions: false });
  const item = { text: s.deviation === null
    ? `${name}: ${n}, ${s.count > 1 ? `${f(s.depths[0])} to ` : ''}${f(s.depths[s.depths.length - 1])} ${u}`
    : `${name}: adaptive, ${(resolutionLevel(s.deviation) || { label: 'Custom' }).label} (${gTol(s.deviation)} ${u}): ${n} at ${s.depths.map(g).join(' \u00b7 ')} ${u}` };
  if (s.gaps.length) {
    const lo = Math.min(...s.gaps), hi = Math.max(...s.gaps);
    const spacing = ` \u00b7 outlines ${gTol(lo) === gTol(hi) ? gTol(lo) : `${gTol(lo)}\u2013${gTol(hi)}`} ${u} apart`;
    item.text += spacing;
    if (lo < CLOSE_OUTLINES_MM - 1e-9) { item.warn = spacing; item.title = `outlines this close may be hard to pick on the Origin: try a ${s.deviation === null ? 'bigger step' : 'coarser resolution'}`; } // TASK 717: adaptive has no step
  }
  const items = [item];
  if (s.undercutBelow !== null) items.push({ text: `${name}: undercut below ${f(s.undercutBelow)} ${u} cut straight` });
  return items;
}
/** The note lines (text) of a stepped record. */
export const steppedNoteLines = (storedRec) => steppedNoteItems(storedRec).map((i) => i.text);
/** The note lines of every stepped record of the plan (the 3D Review's info; TASK 798: `opts` = planRecords' { ticked }). */
export function planSteppedNotes(opts) {
  const out = [];
  for (const [, rec] of planRecords(opts)) if (rec && rec.cutType) out.push(...steppedNoteLines(rec));
  return out;
}

// The entries of a STORED v2 plan map (the v2 migration's: shaper-doc.js; a Contour record resolved against its part's record in the same map), as the
// derivation takes them. Loop targets are resolved against the live design (findLoops), so a stale id simply yields nothing.
export function v2PlanEntries(plan) {
  const out = [];
  for (const [key, rec] of plan) {
    if (!rec || !rec.cutType) continue;
    if (!isContourKey(key)) { out.push({ key, target: parseKey(key), rec: v2WithBoundaryTarget(rec, plan) }); continue; }
    const pk = partKeyOf(key), part = plan.get(pk);
    if (part && part.cutType) out.push({ key, target: parseKey(pk), rec: { ...rec, baseDepth: part.cutDepth, baseType: part.cutType, ...(part.slope ? { slope: part.slope } : {}), ...(part.levels ? { levels: part.levels } : {}) } });
  }
  return out;
}
function v2WithBoundaryTarget(rec, plan) {
  if (!rec || !(cutTypeById(rec.cutType) || {}).levelsOp || !hasLevels(rec)) return rec;
  const b = boundaryOf(rec);
  const key = b.kind === 'stock' ? [...plan].find(([, r]) => r && r.cutType === STOCK_TYPE_ID)?.[0] : b.kind === 'shape' ? b.shape : null;
  return key ? { ...rec, boundaryTarget: parseKey(key) } : rec;
}

/**
 * levelsSummary(key, storedRec, state, loops, loopPolys, owned, plan) — TASK 792: what a Roughing / Contour record cuts, read off THE derivation (deriveCuts
 * through the effective record, as Prepare / Review / the export cut it): { op, source ('levels' | 'slope' | 'drawn'), depths (base mm, shallow to deep),
 * passes (cuts written), allowance, islands / small (Roughing from levels: the most material islands left standing on one level, and those narrower than
 * the bit), toolDia }, or null for any other record (or a Contour whose part has no cut type). TASK 817: read off the GENERATED paths (itemOf; `ctx` = a reading
 * pass, `request` false = a peek): undefined while they are not there.
 */
export function levelsSummary(key, storedRec, state, loops, loopPolys, owned, { ctx = null, request = true } = {}) {
  const e = storedRec && storedRec.cutType ? resolveEntry(key, storedRec) : null;
  const rec = e ? effectiveCutRecord(e.rec) : null;
  if (!rec || !rec.levelsOp) return null;
  const item = itemOf(key, storedRec, ctx || pathsCtx(state, { loops, loopPolys, owned }), { request }); // TASK 817: the generated paths and level facts (the same derivation)
  if (item === undefined) return undefined; // not generated (yet): no note
  const cuts = item.paths ? item.paths.cuts : [];
  const depthOf = (c) => Number(c.terrace ? c.terrace.depth : c.rec && c.rec.cutDepth);
  const depths = [...new Set(cuts.map(depthOf).filter(Number.isFinite))].sort((a, b) => a - b);
  const perLevel = new Map();
  for (const c of cuts) if (c.terrace && c.terrace.islands != null) perLevel.set(c.terrace.depth, { islands: c.terrace.islands, small: c.terrace.small });
  const worst = [...perLevel.values()].reduce((m, v) => (v.islands > m.islands ? v : m), { islands: 0, small: 0 });
  // TASK 792 / 810: a Roughing from levels, as its cuts were made (#core levelsRoughingFor: its boundary): the bands the Min terrace width leaves, and why it has nothing to cut
  // (TASK 817: op-derive.js levelsFacts, generated with its cuts)
  const f = item.levels || { bandEmpty: false, thin: 0, roughingError: null };
  const thin = f.thin;
  const refused = f.bandEmpty ? 'band' : f.roughingError && ROUGHING_REFUSED[f.roughingError] ? f.roughingError : null;
  // TASK 1143: a relief Roughing on its part's height grid (#core relief-rough.js): its loops (On line passes along thin terraces) and what no level reaches (`left`)
  const grid = rec.levelsOp === 'roughing' ? (cuts.find((c) => c.terrace && c.terrace.left) || {}).terrace : null;
  const relief = grid ? { loops: cuts.filter((c) => c.cutType === 'online').length, left: grid.left } : {};
  return { op: rec.levelsOp, layout: roughLayout(rec), source: hasLevels(rec) ? 'levels' : rec.slope ? 'slope' : 'drawn', depths, passes: cuts.length, rings: cuts.filter((c) => c.terrace && c.terrace.fill).length, allowance: roughingAllowance(rec), islands: worst.islands, small: worst.small, thin, minWidth: Number(rec.minTerraceWidth) || 0, toolDia: Number(rec.toolDia) || 0, refused, ...relief };
}
/**
 * levelsNoteItems(storedRec, sum) — TASK 792: the card note of a Roughing / Contour record (doc unit), from its levelsSummary: "Roughing: 4 levels, 1 to
 * 7.05 mm" (a sloped region's Roughing keeps the stepped note of TASKS 714-717, steppedNoteItems), "Roughing: 0.5 mm left on every wall for the Contour",
 * "Roughing: up to 36 islands left standing (12 narrower than the 6.35 mm bit)", "Contour: 24 levels, 0.25 to 7.05 mm: 61 passes along the walls". An
 * empty derivation says so in the warning colour.
 */
export function levelsNoteItems(storedRec, sum) {
  if (!sum || !storedRec) return [];
  const u = docUnit(), f = (mm) => lengthText(mm, { unit: u, show: 'field' });
  const name = sum.op === 'contour' ? 'Contour' : 'Roughing';
  if (sum.refused) { const t = `${name}: nothing to cut: ${ROUGHING_REFUSED[sum.refused]}`; return [{ text: t, warn: t.slice(name.length + 2) }]; } // TASK 810: the boundary's reason
  if (!sum.depths.length) { const t = `${name}: nothing to cut (${NO_LEVEL_WORDS})`; return [{ text: t, warn: t.slice(name.length + 2), title: 'set the part\u2019s depth' }]; }
  const items = [];
  const n = sum.depths.length, span = `${n > 1 ? `${f(sum.depths[0])} to ` : ''}${f(sum.depths[n - 1])} ${u}`;
  const walls = sum.passes - (sum.rings || 0); // TASK 1124: Adaptive heights: the fill rings over the flatter ground counted apart
  if (sum.op === 'contour') items.push({ text: `Contour: ${n} level${n === 1 ? '' : 's'}, ${span}: ${walls} pass${walls === 1 ? '' : 'es'} along the walls${sum.rings ? ` and ${sum.rings} ring${sum.rings === 1 ? '' : 's'} over the flatter ground` : ''}` });
  else {
    const pl = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
    if (sum.left) { // TASK 1143: a relief Roughing on its height grid: its pockets and loops, and the spots no level reaches (none is ever left out: only where the bit cannot get in)
      items.push({ text: `Roughing: ${n} level${n === 1 ? '' : 's'}, ${span}: ${pl(sum.passes - sum.loops, 'pocket')} and ${pl(sum.loops, 'loop')}` });
      if (sum.left.posts > 0) items.push({ text: `Roughing: ${pl(sum.left.posts, 'spot')} the bit cannot get into: up to ${f(sum.left.maxMm)} ${u} of wood left over the model there` });
    } else if (sum.source !== 'slope') items.push({ text: `Roughing: ${n} level${n === 1 ? '' : 's'}, ${span}${sum.source === 'levels' ? `, ${sum.layout === 'nested' ? 'nested' : 'terraces'}: ${sum.passes} path${sum.passes === 1 ? '' : 's'}` : ''}` }); // TASK 792: the layout and its paths
    if (sum.allowance > 0) items.push({ text: `Roughing: ${f(sum.allowance)} ${u} left on every wall for the Contour` });
    if (sum.thin > 0) items.push({ text: `Roughing: ${sum.thin} band${sum.thin === 1 ? '' : 's'} narrower than ${f(sum.minWidth)} ${u} left uncut` }); // TASK 792: the Min terrace width
    if (sum.source === 'levels' && sum.islands > 1) items.push({ text: `Roughing: up to ${sum.islands} raised areas left standing on a level${sum.small ? ` (${sum.small} narrower than the ${f(sum.toolDia)} ${u} bit)` : ''}` }); // one = the part itself
  }
  return items;
}
/** TASK 792: the notes of every Roughing / Contour record of the plan (the 3D Review's info; a sloped Roughing's stepped note is in planSteppedNotes; TASK 798: `opts` = planRecords' { ticked }). */
function planLevelsNoteItems(state, opts) {
  const out = [];
  let geo = null;
  for (const [key, rec] of planRecords(opts)) {
    if (!rec || !(cutTypeById(rec.cutType) || {}).levelsOp) continue;
    if (!geo) { const { loops, loopPolys } = loopsWithPolygons(state); geo = { loops, loopPolys, owned: planOwnedLoops(state, loops, loopPolys) }; geo.ctx = pathsCtx(state, geo); }
    out.push(...levelsNoteItems(rec, levelsSummary(key, rec, state, geo.loops, geo.loopPolys, geo.owned, { ctx: geo.ctx })));
  }
  return out;
}
/**
 * planNotes(state, opts) — TASK 839: THE one assembly of the 3D Review's info lines: every record's stepped (TASK 714), hold (TASK 742), clearing (TASK 745) and
 * Roughing / Contour (TASK 792) notes, in that order; each record's own lines stay its own (two equal pockets: two lines), a line marked `once` (the same words for
 * every operation: "Depth passes: set Pass Depth or AutoPass on the Origin") is written the first time only. TASK 798: `opts` = planRecords' { ticked }.
 */
export function planNotes(state, opts) {
  const seen = new Set();
  return [...planSteppedNotes(opts).map((text) => ({ text })), ...planHoldNoteItems(state, opts), ...planClearingNoteItems(state, opts), ...planLevelsNoteItems(state, opts)]
    .filter((i) => !i.once || (!seen.has(i.text) && seen.add(i.text))).map((i) => i.text);
}

/**
 * migrateEdgeRecords(loops, chains, plan) → { dropped, moved } (a STORED v2 plan map: the v2 migration's)
 * For each `edge:<shapeId>` key:
 *   - if the shape is in a loop → delete the record and count it;
 *   - if it's in a chain whose `chain:<id>` key has no record → move it there;
 *   - otherwise delete it and count it.
 */
export function migrateEdgeRecords(loops, chains, plan) {
  const loopEdgeIds = new Set();
  for (const l of (loops || [])) {
    for (const eid of (l.edges || [])) loopEdgeIds.add(eid);
  }
  const chainByShapeId = new Map();
  for (const c of (chains || [])) {
    const shapeIds = Array.isArray(c.edges) ? c.edges : (c.shapes || []).map((s) => s.id);
    for (const sid of shapeIds) {
      chainByShapeId.set(sid, c);
    }
  }

  let dropped = 0;
  let moved = 0;

  for (const [key, rec] of [...plan.entries()]) {
    const { kind, id } = parseKey(key);
    if (kind === 'edge') {
      const shapeId = id;
      if (loopEdgeIds.has(shapeId)) {
        plan.delete(key);
        dropped++;
      } else if (chainByShapeId.has(shapeId)) {
        const chain = chainByShapeId.get(shapeId);
        const chainKey = keyOf('chain', chain.id);
        if (!plan.has(chainKey)) {
          plan.set(chainKey, { ...rec });
          moved++;
        } else {
          dropped++;
        }
        plan.delete(key);
      } else {
        plan.delete(key);
        dropped++;
      }
    }
  }

  return { dropped, moved };
}

// The shape ids a loop / chain id names ('loop_' / 'chain_' + its shape ids sorted and joined with '-', #core/loop-finder), split back against the
// document's shape ids (an id may itself hold a '-'): the ids in order, or null when the text is not made of the document's shape ids.
function idsNamedBy(text, shapeIds) {
  const tok = text.split('-'), n = tok.length;
  const back = new Array(n + 1).fill(null);
  back[0] = -1;
  for (let i = 0; i < n; i++) {
    if (back[i] === null) continue;
    for (let j = i + 1; j <= n; j++) if (back[j] === null && shapeIds.has(tok.slice(i, j).join('-'))) back[j] = i;
  }
  if (back[n] === null) return null;
  const out = [];
  for (let j = n; j > 0; j = back[j]) out.unshift(tok.slice(back[j], j).join('-'));
  return out;
}

/**
 * reconcileCutPlan(state, plan) -> { edgeMoved, edgeDropped, kept, removed } — THE reconciliation of a stored cut plan with the
 * document's regions, run ONCE where a Shaper document is read (shaper-doc.js applyShaperDoc, before any reader of the plan: Prepare, the
 * operations list, Export 2D / 3D, Generate / Sync), never on undo snapshots:
 *  - the legacy `edge:<shapeId>` records (migrateEdgeRecords: moved to their chain, or dropped when the shape is in a loop);
 *  - TASK 761 (advisor ruling on the 761 STOP): a bezier is an edge of the loop finder now, so an outline with a bezier that was an OPEN CHAIN when
 *    the plan was saved can be a LOOP. A stored `chain:<id>` record that no longer resolves, where a loop has EXACTLY the chain's shapes (the same
 *    sorted ids: 'chain_X' -> 'loop_X'), MOVES to `loop:<id>` with its settings (On line / Guide are cut on a loop the same way), in its place in
 *    the plan (the operations' first-record order). The stored operation order needs no renaming: an operation key is the tool, cut type and
 *    settings (operations.js opKeyOf), never the target. A stored chain / loop record that no longer resolves for the same cause and has no exact
 *    match (a chain that is now a loop plus open tails; a line loop a bezier now splits) is REMOVED: its shapes all exist and one of them is a
 *    bezier, or an edge of a loop that has a bezier edge. Any other stale record is left as before (it derives to nothing).
 * The counts feed the one notice (cutPlanNotice). Mutates `plan` (order kept).
 */
export function reconcileCutPlan(state, plan) {
  const loops = findLoops(state), chains = findOpenChains(state, loops);
  const { dropped: edgeDropped, moved: edgeMoved } = migrateEdgeRecords(loops, chains, plan);
  const { rename, remove } = staleKeyMoves(state, loops, chains, [...plan.keys()]);
  renamePlanKeys(rename, remove, plan); // TASK 810: the records and the keys they reference
  return { edgeMoved, edgeDropped, kept: rename.size, removed: remove.size };
}
/** TASK S1: the same reconciliation of the STORE (a version 3 document: its geometry keys move through renameGeometry; it holds no legacy edge keys). TASK 832: then
 *  every shape follows its Design edits (followDesign): a document saved before its operations were followed opens on the shapes they cut. */
export function reconcileStore(state) {
  const loops = findLoops(state), chains = findOpenChains(state, loops);
  const keys = [...new Set([...storeOps().flatMap((op) => op.geometry.map((r) => r.key)), ...regionKeys()])];
  const { rename, remove } = staleKeyMoves(state, loops, chains, keys);
  renameGeometry(rename, remove);
  followDesign(state);
  return { edgeMoved: 0, edgeDropped: 0, kept: rename.size, removed: remove.size };
}
/**
 * followDesign(state) -> the number of geometry keys that moved — TASK 832 (owner rulings turns 2955-2965: "this makes the toolpath out of date, but not nothing to
 * cut, simple recalc"): an operation's shapes FOLLOW the Design edits made to them. A loop key names its outline's edges (#core/loop-finder.js); an edit that
 * changes them (a fillet, a point added on a side, a shape snapped or pinned onto it, a shared side deleted, a divider across it) gives the same shape another
 * key: every stored key that is no longer a loop moves to its successors (#core/loop-geometry.js loopSuccessors: the loops that hold its surviving edges and lie
 * in or around its old region), in every operation that has it, with its region data (renameGeometry). A split shape: each piece, at the shape's file place; two
 * shapes of one operation merged into one: one membership. Nothing is ever removed: a key with no successor (its edges deleted, or its outline opened: a side
 * trimmed or made construction) stays as it is, and comes back when the outline is whole again (construction turned off). A pure function of the store and the
 * sketch, run where the plan is read against a sketch that may have been edited since: Prepare built (prepare-stage.js mountPrepare), the Review entered
 * (main.js), an undo / redo step restored (prepare-stage.js restoreCutPlanFromHistory) and a document read (reconcileStore). Not an undo step of its own:
 * the next step's snapshot carries the followed keys.
 * TASK 841: then a part's LEVELS follow the part (relief-frame.js followReliefs): a relief whose outline was moved / rotated since has its levels put where it is now.
 */
export function followDesign(state) {
  const moved = followKeys(state);
  followReliefs(state, { keys: regionKeys(), regionOf, setRegion });
  return moved;
}
function followKeys(state) {
  const keys = [...new Set([...storeOps().flatMap((op) => op.geometry.map((r) => r.key)), ...regionKeys()])].filter((k) => parseKey(k).kind === 'loop');
  if (!keys.length) return 0;
  const live = new Set(findLoops(state).map((l) => l.id));
  const stale = keys.filter((k) => !live.has(parseKey(k).id));
  if (!stale.length) return 0; // nothing edited away: no polygon is sampled
  const { loops } = loopsWithPolygons(state);
  const rename = new Map();
  for (const key of stale) {
    const next = loopSuccessors(parseKey(key).id, state, loops);
    if (next.length) rename.set(key, next.length === 1 ? keyOf('loop', next[0]) : next.map((n) => keyOf('loop', n)));
  }
  renameGeometry(rename);
  followRenames(rename); // TASK S3: a renamed shape's memberships are out of date (generated for the shape before the edit), not new ones
  return rename.size;
}
// the stale chain / loop keys of a plan that move (rename) or go (remove): see reconcileCutPlan
function staleKeyMoves(state, loops, chains, keys) {
  const loopIds = new Set(loops.map((l) => l.id)), chainIds = new Set(chains.map((c) => c.id));
  const has = new Set(keys);
  const shapeById = new Map((state.shapes || []).map((sh) => [sh.id, sh]));
  const shapeIds = new Set(shapeById.keys());
  const isBezier = (id) => (shapeById.get(id) || {}).type === 'bezier';
  const nearBezier = new Set(loops.filter((l) => l.edges.some(isBezier)).flatMap((l) => l.edges)); // the edges of loops that have a bezier edge
  const rename = new Map(), remove = new Set();
  for (const key of keys) {
    const { kind, id } = parseKey(key);
    const stale = (kind === 'chain' && !chainIds.has(id)) || (kind === 'loop' && !loopIds.has(id));
    if (!stale || !id.startsWith(kind + '_')) continue;
    const named = id.slice(kind.length + 1);
    if (kind === 'chain' && loopIds.has('loop_' + named) && !has.has(keyOf('loop', 'loop_' + named))) { rename.set(key, keyOf('loop', 'loop_' + named)); continue; }
    const members = idsNamedBy(named, shapeIds);
    if (members && members.some((m) => isBezier(m) || nearBezier.has(m))) remove.add(key);
  }
  return { rename, remove };
}

/**
 * keepHolesFromOtherSketches(state, plan) -> { keptHoles, lostHoles } (a STORED v2 plan map: the v2 migration's) — TASK 774 (owner turn 2357), run ONCE where a Shaper document SAVED BEFORE
 * the same-sketch hole rule is read (shaper-doc.js applyShaperDoc: a sidecar `version` below 2). Commit 27c00a4 made a derived face's automatic holes
 * same-sketch only (#core/profile-model.js directlyContainedLoops); a stored `loop:<id>` record on a face whose holes were drawn in ANOTHER sketch then
 * derives without them (a Pocket clears through its islands, an Outside plate loses its hole cuts). Such a record keeps the geometry it was saved with:
 * it MOVES (its settings, its place in the plan) to an explicit combined profile with those holes ('profile:<id>', the existing makeProfile, the
 * same as a Combine: visible in Design, Uncombine undoes it), and is counted in `keptHoles` (the one-time notice).
 * The holes the profile gets = the face's holes under the old rule (holesFromAllSketches) that its cut actually used: every hole for a pocket (a
 * stepped pocket too: its islands stay uncut), the holes WITHOUT their own record for any other cut (TASK 711: a hole with its own record is cut
 * by that record only, so it stays out of the profile and its own record keeps resolving to itself).
 * A record whose old holes cannot go into a profile without changing ANOTHER record (a pocket island with its own record, or a hole already in a
 * combined profile: combined profiles never share a loop, resolveProfileViews) is left as it is and counted in `lostHoles` (the notice names it).
 * A record of a face whose holes the rule did not change (no hole in another sketch; or a face a combined profile already covers) is untouched.
 * Mutates `plan` (order kept) and state.profiles. A NEW cut made after the load follows the same-sketch rule.
 */
export function keepHolesFromOtherSketches(state, plan) {
  const { loops, loopPolys } = loopsWithPolygons(state);
  const loopById = new Map(loops.map((l) => [l.id, l]));
  const shapeById = shapeIndexOf(state);
  const owned = ownedLoopIds(v2PlanEntries(plan), state, loops, loopPolys, CUT_TYPES);
  const covered = (loopId) => { const p = resolveProfileForLoop(loopId, state, loops, loopPolys, { shapeById }); return !!p && !p.isDerived; };
  const rename = new Map();
  let lostHoles = 0;
  for (const [key, rec] of plan) {
    const { kind, id } = parseKey(key);
    if (kind !== 'loop' || !rec || !rec.cutType || !loopById.has(id)) continue;
    const now = resolveProfileForLoop(id, state, loops, loopPolys, { shapeById });
    if (!now || !now.isDerived) continue; // a combined profile covers it: the hole rule never applied
    const before = derivedProfileForLoop(id, loops, loopPolys, state, { holesFromAllSketches: true });
    const t = cutTypeById(rec.cutType);
    const pocket = ((t && t.terraceAs) || rec.cutType) === 'pocket';
    const used = (ids) => (pocket ? ids : ids.filter((h) => !owned.has(h)));
    const holes = used(before.inners);
    const nowHoles = used(now.inners);
    if (holes.length === nowHoles.length && holes.every((h) => nowHoles.includes(h))) continue; // the cut is the same under both rules
    if (holes.some((h) => covered(h) || (pocket && owned.has(h)))) { lostHoles++; continue; }
    const prof = makeProfile(state, loopById.get(id), holes.map((h) => loopById.get(h)));
    rename.set(key, keyOf('profile', prof.id));
  }
  renamePlanKeys(rename, new Set(), plan); // TASK 810: the records and the keys they reference
  return { keptHoles: rename.size, lostHoles };
}

/** The one-time notice of a reconciliation (reconcileCutPlan's counts), or null when nothing needs the user. TASK 878 (owner: a notice only when something
 *  is wrong): only what was LOST is said (a dropped edge cut, a removed cut, a cut that lost its holes); what was moved or kept as it was (an edge cut moved to its
 *  chain, a cut kept on a now-closed outline, holes kept as a combined profile) is the plan working and says nothing. The counts stay in the result. */
export function cutPlanNotice(r) {
  if (!r) return null;
  const groups = [];
  if (r.edgeDropped > 0) groups.push(`${r.edgeDropped} edge cut${r.edgeDropped === 1 ? '' : 's'} dropped from closed loop${r.edgeDropped === 1 ? '' : 's'}`);
  if (r.removed > 0) groups.push(r.removed === 1 ? '1 cut no longer matches a shape and was removed: assign it again' : `${r.removed} cuts no longer match a shape and were removed: assign them again`);
  // TASK 774: keepHolesFromOtherSketches's counts
  if (r.lostHoles > 0) groups.push(r.lostHoles === 1 ? `1 cut no longer has its holes from other sketches (a hole has its own cut): check it in ${COMMON_STEPS.toolpath}` : `${r.lostHoles} cuts no longer have their holes from other sketches (a hole has its own cut): check them in ${COMMON_STEPS.toolpath}`);
  return groups.length ? `Cut plan updated: ${groups.join('; ')}` : null;
}

/**
 * deriveKeyFootprints(key, storedRec, state, loops, loopPolys, owned) — THE ONE composition of the cut derivations for one plan
 * target: effectiveCutRecord -> deriveProfileCuts (#core/stepped-cut deriveCuts: + a stepped cut's terraces) -> deriveCutFootprint. Returns { rec, cuts, footprints } (rec = the effective
 * record the footprints were derived with), or null when the target derives to nothing (stale key). Both Prepare's preview
 * (computeLook) and the 3D Review (planReliefItems) call this; no cut geometry is computed here.
 * `loops` must carry the host-side `polygon` (see loopsWithPolygons); `loopPolys` = { [loop id]: polygon }; `owned` = the loops with
 * their own record in the plan (planOwnedLoops), never cut again as a hole of this target (TASK 711, as the exporter does).
 */
export function deriveKeyFootprints(key, storedRec, state, loops, loopPolys, owned) {
  const e = resolveEntry(key, storedRec); // TASK 792: a part's Contour cuts the part
  if (!e) return null;
  return deriveFootprints(e.target, effectiveCutRecord(e.rec), state, loops, loopPolys, owned); // TASK 450: On line / Guide take no offset (effectiveCutRecord); TASK 817: op-derive.js, the worker's too
}

/**
 * TASK 817: the GENERATED paths. pathsCtx(state, geo) = one reading pass over the plan (op-paths.js pathsContext: the sketch's geometry signature, the plan's owned
 * loops; `geo` = { loops, loopPolys, owned } when the caller has them). pathsOf(key, storedRec, ctx, { request }) = deriveKeyFootprints' result for this plan item
 * as the background generation made it ({ rec, cuts, footprints }; null: it derives to nothing), or UNDEFINED while it is generating / not asked for (a peek:
 * request false; `opId` = the operation it is read for: the open one's edits are generated on OK); itemOf = the whole job's result { paths, levels } (op-derive.js deriveItem: + a Roughing's /
 * Contour's level facts). The same resolution as deriveKeyFootprints (resolveEntry + effectiveCutRecord).
 */
export function pathsCtx(state, geo = null) {
  const g = geo && geo.loops ? geo : loopsWithPolygons(state);
  return pathsContext(state, { loops: g.loops, loopPolys: g.loopPolys, owned: geo && geo.owned ? geo.owned : planOwnedLoops(state, g.loops, g.loopPolys) });
}
/** TASK 817: what a plan item's derivation takes: { target, rec } (rec = the EFFECTIVE record), or null when it has no entry: THE resolution (deriveKeyFootprints'). */
export function pathsInputOf(key, storedRec) {
  const e = resolveEntry(key, storedRec);
  return e ? { target: e.target, rec: effectiveCutRecord(e.rec) } : null;
}
export function itemOf(key, storedRec, ctx, { request = true, opId = null, item = null } = {}) {
  const input = pathsInputOf(key, storedRec);
  if (!input) return { paths: null, levels: null };
  return lookupPaths(ctx, input.target, input.rec, { request, opId, item }); // TASK S3: `item` = the membership read (its out-of-date rule: op-paths.js)
}
export function pathsOf(key, storedRec, ctx, opts) { const it = itemOf(key, storedRec, ctx, opts); return it === undefined ? undefined : it.paths; }
/** TASK 817: the generated paths of an entry already resolved (planEntries: { target, rec }), as pathsOf. */
export function entryPathsOf(target, resolvedRec, ctx, opts) { const it = entryItemOf(target, resolvedRec, ctx, opts); return it === undefined ? undefined : it.paths; }
/** TASK 1153: the whole generated item of an entry already resolved ({ paths, levels }, as itemOf), or undefined while it is generating / not asked for. */
export function entryItemOf(target, resolvedRec, ctx, opts) { return lookupPaths(ctx, target, effectiveCutRecord(resolvedRec), opts); }
/**
 * TASK 1153 (the card's notes section is gone; a REFUSAL stays visible on the operation's Operations list row): why an entry (resolved record `resolvedRec`, its generated
 * item's level facts `levels`) makes NOTHING, in plain words, else null: a Roughing's / Contour's boundary or heights (ROUGHING_REFUSED), a part with no level or no depth,
 * a slope that could not be read. THE words (operations.js describe; levelsNoteItems / steppedNoteItems read the same).
 */
export function nothingToCutWords(resolvedRec, levels) {
  const rec = resolvedRec ? effectiveCutRecord(resolvedRec) : null;
  if (!rec) return null;
  if (rec.levelsOp) {
    const k = levels && levels.bandEmpty ? 'band' : levels && levels.roughingError && ROUGHING_REFUSED[levels.roughingError] ? levels.roughingError : null;
    if (k) return ROUGHING_REFUSED[k];
    if (!rec.slope || hasLevels(rec)) return NO_LEVEL_WORDS;
  }
  if (rec.terraceAs && rec.slope) { const s = steppedSummary(resolvedRec); if (s && s.error) return slopeErrorWords(s.error); }
  return null;
}
/** TASK 1153: the words of a part with no level (or no depth) to cut, and of a slope that could not be read. */
export const NO_LEVEL_WORDS = 'no level, or the part has no depth';
export const slopeErrorWords = (error) => `the slope could not be read (${error})`;
/** TASK S3: whether a plan item (a membership: `item` = '<op id>|<geometry key>') is OUT OF DATE (op-paths.js): an entry resolved (planEntries), or a member item (planMemberItems). */
export function entryOutOfDate(target, resolvedRec, ctx, item, opId = null) { return isOutOfDate(ctx, target, effectiveCutRecord(resolvedRec), item, opId); }
export function itemOutOfDate(key, storedRec, ctx, item, opId = null) { const input = pathsInputOf(key, storedRec); return Boolean(input) && isOutOfDate(ctx, input.target, input.rec, item, opId); }
/** TASK 817: the signature of a plan item's derivation (op-paths.js pathsSig), or null when it has no entry. */
export function pathsSigOf(key, storedRec, ctx) {
  const input = pathsInputOf(key, storedRec);
  return input ? pathsSigFn(ctx, input.target, input.rec) : null;
}

/** TASK 711: the loops that have their own record in `plan` (#core ownedLoopIds over the plan's assigned entries, the set the exporter
 *  derives from the same entries). TASK 798: EVERY operation's, ticked or not (an unticked hole is still its own cut, left out: never cut by its plate). */
export function planOwnedLoops(state, loops, loopPolys) {
  return ownedLoopIds(frameEntries(), state, loops, loopPolys, CUT_TYPES); // TASK 1111: the frame (an operation without a bit still owns its loops)
}

// TASK 817: loopsWithPolygons (the loops of `state` with their host-side polygons + the { id: polygon } map) moved to op-derive.js (the worker needs it); re-exported above.

// A content SIGNATURE for the Review's build cache (FNV-1a of the JSON text): equal signature = equal footprints, so the model can
// reuse the work of an earlier build. Covers the effective record and the cut GEOMETRY (polygons, chain joints), never object identity.
function sigHash(value) {
  const str = JSON.stringify(value); let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h.toString(36) + '.' + str.length.toString(36);
}
const LEVELS_SIG = new WeakMap(); // TASK 792: a levels list (never mutated) -> its content hash, made once
const levelsSig = (levels) => { let h = LEVELS_SIG.get(levels); if (!h) { h = sigHash(levels); LEVELS_SIG.set(levels, h); } return h; };
const cutsSig = (cuts, state) => cuts.map((c) => [c.kind, c.cutType, c.offsetSide, c.isCompound, c.polygon || null, c.outerPoly || null, c.holePolys || null,
  c.chain ? (c.chain.shapes || []).map((sh) => [sh, (sh.joints || []).map((id) => { const j = state.joints.get(id); return j ? [j.x, j.y] : null; })]) : null]);

/**
 * planReliefItems(state, opts) — the cut plan as the 3D Review's input, one item per derived
 * footprint: [{ key, cutType, cutDepth, footprints:[fp], shape }] (TASK 1084: `shape` = the BIT itself, the record's own: the grid carves each footprint's travel
 * with it, a V-bit pocket's planned tip width aside). Stale keys derive to nothing, as in the exporter. TASK 798: `opts` = planRecords' { ticked } (the 3D Review
 * shows the ticked operations); the hole ownership stays the whole plan's (planOwnedLoops), so a ticked cut is derived exactly as with everything ticked.
 * TASK 801: each item also names its operation (`opId`), its membership (`member`: '<op id>|<geometry key>', planEntries' key) and its place among that membership's
 * footprints (`ord`): the Export simulation carves it when the timeline passes its element (cut-timeline.js reliefSchedule). buildRelief reads none of them.
 */
export function planReliefItems(state, opts) {
  const { loops, loopPolys } = loopsWithPolygons(state);
  const owned = planOwnedLoops(state, loops, loopPolys);
  const ctx = pathsCtx(state, { loops, loopPolys, owned }); // TASK 817: the generated paths (the Review waits until nothing is generating: main.js)
  const items = [];

  for (const { id: member, opId, planKey: key, rec: stored } of planMemberItems(opts)) { // TASK 801: the memberships (planRecords' order), so each item names its operation
    if (!stored || !stored.cutType || stored.cutType === STOCK_TYPE_ID) continue; // a Stock loop is the board, not a cut (planStockProfile)
    const d = pathsOf(key, stored, ctx);
    if (!d) continue; // nothing to cut (TASK 817: or not generated yet)
    // TASK 1084 (BUG-731): the BIT as it is, from the stored record: its own diameter (a V-bit pocket is planned with its tip width, d.rec's, but the V cuts with its
    // cone), its angle and flat tip, a tapered bit's cone (TASK 842), a bowl's corner (TASK 852): the height-map carve reads its profile (#core cutter-profile)
    const shape = { cutterShape: stored.cutterShape || 'endmill', cutterAngle: stored.cutterAngle, toolDia: stored.cutterShape === 'vbit' ? Number(stored.toolDia) : d.rec.toolDia,
      ...(stored.cutterShape === 'vbit' ? { tipWidth: vbitTipWidth(stored) } : {}), ...(isTaperedCutter(stored.cutterShape) ? { taperAngle: stored.taperAngle, shankDia: stored.shankDia } : {}), ...(stored.cutterShape === 'bowl' ? { cornerRadius: stored.cornerRadius } : {}) };
    const geo = d.rec.levelsOp ? sigHash(cutsSig(d.cuts, state)) : cutsSig(d.cuts, state); // TASK 792: a Roughing / Contour hashes its geometry ONCE (254 contour passes re-stringified it per item); every other record's signature is the one before 792
    const recSig = d.rec.levelsOp ? sigHash(d.rec.levels ? { ...d.rec, levels: levelsSig(d.rec.levels) } : d.rec) : d.rec; // TASK 792: the same for its record (its part's sections by their own hash, made once per list)
    // (the signature: the record shapes the item; a V-bit's own diameter too, which a V-bit pocket's planned record replaces with its tip width: TASK 1084)
    const mask = chunkMask(opById(opId), d.cuts, { onlyChunk: opts && opts.viewChunk, unit: docUnit(), supportsOwn: Boolean(stored && stored.supports && stored.supportFile === true) }); // TASK 1164
    d.footprints.forEach((fp, i) => {
      if (mask && !mask[i]) return;
      items.push({ key, opId, member, ord: i, sig: sigHash(stored.cutterShape === 'vbit' ? [i, recSig, geo, shape.toolDia] : [i, recSig, geo]), cutType: fp.cutType, cutDepth: fp.terrace ? fp.terrace.depth : fp.hold && fp.hold.depth != null ? fp.hold.depth : d.rec.cutDepth, footprints: [fp], shape }); // TASK 714: a terrace at its own depth; TASK 742: a held cut's pass / gap strip at its own
    });
  }
  return items;
}


/** The key of the Stock loop in the plan ('loop:<id>' | 'profile:<id>'), or null. ONE stock per document: Prepare moves the role, and if a
 *  loaded document somehow holds two, the first in the plan wins. */
export function stockKeyOf() {
  const m = stockMember();
  return m ? m.ref.key : null;
}
/** TASK 894: the Stock's membership (the first in the plan, as stockKeyOf), or null. */
const stockMember = () => membersInFileOrder().find(({ op }) => op.type === STOCK_TYPE_ID) || null;
/** TASK 898: THE Stock operation (one per document, as planStock reads it): the one holding a shape (stockMember), else an EMPTY one; null when there is none. */
const stockOpNow = () => { const m = stockMember(); return m ? m.op : storeOps().find((o) => o.type === STOCK_TYPE_ID && !o.geometry.length) || null; };
// ── TASK 1086 (owner ruling 2026-12-01: "the sim in Fusion needs a stock to realistically cut into"): THE SELECTION BOARD. A design that holds a selection from Fusion
// (a selection entry with its `board`: the import brought it as a Fusion selection, fusion-import.js boardFromStock; never an opened / inserted STL) and has NO
// Stock operation is still cut from a board: the one the selection
// declares, here where the selections' thickness is read (partsThickness): its outline the BOUNDS form (no shape: the design's extent + the declared margin,
// stock.js resolveStock / #core relief-model buildRelief), its thickness FROM THE PARTS ('model': the selections' thicknessMm, re-read at every resolution: recordOf),
// the Stock's own defaults (Sculpted parts sit on: Floor). It is exactly the board the import's automatic EMPTY Stock gave (TASK 898, no longer made), but it is
// NO operation (never in the store, the Operations list or a file). A Stock the user adds (the toolbar) replaces it and starts from it (stockDraft). A design with no
// Fusion selection (drawn, an opened / inserted STL) has none: its board is the declared record's, as before.
// The add-in's SA-42 stock (a picked sketch profile) declares more, kept on the selection entry with its thickness (`board`: fusion-import.js boardFromStock): its
// OUTLINE (the board's outline from above, world coordinates: the board is then that profile, not the bounds form) and its TOP OFFSET (how far the board's top sits
// above the part's top, mm; told with the board, stock.js resolveStock board.topOffsetMm). Several selections declaring one: the LAST one's (the latest picked stock).
// An older payload declares neither: the board above, byte for byte. ──
const SELECTION_BOARD_DEPTH = 'model';
const hasFusionSelection = () => getSelections().some((e) => e.board);
const declaredBoard = () => { let b = null; for (const e of getSelections()) if (e.board && (e.board.outline || e.board.topOffsetMm != null)) b = e.board; return b; };
const selectionBoard = () => ({ type: STOCK_TYPE_ID, settings: { ...settingsPart({ ...defaultCutRecord(), cutType: STOCK_TYPE_ID }), cutDepth: SELECTION_BOARD_DEPTH }, geometry: [], board: declaredBoard() });
/** TASK 1086: THE board's operation: the design's Stock operation (stockOpNow), else the SELECTION BOARD (above), else null (the declared record's board). */
const boardOpNow = () => stockOpNow() || (hasFusionSelection() ? selectionBoard() : null);
/** TASK 898: the Stock operation's thickness read WITHOUT the sketch (stock.js boardThickness): base mm, or null (no Stock; its thickness unset). planStock's, except
 *  that a Stock whose shape no longer derives to a loop still gives its thickness here (planStock then has no Stock: the declared record's). */
export function planStockThickness() { const op = boardOpNow(); return op ? stockThicknessOf(recordOf(op)) : null; } // TASK 1086: the board's (a Stock, else the selection board)
/** TASK 894: a Stock record's thickness: base mm, or null when unset (the declared record's applies). */
const stockThicknessOf = (rec) => { const t = Number(rec.cutDepth); return rec.cutDepth !== 'unset' && Number.isFinite(t) && t > 0 ? t : null; };

/**
 * planStockProfile(state) — TASK 472: the board profile of the Stock loop, or null when there is none (or it no longer
 * derives to a loop). { key, thickness (base mm, or null when unset), outer, holes (closed rings [[x,y],...]), sig }. The rings are the
 * loop polygons the derivation already yields for the target (deriveProfileCuts): the outer loop, and the holes of an explicit combined profile.
 * No geometry is computed here.
 */
export function planStockProfile(state) {
  const key = stockKeyOf();
  if (!key) return null;
  const { loops, loopPolys } = loopsWithPolygons(state);
  const rec = effectiveCutRecord(getPlanRecord(key));
  const cuts = deriveProfileCuts(parseKey(key), rec, state, loops, loopPolys);
  const ring = (poly) => { const r = poly.map((p) => [p.x, p.y]); return r.concat([r[0].slice()]); };
  const outerCut = (cuts || []).find((c) => !c.isHole && c.polygon && c.polygon.length >= 3);
  if (!outerCut) return null;
  // Holes only from an EXPLICIT combined profile ('profile:<id>', made with Combine): the loops merely DRAWN inside a plain Stock loop
  // (the parts to be cut out of the board) are NOT holes of the board; deriveProfileCuts would call them holes of a derived profile.
  const holes = parseKey(key).kind === 'profile' ? cuts.filter((c) => c.isHole && c.polygon && c.polygon.length >= 3).map((c) => ring(c.polygon)) : [];
  const outer = ring(outerCut.polygon);
  return { key, thickness: stockThicknessOf(rec), outer, holes, sig: sigHash([outer, holes]) };
}

/**
 * planStock(state) — TASK 894 (docs/STOCK-MODEL-890.md 2.1): the Stock OPERATION as the board reads it, or null when there is none: { key (its shape; null for an
 * EMPTY Stock), thickness (base mm; null = unset: the declared record's applies), model (that thickness is 'model': the parts', recordOf), profile (planStockProfile;
 * null for an EMPTY Stock) }. One Stock per document: the one holding a shape (stockKeyOf), else an EMPTY one (F1: its thickness is read). A Stock whose shape no
 * longer derives to a loop is none (the declared record, as since task 472).
 */
export function planStock(state) {
  const m = stockMember();
  if (m) {
    const profile = planStockProfile(state);
    return profile ? { key: m.ref.key, thickness: profile.thickness, model: profile.thickness != null && m.op.settings.cutDepth === 'model', profile } : null;
  }
  const op = boardOpNow(); // no Stock holds a shape: the EMPTY one (TASK 898: THE lookup), else TASK 1086 the selection board
  if (!op) return null;
  const thickness = stockThicknessOf(recordOf(op));
  const decl = op.board || null; // TASK 1086: the selection board's declared outline / top offset (an operation has none)
  const profile = decl && decl.outline ? { key: null, outer: decl.outline, holes: [], sig: sigHash([decl.outline, []]) } : null;
  return { key: null, thickness, model: thickness != null && op.settings.cutDepth === 'model', profile, ...(decl ? { topOffsetMm: decl.topOffsetMm } : {}) };
}


/**
 * assignImportedCuts(state, cutRecordByDesc) — TASK 478: connect the cut metadata an SVG import carried (one record per
 * source element, keyed by the shapes' `descId`) to the plan; returns how many cuts were assigned.
 *  - an element that forms ONE closed loop -> 'loop:<id>' (as before);
 *  - a COMPOUND element (several closed subpaths in one <path>: the Fusion add-in's pocket with an island) -> its biggest loop is the outer,
 *    the loops inside it are its HOLES, and the plan gets ONE explicit combined profile ('profile:<id>', makeProfile) with the record: a
 *    pocket with a hole, not two separate pockets (the island must stay uncut); subpaths outside the outer keep their own loop record;
 *  - an open chain keeps today's rule (On Line / Guide, or any record with a depth).
 */
export function assignImportedCuts(state, cutRecordByDesc) {
  if (!cutRecordByDesc || cutRecordByDesc.size === 0) return 0;
  const shapeById = new Map((state.shapes || []).map((sh) => [sh.id, sh]));
  const { loops } = loopsWithPolygons(state);
  const polyArea = (poly) => { let a = 0; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p.x * q.y - q.x * p.y; } return Math.abs(a / 2); };
  const byDesc = new Map(); // descId -> [loop] (loops whose edges all come from that one element)
  for (const loop of loops) {
    const ids = new Set();
    for (const e of (loop.edges || [])) { const sh = shapeById.get(e); if (sh && sh.descId) ids.add(sh.descId); }
    if (ids.size !== 1) continue;
    const d = [...ids][0];
    if (!cutRecordByDesc.has(d)) continue;
    if (!byDesc.has(d)) byDesc.set(d, []);
    byDesc.get(d).push(loop);
  }
  let n = 0;
  for (const [d, list] of byDesc) {
    const rec = cutRecordByDesc.get(d);
    if (list.length === 1) { fileShape(keyOf('loop', list[0].id), { ...rec }, state); n++; continue; }
    const sorted = [...list].sort((a, b) => polyArea(b.polygon) - polyArea(a.polygon));
    const outer = sorted[0];
    const inside = sorted.slice(1).filter((l) => pointInPolygon(outer.polygon, l.polygon[0]));
    const apart = sorted.slice(1).filter((l) => !inside.includes(l));
    if (inside.length) { const prof = makeProfile(state, outer, inside); fileShape(keyOf('profile', prof.id), { ...rec }, state); n++; }
    else { fileShape(keyOf('loop', outer.id), { ...rec }, state); n++; }
    for (const l of apart) { fileShape(keyOf('loop', l.id), { ...rec }, state); n++; }
  }
  for (const c of findOpenChains(state, loops)) {
    for (const sh of (c.shapes || [])) {
      if (!sh.descId || !cutRecordByDesc.has(sh.descId)) continue;
      const rec = cutRecordByDesc.get(sh.descId);
      if (rec.cutType === 'online' || rec.cutType === 'guide' || (rec.cutDepth != null && rec.cutDepth !== 'unset')) {
        const chainKey = keyOf('chain', c.id);
        if (!memberOf(chainKey)) { fileShape(chainKey, { ...rec, cutType: rec.cutType || 'online' }, state); n++; }
      }
    }
  }
  return n;
}
