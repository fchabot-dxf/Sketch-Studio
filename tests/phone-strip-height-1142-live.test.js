// tests/phone-strip-height-1142-live.test.js — TASK 1142 (owner 2026-12-06: "make the header a bit taller on phone"): on a phone (390 x 844 and 360 x 800,
// touch) the document tab strip (packages/ui/document-tabs.js) is the app's touch size: the strip and each of its controls (the drawer chevron, the stage
// button, a tab, its close x, "+", the unit button where the host has one) are >= 44 px tall, nothing overflows the width, the page starts below the strip
// (ribbon / canvas top >= the strip's bottom). At 1280 x 800 (a mouse) the header is 44 px and the strip 33 px: the values of origin/main before this task.
import assert from 'node:assert';
import { launchBrowser } from './helpers/cdp-browser.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hosts = [['sketchstudio', '/apps/sketchstudio/index.html', true], ['shaper', '/apps/shaper/index.html', true], ['penplotter', '/apps/penplotter/index.html', false], ['trace', '/apps/trace/index.html', false]]; // [name, url, has the unit button]
const cdp = await launchBrowser({ tag: '1142', width: 1280, height: 800, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { port, send, evalJs, waitFor } = cdp;
try {
  for (const [w, h, phone] of [[390, 844, true], [360, 800, true], [1280, 800, false]]) {
    await send('Emulation.setDeviceMetricsOverride', phone ? { width: w, height: h, deviceScaleFactor: 2, mobile: true } : { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    await send('Emulation.setTouchEmulationEnabled', { enabled: phone, maxTouchPoints: 5 });
    for (const [name, url, unit] of hosts) {
      await cdp.navigate(`http://127.0.0.1:${port}${url}`, 10000);
      await waitFor(`!!document.querySelector('.sk-doctabs .sk-doctab')`, name + ' tab'); await sleep(1000);
      const m = await evalJs(`(() => { const hh = (s) => { const e = document.querySelector(s); return e ? Math.round(e.getBoundingClientRect().height * 10) / 10 : null; };
        const hd = document.querySelector('header.sk-header'); const r = document.querySelector('.sk-ribbon'); const cv = document.querySelector('canvas');
        const topOf = (e) => (e ? e.getBoundingClientRect().top : null); const sb = document.querySelector('.sk-doctabs').getBoundingClientRect().bottom;
        return { header: hd ? Math.round(hd.getBoundingClientRect().height * 10) / 10 : 0, strip: hh('.sk-doctabs'), chevron: hh('.sk-sidebar-chevron'), stage: hh('.sk-stage-switch'), tab: hh('.sk-doctab'), x: hh('.sk-doctab-x'),
          plus: hh('.sk-doctab-new'), unit: hh('.sk-unit-cycle'), below: Math.min(...[r, cv].filter((e) => e && e.getBoundingClientRect().height > 0).map(topOf).filter((t) => t >= 0)) >= sb - 0.5,
          unitPill: (() => { const u = document.querySelector('.sk-unit-cycle'); if (!u) return null; const cs = getComputedStyle(u); return Math.round((u.getBoundingClientRect().height - parseFloat(cs.borderTopWidth) - parseFloat(cs.borderBottomWidth)) * 10) / 10; })(),
          stagePill: (() => { const e = document.querySelector('.sk-stage-switch-name'); return e ? Math.round(e.getBoundingClientRect().height * 10) / 10 : null; })(),
          scrollW: document.documentElement.scrollWidth, vw: innerWidth }; })()`);
      const tag = `${name} @${w}x${h}: ${JSON.stringify(m)}: `;
      assert(m.scrollW <= m.vw, tag + 'no horizontal page scroll');
      if (phone) {
        for (const k of ['strip', 'chevron', 'stage', 'tab', 'x', 'plus']) assert(m[k] >= 44, tag + k + ' is >= 44 px tall');
        if (unit) { assert(m.unit >= 44, tag + 'the unit button hit box is >= 44 px tall'); assert.strictEqual(m.unitPill, m.stagePill, tag + "the unit button's drawn pill is the stage pill's height"); }
        assert.strictEqual(m.header, 0, tag + 'no header bar on a phone');
        assert.strictEqual(m.below, true, tag + 'the ribbon / canvas starts at or below the strip');
      } else {
        assert.strictEqual(m.header, 44, tag + 'desktop header 44 px (origin/main)');
        assert.strictEqual(m.strip, 33, tag + 'desktop strip 33 px (origin/main)');
        assert.strictEqual(m.tab, 32, tag + 'desktop tab 32 px (origin/main)');
      }
      console.log(tag.slice(0, -2));
    }
  }
  console.log('LIVE-OK TASK 1142: phone strip and controls >= 44 px in all four hosts at 390 and 360; desktop header 44 / strip 33 unchanged');
} finally { await cdp.close(); }
