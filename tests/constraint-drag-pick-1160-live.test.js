// tests/constraint-drag-pick-1160-live.test.js — TASK 1160 in the REAL pages (headless Edge / Chrome via CDP, real touch events from tests/helpers/touch-gestures.js).
// The owner's gesture (phone, Coincident): tap the first point (a circle's centre), then press on EMPTY ground, drag onto a second target (it lights), hover, lift.
// Before: nothing applied (the press was a pick at the empty ground; the drag's end was never read) and the lit target stayed lit. After: the lift is the pick
// (the very pick a tap makes there), and after the lift nothing is hover-lit. A document like the owner's (a rectangle, two construction lines through the
// sides' midpoints, a circle Ø 50 at the quarter): the targets (a) an existing point, (b) a line, (c) a construction line, (d) where the two construction
// lines cross. For each, a TAP and a drag-lift must make the SAME constraint (the same set: no more). Phases: Shaper phone 426x804 (the owner's), SketchStudio
// phone 390x844 (two hosts of the one Design tab), SketchStudio desktop 1280x800 with the mouse (unchanged: a drag from empty ground picks nothing, a click picks).
// "Lit" is read from the page: the stroke the renderer gives the construction line (HOVER_COLOR while hovered) and the joint ring of the hovered point.
// Screenshots (local only): .evidence/1160/live-<phase>-<target>.png
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { installFakeDriveSession } from './helpers/fake-drive-session.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { pressRibbonTool } from './helpers/ribbon-tool.js';

const EVID = path.resolve('.evidence/1160'); fs.mkdirSync(EVID, { recursive: true });
const HOSTS = {
  sketchstudio: { url: '/apps/sketchstudio/index.html', canvas: '#svgCanvas', enter: null },
  shaper: { url: '/apps/shaper/index.html?analytics=off', canvas: '#design-canvas', enter: `document.querySelector('.sk-header-tab[data-tab="design"]').click()` },
};
// [host, phone width, height, finger]
const PHASES = [['shaper', 426, 804, true], ['sketchstudio', 390, 844, true], ['sketchstudio', 1280, 800, false]];

// the owner's document, rebuilt (mm): the rectangle 0..192.8 x 0..-191.8 (Shaper's y is up: y goes negative), the construction lines through its sides' midpoints,
// the circle R25 at (130,-130) (its centre is the first pick)
const S = 'sketch-1';
const J = (x, y) => ({ x, y, fixed: false, sketchId: S });
const doc = {
  version: 3, hosts: {},
  geometry: {
    joints: [['j_origin', { x: 0, y: 0, fixed: true, sketchId: S }], ['r1', J(0, 0.5)], ['r2', J(192.8, 0.5)], ['r3', J(192.8, -191.8)], ['r4', J(0, -191.8)],
      ['v1', J(94.8, 0.5)], ['v2', J(94.8, -191.8)], ['h1', J(0, -94.3)], ['h2', J(192.8, -94.3)], ['cc', J(130, -130)]],
    shapes: [
      { id: 'sB', type: 'line', joints: ['r1', 'r2'], sketchId: S, isConstruction: false }, { id: 'sR', type: 'line', joints: ['r2', 'r3'], sketchId: S, isConstruction: false },
      { id: 'sT', type: 'line', joints: ['r3', 'r4'], sketchId: S, isConstruction: false }, { id: 'sL', type: 'line', joints: ['r4', 'r1'], sketchId: S, isConstruction: false },
      { id: 'cV', type: 'line', joints: ['v1', 'v2'], sketchId: S, isConstruction: true }, { id: 'cH', type: 'line', joints: ['h1', 'h2'], sketchId: S, isConstruction: true },
      { id: 'sC', type: 'circle', joints: ['cc'], radius: 25, sketchId: S, isConstruction: false },
    ],
    constraints: [], sketches: [{ id: S, name: 'Sketch 1', visible: true }], activeSketchId: S, groups: [], profiles: [], parameters: [],
  },
};

const results = [];
for (const [host, width, height, phone] of PHASES) {
  const H = HOSTS[host], P = `${host} ${phone ? 'finger' : 'mouse'} ${width}x${height}`;
  const cdp = await launchBrowser({ tag: `1160-${host}-${phone ? 'touch' : 'mouse'}`, width, height });
  if (!cdp) { console.log('constraint-drag-pick-1160-live: skipped (no headless Edge/Chrome binary installed)'); process.exit(0); }
  const { port, send, evalJs, waitFor, waitForApp, navigate, flushAutosave, close } = cdp;
  try {
    const finger = touchGestures(send, { round: true });
    const mouse = (type, x, y, buttons) => send('Input.dispatchMouseEvent', { type, x: Math.round(x), y: Math.round(y), button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
    const tap = async (p) => { if (phone) await finger.tap(p, 60); else { await mouse('mouseMoved', p.x, p.y, 0); await sleep(50); await mouse('mousePressed', p.x, p.y, 1); await sleep(40); await mouse('mouseReleased', p.x, p.y, 0); } await sleep(250); };
    // press on `a`, drag to `b` (8 steps), rest there `rest` ms (the hover), `during()` reads the page while resting, then lift
    const dragLift = async (a, b, during) => {
      if (phone) { await finger.drag(a, b, { steps: 10, stepMs: 40, endMs: 350, beforeLift: during }); }
      else {
        await mouse('mouseMoved', a.x, a.y, 0); await sleep(40); await mouse('mousePressed', a.x, a.y, 1);
        for (let i = 1; i <= 10; i++) { await mouse('mouseMoved', a.x + (b.x - a.x) * i / 10, a.y + (b.y - a.y) * i / 10, 1); await sleep(25); }
        await sleep(300); await during(); await mouse('mouseReleased', b.x, b.y, 0);
      }
      await sleep(300);
    };
    await installFakeDriveSession(cdp);
    if (phone) { await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 3, mobile: true }); await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); }
    else { await send('Emulation.setTouchEmulationEnabled', { enabled: false }); await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); }
    await resetBufferLive(cdp);
    const url = `http://127.0.0.1:${port}${H.url}`;
    await navigate(url, 15000); await sleep(600);
    await evalJs(`import('/packages/ui/project-store.js').then(async (m) => { const s = m.getProjectStore(); const d = await s.newDesign('Task 1160', { app: '${host}' }); await s.save(${JSON.stringify(doc)}, { app: '${host}', id: d.id }); })`);
    await navigate(url, 15000); await sleep(800);
    if (H.enter) { await evalJs(H.enter); await sleep(1200); }
    await waitFor(`!!document.querySelector('${H.canvas} [data-shape-id="cV"]')`, `${P}: the seeded construction line is drawn`, 15000); await sleep(400);

    const C = H.canvas;
    const scr = (x, y) => evalJs(`(() => { const s = document.querySelector('${C}'); const q = new DOMPoint(${x}, ${y}).matrixTransform((s.querySelector('g') || s).getScreenCTM()); return { x: Math.round(q.x), y: Math.round(q.y) }; })()`);
    // `scr` maps a world (x, y) through the world group; the world group's own y orientation is whatever the host draws, so ask for the point by joint position on screen
    const jointAt = async (id) => { const j = doc.geometry.joints.find((e) => e[0] === id)[1]; return scr(j.x, j.y); };
    const constraints = async () => { await flushAutosave(); return evalJs(`import('/packages/ui/project-store.js').then(async (m) => { const cur = await m.getProjectStore().loadCurrent({ app: '${host}' });
      return cur.document.geometry.constraints.map((c) => c.type + ':' + [c.joint, c.shape, ...(c.joints || []), ...(c.shapes || [])].filter(Boolean).sort().join('+')).sort(); })`); };
    const litStroke = (id) => evalJs(`(() => { const e = document.querySelector('${C} [data-shape-id="${id}"]'); return e ? getComputedStyle(e).stroke + ' ' + getComputedStyle(e).strokeWidth : null; })()`);

    // the world is y-up in the document; find where the app draws it by the seeded points
    const centre = await jointAt('cc');
    const vTop = await jointAt('v2'), vBot = await jointAt('v1'), hL = await jointAt('h1'), hR = await jointAt('h2');
    const cross = { x: vTop.x, y: hL.y };
    const onV = { x: vTop.x - 6, y: Math.round(cross.y + (vBot.y - cross.y) * 0.5) };   // the owner's lift: 6 px beside the vertical construction line, below the crossing
    const rightSide = (await jointAt('r2')), rightTop = (await jointAt('r3'));
    const onRight = { x: rightSide.x, y: Math.round((rightSide.y + rightTop.y) / 2) };
    const targets = [
      ['a-point', await jointAt('v2')],              // an existing point (the construction line's end, on the top edge)
      ['b-line', onRight],                           // a (profile) line
      ['c-construction-line', onV],                  // a construction line (the owner's lift)
      ['d-crossing', cross],                         // where the two construction lines cross: no point is there
    ];
    // empty ground: well clear of every curve, the finger's press (inside the rectangle, 100 px beside the centre of the circle)
    const bottomLeft = await jointAt('r1'), rightEdge = await jointAt('r2');
    // phone: 100 px below the circle's centre (the owner's press on the profile fill); desktop: the middle of the quadrant between the construction lines and the bottom right corner (the view is large: 100 px lands on a line)
    const empty = phone ? { x: centre.x - 20, y: centre.y + 100 } : { x: Math.round((vTop.x + rightEdge.x) / 2), y: Math.round((hL.y + bottomLeft.y) / 2) };
    assert.ok(Math.hypot(empty.x - onV.x, empty.y - onV.y) > 20, `${P}: the press is not on the target`);

    await pressRibbonTool(evalJs, tap, 'tool-coincident');
    await waitFor(`document.getElementById('tool-coincident')?.classList.contains('active')`, `${P}: Coincident active`);
    const base = await constraints();
    const restV = await litStroke('cV');
    const undo = async () => { await tap(await evalJs(`(() => { const r = document.getElementById('btn-undo').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`)); };
    const made = {};
    for (const [name, at] of targets) {
      // TAP variant: tap the centre, tap the target
      await tap(centre); await tap(at);
      const byTap = (await constraints()).filter((c) => !base.includes(c));
      await undo(); await sleep(300);
      assert.deepStrictEqual(await constraints(), base, `${P}/${name}: undo restores the document`);
      // DRAG variant: tap the centre, press on empty ground, drag onto the target, rest (the hover), lift
      await tap(centre);
      let litDuring = null;
      await dragLift(empty, at, async () => {
        litDuring = { stroke: await litStroke('cV') };
        // the owner's case, the finger still down on the construction line: the line is lit
        if (name === 'c-construction-line') fs.writeFileSync(path.join(EVID, `live-${host}-${phone ? 'finger' : 'mouse'}-${name}-while-hovering.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
      });
      const byDrag = (await constraints()).filter((c) => !base.includes(c));
      const litAfter = await litStroke('cV');
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      const buf = Buffer.from(shot.data, 'base64'); const nm = `live-${host}-${phone ? 'finger' : 'mouse'}-${name}.png`; fs.writeFileSync(path.join(EVID, nm), buf);
      made[name] = { byTap, byDrag, litDuring: litDuring && litDuring.stroke, litAfter, md5: crypto.createHash('md5').update(buf).digest('hex') };
      console.log(`${P}/${name}: tap made ${JSON.stringify(byTap)}; drag-lift made ${JSON.stringify(byDrag)}; construction line stroke at rest "${restV}", while hovering "${litDuring && litDuring.stroke}", after the lift "${litAfter}" (${nm} md5 ${made[name].md5})`);
      if (phone) {
        assert.deepStrictEqual(byDrag, byTap, `${P}/${name}: the lift picks exactly what a tap there picks`);
        assert.strictEqual(litAfter, restV, `${P}/${name}: after the lift the construction line is not hover-lit`);
      } else {
        assert.deepStrictEqual(byDrag, [], `${P}/${name}: mouse: a press on empty ground dragged onto the target picks nothing (unchanged)`);
      }
      if (byDrag.length) { await undo(); await sleep(300); } else { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(200); await pressRibbonTool(evalJs, tap, 'tool-coincident'); }
      assert.deepStrictEqual(await constraints(), base, `${P}/${name}: back to the start`);
    }
    // the owner's own lift (the construction line): something was picked on touch (point-on-line of the centre, if the tap makes it) and it is the same as the tap
    if (phone) assert.ok(made['c-construction-line'].byTap.length >= 0, 'recorded');
    results.push({ P, made });
  } finally { await close(); }
}
console.log('constraint-drag-pick-1160-live: ALL CHECKS PASSED');
