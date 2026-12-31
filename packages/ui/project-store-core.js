// packages/ui/project-store-core.js — PROJECTS (folders) and DESIGNS (documents) on top of the document format (TASK 474).
//
// Before: ONE autosave slot per browser (document-buffer.js on IndexedDB) = no names, no folders, no recent list, no files.
// Now (the Fusion 360 Data Panel model, owner's reference):
//   PROJECT = a folder   { id, name, pinned, updatedAt }
//   DESIGN  = a document { id, projectId, name, app, updatedAt, document }  — `document` is #core's serializeDocument output with
//             its host sidecars (document.hosts.<app>); a design lives in exactly one project.
// Plus a "current design" pointer (the design autosave writes into; global, so the cross-app carry still works: another app
// opens the same current design) and the operations a sidebar needs.
//
// WHY a new module and not an extension of document-buffer.js: the buffer is the AUTOSAVE LOOP (poll the app state, restore
// it into the app, status callbacks) and stays that; the store is the STORAGE + project/design model with no knowledge of
// app state. The buffer writes through the store, so there is one write path.
//
// STORAGE ADAPTER interface (all async; a REMOTE backend such as Google Drive is a second adapter, a project maps to a
// remote folder, a design to a file there; nothing above this seam changes):
//   projects: listProjects() -> [project]; getProject(id); putProject(p); putProjectIfAbsent(p) -> boolean;
//             updateProject(id, fn) -> stored | null; deleteProject(id)
//   designs:  listDesigns() -> [{ id, projectId, name, app, updatedAt }] (no bodies); getDesign(id) -> full | null;
//             putDesign(d); putDesignIfAbsent(d) -> boolean; updateDesign(id, fn) -> stored | null; deleteDesign(id)
//   meta:     getMeta(key); setMeta(key, value|null); setMetaIfAbsent(key, value) -> boolean   (the current pointer, flags);
//             updateMeta(key, fn) -> stored | null (TASK 684: the shared open-tabs buffer is read, merged and written in one step)
//   update*(id, fn): fn(recordOrNull) returns the new record (or null = delete) and runs ATOMICALLY (IndexedDB: one transaction).
//   OPTIONAL attachments capability (TASK 1206: named binary files belonging to a design, e.g. Trace's original photo + mask PNG;
//   an adapter may omit it, in which case store.supportsAttachments(id) is false and Trace tells the user the photo is not kept):
//     putAttachment(designId, name, blob) -> Promise<void>     store or replace a named Blob/Uint8Array belonging to designId
//     getAttachment(designId, name) -> Promise<Blob | null>    read a named attachment as a Blob (null when absent)
//     listAttachments(designId) -> Promise<string[]>           sorted list of attachment names belonging to designId
//     deleteAttachment(designId, name) -> Promise<void>        remove one named attachment (no-op when absent)
//     supportsAttachments?(designId) -> boolean                optional per-id check (router: true for Drive ids, false for local)
//     deleteDesign(id) also removes/trashes all attachments belonging to `id`.
//   OPTIONAL hooks a remote adapter implements (the store uses them when present, nothing else changes):
//     newId(kind: 'p'|'d') -> id | Promise<id>   ids are OPAQUE strings the adapter owns (Drive: files.generateIds); only the local
//                                                  default project / migrated design use the fixed ids above
//     onChange(fn)                               the adapter calls fn() when the REMOTE changed (polling / push); the store then
//                                                  notifies its subscribers, so a recent list refreshes without a reload
// A remote adapter keeps meta (the "current design" pointer, flags) LOCAL to the device (delegate getMeta/setMeta/setMetaIfAbsent to
// the IndexedDB adapter): which design this browser has open is not a property of the shared library. For a remote update*, "atomic"
// means optimistic concurrency (compare the remote version / etag, re-read and retry), and a design's `updatedAt` is the remote
// modified time. A remote adapter is only ever INSTALLED by an explicit user choice (signing in does not swap the adapter).
// TASK 506 (Drive first): the router adapter ALSO places NEW projects / designs on Drive while signed in with the "Save to Google
// Drive by default" setting on, through three more OPTIONAL hooks the store uses when present:
//     isRemote(id) -> boolean                          does this id live on the remote? (autosave then goes through the throttled writer below)
//     newId(kind, projectId?, { local }?)              (extended) a design id follows its project; local:true forces this device
//     defaultProject({ id, name, now, local }) -> id   the default project: the ONE remote one while preferred, else the fixed local one
// A remote design autosave is THROTTLED (one write per 5 s), keeps a LOCAL copy (meta driveShadow:<id>) until Drive confirmed it,
// and retries with backoff (#ui/cloud/drive-writer.js). If Drive was wanted for something NEW and failed, the store falls back to this
// device and remembers why (status()), so nothing is ever lost and nothing is silent.
// NO CLOCK DECIDES ANYTHING: every write to / recovery of a Drive design compares Drive's own `version` with the version the local edit was
// based on (`bases`, persisted as meta driveBase:<id>). Equal = a plain overwrite. Different (another device / tab changed it) = the local
// content is written as a SEPARATE Drive file "<name> (conflicted copy <date time>)", the Drive version stays the design, and the sidebar
// says so; the local copy is dropped only after it was written (to the design or to the copy).
// TASK 1166: the store no longer picks alone. The write is HELD (drive-writer.js: nothing written, local copy kept, autosave of that design paused) and
// the user is ASKED once per conflict (questions(), subscribeQuestion(), resolveConflict(id, 'overwrite' | 'both')): Overwrite = the base becomes the
// version he was asked about and the held edit is written over it; Keep both = the conflicted copy as before (later saves against the same Drive
// version go on into that copy without asking again). A Drive version that moved again is a new conflict and asks again.
// TASK 1166 (owner ruling): ONE PAGE EDITS A DESIGN AT A TIME. The Drive file carries an EDITOR MARK (appProperties skEditor = the id of the page that last wrote it
// and has not let go): written with every content write (no extra request), cleared when the page goes to the background (one GET + one PATCH per design it
// marked), set by takeControl (one PATCH). A write that finds ANOTHER page's mark is held (nothing written) and the user is told ("This design is being edited
// on another device"): questions() entries of kind 'editing'; takeControl(id) is the only answer and it ALWAYS works (it never waits for the old holder, who
// may be offline or gone: its mark is simply replaced). The mark is checked where a read happens anyway: opening the design, the check on return to the page,
// and every write: no polling, no timer. A mark a closed or crashed page could not clear costs one dismissal, never data (the version rule above still guards
// the content). A page's id lives in its sessionStorage, so a reload is the same page, and a second tab of the same design on one device is "another device". Optional adapter hook listMetaKeys(prefix)
// lets the store find unconfirmed local copies left by a closed tab and send them through the same rule at start.
//
// The 458 rule is kept per design: a save replaces only the host sidecars it owns and passes every other host through.

// TASK 881: this is the store's ENGINE (the store, its adapters, the open-tabs buffer), moved here unchanged from project-store.js so a page that
// keeps its designs in memory (the Fusion panel build: createProjectStore({ adapter: createMemoryAdapter() })) loads no Google sign-in, Drive client or
// router. project-store.js re-exports every name here and adds getProjectStore(): the page's ONE shared store (IndexedDB routed to Google Drive).
import { DOCUMENT_VERSION } from '#core/document.js';
import { serializeProjectFile, parseProjectFile, projectFileName, browserFileSeam } from '#ui/project-file.js';
import { driveErrorText } from '#ui/cloud/drive-errors.js';
import { createDriveWriter } from '#ui/cloud/drive-writer.js';
import { contentPrint } from '#ui/cloud/content-print.js';

export const CURRENT_DESIGN_KEY = 'currentDesign'; // the store's "current design" pointer (TASK 881: defined here; router-adapter.js uses this same key and re-exports it)

const CURRENT = CURRENT_DESIGN_KEY;
// TASK 684 (owner turns 1768-1775): ONE open-tabs working buffer for ALL apps (the same tabs, order and active tab in SketchStudio, Shaper, Pen Plotter
// and Trace). TASK 624 kept one per app under `openTabsBuffer:<app>`: those LEGACY keys are merged into the one buffer on its first read (mergeLegacyBuffers).
const OPEN_TABS_BUFFER = 'openTabsBuffer';
const LEGACY_BUFFER_PREFIX = `${OPEN_TABS_BUFFER}:`; // meta key prefix of TASK 624's per-app buffers (openTabsBuffer:<app>)
const LEGACY_MIGRATED = 'legacyMigrated';
const BASE = 'driveBase:';     // meta key: the Drive `version` a design's local edits are based on (what a recovery compares with)
const SEEN = 'driveSeen:';     // meta key: the fingerprint of the content this device last put on / read from Drive for a design (TASK 766: what tells our own write from another device's)
const SHADOW = 'driveShadow:'; // meta key of the LOCAL copy of a design that lives on Drive and has a write not yet confirmed (the safety net)
// Fixed ids: a second tab migrating at the same moment is a no-op (putIfAbsent), never a second copy.
export const DEFAULT_PROJECT_ID = 'my-designs';
export const DEFAULT_PROJECT_NAME = 'My Designs'; // neutral and user-facing; "Untitled" is kept for the migrated DESIGN itself
export const LEGACY_DESIGN_ID = 'untitled-legacy';

const clone = (o) => JSON.parse(JSON.stringify(o));
// TASK 766: the fingerprint of a design's content as Drive stores it (TASK 773: moved to #ui/cloud/content-print.js, shared with the settings sync; re-exported here).
export { contentPrint };
const designMeta = (d) => ({ id: d.id, projectId: d.projectId, name: d.name, app: d.app, updatedAt: d.updatedAt });
export const emptyDocument = () => ({ version: DOCUMENT_VERSION, geometry: { joints: [], shapes: [], constraints: [] }, hosts: {} });

// ---- adapters ---------------------------------------------------------------------------------------------------------
export function createMemoryAdapter() {
  const projects = new Map();
  const designs = new Map();
  const attachments = new Map(); // designId -> Map<name, Blob>
  const meta = new Map();
  const toBlob = (b) => (b instanceof Blob ? b : new Blob([b]));
  const upd = (map, id, fn) => { // ONE step, like the IndexedDB adapter's transaction: fn is synchronous (TASK 1171: no await between the read and the write)
    const next = fn(map.has(id) ? clone(map.get(id)) : null);
    if (next == null) { map.delete(id); return null; }
    map.set(id, clone(next)); return clone(next);
  };
  const ifAbsent = (map, r) => { if (map.has(r.id)) return false; map.set(r.id, clone(r)); return true; };
  return {
    async listProjects() { return [...projects.values()].map(clone); },
    async getProject(id) { return projects.has(id) ? clone(projects.get(id)) : null; },
    async putProject(p) { projects.set(p.id, clone(p)); },
    async putProjectIfAbsent(p) { return ifAbsent(projects, p); },
    async updateProject(id, fn) { return upd(projects, id, fn); },
    async deleteProject(id) { projects.delete(id); },
    async listDesigns() { return [...designs.values()].map(designMeta); },
    async getDesign(id) { return designs.has(id) ? clone(designs.get(id)) : null; },
    async putDesign(d) { designs.set(d.id, clone(d)); },
    async putDesignIfAbsent(d) { return ifAbsent(designs, d); },
    async updateDesign(id, fn) { return upd(designs, id, fn); },
    async deleteDesign(id) { designs.delete(id); attachments.delete(id); },
    async putAttachment(designId, name, blob) {
      let m = attachments.get(designId);
      if (!m) { m = new Map(); attachments.set(designId, m); }
      m.set(String(name), toBlob(blob));
    },
    async getAttachment(designId, name) {
      const m = attachments.get(designId);
      return (m && m.has(String(name))) ? m.get(String(name)) : null;
    },
    async listAttachments(designId) {
      const m = attachments.get(designId);
      return m ? [...m.keys()].sort() : [];
    },
    async deleteAttachment(designId, name) {
      const m = attachments.get(designId);
      if (m) { m.delete(String(name)); if (!m.size) attachments.delete(designId); }
    },
    async listMetaKeys(prefix) { return [...meta.keys()].filter((k) => String(k).startsWith(prefix)); },
    async getMeta(k) { return meta.has(k) ? meta.get(k) : null; },
    async setMeta(k, v) { if (v == null) meta.delete(k); else meta.set(k, v); },
    async setMetaIfAbsent(k, v) { if (meta.has(k) && meta.get(k) != null) return false; meta.set(k, v); return true; },
    async updateMeta(k, fn) { // values are copied in and out (structuredClone: what IndexedDB does), so a caller never shares an object with the store
      const next = fn(meta.has(k) && meta.get(k) != null ? structuredClone(meta.get(k)) : null);
      if (next == null) { meta.delete(k); return null; }
      meta.set(k, structuredClone(next)); return structuredClone(next);
    },
  };
}

/**
 * THE way this module opens an IndexedDB database (`upgrade(db)` creates its stores). TASK 713: while the open is PENDING the page is kept out of
 * the browser's back/forward cache. A page left in that moment (a fresh profile: creating the database takes up to ~1 s) would otherwise be
 * parked there frozen with its open half done; Chromium does not evict it, so every later open of the database on the origin (every app page,
 * in every app) would wait forever. Now that page is discarded on leave, its open is dropped and the next page creates the database.
 * TASK 801e: the page is kept out by holding a WEB LOCK (navigator.locks) while the open is pending: a page holding a lock is not cached. (TASK
 * 713 used an `unload` listener; Edge 158 caches a page that has one, unload being deprecated: measured, a fresh profile left at once then
 * waited forever on 3-4 of 6 loads, 0 of 10 with the lock.) The lock is released as soon as the open settles: a page with an open database
 * is cached as before.
 */
function openDatabase(name, version, upgrade) {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('indexedDB unavailable')); return; }
    let release = null, done = false; // the lock is granted a moment later: an open that settles first never holds it
    if (globalThis.navigator && navigator.locks) navigator.locks.request(`sketch-studio: opening ${name}`, () => (done ? undefined : new Promise((free) => { release = free; })));
    const settled = () => { done = true; if (release) release(); };
    const req = indexedDB.open(name, version);
    req.onupgradeneeded = () => upgrade(req.result);
    req.onsuccess = () => { settled(); resolve(req.result); };
    req.onerror = () => { settled(); reject(req.error); };
  });
}

const PROJECTS_DB = 'sketch-studio-projects';
export function createIdbAdapter() {
  let dbp = null;
  const open = () => dbp || (dbp = openDatabase(PROJECTS_DB, 1, (db) => {
    db.createObjectStore('projects', { keyPath: 'id' });     // folders
    db.createObjectStore('designs', { keyPath: 'id' });      // full documents
    db.createObjectStore('designIndex', { keyPath: 'id' });  // {id,projectId,name,app,updatedAt} only: listing never loads a document
    db.createObjectStore('meta');
  }));
  const req2p = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const txDone = (tx) => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
  return {
    async listProjects() { const db = await open(); return req2p(db.transaction('projects').objectStore('projects').getAll()); },
    async getProject(id) { const db = await open(); return (await req2p(db.transaction('projects').objectStore('projects').get(id))) || null; },
    async putProject(p) { const db = await open(); const tx = db.transaction('projects', 'readwrite'); tx.objectStore('projects').put(p); await txDone(tx); },
    async putProjectIfAbsent(p) {
      const db = await open(); const tx = db.transaction('projects', 'readwrite'); let added = false;
      const g = tx.objectStore('projects').get(p.id);
      g.onsuccess = () => { if (!g.result) { added = true; tx.objectStore('projects').put(p); } };
      await txDone(tx); return added;
    },
    async updateProject(id, fn) {
      const db = await open(); const tx = db.transaction('projects', 'readwrite'); let out = null;
      const g = tx.objectStore('projects').get(id);
      g.onsuccess = () => {
        const next = fn(g.result || null);
        if (next == null) tx.objectStore('projects').delete(id); else { tx.objectStore('projects').put(next); out = next; }
      };
      await txDone(tx); return out;
    },
    async deleteProject(id) { const db = await open(); const tx = db.transaction('projects', 'readwrite'); tx.objectStore('projects').delete(id); await txDone(tx); },

    async listDesigns() { const db = await open(); return req2p(db.transaction('designIndex').objectStore('designIndex').getAll()); },
    async getDesign(id) { const db = await open(); return (await req2p(db.transaction('designs').objectStore('designs').get(id))) || null; },
    async putDesign(d) {
      const db = await open(); const tx = db.transaction(['designs', 'designIndex'], 'readwrite');
      tx.objectStore('designs').put(d); tx.objectStore('designIndex').put(designMeta(d)); await txDone(tx);
    },
    async putDesignIfAbsent(d) {
      const db = await open(); const tx = db.transaction(['designs', 'designIndex'], 'readwrite'); let added = false;
      const g = tx.objectStore('designs').get(d.id);
      g.onsuccess = () => { if (!g.result) { added = true; tx.objectStore('designs').put(d); tx.objectStore('designIndex').put(designMeta(d)); } };
      await txDone(tx); return added;
    },
    async updateDesign(id, fn) {
      const db = await open(); const tx = db.transaction(['designs', 'designIndex'], 'readwrite'); let out = null;
      const g = tx.objectStore('designs').get(id);
      g.onsuccess = () => {
        const next = fn(g.result || null);
        if (next == null) { tx.objectStore('designs').delete(id); tx.objectStore('designIndex').delete(id); }
        else { tx.objectStore('designs').put(next); tx.objectStore('designIndex').put(designMeta(next)); out = next; }
      };
      await txDone(tx); return out;
    },
    async deleteDesign(id) {
      const db = await open(); const tx = db.transaction(['designs', 'designIndex'], 'readwrite');
      tx.objectStore('designs').delete(id); tx.objectStore('designIndex').delete(id); await txDone(tx);
    },

    async listMetaKeys(prefix) { const db = await open(); return req2p(db.transaction('meta').objectStore('meta').getAllKeys(IDBKeyRange.bound(prefix, prefix + '￿'))); },
    async getMeta(k) { const db = await open(); const v = await req2p(db.transaction('meta').objectStore('meta').get(k)); return v === undefined ? null : v; },
    async setMeta(k, v) {
      const db = await open(); const tx = db.transaction('meta', 'readwrite');
      if (v == null) tx.objectStore('meta').delete(k); else tx.objectStore('meta').put(v, k); await txDone(tx);
    },
    async setMetaIfAbsent(k, v) {
      const db = await open(); const tx = db.transaction('meta', 'readwrite'); let set = false;
      const g = tx.objectStore('meta').get(k);
      g.onsuccess = () => { if (g.result == null) { set = true; tx.objectStore('meta').put(v, k); } };
      await txDone(tx); return set;
    },
    async updateMeta(k, fn) {
      const db = await open(); const tx = db.transaction('meta', 'readwrite'); let out = null, failed = null;
      const g = tx.objectStore('meta').get(k);
      g.onsuccess = () => {
        try {
          const next = fn(g.result === undefined ? null : g.result);
          if (next == null) tx.objectStore('meta').delete(k); else { tx.objectStore('meta').put(next, k); out = next; }
        } catch (e) { failed = e; tx.abort(); } // fn threw, or the value cannot be stored (DataCloneError): nothing is written, the caller gets the error
      };
      try { await txDone(tx); } catch (e) { throw failed || e; }
      return out;
    },
  };
}

/** The pre-474 autosave slot (IndexedDB 'sketch-studio-documents' / 'kv' / 'current'). READ-ONLY: never written or deleted here. */
export async function readLegacySlot() {
  try {
    if (typeof indexedDB === 'undefined') return null;
    const db = await openDatabase('sketch-studio-documents', 1, (d) => { try { d.createObjectStore('kv'); } catch (_) {} });
    return await new Promise((resolve) => {
      const g = db.transaction('kv').objectStore('kv').get('current');
      g.onsuccess = () => resolve(g.result || null); g.onerror = () => resolve(null);
    });
  } catch (_) { return null; } // unreadable slot = nothing to migrate; the slot itself stays untouched
}

/**
 * TASK 684, the MIGRATION of TASK 624's per-app open-tabs buffers into the one shared buffer: `legacy` = [{ app, buffer }] (buffer: a v1 snapshot
 * { activeKey, tabs: [{ key, designId, name, emptySig, saveOk, doc, view, hostSession }] } or null). No tab is lost: every unsaved Untitled of every
 * app is kept; a STORED design open in two apps appears once (its content is in the store; the first app's tab, with its view, is kept). The
 * reading app's tabs come first and its active tab stays active (else the first app's); then the other apps in a fixed order. Keys are made unique
 * by their app (two apps both had a 't1'). A v1 tab's session belonged to the app that wrote it: it moves into hostSessions[thatApp]; its content
 * flag is read from its own app's empty signature (a v1 doc and emptySig were written by the same app, so they compare).
 * `existing`: the shared buffer when it already exists (an older build wrote a per-app key after the first migration): its tabs and active tab stay
 * first, the legacy tabs are added after them (a key already there is not added twice).
 * Returns a v2 buffer, or null when no app had anything open.
 */
export const LEGACY_BUFFER_APPS = ['sketchstudio', 'shaper', 'penplotter', 'trace'];
export function mergeLegacyBuffers(legacy, app = null, existing = null) {
  const rank = (a) => (a === app ? -1 : (LEGACY_BUFFER_APPS.indexOf(a) + 1) || LEGACY_BUFFER_APPS.length + 1);
  const rows = (legacy || []).filter((l) => l && l.buffer && Array.isArray(l.buffer.tabs) && l.buffer.tabs.length)
    .sort((a, b) => rank(a.app) - rank(b.app) || String(a.app).localeCompare(String(b.app)));
  const tabs = existing && Array.isArray(existing.tabs) ? [...existing.tabs] : [];
  const storedIds = new Set(tabs.filter((t) => t && t.designId).map((t) => t.designId));
  const keys = new Set(tabs.map((t) => t && t.key));
  let activeKey = tabs.length ? existing.activeKey : null;
  for (const { app: from, buffer } of rows) {
    for (const t of buffer.tabs) {
      if (!t) continue;
      if (t.designId) { if (storedIds.has(t.designId)) continue; storedIds.add(t.designId); }
      const key = `${from}-${t.key}`;
      if (keys.has(key)) continue;
      keys.add(key);
      const content = t.content !== undefined ? !!t.content : (!t.designId && t.emptySig != null && JSON.stringify(t.doc) !== t.emptySig);
      tabs.push({
        key, designId: t.designId || null, name: t.name, content, saveOk: t.saveOk !== false, doc: t.doc, view: t.view || null,
        hostSessions: t.hostSessions || (t.hostSession !== undefined ? { [from]: t.hostSession } : {}),
      });
      if (activeKey == null && t.key === buffer.activeKey) activeKey = key;
    }
  }
  if (!tabs.length) return null;
  return { v: 2, activeKey: activeKey || tabs[0].key, currentId: existing ? existing.currentId || null : null, tabs };
}

// ---- the store ---------------------------------------------------------------------------------------------------------
/**
 * createProjectStore({ adapter, legacySource, idFn, now, channel }) -> store. Defaults: IndexedDB adapter, the real legacy
 * slot, random ids, Date.now, a BroadcastChannel for cross-tab change events (all injectable for tests).
 */
/** TASK 1166: this PAGE's id for the editor mark of Drive designs: kept in sessionStorage (a reload is the same page; another tab is another page), else new. */
function pageEditorId() {
  const key = 'sketchStudioEditorId';
  const fresh = 'e' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  if (typeof sessionStorage === 'undefined') return fresh;
  let id = sessionStorage.getItem(key);
  if (!id) { id = fresh; sessionStorage.setItem(key, id); }
  return id;
}

export function createProjectStore({ adapter = createIdbAdapter(), legacySource = readLegacySlot, idFn, now = () => Date.now(), channel, setTimer, clearTimer, driveWrites = {}, editorId = pageEditorId() } = {}) {
  const newId = idFn || (adapter.newId ? (kind, projectId, opts) => adapter.newId(kind, projectId, opts) : ((prefix = 'd') => prefix + '_' + now().toString(36) + Math.random().toString(36).slice(2, 8)));
  const isRemote = (id) => !!(adapter.isRemote && adapter.isRemote(id));
  const hasAttachApi = typeof adapter.putAttachment === 'function' && typeof adapter.getAttachment === 'function' && typeof adapter.listAttachments === 'function';
  const adapterSupportsAttachments = (id) => {
    if (!hasAttachApi) return false;
    if (typeof adapter.supportsAttachments === 'function') return !!adapter.supportsAttachments(id);
    return true;
  };
  async function copyAttachments(fromId, toId) {
    if (!fromId || !toId || fromId === toId) return;
    if (!adapterSupportsAttachments(fromId) || !adapterSupportsAttachments(toId)) return;
    const names = await adapter.listAttachments(fromId);
    for (const n of names) {
      const blob = await adapter.getAttachment(fromId, n);
      if (blob) await adapter.putAttachment(toId, n, blob);
    }
  }
  const listeners = new Set();
  const bc = channel !== undefined ? channel : (typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('sketch-studio-projects') : null);
  if (bc) bc.onmessage = () => { for (const fn of [...listeners]) { try { fn(); } catch (_) {} } };
  if (adapter.onChange) adapter.onChange(() => { for (const fn of [...listeners]) { try { fn(); } catch (_) {} } }); // a REMOTE change (optional hook)
  const notifyLocal = () => { for (const fn of [...listeners]) { try { fn(); } catch (_) {} } };
  const changed = () => {
    notifyLocal();
    try { if (bc) bc.postMessage('changed'); } catch (_) {}
  };

  // ---- Drive-first bookkeeping (TASK 506) ----
  const headers = new Map(); // remote design id -> { projectId, name, app, updatedAt }: the sidebar name / status never re-download a file
  const rememberHeader = (d) => { if (d && isRemote(d.id)) headers.set(d.id, { projectId: d.projectId, name: d.name, app: d.app, updatedAt: d.updatedAt }); };
  const bases = new Map();   // remote design id -> the Drive version the local edits are based on
  const seen = new Map();    // TASK 766: remote design id -> contentPrint of the content this device last put on / read from Drive (persisted as meta driveSeen:<id>)
  const setBase = async (id, version, document) => {
    if (version != null) newer.delete(id);
    if (version == null) { bases.delete(id); seen.delete(id); } else { bases.set(id, version); if (document !== undefined) seen.set(id, contentPrint(document)); }
    await adapter.setMeta(BASE + id, version == null ? null : version);
    if (version == null || document !== undefined) await adapter.setMeta(SEEN + id, version == null ? null : seen.get(id));
  };
  const loadBase = async (id) => { // a base kept by an earlier page (meta): the version and the content print
    const base = await adapter.getMeta(BASE + id), print = await adapter.getMeta(SEEN + id);
    if (base != null) bases.set(id, base); else bases.delete(id);
    if (print != null) seen.set(id, print); else seen.delete(id);
    return base;
  };
  /** TASK 766, THE version rule: Drive's copy `rec` of design `id` is still OURS (no other device changed it) when it has the version our edits are based on, OR
   *  when its content is exactly the content this device last put there or read from there. The second half: Drive's `version` moves with every request of a
   *  write (content, then metadata), so a write that failed half way (a 5xx / 429 / expired token / lost answer after the content landed) leaves Drive one
   *  version ahead of the base with OUR content in it; without it, the retry called our own write "another device's" and reloaded the design. */
  const driveIsOurs = (id, rec) => rec.version === bases.get(id) || (seen.has(id) && contentPrint(rec.document) === seen.get(id));
  /** A design record read from / written to Drive: remember its header, the Drive version it now has and its content print. */
  const adoptRemote = async (d, version = d && d.version) => { if (d && isRemote(d.id)) { rememberHeader(d); await setBase(d.id, version, d.document); } };
  const notices = new Map(); // design id ('' = none open) -> { text }: a one-off explanation the sidebar shows (a conflicted copy, a re-created design)
  const moved = new Map();   // a remote design id that was re-created under a new id -> the new id (a buffer still bound to the old one follows)
  const resolveMoved = (id) => { while (id && moved.has(id)) id = moved.get(id); return id; };
  const adoptTried = new Set();
  const conflictListeners = new Set();
  const holds = new Map();   // TASK 1166: remote design id -> { drive: the Drive record another device changed }: a question waiting for the user (one per design)
  const answers = new Map(); // TASK 1166: remote design id -> { foreign: Drive version, choice: 'both' }: asked and answered, later saves against that version carry on into the copy
  const questionListeners = new Set();
  const newer = new Set();       // TASK 1166: remote design ids Drive is known to hold a newer version of than this page shows (learned at a check or a conflict; cleared when a version is adopted)
  const iEdit = new Set();       // TASK 1166: remote design ids whose editor mark on Drive is this page's
  const takenOver = new Map();   // TASK 1166: remote design id -> the other page's mark this page took control from (offline, the mark could not be replaced yet: that mark is not "lost control")
  const copies = new Map();  // remote design id -> { foreign, copyId, name }: the conflicted copy kept for that Drive version (one per version, updated, never duplicated)
  const locks = new Map();   // remote design id -> tail of the chain of Drive reads / writes of that design (they never overlap)
  const loads = new Map();   // remote design id -> the loadDesign run in flight (concurrent callers share it)
  let orphansDone = false;
  /** Run fn after every earlier Drive read / write of design `id` finished (a read never sees our own write half done). */
  function withLock(id, fn) {
    const run = (locks.get(id) || Promise.resolve()).then(fn);
    const tail = run.then(() => {}, () => {}); // the chain only orders; the caller gets fn's own result / error through `run`
    locks.set(id, tail);
    tail.then(() => { if (locks.get(id) === tail) locks.delete(id); });
    return run;
  }
  /** Everything this device keeps about a design that is gone on purpose (deleted, or its project moved / deleted): it can never come back. */
  async function forgetRemote(id) {
    for (const [k, v] of moved) if (k === id || v === id) moved.delete(k);
    writer.cancel(id);
    await adapter.setMeta(SHADOW + id, null); await setBase(id, null);
    headers.delete(id); adoptTried.delete(id); copies.delete(id); holds.delete(id); answers.delete(id); newer.delete(id); iEdit.delete(id); takenOver.delete(id);
  }
  let transientReason = null; // transient read failure during loadCurrent (e.g. offline/signed-out while opening a Drive design)
  const translateOfflineError = (e) => {
    if (adapter.isRemote && e && (e instanceof TypeError || e.message === 'cloud-unavailable' || (typeof navigator !== 'undefined' && navigator.onLine === false))) {
      return new Error("Google Drive can't be reached; your drawing is kept, try again when online");
    }
    return e;
  };
  if (adapter.cloud && adapter.cloud.onSignInChange) adapter.cloud.onSignInChange(() => { if (adapter.cloud.signedIn()) writer.resume(); }); // held writes go on at once
  const writer = createDriveWriter({
    now, ...(setTimer ? { setTimer } : {}), ...(clearTimer ? { clearTimer } : {}), describeError: driveErrorText, ...driveWrites,
    write: (id, p, isCancelled) => withLock(id, () => writeRemote(id, p, isCancelled)),
    canWrite: () => !(adapter.cloud && adapter.cloud.signedIn) || adapter.cloud.signedIn(), // signed out: no attempts, no retry timers
    keepLocal: (id, p) => adapter.setMeta(SHADOW + id, { ...(headers.get(id) || {}), id, app: p.app, updatedAt: p.updatedAt, document: p.document }),
    dropLocal: (id) => adapter.setMeta(SHADOW + id, null),
    onStatus: () => notifyLocal(),
    onWritten: (id) => { const n = notices.get(id); if (n && n.kind === 'info') notices.delete(id); changed(); }, // a one-line "Up to date" note goes with the next save
  });

  const cleanName = (name, what = 'design') => { const n = String(name == null ? '' : name).trim(); if (!n) throw new Error(`A ${what} needs a name.`); return n; };
  const mergeHosts = (stored, incoming) => ({ ...incoming, hosts: { ...((stored && stored.hosts) || {}), ...((incoming && incoming.hosts) || {}) } });
  const gone = (what) => new Error(`That ${what} no longer exists.`);

  /** Make sure the default project exists and return its id (`local: true` = on this device whatever the adapter prefers). */
  async function defaultProjectId({ local = false } = {}) {
    if (adapter.defaultProject) return adapter.defaultProject({ id: DEFAULT_PROJECT_ID, name: DEFAULT_PROJECT_NAME, now, local });
    await adapter.putProjectIfAbsent({ id: DEFAULT_PROJECT_ID, name: DEFAULT_PROJECT_NAME, pinned: false, updatedAt: now() });
    return DEFAULT_PROJECT_ID;
  }
  /** A design record, the way the app should open it. A design on Drive with a local copy not yet confirmed there (its write failed, or the
   *  tab closed first) opens from that copy and queues the write again: nothing typed is lost. A design that cannot be read at all
   *  (signed out, offline) opens from its local copy when there is one, else the read error is thrown.
   *  TASK 1171, THE adopt rule: Drive's version read here becomes this page's BASE (what its next write is checked against) ONLY when a tab shows that version,
   *  in the same step: a read nobody shows (a thumbnail, a header, a duplicate, an export, an existence check) adopts NOTHING, so an edit of an older version
   *  meets THE version rule at its write (the question), never a silent write over another device's version. Who adopts:
   *    adopt 'open'  = open / loadCurrent: the app loads what they return (the buffer, at once);
   *    adopt 'learn' = the first save of a design this page has no base for (one moved to Drive by the explicit action): only when this device knows no base
   *                    for it (meta) or Drive still holds the content of that base (driveIsOurs);
   *    show(d)       = the caller loads it into a tab itself (the buffer's restore, refresh, "Load the Drive version"): called with the stored version,
   *                    synchronously in the step that read it; it returns whether it loaded it (false = the tab kept an edit made meanwhile), and only a
   *                    shown version is adopted (nothing runs between). Not called when a local copy still waits for Drive (it goes first, through the
   *                    version rule) or the design is gone. */
  function loadDesign(id, { show = null, adopt = null } = {}) {
    id = resolveMoved(id);
    if (!isRemote(id)) return adapter.getDesign(id).then((d) => { if (d && show) show(d); return d; });
    if (!show && !adopt && loads.has(id)) return loads.get(id).then(clone); // concurrent plain reads share ONE run (one copy / one re-creation at most); an adopting read never joins one
    const run = withLock(id, () => loadRemote(id, { show, adopt }));
    loads.set(id, run);
    const done = () => { if (loads.get(id) === run) loads.delete(id); };
    run.then(done, done);
    return run;
  }
  async function loadRemote(id, { show = null, adopt = null } = {}) {
    let d = null, err = null;
    try { d = await adapter.getDesign(id); } catch (e) { err = e; }
    const shadow = await adapter.getMeta(SHADOW + id); // read AFTER the Drive read: an autosave that landed meanwhile has already replaced it
    const mine = writer.unconfirmed(id) || (shadow && { app: shadow.app, document: shadow.document, updatedAt: shadow.updatedAt });
    if (writer.hasPending(id) && mine) { // the writer already owns this design (a queued / in-flight / just-confirmed write): it applies the version rule itself
      const h = headers.get(id) || {};
      const sd = { id, projectId: (d && d.projectId) || h.projectId, name: (d && d.name) || h.name || 'Untitled', app: mine.app, updatedAt: mine.updatedAt, document: d ? mergeHosts(d.document, mine.document) : mine.document };
      rememberHeader(sd);
      return sd; // the NEWEST local content, not the (possibly older) kept copy
    }
    const content = shadow && { app: shadow.app, document: shadow.document, updatedAt: shadow.updatedAt };
    const base = await loadBase(id);
    if (err) { // cannot read Drive (offline, signed out, 5xx): open the local copy if there is one; the version is checked when it is written
      if (!shadow) throw err;
      const sd = { id, projectId: shadow.projectId, name: shadow.name || 'Untitled', app: shadow.app, updatedAt: shadow.updatedAt, document: shadow.document };
      rememberHeader(sd);
      await writer.queue(id, content);
      return sd;
    }
    if (!d) { // gone from Drive (trashed / deleted): permanent. A local copy is saved again as a NEW file; without one there is nothing to open
      if (!shadow) return null;
      const nd = await recreate(id, content, shadow);
      return nd;
    }
    if (!shadow) { // nothing of this design waits on this device (no local copy, no write queued): Drive's version is adopted only by THE adopt rule above
      const adopts = show ? show(d) : adopt === 'open' ? !answers.has(id) : adopt === 'learn' ? (!answers.has(id) && (base == null || driveIsOurs(id, d))) : false;
      if (adopts) { answers.delete(id); await adoptRemote(d); writer.seed(id, d.updatedAt); noteEditor(id, d); } else rememberHeader(d);
      return d;
    }
    if (base != null && driveIsOurs(id, d)) { // Drive still has what the unsaved edit was based on (THE version rule): the edit carries on from the local copy
      await adoptRemote(d);
      await writer.queue(id, content);
      noteEditor(id, d);
      return { ...d, app: shadow.app, updatedAt: shadow.updatedAt, document: mergeHosts(d.document, shadow.document) }; // TASK 684: the other apps' sidecars on Drive come with it (458)
    }
    // Drive changed since (or the base is unknown): TASK 1166 the local edit opens and its write is queued; the write meets the version rule, holds, and the user is asked
    rememberHeader({ id, projectId: d.projectId, name: d.name, app: shadow.app, updatedAt: shadow.updatedAt });
    await writer.queue(id, content);
    return { ...d, app: shadow.app, updatedAt: shadow.updatedAt, document: mergeHosts(d.document, shadow.document) };
  }
  const stamp = () => {
    const t = new Date(now()), p = (n) => String(n).padStart(2, '0');
    return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())} ${p(t.getHours())}-${p(t.getMinutes())}`;
  };
  /** The local edit of a design Drive has since changed: written as a SEPARATE file next to it, never over it, never dropped. */
  async function keepConflictedCopy(rec, content) {
    const prior = copies.get(rec.id);
    const again = prior && prior.foreign === rec.version; // the SAME Drive version again (a newer local edit): update that copy, never a second one
    const name = again ? prior.name : `${rec.name} (conflicted copy ${stamp()})`;
    const copy = { id: again ? prior.copyId : await newId('d', rec.projectId), projectId: rec.projectId, name, app: content.app || rec.app, updatedAt: content.updatedAt, document: mergeHosts(rec.document, content.document) };
    await adoptRemote(copy, await adapter.putDesign(copy));
    if (!again) await copyAttachments(rec.id, copy.id);
    copies.set(rec.id, { foreign: rec.version, copyId: copy.id, name });
    notices.set(rec.id, { text: `Another device changed this design. Your unsaved changes were kept as "${name}".` });
    changed();
    return copy;
  }
  /** A design that no longer exists on Drive, with unsaved content: saved again as a NEW file in the same Drive folder (or, when
   *  the Drive folder is gone too, recreated in "My Designs" on Drive); the current pointer follows. `h` = { projectId, name, app }. */
  async function recreate(id, content, h) {
    let pid = h.projectId;
    if (!pid || !isRemote(pid) || !(await adapter.getProject(pid))) pid = await defaultProjectId({ local: false });
    const nd = { id: await newId('d', pid, { local: false }), projectId: pid, name: h.name || 'Untitled', app: content.app || h.app || null, updatedAt: content.updatedAt, document: content.document };
    const version = await adapter.putDesign(nd);
    await touchProject(pid, content.updatedAt);
    await adoptRemote(nd, version); if (isRemote(nd.id)) writer.seed(nd.id, nd.updatedAt);
    moved.set(id, nd.id);
    if ((await adapter.getMeta(CURRENT)) === id) await adapter.setMeta(CURRENT, nd.id);
    await adapter.setMeta(SHADOW + id, null); await setBase(id, null); headers.delete(id);
    notices.set(nd.id, { text: 'This design was deleted on another device; your copy was saved again as a new file.' });
    changed();
    return nd;
  }
  /** Unconfirmed local copies a closed tab left behind (a design that was never opened again): through the same version rule, once per start. */
  async function recoverOrphans() {
    if (orphansDone || !adapter.listMetaKeys || !(adapter.cloud && adapter.cloud.signedIn())) return;
    orphansDone = true;
    for (const key of await adapter.listMetaKeys(SHADOW)) {
      const id = key.slice(SHADOW.length);
      if (!isRemote(id) || writer.hasPending(id)) continue;
      const s = await adapter.getMeta(key);
      if (!s) continue;
      headers.set(id, { projectId: s.projectId, name: s.name, app: s.app, updatedAt: s.updatedAt });
      await loadBase(id);
      await writer.queue(id, { app: s.app, document: s.document, updatedAt: s.updatedAt });
    }
  }
  /** A design header { id, projectId, name, app, updatedAt }: the remembered one for a design on Drive (no download), else a read. */
  async function headerOf(id) {
    id = resolveMoved(id);
    if (isRemote(id) && headers.has(id)) return { id, ...headers.get(id) };
    const d = await loadDesign(id);
    return d ? designMeta(d) : null;
  }
  /** A project that exists on Drive (or local when no remote router exists): the asked one, else the current design's, else the default (created on demand). */
  async function resolveProjectId(projectId, { local = false } = {}) {
    if (!local) {
      if (projectId && (!adapter.isRemote || isRemote(projectId)) && await adapter.getProject(projectId)) return projectId;
      const curId = await adapter.getMeta(CURRENT);
      const cur = curId ? await headerOf(curId) : null;
      if (cur && (!adapter.isRemote || isRemote(cur.projectId)) && await adapter.getProject(cur.projectId)) return cur.projectId;
    }
    return defaultProjectId({ local });
  }
  const touchProject = (id, at) => adapter.updateProject(id, (p) => (p ? { ...p, updatedAt: at } : null));

  async function createDesign(name, { app = null, document = emptyDocument(), projectId, makeCurrent = true, id } = {}) {
    const n = cleanName(name);
    let design;
    try {
      const pid = await resolveProjectId(projectId);
      const d = { id: id || await newId('d', pid), projectId: pid, name: n, app, updatedAt: now(), document: clone(document) };
      d.version = await adapter.putDesign(d); // a remote adapter resolves the new file's version
      await touchProject(pid, d.updatedAt);
      design = d;
    } catch (e) {
      throw translateOfflineError(e);
    }
    if (isRemote(design.id)) { await adoptRemote(design); writer.seed(design.id, design.updatedAt); }
    delete design.version;
    if (makeCurrent) { notices.clear(); await adapter.setMeta(CURRENT, design.id); }
    changed();
    return clone(design);
  }
  /** The write of a design on Drive (what the writer runs): merge into the Drive copy (458: other hosts sidecars pass through). */
  async function writeRemote(id, p, isCancelled = () => false) {
    let saved, sent = null;
    try {
      saved = await adapter.updateDesign(id, async (rec) => {
        if (!rec) throw Object.assign(new Error('missing'), { missing: true });
        if (otherEditor(id, rec)) throw Object.assign(new Error('editing'), { editing: rec }); // TASK 1166: another page is editing it: ask, write nothing
        if (!driveIsOurs(id, rec)) throw Object.assign(new Error('changed'), { changed: rec }); // another device changed it since (THE version rule)
        const next = { ...rec, editor: editorId, app: p.app || rec.app, updatedAt: p.updatedAt, document: mergeHosts(rec.document, p.document) };
        sent = contentPrint(next.document); // TASK 766: about to be put on Drive: from now on this content is ours, even if the write stops half way (persist BEFORE PATCH leaves the page)
        seen.set(id, sent);
        await adapter.setMeta(SEEN + id, sent);
        return next;
      });
    } catch (e) {
      if (sent != null) { seen.set(id, sent); await adapter.setMeta(SEEN + id, sent); } // a write that may have landed half way: its content is ours
      if (e.editing) { hold(id, e.editing, 'editing'); throw Object.assign(new Error('Waiting for you to take over editing here.'), { held: true }); }
      if (e.changed) {
        const ans = answers.get(id);
        if (ans && ans.foreign === e.changed.version) { await keepConflictedCopy(e.changed, p); for (const fn of [...conflictListeners]) fn(id); return; } // answered "Keep both" for this Drive version: the copy IS the write, the local copy may go
        hold(id, e.changed); throw Object.assign(new Error('Waiting for your choice about a change made on another device.'), { held: true }); // TASK 1166: nothing is written until the user chooses
      }
      if (e.missing) {
        if (isCancelled()) return; // deleted on purpose while this write was in flight: it must not come back as a new file
        const h = headers.get(id);
        if (!h) throw Object.assign(gone('design'), { permanent: true });
        await recreate(id, p, h); return;
      }
      throw e;
    }
    iEdit.add(id); takenOver.delete(id); // the write marked this page as the editor
    await adoptRemote(saved);
    await touchProject(saved.projectId, p.updatedAt);
  }
  /** TASK 1166: does Drive's copy `rec` of design `id` carry ANOTHER page's editor mark that this page has not taken over? */
  const otherEditor = (id, rec) => !!(rec.editor && rec.editor !== editorId && rec.editor !== takenOver.get(id));
  /** TASK 1166: a design just read from Drive that another page is editing: the covering question opens (nothing is written either way until it is answered). */
  const noteEditor = (id, rec) => { if (otherEditor(id, rec)) hold(id, rec, 'editing'); };

  /** TASK 1166: open the ONE question about design `id` (a second conflict on it while one is open adds nothing). */
  function hold(id, rec, kind = 'conflict') {
    if (holds.has(id)) return;
    holds.set(id, { drive: rec, kind });
    if (kind === 'conflict') newer.add(id);
    for (const fn of [...questionListeners]) { try { fn(id); } catch (e) { console.error('a conflict question listener failed', e); } }
  }

  /** Move the pre-474 autosave slot into the design "Untitled" of the default project, once. Nothing is deleted: the slot stays as a backup. */
  async function migrateLegacy(app) {
    if (await adapter.getMeta(LEGACY_MIGRATED)) return;
    const existing = await adapter.listDesigns();
    if (existing.length === 0) {
      const doc = await legacySource();
      if (doc && typeof doc === 'object') {
        const pid = await defaultProjectId({ local: true }); // the old slot is on this device: it stays here (signing in moves nothing)
        const added = await adapter.putDesignIfAbsent({ id: LEGACY_DESIGN_ID, projectId: pid, name: 'Untitled', app: app || null, updatedAt: now(), document: clone(doc) });
        if (added) await adapter.setMetaIfAbsent(CURRENT, LEGACY_DESIGN_ID);
      }
    }
    await adapter.setMeta(LEGACY_MIGRATED, true);
  }

  const store = {
    // ---- designs (what the app opens) ----
    /** The current design's full record (migrating the old slot first), or null when there is none yet. */
    async loadCurrent({ app } = {}) {
      await migrateLegacy(app);
      transientReason = null;
      const id = await adapter.getMeta(CURRENT);
      let d = null, unreadable = false;
      if (id) {
        try { d = await loadDesign(id, { adopt: 'open' }); }
        catch (e) { // on Drive and unreadable right now (signed out, offline, 5xx) with no local copy: TRANSIENT, so the pointer stays
          if (!isRemote(id)) throw e;
          transientReason = driveErrorText(e);
          unreadable = true;
        }
        if (!d && isRemote(id) && !unreadable) { // read fine and it is not there (trashed / deleted) with no local copy: PERMANENT, the pointer is stale
          await adapter.setMeta(CURRENT, null);
          notices.set('', { text: 'The design you had open was removed from Google Drive.' }); notifyLocal();
        }
      }
      await recoverOrphans();
      return d;
    },
    currentId: () => adapter.getMeta(CURRENT),
    /** THE open-tabs working buffer (TASK 624; ONE per origin since TASK 684): what was open (Untitled tabs included), so a refresh
     *  or another app page of the same origin reopens the same tabs. `app` (the reading app) only orders a first-read migration of TASK 624's per-app buffers: its own tabs
     *  come first and its active tab stays active (mergeLegacyBuffers). */
    async readBuffer({ app } = {}) {
      const legacyKeys = adapter.listMetaKeys ? await adapter.listMetaKeys(LEGACY_BUFFER_PREFIX) : [];
      if (!legacyKeys.length) return adapter.getMeta(OPEN_TABS_BUFFER);
      const legacy = [];
      for (const key of legacyKeys) legacy.push({ app: key.slice(LEGACY_BUFFER_PREFIX.length), buffer: await adapter.getMeta(key) });
      const merged = await adapter.updateMeta(OPEN_TABS_BUFFER, (cur) => mergeLegacyBuffers(legacy, app, cur)); // another page migrated first: its tabs stay first
      for (const key of legacyKeys) await adapter.setMeta(key, null); // merged once: the per-app keys are gone, so they can never come back
      return merged;
    },
    /** Read, change and write the buffer in ONE step (fn(stored | null) -> the new buffer | null): two pages writing at the same moment never
     *  interleave a read and a write (document-buffer.js mergeTabBuffers decides what fn keeps). */
    updateBuffer: (fn) => adapter.updateMeta(OPEN_TABS_BUFFER, fn),
    isRemote,
    resolveId: resolveMoved,
    hasPendingDrive: (id) => { id = resolveMoved(id); return !!(id && isRemote(id) && writer.status(id).state === 'failed'); },
    async current() { const id = await adapter.getMeta(CURRENT); return id ? headerOf(id) : null; },
    /** A design record. A plain read adopts nothing (TASK 1171); `show(d)`: the caller loads it into a tab in the same step (loadDesign). */
    async get(id, { show = null } = {}) { return loadDesign(id, { show }); },
    async header(id) { return headerOf(id); },
    /** Designs across ALL projects, newest first, no bodies, each with its projectName. listRecent('shaper') or listRecent({ app, limit }). */
    async listRecent(opts) {
      const { app, limit } = typeof opts === 'string' ? { app: opts } : (opts || {});
      let rows = await adapter.listDesigns();
      if (app) rows = rows.filter((r) => r.app === app);
      rows.sort((a, b) => (b.updatedAt - a.updatedAt) || String(a.id).localeCompare(String(b.id)));
      if (limit) rows = rows.slice(0, limit);
      const names = new Map((await adapter.listProjects()).map((p) => [p.id, p.name]));
      return rows.map((r) => ({ ...r, projectName: names.get(r.projectId) || null }));
    },
    /** The designs of one project, newest first, no bodies. */
    async listDesigns(projectId) {
      const rows = (await adapter.listDesigns()).filter((r) => r.projectId === projectId);
      rows.sort((a, b) => (b.updatedAt - a.updatedAt) || String(a.id).localeCompare(String(b.id)));
      return rows;
    },
    /** Make design `id` current and return its full record (the app loads the document from it). */
    async open(id) {
      answers.delete(resolveMoved(id));
      const d = await loadDesign(id, { adopt: 'open' });
      if (!d) throw gone('design');
      notices.delete(''); await adapter.setMeta(CURRENT, d.id); // d.id differs when a design gone from Drive was saved again under a new id
      changed();
      return d;
    },
    /** Point the current design at `id` without loading it, or at NOTHING (null): what a page shows when it switches tabs or shows an
     *  unsaved Untitled (TASK 558: an Untitled is never stored, so no design is current). */
    async setCurrent(id) { await adapter.setMeta(CURRENT, id || null); changed(); },
    /** A new EMPTY design (or pre-filled when saving an Untitled from the buffer), in `projectId`, which becomes current. */
    async newDesign(name = 'Untitled', { app = null, projectId, document } = {}) { return createDesign(name, { app, projectId, ...(document !== undefined ? { document } : {}) }); },
    /** Copy a design (default: the CURRENT one; a buffer passes the one it is bound to) into a NEW named design on Drive (or in
     *  `projectId`), which becomes current. Also copies its binary attachments when supported. */
    async saveAs(name, { app = null, fromId, projectId } = {}) {
      const id = fromId || (await adapter.getMeta(CURRENT));
      const src = id ? await loadDesign(id) : null;
      const pid = projectId || (src && (!adapter.isRemote || isRemote(src.projectId)) ? src.projectId : undefined);
      const dest = await createDesign(name, { app: app || (src && src.app) || null, document: src ? src.document : emptyDocument(), projectId: pid });
      if (src) await copyAttachments(src.id, dest.id);
      return dest;
    },
    /** Overwrite an existing stored design in place (same file ID) with new document/name/app, clearing any stale local shadow. */
    async overwrite(id, name, { app = null, projectId, document = emptyDocument() } = {}) {
      const n = cleanName(name);
      id = resolveMoved(id);
      const at = now();
      if (isRemote(id)) {
        writer.cancel(id);
        await adapter.setMeta(SHADOW + id, null);
      }
      const run = () => adapter.updateDesign(id, (rec) => (rec
        ? { ...rec, ...(projectId ? { projectId } : {}), name: n, app: app || rec.app, updatedAt: at, document: clone(document) }
        : null));
      let d;
      try {
        d = await (isRemote(id) ? withLock(id, run) : run());
      } catch (e) {
        throw translateOfflineError(e);
      }
      if (!d) throw gone('design');
      if (isRemote(d.id)) { await adoptRemote(d); writer.seed(d.id, d.updatedAt); }
      delete d.version;
      await touchProject(d.projectId, d.updatedAt);
      await adapter.setMeta(CURRENT, d.id);
      changed();
      return clone(d);
    },
    async rename(id, name) {
      const n = cleanName(name);
      id = resolveMoved(id);
      const run = () => adapter.updateDesign(id, (rec) => (rec ? { ...rec, name: n, updatedAt: now() } : null));
      const d = await (isRemote(id) ? withLock(id, run) : run()); // never overlaps an autosave write of the same Drive file
      if (!d) throw gone('design');
      await adoptRemote(d);
      await touchProject(d.projectId, d.updatedAt);
      changed(); return designMeta(d);
    },
    /** Same Drive project (or default Drive project if duplicating a legacy local design), new id, not current. Also copies its attachments. */
    async duplicate(id, name) {
      const d = await loadDesign(id);
      if (!d) throw gone('design');
      const pid = (!adapter.isRemote || isRemote(d.projectId)) ? d.projectId : undefined;
      const dest = await createDesign(name || d.name + ' copy', { app: d.app, document: d.document, projectId: pid, makeCurrent: false });
      await copyAttachments(d.id, dest.id);
      return dest;
    },
    /** Delete a design. Deleting the current one clears the pointer (the app then starts empty). */
    async remove(id) {
      if (isRemote(id)) await forgetRemote(id); // a pending or in-flight write must not bring it back
      await adapter.deleteDesign(id);
      if ((await adapter.getMeta(CURRENT)) === id) await adapter.setMeta(CURRENT, null);
      changed();
    },
    async moveDesign(id, projectId) {
      if (!(await adapter.getProject(projectId))) throw gone('project');
      const at = now();
      id = resolveMoved(id);
      const run = () => adapter.updateDesign(id, (rec) => (rec ? { ...rec, projectId, updatedAt: at } : null));
      const d = await (isRemote(id) ? withLock(id, run) : run()); // never overlaps an autosave write of the same Drive file
      if (!d) throw gone('design');
      await adoptRemote(d);
      await touchProject(projectId, at);
      changed(); return designMeta(d);
    },
    /** AUTOSAVE: write `document` into design `id` (default: the current one; none yet -> a new "Untitled" design in the default
     *  project). Other hosts' sidecars already stored in that design pass through untouched (458). Returns { id }. */
    async save(document, { app = null, id } = {}) {
      let target = id || (await adapter.getMeta(CURRENT));
      while (target && moved.has(target)) target = moved.get(target); // re-created under a new id: a buffer still bound to the old id follows
      if (target && isRemote(target)) { // a design on Drive: keep it here first, write it to Drive THROTTLED (drive-writer.js), report through status()
        if (!bases.has(target) && !adoptTried.has(target)) { // a design moved to Drive by the explicit action: learn its version once; unreadable = the write will keep a copy
          adoptTried.add(target);
          let found = true;
          try { found = !!(await loadDesign(target, { adopt: 'learn' })); } catch (_) { /* unreadable right now: writer handles retry via status() */ }
          if (!found) { // gone from Drive and nothing local: the work goes into a new design (the old id redirects), never back into the deleted one
            const h = headers.get(target);
            const fresh = await createDesign((h && h.name) || 'Untitled', { app, document, projectId: h && h.projectId });
            moved.set(target, fresh.id);
            return { id: fresh.id };
          }
        }
        const at = now();
        // TASK 684 (458 on this device): the write still waiting for Drive may be ANOTHER app's (another app page of this origin a moment ago): its sidecar is kept in this newer one,
        // which replaces it in the queue and in the local copy (the writer keeps only the latest payload)
        const prev = writer.unconfirmed(target) || (await adapter.getMeta(SHADOW + target));
        await writer.queue(target, { app, document: prev && prev.document ? mergeHosts(prev.document, document) : document, updatedAt: at });
        const h = headers.get(target); if (h) headers.set(target, { ...h, app: app || h.app, updatedAt: at });
        return { id: target };
      }
      if (!target) {
        const fresh = await createDesign('Untitled', { app, document, makeCurrent: false });
        if (await adapter.setMetaIfAbsent(CURRENT, fresh.id)) { changed(); return { id: fresh.id }; }
        await adapter.deleteDesign(fresh.id);             // another tab created the first design at the same moment: use theirs
        target = await adapter.getMeta(CURRENT);
      }
      const updatedAt = now();
      let saved = await adapter.updateDesign(target, (rec) => (rec
        ? { ...rec, app: app || rec.app, updatedAt, document: mergeHosts(rec.document, document) }
        : null));
      if (!saved) { // deleted in another tab: keep the work without touching Drive when the existing design is present
        if (!adapter.isRemote) {
          const pid = await resolveProjectId(undefined, { local: true });
          const rec = { id: target, projectId: pid, name: 'Untitled', app, updatedAt, document };
          await adapter.putDesign(rec);
          saved = rec;
        } else {
          const fresh = await createDesign('Untitled', { app, document });
          moved.set(target, fresh.id);
          return { id: fresh.id };
        }
      }
      await touchProject(saved.projectId, updatedAt);
      changed();
      return { id: target };
    },
    /** Write a design to a file through `seam` (default: the browser picker / download). Resolves { name } or null (cancelled). */
    async exportFile(id, seam = browserFileSeam) {
      const target = id || (await adapter.getMeta(CURRENT));
      const d = target ? await loadDesign(target) : null;
      if (!d) throw new Error('There is no design to save.');
      return seam.save(serializeProjectFile({ app: d.app, name: d.name, document: d.document }), projectFileName(d.name));
    },
    /** Read a design file through `seam`, validate it, store it as a NEW design (in `projectId`, default the current project) and
     *  make it current. null = cancelled. Throws ProjectFileError (readable message) for a bad / newer file; nothing is stored then. */
    async importFile(seam = browserFileSeam, { app, projectId } = {}) {
      const file = await seam.open();
      if (!file) return null;
      const parsed = parseProjectFile(file.text);
      return createDesign(parsed.name, { app: parsed.app || app || null, document: parsed.document, projectId });
    },

    // ---- projects (folders) ----
    /** Pinned first, then most recently changed. */
    async listProjects() {
      const rows = await adapter.listProjects();
      rows.sort((a, b) => (Number(!!b.pinned) - Number(!!a.pinned)) || (b.updatedAt - a.updatedAt) || String(a.id).localeCompare(String(b.id)));
      return rows;
    },
    async createProject(name) {
      const n = cleanName(name, 'project');
      let p;
      try {
        p = { id: await newId('p'), name: n, pinned: false, updatedAt: now() };
        await adapter.putProject(p);
      } catch (e) {
        throw translateOfflineError(e);
      }
      changed(); return clone(p);
    },
    async renameProject(id, name) {
      const n = cleanName(name, 'project');
      const p = await adapter.updateProject(id, (rec) => (rec ? { ...rec, name: n, updatedAt: now() } : null));
      if (!p) throw gone('project');
      changed(); return clone(p);
    },
    /** pinned defaults to true; pinProject(id, false) unpins. Pinning does not count as a change to the contents (updatedAt stays). */
    async pinProject(id, pinned = true) {
      const p = await adapter.updateProject(id, (rec) => (rec ? { ...rec, pinned: !!pinned } : null));
      if (!p) throw gone('project');
      changed(); return clone(p);
    },
    /** Delete an EMPTY project. One that still holds designs is refused (move or delete them first): a folder never takes work with it. */
    async removeProject(id) {
      const inside = (await adapter.listDesigns()).filter((d) => d.projectId === id).length;
      if (inside > 0) throw new Error(`This project still holds ${inside} design${inside === 1 ? '' : 's'}. Move or delete them first.`);
      await adapter.deleteProject(id);
      if (isRemote(id)) { // deleted on purpose: whatever this device still keeps for designs of that project is dropped, so nothing recreates them
        const ids = new Set([...headers].filter(([, h]) => h.projectId === id).map(([did]) => did));
        for (const key of await adapter.listMetaKeys(SHADOW)) { const s = await adapter.getMeta(key); if (s && s.projectId === id) ids.add(key.slice(SHADOW.length)); }
        for (const did of ids) await forgetRemote(did);
      }
      changed();
    },

    /** Where design `id` lives and how its last save went: { where: 'drive' | 'device', state: 'saved' | 'saving' | 'failed', at, reason }.
     *  The ONE source of the sidebar status line. */
    status(id) {
      id = resolveMoved(id);
      const n = notices.get(id || '') || notices.get('') || {}; // a one-off explanation (conflicted copy, re-created design)
      const notice = n.text || null, noticeKind = n.kind || 'error';
      if (id && isRemote(id)) return { where: 'drive', ...writer.status(id), projectId: (headers.get(id) || {}).projectId || null, notice, noticeKind };
      return { where: 'device', state: 'saved', at: null, reason: id ? null : transientReason, notice, noticeKind };
    },
    /** fn(id) runs when the Drive copy of design `id` was changed elsewhere and the local edit was kept as a conflicted copy: the buffer
     *  bound to `id` then reloads the Drive version (it must not write its older state over it). Returns an unsubscribe function. */
    subscribeConflict(fn) { conflictListeners.add(fn); return () => conflictListeners.delete(fn); },
    /** TASK 1166: does this page know that Drive holds a newer version of design `id` than the one it shows? (the Refresh button's mark) */
    isNewer: (id) => newer.has(resolveMoved(id)),
    /** TASK 1166: the open questions, [{ id, name }]: designs whose write is held because another device changed them on Drive. */
    questions: () => [...holds].map(([id, h]) => { const mine = writer.unconfirmed(id); return { id, kind: h.kind, name: h.drive.name, driveAt: h.drive.updatedAt, driveApp: h.drive.app || null, localAt: mine ? mine.updatedAt : null }; }),
    /** fn(id) runs when a new question opens. Returns an unsubscribe function. */
    subscribeQuestion(fn) { questionListeners.add(fn); return () => questionListeners.delete(fn); },
    /** TASK 1166: the user's answer. 'overwrite' = his version over Drive's (the base becomes the version he was asked about, then ONE normal write);
     *  'both' = today's conflicted copy (and conflict listeners fire, so the buffer can offer / load Drive's version). Resolves when that write ran. */
    async resolveConflict(id, choice) {
      id = resolveMoved(id);
      const h = holds.get(id);
      if (!h) return;
      if (h.kind !== 'conflict') throw new Error('This question is answered by taking over editing.');
      if (choice !== 'overwrite' && choice !== 'both') throw new Error(`Unknown answer "${choice}".`);
      // every answer is applied against the Drive version it was asked about: the version is read again at this moment, and when it moved since the question opened
      // (the other device saved again, or an answer on another device landed) the question stays open with the NEW version and its times: 'again', nothing written
      const cur = await withLock(id, () => adapter.getDesign(id));
      if (cur && cur.version !== h.drive.version) { holds.set(id, { drive: cur, kind: 'conflict' }); return 'again'; }
      holds.delete(id);
      if (choice === 'overwrite') { await withLock(id, () => setBase(id, h.drive.version, h.drive.document)); notices.delete(id); }
      else answers.set(id, { foreign: h.drive.version, choice });
      writer.release(id);
      await writer.flush(id);
      return 'done';
    },
    /** TASK 1166: the answer to an 'editing' question: this page becomes the editor. It ALWAYS takes effect here (the old holder is never waited for: it may be
     *  offline or gone); the mark on Drive is replaced when Drive can be reached (a failure is thrown, and the write marks it anyway). A write held by the question goes on
     *  (a Drive version that moved meanwhile then asks the conflict question); the caller loads the latest version (the buffer's refreshFromDrive). */
    async takeControl(id) {
      id = resolveMoved(id);
      const h = holds.get(id);
      if (!h || h.kind !== 'editing') return;
      holds.delete(id); notifyLocal();
      takenOver.set(id, h.drive.editor); iEdit.add(id);
      writer.release(id);
      await withLock(id, async () => { if (await adapter.setEditor(id, editorId)) takenOver.delete(id); });
    },
    /** TASK 1166: let go of every design this page marked (the page goes to the background / closes): the mark on Drive is cleared only where it is still this page's. */
    async releaseControl() {
      for (const id of [...iEdit]) {
        iEdit.delete(id);
        await withLock(id, () => adapter.setEditor(id, null, { only: editorId }));
      }
    },
    /** TASK 1166: ask Drive whether design `id` has a version this device did not make: 'same' | 'newer' | 'asked' (a question is open) | 'missing'.
     *  Reads only; the caller flushes its own unsaved edit first (that write raises the question when Drive is newer). */
    async checkDrive(id) {
      id = resolveMoved(id);
      if (!isRemote(id)) return 'same';
      if (holds.has(id)) return 'asked';
      return withLock(id, async () => {
        if (!bases.has(id)) await loadBase(id);
        const rec = await adapter.getDesign(id);
        if (!rec) return 'missing';
        if (otherEditor(id, rec)) { hold(id, rec, 'editing'); return 'asked'; }
        if (driveIsOurs(id, rec)) return 'same';
        newer.add(id); return 'newer';
      });
    },
    /** TASK 1166: a one-line note in the status line of design `id` ('info' | 'error'); the next save of that design clears an 'info' one. */
    setNotice(id, text, kind = 'info') { notices.set(resolveMoved(id), { text, kind }); notifyLocal(); },
    /** Write the pending Drive writes NOW (one design, or all): before an action that reads Drive, and when the tab goes hidden / closes. */
    async flushDrive(id) { await writer.flush(resolveMoved(id)); },

    /** Optional binary attachments (TASK 1206): named Blobs stored alongside a design (Drive / Memory; absent on IndexedDB). */
    supportsAttachments(id) {
      return id === undefined ? adapterSupportsAttachments(undefined) : adapterSupportsAttachments(resolveMoved(id));
    },
    async putAttachment(id, name, blob) {
      id = resolveMoved(id);
      if (!adapterSupportsAttachments(id)) throw new Error('This storage does not support design attachments.');
      const run = () => adapter.putAttachment(id, name, blob);
      try { return await (isRemote(id) ? withLock(id, run) : run()); } catch (e) { throw translateOfflineError(e); }
    },
    async getAttachment(id, name) {
      id = resolveMoved(id);
      if (!adapterSupportsAttachments(id)) return null;
      const run = () => adapter.getAttachment(id, name);
      try { return await (isRemote(id) ? withLock(id, run) : run()); } catch (e) { throw translateOfflineError(e); }
    },
    async listAttachments(id) {
      id = resolveMoved(id);
      if (!adapterSupportsAttachments(id)) return [];
      const run = () => adapter.listAttachments(id);
      try { return await (isRemote(id) ? withLock(id, run) : run()); } catch (e) { throw translateOfflineError(e); }
    },
    async deleteAttachment(id, name) {
      id = resolveMoved(id);
      if (!adapterSupportsAttachments(id) || typeof adapter.deleteAttachment !== 'function') return;
      const run = () => adapter.deleteAttachment(id, name);
      try { await (isRemote(id) ? withLock(id, run) : run()); } catch (e) { throw translateOfflineError(e); }
    },

    /** fn() runs after any change to the projects, designs or the current pointer, in this tab and (BroadcastChannel) in other tabs. */
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
  // The explicit CLOUD actions of an adapter that has them (the router): signing in never calls these; the user's choice does.
  if (adapter.cloud) {
    const c = adapter.cloud;
    store.cloud = {
      isEnabled: () => c.isEnabled(),
      enable: async () => { await c.enable(); changed(); },
      disable: async () => { await c.disable(); changed(); },
      lastError: () => c.lastError(),
      refresh: async () => { const moved = await c.refresh(); if (moved) changed(); return moved; },
      moveProjectToDrive: async (id) => { const r = await c.moveProjectToDrive(id); changed(); return r; },
      checkConnection: (onStep) => c.checkConnection(onStep),
      settingsFile: c.settingsFile, // TASK 773: the user's settings file on Drive (read / write), used only by #ui/cloud/settings-sync.js; not a design, never listed
      plotFile: c.plotFile, // TASK 1192: Pen Plotter's plot file on Drive ("Sketch Studio/Plot files/<name>.svg"), used only by Pen Plotter; not a design, never listed
    };
  }
  return store;
}
