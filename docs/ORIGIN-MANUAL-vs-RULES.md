# Shaper's official docs vs our Origin rule table

Task 1093, 2026-12-01. Compares every rule in [packages/core/origin-rules.js](../packages/core/origin-rules.js) (its index:
[ORIGIN-RULES.md](ORIGIN-RULES.md)) with what Shaper's OFFICIAL help pages say, as collected in
[ORIGIN-MANUAL.md](ORIGIN-MANUAL.md) (source tags S1 to S54 are defined there; every page read 2026-12-01).

**This file reports; it changes nothing.** No rule, no code was edited. The advisor decides what to do with each
disagreement; the owner may measure on the machine.

Verdicts: **agree** = the docs say the same; **disagree** = the docs say something different; **partly** = part agrees, part
is not covered or differs; **not covered** = the docs say nothing (the rule stands on its own evidence, e.g. the owner's
measurement).

## Summary

- 24 rules. Agree: 7. Partly: 5. Disagree: 1 (`datum-triangle`). Not covered: 11.
- The `assumed` items: the one assumed rule, `partial-export-frame-guide`, is **not covered** (docs silent; stays assumed); the
  assumed form `origin.forms.geomDecimals` (0.0001 mm) is **not covered**; the assumed form `studio.forms.guide.markFill`
  (`none`) is **confirmed** by the official style guide ("blue fill or blue stroke"); the assumed mm / cm half of
  `studio-param-format` is **not covered**.
- The findings that matter most for the owner:
  1. **The datum triangle's legs are the wrong way round by default** (rule `datum-triangle`, form `origin.forms.datum`): Shaper
     says the SHORTER leg is X and the LONGER leg is Y [S32]; our default is X leg 20 mm, Y leg 10 mm (X longer). The
     exporter's own comment says "short leg = X, long leg = Y", so the code contradicts itself. Latent: the datum is OFF by
     default and no app UI turns it on (only tests do), so no user file carries it today.
  2. **Offset and bit diameter in the file.** Studio's Cut Plan says offsets "are not carried" and "Bit Diameter is not
     encoded into the design" [S39].
     - Bit diameter: **OWNER OBSERVATION (2026-12-01): "bit diameter does travel to the machine"** (the owner uses the Origin). This is the opposite of S39. Likely reconciliation (unverified): S39 describes Studio's Cut Plan bit setting (a preview), not the SVG's `shaper:toolDia` attribute, which the Origin may read on import.
     - Offset: whether the file's `shaper:cutOffset` reaches the Origin, and its SIGN, is PENDING OWNER CHECK. On the tool
       "Positive offsets ... go inside of the design" [S4]; our hint says a positive offset moves the cut toward the waste
       side, "a part comes out bigger" (for an Outside cut that is the opposite of Shaper's sign).
  3. **Encoded depth is applied by itself only with AutoPass.** Without AutoPass the Origin shows the path's depth but cuts at
     the tool's depth until the user presses Transfer [S25]; with AutoPass on, the cut depth follows each path's encoded
     depth [S12]. Rules that say "the Origin reads shaper:cutDepth" are true only in that sense.
  4. **The pocket keep-back of 1/4 bit is documented, but Napa 7.0.2.0 (Dec 2025) says "Modified standard pocketing offset
     calculation"** without saying how [S42]. Worth one measurement on the current software.

## Rule by rule

| Rule id | Our status | What the official docs say | Verdict | Source |
|---|---|---|---|---|
| `shaper-namespace` | documented | The `<svg>` header declares `xmlns:shaper="http://www.shapertools.com/namespaces/shaper"` before using `shaper:cutDepth`. The consequence "without it every shaper:* attribute is ignored" is not stated. | agree (consequence not covered) | [S3] |
| `per-element-attributes` | measured | The only example puts `shaper:cutDepth` on the shape itself (a `<rect>`). Attributes on a parent `<g>` are not mentioned. | not covered (owner's measurement stands) | [S3] |
| `cut-type-encoding` | measured | Style guide: interior = white fill + black stroke; exterior = black fill + **black stroke**; on line = grey stroke; pocket = grey fill; guide = blue fill **or** blue stroke. Sampled swatches: `#FFFFFF`, `#000000`, `#7F7F7F`, `#0068FF`, the same values as our CUT_TYPES. Any grey with R = G = B works. One detail differs: our exterior (and Contour) writes `stroke="none"`; the guide shows a black stroke. Our measured Studio exports also write stroke none, so this is probably harmless (stroke width does not matter [S2]), but it is not what the guide shows. The start mark (guide, `fill="none"`, blue stroke) is allowed by "or blue stroke". | agree (exterior stroke detail flagged) | [S2] image, [S47] |
| `tool-dia-present` | measured, warn | Studio: "Bit Diameter is not encoded into the design"; the bit is chosen on the Origin before cutting. The SVG page documents only `cutDepth`. **OWNER OBSERVATION (2026-12-01): "bit diameter does travel to the machine"** (the owner uses the Origin). This is the opposite of S39. Likely reconciliation (unverified): S39 describes Studio's Cut Plan bit setting (a preview), not the SVG's `shaper:toolDia` attribute, which the Origin may read on import. | partly (docs say no effect; the owner observed it does travel: the owner's observation supports the rule) | [S39], [S3], owner 2026-12-01 |
| `param-unit-suffix` | measured | Examples `0.25in` and `6.35mm` (no space). `cm` is not mentioned. | agree (`cm` not covered) | [S3] |
| `studio-param-format` | measured | Nothing on Studio's number format. | not covered | none |
| `shaper-attr-order` | measured | Nothing on attribute order. | not covered | none |
| `compound-path-winding` | measured | Nothing on fill rule, holes or winding. (Shaper's only advice for vanishing shapes: encode as On line, cutter .001 in, offset 0.) | not covered | [S51] |
| `page-viewbox-mm` | measured | SVGs must be "saved in real world units (inches, mm, etc.)": mm is fine but not required (inches is also fine). Nothing on the viewBox holding every element. | partly (mm allowed, not required; the rest not covered) | [S48] |
| `partial-export-page` | documented | Nine anchor points, snapping to a grid; the pages do NOT say which box the points lie on (page or drawn extent). The rule's cited help articles do not support "the files line up when placed with the same anchor" by themselves. | not covered (status `documented` is stronger than the docs) | [S30], [S31] |
| `partial-export-frame-guide` | **assumed** | Same as above: the anchor box is undocumented. A guide is "uncuttable", so a frame guide can never be cut by accident. | not covered (stays assumed) | [S30], [S1] |
| `online-open-vs-closed` | measured | Open paths can only be Guide or On line. "Open paths are also now supported with AutoPass" (Larkspur 5.1.3.0, Nov 2024). The direction on each pass (reverse vs repeat) is not documented. Depth: with AutoPass the cut depth follows the encoded depth; without it the user transfers it. | partly (open / AutoPass agree; reversal not covered) | [S2], [S42], [S12], [S25] |
| `lead-in-opens-path` | measured | Nothing on lead-ins. | not covered | none |
| `tangent-circle-closed-loop` | measured | Nothing. | not covered | none |
| `online-no-machine-offset` | measured | "offsets are not an option when making an On Line cut"; On line and Guide "cannot be offset". | agree | [S1], [S4] |
| `placed-file-one-object` | measured | Place screen: move the tool, Scale, Rotate, Anchor, Position (needs a Grid), Snap, then Place. No explode or per-group remove is mentioned. | agree | [S29], [S31] |
| `remove-whole-design` | documented | Remove on a design from a file with several objects removes all of them. | agree | [S28] |
| `crossing-paths-one-object` | measured (Studio) | Nothing on how Studio splits crossing paths. | not covered | none |
| `inside-outside-from-area` | measured (Studio) | Only that "a closed shape is required for Origin to identify 'inside' and 'outside'". | not covered (consistent) | [S2] |
| `guide-never-cut` | documented | "A Guide line is uncuttable"; guides are selected last in Cut mode (Humboldt). Nothing on writing the Stock first. | partly (never cut: agree; Stock first: not covered) | [S1], [S42] |
| `studio-object-encoding` | measured (Studio) | Nothing on Studio's SVG structure. | not covered | none |
| `pocket-auto-offset` | documented | "now equal to 1/4th of the specified cutter diameter" (1/6 before Napa); finish the wall with an Inside cut at the pocket's depth. BUT Napa 7.0.2.0: "Modified standard pocketing offset calculation" (no detail). "The user's offset adds to it": not stated; and an offset written in the file does not reach the Origin [S39], so only an offset typed on the tool can add to it. | partly (1/4 agrees; the 2025 change and "the user's offset" are open) | [S5], [S42], [S39] |
| `online-offset-centred` | measured | On line cannot be offset on the tool; Studio's offsets are preview only, not carried to the Origin. | agree | [S1], [S4], [S39] |
| `datum-triangle` | documented | A Custom Anchor is "a red right-angled triangle"; "The right angle vertex defines the location of the anchor point"; **the shorter leg sets X, the longer leg sets Y**; axes align to the Grid (or the screen with no Grid); one custom anchor per object. No hex for the red. Our form: `legX: 20, legY: 10`, i.e. the X leg is the LONGER one, and the exporter draws `points="0,0 legX,0 0,legY"`. | **disagree** (leg lengths swapped; the rest agrees) | [S32], [S33] |

### The target capabilities (`origin.caps`) and forms

| Item | Docs | Verdict |
|---|---|---|
| `caps.autoPass: true` | AutoPass exists (a paid extension, on every Origin since Jenner); it must be bought / activated per tool. | agree (but it is an option the user may not have) [S10] |
| `caps.openOnlineReverses: true` | Open paths with AutoPass: supported since Larkspur; direction not documented. | not covered [S42] |
| `caps.autoPocketOffset: true` | See `pocket-auto-offset`. | agree [S5] |
| `caps.placedFileIsOneObject: true` | See `placed-file-one-object`. | agree [S29], [S28] |
| `caps.readsGroupAttrs: false` | Not documented. | not covered |
| `forms.page.unit: 'mm'` | Real-world units, mm or inches. | agree (mm allowed) [S48] |
| `forms.guide.markFill: 'none'` (Origin measured, Studio assumed) | "blue fill or blue stroke". | agree [S2] |
| `forms.geomDecimals` (assumed) | Nothing. | not covered |
| `forms.datum` | Leg lengths: see `datum-triangle`. | disagree [S32] |

## Words and features in the app that assume CNC behaviour

The owner's note (2026-12-01): "you seem to confuse Shaper with CNC ops". On the handheld Origin the user moves the tool,
picks ONE path at a time by walking to it, sets the bit, offset and (without AutoPass) the depth on the tool, and clears
pockets by hand (ORIGIN-MANUAL section 1). These app items read as if a machine played a program. **REPORT only, no code
changed**; the advisor decides.

| # | App item (where) | What it suggests | What it means on the Origin |
|---|---|---|---|
| 1 | Operations list hint: "Cut order sent to the Origin" (`apps/shaper/src/param-hints.js` `operations`) | The Origin cuts the operations in this order. | Nothing is "sent" as an order. The file's element order is only what paints first. The user walks to a path and the Origin picks the one in its circle [S24]. Only BenchPilot orders cuts, and it orders "based on each path's assigned Cut Type", not by our list [S43]. |
| 2 | Pocket note "about N min at 1000 mm/min" (`apps/shaper/src/cut-plan.js` `clearingNoteItems`, `POCKET_CLEARING.feedMmPerMin` in `packages/core/pocket-clearing.js`) | A programmed feed and a run time. | No programmed feed: hand speed is the feed (Auto mode is not available on a pocket [S22]). Shaper's AutoPass table gives an auto speed of 250 mm/min (10 in/min) for wood [S18]; BenchPilot runs 1 to 45 in/min (25 to 1143 mm/min) [S44]. 1000 mm/min is about 39 in/min, near BenchPilot's top speed. The minutes are therefore not a real estimate for handheld use. |
| 3 | Tool changes: "What the operations and the tool changes call it" (`param-hints.js` `ttName`), "no extra tool change" (`apps/shaper/src/operations.js`) | An automatic tool change between operations. | The user swaps the bit by hand, types the new Bit Size, and does a Z-Touch (the Origin prompts after a bit diameter change) [S7]. Grouping cuts by bit still saves the user work, so the idea is right; the word implies a machine step. |
| 4 | Bit diameter hint: "It is written to the file, and the previews and programmed paths are drawn for it" (`param-hints.js` `toolDia`; TASK 1111: the card's typed diameter and this hint are gone, the diameter comes from the picked bit of My bits and is still written as `shaper:toolDia`) | The Origin gets the bit from the file. | S39 says no ("Bit Diameter is not encoded into the design"). **OWNER OBSERVATION (2026-12-01): "bit diameter does travel to the machine"** (the owner uses the Origin). This is the opposite of S39. Likely reconciliation (unverified): S39 describes Studio's Cut Plan bit setting (a preview), not the SVG's `shaper:toolDia` attribute, which the Origin may read on import. So the hint is probably right; the item stays only until the reconciliation is checked. Our app's own drawn paths (pocket clearing lines) ARE drawn for that bit, which is correct. |
| 5 | Offset hint: "Moves the cut this far from the line, toward its waste side: a part comes out bigger" (`param-hints.js` `cutOffset`), written as `shaper:cutOffset` | The Origin applies the offset from the file. | PENDING OWNER CHECK (does the file's offset reach the Origin, and its sign). S39: offsets are "not carried into the design when it's placed on Origin"; on the tool "Positive offsets ... go inside of the design" [S4] (opposite of our sign for an Outside cut). |
| 6 | Bit "shape" (My bits: "type its diameter and shape", `param-hints.js` `toolBit`; TASK 1111: no Custom bit any more, the shape is the type of the bit picked from My bits) | The Origin compensates for a ball-nose / V-bit. | The Origin knows only a diameter [S39], [S37]; any shape effect must be baked into the paths and depths our app writes. |
| 7 | Roughing "Step depth" / Contour step and the Roughing levels (`param-hints.js` `stepDepth`, `adaptiveSteps`) | The machine steps down level by level. | Each level is a separate path (or set of paths) at its own encoded depth; the user cuts each one. Inside one path, AutoPass (if owned) may split the depth into its own passes again (Pass Depth defaults to the bit diameter [S9]). Without AutoPass the user must also transfer each path's encoded depth to the cut depth [S25]. |
| 8 | Roughing "Order: Shallow first / Deepest first" ("Each area is finished before the next", `param-hints.js` `roughOrder`) | The machine follows the chosen order. | Only the file order (and split-file order) changes; the handheld Origin follows the user. It is a plan the user follows, not something the Origin enforces. |
| 9 | Pocket clearing patterns (Spiral, Raster, Morphed spiral) and "Stepover" ("How far the bit moves sideways between passes", `param-hints.js` `stepover`, `clearing`) | A programmed clearing toolpath. | On the Origin these are written as ordinary paths (on line) for the user to follow one at a time; the Origin's own Pocket type has no pattern (the user moves freely [S5]). Only BenchPilot generates its own clearing toolpaths [S45]. The app's note "the Origin clears this pocket by hand" for Freehand is accurate. |
| 10 | Export Simulation / "PREVIEW TOOLPATHS" played "in cutting order" (`apps/shaper/src/export-sim.js`, `cut-timeline.js`) | A program that runs from start to end. | Useful as a picture of the plan. The timeline already models hand moves for a freehand pocket ("example hand moves"); a reader should still know the Origin does not play the file. |
| 11 | "Split into files ... to cut one after the other" (`param-hints.js` `splitFiles`) | A queued job. | Fine on the Origin: the user places each file with the same anchor and cuts it. Whether the files line up depends on the undocumented anchor box (rule `partial-export-page`). |
| 12 | Depth wording (Depth rows that "cut to" a depth) | The machine goes to the written depth. | The written depth becomes the path's Encoded Depth [S39]; the Origin cuts to it by itself only with AutoPass on [S12]; otherwise the user presses Transfer [S25]. Depth 0 is the surface the Origin's base rests on at Z-Touch [S7], [S8]. |

## What would settle the open items (for the owner, on the machine)

1. A file with a datum triangle 10 mm on X and 20 mm on Y vs one 20 x 10: which way does the Origin's X go? (rule `datum-triangle`)
2. A pocket with a 1/4 in bit on current software: is the wall left 1/16 in (1/4 bit)? (rule `pocket-auto-offset`, Napa 7.0.2.0)
3. An Outside square with `shaper:cutOffset="2mm"`: does the Origin show any offset at all, and which side? (findings 2 / item 5; PENDING OWNER CHECK, 2026-12-01)
4. Two overlapping pockets at different depths: which does the Origin pick first, how is each drawn? (ORIGIN-MANUAL open question 1)
5. Same file placed with each of the 9 anchors, with and without a frame guide: page box or drawn extent? (rules `partial-export-page`, `partial-export-frame-guide`)
