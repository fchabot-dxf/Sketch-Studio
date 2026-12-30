// tests/gis-load-1192-node.test.js — TASK 1192 addendum 2: GIS fallback preloads the GIS script when probe()
// receives a real 404 on https (does NOT preload on non-https like http://127.0.0.1), and browserGis().requestToken
// rejects cleanly instead of throwing a TypeError when window.google.accounts.oauth2 is not loaded yet. Zero real Google calls.
import assert from 'node:assert/strict';
import { createGoogleAccount, browserGis } from '../packages/ui/cloud/google-account.js';
import { createAuthStore } from '../packages/ui/cloud/auth-state.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };

const makeStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const makeWin = () => ({ document: { addEventListener() {}, hidden: false }, addEventListener() {}, removeEventListener() {} });

// ── 1. Server 404 -> gis.load() called once in background after probe; server 200/401 -> NOT called ──
{
  let loads = 0;
  const gis = { load: async () => { loads++; }, requestToken: async () => ({ access_token: 'T', expires_in: 3600 }), revoke() {} };
  const acc = createGoogleAccount({
    fetchImpl: async () => new Response(null, { status: 404 }),
    gis, win: makeWin(), authStore: createAuthStore(makeStorage()),
    eligibleForServer: () => true, setTimer: () => 0, clearTimer() {},
  });
  const res = await acc.probe();
  eq(res, { available: false, signedIn: false, transient: false }, '1a: 404 probe marks server unavailable');
  eq(loads, 1, '1a: server 404 triggers gis.load() once');

  // Re-probing (cached) does not call gis.load() a second time
  await acc.probe();
  eq(loads, 1, '1a: cached probe does not re-trigger gis.load()');
}

// Non-https page (!eligibleForServer, e.g. http://127.0.0.1) -> NO preload on page load (no request to accounts.google.com)
{
  let loads = 0;
  const gis = { load: async () => { loads++; }, requestToken: async () => ({ access_token: 'T', expires_in: 3600 }), revoke() {} };
  const acc = createGoogleAccount({
    fetchImpl: async () => { throw new Error('must not fetch server on non-https'); },
    gis, win: makeWin(), authStore: createAuthStore(makeStorage()),
    eligibleForServer: () => false, setTimer: () => 0, clearTimer() {},
  });
  const res = await acc.probe();
  eq(res, { available: false }, '1b: non-https probe marks server unavailable');
  eq(loads, 0, '1b: non-https probe does NOT preload GIS (no accounts.google.com request on http://127.0.0.1)');
}

// Transient server error (500 / network) -> NO preload (server exists, just temporarily failed)
{
  let loads = 0;
  const gis = { load: async () => { loads++; }, requestToken: async () => ({ access_token: 'T', expires_in: 3600 }), revoke() {} };
  const acc = createGoogleAccount({
    fetchImpl: async () => new Response(null, { status: 500 }),
    gis, win: makeWin(), authStore: createAuthStore(makeStorage()),
    eligibleForServer: () => true, setTimer: () => 0, clearTimer() {},
  });
  const res = await acc.probe();
  eq(res.transient, true, '1d: 500 is transient');
  eq(loads, 0, '1d: transient error does NOT preload GIS');
}

// Server session available (401 nosession / 200 ok) -> gis.load() is NOT called
{
  let loads = 0;
  const gis = { load: async () => { loads++; }, requestToken: async () => ({ access_token: 'T', expires_in: 3600 }), revoke() {} };
  const acc = createGoogleAccount({
    fetchImpl: async () => new Response(JSON.stringify({ error: 'no-session' }), { status: 401 }),
    gis, win: makeWin(), authStore: createAuthStore(makeStorage()),
    eligibleForServer: () => true, setTimer: () => 0, clearTimer() {},
  });
  const res = await acc.probe();
  eq(res.available, true, '1c: 401 means server session is available');
  eq(loads, 0, '1c: server session available does NOT call gis.load()');
}

// ── 2. browserGis().requestToken with GIS not ready -> clean rejected Error (not TypeError) + starts load ──
{
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const appended = [];
  globalThis.window = {}; // window.google is undefined!
  globalThis.document = {
    createElement: (tag) => ({ tag, src: '', async: false, defer: false, onload: null, onerror: null }),
    head: { appendChild: (el) => { appended.push(el); } },
  };
  try {
    const bg = browserGis();
    const acc = createGoogleAccount({
      fetchImpl: async () => { throw new Error('must not fetch server on non-https'); },
      gis: bg, win: makeWin(), authStore: createAuthStore(makeStorage()),
      eligibleForServer: () => false, setTimer: () => 0, clearTimer() {},
    });
    // On http://127.0.0.1 (non-https), init()/probe() must NOT append the accounts.google.com GIS script
    acc.init();
    await acc.probe();
    eq(appended.length, 0, '2: http://127.0.0.1 page load appends no accounts.google.com script');

    // Call signIn BEFORE GIS script finishes loading (window.google is still undefined)
    let err = null;
    try {
      await acc.signIn();
    } catch (e) {
      err = e;
    }
    ok(err instanceof Error, '2: rejects with an Error');
    ok(!(err instanceof TypeError), `2: must NOT be a TypeError, got ${err && err.name}: ${err && err.message}`);
    eq(err.message, 'Google sign-in is still loading. Try again in a moment.', '2: clear loading message');
    eq(appended.length, 1, '2: started loading GIS script');
    eq(appended[0].src, 'https://accounts.google.com/gsi/client', '2: script src is Google GIS client');

    // A second tap while still loading does not inject a duplicate <script>
    await assert.rejects(() => acc.signIn(), /Google sign-in is still loading/);
    eq(appended.length, 1, '2: deduplicates concurrent GIS script loads');

    // Once GIS finishes loading (window.google.accounts.oauth2 present), signIn calls requestToken SYNCHRONOUSLY
    let syncPrompt = null;
    globalThis.window.google = {
      accounts: {
        oauth2: {
          initTokenClient({ callback }) {
            return {
              requestAccessToken({ prompt }) {
                syncPrompt = prompt;
                callback({ access_token: 'GIS-SYNC', expires_in: 3600 });
              },
            };
          },
          revoke() {},
        },
      },
    };
    const p = acc.signIn();
    eq(syncPrompt, 'consent', '3: with GIS ready, requestAccessToken runs synchronously inside signIn()');
    await p;
    eq(acc.state().signedIn, true, '3: account signed in after GIS callback');
  } finally {
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
  }
}

console.log(`gis-load-1192-node: ok (${checks} checks)`);
