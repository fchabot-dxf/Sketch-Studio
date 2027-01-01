// packages/core/artwork.js — TASK 1210: THE single home for all `type: 'artwork'` geometry math (R4)
// and Break apart (R2 / R5). Pure (#core, zero DOM).
//
// An `artwork` shape holds one whole imported SVG element in world mm (Y-down), with CTM + import scale
// already baked and `joints: []` (zero solver joints):
//   { id, type: 'artwork', joints: [], subpaths: [{ closed, segs }], fillRule, paint?, fixed?, isConstruction?, sketchId?, userGroupId? }
// Every segment in `segs` is normalized to ['M', x, y], ['L', x, y], or ['C', x1, y1, x2, y2, x, y].
// Every reader (renderer, static-layer, bounds, snap-detection, Pen Plotter outline/fill/interaction) calls
// the helpers below; no other module does path-d, bounds, sampling, or hit math on `subpaths`.

import { flattenCubic, importSvgGeometry, IDENTITY_MATRIX } from './svg-import.js';
import { bezierSteps, CURVE_TOLERANCE_MM, num } from './curve-kinds.js';
import { newShapeId } from './shape-id.js';
import { landImportedGeometry } from './shapes.js';

function evalCubic1D(p0, p1, p2, p3, t) {
  const mt = 1 - t;
  return mt * mt * mt * p0 + 3 * mt * mt * t * p1 + 3 * mt * t * t * p2 + t * t * t * p3;
}

function cubicInteriorRoots1D(p0, p1, p2, p3) {
  const a = -p0 + 3 * p1 - 3 * p2 + p3;
  const b = p0 - 2 * p1 + p2;
  const c = -p0 + p1;
  const roots = [];
  if (Math.abs(a) < 1e-12) {
    if (Math.abs(b) > 1e-12) {
      const t = -c / (2 * b);
      if (t > 0 && t < 1) roots.push(t);
    }
    return roots;
  }
  const disc = b * b - a * c;
  if (disc < 0) return roots;
  const s = Math.sqrt(disc);
  const t1 = (-b - s) / a;
  const t2 = (-b + s) / a;
  if (t1 > 0 && t1 < 1) roots.push(t1);
  if (t2 > 0 && t2 < 1 && Math.abs(t2 - t1) > 1e-12) roots.push(t2);
  return roots;
}

/** Deep-copy an artwork shape's `subpaths` array so snapshots/documents never alias live geometry. */
export function cloneArtworkSubpaths(subpaths) {
  if (!Array.isArray(subpaths)) return [];
  return subpaths.map((sp) => ({
    closed: !!(sp && sp.closed),
    segs: Array.isArray(sp && sp.segs) ? sp.segs.map((seg) => seg.slice()) : [],
  }));
}

/** Immutably transform every coordinate in `subpaths` through `fn({ x, y }) -> { x, y }`. */
export function mapArtworkPoints(subpaths, fn) {
  if (!Array.isArray(subpaths)) return [];
  return subpaths.map((sp) => ({
    closed: !!(sp && sp.closed),
    segs: (sp && Array.isArray(sp.segs) ? sp.segs : []).map((seg) => {
      const cmd = seg[0];
      if (cmd === 'M' || cmd === 'L') {
        const p = fn({ x: seg[1], y: seg[2] });
        return [cmd, p.x, p.y];
      }
      if (cmd === 'C') {
        const p1 = fn({ x: seg[1], y: seg[2] });
        const p2 = fn({ x: seg[3], y: seg[4] });
        const p3 = fn({ x: seg[5], y: seg[6] });
        return ['C', p1.x, p1.y, p2.x, p2.y, p3.x, p3.y];
      }
      return seg.slice();
    }),
  }));
}

/** SVG `<path d="...">` string for an `artwork` shape (world mm). */
export function artworkToPathD(shape) {
  const subs = shape && shape.subpaths;
  if (!Array.isArray(subs) || !subs.length) return '';
  const parts = [];
  for (const sp of subs) {
    if (!sp || !Array.isArray(sp.segs) || !sp.segs.length) continue;
    for (const seg of sp.segs) {
      const cmd = seg[0];
      if (cmd === 'M' || cmd === 'L') {
        parts.push(`${cmd} ${num(seg[1])} ${num(seg[2])}`);
      } else if (cmd === 'C') {
        parts.push(`C ${num(seg[1])} ${num(seg[2])} ${num(seg[3])} ${num(seg[4])} ${num(seg[5])} ${num(seg[6])}`);
      }
    }
    if (sp.closed) parts.push('Z');
  }
  return parts.join(' ');
}

/** Exact axis-aligned bounding box `{ minX, minY, maxX, maxY, w, h }` of an `artwork` shape (analytical cubic extrema), or null. */
export function artworkBounds(shape) {
  const subs = shape && shape.subpaths;
  if (!Array.isArray(subs) || !subs.length) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let has = false;
  const ext = (x, y) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    has = true;
  };
  for (const sp of subs) {
    if (!sp || !Array.isArray(sp.segs)) continue;
    let cx = 0, cy = 0;
    for (const seg of sp.segs) {
      const cmd = seg[0];
      if (cmd === 'M' || cmd === 'L') {
        cx = seg[1]; cy = seg[2];
        ext(cx, cy);
      } else if (cmd === 'C') {
        const [, x1, y1, x2, y2, x3, y3] = seg;
        ext(x3, y3);
        for (const t of cubicInteriorRoots1D(cx, x1, x2, x3)) {
          ext(evalCubic1D(cx, x1, x2, x3, t), evalCubic1D(cy, y1, y2, y3, t));
        }
        for (const t of cubicInteriorRoots1D(cy, y1, y2, y3)) {
          ext(evalCubic1D(cx, x1, x2, x3, t), evalCubic1D(cy, y1, y2, y3, t));
        }
        cx = x3; cy = y3;
      }
    }
  }
  return has ? { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY } : null;
}

/** Sample every subpath of an `artwork` shape into `{ closed, points: [[x, y], ...] }` polylines at `tol` mm chord tolerance. */
export function artworkSubpathPolylines(shape, tol = CURVE_TOLERANCE_MM) {
  const subs = shape && shape.subpaths;
  if (!Array.isArray(subs) || !subs.length) return [];
  const out = [];
  for (const sp of subs) {
    if (!sp || !Array.isArray(sp.segs) || !sp.segs.length) continue;
    const pts = [];
    let cx = 0, cy = 0;
    for (const seg of sp.segs) {
      const cmd = seg[0];
      if (cmd === 'M') {
        cx = seg[1]; cy = seg[2];
        pts.push([cx, cy]);
      } else if (cmd === 'L') {
        cx = seg[1]; cy = seg[2];
        pts.push([cx, cy]);
      } else if (cmd === 'C') {
        const [, x1, y1, x2, y2, x3, y3] = seg;
        const P = [{ x: cx, y: cy }, { x: x1, y: y1 }, { x: x2, y: y2 }, { x: x3, y: y3 }];
        const steps = bezierSteps(P, tol);
        flattenCubic(cx, cy, x1, y1, x2, y2, x3, y3, (px, py) => pts.push([px, py]), steps);
        if (pts.length) pts[pts.length - 1] = [x3, y3];
        cx = x3; cy = y3;
      }
    }
    if (pts.length < 2) continue;
    if (sp.closed) {
      const first = pts[0], last = pts[pts.length - 1];
      if (Math.hypot(last[0] - first[0], last[1] - first[1]) > 1e-9) {
        pts.push([first[0], first[1]]);
      }
    }
    out.push({ closed: !!sp.closed, points: pts });
  }
  return out;
}

/** True iff the artwork shape has at least one closed subpath with area-forming segments. */
export function artworkHasClosedSubpath(shape) {
  const subs = shape && shape.subpaths;
  if (!Array.isArray(subs)) return false;
  for (const sp of subs) {
    if (!sp || !sp.closed || !Array.isArray(sp.segs)) continue;
    if (sp.segs.length >= 3) return true;
    if (sp.segs.length >= 2 && sp.segs.some((seg) => seg[0] === 'C')) return true;
  }
  return false;
}

/** Compact geometry signature for change detection (e.g. Pen Plotter coreSketchSig). */
export function artworkSignature(shape) {
  const b = artworkBounds(shape);
  const subs = shape && shape.subpaths;
  let segs = 0;
  if (Array.isArray(subs)) for (const sp of subs) segs += (sp && sp.segs ? sp.segs.length : 0);
  return b
    ? `${subs.length}:${segs}:${shape.fillRule || 'nonzero'}:${b.minX.toFixed(3)},${b.minY.toFixed(3)},${b.maxX.toFixed(3)},${b.maxY.toFixed(3)}`
    : 'empty';
}

function projectOnSeg(wx, wy, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 <= 1e-18) return { x: ax, y: ay };
  const t = Math.max(0, Math.min(1, ((wx - ax) * dx + (wy - ay) * dy) / len2));
  return { x: ax + t * dx, y: ay + t * dy };
}

/** Nearest point on an `artwork` shape's edges within `reach` world mm of `w = { x, y }`, or null (fast AABB reject). */
export function artworkNearestPoint(shape, w, reach, tol = CURVE_TOLERANCE_MM) {
  const b = artworkBounds(shape);
  if (!b) return null;
  if (w.x < b.minX - reach || w.x > b.maxX + reach || w.y < b.minY - reach || w.y > b.maxY + reach) return null;
  let bestD = Infinity, bestP = null;
  for (const sp of artworkSubpathPolylines(shape, tol)) {
    const pts = sp.points;
    for (let i = 1; i < pts.length; i++) {
      const p = projectOnSeg(w.x, w.y, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
      const d = Math.hypot(p.x - w.x, p.y - w.y);
      if (d < bestD) { bestD = d; bestP = p; }
    }
  }
  return bestP;
}

function pointInRingEvenOdd(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
    if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}

function windingContribution(x, y, pts) {
  let wn = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const x1 = pts[i][0], y1 = pts[i][1], x2 = pts[i + 1][0], y2 = pts[i + 1][1];
    const isLeft = (x2 - x1) * (y - y1) - (x - x1) * (y2 - y1);
    if (y1 <= y) { if (y2 > y && isLeft > 0) wn++; }
    else { if (y2 <= y && isLeft < 0) wn--; }
  }
  return wn;
}

/** Hit-test point `(x, y)` against an `artwork` shape: interior (respecting fillRule on closed subpaths) or within `tol` mm of any edge. */
export function artworkHitTest(shape, x, y, tol = 0.5) {
  const b = artworkBounds(shape);
  if (!b) return false;
  if (x < b.minX - tol || x > b.maxX + tol || y < b.minY - tol || y > b.maxY + tol) return false;
  const polys = artworkSubpathPolylines(shape);
  let parity = false;
  let winding = 0;
  for (const sp of polys) {
    const pts = sp.points;
    for (let i = 1; i < pts.length; i++) {
      const p = projectOnSeg(x, y, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
      if (Math.hypot(p.x - x, p.y - y) <= tol) return true;
    }
    if (sp.closed && pts.length >= 4) {
      if (pointInRingEvenOdd(x, y, pts)) parity = !parity;
      winding += windingContribution(x, y, pts);
    }
  }
  return shape.fillRule === 'evenodd' ? parity : winding !== 0;
}

/** Number of subpaths in an `artwork` shape (read by selection-readout without touching `subpaths` outside artwork.js). */
export function artworkSubpathCount(shape) {
  return Array.isArray(shape && shape.subpaths) ? shape.subpaths.length : 0;
}

function segIntersectsBox(ax, ay, bx, by, x1, y1, x2, y2) {
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dy = by - ay;
  const clip = (p, q) => {
    if (Math.abs(p) < 1e-12) return q >= 0;
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
    else { if (r < t0) return false; if (r < t1) t1 = r; }
    return true;
  };
  return clip(-dx, ax - x1) && clip(dx, x2 - ax) && clip(-dy, ay - y1) && clip(dy, y2 - ay);
}

/** Marquee hit test for an `artwork` shape against world box `{ x1, y1, x2, y2 }` in `'window'` or `'crossing'` mode. */
export function artworkMarqueeHit(shape, { x1, y1, x2, y2 }, mode) {
  const b = artworkBounds(shape);
  if (!b) return false;
  if (mode === 'window') return b.minX >= x1 && b.maxX <= x2 && b.minY >= y1 && b.maxY <= y2;
  if (b.maxX < x1 || b.minX > x2 || b.maxY < y1 || b.minY > y2) return false;
  for (const sp of artworkSubpathPolylines(shape)) {
    const pts = sp.points;
    for (let i = 0; i < pts.length; i++) {
      const [px, py] = pts[i];
      if (px >= x1 && px <= x2 && py >= y1 && py <= y2) return true;
      if (i > 0 && segIntersectsBox(pts[i - 1][0], pts[i - 1][1], px, py, x1, y1, x2, y2)) return true;
    }
  }
  return artworkHitTest(shape, (x1 + x2) / 2, (y1 + y2) / 2, 0);
}

/**
 * TASK 1210 (R2 / R5): Break apart selected `artwork` shapes into editable `#core` pieces (lines/beziers),
 * reusing the ONE `importSvgGeometry(..., { whole: false })` converter — zero second converter.
 * Runs in ONE undo step (`saveState('break apart', { host: true })`), preserves paint, sketchId, userGroupId,
 * and isConstruction, replaces the artwork shapes in `state.shapes`, selects the new pieces, and calls
 * `onBreakApart(replacements)` so the host can remap styles, static ids, and toolpath targets.
 */
export function breakApartArtwork(state, shapeIds, { onBreakApart = null } = {}) {
  const idSet = new Set(shapeIds || []);
  const targets = (state && Array.isArray(state.shapes) ? state.shapes : [])
    .filter((s) => s && s.type === 'artwork' && idSet.has(s.id));
  if (!targets.length) return { ok: false, brokenCount: 0, piecesCount: 0, replacements: [] };

  if (typeof state.saveState === 'function') state.saveState('break apart', { host: true });

  const replacements = [];
  let piecesCount = 0;
  const targetIds = new Set(targets.map((s) => s.id));
  const newSelected = [];

  for (const s of targets) {
    const d = artworkToPathD(s);
    const idPrefix = newShapeId('brk');
    const parsed = d
      ? importSvgGeometry([{ tag: 'path', d, ctm: IDENTITY_MATRIX }], { genJ: () => state.genJ(), scale: 1, idPrefix, whole: false })
      : { joints: [], shapes: [] };

    for (const p of parsed.shapes) {
      if (s.paint) p.paint = { stroke: s.paint.stroke || null, fill: s.paint.fill || null };
      if (s.sketchId) p.sketchId = s.sketchId;
      if (s.userGroupId) p.userGroupId = s.userGroupId;
      if (s.isConstruction) p.isConstruction = true;
    }

    landImportedGeometry(state, parsed.joints, parsed.shapes);
    if (s.sketchId) {
      for (const j of parsed.joints) {
        const live = state.joints.get(j.id);
        if (live) live.sketchId = s.sketchId;
      }
      for (const p of parsed.shapes) p.sketchId = s.sketchId;
    }

    const newIds = parsed.shapes.map((p) => p.id);
    piecesCount += newIds.length;
    newSelected.push(...newIds);
    replacements.push({ oldId: s.id, oldShape: s, newShapes: parsed.shapes, newIds });
  }

  for (let i = state.shapes.length - 1; i >= 0; i--) {
    if (state.shapes[i] && targetIds.has(state.shapes[i].id)) state.shapes.splice(i, 1);
  }

  if (state.selectedShapes instanceof Set) {
    for (const oldId of targetIds) state.selectedShapes.delete(oldId);
    for (const nid of newSelected) state.selectedShapes.add(nid);
  }
  if (state.hoveredShape && targetIds.has(state.hoveredShape)) state.hoveredShape = null;

  if (typeof onBreakApart === 'function') onBreakApart(replacements);
  return { ok: true, brokenCount: targets.length, piecesCount, replacements };
}
