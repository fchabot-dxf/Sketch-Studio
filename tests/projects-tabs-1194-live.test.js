// tests/projects-tabs-1194-live.test.js — TASK 1194: Projects modal "Google Drive | Local" tabs on phone (390x844) and desktop (1280x800),
// in Pen Plotter and SketchStudio, using fake Drive + fake GIS only (zero real Google calls; every non-local request blocked).
//   - Signed out: Projects opens on Local tab showing local projects/designs + "Open from file"; switching to Google Drive tab shows
//     the shared sign-in line + "Sign in with Google" button.
//   - Clicking "Sign in with Google" signs into the fake account -> Drive tab re-renders in place with "Signed in as Ada Lovelace" and
//     only Drive projects/designs (Recent and per-project).
//   - Phone layout: tabs sit above the single pane, >= 44 px tap height, zero horizontal overflow.
//   - Evidence (EVIDENCE_DIR or .evidence/1194): phone screenshots of both tabs, signed out and signed in.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { installFakeDriveSession } from './helpers/fake-drive-session.js';
import { blockRemote } from './helpers/block-remote.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { DRIVE_SIGN_IN_LINE, FILE_DIALOG_TAB_SETTING } from '../packages/ui/file-dialog.js';

const EVID = process.env.EVIDENCE_DIR ? path.resolve(process.env.EVIDENCE_DIR) : path.resolve('.evidence/1194');
fs.mkdirSync(EVID, { recursive: true });

const DOC = (x1) => ({
  version: 3,
  geometry: {
    joints: [['j0', { x: 10, y: 10 }], ['j1', { x: x1, y: 10 }], ['j2', { x: x1, y: 50 }], ['j3', { x: 10, y: 50 }]],
    shapes: [
      { id: 's0', type: 'line', joints: ['j0', 'j1'] },
      { id: 's1', type: 'line', joints: ['j1', 'j2'] },
      { id: 's2', type: 'line', joints: ['j2', 'j3'] },
      { id: 's3', type: 'line', joints: ['j3', 'j0'] },
    ],
    constraints: [],
  },
  hosts: {},
});

const cdp = await launchBrowser({ tag: '1194-projtabs', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { port, send, evalJs, waitFor, waitForApp, navigate } = cdp;

try {
  const net = await blockRemote(cdp);
  await installFakeDriveSession(cdp, {
    signedIn: false,
    user: { displayName: 'Ada Lovelace', emailAddress: 'ada@example.com', photoLink: '' },
  });

  const shot = async (name) => {
    await sleep(250);
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(EVID, name), Buffer.from(data, 'base64'));
    console.log('screenshot ' + path.join(EVID, name));
  };

  // Seed one local project + local design (in IndexedDB) and one Drive project + Drive design (in fake Drive),
  // then sign back out so every phase starts cleanly signed out.
  await navigate(`http://127.0.0.1:${port}/apps/penplotter/index.html`, 15000);
  await waitFor(`!!document.querySelector('.sk-sidebar-btn')`, 'Pen Plotter sidebar');
  await evalJs(`(async () => {
    const { createIdbAdapter } = await import('/packages/ui/project-store-core.js');
    const { getProjectStore } = await import('/packages/ui/project-store.js');
    const { getGoogleAccount } = await import('/packages/ui/cloud/google-account.js');
    const idb = createIdbAdapter();
    await idb.putProject({ id: 'p_local_1194', name: 'Local Shop', pinned: false, updatedAt: Date.now() - 2000 });
    await idb.putDesign({ id: 'd_local_1194', projectId: 'p_local_1194', name: 'Local Sketch', app: 'penplotter', updatedAt: Date.now() - 1000, document: ${JSON.stringify(DOC(60))} });
    const acct = getGoogleAccount();
    await acct.signIn();
    const s = getProjectStore();
    const dp = await s.createProject('Drive Studio');
    const dd = await s.newDesign('Drive Plot', { app: 'penplotter', projectId: dp.id });
    await s.save(${JSON.stringify(DOC(90))}, { id: dd.id, app: 'penplotter' });
    await s.flushDrive();
    await s.setCurrent(null);
    await acct.signOut();
    return true;
  })()`);

  const hosts = [
    { id: 'penplotter', url: '/apps/penplotter/index.html', ready: `!!document.querySelector('.sk-sidebar-btn, .sk-sidebar-chevron')` },
    { id: 'sketchstudio', url: '/apps/sketchstudio/index.html', ready: `!!document.getElementById('svgCanvas')` },
  ];
  const viewports = [
    { name: 'phone', width: 390, height: 844, mobile: true, dpr: 2 },
    { name: 'desktop', width: 1280, height: 800, mobile: false, dpr: 1 },
  ];

  const openMenu = async (isPhone, label) => {
    const opener = isPhone ? '.sk-sidebar-chevron' : '.sk-sidebar-btn';
    await waitFor(`!!document.querySelector('${opener}')`, `${label}: menu opener`);
    await evalJs(`document.querySelector('${opener}').click()`);
    await waitFor(`!!document.querySelector('[data-action="projects"]') && document.querySelector('.sk-sidebar').classList.contains('open')`, `${label}: drawer open`);
  };

  for (const host of hosts) {
    for (const vp of viewports) {
      const label = `${host.id} ${vp.name}`;
      await resetBufferLive(cdp);
      await send('Emulation.setDeviceMetricsOverride', {
        width: vp.width,
        height: vp.height,
        deviceScaleFactor: vp.dpr,
        mobile: vp.mobile,
      });
      await send('Emulation.setTouchEmulationEnabled', { enabled: vp.mobile, maxTouchPoints: vp.mobile ? 5 : 1 });

      await navigate(`http://127.0.0.1:${port}${host.url}`, 15000);
      await waitFor(host.ready, `${label}: app ready`);
      if (host.id === 'sketchstudio') await waitForApp('svgCanvas');
      await sleep(300);

      // Ensure clean signed-out state and cleared FILE_DIALOG_TAB preference before opening Projects
      await evalJs(`(async () => {
        const { getGoogleAccount } = await import('/packages/ui/cloud/google-account.js');
        const SettingsManager = (await import('/packages/core/settings-manager.js')).default;
        const acct = getGoogleAccount();
        if (acct.state().signedIn) await acct.signOut();
        SettingsManager.set(${JSON.stringify(FILE_DIALOG_TAB_SETTING)}, null, { persist: 'local' });
        localStorage.removeItem('sk_setting_' + ${JSON.stringify(FILE_DIALOG_TAB_SETTING)});
        return true;
      })()`);

      await openMenu(vp.mobile, label);
      await evalJs(`document.querySelector('[data-action="projects"]').click()`);
      await waitFor(`!!document.querySelector('.sk-pm') && !!document.querySelector('.sk-pm [data-fd-tab="local"][aria-selected="true"]')`, `${label}: Projects on Local tab`);
      await waitFor(`[...document.querySelectorAll('.sk-pm-side [data-project]')].some((e) => e.textContent === 'Local Shop')`, `${label}: Local Shop listed`);

      // Check tab geometry, phone layout, and Local tab filtering while signed out
      const localState = await evalJs(`(() => {
        const pm = document.querySelector('.sk-pm');
        const tabs = [...pm.querySelectorAll('[role="tab"]')].map((b) => {
          const r = b.getBoundingClientRect();
          return { id: b.dataset.fdTab, label: b.textContent, sel: b.getAttribute('aria-selected'), h: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom) };
        });
        const bodyR = pm.querySelector('.sk-pm-body').getBoundingClientRect();
        const projects = [...pm.querySelectorAll('.sk-pm-side [data-project]')].map((e) => e.textContent);
        const tiles = [...pm.querySelectorAll('.sk-pm-tile [data-name]')].map((e) => e.textContent);
        const openFileBtn = pm.querySelector('[data-pm="open-file"]');
        const acctEl = pm.querySelector('[data-pm="account"]');
        return {
          tabs,
          bodyTop: Math.round(bodyR.top),
          scrollW: pm.scrollWidth,
          projects,
          tiles,
          openFileVisible: !!openFileBtn && !openFileBtn.hidden,
          acctHidden: !acctEl || acctEl.hidden,
        };
      })()`);

      assert.deepStrictEqual(localState.tabs.map((t) => [t.id, t.label]), [['drive', 'Google Drive'], ['local', 'Local']], `${label}: shared Drive | Local tabs`);
      for (const t of localState.tabs) {
        assert.ok(t.h >= 44, `${label}: tab ${t.id} tap height >= 44px (got ${t.h})`);
        assert.ok(t.bottom <= localState.bodyTop + 1, `${label}: tab ${t.id} sits above the pane (${t.bottom} <= ${localState.bodyTop})`);
      }
      if (vp.mobile) assert.ok(localState.scrollW <= vp.width, `${label}: no horizontal overflow (${localState.scrollW} <= ${vp.width})`);
      assert.ok(localState.projects.includes('Local Shop') && !localState.projects.includes('Drive Studio'), `${label}: Local tab shows only local projects (${JSON.stringify(localState.projects)})`);
      assert.ok(localState.tiles.includes('Local Sketch') && !localState.tiles.includes('Drive Plot'), `${label}: Local tab shows only local designs (${JSON.stringify(localState.tiles)})`);
      assert.strictEqual(localState.openFileVisible, true, `${label}: Local tab shows Open from file`);
      assert.strictEqual(localState.acctHidden, true, `${label}: Local tab hides Signed in as line`);

      if (host.id === 'penplotter' && vp.mobile) {
        await shot('phone-local-signed-out.png');
      }

      // Switch to Google Drive tab while signed out -> shows shared sign-in line + Sign in with Google button
      await evalJs(`document.querySelector('.sk-pm [data-fd-tab="drive"]').click()`);
      await waitFor(`!document.querySelector('.sk-pm [data-pm="drive-signin"]').hidden && !!document.querySelector('.sk-pm [data-fd="sign-in"]')`, `${label}: Drive tab signed-out sign-in prompt`);
      const signedOutDrive = await evalJs(`(() => {
        const pm = document.querySelector('.sk-pm');
        const box = pm.querySelector('[data-pm="drive-signin"]');
        const btn = box.querySelector('[data-fd="sign-in"]');
        const r = btn.getBoundingClientRect();
        return {
          text: box.textContent,
          btnLabel: btn.textContent,
          btnH: Math.round(r.height),
          bodyHidden: pm.querySelector('.sk-pm-body').hidden,
          barHidden: pm.querySelector('.sk-pm-bar').hidden,
        };
      })()`);
      assert.ok(signedOutDrive.text.includes(DRIVE_SIGN_IN_LINE.open), `${label}: Drive tab shows shared sign-in line`);
      assert.strictEqual(signedOutDrive.btnLabel, 'Sign in with Google', `${label}: Drive tab shows Sign in with Google button`);
      assert.ok(signedOutDrive.btnH >= 44, `${label}: Sign in button tap height >= 44px (${signedOutDrive.btnH})`);
      assert.strictEqual(signedOutDrive.bodyHidden, true, `${label}: signed-out Drive tab hides panes`);
      assert.strictEqual(signedOutDrive.barHidden, true, `${label}: signed-out Drive tab hides toolbar`);

      if (host.id === 'penplotter' && vp.mobile) {
        await shot('phone-drive-signed-out.png');
      }

      // Click Sign in with Google -> fake sign-in -> Drive tab re-renders in place with "Signed in as Ada Lovelace" and Drive designs
      await evalJs(`document.querySelector('.sk-pm [data-fd="sign-in"]').click()`);
      await waitFor(`!document.querySelector('.sk-pm [data-pm="account"]').hidden && document.querySelector('.sk-pm [data-pm="account"]').textContent.includes('Ada Lovelace')`, `${label}: Signed in as Ada Lovelace`);
      await waitFor(`[...document.querySelectorAll('.sk-pm-side [data-project]')].some((e) => e.textContent === 'Drive Studio')`, `${label}: Drive Studio listed`);
      await waitFor(`[...document.querySelectorAll('.sk-pm-tile [data-name]')].some((e) => e.textContent === 'Drive Plot')`, `${label}: Drive Plot listed`);

      const signedInDrive = await evalJs(`(() => {
        const pm = document.querySelector('.sk-pm');
        return {
          acct: pm.querySelector('[data-pm="account"]').textContent,
          projects: [...pm.querySelectorAll('.sk-pm-side [data-project]')].map((e) => e.textContent),
          tiles: [...pm.querySelectorAll('.sk-pm-tile [data-name]')].map((e) => e.textContent),
          openFileHidden: pm.querySelector('[data-pm="open-file"]').hidden,
          signInHidden: pm.querySelector('[data-pm="drive-signin"]').hidden,
        };
      })()`);
      assert.strictEqual(signedInDrive.acct, 'Signed in as Ada Lovelace', `${label}: Drive tab shows Signed in as Ada Lovelace`);
      assert.ok(signedInDrive.projects.includes('Drive Studio') && !signedInDrive.projects.includes('Local Shop'), `${label}: Drive tab shows only Drive projects (${JSON.stringify(signedInDrive.projects)})`);
      assert.ok(signedInDrive.tiles.includes('Drive Plot') && !signedInDrive.tiles.includes('Local Sketch'), `${label}: Drive tab shows only Drive designs (${JSON.stringify(signedInDrive.tiles)})`);
      assert.strictEqual(signedInDrive.openFileHidden, true, `${label}: Drive tab hides Open from file`);
      assert.strictEqual(signedInDrive.signInHidden, true, `${label}: signed-in Drive tab hides sign-in prompt`);

      if (host.id === 'penplotter' && vp.mobile) {
        await shot('phone-drive-signed-in.png');
        // Also capture Local tab while signed in on phone
        await evalJs(`document.querySelector('.sk-pm [data-fd-tab="local"]').click()`);
        await waitFor(`[...document.querySelectorAll('.sk-pm-side [data-project]')].some((e) => e.textContent === 'Local Shop') && document.querySelector('.sk-pm [data-pm="account"]').hidden`, `${label}: switched to Local tab while signed in`);
        await shot('phone-local-signed-in.png');
      }

      // Close modal cleanly
      await evalJs(`document.querySelector('.sk-pm [data-pm="close"]').click()`);
      await waitFor(`!document.querySelector('.sk-pm')`, `${label}: modal closed`);
      console.log(`${label}: ok (signed-out Local -> Drive sign-in -> signed-in Drive "${signedInDrive.acct}", Drive=[${signedInDrive.projects.join(',')}], Local=[${localState.projects.join(',')}])`);
    }
  }

  // Confirm zero real Google / Drive requests left the browser (all Google calls stayed in the fake session)
  const googleBlocked = net.blocked().filter((u) => /accounts\.google\.com|oauth2\.googleapis\.com|www\.googleapis\.com/.test(u));
  assert.deepStrictEqual(googleBlocked, [], `no real Google/Drive request left the browser: ${JSON.stringify(googleBlocked)}`);
  console.log(`projects-tabs-1194-live: ok (blocked=${net.blocked().length}, googleBlocked=${googleBlocked.length})`);
} finally {
  await cdp.close();
}
