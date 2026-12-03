# Test suite audit (task 1114)

Report only: no app code and no test was changed by this task. Owner, 2026-12-03: "Consider a refactoring pass, if that helps to lower
number of tests" -> "yes but making sure everything is locked in before stopping testing logic in browser".

## In plain words (for the owner)

**Where the merge time goes.** A merge gate takes 24 min (median of 128 merge-gate runs in the logs; middle half 22.5 to 27 min).
About a third of all gate time was spent on **re-runs**: 41 of the 128 runs were not the task's last run, 1080 of 3454 gate-minutes.
61 % of the runs were red. 19 test files failed in the gates of 3 or more *different* tasks (they fail for reasons unrelated to the
task); 23 red runs failed on nothing but those files (611 min). 88 of the 254 file failures came at 85 s or more, at the 90 s per-file limit (a hang).
**Fixing the flaky files is the biggest single saving: about 4 to 7 min per merged task, with zero loss of checking.**

**Why almost every change runs ~480 browser tests.** The files changed most often are the shared Design tab: the renderer, the input
manager, the solver, the constraints (`packages/ui/svg-renderer.js` changed in 18 of the last 80 merges). Every app loads them, so every
browser test that opens any app really does depend on them. That is the North Star working as intended (one Design tab everywhere), not
a defect. Splitting a widely imported file (e.g. `param-hints.js` into per-area tables) would **not** narrow anything: a test that opens
Shaper loads every Shaper module, whichever file a label table sits in. Replaying the last 80 merges through the gate's own graph code,
with both graph fixes below, the picked browser tests go from 408 to 378 on average: about **1 min less per merge**. Worth doing
(cheap, safe), but it is not the big lever.

**Two real graph bugs** (fix them anyway): (1) `packages/core/origin-rules.js` names four node test files and a Shaper file as "evidence"
strings; the gate reads every quoted file name as a dependency, so every core file appears to pull in all four apps. (2) 23 node
(happy-dom) tests are sorted into the browser tier because `tests/relief-op-1078.js` lazily imports a browser helper: today
`gate:quick` never runs them, so a seat iterating with `gate:quick` does not see those 23 tests at all.

**Moving logic tests out of the browser.** Most browser tests are flows that also check layout, touch, focus or the 3D view, and many
already have a node twin for their logic. This audit names **20 files** (8 groups) that can move to node with a full lock-in proof each:
the same values asserted, 2-3 named deliberate bugs that the browser test catches today and the node version must catch too, and both
running side by side for **5 green merges** before the browser file is deleted. Plus duplicate groups (desktop / phone / Fusion copies
of the same logic) that can shrink to one browser file per group, keeping every distinct assertion. Together: about 40 fewer browser
files, about 2 min less per merge.

**Per-file times in the gate are inflated by load.** `constraint-refusals-871-live` is 88 s in the gate's timings and 7.6 s alone. The
truly slow ones (boundary-810 52 s, offset-fusion-match-667 48 s, fillet-handle-646 46 s, noshift-813 46 s alone) are slow because of
real 3D builds, two device passes in one file, and fixed sleeps (about 1460 s of literal `sleep()` in the browser tests and helpers).

**The plan, in order:** flaky files first (biggest saving, no risk to coverage), then the two graph bugs, then the node moves and
duplicate merges in small batches with their lock-in proofs, then the slow-file speed fixes. Expected: about 8-11 min off a typical
merge gate (24 -> about 14-16 min), and about 40 fewer browser files, with every browser-only check (layout, touch, focus, pixels, 3D,
timing) kept in the browser.

---

## 0. Sources and method

All numbers below come from commands run in this worktree (`agents/test-audit-1114`, base origin/main 42091457) on 2026-12-03.
The scratch scripts and their outputs are kept LOCAL in `.evidence/1114/audit/` (not committed); the graph script is in the Appendix.

- Tiers: `node scripts/gate.cjs --list` -> **483 live, 699 quick** (my script, same functions: `live=483 quick=699`).
- Per-file seconds: the gate's own timings file `%LOCALAPPDATA%\sketch-studio-gate-timings.json` (each file's last run; snapshot copied
  to `.evidence/1114/audit/timings-snapshot.json`). Live sum **8931 s** (18.6 min at the gate's 8 live jobs); quick sum 2448 s (1.9 min at 22 jobs).
  Live per file: median 17.0 s, p90 32.3 s, p99 47.0 s, max 88.4 s; 119 files under 10 s, 171 at 10-20 s, 166 at 20-40 s, 26 at 40-60 s, 1 at 60-90 s.
- Merge-gate logs: `.evidence/1114/gate-logs/gate-*.txt` (134 files; 128 with a GATE line, 6 merge conflicts).
- The import graph: **gate.cjs's own functions** (`refsOf`, `reachable`, `classify`, `findTestFiles`, `EVERY_TEST_TRIGGERS`), loaded by
  compiling `scripts/gate.cjs` with one extra export line (Appendix). Counterfactual graphs wrap gate's `refsOf` with ONE filter; nothing
  of gate's resolution is re-implemented.
- Replay: the last 80 first-parent merges on origin/main (2026-11-26 .. 2026-12-03), changed files = `git diff --name-only M^1 M`,
  picked = gate's `affectedLive` rule (every-test trigger, else reachable), on the CURRENT tree's graph.
- The per-file sort of the 460 live files (the 23 misfiled node tests excluded) into LOGIC / SCREEN / REAL-INPUT / MIXED / PERF, as in
  docs/TEST-SORT.md (task 569), was done by four read-only Sonnet subagents. Every candidate in sections 2 and 3 was then re-read by me
  in the test file and the app code; the mutation lines were read at this base.
- Timing alone (one test at a time, foreground, browsers closed after; a merge gate of another seat held the CPU lock's main lane during
  these runs, so "alone" still had load beside it):

```
constraint-refusals-871-live  7639 ms   (gate timings file: 88.4 s)
boundary-810-live            52372 ms   (gate: 51.0 s)
footer-settings-726-live     39954 ms   (gate: 49.1 s)
noshift-813-live             45645 ms   (gate: 47.0 s)
fillet-handle-646            46489 ms   (gate: 47.0 s)
offset-fusion-match-667-live 47558 ms   (gate: 47.7 s)
shared-header-live           34314 ms   (gate: 45.8 s)
```

- Boot cost of a live test (scratch `boot-time.mjs`, one browser): `launch 410 ms`, `sketchstudio: load at 743 ms, doc-ready 801 ms`,
  `shaper: load at 301 ms, doc-ready 432 ms`, `penplotter: load at 231 ms`, `close 258 ms`. **Booting is not the cost** (about 1.5 s of a
  17 s median file); the scenarios are.

## 1. Trigger files

### 1.1 What the gate picks today

`node graph.cjs` (Appendix) inverts gate.cjs's `reachable()` over the 483 live tests. The top of the list is all ties:

```
 483  483 TRIGGER tests/helpers/cdp-browser.js
 ...  (74 tests/helpers/* files reached by live tests, each an every-test trigger: 483, whatever its graph count: from 2 to 483)
 482  482         packages/ui/app-registry.js
 482  482         packages/core/debug.js
 ...  (353 non-test source files at >= 400)
```

Histogram of the 403 non-test source files reached, by how many live tests a change to each picks (S0 = today):

| live tests picked | S0 today | S2 (origin-rules evidence not followed) |
|---|---|---|
| >= 400 | 353 | 225 |
| 300-399 | 19 | 71 |
| 200-299 | 8 | 12 |
| 100-199 | 15 | 86 |
| 10-49 | 4 | 4 |
| < 10 | 4 | 5 |

A "top 30 by count" is therefore 30 ties at 482. The useful ranking is **count x how often the file changes** (merges of the last 80
that changed it). Top 30 (file | merges that changed it | live tests picked today | after the S2 fix):

| # | file | changed in | picked now | after S2 |
|---|---|---|---|---|
| 1 | packages/ui/svg-renderer.js | 18 | 482 | 471 |
| 2 | packages/ui/input-manager.js | 14 | 482 | 469 |
| 3 | packages/core/constraints.js | 12 | 482 | 482 |
| 4 | packages/core/solver/engine.js | 12 | 482 | 482 |
| 5 | packages/core/constraint-manager.js | 10 | 482 | 482 |
| 6 | packages/core/constraint-registry.js | 10 | 482 | 482 |
| 7 | packages/core/creation-placement.js | 9 | 482 | 482 |
| 8 | packages/core/fillet.js | 9 | 482 | 471 |
| 9 | packages/core/delete-manager.js | 9 | 482 | 469 |
| 10 | packages/core/solver/definitions.js | 9 | 482 | 482 |
| 11 | apps/shaper/src/cut-panel.js | 8 | 482 | 360 |
| 12 | packages/core/shared-point.js | 8 | 482 | 471 |
| 13 | packages/ui/input-handlers/selection-tools.js | 8 | 482 | 469 |
| 14 | packages/ui/numeric-input-manager.js | 8 | 482 | 471 |
| 15 | packages/core/offset.js | 7 | 482 | 482 |
| 16 | packages/ui/design-info-panel.js | 7 | 482 | 469 |
| 17 | packages/core/constraint-verifier.js | 7 | 482 | 482 |
| 18 | packages/ui/input-handlers/slot-tool.js | 7 | 482 | 469 |
| 19 | packages/core/break.js | 6 | 482 | 471 |
| 20 | packages/core/pattern.js | 6 | 482 | 482 |
| 21 | packages/core/transform.js | 6 | 482 | 471 |
| 22 | packages/ui/fusion-glyphs.js | 6 | 482 | 471 |
| 23 | packages/ui/input-handlers/arc-tool.js | 6 | 482 | 469 |
| 24 | packages/ui/input-handlers/line-tool.js | 6 | 482 | 469 |
| 25 | packages/core/stepped-cut.js | 5 | 482 | 369 |
| 26 | apps/shaper/src/param-hints.js | 5 | 482 | 369 |
| 27 | packages/core/dimension-seams.js | 5 | 482 | 471 |
| 28 | packages/ui/geometry-labels.js | 5 | 482 | 471 |
| 29 | packages/ui/hover-manager.js | 5 | 482 | 469 |
| 30 | packages/ui/input-handlers/circle-tool.js | 5 | 482 | 469 |

Plus the every-test triggers: in the 80 merges, 12 hit one (`tests/helpers/*` 10 times, `packages/core/document.js` 2 times).

### 1.2 WHY they are imported so widely (three mechanisms, measured)

1. **The app bundle (true dependency).** A live test opens an app page; gate.cjs follows the page's `<script src>` and its imports, so
   every module an app's `main.js` reaches is in that test's closure. Shortest chain for param-hints (gate's own `refsOf`, BFS):
   `tests/about-828-live.test.js -> apps/shaper/index.html -> apps/shaper/src/main.js -> apps/shaper/src/param-hints.js`.
   Live tests per app page reached: sketchstudio 221, shaper 337, penplotter 160, trace 112 (106 tests reach all four).
   The shared Design tab (rows 1-10, 12-24, 27-30 above) is in all four apps: a change there legitimately runs everything.
   **A per-area split of such a file does not narrow anything**: the parts stay in the same app bundle. The audit's example
   ("param-hints.js: a label table every UI module imports -> per-area tables") does not hold: param-hints is reached through Shaper's
   main.js, and after S2 a change to it picks 369 = the 337 tests that open Shaper + the tests that import `tests/helpers/plan-v2.js`
   (which imports Shaper modules) or `tests/helpers/node-app.js`. Splitting it would leave 369.
2. **A false edge: `packages/core/origin-rules.js` evidence strings (fix).** gate.cjs's `FILE_LITERAL_RE` takes every quoted name of an
   existing repo file as a dependency (that is how tests reach the pages they load). `origin-rules.js` (imported by
   `loop-geometry.js` <- `profile-model.js` <- `document.js`, i.e. by everything) declares its rules' evidence as data:
   `{ file: 'tests/export-own-attrs-802-node.test.js' }`, `'tests/studio-encoding-node.test.js'`, `'tests/cam-export-786-node.test.js'`,
   `'tests/op-ticks-798-node.test.js'` (lines 144-207), `'apps/shaper/src/shaper.js'` (line 48), `'apps/shaper/samples/Untitled-2.svg'` (44).
   The node tests import `tests/helpers/node-app.js`, which imports all hosts' modules. Chain:
   `packages/core/document.js -> profile-model.js -> loop-geometry.js -> origin-rules.js -> tests/op-ticks-798-node.test.js -> tests/helpers/node-app.js -> packages/ui/project-store.js -> packages/ui/cloud/google-account.js`.
   A scan of every non-import literal edge in packages/ and apps/ (`litrefs.cjs`) finds this the ONLY documentation edge; the others are
   real loads (fonts in text-fonts.js, workers, glyph sheet, about.html). Effect (S2): Shaper-only modules 482 -> 369, SketchStudio-only
   (`apps/sketchstudio/ui/ui-manager.js`) 482 -> 244, Pen Plotter (`apps/penplotter/src/stages.js`) 482 -> 186.
   **Split / fix**: declare the evidence paths as not-a-dependency in ONE place. Two forms, owner / advisor to choose:
   (a) gate.cjs gains `DECLARED_NON_DEPS = { 'packages/core/origin-rules.js': ['tests/', 'apps/shaper/src/shaper.js', 'apps/shaper/samples/'] }`
   next to its existing `DECLARED_DEPS` (same declaration style); (b) the evidence table moves to a data file origin-rules.js does not
   import at run time (the 803 test reads it). (a) is smaller and keeps the evidence next to the rule.
3. **The `tests/helpers/` every-test trigger (narrow it).** `EVERY_TEST_TRIGGERS` includes `/^tests\/helpers\//`: a change to ANY of the
   74 helpers the live tests reach runs all 483, although the graph already follows helper imports (graph counts of helpers range from 2 to 483, e.g.
   `tests/helpers/vbit-tipwidth-live.js` is used by 2 files). Proposal (S3): keep as triggers only `cdp-browser.js`, `cdp-teardown.js`
   (the launcher) plus package.json / gate.cjs / shell-smoke; drop `packages/core/document.js` too (the graph reaches it from 482 anyway).
   Risk: a helper used by a test the static scan cannot see (a name built at run time). gate.cjs already has `DECLARED_DEPS` for that.
4. **Per-host test files that import a 4-host table** (minor, not proposed): 42 of 58 host-named files (e.g.
   `bezier-pick-762-sketchstudio-live` -> `helpers/bezier-pick-dom-live.js` -> `close-path-live.js` HOSTS) reach all four apps.

### 1.3 Replay of the last 80 merges (`replay.cjs`, output in `.evidence/1114/audit/replay-80-merges.txt`)

```
MERGES 80: picked avg S0=408 S2=391 S3=378; median S0=482 S2=482 S3=471
live wall min avg S0=15.8 S2=15.1 S3=14.7; sum over 80 merges S0=1262 S2=1210 S3=1173
merges hitting an S0 every-test trigger: 12 (helpers: 10, document.js: 2)
```

(live wall = the picked files' summed seconds / 8 jobs.) S2 saves 0.7 min per merge on average, S3 another 0.4 min. Single merges
gain more: task 1053 (helper-only change) 483 -> 105 picked (18.6 -> 4.1 min); task 1103 (`stepped-cut` / Shaper only) 482 -> 369.

### 1.4 What WOULD narrow a Design-tab change (not proposed now)

Only run-time knowledge of which tests execute the changed code: per-test JS coverage (CDP `Profiler.takePreciseCoverage`, function
level) collected in a full run, then "changed functions -> tests that ran them". Risk: high (a changed function's callers that a test
does not reach today can still break it; a module's top-level code runs in every test). Lock-in if ever tried: run coverage-picked and
graph-picked side by side for 20 merges and compare which real failures each catches. Not in the plan below.

### 1.5 Misfiled node tests (tier bug)

`tests/relief-op-1078.js` exports `addOnRelief` (node) and `addOnReliefLive` (browser); the latter does
`await import('./helpers/prepare-open-live.js')` (line 30), which reaches `cdp-browser.js`. gate.cjs's tier rule follows that literal
import, so every node test importing `addOnRelief` is **live**. Chains (gate's own `IMPORT_RE` / `resolveRel`):
`tests/bit-sim-1079-node.test.js -> tests/relief-op-1078.js -> tests/helpers/prepare-open-live.js -> tests/helpers/cdp-browser.js`.
23 files, 191 s: bit-copy-1085-node, bit-sim-1079-node, boundary-810-node, contour-offset-1075-node, export-sim-801-node,
fusion-body-relief-887-node, fusion-multibody-891-node, fusion-no-op-1086-node, insert-stl-841-node, level-smooth-809-node,
nested-2d-1097-node, relief-view-889-node, rough-contour-hunt-1076-b-node, rough-contour-hunt-1076-node, rough-order-1077-node,
roughing-contour-792-node, split-files-888-node, stl-orient-808-node, stl-relief-807-node, stl-slice-790-node, stock-placement-898-node,
tool-table-842-node, top-margin-1089-node.
Effects today: they hold browser-tier slots (8 jobs instead of 22), are picked only by the graph, and **`gate:quick` does not run them**.
Fix: `addOnReliefLive` moves to its own file (e.g. `tests/helpers/relief-op-1078-live.js`); its callers (17 files under tests/ name
it: `grep -rln addOnReliefLive tests`, all live tests or live helpers) import it from there. Lock-in: `node scripts/gate.cjs --list` shows the 23 as `quick`, each
passes under `SKETCH_GATE_TIER=quick` (launchBrowser refuses there, so a hidden browser use fails loudly).

## 2. Live -> node candidates (with the owner's lock-in rule)

### 2.1 What the sort found

Most live files are flows that check logic AND something only a browser has (a layout box, a real touch, focus, the 3D view, the
download, a reload). The repo's node kit (`tests/helpers/node-app.js`, 258 test files use it) already replaced 92 -> ~27 live files once
(task 569 phase 2, docs/TEST-SORT.md, with "Bites": a behaviour broken on purpose, the node test fails, reverted). Since then the live
tier grew to 483, and many new live files got a node twin at the same time (column "existing node test" in the sort). **A node twin is
not yet a replacement**: several twins call the handler directly and skip the real entry path (example in 2.2 #1). So every candidate
below needs a NEW or EXTENDED node test that goes through the same entry path, before anything is deleted.

### 2.2 The lock-in proof (applies to every candidate)

(a) **Same values**: the node version asserts every value listed for the candidate (exact strings / counts / tolerances).
(b) **Mutations**: for each named deliberate bug, applied in a scratch commit on the conversion branch and reverted: the LIVE test
fails with it today (fail-first, its output quoted), the node version fails with it, both pass without it. If the live test does NOT
fail with a named mutation, the converter replaces that mutation by another that it does catch, or the candidate is dropped.
(c) **Side by side for N = 5 green merge gates** (both files in the gate; the live one is deleted in its own small commit after the
5th, the 5 gate log lines quoted). 5 = about one working day of merges; enough for a flaky node version to show.
(d) The BUG-ARCHIVE entries the live test guards name the node test after the move.

### 2.3 Candidates (20 files in 8 groups; gate seconds from the timings file)

**C1. `constraint-refusals-871-live` (88.4 s gate / 7.6 s alone), SketchStudio, desktop 1280 + phone 390.**
Asserts: the seeded line starts slanted (`|a.y - b.y| > 10`); H/V tool entered from the ribbon, ONE click on the line -> stored
constraints include `horizontal` or `vertical` and the line is H or V (`< 1e-3`); Midpoint tool: an arc first -> 0 notices; then a line ->
>= 1 notice. Why no browser: all reads are the stored document and the notice container; the click is a hit test the app does itself
(node-app dispatches the pointer events on the canvas). Existing twin `constraint-refusals-871-node.test.js` is NOT enough: it sets
`state.pendingConstraint` by hand and calls `handleConstraintPointerDown` directly (its lines 35-37). The node version must use
`app.tool('hv')`, `app.click(...)` at the line's mid point, `app.storedDoc()`, and the phone pass with `pointerType: 'touch'`.
Mutations: (1) `packages/ui/input-manager.js:1666` delete `activateConstraintTool(state, toolName);` (the ribbon / key entry arms no
pick) - the current twin would NOT catch this, the new node version must; (2) `packages/ui/input-handlers/constraint-tools.js:170`
make the H/V case `return false`; (3) `constraint-tools.js:455` replace `refuse('Midpoint takes a point and a line or an arc ...')` by
nothing (silent end). Risk: low (phone tap = pointer events in the kit; screen point from the kit's `toScreen`).

**C2. `delete-dims-709-live` (43.2 s), Pen Plotter, mouse + touch.**
Asserts: labels d1 '60..', d2 '45..', d3 '50..' on canvas; delete L by A (end point + Delete: nothing goes, no undo step, rows
['d1','d2','d3'], hint contains 'Select the line to delete it, or the corner mark to separate.'), B (footer red X: one undo step), C (tap
picks L); after delete: no d1 / d2 label, d3 stays, Parameters rows ['d3'], named constraints ['d3']; one Ctrl+Z / footer Undo brings
['d1','d2','d3'] in ONE step; D: `d3 = d1 - 10 mm` stored as `'d1 - 10 mm'`, after deleting L `parameters` =
`[{ name: 'd1', unit: 'mm', expression: '60 mm', comment: 'dimension deleted', deletedDimension: true }]`, row
`{ user: true, value: '60', expression: '60 mm', comment: 'dimension deleted', error: false }`, sketch rows ['d3'], one undo step, undone ->
`[]`. Why no browser: state, labels and `buildParameterRows` rows; the footer, menu and keys are the app's own handlers, mounted by the kit.
Twin `delete-dims-709.test.js` sweeps the dimension kinds through the Delete key only; the node version must add the footer button
(`app.press('#btn-delete-selection')`), the context-menu Delete and the point tap.
Mutations: (1) `packages/ui/app-footer.js:204` delete `handleDelete(v.state);` (footer X does nothing); (2) `packages/core/parameters.js:543`
drop the `state.parameters.push(...)` (no kept value); (3) `packages/core/delete-manager.js:265` make `curvePoints` `[]` (the point
rule off: the end point deletes the line). Risk: low.

**C3. `offset-fusion-match-667-live` (47.7 s gate / 47.6 s alone), Pen Plotter, mouse + touch.**
Asserts: source rectangle 4 sides; tool 'offset' then OK -> 'select'; 1 offset constraint, value 8, not `dimensioned: false`, its label
drawn; after deleting the dimension: still 1 offset constraint, `dimensioned === false`, its label gone, label count -1; dragging the copy
outward makes d > 10; inward refuses d <= 0; re-adding a dimension restores the driving value; undo / redo. Why no browser: state,
label presence in the SVG, drag through the kit. Twin `offset-fusion-match-667.test.js` exists (272 lines).
Mutations: (1) `packages/core/offset.js:811` `deleteInPlace: () => false` (deleting the dimension deletes the whole relation);
(2) `packages/core/offset.js:422` remove `c.dimensioned = false;`; (3) `packages/core/offset.js:702`
`validScalar: (v) => Number.isFinite(v)` (drop `&& v > 0`: an inward drag can take d through 0). Risk: medium (touch long-press path:
the kit's `pause()` must give the hold).

**C4. `delete-point-rule-1044-live` (36.8 s), SketchStudio, mouse + touch.**
Asserts: the line drawn (1 shape); for footer red X (enabled for the selected end) and right-click / touch-hold menu Delete: the line END
+ Delete deletes nothing and the toast includes `CURVE_HINT`; the origin: red X enabled, nothing deleted, `ORIGIN_HINT`
("The origin can't be deleted."); the line selected + red X deletes it (0 shapes) and no hint. Twin `delete-point-rule-1044-node.test.js`.
Mutations: (1) `packages/core/delete-manager.js:286` change the returned hint text; (2) `delete-manager.js:345` `return planDeletes(plan);`
(drop `|| plan.curvePoints.length > 0`: the red X greys out for an end point); (3) `packages/ui/context-menu.js:239` the `geo-delete`
row's `onSelect` to a no-op. Risk: low.

**C5. `pocket-clearing-745-lists-live` (31.1 s) + `pocket-loop-750-live` (32.6 s), Shaper desktop.**
Asserts (lists): 3 operations; one row matching `^Pocket \(spiral\) · .* \| 1 region · spiral, \d+ turns in 1 line \+ wall$`; two
matching `... \+ wall: one closed loop$`. (loop, per pattern linked / raster / morphed): Loop on stored; note matches
`\+ wall: one closed loop, stepover`; no marker; download = `[['online', '6.000 mm', 'closed'], ['inside', '6.000 mm', 'closed'],
['guide', undefined, 'open']]` (sorted), every online path closed (first point == last); Loop off: `[['online', false], ['inside', true],
['guide', false]]`. Why no browser: `app.prepare` (the kit's Prepare stage), the op list rows and the export payload are module data;
screenshots are written only. Twins: pocket-clearing-745-node, pocket-clearing-750-node, pocket-spiral-loop-850-node,
pocket-raster-loop-835-node (they assert "one closed loop" texts already).
Mutations: (1) `apps/shaper/src/cut-plan.js:680` 'one closed loop' -> 'one loop'; (2) `cut-plan.js:677` drop the
`in ${plural(sum.lines, 'line', 'lines')}` part; (3) the quick flow re-using the open operation instead of making a NEW one (the S2 rule,
`apps/shaper/src/op-list.js` / prepare toolbar: the converter names the line; the lists file asserts 3 operations). Risk: medium (the
card's tooltip / popover checks stay in `pocket-clearing-745-live`, which is NOT a candidate: it asserts a popover box).

**C6. `circle-session-1034-live` (34.0 s), desktop + phone.**
Asserts: per case one circle; typed 12 via Enter and via the tapped box: the preview radius mid-draw == the built radius (`< 1e-6`);
the documents of a group are identical; typed: radius 6 and a `distance` constraint `isDiameter` value 12; untyped: b on the circle
(`pointOnLine` naming the circle). Twin `circle-session-1034-node.test.js` (step log).
Mutations: (1) `packages/ui/input-handlers/circle-tool.js:15` `/ 2` -> `/ 1`; (2) `circle-tool.js:34` delete the `addConstraint(...)`
(no diameter dimension); (3) `circle-tool.js:38` delete the rim's `applyLockedSnap(...)` (no point-on-circle). Risk: low.

**C7. `rough-contour-sim-1076-*-live`, 13 of the 14 files (about 216 s; `-scribble-` stays: it asserts an SVG `getBBox`).**
Asserts: the run's operation labels (`['Roughing','Contour']`, `['Roughing']` for hole / wave), and `labelAt` strings:
dome mid `/^Operation 1 of 2 · Roughing · level \d+ of 19$/`, end `Operation 2 of 2 · Contour · level 80 of 80`; dome-label
`/Roughing · level 19 of 19$/` (BUG-693); bowl `level N of 12` / `level 47 of 47`; islands `/level 48 of 48$/` (BUG-696); rib
`Contour · level 2 of 2`; steepwall `level \d+ of 26`; circle `/^Operation \d of 2 · Outside$/`. Why no browser: the labels come from
`apps/shaper/src/cut-timeline.js` `buildTimeline` / `labelAt` over the derived plan; the 3D frames are screenshots for the owner, never
asserted. Node route: the STL from `tests/helpers/rough-contour-hunt.js PARTS`, imported as in `rough-contour-hunt-1076-node`, the
plan set as `setPlan` does, then `buildTimeline` + `labelAt` (export-sim-801-node already does this for a dome, its section 3b).
Mutations: (1) `apps/shaper/src/cut-timeline.js:147` `of ${s.level.n}` -> `of ${s.level.n - 1}`; (2) same line `s.level.k` ->
`s.level.k - 1` (BUG-693's last-level label); (3) `cut-timeline.js:69` append `.reverse()` to `cutting` (Contour before Roughing).
Risk: medium: the owner asked for these screenshots (task 1076); the shots must keep a home: the helper header already names "the
untracked evidence script of the owner's panel" - keep that script for screenshots, outside the gate.

**C8. not candidates (checked, kept live):** `shortcuts-740-shaper/-sketchstudio` (LOGIC by the sort, but they assert `elementFromPoint`
hits); `pocket-clearing-745-live` (popover box); `scribble`; every PERF file; every SCREEN file; the Trace-only flows (Trace is not a
kit host: `groups-trace-*`, `bezier-pick-762-trace`, `sketch-import`, `trace-projects`, `shared-tabs-684-trace`).
**Probable candidates NOT given a lock-in here (mutations not named in this audit, so NOT candidates yet):** the remaining LOGIC files
with a node twin per the sort, among them arc-session-1039 x3 (85 s), typed-sizes-782 (32 s), split-shared-point-1041 (32 s),
offset-negative-690 (32 s), template-errors-703 (34 s), dim-box-outside-press-723 (44.5 s, no twin), pattern-params-694 x2 (53 s),
live-box-names-876 x2 (56 s), dim-ref-click-866 x2 (50 s), dimension-held-by-1067 (28 s), groups-*-desktop-756 for the 3 kit hosts
(60 s). A follow-up sort task can give each its proof the same way.

Total C1-C7: 20 files, about 530 s of gate file time (about 1.1 min of live wall per full merge at 8 jobs).

## 3. Duplicates / overlaps

Same lock-in rule: the merged suite keeps every DISTINCT assertion (listed), each listed mutation fails the merged suite, 5 green merges
side by side, then the removed files go. Seconds = gate timings.

| group | files, s | shared assertions | distinct assertions to keep | proposal | files saved |
|---|---|---|---|---|---|
| param-hints-770 Fusion copies | 5, 76 s (of 15, 296 s) | every hint text = the table entry, 0 px move, leaves on out / press / Esc (same `hintsPhase`) | Fusion: `the drafted pocket offers Roughing` (hints-live.js:151); the Fusion page boots (`?host=fusion`) | keep `-fusion-menus-live` only; drop -fusion-depth / -export / -menus2 / -rows | 4, ~61 s |
| pocket-clearing-745 phone trio | 3, 101 s | card / lists / export phases in inches = desktop phases in mm | 40 px touch rows, popover inside 390 px, no sideways scroll (`scrollWidth`), the inch values | one phone file: setup + the three layout checks + one inch value per phase; the inch logic to node (pocket-clearing-745-node) | 2, ~70 s |
| pocket-loop-750 phone pair | 2, 53 s | loopPhase per pattern | no sideways scroll | one phone file running Spiral only + the scroll check | 1, ~25 s |
| groups-756 desktop | 4, 78 s | hover lights 41, click 41, drag same vector, dblclick enters, menu ids | Trace edit tab (not a kit host) | SketchStudio / Shaper / Pen Plotter desktop to node (twins groups-commands-756-node, import-groups-751-node); keep `groups-trace-desktop` | 3, ~59 s |
| text-845 | 6, 72 s | letters, loops/holes [5,1], Pocket on the o, export 2 subpaths, reload keeps keys | phone: box docks top full width, 44 px; studio: F8, box within 40 px of press | one desktop file over the 3 hosts (one browser, three navigations) + one phone file | 4, ~35 s |
| transform-753 hosts | 4, 83 s | hover box, handles, corner drag ratio 1.25, rotate, padlocks | phone: 44 px handles, second finger puts back | one desktop host (shared box code) + one phone host | 2, ~41 s |
| op-ticks-798 | 2, 56 s | ticks, undo/redo, Export line, download = full minus Outside | phone: 44 px boxes, no sideways scroll; desktop: hand-check files | logic is in op-ticks-798-node; phone keeps its 2 layout checks, desktop keeps the hand-check files | 0 files, ~25 s |
| active-sketch 659 / 660 / 675 | 3, 59 s | active-sketch curve wins; other-sketch-only gives ONE warning, no undo step | 659: Trim; 675: hover pick | one file (Pen Plotter, mouse + touch) | 2, ~35 s |
| export-sim-801 perf | 3, 98 s | same wave / raster scenes, same `measureRun` | rebuilds > 0; scrub 0.3 -> 0.6 -> 0.3 same wood key / triangles; at 1 the wood == part triangles | one perf file, three measures, one boot | 2, ~45 s |

Kept as they are (looked like duplicates, are not): ribbon-sections 12 files (each host lays out its own tool set; SCREEN);
document-tabs-browser-737 4 files (pixels per stage); rect-menu 3 viewports (SCREEN); phone-landscape 4 hosts (SCREEN).

Total section 3: about 20 files, about 400 s.

## 4. Slowest 30 live tests and why

The logs keep only each run's 15 slowest, so a file appears there mostly when it hung or ran under heavy load: only
`parameters-window-clamp-live` (median 90.5 s over 4 logs, it hits the limit: 7 failures) and `boundary-810-live` (74.1 s over 2) have
2+ appearances. The list is therefore the timings file (last run), with my alone timing where measured.

| # | file | gate s | alone s | why slow | speed fix (same checks) |
|---|---|---|---|---|---|
| 1 | constraint-refusals-871-live | 88.4 | 7.6 | load only (2 boots, 740 ms sleeps) | none needed; C1 moves it to node |
| 2 | boundary-810-live | 51.0 | 52.4 | 2 devices x 2 full 3D relief builds (`REVIEW_BUILT`, 60 s caps), 2 navigations | phone pass checks layout only: reuse the desktop pass's build, or one browser with a viewport switch |
| 3 | footer-settings-726-live | 49.1 | 40.0 | ~8 browser boots (4 hosts x sizes), 11 s sleeps | one browser, `Emulation.setDeviceMetricsOverride` per size |
| 4 | offset-fusion-match-667-live | 47.7 | 47.6 | 2 boots, 14.9 s sleeps (250 ms per tap / key) | wait on state instead of fixed sleeps; C3 |
| 5 | fillet-handle-646 | 47.0 | 46.5 | 28 sleeps = 20.6 s, 2 boots | `waitFor` the box / preview value |
| 6 | noshift-813-live | 47.0 | 45.6 | layout probe after every change, 2 boots | probe once per row change, not per frame |
| 7 | bit-copy-1085-phone-live | 46.5 | - | 3D height-grid build + 10 s sleeps | the 3D check in the desktop file only |
| 8 | design-browser-desktop-live | 45.9 | - | 7 navigations (reload persistence) | one reload, not seven |
| 9 | shared-header-live | 45.8 | 34.3 | 4 hosts x widths, drags | one browser per host, viewport switch |
| 10 | feedback-830-live | 44.8 | - | built site + 4+ phases, 13.7 s sleeps | phases share one boot |
| 11 | op-list-743-live | 44.5 | - | hold / swipe timing, 2 boots | - (REAL-INPUT) |
| 12 | dim-box-outside-press-723-live | 44.5 | - | 23 sleeps, 2 input kinds | state waits |
| 13 | templates-672-live | 44.4 | - | template previews, phone fit | - |
| 14 | inch-fractions-728-live | 44.1 | - | 2 boots, reloads | - |
| 15 | fusion-part-1092-live | 44.1 | - | 21.9 s fixed sleeps waiting out the 2 s send throttle | inject the throttle clock (the module's own seam) |
| 16 | landscape-card-1098-live | 43.7 | - | 4 viewports x boots | one browser, viewport switch |
| 17 | delete-dims-709-live | 43.2 | - | 20 sleeps, 2 input kinds | C2 |
| 18 | split-files-888-live | 43.1 | - | zip export, built panel, 15 s sleeps | - |
| 19 | dim-box-place-723-live | 42.8 | - | 18 sleeps | state waits |
| 20 | opfirst-ui-s2-live | 42.2 | - | full Prepare flow + probes | - |
| 21 | templates-674-desktop-live | 41.2 | - | every corner picker box | - |
| 22 | export-sim-801-live | 41.0 | - | real-time play (4 frames 1 s apart), WebGL | - (timing is the check) |
| 23 | import-groups-751-b-live | 41.0 | - | helper 22.6 s sleeps (58 calls) | state waits in import-groups-751-live.js |
| 24 | pocket-clearing-745-phone-export-live | 40.9 | - | full setup + 3D build | section 3 |
| 25 | shaper-phone-705-live | 40.9 | - | 3 viewports | viewport switch |
| 26 | rough-order-1077-desktop-live | 40.8 | - | STL import + 3D sim scrub | - |
| 27 | mesh-touch-1101-live | 40.8 | - | 5 viewports x boots | one browser |
| 28 | shaperhub-keep-884-live | 39.9 | - | 6.8 s sleeps, fake hub | - |
| 29 | export-sim-801-perf-wave-passes-live | 39.3 | - | measureRun 8+5+5 s by design | section 3 (one perf file) |
| 30 | shortcuts-740-shaper-live | 38.3 | - | helper 12.4 s sleeps (15 calls) | state waits |

General: literal `sleep(ms)` in the 483 live files: 2657 calls, 1178 s (an upper bound: `Promise.race([x, sleep(8000)])` caps are counted);
in tests/helpers: 286 s (counted once; helpers serve several files). The kit's `waitFor` already exists; most sleeps follow a tap or key
(250-300 ms) where a `waitFor` on the state would do.

## 5. Ranked plan (small tasks, one at a time)

Minutes = expected merge-gate minutes saved per merge (or per task, for flakes), from the numbers above.

| rank | task | saves | risk | lock-in proof |
|---|---|---|---|---|
| 1 | **Flaky files, batch 1**: the 19 files that failed in 3+ tasks' gates (body-drag-no-snap-1032 8 tasks, op-paths-817 6, parameters-window-clamp 6 (90 s hangs), ui-fixes-774 5, fav-templates-692 4 (hangs), trace-ribbon-colour 3, bezier-loops-761-shaper, clipboard-live-shaper, close-path-760-penplotter-trace, opfirst-relief, save-as-local-759, rect-menu-landscape, pocket-loop-750 + the since-split shortcuts-740 / arc-session-1039 / pattern-params-694 / shaperhub-remember-886); find each cause, fix in ONE place | ~4-7 min per merged task (611 min of red runs failed only on these over 87 tasks) | low (no check removed) | each fixed file passes 20 runs in a row under load (`for i in 1..20`, beside a gate) and its fail-cause quoted; BUG-ARCHIVE entry per cause |
| 2 | **Tier bug**: split `addOnReliefLive` out of `tests/relief-op-1078.js` | ~0.3 min; and gate:quick covers 23 more tests | low | `--list` shows the 23 as quick; each passes with `SKETCH_GATE_TIER=quick` |
| 3 | **origin-rules evidence edge** (`DECLARED_NON_DEPS` in gate.cjs) | ~0.7 min avg (replay) | low | `--plan` on a Shaper-only change: 482 -> 369 picked; a test in gate.cjs's own suite for the rule; replay of the 80 merges attached |
| 4 | **C1-C4** to node (871, 709, 667, 1044) | ~0.5 min | low | 2.2 (a)-(d) per file |
| 5 | **Duplicates batch A**: param-hints Fusion copies, active-sketch trio, export-sim perf trio | ~0.3 min, 8 files | low | section 3 rule |
| 6 | **Speed fixes batch A**: footer-settings-726, landscape-card-1098, mesh-touch-1101, shaper-phone-705, shared-header (one browser, viewport switch) | ~0.3 min | low | same assertions, before / after file times |
| 7 | **C5, C6** (pocket lists / loop, circle-session) | ~0.2 min | medium | 2.2 |
| 8 | **Duplicates batch B**: pocket phone files, groups-756 desktop, text-845, transform-753, op-ticks | ~0.6 min, 12 files | medium | section 3 rule |
| 9 | **C7** rough-contour-sim labels to node; the owner's shots stay in the untracked evidence script | ~0.4 min, 13 files | medium | 2.2; owner told the shots leave the gate |
| 10 | **helpers trigger narrowed** (S3) | ~0.4 min avg | medium (a helper the scan cannot see) | replay of the 80 merges; DECLARED_DEPS for any test that needs it |
| 11 | **Speed fixes batch B**: sleep -> state waits in the 10 worst sleepers | ~0.3 min | low | same assertions, before / after times |
| 12 | **LIVE_JOBS measurement** (6 vs 8 vs 10, full live tier, quiet machine, 3 runs each) | unknown | none (measure only) | GATE lines quoted |

Sum of 1-11: about 8-11 min per merge (24 -> about 14-16 min median), about 40 fewer live files; every SCREEN / REAL-INPUT / PERF
assertion stays in the browser.

## Appendix: the graph script (gate.cjs's own functions)

```js
// graph.cjs <worktree>: reuse scripts/gate.cjs's OWN graph functions by compiling its source with an extra export line.
const fs = require('fs'), path = require('path'), Module = require('module');
const WT = process.argv[2];
const gatePath = path.join(WT, 'scripts', 'gate.cjs');
const src = fs.readFileSync(gatePath, 'utf8').replace(/^#!.*\n/, '') +
  '\nmodule.exports.__audit = { reachable, refsOf, classify, findTestFiles, EVERY_TEST_TRIGGERS, DECLARED_DEPS, isExclusive };\n';
const m = new Module(gatePath, null); m.filename = gatePath; m.paths = Module._nodeModulePaths(path.dirname(gatePath));
m._compile(src, gatePath);
const A = m.exports.__audit;
const live = A.classify(A.findTestFiles()).live;
const count = {};
for (const f of live) for (const r of A.reachable(f)) (count[r] ||= []).push(f);
// count[file].length = how many live tests a change to `file` picks (an EVERY_TEST_TRIGGERS match picks all)
```

The counterfactual S2 renames gate's `function refsOf(` to `refsOfOrig(` in the compiled source and adds
`function refsOf(file) { const s = refsOfOrig(file); if (file === 'packages/core/origin-rules.js') for (const r of [...s]) if (r !== 'packages/core/path-d.js') s.delete(r); return s; }`
(function declarations are hoisted, so gate's `reachable` calls the wrapper). S3 = S2 + the trigger list in 1.2 #3.
