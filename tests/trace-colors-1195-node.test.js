// tests/trace-colors-1195-node.test.js — TASK 1195 (with Addenda 1–5):
// Verifies Trace colour count slider (2..64, default 16), palette extraction from ImageTracer tracedata,
// drag-to-merge keeping destination colour (single + multi-select), Separate, SVG recolouring without re-quantizing,
// merge re-application after re-trace within RGB tolerance, and sidecar round-trip with old-design defaults.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serializeDocument, deserializeDocument } from '../packages/core/document.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORKER_PATH = path.join(REPO_ROOT, 'apps', 'trace', 'src', 'tracer-worker.js');

const workerSrc = fs.readFileSync(WORKER_PATH, 'utf8');
const workerFns = new Function(
  'importScripts',
  'self',
  `${workerSrc}\nreturn { buildOptions, extractPaletteFromTracedata: typeof extractPaletteFromTracedata === 'function' ? extractPaletteFromTracedata : null };`
)(() => {}, {});

const { buildOptions, extractPaletteFromTracedata } = workerFns;
assert.strictEqual(typeof buildOptions, 'function', 'loaded buildOptions from tracer-worker.js');

// ── 1. buildOptions: Colours slider drives numberofcolors (2..64, default 16); B&W unchanged ───────────────────
{
  const base = { threshold: 128, blur: 0, colorMode: 'color', simplify: 0, smooth: 0 };
  const defOpts = buildOptions(base);
  const explicit16 = buildOptions({ ...base, colors: 16 });
  assert.strictEqual(defOpts.numberofcolors, 16, 'omitted colors defaults to 16');
  assert.deepStrictEqual(explicit16, defOpts, 'explicit colors=16 matches default options exactly');

  assert.strictEqual(buildOptions({ ...base, colors: 2 }).numberofcolors, 2, 'colors=2 reaches numberofcolors');
  assert.strictEqual(buildOptions({ ...base, colors: 6 }).numberofcolors, 6, 'colors=6 reaches numberofcolors');
  assert.strictEqual(buildOptions({ ...base, colors: 32 }).numberofcolors, 32, 'colors=32 reaches numberofcolors');
  assert.strictEqual(buildOptions({ ...base, colors: 64 }).numberofcolors, 64, 'colors=64 reaches numberofcolors');
  assert.strictEqual(buildOptions({ ...base, colors: 1 }).numberofcolors, 2, 'below min clamps to 2');
  assert.strictEqual(buildOptions({ ...base, colors: 99 }).numberofcolors, 64, 'above max clamps to 64');

  const bwOpts = buildOptions({ ...base, colorMode: 'bw', colors: 40 });
  assert.strictEqual(bwOpts.numberofcolors, 2, 'B&W mode ignores colors slider and keeps numberofcolors=2');
  console.log('PASS buildOptions colors slider (2..64, default 16, B&W untouched)');
}

// ── 2. extractPaletteFromTracedata: shares from ImageTracer layers + palette ──────────────────────────────────
{
  assert.strictEqual(typeof extractPaletteFromTracedata, 'function', 'tracer-worker exposes extractPaletteFromTracedata');
  const rectPath = (x, y, w, h, isholepath = false, holechildren = []) => ({
    isholepath,
    holechildren,
    segments: [
      { type: 'L', x1: x, y1: y, x2: x + w, y2: y },
      { type: 'L', x1: x + w, y1: y, x2: x + w, y2: y + h },
      { type: 'L', x1: x + w, y1: y + h, x2: x, y2: y + h },
      { type: 'L', x1: x, y1: y + h, x2: x, y2: y },
    ],
  });
  // Layer 0: 100x100 square with a 50x50 hole => area 7500 (75%)
  // Layer 1: 50x50 square => area 2500 (25%)
  // Layer 2: transparent => ignored
  // Layer 3: empty layer => ignored
  const td = {
    width: 100,
    height: 100,
    palette: [
      { r: 224, g: 48, b: 48, a: 255 },
      { r: 32, g: 64, b: 208, a: 255 },
      { r: 255, g: 255, b: 255, a: 0 },
      { r: 0, g: 255, b: 0, a: 255 },
    ],
    layers: [
      [rectPath(0, 0, 100, 100, false, [1]), rectPath(25, 25, 50, 50, true)],
      [rectPath(25, 25, 50, 50, false)],
      [rectPath(0, 0, 10, 10, false)],
      [],
    ],
  };
  const pal = extractPaletteFromTracedata(td);
  assert.strictEqual(pal.length, 2, 'only opaque non-empty layers appear');
  assert.strictEqual(pal[0].hex, '#e03030');
  assert.ok(Math.abs(pal[0].share - 75) < 0.01, `red share ~75%, got ${pal[0].share}`);
  assert.strictEqual(pal[1].hex, '#2040d0');
  assert.ok(Math.abs(pal[1].share - 25) < 0.01, `blue share ~25%, got ${pal[1].share}`);
  console.log('PASS extractPaletteFromTracedata computes shares with holes & skips transparent/empty layers');
}

// ── 3. color-groups.js: merge (destination wins), multi-select merge, separate, SVG recolour, re-trace ────────
const {
  COLORS_MIN,
  COLORS_MAX,
  COLORS_DEFAULT,
  MERGE_MATCH_TOLERANCE,
  buildColorGroups,
  mergeGroups,
  mergeManyInto,
  separateGroup,
  recolorSvg,
  reconcileMerges,
  normalizeMerges,
  collectSvgColors,
} = await import('../apps/trace/src/color-groups.js');

assert.strictEqual(COLORS_MIN, 2);
assert.strictEqual(COLORS_MAX, 64);
assert.strictEqual(COLORS_DEFAULT, 16);
assert.ok(MERGE_MATCH_TOLERANCE > 0 && MERGE_MATCH_TOLERANCE <= 40, 'reasonable RGB match tolerance');

const samplePalette = [
  { hex: '#e03030', share: 20, area: 2000, pathCount: 1 }, // red 1 (biggest red)
  { hex: '#a81818', share: 15, area: 1500, pathCount: 1 }, // red 2
  { hex: '#ff7070', share: 10, area: 1000, pathCount: 1 }, // red 3 (smallest red)
  { hex: '#2040d0', share: 25, area: 2500, pathCount: 1 }, // blue 1
  { hex: '#102080', share: 18, area: 1800, pathCount: 1 }, // blue 2
  { hex: '#6098f0', share: 12, area: 1200, pathCount: 1 }, // blue 3
];

// 3a. Single drag merge keeps DESTINATION colour (even when destination has smaller share — Addendum 4)
{
  let merges = mergeGroups([], '#e03030', '#ff7070');
  assert.strictEqual(merges.length, 1);
  assert.strictEqual(merges[0].target, '#ff7070', 'destination colour is kept');
  assert.deepStrictEqual(new Set(merges[0].members), new Set(['#ff7070', '#e03030']));

  // Dropping a 3rd colour onto the merged group keeps that group's colour
  merges = mergeGroups(merges, '#a81818', '#ff7070');
  assert.strictEqual(merges.length, 1);
  assert.strictEqual(merges[0].target, '#ff7070', 'dropping onto a group keeps that group colour');
  assert.deepStrictEqual(new Set(merges[0].members), new Set(['#ff7070', '#e03030', '#a81818']));

  const groups = buildColorGroups(samplePalette, merges);
  assert.strictEqual(groups.length, 4, '6 colours with 3 reds merged => 4 groups');
  const merged = groups.find((g) => g.target === '#ff7070');
  assert.ok(merged && merged.merged && merged.memberCount === 3, 'merged group reports memberCount=3');
  assert.strictEqual(merged.share, 45, 'merged share sums member shares (20+15+10=45)');

  // Separate splits back into 6 individual colours
  const separated = separateGroup(merges, '#ff7070');
  assert.strictEqual(separated.length, 0);
  assert.strictEqual(buildColorGroups(samplePalette, separated).length, 6);
  console.log('PASS single drag merge (destination wins), add to group, and Separate');
}

// 3b. Multi-select drag merge (Addendum 5): selected [red1, red2] dragged onto red3 => all 3 merge keeping red3
{
  const merges = mergeManyInto([], ['#e03030', '#a81818'], '#ff7070');
  assert.strictEqual(merges.length, 1);
  assert.strictEqual(merges[0].target, '#ff7070');
  assert.deepStrictEqual(new Set(merges[0].members), new Set(['#ff7070', '#e03030', '#a81818']));

  // Dropping onto one of the already-selected items keeps that destination item's colour
  const mergesSelfIncl = mergeManyInto([], ['#e03030', '#a81818', '#ff7070'], '#a81818');
  assert.strictEqual(mergesSelfIncl.length, 1);
  assert.strictEqual(mergesSelfIncl[0].target, '#a81818');
  assert.deepStrictEqual(new Set(mergesSelfIncl[0].members), new Set(['#a81818', '#e03030', '#ff7070']));
  console.log('PASS multi-select mergeManyInto keeps destination colour');
}

// 3c. SVG recolouring (no re-quantization; identity when no merges)
{
  const rawSvg =
    '<svg width="300" height="200" viewBox="0 0 300 200" xmlns="http://www.w3.org/2000/svg">' +
    '<path fill="rgb(224,48,48)" stroke="rgb(224,48,48)" stroke-width="1" opacity="1" d="M 0 0 L 50 0 L 50 50 Z " />' +
    '<path fill="rgb(168,24,24)" stroke="rgb(168,24,24)" stroke-width="1" opacity="1" d="M 50 0 L 100 0 L 100 50 Z " />' +
    '<path fill="rgb(255,112,112)" stroke="rgb(255,112,112)" stroke-width="1" opacity="1" d="M 100 0 L 150 0 L 150 50 Z " />' +
    '<path fill="rgb(32,64,208)" stroke="rgb(32,64,208)" stroke-width="1" opacity="1" d="M 0 50 L 50 50 L 50 100 Z " />' +
    '</svg>';

  assert.strictEqual(recolorSvg(rawSvg, []), rawSvg, 'empty merges returns SVG unchanged');

  const merges = mergeManyInto([], ['#e03030', '#a81818'], '#ff7070');
  const recolored = recolorSvg(rawSvg, merges);
  const colors = collectSvgColors(recolored);
  assert.deepStrictEqual(colors, ['#2040d0', '#ff7070'], '3 reds recoloured into destination #ff7070, blue untouched');
  assert.ok(recolored.includes('d="M 0 0 L 50 0 L 50 50 Z "'), 'path geometry preserved verbatim');
  assert.ok(recolored.includes('d="M 50 0 L 100 0 L 100 50 Z "'), 'second path geometry preserved verbatim');
  console.log('PASS recolorSvg recolours merged paths without changing geometry');
}

// 3d. Re-applying merges after re-trace (small RGB drift matched, disappeared colours dropped quietly)
{
  const savedMerges = [
    { target: '#a81818', members: ['#a81818', '#e03030', '#ff7070'] },
    { target: '#00cc00', members: ['#00cc00', '#22ee22'] }, // greens that will disappear
  ];
  // Slightly shifted reds after re-trace (each within ~6 RGB distance), blues present, greens gone
  const retracedPalette = [
    { hex: '#dc3331', share: 20, area: 2000, pathCount: 1 }, // ~5 from #e03030
    { hex: '#aa1a19', share: 15, area: 1500, pathCount: 1 }, // ~3 from #a81818
    { hex: '#fc726e', share: 10, area: 1000, pathCount: 1 }, // ~4 from #ff7070
    { hex: '#2040d0', share: 55, area: 5500, pathCount: 1 },
  ];
  const reconciled = reconcileMerges(retracedPalette, savedMerges);
  assert.strictEqual(reconciled.length, 1, 'disappeared green merge dropped quietly, shifted red merge kept');
  assert.strictEqual(reconciled[0].target, '#aa1a19', 'target updated to closest retraced red');
  assert.deepStrictEqual(new Set(reconciled[0].members), new Set(['#aa1a19', '#dc3331', '#fc726e']));
  console.log('PASS reconcileMerges matches shifted colours within tolerance and drops vanished merges');
}

// ── 4. Sidecar round-trip & old designs defaulting ────────────────────────────────────────────────────────────
{
  const { DEFAULT_PARAMS } = await import('../apps/trace/src/controls.js');
  assert.strictEqual(DEFAULT_PARAMS.colors, 16, 'DEFAULT_PARAMS.colors is 16');

  const emptyState = { joints: new Map(), shapes: [], constraints: [], sketches: [], activeSketchId: 'sk1', groups: [], profiles: [], parameters: [] };
  const merges = [{ target: '#a81818', members: ['#a81818', '#e03030'] }];
  const doc = serializeDocument(emptyState, {
    hosts: { trace: { imageName: 'sample', params: { ...DEFAULT_PARAMS, colorMode: 'color', colors: 6 }, colorMerges: merges } },
  });
  const loaded = deserializeDocument(JSON.parse(JSON.stringify(doc)), emptyState);
  assert.strictEqual(loaded.ok, true);
  assert.strictEqual(loaded.hosts.trace.params.colors, 6, 'colors slider value survives document round-trip');
  assert.deepStrictEqual(normalizeMerges(loaded.hosts.trace.colorMerges), merges, 'colorMerges survives document round-trip');

  // Old design sidecar without colors or colorMerges
  const oldSidecar = { imageName: 'legacy', params: { threshold: 100, blur: 1, colorMode: 'color', simplify: 0, smooth: 0, outlineOnly: true } };
  const restoredParams = { ...DEFAULT_PARAMS, ...oldSidecar.params };
  assert.strictEqual(restoredParams.colors, 16, 'old design without colors defaults to 16');
  assert.deepStrictEqual(normalizeMerges(oldSidecar.colorMerges), [], 'old design without colorMerges defaults to []');
  console.log('PASS sidecar round-trip and old-design defaults');
}
