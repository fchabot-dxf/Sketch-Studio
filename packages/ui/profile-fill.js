// packages/ui/profile-fill.js — SVG "d" strings for every CLOSED profile of a sketch (the PROFILE_FILL look).
// Loops come from the shared loop finder (#core/loop-finder.js, the one Shaper's Prepare uses) and paths from
// #core/loop-geometry.js; nothing here is a second loop algorithm. The result is cached against a geometry
// signature (joint positions, shape topology, coincident constraints), so loops are re-derived only when the geometry
// changed, never per frame while merely hovering/panning.
import { findLoops } from '#core/loop-finder.js';
import { loopToPathD } from '#core/loop-geometry.js';
import { coincidentClusters } from '#core/coincident-clusters.js'; // TASK 1073: THE reader of the coincidence relation (the hash of its links)

function mix(h, v) { return (Math.imul(h, 31) + v) | 0; }
function mixStr(h, s) { s = String(s); for (let i = 0; i < s.length; i++) h = mix(h, s.charCodeAt(i)); return h; }

// A cheap numeric hash over everything findLoops/loopToPathD read.
export function geometrySignature(joints, shapes, constraints) {
  let h = mix(0, joints.size);
  for (const [id, j] of joints) h = mix(mixStr(h, id), mix(Math.round(j.x * 1000), Math.round(j.y * 1000)));
  for (const s of shapes) {
    h = mixStr(mixStr(h, s.id), s.type);
    if (s.isConstruction) h = mix(h, 1);
    if (s.joints) for (const jid of s.joints) h = mixStr(h, jid);
    if (s.type === 'circle') h = mix(h, Math.round((s.radius || 0) * 1000));
    // an arc's path follows its joints (hashed above) and its direction; the large-arc choice is derived from them (task 550)
    if (s.type === 'arc') h = mix(h, typeof s.sweep === 'boolean' ? (s.sweep ? 2 : 3) : 0);
  }
  for (const [a, b] of coincidentClusters(constraints).links) h = mixStr(mixStr(h, a), b);
  return h;
}

// TASK 1208c: factory for an isolated cached loop finder so callers with different shape sets (main renderer vs
// static underlay) never evict each other's cache slot. Zero duplicated loop logic.
export function createProfileFillLoops() {
  let cache = { sig: null, fills: [] }; // fills: [{ d, shapeId }] (shapeId = the first boundary shape of the loop: its sketch is the fill's sketch)
  return function findCachedLoops(joints, shapes, constraints) {
    const sig = geometrySignature(joints, shapes, constraints);
    if (cache.sig !== sig) {
      const state = { joints, shapes, constraints };
      cache = { sig, fills: findLoops(state).map((l) => ({ d: loopToPathD(l, state), shapeId: l.edges[0] })).filter((f) => f.d) };
    }
    return cache.fills;
  };
}

// Every closed profile as { d, shapeId }: the path and one of its boundary shapes (the renderer takes the fill's sketch from it).
export const profileFillLoops = createProfileFillLoops();
