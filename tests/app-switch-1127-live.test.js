// tests/app-switch-1127-live.test.js — TASK 1127 (owner 2026-12-06, a phone screenshot of Shaper's drawer: "I'd also want back the app switcher above stages, sketch studio etc").
// Live headless, every host (SketchStudio, Shaper, Pen Plotter, Trace), at a desktop 1280x800 and a phone 390x844 (resetBufferLive before each phase):
// the drawer opens with the APP ROW as its first section, ABOVE the stage buttons (on the desktop the header holds the stages and the drawer hides its own: the row is
// still the first thing in it); four cells, the current app marked (aria-current, not a link), the others links; the row fits its drawer (scrollWidth == clientWidth,
// the drawer's too), 44 px cells on the phone; a real click / tap on another app goes to that app's page on the local test server (same tab: /apps/<id>/).
// The deployed hrefs (https://<host>/) are asserted as strings in app-switch-1127-node.test.js: no *.pages.dev page is ever opened here.
// Screenshots (zoomed on the drawer's top): .evidence/1127.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';

const EVID = path.join(process.cwd(), '.evidence', '1127');
const HOSTS = [
  { id: 'sketchstudio', first: 'design', stages: ['design', 'drawing'] },
  { id: 'shaper', first: 'design', stages: ['design', 'prepare', 'review'] },
  { id: 'penplotter', first: 'design', stages: ['design', 'toolpath', 'export'] },
  { id: 'trace', first: 'trace', stages: ['trace', 'edit', 'export'] },
];
const IDS = HOSTS.map((h) => h.id);

await (async () => {
  const cdp = await launchBrowser({ tag: '1127', width: 1280, height: 800 });
  if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); return; }
  const { port, send, evalJs, waitFor, navigate, close } = cdp;
  try {
    fs.mkdirSync(EVID, { recursive: true });
    const finger = touchGestures(send, { id: 0 });
    const rect = (sel) => evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; })()`);
    const mid = (r) => ({ x: r.l + r.w / 2, y: r.t + r.h / 2 });
    const mouseClick = async (p) => {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y, button: 'none', clickCount: 0 }); await sleep(30);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', buttons: 1, clickCount: 1 }); await sleep(30);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', buttons: 0, clickCount: 1 });
    };
    const shot = async (name, clip) => {
      const s = await send('Page.captureScreenshot', { format: 'png', clip: { x: clip.l, y: clip.t, width: clip.w, height: clip.h, scale: 2 } });
      fs.writeFileSync(path.join(EVID, name), Buffer.from(s.data, 'base64'));
    };
    const load = async (h, tag) => {
      await resetBufferLive(cdp);
      await navigate(`http://127.0.0.1:${port}/apps/${h.id}/index.html`, 10000);
      await waitFor(`!!document.querySelector('.sk-sidebar-btn') && !!document.querySelector('.sk-sidebar')`, tag + 'the sidebar');
    };

    for (const phase of [{ name: 'desktop', w: 1280, h: 800, phone: false }, { name: 'phone', w: 390, h: 844, phone: true }]) {
      await send('Emulation.setDeviceMetricsOverride', { width: phase.w, height: phase.h, deviceScaleFactor: phase.phone ? 2 : 1, mobile: phase.phone });
      await send('Emulation.setTouchEmulationEnabled', phase.phone ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
      for (const h of HOSTS) {
        const tag = `${h.id} ${phase.name}: `;
        await load(h, tag);
        // open the drawer the way a user does: the header's menu button (desktop), the strip's chevron (phone, finger)
        if (phase.phone) { await waitFor(`!!document.querySelector('.sk-sidebar-chevron') && document.querySelector('.sk-sidebar-chevron').getClientRects().length > 0`, tag + 'the chevron'); await finger.tap(mid(await rect('.sk-sidebar-chevron')), 40); }
        else await mouseClick(mid(await rect('.sk-sidebar-btn')));
        await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open') && !!document.querySelector('.sk-sidebar-apps')`, tag + 'the drawer with its app row'); await sleep(300);

        const row = await rect('.sk-sidebar-apps');
        const content = await evalJs(`(() => { const c = document.querySelector('.sk-sidebar-content'); return { first: c.firstElementChild.dataset.section, sw: c.scrollWidth, cw: c.clientWidth, dsw: document.querySelector('.sk-sidebar').scrollWidth, dcw: document.querySelector('.sk-sidebar').clientWidth }; })()`);
        assert.strictEqual(content.first, 'apps', tag + 'the app row is the first section of the drawer');
        const cells = await evalJs(`[...document.querySelectorAll('.sk-sidebar-apps > [data-app]')].map((c) => { const r = c.getBoundingClientRect(); return { id: c.dataset.app, tag: c.tagName, current: c.getAttribute('aria-current'), href: c.getAttribute('href'), name: c.textContent.trim(), l: r.left, r: r.right, t: r.top, h: r.height, w: r.width, sw: c.scrollWidth, cw: c.clientWidth, img: c.querySelector('img').naturalWidth > 0 }; })`);
        assert.deepStrictEqual(cells.map((c) => c.id), IDS, tag + 'four apps');
        assert.deepStrictEqual(cells.map((c) => c.name), ['Sketch', 'Shaper', 'Pen Plotter', 'Trace'], tag + 'names from the registry');
        for (const c of cells) {
          assert.strictEqual(c.img, true, tag + `${c.id}: its icon loaded`);
          assert(c.sw <= c.cw && c.l >= row.l - 0.5 && c.r <= row.r + 0.5, tag + `${c.id}: inside the row, no overflow: ${JSON.stringify(c)}`);
          assert(c.h >= 43.5 && c.w >= 43.5, tag + `${c.id}: a 44 px target at least: ${c.w} x ${c.h}`);
          if (c.id === h.id) assert.deepStrictEqual([c.tag, c.current, c.href], ['SPAN', 'page', null], tag + 'the current app is marked and is not a link');
          else assert.deepStrictEqual([c.tag, c.current, c.href], ['A', null, `/apps/${c.id}/`], tag + `${c.id} is a link to its app`);
        }
        assert(row.h <= 58, tag + 'the row is compact: ' + row.h + ' px');
        assert(content.sw <= content.cw && content.dsw <= content.dcw, tag + 'no horizontal overflow in the drawer: ' + JSON.stringify(content));
        // above the stages: where the drawer shows its stage buttons (the phone), the row ends before the first one starts
        const stageShown = await evalJs(`(() => { const b = document.querySelector('.sk-sidebar .sk-sidebar-stage'); return !!b && b.getClientRects().length > 0; })()`);
        assert.strictEqual(stageShown, phase.phone, tag + 'the drawer shows its stage buttons only where the header hides');
        if (stageShown) {
          const st = await rect('.sk-sidebar .sk-sidebar-stage');
          assert(row.b <= st.t + 0.5, tag + `the row is above the stage buttons: ${JSON.stringify({ row, st })}`);
          assert.deepStrictEqual(await evalJs(`[...document.querySelectorAll('.sk-sidebar .sk-sidebar-stage')].map((b) => b.dataset.tab)`), h.stages, tag + 'the stage buttons are still there');
        }
        await shot(`${h.id}-${phase.name}.png`, { l: 0, t: 0, w: Math.min(phase.w, 360), h: Math.min(phase.h, 260) });
        // the click: a real mouse click (desktop) / finger tap (phone) on another app goes to its page, in this tab
        const target = IDS[(IDS.indexOf(h.id) + 1) % 4];
        const c = mid(await rect(`.sk-sidebar-apps [data-app="${target}"]`));
        if (phase.phone) await finger.tap(c, 40); else await mouseClick(c);
        await waitFor(`location.pathname.startsWith('/apps/${target}/') && !!document.querySelector('.sk-sidebar-btn')`, tag + `the click on ${target} to open its page`);
        assert.strictEqual(await evalJs(`location.pathname.startsWith('/apps/${target}/')`), true, tag + `now on ${target}`);
        assert.strictEqual(await evalJs(`document.title`).then((t) => t.includes(target === 'sketchstudio' ? 'Sketch' : target === 'penplotter' ? 'Pen Plotter' : target[0].toUpperCase() + target.slice(1))), true, tag + 'its own title');
      }
    }
    console.log('app-switch-1127-live: ok');
  } finally { await close(); }
})();
