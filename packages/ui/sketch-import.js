// packages/ui/sketch-import.js — TASK 566: the ONE importer of an SVG or a DXF file into a Design canvas (a #core sketch).
//
// It does the host half of the import that used to be copied in Shaper, Pen Plotter and Trace: parse the SVG, walk the DOM threading the
// composed CTM, hand the descriptors to the PURE #core/svg-import (or the DXF text to #core/dxf-import), then land the result as ONE new
// named active sketch in ONE undo step. What differs between hosts is DECLARED as options, never branched on a host name:
//
//   importIntoSketch(text, fileName, controller, options) -> { ok, message, imported, sketch, format, fitted, closeOffer }
//     closeOffer (TASK 760): the near-closed outlines offered for closing in one notice (#ui/close-path-actions.js offerToCloseImported), or null
//     the parser is picked by the file extension, else by the sniffed content (looksLikeDxf); `controller.state` is the #core state and
//     `controller.svg` its canvas: TASK 570: the view is fitted to the IMPORTED shapes (the app's own fitToDrawing, here and nowhere else;
//     options.frame (optional) = () => { shapes, joints } the host wants framed instead of the imported shapes (TASK 573).
//     `fitted` = the view was set now, false when the canvas has no size yet: the fit is then armed for its first size).
//     The snapshot of the import's undo step also carries the host's data (state.hostSnapshot declared `asked`: Pen Plotter), so ONE undo
//     puts back what afterImport changed.
//     options.idPrefix        shape-id prefix (default: 'svg' / 'dxf')
//     options.silentTags      Set of lower-case tags that are structural, not dropped geometry (default: metadata title desc defs style)
//     options.inheritPaint    (el, parentPaint) -> paint: when given, the walk threads a paint down the tree and every descriptor carries
//                             it as `paint` (Pen Plotter: fill / stroke -> its pen styles); TASK 1196: each imported SVG shape then keeps its
//                             element's paint as its `paint` field { stroke, fill } (#core/document.js: lowercase #rrggbb, null = none), so the
//                             colours travel with the design (Pen Plotter, Trace's Send to Design). Without it the shapes carry no paint.
//     options.describeElement (el) -> extra descriptor fields (Shaper: the element's cut record)
//     options.keepDescIds     keep `descId` on the imported shapes (Shaper: the cut plan is keyed by it); default: removed after afterImport
//     options.showDesign      () -> void: TASK 706, how the host shows its Design view; called FIRST (an import lands in Design, shown: the canvas then
//                             has its size for the fit, and the host's status line is seen). Omitted (Trace: it shows its Edit tab itself), the stage is not changed
//     options.afterImport     (ctx) -> string | void, called once the shapes are in the sketch (ctx = { controller, state, format, fileName,
//                             descs, shapes, joints, sketch, root }); a returned string is added to the status message
//   mountImportDrop(el, run, { onHover })   a file dropped on `el` runs run(text, fileName)
//
// The entry in the File menu is declared ONCE here (importSidebarAction) and mounted by every host of the shared sidebar: sidebar-projects.js
// (SketchStudio, Shaper, Pen Plotter) and Trace's own createAppSidebar call; project-actions.js lists it in the project manager too.

import { computeImportScale, importSvgGeometry, multiplyMatrix, parseTransform, IDENTITY_MATRIX } from '#core/svg-import.js';
import { importDxf, looksLikeDxf } from '#core/dxf-import.js';
import { addSketch, activateSketch } from '#core/sketch-model.js';
import { groupImported } from '#core/group-model.js'; // TASK 751 / 756: the import lands grouped, in every app
import { newShapeId } from '#core/shape-id.js';
import { landImportedGeometry } from '#core/shapes.js'; // TASK 789 / 1036: THE import landing (an imported arc gets the structural constraints a drawn arc gets)
import { fitToDrawing } from './input-handlers/pan-zoom.js';
import { browserFileSeam, IMPORT_FILE_PICK, PROJECT_FILE_EXT } from './project-file.js';
import { track } from './analytics.js'; // TASK 738: an SVG / DXF imported
import { showNotification } from './notification-manager.js';
import { offerToCloseImported } from './close-path-actions.js'; // TASK 760: near-closed outlines are OFFERED for closing (one notice, never closed unasked)

export const IMPORT_ACTION_LABEL = 'Import SVG / DXF…';

/** Pick an SVG / DXF with the file chooser and hand its text to `importFile(text, fileName)`; resolves null when the picker was cancelled. */
export async function pickAndImport(importFile) {
  const picked = await browserFileSeam.open(IMPORT_FILE_PICK);
  if (!picked) return null;
  await importFile(picked.text, picked.name);
}

/** The File-menu action for createAppSidebar's `actions`. `getSidebar()` is the sidebar it is mounted in (read at click time): a failure shows in
 *  its drawer and changes nothing; success closes the drawer (the host shows the import's own status). */
export function importSidebarAction({ importFile, getSidebar, icon }) {
  return {
    id: 'import-file', label: IMPORT_ACTION_LABEL, icon, keepOpen: true,
    tooltip: 'Import an SVG (e.g. the Shaper Fusion add-in) or a Fusion sketch DXF into a new sketch',
    onClick: async () => {
      const sidebar = getSidebar();
      try { await pickAndImport(importFile); sidebar.close(); } catch (e) { sidebar.notify(e.message || String(e), 'error'); }
    },
  };
}

const SVG_IMPORT_TAGS = new Set(['line', 'rect', 'circle', 'ellipse', 'polyline', 'polygon', 'path']);
const DEFAULT_SILENT_TAGS = new Set(['metadata', 'title', 'desc', 'defs', 'style']); // structural, not dropped geometry

/** Parse SVG text into its root <svg> element; throws an Error with a readable message. */
export function parseSvgText(text) {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const err = doc.querySelector('parsererror');
  if (err) throw new Error(err.textContent.replace(/\s+/g, ' ').trim().slice(0, 200));
  const svg = doc.documentElement;
  if (!svg || svg.tagName.toLowerCase() !== 'svg') throw new Error('Root element is not <svg>');
  return svg;
}

// The DOM walk: per-element descriptors { tag, ctm, descId, [paint], ...rawAttrs }, threading the composed CTM down the tree so nested group
// art (potrace / Illustrator / Inkscape wrap ALL art in one transformed group) imports placed + un-flipped. Unsupported tags are collected.
function svgDescriptors(svg, { silentTags = DEFAULT_SILENT_TAGS, inheritPaint = null, describeElement = null, whole = false } = {}) {
  const descs = [], skippedEls = [];
  let descSeq = 0;
  const readFillRule = (el, inherited) => {
    const raw = (el.getAttribute && el.getAttribute('fill-rule')) || (el.style && el.style.fillRule) || '';
    const v = String(raw).trim().toLowerCase();
    return v === 'evenodd' || v === 'nonzero' ? v : inherited;
  };
  const walk = (parent, ctm, paint, fillRule) => {
    for (const el of parent.children) {
      const tag = (el.tagName || '').toLowerCase();
      const tf = (el.getAttribute && el.getAttribute('transform')) || '';
      const elCtm = tf ? multiplyMatrix(ctm, parseTransform(tf)) : ctm;
      const elPaint = inheritPaint ? inheritPaint(el, paint) : null;
      const elFillRule = whole ? readFillRule(el, fillRule) : null;
      if (tag === 'g' || tag === 'svg') { walk(el, elCtm, elPaint, elFillRule); continue; } // groups (and a nested svg) recurse
      if (!SVG_IMPORT_TAGS.has(tag)) { if (tag && !silentTags.has(tag)) skippedEls.push('<' + tag + '>'); continue; }
      const a = (n) => el.getAttribute(n);
      const elementId = el.getAttribute('id'); // TASK 751: names the element's group (groupImport)
      const base = { tag, ctm: elCtm, descId: 'desc_' + (descSeq++), ...(elementId ? { elementId } : {}), ...(elPaint ? { paint: elPaint } : {}), ...(elFillRule ? { fillRule: elFillRule } : {}), ...(describeElement ? describeElement(el) : {}) };
      if (tag === 'line') descs.push({ ...base, x1: a('x1'), y1: a('y1'), x2: a('x2'), y2: a('y2') });
      else if (tag === 'rect') descs.push({ ...base, x: a('x'), y: a('y'), width: a('width'), height: a('height'), rx: a('rx'), ry: a('ry') });
      else if (tag === 'circle') descs.push({ ...base, cx: a('cx'), cy: a('cy'), r: a('r') });
      else if (tag === 'ellipse') descs.push({ ...base, cx: a('cx'), cy: a('cy'), rx: a('rx'), ry: a('ry') });
      else if (tag === 'polyline' || tag === 'polygon') descs.push({ ...base, points: a('points') });
      else if (tag === 'path') descs.push({ ...base, d: a('d') });
    }
  };
  walk(svg, IDENTITY_MATRIX, inheritPaint ? { fill: null, stroke: null } : null, whole ? readFillRule(svg, 'nonzero') : null);
  return { descs, skippedEls };
}

// the skipped elements as { tag, reason, count } rows, like the parsers' own stats.skipped
function skipRows(skippedEls, parserSkipped) {
  const rows = (parserSkipped || []).map((s) => ({ ...s }));
  for (const tag of skippedEls) { const r = rows.find((x) => x.tag === tag && x.reason === 'not imported'); if (r) r.count++; else rows.push({ tag, reason: 'not imported', count: 1 }); }
  return rows;
}

// TASK 751: a piece's group is named after its SVG element's id when the piece is exactly that element's shapes (a letter drawn as
// one <path id="A">); otherwise (a DXF, an element of several pieces, a piece of several elements) groupImported numbers it.
function elementNamer(descs, shapes) {
  const idOf = new Map(descs.filter((d) => d.elementId).map((d) => [d.descId, d.elementId]));
  const descOf = new Map(shapes.map((s) => [s.id, s.descId]));
  const count = new Map();
  for (const s of shapes) count.set(s.descId, (count.get(s.descId) || 0) + 1);
  return (piece) => {
    const d = descOf.get(piece.shapeIds[0]);
    return idOf.has(d) && piece.shapeIds.every((id) => descOf.get(id) === d) && count.get(d) === piece.shapeIds.length ? idOf.get(d) : null;
  };
}

// TASK 1196: every shape of an SVG element keeps that element's resolved paint (the descriptor's, threaded by options.inheritPaint) as its own copy
function stampPaint(descs, shapes) {
  const paintOf = new Map(descs.map((d) => [d.descId, d.paint]));
  for (const s of shapes) {
    const p = paintOf.get(s.descId);
    if (p) s.paint = { stroke: p.stroke || null, fill: p.fill || null };
  }
}

export function importIntoSketch(text, fileName, controller, options = {}) {
  if (options.showDesign) options.showDesign();
  const st = controller.state;
  const format = looksLikeDxf(fileName, text) ? 'dxf' : 'svg';
  const fail = (message) => ({ ok: false, message, imported: 0, sketch: null, format });
  const genJ = () => st.genJ();
  const idPrefix = newShapeId(options.idPrefix || format);

  let parsed, descs = [], root = null, label, assumed = false, construction = 0, skipped;
  if (format === 'dxf') {
    // DXF (Fusion: right-click the sketch > Save As DXF): true lines / arcs / circles / beziers, static, units from $INSUNITS,
    // DASHED lines = construction geometry. A malformed file is a readable status, never a throw into the UI.
    const res = importDxf(text, { genJ, idPrefix });
    if (res.error) return fail('Import failed: ' + res.error);
    parsed = res;
    ({ label, assumed } = res.stats); construction = res.stats.construction || 0;
    skipped = skipRows([], res.stats.skipped);
  } else {
    let svg; try { svg = parseSvgText(text); } catch (e) { return fail('Import failed: ' + e.message); }
    let skippedEls;
    ({ descs, skippedEls } = svgDescriptors(svg, options));
    root = { width: svg.getAttribute('width'), height: svg.getAttribute('height'), viewBox: svg.getAttribute('viewBox') };
    const sc = computeImportScale(root);
    label = sc.label; assumed = sc.assumed;
    parsed = importSvgGeometry(descs, { genJ, scale: sc.scale, idPrefix, whole: !!options.whole });
    skipped = skipRows(skippedEls, parsed.stats.skipped);
  }
  const { joints, shapes } = parsed;
  if (options.inheritPaint) stampPaint(descs, shapes); // TASK 1196: a DXF has no descriptors, so none of its shapes gets a paint
  const skipN = skipped.reduce((n, s) => n + s.count, 0);
  if (!shapes.length) return fail('Nothing imported' + (skipN ? ` · ${skipN} skipped` : ''));

  // ONE undo step: the state before the import is saved once, then the sketch + its joints + its shapes are added.
  st.saveState('import ' + (fileName || 'file'), { host: true });
  const sketch = addSketch(st, (fileName || 'Imported').replace(/\.(svg|dxf)$/i, '') || 'Imported');
  activateSketch(st, sketch.id);
  landImportedGeometry(st, joints, shapes);
  // TASK 751 / 756: every app has user groups: the import lands grouped in the app (#core/group-model.js groupImported): each profile (an
  // outline with its holes) / open chain one group, the whole file one group around them; the same undo step as the import
  groupImported(st, shapes, { fileName: sketch.name, nameOf: elementNamer(descs, shapes) });

  const extra = options.afterImport ? options.afterImport({ controller, state: st, format, fileName, descs, shapes, joints, sketch, root }) : null;
  if (!options.keepDescIds) for (const s of shapes) delete s.descId;

  // TASK 570: frame the imported shapes (not the whole drawing): the same fit a restored drawing gets, through a view of the state that holds only them.
  // TASK 573: a host may declare WHAT is framed instead: options.frame() -> { shapes, joints } (e.g. Pen Plotter: its paper rectangle). Still ONE fit.
  const framed = options.frame ? options.frame() : { shapes };
  const fitted = fitToDrawing(controller.svg, Object.create(st, Object.fromEntries(Object.entries(framed).map(([k, v]) => [k, { value: v }]))));

  if (format === 'dxf') track('import:dxf'); else track('import:svg'); // TASK 738: the format only, never the file name
  // TASK 760: the import's outlines that are ALMOST closed (#core/close-path.js nearClosedChains) are offered in ONE notice with a "Close them"
  // action (the shared toast, every app); nothing is closed unless the user picks it, and that is its own undo step after the import's
  const closeOffer = offerToCloseImported(st, shapes, showNotification);
  const detail = skipped.map((s) => `${s.tag} ${s.reason} ×${s.count}`).join('; ');
  const message = `Imported ${shapes.length} ${shapes.length === 1 ? 'shape' : 'shapes'} → ${sketch.name} @ ${label}${assumed ? ' (assumed)' : ''}` +
    (construction ? ` · ${construction} construction` : '') + (extra ? ` · ${extra}` : '') + (skipN ? ` · ${skipN} skipped/degraded: ${detail}` : '');
  return { ok: true, message, imported: shapes.length, sketch, format, fitted, closeOffer };
}

/** A file dropped on `el` runs run(text, fileName) (the first file; the parser is picked from the name / content). onHover(bool) shows a drop cue. */
/** TASK 759: the event a drop target dispatches (bubbling, cancelable; detail { name, text }) for a dropped DESIGN FILE (.sketch.json): it is a document to open,
 *  not a drawing to import. The shared sidebar (sidebar-projects.js) opens it as a tab and cancels the event; nobody cancelled it (a host with no project
 *  layer: Shaper in Fusion) -> it goes to the import as before (which refuses it with its message). */
export const OPEN_DOCUMENT_EVENT = 'sk-open-document';
export function mountImportDrop(el, run, { onHover = null } = {}) {
  const hasFiles = (e) => !!(e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files'));
  el.addEventListener('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); if (onHover) onHover(true); });
  // dragleave also fires when the pointer crosses onto a CHILD: only report leaving when it truly left
  el.addEventListener('dragleave', (e) => { if (onHover && !el.contains(e.relatedTarget)) onHover(false); });
  el.addEventListener('drop', async (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault(); if (onHover) onHover(false);
    const f = e.dataTransfer.files && e.dataTransfer.files[0];
    if (!f) return;
    const text = await f.text();
    if (f.name.toLowerCase().endsWith(PROJECT_FILE_EXT)) {
      const open = new CustomEvent(OPEN_DOCUMENT_EVENT, { bubbles: true, cancelable: true, detail: { name: f.name, text } });
      if (!el.dispatchEvent(open)) return; // opened as a document
    }
    await run(text, f.name);
  });
}
