// tests/dxf-units-1169-node.test.js — TASK 1169: SketchStudio DXF and SVG exports follow the design's unit by default
// (inches -> inch coordinates; mm -> mm coordinates), honour explicit unit / scale choices, and write $INSUNITS / $MEASUREMENT
// in R2000 HEADER while keeping R12 headerless for Fusion safety.
import assert from 'node:assert';
import SettingsManager from '#core/settings-manager.js';
import { basePer } from '#core/units.js';
import { parseDxf, importDxfGeometry } from '#core/dxf-import.js';
import { computeImportScale } from '#core/svg-import.js';
import { buildDXF, buildSVG } from '../apps/sketchstudio/ui/export-manager.js';

const IN_MM = basePer('in');
const R_IN = 72;
const L_IN = 18;

// 72 in arc + 18 in line stored in world mm
const state = {
  joints: new Map([
    ['c', { x: 0, y: 0 }],
    ['a', { x: R_IN * IN_MM, y: 0 }],
    ['b', { x: 0, y: -R_IN * IN_MM }],
    ['p0', { x: 0, y: 0 }],
    ['p1', { x: L_IN * IN_MM, y: 0 }],
  ]),
  shapes: [
    { id: 'arc1', type: 'arc', subType: 'CENTER', joints: ['c', 'a', 'b'], sweep: false },
    { id: 'line1', type: 'line', joints: ['p0', 'p1'] },
  ],
};

function dxfBounds(dxf) {
  const lines = dxf.split(/\r?\n/);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const radii = [];
  for (let i = 0; i < lines.length - 1; i += 2) {
    const code = lines[i].trim(), val = Number(lines[i + 1]);
    if (code === '10' || code === '11') { minX = Math.min(minX, val); maxX = Math.max(maxX, val); }
    if (code === '20' || code === '21') { minY = Math.min(minY, val); maxY = Math.max(maxY, val); }
    if (code === '40') radii.push(val);
  }
  return { minX, maxX, minY, maxY, radii };
}

function roundTripDxf(dxf) {
  let n = 0;
  const res = importDxfGeometry(parseDxf(dxf), { genJ: () => 'j' + (++n) });
  const arc = res.shapes.find((s) => s.type === 'arc');
  const line = res.shapes.find((s) => s.type === 'line');
  const jm = new Map(res.joints.map((j) => [j.id, j]));
  const jc = jm.get(arc.joints[0]), ja = jm.get(arc.joints[1]);
  const lp0 = jm.get(line.joints[0]), lp1 = jm.get(line.joints[1]);
  return {
    scale: res.stats.scale,
    insunits: res.stats.insunits,
    arcR: Math.hypot(ja.x - jc.x, ja.y - jc.y),
    lineLen: Math.hypot(lp1.x - lp0.x, lp1.y - lp0.y),
  };
}

const prevUnit = SettingsManager.get('DOC_UNIT');
try {
  // 1. Inch design: default R12 DXF writes inch coordinates (72, 18), headerless
  SettingsManager.set('DOC_UNIT', 'in', { persist: false });
  const inR12 = buildDXF(state, { precision: 6 });
  assert.ok(!/\$INSUNITS/.test(inR12) && !/\bHEADER\b/.test(inR12), 'R12 default stays headerless');
  const bIn = dxfBounds(inR12);
  assert.ok(Math.abs(bIn.maxX - 18) < 1e-4 && Math.abs(bIn.radii[0] - 72) < 1e-4, `inch R12 line is 18 and arc radius is 72: ${JSON.stringify(bIn)}`);

  // 2. Inch design: R2000 writes HEADER with $INSUNITS=1, $MEASUREMENT=0 and round-trips to exact mm
  const inR2000 = buildDXF(state, { precision: 6, dxfVersion: 'r2000' });
  assert.ok(/\$ACADVER[\s\S]*AC1015/.test(inR2000) && /\$INSUNITS\r?\n70\r?\n1\b/.test(inR2000) && /\$MEASUREMENT\r?\n70\r?\n0\b/.test(inR2000), 'inch R2000 carries $INSUNITS=1 and $MEASUREMENT=0');
  const rtIn = roundTripDxf(inR2000);
  assert.strictEqual(rtIn.insunits, 1, 'round-trip sees $INSUNITS=1');
  assert.ok(Math.abs(rtIn.arcR - R_IN * IN_MM) < 1e-3 && Math.abs(rtIn.lineLen - L_IN * IN_MM) < 1e-3, `inch R2000 round-trips to exact mm: ${JSON.stringify(rtIn)}`);

  // 3. Explicit unit and scale choices still apply on an inch design
  const explicitMm = buildDXF(state, { precision: 6, units: 'mm', scale: 1, dxfVersion: 'r2000' });
  assert.ok(/\$INSUNITS\r?\n70\r?\n4\b/.test(explicitMm) && /\$MEASUREMENT\r?\n70\r?\n1\b/.test(explicitMm), 'explicit mm R2000 carries $INSUNITS=4 and $MEASUREMENT=1');
  const bMm = dxfBounds(explicitMm);
  assert.ok(Math.abs(bMm.radii[0] - R_IN * IN_MM) < 1e-3, `explicit mm radius is ${R_IN * IN_MM}: ${bMm.radii[0]}`);
  const scaledIn = buildDXF(state, { precision: 6, units: 'in', scale: 2 });
  assert.ok(Math.abs(dxfBounds(scaledIn).radii[0] - 144) < 1e-4, 'explicit scale=2 doubles inch coordinates');

  // 4. SVG on an inch design writes inch coordinates + physical width/height="...in"
  const inSvg = buildSVG(state, { precision: 6 });
  assert.ok(/width="[0-9.-]+in" height="[0-9.-]+in"/.test(inSvg), `inch SVG carries physical in dimensions: ${inSvg.slice(0, 180)}`);
  assert.ok(inSvg.includes('72.000000') && inSvg.includes('18.000000'), 'inch SVG writes inch coordinates');
  const wM = /width="([^"]+)"/.exec(inSvg)[1], hM = /height="([^"]+)"/.exec(inSvg)[1], vbM = /viewBox="([^"]+)"/.exec(inSvg)[1];
  const svgScale = computeImportScale({ width: wM, height: hM, viewBox: vbM });
  assert.ok(Math.abs(svgScale.scale - IN_MM) < 1e-4, `inch SVG imports at ${IN_MM} mm/unit (got ${svgScale.scale})`);

  // 5. mm design: default writes mm coordinates, R2000 carries $INSUNITS=4, $MEASUREMENT=1 and round-trips
  SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
  const mmR2000 = buildDXF(state, { precision: 6, dxfVersion: 'r2000' });
  assert.ok(/\$INSUNITS\r?\n70\r?\n4\b/.test(mmR2000) && /\$MEASUREMENT\r?\n70\r?\n1\b/.test(mmR2000), 'mm R2000 carries $INSUNITS=4 and $MEASUREMENT=1');
  const rtMm = roundTripDxf(mmR2000);
  assert.ok(Math.abs(rtMm.arcR - R_IN * IN_MM) < 1e-3 && Math.abs(rtMm.lineLen - L_IN * IN_MM) < 1e-3, `mm R2000 round-trips to exact mm: ${JSON.stringify(rtMm)}`);
  const mmSvg = buildSVG(state, { precision: 6 });
  assert.ok(/width="[0-9.-]+mm" height="[0-9.-]+mm"/.test(mmSvg), 'mm SVG carries physical mm dimensions');
} finally {
  SettingsManager.set('DOC_UNIT', prevUnit, { persist: false });
}

console.log('dxf-units-1169-node: all passed');
