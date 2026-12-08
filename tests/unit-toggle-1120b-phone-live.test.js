// tests/unit-toggle-1120b-phone-live.test.js — TASK 1120b (owner: one 44 px button): on a phone (390 x 844, touch: tests/helpers/touch-gestures.js) the header
// is hidden, and the open design's unit toggle (#ui/unit-toggle.js, declared by SketchStudio and Shaper) is ONE button at the end of the document tab strip row:
// it shows the design's unit; a tap switches to the other one (the dimensions relabel); Settings > Units agrees; the unit is saved with the design (the
// downloaded file says it, a reload shows it). The strip does not scroll (chevron, stage pill, the tab at or above its minimum, "+", the button). A real browser
// (the files audit kit: the FAKE session only, no real Drive). Screenshots: .evidence/1120. Run: node tests/unit-toggle-1120b-phone-live.test.js
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { startKit, sleep, CANVAS, REPO_ROOT } from './audits/files-audit-1024-kit.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { typedRect, labelsOf, unitShown, saveAsFile, pressSel } from './helpers/doc-unit-1120-live.js';

const BTN = '.sk-doctabs .sk-unit-cycle';
const button = (k) => k.evalJs(`(() => { const b = document.querySelector('${BTN}'); const r = b.getBoundingClientRect(); return { text: b.textContent, aria: b.getAttribute('aria-label'), w: Math.round(r.width), shown: getComputedStyle(b).display !== 'none' }; })()`);
const strip = (k) => k.evalJs(`(() => { const s = document.querySelector('.sk-doctabs'); const tab = s.querySelector('.sk-doctab').getBoundingClientRect(); return { w: s.clientWidth, sw: s.scrollWidth, tab: Math.round(tab.width), kids: [...s.children].map((c) => String(c.className).split(' ')[0]) }; })()`);
async function shotStrip(k, file) {
  const r = await k.evalJs(`(() => { const b = document.querySelector('.sk-doctabs').getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; })()`);
  const s = await k.send('Page.captureScreenshot', { format: 'png', clip: { x: r.x, y: r.y, width: r.w, height: r.h + 4, scale: 1 } }); // the phone renders at 2x
  const buf = Buffer.from(s.data, 'base64');
  fs.mkdirSync(path.join(REPO_ROOT, '.evidence', '1120'), { recursive: true });
  fs.writeFileSync(path.join(REPO_ROOT, '.evidence', '1120', file), buf);
  console.log(`screenshot .evidence/1120/${file} md5=${crypto.createHash('md5').update(buf).digest('hex')}`);
}

const k = await startKit({ tag: '1120b' });
try {
  let n = 0;
  for (const app of ['sketchstudio', 'shaper']) {
    const canvas = CANVAS[app];
    await k.phone(true);
    await k.open(app);
    const finger = touchGestures(k.send, { id: 0 });
    await k.setting('DOC_UNIT', 'mm');
    await typedRect(k, finger, canvas, [0.3, 0.4], '50', '20');
    const st = await strip(k);
    console.log(`${app} phone strip: ${JSON.stringify(st)}`);
    assert.ok(st.sw <= st.w, `${app}: the strip row does not scroll (${st.sw} <= ${st.w})`);
    assert.ok(st.tab >= 104, `${app}: the tab keeps at least its minimum width (${st.tab})`);
    assert.strictEqual(st.kids[st.kids.length - 1], 'sk-unit-cycle', `${app}: the unit button ends the row`);
    { const b = await button(k); assert.ok(b.w >= 44, `${app}: the hit box is at least 44 px wide (TASK 1142: a pill, wider for "mm": ${b.w})`); assert.deepStrictEqual({ ...b, w: 0 }, { text: 'mm', aria: 'Unit: mm. Tap for inches', w: 0, shown: true }, `${app}: the button shows the design's mm`); }
    assert.strictEqual(await k.evalJs(`getComputedStyle(document.querySelector('header.sk-header')).display`), 'none', `${app}: the header (and its segmented toggle) is hidden on the phone`);
    await shotStrip(k, `toggle-phone-${app}-mm.png`);
    await pressSel(k, finger, BTN); await sleep(300);
    const inLabels = await labelsOf(k, canvas);
    assert.strictEqual(await unitShown(k), 'in', `${app}: a tap switches the design to in`);
    assert.ok(inLabels.includes('1.969') && inLabels.includes('0.787'), `${app}: the dimensions read inches: ${JSON.stringify(inLabels)}`);
    { const b = await button(k); assert.ok(b.w >= 44, `${app}: the hit box is at least 44 px wide (${b.w})`); assert.deepStrictEqual({ ...b, w: 0 }, { text: 'in', aria: 'Unit: in. Tap for millimetres', w: 0, shown: true }, `${app}: the button shows in`); }
    await shotStrip(k, `toggle-phone-${app}-in.png`);
    // Settings > Units agrees
    await pressSel(k, finger, '#btn-settings');
    await k.waitFor(`!document.querySelector('.sk-style-panel').classList.contains('sk-hidden')`, 'the Settings panel');
    await pressSel(k, finger, '.sk-style-tab[data-tab="units"]');
    assert.strictEqual(await k.evalJs(`(() => { const s = document.querySelector('.sk-style-panel select[data-key="DOC_UNIT"]'); return s.options[s.selectedIndex].textContent; })()`), 'Inches', `${app}: Settings > Units shows Inches`);
    await pressSel(k, finger, '.sk-style-panel .sk-style-close'); await sleep(300);
    // saved with the design: the file says it; a reload (this device's unit for new designs set to mm meanwhile, as a synced setting would) shows it
    const doc = JSON.parse(await saveAsFile(k, finger, 'Phone ' + app, ++n)).document;
    assert.strictEqual(doc.unit, 'in', `${app}: the saved design carries in`);
    await k.flush();
    await k.evalJs(`(() => { const s = JSON.parse(localStorage.getItem('sketch-studio-settings') || '{}'); s.DOC_UNIT = 'mm'; localStorage.setItem('sketch-studio-settings', JSON.stringify(s)); })()`);
    await k.reload(app);
    assert.strictEqual(await unitShown(k), 'in', `${app}: after a reload the design shows in`);
    assert.strictEqual((await button(k)).text, 'in', `${app}: and the button shows it`);
    console.log(`${app} phone: mm -> tap -> in (labels ${JSON.stringify(inLabels)}), Settings Inches, saved unit ${doc.unit}, reload in`);
  }
  console.log('unit-toggle-1120b phone: ok');
} finally { await k.close(); }
