# One declared list of constraint types (task 1056, phase 1; task 1059, phase 2 batches 2a + 2b; task 1060, batch 2c; task 1062, batch 2d; task 1063, batch 2e part 1; task 1065, batch 2e part 2; task 1066, batch 2e part 3; task 1068, batch 2f)

Why: adding the Polygon constraint (task 1050, commit 3729e621) touched about ten places (constants, the solver Definition, the verifier,
createConstraint / hasConstraint / getConstrainedGeometry, the Design panel row, the transform table, the glyph, the notices' name, plus
delete-manager, fillet and creation placement). PROJECT PRINCIPLE: DECLARE over hand-roll. A constraint type should be ONE declared entry that
every consumer reads.

Phase 1 (task 1056): the survey, the design, and a first slice migrated: POLYGON (the newest) and PARALLEL (an older type with many consumers,
most of them case bodies it SHARES with perpendicular: the slice proves how a type leaves a shared `case A: case B:`).

Phase 2, batches 2a + 2b (task 1059, section 7): PERPENDICULAR and COLLINEAR (the rest of the shape-pair family), HORIZONTAL, VERTICAL and
COINCIDENT (the joint-pair family). The entry shape grew by the facets those types needed (section 2d). Every other type is untouched (batches
2c-2f).

Phase 2, batch 2c (task 1060, section 8): EQUAL, MIDPOINT, POINT_ON_LINE and TANGENT, the multi-form types (shapes or joints; a point on a line
or on an arc; a line or an arc). The entry grew by the facets of their operands and of the relinks (section 2d, task 1060). Every other type is
untouched (batches 2d-2f).

Phase 2, batch 2d (task 1062, section 9): SYMMETRIC, CIRCULAR_PATTERN, RECTANGULAR_PATTERN and OFFSET, the types that already had one module each:
their entries moved into those modules. The entry grew by the facets of their own operands, the ConstraintManager's refusals and the delete /
trim / split rules (section 2d, task 1062). Left per type: distance and angle (the dimension family, 2e) and the cross-type rules (2f).

Phase 2, batch 2e part 1 (task 1063, section 10): DISTANCE and ANGLE are each one entry (#core/distance.js, #core/angle.js: every CONSTRAINT_TYPES value
is declared now), and the DIMENSION facet group (kind, when, valueRefusal, driven, heldBy, measured; the offset's group too) is read by the
parameters, the seams, the verifier, the ConstraintManager, the transform and the UI's value kind. The batch stopped at the task's ~1000-line rule:
the label placement, the renderer's dimension drawing, the Dimension tool's reads, the relinks and the pattern's values are 2e part 2 (10d).

Phase 2, batch 2e part 2 (task 1065, section 11): the dimension's LABEL (`dimension.label`: frame, ends, default placement, the pair's mode) read by
dim-label, addConstraint and the renderer's dimension drawing; a distance's `segmentOf` (the panel row, a distance on a deleted line) and
`measuresJoints` (the delete / fillet relinks at a virtual sharp); `dimension.setsSize` (the collapse rule); the offset's `dimension.geometryRefusal`
(a refused edit's cause). Left (11d): the pattern's values (2e part 3), the Dimension TOOL's reads of its own making, the template preview, an
unreachable edit handler (reported), and creation placement's offset giver (2f, with the rest of creation placement).

Phase 2, batch 2e part 3 (task 1066, section 12): the patterns' VALUES are their entries' `values` group (slots, the parameter table's title, the
undo label, the value labels), read through `valuesOf(c)` by the parameter model (#core/pattern-values.js), the table, the pattern tool, the
renderer and the Select / Dimension tools' value-label rule; the import cycle it would close is avoided at its root (2d, task 1066: no entry
imports a registry reader). Left (12d): the Dimension tool's two "already has one" tests (an owner ruling) and the 2f rows.

Phase 2, batch 2f (task 1068, section 13): the cross-type rules. The math pre-check reads ONE relations table (#core/constraint-relations.js) and the
entries' `impossible`; creation placement reads the entries' `placement` group (key, placeAs, editGiver); the fillet structure has ONE reader
(#core/fillet-structure.js, BUG-560 kept); ONE label per type (owner ruling: "Point on line"); CONSTRAINT_COLORS, isCoincidentConstraint and
`window.__dimEditHandler` removed. Measured, not changed (an owner / advisor ruling first): the coincidence relation's readers (13d) and the status
heuristic (13e). The batch stopped at the ~1000-line rule: 2g (13g).

Phase 2, batch 2g (task 1071, section 14): the status heuristic RETIRED (#core/constraint-status.js is the engine's answer, with the engine's
freedom direction; the debug overlay reads it: 14b); the coincidence readers NOT unified: the probe found the add path storing a 3-joint request
whole (14d, the ruling's STOP); `#ui/input-manager.js showDimInput` removed (14e).

TASK 1073 (section 15): step 1, the pairs are guaranteed at the ONE store step every add / restore path reaches (#core/constraints.js
storeConstraint applies the entry's `expand`, once: 15a); step 2, ONE reader of the coincidence relation, #core/coincident-clusters.js
`coincidentClusters(constraints)`, read by every reader of 13d (15b).

## 1. Survey (origin/main 68a11ea3)

Method: `.evidence/1056/survey.cjs` (local) greps packages/ and apps/ (tests, vendor and comment lines skipped) for every reference to each
CONSTRAINT_TYPES value: `CONSTRAINT_TYPES.<NAME>` / `T.<NAME>` / `CT.<NAME>`, `type === '<name>'`, `case '<name>'`, and `<name>:` /
`'<name>':` table keys. It is a raw grep: a few hits are not the constraint (a TOOL_MODES row, an SVG `polygon` tag, a dimension's `offset:`
field); the consumer table (1a) reads each one.

### 1a. Consumers by facet

What each consumer needs from a type, and its FORM today: **table** = a keyed table (one row per type), **switch** = per-type code (a `switch`,
an if-chain, or a `c.type === X` test), **shared** = one case body several types share.

| consumer (file: function) | facet it needs | form | types it handles |
| --- | --- | --- | --- |
| core/constants.js CONSTRAINT_TYPES | the type id | table | all 17 |
| core/constants.js CONSTRAINT_COLORS | glyph fill / stroke | table | all 17 (all the same blue; **read by nothing**) |
| core/constraints.js createConstraint | the stored record (new, load, undo, paste) | switch (parallel + perpendicular shared) | all 17 |
| core/constraints.js hasConstraint | duplicate test | switch (parallel + perpendicular shared) | 14 |
| core/constraints.js getConstrainedGeometry | the joints / shapes it constrains | switch (shared cases) | 16 |
| core/constraints.js addObjectWith, addConstraint | coincident multi-joint expansion; a distance's default label placement | switch | coincident, distance |
| core/constraint-manager.js STRUCTURAL_TYPES | refused (never driven) on conflict | table (Set) | 11 |
| core/constraint-manager.js validateParams | the pick-and-check path takes these params | switch (shared cases) | 13 (polygon, offset, the patterns: refused) |
| core/constraint-manager.js createConstraint pre-steps | prepare a new one: parallel turns an anti-parallel line round; angle CCW pair order; collinear H-vs-V refusal; perpendicular / tangent branch lock | switch (if-chain) | parallel, angle, collinear, perpendicular, tangent |
| core/constraint-manager.js createConstraint, "find the one just added" | the duplicate test again (a second copy of hasConstraint's pair compare) | switch | H, V, coincident, parallel + perpendicular |
| core/constraint-manager.js _friendlyName | the notices' name | table | 14 (a SECOND label table, it differs from the panel's: 'Point on Line' / 'Point on line') |
| core/constraint-manager.js _mathPreCheck | conflict rules BETWEEN types (parallel vs perpendicular, H vs V, angle vs parallel / perpendicular / H / V, fixed-joint distance, triangle inequality) | switch | H, V, parallel, perpendicular, coincident, distance, angle |
| core/constraint-manager.js symmetric rank check | refusal of a redundant symmetric | switch | symmetric |
| core/constraint-verifier.js measureResidual | the verifier residual (the solver rows' zero set) | switch | all 17 |
| core/constraint-status.js analyzeConstraintStatus | the DOF heuristic's propagation rule | switch (parallel + perpendicular + collinear shared) | coincident, distance, H/V, pointOnLine, midpoint, parallel, perpendicular, collinear, tangent, equal |
| core/solver/definitions.js Definitions | solver rows: row count, residual, Jacobian | table | all 17 + mouse_spring |
| core/solver/engine.js _assemble | the operands (a record that names shapes -> the rows' joints, radius operands, H/V dimension sign lock) | switch (if-chain; collinear + parallel + perpendicular + equal + angle shared) | symmetric, offset, patterns, pointOnLine, midpoint, tangent, distance, equal, the line pairs |
| core/transform.js TRANSFORM_EFFECT, effectKey | rotate / scale effect | table (+ one H/V distance key) | all 17 |
| core/shared-point.js JOINT_PAIR_FORMS | stored joint pairs that are one two-point operand | table | H, V, distance, midpoint, pointOnLine, equal, parallel, perpendicular, angle |
| core/shared-point.js detachFromSharedPoint | dissolve on a split | switch | offset, patterns |
| core/creation-placement.js placementKey, PLACE; creation-placement-table.js WHO_MOVES | who moves when a constraint is created (the Fusion oracle's fitted groups) | switch -> table keyed by placement GROUP (WHO_MOVES written by scripts/fusion-oracle/fit-placement-table.mjs) | 12 types in 18 groups |
| core/creation-placement.js bodyOf | the lone points a constraint carries with its shapes | switch | polygon |
| core/delete-manager.js virtualSharpProtectedJoints and the deletes | which joints survive a delete (a fillet's virtual sharp), offset undimension, H/V/distance on a deleted pair | switch | distance, equal, polygon, offset, H, V, midpoint |
| core/fillet.js applyFillet relinks | how a constraint at a filleted corner is re-linked (to the sharp corner V, to the tangent joints) | switch | coincident, pointOnLine, tangent, equal, distance, polygon |
| core/break.js, trim.js, curve-cuts.js | re-link / drop when a curve is split or trimmed | switch | H, V, equal, midpoint, pointOnLine, tangent, collinear, symmetric |
| core/dim-label.js, dimension-seams.js, parameters.js, tool-ops.js; ui dimension-tool.js, live-dimension-input.js | the DIMENSION family: value, name, label placement, refusals, isDimension | switch | distance, angle, offset |
| core/pattern.js, pattern-values.js; ui parameter-table.js, pattern-tool.js | the pattern family | switch / table | circularPattern, rectangularPattern |
| core/offset.js, symmetric.js, mirror.js, polygon.js | the type's own module (record, rows, residual) | module | offset, symmetric, polygon |
| core/snap-constraints.js, inference-engine.js, close-path.js, shapes.js, slot.js, templates.js; ui line-tool, arc-tool, circle-tool, rect-tool, slot-tool, polygon-tool, sketch-canvas, template-picker | MAKERS: create constraints (snaps, inference, tools, recipes) | producer | (they name a type; they read no facet) |
| ui/input-handlers/constraint-tools.js | the constraint TOOLS (the pick rules of each tool) | switch | per tool |
| ui/svg-renderer.js drawConstraintGlyph | the glyph's icon and where it sits | switch (parallel + perpendicular shared) | 13 + SharedPointCoincident |
| ui/svg-renderer.js the glyph loop, the smart bucket | one glyph or one per shape; the bucket key | switch (if-chain; parallel + equal + collinear shared) | every glyph type |
| ui/svg-renderer.js tool previews, inference hint | the TOOL's preview; inference -> glyph | switch | coincident, parallel, perpendicular, H/V, collinear, tangent |
| ui/fusion-glyphs.js CONSTRAINT_GLYPH | the sheet glyph id | table | 13 + 3 derived |
| ui/design-info-panel.js TYPE_META | the panel row's icon + label (its key order is GROUP_ORDER) | table | 14 |
| ui/geometry-labels.js | the panel row's text | switch | distance, midpoint, equal, pointOnLine, symmetric, coincident |
| ui/hover-manager.js, selection-tools.js, input-manager.js | pick / drag specifics | switch | midpoint, pointOnLine, coincident, H/V |

Already table-driven: CONSTRAINT_TYPES, CONSTRAINT_COLORS, STRUCTURAL_TYPES, Definitions, TRANSFORM_EFFECT, JOINT_PAIR_FORMS, WHO_MOVES / PLACE,
CONSTRAINT_GLYPH, TYPE_META, _friendlyName: TEN type-keyed tables, each with its own row per type, beside the switches. Hand-rolled per type:
createConstraint, hasConstraint, getConstrainedGeometry, validateParams, the pre-steps, "find the one just added", measureResidual, the engine's
operands, the status heuristic, the math pre-check, placementKey, the renderer's glyph code, and the relink rules of delete / fillet / break /
trim.

### 1b. Raw reference matrix (file x type, line numbers at 68a11ea3)

| file | coincident | horizontal | vertical | parallel | perpendicular | collinear | tangent | pointOnLine | distance | equal | angle | midpoint | symmetric | offset | circularPattern | rectangularPattern | polygon |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| apps/penplotter/src/svg-import.js |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | 322 |
| apps/sketchstudio/main.js |  |  |  |  |  |  |  |  | 232 |  |  |  |  |  |  |  |  |
| packages/core/angle-sector.js |  |  |  |  |  |  |  |  |  |  | 107 122 |  |  |  |  |  |  |
| packages/core/break.js |  | 27 | 27 |  |  | 148 | 67 84 | 62 83 112 143 |  | 35 |  | 61 112 |  |  |  |  |  |
| packages/core/close-path.js | 102 127 131 154 |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| packages/core/constants.js | 91 | 92 | 93 | 94 | 95 | 96 | 97 | 98 | 99 | 100 | 101 | 103 | 104 | 105 | 106 | 107 | 108 |
| packages/core/constraint-manager.js | 44 339 653 731 842 1114 | 44 93 339 654 754 762 763 776 800 801 826 828 943 945 1078 1099 1112 | 44 92 339 655 755 762 763 779 800 801 827 829 944 946 1082 1099 1113 | 45 179 342 656 792 810 818 819 831 925 1116 | 45 209 342 657 811 818 819 834 931 1086 1117 | 45 192 658 1126 | 46 216 659 1130 | 46 660 1106 1119 | 128 232 247 385 662 766 858 881 895 968 1049 1121 | 46 661 962 1134 | 187 247 385 663 918 1147 | 47 664 991 1140 | 47 268 282 665 1019 1143 |  |  |  | 666 |
| packages/core/constraint-status.js | 215 662 820 | 35 376 384 636 798 | 36 377 636 798 | 479 | 480 | 481 | 506 507 798 | 402 761 | 281 282 709 797 | 568 |  | 455 |  |  |  |  |  |
| packages/core/constraint-verifier.js | 96 | 105 | 111 | 176 | 200 | 144 | 229 | 117 | 63 102 434 | 288 | 61 74 319 | 347 | 364 | 372 | 381 | 382 | 391 |
| packages/core/constraints.js | 34 203 221 381 638 | 35 229 397 | 36 230 398 | 47 234 409 | 48 235 239 410 | 54 245 247 253 421 | 66 255 261 267 432 | 72 224 226 393 | 77 274 281 291 299 446 557 | 108 305 313 316 471 | 123 318 321 491 | 96 332 334 336 510 | 143 338 343 344 501 | 129 348 | 134 354 | 135 355 | 150 359 524 |
| packages/core/creation-placement-table.js |  |  |  | 334 | 360 | 45 |  | 422 |  |  |  | 302 | 548 |  |  |  |  |
| packages/core/creation-placement.js | 76 95 142 370 | 66 371 | 66 371 | 205 367 | 210 367 | 212 368 | 384 | 69 130 246 373 | 71 374 430 535 546 621 | 369 | 379 | 68 131 133 272 380 382 | 312 383 586 | 541 |  |  | 116 |
| packages/core/curve-cuts.js |  |  |  |  |  |  |  | 155 |  |  |  | 155 156 |  |  |  |  |  |
| packages/core/delete-manager.js |  | 157 | 157 |  |  |  |  |  | 26 157 160 | 26 |  | 163 |  | 58 182 |  |  | 28 |
| packages/core/dim-label.js |  | 195 | 195 |  |  |  |  |  | 155 255 293 341 379 388 |  | 146 226 |  |  | 30 155 255 |  |  |  |
| packages/core/dimension-seams.js |  |  |  |  |  |  |  |  | 304 |  | 304 343 |  |  | 105 |  |  |  |
| packages/core/fillet.js | 62 531 |  |  |  |  |  | 287 680 | 218 542 604 | 567 638 | 549 568 626 710 |  |  |  |  |  |  | 569 |
| packages/core/geometry.js | 199 |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| packages/core/hold-part.js |  |  |  |  |  |  |  |  |  |  |  |  |  | 498 |  |  |  |
| packages/core/inference-engine.js |  | 64 | 64 |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| packages/core/joints.js | 87 |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| packages/core/lock-state.js |  |  |  |  |  |  |  | 26 |  |  |  |  |  |  |  |  |  |
| packages/core/loop-finder.js | 34 |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| packages/core/mirror.js |  |  |  |  |  |  |  |  |  |  |  |  | 134 135 |  |  |  |  |
| packages/core/offset.js |  |  |  |  |  |  | 169 394 |  |  |  |  |  |  | 390 407 422 463 498 529 |  |  |  |
| packages/core/parameters.js |  |  |  |  |  |  |  |  | 44 49 |  | 40 49 51 598 |  |  | 43 49 |  |  |  |
| packages/core/pattern-values.js |  |  |  |  |  |  |  |  |  |  |  |  |  |  | 15 | 19 |  |
| packages/core/pattern.js |  |  |  |  |  |  |  |  |  |  |  |  |  |  | 68 70 82 157 200 210 230 242 249 270 273 293 328 401 442 539 550 637 | 68 70 278 |  |
| packages/core/polygon.js |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | 32 |
| packages/core/shapes.js |  | 47 49 94 | 48 50 | 96 97 142 143 | 95 141 |  |  | 100 101 |  |  |  |  |  |  |  |  | 191 |
| packages/core/shared-point.js | 151 | 85 | 86 | 91 | 92 |  |  | 89 | 87 | 90 | 93 | 88 |  | 134 |  |  |  |
| packages/core/slot.js |  |  |  | 189 |  |  | 185 186 187 188 311 312 313 316 | 235 236 237 238 348 | 151 |  |  | 262 |  |  |  |  |  |
| packages/core/snap-constraints.js | 137 140 141 249 |  |  |  |  |  |  | 179 211 262 |  |  |  | 183 191 201 267 271 277 |  |  |  |  |  |
| packages/core/solver/definitions.js | 406 | 424 | 438 | 534 | 568 | 486 | 596 |  | 285 | 689 | 744 | 457 | 774 | 797 | 862 | 863 | 868 |
| packages/core/solver/engine.js | 176 520 |  |  | 892 | 892 | 522 892 902 | 357 798 | 769 | 682 694 853 869 910 | 885 892 | 892 | 787 | 699 1166 | 709 |  |  |  |
| packages/core/svg-import.js |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | 324 |
| packages/core/templates.js | 129 | 121 122 142 | 121 122 142 305 | 127 |  |  |  |  | 78 139 149 318 | 125 |  | 128 | 476 |  | 486 753 754 | 591 |  |
| packages/core/tool-ops.js |  |  |  |  |  |  |  |  | 200 204 208 209 225 |  | 228 |  |  |  |  |  |  |
| packages/core/transform.js | 34 | 36 190 191 | 37 190 191 193 | 38 | 39 | 40 | 41 | 35 | 46 53 166 | 42 | 45 | 43 | 44 | 48 | 49 | 51 | 50 |
| packages/core/trim.js |  |  |  |  |  |  |  | 216 |  |  |  | 261 | 236 238 248 |  |  |  |  |
| packages/ui/design-info-panel.js | 22 | 23 | 24 | 25 | 26 | 27 | 28 | 29 | 30 | 31 | 32 137 | 33 | 34 |  |  |  | 35 |
| packages/ui/geometry-labels.js | 83 |  |  |  |  |  |  | 75 | 53 55 85 | 66 |  | 53 75 86 | 76 |  |  |  |  |
| packages/ui/hover-manager.js |  |  |  |  |  |  |  |  |  |  |  | 152 |  |  |  |  |  |
| packages/ui/input-handlers/arc-tool.js |  |  |  |  |  |  |  | 124 | 115 121 |  |  |  |  |  |  |  |  |
| packages/ui/input-handlers/circle-tool.js |  |  |  |  |  |  |  |  | 34 |  |  |  |  |  |  |  |  |
| packages/ui/input-handlers/constraint-tools.js | 316 | 98 213 229 237 | 213 237 | 263 | 263 | 365 | 408 412 | 282 286 |  | 107 577 |  | 484 497 | 544 |  |  |  |  |
| packages/ui/input-handlers/dimension-tool.js |  |  |  |  |  |  |  |  | 30 38 229 418 541 571 599 626 661 709 736 784 871 |  | 626 673 |  |  |  |  |  |  |
| packages/ui/input-handlers/line-tool.js |  | 152 223 | 155 226 | 165 199 236 | 160 231 |  | 170 204 241 |  | 86 |  |  | 178 212 249 |  |  |  |  |  |
| packages/ui/input-handlers/live-dimension-input.js |  |  |  |  |  |  |  |  | 190 |  | 350 422 |  |  |  |  |  |  |
| packages/ui/input-handlers/pattern-tool.js |  |  |  |  |  |  |  |  |  |  |  |  | 726 783 |  | 58 88 143 193 226 564 717 926 970 | 59 117 438 821 871 985 |  |
| packages/ui/input-handlers/polygon-tool.js |  |  |  |  |  |  |  |  | 165 |  |  |  |  |  |  |  |  |
| packages/ui/input-handlers/rect-tool.js |  |  |  |  |  |  |  |  | 84 88 |  |  |  |  |  |  |  |  |
| packages/ui/input-handlers/selection-tools.js | 52 | 623 | 623 |  |  |  |  | 143 437 |  |  |  | 644 845 1158 1174 1208 1224 1257 1272 |  |  |  |  |  |
| packages/ui/input-handlers/slot-tool.js |  |  |  |  |  |  |  |  | 373 381 |  |  |  |  |  |  |  |  |
| packages/ui/input-manager.js |  |  |  |  |  |  |  |  |  |  |  | 630 644 652 665 1431 |  |  |  |  |  |
| packages/ui/numeric-input-manager.js |  |  |  |  |  |  |  |  |  |  | 565 571 |  |  |  |  |  | 214 |
| packages/ui/parameter-table.js |  |  |  |  |  |  |  |  |  |  | 36 |  |  |  | 40 | 40 |  |
| packages/ui/preview-manager.js |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | 53 |
| packages/ui/profile-fill.js | 27 |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| packages/ui/sketch-canvas.js | 48 65 |  |  |  |  |  |  |  | 49 66 |  |  |  |  |  |  |  |  |
| packages/ui/snap-detection.js | 30 |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| packages/ui/svg-renderer.js | 630 1393 1396 1401 1475 1488 1582 2030 2050 2053 2212 2476 2661 | 2174 2235 2936 | 2176 2251 2939 | 1393 1405 1414 2050 2180 2267 2284 2668 | 1428 2178 2268 2690 | 1082 1113 1393 1435 1440 2050 2304 2668 2911 | 1393 1444 1455 2050 2182 2344 2932 | 1070 1106 1545 1583 2031 2288 2477 2897 | 456 716 1176 2714 | 1393 2358 2668 | 71 333 467 2831 | 1551 2032 2143 2145 2155 2409 2666 | 2402 2684 | 456 716 2714 | 370 |  | 1849 2437 2478 2666 |
| packages/ui/template-picker.js |  | 205 | 205 |  |  |  |  |  | 129 |  | 130 |  |  |  |  |  |  |

## 2. Design

### 2a. Where it lives, the entry

- A type = ONE module that exports its ENTRY: `#core/parallel.js` PARALLEL_TYPE, `#core/polygon.js` POLYGON_TYPE (polygon.js already was the one
  reader of its record and rows). The entry holds every facet the type has: data (label, icon, glyph id, transform effect) and code (record,
  duplicate test, rows, residual).
- `#core/constraint-registry.js` is the INDEX: `CONSTRAINT_REGISTRY` (type -> entry, frozen), `constraintType(type)` (the entry or null),
  `registryFacet(facet, pick)` (a keyed table's declared rows), `registryTypesWith(facet)` (a set's declared members). It documents the entry
  shape. Adding a type = its module + one line in the index.
- Shared operand FORMS (several types read the same form) live once in `#core/constraint-forms.js` (`sameUnorderedPair`, `shapeEndJoints`), and
  the one solver helper the type modules need, `addGrad`, moved to `#core/solver/grad.js`. These, the type modules and the index import only
  leaf modules (constants, geometry, angle-sector, debug): no import cycle with the solver or the ConstraintManager.

The entry (every facet names its one reader):

| facet | read by | parallel | polygon |
| --- | --- | --- | --- |
| type | the index | 'parallel' | 'polygon' |
| label | constraint-manager _friendlyName (notices), design-info-panel TYPE_META | 'Parallel' | 'Polygon' |
| icon | design-info-panel TYPE_META | '∥' | '⬡' |
| structural | constraint-manager STRUCTURAL_TYPES | true | false (as before: never in the set) |
| validate(p) | ConstraintManager.validateParams | shapes.length === 2 | absent: that path refuses it (as before: made by its maker only) |
| record(p) | constraints.js createConstraint (new, load, undo, paste) | { type, shapes } | polygonConstraintRecord |
| same(c, p) | constraints.js hasConstraint; ConstraintManager.createConstraint's "find the one just added" | unordered shape pair | same joints in order |
| geometry(c, shapes) | constraints.js getConstrainedGeometry | its shapes | its joints + its shapes |
| prepare(state, p) | ConstraintManager.createConstraint | turn an anti-parallel line round (was CM.alignParallelOrientation) | none |
| solver { rows, computeError, computeJacobian, operands } | solver/definitions.js Definitions (the solver's table); engine.js reads `operands` | rows 1, cross(u, v), operands = shapeEndJoints | 2(N-1) linear rows (the Jacobian moved from definitions.js) |
| residual(c, joints, shapes) | constraint-verifier.js measureResidual | angle mod 180 | polygonResidual |
| transform { rotate, scale } | transform.js TRANSFORM_EFFECT | keep / keep | keep / keep |
| jointPairs | shared-point.js JOINT_PAIR_FORMS | { 4: [[0,1],[2,3]] } | none |
| glyph { id, anchor, joint } | fusion-glyphs.js CONSTRAINT_GLYPH (id); svg-renderer.js (anchor) | glyph-parallel, 'eachShape' | glyph-polygon, 'joint' (the centre) |
| filletKeepsSharp | fillet.js (re-link to V), delete-manager.js (keep V) | none | true |
| bodyJoints(c) | creation-placement.js bodyOf | none | [centre] |

### 2b. How the consumers read it (no second source of truth)

- A per-type SWITCH asks the entry first and returns its answer; the migrated type's `case` is removed (from a shared `case PARALLEL: case
  PERPENDICULAR:` only `case PARALLEL:` goes). createConstraint, hasConstraint, getConstrainedGeometry, validateParams, measureResidual,
  _friendlyName, the CM pre-step and "find the one just added", the renderer's drawConstraintGlyph, glyph loop and smart bucket.
- A keyed TABLE keeps its name and its readers (the solver, the transform, the split, the glyph loader and their tests read it unchanged); its
  rows for a declared type are not written in it any more but spread from the registry: `...registryFacet('solver')` (Definitions),
  `...registryFacet('transform')` (TRANSFORM_EFFECT), `...registryFacet('jointPairs')` (JOINT_PAIR_FORMS), `...registryFacet('glyph', g => g.id)`
  (CONSTRAINT_GLYPH), `...registryTypesWith('structural')` (STRUCTURAL_TYPES). `Definitions.parallel` IS `PARALLEL_TYPE.solver` (the same
  object; tests/constraint-registry-1056.test.js B).
- An ORDERED table keeps its order: the Design panel's TYPE_META key order is the panel's group order (GROUP_ORDER), so the declared types keep
  their slot and take icon + label from the entry (`parallel: declaredMeta('parallel')`).
- The renderer DECLARES the anchors and owns their mechanics: `anchor: 'eachShape'` = one glyph beside each shape (the shape-pair layout parallel
  shared with equal / collinear), `anchor: 'joint'` = one glyph in the point glyph.joint(c)'s bucket. The position code a shared case held once
  is held once still: `lineNormalGlyphPos` (the parallel + perpendicular body) is called by the 'eachShape' anchor and by perpendicular's case;
  the engine's two-lines joint list is `shapeEndJoints`, read by parallel's `operands` and by the collinear / perpendicular / equal / angle branch.
  A one-line idiom repeated by the unmigrated types (the unordered pair compare, the `for (sid of shapes) add` loop) stays in their cases: those
  go when their types migrate (phase 2), not copied anywhere new.

### 2c. What moves now, what stays (and why)

MOVED for parallel and polygon: every facet in the table of 2a. TASK 1059: for perpendicular, collinear, horizontal, vertical, coincident every facet
in the tables of 2d. TASK 1060: for equal, midpoint, pointOnLine, tangent every facet in the tables of 2d (task 1060). TASK 1062: for symmetric,
circularPattern, rectangularPattern, offset every facet in the tables of 2d (task 1062). TASK 1063: for distance and angle every facet in the tables of
2d (task 1063), and the offset's dimension group. TASK 1065: the dimension label / relink facets (2d, task 1065). TASK 1066: the patterns' VALUES
(the `values` group, 2d task 1066).

STAYS per type (each needs a design of its own; the guard test lists every kept reference, counted per file, with its reason):

| kept | why it is not a facet of ONE type | phase 2 |
| --- | --- | --- |
| constraint-manager _mathPreCheck | rules BETWEEN two types (parallel vs perpendicular, angle vs parallel, H/V across a parallel): a relation table, not a column of one entry | 2f: a declared RELATIONS table (pairs of types -> the rule) TASK 1068: DONE (13a): the relations table + the entries' impossible |
| constraint-status analyzeConstraintStatus | one propagation body shared by the line-orientation family (parallel, perpendicular, collinear); the DOF of record is the engine's nullity | 2f: a `dofRule` family facet, or retire the heuristic TASK 1068: measured, not changed (13e): its only readers left are the debug overlay's; retire or declare after a ruling (2g) TASK 1071: RETIRED (14b): the status is the engine's answer |
| creation-placement placementKey, PLACE, creation-placement-table WHO_MOVES (and, since task 1052, the H / V of one line placed as its parallel to the axis) | keyed by the placement GROUP (equal -> equal-line-line / equal-circle; distance -> dim-aligned / ...), and WHO_MOVES is WRITTEN by scripts/fusion-oracle/fit-placement-table.mjs from the oracle | 2f: the entry's `placementKey(state, c)`; PLACE and the fitted table stay keyed by group TASK 1068: DONE (13a): placementKey, placeAs (the H / V axis parallel) and editGiver's own givers are the entries' `placement`; PLACE, WHO_MOVES and the hold classes stay |
| constants.js CONSTRAINT_COLORS | read by nothing (every row the same blue) | remove it (phase 2f, its own commit) TASK 1068: REMOVED (13a) |
| makers (shapes, slot, templates, snaps, inference, break's collinear of two pieces, close-path, the design seed) and the TOOLS (constraint-tools, line-tool, the renderer's tool previews, snap preview and inference hint, the constraint-tool list, design-hints), and the ConstraintManager's addHorizontal / addVertical / addPerpendicular / addHorizontalOrVertical | they name a type to CREATE it, or they are about a tool / an inference, not the stored constraint | stay |
| TASK 1059: the COINCIDENCE RELATION (which joints are one point): the solver's cluster packing (engine.js _pack), joints.js getCoincidentJoints, loop-finder, fillet's corner cluster, shared-point joinsAt, close-path's cluster index, profile-fill's hash, snap-detection, selection-tools, the renderer's closed-shape clusters and the origin's coincident points, creation-placement's hold classes and partners, the status heuristic | a topology query of the sketch (which joints are one point), not a facet of one stored constraint; and the readers disagree on a coincident of 3+ joints (loop-finder, the renderer's closed-shape clusters, the fillet's corner cluster, close-path, creation-placement and the status heuristic read every joint; engine.js _pack, joints.js, snap-detection and the origin overlay read the first pair only), so ONE cluster reader is a behaviour decision | 2f: one cluster reader (`coincidentClusters(constraints)`), after the owner rules on 3+ joint records TASK 1068: the readers listed with their reading (13d); not unified (a behaviour change): 2g after the ruling TASK 1071: the ruling's probe (14d): the add path stores a 3-joint request whole: STOPPED, not unified TASK 1073: step 1 (15a): every path stores pairs (#core/constraints.js storeConstraint, the one store step); step 2 (15b): ONE reader, #core/coincident-clusters.js coincidentClusters, every reader on it (every joint of a record) |
| TASK 1059: the renderer's debug overlay freedom direction (a point-on-line's or a collinear's line as a joint's free direction) | a DOF heuristic like analyzeConstraintStatus | 2f, with the `dofRule` TASK 1068: 13e (with the status heuristic) TASK 1071: RETIRED (14b): the engine's direction (freedomDir) |
| TASK 1060: the FILLET structure: the records applyFillet MAKES (its virtual sharp V held on each leg by a point-on-line, one tangent per leg, an equal between two fillet arcs) read back by the fillet feature and its guards: fillet.js (a virtual sharp held on both legs, filletLines, equalFilletArcs, "already filleted"), lock-state.js (a fillet's tangent end resolves to V), break.js touchesFilletLeg (a split fillet arc keeps V), engine.js _keepsFillets (the drag guard of a fillet's line-arc tangent ends) | a feature reading its own makings (like the coincidence relation), not a facet of one stored constraint; and its readers read different forms (filletLines both tangent forms, "already filleted" and the drag guard the line + circle form only: section 8c), so ONE reader is a behaviour decision | 2f: one fillet-structure reader (its legs, its V's holds, its equal arcs) TASK 1068: DONE (13a): #core/fillet-structure.js, every reader its old form (BUG-560 kept) |
| TASK 1060: the snap KIND 'midpoint' (input-manager, hover-manager, selection-tools, snap-constraints' case 'midpoint') and the drag's helpers in selection-tools (a point-on-line's guide line: a DOF heuristic; the Center Rectangle's centre handle: its maker's two point-on-lines on the diagonals) | a snap / a drag rule, not the stored constraint | stay (the guide line: 2f, with the `dofRule`) |
| the dimension family (distance, angle, offset: value, name, label, driven) and the relink rules (delete, fillet, break, trim) for the OTHER types | other types | 2e (TASK 1063: part 1 done, section 10; part 2 the rest, 10d) |
| TASK 1063: the dimension facets still read per type (10c / 10d): dim-label's label frame, ends and default placement, the renderer's dimension drawing, the Dimension tool's reads, the panel row's text, the delete / fillet relinks of a joint-pair distance, the collapse rule's size a driving distance sets, the template's driving dimensions, the dimension edit handler | the batch's ~1000-line stop rule | 2e part 2 (TASK 1065: done but the four rows below, section 11) |
| TASK 1065: the Dimension TOOL's reads (dimension-tool.js hasDrivingDistanceForJoints / ForShape: "this pair / shape already has one"; the pending dimension's form while it is placed: a pair's length, a radius) | the tool reading what IT makes and is placing (a maker, like the constraint tools); its two "already has one" tests are not any declared facet: the pair test counts a REFERENCE too and no mode, the shape test wants a value and no isRadius (heldBy differs on all three), so one facet for them is a behaviour decision | a facet after an owner ruling on the two tests (TASK 1066: not in part 3, the advisor is measuring it in Fusion), or stay as the tool's |
| TASK 1065: the template PREVIEW's dimensions (template-picker.js renderTemplatePreview: the driving distances and angles) | a second renderer of a template recipe's OWN dimensions (templates.js makes distances and angles only), drawn by its own lane rule (task 672) from the distance's forms (a gap between two lines, a joint pair, a radius); dispatching it by the label frame would take in an offset it cannot draw; ONE dimension drawing for both renderers is a visible change | 2f / an owner ruling |
| TASK 1065: apps/sketchstudio/main.js `window.__dimEditHandler` (a distance's edit box) | a hidden global that no code calls (grep of packages, apps, tests, scripts): found, reported (11c); its removal is the owner's call | report TASK 1068: REMOVED (13a) |
| TASK 1065: the renderer's debug overlay radial-lock whisker (the anchor of a joint a distance / a radius holds) | a DOF heuristic of the debug overlay, like its freedom direction | 2f, with the `dofRule` TASK 1068: 13e TASK 1071: RETIRED (14b): a point held about a fixed point has its two whiskers along the tangent |
| TASK 1063: the angle's sector module (#core/angle-sector.js reverseLineInAngleSectors, legacyAngleSector) | the type's own module (its sector math) reading its own record | stay |
| TASK 1062: an OFFSET's dimension facets (dim-label.js its dimension ends and label placement, dimension-seams.js its value refusal, parameters.js its zero refusal and isDimension, the renderer's dimension drawing, creation-placement editGiver: its pieces give way when its distance is edited; TASK 1063 / 1065: all but editGiver read its entry now, editGiver goes with creation placement, 2f) and a PATTERN's VALUES (#core/pattern-values.js PATTERN_VALUES, the parameter table's titles, the undo labels, the value labels the renderer draws, the pattern tools' dialog) | an offset IS a driving distance dimension, and a pattern's quantity / angle / distance are named document parameters: the dimension family's facet group, read by the same consumers as distance and angle | 2e: the `dimension` facet group |
| TASK 1062: the entries' own modules: offset.js (findUndimensionedOffsetPair, undimensionOffset, restoreOffsetDimension, offsetsAfterDelete, offsetRelations read their own record), pattern.js (a circular pattern has a centre, a rectangular one directions: the family's own math), symmetric.js (transferMirrorPairs) | the type's module reading its own record (the module IS the type), not a consumer's branch | stay |
| TASK 1062: the offset RELATION glyph (#core/offset.js OFFSET_RELATION, fusion-glyphs.js `offsetRelation`, the renderer's two glyphs, delete-manager's Delete on it, the context menu) | a DERIVED entity (never a stored constraint, like SharedPointCoincident): not a type of the index | stay |
| TASK 1062: `isPatternConstraint` / PATTERN_TYPES (clipboard's remap, the dimension and selection tools' pattern label, the renderer's pattern labels and highlight) | the pattern FAMILY's one predicate, in its module; its readers are about the pattern's value labels and its paste (2e) | stay (2e: the label readers). TASK 1066: the LABEL readers read `valuesOf(c)` now (the renderer's value labels and their bounds, the Select / Dimension tools' double click and no-drag, the paste's naming of a pasted record's values); left with the family's predicate: the paste's id remap (patternRefs / remapPattern: the family's record readers), the renderer's sketch of a pattern label (its operands are `sources.shapes`: the record's form, isConstraintHidden and dimConstraintUnlessLit), the pattern tool's own guard (editPatternFromLabel) |

### 2d. The entry, extended (task 1059; task 1060 below)

The five types of batches 2a + 2b had facets the phase-1 shape did not hold. Each became ONE declared facet with ONE reader (the registry header
documents the shape), never a branch in its consumer:

| facet | read by | why the phase-1 shape did not hold it | types |
| --- | --- | --- | --- |
| justAdded(c, p) | ConstraintManager.createConstraint, the lookup of the constraint it just added | that lookup was NOT the duplicate test for these types: H / V / coincident took the newest record naming every joint of p (a subset, `same` wants the same set), a collinear took the newest collinear of either form (`same` compares two lines only, so a joints-form collinear would have found nothing). Absent: `same` (parallel, perpendicular) | H, V, coincident (`holdsJoints`), collinear (any) |
| expand(obj) | constraints.js addObjectWith (addConstraintObject, restoreConstraintObject) | a stored coincident of 3+ joints is SEVERAL constraints (the pairs first-other): not one record (the doc's plan called it "a `record` form": it returns the objects to add, so it is its own facet) | coincident |
| prepare returning a reason | ConstraintManager.createConstraint | the collinear pre-step REFUSES (a level line and a plumb line: the over-constrained notice, nothing added); phase 1's prepare could only change params / geometry. The refusal's debug text is the same (`collinear refused: perpendicular axis-aligned lines (H vs V)`) | collinear (refuses), perpendicular (branch lock) |
| solver.rows(c, shapes, shapeOf) | solver/engine.js _assemble | the collinear's row count reads its lines' joints; the engine's one shape index of the assembly (task 702) is passed so the count makes no shape scan (symmetric's and the patterns' rows ignore it) | collinear |
| quarterTurn | transform.js applyGroupTransform | the swap of a 'swapAt90' constraint is a TYPE change (H <-> V), not a row of TRANSFORM_EFFECT (its rows stay { rotate, scale }) | H, V |
| axis | #core/horizontal-vertical.js heldAxisOfPair (the collinear's refusal) | the collinear reads "is this line held level or plumb" from the H / V family's own reader: the collinear module cannot import the registry (the registry imports it) | H ('H'), V ('V') |
| lineEnds | delete-manager.js removeGeometry (namesDeletedLinePair), break.js transferOrientationConstraints (break and trim), inference-engine.js (no H / V inference on a held line) | an H / V is stored on its line's two ends: the constraint is that line's; three consumers named the two types for it | H, V |
| jointsArePoints | #ui/geometry-labels.js constraintGeometryText (the Design panel row) | the row names a coincident's two joints as points, never as the segment between them | coincident |
| glyph anchors 'eachShapeOrMiddle', 'eachLine', 'point', 'pair'; glyph.joint for any glyph at a point; glyph.spot | #ui/svg-renderer.js DECLARED_GLYPH (draw: the glyph loop; pos: drawConstraintGlyph), the glyph bucket, pointGlyphShown | each type's spot code moved VERBATIM into its anchor: a merge of two anchors that give different spots in an edge case is a behaviour decision (section 6) | collinear, perpendicular, coincident, H / V |

The values of the five entries:

| facet | perpendicular | collinear | horizontal / vertical | coincident |
| --- | --- | --- | --- | --- |
| module | #core/perpendicular.js | #core/collinear.js | #core/horizontal-vertical.js (one family factory) | #core/coincident.js |
| label, icon | 'Perpendicular', '⊥' | 'Collinear', '┅' | 'Horizontal' '─', 'Vertical' '│' | 'Coincident', '⊙' |
| structural | true | true | true | true |
| validate | two shapes | two+ shapes, or 3+ joints | 2+ joints | 2+ joints |
| record | { shapes (the given array, no copy), branch? } | { shapes } or { joints } deduplicated (3+) | { joints } | { joints } coerced to ids (the old silent catch moved verbatim) |
| same / justAdded | unordered shape pair / - | unordered shape pair / the newest | the same joint set / holdsJoints | unordered joint pair / holdsJoints |
| geometry | its shapes | its shapes, its joints and their shapes (`shapesTouching`) | its joints and their shapes | its joints and their shapes |
| prepare | lockPerpendicularBranch (moved from the ConstraintManager) | the H-vs-V refusal (lineAxis: heldAxisOfPair, else the line's geometric axis) | - | - |
| solver | 1 row, solver/angle-row.js rightAngleRow; operands shapeEndJoints | N rows (rows(c, shapes, shapeOf)); operands the lines' unique joints | 1 row (y or x difference) | 2 rows |
| residual | the angle error from 90 degrees (branch side) | the largest distance from the line | abs(dy) / abs(dx) | the distance |
| transform | keep / keep | keep / keep | swapAt90 / keep, quarterTurn the other | keep / keep |
| jointPairs | { 4: [[0, 1], [2, 3]] } | - | { 2: [[0, 1]] } | - |
| glyph | glyph-perpendicular, 'eachLine' | glyph-collinear, 'eachShapeOrMiddle' | glyph-horizontal / -vertical, 'pair' | glyph-coincident, 'point', joint = first joint, spot = its two joints |

Shared helpers stay written once: `rightAngleRow` (with the angle row it is built on, `angleRow` / `angleGrad`) moved to `solver/angle-row.js`
(read by definitions.js: the angle Definition and a tangent at a shared end; and by perpendicular.js); `shapeEndJoints`, `sameUnorderedPair`, and
TASK 1059's `shapesTouching` and `holdsJoints` in constraint-forms.js; `lineNormalGlyphPos` (the 'eachShape' and 'eachLine' spot) and
`drawEachShapeGlyphs` (the shape-pair layout parallel, collinear and EQUAL share) in the renderer.

#### The entry, extended (task 1066): the patterns' VALUES, and the module split it needs

Batch 2e part 3 moves the pattern's VALUES (named document parameters: Fusion's quantity / totalAngle, quantityOne / Two, distanceOne / Two) into
the two pattern entries: one facet group `values` (the registry header documents the shape), read through ONE accessor `valuesOf(c)` in
#core/constraint-registry.js (as `dimensionOf`):

| facet | read by | was | types |
| --- | --- | --- | --- |
| values.slots [{ slot, kind, field, k?, label }] | #core/pattern-values.js (patternValueSlots / patternSlot / patternSlotValue / patternSlotChanges / patternValuesIn, namePatternValues), and through it the parameter model (#core/parameters.js dimensionEntries, entryValue, entryKind, previewDimensionInput, countLabel), #core/dimension-seams.js, the paste (#ui/clipboard.js), the pattern tool | #core/pattern-values.js PATTERN_VALUES (keyed by type) | both patterns |
| values.title | #ui/parameter-table.js buildParameterRows (a value's row: "<title>: <slot label>") | #ui/parameter-table.js PATTERN_TITLE (keyed by type) | 'Circular pattern', 'Rectangular pattern' |
| values.undoLabel | #ui/input-handlers/pattern-tool.js (the create / edit undo step, the live edit's label) | #core/pattern.js PATTERN_UNDO_LABEL (keyed by type) | 'circular pattern', 'rectangular pattern' |
| values.label { handles, anchor, slots(h), text(c, h, fmt) } | #ui/svg-renderer.js valueLabelItemsFor (the value labels drawn, computeDimLabelBounds); the renderer owns the anchors (VALUE_LABEL_ANCHOR: 'beside', 'pastEnd') and injects the text format (`fmt` = { angle, length }: core never imports the UI's text) | #ui/svg-renderer.js patternDimItemsFor's `c.type === CIRCULAR_PATTERN ? ... : ...` | circular: patternHandles, 'beside', ['quantity', 'angle'], "N × A° [sym]"; rectangular: patternHandles, 'pastEnd', [quantity k, distance k], "N × d [extent]" |
| valuesOf(c) (presence) | the value-label readers: the renderer (draw the value labels, their bounds), the Select and Dimension tools (a value label opens its values' dialog on a double click and has no position of its own to drag), the paste (a pasted record's values take the next free names) | `isPatternConstraint(c)` in those readers | both patterns |

THE CYCLE, and where it is broken (the 1063 rule: an entry module must not import a module that reads the registry; break a cycle at its root,
never a second index). Before: #core/pattern.js (an entry) imported #core/pattern-values.js (patternSlotTexts, for its record's `names` /
`expressions`) and the leaf #core/dimension-names.js (namePatternValues, for a new pattern's names), which imported pattern-values.js
(patternValueSlots: which slots a record has). With the slots in the entries, pattern-values.js must read the registry, so
registry -> pattern.js -> pattern-values.js -> registry (and registry -> offset.js / pattern.js -> dimension-names.js -> pattern-values.js ->
registry) would be cycles: a process that loads pattern.js or offset.js first would read CIRCULAR_PATTERN_TYPE / OFFSET_TYPE before it is
defined. The ROOT: the only modules that need "the slots of ANY record" without the registry are the naming leaf and the pattern module itself.
The split:
- #core/pattern-values.js becomes the READER of the values group (it imports the registry and the leaf; no entry imports it: the guard checks).
  Its exports are unchanged for its readers; `patternSlotTexts` moved into #core/pattern.js (`slotTexts(slots, map)`: its one caller is the
  record), `namePatternValues` moved here from dimension-names.js (`nameValueSlots(constraints, c, patternValueSlots(c), parameters)`;
  #core/parameters.js re-exports it from here, its callers are unchanged).
- #core/pattern.js reads ITS OWN slots (`ownValues(c)`: the record's entry's values; the family module reading its own record, like its centre /
  directions math): the record keeps its declared slots' names / formulas, applyPattern names its new values with `nameValueSlots` and its slots.
- #core/dimension-names.js (the leaf the entries import) imports NOTHING: `nameValueSlots` takes the slots to name (moved verbatim from
  namePatternValues, the slots a parameter), and `nextDimensionName` reads a record's value names from the record itself, its stored
  `names` ({ slot: name }). That is the same set: every writer of `names` writes declared slots only (patternConstraintRecord keeps only its
  declared slots with a non-empty text; nameValueSlots names declared slots; #core/parameters.js writeEntry an entry's declared slot; the paste's
  remapPattern drops them and they are named again), and no other type's record has `names` (its entry's `record` builds it field by field).
  The guard checks the record drops an undeclared name (B, TASK 1066).
- No new module: tests/import-order-1063.test.js loads every core module first on its own and names pattern.js, pattern-values.js,
  dimension-names.js and parameters.js.

#### The entry, extended (task 1065)

Batch 2e part 2 needed these facets (the registry header documents the shape), never a branch in their consumer:

| facet | read by | why the shape did not hold it | types |
| --- | --- | --- | --- |
| dimension.label.frame ('linear' / 'angular') | #core/dim-label.js projectDimLabel (the projection of a dropped / legacy label), updateConstraintOffset (the placing rule), through ONE accessor `labelOf(c)`; #ui/svg-renderer.js the dimension drawing, the label bounds (computeDimLabelBounds), the label boxes no glyph may cover, angleDimGeomFor (through `drawnFrame`: isDimension first, so an offset with a free distance draws none, as before) | the frames were type compares in each reader. A RADIUS record (`isRadius`) stays a record FORM read before the frame (polar about its centre), as it was read before the type in every reader: moved as it was | distance, offset 'linear'; angle 'angular' |
| dimension.label.ends(c, joints, shapes) | dim-label.js resolveDimEndpoints (every reader of a label's two ends: the renderer, templates.js, the placement); updateConstraintOffset (a linear dimension with its own ends sets only its offset while placing, as a line-line distance) | the offset's ends are its own (its first piece -> its offset): dim-label imported offset.js for them; it reads the entry now | offset (offsetDimensionEnds) |
| dimension.label.defaultPlacement | #core/constraints.js addConstraint (a new one with no placement of its own takes the default), dim-label.js defaultLabelPlacement (the dimensions it places) and labelPointOf (the labels it knows; concentric diameter labels stagger) | three type compares naming the distance | distance |
| dimension.label.pairMode | dim-label.js updateConstraintOffset: while a joint-pair record is placed, another DRIVING dimension of this facet on the same pair in the same mode makes it a reference (the same-edge reference) | the conflict named the distance type; it is NOT heldBy (heldBy skips a point-to-line and a radius and has no `oc !== c`): this rule, moved as it was | distance |
| segmentOf(c) -> { ends: [a, b], point? } or null | delete-manager.js removeGeometry (a dimension on a deleted line goes), #ui/geometry-labels.js constraintTargets (it binds that line; a pair no one line holds: its points only) and constraintGeometryText (a point-to-line's row: the point, then the line) | a joint-pair / point-to-line distance was named by type in three readers; it is not the midpoint's `pointOnPair` (Break does not split a line at a dimension's point; a midpoint's row says "on") nor `lineEnds` (break / trim and the inference read that) | distance |
| measuresJoints (now also the distance's) | delete-manager.js virtualSharpProtectedJoints, fillet.js applyFillet (the facet task 1060 made for the equal) | the two readers named the joint-pair distance beside the facet | distance (joints >= 2; both readers skip a radius first, as before) |
| dimension.setsSize | #core/constraint-verifier.js findCollapsedShape (a size a DRIVING one sets is the user's: never judged collapsed) | a type compare; an offset is a driving length dimension too but never exempted a size (the probe: an offset record on a line's ends, the line is still judged collapsed) | distance |
| dimension.geometryRefusal(c, v, joints, shapes, length) | #core/dimension-seams.js commitDimensionEdits (the cause a refused list of edits names) | a type compare and an import of offset.js | offset (offsetValueRefusal) |

The values: DISTANCE `label: { frame: 'linear', defaultPlacement: true, pairMode: true }`, `setsSize: true`, `segmentOf` (2 joints `{ ends: [a, b] }`,
3 joints `{ ends: [a, b], point: p }`), `measuresJoints` (joints >= 2); ANGLE `label: { frame: 'angular' }`; OFFSET `label: { frame: 'linear', ends:
offsetDimensionEnds }`, `geometryRefusal: offsetValueRefusal`. dim-label.js imports the registry (no entry module imports dim-label.js: no cycle;
`import-order-1063` still loads every core module first on its own).

#### The entry, extended (task 1063)

The two types of batch 2e part 1 needed these facets (the registry header documents the shape), never a branch in their consumer:

| facet | read by | why the shape did not hold it | types |
| --- | --- | --- | --- |
| same returning null | constraints.js hasConstraint | the distance's old duplicate test ENDED the search with false at the first record of the same joints in another mode, and at a reference radius under a new driving one: a later exact duplicate was never seen. `same` returning false continues the search; null stops it (verbatim) | distance |
| sameLogs | constraints.js hasConstraint | the two types' duplicate tests wrote their own debug lines ('(distance joints)', '(angle/equal)'): moved verbatim, so hasConstraint writes no second line for them | distance, angle |
| solver.zeroRow(params) | solver/engine.js _assemble | a radius whose shape gives neither a radius unknown nor a centre-rim pair was an explicit zero row named by type in the engine | distance |
| solver.ownOperands (the H / V side lock) | solver/engine.js _assemble | the distance's four operand branches (the dimSign lock, the point-to-line row, the radius operand, the line-line [P, A, B]) moved VERBATIM; ownOperands (task 1062) runs always, and the record-joints-empty branches keep their `joints.length === 0` test | distance |
| transformRows + transformKey(c) | transform.js TRANSFORM_EFFECT, effectKey | a horizontal / vertical distance has another effect than its type's row ('distanceHV': swapAt90): a FORM of the record, not a type | distance |
| quarterTurn as a function | transform.js applyGroupTransform | the H / V distance's quarter turn swaps its MODE (and drops its side lock) in place; the H / V constraints' quarterTurn is a type id | distance |
| dimension { kind, when, valueRefusal, driven, heldBy, measured } | #core/parameters.js (isDimension, dimensionKind, dimensionUnit, dimensionValueRefusal), #core/dimension-seams.js (isDimensionDetermined: driven; toggleDriving: measured), #core/constraint-verifier.js measureDimension (measured), the ConstraintManager (heldBy; driven: the rank-test reference, the kept-as-reference add), transform.js (driven: a non-quarter turn makes an H / V dimension a reference), the UI's value kind (dimensionKind) | the dimension family's facets were per-type branches in each of these | distance, angle, offset |
| dimensionOf(c) in constraint-registry.js; NO entry module imports #core/parameters.js | every reader of the dimension group (parameters.js, dimension-seams, the verifier, the ConstraintManager, transform.js) | #core/parameters.js reads the registry, and two ENTRIES (offset.js, pattern.js) imported parameters.js: a cycle in which the index reads OFFSET_TYPE before offset.js defined it (reproduced: 7 quick tests `Cannot access 'OFFSET_TYPE' before initialization` when offset.js loads first). Broken at its root (advisor review): the automatic names (AUTO_NAME_PREFIX, nextDimensionName, namePatternValues) moved verbatim to the LEAF #core/dimension-names.js (parameters.js re-exports them), the Offset box's text (evaluateOffsetDistance, parseOffsetDistance) to #core/offset-text.js (the box's input, not the entry; no re-export). The guard checks the entries import no parameters.js; tests/import-order-1063.test.js loads every core module first on its own | distance, angle, offset |

The values of the two entries (and the offset's group):

| facet | distance | angle |
| --- | --- | --- |
| module | #core/distance.js DISTANCE_TYPE | #core/angle.js ANGLE_TYPE |
| label, icon | 'Distance', '↔' | 'Angle', '∠' |
| structural | false | false |
| validate | a pair or a point-line (2 or 3 joints), a radius, two lines | two lines and a value |
| record | moved verbatim (a radius, a line-line, a joint pair / point-line; withDimensionState) | moved verbatim (the default sector of a driving one) |
| same / justAdded | moved verbatim (null ends the search), sameLogs / the newest | the unordered pair, sameLogs / the newest |
| geometry | its joints and the shapes they lie on, a radius's shape, a line-line's lines | its lines |
| prepare | - | the counter-clockwise pair order (orderAnglePairCCW, moved from the ConstraintManager) |
| solver | 1 row (moved from definitions.js), ownOperands (moved from engine.js), zeroRow | 1 row (moved), operands shapeEndJoints (as parallel's) |
| residual | |measured - value| (distanceNow, moved from the verifier) | moved verbatim from the verifier |
| transform | keep / scaleValue; transformRows distanceHV swapAt90 / scaleValue, transformKey, quarterTurn (the mode swap) | keep / keep |
| jointPairs | { 2: [[0, 1]], 3: [[1, 2]] } | { 4: [[0, 1], [2, 3]] } |
| glyph, panel | none (its dimension label); panel 'Distance' (rowLabel's Radius / Diameter stay the panel's) | none (its dimension label); panel 'Angle' |
| dimension | length; valueRefusal sizeRefusal (SIZE_REFUSAL moved here); driven; heldBy (_edgeHasDrivingDistance, moved from the ConstraintManager); measured { value } | angle; valueRefusal the 0 < v <= 360 rule (moved from parameters.js); driven; measured measureAngleDimension (moved from the verifier) |

The offset's group (OFFSET_TYPE.dimension, in #core/offset.js): length; when: its distance is dimensioned; valueRefusal: any
value but 0 (OFFSET_ZERO_REASON, moved from parameters.js to offset.js, re-exported by parameters.js); not driven, no heldBy, no measured (as before: isDimensionDetermined
and measureDimension named distance / angle only).

#### The entry, extended (task 1062)

The four types of batch 2d already had one module each; moving their entries in needed these facets (the registry header documents the shape),
never a branch in their consumer:

| facet | read by | why the shape did not hold it | types |
| --- | --- | --- | --- |
| solver.ownOperands(c, ctx) | solver/engine.js _assemble (always, in place of the joints the record names) | their records do not name their rows' operands as joints, and a symmetric's points form HAS joints (so `operandParams`, read only for a record without joints, cannot carry it): the engine's three branches moved VERBATIM into the entries; ctx = operandParams' plus `shapes` (the operand readers symmetricOperands / offsetOperands / patternOperands read the shape list) | symmetric, offset, the patterns |
| solver.dragHolds(c, shapes) | solver/engine.js _mirrorLineDragHolds (UX-10 / B-12d) | a free symmetry line holds still in a drag unless it is dragged: the engine named the type | symmetric |
| solver.scalarUnknown, solver.validScalar | solver/engine.js (snapshotSolverState, _pack, _scalarsValid) | already on the offset's Definition: moved with it, unchanged | offset |
| impossible(params, ctx) | ConstraintManager._mathPreCheck | the symmetric's own impossibility (the same point twice, the line as an entity, fixed points not mirrored) was a case of the pre-check; it is ONE type's rule, not a rule between types (midpoint's fixed-points check, still in the pre-check, can take the same facet in 2f) | symmetric |
| pickRefusal(reason) | ConstraintManager.createConstraint | an invalid pick is told as "Symmetric rejected - reason", not the over-constrained notice: the manager named the type and its one conflict reason | symmetric |
| refuseRedundant | ConstraintManager.createConstraint | a symmetric the sketch already determines is refused (the engine's rank test): the manager named the type (its debug text keeps reading `symmetric refused: rank-redundant`, `${type}`) | symmetric |
| reads(c, shapes, hasRadiusUnknown) | creation-placement.js constraintOperands (the transform's inside constraints, solveGivingWay, the ConstraintManager) | a symmetric reads its mirrored joints and its line as a REFERENCE; a pattern only its COPIES: two type branches (hasRadiusUnknown is passed: the entries cannot import the engine) | symmetric, the patterns |
| aboutLine(c) | #ui/geometry-labels.js constraintGeometryText | the panel row "A - B about Line" named the type | symmetric |
| trimEnds(state, lineId, gone, kept) | trim.js keepLineConstraints | TASK 1018's mirror-pair-to-line-form rule (transferMirrorPairs) was trim.js's own function naming the type: moved VERBATIM into symmetric.js | symmetric |
| afterDelete(state) | delete-manager.js removeGeometry (skips the records, then runs each distinct rule once, in the index's order) | task 1046's own rules (patternsAfterDelete, offsetsAfterDelete) were called by name and the offset skipped by type; the index's order keeps the patterns' rule first (it can remove copies the offset's then reads). A pattern record names nothing in the generic fields, so skipping it changes nothing | the patterns (one shared rule), offset |
| deleteInPlace(c) | delete-manager.js deleteConstraints | task 667: Delete on an offset's label keeps the relation with a free distance (undimensionOffset): the delete named the type | offset |
| dissolvesOnDetach(c, curveId, stayIds) | shared-point.js detachFromSharedPoint | TASK 1041 / 1046: the split's dissolve of an offset / a pattern named both types | offset, the patterns |
| glyph anchor 'eachEntity' (glyph.entities), and an anchor's `forParent` | #ui/svg-renderer.js DECLARED_GLYPH | the symmetric's glyph-loop branch and drawConstraintGlyph case moved VERBATIM into the anchor; its copies were drawn for their parent (lit with it), the other declared anchors' copies are not: `forParent` keeps that difference | symmetric |
| glyph optional, icon optional | fusion-glyphs.js, the renderer; the Design panel | an offset draws no glyph of its own (its dimension, 2e, and its DERIVED relation glyph), a pattern its value labels; neither has a panel slot (their rows take the panel's fallback icon), as before | offset, the patterns |
| label = the type id | ConstraintManager._friendlyName | an offset / a pattern had no name of its own in the notices (`names[type] \|\| type`); a real name is a visible text change (ONE label: 2f) | offset, the patterns |

The values of the four entries:

| facet | symmetric | circularPattern / rectangularPattern | offset |
| --- | --- | --- | --- |
| module | #core/symmetric.js SYMMETRIC_TYPE | #core/pattern.js (one family factory, patternType) | #core/offset.js OFFSET_TYPE |
| label, icon | 'Symmetric', '⇹' | the type id, none | 'offset', none |
| structural | true | false | false |
| validate | the line and two points, or two shapes | - (the tools make it) | - (the Offset tool makes it) |
| record | { joints, line } or { shapes, line } (a task-563 lines record's joints dropped) | patternConstraintRecord | offsetConstraintRecord + withDimensionState (moved to #core/dimension-state.js, shared with constraints.js) |
| same / justAdded | the same line and pair, either order / the newest | none (false) | none (false) |
| geometry | its joints, its shapes and its line | patternRefs | its pieces (a deleted one is null) |
| impossible, pickRefusal, refuseRedundant | symmetricImpossible, every reason but SYMMETRIC_FIXED_REASON, true | - | - |
| solver | the mirror rows (mirrorPair*, mirrorOnLine*, moved from definitions.js), ownOperands, dragHolds | the pattern rows (patternError / patternJacobian moved from definitions.js), ownOperands (the row parts) | the offset rows (moved), scalarUnknown / validScalar, ownOperands |
| residual | moved verbatim from the verifier | moved verbatim | moved verbatim |
| transform | keep / keep | keep / keep; refuse / refuse | keep / scaleValue |
| reads | the mirrored joints, the sizes' radius unknowns, the line a reference | the copies (patternCopyOperands) | - |
| relinks | aboutLine, trimEnds | afterDelete (patternsAfterDelete), dissolvesOnDetach (a source curve) | afterDelete (offsetsAfterDelete), deleteInPlace (undimensionOffset), dissolvesOnDetach (its chain separated) |
| glyph | glyph-symmetric, 'eachEntity' | none (value labels) | none (dimension + derived relation glyph) |

#### The entry, extended (task 1060)

The four types of batch 2c had facets the shape did not hold. Each became ONE declared facet with ONE reader set (the registry header documents
the shape), never a branch in its consumer:

| facet | read by | why the shape did not hold it | types |
| --- | --- | --- | --- |
| solver.operandParams(c, ctx) | solver/engine.js _assemble | a record that names a CURVE (a point on a circle, a tangent, an equal of circles, a midpoint of an arc) needs the assembly's radius operand / size term of that curve and dense indices, not only joint ids (`operands`). ctx = { shapeOf, jointIndex, positions, radiusAt, radiusOperand, sizeTerm }: the engine's ONE reader of each, shared with symmetric, offset, the patterns and the radius distance; each type's branch moved VERBATIM (the shared-end tangent's operand, engine.js _sharedEndTangent, moved into #core/tangent.js) | pointOnLine, midpoint, tangent, equal |
| curveRefusal | ConstraintManager.pointOnCurveRefusal (createConstraint, the snap path) | the curve-kind refusal named the type (`type !== POINT_ON_LINE`) | pointOnLine ('pointOnCurve') |
| panelLabel | #ui/design-info-panel.js TYPE_META (declaredMeta) | the panel's wording differs from the notices' ('Point on line' / 'Point on Line'); ONE label is an owner ruling (2f) | pointOnLine |
| onCurve(c) | curve-cuts.js heldJointsOn, break.js heldBy, the renderer's open-end rule, #ui/geometry-labels.js ("P on Curve") | the { joint, shape } FORM (a point held ON a curve) is shared by two types; constraint-forms.js `jointOnShape` reads it once | pointOnLine, midpoint (arc form) |
| pointOnPair(c) | delete-manager.js (it goes with its line), curve-cuts.js (Break splits that line at the point), the renderer's open-end rule, geometry-labels.js (its line; "m on Line") | the line form [a, b, m] was named per type in four places | midpoint |
| halvesSweep | break.js splitArcConstraints, trim.js keepArcConstraints | an arc midpoint goes when its arc is split or trimmed: the rule named the type | midpoint |
| followSplit(c, split) | break.js breakLine + splitArcConstraints, trim.js keepLineConstraints | what a constraint does when a curve it names is split (a point follows the piece it lies on; a tangent follows the piece of a split ARC its other curve meets) was a per-type branch in three places; split = { from, to, holds(joint), meets(shape) (an arc split only) } | pointOnLine, tangent |
| filletLegHold | fillet.js applyFillet (the corner relink) | a point-on-line at the filleted corner on a leg is dropped (the fillet makes V's own): the rule named the type | pointOnLine |
| measuresJoints(c) | fillet.js applyFillet (re-linked to V, value kept), delete-manager.js virtualSharpProtectedJoints (V kept) | a joints-form equal measures lengths like a joint-pair distance (`filletKeepsSharp`, the polygon's, keeps V on other terms: V alone while its shapes remain) | equal |
| ownArcOf(c) | fillet.js applyFillet (its rim follows the arc leg), break.js arcOwnEquals (Break / Trim make it again per piece) | an arc's own structural equal [centre, rim, centre, rim] was recognised per type in two places | equal |
| rowJoin | #ui/geometry-labels.js constraintGeometryText | the panel row joins an equal's operands with ' = ' | equal |
| justAdded: () => true | ConstraintManager.createConstraint, the lookup of the one just added | before task 1060 that lookup took the NEWEST record of an undeclared type (any form): kept exactly for these four (their `same` would be another rule) | all four |
| glyph anchors 'eachSize', 'above' (glyph.joint, glyph.curve), 'onPoint' (glyph.at), 'touch' | #ui/svg-renderer.js DECLARED_GLYPH | each type's spot code moved VERBATIM into its anchor (an equal's spot beside a line or outside a circle's rim: sizedShapeGlyphPos; a point-on-line's straight above its point; a midpoint's on its point; a tangent's at the touch point, tangentGlyphSpot); a merge with 'eachShape' / 'joint' would move glyphs in edge cases (section 6) | equal, pointOnLine, midpoint, tangent |

The values of the four entries:

| facet | equal | midpoint | pointOnLine | tangent |
| --- | --- | --- | --- | --- |
| module | #core/equal.js | #core/midpoint.js | #core/point-on-line.js | #core/tangent.js |
| label, icon | 'Equal', '=' | 'Midpoint', '◐' | 'Point on Line' (panel 'Point on line'), '•' | 'Tangent', '◜' |
| structural | true | true | true | true |
| validate | two shapes, or 4+ joints | three joints, or { joint, shape } (no joints) | joint and shape | line and circle, or two shapes |
| record | { shapes } or { joints } (4+) | { joints: [a, b, m] } or { joint, shape } | { joint, shape } | { line, circle, shapes? (2), branch? } or { shapes, branch? } |
| same | the unordered shape pair; the joints form: the same two pairs | the same point and unordered ends; the same point on the same arc | the same point on the same curve | the same line + circle; the unordered shape pair |
| geometry | its shapes; its joints and their shapes | its joints and their shapes, its point and its arc | its point, its curve | its line, circle, shapes |
| prepare | - | - | - | lockTangentBranch (moved from the ConstraintManager) |
| solver | 1 row; operandParams: the size terms (a circle operand) or the lines' joints (shapeEndJoints) | 2 rows (the arc form's Jacobian arcMidpointGrad moved in); operandParams: the arc form | 1 row (line or circle); operandParams: [P, A, B] or [P, C] + the radius operand | 1 row (the shared-end row sharedEndTangent moved in); operandParams: the radius operands, the shared end |
| residual | moved verbatim from the verifier | moved verbatim | moved verbatim | moved verbatim |
| transform | keep / keep | keep / keep | keep / keep | keep / keep |
| jointPairs | { 4: [[0, 1], [2, 3]] } | { 3: [[0, 1]] } | { 3: [[1, 2]] } | - |
| glyph | glyph-equal, 'eachSize' | glyph-midpoint, 'onPoint' | glyph-coincident, 'above', spot = its point | glyph-tangent, 'touch' |
| relinks | measuresJoints, ownArcOf, rowJoin | onCurve, pointOnPair, halvesSweep | curveRefusal, onCurve, followSplit, filletLegHold, panelLabel | followSplit |

Shared helpers stay written once: THE radius operand (`radiusValue`, `addRadiusDerivative`) and THE size term (`sizeValue`, `addSizeGrad`)
moved verbatim from definitions.js to `solver/radius-operand.js` (read by definitions.js: symmetric, offset, the patterns, a body point on a
circle; and by #core/point-on-line.js, #core/tangent.js, #core/equal.js); the engine's `_radiusAt` / `_radiusOperand` / `_sizeTerm` stay the
engine's (passed in ctx); `jointOnShape` in constraint-forms.js; `rightAngleRow` (solver/angle-row.js) now read by perpendicular.js and
tangent.js; the solver's snake_case `Definitions.point_on_line` is an alias of the declared `Definitions.pointOnLine` (tests and the coverage
inventory read it; the inventory folds the pair into the snake_case key, as its comment always said).

## 3. Phase 1 slice: what changed

- NEW `packages/core/constraint-registry.js` (the index), `packages/core/parallel.js` (PARALLEL_TYPE), `packages/core/constraint-forms.js`,
  `packages/core/solver/grad.js`; `packages/core/polygon.js` gains POLYGON_TYPE (its Jacobian moved in from definitions.js).
- REMOVED per-type code: definitions.js `parallel` / `polygon` rows; constraints.js the PARALLEL / POLYGON cases of createConstraint,
  hasConstraint, getConstrainedGeometry; constraint-manager.js PARALLEL in STRUCTURAL_TYPES, validateParams, the pre-step, the created lookup,
  _friendlyName (and POLYGON there), `ConstraintManager.alignParallelOrientation` (moved to parallel.js; its only caller was the pre-step);
  constraint-verifier.js the PARALLEL and POLYGON cases; engine.js 'parallel' in the line-pair branch; transform.js, shared-point.js,
  fusion-glyphs.js, design-info-panel.js their parallel / polygon rows; fillet.js, delete-manager.js, creation-placement.js their `POLYGON`
  tests; svg-renderer.js the PARALLEL and POLYGON glyph cases and tests.
- Callers whose last non-test caller went: `ConstraintManager.alignParallelOrientation` (moved, not removed: now parallel.js's private
  function). The constraint-manager import of `reverseLineInAngleSectors` went with it (parallel.js imports it).
- Tests: NEW tests/constraint-registry-1056.test.js (the entries, the tables read them, and a source guard: a new per-type branch for a declared
  type fails); tests/harness/coverage/inventory.js finds a declared type's solver Definition and structural flag in its entry.

## 4. Phase 2 plan (after review)

Each batch = one task, the same proof (every oracle identical, saves byte-identical), the guard's KEEP list shrinking. Sizes estimated from the
1a references (lines touched, both signs):

| batch | types | what moves | est. diff |
| --- | --- | --- | --- |
| 2a | perpendicular, collinear | DONE (task 1059, section 7): the rest of the shape-pair family: record (perpendicular branch lock), same, geometry, rows (rightAngleRow stays shared in solver/), operands, residual, glyph, jointPairs, the pre-steps (branch lock, collinear axis refusal) | ~+250 / -230 (2a + 2b: +907 / -750 with the guard) |
| 2b | horizontal, vertical, coincident | DONE (task 1059): the joint-pair family: + transform swapAt90 (quarterTurn), the H/V relinks of break / delete (lineEnds; fillet has no H / V rule), coincident's multi-joint expansion (expand), the glyph anchors 'pair' and 'point' | ~+400 / -380 |
| 2c | equal, midpoint, pointOnLine, tangent | DONE (task 1060, section 8): the multi-form types (shapes or joints; line or arc): their forms in constraint-forms.js, the operands (radius operands, shared-end tangent), the relinks | ~+650 / -600 (task 1060: +1261 / -1013 with the guard) |
| 2d | symmetric, offset, circularPattern, rectangularPattern | DONE (task 1062, section 9): already one module each: their entries moved in (record, rows + their own operands, residual, transform, glyph, the ConstraintManager's refusals, the delete / trim / split rules) | ~+250 / -230 (task 1062: +769 / -552 with the guard) |
| 2e | distance, angle | PART 1 DONE (task 1063, section 10): the two entries (record, same, geometry, rows + operands, residual, transform, jointPairs, the angle's pair order) and the `dimension` group read by parameters, the seams, the verifier, the ConstraintManager, the transform, the UI's value kind (+790 / -552 with the guard, before the docs); PART 2 DONE (task 1065, section 11): the label facets (dim-label, addConstraint, the renderer's dimension drawing), segmentOf / measuresJoints (the panel row, the delete / fillet relinks), setsSize (the collapse rule), the offset's geometryRefusal (+124 / -71 with the guard, before the docs); PART 3 (11d): the PATTERN's values (PATTERN_VALUES, the parameter table's titles, the undo labels, the renderer's value labels, the `isPatternConstraint` label readers) and, after an owner ruling, the Dimension tool's "already has one" tests | ~+300 / -250 |
| 2f | cross-type | the RELATIONS table for _mathPreCheck; the status `dofRule` families (or retire it; and the debug overlay's freedom direction); `placementKey` into the entries; CONSTRAINT_COLORS removed; ONE label (the two label tables differ today: 'Point on Line' vs 'Point on line': the owner picks one, a visible text change); TASK 1059: ONE coincidence-cluster reader (an owner ruling on 3+ joint coincidents first, 2c); the glyph anchors that differ only in edge cases merged (section 6, an owner ruling); TASK 1060: ONE fillet-structure reader (its readers read different tangent forms, 8c: a behaviour decision; TASK 1062: BUG-560, an arc-arc fillet's "already filleted" is missed); TASK 1062: the midpoint's fixed-points check as its `impossible` facet; a name for offset and the patterns (ONE label) | ~+300 / -350 |
| 2g | cross-type, the rest | TASK 1068 (2f, section 13) DONE: the relations table, the entries' placement group, the fillet structure's one reader, ONE label, CONSTRAINT_COLORS / isCoincidentConstraint / `__dimEditHandler` removed (+542 / -519 with the guard, before the docs). LEFT for 2g: the status heuristic (13e: retire, or a dofRule facet), ONE coincidence-cluster reader (13d), after their rulings; the hold classes; the 2e owner rulings (12d); the glyph anchors (section 6). TASK 1071 (section 14): the status heuristic RETIRED (14b), `showDimInput` removed (14e); the coincidence readers NOT unified (14d: the add path stores a 3-joint request whole, the ruling's STOP) | ~+150 / -800 (retiring the heuristic) |

When 2a-2f are in, every per-type switch is gone and the keyed tables are pure projections of the registry; a new constraint type is one module
plus one index line.

## 5. Proof of no behaviour change (phase 1)

Every oracle run BEFORE the change (68a11ea3, the worktree untouched) and AFTER (the slice), outputs in `.evidence/1056/before/` and
`.evidence/1056/after/` (local). Run-to-run noise normalised first (`.evidence/1056/norm.sh`: the clock in generated ids `j12_1795915303266`,
`s1795915331920_3`, and elapsed times); two before-runs of each were identical after that.

| oracle | before | after |
| --- | --- | --- |
| coverage matrix summary + every cell (`node scripts/coverage-audit.cjs --cells`, 2259 lines) | `TOTAL 3744 cells: N/A=1516  NA-BUILD=163  NEW-10=2  NEW-12=1  NEW-6=1  PASS=2061` | the same line; the whole normalised output identical |
| tests/coverage-matrix.test.js | `matrix: 3744 cells in Ns: N/A=1516 NA-BUILD=163 NEW-10=2 NEW-12=1 NEW-6=1 PASS=2061` | the same line; the same 2159 lines, two of them in another place (see below) |
| coverage-properties tally (`node scripts/coverage-properties.cjs`) | `I2 Design panel DOF == finite-difference nullity  300/300` ... (all I1-I8) | the whole normalised output identical |
| tests/coverage-properties.test.js | `coverage-properties: passed in Ns, 1 KNOWN findings pinned` | identical |
| which-moves (tests/fusion-oracle.test.js) | `which-moves: 315 cells, 289 same as Fusion, 26 KNOWN differences` | identical |
| which-moves-graded | `which-moves-graded: 2438 cells, 2029 same as Fusion, 409 KNOWN differences in 131 classes, origin never moved` | identical |
| drawings | `drawings: 954 comparison rows, 818 same, 136 KNOWN differences` | identical |
| recipes (tests/recipes-1049-node.test.js; the 1037 recipe-parity probe is not on main) | `recipes-1049-node: all ok` (178 lines) | identical |

The one non-identical text: tests/coverage-matrix.test.js prints `ok    solver Definition 'parallel' is reached through a constraint type` and the
same for 'polygon' in another position, because it walks `Object.keys(Definitions)` and the declared rows are spread at the end of the table now.
The set of lines is identical (sorted diff empty); no check result changed.

The FACETS through the real app (`.evidence/1056/probe-1056.mjs`, node-app SketchStudio: a 6-gon drawn with the Polygon tool, dragged, a corner
filleted, the fillet arc deleted, reloaded; two lines drawn opposite ways + the Parallel tool (the anti-parallel turn-round), a perpendicular
refused on the pair, a duplicate parallel refused, a drag, an undo, a reload; a rectangle + a slot (their makers' parallels)): the saved documents,
the glyph markup, the Design panel rows, the names, geometry sets, residuals, solver rows (count, rank, values), transform rows, validate / same /
record. All 19 files md5-identical before / after (`.evidence/1056/probe-md5.txt`), among them:

| save | before md5 | after md5 |
| --- | --- | --- |
| polygon-save.json | a6c860f5dd40199198ae7606dbbd5c5e | a6c860f5dd40199198ae7606dbbd5c5e |
| parallel-save.json | 86974f76cd12645a30c5ffc939f3a100 | 86974f76cd12645a30c5ffc939f3a100 |
| rect-slot-save.json | 3043cc2854e2ea0a7b66aaac322d4a20 | 3043cc2854e2ea0a7b66aaac322d4a20 |

And the saves the OLD code wrote, loaded by the new code and saved again (`.evidence/1056/reload-before-saves.mjs`): byte-identical for
polygon-save, polygon-fillet-deleted, parallel-save, parallel-after-drag, rect-slot-save. polygon-fillet re-saves with its fillet RADIUS dimension's
fields in another order (`"isRadius": true,` | `"offset": 6,`): the old code does exactly the same (the same script in a `git archive 68a11ea3`
tree: `.evidence/1056/old-tree-reload-before-saves.txt`), a distance record (not migrated), not this change.

## 6. Found on the way, not fixed (reported)

- `constants.js CONSTRAINT_COLORS` is read by nothing (every row the same blue).
- `svg-renderer.js drawUnifiedGlyph(c, x, y, iconId, rotateDeg, opts)`: `iconId` and `rotateDeg` are never read (the icon is the sheet glyph of
  `c.type`); every caller still passes an `icon-*` id. Phase 1 dropped it only where parallel's glyph was drawn.
- Two label tables that disagree: `ConstraintManager._friendlyName` 'Point on Line' vs the Design panel's 'Point on line' (one label per type in
  phase 2 is a visible text change for one of them: the owner picks).
- `createConstraint` keeps a parallel's / perpendicular's `params.shapes` ARRAY (no copy), every other shape form copies it (`slice()`): a caller
  that edits its array afterwards edits the stored constraint. Kept as it was (pure refactor).
- A fillet's radius dimension is saved with its fields in the fillet's order and re-saved after a reload in createConstraint's order
  (`"isRadius": true` before `"offset"`), so save -> load -> save is not byte-stable for a filleted drawing (main does the same).
- In node-app the polygon-corner drag of the probe gave another result ONCE: the first run of the OLD code in a fresh `git archive` copy of the
  tree (`.evidence/1056/old-probe`); its second run, the new code's copy (first and second run) and every worktree run gave the recorded one. The
  same code and input moved the polygon differently on a cold start: the drag result depends on timing.

## 7. Phase 2, batches 2a + 2b (task 1059)

### 7a. What changed

- NEW type modules: `packages/core/perpendicular.js` PERPENDICULAR_TYPE, `packages/core/collinear.js` COLLINEAR_TYPE,
  `packages/core/horizontal-vertical.js` HORIZONTAL_TYPE + VERTICAL_TYPE (one family factory) and heldAxisOfPair, `packages/core/coincident.js`
  COINCIDENT_TYPE; `packages/core/solver/angle-row.js` (angleRow, angleGrad, rightAngleRow, moved verbatim from definitions.js); the forms
  `shapesTouching` and `holdsJoints` in constraint-forms.js; all five registered in constraint-registry.js, its header documents the extended
  entry (section 2d).
- REMOVED per-type code for the five types: definitions.js their five Definitions; engine.js the coincident and collinear row-count branches and
  'collinear' / 'perpendicular' in the line-pair operands branch; constraints.js their cases of getConstrainedGeometry, createConstraint,
  hasConstraint and the coincident expansion in addObjectWith; constraint-manager.js the five in STRUCTURAL_TYPES, validateParams,
  _friendlyName, the "find the one just added" branches, the collinear refusal and the perpendicular branch lock pre-steps,
  `_lineGeometricAxis`, `_lineAxis`, `lockPerpendicularBranch`; constraint-verifier.js their five residual cases (and its now unused imports
  projectPointOnLine, resolveJoints); transform.js their five TRANSFORM_EFFECT rows and the H <-> V swap; shared-point.js the H, V,
  perpendicular JOINT_PAIR_FORMS rows; delete-manager.js, break.js, inference-engine.js their H / V tests; fusion-glyphs.js their five
  CONSTRAINT_GLYPH ids; design-info-panel.js their five TYPE_META rows (the slots stay, declaredMeta); geometry-labels.js the coincident test;
  svg-renderer.js the coincident (SharedPointCoincident keeps its case: pointGlyphPos), H, V, perpendicular and collinear glyph cases, their
  glyph-loop branches, the coincident's bucket and show-on-select tests.
- Moved, not removed (callers whose last non-test caller went): `ConstraintManager._lineGeometricAxis` and `ConstraintManager._lineAxis` (their only
  caller was the collinear pre-step: now collinear.js's private lineGeometricAxis / lineAxis, the H / V signal through heldAxisOfPair);
  `ConstraintManager.lockPerpendicularBranch` (its only non-test caller was the pre-step: now perpendicular.js's exported lockPerpendicularBranch,
  the entry's prepare; packages/core/tests/solver-branch-lock.test.js imports it from there). No other function lost its last caller.
- Tests: tests/constraint-registry-1056.test.js covers the seven declared types (A the entries and the new facets, B the tables and the
  consumers that read the new facets, C the KEEP list per file and per type, the source scan now over every declared type).
- The guard's KEEP list (references to the type left in packages/ and apps/, the scan of test C): perpendicular 37 in 18 files -> 22 in 12;
  collinear 34 in 16 -> 18 in 10; horizontal 56 in 20 -> 38 in 12; vertical 50 in 19 -> 33 in 12; coincident 60 in 26 -> 44 in 22 (the "after"
  counts include each entry's own type and record, 2 or 3 per module). Every kept reference is a reason of 2c: the math pre-check, the status
  heuristic, the creation placement, the coincidence relation, makers, tools / inference, CONSTRAINT_COLORS, the panel's order slots.

### 7b. Proof of no behaviour change

Run BEFORE (82f30ee3, the worktree untouched; the probe also in a `git archive 82f30ee3` copy, `.evidence/1059/old-tree`) and AFTER, outputs in
`.evidence/1059/before/` and `.evidence/1059/after/` (local), normalised by `.evidence/1059/norm.sh` (1056's, plus the line tool's debug print of
the wall clock, `timeSinceLastCommit: 1795924768966`).

| oracle | before | after |
| --- | --- | --- |
| coverage matrix, every cell (`node scripts/coverage-audit.cjs --cells`, 2256 lines) | `TOTAL 3744 cells: N/A=1516  NA-BUILD=163  NEW-6=1  PASS=2064` | the same line; the whole normalised output identical |
| tests/coverage-matrix.test.js (2157 lines) | `matrix: 3744 cells in 10.6s: N/A=1516 NA-BUILD=163 NEW-6=1 PASS=2064` | `matrix: 3744 cells in 7.1s: N/A=1516 NA-BUILD=163 NEW-6=1 PASS=2064`; the same lines, five in another place (below) |
| coverage-properties tally (`node scripts/coverage-properties.cjs`) | `I2 Design panel DOF == finite-difference nullity  300/300 ...` (all I1-I8) | the whole normalised output identical |
| tests/coverage-properties.test.js | `coverage-properties: passed in 11.2s, 1 KNOWN findings pinned` | `coverage-properties: passed in 8.2s, 1 KNOWN findings pinned` (identical normalised) |
| which-moves (tests/fusion-oracle.test.js) | `which-moves: 315 cells, 289 same as Fusion, 26 KNOWN differences (Fusion 2706.1.17, recorded 2026-11-11)` | identical |
| which-moves-graded | `which-moves-graded: 2438 cells, 2029 same as Fusion, 409 KNOWN differences in 131 classes, origin never moved (...)` | identical |
| drawings | `drawings: 954 comparison rows, 818 same, 136 KNOWN differences` | identical |
| recipes (tests/recipes-1049-node.test.js), polygon (polygon-1050-node, polygon-tool) | `recipes-1049-node: all ok`, `polygon-1050-node: ok`, `polygon-tool: ok` | identical (whole normalised outputs) |

The one non-identical text, as in phase 1: tests/coverage-matrix.test.js prints `ok    solver Definition 'coincident' is reached through a constraint
type` (and 'horizontal', 'vertical', 'collinear', 'perpendicular') in another position, because it walks `Object.keys(Definitions)` and the
declared rows are spread at the end of the table. The sorted lines are identical; no check result changed.

The FACETS through the real app: `.evidence/1059/probe-1059.mjs` (node-app SketchStudio, a fixed clock so two runs of the same code draw the same:
the real clock gave two different 3-point rectangles). Rectangles (2-point, 3-point, centre: their makers' H / V / perpendicular / parallel),
dragged, a corner filleted, the fillet arc deleted, undone, reloaded; seven lines with H / V / perpendicular / collinear / coincident made with
the TOOLS; the refusals (a collinear of the H and the V line, a duplicate of each type, a perpendicular on the collinear pair, an H on the V
line); what ConstraintManager.createConstraint returns for each type (the "find the one just added" lookup); a coincident's glyph shown on
select; drags, undo; the legacy forms (a 3-joint coincident expanded, a joints-form collinear restored and added); reload; the quarter-turn
swap; a delete of each type and of the line an H is on; a break of an H line and of a V line, undone. Per step: the saved document, the
glyph markup, the Design panel rows, and per constraint the name, glyph id, geometry, residual, the rows the solver assembles for it, the
transform row, validate, same, record. With the 1056 probe (parallel, polygon, the same fixed clock): 79 files, all md5-identical before / after
(`.evidence/1059/md5-before.txt` = `md5-after.txt`), among them:

| save | before md5 | after md5 |
| --- | --- | --- |
| rects-save.json | b9957bc05e2364d0553fceec610a1a0c | b9957bc05e2364d0553fceec610a1a0c |
| rects-fillet-save.json | b52a51a54916ef445146ba8088da64ad | b52a51a54916ef445146ba8088da64ad |
| lines-save.json | 4274925b8bb14b26d86da40e7bc82c05 | 4274925b8bb14b26d86da40e7bc82c05 |
| lines-legacy-save.json | b555365ad9201c321486ec3bd2ee396c | b555365ad9201c321486ec3bd2ee396c |
| lines-deleted-save.json | b72fbb81eac6dbed588a12a269ce9432 | b72fbb81eac6dbed588a12a269ce9432 |
| break-save.json | 844c6d29df7ae5067acb8d34209cb56d | 844c6d29df7ae5067acb8d34209cb56d |
| polygon-save.json (1056 probe) | a6c860f5dd40199198ae7606dbbd5c5e | a6c860f5dd40199198ae7606dbbd5c5e |
| parallel-save.json (1056 probe) | 86974f76cd12645a30c5ffc939f3a100 | 86974f76cd12645a30c5ffc939f3a100 |

The saves the OLD code wrote, loaded by the new code and saved again (`.evidence/1059/reload-before-saves.mjs`, all 30 saved documents of both
probes): `25/30 re-saved byte-identical`, and the old code (the same script in the `git archive 82f30ee3` copy) gives exactly the same 30 lines
(the two logs are identical): the 5 that re-save differently do so in the old code too: rects-fillet-save and polygon-fillet (the fillet radius
dimension's field order, phase 1's finding) and lines-save / lines-made-save / lines-after-drag-save (below, 7c).

### 7c. Found on the way, not fixed (reported)

- A HIDDEN coincident glyph keeps a stale `glyphPos` in the save: the coincident was drawn once (its glyphPos written), then hidden by the
  show-on-select rule (`__visible: false`); its save carries both. Loaded and saved again, the glyph is never drawn, so no glyphPos: save -> load
  -> save is not byte-stable for a drawing with a hidden coincident (`"__visible": false,` then `"glyphPos"` | `"__visible": false` last). The old
  code does the same (main): a render cache in the document, not this change.
- The renderer anchors that moved verbatim give the same spot in every drawing the probes and oracles make, and differ only in edge cases: the
  'point' (coincident) and 'joint' (polygon) spots read `joints` / `opJoints` (an axis end) and the coincident falls back to its second joint;
  'eachLine' (perpendicular) and 'eachShape' give the same spots for two LINES and differ for a non-line operand (no maker makes one);
  'eachShapeOrMiddle' (collinear) draws a copy at its own spot where 'eachShape' (parallel) needs the first real line's ends. Merging them is a
  behaviour decision (2f).
- The coincidence relation is read in about twelve places in two ways: loop-finder, the renderer's closed-shape clusters, the fillet's corner
  cluster, close-path, creation-placement and the status heuristic read EVERY joint of a coincident; engine.js _pack, joints.js getCoincidentJoints,
  snap-detection and the origin overlay read the first PAIR only. A coincident of 3+ joints is expanded pairwise when it is added (expand), so
  the stored ones are pairs, unless code pushes one into state.constraints directly.
- `#core/geometry.js isCoincidentConstraint` is imported by svg-renderer.js and called by nothing.
- The debug overlay's freedom direction (svg-renderer.js, SHOW_DEBUG_OVERLAY + SHOW_FREEDOM) reads `c.opShapes.find(...)` for a collinear with
  shapes and no `line`: `opShapes` is not a field of a constraint, so that expression would throw if reached; a node-app render with both settings on
  and a collinear of two lines did not throw (`.evidence/1059/debug-overlay-bug.mjs`: `render with the debug overlay + freedom: no error`): not
  shown to be reachable, so not filed as a bug.
- The collinear's row count (sum of its lines' joints - 2) and its rows (its lines' UNIQUE joints - 2) differ when the two lines share an end (2
  counted, 1 emitted): kept exactly (pure refactor).

## 8. Phase 2, batch 2c (task 1060)

### 8a. What changed

- NEW type modules: `packages/core/equal.js` EQUAL_TYPE, `packages/core/midpoint.js` MIDPOINT_TYPE (the arc form's Jacobian `arcMidpointGrad` moved in
  from definitions.js), `packages/core/point-on-line.js` POINT_ON_LINE_TYPE, `packages/core/tangent.js` TANGENT_TYPE (the shared-end row
  `sharedEndTangent` from definitions.js, its operand from engine.js `_sharedEndTangent`, `lockTangentBranch` from the ConstraintManager, all moved
  verbatim); `packages/core/solver/radius-operand.js` (radiusValue, addRadiusDerivative, sizeValue, addSizeGrad, moved verbatim from definitions.js);
  the form `jointOnShape` in constraint-forms.js; all four registered in constraint-registry.js, its header documents the extended entry (2d, task 1060).
- REMOVED per-type code for the four types: definitions.js their four Definitions (`Definitions.point_on_line` is now the alias of the declared
  `pointOnLine`); engine.js the pointOnLine, midpoint (arc form), tangent and equal operand branches (one `operandParams` branch reads the entry);
  constraints.js their cases of getConstrainedGeometry, createConstraint, hasConstraint; constraint-manager.js the four in STRUCTURAL_TYPES,
  validateParams and _friendlyName, the tangent branch-lock pre-step and `lockTangentBranch`, the point-on-line test of pointOnCurveRefusal;
  constraint-verifier.js their four residual cases (and its now unused import arcSweepMidpoint); transform.js their four TRANSFORM_EFFECT rows;
  shared-point.js their three JOINT_PAIR_FORMS rows; fusion-glyphs.js their four CONSTRAINT_GLYPH ids; design-info-panel.js their four TYPE_META rows
  (the slots stay, declaredMeta, the panel's own wording panelLabel); geometry-labels.js the equal separator, the point-on-curve text, the midpoint
  line binding and text; delete-manager.js the joint-form equal measure and the midpoint's line; fillet.js the point-on-line at the corner, the arc
  leg's own equal and the joint-form equal measure; break.js the arc-own equal, the arc split's midpoint / point-on-line / tangent rules, the held
  points of heldBy and the broken line's point-on-line; trim.js the line's point-on-line and the arc's midpoint; curve-cuts.js the held points;
  svg-renderer.js the four glyph cases, their glyph-loop branches, the point-on-line's bucket and show-on-select tests, the open-end rule's tests.
- Moved, not removed (callers whose last non-test caller went): `ConstraintManager.lockTangentBranch` (its only non-test caller was the pre-step: now
  #core/tangent.js's exported lockTangentBranch, the entry's prepare; packages/core/tests/solver-branch-lock.test.js imports it there, and no longer
  imports the ConstraintManager); `NewtonSolver._sharedEndTangent` (its only caller was the tangent operand branch: now tangent.js's private
  sharedEndOperand); definitions.js `sharedEndTangent` and `arcMidpointGrad` (now tangent.js / midpoint.js private). No other function lost its last
  caller.
- ONE code path dropped, not moved: the renderer's open-end rule also read a point-on-line stored as `{ joints: [p, a, b] }` with no `shape`. No
  record of that form exists: createConstraint returns null for a point-on-line without `joint` and `shape` (the probe's `pol-refusals.json`:
  `"bad": false`), and every stored constraint (new, load, undo, paste) is made by it; the rule now reads the declared forms (onCurve,
  pointOnPair), whose midpoint test is createConstraint's `joints.length === 3` (the rule read `>= 3`: createConstraint makes 3 only).
- Tests: tests/constraint-registry-1056.test.js covers the eleven declared types (A the entries and the new facets, B the consumers that read them:
  the tangent prepare, curveRefusal, operandParams through the engine, onCurve / pointOnPair through Break's held points, the panel row and the
  delete, followSplit and halvesSweep through a line break and an arc break, ownArcOf through arcOwnEquals, measuresJoints, filletLegHold, rowJoin,
  panelLabel; C the KEEP list per file and per type, the source scan over every declared type); tests/harness/coverage/inventory.js finds a key
  whose Definition IS a declared entry's solver in that entry and folds `pointOnLine` / `point_on_line` into the snake_case key (its documented
  rule; the declared key is now spread first).
- The guard's KEEP list (the scan of test C, references left in packages/ and apps/, each entry's own type + record included): equal 33 in 19 files
  -> 15 in 11; midpoint 67 in 27 -> 45 in 17; pointOnLine 56 in 25 -> 33 in 16; tangent 46 in 18 -> 32 in 13. Every kept reference is a reason of
  2c: the math pre-check, the status heuristic, the creation placement, the FILLET structure (new, 2c), the snap kind 'midpoint' and the drag
  helpers (new, 2c), makers, tools / inference / previews, the debug overlay, CONSTRAINT_COLORS, the panel's order slots.

### 8b. Proof of no behaviour change

Run BEFORE (21554486, the worktree untouched; the old code also in a `git archive 21554486` copy, `.evidence/1060/old-tree`) and AFTER, outputs in
`.evidence/1060/before/` and `.evidence/1060/after/` (local), normalised by `.evidence/1060/norm.sh` (1059's, plus the probes' output path); two
before-runs compared first: `compared 268 files, 0 differ`. The whole set after: `compared 268 files, 1 differ` (`.evidence/1060/cmp.sh`), the one
below.

| oracle | before | after |
| --- | --- | --- |
| coverage matrix, every cell (`node scripts/coverage-audit.cjs --cells`) | `TOTAL 3744 cells: N/A=1516  NA-BUILD=163  NEW-6=1  PASS=2064` | the same line; the whole normalised output identical |
| tests/coverage-matrix.test.js (2157 lines) | `matrix: 3744 cells in 6.8s: N/A=1516 NA-BUILD=163 NEW-6=1 PASS=2064` | `matrix: 3744 cells in 5.1s: N/A=1516 NA-BUILD=163 NEW-6=1 PASS=2064`; the same lines, four in another place (below) |
| coverage-properties tally, its test | `I2 Design panel DOF == finite-difference nullity  300/300 ...`; `coverage-properties: passed in 8.7s, 1 KNOWN findings pinned` | identical (normalised) |
| which-moves / graded / drawings (tests/fusion-oracle.test.js) | `which-moves: 315 cells, 289 same as Fusion, 26 KNOWN differences`, `which-moves-graded: 2438 cells, 2029 same as Fusion, 409 KNOWN differences in 131 classes`, `drawings: 954 comparison rows, 818 same, 136 KNOWN differences` | identical |
| recipes (recipes-1049-node), polygon (polygon-1050-node, polygon-tool) | `recipes-1049-node: all ok`, `polygon-1050-node: ok`, `polygon-tool: ok` | identical (whole outputs) |
| the batch's node tests: tangent-branch-789-node, midpoint-arc-875-node, slot-tool-node, equal-shared-joint, verifier-equal-joint-form, tangent-glyph-position, line-tangent, fillet-virtual-sharp, equal-midpoint-crush, import-arc-equal-789-node | e.g. `PASS tangent-branch-789: 20 checks`, `midpoint-arc-875-node: 81 checks passed` | identical (whole outputs) |

The one non-identical text, as in phases 1 and 2a/2b: tests/coverage-matrix.test.js prints `ok    solver Definition 'point_on_line' is reached
through a constraint type` (and 'midpoint', 'tangent', 'equal') in another position (the declared rows are spread at the end of the table). The
sorted lines are identical; no check result changed.

The FACETS through the real app: `.evidence/1060/probe-1060.mjs` (node-app SketchStudio, the 1059 fixed clock): equal lines (the Equal TOOL),
circles, circle-arc, arc-arc, their refusals (the duplicates in either order, the joints form in either pair order), drags, undo / redo, reload, a
break and a trim of an equal line, a delete of each equal and of an arc; the midpoint of a line (the Midpoint TOOL: point + line), of an arc (point +
arc) and of three points, the refusals, Break's held points, drags, undo / redo, reload, a break of the arc (its midpoint goes), a break of the line
AT its midpoint point, a trim of the arc, a delete of each and of the line; a point on a line (the Coincident TOOL), a circle and an arc, the
refusals (a duplicate, a Bezier), the show-on-select glyph, drags, undo / redo, reload, a break of the line and of the arc (the points follow their
pieces), a trim, a delete of each; tangent line-circle (the Tangent TOOL), line-arc, arc-arc, circle-circle internal and external (the branch lock),
the refusals, drags, undo / redo, reload, a break of the tangent arcs, a trim, a delete of each; shared-end tangents (a line and an arc ending ON an
arc's rim joint); fillets of two line corners (the second `equalTo` the first: the equal between fillet arcs) and of a line-arc corner (their
tangents, V on the legs, filletLines, equalFilletArcs, the lock joints, "already filleted"), a drag, a break of a fillet arc, a delete of one; the
five slot recipes, a drag, a delete of a slot arc, undo / redo, reload. Per step: the saved document, the glyph markup, the Design panel rows, and per
constraint the name, glyph id, geometry, residual, the rows the solver assembles for it (count, residuals, Jacobian values), the transform row,
validate, same, record; and per drawing the whole assembly (unknowns, rows, nullity, residuals, the sparse Jacobian). With the 1056 and 1059 probes:
246 files, all md5-identical before / after (`.evidence/1060/md5-before.txt` = `md5-after.txt`), among them:

| save | before md5 | after md5 |
| --- | --- | --- |
| equal-save.json | 02784b68692189c9e3561ef93b212bfb | 02784b68692189c9e3561ef93b212bfb |
| equal-break-save.json | 5ddb2d2c8bb91aa05397eea02a0e728a | 5ddb2d2c8bb91aa05397eea02a0e728a |
| midpoint-save.json | fbaa65c66cbbeb485ee4192bf46c1620 | fbaa65c66cbbeb485ee4192bf46c1620 |
| midpoint-break-arc-save.json | bbc3bbf59a6e118b1214539f21694db4 | bbc3bbf59a6e118b1214539f21694db4 |
| pol-save.json | 836f42d2d97370cde4c92b612203886e | 836f42d2d97370cde4c92b612203886e |
| pol-trim-save.json | dbe9dfa2a0e57e8ca8eb0b69d2a7c93b | dbe9dfa2a0e57e8ca8eb0b69d2a7c93b |
| tangent-save.json | f9866a32db7a2ddd75ae6d13cf8f8d24 | f9866a32db7a2ddd75ae6d13cf8f8d24 |
| tangent-break-save.json | a38ba6f1ce7343fa78fda9cc1c390c70 | a38ba6f1ce7343fa78fda9cc1c390c70 |
| tangent-deleted-save.json | 21f1ffbc06040aabf0510b724d36b2d6 | 21f1ffbc06040aabf0510b724d36b2d6 |
| shared-save.json | 4ceb257add83082f8a6f4ef3854e66c3 | 4ceb257add83082f8a6f4ef3854e66c3 |
| fillet-save.json | 14cde37b45f9b0e4489306df62d8e513 | 14cde37b45f9b0e4489306df62d8e513 |
| slots-save.json | 65dc3b3b463ff238760b683451e74831 | 65dc3b3b463ff238760b683451e74831 |
| rects-fillet-save.json (1059 probe) | b52a51a54916ef445146ba8088da64ad | b52a51a54916ef445146ba8088da64ad |

The saves the OLD code wrote, loaded by the new code and saved again (`.evidence/1060/reload-before-saves.mjs`, the 83 saved documents of the
three probes): `74/83 re-saved byte-identical`, and the old code (the same script in the `git archive 21554486` copy) gives exactly the same 83 lines
(the two logs are identical, `.evidence/1060/r-old.txt` = `r-new.txt`): the 9 that re-save differently do so in the old code too (the fillet radius
dimension's field order, phase 1's finding: fillet-save, fillet-after-drag, fillet-break-arc, rects-fillet, polygon-fillet; a hidden point glyph's
stale glyphPos, 7c: pol-after-drag, lines-save, lines-made-save, lines-after-drag-save).

### 8c. Found on the way, not fixed (reported)

- By reading: the fillet structure's readers read different tangent forms. fillet.js diagnoseNoFillet's "This corner is already filleted" and
  engine.js _keepsFillets (the drag guard of a fillet's tangent ends) read only the `{ line, circle }` form, while a fillet arc's tangent to an ARC
  leg is stored in the shapes form (fillet.js applyFillet); filletLines reads both. So a fillet between two arcs is not found by those two (its
  "already filleted" check, its drag guard). Kept exactly (pure refactor); ONE fillet-structure reader would change that: a behaviour decision (2f).
- The renderer's open-end rule read a point-on-line form no record can have (8a, the one path dropped).
- The midpoint glyph's spot reads the state's `joints` (glyph.at(c, joints)) where every other anchor reads the scene's `opJoints` (an axis end has
  no state joint): moved verbatim.
- `ConstraintManager._friendlyName` 'Point on Line' and the panel's 'Point on line' are now both on the entry (label, panelLabel): ONE label is the
  owner's ruling (2f), unchanged here.

## 9. Phase 2, batch 2d (task 1062)

### 9a. What changed

- The four types already had one module each; their entries moved in: `packages/core/symmetric.js` SYMMETRIC_TYPE (the mirror rows mirrorPair* /
  reflectAcross / mirrorOnLine* moved verbatim from definitions.js; transferMirrorPairs moved verbatim from trim.js), `packages/core/pattern.js`
  CIRCULAR_PATTERN_TYPE + RECTANGULAR_PATTERN_TYPE (one family factory, patternType; patternError / patternJacobian moved verbatim from
  definitions.js), `packages/core/offset.js` OFFSET_TYPE (the offset Definition moved verbatim from definitions.js). Their operands (the three
  branches of engine.js _assemble) moved verbatim into each entry's `solver.ownOperands`. NEW `packages/core/dimension-state.js`: withDimensionState
  moved verbatim from constraints.js (a leaf, shared by constraints.js and the offset record: offset.js cannot import constraints.js). All four
  registered in constraint-registry.js (index order: symmetric, circularPattern, rectangularPattern, offset); its header documents the extended entry
  (2d, task 1062).
- REMOVED per-type code for the four types: definitions.js their four Definitions and helpers (and the imports of the three modules); engine.js the
  symmetric / offset / pattern operand branches (one `ownOperands` line reads the entry) and the symmetric filter of _mirrorLineDragHolds (reads
  `dragHolds`), its three imports; constraints.js their cases of getConstrainedGeometry, createConstraint, hasConstraint (and the imports of
  offsetConstraintRecord, patternConstraintRecord, patternRefs); constraint-manager.js SYMMETRIC in STRUCTURAL_TYPES (the set is now only
  `registryTypesWith('structural')`), validateParams, _friendlyName, the pre-check's case, the pick-refusal and rank-refusal tests (and the import of
  symmetricImpossible / SYMMETRIC_FIXED_REASON); constraint-verifier.js the four residual cases and their imports; transform.js the four
  TRANSFORM_EFFECT rows; fusion-glyphs.js the symmetric row; design-info-panel.js the symmetric row (its slot stays: declaredMeta); geometry-labels.js
  the symmetric test (aboutLine); trim.js transferMirrorPairs (trimEnds) and its now unused CONSTRAINT_TYPES import; shared-point.js the offset /
  pattern dissolve (dissolvesOnDetach) and its pattern import; delete-manager.js the offset skip, the two named rules (afterDelete), the label's
  undimension (deleteInPlace) and the imports of patternsAfterDelete, offsetsAfterDelete, undimensionOffset; creation-placement.js the pattern and
  symmetric branches of constraintOperands (reads) and its pattern import; svg-renderer.js the symmetric case of drawConstraintGlyph, its glyph-loop
  branch (the 'eachEntity' anchor) and its symmetric import.
- Moved, not removed (callers whose last non-test caller went OUTSIDE the type's own module; each is still called by its entry): symmetric.js
  symmetricImpossible, SYMMETRIC_FIXED_REASON, symmetricResidual, symmetricRowCount (+ tests/harness/audit/lib.js); offset.js offsetConstraintRecord,
  offsetOperands, offsetRowCount, offsetRowValues, offsetResidual, offsetsAfterDelete, undimensionOffset (+ tests); pattern.js
  patternConstraintRecord (+ remapPattern, a test), patternOperands, patternRowCount, patternRowValues, patternResidual, patternCopyOperands,
  patternsAfterDelete (+ tests). trim.js transferMirrorPairs is now symmetric.js's private function (the entry's trimEnds). No function lost its last
  caller.
- Tests: tests/constraint-registry-1056.test.js covers the fifteen declared types (A the entries and the new facets, the optional glyph and icon; B
  the tables (Definitions, TRANSFORM_EFFECT, CONSTRAINT_GLYPH, the names, STRUCTURAL) and the consumers that read the new facets: impossible +
  pickRefusal (the notice text), refuseRedundant (a real engine), ownOperands through the engine (2, 3 and 0 rows), dragHolds, reads through
  constraintOperands, aboutLine, the 'eachEntity' entities, trimEnds, afterDelete (its order), deleteInPlace through deleteConstraints,
  dissolvesOnDetach through detachFromSharedPoint; C the KEEP list per file and per type, the scan over every declared type). The scan's regex for
  the batch-2d types counts a keyed row only when its value is a table or a string (`offset:` / `symmetric:` are also FIELDS of a dimension and of a
  pattern record) and a string compare on either side (`ops.kind === 'circularPattern'`); the older types keep theirs (their counts unchanged).
- The guard's KEEP list (the scan of test C, references left in packages/ and apps/, each entry's own type + record included; counted before with the
  same regex on e893e548, `.evidence/1062/guard-scan-before.txt` / `-after.txt`): symmetric 34 in 18 files -> 16 in 9; offset 28 in 16 -> 21 in 9;
  circularPattern 41 in 12 -> 37 in 8; rectangularPattern 18 in 10 -> 14 in 6. Every kept reference is a reason of 2c: the entries' own modules
  (offset.js 8, pattern.js 20 + 4, symmetric.js 6), the dimension family and the pattern's values (2e: dim-label, dimension-seams, parameters,
  pattern-values, parameter-table, the renderer's offset dimension and pattern labels, the offset's edit giver), the creation placement (2f),
  CONSTRAINT_COLORS, makers (mirror, templates), the TOOLS (constraint-tools, pattern-tool, design-hints), and one string that is not the type
  (shaper cut-plan's hold error kind 'offset').

### 9b. Proof of no behaviour change

Run BEFORE (e893e548, the worktree untouched; twice: `compared 450 files, 0 differ`) and AFTER, outputs in `.evidence/1062/before/` and
`.evidence/1062/after/` (local), normalised by `.evidence/1062/norm.sh` (1060's): `compared 450 files, 1 differ` (`.evidence/1062/cmp.sh`), the one below.

| oracle | before | after |
| --- | --- | --- |
| coverage matrix, every cell (`node scripts/coverage-audit.cjs --cells`) | `TOTAL 3744 cells: N/A=1516  NA-BUILD=163  NEW-6=1  PASS=2064` | the same line; the whole normalised output identical |
| tests/coverage-matrix.test.js (2157 lines) | `matrix: 3744 cells in 5.2s: N/A=1516 NA-BUILD=163 NEW-6=1 PASS=2064` | `matrix: 3744 cells in 5.1s: N/A=1516 NA-BUILD=163 NEW-6=1 PASS=2064`; the same lines, four in another place (below) |
| coverage-properties tally, its test | `I2 Design panel DOF == finite-difference nullity  300/300 ...`; `coverage-properties: passed in 7.7s, 1 KNOWN findings pinned` | identical (normalised) |
| which-moves / graded / drawings (tests/fusion-oracle.test.js) | `which-moves: 315 cells, 289 same as Fusion, 26 KNOWN differences`, `which-moves-graded: 2438 cells, 2029 same as Fusion, 409 KNOWN differences in 131 classes`, `drawings: 954 comparison rows, 818 same, 136 KNOWN differences` | identical |
| recipes (recipes-1049-node), polygon (polygon-1050-node, polygon-tool) | `recipes-1049-node: all ok`, `polygon-1050-node: ok`, `polygon-tool: ok` | identical (whole outputs) |
| the batch's node tests: symmetric, symmetric-node, symmetric-glyph, mirror, mirror-fusion-node, mirror-hosts-node, mirror-sketchstudio-node, trim-mirror-r203-1018-node, drag-mirror-line-stay-ux10-1011-node, offset-650, offset-781-node, offset-arrow-652, offset-fusion-match-667, offset-line-reverse-656, offset-negative-690, offset-negative-radius-654, offset-tool-650-node, polygon-offset, pattern-658, pattern-arcs-846-node, pattern-neg-angle-691-node, pattern-params-694(-node), pattern-tool-658-node, solver-pattern-order, copy-delete-1046-node, transform-753-node | e.g. `symmetric.test.js: 164 checks passed`, `offset-650: 188 checks passed`, `pattern-658: 248 checks passed`, `transform-753-node: 115 checks passed`, `copy-delete-1046-node: ok` | identical (whole outputs) |

The one non-identical text, as in every batch: tests/coverage-matrix.test.js prints `ok    solver Definition 'symmetric' is reached through a constraint
type` (and 'offset', 'circularPattern', 'rectangularPattern') in another position (the declared rows are spread at the end of the table). The sorted
lines are identical; no check result changed.

The FACETS through the real app: `.evidence/1062/probe-1062.mjs` (node-app SketchStudio, the 1059 fixed clock; two runs of the old code identical):
symmetric points / lines / circles / arcs about a sketch line and points / lines about the X / Y axes, the refusals (duplicates in either order, the same
point twice, the line as an entity, a line with a circle, a rank-redundant one, fixed points not mirrored, bad params, a task-563 lines record), drags
(an entity point, a circle, the mirror line's end), undo / redo, reload, a group rotate 90 / scale / rotate 30, a delete of the points' symmetric and of
the mirror line; a Mirror of a constrained rectangle + circle + line (its symmetric pairs), a drag, undo / redo, reload, a Trim of the mirrored line and
of its copy past a cutter (the pairs become the line form, then a drag); an offset of a rectangle with the Offset TOOL and of an open line-arc-line
polyline, a distance edit (the dimension seam), a drag, undo / redo, reload, a group transform, the 1046 deletes (a copy curve, then undone; a source
curve; the label (free distance) then the relation glyph), a split of a copy's shared corner (dissolved); a circular pattern (line + circle about the
origin) and a rectangular one (a rectangle along a direction line), quantity / angle / symmetric / distance-type edits, drags of a source and of the
direction line, undo / redo, reload, group transforms (the rectangular refused), the 1046 deletes (a circular copy curve, then a quantity edit and two
undos; the source; the record), a split of a source corner (dissolved) and of a copy corner (kept). Per step: the saved document, the glyph and label
markup, the Design panel rows, the notices, and per constraint the name, glyph id, geometry, residual, the rows the solver assembles for it (count,
residuals, Jacobian values), the counted rows, the scalar unknown, the transform row, what constraintOperands reads, placementKey, validate, same,
record; per drawing the whole assembly (unknowns, rows, nullity, residuals, the sparse Jacobian), the status DOF and the offset relations. With the
1056, 1059 and 1060 probes: 410 files, all md5-identical before / after (`.evidence/1062/md5-before.txt` = `md5-after.txt`), among them:

| save | before md5 | after md5 |
| --- | --- | --- |
| sym-save.json | e019bfbc8f5718a3e1d9a04571715a21 | e019bfbc8f5718a3e1d9a04571715a21 |
| sym-after-drag-save.json | fe27a4dabaa63c38ae849c1b4cd71643 | fe27a4dabaa63c38ae849c1b4cd71643 |
| sym-reload.json | 9ee4f57700379707a73e838e869d4de8 | 9ee4f57700379707a73e838e869d4de8 |
| sym-transformed-save.json | 6b832402678f82cca71bfce8235080ae | 6b832402678f82cca71bfce8235080ae |
| mirror-save.json | 373d8aa7b917185833e71d8aa3d054aa | 373d8aa7b917185833e71d8aa3d054aa |
| mirror-trim-save.json | a1024f2b5c24d7dbfd313906fd87ab30 | a1024f2b5c24d7dbfd313906fd87ab30 |
| offset-save.json | 57d781e154322a6505bdd7d03be53b9e | 57d781e154322a6505bdd7d03be53b9e |
| offset-del-copy-save.json | c18d45f39cfacf8398cbfa120df4ea75 | c18d45f39cfacf8398cbfa120df4ea75 |
| offset-del-label-save.json | 383f72e77f89c1da805d11a0d883c231 | 383f72e77f89c1da805d11a0d883c231 |
| offset-del-relation-save.json | 8f82a5b034ad5e8440d24e97e6c60a23 | 8f82a5b034ad5e8440d24e97e6c60a23 |
| offset-detached-save.json | 219839c2f04f730c38fcdb4463834978 | 219839c2f04f730c38fcdb4463834978 |
| pattern-save.json | 33147c75f383596819df695ea5de1329 | 33147c75f383596819df695ea5de1329 |
| pattern-circ-q6-save.json | 7bbc35d8508b540821720e2ec6f603c0 | 7bbc35d8508b540821720e2ec6f603c0 |
| pattern-rect-edit-save.json | 6a08a9e363673a1e4346bf295a80a5d0 | 6a08a9e363673a1e4346bf295a80a5d0 |
| pattern-del-copy-save.json | 72ca235dfe106f0104fff51d3ea2149f | 72ca235dfe106f0104fff51d3ea2149f |
| pattern-detach-source-save.json | 54e2c49997b95aedb82eb9a73597bbc9 | 54e2c49997b95aedb82eb9a73597bbc9 |
| pattern-rect-transformed-save.json | bdb8ddeb5793ca620f8c906408ea2dba | bdb8ddeb5793ca620f8c906408ea2dba |

The saves the OLD code wrote, loaded by the new code and saved again (`.evidence/1062/reload-before-saves.mjs`, the 131 saved documents of the four
probes, each in its probe's view): `112/131 re-saved byte-identical`, and the old code (the same script in a `git archive e893e548` copy,
`.evidence/1062/old-tree`) gives exactly the same 131 lines (the two logs are identical: md5 db4e5ea02e5fb67298a0653eb98d1ee8 both). The 19 that
re-save differently do so in the old code too: the fillet radius dimension's field order (phase 1's finding), a hidden point glyph's stale glyphPos
(7c), and, new here (9c), a drawn dimension's glyphPos (the offset's, the mirror sketch's distance) re-saved before its name, and stale `__visible` caches of hidden point glyphs in the mirror and pattern
drawings (7c's kind).

### 9c. Found on the way, not fixed (reported)

- READ-ONLY CHECK (task 1060 8c): `.evidence/1062/fillet-arc-arc-probe.mjs` fillets the same corner three ways (line-line, line-arc, arc-arc, R 8)
  and asks the Fillet tool's "why not" text at each fillet rim: line-line and line-arc give `"This corner is already filleted"`, arc-arc gives
  `"These curves already run tangent to each other: nothing to fillet"` (its two tangents are both `{ shapes }`); the drag guard keeps 1 fillet for
  line-line and line-arc, 0 for arc-arc (it guards a fillet's LINE legs only: an arc-arc fillet has none). REPRODUCES: filed as BUG-560 (open), not
  fixed here.
- A drawn DIMENSION's glyphPos (a render cache: the offset's dimension, the mirror sketch's distance) is saved after its `name`, and a reload rebuilds
  the record through withDimensionState, which writes glyphPos before name: save -> load -> save is not byte-stable for a drawing with a drawn
  dimension (`"name": "d1",` | `"glyphPos": {`). The old code does the same (main): a render cache in the document, like 7c's.
- The midpoint's fixed-points check is still a case of ConstraintManager._mathPreCheck while the symmetric's moved to its `impossible` facet: the
  midpoint's can move the same way (2f), unchanged here (pure refactor).
- `isPatternConstraint` (the pattern family's predicate) is read by six consumers about the pattern's value LABEL and its paste: they belong to the
  2e facet group with the pattern's values.

## 10. Phase 2, batch 2e part 1 (task 1063)

The batch grew past ~1000 changed lines (the task's stop rule) with the entries and the core readers of the dimension facet group in: it stops here
as **2e part 1**, every oracle and save identical (10b). The remainder is listed in 10d (2e part 2).

### 10a. What changed

- NEW `packages/core/distance.js` DISTANCE_TYPE and `packages/core/angle.js` ANGLE_TYPE, registered in constraint-registry.js (index order: ... offset,
  distance, angle: every CONSTRAINT_TYPES value is declared now). Moved VERBATIM into them: constraints.js their record (createConstraint), duplicate
  test (hasConstraint) and geometry (getConstrainedGeometry); constraint-manager.js their params test (validateParams), names (_friendlyName),
  `_edgeHasDrivingDistance` (distance.js edgeHasDrivingDistance, the facet `dimension.heldBy`) and `orderAnglePairCCW` (angle.js, its `prepare`);
  solver/definitions.js their two Definitions (and COLLAPSED_DIRECTION); solver/engine.js the distance operand branches (the H / V side lock, the
  point-to-line row, the radius operand, the line-line [P, A, B]: distance's `solver.ownOperands`; the angle's two-line joints: `solver.operands =
  shapeEndJoints`, as parallel's) and the explicit zero row of a radius with nothing to measure (`solver.zeroRow`); constraint-verifier.js
  `distanceNow`, the two residual cases and `measureAngleDimension` (angle.js); transform.js the angle / distance / distanceHV rows and effectKey's
  type test (`transformRows`, `transformKey`), the H / V dimension's quarter turn (`quarterTurn` as a function) and the H / V dimension made a
  reference by a non-quarter turn (`dimension.driven`); shared-point.js their JOINT_PAIR_FORMS rows; design-info-panel.js their TYPE_META rows
  (declaredMeta) and rowLabel's angle test (TYPE_META gives 'Angle'); parameters.js `SIZE_REFUSAL` / `sizeRefusal` (distance.js, re-exported by
  parameters.js for its readers).
- The DIMENSION facet group (`dimension: { kind, when?, valueRefusal, driven?, heldBy?, measured? }`, documented at the registry) and its readers:
  parameters.js `isDimension` (`when`: an offset whose distance is free is none), `dimensionKind` (now exported: the ONE kind reader), `dimensionUnit`,
  `dimensionValueRefusal` (the angle's range moved into angle.js, the offset's zero rule into offset.js OFFSET_TYPE.dimension, the distance's length
  rule is sizeRefusal); dimension-seams.js `isDimensionDetermined` (`driven`) and `toggleDriving` (`measured`: an angle takes its value AND sector);
  constraint-verifier.js `measureDimension` (`measured`, none for parallel lines); constraint-manager.js the one driving distance per edge
  (`heldBy`), the rank-test reference and the over-constraining add kept as a reference (`driven`); transform.js (`driven`); the UI's value kind
  (numeric-input-manager isAngleDim, live-dimension-input's parse and prefill, parameter-table isAngle, svg-renderer constraintValueText) reads
  `dimensionKind`.
- Facets added to the entry shape (2d, task 1063 below): `same` may return null (no stored one is: the search stops), `solver.zeroRow`,
  `transformRows` + `transformKey`, `quarterTurn` as a function, the `dimension` group.
- Moved, not removed (callers whose last non-test caller went OUTSIDE the type's own module; each is still called by its entry):
  `ConstraintManager._edgeHasDrivingDistance` (now distance.js edgeHasDrivingDistance = `dimension.heldBy`; tests/harness/audit/findings.js names it in
  a finding's text only), `ConstraintManager.orderAnglePairCCW` (angle.js private, its `prepare`), constraint-verifier.js `distanceNow` (distance.js
  private) and `measureAngleDimension` (angle.js, exported; its one non-test caller, toggleDriving, reads it as ANGLE_TYPE.dimension.measured; the
  verifier no longer exports it). No function lost its last caller. Imports dropped with them: constraints.js SolverConfig / angleSectorOf /
  withDimensionState, constraint-manager.js isPointLineDistance, constraint-verifier.js perpendicularDistance / isPointLineDistance /
  getLineIntersection / the angle-sector helpers, definitions.js angleGrad, engine.js isPointLineDistance / shapeEndJoints, transform.js
  CONSTRAINT_TYPES, parameters.js CONSTRAINT_TYPES, numeric-input-manager.js CONSTRAINT_TYPES, dimension-seams.js measureDimension /
  measureAngleDimension.
- Tests: tests/constraint-registry-1056.test.js covers the seventeen declared types (A: the new facets and the dimension group's shape; B: the tables
  (Definitions, TRANSFORM_EFFECT incl. distanceHV, the names), the params tests, hasConstraint's null stop (another mode on the same pair, a reference
  radius under a new driving one), isDimension / dimensionKind / dimensionUnit / dimensionValueRefusal, measureDimension, the engine's zero row,
  heldBy, the angle's CCW prepare through the ConstraintManager, isDimensionDetermined, the Driving toggle's measured value and sector, the distance's
  quarter turn; C: the scan covers distance and angle with a TYPE-compare regex (`type` / `t` on the left of the compare: 'angle' is also a value
  KIND, `kind === 'angle'`, which is not the type), the KEEP list of 10c).

### 10b. Proof of no behaviour change

Run BEFORE (4386ee86, the worktree untouched; twice, normalised by `.evidence/1063/norm.sh`: `compared 1941 files, 0 differ` once the three
perf-printing group tests' frame / drag times are normalised) and AFTER (1ab66b09, the root fix of the import cycle included), outputs in
`.evidence/1063/before/` and `.evidence/1063/after2/` (local), compared by `.evidence/1063/cmp.sh`: `compared 1941 files, 8 differ`, none a behaviour:
- `coverage-matrix-test.txt` and `t/jacobian-fd-guard.test.txt`: the `solver Definition 'distance' / 'angle' is reached ...` and `ok distance / ok angle
  (rows 1, ...)` lines print in another place (the declared rows are spread at the end of Definitions, as in every batch); sorted, the outputs are
  identical (`sorted-diff: 0` both).
- `t/analytics-client`, `t/fusion-panel-881-node`, `t/import-resolution`, `t/site-closure`, `t/site-root-763`: they count the source files (four new
  modules: distance.js, angle.js, dimension-names.js, offset-text.js): `analytics-client: 568 checks pass` -> `572`, `fusion-panel-881-node: ok (425
  checks)` -> `(429 checks)`, `import-resolution: scanned 360 .js files · checked 870 #-specs` -> `364 .js files · checked 875 #-specs`; with the counts
  masked site-closure and site-root-763 are identical.
- `t/constraint-registry-1056.test.txt`: the guard itself (10a).

(An earlier AFTER run, at 763bb4f4, also showed `t/journal-node.test.txt` `"reportBytes":23473` -> `23466`: the report carries wall-clock times, and the
OLD code run at that time (`.evidence/1063/old-tree`, a `git archive 4386ee86` copy) printed `23466` too; at 1ab66b09 the line is identical.)

The first AFTER run (89b31ef9) had 7 quick tests failing on an import cycle: `ReferenceError: Cannot access 'OFFSET_TYPE' before initialization` at
constraint-registry.js (delete.test, delete-point-rule-1044-node, dimension-delete, fillet-gap-r105-1018-node, footer-delete-clear-node,
selection-notice-877-node, trim-break: every test that loads offset.js before the registry). A first fix (763bb4f4) indexed the dimension groups in a
leaf beside the registry; on review it was replaced (1ab66b09) by breaking the cycle at its root (2d task 1063: no entry module imports
parameters.js). NEW tests/import-order-1063.test.js loads each of the 103 core modules first in its own process:
`import-order-1063: 103 core modules each load first on its own (offset first: ok, pattern first: ok)`; on 89b31ef9 it fails
(`packages/core/offset.js: ReferenceError: Cannot access 'OFFSET_TYPE' before initialization`, and dim-label, delete-manager, pattern, trim).

The oracle set (`.evidence/1063/run-oracles.sh`): the coverage matrix's every cell, its test, the coverage-properties tally and its test, the five
facet probes (1056, 1059, 1060, 1062 and the new 1063), and the WHOLE output of every quick (no-browser) test file of the gate (681 files, among them
the fusion-oracle which-moves / graded / drawings, the recipes and polygon node tests, and every dimension / dim-label / parameters / units /
typed-size / angle-sector / delete-dims / save-load node test).

| oracle | before | after |
| --- | --- | --- |
| coverage matrix, every cell (`node scripts/coverage-audit.cjs --cells`) | `TOTAL 3744 cells: N/A=1516  NA-BUILD=163  NEW-6=1  PASS=2064` | the same line; the whole normalised output identical |
| tests/coverage-matrix.test.js | `matrix: 3744 cells in 4.9s: N/A=1516 NA-BUILD=163 NEW-6=1 PASS=2064` | `matrix: 3744 cells in 6.7s: N/A=1516 NA-BUILD=163 NEW-6=1 PASS=2064`; the same lines, two in another place |
| coverage-properties tally, its test | `I2 Design panel DOF == finite-difference nullity  300/300 ...`; `coverage-properties: passed in 6.2s, 1 KNOWN findings pinned` | identical (normalised) |
| which-moves / graded / drawings (tests/fusion-oracle.test.js) | `which-moves: 315 cells, 289 same as Fusion, 26 KNOWN differences ...`, `which-moves-graded: 2438 cells, 2029 same as Fusion, 409 KNOWN differences in 131 classes, origin never moved ...`, `drawings: 954 comparison rows, 818 same, 136 KNOWN differences` | identical |
| recipes, polygon | `recipes-1049-node: all ok`, `polygon-1050-node: ok`, `polygon-tool: ok` | identical (whole outputs) |
| the dimension node tests, e.g. | `dimpicks-1008-node: ALL PASSED`, `live-units-769-node: ok (183 checks)`, `parameters-canvas-node: ok`, `angle-dimension-order: 6 order cases and the zero-length verifier case passed.`, `ALL dimension-1004-node tests PASSED`, `transform-753-node: 115 checks passed`, `offset-650: 188 checks passed`, `pattern-658: 248 checks passed`, `delete-dims-709: ok (62 cases)`, `slot-tool-node: all 5 types, DOFs, edits, drags, roundtrips, and pointer flow passed!` | identical (whole outputs, as every one of the 681 quick files but the 9 above) |

The FACETS through the real app: `.evidence/1063/probe-1063.mjs` (node-app SketchStudio, the 1059 fixed clock; two runs of the old code identical):
every dimension kind made through the Dimension tool's pick rule (#core/tool-ops.js dimension: aligned, horizontal, vertical, an auto-mode pair, a
point-to-line, a line-to-line, a circle's diameter, an arc's radius, an angle), the refusals (duplicates either order, another mode on the same pair,
an angle duplicate swapped, a line-line duplicate, a second radius, a value refused (-3, 400 degrees), the params tests and records of every form),
a reference made by a determined quantity and by `isDriven`, the Driving toggle both ways (an angle, a point-to-line), a user parameter, expressions
(`w * 2 + 1`, `45 deg`, `d1 / 2`), a value commit, inch display, every label projected and one label dragged for real, geometry drags, undo / redo,
reload, a group rotate 90 / scale / rotate 30, the deletes (three labels, a line under a point-to-line, a circle under its diameter, a line under an
angle); the angle with its label in each of the four sectors around a shared vertex and around a crossing, both pick orders (16 drawings), one kept,
dragged, undone, reloaded; a typed size from each tool through its real box (line length, line length + angle, two-point rect width + height, centre
rect width, circle, slot width typed and untyped, polygon, arc); an offset's dimension (edit, the zero refusal, a formula, the toggle, Delete on its
label: a free distance) and a pattern's values (a quantity formula, a dimension on an offset copy, the pattern's delete). Per step: the saved
document, the label markup, the Design panel rows, and per dimension the name, the geometry, the residual and what it measures, the rows the solver
assembles for it (count, residual, Jacobian), the transform row and key, the operands creation-placement reads, the placement key, validate / same /
record, isDimension, the unit (mm / in), the value refusals of nine values, the edit label, determined, the label's ends / vertex, the projected,
placing (new and not) and placed label parameters, the default placement, and per drawing the whole assembly, the status DOF and the dimension
entries (name, kind, unit, value). With the 1056, 1059, 1060 and 1062 probes: 569 files, all md5-identical before / after (`.evidence/1063/md5-before.txt` = `md5-after.txt`, md5
24e0cd2800c796296dc0b35f8c73fb54 both), among them:

| save | before md5 | after md5 |
| --- | --- | --- |
| dims-save.json | a26c5e276ec1d031d410b74d24ec7c14 | a26c5e276ec1d031d410b74d24ec7c14 |
| dims-reload.json | d617cd7c7a33a8c79e056d50608532fe | d617cd7c7a33a8c79e056d50608532fe |
| dims-expr-save.json | c5090a48e6b8ec512b1e15aedfaebda7 | c5090a48e6b8ec512b1e15aedfaebda7 |
| dims-inch-save.json | c5090a48e6b8ec512b1e15aedfaebda7 | c5090a48e6b8ec512b1e15aedfaebda7 |
| dims-transformed-save.json | 350567ff96a38225f2e135dda141a8ec | 350567ff96a38225f2e135dda141a8ec |
| dims-deleted-shapes-save.json | 0303a80cb17edcfc07f8bcc6c29c37d1 | 0303a80cb17edcfc07f8bcc6c29c37d1 |
| angle-kept-save.json | 798917e3a2d8843d6e568a9425e9bd87 | 798917e3a2d8843d6e568a9425e9bd87 |
| typed-save.json | 44744930362da4173758518e1e642733 | 44744930362da4173758518e1e642733 |
| family-save.json | 1ce00b2fa980617fb0a15d5c055e287a | 1ce00b2fa980617fb0a15d5c055e287a |
| family-edited-save.json | 709ac37a5217cc3d7adb1400cbd10bca | 709ac37a5217cc3d7adb1400cbd10bca |
| family-offset-label-deleted-save.json | 50fcce7ffd1b4c21942928e8ea38b3c2 | 50fcce7ffd1b4c21942928e8ea38b3c2 |

The saves the OLD code wrote, loaded by the new code and saved again (`.evidence/1063/reload-before-saves.mjs`, the 177 saved documents of the five
probes, each in its probe's view): `128/177 re-saved byte-identical`, and the old code (the same script in `.evidence/1063/old-tree`) gives exactly
the same 177 lines (the two logs are identical: md5 20d4e5a16cb2d276ed350b832ace12ce both). The 49 that re-save differently do so in the old code
too: a drawn dimension's glyphPos re-saved before its name (9c; 28 of the 1063 probe's), the fillet radius dimension's field order (phase 1), and
the hidden point glyphs' caches (7c).

### 10c. The guard's KEEP list (distance, angle)

Counted with the guard's regex before (4386ee86, `.evidence/1063/guard-scan-before.txt`) and after (`guard-scan-after.txt`): distance 103 references in 32 files -> 80 in 26, angle 43 in 21 -> 17 in 10, each
with its reason in the guard: the entries (distance.js 5, angle.js 3) and the angle's sector module (angle-sector.js 2); CONSTRAINT_COLORS (2f); the
cross-type rules and heuristics (2f: the ConstraintManager's math pre-check 6 + 1, the status DOF heuristic 5, creation placement 6 + 1); the MAKERS
(tool-ops' headless Dimension tool 5 + 1, slot, templates, the tools' typed sizes: arc 2, circle, line, polygon, rect 2, slot 2, the draw-time box's
test distance, the design seed 2) and the Dimension TOOL (13 + 2); and the dimension facets still read per type, 2e part 2 (10d): dim-label 6 + 2,
the renderer 4 + 3, geometry-labels 3, delete-manager 3, fillet 1 (+ 1 maker), the collapse rule in the verifier 1, constraints.js's default label
placement 1, template-picker 1 + 1, the dimension edit handler in apps/sketchstudio/main.js 1. The offset's two references in parameters.js are gone
(its dimension group is in its entry).

### 10d. 2e part 2 (the remainder; TASK 1065: done but the pattern's values and the rows of 11d)

- dim-label.js: the label FRAME of each kind (projectDimLabel / updateConstraintOffset: polar about a radius's centre, polar about an angle's vertex,
  linear for a distance or an offset), the ends (resolveDimEndpoints: the offset's offsetDimensionEnds), the same-edge reference while placing, the
  default placement (labelPointOf, defaultLabelPlacement) and constraints.js addConstraint's call of it: a `dimension.label` facet (frame, ends,
  default placement).
- the renderer's dimension drawing (svg-renderer.js the dimension label loop, the hit / leader code, the angle arc, the offset's dimension) and the
  dimension TOOL's reads (what a pick already has: a driving distance on the pair, a radius on the shape; the pending dimension's form).
- the panel row's text (#ui/geometry-labels.js: a point-to-line's "P - Line", a joint-pair's holders), the relinks (delete-manager: a joint-pair
  distance keeps a fillet's V, a distance on a deleted line goes; fillet.js: a joint-pair distance re-linked to V: the `measuresJoints` facet the
  equal has), the collapse rule's "a size a driving distance sets" (constraint-verifier.js findCollapsedShape), the template's driving dimensions
  (template-picker.js), the dimension edit handler (apps/sketchstudio/main.js).
- the OFFSET's remaining dimension reads (dim-label, dimension-seams' offsetCause, the renderer, creation-placement's editGiver) and the PATTERN's
  values (#core/pattern-values.js PATTERN_VALUES, the parameter table's PATTERN_TITLE, the undo labels, the renderer's value labels, the
  `isPatternConstraint` label readers of task 1062 9c).
- stays for 2f as planned: the math pre-check's distance / angle cases (relations between types, and the distance's own fixed-joint / triangle
  rules: its `impossible` facet), the status heuristic, creation placement's dim-* groups and hold classes, CONSTRAINT_COLORS.

### 10e. Found on the way, not fixed (reported)

- An import cycle the registry cannot hold (fixed in this task, 10a): an ENTRY module must not import a module that reads the registry
  (#core/parameters.js does now); the entries name with the leaf #core/dimension-names.js and the Offset box's text lives in #core/offset-text.js.
  The guard and tests/import-order-1063.test.js keep it so.
- tests/journal-node.test.js prints the byte size of a report that carries wall-clock times: its printed size changes between runs at different
  times (23473 / 23466 with the same code), so a byte-exact comparison of that test's output is not a check.
- the distance's own pre-check rules (fixed joints at another distance, a second driving radius, a conflicting distance on the pair, the triangle
  rule) are ONE type's rules, not relations between types: in 2f they can take the `impossible` facet (as the symmetric's did, 9c's midpoint too).

## 11. Phase 2, batch 2e part 2 (task 1065)

The dimension facets 10d listed that fit the entry are read through it now (11a), every oracle and save identical (11b). What is left of 10d is in
11d: the pattern's values (one design of their own: 2e part 3) and four readers that are not a facet of one stored constraint (2c, the rows of
task 1065).

### 11a. What changed

- The LABEL facet group `dimension.label: { frame, ends?, defaultPlacement?, pairMode? }` (2d, task 1065) and its one accessor, #core/dim-label.js
  `labelOf(c)`. Readers: dim-label.js resolveDimEndpoints (`ends`: the offset's own, dim-label no longer imports offset.js), projectDimLabel and
  updateConstraintOffset (`frame`: 'angular' about the lines' crossing, 'linear' on the dimension line; a radius record stays a FORM read first),
  the placing rule's same-edge reference (`pairMode`), labelPointOf / defaultLabelPlacement (`defaultPlacement`); #core/constraints.js addConstraint
  (`defaultPlacement`); #ui/svg-renderer.js the dimension drawing, computeDimLabelBounds, the label boxes no glyph may cover and angleDimGeomFor,
  through one `drawnFrame(c)` (isDimension, then the frame: an offset whose distance is free draws none, as before).
  updateConstraintOffset's two placing branches with the SAME body (a line-line distance or an offset; a point-to-line) are one branch now: the
  condition is the two old ones joined by `||`, the body is the old one, once.
- A distance's `segmentOf` (delete-manager.js: a dimension on a deleted line goes; #ui/geometry-labels.js: the targets and the point-to-line row) and
  `measuresJoints` (delete-manager.js: a fillet's virtual sharp kept while a measure holds it; fillet.js: a measure at a filleted corner re-linked to
  V); `dimension.setsSize` (constraint-verifier.js findCollapsedShape); the offset's `dimension.geometryRefusal` (dimension-seams.js
  commitDimensionEdits: the cause a refused edit names).
- Removed per type: dim-label.js 6 distance + 2 angle + 3 offset references (and its imports of constants.js and offset.js), constraints.js 1
  (and constants.js), delete-manager.js 3 (and CONSTRAINT_TYPES), fillet.js 1 (its radius MAKER stays), constraint-verifier.js 1 (and constants.js),
  dimension-seams.js 1 offset (and constants.js, offset.js), geometry-labels.js 3, the renderer 3 distance + 3 angle + 3 offset.
- Moved, not removed: none. No function lost a caller: offsetDimensionEnds and offsetValueRefusal are each called through their entry now (dim-label,
  dimension-seams), offsetValueRefusal also by tests/offset-negative-690.test.js.
- Tests: tests/constraint-registry-1056.test.js A (the label group's shape, setsSize, geometryRefusal, segmentOf) and B (labelOf of each type,
  the offset's own ends, projectDimLabel by frame, the default placement only for its type, segmentOf and the panel row / targets, measuresJoints,
  the collapse rule: a driving distance exempts, a reference or an offset record on the same joints does not); C: the KEEP list of 11c.
  `constraint-registry-1056: 1159 checks passed (17 declared types: ...)`.

### 11b. Proof of no behaviour change

Run BEFORE (805675b2, the worktree untouched) and AFTER (3150e037) by `.evidence/1065/run-oracles.sh` (local; the 1063 set plus the new
`probe-1065.mjs`), compared by `.evidence/1065/cmp.sh`. A second BEFORE run (a `git archive 805675b2` copy): `compared 2070 files, 8 differ`, every
one run-to-run noise (a stack trace's path through the copy's folder in 7, the journal report's byte size of wall-clock times, 10e). BEFORE vs
AFTER: `compared 2070 files, 4 differ`, none a behaviour:
- `t/import-resolution.test.txt`: `checked 875 #-specs` -> `checked 873 #-specs` (dimension-seams.js imports neither #core/constants.js nor
  #core/offset.js now); `t/site-root-763.test.txt`: the reference counts (sketchstudio `1113 references` -> `1108`, shaper 1414 -> 1409, penplotter
  1300 -> 1295, trace 1085 -> 1080: the five dropped imports); with the numbers masked identical.
- `t/journal-node.test.txt`: `"reportBytes":23466` -> `23473` (the report carries wall-clock times; the two BEFORE runs differ the same way).
- `t/constraint-registry-1056.test.txt`: the guard itself (`1153 checks` -> `1159 checks`).

| oracle | before | after |
| --- | --- | --- |
| coverage matrix, every cell | `TOTAL 3744 cells: N/A=1516  NA-BUILD=163  NEW-6=1  PASS=2064` | the same line; the whole normalised output identical |
| tests/coverage-matrix.test.js, coverage-properties | `matrix: 3744 cells ...: N/A=1516 NA-BUILD=163 NEW-6=1 PASS=2064`, `coverage-properties: passed ..., 1 KNOWN findings pinned` | identical (normalised) |
| which-moves / graded / drawings | `which-moves: 315 cells, 289 same as Fusion, 26 KNOWN differences ...`, `which-moves-graded: 2438 cells, 2029 same as Fusion, 409 KNOWN differences in 131 classes ...`, `drawings: 954 comparison rows, 818 same, 136 KNOWN differences` | identical |
| every quick test file (682: the recipes, polygon, dimension / dim-label / delete-dims / fillet / offset / pattern / parameters / units / typed-size / angle / save-load node tests) | `quick files: 682, nonzero exits: 0` | the same; every output identical but the 4 above |

The FACETS through the real app: the 1056 / 1059 / 1060 / 1062 / 1063 probes (every dimension kind, both angle pick orders in each sector, a driven
one and its toggle, a value edit with an expression and a parameter, mm / inch, label drags, a typed size from each tool, a dimension on an offset /
pattern value, deletes, undo / redo, save / reload) and NEW `.evidence/1065/probe-1065.mjs`: every kind (aligned, horizontal, vertical, a diagonal of
no one line, point-to-line, line-to-line, two concentric diameters, an arc's radius, an angle) with, per constraint, the panel row's text and
targets, the label's ends, its projection, its placing (placing, newly placed, placed) and default placement, a legacy labelPos, the label bounds
at four zooms; the same-edge reference while placing (aligned and horizontal), a non-dimension record placed and projected, addConstraint's default
placement (none, an offset of its own, a radius, an angle); every label dragged for real, undo / redo / reload, inch; deletes (a line under a pair /
a point-to-line, the point, the circle, a line under an angle, a parallel line, every dimension); two fillets at corners holding pair, diagonal,
point-to-line and H / V reference distances, then the arc, a leg, the far line deleted; the collapse rule for 12 dimension sets x 4 collapses (with
and without a skip); an offset's refused edits (shrunk past the centre, 0, two edits, a radius made tiny); every template preview in mm and in.
All 695 probe files md5-identical before / after (`.evidence/1065/md5-before.txt` = `md5-after.txt`, md5 cc30ecc55689e487765ebdfea0568411 both),
among them:

| save | before md5 | after md5 |
| --- | --- | --- |
| probe1065/kinds-save.json | c87bac9647fe517c3cc05a913fefe7d3 | c87bac9647fe517c3cc05a913fefe7d3 |
| probe1065/kinds-reload-save.json | baea11bf33c9b60c6dc81eb57ff423a8 | baea11bf33c9b60c6dc81eb57ff423a8 |
| probe1065/fil-after-save.json | fc6c88c90682ca86f2f882ff10cfccc4 | fc6c88c90682ca86f2f882ff10cfccc4 |
| probe1065/off-edited-save.json | 63d872d1f8082776bec8e652d84ed8eb | 63d872d1f8082776bec8e652d84ed8eb |
| probe/dims-save.json | a26c5e276ec1d031d410b74d24ec7c14 | a26c5e276ec1d031d410b74d24ec7c14 |
| probe/family-save.json | 1ce00b2fa980617fb0a15d5c055e287a | 1ce00b2fa980617fb0a15d5c055e287a |

The saves the OLD code wrote (the 197 documents of the six probes), loaded by the new code and saved again (`.evidence/1065/reload-before-saves.mjs`):
`141/197 re-saved byte-identical`, and the old code (the same script in the `git archive` copy) gives the same 197 lines (the two logs identical, md5
311fa41a56a7cbb94f51d29493f3e2a3 both); the 56 that re-save differently do so in the old code too (10b's reasons: a drawn dimension's glyphPos
re-saved before its name, the fillet radius dimension's field order, the hidden point glyphs' caches).

### 11c. The guard's KEEP list, and what was found

Counted with the guard's regex before (805675b2, `.evidence/1065/guard-scan-before.txt`) and after (`guard-scan-after.txt`): distance 80 references
in 26 files -> 62 in 21, angle 17 in 10 -> 12 in 8, offset 19 in 8 -> 12 in 5 (circularPattern 37 in 8 and rectangularPattern 14 in 6: unchanged,
part 3). Gone from the KEEP list: dim-label.js, constraints.js, constraint-verifier.js, delete-manager.js, dimension-seams.js, geometry-labels.js;
fillet.js 2 -> 1 (its radius MAKER), the renderer distance 4 -> 1 (the debug overlay's radial-lock whisker: a DOF heuristic, 2f), angle 3 -> 0,
offset 3 -> 0. Kept with their reason (2c): the Dimension tool (13 + 2), the template preview (1 + 1), main.js (1), creation placement's offset
giver (2f).

Found, not fixed (reported):
- `apps/sketchstudio/main.js` `window.__dimEditHandler = (cIdx) => { ... if (constraint && constraint.type === 'distance') showDimInput(...) }`: a
  hidden global that NO code calls (grep `__dimEditHandler` in packages, apps, tests, scripts: only its definition). Dead code under the project's
  no-hidden-globals rule; its removal is the owner's call (the KEEP keeps its one reference).
- The Dimension tool's two "already has one" tests disagree with the type's own `heldBy`: hasDrivingDistanceForJoints counts a REFERENCE distance
  (no isDriven test, any mode: "Joints already dimensioned" for a pair that carries only a reference) and hasDrivingDistanceForShape wants a value
  but no isRadius. Not changed (a behaviour decision; 2c).

### 11d. 2e part 3 (the remainder; TASK 1066: the pattern's values done, section 12)

- the PATTERN's values as entry facets: PATTERN_VALUES (#core/pattern-values.js: a leaf the parameter model reads without #core/pattern.js; the
  entries cannot hold the table while pattern.js imports pattern-values.js and pattern-values.js would read the registry: a cycle under 2d's
  rule, so the module split is its own design), the parameter table's PATTERN_TITLE, the undo labels, the renderer's value labels
  (patternDimItemsFor's circular / rectangular items), and the `isPatternConstraint` label readers (task 1062 9c).
- the Dimension tool's "already has one" tests, after an owner ruling on 11c's difference.
- stays for 2f as planned: creation placement (its dim-* groups, hold classes, the radius / point-to-line / offset givers of editGiver), the math
  pre-check's distance / angle cases, the status heuristic and the debug overlay's DOF whiskers, CONSTRAINT_COLORS, and (an owner ruling) one
  dimension drawing for the canvas and the template preview.


## 12. Phase 2, batch 2e part 3 (task 1066)

The pattern's VALUES (11d's first item) are the two pattern entries' `values` group now (2d, task 1066: the facets, the import cycle and the
module split that avoids it), every oracle and save identical (12b). Left of 11d: the Dimension tool's two "already has one" tests (the advisor
is measuring them in Fusion) and the 2f rows.

### 12a. What changed

- The `values` facet group `{ slots, title, undoLabel, label { handles, anchor, slots, text } }` in #core/pattern.js (CIRCULAR_VALUES,
  RECTANGULAR_VALUES, each entry's `values`), and ONE accessor #core/constraint-registry.js `valuesOf(c)`. Moved into it: #core/pattern-values.js
  PATTERN_VALUES (the slots, verbatim), #ui/parameter-table.js PATTERN_TITLE, #core/pattern.js PATTERN_UNDO_LABEL, #ui/svg-renderer.js
  patternDimItemsFor's two per-type items (their text into `label.text`, their positions into the renderer's VALUE_LABEL_ANCHOR 'beside' /
  'pastEnd', the formula mark's slots into `label.slots`; the renderer injects the text format `{ angle, length }`).
- Readers: #core/pattern-values.js (its exports unchanged; it reads valuesOf), the parameter table (`values.title`), the pattern tool
  (`constraintType(type).values.undoLabel`, both its undo step and its live edit's label), the renderer (valueLabelItemsFor: the drawn value labels
  and computeDimLabelBounds; `valuesOf(c)` in place of `isPatternConstraint(c)` at both), the Select and Dimension tools (a value label's double
  click opens its dialog, a press has no drag: `valuesOf`), the paste (#ui/clipboard.js: a pasted record's values are named when it has `values`).
- The module split (2d): #core/pattern-values.js now imports the registry and #core/dimension-names.js; `patternSlotTexts` moved into
  #core/pattern.js (`slotTexts(slots, map)`, its one caller the record, with the record's own slots `ownValues(c)`); `namePatternValues` moved from
  dimension-names.js to pattern-values.js (it passes the entry's slots to the leaf's `nameValueSlots`, the old body with the slots as a parameter;
  #core/parameters.js re-exports it from there: document.js, the paste and the pattern tool are unchanged); applyPattern names its values with
  `nameValueSlots` and its own slots; #core/dimension-names.js imports nothing (nextDimensionName reads a record's value names from its stored
  `names`: the same names, 2d).
- Removed per type: pattern-values.js 1 circular + 1 rectangular (PATTERN_VALUES), parameter-table.js 1 + 1 (PATTERN_TITLE, and its constants.js
  import), pattern.js 1 + 1 (PATTERN_UNDO_LABEL) and +1 circular (`ownValues`, the family's own record), the renderer 1 circular (and its
  patternHandles / patternSpacing imports); dimension-tool.js and selection-tools.js no longer import #core/pattern.js.
- Callers: no function lost its last caller. Moved: PATTERN_VALUES, PATTERN_TITLE, PATTERN_UNDO_LABEL (no reader left outside their new place:
  grep of packages, apps, tests, scripts), patternSlotTexts (pattern.js private `slotTexts`), patternDimItemsFor (renamed valueLabelItemsFor),
  namePatternValues (pattern-values.js; the leaf's is `nameValueSlots`). `patternSpacing` (#core/pattern.js, exported) lost its last caller
  OUTSIDE pattern.js (the renderer's label text, now the entry's): it is still called inside pattern.js (four places), so it stays.
- Tests: tests/constraint-registry-1056.test.js A (the values group's shape; a type with values is no dimension) and B (the two declarations in
  order, valuesOf, pattern-values' slots are the entry's, the parameter model's entries, the labels' text / slots / anchors, the title and undo
  label, the record keeps only declared slots' names, nextDimensionName counts a record's value names, the re-exported naming, the table's
  measures text, the import rule: no entry imports pattern-values.js, dimension-names.js imports nothing); C: the KEEP list of 12c.
  `constraint-registry-1056: 1199 checks passed (17 declared types: ...)`. tests/import-order-1063.test.js names pattern.js, pattern-values.js,
  dimension-names.js and parameters.js: `import-order-1063: 103 core modules each load first on its own (offset first: ok, pattern first: ok;
  TASK 1066: pattern-values first: ok, dimension-names first: ok, parameters first: ok)`.

### 12b. Proof of no behaviour change

BEFORE (`.evidence/1066/old-tree`, a `git archive f2777626` copy) and AFTER (fd67f951 + 2d7989ee) by `.evidence/1066/run-oracles.sh` (local; the
1065 set plus the new `probe-1066.mjs` and three pattern / parameter tests the gate runs exclusively: solver-pattern-order, template-recipes-680,
parameters-batch), compared by `.evidence/1066/cmp.sh`: `compared 2312 files, 12 differ`, none a behaviour:
- 7 node tests (construction-toggle-output, document-tabs, groups-exports-756, inch-fractions-728, online-tabs-775, pocket-clearing-745,
  save-as-local-759): a printed stack trace's path through the copy's folder (`.evidence/1066/old-tree/`); with it masked, identical.
- `t/import-resolution.test.txt` `checked 873 #-specs` -> `checked 875 #-specs`, `t/site-root-763.test.txt` the reference counts +2 per app
  (sketchstudio `1108 references` -> `1110`, shaper 1409 -> 1411, penplotter 1295 -> 1297, trace 1080 -> 1082): the two new imports (the pattern
  tool's and the paste's #core/constraint-registry.js); with the numbers masked, identical.
- `x-parameters-batch.txt` `n=100 timings: 48 / 48 / N ms` -> `48 / 44 / N ms`: a measured time.
- `t/constraint-registry-1056.test.txt`, `t/import-order-1063.test.txt`: the guards themselves.

| oracle | before | after |
| --- | --- | --- |
| coverage matrix, every cell | `TOTAL 3744 cells: N/A=1516  NA-BUILD=163  NEW-6=1  PASS=2064` | the same line; the whole normalised output identical |
| tests/coverage-matrix.test.js, coverage-properties | `matrix: 3744 cells in 4.8s: N/A=1516 NA-BUILD=163 NEW-6=1 PASS=2064`, `coverage-properties: passed in 6.7s, 1 KNOWN findings pinned` | `matrix: 3744 cells in 5.0s: N/A=1516 NA-BUILD=163 NEW-6=1 PASS=2064`, `coverage-properties: passed in 6.5s, 1 KNOWN findings pinned` |
| which-moves / graded / drawings | `which-moves: 315 cells, 289 same as Fusion, 26 KNOWN differences ...`, `which-moves-graded: 2438 cells, 2029 same as Fusion, 409 KNOWN differences in 131 classes ...`, `drawings: 954 comparison rows, 818 same, 136 KNOWN differences` | identical |
| every quick test file (682: the recipes, polygon, pattern-658 / params-694 / tool-658 / neg-angle-691 / arcs-846, dimension / dim-label / delete-dims / parameters / units / typed-size / angle / save-load node tests) | `quick files: 682, nonzero exits: 0` | the same; every output identical but the 9 above |

The FACETS through the real app: the 1056 / 1059 / 1060 / 1062 / 1063 / 1065 probes (every dimension kind: aligned / horizontal / vertical, a
point-to-line, a line-to-line, radius, diameter, an angle in each quadrant and pick order; a driven one and its toggle; a value edit with an
expression and a parameter; mm / inch; label drags; a typed size from each tool; a dimension on an offset / pattern value; deletes; undo / redo;
save / reload) and NEW `.evidence/1066/probe-1066.mjs`: a circular and a rectangular pattern (applyPattern, given names ignored, two refusals),
per step the save, the value-label markup, the Design panel, per pattern its slots / each value / slot changes / the split of a changes object,
the parameter model's entries (name, value, kind, unit mm / in, formula, a preview of '7'), the next automatic name, the parameter table in mm and
in (every row's measures text), evaluateAll, the label bounds at four zooms, the undo / redo labels; edits (quantity, angle, symmetric, a negative
angle; quantities, a total extent, symmetric, a quantity 1), formulas on four values (`q + 1`, `90 deg`, `w * 2`, a number) and three refused
values, a parameter edit; inch; a zoom-out; undo / redo / reload; a paste of the rectangular pattern twice (its values named afresh); the naming
(fresh / partial / non-pattern records, a kept name, the record's dropped undeclared names); deletes (the record undone, a source); an OLD save of
both patterns without names (named on load); and the TOOLS through the page: the Circular and Rectangular Pattern tools' OK (their undo labels),
then on each pattern's label with the Select and the Dimension tool a press-and-drag (nothing moves, no undo step) and a double click (the dialog,
a value, Enter: its undo label), undo / redo. All 933 probe files md5-identical before / after (`.evidence/1066/md5-before.txt` =
`md5-after.txt`, md5 995cf8be95b7aa779d04fa661bc49d5c both), among them:

| save | before md5 | after md5 |
| --- | --- | --- |
| probe1066/A-save.json | af29666f9db83f29963337237a93ad61 | af29666f9db83f29963337237a93ad61 |
| probe1066/A-reload-save.json | 5fc40976bf982d619fb146aba06777db | 5fc40976bf982d619fb146aba06777db |
| probe1066/A-pasted-save.json | 2f74734ba87bfe7a16961ebe2c3f068a | 2f74734ba87bfe7a16961ebe2c3f068a |
| probe1066/B-old-save.json | 644bcf2026707629cb349b349d18f532 | 644bcf2026707629cb349b349d18f532 |
| probe1066/C-edited-save.json | 9add1cb6b349257b436fc54add1bbf6f | 9add1cb6b349257b436fc54add1bbf6f |
| probe1062/pattern-save.json | 33147c75f383596819df695ea5de1329 | 33147c75f383596819df695ea5de1329 |
| probe1065/kinds-save.json | c87bac9647fe517c3cc05a913fefe7d3 | c87bac9647fe517c3cc05a913fefe7d3 |
| probe/dims-save.json | a26c5e276ec1d031d410b74d24ec7c14 | a26c5e276ec1d031d410b74d24ec7c14 |

The saves the OLD code wrote (the 226 documents of the seven probes), loaded by the new code and saved again (`.evidence/1066/reload-before-saves.mjs`):
`168/226 re-saved byte-identical`, and the old code (the same script in the `git archive` copy) gives the same 226 lines (the two logs identical, md5
9def90e678f85b5a0063d710101d3b86 both); the 58 that re-save differently do so in the old code too (10b's reasons, and the 1066 probe's zoom-out
drawing re-saved at the script's view).

### 12c. The guard's KEEP list, and what was found

Counted with the guard's regex before (f2777626, `.evidence/1066/guard-scan-before.txt`) and after (`guard-scan-after.txt`): circularPattern 37
references in 8 files -> 34 in 5, rectangularPattern 14 in 6 -> 11 in 4. Gone from the KEEP list: pattern-values.js, parameter-table.js, the
renderer's circularPattern. pattern.js circular 20 (PATTERN_UNDO_LABEL out, `ownValues` in), rectangular 4 -> 3. Kept with their reason (2c): the
pattern family's own math in pattern.js, the pattern tools (their dialog), the template maker, the ribbon hints, CONSTRAINT_COLORS (2f). The
`isPatternConstraint` readers left (no type reference, not counted by the guard): the paste's id remap, the renderer's sketch of a pattern label
(its operands are `sources.shapes`), the pattern tool's own guard: the family's record readers (2c).

Found, not fixed (reported): none new. `patternSpacing` is exported but read only inside #core/pattern.js now (12a).

### 12d. What is left of 2e

- ~~the Dimension tool's "already has one" tests (11c's difference)~~: done in task 1067 (BUG-610): `dimension.heldBy` returns the DRIVING
  dimension that holds the quantity (same operands + same form / mode; Fusion measured: a reference never blocks, another orientation is
  another dimension), the angle has one too, and the tool reads it (a selected pair in the mode its label takes, a radius, two lines); the
  guard's KEEP: the tool 13 -> 11, angle.js 3 -> 4. On the advisor's rulings (round 2): a held dimension of any kind is REFUSED (the
  notice, no undo step), at its pick or, when a label decides its mode (a pair, a line's length, a radius preview), at its drop;
  #core/dim-label.js reads heldBy (its `hasConflict` copy gone) and re-runs the rank test in the mode under the pointer (BUG-611); the rank
  test lives in the leaf #core/dimension-determined.js (re-exported from dimension-seams.js).
- stays for 2f as planned: creation placement (its dim-* groups, hold classes, the radius / point-to-line / offset givers of editGiver), the math
  pre-check's distance / angle cases, the status heuristic and the debug overlay's DOF whiskers, CONSTRAINT_COLORS, one dimension drawing for the
  canvas and the template preview (an owner ruling), and `window.__dimEditHandler` (11c, the owner's call).

## 13. Phase 2, batch 2f (task 1068)

The cross-type rules (section 4, row 2f, and every KEEP reason earlier batches parked for 2f). Done: (f) three things nothing reads removed, (g) ONE
label, (a) the RELATIONS table of the math pre-check, (c) creation placement's per-type key into the entries, (e) the fillet structure's ONE reader.
Measured and reported, NOT changed (13d, 13e): (d) the coincidence relation's readers (unifying them changes the reading of a 3+ joint record), (b)
the status heuristic (its only readers left are the debug overlay's). The batch stopped at the task's ~1000-line rule (`git diff a5d50415
--shortstat` before the docs: `30 files changed, 542 insertions(+), 519 deletions(-)`); the rest is 2g (13g).

### 13a. What changed

- (f) REMOVED, after a grep of packages, apps, tests, scripts finding no reader (`.evidence/1068`, grep `CONSTRAINT_COLORS|isCoincidentConstraint|__dimEditHandler`:
  only the definitions, the renderer's import of isCoincidentConstraint, two CSS comments, the guard's KEEP rows and the docs):
  `#core/constants.js CONSTRAINT_COLORS`, `#core/geometry.js isCoincidentConstraint` (and the renderer's import of it), `apps/sketchstudio/main.js
  window.__dimEditHandler` (a hidden global; its `showDimInput` import went with it). The two `packages/ui/sketcher.css` comments that named
  CONSTRAINT_COLORS say it is gone. Caller whose last non-test caller went: `#ui/input-manager.js showDimInput` (the re-export of showEditInput:
  main.js was its one importer; tests/dimension-inline-edit.test.js reads dimension-input.js's own `showDimInput`, not this one). Kept (not named by
  the task, packages/ui): reported.
- (g) ONE label (OWNER RULING 2026-11-29: "Point on line"): `POINT_ON_LINE_TYPE.label` is 'Point on line', the entry's `panelLabel` facet is gone
  (the registry header, design-info-panel `declaredMeta` reads `label`). Where the text shows: the ConstraintManager's notices through
  `_friendlyName` (`<name> rejected — <reason>` (a pick refusal: only a symmetric has one), `Can't add <name> — it would collapse ...`, `<name>
  added, but it can't be fully satisfied ...`, the over-constrained debug reason `conflicts with <name>` and the `[ConstraintManager]` debug lines);
  the Design panel row and its group heading already said 'Point on line' (unchanged). No menu, tooltip or ribbon reads the type's label (the
  constraint tools have their own names; `#core/curve-kinds.js` 'Point on curve' is a refusal's own text): grep of 'Point on Line' in packages,
  apps, tests, scripts finds only the guard's assertion, updated (`tests/constraint-registry-1056.test.js`: `_friendlyName('pointOnLine') ===
  'Point on line'`).
- (a) THE RELATIONS TABLE: NEW `#core/constraint-relations.js` `CONSTRAINT_RELATIONS` (14 frozen rows: { adding, existing, on, ..., reason }) and its
  one reader `relationConflict(on, type, params, ctx)`, which owns the four FORMS' mechanics: 'samePair' (H vs V, parallel vs perpendicular, an
  angle vs a parallel / a perpendicular, on the same joint / shape pair, unordered; `when(value)` for the angle's), 'lineAxes' (a parallel /
  perpendicular / angle vs the H / V of its two lines), 'acrossVia' (an H / V across a `via` parallel to a V / H line), 'sameSize' (an equal vs
  the driving sizes of its two shapes). A type's rule with its OWN records or fixed points is its entry's `impossible` (TASK 1062's facet, ctx
  grown by `pinned` and `matchTol`): HORIZONTAL / VERTICAL (two fixed joints off its axis), COINCIDENT (two fixed joints apart), MIDPOINT (every
  joint fixed and the point off the middle / the arc's sweep middle), DISTANCE (a fixed length, a second driving radius, a conflicting value on
  its pair, the triangle rule: `ConstraintManager._triangleCheck` moved in as distance.js `triangleConflict`). `ConstraintManager._mathPreCheck`
  keeps the two fixed-joint helpers (isFixed -> ctx.pinned, isEffectivelyFixed -> ctx.fixed) and runs `PRE_CHECK_ORDER = ['samePair',
  'impossible', 'lineAxes', 'acrossVia', 'sameSize']`: the order the old per-type switch tested them in (each type had at most one rule of each
  kind, so the first reason is the old one: 13b A). The pair helpers moved to `#core/constraint-forms.js` (`pairKey`, `recordsOnPair`: the old
  `_getJointPairKey` / `_getShapePairKey` / onJointPair / onShapePair / `_hasConstraintType`). Moved verbatim (no floor, no new branch).
- (c) PLACEMENT: each entry's `placement { key?, placeAs?, editGiver? }` (the registry header): `key(c, view)` = the fitted who-moves table's group
  (parallel, perpendicular, collinear, equal-line-line / equal-circle, coincident-pp, horizontal-2pt / vertical-2pt, pointOnLine / pointOnCircle,
  dim-aligned / -horizontal / -vertical, dim-angle, midpoint / midpoint-arc, symmetric, tangent-line-circle / tangent-circle-circle), read by
  `placementKey` (its switch gone); `placeAs` (TASK 1052, BUG-490: an H / V of one line is placed as that line's PARALLEL to its axis: the H / V
  entries, `lineAxisParallel` gone), read by placeForCreation; `editGiver { when, giver }` (the distance's radius and point-to-line givers, the
  offset's giver, task 650: editGiver's three per-type branches and `EDIT_RANK_KEY` gone; `view.rankedGiver(key, first, second)` is the fitted
  table's ranking, the reader's). `view` = { shape, operand, shapes, isLine, isCirc, isDriving, lineOfPair } (+ rankedGiver for an edit): the
  placement's own helpers, passed in (no entry imports creation-placement.js). PLACE and the fitted WHO_MOVES stay keyed by group
  (scripts/fusion-oracle/fit-placement-table.mjs writes the table); the hold classes stay (13f).
- (e) THE FILLET STRUCTURE'S ONE READER: NEW `#core/fillet-structure.js` (imports only the type ids): `isSharpHold(c, jV, shapeId)` (V's hold on a
  leg), `sharpLegs(constraints, jV)`, `filletTangent(c, arcId)` -> { viaCircle, legs } (a fillet arc's tangent in EITHER form), `lineArcTangent(c)`
  (the { line, circle } form ONLY), `equalPartner(c, shapeId)`. Read by fillet.js (findCornerAtJoint's V, diagnoseNoFillet's "This corner is
  already filleted" = `filletTangent(...).viaCircle`, filletLines = its legs[0], equalFilletArcs, applyFillet's own "V already held"),
  lock-state.js (a fillet's tangent end resolves to V), break.js touchesFilletLeg (V's legs, a tangent in either form), solver/engine.js
  _keepsFillets (`lineArcTangent`). Each reader reads the form it read before: BUG-560 (open: an arc-arc fillet is stored in the shapes form, so
  "already filleted" and the drag guard miss it) is KEPT, its row in 13b E.
- Callers: no function lost its last caller except as named: `ConstraintManager._getJointPairKey`, `_getShapePairKey`, `_hasConstraintType`,
  `_triangleCheck` (moved: constraint-forms.js / distance.js; their only callers were the pre-check's), creation-placement.js `lineAxisParallel`
  (moved into the H / V entries' placeAs), `#ui/input-manager.js showDimInput` (13a f). The constraint-manager import of `arcSweepMidpoint` moved
  to midpoint.js's own; creation-placement.js no longer imports `AXIS_SNAP_TARGETS` or `isPointLineDistance`.
- Tests: tests/constraint-registry-1056.test.js A (no panelLabel; the `placement` group's shape; `placement` a known facet), B (TASK 1068 block:
  every relation row names declared types and a form, each form and the entries' impossible through `_mathPreCheck`, the pre-check order,
  placementKey and the H / V placeAs, the fillet structure's reader: both forms, the line-arc form only (BUG-560), V's legs, the equal partner),
  C (13f). `constraint-registry-1056: 1199 checks passed (17 declared types: ...)`. tests/import-order-1063.test.js: `import-order-1063: 105 core
  modules each load first on its own` (the two new modules among them).

### 13b. Proof of no behaviour change (but the ruled label)

BEFORE (`.evidence/1068/old-tree`, a `git archive a5d50415` copy) and AFTER (the branch, b79907b4) by `.evidence/1068/run-oracles.sh` (local; the
1066 set plus NEW `probe-1068.mjs`), compared by `.evidence/1068/cmp.sh`: `compared 2327 files, 35 differ`, none a behaviour but the ruled label:
- 21 probe files: the label only. `Point on Line` -> `Point on line` in 20 facet dumps of the 1059 / 1060 probes (65 lines, their `"name"`) and
  `probe1068/L-names.json` (`"pointOnLine": "Point on Line"` -> `"Point on line"`). With that text replaced in the BEFORE files: `probe data files:
  947, differing after the label replace: 0`. Every save among them identical: `199` save files, `all save files md5-identical`.
- 7 node tests (construction-toggle-output, document-tabs, groups-exports-756, inch-fractions-728, online-tabs-775, pocket-clearing-745,
  save-as-local-759): a printed stack trace's path through the copy's folder; masked, identical, but inch-fractions-728 whose printed debug object
  carries a joint id (`activeStart: 'j633_T'` -> `'j497_T'`): the OLD tree run again alone prints `activeStart: 'j497_` twice (as the new one): the
  before run's counter under the 6-way parallel load, not this change.
- the two new modules counted: `import-order-1063: 103 core modules` -> `105`, `import-resolution: scanned 364 .js files` -> `366`,
  `analytics-client: 572 checks pass` -> `574`, `fusion-panel-881-node: ok (429 checks)` -> `431`, site-root-763 / site-closure each app +2 files
  (`sketchstudio: 327 files` -> `329`; `reaches 241 files` -> `243`); with the numbers masked, all identical.
- `x-parameters-batch.txt` `n=100 timings: 49 / 44 / N ms` -> `49 / 42 / N ms`: a measured time.

| oracle | before | after |
| --- | --- | --- |
| coverage matrix, every cell | `TOTAL 3744 cells: N/A=1516  NA-BUILD=163  NEW-6=1  PASS=2064` | the same line; the whole normalised output identical |
| tests/coverage-matrix.test.js, coverage-properties | `matrix: 3744 cells in 5.1s: N/A=1516 NA-BUILD=163 NEW-6=1 PASS=2064`, `coverage-properties: passed in 6.3s, 1 KNOWN findings pinned` | `matrix: 3744 cells in 4.9s: ...` the same counts, `coverage-properties: passed in 6.5s, 1 KNOWN findings pinned` |
| which-moves / graded / drawings | `which-moves: 315 cells, 289 same as Fusion, 26 KNOWN differences ...`, `which-moves-graded: 2438 cells, 2029 same as Fusion, 409 KNOWN differences in 131 classes, origin never moved ...`, `drawings: 954 comparison rows, 818 same, 136 KNOWN differences` | identical |
| every quick test file (682: the recipes, polygon, creation-placement-table (`18 keys equal the fit of 2187 recorded Fusion cells`), dimension-edit-who-moves, refusals-1052, the fillet / lock / break tests, dimension / dim-label / delete-dims / parameters / units / typed-size / angle / save-load node tests) | `quick files: 682, nonzero exits: 0` | the same; every output identical but the 14 above |

The FACETS through the real app: the 1056 .. 1066 probes (every dimension kind: aligned / horizontal / vertical, point-to-line, line-to-line,
radius, diameter, an angle in each quadrant and pick order; a driven one and its toggle; a value edit with an expression and a parameter; mm /
inch; label drags; a typed size from each tool; a dimension on an offset / pattern value; deletes; undo / redo; save / reload) and NEW
`.evidence/1068/probe-1068.mjs`:
- A the math pre-check: 34 existing sets x 10 fixed-joint variants x 69 new forms (`A-precheck.txt`, 23460 lines; every one of its 34 distinct
  reasons reached, among them `conflicts with Vertical` 100, `parallel line is Horizontal` 13, `lines are H and V (angle is 90°)` 160, `shapes have
  conflicting fixed dimensions (5.0 vs 6.0)` 10, `triangle inequality violated (3.0 + 3.0 < 12.0)` 10, `all joints are fixed and the point is not at
  the arc midpoint` 68), and canAddConstraint on 5 sets x 69 forms (`A-canadd.txt`);
- C placementKey and creationOperands of 50 forms of every type, each form CREATED through the ConstraintManager from one drawing (placement +
  solve: the geometry after, the notices; the H / V of one line placed as its axis parallel among them), editGiver of a circle's and an arc's
  radius, a point-to-line, pairs, a driven one, an angle, a missing shape, and of an offset made by the Offset TOOL (its save);
- E the fillet structure: a line-line, a line-arc and an ARC-ARC fillet (applyFillet), per case its save, the corner found again, "This corner is
  already filleted" at each rim joint, filletLines, isLiveFillet, equalFilletArcs, the lock rule (a leg's lock joints with V locked), a drag of a
  rim joint (the engine's drag guard), a break of the fillet arc (which piece keeps V). BUG-560's row, unchanged: `E-arc-arc.json` md5
  b272aa3d23fbaceae1ab3fe7b19007ac before and after, its `diagAtRims` `These curves already run tangent to each other: nothing to fillet` (the
  line-line and line-arc fillets: `This corner is already filleted`);
- D the coincidence readers on two pair records and on one 3-joint record (13d); L every type's notices' name and the Design panel rows.

| file | before md5 | after md5 |
| --- | --- | --- |
| probe1068/A-precheck.txt | cd4edd629113814bba787a20979af454 | cd4edd629113814bba787a20979af454 |
| probe1068/C-created.json | 8ba951244a1f5657f2334f89b3dd5189 | 8ba951244a1f5657f2334f89b3dd5189 |
| probe1068/C-offset-save.json | 4d7bc4e07399ea0037928fb28ac6b7a2 | 4d7bc4e07399ea0037928fb28ac6b7a2 |
| probe1068/E-arc-arc.json | b272aa3d23fbaceae1ab3fe7b19007ac | b272aa3d23fbaceae1ab3fe7b19007ac |
| probe1066/A-save.json | af29666f9db83f29963337237a93ad61 | af29666f9db83f29963337237a93ad61 |
| probe1065/kinds-save.json | c87bac9647fe517c3cc05a913fefe7d3 | c87bac9647fe517c3cc05a913fefe7d3 |
| probe1062/pattern-save.json | 33147c75f383596819df695ea5de1329 | 33147c75f383596819df695ea5de1329 |
| probe/dims-save.json | a26c5e276ec1d031d410b74d24ec7c14 | a26c5e276ec1d031d410b74d24ec7c14 |

The saves the OLD code wrote (the 227 documents of the eight probes), loaded by the new code and saved again (`.evidence/1068/reload-before-saves.mjs`):
`168/227 re-saved byte-identical`, and the old code (the same script in the `git archive` copy) gives the same 227 lines: the two logs identical (md5
ce870fc1c1eef33668b8383077b1f95e both); the 59 that re-save differently do so in the old code too (10b's reasons).

### 13c. The guard's KEEP list (counted with the guard's regex, `.evidence/1068/guard-scan-before.txt` at a5d50415 / `guard-scan-after.txt`)

All references 462 -> 420. Gone from the KEEP list: constants.js (CONSTRAINT_COLORS, 17 types), geometry.js (isCoincidentConstraint),
apps/sketchstudio/main.js (`__dimEditHandler`), lock-state.js (pointOnLine 1: the fillet reader). Shrunk: constraint-manager.js (parallel 6 -> 0,
perpendicular 6 -> 1, horizontal 12 -> 2, vertical 12 -> 2, coincident 2 -> 1, equal / midpoint / angle 1 -> 0, distance 6 -> 0: left the makers
addHorizontal / addVertical / addPerpendicular / addHorizontalOrVertical and the pre-check's fixed-by-a-coincident-chain walk, a coincidence reader
13d), creation-placement.js (parallel 3 -> 1, perpendicular 2 -> 1, collinear 2 -> 1, horizontal 4 -> 1, vertical 3 -> 1, coincident 4 -> 3, equal 1
-> 0, midpoint 5 -> 4, pointOnLine 4 -> 3, tangent 1 -> 0, symmetric 2 -> 1, offset 1 -> 0, distance 6 -> 3, angle 1 -> 0: left PLACE's group keys
and the hold classes), fillet.js (pointOnLine 2 -> 1, tangent 2 -> 0, equal 2 -> 1: left its makers and the corner cluster), break.js (pointOnLine
and tangent 1 -> 0), solver/engine.js (tangent 1 -> 0). New, each with its reason: constraint-relations.js (the table's rows name their two types:
parallel 6, perpendicular 4, horizontal 10, vertical 10, equal 1, angle 5, distance 1), fillet-structure.js (pointOnLine 2, tangent 2, equal 1),
horizontal-vertical.js parallel 1 (placeAs: the type it is placed as), distance.js 5 -> 8 (its impossible reading its own records).

### 13d. (d) The coincidence relation's readers: which reading each uses (not unified)

TASK 1073: no path stores a 3+ joint record any more (15a), so the two readings agree on every stored record; every reader below reads ONE
reader now, #core/coincident-clusters.js `coincidentClusters` (every joint of a record: 15b, each reader before / after). The table is the state
before task 1073.

TASK 1071: the ruling's probe (14d) found a path that stores a 3-joint record (the add path given a 3-joint request): not unified. (The status
heuristic's two rows below are gone with it: 14b.)

A coincident of 3+ joints is ADDED as pairs (the entry's `expand`), so the stored ones are pairs unless code pushes one into `state.constraints`
directly; the readers then disagree. `.evidence/1068/probe1068/D-coincidence.json` (the same on the old and the new code) on joints a, b, c:
two pair records {a, b}, {b, c} -> every reader below finds a, b, c; ONE record {a, b, c} -> `joints.js getCoincidentJoints(a)` `["a","b"]`,
`snap-detection findCoincidentCluster(a)` `["a","b"]`, while `fillet getCoincidentCluster(a)` `["a","b","c"]` and `loop-finder buildNodeMap` puts a and c
on one node.

| reader | what it reads | reading of a 3+ joint record |
| --- | --- | --- |
| solver/engine.js `_pack` (a cluster is one unknown) | `const [j1, j2] = c.joints` | first PAIR |
| joints.js `getCoincidentJoints` (read by shared-point, symmetric, creation-placement pointHold, the status heuristic's clusters, ...) | `const [j1, j2] = c.joints` | first PAIR |
| ui/snap-detection.js `findCoincidentCluster` | `const [j1, j2] = c.joints` | first PAIR |
| ui/svg-renderer.js the origin overlay (points coincident to the origin; the origin has a coincident) | `const [j1, j2]`; `c.joints[0] / [1]` | first PAIR |
| ui/input-handlers/selection-tools.js `showCoincidentGlyphsForCluster` | `cluster.has(c.joints[0]) && cluster.has(c.joints[1])` | first PAIR |
| shared-point.js `joinsAt` (the glue of a spot) | `spot.has(c.joints[0]) && spot.has(c.joints[1])`, spot from getCoincidentJoints | first PAIR (the record is returned whole) |
| loop-finder.js `buildNodeMap` (read by close-path, offset, profiles, ...) | union of joints[0] with each | EVERY joint |
| ui/svg-renderer.js the closed-shape clusters | union of joints[0] with each | EVERY joint |
| fillet.js `getCoincidentCluster` (the corner cluster) and applyFillet's internal coincidents (`every` in the cluster) | every joint | EVERY joint |
| close-path.js `passContext` (coincidents by joint) | every joint | EVERY joint |
| ui/profile-fill.js the profile cache's hash | every joint | EVERY joint |
| creation-placement.js the hold classes ('corner' / 'chain': `includes(id)` + any other), bodyOf's component partners, moverOf's partners | every joint | EVERY joint |
| constraint-manager.js `_mathPreCheck` isEffectivelyFixed (a fixed point through a coincident chain) | `includes(current)`, every other | EVERY joint |
| constraint-status.js the propagation (case COINCIDENT: `includes(currentId)`; the lock merge: `members = c.joints`) | every joint | EVERY joint |
| constraint-status.js the cluster DOF pass | seed `c.joints[0]`, then getCoincidentJoints | first PAIR (transitive) |

ONE cluster reader (`coincidentClusters(constraints)`) would change one group's reading of a 3+ joint record: a behaviour change, so NOT unified
here (the task's rule). For the advisor's ruling: which reading (pairs only, or every joint), and whether a 3+ joint record may exist at all
(today: only through a direct push; `expand` splits every added one).

### 13e. (b) The status heuristic: which, with evidence

TASK 1071: RETIRED after the advisor's ruling (14b); the line numbers below are those before it.

`analyzeConstraintStatus` (constraint-status.js, 939 lines) runs its per-type propagation (constraint-status.js: parallel 1, perpendicular 1,
collinear 1, horizontal 5, vertical 4, coincident 3, equal 1, midpoint 1, pointOnLine 2, tangent 3, distance 5 references), then OVERWRITES its own
answer with the engine's: section 5 of the function (`const truth = cachedFreedom(...)`: `fixedJoints.clear(); constrainedJoints.clear();
lockedAxisX.clear(); lockedAxisY.clear();` then each joint's `jointDOFs` = `truth.freedom`, the axis locks from `truth.freeX / freeY`, the shapes'
sets from those and `truth.radiusFree`, `dof: truth.nullity`). What the heuristic alone still produces: `radialLocked`, `radialConstraints` and
`dofSources` (provenance). Their readers (grep of packages, apps, scripts): ONLY `#ui/svg-renderer.js`'s DEBUG overlay (SHOW_DEBUG_OVERLAY, with
SHOW_FREEDOM / SHOW_HEALTH / AI_VISION): the joint labels' `src:` lines (`dofSources`, line 967), the radial-lock arc whisker and its anchor
(`radialLocked`, `dofSources`, lines 1064, 1165-1173), the freedom-direction fallback (`dofSources`, line 1110), the health residual matched
through the provenance (line 1257); tests: dof-sources, hybrid-propagation, radial-locked. So the engine's nullity answers every reader of the
DOF, the fixed / constrained sets and the axis locks; it does NOT answer the debug overlay's provenance and radial whiskers. RETIRING the
heuristic = dropping (or re-deriving from the engine) those debug-overlay features: a behaviour change of the debug overlay (and those three
tests), an owner / advisor call; declaring a `dofRule` family facet instead = moving ~800 lines of propagation into the entries: past this
batch's size rule. Not changed here: 2g, after the ruling (recommendation: retire the propagation, the debug overlay reading the engine's
freedom directions; its `src:` provenance is the one thing lost).

### 13f. KEEP after 2f, each with its reason (the guard's C list)

- the entries' own modules (their type, record, own-record readers; TASK 1068: H / V placeAs names the parallel it is placed as; distance.js its
  impossible), the relations table (constraint-relations.js), the fillet structure's one reader (fillet-structure.js).
- makers and the TOOLS / inference (shapes, slot, templates, mirror, snap-constraints, sketch-canvas's seed, break's collinear, close-path's
  coincident, fillet's V holds / equal / radius dimension, the typed sizes, tool-ops, the constraint / line / arc / pattern tools, design-hints,
  the renderer's tool previews, ConstraintManager addHorizontal / addVertical / addPerpendicular / addHorizontalOrVertical).
- creation-placement.js: PLACE (keyed by the fitted GROUP: its keys parallel, perpendicular, collinear, pointOnLine, midpoint, symmetric are
  group names) and creation-placement-table.js (FITTED); the hold classes (hv, centred, the coincident partners, the points a body carries, a
  radius dimension holding its circle) and the giving-way solve's temporary radius distances (a maker): the classifier's rules, 2g (a
  `holdClass` facet is its own design: the classes are the fitted table's vocabulary).
- the coincidence relation's readers (13d): an owner / advisor ruling first.
- the status heuristic (constraint-status.js) and the debug overlay's freedom direction / radial whisker (svg-renderer.js): 13e, a ruling first.
- the Dimension TOOL's reads, the template PREVIEW's dimensions (2e rows: an owner ruling), the snap kind 'midpoint', apps/shaper cut-plan's
  'offset' (not the type), the Design panel's ORDER slots.

### 13g. What is left: 2g

TASK 1071 (section 14): (b) DONE (14b), (d) STOPPED after its probe (14d), `showDimInput` removed (14e); what is left: 14g.

- (b) the status heuristic: retire it (or a `dofRule` facet) after the ruling of 13e.
- (d) ONE coincidence-cluster reader after the ruling of 13d.
- the hold classes of creation placement as a facet (13f), if wanted.
- carried from 2e (12d): the Dimension tool's two "already has one" tests (the advisor's Fusion measurement), one dimension drawing for the
  canvas and the template preview (an owner ruling).
- reported (section 6, 7c): the glyph anchors that differ only in edge cases (an owner ruling), BUG-560 (its own task).

## 14. Phase 2, batch 2g (task 1071)

The advisor's rulings on 13d and 13e: (b) RETIRE the status heuristic, the debug overlay reading the engine's answer; (d) ONE coincidence-cluster
reader ONLY IF no path can store a coincident of 3+ joints (first a probe of every path; any path that can: STOP after the probe, the readers
unchanged); (e) remove the callerless `#ui/input-manager.js showDimInput` re-export. Not in this batch (owner rulings first): the hold classes, the
2e rulings (12d), the glyph anchors (section 6).

### 14d. (d) The probe: a path CAN store a coincident of 3+ joints (the add path given 3 joints): STOPPED, the readers NOT unified

TASK 1073: no path can now (15a): the entry's `expand` moved from `addObjectWith` to the one store step (`storeConstraint`); the probe's three
add rows below store 2 pairs each (`.evidence/1073/probe-1071-after.txt`), its KNOWN list is empty.

`tests/coincident-pairs-1071-node.test.js` tries every path that can put a coincident into `state.constraints`, through the code the app runs, and
prints per path how many coincidents it stored and how many name 3+ joints (`.evidence/1071/probe-d.txt`, verbatim):

```
add: the Coincident tool (ConstraintManager, two picks twice): 2 coincident(s), 0 of 3+ joints
add: ConstraintManager.createConstraint given 3 joints (no caller does): 1 coincident(s), 1 of 3+ joints e.g. {"type":"coincident","joints":["j7_1795998670289","j8_1795998670289","j9_1795998670289"]}
add: constraints.addConstraint given 3 joints (no caller does): 1 coincident(s), 1 of 3+ joints e.g. {"type":"coincident","joints":["j13_1795998670289","j14_1795998670289","j15_1795998670289"]}
add: constraints.addConstraintObject given 3 joints (expand): 2 coincident(s), 0 of 3+ joints
add: tool-ops constrain given 3 joints (a template recipe): 1 coincident(s), 1 of 3+ joints e.g. {"type":"coincident","joints":["j25_1795998670289","j26_1795998670289","j27_1795998670289"]}
add: the snap (glue, twice): 2 coincident(s), 0 of 3+ joints
load: deserializeDocument, a version 1 document holding a 3-joint record: 2 coincident(s), 0 of 3+ joints
load: deserializeDocument, a version 2 document holding a 3-joint record: 2 coincident(s), 0 of 3+ joints
load: deserializeDocument, a version 3 document holding a 3-joint record: 2 coincident(s), 0 of 3+ joints
load: a 3-joint record with its joints as objects: 2 coincident(s), 0 of 3+ joints
load: a project file (.sketch.json) holding a 3-joint record: 2 coincident(s), 0 of 3+ joints
load: the empty document (the Fusion bridge, a new design): 0 coincident(s), 0 of 3+ joints
paste: a clipboard document holding a 3-joint record: 2 coincident(s), 0 of 3+ joints
undo: _restoreSnapshot of a snapshot holding a 3-joint record: 2 coincident(s), 0 of 3+ joints
undo / redo: two coincidents undone and redone: 2 coincident(s), 0 of 3+ joints
undo: cancelUndoGroup back to a snapshot holding a 3-joint record: 2 coincident(s), 0 of 3+ joints
templates: the 24 templates' saved documents: 85 coincident(s), 0 of 3+ joints
templates: the 24 templates loaded: 85 coincident(s), 0 of 3+ joints
import: an SVG and every tests/fixtures/dxf file landed: 0 coincident(s), 0 of 3+ joints
merge: joints.js mergeJoints of a chain a-b, b-c (c into a): 2 coincident(s), 0 of 3+ joints
merge: the engine store mergeJoints: 2 coincident(s), 0 of 3+ joints
merge: a drawing tool's shared point (SNAP_JOIN.DRAW): 0 coincident(s), 0 of 3+ joints
merge: Close path (its coincident join): 0 coincident(s), 0 of 3+ joints
merge: a fillet at a three-curve coincident corner (filleted): 0 coincident(s), 0 of 3+ joints
merge: a mirror of a three-curve coincident corner (mirrored): 2 coincident(s), 0 of 3+ joints
fixtures: every coincident record stored in the 70 JSON files of tests/fixtures: 251 coincident(s), 0 of 3+ joints
```

- Every DATA path stores pairs: a load (each document version, the project file, the object form of a joint id; the Fusion bridge and a new
  design open the empty document: every document goes through `deserializeDocument` -> `restoreConstraintObject`), a paste, an undo / redo /
  cancelled group (`_restoreSnapshot` / `cancelUndoGroup` -> `restoreConstraintObject`), a mirror (`addConstraintObject`): the entry's `expand`
  splits a 3+ joint record into the pairs (first, each other one). The templates draw with the tools (85 pairs). The SVG / DXF / Fusion imports
  land static geometry through `landImportedGeometry` (an arc's structural equal only). The merges rewrite a joint id in place (the count stays).
  No saved fixture holds one.
- The ADD path does NOT: `ConstraintManager.createConstraint(state, 'coincident', { joints: [a, b, c] })` (every tool's path; `tool-ops constrain`
  calls it) and `constraints.addConstraint` store the request whole (`validate` takes 2+ joints, `record` keeps every id; only `addObjectWith`,
  the object form, reads `expand`). No caller makes such a request today (every coincident maker passes two joints: constraint-tools.js:316
  `{ joints: [first.id, hitJoint.id] }`, snap-constraints.js:137 / 140 `{ joints: [jointId, targetId] }`, templates.js:129 `{ joints: [a, b] }`,
  sketch-canvas.js:48 / 65), so no drawing holds one; but the path can store one (the ruling's STOP: the readers of 13d are unchanged).
- To unify the readers after a ruling: the add path guarantees pairs first (e.g. the expansion moved from `addObjectWith` to the one store step
  every path reaches, or the entry's `validate` / `record` refusing 3+ joints), then the test's KNOWN list empties and the readers of 13d move onto
  one `coincidentClusters(constraints)`.

### 14e. (e) The callerless `#ui/input-manager.js showDimInput` re-export: REMOVED

Its importers before the removal (grep of packages, apps, tests, scripts for `showDimInput`): the re-export itself (`packages/ui/input-manager.js:1529
export const showDimInput = showEditInput;` and its comment line 1528), `packages/ui/input-handlers/dimension-input.js:20` (its OWN `showDimInput`, a
different function), `tests/dimension-inline-edit.test.js:2` (imports dimension-input.js's, not this one), `packages/ui/numeric-input-manager.js:519`
(a comment). No importer of input-manager.js's (named, namespace or dynamic import: none). Removed with the re-export: input-manager.js's import of
`showEditInput` (its one reader was the re-export); `showEditInput` keeps its readers (dimension-input.js, dimension-tool.js, selection-tools.js).

### 14b. (b) The status heuristic: RETIRED; the status and the debug overlay read the engine

13e re-checked before the change (grep of packages, apps, scripts, tests for `radialLocked|dofSources|radialConstraints`, at b99893a7): the readers
of the heuristic's own outputs were `packages/ui/svg-renderer.js` (the destructure, line 515; the debug overlay's `src:` label lines 967, radial
whisker 1064 / 1165-1173, freedom-direction fallback 1110, health residual 1257) and the tests dof-sources, hybrid-propagation, radial-locked; no
other reader. Its LEFTOVERS in the answer the engine overwrote (measured, not in 13e): `constrainedShapes` was NOT cleared by section 5 (a line
with one joint the heuristic held kept a place in it) and `jointDOFs` kept the ids it set that are no joint (an axis reference's own joints).
`constrainedShapes`' readers: the renderer's destructure only (unused there: one comment), the tests/audits kits (dimension-audit-1003,
solver-ux-audit-1000, undo-audit-1057), bezier-fixed-ends-b20b, group-blocks-752. No user-visible reader.

- `#core/constraint-status.js analyzeConstraintStatus` (939 -> 79 lines): the engine's answer only, read as before (`cachedFreedom` ->
  `NewtonSolver.jointFreedom`): `jointDOFs`, `fixedJoints`, `constrainedJoints`, `lockedAxisX` / `lockedAxisY`, `fixedShapes`, `constrainedShapes`,
  `dof` (the nullity), and NEW `freedomDir` (joint -> { x, y }: the one direction a joint of freedom 1 moves along). Gone: the per-type propagation
  (getHVBetweenJoints, the BFS over every type, the shape / cluster passes, its silent catches) and its outputs `radialLocked`,
  `radialConstraints`, `dofSources`. Its imports of CONSTRAINT_TYPES and getCoincidentJoints went with it (getCoincidentJoints keeps its readers:
  creation-placement, mirror, pattern, shared-point).
- `#core/solver/engine.js jointFreedom` also returns `dir` (joint -> [x, y]: reachableDirections' unit vector of a rank-1 joint, already computed
  there; nothing else changed).
- `#ui/svg-renderer.js` the debug overlay (SHOW_DEBUG_OVERLAY; its whiskers with SHOW_FREEDOM, its residual with SHOW_HEALTH / AI_VISION): a joint
  of freedom 1 has its two whiskers along `freedomDir` (was: an axis lock, else a point-on-line's / collinear's line, else the provenance), a free
  joint an X and a Y whisker (unchanged), a fixed one none (unchanged); the label has no `src:` lines; the residual line matches a failing
  constraint by what it BINDS (`constraintTargets`: its joints and the points of its curves; was: the provenance's ids).

BEHAVIOUR CHANGES (the debug overlay only; nothing outside it):
- an H / V line's free end: its whiskers run ALONG the free axis (the old overlay drew them across it: it read `lockedAxisX` as the direction of
  motion, the locked axis);
- a point a distance / a radius holds about a fixed point: two straight whiskers along the circle's tangent at the point, no arc whisker (the old
  arc was centred on the ANCHOR with its radius clamped to 10-40 px, so it was drawn beside the anchor, not at the point: the screenshots below);
- no `src:` (provenance) lines under a joint's label (the one thing the engine does not answer: which constraint took the freedom);
- the `res:` line shows on every point a failing constraint binds (was: only where the provenance named it: the free end, never the fixed end).
- the status outside the overlay: `constrainedShapes` loses the heuristic's extras (it is the engine's: the same set as fixedShapes); no reader
  shows it. Measured on 44 states (every tests/fixtures document, the 24 templates, 6 held scenes) on the old tree (`git archive` of b99893a7) and
  the branch by `.evidence/1071/status-corpus.mjs`, compared by `cmp-status.cjs` (the ids' time stamps masked, lists as sets):
  `status records: 88, identical: 87, differing fields: 1` / `scene:line-from-origin constrainedShapes: before ["L"] after []`: `dof`, the fixed /
  constrained joints, `fixedShapes`, the axis locks and every joint's `jointDOFs` (what the Design panel, the colours and the drag mask read) are
  identical.

Proof (`.evidence/1071`): `overlay-before.txt` / `overlay-after.txt` (the overlay's labels and whiskers in 7 scenes, the old tree / the branch,
`overlay-dump.mjs`), e.g. `h-line-from-origin` whiskers `["30,2,30,12","30,-2,30,-12"]` -> `["32,0,42,0","28,0,18,0"]`, `distance-anchor` arcs
`["M 38.637 -10.353 A 40 40 0 0 1 38.637 10.353"]` -> whiskers `["100,2,100,12","100,-2,100,-12"]`. LIVE (headless Edge, the real Shaper Design
canvas, `overlay-live.mjs`, the whiskers drawn 2 px wide to be seen): `overlay-before.png` (md5 d53148ccea08dfade7862c2208891c9f: `src:` lines, the
arc beside A, P's whisker vertical) and `overlay-after.png` (md5 6b5ad1d0f51ac733b99408392482db6b: B's two whiskers vertical at B, P's along the
line, F's X / Y, no `src:`); the page's own count: before `"whiskers":4,"arcs":1`, after `"whiskers":6,"arcs":0`.

Tests: NEW tests/status-engine-1071-node.test.js (17 checks; fail-first: on the old tree `AssertionError [ERR_ASSERTION]: A: no heuristic output
(radialLocked, radialConstraints, dofSources)`; its H / V whisker checks are the old overlay's inverted direction). Retired with the heuristic:
tests/dof-sources.test.js (the provenance) and tests/debug-arc-whisker.test.js (the arc whisker's radius / angles). Changed to the engine's answer:
radial-locked (radialLocked -> the tangent `freedomDir`), hybrid-propagation (its radial-constraint counts dropped; the engine's d0 and axis lock
kept), debug-whisker-suppression B, whisker-screen-scale and debug-whisker-stroke-tunable (their arc part -> the d1 whisker). The guard's KEEP
list (tests/constraint-registry-1056.test.js): constraint-status.js's rows gone (parallel 1, perpendicular 1, collinear 1, horizontal 5, vertical 4,
coincident 3, equal 1, midpoint 1, pointOnLine 2, tangent 3, distance 5), svg-renderer.js collinear 6 -> 4, pointOnLine 3 -> 1, distance 1 -> 0:
`constraint-registry-1056: 1175 checks passed` (was 1199).

Found on the way, not fixed (reported): `#core/joints.js computeTrueVertexSet` caches its answer per shapes ARRAY (a WeakMap keyed by the array the
app mutates in place), so the overlay's `(V)` / `(I)` marks keep the first frame's answer after a shape is added (overlay-after.png: `j_origin (I)`,
`P (I)` though the line LH ends there; overlay-before.png has `(V)`: its first frame came after the line, timing); the `DEBUG_LABEL_PER_SRC_GAP`
setting (svg-renderer.js `labelPerSrcGap`) was already read by nothing, and there is no `src:` line left to space.

### 14g. What is left after 2g

- (d) ONE coincidence-cluster reader: after the add path guarantees pairs (14d) and a ruling. TASK 1073: DONE (15a, 15b).
- not in this batch (owner rulings first): the hold classes of creation placement (13f), the 2e rulings (12d), the glyph anchors (section 6);
  BUG-560 (its own task).

## 15. Phase 2, batch 2g (d): ONE coincidence-cluster reader (task 1073)

The advisor's ruling: step 1, the pairs guaranteed at the ONE store step every add path reaches; then step 2, ONE reader
`coincidentClusters(constraints)`.

### 15a. Step 1: the pairs guaranteed at the one store step

Every path that puts a constraint into `state.constraints` through #core/constraints.js reaches ONE function, `storeConstraint(state, type,
params, add)` (new): `addConstraint` (so `ConstraintManager.createConstraint`, which every tool calls, and `tool-ops constrain`, which calls it),
`addConstraintObject` (a mirror, a paste) and `restoreConstraintObject` (a load, an undo / redo). It applies the entry's `expand` there, once, on
the joints read as ids (`jointIdList`, pushConstraint's own reading moved verbatim into a function both read: a Set, a Map's keys, {id} objects),
then stores each part through `add`: a NEW one (`addNewConstraint`, the old body of `addConstraint`: the preview refusal, the duplicate test
and the default placement, per part, as addConstraintObject did) or a restore (`pushConstraint`, unchanged: validate, name, push). The
expansion in `addObjectWith` is gone (no copy). Before / after (`tests/coincident-store-1073-node.test.js`, fail-first:
`.evidence/1073/step1-failfirst.txt` / `step1-after.txt`): ConstraintManager.createConstraint, tool-ops constrain and constraints.addConstraint
(the joints as an array, a Set, {id} objects) stored a 3-joint request as ONE record; now each stores the pairs (a, b), (a, c), like
addConstraintObject and restoreConstraintObject already did. `tests/coincident-pairs-1071-node.test.js`: its 3 KNOWN rows pass (KNOWN is empty).

Unchanged: every request of two joints and every other type (`expand` returns null: the request goes to `add` as given, as before). The
ConstraintManager's own checks still read the whole REQUEST before the store (its duplicate test, the math pre-check and the sandbox's temporary
record): unchanged, and no caller makes a 3-joint request (every coincident maker passes two joints: constraint-tools.js:316, snap-constraints.js:137
/ 140, templates.js:129, sketch-canvas.js:48 / 65). Behaviour change for users: none.

### 15b. Step 2: ONE reader, `coincidentClusters(constraints)`

#core/coincident-clusters.js (new, a leaf: it imports only constants.js) reads the coincidence relation of any list of records: a record links its
FIRST joint with EACH OTHER one (the entry's `expand`; with pairs guaranteed, one link per record, its two joints: every joint of a record and
its first pair are the same reading). It answers, from that one walk of the records: `links` ([a, b, record], in record order), `partnersOf(j)`
(the joints linked to j directly, in link order), `clusterOf(j)` (j's cluster, j first, in the order the links are swept: getCoincidentJoints'
old order, which the engine's anchor rule reads) and `leaderOf(j)` (one leader per cluster: the links joined in order, the leader of a link's
first joint leading; the renderer's old union rule). A reader that needs another shape derives it from these; none walks the constraints for
coincidents any more.

The readers (re-checked by grep of packages, apps and scripts for `COINCIDENT` / `'coincident'` at ad6ea3b1; constraint-status.js has none
since task 1071), before (c128d15f) -> after:

| reader | before | after | what it derives |
| --- | --- | --- | --- |
| solver/engine.js `_pack` (a cluster is one unknown) | 173-175: `for (const c of this.constraints) if (c.type === 'coincident' && c.joints) { const [j1, j2] = c.joints` | 175: `for (const [j1, j2] of coincidentClusters(this.constraints).links)` | the links, in order (its block rule: two components of different blocks are not merged, an order-dependent union) |
| joints.js `getCoincidentJoints` | 79-104: its own sweep, `const [j1, j2] = c.joints` | 82: `coincidentClusters(constraints).clusterOf(jointId)` | the cluster (its callers unchanged: the engine's anchor and drag cluster, creation placement's pointHold / solveGivingWay, mirror, pattern, symmetric, transform) |
| ui/snap-detection.js `findCoincidentCluster` | 24-38: a second copy of that sweep | 26: `clusterOf(jointId)` | the cluster (its callers unchanged: constraint-tools, selection-tools, input-manager) |
| loop-finder.js `buildNodeMap` | 24-37: its own union-find over every joint | 26: `leaderOf` | the leader, then the min joint id per cluster (as before) |
| ui/svg-renderer.js the closed-shape clusters | 616-641: its own union-find over every joint | 618-619: `leaderOf` | the leader, its members and their mean position |
| ui/svg-renderer.js the origin's coincident points, `originHasCoincident` | 1315-1322 `const [j1, j2]`; 1328-1333 `c.joints[0] / [1]` | 1295, 1301: `partnersOf('j_origin')` | the origin's direct partners |
| ui/input-handlers/selection-tools.js `showCoincidentGlyphsForCluster` | 49-56: `cluster.has(c.joints[0]) && cluster.has(c.joints[1])` | 52: the links with both joints in the cluster | the records to show |
| shared-point.js `joinsAt` | 143 spot = getCoincidentJoints; 145 glue `spot.has(c.joints[0]) && spot.has(c.joints[1])` | 142-145: `clusterOf` + the links in the spot | the spot and its glue records |
| fillet.js `getCoincidentCluster` (the corner cluster) | 58-74: its own pass over the records (every joint), then the same-spot joints, in turn | 61, 67-75: one pass over the links, then the same-spot joints, in turn (the same growth order; `clusterOf` of each member gave the same SET in another order on one state, so it was not used: below) | the corner cluster |
| fillet.js `applyFillet`'s internal coincidents | 534-539: `c.joints.every(j => cluster.has(j))` | 533-535: a record every link of which is in the cluster | the records to remove |
| close-path.js `passContext` (the coincidents by joint) | 100-104: every joint of each record | 102: each link's two joints, each record once per joint | a map joint -> records |
| ui/profile-fill.js `geometrySignature` (the profile cache's hash) | 26-28: every joint of each record | 27: each link's two joints | the hash |
| creation-placement.js `shapeClass` 'attached' | 77-78: `c.joints.includes(id) && c.joints.some(o => ...)` | 76, 79: `partnersOf(id).some(o => ...)` | the direct partners |
| creation-placement.js `bodyOf` (mode 'component') | 96, 111: `c.joints.includes(j)`, each other joint | 97, 112: `partnersOf(j)` | the direct partners |
| creation-placement.js `moverOf` (the coincident partners outside the body) | 147: its own BFS over the records | 144, 149: the same BFS over `partnersOf` | a BFS that stops at the body's joints |
| constraint-manager.js `_mathPreCheck` isEffectivelyFixed | 602-620: its own BFS over the records | 604-621: the same BFS over `partnersOf` (the reader read once per pre-check) | is a fixed joint reachable |

KEPT (not a reader of the relation): snap-constraints.js:141 (the snap's maker deletes the coincident it has just made before it merges the two
points: a lookup of its own record by its two joints); the makers (close-path's view of the join, templates, sketch-canvas, the constraint
tool, the renderer's tool preview). Guard (tests/constraint-registry-1056.test.js KEEP): the coincident rows of engine.js, joints.js,
loop-finder.js, fillet.js, shared-point.js, profile-fill.js, snap-detection.js, selection-tools.js, constraint-manager.js and creation-placement.js
go (0 references each: `.evidence/1073/guard-scan.txt`); close-path.js 3 -> 2 (the maker), svg-renderer.js 9 -> 6 (the tools / previews); new
row coincident-clusters.js 1 (the reader). `constraint-registry-1056: 1157 checks passed` (1175 before: the rows gone).

No function lost its last caller: every function changed keeps its callers (grep of packages, apps, tests, scripts); the renderer's local
`clusterParent` / `unionCluster` and shared-point.js's imports of getCoincidentJoints and CONSTRAINT_TYPES (their only reader was joinsAt) went.

Proof of no behaviour change (`.evidence/1073/corpus.mjs`, the method of task 1071 widened): every reader's output on 181 states (every loadable
tests/fixtures document: 150, the legacy-angles file's documents included; the 24 templates; 7 held scenes: a three-curve corner, points
coincident to the origin, a square glued by coincidents, a chain to fixed points, an open chain with a near-closed end, two rigid groups chained
by coincidents, a saved 3-joint record) on the old tree (`git archive c128d15f`) and the branch, ids made deterministic (a fixed clock),
compared by `.evidence/1073/cmp.cjs`. Read per state: getCoincidentJoints and the snap cluster of every joint (ORDERED), the fillet's corner
cluster (as a set and ordered), findCornerAtJoint, diagnoseNoFillet, buildNodeMap, findLoops, joinsAt, planClosePaths, geometrySignature and
profileFillLoops, holdClass of every joint and shape, the math pre-check of a coincident and an H on joint pairs, placeForCreation and the
ConstraintManager add of candidate coincidents / a parallel / a perpendicular (every joint's position after), applyFillet at each coincident
corner, the engine's freedom, a solve and a drag of each coincident joint, and in the app's own page in Node (tests/helpers/node-app.js) the
rendered SVG, a hover and a click on each coincident point (the SVG and the glyphs the click shows). Result (`.evidence/1073/cmp-old-vs-step2.txt`): `records: 4354 before, 4354 after; identical: 4354; differing / missing: 0` / `states: 181; readers: 25` (step 1 alone: the same line, `cmp-old-vs-step1.txt`). A first branch run (the fillet's corner cluster as `clusterOf` of each member, `cmp-old-vs-step2-run1.txt`) differed in ONE record: `DIFFERS: fixture:drag/owner-two-arcs-575.json | fillet getCoincidentCluster (ordered)`, the same set in another order (`old ["j_origin","j18_T","j1_T","j7_T","j17_T"]`, `new ["j_origin","j18_T","j17_T","j1_T","j7_T"]`, `diff-fillet-order.txt`); the cluster now grows as before (one pass over the links, then the same-spot joints) and the run above is identical.

A record of 3+ joints in a list made by hand (none can be stored): every reader reads every joint now (before, engine.js, joints.js, the
snap, the origin overlay, selection-tools and joinsAt read its first pair): `.evidence/1073/reading.mjs` on `[{ coincident, joints: [x, y, z] }]`:
old tree `getCoincidentJoints(z): ["z"] | findCoincidentCluster(z): ["z"]`, branch `getCoincidentJoints(z): ["z","x","y"] |
findCoincidentCluster(z): ["z","x","y"]`. The one place that can still hold such a list is the ConstraintManager's sandbox record of a 3-joint
REQUEST (no caller makes one; its store is pairs, 15a). Behaviour change for users: none.

Tests: tests/coincident-store-1073-node.test.js (step 1, fail-first; step 2: the reader's links, partners, cluster order and leader, and
getCoincidentJoints, the snap cluster, the fillet's corner cluster and the loop finder reading every joint of a hand-made 3-joint record).
