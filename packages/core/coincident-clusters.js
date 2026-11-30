// packages/core/coincident-clusters.js - TASK 1073: THE reader of the COINCIDENCE relation (which joints are one point). PURE, a leaf (no DOM;
// it imports only constants.js). Every reader of the stored coincidents reads them through `coincidentClusters(constraints)` and derives the
// shape of answer it needs from it (a joint's cluster, its direct partners, a cluster's leader, the links themselves); none walks the
// constraints for coincidents itself (docs/CONSTRAINT-REGISTRY-1056.md 15b: the readers, each before / after).
//
// The reading: a coincident record joins its FIRST joint with EACH OTHER one (a LINK per pair: the entry's expand, #core/coincident.js). Every
// path stores pairs (TASK 1073 step 1, #core/constraints.js storeConstraint), so a record is one link, its two joints: every joint of a record
// and its first pair are the same reading.

import { CONSTRAINT_TYPES } from './constants.js';

/**
 * The coincidence relation of `constraints` (any list of constraint records: the state's, a view's, a filtered one).
 * @returns {{
 *   links: Array<[string, string, object]>,   every link [a, b, record], in record order (a record of 3+ joints: [first, each other one])
 *   partnersOf: (jointId) => string[],       the joints a link joins it to DIRECTLY, in link order ([] when none)
 *   clusterOf: (jointId) => Set<string>,     its cluster (every joint linked to it, transitively, itself first), in the order the links are swept
 *                                            (a pass over the links in order adds the other joint of each link one of whose joints is in it,
 *                                            until a pass adds none: the order the engine's anchor rule reads, the first fixed member)
 *   leaderOf: (jointId) => string,           its cluster's leader: one joint per cluster (the links joined in order, the leader of a link's first
 *                                            joint leading the joined cluster); a joint in no link leads itself
 * }}
 */
export function coincidentClusters(constraints) {
  const links = [];
  for (const c of (constraints || [])) {
    if (!c || c.type !== CONSTRAINT_TYPES.COINCIDENT || !Array.isArray(c.joints) || c.joints.length < 2) continue;
    for (let i = 1; i < c.joints.length; i++) links.push([c.joints[0], c.joints[i], c]);
  }

  let partners = null;
  const partnersOf = (jointId) => {
    if (!partners) {
      partners = new Map();
      const add = (j, o) => { if (!partners.has(j)) partners.set(j, []); partners.get(j).push(o); };
      for (const [a, b] of links) { add(a, b); add(b, a); }
    }
    return partners.get(jointId) || [];
  };

  const clusterOf = (jointId) => {
    const cluster = new Set([jointId]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const [a, b] of links) {
        if (cluster.has(a) && !cluster.has(b)) { cluster.add(b); changed = true; }
        if (cluster.has(b) && !cluster.has(a)) { cluster.add(a); changed = true; }
      }
    }
    return cluster;
  };

  let parent = null;
  const find = (j) => {
    let r = j;
    while (parent.has(r) && parent.get(r) !== r) r = parent.get(r);
    while (parent.has(j) && parent.get(j) !== r) { const next = parent.get(j); parent.set(j, r); j = next; }
    return r;
  };
  const leaderOf = (jointId) => {
    if (!parent) {
      parent = new Map();
      for (const [a, b] of links) { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(rb, ra); }
    }
    return find(jointId);
  };

  return { links, partnersOf, clusterOf, leaderOf };
}
