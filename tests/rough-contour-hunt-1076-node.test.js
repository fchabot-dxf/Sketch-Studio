// tests/rough-contour-hunt-1076-node.test.js — TASK 1076: a BUG HUNT on Shaper's ROUGHING and CONTOUR (owner 2026-11-30: "make more tests with roughing and
// contour, find bugs"). Synthetic parts (tests/helpers/rough-contour-hunt.js PARTS, the wave relief, the relief terrain, the Fusion slope fixtures, a drawn
// circle; never an owner's file) go through the Shaper node page (tests/helpers/node-app.js): Open STL, the part's Roughing record, its Contour, the export,
// the simulation's timeline and 3D schedule (apps/shaper/src/cut-timeline.js), the Review's carve (#core/relief-model buildRelief). Each check is one
// part x setting x invariant of the task:
//   a  no path cuts past the design surface: THE FILE's carve (rough-contour-hunt.js fileCarveLevels: every derived cut as an end mill, exact offsets) against
//      the MESH itself (designRaster), a cut boundary within FILE_XY_TOL_MM of the true wall forgiven (the slicer's documented 0.05 mm simplify + the 0.1 mm
//      grid's half cell + Smoothing's 0.05 mm)
//   b  every spot a pocket at a roughing depth can reach IS cleared (idealRoughing from the mesh, an independent model of the pocket rule)
//   bit every written element leaves the bit's centre some room (an element the bit cannot enter is a path the Origin cannot cut)
//   c  the depths: every level a step multiple or the part's depth, the deepest = the part's depth; the slicer has a section at every step depth
//   e  Terraces and Nested clear the same wood (within the boundary noise); Smoothing; Split into files keeps every element once; inches
//   f  cutting order: never a deeper pass before a shallower one over the same spot, in one operation
//   g  the simulation: "level k of N" labels number the file's levels 1..N; the wood at the end of the timeline = the finished part; stepping back gives the
//      same wood; the ball-nose Contour's finish within the end mill's (the scallop)
// Every check that FAILS today is a named entry of KNOWN (BUG id in docs/BUG-ARCHIVE.md): it runs, it is EXPECTED to fail, and the test fails loudly when it
// passes (delete the entry with the fix). Tests and evidence only: no app code is changed by task 1076.
import assert from 'node:assert';
import fs from 'node:fs';
import { open } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import * as M from './helpers/stl-mesh.js';
import { V2_PLAN, addContourV2 } from './helpers/plan-v2.js';
import { PARTS, designRaster, carveRaster, gouge, idealRoughing, missedArea, leftover, fileCarveLevels } from './helpers/rough-contour-hunt.js';
import { waveRelief } from './fixtures/wave-relief.js';
import { reliefTerrain } from './fixtures/relief-terrain-889.js';
import { deriveCuts, LEVELS } from '#core/stepped-cut.js';
import { findLoops } from '#core/loop-finder.js';
import { buildRelief, createReliefCache } from '#core/relief-model.js';
import { intersectRegions, regionsArea } from '#core/plot/clip.js';
import { planReliefItems, contourKeyOf, resolveEntry, planEntries, keyOf, fileShape, getPlanRecord, deriveKeyFootprints, loopsWithPolygons, planOwnedLoops } from '../apps/shaper/src/cut-plan.js';
import { effectiveCutRecord } from '../apps/shaper/src/shaper.js';
import { resolveStock } from '../apps/shaper/src/stock.js';
import { exportFileOf, shaperSvgOf, bitCentrePaths, simElements } from '../apps/shaper/src/export-payload.js';
import { parseShaperSvg, previewItems } from '../apps/shaper/src/export-preview.js';
import { buildTimeline, reliefSchedule } from '../apps/shaper/src/cut-timeline.js';
import { importFusionSelection } from '../apps/shaper/src/fusion-import.js';

SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
const t0 = Date.now();
const BIT = 6.35, STEP = 1, ALLOWANCE = 0.5;          // the Roughing of every part: 1/4 in end mill, 1 mm step, 0.5 mm allowance
const FILE_XY_TOL_MM = 0.16, IDEAL_XY_TOL_MM = 0.25;  // see the header (a); the ideal pocket keeps this much more off the part (+ Roughing's 0.1 mm Smoothing)
const EDGE_MM = 0.3;                                   // (a) the part's own side walls (where the mesh stops) within this are not judged (task 1076 uncertain: the wave)
const SAME_WOOD_SHARE = 0.01;                          // (e) Terraces may leave wood Nested cuts on at most this share of the part's footprint (boundary noise)

// name -> the BUG of docs/BUG-ARCHIVE.md the check shows (expected to FAIL today)
const KNOWN = {
  'closeBlocks contour: a no cut past the surface (file)': 'BUG-690 (an Outside pass round one island cuts into a neighbouring island nearer than the bit)',
  'terrain contour: a no cut past the surface (file)': 'BUG-690',
  'wave contour: a no cut past the surface (file)': 'BUG-690 (the small level-9 island at the corner: its Outside pass reaches 3.1 mm into the main material)',
  'holeThrough roughing terraces: bit room (every element)': 'BUG-691 (a terrace spill takes a piece of another area: a crescent in the through hole)',
  'wave roughing terraces: bit room (every element)': 'BUG-691',
  'terrain roughing terraces: bit room (every element)': 'BUG-691',
  'terrain roughing nested: bit room (every element)': 'BUG-694 (elements the bit cannot enter are written)',
  'terrain contour: bit room (every element)': 'BUG-694',
  'wave slicer: c a section at every step depth': 'BUG-692 (a flat face just above a step depth replaces its section)',
  'wave roughing terraces: b no missed band': 'BUG-692',
  'wave roughing nested: b no missed band': 'BUG-692',
  'dome roughing terraces: g labels number the file\'s levels': 'BUG-693 (level k of N counts levels the file does not have)',
  'dome heights 3..10: g labels number the file\'s levels': 'BUG-693',
  'x2 slope contour (Sloped only): g labels number the file\'s levels': 'BUG-693',
  'dome contour ballnose: g finish within the end mill\'s scallop': 'BUG-695 (a ball nose Contour is placed as an end mill: it never touches a sloped wall)',
  'cone contour ballnose: g finish within the end mill\'s scallop': 'BUG-695',
  'twoIslands contour: f never deeper before shallower over a spot': 'BUG-696 (depth-first per area: one island\'s deep pass before the other\'s shallow pass over the same spot)',
};

const seen = new Set(), table = [];
let failures = 0, checks = 0;
const fail = (msg) => { failures++; console.log('FAIL  ' + msg); };
function check(name, ok, detail = '') {
  if (seen.has(name)) throw new Error('two checks named ' + name);
  seen.add(name); checks++;
  table.push(`${ok ? 'pass' : 'FAIL'}  ${name}  ${detail}`);
  if (name in KNOWN) {
    if (ok) fail(`KNOWN entry now PASSES, delete it from KNOWN (${name}: ${KNOWN[name]})`);
    else console.log(`known ${name}  [${KNOWN[name]}]  ${detail}`);
  } else if (!ok) fail(`${name}  ${detail}`);
  else console.log(`ok    ${name}  ${detail}`);
}

const app = await open({ host: 'shaper' });
const st = app.state;
const TICKED = { ticked: true };
const cutsOf = (k) => { const e = resolveEntry(k, V2_PLAN.get(k)); return deriveCuts(e.target, effectiveCutRecord(e.rec), st); };
const levelOf = (c) => Number(c.terrace ? c.terrace.depth : c.rec.cutDepth);
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
const isStepMultiple = (d, step, D) => near(d, D) || near(d / step, Math.round(d / step), 1e-6);
const roomless = (cuts) => cuts.filter((c) => !c.centers.length);
const bbox = (regs) => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const g of regs) for (const q of g.outer) { b[0] = Math.min(b[0], q[0]); b[1] = Math.min(b[1], q[1]); b[2] = Math.max(b[2], q[0]); b[3] = Math.max(b[3], q[1]); } return b; };
// (f) a cut deeper than a LATER cut of the same operation, over the same spot (more than 0.5 mm² shared): [first, later, mm²]
function orderViolations(cuts) {
  const L = cuts.map((c) => { const l = fileCarveLevels([c])[0]; return l ? { depth: l.depth, regions: l.regions, box: bbox(l.regions) } : null; });
  const out = [];
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
    const a = L[i], b = L[j];
    if (!a || !b || !(a.depth > b.depth + 1e-6) || a.box[0] > b.box[2] || b.box[0] > a.box[2] || a.box[1] > b.box[3] || b.box[1] > a.box[3]) continue;
    const ov = regionsArea(intersectRegions(a.regions, b.regions));
    if (ov > 0.5) out.push([i, j, ov]);
  }
  return out;
}
// the preview copy's elements (data-op, data-step) and the timeline the simulation plays (cut-timeline.js, as export-sim.js builds it)
function timelineOf() {
  const p = exportFileOf(st, { preview: true });
  const items = previewItems(parseShaperSvg(p.svg, app.document));
  const bitPaths = bitCentrePaths(st, p.written), elements = simElements(st, p.written, bitPaths);
  return { items, tl: buildTimeline({ items, ops: p.ops, bitPaths, elements }) };
}
// (g) per operation with levels: the labels' k must be exactly 1..N with N = the levels written
function labelsMatch(items) {
  const by = new Map();
  for (const it of items) if (it.step) { if (!by.has(it.op)) by.set(it.op, { n: new Set(), k: new Set() }); by.get(it.op).n.add(it.step.n); by.get(it.op).k.add(it.step.k); }
  const bad = [...by.values()].filter(({ n, k }) => n.size !== 1 || [...n][0] !== k.size || ![...k].every((x) => x >= 1 && x <= k.size));
  return { ok: bad.length === 0, detail: [...by.values()].map(({ n, k }) => `${k.size} levels written, labelled of ${[...n].join('/')}`).join('; ') };
}
const footprintArea = (grid) => { let n = 0; for (let k = 0; k < grid.s.length; k++) if (Number.isFinite(grid.s[k])) n++; return n * grid.cell * grid.cell; };

const STL_PARTS = {
  dome: PARTS.dome, cone: PARTS.cone, bowl: PARTS.bowl, steepWall: PARTS.steepWall, thinRib: PARTS.thinRib, twoIslands: PARTS.twoIslands,
  closeBlocks: PARTS.closeBlocks, holeThrough: PARTS.holeThrough, draftedPocket: PARTS.draftedPocket,
  wave: () => waveRelief({ n: 60 }), terrain: () => new Float32Array(reliefTerrain()),
};
const BALLNOSE_FINISH = ['dome', 'cone']; // (g) the finish of the default ball-nose Contour against an end mill's (the Review's carve; two parts: the build is slow)
const SIM_END = ['dome', 'bowl'];        // (g) the wood at the end of the timeline, and stepping back

try {
  for (const [name, make] of Object.entries(STL_PARTS)) {
    const tris = make();
    const res = app.stl.openFile(M.binaryStl(tris), name + '.stl');
    assert.ok(res.ok, `${name}: opens as a relief: ${res.message}`);
    const [rk, rrec] = [...V2_PLAN.entries()].find(([, r]) => r.levels);
    const D = Number(rrec.cutDepth);
    const fine = designRaster(tris, { cellMm: 0.1 }), coarse = designRaster(tris, { block: 2 }); // 0.2 mm nodes, each the shallowest of its 4 (a bump smaller than the cell stays material)
    // (c) the slicer: a section at every step depth (Roughing's 1 mm and the Contour's 0.25 mm read the section at their depth, else the next deeper one)
    const zs = rrec.levels.map((l) => l.z), missingZ = [];
    for (let k = 1; k * LEVELS.contourStepMm < D - 0.01; k++) // (a step within the slicer's 0.01 mm snap of the bottom is the bottom)
      if (!zs.some((z) => near(z, k * LEVELS.contourStepMm))) missingZ.push(k * LEVELS.contourStepMm);
    check(`${name} slicer: c a section at every step depth`, missingZ.length === 0, missingZ.length ? `no section at ${missingZ.join(', ')} mm (nearest ${missingZ.map((d) => zs.reduce((b, z) => (Math.abs(z - d) < Math.abs(b - d) ? z : b))).join(', ')})` : `${zs.length} sections`);

    const carve = {};
    for (const layout of ['terraces', 'nested']) {
      V2_PLAN.load([[rk, { ...rrec, roughLayout: layout, finishAllowance: ALLOWANCE, stepDepth: STEP, toolDia: BIT }]]);
      const cuts = cutsOf(rk), S = `${name} roughing ${layout}`;
      const fileLv = fileCarveLevels(cuts);
      const g = gouge(fine, carveRaster(fine, fileLv), { xyTolMm: FILE_XY_TOL_MM, edgeMm: EDGE_MM });
      check(`${S}: a no cut past the surface (file)`, g.worst <= 0.02, `worst ${g.worst.toFixed(3)} mm over ${g.area.toFixed(2)} mm² ${g.at ? JSON.stringify(g.at) : ''}`);
      const depths = [...new Set(cuts.map(levelOf))].sort((p, q) => p - q);
      check(`${S}: c depths`, depths.every((d) => isStepMultiple(d, STEP, D)) && near(depths[depths.length - 1], D), `${depths.join(', ')} (part ${D})`);
      const c = carveRaster(coarse, fileCarveLevels(cuts));
      carve[layout] = c;
      const ideal = idealRoughing(coarse, depths, { r: BIT / 2, keep: ALLOWANCE + LEVELS.pocketKeepBackBits * BIT, xyTolMm: IDEAL_XY_TOL_MM });
      const miss = missedArea(coarse, c, ideal, 0.01);
      check(`${S}: b no missed band`, miss.area <= 1, `${miss.area.toFixed(2)} mm² left above a depth a pocket there reaches (worst ${miss.worst.toFixed(3)} mm ${miss.at ? JSON.stringify(miss.at) : ''})`);
      const rl = roomless(cuts);
      check(`${S}: bit room (every element)`, rl.length === 0, `${rl.length} of ${cuts.length} elements leave the bit no room${rl.length ? ': ' + rl.slice(0, 3).map((x) => `@${levelOf(x)}`).join(' ') : ''}`);
      const ov = orderViolations(cuts);
      check(`${S}: f never deeper before shallower over a spot`, ov.length === 0, `${ov.length} pairs`);
      if (layout === 'terraces' || name === 'dome') check(`${S}: g labels number the file's levels`, ...Object.values(labelsMatch(timelineOf().items)));
    }
    let tLeft = 0;
    for (let k = 0; k < coarse.s.length; k++) if (Number.isFinite(coarse.s[k]) && carve.nested[k] - carve.terraces[k] > 0.01) tLeft += coarse.cell ** 2;
    const fp = footprintArea(coarse);
    check(`${name} roughing: e terraces = nested wood`, tLeft <= SAME_WOOD_SHARE * fp, `Terraces leave ${tLeft.toFixed(1)} mm² that Nested cuts (of ${fp.toFixed(0)} mm²)`);

    // the Contour (the default: 1/8 in ball nose, 0.25 mm, Smoothing 0.05) after the Roughing (Terraces); its file read as an end mill (a)
    V2_PLAN.load([[rk, { ...rrec, finishAllowance: ALLOWANCE, stepDepth: STEP, toolDia: BIT }]]);
    addContourV2(rk);
    const ck = contourKeyOf(rk), S = `${name} contour`;
    const cc = cutsOf(ck);
    const g = gouge(fine, carveRaster(fine, fileCarveLevels(cc)), { xyTolMm: FILE_XY_TOL_MM, edgeMm: EDGE_MM });
    check(`${S}: a no cut past the surface (file)`, g.worst <= 0.02, `worst ${g.worst.toFixed(3)} mm over ${g.area.toFixed(2)} mm² ${g.at ? JSON.stringify(g.at) : ''}`);
    const cd = cc.map(levelOf);
    check(`${S}: c depths`, cd.every((d) => isStepMultiple(d, LEVELS.contourStepMm, D)) && near(Math.max(...cd), D), `${new Set(cd).size} levels, deepest ${Math.max(...cd)} (part ${D})`);
    const rl = roomless(cc);
    check(`${S}: bit room (every element)`, rl.length === 0, `${rl.length} of ${cc.length} elements leave the bit no room${rl.length ? ': ' + rl.slice(0, 3).map((x) => `@${levelOf(x)}`).join(' ') : ''}`);
    const ov = orderViolations(cc);
    check(`${S}: f never deeper before shallower over a spot`, ov.length === 0, `${ov.length} pairs${ov.length ? `, e.g. element ${ov[0][0]} (${levelOf(cc[ov[0][0]])} mm) before element ${ov[0][1]} (${levelOf(cc[ov[0][1]])} mm): ${ov[0][2].toFixed(1)} mm²` : ''}`);
    const { items, tl } = timelineOf();
    check(`${S}: g labels number the file's levels`, ...Object.values(labelsMatch(items)));

    if (SIM_END.includes(name)) {
      const stock = resolveStock(st).stock, rel = planReliefItems(st, TICKED);
      const finished = buildRelief({ stock, items: rel, cache: createReliefCache() });
      const sched = reliefSchedule(tl, rel), cache = createReliefCache();
      const sig = (r) => JSON.stringify([r.stats.triangles, r.levels.map((l) => [l.depth, +regionsArea(l.regions).toFixed(3)])]);
      const half = sched.filter((s) => s.time <= tl.total / 2).map((s) => s.item);
      const mid1 = sig(buildRelief({ stock, items: half, cache })), end = sig(buildRelief({ stock, items: sched.map((s) => s.item), cache })), mid2 = sig(buildRelief({ stock, items: half, cache }));
      check(`${S}: g sim end = finished part`, end === sig(finished), `${finished.stats.triangles} triangles, ${finished.levels.length} levels`);
      check(`${S}: g stepping back gives the same wood`, mid1 === mid2 && mid1 !== end, `${half.length} of ${sched.length} items at half time`);
    }
    if (BALLNOSE_FINISH.includes(name)) {
      const stock = resolveStock(st).stock;
      const left = {};
      for (const shape of ['endmill', 'ballnose']) {
        V2_PLAN.set(ck, { ...V2_PLAN.get(ck), cutterShape: shape });
        left[shape] = leftover(fine, carveRaster(fine, buildRelief({ stock, items: planReliefItems(st, TICKED), cache: createReliefCache() }).levels));
      }
      check(`${name} contour ballnose: g finish within the end mill's scallop`, left.ballnose.p50 <= left.endmill.p50 + 0.1, `left on the part (median / 95 %): ball nose ${left.ballnose.p50} / ${left.ballnose.p95} mm, end mill ${left.endmill.p50} / ${left.endmill.p95} mm`);
    }
    console.log(`  (${name}: ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  }

  // ── the dome: heights, offset, smoothing, split, inches ──
  {
    const tris = PARTS.dome();
    app.stl.openFile(M.binaryStl(tris), 'dome.stl');
    const [rk, rrec] = [...V2_PLAN.entries()].find(([, r]) => r.levels);
    const ck = contourKeyOf(rk), fine = designRaster(tris, { cellMm: 0.1 });
    const set = (r = {}, c = {}) => { V2_PLAN.load([[rk, { ...rrec, finishAllowance: ALLOWANCE, stepDepth: STEP, toolDia: BIT, ...r }]]); addContourV2(rk); V2_PLAN.set(ck, { ...V2_PLAN.get(ck), ...c }); };
    // (e) heights: Top 3, Bottom 10, Floor allowance 0.5 on both
    const H = { topDepth: 3, bottomDepth: 10, floorAllowance: 0.5 };
    set(H, H);
    const rd = cutsOf(rk).map(levelOf), cd = cutsOf(ck).map(levelOf);
    check('dome heights 3..10: e every level in the band', [...rd, ...cd].every((d) => d > 3 && d <= 9.5 + 1e-9) && near(Math.max(...rd), 9.5) && near(Math.max(...cd), 9.5), `Roughing ${[...new Set(rd)].join(', ')}; Contour ${Math.min(...cd)}..${Math.max(...cd)}`);
    check('dome heights 3..10: g labels number the file\'s levels', ...Object.values(labelsMatch(timelineOf().items)));
    // (d) offset on a levels Contour / Roughing: written on every element; the Contour's centre path exactly r + offset off its loop
    for (const off of [0.5, -0.3]) {
      set({ cutOffset: off }, { cutOffset: off });
      const offs = [...new Set(shaperSvgOf(st, planEntries(TICKED)).split('\n').map((l) => (/shaper:cutOffset="([^"]+)"/.exec(l) || [])[1]).filter(Boolean))];
      const c = cutsOf(ck).find((x) => near(levelOf(x), 10)), poly = c.polygon;
      const dist = (p) => { let m = Infinity; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[j], b = poly[i], vx = b.x - a.x, vy = b.y - a.y, L = vx * vx + vy * vy; let t = L ? ((p.x - a.x) * vx + (p.y - a.y) * vy) / L : 0; t = Math.max(0, Math.min(1, t)); m = Math.min(m, Math.hypot(p.x - a.x - t * vx, p.y - a.y - t * vy)); } return m; };
      const ds = c.centers[0].points.map(dist), want = 3.175 / 2 + off;
      check(`dome offset ${off}: d every element carries it, the Contour's centre r + offset off its loop`, offs.length === 1 && Math.abs(parseFloat(offs[0]) - off) < 1e-9 && Math.abs(Math.min(...ds) - want) < LEVELS.drawTolMm && Math.abs(Math.max(...ds) - want) < LEVELS.drawTolMm, `written ${offs.join(' ')}; centre ${Math.min(...ds).toFixed(3)}..${Math.max(...ds).toFixed(3)} mm off the loop (want ${want.toFixed(3)})`);
    }
    // (e) Smoothing (the defaults, then off): no cut past the surface
    for (const sm of [undefined, 0]) {
      set(sm === undefined ? {} : { smoothing: sm }, sm === undefined ? {} : { smoothing: sm });
      const gr = gouge(fine, carveRaster(fine, fileCarveLevels(cutsOf(rk))), { xyTolMm: FILE_XY_TOL_MM, edgeMm: EDGE_MM }), gc = gouge(fine, carveRaster(fine, fileCarveLevels(cutsOf(ck))), { xyTolMm: FILE_XY_TOL_MM, edgeMm: EDGE_MM });
      check(`dome smoothing ${sm === undefined ? 'default (0.1 / 0.05)' : 'off'}: e no cut past the surface`, gr.worst <= 0.02 && gc.worst <= 0.02, `Roughing ${gr.worst.toFixed(3)} mm, Contour ${gc.worst.toFixed(3)} mm`);
    }
    // (e) Split into files: every element of the whole file once over the files
    set({}, {});
    const elems = (svg) => svg.split('\n').map((l) => /<(path|circle) ([^>]*?)\/>/.exec(l)).filter(Boolean).map((m) => m[2]).filter((a) => !/cutType="guide"/.test(a));
    const whole = elems(exportFileOf(st).svg).sort();
    set({ splitFiles: 'levels', splitLevels: 6 }, { splitFiles: 'depth', splitDepth: 7 });
    const f = exportFileOf(st), parts = (f.files || []).flatMap((x) => elems(x.svg)).sort();
    check('dome split (Roughing by 6 levels, Contour by 7 mm): e every element once', (f.files || []).length > 1 && JSON.stringify(parts) === JSON.stringify(whole), `${(f.files || []).length} files, ${parts.length} elements (whole file ${whole.length})`);
    // (e) inches: the same file, every depth / 25.4
    set({}, {});
    const depthsOf = () => shaperSvgOf(st, planEntries(TICKED)).split('\n').map((l) => (/shaper:cutDepth="([^"]+)"/.exec(l) || [])[1]).filter(Boolean);
    const mm = depthsOf();
    SettingsManager.set('DOC_UNIT', 'in', { persist: false });
    const inch = depthsOf();
    SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
    check('dome inches: e the same elements, every depth / 25.4', mm.length === inch.length && inch.every((v) => / in$/.test(v)) && mm.every((v, i) => Math.abs(parseFloat(v) / 25.4 - parseFloat(inch[i])) <= 0.0006), `${inch.length} elements, e.g. ${mm[0]} = ${inch[0]}`);
  }

  // ── Fusion slope rings (tests/fixtures/sa7-slope): the Contour of an Outside chamfer (Walls: Sloped only, its default there) ──
  {
    V2_PLAN.clear();
    importFusionSelection(JSON.parse(fs.readFileSync(new URL('./fixtures/sa7-slope/x2-outline-chamfer-top-bottom.json', import.meta.url), 'utf8')), { controller: app.controller, prepare: app.prepare });
    const [k] = [...V2_PLAN.entries()].find(([, r]) => r.slope);
    addContourV2(k);
    check('x2 slope contour (Sloped only): g labels number the file\'s levels', ...Object.values(labelsMatch(timelineOf().items)));
  }

  // ── a drawn circle (r 20, depth 5): Contour Inside / On line / Outside, Offset +0.5 / -0.5: the bit centre exactly r + offset from the circle (On line: on it) ──
  {
    V2_PLAN.clear();
    for (const k of [...st.joints.keys()]) st.joints.delete(k);
    st.shapes.length = 0; st.constraints.length = 0; st.profiles.length = 0;
    st.joints.set('Cc', { x: 50, y: 50, sketchId: 'sketch-1' });
    st.shapes.push({ id: 'Cs', type: 'circle', joints: ['Cc'], radius: 20, sketchId: 'sketch-1' });
    const K = keyOf('loop', findLoops(st)[0].id), CK = contourKeyOf(K), r = 3.175 / 2;
    for (const side of ['inside', 'online', 'outside']) for (const off of [0.5, -0.5]) {
      fileShape(CK, { cutType: 'contour', cutDepth: 5, toolDia: 3.175, cutterShape: 'endmill', cutterAngle: 90, stepDepth: 0.25, wallSide: side, cutOffset: off }, st, { join: false });
      const { loops, loopPolys } = loopsWithPolygons(st);
      const d = deriveKeyFootprints(CK, getPlanRecord(CK), st, loops, loopPolys, planOwnedLoops(st, loops, loopPolys));
      const pts = d.footprints.flatMap((fp) => (fp.toolPaths || []).flatMap((c) => c.points));
      const rad = pts.map((p) => Math.hypot(p.x - 50, p.y - 50));
      const want = side === 'inside' ? 20 - r - off : side === 'outside' ? 20 + r + off : 20;
      const written = (/shaper:cutOffset="([^"]+)"/.exec(shaperSvgOf(st, planEntries(TICKED))) || [])[1];
      check(`circle contour ${side} offset ${off}: d the bit centre at r + offset (On line: on the circle)`, pts.length > 0 && Math.abs(Math.min(...rad) - want) < 0.01 && Math.abs(Math.max(...rad) - want) < 0.01 && Math.abs(parseFloat(written) - off) < 1e-9, `centre radius ${Math.min(...rad).toFixed(3)}..${Math.max(...rad).toFixed(3)} (want ${want.toFixed(3)}), written ${written}`);
    }
  }
} finally {
  V2_PLAN.clear();
  await app.close();
}

for (const k of Object.keys(KNOWN)) if (!seen.has(k)) fail(`KNOWN entry '${k}' matches no check, delete or rename it`);
console.log('\nTABLE (part x setting x invariant):\n' + table.join('\n'));
console.log(`\nrough-contour-hunt-1076-node: ${failures === 0 ? 'ok' : failures + ' failure(s)'} (${checks} checks, ${Object.keys(KNOWN).length} KNOWN findings pinned) in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
if (failures) process.exit(1);
