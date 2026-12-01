// tests/contour-touch-bridge-1082-node.test.js — TASK 1082 (BUG-772): a levels Contour whose level has two islands TOUCHING AT ONE POINT (two squares corner to
// corner; a triangle's tip on a square's edge). The placement (#core/stepped-cut.js) joins two loops nearer than the bit's width with a BRIDGE so the Origin
// offsets them as ONE line; two loops that touch are the nearest of all, yet the bridge between their nearest points had no length: a strip of zero area, the
// union left them two loops, and each loop's Outside pass ran its bit over the other island. Checked: the level writes ONE loop, and every point of the bit's
// centre path (the written loop offset by r, as the Origin does) stays r off the level's material (no cut into either island).
import assert from 'node:assert/strict';
import { levelsContour } from '#core/stepped-cut.js';
import { offsetPolygonRound, regionsFromRings } from '#core/plot/clip.js';

const r = 3.175 / 2;
const ring = (f) => { const o = []; for (let i = 0; i < f.length; i += 2) o.push([f[i], f[i + 1]]); o.push(o[0].slice()); return o; };
const segDist = (p, a, b) => { const vx = b[0] - a[0], vy = b[1] - a[1], L = vx * vx + vy * vy; const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / L)) : 0; return Math.hypot(p[0] - a[0] - t * vx, p[1] - a[1] - t * vy); };
const inRing = (p, R) => { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) if ((R[i][1] > p[1]) !== (R[j][1] > p[1]) && p[0] < ((R[j][0] - R[i][0]) * (p[1] - R[i][1])) / (R[j][1] - R[i][1]) + R[i][0]) c = !c; return c; };
let checks = 0;
for (const [name, loops] of [
  ['two squares corner to corner', [[0, 0, 10, 0, 10, 10, 0, 10], [10, 10, 20, 10, 20, 20, 10, 20]]],
  ["a triangle's tip on a square's edge", [[0, 0, 10, 0, 10, 10, 0, 10], [10, 5, 20, 0, 20, 10]]],
]) {
  const levels = [{ z: 0.01, loops }, { z: 5, loops }]; // vertical walls 5 mm tall
  for (const shape of ['endmill', 'ballnose']) {
    const C = levelsContour(levels, { step: 5, depth: 5, cutter: { toolDia: 3.175, shape, angle: 90 } });
    const st = C.steps[C.steps.length - 1];
    assert.equal(st.outline.length, 1, `${name}, ${shape}: the level writes ONE loop (the touching islands joined), got ${st.outline.map((l) => (l.outer ? 'outer ' : 'hole ') + l.polygon.length).join(', ')}`);
    checks++;
    const material = loops.map(ring), region = regionsFromRings(material, 'nonzero');
    let worst = Infinity;
    for (const l of st.outline) for (const c of offsetPolygonRound(l.polygon.map((p) => [p.x, p.y]), (l.outer ? 1 : -1) * r, 0.005)) for (const p of c) {
      const inside = region.some((g) => inRing(p, g.outer) && !g.holes.some((h) => inRing(p, h)));
      const d = inside ? 0 : Math.min(...material.flatMap((R) => R.slice(1).map((q, i) => segDist(p, R[i], q))));
      worst = Math.min(worst, d);
    }
    assert.ok(worst >= r - 0.01, `${name}, ${shape}: the bit's centre stays r (${r.toFixed(4)} mm) off both islands: nearest ${worst.toFixed(4)} mm`);
    checks++;
    console.log(`ok  ${name}, ${shape}: one loop, the centre at least ${worst.toFixed(4)} mm off the material`);
  }
}
console.log(`contour-touch-bridge-1082-node: ${checks} checks passed`);
