// tests/stage-switch-1110-live.test.js — TASK 1110 (owner, 2026-12-03: "keep the current layout but add the workspace toggle between quick menu and file tabs";
// "a toggle that pops the different workspace choice in a small dropdown, styled"; "no chevron on it, just the name"). Live headless, real touch.
// Where the header hides (a phone 390x844, a phone turned 844x390), the document tab strip holds a WORKSPACE SWITCH between the drawer's chevron and the
// first document tab (app-sidebar.js stageSwitch, mounted by the strip as the chevron is): it shows the current stage's name only; a tap drops THE shared
// menu (context-menu.js showContextMenu, anchored under it) listing the host's declared stages, the current one checked; picking one runs the drawer's
// own stage pick (the drawer's stage button then shows it active, the header's tab too, <html data-sk-stage>). The drawer keeps its stage buttons.
// Desktop 1280x800: no switch (the header holds the stages). Every host has 2+ stages (Shaper, Pen Plotter, Trace: 3; SketchStudio: 2): each one's
// switch lists exactly its drawer's stages; a host with one stage or none would get no switch (checked on the factory, as no host declares one).
// Screenshots of the strip (zoomed) and of the open menu: .evidence/1110.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';

const EVID = path.join(process.cwd(), '.evidence', '1110');
const SHAPER = { name: 'shaper', url: '/apps/shaper/index.html', stages: [['design', 'Design'], ['prepare', 'Toolpath'], ['review', 'Simulation']] };
const OTHERS = [
  { name: 'sketchstudio', url: '/apps/sketchstudio/index.html', stages: [['design', 'Design'], ['drawing', 'Drawing']] },
  { name: 'penplotter', url: '/apps/penplotter/index.html', stages: [['design', 'Design'], ['toolpath', 'Prepare'], ['export', 'Export']] },
  { name: 'trace', url: '/apps/trace/index.html', stages: [['trace', 'Trace'], ['edit', 'Design'], ['export', 'Export']] },
];

await (async () => {
  const cdp = await launchBrowser({ tag: '1110', width: 390, height: 844 });
  if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); return; }
  const { port, send, evalJs, waitFor, navigate, close } = cdp;
  try {
    fs.mkdirSync(EVID, { recursive: true });
    const finger = touchGestures(send, { id: 0 });
    const tap = async (p) => { await finger.tap(p, 40); await sleep(400); };
    const mid = (r) => ({ x: r.l + r.w / 2, y: r.t + r.h / 2 });
    const rect = (sel) => evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; })()`);
    const shown = (sel) => evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return !!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none'; })()`);
    const shot = async (name, clip) => {
      const s = await send('Page.captureScreenshot', { format: 'png', clip: { x: clip.l, y: clip.t, width: clip.w, height: clip.h, scale: 3 } });
      fs.writeFileSync(path.join(EVID, name), Buffer.from(s.data, 'base64'));
    };
    const menuRows = () => evalJs(`(() => { const m = document.querySelector('.sk-context-menu'); if (!m) return null; return [...m.querySelectorAll('.sk-context-item')].map((r) => { const b = r.getBoundingClientRect(); return { id: r.dataset.id, label: r.textContent.replace('✓', '').trim(), checked: r.getAttribute('aria-checked'), h: b.height }; }); })()`);
    const drawerStages = async () => { // opened through the chevron (the drawer draws its body when it opens), read, then closed again
      await tap(mid(await rect('.sk-sidebar-chevron')));
      const r = await evalJs(`[...document.querySelectorAll('.sk-sidebar .sk-sidebar-stage')].map((b) => ({ id: b.dataset.tab, label: b.textContent.trim(), active: b.classList.contains('active'), shown: b.getClientRects().length > 0 }))`);
      await evalJs(`document.querySelector('.sk-sidebar-chevron').click()`); await sleep(300);
      return r;
    };
    const load = async (h, tag) => {
      await resetBufferLive(cdp);
      await navigate(`http://127.0.0.1:${port}${h.url}`, 8000);
      await waitFor(`!!document.querySelector('.sk-doctab') && !!document.querySelector('.sk-sidebar-chevron') && !!document.querySelector('.sk-header-tab[data-tab="${h.stages[0][0]}"]')`, tag + 'strip and chevron');
      await evalJs(`document.querySelector('.sk-header-tab[data-tab="${h.stages[0][0]}"]').click()`); await sleep(700); // the stage is remembered between loads: start from the first
    };

    // desktop: the header holds the stages; no switch
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await load(SHAPER, 'shaper desktop: ');
    assert.strictEqual(await shown('.sk-header-tab[data-tab="prepare"]'), true, 'shaper desktop: the header shows the stages');
    assert.strictEqual(await shown('.sk-stage-switch'), false, 'shaper desktop: no workspace switch');

    for (const [w, hgt] of [[390, 844], [844, 390]]) {
      const land = w > hgt;
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: hgt, deviceScaleFactor: 2, mobile: true, screenOrientation: land ? { type: 'landscapePrimary', angle: 90 } : { type: 'portraitPrimary', angle: 0 } });
      await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      const tag = `shaper ${w}x${hgt}: `;
      await load(SHAPER, tag);
      const strip = await rect('.sk-doctabs');
      await shot(`strip-shaper-${w}x${hgt}.png`, { l: 0, t: strip.t, w: Math.min(w, 420), h: strip.h });
      assert.strictEqual(await shown('.sk-header'), false, tag + 'the header is hidden');
      assert.strictEqual(await shown('.sk-stage-switch'), true, tag + 'the workspace switch is shown');
      const chev = await rect('.sk-sidebar-chevron'), sw = await rect('.sk-stage-switch'), tab = await rect('.sk-doctab');
      assert(chev.r <= sw.l + 0.5 && sw.r <= tab.l + 0.5, tag + `between the chevron and the first tab: ${JSON.stringify({ chev, sw, tab })}`);
      assert(sw.t >= strip.t - 0.5 && sw.b <= strip.b + 0.5 && sw.h >= chev.h - 0.5 && sw.w >= 44, tag + `inside the strip, as tall as the chevron, 44 px wide or more: ${JSON.stringify({ sw, chev, strip })}`);
      assert.strictEqual(await evalJs(`document.querySelector('.sk-stage-switch').textContent.trim()`), 'Design', tag + 'it shows the current stage\'s name only');
      assert.strictEqual(await evalJs(`document.querySelector('.sk-stage-switch svg')`), null, tag + 'no icon, no chevron in it');

      // the menu: the stages, the current one checked, anchored under the switch
      await tap(mid(sw));
      let rows = await menuRows();
      assert.deepStrictEqual(rows && rows.map((r) => [r.id, r.label, r.checked]), SHAPER.stages.map(([id, label]) => [id, label, id === 'design' ? 'true' : 'false']), tag + 'the menu lists the stages, Design checked: ' + JSON.stringify(rows));
      assert(rows.every((r) => r.h >= 43.5), tag + '44 px rows: ' + JSON.stringify(rows));
      const m = await rect('.sk-context-menu');
      assert(Math.abs(m.l - sw.l) <= 1 && m.t >= sw.b - 0.5 && m.t <= sw.b + 8, tag + `the menu drops down from the switch: ${JSON.stringify({ m, sw })}`);
      await shot(`menu-open-shaper-${w}x${hgt}.png`, { l: 0, t: strip.t, w: Math.min(w, 420), h: Math.min(hgt - strip.t, m.b - strip.t + 12) });
      await tap(mid(sw));
      assert.strictEqual(await menuRows(), null, tag + 'a second tap on the switch closes the menu');
      await tap(mid(sw)); await tap({ x: w / 2, y: hgt / 2 });
      assert.strictEqual(await menuRows(), null, tag + 'a tap outside closes the menu');
      assert.strictEqual(await evalJs(`document.documentElement.dataset.skStage`), 'design', tag + 'a tap outside picks nothing');

      // pick Prepare: the same state the drawer's Prepare button gives
      await tap(mid(sw));
      await tap(mid(await rect('.sk-context-menu .sk-context-item[data-id="prepare"]'))); await sleep(500);
      assert.strictEqual(await menuRows(), null, tag + 'a pick closes the menu');
      assert.strictEqual(await evalJs(`document.querySelector('.sk-stage-switch').textContent.trim()`), 'Toolpath', tag + 'the switch shows Toolpath');
      assert.strictEqual(await evalJs(`document.documentElement.dataset.skStage`), 'prepare', tag + '<html data-sk-stage> = prepare');
      assert.strictEqual(await evalJs(`document.querySelector('.sk-header-tab.active') && document.querySelector('.sk-header-tab.active').dataset.tab`), 'prepare', tag + 'the header\'s tab follows');
      let ds = await drawerStages();
      assert.deepStrictEqual(ds.map((s) => [s.id, s.label, s.active, s.shown]), SHAPER.stages.map(([id, label]) => [id, label, id === 'prepare', true]), tag + 'the drawer keeps its stage buttons, Prepare active: ' + JSON.stringify(ds));

      // the drawer's own Design button: the switch follows it
      await tap(mid(await rect('.sk-sidebar-chevron')));
      await tap(mid(await rect('.sk-sidebar .sk-sidebar-stage[data-tab="design"]'))); await sleep(500);
      assert.strictEqual(await evalJs(`document.querySelector('.sk-sidebar').classList.contains('open')`), false, tag + 'the drawer\'s stage button closes the drawer');
      assert.strictEqual(await evalJs(`document.querySelector('.sk-stage-switch').textContent.trim() + '|' + document.documentElement.dataset.skStage`), 'Design|design', tag + 'the switch follows the drawer\'s pick');

      // back and forth through the switch: Simulation, then Design again
      await tap(mid(await rect('.sk-stage-switch')));
      await tap(mid(await rect('.sk-context-menu .sk-context-item[data-id="review"]'))); await sleep(500);
      assert.strictEqual(await evalJs(`document.querySelector('.sk-stage-switch').textContent.trim() + '|' + document.documentElement.dataset.skStage`), 'Simulation|review', tag + 'Simulation picked');
      const swE = await rect('.sk-stage-switch'), tabE = await rect('.sk-doctab');
      assert(swE.r <= tabE.l + 0.5, tag + 'in Simulation the switch still sits before the first tab: ' + JSON.stringify({ swE, tabE }));
      await tap(mid(swE));
      rows = await menuRows();
      assert.deepStrictEqual(rows.filter((r) => r.checked === 'true').map((r) => r.id), ['review'], tag + 'Simulation checked');
      await tap(mid(await rect('.sk-context-menu .sk-context-item[data-id="design"]'))); await sleep(500);
      assert.strictEqual(await evalJs(`document.querySelector('.sk-stage-switch').textContent.trim() + '|' + document.documentElement.dataset.skStage`), 'Design|design', tag + 'back to Design');
      ds = await drawerStages();
      assert.deepStrictEqual(ds.filter((s) => s.active).map((s) => s.id), ['design'], tag + 'the drawer shows Design active');
      await shot(`strip-shaper-${w}x${hgt}-design.png`, { l: 0, t: strip.t, w: Math.min(w, 420), h: strip.h });
      if (land) continue;
      // the tabs still scroll as before, under the chevron and the switch, which stay put
      for (let i = 0; i < 3; i++) { // "+" then the template modal's Blank design
        await evalJs(`document.querySelector('.sk-doctab-new').click()`);
        await waitFor(`!!document.querySelector('.sk-tp-card[data-template="blank"]')`, tag + 'the template modal');
        await evalJs(`document.querySelector('.sk-tp-card[data-template="blank"]').click()`); await sleep(600);
      }
      await waitFor(`document.querySelectorAll('.sk-doctab').length === 4`, tag + 'four tabs');
      await evalJs(`(() => { const s = document.querySelector('.sk-doctabs'); s.scrollLeft = s.scrollWidth; })()`); await sleep(300);
      const scrolled = await evalJs(`document.querySelector('.sk-doctabs').scrollLeft`);
      assert(scrolled > 0, tag + 'four tabs overflow the strip: it scrolls ' + scrolled);
      const chevS = await rect('.sk-sidebar-chevron'), swS = await rect('.sk-stage-switch');
      assert(chevS.l === chev.l && swS.l === sw.l, tag + 'the chevron and the switch stay put while the tabs scroll: ' + JSON.stringify({ chev, chevS, sw, swS }));
      assert.strictEqual(await evalJs(`document.querySelector('.sk-stage-switch').contains(document.elementFromPoint(${swS.l + swS.w / 2}, ${swS.t + swS.h / 2}))`), true, tag + 'no tab covers the switch');
      await shot(`strip-shaper-${w}x${hgt}-scrolled.png`, { l: 0, t: strip.t, w: Math.min(w, 420), h: strip.h });
      // a tab made active while it sits under the pinned chevron + switch is scrolled clear of them (document-tabs.js keeps the active tab in view)
      await evalJs(`(() => { const s = document.querySelector('.sk-doctabs'); s.scrollLeft = s.scrollWidth; document.querySelectorAll('.sk-doctab-main')[0].click(); })()`);
      await waitFor(`document.querySelectorAll('.sk-doctab')[0].classList.contains('active')`, tag + 'the first tab active');
      await sleep(300);
      const first = await rect('.sk-doctab'), swF = await rect('.sk-stage-switch');
      assert(first.l >= swF.r - 0.5, tag + 'the active first tab is clear of the switch: ' + JSON.stringify({ first, swF }));
    }

    // the other hosts on the phone: each switch lists exactly that host's drawer stages
    for (const h of OTHERS) {
      const tag = `${h.name} 390x844: `;
      await load(h, tag);
      assert.strictEqual(await shown('.sk-stage-switch'), true, tag + 'the switch is shown (the host declares ' + h.stages.length + ' stages)');
      const chev = await rect('.sk-sidebar-chevron'), sw = await rect('.sk-stage-switch'), tab = await rect('.sk-doctab');
      assert(chev.r <= sw.l + 0.5 && sw.r <= tab.l + 0.5, tag + `between the chevron and the first tab: ${JSON.stringify({ chev, sw, tab })}`);
      assert.strictEqual(await evalJs(`document.querySelector('.sk-stage-switch').textContent.trim()`), h.stages[0][1], tag + 'it shows the current stage');
      await tap(mid(sw));
      const rows = await menuRows();
      assert(rows, tag + 'the menu opened');
      assert.deepStrictEqual(rows.map((r) => [r.id, r.label]), h.stages, tag + 'the menu lists the host\'s stages: ' + JSON.stringify(rows));
      await tap({ x: 380, y: 600 });
      const drawer = await drawerStages();
      assert.deepStrictEqual(drawer.map((s) => [s.id, s.label]), h.stages, tag + 'the drawer keeps the same stage buttons');
    }

    // a host with one stage or none (no host declares one): the factory builds no switch
    const none = await evalJs(`(async () => { const { createAppSidebar } = await import('/packages/ui/app-sidebar.js');
      const out = [];
      for (const stages of [[], [{ id: 'only', label: 'Only' }]]) { const s = createAppSidebar({ current: 'shaper', stages }); out.push(s.stageSwitch === null); s.destroy(); }
      return out; })()`);
    assert.deepStrictEqual(none, [true, true], 'no switch for a host with no stage or one stage');

    console.log('LIVE-OK stage-switch-1110: the workspace switch between the chevron and the first tab (Shaper 390x844 + 844x390), its menu lists the stages and picks through the drawer\'s path; none on desktop; every host lists its own stages; none for 0 or 1 stage');
  } finally { await close(); }
})();
