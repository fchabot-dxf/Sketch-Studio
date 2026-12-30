// tests/trace-outline-1193-node.test.js — TASK 1193 Part A:
// Verifies applyOutlineOnly() in apps/trace/src/tracer-worker.js:
//  1. 200x150 image with a ring and a hole produces byte-for-byte identical pixels to the original implementation.
//  2. 8160x6144 all-white image completes without throwing RangeError ("Invalid array length"), and prints elapsed time.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORKER_PATH = path.join(REPO_ROOT, 'apps', 'trace', 'src', 'tracer-worker.js');

const workerSrc = fs.readFileSync(WORKER_PATH, 'utf8');
const applyOutlineOnly = new Function('importScripts', 'self', `${workerSrc}\nreturn applyOutlineOnly;`)(() => {}, {});
assert.strictEqual(typeof applyOutlineOnly, 'function', 'loaded applyOutlineOnly from tracer-worker.js');

// Reference copy of the pre-1193 applyOutlineOnly (used ONLY here to prove pixel-for-pixel equivalence on small images).
function applyOutlineOnlyReference(imgData) {
  const w = imgData.width;
  const h = imgData.height;
  const data = imgData.data;
  const stack = [];

  for (let x = 0; x < w; x++) { stack.push(x, 0); stack.push(x, h - 1); }
  for (let y = 0; y < h; y++) { stack.push(0, y); stack.push(w - 1, y); }

  while (stack.length > 0) {
    const y = stack.pop();
    const x = stack.pop();
    if (x < 0 || x >= w || y < 0 || y >= h) continue;

    const idx = (y * w + x) * 4;
    if (data[idx] === 255) {
      data[idx] = 128;
      stack.push(x + 1, y);
      stack.push(x - 1, y);
      stack.push(x, y + 1);
      stack.push(x, y - 1);
    }
  }

  for (let i = 0; i < data.length; i += 4) {
    if (data[i] === 128) {
      data[i]   = 255;
      data[i+1] = 255;
      data[i+2] = 255;
    } else if (data[i] === 255) {
      data[i]   = 0;
      data[i+1] = 0;
      data[i+2] = 0;
    }
  }
}

function makeWhiteImage(w, h) {
  const data = new Uint8ClampedArray(w * h * 4);
  data.fill(255);
  return { width: w, height: h, data };
}

function makeRingAndHoleImage() {
  const w = 200;
  const h = 150;
  const img = makeWhiteImage(w, h);
  const { data } = img;
  const cx = 100;
  const cy = 75;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const r = Math.hypot(x - cx, y - cy);
      // Closed black ring (outer r=50, inner r=25) enclosing a white hole; plus a small black dot inside the hole,
      // and a separate black rectangle touching the right edge with an enclosed pocket.
      const inRing = r <= 50 && r >= 25;
      const inDot = r <= 6;
      const inEdgeBox = x >= 170 && y >= 10 && y <= 45 && !(x >= 176 && x <= 193 && y >= 16 && y <= 39);
      if (inRing || inDot || inEdgeBox) {
        const idx = (y * w + x) * 4;
        data[idx] = 0;
        data[idx + 1] = 0;
        data[idx + 2] = 0;
        data[idx + 3] = 255;
      }
    }
  }
  return img;
}

// 1. Pixel-for-pixel equivalence on 200x150 ring with hole
{
  const a = makeRingAndHoleImage();
  const b = { width: a.width, height: a.height, data: new Uint8ClampedArray(a.data) };

  applyOutlineOnly(a);
  applyOutlineOnlyReference(b);

  assert.strictEqual(Buffer.compare(Buffer.from(a.data), Buffer.from(b.data)), 0, '200x150 ring-with-hole output must match reference pixel for pixel');
  // Sanity-check that the hole center (100, 75) and ring interior (115, 75) were filled black while outside (5, 5) stayed white
  const px = (x, y) => a.data[(y * a.width + x) * 4];
  assert.strictEqual(px(5, 5), 255, 'outside background stays white');
  assert.strictEqual(px(115, 75), 0, 'interior hole of ring is filled black');
  assert.strictEqual(px(184, 28), 0, 'enclosed pocket of edge-touching box is filled black');
  console.log('PASS 200x150 ring-and-hole matches reference pixel-for-pixel');
}

// 2. 8160x6144 all white: no throw, prints elapsed time
{
  const w = 8160;
  const h = 6144;
  const img = makeWhiteImage(w, h);
  const t0 = performance.now();
  applyOutlineOnly(img);
  const elapsedMs = performance.now() - t0;

  // Verify corners and center stayed white (not left at sentinel 128 or flipped to 0)
  for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1], [w >> 1, h >> 1]]) {
    const idx = (y * w + x) * 4;
    assert.strictEqual(img.data[idx], 255, `pixel (${x},${y}) R stayed 255`);
    assert.strictEqual(img.data[idx + 1], 255, `pixel (${x},${y}) G stayed 255`);
    assert.strictEqual(img.data[idx + 2], 255, `pixel (${x},${y}) B stayed 255`);
    assert.strictEqual(img.data[idx + 3], 255, `pixel (${x},${y}) A stayed 255`);
  }
  console.log(`PASS 8160x6144 all-white completed in ${elapsedMs.toFixed(1)} ms (${(elapsedMs / 1000).toFixed(2)} s)`);
}
