// packages/ui/document-buffer-core.js — the shared AUTOSAVE LOOP of an app (PERSIST-2, reworked in TASK 474) and its open TABS (TASK 558).
// TASK 881: the loop TAKES its project store (`store`, passed by the page: no default here), so a page that keeps its designs in memory (Shaper's Fusion
// panel build: project-store-core.js createProjectStore + createMemoryAdapter) loads no Drive or Google sign-in module. #ui/document-buffer.js is this
// loop with the page's shared store as the default (getProjectStore(), project-store.js): every website's import, unchanged.// Polls the app state, and when it changed writes the document (packages/core/document.js serializeDocument + this host's
// sidecar) into the app's CURRENT DESIGN through the project store (project-store.js: projects and designs on IndexedDB). It
// also loads a design into the app (the initial restore, Open, New, Open from file) and offers the design actions a
// sidebar needs. The store's "current" pointer and the open-tabs buffer (below) are shared by every page of ONE
// origin (TASK 696: each app is its own website, so on the published sites that is the pages of one app; the local dev server serves all four on one).
//
// THE SAVE RULE (owner, 2026-11-12: "Auto save only once I actually saved and named"; docs/DOCUMENT-TABS-DESIGN.md, Saving): a NEW
// design (a fresh page, New design, a new tab) is an in-memory "Untitled" that is NOT stored anywhere until the user saves it the first
// time with a name (saveAs). From that first named save on, edits autosave into it. THIS module is the one place that decides "stored
// or not yet": the buffer is unbound (designId() === null) exactly while the design shown is an unsaved Untitled, and an unbound buffer
// never writes. needsSavePrompt() is the headless decision a close / leave prompt asks.
//
// TABS (TASK 558, docs/DOCUMENT-TABS-DESIGN.md section 4): several designs open at once, ONE live state. Switching tabs saves the active
// design, puts its document, undo/redo arrays, view and the host's session aside in a tab record, and loads the other tab's record
// into the same state (a SWAP; measured ~30 ms at 300 constraints, about one frame's solve).
//
// ONE LIST OF OPEN TABS PER ORIGIN (TASK 684, owner turns 1768-1775; TASK 696: one origin per app on the published sites): the open tabs live in ONE
// shared working buffer (project-store.js readBuffer / updateBuffer), so every app page of the origin shows the same tabs, in the same order, with the same
// active tab, unsaved Untitled tabs included. Each app shows ITS view of a document (its own sidecar, or its defaults when the document
// has none) and passes every other app's through: the buffer keeps the WHOLE document (fullDoc: every app's sidecar) while an autosave still writes only
// this app's sidecar (458). What stays per APP: the stage (each host's own MODE_KEY / STAGE_KEY), and each app's SESSION of a tab (hostSessions[app]:
// Pen Plotter's toolpath selection (its toolpath undo stays in the page, TASK 1058), Shaper's Prepare state, Trace's photo): written into the buffer under the app's own slot, the other
// apps' slots passed through. The document's undo / redo history stays with the PAGE (in memory, not in the buffer: a reload starts with an
// empty history, as a reload always did; an undo step is a whole-state snapshot of this app's state, which another app could not apply).
//
// DDCS Studio lessons this steals (already paid for there, not rediscovered — see web/data/fsHandles.js,
// web/ui/fileSaveState.js:164):
//   - Autosave != a named save. Naming/saving-as/opening are explicit design actions (below); the loop never prompts.
//   - NO beforeunload warning for a clean STORED design. The buffer survives reload, so a warning would cry wolf on every refresh
//     and teach people to click through real ones. A passive status callback is the only truth-teller. The exception the save rule
//     makes: while needsSavePrompt() answers (an unsaved Untitled with content, or a design whose last save failed) the browser's
//     leave-page warning is armed, because leaving then really loses work.
//   - All storage is best-effort: a write/read failure just means "not saved this time," never a thrown
//     error the host has to handle (the explicit actions DO throw readable errors: the user asked for them).
//   - Hosts you don't own pass through: a save replaces only its own doc.hosts entry (TASK 458, kept per design in the store).
//   - Opening a document REPLACES the whole state (see #core/document.js's deserializeDocument) — never
//     a blend of old + restored.
//   - A buffer is BOUND to the design it loaded / created and keeps writing into THAT design, not into whatever the global
//     "current" pointer says later: a second tab that opens another design must not get this tab's drawing written into it.
//
// This module is UI-layer (DOM/IndexedDB), not #core — #core stays pure/testable.

import { serializeDocument, deserializeDocument, validateDocument, hasGeometry, BLOB_HASH_SUFFIX } from '#core/document.js';
import { emptyDocument } from '#ui/project-store-core.js';
import { browserFileSeam, serializeProjectFile, parseProjectFile, projectFileName, designNameOfFile } from '#ui/project-file.js';
import { homeOf } from '#ui/document-home.js'; // TASK 759: where a tab's design lives (Drive, a file on this device, or nowhere yet)
import { track } from '#ui/analytics.js'; // TASK 738: a design saved under a name
import { syncTextOutlines } from '#ui/text-fonts.js'; // TASK 845: a read document's texts get their letters back (they are never stored)
import { showNotification } from '#ui/notification-manager.js';
import SettingsManager, { docUnit, newDesignUnit, showDesignUnit } from '#core/settings-manager.js'; // TASK 1120: the open design's unit; TASK 1136: its change is a document change

/** T7 (owner ruling 2026-11-12): at most this many designs open at once (each tab keeps up to HISTORY_DEPTH undo steps in memory). */
export const MAX_TABS = 10;
/** The name an unsaved design shows. */
export const UNTITLED = 'Untitled';
/** TASK 706 ("everything in Design"): the restore reasons that are a design the user OPENED: a new design (blank or a template, a new tab), Open, Open from
 *  file. A host that declares `showDesign` shows its Design view for these, before onRestored. Not: 'switch' (a tab switch keeps the stage), 'restore' (the
 *  page's own restore keeps the stored stage), 'conflict' (a Drive reload of the same tab). (Moved here from Shaper's modes.js, TASK 705.) */
export const OPENING_REASONS = Object.freeze(new Set(['new', 'open', 'file']));
/** TASK 766: the restore reasons that show the SAME tab again: a tab switch ('switch') and the Drive version of the shown design loaded on the user's choice
 *  ('conflict'). Its own view and stage selection come back with it (the buffer puts state.view and the host's session back), so a host frames the drawing
 *  only for the other reasons. */
export const SAME_TAB_REASONS = Object.freeze(new Set(['switch', 'conflict']));
const TAB_BUFFER_FIELDS = ['doc', 'history', 'redoStack', 'view', 'hostSessions', 'lastSig', 'emptySig', 'hasOwnSidecar', 'content', 'saveOk', 'designId', 'name', 'file'];
/** Render caches stamped by svg-renderer on live constraints; stripped from change signatures so viewing / zooming / panning never triggers a save (task 687). */
const RENDER_CONSTRAINT_KEYS = ['glyphPos', '__visible', '__showGlyph'];
/** TASK 1136: a string this long or longer is looked up for its declared hash (#core/document.js BLOB_HASH_SUFFIX); a shorter one is compared as it is (the
 *  lookup's cost, not its rule: a short text with a hash beside it is still compared exactly). An object or an array is always looked up. */
const BLOB_MIN_CHARS = 4096;
const BLOB_MARK = '\u0000blob:';
/** JSON.stringify's replacer of a change signature (TASK 1136): a large immutable value (a text, an object, an array) enters by the hash its document keeps beside
 *  it, never by its content. */
function blobByHash(key, value) {
  const big = typeof value === 'string' ? value.length >= BLOB_MIN_CHARS : value !== null && typeof value === 'object';
  if (!big || !this || typeof this[key + BLOB_HASH_SUFFIX] !== 'string') return value;
  return BLOB_MARK + this[key + BLOB_HASH_SUFFIX];
}
/** THE change signature of a document (the autosave's, an Untitled's content test, the open tabs' merge): its JSON, without the render caches (task 687), each
 *  large immutable value by its hash (TASK 1136). Compared, never stored. */
export function docChangeSig(doc) {
  if (!doc || !doc.geometry || !Array.isArray(doc.geometry.constraints) || !doc.geometry.constraints.length) return JSON.stringify(doc, blobByHash);
  return JSON.stringify({
    ...doc,
    geometry: {
      ...doc.geometry,
      constraints: doc.geometry.constraints.map((c) => {
        if (!c || typeof c !== 'object') return c;
        let copy = null;
        for (const k of RENDER_CONSTRAINT_KEYS) {
          if (k in c) { if (!copy) copy = { ...c }; delete copy[k]; }
        }
        return copy || c;
      }),
    },
  }, blobByHash);
}
/** The empty baseline of an unsaved Untitled the shared buffer says HAS content (TASK 684): no signature equals it, so the tab asks THE question when closed
 *  (its own empty baseline was taken by another app or an earlier page, whose signature is not this app's). */
const HAS_CONTENT = '';

/**
 * TASK 684: the ONE open-tabs working buffer is shared by every app and every page (browser tab) of this origin. A page writes it as a MERGE with what
 * is stored, so two pages open at the same time never silently lose a tab or a tab's content (the simplest safe rule):
 *   stored  the buffer as it is now (another page may have written it since this page last did); null = none
 *   mine    this page's snapshot (captureBufferSnapshot); null = this page holds only an empty Untitled
 *   base    Map key -> tabSig of the tabs this page has held, as it last READ or WROTE them (what "changed elsewhere" is measured against)
 *   app     this page's app: each app owns ITS slot of a tab's hostSessions (the 458 rule, for sessions): the others are taken from `stored`
 * Rules: a tab of mine is written as mine, unless another page changed it since (stored != base): then, if this page did not change it (mine == base),
 * the other page's version is kept; if both changed it, mine is written AND theirs is kept as another tab. A tab this page never held (another page
 * opened it) is kept after mine; one this page held and closed is dropped, unless another page changed it since. A stored design is listed once.
 * Order and the active tab: this page's (the last writer's). Returns { buffer, wrote: Map key -> tabSig written as this page's }.
 */
export function tabSig(t) { return t.designId ? 'd:' + t.designId : 'u:' + JSON.stringify(t.name) + docChangeSig(t.doc); } // TASK 1136: the doc by docChangeSig (its large values by their hashes)
export function mergeTabBuffers(stored, mine, base, app) {
  const theirs = (stored && Array.isArray(stored.tabs) ? stored.tabs : []).filter(Boolean);
  const byKey = new Map(theirs.map((t) => [t.key, t]));
  const own = mine ? mine.tabs : [];
  const ownKeys = new Set(own.map((t) => t.key));
  const sessionsOf = (t, other) => {
    const out = { ...((other && other.hostSessions) || t.hostSessions || {}) };
    if (t.hostSessions && t.hostSessions[app] !== undefined) out[app] = t.hostSessions[app]; else delete out[app];
    return out;
  };
  const out = [], extra = [], wrote = new Map();
  for (const t of own) {
    const s = byKey.get(t.key), b = base.get(t.key), mineSig = tabSig(t);
    const theirSig = s ? tabSig(s) : null;
    if (!s || b === undefined || theirSig === b || theirSig === mineSig) { out.push({ ...t, hostSessions: sessionsOf(t, s) }); wrote.set(t.key, mineSig); continue; }
    if (mineSig === b) { out.push({ ...s, hostSessions: sessionsOf(t, s) }); continue; } // changed only by another page: its newer version stays
    out.push({ ...t, hostSessions: sessionsOf(t, s) }); wrote.set(t.key, mineSig);       // changed here AND there: mine, and theirs as another tab
    extra.push({ ...s, key: s.key + '+' + Math.random().toString(36).slice(2, 7) });
  }
  for (const s of theirs) {
    if (ownKeys.has(s.key)) continue;
    const b = base.get(s.key);
    if (b !== undefined && tabSig(s) === b) continue; // this page closed it and no other page changed it since
    extra.push(s);
  }
  const ids = new Set(out.filter((t) => t.designId).map((t) => t.designId));
  for (const t of extra) { if (t.designId) { if (ids.has(t.designId)) continue; ids.add(t.designId); } out.push(t); }
  if (!out.length) return { buffer: null, wrote };
  const has = (k) => k != null && out.some((t) => t.key === k);
  const activeKey = mine && has(mine.activeKey) ? mine.activeKey : (stored && has(stored.activeKey) ? stored.activeKey : out[0].key);
  const currentId = mine ? mine.currentId : (stored ? stored.currentId || null : null);
  return { buffer: { v: 2, activeKey, currentId, tabs: out }, wrote };
}

/**
 * createDocumentBuffer({ state, app, hostName, getHostData, hostVersion, session, onRestored, showDesign, store, pollMs, onStatusChange, canvas, doc, win })
 *   state: the live sketch state to persist/restore (same shape #core/document.js expects).
 *   app: the app id ('sketchstudio' | 'shaper' | 'penplotter'), stored on the design (who saved it last).
 *   hostName / getHostData: OPTIONAL — if given, getHostData() is called at save time and embedded
 *     under doc.hosts[hostName] (e.g. penplotter's pens/toolpaths). Omit for a host with no side-car data of its own.
 *   hostRevision: OPTIONAL (TASK 1136) — () -> a value (number / string) that CHANGES whenever getHostData() could return something else (the host's stores' own
 *     change marks). With it the sidecar is read only when the document version says it may have changed (THE DOCUMENT VERSION, below); a host with a sidecar
 *     and no hostRevision has its document read at every tick, as before task 1136. Omit for a host with no sidecar.
 *   hostVersion: OPTIONAL (TASK 812) — the highest `version` of its own sidecar this host can read. A document whose hosts[hostName].version is ABOVE it (made by a
 *     newer version of the app) is opened but NEVER written over: no autosave, no Save / Save as over a file, nothing to Drive (a write would drop what this
 *     version does not know); its sidecar rides on VERBATIM in the working buffer and in copies; onRestored gets `newer: true` (the host shows its one notice).
 *     Omit for a host whose sidecar has no version.
 *   session: OPTIONAL { capture() -> data, restore(data | undefined), stored?(data) -> data } — the host's IN-MEMORY per-design data that is not in
 *     the document (e.g. Pen Plotter's toolpath undo stacks): captured when a tab is put aside, restored when it comes back; restore(undefined)
 *     = a design that has none yet (reset). Omit for a host with nothing of that kind. stored(data) (TASK 684): the part of it the open-tabs working
 *     buffer keeps across a reload (the buffer is IndexedDB: plain, storable data only; no DOM element, canvas, nor a photo, TASK 567);
 *     omitted = all of it is storable. It is applied to data that is already its own result too (a tab the buffer gave this page), so it must keep that.
 *   onRestored({ restored, hosts, name, reason, removedVcarves }): OPTIONAL — called after the state was replaced (initial restore, openDesign, newDesign,
 *     openFile, a Drive conflict reload, a tab switch / new tab / close). `reason`: 'restore' | 'open' | 'new' | 'file' | 'conflict' |
 *     'switch'. The host re-solves / repaints and applies ITS sidecar from `hosts` (or resets its own state to defaults when
 *     `hosts[hostName]` is absent: a design without a sidecar must not inherit the previous one). On 'switch' the tab's own view has
 *     already been put back on state.view. `damagedShapes` (BUG-305): the shapes of a loaded stored design / file that name a missing joint (the buffer shows its one notice). `removedVcarves` (TASK 741): #core/document.js deserializeDocument's count of the V-carve regions an old
 *     document carried and that were not loaded (0 for any other document); Shaper says so once in Prepare, the other hosts ignore it.
 *   showDesign(): OPTIONAL (TASK 706) — how this host shows its Design view; called before onRestored when the reason is one of OPENING_REASONS (a design the
 *     user opened is shown in Design, from any stage). Omit it and the stage is never changed by a restore (Trace: its own applyHost decides).
 *   store: a project store (default: the shared IndexedDB one). pollMs: change-check interval (default 1500ms).
 *   onStatusChange(status): optional — 'saving' | 'saved' | 'error', for a passive indicator.
 *   canvas: the host's Design canvas <svg>. Until the INITIAL restore has settled the buffer ignores the user's pointer / keyboard input on it (a late restore replaces the
 *     whole state, so an edit started before it lands would hit objects that are about to be thrown away) and carries data-doc-ready="0" on it; it sets data-doc-ready="1"
 *     when the restore is done (also when there was nothing to restore). `buffer.ready` is the same signal as a promise.
 *     It also carries the autosave state as data-save-state ('saving' | 'saved' | 'error' | 'idle', the onStatusChange values; TASK 602).
 *   doc / win: the page's document and window (injectable for tests): when the tab goes hidden or is closing, the buffer saves pending
 *     changes and flushes the store's throttled Drive writes (TASK 506), so a design on Drive is never left a few seconds behind.
 *
 * Returns { restore, ready, start, stop, flush, openDesign, newDesign, saveAs, saveFile, saveToFile, saveHome, openFile, followMoves, designId, designName,
 *   home, rename, isStored, needsSavePrompt, discardUnsaved, tabs, openTab, openFileTab, newTab, activate, closeTab, store }.
 *
 * TASK 759, A FILE HOME (document-home.js): a design opened from a file on this device (openFile / openFileTab) or saved to one (saveToFile, Save as > Local) is
 * NOT a stored design: like an unsaved Untitled it is unbound (designId() === null) and lives in the open-tabs buffer, but it carries its file ({ name,
 * handle }) and its baseline (emptySig) is the content as last read from / written to that file, so needsSavePrompt() answers 'unsaved' (the tab's dot)
 * exactly while it has changes not written to the file. saveHome() writes it there (the handle, else the picker again, else a download). The buffer keeps the
 * file NAME across a reload, never the handle (a page-memory object).
 */
export function createDocumentBuffer({ state, app, hostName, getHostData, hostRevision = null, session = null, attachments = null, onRestored, showDesign = null, store, pollMs = 1500, hostVersion = null, onStatusChange, canvas = null, doc = globalThis.document, win = globalThis.window } = {}) {
  // ---- the ACTIVE tab's live binding (an inactive tab keeps the same fields in its record) ----
  let lastSig = null;     // the document signature last written (or loaded): a different one = something to save
  let boundId = null;     // the stored design this buffer reads from / writes to; null = an unsaved Untitled (never written)
  let name = UNTITLED;    // the design's name as shown
  let emptySig = null;    // an unsaved Untitled: the FULL signature it started from (content = anything else); null for a stored design
  let foreign = {};       // TASK 684: the OTHER apps' sidecars of the shown document: kept in the shared buffer and in an Untitled's first named save, never autosaved (458)
  let otherSessions = {}; // TASK 684: the OTHER apps' sessions of the shown tab (hostSessions minus this app's): passed through the shared buffer untouched
  let hasOwnSidecar = false; // TASK 687: true once the shown document carried hosts[hostName] or the user changed something in this host
  let defaultHostSig = null; // TASK 687: getHostData() snapshot of an un-sidecar'd host right after onRestored; matching it writes no default sidecar
  let fileHome = null;    // TASK 759: { name, handle } of an unbound design whose home is a file on this device; null = no file home
  let saveOk = true;      // the last autosave of the bound design succeeded
  let held = null;        // TASK 812: the shown document's own sidecar, verbatim, when a NEWER version of this host made it (hostVersion): never written over
  let bufferOk = true;    // the last local working-buffer write succeeded (beforeunload arms on failure)
  let lastBufSig = null;  // the open-tabs buffer last persisted, as its KEY (TASK 1136: captureBufferSnapshot with the documents by key)
  let driveChanged = false; // TASK 766: another device changed the bound design on Drive (store conflict): its version waits for the user's choice (loadDriveVersion)
  const syncedAttach = new Map(); // TASK 1206: designId -> Map<name, rev> already written/loaded on the store (autosave never re-uploads unchanged attachments)
  const warnedUnsupportedAttach = new Set(); // TASK 1206: designIds already warned once that their store adapter has no attachments capability
  const attachSyncLocks = new Map(); // TASK 1206: per-design serialization for attachment syncs
  let intervalId = null;
  let offConflict = () => {};
  let offHistory = () => {};
  // ---- tabs: one record per open design, in strip order; `active` is the record whose design is in the state ----
  let tabSeq = 0;
  const pageTag = Math.random().toString(36).slice(2, 7); // TASK 684: keys are unique across pages (two pages share one buffer)
  const newKey = () => 't' + (++tabSeq) + '-' + pageTag;
  const newRecord = () => ({ key: newKey() });
  const base = new Map(); // TASK 684: key -> tabSig of each tab as this page last read / wrote it in the shared buffer (mergeTabBuffers)
  let active = newRecord();
  const tabList = [active];

  // THE gate on user input until the initial restore settles (see the `canvas` option). One capture listener per event type on the window.
  let isReady = false;
  let openGate = () => {};
  const ready = new Promise((res) => { openGate = res; });
  const GATED = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'wheel', 'keydown', 'keyup'];
  const queued = [];
  const hasTool = () => !!(state && state.currentTool && state.currentTool !== 'select');
  const eventInit = (e) => ({
    bubbles: e.bubbles, cancelable: e.cancelable, composed: e.composed,
    clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY,
    button: e.button, buttons: e.buttons, detail: e.detail,
    ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey,
    pointerId: e.pointerId, width: e.width, height: e.height, pressure: e.pressure,
    pointerType: e.pointerType, isPrimary: e.isPrimary,
  });
  const pushQueued = (type, e) => {
    const Ctor = (type.startsWith('pointer') && typeof PointerEvent === 'function')
      ? PointerEvent
      : (typeof MouseEvent === 'function' ? MouseEvent : null);
    if (Ctor) queued.push({ Ctor, type, target: e.target, init: eventInit(e) });
  };
  const moveGate = (e) => {
    if (isReady || !queued.length || !hasTool()) return;
    if (canvas && e.target && canvas.contains(e.target)) pushQueued('pointermove', e);
  };
  const gate = (e) => {
    if (isReady) return;
    const t = e.target;
    const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    const onCanvas = !!(canvas && t && canvas.contains(t));
    const blocked = e.type.startsWith('key') ? !typing : onCanvas;
    if (!blocked) return;
    // TASK 771: if the user already picked a drawing tool before the initial IDB restore settled,
    // keep their canvas presses/moves instead of silently dropping them, and deliver them once ready.
    if (onCanvas && e.type !== 'wheel' && hasTool()) {
      if (e.type === 'pointerdown') pushQueued('pointermove', e);
      pushQueued(e.type, e);
    }
    e.stopImmediatePropagation();
    e.preventDefault();
  };
  if (canvas) {
    canvas.dataset.docReady = '0';
    if (win) {
      for (const t of GATED) win.addEventListener(t, gate, true);
      win.addEventListener('pointermove', moveGate, true);
    }
  }
  function markReady() {
    isReady = true;
    if (canvas) {
      canvas.dataset.docReady = '1';
      if (win) {
        for (const t of GATED) win.removeEventListener(t, gate, true);
        win.removeEventListener('pointermove', moveGate, true);
      }
      const pending = queued.splice(0);
      if (pending.length && hasTool()) {
        for (const q of pending) {
          const target = (q.target && q.target.isConnected) ? q.target : canvas;
          try { target.dispatchEvent(new q.Ctor(q.type, q.init)); } catch (_) {}
        }
      }
    }
    queued.length = 0;
    openGate();
  }
  // TASK 602: the save state is also written on the canvas (data-save-state): a host without a status text (SketchStudio: its tab dot shows it) and the
  // live tests read it there
  const notify = (s) => { if (canvas) canvas.dataset.saveState = s; try { onStatusChange && onStatusChange(s); } catch (_) {} };
  /** TASK 812: the host's sidecar of `hosts` (a copy) when its version is above `hostVersion`, else null. */
  const newerSidecar = (hosts) => {
    const h = hostName && hostVersion != null && hosts && hosts[hostName];
    return h && Number(h.version) > hostVersion ? JSON.parse(JSON.stringify(h)) : null;
  };
  const NEWER_MESSAGE = "Made by a newer version of the app: reload to edit.";
  const restored = (out) => {
    held = newerSidecar(out.hosts); // before the host reads it and before anything of this document is written
    if (held) out = { ...out, newer: true };
    // BUG-305 (F-105): a shape of a stored design / a file that names a joint it does not have cannot be drawn: say so once, here, where every load ends
    if (out.damagedShapes > 0) showNotification(`${out.damagedShapes === 1 ? '1 shape' : `${out.damagedShapes} shapes`} in this design ${out.damagedShapes === 1 ? 'was' : 'were'} damaged and could not be loaded`, 'warning');
    // TASK 845: THE document read gives every text its letters (#core/document.js never stores them): at once when its font is loaded, else when it has
    // downloaded (the canvas draws them on its next frame). Before the host's onRestored, so a host reading the drawing finds them when it can.
    syncTextOutlines(state, { notify: showNotification }).then(null, (err) => showNotification(`A text's font could not be loaded: ${err.message}`, 'error'));
    try { if (showDesign && OPENING_REASONS.has(out.reason)) showDesign(); onRestored && onRestored(out); } catch (e) { console.error('onRestored failed', e); } // TASK 706: Design first (its canvas has its size for the fit)
    return out;
  };

  const hostDataSig = (data) => (data === undefined ? '' : JSON.stringify(data, blobByHash)); // TASK 1136: a large immutable value by its hash
  const docHasOwnHost = (hosts) => !!(hostName && hosts && Object.prototype.hasOwnProperty.call(hosts, hostName) && hosts[hostName] !== undefined);
  function resetHostBaseline(hadSidecar) {
    touch(); // TASK 1136: every load / bind / save as passes here: the document read next is a new one
    hasOwnSidecar = !!hadSidecar;
    defaultHostSig = (!hasOwnSidecar && hostName && typeof getHostData === 'function') ? hostDataSig(getHostData()) : null;
  }
  function ownHostEntry() {
    if (!hostName || typeof getHostData !== 'function') return {};
    if (held) return { [hostName]: held }; // TASK 812: a newer version's sidecar is carried on exactly as it came
    const data = getHostData();
    if (!hasOwnSidecar && defaultHostSig !== null && hostDataSig(data) === defaultHostSig) return {};
    hasOwnSidecar = true;
    return { [hostName]: data };
  }

  /** The document as THIS app writes it to the store: its own sidecar only (458: every other host's passes through in the store), omitted when unchanged from defaults (TASK 687).
   *  TASK 1120: with the design's unit (the one shown), so a change of it is a change of the design the autosave writes. */
  function currentDoc() {
    return serializeDocument(state, { hosts: ownHostEntry(), unit: docUnit() });
  }
  /** TASK 1120: THE read of a document into the state (every load of this buffer: a stored design, a file, a tab, a template, an Untitled), and the ONE
   *  place that decides the unit shown: the document's own (#core/document.js documentUnit), else (a new Untitled, a document saved before task 1120) the
   *  user's unit for new designs (this device's DOC_UNIT setting), written with it at its next save. */
  function readDocument(doc) {
    const result = deserializeDocument(doc, state);
    if (result.ok) showDesignUnit(result.unit || newDesignUnit());
    return result;
  }
  /** TASK 684: the WHOLE document, the other apps' sidecars included: what the shared buffer keeps (an Untitled lives only there) and what an
   *  Untitled's first named save stores, so no app's sidecar is lost on the way Studio -> Shaper -> Pen Plotter -> Trace. */
  function fullDoc() { const d = currentDoc(); d.hosts = { ...foreign, ...d.hosts }; return d; }

  // ---- TASK 1136: THE DOCUMENT VERSION ---------------------------------------------------------------------------------------------------------------------------
  // Reading the document (currentDoc and its JSON) costs as much as the document is big (a detailed STL relief: MBs). It was read at every tick (the poll), for
  // every snapshot of the open tabs and at every refresh of the tab strip (tabs -> needsSavePrompt): a third of a phone's time, on a document nobody touched.
  // Now the document is read only when something says it may have changed, and what was read (`read`, its signatures) is kept for that VERSION. What says so
  // (every way a document changes):
  //   - the sketch history (state.addHistoryListener): an undo step taken, Undo, Redo, a drag / dimension edit / draw ended or cancelled, Clear all, a document
  //     the host applied itself (Shaper's Fusion project);
  //   - the user's own input on the page (a press, a lift, a drag, a key, a typed value, a drop, a paste, a cut): what he changes starts with one;
  //   - the design's unit (the DOC_UNIT setting: the document carries it, TASK 1120);
  //   - the host's own change marks (hostRevision: its sidecar's stores, changed with or without input: a ShaperHub send's answer, a slice);
  //   - this buffer's own loads, binds and saves as (resetHostBaseline: they take their baselines from a new read).
  // A signal is FOLLOWED: the next tick reads the document again, and so does every tick after it while its read differs from the read before (an undo step is
  // taken BEFORE its edit; the solver moves the drawing for frames after an edit): the following stops when the document stopped moving. A save the user or
  // the page asks for (flush: before an export, a tab put aside, the page hidden or closed) reads the document anew whatever the version says. A read made in the
  // same task as a signal is never kept (the change it signals may still be under way: an undo step is taken before its edit, in the same handler): the version
  // moves on again when that task is over. The signals are listened to while the buffer runs (start .. stop); a buffer that does not run reads anew every time.
  let docVersion = 0;    // bumped by every signal above
  let follow = true;     // the next tick reads the document again: a signal came, or the last tick's read differed from the one before
  let changing = false;  // a signal came in the task running now: what is read is not kept until it ends
  let read = null;       // { at, sig, fullSig }: the document's signatures as last read, at the version key `at`
  let listening = false; // the signals are listened to (start .. stop)
  const endOfChange = () => { changing = false; docVersion++; };
  function touch() {
    docVersion++; follow = true;
    if (!changing) { changing = true; setTimeout(endOfChange, 0); }
  }
  /** The version key of the document now; null = not known: the buffer does not run, a signal's task is running, or the host cannot say (a sidecar and no
   *  hostRevision): every read is then a new one (as before task 1136). */
  const versionKey = () => {
    if (!listening || changing) return null;
    if (typeof hostRevision === 'function') return `${docVersion}|${hostRevision()}`;
    return hostName && typeof getHostData === 'function' ? null : String(docVersion);
  };
  /** Read the document NOW: its autosave signature (`sig`: this app's own sidecar, what poll writes) and its CONTENT signature (`fullSig`: the whole document,
   *  every app's sidecar; TASK 1120: without the unit when it has no drawing: changing the unit of an empty Untitled asks nothing when it closes, the unit still
   *  becomes the one new designs start in; with a drawing it is a change): an Untitled's or a file's baseline, the content test. Returns them with the doc read. */
  function readDoc() {
    const d = currentDoc();
    const full = { ...d, hosts: { ...foreign, ...d.hosts } };
    if (!hasGeometry(full)) delete full.unit;
    read = { at: versionKey(), sig: docChangeSig(d), fullSig: docChangeSig(full) };
    return { ...read, doc: d };
  }
  /** The document's signatures now: the last read when the version is the same, else a new read. */
  const sigs = () => { const v = versionKey(); return v !== null && read && read.at === v ? read : readDoc(); };
  /** The tick's FOLLOW-UP (first thing of every poll): a signal since the last tick, or a document still moving -> read it again. */
  function followUp() {
    if (!follow) return;
    follow = false;
    const before = read, now = readDoc();
    if (!before || before.sig !== now.sig || before.fullSig !== now.fullSig) follow = true;
  }
  const INPUT_EVENTS = ['pointerdown', 'pointerup', 'pointercancel', 'keydown', 'keyup', 'input', 'change', 'drop', 'paste', 'cut'];
  const onUnit = (setting) => { if (setting === 'DOC_UNIT') touch(); };
  const onDrag = (e) => { if (e.buttons) touch(); }; // a pointer moved with a button / finger down (a hover changes nothing)
  let offSignals = () => {};
  /** Listen to the signals (start); returns the function that stops it (stop). */
  function listenSignals() {
    const offs = [];
    if (state && typeof state.addHistoryListener === 'function') offs.push(state.addHistoryListener(touch));
    offs.push(SettingsManager.subscribe(onUnit));
    if (win) {
      for (const t of INPUT_EVENTS) win.addEventListener(t, touch, true);
      win.addEventListener('pointermove', onDrag, true);
      offs.push(() => { for (const t of INPUT_EVENTS) win.removeEventListener(t, touch, true); win.removeEventListener('pointermove', onDrag, true); });
    }
    listening = true; touch();
    return () => { listening = false; for (const off of offs) off(); };
  }
  /** A baseline (a load, a bind, a save): always a new read. */
  const sigNow = () => readDoc().sig;
  /** TASK 1120: THE content signature, a new read (a baseline). */
  const fullSigNow = () => readDoc().fullSig;
  const splitHosts = (hosts) => { const o = { ...(hosts || {}) }; if (hostName) delete o[hostName]; return o; };
  /** A tab's sessions with THIS app's slot set to `mine` (undefined = none). */
  const withOwn = (sessions, mine) => { const o = { ...(sessions || {}) }; if (mine === undefined) delete o[app]; else o[app] = mine; return o; };
  /** What of this app's session of a tab the working buffer may keep (session.stored; the in-memory capture can hold a DOM element or a photo). */
  const storedSession = (data) => (data === undefined || !session || typeof session.stored !== 'function' ? data : session.stored(data));
  /** TASK 759: what the open-tabs buffer keeps of a file home: its NAME only (the handle is a page-memory object; after a reload the home is "name only"). */
  const storedFile = (f) => (f && f.name ? { name: f.name } : null);
  /** The active design is an unsaved Untitled with content (TASK 1136: by the document as last read at its version). */
  const activeContent = () => !boundId && hasContent(sigs().fullSig, emptySig);

  /** Snapshot of the open tabs + active working state so page refresh / crash reopens what was open (the shared working buffer, NOT a saved
   *  file). null = only an empty Untitled is open (nothing to keep). */
  //   docs (TASK 1136): how a tab's document goes in: the documents themselves (the buffer's write), or their KEYS (SNAPSHOT_KEY_DOCS: is it the same as written?)
  function captureBufferSnapshot(docs = SNAPSHOT_DOCS) {
    if (tabList.length === 1 && !boundId && !fileHome && !activeContent()) return null; // BUG-306 (F-03 / F-32): a design opened from a FILE is kept like an edited one (it is not an empty Untitled)
    return {
      v: 2,
      activeKey: active.key,
      currentId: boundId || null,
      tabs: tabList.map((t) => (t === active
        ? { key: t.key, designId: boundId || null, name, content: activeContent(), saveOk, doc: docs.active(), view: state.view ? { ...state.view } : null, hostSessions: withOwn(otherSessions, session ? storedSession(session.capture()) : undefined), file: storedFile(fileHome) }
        : { key: t.key, designId: t.designId || null, name: t.name, content: !!t.content, saveOk: t.saveOk !== false, doc: docs.other(t), view: t.view ? { ...t.view } : null, hostSessions: withOwn(t.hostSessions, storedSession((t.hostSessions || {})[app])), file: storedFile(t.file) })),
    };
  }
  const SNAPSHOT_DOCS = { active: () => fullDoc(), other: (t) => t.doc };
  // TASK 1136: the snapshot's documents by KEY, so an unchanged buffer is told without reading or writing a document: the active one by its content signature
  // and unit as last read (a number per distinct pair), an aside tab's by its document OBJECT (a record's document is replaced, never changed, while it is aside)
  let activeKeyOf = { fullSig: null, unit: null, n: 0 };
  let docKeySeq = 0;
  const docKeys = new WeakMap();
  const SNAPSHOT_KEY_DOCS = {
    active: () => {
      const fullSig = sigs().fullSig, unit = docUnit();
      if (fullSig !== activeKeyOf.fullSig || unit !== activeKeyOf.unit) activeKeyOf = { fullSig, unit, n: ++docKeySeq };
      return activeKeyOf.n;
    },
    other: (t) => {
      if (!t.doc || typeof t.doc !== 'object') return t.doc;
      if (!docKeys.has(t.doc)) docKeys.set(t.doc, ++docKeySeq);
      return docKeys.get(t.doc);
    },
  };
  /** Write the snapshot into the SHARED buffer, merged with what other pages wrote there (mergeTabBuffers). Resolves false when it could not be written. */
  async function saveWorkingBuffer() {
    if (!store.updateBuffer) return true;
    let s, payload;
    try { s = JSON.stringify(captureBufferSnapshot(SNAPSHOT_KEY_DOCS)); } catch (e) { console.error('open-tabs snapshot failed', e); return true; } // a transient bad state: the next tick tries again
    if (s === lastBufSig && bufferOk) return true;
    try { payload = captureBufferSnapshot(); } catch (e) { console.error('open-tabs snapshot failed', e); return true; }
    let wrote = null;
    try {
      await store.updateBuffer((stored) => { const m = mergeTabBuffers(stored, payload, base, app); wrote = m.wrote; return m.buffer; });
      for (const [k, sig] of wrote) base.set(k, sig);
      lastBufSig = s;
      bufferOk = true;
      return true;
    } catch (e) {
      console.error('the open-tabs working buffer could not be written', e);
      bufferOk = false;
      return false;
    }
  }

  // ---- TASK 1206: design attachments dirty-tracking & sync (only writes when an attachment's rev actually changed) ----
  const currentAttachList = () => (attachments && typeof attachments.list === 'function' ? (attachments.list() || []) : []);
  function seedSyncedAttachments(id) {
    if (!attachments || !id) return;
    const map = new Map();
    for (const item of currentAttachList()) map.set(item.name, item.rev);
    syncedAttach.set(id, map);
  }
  function hasDirtyAttachments(id) {
    if (!attachments || !id) return false;
    const cur = currentAttachList();
    if (!store || typeof store.supportsAttachments !== 'function' || !store.supportsAttachments(id)) {
      return cur.length > 0 && !warnedUnsupportedAttach.has(id);
    }
    const prev = syncedAttach.get(id);
    if (!prev) return cur.length > 0;
    if (cur.length !== prev.size) return true;
    for (const item of cur) if (prev.get(item.name) !== item.rev) return true;
    return false;
  }
  function syncAttachments(id) {
    if (!attachments || !id) return Promise.resolve();
    const run = (attachSyncLocks.get(id) || Promise.resolve()).then(async () => {
      const cur = currentAttachList();
      if (!store || typeof store.supportsAttachments !== 'function' || !store.supportsAttachments(id)) {
        if (cur.length > 0 && !warnedUnsupportedAttach.has(id)) {
          warnedUnsupportedAttach.add(id);
          if (typeof attachments.onUnsupported === 'function') attachments.onUnsupported();
        }
        return;
      }
      let prev = syncedAttach.get(id);
      if (!prev) { prev = new Map(); syncedAttach.set(id, prev); }
      const namesNow = new Set(cur.map((x) => x.name));
      for (const item of cur) {
        if (prev.get(item.name) === item.rev) continue;
        const blob = await item.getBlob();
        if (!blob) continue;
        await store.putAttachment(id, item.name, blob);
        prev.set(item.name, item.rev);
      }
      for (const oldName of [...prev.keys()]) {
        if (namesNow.has(oldName)) continue;
        if (typeof store.deleteAttachment === 'function') await store.deleteAttachment(id, oldName);
        prev.delete(oldName);
      }
    });
    const tail = run.then(() => {}, () => {});
    attachSyncLocks.set(id, tail);
    tail.then(() => { if (attachSyncLocks.get(id) === tail) attachSyncLocks.delete(id); });
    return run;
  }

  async function poll() {
    try { followUp(); } catch (e) { follow = true; console.error('the document could not be read', e); } // a transient bad state: the next tick reads it again
    const bufPromise = saveWorkingBuffer();
    if (held) { await bufPromise; return; } // TASK 812: a document of a newer version is never written over (the working buffer above keeps its sidecar verbatim)
    if (!boundId) { await bufPromise; return; } // THE SAVE RULE: an unsaved Untitled lives only in the working buffer above
    const target = boundId; // the design this signature belongs to (the buffer may be rebound while the write is in flight)
    let doc = null, sig = lastSig, docDirty = false;
    try {
      const r = sigs(); // TASK 1136: the document as last read at its version
      if (r.sig !== lastSig) {
        ({ doc, sig } = r.doc ? r : readDoc()); // what is written: the document read now
        docDirty = sig !== lastSig;
      }
    } catch (_) { await bufPromise; return; } // a transient bad state -- skip this tick
    const attachDirty = hasDirtyAttachments(target);
    if (!docDirty && !attachDirty) { await bufPromise; return; }
    notify('saving');
    let ok = true, r = null, writeTarget = target;
    if (docDirty) {
      try { r = await store.save(doc, { app, id: target }); writeTarget = r.id; } catch (_) { ok = false; }
    }
    if (ok && attachDirty) {
      try { await syncAttachments(writeTarget); } catch (_) { ok = false; }
    }
    await bufPromise;
    if (boundId !== target) { // rebound (open / new / tab switch) while this write was in flight: the result belongs to the design we left
      const left = ok && r && r.id !== target ? tabList.find((x) => x !== active && x.designId === target) : null;
      if (left) { left.designId = r.id; await saveWorkingBuffer(); } // that design was re-created under a new id: its tab follows
      return;
    }
    if (ok && r && r.id !== boundId) { boundId = r.id; await saveWorkingBuffer(); }
    else if (ok && r) boundId = r.id;
    saveOk = ok;
    if (docDirty && sig !== lastSig) lastSig = sig;
    notify(ok ? 'saved' : 'error');
  }

  // ---- the binding: a stored design, or an unsaved Untitled ----------------------------------------------------------------------
  function bindStored(design) { driveChanged = false; boundId = design.id; name = design.name; emptySig = null; saveOk = true; fileHome = null; resetHostBaseline(docHasOwnHost(design.document && design.document.hosts)); lastSig = sigNow(); }
  function bindUntitled() { driveChanged = false; boundId = null; name = UNTITLED; saveOk = true; fileHome = null; foreign = {}; otherSessions = {}; resetHostBaseline(false); lastSig = sigNow(); emptySig = fullSigNow(); }

  /** Replace the app state with a stored design and tell the host. */
  function load(design, reason, sameTab = null) {
    const result = readDocument(design.document);
    if (!result.ok) return { restored: false, hosts: {}, name: design.name, reason: result.reason }; // e.g. a newer-version document
    foreign = splitHosts(result.hosts);
    if (reason !== 'conflict') otherSessions = {}; // a Drive conflict reloads the SAME tab: the other apps' sessions stay with it
    bindStored(design);
    if (reason === 'conflict') state.clearHistory(); // TASK 1166: a Drive version loaded over the tab starts a FRESH undo history: Undo can never step back into the replaced state and autosave it over the newer version (TASK 1171: the state's declared clear: its listeners hear it, no old redo slot stays)
    if (sameTab && sameTab.view && state.view) Object.assign(state.view, sameTab.view); // TASK 766: the same tab keeps its view (SAME_TAB_REASONS)
    const out = restored({ restored: true, hosts: result.hosts, name: design.name, reason, removedVcarves: result.removedVcarves, damagedShapes: result.damagedShapes });
    if (sameTab && session) session.restore(sameTab.session, { designId: design.id, hosts: result.hosts || {}, reason }); // and its stage selection / view (as a tab switch brings them back)
    seedSyncedAttachments(design.id);
    resetHostBaseline(docHasOwnHost(result.hosts));
    lastSig = sigNow(); // TASK 684: the baseline is taken AFTER the host applied its sidecar (or its defaults when the design has none): showing a design never writes it
    return out;
  }
  /** Replace the app state with an empty, UNSAVED Untitled (the same empty document a stored New design had) and tell the host. */
  function loadUntitled(reason, template = null) {
    const result = readDocument(emptyDocument());
    bindUntitled();
    let out = restored({ restored: true, hosts: result.hosts, name: UNTITLED, reason });
    resetHostBaseline(false);
    lastSig = sigNow(); emptySig = fullSigNow(); // the empty baseline is taken AFTER the host reset its own data
    if (template) {
      // TASK 651: a design started from a TEMPLATE ({ name, document }) is the same unsaved Untitled, shown under the template's name and holding its
      // drawing as its STARTING document (not an edit: the undo history stays empty). emptySig stays the EMPTY baseline, so it has content: closing it asks
      // Save... / Don't save, and a named save stores it.
      const r = readDocument(template.document);
      if (!r.ok) throw new Error(`This template could not be opened: ${r.reason}`);
      name = template.name;
      foreign = splitHosts(r.hosts);
      out = restored({ restored: true, hosts: r.hosts, name, reason, removedVcarves: r.removedVcarves });
      resetHostBaseline(docHasOwnHost(r.hosts));
      lastSig = sigNow();
    }
    return out;
  }

  /** The content test of an unsaved Untitled: anything other than the document it started as. */
  const hasContent = (sig, empty) => empty != null && sig !== empty;
  /** The decision a close / leave prompt asks for the ACTIVE design (or a tab record): 'unsaved' = an Untitled with content (Save… / Don't
   *  save / Cancel); 'save-failed' = a stored design whose last save failed; null = close without asking (autosaved). */
  function promptFor(designId, content, ok) {
    if (!designId) return content ? 'unsaved' : null;
    const s = store.status ? store.status(designId) : null;
    return (!ok || (s && s.state === 'failed')) ? 'save-failed' : null;
  }
  function needsSavePrompt() {
    let content = false;
    if (!boundId) { try { content = activeContent(); } catch (e) { console.error('the content test failed', e); content = true; } } // unreadable = assume content: never close it silently
    return promptFor(boundId, content, saveOk);
  }
  const notSavedYet = () => new Error('This design is not saved yet. Save it with a name first (Save as…), or undo / clear it.');
  const refuseIfUnsaved = () => { if (needsSavePrompt() === 'unsaved') throw notSavedYet(); };

  /** A tab of the SHARED buffer as a record of this page (TASK 684). Its baselines (lastSig, and an Untitled's emptySig) are left undefined: they
   *  are taken when the tab is shown, by THIS app (bringIn); an Untitled the buffer says has content gets HAS_CONTENT instead (it asks when closed). */
  // (a TASK 624 per-app buffer was converted to this form by the store's first read: project-store.js mergeLegacyBuffers)
  function recordFromBuffer(t, key, { designId = null, name: n = t.name, doc = t.doc } = {}) {
    const content = !designId && !!t.content;
    const file = !designId && t.file && t.file.name ? { name: String(t.file.name), handle: null } : null; // TASK 759: a file home comes back by its name only
    return { key, designId, name: n || UNTITLED, content, emptySig: designId ? null : (content ? HAS_CONTENT : undefined), saveOk: true, lastSig: undefined, doc, view: t.view || null, hostSessions: t.hostSessions || {}, file };
  }

  /** The initial restore (TASK 684): the tabs of the SHARED buffer (whichever app wrote them; a stored design from the store, an Untitled from the buffer),
   *  plus the current design when the buffer does not hold it (another page set it), which then shows; nothing = an unsaved Untitled. */
  async function restore() {
    try {
      let design = null;
      try { design = await store.loadCurrent({ app }); } catch (e) { console.error('the current design could not be read', e); design = null; } // best-effort: boot with an empty sketch
      let bufSnap = null;
      try { bufSnap = store.readBuffer ? await store.readBuffer({ app }) : null; } catch (e) { console.error('the open-tabs working buffer could not be read', e); bufSnap = null; }
      let curId = design ? design.id : null;
      if (!curId && store.currentId) { try { curId = await store.currentId(); } catch (_) { curId = null; } }
      const restoredTabs = [];
      const ids = new Set();
      for (const t of (bufSnap && Array.isArray(bufSnap.tabs) ? bufSnap.tabs : [])) {
        if (!t) continue;
        const key = t.key ? String(t.key) : newKey();
        base.set(key, tabSig(t)); // held by this page from now on: a tab dropped below is dropped from the buffer too (mergeTabBuffers)
        if (!t.designId) {
          if (!validateDocument(t.doc).ok) continue;
          restoredTabs.push(recordFromBuffer(t, key));
          continue;
        }
        const sid = store.resolveId ? store.resolveId(t.designId) : t.designId;
        let d = (design && (design.id === sid || design.id === t.designId)) ? design : null;
        let unreadable = false;
        if (!d) { // TASK 1171: the tab is built from this read, so it shows that version: adopted (the store's adopt rule) only when its document can be shown
          try { d = await store.get(sid, { show: (rec) => validateDocument(rec.document).ok }); } catch (_) { unreadable = true; }
        }
        if (!d && !unreadable) continue; // deleted on Drive out-of-band (with no local shadow): do not resurrect
        const id = d ? d.id : sid;
        if (ids.has(id)) continue; // a stored design is open once
        const doc = d ? d.document : t.doc;
        if (!validateDocument(doc).ok) continue;
        ids.add(id);
        restoredTabs.push(recordFromBuffer(t, key, { designId: id, name: d ? d.name : t.name, doc }));
      }
      let target = restoredTabs.find((x) => x.key === (bufSnap && bufSnap.activeKey)) || restoredTabs[0] || null;
      if (design && !ids.has(design.id) && validateDocument(design.document).ok) { // current, but not among the buffer's tabs: it opens as a tab of its own and shows
        target = recordFromBuffer({ hostSessions: {} }, newKey(), { designId: design.id, name: design.name, doc: design.document });
        restoredTabs.push(target);
      }
      if (!target) { bindUntitled(); return { restored: false, hosts: {} }; } // nothing open, nothing current: the page shows an unsaved Untitled
      tabList.length = 0;
      tabList.push(...restoredTabs);
      const out = bringIn(target, 'restore');
      if (boundId !== curId && store.setCurrent) { try { await store.setCurrent(boundId); } catch (e) { console.error('the current design pointer could not be set', e); } }
      return out;
    } finally {
      markReady(); // input opens once the stored design (if any) has replaced the state AND the host's onRestored has run
    }
  }

  // The tab going hidden or closing: save what changed since the last tick and write it through to Drive now (a hidden tab may be frozen).
  // Drive changed this design elsewhere and our edit was kept as a conflicted copy (the store never writes over the other device's version). TASK 766: the
  // running design is NOT replaced under the user's hands (his edits, the cut plan, the view and the selection stay; the next autosaves go on into the
  // conflicted copy by the store's version rule): the status line offers Drive's version, loaded only when he chooses it (loadDriveVersion).
  const onConflict = (id) => { if (id === boundId) { driveChanged = true; notify(saveOk ? 'saved' : 'error'); } };
  /** TASK 766: load the Drive version of the shown design over it, on the user's choice after another device changed it: what is waiting to be written goes
   *  first (into the conflicted copy, by the store's version rule), then Drive's version replaces the state in the SAME tab: its view and stage selection
   *  stay (reason 'conflict', SAME_TAB_REASONS). Resolves the restore result, or null when there is nothing to load. */
  async function loadDriveVersion() {
    if (!boundId || !driveChanged) return null;
    const id = boundId;
    await flush();
    if (boundId !== id) return null; // the tab changed while the write ran
    const out = await showDriveVersion(id, lastSig);
    return out || null; // TASK 1171: an edit made while Drive was read stays (Drive's version stays offered: driveChanged), never dropped
  }
  /** TASK 1171: THE load of the stored version of the shown design `id` into its tab, in the step the store read it (its `show`): the tab is replaced and the
   *  version adopted only when nothing changed in the tab since `since` (the baseline before the read): an edit made meanwhile, saved or not, keeps the tab as
   *  it is and Drive's version is NOT adopted, so that edit meets the store's version rule at its write (the question, or the kept copy once answered).
   *  Resolves the restore result when it was loaded, false when the tab kept an edit (or a local copy still waited for Drive), null when it is gone. */
  async function showDriveVersion(id, since) {
    let out = null;
    const take = (rec) => {
      if (boundId !== id || lastSig !== since || sigs().sig !== lastSig) return false; // an edit landed since the read began (saved: lastSig moved; not yet: the document differs)
      out = load(rec, 'conflict', { view: state.view ? { ...state.view } : null, session: session ? session.capture() : undefined });
      return out.restored;
    };
    const d = await store.get(id, { show: take });
    if (out && out.restored) { await saveWorkingBuffer(); return out; }
    return d && boundId === id ? false : null;
  }
  /** TASK 1166: get the latest Drive version of the shown design. The pending edit is written first, so it meets the store's version rule: Drive newer + an
   *  unsaved edit = the store opens its question (resolves 'asked'). Else Drive's version is read once: the same one = 'same' (nothing changes, nothing is
   *  written); a newer one with no unsaved edit replaces the state in the SAME tab (view and stage selection kept, as loadDriveVersion) = 'updated'.
   *  'none' = the shown design is not on Drive; 'missing' = it is no longer there; 'busy' = the user changed something meanwhile (nothing replaced, nothing adopted: TASK 1171, its next write asks). */
  async function refreshFromDrive() {
    if (!boundId || !store.isRemote || !store.isRemote(boundId)) return 'none';
    const id = boundId;
    await flush();
    if (boundId !== id) return 'none';
    const since = lastSig; // TASK 1171: an edit from here on (during the check's read or the load's) keeps the tab and adopts nothing
    const r = await store.checkDrive(id);
    if (r !== 'newer') return r;
    const out = await showDriveVersion(id, since);
    if (out === null) return 'none';
    return out ? 'updated' : 'busy'; // busy: the edit is never replaced; its next write meets the version rule (the question)
  }
  // TASK 587 / 624: a hidden / closing page saves the working buffer + active design AND writes pending Drive writes through.
  const flushAll = async () => { touch(); await poll(); await store.flushDrive(); if (store.releaseControl) await store.releaseControl(); await saveWorkingBuffer(); }; // TASK 1166: going to the background lets go of the editor marks // TASK 1136: a new read
  // TASK 1166: back on the page = ONE check of the shown Drive design (no timer): a newer version with no unsaved edit loads in place with a one-line note, with an unsaved edit the question opens
  const onVisibility = () => {
    if (doc.visibilityState === 'hidden') { flushAll(); return; }
    refreshFromDrive().then((r) => { if (r === 'updated' && boundId) store.setNotice(boundId, 'Updated to the version saved on another device.', 'info'); },
      (e) => console.error('the Drive version could not be checked', e));
  };
  const onPageHide = () => { flushAll(); };
  const onFreeze = () => { flushAll(); }; // TASK 1166: the page is being frozen (Page Lifecycle): the last edits go to Drive at once, best effort
  // THE leave-page warning (TASK 624): since the local working buffer survives refresh, arm beforeunload ONLY when leaving would lose unpersisted work
  // (a buffer write failed, or any open tab has failed / unflushed Drive writes). The close-tab prompt for Untitled content stays in needsSavePrompt().
  const shouldWarnLeave = () => !bufferOk || tabs().some((t) => t.needsSavePrompt === 'save-failed' || (t.designId && store.hasPendingDrive && store.hasPendingDrive(t.designId)));
  const onBeforeUnload = (e) => { if (!shouldWarnLeave()) return; e.preventDefault(); e.returnValue = ''; };
  function start() {
    if (intervalId != null) return;
    intervalId = setInterval(poll, pollMs);
    offSignals = listenSignals(); // TASK 1136: THE DOCUMENT VERSION's signals
    offConflict = store.subscribeConflict(onConflict);
    offHistory = typeof state.addHistoryListener === 'function' ? state.addHistoryListener(() => { saveWorkingBuffer(); }) : () => {};
    if (doc) { doc.addEventListener('visibilitychange', onVisibility); doc.addEventListener('freeze', onFreeze); }
    if (win) { win.addEventListener('pagehide', onPageHide); win.addEventListener('beforeunload', onBeforeUnload); }
  }
  function stop() {
    if (intervalId == null) return;
    clearInterval(intervalId); intervalId = null;
    offSignals(); offSignals = () => {};
    offConflict();
    offHistory();
    if (doc) { doc.removeEventListener('visibilitychange', onVisibility); doc.removeEventListener('freeze', onFreeze); }
    if (win) { win.removeEventListener('pagehide', onPageHide); win.removeEventListener('beforeunload', onBeforeUnload); }
  }
  /** Save pending changes NOW (before an action that copies / exports the stored design, and when the tab hides), written through to Drive. */
  async function flush() { touch(); await poll(); await store.flushDrive(boundId || undefined); } // TASK 1136: a new read

  // ---- explicit design actions (they throw readable errors: the user asked for them) -------------------------------
  // They act on the ACTIVE tab. One that would replace an unsaved Untitled WITH content refuses: nothing is ever thrown away silently.
  // The UI never meets that refusal: it asks Save… / Don't save / Cancel first (project-actions.js settleUnsaved) and then either saves
  // (saveAs) or discards (discardUnsaved) before calling these. An empty Untitled is simply replaced.
  async function openDesign(id) {
    refuseIfUnsaved();
    await flush();
    const design = await store.open(id);
    const out = load(design, 'open');
    if (attachments && session) {
      session.restore(undefined, { designId: design.id, hosts: (design.document && design.document.hosts) || {}, reason: 'open' });
      seedSyncedAttachments(design.id);
      resetHostBaseline(hasOwnSidecar);
      lastSig = sigNow();
    }
    await saveWorkingBuffer();
    return out;
  }
  /** New design: an empty, UNSAVED Untitled (stored at its first named save). No design is current while it shows. */
  async function newDesign(template = null) {
    refuseIfUnsaved();
    await flush();
    await store.setCurrent(null);
    const out = loadUntitled('new', template);
    if (attachments && session) {
      session.restore(undefined, { designId: null, hosts: {}, reason: 'new' });
      resetHostBaseline(hasOwnSidecar);
      lastSig = sigNow();
      if (!template) emptySig = fullSigNow();
    }
    await saveWorkingBuffer();
    return out;
  }
  /** Save as: on an unsaved Untitled, the FIRST NAMED SAVE (it is stored under `newName`, and autosaves from then on); on a stored design,
   *  a copy under `newName` that becomes the bound one (`projectId` picks which app folder on Drive; `overwriteId` overwrites an existing design in place). */
  async function saveAs(newName, { projectId = undefined, overwriteId = undefined } = {}) {
    if (held && overwriteId) throw new Error(NEWER_MESSAGE); // TASK 812: never over another design
    if (overwriteId) {
      if (boundId && boundId !== overwriteId) await flush();
      const doc = fullDoc();
      const sig = docChangeSig(doc);
      const d = await store.overwrite(overwriteId, newName, { app, projectId, document: doc });
      syncedAttach.delete(d.id);
      await syncAttachments(d.id);
      const dupIdx = tabList.findIndex((x) => x !== active && x.designId === d.id);
      if (dupIdx >= 0) tabList.splice(dupIdx, 1);
      boundId = d.id; name = d.name; emptySig = null; saveOk = true; fileHome = null; resetHostBaseline(docHasOwnHost(doc.hosts)); lastSig = sig;
      notify('saved');
      await saveWorkingBuffer();
      track('drive:save');
      return d;
    }
    if (!boundId) {
      const doc = fullDoc();
      const sig = docChangeSig(doc);
      const d = await store.newDesign(newName, { app, document: doc, projectId }); // stored, named, current in one write; every app's sidecar goes with it (TASK 684)
      await syncAttachments(d.id);
      boundId = d.id; name = d.name; emptySig = null; saveOk = true; fileHome = null; resetHostBaseline(docHasOwnHost(doc.hosts)); lastSig = sig;
      notify('saved');
      await saveWorkingBuffer();
      track('drive:save'); // TASK 738
      return d;
    }
    await flush();
    const prevId = boundId;
    const p = await store.saveAs(newName, { app, fromId: boundId, projectId });
    if (syncedAttach.has(prevId)) syncedAttach.set(p.id, new Map(syncedAttach.get(prevId)));
    boundId = p.id; name = p.name; lastSig = sigNow();
    await saveWorkingBuffer();
    track('drive:save'); // TASK 738
    return p;
  }
  /** Save a design to a file: `designId` (a design picked in the project manager), else the shown one: the bound design, or the unsaved
   *  Untitled's in-memory document (a file is not the project store: the save rule does not apply). */
  async function saveFile(seam = browserFileSeam, designId) {
    if (designId || boundId) { await flush(); return store.exportFile(designId || boundId, seam); }
    return seam.save(serializeProjectFile({ app, name, document: fullDoc() }), projectFileName(name));
  }
  /** "Don't save": the unsaved Untitled is thrown away (an empty Untitled takes its place), so the action the user asked for can go on.
   *  A stored design is never discarded (it is autosaved). */
  function discardUnsaved() { if (!boundId) { loadUntitled('new'); saveWorkingBuffer(); } }
  // ---- TASK 759: a design whose home is a FILE on this device (no account, no store) ------------------------------------------------
  /** The text of the design file as it is written now: the SAME bytes a Drive save of this design writes (#ui/cloud/drive-adapter.js stores
   *  serializeProjectFile of the design), every app's sidecar included. */
  const fileText = (n) => serializeProjectFile({ app, name: n, document: fullDoc() });
  /** Read a design file through `seam` (the picker / an <input type=file> / a dropped file): { file, name, document }, null = cancelled. A bad or newer
   *  file throws ProjectFileError (a readable message); nothing changed then. The seam is called before any await (the browser's picker needs the click). */
  async function readFile(seam) {
    const f = await seam.open();
    if (!f) return null;
    const parsed = parseProjectFile(f.text);
    return { file: { name: f.name, handle: f.handle || null }, name: designNameOfFile(f.name), document: parsed.document };
  }
  /** Replace the app state with a design read from a file: unbound, its file is its home, and its baseline is the file's content (no dot). */
  function loadFile(p) {
    const result = readDocument(p.document);
    if (!result.ok) throw new Error(`This file could not be opened: ${result.reason}`);
    boundId = null; name = p.name; saveOk = true; fileHome = p.file;
    foreign = splitHosts(result.hosts); otherSessions = {};
    const out = restored({ restored: true, hosts: result.hosts, name, reason: 'file', removedVcarves: result.removedVcarves, damagedShapes: result.damagedShapes });
    resetHostBaseline(docHasOwnHost(result.hosts));
    lastSig = sigNow(); emptySig = fullSigNow(); // taken AFTER the host applied the file's sidecar: showing the file is not a change
    return out;
  }
  /** Open from file (no tabs): the file's design replaces the shown one (an unsaved one refuses, as Open does). Nothing is stored in the project store. */
  async function openFile(seam = browserFileSeam) {
    refuseIfUnsaved();
    const p = await readFile(seam);
    if (!p) return null;
    await flush();
    await store.setCurrent(null);
    const out = loadFile(p);
    await saveWorkingBuffer();
    track('local:open'); // TASK 759
    return out;
  }
  /** Save as > Local: write the shown design to a NEW file the user names (`newName`; the picker or a download). The file becomes the design's home: a design
   *  that was on Drive keeps its last saved state there and this tab now edits the file. Resolves { name, handle, downloaded } or null (cancelled). */
  async function saveToFile(newName, seam = browserFileSeam) {
    const n = String(newName == null ? '' : newName).trim();
    if (!n) throw new Error('A design needs a name.');
    if (held) throw new Error(NEWER_MESSAGE); // TASK 812: the picker may name the very file it came from
    const r = await seam.save(fileText(n), projectFileName(n));
    if (!r) return null;
    if (boundId) await flush(); // the stored design keeps everything up to now
    boundId = null; saveOk = true;
    fileHome = { name: r.name, handle: r.handle || null };
    name = designNameOfFile(r.name);
    emptySig = fullSigNow(); lastSig = sigNow();
    await store.setCurrent(null);
    notify('idle');
    await saveWorkingBuffer();
    track('local:save'); // TASK 759
    return { name: r.name, handle: fileHome.handle, downloaded: !r.handle };
  }
  /** Save to the file home (Save, Ctrl+S): back into the same file through its handle; a handle the browser refuses or none (a reload, a browser without the
   *  picker) -> the picker again where there is one, else a download under the same name. Resolves { route: 'write-back' | 'repick' | 'download', name } or
   *  null (the picker was cancelled: nothing changed). */
  async function saveHome(seam = browserFileSeam) {
    if (!fileHome) throw new Error('This design has no file on this device to save to.');
    if (held) throw new Error(NEWER_MESSAGE); // TASK 812
    const sig = fullSigNow();
    const text = fileText(name);
    let r = null, route = 'write-back';
    if (fileHome.handle) r = await seam.write(fileHome.handle, text);
    if (!r) { r = await seam.save(text, fileHome.name || projectFileName(name)); route = r && r.handle ? 'repick' : 'download'; }
    if (!r) return null;
    fileHome = { name: r.name, handle: r.handle || null };
    emptySig = sig; // clean as of the bytes written (an edit made while the write ran keeps the dot)
    await saveWorkingBuffer();
    track('local:save'); // TASK 759
    return { route, name: r.name };
  }
  /** Rename an UNBOUND design (an Untitled or a file home) in this page: the name its next save uses. A stored design is renamed in the store instead. */
  async function rename(newName) {
    const n = String(newName == null ? '' : newName).trim();
    if (!n) throw new Error('A design needs a name.');
    if (boundId) throw new Error('A saved design is renamed in its project.');
    name = n;
    await saveWorkingBuffer();
    return n;
  }

  /** After store.cloud.moveProjectToDrive: the designs bound here (the active one and the other tabs) may have a new id
   *  (`designIds` = { old: new }). */
  function followMoves(designIds) {
    if (!designIds) return;
    for (const [oldId, newId] of Object.entries(designIds)) {
      if (syncedAttach.has(oldId)) { syncedAttach.set(newId, syncedAttach.get(oldId)); syncedAttach.delete(oldId); }
    }
    if (boundId && designIds[boundId]) boundId = designIds[boundId];
    for (const t of tabList) if (t !== active && t.designId && designIds[t.designId]) t.designId = designIds[t.designId];
    saveWorkingBuffer();
  }

  // ---- TABS -------------------------------------------------------------------------------------------------------------------
  /** End what is in progress before the state is swapped: a half-drawn element is cancelled (as on a tool pick), an open undo group
   *  (a drag, a dimension edit) is committed, so the history arrays that leave with the tab are whole. */
  function endInteraction() {
    if (typeof state.closeDrawStep === 'function') state.closeDrawStep();
    if (typeof state.isUndoGroupOpen === 'function') while (state.isUndoGroupOpen()) state.endUndoGroup();
  }
  /** Put the active design aside into its record (after saving it). */
  async function putAside() {
    endInteraction();
    touch(); // TASK 1136: a new read
    await poll();
    Object.assign(active, {
      designId: boundId, name, emptySig, saveOk, lastSig, hasOwnSidecar, file: fileHome,
      content: activeContent(),
      doc: fullDoc(),
      history: state.history, redoStack: state.redoStack,
      view: state.view ? { ...state.view } : null,
      hostSessions: withOwn(otherSessions, session ? session.capture() : undefined),
    });
    if (Array.isArray(state.history)) { state.history = []; state.redoStack = []; }
  }
  /** Make record `rec` the active one, loading its document, history, view and THIS app's session of it into the state (`reason` 'switch', or
   *  'restore' for the initial restore: a tab without a session of this app then leaves the fresh page's session as it is). */
  function bringIn(rec, reason = 'switch') {
    active = rec; driveChanged = false;
    const result = readDocument(rec.doc);
    foreign = splitHosts(result.hosts);
    const sessions = rec.hostSessions || {};
    otherSessions = withOwn(sessions, undefined);
    boundId = rec.designId || null; name = rec.name; emptySig = boundId ? null : rec.emptySig; saveOk = rec.saveOk !== false; lastSig = rec.lastSig;
    fileHome = boundId ? null : (rec.file || null);
    const knownOwn = rec.hasOwnSidecar;
    if (Array.isArray(rec.history)) { state.history = rec.history; state.redoStack = rec.redoStack; }
    if (rec.view && state.view) Object.assign(state.view, rec.view);
    for (const k of TAB_BUFFER_FIELDS) delete rec[k];
    const out = restored({ restored: true, hosts: result.hosts || {}, name, reason, removedVcarves: result.removedVcarves });
    if (session && (reason !== 'restore' || sessions[app] !== undefined || (attachments && boundId))) {
      session.restore(sessions[app], { designId: boundId, hosts: result.hosts || {}, reason });
    }
    if (boundId && (reason !== 'switch' || !syncedAttach.has(boundId))) seedSyncedAttachments(boundId);
    resetHostBaseline(knownOwn !== undefined ? knownOwn : docHasOwnHost(result.hosts));
    // a tab from the shared buffer (another app, an earlier page): its baselines are THIS app's signatures, taken now that it shows (TASK 684). An empty
    // Untitled's baseline is the document as shown, so it has no dot; the autosave baseline is the shown design, so showing it never writes it.
    if (lastSig === undefined) lastSig = sigNow();
    if (!boundId && emptySig === undefined) emptySig = fullSigNow();
    if (typeof state._notifyHistory === 'function') state._notifyHistory();
    notify(boundId ? (saveOk ? 'saved' : 'error') : 'idle'); // the host's status text follows the tab now shown (an unsaved Untitled writes nothing: empty)
    return out;
  }
  /** A fresh tab record becomes active with an empty unsaved Untitled (its history starts empty). */
  function bringInUntitled(template = null) {
    active = newRecord();
    if (Array.isArray(state.history)) { state.history = []; state.redoStack = []; }
    const out = loadUntitled('new', template);
    if (session) {
      session.restore(undefined, { designId: null, hosts: {}, reason: 'new' });
      resetHostBaseline(hasOwnSidecar);
      lastSig = sigNow();
      if (!template) emptySig = fullSigNow();
    }
    if (typeof state._notifyHistory === 'function') state._notifyHistory();
    notify('idle');
    return out;
  }
  // TASK 759: a design just opened from a file (a file home) is not an empty Untitled: it is never reused
  const untouchedUntitled = () => !boundId && !fileHome && !activeContent() && !(state.history && state.history.length) && !(state.redoStack && state.redoStack.length);
  const full = () => new Error(`Close a tab first: at most ${MAX_TABS} designs are open at once.`);
  const recordOf = (key) => { const r = tabList.find((x) => x.key === key); if (!r) throw new Error('That tab is not open.'); return r; };

  /** The open tabs in strip order: { key, designId, name, active, stored, needsSavePrompt }. */
  function syncMovedIds() {
    if (!store || !store.resolveId) return;
    if (boundId) boundId = store.resolveId(boundId);
    for (const t of tabList) if (t.designId) t.designId = store.resolveId(t.designId);
  }
  function tabs() {
    syncMovedIds();
    return tabList.map((t) => (t === active
      ? { key: t.key, designId: boundId, name, active: true, stored: !!boundId, needsSavePrompt: needsSavePrompt(), home: homeOf({ designId: boundId, file: fileHome }) }
      : { key: t.key, designId: t.designId || null, name: t.name, active: false, stored: !!t.designId, needsSavePrompt: promptFor(t.designId, t.content, t.saveOk !== false), home: homeOf({ designId: t.designId, file: t.file }) }));
  }
  /** Open stored design `id` in a NEW tab (T2) at the right end; already open -> its tab is activated; the active tab an untouched
   *  Untitled -> it is reused. */
  async function openTab(id, reason = 'open') {
    if (boundId === id) return { restored: true, hosts: {}, name, reason: 'switch' };
    const open = tabList.find((x) => x !== active && x.designId === id);
    if (open) return activate(open.key);
    const reuse = untouchedUntitled();
    if (!reuse && tabList.length >= MAX_TABS) throw full();
    await poll();
    const design = await store.open(id); // makes it current
    const valid = validateDocument(design.document);
    if (!valid.ok) return { restored: false, hosts: {}, name: design.name, reason: valid.reason };
    if (!reuse) {
      await putAside();
      active = newRecord(); tabList.push(active);
    }
    const out = load(design, reason);
    if ((!reuse || attachments) && session) {
      session.restore(undefined, { designId: design.id, hosts: (design.document && design.document.hosts) || {}, reason });
      seedSyncedAttachments(design.id);
      resetHostBaseline(hasOwnSidecar);
      lastSig = sigNow();
    }
    if (typeof state._notifyHistory === 'function') state._notifyHistory();
    notify('saved');
    await saveWorkingBuffer();
    return out;
  }
  /** Open from file into a NEW tab (T2): the file's design opens as a tab whose home is that file (TASK 759: nothing is stored in the project store, no
   *  account is needed); the active tab an untouched Untitled -> it is reused. The tab limit is checked BEFORE the file is read. */
  async function openFileTab(seam = browserFileSeam) {
    if (tabList.length >= MAX_TABS && !untouchedUntitled()) throw full();
    const p = await readFile(seam);
    if (!p) return null;
    const reuse = untouchedUntitled();
    if (!reuse) {
      await putAside();
      active = newRecord(); tabList.push(active);
    } else await poll();
    const out = loadFile(p);
    if ((!reuse || attachments) && session) { session.restore(undefined, { designId: null, hosts: (p.document && p.document.hosts) || {}, reason: 'file' }); resetHostBaseline(hasOwnSidecar); lastSig = sigNow(); emptySig = fullSigNow(); }
    if (typeof state._notifyHistory === 'function') state._notifyHistory();
    notify('idle');
    await store.setCurrent(null);
    await saveWorkingBuffer();
    track('local:open'); // TASK 759
    return out;
  }
  /** New design in a NEW tab (T3): an unsaved Untitled, or one started from a template { name, document } (TASK 651). */
  async function newTab(template = null) {
    if (tabList.length >= MAX_TABS) throw full();
    await putAside();
    const out = bringInUntitled(template);
    tabList.push(active);
    await store.setCurrent(null);
    await saveWorkingBuffer();
    return out;
  }
  /** Switch to the tab `key`. */
  async function activate(key) {
    const rec = recordOf(key);
    if (rec === active) return { restored: true, hosts: {}, name, reason: 'switch' };
    await putAside();
    const out = bringIn(rec);
    await store.setCurrent(boundId);
    await saveWorkingBuffer();
    return out;
  }
  /** Close the tab `key` (the caller asked needsSavePrompt first: closing never asks here). Its design is saved first; the active tab
   *  hands over to its right neighbour (else the left one); the last tab closed leaves a fresh Untitled (T6). */
  async function closeTab(key) {
    const rec = recordOf(key);
    const i = tabList.indexOf(rec);
    if (rec !== active) { tabList.splice(i, 1); if (rec.designId) await store.flushDrive(rec.designId); await saveWorkingBuffer(); return null; }
    endInteraction();
    await flush();
    tabList.splice(i, 1);
    if (!tabList.length) { const out = bringInUntitled(); tabList.push(active); await store.setCurrent(null); await saveWorkingBuffer(); return out; }
    const out = bringIn(tabList[Math.min(i, tabList.length - 1)]);
    await store.setCurrent(boundId);
    await saveWorkingBuffer();
    return out;
  }

  return {
    restore, ready, start, stop, flush, openDesign, newDesign, saveAs, saveFile, saveToFile, saveHome, rename, openFile, followMoves,
    designId: () => boundId, designName: () => name, isStored: () => !!boundId, needsSavePrompt, discardUnsaved,
    driveChanged: () => driveChanged, loadDriveVersion, refreshFromDrive, // TASK 766: another device changed the shown design on Drive; load its version on the user's choice
    home: () => homeOf({ designId: boundId, file: fileHome }),
    localSaveNote: () => (attachments && typeof attachments.localSaveNote === 'function' ? attachments.localSaveNote() : null),
    tabs, openTab, openFileTab, newTab, activate, closeTab, store,
  };
}
