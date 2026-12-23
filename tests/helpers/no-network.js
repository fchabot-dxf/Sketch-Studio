// tests/helpers/no-network.js — TASK 1188: keeps every Node.js quick test hermetic (no live HTTPS requests to *.pages.dev or any remote host).
// Replaces globalThis.fetch with a wrapper that rejects at once with a TypeError (like being offline) for any absolute http(s) URL
// whose host is not 127.0.0.1 or localhost, and forwards everything else (relative URLs, loopback) to the real fetch.
// Loaded first by tests/helpers/node-app.js, and via `node --import` by scripts/gate.cjs for every quick-tier test file.
export const blockedFetches = [];

const realFetch = globalThis.fetch;
if (typeof realFetch === 'function' && !realFetch._skNoNetwork) {
  const guardedFetch = function noNetworkFetch(input, init) {
    const raw = typeof input === 'string' ? input : (input instanceof URL ? input.href : (input && typeof input.url === 'string' ? input.url : String(input)));
    let parsed = null;
    try { parsed = new URL(raw); } catch { /* relative URL: let Node's real fetch reject it */ }
    if (parsed && (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
      blockedFetches.push(parsed.href);
      return Promise.reject(new TypeError(`no-network: blocked remote fetch to ${parsed.href}`));
    }
    return realFetch.call(this, input, init);
  };
  guardedFetch._skNoNetwork = true;
  globalThis.fetch = guardedFetch;
}
