// tests/unit-toggle-1120-desktop-live.test.js — TASK 1120 point 11 (owner: "make units more visible, maybe a toggle in header"): the header's unit toggle
// (#ui/unit-toggle.js, declared by SketchStudio and Shaper), desktop 1280 x 800, a real browser (the files audit kit: the FAKE session only, no real Drive):
// it offers mm | in (owner: "mm or in only") and shows the open design's unit; a press relabels the dimensions; Settings > Units
// and the toggle show each other's change; the unit is saved with the
// design (the downloaded file says it, a reload shows it). The phone has no header bar (HEADER_HIDDEN_QUERY): its rendering is the strip's button (tests/unit-toggle-1120b-phone-live.test.js). Screenshots: .evidence/1120.
// Run: node tests/unit-toggle-1120-desktop-live.test.js
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { startKit, sleep, CANVAS, REPO_ROOT } from './audits/files-audit-1024-kit.js';
import { typedRect, labelsOf, unitShown, saveAsFile, pressSel } from './helpers/doc-unit-1120-live.js';

const TOGGLE = '.sk-header .sk-unit-toggle';
const pressed = (k) => k.evalJs(`[...document.querySelectorAll('${TOGGLE} button[aria-pressed="true"]')].map((b) => b.dataset.unit)`);
const settingsUnit = (k) => k.evalJs(`(() => { const s = document.querySelector('.sk-style-panel select[data-key="DOC_UNIT"]'); return s.options[s.selectedIndex].textContent; })()`);
async function shotToggle(k, file) {
  const r = await k.evalJs(`(() => { const b = document.querySelector('${TOGGLE}').getBoundingClientRect(); return { x: b.left - 12, y: Math.max(0, b.top - 8), w: b.width + 24, h: b.height + 16 }; })()`);
  const s = await k.send('Page.captureScreenshot', { format: 'png', clip: { x: r.x, y: r.y, width: r.w, height: r.h, scale: 3 } });
  const buf = Buffer.from(s.data, 'base64');
  fs.mkdirSync(path.join(REPO_ROOT, '.evidence', '1120'), { recursive: true });
  fs.writeFileSync(path.join(REPO_ROOT, '.evidence', '1120', file), buf);
  console.log(`screenshot .evidence/1120/${file} md5=${crypto.createHash('md5').update(buf).digest('hex')}`);
}

const k = await startKit({ tag: '1120tg' });
try {
  let n = 0;
  for (const app of ['sketchstudio', 'shaper']) {
    const canvas = CANVAS[app];
    await k.open(app);
    await k.setting('DOC_UNIT', 'mm');
    await typedRect(k, null, canvas, [0.3, 0.4], '50', '20');
    assert.deepStrictEqual(await pressed(k), ['mm'], `${app}: the toggle shows the design's mm`);
    await shotToggle(k, `toggle-desktop-${app}-mm.png`);
    await pressSel(k, null, `${TOGGLE} button[data-unit="in"]`); await sleep(300);
    const inLabels = await labelsOf(k, canvas);
    assert.strictEqual(await unitShown(k), 'in', `${app}: a press on "in" sets the design's unit`);
    assert.ok(inLabels.includes('1.969') && inLabels.includes('0.787'), `${app}: the dimensions read inches: ${JSON.stringify(inLabels)}`);
    assert.deepStrictEqual(await pressed(k), ['in'], `${app}: the toggle shows in`);
    await shotToggle(k, `toggle-desktop-${app}-in.png`);
    // Settings > Units shows the toggle's change, and the toggle shows Settings' change
    await pressSel(k, null, '#btn-settings');
    await k.waitFor(`!document.querySelector('.sk-style-panel').classList.contains('sk-hidden')`, 'the Settings panel');
    await pressSel(k, null, '.sk-style-tab[data-tab="units"]');
    assert.strictEqual(await settingsUnit(k), 'Inches', `${app}: Settings > Units shows Inches`);
    await k.evalJs(`(() => { const s = document.querySelector('.sk-style-panel select[data-key="DOC_UNIT"]'); s.value = 'mm'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await sleep(300);
    assert.deepStrictEqual(await pressed(k), ['mm'], `${app}: the toggle shows Settings' mm`);
    assert.deepStrictEqual(await k.evalJs(`[...document.querySelectorAll('${TOGGLE} button')].map((b) => b.dataset.unit)`), ['mm', 'in'], `${app}: the toggle offers mm | in only`);
    assert.ok((await labelsOf(k, canvas)).includes('50'), `${app}: the dimensions read mm: ${JSON.stringify(await labelsOf(k, canvas))}`);
    assert.deepStrictEqual(await k.evalJs(`[...document.querySelectorAll('.sk-style-panel select[data-key="DOC_UNIT"] option')].map((o) => o.value)`), ['mm', 'in'], `${app}: Settings offers mm | in (no cm)`);
    await k.esc(); await sleep(200);
    await pressSel(k, null, `${TOGGLE} button[data-unit="in"]`); await sleep(300);
    assert.deepStrictEqual([await unitShown(k), ...(await pressed(k))], ['in', 'in'], `${app}: a press on in sets it again`);
    // saved with the design: the file says it, a reload shows it
    const doc = JSON.parse(await saveAsFile(k, null, 'Toggle ' + app, ++n)).document;
    assert.strictEqual(doc.unit, 'in', `${app}: the saved design carries the unit the toggle set`);
    await k.flush();
    // this device's unit for new designs becomes mm before the reload (as a synced setting would): the reopened design still shows its own in
    await k.evalJs(`(() => { const s = JSON.parse(localStorage.getItem('sketch-studio-settings') || '{}'); s.DOC_UNIT = 'mm'; localStorage.setItem('sketch-studio-settings', JSON.stringify(s)); })()`);
    await k.reload(app);
    assert.strictEqual(await k.evalJs(`import('/packages/core/settings-manager.js').then((m) => m.newDesignUnit())`), 'mm', `${app}: new designs would start in mm`);
    assert.strictEqual(await unitShown(k), 'in', `${app}: after a reload the design shows in`);
    assert.deepStrictEqual(await pressed(k), ['in'], `${app}: and the toggle shows it`);
    console.log(`${app}: the toggle: mm -> in (labels ${JSON.stringify(inLabels)}), Settings mm -> toggle mm -> in, saved unit ${doc.unit}, reload in`);
  }
  console.log('unit-toggle-1120 desktop: ok');
} finally { await k.close(); }
