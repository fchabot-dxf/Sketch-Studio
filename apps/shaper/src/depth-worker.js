// apps/shaper/src/depth-worker.js — Lazy browser Web Worker for Depth Anything V2 (WebGPU with automatic q8 WASM fallback).
// Loads @huggingface/transformers on demand only when the user imports a photo/image.

const TRANSFORMERS_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1';
const MODEL_ID = 'onnx-community/depth-anything-v2-small';

let pipePromise = null;
let loadedBackend = null;

async function pickBackend(transformers) {
  if (typeof navigator !== 'undefined' && navigator.gpu) {
    try {
      const adapter = await navigator.gpu.requestAdapter();
      if (adapter) {
        const hasF16 = adapter.features && adapter.features.has('shader-f16');
        return { device: 'webgpu', dtype: hasF16 ? 'fp16' : 'fp32' };
      }
    } catch (_) {}
  }
  return { device: 'wasm', dtype: 'q8' };
}

async function getPipeline(onProgress) {
  if (pipePromise) return pipePromise;
  pipePromise = (async () => {
    const mod = await import(TRANSFORMERS_URL);
    if (mod.env) {
      mod.env.allowLocalModels = false;
    }
    const opts = await pickBackend(mod);
    const runLoad = async (cfg) => mod.pipeline('depth-estimation', MODEL_ID, {
      device: cfg.device,
      dtype: cfg.dtype,
      progress_callback: (info) => {
        if (!info) return;
        if (info.status === 'progress' && Number.isFinite(info.progress)) {
          onProgress({ phase: 'download', progress: Math.round(info.progress), file: info.file || '', backend: cfg.device });
        } else if (info.status === 'initiate' || info.status === 'ready') {
          onProgress({ phase: info.status, backend: cfg.device });
        }
      },
    });
    try {
      loadedBackend = opts.device;
      return await runLoad(opts);
    } catch (err) {
      if (opts.device !== 'wasm') {
        loadedBackend = 'wasm';
        return await runLoad({ device: 'wasm', dtype: 'q8' });
      }
      throw err;
    }
  })();
  try {
    return await pipePromise;
  } catch (err) {
    pipePromise = null;
    throw err;
  }
}

self.addEventListener('message', async (ev) => {
  const { id, bitmap } = ev.data || {};
  if (!id || !bitmap) return;
  try {
    const estimator = await getPipeline((p) => self.postMessage({ id, type: 'progress', ...p }));
    self.postMessage({ id, type: 'progress', phase: 'infer', backend: loadedBackend });
    // Convert ImageBitmap -> RawImage via OffscreenCanvas
    const maxDim = 518;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(16, Math.round(bitmap.width * scale));
    const h = Math.max(16, Math.round(bitmap.height * scale));
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0, w, h);
    if (typeof bitmap.close === 'function') bitmap.close();
    const imgData = ctx.getImageData(0, 0, w, h);
    const mod = await import(TRANSFORMERS_URL);
    const rawImg = new mod.RawImage(new Uint8ClampedArray(imgData.data.buffer), w, h, 4);
    const out = await estimator(rawImg);
    const depth = out && out.predicted_depth ? out.predicted_depth : null;
    if (!depth || !depth.data || !depth.dims) throw new Error('Depth model returned no depth map');
    const dims = depth.dims;
    const H = dims[dims.length - 2], W = dims[dims.length - 1];
    const raw = new Float32Array(depth.data.length);
    let mn = Infinity, mx = -Infinity;
    for (let i = 0; i < depth.data.length; i++) {
      const v = depth.data[i];
      if (v < mn) mn = v;
      if (v > mx) mx = v;
    }
    const span = mx - mn > 1e-6 ? mx - mn : 1;
    for (let i = 0; i < depth.data.length; i++) raw[i] = (depth.data[i] - mn) / span;
    self.postMessage({ id, type: 'done', W, H, data: raw, backend: loadedBackend }, [raw.buffer]);
  } catch (err) {
    self.postMessage({ id, type: 'error', message: (err && err.message) || String(err) });
  }
});
