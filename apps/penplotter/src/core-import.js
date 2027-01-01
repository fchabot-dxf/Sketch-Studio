// apps/penplotter/src/core-import.js — UNIFY-5 / TASK 478 / TASK 566: import an SVG or a DXF into the #core SKETCH (constrainable, shown in the
// Design tab) through the ONE shared importer (#ui/sketch-import.js). What is the plotter's own is declared as options: the paint resolver
// (each element's fill / stroke), the extra structural tags, the shape-id prefix, and afterImport, which gives every imported shape its
// DIGITAL style -> state.shapeStyles (the UNIFY-4c nearest-pen map derives the physical pen), a pen for every colour, marks the geometry
// STATIC (imported art DISPLAYS in its pen colours via the underlay; select a subset to constrain it) and sets the paper size.
// Unsupported / degraded elements are COUNTED + surfaced (IMPORT-3) by the shared message, never silently dropped.

import { computeImportSize } from '#core/svg-import.js';
import { importIntoSketch } from '#ui/sketch-import.js';
import { state, makeShapeStyle, DEFAULT_STROKE_WIDTH } from './state.js';
import { inheritPaint } from '#ui/svg-paint.js'; // TASK 1196 (UNIFY-7): THE paint resolver, shared
import { paintStyle, styleShape } from './plotter-doc.js'; // TASK 1196: a paint's style + pens + static mark, ONE rule for the import and an opened design
import { setDocSize } from './settings.js';                  // IMPORT-DOC-SIZE: the import defines the paper size

const SILENT_TAGS = new Set(['metadata', 'title', 'desc', 'defs', 'style', 'clippath', 'lineargradient', 'radialgradient']);

// returns the paper-size note of the status message when the import changed the paper (`paperSet` reports it to the caller)
function afterImport({ descs, shapes, root }, paperSet) {
  const byDesc = new Map(descs.map((d) => [d.descId, d]));
  const styleOf = new Map(); // descId -> the style record of that element (one per element, copied per shape)
  const black = makeShapeStyle('#000000', null, DEFAULT_STROKE_WIDTH); // a DXF carries no paint: every shape gets the default pen
  for (const s of shapes) {
    const d = byDesc.get(s.descId);
    if (d && !styleOf.has(s.descId)) styleOf.set(s.descId, paintStyle(d.paint)); // STYLE-1: from the element's RESOLVED paint (plotter-doc.js)
    styleShape(s.id, d ? styleOf.get(s.descId) : black); // TASK 1196: the SAME per-shape rule a design opened with painted shapes is seeded by
  }
  // IMPORT-DOC-SIZE: the SVG's size (from the SAME scale its coordinates were baked with) defines the paper; null = unknowable -> keep the doc
  const size = root ? computeImportSize(root) : null;
  if (size && setDocSize(size.w, size.h)) { paperSet(); return `paper ${state.doc.w}×${state.doc.h} mm`; }
  return null;
}

// TASK 573: an import in Pen Plotter frames the whole PAPER (the sheet is the working area), not just the imported art: the shared importer's
// one fit is told to frame the paper rectangle (four lines on four corner joints), whether or not the import changed the paper size.
function paperFrame() {
  const { w, h } = state.doc;
  const joints = new Map([['paper-a', { x: 0, y: 0 }], ['paper-b', { x: w, y: 0 }], ['paper-c', { x: w, y: h }], ['paper-d', { x: 0, y: h }]]);
  const ids = [...joints.keys()];
  return { joints, shapes: ids.map((id, i) => ({ id: 'paper-' + i, type: 'line', joints: [id, ids[(i + 1) % 4]] })) };
}

/** Import `text` (an SVG or a DXF) into controller's #core sketch. Returns the shared result plus `docSet` (the paper size was changed).
 *  showDesign(): TASK 706, how the page shows its Design stage (sketch-stage.js): the shared importer calls it first, so the import lands in Design, shown. */
export function importFileToCore(text, fileName, controller, { showDesign = null } = {}) {
  let docSet = false;
  const res = importIntoSketch(text, fileName, controller, { showDesign, idPrefix: 'imp', frame: paperFrame, silentTags: SILENT_TAGS, inheritPaint, whole: true, afterImport: (ctx) => afterImport(ctx, () => { docSet = true; }) });
  return { ...res, docSet };
}
