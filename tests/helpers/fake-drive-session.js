// tests/helpers/fake-drive-session.js — ONE declared test helper that starts a fake Google Drive + fake GIS session in headless Chrome/Edge (TASK 624).
// SECURITY: zero real Google URLs, OAuth, or credentials — every `https://www.googleapis.com/` request is routed in-memory over CDP to
// `tests/harness/fake-drive.js`, and Google Identity Services (`window.google.accounts.oauth2`) is stubbed cleanly in-page.
// Persists across `navigate()` and `location.reload()` via CDP `Page.addScriptToEvaluateOnNewDocument` + Node-side `drive` state.
import { createFakeDrive } from '../harness/fake-drive.js';

/** Attach a persistent fake Google Drive + GIS environment to a `cdp-browser.js` instance BEFORE `navigate()`.
 *  opts: `{ signedIn = true, drive = createFakeDrive(), user }` */
export async function installFakeDriveSession(cdp, opts = {}) {
  const drive = opts.drive || createFakeDrive(opts.user ? { user: opts.user } : undefined);
  const initialSignedIn = opts.signedIn !== false;
  const tok = drive.token;

  await cdp.send('Runtime.addBinding', { name: '__skFakeDriveRpc' });
  cdp.ws.addEventListener('message', async (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch (_) { return; }
    if (msg.method !== 'Runtime.bindingCalled' || msg.params?.name !== '__skFakeDriveRpc') return;
    let req;
    try { req = JSON.parse(msg.params.payload); } catch (_) { return; }
    let reply;
    try {
      const reqBody = req.bodyBase64 != null
        ? new Blob([Buffer.from(req.bodyBase64, 'base64')], { type: req.bodyType || req.headers['Content-Type'] || 'application/octet-stream' })
        : req.body;
      const res = await drive.fetch(req.url, { method: req.method, headers: req.headers, body: reqBody });
      const headers = {};
      res.headers.forEach((v, k) => { headers[k] = v; });
      const ct = (headers['content-type'] || '').toLowerCase();
      const isText = !ct || ct.startsWith('application/json') || ct.startsWith('text/') || ct.includes('svg+xml');
      if (res.status === 204 || (res.status === 200 && headers.location && !ct)) {
        reply = { id: req.id, ok: true, status: res.status, headers, body: null };
      } else if (!isText) {
        const buf = Buffer.from(await res.arrayBuffer());
        reply = { id: req.id, ok: true, status: res.status, headers, bodyBase64: buf.toString('base64') };
      } else {
        const body = await res.text();
        reply = { id: req.id, ok: true, status: res.status, headers, body };
      }
    } catch (e) {
      reply = { id: req.id, ok: false, error: (e && e.message) || 'network error' };
    }
    if (cdp.ws.readyState === 1) {
      cdp.send('Runtime.evaluate', { expression: `window.__skFakeDriveReply && window.__skFakeDriveReply(${JSON.stringify(reply)})` });
    }
  });

  const bootstrapSource = `(() => {
    if (window.__skFakeDriveInstalled) return;
    window.__skFakeDriveInstalled = true;
    const TOKEN = ${JSON.stringify(tok)};
    const INITIAL_SIGNED_IN = ${JSON.stringify(initialSignedIn)};
    if (INITIAL_SIGNED_IN && !localStorage.getItem('__skFakeDriveSignedOut') && !localStorage.getItem('sk_cloud_token')) {
      localStorage.setItem('sk_cloud_token', TOKEN);
      localStorage.setItem('sk_cloud_token_expiry', String(Date.now() + 3600 * 1000));
    }
    const pending = new Map();
    let seq = 0;
    const bytesToBase64 = (bytes) => {
      let s = '';
      for (let i = 0; i < bytes.length; i += 0x8000) {
        s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      }
      return btoa(s);
    };
    const base64ToBytes = (b64) => {
      const bin = atob(b64);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    };
    window.__skFakeDriveReply = (msg) => {
      const entry = pending.get(msg.id);
      if (!entry) return;
      pending.delete(msg.id);
      if (!msg.ok) { entry.reject(new TypeError(msg.error || 'network unreachable')); return; }
      const body = msg.bodyBase64 != null ? base64ToBytes(msg.bodyBase64) : msg.body;
      entry.resolve(new Response(body, { status: msg.status, headers: msg.headers }));
    };
    const origFetch = window.fetch.bind(window);
    window.fetch = (input, init = {}) => {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      if (!url.startsWith('https://www.googleapis.com/')) return origFetch(input, init);
      const id = ++seq;
      const hdrs = {};
      if (init.headers instanceof Headers) init.headers.forEach((v, k) => { hdrs[k] = v; });
      else if (Array.isArray(init.headers)) { for (const [k, v] of init.headers) hdrs[k] = v; }
      else if (init.headers && typeof init.headers === 'object') Object.assign(hdrs, init.headers);
      if (hdrs.authorization && !hdrs.Authorization) hdrs.Authorization = hdrs.authorization;
      if (hdrs['content-type'] && !hdrs['Content-Type']) hdrs['Content-Type'] = hdrs['content-type'];
      const sendReq = async () => {
        const payload = { id, url, method: init.method || 'GET', headers: hdrs };
        if (init.body instanceof Blob) {
          payload.bodyBase64 = bytesToBase64(new Uint8Array(await init.body.arrayBuffer()));
          payload.bodyType = init.body.type || '';
        } else if (init.body instanceof ArrayBuffer) {
          payload.bodyBase64 = bytesToBase64(new Uint8Array(init.body));
        } else if (ArrayBuffer.isView(init.body)) {
          payload.bodyBase64 = bytesToBase64(new Uint8Array(init.body.buffer, init.body.byteOffset, init.body.byteLength));
        } else if (init.body != null) {
          payload.body = String(init.body);
        }
        return new Promise((resolve, reject) => {
          pending.set(id, { resolve, reject });
          window.__skFakeDriveRpc(JSON.stringify(payload));
        });
      };
      return sendReq();
    };
    window.google = {
      accounts: {
        oauth2: {
          initTokenClient({ callback, error_callback }) {
            return {
              requestAccessToken() {
                if (localStorage.getItem('__skFakeDriveCancelSignIn') === '1') {
                  error_callback && error_callback({ type: 'popup_closed' });
                  return;
                }
                localStorage.removeItem('__skFakeDriveSignedOut');
                callback({ access_token: TOKEN, expires_in: 3600 });
              },
            };
          },
          revoke(_token, cb) {
            localStorage.setItem('__skFakeDriveSignedOut', '1');
            cb && cb();
          },
        },
      },
    };
  })();`;

  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: bootstrapSource });
  return {
    drive,
    setOffline: (on) => { drive.offline = !!on; },
    setFailWrites: (n) => { drive.failWrites = n; },
    setCancelSignIn: (on) => cdp.evalJs(on ? `localStorage.setItem('__skFakeDriveCancelSignIn', '1')` : `localStorage.removeItem('__skFakeDriveCancelSignIn')`),
    resetLocalSession: () => cdp.evalJs(`localStorage.clear()`),
  };
}
