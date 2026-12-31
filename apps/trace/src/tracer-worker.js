// apps/trace/src/tracer-worker.js
// Module worker shell: runs shared #core/trace vectorization in the background.
// Relative path (not #core/): module workers have no import map; resolves identically in repo (/apps/trace/src/) and deployed root (/src/).
import { traceImageData } from '../../../packages/core/trace/index.js';

self.onmessage = function(e) {
  const { jobId, imageData, params } = e.data;

  try {
    const { svgStr, palette } = traceImageData(imageData, params);
    self.postMessage({ jobId, svgStr, palette });
  } catch (err) {
    self.postMessage({ jobId, error: err.message });
  }
};
