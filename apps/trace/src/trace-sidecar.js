// apps/trace/src/trace-sidecar.js — TASK 1201b / 1206: Trace's sidecar state + revision counter in ONE place
// (mirroring apps/shaper/src/shaper-doc.js). Every write to colorMerges, imageName, params, or attachment names
// goes through here so document-buffer-core's hostRevision can never miss a sidecar change.
import { mergeManyInto, separateGroup, reconcileMerges, normalizeMerges } from '#core/trace/index.js';
import { DEFAULT_PARAMS } from './controls.js';

export const PHOTO_ATTACHMENT = 'photo';
export const MASK_ATTACHMENT = 'mask';

function normalizeAttachments(next) {
  if (!next || typeof next !== 'object' || !next.photo) return null;
  const photo = String(next.photo);
  return next.mask ? { photo, mask: String(next.mask) } : { photo };
}

export function createTraceSidecar({ getParams = null } = {}) {
  let imageName = 'trace';
  let params = { ...DEFAULT_PARAMS };
  let colorMerges = [];
  let colorMergesKey = '[]';
  let attachments = null;
  let attachmentsKey = 'null';
  let rev = 0;

  const setColorMerges = (next) => {
    const normalized = normalizeMerges(next);
    const nextKey = JSON.stringify(normalized);
    colorMerges = normalized;
    if (nextKey !== colorMergesKey) {
      colorMergesKey = nextKey;
      rev++;
    }
    return colorMerges;
  };

  const setImageName = (name) => {
    const next = name || 'trace';
    if (next !== imageName) {
      imageName = next;
      rev++;
    }
    return imageName;
  };

  const setParams = (next) => {
    params = { ...params, ...next };
    rev++;
    return params;
  };

  const setAttachments = (next) => {
    const normalized = normalizeAttachments(next);
    const nextKey = JSON.stringify(normalized);
    attachments = normalized;
    if (nextKey !== attachmentsKey) {
      attachmentsKey = nextKey;
      rev++;
    }
    return attachments;
  };

  const mergeColors = (sourceTargets, destTarget) => setColorMerges(mergeManyInto(colorMerges, sourceTargets, destTarget));
  const separateColor = (targetHex) => setColorMerges(separateGroup(colorMerges, targetHex));
  const reconcile = (palette) => setColorMerges(reconcileMerges(palette, colorMerges));

  const getHostData = () => {
    const out = {
      imageName,
      params: typeof getParams === 'function' ? getParams() : { ...params },
      colorMerges,
    };
    if (attachments) out.attachments = { ...attachments };
    return out;
  };

  const revision = () => `${rev}|${imageName}`;

  return {
    get imageName() { return imageName; },
    set imageName(v) { setImageName(v); },
    get params() { return params; },
    set params(v) { params = v; rev++; },
    get colorMerges() { return colorMerges; },
    set colorMerges(v) { setColorMerges(v); },
    get attachments() { return attachments; },
    set attachments(v) { setAttachments(v); },
    setColorMerges,
    setImageName,
    setParams,
    setAttachments,
    mergeColors,
    separateColor,
    reconcile,
    getHostData,
    revision,
  };
}
