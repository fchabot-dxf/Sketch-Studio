// tests/ok-lit-1119-live.test.js — TASK 1119 (owner 2026-12-04: "forget the dot. Remove it. And just make the OK button light up if any change is made in the reopened op";
// "not a dimming, but a change of color"; "White ring that glows"; "Yes pulse"). In the real Shaper page, desktop 1280 x 800 (mouse) and phone 390 x 844 (real touch:
// tests/helpers/touch-gestures.js), each phase from a cleared buffer (resetBufferLive), one rectangle:
//  1. a NEW Pocket (the operations toolbar's button on the selected rectangle, its bit picked): OK lit; its Clearing set to Spiral (Passes); OK;
//  2. reopened (its list row's Edit): OK NOT lit, pressable as today (not disabled, no aria-disabled, opacity 1, its fill today's accent); no tab dot anywhere;
//  3. its Stepover's + pressed (Passes): OK LIT (the same fill, a white ring, a glow); OK's box the same as unlit (the glow is a box-shadow: no layout change); the
//     glow not clipped: it is drawn INSIDE OK (every shadow inset: OK sits at the scrolling .cut-body's right and bottom edges, which clip), and every ancestor of
//     OK that clips holds OK's box;
//  4. the Stepover's - pressed (back to the value it opened with): not lit; + again: lit; OK; reopened: not lit; Cancel.
// Screenshots (.evidence/1119/): <device>-reopened-unlit.png / <device>-changed-lit.png (the card: its tab bar and its bottom bar, 2x) and <device>-ok-lit-crop.png (the
// lit OK, 3x). The pulse is frozen at its peak (50 %, the strongest glow) for the lit captures (document.getAnimations: the capture only; measured before freezing).
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { okLive, openOpLive } from './helpers/prepare-open-live.js';
import { pickOpenLive } from './bits-1111.js'; // TASK 1111: a new operation picks a bit

const EVID = path.resolve('.evidence/1119');
fs.mkdirSync(EVID, { recursive: true });

const cdp = await launchBrowser({ tag: '1119-ok-lit', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { port, send, ws, evalJs, waitFor, waitForApp, navigate, close } = cdp;
const problems = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') problems.push('exception: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 400));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + JSON.stringify(m.params.args.map((a) => a.value ?? a.description)).slice(0, 400));
});

try {
  let touch = false;
  const finger = touchGestures(send, { id: 0 });
  const mouse = (type, x, y, buttons = 0) => send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
  const press = async (x, y) => {
    if (touch) await finger.tap({ x, y }, 40);
    else { await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, 1); await sleep(40); await mouse('mouseReleased', x, y); }
    await sleep(250);
  };
  const shot = async (name, sel, scale = 2, pad = 4) => { // a crop of the element (and `pad` px round it) at `scale` times its size (legible)
    const clip = await evalJs(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); const x = Math.max(0, r.left - ${pad}), y = Math.max(0, r.top - ${pad});
      return { x, y, width: Math.min(innerWidth, r.right + ${pad}) - x, height: Math.min(innerHeight, r.bottom + ${pad}) - y, scale: ${scale} }; })()`);
    const { data } = await send('Page.captureScreenshot', { format: 'png', clip });
    fs.writeFileSync(path.join(EVID, name), Buffer.from(data, 'base64'));
    console.log('screenshot ' + path.join(EVID, name));
  };
  const boxOf = (sel) => evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e || !e.getClientRects().length) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const hit = document.elementFromPoint(x, y);
    return { x, y, inView: x >= 0 && y >= 0 && x < innerWidth && y < innerHeight, onTop: !!hit && (hit === e || e.contains(hit)), hit: hit ? hit.tagName + '.' + hit.className : null }; })()`);
  const clickEl = async (sel) => { const p = await boxOf(sel); assert.ok(p && p.onTop, `${sel} is on screen and not covered: ${JSON.stringify(p)}`); await press(p.x, p.y); return p; };
  const t = { evalJs, waitFor, clickEl };
  const activeStage = () => evalJs(`(() => { const e = document.querySelector('.sk-sidebar-stage.active') || document.querySelector('.sk-header-tab.active'); return e ? e.dataset.tab : null; })()`);
  const openMode = async (mode) => {
    for (let i = 0; i < 5 && await activeStage() !== mode; i++) {
      if (!await evalJs(`(() => { const h = document.querySelector('.sk-header-tab[data-tab="${mode}"]'); return !!h && h.getClientRects().length > 0; })()`)) { // no header tab (a phone): the drawer's stage
        if (!await evalJs(`document.querySelector('.sk-sidebar').classList.contains('open')`)) await clickEl('.sk-sidebar-chevron');
        await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'the drawer opens'); await sleep(300);
        await clickEl(`.sk-sidebar-stage[data-tab="${mode}"]`);
      } else await clickEl(`.sk-header-tab[data-tab="${mode}"]`);
      await sleep(400);
    }
    assert.strictEqual(await activeStage(), mode, 'the ' + mode + ' stage opens');
  };
  const load = async () => {
    await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000);
    await waitForApp('design-canvas');
    await waitFor(`!!document.querySelector('.sk-header-tab[data-tab="design"], .sk-sidebar-chevron')`, 'shaper app ready');
    await waitFor('!!(window.__designController && window.__designController.state)', 'design controller ready');
    await evalJs(`import('/packages/core/settings-manager.js').then((m) => { m.default.set('DOC_UNIT', 'mm'); m.default.set('LENGTH_PRECISION', null); })`);
  };
  const draw = () => evalJs(`(() => {
    const st = window.__designController.state;
    for (const k of [...st.joints.keys()]) st.joints.delete(k);
    st.shapes.length = 0; st.constraints.length = 0;
    [[0, 0], [120, 0], [120, 70], [0, 70]].forEach(([x, y], i) => st.joints.set('j' + i, { x, y }));
    for (let i = 0; i < 4; i++) st.shapes.push({ id: 's' + i, type: 'line', joints: ['j' + i, 'j' + ((i + 1) % 4)] });
    st.saveState('draw');
    return st.shapes.length; })()`);
  const selectAt = async (D, [x, y]) => { // the rectangle selected by a real press on its edge (the view centred on it; on a phone left of the card's column)
    const w = 160;
    await evalJs(`window.__prepareView.setView({ x: ${x} + ${touch ? 0.22 : 0} * ${w}, y: ${y}, w: ${w} })`);
    await sleep(200);
    const p = await evalJs(`(() => { const svg = document.getElementById('prepare-canvas'); const pt = svg.createSVGPoint(); pt.x = ${x}; pt.y = ${y};
      const s = pt.matrixTransform(svg.getScreenCTM()), x = Math.round(s.x), y = Math.round(s.y), hit = document.elementFromPoint(x, y);
      return { x, y, onCanvas: !!hit && svg.contains(hit) }; })()`);
    assert.ok(p.onCanvas, `${D}: the rectangle at ${x}, ${y} is on the canvas, nothing over it: ${JSON.stringify(p)}`);
    await press(p.x, p.y);
    await waitFor(`window.__prepareView.selectedTargets().length === 1`, `${D}: the rectangle selected`);
  };
  const pressType = async (id) => { // the operations toolbar's button, or (not in the bar: a phone) its row in the Operations dropdown
    if (await evalJs(`!document.getElementById('op-type-${id}').hidden && !!document.getElementById('op-type-${id}').getClientRects().length`)) await clickEl(`#op-type-${id}`);
    else {
      await clickEl('#prepare-ribbon .sk-ribbon-group[data-section="operations"] button.sk-ribbon-group-label');
      await clickEl(`.sk-ribbon-sect-menu.show .sk-ribbon-sect-item[data-id="op-type-${id}"]`);
    }
    await waitFor(`!document.querySelector('#prepare-panel .cut-actions').hidden && !!window.__prepareView.activeOp() && window.__prepareView.activeOp().type === ${JSON.stringify(id)}`, `the toolbar's ${id}: a new operation, open`, 60000);
    await pickOpenLive({ evalJs }); // TASK 1111: its bit
    await sleep(300);
  };
  // OK now: lit, pressable, its look and box; every ancestor that clips, and whether it holds OK's box
  const okNow = () => evalJs(`(() => { const b = document.querySelector('#prepare-panel .cut-ok'), cs = getComputedStyle(b), r = b.getBoundingClientRect();
    const clips = [];
    for (let e = b.parentElement; e && e !== document.body; e = e.parentElement) {
      const s = getComputedStyle(e); if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      const a = e.getBoundingClientRect();
      clips.push({ el: e.tagName + (e.id ? '#' + e.id : '') + '.' + [...e.classList].join('.'), overflow: s.overflowX + '/' + s.overflowY,
        holds: a.left <= r.left + 0.5 && a.right >= r.right - 0.5 && a.top <= r.top + 0.5 && a.bottom >= r.bottom - 0.5,
        room: { left: Math.round(r.left - a.left), right: Math.round(a.right - r.right), top: Math.round(r.top - a.top), bottom: Math.round(a.bottom - r.bottom) } });
    }
    return { lit: b.classList.contains('is-lit'), disabled: b.disabled, ariaDisabled: b.getAttribute('aria-disabled'), opacity: cs.opacity, filter: cs.filter, bg: cs.backgroundColor,
      shadow: cs.boxShadow, anim: cs.animationName, box: [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10), clips,
      dots: document.querySelectorAll('.cut-tab-dot').length }; })()`);
  const stepover = () => evalJs(`window.__prepareView.activeOp().settings.stepover ?? null`);

  const phase = async (D, size) => {
    const bad = [];
    const check = (ok, msg) => { if (!ok) bad.push(msg); console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); };
    await resetBufferLive(cdp);
    if (touch) await send('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'portraitPrimary', angle: 0 } });
    if (touch) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await load();
    await openMode('design');
    assert.strictEqual(await draw(), 4, D + ': drawn');
    await openMode('prepare');
    if (touch && !await evalJs(`document.querySelector('#prepare-ops .ops-body').hidden`)) await clickEl('#prepare-ops .ops-head'); // the folded Operations bar keeps the canvas free
    // 1. a new Pocket: lit; Spiral; OK
    await selectAt(D, [60, 0]);
    await pressType('pocket');
    const opId = await evalJs(`window.__prepareView.activeOp().id`);
    const n0 = await okNow();
    check(n0.lit, `${D}: a NEW Pocket: OK lit from the start (${JSON.stringify({ lit: n0.lit, shadow: n0.shadow })})`);
    await clickEl('#prepare-panel .cut-tab[data-tab="passes"]');
    await clickEl('#prepare-panel .cut-clear-trigger');
    await waitFor(`!document.querySelector('.cut-clear-pop').hidden`, D + ': the Clearing menu');
    await clickEl('.cut-clear-opt[data-clearing="linked"]');
    await waitFor(`document.querySelector('.cut-clear-pop').hidden`, D + ': the Clearing menu closes');
    await okLive(t);
    await waitFor(`!window.__prepareView.activeOp()`, `${D}: OK: the card closed`);
    // 2. reopened: not lit, pressable as today, no dot
    await openOpLive(t, opId);
    await sleep(300);
    const s0 = await stepover();
    const u = await okNow();
    check(!u.lit, `${D}: reopened: OK not lit`);
    check(!u.disabled && u.ariaDisabled === null && u.opacity === '1' && u.filter === 'none' && u.bg === 'rgb(44, 101, 255)' && u.shadow === 'none' && u.anim === 'none',
      `${D}: the unlit OK is today's: pressable, opacity 1, no filter, the accent fill #2C65FF, no ring, no pulse: ${JSON.stringify({ disabled: u.disabled, ariaDisabled: u.ariaDisabled, opacity: u.opacity, filter: u.filter, bg: u.bg, shadow: u.shadow, anim: u.anim })}`);
    check(u.dots === 0, `${D}: no tab dot (${u.dots})`);
    await clickEl('#prepare-panel .cut-tab[data-tab="passes"]');
    await sleep(200);
    await shot(`${D}-reopened-unlit.png`, '#prepare-panel .cut-card');
    // 3. the Stepover's +: lit
    await clickEl('#prepare-panel .cut-row[data-row="stepover"] .cut-step[data-d="1"]');
    await sleep(300);
    const s1 = await stepover();
    const l = await okNow();
    check(s1 !== s0 && l.lit, `${D}: the Stepover's + (${s0} -> ${s1}): OK lit`);
    const layers = l.shadow.split(/,(?![^(]*\))/).map((x) => x.trim());
    check(l.bg === u.bg && layers.length === 2 && layers[0] === 'rgb(255, 255, 255) 0px 0px 0px 2px inset' && /^(rgba\(255, 255, 255, [\d.]+\)|oklab\(0\.99\d* [-\d.e]+ [-\d.e]+ \/ [\d.]+\)) 0px 0px [\d.]+px( [\d.]+px)? inset$/.test(layers[1]),
      `${D}: lit = the same fill + a white ring + a white glow, both inside OK (inset: never clipped): ${JSON.stringify({ bg: l.bg, layers })}`);
    check(l.anim === 'cut-ok-glow' && !l.disabled && l.opacity === '1', `${D}: the glow pulses (${l.anim}); OK pressable, opacity 1`);
    check(JSON.stringify(l.box) === JSON.stringify(u.box), `${D}: OK's box the same lit and unlit (the glow moves nothing): ${JSON.stringify(u.box)} / ${JSON.stringify(l.box)}`);
    check(l.clips.every((c) => c.holds), `${D}: OK (and its glow, inside it) is inside every clipping ancestor: ${JSON.stringify(l.clips)}`);
    console.log(`${D}: clipping ancestors of OK: ${JSON.stringify(l.clips)}`);
    await evalJs(`(() => { for (const a of document.querySelector('#prepare-panel .cut-ok').getAnimations()) { a.pause(); a.currentTime = 900; } })()`); // the pulse's peak, for the captures only
    await shot(`${D}-changed-lit.png`, '#prepare-panel .cut-card');
    await shot(`${D}-ok-lit-crop.png`, '#prepare-panel .cut-actions', 3, 18);
    await evalJs(`(() => { for (const a of document.querySelector('#prepare-panel .cut-ok').getAnimations()) a.play(); })()`);
    // 4. back: not lit; + again: lit; OK; reopened: not lit
    await clickEl('#prepare-panel .cut-row[data-row="stepover"] .cut-step[data-d="-1"]');
    await sleep(300);
    const b = await okNow();
    check((await stepover()) === s0 && !b.lit, `${D}: the Stepover's - (back to ${s0}, as opened): OK not lit`);
    await clickEl('#prepare-panel .cut-row[data-row="stepover"] .cut-step[data-d="1"]');
    await sleep(300);
    check((await okNow()).lit, `${D}: + again: lit`);
    await okLive(t);
    await waitFor(`!window.__prepareView.activeOp()`, `${D}: OK: the card closed`);
    await openOpLive(t, opId);
    await sleep(300);
    const r = await okNow();
    check((await stepover()) === s1 && !r.lit && r.dots === 0, `${D}: OK kept ${s1}; reopened: OK not lit, no dot`);
    await clickEl('#prepare-panel .cut-cancel');
    await sleep(200);
    assert.deepStrictEqual(bad, [], `${D}: every check`);
  };

  const failed = [];
  for (const [D, size, finger] of [['desktop', [1280, 800], false], ['phone', [390, 844], true]]) {
    touch = finger;
    try { await phase(D, size); } catch (e) { failed.push(D + ': ' + e.message); console.log(`FAIL ${D}: ` + e.message); }
  }
  assert.deepStrictEqual(failed, [], 'every phase');
  assert.deepStrictEqual(problems, [], 'no console error / page exception');
  console.log('ok-lit-1119-live.test.js: ok');
} finally {
  await close();
}
