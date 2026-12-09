// apps/shaper/src/split-files.js — TASK 888 (owner turns 3627-3628: "in roughing and contour maybe we may want to separate an op into many files", by depth AND by
// number of levels: "Both"): a Roughing's / Contour's "Split into files", declared ONCE here: the setting (its modes and defaults, read by the cut card, the Operations
// list's settings key and the export), the CHUNKS an operation's levels make, and which elements each exported file keeps.
// WORKER-SAFE (op-derive.js runs the export in the paths worker): plain data and functions, no DOM, no settings, no store.
//
// THE RULES (stated once; the node test tests/split-files-888-node.test.js checks each):
//  * a LEVEL = one depth an element of the operation is cut at: the depth the file writes for it (its cut's `rec.cutDepth`: #core stepped-cut writes every level's cut at
//    its own depth). Several elements at one depth (islands, the outlines of one level) are ONE level. Levels are counted top down (shallow to deep).
//  * By depth, every N (base mm): band k (k = 1, 2, ...) holds the levels deeper than (k - 1) * N and down to k * N INCLUSIVE: a level exactly on a boundary is in the
//    shallower band (the file that ends there). Band 1 also holds a level at the surface or above it and an element with no depth. A band with no level makes no file.
//  * By levels, N per file: the first N levels, the next N, ...; the last file holds what is left (fewer when the count does not divide).
//  * THE FILES of an export whose ticked operations hold a split one: for each split operation, in the Operations list's order, one file per chunk, top down (TASK 1077:
//    a Roughing whose Order is Deepest first: bottom up, its deepest chunk's file first, so the whole job goes deepest first; each chunk keeps its own numbers). Every file
//    holds the Stock (the board: a guide, never cut; it is what every file is placed by). The ticked operations that are NOT split are in the FIRST file only (so
//    nothing is cut twice). A split operation's elements are in its own files only. Every file is written on the whole plan's page (#core exportShaperSVG options.keep).
//  * No split operation ticked: no chunks (the one file of today, byte for byte).
//  * TASK 1122: a Roughing's SUPPORT PASSES (its Shaper-cut supports, cut by its last passes: #core stepped-cut, each such cut's `terrace.support`) always stay after every
//    other pass of it: with Split into files they are in the operation's LAST file (deepest first: the last file written, as its passes come last), not in the band of
//    their depth (they are not counted in the bands / levels: the bands are made of its other passes). With "Shaper-cut supports in their own file" (record field
//    `supportFile`, the plan's `supports`) they are written as ONE file of their own, right after the operation's other file(s) (an operation not split otherwise: its
//    other passes one file, "levels 1-N", then the supports' file); no support pass (all by hand): no such file.

/** The setting: record field `splitFiles` ('depth' | 'levels'; none / anything else = Off), `splitDepth` (base mm > 0) and `splitLevels` (an integer >= 1); each mode
 *  keeps its own number, so switching back and forth keeps both. The defaults are what an unset number means (the card shows them). */
export const SPLIT_FILES = Object.freeze({
  modes: Object.freeze([Object.freeze({ id: 'off', label: 'Off' }), Object.freeze({ id: 'depth', label: 'By depth' }), Object.freeze({ id: 'levels', label: 'By levels' })]),
  defaultDepth: Object.freeze({ mm: 10, in: 12.7 }), // base mm, by the document unit (10 mm, 1/2 in)
  defaultLevels: 20,
});
/** The default depth band (base mm) in the document unit `unit` ('in' = 1/2 in; any metric unit = 10 mm). */
export const splitDepthDefault = (unit) => (unit === 'in' ? SPLIT_FILES.defaultDepth.in : SPLIT_FILES.defaultDepth.mm);
/** The mode of a record: 'off' | 'depth' | 'levels'. */
export const splitModeOf = (rec) => (rec && (rec.splitFiles === 'depth' || rec.splitFiles === 'levels') ? rec.splitFiles : 'off');
/** A record's split: null (Off) | { mode: 'depth', every: base mm } | { mode: 'levels', every: a count }. `unit` = the document unit (an unset depth's default). */
export function splitOf(rec, unit = 'mm') {
  const mode = splitModeOf(rec);
  if (mode === 'depth') return { mode, every: Number(rec.splitDepth) > 0 ? Number(rec.splitDepth) : splitDepthDefault(unit) };
  if (mode === 'levels') return { mode, every: Number(rec.splitLevels) >= 1 ? Math.floor(Number(rec.splitLevels)) : SPLIT_FILES.defaultLevels };
  return null;
}

const EPS = 1e-6;
/** The depth an element is cut at (its cut's record), or NaN (no depth: 'unset'). */
export const elementDepth = (cut) => Number(cut && cut.rec ? cut.rec.cutDepth : NaN);
/** The distinct finite depths of `depths` (base mm), shallow to deep (two within EPS are one level). */
export function levelsOf(depths) {
  const out = [];
  for (const d of [...depths].filter(Number.isFinite).sort((a, b) => a - b)) if (!out.length || d - out[out.length - 1] > EPS) out.push(d);
  return out;
}

/**
 * chunksOf(depths, split) — the chunks of an operation whose elements are cut at `depths` (base mm, one per element, in any order; NaN = no depth): [{ index (1-based),
 * count, lo, hi, first, last, from, to }] top down. lo / hi = the chunk's depths: an element belongs to it when its depth is > lo (lo null: no upper limit) and <= hi
 * (hi null: no lower limit; the last chunk). first / last = its levels' numbers (1-based, inclusive); from / to = By depth: its band (base mm), By levels: null.
 * `split` null: [].
 */
export function chunksOf(depths, split) {
  if (!split) return [];
  const levels = levelsOf(depths);
  const out = [];
  if (split.mode === 'depth') {
    const N = split.every;
    const bandOf = (d) => Math.max(1, Math.ceil(d / N - EPS)); // (k - 1) N < d <= k N; at or above the surface: band 1
    const bands = [...new Set(levels.map(bandOf))].sort((a, b) => a - b);
    if (!bands.length) bands.push(1); // no finite depth: one file
    bands.forEach((k, i) => {
      const mine = levels.filter((d) => bandOf(d) === k);
      const first = levels.indexOf(mine[0]) + 1;
      out.push({ index: i + 1, lo: i === 0 ? null : (k - 1) * N, hi: i === bands.length - 1 ? null : k * N, first: first || 1, last: first ? first + mine.length - 1 : 1, from: (k - 1) * N, to: k * N });
    });
  } else {
    const N = split.every, L = Math.max(1, levels.length);
    for (let j = 0; j * N < L; j++) {
      const a = j * N, b = Math.min(L, (j + 1) * N); // levels a + 1 .. b
      out.push({ index: j + 1, lo: j === 0 ? null : levels[a - 1], hi: b >= L ? null : levels[b - 1], first: a + 1, last: b, from: null, to: null });
    }
  }
  return out.map((c) => ({ ...c, count: out.length }));
}
/** TASK 1122: whether an element is a Roughing's SUPPORT PASS (#core stepped-cut: its cut's terrace says so). */
export const isSupportPass = (cut) => Boolean(cut && cut.terrace && cut.terrace.support);
/** Whether an element cut at `depth` belongs to `chunk` (no depth: the first chunk). */
export function inChunk(depth, chunk) {
  if (!Number.isFinite(depth)) return chunk.index === 1;
  return (chunk.lo == null || depth > chunk.lo + EPS) && (chunk.hi == null || depth <= chunk.hi + EPS);
}
/** TASK 1164: canonical key for a chunk of a split operation (worker-safe). */
export function chunkKey(chunk) {
  if (!chunk) return '';
  if (chunk.mode === 'supports') return 'supports';
  if (chunk.mode === 'depth') return `depth:${+Number(chunk.from).toFixed(6)}-${+Number(chunk.to).toFixed(6)}`;
  return `${chunk.mode}:${chunk.first}-${chunk.last}`;
}
/** TASK 1164: which chunk key `cut` belongs to given ordered `chunks` (and optional `supports` chunk). */
export function chunkKeyOfCut(cut, chunks, { supportsOwn = false } = {}) {
  if (isSupportPass(cut)) {
    if (supportsOwn) return 'supports';
    return chunks.length ? chunkKey(chunks[chunks.length - 1]) : '';
  }
  const d = elementDepth(cut);
  const hit = chunks.find((c) => inChunk(d, c));
  return hit ? chunkKey(hit) : '';
}
/** TASK 1164: per-cut keep mask for unticked `offChunks` and/or a tapped `onlyChunk` ({ opId, key }), else null (all kept). */
export function chunkMask(op, cuts, { onlyChunk = null, unit = 'mm', supportsOwn = false } = {}) {
  const off = new Set(Array.isArray(op && op.offChunks) ? op.offChunks : []);
  if (!off.size && !onlyChunk) return null;
  if (onlyChunk && String(onlyChunk.opId) !== String(op && op.id)) return cuts.map(() => false);
  const split = splitOf(op && op.settings, unit);
  const nonSupDepths = cuts.filter((c) => !isSupportPass(c)).map(elementDepth);
  const supDepths = cuts.filter((c) => isSupportPass(c)).map(elementDepth);
  const own = Boolean(supportsOwn && supDepths.length > 0);
  if (!split && !own) return onlyChunk ? cuts.map(() => false) : null;
  const by = split || { mode: 'levels', every: Math.max(1, levelsOf(nonSupDepths).length) };
  const chunks = chunksOf(nonSupDepths, by).map((c) => ({ mode: by.mode, every: by.every, ...c }));
  const wantKey = onlyChunk ? onlyChunk.key : null;
  const mask = cuts.map((c) => {
    const ck = chunkKeyOfCut(c, chunks, { supportsOwn: own });
    if (off.has(ck)) return false;
    if (wantKey && ck !== wantKey) return false;
    return true;
  });
  return mask.every(Boolean) ? null : mask;
}

/**
 * fileSpecs(plan, depthsOf) — THE FILES of an export (the rules above). `plan` = { ops: [{ id, split, deepestFirst }] (the TICKED operations other than the Stock, in the
 * Operations list's order; `split` = splitOf; TASK 1077: `deepestFirst` = its chunks' files deepest first), stock: [the Stock operations' ids] }; `depthsOf(opId)` = the depths of that operation's elements in the file. Returns null when no
 * operation is split, else [{ whole: [op ids written whole], chunk: { opId, mode, every, ...chunksOf's chunk } }] in file order.
 */
export function fileSpecs(plan, depthsOf, supportDepthsOf = () => []) {
  const own = (o) => Boolean(o.supports) && supportDepthsOf(o.id).length > 0; // TASK 1122: its support passes in their own file
  const split = plan.ops.filter((o) => o.split || own(o));
  if (!split.length) return null;
  const rest = plan.ops.filter((o) => !split.includes(o)).map((o) => o.id);
  const files = [];
  for (const o of split) {
    const off = new Set(Array.isArray(o.offChunks) ? o.offChunks : []);
    const by = o.split || { mode: 'levels', every: Math.max(1, levelsOf(depthsOf(o.id)).length) }; // TASK 1122: an operation split only for its supports: its other passes one file
    const chunks = chunksOf(depthsOf(o.id), by);
    const ordered = o.deepestFirst ? chunks.reverse() : chunks;
    const sup = supportDepthsOf(o.id);
    ordered.forEach((c, i) => {
      const withSupports = !own(o) && sup.length > 0 && i === ordered.length - 1; // TASK 1122: the support passes in the operation's last file
      const chunk = { opId: o.id, mode: by.mode, every: by.every, ...c, ...(withSupports ? { withSupports: true } : {}) };
      if (off.has(chunkKey(chunk))) return; // TASK 1164: unticked depth group is not exported
      files.push({ whole: [...plan.stock, ...(files.length ? [] : rest)], chunk });
    });
    if (own(o)) {
      const chunk = { opId: o.id, mode: 'supports', every: null, index: chunks.length + 1, count: chunks.length + 1, lo: null, hi: null, first: 1, last: Math.max(1, levelsOf(sup).length), from: null, to: null, supports: true };
      if (!off.has(chunkKey(chunk))) files.push({ whole: [...plan.stock, ...(files.length ? [] : rest)], chunk });
    }
  }
  return files.length ? files : null;
}
/** The exporter's `keep` of a file spec (#core exportShaperSVG options.keep): an element of an operation written whole, or of the chunk's operation in the chunk. */
export function keepOf(spec) {
  const whole = new Set(spec.whole.map(String)), chunkOp = String(spec.chunk.opId);
  return (meta) => {
    const id = meta && meta.entry ? String(meta.entry.opId) : null;
    if (id == null) return true;
    if (whole.has(id)) return true;
    if (id !== chunkOp) return false;
    if (isSupportPass(meta.cut)) return Boolean(spec.chunk.supports || spec.chunk.withSupports); // TASK 1122: its own file, else the operation's last file
    return !spec.chunk.supports && inChunk(elementDepth(meta.cut), spec.chunk);
  };
}
