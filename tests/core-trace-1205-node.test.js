// tests/core-trace-1205-node.test.js — TASK 1205:
//   1. Runs the full tracing pipeline in Node (vendored ImageTracer + buildOptions + extractPaletteFromTracedata
//      via packages/core/trace/index.js) on deterministic B&W and colour fixtures and asserts SVG string and
//      palette equal the golden captured from origin/main's apps/trace/src/tracer-worker.js before the move.
//   2. Asserts packages/core/trace imports nothing from apps/ or packages/ui and touches no document/window.
//   3. Asserts no file under apps/ or packages/ references cdn.jsdelivr.net/npm/imagetracerjs, and every
//      moved tracing function lives only under packages/core/trace/.
import assert from 'node:assert';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ImageTracer,
  buildOptions,
  extractPaletteFromTracedata,
  traceImageData,
  mergeGroups,
  recolorSvg,
  collectSvgColors,
} from '../packages/core/trace/index.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GOLDEN_PATH = path.join(REPO_ROOT, 'tests', 'fixtures', 'trace-1205-golden.json');
const CORE_TRACE_DIR = path.join(REPO_ROOT, 'packages', 'core', 'trace');
const VENDOR_IMGT_PATH = path.join(CORE_TRACE_DIR, 'vendor', 'imagetracer_v1.2.6.js');
const EXPECTED_VENDOR_SHA256 = '1f7e21062196c53f2565120fc0708eac197c8403ec1bea28b381056ea0c3fdb9';

const golden = JSON.parse(fs.readFileSync(GOLDEN_PATH, 'utf8'));

function makeBwFixture() {
  const width = 80, height = 60;
  const data = new Uint8ClampedArray(width * height * 4);
  data.fill(255);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const r = Math.hypot(x - 28, y - 30);
      const inRing = r <= 18 && r >= 10;
      const inRect = x >= 52 && x <= 70 && y >= 14 && y <= 46;
      if (inRing || inRect) {
        const i = (y * width + x) * 4;
        data[i] = 20; data[i + 1] = 20; data[i + 2] = 20; data[i + 3] = 255;
      }
    }
  }
  return { width, height, data };
}

function makeColorFixture() {
  const width = 80, height = 60;
  const data = new Uint8ClampedArray(width * height * 4);
  const setPx = (x, y, r, g, b) => {
    const i = (y * width + x) * 4;
    data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255;
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x < 40 && y < 30) setPx(x, y, 224, 48, 48);
      else if (x >= 40 && y < 30) setPx(x, y, 32, 64, 208);
      else if (x < 40 && y >= 30) setPx(x, y, 40, 160, 64);
      else setPx(x, y, 232, 200, 32);
    }
  }
  return { width, height, data };
}

// ── 1. Full Node pipeline matches pre-move origin/main golden (B&W outline, B&W full, Color) ──────────────────
{
  assert.strictEqual(ImageTracer.versionnumber, '1.2.6', 'vendored ImageTracer 1.2.6 loaded in Node');
  const vendorSha = crypto.createHash('sha256').update(fs.readFileSync(VENDOR_IMGT_PATH)).digest('hex');
  assert.strictEqual(vendorSha, EXPECTED_VENDOR_SHA256, 'vendored imagetracer_v1.2.6.js matches npm/jsdelivr sha256');

  const bwOutline = traceImageData(makeBwFixture(), golden.bwOutline.params);
  assert.strictEqual(bwOutline.svgStr, golden.bwOutline.svgStr, 'B&W outlineOnly=true SVG matches origin/main golden');
  assert.deepStrictEqual(bwOutline.palette, golden.bwOutline.palette, 'B&W outlineOnly=true palette matches golden');

  const bwFull = traceImageData(makeBwFixture(), golden.bwFull.params);
  assert.strictEqual(bwFull.svgStr, golden.bwFull.svgStr, 'B&W outlineOnly=false SVG matches origin/main golden');
  assert.deepStrictEqual(bwFull.palette, golden.bwFull.palette, 'B&W outlineOnly=false palette matches golden');
  assert.notStrictEqual(bwFull.svgStr, bwOutline.svgStr, 'outlineOnly=true and false produce distinct SVGs');

  const colorRes = traceImageData(makeColorFixture(), golden.color.params);
  assert.strictEqual(colorRes.svgStr, golden.color.svgStr, 'Color SVG matches origin/main golden');
  assert.deepStrictEqual(colorRes.palette, golden.color.palette, 'Color palette matches origin/main golden');

  // Verify direct ImageTracer + buildOptions + extractPaletteFromTracedata composition agrees with traceImageData
  const checked = ImageTracer.checkoptions(buildOptions(golden.color.params));
  const td = ImageTracer.imagedataToTracedata(makeColorFixture(), checked);
  assert.deepStrictEqual(extractPaletteFromTracedata(td), golden.color.palette, 'direct ImageTracer + extractPaletteFromTracedata agrees');

  // Verify colour-merge recolouring works directly on traced output in Node
  const merges = mergeGroups([], '#e03030', '#2040d0');
  const recolored = recolorSvg(colorRes.svgStr, merges);
  assert.deepStrictEqual(collectSvgColors(recolored), ['#2040d0', '#28a040', '#e8c820'], 'merged colour removed from traced SVG');

  console.log('PASS 1: full Node pipeline (B&W outline, B&W full, Color + palette + merge) matches origin/main golden');
}

function listFiles(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) listFiles(full, out);
    else if (ent.isFile()) out.push(full);
  }
  return out;
}

function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
}

// ── 2. Isolation: packages/core/trace imports nothing from apps/ or packages/ui and touches no document/window ─
{
  const traceFiles = listFiles(CORE_TRACE_DIR).filter((f) => f.endsWith('.js'));
  assert(traceFiles.length >= 4, 'expected packages/core/trace modules');

  for (const file of traceFiles) {
    const rel = path.relative(REPO_ROOT, file).split(path.sep).join('/');
    const raw = fs.readFileSync(file, 'utf8');
    const code = stripComments(raw);

    // No file in packages/core/trace may import from apps/ or packages/ui
    assert(!/\b(?:import|export)\b[^;]*['"](?:[^'"]*(?:apps\/|packages\/ui|#ui\/|#app\/))/.test(code),
      `${rel} must not import from apps/ or packages/ui`);

    // Authored modules (everything except the pristine third-party imagetracer_v1.2.6.js) must not touch document or window
    if (path.resolve(file) !== path.resolve(VENDOR_IMGT_PATH)) {
      assert(!/\bdocument\b/.test(code), `${rel} must not reference document`);
      assert(!/\bwindow\b/.test(code), `${rel} must not reference window`);
      assert(!/\bprocess\b/.test(code), `${rel} must not sniff Node process`);
    }
  }
  console.log(`PASS 2: packages/core/trace (${traceFiles.length} JS files) is pure, DOM-free, and imports nothing from apps/ or packages/ui`);
}

// ── 3. Zero CDN references to imagetracerjs and single-home check for moved functions ─────────────────────────
{
  const roots = [path.join(REPO_ROOT, 'apps'), path.join(REPO_ROOT, 'packages')];
  const allFiles = roots.flatMap((r) => listFiles(r));
  const cdnHits = [];
  const movedFns = [
    'function clampColors',
    'function buildOptions',
    'function tracedPathArea',
    'function rgbObjToHex',
    'function extractPaletteFromTracedata',
    'function applyThreshold',
    'function applyOutlineOnly',
  ];
  const fnHomes = new Map(movedFns.map((fn) => [fn, []]));

  for (const file of allFiles) {
    if (!/\.(?:js|mjs|cjs|html|css|json)$/.test(file)) continue;
    const rel = path.relative(REPO_ROOT, file).split(path.sep).join('/');
    const src = fs.readFileSync(file, 'utf8');
    if (src.includes('cdn.jsdelivr.net/npm/imagetracerjs')) cdnHits.push(rel);
    if (file.endsWith('.js')) {
      for (const fn of movedFns) {
        if (src.includes(fn)) fnHomes.get(fn).push(rel);
      }
    }
  }

  assert.deepStrictEqual(cdnHits, [], `no file under apps/ or packages/ may reference cdn.jsdelivr.net/npm/imagetracerjs (found: ${cdnHits.join(', ')})`);
  for (const [fn, homes] of fnHomes) {
    assert.strictEqual(homes.length, 1, `${fn} must exist in exactly 1 file (got: ${homes.join(', ')})`);
    assert(homes[0].startsWith('packages/core/trace/'), `${fn} must live under packages/core/trace/ (got: ${homes[0]})`);
  }
  console.log('PASS 3: zero CDN references to imagetracerjs; all 7 moved functions live solely under packages/core/trace/');
}
