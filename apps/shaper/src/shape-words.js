// apps/shaper/src/shape-words.js — TASK 1115: the WORDS of a shape in an operation's card ("3D model 125 × 133 mm · GreenMan.stl", "Circle Ø 20 mm", "Open line 160 mm"),
// DECLARED in ONE table (SHAPE_WORDS). PURE (no DOM): prepare-view.js shapeLabel gathers the shape's facts and asks describeShape; the card's row, its X's aria-label and its
// title all show this one text.
//
// A label = WHAT it is, its SIZE, then (for a shape that came from somewhere) its NAME:   <what> <size> · <name>   /   <what> <size>  (nothing to name). The name is LAST because a
// phone's row (390 px) ellipsises its end (cut-panel.js: CSS; the full words are in the row's title): what it is and how big stay in view.
// WHAT comes from the shape's SOURCE when the app knows it (the data it holds, never a guess):
//   3D model    a selection-list entry of kind 'stl' (selection-list.js; stl-import.js): the file name (stl-source.js name, else the entry's text)
//   Fusion …    any other selection-list entry (a Fusion "Add selection": its payload's source.kind 'body' / 'face' / 'sketch', source.name)
//   Text        a text's letters (#core/text.js textOf): the text's first line
//   Imported SVG / DXF   shapes minted by the shared importer (#ui/sketch-import.js: ids "svg<time>_<n>_s<k>" / "dxf…", idPrefix = the format): the name is the sketch the import
//               made, which the importer names after the file (extension dropped; a sketch renamed since shows its new name; the format is not stored anywhere else)
// else (drawn in Design) from its FORM, a plain geometric fact: one circle -> Circle Ø; four straight edges at right angles -> Rectangle; the sides of a Polygon constraint
// -> Polygon (N sides); any other closed outline -> Drawn shape. A combined shape and an open line keep their form words (a source only adds its name).
// What the data does NOT say is not guessed: a slot, a rounded rectangle or a hand-closed outline of lines / arcs is a Drawn shape; an STL / Fusion shape is not told
// further (a body's face from its body) than its selection says.
import { textOf } from '#core/text.js';

const SIDE = 1e-6; // a corner is a right angle when |cos| of its edges is below this

// the FORMS (a shape with no source, and the profile / chain words whatever the source)
const FORMS = {
  circle: { word: () => 'Circle', size: 'diameter' },
  rectangle: { word: () => 'Rectangle', size: 'box' },
  polygon: { word: (f) => `Polygon (${f.sides} sides)`, size: 'box' },
  drawn: { word: () => 'Drawn shape', size: 'box' },
  profile: { word: () => 'Combined shape', size: 'box', gone: 'Combined shape' },
  chain: { word: () => 'Open line', size: 'length', gone: 'Open line' },
  loop: { gone: 'Shape' },
};
// the SOURCES (a closed shape that came from somewhere: its word and its name replace the form's)
const FUSION_KINDS = { body: 'Fusion body', face: 'Fusion face', sketch: 'Fusion sketch' };
const FUSION_NO_NAME = 'selection'; // selection-edit.js: what a payload with no source.name is called
const SOURCES = {
  stl: { word: () => '3D model', name: (s) => s.name },
  fusion: { word: (s) => FUSION_KINDS[s.kind] || 'Fusion selection', name: (s) => (s.name && s.name !== FUSION_NO_NAME ? s.name : '') },
  text: { word: () => 'Text', name: (s) => `"${s.name}"` },
  svg: { word: () => 'Imported SVG', name: (s) => s.name },
  dxf: { word: () => 'Imported DXF', name: (s) => s.name },
};
export const SHAPE_WORDS = { forms: FORMS, sources: SOURCES };

const IMPORT_ID = /^(svg|dxf)\d/; // sketch-import.js: idPrefix = newShapeId(format)

/**
 * The source of a shape: { id, name, kind } or null (drawn in Design).
 * shapes: the state's shapes of the target; selections: selection-list.js getSelections(); stlSourceOf(entry id): stl-source.js (a file's name).
 */
export function sourceOf(shapes, state, selections, stlSourceOf) {
  const ids = new Set(shapes.map((s) => s.id));
  const entry = selections.find((e) => (e.shapeIds || []).some((id) => ids.has(id)));
  if (entry) {
    if (entry.kind === 'stl') { const src = stlSourceOf(entry.id); return { id: 'stl', name: (src && src.name) || entry.text || '' }; }
    return { id: 'fusion', kind: entry.kind, name: entry.name || '' };
  }
  for (const s of shapes) {
    const t = textOf(state, s);
    if (t) return { id: 'text', name: String(t.text || '').split('\n')[0] };
  }
  const first = shapes[0];
  const m = first && IMPORT_ID.exec(first.id);
  if (m) { const sk = (state.sketches || []).find((k) => k.id === first.sketchId); return { id: m[1], name: sk ? sk.name : '' }; }
  return null;
}

/** The form of a CLOSED outline: 'circle' | 'rectangle' | 'polygon' | 'drawn' (+ sides). polygon: the loop's corners in order. */
export function formOf(shapes, state, polygon) {
  if (shapes.length === 1 && shapes[0].type === 'circle') return { id: 'circle', diameter: 2 * shapes[0].radius };
  const sides = (state.constraints || []).find((c) => c.type === 'polygon' && Array.isArray(c.shapes) && shapes.every((s) => c.shapes.includes(s.id)) && c.shapes.length === shapes.length);
  if (sides) return { id: 'polygon', sides: shapes.length };
  if (shapes.length === 4 && shapes.every((s) => s.type === 'line') && polygon.length === 4) {
    let square = true;
    for (let i = 0; i < 4; i++) {
      const a = polygon[i], b = polygon[(i + 1) % 4], c = polygon[(i + 2) % 4];
      const ux = b.x - a.x, uy = b.y - a.y, vx = c.x - b.x, vy = c.y - b.y, d = Math.hypot(ux, uy) * Math.hypot(vx, vy);
      if (!d || Math.abs(ux * vx + uy * vy) / d > SIDE) square = false;
    }
    if (square) return { id: 'rectangle' };
  }
  return { id: 'drawn' };
}

/**
 * The label of one shape of an operation.
 *   facts: { kind: 'loop' | 'profile' | 'chain', shapes: its outline's state shapes, polygon: its outline's corners ([{x, y}], null when it is gone), length: an open line's
 *   length in base mm, state, selections, stlSourceOf }; fmt(mm) -> the length text in the document unit; unit: its name.
 */
export function describeShape(facts, { fmt, unit }) {
  const { kind, polygon } = facts;
  if (kind === 'chain' ? !(facts.length >= 0) || !facts.shapes.length : !polygon || !polygon.length) return `${(FORMS[kind] || FORMS.loop).gone} (no longer in the design)`;
  const src = sourceOf(facts.shapes, facts.state, facts.selections, facts.stlSourceOf);
  const form = kind === 'loop' ? formOf(facts.shapes, facts.state, polygon) : { id: kind };
  const row = FORMS[form.id];
  const named = src && kind === 'loop' ? SOURCES[src.id] : null; // a source's word replaces a closed shape's form; a combined shape / open line keep their own
  const what = named ? named.word(src) : row.word(form);
  const name = src ? (SOURCES[src.id].name(src) || '') : '';
  const xs = polygon ? polygon.map((p) => p.x) : [], ys = polygon ? polygon.map((p) => p.y) : [];
  const size = row.size === 'length' ? `${fmt(facts.length)} ${unit}`
    : row.size === 'diameter' && !named ? `Ø ${fmt(form.diameter)} ${unit}`
      : `${fmt(Math.max(...xs) - Math.min(...xs))} × ${fmt(Math.max(...ys) - Math.min(...ys))} ${unit}`;
  return name ? `${what} ${size} · ${name}` : `${what} ${size}`; // the name goes LAST: a phone's row ellipsises its end, and what + size stay in view
}
