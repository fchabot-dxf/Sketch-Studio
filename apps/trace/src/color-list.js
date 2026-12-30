// apps/trace/src/color-list.js — TASK 1195 (with Addenda 1, 3, 4, 5):
// Renders the traced colour list under the Trace sliders:
//   - Each row shows a swatch, its share in %, and member count when merged.
//   - Multi-select: click / Ctrl-click / Shift-click on desktop; tap to toggle on a phone.
//   - Drag-to-merge: drag any row (desktop) or swatch (phone — keeping row/list swipes free to scroll)
//     onto another colour row to merge (all selected merge into destination if dragging a selected row,
//     else just that single row; destination's colour is kept).
//   - Right-click (desktop) / long-press without moving (phone via #ui/long-press.js): opens the shared
//     #ui/context-menu.js menu with "Separate" on a merged colour (no "Merge selected").

import { showContextMenu, closeContextMenu } from '#ui/context-menu.js';
import { createLongPress } from '#ui/long-press.js';

const DRAG_THRESHOLD_PX = 6;

function formatShare(share) {
  if (!Number.isFinite(share) || share <= 0) return '0%';
  if (share < 1) return share.toFixed(1) + '%';
  return Math.round(share) + '%';
}

export function initColorList({ onMerge, onSeparate }) {
  const section = document.getElementById('color-list-section');
  const listEl  = document.getElementById('color-list');
  const countEl = document.getElementById('color-list-count');
  if (!section || !listEl) return { render() {}, clearSelection() {} };

  let currentGroups = [];
  const selected = new Set();
  let lastClicked = null;
  let lastTouchTs = 0;

  let press = null; // active pointer press / drag state
  let ghostEl = null;

  const lp = createLongPress({
    onFire: (x, y) => {
      if (!press || press.dragging) return;
      press.longPressFired = true;
      const target = press.startTarget;
      const group = currentGroups.find((g) => g.target === target);
      if (group && group.merged) {
        openSeparateMenu(x, y, target, true);
      }
    },
  });

  function openSeparateMenu(x, y, targetHex, touch) {
    showContextMenu({
      x,
      y,
      touch,
      items: [
        {
          id: 'trace-color-separate',
          label: 'Separate',
          onSelect: () => {
            selected.delete(targetHex);
            onSeparate(targetHex);
          },
        },
      ],
    });
  }

  function syncSelectionClasses() {
    for (const row of listEl.querySelectorAll('.tr-color-row')) {
      const on = selected.has(row.dataset.color);
      row.classList.toggle('selected', on);
      row.setAttribute('aria-selected', String(on));
    }
  }

  function clearDragVisuals() {
    if (ghostEl) { ghostEl.remove(); ghostEl = null; }
    for (const row of listEl.querySelectorAll('.tr-color-row.dragging, .tr-color-row.drop-target')) {
      row.classList.remove('dragging', 'drop-target');
    }
  }

  function showGhost(x, y, targetHex, count) {
    if (!ghostEl) {
      ghostEl = document.createElement('div');
      ghostEl.className = 'tr-color-drag-ghost';
      const sw = document.createElement('span');
      sw.className = 'tr-color-drag-ghost-swatch';
      sw.style.backgroundColor = targetHex;
      ghostEl.appendChild(sw);
      if (count > 1) {
        const badge = document.createElement('span');
        badge.className = 'tr-color-drag-ghost-count';
        badge.textContent = `${count} colours`;
        ghostEl.appendChild(badge);
      }
      document.body.appendChild(ghostEl);
    }
    ghostEl.style.left = `${x + 12}px`;
    ghostEl.style.top  = `${y - 14}px`;
  }

  function updateDropTarget(clientX, clientY) {
    const els = typeof document.elementsFromPoint === 'function'
      ? document.elementsFromPoint(clientX, clientY)
      : [document.elementFromPoint(clientX, clientY)].filter(Boolean);
    let hitRow = null;
    for (const el of els) {
      const r = el && el.closest ? el.closest('.tr-color-row') : null;
      if (r && listEl.contains(r)) { hitRow = r; break; }
    }
    const valid = !!hitRow && hitRow.dataset.color !== press.startTarget;
    const nextTarget = valid ? hitRow.dataset.color : null;
    if (nextTarget === press.dropTarget) return;
    press.dropTarget = nextTarget;
    for (const row of listEl.querySelectorAll('.tr-color-row.drop-target')) {
      row.classList.remove('drop-target');
    }
    if (valid) hitRow.classList.add('drop-target');
  }

  function render(groups, visible) {
    currentGroups = Array.isArray(groups) ? groups : [];
    const present = new Set(currentGroups.map((g) => g.target));
    for (const h of [...selected]) {
      if (!present.has(h)) selected.delete(h);
    }
    if (lastClicked && !present.has(lastClicked)) lastClicked = null;

    section.hidden = !visible || currentGroups.length === 0;
    if (countEl) countEl.textContent = currentGroups.length ? `(${currentGroups.length})` : '';

    listEl.innerHTML = '';
    for (const g of currentGroups) {
      const li = document.createElement('li');
      li.className = 'tr-color-row' + (selected.has(g.target) ? ' selected' : '');
      li.dataset.color = g.target;
      li.dataset.merged = String(!!g.merged);
      li.dataset.count = String(g.memberCount);
      li.tabIndex = 0;
      li.setAttribute('aria-selected', String(selected.has(g.target)));

      const sw = document.createElement('span');
      sw.className = 'tr-color-swatch';
      sw.style.backgroundColor = g.target;
      sw.setAttribute('aria-hidden', 'true');
      sw.title = 'Drag onto another colour to merge';

      const share = document.createElement('span');
      share.className = 'tr-color-share';
      share.textContent = formatShare(g.share);

      li.append(sw, share);

      if (g.merged) {
        const badge = document.createElement('span');
        badge.className = 'tr-color-count';
        badge.textContent = `${g.memberCount} merged`;
        li.appendChild(badge);
      }

      listEl.appendChild(li);
    }
  }

  // ── Pointer handlers (tap/click selection + pointer drag-to-merge + touch long-press) ──

  listEl.addEventListener('pointerdown', (e) => {
    const isTouch = e.pointerType === 'touch';
    if (isTouch) lastTouchTs = Date.now();
    if (!isTouch && e.button !== 0) return;

    const row = e.target.closest('.tr-color-row');
    if (!row || !listEl.contains(row)) {
      if (!isTouch && selected.size) {
        selected.clear();
        syncSelectionClasses();
      }
      return;
    }

    closeContextMenu();
    const onSwatch = !!e.target.closest('.tr-color-swatch');
    // Phone: start drag ONLY from the swatch itself (which has touch-action: none) so vertical swipes
    // on the rest of the row or empty list space scroll the sidebar naturally.
    // Desktop: drag may start anywhere on the row.
    const canDrag = !isTouch || onSwatch;

    press = {
      pointerId: e.pointerId,
      isTouch,
      startX: e.clientX,
      startY: e.clientY,
      startTarget: row.dataset.color,
      canDrag,
      dragging: false,
      moved: false,
      longPressFired: false,
      dragSources: [],
      dropTarget: null,
    };

    if (isTouch) lp.start(e);
  });

  window.addEventListener('pointermove', (e) => {
    if (!press || e.pointerId !== press.pointerId) return;
    if (press.isTouch) lp.move(e);
    if (press.longPressFired) return;

    const dist = Math.hypot(e.clientX - press.startX, e.clientY - press.startY);
    if (!press.dragging) {
      if (dist < DRAG_THRESHOLD_PX) return;
      press.moved = true;
      if (!press.canDrag) return; // touch swipe outside swatch -> let browser scroll
      lp.cancel();
      press.dragging = true;
      press.dragSources = selected.has(press.startTarget)
        ? [...selected]
        : [press.startTarget];
      for (const h of press.dragSources) {
        const r = listEl.querySelector(`.tr-color-row[data-color="${h}"]`);
        if (r) r.classList.add('dragging');
      }
    }

    if (press.dragging) {
      showGhost(e.clientX, e.clientY, press.startTarget, press.dragSources.length);
      updateDropTarget(e.clientX, e.clientY);
    }
  });

  function finishPress(e, cancelled) {
    if (!press || e.pointerId !== press.pointerId) return;
    const p = press;
    press = null;
    lp.cancel();
    clearDragVisuals();

    if (cancelled || p.longPressFired) return;

    if (p.dragging) {
      if (p.dropTarget && p.dropTarget !== p.startTarget) {
        selected.clear();
        onMerge(p.dragSources, p.dropTarget);
      }
      return;
    }

    if (p.moved) return; // touch scroll swipe outside swatch

    // Tap (phone) or click (desktop) selection
    if (p.isTouch) {
      if (selected.has(p.startTarget)) selected.delete(p.startTarget);
      else selected.add(p.startTarget);
      lastClicked = p.startTarget;
    } else if (e.shiftKey && lastClicked) {
      const order = currentGroups.map((g) => g.target);
      const a = order.indexOf(lastClicked);
      const b = order.indexOf(p.startTarget);
      if (a >= 0 && b >= 0) {
        if (!(e.ctrlKey || e.metaKey)) selected.clear();
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        for (let i = lo; i <= hi; i++) selected.add(order[i]);
      } else {
        selected.clear();
        selected.add(p.startTarget);
        lastClicked = p.startTarget;
      }
    } else if (e.ctrlKey || e.metaKey) {
      if (selected.has(p.startTarget)) selected.delete(p.startTarget);
      else selected.add(p.startTarget);
      lastClicked = p.startTarget;
    } else {
      selected.clear();
      selected.add(p.startTarget);
      lastClicked = p.startTarget;
    }
    syncSelectionClasses();
  }

  window.addEventListener('pointerup', (e) => finishPress(e, false));
  window.addEventListener('pointercancel', (e) => finishPress(e, true));

  // Desktop right-click (touch long-press is owned by #ui/long-press.js above)
  listEl.addEventListener('contextmenu', (e) => {
    const row = e.target.closest('.tr-color-row');
    if (!row || !listEl.contains(row)) return;
    e.preventDefault();
    if (Date.now() - lastTouchTs < 800 && e.button !== 2) return;
    if (row.dataset.merged !== 'true') return;
    openSeparateMenu(e.clientX, e.clientY, row.dataset.color, false);
  });

  // Keyboard ContextMenu / Shift+F10 on a focused merged row
  listEl.addEventListener('keydown', (e) => {
    const row = e.target.closest('.tr-color-row');
    if (!row || row.dataset.merged !== 'true') return;
    if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
      e.preventDefault();
      const r = row.getBoundingClientRect();
      openSeparateMenu(r.left + r.width / 2, r.bottom, row.dataset.color, false);
    }
  });

  return {
    render,
    clearSelection: () => {
      selected.clear();
      lastClicked = null;
      syncSelectionClasses();
    },
  };
}
