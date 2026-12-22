// tests/esp-board-guard.js — TASK 1184: keeps a test browser on the FAKE ESP Panel board (a node ws server in the test) and off the REAL one.
// The vendored client (packages/ui/vendor/esp-panel/espPanel.js) reaches the board, on an http page as the tests serve, at its real address:
//   link.connect({ via: 'auto' })  a WebSocket to ws://esp32-lab.local:82/panel
//   hideWhenAway (the footer button) a no-cors fetch of http://<the last link's host>/panel, every few seconds while the link is off, to see if the board is on
// The guard, all in the TEST's browser (the app's code is the same as on the live site):
//   ARGS      --host-resolver-rules: esp32-lab.local resolves to nothing, so even an escape could not reach the board
//   WebSocket a constructor in front of the page's (Page.addScriptToEvaluateOnNewDocument): the board's address goes to the fake board; any WebSocket not on
//             127.0.0.1 is refused (throws)
//   probe     Fetch interception of http://esp32-lab.local/*: while the fake board is "on" (power()), the request goes to the fake board's own port (its server
//             answers); while "off", it fails as an absent board's would. Every probe is recorded (guard.probes).
export const BOARD_HOST = 'esp32-lab.local';
export const BOARD_WS = `ws://${BOARD_HOST}:82/panel`;
export const ASSET_HOST = 'fchabot-assets.pages.dev';
export const CLOUD_HOST = 'projects-dansemur.dansemur.workers.dev';
export const GUARD_ARGS = [`--host-resolver-rules=MAP ${BOARD_HOST} ~NOTFOUND,MAP *.pages.dev ~NOTFOUND,MAP *.workers.dev ~NOTFOUND`];

const redirect = (fakeWs) => `(() => {
  const Real = window.WebSocket;
  window.WebSocket = class extends Real {
    constructor(url, protocols) {
      const to = String(url) === ${JSON.stringify(BOARD_WS)} ? ${JSON.stringify(fakeWs)} : String(url);
      if (!/^ws:\\/\\/127\\.0\\.0\\.1:/.test(to)) throw new Error('esp-board-guard: refused a WebSocket to ' + url);
      super(to, protocols);
    }
  };
})();`;

/** Install the guard on a launched cdp-browser.js session (launched with GUARD_ARGS), before the app page loads. fakeWs: the fake board's ws:// URL on
 *  127.0.0.1; power(): true while the fake board is on (default: always). Returns { probes: [{ url, on }] }. */
export async function guardBoard(cdp, { fakeWs, power = () => true }) {
  const { send } = cdp;
  const fakePort = new URL(fakeWs).port;
  const guard = { probes: [], assetRequests: [], cloudRequests: [] };
  await send('Page.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: redirect(fakeWs) });
  await send('Fetch.enable', { patterns: [
    { urlPattern: `*://${BOARD_HOST}/*`, requestStage: 'Request' },
    { urlPattern: '*://*.pages.dev/*', requestStage: 'Request' },
    { urlPattern: '*://*.workers.dev/*', requestStage: 'Request' },
  ] });
  cdp.ws.addEventListener('message', (m) => {
    const d = JSON.parse(m.data);
    if (d.method !== 'Fetch.requestPaused') return;
    const { requestId, request } = d.params;
    const u = new URL(request.url);
    if (u.hostname === 'pages.dev' || u.hostname.endsWith('.pages.dev')) {
      guard.assetRequests.push(request.url);
      send('Fetch.failRequest', { requestId, errorReason: 'NameNotResolved' });
      return;
    }
    if (u.hostname === 'workers.dev' || u.hostname.endsWith('.workers.dev')) {
      guard.cloudRequests.push(request.url);
      send('Fetch.failRequest', { requestId, errorReason: 'NameNotResolved' });
      return;
    }
    const on = !!power();
    guard.probes.push({ url: request.url, on });
    if (on) send('Fetch.continueRequest', { requestId, url: `http://127.0.0.1:${fakePort}${u.pathname}` });
    else send('Fetch.failRequest', { requestId, errorReason: 'NameNotResolved' });
  });
  return guard;
}
