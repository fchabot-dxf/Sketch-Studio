// tests/audits/undo-audit-1057-live.mjs — TASK 1057 (AUDIT ONLY, outside the gate): undo / redo through the REAL page (headless Edge / Chrome via
// CDP): the desktop keys Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z (real key events, 1280 x 800 mouse) and the footer Undo / Redo buttons (the phone's only
// Undo / Redo: 390 x 844 touch), mid-draw and mid-drag Undo, and a page RELOAD (what history survives). Rows `ROW L-xx | ...`.
// What is compared: SketchStudio and Trace have no page handle on their state, so their drawing is read from the canvas (every [data-shape-id]
// element with its geometry attributes, the dimension labels' text: the SIGNATURE); Shaper's Design tab exposes its controller
// (window.__designController), so its document is compared deep (shapes, joints, constraints). Screenshots in .evidence/1057/ (local only).
// Run: node tests/audits/undo-audit-1057-live.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { launchBrowser, sleep, sendRealKey } from '../helpers/cdp-browser.js';
import { installFakeDriveSession } from '../helpers/fake-drive-session.js';
import { resetBufferLive } from '../helpers/reset-buffer.js';
import { pressRibbonTool } from '../helpers/ribbon-tool.js';

const EVID = path.resolve('.evidence/1057'); fs.mkdirSync(EVID, { recursive: true });
const row = (id, t) => console.log(`ROW ${id} | ${t}`);
const cdp = await launchBrowser({ tag: '1057-undo', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { port, send, evalJs, waitFor, navigate, waitForApp, flushAutosave } = cdp;
const HOSTS = {
  sketchstudio: { url: '/apps/sketchstudio/index.html', canvas: '#svgCanvas', canvasId: 'svgCanvas', show: null, stateExpr: null },
  shaper: { url: '/apps/shaper/index.html', canvas: '#design-canvas', canvasId: 'design-canvas', show: `document.querySelector('.sk-header-tab[data-tab="design"]').click()`, stateExpr: 'window.__designController.state' },
  trace: { url: '/apps/trace/index.html', canvas: '#design-canvas', canvasId: 'design-canvas', show: `document.querySelector('.sk-header-tab[data-tab="edit"]').click()`, stateExpr: null },
  penplotter: { url: '/apps/penplotter/index.html', canvas: '#design-canvas', canvasId: 'design-canvas', show: `document.querySelector('.sk-header-tab[data-tab="design"]').click()`, stateExpr: 'window.__sketch.controller.state' },
};
let H = HOSTS.sketchstudio, phone = false;
const mouse = (type, x, y, buttons, clickCount = 1) => send('Input.dispatchMouseEvent', { type, x: Math.round(x), y: Math.round(y), button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : clickCount });
const T = (type, pts) => send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: Math.round(p.x), y: Math.round(p.y), id: i + 1, radiusX: 1, radiusY: 1, force: 1 })) });
const tap = async (p, hold = 70) => { await T('touchStart', [p]); await sleep(hold); await T('touchEnd', []); await sleep(450); };
const click = async (p) => { await mouse('mouseMoved', p.x, p.y, 0); await sleep(40); await mouse('mousePressed', p.x, p.y, 1); await sleep(40); await mouse('mouseReleased', p.x, p.y, 0); await sleep(300); };
const press = (p) => (phone ? tap(p) : click(p));
const key = (k, code, vk, mods = 0, text = '') => sendRealKey(send, k, code, vk, mods, text).then(() => sleep(350));
const K = { undo: () => key('z', 'KeyZ', 90, 2), redoY: () => key('y', 'KeyY', 89, 2), redoSZ: () => key('Z', 'KeyZ', 90, 10), esc: () => key('Escape', 'Escape', 27) };
const centre = (sel) => evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, disabled: !!e.disabled, shown: r.width > 0 && getComputedStyle(e).display !== 'none' }; })()`);
const footer = async (which) => { const b = await centre('#btn-' + which); if (!b || !b.shown) return 'NOT SHOWN'; if (b.disabled) return 'DISABLED'; await press(b); return 'pressed'; };
const footState = async () => { const u = await centre('#btn-undo'), r = await centre('#btn-redo'); return `footer Undo ${u ? (u.disabled ? 'disabled' : 'enabled') : 'none'} Redo ${r ? (r.disabled ? 'disabled' : 'enabled') : 'none'}`; };
const ribbon = (id) => pressRibbonTool(evalJs, press, id);
/** the drawing: deep (a host with a state handle) or the canvas signature */
const sig = () => evalJs(`(() => {
  const st = ${H.stateExpr || 'null'};
  const r6 = (v) => (typeof v === 'number' ? +v.toFixed(6) : v);
  if (st) return JSON.stringify({ shapes: st.shapes.filter((s) => !String(s.id).startsWith('ref_')).map((s) => JSON.parse(JSON.stringify(s, (k, v) => (k.startsWith('__') ? undefined : r6(v))))),
    joints: [...st.joints].map(([id, j]) => [id, r6(j.x), r6(j.y), !!j.fixed]).sort((a, b) => (a[0] < b[0] ? -1 : 1)),
    constraints: st.constraints.filter((c) => c && c.type !== 'mouse_spring').map((c) => JSON.parse(JSON.stringify(c, (k, v) => (k === 'glyphPos' || k === 'labelPos' || k === 'labelAngle' || k.startsWith('__') ? undefined : r6(v))))) });
  const svg = document.querySelector('${H.canvas}');
  const shapes = [...svg.querySelectorAll('[data-shape-id]')].map((e) => e.dataset.shapeId + ':' + e.tagName + ':' + ['x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'd', 'points'].map((a) => e.getAttribute(a)).filter((v) => v != null).map((v) => v.replace(/-?\\d+\\.\\d+/g, (m) => (+m).toFixed(3))).join(',')).sort();
  const labels = [...svg.querySelectorAll('.dim-label')].map((e) => e.textContent.trim()).sort();
  return JSON.stringify({ shapes, labels });
})()`);
const count = (s) => { const o = JSON.parse(s); return `${new Set((o.shapes || []).map((x) => (typeof x === 'string' ? x.split(':')[0] : x.id))).size} shapes${o.labels ? ' ' + o.labels.length + ' labels' : ' ' + (o.constraints || []).length + ' cons'}`; };
const rel = (s, named) => { for (const [n, v] of Object.entries(named)) if (s === v) return n; return 'OTHER (' + count(s) + ')'; };
const activeTool = () => evalJs(`(() => { const b = document.querySelector('.sk-ribbon-btn.active'); return b ? b.id : null; })()`);
const shot = async (name, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 2 } } : {}) }); const b = Buffer.from(r.data, 'base64'); fs.writeFileSync(path.join(EVID, name), b); return `${name} md5 ${crypto.createHash('md5').update(b).digest('hex')}`; };
async function openPage(hostName, isPhone, { reset = true } = {}) {
  H = HOSTS[hostName]; phone = isPhone;
  await installFakeDriveSession(cdp);
  if (phone) { await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }); await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); }
  else { await send('Emulation.setTouchEmulationEnabled', { enabled: false }); await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }); }
  if (reset) await resetBufferLive(cdp);
  await navigate(`http://127.0.0.1:${port}${H.url}`, 15000);
  if (H.show) { await sleep(500); await evalJs(H.show); }
  await waitForApp(H.canvasId); await sleep(600);
}
/** the canvas centre (screen px) and a line drawn with the Line tool 160 px long (presses), 60 px above the centre */
let A = null, B = null;
async function drawLine(dy = -60) {
  const r = await centre(H.canvas);
  A = { x: r.x - 80, y: r.y + dy }; B = { x: r.x + 80, y: r.y + dy + 20 };
  await ribbon('tool-line'); await press(A); await press(B);
  if (!phone) { await K.esc(); await K.esc(); }
  await ribbon('tool-select'); await sleep(250);
}
const UNDO = () => (phone ? footer('undo') : K.undo());
const REDO = () => (phone ? footer('redo') : K.redoY());

try {
  // ---- L-01..L-04: SketchStudio, desktop keys and phone buttons
  for (const isPhone of [false, true]) {
    const P = isPhone ? 'phone' : 'desktop';
    await openPage('sketchstudio', isPhone);
    const s0 = await sig(); const f0 = await footState();
    await drawLine(); const s1 = await sig(); const f1 = await footState();
    const shotAfter = await shot(`L-01-${P}-drawn.png`);
    await UNDO(); const u = await sig(); const fu = await footState();
    const shotUndo = await shot(`L-01-${P}-undone.png`);
    await REDO(); const r = await sig();
    let extra = '';
    if (!isPhone) {
      await K.undo(); const u2 = await sig(); await K.redoSZ(); const r2 = await sig();
      await footer('undo'); const u3 = await sig(); await footer('redo'); const r3 = await sig();
      extra = ` | Ctrl+Z again ${rel(u2, { BEFORE: s0, AFTER: s1 })}, Ctrl+Shift+Z ${rel(r2, { BEFORE: s0, AFTER: s1 })} | footer Undo ${rel(u3, { BEFORE: s0, AFTER: s1 })}, footer Redo ${rel(r3, { BEFORE: s0, AFTER: s1 })}`;
    }
    row(`L-01-${P}`, `SketchStudio ${P}: a line drawn (${count(s1)}), ${isPhone ? 'footer Undo tap' : 'Ctrl+Z'} -> ${rel(u, { BEFORE: s0, AFTER: s1 })}; ${isPhone ? 'footer Redo tap' : 'Ctrl+Y'} -> ${rel(r, { BEFORE: s0, AFTER: s1 })}${extra} | ${f0} / after draw ${f1} / after undo ${fu} | ${shotAfter} | ${shotUndo}`);

    // L-02: mid-draw Undo (the Line tool after its first press)
    { const sB = await sig(); await ribbon('tool-line'); const r0 = await centre(H.canvas); await press({ x: r0.x - 60, y: r0.y + 60 });
      const mid = await sig(); const toolMid = await activeTool();
      const k = await UNDO(); const sk = await sig(); const toolK = await activeTool();
      await press({ x: r0.x + 60, y: r0.y + 80 }); const sNext = await sig(); if (!isPhone) { await K.esc(); await K.esc(); } await ribbon('tool-select'); await sleep(200); const sEnd = await sig();
      row(`L-02-${P}`, `SketchStudio ${P}: Line tool, 1st ${isPhone ? 'tap' : 'click'}, then ${isPhone ? 'footer Undo (' + k + ')' : 'Ctrl+Z'} | in draw ${rel(mid, { BEFORE: sB })} tool ${toolMid} | after the undo ${rel(sk, { BEFORE: sB })} tool ${toolK} | next ${isPhone ? 'tap' : 'click'} ${rel(sNext, { BEFORE: sB })} | end ${rel(sEnd, { BEFORE: sB })} (${count(sEnd)})`); }

    // L-03: mid-drag Undo (desktop: the key while the mouse button is held; phone: a second finger cannot press the footer mid-drag, so the
    // phone row is the drag then the footer Undo)
    { const before = await sig();
      if (!isPhone) {
        await mouse('mouseMoved', B.x, B.y, 0); await sleep(60); await mouse('mousePressed', B.x, B.y, 1); await sleep(60);
        for (let i = 1; i <= 5; i++) { await mouse('mouseMoved', B.x + i * 8, B.y + i * 6, 1); await sleep(40); }
        const mid = await sig();
        await K.undo(); const sk = await sig();
        for (let i = 6; i <= 10; i++) { await mouse('mouseMoved', B.x + i * 8, B.y + i * 6, 1); await sleep(40); }
        await mouse('mouseReleased', B.x + 80, B.y + 60, 0); await sleep(300); const end = await sig();
        await K.undo(); const n1 = await sig(); await K.redoY(); const n2 = await sig();
        row(`L-03-${P}`, `SketchStudio desktop: a line END dragged, Ctrl+Z with the button held, more moves, release | in drag ${rel(mid, { BEFORE: before })} | after the key ${rel(sk, { BEFORE: before, 'IN-DRAG': mid })} | after release ${rel(end, { BEFORE: before, 'IN-DRAG': mid })} | then Ctrl+Z ${rel(n1, { BEFORE: before, 'RELEASED': end, 'EMPTY': s0 })} | then Ctrl+Y ${rel(n2, { BEFORE: before, 'RELEASED': end })}`);
      } else {
        await T('touchStart', [B]); await sleep(80); for (let i = 1; i <= 6; i++) { await T('touchMove', [{ x: B.x + i * 8, y: B.y + i * 8 }]); await sleep(40); } await T('touchEnd', []); await sleep(400);
        const dragged = await sig(); await footer('undo'); const u1 = await sig(); await footer('redo'); const r1 = await sig();
        row(`L-03-${P}`, `SketchStudio phone: a line END touch-dragged, then footer Undo -> ${rel(u1, { BEFORE: before, DRAGGED: dragged })}, footer Redo -> ${rel(r1, { BEFORE: before, DRAGGED: dragged })}`);
      }
    }

    // L-04: save + RELOAD: what the page shows, and what Undo can do
    { const before = await sig(); await flushAutosave(); await openPage('sketchstudio', isPhone, { reset: false }); const back = await sig(); const f = await footState();
      const k = await UNDO(); const after = await sig();
      row(`L-04-${P}`, `SketchStudio ${P}: page RELOAD (autosave flushed, same profile) | drawing ${back === before ? 'SAME' : 'DIFF ' + count(back) + ' vs ' + count(before)} | ${f} | ${isPhone ? 'footer Undo ' + k : 'Ctrl+Z'} after reload: ${after === back ? 'does nothing' : 'CHANGED (' + count(after) + ')'}`); }
  }

  // ---- L-05: Shaper desktop, deep compare (window.__designController.state)
  await openPage('shaper', false);
  { const s0 = await sig(); await drawLine(); const s1 = await sig();
    await K.undo(); const u = await sig(); await K.redoY(); const r = await sig(); await K.undo(); await K.redoSZ(); const r2 = await sig(); await footer('undo'); const u3 = await sig(); await footer('redo'); const r3 = await sig();
    row('L-05', `Shaper desktop (deep state compare): a line drawn (${count(s1)}) | Ctrl+Z ${rel(u, { BEFORE: s0, AFTER: s1 })} | Ctrl+Y ${rel(r, { BEFORE: s0, AFTER: s1 })} | Ctrl+Shift+Z ${rel(r2, { BEFORE: s0, AFTER: s1 })} | footer Undo ${rel(u3, { BEFORE: s0, AFTER: s1 })} | footer Redo ${rel(r3, { BEFORE: s0, AFTER: s1 })}`); }
  // L-06: Shaper phone, the same line with the footer buttons
  await openPage('shaper', true);
  { const s0 = await sig(); await drawLine(); const s1 = await sig(); const k1 = await footer('undo'); const u = await sig(); const k2 = await footer('redo'); const r = await sig();
    row('L-06', `Shaper phone (deep): a line drawn by taps (${count(s1)}) | footer Undo ${k1} -> ${rel(u, { BEFORE: s0, AFTER: s1 })} | footer Redo ${k2} -> ${rel(r, { BEFORE: s0, AFTER: s1 })}`); }

  // ---- L-07: Trace's Edit tab (the shared sketch history), desktop keys + footer
  await openPage('trace', false);
  { const s0 = await sig(); await drawLine(); const s1 = await sig(); await K.undo(); const u = await sig(); await K.redoY(); const r = await sig(); await footer('undo'); const u3 = await sig(); await footer('redo'); const r3 = await sig();
    const f = await footState();
    await evalJs(`document.querySelector('.sk-header-tab[data-tab="trace"]').click()`); await sleep(400); const fT = await footState(); await K.undo(); await evalJs(`document.querySelector('.sk-header-tab[data-tab="edit"]').click()`); await sleep(400); const afterTrace = await sig();
    row('L-07', `Trace desktop, Edit tab: a line drawn (${count(s1)}) | Ctrl+Z ${rel(u, { BEFORE: s0, AFTER: s1 })} | Ctrl+Y ${rel(r, { BEFORE: s0, AFTER: s1 })} | footer Undo ${rel(u3, { BEFORE: s0, AFTER: s1 })} | footer Redo ${rel(r3, { BEFORE: s0, AFTER: s1 })} | on Edit ${f} | on the Trace tab ${fT}; Ctrl+Z pressed on the Trace tab, back on Edit: ${rel(afterTrace, { BEFORE: s0, AFTER: s1 })}`); }

  // ---- L-08: Pen Plotter, the Toolpath stage's own history across a RELOAD (node cannot measure it: the module keeps its stacks)
  await openPage('penplotter', false);
  { await drawLine();
    const tps = () => evalJs(`(async () => { const m = await import('/apps/penplotter/src/state.js'); return m.state.toolpaths.map((t) => t.id).join(','); })()`);
    await evalJs(`document.querySelector('.sk-header-tab[data-tab="toolpath"]').click()`); await sleep(500);
    const t0 = await tps(); const b = await centre('#addOutlineTp'); if (b) await press(b); await sleep(300); const t1 = await tps(); const f1 = await footState();
    await K.undo(); const t2 = await tps(); await K.redoY(); const t3 = await tps();
    await flushAutosave(); await openPage('penplotter', false, { reset: false }); await evalJs(`document.querySelector('.sk-header-tab[data-tab="toolpath"]').click()`); await sleep(500);
    const t4 = await tps(); const f4 = await footState(); await K.undo(); const t5 = await tps();
    row('L-08', `Pen Plotter desktop, Toolpath stage: toolpaths [${t0}] -> + Outline [${t1}] (${f1}) | Ctrl+Z [${t2}] | Ctrl+Y [${t3}] | RELOAD: [${t4}] ${f4} | Ctrl+Z after reload [${t5}]`); }
  // ---- L-09: Pen Plotter Toolpath stage: a CHECKBOX of the active layer clicked ("Draw outline"), then Ctrl+Z (the focus stays on the checkbox)
  { const tp = () => evalJs(`(async () => { const m = await import('/apps/penplotter/src/state.js'); return m.state.toolpaths.map((t) => t.id + ':' + (t.drawOutline !== false)).join(','); })()`);
    const boxAt = () => evalJs(`(() => { const l = [...document.querySelectorAll('label')].find((x) => x.textContent.trim() === 'Draw outline'); const b = l && l.parentElement.querySelector('input[type="checkbox"]'); if (!b) return null; b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    const b = await boxAt(); const t0 = await tp();
    if (!b) row('L-09', 'no Draw outline checkbox on the Toolpath stage (toolpaths ' + t0 + ')');
    else {
      await click(b); const t1 = await tp(); const focus = await evalJs(`(() => { const a = document.activeElement; return a ? a.tagName + (a.type ? '[' + a.type + ']' : '') : 'none'; })()`);
      await K.undo(); const t2 = await tp(); const f2 = await footState();
      await footer('undo'); const t3 = await tp();
      row('L-09', `Pen Plotter desktop, Toolpath stage: "Draw outline" checkbox clicked: [${t0}] -> [${t1}], focus ${focus} | Ctrl+Z -> [${t2}] (${f2}) | footer Undo -> [${t3}]`);
    }
  }
} catch (e) {
  row('L-ERR', 'PROBE THREW ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' / ') : e));
} finally {
  await cdp.close();
}
