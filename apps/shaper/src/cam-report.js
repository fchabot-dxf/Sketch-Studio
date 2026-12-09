// apps/shaper/src/cam-report.js — TASK 1135 (owner 2026-12-06: his toolpaths never finished generating on the phone and the report held nothing of the CAM side): the "cam"
// SECTION of Shaper's Diagnostic report (#ui/diagnostic-log.js registerReportSection; shaper-app.js registers it, so the other apps' reports are as they were):
//   operations  the Operations list, in order: id, type, ticked, EVERY setting of the record, each shape's ref (key, seq, tabs, support edits). A setting that is
//               geometry bulk (a levels list, a slope, anything over BULK_CHARS as text) is named and sized, never copied.
//   reliefs     each STL source's FACTS: file name, format, triangles, unit, up side, scale, size, Z position, and its part's levels (count, spacing): never the mesh
//               bytes, never a level's points.
//   board       the stock thickness (base mm).
//   paths       the paths worker's state now: the port, each job in flight (its place in the queue, how long ago it was posted), the results kept and the last outcomes.
// Small by declaration: a design of 20 operations stays in a few KB whatever its relief.
import { storeOps, regionOf } from './operations-store.js';
import { getStlSources } from './stl-source.js';
import { getSelections } from './selection-list.js';
import { getStock } from './stock.js';
import { pathsState } from './op-paths.js';

export const BULK_CHARS = 400; // a setting whose JSON is longer is geometry bulk: named and sized
const bulky = (v) => (v && typeof v === 'object' ? JSON.stringify(v).length > BULK_CHARS : false);
const settingValue = (k, v) => (bulky(v) || ((k === 'levels' || k === 'slope') && v && typeof v === 'object') ? { omitted: 'bulk', chars: JSON.stringify(v).length } : v);

function operationsOf() {
  return storeOps().map((op, i) => ({
    order: i + 1, id: op.id, type: op.type, on: op.on !== false,
    settings: Object.fromEntries(Object.entries(op.settings || {}).map(([k, v]) => [k, settingValue(k, v)])),
    geometry: (op.geometry || []).map((r) => ({ key: r.key, seq: r.seq, ...(r.pick ? { pick: r.pick } : {}), ...(r.tabsAt ? { tabsAt: r.tabsAt } : {}), ...(r.supportEdits ? { supportEdits: settingValue('supportEdits', r.supportEdits) } : {}) })),
  }));
}

// a part's levels: how many, and the spacing between consecutive levels (mm: smallest and largest)
function levelFacts(levels) {
  if (!Array.isArray(levels) || !levels.length) return { count: 0 };
  const z = levels.map((l) => l.z), gaps = z.slice(1).map((v, i) => v - z[i]);
  const r = (n) => Math.round(n * 1000) / 1000;
  return { count: levels.length, ...(gaps.length ? { spacingMm: { min: r(Math.min(...gaps)), max: r(Math.max(...gaps)) } } : {}) };
}

function reliefsOf() {
  const sels = getSelections();
  return getStlSources().map((s) => {
    const sel = sels.find((e) => e.id === s.part);
    const key = sel && (sel.cutKeys || []).find((k) => regionOf(k) && regionOf(k).levels);
    return {
      part: s.part, file: s.name, format: s.format || 'stl', triangles: s.triangles, unit: s.unit, up: s.up, scale: s.scale, sizeMm: s.sizeMm, zMm: s.zMm,
      levels: levelFacts(key ? regionOf(key).levels : null),
    };
  });
}

/** The cam section: plain JSON-safe data, no mesh bytes, no level points. */
export function camReport() {
  return { operations: operationsOf(), reliefs: reliefsOf(), board: { thicknessMm: getStock().thickness }, paths: pathsState() };
}
