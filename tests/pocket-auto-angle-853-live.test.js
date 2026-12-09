// tests/pocket-auto-angle-853-live.test.js — TASK 853: AUTO raster angle in the real Shaper app, desktop 1280 x 800 (mm) + phone 390 x 844 (touch, in):
//   1. Draw a 30°-rotated 120 x 40 mm rectangle; open Pocket, set depth + bit, pick Clearing -> Raster.
//   2. Angle row offers Auto + 0°/45°/90° (Auto active, placeholder "Auto (30°)", unit ° hidden); Preview -> note "raster auto (30°)" & paths run at 30°.
//   3. Pick 45° + Preview -> value "45", unit ° shown, note "raster 45°" & paths run at 45°.
//   4. Pick Auto + Preview -> returns to Auto (30°), paths return to 30°; OK -> Operations row shows "raster auto (30°)".
// Screenshots saved to .evidence/853/.
// TASK 1153 (owner's settings audit, (e)): a Pocket's card has no Raster angle row (a new Raster pocket is Auto): the row's checks (its presets, value, placeholder,
// unit) are retired; 45° is a SAVED design's value: set in the store (the operation closed), the operation opened again and previewed; Auto again the same way.
import assert from 'node:assert';
import path from 'node:path';
import { openPocketPage } from './helpers/pocket-live.js';
import { previewLive, stepLive, okLive, openOpLive } from './helpers/prepare-open-live.js';
import { sleep } from './helpers/cdp-browser.js';
import { frameDesignLive } from './helpers/frame-design.js'; // TASK 1172: Design framed on the drawing before Toolpath follows it

const EVIDENCE_DIR = path.resolve('.evidence/853');

const rot = (pts, deg) => {
  const th = (deg * Math.PI) / 180, c = Math.cos(th), s = -Math.sin(th);
  return pts.map(([x, y]) => [x * c - y * s, x * s + y * c]);
};
const RECT30 = rot([[-60, -20], [60, -20], [60, 20], [-60, 20]], 30).map(([x, y]) => [x + 60, y + 40]);

async function checkPhase(phone) {
  const D = phone ? 'phone' : 'desktop';
  const t = await openPocketPage({ tag: `853-auto-${D}`, phone, evidenceDir: EVIDENCE_DIR });
  if (!t) { console.log('skipped: no headless Edge/Chrome binary installed'); return false; }
  try {
    const { evalJs, waitFor, openMode, clickEl, clickWorld, pickType, typeField, pickBit, pickClearing, card, shot, shotWorld } = t;
    const raw = { phone, evalJs, waitFor, clickEl };
    const preview = () => previewLive(raw, `${D}: Preview`);

    await openMode('design');
    await waitFor('!!(window.__designController && window.__designController.state)', 'design ready');
    await evalJs(`(() => {
      const st = window.__designController.state;
      for (const k of [...st.joints.keys()]) st.joints.delete(k);
      st.shapes.length = 0; st.constraints.length = 0;
      const pts = ${JSON.stringify(RECT30)};
      pts.forEach(([x, y], i) => st.joints.set('rj' + i, { x, y }));
      pts.forEach((_, i) => st.shapes.push({ id: 'rs' + i, type: 'line', joints: ['rj' + i, 'rj' + ((i + 1) % pts.length)] }));
      st.saveState('draw');
    })()`);

    await frameDesignLive(evalJs); await openMode('prepare');
    if (phone && !await evalJs(`document.querySelector('#prepare-ops .ops-body').hidden`)) await clickEl('#prepare-ops .ops-head');
    await clickWorld(60, 40);
    await pickType('pocket');
    await typeField('.cut-depth', phone ? '0.25' : '6');
    await pickBit(phone ? 'em-1-4in' : 'em-6mm'); // TASK 1111: the bit of My bits (it was typed)
    await pickClearing('raster');

    // (TASK 1153: the Raster angle row retired (a new Raster pocket is Auto): its presets / value / placeholder / unit checks went with it; the store holds Auto)
    // TASK 1153: the angle as a saved design holds it: set in the store with the operation closed (its OK), then the operation opened again
    const pocketId = () => evalJs(`import('/apps/shaper/src/operations-store.js').then((m) => m.storeOps().find((o) => o.type === 'pocket').id)`);
    const savedAngle = async (angle) => {
      await okLive(raw);
      const id = await pocketId();
      await evalJs(`import('/apps/shaper/src/operations-store.js').then((m) => { const o = m.storeOps().find((x) => x.id === ${JSON.stringify(id)}); m.setOpSettings(o, { ...o.settings, rasterAngle: ${JSON.stringify(angle)} }); return true; })`);
      await openOpLive(raw, id); // (a folded list, the phone's sheet: opened for its row's Edit and folded back after, by the helper)
    };
    assert.strictEqual(await evalJs(`window.__prepareView.activeOp().settings.rasterAngle`), 'auto', `${D}: a new Raster pocket is Auto (TASK 1153: fixed, no row)`);

    await preview();
    const cAuto = await card();
    assert.ok(/^Pocket: raster auto \(30°\): \d+ passes \+ 1 ring \+ wall/.test(cAuto.note[0]), `${D}: note shows raster auto (30°): ${cAuto.note[0]}`);

    const dominantPathAngle = () => evalJs(`(() => {
      const ds = [...document.querySelectorAll('#prepare-toolpath-group .sk-clear-path')].map((p) => p.getAttribute('d')).join(' ');
      const toks = ds.match(/[ML][^MLZ]*/g) || [];
      const pts = [];
      for (const tok of toks) { const nums = tok.slice(1).trim().split(/[ ,]+/).map(Number); if (nums.length >= 2) pts.push({ cmd: tok[0], x: nums[0], y: nums[1] }); }
      let best = { len: 0, ang: null };
      for (let i = 1; i < pts.length; i++) {
        if (pts[i].cmd === 'M') continue;
        const dx = pts[i].x - pts[i - 1].x, dy = pts[i].y - pts[i - 1].y, L = Math.hypot(dx, dy);
        if (L > best.len) {
          let ang = ((Math.atan2(-dy, dx) * 180) / Math.PI % 180 + 180) % 180;
          if (ang > 179.99) ang = 0;
          best = { len: L, ang };
        }
      }
      return best;
    })()`);

    const pAuto = await dominantPathAngle();
    assert.ok(pAuto.len > 40 && Math.abs(pAuto.ang - 30) < 0.2, `${D}: paths run along 30° (${JSON.stringify(pAuto)})`);
    await shot(`${D}-card-auto.png`, '#prepare-panel .cut-card', 2); // (TASK 1153: no Raster angle row to scroll to)
    await shotWorld(`${D}-paths-auto30.png`, [-10, -25, 130, 105]);

    // A saved 45° (TASK 1153: no preset to press) and verify paths follow
    await savedAngle(45);
    // (TASK 1153: the 45° preset's active state, value and unit retired with the row)
    await preview();
    const c45 = await card();
    assert.ok(/^Pocket: raster 45°:/.test(c45.note[0]), `${D}: note updates to raster 45°: ${c45.note[0]}`);
    const p45 = await dominantPathAngle();
    assert.ok(p45.len > 15 && Math.abs(p45.ang - 45) < 0.2, `${D}: paths follow 45° (${JSON.stringify(p45)})`);
    await shotWorld(`${D}-paths-45.png`, [-10, -25, 130, 105]);

    // Back to Auto (TASK 1153: a saved Auto, no preset to press) and confirm paths follow back to 30°
    await savedAngle('auto');
    await preview();
    const pBack = await dominantPathAngle();
    assert.ok(pBack.len > 40 && Math.abs(pBack.ang - 30) < 0.2, `${D}: paths return to 30° on Auto (${JSON.stringify(pBack)})`);

    // OK and check Operations row shows raster auto (30°)
    await stepLive(raw, () => clickEl('#prepare-panel .cut-ok'));
    await sleep(300);
    if (phone && await evalJs(`document.querySelector('#prepare-ops .ops-body').hidden`)) await clickEl('#prepare-ops .ops-head');
    const opsText = await evalJs(`[...document.querySelectorAll('#prepare-ops .ops-row')].map((r) => r.querySelector('.ops-name').textContent + ' | ' + r.querySelector('.ops-sub').textContent)`);
    assert.ok(opsText.some((s) => /raster auto \(30°\)/.test(s)), `${D}: Operations row shows raster auto (30°): ${JSON.stringify(opsText)}`);
    await shot(`${D}-ops-auto.png`, '#prepare-ops', 2);

    return true;
  } finally {
    await t.close();
  }
}

if (!await checkPhase(false)) process.exit(0);
await checkPhase(true);
console.log('pocket-auto-angle-853-live.test.js: ok');
