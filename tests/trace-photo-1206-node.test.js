// tests/trace-photo-1206-node.test.js — TASK 1206: optional design attachments on Memory, Drive (fake + uploadType=resumable),
// and Router adapters; >5 MB binary upload; delete-with-design, Save as & duplicate copies; autosave never re-uploading unchanged
// attachments; other-host preservation; trace-session / trace-sidecar restore; and Save as > Local honest photo note.
import assert from 'node:assert';
import { Window } from 'happy-dom';
import { createFakeDrive } from './harness/fake-drive.js';
import { createDriveAdapter } from '../packages/ui/cloud/drive-adapter.js';
import { createRouterAdapter } from '../packages/ui/cloud/router-adapter.js';
import { createProjectStore, createMemoryAdapter, emptyDocument } from '../packages/ui/project-store-core.js';
import { createDocumentBuffer } from '../packages/ui/document-buffer-core.js';
import { createSketchState } from '../packages/core/sketch-state.js';
import { createEngine } from '../packages/core/constraint-solver.js';
import { createTraceSidecar, PHOTO_ATTACHMENT, MASK_ATTACHMENT } from '../apps/trace/src/trace-sidecar.js';
import { createTraceSession } from '../apps/trace/src/trace-session.js';
import { openFileDialog } from '../packages/ui/file-dialog.js';

let clock = 10000;
const now = () => ++clock;
const accountFor = (drive) => ({
  authedFetch: (url, opts = {}) =>
    drive.fetch(url, { ...opts, headers: { Authorization: 'Bearer ' + drive.token, ...(opts.headers || {}) } }),
});
const makeBytes = (len, seed = 7) => {
  const arr = new Uint8Array(len);
  // Start with JPEG SOI/APP0 binary magic (non-UTF-8 bytes) so any text corruption fails immediately.
  if (len >= 4) { arr[0] = 0xff; arr[1] = 0xd8; arr[2] = 0xff; arr[3] = 0xe0; }
  for (let i = 4; i < len; i++) arr[i] = (i * 31 + seed) & 0xff;
  return arr;
};
const blobBytes = async (blob) => new Uint8Array(await blob.arrayBuffer());
const bytesEqual = (a, b) => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};
const countResumablePuts = (drive) =>
  drive.calls.filter((c) => c.method === 'PUT' && c.path.startsWith('/upload/drive/v3/files')).length;

// ── 1. Memory adapter attachments: put / get / list / delete / saveAs / duplicate / deleteDesign ────────────────
{
  const adapter = createMemoryAdapter();
  const store = createProjectStore({ adapter, now, channel: null });
  assert.strictEqual(store.supportsAttachments(), true, 'memory store supports attachments');

  const d1 = await store.newDesign('MemTrace', { app: 'trace' });
  const photoBytes = makeBytes(2048, 11);
  const maskBytes = makeBytes(512, 23);
  await store.putAttachment(d1.id, 'photo', new Blob([photoBytes], { type: 'image/jpeg' }));
  await store.putAttachment(d1.id, 'mask', new Blob([maskBytes], { type: 'image/png' }));

  assert.deepStrictEqual(await store.listAttachments(d1.id), ['mask', 'photo']);
  const gotPhoto = await store.getAttachment(d1.id, 'photo');
  assert.strictEqual(gotPhoto.type, 'image/jpeg');
  assert.ok(bytesEqual(await blobBytes(gotPhoto), photoBytes), 'memory photo bytes round-trip exactly');

  // saveAs copies attachments
  const d2 = await store.saveAs('MemTrace Copy', { fromId: d1.id });
  assert.deepStrictEqual(await store.listAttachments(d2.id), ['mask', 'photo']);
  assert.ok(bytesEqual(await blobBytes(await store.getAttachment(d2.id, 'photo')), photoBytes), 'saveAs copies photo');
  assert.ok(bytesEqual(await blobBytes(await store.getAttachment(d2.id, 'mask')), maskBytes), 'saveAs copies mask');

  // duplicate copies attachments
  const d3 = await store.duplicate(d1.id);
  assert.deepStrictEqual(await store.listAttachments(d3.id), ['mask', 'photo']);

  // deleteAttachment deletes one
  await store.deleteAttachment(d2.id, 'mask');
  assert.deepStrictEqual(await store.listAttachments(d2.id), ['photo']);
  assert.strictEqual(await store.getAttachment(d2.id, 'mask'), null);

  // deleteDesign removes all its attachments without touching copies
  await store.remove(d1.id);
  assert.deepStrictEqual(await store.listAttachments(d1.id), []);
  assert.strictEqual(await store.getAttachment(d1.id, 'photo'), null);
  assert.deepStrictEqual(await store.listAttachments(d2.id), ['photo'], 'copy keeps its attachment');
  assert.deepStrictEqual(await store.listAttachments(d3.id), ['mask', 'photo'], 'duplicate keeps its attachments');
  console.log('PASS 1: memory adapter attachments CRUD, saveAs/duplicate copy, delete-with-design');
}

// ── 2. Drive adapter (fake) attachments: resumable upload, >5 MB binary photo, folder/listing/move/trash ───────
{
  const drive = createFakeDrive();
  const adapter = createDriveAdapter({ account: accountFor(drive), meta: createMemoryAdapter() });
  const store = createProjectStore({ adapter, now, channel: null });

  const projA = await store.createProject('Studio A');
  const projB = await store.createProject('Studio B');
  const d1 = await store.newDesign('Photo 1206', { app: 'trace', projectId: projA.id });

  // Existing design creation still uses multipart, untouched
  assert.ok(
    drive.calls.some((c) => c.method === 'POST' && c.path === '/upload/drive/v3/files' && c.search.includes('uploadType=multipart')),
    'design JSON still uses multipart upload'
  );

  // Upload a >5 MB phone photo (5.5 MiB = 5,767,168 bytes) + PNG mask via uploadType=resumable
  const BIG_SIZE = Math.round(5.5 * 1024 * 1024);
  const bigPhoto = makeBytes(BIG_SIZE, 42);
  const maskBytes = makeBytes(4096, 99);
  await store.putAttachment(d1.id, 'photo', new Blob([bigPhoto], { type: 'image/jpeg' }));
  await store.putAttachment(d1.id, 'mask', new Blob([maskBytes], { type: 'image/png' }));

  assert.strictEqual(countResumablePuts(drive), 2, 'photo and mask uploaded via resumable PUT');
  assert.ok(
    drive.calls.some((c) => c.method === 'POST' && c.search.includes('uploadType=resumable')),
    'Drive attachment create initiates uploadType=resumable'
  );

  // Attachments sit in the design's project folder and never pollute listDesigns / listProjects
  assert.deepStrictEqual((await store.listDesigns(projA.id)).map((x) => x.id), [d1.id], 'attachments excluded from listDesigns');
  assert.strictEqual((await store.listProjects()).length, 2, 'attachments excluded from listProjects');
  const attFiles = [...drive.files.values()].filter((f) => f.appProperties && f.appProperties.skKind === 'attachment' && !f.trashed);
  assert.strictEqual(attFiles.length, 2, '2 attachment files stored in Drive');
  assert.ok(attFiles.every((f) => f.parents[0] === projA.id), 'attachment files live in design project folder');

  // Read back >5 MB photo byte-identical
  const backBig = await store.getAttachment(d1.id, 'photo');
  assert.strictEqual(backBig.type, 'image/jpeg');
  assert.strictEqual(backBig.size, BIG_SIZE, '>5 MB photo keeps exact size without resize/re-encode');
  assert.ok(bytesEqual(await blobBytes(backBig), bigPhoto), '>5 MB photo bytes round-trip identically');

  // Overwriting an existing attachment updates it via resumable PATCH without creating a duplicate file
  const mask2 = makeBytes(1024, 55);
  await store.putAttachment(d1.id, 'mask', new Blob([mask2], { type: 'image/png' }));
  assert.ok(
    drive.calls.some((c) => c.method === 'PATCH' && c.path.startsWith('/upload/drive/v3/files/') && c.search.includes('uploadType=resumable')),
    'attachment update uses resumable PATCH'
  );
  const attFilesAfterPatch = [...drive.files.values()].filter((f) => f.appProperties && f.appProperties.skKind === 'attachment' && !f.trashed);
  assert.strictEqual(attFilesAfterPatch.length, 2, 'updating mask replaces in place, no duplicate attachment file');
  assert.ok(bytesEqual(await blobBytes(await store.getAttachment(d1.id, 'mask')), mask2), 'updated mask bytes match');

  // Moving design to another project folder moves its attachments too
  await store.moveDesign(d1.id, projB.id);
  const movedAtts = [...drive.files.values()].filter((f) => f.appProperties && f.appProperties.skDesign === d1.id && !f.trashed);
  assert.ok(movedAtts.every((f) => f.parents[0] === projB.id), 'attachments move with their design to projB');

  // Other host (SketchStudio) saving geometry keeps hosts.trace and never touches attachments
  const putsBeforeOtherHost = countResumablePuts(drive);
  await store.save({ ...emptyDocument(), hosts: { trace: { imageName: 'cat', params: { colorMode: 'color', colors: 6 }, colorMerges: [], attachments: { photo: 'photo', mask: 'mask' } } } }, { id: d1.id, app: 'trace' });
  await store.save({ ...emptyDocument(), geometry: { joints: [['j1', { x: 10, y: 20 }]], shapes: [], constraints: [] }, hosts: {} }, { id: d1.id, app: 'sketchstudio' });
  assert.strictEqual(countResumablePuts(drive), putsBeforeOtherHost, 'other-host save does zero attachment uploads');
  const afterStudio = await store.get(d1.id);
  assert.deepStrictEqual(afterStudio.document.hosts.trace.attachments, { photo: 'photo', mask: 'mask' }, 'SketchStudio save keeps hosts.trace.attachments');
  assert.deepStrictEqual(await store.listAttachments(d1.id), ['mask', 'photo'], 'SketchStudio save keeps attachments intact');

  // Save as copies attachments on Drive
  const dCopy = await store.saveAs('Photo 1206 Copy', { fromId: d1.id });
  assert.deepStrictEqual(await store.listAttachments(dCopy.id), ['mask', 'photo']);
  assert.strictEqual((await store.getAttachment(dCopy.id, 'photo')).size, BIG_SIZE, 'Save as copied >5 MB photo');

  // Deleting original trashes original's attachments, keeps copy's attachments
  await store.remove(d1.id);
  const origAtts = [...drive.files.values()].filter((f) => f.appProperties && f.appProperties.skDesign === d1.id);
  assert.strictEqual(origAtts.length, 2);
  assert.ok(origAtts.every((f) => f.trashed), 'deleteDesign trashes all design attachments');
  assert.deepStrictEqual(await store.listAttachments(dCopy.id), ['mask', 'photo'], 'copy keeps its own attachments');
  console.log('PASS 2: Drive adapter resumable upload (>5 MB), folder move, other-host preservation, Save as copy, delete trash');
}

// ── 3. Router adapter: Drive supports attachments, local IDB does not; optional capability fallback ─────────────
{
  const drive = createFakeDrive();
  // Local adapter WITHOUT attachment methods (matches createIdbAdapter)
  const mem = createMemoryAdapter();
  const idbLike = { ...mem };
  delete idbLike.putAttachment;
  delete idbLike.getAttachment;
  delete idbLike.listAttachments;
  delete idbLike.deleteAttachment;

  const remote = createDriveAdapter({ account: accountFor(drive), meta: idbLike });
  const router = createRouterAdapter({ local: idbLike, getRemote: () => remote, signedIn: () => true });
  const store = createProjectStore({ adapter: router, now, channel: null });

  await idbLike.putProject({ id: 'lp1', name: 'Legacy', pinned: false, updatedAt: 100 });
  await idbLike.putDesign({ id: 'ld1', projectId: 'lp1', name: 'Old', app: 'trace', updatedAt: 100, document: emptyDocument() });

  assert.strictEqual(store.supportsAttachments('ld1'), false, 'local design reports supportsAttachments=false');
  assert.strictEqual(await store.getAttachment('ld1', 'photo'), null);
  assert.deepStrictEqual(await store.listAttachments('ld1'), []);
  await assert.rejects(() => store.putAttachment('ld1', 'photo', new Blob(['x'])), /only supported on Google Drive|does not support/);

  const dd = await store.newDesign('CloudTrace', { app: 'trace' });
  assert.strictEqual(store.supportsAttachments(dd.id), true, 'Drive design reports supportsAttachments=true');
  const sample = makeBytes(512, 5);
  await store.putAttachment(dd.id, 'photo', new Blob([sample], { type: 'image/png' }));
  assert.deepStrictEqual(await store.listAttachments(dd.id), ['photo']);
  assert.ok(bytesEqual(await blobBytes(await store.getAttachment(dd.id, 'photo')), sample));

  // Store on an adapter that lacks attachments completely notifies onUnsupported once without throwing
  const noAttachStore = createProjectStore({ adapter: idbLike, now, channel: null, idFn: () => 'na1' });
  assert.strictEqual(noAttachStore.supportsAttachments(), false);
  const engine = createEngine(null); engine.init();
  const st = createSketchState(engine, { x: 0, y: 0, w: 100, h: 80 });
  let unsupportedCount = 0;
  const buf = createDocumentBuffer({
    state: st, app: 'trace', hostName: 'trace',
    getHostData: () => ({ imageName: 'x', params: {}, colorMerges: [], attachments: { photo: 'photo' } }),
    attachments: {
      list: () => [{ name: 'photo', rev: 1, getBlob: () => new Blob([sample], { type: 'image/png' }) }],
      onUnsupported: () => { unsupportedCount++; },
    },
    store: noAttachStore, pollMs: 1e9, doc: null, win: null,
  });
  await buf.restore();
  await buf.saveAs('NoAttach');
  await buf.flush();
  assert.strictEqual(unsupportedCount, 1, 'adapter without attachments warns once and still saves document');
  console.log('PASS 3: Router adapter (Drive=true, local=false) + graceful optional capability fallback');
}

// ── 4. Autosave NEVER rewrites an unchanged photo/mask (upload count verified on fake Drive) ────────────────────
{
  const drive = createFakeDrive();
  const local = createMemoryAdapter();
  const remote = createDriveAdapter({ account: accountFor(drive), meta: local });
  const router = createRouterAdapter({ local, getRemote: () => remote, signedIn: () => true });
  const store = createProjectStore({ adapter: router, now, channel: null, driveWrites: { intervalMs: 0 } });

  const engine = createEngine(null); engine.init();
  const st = createSketchState(engine, { x: 0, y: 0, w: 100, h: 80 });
  const sidecar = createTraceSidecar();
  const photoBlob = new Blob([makeBytes(3000, 1)], { type: 'image/jpeg' });
  let maskBlob = new Blob([makeBytes(800, 2)], { type: 'image/png' });
  let photoRev = 1;
  let maskRev = 1;
  sidecar.setImageName('flower');
  sidecar.setParams({ colorMode: 'color', colors: 6 });
  sidecar.setAttachments({ photo: PHOTO_ATTACHMENT, mask: MASK_ATTACHMENT });

  const buf = createDocumentBuffer({
    state: st, app: 'trace', hostName: 'trace',
    getHostData: sidecar.getHostData,
    hostRevision: sidecar.revision,
    attachments: {
      list: () => [
        ...(photoRev != null ? [{ name: PHOTO_ATTACHMENT, rev: photoRev, getBlob: () => photoBlob }] : []),
        ...(maskRev != null ? [{ name: MASK_ATTACHMENT, rev: maskRev, getBlob: () => maskBlob }] : []),
      ],
    },
    store, pollMs: 1e9, doc: null, win: null,
  });
  await buf.restore();

  // First Save as: uploads photo + mask ONCE (2 resumable PUTs)
  const saved = await buf.saveAs('Flower Trace');
  assert.strictEqual(countResumablePuts(drive), 2, 'initial Save as uploads photo + mask once');

  // Autosave after changing colours/merges ONLY: 0 attachment uploads
  sidecar.setParams({ colors: 8 });
  sidecar.setColorMerges([{ target: '#ff0000', members: ['#ff0000', '#ee1111'] }]);
  await buf.flush();
  sidecar.setParams({ threshold: 100 });
  await buf.flush();
  assert.strictEqual(countResumablePuts(drive), 2, 'autosave of settings/merges does ZERO attachment re-uploads');

  // Edit mask ONLY: uploads ONLY mask (1 new resumable PUT, photo NOT re-uploaded)
  maskBlob = new Blob([makeBytes(900, 3)], { type: 'image/png' });
  maskRev = 2;
  await buf.flush();
  assert.strictEqual(countResumablePuts(drive), 3, 'editing mask uploads ONLY the mask (total 3 PUTs)');

  // Save as copy: copies photo + mask on Drive (2 PUTs for copy), then subsequent flush does 0 PUTs
  const copy = await buf.saveAs('Flower Copy');
  const putsAfterCopy = countResumablePuts(drive);
  assert.strictEqual(putsAfterCopy, 5, 'Save as copied photo + mask to new design');
  sidecar.setParams({ blur: 2 });
  await buf.flush();
  assert.strictEqual(countResumablePuts(drive), putsAfterCopy, 'autosave on Save as copy does ZERO attachment re-uploads');
  assert.deepStrictEqual(await store.listAttachments(copy.id), ['mask', 'photo']);

  // Clear mask: deletes mask attachment, 0 new PUTs
  maskRev = null;
  sidecar.setAttachments({ photo: PHOTO_ATTACHMENT });
  await buf.flush();
  assert.strictEqual(countResumablePuts(drive), putsAfterCopy, 'clearing mask deletes it without uploading');
  assert.deepStrictEqual(await store.listAttachments(copy.id), ['photo']);
  assert.deepStrictEqual(await store.listAttachments(saved.id), ['mask', 'photo'], 'original kept its mask');
  console.log('PASS 4: autosave never rewrites unchanged photo/mask; edits upload only what changed');
}

// ── 5. trace-session restore from store attachments + trace-sidecar + open-tabs buffer stays photo-free ─────────
{
  const sidecar = createTraceSidecar();
  assert.strictEqual('attachments' in sidecar.getHostData(), false, 'sidecar omits attachments when no photo loaded');
  const rev0 = sidecar.revision();
  sidecar.setAttachments({ photo: PHOTO_ATTACHMENT });
  assert.notStrictEqual(sidecar.revision(), rev0, 'setting attachments bumps sidecar revision');
  assert.deepStrictEqual(sidecar.getHostData().attachments, { photo: 'photo' });

  const photoBlob = new Blob([makeBytes(1200, 17)], { type: 'image/jpeg' });
  const maskBlob = new Blob([makeBytes(300, 29)], { type: 'image/png' });
  const state = { imageCanvas: null, imageBlob: null, imageW: 0, imageH: 0, imageName: 'trace', svgString: null, rawSvgString: null, palette: [], params: { colorMode: 'color', colors: 6 }, photoRev: 'loaded', maskRev: 'loaded' };
  let restoredMask = null, traced = 0, noPhoto = 0;
  const preview = {
    getMask: () => restoredMask,
    setMask: (m) => { restoredMask = m; },
    clear: () => { restoredMask = null; },
    setImage: () => {},
    setSVG: () => {},
    showTracing: () => {},
    updateThresholdOverlay: () => {},
  };
  const scale = { getState: () => ({ mode: 'global', unit: 'mm', globalWidth: '' }), setState: () => {}, setImageSize: () => {} };
  const session = createTraceSession({
    state, preview, scale,
    getAttachment: async (id, name) => (id === 'drive:d1' && name === 'photo' ? photoBlob : id === 'drive:d1' && name === 'mask' ? maskBlob : null),
    codec: {
      decode: async (b) => ({ canvas: { bytes: b.size }, width: 480, height: 320 }),
      encode: async () => maskBlob,
    },
    ui: {
      cancelTrace: () => {},
      showPhotoUi: () => {},
      fallbackName: () => 'cat',
      onNoPhoto: () => { noPhoto++; },
      onDecodeError: (e) => { throw e; },
      onPhotoRestored: () => { traced++; },
    },
  });

  session.restore(undefined, { designId: 'drive:d1', hosts: { trace: { imageName: 'cat', attachments: { photo: 'photo', mask: 'mask' } } }, reason: 'open' });
  await new Promise((r) => setTimeout(r, 20));
  assert.strictEqual(noPhoto, 0, 'onNoPhoto not called when design has stored photo');
  assert.strictEqual(state.imageBlob, photoBlob, 'original compressed photo Blob restored');
  assert.strictEqual(state.imageW, 480);
  assert.strictEqual(state.imageH, 320);
  assert.deepStrictEqual(restoredMask, { bytes: 300 }, 'mask PNG decoded and applied');
  assert.strictEqual(traced, 1, 'onPhotoRestored triggers re-trace');

  // TASK 684: stored() for open-tabs buffer still drops photo & mask
  const cap = session.capture();
  const bufForm = session.stored(cap);
  assert.strictEqual(bufForm.blob, null, 'open-tabs buffer never stores photo');
  assert.strictEqual(bufForm.maskBlob, null, 'open-tabs buffer never stores mask');
  console.log('PASS 5: trace-sidecar + trace-session restore from store attachments + TASK 684 buffer rule kept');
}

// ── 6. Save as > Local honest hint line: shown ONLY when Trace has a photo, hidden otherwise ───────────────────
{
  const win = new Window({ url: 'http://localhost/' });
  globalThis.window = win;
  globalThis.document = win.document;
  globalThis.HTMLElement = win.HTMLElement;
  const NOTE = 'A file on this device keeps the trace settings and colours, not the photo. Save to Google Drive to keep the photo.';

  // With photo note (Trace with photo)
  const p1 = openFileDialog({ mode: 'save', name: 'Photo 1206', driveReady: () => false, localNote: NOTE, onSave: async () => null });
  const noteEl1 = document.querySelector('[data-fd-panel="local"] [data-fd="local-note"]');
  assert.ok(noteEl1, 'Local panel shows local-note when localNote is supplied');
  assert.strictEqual(noteEl1.textContent, NOTE);
  assert.ok(noteEl1.classList.contains('sk-fd-line'), 'uses existing dialog hint styling (.sk-fd-line)');
  document.querySelector('[data-choice="__cancel"]').click();
  await p1;

  // Without photo note (Trace without photo, or SketchStudio / Shaper / Pen Plotter)
  const p2 = openFileDialog({ mode: 'save', name: 'NoPhoto', driveReady: () => false, localNote: null, onSave: async () => null });
  const noteEl2 = document.querySelector('[data-fd-panel="local"] [data-fd="local-note"]');
  assert.strictEqual(noteEl2, null, 'Local panel has NO photo note when localNote is null');
  assert.ok(!document.querySelector('[data-fd-panel="local"]').textContent.includes('not the photo'));
  document.querySelector('[data-choice="__cancel"]').click();
  await p2;
  win.close();
  console.log('PASS 6: Save as > Local honest photo note shown only when Trace has a photo');
}

console.log('trace-photo-1206-node: ALL PASSED');
process.exit(0);
