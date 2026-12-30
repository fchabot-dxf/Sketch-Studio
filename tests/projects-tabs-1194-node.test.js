// tests/projects-tabs-1194-node.test.js — TASK 1194: Projects modal "Google Drive | Local" tabs (reusing file-dialog.js).
// Verifies:
//   1. Shared helpers exported from file-dialog.js and reused in project-manager.js (no duplicated tab labels/markup).
//   2. Tab choice follows initialFileDialogTab + FILE_DIALOG_TAB_SETTING (last used on this device, else Drive when signed in, Local when out).
//   3. Drive vs Local filtering using the REAL store (createProjectStore + createRouterAdapter + createDriveAdapter + createFakeDrive):
//      Drive tab shows "Signed in as <name or email>" and only Drive projects/designs; Local tab shows only local projects/designs + "Open from file".
//   4. Signed-out Drive tab shows the shared sign-in line + "Sign in with Google" button (called synchronously on click) and re-renders on sign-in state change.
//   5. Fusion panel / memory store (no store.cloud): shows no Google Drive tab and displays local/memory projects & designs directly.
import './helpers/no-network.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';
import { createFakeDrive } from './harness/fake-drive.js';
import { createDriveAdapter } from '../packages/ui/cloud/drive-adapter.js';
import { createRouterAdapter } from '../packages/ui/cloud/router-adapter.js';
import { createProjectStore, createMemoryAdapter } from '../packages/ui/project-store-core.js';
import { createProjectActions } from '../packages/ui/project-actions.js';
import {
  FILE_DIALOG_TABS,
  FILE_DIALOG_TAB_SETTING,
  initialFileDialogTab,
  createFileDialogTabs,
  createDriveSignInBlock,
  DRIVE_SIGN_IN_LINE,
} from '../packages/ui/file-dialog.js';
import { openProjectManager } from '../packages/ui/project-manager.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };

// Minimal happy-dom globals for project-manager.js + file-dialog.js
const win = new Window({ url: 'http://127.0.0.1/' });
globalThis.window = win;
globalThis.document = win.document;
globalThis.CSS = { escape: (s) => String(s).replace(/([^\w-])/g, '\\$1') };
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

const makeSettings = (init = {}) => {
  const map = new Map(Object.entries(init));
  return {
    get: (k) => map.get(k),
    set: (k, v) => { map.set(k, v); },
  };
};

// ── 1. Shared helpers declared once in file-dialog.js and reused by project-manager.js ──
eq(typeof createFileDialogTabs, 'function', '1: file-dialog.js exports createFileDialogTabs');
eq(typeof createDriveSignInBlock, 'function', '1: file-dialog.js exports createDriveSignInBlock');
ok(DRIVE_SIGN_IN_LINE && DRIVE_SIGN_IN_LINE.open && DRIVE_SIGN_IN_LINE.save, '1: file-dialog.js exports DRIVE_SIGN_IN_LINE');
const pmSrc = fs.readFileSync(path.join(REPO, 'packages/ui/project-manager.js'), 'utf8');
ok(pmSrc.includes('createFileDialogTabs') && pmSrc.includes('initialFileDialogTab') && pmSrc.includes('FILE_DIALOG_TAB_SETTING'), '1: project-manager.js reuses file-dialog tab helpers');
ok(pmSrc.includes('createDriveSignInBlock'), '1: project-manager.js reuses file-dialog sign-in block');
ok(!pmSrc.includes("'Google Drive'") || pmSrc.indexOf("label: 'Google Drive'") === -1, '1: project-manager.js does not duplicate FILE_DIALOG_TABS labels');

// ── Real store setup: 1 local project + 1 local design, 1 Drive project + 1 Drive design ──
let nowVal = 100000;
const drive = createFakeDrive();
const local = createMemoryAdapter();
let signedIn = true;
let userInfoObj = { name: 'Ada Lovelace', email: 'ada@example.com', picture: '', initials: 'AL' };
const acctSubs = new Set();
let signInSyncCalls = 0;
const account = {
  state: () => ({ signedIn, lapsed: false }),
  subscribe: (fn) => { acctSubs.add(fn); return () => acctSubs.delete(fn); },
  userInfo: async () => userInfoObj,
  signIn() {
    signInSyncCalls++;
    signedIn = true;
    acctSubs.forEach((fn) => fn());
    return Promise.resolve();
  },
  signOut() {
    signedIn = false;
    acctSubs.forEach((fn) => fn());
    return Promise.resolve();
  },
  authedFetch: (url, opts = {}) => drive.fetch(url, { ...opts, headers: { Authorization: 'Bearer ' + drive.token, ...(opts.headers || {}) } }),
};
const remote = createDriveAdapter({ account, meta: local });
const router = createRouterAdapter({ local, getRemote: () => remote, signedIn: () => signedIn, subscribeSignIn: account.subscribe });
const store = createProjectStore({ adapter: router, legacySource: async () => null, now: () => ++nowVal, channel: null });

// Seed legacy local project + design directly in local adapter (exact real router-adapter shape)
await local.putProject({ id: 'p_local_1', name: 'Local Shop', pinned: false, updatedAt: ++nowVal });
await local.putDesign({ id: 'd_local_1', projectId: 'p_local_1', name: 'Local Jig', app: 'penplotter', updatedAt: ++nowVal, document: { version: 3, geometry: { joints: [], shapes: [], constraints: [] }, hosts: {} } });

// Seed Drive project + design via store while signed in
const driveProj = await store.createProject('Drive Studio');
const driveDes = await store.newDesign('Drive Bracket', { app: 'penplotter', projectId: driveProj.id });
await store.save({ version: 3, geometry: { joints: [], shapes: [], constraints: [] }, hosts: {} }, { id: driveDes.id, app: 'penplotter' });
await store.flushDrive();
ok(store.isRemote(driveProj.id) && store.isRemote(driveDes.id), 'seed: Drive items carry real drive: ids');
ok(!store.isRemote('p_local_1') && !store.isRemote('d_local_1'), 'seed: local items are non-remote');

const actions = createProjectActions({ store, getBuffer: () => null, account });
const toolbar = actions.toolbarItems();

const q = (sel) => document.querySelector(sel);
const qa = (sel) => [...document.querySelectorAll(sel)];
const projectNames = () => qa('.sk-pm-side [data-project]').map((n) => n.textContent);
const tileNames = () => qa('.sk-pm-tile [data-name]').map((n) => n.textContent);

// ── 2. Signed OUT, no saved tab -> opens on Local tab; Drive tab shows sign-in button & re-renders on sign-in ──
{
  signedIn = false;
  const settings = makeSettings();
  const pm = openProjectManager({ store, actions, toolbar, account, settings });
  await tick(40);

  const tabs = qa('.sk-pm [role="tab"]');
  eq(tabs.map((b) => [b.dataset.fdTab, b.textContent]), FILE_DIALOG_TABS.map((t) => [t.id, t.label]), '2a: Projects modal renders the shared Google Drive | Local tabs');
  eq(q('.sk-pm [data-fd-tab="local"]').getAttribute('aria-selected'), 'true', '2a: signed out defaults to Local tab');
  eq(q('.sk-pm [data-fd-tab="drive"]').getAttribute('aria-selected'), 'false', '2a: Drive tab unselected');
  eq(q('.sk-pm [data-pm="account"]').hidden, true, '2a: Local tab hides Signed in as line');
  eq(q('.sk-pm [data-pm="open-file"]').hidden, false, '2a: Local tab shows Open from file');
  eq(projectNames(), ['Local Shop'], '2a: Local tab lists only local projects');
  eq(tileNames(), ['Local Jig'], '2a: Local tab Recent lists only local designs');

  // Switch to Drive tab while signed out -> remembers 'drive', shows shared sign-in line + button
  q('.sk-pm [data-fd-tab="drive"]').click();
  await tick(40);
  eq(settings.get(FILE_DIALOG_TAB_SETTING), 'drive', '2b: clicking Drive tab persists FILE_DIALOG_TAB_SETTING');
  eq(q('.sk-pm [data-fd-tab="drive"]').getAttribute('aria-selected'), 'true', '2b: Drive tab active');
  eq(q('.sk-pm .sk-pm-body').hidden, true, '2b: signed-out Drive tab hides panes');
  eq(q('.sk-pm .sk-pm-bar').hidden, true, '2b: signed-out Drive tab hides toolbar');
  const signInWrap = q('.sk-pm [data-pm="drive-signin"]');
  eq(signInWrap.hidden, false, '2b: signed-out Drive tab shows sign-in block');
  ok(signInWrap.textContent.includes(DRIVE_SIGN_IN_LINE.open), '2b: uses the shared sign-in line from file-dialog.js');
  const signInBtn = signInWrap.querySelector('[data-fd="sign-in"]');
  ok(signInBtn && signInBtn.textContent === 'Sign in with Google', '2b: shows Sign in with Google button');

  // Click Sign in with Google -> calls account.signIn() synchronously and re-renders Drive tab automatically
  const beforeCalls = signInSyncCalls;
  signInBtn.click();
  eq(signInSyncCalls, beforeCalls + 1, '2c: signIn() called synchronously inside button click');
  await tick(50);
  eq(signInWrap.hidden, true, '2c: after sign-in, sign-in block hides');
  eq(q('.sk-pm .sk-pm-body').hidden, false, '2c: after sign-in, Drive panes show');
  eq(q('.sk-pm [data-pm="account"]').hidden, false, '2c: Signed in as line visible');
  eq(q('.sk-pm [data-pm="account"]').textContent, 'Signed in as Ada Lovelace', '2c: shows user name from account.userInfo()');
  eq(q('.sk-pm [data-pm="open-file"]').hidden, true, '2c: Drive tab hides Open from file');
  eq(projectNames(), ['Drive Studio'], '2c: Drive tab lists only Drive projects');
  eq(tileNames(), ['Drive Bracket'], '2c: Drive tab Recent lists only Drive designs');

  // Clicking into Drive Studio shows only Drive Bracket
  q('.sk-pm-side [data-project]').closest('.sk-pm-rowbtn').click();
  await tick(40);
  eq(tileNames(), ['Drive Bracket'], '2c: Drive project shows its Drive design');

  // Search filters inside active tab
  const search = q('.sk-pm [data-pm="search"]');
  search.value = 'Jig';
  search.dispatchEvent(new win.Event('input'));
  eq(tileNames(), [], '2d: search in Drive tab never leaks local designs');
  search.value = '';
  search.dispatchEvent(new win.Event('input'));

  // Signing out externally (via account.subscribe) re-renders Drive tab back to sign-in prompt
  await account.signOut();
  await tick(40);
  eq(q('.sk-pm [data-pm="drive-signin"]').hidden, false, '2e: signing out while on Drive tab re-renders sign-in prompt');
  eq(q('.sk-pm [data-pm="account"]').hidden, true, '2e: Signed in as line hides on sign-out');

  pm.close();
}

// ── 3. Tab choice persistence & email fallback when account.userInfo().name is empty ──
{
  signedIn = true;
  userInfoObj = { name: '', email: 'ada@example.com', picture: '', initials: 'AE' };
  const settings = makeSettings({ [FILE_DIALOG_TAB_SETTING]: 'local' });
  eq(initialFileDialogTab({ driveReady: true, settings }), 'local', '3a: saved Local tab overrides signed-in default');
  const pm = openProjectManager({ store, actions, toolbar, account, settings });
  await tick(40);
  eq(q('.sk-pm [data-fd-tab="local"]').getAttribute('aria-selected'), 'true', '3a: Projects opens on remembered Local tab even when signed in');
  eq(projectNames(), ['Local Shop'], '3a: shows Local projects');

  q('.sk-pm [data-fd-tab="drive"]').click();
  await tick(50);
  eq(q('.sk-pm [data-pm="account"]').textContent, 'Signed in as ada@example.com', '3b: falls back to email when name is empty');
  pm.close();
}

// ── 4. Fusion panel / memory store (no store.cloud): no tabs, shows local/memory items directly ──
{
  const memStore = createProjectStore({ adapter: createMemoryAdapter(), legacySource: async () => null, now: () => ++nowVal, channel: null });
  const p = await memStore.createProject('Fusion Local');
  const d = await memStore.newDesign('Panel Part', { app: 'shaper', projectId: p.id });
  await memStore.save({ version: 3, geometry: { joints: [], shapes: [], constraints: [] }, hosts: {} }, { id: d.id, app: 'shaper' });
  const memActions = createProjectActions({ store: memStore, getBuffer: () => null, account: null });
  const pm = openProjectManager({ store: memStore, actions: memActions, toolbar: memActions.toolbarItems(), account: null, settings: makeSettings() });
  await tick(40);

  eq(qa('.sk-pm [role="tablist"]').length, 0, '4: memory store (no Drive) shows no tab strip');
  eq(qa('.sk-pm [data-fd-tab="drive"]').length, 0, '4: memory store has no Google Drive tab');
  eq(q('.sk-pm [data-pm="account"]').hidden, true, '4: memory store hides Signed in as line');
  eq(q('.sk-pm [data-pm="open-file"]').hidden, false, '4: memory store keeps Open from file visible');
  ok(projectNames().includes('Fusion Local'), '4: memory store lists its projects directly');
  eq(tileNames(), ['Panel Part'], '4: memory store lists its designs directly');
  pm.close();
}

await win.close();
console.log(`projects-tabs-1194-node: ok (${checks} checks)`);
