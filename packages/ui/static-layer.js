// packages/ui/static-layer.js — TASK 1201: ONE shared static underlay layer for hosts whose Design canvas holds
// dense imported/traced geometry (Pen Plotter, Trace).
//
// Owns:
//   - the static-shape predicate `isStatic(shape)` (marked AND not selected AND not hovered);
//   - the underlay <svg> element (reuses a host-provided element such as Pen Plotter's #pen-underlay, or creates one
//     and inserts it behind the interactive canvas);
//   - the dirty-flagged underlay renderer (rebuilds paths only when the geometry/selection/group/history/visibility
//     signature changes or the host calls `markDirty()`);
//   - the per-frame viewBox copy `syncView()` from the interactive canvas to the underlay (and any `extraSync` SVGs);
//   - the marked static-id set (either delegated via `getStaticIds` when a host doc owns the Set, or managed internally
//     via `mark` / `setIds` / `getIds` / `clear`, with a monotonic `revision()` counter for document-buffer caching).
//
// Each host declares only its marked set (optional) and its `resolveStyle(shape, pts)` callback.

import { coreShapeToPolyline } from '#core/core-shape-to-polyline.js';
import { artworkHasClosedSubpath, artworkToPathD } from '#core/artwork.js';
import { enteredShapes } from '#core/group-model.js';
import { visibleScene } from '#core/sketch-model.js';
import { createProfileFillLoops } from '#ui/profile-fill.js';
import { setInactiveOpacityToken } from '#ui/svg-renderer.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const DEFAULT_STYLE = Object.freeze({ stroke: '#60A5FA', width: 1.5, fill: null, vectorEffect: 'non-scaling-stroke' });

export function createStaticLayer({
  canvas,
  underlay: providedUnderlay = null,
  getState,
  getStaticIds = null,
  resolveStyle = null,
  resolveLoopFill = null,
  loopFills = null,
  extraSync = null,
} = {}) {
  const loopFillFinder = resolveLoopFill ? (loopFills || createProfileFillLoops()) : null;
  let underlay = providedUnderlay;
  if (!underlay && canvas && canvas.ownerDocument && canvas.parentNode) {
    underlay = canvas.ownerDocument.createElementNS(SVG_NS, 'svg');
    underlay.setAttribute('preserveAspectRatio', canvas.getAttribute('preserveAspectRatio') || 'xMidYMid meet');
    const vb = canvas.getAttribute('viewBox');
    if (vb) underlay.setAttribute('viewBox', vb);
    canvas.parentNode.insertBefore(underlay, canvas);
  }
  if (underlay && underlay.classList) underlay.classList.add('sk-static-underlay');

  let ownIds = new Set();
  let rev = 0;
  let lastSig = '';
  let dirty = true;

  const readIds = () => (typeof getStaticIds === 'function' ? getStaticIds() : ownIds);
  const markDirty = () => { dirty = true; };

  const mark = (shapesOrIds) => {
    const ids = readIds();
    if (!ids || !shapesOrIds) return;
    let changed = false;
    for (const item of shapesOrIds) {
      const id = typeof item === 'string' ? item : (item && item.id);
      if (id && !ids.has(id)) { ids.add(id); changed = true; }
    }
    if (changed) { rev++; dirty = true; }
  };

  const setIds = (nextIds) => {
    const arr = Array.isArray(nextIds) ? nextIds : (nextIds ? [...nextIds] : []);
    if (typeof getStaticIds === 'function') {
      const ids = getStaticIds();
      if (ids) {
        ids.clear();
        for (const id of arr) if (id) ids.add(id);
      }
    } else {
      ownIds = new Set(arr.filter(Boolean));
    }
    rev++;
    dirty = true;
  };

  const clear = () => {
    const ids = readIds();
    if (ids && ids.size) {
      ids.clear();
      rev++;
    }
    dirty = true;
  };

  const getIds = () => Array.from(readIds() || []);
  const revision = () => rev;

  // Static rule (UNIFY-throttle / HOVER-2 / TASK 1201): a marked shape stays on the static underlay unless it is
  // currently selected or hovered (hovered/selected shapes render live on the interactive canvas with joints/DOF).
  const isStatic = (sh) => {
    const ids = readIds();
    if (!ids || !ids.has(sh.id)) return false;
    const s = getState && getState();
    return !(s && s.selectedShapes && s.selectedShapes.has(sh.id)) &&
      !(s && s.hoveredShape === sh.id);
  };

  // Per-frame viewBox alignment (cheap attribute copy, no path rebuild). Also keeps any host sibling SVGs (e.g. Pen
  // Plotter's paper rect) locked to the interactive canvas's pan/zoom.
  const syncView = () => {
    if (!canvas) return;
    const vb = canvas.getAttribute('viewBox');
    if (!vb) return;
    if (underlay && underlay.getAttribute('viewBox') !== vb) underlay.setAttribute('viewBox', vb);
    if (extraSync) {
      for (const el of extraSync) {
        if (el && el.getAttribute('viewBox') !== vb) el.setAttribute('viewBox', vb);
      }
    }
  };

  // Rebuild static underlay paths. Called only when dirty (signature changed or host called markDirty).
  // TASK 756: shapes outside an entered user group render dimmed inside <g class="sketch-inactive">.
  // TASK 1208b/c: when `resolveLoopFill(shape)` is supplied, emit one translucent sk-static-fill path per closed
  // loop of all visible scene shapes (via this layer's own createProfileFillLoops() cache, so selection changes
  // and the main renderer never evict or re-run findLoops) BEFORE the stroke paths so fills sit behind strokes.
  const render = () => {
    if (!underlay) return;
    const s = getState && getState();
    if (!s) return;
    const parts = [], dimmed = [];
    const fillParts = [], fillDimmed = [];
    const inside = enteredShapes(s);
    const scene = visibleScene(s);
    for (const sh of scene.shapes) {
      if (!isStatic(sh)) continue;
      let d, st, fillRule = 'evenodd';
      if (sh.type === 'artwork') {
        d = artworkToPathD(sh);
        if (!d) continue;
        st = resolveStyle ? resolveStyle(sh, null) : DEFAULT_STYLE;
        fillRule = sh.fillRule === 'nonzero' ? 'nonzero' : 'evenodd';
      } else {
        const pts = coreShapeToPolyline(sh, scene.joints);
        if (!pts || pts.length < 2) continue;
        st = resolveStyle ? resolveStyle(sh, pts) : DEFAULT_STYLE;
        d = 'M ' + pts.map((p) => p[0] + ' ' + p[1]).join(' L ');
      }
      if (!st) continue;
      const dash = st.dash !== undefined ? st.dash : (sh.isConstruction ? ' stroke-dasharray="4 3" stroke-opacity="0.5"' : '');
      const ve = st.vectorEffect ? ' vector-effect="' + st.vectorEffect + '"' : '';
      (inside && !inside.has(sh.id) ? dimmed : parts).push('<path data-shape-id="' + sh.id + '" d="' + d + '"' + dash +
        (st.fill ? ' fill="' + st.fill + '" fill-opacity="' + (st.fillOpacity ?? 0.35) + '" fill-rule="' + fillRule + '"' : ' fill="none"') +
        (st.stroke ? ' stroke="' + st.stroke + '" stroke-width="' + st.width + '"' : ' stroke="none"') +
        ve + ' stroke-linecap="round" stroke-linejoin="round"/>');
    }
    if (loopFillFinder && scene.shapes.length) {
      const shapeById = new Map(scene.shapes.map((sh) => [sh.id, sh]));
      let hasNonArtwork = false;
      for (const sh of scene.shapes) {
        if (!sh) continue;
        if (sh.type !== 'artwork') { hasNonArtwork = true; continue; }
        if (!artworkHasClosedSubpath(sh)) continue;
        const fill = resolveLoopFill(sh);
        if (!fill) continue;
        const d = artworkToPathD(sh);
        if (!d) continue;
        const fillRule = sh.fillRule === 'nonzero' ? 'nonzero' : 'evenodd';
        const markup = '<path class="sk-static-fill" d="' + d + '" fill="' + fill + '" fill-opacity="0.35" fill-rule="' + fillRule + '" stroke="none" pointer-events="none"/>';
        (inside && !inside.has(sh.id) ? fillDimmed : fillParts).push(markup);
      }
      if (hasNonArtwork) {
        for (const { d, shapeId } of loopFillFinder(scene.joints, scene.shapes, scene.constraints || [])) {
          const fill = resolveLoopFill(shapeById.get(shapeId));
          if (!fill) continue;
          const markup = '<path class="sk-static-fill" d="' + d + '" fill="' + fill + '" fill-opacity="0.35" fill-rule="evenodd" stroke="none" pointer-events="none"/>';
          (inside && !inside.has(shapeId) ? fillDimmed : fillParts).push(markup);
        }
      }
    }
    const body = fillParts.length ? [...fillParts, ...parts] : parts;
    const dimBody = fillDimmed.length ? [...fillDimmed, ...dimmed] : dimmed;
    if (dimBody.length) {
      setInactiveOpacityToken(underlay);
      body.unshift('<g class="sketch-inactive">' + dimBody.join('') + '</g>');
    }
    underlay.innerHTML = body.join('');
  };

  // Per-frame hook: dirty-checks structural/selection/group/history/visibility signature (NOT per-frame joint coords
  // during a drag), syncs viewBox, and rebuilds underlay paths only when dirty.
  const tick = () => {
    const s = getState && getState();
    if (!s) return;
    const ids = readIds();
    const nShapes = (s.shapes && s.shapes.length) || 0;
    const nHist = (s.history && s.history.length) || 0;
    const nRedo = (s.redoStack && s.redoStack.length) || 0;
    const vis = Array.isArray(s.sketches) ? s.sketches.map((sk) => (sk && sk.visible === false ? '0' : '1')).join('') : '';
    const sig = nShapes + '|' + (ids ? ids.size : 0) + '|' +
      (s.selectedShapes ? [...s.selectedShapes].sort().join(',') : '') + '|' +
      (s.enteredGroupId || '') + '|' + nHist + ':' + nRedo + '|' + vis;
    if (sig !== lastSig) { lastSig = sig; dirty = true; }
    syncView();
    if (dirty) { render(); dirty = false; }
  };

  return { underlay, isStatic, syncView, render, tick, markDirty, mark, setIds, clear, getIds, revision };
}
