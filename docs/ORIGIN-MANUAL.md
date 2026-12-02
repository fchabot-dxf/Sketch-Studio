# How the Shaper Origin works: a reference from Shaper's own help pages

Task 1093. Written 2026-12-01 for the owner (a woodworker who uses the Origin) and for anyone who writes code for the Shaper
app here. Every fact below comes from Shaper's OFFICIAL pages (support.shapertools.com, shapertools.com, the Origin product
manual); each one carries a source tag like [S12] that links to the page. **Every page was read on 2026-12-01.** Short
phrases in quotes are Shaper's words; the rest is said in my own words. Where the official pages say nothing, the section
says so ("not documented"); nothing here is from a forum.

The comparison with our rule table (`packages/core/origin-rules.js`) is in [ORIGIN-MANUAL-vs-RULES.md](ORIGIN-MANUAL-vs-RULES.md).

Software versions: Shaper names its Origin releases after places (Alameda 2017 ... Larkspur 2024, Monterey and Napa 2025,
Oakland and Pacifica 2026). Several behaviours below changed between releases; the release is named where the page names it.
The latest release listed on 2026-12-01 is Pacifica 16.1.8.0 (Oct 5, 2026) [S42].

---

## 1. How the Origin differs from a CNC

A CNC router runs a program: the machine moves the bit along every path, in the order the program says, at the programmed
feed, steps down by itself and makes rapid moves between cuts. **The handheld Origin does none of that by itself.**

- **You move the tool; the Origin corrects.** The Origin is a hand router that watches the ShaperTape through its camera
  and moves its own spindle a short way to stay on the line. Shaper calls it "auto-correct for your hands" [S20]. The
  correction range is small: the spec page says it auto-corrects within a "12 mm range" [S23]. If you push the bit out of
  that range, it retracts and stops the cut [S20][S21]. On the screen the bit is a small white dot and the range is a
  circle around it: "Always keep the small dot inside of the corrective range" [S21].
- **One path at a time, chosen by where you put the tool.** There is no job that plays from start to end. In Cut mode the
  Origin highlights the path that passes through its correction circle; if several do, a Path Selector button appears and
  you tap it to step through them [S24]. To cut the next path you walk the tool to it. "Order of cuts" on the handheld
  Origin is simply the order in which YOU walk to the paths and press the green button. (Release Humboldt: guides are
  always selected last [S42].)
- **Depth passes.** Without AutoPass (a paid extension), the Origin cuts one depth at a time and you step it down yourself:
  "clearing one pass at a time with manual user intervention between each pass" [S13]. With AutoPass on, the Origin
  divides the total depth into passes and ramps down to the next pass by itself as you come round the path ("there's no
  pausing between passes" [S10]); for a pocket under AutoPass, "You choose when to plunge to the next depth by clicking the
  green button" (Larkspur 5.1.3.0 [S42]). Either way your hands still drive the tool round the path (see section 4).
- **No programmed feed, no rapids, no G-code.** In plain handheld cutting your hand speed is the feed. "Auto" mode (hold the
  green button, or double-tap it for Auto-Lock) makes the Origin move the bit along the path by itself, but only inside its
  small correction range: the corrective circle turns green and the spindle follows the path up to the edge of the
  correction range; you keep moving the tool along [S21][S22]. Its speed is a setting on the cut screen [S22]. Auto
  mode is not available on a Pocket [S22]. Spindle speed is a dial, 1 to 6 [S36].
- **Pockets are cleared by hand.** A Pocket lets you "move Origin freely" inside the shape; the Origin only stops the bit at
  the edge (it keeps the bit back by an automatic offset) and retracts if you stray outside [S1][S5]. There is no clearing
  pattern on the handheld Origin: the pattern is whatever your hand does.
- **What the screen shows while cutting.** The camera image of your workpiece with the design drawn on it; the white dot (the
  bit) inside the correction circle; the highlighted path with a preview of the cut; arrows and dashes showing the
  direction to follow (it suggests conventional, not climb, cutting) [S21][S24]. During a plunge a black circle with a red
  progress bar shows the spindle going down: do not move the tool then [S21]. Cut history (what you have already cut) is
  drawn in blue (see the official screenshots in section 8). With AutoPass the screen also shows the bit diameter, the
  current offset, the cut type, the total depth and "pass N of M" [S19], and the ramp in light blue turning darker blue at
  full pass depth [S14]. A white marker on the final pass shows where the cut ends; the bit retracts there by itself [S17].
- **The exception: BenchPilot.** BenchPilot (2025, Monterey) is a gantry you clip the Origin into. Then it IS closer to a
  CNC: "BenchPilot brings automated, hands-free cutting to Origin" [S42]; it "simply drives Origin from Point A to Point B"
  while the Origin does the precision [S44]. In Pilot Mode you select several paths, BenchPilot "will order cuts based on
  each path's assigned Cut Type" [S43], pockets are cleared by toolpaths the Origin generates itself [S45], and the feed is
  1 to 45 in/min [S44]. Still "No programming or G-Code" [S44], and Shaper calls the Origin "closer to a 2.5D milling
  machine" [S44]. Everything else in this manual is the handheld Origin unless it says BenchPilot.

## 2. The workspace and ShaperTape

- **Tape.** The Origin finds itself from ShaperTape (black strips of "dominoes"). Lay strips about every 3 in (8 cm) or
  closer; they need not be parallel; all on the SAME plane as the cut surface; cover the cut area and a few inches (about
  15 cm) ahead of it [S36]. Shaper's tape article says rows 2-3 in apart, "at least three (non-overlapping) strips" in view
  at all times, strips no longer than 36 in [S53]. The product manual's minimum is "two rows of tape in the field of view";
  with none in view the Origin will not operate [S36].
- **Scan.** New Scan, Start Scan, then move the tool so the camera sees every domino; each turns blue once registered (a
  damaged one stays black); finish with the green button: the workspace is saved and you go to Design mode [S34]. Include
  the area you will cut even where there is no tape: it is added to the workspace picture (useful to line up with grain) [S34].
- **Re-scan / add.** If the tape meter drops "below half-full" during an Aircut trace, add tape and use Add to Scan, starting
  where the Origin can still see some of the old dominoes. Dominoes you cut through cannot be read: remove them, re-tape
  uncut areas, Add to Scan again [S54].
- **What a workspace holds.** The scan, the designs placed on it, and the history of the cuts made in it; a New Scan makes a
  new workspace; you can duplicate (with cut history) or delete one [S35].
- **How big.** No maximum workspace size is documented; the tape needed "depends on how large a project you're working on" [S53].

## 3. Placing a design (grid, position, rotation, anchor)

- **Import** a design in Design mode from My Files (your Shaper account), USB or a saved workspace [S29].
- **Place.** The design rides with the tool: you move the Origin to move the design. You can Scale (width / height, linked or
  not), Rotate (presets or a typed angle) and pick an Anchor, then press the green button to Place [S29].
- **Anchor.** One of nine anchor points, chosen before placing; with a Grid it snaps to grid coordinates [S30]. The pages do
  NOT say which box the nine points sit on (the drawing's own extent, or the SVG page) [S30].
- **Grid and Position.** "You must create a Grid in order to use Position" [S31]. Position locks the anchor at typed X / Y
  grid coordinates; locking one axis lets you slide along the other; RESET frees it [S31]. Snap can be turned off to place
  freely [S29].
- **Custom anchor (a red triangle in the file).** Draw "a red right-angled triangle" in the design: "The right angle vertex
  defines the location of the anchor point"; **the shorter leg sets the X axis and the longer leg the Y axis**; with a Grid
  those axes align to the grid's axes, without one to the screen; one custom anchor per object [S32]. No exact red value is
  given. Studio's "Origin Anchor" puts such a custom anchor at the 0,0 point of Studio's grid [S33].
- **Remove.** Hover over the design, tap Remove, confirm. If the design came from a file with several objects, Remove takes
  all of them [S28].

## 4. Depth: Z-Touch, cut depth, passes, plunge and retract

- **What 0 is.** Before cutting you do a Z-Touch: the Origin lowers the bit until its tip touches the surface, so depths are
  "calculated from the surface of our workpiece" [S7]. The whole base must sit on one flat surface at least as big as the
  base; "the material you touch off on does not necessarily need to be your workpiece" [S8]. So depth 0 is the surface the
  Origin's base is resting on. With Shaper's Plate accessory the Z-Touch accounts for the Plate's thickness, so depth is
  measured from the workpiece, not the Plate [S6]. Redo it after a bit change: the Origin prompts you when the bit diameter
  changes [S7], and the product manual says to always do a touch-off before a cut [S36]. Automatic Z-Touch is for bits over
  1.27 mm (0.05 in); smaller bits use Manual (you lower the bit with the handle buttons until it touches) [S7].
- **Cut depth.** The depth for the cut, set on the left menu with presets or the keypad [S52]. A depth deeper than the tool
  can travel is clamped to "the maximum travel that Origin can provide" [S52]; the spec page gives 43 mm depth of cut [S23].
  Aircut is a negative depth, to trace a path without touching the wood [S52].
- **Encoded depth (a depth stored on each path).** Each path can carry its own depth: set in Shaper Studio ("Depth will set
  the Encoded Depth on Origin" [S39]), in the SVG (`shaper:cutDepth`, section 9), or on the tool [S25]. On the screen a
  path shows its encoded depth as a label above the centre reticle, or "unset" if it has none [S25]. **Without AutoPass the
  tool's cut depth and the path's encoded depth are separate**: the Origin does NOT cut to the encoded depth by itself; you
  press Transfer (or type it) to copy it to the cut depth; a warning appears if the cut depth is deeper than the path's
  encoded depth [S25]. **With AutoPass on**, the cut depth follows each path's encoded depth automatically (a blue check
  mark shows it), until you type a depth by hand [S12][S13]. Cutting a path with no encoded depth under AutoPass gives a
  warning you can bypass by pressing cut again [S12].
- **AutoPass passes.** AutoPass splits the total depth into passes. Pass Depth = the most each pass takes; it defaults to the
  bit diameter (a 1/4 in bit = 1/4 in passes); you can type another value; with Pass Depth off it cuts the full depth in one
  pass (two with Roughing Passes on) [S9]. The Pass Summary lists each pass (depth and offset) and has +/- buttons to set
  the number of equal passes, up to 50 [S16]. No hard maximum pass depth is documented; the material table suggests e.g.
  6 mm (1/4 in) per pass in hardwood, 1 mm in aluminium [S18], and the stock-bit guide says never deeper than the flute
  length and 1/4 in per pass for the 1/4 in up-cut [S37].
- **Roughing and finishing passes (AutoPass).** Roughing Passes leaves a small offset on every pass but the last, then a
  Finishing Pass removes it: default 1/10 of the bit diameter, maximum 1/4 [S15] (Larkspur 5.1.3.0 raised the maximum to
  half the bit diameter [S42]).
- **Plunge, ramp, retract.** Without AutoPass: press the green handle button; the Origin plunges straight to the depth (do
  not move it during the plunge or it aborts); the orange left button retracts [S21]. With AutoPass: it ramps into each
  pass instead of plunging straight down; the ramp angle comes from the plunge speed setting; on later passes the ramp starts
  a little before the end of the first ramp [S14]; at the end of the final pass it retracts by itself at a white marker [S17].
  Oakland (2026): turning Pass Depth off enables a vertical plunge for undercut bits like dovetails [S42].
- **Who steps down (summary).** No AutoPass: you, pass by pass. AutoPass on an Inside / Outside / On line path: the Origin, as
  you go round. AutoPass on a Pocket: the Origin makes stepped passes but you press the green button to go down to each [S42].

## 5. Cut types and how the offset works on each

Cut types are set in the file (by colour, or `shaper:cutType`), in Studio, or on the tool, and can be changed in Cut mode
[S1][S2]. Open paths (a line that does not close) can only be Guide or On line; closed paths can be any type, because "a
closed shape is required for Origin to identify 'inside' and 'outside'" [S2]. Changing the type of an open path gives an
error message (Inverness 2021 [S42]).

| Type | What the Origin does | Offset |
|---|---|---|
| **Outside** (exterior) | Puts the bit outside the shape: a 1 in square comes out 1 in [S1]. | Allowed. |
| **Inside** (interior) | Puts the bit inside the shape. The hole is the shape's size: "a through-hole with dimensions equal to the SVG shape" [S2]. The Cut Types example (a 1 in square, 1/4 in cutter) gives a 0.5 in square, i.e. the waste piece that drops out [S1]. | Allowed. |
| **On line** | "Origin places the center of the cutter over the center of the cut path"; used for engraving [S1]. | **Not possible**: "offsets are not an option" [S1][S4]. |
| **Pocket** | Clears inside the shape by hand; an automatic offset keeps the bit off the wall [S1][S5]. | Allowed; the automatic offset comes on top. |
| **Guide** | "A Guide line is uncuttable"; for lining things up [S1]. | Not possible [S4]. |

- **The offset on the tool.** An offset is the gap between the design and the cut path; "Positive offsets ... go inside of
  the design", negative ones outside; the +/- key flips it [S4]. On line and Guide cannot be offset because they have no
  inside or outside [S4]. Typical use: rough with an offset, then one finishing pass at zero [S4].
- **The offset from a file or Studio: does it reach the Origin? PENDING OWNER CHECK.** Studio's Cut Plan: "Offsets are not
  carried into the design when it's placed on Origin" (Studio shows them only as a preview) [S39]. Whether the SVG's
  `shaper:cutOffset` reaches the Origin, and with which sign, is being verified by the owner on the machine (2026-12-01).
  Until then: on the Origin the offset is whatever is set on the tool for the highlighted path [S24].
- **Settings are per path.** Depth, offset and cut type changed on the tool apply only to the highlighted path [S24].
- **The pocket's automatic offset.** The Origin keeps the bit back from a pocket's wall so that you can finish the edge with an
  Inside cut: since Napa it is "1/4th of the specified cutter diameter" (1/6 before) [S5]. Then cut the edge with Inside at
  the pocket's depth [S5]. Napa 7.0.2.0 (Dec 2025) lists "Modified standard pocketing offset calculation" without saying
  what changed [S42]. A pocket can be started from anywhere inside the shape (Dolores 2018 [S42]).
- **On line with an offset.** Not possible on the tool [S1][S4]. To cut "beside" a line you draw an offset copy of it in your
  design program; for an On line path the offset is the bit RADIUS [S50].
- **Boring / drilling.** There is no drill cut type. Helix Mode (Castro 2018) cuts small round holes: Inside cut only, the
  circle must fit inside the correction circle; the bit spirals down to full depth, makes one finishing lap and retracts by
  itself; if it retracts early the cut starts over [S26][S42]. Helix and AutoPass cannot be on together [S27].

## 6. The bit

- **Diameter is entered on the tool**, as Bit Size, before cutting. Studio: "Bit Diameter is not encoded into the design"
  (it is only for the preview) [S39]. **OWNER OBSERVATION (2026-12-01): "bit diameter does travel to the machine"** (the owner uses the Origin). This is the opposite of S39. Likely reconciliation (unverified): S39 describes Studio's Cut Plan bit setting (a preview), not the SVG's `shaper:toolDia` attribute, which the Origin may read on import. The Origin offsets Inside / Outside cuts by half this diameter [S1].
- **Shape.** The Origin knows only the diameter: no help page mentions a ball-nose or V-bit setting, or any compensation by
  bit shape. Shaper's stock bits include a 1/4 in 60 degree V-bit "for engraving" [S37]; how much diameter to type for it is
  not documented (see the open questions).
- **Collets and sizes.** Gen 1 shipped with a 1/4 in collet ("Never attempt to force bits with a larger shank" [S37]); the
  current spec page lists an 8 mm collet [S23]. Maximum cutter diameter 1 in (25.4 mm) [S36][S37]. Bearing bits are not
  supported [S37].
- **Depth limits.** Depth of cut 43 mm [S23]; never deeper than the bit's flute length; the 1/4 in up-cut takes 1/4 in per
  pass up to 3/4 in total, the 1/8 in up-cut 1/2 in total [S37].

## 7. Holding the part: tabs, onion skin, spoilboard

- Shaper's pages document a spoilboard under through-cuts and holding cut parts down with double-sided tape or similar
  adhesive [S36]. **Tabs and onion-skin are not documented** on any official page I found: there is no tab feature on the
  Origin; a tab would be something you draw or plan yourself (e.g. a shallower cut).

## 8. Speed and the spindle

- The spindle speed is a dial, 1 to 6, from 10,000 to 26,000 RPM (1 = 10,000, 6 = 26,000; about 3,200 RPM per step) [S36][S38].
  The Origin does not set it; you do. Too slow feels "grabby", burning means too fast for your feed [S38].
- Feed = how fast you move the tool. If the correction cannot keep up, "move Origin slower" [S36]. Auto mode / AutoPass have a
  speed setting (the material table gives 250 mm/min, 10 in/min, for wood and plywood) and a plunge speed (which sets the
  ramp angle) [S18][S14].

## 9. How the Origin shows and picks paths on its screen

- The design is drawn over the camera image. Shaper's own screenshots (Cut Type Encoding page [S2], copy in
  `.evidence/1093/shaper-on-screen-cut-types.png`, local only) show: Inside / Outside / On line as a dark band the width of
  the bit with a dashed line at the bit centre, on the waste side for Inside / Outside and centred for On line; a Pocket as
  its outline with hatching inside; a Guide as a thin blue line; cut history in solid blue.
- **Which path a press picks.** The Origin highlights the path that lies in its correction circle (green highlight with a cut
  preview); with several, the Path Selector button cycles through them; for a path with an offset you may need to move the
  circle toward the offset side [S24][S25]. Guides are picked last (Humboldt [S42]). Dolores (2018): nearby paths show the area
  that will be cut, so you can see where paths "may overlap" [S42].
- **Overlapping / nested pockets at different depths**: not documented (see the open questions).
- With BenchPilot, Preview Mode shows every path it will cut and draws in RED the paths it cannot cut with the current
  settings (bit too big, offset or roughing passes in the way) [S46].

## 10. The SVG the Origin reads

- **Format.** Vector SVG in real-world units ("inches, mm, etc."), RGB colours [S48]. Line width does not matter: a hairline
  and a 0.5 in stroke cut the same [S2].
- **Cut type by colour** (Shaper's style guide image on [S2]; the hex values are sampled from that image's pixels, so they
  are Shaper's swatches, not text):

  | Cut type | Fill | Stroke | Sampled |
  |---|---|---|---|
  | Interior (inside) | white | black | `#FFFFFF` / `#000000` |
  | Exterior (outside) | black | black | `#000000` |
  | On line | (none) | grey | `#7F7F7F` |
  | Pocket | grey | (none shown) | `#7F7F7F` |
  | Guide | blue fill **or** blue stroke | | `#0068FF` |

  Any neutral grey works for On line / Pocket in Inkscape if R = G = B at full opacity [S47]. Shaper's older Fusion add-in
  wrote pockets in slightly different greys for different depths, with "the precise depth" also in the file [S49].
- **Shaper attributes.** Declare the namespace in the `<svg>` header:
  `xmlns:shaper="http://www.shapertools.com/namespaces/shaper"`, then put `shaper:cutDepth` on the path, with a unit:
  examples `shaper:cutDepth="0.25in"` and `shaper:cutDepth="6.35mm"`, on a `<rect>` [S3]. Shaper says Studio is the easiest
  way to encode cut types and depths [S3].
  - `shaper:cutType`, `shaper:cutOffset`, `shaper:toolDia`: **not documented** on any official page. Studio writes them in its
    exports (our measured samples), but Studio's help says offset and bit diameter do not reach the Origin [S39].
    **OWNER OBSERVATION (2026-12-01): "bit diameter does travel to the machine"** (the owner uses the Origin). This is the opposite of S39. Likely reconciliation (unverified): S39 describes Studio's Cut Plan bit setting (a preview), not the SVG's `shaper:toolDia` attribute, which the Origin may read on import. The file's `shaper:cutOffset` (and its sign): PENDING OWNER CHECK.
  - Attributes on a group (`<g>`) instead of each path: not documented.
  - Fill rule / holes (a path inside a path): not documented. If letters or shapes vanish on the Origin, Shaper's fix is to
    encode the paths as On line and, on the tool, set the cutter to .001 in and the offset to 0 [S51].
- **Units.** The examples use `in` and `mm` [S3]; `cm` is not mentioned.

## 11. Shaper Studio's role

- Studio is Shaper's own design app. Its Cut Plan sets per path: the cut type ("will carry over to Origin when you place your
  file"), the depth (becomes the Encoded Depth on the Origin), an offset and a bit diameter that are preview only (NOT carried
  to the Origin) [S39]. Bit diameter: see the owner observation in section 6 (it does travel); offset: pending owner check.
- With a Studio licence, designs sync to any Origin logged in to the same Shaper account; without one, you Export, limited to
  three exports a month [S40]. On the Origin they appear under Design > Import > My Files > Studio [S40]. Since Napa 7.0.2.0
  Studio designs load on the Origin without first being exported to SVG [S42].

## 12. Shaper Hub and My Files

- My Files is your Shaper account's file store; the Origin imports from it over Wi-Fi (or you use a USB stick) [S29][S23].
- ShaperHub is Shaper's project site. "Sync to My Files" on a project copies its SVG files to your account; only SVG files
  reach the Origin; on the Origin they are in Import > My Files, in a folder named after the project [S41].

## 13. What we still do not know (not in any official page)

1. How the Origin draws and picks OVERLAPPING or NESTED pockets at different depths (which one a press picks, whether an
   inner deeper pocket is shown on top).
2. Which box the nine anchor points sit on: the SVG page (viewBox) or the drawn extent of the file.
3. Whether the Origin reads `shaper:cutOffset` from the SVG, and its sign (Studio says its offset is not carried; the SVG page
   documents only `cutDepth`): PENDING OWNER CHECK. `shaper:toolDia`: the owner observed (2026-12-01) that the bit diameter
   does travel to the machine, against S39 (likely S39 means Studio's Cut Plan setting, not the attribute; unverified).
4. Whether `shaper:*` attributes on a `<g>` group are read (our owner measured: no).
5. The fill rule the Origin uses for holes (nonzero vs even-odd), and how a compound path with a hole is cut.
6. What an AutoPass OPEN path does at its ends (reverse and come back, or lift and return). Open paths are supported by
   AutoPass since Larkspur 5.1.3.0 [S42]; the direction is not documented (our owner measured: it reverses).
7. What Napa 7.0.2.0's "Modified standard pocketing offset calculation" changed (is the pocket keep-back still 1/4 bit?).
8. Which diameter to type for a V-bit (the 1/4 in cutting diameter, or the tip).
9. The maximum workspace size; whether `cm` units are accepted in `shaper:cutDepth`.
10. Whether the exact colours matter (e.g. exterior with stroke `none` instead of black), beyond "grey = R = G = B".

---

## Sources (all read 2026-12-01)

| Tag | Page |
|---|---|
| S1 | [Cut Types](https://support.shapertools.com/hc/en-us/articles/115002894673-cut-types) |
| S2 | [Cut Type Encoding](https://support.shapertools.com/hc/en-us/articles/115002721473-Cut-Type-Encoding) (style guide image: [Cut_Style_Guide-2.png](https://support.shapertools.com/hubfs/Knowledge%20Base%20Import/Cut_Style_Guide-2.png)) |
| S3 | [Manual SVG Cut Depth Encoding](https://support.shapertools.com/hc/en-us/articles/12946815194011-manual-svg-cut-depth-encoding) |
| S4 | [Cut Offsets](https://support.shapertools.com/hc/en-us/articles/360005317454-cut-offsets) |
| S5 | [Pocketing Procedure](https://support.shapertools.com/hc/en-us/articles/360005473253-pocketing-procedure) |
| S6 | [Z-Touch (with Plate)](https://support.shapertools.com/hc/en-us/articles/8900599411739-Z-Touch) |
| S7 | [Z-Touch](https://support.shapertools.com/hc/en-us/articles/115002904814-Z-Touch) |
| S8 | [Understanding Origin's Error Messages](https://support.shapertools.com/common-error-messages-monterey-update) |
| S9 | [Modifying the Pass Depth](https://support.shapertools.com/hc/en-us/articles/10608042669467-Modifying-the-Pass-Depth) |
| S10 | [AutoPass Extension (product page)](https://www.shapertools.com/en-us/autopass) |
| S11 | [AutoPass & Cut Types](https://support.shapertools.com/hc/en-us/articles/10123176506779) |
| S12 | [Cut Depth (AutoPass)](https://support.shapertools.com/hc/en-us/articles/8900622621723-cut-depth) |
| S13 | [Turning AutoPass On or Off](https://support.shapertools.com/hc/en-us/articles/8900598851867-turning-autopass-on-or-off) |
| S14 | [Ramping into Each Pass](https://support.shapertools.com/hc/en-us/articles/10123238280219-ramping-into-each-pass) |
| S15 | [Modifying the Roughing Passes](https://support.shapertools.com/hc/en-us/articles/10608048468635-modifying-the-roughing-passes) |
| S16 | [Pass Summary](https://support.shapertools.com/hc/en-us/articles/10607829482139-pass-summary) |
| S17 | [Approaching the End of a Cut](https://support.shapertools.com/hc/en-us/articles/10123298157083-approaching-the-end-of-a-cut) |
| S18 | [AutoPass Material Recommendations](https://support.shapertools.com/hc/en-us/articles/10479614133915-autopass-material-recommendations) |
| S19 | [General User Interface (Cutting)](https://support.shapertools.com/hc/en-us/articles/10492271269019-general-user-interface-cutting) |
| S20 | [How does Shaper Origin work?](https://support.shapertools.com/hc/en-us/articles/115002754074-how-does-shaper-origin-work) |
| S21 | [Cutting Basics](https://support.shapertools.com/hc/en-us/articles/115003077854-cutting-basics) |
| S22 | [Auto Mode](https://support.shapertools.com/hc/en-us/articles/360005411914-auto-mode) |
| S23 | [Shaper Origin specifications](https://shapertools.com/en-gb/origin/spec) |
| S24 | [Path Selection](https://support.shapertools.com/hc/en-us/articles/360007652993-path-selection) |
| S25 | [Encoded Depth](https://support.shapertools.com/hc/en-us/articles/10400926390683-encoded-depth) |
| S26 | [Helix Mode](https://support.shapertools.com/hc/en-us/articles/360003345073-helix-mode) |
| S27 | [AutoPass and Helix Mode](https://support.shapertools.com/hc/en-us/articles/10123182040219-autopass-and-helix-mode) |
| S28 | [Removing a Design](https://support.shapertools.com/hc/en-us/articles/115003017293-Removing-a-Design) |
| S29 | [Placing a Design in a Scanned Workspace](https://support.shapertools.com/hc/en-us/articles/360000282573-placing-a-design-in-a-scanned-workspace) |
| S30 | [Anchor Selection](https://support.shapertools.com/hc/en-us/articles/4402970652827-Anchor-Selection) |
| S31 | [Using Position](https://support.shapertools.com/hc/en-us/articles/4403004593051-using-position) |
| S32 | [Custom Anchors](https://support.shapertools.com/hc/en-us/articles/4412527412635-custom-anchors) |
| S33 | [Add Origin Anchor (Studio)](https://support.shapertools.com/add-origin-anchor) |
| S34 | [Start a New Scan](https://support.shapertools.com/hc/en-us/articles/4405283199131-start-a-new-scan) |
| S35 | [Workspaces](https://support.shapertools.com/hc/en-us/articles/360048103674-workspaces) |
| S36 | [Origin Product Manual (Gen 1, S01-NN), PDF](https://assets.shapertools.com/manual/Shaper_Origin_Product_Manual.pdf) |
| S37 | [Guide to Stock Bits](https://support.shapertools.com/hc/en-us/articles/115002985634-guide-to-stock-bits) |
| S38 | [Spindle Speed Settings](https://support.shapertools.com/hc/en-us/articles/115003084574-spindle-speed-settings) |
| S39 | [Studio: Cut Plan menu](https://support.shapertools.com/cut-plan-menu) |
| S40 | [Using Studio files on Origin](https://support.shapertools.com/hc/en-us/articles/10947649869467-using-studio-files-on-origin) |
| S41 | [Transferring Designs from ShaperHub to your Origin](https://support.shapertools.com/hc/en-us/articles/1260803562470-transferring-designs-from-shaperhub-to-your-origin) |
| S42 | [Origin software release notes](https://www.shapertools.com/en-us/releases/origin) |
| S43 | [Automating Cuts with BenchPilot](https://support.shapertools.com/troubleshooting-origins-connection-to-benchpilot) |
| S44 | [BenchPilot FAQs](https://support.shapertools.com/benchpilot-faq) |
| S45 | [Pocket Cuts on BenchPilot](https://support.shapertools.com/pocket-cuts-on-benchpilot) |
| S46 | [Preview Cuts (BenchPilot)](https://support.shapertools.com/preview-cuts) |
| S47 | [Create an Origin Readable Gray in Inkscape](https://support.shapertools.com/hc/en-us/articles/1260801903470-create-an-origin-readable-gray-in-inkscape) |
| S48 | [SVG Files Basics](https://support.shapertools.com/hc/en-us/articles/115002735274-svg-files-basics) |
| S49 | [Exporting SVGs from Fusion](https://support.shapertools.com/hc/en-us/articles/115002735814-exporting-svgs-from-fusion) |
| S50 | [Cut Path Planning using the Offset Path Tool](https://support.shapertools.com/hc/en-us/articles/360038285333-cut-path-planning-using-the-offset-path-tool) |
| S51 | [Why Are My Letters Disappearing?](https://support.shapertools.com/hc/en-us/articles/360004456873-why-are-my-letters-disappearing) |
| S52 | [Cut Depth](https://support.shapertools.com/hc/en-us/articles/115002904714-Cut-Depth) |
| S53 | [How much ShaperTape do I need?](https://support.shapertools.com/hc/en-us/articles/115002755174-how-much-shapertape-do-i-need) |
| S54 | [Add to Scan](https://support.shapertools.com/hc/en-us/articles/115002818893-Add-to-Scan) |

[S1]: https://support.shapertools.com/hc/en-us/articles/115002894673-cut-types
[S2]: https://support.shapertools.com/hc/en-us/articles/115002721473-Cut-Type-Encoding
[S3]: https://support.shapertools.com/hc/en-us/articles/12946815194011-manual-svg-cut-depth-encoding
[S4]: https://support.shapertools.com/hc/en-us/articles/360005317454-cut-offsets
[S5]: https://support.shapertools.com/hc/en-us/articles/360005473253-pocketing-procedure
[S6]: https://support.shapertools.com/hc/en-us/articles/8900599411739-Z-Touch
[S7]: https://support.shapertools.com/hc/en-us/articles/115002904814-Z-Touch
[S8]: https://support.shapertools.com/common-error-messages-monterey-update
[S9]: https://support.shapertools.com/hc/en-us/articles/10608042669467-Modifying-the-Pass-Depth
[S10]: https://www.shapertools.com/en-us/autopass
[S11]: https://support.shapertools.com/hc/en-us/articles/10123176506779
[S12]: https://support.shapertools.com/hc/en-us/articles/8900622621723-cut-depth
[S13]: https://support.shapertools.com/hc/en-us/articles/8900598851867-turning-autopass-on-or-off
[S14]: https://support.shapertools.com/hc/en-us/articles/10123238280219-ramping-into-each-pass
[S15]: https://support.shapertools.com/hc/en-us/articles/10608048468635-modifying-the-roughing-passes
[S16]: https://support.shapertools.com/hc/en-us/articles/10607829482139-pass-summary
[S17]: https://support.shapertools.com/hc/en-us/articles/10123298157083-approaching-the-end-of-a-cut
[S18]: https://support.shapertools.com/hc/en-us/articles/10479614133915-autopass-material-recommendations
[S19]: https://support.shapertools.com/hc/en-us/articles/10492271269019-general-user-interface-cutting
[S20]: https://support.shapertools.com/hc/en-us/articles/115002754074-how-does-shaper-origin-work
[S21]: https://support.shapertools.com/hc/en-us/articles/115003077854-cutting-basics
[S22]: https://support.shapertools.com/hc/en-us/articles/360005411914-auto-mode
[S23]: https://shapertools.com/en-gb/origin/spec
[S24]: https://support.shapertools.com/hc/en-us/articles/360007652993-path-selection
[S25]: https://support.shapertools.com/hc/en-us/articles/10400926390683-encoded-depth
[S26]: https://support.shapertools.com/hc/en-us/articles/360003345073-helix-mode
[S27]: https://support.shapertools.com/hc/en-us/articles/10123182040219-autopass-and-helix-mode
[S28]: https://support.shapertools.com/hc/en-us/articles/115003017293-Removing-a-Design
[S29]: https://support.shapertools.com/hc/en-us/articles/360000282573-placing-a-design-in-a-scanned-workspace
[S30]: https://support.shapertools.com/hc/en-us/articles/4402970652827-Anchor-Selection
[S31]: https://support.shapertools.com/hc/en-us/articles/4403004593051-using-position
[S32]: https://support.shapertools.com/hc/en-us/articles/4412527412635-custom-anchors
[S33]: https://support.shapertools.com/add-origin-anchor
[S34]: https://support.shapertools.com/hc/en-us/articles/4405283199131-start-a-new-scan
[S35]: https://support.shapertools.com/hc/en-us/articles/360048103674-workspaces
[S36]: https://assets.shapertools.com/manual/Shaper_Origin_Product_Manual.pdf
[S37]: https://support.shapertools.com/hc/en-us/articles/115002985634-guide-to-stock-bits
[S38]: https://support.shapertools.com/hc/en-us/articles/115003084574-spindle-speed-settings
[S39]: https://support.shapertools.com/cut-plan-menu
[S40]: https://support.shapertools.com/hc/en-us/articles/10947649869467-using-studio-files-on-origin
[S41]: https://support.shapertools.com/hc/en-us/articles/1260803562470-transferring-designs-from-shaperhub-to-your-origin
[S42]: https://www.shapertools.com/en-us/releases/origin
[S43]: https://support.shapertools.com/troubleshooting-origins-connection-to-benchpilot
[S44]: https://support.shapertools.com/benchpilot-faq
[S45]: https://support.shapertools.com/pocket-cuts-on-benchpilot
[S46]: https://support.shapertools.com/preview-cuts
[S47]: https://support.shapertools.com/hc/en-us/articles/1260801903470-create-an-origin-readable-gray-in-inkscape
[S48]: https://support.shapertools.com/hc/en-us/articles/115002735274-svg-files-basics
[S49]: https://support.shapertools.com/hc/en-us/articles/115002735814-exporting-svgs-from-fusion
[S50]: https://support.shapertools.com/hc/en-us/articles/360038285333-cut-path-planning-using-the-offset-path-tool
[S51]: https://support.shapertools.com/hc/en-us/articles/360004456873-why-are-my-letters-disappearing
[S52]: https://support.shapertools.com/hc/en-us/articles/115002904714-Cut-Depth
[S53]: https://support.shapertools.com/hc/en-us/articles/115002755174-how-much-shapertape-do-i-need
[S54]: https://support.shapertools.com/hc/en-us/articles/115002818893-Add-to-Scan
