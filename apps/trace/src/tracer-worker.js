// apps/trace/src/tracer-worker.js
// Runs the heavy image-processing and vectorization in the background

importScripts('https://cdn.jsdelivr.net/npm/imagetracerjs@1.2.6/imagetracer_v1.2.6.js');

function buildOptions(params) {
  const { threshold, blur, colorMode, simplify = 0, smooth = 0 } = params;
  const ltres = 1 + (smooth * smooth * 0.5);
  const qtres = 1 + (smooth * smooth * 0.5);
  const pathomit = 8 + (simplify * simplify * 50);

  if (colorMode === 'bw') {
    return {
      numberofcolors: 2,
      mincolorratio:  0,
      colorquantcycles: 1,
      blurradius:     blur,
      blurdelta:      20,
      ltres:          ltres,
      qtres:          qtres,
      pathomit:       pathomit,
      rightangleenhance: true,
      colorsampling: 0,
      palette: [
        { r: 0,   g: 0,   b: 0,   a: 255 },
        { r: 255, g: 255, b: 255, a: 0   },
      ],
    };
  }

  return {
    numberofcolors: 16,
    mincolorratio:  0.02,
    colorquantcycles: 3,
    blurradius:     blur,
    blurdelta:      20,
    ltres:          ltres,
    qtres:          qtres,
    pathomit:       pathomit,
    rightangleenhance: true,
    colorsampling: 2,
  };
}

function applyThreshold(imgData, threshold) {
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.299 * data[i] + 0.587 * data[i+1] + 0.114 * data[i+2];
    const v   = lum < threshold ? 0 : 255;
    data[i]   = v;
    data[i+1] = v;
    data[i+2] = v;
    data[i+3] = 255;
  }
}

function applyOutlineOnly(imgData) {
  const w = imgData.width;
  const h = imgData.height;
  if (w <= 0 || h <= 0) return;
  const data = imgData.data;
  const size = w * h;
  const lastRow = size - w;
  const stack = new Int32Array(size);
  let sp = 0;

  const pushIfWhite = (p) => {
    const idx = p * 4;
    if (data[idx] === 255) {
      data[idx] = 128;
      stack[sp++] = p;
    }
  };

  for (let x = 0; x < w; x++) {
    pushIfWhite(x);
    pushIfWhite(lastRow + x);
  }
  for (let y = 1; y < h - 1; y++) {
    pushIfWhite(y * w);
    pushIfWhite(y * w + w - 1);
  }

  while (sp > 0) {
    const p = stack[--sp];
    const x = p % w;
    if (x + 1 < w) {
      const np = p + 1;
      if (data[np * 4] === 255) { data[np * 4] = 128; stack[sp++] = np; }
    }
    if (x > 0) {
      const np = p - 1;
      if (data[np * 4] === 255) { data[np * 4] = 128; stack[sp++] = np; }
    }
    if (p < lastRow) {
      const np = p + w;
      if (data[np * 4] === 255) { data[np * 4] = 128; stack[sp++] = np; }
    }
    if (p >= w) {
      const np = p - w;
      if (data[np * 4] === 255) { data[np * 4] = 128; stack[sp++] = np; }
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

self.onmessage = function(e) {
  const { jobId, imageData, params } = e.data;
  
  try {
    if (params.colorMode === 'bw') {
      applyThreshold(imageData, params.threshold);
      if (params.outlineOnly) {
        applyOutlineOnly(imageData);
      }
    }
    const options = buildOptions(params);
    let svgStr = self.ImageTracer.imagedataToSVG(imageData, options);
    
    // ImageTracer often omits the viewBox attribute, which prevents CSS scaling.
    // We inject it based on the width/height attributes it outputs.
    if (!svgStr.includes('viewBox')) {
      svgStr = svgStr.replace(/<svg[^>]*width="([\d.]+)"[^>]*height="([\d.]+)"/, (match, w, h) => {
        return match + ` viewBox="0 0 ${w} ${h}"`;
      });
    }

    self.postMessage({ jobId, svgStr });
  } catch (err) {
    self.postMessage({ jobId, error: err.message });
  }
};
