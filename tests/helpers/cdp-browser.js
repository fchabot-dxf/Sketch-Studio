// tests/helpers/cdp-browser.js — the ONE headless-browser harness for the live tests (TASK 477).
// Unique profile dir + --remote-debugging-port=0 (port read from DevToolsActivePort), so parallel runs can never collide;
// `waitFor` polls a condition and reports the last error; `close` does CDP Browser.close + a process-tree kill + removes the profile.

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn, execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { teardownBrowserSession, teardownBrowserSessionSync, raceWithTimeout } from './cdp-teardown.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
};

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// THE test browser, chosen here once: Chrome first, Edge only where Chrome is missing (TASK 1088, advisor ruling). A FRESH headless Edge profile stalls
// browser-side for 12-27 s a few seconds after launch (navigator.locks, indexedDB.open, module fetches, Page.navigate's reply all held), in 40 of 88
// fresh Edge 158 browsers 8 at once under load; the same pages, flags and load on Chrome 158: 0 of 16. On the gate's own files (8 at once, 24 busy loops)
// Edge 39/48, Chrome 46/48 (the 2: their own download folder's EPERM). It was the merge gate's "reset page" / "data-doc-ready" timeouts.
export function findBrowser() {
  const candidates = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  ];
  for (const c of candidates) if (fs.existsSync(c)) return c;
  for (const cmd of ['google-chrome', 'chromium', 'chromium-browser']) {
    try { const p = execSync(`command -v ${cmd}`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); if (p) return p; } catch (_) { /* not installed: try the next */ }
  }
  return null;
}

// fixtures: { '/path.html': '<html string>' } served as text/html instead of a repo file.
export function startServer(root = REPO_ROOT, fixtures = {}) {
  return new Promise((resolve) => {
    const server = http.createServer(async (req, res) => {
      try {
        let url = (req.url || '/').split('?')[0];
        if (Object.hasOwn(fixtures, url)) { res.writeHead(200, { 'content-type': 'text/html' }); res.end(fixtures[url]); return; }
        if (url.endsWith('/')) url += 'index.html';
        const file = path.normalize(path.join(root, decodeURIComponent(url)));
        if (!file.startsWith(root)) { res.writeHead(403); res.end('forbidden'); return; }
        const data = await fsp.readFile(file);
        res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
        res.end(data);
      } catch (e) { res.writeHead(404); res.end('nf ' + e.message); }
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

// Polls fn until it returns a truthy value; keeps the last error and reports it on timeout.
async function pollUntil(fn, what, timeoutMs, stepMs) {
  const end = Date.now() + timeoutMs;
  let lastErr = null;
  for (;;) {
    let v;
    try { v = await fn(); } catch (e) { v = false; lastErr = e; }
    if (v) return v;
    if (Date.now() > end) throw new Error('timed out waiting for ' + what + (lastErr ? ' (last error: ' + lastErr.message + ')' : ''));
    await sleep(stepMs);
  }
}

export async function sendRealKey(send, key, code, vk, modifiers = 0, text = '') {
  const down = { type: text ? 'keyDown' : 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers };
  if (text) down.text = text;
  await send('Input.dispatchKeyEvent', down);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
}

const activeSessions = new Set();
let handlersInstalled = false;
let fatalInFlight = false;

function installProcessHandlers() {
  if (handlersInstalled) return;
  handlersInstalled = true;
  process.on('exit', () => {
    for (const s of [...activeSessions]) s.closeSync();
  });
  const onFatal = (kind, code) => async (err) => {
    if (fatalInFlight) return;
    fatalInFlight = true;
    if (err !== undefined) console.error(`cdp-browser: ${kind}:`, err && err.stack ? err.stack : err);
    try {
      await Promise.allSettled([...activeSessions].map((s) => s.close()));
    } finally {
      process.exit(code);
    }
  };
  process.on('uncaughtException', onFatal('uncaughtException', 1));
  process.on('unhandledRejection', onFatal('unhandledRejection', 1));
  process.on('SIGINT', onFatal('SIGINT', 130));
  process.on('SIGTERM', onFatal('SIGTERM', 143));
}

// TASK 1188: no headless browser test may reach *.pages.dev or *.workers.dev (owner rule). Merged into ONE --host-resolver-rules
// flag with any caller rules (two flags of the same name would drop one in Chromium).
const BLOCKED_HOST_RULES = ['MAP *.pages.dev ~NOTFOUND', 'MAP *.workers.dev ~NOTFOUND'];
function mergeHostResolverRules(callerArgs) {
  const rest = [];
  const rules = [];
  for (let i = 0; i < callerArgs.length; i++) {
    const a = callerArgs[i];
    if (typeof a === 'string' && a.startsWith('--host-resolver-rules=')) {
      rules.push(...a.slice('--host-resolver-rules='.length).split(',').map((s) => s.trim()).filter(Boolean));
    } else if (a === '--host-resolver-rules' && i + 1 < callerArgs.length) {
      rules.push(...String(callerArgs[++i]).split(',').map((s) => s.trim()).filter(Boolean));
    } else {
      rest.push(a);
    }
  }
  const merged = [...BLOCKED_HOST_RULES.filter((r) => !rules.includes(r)), ...rules];
  return [...rest, `--host-resolver-rules=${merged.join(', ')}`];
}

// Returns null when no Edge/Chrome is installed (the caller prints its "skipped" line).
// opts: tag (profile dir prefix), width/height (viewport), args (extra browser flags), server (false = don't start the static server), fixtures (extra served HTML pages, see startServer),
//   leaveDialog: how the browser's leave-page warning (a beforeunload dialog) is answered: 'leave' (default: as a user who clicks through, so a
//   navigation away from a page with unsaved work goes on; TASK 558 arms it), 'stay', or null (not answered: the test answers it). Every JS dialog
//   is recorded in the returned `dialogs` array (its type, in order).
export async function launchBrowser(opts = {}) {
  // scripts/gate.cjs runs the quick tier (no browser) with this set: a browser test misplaced there fails loudly instead of running unlocked.
  if (process.env.SKETCH_GATE_TIER === 'quick') throw new Error('launchBrowser refused: this test runs in the quick (no-browser) gate tier; it is a live test');
  const { tag = 'cdp', width = 1600, height = 900, args = [], server: withServer = true, fixtures = {}, userDir: fixedUserDir = null, leaveDialog = 'leave', browserPath = null, launchTimeoutMs = 30000 } = opts;
  const browser = browserPath || findBrowser();
  if (!browser) return null;
  installProcessHandlers();
  const srv = withServer ? await startServer(REPO_ROOT, fixtures) : { server: null, port: 0 };
  // fixedUserDir: a caller whose leak check looks for its own profile name (scripts/gate.cjs finds shell-smoke's browser by sk-shell-smoke-<pid>); it must be unique per run
  const userDir = fixedUserDir || fs.mkdtempSync(path.join(os.tmpdir(), `sk-test-${tag}-`));
  let proc = null;
  let dbgPort = 0;
  let ws = null;
  let closing = null;
  let closedSync = false;

  const session = {
    close: null,
    closeSync: () => {
      if (closedSync) return;
      closedSync = true;
      activeSessions.delete(session);
      teardownBrowserSessionSync({ proc, userDir, ws, server: srv.server });
    },
  };
  activeSessions.add(session);

  const close = () => {
    if (closing) return closing;
    closing = (async () => {
      try {
        await teardownBrowserSession({ proc, userDir, dbgPort, ws, server: srv.server });
      } finally {
        closedSync = true;
        activeSessions.delete(session);
      }
    })();
    return closing;
  };
  session.close = close;

  try {
    proc = spawn(browser, [
      '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run', '--disable-extensions',
      '--disable-component-update', '--disable-background-networking', '--disable-default-apps',
      '--disable-sync', '--no-default-browser-check', '--disable-component-extensions-with-background-pages',
      // TASK 1088: Chrome's Optimization Guide downloads its on-device models (a 33.6 MB CRX: model-info.pb, sentencepiece.model, model.tflite) through the
      // download manager, INTO the folder a test gave Browser.setDownloadBehavior, as "downloads.htm": the merge gate's EPERM when the test removed that
      // folder (pocket-loop-750, export-header-880, hold-part-742; save-as-local-759 / pocket-auto-angle-853 in the load runs). Off, as Playwright launches it.
      '--disable-features=OptimizationGuideModelDownloading,OptimizationHintsFetching,OptimizationTargetPrediction,OptimizationHints',
      '--remote-debugging-port=0', `--user-data-dir=${userDir}`, ...mergeHostResolverRules(args), 'about:blank',
    ], { stdio: 'ignore' });
    let earlyErr = null;
    proc.once('error', (err) => { earlyErr = err; });
    dbgPort = await pollUntil(() => {
      if (earlyErr) return -1;
      if (proc.exitCode !== null) {
        earlyErr = new Error(`browser process exited before opening DevToolsActivePort (code ${proc.exitCode})`);
        return -1;
      }
      const n = parseInt(fs.readFileSync(path.join(userDir, 'DevToolsActivePort'), 'utf8').split(/\r?\n/)[0], 10);
      return n || false;
    }, 'DevToolsActivePort in the profile dir', launchTimeoutMs, 100);
    if (earlyErr) throw earlyErr;
    if (!(dbgPort > 0)) throw new Error(`invalid DevToolsActivePort: ${dbgPort}`);
    await pollUntil(async () => (await fetch(`http://127.0.0.1:${dbgPort}/json/version`)).ok, 'the CDP endpoint', 30000, 100);
    const page = await pollUntil(async () => {
      const list = await (await fetch(`http://127.0.0.1:${dbgPort}/json/list`)).json();
      return list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
    }, 'a CDP page target', 30000, 100);
    ws = new WebSocket(page.webSocketDebuggerUrl);
    let id = 0;
    const pending = new Map();
    const evs = {};
    const dialogs = [];
    const send = (m, p = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method: m, params: p })); });
    const once = (m) => new Promise((res) => { (evs[m] = evs[m] || []).push(res); });
    ws.addEventListener('message', (e) => {
      const m = JSON.parse(e.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); return; }
      if (m.method === 'Page.javascriptDialogOpening') {
        dialogs.push(m.params.type);
        if (m.params.type === 'beforeunload' && leaveDialog) { const i = ++id; pending.set(i, () => {}); ws.send(JSON.stringify({ id: i, method: 'Page.handleJavaScriptDialog', params: { accept: leaveDialog === 'leave' } })); }
      }
      if (m.method && evs[m.method]) { const f = evs[m.method].shift(); if (f) f(m.params); }
    });
    await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j); });
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    const evalJs = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r && r.exceptionDetails) throw new Error('CDP eval threw: ' + JSON.stringify(r.exceptionDetails));
      return r && r.result ? r.result.value : undefined;
    };
    const waitFor = (expression, what, timeoutMs = 20000) => pollUntil(() => evalJs(expression), what, timeoutMs, 50);
    // Navigates and waits for the load event (or timeoutMs, then carries on: callers waitFor their own app state). TASK 1088: it never carries on
    // before the navigated document has PARSED: until the parser has passed its import map, an evalJs import() of a module that imports '#ui/...'
    // fails ("Failed to resolve module specifier"). SketchStudio's parser waits there on its blocking <script src="https://cdn.tailwindcss.com">, above
    // the import map: a slow CDN held it past the load timeout in a merge gate. (A navigation that made no new document, a failed one or a hash
    // change, has no loaderId / has errorText: nothing to parse.)
    const navigate = async (url, timeoutMs = 20000) => {
      const loaded = once('Page.loadEventFired');
      const nav = await send('Page.navigate', { url });
      if (await raceWithTimeout(loaded.then(() => true), timeoutMs)) return;
      if (!nav || !nav.loaderId || nav.errorText) return;
      await pollUntil(async () => (await send('Page.getFrameTree')).frameTree.frame.loaderId === nav.loaderId && (await evalJs('document.readyState')) !== 'loading',
        `${url} to finish parsing (its import map in effect)`, 20000, 50);
    };
    // Waits until the app has finished its initial restore of the stored design (document-buffer.js sets data-doc-ready="1" on the Design canvas, TASK 474/542): the app is
    // then ready for input. This is THE "page loaded" condition for a live test; never a fixed sleep after navigate.
    const waitForApp = (canvasId) => waitFor(`(() => { const c = document.getElementById('${canvasId}'); return !!c && c.dataset.docReady === '1'; })()`, `#${canvasId} to finish restoring its stored design (data-doc-ready)`);
    // Makes the autosave write what the app currently holds, through the app's own page-hide path (document-buffer.js: the tab closing saves pending changes at once), and waits for it.
    // The buffer sets the 'saving' state synchronously when something is unsaved; otherwise the store already holds the current state. Replaces "sleep past the 1500 ms poll".
    // The state is read from the Design canvas (document-buffer.js data-save-state, TASK 602: SketchStudio has no status text).
    const flushAutosave = async () => {
      const status = await evalJs(`(() => { window.dispatchEvent(new Event('pagehide')); return document.querySelector('[data-doc-ready]').dataset.saveState || ''; })()`);
      if (status === 'saving') await waitFor(`document.querySelector('[data-doc-ready]').dataset.saveState === 'saved'`, 'the autosave to finish writing');
    };
    return { port: srv.port, server: srv.server, userDir, ws, send, once, evalJs, waitFor, navigate, waitForApp, flushAutosave, close, dialogs };
  } catch (e) {
    await close();
    throw e;
  }
}
