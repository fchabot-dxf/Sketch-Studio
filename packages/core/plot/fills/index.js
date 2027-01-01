// #core/plot/fills/index.js — the DECLARED FILL_PATTERNS registry + expandLayerWithFill. Ported + CONSOLIDATED
// (PP-2b-2): the old split PATTERNS (id->module) + PATTERN_OPTIONS (id->option keys) + scattered defaults collapse
// into ONE list where each entry carries its FULL param schema — the SINGLE source for the Fill-tab UI controls
// AND the pipeline defaults. Add a pattern = add one entry (INTEGRATION.md's registry rule). "none" is a UI concern,
// not an entry. This slice ships 2 archetypes: hatch (pure line-clip) + concentric (Clipper offsetRings via clip.js).
// The remaining 4 (crosshatch / zigzag / stipple / dots) are PP-2b-3.

import * as hatch from "./hatch.js";
import * as concentric from "./concentric.js";
import * as crosshatch from "./crosshatch.js"; // PP-2b-3
import * as zigzag from "./zigzag.js";         // PP-2b-3
import * as stipple from "./stipple.js";       // PP-2b-3
import * as dots from "./dots.js";             // PP-2b-3
import { closedPolygonFor, makeLineShape, makePolylineShape, SPACING, coerceParam } from "./utils.js";
import { resolveParams as resolveDeclared } from "../params.js";
import { insetPolygon, offsetRegions, clipOpenPaths } from "../clip.js";

// Each entry: { id, label, params:[{ key, label, type, default, unit, min? }], generate(shape, params) }.
// params drives BOTH the UI (controls + defaults) and the pipeline (defaults merged with the layer's fill values).
export const FILL_PATTERNS = [
  {
    id: "hatch",
    label: "Hatch",
    params: [
      { key: "angle",   label: "Angle",   type: "number", default: 45, unit: "deg", min: -360, max: 360, step: 1 },
      SPACING,
      { key: "offset",  label: "Offset",  type: "number", default: 0,  unit: "mm", min: -100, max: 100, step: 0.1 },
    ],
    generate: hatch.generate,
  },
  {
    id: "concentric",
    label: "Concentric",
    params: [
      SPACING,
      { key: "offset",  label: "Offset",  type: "number", default: 0, unit: "mm", min: -100, max: 100, step: 0.1 },
    ],
    generate: concentric.generate,
  },
  // PP-2b-3 — the remaining 4 (param schemas match the old PATTERN_OPTIONS).
  {
    id: "crosshatch",
    label: "Crosshatch",
    params: [
      { key: "angle",   label: "Angle",   type: "number", default: 45, unit: "deg", min: -360, max: 360, step: 1 },
      SPACING,
      { key: "offset",  label: "Offset",  type: "number", default: 0,  unit: "mm", min: -100, max: 100, step: 0.1 },
    ],
    generate: crosshatch.generate,
  },
  {
    id: "zigzag",
    label: "Zigzag",
    params: [
      { key: "angle",   label: "Angle",   type: "number", default: 45, unit: "deg", min: -360, max: 360, step: 1 },
      SPACING,
      { key: "offset",  label: "Offset",  type: "number", default: 0,  unit: "mm", min: -100, max: 100, step: 0.1 },
    ],
    generate: zigzag.generate,
  },
  {
    id: "stipple",
    label: "Stipple",
    params: [
      SPACING,
      { key: "offset",  label: "Offset",  type: "number", default: 0, unit: "mm", min: -100, max: 100, step: 0.1 },
    ],
    generate: stipple.generate,
  },
  {
    id: "dots",
    label: "Dots",
    params: [
      SPACING,
      { key: "offset",  label: "Offset",  type: "number", default: 0, unit: "mm", min: -100, max: 100, step: 0.1 },
    ],
    generate: dots.generate,
  },
];

const BY_ID = new Map(FILL_PATTERNS.map((p) => [p.id, p]));
export function fillPattern(id) { return BY_ID.get(id) || null; }

// The entry's declared params resolved against the layer's fill values (TASK 453: defaults, min/max, integer: ../params.js).
const resolveParams = (entry, fill) => resolveDeclared(entry.params, fill);

const MAX_CONCENTRIC_RINGS = 500;

function shapeToPoints(s) {
  if (s.type === "line") return [[s.x1, s.y1], [s.x2, s.y2]];
  if (s.type === "polyline" && s.points && s.points.length >= 2) return s.points;
  return null;
}

// TASK 1209b: fill a region with holes ({ type: "region", outer, holes }, clip.js canonical form).
// Concentric uses repeated offsetRegions so rings wrap cleanly around both outer boundaries and holes.
// Other patterns inset via offsetRegions, generate over each outer ring, and clip to the region via clipOpenPaths.
function fillRegion(shape, entry, params, off) {
  const out = [];
  if (entry.id === "concentric") {
    const spacing = coerceParam(SPACING, params.spacing);
    for (let i = 0; i < MAX_CONCENTRIC_RINGS; i++) {
      const inset = off + i * spacing;
      const rs = offsetRegions([shape], -inset);
      if (!rs.length) {
        if (inset > 0) break;
        continue;
      }
      for (const r of rs) {
        out.push(makePolylineShape(r.outer));
        for (const h of r.holes) out.push(makePolylineShape(h));
      }
    }
    return out;
  }

  const regions = off !== 0 ? offsetRegions([shape], -off) : [shape];
  const genParams = off !== 0 ? { ...params, offset: 0 } : params;
  for (const r of regions) {
    const raw = entry.generate(makePolylineShape(r.outer), genParams);
    if (!r.holes || r.holes.length === 0) {
      for (const extra of raw) out.push(extra);
      continue;
    }
    const lines = [];
    for (const extra of raw) {
      const pts = shapeToPoints(extra);
      if (pts) lines.push(pts);
    }
    for (const clipped of clipOpenPaths(lines, [r])) {
      out.push(clipped.length === 2 ? makeLineShape(clipped[0], clipped[1]) : makePolylineShape(clipped));
    }
  }
  return out;
}

// The export-time shape list for `layer`: the user's drawn shapes + generated fill geometry.
export function expandLayerWithFill(layer) {
  const out = [...layer.shapes];
  const fill = layer.fill;
  if (!fill || fill.pattern === "none") return out;
  const entry = BY_ID.get(fill.pattern);
  if (!entry) return out;

  const params = resolveParams(entry, fill);
  const off = +params.offset || 0;

  for (const shape of layer.shapes) {
    if (shape.type === "region") {
      for (const extra of fillRegion(shape, entry, params, off)) out.push(extra);
      continue;
    }
    // offset is universal: concentric folds it into its ring schedule; every other pattern insets/bleeds the fill
    // REGION first (via clip.insetPolygon — robust on concave art) then fills the offset polygon.
    if (off !== 0 && entry.id !== "concentric") {
      const poly = closedPolygonFor(shape);
      if (poly) {
        for (const ring of insetPolygon(poly, off)) {
          const region = makePolylineShape(ring);
          for (const extra of entry.generate(region, { ...params, offset: 0 })) out.push(extra);
        }
        continue;
      }
    }
    for (const extra of entry.generate(shape, params)) out.push(extra);
  }
  return out;
}
