// apps/shaper/src/param-hints.js — TASK 770 (owner turns 2320-2321: "Add tool tip / hint for all param"): THE table of the Shaper Prepare cut card's and the
// Export step's parameters: id -> { label, hint, items? }. ONE declaration: the cut card (cut-panel.js) and the Export side cards (main.js through
// bindHint in hint.js) read every label AND every hint from here (TASK 805: a hint shows as a tooltip at the cursor, never as text in the card); no label text that this table has is left in the markup.
//   label  the name shown on the card (a parameter) or in the menu row (a choice)
//   hint   one or two short sentences in plain words: what it does and, where it matters, what the Origin does with it. A string, or a function of the
//          card's context ({ loop, pocket, online }) when the sentence depends on another setting (Finish allowance follows the Loop box; Tab width on an On line cut is a gap in the line). Never a length or a unit: the
//          document may be inches or mm.
//   items  the ids of the entries whose hints are listed under this one, one line each (the Hold part modes, the Export buttons)
// CHOICES (a cut type, a clearing pattern, a cutter shape, a hold-part mode) take their LABEL from their own declaration (CUT_TYPES.menuLabel,
// POCKET_CLEARING.patterns, CUTTER_SHAPES, HOLD_PART.modes: the one source those labels already have, read by the notes and the Operations list too);
// this table adds their hint. Their id here is `<parameter>:<choice id>` (choiceId below).
import { CUT_TYPES, CLEARING_CHOICES, CUTTER_SHAPES, SCULPTED_ON } from './shaper.js'; // TASK 898: SCULPTED_ON (the Stock's Sculpted parts sit on)
import { HOLD_PART } from '#core/hold-part.js';
import { SUPPORTS } from '#core/supports.js'; // TASK 1122: a Roughing's supports
import { SPLIT_FILES } from './split-files.js'; // TASK 888
import { ROUGH_LAYOUT, ROUGH_ORDER, ROUGH_BOUNDARY, CONTOUR_WALLS, CONTOUR_WALL_SIDES } from '#core/stepped-cut.js'; // TASK 792: Roughing's layouts; TASK 810: its boundary and tool rule, a Contour's walls; TASK 1077: its orders


/** The parameters: the cut card's rows (Prepare) and the Export step's cards. */
const PARAMS = {
  // ── the cut card (Prepare) ── (TASK 1105: no Cut type row: an operation's type is the operations toolbar's button, its CHOICE entries below: cutType:<id>)
  cutDepth: { label: 'Depth', hint: 'One flat depth for every shape. From model: each shape’s own model depth (the deepest point of a sloped shape).' }, // TASK S2 (owner turn 2733): a flat type's Depth
  // TASK S2 (owner turn 2740): a Roughing's / Contour's Depth row (CUT_TYPES depthParam): its ONE depth (810's Bottom row is gone)
  levelsDepth: { label: 'Depth', hint: 'From model: each shape to its own model depth. A typed depth: the cut follows the model’s slope and stops flat at that depth.' },
  // TASK 1131: the words of a Roughing's / Contour's Depth when it is From model (the card's empty Depth field, and Prepare's depth chip on the canvas: ONE label)
  depthFromModel: { label: 'From model', hint: 'Each shape to its own model depth.' },
  stockDepth: { label: 'Thickness', hint: 'The thickness of your board, shown in the 3D preview. Not cut.' }, // the depth row of a Stock loop (CUT_TYPES stock.depthParam)
  sculptedOn: { label: 'Sculpted parts sit on', hint: 'Where a 3D relief (an STL, a Fusion body) sits when this Stock is thicker than it. Without a Stock, a relief sits at the top. Flat cuts always start at the top.', items: SCULPTED_ON.choices.map((c) => `sculptedOn:${c.id}`) }, // TASK 898
  clearing: { label: 'Clearing', hint: 'How the inside of the pocket is removed.' },
  stepover: { label: 'Stepover', hint: 'How far the bit moves sideways between passes, as a share of its diameter. Smaller is smoother and slower.' },
  // TASK 766: the last pass that takes the allowance off is the Origin's own inside cut with Loop off, the loop's turn along the wall with Loop on (pocket-clearing.js)
  finishAllowance: { label: 'Finish allowance', hint: ({ loop, roughing } = {}) => (roughing ? 'Left on every wall by the roughing levels, for a finishing pass (a Contour) to take off. 0 = none.' : `Left on the walls by the clearing passes; ${loop ? 'the loop’s turn along the wall' : 'the Origin’s inside cut'} takes it off for a clean edge. 0 = none.`) }, // TASK 792: Roughing's allowance
  // TASK S2 (docs/OPERATIONS-MODEL.md 4.3, owner rulings turns 2710-2716): the OPEN operation's card: its Shapes (an X each), OK, Cancel (TASK 1105: its Duplicate is the Operations list row's). TASK 792's
  // Contour row and Edit contour are gone: the Contour is an operation type of its own (the operations toolbar).
  opOk: { label: 'OK', hint: 'Keeps the changes: one step of Undo.' },
  opCancel: { label: 'Cancel', hint: 'Puts the operation back as it was when you opened it (Esc does the same).' },
  // TASK 817 (owner turns 2745-2748): toolpaths are made on OK, in the background; Preview makes them for the card's settings now, on request
  opPreview: { label: 'Preview', hint: 'Shows this operation’s paths with the settings in the card now (they are made in the background; the app stays usable). A later change fades them: press again to see the new ones. A preview is not saved, not exported and not a step of Undo; OK makes the paths.' },
  // TASK S3 addition (owner turns 3046-3047, Fusion style): an operation whose inputs changed since its paths were made is OUT OF DATE (its row's mark) until Recalculate
  opOutOfDate: { label: 'Out of date', hint: 'Out of date: press Recalculate.' },
  opRecalculate: { label: 'Recalculate', hint: 'Makes the paths of the out-of-date operations again: the selected ones, or every one when none is selected. They are made in the background; the app stays usable.' },
  // TASK 792 (owner turn 2604): Roughing's layout, a part with levels (an STL)
  minTerraceWidth: { label: 'Min terrace width', hint: 'Bands of the terrace map thinner than this are left uncut by Roughing (for example to finish them with a Contour). 0 = rough every band.' }, // TASK 792 (owner turns 2605-2607)
  // TASK 809 (owner turns 2655, 2660-2661): Smoothing, a toolpath setting of Roughing and Contour (a part with levels); TASK 810: in the Passes tab
  // TASK 888 (owner turns 3627-3628): a Roughing's / Contour's Split into files (split-files.js: the chunks and which file holds what)
  splitFiles: { label: 'Split into files', hint: 'Writes this operation’s levels in several files, top down (with a Roughing’s Deepest first: the deepest file first), to cut one after the other. Every file has the same page: place each with the same anchor. The other operations go in the first file.', items: SPLIT_FILES.modes.map((m) => `splitFiles:${m.id}`) },
  splitDepth: { label: 'Depth per file', hint: 'How deep each file goes. A level exactly on a boundary is in the file above it.' },
  splitLevels: { label: 'Levels per file', hint: 'How many levels each file holds, top down; the last file holds what is left.' },
  smoothing: { label: 'Smoothing', hint: 'Fits smooth curves to this operation’s paths, never farther than this from the sliced levels (on either side), so the file is lighter and the bit runs smoothly. Details smaller than it may be smoothed away. 0 = off: the straight segments of the levels. The levels themselves are not changed.' },
  // TASK 810 (owner turns 2657-2658): the tabs of the Roughing and Contour cards (cut-panel.js CARD_TABS; TASK 1107: every operation's card); TASK 1119: no dot on a tab (OK lights while there is a change to save)
  tabTool: { label: 'Tool', hint: 'Tool: the bit this operation cuts with, picked from My bits.' }, // TASK 1111: its one row. TASK 1131: the tabs are icons: each tab's hint starts with its name
  tabGeometry: { label: 'Geometry', hint: 'Geometry: where the operation cuts: the area it works in, how close to the walls, and how the part is held in place (tabs or a thin skin).' },
  tabSupports: { label: 'Supports', hint: 'Supports: material left standing across the carved area so the Origin’s base keeps resting on wood: columns or ribs, their grid, and who cuts them off.' }, // TASK 1131: a Roughing's Supports rows (TASK 1122) on their own tab
  tabHeights: { label: 'Heights', hint: 'Heights: how deep it goes: where the cutting starts and stops.' },
  tabPasses: { label: 'Passes', hint: 'Passes: how the material comes off: the levels, the step down, what is left on the walls and the smoothing.' },
  // TASK 810 (owner turn 2656): Roughing's MACHINING BOUNDARY (a part with levels): where the roughing may cut is the user's choice, no longer fixed
  boundary: { label: 'Boundary', hint: 'The outline Roughing works inside. The tool rule and the offset below say how close the bit may come to it.', items: [...ROUGH_BOUNDARY.kinds.map((k) => `boundary:${k.id}`), 'boundaryShape'] },
  boundaryNoStock: { label: 'Stock', hint: 'Not available: this design has no Stock. Mark a closed shape as Stock (its cut type) to work inside the board.' },
  boundaryShape: { label: 'Boundary shape', hint: 'The closed shape Roughing works inside. Press Pick, then click a closed shape in Prepare. It follows the shape when you edit it.' },
  boundaryPick: { label: 'Pick', hint: 'Then click a closed shape in Prepare: it becomes the boundary. A click on empty space cancels.' },
  boundaryPickCancel: { label: 'Cancel pick', hint: 'Stops picking: the boundary stays as it was.' },
  boundaryTool: { label: 'Tool', hint: 'Where the bit may go at the boundary: kept inside it, its centre on it, or out past it.', items: ROUGH_BOUNDARY.tools.map((t) => `boundaryTool:${t.id}`) },
  boundaryOffset: { label: 'Boundary offset', hint: 'Moves the boundary out (positive) or in (negative) before the tool rule. Empty = calculated: the wall allowance plus three quarters of the bit, which with Outside clears a band two bits wide round the part.' },
  // TASK 810: the HEIGHTS of a Roughing / Contour: only a band of depths is cut
  topDepth: { label: 'Top', hint: 'Where the cutting starts, as a depth below the surface: the levels at or above it are not cut (for example, already cleared by another operation). Empty = the surface.' },
  floorAllowance: { label: 'Floor allowance', hint: 'Left above the Depth: the deepest level stops this much higher, for a later pass to finish. Separate from the wall allowance. 0 = none.' },
  wallSide: { label: 'Wall side', hint: 'Which side of the shape the walls are cut on, for a shape whose model does not say it (a drawn shape). Inside: the walls of a hollow; On line: the bit centred on the outline; Outside: the outline of a part.', items: ['wallSide:inside', 'wallSide:online', 'wallSide:outside'] }, // TASK S2; TASK 1075: On line
  walls: { label: 'Walls', hint: 'Which walls the Contour finishes. Sloped only skips the pass whose outline is the shape’s own outline (the straight wall an Outside or Inside cut already makes). Until you pick, it is All.', items: CONTOUR_WALLS.choices.map((w) => `walls:${w.id}`) }, // TASK 810
  roughLayout: { label: 'Layout', hint: 'How the levels are cut. The Origin cuts every path from the surface down.', items: ['roughLayout:terraces', 'roughLayout:nested'] },
  roughOrder: { label: 'Order', hint: 'Which level of each area is cut first. Each area is finished before the next; the paths are the same either way.', items: ROUGH_ORDER.choices.map((c) => `roughOrder:${c.id}`) }, // TASK 1077
  // TASK 775 (owner ruling: a closed loop has no start point on the Origin): the 770 / owner wording
  loop: { label: 'Loop', hint: 'Joins the clearing and the last wall pass into one closed path. Every depth pass then cuts in the same direction; with Loop off, AutoPass runs back along the path, so the direction alternates. The wall is then exact only for the bit size set here.' },
  rasterAngle: { label: 'Raster angle', hint: 'The direction of the back-and-forth passes: 0° runs left to right, 90° up and down. Auto aligns the passes along each pocket’s long side.' },
  adaptiveSteps: { label: 'Adaptive stepping', hint: 'Places the steps by how far they may stray from the slope: more steps where it is nearly flat, fewer where it is steep.' },
  stepDepth: { label: 'Step depth', hint: ({ contour } = {}) => (contour ? 'How much deeper each contour pass goes. Smaller passes follow the slope more closely but take more cuts.' : 'How much deeper each step goes. Smaller steps follow the slope more closely but take more cuts.') }, // TASK 792: a Contour's fine step
  stepDeviation: { label: 'Resolution', hint: 'The most the steps may stray from the true slope. Finer gives more steps.' },
  adaptiveHeights: { label: 'Adaptive heights', hint: 'Lets the app choose every height of the Contour on a relief, and rings over the flatter ground between them, from the Leftover and the bit. Off: a pass every Step depth.' }, // TASK 1124
  leftover: { label: 'Leftover', hint: 'The most wood the Contour may leave on a relief, between two passes. Each level is this much deeper than the last, and the flat ground round each level gets rings close enough for this bit to leave no more than this between them. Smaller follows the model more closely but takes more passes and longer to work out.' }, // TASK 1124
  holdPart: { label: 'Hold part', hint: 'Keeps a cut-out part (or the waste of a hole) from coming loose when the cut goes through.', items: HOLD_PART.modes.map((m) => `holdPart:${m.id}`) },
  tabCount: { label: 'Tab count', hint: 'How many tabs. Auto spaces them along the outline by its length. Drag a tab on the outline to move it (the operation open): its shape then keeps its tabs where they are, and the count stays fixed until you pick Auto or type a count.' },
  tabWidth: { label: 'Tab width', hint: ({ online } = {}) => (online ? 'How long each gap left uncut in the line is; the wood it keeps is this minus the bit diameter.' : 'How long each tab is, along the outline.') }, // TASK 775: an On line cut's tabs are gaps in the line
  holdThickness: { label: 'Tab thickness', hint: 'How much wood each tab keeps, up from the bottom of the cut.' },
  // TASK 1122 (owner 2026-12-05): a Roughing's SUPPORTS (#core/supports.js), on its own Supports tab (TASK 1131; before: the Geometry tab beside Hold part)
  supports: { label: 'Supports', hint: 'Columns or ribs of wood left standing at the full height of the board, so the Origin has something to rest on while it carves. Cut them off by hand afterwards, or let this Roughing cut them last.', items: SUPPORTS.shapes.map((m) => `supports:${m.id}`) },
  columnDia: { label: 'Column diameter', hint: 'How wide every column is.' }, // TASK 1125: the size is global only (no support has its own)
  ribWidth: { label: 'Rib width', hint: 'How wide every rib is.' },
  supportSpacingX: { label: 'Spacing X', hint: 'How far apart the columns are left to right, and the ribs that run up and down.' },
  supportSpacingY: { label: 'Spacing Y', hint: 'How far apart the columns are top to bottom, and the ribs that run left to right.' },
  supportDir: { label: 'Direction', hint: 'Which way the ribs run. Both makes a crossed grid; where two ribs cross they are one piece of wood.', items: SUPPORTS.dirs.map((d) => `supportDir:${d.id}`) },
  supportX: { label: 'Grid X', hint: 'Moves the whole grid left or right, from the middle of the part. Or drag the grid’s handle on the drawing.' },
  supportY: { label: 'Grid Y', hint: 'Moves the whole grid up or down, from the middle of the part. Or drag the grid’s handle on the drawing.' },
  supportBy: { label: 'Cut off', hint: 'How the supports go once the carving is done. Tap a support on the drawing to change just that one.', items: ['supportAllHand', 'supportAllShaper'] },
  supportAllHand: { label: 'All by hand', hint: 'Every support stays standing; cut them off by hand afterwards.' },
  supportAllShaper: { label: 'All with the Shaper', hint: 'This Roughing cuts every support itself, in its last passes, after everything else. The part’s Contour then finishes those spots like the rest.' },
  supportByHand: { label: 'By hand', hint: 'This support stays standing; cut it off by hand afterwards.' },
  supportByShaper: { label: 'With the Shaper', hint: 'This Roughing cuts this support in its last passes.' },
  supportRemove: { label: 'Remove', hint: 'No support here (Delete key does the same).' },
  supportEdited: { label: 'Edited supports', hint: 'How many supports you moved or removed on the drawing.', items: ['supportsReset'] },
  supportsReset: { label: 'Reset supports', hint: 'Puts every support back on the grid: moved and removed ones too. How each is cut off is kept.' },
  supportFile: { label: 'Supports in their own file', hint: 'Writes this Roughing’s passes that cut the supports (With the Shaper) as a file of their own, to cut when you are ready. Off: they are the last passes of its file.', items: ['supportFile:off', 'supportFile:on'] },
  supportHandle: { label: 'Grid', hint: 'Drag to move the whole grid.' },
  skinThickness: { label: 'Skin thickness', hint: 'How thick the layer left at the bottom is.' }, // the holdThickness row with Onion skin
  cutOffset: { label: 'Offset', hint: ({ contour } = {}) => (contour ? 'Moves every wall pass this far from the wall: a positive offset leaves that much wood on every wall for a later pass, a negative one cuts further in. The arrows button switches the side. On line ignores it.' : 'Moves the cut this far from the line, toward its waste side: a part comes out bigger, a hole or pocket smaller. The arrows button switches the side. On line cuts ignore it.') }, // TASK 1075: on a Contour
  toolBit: { label: 'Tool', hint: 'A bit from My bits. The operation keeps its own copy of the bit: a bit changed in My bits later shows Changed in My bits here, and Update takes its new settings; a deleted bit changes nothing.' }, // TASK 842; TASK 1085: the copy's Changed / Update; TASK 1111: the row is "Tool", My bits only (no Custom)
  // TASK 1111 (owner 2026-12-03: "remove custom bit and let toolpath break, ask to change bit"): an operation without a bit makes no toolpath and asks for one (its card's
  // Tool row and its Operations list row: the same words)
  bitMissing: { label: 'Choose a tool', hint: 'This operation has no tool: it makes no toolpath and is left out of the export until you choose one from My bits.' },
  // TASK 1085 (BUG-730): an operation whose copy of its bit differs from the bit in My bits now (tool-table.js bitCopyState 'changed'): the card's Tool row and the
  // Operations list row's mark say it (the same words), the card's Update takes the bit's new settings
  bitChanged: { label: 'Changed in My bits', hint: 'This bit was changed in My bits after the operation took its copy. The operation still cuts with its copy until you press Update.' },
  bitUpdate: { label: 'Update', hint: 'Takes the bit’s settings from My bits now.' },
  toolTableEdit: { label: 'Edit my bits…', hint: 'Add, change, duplicate or delete your bits. They are saved for all your designs.' },
  // ── TASK 842 / 852: the My bits window ──
  toolTable: { label: 'My bits', hint: 'Your bits, for all your designs. Pick one in an operation’s Tool row; the operation keeps its own copy of it.' },
  ttAdd: { label: 'New bit', hint: 'A bit of your own, when the catalogue does not have it: pick its type (it stays that type), then its sizes and its name.' }, // TASK 1112: the catalogue leads
  ttName: { label: 'Name', hint: 'What the operations and the tool changes call it, e.g. “1/8 upcut”.' },
  ttType: { label: 'Type', hint: 'The shape of its tip, picked when the bit was made: it never changes. Each type has only the sizes it needs.' }, // TASK 1112
  ttUnit: { label: 'Unit', hint: 'The unit its sizes are typed and shown in, whatever the document uses. Fractions such as 1/8 or 1 1/2 work too.' },
  ttDiameter: { label: 'Diameter', hint: 'The cutting diameter. It is written to the file as the bit diameter.' },
  ttAngle: { label: 'Angle', hint: 'The V-bit’s included angle: the whole V, tip to both sides.' },
  ttTipWidth: { label: 'Tip width', hint: 'The flat at the V\u2019s point (engraving bits have a tiny flat tip). Used to plan pocket clearing if you cut a pocket with it.' },
  ttTipDiameter: { label: 'Tip diameter', hint: 'The diameter of the tip (twice the ball’s radius on a ball tip). It is written to the file as the bit diameter: the tip is what cuts on the line at the bottom of a cut.' },
  ttTaperAngle: { label: 'Taper angle (per side)', hint: 'How much each side of the cone leans from the bit’s axis.' },
  ttCornerRadius: { label: 'Radius', hint: 'The radius of the bit’s rounded lower corners, up to half the diameter (half the diameter is a ball nose). The flat floor is the diameter minus two radii.' }, // TASK 1112: a bowl bit's Diameter and Radius
  ttCatalogue: { label: 'Add from catalogue', hint: 'Common bits, ready to add: pick the ones you own. A bit you add keeps its sizes; you can still name it, give it a cutting length, a step depth and notes, or delete it.' }, // TASK 1081, TASK 1112
  ttCatalogueTitle: { label: 'Common bits', hint: 'One tab per type of bit. Nothing is added until you press its Add.' },
  ttPreset: { label: 'Pre-programmed bit: its size can’t be changed. Duplicate it to make your own.', hint: 'This bit came from the catalogue (or is one of the bits you started with): its type and sizes are the real bit’s. Its name, cutting length, step depth and notes are yours to change. Duplicate makes a copy whose sizes you can change.' }, // TASK 1112
  ttCatalogueAdd: { label: 'Add', hint: 'Adds a copy of this bit to My bits.' },
  ttCatalogueIn: { label: 'In My bits', hint: 'My bits already has a bit of this type and these sizes (whatever its name).' },
  ttCatalogueDone: { label: 'Done', hint: 'Back to the list of My bits.' },
  ttPickType: { label: 'Pick the bit’s type', hint: 'Each type is a template for a kind of bit: pick the one that matches yours, then fill in its sizes.' },
  ttShankDiameter: { label: 'Shank diameter', hint: 'Where the cone stops widening: the bit is never wider than its shank.' },
  ttCutLength: { label: 'Cutting length', hint: 'How deep the flutes reach. An operation deeper than this shows a note. Leave it empty if you do not know it.' },
  ttStepDepth: { label: 'Step depth', hint: 'How much deeper each Roughing step goes with this bit: a Roughing that picks it starts from this, and you can still type another there. Empty: the bit’s diameter (a tapered bit: its tip), as the Origin’s pass depth.' }, // TASK 1104
  ttNotes: { label: 'Notes', hint: 'Anything you want to remember about this bit.' },
  ttCancel: { label: 'Cancel', hint: 'Back to the list without saving.' },
  ttSave: { label: 'Save', hint: 'Saves the bit to My bits.' },
  // TASK 1085: saving a changed bit that operations of the open design use: the question's two answers
  ttCopiesUpdate: { label: 'Update', hint: 'Each of these operations takes the bit’s new settings (one undo step).' },
  ttCopiesKeep: { label: 'Keep their copy', hint: 'Nothing changes: the operations keep their copy of the bit and show Changed in My bits.' },
  vbitPocketNote: { label: 'V-bit pocket', hint: ({ passes, tip } = {}) => (passes != null && tip ? `V-bit pocket: ${passes} ${passes === 1 ? 'pass' : 'passes'} per depth with a ${tip} tip` : 'V-bit pocket: clearing passes per depth planned with the tip width.') },
  pocketScallopNote: { label: 'Pocket floor', hint: ({ flat, scallop } = {}) => (flat != null && scallop != null ? `Flat width ${flat} per pass; scallop ${scallop} between passes` : 'Flat width each pass leaves and scallop height between passes at the current stepover.') },
  // ── the Export step's side cards ──
  // TASK 880: + what the board is (stock-card.js boardOf), the note that was laid out under the field
  stockThickness: { label: 'Thickness', hint: ({ board } = {}) => `The thickness of your board, for the 3D preview only. It is not written to the file. ${STOCK_BOARD_NOTES[board] || STOCK_BOARD_NOTES.bounds}` },
  material: { label: 'Material', hint: 'The look of the board in the 3D preview only.' },
  generateSvg: { label: 'Generate Shaper SVG', hint: 'Saves the Shaper SVG of your cuts to this computer, to put on the Origin by USB stick or ShaperHub.' },
  syncShaperHub: { label: 'Sync to ShaperHub', hint: 'Sends the file to your ShaperHub My Files with your Shaper login, so the Origin gets it over Wi-Fi.' },
  openShaperHub: { label: 'Open ShaperHub (My Files)', hint: 'Opens your ShaperHub files in a new browser tab.' },
  download: { label: 'Download', hint: 'Saves the Shaper SVG of your cuts to this computer (the same file as Generate Shaper SVG).' }, // the drawer's entry (a sidebar action: its tooltip)
  // ── TASK 772: Prepare Operations, Direction legend, Export toolbar/Cuts, and Sync to ShaperHub ──
  operations: { label: 'Operations', hint: 'Cut order sent to the Origin: drag a grip (or hold a row on touch) to reorder, tap to select, or tap the bin to clear.' },
  dirLegend: { label: 'direction: conventional (Shaper Origin)', hint: 'The moving dashes show the conventional cutting direction along closed shapes so the Origin keeps a clean wall finish.' },
  reviewCuts: { label: 'Cuts', hint: 'Assigned operations in job order: click one to highlight it and focus its cut depth details.' },
  reviewThreeD: { label: '3D', hint: 'Show the finished workpiece relief in interactive 3D.' },
  reviewTwoD: { label: '2D', hint: 'Inspect the flat exported Shaper SVG paths and colour coding.' },
  reviewPaths: { label: 'Paths', hint: 'Show every path written to the exported SVG as a stroke with each cut’s dashed bit-centre path and cutting direction marks.' },
  reviewReset: { label: 'Reset', hint: 'Return the 3D camera to the default angled overview.' },
  reviewTop: { label: 'Top', hint: 'Look straight down from above at the workpiece and paths.' },
  reviewFit: { label: 'Fit', hint: 'Frame the entire board and all cuts inside the view.' },
  // ── TASK 801 (owner turns 2555, 2608, 2667-2668): the Export step's Simulate panel (export-sim.js, over the view), VCarve's Preview toolpaths panel ──
  simulate: { label: 'Simulate', hint: 'Plays the cuts in order on a virtual board, in the view shown (3D, 2D or Paths). The board keeps what each preview cut until Reset preview.' },
  simOperation: { label: 'Operation', hint: 'The operation Preview selected cuts.' },
  simPreviewSelected: { label: 'Preview selected', hint: 'Cuts the chosen operation into the board as it is now (after the earlier previews).' },
  simPreviewAll: { label: 'Preview all', hint: 'Cuts every ticked operation into the board, in the Operations list order.' },
  simReset: { label: 'Reset preview', hint: 'Back to the uncut board. After a reorder of the Operations list, Reset then Preview all shows the new order.' },
  simPlay: { label: 'Play / Pause', hint: 'Plays or pauses the preview.' },
  simPrev: { label: 'Previous operation', hint: 'Goes back to the start of this operation, or of the one before.' },
  simNext: { label: 'Next operation', hint: 'Goes to the start of the next operation.' },
  simSpeed: { label: 'Speed', hint: 'How fast the preview plays. At 1× every ticked operation together takes about 40 seconds.' },
  simAnimate: { label: 'Animate', hint: 'Off: a preview shows its result at once, without playing.' },
  simMore: { label: 'More', hint: 'The operation Preview selected cuts, Animate, Show passes and what the preview shows. Folded on a phone so the drawing stays in sight.' }, // TASK 801c
  // TASK 1092: the Fusion panel's machined part (fusion-part.js; the Fusion panel only)
  simShowInFusion: { label: 'Show in Fusion', hint: 'Shows the machined part in Fusion as solid wood: the finished part (every ticked operation cut), updated after each change. While a preview plays, Fusion steps through it (after each operation, each level of a Roughing or Contour) and shows the finished part again at its end or on Reset preview.' },
  fusionPartDetail: { label: 'Fusion part detail', hint: 'The size of one cell of the part shown in Fusion. Finer = slower to make and send, and more Fusion memory.' },
  simPasses: { label: 'Show passes', hint: 'Shows each path the bit has cut as a see-through volume in its operation’s colour, from the board’s top to the path’s depth: where passes overlap, the colour is darker.' },
  syncFolder: { label: 'Destination Folder', hint: 'Sign in once to browse My Files folders, pick where the file uploads, or add a subfolder. Session stays in tab memory only.' },
  syncNewFolder: { label: 'New folder', hint: 'Create a subfolder inside the ShaperHub folder currently open.' },
  syncFilename: { label: 'File Name (on Origin)', hint: 'Name shown on your Origin screen: defaults to your design name and ends with .svg.' },
  // TASK 884: the Sync dialog's switch; its hint is the line under it (what it does now: the file and folder it replaces, or what it needs)
  // TASK 886 (owner turns 3647-3648): the switch's label is "Autosend" (was "Keep ShaperHub up to date")
  keepHubUpToDate: { label: 'Autosend', hint: ({ signedIn = true, split = false, name = '', place = '' } = {}) => (!signedIn ? 'Needs a sign-in for this session.'
    : split ? 'The export is split into several files: each Generate replaces each of them on ShaperHub once it has been sent.' // TASK 888
    : name ? `Each Generate replaces ${name} in ${place} on ShaperHub.` : 'Each Generate replaces the file last sent with the operations ticked now: send it once first.') },
  rememberLogin: { label: 'Remember login on this computer', hint: 'Saved as plain text in this app’s storage on this computer. Untick to delete it.' }, // TASK 886: the sign-in's checkbox; its hint is the line under it
  keepHubSignIn: { label: 'ShaperHub not updated', hint: 'ShaperHub not updated: sign in with Sync to ShaperHub to keep it up to date.' }, // TASK 884: a Generate with the switch on and no sign-in this session
  // ── TASK 790: Open STL (the drawer) and the STL card (Prepare); TASK 897: any 3D mesh (STL, OBJ, 3MF: mesh-formats.js) ──
  insertStlTool: { label: 'Mesh', hint: 'Insert 3D mesh: adds a 3D part (an STL, OBJ or 3MF file) as one more relief, its own Roughing, placed clear of the other shapes. Nothing else changes.' }, // TASK 841: the Prepare toolbar's INSERT section
  openStl: { label: 'Open 3D mesh…', hint: 'Opens a 3D part (an STL, OBJ or 3MF file) as a relief to carve from the top: one part, roughed level by level, and the board thickness. It replaces the design.' }, // TASK 807
  insertStl: { label: 'Insert 3D mesh…', hint: 'Adds a 3D part (an STL, OBJ or 3MF file) to the design as one more relief: its own Roughing, level by level, placed in the view clear of the other shapes. Nothing else changes, the board thickness included.' }, // TASK 841
  stlCard: { label: 'Mesh', hint: 'The 3D part this relief was sliced from (the selected relief), its file and format. A change of Up, Units, its size or its Z position is shown first; OK slices it again and replaces that part where it is; Undo brings the previous one back.' }, // TASK 841: one per relief; TASK 1126: OK applies
  stlUp: { label: 'Up', hint: 'Which side of the part faces up, toward the bit. Only what can be reached from that side is cut.' },
  stlOrient: { label: 'Orient…', hint: 'Shows the part in 3D: click the face that sits on the bed (any face, any angle) and the part turns to rest on it. Done shows the new side on the card; its OK slices it again; Cancel leaves it as it was.' }, // TASK 808; TASK 1126: Done is a change of the card
  stlUnits: { label: 'Units', hint: 'What one unit in the file is: STL and OBJ files do not say; a 3MF says its unit, and is read in it.' }, // TASK 897
  stlSize: { label: 'Size', hint: 'The part as sliced: width × length × height. Type a size to scale the part. An opened part’s height is the board thickness too; an inserted one leaves the board as it is.' }, // TASK 841; TASK 1108: editable
  // TASK 1108: the three size fields and the link between them
  stlWidth: { label: 'Width', hint: 'The part’s width, left to right as it lies on the board. Type one to scale it.' },
  stlLength: { label: 'Length', hint: 'The part’s length, front to back as it lies on the board. Type one to scale it.' },
  stlHeight: { label: 'Height', hint: 'The part’s height, from the board up. Type one to make the relief shallower or deeper.' },
  stlZ: { label: 'Z position', hint: 'Moves the part up or down in the board. 0: its top is at the board’s top. Below 0: it sinks in, only its upper part is carved, and what falls below the board’s bottom is cut through. Above 0: its top is cut flat at the board’s surface and its bottom rises with it (the wood under it stays).' }, // TASK 1121
  stlPending: { label: 'Not applied yet', hint: 'Not applied yet: the canvas shows the part’s new outline. OK slices the part again (one step of Undo); Cancel puts it back.' }, // TASK 1126
  stlOk: { label: 'OK', hint: 'Slices the part again with these settings and replaces it where it is: one step of Undo. Its operations follow.' }, // TASK 1126
  stlCancel: { label: 'Cancel', hint: 'Puts the card back as the part is. Nothing is sliced.' }, // TASK 1126
  stlLink: { label: 'Keep proportions', hint: 'On: a new width, length or height scales the whole part the same, keeping its shape. Off: only that size changes (e.g. the height alone, for a shallower or deeper relief).' },
  fusionSwitchDesign: { label: 'Switch design', hint: ({ doc } = {}) => `Switch back to ${doc || 'that design'} in Fusion to edit this operation.` },
};

/** The hints of the choices, by parameter then choice id (their labels are their own declarations': CHOICE_SOURCES). */
const CHOICE_HINTS = {
  cutType: {
    online: 'The centre of the bit follows the line. For grooves and engraving, on open lines too.',
    guide: 'Not cut. Shown on the Origin as a reference.',
    interior: 'Cuts just inside a closed shape, for holes and openings. The Origin keeps the bit inside the line.',
    pocket: 'Clears the whole inside of a closed shape down to the depth.',
    roughing: 'Clears the part level by level, leaving an allowance on the walls for a Contour.', // TASK 792: replaced the stepped types
    exterior: 'Cuts just outside a closed shape, for parts you keep. The Origin keeps the bit outside the line.',
    stock: 'The outline of your board. Not cut: it sets the board in the 3D preview and goes in the file as a guide. There is one Stock per document: a new one replaces it.', // TASK 878: was the Stock moved notice
    contour: 'Finishes the sloped walls: a pass along them at every fine step, no clearing.', // TASK 792
  },
  boundary: { // TASK 810
    silhouette: 'The outline of the part seen from above.',
    box: 'The rectangle round the part seen from above.',
    stock: 'The outline of the Stock (your board).',
    shape: 'A closed shape you pick in Prepare.',
  },
  boundaryTool: { // TASK 810
    inside: 'The bit stays inside the boundary: its edge reaches the line.',
    on: 'The centre of the bit reaches the line: half the bit goes past it.',
    outside: 'The bit may go out past the boundary until its edge just touches the line from outside.',
  },
  walls: { // TASK 810
    all: 'A pass at every level, the straight walls too.',
    sloped: 'Skips the pass along the shape’s own outline: the sloped walls only.',
  },
  sculptedOn: { // TASK 898 (owner turn 3703)
    floor: 'Its bottom on the board’s bottom: the Roughing first takes off the wood above it.',
    top: 'Its top at the board’s top: the wood under it stays.',
  },
  wallSide: { // TASK S2
    inside: 'The walls inside the shape: a hollow, a pocket.',
    online: 'The bit centred on the shape’s outline, as an On line cut.', // TASK 1075
    outside: 'The walls outside the shape: the outline of a part.',
  },
  splitFiles: { // TASK 888
    off: 'One file: this operation is written with the others.',
    depth: 'A new file every so deep: each file holds the levels of one band of depth.',
    levels: 'A new file every so many levels.',
  },
  roughLayout: { // TASK 792 (owner turn 2604)
    terraces: 'Each spot cut once, to its own depth: no passes through air. Best on deep or gentle reliefs.',
    nested: 'One pocket per level over everything that goes at least that deep: fewer, bigger paths. Best on steep or blocky parts.',
  },
  roughOrder: { // TASK 1077 (owner, 2026-11-30)
    shallow: 'Each area’s top level is cut first, then the levels below it.',
    deepest: 'Each area’s deepest level is cut first, then the levels above it; the top stays whole longest for the Origin to ride on. Set the depth passes on the Origin as usual.',
  },
  clearing: {
    freehand: 'You clear it by hand on the Origin, inside the outline.',
    linked: 'Rings from the middle outward, joined into one path (more if the pocket narrows or has islands).',
    raster: 'Straight back-and-forth passes, then one pass around the edge to clean up their ends.',
    morphed: 'One smooth spiral that grows into the shape of the pocket. Not for pockets with islands or narrow necks.',
  },
  cutterShape: {
    endmill: 'Flat tip: flat floors and square walls.',
    ballnose: 'Rounded tip: rounded grooves and soft floor edges.',
    vbit: 'Pointed tip, for V-grooves and chamfers.',
    taperball: 'A small rounded tip on a cone: fine 3D detail with a strong shank. Comes from My bits.', // TASK 842
    taperflat: 'A small flat tip on a cone: fine detail with a strong shank. Comes from My bits.',
    bowl: 'Flat bottom with rounded corners (its radius): a flat floor and a softly rounded edge. Comes from My bits.', // TASK 852
  },
  supports: { // TASK 1122
    off: 'No supports: the whole area is carved.',
    columns: 'Round columns on a grid.',
    lines: 'Straight ribs across the area: a rail for the Origin to slide on.',
  },
  supportDir: { // TASK 1122
    x: 'Ribs running left to right.',
    y: 'Ribs running up and down.',
    both: 'Both ways: a crossed grid.',
  },
  supportFile: { // TASK 1122
    off: 'One file: the support passes come last in it.',
    on: 'The support passes in a file of their own.',
  },
  holdPart: {
    off: 'Nothing holds it: the part comes free when the cut goes through.',
    tabs: 'Leaves small bridges of wood; cut them by hand afterwards.',
    skin: 'Leaves a thin layer at the bottom all the way round; free the part with a knife or a flush-trim bit.',
  },
};
/** Where each choice's label is declared (the one source of those labels). */
const CHOICE_SOURCES = {
  cutType: CUT_TYPES.map((t) => ({ id: t.id, label: t.menuLabel })),
  clearing: CLEARING_CHOICES.map((c) => ({ id: c.id, label: c.label })),
  cutterShape: CUTTER_SHAPES.map((s) => ({ id: s.id, label: s.label })),
  holdPart: HOLD_PART.modes.map((m) => ({ id: m.id, label: m.label })),
  roughLayout: ROUGH_LAYOUT.layouts.map((l) => ({ id: l.id, label: l.label })), // TASK 792: Roughing's layout
  roughOrder: ROUGH_ORDER.choices.map((c) => ({ id: c.id, label: c.label })), // TASK 1077: Roughing's order
  splitFiles: SPLIT_FILES.modes.map((m) => ({ id: m.id, label: m.label })), // TASK 888: Split into files
  boundary: ROUGH_BOUNDARY.kinds.map((k) => ({ id: k.id, label: k.label })), // TASK 810: Roughing's boundary
  boundaryTool: ROUGH_BOUNDARY.tools.map((t) => ({ id: t.id, label: t.label })), // TASK 810: its tool rule
  walls: CONTOUR_WALLS.choices.map((w) => ({ id: w.id, label: w.label })), // TASK 810: a Contour's which walls
  wallSide: CONTOUR_WALL_SIDES.map((w) => ({ id: w.id, label: w.label })), // TASK S2: a Contour's own wall side
  sculptedOn: SCULPTED_ON.choices.map((c) => ({ id: c.id, label: c.label })), // TASK 898: the Stock's Sculpted parts sit on
  supports: SUPPORTS.shapes.map((m) => ({ id: m.id, label: m.label })), // TASK 1122: a Roughing's supports
  supportDir: SUPPORTS.dirs.map((d) => ({ id: d.id, label: d.label })), // TASK 1122: the ribs' direction
  supportFile: [{ id: 'off', label: 'Off' }, { id: 'on', label: 'On' }], // TASK 1122: the supports' own file
};

/** The id of a choice's entry: `<parameter>:<choice id>`. */
export const choiceId = (param, id) => `${param}:${id}`;

// TASK 880: what the 3D board is (stock-card.js boardOf), said in the Thickness label's tooltip
const STOCK_BOARD_NOTES = {
  bounds: 'No Stock loop: the board is the design bounds + margin.',
  'loop-set': 'The board is your Stock loop; set its thickness in Prepare.',
  'loop-unset': 'The board is your Stock loop; no thickness set on it, so the default applies. Set it in Prepare.',
};
/** THE table: every parameter, then every choice of a parameter (label from its declaration, hint from CHOICE_HINTS). */
export const PARAM_HINTS = Object.freeze(Object.fromEntries([
  ...Object.entries(PARAMS),
  ...Object.entries(CHOICE_SOURCES).flatMap(([param, list]) => list.map((c) => [choiceId(param, c.id), { label: c.label, hint: CHOICE_HINTS[param][c.id] }])),
].map(([id, e]) => [id, Object.freeze({ ...e })])));

/** An entry's label. Throws on an unknown id (a row with no entry is a bug, never a blank). */
export function hintLabel(id) {
  const e = PARAM_HINTS[id];
  if (!e) throw new Error('param-hints: no entry ' + id);
  return e.label;
}
/** An entry's hint text in a context ({ loop }: the card's record). */
export function hintText(id, ctx = {}) {
  const e = PARAM_HINTS[id];
  if (!e) throw new Error('param-hints: no entry ' + id);
  return typeof e.hint === 'function' ? e.hint(ctx) : e.hint;
}
