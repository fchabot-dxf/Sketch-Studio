/**
 * pane-pan-zoom.js
 * Synchronized pan & zoom controller for Trace's dual picture panes (Original + Traced).
 *
 * View state is declared once in image space:
 *   zoom: scale relative to fit, clamped to [minZoom, maxZoom] (1..20)
 *   cx, cy: image pixel placed at the centre of each pane (fit = imageW/2, imageH/2)
 *
 * Gestures:
 *   - Two fingers: pinch zooms around the finger midpoint and the pair pans, on either pane.
 *   - One finger / mouse drag: pans when the pane allows single-pointer pan (no mask tool active).
 *   - Desktop mouse wheel: zooms around the cursor on either pane.
 *   - Double-tap / double-click (via #ui/double-activation.js createDoublePairer): fits again.
 */

import { createDoublePairer } from '#ui/double-activation.js';

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 20;
const WHEEL_ZOOM_BASE = 1.0015;
const TAP_SLOP_PX = 8;

function pinchMetrics(pointers) {
  const iter = pointers.values();
  const a = iter.next().value;
  const b = iter.next().value;
  if (!a || !b) return null;
  return {
    mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    dist: Math.hypot(a.x - b.x, a.y - b.y),
  };
}

export function createPanePanZoom({ panes, minZoom = MIN_ZOOM, maxZoom = MAX_ZOOM }) {
  let imageW = 0;
  let imageH = 0;
  let zoom = 1;
  let cx = 0;
  let cy = 0;

  const pointers = new Map(); // pointerId -> { x, y, type, button, pane }
  let activePane = null;
  let mode = 'idle'; // 'idle' | 'pan' | 'pinch' | 'pinch-end'
  let lastPan = null;
  let lastPinch = null;
  let tapCandidate = null;
  const doublePairer = createDoublePairer();

  function paneMetrics(container) {
    if (!container || imageW <= 0 || imageH <= 0) return null;
    const rect = container.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const fitScale = Math.min(rect.width / imageW, rect.height / imageH);
    return { rect, w: rect.width, h: rect.height, fitScale };
  }

  function clampView() {
    zoom = Math.max(minZoom, Math.min(maxZoom, zoom));
    if (imageW > 0 && imageH > 0) {
      cx = Math.max(0, Math.min(imageW, cx));
      cy = Math.max(0, Math.min(imageH, cy));
    }
  }

  function apply() {
    const isFit = imageW > 0 && imageH > 0 && zoom === 1 && cx === imageW / 2 && cy === imageH / 2;
    for (const p of panes) {
      if (!p.stage) continue;
      if (imageW <= 0 || imageH <= 0) {
        p.stage.style.transform = '';
        continue;
      }
      if (isFit) {
        p.stage.style.transform = 'translate(0px, 0px) scale(1)';
        continue;
      }
      const m = paneMetrics(p.container);
      if (!m) continue;
      const offX = (m.w - imageW * m.fitScale) / 2;
      const offY = (m.h - imageH * m.fitScale) / 2;
      const tx = m.w / 2 - zoom * (offX + cx * m.fitScale);
      const ty = m.h / 2 - zoom * (offY + cy * m.fitScale);
      p.stage.style.transform = `translate(${tx}px, ${ty}px) scale(${zoom})`;
    }
  }

  function resetView() {
    zoom = 1;
    cx = imageW / 2;
    cy = imageH / 2;
    apply();
  }

  function setImageSize(w, h) {
    imageW = w > 0 ? w : 0;
    imageH = h > 0 ? h : 0;
    pointers.clear();
    mode = 'idle';
    activePane = null;
    lastPan = null;
    lastPinch = null;
    tapCandidate = null;
    doublePairer.reset();
    resetView();
  }

  function screenToImage(container, clientX, clientY) {
    const m = paneMetrics(container);
    if (!m) return { x: 0, y: 0 };
    const dx = (clientX - m.rect.left) - m.w / 2;
    const dy = (clientY - m.rect.top) - m.h / 2;
    return {
      x: cx + dx / (m.fitScale * zoom),
      y: cy + dy / (m.fitScale * zoom),
    };
  }

  function notifyPinchStart() {
    for (const p of panes) {
      if (p.onPinchStart) p.onPinchStart();
    }
  }

  function onWheel(pane, e) {
    if (imageW <= 0 || imageH <= 0) return;
    e.preventDefault();
    const m = paneMetrics(pane.container);
    if (!m) return;
    const dx = (e.clientX - m.rect.left) - m.w / 2;
    const dy = (e.clientY - m.rect.top) - m.h / 2;
    const ix = cx + dx / (m.fitScale * zoom);
    const iy = cy + dy / (m.fitScale * zoom);
    const dyPx = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * m.h : e.deltaY;
    const factor = Math.pow(WHEEL_ZOOM_BASE, -dyPx);
    const nextZoom = Math.max(minZoom, Math.min(maxZoom, zoom * factor));
    cx = ix - dx / (m.fitScale * nextZoom);
    cy = iy - dy / (m.fitScale * nextZoom);
    zoom = nextZoom;
    clampView();
    apply();
  }

  function onPointerDown(pane, e) {
    if (imageW <= 0 || imageH <= 0) return;
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;

    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType, button: e.button, pane });

    if (pointers.size >= 2) {
      e.preventDefault();
      if (!activePane) activePane = pane;
      mode = 'pinch';
      lastPan = null;
      if (tapCandidate) tapCandidate.multi = true;
      tapCandidate = null;
      doublePairer.reset();
      notifyPinchStart();
      lastPinch = pinchMetrics(pointers);
      return;
    }

    activePane = pane;
    const isMiddle = e.pointerType === 'mouse' && e.button === 1;
    const allowPan = isMiddle || pane.canSinglePointerPan();
    if (allowPan) {
      e.preventDefault();
      mode = 'pan';
      lastPan = { x: e.clientX, y: e.clientY };
      tapCandidate = isMiddle
        ? null
        : { pointerId: e.pointerId, pane, x: e.clientX, y: e.clientY, moved: false, multi: false };
      if (e.pointerType === 'mouse') pane.container.style.cursor = 'grabbing';
    } else {
      mode = 'idle';
      lastPan = null;
      tapCandidate = null;
      doublePairer.reset();
    }
  }

  function onPointerMove(e) {
    const pt = pointers.get(e.pointerId);
    if (!pt) return;
    pt.x = e.clientX;
    pt.y = e.clientY;

    if (mode === 'pinch' && pointers.size >= 2) {
      e.preventDefault();
      const curr = pinchMetrics(pointers);
      const m = activePane ? paneMetrics(activePane.container) : null;
      if (m && lastPinch && curr) {
        const dx1 = (lastPinch.mid.x - m.rect.left) - m.w / 2;
        const dy1 = (lastPinch.mid.y - m.rect.top) - m.h / 2;
        const ix = cx + dx1 / (m.fitScale * zoom);
        const iy = cy + dy1 / (m.fitScale * zoom);
        const ratio = lastPinch.dist > 1 && curr.dist > 1 ? curr.dist / lastPinch.dist : 1;
        const nextZoom = Math.max(minZoom, Math.min(maxZoom, zoom * ratio));
        const dx2 = (curr.mid.x - m.rect.left) - m.w / 2;
        const dy2 = (curr.mid.y - m.rect.top) - m.h / 2;
        cx = ix - dx2 / (m.fitScale * nextZoom);
        cy = iy - dy2 / (m.fitScale * nextZoom);
        zoom = nextZoom;
        clampView();
        apply();
      }
      lastPinch = curr;
      return;
    }

    if (mode === 'pan' && pointers.size === 1 && lastPan && activePane) {
      e.preventDefault();
      const dx = e.clientX - lastPan.x;
      const dy = e.clientY - lastPan.y;
      if (tapCandidate && tapCandidate.pointerId === e.pointerId && !tapCandidate.moved) {
        if (Math.hypot(e.clientX - tapCandidate.x, e.clientY - tapCandidate.y) > TAP_SLOP_PX) {
          tapCandidate.moved = true;
          doublePairer.reset();
        }
      }
      const m = paneMetrics(activePane.container);
      if (m) {
        cx -= dx / (m.fitScale * zoom);
        cy -= dy / (m.fitScale * zoom);
        clampView();
        apply();
      }
      lastPan = { x: e.clientX, y: e.clientY };
    }
  }

  function onPointerEnd(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);

    if (mode === 'pinch') {
      if (pointers.size >= 2) {
        lastPinch = pinchMetrics(pointers);
      } else if (pointers.size === 1) {
        mode = 'pinch-end';
        lastPinch = null;
      } else {
        mode = 'idle';
        lastPinch = null;
        activePane = null;
      }
      return;
    }

    if (mode === 'pinch-end') {
      if (pointers.size === 0) {
        mode = 'idle';
        activePane = null;
      }
      return;
    }

    if (mode === 'pan') {
      if (activePane) activePane.container.style.cursor = '';
      if (
        e.type === 'pointerup' &&
        tapCandidate &&
        tapCandidate.pointerId === e.pointerId &&
        !tapCandidate.moved &&
        !tapCandidate.multi
      ) {
        if (doublePairer.activate({ key: tapCandidate.pane, x: e.clientX, y: e.clientY, time: Date.now() })) {
          resetView();
        }
      }
      mode = 'idle';
      lastPan = null;
      activePane = null;
      tapCandidate = null;
      return;
    }

    if (pointers.size === 0) {
      activePane = null;
      tapCandidate = null;
    }
  }

  const boundListeners = [];
  for (const pane of panes) {
    if (!pane.container) continue;
    const handleWheel = (e) => onWheel(pane, e);
    const handleDown = (e) => onPointerDown(pane, e);
    pane.container.addEventListener('wheel', handleWheel, { passive: false });
    pane.container.addEventListener('pointerdown', handleDown);
    boundListeners.push(() => {
      pane.container.removeEventListener('wheel', handleWheel);
      pane.container.removeEventListener('pointerdown', handleDown);
    });
  }

  window.addEventListener('pointermove', onPointerMove, { passive: false });
  window.addEventListener('pointerup', onPointerEnd);
  window.addEventListener('pointercancel', onPointerEnd);

  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => apply());
    for (const p of panes) {
      if (p.container) ro.observe(p.container);
    }
  }

  return {
    setImageSize,
    resetView,
    apply,
    screenToImage,
    isMultiTouch: () => mode === 'pinch' || mode === 'pinch-end' || pointers.size >= 2,
    getView: () => ({ zoom, cx, cy }),
    destroy: () => {
      for (const off of boundListeners) off();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerEnd);
      window.removeEventListener('pointercancel', onPointerEnd);
      if (ro) ro.disconnect();
    },
  };
}
