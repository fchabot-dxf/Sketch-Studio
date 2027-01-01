// packages/core/document.js — the shared PROJECT DOCUMENT format (PERSIST-1).
//
// A versioned, JSON-safe serialize/deserialize pair over the shared sketch geometry: the same fields
// packages/core/sketch-state.js's _captureSnapshot/_restoreSnapshot already treat as "the whole model" for
// undo/redo (joints, shapes, constraints, sketches, activeSketchId, groups) — that's the
// established, already-battle-tested answer in this codebase to "what does the geometry consist of."
// This module wraps the SAME shape in a versioned envelope with a per-host sidecar, for STORAGE (a file,
// IndexedDB) rather than an in-memory undo stack. NOTE: sketch-state.js's undo/redo snapshot is a
// separate, still-duplicate codec for the same fields — flagged in WORK-LOG as a follow-up cleanup
// candidate, not refactored here (out of scope this turn, touches a working, well-tested system).
//
// `hosts` is deliberately OPAQUE to #core — each host embeds its own side-car data (pen colors, cut
// types, board thickness, …) under hosts.<hostName> and is responsible for reading/writing its own key.
// #core never inspects it; this keeps host-specific state out of the shared geometry, matching the
// existing rule that plotter pen colors etc. stay plotter-side.
//
// TASK 1196 (owner: "the project ends up being an SVG"): a shape MAY carry `paint: { stroke, fill }`, each a lowercase #rrggbb or null (none):
// the paint its SVG element had when it was imported with a paint resolver (#ui/sketch-import.js inheritPaint, #ui/svg-paint.js: Pen Plotter's
// import, Trace's Send to Design). It is DATA of the drawing, not of a host: every app round-trips it (shapePaintCopy below: written and read
// back exactly, as its own copy); Pen Plotter seeds a pen per colour from it (apps/penplotter/src/plotter-doc.js seedPaintedShapes); the other
// apps show nothing new. A shape without it is stored exactly as before (no field): DOCUMENT_VERSION is unchanged, an older build keeps it
// along as a shape field it does not read (its shape copy keeps every field).

import { restoreConstraintObject, withoutEditorSessionKeys } from '#core/constraints.js'; // TASK 1161: the editor's transient keys stay out of the document
import { DEFAULT_SKETCH_ID, DEFAULT_SKETCH_NAME } from '#core/sketch-model.js';
import { cloneProfiles } from '#core/profile-model.js';
import { cloneParameters, replaceParameters, namePatternValues } from '#core/parameters.js';
import { ORIGIN_JOINT_ID, ORIGIN_JOINT } from '#core/constants.js';
import { legacyAngleSector } from '#core/angle-sector.js';
import { projectDimLabel } from '#core/dim-label.js';
import { sceneJoints } from '#core/reference-lines.js';
import { dbg } from '#core/debug.js';
import { UNITS, designUnitOf } from '#core/units.js';
import { cloneArtworkSubpaths } from '#core/artwork.js';

// TASK 589: the reason a stored constraint cannot be loaded because of its joints (its `joints` list, or the single `joint` of a
// point-on-line), or null. A joint id must name a joint of the drawing or a reserved axis end (#core/reference-lines.js).
function unknownJointOf(c, scene) {
  const ids = [...(Array.isArray(c && c.joints) ? c.joints : []), ...(c && 'joint' in c ? [c.joint] : [])]
    .map((j) => (j && typeof j === 'object' ? j.id : j)); // a joint may be stored as {id} (addConstraintObject accepts both)
  const bad = ids.find((id) => id == null || !scene.has(id));
  return bad === undefined ? null : (bad == null ? 'a missing joint id' : `unknown joint ${bad}`);
}

// 2 (TASK 535, owner ruling O2): the version that carries dimension names, dimension formulas and geometry.parameters. Always written;
// a version-1 file still loads (parameters absent -> none, every dimension is named on load) but an older build refuses a version-2 file.
// 3 (TASK 553): driving angle dimensions store their measured `sector` (#core/angle-sector.js). An older build would drop it and re-solve
// such an angle modulo 180, so it refuses a version-3 file by the same newer-version rule; version 1 and 2 files load and are converted.
// 4 (TASK 1210, R1): whole imported SVG shapes (`type: 'artwork'`, #core/artwork.js). serializeDocument writes version 4 ONLY when the
// document holds at least one `artwork` shape, and DOCUMENT_VERSION (3) otherwise; validateDocument / deserializeDocument accept 1..4 so
// an older cached build refuses only files that actually need the new build.
export const DOCUMENT_VERSION = 3;
export const MAX_DOCUMENT_VERSION = 4;

/**
 * TASK 1136 (owner 2026-12-06: a phone dropped the tab on a detailed STL relief): a LARGE IMMUTABLE value of a document (a Shaper STL source's mesh text, 9-15 MB)
 * is written in full, and carries beside it the HASH of its content, computed ONCE when the value entered the document: field `<name>` (a string) and field
 * `<name>Hash` (a string) on the same object. What compares documents (#ui/document-buffer-core.js docChangeSig: the autosave's and the open tabs' change
 * signatures) reads the hash, never the text; what saves one writes the text. A document read without the hash (saved before task 1136) gets it when the host
 * reads the value in again (its next capture carries it). The hash is opaque here (#core never inspects `hosts`): the host that writes the value makes it.
 */
export const BLOB_HASH_SUFFIX = 'Hash';

/**
 * TASK 575: a copy of a joint or shape record without its `dragTarget`: the solver's mouse-spring target, which the select tool sets
 * only while the user drags it. It is not part of the drawing: a save (the autosave runs during a long drag), an undo snapshot and a
 * load (a design stored while a drag was in progress) all drop it, so no target outlives its drag.
 */
export function withoutDragTarget(record) {
  const copy = { ...record };
  delete copy.dragTarget;
  return copy;
}

// TASK 1196: a stored / loaded shape's own copy of its `paint` (nothing when it has none), so a document never shares the object with the live
// drawing. Spread AFTER the shape's fields: the key keeps the place it had in the shape.
const shapePaintCopy = (s) => (s && s.paint ? { paint: { ...s.paint } } : {});
// TASK 1210: deep copy of an `artwork` shape's `subpaths` (nothing when absent), so documents never alias live arrays.
const shapeSubpathsCopy = (s) => (s && s.subpaths ? { subpaths: cloneArtworkSubpaths(s.subpaths) } : {});

/**
 * TASK 1120: the design's UNIT (one of #core/units.js UNITS: 'mm' | 'in'), the optional `unit` field of the envelope (read by designUnitOf: a 'cm' design reads as mm). Lengths are stored in mm
 * whatever it says (a stored size means the same length on every computer); the unit is the one the design is SHOWN and typed in (Fusion keeps it in the
 * document too). A document saved before task 1120 has none: documentUnit -> null, and the app shows it in the unit it shows now (#ui/document-buffer-core.js).
 * DOCUMENT_VERSION is unchanged: an older build reads geometry and hosts only, so it opens such a file and ignores the field.
 */
export const documentUnit = (doc) => (doc ? designUnitOf(doc.unit) : null);
/** TASK 1120: whether a stored document holds any drawing (a shape, a point other than the origin, a constraint, a user parameter). */
export function hasGeometry(doc) {
  const g = (doc && doc.geometry) || {};
  return !!((g.shapes || []).length || (g.constraints || []).length || (g.parameters || []).length
    || (g.joints || []).some((e) => (Array.isArray(e) ? e[0] : e && e.id) !== ORIGIN_JOINT_ID));
}

/**
 * serializeDocument(state, { hosts, unit }) → a plain, JSON-safe object.
 *   state: the shared sketch state (joints: Map, shapes/constraints: arrays, plus the optional
 *     sketches/groups/profiles/parameters arrays — whichever a given host's state actually carries; a host without
 *     one of those simply omits it, matching _captureSnapshot's own `undefined` guards).
 *   hosts: optional { <hostName>: <opaque host data> } — embedded verbatim, never interpreted here.
 *   unit: optional, TASK 1120: the design's unit (documentUnit above); written only when it is one of UNITS.
 */
export function serializeDocument(state, { hosts, unit } = {}) {
  const storedShapes = state.shapes.filter((s) => !(s && s.textOutline));
  const hasArtwork = storedShapes.some((s) => s && s.type === 'artwork');
  return {
    version: hasArtwork ? MAX_DOCUMENT_VERSION : DOCUMENT_VERSION,
    ...(UNITS.includes(unit) ? { unit } : {}),
    geometry: {
      // Array of [id, {x,y,fixed,...}] pairs — the SAME shape tests/harness/sketch.js's load() already
      // accepts as one of its input forms, and trivially JSON-safe (a Map is not).
      // TASK 845: a text's LETTERS (shapes and joints marked textOutline, #core/text.js) are derived from the text and never stored: the text
      // shape is (its string, font, style, anchor); its letters are rebuilt from it when the document is read (#ui/text-fonts.js syncTextOutlines)
      joints: Array.from(state.joints.entries()).filter(([, j]) => !(j && j.textOutline)).map(([id, j]) => [id, withoutDragTarget(j)]),
      shapes: storedShapes.map((s) => ({ ...withoutDragTarget(s), joints: s.joints ? [...s.joints] : [], ...shapeSubpathsCopy(s), ...shapePaintCopy(s) })),
      constraints: state.constraints.map((c) => ({
        ...withoutEditorSessionKeys(c), // TASK 1161: the Dimension tool's placement flags are session state (#core/constraints.js EDITOR_SESSION_KEYS)
        joints: c.joints ? [...c.joints] : undefined,
        shapes: c.shapes ? [...c.shapes] : undefined,
      })),
      sketches: Array.isArray(state.sketches) ? state.sketches.map((s) => ({ ...s })) : undefined,
      activeSketchId: state.activeSketchId,
      groups: Array.isArray(state.groups) ? state.groups.map((g) => ({ ...g })) : undefined,
      profiles: Array.isArray(state.profiles) ? cloneProfiles(state.profiles) : undefined,
      parameters: Array.isArray(state.parameters) ? cloneParameters(state.parameters) : undefined,
    },
    hosts: hosts || {},
  };
}

/**
 * validateDocument(doc) → { ok: true } | { ok: false, reason, newer? }
 *   The ONE acceptance check for a stored document (a file, an IndexedDB project, the autosave): an object with a numeric
 *   version this build understands. deserializeDocument runs it first; a file/project loader runs it BEFORE touching any
 *   state so a bad file is refused up front. `newer: true` marks "made by a newer version" (callers word that for the user).
 */
export function validateDocument(doc) {
  if (!doc || typeof doc !== 'object') return { ok: false, reason: 'not a document object' };
  if (typeof doc.version !== 'number') return { ok: false, reason: 'missing version field' };
  if (doc.version > MAX_DOCUMENT_VERSION) {
    return { ok: false, newer: true, reason: `document version ${doc.version} is newer than this app understands (${MAX_DOCUMENT_VERSION})` };
  }
  return { ok: true };
}

/**
 * TASK 741 (owner: "Remove then"): V-carve was removed from Shaper (a V-groove is now a cut with the V-bit cutter shape). A document saved before
 * carries its V-carve records in geometry.vcarves; deserializeDocument never loads them (the state has no such part any more) and reports how many
 * of them had a region picked, so the host can say so once. Nothing is written back: the stored file keeps them until the user saves it.
 */
function removedVcarveCount(doc) {
  const list = doc && doc.geometry && doc.geometry.vcarves;
  return Array.isArray(list) ? list.filter((v) => v && v.region).length : 0;
}

/**
 * deserializeDocument(doc, state) → { ok: true, hosts, unit, removedVcarves, damagedShapes } | { ok: false, reason }
 *   unit (TASK 1120) = the document's unit (documentUnit), null for a document saved without one: the caller shows it (#ui/document-buffer-core.js).
 *   damagedShapes (BUG-305, F-105) = how many shapes of the file name a joint the file does not have (they load as they were, and cannot be drawn):
 *   the host that loads a FILE says so once.
 *   Replaces state's ENTIRE geometry with doc's (lesson: opening a document replaces the whole state,
 *   never blends with what was there — clear every store to default FIRST). Constraints are re-added via
 *   restoreConstraintObject (the SAME validated path undo/redo's _restoreSnapshot uses, with no duplicate check: a saved drawing comes back
 *   exactly, task 1019 — not the
 *   raw engine.addConstraint the load()-only test harness uses, since a persisted document may have
 *   traveled through storage and deserves the same safety net a redo step gets).
 *   A document whose version is NEWER than this build understands is REJECTED (ok:false), never
 *   half-read — the caller decides what to tell the user.
 */
export function deserializeDocument(doc, state) {
  const valid = validateDocument(doc);
  if (!valid.ok) return valid;
  const g = doc.geometry || {};

  state.joints.clear();
  // TASK 554: every sketch has its origin. Set first, so a document without one (the store's empty "New design", a design saved from
  // it, an older file) loads with it; a stored origin replaces this copy below, keeping its own fields and its place (first).
  state.joints.set(ORIGIN_JOINT_ID, { ...ORIGIN_JOINT });
  for (const entry of (g.joints || [])) {
    const [id, j] = Array.isArray(entry) ? entry : [entry.id, entry];
    if (id != null && j) state.joints.set(id, withoutDragTarget(j));
  }

  state.shapes.length = 0;
  state.shapes.push(...(g.shapes || []).map((s) => ({ ...withoutDragTarget(s), joints: s.joints ? [...s.joints] : [], ...shapeSubpathsCopy(s), ...shapePaintCopy(s) })));
  const damagedShapes = state.shapes.filter((s) => s.joints.some((id) => !state.joints.has(id))).length; // BUG-305 (F-105)

  // the parameter list first (TASK 709): a dimension named while loading (a version-1 file) must not take a kept value's name (O10)
  if (Array.isArray(state.parameters)) replaceParameters(state.parameters, g.parameters);

  state.constraints.length = 0;
  const scene = sceneJoints(state.joints);
  for (const c of (g.constraints || [])) {
    // TASK 589: a constraint that names a joint the drawing does not have (null, missing, unknown id), or a solver test constraint
    // (`__temp`) a crash left in a saved drawing, is not loaded: it would stop every solve, so nothing could be dragged. Logged by name.
    const why = c && c.__temp ? 'a temporary test constraint' : unknownJointOf(c, scene);
    if (why) { dbg.warn('document', `[deserializeDocument] dropped constraint ${JSON.stringify(c)}: ${why}`); continue; }
    const raw = { ...c, joints: c.joints ? [...c.joints] : undefined, shapes: c.shapes ? [...c.shapes] : undefined };
    // TASK 621: a legacy free labelPos loads ONTO its dimension line / arc / leader (offset + labelSlide / labelAngle).
    if (raw.labelPos) projectDimLabel(raw, raw.labelPos, state.joints, state.shapes);
    // TASK 553: an angle dimension saved by an older build (no `sector`) is converted here, the one load path, from the loaded geometry
    const proto = legacyAngleSector(raw, state.joints, state.shapes);
    restoreConstraintObject(state, proto);
  }
  // TASK 694 (migration): a pattern saved before its values were named gets their names now, in constraint order, after the whole file is
  // loaded (a name is never one a later constraint of the file carries). Names only: no value, no geometry changes.
  for (const c of state.constraints) namePatternValues(state.constraints, c, state.parameters);

  if (Array.isArray(state.sketches)) {
    state.sketches.length = 0;
    const restored = g.sketches && g.sketches.length ? g.sketches : [{ id: DEFAULT_SKETCH_ID, name: DEFAULT_SKETCH_NAME, visible: true }];
    state.sketches.push(...restored.map((s) => ({ ...s })));
  }
  if ('activeSketchId' in state) state.activeSketchId = g.activeSketchId || DEFAULT_SKETCH_ID;

  if (Array.isArray(state.groups)) {
    state.groups.length = 0;
    state.groups.push(...(g.groups || []).map((x) => ({ ...x })));
  }
  if (Array.isArray(state.profiles)) {
    state.profiles.length = 0;
    state.profiles.push(...cloneProfiles(g.profiles || []));
  }

  // Selection/active-tool state is session UI, not document content — matches _restoreSnapshot clearing it.
  if (state.selectedJoints instanceof Set) state.selectedJoints.clear();
  if (state.selectedConstraints instanceof Set) state.selectedConstraints.clear();
  if (state.selectedShapes instanceof Set) state.selectedShapes.clear();
  if ('enteredGroupId' in state) state.enteredGroupId = null; // TASK 751: the entered user group is session UI too
  state.active = null;

  // TASK 741: g.vcarves (a document saved while Shaper had V-carve) is not loaded (above: no state part reads it); removedVcarves = how many had a region
  return { ok: true, hosts: doc.hosts || {}, unit: documentUnit(doc), removedVcarves: removedVcarveCount(doc), damagedShapes };
}
