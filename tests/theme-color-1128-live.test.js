// tests/theme-color-1128-live.test.js — TASK 1128 (live): each app BUILT (scripts/build-site.cjs), opened at phone 390 x 844 (touch) and desktop 1280 x 800.
//   * the app is a light shell (Sketch, Pen Plotter) or a dark one (Shaper, Trace): the app has ONE theme per host, no in-app light / dark switch, so "light and dark"
//     is the four hosts. For each: <meta name="theme-color"> equals the computed background of the strip actually at the top of the page (the header on a desktop,
//     the document tab strip on a phone) in EVERY stage the host has, before the app runs (the static tag) = what scripts/chrome-colour.cjs resolves from the CSS
//     tokens, and it follows a stage change and the window crossing the phone breakpoint (the header hides);
//   * Chrome's own verdict on the built site: Page.getAppManifest has no errors and Page.getInstallabilityErrors is empty;
//   * the SPLASH (the static page before the app runs; the app's scripts blocked here by the test, with Network.setBlockedURLs, never in app code): the icon, the
//     name, the <h1> and the description are visible, centred, nothing overflows, on the manifest's background colour; screenshots in .evidence/1128/.
// A screenshot cannot show the phone's status bar: the measured colours stand for it.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { launchBrowser, startServer } from './helpers/cdp-browser.js';
import { cssColourToHex } from '../packages/ui/theme-color.js';

const require = createRequire(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { APPS, SEO_INTRO_ID } = require('../packages/ui/app-registry.js');
const { buildSite } = require('../scripts/build-site.cjs');
const { stripColour } = require('../scripts/chrome-colour.cjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const EVID = path.join(REPO_ROOT, '.evidence', '1128');
const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((s) => (s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const STAGES = { sketchstudio: ['design', 'drawing'], shaper: ['design', 'prepare', 'review'], penplotter: ['design', 'toolpath', 'export'], trace: ['trace', 'edit', 'export'] };

await (async () => {
  const cdp = await launchBrowser({ tag: '1128', width: 1280, height: 800, server: false });
  if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); return; }
  const { send, evalJs, waitFor, navigate, ws } = cdp;
  const problems = []; // a page exception (a stage switch that throws still changes the tag): none allowed
  ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.method === 'Runtime.exceptionThrown') problems.push(JSON.stringify(m.params.exceptionDetails).slice(0, 300)); });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'theme-1128-'));
  const servers = [];
  fs.mkdirSync(EVID, { recursive: true });
  const metrics = (w) => send('Emulation.setDeviceMetricsOverride', w < 640 ? { width: w, height: 844, deviceScaleFactor: 2, mobile: true } : { width: w, height: 800, deviceScaleFactor: 1, mobile: false });
  const touch = (w) => send('Emulation.setTouchEmulationEnabled', { enabled: w < 640, maxTouchPoints: 5 });
  const tag = () => evalJs(`document.querySelector('meta[name="theme-color"]')?.content ?? null`);
  const topBg = async () => cssColourToHex(await evalJs(`(() => { const e = document.elementFromPoint(window.innerWidth / 2, 1); const el = e && e.closest('header.sk-header, .sk-doctabs'); return el ? getComputedStyle(el).backgroundColor : null; })()`));
  const lines = [];
  try {
    for (const app of APPS) {
      const out = path.join(tmp, app.id);
      buildSite(app.id, out);
      const srv = await startServer(out); servers.push(srv.server);
      const base = `http://127.0.0.1:${srv.port}/`;
      const manifest = JSON.parse(fs.readFileSync(path.join(out, 'manifest.webmanifest'), 'utf8'));
      const strip = stripColour(app.id);

      // ---- the splash, before the app runs ----
      await send('Network.enable');
      for (const w of [390, 1280]) {
        await metrics(w); await touch(w);
        await send('Network.setBlockedURLs', { urls: ['*.js', '*.mjs'] });
        await navigate(base, 10000);
        await waitFor(`!!document.getElementById('${SEO_INTRO_ID}')`, `${app.id}: the static splash`);
        await sleep(300);
        const m = JSON.parse(await evalJs(`(() => { const d = document.getElementById('${SEO_INTRO_ID}'); const R = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
          const cs = getComputedStyle(d); const kids = [...d.children].filter((k) => k.tagName !== 'NOSCRIPT');
          return JSON.stringify({ vw: innerWidth, vh: innerHeight, splash: R(d), bg: cs.backgroundColor, color: cs.color, icon: R(d.querySelector('[data-splash=icon]')), svg: d.querySelector('[data-splash=icon] svg') ? R(d.querySelector('[data-splash=icon] svg')) : null,
            name: d.querySelector('[data-splash=name]').textContent, nameRect: R(d.querySelector('[data-splash=name]')), h1: d.querySelector('h1').textContent, p: d.querySelector('p').textContent, kids: kids.map(R),
            scrollW: document.documentElement.scrollWidth, sH: d.scrollHeight, cH: d.clientHeight, sW: d.scrollWidth, cW: d.clientWidth, hidden: kids.some((k) => getComputedStyle(k).display === 'none' || getComputedStyle(k).visibility === 'hidden' || +getComputedStyle(k).opacity < 0.5), app: !!document.querySelector('.sk-header, .sk-doctabs') }); })()`));
        const tag = `${app.id} splash @${w}: `;
        assert.ok(!m.app, tag + 'the app has not run (its scripts are blocked)');
        assert.deepStrictEqual(m.splash, [0, 0, m.vw, m.vh], tag + 'the splash covers the screen');
        assert.strictEqual(cssColourToHex(m.bg), manifest.background_color.toLowerCase(), tag + "the splash is on the manifest's background_color");
        assert.strictEqual(m.name, app.name, tag + 'the app name'); assert.strictEqual(m.h1, app.seoTitle, tag + 'the h1 = seoTitle'); assert.strictEqual(m.p, app.description, tag + 'the description');
        assert.ok(!m.hidden, tag + 'no text is hidden');
        assert.ok(m.svg && Math.abs(m.svg[2] - m.svg[0] - 112) < 1, tag + 'the icon is drawn at 112 px');
        assert.ok(Math.abs((m.icon[0] + m.icon[2]) / 2 - m.vw / 2) <= 1, tag + 'the icon is horizontally centred');
        for (const k of m.kids) assert.ok(k[0] >= 0 && k[2] <= m.vw + 0.5, tag + 'every part is inside the width: ' + JSON.stringify(k));
        const top = m.kids[0][1], bottom = m.kids[m.kids.length - 1][3];
        assert.ok(Math.abs(top - (m.vh - bottom)) <= 2, tag + `the block is centred vertically (${top.toFixed(1)} above, ${(m.vh - bottom).toFixed(1)} below)`);
        assert.ok(m.scrollW <= m.vw && m.sH <= m.cH && m.sW <= m.cW, tag + 'nothing overflows: ' + JSON.stringify([m.scrollW, m.vw, m.sH, m.cH]));
        const fg = cssColourToHex(m.color), bgc = cssColourToHex(m.bg);
        assert.ok(contrast(fg, bgc) >= 7, tag + `text contrast ${contrast(fg, bgc).toFixed(1)}`);
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        const file = path.join(EVID, `splash-${app.id}-${w}.png`);
        fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
        lines.push(`splash ${app.id} ${w}: bg ${bgc} text ${fg} icon ${m.icon.map(Math.round)} md5 ${crypto.createHash('md5').update(fs.readFileSync(file)).digest('hex')}`);
      }
      await send('Network.setBlockedURLs', { urls: [] });

      // ---- Chrome's installability verdict, then the colour at the top, phone and desktop ----
      await metrics(390); await touch(390);
      await navigate(base, 20000);
      assert.strictEqual(await tag(), strip, `${app.id}: the static tag is what chrome-colour.cjs resolves from the CSS tokens`);
      const man = await send('Page.getAppManifest');
      assert.deepStrictEqual(man.errors, [], `${app.id}: Chrome reads the manifest without errors`);
      const inst = await send('Page.getInstallabilityErrors');
      assert.deepStrictEqual(inst.installabilityErrors, [], `${app.id}: Chrome's installability errors: ${JSON.stringify(inst.installabilityErrors)}`);
      for (const w of [390, 1280]) {
        await metrics(w); await touch(w);
        await navigate(base, 20000);
        await waitFor(`!document.getElementById('${SEO_INTRO_ID}') && !!document.querySelector('.sk-doctabs')`, `${app.id} @${w}: the app has run`);
        await sleep(600);
        for (const st of STAGES[app.id]) {
          await evalJs(`document.querySelector('.sk-header-tab[data-tab="${st}"]').click()`); await sleep(400);
          const [t, bg] = [await tag(), await topBg()];
          assert.strictEqual(t, bg, `${app.id} @${w} ${st}: theme-color ${t} = the top strip's computed background ${bg}`);
          const headerShown = await evalJs(`getComputedStyle(document.querySelector('header.sk-header')).display !== 'none'`); // Sketch's Drawing view shows the header on a phone
          if (w < 640 && !headerShown) assert.strictEqual(t, strip, `${app.id} @${w} ${st}: on a phone the top strip is the one chrome-colour.cjs resolves`);
          lines.push(`top ${app.id} @${w} ${st}: tag ${t} strip ${bg}`);
        }
      }
      // the window crossing the breakpoint: the header hides, the tab strip is the top
      await metrics(1280); await touch(1280);
      await navigate(base, 20000);
      await waitFor(`!document.getElementById('${SEO_INTRO_ID}') && !!document.querySelector('.sk-doctabs')`, `${app.id}: the app has run`);
      await evalJs(`document.querySelector('.sk-header-tab[data-tab="${STAGES[app.id][0]}"]').click()`); await sleep(500); // the first stage (the page reopens in the stage it was left in)
      const desk = await tag();
      await metrics(390); await touch(390);
      await waitFor(`document.querySelector('meta[name="theme-color"]').content === '${strip}'`, `${app.id}: the tag follows the header hiding`, 5000);
      assert.strictEqual(await tag(), await topBg(), `${app.id}: after the resize the tag = the strip now on top`);
      lines.push(`resize ${app.id}: desktop ${desk} -> phone ${await tag()}`);
    }
    assert.deepStrictEqual(problems, [], 'no page exception');
    fs.writeFileSync(path.join(EVID, 'theme-color-measured.txt'), lines.join('\n') + '\n');
    console.log(lines.join('\n'));
    console.log('LIVE-OK theme-color-1128: the tag = the top strip in every host / stage, phone + desktop; Chrome finds each built site installable; the splash is centred, nothing overflows');
  } finally {
    servers.forEach((s) => s.close());
    await cdp.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})();
