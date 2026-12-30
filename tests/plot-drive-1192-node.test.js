// tests/plot-drive-1192-node.test.js — TASK 1192 addendum: Pen Plotter plot file saved to Google Drive
// ("Sketch Studio/Plot files/<design name>.svg") when signed in, modeled on settingsFile (TASK 773).
// SECURITY: fake in-memory Drive only (tests/harness/fake-drive.js); zero real Google/Drive calls.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createFakeDrive } from './harness/fake-drive.js';
import { createDriveAdapter, driveErrorText, PLOT_FILES_FOLDER_NAME } from '../packages/ui/cloud/drive-adapter.js';
import { createRouterAdapter } from '../packages/ui/cloud/router-adapter.js';
import { createProjectStore, createMemoryAdapter } from '../packages/ui/project-store-core.js';
import { GOOGLE } from '../packages/ui/cloud/providers.js';
import { state, initLayers, makeToolpath, makePlotColor } from '../apps/penplotter/src/state.js';
import { onExportPlotSvgClick, plotDriveStem } from '../apps/penplotter/src/export.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };

function makeStack(drive, { signedIn = true } = {}) {
  let isSignedIn = signedIn;
  const account = {
    state: () => ({ signedIn: isSignedIn }),
    authedFetch: (url, init = {}) => drive.fetch(url, {
      ...init,
      headers: { ...(init.headers || {}), Authorization: 'Bearer ' + drive.token },
    }),
  };
  const local = createMemoryAdapter();
  const remote = createDriveAdapter({ account, meta: local });
  const router = createRouterAdapter({ local, getRemote: () => remote, signedIn: () => isSignedIn });
  const store = createProjectStore({ adapter: router, channel: null });
  return { account, local, remote, router, store, setSignedIn: (v) => { isSignedIn = v; } };
}

const SVG1 = '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="100mm" viewBox="0 0 100 100"><g id="red" data-pen-name="Red" stroke="#ff0000" fill="none"><polyline points="0,0 10,10"/></g></svg>';
const SVG2 = '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="100mm" viewBox="0 0 100 100"><g id="red" data-pen-name="Red" stroke="#ff0000" fill="none"><polyline points="0,0 50,50"/></g></svg>';

// ── 1. Drive adapter + router + store.cloud.plotFile ──
{
  const drive = createFakeDrive();
  const { remote, store, setSignedIn } = makeStack(drive, { signedIn: true });

  ok(store.cloud && store.cloud.plotFile && typeof store.cloud.plotFile.write === 'function', '1: store.cloud.plotFile.write exposed');
  eq(PLOT_FILES_FOLDER_NAME, 'Plot files', '1: folder name is "Plot files"');
  eq(GOOGLE.scope, 'https://www.googleapis.com/auth/drive.file', '1: scope stays drive.file');

  // First save creates "Sketch Studio" -> "Plot files" -> "My Design.svg"
  const r1 = await store.cloud.plotFile.write('My Design', SVG1);
  eq(r1.name, 'My Design.svg', '1: first save file name');
  eq(r1.overwritten, false, '1: first save created new file');

  const plotFolders = [...drive.files.values()].filter(f => !f.trashed && f.mimeType === 'application/vnd.google-apps.folder' && f.appProperties?.skKind === 'plotfiles');
  eq(plotFolders.length, 1, '1: exactly 1 Plot files folder created');
  eq(plotFolders[0].name, 'Plot files', '1: folder named Plot files');
  const root = drive.files.get(plotFolders[0].parents[0]);
  eq(root.name, 'Sketch Studio', '1: Plot files folder lives under Sketch Studio root');

  const plotFiles = [...drive.files.values()].filter(f => !f.trashed && f.appProperties?.skKind === 'plotfile');
  eq(plotFiles.length, 1, '1: exactly 1 plot file created');
  eq(plotFiles[0].name, 'My Design.svg', '1: file name on Drive');
  eq(plotFiles[0].mimeType, 'image/svg+xml', '1: mimeType image/svg+xml');
  eq(plotFiles[0].parents, [plotFolders[0].id], '1: file lives inside Plot files folder');
  eq(plotFiles[0].content, SVG1, '1: file content matches SVG1');
  const v1 = plotFiles[0].version;

  // Second save with same name overwrites via media PATCH (still 1 file, new content)
  const r2 = await store.cloud.plotFile.write('My Design', SVG2);
  eq(r2.id, r1.id, '1: overwrite reuses same file id');
  eq(r2.overwritten, true, '1: overwrite flag true');
  const plotFilesAfter = [...drive.files.values()].filter(f => !f.trashed && f.appProperties?.skKind === 'plotfile');
  eq(plotFilesAfter.length, 1, '1: still 1 file after overwrite');
  eq(plotFilesAfter[0].content, SVG2, '1: overwritten content matches SVG2');
  ok(plotFilesAfter[0].version > v1, '1: version bumped by media PATCH');

  // Plot files folder is NOT listed as a project; plot file is NOT listed as a design
  eq(await remote.listProjects(), [], '1: Plot files folder excluded from listProjects');
  eq(await remote.listDesigns(), [], '1: plot file excluded from listDesigns');

  // A user's own project named "Plot files" (skKind='project') IS still listed
  await store.createProject('Plot files');
  const projs = await remote.listProjects();
  eq(projs.map(p => p.name), ['Plot files'], '1: user project named "Plot files" still listed');

  // Signed out -> router refuses without touching Drive
  setSignedIn(false);
  const callsBefore = drive.calls.length;
  await assert.rejects(() => store.cloud.plotFile.write('Other', SVG1), /cloud-auth/, '1: signed-out write rejected');
  eq(drive.calls.length, callsBefore, '1: signed-out write made zero Drive calls');
}

// ── 2. Pen Plotter onExportPlotSvgClick: signed out, signed in, and Drive failure ──
{
  initLayers();
  state.doc = { w: 120, h: 80 };
  state.coreSketch = null;
  const red = makePlotColor('Red', '#ff0000');
  state.plotColors = [red];
  state.artLayers = [{ id: 'al', name: 'L', visible: true, shapes: [{ id: 's1', type: 'polyline', points: [[10, 10], [50, 10], [50, 40]] }] }];
  const tp = makeToolpath('Outline', 'outline', 'al');
  tp.targetShapeIds = ['s1']; tp.plotColorId = red.id;
  state.toolpaths = [tp];

  eq(plotDriveStem('My Bird'), 'My Bird', '2: safe design name kept');
  eq(plotDriveStem('Part/2: draft?'), 'Part_2_ draft_', '2: unsafe chars slugged');
  eq(plotDriveStem('Untitled'), 'plot', '2: Untitled falls back to plot');
  eq(plotDriveStem(''), 'plot', '2: empty falls back to plot');
  eq(plotDriveStem('bird.svg'), 'bird', '2: trailing .svg stripped');

  // (a) Signed out -> download only, zero Drive calls
  {
    const drive = createFakeDrive();
    const { account, store } = makeStack(drive, { signedIn: false });
    const downloaded = [], toasts = [];
    await onExportPlotSvgClick({
      getDesignName: () => 'My Bird',
      account, store,
      download: (blob, name) => downloaded.push({ blob, name }),
      notify: (msg, isErr) => toasts.push({ msg, isErr: !!isErr }),
    });
    eq(downloaded.length, 1, '2a: signed-out download happened');
    eq(downloaded[0].name, 'plot.svg', '2a: download filename is plot.svg');
    eq(drive.calls.length, 0, '2a: signed-out made zero Drive calls');
    eq(toasts, [{ msg: 'Exported plot file → plot.svg', isErr: false }], '2a: signed-out toast');
  }

  // (b) Signed in -> download + Drive save + success toast
  {
    const drive = createFakeDrive();
    const { account, store } = makeStack(drive, { signedIn: true });
    const downloaded = [], toasts = [];
    await onExportPlotSvgClick({
      getDesignName: () => 'My Bird',
      account, store,
      download: (blob, name) => downloaded.push({ blob, name }),
      notify: (msg, isErr) => toasts.push({ msg, isErr: !!isErr }),
    });
    eq(downloaded.length, 1, '2b: signed-in download happened');
    eq(downloaded[0].name, 'plot.svg', '2b: download filename is plot.svg');
    const saved = [...drive.files.values()].filter(f => !f.trashed && f.appProperties?.skKind === 'plotfile');
    eq(saved.length, 1, '2b: 1 plot file saved on Drive');
    eq(saved[0].name, 'My Bird.svg', '2b: Drive file uses design name');
    ok(saved[0].content.includes('<polyline points="10,10 50,10 50,40"/>'), '2b: Drive SVG matches plot content');
    eq(toasts, [{ msg: 'Saved to Drive: Sketch Studio/Plot files/My Bird.svg', isErr: false }], '2b: Drive success toast');
  }

  // (c) Drive failure -> download stays intact + error toast with driveErrorText
  {
    const drive = createFakeDrive();
    drive.offline = true;
    const { account, store } = makeStack(drive, { signedIn: true });
    const downloaded = [], toasts = [];
    await onExportPlotSvgClick({
      getDesignName: () => 'My Bird',
      account, store,
      download: (blob, name) => downloaded.push({ blob, name }),
      notify: (msg, isErr) => toasts.push({ msg, isErr: !!isErr }),
    });
    eq(downloaded.length, 1, '2c: download still succeeded when Drive failed');
    eq(downloaded[0].name, 'plot.svg', '2c: downloaded plot.svg intact');
    eq(toasts.length, 1, '2c: one error toast');
    eq(toasts[0].isErr, true, '2c: error toast flagged as error');
    eq(toasts[0].msg, driveErrorText(new TypeError('network unreachable')), '2c: error toast uses driveErrorText');
  }
}

// ── 3. Host isolation: no other app imports or calls plotFile / renderPlotSvg / buildPlotSvg ──
{
  const repoRoot = path.resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'));
  const walkJs = (dir) => {
    const out = [];
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) out.push(...walkJs(p));
      else if (/\.(js|mjs|html)$/.test(ent.name)) out.push(p);
    }
    return out;
  };
  for (const app of ['sketchstudio', 'shaper', 'trace']) {
    for (const file of walkJs(path.join(repoRoot, 'apps', app))) {
      const src = fs.readFileSync(file, 'utf8');
      ok(!/\bplotFile\b|\brenderPlotSvg\b|\bbuildPlotSvg\b|exportPlotSvgBtn/.test(src), `3: ${path.relative(repoRoot, file)} does not reference plotFile / plot SVG`);
    }
  }
}

console.log(`plot-drive-1192-node: ok (${checks} checks)`);
