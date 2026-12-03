// tests/helpers/split-files-888-keep.js — TASK 888 row 2 (TASK 1088: moved out of tests/split-files-888-node.test.js, where this corpus oracle took 25 of its
// ~30 s alone; it runs in tests/split-files-888-keep-<n>-node.test.js, each over every `parts`-th case, so the whole corpus is still covered):
// ── 2. the exporter's keep: the ORACLE over the export fixtures (the operation-first corpus, tests/fixtures/opfirst: every case's file is frozen in its baseline and
// checked by tests/opfirst-corpus-<n>-node.test.js): with no operation split, the Export step's file has no chunk files and is the plain export, and a keep that
// keeps everything writes the same bytes as no keep (#core exportShaperSVG options.keep default off) ──
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { loadCase } from './opfirst-measure.js';
import SettingsManager, { docUnit } from '#core/settings-manager.js';
import { exportShaperSVG } from '#core/shaper-export.js';
import { exportFileOf } from '../../apps/shaper/src/export-payload.js';
import { exportEncoding } from '../../apps/shaper/src/shaper.js';
import { applyShaperDoc } from '../../apps/shaper/src/shaper-doc.js';
import { planEntries } from '../../apps/shaper/src/cut-plan.js';
import { pickedSidecar } from '../bits-1111.js'; // TASK 1111: a v2 corpus case's records picked a bit (they were written before My bits)

/** Row 2 over the corpus cases i with i % parts === part; returns how many cases it checked (it throws on the first that fails). */
export function keepOracle(part, parts) {
  SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
  const enc = exportEncoding();
  const DIR = new URL('../fixtures/opfirst/', import.meta.url);
  const cases = JSON.parse(fs.readFileSync(new URL('cases.json', DIR), 'utf8'));
  const pool = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('pool.json.gz', DIR))));
  const expand = (c) => { // as tests/helpers/opfirst-corpus.js expands a case
    const sidecar = JSON.parse(JSON.stringify(c.sidecar));
    for (const e of sidecar.cutPlan || []) if (e && e[1] && e[1].levels && e[1].levels.$levels) e[1].levels = pool.levels[e[1].levels.$levels]; pickedSidecar(sidecar); // TASK 1111: its records picked a bit (else no toolpath)
    if (sidecar.stl && sidecar.stl.$stl) sidecar.stl = pool.stl[sidecar.stl.$stl];
    return { geometry: pool.geometry[c.geometry], sidecar, settings: c.settings };
  };
  let oracle = 0;
  for (const [i, c] of cases.entries()) {
    if (i % parts !== part) continue;
    const x = expand(c), state = loadCase(x);
    applyShaperDoc(x.sidecar, state);
    const entries = planEntries();
    if (!entries.length) continue;
    const frame = planEntries();
    const plain = exportShaperSVG({ state, entries, encoding: enc, docUnit: docUnit() });
    const kept = exportShaperSVG({ state, entries, encoding: enc, docUnit: docUnit(), options: { keep: () => true } });
    if (kept !== plain) assert.fail(`2: ${c.name}: a keep that keeps everything writes other bytes`);
    const file = exportFileOf(state);
    if (file.files !== null || file.svg !== exportShaperSVG({ state, entries: planEntries({ ticked: true }), encoding: enc, docUnit: docUnit(), options: frame.length > planEntries({ ticked: true }).length ? { frame: { entries: frame } } : {} })) assert.fail(`2: ${c.name}: the Export step's file is not the plain export`);
    oracle++;
  }
  applyShaperDoc(undefined, null); // a new design: the corpus's last plan goes
  SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
  console.log(`ROW 2 oracle (part ${part + 1} of ${parts}): ${oracle} corpus cases (of ${cases.length}): no chunk files, the plain export, keep-all byte-identical`);
  return oracle;
}
