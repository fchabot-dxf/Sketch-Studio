// tests/helpers/phone-landscape.js — TASK 602 (one file per host runs it: tests/phone-landscape-<host>-live.test.js, so no file runs long): a phone held in LANDSCAPE (the short viewport, #ui/short-viewport.js) is usable in every host of the
// shared Design tab (SketchStudio, Shaper, Pen Plotter, Trace), at 844 x 390 and 780 x 360, real touch emulation (coarse pointer, mobile viewport):
//  - the canvas gets at least 60 % of the viewport height;
//  - the tool ribbon is a vertical icon RAIL on the left (column, <= 64 px wide, from under the header to the bottom), the canvas right of it; a real
//    finger swipe scrolls the rail;
//  - EVERY rail button is reachable (scrolled into the rail, inside the viewport, 44 x 44 px or more, nothing covers it) and every TOOL button
//    activates with a real tap (it becomes the one active button); the rect variants menu opens beside the rail and a tapped variant is chosen; the
//    Parameters window opens inside the viewport and closes;
//  - every other control on the screen (header, tab strip, canvas overlays, the SKETCHES box) is inside the viewport, 44 px or more, and not covered
//    (the point at its centre is the control). Pen Plotter's own Design panel (Document, colours, checkboxes) is checked too (TASK 608);
//  - the page does not scroll; the SKETCHES box starts collapsed, a tap expands it inside the canvas, a tap collapses it;
//  - SketchStudio: the status bar keeps only its icon buttons (Undo, Redo, Construction, Recenter, TASK 618), floating over the canvas's bottom edge; Log, Tune and the mag lens are folded away; Log is in the menu and opens the log; Export is in the menu, opens the
//    Export view, and the header's Design button comes back.
import { FOOTER_PHONE_MIN_W } from '../../packages/ui/footer-slot.js'; // TASK 776: THE phone footer width floor
import assert from 'node:assert';
import { launchBrowser, sleep } from './cdp-browser.js';
import { runHostShow } from './host-show.js';
import { touchGestures } from './touch-gestures.js';

export const LANDSCAPE_HOSTS = [
  { name: 'sketchstudio', url: '/apps/sketchstudio/index.html', canvas: '#svgCanvas' },
  { name: 'shaper', url: '/apps/shaper/index.html', canvas: '#design-canvas', enter: `document.querySelector('.sk-header-tab[data-tab="design"]').click()` },
  { name: 'penplotter', url: '/apps/penplotter/index.html', canvas: '#design-canvas', enter: `document.querySelector('.sk-header-tab[data-tab="design"]').click()` },
  { name: 'trace', url: '/apps/trace/index.html', canvas: '#design-canvas', enter: `document.querySelector('.sk-header-tab[data-tab="edit"]').click()` },
];
const SIZES = [{ w: 844, h: 390 }, { w: 780, h: 360 }];

/** Runs every landscape check for ONE host at both sizes (its own browser). */
export async function runPhoneLandscape(hostName) {
  const HOSTS = LANDSCAPE_HOSTS.filter((h) => h.name === hostName);
  if (HOSTS.length !== 1) throw new Error('phone-landscape: unknown host ' + hostName);
  const cdp = await launchBrowser({ tag: '602l-' + hostName, width: 844, height: 390 });
  if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); return; }
  const { port, send, evalJs, waitFor, navigate } = cdp;
  try {
    const finger = touchGestures(send, { id: 0 }); // TASK 1064: a real tap whose lift comes with the press (tests/helpers/touch-gestures.js)
    const tap = async (p) => { await finger.tap(p, 40); await sleep(250); };
    const rectOf = (expr) => evalJs(`(() => { const e = ${expr}; if (!e) return null; const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height, x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
    // the element at a point is `expr` or inside it
    const hits = (expr, p) => evalJs(`(() => { const e = ${expr}; const h = document.elementFromPoint(${p.x}, ${p.y}); return !!e && !!h && (e === h || e.contains(h)); })()`);
    // TASK S3: THE ribbon shown (Shaper's page also holds Prepare's operations toolbar, a ribbon of its own, hidden while Design shows)
    const R = `[...document.querySelectorAll('.sk-ribbon')].find((r) => r.getClientRects().length > 0)`;
    const btn = (i) => `${R}.querySelectorAll('.sk-ribbon-btn:not([hidden])')[${i}]`; // TASK 647: the tools in the bar (the rest are in the section dropdowns)

    for (const size of SIZES) {
      // no storage clearing between sizes (TASK 608): a window position remembered at the wider size is clamped whole inside the narrower screen
      await send('Emulation.setDeviceMetricsOverride', { width: size.w, height: size.h, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'landscapePrimary', angle: 90 } });
      await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      for (const h of HOSTS) {
        const tag = `${h.name} @${size.w}x${size.h}: `;
        await navigate(`http://127.0.0.1:${port}${h.url}`, 8000);
        if (h.enter) await runHostShow(waitFor, h.enter); // TASK 1064: once the page has the tab (no fixed 800 ms: 'Cannot read properties of null (reading 'click')' under load)
        await waitFor(`!!document.querySelector('.sk-ribbon .sk-ribbon-btn') && !!document.querySelector('.sk-browser .sk-sketch-node')`, tag + 'the Design view');
        await sleep(600);
        assert.strictEqual(await evalJs(`matchMedia('(pointer: coarse)').matches && matchMedia('(orientation: landscape)').matches`), true, tag + 'a coarse pointer, landscape');

        // canvas share, the rail, no header bar, no page scroll
        const cv = await rectOf(`document.querySelector('${h.canvas}')`);
        const rail = await rectOf(R);
        const stripRect = await rectOf(`document.querySelector('.sk-doctabs')`);
        const share = cv.h / size.h;
        assert(share >= 0.6, tag + `the canvas is ${Math.round(share * 100)} % of the height (>= 60 %): ${JSON.stringify(cv)}`);
        // TASK 676: the floating footer cluster lies FULLY INSIDE the canvas frame (bottom-left), inset at least as far as the canvas's top-right corner button
        const cornerBtn = await rectOf(`document.querySelector('.sk-canvas-corner button')`);
        const cornerInset = Math.min(cornerBtn.top - cv.top, cv.right - cornerBtn.right);
        assert(cornerInset >= 8 - 1, tag + 'the corner button is inset from the canvas: ' + cornerInset);
        const fbtns = await evalJs(`[...document.querySelectorAll('.sk-footer-btn, .sk-history-btn')].map((e) => { const r = e.getBoundingClientRect(); return { id: e.id, left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height }; }).filter((r) => r.w > 0)`);
        assert(fbtns.length >= 4, tag + 'the footer buttons are shown: ' + fbtns.length);
        for (const f of fbtns) {
          assert(f.h >= 44, tag + `footer button ${f.id} keeps 44 px (${f.h})`);
          assert(f.left - cv.left >= cornerInset - 0.5 && cv.bottom - f.bottom >= cornerInset - 0.5 && f.top >= cv.top && f.right <= cv.right,
            tag + `footer button ${f.id} lies inside the canvas, inset >= ${cornerInset} px (the corner button's): button ${JSON.stringify(f)}, canvas ${JSON.stringify(cv)}`);
        }
        assert.strictEqual(await evalJs(`getComputedStyle(${R}).flexDirection`), 'column', tag + 'the ribbon is a column (a rail)');
        assert.strictEqual(await evalJs(`getComputedStyle(document.querySelector('header.sk-header')).display`), 'none', tag + 'no header bar in short landscape');
        assert(rail.left <= 26 && rail.w <= 165 && rail.bottom >= size.h - 1 && rail.top >= (stripRect ? stripRect.bottom : 0) - 1, tag + 'the rail runs down the left edge beside the handle from under the tab strip: ' + JSON.stringify(rail));
        assert(cv.left >= rail.right - 1, tag + `the canvas is right of the rail (canvas ${cv.left}, rail ${rail.right})`);
        assert.strictEqual(await evalJs(`document.documentElement.scrollWidth <= innerWidth + 1 && document.documentElement.scrollHeight <= innerHeight + 1`), true, tag + 'the page does not scroll');
        // TASK 647: the rail never scrolls; each section (but Select) has its name beside its icons: the 44 px dropdown button
        assert.strictEqual(await evalJs(`(() => { const r = ${R}; return r.scrollHeight <= r.clientHeight; })()`), true, tag + 'the rail does not scroll');
        // (a section's `fixed` is its declaration's, data-fixed: Design's Select; TASK S3: Prepare's Recalculate)
        assert.strictEqual(await evalJs(`[...${R}.querySelectorAll('.sk-ribbon-group:not([data-fixed]) .sk-ribbon-group-label')].every((g) => { const r = g.getBoundingClientRect(); return g.tagName === 'BUTTON' && r.width >= 44 && r.height >= 44; }) && [...${R}.querySelectorAll('.sk-ribbon-group[data-fixed] .sk-ribbon-group-label')].every((g) => getComputedStyle(g).display === 'none') && ${R}.querySelectorAll('.sk-ribbon-group[data-fixed]').length > 0`), true, tag + 'every section name is a 44 px dropdown button in the rail; a fixed section (Select) has none');
        // TASK 676: no section name text on the rail; the tools are two per row; the open dropdown has the section's name as its header
        assert.strictEqual(await evalJs(`[...${R}.querySelectorAll('.sk-ribbon-group:not([data-fixed]) .sk-ribbon-group-label')].every((g) => getComputedStyle(g).fontSize === '0px')`), true, tag + 'no section label text is visible in the rail');
        const cols = await evalJs(`[...${R}.querySelectorAll('.sk-ribbon-group')].map((g) => { const xs = [...g.querySelectorAll('.sk-ribbon-btn:not([hidden])')].map((b) => Math.round(b.getBoundingClientRect().left)); return { n: xs.length, cols: new Set(xs).size }; })`);
        assert(cols.every((c) => c.cols <= 2) && cols.some((c) => c.n >= 2 && c.cols === 2), tag + 'the rail tools are in 2 columns: ' + JSON.stringify(cols));
        const sect = await evalJs(`(() => { const b = ${R}.querySelector('.sk-ribbon-group:not([data-fixed]) button.sk-ribbon-group-label'); b.click(); const h = document.querySelector('.sk-ribbon-sect-menu.show .sk-ribbon-sect-head'); const r = { name: b.textContent, head: h && h.textContent, shown: !!h && h.getBoundingClientRect().height > 0 }; b.click(); return r; })()`);
        assert(sect.shown && sect.head === sect.name && sect.name, tag + 'the expanded section dropdown shows its name as the header: ' + JSON.stringify(sect));

        // every rail button: reachable, 44 px, not covered; a tool button activates with a real tap
        const n = await evalJs(`${R}.querySelectorAll('.sk-ribbon-btn:not([hidden])').length`);
        const tapped = [];
        for (let i = 0; i < n; i++) {
          await evalJs(`${btn(i)}.scrollIntoView({ block: 'nearest' })`); await sleep(120);
          const b = await rectOf(btn(i));
          const info = await evalJs(`(() => { const b = ${btn(i)}; return { id: b.id, tool: b.dataset.tool || null, disabled: b.disabled, name: b.textContent.trim(), title: b.title }; })()`);
          const t = tag + `rail button ${info.id} "${info.name}"`;
          assert(info.name && info.title, t + ': keeps its label as the accessible name and the title');
          assert(b.w >= 44 && b.h >= 44, t + `: 44 px target (${b.w} x ${b.h})`);
          assert(b.top >= rail.top - 0.5 && b.bottom <= rail.bottom + 0.5 && b.left >= 0 && b.right <= rail.right + 0.5, t + ': inside the rail once scrolled to: ' + JSON.stringify(b));
          assert(await hits(btn(i), b), t + ': nothing covers it');
          if (info.tool && !info.disabled) {
            await tap(b);
            assert.strictEqual(await evalJs(`${btn(i)}.classList.contains('active') && ${R}.querySelectorAll('.sk-ribbon-btn.active').length === 1`), true, t + ': a real tap makes it the active tool');
            tapped.push(info.tool);
            if (info.tool === 'rect') {
              // the variants menu opens beside the rail, inside the viewport; a tapped variant is chosen
              await waitFor(`!!document.querySelector('.sk-ribbon-menu.show')`, t + ' variants menu');
              const items = await evalJs(`[...document.querySelectorAll('.sk-ribbon-menu.show .sk-ribbon-menu-item')].map((e) => { const r = e.getBoundingClientRect(); return { mode: e.dataset.mode, left: r.left, top: r.top, right: r.right, bottom: r.bottom, h: r.height, x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })`);
              assert.strictEqual(items.length, 3, t + ': three variants');
              for (const it of items) {
                assert(it.left >= rail.right - 1 && it.right <= size.w && it.top >= 0 && it.bottom <= size.h + 0.5 && it.h >= 44, t + ': variant inside the viewport, beside the rail, 44 px: ' + JSON.stringify(it));
                assert(await hits(`document.querySelector('.sk-ribbon-menu.show [data-mode="${it.mode}"]')`, it), t + `: variant ${it.mode} is not covered`);
              }
              const centre = items[1];
              await tap(centre);
              assert.strictEqual(await evalJs(`!document.querySelector('.sk-ribbon-menu.show') && document.querySelector('.sk-ribbon-menu [data-mode="${centre.mode}"]').classList.contains('active') && ${btn(i)}.classList.contains('active')`), true, t + ': the tapped variant is chosen, rect stays active');
            }
          }
        }
        // TASK 677: the Parameters button is in the footer's floating cluster (inside the canvas), not on the rail: a tap opens the window inside the
        // viewport (aria-expanded true), a second tap on the same button closes it; Trace has no Parameters button (O14)
        assert.strictEqual(await evalJs(`!${R}.querySelector('#btn-parameters')`), true, tag + 'no Parameters button on the rail');
        if (await evalJs(`!!document.getElementById('btn-parameters')`)) {
            const pSel = `document.getElementById('btn-parameters')`;
            const pb = await rectOf(pSel);
            assert(pb && pb.w >= FOOTER_PHONE_MIN_W - 0.5 && pb.h >= 44 && (await hits(pSel, pb)), tag + 'the footer Parameters button: 44 px high (FOOTER_PHONE_MIN_W wide, TASK 776), not covered: ' + JSON.stringify(pb));
            await tap(pb);
            const win = await rectOf(`document.querySelector('.sk-pwin')`);
            assert.strictEqual(await evalJs(`${pSel}.getAttribute('aria-expanded')`), 'true', tag + 'a tap opens the Parameters window');
            assert(win && win.left >= 0 && win.top >= 0 && win.right <= size.w + 0.5 && win.bottom <= size.h + 0.5, tag + 'the window is inside the viewport: ' + JSON.stringify(win));
            assert(await hits(pSel, pb), tag + 'the open window leaves the Parameters button uncovered');
            await tap(pb);
            assert.strictEqual(await evalJs(`${pSel}.getAttribute('aria-expanded')`), 'false', tag + 'a second tap closes it');
        }
        assert(tapped.includes('select') && tapped.includes('line') && tapped.includes('dim') && tapped.includes('coincident'), tag + 'tools tapped: ' + tapped.join(','));
        await evalJs(`document.getElementById('tool-select').scrollIntoView({ block: 'nearest' })`); await sleep(100);
        await tap(await rectOf(`document.getElementById('tool-select')`));

        // the SKETCHES box: collapsed in landscape; a tap expands it inside the canvas; a tap collapses it
        assert.strictEqual(await evalJs(`document.querySelector('.sk-browser').classList.contains('collapsed')`), true, tag + 'the SKETCHES box starts collapsed');
        const holder = await rectOf(`document.querySelector('.sk-browser').parentElement`);
        await tap(await rectOf(`document.querySelector('.sk-browser-toggle')`));
        const open = await rectOf(`document.querySelector('.sk-browser')`);
        assert.strictEqual(await evalJs(`document.querySelector('.sk-browser').classList.contains('collapsed')`), false, tag + 'a tap expands it');
        assert(open.top >= holder.top && open.bottom <= holder.bottom + 0.5 && open.left >= holder.left && open.right <= holder.right + 0.5, tag + 'expanded, it stays inside the canvas: ' + JSON.stringify({ open, holder }));
        await tap(await rectOf(`document.querySelector('.sk-browser-toggle')`));
        assert.strictEqual(await evalJs(`document.querySelector('.sk-browser').classList.contains('collapsed')`), true, tag + 'a tap collapses it');

        // every other control on the screen: inside the viewport, 44 px, not covered
        const others = await evalJs(`(() => { const out = []; 
          for (const e of document.querySelectorAll('button, input, select, a[href], [role=tab]')) {
            if (e.closest('.sk-ribbon') || e.closest('.sk-sidebar') ) continue;
            if (e.closest('#design-panel-actions')) e.scrollIntoView({ block: 'nearest' }); // TASK 608: Pen Plotter's panel scrolls; a control is checked where a finger reaches it
            const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
            let hidden = false; for (let p = e; p; p = p.parentElement) { const c = getComputedStyle(p); if (c.display === 'none' || c.visibility === 'hidden') { hidden = true; break; } } if (hidden) continue;
            const hit = document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2));
            out.push({ inStrip: !!e.closest('.sk-doctabs'), inFooter: !!e.closest('.sk-footer, .sk-statusbar'), id: (e.id || e.className || e.tagName).toString().slice(0, 40), text: (e.textContent || '').trim().slice(0, 14), left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height, free: !!hit && (hit === e || e.contains(hit)) });
          } return out; })()`);
        assert(others.length >= 3, tag + 'header / canvas controls found: ' + others.length);
        for (const c of others) {
          const t = tag + `control ${c.id} "${c.text}"`;
          assert(c.left >= -0.5 && c.top >= -0.5 && c.right <= size.w + 0.5 && c.bottom <= size.h + 0.5, t + ' is inside the viewport: ' + JSON.stringify(c));
          const strip = /sk-doctab/.test(c.id) || c.inStrip; // TASK 768: a control IN the strip (the Save button where the header is hidden) is a strip control. TASK 608 (owner ruling, relaxes 562): the tab strip is a thin 31 px row: every tab / x / + is at least 24 x 24 (WCAG 2.2 AA) and fills the row
          const minW = (strip ? 24 : (c.inFooter ? FOOTER_PHONE_MIN_W - 0.5 : 43.5)); // TASK 776: the footer's nine buttons (Save and the account too) are FOOTER_PHONE_MIN_W wide, 44 px high, so the cluster ends before a host's right-hand panel
          const minH = strip ? 24 : 43.5;
          assert(c.w >= minW && c.h >= minH, t + ` target size (${Math.round(c.w)} x ${Math.round(c.h)})`);
          assert(c.free, t + ' is not covered by anything');
        }

        if (h.name === 'sketchstudio') {
          // Log & Tune moved to ☰ menu; legacy MAG LENS removed; Log and Export are in the menu
          assert.strictEqual(await evalJs(`!!document.querySelector('#status-diag-slot, #btn-tuning-toggle, #btn-mag-toggle')`), false, tag + 'Log, Tune and MAG LENS removed from footer');
          assert.strictEqual(await evalJs(`!!document.getElementById('viewport-size')`), false, tag + 'no VIEW readout');
          assert.strictEqual(await evalJs(`!!document.getElementById('save-status')`), false, tag + 'no "Saved" text');
          await tap(await rectOf(`document.querySelector('.sk-sidebar-chevron')`)); await sleep(300);
          await evalJs(`document.querySelector('.sk-sidebar-item[data-action="log"]').scrollIntoView({ block: 'nearest' })`); await sleep(100); // the menu scrolls
          const log = await rectOf(`document.querySelector('.sk-sidebar-item[data-action="log"]')`);
          assert(log && log.h >= 44 && log.bottom <= size.h + 0.5, tag + 'the menu has Log: ' + JSON.stringify(log));
          await tap(log);
          assert.strictEqual(await evalJs(`!document.querySelector('.sk-diag-panel').classList.contains('sk-hidden')`), true, tag + 'Log from the menu opens the log');
          await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await sleep(200);
          await tap(await rectOf(`document.querySelector('.sk-sidebar-chevron')`)); await sleep(300);
          await evalJs(`document.querySelector('.sk-sidebar-item[data-action="export"]').scrollIntoView({ block: 'nearest' })`); await sleep(100);
          await tap(await rectOf(`document.querySelector('.sk-sidebar-item[data-action="export"]')`));
          assert.strictEqual(await evalJs(`!document.getElementById('export-panel').classList.contains('hidden') && getComputedStyle(document.getElementById('toolsRibbon')).display === 'none'`), true, tag + 'Export from the menu shows the Export view');
          await tap(await rectOf(`document.querySelector('.sk-sidebar-chevron')`)); await sleep(300);
          await tap(await rectOf(`document.querySelector('.sk-sidebar-stage[data-tab="design"]')`));
          assert.strictEqual(await evalJs(`document.getElementById('export-panel').classList.contains('hidden') && getComputedStyle(document.getElementById('toolsRibbon')).display !== 'none'`), true, tag + 'the sidebar Design button brings the Design view back');
        }
        console.log(`phone-landscape ${tag}canvas ${Math.round(share * 100)} % (${Math.round(cv.h)} px), rail ${Math.round(rail.w)} px wide, ${n} rail buttons reachable, ${tapped.length} tools tapped, ${others.length} other controls ok`);
      }
    }
    console.log(`LIVE-OK phone-landscape ${hostName}: 844x390 and 780x360: canvas >= 60 %, rail, every tool reachable + tapped, controls 44 px and uncovered`);
  } finally { await cdp.close(); }
}
