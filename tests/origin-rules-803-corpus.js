// tests/origin-rules-803-corpus.js — TASK 803 check 5 (moved here by TASK 1117 from tests/origin-rules-803-node.test.js, unchanged): EVERY export of the
// migration corpus (tests/fixtures/opfirst: the designs through the app's own export call) passes the Origin / Studio rules with no error and no warning,
// the whole plan's file and (TASK 798) a PARTIAL file (the first operation only, on the whole plan's frame). The corpus is run in `parts` files (every
// parts-th case, as the paths corpus: tests/helpers/paths-817-corpus.js), so each file stays well within the gate's 90 s per-file limit under load
// (the one file took 46 s alone and was killed at 90 s in merge gates and gate:quick under load: BUG-905). Each part asserts its share of the corpus
// counts (files > 400 / parts, partial > 50 / parts): the parts together check at least what the one file did.
// Not under tests/helpers/: a file there makes every live test a merge-gate pick (task 1104's note).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import './helpers/node-app.js';
import { loadCase } from './helpers/opfirst-measure.js';
import { checkOriginRules } from '#core/origin-rules.js';
import { shaperSvgOf } from '../apps/shaper/src/export-payload.js';
import { planEntries } from '../apps/shaper/src/cut-plan.js';
import { applyShaperDoc } from '../apps/shaper/src/shaper-doc.js';
import { exportEncoding } from '../apps/shaper/src/shaper.js';
import { pickedSidecar } from './bits-1111.js'; // TASK 1111: a v2 corpus case's records picked a bit (they were written before My bits)

const DIR = new URL('fixtures/opfirst/', import.meta.url);

// part: 0 .. parts-1. Returns { checks, files } after asserting the part's checks.
export function runOriginRulesCorpus(part, parts) {
  const ENC = exportEncoding();
  const run = (svg) => checkOriginRules(svg, { targets: ['origin', 'studio'], encoding: ENC });
  const cases = JSON.parse(fs.readFileSync(new URL('cases.json', DIR), 'utf8'));
  const pool = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('pool.json.gz', DIR))));
  const expand = (c) => {
    const sidecar = JSON.parse(JSON.stringify(c.sidecar));
    for (const e of sidecar.cutPlan || []) if (e && e[1] && e[1].levels && e[1].levels.$levels) e[1].levels = pool.levels[e[1].levels.$levels]; pickedSidecar(sidecar); // TASK 1111: its records picked a bit (else no toolpath)
    if (sidecar.stl && sidecar.stl.$stl) sidecar.stl = pool.stl[sidecar.stl.$stl];
    return { geometry: pool.geometry[c.geometry], sidecar, settings: c.settings };
  };
  const failures = [];
  let files = 0, withElements = 0, partial = 0, checks = 0;
  cases.forEach((c, i) => {
    if (i % parts !== part) return;
    const x = expand(c), state = loadCase(x);
    applyShaperDoc(x.sidecar, state);
    const entries = planEntries();
    if (!entries.length) return;
    const svg = shaperSvgOf(state, entries);
    files++;
    if (/<(path|circle)\b/.test(svg)) withElements++;
    const r = run(svg);
    for (const h of r.hits) if (h.sev !== 'info') failures.push(`${c.name}: ${h.ruleId} ${h.element} ${h.detail || ''}`);
    if (entries.length > 1) { // TASK 798: a PARTIAL file (the first operation only, on the whole plan's frame: the page, the Stock guide or the frame guide)
      partial++;
      for (const h of run(shaperSvgOf(state, [entries[0]], { frame: entries })).hits) if (h.sev !== 'info') failures.push(`${c.name} (partial): ${h.ruleId} ${h.element} ${h.detail || ''}`);
    }
  });
  assert.deepEqual(failures.slice(0, 25), [], `${failures.length} rule hits over the corpus exports (part ${part + 1} of ${parts})`); checks++;
  assert.ok(files > 400 / parts && withElements > 400 / parts, `the corpus exports were checked (part ${part + 1} of ${parts}: ${files} files, ${withElements} with elements)`); checks++;
  assert.ok(partial > 50 / parts, `partial files were checked too (part ${part + 1} of ${parts}: ${partial})`); checks++;
  return { checks, files, partial };
}
