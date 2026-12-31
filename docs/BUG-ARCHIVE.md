# Bug Archive, BUG-134 (11-26), BUG-135 (11-26)

An archive of bugs reported by the owner and bugs found by the advisor or worker seats during live Fusion checks, merge-gate checks, and code reviews (Sketch-Studio and its paired `shaper-addin`).

## Rule for adding to this archive

1. **Report day:** Every owner-reported bug — and every bug found by the advisor or a worker during live checks, merge gates, or reviews — gets one `BUG-NNN` entry the day it is reported, with `Status: open` (and `unknown` for any uninvestigated field).
2. **Fix day:** The fixing task updates its entry in the same commit: `Cause`, `Task id(s)`, `Fix merge sha`, `Guarding test file(s)`, and `Status` (`fixed`, `parked`, or `not reproduced`), and appends a `History` step if status changed over time.
3. **Evolution & links:** Keep `Related`, `Regression of`, and `Led to` updated so recurring patterns and fix chains stay visible; never rewrite old entries' facts — append corrections as `History` (git history tracks every revision).
4. **Re-reports:** A repeat report of the same bug links back to the original `BUG-NNN` entry (`Regression of` / `History`) instead of creating a duplicate.
5. **Audit-only findings:** Systematic audit findings belong in their audit documents (linked under [Audits](#audits)), not copied here unless independently reported by the owner or hit in live/gate use.

---

## Entries (oldest first)

### BUG-001
- **Date / turn:** 2026-11-14 (advisor log line 1; pre-turn 1521; merge date from git log)
- **Reported by:** owner (with race found by worker 635)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (website, Google Drive)
- **Owner's words:** unknown (not quoted verbatim in log; advisor log summary: `renaming a design ("bromont") does not rename the Drive file: Drive still shows Untitled.sketch.json and the JSON "name" is "Untitled". Owner screenshots: scratchpad/owner-rename-menu.png, owner-rename-drive.png.`)
- **What was wrong:** Renaming a Drive design left the file named `Untitled.sketch.json` (on the pre-624 build), and on current main renaming during a pending or in-flight autosave could overwrite the renamed file with stale/empty drawing data.
- **Cause:** `store.rename` ran without the per-design `withLock` serialization used by the autosave writer.
- **Task id(s):** `635`
- **Fix merge sha:** `99ecf4e2`
- **Guarding test file(s):** `tests/drive-rename.test.js`, `tests/drive-rename-live.test.js`
- **Status:** fixed
- **Family:** `sync`
- **Related:** BUG-002, BUG-036
- **Led to:** BUG-002 (task 639 moveDesign lock)
- **History:** reported pre-1521 (pre-624 build symptom) -> 635 fixed autosave lock 2026-11-14 -> test flaked until 899 (BUG-087) 2026-11-25

### BUG-002
- **Date / turn:** 2026-11-14 (advisor log line 3; turn ~1515-1521)
- **Reported by:** advisor
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (website, Google Drive)
- **Report:** `"store.moveDesign runs outside the per-design write lock, the same race 635 fixed in rename (a move during a pending autosave can drop the drawing)."`
- **What was wrong:** Moving a Drive design to another project folder during a pending autosave could drop the latest drawing changes.
- **Cause:** `store.moveDesign` ran outside the per-design `withLock` write lock.
- **Task id(s):** `639`
- **Fix merge sha:** `8d5485f1`
- **Guarding test file(s):** `tests/drive-move-autosave.test.js`
- **Status:** fixed
- **Family:** `sync`
- **Related:** BUG-001, BUG-036

### BUG-003
- **Date / turn:** 2026-11-14 (advisor log line 5; turn ~1515-1521)
- **Reported by:** advisor
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (website)
- **Report:** `"mobile-drawer.js:86 and style-panel.js:337 close only on outside click, not on a press on a disabled control (same bug 619 fixed in the Rect popover)."`
- **What was wrong:** Pressing on a disabled control outside the mobile drawer or Style/Settings panel did not close the panel.
- **Cause:** `mobile-drawer.js` and `style-panel.js` listened only to `click` (which browsers suppress on disabled buttons) instead of an outside-press helper on `pointerdown`.
- **Task id(s):** `640`
- **Fix merge sha:** `d0a4cc48`
- **Guarding test file(s):** `tests/outside-press-live.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-027, BUG-042

### BUG-004
- **Date / turn:** 2026-11-15 (turn 1679, turn 1684)
- **Reported by:** advisor
- **App(s) & host:** Test harness (Windows local environment / Edge CDP runner)
- **Report:** `"batch gate 669+668 RED = DISK FULL (C: 0.1 GB free): 1422 leaked sk-test-* browser profiles in %LOCALAPPDATA%\\Temp (~47 GB, since Nov 7)."` / `"Temp = 680 GB: scoped_dir* 486 GB ..., loose GUID *.tmp 142 GB ..."`
- **What was wrong:** Fresh-profile headless Edge test launches downloaded components into `Temp` (`scoped_dir*`, `*.tmp`) and left leaked `sk-test-*` browser profiles on failures, filling `C:` (~680 GB).
- **Cause:** `tests/helpers/cdp-browser.js` launched Edge without component-disable flags and did not reliably remove its temporary profile directory on crash/close.
- **Task id(s):** `671`
- **Fix merge sha:** `19723091`
- **Guarding test file(s):** `tests/cdp-launch-cleanup-live.test.js`, `tests/gate-profile-sweep.test.js`
- **Status:** fixed
- **Family:** `flaky-test`
- **Related:** BUG-011, BUG-068, BUG-087
- **Led to:** BUG-068 (task 860 teardown retry timeout)

### BUG-005
- **Date / turn:** 2026-11-15 (turns 1688-1689; follow-up in 680)
- **Reported by:** owner (with 680 follow-up found by worker 680)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (website templates / Design)
- **Owner's words:** unknown (not quoted verbatim in log; advisor log summary: `OWNER box-frame screenshots -> reproduced: shrinking box-frame overall length (1500->1200/900/591) FOLDS the top end board above the top edge` / `OWNER turn 1689: confirms top board ends OUTSIDE the sides after shrink.`)
- **What was wrong:** Shrinking the `Box frame` template's overall length caused the top end board to flip/fold above the top edge instead of staying inside the frame.
- **Cause:** Task 669 used unsigned `equal-lengths` constraints (fixed with signed H/V dims in 670), and when rebuilt via tool-ops in 680 `detectDimMode` created aligned dimensions instead of H/V on level/plumb pairs.
- **Task id(s):** `670`, `680`
- **Fix merge sha:** `ad0e0088` (670), `dd5f8adc` (680)
- **Guarding test file(s):** `tests/template-params-670.test.js`, `tests/template-recipes-680.test.js`
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-018, BUG-046
- **Regression of:** BUG-005 (re-exposed in 680 tool-ops rebuild after 670 fix)
- **History:** reported 2026-11-15 -> fixed 670 2026-11-15 -> folded again in 680 tool-ops -> fixed 680 2026-11-15

### BUG-006
- **Date / turn:** 2026-11-15 (turn 1703)
- **Reported by:** owner
- **App(s) & host:** SketchStudio (website, phone landscape `844x390`)
- **Owner's words:** unknown (not quoted verbatim in log; advisor log summary: `OWNER turn 1703: phone landscape screenshot - floating footer (undo/redo/clear/delete/recenter) straddles canvas bottom edge (844x390: canvas bottom 373, buttons 346..390).`)
- **What was wrong:** In phone landscape, the floating footer buttons straddled and extended past the bottom edge of SketchStudio's canvas frame.
- **Cause:** SketchStudio's canvas ends 17 px above the viewport bottom (padding + border), while `.sk-footer` was pinned at `bottom: 0` instead of inside the canvas frame inset (`--sk-canvas-edge` + `--sk-canvas-inset`).
- **Task id(s):** `676`
- **Fix merge sha:** `6083829e`
- **Guarding test file(s):** `tests/phone-landscape-sketchstudio-live.test.js` (via `tests/helpers/phone-landscape.js`)
- **Status:** fixed
- **Family:** `layout-overlap`
- **Related:** BUG-020, BUG-055

### BUG-007
- **Date / turn:** 2026-11-15 (turn 1732)
- **Reported by:** owner
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (website templates / Design)
- **Owner's words:** unknown (not quoted verbatim in log; advisor log summary: `OWNER turn 1732: template dims too close to the outline (rounded rectangle screenshot) -> 672 ADDITION 2: one offset rule in the template dim helper`)
- **What was wrong:** Template dimensions sat too close to (or overlapped) the template outline in the rounded rectangle and other templates.
- **Cause:** Template dimension placement did not compute a size-proportional outward offset or step stacked dimensions clear of the outline.
- **Task id(s):** `672`
- **Fix merge sha:** `def2e277`
- **Guarding test file(s):** `tests/templates-672.test.js`, `tests/templates-672-live.test.js`
- **Status:** fixed
- **Family:** `layout-overlap`
- **Related:** BUG-026, BUG-070

### BUG-008
- **Date / turn:** 2026-11-15 (turn ~1749, during 679)
- **Reported by:** worker (`679`)
- **App(s) & host:** Core solver / SketchStudio, Shaper, Pen Plotter, Trace (website)
- **Report:** `"Hidden bug found: chained joints.set wrappers stamped entities with newest state's sketch (fixed by separate stores)."`
- **What was wrong:** Multiple `createEngine` / `createSketchState` instances chained module-level store wrappers, causing `joints.set` to stamp entities with the newest state's active sketch id.
- **Cause:** `constraint-solver.js` held a module-level engine store shared across `createEngine` calls.
- **Task id(s):** `679`
- **Fix merge sha:** `b74b6737`
- **Guarding test file(s):** `tests/engine-store-isolated.test.js`, `tests/engine-store-isolated-live.test.js`
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-005, BUG-059

### BUG-009
- **Date / turn:** 2026-11-15 (turn 1752, during 675)
- **Reported by:** worker (`675`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (website, Design)
- **Report:** `"hover narrowed to active sketch for offset/mirror/fillet/trim/break (click picks were already fine)"`
- **What was wrong:** Hovering in Offset, Mirror, Fillet, Trim, or Break highlighted another visible sketch's nearer curve over an active-sketch curve even though those tools only act on the active sketch.
- **Cause:** `updateHover` in `packages/ui/hover-manager.js` ran `pickScene` without `activeSketchScene` narrowing for `ACTIVE_SKETCH_HOVER_TOOLS`.
- **Task id(s):** `675`
- **Fix merge sha:** `8701c3e2`
- **Guarding test file(s):** `tests/active-sketch-pick-675-node.test.js`, `tests/active-sketch-pick-675-live.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-010, BUG-053

### BUG-010
- **Date / turn:** 2026-11-15 (turn 1752)
- **Reported by:** worker (`675`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (website, Design)
- **Report:** `"NEW BUG -> backlog 682: Line tool start click ~3.6 px off a joint aborts the line (line-tool.js:358 movedSinceStart vs snapped startPt)."`
- **What was wrong:** Starting a line by clicking within the snap radius (~3.6 px) of an existing joint aborted the line on release instead of starting from that joint.
- **Cause:** `movedSinceStart` compared the raw pointer position against the snapped `startPt` rather than checking screen-space pointer movement.
- **Task id(s):** `682`
- **Fix merge sha:** `6f3fefa5`
- **Guarding test file(s):** `tests/line-start-snap-click-682-node.test.js`, `tests/line-start-snap-click-682-live.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-009, BUG-073, BUG-075

### BUG-011
- **Date / turn:** 2026-11-15 to 2026-11-17 (turns 1765, 1810, 2120, 2180, 2323)
- **Reported by:** advisor
- **App(s) & host:** Test harness + Pen Plotter / Shaper (`document-buffer.js`, `notification-manager.js`)
- **Report:** `"penplotter-cosmetics.test.js:82 flake (fixed sleep(300) before reading #mixStatus -> waitFor), 3 red gates today."` / `"first canvas press after a ribbon tool click sometimes never reaches the page"` / `"FIRST-CLICK-DROPPED bug, 4th sighting"`
- **What was wrong:** The first canvas click right after picking a tool was dropped while initial IndexedDB `restore()` gated `#design-canvas` events or while a passive toast sat over the target, causing repeated merge-gate failures (`penplotter-cosmetics`, `bezier-loops-761-shaper-live`).
- **Cause:** `document-buffer.js` `gate()` silently discarded `#design-canvas` pointer events while `data-doc-ready="0"`, passive toasts intercepted clicks, and `penplotter-cosmetics.test.js` used fixed sleeps without waiting for mousemove/DOM readiness.
- **Task id(s):** `683`, `744`, `744b`, `771`
- **Fix merge sha:** `1c51403d` (683), `10b923f8` (744), `a51e9df6` (771)
- **Guarding test file(s):** `tests/penplotter-cosmetics.test.js`, `tests/first-click-771-live.test.js`
- **Status:** fixed
- **Family:** `flaky-test`
- **Related:** BUG-004, BUG-016, BUG-023, BUG-087
- **Led to:** BUG-087 (893 settledCentre toast wait)
- **History:** flaked 2026-11-15 -> waitFor in 683 2026-11-15 -> mousemove wait in 744 2026-11-16 -> step waits in 744b 2026-11-17 -> app click replay + click-through toasts in 771 2026-11-17 -> toast settle wait in 893 2026-11-25

### BUG-012
- **Date / turn:** 2026-11-15 (turn 1776)
- **Reported by:** worker (`681`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (website)
- **Report:** `"side bug: empty tab shows unsaved dot after reload"` / `"phone-rotation-live asserts desktop tab row 26 (now 33)"`
- **What was wrong:** An untouched empty document tab showed an unsaved indicator dot after page reload.
- **Cause:** `684` fixed the empty-tab dirty state when consolidating the shared `openTabsBuffer` (while `681` updated the desktop tab row height assertion).
- **Task id(s):** `681`, `684`
- **Fix merge sha:** `b2ecda4e` (681), `7bc14006` (684)
- **Guarding test file(s):** `tests/shared-tabs-684-live.test.js`
- **Status:** fixed
- **Family:** `sync`
- **Related:** BUG-014, BUG-015
- **History:** found in 681 2026-11-15 -> fixed in 684 2026-11-15

### BUG-013
- **Date / turn:** 2026-11-15 (turn 1791)
- **Reported by:** owner
- **App(s) & host:** Shaper (Fusion panel)
- **Owner's words:** unknown (not quoted verbatim in log; owner screenshot reported `palette in Fusion says 'Fusion host unavailable (window.adsk missing)'`)
- **What was wrong:** Opening the Shaper palette in Fusion displayed `"Fusion host unavailable (window.adsk missing)"` with `Add selection` disabled.
- **Cause:** `mountFusionPrepareBar` in `apps/shaper/src/fusion-bridge.js` checked `window.adsk` once at mount before Fusion injected `window.adsk.fusionSendData` asynchronously.
- **Task id(s):** `685`
- **Fix merge sha:** `0f11ba70`
- **Guarding test file(s):** `tests/fusion-adsk-wait-685-node.test.js`, `tests/fusion-adsk-wait-685-live.test.js`
- **Status:** fixed
- **Family:** `sync`
- **Related:** BUG-065

### BUG-014
- **Date / turn:** 2026-11-15 (turn ~1793, during 684)
- **Reported by:** worker (`684`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (website, IndexedDB / Drive)
- **Report:** `"Drive sidecar-loss bug fixed, Trace photo / Shaper Explore SVG DataCloneError (silent catch!) fixed"`
- **What was wrong:** Writing Trace photo or Shaper Explore SVG data through the shared tabs buffer threw `DataCloneError` in IndexedDB (swallowed by a silent catch), and saving from one app could drop another app's Drive sidecar.
- **Cause:** Unserializable/non-cloned fields hit IndexedDB `put` inside a silent `catch`, and Drive saves dropped foreign host sidecars not tracked as `foreign`.
- **Task id(s):** `684`
- **Fix merge sha:** `7bc14006`
- **Guarding test file(s):** `tests/shared-tabs-684.test.js`, `tests/shared-tabs-684-live.test.js`
- **Status:** fixed
- **Family:** `storage-lifecycle`
- **Related:** BUG-012, BUG-015
- **Led to:** BUG-012 (empty-tab dot), BUG-015 (task 687 sidecar-on-show)

### BUG-015
- **Date / turn:** 2026-11-15 (turn 1811)
- **Reported by:** advisor
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (website, IndexedDB / Drive)
- **Report:** `"Pen Plotter/Trace default sidecar on show"` / `"viewing a saved design in Pen Plotter then Trace wrote default hosts.penplotter / hosts.trace to buffer, store AND Drive"`
- **What was wrong:** Merely opening or viewing a saved design in Pen Plotter or Trace (or zooming/panning) wrote default host sidecars into the shared buffer, IndexedDB store, and Google Drive.
- **Cause:** `document-buffer.js` `docChangeSig` included render cache fields (`glyphPos`, `__visible`), triggering autosave, and `currentDoc` always emitted the current app's default sidecar.
- **Task id(s):** `687`
- **Fix merge sha:** `a2a3e20b`
- **Guarding test file(s):** `tests/sidecar-on-show-687-live.test.js`
- **Status:** fixed
- **Family:** `storage-lifecycle`
- **Related:** BUG-012, BUG-014

### BUG-016
- **Date / turn:** 2026-11-15 (turn 1811)
- **Reported by:** advisor
- **App(s) & host:** Pen Plotter (website, test suite)
- **Report:** `"penplotter-cosmetics:74 not reproduced in 78 loaded runs ... Lead: the test does not waitForApp('design-canvas') after the Design stage switch (ResizeObserver fit / updateViewBox async). Parked"`
- **What was wrong:** `penplotter-cosmetics:74` (`"strokeColor enabled after selecting line"`) intermittently failed under parallel gate load.
- **Cause:** Suspected missing `waitForApp('design-canvas')` after switching to Design stage; could not be reproduced in 78 loaded runs.
- **Task id(s):** `686`
- **Fix merge sha:** unmerged (parked)
- **Guarding test file(s):** `tests/penplotter-cosmetics.test.js`
- **Status:** not reproduced
- **Family:** `flaky-test`
- **Related:** BUG-011, BUG-087
- **History:** flaked in 680 gate 2026-11-15 -> not reproduced in 78 loaded runs (686) -> parked 2026-11-15

### BUG-017
- **Date / turn:** 2026-11-15 (turn 1833)
- **Reported by:** worker (`691`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (website, phone)
- **Report:** `"phone double-tap on a pattern label: 2nd tap's click can hit the done check that moved near the label (test moved O to avoid it) -> real bug"`
- **What was wrong:** Double-tapping a pattern label on a phone caused the second tap to hit the `done-button` green check that appeared in the above-right slot at `pointerup` instead of opening the pattern edit dialog.
- **Cause:** `done-button.js` allowed the check button to land over the active press rectangle when the bottom sheet blocked below-right placement.
- **Task id(s):** `701`
- **Fix merge sha:** `13873962`
- **Guarding test file(s):** `tests/dbltap-done-701-live.test.js`, `tests/done-press-701-node.test.js`
- **Status:** fixed
- **Family:** `layout-overlap`
- **Related:** BUG-006, BUG-057

### BUG-018
- **Date / turn:** 2026-11-15 (turn ~1835, during 693)
- **Reported by:** worker (`693`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (website templates)
- **Report:** `"found real bug: thickD 250 drew inverted with Open enabled."`
- **What was wrong:** On the Right-angle brace template, entering a diagonal thickness too large to leave an inner opening (`thickD = 250`) drew an inverted geometry instead of refusing with an error.
- **Cause:** The template lacked the exact incircle-style refusal check (`H*tv + W*th + hyp*td >= W*H`).
- **Task id(s):** `693`
- **Fix merge sha:** `ca2476f2`
- **Guarding test file(s):** `tests/template-polish-693-node.test.js`, `tests/template-polish-693-live.test.js`
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-005, BUG-060

### BUG-019
- **Date / turn:** 2026-11-16 (turn ~1840, during 694)
- **Reported by:** worker (`694`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (website, Parameters table)
- **Report:** `"parameter-table .pt-fx display:inline-block overrides [hidden] (fx badge on every row, pre-existing)"`
- **What was wrong:** The `fx` formula badge displayed on every row in the Parameters table, even for plain constant values.
- **Cause:** `.pt-fx { display: inline-block }` in `parameter-table.js` CSS overrode the HTML `[hidden]` attribute.
- **Task id(s):** `699`
- **Fix merge sha:** `bded9dc4`
- **Guarding test file(s):** `tests/parameters-fx-badge-699-live.test.js`
- **Status:** fixed
- **Family:** `layout-overlap`
- **Related:** BUG-031

### BUG-020
- **Date / turn:** 2026-11-16 (turn 1863)
- **Reported by:** owner
- **App(s) & host:** Shaper (`shaper-svg.pages.dev`, phone)
- **Owner's words:** unknown (not quoted verbatim in log; advisor log summary: `OWNER turn 1863: phone screenshot shaper-svg broken -> reproduced on main AND pre-696 (02a8f40): Shaper phone = Explore 3-col squeezed, stage bar hidden.`)
- **What was wrong:** On mobile viewports, Shaper opened on the 3-column Explore desktop grid (`220px 1fr 300px`), squeezing the canvas column to `0 px` width and pushing the inspector off-screen.
- **Cause:** `apps/shaper/styles/main.css` lacked `@media` phone layout rules for `.layout`, `#vcarve-panel`, and `#review-side`.
- **Task id(s):** `705`
- **Fix merge sha:** `4499cbf2`
- **Guarding test file(s):** `tests/shaper-phone-705-live.test.js`, `tests/short-viewport-node.test.js`
- **Status:** fixed
- **Family:** `layout-overlap`
- **Related:** BUG-006, BUG-021, BUG-040, BUG-070, BUG-078

### BUG-021
- **Date / turn:** 2026-11-16 (turn 1867)
- **Reported by:** owner
- **App(s) & host:** Shaper (website, phone)
- **Owner's words:** unknown (not quoted verbatim in log; advisor log summary: `OWNER turn 1867: Design 'Import SVG / DXF…' on phone: picked file, nothing appeared`)
- **What was wrong:** Importing an SVG/DXF file on phone in Shaper appeared to do nothing after picking the file.
- **Cause:** Shaper opened on the Explore stage, and `showDocument()` / `importIntoSketch()` left the UI on Explore while importing into the hidden Design canvas.
- **Task id(s):** `705`
- **Fix merge sha:** `4499cbf2`
- **Guarding test file(s):** `tests/shaper-phone-import-705-live.test.js`, `tests/shaper-stage-open-705-node.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-020, BUG-040

### BUG-022
- **Date / turn:** 2026-11-16 (turn 1901)
- **Reported by:** advisor
- **App(s) & host:** Shaper (Fusion panel + website SVG export)
- **Report:** `"EXPORT BUG: pocket outlines A/step/island written as INSIDE 19mm (through!) + holes & slot duplicated -> TASK 711 (Opus) URGENT."`
- **What was wrong:** Exporting a real Fusion solid plate with pockets and holes wrote the pocket walls as full-depth (19 mm through) Inside cuts and duplicated holes and slots.
- **Cause:** `deriveProfileCuts` in `packages/core/profile-model.js` emitted every inner loop of an Outside cut as an automatic through-hole cut even when that loop already had its own Pocket/Inside record (`ownedLoopIds`).
- **Task id(s):** `711`
- **Fix merge sha:** `44573da9`
- **Guarding test file(s):** `tests/export-own-hole-711-node.test.js`, `tests/export-own-hole-711-live.test.js`
- **Status:** fixed
- **Family:** `export-svg`
- **Related:** BUG-043, BUG-051
- **Led to:** BUG-051 (task 814 Guide-on-hole skipped hole in Outside)

### BUG-023
- **Date / turn:** 2026-11-16 (turn ~1910) and 2026-11-21 (turn 3210)
- **Reported by:** advisor
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (website + Edge bfcache / test runner)
- **Report:** `"page left mid IndexedDB creation (fresh profile) parked in bfcache (Edge 157 doesn't evict mid-upgrade) -> every later open waits forever"` / `"Edge 158 update (today 12:10) caches pages mid-IndexedDB-open; fix in packages/ui/project-store.js (Web Lock during open, unload listener removed)."`
- **What was wrong:** Navigating away while a fresh browser profile was creating the IndexedDB database froze the `onupgradeneeded` transaction in bfcache, blocking every subsequent tab/open at `data-doc-ready="0"`.
- **Cause:** `project-store.js` `createIdbAdapter` allowed the page to enter bfcache mid-IDB-open; `713` used an `unload` listener, and Edge 158 later required a Web Lock during `openDatabase`.
- **Task id(s):** `713`, `801e`
- **Fix merge sha:** `11567260` (713), `76004257` (801e)
- **Guarding test file(s):** `tests/store-open-left-713-live.test.js`
- **Status:** fixed
- **Family:** `storage-lifecycle`
- **Related:** BUG-011, BUG-087
- **Regression of:** BUG-023 (Edge 158 update re-broke 713 unload workaround)
- **History:** found 2026-11-16 -> fixed 713 (unload) 2026-11-16 -> regressed in Edge 158 2026-11-21 -> fixed 801e (Web Lock) 2026-11-21

### BUG-024
- **Date / turn:** 2026-11-16 (turn 1911)
- **Reported by:** advisor
- **App(s) & host:** `shaper-addin` (Fusion add-in)
- **Report:** `"MATRIX turn 1911: 16 Fusion solids extracted (matrix/*.json): bugs 03 floor fillet shrinks pocket, 06 countersink loses hole; 02 draft floor-vs-opening owner Q"`
- **What was wrong:** On 3D solid extraction, a pocket with a floor fillet shrank its region to the inner fillet radius, a countersunk hole lost the inner through-hole, and drafted pockets needed the conservative intersection/union rule.
- **Cause:** `body_extract` used floor/single-loop bounds instead of conservative ring intersection (pockets/holes) and union (outside) across sloped/filleted walls.
- **Task id(s):** `SA-6`, `SA-8`
- **Fix merge sha:** `a7a5904` (SA-6), `9b1d929` / `9caec44` (SA-8, `shaper-addin`)
- **Guarding test file(s):** unknown (`shaper-addin` repo; not inspected from Sketch-Studio worktree)
- **Status:** fixed
- **Family:** `fusion-frame`
- **Related:** BUG-048, BUG-064, BUG-071
- **History:** found 2026-11-16 -> fixed SA-6 2026-11-16 -> conservative rule reversed SA-6 in SA-8 2026-11-16

### BUG-025
- **Date / turn:** 2026-11-16 (turn 1993)
- **Reported by:** owner
- **App(s) & host:** Shaper (website, Export 2D preview)
- **Owner's words:** unknown (not quoted verbatim in log; advisor log summary: `OWNER turn 1993: stepped-inside rings not shaded -> TASK 720`)
- **What was wrong:** In the 2D export preview, stepped-pocket and stepped-outside rings were shaded by depth (task 719), but stepped-inside rings were left unshaded.
- **Cause:** `apps/shaper/src/export-preview.js` only implemented shading for stepped pocket and outside cuts, omitting `insideStepShades`.
- **Task id(s):** `720`
- **Fix merge sha:** `92cd4be7`
- **Guarding test file(s):** `tests/export-preview-720-node.test.js`, `tests/export-preview-720-live.test.js`
- **Status:** fixed
- **Family:** `export-svg`
- **Related:** BUG-033, BUG-034

### BUG-026
- **Date / turn:** 2026-11-16 (turn 2002)
- **Reported by:** owner
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (website, Templates)
- **Owner's words:** `"templates are still in mm even if I set my file as inches"` (from `WORK-LOG.md` TURN 722)
- **What was wrong:** Template parameters, start-modal defaults, and previews always stayed in millimetres even when the document unit was set to inches.
- **Cause:** `packages/core/templates.js` and `packages/ui/template-picker.js` did not convert defaults, parameters, or refusal limits to `docUnit()`.
- **Task id(s):** `722`
- **Fix merge sha:** `70a78b2a`
- **Guarding test file(s):** `tests/template-units-722-node.test.js`, `tests/template-units-722-live.test.js`
- **Status:** fixed
- **Family:** `units`
- **Related:** BUG-029, BUG-037, BUG-039

### BUG-027
- **Date / turn:** 2026-11-16 (turn 2008)
- **Reported by:** owner
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (website, Design)
- **Owner's words:** unknown (not quoted verbatim in log; advisor log summary: `OWNER turn 2008: dimension edit box stays open while editing other geometry -> TASK 723`)
- **What was wrong:** Clicking away or starting another tool while a dimension edit box was open left `#dimInput` open with its typed text uncommitted and its label hidden.
- **Cause:** `packages/ui/numeric-input-manager.js` `showEditInput` attached only keyboard handlers (`Enter`/`Esc`/`Ctrl+Z`) and no capture `pointerdown` listener for outside presses.
- **Task id(s):** `723`
- **Fix merge sha:** `9946de5d`
- **Guarding test file(s):** `tests/dim-box-outside-press-723-live.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-003, BUG-028, BUG-042

### BUG-028
- **Date / turn:** 2026-11-16 (turn ~2015, during 723)
- **Reported by:** worker (`723`)
- **App(s) & host:** SketchStudio (website, Design)
- **Report:** `"FIX found bug: edit box positioned in viewport coords inside container (~180px off in SketchStudio) -> share placeLiveBox's offsetParent conversion."`
- **What was wrong:** The dimension edit box opened ~190 px off from its label in SketchStudio.
- **Cause:** `placeEditBox` wrote viewport coordinates directly into a positioned container without converting relative to `offsetParent`.
- **Task id(s):** `723`
- **Fix merge sha:** `9946de5d`
- **Guarding test file(s):** `tests/dim-box-place-723-live.test.js`
- **Status:** fixed
- **Family:** `layout-overlap`
- **Related:** BUG-027

### BUG-029
- **Date / turn:** 2026-11-16 (turn ~2020, during 724)
- **Reported by:** advisor
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (website, Design)
- **Report:** `"SENT BACK: untouched prefilled box must not commit rounded value (precision 0: 4.6 -> 5)."`
- **What was wrong:** Pressing Enter on an untouched dimension edit box when display precision was reduced (e.g., 0 decimals) overwrote the exact geometry value `4.6` with the rounded display string `5`.
- **Cause:** Commit handlers did not distinguish an untouched prefilled box from a user-edited value.
- **Task id(s):** `724`
- **Fix merge sha:** `6bfa340a`
- **Guarding test file(s):** `tests/display-precision-724-node.test.js`, `tests/display-precision-724-live.test.js`
- **Status:** fixed
- **Family:** `units`
- **Related:** BUG-026, BUG-037, BUG-039

### BUG-030
- **Date / turn:** 2026-11-16 (turn 2057)
- **Reported by:** owner
- **App(s) & host:** Shaper (website, Prepare)
- **Owner's words:** unknown (not quoted verbatim in log; advisor log summary: `OWNER turn 2057: Prepare depth chip too big`)
- **What was wrong:** Depth chips in Prepare scaled with world coordinates, appearing huge (e.g., 81 px tall) when zoomed in on small shapes.
- **Cause:** `apps/shaper/src/prepare-view.js` `depthChip` drew the chip and `.sk-chip-text` in fixed world units (`h 8.5, font 5`) rather than screen pixels via `worldTolerance`.
- **Task id(s):** `731`
- **Fix merge sha:** `aa5e1327`
- **Guarding test file(s):** `tests/depth-chip-731-live.test.js`
- **Status:** fixed
- **Family:** `layout-overlap`
- **Related:** BUG-041

### BUG-031
- **Date / turn:** 2026-11-16 (turn ~2060)
- **Reported by:** owner (spotted in owner screenshot; also noted in 699/712/717)
- **App(s) & host:** Shaper (website, Prepare cut card)
- **Report:** `"FOUND (owner screenshot): .cut-row/.cut-card display:flex override [hidden] -> stepped rows + card always visible -> added to 730."`
- **What was wrong:** Hidden cut-card rows and the cut card itself remained visible (showing stale values) even when `[hidden]` was set.
- **Cause:** `.cut-row` and `.cut-card` in `apps/shaper/index.html` declared `display: flex` without a `:not([hidden])` / `[hidden] { display: none }` guard.
- **Task id(s):** `730`
- **Fix merge sha:** `daa9527d`
- **Guarding test file(s):** `tests/number-stepper-730-live.test.js`
- **Status:** fixed
- **Family:** `layout-overlap`
- **Related:** BUG-019

### BUG-032
- **Date / turn:** 2026-11-16 (turn 2060)
- **Reported by:** owner
- **App(s) & host:** Shaper (website, Prepare)
- **Owner's words:** unknown (not quoted verbatim in log; advisor log summary: `OWNER turn 2060: Prepare click in the box-frame bottom board selects bottom board + dividers + left end as one region`)
- **What was wrong:** Clicking inside the bottom board of the `Box frame (front view)` template in Prepare selected the bottom board together with the left end and dividers as one merged region.
- **Cause:** `packages/core/loop-geometry.js` `polygonContains` tested `inner[0]` (which lay on a shared edge), misclassifying adjacent boards as holes inside the clicked board instead of testing a strictly interior point.
- **Task id(s):** `732`
- **Fix merge sha:** `d531fdc4`
- **Guarding test file(s):** `tests/prepare-pick-732-node.test.js`, `tests/prepare-pick-732-live.test.js`
- **Status:** fixed
- **Family:** `toolpath-geometry`
- **Related:** BUG-056

### BUG-033
- **Date / turn:** 2026-11-16 (turn ~2075, during 736)
- **Reported by:** advisor
- **App(s) & host:** Shaper (website, Stepped cuts)
- **Report:** `"736 SENT BACK: removing floors exposed merge-chain collapse (sameOutline vs replaced step -> fine step gives 1 step); fix = compare to run's first outline."`
- **What was wrong:** With fine step depths, `steppedTerraces` gradually drifted and collapsed an entire slope into a single step.
- **Cause:** `sameOutline` compared each step against the immediately preceding kept step instead of against the first outline in the current merge run.
- **Task id(s):** `736`
- **Fix merge sha:** `bf6a1757`
- **Guarding test file(s):** `tests/no-min-736-node.test.js`
- **Status:** fixed
- **Family:** `toolpath-geometry`
- **Related:** BUG-025

### BUG-034
- **Date / turn:** 2026-11-16 (turn 2116, during 742)
- **Reported by:** worker (`742`)
- **App(s) & host:** Shaper (website, Export 2D preview)
- **Report:** `"Found: Export 2D outside fill covers plate hole (pre-existing)."`
- **What was wrong:** In Export 2D preview, the Stock / outside guide fill hid the part and covered plate holes.
- **Cause:** Export 2D preview painted guide fills over cut shapes instead of drawing guides as outlines behind the cuts.
- **Task id(s):** `757`
- **Fix merge sha:** `08bfe05f`
- **Guarding test file(s):** `tests/polish-757-node.test.js`, `tests/polish-757-live.test.js`
- **Status:** fixed
- **Family:** `export-svg`
- **Related:** BUG-025, BUG-043

### BUG-035
- **Date / turn:** 2026-11-17 (turn 2283, during 761)
- **Reported by:** worker (`761`)
- **App(s) & host:** Shaper (website, SVG export)
- **Report:** `"Found bug: chainToPathD drops beziers from On-line export today (in scope)."`
- **What was wrong:** On-line SVG exports omitted Bezier curve segments in open chains.
- **Cause:** `chainToPathD` in the exporter lacked a cubic Bezier segment writer.
- **Task id(s):** `761`
- **Fix merge sha:** `09ecfb3d`
- **Guarding test file(s):** `tests/bezier-loops-761-node.test.js`, `tests/bezier-loops-761-shaper-live.test.js`
- **Status:** fixed
- **Family:** `export-svg`
- **Related:** BUG-043, BUG-045

### BUG-036
- **Date / turn:** 2026-11-17 (turns 2307, 2311, 2312)
- **Reported by:** owner
- **App(s) & host:** Shaper (website, Prepare + Google Drive)
- **Owner's words:** `"Another device changed this design. Your unsaved changes were kept as \"tester (conflicted copy ...)\""` (notice quoted by owner in turn 2312; turns 2307/2311 summarized as `Prepare view resets + selection dropped 'randomly' while editing a path (Drive design 'bromont')` and `Prepare erases toolpath settings (data loss; 118.png shows a pocket back at defaults)`)
- **What was wrong:** While editing a cut card on a Drive design, Prepare unexpectedly reset the viewport, dropped the selection, erased recent cut settings, and saved a false `"conflicted copy"`.
- **Cause:** If a Drive autosave's metadata/version request failed after the content PATCH succeeded, `project-store.js` didn't record the new Drive version; the retry saw `rec.version !== base` and invoked `onConflict`, which auto-reloaded Drive's older state over the running design.
- **Task id(s):** `766`
- **Fix merge sha:** `1fe8fa5e`
- **Guarding test file(s):** `tests/drive-own-write-766-node.test.js`, `tests/prepare-drive-own-write-766-live.test.js`, `tests/prepare-drive-conflict-766-live.test.js`, `tests/drive-first-safety.test.js`
- **Status:** fixed
- **Family:** `sync`
- **Related:** BUG-001, BUG-002, BUG-037

### BUG-037
- **Date / turn:** 2026-11-17 (turns 2307, 2307b)
- **Reported by:** owner
- **App(s) & host:** Shaper (website, Prepare cut card & Operations list)
- **Owner's words:** `"steppers dont increment by correct amount"` (and turn 2307: `card 0.187 vs ops list 0.188 for 3/16`; `bit dia shows 0.313`)
- **What was wrong:** A stepped `3/16 in` value displayed as `0.187` on the cut card while showing `0.188` in the Operations list (and `5/16` displayed as `0.313` under 3-decimal rounding).
- **Cause:** Floating-point arithmetic left `3/16 in` as `4.762499999999999 mm` (`0.18749999999999997 in` -> `"0.187"`) vs typed `4.7625 mm` (`"0.188"`); fixed in `packages/core/units.js` `format` (12 significant digits before rounding; 3-decimal default kept by owner ruling turn 2338).
- **Task id(s):** `766`
- **Fix merge sha:** `1fe8fa5e`
- **Guarding test file(s):** `tests/inch-text-766-node.test.js`
- **Status:** fixed
- **Family:** `units`
- **Related:** BUG-026, BUG-029, BUG-036, BUG-039

### BUG-038
- **Date / turn:** 2026-11-17 (turns 2309, 2309b)
- **Reported by:** owner
- **App(s) & host:** Shaper (website, Export & ShaperHub Sync)
- **Owner's words:** `"worked but it also said my file name was already used"`, `"shaper_export"`, `"it's not using my project fname"` (from `WORK-LOG.md` TURN 767; plus Chrome autofill causing 401 when password wasn't typed by hand)
- **What was wrong:** Shaper exported and uploaded every design as hardcoded `shaper-export.svg` instead of the design name, colliding with previous uploads in ShaperHub My Files and failing after uploading the blob.
- **Cause:** Generate, Download, and Sync all hardcoded `'shaper-export.svg'`, and `uploadToShaperHub` uploaded the blob and created the file entry without first checking if the name existed.
- **Task id(s):** `767`
- **Fix merge sha:** `6ee66044`
- **Guarding test file(s):** `tests/shaperhub-name-767.test.js`, `tests/shaperhub-name-767-live.test.js`
- **Status:** fixed
- **Family:** `sync`
- **Related:** BUG-082

### BUG-039
- **Date / turn:** 2026-11-17 (turn 2315)
- **Reported by:** owner
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (website, Design drawing tools)
- **Owner's words:** unknown (not quoted verbatim in log; advisor log summary: `OWNER BUG 2315: live size box/labels while drawing show raw mm in an inch document (317.5 x 167.6)` and `WORK-LOG.md` TURN 769: `Owner turn 2315 (Shaper, inch document): the Rectangle drew 12.5 x 6.6 in and its live labels and floating box read "317.5" / "167.6" (millimetres, no unit).`)
- **What was wrong:** Live size labels and floating creation input boxes displayed raw millimetres and parsed typed bare numbers as millimetres even in inch or cm documents.
- **Cause:** Creation live labels and floating draw boxes bypassed document unit formatting and parsing.
- **Task id(s):** `769`
- **Fix merge sha:** `f607296c`
- **Guarding test file(s):** `tests/live-units-769-node.test.js`, `tests/live-units-769-shaper-live.test.js`, `tests/live-units-769-studio-live.test.js`
- **Status:** fixed
- **Family:** `units`
- **Related:** BUG-026, BUG-029, BUG-037

### BUG-040
- **Date / turn:** 2026-11-18 (turn 2415)
- **Reported by:** owner
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (website, phone)
- **Owner's words:** unknown (not quoted verbatim in log; advisor log summary: `Owner 2415: template modal can't be closed on phone (100vh panel hides the X under the address bar)`)
- **What was wrong:** On mobile browsers, the New design / template modal's header and close `X` button were pushed above the visible viewport so the modal could not be closed.
- **Cause:** `.sk-tp-panel` at `max-width: 640px` used `height: 100vh` inside a flex-centered `inset: 0` backdrop, overflowing the dynamic mobile viewport height.
- **Task id(s):** `779`
- **Fix merge sha:** `d66e1d3a`
- **Guarding test file(s):** `tests/tp-close-779-live.test.js`
- **Status:** fixed
- **Family:** `layout-overlap`
- **Related:** BUG-020, BUG-055

### BUG-041
- **Date / turn:** 2026-11-18 (turn ~2425, during 778/780)
- **Reported by:** worker (`778`)
- **App(s) & host:** Shaper (website, Prepare)
- **Report:** `"Follow-up: Prepare depth badge sits on the pocket start mark."`
- **What was wrong:** A programmed pocket's depth chip overlapped and covered its start mark target in Prepare.
- **Cause:** `prepare-view.js` anchored the depth chip at the pocket's start point without offsetting clear of the pocket start mark in screen pixels.
- **Task id(s):** `780`
- **Fix merge sha:** `75b02b9a`
- **Guarding test file(s):** `tests/badge-780-live.test.js`, `tests/badge-780-phone-live.test.js`
- **Status:** fixed
- **Family:** `layout-overlap`
- **Related:** BUG-030

### BUG-042
- **Date / turn:** 2026-11-18 (turn 2439; hunt 784/785)
- **Reported by:** advisor / worker (`781`, `782`, `783`, `784`, `785`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (website)
- **Report:** `781` (all-tangent closed chain offset not holding distance), `782` (centre rect typed sizes, 0-size shapes, CCW line angle, centre slot full length, typed `<= 0` refused), `783` (keys in overlays acting on canvas behind, focus loss, Drawing phone landscape footer)
- **What was wrong:** Multi-tool polish/solver bugs from the round-1 bug hunt: rounded-outline offsets failed to hold distance, typed creation inputs had inconsistent dimensions/signs, and keyboard shortcuts inside menus/dialogs still triggered canvas tools behind them.
- **Cause:** Missing N-row anchor on all-tangent offset chains (`781`), per-tool typed box inconsistencies (`782`), and missing `OVERLAY_SELECTOR` guard in `shortcuts.js` (`783`).
- **Task id(s):** `781`, `782`, `783`
- **Fix merge sha:** `9c2ea930` (781), `7a217cbe` (782), `70edc73d` (783)
- **Guarding test file(s):** `tests/offset-781-node.test.js`, `tests/offset-781-live.test.js`, `tests/typed-sizes-782-node.test.js`, `tests/typed-sizes-782-live.test.js`, `tests/overlay-keys-783-live.test.js`, `tests/drawing-footer-landscape-783-live.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-027, BUG-045
- **Led to:** BUG-047 (task 791 overlay-keys-783-live timeout)

### BUG-043
- **Date / turn:** 2026-11-18 to 2026-11-19 (turns 2448, 2454; hunt 785)
- **Reported by:** worker (`785`)
- **App(s) & host:** Shaper (website, SVG export)
- **Report:** `"BUG 1 (CRITICAL, a wrong cut): a pocket whose island is of ANOTHER kind ... wound the SAME way as the outer, so under the default nonzero rule ... the island was filled"`, plus `BUG 4` (`viewBox` ignored tab strips, start mark, stepped rings, curve bulges) and `BUG 6` (start mark hoisted into Stock's guide `<g>`)
- **What was wrong:** Exported SVG pockets with mixed-kind islands filled the island under the nonzero winding rule, the `viewBox` clipped tabs/start marks/curve bulges, and the pocket start mark could be drawn behind the pocket wall.
- **Cause:** `compoundPathD` reversed inner paths blindly instead of checking actual signed area (`pathSignedArea`), `boundsOf` missed non-shape elements, and `groupByCut` hoisted start marks into Stock's `<g>`.
- **Task id(s):** `786`
- **Fix merge sha:** `203b3b57`
- **Guarding test file(s):** `tests/cam-export-786-node.test.js`, `tests/cam-export-786-live.test.js`
- **Status:** fixed
- **Family:** `export-svg`
- **Related:** BUG-022, BUG-034, BUG-035, BUG-049

### BUG-044
- **Date / turn:** 2026-11-18 to 2026-11-19 (turns 2448, 2454; hunt 785)
- **Reported by:** worker (`785`)
- **App(s) & host:** Shaper (website, CAM path generation & 3D Review)
- **Report:** Bugs 2, 3, 5, 7a, 7b, 13: inside arc lead-in ignored holes; negative cut offset narrowed tabs; 3D Review crashed on depth-unset label near start mark; tight Raster/Morphed Loop pocket emitted nothing; depth-unset programmed pocket cut through in 3D; Lead-in Radius stepper dead-ended.
- **What was wrong:** Six Shaper CAM path / 3D Review bugs spanning lead-in hole avoidance, tab offset width compensation, Review crash, tight pockets, unset-depth programmed pockets, and stepper bounds.
- **Cause:** `lead-in.js` checked only the outer loop, `hold-part.js` ignored cut offset when sizing tab strips, `relief-model.js` merged depth-unset labels with start marks and treated unset-depth pocket pieces as through-cuts, `pocket-clearing.js` skipped loop/mark when `A0` was empty, and `number-stepper.js` early-returned `positive` before decrementing.
- **Task id(s):** `787`
- **Fix merge sha:** `dd88f9e2`
- **Guarding test file(s):** `tests/cam-paths-787-node.test.js`, `tests/cam-paths-787-review-live.test.js`
- **Status:** fixed
- **Family:** `toolpath-geometry`
- **Related:** BUG-043, BUG-054, BUG-066, BUG-067

### BUG-045
- **Date / turn:** 2026-11-18 to 2026-11-19 (turns 2448, 2454; hunt 785)
- **Reported by:** worker (`785`)
- **App(s) & host:** Shaper (website, Sync modal & Prepare UI)
- **Report:** Bugs 8, 9, 10, 12: Switch account left `pendingQuestion` stuck/Send hidden; sync auto-close timer shut a re-opened dialog; `.cut-offset-pop` and legend overflowed phone viewport; open Bezier curve had no hover/select highlight or centreline.
- **What was wrong:** Four Shaper UI bugs in the ShaperHub Sync dialog state/timer lifecycle, phone popover clamping, and Prepare open-Bezier highlighting.
- **Cause:** Switch account didn't clear `pendingQuestion`, `setTimeout(closeSyncModal, 1200)` wasn't cleared on dialog close, `.cut-offset-pop` missed the phone width clamp, and `edgeStrokeMarkup` had no Bezier branch.
- **Task id(s):** `788`
- **Fix merge sha:** `f810fbb4`
- **Guarding test file(s):** `tests/sync-fixes-788-live.test.js`, `tests/prepare-phone-788-live.test.js`, `tests/prepare-bezier-788-live.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-042, BUG-057

### BUG-046
- **Date / turn:** 2026-11-18 to 2026-11-19 (turns 2448, 2454, 2465; hunt 784)
- **Reported by:** worker (`784`) and owner (turn 2465 on distance `<= 0`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (website, solver & Parameters)
- **Owner's words:** unknown (not quoted verbatim in log; turn 2465 summary: `Owner 2465: distance 0 between different shapes NOT allowed -> 789b`)
- **Report (worker 784):** Bugs 1-6: tangent circle/arc lost branch; dimensions allowed `<= 0`; coincident-joint distance had zero Jacobian row; imported DXF/SVG arcs lacked structural equal constraint; Trim dropped H/V constraints; Parameters window omitted reference dimensions' live values.
- **What was wrong:** Six solver/dimension bugs affecting tangent branch persistence, zero/negative sizes & distances, collapsed `d=0` line repair, imported arc integrity, Trim constraint retention, and reference dimension readouts.
- **Cause:** Missing `lockTangentBranch` persistence, missing `<= 0` refusal across distance/size paths (`789` + `789b`), zero distance Jacobian at `r=0`, missing `arcStructuralConstraints` on import, missing `keepLineConstraints` in Trim, and missing `measureDimension` in Parameters table.
- **Task id(s):** `789`, `789b`
- **Fix merge sha:** `ecad5736` (789), `9096e98c` (789b)
- **Guarding test file(s):** `tests/tangent-branch-789-node.test.js`, `tests/dimension-size-789-node.test.js`, `tests/dimension-collapsed-789-node.test.js`, `tests/import-arc-equal-789-node.test.js`, `tests/trim-constraints-789-node.test.js`, `tests/parameters-reference-789-live.test.js`
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-005, BUG-059, BUG-060, BUG-076
- **History:** found in hunt 784 2026-11-18 -> 789 merged 2026-11-19 -> owner widened <=0 refusal to all distances -> 789b merged 2026-11-19 -> audit 1035 (N-5) found Shaper's Fusion / STL import landing without the arc equal: BUG-373, fixed in task 1036 (one shared landing)

### BUG-047
- **Date / turn:** 2026-11-19 (turn ~2478)
- **Reported by:** advisor
- **App(s) & host:** Test suite (`tests/overlay-keys-783-live.test.js`)
- **Report:** `"overlay-keys-783 fixed sleeps -> waitFor; 88-90 s -> 29-34 s (was hitting gate FILE_LIMIT 90 s under load)"`
- **What was wrong:** `overlay-keys-783-live.test.js` took 88-90 s and timed out repeatedly on merge gates under load.
- **Cause:** The test used fixed `sleep` pauses instead of `waitFor` on the UI conditions it checked.
- **Task id(s):** `791`
- **Fix merge sha:** `058ef26e`
- **Guarding test file(s):** `tests/overlay-keys-783-live.test.js`
- **Status:** fixed
- **Family:** `flaky-test`
- **Related:** BUG-069, BUG-087
- **Regression of:** BUG-042 (test added in 783 timed out under load)

### BUG-048
- **Date / turn:** 2026-11-19 (turns 2500, 2512) and live check line 632
- **Reported by:** owner (`SA-12`) and advisor (`SA-12b`)
- **App(s) & host:** `shaper-addin` (Fusion add-in)
- **Owner's words:** unknown (not quoted verbatim in log; advisor log summary: `Owner 2500 (screenshots): Faces mode with top+floor+4 slanted walls -> 'Faces must be parallel'` and `Owner screenshot: lone slanted face via today's add-in = projected pocket, depth unset`)
- **What was wrong:** Selecting top, floor, and 4 slanted walls in Fusion Faces mode was refused with `'Faces must be parallel'`, a lone slanted face produced a projected pocket with depth unset, and the initial `SA-12` overlay had low-contrast colours, dense rings, and false skipped warnings (`SA-12b`).
- **Cause:** `_classify_faces_mode` in `fusion_selection.py` rejected non-parallel faces instead of separating flat reference faces from sloped walls, and `SA-12` initially used low-contrast overlay colours/ring spacing.
- **Task id(s):** `SA-12`, `SA-12b`
- **Fix merge sha:** `05b500e` (SA-12), `ee6f70f` (SA-12b, `shaper-addin`)
- **Guarding test file(s):** unknown (`shaper-addin` repo; not inspected from Sketch-Studio worktree)
- **Status:** fixed
- **Family:** `fusion-frame`
- **Related:** BUG-024, BUG-064
- **History:** reported 2026-11-19 -> fixed SA-12 2026-11-19 -> overlay colours/warnings fixed SA-12b 2026-11-19

### BUG-049
- **Date / turn:** 2026-11-19 (turn ~2560, pre-line 650)
- **Reported by:** owner (measured on Shaper Origin; root cause found by advisor)
- **App(s) & host:** Shaper (website, SVG export & Export 2D preview)
- **Owner's words:** `"unset"` (reported on Origin screen for spiral/loop paths; `WORK-LOG.md` TURN 802: `Measured (owner, Origin): a Spiral pocket 0.125 in deep, Loop off: wall 0.125 in but the 2 spiral on-line paths "unset"; Loop on: both closed loops "unset".`)
- **What was wrong:** Exported Spiral and Loop pocket paths arrived on the Shaper Origin with depth `"unset"` (wrong cut on machine).
- **Cause:** `shaper-export.js` `options.groupByCut` placed `fill`/`stroke`/`shaper:*` attributes on `<g>` wrapper elements instead of each `<path>`, whereas the Origin only reads attributes on each path element.
- **Task id(s):** `802`
- **Fix merge sha:** `b8154aff`
- **Guarding test file(s):** `tests/export-own-attrs-802-node.test.js`
- **Status:** fixed
- **Family:** `export-svg`
- **Related:** BUG-043

### BUG-050
- **Date / turn:** 2026-11-19 (turns 2631-2635)
- **Reported by:** owner
- **App(s) & host:** Shaper (website, STL import)
- **Owner's words:** `"feature is just stupid, ill just draw it"` (turn 2638; turns 2631-2635 summarized as `STL reliefs fail (rose clutter, Green Man 89s/463 regions/spikes, floral no outline)`)
- **What was wrong:** Opening complex STL carvings (rose, Green Man, floral) took ~89 s, emitted hundreds of fragmented feature pockets/regions, produced plane-slicer spikes, or lost the outline.
- **Cause:** The plane-slicer + per-feature extraction tried to classify relief triangles into 2.5D pockets and unstable slice polygons instead of slicing a continuous height-map grid.
- **Task id(s):** `807`
- **Fix merge sha:** `aa374389`
- **Guarding test file(s):** `tests/stl-relief-807-node.test.js`
- **Status:** fixed
- **Family:** `stl-relief`
- **Related:** BUG-058, BUG-063

### BUG-051
- **Date / turn:** 2026-11-19 (turn ~2680, during 811)
- **Reported by:** worker (`811`)
- **App(s) & host:** Shaper (website, Prepare / Export)
- **Report:** `"Found bug: Guide on a hole makes the plate's Outside skip that hole (profile-model.js:669-677)."`
- **What was wrong:** Assigning `Guide` to a hole inside an enclosing `Outside` (or `Inside`/`On line`) plate stopped the plate from cutting that hole.
- **Cause:** `ownedLoopIds` treated any record with a `cutType` as owning its loop, including drawn-only `Guide` cuts.
- **Task id(s):** `814`
- **Fix merge sha:** `c5d4bb10`
- **Guarding test file(s):** `tests/export-own-hole-711-node.test.js`
- **Status:** fixed
- **Family:** `toolpath-geometry`
- **Related:** BUG-022

### BUG-052
- **Date / turn:** 2026-11-19 (turn ~2695) and 2026-11-21 (turn 3214)
- **Reported by:** advisor
- **App(s) & host:** Test suite (`tests/selection-list-795-live.test.js`)
- **Report:** `"selection-list-795-live 'Undo sends nothing to Fusion' flaky (1/2 in merge rerun, 2/2 alone in nocross)"` / `"chronic flake, 16 gates"`
- **What was wrong:** `selection-list-795-live.test.js` flaked across 16 merge gates, falsely asserting that Undo triggered a hover send to Fusion.
- **Cause:** Removing a row caused another row to slide under the stationary mouse pointer, triggering a real hover event before the Undo assertion ran.
- **Task id(s):** `854`
- **Fix merge sha:** `ea7cd5d7`
- **Guarding test file(s):** `tests/selection-list-795-live.test.js`
- **Status:** fixed
- **Family:** `flaky-test`
- **Related:** BUG-011, BUG-087
- **History:** flaked across 16 gates 2026-11-19..21 -> fixed 854 2026-11-21

### BUG-053
- **Date / turn:** 2026-11-20 (turn 2767)
- **Reported by:** owner
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (website, Design)
- **Owner's words:** unknown (not quoted verbatim in log; advisor log summary: `OWNER: vertical constraint highlight lights arc -> cause geometry-labels.js:41-42 any-joint fallback`)
- **What was wrong:** Hovering or selecting a Vertical (or other) constraint glyph highlighted an adjacent arc or unrelated line sharing an endpoint instead of only the constrained shape(s).
- **Cause:** `constraintTargets` in `packages/ui/geometry-labels.js` fell back to highlighting every shape touching any joint of a joints-only constraint, and didn't resolve 4-joint constraints per pair.
- **Task id(s):** `820`
- **Fix merge sha:** `a896d867`
- **Guarding test file(s):** `tests/constraint-targets-820.test.js`, `tests/keyhole-constraint-highlight-820-live.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-009, BUG-074

### BUG-054
- **Date / turn:** 2026-11-20 (turn 2771)
- **Reported by:** owner
- **App(s) & host:** Shaper (website, Prepare Hold part / Tabs)
- **Owner's words:** `"i dont see the tabs anymore.. also would be good to allow to drag tabs"` (from `WORK-LOG.md` TURN 822)
- **What was wrong:** On a keyhole outline, selecting Tabs refused the entire hold because one candidate tab fell on a tight strip where the gap strip couldn't fit.
- **Cause:** `hold-part.js` (`351-370`) refused the whole Hold operation if any single candidate tab strip failed to fit instead of placing tabs where strips fit (checked as pre-existing behaviour since 742, not a regression).
- **Task id(s):** `822`
- **Fix merge sha:** `bd012658`
- **Guarding test file(s):** `tests/hold-part-822-node.test.js`, `tests/hold-part-822-live.test.js`
- **Status:** fixed
- **Family:** `toolpath-geometry`
- **Related:** BUG-044

### BUG-055
- **Date / turn:** 2026-11-20 (turn 2813)
- **Reported by:** owner
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (website, phone landscape)
- **Owner's words:** unknown (not quoted verbatim in log; advisor log summary: `OWNER: avatar oval slivers -> cause 35x44 button with border-radius 50% + floating bg`)
- **What was wrong:** On phones in landscape, the floating account avatar button showed dark oval slivers above and below the round avatar circle.
- **Cause:** `packages/ui/app-footer.js` painted the floating background fill and shadow onto the `35 x 44 px` `.sk-account` button (with `border-radius: 50%`) instead of onto `.sk-account-circle`.
- **Task id(s):** `826`
- **Fix merge sha:** `04b4e31f`
- **Guarding test file(s):** `tests/account-avatar-shape-826-live.test.js`
- **Status:** fixed
- **Family:** `layout-overlap`
- **Related:** BUG-006, BUG-040

### BUG-056
- **Date / turn:** 2026-11-20 (turns 2955-2965)
- **Reported by:** owner
- **App(s) & host:** Shaper (website, Design -> Prepare)
- **Owner's words:** `"NOTHING TO CUT AFTER SIMPLY SNAPPING THE SHAPE ONTO ANOTHER"`, `"this makes the toolpath out of date, but not nothing to cut, simple recalc"` (from `WORK-LOG.md` TURN 832)
- **What was wrong:** Snapping squares onto each other by a corner in Design (or editing geometry via fillet/break/split/merge/pin) made existing Prepare pocket/cut operations report `"nothing to cut"`.
- **Cause:** `#core/loop-finder.js` failed on non-planar vertex interleaving when closed shapes shared one corner (returning no loop), and stored `loop:<edgeIds>` keys were never migrated when Design edits changed edge IDs.
- **Task id(s):** `832`
- **Fix merge sha:** `52990844`
- **Guarding test file(s):** `tests/follow-design-832-node.test.js`, `tests/follow-design-832-live.test.js`
- **Status:** fixed
- **Family:** `toolpath-geometry`
- **Related:** BUG-032, BUG-061

### BUG-057
- **Date / turn:** 2026-11-20 (turn 3039)
- **Reported by:** worker (`817c`)
- **App(s) & host:** Shaper, Pen Plotter (website, phone touch tooltips)
- **Report:** `"4th = real phone bug in #ui cursor-tooltip finger placement (flips far left near right edge)"`
- **What was wrong:** Long-pressing a button near the right edge of a 390 px phone screen flipped the tooltip ~105 px to the left of the finger instead of keeping it centred above the finger.
- **Cause:** `packages/ui/cursor-tooltip.js` `placeTooltip` applied horizontal edge flipping (`flipX`) for touch finger tooltips as well as desktop cursor tooltips.
- **Task id(s):** `817c` (merged in `817`)
- **Fix merge sha:** `9781ff82`
- **Guarding test file(s):** `tests/cursor-tooltip-finger-817c-node.test.js`
- **Status:** fixed
- **Family:** `layout-overlap`
- **Related:** BUG-045

### BUG-058
- **Date / turn:** 2026-11-20 (turns 3059-3062)
- **Reported by:** advisor (from `838` showcase screenshots)
- **App(s) & host:** Shaper (website, Export 3D preview)
- **Report:** `"(2) 3D info box repeats pocket/AutoPass notes per pocket; ... (4) pocket around a through hole = island/boss -> counterbore impossible"`
- **What was wrong:** In 3D preview, a pocket/counterbore around a through Inside cut left the inner disc standing as a raised boss, and the 3D info box repeated generic pocket/AutoPass notes once per pocket.
- **Cause:** `relief-model.js` subtracted only the outer pocket depth without removing discs freed by through Inside cuts, and `review-view.js` emitted generic notes inside the per-pocket loop.
- **Task id(s):** `839`
- **Fix merge sha:** `86185f83`
- **Guarding test file(s):** `tests/relief-through-839-node.test.js`, `tests/review-notes-839-node.test.js`
- **Status:** fixed
- **Family:** `stl-relief`
- **Related:** BUG-050, BUG-063

### BUG-059
- **Date / turn:** 2026-11-20 (turn 3088)
- **Reported by:** worker (`840`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (website, solver)
- **Report:** `"840 found solver O(n^3) on patterns (gear 24 teeth 2.7 s, 60: 67 s)"`
- **What was wrong:** Solving large patterned sketches (such as a 60-tooth spur gear) took 20-67 seconds and timed out browser tests.
- **Cause:** Dense Cholesky elimination on unordered pattern unknowns + `O(rows x unknowns)` assembly + linear `findShape` scans (`844` added RCM ordering; `847-A` numbered high-degree hub nodes last and indexed pattern lookup).
- **Task id(s):** `844`, `847` (Part A)
- **Fix merge sha:** `7b3e441d` (844), `f650477d` (847-A)
- **Guarding test file(s):** `tests/solver-gear-847.test.js`, `tests/solver-pattern-order.test.js`
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-008, BUG-046, BUG-060
- **Led to:** BUG-060 (task 847-B/C)

### BUG-060
- **Date / turn:** 2026-11-20 (turns 3099-3101) and 2026-11-21 (turn 3119)
- **Reported by:** advisor / worker (`846`)
- **App(s) & host:** SketchStudio / Shaper (core solver & Node arc fallback)
- **Report:** `"846: NOT a pattern bug: deleted fillet radius dims + big move -> solver absorbed into free fillet radii, one inverted -> self-crossing loop -> Inside cuts nothing silently."` + `"curve-kinds Node sampleArc fallback slip."`
- **What was wrong:** (a) Moving a geometry after deleting fillet radius dimensions inverted a free fillet into a self-crossing loop, causing Inside cuts to drop silently; (b) Node `sampleArc` fallback returned `[centre, end]` instead of `[start, end]`.
- **Cause:** (a) Solver allowed negative/inverted fillet radii (`847-B` held on branch due to 9 Fusion divergence cells); (b) `packages/core/curve-kinds.js` `sampleArc` fallback returned centre instead of start.
- **Task id(s):** `846`, `847` (Part C fixed; Part B parked)
- **Fix merge sha:** `1bb14dfc` (846 guard), `3b37ff24` (847-C)
- **Guarding test file(s):** `tests/pattern-arcs-846-node.test.js`, `tests/sample-arc-ends-847-node.test.js` (Part B test `tests/fillet-no-invert-847-node.test.js` unmerged)
- **Status:** parked (Part B fillet inversion unmerged pending Fusion divergence ruling; Part C fixed)
- **Family:** `solver`
- **Related:** BUG-018, BUG-046, BUG-059
- **History:** found 2026-11-20 (846) -> guard test 846 merged 2026-11-20 -> 847-C sampleArc merged 2026-11-21 -> 847-B fillet inversion parked on agents/solver-847-bc

### BUG-061
- **Date / turn:** 2026-11-20 (turn 3118)
- **Reported by:** worker (`841`)
- **App(s) & host:** Shaper (website, Export -> Recalculate)
- **Report:** `"fixed S3 bug: Recalculate from Export used stale Prepare pass"`
- **What was wrong:** Triggering Recalculate while on the Export stage used stale Prepare paths without reconciling Design edits first.
- **Cause:** Recalculate from Export skipped calling `followDesign` before deriving paths.
- **Task id(s):** `841`
- **Fix merge sha:** `db12734b`
- **Guarding test file(s):** `tests/insert-stl-841-node.test.js`, `tests/insert-stl-841-live.test.js`
- **Status:** fixed
- **Family:** `toolpath-geometry`
- **Related:** BUG-056

### BUG-062
- **Date / turn:** 2026-11-21 (turns 3171, 3175)
- **Reported by:** owner / advisor
- **App(s) & host:** SketchStudio (`sketch-studio.pages.dev` Cloudflare Pages build)
- **Owner's words:** `"the Sketch site has none of 829's tags"` (from `WORK-LOG.md` TURN 851; advisor found 19 consecutive Cloudflare build failures since task 829)
- **What was wrong:** The live `sketch-studio.pages.dev` site stayed stale without 829's icons and SEO meta tags because every production build failed.
- **Cause:** Task 829 added `@resvg/resvg-js` to `package.json` `devDependencies` without updating `package-lock.json`, causing Cloudflare's `npm ci` to fail (also Node version unpinned).
- **Task id(s):** `851`
- **Fix merge sha:** `27162c26`
- **Guarding test file(s):** `tests/site-identity-829.test.js`, `tests/og-card-837.test.js`
- **Status:** fixed
- **Family:** `build-deploy`
- **Related:** none

### BUG-063
- **Date / turn:** 2026-11-21 (turns 3191, 3203)
- **Reported by:** owner
- **App(s) & host:** Shaper (website, Export 3D preview)
- **Owner's words:** `"cant be right"` (turn 3191 on stepped bowl 3D preview; turn 3203 summary: `OWNER: bowl preview must look like a 3/16 bowl -> 852b: verify radius geometry (bug?)`)
- **What was wrong:** A pocket cut with a `3/16 in` corner-radius bowl bit rendered in 3D with a wide vertical wall and tall `0.5-1.4 mm` steps instead of a smooth rounded corner.
- **Cause:** `packages/core/cutter-profile.js` `cutterTerraces` sampled uniformly in `x` (6 slices), putting the widest terrace at depth `5.141 mm` instead of `3.24 mm` and turning the steepest quarter-circle section into a vertical wall.
- **Task id(s):** `852b`, `852c`
- **Fix merge sha:** `1a28cec9`
- **Guarding test file(s):** `tests/my-bits-852-node.test.js`, `tests/relief-model.test.js`
- **Status:** fixed
- **Family:** `stl-relief`
- **Related:** BUG-050, BUG-058
- **History:** reported 2026-11-21 -> initial smooth attempt reverted 2026-11-21 -> re-applied with budget + smoothStairs 852b/c 2026-11-21

### BUG-064
- **Date / turn:** 2026-11-21 (turn 3218)
- **Reported by:** advisor
- **App(s) & host:** `shaper-addin` (Fusion add-in)
- **Report:** `"Pre-existing bugs: flat+vertical cyl wall = '4 sloped faces' + slope warnings; flat+vertical planar walls = 'Faces must be parallel' refusal."`
- **What was wrong:** Selecting flat top faces plus vertical cylindrical or planar walls in Fusion Faces mode misclassified cylindrical walls as `"4 sloped faces"` and refused vertical planar walls with `'Faces must be parallel'`.
- **Cause:** `fusion_selection.py` `_classify_faces_mode` failed to filter vertical walls (normal perpendicular to reference normal) out of sloped/parallel checks.
- **Task id(s):** `SA-18`
- **Fix merge sha:** `bd8854c` (`shaper-addin`)
- **Guarding test file(s):** unknown (`shaper-addin` repo; not inspected from Sketch-Studio worktree)
- **Status:** fixed
- **Family:** `fusion-frame`
- **Related:** BUG-024, BUG-048

### BUG-065
- **Date / turn:** 2026-11-21 (turns 3221, 3230, 3234)
- **Reported by:** advisor
- **App(s) & host:** Shaper (Fusion panel)
- **Report:** `"palette restores saved work per origin: a 'top face' chip from an earlier closed Fusion doc reappeared"` / `"855 FAIL live: switch to new empty design B kept A's workspace (ops emptied) and WROTE A's project into B"` / `"Race found: a select_for_operation dialog that opens after a switch resolves tokens in the wrong design"`
- **What was wrong:** Work from one Fusion document leaked into other Fusion documents via browser storage, switching to a new empty design wrote the old design's project into it, and stale notices / wrong-design `select_for_operation` dialogs could fire across design switches.
- **Cause:** Fusion mode wrote to browser `openTabsBuffer` instead of an isolated per-design in-memory store backed by `shaper-addin/project` attributes, lacked `docToken` guards on `select_for_operation`/`save_project`, and didn't clear `#prepare-notice` on design switch.
- **Task id(s):** `855`, `855b`, `855c`, `855d` (+ `SA-19`, `SA-20` in `shaper-addin`)
- **Fix merge sha:** `daa9d117` (855/855b/855c), `65359bec` (855d) (`shaper-addin`: `a57d9eb` SA-20)
- **Guarding test file(s):** `tests/perdesign-855-node.test.js`, `tests/perdesign-855-live.test.js`
- **Status:** fixed
- **Family:** `sync`
- **Related:** BUG-013, BUG-081, BUG-082
- **History:** chip leak found in 795c 2026-11-21 -> 855 live failed switch to empty design B 2026-11-21 -> fixed 855b/855c/855d + SA-20 2026-11-21

### BUG-066
- **Date / turn:** 2026-11-21 (turn 3233)
- **Reported by:** worker (`852d`)
- **App(s) & host:** Shaper (website, `packages/core/pocket-clearing.js`)
- **Report:** `"MEASURED: morphedSpiral 70 rings = 16-31 s / ~3 GB heap, >=100 rings hang/OOM, SAME for 1/16 end mill (pre-existing core bug)"`
- **What was wrong:** Morphed spiral pocket clearing with fine tools (`1/16 in` end mill or `0.02 in` V-bit tip) took 16-31 s at 70 rings and hung or OOM'd at 100+ rings.
- **Cause:** `propagate` appended every outer ring sample onto every inner ring and stacked zero-length corner segments (`O(K^3..4)` sample growth).
- **Task id(s):** `856`
- **Fix merge sha:** `98b7819e`
- **Guarding test file(s):** `tests/pocket-morphed-perf-856-node.test.js`
- **Status:** fixed
- **Family:** `toolpath-geometry`
- **Related:** BUG-044

### BUG-067
- **Date / turn:** 2026-11-22 (turn 3286)
- **Reported by:** advisor
- **App(s) & host:** Shaper (website, Prepare)
- **Report:** `"857 RED: pocket-clearing-745-live (+phone) REAL on main+857 alone ... (857 replaced the open op's selected band / finish ring with the cut band)"`
- **What was wrong:** Task `857`'s initial Prepare cut band replaced an open operation's selected `.sk-band` footprint and finish ring.
- **Cause:** `857` modified Prepare's existing `.sk-band` styling; resolved in `857c` by keeping Prepare identical to `main` and showing the cut band / sim trail in Export Paths and 2D sim only.
- **Task id(s):** `857`
- **Fix merge sha:** `2b0b0994`
- **Guarding test file(s):** `tests/cut-band-857-node.test.js`, `tests/cut-band-857-live.test.js`
- **Status:** fixed
- **Family:** `toolpath-geometry`
- **Related:** BUG-044

### BUG-068
- **Date / turn:** 2026-11-22 (turn 3314)
- **Reported by:** advisor
- **App(s) & host:** Test harness (`tests/helpers/cdp-teardown.js`)
- **Report:** `"859 merge RED 25 unrelated (tests print ok then hang in cdp-browser teardown: taskkill failed + rmSync EPERM + linear-backoff retries ~65 s -> 90 s TIMEOUT)"`
- **What was wrong:** Live tests finished and printed `ok`, then hung in `cdp-browser` teardown for ~65 s until hitting the 90 s gate timeout.
- **Cause:** `taskkill` race (`not found`), leaked timers, and a 65 s linear-backoff `rmSync` retry loop in teardown.
- **Task id(s):** `860`
- **Fix merge sha:** `73db5ce3`
- **Guarding test file(s):** `tests/cdp-teardown-860.test.js`
- **Status:** fixed
- **Family:** `flaky-test`
- **Related:** BUG-004, BUG-069, BUG-087

### BUG-069
- **Date / turn:** 2026-11-23 (turn 3326)
- **Reported by:** advisor
- **App(s) & host:** Test suite (`tests/export-sim-801-perf-live.test.js`)
- **Report:** `"export-sim-801-perf-live fails in all 4: alone it takes 102 s > FILE_LIMIT 90 s (structural)."`
- **What was wrong:** `export-sim-801-perf-live.test.js` exceeded the gate's 90 s per-file limit even when run alone (102 s), failing four queued merges.
- **Cause:** Three heavy simulation benchmarks (wave 3D, wave passes, raster) were packed into a single test file.
- **Task id(s):** `861`
- **Fix merge sha:** `397f8070`
- **Guarding test file(s):** `tests/export-sim-801-perf-wave-3d-live.test.js`, `tests/export-sim-801-perf-wave-passes-live.test.js`, `tests/export-sim-801-perf-raster-live.test.js`
- **Status:** fixed
- **Family:** `flaky-test`
- **Related:** BUG-047, BUG-068, BUG-087

### BUG-070
- **Date / turn:** 2026-11-20 (turn 2455-6) and 2026-11-23 (turn 3336)
- **Reported by:** advisor
- **App(s) & host:** Shaper (Fusion panel & website, Prepare)
- **Report:** `"Seen: Prepare notice's first letters hidden under the Operations panel"` (turn 2455-6) / `"Prepare-notice bug"` (turn 3336, task `900`)
- **What was wrong:** The centred `#prepare-notice` banner sat underneath the `#prepare-ops` Operations card (`z-index: 7`), clipping its left characters in Fusion mode and at 860 px desktop width.
- **Cause:** `#prepare-notice` used centred positioning spanning into `#prepare-ops`'s `12..300 px` column instead of starting to its right and wrapping before the cut card column.
- **Task id(s):** `900`
- **Fix merge sha:** `5f76bbc6`
- **Guarding test file(s):** `tests/prepare-notice-900-live.test.js`
- **Status:** fixed
- **Family:** `layout-overlap`
- **Related:** BUG-078, BUG-083

### BUG-071
- **Date / turn:** 2026-11-23 (turns 3336, 3343)
- **Reported by:** advisor
- **App(s) & host:** `shaper-addin` (Fusion add-in)
- **Report:** `"SA-23 partial chamfer ... cause found (_loop_points_mm fixed 2deg arc step; r 1524 mm -> 0.051-0.080 mm > BBOX_TOL 0.05)"`
- **What was wrong:** Large-radius arcs (such as `bromont` at `r = 1524 mm`) produced partial chamfer/sloped wall matching errors in `shaper-addin`.
- **Cause:** `_loop_points_mm` sampled arcs with a fixed 2-degree angle step, producing chord sagitta error (`0.051-0.080 mm`) exceeding `BBOX_TOL` (`0.05 mm`).
- **Task id(s):** `SA-23`
- **Fix merge sha:** `05751ba` (`shaper-addin`)
- **Guarding test file(s):** unknown (`shaper-addin` repo; not inspected from Sketch-Studio worktree)
- **Status:** fixed
- **Family:** `fusion-frame`
- **Related:** BUG-024, BUG-080

### BUG-072
- **Date / turn:** 2026-11-23 (turn 3349)
- **Reported by:** owner
- **App(s) & host:** Shaper (Fusion panel)
- **Owner's words:** unknown (not quoted verbatim in log; advisor log summary: `OWNER bug: Fusion add-in stock set from geometry doesn't persist after changing another toolpath`)
- **What was wrong:** Setting a Stock operation from Fusion geometry lost the Stock's geometry (`[]`) as soon as another operation was updated via `Select in Fusion -> Update`.
- **Cause:** `apps/shaper/src/fusion-bridge.js` `buildSelectForOperationPayload` skipped `other.type === STOCK_TYPE_ID` when collecting `keepTokens`, causing the add-in to drop Stock's region from `selection_data`.
- **Task id(s):** `864` (queued initially as Yoga task 901)
- **Fix merge sha:** `57a6bce4`
- **Guarding test file(s):** `tests/stockkeep-864-live.test.js`
- **Status:** fixed
- **Family:** `stock`
- **Related:** BUG-080, BUG-088

### BUG-073
- **Date / turn:** 2026-11-23 (turn 3379; `.evidence/1002/owner-report-3380.txt` Finding 1)
- **Reported by:** owner
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (website, Design)
- **Owner's words:** unknown (not quoted verbatim in log; advisor log summary: `OWNER: rectangle doesn't start snapped on lines` and `.evidence/1002/owner-report-3380.txt` Finding 1: `[rect-tool] pointerDown` hitSnap on `_482`, `NO applySnapConstraint / pointOnLine for the FIRST corner (j890 / j892) on _482`; plus 8 `"Duplicate coincident constraint rejected"` logs)
- **What was wrong:** Drawing a 2-point rectangle with its first corner snapped to a line placed the corner on the line but never added a `pointOnLine` snap constraint, so only the opposite corner was constrained. (Also, `makeRectFromTwoJoints` + corner loop emitted 8 duplicate coincident rejections; reported separately in `867`/`869`.)
- **Cause:** `rect-tool.js` stored `state.active.startSnapTarget` on pointer down, but `handleRectPointerUp` and `finalizeRectFromActive` never called `applySnapConstraint` for the first corner (or 3-pt second click); fixed via shared `applyLockedSnap` in `base-tool.js` (with `870` fixing circle rim / polygon vertex / 3-pt slot arc point).
- **Task id(s):** `867` (and `870` for audit causes C/D/E)
- **Fix merge sha:** `e490f6f4`
- **Guarding test file(s):** `tests/rect-snap-constraint-867-node.test.js`, `tests/rect-snap-constraint-867-live.test.js`
- **Status:** fixed
- **Family:** `snap-not-applied`
- **Related:** BUG-010, BUG-074, BUG-075
- **Led to:** Audit 869 (docs/SNAP-CONSTRAINT-AUDIT-869.md) -> task 870 (circle/polygon/slot)

### BUG-074
- **Date / turn:** 2026-11-23 (turn 3380; `.evidence/1002/owner-report-3380.txt` Finding 2)
- **Reported by:** owner
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (website, Design)
- **Owner's words:** unknown (not quoted verbatim in log; advisor log summary: `OWNER report: coincident tool adds nothing (corner + offset line)` and `.evidence/1002/owner-report-3380.txt` Finding 2: `Coincident with a point then a line` -> `"Setting tool to: select" <- the tool ends on the second pick WITHOUT adding a constraint (no "[ConstraintManager] Added ..." line, no error logged; lastError null)`)
- **What was wrong:** Using the Coincident tool on a point (rectangle corner) then an offset line returned silently to Select without creating a `pointOnLine` constraint or showing an error.
- **Cause:** `packages/ui/input-handlers/constraint-tools.js` `handleCoincidentPointerDown` only handled joint+joint and joint+built-in axis, falling through silently on real lines/curves (`input-manager.js` "EXIT ON INVALID CLICK").
- **Task id(s):** `868` (plus `871` for H/V clicked line + refusal notices, and `874` for `'Sketch geometry over constrained'` notice)
- **Fix merge sha:** `2dbfaa8f` (868), `347df75c` (871), `74b1c833` (874)
- **Guarding test file(s):** `tests/coincident-868-node.test.js`, `tests/coincident-868-live.test.js`, `tests/constraint-refusals-871-node.test.js`, `tests/over-constrained-874-node.test.js`
- **Status:** fixed
- **Family:** `tool-bypasses-constraint-manager`
- **Related:** BUG-073, BUG-075, BUG-076, BUG-090
- **Led to:** Audit 869 -> tasks 871 (H/V + notices), 874 (overconstrained notice)
- **History:** reported 2026-11-23 -> Coincident fixed 868 2026-11-23 -> H/V + notices 871 2026-11-23 -> Fusion-style overconstrained notice 874 2026-11-23

### BUG-075
- **Date / turn:** 2026-11-23 (turn 3393; also audit 869 cause J)
- **Reported by:** owner
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (website, Design)
- **Owner's words:** unknown (not quoted verbatim in log; advisor log summary: `OWNER: never decided Bezier snaps only to its first anchor (762 seat's own choice) -> Bezier anchors must snap + attach like Fusion's spline / the Line tool.`)
- **What was wrong:** The Bezier pen hid and ignored all snaps except its own first anchor, placing anchors at raw unattached world coordinates.
- **Cause:** `bezier-tool.js` explicitly suppressed snaps except closing on anchor 0 (task 762 worker choice) and wasn't in `isDrawingTool` hover snapping.
- **Task id(s):** `872`
- **Fix merge sha:** `3db753ce`
- **Guarding test file(s):** `tests/bezier-snap-872-node.test.js`, `tests/bezier-snap-872-live.test.js`
- **Status:** fixed
- **Family:** `snap-not-applied`
- **Related:** BUG-010, BUG-073

### BUG-076
- **Date / turn:** 2026-11-23 (turn 3397)
- **Reported by:** worker (`871`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (website, solver & Design)
- **Report:** `"H midpoint-on-arc: solver has no arc midpoint -> now a notice; OWNER Q: solver task for arc midpoint?"`
- **What was wrong:** Midpoint constraint could not constrain a point to an arc's midpoint (solver lacked arc-midpoint support; fixed in `875` after Fusion API verified `addMidPoint(point, arc)`).
- **Cause:** `packages/core/solver/definitions.js` had no midpoint row for arcs, and `constraint-tools.js` only accepted lines for Midpoint.
- **Task id(s):** `871` (notice), `875` (solver + tool)
- **Fix merge sha:** `347df75c` (871), `500c3214` (875)
- **Guarding test file(s):** `tests/midpoint-arc-875-node.test.js`, `tests/midpoint-arc-875-live.test.js`
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-046, BUG-074
- **History:** noticed in 871 2026-11-23 (notice added) -> solver + tool fixed in 875 2026-11-24

### BUG-077
- **Date / turn:** 2026-11-23 (turn 3448)
- **Reported by:** advisor
- **App(s) & host:** `shaper-addin` (Fusion add-in)
- **Report:** `"SA-28 live: dialog CRASH (adsk.__file__ None, namespace pkg) -> sent back to SA-28 agent."`
- **What was wrong:** Opening the `Add to Shaper` dialog crashed immediately on `SA-28` when resolving Fusion's icon directory.
- **Cause:** `adsk` is a Python namespace package whose `adsk.__file__` is `None`.
- **Task id(s):** `SA-28`
- **Fix merge sha:** `482354a` (`shaper-addin`)
- **Guarding test file(s):** unknown (`shaper-addin` repo; not inspected from Sketch-Studio worktree)
- **Status:** fixed
- **Family:** `fusion-frame`
- **Related:** BUG-078

### BUG-078
- **Date / turn:** 2026-11-23 (turn 3452)
- **Reported by:** owner
- **App(s) & host:** `shaper-addin` (Fusion add-in, `Add to Shaper` dialog)
- **Owner's words:** unknown (not quoted verbatim in log; advisor log summary: `OWNER: row icon not aligned with text (icon top, text lower) -> added to SA-29.`)
- **What was wrong:** In the Fusion dialog's Selections table, each row's icon sat higher than its text label with an uneven gap.
- **Cause:** `shaper-addin.py` used a tall multi-line layout/icon column sizing that didn't align button icons with single-line text.
- **Task id(s):** `SA-29`
- **Fix merge sha:** `82cc23d` (`shaper-addin`)
- **Guarding test file(s):** unknown (`shaper-addin` repo; not inspected from Sketch-Studio worktree)
- **Status:** fixed
- **Family:** `layout-overlap`
- **Related:** BUG-070, BUG-077

### BUG-079
- **Date / turn:** 2026-11-24 (turn 3472)
- **Reported by:** owner
- **App(s) & host:** `shaper-addin` (Fusion add-in) + Shaper (Fusion panel)
- **Owner's words:** `"stupid"` (turn 3472 on the sloped-walls warning; `advisor-log.txt` also notes `'1 regions'` plural nit on turn 1902)
- **What was wrong:** Importing a Fusion body emitted a noisy sloped-walls warning (`"stupid"`), and the Shaper panel selection notice printed ungrammatical counts such as `"1 regions"` and `"0 chains"`.
- **Cause:** `fusion_selection.py` emitted an informational warning on normal sloped faces, and `fusion-bridge.js` / `fusion-import.js` formatted notices with hardcoded plural strings and zero counts instead of one `selectionCountText` builder.
- **Task id(s):** `SA-30` (`shaper-addin`), `877` (Sketch-Studio)
- **Fix merge sha:** `b903bc4` (SA-30, `shaper-addin`), `0ab16e4f` (877)
- **Guarding test file(s):** `tests/selection-notice-877-node.test.js`
- **Status:** fixed
- **Family:** `notice-wording`
- **Related:** BUG-090

### BUG-080
- **Date / turn:** 2026-11-24 (turn 3478)
- **Reported by:** owner
- **App(s) & host:** Shaper (website & Fusion panel, Export 3D board / Simulate / SVG page)
- **Owner's words:** `"a hardcoded stock dim i dont know where it comes from"` (from `WORK-LOG.md` TURN 879; advisor log summary: `OWNER: Export board huge/strange`)
- **What was wrong:** For `bromont` (whose large-radius arcs are centred at `(0, 0)` far from the part), the Export 3D board and SVG page stretched into a huge `171 x 1556 mm` strip.
- **Cause:** `apps/shaper/src/main.js` `reviewInputs` and `packages/core/shaper-export.js` `boundsOf` computed bounds over every joint in `st.joints` (including `j_origin` and arc centre joints at `(0, 0)`) instead of only the drawn shapes' geometric extent.
- **Task id(s):** `879`
- **Fix merge sha:** `8d5cef0e`
- **Guarding test file(s):** `tests/board-extent-879-node.test.js`, `tests/board-extent-879-live.test.js`
- **Status:** fixed
- **Family:** `stock`
- **Related:** BUG-071, BUG-072, BUG-088

### BUG-081
- **Date / turn:** 2026-11-24 (turn 3599)
- **Reported by:** advisor
- **App(s) & host:** `shaper-addin` (Fusion add-in ShaperHub upload relay)
- **Report:** `"Live relay probe {action:probe-sa34}: 403 Cloudflare 1010 (Python-urllib UA banned)."`
- **What was wrong:** Relaying `POST /api/shaper-upload` from the offline add-in server to `shaper-svg.pages.dev` failed with `403` (Cloudflare error `1010`).
- **Cause:** `palette_server.py` used Python's default `Python-urllib` `User-Agent` header, which Cloudflare blocks (`1010`), instead of `shaper-addin/<manifest version>`.
- **Task id(s):** `SA-34`
- **Fix merge sha:** `b32f277` (`shaper-addin`)
- **Guarding test file(s):** unknown (`shaper-addin` repo; not inspected from Sketch-Studio worktree)
- **Status:** fixed
- **Family:** `sync`
- **Related:** BUG-038, BUG-065

### BUG-082
- **Date / turn:** 2026-11-24 (turn 3608; WORK-LOG 884)
- **Reported by:** advisor (with owner ruling turn 3608)
- **App(s) & host:** Shaper (website & Fusion panel, Autosend to ShaperHub)
- **Report:** `"advisor heads-up (targets per ticked set)"` / `"replaces the last-sent file on each Generate"` (pre-dispatch spec bug: unchecked partial export would overwrite the full file on ShaperHub)
- **What was wrong:** Under the initial single-target 884 spec, generating a partial export (only some operations ticked) would overwrite the full-design file on ShaperHub.
- **Cause:** Storing one ShaperHub target per design instead of keying `hubTargets` by `tickedSetKey` (and `chunkSetKey` in `888`) and naming partial files after the ticked operations.
- **Task id(s):** `884`, `888` (adds chunkSetKey for split files)
- **Fix merge sha:** `d14b4778` (884), `a1745be1` (888)
- **Guarding test file(s):** `tests/shaperhub-keep-884-node.test.js`, `tests/shaperhub-keep-884-live.test.js`, `tests/shaperhub-keep-884-fusion-live.test.js`
- **Status:** fixed
- **Family:** `sync`
- **Related:** BUG-038, BUG-065
- **Led to:** task 888 chunkSetKey

### BUG-083
- **Date / turn:** 2026-11-24 (turn 3624)
- **Reported by:** advisor
- **App(s) & host:** Shaper (website, Prepare / Roughing card)
- **Report:** `"Findings: Prepare draws paths only for the open op (Contour sparse dashes vs 218 passes); Roughing card Layout row clipped ('erraceNested'); relief Paths view dense dark streak at left edge"`
- **What was wrong:** In Prepare, Contour operations showed only sparse thinned dashes instead of all 218 passes, and the Roughing card's `Layout` (`Terraces` | `Nested`) row was clipped into `'erraceNested'` on desktop. (The Paths dark streak was verified to be real geometry cuts on a steep cliff.)
- **Cause:** `prepare-view.js` `computeLook` drew stepped passes only as thinned travel marks (dropping rings within 16 px via `thinTravel`), and `data-row="roughLayout"` in `apps/shaper/index.html` fell onto the 4-column bit-preset grid instead of a 2-column choice row.
- **Task id(s):** `889`
- **Fix merge sha:** `76f30a8b`
- **Guarding test file(s):** `tests/relief-view-889-node.test.js`, `tests/relief-view-889-live.test.js`
- **Status:** fixed
- **Family:** `layout-overlap`
- **Related:** BUG-070

### BUG-084
- **Date / turn:** 2026-11-25 (turn 3656)
- **Reported by:** advisor
- **App(s) & host:** `shaper-addin` (Fusion add-in)
- **Report:** `"LIVE: deployed 6ba70c2, restarted add-in; extract on test freeform mesh Body1 RAISED: planeIntersection InternalValidationError when the plane misses the body (measured: max+0.5/min-0.5 raise; inside/at extremes ok)."`
- **What was wrong:** Extracting a curved-top relief body in Fusion crashed with `RuntimeError: 2 : InternalValidationError : result` when the sectioning search probed above or below the body.
- **Cause:** Fusion's `TemporaryBRepManager.planeIntersection` raises `InternalValidationError : result` (rather than returning `None`) when a plane misses a whole body, and `_brep_section.edges_at` did not catch that miss signal.
- **Task id(s):** `SA-35` (for `_brep_section.edges_at`; see BUG-089 for `_face_slicer`)
- **Fix merge sha:** `9bed1ca` (`shaper-addin`)
- **Guarding test file(s):** `tests/test_sa35_relief_orientation.py` (`shaper-addin` repo)
- **Status:** fixed
- **Family:** `fusion-frame`
- **Related:** BUG-085, BUG-086, BUG-089
- **Led to:** BUG-089 (task SA-38 _face_slicer shared miss helper)

### BUG-085
- **Date / turn:** 2026-11-25 (turn 3657)
- **Reported by:** advisor
- **App(s) & host:** `shaper-addin` (Fusion add-in viewport overlay)
- **Report:** `"FINDING: Fusion overlay of Contour = 195 stacked 20% volume walls -> solid opaque mint, paths unreadable (SA-33 stacking saturates for many-level ops)."`
- **What was wrong:** On a 195-level Contour operation, SA-33's per-segment translucent volume walls stacked into a solid opaque mint block that hid the toolpaths.
- **Cause:** Additive/alpha stacking of 195 per-level 20% opacity `CustomGraphics` walls saturates visually.
- **Task id(s):** unknown
- **Fix merge sha:** unmerged
- **Guarding test file(s):** unknown
- **Status:** open
- **Family:** `fusion-frame`
- **Related:** BUG-084, BUG-086

### BUG-086
- **Date / turn:** 2026-11-25 (turns 3667, 3671)
- **Reported by:** advisor (during owner live session turns 3666-3669)
- **App(s) & host:** `shaper-addin` (Fusion add-in) + Shaper (Fusion panel)
- **Report:** `"BUG: 2-body payload -> the relief's overlay lands BESIDE the part (offset), the box outline is on the box."`
- **What was wrong:** When selecting a sculpted relief body and a flat box together in one Single Solid Body selection, the relief's toolpaths in Fusion rendered ~36 mm too low / beside the relief body.
- **Cause:** Each body was extracted in its own frame (`depth 0` = that body's top), but the merged payload carried only one inferred frame (the box's top) instead of keeping each region's frame.
- **Task id(s):** `SA-36` (`shaper-addin`), `891` (Sketch-Studio)
- **Fix merge sha:** `542eab6f` (891; `shaper-addin` SA-36 merged prior to `a176a28`)
- **Guarding test file(s):** `tests/fusion-multibody-891-node.test.js`
- **Status:** fixed
- **Family:** `fusion-frame`
- **Related:** BUG-084, BUG-085, BUG-089
- **Led to:** BUG-089 (task SA-38 top_point per body)

### BUG-087
- **Date / turn:** 2026-11-25 (turns 3677-3706)
- **Reported by:** advisor
- **App(s) & host:** Test suite + `scripts/gate.cjs`
- **Report:** `"892 DONE ... (corpus split same checks 4768/11826; stepper mock timers; gate-shared-lock orphan sleep kill)"`, `"893 DONE ... (settledCentre helper, sidebar-drive checkFinished, fonts wait, gate retry-once...)"`, `"opselect-806 phone goStage wait"`, `"wall-time test not marked exclusive"`, `"drive-rename-live flaked 3x now"`
- **What was wrong:** Multiple live and quick tests flaked or hit the 90 s gate timeout under parallel load due to sliding animations during clicks, unwaited Drive checks/fonts/labels, orphaned sleep processes, missing `gate: exclusive` markers on wall-time tests, and `0xC0000142` helper spawn failures.
- **Cause:** Tests clicked mid-animation or asserted before async Drive/font/label state settled, slow corpus/stepper tests exceeded budgets under load, and wall-time tests ran concurrently in the shared gate.
- **Task id(s):** `892`, `893`, `895`, `896`, `899`
- **Fix merge sha:** `1b5b429e` (892), `1759a39d` (893), `26f3bde4` (895), `ac337ba6` (896), `dddd689d` (899)
- **Guarding test file(s):** `tests/gate-shared-lock-side-lane.test.js`, `tests/gate-shared-lock-main-lane.test.js`, `tests/gate-shared-lock-wait.test.js` (task 1053: `tests/gate-shared-lock.test.js` split in three on `tests/helpers/gate-lock-fixture.js`), `tests/number-stepper-730-node.test.js`, `tests/gate-start-retry-893.test.js`, `tests/stockkeep-864-live.test.js`, `tests/selection-mirror-795c-live.test.js`, `tests/drive-rename-live.test.js`
- **Status:** fixed
- **Family:** `flaky-test`
- **Related:** BUG-004, BUG-011, BUG-047, BUG-052, BUG-068, BUG-069
- **Regression of:** BUG-001 (drive-rename-live flaked 3x before 899), BUG-011 (first-click-771 flaked before 893)

### BUG-088
- **Date / turn:** 2026-11-25 (turns 3709, 3712, 3727)
- **Reported by:** advisor (merge gate `898` RED)
- **App(s) & host:** Shaper (website & Fusion panel, Operations list & Stock)
- **Report:** `"898 merge RED: REAL on branch: selection-mirror-795c undo stock 19.05!==12; split-files-888 Fusion name now 'Contour 3' (Stock row is op 1)."`
- **What was wrong:** Adding the default Stock row at the top of Fusion setups counted Stock as operation #1, shifting exported cut operation names (`Contour 2` -> `Contour 3`).
- **Cause:** `op-list` / `listNumbers` included the Stock row when numbering operations (owner ruled turn 3712: Stock row at top, unnumbered; cuts numbered without it).
- **Task id(s):** `898`
- **Fix merge sha:** open (`fde8bfe0` on branch, merging)
- **Guarding test file(s):** `tests/split-files-888-live.test.js` (inferred from log; exact 898 test file unmerged at `dddd689d`)
- **Status:** open
- **Family:** `stock`
- **Related:** BUG-072, BUG-080
- **History:** found in 898 merge gate 2026-11-25 -> unnumbered Stock fix fde8bfe0 merging 2026-11-25

### BUG-089
- **Date / turn:** 2026-11-25 (turn 3720; reported in SA-35/SA-36)
- **Reported by:** advisor / worker (`SA-36`)
- **App(s) & host:** `shaper-addin` (Fusion add-in, `fusion_selection.py`)
- **Report:** `"extract_selection ... passes the FIRST picked face's click point to EVERY face-picked body ... _face_slicer ... treats a None result of planeIntersection as a miss; the advisor measured live (2026-11-24) that Fusion RAISES RuntimeError: 2 : InternalValidationError : result"`
- **What was wrong:** In a multi-body selection without an Orientation Z pick, a second body with a curved top face read its Z normal from the first body's click point; and `_face_slicer` crashed if `planeIntersection` raised `InternalValidationError` on a miss instead of returning `None`.
- **Cause:** `extract_selection` / `extract_active_selection` carried only a single `top_point`, and `_face_slicer` did not share `_brep_section`'s `InternalValidationError` miss handler.
- **Task id(s):** `SA-38`
- **Fix merge sha:** open (`95993ff` on `shaper-addin` branch `sa-38-top-point-per-body`, awaiting merge)
- **Guarding test file(s):** `tests/test_sa38_top_point_per_body.py` (`shaper-addin` repo)
- **Status:** open
- **Family:** `fusion-frame`
- **Related:** BUG-084, BUG-086
- **Regression of:** BUG-084 (same planeIntersection miss signal missed in _face_slicer)
- **History:** found in SA-35/SA-36 2026-11-25 -> fixed on sa-38-top-point-per-body (95993ff) 2026-11-25, awaiting live check

### BUG-090
- **Date / turn:** 2026-11-25 (turn 3721; pre-reported in turn 3504)
- **Reported by:** advisor
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (website, notices)
- **Report:** `"1001 notices cleanup (SketchStudio 'Export started' + silent catches; raw 'Reason/Args/[ERR-..]' notices in dimension-tool:465, live-dimension-input:300, input-manager:1376)."`
- **What was wrong:** Dimension/input failures displayed raw developer diagnostics (`Reason:`, `Args: {...}`, `[ERR-..]`) to users, and SketchStudio emitted an unnecessary `'Export started'` toast and silent catches.
- **Cause:** `dimension-tool.js:465`, `live-dimension-input.js:300`, and `input-manager.js:1376` serialized internal diagnostic payloads into user-facing error notices.
- **Task id(s):** `1001`
- **Fix merge sha:** open
- **Guarding test file(s):** unknown (in progress)
- **Status:** open
- **Family:** `notice-wording`
- **Related:** BUG-074, BUG-079
- **History:** noticed turn 3504 (2026-11-24) -> task 1001 dispatched 2026-11-25

### BUG-091
- **Date / turn:** 2026-11-26 (audit ID `UX-04`; fixed in task `1007`)
- **Reported by:** audit `1000` (`solver-ux-audit-1000-constraints-status-undo.mjs` `M1.5`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `UX-04`: breaking a horizontal, dimensioned line left constraints behind on `[a, b]` so dragging the break point bent it into a V.
- **What was wrong:** `breakShape` split `[a, b]` into `[a, M]` + `[M, b]` without updating `state.constraints`, leaving `horizontal(a, b)` on `[a, b]` and leaving the two pieces unconstrained relative to each other.
- **Cause:** `packages/core/break.js` (`breakShape`, lines 24-58 orig) ignored `state.constraints`.
- **Task id(s):** `1007`
- **Fix merge sha:** open (`agents/trimbreak-1007`, awaiting merge)
- **Guarding test file(s):** `tests/break-constraints-ux04-node.test.js`
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-046
- **History:** found in `SOLVER-UX-AUDIT-1000` (`UX-04`) -> fixed in task `1007` (shared `transferOrientationConstraints`, `collinear` between `[shape.id, newShapeId]`, retargeted `pointOnLine` past `t`, kept whole-line distance on `[a, b]`)

### BUG-092
- **Date / turn:** 2026-11-26 (audit ID `UX-11`; fixed in task `1007`)
- **Reported by:** audit `1000` (`solver-ux-audit-1000-constraints-status-undo.mjs` `M1.6`, `M1.7`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `UX-11`: after Trim the cut end is not held to the cutting line, and a dimension across the removed span survives when shared corners keep the old endpoints alive.
- **What was wrong:** Trimming a line against a crossing or T-junction cutter left the newly created endpoint unconstrained (`dragging cutter` detached from the cut end), and trimming a shared-corner rectangle edge left the old edge width dimension (`d1=[a,b]`) alive across the removed span.
- **Cause:** `packages/core/trim.js` (`trimShape`, `keepLineConstraints`) did not track cutter IDs at intersection parameters to call `applySnapConstraint(state, mId, onShapeSnap(cutterId, pt))`, and `keepLineConstraints` only ran `removeGeometry` when endpoints became unused (`gone.length`).
- **Task id(s):** `1007`
- **Fix merge sha:** open (`agents/trimbreak-1007`, awaiting merge)
- **Guarding test file(s):** `tests/trim-constraints-ux11-node.test.js`, `tests/trim-constraints-789-node.test.js`
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-046, BUG-091, BUG-094
- **History:** `789` kept shared-corner dimensions (`BUG-046`) -> overturned by `SOLVER-UX-AUDIT-1000` (`UX-11`) -> fixed in task `1007`

### BUG-093
- **Date / turn:** 2026-11-26 (audit ID `UX-25`; fixed in task `1007`)
- **Reported by:** audit `1000` (`solver-ux-audit-1000-irregularities.mjs` `IR2.3`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `UX-25`: clicking an arc or circle with Trim or Break did nothing and showed no notice (unlike Bezier).
- **What was wrong:** Neither `trim.js` nor `break.js` supports arcs or circles, yet clicking an arc or circle with Trim/Break returned silently instead of showing a plain refusal notice.
- **Cause:** `CURVE_REFUSALS` in `packages/core/curve-kinds.js` only declared `[TOOL_MODES.TRIM]` and `[TOOL_MODES.BREAK]` entries under `bezier`, omitting `arc` and `circle`.
- **Task id(s):** `1007`
- **Fix merge sha:** open (`agents/trimbreak-1007`, awaiting merge)
- **Guarding test file(s):** `tests/trim-break-curve-refusal-ux25-node.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-079, BUG-090
- **History:** found in `SOLVER-UX-AUDIT-1000` (`UX-25`) -> fixed in task `1007` (`CURVE_REFUSALS.arc` and `CURVE_REFUSALS.circle`)
- **History (2026-11-26, task `1018`):** the arc / circle refusal is REPLACED by the owner's ruling (turn 3826): Trim and Break now take arcs and circles (BUG-190); `CURVE_REFUSALS` keeps only the Bezier, whose notice still fires (`tests/trim-break-curve-refusal-ux25-node.test.js`, Bezier only). Status stays `fixed` for the Bezier notice.

### BUG-094
- **Date / turn:** 2026-11-26 (audit ID `D-7`; fixed in task `1007`)
- **Reported by:** audit `1003` (`dimension-audit-1003-values-driven.mjs` `V2.6.deleteSharedEdge`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `D-7`: deleting one edge `L1(a,b)` of a shared-corner rectangle left point-to-line dimension `d2=[p,a,b]` and edge dimension `d1=[a,b]` hanging on the deleted line.
- **What was wrong:** Because corners `a` and `b` stayed used by surviving adjacent edges `L4` and `L2`, `removeGeometry` saw `goneJ` empty and left `H(a,b)`, `d1=[a,b]`, and point-to-line `d2=[p,a,b]` behind.
- **Cause:** `packages/core/delete-manager.js` (`removeGeometry`) only matched deleted shape IDs (`SHAPE_FIELDS`) and orphaned/deleted joint IDs (`JOINT_FIELDS`), without matching constraints/dimensions keyed by a removed line's `[a,b]` endpoint pair.
- **Task id(s):** `1007`
- **Fix merge sha:** open (`agents/trimbreak-1007`, awaiting merge)
- **Guarding test file(s):** `tests/delete-shared-edge-d7-node.test.js`
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-092
- **History:** found in `DIMENSION-AUDIT-1003` (`D-7`) -> fixed in task `1007`

### BUG-095
- **Date / turn:** 2026-11-26 (audit IDs `UX-07`, `B-5`, `D-21`; fixed in task `1007`)
- **Reported by:** audits `1000`, `1000B`, `1003` (`C2.1`, `5b`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `UX-07` / `B-5` / `D-21`: in a locked sketch, `deleteSelection(state)` still deleted selected constraints/dimensions (`delete-manager.js:182-187`).
- **What was wrong:** Even after filtering out inert entities on line 178 (`!isConstraintInert(inert, c)`), a second unconditional loop in `deleteSelection` re-pushed every constraint from `state.selectedConstraints` (deleting locked-sketch dimensions/constraints).
- **Cause:** `packages/core/delete-manager.js` lines 182-187 (orig) re-pushed all `state.selectedConstraints` without the inert/locked guard.
- **Task id(s):** `1007`
- **Fix merge sha:** open (`agents/trimbreak-1007`, awaiting merge)
- **Guarding test file(s):** `tests/delete-locked-ux07-node.test.js`
- **Status:** fixed
- **Family:** `solver`
- **History:** found in `1000` (`UX-07`), `1000B` (`B-5`), `1003` (`D-21`) -> fixed in task `1007` (removed duplicate loop)

### BUG-096
- **Date / turn:** 2026-11-26 (task 1009; `NEW-11` from task 875 / `1000`)
- **Reported by:** coverage audit (`NEW-11`) / solver UX audit `1000`
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab, `packages/core/fillet.js`)
- **Report:** `"fillet arcs are created with no sweep (fillet.js ~:520, sweep undefined)"` (`NEW-11`: fillet arc midpoint near 180 deg flips shortest-way on bite jitter; mirrored fillet inherits `sweep: undefined`).
- **What was wrong:** Fillet arcs stored no `sweep` direction boolean, so `arcSweepInfo` defaulted to the shortest arc between endpoints near 180 deg, causing bite jitter flips in `coverage-matrix` (`NEW-11`, 6 cells) and missing `sweep` on mirrored fillets (`mirror.js:37`).
- **Cause:** `packages/core/fillet.js:520` (`applyFillet`) called `makeArc(...)` without assigning `arcShape.sweep`.
- **Task id(s):** `1009`
- **Fix merge sha:** pending merge of `agents/arcsweep-1009`
- **Guarding test file(s):** `tests/fillet-sweep-1009.test.js`, `tests/coverage-matrix.test.js` (`NEW-11` removed from `KNOWN`)
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-060, BUG-098
- **History:** `NEW-11` recorded in `coverage-matrix` -> fixed in `packages/core/fillet.js:522` (`arcShape.sweep = arcSweepInfo(centerPt, tA, tB).dir > 0`), `NEW-11` removed from `KNOWN` (`2026-11-26`)

### BUG-097
- **Date / turn:** 2026-11-26 (task 1009; `UX-03` from `1000` / `1000B`)
- **Reported by:** solver UX audits `1000` / `1000B`
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab, `packages/ui/input-manager.js`)
- **Report:** `"UX-03: dragging an arc's end onto its own start snaps and adds coincident:e,s, collapsing the arc to zero sweep permanently."`
- **What was wrong:** Dragging an arc's endpoint onto its own opposite endpoint snapped onto it and created `coincident` on release, permanently collapsing the arc to zero sweep (even though the Coincident tool refused `(s, e)`).
- **Cause:** `packages/ui/input-manager.js:451` (`updateSnapTarget`) only excluded `state.drag.jointIds` when calling `toolSnap` -> `findSnap` and checking `j_origin`, so an arc's own opposite endpoint (and `j_origin` when coincident with it) remained a snap candidate.
- **Task id(s):** `1009`
- **Fix merge sha:** pending merge of `agents/arcsweep-1009`
- **Guarding test file(s):** `tests/arc-no-self-weld-1009-node.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-099
- **History:** reported in `1000` (`DR4.1`) / `1000B` -> fixed in one place at `packages/ui/input-manager.js:451-462` (`2026-11-26`)

### BUG-098
- **Date / turn:** 2026-11-26 (task 1009; `UX-05` / `B-12a` from `1000` / `1000B`)
- **Reported by:** solver UX audits `1000` (`DR4.2b`) / `1000B` (`6d`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab, `packages/core/fillet.js` + `packages/core/solver/engine.js`)
- **Report:** `"UX-05 = B-12a: dragging a corner far folds the fillet arc inside-out (centre jumps past the edge, a cusp)."`
- **What was wrong:** Without `arc.sweep` (`BUG-096`) and without checking smooth tangent orientation during drags, dragging a filleted corner past 180 deg or shrinking a free-radius fillet folded the arc into a cusp (`filletTravel <= 0`, e.g., `6d` center jumping into a cusp). Fusion live check `(a)` (L1 `(-6,0)-(-2,0)`, L2 `(-2,0)-(-2,4)`, `r=0.6`, L2 far end dragged past straight to lower right): the fillet stays tangent on its original side and its sweep grows smoothly past 180 deg to `358.85 deg` (`r=3.079`), with no cusp and no flip.
- **Cause:** `packages/core/fillet.js:520` omitted `arcShape.sweep`, and `packages/core/solver/engine.js` (`NewtonSolver.solve`) accepted `hasSpring` drag steps that turned a fillet's shared tangent transitions (`filletTravel`) to `<= 0` (`cusp`). (Note: parked `847-B` applied `_filletTurnedOut` to non-drag constraint solves too, breaking 5 `coverage-matrix` + 9 `fusion-oracle` graded cells; scoping `_keepsFillets` strictly to `hasSpring` drags preserves all Fusion-oracle and coverage-matrix green cells.)
- **Task id(s):** `1009`
- **Fix merge sha:** pending merge of `agents/arcsweep-1009`
- **Guarding test file(s):** `tests/fillet-no-cusp-drag-1009.test.js`
- **Status:** fixed (drag fold); see `BUG-060` for parked non-drag `847-B` dim-edit case
- **Family:** `solver`
- **Related:** BUG-060, BUG-096, BUG-099
- **History:** reported in `1000` / `1000B` -> confirmed against Fusion LIVE `(a)` (`358.85 deg`, `r=3.079`) -> fixed in `fillet.js:522` + `engine.js` `_keepsFillets` (`hasSpring` drags only) (`2026-11-26`)

### BUG-099
- **Date / turn:** 2026-11-26 (task 1009; `B-12b` / `EA-4` from `1000B` / task `531`)
- **Reported by:** extreme-arcs coverage (`EA-4`) & solver UX audit `1000B` (`6f`), Fusion LIVE checked `2026-11-26`
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab, `packages/core/solver/engine.js`)
- **Report:** `"B-12b / EA-4: a 10 degree arc whose end is dragged past its start wraps to ~352 degrees."`
- **What was wrong:** Dragging the endpoint of a short arc (`10 deg` in `6f`, `0.1 deg` in `EA-4` `s0.1ccw`) past its start wraps the arc to `~352-355 deg`.
  - **Fusion LIVE fact `(a)` (fillet):** L1 `(-6,0)-(-2,0)`, L2 `(-2,0)-(-2,4)` with fillet `r 0.6`, L2 far end dragged past straight to lower right -> fillet stays tangent on its original side, sweep grows smoothly to `358.85 deg` (`r=3.079`), no cusp, no flip.
  - **Fusion LIVE fact `(b)` (short arc):** `10 deg` arc (centre `(-4.5, 2.5)`, `r 1.2`), end dragged `~35 deg` past start -> arc stays short (`6.97 deg`), centre and radius re-solve to centre `(0.476, 1.207)`, `r 3.991` (no `~352 deg` wrap).
  - **Task 1009 finding (`extreme-arcs.test.js`):** once `fillet.js` sets `arc.sweep`, `f179r10` (`179 deg` corner = `1 deg` fillet) matches Fusion `(a)` (`-358.873 deg` smooth reflex loop), but `tests/harness/coverage/arcs-rows.js:129` (`Math.abs(g1.span - g0.span) > Math.PI`) still labels those 16 `f179r10` cells `EA-4`; meanwhile a Cartesian LM min-sweep clamp does not match Fusion `(b)` (which re-solves centre across the chord). `EA-4` and `EA-5` stay in `KNOWN` and `arcs-rows.js` stays unchanged pending dedicated `B-12b` solver design.
- **Cause:** Cartesian joint LM solver (`engine.js`) updates joint positions incrementally on one side of `s..e`, wrapping `arcSweepInfo` across `0 deg` to `~352 deg` instead of re-solving centre/radius across the chord as Fusion `(b)` does.
- **Task id(s):** open (deferred from `1009`)
- **Fix merge sha:** open
- **Guarding test file(s):** `tests/extreme-arcs.test.js` (`KNOWN['EA-4']`, `KNOWN['EA-5']`)
- **Status:** open, waiting for Fusion `(b)` centre-flip / `extreme-arcs` design
- **Family:** `solver`
- **Related:** BUG-097, BUG-098
- **History:** `EA-4` logged in task `531` -> Fusion LIVE `(a)` & `(b)` measured and `f179r10` vs `arcs-rows.js:129` interaction documented in task `1009` (`2026-11-26`); deferred to its own task

### BUG-100
- **Date / turn:** 2026-11-26 (audit `D-1`, task 1003 -> fixed in task 1004)
- **Reported by:** worker (`1003`, Dimension tool focused audit)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab, desktop & phone)
- **Report:** `"Audit D-1: Quick-typing 4 then 5 + Enter while placing a dimension sets the dimension to 5 instead of 45."`
- **What was wrong:** Typing a multi-digit value while placing a dimension overwrote the first digit on the second keystroke (`45` became `5`).
- **Cause:** `packages/ui/input-manager.js:1297-1298` called `anchorPlacingDimension(svgEl, state)` (which called `showEditInput` without `initialKey`, queuing `requestAnimationFrame(() => uiState.singleInput.select())`) and then immediately called `showEditInput(svgEl, state, pc, e.key)`; on the next animation frame the stale rAF selected `'4'`, so typing `'5'` replaced it.
- **Fix:** Pass `initialKey` through `anchorPlacingDimension(svg, state, initialKey)` (`packages/ui/input-handlers/dimension-tool.js`) so `packages/ui/input-manager.js` makes a single `showEditInput` call, and track/cancel `uiState.focusRafId` in `packages/ui/numeric-input-manager.js` (focusing synchronously with caret at end when `typeof initialKey === 'string'`).
- **Task id(s):** `1003` (audit), `1004` (fix)
- **Fix merge sha:** pending (`agents/dimfix-1004`)
- **Guarding test file(s):** `tests/dimension-1004-node.test.js`, `tests/dimension-1004-live.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-101, BUG-102, BUG-103, BUG-104

### BUG-101
- **Date / turn:** 2026-11-26 (audit `D-2`, task 1003 -> fixed in task 1004)
- **Reported by:** worker (`1003`, Dimension tool focused audit)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab)
- **Report:** `"Audit D-2: Clicking an already-dimensioned parallel or angle line pair re-enters placing on the existing dimension; pressing Esc permanently deletes it with zero undo."`
- **What was wrong:** Picking a line pair that already had a parallel distance or angle dimension recovered the existing constraint into `__placing`, and pressing `Esc` (or switching tools) spliced it out of `state.constraints` without an undo entry.
- **Cause:** `resetDimensionState` (`packages/ui/input-handlers/dimension-tool.js`) spliced `pc` out of `state.constraints` unconditionally instead of gating removal on `pc.__newlyPlaced === true`.
- **Fix:** Gate constraint removal and birth-snapshot discard in `resetDimensionState` (`packages/ui/input-handlers/dimension-tool.js`) on `pc.__newlyPlaced === true` so `Esc` / tool switch only removes a dimension born in the current placement and keeps an existing dimension intact.
- **Task id(s):** `1003` (audit), `1004` (fix)
- **Fix merge sha:** pending (`agents/dimfix-1004`)
- **Guarding test file(s):** `tests/dimension-1004-node.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-100, BUG-102, BUG-104

### BUG-102
- **Date / turn:** 2026-11-26 (audit `D-3`, task 1003 -> fixed in task 1004)
- **Reported by:** worker (`1003`, Dimension tool focused audit)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab)
- **Report:** `"Audit D-3: Press-drag-release placement (>250 ms) leaves __newlyPlaced = true, so a later double-click + Esc deletes the dimension."`
- **What was wrong:** Placing a dimension by press-drag-release (>250 ms) cleared `__placing` but left `__newlyPlaced = true`; later double-clicking its label and pressing `Esc` caused `numeric-input-manager.js` `handleCancel` to delete the committed dimension.
- **Cause:** `handleDimensionPointerUp` (and driven drop paths in `anchorPlacingDimension` / `dimensionPointerDown`) in `packages/ui/input-handlers/dimension-tool.js` cleared `__placing` without clearing `__newlyPlaced` / `__restoredDimension`.
- **Fix:** Route every placement-end-without-edit path (`handleDimensionPointerUp` drag-release and driven drops in `packages/ui/input-handlers/dimension-tool.js`) through a single `finishPlacementWithoutEdit(c, state)` helper that clears `__placing`, `__newlyPlaced`, `__restoredDimension`, and `placingConstraint`.
- **Task id(s):** `1003` (audit), `1004` (fix)
- **Fix merge sha:** pending (`agents/dimfix-1004`)
- **Guarding test file(s):** `tests/dimension-1004-node.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-101, BUG-104

### BUG-103
- **Date / turn:** 2026-11-26 (audit `D-5` + `D-6`, task 1003 -> fixed in task 1004)
- **Reported by:** worker (`1003`, Dimension tool focused audit)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab)
- **Report:** `"Audit D-5 + D-6: Point-first dimensions leak state.active = { mode: 'dim' }; Point -> Circle/Arc rim or switching tool mid-pick leaves pendingDimension behind and hijacks the next click into an unintended point-to-point dimension."`
- **What was wrong:** Completing a point-first dimension (`P->P`, `P->L`, `P->Axis`) left `state.active = { mode: 'dim' }` set, and clicking a circle/arc rim after a point pick or switching tools mid-pick left `dimensionState.pendingDimension` active so returning to Dimension tool and clicking a point silently dimensioned from the stale point.
- **Cause:** `packages/ui/input-handlers/dimension-tool.js` did not clear `state.active` on point-first completion or clear `pendingDimension` when a non-line shape superseded a point pick, and the shared tool-switch path did not call `resetDimensionState(state)`.
- **Fix:** Add a single `clearPointPick(state)` helper in `packages/ui/input-handlers/dimension-tool.js` called on placement start (`startPlacing`, selection start, non-line supersede, creation failure) and inside `resetDimensionState(state)`, and call `resetDimensionState(state)` via `leaveActiveTool(state, nextTool)` on tool switches.
- **Task id(s):** `1003` (audit), `1004` (fix)
- **Fix merge sha:** pending (`agents/dimfix-1004`)
- **Guarding test file(s):** `tests/dimension-1004-node.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-104

### BUG-104
- **Date / turn:** 2026-11-26 (audit `B-7` / `D-20`, tasks 1000B & 1003 -> fixed in task 1004)
- **Reported by:** worker (`1000B` solver UX audit & `1003` Dimension tool focused audit)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab, desktop & phone)
- **Report:** `"Audit B-7 / D-20: Switching tool mid-placement (ribbon button or keyboard shortcut) leaves the half-placed __placing dimension and its birth undo snapshot in the document in all 4 hosts."`
- **What was wrong:** Selecting another tool via the ribbon or a shortcut while a dimension was in `__placing` mode left the phantom dimension in `state.constraints` with `__placing = true` and a dangling undo step across SketchStudio, Shaper, Pen Plotter, and Trace.
- **Cause:** Neither `switchToTool` (`packages/ui/input-manager.js`) nor `selectTool` (`packages/ui/tool-ribbon.js`) called `resetDimensionState(state)` when leaving the Dimension tool.
- **Fix:** Extract `leaveActiveTool(state, nextTool)` in `packages/ui/input-manager.js` (calling `resetDimensionState(state)` whenever `nextTool !== TOOL_MODES.DIMENSION`, keeping re-click/re-key on Dimension active per owner ruling) and call it from `switchToTool` and `tool-ribbon.js`'s `onToolClick` branch.
- **Task id(s):** `1000B`, `1003` (audit), `1004` (fix)
- **Fix merge sha:** pending (`agents/dimfix-1004`)
- **Guarding test file(s):** `tests/dimension-1004-node.test.js`, `tests/dimension-1004-live.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-101, BUG-102, BUG-103

### BUG-105
- **Date / turn:** 2026-11-26 (audit `DD-4`, task 1003; final owner ruling turn 3764 `"leave tool"`)
- **Reported by:** worker (`1003`, Dimension tool focused audit — logged as divergence `DD-4`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab)
- **Report:** `"Audit DD-4: Pressing Esc mid-pick or mid-placement in the Dimension tool cancels the in-progress pick/placement and immediately exits to Select in one step."`
- **What was wrong:** Not a bug. Initially flagged as an unverified divergence against Fusion (`DD-4`); advisor verified Fusion 360 live on 2026-11-26 that ONE `Esc` in Sketch Dimension exits mid-pick and mid-placement, and the owner ruled (turn 3764, `"leave tool"`) to keep one-step `Esc` (cancels whatever is in progress — new dimension removed, existing dimension kept per BUG-101 — and leaves the Dimension tool).
- **Cause:** Intentional behaviour matching Fusion 360 (`packages/ui/input-manager.js` `handleEscape`).
- **Task id(s):** `1003` (audit), `1004` (ruling recorded)
- **Fix merge sha:** n/a (no code change; existing behaviour kept)
- **Guarding test file(s):** `tests/dimension-1004-node.test.js`
- **Status:** not a bug (closed; Fusion verified live 2026-11-26: one Esc exits mid-pick and mid-placement)
- **Family:** `ui-input`
- **Related:** BUG-101, BUG-104
- **History:** logged as unverified divergence `DD-4` in task 1003 -> temporary two-step `Esc` ruling turn 3759 held after live Fusion check 2026-11-26 -> final owner ruling turn 3764 `"leave tool"` closed `DD-4` as not a bug

### BUG-110
- **Date / turn:** 2026-11-26 (audit 1000B `B-15`, owner ruling turn 3741)
- **Reported by:** worker (auditor 1000B)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab, constraint tools)
- **Report:** Audit `B-15` (`docs/SOLVER-UX-AUDIT-1000B.md`): after a refused / invalid pick, Parallel, Perpendicular, Collinear, H/V, Midpoint and Symmetric dropped to Select while Coincident, Tangent and Equal stayed active.
- **What was wrong:** Refused clicks in 6 of the 9 constraint tools exited the tool back to Select instead of keeping the tool active.
- **Cause:** `packages/ui/input-manager.js:758-763` (`EXIT ON INVALID CLICK`) called `switchToTool(state, TOOL_MODES.SELECT)` whenever `handleConstraintPointerDown` returned `false`.
- **Fix:** Removed the `if (!handled) switchToTool(state, TOOL_MODES.SELECT)` exit branch in `packages/ui/input-manager.js`; constraint tools now stay active after every use or refusal (only `Esc` or picking another tool exits).
- **Task id(s):** `1005`
- **Fix merge sha:** pending (`agents/toolexit-1005`)
- **Guarding test file(s):** `tests/constraint-refusal-stay-b15-1005-node.test.js`, `tests/constraint-activation-ux15-1005-node.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-111, BUG-112
- **History:** found in audit 1000B (`B-15`) 2026-11-25 -> fixed in task 1005 2026-11-26

### BUG-111
- **Date / turn:** 2026-11-26 (audits 1000 `UX-15` / 1000B `B-14b,d` & second-click matrix, owner ruling turn 3741)
- **Reported by:** workers (auditors 1000, 1000B)
- **App(s) & host:** SketchStudio (vs Shaper, Pen Plotter, Trace)
- **Report:** Audit `UX-15` / `B-14b,d` (`docs/SOLVER-UX-AUDIT-1000.md`, `docs/SOLVER-UX-AUDIT-1000B.md`, `docs/SOLVER-UX-CROSS-1000B.md`): in SketchStudio only, re-clicking an active constraint tool's ribbon button exited to Select, H/V with a preselected line exited to Select, and Coincident cleared the selection.
- **What was wrong:** SketchStudio diverged from Shaper and Pen Plotter on constraint tool activation and re-click behaviour.
- **Cause:** SketchStudio kept its own duplicate `handleToolActivate` / `setTool` in `apps/sketchstudio/ui/ui-manager.js:26-110` wired through `onToolClick` and `defaultInputCtx.setActiveTool` / `resetToSelectTool`.
- **Fix:** Deleted `handleToolActivate`, `setTool`, `onToolClick` override, and duplicate Esc listener from `apps/sketchstudio/ui/ui-manager.js` and removed `defaultInputCtx.setActiveTool` / `resetToSelectTool` in `packages/ui/input-manager.js` so all hosts share `switchToTool`; re-clicking an active constraint tool now stays in the tool.
- **Task id(s):** `1005`
- **Fix merge sha:** pending (`agents/toolexit-1005`)
- **Guarding test file(s):** `tests/constraint-activation-ux15-1005-node.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-110, BUG-113, BUG-115
- **History:** found in audits 1000 (`UX-15`) / 1000B (`B-14b,d`) 2026-11-25 -> fixed in task 1005 2026-11-26

### BUG-112
- **Date / turn:** 2026-11-26 (audit 1000B `B-10`)
- **Reported by:** worker (auditor 1000B)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab, Midpoint tool)
- **Report:** Audit `B-10` (`docs/SOLVER-UX-AUDIT-1000B.md`): Midpoint picked on a line's own endpoint was silent and wedged its pick buffer until Esc; on an arc's own endpoint/centre it warned and exited to Select.
- **What was wrong:** Line own-endpoint picks silently left `[shape, joint]` in `selectionBuffer` so subsequent valid midpoint picks failed; arc own-endpoint picks left the curve in buffer and exited the tool.
- **Cause:** `packages/ui/input-handlers/constraint-tools.js:353-381` (`handleMidpointPointerDown`) only refused arc own endpoints (without clearing the full buffer) and had no refusal/reset path when `!endpoints.includes(midpoint)` failed on a line.
- **Fix:** Unified own-endpoint/centre refusal for both lines and arcs in `packages/ui/input-handlers/constraint-tools.js` (`handleMidpointPointerDown`): shows a plain refusal message, clears selection and `pendingConstraint`, and stays in the Midpoint tool.
- **Task id(s):** `1005`
- **Fix merge sha:** pending (`agents/toolexit-1005`)
- **Guarding test file(s):** `tests/midpoint-own-end-b10-1005-node.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-110
- **History:** found in audit 1000B (`B-10`) 2026-11-25 -> fixed in task 1005 2026-11-26

### BUG-113
- **Date / turn:** 2026-11-26 (audits 1000 `UX-14` / 1000B `B-14a`)
- **Reported by:** workers (auditors 1000, 1000B)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab, Equal tool)
- **Report:** Audit `UX-14` / `B-14a` (`docs/SOLVER-UX-AUDIT-1000.md`, `docs/SOLVER-UX-AUDIT-1000B.md`): pressing `E` with 2 preselected shapes applied Equal (or refused an invalid pair) while clicking the Equal ribbon button ignored the 2-shape preselection.
- **What was wrong:** Ribbon button and `E` shortcut ran separate code paths with different preselection behaviour.
- **Cause:** `packages/ui/input-manager.js:1363-1385` handled 2-shape Equal preselection only in the `E` keydown branch, while `switchToTool` / `handleToolActivate` only inspected single-item preselections.
- **Fix:** Moved `tool.equal` and `tool.horizontalVertical` into `TOOL_SHORTCUTS` -> `switchToTool` -> `activateConstraintTool` (`packages/ui/input-handlers/constraint-tools.js`), which handles 2-shape Equal preselection identically for ribbon clicks and the `E` key across all hosts.
- **Task id(s):** `1005`
- **Fix merge sha:** pending (`agents/toolexit-1005`)
- **Guarding test file(s):** `tests/equal-preselect-ux14-1005-node.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-111, BUG-115
- **History:** found in audits 1000 (`UX-14`) / 1000B (`B-14a`) 2026-11-25 -> fixed in task 1005 2026-11-26

### BUG-114
- **Date / turn:** 2026-11-26 (audit 1000B `B-14c`)
- **Reported by:** worker (auditor 1000B)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab, H/V tool)
- **Report:** Audit `B-14c` (`docs/SOLVER-UX-AUDIT-1000B.md`): adding a duplicate H/V via preselection + `H` key or H/V ribbon button was silent, while clicking the line in the H/V tool showed `"Sketch geometry over constrained"`.
- **What was wrong:** Duplicate H/V gave different user feedback depending on whether preselection or click-in-tool was used.
- **Cause:** `packages/core/constraint-manager.js:1022` (`ConstraintManager.addHorizontalOrVertical`) passed `{ source: 'auto-detect' }`, which bypassed the `opts.source === 'toolbar'` duplicate notice at `constraint-manager.js:223`.
- **Fix:** Changed `ConstraintManager.addHorizontalOrVertical`'s default source in `packages/core/constraint-manager.js:1022` to `'toolbar'`, so preselect + `H`, preselect + H/V ribbon, and H/V tool click all emit the same over-constrained notice.
- **Task id(s):** `1005`
- **Fix merge sha:** pending (`agents/toolexit-1005`)
- **Guarding test file(s):** `tests/hv-dup-notice-b14c-1005-node.test.js`
- **Status:** fixed
- **Family:** `notice-wording`
- **Related:** BUG-079, BUG-111
- **History:** found in audit 1000B (`B-14c`) 2026-11-25 -> fixed in task 1005 2026-11-26

### BUG-115
- **Date / turn:** 2026-11-26 (audit 1000B `B-6`)
- **Reported by:** worker (auditor 1000B)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab, constraint preselection)
- **Report:** Audit `B-6` (`docs/SOLVER-UX-AUDIT-1000B.md`): preselecting a joint then activating Parallel and clicking a line created a corrupt `parallel` constraint with a joint ID in `shapes[0]`; preselecting a circle then activating H/V caused a nonsensical second-point refusal on a line click.
- **What was wrong:** Incompatible single-item preselections were stuffed into `pendingConstraint.firstElement` without validating element kind/shape type for the chosen constraint tool.
- **Cause:** `packages/ui/input-manager.js:1568-1585` (and deleted `apps/sketchstudio/ui/ui-manager.js:62-98`) assigned any single selected joint or shape into `pendingConstraint.firstElement`, and `handleShapeConstraintPointerDown` (`constraint-tools.js:136`) did not verify `firstElement.type === 'shape'`.
- **Fix:** Added a declared `CONSTRAINT_PRESELECT` table in `packages/ui/input-handlers/constraint-tools.js` (`activateConstraintTool`) that refuses invalid single preselections with a plain warning, leaves `firstElement: null` and the tool active, plus guarded `firstElement.type === 'shape'` in `handleShapeConstraintPointerDown`.
- **Task id(s):** `1005`
- **Fix merge sha:** pending (`agents/toolexit-1005`)
- **Guarding test file(s):** `tests/constraint-preselect-b6-1005-node.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-111, BUG-113
- **History:** found in audit 1000B (`B-6`) 2026-11-25 -> fixed in task 1005 2026-11-26

### BUG-120
- **Date / turn:** 2026-11-26 (audit IDs `UX-01`, `B-2`, `D-17`; fixed in task `1006`)
- **Reported by:** audits `1000` (`D9.1`, `D9.2`), `1000B` (`2b`), `1003` (`V2.4.toggle.Href->Drv`, `Vref->Drv`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `UX-01` / `B-2` / `D-17`: making a horizontal or vertical reference dimension on a diagonal Driving set its value to the slanted length (50 on a 30 x 40 diagonal), so the shape jumped (`b (30,40) -> (50,40)`).
- **What was wrong:** the promotion re-measured every joint-pair distance as the aligned length, whatever its mode.
- **Cause:** `packages/core/dimension-seams.js` `toggleDriving` hand-rolled its own measurement (`getDist` for any 2-joint distance), not the one the label and the Parameters table read (`#core/constraint-verifier.js` `measureDimension`).
- **Fix:** `toggleDriving` takes the value `measureDimension` gives (H / V: `|dx|` / `|dy|`), then re-solves; the hand-rolled branches are gone.
- **Task id(s):** `1006`
- **Fix merge sha:** open (`agents/driving-1006`, awaiting merge)
- **Guarding test file(s):** `tests/driving-reference-1006-node.test.js` (section 1)
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-121, BUG-122
- **History:** found in `1000` (`UX-01`), `1000B` (`B-2`), `1003` (`D-17`) -> fixed in task `1006`

### BUG-121
- **Date / turn:** 2026-11-26 (audit ID `B-3`, part of `D-17`; fixed in task `1006`)
- **Reported by:** audits `1000B` (`2c`, `2d`), `1003` (`V2.4.toggle.ParRef->Drv`, `PtAxisRef->Drv`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `B-3`: making a MOVED line-line or point-to-axis reference dimension Driving snapped the geometry back to the value it was born with (`55 -> 20`, `60 -> 25`).
- **What was wrong:** the promotion had no line-line branch at all, and its point-to-line branch read `state.joints`, where the axis ends (`j_origin`, `j_ref_x`) are not: the stale value stayed and the solve moved the geometry to it.
- **Cause:** `packages/core/dimension-seams.js` `toggleDriving` (same hand-rolled measurement as BUG-120).
- **Fix:** the same one change as BUG-120: `measureDimension` (line-line perpendicular distance; an axis resolved in the scene).
- **Task id(s):** `1006`
- **Fix merge sha:** open (`agents/driving-1006`, awaiting merge)
- **Guarding test file(s):** `tests/driving-reference-1006-node.test.js` (section 2)
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-120, BUG-122
- **History:** found in `1000B` (`B-3`) and `1003` (`D-17`) -> fixed in task `1006`

### BUG-122
- **Date / turn:** 2026-11-26 (audit ID `D-4`; fixed in task `1006`)
- **Reported by:** audit `1003` (`V2.4.toggle.AngAxisRef->Drv`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `D-4`: making an angle-to-axis reference dimension Driving collapsed the line to the origin (`b = (0, -0)`).
- **What was wrong:** the promotion looked the axis (`ref_axis_x` / `ref_axis_y`) up in `state.shapes`, where it is not, so the stale value stayed and the solve folded the line.
- **Cause:** `packages/core/dimension-seams.js` `toggleDriving` angle branch (same hand-rolled measurement as BUG-120).
- **Fix:** new `#core/constraint-verifier.js` `measureAngleDimension` (`{ value, sector, parallel }`, axes resolved in the scene: the sector under the label, as before; parallel lines 0 / 180), the one angle measurement: `measureDimension` reads its value, `toggleDriving` its value and sector.
- **Task id(s):** `1006`
- **Fix merge sha:** open (`agents/driving-1006`, awaiting merge)
- **Guarding test file(s):** `tests/driving-reference-1006-node.test.js` (section 3)
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-120, BUG-121
- **History:** found in `1003` (`D-4`) -> fixed in task `1006`

### BUG-123
- **Date / turn:** 2026-11-26 (audit IDs `UX-08`, `B-4`, `D-19`; fixed in task `1006`)
- **Reported by:** audits `1000` (`D9.3b`, `IR2.1`), `1000B` (`P8-A`, `2a`), `1003` (`V2.4.ctxToggle`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `UX-08` / `B-4` / `D-19`: Driving <-> Reference (context menu) and Lock / Unlock (F, the ribbon Lock, the context menu) recorded no undo step: Ctrl+Z undid the edit before (it deleted a line drawn before the lock), and a switch to Reference lost the dimension's formula for good.
- **What was wrong:** neither change took a snapshot before it.
- **Cause:** `packages/core/dimension-seams.js` `toggleDriving` and `packages/ui/input-manager.js` `toggleFixedSelection` (the one Lock / Unlock every way calls) never called `saveState`.
- **Fix:** each records ONE undo step (`#core/sketch-model.js` `recordUndo`, the shared undo path) before it changes anything; a refused switch, and a Lock that changes no point, record none.
- **Task id(s):** `1006`
- **Fix merge sha:** open (`agents/driving-1006`, awaiting merge)
- **Guarding test file(s):** `tests/driving-reference-1006-node.test.js` (sections 4a, 4b)
- **Status:** fixed
- **Family:** `solver`
- **History:** found in `1000` (`UX-08`), `1000B` (`B-4`), `1003` (`D-19`) -> fixed in task `1006`

### BUG-124
- **Date / turn:** 2026-11-26 (audit ID `UX-16`, part `a` of `D-25`; fixed in task `1006`)
- **Reported by:** audits `1000` (`D5.1`, `L2.desktop`, `L2.phone`), `1000B` cross (`MAIN1001.UX16`), `1003` (`V2.4.autoRef.redundantAngleTri`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `UX-16`: double-clicking an existing driving dimension the sketch already determines (a line with both ends locked) never opened its box and silently made it a Reference, with no undo step and (since task 1001) no message.
- **What was wrong:** the birth rule "a dimension placed on a quantity the sketch already determines is born driven" ran on every open of the value box, a double-click on an existing dimension included.
- **Cause:** `packages/ui/numeric-input-manager.js` `showEditInput`: the `isDimensionDetermined` demotion was not limited to a just-placed dimension.
- **Fix:** the demotion runs only for a dimension being born (`__newlyPlaced`); an existing driving dimension opens its box like any other. A typed value the sketch cannot take is refused by the existing edit refusal ("Can't set to 70 — d1 is already determined by the other constraints. Reverted."), nothing changes, no undo step.
- **Task id(s):** `1006`
- **Fix merge sha:** open (`agents/driving-1006`, awaiting merge)
- **Guarding test file(s):** `tests/driving-reference-1006-node.test.js` (section 5)
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-125, BUG-126
- **History:** found in `1000` (`UX-16`); toast removed by task 1001, silent demotion left (`1000B` cross) -> fixed in task `1006`

### BUG-125
- **Date / turn:** 2026-11-26 (audit IDs `DIV-03`, `DD-3`; fixed in task `1006`)
- **Reported by:** audits `1000` (`D3.1`-`D3.3`), `1003` (`DD-3`, `V2.4.autoRef.redundantAngleTri`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `DIV-03` / `DD-3`: double-clicking a Reference dimension did nothing at all: no box, no message (owner rule: no result = bug).
- **What was wrong:** the value box refused to open for a reference without a word.
- **Cause:** `packages/ui/numeric-input-manager.js` `showEditInput` returned at once for a reference (`if (constraint.isDriven || constraint.driven) return;`).
- **Fix:** a reference opens the same box READ-ONLY (mode `'view'`), on its label, showing what its label shows (`#core/constraint-verifier.js` `measureDimension`), with the hint "Reference dimension: measured, not typed. To type a value, make it Driving (right-click it, or touch and hold)." Enter, Esc or a press outside closes it; nothing changes, no undo step. Chosen over offering the Driving / Reference choice because it reuses the box, its placement and its hint line (the menu's actions live in input-manager, which the box cannot call).
- **Task id(s):** `1006`
- **Fix merge sha:** open (`agents/driving-1006`, awaiting merge)
- **Guarding test file(s):** `tests/driving-reference-1006-node.test.js` (section 6), `tests/reference-dim-box-1006-live.test.js` (desktop mouse 1280 x 800, phone touch 390 x 844), `tests/dimension-redundant-driven-node.test.js` (section 2 updated)
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-124
- **History:** found in `1000` (`DIV-03`) and `1003` (`DD-3`) -> fixed in task `1006`

### BUG-126
- **Date / turn:** 2026-11-26 (audit IDs `B-9`, part `a` of `D-25`; fixed in task `1006`)
- **Reported by:** audits `1000B` (`B-9`, `XB-9`), `1003` (`V2.4.autoRef.redundantAngleTri`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `B-9` / `D-25`: a redundant Angle dimension (90 between an H and a V line, or an angle of a triangle whose three sides are dimensioned) was born Driving, while every redundant distance is born Reference.
- **What was wrong:** the birth rank test (a dimension the existing driving constraints already determine comes in as a Reference) was asked for distances only.
- **Cause:** `packages/core/constraint-manager.js` `createConstraint`: the `isDistanceRedundant` test was guarded by `type === DISTANCE`.
- **Fix:** the same test for `DISTANCE` and `ANGLE` (the types `isDimensionDetermined` reads): one rule.
- **Task id(s):** `1006`
- **Fix merge sha:** open (`agents/driving-1006`, awaiting merge)
- **Guarding test file(s):** `tests/driving-reference-1006-node.test.js` (section 7)
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-124
- **History:** found in `1000B` (`B-9`) and `1003` (`D-25`) -> fixed in task `1006`

### BUG-140
- **Date / turn:** 2026-11-26 (audit `DD-1` / `DIV-01` / `B-19a`, tasks 1000, 1000B & 1003; owner ruling turn 3760 -> fixed in task 1008)
- **Reported by:** worker (`1000` solver UX audit, `1003` Dimension tool audit); owner ruling turn 3760
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab, desktop & phone)
- **Report:** `"Circle dimensions default to Radius (R) while the draw-time circle box asks for a Diameter; Fusion 360 gives a circle a Diameter (Ø, SketchDiameterDimension) and an arc a Radius (R)."`
- **What was wrong:** A click on a circle in the Dimension tool, `D` with a circle selected, and the circle's draw-time box (which asks a DIAMETER) all made a RADIUS dimension (`R 20`); a typed diameter formula was rewritten to `(d1) / 2`.
- **Cause:** Three creators each built the radial dimension params by hand (`dimension-tool.js` `startShapeDimension`, `circle-tool.js` x2) with `isRadius: true` and the radius as value; the model already carried `isDiameter` (solver, label `Ø`, slot width) but no creator for a circle set it.
- **Fix:** ONE decision, `radialDimensionParams(shape, radius)` in `packages/core/constraints.js`: a circle gets `isDiameter` and value = 2 x radius, an arc stays a radius. `dimension-tool.js` and `circle-tool.js` take their params from it (the draw-time box now keeps the typed formula as typed: no `(x) / 2`). Two readers that took a radial value as the radius now read a diameter (`constraint-manager.js` EQUAL conflict check, `live-dimension-input.js` sandbox check: BUG-146). Saved designs with a circle Radius dimension are read as stored (no migration). `tool-ops.js` (the template recipe builder) keeps its radius dimensions on purpose. Fusion's right-click Radius/Diameter toggle was NOT added (needs hunks in `input-manager.js` / `dimension-seams.js`, files in other seats' hands).
- **Task id(s):** `1000`, `1000B`, `1003` (audit), `1008` (fix)
- **Fix merge sha:** pending (`agents/dimpicks-1008`)
- **Guarding test file(s):** `tests/dimpicks-1008-node.test.js` (1a-1g), `tests/dimpicks-1008-live.test.js`; updated `tests/creation-boxes.test.js`, `tests/live-box-names-876-node.test.js`, `tests/harness/coverage/inventory.js`
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-146

### BUG-141
- **Date / turn:** 2026-11-26 (audit `D-8`, task 1003 -> fixed in task 1008)
- **Reported by:** worker (`1003`, Dimension tool focused audit)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab, desktop & phone)
- **Report:** `"Audit D-8: circle and arc rims cannot be picked as 1st or 2nd pick for point-circle, line-circle, circle-circle distances; clicking a rim drops a radius or a line length instead."`
- **What was wrong:** A circle / arc rim was never a pick for a distance: point then rim, rim then point, line then rim, rim then line, rim then rim all made the circle's own size dimension (or a line length) instead of the distance.
- **Cause:** `dimension-tool.js` only upgraded a line's length preview (line / point second pick); a circle's size preview and a pending point pick had no second-pick path for a rim (a non-line shape just superseded the pending point).
- **Fix:** In `packages/ui/input-handlers/dimension-tool.js`: `upgradeRadialToDistance` (a circle's / arc's size preview + a point, line or other rim = the distance from its CENTRE), a pending point + a rim (Case B2), a line preview + a rim (2b2); all end in the shared creators `createPointPointDimension` (extracted from the point-to-point case, now the ONE creation) and `createPointLineDimension`. Centre distances only (no tangent distance; unverified vs Fusion). A point that is the circle's own centre / rim, or a second click on its own rim, is still the circle's own dimension / a drop. Behaviour change: a click on a point, line or another rim while a circle's size is being placed now starts that distance instead of dropping the label there.
- **Task id(s):** `1003` (audit), `1008` (fix)
- **Fix merge sha:** pending (`agents/dimpicks-1008`)
- **Guarding test file(s):** `tests/dimpicks-1008-node.test.js` (item 2), `tests/dimpicks-1008-live.test.js`; `tests/dimension-1004-node.test.js` D-5b comments updated
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-140

### BUG-142
- **Date / turn:** 2026-11-26 (audit `D-10`, task 1003 -> fixed in task 1008)
- **Reported by:** worker (`1003`, Dimension tool focused audit)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab, desktop & phone)
- **Report:** `"Audit D-10: existing dimension labels cannot be dragged while the Dimension tool is active; near a line on phone the press can start a duplicate dimension."`
- **What was wrong:** In the Dimension tool a single press on an existing label did nothing (it fell through to the shape under it, which could start a new dimension); the label could only be moved in the Select tool.
- **Cause:** `dimension-tool.js` ended the label branch with a comment ("let the selection tool handle dragging") and no drag; the drag start existed only inline in `selection-tools.js`.
- **Fix:** `startDimensionLabelDrag` (exported from `dimension-tool.js`) is the ONE start of a label press-drag; `selection-tools.js` now calls it too (its inline copy removed) and the Dimension tool's press on a label starts it (not while a dimension is being placed: its own label is under the pointer and the press drops it). Pattern labels still have no drag. One undo step per drag (`dragDimensionLabel`).
- **Task id(s):** `1003` (audit), `1008` (fix)
- **Fix merge sha:** pending (`agents/dimpicks-1008`)
- **Guarding test file(s):** `tests/dimpicks-1008-node.test.js` (item 3), `tests/dimpicks-1008-live.test.js` (desktop mouse + phone touch)
- **Status:** fixed
- **Family:** `ui-input`

### BUG-143
- **Date / turn:** 2026-11-26 (audit `D-13`, task 1003 -> fixed in task 1008)
- **Reported by:** worker (`1003`, Dimension tool focused audit; extends `B-13`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab)
- **Report:** `"Audit D-13: a circle with only a Reference radius dimension behaves differently when clicked in the Dimension tool than a circle with no dimension; a reference dimension blocks adding a driving one."`
- **What was wrong:** Clicking a circle that carried only a Reference dimension re-offered that reference (the created one was refused as a duplicate and the tool grabbed the last constraint in the list); no new driving dimension could be placed.
- **Cause:** `hasConstraint` (`packages/core/constraints.js`, DISTANCE radial duplicate check) counted any radial dimension on the shape as a duplicate, and `hasDrivingDistanceForShape` (`dimension-tool.js`) counted a reference as "driving".
- **Fix:** A reference radial dimension no longer blocks a new driving one (`hasConstraint`), and `hasDrivingDistanceForShape` ignores references: a circle with only a reference behaves like a circle with none (a new driving Diameter is placed; the reference stays). Not changed (found, not asked): a circle that already has a DRIVING dimension still re-offers it by the last-constraint fallback in `startShapeDimension`.
- **Task id(s):** `1003` (audit), `1008` (fix)
- **Fix merge sha:** pending (`agents/dimpicks-1008`)
- **Guarding test file(s):** `tests/dimpicks-1008-node.test.js` (item 4)
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-140

### BUG-144
- **Date / turn:** 2026-11-26 (audit `D-14`, task 1003 -> fixed in task 1008)
- **Reported by:** worker (`1003`, values & driven-ness audit)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab)
- **Report:** `"Audit D-14: while editing a value, clicking a Reference dimension inserts its name, so a formula can depend on a reference (then fails with 'd3 is a reference dimension')."`
- **What was wrong:** Clicking a Reference dimension's label in the value box inserted its name (`d1 + d3`); the formula was then refused by the parser only after the insert.
- **Cause:** `handleOutsidePress` (`packages/ui/numeric-input-manager.js`) inserted the name of any clicked dimension other than the one being edited.
- **Fix:** `refusesReferenceName(dim)` in `numeric-input-manager.js`: a click on a Reference dimension inserts nothing and the hint under the box says "dN is a reference dimension: a formula cannot use it" (both the edit box and the draw-time boxes go through the same branch). A driving dimension still inserts. (Fusion's rule is unverified.)
- **Task id(s):** `1003` (audit), `1008` (fix)
- **Fix merge sha:** pending (`agents/dimpicks-1008`)
- **Guarding test file(s):** `tests/dimpicks-1008-node.test.js` (item 5)
- **Status:** fixed
- **Family:** `ui-input`

### BUG-145
- **Date / turn:** 2026-11-26 (audit `D-15`, task 1003 -> fixed in task 1008)
- **Reported by:** worker (`1003`, values & driven-ness audit)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab)
- **Report:** `"Audit D-15: Tab in the dimension edit box leaves it without saving what was typed (box stays open, value unchanged)."`
- **What was wrong:** Typing a value and pressing Tab moved focus out of the box and committed nothing.
- **Cause:** The single-input `keydown` handler (`packages/ui/numeric-input-manager.js`) handled Enter and Escape only.
- **Fix:** In the dimension EDIT box Tab commits exactly as Enter (same `handleCommit`, one undo step) and keeps focus (`preventDefault`). The autocomplete list still takes Tab first when open; the draw-time single boxes and the two-field boxes are unchanged. (Fusion: Tab moves to the next field after committing; unverified.)
- **Task id(s):** `1003` (audit), `1008` (fix)
- **Fix merge sha:** pending (`agents/dimpicks-1008`)
- **Guarding test file(s):** `tests/dimpicks-1008-node.test.js` (item 6)
- **Status:** fixed
- **Family:** `ui-input`

### BUG-146
- **Date / turn:** 2026-11-26 (found by task 1008 while making circles Diameter dimensions)
- **Reported by:** worker (`1008`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab)
- **Report:** `"EQUAL between a circle with a Diameter dimension (40) and a circle with a Radius dimension (20) was refused as 'conflicting fixed dimensions (40.0 vs 20.0)'; the live-dimension sandbox compared a diameter edit with the radius."`
- **What was wrong:** Two readers took a radial dimension's value as the radius even when it is a diameter (`isDiameter`, already true for the Slot width): the EQUAL conflict check and the live-dimension sandbox error.
- **Cause:** `ConstraintManager.validateParams` EQUAL `getDriving` returned `c.value`; `live-dimension-input.js` `validateWithSandbox` measured `s.radius` against the edit value.
- **Fix:** Both read the radius (`c.value / 2`) / the diameter (`radius * 2`) when `c.isDiameter`.
- **Task id(s):** `1008`
- **Fix merge sha:** pending (`agents/dimpicks-1008`)
- **Guarding test file(s):** `tests/dimpicks-1008-node.test.js` (1g)
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-140

### BUG-147
- **Date / turn:** 2026-11-26 (found by task 1008 merge check: `tests/coverage-matrix.test.js` after merging main)
- **Reported by:** advisor / clerical merge agent (1008)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab)
- **Report:** `"Clicking a dimensioned arc, then a line, silently deleted the arc's radius."`
- **What was wrong:** With the new rim picks (BUG-141), a placement's second pick spliced out the dimension being placed; when the first pick had created nothing (the arc / circle already has a driving dimension) that dimension was the EXISTING radius.
- **Cause:** `startShapeDimension` (`dimension-tool.js`) falls back to `state.constraints[last]` when `createConstraint` refuses, then stamped it as born in this placement (`finalizeDimBirth`), and `discardPlacingLength` spliced any placing dimension out.
- **Fix:** `discardPlacingLength` discards only a dimension born in the placement (`__newlyPlaced === true`, the rule of `resetDimensionState`'s Esc); `startShapeDimension` no longer stamps a re-offered existing dimension as born (and drops the birth snapshot). Tab in a reference dimension's read-only `view` box closes it like Enter.
- **Open hazard (NOT fixed here, by ruling):** the `c = res || state.constraints[last]` fallback itself (in `startShapeDimension` and `createPointPointDimension`): when nothing is created, the LAST constraint of any kind is taken as the dimension; it is only the right one by luck. A circle that already has a driving dimension re-offers whatever constraint is last.
- **Task id(s):** `1008`
- **Fix merge sha:** pending (`agents/dimpicks-1008`)
- **Guarding test file(s):** `tests/dimpicks-1008-node.test.js` (7, 8)
- **Status:** fixed (fallback hazard open)
- **Family:** `ui-input`
- **Related:** BUG-141, BUG-143

---

### BUG-130
- **Date / turn:** 2026-11-26 (audit ID `D-9`; fixed in task `1010`)
- **Reported by:** audit `1003` (`V2.6.angleArrows`, `L1.visual.desktop`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `D-9`: both arrowheads of an angle dimension point 90 degrees off (radial instead of along the arc).
- **What was wrong:** The two arrow polygons of every angle dimension were built with their base spread along the tangent and set back along the radial, so each arrowhead pointed along the radius (`dotRadial=+-1, dotTangent=0`).
- **Cause:** `packages/ui/svg-renderer.js` (angle dimension, 'Draw Arrows'): the tangent and radial vectors were swapped in the two `<polygon>` strings; now one `arcArrow` helper builds both (tip on the arc end, base one arrow length back along the arc).
- **Task id(s):** `1010`
- **Fix merge sha:** open (`agents/display-1010`, awaiting merge)
- **Guarding test file(s):** `tests/angle-arrows-d9-node.test.js`, `tests/dim-visuals-d9-d12-d16-live.test.js` (desktop + phone)
- **Status:** fixed
- **Family:** `dimension-display`
- **History:** found in `1003` (`D-9`) -> fixed in task `1010`

---

### BUG-131
- **Date / turn:** 2026-11-26 (audit ID `D-12`; investigated in task `1010`)
- **Reported by:** audit `1003` (`V2.6.radiusLeader`, `L1.visual.desktop`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `D-12`: the radius dimension's leader line runs into / under its own `R 18` text (`leaderCrossesText: true`).
- **What was wrong:** nothing found. The probe's `leaderCrossesText` compares the leader's bounding box with the bounding box of the ROTATED text, which overlap for any diagonal leader that ends next to the text. Against the text's real rotated box (it sits above its baseline point by the font ascent, `dim-placement.js placeDimText`) the leader ends `DIM_TEXT_GAP_PX` (3 px) clear of it: node run `leader end vs the text box: along=-0.000 across=-0.456 half box 0.746 x 0.271; clear by 0.185 world units`, phone and desktop live runs clear by 0.46 / 1.51 world units. Task 636's `tests/radius-diameter-label-beside-leader.test.js` already asserts that gap.
- **Cause:** none (audit false positive). A first attempt that stopped the leader at the text box was reverted: it left the leader touching the box and broke the task 636 / 448 tests for no visible gain.
- **Task id(s):** `1010`
- **Fix merge sha:** none (no code change)
- **Guarding test file(s):** `tests/radius-leader-d12-node.test.js` and `tests/dim-visuals-d9-d12-d16-live.test.js` (pin: the leader ends outside the text's real box; they pass before and after)
- **Status:** not reproduced
- **Family:** `dimension-display`
- **History:** reported in `1003` (`D-12`) -> not reproduced in task `1010`

---

### BUG-132
- **Date / turn:** 2026-11-26 (audit ID `D-16`; fixed in task `1010`)
- **Reported by:** audit `1003` (`L1.visual.desktop`, `svg-renderer.js:2701,2751,2813`, `hover-manager.js:38-48`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `D-16`: a narrow dimension label such as `5` (6 x 15 px) has a tiny hover / click area.
- **What was wrong:** `dimLabelAt` tested the pointer against the label's exact drawn box only, so a 6 px wide value was almost impossible to hit, most of all with a finger.
- **Cause:** `packages/ui/hover-manager.js` `dimLabelAt`: no minimum hit size. It now grows every label's box to at least `DIM_LABEL_MIN_HIT_PX` (24 px) either way; hover, click, double-click edit and touch all go through this one function.
- **Task id(s):** `1010`
- **Fix merge sha:** open (`agents/display-1010`, awaiting merge)
- **Guarding test file(s):** `tests/dim-label-hit-d16-node.test.js`, `tests/dim-visuals-d9-d12-d16-live.test.js` (desktop hover + phone tap, Shaper)
- **Status:** fixed
- **Family:** `dimension-display`
- **History:** found in `1003` (`D-16`) -> fixed in task `1010`

---

### BUG-133
- **Date / turn:** 2026-11-26 (audit ID `UX-20`; fixed in task `1010`)
- **Reported by:** audit `1000` (`DR3.0`, `L3.desktop`, `L3.phone`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `UX-20`: an over-constrained triangle (sides 50 / 40 / 120) shows no conflict colour: L1 black, L2/L3 blue, no conflict class.
- **What was wrong:** The renderer coloured geometry only by DOF (free blue / fully rigid black / locked); a constraint the solver could not satisfy changed nothing on the canvas.
- **Cause:** `packages/ui/svg-renderer.js` shape colour rule had no conflict state. The app has no geometry conflict colour of its own; its conflict red is `--sk-error` (the over-constrained notice, the Design panel's failing-constraint rows), so geometry bound by an unsatisfied constraint is now drawn `var(--sk-error, #ef4444)` (`CONFLICT_COLOR`). The set comes from one new helper, `unsatisfiedConstraints` in `packages/core/constraint-verifier.js` (the solver's own `conflicts` rule: non-driven, residual above `VERIFIER_TOLERANCE`), mapped to shapes with `constraintTargets`. Hover and selection colours still win; the Clean display profile (no status colours) is unchanged.
- **Task id(s):** `1010`
- **Fix merge sha:** open (`agents/display-1010`, awaiting merge)
- **Guarding test file(s):** `tests/conflict-colour-ux20-node.test.js`
- **Status:** fixed
- **Family:** `dimension-display`
- **History:** found in `1000` (`UX-20`) -> fixed in task `1010`

---

### BUG-134
- **Date / turn:** 2026-11-26 (audit ID `B-20b`; fixed in task `1010`)
- **Reported by:** audit `1000B` (`1b FIXED-ENDPOINTS BEZIER`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `B-20b`: a Bezier with both end points fixed turns black ("fully constrained") although its two control points still move.
- **What was wrong:** `analyzeConstraintStatus` decided a shape is fixed / constrained from its joints alone; a Bezier's joints are its two ends only, its control points `c1` / `c2` are plain shape data (shapes.js) that no constraint or lock holds.
- **Cause:** `packages/core/constraint-status.js` shape loop: a bezier is now treated like a circle with a free radius (`radiusFree`), so it never enters `fixedShapes` / `constrainedShapes`. Nothing can fix a Bezier's control points today, so there is no case in which it is black.
- **Task id(s):** `1010`
- **Fix merge sha:** open (`agents/display-1010`, awaiting merge)
- **Guarding test file(s):** `tests/bezier-fixed-ends-b20b-node.test.js`
- **Status:** fixed
- **Family:** `solver`
- **History:** found in `1000B` (`B-20b`) -> fixed in task `1010`. Behaviour change: a Bezier on a locked sketch (every end joint fixed) is drawn in the free blue instead of the locked colour.

---

### BUG-135
- **Date / turn:** 2026-11-26 (audit IDs `UX-29`, `D-26`; fixed in task `1010`)
- **Reported by:** audits `1000` (`D1.4`, `D1.6`), `1003` (`V2.3.bad.d2 * 2`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `UX-29`: typing `d1 * 2` into `d1` shows the bare hint `d1 -> d1` (one item, nothing to cycle).
- **What was wrong:** The cycle refusal's message was the raw path joined with `->`; for a name that reads itself the path is the same name twice.
- **Cause:** `packages/core/parameters.js` `cycleError`: a one-item cycle now reads `d1 refers to itself`; a loop through several names still shows its path (`d1 -> d2 -> d1`).
- **Task id(s):** `1010`
- **Fix merge sha:** open (`agents/display-1010`, awaiting merge)
- **Guarding test file(s):** `tests/cycle-hint-ux29-node.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in `1000` (`UX-29`), `1003` (`D-26`) -> fixed in task `1010` (one-item case only; the multi-name path text is unchanged, existing tests assert it)

---

### BUG-136
- **Date / turn:** 2026-11-26 (audit ID `B-20c`; fixed in task `1010`)
- **Reported by:** audit `1000B` (F7, `snap-detection.js:187`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `B-20c`: `JOINT_PRIORITY_RADIUS = 15` is not scaled by the touch boost, so on a phone a line under the finger beats a point 15-30 px away.
- **What was wrong:** Every other snap reach of `findSnap` grows by `snapBoostFor(isTouch)` (task 562); the joint-over-line priority radius stayed 15 px.
- **Cause:** `packages/ui/snap-detection.js` `findSnap`: `JOINT_PRIORITY_RADIUS = 15` -> `15 * boost` (30 px for a touch); the header comment lists it with the other scaled reaches.
- **Task id(s):** `1010`
- **Fix merge sha:** none (B-20c reverted in task `1010`)
- **Guarding test file(s):** none yet
- **Status:** open
- **Family:** `snap-not-applied`
- **History:** found in `1000B` (`B-20c`); a fix (`15 * boost`) was tried in task `1010` and REVERTED by the advisor: needs a touch design, a flat 30 px point priority breaks line picks near endpoints (coincident-868-live, offset-fusion-match-667-live, pattern-params-694-live, toast-done-689-live fail with it). Task `1020` (BUG-210) narrowed WHICH points get the 15 px priority: an end of a curve or a point on the curve under the pointer keeps it, and a point that ends no curve and lies beside that curve competes on distance. The radius itself and its touch scaling are unchanged: still open.

---

### BUG-137
- **Date / turn:** 2026-11-26 (audit IDs `UX-27`, `B-18b`; fixed in task `1010`)
- **Reported by:** audits `1000` (`IR4.3`), `1000B` (`P5-B`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `UX-27` / `B-18b`: an arc has no midpoint snap (a line has one); hovering the middle of an arc gives a plain `shape` snap.
- **What was wrong:** `findSnap` offered a midpoint candidate for lines only; and `applySnapConstraint` / `previewSnapConstraint` would have built a line-style Midpoint on an arc's first two joints (centre, start).
- **Cause:** `packages/ui/snap-detection.js` `findSnap`: the line's midpoint-or-shape rule is now one closure (`offerMidpointOrShape`) used by lines and arcs; an arc offers `arcSweepMidpoint` (the middle of its drawn sweep). `packages/core/snap-constraints.js` midpoint apply / preview: an arc target gives the arc form `{ joint, shape }` (task 875's Midpoint on an arc).
- **Task id(s):** `1010`
- **Fix merge sha:** open (`agents/display-1010`, awaiting merge)
- **Guarding test file(s):** `tests/arc-midpoint-snap-ux27-node.test.js`, `tests/snap-display-1010-live.test.js` (desktop + phone: hover the arc's midpoint with the Line tool)
- **Status:** fixed
- **Family:** `snap-not-applied`
- **History:** found in `1000` (`UX-27`), `1000B` (`B-18b`) -> fixed in task `1010`. Behaviour change: every tool that uses `findSnap` now offers the midpoint of an arc, as of a line (hover marker, and the point gets a Midpoint constraint on a click / drop).

---

### BUG-138
- **Date / turn:** 2026-11-26 (audit ID `B-18a`; fixed in task `1010`)
- **Reported by:** audit `1000B` (`P5-A`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `B-18a`: the snap preview shows the midpoint of a line but a rectangle corner dragged to it ends elsewhere.
- **What was wrong:** The drag loop pulled the dragged point to a locked snap only for `joint`, `line`, `shape`, `grid` and axis snaps; a `midpoint` snap was previewed (and its constraint added on release) but never used as the point's position while dragging. Measured before the fix: the corner sat at (0.0568, 3.9470) instead of the previewed midpoint (0, 4).
- **Cause:** `packages/ui/input-handlers/selection-tools.js` (drag step, the snap-point whitelist): `midpoint` was missing for a CLUSTER drag (a corner of coincident joints), which infers nothing (task 584) so has no other way to reach the midpoint; added for that drag type only (a single-joint drag gets the midpoint from findInference, unchanged (tests/drag-attached-inference-node.test.js)). The cluster now sits exactly on the previewed point, and the release applies that same snap.
- **Task id(s):** `1010`
- **Fix merge sha:** open (`agents/display-1010`, awaiting merge)
- **Guarding test file(s):** `tests/drag-midpoint-snap-b18a-node.test.js`, `tests/snap-display-1010-live.test.js` (desktop: a joint dragged to a line midpoint is at (0, 8) during the drag and after release)
- **Status:** fixed
- **Family:** `snap-not-applied`
- **History:** found in `1000B` (`B-18a`) -> fixed in task `1010` -> task `1045`: a rectangle's corner is ONE shared joint now (a JOINT drag, no cluster), so the cluster-only rule missed it again (`tests/drag-midpoint-snap-b18a-node.test.js` measured (0.0568, 3.9470) again); the rule is a CORNER drag now (`selection-tools.js` `cornerDrag`: a cluster, or a point two or more curves share; it infers nothing and takes the midpoint snap), the test passes again. The corner rule comes from task `584` (a cluster drag infers nothing) and task `1010` (its midpoint snap); in Fusion a rectangle corner IS one shared point, so it now also covers the points that were shared before task 1045: polygon / slot / fillet corners, imports, mirror / pattern copies (advisor ruling 2026-11-27: kept).

---

### BUG-150
- **Date / turn:** 2026-11-26 (audit ID `UX-12`; fixed in task `1011`)
- **Reported by:** audit `1000` (`DR2.3`) and `1000B` cross-review
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `UX-12`: dragging a fully-constrained (0-DOF) item moves nothing and records no undo step, but wipes `state.redoStack` (`1 -> 0`).
- **What was wrong:** `ensureDragUndo` called `state.saveState` on the first pointer move (which clears `redoStack` and evicts the oldest history entry at `maxHistory`), and `settleDragUndo` discarded the no-op snapshot on pointer-up without restoring `redoStack` or any evicted entry.
- **Cause:** `packages/ui/input-handlers/selection-tools.js` (`ensureDragUndo` / `settleDragUndo`): now saves `undoEvicted` and `undoRedo` before `saveState` and restores both plus `_notifyHistory()` when `settleDragUndo` discards a no-op snapshot (same pattern as `packages/core/dimension-seams.js`).
- **Task id(s):** `1011`
- **Fix merge sha:** open (`agents/drag-1011`, awaiting merge)
- **Guarding test file(s):** `tests/drag-noop-redo-ux12-1011-node.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in `1000` (`UX-12`), confirmed in `1000B` -> fixed in task `1011`; task `1030` (BUG-322): the hand copy of the Redo branch in `settleDragUndo` is gone, the ONE rule in `packages/core/sketch-state.js` (`discardSnapshotAt` gives back the Redo its save cleared) covers the no-op drag; guard re-run: `drag-noop-redo-ux12-1011-node: ok`

### BUG-151
- **Date / turn:** 2026-11-26 (audit ID `UX-22`; fixed in task `1011`)
- **Reported by:** audit `1000` (`DR6.3a`) and `1000B` cross-review
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `UX-22`: selecting a fixed/locked item together with a free item and dragging freezes the free item (`max move 0`).
- **What was wrong:** `getDragDOF` returned `{ lockX: true, lockY: true }` for the entire group drag whenever ANY single selected joint was fixed or 0-DOF.
- **Cause:** `packages/ui/input-handlers/selection-tools.js` (`getDragDOF` / `pullDrag`): for a multi-selection group drag (`drag.group`), held/0-DOF members are excluded into `movable`; the drag locks only when every member is held (e.g. a full-locked user group or an all-fixed selection), axis locks apply only when every movable member is locked on that axis, and `pullDrag` pulls only `movable` joints.
- **Task id(s):** `1011`
- **Fix merge sha:** open (`agents/drag-1011`, awaiting merge)
- **Guarding test file(s):** `tests/drag-mixed-selection-ux22-1011-node.test.js`, `tests/chain-select-move-node.test.js` (section 2b updated from old all-locked rule)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in `1000` (`UX-22`), confirmed in `1000B` -> fixed in task `1011`. Behaviour change: multi-selecting fixed and free geometry now moves the free items while fixed/0-DOF items stay put (previously the whole selection was locked).

### BUG-152
- **Date / turn:** 2026-11-26 (audit ID `UX-23`; fixed in task `1011`)
- **Reported by:** audit `1000` (`DR6.2a/b`) and `1000B` cross-review
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `UX-23`: a fast 1-step flick on a line's body skips sub-moves and stalls far behind an equivalent flick on its joint (`(56.89, 19.07)` vs `(-12.73, 58.63)`).
- **What was wrong:** Two causes: (1) `handleSelectionPointerMove` gated `MAX_DRAG_STEP` sub-moves on `state.joints.has(state.drag.id)`, which is always false for a body drag (`state.drag.id` is a shape ID); (2) `NewtonSolver.bodyDragTarget` projected `rank === 1` body drags onto the instantaneous linear tangent `f.dir`, discarding the off-tangent pull on curved 1-DOF motion (such as a rotating distance-constrained line).
- **Cause:** `packages/ui/input-handlers/selection-tools.js` (`handleSelectionPointerMove`): include `state.drag.body` in the `MAX_DRAG_STEP` sub-move check; `packages/core/solver/definitions.js` (`BODY_POINTS` / `RIM_POINT.projectRank1: true`) and `packages/core/solver/engine.js` (`bodyDragTarget`): restrict the `rank === 1` instantaneous tangent projection to rim drags (`kind.projectRank1`), so line body drags do not stall on curved 1-DOF motion while fixed-end arc tangential flings stay bounded.
- **Task id(s):** `1011`
- **Fix merge sha:** open (`agents/drag-1011`, awaiting merge)
- **Guarding test file(s):** `tests/drag-body-flick-ux23-1011-node.test.js`, `tests/drag-step-cap.test.js` (case 5 updated)
- **Status:** fixed
- **Family:** `solver`
- **History:** found in `1000` (`UX-23`), confirmed in `1000B` -> fixed in task `1011`. Behaviour change: body drags now step through `MAX_DRAG_STEP` sub-moves like joint drags and do not project curved 1-DOF body targets onto the instantaneous tangent.

### BUG-153
- **Date / turn:** 2026-11-26 (audit ID `UX-09`; fixed in task `1011`)
- **Reported by:** audit `1000` (`DR6.4a/b`) and `1000B` cross-review
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `UX-09`: when an arc centre `c` is coincident with a line endpoint `p`, dragging the point translates the arc rigidly (`r 30 -> 30`) or shrinks its radius (`r 30 -> 22.374`) depending on joint Map / z-order.
- **What was wrong:** `handleJointSelection` checked `s.joints[0] === hitJoint.id` instead of checking the coincident cluster, so hitting `p` omitted the arc's rim joints from `arcRims` / `carried`.
- **Cause:** `packages/ui/input-handlers/selection-tools.js` (`handleJointSelection`): changed `s.joints[0] === hitJoint.id` to `cluster.has(s.joints[0])` so dragging any joint coincident with an arc centre translates the arc rigidly (and pivots cleanly when one rim is held), consistent with Fusion (task 584).
- **Task id(s):** `1011`
- **Fix merge sha:** open (`agents/drag-1011`, awaiting merge)
- **Guarding test file(s):** `tests/drag-arc-centre-coincident-ux09-1011-node.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in `1000` (`UX-09`), confirmed in `1000B` -> fixed in task `1011`

### BUG-154
- **Date / turn:** 2026-11-26 (audit IDs `UX-10`, `B-12d`; fixed in task `1011`)
- **Reported by:** audit `1000` (`DR4.3b`) and `1000B` (`6c`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `UX-10` / `B-12d`: dragging mirrored geometry rotates and translates a FREE mirror line (`ML m1 (0,-50) -> (8.135,-49.643)`).
- **What was wrong:** Dimension edits held free mirror lines via `solveGivingWay` (task 611), but interactive drags left free mirror-line endpoints as free solver unknowns, so least-change solves tilted/shifted the mirror line instead of moving only the mirrored pair.
- **Cause:** `packages/core/solver/engine.js` (`NewtonSolver.solve` / `_mirrorLineDragHolds`): during any active drag (`dragOpt` or `j.dragTarget`), temporarily holds every free driving `symmetric` constraint's mirror-line endpoints (restored in `finally`) unless the mirror line itself is being dragged (by its body, an endpoint, or a joint coincident with an endpoint).
- **Task id(s):** `1011`
- **Fix merge sha:** open (`agents/drag-1011`, awaiting merge)
- **Guarding test file(s):** `tests/drag-mirror-line-stay-ux10-1011-node.test.js`
- **Status:** fixed
- **Family:** `solver`
- **History:** found in `1000` (`UX-10`) and `1000B` (`B-12d`) -> fixed in task `1011`. Behaviour change: dragging mirrored geometry keeps a free mirror line stationary; dragging the mirror line itself still moves it freely.

---

### BUG-160
- **Date / turn:** 2026-11-26 (audit IDs `UX-06`, `B-1`; fixed in task `1012`)
- **Reported by:** audits `1000` (`IR2.1.C1`) & `1000B` (`1a`, `LIVE-1`, `LIVE-P2-1`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab, desktop & phone)
- **Report:** `UX-06` / `B-1`: Lock (`F` / ribbon / context menu) on a circle reported `locked: true` and switched the menu to `"Unlock"`, yet the circle stayed blue (1 DOF) and its rim dragged freely (`r: 20 -> 40.026`).
- **What was wrong:** `toggleFixedSelection` only set `j.fixed = true` on `s.joints` (a circle's centre joint), leaving its scalar `radius` unknown free in the solver, while `selectionLockState` checked only joints and falsely reported `locked: true` (including on origin-centred circles with free radii).
- **Cause:** No unified lock declaration for scalar-radius circles (`packages/core/lock-state.js`), `hasRadiusUnknown` in `packages/core/solver/engine.js` did not exclude `s.fixed`, `cachedFreedom` in `packages/core/constraint-status.js` did not include `s.fixed` in its cache key, and `input-manager.js` / `svg-renderer.js` only checked `s.joints`.
- **Fix:** Added single source of truth `packages/core/lock-state.js` (`isJointLocked`, `isScalarRadiusCircle`, `shapeLockJoints`, `isShapeLocked`, `lockTargets`); `toggleFixedSelection` / `selectionLockState` (`packages/ui/input-manager.js`) lock/unlock both centre and `circle.fixed` in one undo step; `packages/core/solver/engine.js` (`hasRadiusUnknown`, `_sizeTerm`, constant-radius `distance`/`equal`) and `packages/core/solver/definitions.js` treat locked circle radii as constants; `packages/core/constraint-status.js` includes `s.fixed` in `cachedFreedom`; `packages/ui/svg-renderer.js` renders locked circles in `LOCKED_LINE_COLOR` via `isShapeLocked`. Also verified Arc lock keeps centre, radius, and endpoints fixed.
- **Task id(s):** `1012`
- **Fix merge sha:** pending (`agents/lock-1012`)
- **Guarding test file(s):** `tests/lock-1012-node.test.js`, `tests/lock-1012-live.test.js`
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-123, BUG-161
- **History:** found in `1000` (`UX-06`) & `1000B` (`B-1`) -> undo step added in `1006` (`BUG-123`) -> circle radius lock + single source of truth fixed in `1012`

### BUG-161
- **Date / turn:** 2026-11-26 (audit ID `UX-26`; fixed in task `1012`)
- **Reported by:** audit `1000` (`S1.1`) & `1000B` cross-exam (`UX-26`); originally noted in task `524`
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab, desktop & phone)
- **Report:** `UX-26`: after filleting two locked lines `L1`, `L2`, `L1` stayed in `fixedShapes` (0 DOF), yet `selectionLockState(L1)` returned `{ has: true, locked: false }` and the context menu falsely offered `"Lock"` instead of `"Unlock"`.
- **What was wrong:** `applyFillet` replaced each locked line's corner joint with an unlocked tangent joint (`jTA`, `jTB`, kept unlocked so the fillet radius stays editable) while keeping the locked corner as `arc.filletSharp` held on each line via `pointOnLine`; both `selectionLockState` and `svg-renderer.js` checked only `s.joints.every(j => j.fixed)` and missed the locked virtual sharp.
- **Cause:** `packages/ui/input-manager.js` (`selectionLockState`, `toggleFixedSelection`) and `packages/ui/svg-renderer.js` each checked raw `s.joints` separately instead of sharing one lock predicate.
- **Fix:** Unified lock state in `packages/core/lock-state.js` (`shapeLockJoints` resolves an unlocked fillet tangent end to its fillet's locked virtual sharp `arc.filletSharp` when held on the shape by `pointOnLine`), shared by `selectionLockState`, `toggleFixedSelection`, and `svg-renderer.js`. Filleted locked lines stay locked & green (`LOCKED_LINE_COLOR`), the fillet arc stays unlocked & constrained-black, fillet radius edits continue to work, and Unlock/Undo operate cleanly in one step.
- **Task id(s):** `1012`
- **Fix merge sha:** pending (`agents/lock-1012`)
- **Guarding test file(s):** `tests/lock-1012-node.test.js`, `tests/lock-1012-live.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-123, BUG-160
- **History:** noted in task `524` -> logged in `1000` (`UX-26`) & confirmed in `1000B` cross-exam -> fixed in `1012`

---

### BUG-170
- **Date / turn:** 2026-11-26 (audit ID `UX-21`; fixed in task `1014`)
- **Reported by:** audits `1000` (`C1.13`), `1000B` (`CROSS UX-21`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `UX-21`: one conflicted triangle `(50, 40, 120)` blocks adding `Horizontal` (or driving dimensions) on unrelated free line `L4` with `"Sketch geometry over constrained"`.
- **What was wrong:** `ConstraintManager._sandboxVerify` judged global `engine.solve().error` across every disconnected component, and `createConstraint` checked global `_solveRes.converged === false` / `mangled` against every constraint in the sketch.
- **Cause:** `packages/core/constraint-manager.js`: added `_componentConstraints` (reusing `creation-placement.js` `constraintOperands`) so `_sandboxVerify` evaluates only the candidate constraint's connected component (and relative deltas against baseline), and `createConstraint` checks `unsatisfiedConstraints` restricted to `created` and newly-violated constraints (`!unsatisfiedBefore.has(oc)`).
- **Task id(s):** `1014`
- **Fix merge sha:** open (`agents/misc-1014`, awaiting merge)
- **Guarding test file(s):** `tests/constraint-logic-1014-node.test.js`
- **Status:** fixed
- **Family:** `solver`
- **History:** found in `1000` (`C1.13`), `1000B` -> fixed in task `1014`. Probe `CROSS UX-20 & UX-21` before: `l4HorizontalBlocked=true`, `[overconstrained]`; after: `l4HorizontalBlocked=false`, `l4Toasts=[]`.

---

### BUG-171
- **Date / turn:** 2026-11-26 (audit ID `UX-02`; fixed in task `1014`)
- **Reported by:** audits `1000` (`D7.1`, `L1`), `1003` (`V2.3.rect500to4`), `1000B` (`CROSS UX-02`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `UX-02`: shrinking a `500 x 40` rectangle's width `d1` to `4 mm` is falsely refused with `"Can't set to 4 — 4.00 would collapse a line to a point. Reverted."`.
- **What was wrong:** `findCollapsedShape` exempted the dimensioned side `L1` (`a-b`) but judged the opposite side `L3` (`c-d`) by `COLLAPSE_RATIO = 0.01` alone (`4 < 500 * 0.01 = 5`).
- **Cause:** `packages/core/constraint-verifier.js` (`findCollapsedShape`): separated length/radius/chord check `fellSize` (`now[k] < Math.min(COLLAPSE_ABS_SIZE, was[k] * COLLAPSE_RATIO)` with `COLLAPSE_ABS_SIZE = 0.02` mm) from angular sweep ratio `fellAngle`, so only a genuine collapse toward zero (`< 0.02 mm`) is refused while valid large shrink edits like `500 -> 4 mm` succeed.
- **Task id(s):** `1014`
- **Fix merge sha:** open (`agents/misc-1014`, awaiting merge)
- **Guarding test file(s):** `tests/constraint-logic-1014-node.test.js`
- **Status:** fixed
- **Family:** `solver`
- **History:** found in `1000` (`UX-02`), `1003`, `1000B` -> fixed in task `1014`. Probe `CROSS UX-02` before: `valAfter4=500`, `would collapse a line to a point`; after: `valAfter4=4`, `t4=[]`.

---

### BUG-172
- **Date / turn:** 2026-11-26 (audit ID `B-11`; fixed in task `1014`)
- **Reported by:** audits `1000B` (`F2`), `CROSS-1000` (`XB-11`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `B-11`: Coincident on an arc and its own centre or endpoint silently adds a `pointOnLine` (`polCount: 1, toasts: []`), while a line refuses the same pick with `Sketch geometry over constrained`.
- **What was wrong:** `applyPointOnShape` only checked `shape.type === 'line' && shape.joints.some(j => cluster.has(j))`.
- **Cause:** `packages/ui/input-handlers/constraint-tools.js` (`applyPointOnShape`): removed the `shape.type === 'line' &&` filter so own-joint picks on arcs, circles, and lines alike hit the same `announceOverConstrained()` refusal.
- **Task id(s):** `1014`
- **Fix merge sha:** open (`agents/misc-1014`, awaiting merge)
- **Guarding test file(s):** `tests/constraint-logic-1014-node.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in `1000B` (`B-11`), `CROSS-1000` (`XB-11`) -> fixed in task `1014`. Probe `XB-11` before: `arcOwn={"pol":1,"toasts":[]}`; after: `arcOwn={"pol":0,"toasts":["[overconstrained] Sketch geometry over constrained"]}`.

---

### BUG-173
- **Date / turn:** 2026-11-26 (audit ID `B-17`; fixed in task `1014`)
- **Reported by:** audits `1000B` (`P6`), `CROSS-1000` (`XB-17`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `B-17`: Tangent between same-tier `line:free` and `circle:sized` always moves the circle regardless of pick order (`WHO_MOVES['tangent-line-circle'].tie` is `"second"`).
- **What was wrong:** `handleTangentPointerDown` passed only `{ line: line.id, circle: circle.id }` (discarding `[s1.id, s2.id]` pick order), `constraints.js` dropped `shapes` when `{ line, circle }` were present, and `creation-placement.js` always read `[c.line, c.circle]` first.
- **Cause:** `packages/ui/input-handlers/constraint-tools.js` (`handleTangentPointerDown`) now passes `{ line, circle, shapes: [s1.id, s2.id] }`, `packages/core/constraints.js` preserves `shapes` on `TANGENT` `{ line, circle }` records, and `packages/core/creation-placement.js` (`tangent-line-circle`) reads `c.shapes` when present so same-tier ties move the second-picked shape per `WHO_MOVES`.
- **Task id(s):** `1014`
- **Fix merge sha:** open (`agents/misc-1014`, awaiting merge)
- **Guarding test file(s):** `tests/constraint-logic-1014-node.test.js`
- **Status:** fixed
- **Family:** `fusion-frame`
- **History:** recast by `CROSS-1000` (`B-17`: `free+free` always moves line like Fusion 200/200; same-tier `line:free + circle:sized` tie failed) -> fixed in task `1014`. Probe `XB-17.tie-lineFree-circleSized.C-then-L` before: `lineMoved=0, circleMoved=25`; after: `lineMoved=25, circleMoved=0`.

---

### BUG-174
- **Date / turn:** 2026-11-26 (audit ID `B-16`; fixed in task `1014`)
- **Reported by:** audits `1000B` (`P5`), `CROSS-1000` (`XB-16`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `B-16`: double-clicking a pattern's label in the Dimension tool opens `#dimInput` instead of the pattern values dialog (Select tool's behavior).
- **What was wrong:** `dimensionPointerDown` omitted the `isPatternConstraint(constraint)` check that `selection-tools.js` has on `.dim-label` double-click.
- **Cause:** `packages/ui/input-handlers/dimension-tool.js` (`dimensionPointerDown`) now dispatches `isPatternConstraint(constraint)` double-clicks to `editPatternFromLabel(svg, state, constraint)` (same as Select) and consumes non-placing pattern-label presses; `packages/ui/svg-renderer.js` (`patternLabels`) also uses `pointer` cursor in Dimension tool.
- **Task id(s):** `1014`
- **Fix merge sha:** open (`agents/misc-1014`, awaiting merge)
- **Guarding test file(s):** `tests/constraint-logic-1014-node.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in `1000B` (`B-16`), `CROSS-1000` (`XB-16`) -> fixed in task `1014`. Probe `XB-16` before: `dimInputOpened=true`; after: `dimInputOpened=false` (opens pattern values dialog).

---

### BUG-180
- **Date / turn:** 2026-11-26 (audit ID `UX-17`; fixed in task `1013`)
- **Reported by:** audits `1000` (`IR8.1a/b/c`, `IR8.4`, `D1.1/D1.2`), `CROSS-1000B` (`UX-17`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `UX-17`: draw-time value boxes diverge from the dimension edit box: (a) typing `w = 50` in the Line draw-time box is refused with the self-contradictory hint `"=" only as  name = value  at the start` while the edit box accepts it; (b) typing `-5` or `0` keeps draw-time boxes open with inline `#dimHint` while the edit box closes and discards typed text with a toast; (c) `#dimComplete` autocomplete works in the edit box but not in draw-time boxes.
- **What was wrong:** `evaluateBoxText` called `parseInput(text, { allowAssign: false })`, `expression.js` emitted `"=" only as name = value at the start` even when `allowAssign` was `false`, `previewDimensionInput` omitted the value-domain check (`dimensionValueRefusal`, so `-5`/`0` fell through to `commitDimensionEdits` + toast + `hideInput`), and `numeric-input-manager.js` gated `#dimComplete` completion strictly on `mode === 'edit'` and `singleInput`.
- **Cause:** ONE shared parse/validate/autocomplete path: `packages/core/parameters.js` exports `dimensionValueRefusal` (used by `previewDimensionInput`, `evaluateBoxText`, and `commitDimensionEdits`), `evaluateBoxText` supports `name = expr` (dimension naming + O4 user-param update) with `expression.js` reporting `"=" is not allowed here` when `allowAssign: false`, `packages/ui/parameter-completion.js` accepts a dynamic input getter, and `packages/ui/numeric-input-manager.js` binds the ONE `#dimComplete` list to `#dimInput`, `#dualInput` fields, and external Fillet/Offset boxes while passing `detail.names` / `detail.assigns` to drawing tools via `base-tool.js` (`liveName`, `liveAssign`, `applyLiveAssign`).
- **Task id(s):** `1013`
- **Fix merge sha:** open (`agents/boxes-1013`, awaiting merge)
- **Guarding test file(s):** `tests/boxes-parity-ux17-1013-node.test.js`, `tests/boxes-parity-ux17-1013-live.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in `1000` (`UX-17`) -> fixed in task `1013`. Probes before: `IR8.1b` `invalid=true, hint="\"=\" only as name = value at the start", shapes=1`, `D1.1/D1.2` `box closed toasts [...]`, `IR8.4` `draw-time box=false vs edit box=true`; after: `IR8.1b` `invalid=false, hint="", shapes=2`, `D1.1/D1.2` `box STAYS OPEN hint "a length must be more than 0" toasts []`, `IR8.4` `draw-time box=true vs edit box=true`.

---

### BUG-181
- **Date / turn:** 2026-11-26 (audit ID `UX-18`; fixed in task `1013`)
- **Reported by:** audits `1000` (`D8.1`, `D8.2`), `CROSS-1000B` (`UX-18`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `UX-18`: in an inch document (`DOC_UNIT = 'in'`), a refused dimension edit's warning toast prints raw internal millimetres (`"Can't set to 2540"` for `100 in`, `"-50.8"` for `-2 in`).
- **What was wrong:** `handleCommit` interpolated raw base-unit `pv.value` directly into `Can't set to ${pv.value} ... Reverted.`.
- **Cause:** `packages/ui/numeric-input-manager.js` (`handleCommit`): formats `pv.value` with `quantityText(pv.value, dimensionUnit(target, docUnit()), 'unit')`, using the existing document-unit formatter (decimal inches `"100 in"`, fractional `100"`, millimetres `"100 mm"`, degrees `"180 deg"`).
- **Task id(s):** `1013`
- **Fix merge sha:** open (`agents/boxes-1013`, awaiting merge)
- **Guarding test file(s):** `tests/refusal-units-ux18-1013-node.test.js`
- **Status:** fixed
- **Family:** `units`
- **History:** found in `1000` (`UX-18`) -> fixed in task `1013`. Probe `D8.1` before: `Can't set to 2540 — conflicts with distance. Reverted.`; after: `Can't set to 100 in — conflicts with distance. Reverted.`.

---

### BUG-182
- **Date / turn:** 2026-11-26 (audit ID `B-19b/c/e`; fixed in task `1013`)
- **Reported by:** audits `1000B` (`P9`), `CROSS-1000` (`XB-19b/c/e`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `B-19b/c/e`: draw-time and modify boxes drop or reject typed formulas: (b) Polygon `d1 / 2` evaluates once, drops the formula, and creates no radius dimension; (c) Slot `slot-c2c` / `slot-overall` drop span dim+formula and all slot modes drop width formula; (e) Fillet and Offset boxes call `parseUnit` and reject formulas like `d1 / 2`.
- **What was wrong:** `polygon-tool.js` never stored `radiusExpression` or created a driving radial `DISTANCE` constraint; `slot-tool.js` only created a span dim for `CENTER_POINT` and never stored `widthExpression` on `widthDim`; `fillet.js` / `offset.js` called `parseUnit` and accepted no `expression`/`name` options.
- **Cause:** `packages/ui/input-handlers/polygon-tool.js` creates a driving radial `DISTANCE` constraint carrying `expression`/`name`; `packages/ui/input-handlers/slot-tool.js` creates the typed span dim across all straight modes (`CENTER_TO_CENTER`, `OVERALL`, `CENTER_POINT`) + `CENTER_POINT_ARC` and preserves `widthExpression`/`widthName` on `widthDim`; `packages/core/fillet.js` (`evaluateFilletRadius`, `applyFillet`) and `packages/core/offset.js` (`evaluateOffsetDistance`, `applyOffset`) plus `fillet-tool.js` / `offset-tool.js` evaluate through `evaluateBoxText`, preserve `expression`/`name`, and attach `#dimComplete`. (`B-19a` skipped for task `1008`; `B-19d` is a separate divergence, not formula dropping.)
- **Task id(s):** `1013`
- **Fix merge sha:** open (`agents/boxes-1013`, awaiting merge)
- **Guarding test file(s):** `tests/formulas-draw-boxes-b19-1013-node.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in `1000B` (`B-19`), `CROSS-1000` (`XB-19`) -> fixed in task `1013`. Probes before: `XB-19b` `distDims=[d1]`, `XB-19c.slot-c2c` `newDims=[{"val":"15","expr":null}]`, Fillet/Offset rejected `d1 / 2`; after: `XB-19b` `d2=30 expr="d1 / 2"`, `XB-19c.slot-c2c` `[{"val":"15","expr":"d1 / 4"},{"val":"30","expr":"d1 / 2"}]`, Fillet/Offset accept `d1 / 4` / `d1 / 6` and follow `d1`.

---

### BUG-183
- **Date / turn:** 2026-11-26 (audit ID `B-8`; fixed in task `1013`)
- **Reported by:** audits `1000B` (`P9`), `CROSS-1000` (`XB-8a/b`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `B-8`: Circle tool clicked with centre snapped onto an existing joint then committed via typed diameter + Enter drops the centre's `coincident` constraint (whereas click-2 keeps it); typing diameter + Enter without prior mouse move does nothing.
- **What was wrong:** `finalizeCircleFromActive` duplicated `handleCirclePointerUp`'s commit logic, omitted `applySnapConstraint(state, state.active.start, state.active.centerSnapTarget)`, and returned `false` whenever `state.active.preview` was `null`.
- **Cause:** `packages/ui/input-handlers/circle-tool.js` (`commitCircle`, `finalizeCircleFromActive`, `onPreview`): unified both click and Enter commits into ONE `commitCircle` helper that always applies `centerSnapTarget` and allows `finalizeCircleFromActive` to commit from `circleState.lockedRadius` when `previewPt` is `null` (while keeping the box open on Enter with no move and no typed diameter).
- **Task id(s):** `1013`
- **Fix merge sha:** open (`agents/boxes-1013`, awaiting merge)
- **Guarding test file(s):** `tests/circle-typed-snap-b8-1013-node.test.js`
- **Status:** fixed
- **Family:** `snap-not-applied`
- **History:** found in `1000B` (`B-8`), `CROSS-1000` (`XB-8`) -> fixed in task `1013`. Probes before: `XB-8a` `coincidentOnCenter=0`, `XB-8b` `created=false, stillActive=true`; after: `XB-8a` `coincidentOnCenter=1`, `XB-8b` `created=true, stillActive=false`.

---

### BUG-190
- **Date / turn:** 2026-11-26 (audit ID `R1-12` + owner ruling turn 3826; fixed in task `1018`)
- **Reported by:** audit `1016` (`design-run-audit-1016-partB.mjs` `B8`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `R1-12`: Trim refused a circle (`"Trim: not available on a circle (Trim cuts lines only)"`), so a keyway could not be cut into a bore. Owner ruling: Trim cuts circles and arcs and Break splits them, like Fusion: a circle trimmed between two cutters becomes an arc, an arc trimmed becomes a shorter arc.
- **What was wrong:** `trim.js` / `break.js` handled lines only, and task `1007` (BUG-093) declared a refusal for arcs and circles.
- **Cause:** no curve maths for arcs / circles: `packages/core/trim.js` and `packages/core/break.js` read lines only; `packages/core/curve-kinds.js` `CURVE_REFUSALS.arc` / `.circle` refused Trim / Break.
- **Fix:** ONE new module `packages/core/curve-cuts.js` declares a cuttable curve's geometry and parameter (line / CENTER arc / circle), `curveCuts` (where the active sketch's other lines, arcs and circles cross it), `boundsAround`, `heldJointsOn`. `trim.js` `trimPieceAt` (the piece a click removes; also the hover's `trimPreview`), `trimArc` (a leading / trailing piece moves the rim, an interior piece splits it into two arcs on the same centre), `trimCircle` (the circle becomes the remaining arc, the SAME shape id, `break.js` `circleToArc`); `break.js` `breakArc` (two arcs sharing the centre and the split point), `breakCircle` + `breakAt` (a circle splits between the two cut points around the click; fewer than two: the notice `CIRCLE_BREAK_REFUSAL`, nothing written). Kept pieces follow the 1007 rules: each cut end bound to its cutter (`applySnapConstraint` / `onShapeSnap`), each arc piece its own structural equal, constraints on removed rims through `removeGeometry`; `splitArcConstraints` moves point-on-curve / tangent constraints to the piece they sit on and drops an arc midpoint. A circle's DIAMETER dimension stays on the arc, as a diameter (the record is unchanged; Fusion keeps the dimension on the trimmed arc: unverified). `CURVE_REFUSALS` keeps only the Bezier (its text now says "lines, arcs and circles"). UI: `trim-tool.js` / `break-tool.js` pick the nearest line, arc or circle (`curveDistance`) and draw core's piece / points (their line-only copies of the interval maths removed).
- **Task id(s):** `1018`
- **Fix merge sha:** open (`agents/trimcurves-1018`, awaiting merge)
- **Guarding test file(s):** `tests/trim-break-curves-r112-1018-node.test.js`, `tests/trim-break-curve-refusal-ux25-node.test.js` (Bezier only now)
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-093, BUG-191
- **History:** found in `DESIGN-RUN-AUDIT-1016` (`R1-12`) -> owner ruling turn 3826 -> fixed in task `1018`. Probe before: `ROW R1-12 | Part B / B8 | BUG | Trim cannot trim circle/arc for keyway (hoverOverlay=false, toast="⚠️Trim: not available on a circle (Trim cuts lines only)")`.

---

### BUG-191
- **Date / turn:** 2026-11-26 (audit ID `R2-01`; fixed in task `1018`)
- **Reported by:** audit `1017` (`design-run-audit-1017-part-d.mjs` `D-05c`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `R2-01`: trimming the 15 mm stub of a gusset leg where the R 15 relief arc meets it deleted the WHOLE leg (both legs, with their dimensions).
- **What was wrong:** an arc was never a cutter, so the stub had no cut and the whole line was the clicked interval.
- **Cause:** `packages/core/trim.js:57` (before) skipped every cutter that was not a line (`other.type !== 'line'`).
- **Fix:** `packages/core/curve-cuts.js` `curveCuts` takes lines, arcs and circles as cutters (a carrier crossing counts only on both drawn curves); the cut end is bound to the arc (coincident with its rim where it meets it there, else point-on-curve). The leg's length dimension across the removed stub still goes (task 1007 rule, `trimmedPairs`).
- **Task id(s):** `1018`
- **Fix merge sha:** open (`agents/trimcurves-1018`, awaiting merge)
- **Guarding test file(s):** `tests/trim-curve-cutter-r201-1018-node.test.js`
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-092, BUG-190
- **History:** found in `DESIGN-RUN-AUDIT-1017` (`R2-01`) -> fixed in task `1018`.

---

### BUG-192
- **Date / turn:** 2026-11-26 (audit ID `R2-03`; fixed in task `1018`)
- **Reported by:** audit `1017` (`design-run-audit-1017-part-c.mjs` `C-08b`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `R2-03`: trimming the tails of a mirrored pair of lines dropped their mirror: editing the angle 30 -> 45 turned one side only (`angR=45deg angL=142.06deg(expected 135deg)`).
- **What was wrong:** Mirror ties the copy by its two END pairs (point symmetric, Fusion's); Trim removed the tail ends and their pair went with them (THE delete rule), leaving the copy's direction free.
- **Cause:** `packages/core/trim.js` `keepLineConstraints` transferred only the orientation (H / V) before `removeGeometry` deleted the removed end's constraints.
- **Fix:** `packages/core/trim.js` `transferMirrorPairs` (called from `keepLineConstraints`, the one place): when a removed end's mirror pair names the end of another line whose OTHER end mirrors this line's kept end (the two lines were mirror images), the pair becomes the symmetric LINE form `{ shapes: [line, other], line }` (#core/symmetric.js: the infinite lines mirror; each segment keeps its own cut). A lone pair still goes, as before.
- **Task id(s):** `1018`
- **Fix merge sha:** open (`agents/trimcurves-1018`, awaiting merge)
- **Guarding test file(s):** `tests/trim-mirror-r203-1018-node.test.js`
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-092
- **History:** found in `DESIGN-RUN-AUDIT-1017` (`R2-03`) -> fixed in task `1018`.

---

### BUG-193
- **Date / turn:** 2026-11-26 (audit ID `R2-05`; fixed in task `1018`)
- **Reported by:** audit `1017` (`design-run-audit-1017-extra.mjs` `E-02a/b`, `part-d.mjs` `D-10a`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `R2-05`: Break clicked on a hole's centre lying on the line made a new detached joint beside it (`(74.94, -50.04)` next to `(75, -50)`); dragging the break point slid it away from the hole.
- **What was wrong:** Break always minted a new joint at the click's projection.
- **Cause:** `packages/ui/input-handlers/break-tool.js` passed only `t` and `packages/core/break.js` `breakShape` always minted a joint.
- **Fix:** `packages/core/break.js` `breakAt` (the plan the tool's hover and press both read): a joint HELD on the curve (`curve-cuts.js` `heldJointsOn`: a point-on-line, a line midpoint `[a, b, m]`, an arc midpoint) within the joint pick radius (`SNAP.JOINT_PX`) of the click is the split point; `breakShape(state, id, t, { joint })` splits AT it (no new joint) and drops the constraint that held it on the curve (it is both pieces' end now); a line midpoint `[a, b, m]` stays (no geometry removed).
- **Task id(s):** `1018`
- **Fix merge sha:** open (`agents/trimcurves-1018`, awaiting merge)
- **Guarding test file(s):** `tests/break-at-joint-r205-1018-node.test.js`
- **Status:** fixed
- **Family:** `snap-not-applied`
- **Related:** BUG-091
- **History:** found in `DESIGN-RUN-AUDIT-1017` (`R2-05`) -> fixed in task `1018`.

---

### BUG-194
- **Date / turn:** 2026-11-26 (audit ID `R1-05`; fixed in task `1018`)
- **Reported by:** audit `1016` (`design-run-audit-1016-partA.mjs` `A15b/c`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `R1-05`: deleting a fillet arc left a 5 x 5 gap, and Fillet then refused the two lines (`"Curves must meet at a corner to fillet"`).
- **What was wrong:** a two-curve Fillet pick needed the curves to share a corner joint.
- **Cause:** `packages/core/fillet.js` `findCornerAtJoint` returned null unless exactly two curves touched the corner cluster.
- **Fix:** Fusion (unverified) keeps the lines cut back when the arc is deleted, and its Fillet takes two curves that do not touch and extends them: matched. `packages/core/fillet.js` `gapCorner` (from `findCornerAtJoint`, two-curve pick only): two LINES whose extensions meet at P beyond the ends nearest P (P inside neither segment, nothing else ending there) are a corner at P; a virtual sharp held on both lines at P (the deleted fillet's) is kept as the new fillet's (`applyFillet` `keptSharp`; its point-on-lines are not doubled).
- **Task id(s):** `1018`
- **Fix merge sha:** open (`agents/trimcurves-1018`, awaiting merge)
- **Guarding test file(s):** `tests/fillet-gap-r105-1018-node.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in `DESIGN-RUN-AUDIT-1016` (`R1-05`) -> fixed in task `1018`.

---

### BUG-195
- **Date / turn:** 2026-11-26 (audit ID `R1-07`; fixed in task `1018`)
- **Reported by:** audit `1016` (`design-run-audit-1016-partA.mjs` `A18a`); root of `R1-01`, `R1-02`, `R1-03` (traced by task `1019`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `R1-07`: Save + Reload dropped a constraint (`cons 65 -> 64`): `pointOnLine(j9, ref_axis_y)`, the corner (0, -50) snapped on the Y axis, orphaned when the fillet replaced `j9`.
- **What was wrong:** the fillet deleted the corner joint and left a constraint naming it by its single `joint` field. Its solver residual was NaN, so every later edit that moved geometry was refused (BUG-196..BUG-198). A reload pruned it: `packages/core/document.js` `deserializeDocument` (task 589, `unknownJointOf`), which also cleans any older saved file already holding such an orphan.
- **Cause:** `packages/core/fillet.js` `applyFillet`, the "Update constraints referencing the corner joints" loop, relinked only constraints with a `joints` ARRAY.
- **Fix:** the same loop: a constraint naming the corner by `joint` (a point-on-line / point-on-curve, a midpoint) is relinked to the virtual sharp `jV`, like a measurement ("keeps meaning the sharp corner": the sharp stays on the axis; Fusion: unverified); a point-on-line of the corner on one of the two filleted lines is dropped (applyFillet makes V's own).
- **Task id(s):** `1018`
- **Fix merge sha:** open (`agents/trimcurves-1018`, awaiting merge)
- **Guarding test file(s):** `tests/fillet-corner-axis-r107-1018-node.test.js`
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-196, BUG-197, BUG-198
- **History:** found in `DESIGN-RUN-AUDIT-1016` (`R1-07`) -> cause of R1-01..R1-03 traced by task `1019` -> fixed in task `1018`.

---

### BUG-196
- **Date / turn:** 2026-11-26 (audit ID `R1-01`; fixed in task `1018`)
- **Reported by:** audit `1016` (`A11a`, `A11c`, `A13`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `R1-01`: a point-to-line dimension from a sized circle (or a slot arc) to an edge or an axis refused every typed value (`"Can't set to 10 mm — conflicts with distance. Reverted."`).
- **What was wrong:** not the dimension itself: the filleted outline held BUG-195's orphaned point-on-line, whose NaN residual made the solver reject every step (task `1019`'s trace on the probe's documents).
- **Cause:** `packages/core/fillet.js` `applyFillet` (BUG-195).
- **Fix:** BUG-195's.
- **Task id(s):** `1018`
- **Fix merge sha:** open (`agents/trimcurves-1018`, awaiting merge)
- **Guarding test file(s):** `tests/fillet-corner-axis-r107-1018-node.test.js` (`R1-01` step)
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-195
- **History:** found in `DESIGN-RUN-AUDIT-1016` (`R1-01`) -> cause traced by task `1019` -> fixed in task `1018`.

---

### BUG-197
- **Date / turn:** 2026-11-26 (audit ID `R1-02`; fixed in task `1018`)
- **Reported by:** audit `1016` (`A10b`, `A14`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `R1-02`: editing the overall width `d1` 80 -> 100 on the 6-fillet L-bracket was refused (`"Can't set to 100 mm — conflicts with distance. Reverted."`).
- **What was wrong:** not the dimension itself: the filleted outline held BUG-195's orphaned point-on-line, whose NaN residual made the solver reject every step (task `1019`'s trace on the probe's documents).
- **Cause:** `packages/core/fillet.js` `applyFillet` (BUG-195).
- **Fix:** BUG-195's.
- **Task id(s):** `1018`
- **Fix merge sha:** open (`agents/trimcurves-1018`, awaiting merge)
- **Guarding test file(s):** `tests/fillet-corner-axis-r107-1018-node.test.js` (`R1-02` step)
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-195
- **History:** found in `DESIGN-RUN-AUDIT-1016` (`R1-02`) -> cause traced by task `1019` -> fixed in task `1018`.

---

### BUG-198
- **Date / turn:** 2026-11-26 (audit ID `R1-03`; fixed in task `1018`)
- **Reported by:** audit `1016` (`A16`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `R1-03`: moving Hole 1 by its horizontal dimension `d12` 10 -> 15 was refused (`"Can't set to 15 mm — conflicts with distance. Reverted."`).
- **What was wrong:** not the dimension itself: the filleted outline held BUG-195's orphaned point-on-line, whose NaN residual made the solver reject every step (task `1019`'s trace on the probe's documents).
- **Cause:** `packages/core/fillet.js` `applyFillet` (BUG-195).
- **Fix:** BUG-195's.
- **Task id(s):** `1018`
- **Fix merge sha:** open (`agents/trimcurves-1018`, awaiting merge)
- **Guarding test file(s):** `tests/fillet-corner-axis-r107-1018-node.test.js` (`R1-03` step)
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-195
- **History:** found in `DESIGN-RUN-AUDIT-1016` (`R1-03`) -> cause traced by task `1019` -> fixed in task `1018`.

---

### BUG-199
- **Date / turn:** 2026-11-26 (audit ID `R2-13`; recorded in task `1018`)
- **Reported by:** audit `1017` (`design-run-audit-1017-extra.mjs` `E-02c`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `R2-13`: no Join / Merge command to reunite two collinear pieces after Break.
- **What was wrong:** nothing to fix: Fusion has no Join either (unverified); owner: record only, don't build.
- **Cause:** none (Fusion parity).
- **Task id(s):** `1018` (record only)
- **Fix merge sha:** none
- **Guarding test file(s):** none
- **Status:** parked (Fusion parity: no Join)
- **Family:** `ui-input`
- **History:** found in `DESIGN-RUN-AUDIT-1017` (`R2-13`) -> recorded, not built, task `1018`.

---

### BUG-220
- **Date / turn:** 2026-11-26 (real-design audit `R2-04`)
- **Reported by:** worker (audits 1016 / 1017, Gemini Neon seat)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab)
- **Report:** "Line draw-time box: a typed length or formula + Enter drops the Horizontal/Vertical inference."
- **What was wrong:** Typing only a length cleared the inferred H / V, so the segment stayed free to rotate.
- **Cause:** `line-tool.js` `redrawLinePreview` and the pointer-move branch cleared `activeInference` whenever ANY size was typed (`hasLock()`), also when only `lockedLength` was set; a stale inference also survived a committed segment.
- **Fix:** Only a typed ANGLE clears the inference; a typed length runs along the inferred (or cursor) direction (`redrawLinePreview`, `handleLinePointerMove`); both commit paths clear `activeInference` so the next segment infers afresh.
- **Task id(s):** `1021` (audit `R2-04`)
- **Fix merge sha:** pending (`agents/toolux-1021`)
- **Guarding test file(s):** `tests/toolux-1021-node.test.js`
- **Status:** fixed
- **Family:** `ui-input`

### BUG-221
- **Date / turn:** 2026-11-26 (real-design audit `R1-08`)
- **Reported by:** worker (audits 1016 / 1017, Gemini Neon seat)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab)
- **Report:** "Slot: a typed span drops the horizontal inference."
- **What was wrong:** A slot drawn along an axis never got a Horizontal / Vertical constraint, typed span or clicked (the Slot tool had no inference at all).
- **Cause:** `slot-tool.js` had no inference code (R1-08 as reported was wrong: it was not dropped, it never existed).
- **Fix:** ADVISOR-APPROVED behaviour change: the straight slot's centreline infers H / V through the Line tool's `findInference` (`spanInference` / `resolveSpanEnd`, one place) and applies it through the Line tool's ONE `applyLineInference` (factored out of its two duplicated commit blocks). Clicked and typed spans alike. Fusion expectation (unverified).
- **Task id(s):** `1021` (audit `R1-08`)
- **Fix merge sha:** pending (`agents/toolux-1021`)
- **Guarding test file(s):** `tests/toolux-1021-node.test.js`
- **Status:** fixed
- **Family:** `ui-input`

### BUG-222
- **Date / turn:** 2026-11-26 (real-design audit `R2-06`)
- **Reported by:** worker (audits 1016 / 1017, Gemini Neon seat)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab)
- **Report:** "Offset: clicking to choose the side moves focus to the canvas, so typing the distance + Enter does nothing."
- **What was wrong:** After the side click the distance box was no longer focused; the typed 8 + Enter was swallowed by the canvas.
- **Cause:** `offset-tool.js` `handleOffsetPointerUp` set the side but never gave the focus back to the box (the press focuses `#svgCanvas`).
- **Fix:** `handleOffsetPointerUp` refocuses and selects the box after `setSide`.
- **Task id(s):** `1021` (audit `R2-06`)
- **Fix merge sha:** pending (`agents/toolux-1021`)
- **Guarding test file(s):** `tests/toolux-1021-node.test.js`
- **Status:** fixed
- **Family:** `ui-input`

### BUG-223
- **Date / turn:** 2026-11-26 (real-design audit `R2-07` + `R1-09`)
- **Reported by:** worker (audits 1016 / 1017, Gemini Neon seat)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab)
- **Report:** "Offset and Fillet need TWO Esc presses to leave the tool."
- **What was wrong:** The first Esc only closed the box / pending pick and stayed in the tool.
- **Cause:** `handleOffsetKeyDown` / `handleFilletKeyDown` and the boxes' own Esc handlers cancelled their session and swallowed the key, so the shared `handleEscape` (which leaves to Select) never ran. Owner ruling BUG-105 (Fusion verified live 2026-11-26): ONE Esc cancels and leaves.
- **Fix:** The per-tool Esc handlers are removed; the box Esc raises `liveDimensionCancelled` and `input-manager.js` runs the shared `handleEscape` for Offset and Fillet (the path of the drawing tools), which resets both tools and returns to Select through `switchToTool` / `leaveActiveTool`.
- **Task id(s):** `1021` (audit `R2-07` + `R1-09`)
- **Fix merge sha:** pending (`agents/toolux-1021`)
- **Guarding test file(s):** `tests/toolux-1021-node.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-105

### BUG-224
- **Date / turn:** 2026-11-26 (real-design audit `R2-10`)
- **Reported by:** worker (audits 1016 / 1017, Gemini Neon seat)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab)
- **Report:** "Parameters window: the `ref` badge is squeezed into 3 stacked letters."
- **What was wrong:** On a reference row the badge was crushed to one character wide.
- **Cause:** `.pt-ref` (`parameter-table.js`) lacked the `flex: 0 0 auto; white-space: nowrap` that `.pt-fx` has, so the 100%-wide Name input squeezed it.
- **Fix:** `.pt-ref` gets `flex: 0 0 auto; white-space: nowrap`.
- **Task id(s):** `1021` (audit `R2-10`)
- **Fix merge sha:** pending (`agents/toolux-1021`)
- **Guarding test file(s):** `tests/toolux-1021-node.test.js`
- **Status:** fixed
- **Family:** `layout-overlap`

### BUG-225
- **Date / turn:** 2026-11-26 (real-design audit `R2-11`)
- **Reported by:** worker (audits 1016 / 1017, Gemini Neon seat)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab)
- **Report:** "Reference radius / diameter labels read `R (15)` / `Ø (5)`."
- **What was wrong:** The parentheses wrapped only the number.
- **Cause:** `svg-renderer.js` `constraintValueText` wrapped the number in `(...)` before prepending `R ` / `Ø `.
- **Fix:** The whole label is wrapped: `(R 15)` / `(Ø 5)`.
- **Task id(s):** `1021` (audit `R2-11`)
- **Fix merge sha:** pending (`agents/toolux-1021`)
- **Guarding test file(s):** `tests/toolux-1021-node.test.js`
- **Status:** fixed
- **Family:** `dimension-display`

### BUG-226
- **Date / turn:** 2026-11-26 (real-design audit `R1-15` + `R1-11`)
- **Reported by:** worker (audits 1016 / 1017, Gemini Neon seat)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab)
- **Report:** "Auto-placed labels pile up: concentric circles' Ø labels all at 0 degrees; d1 30 mm away; a hole's leader runs into the slot."
- **What was wrong:** A dimension born with no placement of its own always took the one fixed offset (30) and angle 0.
- **Cause:** `constraints.js` `createConstraint` gave every distance `offset: SolverConfig.DIMENSION_OFFSET` and the renderer angle 0, whatever was already there.
- **Fix:** `defaultLabelPlacement` (`dim-label.js`, called once from `ConstraintManager.createConstraint` for a distance born without a placement): a circle's Ø label sits just outside its rim at the first of 0, +-45, +-90 ... degrees that keeps 40 degrees from the other diameter labels round the same centre, is 12 mm from every other label and whose leader touches no other shape; a linear label takes an offset of 0.2 x its length (10..30), stepped out until clear. Dimensions with a placement (the Dimension tool) are untouched. Live screenshots: see WORK-LOG TURN 1021.
- **Task id(s):** `1021` (audit `R1-15` + `R1-11`)
- **Fix merge sha:** pending (`agents/toolux-1021`)
- **Guarding test file(s):** `tests/toolux-1021-node.test.js`
- **Status:** fixed
- **Family:** `layout-overlap`

### BUG-227
- **Date / turn:** 2026-11-26 (real-design audit `R1-16`)
- **Reported by:** worker (audits 1016 / 1017, Gemini Neon seat)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab)
- **Report:** "Parameters `+ Add`: the Unit can't be changed after creation, and a mm parameter in the Circular Pattern Quantity says 'a plain number cannot be a length' (backwards)."
- **What was wrong:** A count made as mm had to be deleted and re-made; the refusal read backwards.
- **Cause:** The Unit cell of a user row was text; `expression.js` evaluate (target `none`) said `a plain number cannot be <kind>`.
- **Fix:** New `setUnit` change in `parameters.js` `planChange` (`planTableEdit` column `unit`; the row's Unit cell is a select): the same kind keeps the value (mm -> cm); a typed number changing kind keeps its NUMBER (6 mm -> 6); a formula asks to be retyped; an in-use parameter changing kind is refused naming the dimensions that read it and what they would read. The evaluator says `needs a plain number, not a length` and a count box prefixes its label: `Quantity needs a plain number, not a length`.
- **Task id(s):** `1021` (audit `R1-16`)
- **Fix merge sha:** pending (`agents/toolux-1021`)
- **Guarding test file(s):** `tests/toolux-1021-node.test.js`
- **Status:** fixed
- **Family:** `notice-wording`

### BUG-228
- **Date / turn:** 2026-11-26 (real-design audit `R1-17`)
- **Reported by:** worker (audits 1016 / 1017, Gemini Neon seat)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab)
- **Report:** "The construction toggle shortcut should be X like Fusion, not K."
- **What was wrong:** Construction was K; X (Fusion's) was Coincident.
- **Cause:** Divergence from Fusion (`shortcuts.js`).
- **Fix:** OWNER RULING (turn 3830): `sketch.construction` = X; `tool.coincident` has NO default key (ribbon only; a key can still be set in Settings > Shortcuts). Tooltip and docs updated.
- **Task id(s):** `1021` (audit `R1-17`)
- **Fix merge sha:** pending (`agents/toolux-1021`)
- **Guarding test file(s):** `tests/toolux-1021-node.test.js`
- **Status:** fixed
- **Family:** `ui-input`

### BUG-240
- **Date / turn:** 2026-11-26 (advisor turn ~3790)
- **Reported by:** advisor, live Fusion check (audit ids `B-12b` / `EA-4`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** Dragging a short free arc's end past its start makes our arc wrap the long way round.
- **What was wrong:** Fusion (verified live 2026-11-26: a free 10° arc, end dragged past its start, stays short at 6.97°, centre and radius re-solve) keeps the arc short; ours wraps.
- **Cause:** unknown
- **Task id(s):** unknown
- **Fix merge sha:** none
- **Guarding test file(s):** none yet
- **Status:** open
- **Related:** `SOLVER-UX-AUDIT-1000B.md` B-12b
- **History:** found by the advisor in a live Fusion comparison; not yet assigned.

---

### BUG-241
- **Date / turn:** 2026-11-26 (advisor review of task 1008)
- **Reported by:** advisor, code review
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `startShapeDimension` (packages/ui/input-handlers/dimension-tool.js) falls back to `c = res || state.constraints[last]` when nothing was created, so the code can treat an unrelated existing constraint as the new dimension.
- **What was wrong:** Task 1008 guards the discard path (only `__newlyPlaced` dims are removed), but the fallback itself still returns an arbitrary last constraint.
- **Cause:** unknown
- **Task id(s):** unknown
- **Fix merge sha:** none
- **Guarding test file(s):** none yet
- **Status:** open
- **Related:** BUG-147
- **History:** found in review of task 1008; the 1008 guard limits the damage, the fallback remains.

---

### BUG-242
- **Date / turn:** 2026-11-26 (advisor live Fusion check, turn ~3790)
- **Reported by:** advisor, live Fusion check
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** A circle's Ø dimension: Fusion draws a full-width leader across the circle and offers a right-click Radius/Diameter switch; ours draws a one-sided leader and has no switch.
- **What was wrong:** Display and menu differ from Fusion (task 1008 made circles Ø but left these two out).
- **Cause:** unknown
- **Task id(s):** unknown
- **Fix merge sha:** none
- **Guarding test file(s):** none yet
- **Status:** open
- **Related:** BUG-140..147 (task 1008)
- **History:** found in the advisor's live Fusion check; left out of task 1008 by scope.

---

### BUG-243
- **Date / turn:** 2026-11-26 (merge gates)
- **Reported by:** advisor, merge gate
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `tests/ui-fixes-774-live.test.js` fails intermittently under gate load and passes alone.
- **What was wrong:** NOT only a flaky test: a real UI bug. Hovering a Settings row's "i" near its edge opened the hint, the hint grew the panel, and the panel (centred by translate(-50%,-50%)) shifted, so the "i" slid from under the resting pointer: pointerleave closed the hint, the panel shrank, pointerenter reopened it (a ~16 ms flicker loop) and a click missed (no pin). The test's `.sk-hint:not([hidden])` read then hit null (`Cannot read properties of null (reading 'textContent')`).
- **Cause:** `.sk-style-panel` in packages/ui/style-panel.js re-centred itself vertically whenever its content grew.
- **Task id(s):** 1029 (fix: the panel is centred once on open and keeps that top; max-height min(82vh, room below the top), it scrolls inside)
- **Fix merge sha:** (pending merge of agents/flaky774-1029)
- **Guarding test file(s):** tests/settings-hint-stays-put-1029-live.test.js (desktop 1280x800 and phone 390; fails without the fix), tests/ui-fixes-774-live.test.js
- **Status:** fixed
- **Related:** unknown
- **History:** seen in several merge gates on 2026-11-26.

---

### BUG-244
- **Date / turn:** 2026-11-26 (merge gate of task 1008)
- **Reported by:** advisor, merge gate
- **App(s) & host:** Shaper
- **Report:** `tests/op-paths-817-live.test.js` (already `// gate: exclusive`) fails its "no main-thread long task over 100 ms" check at 101-107 ms, even when run alone (1 pass / 1 fail on rerun).
- **What was wrong:** A timing limit at the edge of what the machine does under the shared CPU lock's other projects; it turned one merge gate red.
- **Cause:** unknown
- **Task id(s):** unknown
- **Fix merge sha:** none
- **Guarding test file(s):** none yet
- **Status:** open
- **Related:** unknown
- **History:** seen in the 1004, 1006, 1007 and 1008 merge gates.

---

### BUG-245
- **Date / turn:** 2026-11-26 (audit `UX-20`, advisor watch)
- **Reported by:** audit `1000` (UX-20), advisor
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** A dimension flashes red (conflict colour) for a frame mid-drag when nothing conflicts.
- **What was wrong:** Task 1010 changed the conflict colour token but the mid-drag flash itself was not confirmed fixed.
- **Cause:** unknown
- **Task id(s):** unknown
- **Fix merge sha:** none
- **Guarding test file(s):** none yet
- **Status:** open
- **Related:** `SOLVER-UX-AUDIT-1000.md` UX-20, BUG-130..138
- **History:** kept open to watch after task 1010.

---

### BUG-200
- **Date / turn:** 2026-11-26 (audit ID `R1-04`; fixed in task `1019`)
- **Reported by:** audit `1016` (`R1-04`, Part A `A11b`, `A12`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `R1-04`: a 2nd orthogonal point-point dimension (Vertical `Origin -> Hole 1` after Horizontal `d12 = 10`; Vertical `(50,-30) -> Hole 2` after aligned `d15 = 10`) is born `[ref]` while the point can still move (`nullity = 1`). Fusion places it driving (`bracket.json` `hole x` + `hole y`).
- **What was wrong:** the rank test (`isDimensionDetermined`) answers right (`d13 vertical redundant false`); two other demotions overrode it at birth.
- **Cause:** (1) `packages/ui/input-handlers/dimension-tool.js` (finalize placement and `anchorPlacingDimension`): a legacy "both joints fixed" sandbox read `analyzeConstraintStatus` WITH the new dimension in it (so its last free point read fixed), then solved an ALIGNED test distance at the H / V value, which cannot hold, and forced the dimension driven (`ERR-DIM-02`). (2) `packages/core/dim-label.js` `updateConstraintOffset`: the same-edge `hasConflict` reference flag was sticky during placement, so a pointer passing through the mode of the pair's driving dimension on its way to another mode left the new dimension a reference.
- **Fix:** both sandbox blocks removed: the ONE rank test (`numeric-input-manager.js` `showEditInput` -> `isDimensionDetermined`) decides at birth. A dimension born in the placement keeps only ConstraintManager's decision (it carries `drivenReason`); `hasConflict` follows the current mode.
- **Task id(s):** `1019`
- **Fix merge sha:** open (`agents/dimsolve-1019`, awaiting merge)
- **Guarding test file(s):** `tests/dimsolve-1019-node.test.js` (`R1-04a`, `R1-04b`, `R1-04c`); `tests/notices-1001-node.test.js` (fixed joints: now `ERR-DRIVEN-02`)
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-120..126 (task 1006 birth rule)
- **History:** found in audit `1016` -> fixed in task `1019`. Probe before: `ROW R1-04 | ... | BUG | 2nd orthogonal point-to-point dim born [ref] while Y free (A11b d13Ref=true nullity=1; A12 d16Ref=true)`. After: `ROW R1-04 | Part A / A11b,A12 | OK | ... (A11b d13Ref=false nullity=1; A12 d16Ref=false)`.

---

### BUG-201
- **Date / turn:** 2026-11-26 (audit ID `R2-02`; fixed in task `1019`)
- **Reported by:** audit `1017` (`R2-02`, `E-01a`, `E-01b`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `R2-02`: a reference dimension `(80)` placed beside an edge's driving `80` is lost by one Undo + Redo (`["80","(80)"] -> ["80"] -> ["80"]`), and on undo-all + redo-all.
- **What was wrong:** undo / redo (`sketch-state.js` `_restoreSnapshot`) and loading a file (`document.js` `deserializeDocument`) rebuilt each constraint through `addConstraintObject` -> `addConstraint` -> `hasConstraint`, which took the reference for a duplicate and dropped it.
- **Cause:** the restore paths applied CREATION's duplicate rule: `hasConstraint` (`packages/core/constraints.js`, DISTANCE, joint form) ignores `isDriven`, and two references of one edge are alike, so a reference beside the driving dimension, or a second reference, was dropped as a duplicate.
- **Fix:** ONE `restoreConstraintObject` in `packages/core/constraints.js` (addConstraintObject's validation: createConstraint's fields, the coincident expansion, a missing name; NO duplicate check), called by `sketch-state.js` `_restoreSnapshot` and `cancelUndoGroup` and `document.js` `deserializeDocument`: what was saved comes back exactly. Creation (addConstraintObject, ConstraintManager, paste, mirror) keeps its duplicate check. Behaviour change: a file that holds a real duplicate (two driving distances on one pair) now loads both instead of silently dropping the second; equal values solve, different ones show as a conflict.
- **Task id(s):** `1019`
- **Fix merge sha:** open (`agents/dimsolve-1019`, awaiting merge)
- **Guarding test file(s):** `tests/dimsolve-1019-node.test.js` (`R2-02a` undo + redo, `R2-02b` undo of a later step, `R2-02c` save + reload, `R2-02d` a second reference, `R2-02 behaviour change` a file with a duplicate driving distance)
- **Status:** fixed
- **Family:** `solver`
- **History:** found in audit `1017` -> fixed in task `1019`. Probe before: `ROW E-01a.autoRefUndoRedo | afterPlace=["80","(80)"] ... afterRedo=["80"]`. After: `ROW E-01a.autoRefUndoRedo | ... afterRedo=["80","(80)"]`, `ROW E-01b.singleUndoAutoRef | before=["80","(80)","(80)"] after1Undo=["80","(80)"] after1Redo=["80","(80)","(80)"]`.

### BUG-210
- **Date / turn:** 2026-11-27 (real-design audits `R2-09` + `R1-14`)
- **Reported by:** worker (audits 1016 / 1017, Gemini Neon seat)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab)
- **Report:** "Equal on a small circle (Ø5, r ~ 10 px) picks its centre point instead of its rim (C2 stays 4.92); Circular Pattern on an Ø8 bolt hole's rim picks the centre joint ('1 selected', patterning a bare point)."
- **What was wrong:** A click on a small circle's rim went to the circle's centre point, also in a tool that takes no point (Equal, Tangent, Parallel, Perpendicular, Collinear).
- **Cause:** `packages/ui/snap-detection.js` `findSnap`: (1) it searched points for every tool, even one that takes none; (2) `JOINT_PRIORITY_RADIUS = 15` gave ANY point within 15 px priority over the nearer curve under the pointer, a circle's own centre included.
- **Fix:** ONE pick filter in `findSnap`. Its new `picks` argument is what the active tool takes, and `points: false` means a point is never the pick. It is declared once, from `CONSTRAINT_PRESELECT` (`constraint-tools.js` `constraintToolPicks`), and passed by both callers of the pick, the click (`input-manager.js` `toolSnap`) and the hover (`hover-manager.js` `updateHover`). The 15 px priority stays for a point that ENDS a curve (a line's or arc's end) or lies ON the curve under the pointer. A point that ends no curve (a circle or arc centre, a virtual sharp, a lone point, the origin) and lies beside that curve competes on plain distance (advisor ruling, option C).
- **Task id(s):** `1020`
- **Fix merge sha:** pending (`agents/picks-1020`)
- **Guarding test file(s):** `tests/picks-1020-node.test.js` (`BUG-210 R2-09 Equal takes no point`, `BUG-210 R1-14 pattern rim, not centre`), `tests/picks-1020-live.test.js` (desktop + phone), `tests/bezier-pick-762-node.test.js` (digest rewritten: only centre / lone point / origin cells changed)
- **Status:** fixed
- **Family:** `snap-not-applied`
- **Related:** BUG-136 (open: the touch scaling of the same radius; this fix only narrows WHICH points get it)
- **History:** found in audits `1016` / `1017` -> fixed in task `1020`. Probe before: `ROW D-06c.smallCircleRimBug | at vw~310 Equal(C1 r=2.5, C2): C2.r=4.92 (expected 2.5) toasts=[]`, `ROW R1-14 | Part B / B6a | BUG | Circular Pattern at flange zoom picked bolt center joint instead of Ø8 rim ("1 selected") ...`. After: `ROW D-06c.smallCircleRimBug | at vw~310 Equal(C1 r=2.5, C2): C2.r=2.5 (expected 2.5) toasts=[]`, `ROW R1-14 | Part B / B6a | OK | ...`.

### BUG-211
- **Date / turn:** 2026-11-27 (real-design audit `R1-14b`)
- **Reported by:** worker (audit 1016, Gemini Neon seat)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab)
- **Report:** "Esc out of Circular Pattern leaves its mistaken joint selected, so reopening the tool starts with '1 selected'."
- **What was wrong:** The pattern dialog's picks ARE the selection, and Cancel left them there, so they became the next session's objects.
- **Cause:** `packages/ui/input-handlers/pattern-tool.js` `cancelSession` undid the live pattern but left `state.selectedShapes` / `state.selectedJoints` as the session had made them.
- **Fix:** `cancelSession` gives back the selection the session began with (`selectionBefore`, taken in `beginPattern` and `editPatternFromLabel`). A pre-selection made before the tool survives Cancel, and a pick made inside the dialog does not.
- **Task id(s):** `1020`
- **Fix merge sha:** pending (`agents/picks-1020`)
- **Guarding test file(s):** `tests/picks-1020-node.test.js` (`BUG-211 R1-14b Esc clears the pattern picks`)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in audit `1016` -> fixed in task `1020`. Probe after: `ROW R1-14 | Part B / B6a | OK | ... Esc leaked selection into reopened dialog ("Select")`.

### BUG-212
- **Date / turn:** 2026-11-27 (real-design audit `R1-06`)
- **Reported by:** worker (audit 1016, Gemini Neon seat)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab)
- **Report:** "Clicking an R5 fillet arc at normal desktop zoom selects the virtual sharp next to it. Delete then removes the overall dimensions d1 and d4, and the arc stays."
- **What was wrong:** The fillet's virtual sharp, 2 mm (6.8 px) beside the arc's middle, won the click over the arc under the pointer.
- **Cause:** `packages/ui/snap-detection.js` `findSnap` `JOINT_PRIORITY_RADIUS = 15`: the same cause as BUG-210 (a point that ends no curve took the priority over the curve under the pointer).
- **Fix:** the BUG-210 point priority (one place). Should deleting a virtual sharp ever delete dims? Yes: a virtual sharp is a point, and deleting a point deletes the dimensions on it, as for any point (Fusion: deleting a sketch point deletes its dimensions, unverified). The bug was the pick, not the delete.
- **Task id(s):** `1020`
- **Fix merge sha:** pending (`agents/picks-1020`)
- **Guarding test file(s):** `tests/picks-1020-node.test.js` (`BUG-212 R1-06 fillet arc, not virtual sharp`)
- **Status:** fixed (the virtual-sharp steal). In the real bracket the arc's middle is still covered by its tangent glyph: BUG-215.
- **Family:** `snap-not-applied`
- **Led to:** BUG-215
- **History:** found in audit `1016` -> fixed in task `1020`. Probe before: `ROW R1-06 | Part A / A15a | BUG | ... Delete removed ["d1","d4"] while arc survived=true`. After: `ROW R1-06 | Part A / A15a | OK | ... Delete removed [] while arc survived=true` (tangent count 16 -> 15: the glyph was hit, BUG-215).

### BUG-213
- **Date / turn:** 2026-11-27 (real-design audit `R2-08`)
- **Reported by:** worker (audit 1017, Gemini Neon seat)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab)
- **Report:** "Where a construction line and a solid curve overlap, the click hits the wrong one with no feedback: Tangent on an arc apex over the Y centreline ('not two lines'); Equal on construction pieces over the hypotenuse ('Pick a second curve, a different one.'); Collinear on the broken halves; Break at (90, -60) split the construction line."
- **What was wrong:** Between overlapping curves, the shapes' order decided the pick: a later curve had to be strictly nearer.
- **Cause:** `packages/ui/snap-detection.js` `findSnap` (the shape loop's "dist + 2 < best" rule) and `packages/ui/input-handlers/break-tool.js` `findClosestLine` (its own picker, `d < bestDist`): neither had a rule for a tie.
- **Fix:** ONE overlap rule, `snap-detection.js` `pickRank` + `OVERLAP_PX` (3 px). Among curves whose hits lie within 3 px of the nearest one, the winner is first a curve the tool takes, then one it has not already picked for this constraint (`picks.picked`), then a solid curve over a construction line or a reference axis. `findSnap` (`pickShape`) applies it, and Break's `findClosestLine` reuses the same exported rank to break its distance ties. Where all the overlapping curves have the same rank, the pick is exactly as before.
- **Task id(s):** `1020`
- **Fix merge sha:** pending (`agents/picks-1020`)
- **Guarding test file(s):** `tests/picks-1020-node.test.js` (`BUG-213 R2-08a`..`R2-08d`), `tests/picks-1020-live.test.js` (Tangent apex, desktop + phone)
- **Status:** fixed
- **Family:** `snap-not-applied`
- **Related:** BUG-216 (no Select Other: a first click aimed at a construction piece lying on a solid line takes the solid line)
- **History:** found in audit `1017` -> fixed in task `1020`. Probe before: `ROW C-09b.apexHitBug | ... toasts=["[warning] ⚠️Tangent takes a line and a circle or arc, or two circles / arcs (not two lines)."]`, `ROW D-10c.afterRejoin | ... toasts=["[warning] ⚠️Pick a second line, a different one."]`. After: `ROW C-09b.apexHitBug | ... tool=tool-tangent toasts=[]`, `ROW D-10a.afterBreak | midHole={"cx":"90","cy":"-60"} solidLines:3->4 ...`. Break was first thought covered by 1018 (its probe row passed), but that was the shapes' order: once 1020 changed the run upstream, the row split the construction line, so the rule was extended to Break (advisor ruling).

### BUG-214
- **Date / turn:** 2026-11-27 (real-design audit `R1-10`)
- **Reported by:** worker (audit 1016, Gemini Neon seat)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab)
- **Report:** "After dragging a corner, pressing D and clicking the adjacent line makes nothing."
- **What was wrong:** The press on the corner selected it, and the finished drag left it selected, so Dimension started a point pick from it and the click on its own line cancelled silently.
- **Cause:** `packages/ui/input-handlers/selection-tools.js` `handleSelectionPointerUp` kept the selection the press had made, also after a real drag of a point.
- **Fix:** after a moved (> 5 px) drag of a point (`DRAG_TYPES.JOINT` / `CLUSTER`, not a group), nothing stays selected. A plain click still selects the point. A dragged curve stays selected (task 588 ruling). Fusion: a dragged sketch point is not left selected (unverified).
- **Task id(s):** `1020`
- **Fix merge sha:** pending (`agents/picks-1020`)
- **Guarding test file(s):** `tests/picks-1020-node.test.js` (`BUG-214 R1-10 drag leaves no selection`)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in audit `1016` -> fixed in task `1020`. Probe before: `ROW R1-10 | Part A / A7b->A8a | FRICTION | ... (dim50FirstTry=false)`. After: `ROW R1-10 | Part A / A7b->A8a | OK | ... (dim50FirstTry=true)`.

### BUG-215
- **Date / turn:** 2026-11-27 (found in task `1020`, audit row `R1-06`)
- **Reported by:** worker (task 1020 after-probe)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab)
- **Report:** "A click on a fillet arc's middle at normal zoom hits its tangent glyph."
- **What was wrong:** At the bracket's desktop zoom (~3.3 px/mm) an R5 fillet arc is about 23 px long, and its tangent glyph badge covers its middle. A click there selects the tangent constraint, and Delete removes that tangent (tangent 16 -> 15). The arc stays.
- **Cause:** the Select pick order (`hover-manager.js` `selectPick`: a joint, then a glyph the pointer is ON (badge + 3 px), then a shape; task 588). On a curve shorter than its glyph badge, the curve's body is only reachable outside the badge.
- **Task id(s):** none yet (owner decision: glyph priority vs a short curve)
- **Fix merge sha:** none
- **Guarding test file(s):** none yet. Probe: `node tests/audits/design-run-audit-1016-partA.mjs`, `ROW R1-06 | Part A / A15a | OK | clicking R5 fillet arc at normal desktop zoom hits virtual sharp; Delete removed [] while arc survived=true` (its A15a summary shows `"tangent":15`, it was 16 before the click).
- **Status:** open
- **Family:** `ui-input`
- **Related:** BUG-212

### BUG-216
- **Date / turn:** 2026-11-27 (real-design audit `R2-14`)
- **Reported by:** worker (audit 1017, Gemini Neon seat)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Design tab)
- **Report:** "No 'Select Other' disambiguation picker for overlapping curves (Fusion: click and hold, unverified)."
- **What was wrong:** Where curves overlap, the user cannot choose which one a click takes. BUG-213's rule picks the likely one, but a first click aimed at a construction piece that lies on a solid line takes the solid line (audit `D-06b`: Equal then makes hyp + seg3, not seg1 + seg3).
- **Cause:** no such picker exists (feature gap).
- **Task id(s):** none (recorded only in task `1020`, not built)
- **Fix merge sha:** none
- **Guarding test file(s):** none
- **Status:** open
- **Family:** `ui-input`
- **Related:** BUG-213

### BUG-300
- **Date / turn:** 2026-11-27 (task 1027, from the files and documents audit 1024, row F-81 / F-81b)
- **Reported by:** audit `1024`
- **App(s) & host:** SketchStudio
- **Report:** Download SVG and Download DXF dropped every circle, and wrote construction geometry as real solid lines.
- **What was wrong:** Download SVG of a design with 9 circles wrote 16 `<line>`, 0 `<circle>`; the construction line came out as a solid black line.
- **Cause:** `buildSVG` and `buildDXF` (`apps/sketchstudio/ui/export-manager.js`) each filtered `line | arc | bezier` only, and never read `isConstruction`.
- **Fix:** One declared filter `exportedShapes` (export-manager.js, `EXPORTED_TYPES` incl. circle, never `isConstruction`) feeds both writers; a circle is an SVG `<circle>` / a DXF CIRCLE (with arcApprox its sampled points).
- **Task id(s):** `1027`
- **Fix merge sha:** pending (set at merge)
- **Guarding test file(s):** `tests/export-roundtrip-1027-node.test.js`
- **Status:** fixed (on branch `agents/files-fix-1027`, awaiting merge)
- **Family:** `export-svg`
- **Related:** BUG-301
- **History:** F-id `F-81 / F-81b` of `docs/FILES-AUDIT-1024.md`; probe `tests/audits/files-audit-1024-*.mjs`.

---

### BUG-301
- **Date / turn:** 2026-11-27 (task 1027, from the files and documents audit 1024, row F-84)
- **Reported by:** audit `1024`
- **App(s) & host:** SketchStudio
- **Report:** Our own DXF re-imported mirrored top to bottom.
- **What was wrong:** First lines `(80,4)-(80,40)` came back `(80,-4)-(80,-40)`.
- **Cause:** The DXF importer negates Y (DXF is Y-up, the world Y-down); `buildDXF` wrote the world Y unchanged (the sidebar passed `invertY:false`).
- **Fix:** The DXF writer ALWAYS negates Y and computes an arc's angles and direction from the points as written, so export then import is the identity. Behaviour change (owner/advisor ruling): the Export view's "Invert Y axis" box no longer reaches a DXF (it used to keep the world Y there); it is SVG only and relabelled "Invert Y axis (SVG)". The box is not a stored setting, so nothing stored changes.
- **Task id(s):** `1027`
- **Fix merge sha:** pending (set at merge)
- **Guarding test file(s):** `tests/export-roundtrip-1027-node.test.js`, `tests/arc-direction.test.js` (the DXF arc check now reads Y-up angles)
- **Status:** fixed (on branch `agents/files-fix-1027`, awaiting merge)
- **Family:** `export-svg`
- **Related:** BUG-300
- **History:** F-id `F-84` of `docs/FILES-AUDIT-1024.md`; probe `tests/audits/files-audit-1024-*.mjs`.

---

### BUG-302
- **Date / turn:** 2026-11-27 (task 1027, from the files and documents audit 1024, row F-47a)
- **Reported by:** audit `1024`
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (SVG import)
- **Report:** A NaN coordinate in an SVG became 0: a made-up line.
- **What was wrong:** `<line x1="NaN" ...>` imported as the line (0,0)-(5,5), nothing said.
- **Cause:** `num()` (`packages/core/svg-import.js`) turned every unparsable number into 0; `parsePoints` dropped bad tokens and re-paired the rest.
- **Fix:** `coord()` returns null for a present non-numeric value (an absent one is still SVG's default 0); line, rect, circle, ellipse, polyline and polygon holding one are skipped and counted ("non-numeric coordinate, not imported"), shown by the import's one notice. `parsePoints` returns null on a bad token.
- **Task id(s):** `1027`
- **Fix merge sha:** pending (set at merge)
- **Guarding test file(s):** `tests/svg-import-1027-node.test.js`
- **Status:** fixed (on branch `agents/files-fix-1027`, awaiting merge)
- **Family:** `import-svg`
- **Related:** BUG-303
- **History:** F-id `F-47a` of `docs/FILES-AUDIT-1024.md`; probe `tests/audits/files-audit-1024-*.mjs`.

---

### BUG-303
- **Date / turn:** 2026-11-27 (task 1027, from the files and documents audit 1024, row F-47b)
- **Reported by:** audit `1024`
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (SVG import)
- **Report:** A circle of radius 0 or less imported as a radius-0 circle, silently.
- **What was wrong:** `<circle r="-5">` and `r="0"` gave two circles of radius 0.
- **Cause:** The `circle` emitter (`packages/core/svg-import.js`) took `num(d.r)` with no check.
- **Fix:** A circle with r <= 0 is skipped and counted ("radius zero or negative, not imported") in the same notice.
- **Task id(s):** `1027`
- **Fix merge sha:** pending (set at merge)
- **Guarding test file(s):** `tests/svg-import-1027-node.test.js`
- **Status:** fixed (on branch `agents/files-fix-1027`, awaiting merge)
- **Family:** `import-svg`
- **Related:** BUG-302
- **History:** F-id `F-47b` of `docs/FILES-AUDIT-1024.md`; probe `tests/audits/files-audit-1024-*.mjs`.

---

### BUG-304
- **Date / turn:** 2026-11-27 (task 1027, from the files and documents audit 1024, row F-58)
- **Reported by:** audit `1024`
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (SVG import)
- **Report:** A circle under a non-uniform scale imported as ONE circle of a wrong radius.
- **What was wrong:** `<circle r="5" transform="scale(2,1)">` came in as a circle of radius 7.071.
- **Cause:** The `circle` emitter scaled the radius by `linearScaleOf(ctm)` (sqrt of the determinant), right only for a similarity.
- **Fix:** When the CTM is not a similarity (`isSimilarity`), the circle comes in as the same flattened ring an `<ellipse>` gives (`ellipsePoints` with the CTM applied). A uniform scale still gives a circle.
- **Task id(s):** `1027`
- **Fix merge sha:** pending (set at merge)
- **Guarding test file(s):** `tests/svg-import-1027-node.test.js`
- **Status:** fixed (on branch `agents/files-fix-1027`, awaiting merge)
- **Family:** `import-svg`
- **Related:** BUG-302
- **History:** F-id `F-58` of `docs/FILES-AUDIT-1024.md`; probe `tests/audits/files-audit-1024-*.mjs`.

---

### BUG-305
- **Date / turn:** 2026-11-27 (task 1027, from the files and documents audit 1024, row F-105)
- **Reported by:** audit `1024`
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (open a file / a stored design)
- **Report:** A shape of a file that names a joint the file does not have vanished with no word.
- **What was wrong:** `dangling-refs.sketch.json` (a line on a joint `ghost`) opened as a tab with 0 shapes drawn and no toast.
- **Cause:** `deserializeDocument` (`packages/core/document.js`) loaded the shape as it was and only logged dropped constraints (`dbg.warn`); nothing told the user.
- **Fix:** `deserializeDocument` returns `damagedShapes` (shapes naming a missing joint; what loads is unchanged); the document buffer's `restored()` (`packages/ui/document-buffer-core.js`) shows ONE warning "1 shape in this design was damaged and could not be loaded" for a stored design or a file load (not for a tab switch).
- **Task id(s):** `1027`
- **Fix merge sha:** pending (set at merge)
- **Guarding test file(s):** `tests/files-tabs-1027-node.test.js`
- **Status:** fixed (on branch `agents/files-fix-1027`, awaiting merge)
- **Family:** `storage-lifecycle`
- **Related:** 1016 R1-07
- **History:** F-id `F-105` of `docs/FILES-AUDIT-1024.md`; probe `tests/audits/files-audit-1024-*.mjs`.

---

### BUG-306
- **Date / turn:** 2026-11-27 (task 1027, from the files and documents audit 1024, row F-03 / F-32)
- **Reported by:** audit `1024`
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (document tabs)
- **Report:** A file opened and not edited was lost as a tab on a reload or when switching apps.
- **What was wrong:** Open a file, edit nothing, reload: one empty Untitled. Switching to Shaper: an empty Untitled.
- **Cause:** `captureBufferSnapshot` (`packages/ui/document-buffer-core.js`) wrote no buffer for "one unbound tab without content"; a file home has no content (its baseline is the file) so it counted as an empty Untitled.
- **Fix:** The same test also asks for `!fileHome`: a design opened from a file is kept like an edited one.
- **Task id(s):** `1027`
- **Fix merge sha:** pending (set at merge)
- **Guarding test file(s):** `tests/files-tabs-1027-node.test.js`, `tests/files-1027-live.test.js` (desktop 1280 and phone 390)
- **Status:** fixed (on branch `agents/files-fix-1027`, awaiting merge)
- **Family:** `storage-lifecycle`
- **Related:** BUG-015
- **History:** F-id `F-03 / F-32` of `docs/FILES-AUDIT-1024.md`; probe `tests/audits/files-audit-1024-*.mjs`.

---

### BUG-307
- **Date / turn:** 2026-11-27 (task 1027, from the files and documents audit 1024, row F-94)
- **Reported by:** audit `1024`
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Save as / Open dialog, and every small modal)
- **Report:** Tab left the aria-modal Save as / Open dialog for the page behind.
- **What was wrong:** Tab x9 from the name field reached the sidebar button, header tabs, document tabs and ribbon behind the dialog.
- **Cause:** The shared small modal shell (`openSmallModal`, `packages/ui/template-picker.js`) handled only Escape.
- **Fix:** One shared `trapTab(panel, e)` (`packages/ui/template-picker.js`) wraps Tab / Shift+Tab inside the panel's own visible controls; `openSmallModal` and `openTemplatePicker` both call it. Behaviour change: the name prompt, choice and close-unsaved modals trap Tab too.
- **Task id(s):** `1027`
- **Fix merge sha:** pending (set at merge)
- **Guarding test file(s):** `tests/files-1027-live.test.js` (desktop 1280 and phone 390)
- **Status:** fixed (on branch `agents/files-fix-1027`, awaiting merge)
- **Family:** `ui-input`
- **Related:** none
- **History:** F-id `F-94` of `docs/FILES-AUDIT-1024.md`; probe `tests/audits/files-audit-1024-*.mjs`.

---

### BUG-310
- **Date / turn:** 2026-11-27 (audit ID `B-01`; fixed in task `1028`)
- **Reported by:** audit `1026` (`B-C06`, `B-A11`, `B-X09`, `B-X12`, `B-C2C07`, `B-C2C21`, `B-OV07`, `B-OV21`, `B-CP07`, `B-CP21`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `B-01`: emptying a draw-time box does not unlock it. The last valid text keeps the lock: Circle Ø 60, Backspace x2, Enter gives a Ø 6 circle with a driving `d1 = 6`. The Arc radius / sweep, the Slot span / width and the Polygon N do the same. The two-field Line and Rectangle boxes already unlocked.
- **What was wrong:** an emptied single box sent a preview event with no `field` and no `value`, and each single-field tool's guard dropped it (`circle-tool.js`, `arc-tool.js`, `slot-tool.js` read the event by its field). The polygon's N field kept its count (`polygon-tool.js` keeps the old N when the text reads no number).
- **Cause:** `packages/ui/numeric-input-manager.js` `handlePreview`: "unlocked" was sent only for a Ctrl+Z reset (`detail.reset`). A typed field the user emptied was not read as unlocked, and the single box's field was omitted when its text read nothing.
- **Fix:** in `handlePreview` (ONE place): a typed field whose text is empty is sent as `detail.reset` (the unlock every tool already honours), and the single box always sends its `field`. No tool guard changed.
- **Task id(s):** `1028`
- **Fix merge sha:** open (`agents/drawbox-fix-1028`, awaiting merge)
- **Guarding test file(s):** `tests/drawbox-fix-1028-node.test.js` (`B-01 circle`, `B-01 arc`, `B-01 slot`, `B-01 polygon`)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in audit `1026` -> fixed in task `1028`. Probe before: `ROW B-C06 | Circle | ... | DEV: circles [3] dims 1 || ... FINAL shapes{C[r=3 c=-30,0]} cons{distance=6:d1Ø pointOnLine}`. After: `ROW B-C06 | ... | OK || ... FINAL shapes{C[r=30 c=-30,0]} cons{pointOnLine}`. `B-C2C07` before `dims [[51.37,false],[4,false]]`, after `dims [[51.37,false]]`: only the slot's own width dimension, which every slot gets, so the probe's check still prints DEV. `B-P07` before: N 5 kept; after: the remembered N (7).

---

### BUG-311
- **Date / turn:** 2026-11-27 (audit ID `B-02`; fixed in task `1028`)
- **Reported by:** audit `1026` (`B-R203`, `B-R205`, `B-R220`, `B-RC04`, `B-RC05`, `B-RC08`, `B-RC20`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `B-02`: a rectangle committed by Enter gets `pointOnLine` snaps to an axis that the same rectangle committed by a click does not. Example: 2-point W 40 H 20 from (-40,-10), where the right side lands on the Y axis.
- **What was wrong:** the click path and the Enter path were two copies of the placement. Enter's copy re-ran `findSnap` on every corner of the placed rectangle.
- **Cause:** `packages/ui/input-handlers/rect-tool.js` `finalizeRectFromActive` (the three `findSnap` / `applySnapConstraint` loops, one per mode).
- **Fix:** ONE `placeRect(state, endPt, endSnap)` in `rect-tool.js`, called by the click (`handleRectPointerUp`) and by Enter (`finalizeRectFromActive`). The click's rules apply to both: snaps recorded at the clicks, a 0.01 coincident to an existing joint, and the typed sides as dimensions.
- **Task id(s):** `1028`
- **Fix merge sha:** open (`agents/drawbox-fix-1028`, awaiting merge)
- **Guarding test file(s):** `tests/drawbox-fix-1028-node.test.js` (`B-02`: Enter and click give equal constraint counts, 2-point and centre)
- **Status:** fixed
- **Family:** `snap-not-applied`
- **History:** found in audit `1026` -> fixed in task `1028`. Probe before: `ROW B-R205 ... cons{horizontal vertical horizontal vertical coincident coincident coincident coincident pointOnLine distance=40:d1 distance=20:d2} dof=8`. After: `cons{horizontal vertical horizontal vertical coincident coincident coincident coincident distance=40:d1 distance=20:d2} dof=16`, which is the click's `B-R209`. Centre: `B-RC05` after `dof=26` = `B-RC09` (click) `dof=26`. Task `1033` (BUG-350, X-01): the Enter path still passed a null end snap (the preview copy it read was rebuilt on every move); Enter now gets the shown snap, as the click.

---

### BUG-312
- **Date / turn:** 2026-11-27 (audit ID `B-03`; fixed in task `1028`)
- **Reported by:** audit `1026` (`B-R302`..`B-R310`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `B-03`: the 3-point rectangle has no value box on click 1 or click 2. A typed digit opens the legacy box, but Enter then draws nothing or ignores the typed height, and `0` is not refused.
- **What was wrong:** the rectangle tool's preview / commit listeners read only the two-field W x H box. A 3-point rectangle had no box of its own, and Enter returned false without a second point.
- **Cause:** `packages/ui/input-handlers/rect-tool.js` (`onPreview` handled the sized modes only; `finalizeRectFromActive` returned false for a 3-point rectangle; no `openCreationBoxes` for the 3-point mode).
- **Fix:** the 3-point rectangle opens a LENGTH box after click 1 and a HEIGHT box once the base is placed, both through the shared `openCreationBoxes` path. A typed length holds the base along the cursor's direction, and a typed height holds the third point on the cursor's side. Enter and a click place the same thing through `placeBase` / `placeRect`. The typed length and height become the base side's and the next side's dimensions (name / formula / `param = value` kept). `0` is refused by the shared size rule.
- **Task id(s):** `1028`
- **Fix merge sha:** open (`agents/drawbox-fix-1028`, awaiting merge)
- **Guarding test file(s):** `tests/drawbox-fix-1028-node.test.js` (`B-03 ... by enter`, `B-03 ... by click`, `B-03 ... a typed 0 is refused`)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in audit `1026` -> fixed in task `1028`. Probe before: `ROW B-R306 | Rect 3-point | after click 2: type 20 (height), Enter | DEV: bbox {"w":50,"h":30,...}`. After: `ROW B-R306 ... | OK || ... L[len=50 ...] L[len=20 ang=-90 ...]`. `B-R309` (typed 0) before: 4 shapes drawn; after: `shapes{}`. `B-R303` / `B-R304` still print `DEV: bbox null`: their cells expected a W x H box at click 1. Enter now places the base and opens the height box (`LIVE ... box=single[0] focus=dimInput`).

---

### BUG-313
- **Date / turn:** 2026-11-27 (audit ID `B-04`; fixed in task `1028`)
- **Reported by:** audit `1026` (`B-A303`, `B-A305`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `B-04`: the 3-point arc slot drops a typed span (`30`) and its formula (`d1 / 2`). The centre-point arc slot keeps its span.
- **What was wrong:** the span dimension was made for the straight modes and the centre-point arc only.
- **Cause:** `packages/ui/input-handlers/slot-tool.js` `commitSlot` (`spanJoints` required `!isArcMode(mode)`).
- **Fix:** the same condition now includes the 3-point arc slot. Its span box is the distance between its two end centres (`resolveSpanEnd`), so a typed span is a driving distance on `c1Id`-`c2Id`. The centre-point arc slot keeps its radius.
- **Task id(s):** `1028`
- **Fix merge sha:** open (`agents/drawbox-fix-1028`, awaiting merge)
- **Guarding test file(s):** `tests/drawbox-fix-1028-node.test.js` (`B-04`)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in audit `1026` -> fixed in task `1028`. Probe before: `ROW B-A303 ... cons{... distance=23.34:d1Ø}` (no span). After: `cons{... distance=23.34:d1Ø distance=30:d2}`. `B-A305` after: `distance=20{d1 / 2}`.

---

### BUG-314
- **Date / turn:** 2026-11-27 (audit ID `B-05`; fixed in task `1028`)
- **Reported by:** audit `1026` (`B-L30`, `B-X02`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `B-05`: Line, a typed length, then a right-click: TWO segments, the typed one (40) and a stray one to the cursor (1.03).
- **What was wrong:** the right button's DOWN committed the segment and started the next one. Its UP then reached `handleLinePointerUp` and placed a click segment to the cursor. Untyped, the same UP made a zero-length segment, which ended the chain only by accident (the abort).
- **Cause:** `packages/ui/input-handlers/drawing-tools.js` `handleDrawingPointerDown` (the right-click branch committed the segment and left the chain open).
- **Fix:** the right-click branch (ONE place) commits the segment and finishes the chain (`finishLineChain`), typed or not. The release finds no line being drawn. A typed length the sketch refuses (BUG-315) keeps the chain.
- **Task id(s):** `1028`
- **Fix merge sha:** open (`agents/drawbox-fix-1028`, awaiting merge)
- **Guarding test file(s):** `tests/drawbox-fix-1028-node.test.js` (`B-05`), `tests/drawbox-fix-1028-live.test.js` (`B-05`, desktop 1280x800, real right button)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in audit `1026` -> fixed in task `1028`. Probe before: `ROW B-L30 ... FINAL shapes{L[len=40 ...] L[len=1.03 ...]}`. After: `ROW B-L30 ... FINAL shapes{L[len=40 ang=-42.89 -60,10>-30.69,37.22]} cons{distance=40:d1}`. Behaviour change (advisor-approved): after a typed right-click the chain ends, as it already did untyped. Task `1030` (BUG-330, advisor ruling): an UNTYPED right-click ends the chain with NO segment (it made one); the rule moved to `line-tool.js rightClickLine`, reached from the one right-button guard in `input-manager.js`.

---

### BUG-315
- **Date / turn:** 2026-11-27 (audit IDs `B-06`, `B-08`; fixed in task `1028`)
- **Reported by:** audit `1026` (`B-X03`, `B-OC1`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `B-06`: an Enter-committed Line merged its end with ANY joint within 0.5 mm, and the solver moved an unrelated line. `B-08`: a typed length that conflicts with a LOCKED point silently became a reference `(40)`.
- **What was wrong:** the Enter path (`finalizeLineFromActive`) reused an existing joint within 0.5 mm as the end, while the click path makes a new end joint with a coincident within 0.01. A typed distance that the sketch could not hold came in as a reference, and nothing told the user.
- **Cause:** `packages/ui/input-handlers/line-tool.js` `finalizeLineFromActive` (`findNearbyJoint(..., 0.5)` reused as the end joint). For B-08, both commit paths created the typed distance and never checked that it drives.
- **Fix:** ONE merge rule, `mergeEndWithNearby` (the click's: a new end joint, coincident with a joint within `END_MERGE_TOL` = 0.01), used by both paths. ONE `addTypedSizes` makes the typed length's dimension in both paths. When it came in as a reference measuring another value, the segment is put back (`refuseSegment`: the snapshot from before it, the draw goes on) and the length field is refused with the edit box's wording (`numeric-input-manager.js` `cantSetText`, BUG-181: `Can't set to 40.004 mm — the sketch is over constrained`) until it is typed again (`refuseLiveValue`).
- **Task id(s):** `1028`
- **Fix merge sha:** open (`agents/drawbox-fix-1028`, awaiting merge)
- **Guarding test file(s):** `tests/drawbox-fix-1028-node.test.js` (`B-06`, `B-08` by Enter and by click)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in audit `1026` -> fixed in task `1028`. Probe before: `ROW B-X03 ... L[len=10 ang=-90 10.1,30>10.1,40] L[len=40.3 ang=0 -30.2,30>10.1,30]` (the old line moved to x 10.1). After: `ROW B-X03 ... FINAL shapes{L[len=10 ang=-90 10,30>10,40] L[len=40.3 ang=0 -30,30>10.3,30]}` (the old line stays at x 10). `B-L14` (end exactly on an existing endpoint) before `DEV: end landed on the point but no coincident`, after `OK ... cons{horizontal coincident distance=40:d1 ...}`. The audit's `B-OC1` (locked point 0.3 mm past the typed end) no longer merges, so the typed 40.3 now drives (`cons{... distance=40.3:d1 ...}`, before `distance=40.3:d1(ref)`). The probe still prints `DEV: no warning`, but nothing is refused because nothing conflicts. A real conflict (an end within 0.01 of a locked point, typed 40.004 to a point 40 away) is refused: node test `B-08`.

---

### BUG-316
- **Date / turn:** 2026-11-27 (audit ID `B-07`; fixed in task `1028`)
- **Reported by:** audit `1026` (`B-A20a`..`B-A20d`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `B-07`: an Arc sweep of `0` or `-90` was silently ignored (the arc was placed at the cursor's sweep). `360` / `720` were clamped to 359.999 and made an arc whose start and end are the same point.
- **What was wrong:** the box refused only lengths. The arc tool dropped a sweep of 0 or less and clamped 360 or more.
- **Cause:** `packages/ui/input-handlers/arc-tool.js` `takeTyped` (`detail.value > 0 ? Math.min(value, 359.999) : null`); `numeric-input-manager.js` `liveRefusal` had no rule for an angle field.
- **Fix:** a box may declare its own value rule (`{ single: { field, quantity, refuse } }` -> `showSingleInput(..., refuse)`). `numeric-input-manager.js` `boxRefusal` is the ONE refusal: the parser's message, else the field's rule, else its quantity's. The arc's sweep box declares `sweepRefusal` ("A sweep must be more than 0 and less than 360 degrees."), and the same rule decides what locks the sweep. Enter and a click place nothing until the text is fixed.
- **Task id(s):** `1028`
- **Fix merge sha:** open (`agents/drawbox-fix-1028`, awaiting merge)
- **Guarding test file(s):** `tests/drawbox-fix-1028-node.test.js` (`B-07`)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in audit `1026` -> fixed in task `1028`. Probe before: `ROW B-A20a | Arc | sweep 0, Enter | ... FINAL shapes{arc[-30,0 10,0 -6.7,-32.52]}`, `B-A20c` `arc[-30,0 10,0 10,0]`. After: `B-A20a`..`B-A20d` `FINAL shapes{}`.

---

### BUG-317
- **Date / turn:** 2026-11-27 (audit IDs `B-09`, `B-18`, `B-19`; fixed in task `1028`)
- **Reported by:** audit `1026` (`B-F14d`; `B-F06`, `B-F14a`, `B-F14b`, `B-F14e`, `B-F15`, `B-O04`, `B-O10a`, `B-O10d`, `B-O10e`; `B-F08`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `B-09`: Fillet `6abc` said "Enter a radius greater than zero". `B-18`: Fillet and Offset refused by toast only, and with different wording from each other and from the draw boxes. `B-19`: a canvas click with a typed radius CANCELLED the fillet.
- **What was wrong:** Fillet showed its own sentence except for 5 parse codes. Offset prefixed "Offset: ". Neither used the draw boxes' inline hint. A click on empty canvas with the radius box open ran `cancelAll`.
- **Cause:** `packages/ui/input-handlers/fillet-tool.js` `commitFilletInput` (the `formulaErr` whitelist + toast) and `pickWhileInputOpen` (`cancelAll` on an empty-canvas click); `packages/ui/input-handlers/offset-tool.js` `commitOffsetInput` (toast).
- **Fix:** both boxes refuse through `numeric-input-manager.js` `boxRefusal`, the draw boxes' rule and wording (Offset passes its own value rule, `core/offset.js` `offsetDistanceRefusal`: any sign, never 0). The text is shown under the box, in the ONE hint line, by the external box's handle `refuse(text)` (`attachExternalCompletion`), live while typing and on Enter, with no toast. An empty-canvas click with the Fillet box open commits it (`commitFilletInput`), as a click commits a draw box. Esc still cancels.
- **Task id(s):** `1028`
- **Fix merge sha:** open (`agents/drawbox-fix-1028`, awaiting merge)
- **Guarding test file(s):** `tests/drawbox-fix-1028-node.test.js` (`B-09 / B-18 fillet`, `B-18 offset`, `B-19 fillet`); updated: `tests/fillet-polish-666-node.test.js`, `tests/fillet-polish-666-live.test.js` (F9: the refusal is inline, no toast), `tests/fillet-handle-646.test.js` (section 6: a click on empty canvas applies the box's R=5 in one undo step; it asserted the old abandon and turned the merge gate red)
- **Status:** fixed
- **Family:** `notice-wording`
- **History:** found in audit `1026` -> fixed in task `1028`. Probe before: `ROW B-F14d | Fillet | radius "6abc", Enter | ... toasts=["⚠️Enter a radius greater than zero"]`, `B-O10d ... toasts=["⚠️Offset: unexpected 'abc' at 1."]`, `B-F08 | DEV: arcs 0`. After: `B-F14d ... hint="unexpected 'abc' at 1" toasts=[]`, `B-F14a ... hint="A length must be more than 0." toasts=[]`, `B-O10d ... hint="unexpected 'abc' at 1" toasts=[]`, `B-O10a ... hint="an offset distance cannot be 0 (a negative distance puts the offset on the other side)" toasts=[]`, `B-F08 | OK` (1 arc). `B-F06` prints `DEV: arcs 0 toasts []`: its check wants a toast, and the refusal is now the hint `"nothing to evaluate"`.

---

### BUG-318
- **Date / turn:** 2026-11-27 (audit ID `B-13`; fixed in task `1028`)
- **Reported by:** audit `1026` (`B-X04`, `B-A17`, `B-P15`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `B-13`: a name in an angle or count field was refused (`"=" is not allowed here`): Line angle `ang = 30`, Arc sweep `sw = 90`, Polygon N `n = 6`. The pattern dialog accepts names in its Quantity / Angle fields.
- **What was wrong:** `readBoxText` let `name = value` through in a length field only.
- **Cause:** `packages/ui/numeric-input-manager.js` `readBoxText` (`allowAssign` defaulted to `quantity === 'length'`).
- **Fix (advisor ruling, option c):** `readBoxText` reads `name = value` in every box (ONE place). An angle or a count box makes no dimension: `param = value` with an existing user parameter updates that parameter (the tools apply `liveAssign` at their commit: line angle, arc sweep, polygon N, as they already do for a length), and a FREE name is refused with "a name needs a dimension; this value makes none".
- **Task id(s):** `1028`
- **Fix merge sha:** open (`agents/drawbox-fix-1028`, awaiting merge)
- **Guarding test file(s):** `tests/drawbox-fix-1028-node.test.js` (`B-13`)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in audit `1026` -> fixed in task `1028`. Probe before: `ROW B-X04 | Line | angle box: a name "ang = 30" ... hint=""=" is not allowed here"`. After: `ROW B-X04 ... hint="a name needs a dimension; this value makes none"` (likewise `B-A17` `sw = 90`, `B-P15` `n = 6`: no such parameter, so it is a free name). An existing parameter (`ang = 30`, `n = 5`) updates it and draws: node test `B-13`.

---

### BUG-319
- **Date / turn:** 2026-11-27 (audit IDs `B-14`, `B-15`; fixed in task `1028`)
- **Reported by:** audit `1026` (`B-R202`, `B-R202b`, `B-RC02`, `B-RC02b`; `B-C04`, `B-X08`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `B-14`: Rectangle (2-point, centre): click, then Enter with no size closed the box and left the draw armed. `B-15`: Tab inside a one-field box (Circle Ø, Arc, Slot) moved the focus out to the page (the SKETCHES card's collapse button), so a later Enter pressed that button.
- **What was wrong:** `enterCorner` returned null before the cursor moved, so the too-small check (which keeps the box open) was skipped. The one-field box let Tab go to the browser in draw mode.
- **Cause:** `packages/ui/input-handlers/rect-tool.js` `enterCorner`; `packages/ui/numeric-input-manager.js` single-box keydown (Tab handled in edit / view mode only).
- **Fix:** `enterCorner` falls back to the first click itself (a size of 0: the box stays open). In a draw-time one-field box, Tab goes to the "next" field, which is this field: the focus stays and the text is selected, like the two-field box's Tab.
- **Task id(s):** `1028`
- **Fix merge sha:** open (`agents/drawbox-fix-1028`, awaiting merge)
- **Guarding test file(s):** `tests/drawbox-fix-1028-node.test.js` (`B-14`, `B-15`), `tests/drawbox-fix-1028-live.test.js` (`B-15`, desktop 1280x800 + phone 390x844)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in audit `1026` -> fixed in task `1028`. Probe before: `ROW B-R202 ... | DEV: box closed on a refused Enter`; after: `OK`. `ROW B-C04 ... LIVE ... box=single[80] focus=BUTTON`; after: `focus=dimInput`.

### BUG-320
- **Date / turn:** 2026-11-27 (audit ID `I-01`; fixed in task `1030`)
- **Reported by:** audit `1023` (`SWR-025..039`, `RCC-025..039`, phone `tap other tool` / `tap same tool`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `I-01`: Slot (every variant), a pick made, a value typed, then another tool picked (or Slot re-clicked): the slot is dropped but its value box (`#dimInput "22"`) stays on the canvas over the next tool.
- **What was wrong:** a tool switch only closed the boxes of a draw that had opened a draw step (`closeDrawStep` fires its cancel listeners); Slot never opens one, so nothing closed its box. Esc worked because `handleEscape` reset every draw tool itself.
- **Cause:** `packages/ui/input-manager.js` `leaveActiveTool` (it ran `closeDrawStep` only, not the Esc cleanup).
- **Fix:** ONE cancel for what a tool holds, `cancelActiveWork` (`input-manager.js:1515`), shared by Esc, a tool switch (`leaveActiveTool`, `:1544`) and Undo with a pick pending: it resets every tool's state (`resetDrawingState` closes the Slot boxes). The re-click half is BUG-323 (a re-click keeps the slot and its box).
- **Task id(s):** `1030`
- **Fix merge sha:** open (`agents/interrupts-fix-1030`, awaiting merge)
- **Guarding test file(s):** `tests/interrupts-fix-1030-node.test.js` (`I-01`, every Slot variant)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in audit `1023` -> fixed in task `1030`. Probe before: `SWR-014 | slot-c2c | boxTyped | ribbon-switch | ... tool=circle boxes=[dimInput("22")]`; after: `SWR-014 | slot-c2c | boxTyped | ribbon-switch | ... tool=circle boxes=[none] ... hist=(U:1,R:1)`.

### BUG-321
- **Date / turn:** 2026-11-27 (audit ID `I-02`; fixed in task `1030`)
- **Reported by:** audit `1023` (`ESC-044`, `ESC-070`, `ESC-013`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `I-02`: ONE Esc inside the Text editor or the Dimension value box closed the box only; a second Esc was needed to leave the tool (owner ruling BUG-105: one Esc cancels and leaves the tool). The 3-point rectangle box had the same fault; task `1028` rebuilt that box (`ESC-004 ... tool=select` on main before this task).
- **What was wrong:** the box's Esc reaches the canvas Esc through the `liveDimensionCancelled` event, and its listener ran `handleEscape` only for the draw tools with `state.active` and Offset / Fillet. The Text editor's Esc never raised the event.
- **Cause:** `packages/ui/input-manager.js` `liveDimensionCancelled` listener (a tool list), `packages/ui/input-handlers/text-tool.js` editor keydown.
- **Fix:** the listener (`input-manager.js:1299`) runs the canvas Esc for EVERY tool but Select (in Select a box's Esc only closes that box: the dimension edit box, a text edited from its menu); the Text editor's Esc raises the same event (`text-tool.js:298`). The box's Ctrl+Z at its opening value raises it with `{ undo: true }` (`numeric-input-manager.js:1069`): the canvas Undo then (BUG-324).
- **Task id(s):** `1030`
- **Fix merge sha:** open (`agents/interrupts-fix-1030`, awaiting merge)
- **Guarding test file(s):** `tests/interrupts-fix-1030-node.test.js` (`I-02` text, dimension)
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-105, BUG-223
- **History:** found in audit `1023` -> fixed in task `1030`. Probe before: `ESC-006 | text | boxTyped | Esc | ... post=tool=text`, `ESC-010 | dim | boxTyped | Esc | ... post=tool=dim`; after: `ESC-033 | dim | boxTyped | Esc | ... tool=select ... hist=(U:1,R:1)`.

### BUG-322
- **Date / turn:** 2026-11-27 (audit ID `I-03`; fixed in task `1030`)
- **Reported by:** audit `1023` (Esc x17, ribbon switch x18, key switch x4, phone x6; `F2-*`, `F4-esc2`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `I-03`: the 1st click of Line / Rect / Circle / Arc / Polygon / Bezier / Dimension opens an undo step, which clears Redo; Esc or a tool switch drops the step but Redo stays empty: a cancelled draw lost the user's redo history.
- **What was wrong:** every saved step clears the Redo branch; a step that is later DROPPED (it changed nothing) never gave it back. Two hand copies restored it for one case each (a no-op drag, BUG-150; a refused parameter edit).
- **Cause:** `packages/core/sketch-state.js` `saveStateForce` / `closeDrawStep` / `discardSnapshotAt`.
- **Fix:** ONE rule in `sketch-state.js` (`:84`, `:208`): ONE slot on the state, `_clearedRedo = { entry, redo }`, holds the newest save that cleared a non-empty Redo branch and that branch (overwritten by the next clearing save, so at most one extra branch is held and the HISTORY_DEPTH bound stays: only the newest step can ever be dropped), and `closeDrawStep` (a cancelled draw) and `discardSnapshotAt` (a cancelled Dimension placement, a no-op drag, a refused edit, a no-op Shaper Prepare cut edit) give it back when they drop that entry. The two hand copies are deleted (`selection-tools.js settleDragUndo`, `dimension-seams.js applyParameterChange`). Behaviour change (advisor-approved): a no-op Shaper Prepare cut-plan edit no longer wipes Redo either.
- **Task id(s):** `1030`
- **Fix merge sha:** open (`agents/interrupts-fix-1030`, awaiting merge)
- **Guarding test file(s):** `tests/interrupts-fix-1030-node.test.js` (`I-03`, `I-03 memory`: one retained branch), `tests/drag-noop-redo-ux12-1011-node.test.js` (BUG-150), `tests/parameters-batch.test.js` (a refused edit keeps the stacks)
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-150
- **History:** found in audit `1023` -> fixed in task `1030`. Probe before: `ESC-002 | line | after1st | Esc | base(U:1,R:1) -> ... hist=(U:1,R:0)`; after: `ESC-002 | line | after1st | Esc | base(U:1,R:1) -> ... hist=(U:1,R:1)`.

### BUG-323
- **Date / turn:** 2026-11-27 (audit ID `I-04`; fixed in task `1030`)
- **Reported by:** audit `1023` (`RCC-002..042`, phone x6)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `I-04`: re-clicking the active draw tool's button kept the tool but wiped the half-made draw and the typed box value; the constraint tools kept theirs. Advisor default (one rule): a re-click does nothing.
- **What was wrong:** `switchToTool` returned early on a same-tool call for the constraint tools only; every other tool ran `leaveActiveTool`, which cancels the draw.
- **Cause:** `packages/ui/input-manager.js` `switchToTool`.
- **Fix:** `switchToTool` (`input-manager.js:1580`) returns for ANY same-tool call (re-click or key): the tool keeps what it holds. The activation itself is `armTool` (`:1592`). A Rect / Slot variant changed from the dropdown mid-draw starts the tool again (`tool-ribbon.js:402`, `restartActiveTool`), since the draw was the old shape. This also ends the Rectangular Pattern re-click making a live pattern (`I-13`).
- **Task id(s):** `1030`
- **Fix merge sha:** open (`agents/interrupts-fix-1030`, awaiting merge)
- **Guarding test file(s):** `tests/interrupts-fix-1030-node.test.js` (`I-04` rect, line, circle, slot)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in audit `1023` -> fixed in task `1030`. After: `RCC-006 | rect-2pt | boxTyped | re-click-same | ... boxes=[dualInput(["25","0.6"])] active=rect ... COMPLETION(Enter): dShapes=4`.

### BUG-324
- **Date / turn:** 2026-11-27 (audit ID `I-05`; fixed in task `1030`)
- **Reported by:** audit `1023` (`UND` 14 cells, `RED` 15 cells)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `I-05`: Ctrl+Z partway through a tool: the draw tools cancelled the draw and LEFT the tool; Fillet / Mirror / Dimension / the constraint tools undid the PREVIOUS finished step (an older step undone by a mid-pick Ctrl+Z) and Ctrl+Y redid a step and dropped the pick. Owner ruling: Ctrl+Z with a pick pending cancels the pick / half-made shape and STAYS in the tool, no undo step; the next Ctrl+Z undoes the previous finished step; Ctrl+Y with a pick pending does nothing to the pick.
- **What was wrong:** the history source knew only "a draw tool with `state.active`" (then Esc, which leaves the tool); a pick held by any other tool fell through to a normal undo / redo.
- **Cause:** `packages/ui/input-manager.js` `sketchHistory` (the ONE undo / redo of the Design surface, keys and footer buttons).
- **Fix:** `TOOL_PENDING` (`input-manager.js:1554`) declares what each tool holds between its picks; `sketchHistory` undo (`:1256`) runs `restartActiveTool` (cancel what it holds, clear the selection its picks lit, arm the same tool) when one is pending, else `state.undo()`; redo does nothing while one is pending (BUG-329).
- **Task id(s):** `1030`
- **Fix merge sha:** open (`agents/interrupts-fix-1030`, awaiting merge)
- **Guarding test file(s):** `tests/interrupts-fix-1030-node.test.js` (`I-05`), `tests/draw-undo-node-runner.js` (`ctrl+z while line active`: the Line tool now stays)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in audit `1023` -> fixed in task `1030`. Probe before: `UND-019 | fillet | after1st | Ctrl+Z | base(U:1,R:1) -> tool=fillet ... hist=(U:0,R:2)` (the older step undone); after: `UND-019 | fillet | after1st | Ctrl+Z | base(U:1,R:1) -> tool=fillet ... hist=(U:1,R:1)`. Behaviour change (owner ruling): Ctrl+Z mid-draw stays in the draw tool (TASK 549 had it end the tool).

### BUG-325
- **Date / turn:** 2026-11-27 (audit ID `I-06`; fixed in task `1030`)
- **Reported by:** audit `1023` (`UND-067`, `F2-dim`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `I-06`: Ctrl+Z while a dimension label was being placed removed the dimension from the document but left `placing=true`; Ctrl+Y brought the half-placed dimension back.
- **What was wrong:** the undo restored the snapshot under the placement instead of cancelling the placement.
- **Cause:** `packages/ui/input-manager.js` `sketchHistory` (a placement was not a pending pick).
- **Fix:** the same rule as BUG-324: a placement is the Dimension tool's pending pick (`TOOL_PENDING[DIMENSION]`), so Ctrl+Z cancels it (`resetDimensionState` drops its birth step, giving Redo back, BUG-322) and stays in the tool.
- **Task id(s):** `1030`
- **Fix merge sha:** open (`agents/interrupts-fix-1030`, awaiting merge)
- **Guarding test file(s):** `tests/interrupts-fix-1030-node.test.js` (`I-06`)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in audit `1023` -> fixed in task `1030`. Probe before: `UND-026 | dim | dimPlacing | Ctrl+Z | ... placing=true ... hist=(U:1,R:1)`, `UZY-026 | dim | dimPlacing | Ctrl+Z,Ctrl+Y | ... placing=true`; after: `UND-026 | dim | dimPlacing | Ctrl+Z | ... placing=false ... hist=(U:1,R:1)`.

### BUG-326
- **Date / turn:** 2026-11-27 (audit ID `I-08`; fixed in task `1030`)
- **Reported by:** audit `1023` (`ESC-063`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `I-08`: Esc during a point drag ended the drag but KEPT the moved position as an undo step (`U:1->2`, `R:1->0`). Owner ruling: Esc during a drag puts everything back, no undo step.
- **What was wrong:** `handleEscape` set `state.drag = null` without restoring the drag's start (only the transform-box gesture had a put-back).
- **Cause:** `packages/ui/input-manager.js` `handleEscape`.
- **Fix:** `cancelPointDrag` (`selection-tools.js:542`): the drag's ONE snapshot is restored and its step dropped (Redo given back, BUG-322). `cancelActiveWork` runs it with `cancelTransformGesture`, so Esc and a tool switch (BUG-328) both put a drag back.
- **Task id(s):** `1030`
- **Fix merge sha:** open (`agents/interrupts-fix-1030`, awaiting merge)
- **Guarding test file(s):** `tests/interrupts-fix-1030-node.test.js` (`I-08`), `tests/drag-target-release-live.test.js` (its Esc mid-drag step now asserts the put-back, owner ruling)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in audit `1023` -> fixed in task `1030`. Probe before: `ESC-027 | select-drag | midDrag | Esc | base(U:1,R:1) -> ... hist=(U:2,R:0)`; after: `ESC-027 | select-drag | midDrag | Esc | base(U:1,R:1) -> ... hist=(U:1,R:1)`.

### BUG-327
- **Date / turn:** 2026-11-27 (audit ID `I-09`; fixed in task `1030`)
- **Reported by:** audit `1023` (`SWR-063`, screenshot `transform-box-zombie-after-switch-to-circle.png`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `I-09`: a value typed in the transform box (`#tbox-input` "30"), then the Circle tool from the ribbon: the box stayed on the canvas.
- **What was wrong:** the tool switch did not close the transform box's typed value.
- **Cause:** `packages/ui/input-manager.js` `leaveActiveTool`.
- **Fix:** `cancelActiveWork` closes it (`transform-box.js closeTransformInput`, exported for it).
- **Task id(s):** `1030`
- **Fix merge sha:** open (`agents/interrupts-fix-1030`, awaiting merge)
- **Guarding test file(s):** `tests/interrupts-fix-1030-live.test.js` (`I-09`, desktop 1280x800)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in audit `1023` -> fixed in task `1030`. Probe before: `SWR-027 | transform | transformBoxTyped | ribbon-switch | ... tool=circle boxes=[tboxInput("30")]`; after: `SWR-027 | transform | transformBoxTyped | ribbon-switch | ... tool=circle boxes=[none]`.

### BUG-328
- **Date / turn:** 2026-11-27 (audit ID `I-12`; fixed in task `1030`)
- **Reported by:** audit `1023` (`SWK-063`, `SWK-064`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `I-12`: a tool key during a drag (a point, a transform handle) switched the tool with the drag still live until the release.
- **What was wrong:** the tool switch did not touch `state.drag`.
- **Cause:** `packages/ui/input-manager.js` `leaveActiveTool`.
- **Fix:** `cancelActiveWork` (run by `leaveActiveTool`) first puts the drag back (`cancelTransformGesture`, `cancelPointDrag`, BUG-326), then the switch.
- **Task id(s):** `1030`
- **Fix merge sha:** open (`agents/interrupts-fix-1030`, awaiting merge)
- **Guarding test file(s):** `tests/interrupts-fix-1030-node.test.js` (`I-12`)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in audit `1023` -> fixed in task `1030`. Probe before: `SWK-027 | select-drag | midDrag | key-switch | ... tool=circle ... drag=joint ... hist=(U:2,R:0)`, `SWK-028 | transform | transformDrag | key-switch | ... drag=transform`; after: `SWK-027 ... tool=circle ... drag=no ... hist=(U:1,R:1)`, `SWK-028 ... drag=no`.

### BUG-329
- **Date / turn:** 2026-11-27 (audit ID `I-15`; fixed in task `1030`)
- **Reported by:** audit `1023` (`RED-011`, `RED-012`, `RED-041`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `I-15`: Ctrl+Y with nothing to redo cancelled a half-made 3-point rectangle / Bezier.
- **What was wrong:** `state.redo` ran `closeDrawStep` before its empty-Redo check.
- **Cause:** `packages/ui/input-manager.js` `sketchHistory` redo (it called `state.redo` mid-draw).
- **Fix:** with a pick pending (`toolPickPending`, BUG-324) the history source's redo does nothing (`input-manager.js:1256`).
- **Task id(s):** `1030`
- **Fix merge sha:** open (`agents/interrupts-fix-1030`, awaiting merge)
- **Guarding test file(s):** `tests/interrupts-fix-1030-node.test.js` (`I-15`, `I-05` Ctrl+Y)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in audit `1023` -> fixed in task `1030`. Probe before: `RED-016 | bezier | after1st | Ctrl+Y | ... active=no ... hist=(U:1,R:0)`; after: `RED-016 | bezier | after1st | Ctrl+Y | ... active=bezier ... hist=(U:2,R:0)` (the draw's own step kept).

### BUG-330
- **Date / turn:** 2026-11-27 (audit ID `I-17`; fixed in task `1030`)
- **Reported by:** audit `1023` (`RCK` 31 cells; same cause as `B-05`, BUG-314)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `I-17`: a right-click on empty canvas in a draw tool acted as a left click: it started the shape, placed the next point or completed it (rect `shapes 8->12`, polygon `8->20`).
- **What was wrong:** only Select / Dimension consumed the right press (for the context menu); every other tool got it as a left press, and its release as a left release.
- **Cause:** `packages/ui/input-manager.js` `handlePointerDown` / `handlePointerUp`.
- **Fix:** `rightPressIgnored` (`input-manager.js:546`): in every tool but Select, a right press and its release reach no tool (after the Select / Dimension menu check). Line keeps its ruling in ONE place, `line-tool.js:130 rightClickLine`: a typed length is committed, then the chain ends; never a segment to the cursor (the `drawing-tools.js` branch is gone). Behaviour change (advisor ruling): an UNTYPED Line right-click ends the chain with NO segment (task 1028 made one); the constraint / modify tools no longer take a pick from a right press either.
- **Task id(s):** `1030`
- **Fix merge sha:** open (`agents/interrupts-fix-1030`, awaiting merge)
- **Guarding test file(s):** `tests/interrupts-fix-1030-node.test.js` (`I-17`, every draw tool and variant), `tests/interrupts-fix-1030-live.test.js` (`I-17`, desktop real right button), `tests/drawbox-fix-1028-node.test.js` (`B-05`, the untyped half now expects no segment)
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-314
- **History:** found in audit `1023` -> fixed in task `1030`. Probe before: `RCK-005 | rect-2pt | after1st | right-click | DIFF[... shapes:8->12 ...]`; after: `RCK-005 | rect-2pt | after1st | right-click | ... active=rect ... shapes=8`.

### BUG-331
- **Date / turn:** 2026-11-27 (audit ID `I-18`; fixed in task `1030`)
- **Reported by:** audit `1023` (`RCK-066`, `RCK-067`, `PNF-067`, `P9B-067`, `PNP-067`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `I-18`: Dimension, a pick or a placement pending, then a right-click on empty canvas: the pick / placement was dropped. Advisor default: Dimension keeps it across a right-click and a panel click, like the other tools.
- **What was wrong:** the right press on empty canvas reached the Dimension tool as a left press (BUG-330).
- **Cause:** `packages/ui/input-manager.js` `handlePointerDown`.
- **Fix:** the BUG-330 rule (`rightPressIgnored`); the footer click already kept the pick.
- **Task id(s):** `1030`
- **Fix merge sha:** open (`agents/interrupts-fix-1030`, awaiting merge)
- **Guarding test file(s):** `tests/interrupts-fix-1030-node.test.js` (`I-18`)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in audit `1023` -> fixed in task `1030`. Probe before: `RCK-046 | dim | after1st | right-click | DIFF[hasActive:true->false ...]`; after: `RCK-035 | dim | after1st | right-click | ... active=dim`.

### BUG-332
- **Date / turn:** 2026-11-27 (audit ID `I-19`; fixed in task `1030`)
- **Reported by:** audit `1023` (112 cells: middle pan, footer, Sketches browser, Parameters window)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `I-19`: with a value box open, a middle-drag pan or a click on the footer bar took the keyboard focus out of the box (`input -> body`): Enter then did nothing. Advisor default: a pan or a footer click gives the focus back to the box; a click INTO the Parameters window or the Sketches browser keeps the focus there, and the next canvas press gives it back.
- **What was wrong:** the document pointerdown handler gave the canvas the focus on every press outside a text field, and nothing gave it back to the box.
- **Cause:** `packages/ui/input-manager.js` document `pointerdown` listener.
- **Fix:** the same listener (`input-manager.js:1190`) remembers the value box being typed in (`.dim-input`, `.sk-dual-input input`); a press into `FOCUS_KEEPING_PANELS` (`:541`) keeps the focus there; a middle-button press on the canvas, a press on the footer bar (`FOCUS_RETURNING_BARS`), or the first canvas press after a panel visit gives the focus back to that box once the press is done (when it is still shown). A tool's own canvas press is left to the tool; any other press (a ribbon button, the Done check) is as before.
- **Task id(s):** `1030`
- **Fix merge sha:** open (`agents/interrupts-fix-1030`, awaiting merge)
- **Guarding test file(s):** `tests/interrupts-fix-1030-live.test.js` (`I-19`, desktop 1280x800)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in audit `1023` -> fixed in task `1030`. Probe before: `PAN-009 | circle | boxTyped | middle-pan | ... focus=body.sk-has-footer || COMPLETION(Enter): dShapes=0`; after: `PAN-009 | circle | boxTyped | middle-pan | ... focus=#dimInput || COMPLETION(Enter): dShapes=1`.

### BUG-333
- **Date / turn:** 2026-11-27 (audit ID `I-21`; fixed in task `1030`)
- **Reported by:** audit `1023` (phone 390x844, pinch 8 + pan 9 cells)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab, phone)
- **Report:** `I-21`: the first finger of a two-finger pinch / pan acted as a press: it started a Line, completed a Rect / Polygon / Bezier, trimmed, picked in Coincident / Dimension, before the second finger made it a pinch.
- **What was wrong:** the canvas handled a finger's press at once; the second finger only stopped LATER presses. The second finger's own release then reached the tool as a click.
- **Cause:** `packages/ui/input-manager.js` svg `pointerdown` / `pointerup` listeners.
- **Fix:** a finger's press is held back (`input-manager.js:1046`) until it is the press of ONE finger: it lifts, leaves the `LONG_PRESS_SLOP` circle, or `LONG_PRESS_MS` pass (the hold's own window, `#ui/long-press.js`; no new number). A second finger in that time drops the held press; the pinch fingers' releases go to the pan / zoom only. The finger is known to the pinch at once. A long press is unchanged (the held press runs first, then the hold decides; a finger on a transform-box handle is never a hold). A finger on a tool's drag arrow (Fillet / Offset / Pattern) grabs it at once, not held (`drag-arrow-handle.js dragArrowUnder`, the arrow's own reach rule; merge-gate fix: `offset-arrow-652`, `fillet-arc-arc-648` read the drag state at the press).
- **Task id(s):** `1030`
- **Fix merge sha:** open (`agents/interrupts-fix-1030`, awaiting merge)
- **Guarding test file(s):** `tests/interrupts-fix-1030-live.test.js` (`I-21`, phone 390x844, real touch); `tests/offset-arrow-652.test.js`, `tests/fillet-arc-arc-648.test.js` (a finger on the arrow drags at once)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in audit `1023` -> fixed in task `1030`. Probe before: `PH-003 | rect-2pt | after1st | pinch zoom (2 fingers) | ... active=no shapes=12`; after: `PH-003 | rect-2pt | after1st | pinch zoom (2 fingers) | ... active=rect shapes=8`.

### BUG-350
- **Date / turn:** 2026-11-27 (plan ID `X-01`, with `C-1`, `P-1`, `A-2`, `R-1`, `R-3`, `S-2`, `L-2`; fixed in task `1033`)
- **Reported by:** input plan `1031` (`docs/INPUT-UNIFY-PLAN-1031.md`, Appendix 1, probed in node)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `X-01`: Enter in a draw tool's value box drops the snap the cursor shows; a click on the same point applies it. Line end, Rect corners (all variants), Circle rim joint, Polygon corner, Arc start / end (both modes), Slot span end / arc point. Owner rule (B-02, task `1028`): Enter and click make the same result.
- **What was wrong:** the snap reached Enter only through `state.active.preview.snapTarget`, and every tool's `updatePreview` rebuilds that object on the same move, so it was always gone; the other Enter paths passed no snap at all.
- **Cause:** `packages/ui/input-manager.js` `updateSnapTarget` (the copy onto `state.active.preview`, was `:516-527`), read by `line-tool.js finalizeLineFromActive`, `rect-tool.js finalizeRectFromActive`, `arc-tool.js finalizeArcFromActive`; `null` / no snap in the Enter paths of `rect-tool.js` (3-point), `circle-tool.js`, `polygon-tool.js`, `arc-tool.js` (radius / sweep / chord / 3-point radius boxes), `slot-tool.js` (span / arc boxes).
- **Fix:** ONE remembered snap: the snap the cursor shows stays in `state.activeSnap` (set by `updateSnapTarget`, read by the click as `state.activeSnap || hitSnap`); the copy onto the preview is removed. Each Enter path reads it through ONE accessor, `base-tool.js shownSnap(state)`, and passes it to the commit its click uses, where the click's typed-value rule drops it (a typed length / angle, side, diameter, radius, sweep, chord, span).
- **Task id(s):** `1033`
- **Fix merge sha:** open (`agents/enter-snap-1033`, awaiting merge)
- **Guarding test file(s):** `tests/enter-snap-1033-node.test.js` (`X-01`: 13 tool steps, click vs Enter, the identical constraint list; 6 typed cases, both drop the snap); `tests/enter-snap-1033-live.test.js` (desktop 1280x800: Line, Rect, Circle, Polygon, Arc, Slot click vs real Enter; phone 390x844 guard: the finger drag-lift = the desktop click, the Slot Done = a width tap)
- **Status:** fixed
- **Family:** `snap-not-applied`
- **Related:** BUG-311 (B-02: one `placeRect` for click and Enter, which still got a null snap)
- **History:** found by plan `1031` -> fixed in task `1033`. Probe before: `Line end on line L2  enter hover snap: shape locked shapes +1  new constraints: [coincident]`, `Rect 2-pt corner on line L2  enter ... [coincident,coincident,coincident,coincident,horizontal,horizontal,vertical,vertical]`. After: `Line end on line L2  enter ... [coincident,pointOnLine]`, `Rect 2-pt corner on line L2  enter ... [coincident,coincident,coincident,coincident,horizontal,horizontal,pointOnLine,vertical,vertical]` (= the click lines).

### BUG-351
- **Date / turn:** 2026-11-27 (plan ID `A-1`; fixed in task `1033`)
- **Reported by:** input plan `1031` (`docs/INPUT-UNIFY-PLAN-1031.md`, Appendix 2, probed)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `A-1`: Arc (Center Point): after the radius is set by DRAGGING from the centre, the end click is swallowed and the sweep box becomes a radius box. The 3-Point Arc had the same on its drag (start -> end): the third click was swallowed.
- **What was wrong:** `_tempStart` (the press placed the first point, its release is still to come) was cleared only on the click release; after a drag release it stayed set, so the NEXT release was taken for the first one: ignored, and the first step's box opened again.
- **Cause:** `packages/ui/input-handlers/arc-tool.js` `handleArcPointerUp` (the `_tempStart` branch).
- **Fix:** the same function: the first release consumes `_tempStart`, a click's or a drag's (`firstRelease`). A click release, and (advisor ruling) a first drag whose release placed nothing (back onto the first point: too small), leave the tool waiting with the first step's box (`waitWithFirstBox`: the radius box, the 3-Point Arc's chord box), as after a click on the first point.
- **Task id(s):** `1033`
- **Fix merge sha:** open (`agents/enter-snap-1033`, awaiting merge)
- **Guarding test file(s):** `tests/enter-snap-1033-node.test.js` (`A-1`: Center Point and 3-Point, drag then one click places the arc; a drag back onto the first point waits with the radius / chord box); `tests/arc-logging.test.js` (it accepted the swallowed click, `clickIgnored`, as the outcome: it now asserts the second release places the arc)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found by plan `1031` -> fixed in task `1033`. Probe before: `after drag-release: phase start _tempStart true` / `after end click: shapes 0 phase start`. After: `after drag-release: phase start _tempStart false` / `after end click: shapes 1 phase null`. Task `1039`: the Arc runs in the tool session, there is no `_tempStart` (THE gesture rule of `#ui/input-translate-desktop.js`; a press-step dragged back onto its point is a click there, for every session tool); `tests/arc-logging.test.js` reads the session's step log now, `tests/arc-session-1039-node.test.js` guards both rules.

### BUG-352
- **Date / turn:** 2026-11-27 (plan ID `S-1`; fixed in task `1033`)
- **Reported by:** input plan `1031` (`docs/INPUT-UNIFY-PLAN-1031.md`, Appendix 3, probed)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `S-1`: Slot: a typed span keeps the span-end snap although the typed span moved the end off it; the solver then moves the slot (the first centre, clicked at x 10, went to x 20).
- **What was wrong:** the span end was recorded with the snap it was clicked on even when `resolveSpanEnd` had put it at the typed distance. Rect / Arc / Polygon / Line drop the snap then.
- **Cause:** `packages/ui/input-handlers/slot-tool.js` `advanceFromSpan` (the span-end pick, from the click `handleSlotPointerUp` and from Enter).
- **Fix:** `advanceFromSpan` keeps the snap only when no span was typed (`localState.lockedSpan === null`): the rule of the other tools, in the one step both paths call.
- **Task id(s):** `1033`
- **Fix merge sha:** open (`agents/enter-snap-1033`, awaiting merge)
- **Guarding test file(s):** `tests/enter-snap-1033-node.test.js` (`S-1`: typed span 20, span click on L2: no point-on-line, the first centre stays at x 10; `X-01` typed slot case: click and Enter both drop it)
- **Status:** fixed
- **Family:** `snap-not-applied`
- **History:** found by plan `1031` -> fixed in task `1033`. Probe before: `span typed 20: hover snap shape, new shapes 5, new pointOnLine 1, centres (40.00,6.96) (20.00,6.96), dims 9.96/20.00`. After: `span typed 20: hover snap shape, new shapes 5, new pointOnLine 0, centres (29.96,6.96) (9.96,6.96), dims 9.96/20.00`.

### BUG-340
- **Date / turn:** 2026-11-27 (task `1032`)
- **Reported by:** owner (phone screenshot)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab, Select tool; desktop and phone)
- **Report:** dragging a line by its middle, the grabbed spot snaps to what it passes over (the Y axis showed the on-line diamond), so the line jumps.
- **What was wrong:** a drag that starts on a curve's BODY (a line by its middle, a circle or arc by its rim, a bezier) took the snap found at the cursor: the grabbed spot was pulled onto the Y / X axis, a grid node, a line it crossed or a point it passed, and drawn with the snap glyph. The release added nothing (only a point drag's release adds a constraint), but the shape landed on the snap point, not at the cursor. Fusion, measured by the advisor with the real mouse 2026-11-27 (scratch doc, 101 px/cm): A: one free line dragged by its middle, its end dropped 0.1 cm from another line's end point (8,3): end at (8.0861, 3.0596), no constraint added; C: the grabbed spot itself dropped 0.1 cm from that point: no snap, no constraint; B: two lines box-selected (with their end points), dragged by one line's middle: both move, no snap, no constraint.
- **Cause:** `packages/ui/input-handlers/selection-tools.js dragToward`: the no-snap rule covered only the GROUP drag (`state.drag.group`, task 588); a body drag (`DRAG_TYPES.LINE`, `startShapeDrag`) kept the cursor's snap ("A BODY / LINE drag is unchanged: its snap is taken at the cursor").
- **Fix:** the group drag's one no-snap rule in `dragToward` also covers a drag of `DRAG_TYPES.LINE` (every body drag: line, circle rim, arc rim, bezier, rectangle / polygon edge): no snap is held or drawn during the drag and the grabbed spot stays at the cursor; the release was already snap-free for it. A drag that starts on a point (joint / cluster) snaps as before.
- **Task id(s):** `1032`
- **Fix merge sha:** open (`agents/bodydrag-1032`, awaiting merge)
- **Guarding test file(s):** `tests/body-drag-no-snap-1032-node.test.js` (Fusion cells A, B, C; a circle rim and an arc rim; a point drag still snaps and adds the coincident); `tests/body-drag-no-snap-1032-live.test.js` (Shaper, desktop 1280x800 mouse and phone 390x844 touch: no snap glyph at any pointer of the body drag)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** reported by the owner -> fixed in task `1032`. Node before: `A: end (80.9132, 30.0000) want (80.9132, 30.5939)` (the grabbed spot on line T), `C: grabbed spot (80.0000, 30.0000) cursor (80.8557, 30.5939)`, circle radius `120.4159` (snapped to the point) vs cursor `121.2212`; after: `A: end (80.9132, 30.5939) want (80.9132, 30.5939)`, `C: grabbed spot (80.8557, 30.5939) cursor (80.8557, 30.5939)`, circle radius `121.2212`. Behaviour change: a body drag no longer snaps to the grid, the axes, points or curves.

### BUG-370
- **Date / turn:** 2026-11-27 (audit `1035` appendix `N-1`; fixed in task `1036`)
- **Reported by:** audit `1035` (probe `probe-preview-vs-final.mjs`, section A)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab, Arc tool)
- **Report:** `N-1`: the Center Point Arc PREVIEW goes the wrong way when the sweep crosses 180 deg. Centre, start at 170 deg, cursor moved +20 deg to 190 deg: the preview path is `A ... 0 1,0` (the 340 deg arc the other way); the committed arc is `sweep true`, 20.29 deg. Also the 3-Point Arc preview (same mirror).
- **What was wrong:** the dashed preview drew the long way round whenever the atan2 angles wrapped at the +-180 deg line; the arc placed by the click was the short one.
- **Cause:** `packages/ui/preview-manager.js` `updatePreview` (`case 'arc'`) copied only centre / radius / angles / cursor into `state.active.preview` and dropped the `largeArc` / `sweep` the Arc tool passes (`arc-tool.js` `drawSweepPreview`, `drawThreePointPreview`), so the renderer's fallback (`svg-renderer.js` arc preview) guessed the flags from the raw angles (`endAngle > startAngle`).
- **Fix:** `preview-manager.js` passes the tool's `largeArc` and `sweep` with the angles (one place); the renderer already prefers them. The arc slots' previews were already right (`calculateArcPath` with the slot's own sweep, the commit's data): guarded, not changed.
- **Task id(s):** `1036`
- **Fix merge sha:** open (`agents/shape-bugs-1036`, awaiting merge)
- **Guarding test file(s):** `tests/shape-bugs-1036-node.test.js` (`N-1a` Center Point Arc both ways + a 270 deg sweep, `N-1b` 3-Point Arc, `N-1c` arc slots), `tests/arc-preview-1036-live.test.js` (desktop 1280x800 mouse, phone 390x844 touch)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in audit `1035` (`N-1`) -> fixed in task `1036`. Probe before: `A preview path d: M -29.246...,5.938... A 29.843...,29.843... 0 1,0 ...` vs `A committed arc: sweep true span(deg) 20.29 large false`; after: the live test prints `desktop: preview flags 0,1 ..., committed flags 0,1`.

### BUG-371
- **Date / turn:** 2026-11-27 (audit `1035` appendix `N-3`; fixed in task `1036`)
- **Reported by:** audit `1035` (probe `probe-preview-vs-final.mjs`, section C)
- **App(s) & host:** SketchStudio (Export SVG, "Invert Y axis (SVG)")
- **Report:** `N-3`: SVG export with "Invert Y axis (SVG)" does not flip closed line loops: a closed 4-line loop comes out at y 0..5 while a lone line at y 2 comes out at y -2. Every closed rectangle in such an export is mirrored against the rest.
- **What was wrong:** the closed line loops (written as one `<polygon>`) kept their Y while every other part was flipped.
- **Cause:** `apps/sketchstudio/ui/export-manager.js` `buildSVG` `emitPolygonFromCycle` applied `scale` itself and not the Y flip of `transform()`.
- **Fix:** ONE Y flip in `buildSVG`: every written point goes through `transform` (the polygon's corners now too); a mirrored arc turns the other way (`turn`, see BUG-376). With the box off the output is byte-identical (probe `probe-n3-svg-invert`, `OFF-IDENTICAL`). The DXF writer (always Y-up, task `1027`) is untouched.
- **Task id(s):** `1036`
- **Fix merge sha:** open (`agents/shape-bugs-1036`, awaiting merge)
- **Guarding test file(s):** `tests/shape-bugs-1036-node.test.js` (`N-3`: every part, with and without arcApprox, and the DXF unchanged by the box), `tests/export-roundtrip-1027-node.test.js`
- **Status:** fixed
- **Family:** `export-svg`
- **Related:** BUG-301, BUG-376
- **History:** found in audit `1035` (`N-3`) -> fixed in task `1036`. Probe before: `polygon  points="0.000,0.000 10.000,0.000 10.000,5.000 0.000,5.000"` with invertY; after: `polygon  points="0.000,0.000 10.000,0.000 10.000,-5.000 0.000,-5.000"`.

### BUG-372
- **Date / turn:** 2026-11-27 (audit `1035` appendix `N-4`; fixed in task `1036`)
- **Reported by:** audit `1035` (probe `probe-thumbnail.mjs`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (project manager thumbnails)
- **Report:** `N-4`: a design that is only text has no thumbnail; a mixed design's thumbnail has no letters; the thumbnail draws construction geometry, which the export leaves out. Advisor rule: the thumbnail draws what the export draws (no construction) plus the text's letters.
- **What was wrong:** text-only designs showed the blank placeholder; letters never appeared; construction circles / lines were drawn.
- **Cause:** `packages/ui/design-thumbnail.js` flattened the STORED document's shapes as they are: `serializeDocument` (`core/document.js`) never stores a text's letters (they are rebuilt from the font on a read), and no filter left construction out.
- **Fix:** `designThumbnailSvg` (now async) reads the shapes the export reads (`exportedShapes`, BUG-300's rule moved from `export-manager.js` to `#core/curve-kinds.js` so both read one declaration) on a working copy of the geometry, after THE letter rebuild a document read runs (`#ui/text-fonts.js syncTextOutlines`, from the page's one font library: each font downloaded once). `project-manager.js fillThumbs` fills each tile when its thumbnail settles and does not wait for it, so a design without text never waits on a font. Measured (live, 20 designs, 6 with text, 3 rounds): non-text tiles shown 93 / 85 / 83 ms before, 121 / 145 / 146 ms after; every tile (letters included) shown 121 / 145 / 146 ms after (never before).
- **Task id(s):** `1036`
- **Fix merge sha:** open (`agents/shape-bugs-1036`, awaiting merge)
- **Guarding test file(s):** `tests/shape-bugs-1036-node.test.js` (`N-4a` text-only, `N-4b` mixed + construction, `N-4c` no font wait), `tests/project-actions.test.js`
- **Status:** fixed
- **Family:** `storage-lifecycle`
- **Related:** BUG-300
- **History:** found in audit `1035` (`N-4`) -> fixed in task `1036`. Probe before: `D text-only design thumbnail: null`, `D construction-only circle thumbnail drawn: yes, 955 chars`.

### BUG-373
- **Date / turn:** 2026-11-27 (audit `1035` appendix `N-5`; fixed in task `1036`)
- **Reported by:** audit `1035` (read, not run); probed in task `1036` (`probe-n5-shaper-arc.mjs`)
- **App(s) & host:** Shaper (Fusion selection / STL import)
- **Report:** `N-5`: Shaper's Fusion / STL import gives its arcs no equal-radius rule; BUG-046's fix (task `789`) went only into the shared import landing.
- **What was wrong:** an arc imported from Fusion had no structural equal: a radius edit moved its start only (probe: `radius 30 -> 40 applied true   radii after (start,end) 40.000,30.000`).
- **Cause:** `apps/shaper/src/fusion-import.js importFusionSelection` landed the parsed joints and shapes with its own loops and never added `arcStructuralConstraints` (the SVG / DXF landing in `packages/ui/sketch-import.js` did).
- **Fix:** the landing is ONE function, `landImportedGeometry` (`packages/core/shapes.js`, beside `arcStructuralConstraints`: joints, shapes, each arc's structural equal; in `#core` so the Fusion panel build, which leaves `#ui/sketch-import.js` out, reaches it); the SVG / DXF import (`#ui/sketch-import.js importIntoSketch`) and Shaper's Fusion / STL import both call it. Shaper's explicit `stampSketch` calls went with its loops (the state's own `joints.set` / `shapes.push` stamp the active sketch). Not changed: Shaper's import still adds no import groups (`groupImported`), as before.
- **Task id(s):** `1036`
- **Fix merge sha:** open (`agents/shape-bugs-1036`, awaiting merge)
- **Guarding test file(s):** `tests/shape-bugs-1036-node.test.js` (`N-5`), `tests/import-arc-equal-789-node.test.js`, `tests/fusion-import-664-node.test.js`, `tests/fusion-panel-881-node.test.js` (the panel still does not reach `#ui/sketch-import.js`)
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-046
- **History:** found in audit `1035` (`N-5`, read only) -> probed and fixed in task `1036`. Probe before: `N5 structural equal constraints on the arc: 0`, radii after a 30 -> 40 edit `40.000,30.000`; after: the node test `N-5` holds both ends at 40.

### BUG-374
- **Date / turn:** 2026-11-27 (audit `1035` appendix `N-6`)
- **Reported by:** audit `1035` (read, not run; latent)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (profile fill)
- **Report:** `N-6`: the profile-fill cache ignores a bezier's control points, so a change of `c1` / `c2` alone keeps a stale fill.
- **What was wrong:** unknown (no user path found that changes `c1` / `c2` alone in a frame; the fill is off by default).
- **Cause:** `packages/ui/profile-fill.js geometrySignature` hashes joints, type, construction, radius and arc sweep, not a bezier's `c1` / `c2`.
- **Fix:** none yet (task `1036` was told to record it only).
- **Task id(s):** none
- **Fix merge sha:** none
- **Guarding test file(s):** none
- **Status:** open
- **Family:** `toolpath-geometry`
- **History:** found in audit `1035` (`N-6`), recorded open in task `1036`.

### BUG-375
- **Date / turn:** 2026-11-27 (audit `1035` appendix `N-7`; fixed in task `1036`)
- **Reported by:** audit `1035` (read, not run); probed in task `1036` (`probe-n7-fillet-split.mjs`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Trim, Break on a fillet arc)
- **Report:** `N-7`: trim and break copy `filletSharp` onto both pieces, so two arcs claim one virtual corner.
- **What was wrong:** probe: after a Break both pieces claim the corner V. While each piece is tangent to a leg V is held on, that is needed (the lock rule, `#core/lock-state.js`, reads V through the arc at each leg: both legs stay locked). A piece that touches NO leg (one leg deleted first, then Break / Trim) still claimed V: a copy + paste of it brought a stray virtual-sharp cross with it.
- **Cause:** `packages/core/break.js splitArcConstraints` (THE split that Break of an arc, Break of a circle and Trim of an arc's middle share) moved the tangents onto the piece that meets each leg, but the piece is a copy of the target (`{ ...target }`), so both kept `filletSharp`.
- **Fix:** at the end of `splitArcConstraints`, an arc that is tangent to no curve V is held on (`touchesFilletLeg`) drops `filletSharp`; one that still touches a leg keeps it (no change for a fillet with both legs).
- **Task id(s):** `1036`
- **Fix merge sha:** open (`agents/shape-bugs-1036`, awaiting merge)
- **Guarding test file(s):** `tests/shape-bugs-1036-node.test.js` (`N-7a` both legs: both keep V, legs still locked; `N-7b` Break with a leg gone; `N-7c` Trim with a leg gone)
- **Status:** fixed
- **Family:** `solver`
- **History:** found in audit `1035` (`N-7`, read only) -> probed and fixed in task `1036`. Probe before: `B after break: arcs claiming V ...: 2 [... live=false legs=s..._3_1 | Abrk_... live=false legs=-]`; after: `N-7b`: only the piece on the remaining leg claims V, a paste of the legless piece adds 0 virtual sharps.

### BUG-376
- **Date / turn:** 2026-11-27 (found in task `1036` while fixing BUG-371)
- **Reported by:** worker (task `1036`, probe `probe-n3-svg-invert.mjs`)
- **App(s) & host:** SketchStudio (Export SVG, "Invert Y axis (SVG)", arcs written as `A` paths)
- **Report:** with "Invert Y axis" an arc centred (50,10) from (60,10) to (50,20) was written `M 60 -10 A 10 10 0 0 1 50 0`: its centre flipped but the arc itself only moved (not mirrored, the same turning).
- **What was wrong:** an exported arc kept its shape and direction under the flip; with arcApprox (sampled points) it was right.
- **Cause:** `apps/sketchstudio/ui/export-manager.js buildSVG` wrote the arc's ends as the flipped centre plus the UNflipped `r sin(angle)`, and kept the sweep flag.
- **Fix:** the BUG-371 rule: the ends go through `transform` and the sweep flag turns with the mirror; after: `M 60 -10 A 10 10 0 0 0 50 -20`.
- **Task id(s):** `1036`
- **Fix merge sha:** open (`agents/shape-bugs-1036`, awaiting merge)
- **Guarding test file(s):** `tests/shape-bugs-1036-node.test.js` (`N-3`, both arc directions)
- **Status:** fixed
- **Family:** `export-svg`
- **Related:** BUG-371
- **History:** found and fixed in task `1036`.

### BUG-380
- **Date / turn:** 2026-11-27 (audit `1037` appendix `N-A`; fixed in task `1038`)
- **Reported by:** audit `1037` (probe `tests/audits/recipe-parity-1037-node.mjs`, `P-03`, `P-03b`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab: every branch-locked Perpendicular, the 3-Point Rectangle)
- **Report:** `N-A`: `P-03 rect-3pt as built: solver nullity 8 | Design panel DOF 8 | model (ours) 5`; `P-03b ... + Horizontal(base): model 2 solver 1`; a dimension on the side opposite a dimensioned side placed DRIVING (a redundant driver).
- **What was wrong:** a perpendicular that holds exactly counted as no constraint: the DOF was too high (8 for a fresh 3-point rectangle, true 5) or, mid-sequence, too low (1 shown, 2 free); the rank test let a redundant dimension in as driving; the solve stopped short of 90 degrees (node test before: `at 89.9871 deg`).
- **Cause:** `packages/core/solver/definitions.js` `perpendicular`: with a branch (+-1, on every perpendicular `ConstraintManager.createConstraint` makes) the row was `u x v - branch |u||v|`, never above 0 and 0 at the solution: a double root, so its Jacobian row vanished there.
- **Fix:** ONE right-angle rule, `rightAngleRow` (`definitions.js`): without a branch `u . v`; with a branch it IS the angle constraint's row (`angleGrad`, extracted from `angle` and shared) at 90 degrees with that turn: `-turn (u . v)` where the pair turns the locked way (regular at the solution), folded on the other half-plane, so the mirrored right angle is still no solution (`tests/verifier-perpendicular-branch.test.js` unchanged and green). The shared-end tangent (BUG-381) uses the same rule. That row's least-change solve would shorten a line that must turn far (fusion-oracle `perpendicular|LR|0,0` 61.85 -> 15.00; main 45.26), so the ONE creation placement (`#core/creation-placement.js PLACE.perpendicular`, task 525) now turns the mover rigidly to 90 degrees with a branch too (its SOLVE_ALONE stand-in for the stationary row is gone): LR|0,0 keeps 61.846584 (Fusion), SL|0,0 rotates (86.023253 kept). Creation only: a load / undo restore never places. Advisor rulings (c) + placement, task 1038.
- **Task id(s):** `1038`
- **Fix merge sha:** open (`agents/dof-fix-1038`, awaiting merge)
- **Guarding test file(s):** `tests/dof-fix-1038-node.test.js` (`N-A`: engine DOF 3 on both branches, the branch kept from 60 deg, the 3-point rectangle 5, the opposite-side dimension a reference, 3/2/1/0 step by step), `tests/jacobian-fd-guard.test.js` (both branches, every shared-corner pattern), `tests/verifier-perpendicular-branch.test.js`, `tests/fusion-oracle.test.js` (37 graded perpendicular cells (39 -> 2) and 2 drawing rows moved off the KNOWN lists: they now agree with Fusion)
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-381
- **History:** found in audit `1037` (`N-A`) -> fixed in task `1038`. Probe after: `P-03 rect-3pt as built: solver nullity 5 | Design panel DOF 5 | model (ours) 5 | ... opposite side L2 (equal by the rectangle) reference`; `P-03b ... coincident(corner, origin): model 3 solver 3 | + Horizontal(base): model 2 solver 2 | + base 40: model 1 solver 1 | + side 20: model 0 solver 0`.

### BUG-381
- **Date / turn:** 2026-11-27 (audit `1037` appendix `N-B`; fixed in task `1038`)
- **Reported by:** audit `1037` (probe `P-07`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (an arc-arc Tangent at a shared end: the arc slots' corners, a fillet between arcs)
- **Report:** `N-B`: `P-07 ShapeArcSlotThreePoint: ours model rank 10 DOF 6; ... | solver nullity 9 | Design panel DOF 9`.
- **What was wrong:** an arc-arc tangent at the arcs' shared end counted as no constraint (an arc slot showed DOF 9, true 5) and solved loosely (node test from a corner: `sin -4.8e-3` before, `-9.2e-10` after).
- **Cause:** `definitions.js` `tangent`, circle-circle form: `|C1C2| - (r1 + r2)` (or `|r1 - r2|`) with both radii read through the shared joint P is an extremum where the curves touch at P (the triangle inequality): a double root, a zero row. The line-arc case already switched to a regular row at a shared end (`sharedEnd`); arc-arc had none.
- **Fix:** ONE shared-end rule for both: `engine.js _sharedEndTangent` finds the shared joint (a line's end or an arc's rim on the arc's rim) and `definitions.js sharedEndTangent` is the row: the arc's radius `C -> P` at a right angle to the other curve's direction at P (a line's `B - A`; an arc's `P - C2` turned 90 degrees, its side as the branch: external -1, internal +1), through `rightAngleRow` (BUG-380). The line-arc form gives the same values as before (no branch); `engine.js operandsOf` lists the shared end's joints.
- **Task id(s):** `1038`
- **Fix merge sha:** open (`agents/dof-fix-1038`, awaiting merge)
- **Guarding test file(s):** `tests/dof-fix-1038-node.test.js` (`N-B`: DOF 7 external / internal, line-arc 6, each side kept from a corner; the arc slots), `tests/jacobian-fd-guard.test.js` (a shared rim, an internal shared rim, a shared END rim)
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-380, BUG-383
- **History:** found in audit `1037` (`N-B`) -> fixed in task `1038`. Probe after: `DOF ShapeArcSlotThreePoint: fusion 6 | ours 5 (model 5, rotated 5)` (the remaining 6 vs 5 is the width dimension, audit D-6, an owner decision).

### BUG-382
- **Date / turn:** 2026-11-27 (audit `1037` appendix `N-C`; fixed in task `1038`)
- **Reported by:** audit `1037` (probes `P-07`, `P-08`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (the glyph of a Tangent between two circles / arcs)
- **Report:** `N-C`: `P-07 ShapeArcSlotThreePoint: tangent constraints 3, tangent glyphs drawn 0`; `P-08 two circles + Tangent ...: created true fields shapes,branch; glyphs drawn {}`.
- **What was wrong:** a circle-circle / arc-arc tangent (the Tangent tool's, the arc slots') drew no glyph, so it could not be seen or picked through one; a line-circle tangent stored as `shapes` only drew none either.
- **Cause:** `packages/ui/svg-renderer.js`: both the glyph dispatch (`c.type === TANGENT`) and the TANGENT glyph case read only `c.line` / `c.circle` and returned without them.
- **Fix:** ONE spot rule, `tangentGlyphSpot` (`svg-renderer.js`): the operands from `{ line, circle }` or `shapes`; line-circle as before (the foot of the centre on the line, pushed away from the centre); two circles / arcs: the shared rim joint, else the touch point on the line of centres, pushed away from the smaller one's centre (internal: the larger's). The dispatch draws every tangent; the case returns when an operand is missing.
- **Task id(s):** `1038`
- **Fix merge sha:** open (`agents/dof-fix-1038`, awaiting merge)
- **Guarding test file(s):** `tests/dof-fix-1038-node.test.js` (`N-C`: the circle-circle glyph at its touch point, line-circle as shapes, 4 per arc slot each picked by `glyphAt`, 6 on two saved slots), `tests/tangent-glyph-1038-live.test.js` (desktop 1280x800 mouse, phone 390x844 touch: the arc slot's 4 glyphs and the Tangent tool's circle-circle glyph)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in audit `1037` (`N-C`) -> fixed in task `1038`. Live before: `desktop: arc slot drawn, tangent glyphs 0`; after: `desktop: arc slot drawn, tangent glyphs 4`, `+ two circles and the Tangent tool, tangent glyphs 5` (the phone the same). Seen in task `1038`, not changed: a click on a tangent glyph at a SHARED corner (every slot, the straight ones too) selects the corner point, which is picked before the glyph.

### BUG-383
- **Date / turn:** 2026-11-27 (audit `1037` divergence `D-7`; fixed in task `1038`)
- **Reported by:** audit `1037` (probe `P-07`; Fusion measured by the advisor: `Tangent x4` on both arc slots)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Slot tool: Three Point Arc Slot, Center Point Arc Slot)
- **Report:** `D-7`: `P-07 ...: ours model rank 10 DOF 6; + the 4th tangent (inner arc - end cap 2, Fusion has it): rank 11 DOF 5`.
- **What was wrong:** the arc slot had 3 tangents (Fusion 4): the inner arc and end cap 2 met only as two circles made tangent by the other rows (a tangential intersection), so the DOF counted one more than can move.
- **Cause:** `packages/core/slot.js` `buildArcSlotCore` added outer-cap1, inner-cap1 and outer-cap2 only.
- **Fix:** the 4th tangent (inner arc - cap 2, `external`) beside the other three; with BUG-381 it is a real row: DOF 5, each of the 4 counts (DOF 6 without any one), no conflict, no notice. Saved slots keep their 3 (a load restores exactly, task 1019): they solve as before and now show DOF 6 each (was 9).
- **Task id(s):** `1038`
- **Fix merge sha:** open (`agents/dof-fix-1038`, awaiting merge)
- **Guarding test file(s):** `tests/dof-fix-1038-node.test.js` (`D-7`: both arc slots 4 tangents, DOF 5, none redundant, a width edit; the saved 3-tangent slots, `tests/fixtures/arc-slots-3-tangents-1038.document.json`, load exactly and solve)
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-381
- **History:** found in audit `1037` (`D-7`) -> fixed in task `1038`. Probe after: `P-07 ShapeArcSlotThreePoint: ours model rank 11 DOF 5; ... | solver nullity 5 | Design panel DOF 5`, `tangent constraints 4, tangent glyphs drawn 4`.

### BUG-360
- **Date / turn:** 2026-11-27 (plan ID `C-1`, part of `X-01`; fixed in task `1034`)
- **Reported by:** task `1031` plan (docs/INPUT-UNIFY-PLAN-1031.md, probe `.evidence/1031/probe-enter-snap.out`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `C-1`: Circle, nothing typed, the cursor on an existing point at the rim: a click puts the point ON the circle, Enter does not (one constraint less). Probe: `Circle rim on point p  click ... [pointOnLine,pointOnLine]` / `enter ... [pointOnLine]`.
- **What was wrong:** two commit paths for the rim step. The click passed its locked snap to `commitCircle`; Enter (`finalizeCircleFromActive`) passed none (the snap it could have read, `state.active.preview.snapTarget`, is overwritten by every `updatePreview`).
- **Cause:** `packages/ui/input-handlers/circle-tool.js` `finalizeCircleFromActive` (its `commitCircle(state, r)` call, no snap).
- **Fix:** Circle runs in the tool session (`packages/ui/tool-session.js`, task 1034): ONE step rule for every device and for Enter. Enter steps at the session's last hover (`at` and the snap the cursor showed), so its rim keeps the snap as the click's does; ONE build (`buildCircle`). Both old paths are deleted.
- **Task id(s):** `1034`
- **Fix merge sha:** open (`agents/circle-trial-1034`, awaiting merge)
- **Guarding test file(s):** `tests/circle-session-1034-node.test.js` (B1 click-click = B2 click + hover + Enter = B3 tap-tap = B4/B5 drag: the same document, point-on-circle), `tests/circle-session-1034-live.test.js` (desktop `rim-hover-enter` = `rim-click-click`)
- **Status:** fixed (Circle). The other tools' `X-01` rows (Line, Rect, Polygon, Arc, Slot) stay open until each migrates.
- **Family:** `snap-not-applied`
- **History:** found in task `1031` (plan) -> fixed in task `1034`. After: `B2 mouse: click centre, hover b, Enter: builds=1 vias=click,enter circles=1`, its document identical to B1's: `constraints:[{"joint":"#2","shape":"#3","type":"pointOnLine"}]`.

### BUG-361
- **Date / turn:** 2026-11-27 (audit ID `N-2`; fixed in task `1034`)
- **Reported by:** audit `1035` (shape model, probed)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `N-2`: the Circle preview ignores a typed diameter: it draws the cursor's radius (10) while the preview object and the committed circle both say radius 30.
- **What was wrong:** the renderer drew the circle preview from the cursor distance and never read the preview's `radius`.
- **Cause:** `packages/ui/svg-renderer.js` circle preview branch (`const r = Math.hypot(p.x - a.x, p.y - a.y)`).
- **Fix:** the circle preview draws `active.preview.radius` when there is one; the Circle step's `preview` (`circle-tool.js`) gives the radius its build makes (the typed diameter's half, else the cursor's). Untyped, both are the cursor distance, so an untyped preview is unchanged.
- **Task id(s):** `1034`
- **Fix merge sha:** open (`agents/circle-trial-1034`, awaiting merge)
- **Guarding test file(s):** `tests/circle-session-1034-node.test.js` (A1-A4: the dashed preview circle's r mid-draw = the built radius), `tests/circle-session-1034-live.test.js` (N-2 checks, desktop + phone; crops `.evidence/1034/live-typed-*-preview-*.png`)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in audit `1035` -> fixed in task `1034`. Before (node, the test run on the old renderer): `A1 mouse: click centre, type 60, Enter: ... previewR=20 builtR=30`. After: `A1 ... previewR=30 builtR=30`.

### BUG-390
- **Date / turn:** 2026-11-27 (plan ID `A-3`; fixed in task `1039`)
- **Reported by:** input plan `1031` (`docs/INPUT-UNIFY-PLAN-1031.md` 1.3, "open (read, not run)"); probed in task `1039`
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** `A-3`: Center Point Arc, an end with no sweep (the end click on the start's own ray, the pointer moved and back): Enter refused it and kept the sweep box, but a CLICK placed an arc whose end is its start (a zero-length arc nobody can see).
- **What was wrong:** two paths for the end step: Enter checked `|totalSweep| > 1e-9`, the click checked nothing.
- **Cause:** `packages/ui/input-handlers/arc-tool.js` `handleCenterArc` (phase `start`: no size check) vs the `liveDimensionApplied` sweep branch.
- **Fix:** the Arc runs in the tool session (task `1039`): ONE end step for click, release, tap and Enter, with ONE `tooSmall` (the arc's length, radius x the swept angle): an end with no sweep is ignored and the tool keeps waiting with the sweep box (advisor ruling Q1).
- **Task id(s):** `1039`
- **Fix merge sha:** open (`agents/arc-session-1039`, awaiting merge)
- **Guarding test file(s):** `tests/arc-session-1039-node.test.js` (`A-3: an end with no sweep is too small for a click and for Enter alike`)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found by plan `1031` -> fixed in task `1039`. Probe `.evidence/1039/probe-arc-scenarios.mjs` `C15`, before: `afterZeroClick: box=closed shapes=2 active=false` and the arc's end joint `{"id":"#6","x":10,"y":10}` = its start `{"id":"#5","x":10,"y":10}`. After: `afterZeroClick: box=open[0] shapes=1 active=true`, no arc.

### BUG-391
- **Date / turn:** 2026-11-27 (found in task `1039`)
- **Reported by:** task `1039` (the before / after scenario probe; advisor: a real phone bug)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab), on a phone (touch)
- **Report:** Center Point Arc on a phone: tap the centre, tap the start, tap the end. The arc came out the LONG way round (here 280 deg) where three mouse clicks on the same points make the short 80 deg arc.
- **What was wrong:** the winding direction came only from the pointer MOVES round the centre (`totalSweep`, accumulated in `handleArcPointerMove`). A finger does not hover between taps, so the winding stayed 0 and the arc was given `sweep: false` (the negative direction) whatever side the end was on.
- **Cause:** `packages/ui/input-handlers/arc-tool.js` `handleArcPointerMove` (the only place the winding was counted) and `handleCenterArc` (`sweep: totalSweep > 0`).
- **Fix:** the end step declares its winding as a `path` (`WINDING` in `arc-tool.js`): the session adds every hover AND the step's own point to it (`#ui/tool-session.js`, one rule), so a tap with no hover before it winds the short way, as a hovered click does.
- **Task id(s):** `1039`
- **Fix merge sha:** open (`agents/arc-session-1039`, awaiting merge)
- **Guarding test file(s):** `tests/arc-session-1039-node.test.js` (`CB3 touch: tap centre, start, p` = `CB1 mouse: click centre, start, wind, click p`: the same document, `sweep:true`), `tests/arc-session-1039-phone-live.test.js` (split from `arc-session-1039-live.test.js` by task `1043`; phone `centre-tap-x3` / `centre-finger-drag-tap`: the short way round)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in task `1039` -> fixed in task `1039`. Probe `C04 tap-tap-tap`, before: `"sweep":false,"type":"arc"` (end `{"x":-14.8889,"y":39.5614}`, the clicks' `C01` `"sweep":true`); after: `"sweep":true,"type":"arc"`.

### BUG-392
- **Date / turn:** 2026-11-27 (found in task `1039`)
- **Reported by:** task `1039` (scenario probe: `afterCentre: ... preview={none}`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** Center Point Arc: after the centre click, while the start is picked, no radius line is drawn (the 3-Point Arc draws its chord line at the same moment). A typed radius had nothing on the canvas to show it.
- **What was wrong:** the tool made a `line` preview from the centre, but the renderer anchors a line preview on `active.start` / `active.startPt`, and the old Arc state had neither while the centre was its only point.
- **Cause:** `packages/ui/input-handlers/arc-tool.js` (`state.active` with `center` only, phase `center`) vs `packages/ui/svg-renderer.js` (the preview anchor `a`).
- **Fix:** in the tool session the first pick is `state.active.startPt`; the start step declares its preview, the line from the centre to the start the step will place (a typed radius holds its length). Advisor ruling Q4: draw it. (Fusion's Center Point Arc radius line: unverified, not measured.)
- **Task id(s):** `1039`
- **Fix merge sha:** open (`agents/arc-session-1039`, awaiting merge)
- **Guarding test file(s):** `tests/creation-boxes.test.js` (`arc: the typed radius holds the start point while the cursor moves`, read from that preview)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in task `1039` -> fixed in task `1039`. Probe `C01`, before: `afterCentre: box=open[30]F shapes=1 active=true preview={none}`; after: `preview={line -20,10,10,10}`. Screenshots `.evidence/1039/middraw-centre-{before,after}-{desktop,phone}.png`.

### BUG-400
- **Date / turn:** 2026-11-27 (found in task `1040`)
- **Reported by:** task `1040` (`findLoops` on two Rect-tool rectangles side by side: node kit + a pure state)
- **App(s) & host:** every host reading `#core/loop-finder.js`: Shaper (Prepare's regions, the cut file), SketchStudio (the SVG export, BUG-401), the shared Design tab (groups, Close path)
- **Report:** two rectangles drawn side by side (the second one's corners snapped onto the first's right side: the shared side is TWO lines lying on each other, their ends made coincident) are ONE loop: `[r1a,r1d,r1c,r2d,r1b,r2c,r2b,r2a,r2d,r1b]`, a twisted outline walking both shared lines twice (once each way). Shaper's Prepare offered that one region and its cut file cut it.
- **What was wrong:** the planar face walk ordered the two coincident lines the SAME way at both of their ends, so the faces round them were threaded into one.
- **Cause:** `packages/core/loop-finder.js` `byLeaving` (the order of the half-edges leaving a node): two half-edges leaving in the same direction with the same curvature tied and kept their listed order, which is the same at both ends; a planar drawing needs the mirrored order at the far end.
- **Fix:** ONE tie rule in `byLeaving`: half-edges that tie AND end at the same node (curves lying on each other end to end) are ordered by `overlap` (the edge's place, its sign turned round for a half-edge walking its curve backwards), so the order at the far end is the mirror; the two lines bound a face of no area (dropped) and each rectangle is its own loop. Ties that end at different nodes (a short line along a longer one) keep their listed order (`tieRank`), so every other drawing keeps its loops: the finder's loops and open chains over all 163 geometries in `tests/fixtures` are identical before / after (`.evidence/1040/sweep-{before,after}.json`), and the Shaper digests of `tests/bezier-loops-761-node.test.js` (loops, chains, loop / chain paths, polygons, Outside / Spiral / tabs cut files) are bit-identical for its 160 drawings without a bezier.
- **Task id(s):** `1040`
- **Fix merge sha:** open (`agents/svg-loops-1040`, awaiting merge)
- **Guarding test file(s):** `tests/svg-loops-1040-node.test.js` (`S-3`: Shaper's Prepare, 2 rectangle loops of 4 lines; `S-1` two rects: 2 closed outlines)
- **Status:** fixed
- **Family:** `toolpath-geometry`
- **Related:** BUG-401
- **History:** found in task `1040` -> fixed in task `1040` (advisor ruling A: fix the tie in the finder, Shaper impact stated). Probe before: `coincident shared side: [["r1a","r1d","r1c","r2d","r1b","r2c","r2b","r2a","r2d","r1b"]]`; after: `[["r1a","r1d","r1c","r2d"],["r1b","r2c","r2b","r2a"]]` (each rectangle holds one of the two shared lines).

### BUG-401
- **Date / turn:** 2026-11-27 (measured by the advisor; fixed in task `1040`)
- **Reported by:** advisor (real SketchStudio tools through the node kit, `buildSVG` element counts)
- **App(s) & host:** SketchStudio (Export, "Download SVG")
- **Report:** closed outlines come out as LOOSE pieces: a rectangle with a line touching a corner `{"polygon":0,"line":5}`, two rectangles sharing a side `{"polygon":0,"line":8}`, a centre-to-centre slot `{"line":2,"path":2}`, a rectangle with one corner filleted `{"line":4,"path":1}`. Only a lone all-line outline was one `<polygon>`.
- **What was wrong:** an outline was written closed only when it was made of lines alone and touched nothing; any arc / bezier in it, or any curve touching it, wrote every curve as its own element.
- **Cause:** `apps/sketchstudio/ui/export-manager.js` `buildSVG` walked its own graph: line ends joined by coordinates rounded to 6 decimals, a `<polygon>` only for a component whose every node had degree 2 and every edge was a line.
- **Fix:** `buildSVG` reads WHAT it writes from the app's one closed-shape finder (`#core/loop-finder.js` `findLoops` / `findOpenChains`, the calls Shaper's Prepare and cut file make) on the exported shapes (`exportedShapes`): every closed outline (lines, arcs, beziers, mixed) is ONE closed `<path ... Z>`, a circle stays a `<circle>`, every open chain is ONE `<path>` (its walk: `#core/loop-geometry.js chainWalk`, moved unchanged out of `chainToPathD`, which writes Shaper's chains from it byte-identically). Every curve is written once: a loop is written closed only when none of its curves is written yet (the finder's order), so of two loops sharing a curve (a rectangle with a divider) the second leaves its other curves to an open path (advisor ruling B). The one Y flip (`transform` / `turn`, BUG-371 / BUG-376) writes every point and arc; arcApprox (arcs / beziers sampled as `L`s), precision and stroke options as before. The coordinate join and the graph walk are deleted.
- **Task id(s):** `1040`
- **Fix merge sha:** open (`agents/svg-loops-1040`, awaiting merge)
- **Guarding test file(s):** `tests/svg-loops-1040-node.test.js` (`S-1` the 6 measured drawings + a bezier loop + an open line + arc chain + a divided rectangle with a circle: closed outlines, every curve once, Invert Y off / on, arcApprox; `S-2` the round trip through the app's SVG import), `tests/export.test.js`, `tests/shape-bugs-1036-node.test.js` (`N-3`), `tests/export-roundtrip-1027-node.test.js`
- **Status:** fixed
- **Family:** `export-svg`
- **Related:** BUG-300, BUG-371, BUG-376, BUG-400, BUG-402
- **History:** measured by the advisor 2026-11-27 -> fixed in task `1040`. Counts after (`tests/svg-loops-1040-node.test.js`): rect + line `closed 1, open 1`, two rects `closed 2`, slot `closed 1`, filleted rect `closed 1`.

### BUG-402
- **Date / turn:** 2026-11-27 (found in task `1040`; fixed in task `1043`)
- **Reported by:** task `1040` (the DXF check the task asked for)
- **App(s) & host:** SketchStudio (Export, "Download DXF")
- **Report:** the DXF export never joins curves: every line / arc / bezier / circle is its own entity (`LINE` / `ARC` / `SPLINE` / `CIRCLE`), no closed outline is ever one `LWPOLYLINE` (with bulges for arcs). One closed rectangle: `{"LINE":4}`.
- **What was wrong:** a closed outline is 4 (or more) loose entities in the DXF, the same problem BUG-401 fixed in the SVG.
- **Cause:** `apps/sketchstudio/ui/export-manager.js` `buildDXF` writes one entity per exported shape; it reads no loop.
- **Fix:** task `1043`. The decomposition BUG-401's fix wrote inline in `buildSVG` (`findLoops` / `findOpenChains` / `chainWalk` on `exportedShapes`, each curve in one place) is now ONE helper, `exportOutlines(state)` in `export-manager.js`, read by BOTH `buildSVG` (its output byte-identical: 453 fixture exports compared before / after) and `buildDXF`.
  - Closed outlines: each is ONE closed R12 polyline: `POLYLINE` (`66` = 1, its point the R12 dummy 0, `70` = 1), then a `VERTEX` per point, then `SEQEND`. An arc is a bulge `42` = tan(sweep / 4) on the VERTEX that starts it; its sign is the way the walk turns in the DXF's Y-up plane, from the one `arcSweepInfo`.
  - Beziers: a bezier is its sampled points inside the polyline. This is the kind's own sampling (`#core/curve-kinds.js` `CURVE_KINDS.bezier.points`, chord deviation <= `CURVE_TOLERANCE_MM` = 0.005 mm), so an outline with a bezier is ONE closed POLYLINE too and no SPLINE is ever written (BUG-421).
  - Open strokes of 2+ curves: each is ONE open `POLYLINE` (`70` = 0).
  - Single entities: a circle is a `CIRCLE`; a lone line or arc is its `LINE` / `ARC` (advisor ruling b).
  - Bulge decimals: `precision` + log10(chord / (4 bulge^2)), so a nearly flat arc reads back as exact as a coordinate. At the coordinates' 6 decimals, the 17188 mm arc of `angle-dimension/owner-trapezoid-angle.json` came back 0.1 mm off.
  - Shared end points: a step's ends are its NODES' points (coincident joints merged, `buildNodeMap`), so two curves meeting at a node are written at the very same coordinates.
  - Y-up as before (BUG-301: the writer negates Y; "Invert Y axis" is SVG only). Construction stays out (`exportedShapes`).
  - arcApprox: arcs are sampled (arcSeg segments) into the polylines, with no bulge. A circle is one closed `POLYLINE` of its points (was arcSeg `LINE`s).
  - NOT `LWPOLYLINE`: the advisor measured Fusion's DXF import (importManager, 2026-11-27) refusing every LWPOLYLINE sample of the first version (`InternalValidationError : bRet`), also with a HEADER (`$ACADVER` AC1015, `$INSUNITS`) and subclass markers. A headerless R12 `POLYLINE` / `VERTEX` / `SEQEND` (66 = 1, 70 = 1, bulge 42 on the VERTEX) imported: a closed slot came in as 2 lines + 2 arcs, 1 profile. The Export view's default is R12 too.
- **Declared limit:** our own DXF import (`#core/dxf-import`) reads a bezier back as the lines of its samples, not as a bezier. Advisor ruling (a) (bezier = SPLINE + open polylines) was REVERSED after Fusion refused every SPLINE file (BUG-421).
- **Task id(s):** `1040` (found), `1043` (fixed)
- **Fix merge sha:** open (`agents/dxf-loops-1043`, awaiting merge)
- **Guarding test file(s):**
  - `tests/dxf-loops-1043-node.test.js`:
    - `D-1`: the svg-loops-1040 drawings, drawn with the real tools. Checks entity kinds / counts, closed flags, bulges and their sign, and every curve once. A bezier must be one chain of segments from its start to its end, every vertex on the curve, the curve within `CURVE_TOLERANCE_MM` of the chain. Also no SPLINE, no LWPOLYLINE, every POLYLINE in R12 form (66, dummy point, VERTEXes, SEQEND), and Y-up.
    - `D-2`: arcApprox.
    - `D-3`: the round trip through `#core/dxf-import`: exactly the file's segments come back (arcs: centre / radius / direction), a bezier as lines, the same loops.
    - `D-4`: the 151 fixture drawings of bezier-loops-761, the same checks.
  - `tests/export-roundtrip-1027-node.test.js`: the 3-line chain is one `POLYLINE`.
  - `tests/bezier-loops-761-node.test.js`: its `studioDxf` facet changed on purpose; the bezier outline is one POLYLINE, no SPLINE, read back as lines.
  - `tests/text-845-node.test.js`: the letters are POLYLINEs, no SPLINE.
  - `tests/bezier-loops-761-sketchstudio-live.test.js`: the Export button's DXF is 1 closed POLYLINE (82 VERTEXes), no LINE / LWPOLYLINE / SPLINE.
- **Status:** fixed
- **Family:** `export-svg`
- **Related:** BUG-301, BUG-401, BUG-420, BUG-421
- **History:** found in task `1040` (`.evidence/1040/sample-output.txt`: `DXF of one closed rectangle (4 lines): {"LINE":4}`) -> fixed in task `1043` (fail-first: `dxf-loops-1043-node: 1 passed, 9 failed` on the old writer; after: `11 passed, 0 failed`).
  - The first version (LWPOLYLINE) was refused by Fusion (advisor, measured) and rewritten as R12 POLYLINE in the same task.
  - The advisor measured the R12 samples in Fusion: rect-filleted OK (4 lines + 1 arc, convex, 1 profile), slot OK (2 lines + 2 arcs, 1 profile), two-rects-and-circle OK (7 lines + circle, 3 profiles); bezier-loop (with a SPLINE) failed, see BUG-421. The bezier-loop sample was then rewritten as one POLYLINE; its Fusion import is still to be measured.

---

### BUG-420
- **Date / turn:** 2026-11-27 (found in task `1043`)
- **Reported by:** task `1043`
- **App(s) & host:** SketchStudio (Export, "Download DXF")
- **Report:** the Export view's "DXF version" select (`#export-dxf-version`: "R12 (default)" / "R2000") is read into the options (`dxfVersion`, `ui-manager.js`; `main.js` passes `'r12'`), but `buildDXF` never reads it, and the file has no HEADER section (no `$ACADVER`, no `$INSUNITS`).
  - Task `1043` writes R12 entities only: its polylines are R12 `POLYLINE` / `VERTEX` / `SEQEND` (Fusion refused `LWPOLYLINE`), and there is no `SPLINE` (BUG-421). So the file matches the default "R12"; choosing "R2000" still changes nothing.
  - Units: a headerless DXF imports into Fusion in the DOCUMENT's units (the advisor, measured 2026-11-27). An mm file opened in an inch document comes in 25.4x too big; the files exported before task `1043` did the same.
- **What was wrong:** a choice offered to the user does nothing; the file declares no version or units (our own import assumes mm and says so; Fusion takes the open document's units).
- **Cause:** `apps/sketchstudio/ui/export-manager.js` `buildDXF` ignores `opts.dxfVersion` and writes the ENTITIES section only.
- **Fix:** open (not in task `1043`'s scope: reported)
- **Task id(s):** `1043` (found)
- **Fix merge sha:** none
- **Guarding test file(s):** none yet
- **Status:** open
- **Family:** `export-svg`
- **Related:** BUG-402, BUG-421
- **History:** found in task `1043` (`grep -n dxfVersion`: read in `ui-manager.js:107`, passed in `main.js:74`, used nowhere in `export-manager.js`).

---

### BUG-421
- **Date / turn:** 2026-11-27 (found in task `1043`, measured by the advisor; pre-existing since task `761`)
- **Reported by:** advisor (Fusion `importManager` DXF 2D import)
- **App(s) & host:** SketchStudio (Export, "Download DXF")
- **Report:** any SketchStudio DXF holding a bezier was refused by Fusion (`InternalValidationError`). Both cases fail: the task-1043 `bezier-loop.dxf` (an R12 POLYLINE + a SPLINE), and a headerless SPLINE-only file cut from it, which is exactly what origin/main's export wrote for a bezier.
- **What was wrong:** a drawing with a curve (a bezier, a text's letters) could not be brought into Fusion from our DXF at all.
- **Cause:** `buildDXF` wrote a bezier as a cubic `SPLINE` entity (TASK 761: degree 3, knots 0 0 0 0 1 1 1 1). SPLINE is an R13+ entity, and the file is a headerless R12 one, which cannot carry it.
- **Fix:** task `1043`: no SPLINE is written. A bezier is its sampled points inside the R12 polyline of its outline or chain (`CURVE_KINDS.bezier.points`, chord deviation <= `CURVE_TOLERANCE_MM` = 0.005 mm, the tolerance the hold part / pocket clearing / plotter polylines use), so an outline with a bezier is one closed POLYLINE. A lone bezier is one open POLYLINE.
- **Declared limit:** our DXF import reads such a curve back as lines. The SVG export keeps the exact cubic.
- **Task id(s):** `761` (introduced the SPLINE), `1043` (found, fixed)
- **Fix merge sha:** open (`agents/dxf-loops-1043`, awaiting merge)
- **Guarding test file(s):**
  - `tests/dxf-loops-1043-node.test.js`: no SPLINE in any file (D-1, D-4). A bezier is one chain of segments, every vertex on the curve, the curve within `CURVE_TOLERANCE_MM`. `dxf/part-mm.dxf`'s SPLINE, imported as a bezier, is exported as a POLYLINE.
  - `tests/bezier-loops-761-node.test.js`, `tests/text-845-node.test.js`, `tests/bezier-loops-761-sketchstudio-live.test.js`.
- **Status:** fixed (Fusion import of the regenerated `bezier-loop.dxf` to be measured by the advisor)
- **Family:** `export-svg`
- **Related:** BUG-402, BUG-420
- **History:** the SPLINE was written since task `761`; Fusion refused it, measured by the advisor 2026-11-27 -> fixed in task `1043`.

### BUG-410
- **Date / turn:** 2026-11-27 (found in task `1041`)
- **Reported by:** owner (raised through the advisor during task `1041`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** 3+ ends glued at one spot by the Coincident tool (A-B, B-C, or A-B A-C): selecting the spot (which picks ONE of the stacked points) shows only the coincident / point-on-line glyphs that name that point, not every constraint at the spot.
- **What was wrong:** the show-on-select rule of a point glyph read only the glyph's own joints: `selectedJoints.has(a|b)` / `hoveredJoint === a|b`. It computed `clusterSelected` (the coincident cluster at the spot) and then ignored it.
- **Cause:** `packages/ui/svg-renderer.js` `drawConstraintGlyph` (the coincident / point-on-line visibility, ~2186-2204 before the fix).
- **Fix:** ONE rule, `svg-renderer.js` `pointGlyphShown` (declared once beside `isClusterSelected`, read by `drawConstraintGlyph` and by the SharedPointCoincident pre-filter): a coincident, point-on-line (and, task 1041, SharedPointCoincident) glyph is shown while the glyph is hovered / selected, or while ANY point of the coincident cluster at its spot is hovered / selected (`getClusterLeader` / `isClusterSelected`, the renderer's existing cluster union). The dead `clusterSelected` lines are gone.
- **Task id(s):** `1041`
- **Fix merge sha:** open (`agents/split-point-1041`, awaiting merge)
- **Guarding test file(s):** `tests/split-shared-point-1041-node.test.js` (part `J`: chain / star gluing of 3 and 4 ends plus a point-on-line on one stacked joint, each point selected and hovered, and a real click at the spot; part `L`: Fusion's mixed stack, both glyphs whichever stacked point is picked), `tests/split-shared-point-1041-live.test.js` (desktop + phone: the 2 shared-point glyphs and the glued line's coincident all show after a press on the corner)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in task `1041` -> fixed in task `1041`. Fail-first probe (part `J` alone on `origin/main`'s renderer): `.evidence/1041/probe-bug410-before.txt` `FAILS 32` (e.g. `FAIL J chain 3: e0 selected: every glyph at the spot shows (1/3)`); after: `.evidence/1041/probe-bug410-after.txt` `FAILS 0`.

### BUG-411
- **Date / turn:** 2026-11-27 (found in task `1041`)
- **Reported by:** task `1041` (probe `.evidence/1041/probe-pattern-copy.mjs`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** a pattern copy whose corner was split (the copy curve got its own point; Fusion, measured by the advisor 2026-11-27: a COPY split keeps the CircularPattern constraint, points +1), then the pattern's quantity cut so that instance goes: the copy curves go but the split-off point stays, a lone point used by no shape.
- **What was wrong:** removing an instance deleted only the points the instance lists (`inst.joints`, one per source point), never another point its copy shapes used.
- **Cause:** `packages/core/pattern.js` `removeInstance`.
- **Fix:** `removeInstance` takes every point its removed copy shapes used, plus the instance's listed points, and deletes those no surviving shape uses (the delete rule's "a point goes only when no surviving shape uses it"); the constraints on them go as before.
- **Task id(s):** `1041`
- **Fix merge sha:** open (`agents/split-point-1041`, awaiting merge)
- **Guarding test file(s):** `tests/split-shared-point-1041-node.test.js` (part `H2`)
- **Status:** fixed
- **Family:** `solver`
- **History:** found in task `1041` -> fixed in task `1041`. Probe before: `.evidence/1041/probe-pattern-copy-before.txt` `new joint still there: true used by a shape: false`; after: `.evidence/1041/probe-pattern-copy-after.txt` `new joint still there: false used by a shape: false`.

### BUG-430
- **Date / turn:** 2026-11-27 (found by the delete audit, task `1042`; owner ruling the same day)
- **Reported by:** task `1042` audit (`docs/DELETE-AUDIT-1042.md`, "The main divergence: the point rule"); owner ruling 2026-11-27 after checking Fusion by hand
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** THE POINT RULE (D-02..D-19, D-22, D-25, D-75, D-81c). A picked point that belongs to a curve (an end, a centre, a shared or glued corner, a bezier anchor) + Delete deleted every curve using that point. A polygon corner took 2 sides and the radius line. Fusion never deletes a curve end, centre or the origin: the Delete key does nothing, and right-click Delete opens an empty Delete command.
- **What was wrong:** `deleteSelection` added every shape that had a selected joint to the delete set.
- **Cause:** `packages/core/delete-manager.js` `deleteSelection`, the cascade "b) Any of their joints are explicitly selected" (213-221 in the audit; 240-252 on `de2e4cc8`).
- **Fix:** ONE plan, `delete-manager.js` `deletePlan`. `deleteSelection` reads it, so every Delete path does: the key, Backspace, the right-click and touch-and-hold menus, the footer red X, and Cut. `hasSelection` (the red X's enabled state) reads it too. A selected curve point, or the origin, is refused, and nothing goes because of it. A FREE point (on no curve) is still deleted with its constraints (D-01, D-21, Fusion D-25). A MIXED selection deletes its curves, constraints and free points, and ignores its curve points. When the point rule refused everything, `deleteSelection` returns `{ deleted: false, hint }`. `deleteRefusedHint` is the ONE function that chooses the hint text: "Select the line to delete it, or the corner mark to separate.", or "The origin can't be deleted." when only the origin was selected. `#ui/input-manager.js` `handleDelete`, the ONE handler of every path, shows the hint. The red X is now enabled for a curve-point selection (advisor-approved), so its click shows the same hint as the key.
- **Task id(s):** `1042` (audit), `1044`
- **Fix merge sha:** open (`agents/delete-fix-1044`, awaiting merge)
- **Guarding test file(s):** `tests/delete-point-rule-1044-node.test.js` (section "THE POINT RULE": a line end and a polygon's shared corner, in SketchStudio, Shaper and Pen Plotter; each of the Delete key, Backspace, the footer red X, the right-click menu and the touch-and-hold menu deletes nothing, makes no undo step and shows the hint; sections "a FREE point still deletes" and "MIXED"), `tests/footer-delete-clear-node.test.js` (the origin alone: the red X is enabled and deletes nothing), `tests/delete-dims-709.test.js` (every `joint` row: a curve's point + Delete deletes nothing), `tests/delete-dims-709-live.test.js` (case A, mouse + Delete key and finger + red X: L, d1, d2 stay, no undo step, the hint), `tests/delete-point-rule-1044-live.test.js` (desktop 1280x800 and phone 390x844: the hint and the footer agreement)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found by audit `1042` -> owner ruling 2026-11-27 -> fixed in task `1044`. Fail-first (`.evidence/1044/fail-first-2.out`, the new test on the old code): `FAIL THE POINT RULE, every path, a curve end and a shared corner: sketchstudio key at 30,10: a curve's point deletes NOTHING`. After: `.evidence/1044/after-test.out` `ok   THE POINT RULE, every path, a curve end and a shared corner`.

### BUG-431
- **Date / turn:** 2026-11-27 (found by the delete audit, task `1042`, rows O-09b / O-09c)
- **Reported by:** task `1042` audit (`docs/DELETE-AUDIT-1042.md` BUG-A)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** a line drawn FROM the origin uses `j_origin` itself. Deleting that line also deleted the OTHER curves' dimensions and coincidents to the origin (O-09b: `cons [distance:d1]`; O-09c: `cons [coincident]`). The same happened in Shaper and Pen Plotter.
- **What was wrong:** the deleted line's points included `j_origin`. Only points used by surviving SHAPES counted as kept, so `j_origin` went into `goneJ`, and every constraint naming it was spliced out. The origin point itself survived, because `removeOrphanJoints` protects it.
- **Cause:** `packages/core/delete-manager.js` `removeGeometry`, the `goneJ` set (104 / 113 / 138-143 in the audit; 132 / 157-162 on `de2e4cc8`).
- **Fix:** in that one place, the origin is never in `goneJ`. In our model, any other point of a deleted curve that no surviving curve uses is that curve's own point, and its glue and dimensions go with it, as in Fusion (D-27 SAME). The advisor agreed this reading of the task's general clause.
- **Task id(s):** `1042` (audit), `1044`
- **Fix merge sha:** open (`agents/delete-fix-1044`, awaiting merge)
- **Guarding test file(s):** `tests/delete-point-rule-1044-node.test.js` (section "BUG-A": O-09b with a dimension to the origin, O-09c with a coincident, both drawn with the real tools)
- **Status:** fixed
- **Family:** `solver`
- **History:** found by audit `1042` -> fixed in task `1044`. Fail-first: `.evidence/1044/fail-first-2.out` `FAIL BUG-A: O-09b: the other line's distance to the origin SURVIVES`. After: `ok   BUG-A`.

### BUG-432
- **Date / turn:** 2026-11-27 (found by the delete audit, task `1042`, rows O-08b / O-08c)
- **Reported by:** task `1042` audit (`docs/DELETE-AUDIT-1042.md` BUG-B)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** with only the origin selected, the Delete key deleted every curve drawn from the origin, while the footer red X refused the same selection (it was disabled).
- **What was wrong:** the two paths used two rules. `deleteSelection` expanded the selected `j_origin` to its curves, while `hasSelection` counted an origin-only selection as empty.
- **Cause:** `packages/core/delete-manager.js` `deleteSelection` (the joint-to-shape cascade, the same lines as BUG-430) against `hasSelection`.
- **Fix:** the point rule (BUG-430). Both now read the ONE `deletePlan`. The origin is a refused curve point, so the key deletes nothing and shows "The origin can't be deleted.". The red X is enabled for that selection (advisor-approved), and its click does the same.
- **Task id(s):** `1042` (audit), `1044`
- **Fix merge sha:** open (`agents/delete-fix-1044`, awaiting merge)
- **Guarding test file(s):** `tests/delete-point-rule-1044-node.test.js` (section "the origin": 2 lines from the origin; the Delete key, Backspace and the red X each delete nothing, show the origin's hint, and leave the origin at (0, 0), fixed), `tests/footer-delete-clear-node.test.js`, `tests/delete-point-rule-1044-live.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found by audit `1042` -> fixed in task `1044`. Fail-first: `.evidence/1044/fail-first-2.out` `FAIL the origin: hasSelection: Delete answers an origin selection (with the hint), so the red X is enabled`. After: `ok   the origin`.

### BUG-433
- **Date / turn:** 2026-11-27 (found by the delete audit, task `1042`, rows D-33 / D-09)
- **Reported by:** task `1042` audit (`docs/DELETE-AUDIT-1042.md` BUG-C)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** deleting a fillet arc (D-33), or its rim point (D-09, now refused by the point rule), left the fillet's virtual-sharp point as a stray cross. Two point-on-line constraints held it on the trimmed sides. Fusion D-33: the arc, its 2 Tangent and 1 point go, and no point stays.
- **What was wrong:** V is on no curve, so the arc's removal never made it a candidate, and `removeOrphanJoints` keeps any point a constraint names.
- **Cause:** `packages/core/delete-manager.js` `removeGeometry`. It collects a deleted shape's dependants only from `shape.joints`, and never followed the arc's `filletSharp`. `svg-renderer.js` 1632-1641 only drew what was left.
- **Fix:** in that one place, where a removed shape's dependants are collected: a deleted fillet arc's `filletSharp` V goes with it, in the same undo step. So do the constraints that exist only to hold V (its point-on-line constraints, which name V). V stays while a surviving curve still claims it (a construction radial re-linked to V, or the other piece of a broken fillet arc). It also stays while a measurement dimension holds it (`virtualSharpProtectedJoints`, the documented exception, D-33b). A FIXED joint kept as the sharp (the origin, or a locked point) is not a virtual sharp and is never touched. The Trim tool removes geometry through the same function, so trimming a whole fillet arc away also takes its V.
- **Task id(s):** `1042` (audit), `1044`
- **Fix merge sha:** open (`agents/delete-fix-1044`, awaiting merge)
- **Guarding test file(s):** `tests/delete-point-rule-1044-node.test.js` (section "BUG-C": a rectangle with an R6 fillet; the arc is clicked and deleted. V and its point-on-line constraints are gone, no virtual sharp is left, it is ONE undo step, and one Undo gives everything back), `tests/fillet-virtual-sharp.test.js` (the dimension-held V still stays)
- **Status:** fixed
- **Family:** `solver`
- **History:** found by audit `1042` -> fixed in task `1044`. Fail-first: `.evidence/1044/fail-first-2.out` `FAIL BUG-C: BUG-C: the virtual sharp goes with its fillet arc`. After: `ok   BUG-C`.

### BUG-434
- **Date / turn:** 2026-11-27 (found by the delete audit, task `1042`, rows D-48 / D-56 / D-60)
- **Reported by:** task `1042` audit (`docs/DELETE-AUDIT-1042.md` BUG-D)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** a LEFT click could not pick a constraint glyph drawn within a point's pick reach: a Tangent glyph 6 px off its touch point, a Symmetric glyph, a 2nd glued Coincident. The click took the point instead, and Delete then removed curves (D-56: a slot's side and cap plus 6 constraints). The right-click took the glyph.
- **What was wrong:** there were two pick orders. The left click and the hover (`hover-manager.js` `selectPick`) took a joint first and the glyph second. The right-click (`input-manager.js` `pickContextTarget`) took the glyph first.
- **Cause:** `packages/ui/hover-manager.js` `selectPick` (65-66 in the audit).
- **Fix:** ONE rule, `hover-manager.js` `glyphOrJointPick`, called by `selectPick` (the left click and the hover) and by `pickContextTarget` (the right click and the touch hold). The order, per the advisor ruling: (1) the pointer on a point's drawn marker ring picks the point, even under a glyph's icon. The ring is `svg-renderer.js` `pointMarkRadiusPx`, the radius `draw()` draws every point at; the renderer's local copy of `computeBaseJointRadiusFor` is gone. (2) Otherwise, the pointer on a glyph's ink (`glyphAt`) picks the glyph. (3) Otherwise, the joint in reach. A dimension label still comes after a joint, and a shape last, as before.
- **Task id(s):** `1042` (audit), `1044`
- **Fix merge sha:** open (`agents/delete-fix-1044`, awaiting merge)
- **Guarding test file(s):** `tests/delete-point-rule-1044-node.test.js` (sections "BUG-D Tangent (D-56)", "BUG-D Symmetric (D-60)" and "BUG-D the 2nd glued Coincident (D-48)": the glyph's ink outside every ring but inside a point's 30 px reach; the hover lights the glyph, the left click selects it alone, and Delete removes only it. Section "the point ring wins over a glyph drawn on it": a slot's tangency point under its tangent glyph's ink; the hover, the click and the right click all take the point), `tests/split-shared-point-1041-node.test.js` (its exact-pixel press on a slot's shared point still selects the point), `tests/selection-origin-suppression.test.js`
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found by audit `1042` -> fixed in task `1044` (the ring step added on the advisor's ruling, after the first glyph-first version stole an exact press on a slot's tangency point: `tests/split-shared-point-1041-node.test.js` went red). Fail-first: `.evidence/1044/fail-first-2.out` `FAIL BUG-D Tangent (D-56): D-56: the hover on the glyph's ink lights the glyph (hover = click)` and `FAIL BUG-D Symmetric (D-60): ...`. The D-48 section already passed on the old code in this scene (it is a guard here, not a fail-first). After: `ok   BUG-D Tangent (D-56)`, `ok   BUG-D Symmetric (D-60)`, `ok   BUG-D the 2nd glued Coincident (D-48)`, `ok   the point ring wins over a glyph drawn on it`.

### BUG-450
- **Date / turn:** 2026-11-27 (found by the delete audit, task `1042`, row D-43; owner-approved fix the same day, task `1046`)
- **Reported by:** task `1042` audit (`docs/DELETE-AUDIT-1042.md` on `agents/delete-audit-1042`, "Copies and relations"); Fusion measured by the advisor 2026-11-27
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** D-43: selecting ONE curve of a pattern COPY and pressing Delete removed the whole copy instance (4 lines of a square) and suppressed it. Fusion deletes that curve only, and the pattern stays.
- **What was wrong:** the delete follow-up suppressed every instance that lost any copy curve or copy point, so the other copies of that instance went too.
- **Cause:** `packages/core/pattern.js` `patternsAfterDelete` (622-628 on `6f321a9c`).
- **Fix:** `patternsAfterDelete` stays the ONE rule for a pattern record, called from `delete-manager.js` `removeGeometry`. A deleted copy curve or copy point becomes `null` in its instance, the pattern keeps its other copies, and new arrays are assigned (the undo snapshot shares the old ones). An instance with no copy left is still suppressed, as before. The record's readers skip a null copy: `patternOperands` (no row; a deleted ARC copy's rim that another copy uses gets the full `pt` row), `patternRefs`, `remapPattern`, `patternCopyOperands` and `removeInstance`. A later quantity, spacing, angle or suppression edit keeps an instance it already has, so the deleted copy stays deleted, and new instances are whole. A re-pick of the objects, centre or direction (`editPattern`'s rebuild) remakes every instance whole. D-44 (a SOURCE curve: the pattern goes, the copies stay) and D-63 (the label: the pattern goes) are unchanged and now guarded.
- **Task id(s):** `1042` (audit), `1046`
- **Fix merge sha:** open (`agents/copy-delete-1046`, awaiting merge)
- **Guarding test file(s):** `tests/copy-delete-1046-node.test.js` (sections D-43, D-44, D-63: real clicks + Delete; one undo step exact, redo, reopen; a quantity edit after the delete), `tests/pattern-658.test.js` (the copy-curve delete block, rewritten: null in its instance, solver rows = unknowns, quantity 4 -> 5, the last copy deleted -> suppressed, un-suppress -> whole), `tests/copy-delete-1046-live.test.js` (desktop 1280x800 mouse + Delete key + Ctrl+Z, phone 390x844 finger + footer red X)
- **Status:** fixed
- **Family:** `solver`
- **History:** found by audit `1042` -> owner-approved 2026-11-27 -> fixed in task `1046`. Audit probe before (`.evidence/1046/before-curves.out`): `ROW D-43 | ... | deleted shapes [line,line,line,line] points -4`. After (`.evidence/1046/after-curves.out`): `ROW D-43 | ... | deleted shapes [line] points -0 ... | LEFT none | residual ok dof 4 | undo exact (history +1) | redo exact | reload same`. Fail-first (`.evidence/1046/failfirst-node.out`): `FAIL D-43 ...: that copy line only goes (8 lines)`.

### BUG-451
- **Date / turn:** 2026-11-27 (found by the delete audit, task `1042`, rows D-38 / D-39; owner-approved fix the same day, task `1046`)
- **Reported by:** task `1042` audit (`docs/DELETE-AUDIT-1042.md` on `agents/delete-audit-1042`, "Copies and relations"); Fusion measured by the advisor 2026-11-27
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** D-38: deleting ONE offset COPY curve removed the whole offset relation and its dimension, and the other copies became plain lines. D-39: deleting an offset SOURCE curve did the same. Fusion deletes that curve only, and the Offset stays in both cases.
- **What was wrong:** the offset record names every source and copy in its generic `shapes` field, so the delete rule spliced the whole record when any of them went.
- **Cause:** `packages/core/delete-manager.js` `removeGeometry`, the constraint splice (`namesAny(c, SHAPE_FIELDS, goneS)`, 143 in the audit, 170 on `6f321a9c`).
- **Fix:** `removeGeometry` leaves offset records to their ONE rule, `packages/core/offset.js` `offsetsAfterDelete`, called next to `patternsAfterDelete`. A deleted COPY becomes `null` in its piece. A deleted SOURCE nulls its whole piece, so its copy stays as plain geometry, joined to the neighbouring copies. An offset with no whole piece left is deleted. `offsetOperands` gives the rows each piece still can: a piece whose copy was deleted keeps its source rows at the neighbouring copies' ends, so they stay exactly where they were and keep following the distance. A piece whose source was deleted gives no row, so a corner end there slides along its own offset line (D-39: dof 4 -> 7 in the audit scene). `storedPieces`, `offsetValueRefusal` and `offsetDimensionEnds` read null pieces. So do the generic readers of a constraint's `shapes`: `constraints.js` `getConstrainedGeometry`, `sketch-model.js` `constraintSketch` / `operandsOf`, `geometry-labels.js`, and the hidden-sketch test in `svg-renderer.js`.
- **Task id(s):** `1042` (audit), `1046`
- **Fix merge sha:** open (`agents/copy-delete-1046`, awaiting merge)
- **Guarding test file(s):** `tests/copy-delete-1046-node.test.js` (sections D-38: the corners do not move; a distance edit 5 -> 8 moves the 3 copies to the sources' box +/- 8; D-39; each with one undo step exact, redo, reopen)
- **Status:** fixed
- **Family:** `solver`
- **History:** found by audit `1042` -> owner-approved 2026-11-27 -> fixed in task `1046`. Before (`.evidence/1046/before-curves.out`): `ROW D-38 | ... | deleted shapes [line] points -0 cons [offset:d1] | after ... cons {"horizontal":2,"vertical":2,"coincident":4}`. After (`.evidence/1046/after-curves.out`): `ROW D-38 | ... cons {"horizontal":2,"vertical":2,"coincident":4,"offset":1} | LEFT none | residual ok dof 4 | undo exact | redo exact | reload same`. Fail-first: `FAIL D-38 ...: the offset STAYS, that copy null in it (null)`, `FAIL D-39 ...: the offset STAYS without that piece`.

### BUG-452
- **Date / turn:** 2026-11-27 (found by the delete audit, task `1042`, row D-65; owner ruling "offset should be visible" the same day, task `1046`)
- **Reported by:** task `1042` audit (D-65); the advisor during task `1046`; Fusion's Offset glyph measured by the advisor in task `1048` (`f-offset-glyph-states.png`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** an offset relation had no handle of its own. Fusion shows an Offset constraint glyph that Delete removes (D-65). Here the dimension label was the relation's only handle, and its Delete keeps the relation with a free distance (task 667, owner-approved). With its dimension deleted, the relation could not be removed at all (OPEN owner question, answered by the ruling: build the glyph).
- **What was wrong:** the relation was never drawn. Only its dimension was.
- **Cause:** no relation glyph existed (`packages/ui/svg-renderer.js` drew an offset record only as a dimension label; `assets/constraint-glyphs.svg` had no offset glyph).
- **Fix:** a DERIVED glyph entity, `packages/core/offset.js` `offsetRelations` (`OFFSET_RELATION`, one per stored record and never stored, so old files show it too), on the model of task 1041's SharedPointCoincident.
  - Drawn: TWO glyphs, beside the first whole piece's source curve and its copy (`offsetRelationCurves`), half the icon + 4 px off each curve, on the side away from the other curve and, on a line, 1.25 icons along from the middle (the line's own H / V glyph sits at the middle). Drawn by the ONE glyph helper `drawUnifiedGlyph`. DECLARED DIFFERENCE from Fusion, for legibility (advisor-accepted): Fusion puts both glyphs on the same side, about 7 px off, at the middle; at small offset distances that put the two glyphs on each other and on the line's own H glyph. Screenshots: `.evidence/1046/live-offset-glyphs-desktop.png`, `live-offset-glyphs-phone.png`.
  - Always shown. Hovering or selecting either glyph lights both glyphs and every source and copy curve; the dimension label is not lit.
  - The icon is `glyph-offset`, declared in the owner's sheet in the style of the others: an inverted T with a parallel outline round it, after Fusion's. Its table entry is `fusion-glyphs.js` `CONSTRAINT_GLYPH.offsetRelation`.
  - Picked by `hover-manager.js` `glyphAt`. It opens the constraint menu (`context-menu.js` `CONSTRAINT_MENU_TYPES`).
  - Delete removes the relation: `delete-manager.js` `deleteConstraints` (record + dimension, one undo step). The copies stay as plain geometry. Fusion puts 4 per-line Offset dimensions in its place: DECLARED DIFFERENCE, since this app has no per-line offset dimension.
  - Delete on the LABEL keeps 667's free distance.
- **Task id(s):** `1042` (audit), `1046`
- **Fix merge sha:** open (`agents/copy-delete-1046`, awaiting merge)
- **Guarding test file(s):** `tests/copy-delete-1046-node.test.js` (section D-65: the label keeps 667; the glyph is drawn twice with nothing selected; the hover lights both glyphs and the 8 curves but not the label; the Delete key, the right-click menu, the footer red X and the touch-and-hold menu each remove the relation with one exact undo step, redo and reopen; a reopened design draws the glyph, which is never stored), `tests/copy-delete-1046-live.test.js` (desktop and phone: two glyphs, the hover / selected look, Delete / the red X removes the relation), `tests/offset-fusion-match-667.test.js` (unchanged)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found by audit `1042` -> owner ruling 2026-11-27 ("offset should be visible") -> fixed in task `1046`. Fail-first (`.evidence/1046/failfirst-node.out`): `FAIL D-65 ...: key: the relation shows two glyphs with nothing selected`. Screenshots: `.evidence/1046/live-offset-glyphs-desktop.png`, `live-offset-glyph-hover-desktop.png`, `live-offset-glyph-selected-phone.png`.

### BUG-440
- **Date / turn:** 2026-11-27 (found in task `1045`)
- **Reported by:** task `1045` (the Fusion oracle, `tests/fusion-oracle.test.js` graded which-moves)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared Design tab)
- **Report:** Equal between a side of a rectangle (drawn since task 1045: SHARED corners) and a held line or rect side, the rectangle giving way: Fusion stretches that one side ("deform"); ours scales the whole rectangle ("scale"). Cells `equal-line-line` LR|7,0, RL|0,7, RR|0,8, RR|8,0 (recorded KNOWN in `tests/fixtures/fusion-oracle/which-moves-graded-known.json`). The same change made 5 collinear cells agree with Fusion (LR|7,0, RL|0,7, RR|0,0, RR|0,8, RR|8,0: the rect now translates, as Fusion's).
- **What was wrong:** the creation placement moves the giving operand's BODY by one similarity. Its 'shape' body grows through SHARED joints, so a shared-corner rectangle's side is the whole rectangle; a stacked-corner side (before task 1045) was a body of its own, its corner twins dragged along, and the solve then stretched the side.
- **Cause:** `packages/core/creation-placement.js` `bodyOf` ('shape' mode) with PLACE `equal-line-line` (a scale of the body about its pivot).
- **Fix:** open. Needs a Fusion-checked design (e.g. the line's own end first, before the body similarity); owner ruling 2026-11-27: a follow-up task.
- **Task id(s):** `1045` (found)
- **Fix merge sha:** open
- **Guarding test file(s):** `tests/fusion-oracle.test.js` (the 4 KNOWN cells fail loudly when they start agreeing)
- **Status:** open
- **Family:** `solver`
- **History:** found in task `1045` (`.evidence/1045/eq-main.txt` vs `.evidence/1045/eq-after.txt`). Task `1052` checked: NOT the cause of BUG-471 / BUG-490 (those are refusals: the start of the solve when no placement is clean); here the Equal is accepted from a CLEAN placement whose body is the whole rectangle (`bodyOf` 'shape'). After task 1052 the 4 KNOWN cells still differ from Fusion (`tests/fusion-oracle.test.js` OK).

### BUG-441
- **Date / turn:** 2026-11-27 (found in task `1045`)
- **Reported by:** task `1045` (`tests/shared-corners-1045-live.test.js`, phone 390 x 844)
- **App(s) & host:** SketchStudio (phone: touch)
- **Report:** on the phone, a tap on a rectangle corner (2 sides share it) shows its shared-point glyph; a tap ON that glyph (on its drawn icon, 31 to 51 px from the corner) did not select the glyph: the corner stayed selected, so the footer Delete answered for the point instead of splitting it. The desktop click selected the glyph.
- **What was wrong:** the select tool's pick took the joint in reach before the glyph's ink (the phone's touch reach is wider than the 31 px from the corner to the glyph).
- **Cause:** `packages/ui/hover-manager.js` `selectPick` (joint reach first), fixed by task `1044` (BUG-D: ONE pick rule `glyphOrJointPick`: the point's drawn ring, then the glyph's ink, then the joint reach).
- **Fix:** task `1044` (merged in `6f321a9c`). Re-checked in task `1045` after merging it: the phone's tap on the glyph selects it and the footer Delete splits the corner (`.evidence/1045/bug441-probe.txt`: `ok [phone] the corner is SPLIT: one new joint (7 -> 8), the corner keeps one side (1)`; screenshot `.evidence/1045/live-bug441-glyph-tapped-phone.png`: the glyph and its side selected).
- **Task id(s):** `1045` (found), `1044` (fixed)
- **Fix merge sha:** `6f321a9c` (task 1044)
- **Guarding test file(s):** `tests/shared-corners-1045-live.test.js` (phone: the tap on the glyph + the footer Delete)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in task `1045` (`.evidence/1045/live-glyph-selected-phone.png`: the corner still selected after the tap on its glyph) -> fixed by task `1044`'s pick rule, re-checked in task `1045` after merging origin/main.

### BUG-460
- **Date / turn:** 2026-11-27 (audit `1037` divergence `D-2`; fixed in task `1049`, owner-approved 2026-11-27)
- **Reported by:** audit `1037` (probe `P-02`; Fusion recorded by the advisor: `Horizontal(Line0) Perpendicular(Line1,Line0) Parallel(Line2,Line0) Parallel(Line3,Line1)`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Rectangle tool: Center Rectangle)
- **Report:** `D-2`: `P-02 then drag that side's end up 6: angles L0/L1 81.842 L1/L2 90 L2/L3 90 L3/L0 81.842 (Fusion: Perpendicular(Line1,Line0) + Parallel x2 keep every angle 90)`.
- **What was wrong:** a Center Rectangle was held by H, V, H, V. Deleting the Horizontal of its first side (to rotate it) let that side tilt: a trapezoid. In Fusion the rectangle rotates and stays a rectangle.
- **Cause:** `packages/core/shapes.js` `makeRectFromCenter` built H, V, H, V (the 2-point rectangle's recipe), not Fusion's.
- **Fix:** Fusion's recipe: Horizontal on the first side, Perpendicular(side 2, side 1), Parallel(side 3, side 1), Parallel(side 4, side 2). The construction diagonals and the centre on both are kept (Fusion has them: `Line4` / `Line5` construction, `Coincident(centre, Line4 / Line5)`). Same DOF as built (4). Saved files keep their H, V, H, V.
- **Task id(s):** `1049`
- **Fix merge sha:** open (`agents/recipes-1049`, awaiting merge)
- **Guarding test file(s):** `tests/recipes-1049-node.test.js` (A: the recipe, DOF 4, glyphs; delete the H: DOF 5, a corner drag rotates it, every angle 90; E: an old H, V, H, V file loads unchanged), `tests/recipes-1049-live.test.js`, `tests/shared-corners-1045-node.test.js` (A)
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-461, BUG-462
- **History:** found in audit `1037` (`D-2`) -> fixed in task `1049`. Probe after: `P-02 then drag that side's end up 6: angles L0/L1 90 L1/L2 90 L2/L3 90 L3/L0 90`.

### BUG-461
- **Date / turn:** 2026-11-27 (audit `1037` divergence `D-3`; fixed in task `1049`, owner-approved 2026-11-27)
- **Reported by:** audit `1037` (Fusion recorded by the advisor: `Perpendicular(Line1,Line0) Parallel(Line2,Line0) Parallel(Line3,Line1)`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Rectangle tool: 3-Point Rectangle)
- **Report:** `D-3`: `OURS constraints (8): perpendicular(L0,L1)[-1] perpendicular(L1,L2)[1] perpendicular(L2,L3)[-1] perpendicular(L3,L0)[1] ...`; `model: unknowns 18 equations 14 rank 13 DOF 5` (one redundant row).
- **What was wrong:** a 3-Point Rectangle had 4 perpendiculars: 8 perpendicular glyphs, one redundant row fed to the solver, and deleting one of them changed nothing (the other three still made a rectangle). In Fusion deleting its one Perpendicular leaves a parallelogram.
- **Cause:** `packages/core/shapes.js` `makeRectFrom3Points` built 4 perpendiculars.
- **Fix:** Fusion's recipe: Perpendicular(side 2, side 1), Parallel(side 3, side 1), Parallel(side 4, side 2). DOF 5 = 8 unknowns - 3 rows (no redundant row); 1 perpendicular + 2 parallel glyphs. Saved files keep their 4 perpendiculars.
- **Task id(s):** `1049`
- **Fix merge sha:** open (`agents/recipes-1049`, awaiting merge)
- **Guarding test file(s):** `tests/recipes-1049-node.test.js` (B: the recipe, DOF 5 with no redundant row, glyphs; delete the Perpendicular: DOF 6, a corner drag leaves a parallelogram; E: an old 4-perpendicular file loads unchanged), `tests/recipes-1049-live.test.js`, `tests/shared-corners-1045-node.test.js` (A)
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-460, BUG-380 (the branch-locked perpendicular's row, fixed in task `1038`)
- **History:** found in audit `1037` (`D-3`) -> fixed in task `1049`. Probe after: `OURS constraints (3): perpendicular(L1,L0)[1] parallel(L2,L0) parallel(L3,L1)`, `model: unknowns 10 equations 5 rank 5 DOF 5`.

### BUG-462
- **Date / turn:** 2026-11-27 (audit `1037` divergence `D-6`; fixed in task `1049`, owner-approved 2026-11-27)
- **Reported by:** audit `1037` (probes `P-05`, `P-06`; Fusion recorded by the advisor: `dims 0` for all five slots)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Slot tool: all five slot types)
- **Report:** `D-6`: `P-05 ShapeSlotCenterToCenter: width dimension DRIVING 16.028; DOF with it: solver 3 model 3; deleted: solver 4 model 4 | Fusion model 4`.
- **What was wrong:** every slot got a driving width (diameter) dimension, also when the width was only clicked. Fusion places none; the slot had one DOF less than Fusion's.
- **Cause:** `packages/core/slot.js` `buildStraightSlotCore` and `buildArcSlotCore` called `makeWidthDimension` always.
- **Fix:** the slot makers place it only when asked (`{ widthDimension }`); the Slot tool asks when the width was TYPED (`slot-tool.js` `widthTyped`), the way every tool's typed size becomes its dimension; the template op `ops.slot` (its width is typed) asks too. An untyped slot: no dimension, Fusion's DOF (straight 4 with the inferred H, arc 6). Saved slots keep their width dimension.
- **Task id(s):** `1049`
- **Fix merge sha:** open (`agents/recipes-1049`, awaiting merge)
- **Guarding test file(s):** `tests/recipes-1049-node.test.js` (C: the 5 slots untyped / typed; E: an old slot keeps its width dimension and edits), `tests/recipes-1049-live.test.js`, `tests/slot-tool-node.test.js` (1b, the pointer flow), `tests/drawbox-fix-1028-node.test.js` (B-01 slot), `tests/dof-fix-1038-node.test.js` (D-7, typed width)
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-460, BUG-383 (the arc slot's 4th tangent, task `1038`)
- **History:** found in audit `1037` (`D-6`) -> fixed in task `1049`. Probe after: `P-05 ShapeSlotCenterToCenter: width dimension none; DOF with it: solver 4 model 4; ... | Fusion model 4`, `P-06 ShapeArcSlotThreePoint: width dimension none; DOF with it: solver 6 model 6; ... | Fusion model 6`.

### BUG-470
- **Date / turn:** 2026-11-28 (audit `1037` divergence `D-5`; fixed in task `1050`, owner-approved 2026-11-27: "one rule instead of ~20 marks")
- **Reported by:** audit `1037` (probe `P-04`; Fusion recorded by the advisor: `ShapePolygonInscribed` / `Circumscribed` / `Edge`, 6 sides: 6 lines, points 7 with the centre a lone point, constraints `["Polygon()"]`, no dimension, no construction line, DOF 4)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (Polygon tool; the Hexagon and Polygon Frame templates)
- **Report:** `D-5`: `P-04 polygon: construction lines 6 (Fusion 0); constraints 10 (Fusion 1: Polygon); glyphs {"equal":20}`; `P-04 delete ONE equal (the user's Delete on one glyph): DOF 5 (was 4): the polygon is no longer regular. Fusion: the one Polygon constraint goes as a whole (model without it: 14)`.
- **What was wrong:** a polygon was built from N dashed construction radii + 2(N-1) Equal constraints: 20 equal glyphs on a hexagon, radii a user could snap to, select and dimension, and deleting one equal left a partly irregular polygon. Fusion draws no radius, shows ONE Polygon constraint and deletes it as a whole.
- **Cause:** `packages/core/shapes.js` `makePolygon` built the regular N-gon from equals (there was no polygon constraint type).
- **Fix:** a declared POLYGON constraint type (`packages/core/polygon.js`: `{ type: 'polygon', joints: [centre, v0 .. vN-1], shapes: [sides] }`; the rule v(i) - c - R(2 pi i / N)(v0 - c) = 0, 2(N-1) LINEAR rows, independent everywhere: DOF 4, no redundant row), through the declared paths: `CONSTRAINT_TYPES.POLYGON`, `createConstraint` / `hasConstraint` / `getConstrainedGeometry` (save, load, undo, paste), the solver Definition, the verifier, the glyph (the owner's sheet `glyph-polygon`, ONE beside the centre: the centre's glyph bucket; Fusion's icon and placement unverified), the Design panel row, the transform table; `makePolygon` builds the sides, the shared corners, the lone centre (kept as a point when the constraint goes, `orphanAllowed`) and the one constraint. A fillet on a corner keeps the corner as its virtual sharp in the constraint (`fillet.js`), and deleting that fillet arc keeps the virtual sharp and the polygon (`delete-manager.js` `virtualSharpProtectedJoints`, as the old radial did: DOF 6 before and after); the creation placement carries the lone centre with its polygon (`creation-placement.js` `bodyOf`); the Polygon Frame template draws its own construction radii (`templates.js`). Files saved before keep their radii and equals (no conversion).
- **Task id(s):** `1050`
- **Fix merge sha:** open (`agents/polygon-1050`, awaiting merge)
- **Guarding test file(s):** `tests/polygon-1050-node.test.js` (the recipe N = 3 / 6 / 64, DOF 4, rows = rank; one glyph, its Delete, the side Delete; drags; typed sizes; save / reload; undo / redo; an old file; mirror / pattern / offset copies; break / trim), `tests/polygon-1050-live.test.js` (desktop + phone: one glyph, Delete), `tests/polygon-tool.test.js`, `tests/jacobian-fd-guard.test.js`, `tests/verifier-covers-definitions.test.js`, `tests/dimension-fields-and-fillet-517.test.js` (N-F2)
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-460, BUG-461, BUG-462 (the other recipes of audit `1037`), BUG-471
- **History:** found in audit `1037` (`D-5`) -> fixed in task `1050`. Probe after: `P-04 verdict: SAME | construction 0 (Fusion 0) | constraints ["polygon"] (Fusion ["Polygon()"]) | points 7 lone 1 (Fusion 7 lone 1) | DOF 4 (Fusion model 4) | glyphs {"polygon":1}`; `P-04 delete the polygon constraint (the user's Delete on its glyph): DOF 14 (was 4) | ... (model without it: 14) | SAME`.

### BUG-471
- **Date / turn:** 2026-11-28 (found in task `1050` by the coverage matrix, `docs/COVERAGE-AUDIT.md` NEW-12; fixed in task `1052`, owner-approved 2026-11-28)
- **Reported by:** task `1050` (the coverage matrix's PlaneGCS oracle, once the polygon side is the Polygon constraint's)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (the Parallel tool)
- **Report:** `parallel SR dimmed refused-feasible`: Parallel between a polygon side and a rectangle's top, with a driving dimension from a polygon corner to a rectangle corner, is refused (`Parallel rejected: creates a conflict`) although the polygon can turn to satisfy it (PlaneGCS solves it).
- **What was wrong:** a feasible Parallel is refused. Not new behaviour: origin/main 025e9d63 refuses it too (its PlaneGCS verdict was "infeasible" with the old radii + equals recipe).
- **Cause:** `packages/core/creation-placement.js` `placeForCreation`: neither operand can satisfy the Parallel alone without worsening a driving constraint (the polygon's turn changes the corner-to-corner dimension, the rectangle's turn breaks its H / V), so the solve started from the giving operand's forced placement (the rectangle turned, `tryMotion(..., force)`), and the solve from there collapses a rectangle side: refused (task 521). The placement never asked whether the solve can finish from the start it chose, though it knew another start (the polygon turned, its rule kept, only the dimension left to repair).
- **Fix:** ONE rule for the start of the solve when no placement satisfies a NEW constraint cleanly (`startTheSolveFinishes`, shared with BUG-490): the start it had before (the giving operand's placement, or the drawn pose) when the solve can finish from it (`solvesFrom`: createConstraint's own acceptance, no shape collapsed and the solve converged or left nothing newly unsatisfied), else the other operand's placement when the solve can finish from that one, else the start before. A dimension's value edit keeps the giving operand's placement (its solve is the staged `solveGivingWay`). Behaviour: only refusals become acceptances; the coverage matrix shows no accepted cell's geometry changed and the 300-case property run no accepted op's (`.evidence/1052`).
- **Task id(s):** `1050` (found), `1052` (fixed)
- **Fix merge sha:** open (`agents/refusals-1052`, awaiting merge)
- **Guarding test file(s):** `tests/refusals-1052-node.test.js` (A: accepted, converged, the rectangle stays a rectangle, the polygon stays regular, the dimension holds, one undo step restores), `tests/coverage-matrix.test.js` (NEW-12 deleted from KNOWN: the cell is PASS)
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-470, BUG-490
- **History:** found in task `1050` -> fixed in task `1052`. Fail-first (`.evidence/1052/failfirst-node.out`): `FAIL A: the Parallel is ACCEPTED, driving (was refused: "Parallel rejected: creates a conflict") msgs ["Sketch geometry over constrained"]`. Matrix `N/A=1516 NA-BUILD=163 NEW-10=2 NEW-12=1 NEW-6=1 PASS=2061` -> `N/A=1516 NA-BUILD=163 NEW-6=1 PASS=2064`.

### BUG-490
- **Date / turn:** 2026-11-28 (found in task `1049`; fixed in task `1052`, owner-approved 2026-11-28)
- **Reported by:** task `1049` (the recipe change of the 3-Point Rectangle, BUG-461)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (the H/V tool on a side of a 3-Point Rectangle)
- **Report:** Horizontal on side 2 of a FREE 3-point rectangle drawn at an angle (no other constraint added) is refused "Sketch geometry over constrained", with the old recipe (4 Perpendicular) and the new one (Perpendicular + 2 Parallel). Through the H/V tool (it picks H or V from the side's slope), side 2 is refused whenever the rectangle is drawn about 35 to 50 degrees off the axes (`.evidence/1052/probe-b-angles.mjs` on main: `rect at 40 deg, side 2: REFUSED`, `rect at 50 deg, side 2: REFUSED`).
- **What was wrong:** the free 3-point rectangle has a rotation DOF (8 unknowns - 3 rows = DOF 5: translation 2, rotation, width, height), so H / V on any side is feasible (DOF 4: the rectangle turned). Fusion: no recording of this case (Fusion unmeasured); the DOF argument is above.
- **Cause:** `packages/core/creation-placement.js` `placeForCreation`: H / V on the two ends of ONE line has no pair of bodies, so nothing was placed and the solve started from the drawn pose; from a side far off the axis the least-change solve shortens that side to a point instead of turning the rectangle (side 2 at -104 deg: its two ends met, `parallel` residual 1.57, not converged) and the creation is refused (task 521).
- **Fix:** the start rule of BUG-471 (`startTheSolveFinishes`): the drawn pose first (Fusion's least change: a lone line, a polygon side keep exactly their old result), else the line turned onto its axis with its body, the way that line's PARALLEL to the axis (the built-in reference line, task 539) is placed (`lineAxisParallel` + `PLACE.parallel`): the rectangle turns rigidly, keeps its size, the side is H / V.
- **Task id(s):** `1049` (found), `1052` (fixed)
- **Fix merge sha:** open (`agents/refusals-1052`, awaiting merge)
- **Guarding test file(s):** `tests/refusals-1052-node.test.js` (B: the H/V tool on side 2 of a rectangle at 50 deg (Horizontal) and 40 deg (Vertical) through the real Rectangle tool and clicks; the 1049 rectangle's Horizontal on side 2; DOF 5 -> 4; one undo step restores; C: H on the adjacent side and V on a 2-point rectangle's top still refused; a lone line's H unchanged), `tests/refusals-1052-live.test.js` (desktop 1280 x 800 + phone 390 x 844)
- **Status:** fixed
- **Family:** `solver`
- **Related:** BUG-461 (the 3-Point Rectangle recipe, task 1049), BUG-471
- **History:** found in task `1049` -> fixed in task `1052`. Fail-first (`.evidence/1052/failfirst-node.out`): `FAIL B 50 deg: the H/V tool's horizontal on side 2 is ACCEPTED, no notice (was "Sketch geometry over constrained"); notices ["Sketch geometry over constrained"]`. Screenshots `.evidence/1052/live-{before,after}-{desktop,phone}.png`.

### BUG-491
- **Date / turn:** 2026-11-28 (found in task `1052`; logged on the advisor's ruling, not fixed)
- **Reported by:** task `1052` (`.evidence/1052/probe-a-main.txt`, then the standalone probe `.evidence/1052/probe-bug491.mjs`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (the Parallel tool, and any caller of `ConstraintManager.createConstraint` with a Parallel)
- **Report:** a REFUSED Parallel still changes the document: the second line's two joints are swapped. Probe (a 2-point rectangle's top, direction +x, and a LOCKED line from (140, 0) to (80, 10), about -x): `parallel(top, locked line) -> REFUSED ["Sketch geometry over constrained"] | locked line joints after ["j6_…","j5_…"]` (before `["j5_…","j6_…"]`), on origin/main and on `agents/refusals-1052` alike (`.evidence/1052/probe-bug491-{main,branch}.txt`). The same in the coverage matrix's `parallel SR dimmed` cell on main (`.evidence/1052/probe-a-main.txt`: the rectangle top read `Y 0.000` before, `Y 180.000` after `REFUSED`).
- **What was wrong:** a refusal should leave the document exactly as it was. The swap reverses the line's direction (what an angle dimension's sector and the line's start / end read) although nothing was added.
- **Cause:** read, not fixed: `packages/core/constraint-manager.js` `createConstraint` calls `alignParallelOrientation` (anti-parallel lines: swap the second shape's joints, and `reverseLineInAngleSectors` on the angle dimensions that name it) BEFORE the duplicate check, the math pre-check and the sandbox check, and no refusal path swaps it back.
- **Not seen by the tests:** the coverage matrix's `docOf` comparison reads the document as unchanged (the probe: `document unchanged: true`), so `refusedCleanly` passes; property I5 compares joint positions only.
- **Task id(s):** `1052` (found)
- **Fix merge sha:** open
- **Guarding test file(s):** none yet (`.evidence/1052/probe-bug491.mjs` reproduces it)
- **Status:** open
- **Family:** `solver`
- **Related:** BUG-471
- **History:** found in task `1052`.

### BUG-492
- **Date / turn:** 2026-11-28 (found in task `1054`; logged on the advisor's ruling, not fixed: its own task)
- **Reported by:** task `1054` (the property run's I7, `tests/coverage-properties.test.js`; attributed there to N-F6)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (a dimension's value edit)
- **Report:** a dimension edit (x0.9, then back) turns a polyline CORNER (two lines sharing a joint) inside out: the orientation signature's
  `L:` entry changes sign. 52 of the 62 I7 failures on the task 1052 branch: `L (other dim) 42`, `L (angle) 10`
  (`.evidence/1054/i7-kinds.mjs`, `.evidence/1054/i7-kinds-without-lock.txt`; e.g. seeds 7005 7023 7028 7031, and 7063 7074 for an angle).
- **What was wrong:** the corner's side is free in an under-constrained polyline; the edit's solve passes it through straight and on.
- **Cause:** open (not investigated).
- **Task id(s):** `1054` (found)
- **Fix merge sha:** open
- **Guarding test file(s):** `tests/coverage-properties.test.js` (I7, attributed to N-F6)
- **Status:** open
- **Family:** `solver`
- **Related:** BUG-490, BUG-471 (task 1052 made the random sketches keep more constraints, so I7 hits it more often)
- **History:** found in task `1054`.

### BUG-480
- **Date / turn:** 2026-11-28 (found in task `1046` review; fixed in task `1051`, owner-approved 2026-11-28)
- **Reported by:** task `1046` review
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (every host's Design tab: the input layer is shared)
- **Report:** hover a constraint glyph, press Delete (or pick it and delete): the constraint is gone but the geometry it bound stays lit until the next mouse move.
- **What was wrong:** `state.hoveredConstraint` (and `hoveredShape` / `hoverOwner` / `hoveredJoint`) kept naming a constraint, shape or point the document no longer held after a Delete, an Undo or a Redo (an undo restores NEW objects, so the old hovered object is stale too); hover is only re-picked on a pointer move, so the renderer kept lighting `constraintTargets(hoveredConstraint)`. Only Clear sketch cleared hover (`delete-manager.js clearActiveSketch`).
- **Cause:** nothing re-checked the hover against the document after it changed under a still pointer.
- **Fix:** ONE rule in the one hover file: `packages/ui/hover-manager.js dropStaleHover(state)` drops a hovered constraint / shape / owner / joint that is no longer in the state (derived SharedPointCoincident and offset-relation glyphs live while their source does); `packages/ui/input-manager.js setupInput` runs it from `state.addHistoryListener`, which every delete (its undo group), undo and redo ends with. No copy elsewhere.
- **Task id(s):** `1051`
- **Fix merge sha:** open (`agents/hover-1051`, awaiting merge)
- **Guarding test file(s):** `tests/hover-after-delete-1051-node.test.js` (glyph delete, selection delete, undo that removes the hovered constraint, shape delete + undo / redo, free-point delete + undo), `tests/hover-after-delete-1051-live.test.js` (desktop 1280x800 + phone 390: no lit geometry after the Delete, no mouse move)
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-470
- **History:** found in task `1046` review -> fixed in task `1051`.

### BUG-520
- **Date / turn:** 2026-11-28 (found by the undo / redo audit, task `1057` F-1; fixed in task `1058` on the advisor's ruling: Undo during a drag cancels it)
- **Reported by:** task `1057` audit (`docs/UNDO-AUDIT-1057.md` rows M-15, M-16, L-03-desktop)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (every host's Design tab, the Select tool)
- **Report:** `ROW M-15 | ... | after the key: doc BEFORE (as before the gesture) U2 R1 tool select [drag joint] | after finishing: doc moved points 1 U2 R1 tool select [idle] | then Ctrl+Z: doc PRIOR (the previous finished step undone) U1 R2`; live `ROW L-03-desktop | ... | after the key BEFORE | after release OTHER (1 shapes 0 labels) | then Ctrl+Z EMPTY`.
- **What was wrong:** Ctrl+Z / the footer Undo during a point or line-body drag undid the drag's own step but the drag went on; the release then committed the move with no undo step of its own (it rode on the previous step, so the next Ctrl+Z removed the line itself) and left a stale Redo entry (the mid-drag pose).
- **Cause:** `packages/ui/input-manager.js` `TOOL_PENDING` had no entry for the Select tool, so `sketchHistory().undo` ran `state.undo()` with `state.drag` still set; the drag kept its `undoLen` (`selection-tools.js ensureDragUndo`), so its release took no new snapshot.
- **Fix:** the ONE pending rule (TASK 1030 I-05): `TOOL_PENDING[select] = (state) => !!state.drag`. Undo with a drag in progress runs Esc's own cancel, `handleEscape` (advisor ruling: Undo during a drag = Esc exactly; declared in `TOOL_PENDING_CANCEL`, every other pending pick keeps `restartActiveTool`): `cancelPointDrag` restores and drops the drag's snapshot: back where it started, no step added or undone, Redo untouched; the next Undo undoes the previous finished step. Redo during a drag does nothing. A box selection is not a drag (F-7, not changed).
- **Task id(s):** `1057` (found), `1058` (fixed)
- **Fix merge sha:** open (`agents/undo-fix-1058`, awaiting merge)
- **Guarding test file(s):** `tests/undo-fix-1058-node.test.js` (F-1: point and line-body drag, Ctrl+Z and the footer Undo), `tests/undo-fix-1058-live.test.js` (F-1 desktop: the real mouse held, Ctrl+Z)
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-521 (the same rule, the transform box)
- **History:** found in task `1057` -> fixed in task `1058`.

### BUG-521
- **Date / turn:** 2026-11-28 (found by the undo / redo audit, task `1057` F-2; fixed in task `1058`)
- **Reported by:** task `1057` audit (`docs/UNDO-AUDIT-1057.md` row M-20)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (a group's transform box)
- **Report:** `ROW M-20 | Transform box: SCALE handle drag in progress, Ctrl+Z, released | ... | after the key: doc PRIOR (the previous finished step undone) U1 R1 tool select [drag transform]`: the Ctrl+Z dissolved the Group under the handle being dragged; the release was then refused.
- **What was wrong:** Ctrl+Z / the footer Undo during a transform-box handle drag undid the PREVIOUS finished step; the gesture stayed live.
- **Cause:** the same gap as BUG-520: no pending entry for the Select tool; a transform gesture records its step only at its release (`transform-box.js commitTransform`).
- **Fix:** the same one rule as BUG-520 (`state.drag` is set during a transform drag too); Undo runs Esc's own cancel (`handleEscape` -> `cancelTransformGesture`): the group goes back and the selection stays, exactly as Esc.
- **Task id(s):** `1057` (found), `1058` (fixed)
- **Fix merge sha:** open (`agents/undo-fix-1058`, awaiting merge)
- **Guarding test file(s):** `tests/undo-fix-1058-node.test.js` (F-2: scale handle, Ctrl+Z and the footer Undo)
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-520
- **History:** found in task `1057` -> fixed in task `1058`.

### BUG-522
- **Date / turn:** 2026-11-28 (found by the undo / redo audit, task `1057` F-3; fixed in task `1058`)
- **Reported by:** task `1057` audit (`docs/UNDO-AUDIT-1057.md` rows H-P11b, L-09)
- **App(s) & host:** Pen Plotter (Toolpath and Export stages); then every host's Design tab and Shaper Prepare (the same rule)
- **Report:** `ROW L-09 | Pen Plotter desktop, Toolpath stage: "Draw outline" checkbox clicked: [toolpath1:true] -> [toolpath1:false], focus INPUT[checkbox] | Ctrl+Z -> [toolpath1:false] (footer Undo enabled Redo disabled) | footer Undo -> [toolpath1:true]`.
- **What was wrong:** after a click on a checkbox (or a range, a colour, any `<input>`) of the panel, Ctrl+Z did nothing until the focus moved; the footer Undo worked.
- **Cause:** `apps/penplotter/src/history.js` `onKey`: `if (e.target.tagName === "INPUT") return;` skipped every input type, not only the text fields (a clicked checkbox keeps the focus in Chromium browsers).
- **Fix:** that one check: an input whose type takes no text (`NO_TEXT_INPUTS`: checkbox, radio, range, color, button, submit, reset, file, image) no longer blocks the key; a text-entry field (text, number, ...) keeps the browser's own text undo. Then (owner ruling "keep it consistent") ONE helper, `packages/ui/clipboard.js isTextEntryTarget` (a text-like INPUT: text, search, url, tel, email, password, number; a TEXTAREA; an editable element), is THE rule of the history keys in all three handlers: `apps/penplotter/src/history.js onKey` (the `NO_TEXT_INPUTS` set removed), `packages/ui/input-manager.js` (the guard of the Design tab's keys: for Ctrl+Z / Ctrl+Y only; every other shortcut keeps the any-INPUT guard) and `apps/shaper/src/prepare-stage.js` (Prepare's key). `isTextEditingTarget`'s callers are unchanged (input-manager clipboard keys, app-footer Parameters key, Pen Plotter keyboard.js).
- **Task id(s):** `1057` (found), `1058` (fixed)
- **Fix merge sha:** open (`agents/undo-fix-1058`, awaiting merge)
- **Guarding test file(s):** `tests/undo-fix-1058-node.test.js` (F-3: Pen Plotter Toolpath checkbox and number field, the shared Design tab's checkbox (Pen Plotter Design panel) and text field, Shaper Prepare's operations-list checkbox and a text field), `tests/undo-fix-1058-live.test.js` (F-3: a real click on Pen Plotter Design's Fill: None and on the Toolpath Draw outline checkbox, a real Ctrl+Z)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in task `1057` -> fixed in task `1058`.

### BUG-523
- **Date / turn:** 2026-11-28 (found by the undo / redo audit, task `1057` F-4; owner ruling 2026-11-28 "keep it consistent"; fixed in task `1058`)
- **Reported by:** task `1057` audit (`docs/UNDO-AUDIT-1057.md` row L-08)
- **App(s) & host:** Pen Plotter (Toolpath and Export stages)
- **Report:** `ROW L-08 | ... | RELOAD: [toolpath1,toolpath2] footer Undo enabled Redo disabled | Ctrl+Z after reload [toolpath1]`, against the sketch: `ROW L-04-desktop | ... | footer Undo disabled Redo disabled | Ctrl+Z after reload: does nothing`.
- **What was wrong:** Pen Plotter's Toolpath / Export undo history survived a page reload; the declared rule (`packages/ui/document-buffer-core.js`: the undo / redo history stays with the PAGE, a reload starts with an empty history) and the sketch's history say the opposite.
- **Cause:** the Pen Plotter tab session (`apps/penplotter/src/design-canvas.js captureTabSession`: `history: captureHistorySession()`) was written WHOLE into the shared open-tabs working buffer (`document-buffer-core.js captureBufferSnapshot`: `hostSessions`), and the reload's restore put the stacks back.
- **Fix:** the session's declared `stored(data)` hook (TASK 684: what of a tab's session the working buffer keeps across a reload): `storedTabSession` keeps the selection and drops `history`. A tab switch in the same page still keeps the stacks (the in-memory tab record holds the whole capture). The toolpaths themselves are the document's sidecar and come back exactly as before.
- **Task id(s):** `1057` (found), `1058` (fixed)
- **Fix merge sha:** open (`agents/undo-fix-1058`, awaiting merge)
- **Guarding test file(s):** `tests/undo-fix-1058-node.test.js` (F-4: the toolpaths back exactly, the history empty, Ctrl+Z does nothing), `tests/undo-fix-1058-live.test.js` (F-4: a real reload, the footer Undo disabled)
- **Status:** fixed
- **Family:** `storage-lifecycle`
- **History:** found in task `1057` (owner question) -> owner ruling 2026-11-28 -> fixed in task `1058`.

### BUG-524
- **Date / turn:** 2026-11-28 (found by the undo / redo audit, task `1057` F-5; fixed in task `1058`)
- **Reported by:** task `1057` audit (`docs/UNDO-AUDIT-1057.md` rows U-102, M-38, M-38b)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (user groups)
- **Report:** `ROW M-38b | ... | after the key: doc PRIOR (the previous finished step undone) U2 R1 tool select [idle] stale refs [enteredGroupId group-1]`.
- **What was wrong:** undoing the Group while inside it left `state.enteredGroupId` naming the removed group (no visible effect measured; Esc cleared it).
- **Cause:** `sketch-state.js _restoreSnapshot` restores `groups` but nothing checked the entered group; the history listener that drops stale state after a history change (`dropStaleHover`, TASK 1051) covered the hover only.
- **Fix:** `packages/core/group-model.js leaveRemovedGroup(state)` (the group substrate owns the entered-group rule, next to `enteredGroup` / `stepOutOfGroup`): an entered group that no longer exists is left. It runs from the SAME history listener as `dropStaleHover` (`packages/ui/input-manager.js setupInput`), after every delete, undo and redo. A Redo that brings the group back does not re-enter it (entering is session UI, never an undo step).
- **Task id(s):** `1057` (found), `1058` (fixed)
- **Fix merge sha:** open (`agents/undo-fix-1058`, awaiting merge)
- **Guarding test file(s):** `tests/undo-fix-1058-node.test.js` (F-5)
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** BUG-480 (the same listener)
- **History:** found in task `1057` -> fixed in task `1058`.

### BUG-525
- **Date / turn:** 2026-11-28 (found by the undo / redo audit, task `1057` F-6; fixed in task `1058`)
- **Reported by:** task `1057` audit (`docs/UNDO-AUDIT-1057.md` rows M-26, M-26b, M-27, M-27b)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (the Dimension tool's value box)
- **Report:** `ROW M-27b | Dimension tool: placed, value box open (nothing typed), footer Undo, then Ctrl+Y at once | ... | end dimensions [{"name":"d1","value":61.857,"driven":false}]`; `ROW M-26 | ... Ctrl+Z | after the key: doc +cons [distance:d1] U4 R0 tool dim [focus input#dimInput]` (nothing).
- **What was wrong:** with the value box of a just-placed dimension open, Ctrl+Z did nothing, while the footer Undo committed the placement (the press outside the box) and then undid it, so Ctrl+Y brought back a dimension never placed.
- **Cause:** confirmed: the placement box opens in mode `'edit'` (`numeric-input-manager.js showEditInput`), and the box's Ctrl+Z (`setupListeners`, its `handleBoxUndoKey` call) gave an `onAtDefault` (the canvas Undo) only to the live modes; the Dimension tool's pending rule (`TOOL_PENDING`) did not count the open box (the placement's `__placing` is cleared when the box opens); the footer button's press is a press outside the box (`handleOutsidePress`), which places it first (TASK 723).
- **Fix:** the box of a pending placement is pending: `placementBoxOpen()` (numeric-input-manager.js) joins the Dimension tool's `TOOL_PENDING`; the cancel of that placement is ONE function, `cancelPlacementBox()` (the removal Esc in the box did, moved out of `handleCancel`), run by the Dimension tool's branch of `input-manager.js cancelActiveWork` (Esc, Undo, another tool); `handleCancel` tells the canvas first (so its Undo sees the placement pending) and closes the box after; the box's Ctrl+Z at its opening value is the canvas Undo in mode `'edit'` too when a placement is pending; a press on the footer Undo (`history-control.js historyButtonAction`) does not place a pending dimension first. Result: Ctrl+Z and the footer Undo both cancel the placement (no step, nothing to redo, the tool stays); the next Undo undoes the previous step.
- **Task id(s):** `1057` (found), `1058` (fixed)
- **Fix merge sha:** open (`agents/undo-fix-1058`, awaiting merge)
- **Guarding test file(s):** `tests/undo-fix-1058-node.test.js` (F-6: Ctrl+Z, the footer Undo, the footer Undo with 45 typed; Esc unchanged), `tests/undo-fix-1058-live.test.js` (F-6: SketchStudio desktop Ctrl+Z and footer click, Pen Plotter phone footer tap)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in task `1057` -> fixed in task `1058`.

### BUG-526
- **Date / turn:** 2026-11-28 (found in task `1058` while writing its phone live test; logged on the advisor's ruling, not fixed)
- **Reported by:** task `1058` (`.evidence/1058/dbg-phone-ss.mjs`)
- **App(s) & host:** SketchStudio (phone, 390x844 touch); Pen Plotter's Design tab with the same taps is NOT affected
- **Report:** a free tilted line drawn by two taps (Line tool), then the Dimension tool, a tap on the line and a tap below it: the dimension is born a REFERENCE (the label reads `(8.669)` while it follows the finger, `.evidence/1058/bug526-sketchstudio-phone-tap1.png` md5 d082f07c1acb1e2f256f220c10d9f013) and no value box opens after the second tap (`{"d":true,"cls":"dim-input hidden","disp":"none","w":0,"labels":1,"shapes":1,"tool":"tool-dim"}`, `.evidence/1058/bug526-sketchstudio-phone.txt`; `.evidence/1058/bug526-sketchstudio-phone-tap2.png` md5 43568ed857b593f55a92fd0e16221d30). The same script on origin/main (task 1058's changes removed) printed the same line. In Pen Plotter's Design tab the same taps open the box (`{"d":true,"cls":"dim-input","disp":"block","w":205,"labels":0,...}`).
- **What was wrong:** a dimension of a line that nothing constrains should be born driving, with its value box open (as on the desktop, and as in Pen Plotter on a phone).
- **Cause:** (task `1069`, measured; `.evidence/1069/probe-hosts.txt`) NOT a reference birth and NOT SketchStudio's own code: the second tap is a SECOND PICK, not a drop. The label in parentheses after tap 1 is the PLACING preview, on every host and the desktop too (`packages/ui/svg-renderer.js:69` `wrapParens = isDrivenFlag || isPlacing`; desktop SketchStudio after press 1: `"labels":["(2.803)"]`, after press 2: `"box":true`). A touch press is hit-tested with the touch reach (`packages/ui/input-manager.js:639-640` `toolSnap(..., snapBoostFor(isTouch))`; `packages/ui/snap-detection.js:43` `TOUCH_SNAP_BOOST = 2.0` x `packages/core/constants.js:43-44` `LINE_PX` / `AXIS_PX` 20 = 40 px), and while a line's length is placed a press on another line (the built-in X / Y axis too) or a point (the origin too) is Fusion's second pick (`packages/ui/input-handlers/dimension-tool.js:416-420` line -> angle / line-line distance, `:425-431` point -> point-to-line). The repro's tap 2 (50 px below the line's middle) lies 29 px from SketchStudio's X axis (origin at screen (167,492) on the phone): the preview became the line's ANGLE to the X axis, `"labels":["(7.1°)"]` (atan(20/160) = 7.1°), still placing, so no box. Shaper and Trace phone fail the same way (origin at the canvas centre, tap 2 on it: `(0.597)` / `(15.113)`, the origin's distance to the line); Pen Plotter passes only because its origin sits in the canvas's corner (screen (24,289)). Controls: SketchStudio phone with tap 2 100 px right / 80 px up (clear of both axes): `"box":true`; SketchStudio DESKTOP with the click 15 px from the X axis: `(6.6°)` (the same second pick, the 20 px mouse reach), 25 px: `"box":true`. Task 1067's rank test re-run did not change the result. The footer Undo is ENABLED after the line (`"undoDisabled":false`, every host): the screenshot note was wrong.
- **Fix:** (owner ruling 2026-11-29, option b) while a dimension is being placed, the press's hit test takes no touch boost: `packages/ui/input-manager.js` pointer-down `snapBoostFor(isTouch && !isDimensionPlacing(state))`, the ONE place the press's pick is made. A finger's drop near the origin / an axis / another curve is a drop; a second pick needs the press ON the curve or point (within the mouse reach, 20 px). Every other touch pick (the first pick of a dimension, the drawing tools, Select) keeps the 40 px reach. **Behaviour change for phone users:** an intentional second pick while a dimension is placed (another line or an axis -> angle / line-line distance, a point or the origin -> point-to-line, a circle's rim -> centre distance) needs a tap within 20 px of it (was 40 px). Desktop unchanged.
- **Task id(s):** `1058` (found), `1069` (cause, fix)
- **Fix merge sha:** pending (branch `agents/phone-dim-1069`)
- **Guarding test file(s):** `tests/dimension-touch-second-pick-1069-node.test.js` (SketchStudio through the app's own listeners: touch 29 px from the X axis drops, driving, box; touch 15 px upgrades to the angle; mouse 29 / 15 px unchanged; a first touch tap 30 px off the line still picks it), `tests/dimension-touch-second-pick-1069-live.test.js` (phone 390x844 SketchStudio, Shaper, Trace: the drop 29 px from the X axis opens the box, Enter, one unbracketed label; SketchStudio a tap 10 px from the X axis still upgrades to the angle; Pen Plotter the BUG-526 taps (control); desktop 1280x800 SketchStudio 29 px drops, 10 px upgrades)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in task `1058`; cause measured in task `1069` (the second tap is a second pick of the origin / an axis within the 40 px touch reach); fixed in task `1069` (the placement's press takes no touch boost).

### BUG-560
- **Date / turn:** 2026-11-29 (found in task `1062`'s read-only check of task 1060's finding 8c; logged, not fixed)
- **Reported by:** task `1062` (`.evidence/1062/fillet-arc-arc-probe.mjs`, output `.evidence/1062/fillet-arc-arc-probe.txt`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter (the shared Design tab's Fillet tool; `#core/fillet.js`)
- **Report:** the same 90-degree corner filleted three ways (R 8, `applyFillet`), then the Fillet tool's "why not" text asked at each rim of the fillet arc (`diagnoseNoFillet`): `line-line: ... tangents { line, circle: F }, { line, circle: F }; ... pick at each fillet rim: ["This corner is already filleted","This corner is already filleted"]; drag guard keeps 1 fillet(s)`; `line-arc: ... tangents { line, circle: F }, { shapes }; ... pick at each fillet rim: ["This corner is already filleted","This corner is already filleted"]; drag guard keeps 1 fillet(s)`; `arc-arc: fillet made; tangents { shapes }, { shapes }; filletLines 2; ... pick at each fillet rim: ["These curves already run tangent to each other: nothing to fillet","These curves already run tangent to each other: nothing to fillet"]; drag guard keeps 0 fillet(s)`.
- **What was wrong:** a fillet between two ARCS is not recognised as a fillet by the "already filleted" check: a second Fillet pick on that corner is told the curves "already run tangent" instead of "This corner is already filleted" (the line-line and line-arc fillets say the latter).
- **Cause:** `fillet.js diagnoseNoFillet` found a fillet by a tangent stored in the `{ line, circle }` form whose `circle` is the fillet arc (`#core/fillet-structure.js filletTangent`'s `viaCircle`, task 1068); `applyFillet` stores a fillet arc's tangent to an ARC leg in the `{ shapes }` form, so an arc-arc fillet (both legs arcs) has none of the first form (task 1060, docs/CONSTRAINT-REGISTRY-1056.md 8c; `filletLines` reads both forms). The same rule also called any line-arc corner with a user Tangent "already filleted". The engine's drag guard `_keepsFillets` keeps 0 such fillets: it guards a fillet's LINE legs only (`lineArcTangent`, an arc-arc fillet has none); not changed by the fix.
- **Fix:** diagnoseNoFillet's "already filleted" reads `isLiveFillet` (the arc's virtual sharp V and its two tangent legs, either tangent form through `filletTangent`, `packages/core/fillet.js` diagnoseNoFillet); `filletTangent` drops its `viaCircle` (no reader left). Other notice changes (task 1072 probe `.evidence/1072/notice-rows-probe.mjs`): a line and an arc meeting at an end with a user Tangent, and a fillet arc that lost a leg or V (or saved before 2026-11-07 without `filletSharp`), say "These curves already run tangent to each other: nothing to fillet" (was "This corner is already filleted").
- **Task id(s):** `1062` (found), `1072` (fixed)
- **Fix merge sha:** pending (branch `agents/fillet-arcarc-1072`)
- **Guarding test file(s):** `tests/fillet-arc-arc-already-1072-node.test.js` (the three fillets at both rims and the centre, the drag guard's 1 / 1 / 0, the user-Tangent and one-leg rows), `tests/fillet-arc-arc-already-1072-live.test.js` (two arcs, Fillet, Fillet again: SketchStudio + Pen Plotter, desktop 1280x800 + phone 390x844)
- **Status:** fixed
- **Family:** `ui-input`
- **Related:** docs/CONSTRAINT-REGISTRY-1056.md 2c (the FILLET structure: ONE fillet-structure reader, phase 2f)
- **History:** found in task `1062` -> fixed in task `1072`.


### BUG-610
- **Date / turn:** 2026-11-29 (task `1067`; the difference found by task `1065`, docs/CONSTRAINT-REGISTRY-1056.md 11c / 12d)
- **Reported by:** task `1065` (by reading); measured in Fusion 360 by the advisor (2026-11-29, through the API)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter (the shared Design tab's Dimension tool, `#ui/input-handlers/dimension-tool.js`; `#core/tool-ops.js` mirrors it)
- **Report:** two points selected, then D: "Joints already dimensioned. Click the label to edit existing dimension." whenever ANY distance joined the two points, a reference one too and one in another orientation (probe `.evidence/1067/probe-1067.mjs`, before: `A reference aligned, then aligned [select + D] | ... new: NONE | toast: ℹ️Joints already dimensioned...`, the same for `C reference aligned, then horizontal`). The same points dimensioned again by CLICKS while a driving aligned held them: a REFERENCE was added. Two crossing lines, two parallel lines or a point and a line carrying only a REFERENCE dimension: no new one was made (the reference re-offered, or refused silently as a duplicate); with a DRIVING one, it was re-offered silently.
- **What was wrong:** Fusion (measured): ONE rule for every kind: a DRIVING dimension of the same kind on the same operands blocks a new one ("Already has same dimension on referenced geometry!"); a reference never blocks; a different kind or orientation is a new dimension (then the rank test decides driving or reference). Rows: a reference aligned + an aligned: accepted, driving; a driving aligned + the same (clicks or selection): refused; a reference aligned + a horizontal: accepted, driving; a driving aligned + a horizontal: accepted, driving; a reference diameter + a diameter: accepted, driving; a driving diameter + the same: refused; a reference diameter + a radius: accepted, driving; a driving diameter + a radius: refused by the solve (Fusion's UI offers it as driven); a reference angle + an angle: accepted, driving; a driving angle + the same: refused; parallel lines with a reference distance + a distance: accepted, driving; a driving one + the same: refused.
- **Cause:** the Dimension tool had its own "already has one" tests, `hasDrivingDistanceForJoints` (any distance on the pair, a reference too, any mode) and `hasDrivingDistanceForShape` (a radius), its own any-angle / any-line-line lookup for two lines (re-offered), and #core/dim-label.js updateConstraintOffset its own same-edge test (`hasConflict`), instead of the type's declared rule `dimension.heldBy`; the angle had no such rule; DISTANCE_TYPE.same / ANGLE_TYPE.same counted a reference as a duplicate of a new driving one (the radial form stopped the search with null instead).
- **Fix:** ONE rule per type, declared: `dimension.heldBy(state, params)` returns the DRIVING dimension that already holds the quantity (same operands + same form / mode), or null; it never counts the dimension itself (#core/distance.js `drivingDistanceHolding`, with the line-line form; #core/angle.js `heldBy`, new). Every Dimension-tool path refuses a held one with the notice (the advisor's wording: "Already has this dimension. Click its label to edit it.", was "Joints already dimensioned. Click the label to edit existing dimension.") and no undo step: a selected pair (in the mode its label takes), a point-to-line, two lines when picked; a pair whose label decides its mode (clicks, a line's length) and a radius (born a reference preview, so a second pick still makes its centre's distance, task 1008 D-8) when dropped (click, Enter, press-drag release: `refuseHeldDrop`). dim-label.js reads heldBy instead of its copy. The same() tests: a reference never duplicates a new driving one (search goes on). #core/tool-ops.js's radius reads heldBy too. The registry guard's KEEP drops the tool's two tests (13 -> 11).
- **Task id(s):** `1067`
- **Fix merge sha:** pending (branch `agents/dim-rule-1067`)
- **Guarding test file(s):** `tests/dimension-held-by-1067-node.test.js` (the heldBy rows; A, B, C, D by clicks and by selection; D' the rank test in the mode; E / E' a line's length; F / G a diameter; H / I an angle; J / J' a line-line distance; K / K' a point-to-line; M1 / M2 the fold of dim-label's copy), `tests/dimension-held-by-1067-live.test.js` (A, desktop 1280x800 + phone 390x844)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in task `1065` -> fixed in task `1067`.

### BUG-611
- **Date / turn:** 2026-11-29 (found in task `1067`'s probe; fixed in the same task on the advisor's ruling)
- **Reported by:** task `1067` (`.evidence/1067/probe-1067.mjs`, `.evidence/1067/probe-after.txt`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter (the Dimension tool)
- **Report:** a free diagonal line with a DRIVING aligned dimension on its ends, then a HORIZONTAL dimension on the same two points (clicks, or a selection + D): `D driving aligned, then horizontal [clicks] | existing: distance/aligned driving | new: [redundant — already determined] distance/horizontal REFERENCE`.
- **What was wrong:** Fusion (measured): accepted, driving (the horizontal distance of a line whose length is set is still free).
- **Cause:** the tool makes a joint-pair dimension with `dimMode: 'auto'` before its mode is known; ConstraintManager.createConstraint's rank test (engine.isDistanceRedundant) reads 'auto' as ALIGNED, finds it determined and marks it `drivenReason: redundant`; while the label is placed, #core/dim-label.js updateConstraintOffset kept that birth decision in every mode (`upstream = c.__newlyPlaced === true ? !!c.drivenReason : ...`, task 1019 R1-04).
- **Fix:** the placement judges the rank test in the mode under the pointer: isDimensionDetermined moved to the leaf `#core/dimension-determined.js` (with the two reference reasons; re-exported from #core/dimension-seams.js, its callers unchanged), read by dim-label.js; the birth's `redundant` / `edge` reasons are replaced by this mode's answer, every other upstream reason is kept. After: `D driving aligned, then horizontal [clicks] | ... new: distance/horizontal driving` (`.evidence/1067/probe-after2.txt`).
- **Task id(s):** `1067`
- **Fix merge sha:** pending (branch `agents/dim-rule-1067`)
- **Guarding test file(s):** `tests/dimension-held-by-1067-node.test.js` (D by clicks and by selection; D' a horizontal the sketch determines stays a reference)
- **Status:** fixed
- **Family:** `solver`
- **History:** found in task `1067` -> fixed in task `1067`.

### BUG-640
- **Date / turn:** 2026-11-29 (task `1070`)
- **Reported by:** the advisor's merge gates (tests/shaperhub-remember-886-live.test.js, phone phase: intermittent in tasks `1004` / `1033`, then 5/5 alone on origin/main b032f5e2)
- **App(s) & host:** Shaper (website; Sync to ShaperHub + Autosend, task 884 / 886)
- **Report:** after a Send from the Sync dialog and a reload, Generate did not replace the file on ShaperHub: the status line said "Exported 1 cut → shaper-export.svg. Drop it into ShaperHub (My Files) to sync with Origin." (decision 'no-target').
- **What was wrong:** the design's ShaperHub target (`hubTargets`, kept with the design: shaper-doc.js captureShaperDoc) was set in page memory by the send, but was not yet in the open-tabs working buffer when the page reloaded, so the reloaded design had no target. Probe (`.evidence/1070/probe-before-fix.txt`): `PROBE phone before reload {... "mem":{"all":{"filename":"shaper-export.svg","remotePath":"/"}} ... "tabs":[{... "designId":null,"shapes":null}]}` (no `hub` in the buffer), then `PROBE phone after reload {... "mem":{} ...}`; with a 1.7 s wait first, the buffer held it and the Autosend ran.
- **Cause:** apps/shaper/src/shaper-app.js sendToShaperHub (the line after the sends, was `if (fusionUi) fusionUi.notifyProjectChanged(); // ... (the website's document is saved by its autosave)`) left the save to the document buffer's autosave tick (packages/ui/document-buffer-core.js `setInterval(poll, pollMs)`, 1500 ms). A target is no edit (no undo step), so the buffer's immediate edit save (start: the history listener -> saveWorkingBuffer) never sees it; the page-hide save (flushAll) is an IndexedDB write the leaving page does not finish. A reload or a closed tab within ~1.5 s of the send's answer lost the target. The test reloads ~1.2 s after the answer (the dialog's close timer), so it passed or failed by where the tick fell (the phase of the interval, set by the page's load time): green in some gates, red 5/5 alone on this machine today.
- **Fix:** the same line saves the website's document at once after the sends (`docBuffer.flush()`, its failure logged through dbg.warn), as the Fusion design's project already was (notifyProjectChanged). After: `PROBE phone after send {... "hub":{"all":{"filename":"shaper-export.svg","remotePath":"/"}} ...}` right after the send (`.evidence/1070/probe-after-fix.txt`).
- **Task id(s):** `1070`
- **Fix merge sha:** pending (branch `agents/shaper-autosend-1070`)
- **Guarding test file(s):** `tests/shaperhub-remember-886-live.test.js` (desktop + phone: the reload comes ~1.2 s after the send, inside one autosave tick; a node test cannot reach sendToShaperHub, which runs only in the page with the dialog)
- **Status:** fixed
- **Family:** `storage-lifecycle`
- **History:** intermittent in gates `1004`, `1033` -> 5/5 red alone on b032f5e2 -> fixed in task `1070`.

### BUG-650
- **Date / turn:** 2026-11-29 (task `1071`)
- **Reported by:** task `1071` (`.evidence/1071/overlay-dump.mjs` on the code before the task, `.evidence/1071/overlay-before.txt`; live: `.evidence/1071/overlay-before.png`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter (the shared Design canvas's debug overlay: SHOW_DEBUG_OVERLAY + SHOW_FREEDOM)
- **Report:** a horizontal line from the origin: its free end `p (V) d1 [Y]` (Y locked) got the whiskers `["30,2,30,12","30,-2,30,-12"]`: VERTICAL, across the axis it cannot move on; a vertical line's free end `[X]`: `["2,30,12,30","-2,30,-12,30"]`, horizontal.
- **What was wrong:** the freedom whiskers of a joint with one degree of freedom showed the locked direction, not the free one.
- **Cause:** `packages/ui/svg-renderer.js` (the debug overlay) took `lockedAxisX` (X locked) as the direction of motion `{ x: 1, y: 0 }` (and `lockedAxisY` as `{ x: 0, y: 1 }`).
- **Fix:** the overlay reads the ENGINE's one direction of a freedom-1 joint (`#core/constraint-status.js freedomDir`, from `NewtonSolver.jointFreedom`'s `dir`), with the status heuristic retired (docs/CONSTRAINT-REGISTRY-1056.md 14b). After: `["32,0,42,0","28,0,18,0"]` (`.evidence/1071/overlay-after.txt`).
- **Task id(s):** `1071`
- **Fix merge sha:** pending (branch `agents/ctype-registry-1071`)
- **Guarding test file(s):** `tests/status-engine-1071-node.test.js` (B: an H line's / a V line's free end)
- **Status:** fixed
- **Family:** `solver`
- **History:** found and fixed in task `1071`.

### BUG-651
- **Date / turn:** 2026-11-29 (task `1071`; found, not fixed)
- **Reported by:** task `1071`'s live check of the debug overlay (`.evidence/1071/overlay-live.mjs`, `.evidence/1071/overlay-after.png`)
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter (the debug overlay with SHOW_FREEDOM: the `(V)` / `(I)` mark of a joint's label)
- **Report:** the Shaper Design canvas cleared, then a line `LH` from the origin to `P` added: the overlay labels read `j_origin (I) F d0 [XY]` and `P (I) d1 [Y]` though both are the line's ends (a run on the old code drew `(V)`: its first frame came after the line was added).
- **What was wrong:** the vertex mark keeps the answer of the first frame drawn for the sketch's shape list.
- **Cause:** `packages/core/joints.js computeTrueVertexSet` caches its answer in a WeakMap keyed by the shapes ARRAY, which the app mutates in place (`state.shapes.push`), so the cache never sees a new shape (by reading; not changed in task 1071, not named by it).
- **Task id(s):** `1071` (found)
- **Fix merge sha:** open
- **Guarding test file(s):** none yet
- **Status:** open
- **Family:** `solver`
- **History:** found in task `1071`.

### BUG-690
- **Date / turn:** 2026-11-30 (task `1076`; found, not fixed)
- **Reported by:** task `1076` (Roughing / Contour bug hunt)
- **App(s) & host:** Shaper (Roughing / Contour, a part with levels: an STL relief, a Fusion payload's `levels`)
- **Report:** `tests/rough-contour-hunt-1076-node.test.js`: two 10 x 10 blocks 2 mm apart on a plate (`PARTS.closeBlocks`): the Contour's file (every pass read as an end mill, exact offsets) cuts 6.000 mm past the surface over 20.40 mm²; the relief terrain (`tests/fixtures/relief-terrain-889.js`) 0.620 mm over 131.67 mm² at (97.95, -37.75); the wave (`tests/fixtures/wave-relief.js`) 0.274 mm over 1.03 mm² (a small corner island at 9 mm). Live: `.evidence/1076/closeBlocks-contour-end-top-bug690.png`.
- **What was wrong:** A Contour's Outside pass round one island of a level runs its bit (a 3.175 mm wide band) over a NEIGHBOURING island of the same level when the two are closer than the bit: it cuts into the other island's wall, down to the level's depth (6 mm into the blocks' facing walls, 0.62 mm into the terrain's second peak).
- **Cause:** `packages/core/stepped-cut.js` levelContourCut (lines 955-967): each loop's centre path is that loop offset ALONE (offsetPolygonRound(polygon, side * (r + off))); levelsContour (861-884) never offsets the level's material as a whole, so the bit is not kept off the other loops of the level (likely cause, by reading; the measure is the node test).
- **Fix (task 1082):** ONE placement rule for every bit (`packages/core/stepped-cut.js` levelsContour / contourSeeds / bridgesOf, the header THE CONTOUR'S PLACEMENT): a level's forbidden centre region is made from ALL the level's material together, and the lines written are joined where the Origin's one-line-at-a-time offset would overlap: two loops bordering the same free space nearer than 2 (r + offset) get a 0.01 mm BRIDGE between their nearest points, so the Origin offsets them as one line. A flat end mill's passes are otherwise the lines of before (check `d`: on every 1076 part the new centre paths lie within 0.0097 mm of the old; the old centre points that are gone are within r of the material: closeBlocks 24 + 7 at a bridge (0.000 mm more wood), terrain 315 + 1, wave 251 + 10 (with task 1083's 6 mm level back)). Measured after: closeBlocks / terrain / wave Contour `worst 0.000 mm over 0.00 mm²` (`.evidence/1082/node-B.txt`).
- **Task id(s):** `1076` (found), `1082` (fixed)
- **Fix merge sha:** open (branch `agents/contour-fix-1082`, merged by the advisor)
- **Guarding test file(s):** `tests/rough-contour-hunt-1076-node.test.js` + `tests/rough-contour-hunt-1076-b-node.test.js` (helper `tests/helpers/rough-contour-hunt-node.js`): `closeBlocks / terrain / wave contour: a no cut past the surface (file)` pass (KNOWN rows deleted); `<part> contour endmill: d the paths of before 1082`
- **Status:** fixed (task 1082)
- **Family:** `toolpath-geometry`
- **History:** found in task `1076` (owner 2026-11-30: "make more tests with roughing and contour, find bugs, send me screenshots of sim"). Task `1083` (fixing BUG-692, not this one): with the wave's 6 mm section back, its worst is 0.367 mm over 171.22 mm² at (14.15, -18.95): the 6 mm Outside pass of one island (element 181) over the loop of another island of that level (element 182) (`.evidence/1083/probe-wave6.mjs`); still open.

### BUG-691
- **Date / turn:** 2026-11-30 (task `1076`; found) -> fixed in task `1083`
- **Reported by:** task `1076` (Roughing / Contour bug hunt)
- **App(s) & host:** Shaper (Roughing, Layout Terraces, a part with levels)
- **Report:** `tests/rough-contour-hunt-1076-node.test.js` `holeThrough roughing terraces: bit room`: the 120 x 80 block with a d12 through hole (`M.blockPocketHole`), Roughing Terraces, ¼″ bit, allowance 0.5: the level-8 path of the vertical pocket writes a SECOND pocket element, a crescent 94.5..97.42 x -44.88..-35.13 (20.07 mm²) inside the through hole, where the bit has no room (no centre path). `.evidence/1076/probe-hole4.mjs` replays the spill. The wave: 19 such elements, the terrain 5.
- **What was wrong:** A Terraces path's pocket element reaches into ANOTHER area of the level (here the through hole, at the pocket's 8 mm), as a crescent narrower than the bit: a written element the Origin cannot cut, in the wrong area.
- **Cause:** `packages/core/stepped-cut.js` levelsRoughing (lines 836-838): the spill `intersectRegions(offsetRegions(missed, 2 * (r + m)), R[k])` is clipped to the WHOLE removal R_k (every connected piece of it, so a piece of another area within 2 (r + m) = 9.5 mm is taken), and `missed` = the piece minus `pocketClears(base)` at the 0.1 mm drawing tolerance keeps the round trip's sliver frame along EVERY edge of the piece (10.15 mm², one region), so the spill runs all round the piece, not only where the bit cannot reach. Measured in task `1083` (`.evidence/1083/probe-hole-missed.mjs`): the level-8 piece's `missed` (10.15 mm², one region) is the pocket's four sharp CORNERS the bit cannot reach (10.02 mm² in 4 pieces survive an opening at the drawing tolerance) joined by 0.13 mm² of round-trip strips: the corners' spill, clipped to the whole R_k, carried the crescent into the hole; the strips are not the cause (they make the spill run round the piece inside its own area, wood a deeper terrace has anyway: not changed, it would change every terrace part's file).
- **Fix:** `packages/core/stepped-cut.js` levelsRoughing: a terrace piece's spill (2) keeps only its regions in the piece's own AREA (`inAreaOf`: the connected piece of R_k the piece lies in; each region of a clip to R_k lies in one such piece, so this is the spill clipped to the area, and the file is byte for byte the same wherever no spill region was elsewhere); (1) never leaves the area (the piece lies m inside R_k). `.evidence/1083/probe-spill.mjs` (15 parts): written paths reaching another area of their level 0 on every part (the old rule's spill reached one on holeThrough 1, wave 14, terrain 2, the owner's panel 8); levelsRoughing's paths unchanged (md5) on the 11 parts with none; the exports (`.evidence/1083/md5-exports.mjs`) changed only for holeThrough Terraces, terrain Terraces and the wave. `tests/boundary-810-node.test.js`'s goldens block/terraces14, block/minw, block/contour (1/4 in bit) = the old files minus the 8 mm crescent (`.evidence/1083/block-before-after.txt`).
- **Task id(s):** `1076` (found), `1083` (fixed)
- **Fix merge sha:** pending (branch `agents/rough-fix-1083`)
- **Guarding test file(s):** `tests/rough-contour-hunt-1076-b-node.test.js` (`holeThrough roughing terraces: bit room (every element)`: a passing row since task 1083; the wave's and the terrain's Terraces rows are BUG-694's after this fix)
- **Status:** fixed
- **Family:** `toolpath-geometry`
- **History:** found in task `1076` (owner 2026-11-30: "make more tests with roughing and contour, find bugs, send me screenshots of sim") -> fixed in task `1083` (owner 2026-11-30: "yes fix").

### BUG-692
- **Date / turn:** 2026-11-30 (task `1076`; found) -> fixed in task `1083`
- **Reported by:** task `1076` (Roughing / Contour bug hunt)
- **App(s) & host:** Shaper (Open STL relief: Roughing and Contour)
- **Report:** `tests/rough-contour-hunt-1076-node.test.js`: the wave relief (`waveRelief({ n: 60 })`): no section at 6 mm (its nearest 5.996326, a flat triangle's height); the Contour has no pass at 6.0 (5.75 then 6.25); Roughing at 6 mm (both layouts) is cut at the 6.25 mm section's outline, leaving 241-242 mm² a whole 1 mm step higher than a pocket at 6 reaches (the missed-band check, on the mesh's own model).
- **What was wrong:** A flat face of the mesh lying within the slicer's 0.01 mm snap ABOVE a step depth replaces that step's section (5.996 instead of 6.000); a Roughing / Contour level at 6 then reads the NEXT deeper section (6.25): the Contour skips the level, the Roughing leaves a band.
- **Cause:** `packages/core/stl-slice.js` sliceStl's merge of level heights closer than `STL_SLICE.zSnapMm` (`if (prev.z - z < STL_SLICE.zSnapMm) { if (flat.has(z) && !prev.top) prev.z = z; continue; }`): the heights run top down, so a step BELOW a flat face within the snap was dropped (only a flat face moved the plane), leaving the level at the flat face's 5.996326, ABOVE the step; `packages/core/stepped-cut.js` sectionAt reads the first section at or below a cut's depth (correct for exact levels: its material holds everything above the depth), so it passed over 5.996326 to 6.25. Proof (task 1083, `.evidence/1083/probe-slicer-before.txt` / `-after.txt`): of 15 parts (the hunt's 12 + pyramid + the owner's panel) only the wave lacked a step section (`missing step: 6(5.996326)`); the section at 6 now holds 6918.316 mm² of material against 6902.790 at 5.996326 (the surface between 5.986 and 5.990 mm deep, within the snap) and 7600.133 at 6.25. Fixed in the slicer, not in sectionAt: reading a SHALLOWER section would let every cut (a Fusion payload's exact levels too) cut up to the snap into the part.
- **Fix:** `packages/core/stl-slice.js` sliceStl: heights closer than `zSnapMm` are ONE level at the DEEPEST of them (`if (!prev.top) prev.z = z`, any candidate, not only a flat face), so every step depth has a section at or just below it; a flat face within the snap above the plane is still not in that level's material (a level = the area more than zSnapMm above its height). Only the wave's levels changed among the 15 parts probed (levels md5 `03acb3fd81` -> `ca25afa16f`; every other part's the same).
- **Task id(s):** `1076` (found), `1083` (fixed)
- **Fix merge sha:** pending (branch `agents/rough-fix-1083`)
- **Guarding test file(s):** `tests/rough-contour-hunt-1076-b-node.test.js` (`wave slicer: c a section at every step depth`, `wave roughing terraces: b no missed band`, `wave roughing nested: b no missed band`: passing rows since task 1083)
- **Status:** fixed
- **Family:** `stl-relief`
- **History:** found in task `1076` (owner 2026-11-30: "make more tests with roughing and contour, find bugs, send me screenshots of sim") -> fixed in task `1083` (owner 2026-11-30: "yes fix").

### BUG-693
- **Date / turn:** 2026-11-30 (task `1076`; found) -> fixed in task `1083`
- **Reported by:** task `1076` (Roughing / Contour bug hunt)
- **App(s) & host:** Shaper (Export simulation label of Roughing / Contour levels)
- **Report:** `tests/rough-contour-hunt-1076-node.test.js`: the dome, Roughing Terraces, allowance 0.5: 19 levels written, labelled `of 20` (level 19 has no path); the dome with Top 3 / Bottom 10 / Floor allowance 0.5: Roughing 7 levels labelled `4/10 .. 10/10`, Contour 26 labelled `13/38 .. 38/38`; the Fusion slope `x2-outline-chamfer-top-bottom` Contour (Walls: Sloped only): 7 levels labelled `of 8`. Live: `tests/rough-contour-sim-1076-dome-live.test.js` reads the label going `level 18 of 20` -> `level 20 of 20`; `.evidence/1076/dome-roughing-label-bug693.png`.
- **What was wrong:** The simulation's `level k of N` (the preview copy's `data-step`) numbers levels the file does not have: a level with no path, the levels a Top height drops and the own-wall level Sloped only drops all still count in N (and k skips them).
- **Cause:** `packages/core/stepped-cut.js` deriveLevelsCutsTo (lines 1011 / 1015: `count: T.steps.length` / `R.steps.length`, `index: p.level`) numbers the levels before deriveLevelsCuts (line 990) drops the band's top levels and ownWallSkipped (997-1002) the own wall; levelsRoughing's steps (844) keep a level whose pieces were all filtered.
- **Fix:** `packages/core/stepped-cut.js` deriveLevelsCuts: ONE numbering, `numberWrittenLevels`, after every rule that drops a level (the heights' top, Sloped only's own wall, the bit room of BUG-694, a level whose pieces were all filtered): N = the distinct levels the cuts write, k = the level's rank among them, shallow to deep; the exporter's `data-step` (`#core/shaper-export.js`, the only reader of `terrace.index` / `count`) reads it unchanged. After (`tests/rough-contour-hunt-1076-node.test.js`, verbatim): `dome roughing terraces: g labels number the file's levels  19 levels written, labelled of 19`; `dome heights 3..10: ...  7 levels written, labelled of 7; 26 levels written, labelled of 26`; `x2 slope contour (Sloped only): ...  7 levels written, labelled of 7`. The downloaded file is unchanged by it (only the preview copy's labels: `.evidence/1083/md5-exports.mjs`, the dome's file md5 the same).
- **Task 1143:** the relief Roughing is cut on its height grid (#core/relief-rough.js): the dome writes 18 levels (1..17 and 20), still numbered by numberWrittenLevels (`18 levels written, labelled of 18`); the live label tests read `of 18`.
- **Task id(s):** `1076` (found), `1083` (fixed)
- **Fix merge sha:** pending (branch `agents/rough-fix-1083`)
- **Guarding test file(s):** `tests/rough-contour-hunt-1076-node.test.js` (`dome roughing terraces`, `dome heights 3..10`, `x2 slope contour (Sloped only)`: `g labels number the file's levels`, passing rows since task 1083); `tests/rough-contour-sim-1076-dome-live.test.js` (the label read live)
- **Status:** fixed
- **Family:** `notice-wording`
- **History:** found in task `1076` (owner 2026-11-30: "make more tests with roughing and contour, find bugs, send me screenshots of sim") -> fixed in task `1083` (owner 2026-11-30: "yes fix").

### BUG-694
- **Date / turn:** 2026-11-30 (task `1076`; found) -> fixed in task `1083`
- **Reported by:** task `1076` (Roughing / Contour bug hunt)
- **App(s) & host:** Shaper (Roughing / Contour, a part with levels)
- **Report:** `tests/rough-contour-hunt-1076-node.test.js` `bit room`: the terrain: Roughing Nested 3 of 26 elements and the Contour 2 of 218 leave the bit no room (no centre path); the owner's panel (task 1076 evidence run, untracked `.evidence/1076/probe-order.mjs panel`): Terraces 36 of 57, Nested 15 of 33, Contour 44 of 226.
- **What was wrong:** Roughing writes pocket elements narrower than the bit (a valley piece of R_k) and the Contour writes Inside passes round holes smaller than the bit: elements in the file the Origin cannot cut.
- **Cause:** `packages/core/stepped-cut.js` levelsRoughing (line 830: a piece is dropped only as a sliver or as thinner than the 0.1 mm drawing tolerance) and levelsContour (873-879: every loop is a path), by reading.
- **Fix:** `packages/core/stepped-cut.js` THE BIT ROOM rule, declared once: `bitHasRoom(cut)` = the element kept back by what the ORIGIN keeps the bit back from it (the bit radius + the user's offset + a pocket's automatic offset, `LEVELS.pocketKeepBackBits`) is not empty (no bit: nothing to measure); each level element carries it as `room` (levelPocketCut: its region kept back so, NOT from the record's `autoOffset`, which only the app's effective record carries: the export's record has none, so a rule read off the drawn `centers` kept in the FILE elements the app dropped, `.evidence/1083/probe-autooffset.mjs`: `export written cut rec.autoOffset = undefined`, `effectiveCutRecord autoOffset = 1.5875`; levelContourCut: its centre path); deriveLevelsCuts applies it to every Roughing / Contour element made from levels (path 1), where they are written, before the numbering (BUG-693). Terraces' Min terrace width stays the user's own rule (levelsRoughing). The Contour's element is filtered by its own `centers`, so task `1082`'s Contour placement (levelContourCut) is read by the same rule, not a copy. Each element's centre geometry is made once per source and keep-back (`centresOnce`: the rule reads it on every derivation, an export too; without it a terrain Roughing's deriveCuts went 0.5 -> 139.5 ms, `.evidence/1083/bench-room.mjs`). After: the terrain Terraces 0 of 67, Nested 0 of 23, Contour 0 of 216 roomless (`tests/rough-contour-hunt-1076-b-node.test.js`); the owner's panel (`.evidence/1083/probe-order-panel-before.txt` / `-after.txt`): Terraces 57 elements (36 roomless) -> 21 (0), Nested 33 (15) -> 18 (0), Contour 226 (44) -> 182 (0); the wood cut is the same (a roomless element cuts nothing: the panel's and the terrain's Terraces-vs-Nested wood 20.7 / 26.4 mm² before, 20.2 / 26.3 after, every missed-band check of the hunt passing). Path 2 / 3 (a slope's stepped engine, a drawn region) carry no centre path in their cuts (the profile model's footprint): not covered here.
- **Task 1082:** the Contour's placement (`levelsContour`) writes no hole whose bit centre has no room (`roomlessOf`: its forbidden region covers it), before this rule reads it.
- **Task id(s):** `1076` (found), `1083` (fixed), `1082` (the Contour's placement)
- **Fix merge sha:** pending (branch `agents/rough-fix-1083`)
- **Guarding test file(s):** `tests/rough-contour-hunt-1076-b-node.test.js` (`wave roughing terraces`, `terrain roughing terraces`, `terrain roughing nested`, `terrain contour`: `bit room (every element)`, passing rows since task 1083)
- **Status:** fixed
- **Family:** `toolpath-geometry`
- **History:** found in task `1076` (owner 2026-11-30: "make more tests with roughing and contour, find bugs, send me screenshots of sim") -> fixed in task `1083` (owner 2026-11-30: "yes fix").

### BUG-695
- **Date / turn:** 2026-11-30 (task `1076`; found, not fixed)
- **Reported by:** task `1076` (Roughing / Contour bug hunt)
- **App(s) & host:** Shaper (Contour with a ball nose: the default ⅛″ ball nose)
- **Report:** `tests/rough-contour-hunt-1076-node.test.js` `contour ballnose: g finish`: the dome, wood left on the part after Roughing + Contour (the Review's / the simulation's carve, which models the ball): ball nose median 0.853 mm / 95 % 1.296 mm, end mill 0.07 / 0.207; the cone 0.755 / 0.793 vs 0.082 / 0.199. Analytic on the cone (37 degree wall): the ball centred r off the level's loop with its tip at the level misses the wall by 0.4 r = 0.64 mm, 0.79 mm vertically (measured 0.755-0.793).
- **What was wrong:** A Contour cut with a ball nose is placed as an end mill (tip at the level's depth, centre r off the level's outline), so the ball touches only vertical walls: on any sloped wall it leaves about 10 times the end mill's finish.
- **Cause:** `packages/core/stepped-cut.js` levelContourCut (955-967), the plain Outside / Inside offset the Origin applies: no ball compensation per level (the cutter shape is read only by the 3D Review, relief-model's shaped-cutter terraces).
- **Fix (task 1082):** the Contour places each bit by its own side profile (`packages/core/cutter-profile.js` cutterReach: the radius of the cutter's cross-section h above its tip, from cutterProfile): the centre at depth d stays out of the union of each section's material grown by the cutter's radius at (d - its depth), each line read a quarter of its band higher (`CONTOUR_PLACE.bandShare`: the most a ball's tip dips between two lines of a plane), a wall's band read at its top; the line written is the region whose offset by r covers that (shrunk where the bit is narrower, never losing a part thinner than that; grown for a tapered bit's cone). Measured after (merged with task 1083): cone ball nose left `0.046 / 0.083 mm` (median / 95 %) vs end mill `0.107 / 0.223`; dome `0.048 / 0.416` vs `0.105 / 0.249` (the 95 % is the ball's own fillet at the dome's foot); no cut past the surface on any 1076 part with the file carved by each bit's own shape (`tests/helpers/rough-contour-hunt.js fileCarveRaster`), also a 90 deg V-bit, a bowl and a tapered ball on the cone.
- **Task id(s):** `1076` (found), `1082` (fixed)
- **Fix merge sha:** open (branch `agents/contour-fix-1082`, merged by the advisor)
- **Guarding test file(s):** `tests/rough-contour-hunt-1076-node.test.js` + `tests/rough-contour-hunt-1076-b-node.test.js` (helper `tests/helpers/rough-contour-hunt-node.js`): `dome / cone contour ballnose: g finish within the end mill's scallop` pass (KNOWN rows deleted); `cone contour vbit90 / bowl / taperball: a no cut past the surface (file)`
- **Status:** fixed (task 1082)
- **Family:** `toolpath-geometry`
- **History:** found in task `1076` (owner 2026-11-30: "make more tests with roughing and contour, find bugs, send me screenshots of sim").

### BUG-696
- **Date / turn:** 2026-11-30 (task `1076`; found, not fixed)
- **Reported by:** task `1076` (Roughing / Contour bug hunt)
- **App(s) & host:** Shaper (Contour cutting order, a part with levels in several areas, Smoothing on: the Contour's default 0.05 mm)
- **Report:** `tests/rough-contour-hunt-1076-node.test.js` `twoIslands contour: f`: two domes R 12, 8 mm apart: 90 pairs where a deeper pass comes before a shallower pass over the same spot (e.g. element 46 at 11.5 mm before element 66 at 4 mm, 8.0 mm² shared). `.evidence/1076/probe-islands.mjs 0.05` (levelsContour on the same levels): with Smoothing 0.05 the order is `... 44:11.25/A 45:11.5/A 46:11.5/B 47:11.75/B 48:11.75/A 49:12/A 50:12/B 51:0.25/B ...`: island B's three deepest passes are cut in the middle of island A's run, before B's own shallow passes; with Smoothing 0 the order is A 0.25..12 then B 0.25..12 (correct). The simulation's last label reads `level 45 of 48` (B's 11.25 pass is the file's last element); `.evidence/1076/twoIslands-contour-mid-top-bug696.png`.
- **What was wrong:** With Smoothing on, a Contour pass can be put in the WRONG area: island B's deepest passes are cut while island A is being cut, so B's deep passes come before B's shallow passes above them (the owner's depth-first per area rule broken).
- **Cause:** `packages/core/stepped-cut.js` depthFirstPerArea / areaOfBox (lines 650-656): a pass goes to the smallest area box that holds its box within 1e-3 mm, else to area 0 (the first); the area boxes are the UNSMOOTHED deepest material's (levelsContour line 880) while the passes are the smoothed loops, which stray up to the tolerance outside it, so a smoothed base loop is in no box and falls to area 0.
- **Fix (task 1082):** levelsContour's areas are the deepest level's WRITTEN outer loops (the same loops, smoothed, the passes are; a level's smoothed region nests in the next deeper one's), not the unsmoothed material: every pass is inside its own area's box. depthFirstPerArea / areaOfBox (shared with Roughing) unchanged. Before / after (`.evidence/1082/before-after.txt`, Smoothing 0.05): `45:11.5/A 46:11.5/B 47:11.75/B 48:11.75/A ... last: 95:11.25/B` -> `46:11.75/A 47:12/A 48:0.25/B 49:0.5/B ... last: 95:12/B`.
- **Task id(s):** `1076` (found), `1082` (fixed)
- **Fix merge sha:** open (branch `agents/contour-fix-1082`, merged by the advisor)
- **Guarding test file(s):** `tests/rough-contour-hunt-1076-node.test.js` + `tests/rough-contour-hunt-1076-b-node.test.js` (helper `tests/helpers/rough-contour-hunt-node.js`): `twoIslands contour: f never deeper before shallower over a spot` passes (KNOWN row deleted); `tests/rough-contour-sim-1076-islands-live.test.js` (the run ends `level 48 of 48`)
- **Status:** fixed (task 1082)
- **Family:** `toolpath-geometry`
- **History:** found in task `1076` (owner 2026-11-30: "make more tests with roughing and contour, find bugs, send me screenshots of sim"); first read as a conflict of two order rules, then traced to the area assignment (probe-islands.mjs, Smoothing 0 vs 0.05).

### BUG-770
- **Date / turn:** 2026-11-30 (task `1082`)
- **Reported by:** advisor ruling for the owner (task 1082: Smoothing never past the surface), from task `1076`'s evidence
- **App(s) & host:** Shaper (Contour Smoothing, a part with levels)
- **Report:** the dome (PARTS.dome), Contour Smoothing 0.5: before 1082 `past the surface worst 2.200 mm over 87.77 mm²` (end mill), `0.809 mm over 0.12 mm²` (ball nose) (`.evidence/1082/before-after.txt`, the file carved by each bit's own shape); task 1076 measured 0.262 mm over 49.67 mm² with the ball read as an end mill.
- **What was wrong:** a Contour's smoothed curve strays up to the tolerance to EITHER side of the level's outline, so the Origin's offset of it puts the bit up to that much into the design.
- **Cause:** `packages/core/level-smooth.js` fits symmetrically (its header: the fit is SYMMETRIC), and `packages/core/stepped-cut.js` smoothedSections fitted the material's own outline.
- **Fix:** the Contour's smoothing is ONE-SIDED (`stepped-cut.js` smoothedLevels): each level's region is grown by `LEVEL_SMOOTH.contourGrowShare` (0.6) of the tolerance and fitted within the rest (the curve 0.3 to 0.9 of the tolerance off the outline), then nested in the next deeper level's (which holds it): the curve stays between the outline and the tolerance off it, on the wood-free side. Roughing's Smoothing stays symmetric (its allowance takes it). After: `0.000 mm` at Smoothing 0.5 for both bits.
- **Task id(s):** `1082`
- **Fix merge sha:** open (branch `agents/contour-fix-1082`, merged by the advisor)
- **Guarding test file(s):** `tests/rough-contour-hunt-1076-node.test.js`: `dome smoothing 0.5 contour ballnose / endmill: e no cut past the surface`
- **Status:** fixed (task 1082)
- **Family:** `toolpath-geometry`
- **History:** found and fixed in task `1082`.

### BUG-771
- **Date / turn:** 2026-11-30 (task `1082`; found, not fixed: outside its scope)
- **Reported by:** task `1082` (the placement rule's paths that keep today's rule)
- **App(s) & host:** Shaper (Contour of a DRAWN shape or of a Fusion slope-ring region: paths 3 and 2 of #core/stepped-cut.js deriveLevelsCutsTo)
- **Report:** a tapered end mill (tip 1 mm, 10 deg per side, shank 3.175 mm) is offset by its TIP radius (0.5 mm) from the line; its cone is `0.853` mm in radius 2 mm above the tip and `1.382` mm 5 mm above it (`.evidence/1082/taper-drawn.txt`, cutterReach), so a 5 mm deep Contour of a drawn circle (a vertical wall) cuts up to 0.88 mm into the wall at its top. A ball nose / V-bit / bowl stays inside its end mill cylinder of radius r there, so those bits are gouge-free on paths 2 and 3.
- **What was wrong:** only a part with LEVELS is placed by the bit's own profile (task 1082); a drawn shape (path 3: the plain Outside / Inside / On line cut at its depth) and a slope-ring region (path 2: the stepped engine) keep the plain offset by r, which a tapered bit's cone outgrows on any wall steeper than its taper.
- **Cause:** `packages/core/stepped-cut.js` deriveLevelsCutsTo paths 2 / 3 (deriveCuts / deriveProfileCuts: the offset by toolDia / 2 + offset) read no cutter profile.
- **Task id(s):** `1082` (found)
- **Owner ruling (2026-12-03, advisor turn 4348):** "Tapered, by its tip": a tapered end mill stays placed by its TIP radius on paths 2 and 3 (today's rule, the same as the Origin's offset by the bit size the user enters); the cone reaching into a steep wall's top is the user's call. No code change.
- **Fix merge sha:** none (kept by owner ruling)
- **Guarding test file(s):** none yet
- **Status:** closed: kept by owner ruling
- **Family:** `toolpath-geometry`
- **History:** found in task `1082` (the task asked which paths keep today's rule and whether they stay gouge-free); closed 2026-12-03 by the owner's ruling (placed by its tip).

### BUG-772
- **Date / turn:** 2026-12-01 (task `1082`; found and fixed)
- **Reported by:** task `1082` (a speed experiment's comparison with the exact rule showed an unjoined loop; advisor ruling: fix at the cause)
- **App(s) & host:** Shaper (Contour of a part with levels)
- **Report:** `tests/contour-touch-bridge-1082-node.test.js`, a level with two islands touching at ONE point (two squares corner to corner; a triangle's tip on a square's edge): before the fix `the level writes ONE loop (the touching islands joined), got outer 4, outer 4` (`.evidence/1082/touch-before.txt`).
- **What was wrong:** two loops of a level that touch were not joined: each was written as its own Outside pass, and the Origin, offsetting each on its own, ran the bit over the other island.
- **Cause:** `packages/core/stepped-cut.js` strip (task 1082's bridges): the bridge between the two loops' nearest points runs along them; touching loops have no length between them, so the strip had no direction and no area, and the union left the loops two.
- **Fix:** strip: nearest points nearer than the bridge width get a square 2 x bridgeMm wide over the point (it overlaps both loops: the union joins them). After: `one loop, the centre at least 1.5870 mm off the material` for both parts and both bits (`.evidence/1082/touch-after.txt`); the 1076 hunt's check lines unchanged (md5 f2c2bd7d / 1997e777: the touch case does not occur there); it DOES occur in 3 corpus cases (level-smooth-809-node__0004, __0005, matrix__relief-dome-contourWallsAll: dome Contours with Smoothing, whose file and preview change: rebased by name, rebased['1082']).
- **Task id(s):** `1082`
- **Fix merge sha:** open (branch `agents/contour-fix-1082`, merged by the advisor)
- **Guarding test file(s):** `tests/contour-touch-bridge-1082-node.test.js`
- **Status:** fixed (task 1082)
- **Family:** `toolpath-geometry`
- **History:** found and fixed in task `1082`.

### BUG-750
- **Date / turn:** 2026-11-30 (task `1080`)
- **Reported by:** the owner, two screenshots from his phone (Chrome, about 390 wide, an STL open: `.evidence/1080/phone-bit-list.png`, `.evidence/1080/phone-mesh-card.png`); reproduced headless at 390x844 and 360x780 touch (`.evidence/1080/before-390x844-A-bitlist.png`, `before-360x780-A-bitlist.png`, `before-*-B-meshcard.png`)
- **App(s) & host:** Shaper, Prepare, phone layout (the narrow `(max-width: 640px)` layout and a phone turned, the short landscape viewport)
- **Report:** the Roughing card's bit list ran under the Operations sheet (its last rows cut off) and, at 360 wide, under the import notice (its first row hidden); the Operations sheet covered the lower half of the screen over the card; with the Mesh (STL) card open the operation card was pushed under the sheet (390 portrait) or squeezed to a 32 px sliver (844x390 turned).
- **What was wrong:** the three Prepare panels (the Operations sheet, the open operation's card, the Mesh card) were open together on a screen with room for one, and a card's menu was drawn under the sheet (z 7) and the notice (z 6, later in the page) because the card column was z 6.
- **Cause:** each panel folded on its own (apps/shaper/src/disclosure.js: the sheet and the Mesh card; the operation card did not fold at all) and nothing declared that a phone has room for one of them; the stacking order put the card column (and so its menus) under the sheet and the notice (apps/shaper/index.html `#prepare-panel` z 6, `#prepare-ops` z 7, `#prepare-notice` after the panel in the page).
- **Fix:** ONE phone rule, declared once in disclosure.js: the disclosures inside apps/shaper/index.html's `[data-fold-one]` (the Prepare view) are open one at a time while `ONE_OPEN_QUERY` matches (`(max-width: 640px)` or `#ui/short-viewport.js` SHORT_VIEWPORT_QUERY): opening one folds the others (the sheet to its bar, the Mesh card to its header, the operation card to its title: its title is now its fold, `phoneOnly`, a plain title on a wider screen); an operation opening in the card opens it. While the rule is in force the view carries `data-fold-one="on"` and the card column is the view's top layer (`#view-prepare[data-fold-one="on"] #prepare-panel { z-index: 8 }`) and, in a column too short for both cards (a phone turned), a folded card keeps its title's height while the open Mesh card scrolls its rows. Desktop and tablet unchanged (geometry identical; the 768x1024 tablet shots byte-identical).
- **Task id(s):** `1080`
- **Fix merge sha:** pending (branch `agents/phone-prepare-1080`)
- **Guarding test file(s):** `tests/prepare-phone-fold-1080-live.test.js` (390x844, 360x780, 844x390 touch: which panel is open, the three rects never intersect, the bit list inside the viewport with every row on top, the canvas on at least 25 % of the view; desktop 1280x800 unchanged)
- **Status:** fixed
- **Family:** `layout-overlap`
- **History:** found and fixed in task `1080`.

### BUG-751
- **Date / turn:** 2026-11-30 (task `1080`; found, not fixed); fixed 2026-12-02 (task `1098`)
- **Reported by:** task `1080`'s landscape reproduction (`.evidence/1080/before-844x390-A-bitlist.png`, `after-844x390-A-bitlist.png`)
- **App(s) & host:** Shaper, Prepare, a phone turned (844x390, the short landscape viewport); also a short desktop window (1280x500, the Mesh card folded)
- **Report:** an operation's card open on a phone held sideways shows its title, type, tabs, notes and the Preview / Cancel / OK bar but NONE of its rows (the bit row's centre is off the card: `elementFromPoint` finds nothing there), and the action bar runs past the card's bottom edge.
- **What was wrong:** the card's fixed parts are taller than its column on a 390 px tall screen, so its scrolling rows get no room.
- **Cause:** measured in task `1098` (`tests/landscape-card-1098-live.test.js`, before the fix): apps/shaper/index.html `#prepare-panel .cut-rows` (min-height 0) was the only part of the card that shrinks. At 844x390 the card's column under the folded Mesh card is 275 px (103..378); its fixed parts: padding 32, title row 44 (Duplicate, touch), type field 55, tabs 44 (-4 margin), note area 46.2 (4.2em), action bar 44, five 12 px gaps = 321 px, so the rows got 0 px and the bar ended at 408 (card bottom 378). Even with the note area gone the fixed parts that hold 44 px touch targets plus the padding and gaps are 263 px: no shrinking of the fixed parts can give a row room. 1280x500 with the Mesh card folded: column 299 px, fixed parts 290 px (mouse sizes): rows 0, the bit row's centre on the card's padding.
- **Fix:** apps/shaper/index.html, TASK 742's block (the card's short-column rules): the rows shrink and scroll only down to one row's room (`min-height: 55px`, the type field's height); all under the title (`.cut-body`, was `display: contents`) is a column of its own that scrolls (no scrollbar) when the card is shorter than its fixed parts plus that row, the action bar pinned at its foot (`position: sticky; bottom: 0`, `scroll-padding-bottom: 56px` so a row scrolled to stops above it). The body's scroll box clips nothing that sticks out of its parts (advisor review): `padding: 12px 3px 0; margin: -12px -3px 0` gives room for the labels' 12 px touch target above them (`.cut-field-label::before`) and a 2 + 1 px focus ring, every part's box unchanged. A card with room is laid out as before: the rects of every type x tab card at 1280x800 and 390x844 are identical before and after (64 configurations, `.evidence/1098/layout-before.json` / `layout-after.json`). apps/shaper/src/cut-panel.js `openPop`: a popover's top is its row's place in the card as drawn (`getBoundingClientRect` difference; was offsetTop minus the rows' scroll), so it sits at its row whichever box scrolled.
- **Task id(s):** `1080` (found), `1098` (fixed)
- **Fix merge sha:** pending (branch `agents/landscape-card-1098`)
- **Guarding test file(s):** `tests/landscape-card-1098-live.test.js` (844x390 touch, 390x844 touch, 1280x800, 1280x500 Mesh folded: the card inside the view, the action bar inside the card, the Bit row's centre on the card in its rows, the bit list at its row, another bit tapped is the row's value, 44 px targets on touch, the 3-line note area where the card fits; 6 px above the cut-type label is the label and shows its tooltip, its focus ring inside the body's box)
- **Status:** fixed (task 1098)
- **Family:** `layout-overlap`
- **History:** found in task `1080`; fixed in task `1098`.

### BUG-900
- **Date / turn:** 2026-12-02 (task `1098`; found, not fixed: the Mesh card's rule, not the operation card's); fixed 2026-12-02 (task `1100`)
- **Reported by:** task `1098`'s measurement (`tests/landscape-card-1098-live.test.js`, the 1280x500 Mesh-open pass, measured only)
- **App(s) & host:** Shaper, Prepare, a short desktop window (1280x500), an STL open
- **Report:** with the Mesh card open (as it opens on a wide screen) the operation's card gets 47 px of the column (401..448): its title only; its type field, tabs, rows and OK / Cancel are below the window.
- **What was wrong:** the open Mesh card (300 px) never gives way on a wide screen.
- **Cause:** by reading: apps/shaper/index.html `#prepare-panel .stl-card { flex: 0 0 auto }`; only the phone rule (`#view-prepare[data-fold-one="on"] ... .stl-card[data-open="true"] { flex-shrink: 1; min-height: 0 }`, TASK 1080) lets the open Mesh card shrink and scroll its body. Folding the Mesh card (its header) leaves the card 299 px, where task 1098's fix gives its rows room. Measured in task `1100` (`tests/landscape-card-1098-live.test.js`, before the fix): the column 89..448 (359 px), the Mesh card 300 + its 12 px margin, the operation card 401..448 (47 px), its action bar at 462.8..496.8, outside it. A plain shrinking Mesh card (both cards sharing the shortfall in flex proportion) would also change 1280 x 800, where the operation card already shrinks its rows (347 px under the 300 px Mesh card).
- **Fix:** apps/shaper/index.html, TASK 1100 rule after the STL card's: while an operation card is open below it (`.stl-card[data-open="true"]:has(~ .cut-card:not([hidden]):not([data-open="false"]))`) the open Mesh card's `max-height` is `max(115px, 100% - 12px - 344px)`: it gives way first, down to its header and one row (115 px), so it never leaves the operation card less than that card's fixed parts and one row at mouse sizes (344 px), plus its 12 px margin; with room for both (1280 x 800: 659 >= 300 + 12 + 344) nothing changes. The Mesh card's body (`.stl-body`) is its scroll box on every screen (TASK 1080's phone-only rule moved there) and, as the operation card's body (BUG-751), clips nothing that sticks out of its parts (`padding: 12px 3px 0; margin: -12px -3px 0`: the labels' 12 px touch target, a 2 + 1 px focus ring). The phone keeps its own rule (an open Mesh card above a folded operation card shrinks by flex: the two are never open together there). After: 1280 x 500 the Mesh card 89..204 (115 px, its body scrolling, every row reachable), the operation card 216..448 (232 px), its rows reachable. Layout probe (`.evidence/1100/probe-layout.mjs`, every type x tab, Mesh card open and folded): 1280 x 800 28 entries and 390 x 844 15 entries, 0 differing apart from the Mesh body's own box (its padding: 12 px up, 3 px each side); 844 x 390 likewise.
- **Task id(s):** `1098` (found), `1100` (fixed)
- **Fix merge sha:** pending (branch `agents/prepare-short-1100`)
- **Guarding test file(s):** `tests/landscape-card-1098-live.test.js` (1280 x 500 with the Mesh card open: the operation card's checks (inside the view, the action bar inside it, the Bit row's centre on the card in its rows, the bit list at its row, another bit tapped, nothing clipped above / around the cut-type label) and the Mesh card's own: inside the view, its header whole, each of its rows reachable, 6 px above its "up" label is the label and shows its tooltip, its focus ring inside the box that clips it; the Mesh card's checks also at 1280 x 800)
- **Status:** fixed (task 1100)
- **Family:** `layout-overlap`
- **History:** found in task `1098`; fixed in task `1100`.

### BUG-901
- **Date / turn:** 2026-12-02 (task `1098`; found, not fixed: the popover's placement, not the card's layout); fixed 2026-12-02 (task `1100`)
- **Reported by:** task `1098`, running tests/prepare-phone-fold-1080-live.test.js's bit-list check on the phone turned (844x390) once the card's rows were reachable
- **App(s) & host:** Shaper, Prepare, a phone turned (844x390), an STL open
- **Report:** the Bit row's list opened from the card covers the folded Operations bar while it is open: the list `{"left":376,"top":43,"right":586,"bottom":378}`, the Operations bar `{"left":173,"top":43,"right":461,"bottom":83}` (every row of the list is on top and tappable).
- **What was wrong:** the list is taller than the room below its row, so it moves up to the column's top, where the folded Operations bar sits left of the column on the phone turned.
- **Cause:** apps/shaper/src/cut-panel.js `keepOnScreen` took the card's column (`#prepare-panel`'s rect) as a popover's whole room: it moves a popover up to end at the column's foot and caps it at the column's height, but a popover opens LEFT of the column, in a strip the column's rect does not describe; on the phone turned the folded Operations bar (173..461 x 43..83) lies across that strip at the column's top (43). Upright the column is declared to end 12 px above the bar (`#prepare-panel { bottom: 68px }`), so the bar was never in the room there. Measured in task `1100` (tests/prepare-phone-fold-1080-live.test.js with its landscape bit-list check on, before the fix): the list `{"left":376,"top":43,"right":586,"bottom":378}`.
- **Fix:** apps/shaper/src/cut-panel.js `keepOnScreen` (the one place every card menu is placed): the room is the column as laid out less whatever of `keepClear` lies across the strip the menu opens in (horizontally overlapping the menu): one above the menu's row moves the room's top below it, one below the row its bottom above it, 12 px apart (the panels' spacing: upright, the column already ends 12 px above the bar, so nothing changes there); one beside the row itself leaves the room as it was. `keepClear` is injected by apps/shaper/src/prepare-stage.js: the Operations sheet (`opsEl`). After, at 844 x 390: the bit list 376..586 x 95..378 (the bar's bottom 83 + 12), its rows scroll inside it. Menu probe (`.evidence/1100/probe-menus.mjs`: the type, bit, cutter-shape, clearing and offset menus of a Roughing, a Pocket and an Outside card, Mesh card open and folded, at 1280 x 800, 1280 x 500, 390 x 844, 360 x 780, 844 x 390, 768 x 1024, 1024 x 768, 700 x 800, 660 x 800): only the 844 x 390 menus that moved up differ (the bit list's top 43 -> 95, the type menu's 90 -> 95).
- **Task id(s):** `1098` (found), `1100` (fixed)
- **Fix merge sha:** pending (branch `agents/prepare-short-1100`)
- **Guarding test file(s):** `tests/prepare-phone-fold-1080-live.test.js` (its bit-list check now also on the phone turned, 844 x 390: inside the viewport, every shown row on top, meeting neither the Operations sheet nor the Mesh card); `tests/landscape-card-1098-live.test.js` (the bit list at its row)
- **Status:** fixed (task 1100)
- **Family:** `layout-overlap`
- **History:** found in task `1098`; fixed in task `1100`.

### BUG-902
- **Date / turn:** 2026-12-02 (task `1101`; found in live probe, not fixed: outside Mesh card scope)
- **Reported by:** task `1101` (`.evidence/1101/probe-before.mjs` on `390x844` and `844x390` touch)
- **App(s) & host:** Shaper, Prepare (`#prepare-panel`, touch: `390x844` and `844x390` with `pointer: coarse`)
- **Report:** other buttons in `#prepare-panel` remain under 44 px tall on touch: `.stl-head` (40 px), `.cut-op-head` (33.8 px, 2 lines), `.cut-type-trigger` / `.cut-bit-trigger` / `.cut-shape-trigger` (34 px; `.cut-clear-trigger` also 34 px in CSS), `.cut-preset` in `toolDia` (`.02`, `⅛`, `¼`, `½`), `stepDepth` (`0.5`, `1`, `2`, `3`) and `stepDeviation` (`Coarse`, `Medium`, `Fine`) (30 px), plus `.cut-field-label` tooltip buttons (15 px box, 33 px hit box via `::before`).
- **What was wrong:** several interactive buttons in `#prepare-panel` stay below the 44 px touch target height on phones and coarse-pointer screens.
- **Cause:** `apps/shaper/index.html` line 596 lists only seven `data-row` preset groups (`boundary`, `boundaryTool`, `walls`, `wallSide`, `roughLayout`, `roughOrder`, `splitFiles`) for 44 px height, leaving `.cut-presets .cut-preset` (line 723) at 30 px for `toolDia` / `stepDepth` / `stepDeviation` (and other unlisted rows), `.cut-*-trigger` (line 597) at 34 px, `.stl-head` (line 498) at 40 px, and `.cut-op-head` (line 555) with no `min-height: 44px` on touch.
- **Task id(s):** `1101` (found)
- **Fix merge sha:** unknown
- **Guarding test file(s):** unknown
- **Status:** open
- **Family:** `ui-input`
- **Related:** BUG-750, BUG-751, BUG-900
- **History:** found in task `1101` probe (2026-12-02), reported only per task 1101 scope. Task `1105` (2026-12-03): `.cut-type-trigger` is gone with the operation card's cut type row (owner: no type change after creation), and the card's title is one line now that its Duplicate is gone (`.cut-op-head` 16.9 px tall: still under 44 px); the rest stays open.

### BUG-904
- **Date / turn:** 2026-12-03 (task `1117`, flaky tests batch 1)
- **Reported by:** the advisor (task 1117 list: "failed under load twice today"); merge gate of task `1101` (`.evidence/1117/gate-logs/gate-1101.txt`: `FAIL tests/drag-mirror-line-stay-ux10-1011-node.test.js (8.0s)`), also task `1077`'s gate
- **App(s) & host:** test suite (`tests/drag-mirror-line-stay-ux10-1011-node.test.js`, SketchStudio's Design canvas in the node kit)
- **Report:** under load: `4a. dragging ML endpoint moved ML`; alone it passes.
- **What was wrong:** the mirror line's end m2 dragged to (20, 50) ended at (20.11, 59.61).
- **Cause:** the TEST's view, as BUG-800: 240 mm across the kit's 1566 x 701 px canvas shows y -53.7 .. 53.7 mm, so m2 at y 50 sat 3.7 mm (24 px) from the top edge, inside the 5 % edge-pan band (35 px). A drag held there longer than `EDGE_DELAY_MS` (200 ms of WALL clock, `packages/ui/input-manager.js:212`) starts the edge pan (`input-manager.js:838`) and the dragged point follows the panned view; the test's 15 moves take under 200 ms alone, longer under load. Reproduced deterministically with `Date.now` advancing 20 ms per call (`node --import ./.evidence/1117/slow-clock.mjs`): `AssertionError: 4a. dragging ML endpoint moved ML (m2={"x":20.114254057356938,"y":59.609761697511956})`.
- **Task id(s):** `1117` (found and fixed)
- **Fix:** `tests/drag-mirror-line-stay-ux10-1011-node.test.js`: the view is 300 mm across (y -67 .. 67 mm shown, the band beyond 60 mm), so no dragged point is in the edge band: no pan can start, the test does not depend on the clock. Every check kept; no app code changed.
- **Fix merge sha:** pending (branch `agents/flaky-1117`)
- **Guarding test file(s):** `tests/drag-mirror-line-stay-ux10-1011-node.test.js` (the flaky check itself; passes with the jumping clock, and 20 of 20 under load)
- **Status:** fixed
- **Family:** `flaky-test`
- **Related:** BUG-800 (the same edge-band cause in drag-like-fusion-node)
- **History:** found and fixed in task `1117`.

### BUG-905
- **Date / turn:** 2026-12-03 (task `1117`, flaky tests batch 1)
- **Reported by:** the advisor (task 1117: "timed out at 90 s under load in at least 4 recent gates and in seats' gate:quick"); merge gates of tasks `1026`, `1092`, `1101` (`TIMEOUT after 90s`)
- **App(s) & host:** test suite (`tests/origin-rules-803-node.test.js`)
- **Report:** `FAIL tests/origin-rules-803-node.test.js (94.1s)` / `TIMEOUT after 90s` under load; alone it passes.
- **What was wrong:** the file took 46 s ALONE (measured beside a merge gate, 2026-12-03), about half the gate's 90 s per-file limit, so a loaded machine pushed it past the limit.
- **Cause:** the file does too much: its check 5 exports and validates every case of the operation-first corpus (909 files + 526 partial files), about 45 of its 46 s; checks 1-4 take 0.2 s.
- **Task id(s):** `1117` (found and fixed)
- **Fix:** check 5 moved unchanged to `tests/origin-rules-803-corpus.js` (`runOriginRulesCorpus(part, parts)`, every 4th case, as the paths corpus) run by `tests/origin-rules-803-corpus-1..4-node.test.js` (10-14 s each alone); each part asserts no rule hit and its share of the counts (files > 400 / 4, partial > 50 / 4): the parts checked 228 + 227 + 227 + 227 = 909 files and 133 + 131 + 134 + 128 = 526 partial files, the one file's 909 / 526. Checks 1-4 stay in `tests/origin-rules-803-node.test.js`.
- **Fix merge sha:** pending (branch `agents/flaky-1117`)
- **Guarding test file(s):** `tests/origin-rules-803-node.test.js`, `tests/origin-rules-803-corpus-1-node.test.js` .. `-4-node.test.js` (20 of 20 under load each)
- **Status:** fixed
- **Family:** `flaky-test`
- **History:** found and fixed in task `1117`.

### BUG-906
- **Date / turn:** 2026-12-03 (task `1117`, flaky tests batch 1)
- **Reported by:** merge gates of tasks `1034` and `1088` (run b) (`.evidence/1117/gate-logs/gate-1034.txt`, `gate-1088b.txt`)
- **App(s) & host:** test suite (`tests/save-as-local-759-live.test.js`, SketchStudio)
- **Report:** `AssertionError: it shows the file's one line  2 !== 1` (save-as-local-759-live.test.js:161) under load.
- **What was wrong:** right after Open > Local > Choose a file, the test read 2 drawn shapes (the previous design's two lines) for a file that holds one.
- **Cause:** a test read racing the render: the test waits for the tab strip to name the opened file (the strip renders at once), then counts the canvas's drawn `.shape-elem`, which the render loop (`apps/sketchstudio/main.js` loop, every animation frame) redraws only on its next frame. Measured (`.evidence/1117/save-as-probe.txt`, a MutationObserver in the page): `drawn shapes when the strip named the opened file: 2 ; after two frames: 1`. The app is right (the canvas shows the file one frame later); under load the test's read landed before that frame.
- **Task id(s):** `1117` (found and fixed)
- **Fix:** the test's `shapes()` reader counts the drawn shapes after the render loop's next frame (two animation frames), as the other canvas readers do; no app code changed.
- **Fix merge sha:** pending (branch `agents/flaky-1117`)
- **Guarding test file(s):** `tests/save-as-local-759-live.test.js`
- **Status:** fixed
- **Family:** `flaky-test`
- **History:** found and fixed in task `1117`.

### BUG-907
- **Date / turn:** 2026-12-03 (task `1116`, red merge gates)
- **Reported by:** the advisor (merge gate run 3 of task 1116: `settings-project-config tests failed Error: SNAP_MAGNETISM should be overridden by project config`, 1.9 s)
- **App(s) & host:** test suite (`tests/settings-project-config.test.js`, `tests/settings-manager.test.js`)
- **Report:** `settings-project-config` failed in a parallel gate; alone it passes.
- **What was wrong:** the project config the test wrote was gone, or another's, when its child process read it.
- **Cause:** both tests wrote and deleted the SAME file, `sketch-studio.config.json` in the repo root (the settings code reads and writes the project config in the process's cwd, `packages/core/settings-manager.js` / `solver-config.js`); the gate runs both in one parallel pool, and settings-manager's start (`unlinkSync`) or end deleted the file between settings-project-config's write and its child's read. Measured: the old files, 10 pairs started at once: settings-project-config 5 of 10 passed.
- **Task id(s):** `1116` (found and fixed)
- **Fix:** each test works in its OWN `fs.mkdtempSync` directory (settings-manager: `process.chdir` into it; settings-project-config: the child runs with `cwd` there); removed at the end. No app code changed; the same checks (a project config overrides SNAP_MAGNETISM / GRID_MAGNETISM / SNAP_RADIUS; a persisted project value reads back).
- **Fix merge sha:** pending (branch `agents/gate-graph-1116`)
- **Guarding test file(s):** `tests/settings-project-config.test.js`, `tests/settings-manager.test.js` (10 pairs at once: 10/10 and 10/10)
- **Status:** fixed
- **Family:** `flaky-test`
- **History:** found and fixed in task `1116`.


### BUG-908
- **Date / turn:** 2026-12-03 (task `1111`, found while adapting the live tests)
- **Reported by:** the Claude seat of task `1111` (`tests/top-margin-1089-live.test.js` hung in the Fusion panel page when the open operation was edited)
- **App(s) & host:** Shaper (the Fusion panel with "Show in Fusion" on; any caller of `whenGenerated`)
- **Report:** the page stops answering (every CDP evaluate times out) right after an edit of the OPEN operation; the main thread's stack: `whenGenerated -> describeOperations -> ...`.
- **What was wrong:** `apps/shaper/src/export-payload.js whenGenerated` waits while an operation is `pending`, with `await pathsIdle()`. An open operation whose settings were edited is pending (its new paths are made on OK or by its Preview: nothing is generating), so `pathsIdle()` resolves at once and the loop spins on microtasks forever. The Fusion panel's machined part (`fusion-part.js`, `ready: () => whenGenerated(...)`, run after every plan change) runs it while the user edits an open operation.
- **Cause:** as above; reproduced on origin/main 7c38b4cb in Node (an open Pocket, its depth typed, then `await whenGenerated(state)`: never returns; `timeout 60` exit 124).
- **Task id(s):** `1111` (found, NOT fixed: outside the task; the live tests of 1111 start a new operation with its bit instead of editing it while open)
- **Fix:** none yet.
- **Fix merge sha:** -
- **Guarding test file(s):** none yet.
- **Status:** open
- **Family:** `export`
- **History:** found in task `1111`.
### BUG-720
- **Date / turn:** 2026-11-30 (task `1078`, advisor ruling)
- **Reported by:** the advisor's ruling in task `1078` (a re-slice of an STL part must keep its operations)
- **App(s) & host:** Shaper (the STL card's Up / Units / Orient re-slice of a relief part; reimportOld on opening a design saved with an STL before task 807)
- **Report:** a user Roughing (its step depth set) and a Contour on an STL part, then Up -Z on the STL card: the Contour was gone and the Roughing was a fresh automatic one (its settings lost).
- **What was wrong:** a re-slice dropped every operation the part was in and the import filed a new automatic Roughing.
- **Cause:** `apps/shaper/src/fusion-import.js importFusionSelection`, the re-slice branch (addAs an id already in the list): `renameGeometry(new Map(), new Set(prior.cutKeys))` REMOVED the part's old keys from every operation (an operation left empty is deleted) before the new part was filed.
- **Fix:** the re-slice keeps the old keys until the re-sliced part is filed, then ONE rename maps each old key to the new part's keys (`renameGeometry(new Map(prior.cutKeys.map((k) => [k, cutKeys])))`): every operation that held the part holds the re-sliced part, its id, settings, tick and place kept; its paths are the new levels'. With task 1078 the import files no operation for a relief, so nothing is added either.
- **Task id(s):** `1078`
- **Fix merge sha:** pending (branch `agents/no-auto-op-1078`)
- **Guarding test file(s):** `tests/no-auto-op-1078-node.test.js` (section 4: Roughing + Contour on an STL part, Up -Z: both kept with their settings, their paths byte for byte those of the same operations on a part turned -Z first)
- **Status:** fixed
- **Family:** `stl-relief`
- **History:** found and fixed in task `1078`.

### BUG-800
- **Date / turn:** 2026-12-01 (task `1085`'s gate:quick after merging main; found, not fixed: not this task's code)
- **Reported by:** task `1085` (`.evidence/1085/gate-quick-3.txt`)
- **App(s) & host:** test suite (`tests/drag-like-fusion-node.test.js`, the shared sketch drag)
- **Report:** `npm run gate:quick` (22 jobs, beside a gate:merge on the main lane): `M2 free R dragged onto Q: R (8.003, 4.592) cm (Fusion (8, 4.3) cm, on Q), constraints 1 -> 1 []` then `AssertionError: one constraint is added  0 !== 1` (line 85). Run alone right after, 4 times: `drag-like-fusion-node: ok`.
- **What was wrong:** under a loaded machine the free point R dragged onto Q stops short of Q (no coincident made), so the check fails; alone it lands on Q.
- **Cause:** the TEST's scene, not the solver or the snap: the view centre (45, 15) at 130 mm across a 701 px canvas (about 10.1 px per mm) put R (20, 60) 45 mm above the centre, off the top (the canvas shows 34.7 mm up). A press and move in the canvas's 5% edge band start the edge pan (`packages/ui/input-manager.js:838`), which pans the view only after `EDGE_DELAY_MS` = 200 ms of WALL CLOCK (`input-manager.js:212`, on purpose: a held press at a canvas edge). The test's 30 moves take under 200 ms alone, so no pan; under load they take longer, the view pans mid-drag, the cursor the test computed once is no longer over Q, R stops short and no coincident is made. Reproduced deterministically with `Date.now` advancing 20 ms per call (a `--import` preload): `R (8.003, 5.381) cm ... constraints 1 -> 1 []`, `one constraint is added  0 !== 1`; the snap-release recovery window (`input-manager.js:911`, 200 ms) was ruled out (forcing it true changed nothing).
- **Task id(s):** `1085` (found), `1099` (fixed)
- **Fix:** `tests/drag-like-fusion-node.test.js`: the M1 / M2 view centre is now (45, 45) (`SCENE_CENTRE`), every dragged point well inside the canvas and clear of the edge band: no pan can start, so the test does not depend on the clock. No app code changed.
- **Fix merge sha:** pending (branch `agents/drag-flake-1099`)
- **Guarding test file(s):** `tests/drag-like-fusion-node.test.js` (the flaky check itself, now run with a clock that jumps and under load: passes)
- **Status:** fixed
- **Family:** `flaky-test`
- **History:** found in task `1085`. -> fixed in task `1099`.

### BUG-730
- **Date / turn:** 2026-11-30 (found in task `1079`; fixed in task `1085`, owner "ok" to BOTH of the advisor's options)
- **Reported by:** owner ("all my toolpaths are made with ballnose but I see a lot of sharp edge cuts"; "I changed the cutters to ballnose, I just didn't change the name"), reproduced by task `1079`
- **App(s) & host:** Shaper (Prepare: My bits, the cut card, the Operations list; Export: the 3D and the simulation; the exported file)
- **Report:** his phone screenshots: a GreenMan STL relief, Roughing "Change to 1/4 in end mill" + Contour "Change to 1/8 in end mill" (13 levels, 0.031 to 0.551 in), the 3D showing vertical, sharp-topped terrace walls. Repro (`.evidence/1079/owner-bits.txt`, node kit, the real My bits window and card): the bits picked first, their TYPE then changed to ball nose in My bits: the table says `["em-1-8in","1/8 in end mill","ballnose"]`, the operations' records still `cutterShape: "endmill"`; the card shows `Bit row: "1/8 in end mill" | Cutter shape row: "end mill"` (greyed); the 3D has `vertical steps >0.5 mm: 9`. Changed BEFORE the pick: the records are ball nose and the 3D is rounded (`0` vertical steps).
- **What was wrong:** an operation that picked a bit from My bits keeps the bit's settings as they were at the pick; a later change of the bit (its type here) in My bits never reaches it, and nothing on the card, the Bit menu or the list says the copy differs from the table bit of the same id and name (only a DELETED bit is flagged "(not in My bits)"). The copy is DECLARED (task 842) and My bits says so in one line ("An operation keeps its own copy of the bit it uses: changing or deleting a bit here does not change a design.", `.evidence/1079/BUG-730-mybits-edit.png`): the trap is that the operation keeps the bit's NAME, so the card and the list name the changed bit while cutting with its old copy. Screenshots: `.evidence/1079/BUG-730-*.png` (My bits, the card, the list, the 3D end state), `owner-dome-ballnose-repicked-sim-end-crop.png` (after re-picking).
- **Cause:** `apps/shaper/src/tool-table.js:104 recordFieldsOf` copies the bit into the record once, at the pick (cut-panel.js Bit menu); `apps/shaper/src/cut-panel.js:869` compares the copy with the table only for presence (`bitOfRecord`), never for its fields.
- **Fix:** the rule declared ONCE: `apps/shaper/src/tool-table.js bitCopyState(rec, bits)` -> 'custom' (no bitId; TASK 1111 renamed it 'none': an operation without a bit, no Custom bit any more, it makes no toolpath and asks for one) | 'gone' (its bitId not in My bits) | 'same' | 'changed' (the bit's copy now, recordFieldsOf, against the record field by field; numbers within 1e-9; a V-bit record's tip width read as vbitTipWidth reads it). Read by: (1) My bits (`tool-table-window.js`): saving a bit whose copy fields changed asks, in place of the list, "N operations in this design use this bit. Update them to the new settings?" [Keep their copy] [Update] (the count = Prepare's `changedCopies`, wired in `shaper-app.js`); Update = `prepare-stage.js updateCopies`: each operation of the open design whose copy is 'changed' takes recordFieldsOf (cut-plan.js setOpFields), ONE undo step (cutEdit; an open card is confirmed first and opened again); Keep or closing the window = nothing changes. (2) The cut card's Bit row (`cut-panel.js`): 'changed' shows "Changed in My bits" + Update (= the bit's copy now, as re-picking it: an edit of the card's session); 'gone' keeps "(not in My bits)". (3) The Operations list row (`op-list.js isBitChanged`, from prepare-stage): a small mark (a bit with a blue dot), its tooltip the card's words (param-hints `bitChanged`). My bits' description line, the Bit row's hint say what now happens. Nothing changes silently: Update is always the user's press; designs not open are not touched (opened later, their copies read 'changed').
- **Task id(s):** `1079` (found), `1085` (fixed)
- **Fix merge sha:** pending (branch `agents/bit-copy-1085`)
- **Guarding test file(s):** `tests/bit-copy-1085-node.test.js` (bitCopyState per field; the question's count, Keep / Update and their undo; the card's line and Update; the row mark; a design opened after the table changed); `tests/bit-sim-1079-node.test.js` (F: the owner's case, now passing checks: the BUG-730 KNOWN row removed); `tests/bit-copy-1085-live.test.js` (desktop mouse + phone touch: the question, Keep, both cards' line and the rows' mark, the Contour card's Update, the 3D rounded: after task 1084's height grid, the dome's slope samples between the end mill's 0.25 mm terraces 2/58 kept -> 52/59 updated)
- **Status:** fixed
- **Family:** `bit-sim`
- **History:** reported by the owner 2026-11-30; reproduced in task `1079`. -> fixed in task `1085`.

### BUG-731
- **Date / turn:** 2026-11-30 (task `1079`)
- **Reported by:** task `1079` (audit)
- **App(s) & host:** Shaper (Export 3D / simulation, the 3D Review)
- **Report:** a V-bit (12.7 mm, 90 deg, tip 0.508) Pocket 4 mm deep: the 3D item's `toolDia 0.508`; its wall at the board's surface `0.140 mm` inside the line, where the bit's cone (the tip's edge at the pocket's automatic offset, plus d tan(half angle)) reaches `-3.873 mm` (past the line); 60 deg: `0.140` vs `-2.182`.
- **What was wrong:** a V-bit Pocket is drawn with vertical walls the width of the tip: the V cone above the tip, which the real bit has, is not drawn, so the overcut past the pocket's line at the surface (d tan(half angle) less the automatic offset) never shows.
- **Cause:** `apps/shaper/src/cut-plan.js:1127 planReliefItems` gives the 3D item `toolDia: d.rec.toolDia`, the record after `withPocketTool` (cut-plan.js:167: a V-bit pocket's toolDia = its tipWidth, for planning and the file); `#core/cutter-profile.js` then profiles a 0.508 mm V-bit (capped at r = 0.254). The Paths view's bit circle uses the stored 12.7 mm (export-sim.js markerRadius), so the two views disagree.
- **Fix:** planReliefItems gives the 3D item the BIT itself (the stored record's own diameter, angle and tip width; the plan and the file keep the tip width), and the 3D carves each footprint's travel with the bit's real profile (#core heightmap-carve.js, task 1084): a V-bit pocket's walls are the V cone, its overcut past the line at the surface shown. The audit's check reads the cone from #core cutterProfile (with BUG-732 open the V has no flat tip: the overcut is the tip's half width less than the bug report's figure).
- **Task id(s):** `1079` (found), `1084` (fixed)
- **Fix merge sha:** branch `agents/sim-heightmap-1084` (the merge's sha: the advisor's)
- **Guarding test file(s):** `tests/bit-sim-1079-node.test.js` (`BUG-731 B` (now a passing row))
- **Status:** fixed (task 1084)
- **Family:** `bit-sim`
- **Related:** BUG-734
- **History:** found in task `1079`; fixed in task `1084` (the height-map carve).

### BUG-732
- **Date / turn:** 2026-11-30 (task `1079`)
- **Reported by:** task `1079` (audit)
- **App(s) & host:** Shaper (Export 3D / simulation, the 3D Review, the Paths view's bit circle)
- **Report:** a 90 deg V-bit with its declared tip width 0.508 mm (task 852d), an On line groove 1 mm deep: the 3D groove is `1.980 mm` wide with a pointed floor (`flat floor 0.100 mm`, one terrace); the bit's own groove is `2.508 mm` (tip + 2 d tan) with a 0.508 mm flat floor.
- **What was wrong:** every V-bit groove is drawn as a sharp V: the bit's flat tip is ignored, so the groove is tipWidth narrower than the bit cuts, everywhere (On line, Outside / Inside, the Paths circle).
- **Cause:** `packages/core/cutter-profile.js:75` (`cutterProfile` vbit branch: D(x) = d - x / tan(half), xMax = min(r, d tan)) takes no tip width; `tipWidth` is read only for pocket planning (cut-plan.js pocketToolDia).
- **Fix:** task 1082 (advisor: ONE place in cutter-profile.js): `cutterProfile` vbit reads the extra field `tipWidth`: D = d for x <= tipWidth / 2, then the cone from there, xMax = min(r, tipWidth / 2 + d tan); the tip reaches it from the record (cut-plan.js planReliefItems' shape: `tipWidth: vbitTipWidth(stored)`, kept in task 1084's item shape, whose height-grid carve reads cutterProfile; operations.js toolOf `tip` (not in the tool key) for export-sim.js markerRadius, so the Paths circle stays the 3D's half-width). After: `width 2.500 mm, the bit's 2.508 mm (tip 0.508); flat floor 0.600 mm`; the Contour places a V-bit by the same profile.
- **Task id(s):** `1079` (found), `1082` (fixed)
- **Fix merge sha:** open (branch `agents/contour-fix-1082`, merged by the advisor)
- **Guarding test file(s):** `tests/bit-sim-1079-node.test.js` (`BUG-732 A` passes, KNOWN row deleted; the V groove width checks read tipWidth + 2 d tan)
- **Status:** fixed (task 1082)
- **Family:** `bit-sim`
- **History:** found in task `1079`.

### BUG-733
- **Date / turn:** 2026-11-30 (task `1079`)
- **Reported by:** task `1079` (audit)
- **App(s) & host:** Shaper (Export: the Paths view's bit circle during the simulation)
- **Report:** a bowl bit (12.7 mm, corner radius 3.175) 1 mm deep: `marker 6.350 vs the 3D's 5.488` (markerRadius of the operation's tool vs cutterProfile xMax).
- **What was wrong:** the Paths view draws a bowl bit's circle at its full radius at any depth; shallower than its corner radius the bit meets the board narrower (the 3D's groove).
- **Cause:** `apps/shaper/src/export-sim.js:34 markerRadius` passes the profile extras only for a TAPERED bit (`isTaperedCutter`), so `cutterProfile('bowl', ..., null)` returns null (no corner radius) and the full radius is used; the operation's tool carries the corner as `corner` (operations.js toolOf), not `cornerRadius`.
- **Fix:** export-sim.js markerRadius hands a bowl bit's corner radius (operations.js toolOf `corner`) to #core cutterProfile: the Paths circle is the bowl's width where it meets the board.
- **Task id(s):** `1079` (found), `1084` (fixed)
- **Fix merge sha:** branch `agents/sim-heightmap-1084` (the merge's sha: the advisor's)
- **Guarding test file(s):** `tests/bit-sim-1079-node.test.js` (`BUG-733 C` (now a passing row))
- **Status:** fixed (task 1084)
- **Family:** `bit-sim`
- **History:** found in task `1079`; fixed in task `1084` (the height-map carve).

### BUG-734
- **Date / turn:** 2026-11-30 (task `1079`)
- **Reported by:** task `1079` (audit)
- **App(s) & host:** Shaper (Export simulation 3D: a FREEHAND pocket's example hand moves, task 801d)
- **Report:** a freehand Pocket 3 mm deep (60 x 40) run to its end: the wood differs from the finished part by up to `1.625 mm` (ball nose), `1.775 mm` (bowl), `0.123 mm` (tapered ball nose), `3.000 mm` (90 deg V-bit, which also carves `3.000 mm deep OUTSIDE the drawn pocket`); an end mill: equal.
- **What was wrong:** with any bit but an end mill, the run's end is not the finished part: the example hand moves carve a FLAT floor of the bit's full radius at the pocket's depth (a flat floor from a ball nose); with a V-bit they carve with the stored 12.7 mm radius around a bit-centre region planned with the 0.508 mm tip, so they cut past the pocket's walls. The wood then changes again when the next preview marks the operation carved.
- **Cause:** `apps/shaper/src/cut-timeline.js:197` / `:203 scribbleItem` makes each pass a plain swept band of `tl.ops[s.op].tool.dia / 2` (the stored diameter) with no cutter shape (no `shape` / `footprintsAt`); `cut-timeline.js:87` also takes the margin from `op.tool.dia`.
- **Fix:** a freehand pocket's example hand moves are planned at the diameter the element was planned with (the file's toolDia: a V-bit pocket's tip width), so they stay inside the pocket's bit-centre path, and each carves along its path with the pocket's bit by its real profile on the height-map grid (cut-timeline.js scribbleItem, task 1084); the grid's carve is a plain minimum, so the run's end is the finished part point for point.
- **Task id(s):** `1079` (found), `1084` (fixed)
- **Fix merge sha:** branch `agents/sim-heightmap-1084` (the merge's sha: the advisor's)
- **Guarding test file(s):** `tests/bit-sim-1079-node.test.js` (`BUG-734 D` x 4 (now passing rows))
- **Status:** fixed (task 1084)
- **Family:** `bit-sim`
- **Related:** BUG-731 (the V-bit pocket's two diameters)
- **History:** found in task `1079`; fixed in task `1084` (the height-map carve).

### BUG-735
- **Date / turn:** 2026-11-30 (task `1079`)
- **Reported by:** task `1079` (audit)
- **App(s) & host:** Shaper (the 3D Review, Export 3D / simulation)
- **Report:** a 90 deg V-bit Outside cut 19.05 mm deep (the board's thickness): `cut through over 12.700 mm (the bit's tip: 0.508 mm, its xMax at the surface 6.350); 1 level(s)`; a ball nose: `cut through over 6.340 mm (the bit's tip: 0.000 mm)`.
- **What was wrong:** a shaped bit (ball nose, V-bit, bowl, tapered) cut to the board's thickness is drawn as a full-width slot with vertical walls through the board; the real bit reaches the bottom face only with its tip (a V cut to the bottom does not free the part).
- **Cause:** `packages/core/relief-model.js:229 cutPieces` draws the terraces only when the cut is not THROUGH (`!rule.through && isShapedCutter(...)`): a through cut is one full-width region (declared in task 464: "a through cut is cleared at full width (no terraces)", tests/relief-model.test.js).
- **Fix:** advisor ruling (task 1084): a shaped bit cut to the board's thickness keeps its profile: the height-map grid carves the bit's true surface whatever the depth (a V cut through is a V whose tip reaches the bottom); a through Inside cut's freed piece still drops out.
- **Task id(s):** `1079` (found), `1084` (fixed)
- **Fix merge sha:** branch `agents/sim-heightmap-1084` (the merge's sha: the advisor's)
- **Guarding test file(s):** `tests/bit-sim-1079-node.test.js` (`BUG-735 G` x 2 (now passing rows))
- **Status:** fixed (task 1084)
- **Family:** `bit-sim`
- **History:** found in task `1079`; fixed in task `1084` (the height-map carve).

### BUG-736
- **Date / turn:** 2026-11-30 (task `1079`)
- **Reported by:** task `1079` (audit)
- **App(s) & host:** Shaper (Export simulation 3D and the 3D Review: a FREEHAND pocket)
- **Report:** a freehand Pocket (60 x 40, 3 mm, 1/4 in end mill): the run plays `["scribble" x 12, "wall"]`, the wall pass's bit centre `3.175` mm from the line (its edge ON the line); the wood at the run's end 0.2 / 0.8 / 1.4 mm from the line: `0 / 0 / 0` mm deep (`.evidence/1079/wallpass.txt`). A Raster pocket of the same rectangle: `3` mm deep there (its wall carved).
- **What was wrong:** the simulation plays a freehand pocket's wall pass along the line, but neither the simulation's wood nor the finished part (the 3D Review) carves it: a strip a quarter of the bit wide (the Origin's automatic pocket offset) stays standing along every wall, while a programmed (Raster / Spiral) pocket reaches its wall.
- **Cause:** the 3D carves a freehand pocket's footprint `rings` = its stage-1 clearing only (`packages/core/profile-model.js:872`, the opened region kept `autoOffset` + offset from the wall; `finishRings`, the wall pass, are drawn by Prepare and the Paths view but never read by `packages/core/relief-model.js:224 cutPieces`), while `cut-timeline.js` plays the element's `wall` travel. Task 452 declared stage 2 as "the FINISH pass the user then runs": which of the two pictures is right is the owner's ruling.
- **Fix:** the 3D carves every footprint's bit-centre travel (#core deriveCutTravel: a freehand pocket's wall and islands) with the bit, then clears the area inside it (task 1084, #core relief-model.js carvePlan): the wall pass is carved.
- **Task id(s):** `1079` (found), `1084` (fixed)
- **Fix merge sha:** branch `agents/sim-heightmap-1084` (the merge's sha: the advisor's)
- **Guarding test file(s):** `tests/bit-sim-1079-node.test.js` (`BUG-736 D` (now a passing row))
- **Status:** fixed (task 1084)
- **Family:** `bit-sim`
- **Related:** BUG-734
- **History:** found in task `1079`; fixed in task `1084` (the height-map carve).

### BUG-737
- **Date / turn:** 2026-11-30 (task `1079`)
- **Reported by:** task `1079` (audit; seen in the per-bit screenshots)
- **App(s) & host:** Shaper (Export simulation 3D: Show passes)
- **Report:** an On line groove 4 mm deep along a 30 mm square: the pass's vertical faces `71548 mm²` for a ball nose, `59896 mm²` for a 90 deg V-bit, against `938 mm²` for an end mill (the groove's own walls). Screenshots `.evidence/1079/<bit>-online-end-passes.png`: the end mill's pass is a translucent purple band with the wood seen through it; a V-bit's / bowl's / ball nose's pass is a solid, opaque purple band.
- **What was wrong:** Show passes draws a shaped bit's pass as an opaque block: it hides the groove under it and shows nothing of the bit's shape, though passes are meant translucent (opacity 0.22, overlapping passes stacking darker).
- **Cause:** `packages/core/relief-model.js sweptVolumes` (task 801) draws each of the pass's terraces as a full-depth column (its own top face, floor and walls, `col` = the wider terrace minus the narrower) for up to 64 terraces: the walls between neighbouring terraces are faces INSIDE the volume, and at the passes' opacity 0.22 (`apps/shaper/src/review-view.js passMaterial`) they stack to opaque.
- **Fix:** Show passes draws each operation's swept volume on its own height-map grid (its items carved alone): its bottom (the bit's true profile) and a cap at the top, translucent, with no faces inside it (review-view.js syncPasses, relief-model.js liveSurface 'cap'; sweptVolumes removed, task 1084).
- **Task id(s):** `1079` (found), `1084` (fixed)
- **Fix merge sha:** branch `agents/sim-heightmap-1084` (the merge's sha: the advisor's)
- **Guarding test file(s):** `tests/bit-sim-1079-node.test.js` (`BUG-737 D` x 2 (now passing rows))
- **Status:** fixed (task 1084)
- **Family:** `bit-sim`
- **History:** found in task `1079`; fixed in task `1084` (the height-map carve).

### BUG-710
- **Date / turn:** 2026-11-30 (task `1077`; found, not fixed: advisor ruling, log only)
- **Reported by:** task `1077` follow-up (`.evidence/1077/nested-2d.mjs`, `.evidence/1077/nested-2d.txt`; screenshots `.evidence/1077/export2d-nested-shallow-first.png` vs `export2d-nested-deepest-first.png`)
- **App(s) & host:** Shaper (the Export step's 2D view)
- **Report:** a dome STL, Roughing Nested, Step 4 mm, Order Deepest first: the Export 2D view shows ONE light-grey annulus (the 4 mm pocket's shade) instead of the 4 / 8 / 12 / 16 / 20 mm rings; the element on top along the centre line is the 4 mm pocket everywhere (`["4.000 mm" x7, null x11, "4.000 mm" x7]`), with Shallow first it is `20, 20, 20, 16, 8, 4, 4 ... 4, 4, 8, 16, 20, 20, 20`. A tap there can pick only the 4 mm pocket.
- **What was wrong:** the 2D view paints the file's elements in file order; Nested's pockets nest (each shallower pocket holds every deeper one), so with Deepest first the last-written, shallowest pocket's opaque shade covers all the deeper ones.
- **Cause:** `apps/shaper/src/export-preview.js` mounts the copy in file order and gives each pocket an opaque depth shade (`pocketShades`); only OUTSIDE elements are re-stacked for display (TASK 743: deepest at the back), pockets are not. The written SVG itself is not visibly different: every pocket is `fill="#7F7F7F"` with no stroke, so a plain viewer shows the same grey union in both orders (`.evidence/1077/nested-shallow-first.svg`, `nested-deepest-first.svg`). What the Origin's screen shows for overlapping same-grey pockets, and whether a later fill blocks picking an earlier one there, is not measured.
- **Fix (proposed, not made):** display only, on the mounted copy, in the one place TASK 743 already re-stacks: the stepped pockets (`it.step`) also painted shallowest at the back, deeper in front (sorted by depth), so every level shows whatever the file order; `items` (file order) stays what the list and picks read.
- **Task id(s):** `1077` (found)
- **Fix merge sha:** pending (branch `agents/nested-2d-1097`; the advisor's)
- **Guarding test file(s):** `tests/nested-2d-1097-node.test.js`
- **Status:** fixed (task 1097)
- **Family:** `export-svg`
- **History:** found in task `1077` (advisor asked for the proof); fixed in task `1097`.

### BUG-711
- **Date / turn:** 2026-11-30 (task `1077`; found, not fixed); fixed 2026-12-02 (task `1096`)
- **Reported by:** task `1077`'s evidence run (`.evidence/1077/nested-2d.mjs`, `.evidence/1077/nested-2d.txt`)
- **App(s) & host:** Shaper (the cut card), desktop, real mouse (CDP)
- **Report:** the Roughing card open, Step depth typed 4 + Enter, then (2 s later) one press on Layout's Nested: nothing changes (`after 1st press: [["terraces","cut-preset is-active"],["nested","cut-preset"]] focus=sk-has-footer`); a second press sets Nested. Reproduced in 3 runs. The same card's Order presets took the first press after a Preview press (rough-order-1077-live).
- **What was wrong:** the first press on a choice after typing a value and Enter is lost.
- **Cause:** (task 1096, `.evidence/1096/diag-711b.mjs`, `diag-711-modes.txt`) the typed value was not committed yet when the press came: 1077's Enter was a CDP keyDown WITHOUT its character (`
`), which fires no `change` (a real Enter key, sent with it, commits at once: `phone real` / `desktop` with `sendRealKey(... '
')` took the first press); the same happens to any typed value the user does not commit with Enter. The press's mousedown moves the focus, the field's `change` fires INSIDE the press, `onSetField` re-renders the card, and the re-render moves what is under the pointer: (1) `apps/shaper/src/cut-panel.js` renderPresets (`wrap.innerHTML = ''`, every render) rebuilt the pressed preset button, so the release landed on a new button: no click (desktop: `mousedown cut-preset[nested]`, `change`, `mouseup cut-preset[nested]`, no click); (2) cut-panel.js applyTabs lays out every offered tab to measure the tallest, and a shorter one clamps the rows' scroll (phone: `rows.scrollTop 187` -> `99` during the press, the finger's release landed on `cut-unit`; also on Enter: desktop 327 -> 216, phone 237 -> 99).
- **Fix:** both in `apps/shaper/src/cut-panel.js`, each where it happens: renderPresets keeps a row's buttons when the render offers the same presets (value, label, hint, disabled; only `is-active` follows the value), and rebuilds them only when they change; applyTabs gives the rows back the scroll its measuring clamped. After (`.evidence/1096/cut-first-press-711-after.txt`): `[desktop] after ONE press on Nested (Step depth typed 4, not committed): layout [["terraces",false],["nested",true]], stored {"roughLayout":"nested","stepDepth":4}`, the same on the phone. Behaviour for existing users: a pressed preset keeps the keyboard focus after its own re-render (it was dropped to the page); the card's rows keep their scroll across a re-render (an Enter or any change no longer scrolls the rows).
- **Task id(s):** `1077` (found), `1096` (fixed)
- **Fix merge sha:** pending (branch `agents/ui-bugs-1096`)
- **Guarding test file(s):** `tests/cut-first-press-711-live.test.js` (desktop mouse and phone touch: Step depth typed, one press on Nested sets it and stores the value; Enter keeps the rows' scroll, the next press takes; 6 of 16 checks fail before the fix)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in task `1077`; fixed in task `1096` (the cut card's re-render keeps the pressed button and the rows' scroll).

### BUG-820
- **Date / turn:** 2026-12-01 (task `1088`; found, not fixed: app code, the task's stop rule); fixed 2026-12-02 (task `1096`)
- **Reported by:** task `1088` (the merge gate's `body-drag-no-snap-1032-live` failures, 6 in the 11-30 / 12-01 gates and 1 in task 1088's own gate run 1; `.evidence/1088/diag-bodydrag.mjs`)
- **App(s) & host:** Shaper (the shared Design canvas, so every host), desktop, real mouse (CDP)
- **Report:** the gate's `FAIL [1280x800] the end is at the cursor offset (41.4950, 15.8477) vs (41.4950, 17.9961)` (the second number varies run to run: 16.28 .. 19.71; the line's end is always 15.8477). The test drops a body-dragged line at screen y 735.9 on a canvas whose bottom is at 760 (603 px high): inside the 5 % edge-pan band. Held there 1 s before the release (DWELL=1000): the view moves from y -8 to 18.21 (the edge pan), the line stays at 15.8477, the cursor is then over y 42.06: the line is dropped 26 drawing units (world y) away from the cursor.
- **What was wrong:** while a body drag is held still in the canvas's edge band, the edge pan scrolls the view but the dragged geometry does not follow the pointer's world position; on release the geometry is not under the cursor. Under load the test's own per-pointer samples hold the pointer there past `EDGE_DELAY_MS` (200 ms wall time), hence the gate-only failure.
- **Cause:** `packages/ui/input-manager.js` edgePanLoop moves `state.view` and dispatches `panzoom:viewportChanged`; its one listener (input-manager.js:1163) re-runs a drawing tool's / session's preview or the hover, never an active Select-tool drag, which moves only on the next pointermove (selection-tools.js). Task 1096 confirmed it: a point drag is the same (the joint stays where the last pointer move put it); the screen point the listener reads (`state.lastMouse`) is the current one, the view is fresh, only the drag is not re-run.
- **Fix:** the same listener (input-manager.js, `panzoom:viewportChanged`) re-runs a Select-tool drag at the pointer, routed as `handlePointerMove` routes it (a transform-box handle drag to `transformBoxPointerMove`, any other drag to `handleSelectionPointerMove`), in place of the hover it ran before: each edge-pan frame the dragged geometry moves to the pointer's new world point (Fusion's behaviour: it stays under the cursor while the view scrolls). Every view change that dispatches the event during a held Select drag does the same (the edge pan, a wheel zoom, a canvas resize). After (`.evidence/1096/edge-pan-drag-820-after.txt`): `[1280x800 body] view y 15.00 -> 37.77; held: q (43.7313, 67.7323) want (43.7313, 67.7323)`; before (`edge-pan-drag-820-before.txt`): `held after the pan ... (43.7313, 44.9589) vs (43.7313, 67.7323)`.
- **Task id(s):** `1088` (found), `1096` (fixed)
- **Fix merge sha:** pending (branch `agents/ui-bugs-1096`)
- **Guarding test file(s):** `tests/edge-pan-drag-820-live.test.js` (a body drag and a point drag held 1 s in the bottom band, desktop mouse and phone touch: the end follows the cursor while held and after the release; 8 of 16 checks fail before the fix), `tests/body-drag-no-snap-1032-live.test.js` (its "the end is at the cursor offset" check failed when the drop dwelled past 200 ms)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** found in task `1088`; fixed in task `1096` (the viewport listener re-runs the held drag).

### BUG-840
- **Date / turn:** 2026-12-01 (task `1089`; found, then fixed in the same task by the advisor's ruling 2)
- **Reported by:** task `1089` (`.evidence/1089/probe-typed.mjs`)
- **App(s) & host:** Shaper (Prepare: a cut card's Depth; Fusion panel and website)
- **Report:** a Fusion selection with the add-in's SA-42 Top margin 2 mm (02-drafted-pocket on a 21 mm board), the Pocket's Depth From model reads 10 mm (the design's 8 + 2). Typing on its card: `typed 5 mm -> stored 5, written 5 mm`; `typed 8 mm -> stored "model", written 10 mm`; `typed 10 mm -> stored 10, written 10 mm`.
- **What was wrong:** a typed Depth that equals the region's IMPORTED depth (measured from the part's top) was stored back as From model, which reads the depth PLACED in the board (+ the margin, or + 898's Floor drop for a relief on a user Stock): the user typed 8 and the file cut 10.
- **Cause:** `apps/shaper/src/cut-plan.js normalizeDepth` compared the typed value with `importedDepth` (unplaced, task 898's choice), while 'model' reads `placedDepth`.
- **Fix:** `normalizeDepth` compares with what From model READS (`modelDepth`, placed in the board); `importedDepth` is gone. With the part's top at the board's top (every design without a drop: all designs before 898's drop / 1089's margin) the comparison is the same as before, and a document is never normalised on load (applyStore / the v2 migration write the operations as stored), so old designs keep their bytes; a typed value equal to what From model shows still becomes From model (S1's rule). After (`.evidence/1089/probe-typed-after.txt`): `typed 8 mm -> stored 8, written 8 mm`, `typed 10 mm -> stored "model", written 10 mm`.
- **Task id(s):** `1089` (found and fixed)
- **Fix merge sha:** pending (branch `agents/top-margin-1089`)
- **Guarding test file(s):** `tests/top-margin-1089-node.test.js` (section 6: typed 8 -> 8, 5 -> 5, 10 -> From model; no margin: typed 8 -> From model as before)
- **Status:** fixed
- **Family:** `stock`
- **History:** found in task `1089` -> fixed in task `1089` (advisor ruling 2).

### BUG-841
- **Date / turn:** 2026-12-01 (task `1089`; found, then fixed in the same task by the advisor's ruling 3)
- **Reported by:** task `1089` (`.evidence/1089/probe-floor.mjs`)
- **App(s) & host:** Shaper (a Roughing on a relief, a user Stock set to Sculpted parts sit on: Floor; the Fusion selection board on Floor)
- **Report:** Open STL of a 20 mm frustum, its Roughing (step 1 mm), an EMPTY Stock on the record's 30.5 mm (Floor): `drop 10.5; Roughing levels [10,11,12,13] ... 30.5 (22)`.
- **What was wrong:** the levels counted from the board's top, not from the part's top: with a drop (stock - part) that is not a multiple of the step, the facing level fell at the step multiple above the part's top (10 mm for 10.5) and the next level already read the part, so a skin of (drop mod step) (0.5 mm here) was left over the part's top.
- **Cause:** `#core stepped-cut depthList` made the grid from the board's top; task 898's placedLevels moved the part, not the grid.
- **Fix:** the grid's ORIGIN (`depthList(step, D, top, face)`, the record's `partTop`) = the part's placed top for every drop (`cut-plan.js placedPart`: partTop = partTopDepth). After (`.evidence/1089/probe-floor-after.txt`): `Roughing levels [10.5,11.5,12.5,13.5] ... 30.5 (21)`. Changes the multibody payload's relief on the selection board's Floor (drop 7.05: the facing at 7.05, not 7).
- **Task id(s):** `1089` (found and fixed)
- **Fix merge sha:** pending (branch `agents/top-margin-1089`)
- **Guarding test file(s):** `tests/top-margin-1089-node.test.js` (section 5: drop 10.5, step 1: the facing at 10.5, then Top's levels + 10.5, the same paths; section 2: the margin 2.3)
- **Status:** fixed
- **Family:** `stock`
- **History:** found in task `1089` -> fixed in task `1089` (advisor ruling 3).

---

### BUG-860
- **Date / turn:** 2026-12-01 (task `1094`; measured, not fixed: the two proposed fixes tested, neither kept); 2026-12-02 (task `1095`: the rim and the shank wall drawn exactly)
- **Reported by:** the owner (task 1091's Fusion close-up of the panel job at 0.2 mm: a sawtooth along the top of the ball-nose flanks)
- **App(s) & host:** Shaper Simulate / Review (web 3D) and the Fusion part (the add-in draws the same grid)
- **Report:** the top edge of a ball-nose flank (where the flank meets a floor or the board's top) draws as teeth, about one per grid row.
- **What was wrong:** a ball's RIM (where the bit's surface meets the uncut wood or a floor) is a line the grid does not sample: a kink (a ball shallower than its radius) or a near-vertical wall (a ball at or past its radius, its shank). The displaced grid draws it between two samples, so its place jumps by up to a cell from row to row. Measured (`.evidence/1094/saw-run*.mjs`, a 1/4 in ball pass at 23 deg to a 0.2 mm grid, the along-the-pass variation of the drawn height at a fixed distance = the tooth height): depth 0.5 r 0.101 mm, r 0.463, 1.2 r 0.842, 2 r 2.36; 1/8 in contour flank (0.25 mm steps) 0.060; 1/4 in terraces 1 mm deep past r 0.956. On the owner's panel job (task 1091's spot, 30 mm, every sample vs the exact carve): smooth cells max 1.333 mm, p99 0.083 mm, the worst at a 1/4 in ball's shank wall where the inner ring of points is blended halfway up (`h = coverage x cut`) while the floor points outside it keep their crisp floor (`settledZ` = `hc` where `flat`): the anti-aliasing ramp acts on one side only.
- **Cause:** measured above; the two proposed fixes do not remove it: (1) DDCS's edge blend radius for a ball (the ball's radius at the board's top, sqrt(r^2 - (r - d)^2)): NO effect (0.000-0.002 mm on every case): past that radius the cut is above the board, so there is nothing to blend; (2) b-spline's 4x supersampling (here: the mean of the cut over 4 x 4 samples of each cell the rim crosses, and a floor point beside a sloped rim drawn at that mean): the teeth about HALVED (0.101 -> 0.062, 0.463 -> 0.244, 0.842 -> 0.445, 2.36 -> 1.30, 0.060 -> 0.037, 0.956 -> 0.509 mm) but not gone (as many teeth), and the panel's max error vs the exact carve ROSE (1.333 -> 2.969 mm: the floors beside a wall are blurred into it); a 2-cell tent filter: about a third. Not kept; the advisor decides (task 1094 REPORT).
- **Fix (task 1095, owner 2026-12-02 option b):** the carve records each point's cut (`heightmap-carve.js` `own` / `ownPiece` / `sources`: the plan and its piece, `carveSource`), and ONE rule (`heightmap-carve.js` `createRimRule`) solves, on each cell edge with a sloped point whose two points were cut by different surfaces, where a sloped bit's surface ENDS: on a flat surface (the board's top, a fill's or an end mill's floor: where the edge leaves the travel's capsules of the radius at that height, exact; a crease gentler than the 0.02 mm tolerance stays straight) or at its reach (the shank wall: the capsules of its reach), with each side's height there. Both meshes (`adaptive-mesh.js` `partMesh`, the Fusion part; `relief-model.js` `createSettledBuilder`, the web 3D) draw the exact carve (`meshZ` = `hc`, no longer the one-sided coverage ramp) and split such a cell along the line (its pieces, the wall between; a junction of three surfaces: a fan round the crossings' mean point at the exact carve there); flats and crisp walls are unchanged (an end-mill-only job's meshes byte for byte main's). Measured (`.evidence/1095/teeth-table.txt`, 1094's metric re-created: a pass at 23 deg to the 0.2 mm grid; Fusion mesh): the teeth wherever the flank is at most 45 deg: 1/4 in ball 0.5 r 0.102 -> 0.020, r 0.469 -> 0.020, 1.2 r 0.845 -> 0.020, 2 r 2.376 -> 0.020 (web 0.008); never deeper than the bit on a single pass (was 0.10-2.38 mm below). The panel spot (`.evidence/1095/panel-err.txt`, 12 mm, every 0.05 mm vs the exact carve, away from walls): max 2.212 -> 0.609, p99 0.188 -> 0.029 mm.
- **Not fixed (task 1095, for the advisor):** (1) the last ~0.1 mm before the reach of a ball at or past r is near vertical: the grid points there still sit at their own distances, so the VERTICAL teeth there stay 0.319 mm (0.078 mm measured normal to the surface); exact iso-lines there would cost about six more lines per steep rim (over the 1.5x triangle budget); (2) the CUSP between two passes side by side (a contour's levels, terraces) stays a straight edge, as before: teeth 0.057-0.058 mm, up to 0.058 mm below the ridge (drawing every cusp: 1.03-1.33 M triangles on the panel, over budget); (3) the web 3D's settled build on the panel 16 -> 69 ms (4x; the Fusion mesh 1.40x, its triangles 1.43x).
- **Task id(s):** `1094` (measured), `1095` (rims and shank walls)
- **Fix merge sha:** pending (branch `agents/rim-1095`)
- **Guarding test file(s):** `tests/rim-carve-1095-node.test.js` (49 checks, 45 fail on main: `.evidence/1095/fail-first-base.txt`)
- **Status:** fixed in part (rims and shank walls); the steep last 0.1 mm and the cusps open
- **Family:** `bit-sim`
- **History:** reported in task 1091 (the owner's Fusion close-up); measured in task `1094`.

---

### BUG-909
- **Date / turn:** 2026-12-05 (task `1120`)
- **Reported by:** the owner (screenshot of SketchStudio, a design in inches: "seems like the saved project opened on another computer dont use the project units"; "this project had a dimension of something like 16 x 36 inches")
- **App(s) & host:** all four apps (the shared document format, settings and autosave buffer): SketchStudio, Shaper, Pen Plotter, Trace
- **Report:** a design saved on one computer opened on another showed its lengths in that other computer's unit; the owner's design read 1.437 x 0.664 in.
- **What was wrong:** (1) the design did not carry its unit: `DOC_UNIT` was a per-device setting (synced to Drive when signed in), `serializeDocument` wrote no unit, so the same file read in whatever unit the computer had (docs/FILES-AUDIT-1024.md F-08, docs/PARAMETERS-DESIGN.md O19). (2) The part did NOT shrink: the owner's diagnostic log (advisor) holds the document with its geometry already at 36.5 x 16.875 world mm (d1 36.5, d2 16.875, d3 36.5 = `d1`, d4 1.75) and a journal with 0 steps; 16.875 = 16 7/8 and 1.75 = 1 3/4 are inch numbers. It was drawn while the app's unit was mm (decimal labels show no unit, so "36.5" read the same in either), and a synced `DOC_UNIT` "in" from another device later showed it in inches. Checked (task 1120, `.evidence/1120/typed-paths-check.mjs`, the real SketchStudio in Node, code unchanged since 2026-12-01 in these paths): with DOC_UNIT "in" the Rectangle tool's W x H box (36.5 / 16.875), a formula typed in it (`d1`), the dimension edit box (20) and a dimension placed by the Dimension tool (10) all store mm (927.1, 428.625, 508, 254); with "mm" they store exactly the owner's numbers. Every stored formula carries its units (O19, `canonicalize`): no path stores a bare typed number unconverted. An inch design opened in an mm profile keeps every joint at the same world mm.
- **Cause:** `packages/core/document.js` serializeDocument (no unit in the envelope); `packages/core/settings-manager.js` `docUnit()` read only the device setting.
- **Fix:** the document carries its unit: the optional envelope field `unit` (`documentUnit`, one of #core/units.js UNITS), written by `serializeDocument(state, { hosts, unit })` and returned by `deserializeDocument`; DOCUMENT_VERSION unchanged (an older build reads geometry and hosts only and ignores the field). `#core/settings-manager.js` holds THE OPEN DESIGN'S UNIT (what `docUnit()` / `get('DOC_UNIT')` read); the `DOC_UNIT` setting underneath is the user's unit for NEW designs (`newDesignUnit()`, synced). `set('DOC_UNIT')` (Settings > Units, a host's in-memory default, the Fusion document's unit) changes both; `showDesignUnit` only the shown one; a synced or reset-elsewhere setting only the setting. `#ui/document-buffer-core.js` `readDocument` is the ONE read of a document (a stored design, a file, a tab switch, a template, an Untitled, the restore) and the one place that shows its unit: the document's own; else (an Untitled, a document saved before this) the user's unit for new designs (this device's DOC_UNIT setting), written with it at its next save. The autosave writes the shown unit (`currentDoc`), so changing the unit is a change of the design. Not undoable (it is not in the undo snapshot), as before.
- **Task id(s):** `1120`
- **Fix merge sha:** pending (branch `agents/doc-unit-1120`)
- **Guarding test file(s):** `tests/doc-unit-1120-node.test.js` (the field round-trips; the settings split; an inch design opened on an mm computer next to an mm tab; an old file opens in the device unit and its save writes it; the Units control; a synced unit; 6 checks fail on main: `.evidence/1120/node-test-before-fix.txt`), `tests/doc-unit-1120-{desktop,phone}-{studio,shaper}-live.test.js` (drawn in inches, saved to a file, opened in a fresh mm profile: labels and Settings read inches, same geometry, the mm tab mm)
- **Status:** fixed
- **Family:** `units`
- **History:** recorded as divergence F-08 (task 1024) and O19 ("a separate question for later"); reported by the owner 2026-12-05; fixed in task `1120`.

### BUG-910
- **Date / turn:** 2026-12-06 (task `1126`)
- **Reported by:** the owner, on his phone, live app (main `4fb9ca1f`): "App froze when I tried changing the stl size" ... "But changing stl size freezes" (screenshot: an STL bas-relief in inches, a Roughing with Supports Lines both ways, a Contour whose row showed the busy spinner)
- **App(s) & host:** Shaper (Prepare, the Mesh card), phone
- **Report:** changing the Size on the Mesh card froze the app.
- **What was wrong:** every committed value of the card (a typed size, EACH tap of a size stepper's − / +, a Z position, Up, Units, Orient's Done) re-sliced the whole mesh on the main thread at once: a long block, not a hang. Measured (`.evidence/1126/`, the 205k-triangle wave relief of tests/fixtures/wave-relief.js, Roughing with Supports Lines + Contour, phone 390 x 844, CDP CPU throttle 6x): one typed Width = longest main-thread task 2464 ms (desktop, no throttle: 394 ms); 5 taps on Width + = 5 re-slices queued: the taps took 22.5 s to go through. The owner's 300k-triangle coin: 1.9 to 2.0 s per change at 6x, with or without Supports / Contour (the operations derive in the paths worker, off the main thread: not the cause). Per change at 6x: sliceStl 1775 ms (the height grid meshHeightGrid 1221, the level contours 300, simplify 159, orient 79), importFusionSelection 590 (selection-edit payloadSig 176, the undo snapshot 146), Prepare's draw 184; the autosave's snapshot (document-buffer-core, ~575 ms) runs in its own later tasks.
- **Cause:** `apps/shaper/src/stl-card.js` (main `4fb9ca1f`: setSize / setZ / the presets / the stepper's commit) called `onChange` -> `apps/shaper/src/stl-import.js` reslice -> land -> `#core/stl-slice.js` sliceStl for each committed value; a tap of the stepper commits (TASK 1108's `preview` only spared a press-and-HOLD).
- **Fix:** (owner ruling 2026-12-06: "the stepper changes a preview of the stl not the actual thing and an OK button confirms") a change of the Mesh card is PENDING (`stl-import.js` edit): the card shows it at once with a "Not applied yet" line (param-hints `stlPending`) and Cancel / OK (the operation card's action-bar rules, `.stl-actions`), Prepare's canvas draws its preview (`previewOf`: the part's outline scaled, or the turned part's footprint box for another Up side; no slice); OK slices ONCE (`apply`, one undo step), Cancel / closing the card / any change of the STL sources drops it. And `#core/stl-slice.js` keeps a mesh's last relief (`reliefOf`): a Z-only change reads it again (the same payload, byte for byte).
- **Task id(s):** `1126`
- **Fix merge sha:** pending (branch `agents/stl-size-freeze-1126`)
- **Guarding test file(s):** `tests/stl-pending-1126-node.test.js` (10 stepper presses = 0 slices and 0 undo steps; OK = exactly 1 slice, 1 undo step; Cancel / closing the card / Undo = 0 slices; the result after OK = a fresh import resized straight to that size, byte for byte; the Z-only relief read again = a fresh slice, byte for byte; fails on main: 10 presses = 10 slices), `tests/stl-pending-1126-live.test.js` (desktop 1280 x 800 and phone 390 x 844: the same counts in the real page, the preview drawn, a held stepper previews live, Cancel / OK 44 px on a phone)
- **Status:** fixed
- **Family:** `stl-relief`
- **History:** reported by the owner 2026-12-06; fixed in task `1126` (the owner's ruling made the card's changes pending until OK).

### BUG-911
- **Date / turn:** 2026-12-06 (task `1130`)
- **Reported by:** the owner, phone screenshot (`.evidence/1130/owner-phone-card.png`: a Roughing card, Heights tab, on a relief): "the menu still hides part of the form"
- **App(s) & host:** Shaper (Prepare, the operation's card), phone (and desktop for the note band)
- **Report:** the card's rows ended in a hard cut through the "floor allowance" field, then an empty black band (~55 px) above Preview / Cancel / OK; the Depth field showed "From n" with its unit over it.
- **What was wrong:** (1) the rows' scroll box lost ~58 px to an EMPTY note area: the area under the rows was three lines high always (TASK 813: so a note appearing moves no row), and kept its room when the card was as tall as its column; (2) the rows continued below the fold with nothing telling the user; (3) the Depth field's word placeholder ("From model") was laid out in the number's 5.2ch box (43 px), clipped, the unit over it.
- **Cause:** `apps/shaper/index.html` `.cut-note { height: 4.2em }` (always, empty or not) + its wrap's flex gap; `.cut-mid .cut-num { width: 5.2ch }` for every field, whatever it shows; no fade on the rows' box (only the note area had one, cut-panel.js).
- **Fix:** an EMPTY note area is the first thing to give way when the card is as tall as its column (its wrap shrinks first: `.cut-note-wrap:has(> .cut-note:empty)`; TASK 813's reserved three lines stay where the card has room); the rows' box gets a fade + chevron sign like the note area's (cut-panel.js `moreBelow`, ONE rule for both); a field showing its placeholder takes the room the stepper box leaves (`.cut-mid .cut-num:placeholder-shown`). Same task (owner rulings): the card's shape chip rows are gone (a click on the canvas adds / removes a shape), and the Mesh card is not shown while an operation is open (more room for the form).
- **Task id(s):** `1130`
- **Fix merge sha:** pending (branch `agents/card-clip-1130`)
- **Guarding test file(s):** `tests/card-clip-1130-live.test.js` (390 x 844, 360 x 640, 1280 x 800; Roughing and Contour, each tab: gap form-to-bar <= 12 px, last row clear of the bar, fade exactly while rows continue, placeholder in full beside the unit, no shape chips, shape toggled by canvas taps, Mesh card absent while open / back after)
- **Status:** fixed
- **Family:** `layout-overlap`
- **History:** reported by the owner 2026-12-06 ("still": the phone card's ~56 px strip was noted before, never fixed); fixed in task `1130`.

### BUG-916
- **Date / turn:** 2026-12-06 (task `1140`)
- **Reported by:** the owner, on his phone, live app: a detailed relief with a Roughing (generated, shown in the 3D Review) and a Contour that took minutes; he deleted the Contour and the Simulation's 2D view stayed empty with "Waiting for 1 operation to finish", the 3D Review's animation bar greyed: "I deleted the contour.. why do you think there is one" (screenshots in the main checkout's `.evidence/1140/owner-2d-waiting.png`, `owner-anim-greyed.png`)
- **App(s) & host:** Shaper (Prepare, the Simulation stage), phone (every host of the Shaper page: its paths worker)
- **Report:** after deleting an operation whose paths were generating, the Simulation's views waited for an operation that no longer existed.
- **What was wrong:** two things. (1) The deleted operation's job was never dropped: the stage's list of wanted signatures (prepare-stage.js keepWanted) added `generatedSigs()`, the last signature of EVERY item ever generated, the deleted operation's included, so its job stayed in flight and `idle()` waited for it. (2) Even a dropped job keeps the worker busy: the worker runs jobs one at a time and a running job cannot be taken off its queue, so every job asked after it (the 2D view's export, a Roughing asked again) waited behind it. Measured (`.evidence/1140/`, a 120 mm test dome, real worker thread in node): the 2D view's file came 20774 ms after the Contour was deleted (its whole run); with a Roughing queued behind it, "Waiting for 1 operation to finish" (the Roughing, behind the dead Contour) for 22097 ms. Phone page: the 2D view empty for 15038 ms after the deletion.
- **Cause:** `apps/shaper/src/prepare-stage.js` keepWanted (`generatedSigs()` of every item); `apps/shaper/src/op-paths.js` (a dropped running job finishes; nothing replaces the worker).
- **Fix:** `generatedSigs(items)` returns the plan's items' signatures only (a deleted operation's job is dropped). The worker posts `{ type: 'started', id }` as each job begins (op-derive.js createPathsServer; the page cannot otherwise tell a dropped job that was taken off the queue from one running). op-paths.js REPLACED: when the job the worker runs is no longer wanted and another job waits, the page restarts the port (`port.restart()`: workerPort takes a factory, shaper-app.js passes `() => new Worker(...)`; localPort models it) and posts the waiting jobs to the new worker under new ids with their inputs; the results cache, the out-of-date memory and the waiters' promises stay; an answer of the old worker that still arrives names an old id: ignored. Log line (cam): "worker replaced: job pN (type operation) was running and no longer wanted; M jobs re-posted".
- **Task id(s):** `1140`
- **Fix merge sha:** pending (branch `agents/dead-job-1140`)
- **Guarding test file(s):** `tests/dead-job-1140-node.test.js` (a deleted running Contour: dropped, the worker replaced when an export waits, the export resolved once, the Roughing's result kept, the late answer ignored, the log line; a Roughing queued behind it: re-posted, "Waiting for 1 operation to finish" counts the Roughing only, every waiter resolved once; a job taken off the queue never replaces the worker; the in-process ports' restart; the real worker thread: the 2D view's file in 1998 ms, budget 10000; fails on the base: `.evidence/1140/node-test-on-base-fails.txt`), `tests/dead-job-1140-live.test.js` (phone 390 x 844, CPU throttle x4: a running Contour deleted by its row's hold menu, the 2D view drawn in 2.1 to 3.0 s, budget 8000 ms, never a waiting line, the animation bar's Preview all enabled, the log line), `tests/op-paths-817-node.test.js` (an edit while a job runs: the old job's late answer ignored)
- **Status:** fixed
- **Family:** `export-svg`
- **History:** reported by the owner 2026-12-06; fixed in task `1140`.

---

### BUG-918
- **Date / turn:** 2026-12-06 (task `1147`)
- **Reported by:** the owner, on his iPad in Chrome (iOS = WebKit): "In iOS double tapping ops don't open edit window"
- **App(s) & host:** Shaper Prepare's Operations list; the same listener in Shaper's Review fit, the sketch-name rename (shared Design panel) and Pen Plotter's canvas (end polyline) and toolpath rows (target editing); iOS
- **Report:** a double tap on an operation's row does nothing (it opens its card with a mouse and on Android).
- **What was wrong:** the row listened for `dblclick`; iOS WebKit does not send a reliable `dblclick` for a touch double tap (WebKit bug 301558: "dblclick is not dispatched on a double tap even when the Window has a listener"). Sources disagree on whether `touch-action: manipulation` changes this; not verifiable here (no iOS).
- **Cause:** `apps/shaper/src/op-list.js` (and four more places) listened for `dblclick`.
- **Fix:** ONE detector, `packages/ui/double-activation.js` (`bindDoubleActivation`): two `click` activations of the same target (named by a key: a list re-renders its rows on the first click) within 500 ms and 22 px; a press that dragged, or a keyboard click, does not count; mouse, pen and touch alike; no `dblclick` is listened to, so it cannot fire twice. Used by the Operations row, the Review's fit, the sketch rename, Pen Plotter's canvas and toolpath rows. `.ops-pick` gets `touch-action: manipulation`. The canvas's own double click (selection-tools.js) was already press-based and is unchanged.
- **Task id(s):** `1147`
- **Fix merge sha:** pending (branch `agents/ios-dbltap-1147`)
- **Guarding test file(s):** `tests/double-activation-1147-node.test.js`, `tests/double-tap-1147-live.test.js` (phone, real touch, dblclick suppressed in the page)
- **Status:** fixed (iOS not yet confirmed by the owner)
- **Family:** `touch-input`
- **History:** reported 2026-12-06; fixed in task `1147`.
### BUG-912
- **Date / turn:** 2026-12-06 (task `1124`; found and fixed)
- **Reported by:** task `1124`'s run of the 1076 hunt (`tests/rough-contour-hunt-1076-node.test.js`) on 0.05 mm levels; task `1123` E (hairline overcuts in the 3D Review at steep walls, never in the file)
- **App(s) & host:** Shaper (Prepare's drawn footprint, the 3D Review, the Paths view: a relief Contour's drawn centre path), all hosts of the page
- **Report:** the hunt's dome, Contour (1/8 in ball nose) with Smoothing off: `dome smoothing off: e no cut past the surface  Roughing 0.000 mm, Contour 1.204 mm` (2.101 mm with Adaptive heights off and a 0.05 mm step; 5.909 mm with the fill rings): the measured carve dug a needle a whole bit radius into the dome; the file's lines lay where they should (the line 1.019 mm INSIDE the material, its centre path 2.6 mm off the point).
- **What was wrong:** a contour's centre path, as the app draws it (and as the hunt's own measure offset it), dipped back to one vertex of the line: a needle into the material.
- **Cause:** `packages/core/stepped-cut.js` contourCentres (the drawn `centers`) offset the written line with Clipper's offsetPolygonRound as it is: at a concave vertex in line with its neighbours (here 65 -> 66 -> 67, a cross product of -0.0001) Clipper keeps the vertex itself in the offset, a zero-area needle its union does not remove (the smoothed rings were cleaned for this since task 1082, `cleanPts`; the plain loops were not). The 0.05 mm levels have many such vertices; the export is not affected (the Origin offsets the line itself).
- **Fix:** the DRAWN centre path is made by `drawnCentres` (stepped-cut.js): the line cleaned first (Clipper's CleanPolygon, as `cleanPts`), then offset ONE-SIDED (pushed off the material by what its round joins and its reduction may take back: never nearer the material than the Origin's path, at most 0.11 mm farther: task 1123 E's hairline). The bit room rule keeps reading contourCentres (what the file writes is unchanged). The hunt's file measure (`tests/helpers/rough-contour-hunt.js` lineCentres) cleans the line the same way.
- **Task id(s):** `1124`
- **Fix merge sha:** pending (branch `agents/exact-relief-1124`)
- **Guarding test file(s):** `tests/rough-contour-hunt-1076-node.test.js` (dome smoothing off: Contour 0.000 mm after, 1.204 before), `tests/exact-relief-1124-node.test.js` (every drawn centre point at least r + its Offset off its line), `tests/helpers/opfirst-corpus.js` (DRAWN_CENTRES_1124: the 14 corpus cases with a relief Contour, their file unchanged, the same check)
- **Status:** fixed
- **Family:** `bit-sim`
- **History:** found and fixed in task `1124`.

### BUG-913
- **Date / turn:** 2026-12-06 (task `1124`; found and fixed)
- **Reported by:** task `1124`'s run of the 1076 hunt (`tests/rough-contour-hunt-1076-b-node.test.js`) on 0.05 mm levels
- **App(s) & host:** Shaper (a relief Contour's file), all hosts of the page
- **Report:** the hunt's wave part, Contour (1/8 in ball nose, Smoothing 0.05, a level every 0.05 mm: Adaptive heights, or off with a 0.05 mm step): `wave contour: a no cut past the surface (file)  worst 0.281 mm over 11.36 mm² {"x":41.05,"worldY":-45.85,"carved":6.039,"surface":5.745}`: the 6.05 mm level's 14-point island loop, cut alone, swung its bit 0.28 mm into the wood round the trough it stands in.
- **What was wrong:** a smoothed island standing in a trough (a hole of its level) and touching the trough's wall was never joined to it: the Origin offsets the two lines one at a time, and the island's pass entered the wood beyond the wall.
- **Cause:** `packages/core/stepped-cut.js` bridgesOf (task 1082: two loops bordering the same free space nearer than 2 (r + Offset) are bridged) read the space an island borders from its FIRST point only (inside the hole or not): the smoothed island's curve met the hole's (gap 0.00 mm) with its first point just outside it, so it was read as bordering the outside and never bridged.
- **Fix:** bridgesOf: an island lies in a hole when ANY of its points does (its box meeting the hole's); the touching island and the trough's wall are bridged into one loop (a 0.01 mm square over the touch, BUG-772's rule). Every corpus case's file is unchanged (opfirst corpus, 1076 hunts).
- **Task id(s):** `1124`
- **Fix merge sha:** pending (branch `agents/exact-relief-1124`)
- **Guarding test file(s):** `tests/rough-contour-hunt-1076-b-node.test.js` (wave contour: a no cut past the surface: 0.000 mm after, 0.281 before)
- **Status:** fixed
- **Family:** `toolpath-geometry`
- **History:** found and fixed in task `1124`.

---

### BUG-930
- **Date / turn:** 2026-12-08 (task `1160`)
- **Reported by:** owner (Android Chrome phone, Shaper's Design tab, Coincident): "When I hover a second selection with a constraint tool I expect it to apply ... select one point, hover-select the second"; and "hover select doesn't deselect ... I can continue to use coincident with other geometry and the hover selection is still highlighted"
- **App(s) & host:** the shared Design tab (SketchStudio, Shaper, Pen Plotter, Trace), a touch screen, every constraint tool (Coincident, Horizontal / Vertical, Parallel, Perpendicular, Collinear, Tangent, Equal, Midpoint, Symmetric)
- **Report:** tap a first point, press on empty ground and drag onto a second target (it lights), lift: nothing is applied; and what was lit stays lit.
- **What was wrong:** (1) a design gap in the touch press: a finger's press is held until it lifts or leaves its 8 px circle (TASK 1030), and a finger that left the circle pressed the tool AT THE SPOT IT WENT DOWN (`input-manager.js` releaseHeldTouch). A constraint tool picks on the press, so the owner's press on empty ground picked nothing, and the lift (the drag's end, the lit target) was never read. A tap on the same target picks. (2) a finger hovers only while it is down, but nothing cleared the hover state (`hoveredJoint / hoveredShape / hoveredConstraint`) when it lifted or was cancelled: touch has no pointerleave. Display only: picks read the snap (toolSnap), not the hover; only the lock button's target (`lock-state.js`) reads `hoveredShape`.
- **Cause:** (1) `releaseHeldTouch` for a finger that moved away pressed at the press point for every tool. (2) no clear of the hover state at a touch lift / cancel.
- **Fix:** (1) for a constraint tool (`CONSTRAINT_TOOLS`) a finger that leaves its circle before the hold timer is a `dragPick`: the pick is the very press a tap makes, run with the lift's own coordinates (`runPointerDown(e)` at the pointerup), so it takes the candidate there with the tool's own picks; a drag that ends on nothing picks nothing and keeps the pick already made; a second finger drops it (pinch). A hold of 500 ms first, and the mouse, are unchanged. (2) `endTouchPress` (the touch lift / cancel / pinch lift) calls `clearHover(state)`.
- **Task id(s):** `1160`
- **Fix merge sha:** pending (branch `agents/hover-pick-1160`)
- **Guarding test file(s):** `tests/constraint-drag-pick-1160-node.test.js` (fails on main 8db843ce: the lift made nothing; the hover stayed lit), `tests/constraint-drag-pick-1160-live.test.js`
- **Status:** fixed (pending merge)
- **Family:** `ui-input`
- **History:** reported by the owner 2026-12-08; reproduced and fixed in task `1160`.

### BUG-923
- **Date / turn:** 2026-12-08 (task `1156`)
- **Reported by:** the merge gates (op-list-743-live failed in five gates in two days: "the drag moved Outside above the deep pocket" / "drag 2: Outside / deep pocket left unswapped")
- **App(s) & host:** Shaper, the Operations list (Prepare's and the Simulation card's: one component), every platform; a phone shows it most (paths take seconds)
- **Report:** dragging an operation while something finishes calculating drops the row back where it was.
- **What was wrong:** a drag was ended by any repaint of the list. Every path that repaints it (a paths job's result `prepare-stage.js` onPathsChange -> refreshCutPanel, a plan edit, the spinner timer `spinLater`, a tap's lit row `onPick`, the Simulation card's `planChanged` / `enterReview`) ends in `createOpList().refresh()`.
- **Cause:** `apps/shaper/src/op-list.js` refresh() began with `endDrag()` and then replaced every row, so the dragged row was gone and the pointerup found no drag.
- **Fix:** a refresh asked for while a drag is live is held (`repaintWanted`) and done once by `endDrag()` when the drag ends (drop or cancel); the drop's own move is made first, so its repaint is that one. The dragged row, its marks and the drop target stay valid during the drag. The idle-paths waits in op-list-743-live (task 1132's workaround) are removed.
- **Task id(s):** `1156`
- **Fix merge sha:** pending (branch `agents/drag-refresh-1156`)
- **Guarding test file(s):** `tests/op-list-drag-repaint-1156-node.test.js` (fails on main 202e9b1d: the dragged row is replaced at the first refresh), `tests/op-list-743-live.test.js`
- **Status:** fixed (pending merge)
- **Family:** `ui-input`
- **History:** found by the 1132 / 1142 gates; reproduced and fixed in task `1156`.

### BUG-925
- **Date / turn:** 2026-12-08 (task `1157`)
- **Reported by:** the owner, on his phone, live app (07:48): "Stock and pocket gets a spinner that doesn't seem to end"; "I edit the path to be valid but it won't calculate either, but a refresh now loads when the paths are valid"; his Simulation "Waiting for 1 operation to finish" for good
- **App(s) & host:** Shaper (Prepare's rows, the Simulation stage, the exports), every host; the page's paths worker
- **Report:** after one module fetch failed (his report: `Failed to fetch dynamically imported module ... OrbitControls.js`, `paths worker failed`), every row spun for good and nothing calculated until a reload.
- **What was wrong:** the paths worker raised an `error` event (its script or an import did not load). The port failed the jobs it held but KEPT that worker as the port's worker (op-paths.js workerPort), so every later job was posted to a worker that never answers: in flight for good (his report: an export posted 35 minutes before), rows spinning, the Simulation waiting. The failed jobs' error was also filed as their result for good (content-addressed), so even a fresh worker would not have been asked again for the same inputs.
- **Cause:** `apps/shaper/src/op-paths.js` workerPort (`onerror` -> onFail only; the worker kept; no bound on a worker that never loads) and setPathsPort's failure handler (an error result filed per job).
- **Fix:** workerPort discards a failed worker (terminate) and makes ONE fresh worker for the next job; the worker says `ready` (paths-worker.js) and a worker not ready within LOAD_MS (30 s) has failed; two failures before it was ever ready give the port up (no retry loop; its jobs end at once) until Recalculate restarts it. failAll: every job ends with an outcome, nothing stays in flight (exports reject); a paths job's item reads OUT OF DATE (the existing mark: nothing is filed as a result; Recalculate asks again), the page is told (onFailure: Prepare's notice "Could not work out the paths: the calculator did not load. Check your connection, then press Recalculate.").
- **Task id(s):** `1157`
- **Fix merge sha:** pending (branch `agents/sim-wait-1157`)
- **Guarding test file(s):** `tests/paths-worker-failed-1157-node.test.js` (fails on main: no onFailure; a fake worker that fails to load, never says ready, fails twice)
- **Status:** fixed (pending merge)
- **Family:** `export-svg`
- **History:** reported by the owner 2026-12-08; fixed in task `1157`. Not caused by task 1156 (its held repaint): the cam report shows the worker failure.

### BUG-924
- **Date / turn:** 2026-12-08 (task `1157`; the same on 2026-12-06 after a page refresh)
- **Reported by:** the owner, on his phone, live app (a relief with a Roughing and a Contour): the page opened on the Simulation stage shows the uncut board and "Waiting for 1 operation to finish" for good; Prepare shows nothing calculating (both rows have their words and paths). "if its calculating in simulation and not in prepare it isnt normal"
- **App(s) & host:** Shaper, the Simulation stage's 3D view, every platform (a slow device or a slow load of three.js shows it)
- **Report:** a reload on the Simulation stage leaves the 3D board built from some of the paths (or none) and the wait line standing, after every path is made.
- **What was wrong:** the page opened on that stage enters the 3D view twice a moment apart (shaper-app.js enterReview): first with the empty design the page starts with (nothing to wait for; it then loads three.js, `await mountReviewView`), then with the restored design (it waits for its paths). The first call came back from loading three.js and, with no check that a later call had replaced it, built the restored design's board BEFORE its paths were generated. The 3D view files a board under the design's signature (review-view.js refresh(sig); reviewSig has no paths in it), so the second call, its paths done, found the view "up to date" and drew nothing. Prepare's rows read the paths, so they were fine. Measured on main with three.js delayed 3 s: the board built with 666166 triangles (the Roughing only) while the Contour was generating, and stayed so after it finished (the carved board has 461308 + the Contour's: tests/sim-wait-1157-live.test.js).
- **Cause:** `apps/shaper/src/shaper-app.js` enterReview: `if (call !== reviewCall) return;` was checked once, after the paths wait, never after `await mountReviewView(...)`; two calls needing the view could also mount it twice.
- **Fix:** the 3D entry is one declared sequence, `apps/shaper/src/review-enter.js` enterThreeD (wait for the paths, the view, build) with the last-call check after EVERY wait, and `createViewMount` (the view mounted once, shared by the calls waiting for it); shaper-app.js enterReview ends with it.
- **Task id(s):** `1157`
- **Fix merge sha:** pending (branch `agents/sim-wait-1157`)
- **Guarding test file(s):** `tests/review-enter-1157-node.test.js` (fails on main: no review-enter.js; with the check after the view removed: the first call builds with 1 path job generating), `tests/sim-wait-1157-live.test.js` (red on main, desktop and phone: the page reloaded on the Simulation stage with three.js arriving late)
- **Status:** fixed (pending merge)
- **Family:** `export-svg`
- **History:** reported by the owner 2026-12-06 and 2026-12-08; reproduced and fixed in task `1157`. Not fixed here: `reviewView.refresh(sig)` still skips a build whose signature is the last one built, and the stock card's typed thickness (shaper-app.js stock card onChange) still refreshes the view without waiting for the paths (the same class of early build; no report of it).

### BUG-926
- **Date / turn:** 2026-12-08 (task `1161`)
- **Reported by:** the owner (phone, Shaper's Design tab): "There's a useless point in empty space that's placed, with dim tool" / "I mostly was trying to select the dim I had placed but instead points are inserted" (report + screenshot, .evidence/1161, not committed)
- **App(s) & host:** every host's Design tab (shared), the Dimension tool; a phone shows it (no hover after a finger lifts)
- **Report:** a dark dot stays on empty ground after a Dimension tool tap that misses everything.
- **What was wrong:** it was no point (the document had no such joint): it was the GRID-snap indicator. `packages/ui/input-manager.js` updateSnapTarget gave the Dimension tool (listed among the snapping tools) the grid fallback, though none of its picks takes a grid point; `packages/ui/svg-renderer.js` draws a grid snap as a filled dot (#2563eb = --sk-constraint-stroke #1F2937, opacity 0.8, r 4 px) and on touch nothing clears it after the lift.
- **Cause:** `packages/ui/input-manager.js` updateSnapTarget, the grid fallback `if (!target)`.
- **Fix:** no grid fallback for the Dimension tool (`if (!target && !isDimensioning)`); it keeps snapping to what it can pick (points, curves, dimensions).
- **Task id(s):** `1161`
- **Fix merge sha:** pending (branch `agents/dim-weird-1161`)
- **Guarding test file(s):** `tests/dimension-tap-existing-1161-node.test.js` (checks C, C2: a grid dot drawn and a grid snap held after the lift on main 8db843ce)
- **Status:** fixed (pending merge)
- **Family:** `snap-not-applied`
- **History:** diagnosed in task `1161` from the owner's report (touch trace 111.366 s: a tap 0.6 px outside the 590 label's hit box).

### BUG-927
- **Date / turn:** 2026-12-08 (task `1161`)
- **Reported by:** the owner (same report): taps on a dimension he had just placed, with the Dimension tool still active, did not select it
- **App(s) & host:** every host's Design tab, the Dimension tool, touch and mouse
- **Report:** with the Dimension tool active, a tap on an existing dimension's label or line does nothing visible (or starts a new dimension on a curve nearby).
- **What was wrong:** the Dimension tool's press on an existing dimension (`packages/ui/input-handlers/dimension-tool.js` section 1) saw only the DOM element `.dim-label` (not the label's 24 px hit box, not its dimension line), and a single press only started a label drag: never a selection; its double click was a second copy (400 ms, no slop) of the Select tool's rule (500 ms, 5 px mouse / 22 px finger).
- **Cause:** `dimension-tool.js` dimensionPointerDown section 1 (its own label handling instead of the Select tool's press and the existing label-or-line pick).
- **Fix:** the press goes through the Select tool's press on a dimension (`selection-tools.js` pressDimensionWithTool / pressOnDimension: selects it, drags its label, the second press of a double click edits its value); the dimension under the press is the value box's pick (`numeric-input-manager.js` dimensionAt, task 866: the label, its box, its dimension / leader line not lying on geometry). The Select tool is unchanged (it still cannot pick a dimension line: reported). While a value box is open a press on a dimension still inserts its name (task 866's capture listener runs first).
- **Task id(s):** `1161`
- **Fix merge sha:** pending (branch `agents/dim-weird-1161`)
- **Guarding test file(s):** `tests/dimension-tap-existing-1161-node.test.js` (checks A, B fail on main 8db843ce: selected 0), `tests/dim-ref-click-866-node.test.js`
- **Status:** fixed (pending merge)
- **Family:** `ui-input`
- **History:** diagnosed in task `1161`; Fusion's help documents only "double-click to edit" an existing dimension; what a SINGLE click does with Sketch Dimension active is to be confirmed in Fusion by the owner.

### BUG-928
- **Date / turn:** 2026-12-08 (task `1161`)
- **Reported by:** the advisor reading the owner's report (task `1161`): `"__placing": false, "__asksSecondPick": true, "__newlyPlaced": ...` in the saved document
- **App(s) & host:** every host (the document, the autosave's change signature, the diagnostic journal)
- **Report:** the Dimension tool's editor flags are saved in the document and in every journal patch of a placed dimension.
- **What was wrong:** `packages/core/document.js` serializeDocument wrote each constraint as the live object (`...c`), and the Dimension tool keeps its placement state on the live record (__placing, __asksSecondPick, __newlyPlaced, __birthHistoryLength, __editing, __keyboardPlaced, __restoredDimension, __lockDimMode). A load or an undo drops them (the registry's record never keeps them), so only saved files and the journal carried them.
- **Cause:** `packages/core/document.js` serializeDocument, the constraints' spread.
- **Fix:** ONE declared list `EDITOR_SESSION_KEYS` in `packages/core/constraints.js` (beside the record declaration); serializeDocument (the saved document and the journal's snapshots) writes each constraint without them. A document with none of them serialises byte-identically (153 documents of the tests' JSON files). The render caches (glyphPos, __visible, __showGlyph) are still written (the advisor's ruling: dropping them is its own decision).
- **Task id(s):** `1161`
- **Fix merge sha:** pending (branch `agents/dim-weird-1161`)
- **Guarding test file(s):** `tests/dimension-flags-1161-node.test.js` (fails on main 8db843ce: __placing, __asksSecondPick, __newlyPlaced, __birthHistoryLength, __editing in the document and the journal)
- **Status:** fixed (pending merge)
- **Family:** `storage-lifecycle`
- **History:** diagnosed in task `1161`.

### BUG-929
- **Date / turn:** 2026-12-08 (task `1161`)
- **Reported by:** the advisor reading the owner's report (task `1161`)
- **App(s) & host:** every host's solver (drags, dimension edits)
- **Report:** dragging one shape writes 1e-16 .. 1e-28 changes to the joints of an unconnected shape (the rounded rectangle's j244 j246 j252 j253 j249 j250 in journal seq 17, 20, 22), and the render caches that follow them (a radius label's glyphPos y).
- **What was wrong:** the solver is ONE global LM system; every iteration's step also moves the variables whose rows are already satisfied (by float noise), and `packages/core/solver/engine.js` _unpack writes every free variable back.
- **Cause:** `packages/core/solver/engine.js` _solve / _unpack (lines 391-404).
- **Fix:** none yet (solver-level; options in task 1161's report: solve per connected component, or write back only the variables of the components the solve changed, or a journal compare tolerance).
- **Task id(s):** `1161`
- **Fix merge sha:** none
- **Guarding test file(s):** none yet
- **Status:** open
- **Family:** `solver`
- **History:** found in task `1161` (stopped there by the task's rule: a solver change with wider effects).

### BUG-919
- **Date / turn:** 2026-12-07 (task `1143`; found by task `1145`)
- **Reported by:** task `1145` (the owner's Green Man relief, a second Roughing with a small bit): a spot left at the FULL board height, a 2.3 x 1.9 mm post standing 11.3 mm over the model
- **App(s) & host:** Shaper, a Roughing of a relief part (an STL / OBJ / 3MF), every platform
- **Report:** a post of wood left standing where the model is deep.
- **What was wrong:** the polygon Roughing (`packages/core/stepped-cut.js` levelsRoughing, Terraces) wrote each terrace piece as a pocket and DROPPED a piece no pocket could cut: narrower than the Origin's room (the bit-room rule), a sliver under the drawing tolerance, or narrower than Min terrace width. The spots whose floor was that level were then cut by no level at all: left at the board's height when no shallower piece covered them.
- **Cause:** a terrace piece made in FLOOR space (the spots whose floor is that level) and dropped when the bit's centre had no room in it; nothing else cut its spots.
- **Fix:** a relief part's Roughing is computed on the part's HEIGHT GRID (`packages/core/relief-rough.js`, task `1143`): the terraces are made in the bit's CENTRE space (the nodes where the bit's centre stands at a level and at no deeper one), every node of every terrace is cut by a pocket (whose Origin centre region holds it) or by a loop along the terrace's centreline (within a cell), nothing is ever dropped; a spot no level reaches (a hole of the part narrower than the bit) is counted and said in the card note. A Roughing without the part's mesh (a Fusion part's levels) keeps the polygon engine.
- **Task id(s):** `1143`
- **Fix merge sha:** pending (branch `agents/relief-rough-1143`)
- **Guarding test file(s):** `tests/relief-rough-1143-node.test.js` (the post case: every terrace node cut, COMPLETE and "nothing dropped" by an independent simulator)
- **Status:** fixed (pending merge)
- **Family:** `relief-roughing`
- **History:** found 2026-12-06 by task `1145`; fixed in task `1143`.

### BUG-920
- **Date / turn:** 2026-12-07 (task `1154`, building its rest-Roughing fixture)
- **Reported by:** task `1154` (worker seat), not the owner
- **App(s) & host:** Shaper (`packages/core/relief-rough.js` + `packages/core/stepped-cut.js` deriveLevelsCuts), node
- **Report:** task 1145's post case as an STL (a 3 mm trench 10 mm deep in a plateau, `tests/rest-rough-1154-node.test.js`'s part with the trench 3 mm wide) roughed with a 1/16 in end mill (step 1 mm, the Roughing's default Smoothing 0.1): the trench is NOT cut (its level 10 mm is not among the written levels: 12.5, 6, 3, 5, 7, 12) and the Roughing's `left` says nothing (posts 0): 10 mm of wood stands in it, silently.
- **What was wrong (found, not fixed):** the grid engine alone (`reliefRoughing` on the same mesh and inputs, `.evidence/1154/dbg-trench.mjs`) writes a pocket at 10 mm over the trench (box x 30.4..32.6) and counts no post; the app's derivation of the same record does not write it. Hypothesis (unverified): the pocket's outline is narrower than the bit + its Origin keep-back (2 x (0.79 + 0.40) = 2.38 mm of a 2.5 mm flat floor, less the Smoothing's share and the one-sided reduction), so the bit room rule (`bitHasRoom`, TASK 1083) drops it AFTER the engine counted its nodes as cut: no post is reported for a spot nothing cuts (task 1145's defect class).
- **Cause:** not established (see the hypothesis).
- **Fix:** none yet (task 1154 is not about it: its rest-Roughing fixture uses a 4 mm trench).
- **Task id(s):** `1154` (found)
- **Fix merge sha:** none
- **Guarding test file(s):** none yet
- **Status:** open
- **Family:** `toolpath-geometry`
- **History:** found 2026-12-07 by task `1154`.

---

### BUG-917
- **Date / turn:** 2026-12-06 (task `1144`)
- **Reported by:** the owner, on his iPad in Chrome (iOS), Shaper > Mesh > the iOS document picker on a Google Drive folder: every file greyed out, the .stl files too ("iOS won't add stl")
- **App(s) & host:** every app's file pick through the `<input type=file>` fallback (Shaper Open / Insert mesh, project Open, Import SVG / DXF); iOS (Chrome there is WebKit)
- **Report:** no file can be picked.
- **What was wrong:** iOS has no `showOpenFilePicker`, so `browserFileSeam.open` used `<input type=file accept=".stl,.obj,.3mf,model/stl">`. iOS turns `accept` into type identifiers; WebKit bug 229456 ("the user is dropped into the file browser but without the ability to actually select any files (they are grayed out)", with `accept="*/*"`) and 279606 ("on iOS, it seems we can only filter by MIME type") show the filter is not extension based; a type iOS does not know matches nothing.
- **Cause:** `packages/ui/project-file.js` browserFileSeam.open set `input.accept = spec.exts.join(',') + ',' + spec.mime`.
- **Fix:** the fallback input sets no `accept` (every file is pickable); the callers already refuse a wrong file (mesh: "is not a file Shaper can open ..."; project: ProjectFileError; SVG / DXF: "Import failed: ..."). showOpenFilePicker's `types` unchanged. Desktop Firefox / Safari now list all files in this picker, not a filtered list. Not verifiable here: iOS (the owner will try it on the iPad).
- **Task id(s):** `1144`
- **Fix merge sha:** pending (branch `agents/ios-file-pick-1144`)
- **Guarding test file(s):** `tests/file-pick-no-accept-1144-node.test.js` (fails on main: the input has an accept attribute)
- **Status:** fixed (iOS not yet confirmed by the owner)
- **Family:** `file-open`
- **History:** reported 2026-12-06; fixed in task `1144`.

### BUG-914
- **Date / turn:** 2026-12-06 (task `1136`)
- **Reported by:** the owner, on his phone, live app, a detailed STL relief in Shaper: toolpaths "taking forever" (two rows spinning 7 minutes), the page RELOADED by itself in between (his log: two different page loads: Android dropped the tab), a card's OK that ignored taps while the form still scrolled.
- **App(s) & host:** all four apps (the shared document buffer); the cost is Shaper's (a mesh relief), phone
- **Report:** the page was slow and reloaded itself on a big relief; a card's OK did not take a tap.
- **What was wrong:** the document buffer (`packages/ui/document-buffer-core.js`) read the WHOLE document (`currentDoc`: the sketch + the host's sidecar, the STL mesh text and the relief's levels included) and turned it into JSON two or three times per tick on a document nobody touched: the poll every 1.5 s (`saveWorkingBuffer` -> `captureBufferSnapshot`: `fullDoc()` + `JSON.stringify(payload)`, every aside tab's document included; then `currentDoc()` + `docChangeSig`), and every refresh of the tab strip (`document-tabs.js` refresh every 500 ms -> `tabs()` -> `needsSavePrompt` -> `activeContent` -> `fullSigNow`, an Untitled only). Measured by task 1136 (`.evidence/1136/measure-before.json`, Shaper, a named design on the fake Drive, a 204k-triangle synthetic relief: the document 10.2 MB, its mesh text 9.8 MB; phone 390 x 844, CDP CPU throttle): per 10 s IDLE, main-thread busy 585 ms at x4 and 1030 ms at x6 (script 317 / 549 ms), 117 / 137 MB allocated, one 67-78 ms long task per tick at x6. Task 1124 measured 3050 ms over a 28 s generation at x4; task 1131 2.1 s in 6 s idle at x6 on a 9 MB synthetic. The page busy, taps late; each read allocated the whole document again (memory pressure: Android dropped the tab, the page reloaded and the generation restarted).
- **Cause:** the buffer had no change counter: its change signature was the JSON of the whole document, rebuilt on a timer.
- **Fix:** THE DOCUMENT VERSION (`document-buffer-core.js`): the document is read only when a signal says it may have changed (the sketch history, the user's input on the page, the DOC_UNIT setting, the host's own revision `hostRevision`, the buffer's own loads), the read kept for that version; a signal is followed at the next tick and every tick after while the document still moves; a read in the signal's own task is never kept; an explicit save (flush, a tab put aside, the page hidden) reads anew. The open-tabs snapshot is compared by KEY (the active document's content signature, an aside tab's document object) and built in full only when it changed. Shaper declares its sidecar's revision (`shaper-doc.js shaperDocRevision`: each store's change mark). A large immutable value enters a signature by the hash kept beside it (`#core/document.js BLOB_HASH_SUFFIX`): the mesh text by `meshHash` (`#core/stl-slice.js meshSig`, once per mesh), a relief's levels by `levelsHash` (once per levels array); saves still write the text. Pen Plotter and Trace (a sidecar, no revision) keep the old per-tick read (their documents carry no large value). After (`.evidence/1136/measure-after.json`, the same run on the branch): per 10 s idle 396 ms at x4 / 538 ms at x6 busy, of it script 64 / 50 ms (0.6 / 0.5 %), 0.1 MB allocated, no long task, heap 19.2 MB (was 38.7).
- **Task id(s):** `1136`
- **Fix merge sha:** pending (branch `agents/buffer-poll-1136`)
- **Guarding test file(s):** `tests/buffer-version-1136-node.test.js` (idle 0 reads; every way a document changes saved / prompted: an edit, Undo, Redo, an operation / support edit, a Mesh card OK, a ShaperHub answer, the unit, a change after an input, an Untitled's prompt and rename, a tab switch, a Drive conflict, a restore, an old-format buffer; the hash rule; fails on main: docChangeSig is not exported, and main reads the document at every tick), `tests/buffer-version-1136-live.test.js` (the real page: 6 s idle = 0 calls of captureShaperDoc / docChangeSig / readDoc by CDP precise coverage; a Roughing, a Mesh card Z, the unit saved; the stored mesh and levels carry their hashes; a reload restores and saves nothing)
- **Status:** fixed
- **Family:** `storage-lifecycle`
- **History:** reported by the owner 2026-12-06; cause found by tasks `1124` and `1131` (measured); fixed in task `1136`.

---

### BUG-915
- **Date / turn:** 2026-12-06 (task `1136`; reproduced by task `1131`)
- **Reported by:** the owner, on his phone: "App won't let me press OK on here, I can scroll though which is odd"
- **App(s) & host:** all four apps (`packages/ui/cursor-tooltip.js`, the one tooltip), touch
- **Report:** a card's OK ignored a tap.
- **What was wrong:** a touch long press on a control with a hint shows the hint and swallows the click that ends it; the swallow (`swallowClick`) was cleared only by a CLICK. A long press that ends in a drag (no click: Shaper's supports grid handle, `data-hint="supportHandle"`, a finger resting 450 ms before dragging) left it set: the NEXT tap anywhere (the card's OK) was swallowed.
- **Cause:** the swallow outlived the press that showed the hint.
- **Fix:** `cursor-tooltip.js` onDown clears it: a swallow belongs to the press that showed the hint. Also (task 1131's unit case; Chrome delivers a queued lift before the expired timer, so not seen in Chrome): a long press is told by the events' own timeStamps (down -> up), a short tap the page handled late still clicks.
- **Task id(s):** `1136`
- **Fix merge sha:** pending (branch `agents/buffer-poll-1136`)
- **Guarding test file(s):** `tests/tooltip-busy-tap-1136-node.test.js` (written by task 1131; case 3 fails on main: the next tap after a long press ended in a drag is swallowed; case 1: a 30 ms tap handled after the timer still clicks)
- **Status:** fixed
- **Family:** `ui-input`
- **History:** reported by the owner 2026-12-06; reproduced by task `1131`; fixed in task `1136`.

---

## Family index

Entries in each family are listed in chronological date order (`MM-DD`, oldest first) so recurring patterns read as a timeline.

| Family | Timeline (oldest first) |
|---|---|
| `build-deploy` | BUG-062 (11-21) |
| `bit-sim` | BUG-730 (11-30, fixed), BUG-731 (11-30, fixed), BUG-732 (11-30), BUG-733 (11-30, fixed), BUG-734 (11-30, fixed), BUG-735 (11-30, fixed), BUG-736 (11-30, fixed), BUG-737 (11-30, fixed), BUG-860 (12-01, fixed in part), BUG-912 (12-06, fixed) |
| `export-svg` | BUG-300 (11-27), BUG-301 (11-27), BUG-022 (11-16), BUG-025 (11-16), BUG-034 (11-16), BUG-035 (11-17), BUG-043 (11-18), BUG-049 (11-19), BUG-371 (11-27), BUG-376 (11-27), BUG-401 (11-27), BUG-402 (11-27), BUG-420 (11-27, open), BUG-421 (11-27), BUG-710 (11-30, fixed 1097), BUG-916 (12-06, fixed) |
| `flaky-test` | BUG-004 (11-15), BUG-011 (11-15), BUG-016 (11-15), BUG-047 (11-19), BUG-052 (11-19), BUG-068 (11-22), BUG-069 (11-23), BUG-087 (11-25), BUG-800 (12-01, fixed), BUG-904 (12-03, fixed), BUG-905 (12-03, fixed), BUG-906 (12-03, fixed), BUG-907 (12-03, fixed) |
| `fusion-frame` | BUG-024 (11-16), BUG-048 (11-19), BUG-064 (11-21), BUG-071 (11-23), BUG-077 (11-23), BUG-084 (11-25), BUG-085 (11-25), BUG-086 (11-25), BUG-089 (11-25), BUG-173 (11-26) |
| `layout-overlap` | BUG-006 (11-15), BUG-007 (11-15), BUG-017 (11-15), BUG-019 (11-16), BUG-020 (11-16), BUG-028 (11-16), BUG-030 (11-16), BUG-031 (11-16), BUG-040 (11-18), BUG-041 (11-18), BUG-055 (11-20), BUG-057 (11-20), BUG-070 (11-20), BUG-078 (11-23), BUG-083 (11-24), BUG-224 (11-26), BUG-226 (11-26), BUG-750 (11-30), BUG-751 (11-30), BUG-900 (12-02), BUG-901 (12-02), BUG-911 (12-06) |
| `notice-wording` | BUG-079 (11-24), BUG-090 (11-25), BUG-114 (11-26), BUG-227 (11-26), BUG-317 (11-27), BUG-693 (11-30) |
| `snap-not-applied` | BUG-073 (11-23), BUG-075 (11-23), BUG-136 (11-26, open), BUG-137 (11-26), BUG-138 (11-26), BUG-183 (11-26), BUG-193 (11-26), BUG-210 (11-27), BUG-212 (11-27), BUG-213 (11-27), BUG-311 (11-27), BUG-350 (11-27), BUG-352 (11-27), BUG-360 (11-27) |
| `solver` | BUG-005 (11-15), BUG-008 (11-15), BUG-018 (11-15), BUG-046 (11-18), BUG-059 (11-20), BUG-060 (11-20), BUG-076 (11-23), BUG-091 (11-26), BUG-092 (11-26), BUG-094 (11-26), BUG-095 (11-26), BUG-096 (11-26), BUG-098 (11-26), BUG-099 (11-26), BUG-120 (11-26), BUG-121 (11-26), BUG-122 (11-26), BUG-123 (11-26), BUG-126 (11-26), BUG-134 (11-26), BUG-146 (11-26), BUG-152 (11-26), BUG-154 (11-26), BUG-160 (11-26), BUG-170 (11-26), BUG-171 (11-26), BUG-191 (11-26), BUG-192 (11-26), BUG-195 (11-26), BUG-196 (11-26), BUG-197 (11-26), BUG-198 (11-26), BUG-201 (11-26), BUG-373 (11-27), BUG-375 (11-27), BUG-380 (11-27), BUG-381 (11-27), BUG-383 (11-27), BUG-411 (11-27), BUG-431 (11-27), BUG-433 (11-27), BUG-450 (11-27), BUG-451 (11-27), BUG-440 (11-27, open), BUG-460 (11-27), BUG-461 (11-27), BUG-462 (11-27), BUG-470 (11-28), BUG-471 (11-28), BUG-490 (11-28), BUG-491 (11-28, open), BUG-492 (11-28, open), BUG-611 (11-29), BUG-650 (11-29), BUG-651 (11-29, open) |
| `dimension-display` | BUG-130 (11-26), BUG-131 (11-26), BUG-132 (11-26), BUG-133 (11-26), BUG-225 (11-26) |
| `stl-relief` | BUG-050 (11-19), BUG-058 (11-20), BUG-063 (11-21), BUG-692 (11-30), BUG-720 (11-30), BUG-910 (12-06, fixed) |
| `stock` | BUG-072 (11-23), BUG-080 (11-24), BUG-088 (11-25), BUG-840 (12-01), BUG-841 (12-01) |
| `storage-lifecycle` | BUG-305 (11-27), BUG-306 (11-27), BUG-014 (11-15), BUG-015 (11-15), BUG-023 (11-16), BUG-372 (11-27), BUG-523 (11-28), BUG-640 (11-29), BUG-914 (12-06, fixed) |
| `sync` | BUG-001 (11-14), BUG-002 (11-14), BUG-012 (11-15), BUG-013 (11-15), BUG-036 (11-17), BUG-038 (11-17), BUG-065 (11-21), BUG-081 (11-24), BUG-082 (11-24) |
| `tool-bypasses-constraint-manager` | BUG-074 (11-23) |
| `toolpath-geometry` | BUG-032 (11-16), BUG-033 (11-16), BUG-044 (11-18), BUG-051 (11-19), BUG-054 (11-20), BUG-056 (11-20), BUG-061 (11-20), BUG-066 (11-21), BUG-067 (11-22), BUG-374 (11-27, open), BUG-400 (11-27), BUG-690 (11-30), BUG-691 (11-30), BUG-694 (11-30), BUG-695 (11-30), BUG-696 (11-30), BUG-770 (11-30), BUG-771 (11-30, kept by owner), BUG-772 (12-01), BUG-913 (12-06, fixed), BUG-920 (12-07, open) |
| `ui-input` | BUG-003 (11-14), BUG-009 (11-15), BUG-010 (11-15), BUG-021 (11-16), BUG-027 (11-16), BUG-042 (11-18), BUG-045 (11-18), BUG-053 (11-20), BUG-093 (11-26), BUG-097 (11-26), BUG-100 (11-26), BUG-101 (11-26), BUG-102 (11-26), BUG-103 (11-26), BUG-104 (11-26), BUG-105 (11-26), BUG-110 (11-26), BUG-111 (11-26), BUG-112 (11-26), BUG-113 (11-26), BUG-115 (11-26), BUG-124 (11-26), BUG-125 (11-26), BUG-135 (11-26), BUG-140 (11-26), BUG-141 (11-26), BUG-142 (11-26), BUG-143 (11-26), BUG-144 (11-26), BUG-145 (11-26), BUG-147 (11-26), BUG-150 (11-26), BUG-151 (11-26), BUG-153 (11-26), BUG-161 (11-26), BUG-172 (11-26), BUG-174 (11-26), BUG-180 (11-26), BUG-182 (11-26), BUG-190 (11-26), BUG-194 (11-26), BUG-199 (11-26), BUG-200 (11-26), BUG-211 (11-27), BUG-214 (11-27), BUG-215 (11-27, open), BUG-216 (11-27, open), BUG-220 (11-26), BUG-221 (11-26), BUG-222 (11-26), BUG-223 (11-26), BUG-228 (11-26), BUG-307 (11-27), BUG-310 (11-27), BUG-312 (11-27), BUG-313 (11-27), BUG-314 (11-27), BUG-315 (11-27), BUG-316 (11-27), BUG-318 (11-27), BUG-319 (11-27), BUG-320 (11-27), BUG-321 (11-27), BUG-322 (11-27), BUG-323 (11-27), BUG-324 (11-27), BUG-325 (11-27), BUG-326 (11-27), BUG-327 (11-27), BUG-328 (11-27), BUG-329 (11-27), BUG-330 (11-27), BUG-331 (11-27), BUG-332 (11-27), BUG-333 (11-27), BUG-340 (11-27), BUG-351 (11-27), BUG-361 (11-27), BUG-370 (11-27), BUG-382 (11-27), BUG-390 (11-27), BUG-391 (11-27), BUG-392 (11-27), BUG-410 (11-27), BUG-430 (11-27), BUG-432 (11-27), BUG-434 (11-27), BUG-452 (11-27), BUG-441 (11-27), BUG-480 (11-28), BUG-520 (11-28), BUG-521 (11-28), BUG-522 (11-28), BUG-524 (11-28), BUG-525 (11-28), BUG-526 (11-28), BUG-560 (11-29), BUG-610 (11-29), BUG-711 (11-30), BUG-820 (12-01), BUG-902 (12-02, open) |

---

| `toolpath-geometry` | BUG-032 (11-16), BUG-033 (11-16), BUG-044 (11-18), BUG-051 (11-19), BUG-054 (11-20), BUG-056 (11-20), BUG-061 (11-20), BUG-066 (11-21), BUG-067 (11-22), BUG-374 (11-27, open), BUG-400 (11-27), BUG-690 (11-30), BUG-691 (11-30), BUG-694 (11-30), BUG-695 (11-30), BUG-696 (11-30), BUG-770 (11-30), BUG-771 (11-30, kept by owner), BUG-772 (12-01) |
| `ui-input` | BUG-003 (11-14), BUG-009 (11-15), BUG-010 (11-15), BUG-021 (11-16), BUG-027 (11-16), BUG-042 (11-18), BUG-045 (11-18), BUG-053 (11-20), BUG-093 (11-26), BUG-097 (11-26), BUG-100 (11-26), BUG-101 (11-26), BUG-102 (11-26), BUG-103 (11-26), BUG-104 (11-26), BUG-105 (11-26), BUG-110 (11-26), BUG-111 (11-26), BUG-112 (11-26), BUG-113 (11-26), BUG-115 (11-26), BUG-124 (11-26), BUG-125 (11-26), BUG-135 (11-26), BUG-140 (11-26), BUG-141 (11-26), BUG-142 (11-26), BUG-143 (11-26), BUG-144 (11-26), BUG-145 (11-26), BUG-147 (11-26), BUG-150 (11-26), BUG-151 (11-26), BUG-153 (11-26), BUG-161 (11-26), BUG-172 (11-26), BUG-174 (11-26), BUG-180 (11-26), BUG-182 (11-26), BUG-190 (11-26), BUG-194 (11-26), BUG-199 (11-26), BUG-200 (11-26), BUG-211 (11-27), BUG-214 (11-27), BUG-215 (11-27, open), BUG-216 (11-27, open), BUG-220 (11-26), BUG-221 (11-26), BUG-222 (11-26), BUG-223 (11-26), BUG-228 (11-26), BUG-307 (11-27), BUG-310 (11-27), BUG-312 (11-27), BUG-313 (11-27), BUG-314 (11-27), BUG-315 (11-27), BUG-316 (11-27), BUG-318 (11-27), BUG-319 (11-27), BUG-320 (11-27), BUG-321 (11-27), BUG-322 (11-27), BUG-323 (11-27), BUG-324 (11-27), BUG-325 (11-27), BUG-326 (11-27), BUG-327 (11-27), BUG-328 (11-27), BUG-329 (11-27), BUG-330 (11-27), BUG-331 (11-27), BUG-332 (11-27), BUG-333 (11-27), BUG-340 (11-27), BUG-351 (11-27), BUG-361 (11-27), BUG-370 (11-27), BUG-382 (11-27), BUG-390 (11-27), BUG-391 (11-27), BUG-392 (11-27), BUG-410 (11-27), BUG-430 (11-27), BUG-432 (11-27), BUG-434 (11-27), BUG-452 (11-27), BUG-441 (11-27), BUG-480 (11-28), BUG-520 (11-28), BUG-521 (11-28), BUG-522 (11-28), BUG-524 (11-28), BUG-525 (11-28), BUG-526 (11-28), BUG-560 (11-29), BUG-610 (11-29), BUG-711 (11-30), BUG-820 (12-01), BUG-902 (12-02, open), BUG-915 (12-06, fixed) |
| `import-svg` | BUG-302 (11-27), BUG-303 (11-27), BUG-304 (11-27) |
| `units` | BUG-026 (11-16), BUG-029 (11-16), BUG-037 (11-17), BUG-039 (11-17), BUG-181 (11-26), BUG-909 (12-05) |

---

## Audits

Audit-only findings live in their dedicated audit documents rather than being duplicated in the table above:

- [docs/SNAP-CONSTRAINT-AUDIT-869.md](SNAP-CONSTRAINT-AUDIT-869.md) — Snap / pick constraint audit (`424` live cells, `102` failures across causes A–J; paired with BUG-073, BUG-074, BUG-075).
- [docs/STOCK-MODEL-890.md](STOCK-MODEL-890.md) — Unified Stock model inventory findings `F1`–`F5` (empty Stock thickness, `reviewSig`, Stock loop depth, per-selection `thicknessMm`, multi-body thickness).
- [docs/SOLVER-UX-AUDIT-1000.md](SOLVER-UX-AUDIT-1000.md), [docs/SOLVER-UX-AUDIT-1000B.md](SOLVER-UX-AUDIT-1000B.md), [docs/DIMENSION-AUDIT-1003.md](DIMENSION-AUDIT-1003.md) — Solver UI/UX & Dimension audits (tasks `1000`, `1000B`, `1003`; paired with BUG-091..BUG-095 fixed in task `1007`; BUG-100..BUG-105 fixed in task `1004`; BUG-120..BUG-126 fixed in task `1006`; BUG-130..BUG-138 fixed in task `1010`; BUG-150..BUG-154 fixed in task `1011`; BUG-160..BUG-161 fixed in task `1012`; BUG-170..BUG-174 fixed in task `1014`; BUG-180..BUG-183 fixed in task `1013`; BUG-140..BUG-147 fixed in task `1008`).
- [docs/FILES-AUDIT-1024.md](FILES-AUDIT-1024.md) — Files and documents audit (task `1024`: Save / Open / tabs / import / templates / export / file dialog; rows `F-01`..).
- [docs/DESIGN-RUN-AUDIT-1016.md](DESIGN-RUN-AUDIT-1016.md), [docs/DESIGN-RUN-AUDIT-1017.md](DESIGN-RUN-AUDIT-1017.md) — Real-design audits, parts A-D (tasks `1016`, `1017`; rows `R1-*` / `R2-*`; fixes in tasks `1018`-`1021`; BUG-190..BUG-199 from task `1018`: R1-01, R1-02, R1-03, R1-05, R1-07, R1-12, R2-01, R2-03, R2-05, R2-13).
- [docs/DRAWBOX-AUDIT-1026.md](DRAWBOX-AUDIT-1026.md) — Draw-box audit (task `1026`; every typed size input of the drawing and modify tools, `425` live cells, rows `B-01`..`B-19`; B-01..B-09, B-13, B-14, B-15, B-18, B-19 fixed in task `1028` as BUG-310..BUG-319).
- [docs/UNDO-AUDIT-1057.md](UNDO-AUDIT-1057.md) — Undo / redo audit (task `1057`; 214 rows; findings F-1..F-7: F-1, F-2, F-3, F-4, F-5, F-6 fixed in task `1058` as BUG-520..BUG-525; F-7 open, a Fusion question).
- `docs/SHAPE-MODEL-PLAN-1035.md` (branch `agents/shape-model-1035`) — Shape-model audit (task `1035`, plan only; appendix `N-1`..`N-7`: N-1, N-3, N-4, N-5, N-7 fixed in task `1036` as BUG-370..BUG-373 and BUG-375, with BUG-376 found there; N-6 open as BUG-374; N-2 belongs to task `1034`).
- [docs/INTERRUPTS-AUDIT-1023.md](INTERRUPTS-AUDIT-1023.md) — Interruptions audit (task `1023`: every ribbon tool x Esc / tool switch / re-click / Ctrl+Z / Ctrl+Y / right-click / zoom / pan / panel click / Delete / blur / phone touch; findings `I-01`..`I-23`; I-01..I-06, I-08, I-09, I-12, I-15, I-17..I-19, I-21 fixed in task `1030` as BUG-320..BUG-333; I-07 fixed before it (task `1020`), I-20 / I-22 and the 3-point rectangle half of I-02 by task `1028`; the 1030 guards cover them).

### BUG-932
- **Date / turn:** 2026-12-08 (task `1165`)
- **Reported by:** the owner: "In Sketch Studio, if I remove visibility in a sketch it's still visible, ghost"
- **App(s) & host:** SketchStudio (the whole sketch); Shaper and Pen Plotter (the combined-profile tint only)
- **Report:** turning a sketch's eye off leaves its geometry on the Design canvas (dimmed like an inactive sketch, so it looks like a ghost).
- **What was wrong:** SketchStudio's render loop (`apps/sketchstudio/design-canvas.js` studioFrame) handed `draw()` the whole state, so a hidden sketch drew all its lines, points and dimensions (dimmed 33 % when another sketch was active). The pick gates already ignored a hidden sketch, so it was visible but unpickable. In every host, the combined-profile tint (`state.profiles`, read by `draw()` through `ctx.getState()`) was drawn for a profile of a hidden sketch.
- **Cause:** studioFrame did not call `visibleScene` (the one rule `mountSketch` and Drawing use); the profile tint loop in `svg-renderer.js` did not read the hidden set. The dim is the inactive-sketch look (task 661), not a deliberate "hidden" look: no rule asks for a hidden sketch to show.
- **Fix:** studioFrame draws `visibleScene(state)`; the profile tint loop skips a profile whose outer shape is in a hidden sketch (`hiddenSketchIds`).
- **Task id(s):** `1165`
- **Fix merge sha:** pending (branch `agents/hidden-sketch-1165`)
- **Guarding test file(s):** `tests/hidden-sketch-render-node.test.js` (fails on main: SketchStudio draws the hidden line; Shaper / Pen Plotter draw the profile tint), `tests/hidden-sketch-1165-live.test.js`
- **Status:** fixed (pending merge)
- **Family:** `ui-render`
- **History:** diagnosed and fixed in task `1165`.

### BUG-931
- **Date / turn:** 2026-12-08 (task `1158`)
- **Reported by:** the owner, on his phone, live site: "If I change the Z offset in the Mesh card it won't let me change something else: it will 'press OK' after one press of Z"
- **App(s) & host:** Shaper, the Mesh card (any pending change; Z is the row next to the buttons), a touch screen (a phone); the desktop mouse was not hit
- **Report:** one press of the Z position's + applied the change and folded the card, as if OK had been pressed; Size, Up and the rest could not be changed without reopening it.
- **What was wrong:** the card's Cancel / OK bar (`.stl-apply`) was `hidden` until a change was pending, and sticky at the bottom of the card's body. The first press of Z + made it appear under the finger; a phone's tap is hit-tested after the pointerdown's layout change, so the click landed on OK (probe: pointerdown and pointerup on `BUTTON.cut-step`, click on `BUTTON.stl-ok`, all at 342,684). OK applied the Z and folded the card (task 1153).
- **Cause:** `apps/shaper/src/stl-card.js` refresh(): `applyEl.hidden = !s.pending` (the bar moved in and out of the layout with the first change). Z was already pending like Size (task 1126): not an apply path.
- **Fix:** the bar is always laid out and sits below the scrolling rows (not sticky over them): `data-pending` on it, the line `visibility: hidden` while idle (`apps/shaper/index.html`), OK lit (`is-lit`) only while a change is pending. A change moves nothing under the finger; only the OK button folds the card.
- **Task id(s):** `1158`
- **Fix merge sha:** pending (branch `agents/mesh-z-1158`)
- **Guarding test file(s):** `tests/mesh-z-fold-1158-node.test.js` (fails on main 8db843ce: the bar is hidden idle), `tests/mesh-z-fold-1158-live.test.js` (fails on main on the phone: the first Z + folds the card and slices)
- **Status:** fixed (pending merge)
- **Family:** `ui-input`
- **History:** reported by the owner 2026-12-08; reproduced on the phone viewport and fixed in task `1158`.

### BUG-937
- **Date / turn:** 2026-12-08 (task `1168`; numbered BUG-932 at first, a duplicate of task 1165's BUG-932: renumbered in task 1172)
- **Reported by:** the owner, on his phone, live site, design "banc de lamitie" (screenshot `.evidence/1168/owner-export-view.png`): the Export view's header button is a blank blue pill
- **App(s) & host:** SketchStudio, the ☰ Export… view, a phone (the stage switch shows where the header hides)
- **Report:** on the Export view the stage switch (the pill right of the drawer handle) had no label.
- **What was wrong:** Export… is a view, not a stage. `route('export')` (`apps/sketchstudio/main.js`) called the chrome's `setActiveStage('export')`, and the shared drawer (`packages/ui/app-sidebar.js` `setActiveStage`) wrote the label of the stage with that id into the pill: none exists, so it wrote the empty string.
- **Cause:** `setActiveStage` took an id that is not in the stage list as "no name" and blanked the pill (the id is still needed by the header's tabs and `data-sk-stage="export"`, the Export view's tab-strip surface).
- **Fix:** an id that is not a stage leaves the switch naming the stage the user came from (Design), in the one place that writes it; it still opens the stage menu to go back. Also in task 1168: Download SVG / Download DXF removed from the drawer (one Export…), the form remembers its settings (SettingsManager `SKETCHSTUDIO_EXPORT`, per device) and names the file after the open design.
- **Task id(s):** `1168`
- **Fix merge sha:** pending (branch `agents/one-export-1168`)
- **Guarding test file(s):** `tests/export-form-1168-live.test.js` (fails on main: the pill reads empty on the Export view, the drawer lists Download SVG / DXF), `tests/export-form-1168-node.test.js`
- **Status:** fixed (pending merge)
- **Family:** `ui-input`
- **History:** reported by the owner 2026-12-08; reproduced from his screenshot and fixed in task `1168`.

### BUG-933
- **Date / turn:** 2026-12-08 (task `1169`)
- **Reported by:** the owner, live site, `.evidence/1169/owner-dxf-report.json` (`DOC_UNIT: "in"`, 72 in arc + 18 in dims, imported into SketchUp)
- **App(s) & host:** SketchStudio, Export… (`export-manager.js`, `export-form.js`)
- **Report:** "my dxf isnt to scale" / "its from sketchup" (came out way too small vs 72 in).
- **What was wrong:** `export-form.js` did not pass `units` to `runExport` and defaulted to `units: 'world'`, while `buildDXF` / `buildSVG` always wrote world `mm` coordinates (`1828.8`) with `scale = 1` and ignored `DOC_UNIT`, `opts.units`, and `opts.dxfVersion` (and `buildSVG` wrote no physical `width`/`height` unit attributes).
- **Cause:** `buildDXF` / `buildSVG` lacked a unit-conversion seam (`#core/units.js` `basePer`), `export-form.js` dropped `s.units`, and `dxfVersion: 'r2000'` did not emit `$INSUNITS` / `$MEASUREMENT`.
- **Fix:** One `resolveExportScale(opts)` helper in `apps/sketchstudio/ui/export-manager.js` using `#core/units.js` (`basePer`, `designUnitOf`); `EXPORT_FORM_DEFAULTS.units = 'design'` (`<option value="design">` in `index.html`) so both DXF and SVG export in the design's unit by default (`mm` or `in`); `buildSVG` writes `width="..unit" height="..unit"`; `buildDXF` keeps `r12` headerless (Fusion safety unverified with HEADER) and writes `$ACADVER AC1015` + `$INSUNITS` + `$MEASUREMENT` when `dxfVersion === 'r2000'`.
- **Task id(s):** `1169`
- **Fix merge sha:** pending (branch `agents/dxf-units-1169`)
- **Guarding test file(s):** `tests/dxf-units-1169-node.test.js`, `tests/dxf-units-1169-live.test.js`
- **Status:** fixed (pending merge)
- **Family:** `import-export`
- **History:** reported by the owner 2026-12-08; reproduced from `owner-dxf-report.json` (`191.42 x 1861.34` mm written for a `72 in` design) and fixed in task `1169`.

### BUG-934
- **Date / turn:** 2026-12-09 (task `1171`)
- **Reported by:** a fresh-eyes review of task 1166 (merges a8789603 + e8b98fbb), reproduced at store level (`.evidence/1171/rev1166/busy.mjs`: `checkDrive: newer / questions asked: 0 Drive x now: 2 (B saved 50; A's tab was based on 1)`)
- **App(s) & host:** every app (the shared document store, `packages/ui/project-store-core.js`; the buffer, `packages/ui/document-buffer-core.js`), designs on Google Drive
- **Report:** a refresh (the Refresh menu, or coming back to the page) could write this tab's older document over a newer version another device had saved, without asking.
- **What was wrong:** `refreshFromDrive` read Drive's newer version with `store.get(id, { adopt: true })`, which made it the base (version + content print) BEFORE checking whether the user had edited during the read. With an edit it answered `'busy'` and did NOT load that version, so the tab still showed the old document plus the edit while the store thought it was based on Drive's newer version. The next autosave wrote it over the other device's work, no question. The wider cause was the same for every read: `loadRemote` adopted Drive's version on ANY read with no local copy (`if (adopt || !answers.has(id))`). So a Projects-manager thumbnail read (`project-manager.js:256`), Duplicate, Export to file, Save as (its source read), the tabs existence check (`document-tabs.js:258`) and the first save of a design whose older base this device knew all opened the same silent overwrite (`.evidence/1171/plainread.mjs`: `questions asked: 0 Drive x now: 2`).
- **Cause:** `packages/ui/project-store-core.js` loadRemote, the no-local-copy branch: Drive's version was adopted as the base whether or not a tab showed it.
- **Fix:** THE adopt rule, decided in that one place: a read adopts Drive's version only when a tab shows it in the same step. `open` / `loadCurrent` pass `adopt: 'open'`. The first save of a design with no base passes `adopt: 'learn'`, which adopts only when this device knows no base or Drive still holds that base's content. The buffer's restore, refresh and "Load the Drive version" pass `show(d)`, called synchronously in the read's step; it loads `d` and returns true, or returns false when the tab changed since the read began, and only a shown version is adopted. Every other read adopts nothing. The buffer's `showDriveVersion` is the one load for refresh and loadDriveVersion.
- **Task id(s):** `1171`
- **Fix merge sha:** pending (branch `agents/drive-refresh-loss-1171`)
- **Guarding test file(s):** `tests/drive-refresh-1171-node.test.js` (cases S1, P *, B1 *: fail on main 9d819c9b with `Drive still holds B's version ... (x = 2)` / `(x = 1)`; O * guard the reads that must still adopt)
- **Status:** fixed (pending merge)
- **Family:** `storage-lifecycle`
- **History:** introduced by task 1166 (refresh) on top of the older plain-read adopt (task 506 / 766); found by the 1166 review, fixed in task `1171`.

### BUG-935
- **Date / turn:** 2026-12-09 (task `1171`)
- **Reported by:** the same review of task 1166 (C2)
- **App(s) & host:** every app, a design on Google Drive, "Open the other version" / "Load the Drive version" (`loadDriveVersion`)
- **Report:** an edit made while Drive's version was being read was replaced by that version and lost (the undo history is cleared on such a load since task 1166, so it could not be undone either).
- **What was wrong:** `loadDriveVersion` (task 766) read Drive's version and loaded it with no check for an edit made during the read.
- **Cause:** `packages/ui/document-buffer-core.js` loadDriveVersion: the load did not check whether the tab had changed since the read began.
- **Fix:** it goes through the same `showDriveVersion` as the refresh (BUG-934). An edit since the read began keeps the tab as it is and nothing is adopted. The edit's write meets the version rule: once "Keep both" was answered it goes into the conflicted copy. Drive's version stays offered (`driveChanged`).
- **Task id(s):** `1171`
- **Fix merge sha:** pending (branch `agents/drive-refresh-loss-1171`)
- **Guarding test file(s):** `tests/drive-refresh-1171-node.test.js` case B2 (fails on main: `B2: nothing loaded`, the edit was replaced)
- **Status:** fixed (pending merge)
- **Family:** `storage-lifecycle`
- **History:** since task 766; reached also through "Open the other version" since task 1166; fixed in task `1171`.

### BUG-936
- **Date / turn:** 2026-12-08 (direct commit e8b98fbb, task `1166` follow-up); recorded in task `1171`
- **Reported by:** the commit itself ("1166: persist driveSeen before PATCH leaves page to fix reload conflict race"); it had no test, WORK-LOG or entry (review C7)
- **App(s) & host:** every app, a design on Google Drive, a page reloaded or closed while an autosave was on its way
- **Report:** after a reload, the design's own last write was taken for another device's change (the question / a conflicted copy).
- **What was wrong:** the content print of a write (`driveSeen:<id>`, THE version rule's second half, task 766) was persisted only after the write's answer came back. When the page went away after the content had reached Drive but before the answer, the next page found Drive one version ahead with a print it did not know.
- **Cause:** `packages/ui/project-store-core.js` writeRemote kept `sent` only after `adapter.updateDesign` returned.
- **Fix:** e8b98fbb: the print is set and persisted inside the update, before the PATCH leaves the page (`drive-adapter.js` / `router-adapter.js` updateDesign await the now-async fn). Task 1171 restored the in-memory adapter's `upd` to one synchronous step. The `await fn` there was not needed: only remote ids reach writeRemote, and the router sends them to the Drive adapter. The await had made two updates at once lose one, unlike the IndexedDB adapter's transaction.
- **Task id(s):** `1166` (e8b98fbb), `1171`
- **Fix merge sha:** e8b98fbb (on main); the adapter part pending (branch `agents/drive-refresh-loss-1171`)
- **Guarding test file(s):** `tests/drive-refresh-1171-node.test.js` case C7 reload race (fails with e8b98fbb's three files reverted: `C7: its own write is not "another device's": no question, no conflicted copy`), case C7 memory adapter (fails on main: `two updates at once: neither is lost`)
- **Status:** fixed
- **Family:** `storage-lifecycle`
- **History:** fixed by direct commit e8b98fbb; test, entry and adapter atomicity in task `1171`.
### BUG-938
- **Date / turn:** 2026-12-09 (task `1172`)
- **Reported by:** the advisor's full gate of main 9d819c9b (`GATE tier=full files=1310 pass=1248 fail=62`): 46 live tests could not find the drawing in Toolpath
- **App(s) & host:** Shaper, the Toolpath stage (stage id `prepare`), desktop and phone, the page and Fusion mode
- **Report:** "timed out waiting for ... the shape selected", "the world point 60,20 stays covered", "world 60,80 is on the canvas, not under a panel", Fusion selections not framed clear of the card.
- **What was wrong:** merge 6cb67efd ("sync Design -> Toolpath view") gave Toolpath THE SAME object as Design's `state.view`: a Toolpath pan / zoom moved Design, Toolpath's viewBox rewrote Design's `h`, the tab-session restore (prepare-stage.js applyPendingSession -> setView) wrote Design's view; and since Design's view always exists (sketch-canvas.js makes {0,0,120,90}), Toolpath never fitted the drawing any more (the fit clear of the card and the operations toolbar was dead), in Fusion mode and on a page opened on Toolpath too.
- **Cause:** `apps/shaper/src/prepare-view.js` mountPrepareView: `const view = hasStateView ? state.view : {...}` and `if (hasStateView && !opts.fit) updateViewBox(...)`.
- **Second cause (found by the advisor's merge gate of the first fix, `tests/opbar-s3-landscape-live.test.js` red 3 of 3: "the world point 0,20 is on the canvas, uncovered: {"x":70,"y":152,"free":false}"):** the first fix's follow copied Design's view NUMBERS (x, y, w). Where the two canvases have different page boxes the same numbers draw a different picture: on the short viewport (844 x 390) Design's canvas sits beside its 161 px rail (about 683 px wide), Toolpath's runs under its rail (844 px), so the part came out about 1.24 x bigger and about 80 px further left, under the rail and the Operations card (probe: Design A at x 218..360, Toolpath A at x 70..246).
- **Fix:** Toolpath keeps its OWN view object; `opts.follow` (Design's view) copies its centre and width ONE WAY when Toolpath is entered FROM Design (modes.js hands `enter.prepare` the mode shown before; prepare-stage.js passes Design's view only then); every other mount (page opened on Toolpath, Fusion mode, from Simulation, a re-mount after an import / undo / tab restore) fits as before (advisor ruling P1). Tests that write geometry straight into Design's state press Design's Recenter first (`tests/helpers/frame-design.js`). Second cause (advisor ruling: keep Design's SCREEN placement): modes.js reads Design's canvas page box (getBoundingClientRect) BEFORE hiding Design and hands it to `enter.prepare`; prepare-stage.js passes `{ view, box }`; prepare-view.js `opts.follow` takes Design's px per mm (`min(box.width / view.w, box.height / view.h)`) and puts the world point at the centre of Design's box (its view's x, y) at that same page point on Toolpath's own canvas box. A box of no size (Design never laid out) falls back to the fit. Probe after: Toolpath A at x 218..360, the same as Design.
- **Task id(s):** `1172`
- **Fix merge sha:** pending (branch `agents/main-green-1172`)
- **Guarding test file(s):** `tests/design-prepare-view-sync-live.test.js` (follow = the same PAGE points within 2 px at desktop, portrait phone and the short viewport; one way; re-entry follows; fit from Simulation / page opened on Toolpath / Fusion mode clear of the panels), `tests/opbar-s3-landscape-live.test.js` (unchanged: its uncovered tap), the 46 live tests of the gate
- **Status:** fixed (pending merge)
- **Family:** `layout-overlap`
- **History:** introduced by merge 6cb67efd (2026-12-09); found by the advisor's full gate; fixed in task `1172`.

### BUG-939
- **Date / turn:** 2026-12-30 (task `1193`)
- **Reported by:** the owner, on his phone (Pixel, 50 MP photos, e.g. 8160x6144), with "Outline Only (Fill Holes)" ticked
- **App(s) & host:** Trace (`apps/trace/src/tracer-worker.js`)
- **Report:** toast says `"Trace failed: Invalid array length"`.
- **What was wrong:** `applyOutlineOnly()` flood-filled the exterior white background using a plain JS `Array` as a stack and pushed `(x, y)` for every neighbour before checking/marking it. On an 8160x6144 photo (~50.1M pixels), pushing unchecked neighbour pairs exceeded V8's maximum array length and threw `RangeError: Invalid array length`.
- **Cause:** `apps/trace/src/tracer-worker.js` `applyOutlineOnly()`: unbounded plain-array stack pushing 2 numbers per unchecked neighbour instead of a bounded typed-array stack marking on push.
- **Fix:** replaced the stack in `applyOutlineOnly()` with a pre-sized `Int32Array(w * h)` storing pixel indices `y * w + x`, marking pixels (`data[idx] = 128`) immediately on push so each pixel is pushed at most once. Pixel-for-pixel identical output on all images.
- **Task id(s):** `1193`
- **Fix merge sha:** pending (branch `trace-1193`)
- **Guarding test file(s):** `tests/trace-outline-1193-node.test.js` (fails before fix with `RangeError: Invalid array length` on 8160x6144; verifies pixel-for-pixel equality against reference on 200x150 ring-with-hole and completes 8160x6144 without throw)
- **Status:** fixed (pending merge)
- **Family:** `trace-worker`
- **History:** reported by the owner; reproduced and fixed in task `1193` Part A.

### BUG-940
- **Date / turn:** 2026-12-30 (tasks `1195b`, `1200`)
- **Reported by:** advisor merge gate for `tracecolors-1195` (`tests/document-tabs-stages-live.test.js:166` failed 3/3 with `Error: timed out waiting for the second tab`); root-caused by worker 1195b
- **App(s) & host:** SketchStudio, Shaper, Pen Plotter, Trace (shared document tab strip, `packages/ui/document-tabs.js`)
- **Report:** clicking a document tab while another tab's (or its own) save dot changed between pointerdown and pointerup silently swallowed the click and did not switch tabs.
- **What was wrong:** `createDocumentTabs()` `render(list)` removed and recreated every `.sk-doctab` DOM subtree on every signature change (`for (const w of el.querySelectorAll('.sk-doctab')) w.remove()`). When a background Drive write finished (`DRIVE_WRITE_INTERVAL_MS = 5000`) and cleared a tab's `saving` dot during the ~30 ms between `mousePressed` and `mouseReleased` on another tab (e.g. `Untitled` in Trace Export), that tab's `<button class="sk-doctab-main">` was detached mid-click so the browser never fired `click`.
- **Cause:** `packages/ui/document-tabs.js` `render(list)` (line 184): TASK 628 (`df1039bb`) kept the `+` button across redraws to avoid click swallowing, but still tore down and rebuilt every `.sk-doctab` element on every redraw.
- **Fix:** reconcile `.sk-doctab` DOM nodes in place by `t.key` in `packages/ui/document-tabs.js` `render(list)` — reuse each tab's existing `wrap`, `.sk-doctab-main`, and `.sk-doctab-x` elements (reading the current `wrap.dataset.key` in click handlers), update classes/attributes/name/home icon/dot in place, remove only closed keys, and `insertBefore` only when a tab is newly added or its order changed.
- **Task id(s):** `1195b`, `1200`
- **Fix merge sha:** pending (branch `tracecolors-1195`)
- **Guarding test file(s):** `tests/document-tabs-reconcile-1200-node.test.js` (fails before fix with `AssertionError: Untitled button stays connected across Beta dot redraw`; passes after), `tests/document-tabs-stages-live.test.js`
- **Status:** fixed (pending merge)
- **Family:** `ui-input`
- **Related:** TASK 628 (`df1039bb`)
- **History:** present since TASK 587/628 (`df1039bb` fixed `+` only); exposed deterministically in `tests/document-tabs-stages-live.test.js:166` by `tracecolors-1195` timing alignment with `drive-writer`'s 5 s throttle; diagnosed in `1195b` and fixed in `1200`.

### BUG-941
- **Date / turn:** 2026-12-30 (task `1197c`, spotted in `1197b` desktop screenshot)
- **Reported by:** worker `1197b`, confirmed live on `main` by advisor
- **App(s) & host:** Trace (`apps/trace/styles/main.css`)
- **Report:** `#colors-control-row` ("Colours 16") renders visibly in B&W mode even though `#colors-control-row.hidden === true`.
- **What was wrong:** `.tr-control-row { display: flex; }` (`apps/trace/styles/main.css:115`) is an author stylesheet rule, which overrides the user-agent `[hidden] { display: none; }` rule on `#colors-control-row`.
- **Cause:** `apps/trace/styles/main.css:115`: `.tr-control-row` sets `display: flex` with no matching `.tr-control-row[hidden] { display: none; }` rule (unlike `.tr-tab-pane[hidden] { display: none; }` at line 54).
- **Fix:** added `.tr-control-row[hidden] { display: none; }` next to `.tr-tab-pane[hidden] { display: none; }` in `apps/trace/styles/main.css`.
- **Task id(s):** `1197c`
- **Fix merge sha:** pending (branch `tracestack-1197b`)
- **Guarding test file(s):** `tests/trace-colors-1195-live.test.js` (fails before fix with `Colours slider is not visible in B&W mode (offsetParent === null): {"offsetParent":true,"w":227,"h":23}`; asserts zero box / `offsetParent === null` in B&W mode and non-zero visible box after switching to Color)
- **Status:** fixed (pending merge)
- **Family:** `css-hidden`
- **History:** introduced when `#colors-control-row` was added with `class="tr-control-row" hidden` in TASK `1195`; spotted in `1197b` screenshot and fixed in `1197c`.

### BUG-942
- **Date / turn:** 2026-12-30 (task `1207`)
- **Reported by:** owner on Android phone ("Hold to drag doesnt work to merge colors"; "The hold does trigger a haptic feedback but nothing after")
- **App(s) & host:** Trace (`apps/trace/src/color-list.js`, `apps/trace/styles/main.css`), shared touch helper (`packages/ui/hold-drag.js`)
- **Report:** holding and dragging a colour row on a phone to merge colours triggered only Android Chrome's native long-press vibration and did not lift or merge the row.
- **What was wrong:** (1) `color-list.js` restricted touch dragging to immediate drags from `.tr-color-swatch` (`canDrag = !isTouch || onSwatch`, `touch-action: none` on the swatch only), so moving on the rest of the row scrolled the sidebar (`pointercancel`). (2) Holding a finger still fired `createLongPress` at 500 ms and set `press.longPressFired = true` unconditionally — even for unmerged rows with no Separate menu — causing `pointermove` to return early and block dragging. (3) `.tr-color-row` lacked `-webkit-user-select: none` / `-webkit-touch-callout: none` and `touchmove` cancellation after hold-arming, allowing Android Chrome's native long-press gesture/haptic to fire.
- **Cause:** `apps/trace/src/color-list.js:36-46, 181-228` and `apps/trace/styles/main.css:220-275`: custom swatch-only immediate touch drag + unconditional `longPressFired` instead of the owner's phone list hold-then-drag rule (`HOLD_MS = 350`).
- **Fix:** added ONE shared touch hold-then-drag helper `packages/ui/hold-drag.js` (`HOLD_MS = 350`, `HOLD_SLOP = 8`, non-passive `touchmove` cancellation once armed, paired with `#ui/long-press.js` where `onMenu` returning `false` keeps the press armed and draggable). Wired `apps/trace/src/color-list.js` to `createHoldDrag` (hold anywhere on a row then drag lifts with `.lifted`, light `navigator.vibrate(12)` haptic, and floating ghost; quick swipe scrolls; tap toggles selection; held still to 500 ms opens Separate only on merged rows without blocking drag on unmerged rows; desktop mouse unchanged; touch `contextmenu` default always prevented). Removed `touch-action: none` from `.tr-color-swatch`, added `user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;` and `.tr-color-row.lifted` styling in `apps/trace/styles/main.css`.
- **Task id(s):** `1207`
- **Fix merge sha:** pending (branch `colorhold-1207`)
- **Guarding test file(s):** `tests/hold-drag-1207-node.test.js`, `tests/trace-colorhold-1207-live.test.js` (fails on `origin/main` with `AssertionError: (a) hold 400ms on row name area then drag lifts the row: {"liftedCount":0,"ghostVisible":false,"dropTargetCount":0,"dropTargetColor":null}`), `tests/trace-colors-1195-live.test.js`
- **Status:** fixed (pending merge)
- **Family:** `touch-list-drag`
- **Related:** TASK `745`, TASK `1106`, TASK `1195`
- **History:** introduced in TASK `1195` with swatch-only touch drag; reported on owner's Android phone and fixed in TASK `1207`.
