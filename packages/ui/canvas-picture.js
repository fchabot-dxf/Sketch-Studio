// packages/ui/canvas-picture.js — TASK 1167: ONE function that turns a canvas SVG into a PNG picture of exactly what it shows, and the ONE place that
// hands that picture to the user (the share sheet where the platform shares files, a download otherwise). A host calls it; no host is changed by it.
//
//   renderCanvasPng(svg, { box })  -> Promise<Blob>   the PNG
//     box = null:  the canvas AS SEEN: the svg's CSS size x the device pixel ratio, its own viewBox (zoom and pan as they are).
//     box = {x,y,w,h}: CROPPED to that box (world / viewBox units) plus an even margin of CROP_MARGIN_PX; rendered at the CURRENT zoom (css px per unit
//                  from the svg's own screen matrix) x dpr, from a CLONE whose viewBox is the box: the user's view is never touched, and content outside
//                  the visible part is rendered (the renderer draws every shape, it does not cull).
//   Either size is scaled down (aspect kept) when its long side would pass MAX_PICTURE_PX.
//   Look = the screen's: the svg is styled by page CSS (classes, var(--sk-…) colours) and a standalone image has no page, so every element of the
//   CLONE gets the browser's COMPUTED value of each paint property (PAINT_PROPS) written inline (var() resolved, classes resolved), then the clone is
//   drawn on a canvas filled with the svg's computed background (the first non-transparent one up its parents).
//   contentBox(svg, { root, skip })  -> {x,y,w,h} | null   the box of everything DRAWN inside `root` (painted lines / paths / circles / texts, dimension leaders included), in viewBox units.
//   pictureFileName(name, stageLabel, cropped)  "<name> - Design.png" / "<name> - Design (cropped).png".
//   deliverPicture(blob, fileName, { navigator, document, URL }) -> 'shared' | 'downloaded' | 'cancelled'
//     iOS / iPadOS (savesThroughShareSheet, checked once) = the system share sheet; every other platform = a plain download, no dialog.
//     A closed share sheet (AbortError) is 'cancelled'; any other share error is thrown.

export const MAX_PICTURE_PX = 4096;   // the long side of a picture, in device pixels; beyond it the picture is scaled down (aspect kept)
export const CROP_MARGIN_PX = 16;     // the even margin around the cropped content, in css px at the current zoom

// What a standalone image needs written inline: everything that paints or lays out text. Computed values, so var() and class rules are already resolved.
export const PAINT_PROPS = Object.freeze([
  'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap',
  'stroke-linejoin', 'stroke-miterlimit', 'opacity', 'display', 'visibility', 'paint-order', 'vector-effect', 'color',
  'font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing', 'text-anchor', 'dominant-baseline', 'text-decoration', 'mix-blend-mode',
]);

const TRANSPARENT = /^(transparent|rgba\(\s*\d+,\s*\d+,\s*\d+,\s*0\s*\))$/;

/** The file name of a picture: "<design name> - <stage>.png", "<design name> - <stage> (cropped).png" (characters a file name cannot hold become a space). */
export function pictureFileName(name, stageLabel, cropped = false) {
  const base = String(name || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Sketch';
  return `${base} - ${stageLabel}${cropped ? ' (cropped)' : ''}.png`;
}

/** The pixel size of a picture: css size x dpr, scaled down (aspect kept) when the long side passes `maxPx`. */
export function pictureSize(cssW, cssH, dpr, maxPx = MAX_PICTURE_PX) {
  let w = cssW * dpr, h = cssH * dpr;
  const k = Math.min(1, maxPx / Math.max(w, h));
  w *= k; h *= k;
  return { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) };
}

const GRAPHICS = 'line, path, circle, ellipse, rect, polyline, polygon, text, image';
const clear = (c) => !c || c === 'none' || /^(transparent|rgba\(\s*[\d.]+,\s*[\d.]+,\s*[\d.]+,\s*0\s*\))$/.test(c.trim());
// drawn = shows something on the screen: it is shown, and its fill or its stroke paints (a transparent hit target does not)
function paints(el) {
  const cs = getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
  const filled = !clear(cs.fill) && parseFloat(cs.fillOpacity) > 0;
  const stroked = !clear(cs.stroke) && parseFloat(cs.strokeWidth) > 0 && parseFloat(cs.strokeOpacity) > 0;
  return filled || stroked;
}

/** The box of everything DRAWN inside `root` (a selector, in `svg`): the union of the rendered boxes of its painted graphics (lines, paths, circles, texts, ...,
 *  dimension leaders and arrows included), minus anything inside `skip` (a selector: marks that are not the design, such as the origin datum), in the svg's
 *  viewBox units; null when nothing is drawn. Elements outside the visible part count (the renderer draws every shape). */
export function contentBox(svg, { root, skip = null }) {
  const ctm = svg.getScreenCTM();
  if (!ctm) return null;
  const inv = ctm.inverse();
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const el of svg.querySelectorAll(`${root} ${GRAPHICS.split(', ').join(`, ${root} `)}`)) {
    if (skip && el.closest(skip)) continue;
    if (!paints(el)) continue;
    const r = el.getBoundingClientRect();
    if (!(r.width > 0 || r.height > 0)) continue;
    for (const [px, py] of [[r.left, r.top], [r.right, r.bottom]]) {
      const p = new DOMPoint(px, py).matrixTransform(inv);
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
  }
  return Number.isFinite(minX) ? { x: minX, y: minY, w: maxX - minX, h: maxY - minY } : null;
}

function backgroundOf(el) {
  for (let e = el; e; e = e.parentElement) {
    const c = getComputedStyle(e).backgroundColor;
    if (c && !TRANSPARENT.test(c.replace(/\s+/g, ' '))) return c;
  }
  return '#ffffff';
}

function inlineComputedStyles(src, dst) {
  const from = [src, ...src.querySelectorAll('*')], to = [dst, ...dst.querySelectorAll('*')];
  for (let i = 0; i < from.length; i++) {
    const cs = getComputedStyle(from[i]);
    for (const p of PAINT_PROPS) to[i].style.setProperty(p, cs.getPropertyValue(p));
  }
}

/** The PNG of `svg` (see the file header). `box` null = as seen; {x,y,w,h} = cropped to it. */
export async function renderCanvasPng(svg, { box = null, dpr = window.devicePixelRatio || 1, maxPx = MAX_PICTURE_PX } = {}) {
  const rect = svg.getBoundingClientRect();
  const clone = svg.cloneNode(true);
  inlineComputedStyles(svg, clone);
  let cssW = rect.width, cssH = rect.height;
  if (box) {
    const scale = svg.getScreenCTM().a;                       // css px per unit at the current zoom
    const m = CROP_MARGIN_PX / scale;
    clone.setAttribute('viewBox', `${box.x - m} ${box.y - m} ${box.w + 2 * m} ${box.h + 2 * m}`);
    clone.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    cssW = (box.w + 2 * m) * scale; cssH = (box.h + 2 * m) * scale;
  }
  const { width, height } = pictureSize(cssW, cssH, dpr, maxPx);
  clone.setAttribute('width', String(width)); clone.setAttribute('height', String(height));
  clone.removeAttribute('class'); clone.removeAttribute('id'); clone.style.setProperty('background', 'none');
  const xml = new XMLSerializer().serializeToString(clone);
  const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('the canvas could not be drawn as a picture')); img.src = url; });
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = backgroundOf(svg);
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
    if (!blob) throw new Error('this browser could not encode the picture');
    return blob;
  } finally { URL.revokeObjectURL(url); }
}

/** THE platform check, declared once: iOS / iPadOS (Safari and the installed web app), where a download always asks and lands in Files, so the SHARE SHEET
 *  ("Save Image" -> Photos) is the way to save. It takes BOTH: the platform is iOS (the user agent names iPhone / iPad / iPod; an iPad that presents itself as a
 *  Mac is a Mac with a touch screen) AND the browser can share this file (navigator.canShare({ files })). canShare alone is NOT the rule: Android Chrome and
 *  desktop Chrome / Edge share files too, but there a plain download needs no dialog. */
export function savesThroughShareSheet(nav, file) {
  if (!nav || typeof nav.canShare !== 'function' || typeof nav.share !== 'function') return false;
  const ua = String(nav.userAgent || '');
  const ios = /(iPhone|iPad|iPod)/.test(ua) || (/Macintosh/.test(ua) && nav.maxTouchPoints > 1);
  return ios && nav.canShare({ files: [file] });
}

/** Hand a picture to the user: the share sheet on iOS (see savesThroughShareSheet), a plain download (no dialog) anywhere else. -> 'shared' | 'downloaded' | 'cancelled'. */
export async function deliverPicture(blob, fileName, { navigator: nav = globalThis.navigator, document: doc = globalThis.document, URL: urls = globalThis.URL } = {}) {
  const file = new File([blob], fileName, { type: 'image/png' });
  if (savesThroughShareSheet(nav, file)) {
    try { await nav.share({ files: [file], title: fileName }); return 'shared'; }
    catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; throw e; }
  }
  const url = urls.createObjectURL(blob);
  const a = doc.createElement('a');
  a.href = url; a.download = fileName;
  doc.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => urls.revokeObjectURL(url), 1000);
  return 'downloaded';
}
