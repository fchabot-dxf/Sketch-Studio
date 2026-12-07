// tests/helpers/rough-contour-hunt-node.js — TASK 1076: the Roughing / Contour BUG HUNT's node run (the header of tests/rough-contour-hunt-1076-node.test.js),
// shared by tests/rough-contour-hunt-1076-node.test.js (part A + the dome's settings, the Fusion slope, the drawn circle) and tests/rough-contour-hunt-1076-b-node.test.js
// (part B; TASK 1138: five files, parts A, its extras (-e), B, C, D), each well under the gate's per-file limit. runHunt({ title, parts, extras }) -> the number of failures (a KNOWN check that fails is not one;
// a KNOWN check that passes, or a KNOWN entry of this run that matches no check, is).
import assert from 'node:assert';
import fs from 'node:fs';
import { open } from './node-app.js';
import SettingsManager from '#core/settings-manager.js';
import * as M from './stl-mesh.js';
import { V2_PLAN, addContourV2 } from './plan-v2.js';
import { PARTS, designRaster, carveRaster, gouge, idealRoughing, missedArea, leftover, fileCarveLevels, fileCarveRaster, reliefRaster } from './rough-contour-hunt.js';
import { waveRelief } from '../fixtures/wave-relief.js';
import { reliefTerrain } from '../fixtures/relief-terrain-889.js';
import { deriveCuts, LEVELS, sameOutline, bitHasRoom, adaptiveHeights, contourLeftover, RELIEF_ROUGH } from '#core/stepped-cut.js';
import { STL_SLICE } from '#core/stl-slice.js';
import { findLoops } from '#core/loop-finder.js';
import { buildRelief, createReliefCache } from '#core/relief-model.js';
import { intersectRegions, regionsArea, regionsFromRings, unionRegions, offsetPolygonRound } from '#core/plot/clip.js';
import { planReliefItems, contourKeyOf, resolveEntry, planEntries, keyOf, fileShape, getPlanRecord, deriveKeyFootprints, loopsWithPolygons, planOwnedLoops } from '../../apps/shaper/src/cut-plan.js';
import { effectiveCutRecord } from '../../apps/shaper/src/shaper.js';
import { resolveStock } from '../../apps/shaper/src/stock.js';
import { exportFileOf, shaperSvgOf, bitCentrePaths, simElements } from '../../apps/shaper/src/export-payload.js';
import { parseShaperSvg, previewItems } from '../../apps/shaper/src/export-preview.js';
import { buildTimeline, reliefSchedule } from '../../apps/shaper/src/cut-timeline.js';
import { importFusionSelection } from '../../apps/shaper/src/fusion-import.js';
import { fileImportedOps } from '../fusion-op-1086.js'; // TASK 1086
import { addOnRelief } from '../relief-op-1078.js'; // TASK 1078: a relief part's operation added the user's way

const BIT = 6.35, STEP = 1, ALLOWANCE = 0.5;          // the Roughing of every part: 1/4 in end mill, 1 mm step, 0.5 mm allowance
// TASK 1143: every part here is an STL: its Roughing is cut on its height grid (#core/relief-rough.js), whose declared slack is 1.5 of its cells (RELIEF_ROUGH.cellMm)
// + the outline's one-sided reduction (STL_SLICE.simplifyMm) + the Roughing's 0.1 mm Smoothing: the ideal keeps that much off the part (was 0.25, the polygon engine's)
const FILE_XY_TOL_MM = 0.16, IDEAL_XY_TOL_MM = 1.5 * RELIEF_ROUGH.cellMm + STL_SLICE.simplifyMm + 0.1;  // see the header (a)
const EDGE_MM = 0.3;                                   // (a) the part's own side walls (where the mesh stops) within this are not judged (task 1076 uncertain: the wave)
const SAME_WOOD_SHARE = 0.01;                          // (e) Terraces may leave wood Nested cuts on at most this share of the part's footprint (boundary noise)

// name -> the BUG of docs/BUG-ARCHIVE.md the check shows (expected to FAIL today)
export const KNOWN = {
};

// ── TASK 1082: the END MILL Contour of before 1082, from the record's levels (the oracle of check d): per level depth (a step every LEVELS.contourStepMm to D)
// the cumulative material of the first section at or below it, each loop offset by r ON ITS OWN, a loop the next level has too cut only there ──
const ringOfFlat = (f) => { const o = []; for (let i = 0; i < f.length; i += 2) o.push([f[i], f[i + 1]]); o.push(o[0].slice()); return o; };
function todaysCentres(levels, D, r) {
  const zs = levels.map((l) => l.z), cum = [];
  let C = [];
  for (const l of levels) { const M = l.loops.length ? regionsFromRings(l.loops.map(ringOfFlat), 'evenodd') : []; C = !C.length ? M : M.length ? unionRegions(C, M) : C; cum.push(C); }
  const depths = [];
  for (let i = 1; i * LEVELS.contourStepMm < D - 1e-9; i++) depths.push(Math.round(i * LEVELS.contourStepMm * 1e9) / 1e9);
  depths.push(D);
  const at = (d) => { const k = zs.findIndex((z) => z >= Math.min(d, zs[zs.length - 1]) - 1e-9); return k < 0 ? zs.length - 1 : k; };
  const loopsOf = (R) => R.flatMap((g) => [{ p: g.outer.slice(0, -1).map(([x, y]) => ({ x, y })), outer: true }, ...g.holes.map((h) => ({ p: h.slice(0, -1).map(([x, y]) => ({ x, y })), outer: false }))]);
  const out = new Map();
  depths.forEach((d, k) => {
    const material = cum[at(d)], L = loopsOf(material), N = k + 1 < depths.length ? loopsOf(cum[at(depths[k + 1])]) : null;
    const keep = !N ? L : L.filter((l) => !N.some((q) => q.outer === l.outer && sameOutline(l.p, q.p)));
    if (keep.length) out.set(d, { material, centres: keep.flatMap((l) => offsetPolygonRound(l.p.map((q) => [q.x, q.y]), (l.outer ? 1 : -1) * r, 0.005)) });
  });
  return out;
}
const segDist = (p, a, b) => { const vx = b[0] - a[0], vy = b[1] - a[1], L = vx * vx + vy * vy; const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / L)) : 0; return Math.hypot(p[0] - a[0] - t * vx, p[1] - a[1] - t * vy); };
const nearestOn = (p, rings) => { let m = Infinity; for (const R of rings) for (let i = 0; i + 1 < R.length && m > 1e-9; i++) m = Math.min(m, segDist(p, R[i], R[i + 1])); return m; };
const farthest = (A, B) => { let w = 0; for (const R of A) for (const p of R) w = Math.max(w, nearestOn(p, B)); return w; };
const inRing = (p, R) => { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) if ((R[i][1] > p[1]) !== (R[j][1] > p[1]) && p[0] < ((R[j][0] - R[i][0]) * (p[1] - R[i][1])) / (R[j][1] - R[i][1]) + R[i][0]) c = !c; return c; };
// the distance from p to a region list (0 inside)
const nearestToRegion = (p, regions) => (regions.some((g) => inRing(p, g.outer) && !g.holes.some((h) => inRing(p, h))) ? 0 : nearestOn(p, regions.flatMap((g) => [g.outer, ...g.holes])));

export async function runHunt({ title, parts, extras = false }) {
  SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
  const t0 = Date.now();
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
  // TASK 1138: a relief Contour with its part's mesh is cut from the height map (#core/relief-contour.js); the same record WITHOUT the mesh (a part from no mesh: a Fusion
  // part's levels) keeps the polygon engine, whose properties (d: the paths of before 1082) these parts still check
  const cutsOfPolygon = (k) => { const e = resolveEntry(k, V2_PLAN.get(k)); const { reliefMesh, reliefPlace, depthStepMm, ...rec } = e.rec; return deriveCuts(e.target, effectiveCutRecord(rec), st); }; // eslint-disable-line no-unused-vars
  const levelOf = (c) => Number(c.terrace ? c.terrace.depth : c.rec.cutDepth);
  const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
  const isStepMultiple = (d, step, D) => near(d, D) || near(d / step, Math.round(d / step), 1e-6);
  const roomless = (cuts) => cuts.filter((c) => !bitHasRoom(c)); // TASK 1124: THE bit room rule (a contour's drawn centre path is one-sided now: a hole just roomy may draw none)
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

  const ALL_PARTS = {
    dome: PARTS.dome, cone: PARTS.cone, bowl: PARTS.bowl, steepWall: PARTS.steepWall, thinRib: PARTS.thinRib, twoIslands: PARTS.twoIslands,
    closeBlocks: PARTS.closeBlocks, holeThrough: PARTS.holeThrough, draftedPocket: PARTS.draftedPocket,
    wave: () => waveRelief({ n: 60 }), terrain: () => new Float32Array(reliefTerrain()),
  };
  const BALLNOSE_FINISH = ['dome', 'cone']; // (g) the finish of the default ball-nose Contour against an end mill's (the Review's carve; two parts: the build is slow)
  const SIM_END = ['dome', 'bowl'];        // (g) the wood at the end of the timeline, and stepping back

  try {
    for (const [name, make] of Object.entries(ALL_PARTS).filter(([n]) => parts.includes(n))) {
      const tris = make();
      const res = app.stl.openFile(M.binaryStl(tris), name + '.stl');
      assert.ok(res.ok, `${name}: opens as a relief: ${res.message}`);
      addOnRelief(app, 'roughing'); // TASK 1078: a relief comes in in no operation: its Roughing added the user's way (the import's automatic one of before, byte for byte)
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
        const g = gouge(fine, fileCarveRaster(fine, cuts), { xyTolMm: FILE_XY_TOL_MM, edgeMm: EDGE_MM });
        check(`${S}: a no cut past the surface (file)`, g.worst <= 0.02, `worst ${g.worst.toFixed(3)} mm over ${g.area.toFixed(2)} mm² ${g.at ? JSON.stringify(g.at) : ''}`);
        const depths = [...new Set(cuts.map(levelOf))].sort((p, q) => p - q);
        check(`${S}: c depths`, depths.every((d) => isStepMultiple(d, STEP, D)) && near(depths[depths.length - 1], D), `${depths.join(', ')} (part ${D})`);
        const c = fileCarveRaster(coarse, cuts);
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
      const g = gouge(fine, fileCarveRaster(fine, cc), { xyTolMm: FILE_XY_TOL_MM, edgeMm: EDGE_MM });
      check(`${S}: a no cut past the surface (file)`, g.worst <= 0.02, `worst ${g.worst.toFixed(3)} mm over ${g.area.toFixed(2)} mm² ${g.at ? JSON.stringify(g.at) : ''}`);
      const cd = cc.map(levelOf);
      const cstep = adaptiveHeights(V2_PLAN.get(ck)) ? contourLeftover(V2_PLAN.get(ck)) : LEVELS.contourStepMm; // TASK 1124: a new Contour's Adaptive heights: a level every Leftover
      // TASK 1138: every height on the FILE's depth grid (0.001 mm in a mm document: the depth written is the depth its line was made for), the deepest the part's depth to
      // that grid (never deeper); its levels every Leftover, and the extra heights between them where the ground between two levels is wider than the stepover
      const fstep = resolveEntry(ck, V2_PLAN.get(ck)).rec.depthStepMm, onLevel = cd.filter((d) => isStepMultiple(d, cstep, D)).length;
      check(`${S}: c depths`, cd.every((d) => near(d / fstep, Math.round(d / fstep), 1e-6) && d <= D + 1e-9) && near(Math.max(...cd), D, fstep), `${new Set(cd).size} heights on the file's ${fstep} mm grid (${new Set(cd.filter((d) => isStepMultiple(d, cstep, D))).size} of them levels every ${cstep} mm: ${onLevel} of ${cd.length} passes), deepest ${Math.max(...cd)} (part ${D})`);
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
          left[shape] = leftover(fine, reliefRaster(fine, buildRelief({ stock, items: planReliefItems(st, TICKED), cache: createReliefCache() }))); // TASK 1084's carved height grid (merged in 1082)
        }
        check(`${name} contour ballnose: g finish within the end mill's scallop`, left.ballnose.p50 <= left.endmill.p50 + 0.1, `left on the part (median / 95 %): ball nose ${left.ballnose.p50} / ${left.ballnose.p95} mm, end mill ${left.endmill.p50} / ${left.endmill.p95} mm`);
      }
      // TASK 1082 (d): an END MILL Contour (Smoothing off) cuts as before 1082 (every loop of the level's material offset by r on its own: todaysCentres), except
      // where that pass entered the level's material (a neighbouring island nearer than the bit, BUG-690): the new centre paths lie on the old ones (bridges
      // aside: CONTOUR_PLACE.bridgeMm), and an old centre point the new paths left is one within r of the material (a cut past the surface), or one the
      // BRIDGE that joins the two loops keeps the bit off (beyond r of the material near the neck: wood left, never a cut; at most another r)
      {
        V2_PLAN.set(ck, { ...V2_PLAN.get(ck), cutterShape: 'endmill', smoothing: 0, adaptiveHeights: false }); // TASK 1124: the passes of before (its Step depth, no fill ring)
        const r = 3.175 / 2, cuts = cutsOfPolygon(ck), byDepth = new Map(); // TASK 1138: the polygon engine (the part's levels without its mesh)
        for (const c of cuts) { const d = levelOf(c); byDepth.set(d, [...(byDepth.get(d) || []), ...offsetPolygonRound(c.polygon.map((p) => [p.x, p.y]), (c.isHole ? -1 : 1) * r, 0.005)]); }
        let onOld = 0, left = 0, kept = 0, wrong = 0, byBridge = 0, extra = 0;
        for (const [d, { centres, material }] of todaysCentres(rrec.levels, D, r)) {
          const neu = byDepth.get(d) || [];
          onOld = Math.max(onOld, farthest(neu, centres));
          for (const ring of centres) for (const q of ring) { if (nearestOn(q, neu) <= 0.01) { kept++; continue; } left++; const e = nearestToRegion(q, material) - r; if (e >= -0.01) { byBridge++; extra = Math.max(extra, e); if (e > r) wrong++; } }
        }
        check(`${name} contour endmill: d the paths of before 1082 (but none into the material)`, onOld <= 0.01 && wrong === 0, `new centre paths at most ${onOld.toFixed(4)} mm off the old; ${left} of ${kept + left} old centre points gone: ${left - byBridge} within r of the level's material (a cut into it), ${byBridge} kept off by a bridge (up to ${extra.toFixed(3)} mm more wood), ${wrong} beyond that`);
      }
      // TASK 1082 (a): other bit shapes' Contour (each its own profile, its own carve) never cuts past the surface
      if (name === 'cone') for (const [bit, b] of Object.entries({ vbit90: { toolDia: 6.35, cutterShape: 'vbit', cutterAngle: 90, tipWidth: 0.508 }, bowl: { toolDia: 6.35, cutterShape: 'bowl', cornerRadius: 1.5 }, taperball: { toolDia: 1, cutterShape: 'taperball', taperAngle: 5, shankDia: 3.175 } })) {
        V2_PLAN.set(ck, { ...V2_PLAN.get(ck), smoothing: undefined, ...b });
        const gb = gouge(fine, fileCarveRaster(fine, cutsOf(ck)), { xyTolMm: FILE_XY_TOL_MM, edgeMm: EDGE_MM });
        check(`cone contour ${bit}: a no cut past the surface (file)`, gb.worst <= 0.02, `worst ${gb.worst.toFixed(3)} mm over ${gb.area.toFixed(2)} mm² ${gb.at ? JSON.stringify(gb.at) : ''}`);
      }
      console.log(`  (${name}: ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
    }

    // ── the dome: heights, offset, smoothing, split, inches ──
    if (extras) {
      const tris = PARTS.dome();
      app.stl.openFile(M.binaryStl(tris), 'dome.stl');
      addOnRelief(app, 'roughing'); // TASK 1078 (above)
      const [rk, rrec] = [...V2_PLAN.entries()].find(([, r]) => r.levels);
      const ck = contourKeyOf(rk), fine = designRaster(tris, { cellMm: 0.1 });
      const set = (r = {}, c = {}) => { V2_PLAN.load([[rk, { ...rrec, finishAllowance: ALLOWANCE, stepDepth: STEP, toolDia: BIT, ...r }]]); addContourV2(rk); V2_PLAN.set(ck, { ...V2_PLAN.get(ck), ...c }); };
      // (e) heights: Top 3, Bottom 10, Floor allowance 0.5 on both
      const H = { topDepth: 3, bottomDepth: 10, floorAllowance: 0.5 };
      set(H, H);
      const rd = cutsOf(rk).map(levelOf), cd = cutsOf(ck).map(levelOf);
      check('dome heights 3..10: e every level in the band', [...rd, ...cd].every((d) => d > 3 && d <= 9.5 + 1e-9) && near(Math.max(...rd), 9.5) && near(Math.max(...cd), 9.5), `Roughing ${[...new Set(rd)].join(', ')}; Contour ${Math.min(...cd)}..${Math.max(...cd)}`);
      check('dome heights 3..10: g labels number the file\'s levels', ...Object.values(labelsMatch(timelineOf().items)));
      // (d) offset on a levels Contour / Roughing. TASK 1138: the Roughing writes it on every element; the relief Contour (its bit-centre lines, On line) writes 0 and
      // takes it into its lines (more or less wood left): its line at a level lies the offset farther from (nearer to) the part than its line at offset 0
      const lineAt = (d) => cutsOf(ck).filter((x) => near(levelOf(x), d) && x.polygon.length > 8).sort((a, b) => b.polygon.length - a.polygon.length)[0].polygon;
      set({}, {});
      const base = lineAt(10), rad = (poly) => poly.map((p) => Math.hypot(p.x - 20, p.y + 20));
      for (const off of [0.5, -0.3]) {
        set({ cutOffset: off }, { cutOffset: off });
        const lines = shaperSvgOf(st, planEntries(TICKED)).split('\n'), offOf = (l) => (/shaper:cutOffset="([^"]+)"/.exec(l) || [])[1];
        const rough = [...new Set(lines.filter((l) => /cutType="pocket"/.test(l)).map(offOf))], cont = [...new Set(lines.filter((l) => /cutType="online"/.test(l)).map(offOf))];
        const shift = Math.min(...rad(lineAt(10))) - Math.min(...rad(base)), shift2 = Math.max(...rad(lineAt(10))) - Math.max(...rad(base));
        check(`dome offset ${off}: d the Roughing writes it, the Contour's lines move by it`, rough.length === 1 && Math.abs(parseFloat(rough[0]) - off) < 1e-9 && cont.length === 1 && cont[0] === '0mm' && Math.abs(shift - off) < LEVELS.drawTolMm && Math.abs(shift2 - off) < LEVELS.drawTolMm, `Roughing ${rough.join('/')}, Contour ${cont.join('/')}; its line at 10 mm ${shift.toFixed(3)} / ${shift2.toFixed(3)} mm farther out than at offset 0`);
      }
      // (e) Smoothing (the defaults, then off): no cut past the surface
      for (const sm of [undefined, 0]) {
        set(sm === undefined ? {} : { smoothing: sm }, sm === undefined ? {} : { smoothing: sm });
        const gr = gouge(fine, fileCarveRaster(fine, cutsOf(rk)), { xyTolMm: FILE_XY_TOL_MM, edgeMm: EDGE_MM }), gc = gouge(fine, fileCarveRaster(fine, cutsOf(ck)), { xyTolMm: FILE_XY_TOL_MM, edgeMm: EDGE_MM });
        check(`dome smoothing ${sm === undefined ? 'default (0.1 / 0.05)' : 'off'}: e no cut past the surface`, gr.worst <= 0.02 && gc.worst <= 0.02, `Roughing ${gr.worst.toFixed(3)} mm, Contour ${gc.worst.toFixed(3)} mm`);
      }
      // TASK 1082 (the advisor's ruling for the owner: Smoothing never past the surface): a Contour's Smoothing 0.5 (ten times its default), ball nose and end mill
      for (const shape of ['ballnose', 'endmill']) {
        set({}, { smoothing: 0.5, cutterShape: shape });
        const gc = gouge(fine, fileCarveRaster(fine, cutsOf(ck)), { xyTolMm: FILE_XY_TOL_MM, edgeMm: EDGE_MM });
        check(`dome smoothing 0.5 contour ${shape}: e no cut past the surface`, gc.worst <= 0.02, `worst ${gc.worst.toFixed(3)} mm over ${gc.area.toFixed(2)} mm² ${gc.at ? JSON.stringify(gc.at) : ''}`);
      }
      // (e) Split into files: every element of the whole file once over the files
      set({}, {});
      const elems = (svg) => svg.split('\n').map((l) => /<(path|circle) ([^>]*?)\/>/.exec(l)).filter(Boolean).map((m) => m[2]).filter((a) => !/cutType="guide"/.test(a));
      const whole = elems(exportFileOf(st).svg).sort();
      set({ splitFiles: 'levels', splitLevels: 6 }, { splitFiles: 'depth', splitDepth: 7 });
      const f = exportFileOf(st), parts = (f.files || []).flatMap((x) => elems(x.svg)).sort();
      check('dome split (Roughing by 6 levels, Contour by 7 mm): e every element once', (f.files || []).length > 1 && JSON.stringify(parts) === JSON.stringify(whole), `${(f.files || []).length} files, ${parts.length} elements (whole file ${whole.length})`);
      // (e) inches: the same file, every depth / 25.4. TASK 1138: the Roughing's elements; the relief Contour makes its lines at the depths the FILE writes (0.001 in in an
      // inch document, #core/relief-contour.js fileDepthStepMm): every one of its depths a whole number of thousandths of an inch, its levels every Leftover to that grid
      set({}, {});
      const depthsOf = (type) => shaperSvgOf(st, planEntries(TICKED)).split('\n').filter((l) => type(/shaper:cutType="online"/.test(l))).map((l) => (/shaper:cutDepth="([^"]+)"/.exec(l) || [])[1]).filter(Boolean);
      const mm = depthsOf((c) => !c);
      SettingsManager.set('DOC_UNIT', 'in', { persist: false });
      const inch = depthsOf((c) => !c), cin = cutsOf(ck).map(levelOf);
      SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
      check('dome inches: e the same elements, every depth / 25.4', mm.length === inch.length && inch.every((v) => / in$/.test(v)) && mm.every((v, i) => Math.abs(parseFloat(v) / 25.4 - parseFloat(inch[i])) <= 0.0006) && cin.length > 0 && cin.every((d) => Math.abs(d / 0.0254 - Math.round(d / 0.0254)) < 1e-6), `${inch.length} Roughing elements, e.g. ${mm[0]} = ${inch[0]}; the Contour's ${cin.length} lines each at a whole thousandth of an inch (e.g. ${cin[0]} mm = ${(cin[0] / 25.4).toFixed(3)} in)`);
    }

    // ── Fusion slope rings (tests/fixtures/sa7-slope): the Contour of an Outside chamfer (Walls: Sloped only, its default there) ──
    if (extras) {
      V2_PLAN.clear();
      importFusionSelection(JSON.parse(fs.readFileSync(new URL('../fixtures/sa7-slope/x2-outline-chamfer-top-bottom.json', import.meta.url), 'utf8')), { controller: app.controller, prepare: app.prepare });
      fileImportedOps(app.state); // TASK 1086: a Fusion selection comes in with no operation: the ones the import filed before (tests/fusion-op-1086.js)
      const [k] = [...V2_PLAN.entries()].find(([, r]) => r.slope);
      addContourV2(k);
      check('x2 slope contour (Sloped only): g labels number the file\'s levels', ...Object.values(labelsMatch(timelineOf().items)));
    }

    // ── a drawn circle (r 20, depth 5): Contour Inside / On line / Outside, Offset +0.5 / -0.5: the bit centre exactly r + offset from the circle (On line: on it) ──
    if (extras) {
      V2_PLAN.clear();
      for (const k of [...st.joints.keys()]) st.joints.delete(k);
      st.shapes.length = 0; st.constraints.length = 0; st.profiles.length = 0;
      st.joints.set('Cc', { x: 50, y: 50, sketchId: 'sketch-1' });
      st.shapes.push({ id: 'Cs', type: 'circle', joints: ['Cc'], radius: 20, sketchId: 'sketch-1' });
      const K = keyOf('loop', findLoops(st)[0].id), CK = contourKeyOf(K), r = 3.175 / 2;
      for (const side of ['inside', 'online', 'outside']) for (const off of [0.5, -0.5]) {
        fileShape(CK, { cutType: 'contour', cutDepth: 5, toolDia: 3.175, cutterShape: 'endmill', cutterAngle: 90, stepDepth: 0.25, wallSide: side, cutOffset: off, bitId: 'test-bit' /* TASK 1111: it picked a bit (tests/bits-1111.js PICKED) */ }, st, { join: false });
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

  const mine = Object.keys(KNOWN).filter((k) => parts.includes(k.split(' ')[0]) || (extras && ['dome', 'x2', 'circle'].includes(k.split(' ')[0])));
  for (const k of mine) if (!seen.has(k)) fail(`KNOWN entry '${k}' matches no check, delete or rename it`);
  console.log('\nTABLE (part x setting x invariant):\n' + table.join('\n'));
  console.log(`\n${title}: ${failures === 0 ? 'ok' : failures + ' failure(s)'} (${checks} checks, ${mine.length} KNOWN findings pinned) in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  return failures;
}
