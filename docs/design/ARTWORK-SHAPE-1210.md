# TASK 1210 — Whole Imported SVG Shapes (`artwork`) & Break Apart

**Status:** Design only (awaiting review). No code changed.  
**Decision:** SVGs imported into **Pen Plotter** and **Trace (Send to Design)** land each SVG element (including all subpaths / holes) as **one whole shape** carrying its paint, not loose line/bezier pieces. **Break apart** converts a whole shape back into today's editable pieces. **SketchStudio** and **Shaper** keep today's piece-by-piece import unchanged.

---

## 1. The Record (`type: 'artwork'`)

New `#core` shape type **`artwork`** (distinct from CAD curves `line`/`arc`/`circle`/`bezier`, `text`, and Pen Plotter's internal fill `region`):

```js
{
  id: 'imp_s0',                  // minted via idPrefix + '_s' + n, as today
  type: 'artwork',
  joints: [],                    // ALWAYS empty — zero solver joints
  subpaths: [                    // world mm (Y-down), CTM + import scale already baked
    {
      closed: true,              // trailing Z
      segs: [
        ['M', x, y],
        ['L', x, y],
        ['C', x1, y1, x2, y2, x, y], // Q/T raised exact via quadToCubic; S reflected
      ],
    },
  ],
  fillRule: 'evenodd',           // 'evenodd' | 'nonzero' (from SVG fill-rule; default 'nonzero')
  paint: { stroke: '#e02828', fill: '#e02828' }, // optional, existing TASK 1196 field
  fixed: false,                  // optional; set by Lock/Unlock (same as circle.fixed)
  isConstruction: false,         // optional (omitted unless true)
  sketchId: 'sketch-1',          // stamped by sketch-model
  userGroupId: 'group-1',        // stamped by groupImported (whole-file group)
}
```

- **Why normalized `M`/`L`/`C` + `closed`:** `parsePathSubpaths` (`packages/core/svg-import.js:162-246`) already converts `H`/`V`→`L`, reflects `S`/`T`, raises `Q`/`T`→cubic `C` via `quadToCubic`, and flattens elliptical `A` arcs. Every `M`/`L`/`C` coordinate is affine-invariant (so rotate/scale/mirror is one coordinate map with no arc sweep-flag edge cases). Primitives (`<rect>`, `<circle>`, `<ellipse>`, `<line>`, `<polyline>`, `<polygon>`) normalize to the same `subpaths` (`<circle>`/`<ellipse>` as 4 cubic arcs or `ellipsePoints`), giving one representation for every SVG element.
- **Storage in `packages/core/document.js`:** `serializeDocument` (`:106`) and `deserializeDocument` (`:176`) already preserve unknown fields via `{ ...withoutDragTarget(s), joints: [...], ...shapePaintCopy(s) }`. Add a `shapeSubpathsCopy(s)` deep-copy helper alongside `shapePaintCopy` (`:72`) so serialized documents never alias live arrays.
- **`DOCUMENT_VERSION` (`packages/core/document.js:48`, currently `3`):** **Bump to `4`**. If we stayed at `3`, an older build's `deserializeDocument` (`:176`) would load `artwork` without crashing (`damagedShapes` = 0 because `joints` is `[]`) and preserve it on save, **but** its renderer (`packages/ui/svg-renderer.js:1169-1212`), `static-layer.js:131`, and `core-shape-to-polyline.js:23-51` ignore unknown types — showing a **blank canvas** and plotting nothing. Following the v2 (`:44`) and v3 (`:46`) rule, bumping to `4` makes older builds refuse cleanly via `validateDocument` (`:131`, `newer: true`) while v1–v3 files still load unchanged.

---

## 2. Transforms (Move / Rotate / Scale / Mirror / Copy-Paste / Delete / Undo)

Three options considered:
- **(a) Anchor joint(s) + relative subpaths:** Rejected. Every entry in `state.joints` is packed as 2 solver unknowns in `engine._pack` (`packages/core/solver/engine.js:159,209-245`), hit-tested by `hitJointAtScreen` (`packages/ui/snap-detection.js:11-22`), and constrainable by CAD tools — directly violating *"the solver must never see its points as constraint geometry."* One anchor also handles translation only; rotate/scale still needs extra machinery.
- **(b) `joints: []` + stored 2×3 `transform` matrix:** Rejected. Contradicts the repo's explicit rule (`packages/core/transform.js:3`: *"A transform REWRITES the group's world geometry (nothing else is stored: no pose, no angle, no matrix)"*) and forces every reader (renderer, underlay, snap, bounds, Pen Plotter, export, Break apart) to remember to apply the matrix.
- **(c) Picked — `joints: []` + direct world-mm `subpaths`, rewritten immutably on transform:** Matches `bezier.c1`/`c2` (`packages/core/shapes.js:237-241`) and `transform.js:3`. One pure helper `mapArtworkPoints(subpaths, fn)` in new `packages/core/artwork.js` returns new `subpaths` arrays.
  - **Solver:** `joints: []` → zero unknowns, never packed or constrained. Only `snapshotSolverState`/`restoreSolverState` (`packages/core/solver/engine.js:22-42`) records `s.subpaths` reference for transform rollback (same as `bezier` controls at `:26,40` and `text` at `:27,41`).
  - **Move (drag):** `selection-tools.js` snapshots starting `subpaths` (as `dragControls` does for beziers at `:348-351`) and translates them by `(dx, dy)` in `carryControlPoints` (`:336-344`). On pure-artwork drags (`jointIds.length === 0`), `pullDrag` (`:969-1005`) skips `engine.solve` completely.
  - **Rotate / Scale:** `transformShapes` (`packages/core/transform.js:72-85`) adds 1 line calling `mapArtworkPoints(s.subpaths, p => transformPoint(p, op))`. Live handle drag, rollback, and typed angle/scale work via the existing transform box (`packages/ui/transform-box.js:51-62`).
  - **Mirror:** `MIRROR_KINDS` (`packages/core/mirror.js:32-46`) adds `artwork: { copy: (copy, src, M) => { copy.subpaths = mapArtworkPoints(src.subpaths, M); } }` (standalone mirrored copy, no symmetric constraints).
  - **Copy / Paste:** `clipboard.js:77-103` serializes via `serializeDocument` (unchanged); `pasteDocument` (`:147-157`) shifts `copy.subpaths` by `(dx, dy)` (same as `copy.c1`/`c2` at `:151-152`) and keeps `copy.paint`.
  - **Delete:** `removeGeometry` (`packages/core/delete-manager.js:138-207`) splices `s` from `state.shapes` and drops empty groups — works unchanged.
  - **Undo / Redo:** `sketch-state.js:112,138` keeps `s.subpaths` cleanly because every transform allocates new `subpaths` arrays (same immutability contract as `bezier.c1`/`c2`).
  - **Lock / Unlock:** `packages/core/lock-state.js:49-79` treats `artwork.fixed` like scalar-radius `circle.fixed` (`:14-17,51,62`), and drag/transform refuse when locked.

---

## 3. Every Shape-Type Switch & Required Change

All geometry math lives once in **`packages/core/artwork.js`**: `artworkToPathD(s)`, `artworkBounds(s)`, `artworkSubpathPolylines(s, tol)`, `mapArtworkPoints(subpaths, fn)`, `artworkHasClosedSubpath(s)`, `breakApartArtwork(state, ids)`.

| File & Line | What it must do for `type: 'artwork'` |
|---|---|
| `packages/core/document.js:48,72,106,176` | Bump `DOCUMENT_VERSION = 4`; deep-copy `subpaths` on serialize/deserialize. |
| `packages/core/sketch-state.js:112,138` | Preserve `subpaths` and `paint` across `_captureSnapshot` / `_restoreSnapshot`. |
| `packages/core/solver/engine.js:22-42` | Save/restore `s.subpaths` reference in `snapshotSolverState` / `restoreSolverState` (never packed in `_pack` `:141-245`). |
| `packages/core/geometry-bounds.js:83-142` | Add `s.type === 'artwork'` using endpoints + `cubicInteriorRoots1D` (`:18-39`) so `computeGeometryBounds`, `drawingExtent`, `groupBox`, `fitToDrawing`, and Shaper `boundsOf` work. |
| `packages/core/transform.js:79-83` | Rewrite `s.subpaths` via `mapArtworkPoints` in `transformShapes`. |
| `packages/core/mirror.js:32-46` | Add `artwork` entry to `MIRROR_KINDS` (maps `subpaths` via `M`). |
| `packages/core/lock-state.js:49-79` | Support `s.fixed` on `artwork` (like scalar-radius circles at `:14-17`). |
| `packages/core/curve-kinds.js:203,250-290` | Add `'artwork'` to `EXPORTED_TYPES` (`:203`); add `artwork` entry to `CURVE_REFUSALS` (`:250`, telling user to use Break apart). `curveKind` returns `null`, so `loop-finder.js:207`, `close-path.js:143`, `profile-fill.js:37` skip it safely. |
| `packages/core/group-model.js:242-296` | `groupImported`: single-shape pieces (`artwork`) land directly in the ONE file group (no per-outline child groups). |
| `packages/ui/svg-renderer.js:1169-1212` | Emit `<path class="shape-elem" data-shape-id="..." d="${artworkToPathD(s)}" fill="none" .../>` in active/hover/select/locked stroke colour. |
| `packages/ui/static-layer.js:129-151` | Fast-path `sh.type === 'artwork'`: emit ONE `<path d="${artworkToPathD(sh)}" ...>` (with `fill-rule`), bypassing `coreShapeToPolyline` and `findLoops` (`loopFillFinder` emits `sk-static-fill` directly from `artworkToPathD(sh)` when `resolveLoopFill(sh)` is non-null). |
| `packages/ui/snap-detection.js:38-86` | `nearestPointOn`: fast AABB reject (`artworkBounds` + reach), then nearest point on sampled subpath chords (for Select picking & hover; no midpoint/endpoint snaps since `joints: []`, `curveEnds:91` returns `[]`). |
| `packages/ui/input-handlers/selection-tools.js:224,336-366,387,419,597-624,743,777,1031-1045` | Guard `first.joints[0]` when `joints` is empty; carry `artwork` `subpaths` in drag (skip solver when `jointIds.length === 0`); marquee (`:1031-1045`) tests `artworkBounds`/sampled points for window & crossing. |
| `packages/ui/transform-box.js:51-62` | Works on groups via `groupBox`; optionally allow `boxTargets` on a lone selected ungrouped `artwork` so a 1-element import still gets rotate/scale handles. |
| `packages/ui/clipboard.js:147-157` | Translate `copy.subpaths` by `(dx, dy)` in `pasteDocument`; keep `paint`. |
| `packages/ui/geometry-labels.js:8` & `selection-readout.js:47-70` | Add `artwork: 'Artwork'` to `SHAPE_BASE`. `selection-readout.js` skips safely (`curveMeasure` returns `null`) or shows `"Artwork · N subpaths"`. `design-info-panel.js:299-346` needs no type switch. |
| `packages/ui/design-thumbnail.js:25-28` | Flatten `artwork` subpaths via `artworkSubpathPolylines` so project thumbnails draw whole-shape designs. |
| `apps/penplotter/src/core-geometry.js:13-75` | **Outline:** emit one polyline per subpath of `sh`. **Fill:** pass `sh`'s closed subpath polylines straight to `regionsFromRings(rings, sh.fillRule || 'evenodd')` (`packages/core/plot/clip.js:117`) → `{ id, type: 'region', outer, holes }` — **no `findLoops`**. `export.js` needs **zero changes**. |
| `apps/penplotter/src/render-art.js:59-99` | Draw one `<path data-shape-id="..." d="${artworkToPathD(sh)}">` per `artwork` instead of per-segment `<polyline>`s. |
| `apps/penplotter/src/interaction.js:350-360,800-835` | Marquee (`:350`), `coreShapeAtPoint` (`:800`, even-odd interior + edge hit), and `coreGhost` (`:831`) read `artworkBounds` / `artworkSubpathPolylines`. |
| `apps/penplotter/src/sketch-stage.js:117-124` | `resolvePenUnderlayStyle`: for `artwork`, fill whenever `st.fill && artworkHasClosedSubpath(sh)` (don't call `closedPolygonFor` on a flat polyline). |
| `apps/trace/src/edit-view.js:27-32,47-52,116-123` | Pass `whole: true` to `importIntoSketch` and opt in to `Break apart`. `static-layer.js` renders its translucent coloured fill directly with zero `findLoops`. |
| `apps/sketchstudio/ui/export-manager.js:135-189,269-290` | Emit `<path d="${artworkToPathD(s)}"/>` (SVG) and sampled `LWPOLYLINE` per subpath (DXF). |
| `apps/shaper/src/prepare-view.js:51-65,216-225,333-340` | Draw `artwork` passively as reference geometry (`<path d="...">`, non-cuttable until broken apart). `apps/shaper/src/cut-plan.js` needs no change (`findLoops` ignores `artwork`). |

---

## 4. Cross-App Safety (Shared Document Tabs, TASK 684)

Because all four apps share one tab strip, a Pen Plotter or Trace design containing `artwork` shapes can be opened in SketchStudio or Shaper:
- **SketchStudio & Shaper CAN:** open, pan/zoom, render (via shared `svg-renderer.js`), select, move/rotate/scale/delete, copy/paste, thumbnail, export (SketchStudio SVG/DXF), and save back **without crashing or losing `subpaths`/`paint`**.
- **SketchStudio & Shaper DO NOT:** import SVGs as `artwork` (`whole` stays `false` in `apps/sketchstudio/design-canvas.js:76` and `apps/shaper/src/cut-import.js:35`), show **Break apart** in any menu or toolbar, or change any existing CAD/CAM behaviour. In Shaper Prepare, `artwork` renders as non-cuttable reference geometry (not selectable as a cut loop until broken apart in Pen Plotter/Trace); in SketchStudio, CAD tools (`Trim`, `Fillet`, `Dimension`, constraints) refuse it cleanly via `CURVE_REFUSALS` (`curve-kinds.js:250`).

---

## 5. Import (`packages/ui/sketch-import.js` & `packages/core/svg-import.js`)

- Add host-declared option **`whole = false`** to `importIntoSketch` (`packages/ui/sketch-import.js:136,160`) and `importSvgGeometry` (`packages/core/svg-import.js:253`).
- `svgDescriptors` (`sketch-import.js:81-105`) threads inherited `fill-rule` onto each descriptor when `whole` is true.
- When `whole: true`, `importSvgGeometry` emits **one `artwork` shape per SVG element** (reusing `parsePathSubpaths` at `:162` + `applyMatrix` at `:399`, zero duplicated parser logic). `nearClosedChains` (`sketch-import.js:188`) automatically skips `artwork`.
- **Host wiring:** `apps/penplotter/src/core-import.js:46` and `apps/trace/src/edit-view.js:118` pass `whole: true`. `apps/shaper/src/cut-import.js:35` and `apps/sketchstudio/design-canvas.js:76` do not (unchanged).
- **DXF import (`sketch-import.js:145-152`):** stays **pieces**. DXF files come from CAD (Fusion sketches: individual lines, arcs, circles, splines with no compound holes, fill-rule, or paint) and users expect editable CAD curves immediately.

---

## 6. Break Apart

- **UI placement (Pen Plotter + Trace only):** Canvas right-click / touch-hold context menu (`packages/ui/context-menu.js:250-264`, wired in `packages/ui/input-manager.js:1468-1491`), gated by an opt-in `breakApart` callback passed to `mountSketch` (`packages/ui/sketch-canvas.js:84,136`) **only** by `apps/penplotter/src/sketch-stage.js:225` and `apps/trace/src/edit-view.js:54`. Appears only when the selection contains an `artwork` shape — exact same pattern as Text's `Convert to shapes` (`context-menu.js:220`, `input-manager.js:1488`). Zero UI in SketchStudio or Shaper.
- **Implementation (reuses `importSvgGeometry`, no second converter):** `breakApartArtwork(state, shapeIds)` in `packages/core/artwork.js` builds `{ tag: 'path', d: artworkToPathD(s), ctm: IDENTITY_MATRIX }` for each selected `artwork` and runs the **existing `importSvgGeometry`** (`packages/core/svg-import.js:253`, `scale: 1`, `whole: false`), stamping each resulting piece with `s.paint`, `s.sketchId`, `s.userGroupId`, and `s.isConstruction`, landing via `landImportedGeometry` (`packages/core/shapes.js:230`), removing `s`, and selecting the new pieces — all in **one undo step** (`saveState('break apart', { host: true })`).
- **Host post-hook (`onBreakApart(oldId, newShapes)`):** Pen Plotter copies `shapeStyles.get(oldId)` onto each new piece, removes `oldId` from `staticShapeIds`, and calls `remapToolpathTargets(oldId, newIds)` (`apps/penplotter/src/state.js:301`) so existing Outline/Fill toolpaths keep targeting the geometry. Trace drops `oldId` from `staticLayer`.

---

## 7. Mergeable Slices

1. **Slice 1 — Core record + Pen Plotter whole import, draw, fills, save/load, Break apart:**
   - Files: `packages/core/{artwork,document,sketch-state,geometry-bounds,curve-kinds,svg-import}.js`, `packages/ui/{sketch-import,svg-renderer,static-layer,snap-detection,context-menu,input-manager,sketch-canvas}.js`, `apps/penplotter/src/{core-import,core-geometry,render-art,interaction,sketch-stage}.js`.
   - New fail-first tests: `tests/artwork-1210-node.test.js` (whole import, v4 doc round-trip, direct `regionsFromRings` fills without `findLoops`, Break apart paint + `remapToolpathTargets`), `tests/artwork-penplotter-1210-live.test.js` (import multi-colour ring SVG → 1 shape per element, Fill all leaves hole empty, save/reload, Break apart → editable pieces with paint).
   - Rerun live: `penplotter-autofill-1209-live`, `paint-1196-live`, `plot-svg-1192-live`, `penplotter-panel-overflow`, `penplotter-cosmetics`, `penplotter-construction-live`.
2. **Slice 2 — Transforms, drag-move, marquee, mirror, copy/paste, lock on `artwork`:**
   - Files: `packages/core/{transform,mirror,lock-state,solver/engine}.js`, `packages/ui/{clipboard,transform-box,geometry-labels,selection-readout,input-handlers/selection-tools}.js`.
   - New fail-first tests: `tests/artwork-transforms-1210-node.test.js`, `tests/artwork-transforms-1210-live.test.js` (drag move, marquee, rotate/scale box, mirror, Ctrl+C/V, lock, undo/redo, 0 solver joints).
   - Rerun live: `groups-penplotter-desktop-756-live`, `groups-penplotter-phone-756-live`, `clipboard-live-cross`, `undo-fix-1058-live`.
3. **Slice 3 — Trace Send to Design whole + Break apart + dense photo perf:**
   - Files: `apps/trace/src/edit-view.js` (+ `static-layer.js` direct `artwork` fill path if not already in Slice 1).
   - New fail-first tests: `tests/artwork-trace-1210-live.test.js` (1199 photo → Send to Design makes ~268/314 `artwork` shapes and 0 joints, translucent coloured fills with holes, Break apart, open saved design in Pen Plotter → Fill all).
   - Rerun live: `trace-paint-1208-live`, `trace-solver-gate-1199-live` (re-check piece-count assumptions), `trace-colors-1195-live`, `trace-photo-1206-live`, `paint-1196-live`.
4. **Slice 4 — Cross-app safety (SketchStudio, Shaper, thumbnails):**
   - Files: `packages/ui/design-thumbnail.js`, `apps/sketchstudio/ui/export-manager.js`, `apps/shaper/src/prepare-view.js`.
   - New fail-first tests: `tests/artwork-crossapp-1210-node.test.js`, `tests/artwork-crossapp-1210-live.test.js` (shared-tab switch across all 4 apps, Studio SVG/DXF export, Shaper passive render, zero new UI in Studio/Shaper).
   - Rerun live: `document-tabs-stages-live`, `shared-tabs-684-trace-live`, `clipboard-live-sketchstudio`, `clipboard-live-shaper`.

---

## 8. Measured Impact on the 1199 Dense Photo Trace

Measured via Trace's real worker + `importSvgGeometry` (untracked `.evidence/1210/measure-1199.mjs`):

| Trace fixture (240×180 photo JPEG) | Today: `#core` shapes | Today: joints | Whole-shape (`artwork`) | Reduction |
|---|---:|---:|---:|---:|
| 1199 B&W photo (`trace-solver-gate-1199-live`) | 8,402 (7,254 L + 1,148 C) | 8,402 | **268** (0 solver joints) | **31.4× fewer shapes** |
| 1199 Color photo, 8 colours (`bench-dense-1199`) | 7,371 (5,833 L + 1,538 C) | 7,371 | **314** (0 solver joints) | **23.5× fewer shapes** |
| 1199 Color photo, 16 colours (Trace default) | 11,956 (10,159 L + 1,797 C) | 11,956 | **2,063** (0 solver joints) | **5.8× fewer shapes** |

---

## 9. Open Questions for the Owner

1. **Break apart on a whole imported group vs one shape:** An imported SVG lands grouped as one file; double-clicking enters it to pick an individual shape. Should right-click → **Break apart** also appear on the whole file group (exploding every shape in it at once), or only on individual shapes so you cannot accidentally turn a dense photo back into 10,000 loose pieces?
2. **Bumping the file version (`3` → `4`):** Older app builds cannot draw `artwork` shapes and would show a blank canvas if allowed to open a v4 file. Bumping the version makes older builds show *"newer version — refresh"* instead (while every existing file still opens in the new build). Is that acceptable?
