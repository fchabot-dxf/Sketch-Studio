// tests/image-relief-node.test.js — Image depth heightmap -> watertight relief mesh -> Shaper slice & Roughing/Contour.
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import { processDepthGrid, heightmapToMesh, gridSideForWidth } from '../apps/shaper/src/image-relief.js';
import { addOnRelief } from './relief-op-1078.js';
import { pickOpen } from './bits-1111.js';
import { storeOps } from '../apps/shaper/src/operations-store.js';

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });

// 1. Synthetic 40x30 depth grid: raised dome in center (height ~1), flat background (height ~0.1)
const srcW = 40, srcH = 30;
const raw = new Float32Array(srcW * srcH);
for (let y = 0; y < srcH; y++) {
  for (let x = 0; x < srcW; x++) {
    const dx = (x - srcW / 2) / 10, dy = (y - srcH / 2) / 10;
    const r2 = dx * dx + dy * dy;
    raw[y * srcW + x] = r2 < 1 ? 0.1 + 0.9 * Math.sqrt(1 - r2) : 0.1;
  }
}

const proc = processDepthGrid(raw, srcW, srcH, { cutoff: 0.2, smooth: 1, invert: false });
ok(proc.W === srcW && proc.H === srcH, 'preserves small grid dimensions');
ok(proc.data[0] === 0, 'background below cutoff drops cleanly to 0');
ok(proc.data[Math.floor(srcH / 2) * srcW + Math.floor(srcW / 2)] > 0.8, 'center dome remains high');

const inv = processDepthGrid(raw, srcW, srcH, { cutoff: 0, smooth: 0, invert: true });
ok(inv.data[0] > 0.8 && inv.data[Math.floor(srcH / 2) * srcW + Math.floor(srcW / 2)] < 0.2, 'invert flips heights');

const alphaMask = new Uint8Array(srcW * srcH);
for (let y = 0; y < srcH; y++) for (let x = 0; x < srcW; x++) alphaMask[y * srcW + x] = (x >= 10 && x <= 30 && y >= 5 && y <= 25) ? 1 : 0;
const masked = processDepthGrid(raw, srcW, srcH, { cutoff: 0, smooth: 1, invert: true, mask: alphaMask });
ok(masked.data[0] === 0 && masked.data[Math.floor(srcH / 2) * srcW + Math.floor(srcW / 2)] >= 0, 'transparent mask pixels stay strictly 0 even with invert and smoothing');

ok(gridSideForWidth(100, 40, 30, 3) === 300, '3 px/mm on 100 mm -> 300 px');
ok(gridSideForWidth(20, 40, 30, 1.5) === 96, 'clamped to 96 px min');
ok(gridSideForWidth(200, 40, 30, 4.5) === 320, 'clamped to 320 px max on mobile');
ok(gridSideForWidth(100, 40, 30, 5, 500) === 500, '5 px/mm on 100 mm -> 500 px on PC');

// 2. Watertight triangle mesh + Shaper import + Roughing/Contour
const { tris, widthMm, heightMm, depthMm } = heightmapToMesh(raw, srcW, srcH, { widthMm: 80, depthMm: 10, cutoff: 0.2, smooth: 1 });
ok(tris instanceof Float32Array && tris.length > 0 && tris.length % 9 === 0, 'valid Float32Array triangle mesh');
ok(Math.abs(widthMm - 80) < 1e-6 && Math.abs(heightMm - 60) < 1e-6 && Math.abs(depthMm - 10) < 1e-6, 'exact physical dimensions');

const app = await open({ host: 'shaper' });
try {
  app.modes.showMode('prepare');
  const res = app.stl.insertTriangles(tris, 'mitten.stl');
  ok(res.ok && res.imported, 'image relief inserts into Shaper cleanly');
  ok(res.info.sections > 1, `sliced into relief levels (${res.info.sections})`);
  addOnRelief(app, 'roughing');
  app.prepare.ok();
  addOnRelief(app, 'contour');
  app.prepare.ok();
  ok(storeOps().length === 2, 'Roughing + Contour created on image relief');
} finally {
  await app.close();
}
console.log(`image-relief-node: ${checks} checks passed`);
