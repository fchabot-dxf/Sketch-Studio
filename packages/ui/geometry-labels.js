// packages/ui/geometry-labels.js — the ONE place that names sketch geometry for the UI ("Line 2", "Arc 1 start") and
// resolves what a constraint binds. No shape-naming existed in the codebase before this (grep: no label/tooltip/Prepare
// naming), so the Design panel and the renderer's constraint highlight share these two helpers.
// Numbering is per shape type, in state.shapes order → stable while the sketch doesn't change.
import { referenceShape } from '#core/reference-lines.js';
import { constraintType } from '#core/constraint-registry.js'; // TASK 1059: a type whose joints are separate points (its `jointsArePoints` facet); TASK 1060: onCurve, pointOnPair, rowJoin; TASK 1062: aboutLine; TASK 1065: segmentOf

const SHAPE_BASE = { line: 'Line', arc: 'Arc', circle: 'Circle', bezier: 'Bezier', artwork: 'Artwork' };
/** TASK 1174: the word naming a shape of type `type` ("Line", "Arc", "Circle", "Bezier"; another type capitalised): the labels' below, the selection readout's. */
export const shapeWord = (type) => SHAPE_BASE[type] || String(type || 'Shape').replace(/^./, (ch) => ch.toUpperCase());
const JOINT_ROLES = { line: ['start', 'end'], arc: ['center', 'start', 'end'], circle: ['center', 'rim'], bezier: ['start', 'end'] };

/** labelGeometry(shapes) → label({ shape: id } | { joint: id }) → string. */
export function labelGeometry(shapes = []) {
  const names = new Map();
  const counts = {};
  for (const s of shapes) {
    const base = shapeWord(s.type);
    counts[base] = (counts[base] || 0) + 1;
    names.set(s.id, `${base} ${counts[base]}`);
  }
  const ownerOf = (jid) => shapes.find((s) => Array.isArray(s.joints) && s.joints.includes(jid));
  return (ref) => {
    if (ref && ref.shape != null) return names.get(ref.shape) || String(ref.shape);
    const jid = ref && ref.joint;
    if (jid === 'j_origin') return 'Origin';
    const owner = ownerOf(jid);
    if (!owner) return String(jid);
    const i = owner.joints.indexOf(jid);
    const roles = JOINT_ROLES[owner.type];
    return `${names.get(owner.id)} ${(roles && roles[i]) || `pt ${i + 1}`}`;
  };
}

/** constraintTargets(c, shapes) → { joints:Set, shapes:Set } — the geometry a constraint binds. */
export function constraintTargets(c, shapes = []) {
  const joints = new Set();
  const shapeIds = new Set();
  if (!c) return { joints, shapes: shapeIds };
  if (Array.isArray(c.joints)) c.joints.forEach((j) => joints.add(j));
  if (c.joint) joints.add(c.joint);
  if (Array.isArray(c.shapes)) c.shapes.forEach((s) => s != null && shapeIds.add(s)); // TASK 1046: a deleted offset piece is null
  for (const k of ['shape', 'line', 'circle']) if (c[k]) shapeIds.add(c[k]);
  if (!shapeIds.size) {
    // a joints-only constraint (vertical / horizontal ...) binds the shape holding ALL its joints (task 820: the line a-b, not an arc that
    // merely shares an end); a 4-joint one (parallel, perpendicular, equal of two lines) is resolved per pair [j0,j1] [j2,j3]. Only a group no
    // one shape holds (a coincident of two shapes' points) falls back to every shape having one of its joints.
    const holders = (js, strict = false) => {
      const all = shapes.filter((s) => Array.isArray(s.joints) && js.every((j) => s.joints.includes(j)));
      return all.length || strict ? all : shapes.filter((s) => Array.isArray(s.joints) && s.joints.some((j) => js.includes(j)));
    };
    const js = Array.isArray(c.joints) ? c.joints : [];
    // task 825: a dimension / midpoint binds exactly what the panel's constraintGeometryText names, so no any-joint fallback: a width = its line; a diagonal (two
    // corners of no one line) = the two points only; a point-to-line dimension (point, then the line's two joints) and a midpoint (the line's two joints, then the
    // point) = that line (the point is a joint, no shape). TASK 1060: the midpoint's two ends are its declared pointOnPair (#core/constraint-registry.js).
    // TASK 1065: a dimension's segment (a joint pair, a point-to-line's line) is its declared segmentOf (a distance's)
    const { pointOnPair: onPair, segmentOf } = constraintType(c.type) || {};
    const seg = segmentOf && segmentOf(c);
    const lineOf = seg ? seg.ends : onPair && onPair(c) ? onPair(c).ends : null;
    if (lineOf) holders(lineOf, true).forEach((s) => shapeIds.add(s.id));
    else {
      const groups = js.length === 4 ? [js.slice(0, 2), js.slice(2)] : [[...joints]];
      for (const g of groups) if (g.length) holders(g).forEach((s) => shapeIds.add(s.id));
    }
  }
  return { joints, shapes: shapeIds };
}

/** constraintGeometryText(c, shapes, label) → what the constraint binds, e.g. "Line 1 end – Arc 1 start". */
export function constraintGeometryText(c, shapes, label) {
  const declared = constraintType(c.type) || {}; // TASK 1060: a declared type's row text facets (#core/constraint-registry.js rowJoin, onCurve, pointOnPair; TASK 1062: aboutLine)
  const sep = declared.rowJoin || ' – ';
  const joint = (j) => label({ joint: j });
  const segment = (a, b) => {
    const line = shapes.find((s) => Array.isArray(s.joints) && s.joints.length === 2 && s.joints.includes(a) && s.joints.includes(b));
    if (line) return label({ shape: line.id });
    const arc = shapes.find((s) => s.type === 'arc' && s.joints[0] === a && (s.joints[1] === b || s.joints[2] === b));
    if (arc) return `${label({ shape: arc.id })} radius`;
    return `${joint(a)} – ${joint(b)}`;
  };
  const onCurve = declared.onCurve && declared.onCurve(c);   // a point ON a curve (a point-on-line; task 875: a midpoint of an arc, as a line's)
  if (onCurve) return `${joint(onCurve.joint)} on ${label({ shape: onCurve.shape })}`;
  const about = declared.aboutLine && declared.aboutLine(c);   // task 563: the two entities, then the symmetry line (an axis by its name) (TASK 1062: aboutLine)
  if (about) {
    const ents = Array.isArray(c.shapes) && c.shapes.length === 2 ? c.shapes.map((id) => label({ shape: id })) : (Array.isArray(c.joints) ? c.joints : []).map(joint);
    return `${ents.join(sep)} about ${referenceShape(about) ? referenceShape(about).label : label({ shape: about })}`;
  }
  const refs = [...(Array.isArray(c.shapes) ? c.shapes : []), ...['shape', 'line', 'circle'].filter((k) => c[k]).map((k) => c[k])];
  if (refs.length) return [...new Set(refs)].map((id) => label({ shape: id })).join(sep);
  const js = Array.isArray(c.joints) ? c.joints : [];
  if (declared.jointsArePoints === true || js.length < 2) return js.map(joint).join(sep);   // a coincident's points
  if (js.length === 2) return segment(js[0], js[1]);
  const seg = declared.segmentOf && declared.segmentOf(c);   // TASK 1065: a point-to-line dimension (its segmentOf names a point): the point, then the line
  if (seg && 'point' in seg) return `${joint(seg.point)}${sep}${segment(seg.ends[0], seg.ends[1])}`;
  const onPair = declared.pointOnPair && declared.pointOnPair(c);   // a midpoint's point, on the segment of its two ends
  if (onPair) return `${joint(onPair.point)} on ${segment(onPair.ends[0], onPair.ends[1])}`;
  if (js.length === 4) return `${segment(js[0], js[1])}${sep}${segment(js[2], js[3])}`;
  return js.map(joint).join(', ');
}
