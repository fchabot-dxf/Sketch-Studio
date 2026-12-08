// tests/helpers/opfirst-corpus.js — TASK S1: THE migration corpus run (docs/OPERATIONS-MODEL.md section 3), split in parts so each test file stays within the gate's
// per-file time (tests/opfirst-corpus-<n>-node.test.js: part n of the cases, every parts-th one).
// The operation-first MIGRATION CORPUS (TASK S1, docs/OPERATIONS-MODEL.md section 3, test plan). Every case of
// tests/fixtures/opfirst/ (a version 2 Shaper sidecar + its geometry, frozen from origin/main c5d4bb1 before S1: the node tests' designs with a plan, the named
// fixtures, the generated matrix) is loaded through applyShaperDoc (the one read of a stored document: the v2 -> v3 migration) and measured with the SAME
// measurements as its baseline (tests/helpers/opfirst-measure.js):
//   (a) the download, (b) the 2D preview minus data-op, (c) the Paths view, (dContent) the 3D Review's items, (eNoId) the Operations list rows, (f) the selection list
//   are EQUAL to the baseline for every case. Not asserted (advisor settlement, task S1): (d) the items' sig (it hashes a record's key ORDER: a record rebuilt from
//   its operation has the same fields in another order) and (e) the rows WITH their data-id (an operation's id was derived from its settings, it is stored now:
//   op-1 ... op-n).
//   EXPECTED (dContent) DIFFERENCE, by rule (task 1084, BUG-731): a V-bit's 3D item carries the BIT itself (its own diameter: a V-bit pocket was given its planned
//   tip width; and its tip width): such a case's items are the baseline's exactly once each V-bit item's shape is put back as it was ({ cutterShape, cutterAngle,
//   toolDia: the planned diameter, cut-plan.js pocketToolDia }); nothing else of them may differ.
//   EXPECTED (e)/(eNoId) DIFFERENCES, by name (advisor ruling 1, task S1): a design whose Guides hold different Depth / Offset / Bit lists one Guide operation per
//   value set (a Guide declares those settings now: they are written to the file per element); its file (a, b, c) stays the same.
// Then, per case: the migration report has 0 splits; the version 3 document saved, reloaded = the same version 3 JSON and the same measurements; an undo snapshot
// taken right after loading gives the same document back (Undo right after loading is a no-op); the version guard of task 812 keeps an app of version 2 (or 3) from
// writing over a version 3 sidecar.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import './node-app.js';
import { loadCase, measure, md5, canonical } from './opfirst-measure.js';
import { shaperSvgOf, exportFileOf } from '../../apps/shaper/src/export-payload.js';
import { bitHasRoom } from '#core/stepped-cut.js'; // TASK 1083
import { pageBefore879 } from './page-879.js';
import { planEntries, planReliefItems, getPlanRecord, pocketToolDia } from '../../apps/shaper/src/cut-plan.js';
import { describeOperations } from '../../apps/shaper/src/operations.js';
import { applyShaperDoc, captureShaperDoc, capturePrepare, applyPrepare, DOC_VERSION } from '../../apps/shaper/src/shaper-doc.js';
import { getSelections } from '../../apps/shaper/src/selection-list.js';
import { createDocumentBuffer } from '#ui/document-buffer.js';
import { createProfile, createNamedDesign } from './node-app.js';
import { serializeDocument } from '#core/document.js';
import { pickedSidecar } from '../bits-1111.js'; // TASK 1111: a v2 corpus case's records picked a bit (they were written before My bits)

const DIR = new URL('../fixtures/opfirst/', import.meta.url);
const cases = JSON.parse(fs.readFileSync(new URL('cases.json', DIR), 'utf8'));
const pool = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('pool.json.gz', DIR))));
const baseline = JSON.parse(fs.readFileSync(new URL('baseline.json', DIR), 'utf8')).cases;
// task 1084 (header): the 3D items' content with each V-bit item's shape as it was before task 1084 (opfirst-measure.js dContent's own form)
const vbitShapesBefore1084 = (state) => md5(canonical(planReliefItems(state).map((i) => ({ cutType: i.cutType, cutDepth: i.cutDepth, footprints: i.footprints,
  shape: i.shape.cutterShape === 'vbit' ? { cutterShape: 'vbit', cutterAngle: i.shape.cutterAngle, toolDia: pocketToolDia(getPlanRecord(i.key)) } : i.shape }))));
const expand = (c) => {
  const sidecar = JSON.parse(JSON.stringify(c.sidecar));
  for (const e of sidecar.cutPlan || []) if (e && e[1] && e[1].levels && e[1].levels.$levels) e[1].levels = pool.levels[e[1].levels.$levels]; pickedSidecar(sidecar); // TASK 1111: its records picked a bit (else no toolpath)
  if (sidecar.stl && sidecar.stl.$stl) sidecar.stl = pool.stl[sidecar.stl.$stl];
  return { geometry: pool.geometry[c.geometry], sidecar, settings: c.settings };
};
// advisor ruling 1: the cases whose Guides hold different Depth / Offset / Bit (one Guide operation per value set now)
const GUIDE_ROWS = new Set(['matrix__guide-mixed-params']);
// TASK S2: every operation is listed (an operation is opened from its row): the cases with a Roughing that cuts nothing (refused: no Stock / no boundary shape) list
// that row too, "1 shape: nothing to cut" (before S2 it was not listed); their files, previews, Paths and 3D are unchanged
const CUT_NOTHING_ROWS = new Set(['boundary-810-node__0045__7c1e6253', 'boundary-810-node__0049__85e437cf', 'boundary-810-node__0050__6ae4dfb1', 'boundary-810-node__0058__f88413f7']);
// TASK 825 (V4): a Guide's row shows the depth that makes it its own operation (a Guide with no depth keeps "Guide"): the cases with such a Guide list it so now
// (their files, previews, Paths and 3D are unchanged)
const GUIDE_DEPTH_WORDS = new Set([
  'boundary-810-node__0038__be74bb42', 'boundary-810-node__0041__f1b10001', 'boundary-810-node__0044__e6dcd7c9',
  'boundary-810-node__0047__cfa8c730', 'export-own-hole-711-node__0004__d039839a', 'leadin-775-node__0088__9c799ee7',
  'boundary-810-node__0039__104b1105', 'boundary-810-node__0042__52c8659d', 'boundary-810-node__0048__61469c1f',
  'boundary-810-node__0051__18b249f0', 'boundary-810-node__0037__4dd1cefa', 'boundary-810-node__0040__6a83caf4',
  'boundary-810-node__0043__6cce202e', 'boundary-810-node__0046__099653c8', 'leadin-775-node__0012__2fe3fbe6',
  'leadin-775-node__0018__6738e5e1', 'leadin-775-node__0084__4fa2df27', 'leadin-775-node__0096__f564d9ec',
]);
// TASK 822: tabs are kept off the stretches where a gap strip does not fit (#core/hold-part tabLayout `fit`) instead of refusing the whole hold: the cases whose
// Outside tabs were REFUSED ('strip': a tab of the even spread landed where its strip did not fit) and are now PLACED (the drawing tests/fixtures/report/
// midpoint-move.json, its 3077.8 mm outline: 21 tabs). Their file, preview, Paths, 3D and Operations row change on purpose; every other case is unchanged
export const TABS_PLACED_822 = new Set(['bezier-loops-761-node__0028__64ea064e', 'leadin-775-node__0071__64ea064e']);
// TASK 836 (owner ruling 2026-11-20: lead-ins removed from the app): REBASED BY NAME: the 42 cases whose stored sidecar holds an On line record with a lead-in on
// (exactly those: checked below). Their lead-in fields are dropped on load (apps/shaper/src/shaper-doc.js dropLeadIn), so the On line outline is cut as the plain
// closed loop: their download, preview, Paths view, 3D items and Operations row change on purpose (3 of them, whose lead-in was refused and so already cut closed:
// only their 3D items' lead-in data and their Operations row's "refused" words); the selection list (f) is unchanged. Every other case stays byte-identical.
export const LEAD_IN_REMOVED_836 = new Set([
  'cam-paths-787-node__0012__4cee22ef', 'cam-paths-787-node__0013__901ccb52', 'cam-paths-787-node__0014__88ba5db9', 'cam-paths-787-node__0015__e0016b8e',
  'cam-paths-787-node__0016__3e27a71b', 'cam-paths-787-node__0017__fe991460', 'cam-paths-787-node__0018__951f046e', 'leadin-775-node__0173__826b35f3',
  'leadin-775-node__0174__123b3f43', 'leadin-775-node__0175__071f7735', 'leadin-775-node__0176__ea330ef5', 'leadin-775-node__0177__bc97e118',
  'leadin-775-node__0178__af0bd3af', 'leadin-775-node__0179__87e5ec12', 'leadin-775-node__0180__8110408c', 'leadin-775-node__0181__ed5cb347',
  'leadin-775-node__0182__1b5d1c48', 'leadin-775-node__0183__4e89eda0', 'leadin-775-node__0184__6ae17093', 'leadin-775-node__0185__2cc6bdd6',
  'leadin-775-node__0186__47756612', 'leadin-775-node__0187__de97a007', 'leadin-775-node__0188__31f22120', 'leadin-775-node__0189__5a007c19',
  'leadin-775-node__0190__f1f21724', 'leadin-775-node__0191__c32af6bb', 'leadin-775-node__0192__7e2d8dd7', 'leadin-775-node__0194__b28b7a68',
  'leadin-arc-778-node__0004__46e895be', 'leadin-arc-778-node__0005__ba754e06', 'leadin-arc-778-node__0006__53266743', 'leadin-arc-778-node__0007__d894bb5d',
  'leadin-arc-778-node__0008__3a102117', 'leadin-arc-778-node__0009__96fea1d0', 'leadin-arc-778-node__0010__3968586a', 'leadin-arc-778-node__0011__97025162',
  'leadin-arc-778-node__0012__936ea33c', 'leadin-arc-778-node__0013__e81cf77a', 'matrix__old-values', 'matrix__online-leadin-calc',
  'matrix__online-leadin-custom', 'matrix__online-leadin-dragged',
]);
// TASK 1083 (owner 2026-11-30 "yes fix": BUG-691 / BUG-693 / BUG-694, docs/BUG-ARCHIVE.md): REBASED BY NAME: the cases with a Roughing / Contour from levels whose file
// held an element the bit has no room in (BUG-694: the Origin's keep-back leaves nothing), a Terraces spill in another area of its level (BUG-691), or whose preview's
// "level k of N" counted levels the file does not write (BUG-693). Their download (a: those elements gone, BUG-691's pocket re-united), preview (b: the labels), Paths (c),
// 3D items (dContent) and Operations row (eNoId: its pass count) change on purpose; the selection list (f) is unchanged, and the case is checked for what the fix
// guarantees: every level element of the FILE leaves the bit room (#core bitHasRoom) and each operation's labels number 1..N. Per case, the file before / after
// (.evidence/1083/cases-diff.txt, the code before 1083 swapped in): only elements removed (and the BUG-691 pocket), labels renumbered. Every other case stays byte-identical.
export const ROUGHING_FIXES_1083 = new Set([
  'boundary-810-node__0008__dd73173c', 'boundary-810-node__0010__bb08a6dd', 'boundary-810-node__0020__de3fe924', 'boundary-810-node__0028__2fa2ada1',
  'boundary-810-node__0032__e32d2d13', 'boundary-810-node__0034__660f277d', 'boundary-810-node__0054__14c6aa3e', 'boundary-810-node__0061__c61094cf',
  'boundary-810-node__0062__c6b15c4a', 'boundary-810-node__0064__27552fa0', 'boundary-810-node__0066__201d8ae2', 'matrix__relief-block-boundaryBox',
  'matrix__relief-block-boundaryOn', 'matrix__relief-block-contour', 'matrix__relief-block-minw', 'matrix__relief-block-terraces14',
  'matrix__relief-dome-boundaryBox', 'matrix__relief-dome-boundaryOn', 'matrix__relief-dome-contour', 'matrix__relief-dome-contourSettings',
  'matrix__relief-dome-heights', 'matrix__relief-dome-minw', 'matrix__relief-drafted-boundaryBox', 'matrix__relief-drafted-boundaryOn',
  'matrix__relief-drafted-contourSettings', 'matrix__relief-drafted-heights', 'matrix__relief-drafted-minw', 'roughing-contour-792-node__0022__fac21c90',
  'stl-orient-808-node__0001__b81e3abc', 'stl-orient-808-node__0003__7e69461c', 'stl-orient-808-node__0004__de0d9334',
]);
// TASK 1124 (1123 E: the 3D Review's hairline overcuts at steep walls): a relief Contour's DRAWN centre path (its cuts' `centers`: the Paths view, the 3D items) is
// ONE-SIDED now (#core/stepped-cut.js drawnCentres: never nearer the material than the Origin's own path, at most 0.11 mm farther). REBASED BY NAME: the cases with a
// Contour on a part with levels (exactly those whose Paths (c) and 3D items (dContent) change; scanned over every case with levels, .evidence/1124 scan-corpus.mjs);
// their download (a), preview (b), Operations row (eNoId) and selection list (f) are unchanged (a saved Contour is cut as before: Adaptive heights off), and the case is
// checked for what the fix guarantees: every drawn centre point of its relief contour passes at least the bit radius + its Offset off its line.
export const DRAWN_CENTRES_1124 = new Set([
  'boundary-810-node__0012__5bd364e1', 'boundary-810-node__0022__53f59756', 'boundary-810-node__0024__bda54166', 'boundary-810-node__0036__2d785079',
  'boundary-810-node__0051__18b249f0', 'level-smooth-809-node__0004__5a35fb90', 'level-smooth-809-node__0005__c530c2ba', 'matrix__relief-block-contourSettings',
  'matrix__relief-block-contourWallsAll', 'matrix__relief-dome-contourWallsAll', 'matrix__relief-drafted-contour', 'matrix__relief-drafted-contourWallsAll',
  'roughing-contour-792-node__0018__407d7c3c', 'roughing-contour-792-node__0024__2f33b011',
]);
// TASK 1138 (the owner's phone: the relief Contour "takes forever"): a Contour on a part whose MESH is known (an STL relief: the case's sidecar holds its source) is cut
// from the part's HEIGHT MAP now (#core/relief-contour.js): its lines are the bit-CENTRE paths, written On line at offset 0, with extra heights and flat rings for its
// Leftover. REBASED BY NAME: exactly the cases with such a Contour (scanned over the whole corpus, .evidence/1138 scan-corpus.mjs: 20 of 909; the two cases with a relief
// Contour on levels WITHOUT a mesh keep the polygon path and stay in DRAWN_CENTRES_1124's checks). Their download (a), preview (b), Paths (c), 3D items (dContent) and
// Operations row (eNoId: its pass count) change on purpose; the selection list (f) is unchanged, and the case is checked for what the switch guarantees: every Contour
// element of its file is an On line cut at offset 0 whose drawn centre path IS its line.
export const RELIEF_CONTOUR_1138 = new Set([
  'boundary-810-node__0010__bb08a6dd', 'boundary-810-node__0012__5bd364e1', 'boundary-810-node__0022__53f59756', 'boundary-810-node__0024__bda54166',
  'boundary-810-node__0034__660f277d', 'boundary-810-node__0036__2d785079', 'boundary-810-node__0061__c61094cf', 'boundary-810-node__0062__c6b15c4a',
  'level-smooth-809-node__0004__5a35fb90', 'level-smooth-809-node__0005__c530c2ba', 'matrix__relief-block-contour', 'matrix__relief-block-contourSettings',
  'matrix__relief-block-contourWallsAll', 'matrix__relief-dome-contour', 'matrix__relief-dome-contourSettings', 'matrix__relief-dome-contourWallsAll',
  'matrix__relief-drafted-contour', 'matrix__relief-drafted-contourSettings', 'matrix__relief-drafted-contourWallsAll', 'roughing-contour-792-node__0018__407d7c3c',
]);
// TASK 1143 (the owner: his relief Roughing takes 30+ s on the phone; task 1145: a dropped terrace piece left a post at the board's height): a ROUGHING on a part whose

// MESH is known (an STL relief: the case's sidecar holds its source) is cut on the part's HEIGHT GRID now (#core/relief-rough.js): its paths are pockets and On line

// loops along its thin terraces, no spot ever dropped. REBASED BY NAME: exactly the cases with such a Roughing (scanned over the whole corpus, .evidence/1143

// scan-corpus.mjs: 76 of 909). Their download (a), preview (b), Paths (c), 3D items (dContent) and Operations row (eNoId: its counts, its note) change on purpose; the

// selection list (f) is unchanged, and the case is checked for what the engine writes: every Roughing level element of its file a pocket or an On line loop at

// offset 0, each with the bit's room.

export const RELIEF_ROUGH_1143 = new Set([

  'boundary-810-node__0002__9c0cb5e6', 'boundary-810-node__0004__793caac8', 'boundary-810-node__0006__b9cb7a22', 'boundary-810-node__0008__dd73173c',

  'boundary-810-node__0010__bb08a6dd', 'boundary-810-node__0012__5bd364e1', 'boundary-810-node__0014__52e0f35b', 'boundary-810-node__0016__221c0094',

  'boundary-810-node__0018__83d58d8b', 'boundary-810-node__0020__de3fe924', 'boundary-810-node__0022__53f59756', 'boundary-810-node__0024__bda54166',

  'boundary-810-node__0026__a7f18182', 'boundary-810-node__0028__2fa2ada1', 'boundary-810-node__0030__159b44df', 'boundary-810-node__0032__e32d2d13',

  'boundary-810-node__0034__660f277d', 'boundary-810-node__0036__2d785079', 'boundary-810-node__0053__b9ae76d5', 'boundary-810-node__0054__14c6aa3e',

  'boundary-810-node__0055__89dea496', 'boundary-810-node__0056__2c62e80e', 'boundary-810-node__0057__fc0a9b69', 'boundary-810-node__0058__f88413f7',

  'boundary-810-node__0059__a4ebc9f4', 'boundary-810-node__0060__eb6a15bf', 'boundary-810-node__0061__c61094cf', 'boundary-810-node__0062__c6b15c4a',

  'level-smooth-809-node__0002__e3033bae', 'level-smooth-809-node__0003__6e41c794', 'level-smooth-809-node__0004__5a35fb90', 'level-smooth-809-node__0005__c530c2ba',

  'matrix__relief-block-boundaryBox', 'matrix__relief-block-boundaryOn', 'matrix__relief-block-contour', 'matrix__relief-block-contourSettings',

  'matrix__relief-block-contourWallsAll', 'matrix__relief-block-heights', 'matrix__relief-block-minw', 'matrix__relief-block-nested', 'matrix__relief-block-smooth0',

  'matrix__relief-block-terraces', 'matrix__relief-block-terraces14', 'matrix__relief-dome-boundary-shape', 'matrix__relief-dome-boundary-stock',

  'matrix__relief-dome-boundaryBox', 'matrix__relief-dome-boundaryOn', 'matrix__relief-dome-contour', 'matrix__relief-dome-contourSettings',

  'matrix__relief-dome-contourWallsAll', 'matrix__relief-dome-heights', 'matrix__relief-dome-minw', 'matrix__relief-dome-nested', 'matrix__relief-dome-smooth0',

  'matrix__relief-dome-terraces', 'matrix__relief-dome-terraces14', 'matrix__relief-drafted-boundaryBox', 'matrix__relief-drafted-boundaryOn',

  'matrix__relief-drafted-contour', 'matrix__relief-drafted-contourSettings', 'matrix__relief-drafted-contourWallsAll', 'matrix__relief-drafted-heights',

  'matrix__relief-drafted-minw', 'matrix__relief-drafted-nested', 'matrix__relief-drafted-smooth0', 'matrix__relief-drafted-terraces',

  'matrix__relief-drafted-terraces14', 'roughing-contour-792-node__0017__13a16098', 'roughing-contour-792-node__0018__407d7c3c', 'stl-orient-808-node__0003__7e69461c',

  'stl-relief-807-node__0002__0305084c', 'stl-slice-790-node__0003__490a86ba', 'stl-slice-790-node__0004__ace65748', 'stl-slice-790-node__0006__c99cb48c',

  'stl-slice-790-node__0009__e503c979', 'stl-slice-790-node__0012__0dab08b3',

]);

const segD = (p, a, b) => { const vx = b.x - a.x, vy = b.y - a.y, L = vx * vx + vy * vy, t = L ? Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / L)) : 0; return Math.hypot(p.x - a.x - t * vx, p.y - a.y - t * vy); };
/** TASK 1124: the closest a relief contour's drawn centre point comes to its line, less the bit radius + its Offset (>= 0: never nearer than the Origin's path). */
export function drawnCentreMargin(state) {
  let worst = Infinity;
  for (const w of exportFileOf(state, { preview: true }).written) {
    const cut = w.cut;
    if (!cut || !cut.terrace || cut.kind !== 'loop' || !Array.isArray(cut.centers) || !cut.polygon) continue;
    const keep = (Number(cut.rec.toolDia) || 0) / 2 + (Number(cut.rec.cutOffset) || 0), P = cut.polygon;
    for (const ctr of cut.centers) for (const q of ctr.points) { let d = Infinity; for (let i = 0, j = P.length - 1; i < P.length; j = i++) d = Math.min(d, segD(q, P[j], P[i])); worst = Math.min(worst, d - keep); }
  }
  return worst;
}
const onlineLeadIn = (sidecar) => (sidecar.cutPlan || []).filter((e) => Array.isArray(e) && e[1] && e[1].cutType === 'online' && e[1].leadIn === true);
const ASSERTED = ['a', 'b', 'c', 'dContent', 'eNoId', 'f'];

export async function runCorpus(part, parts) {
  let checks = 0;
  const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
  const measureNow = (state) => { const entries = planEntries(); return measure({ state, entries, ops: describeOperations(state, entries), reliefItems: planReliefItems(state), selections: getSelections() }); };
  const report = { cases: 0, records: 0, unassigned: 0, operations: 0, splits: 0, hiddenLost: 0, model: 0, guideCases: [], hiddenCases: 0, contours: 0, contourSplits: 0, contourNoPart: 0 };
  const differ = [];

  assert.equal(DOC_VERSION, 6, 'the Shaper sidecar is version 6 (TASK S2: 4, a Contour carries its own Depth, Walls and Wall side; TASK 1154: 5, Stock to leave; TASK 1163: 6, the membership pick)');
  for (const c of cases.filter((x, n) => n % parts === part)) {
    const x = expand(c);
    const state = loadCase(x);
    const r = applyShaperDoc(x.sidecar, state);
    const m = r && r.migration;
    ok(m && m.splits === 0, `${c.name}: the migration splits no operation (${m && m.splits})`);
    for (const k of ['records', 'unassigned', 'operations', 'splits', 'hiddenLost', 'model']) report[k] += m[k];
    if (m.hiddenLost) report.hiddenCases++;
    if (m.guideOps > 1) report.guideCases.push(c.name);
    // TASK S2: then version 3 -> 4: each Contour gets its own values (what S1 read live from its part); no Contour is split, none loses a shape
    ok(m.contours && m.contours.splits === 0 && m.contours.noPart === 0, `${c.name}: the Contours' own values: no split, no shape without a part (${JSON.stringify(m.contours)})`);
    report.contours += m.contours.contours; report.contourSplits += m.contours.splits; report.contourNoPart += m.contours.noPart;
    ok(m.heights && m.heights.splits === 0, `${c.name}: a Roughing's / Contour's Depth = its Bottom: no split (${JSON.stringify(m.heights)})`); report.heightsMerged = (report.heightsMerged || 0) + m.heights.merged;
    const now = measureNow(state), base = baseline[c.name];
    ok(LEAD_IN_REMOVED_836.has(c.name) === (onlineLeadIn(x.sidecar).length > 0), `${c.name}: in the TASK 836 list exactly when its sidecar has an On line lead-in`);
    if (LEAD_IN_REMOVED_836.has(c.name)) { // TASK 836: why it changes, and what it is now
      ok(!/"leadIn/.test(JSON.stringify(captureShaperDoc())), `${c.name}: its lead-in fields are dropped on load (TASK 836)`);
      ok(describeOperations(state, planEntries()).every((o) => !/lead-in/.test(o.rowText)), `${c.name}: no Operations row speaks of a lead-in (TASK 836)`);
      ok(planReliefItems(state).every((i) => i.footprints.every((fp) => !('leadIn' in fp))), `${c.name}: no 3D item carries a lead-in (TASK 836)`);
      ok(['a', 'b', 'c', 'dContent', 'eNoId'].some((k) => now[k] !== base[k]) && now.f === base.f, `${c.name}: changed on purpose (TASK 836), its selection list unchanged`);
      for (const [key, r] of onlineLeadIn(x.sidecar)) { // the On line outline that had the lead-in: written as the plain closed loop (with Tabs: its open strokes, as before)
        const mine = planEntries().filter((e) => e.planKey === key);
        if (!mine.length || r.holdPart === 'tabs') continue;
        const els = [...shaperSvgOf(state, mine).matchAll(/<path d="([^"]*)"[^>]*shaper:cutType="online"/g)].map((m) => m[1]);
        ok(els.length > 0 && els.every((d) => /Z$/.test(d)), `${c.name} ${key}: its On line outline is written CLOSED, the plain loop (TASK 836): ${els.map((d) => d.slice(-12)).join(' | ')}`);
        report.closedChecked = (report.closedChecked || 0) + 1;
      }
      report.leadInRemoved = (report.leadInRemoved || 0) + 1;
    }
    if (!LEAD_IN_REMOVED_836.has(c.name)) for (const k of ASSERTED) {
      if (k === 'eNoId' && GUIDE_ROWS.has(c.name)) { ok(now[k] !== base[k], `${c.name}: Guides with different values list one operation each (advisor ruling 1)`); continue; }
      if (k === 'eNoId' && GUIDE_DEPTH_WORDS.has(c.name)) { ok(now[k] !== base[k] && describeOperations(state, planEntries()).some((o) => /^Guide · /.test(o.rowText)), `${c.name}: its Guide's row shows its depth (TASK 825 V4)`); continue; }
      if (TABS_PLACED_822.has(c.name) && k !== 'f') { ok(now[k] !== base[k] && planReliefItems(state).some((i) => i.footprints.some((fp) => fp.hold && fp.hold.role === 'pass' && fp.hold.narrow === true && fp.hold.count === 21)), `${c.name}.${k}: its refused tabs are placed now: 21 tabs kept off the stretches too narrow for a gap strip (TASK 822)`); continue; }
      if (k === 'eNoId' && CUT_NOTHING_ROWS.has(c.name)) { ok(now[k] !== base[k] && describeOperations(state, planEntries()).some((o) => /: nothing to cut(: .+)?$/.test(o.regions) /* TASK 1153: + why */), `${c.name}: its Roughing that cuts nothing is listed (TASK S2)`); continue; }
      if (RELIEF_CONTOUR_1138.has(c.name) && k !== 'f') continue; // TASK 1138: checked below
      if (RELIEF_ROUGH_1143.has(c.name) && k !== 'f') continue; // TASK 1143: checked below
      if (ROUGHING_FIXES_1083.has(c.name) && k !== 'f') continue; // TASK 1083: checked below
      if (DRAWN_CENTRES_1124.has(c.name) && (k === 'c' || k === 'dContent')) { ok(now[k] !== base[k], `${c.name}.${k}: its relief Contour's drawn centre path changed on purpose (TASK 1124)`); continue; }
      if (k === 'dContent' && now[k] !== base[k] && vbitShapesBefore1084(state) === base[k]) { report.vbitShape1084 = (report.vbitShape1084 || 0) + 1; checks++; continue; } // task 1084 (header)
      // TASK 1153 (the card's notes section is gone: a refusal is said on its Operations row; a saved Contour on a drawn shape opens as its plain cut): the Operations list's words
      // may change, and only them: the file, its preview, the paths and the 3D input stay the baseline's, and the rows now say why (a refusal, fewer tabs, the cutting length) or
      // a drawn Contour became its Inside / On line / Outside
      if (k === 'eNoId' && now[k] !== base[k] && ['a', 'b', 'c', 'dContent'].every((q) => now[q] === base[q])
        && (describeOperations(state, planEntries()).some((o) => / refused|only \d+ of \d+ tabs fit|nothing to cut: |deeper than the /.test(`${o.regions} ${o.detail || ''}`)) || /contour/.test(JSON.stringify(x.sidecar)))) { report.rows1153 = (report.rows1153 || 0) + 1; checks++; continue; }
      // TASK 1154: a Roughing's / Contour's allowance, Offset and Floor allowance are read as its Stock to leave (shaper-doc.js migrateStock: the same cut, the same file):
      // its row says "stock to leave: sides X, floor Y" (the card's own names) where it said "allowance X" / "offset X", and only that changes
      // (a TASK 1124 case's drawn centre path, c and dContent, changes on purpose: checked by its own rule above)
      if (k === 'eNoId' && now[k] !== base[k] && ['a', 'b', 'c', 'dContent'].every((q) => now[q] === base[q] || (DRAWN_CENTRES_1124.has(c.name) && (q === 'c' || q === 'dContent')))
        && (x.sidecar.cutPlan || []).some((e) => e && e[1] && /^(roughing|stepped-|contour)/.test(e[1].cutType) && (Number(e[1].cutOffset) || Number(e[1].finishAllowance) > 0 || Number(e[1].floorAllowance) > 0))
        && describeOperations(state, planEntries()).some((o) => /stock to leave: /.test(o.detail || ''))) { report.rows1154 = (report.rows1154 || 0) + 1; checks++; continue; }
      if (now[k] !== base[k]) differ.push(`${c.name}.${k}`);
      checks++;
    }
    if (RELIEF_CONTOUR_1138.has(c.name)) { // TASK 1138: why it changes, and what it is now
      const cuts = exportFileOf(state, { preview: true }).written.map((w) => w.cut).filter((cut) => cut && cut.terrace && cut.rec && cut.rec.levelsOp === undefined && cut.cutType === 'online');
      const lines = shaperSvgOf(state, planEntries()).split('\n').filter((l) => /shaper:cutType="online"/.test(l));
      ok(cuts.length > 0 && cuts.every((cut) => cut.rec.cutOffset === 0 && cut.centers.length === 1 && cut.centers[0].points === cut.polygon) && lines.length >= cuts.length && lines.every((l) => /shaper:cutOffset="0(mm|in)"/.test(l)), `${c.name}: its relief Contour writes ${cuts.length} bit-centre lines, On line at offset 0 (TASK 1138)`);
      report.reliefContour1138 = (report.reliefContour1138 || 0) + 1;
    }
    if (RELIEF_ROUGH_1143.has(c.name)) { // TASK 1143: what its relief Roughing writes now
      const cuts = exportFileOf(state, { preview: true }).written.map((w) => w.cut).filter((cut) => cut && cut.terrace && cut.rec && (cut.rec.levelsOp === undefined) && (cut.cutType === 'pocket' || cut.cutType === 'online'));
      ok(cuts.every((cut) => bitHasRoom(cut) && (cut.cutType === 'pocket' || (cut.rec.cutOffset === 0 && cut.centers.length === 1 && cut.centers[0].points === cut.polygon))), `${c.name}: its relief Roughing writes pockets with room and On line loops at offset 0 (TASK 1143: ${cuts.length} level elements)`);
      report.reliefRough1143 = (report.reliefRough1143 || 0) + 1;
    }
    if (DRAWN_CENTRES_1124.has(c.name) && !RELIEF_CONTOUR_1138.has(c.name)) { const m1124 = drawnCentreMargin(state); ok(Number.isFinite(m1124) && m1124 >= -1e-6, `${c.name}: every drawn centre point of its relief contour at least r + its Offset off its line (TASK 1124: ${m1124.toFixed(4)} mm beyond)`); }
    if (ROUGHING_FIXES_1083.has(c.name)) { // TASK 1083: why it changes, and what it is now
      ok(['a', 'b', 'c', 'dContent', 'eNoId'].some((k) => now[k] !== base[k]), `${c.name}: changed on purpose (TASK 1083)`);
      const p = exportFileOf(state, { preview: true }), levelCuts = p.written.filter((w) => w.cut && w.cut.terrace && w.cut.room !== undefined).map((w) => w.cut);
      ok(levelCuts.every(bitHasRoom), `${c.name}: every level element of the file (a part with levels: a slope's stepped levels carry none) leaves the bit room (TASK 1083, BUG-694)`);
      const byOp = new Map();
      for (const m of p.svg.matchAll(/data-op="([^"]*)"[^>]*?data-step="(\d+)\/(\d+)"|data-step="(\d+)\/(\d+)"[^>]*?data-op="([^"]*)"/g)) {
        const [op, k, n] = m[1] !== undefined ? [m[1], +m[2], +m[3]] : [m[6], +m[4], +m[5]];
        if (!byOp.has(op)) byOp.set(op, { k: new Set(), n: new Set() });
        byOp.get(op).k.add(k); byOp.get(op).n.add(n);
      }
      ok(byOp.size > 0 && [...byOp.values()].every(({ k, n }) => n.size === 1 && [...n][0] === k.size && [...k].every((x) => x >= 1 && x <= k.size)), `${c.name}: each operation's labels number its written levels 1..N (TASK 1083, BUG-693)`);
      report.roughingFixed = (report.roughingFixed || 0) + 1;
    }
    // the version 4 document (TASK S2; `v3` below = the current version's document): saved, reloaded = the same JSON and the same measurements
    const v3 = JSON.parse(JSON.stringify(captureShaperDoc()));
    ok(v3.version === 6 && Array.isArray(v3.operations) && !('cutPlan' in v3) && !('opOrder' in v3), `${c.name}: saved as version 6 (TASK 1154: 5; TASK 1163: 6)`);
    if (v3.operations.some((o) => o.type === 'contour') && !m.heights.merged) { // (a merged Bottom cannot be told back from the version 4 document) // TASK S2: the same document stored as version 3 (its Contours as S1 stored them: depth 'unset', no wall side; the walls in effect kept) reads back to the same version 4 document
      const asV3 = { ...JSON.parse(JSON.stringify(v3)), version: 3, operations: v3.operations.map((o) => (o.type === 'contour' ? { ...o, settings: { ...Object.fromEntries(Object.entries(o.settings).filter(([k]) => k !== 'wallSide')), cutDepth: 'unset' } } : o)) };
      const state3 = loadCase({ ...x, geometry: serializeDocument(state).geometry });
      applyShaperDoc(asV3, state3);
      assert.deepEqual(JSON.parse(JSON.stringify(captureShaperDoc())).operations.map((o) => [o.type, o.settings.cutDepth, o.settings.walls, o.settings.wallSide]), v3.operations.map((o) => [o.type, o.settings.cutDepth, o.settings.walls, o.settings.wallSide]), `${c.name}: a version 3 document's Contours read back with the same own values`); checks++;
      if (md5(pageBefore879(shaperSvgOf(state3, planEntries()), state3)) !== now.a) differ.push(`${c.name}.a (v3 -> v4)`);
    }
    const state2 = loadCase({ ...x, geometry: serializeDocument(state).geometry }); // the saved document: its geometry as the load left it (a version 1 document's kept holes are combined profiles now)
    applyShaperDoc(JSON.parse(JSON.stringify(v3)), state2);
    assert.deepEqual(JSON.parse(JSON.stringify(captureShaperDoc())), v3, `${c.name}: version 3 saved -> reloaded = the same version 3 JSON`); checks++;
    const againA = md5(pageBefore879(shaperSvgOf(state2, planEntries()), state2)); // TASK 879: `a` is measured with the page as before 879 // the reloaded version 3 document's download (its JSON is equal above: the rest derives alike)
    if (againA !== now.a) differ.push(`${c.name}.a (v3 reload)`);
    // an undo snapshot right after loading gives the same document back
    const snap = capturePrepare();
    applyPrepare(JSON.parse(JSON.stringify(snap)));
    assert.deepEqual(JSON.parse(JSON.stringify(captureShaperDoc())), v3, `${c.name}: undo right after loading is a no-op`); checks++;
    report.cases++;
  }
  if (differ.length) { const by = {}; for (const d of differ) { const k = d.replace(/^.*.(w+)( (v3 reload))?$/, '$1$2'); (by[k] = by[k] || []).push(d); } for (const [k, v] of Object.entries(by)) console.log(`DIFFER ${k}: ${v.length}: ${v.slice(0, 6).join(', ')}`); }
  assert.deepEqual(differ, [], `measurements that differ from the baseline: ${differ.slice(0, 20).join(', ')}`);
  if (report.leadInRemoved) { assert.ok(report.closedChecked > 0, 'TASK 836: the On line outlines of the rebased cases were checked closed'); console.log(`TASK 836: ${report.leadInRemoved} lead-in cases rebased by name, ${report.closedChecked} On line outlines checked closed`); }
  assert.deepEqual(report.guideCases, cases.filter((x, n) => n % parts === part && GUIDE_ROWS.has(x.name)).map((x) => x.name), 'the cases with more than one Guide operation are exactly the declared ones');

  if (part === 0) for (const appVersion of [2, 3]) { // the version guard (task 812): an app of version 2 (S0) or 3 (S1) opens a migrated version 4 document (the kitchen sink) but never writes over it
  {
    const c = cases.find((x) => x.name === 'matrix__kitchen-sink-reordered');
    const x = expand(c), state = loadCase(x);
    applyShaperDoc(x.sidecar, state);
    const v3 = JSON.parse(JSON.stringify(captureShaperDoc()));
    const profile = await createProfile();
    const raw = profile.createProjectStore({ adapter: profile.adapter, legacySource: async () => null, channel: null });
    const id = await createNamedDesign(profile, 'shaper', 'Made by S1', serializeDocument(state, { hosts: { shaper: v3 } }));
    await raw.open(id);
    const before = JSON.stringify((await raw.get(id)).document);
    const writes = [];
    const store = new Proxy(raw, { get(t, k) { const v = t[k]; return ['save', 'overwrite', 'saveAs', 'newDesign'].includes(k) && typeof v === 'function' ? (...a) => { writes.push(k); return v.apply(t, a); } : v; } });
    let edits = 0;
    const restores = [];
    const buf = createDocumentBuffer({ state: { joints: new Map(), shapes: [], constraints: [] }, app: 'shaper', hostName: 'shaper', hostVersion: appVersion, getHostData: () => ({ version: appVersion, cutPlan: [], edits }), store, pollMs: 40, onRestored: (r) => restores.push(r) });
    await buf.restore();
    ok(restores.length === 1 && restores[0].newer === true, `the version ${appVersion} app opens the version 4 document as made by a newer version`);
    buf.start(); edits = 1; await new Promise((r) => setTimeout(r, 300)); edits = 2; await buf.flush();
    buf.stop();
    ok(writes.length === 0, `the version ${appVersion} app wrote nothing over it (${writes.join(', ')})`);
    ok(JSON.stringify((await raw.get(id)).document) === before, 'the stored version 4 document is byte for byte what it was');
  }
  }

  console.log(`opfirst corpus part ${part + 1}/${parts}: ${report.cases} cases, migration report: ${JSON.stringify(report)}`);
  return { checks, report };

}
