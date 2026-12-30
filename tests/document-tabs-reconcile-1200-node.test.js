// tests/document-tabs-reconcile-1200-node.test.js — TASK 1200 (BUG-940):
// Reconciling .sk-doctab nodes in place by t.key so a save-dot or status redraw between press and release
// never detaches a tab's <button> and swallows its click (the tab-button half of TASK 628).
// Also checks in-place updates of active, dot, name, title, home icon, aria-label, add/remove/reorder,
// loadingEl/"+" placement, and focus preservation.
import assert from 'node:assert';
import { open, createProfile } from './helpers/node-app.js';
import { createDocumentTabs } from '#ui/document-tabs.js';
import { createDocumentActivity } from '#ui/document-activity.js';
import { HOME_KINDS } from '#ui/document-home.js';

const profile = await createProfile();
const app = await open({ host: 'sketchstudio', profile });
try {
  const doc = app.document;

  const makeStrip = (initialTabs, { statuses = {}, remotes = new Set() } = {}) => {
    let tabs = initialTabs.map((t) => ({ ...t }));
    const statusMap = new Map(Object.entries(statuses));
    const log = [];
    const activity = createDocumentActivity();
    const store = {
      status: (id) => statusMap.get(id) || { state: 'saved', at: 1, reason: null },
      isRemote: (id) => remotes.has(id),
      subscribe: () => () => {},
      listRecent: async () => [],
      get: async () => null,
    };
    const buffer = {
      ready: Promise.resolve(),
      tabs: () => tabs.map((t) => ({ ...t })),
    };
    const actions = {
      activateTab: async (key) => {
        log.push('activate ' + key);
        for (const t of tabs) t.active = t.key === key;
      },
      closeTab: async (key) => {
        log.push('close ' + key);
        tabs = tabs.filter((t) => t.key !== key);
      },
      newDesign: async () => { log.push('new'); },
    };
    const strip = createDocumentTabs({ getBuffer: () => buffer, store, pollMs: 1e9, doc, actions, activity });
    doc.body.appendChild(strip.el);
    const settle = async () => {
      for (let i = 0; i < 3; i++) {
        await new Promise((r) => setTimeout(r, 5));
        strip.refresh();
      }
    };
    return {
      strip,
      activity,
      log,
      settle,
      setTabs: (next) => { tabs = next.map((t) => ({ ...t })); },
      getTabs: () => tabs,
      setStatus: (id, st) => { statusMap.set(id, st); },
      setRemote: (id, on) => { if (on) remotes.add(id); else remotes.delete(id); },
      wraps: () => [...strip.el.querySelectorAll('.sk-doctab')],
      wrapOf: (key) => strip.el.querySelector(`.sk-doctab[data-key="${key}"]`),
      mainOf: (key) => strip.el.querySelector(`.sk-doctab[data-key="${key}"] .sk-doctab-main`),
      xOf: (key) => strip.el.querySelector(`.sk-doctab[data-key="${key}"] .sk-doctab-x`),
    };
  };

  // Simulates browser pointer click semantics: mousedown on target -> intervening render -> mouseup on
  // the element at the same slot; browser only fires click when the pressed button stayed connected
  // and is the same element released on.
  const browserClickAcrossRedraw = async (getButton, betweenPressAndRelease) => {
    const downBtn = getButton();
    assert(downBtn, 'button exists on pointerdown');
    betweenPressAndRelease();
    const upBtn = getButton();
    if (downBtn.isConnected && upBtn === downBtn) {
      downBtn.click();
    }
    return { downBtn, upBtn, stayedConnected: downBtn.isConnected, sameNode: upBtn === downBtn };
  };

  // ── 1. Mid-click save-dot clearing on Beta while pressing Untitled (exact TASK 1195b / 1200 failure) ──
  {
    const h = makeStrip(
      [
        { key: 'k1', designId: 'd1', name: 'Beta', active: true, home: { kind: HOME_KINDS.DRIVE } },
        { key: 'k2', designId: null, name: 'Untitled', active: false, home: { kind: HOME_KINDS.NONE } },
      ],
      { statuses: { d1: { state: 'saving', at: 1, reason: null } }, remotes: new Set(['d1']) },
    );
    await h.settle();
    assert(h.wrapOf('k1').classList.contains('has-dot'), 'Beta starts with saving dot');
    assert(h.wrapOf('k1').querySelector('.sk-doctab-dot.saving'), 'Beta dot is saving');

    const wrap1Before = h.wrapOf('k1');
    const main1Before = h.mainOf('k1');
    const x1Before = h.xOf('k1');
    const wrap2Before = h.wrapOf('k2');
    const main2Before = h.mainOf('k2');

    // Press on Untitled (k2), then Beta's saving dot clears before release
    const res = await browserClickAcrossRedraw(
      () => h.mainOf('k2'),
      () => {
        h.setStatus('d1', { state: 'saved', at: 2, reason: null });
        h.strip.refresh();
      },
    );
    await h.settle();

    assert.strictEqual(res.stayedConnected, true, 'Untitled button stays connected across Beta dot redraw');
    assert.strictEqual(res.sameNode, true, 'Untitled button is the exact same DOM node across Beta dot redraw');
    assert.strictEqual(h.wrapOf('k1'), wrap1Before, 'Beta wrap node reused in place');
    assert.strictEqual(h.mainOf('k1'), main1Before, 'Beta main button reused in place');
    assert.strictEqual(h.xOf('k1'), x1Before, 'Beta close button reused in place');
    assert.strictEqual(h.wrapOf('k2'), wrap2Before, 'Untitled wrap node reused in place');
    assert.strictEqual(h.mainOf('k2'), main2Before, 'Untitled main button reused in place');
    assert.deepStrictEqual(h.log, ['activate k2'], 'click on Untitled was NOT swallowed and activated k2');
    assert.strictEqual(h.wrapOf('k2').classList.contains('active'), true, 'Untitled is now active');
    assert.strictEqual(h.wrapOf('k1').classList.contains('active'), false, 'Beta is no longer active');
    assert.strictEqual(h.wrapOf('k1').classList.contains('has-dot'), false, 'Beta dot cleared');
    assert.strictEqual(h.wrapOf('k1').querySelector('.sk-doctab-dot'), null, 'Beta dot element removed');

    // Also press on Beta's own close button while Beta transitions saved -> save-failed
    const closeRes = await browserClickAcrossRedraw(
      () => h.xOf('k1'),
      () => {
        h.setTabs(h.getTabs().map((t) => (t.key === 'k1' ? { ...t, needsSavePrompt: 'save-failed' } : t)));
        h.setStatus('d1', { state: 'failed', at: 3, reason: 'offline' });
        h.strip.refresh();
      },
    );
    await h.settle();
    assert.strictEqual(closeRes.stayedConnected, true, 'Beta close button stays connected when its own dot appears');
    assert.strictEqual(closeRes.sameNode, true, 'Beta close button is reused in place');
    assert.deepStrictEqual(h.log, ['activate k2', 'close k1'], 'close click on Beta was NOT swallowed');
    h.strip.destroy();
    console.log('PASS 1: mid-click dot redraw preserves DOM nodes and never swallows activate or close clicks');
  }

  // ── 2. In-place updates: dot classes, name, aria-label, title, home icon order, focus preservation ──
  {
    const h = makeStrip(
      [
        { key: 'k1', designId: 'd1', name: 'Alpha', active: true, home: { kind: HOME_KINDS.NONE } },
        { key: 'k2', designId: 'd2', name: 'Beta', active: false, home: { kind: HOME_KINDS.DRIVE } },
      ],
      { statuses: { d1: { state: 'saved', at: 1 }, d2: { state: 'saved', at: 1 } }, remotes: new Set(['d2']) },
    );
    await h.settle();
    const m1 = h.mainOf('k1');
    const x1 = h.xOf('k1');
    m1.focus();
    assert.strictEqual(doc.activeElement, m1, 'k1 main has focus');

    // Update k1: rename, add file home, add failed dot, toggle active to k2
    h.setTabs([
      { key: 'k1', designId: 'd1', name: 'Alpha Renamed', active: false, needsSavePrompt: 'save-failed', home: { kind: HOME_KINDS.FILE, name: 'alpha.sketch.json' } },
      { key: 'k2', designId: 'd2', name: 'Beta', active: true, home: { kind: HOME_KINDS.DRIVE } },
    ]);
    h.setStatus('d1', { state: 'failed', at: 2, reason: 'disk' });
    h.strip.refresh();

    assert.strictEqual(h.mainOf('k1'), m1, 'k1 main reused across rename/home/dot/active change');
    assert.strictEqual(h.xOf('k1'), x1, 'k1 x reused across rename/home/dot/active change');
    assert.strictEqual(doc.activeElement, m1, 'focus stays on k1 main after redraw');
    assert.strictEqual(m1.getAttribute('aria-selected'), 'false');
    assert.strictEqual(m1.tabIndex, -1);
    assert.strictEqual(h.mainOf('k2').getAttribute('aria-selected'), 'true');
    assert.strictEqual(h.mainOf('k2').tabIndex, 0);
    assert.strictEqual(m1.querySelector('.sk-doctab-name').textContent, 'Alpha Renamed');
    assert.strictEqual(x1.getAttribute('aria-label'), 'Close Alpha Renamed');
    assert.strictEqual(m1.firstElementChild.className, 'sk-doctab-home', 'home icon is placed BEFORE the tab name');
    assert.strictEqual(m1.firstElementChild.dataset.home, 'file');
    assert(m1.title.includes('Alpha Renamed'), 'title carries updated name: ' + m1.title);
    assert(h.wrapOf('k1').classList.contains('has-dot'));
    assert(x1.querySelector('.sk-doctab-dot.failed'), 'failed dot present on x');
    assert.strictEqual(x1.querySelector('.sk-doctab-xg').textContent, '×', 'close glyph intact');

    // Switch home from file -> drive -> none, and dot failed -> saving -> unsaved
    h.setRemote('d1', true);
    h.setTabs([
      { key: 'k1', designId: 'd1', name: 'Alpha Renamed', active: false, needsSavePrompt: null, home: { kind: HOME_KINDS.DRIVE } },
      { key: 'k2', designId: 'd2', name: 'Beta', active: true, home: { kind: HOME_KINDS.DRIVE } },
    ]);
    h.setStatus('d1', { state: 'saving', at: 3, reason: null });
    h.strip.refresh();
    assert.strictEqual(m1.querySelector('.sk-doctab-home').dataset.home, 'drive');
    assert(x1.querySelector('.sk-doctab-dot.saving'), 'dot updated to saving');

    h.setTabs([
      { key: 'k1', designId: null, name: 'Alpha Renamed', active: false, needsSavePrompt: 'unsaved', home: { kind: HOME_KINDS.NONE } },
      { key: 'k2', designId: 'd2', name: 'Beta', active: true, home: { kind: HOME_KINDS.DRIVE } },
    ]);
    h.strip.refresh();
    assert.strictEqual(m1.querySelector('.sk-doctab-home'), null, 'home icon removed when home becomes NONE');
    assert.strictEqual(x1.querySelector('.sk-doctab-dot').className.trim(), 'sk-doctab-dot', 'unsaved dot has plain class');

    h.strip.destroy();
    console.log('PASS 2: in-place updates for active, aria-selected, tabIndex, title, name, aria-label, home icon, dot, focus');
  }

  // ── 3. Add, remove, reorder, and loadingEl / "+" placement ──
  {
    const h = makeStrip([
      { key: 'k1', designId: 'd1', name: 'One', active: true },
      { key: 'k2', designId: 'd2', name: 'Two', active: false },
    ]);
    await h.settle();
    const w1 = h.wrapOf('k1');
    const w2 = h.wrapOf('k2');
    const plus = h.strip.el.querySelector('.sk-doctab-new');

    // Start a loading tab, then add k3
    let finishLoad;
    h.activity.load('Three', () => new Promise((r) => { finishLoad = r; }));
    h.strip.refresh();
    const loadingEl = h.strip.el.querySelector('.sk-doctab-loading');
    assert(loadingEl, 'loading tab rendered');
    assert.strictEqual(loadingEl.nextElementSibling, plus, 'loadingEl sits directly before "+"');

    h.setTabs([
      { key: 'k1', designId: 'd1', name: 'One', active: true },
      { key: 'k2', designId: 'd2', name: 'Two', active: false },
      { key: 'k3', designId: 'd3', name: 'Three', active: false },
    ]);
    h.strip.refresh();
    const w3 = h.wrapOf('k3');
    assert.strictEqual(h.wrapOf('k1'), w1, 'k1 kept on add');
    assert.strictEqual(h.wrapOf('k2'), w2, 'k2 kept on add');
    assert.deepStrictEqual(h.wraps().map((w) => w.dataset.key), ['k1', 'k2', 'k3']);
    assert.strictEqual(w3.nextElementSibling, loadingEl, 'new tab placed before loadingEl');

    finishLoad();
    await h.settle();
    assert.strictEqual(h.strip.el.querySelector('.sk-doctab-loading'), null, 'loadingEl gone after load settles');
    assert.strictEqual(w3.nextElementSibling, plus, 'last tab sits directly before "+"');

    // Remove k2 and reorder [k3, k1]
    h.setTabs([
      { key: 'k3', designId: 'd3', name: 'Three', active: false },
      { key: 'k1', designId: 'd1', name: 'One', active: true },
    ]);
    h.strip.refresh();
    assert.strictEqual(w2.isConnected, false, 'closed tab k2 removed');
    assert.strictEqual(h.wrapOf('k3'), w3, 'k3 reused across reorder');
    assert.strictEqual(h.wrapOf('k1'), w1, 'k1 reused across reorder');
    assert.deepStrictEqual(h.wraps().map((w) => w.dataset.key), ['k3', 'k1']);
    assert.strictEqual(w1.nextElementSibling, plus, 'reordered tabs stay before "+"');

    // Click handlers still activate the right keys after reorder
    h.mainOf('k3').click();
    await h.settle();
    assert.deepStrictEqual(h.log, ['activate k3'], 'reordered tab activates its own key');

    h.strip.destroy();
    console.log('PASS 3: add, remove, reorder, and loadingEl/"+" placement preserved');
  }

  console.log('document-tabs-reconcile-1200-node: ok');
} finally {
  await app.close();
}
