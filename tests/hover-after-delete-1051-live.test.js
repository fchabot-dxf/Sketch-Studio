// tests/hover-after-delete-1051-live.test.js -- TASK 1051 (BUG-480) in the REAL SketchStudio (headless, REAL mouse and keys via CDP), desktop 1280x800 and
// phone 390x800: hover a constraint glyph (its bound line lights in the glyph-hover colour), click it, press Delete, and move NO mouse: the bound line
// is not lit any more (the hover used to name the deleted constraint until the next mouse move). Screenshots (EVIDENCE_DIR, when set): before / after.
import assert from 'node:assert';
global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { launchBrowser, sleep, sendRealKey } from './helpers/cdp-browser.js';
import { installFakeDriveSession } from './helpers/fake-drive-session.js';

const J = (x, y) => ({ x, y, fixed: false, sketchId: 'sketch-1' });
const DOC = { version: 3, hosts: {}, geometry: {
  joints: [['j_origin', { x: 0, y: 0, fixed: true, sketchId: 'sketch-1' }], ['r1', J(10, 10)], ['r2', J(50, 10)], ['r3', J(50, 40)], ['r4', J(10, 40)]],
  shapes: [['rE1', 'r1', 'r2'], ['rE2', 'r2', 'r3'], ['rE3', 'r3', 'r4'], ['rE4', 'r4', 'r1']]
    .map(([id, a, b]) => ({ id, type: 'line', joints: [a, b], sketchId: 'sketch-1', isConstruction: false })),
  constraints: [{ type: 'horizontal', joints: ['r1', 'r2'] }, { type: 'vertical', joints: ['r2', 'r3'] }, { type: 'horizontal', joints: ['r3', 'r4'] }, { type: 'vertical', joints: ['r4', 'r1'] }],
  sketches: [{ id: 'sketch-1', name: 'Sketch 1', visible: true }], activeSketchId: 'sketch-1', groups: [], profiles: [], parameters: [] } };

for (const [label, width, height] of [['desktop', 1280, 800], ['phone', 390, 800]]) {
  const cdp = await launchBrowser({ tag: '1051' + label, width, height });
  if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); break; }
  const { port, send, evalJs, navigate, waitForApp } = cdp;
  await installFakeDriveSession(cdp);
  const md5s = [];
  try {
    const url = `http://127.0.0.1:${port}/apps/sketchstudio/index.html`;
    const mouse = (type, x, y, buttons, clickCount) => send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : (clickCount || 1) });
    const lit = () => evalJs(`(() => { const ls = {}; for (const e of document.querySelectorAll('#svgCanvas line.shape-elem')) { const st = e.getAttribute('style') || '', m = st.match(/var\\((--sk-[a-z-]+)/) || st.match(/stroke:\\s*(#[0-9a-fA-F]{6})/); ls[e.dataset.shapeId] = m ? m[1] : null; }
      return JSON.stringify(Object.keys(ls).filter((id) => ['--sk-glyph-hover', '--sk-glyph-selected', '--sk-selection', '--sk-hover'].includes(ls[id]) || /#017afd/i.test(ls[id] || '')).sort()); })()`).then(JSON.parse);
    const glyphScreen = (ct, cj0) => evalJs(`(() => { const g = document.querySelector('#svgCanvas g.constraint-glyph[data-ctype="${ct}"][data-cj0="${cj0}"]'); if (!g) return null; const r = g.getBoundingClientRect(); return JSON.stringify({ x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }); })()`).then((s) => s && JSON.parse(s));
    const shot = async (name, G) => {
      const r = await send('Page.captureScreenshot', { format: 'png', clip: { x: Math.max(0, G.x - 110), y: Math.max(0, G.y - 70), width: 200, height: 140, scale: 3 } });
      const buf = Buffer.from(r.data, 'base64');
      if (process.env.EVIDENCE_DIR) fs.writeFileSync(path.join(process.env.EVIDENCE_DIR, name), buf);
      md5s.push(name + '=' + createHash('md5').update(buf).digest('hex'));
    };
    await navigate(url, 8000); await waitForApp('svgCanvas');
    await evalJs(`(async () => { localStorage.clear(); localStorage.setItem('sketch-studio-settings', JSON.stringify({ GRID_MAGNETISM: 0.001, GLYPH_OFFSET_PX: 16 })); const dbs = indexedDB.databases ? await indexedDB.databases() : []; await Promise.all(dbs.map(d => new Promise(r => { const q = indexedDB.deleteDatabase(d.name); q.onsuccess = q.onerror = q.onblocked = () => r(); }))); return true; })()`);
    await navigate(url, 8000); await waitForApp('svgCanvas');
    await evalJs(`import('/packages/ui/project-store.js').then(async (m) => { const s = m.getProjectStore(); const d = await s.newDesign('Task 1051', { app: 'sketchstudio' }); await s.save(${JSON.stringify(DOC)}, { app: 'sketchstudio', id: d.id }); return d.id; })`);
    await navigate(url, 8000); await waitForApp('svgCanvas'); await sleep(600);
    await evalJs(`document.getElementById('tool-select').click()`); await sleep(150);
    const G = await glyphScreen('vertical', 'r2');
    assert.ok(G, label + ': the V glyph is drawn');
    await mouse('mouseMoved', G.x, G.y, 0); await sleep(300);
    const before = await lit();
    assert.deepStrictEqual(before, ['rE2'], label + ': the hovered glyph lights the line it binds');
    await shot(`1051-${label}-hover.png`, G);
    await mouse('mousePressed', G.x, G.y, 1, 1); await sleep(60); await mouse('mouseReleased', G.x, G.y, 0, 1); await sleep(200);
    await sendRealKey(send, 'Delete', 'Delete', 46); await sleep(500); // NO mouse move after the Delete
    const gone = await glyphScreen('vertical', 'r2');
    assert.strictEqual(gone, null, label + ': the constraint (its glyph) is deleted');
    const after = await lit();
    assert.deepStrictEqual(after, [], label + ': no geometry stays lit after the delete (no mouse move)');
    await shot(`1051-${label}-after-delete.png`, G);
    console.log(`${label}: lit before delete [${before}], after delete [${after}]; ` + md5s.join(' '));
  } finally { await cdp.close(); }
}
console.log('hover-after-delete-1051-live.test.js: ok');
