// tests/rough-contour-hunt-1076-node.test.js — TASK 1076: a BUG HUNT on Shaper's ROUGHING and CONTOUR (owner 2026-11-30: "make more tests with roughing and
// contour, find bugs"). Synthetic parts (tests/helpers/rough-contour-hunt.js PARTS, the wave relief, the relief terrain, the Fusion slope fixtures, a drawn
// circle; never an owner's file) go through the Shaper node page (tests/helpers/node-app.js): Open STL, the part's Roughing record, its Contour, the export,
// the simulation's timeline and 3D schedule (apps/shaper/src/cut-timeline.js), the Review's carve (#core/relief-model buildRelief). Each check is one
// part x setting x invariant of the task:
//   a  no path cuts past the design surface: THE FILE's carve (rough-contour-hunt.js fileCarveRaster: every derived cut, exact offsets, each bit by its own
//      profile: TASK 1082 places a ball nose / V-bit nearer the wall than its end mill cylinder, so the end mill reading is no longer an upper bound) against
//      the MESH itself (designRaster), a cut boundary within FILE_XY_TOL_MM of the true wall forgiven (the slicer's documented 0.05 mm simplify + the 0.1 mm
//      grid's half cell + Smoothing's 0.05 mm)
//   b  every spot a pocket at a roughing depth can reach IS cleared (idealRoughing from the mesh, an independent model of the pocket rule)
//   bit every written element leaves the bit's centre some room (an element the bit cannot enter is a path the Origin cannot cut)
//   c  the depths: every level a step multiple or the part's depth, the deepest = the part's depth; the slicer has a section at every step depth
//   e  Terraces and Nested clear the same wood (within the boundary noise); Smoothing; Split into files keeps every element once; inches
//   f  cutting order: never a deeper pass before a shallower one over the same spot, in one operation
//   g  the simulation: "level k of N" labels number the file's levels 1..N; the wood at the end of the timeline = the finished part; stepping back gives the
//      same wood; the ball-nose Contour's finish within the end mill's (the scallop)
//   d  TASK 1082: an end mill Contour cuts the paths of before 1082, except where they entered the level's material; Smoothing 0.5 never past the surface
// Every check that FAILS today is a named entry of KNOWN (BUG id in docs/BUG-ARCHIVE.md): it runs, it is EXPECTED to fail, and the test fails loudly when it
// passes (delete the entry with the fix). Tests and evidence only: no app code is changed by task 1076.
import { runHunt } from './helpers/rough-contour-hunt-node.js';

// part A (TASK 1138: the dome's settings, the Fusion slope and the drawn circle in -e-node; parts B, C, D in -b-, -c-, -d-node)
const failures = await runHunt({ title: 'rough-contour-hunt-1076-node', parts: ['dome', 'bowl', 'steepWall'] }); // TASK 1138: the thin rib, the two islands and the extras in tests/rough-contour-hunt-1076-e-node.test.js (B, C, D: the other parts)
if (failures) process.exit(1);
