// apps/trace/src/trace-sidecar.js — TASK 1201b: Trace's sidecar state + revision counter in ONE place
// (mirroring apps/shaper/src/shaper-doc.js). Every write to colorMerges, imageName, or params goes through
// here so document-buffer-core's hostRevision can never miss a sidecar change.
import { mergeManyInto, separateGroup, reconcileMerges, normalizeMerges } from '#core/trace/index.js';
import { DEFAULT_PARAMS } from './controls.js';

export function createTraceSidecar({ getParams = null } = {}) {
  let imageName = 'trace';
  let params = { ...DEFAULT_PARAMS };
  let colorMerges = [];
  let colorMergesKey = '[]';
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

  const mergeColors = (sourceTargets, destTarget) => setColorMerges(mergeManyInto(colorMerges, sourceTargets, destTarget));
  const separateColor = (targetHex) => setColorMerges(separateGroup(colorMerges, targetHex));
  const reconcile = (palette) => setColorMerges(reconcileMerges(palette, colorMerges));

  const getHostData = () => ({
    imageName,
    params: typeof getParams === 'function' ? getParams() : { ...params },
    colorMerges,
  });

  const revision = () => `${rev}|${imageName}`;

  return {
    get imageName() { return imageName; },
    set imageName(v) { setImageName(v); },
    get params() { return params; },
    set params(v) { params = v; rev++; },
    get colorMerges() { return colorMerges; },
    set colorMerges(v) { setColorMerges(v); },
    setColorMerges,
    setImageName,
    setParams,
    mergeColors,
    separateColor,
    reconcile,
    getHostData,
    revision,
  };
}
