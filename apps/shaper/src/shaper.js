// Shaper Origin cut-type encoding — the single source of truth.
//
// Shaper encodes the cut operation in an element's fill/stroke COLOR, and
// (optionally) in explicit shaper:* attributes. Shaper's own docs show the
// colors as swatches rather than hex; the hex values below are the de-facto
// community encoding used by Shaper Studio and the common converters.
// If a value is ever wrong for your Origin, fix it HERE — everything reads
// from this table.

import { parse as parseUnit } from '#core/units.js';
import { POCKET_CLEARING } from '#core/pocket-clearing.js'; // TASK 745: the Clearing choices of the Pocket card
import { levelsCutAs, hasLevels } from '#core/stepped-cut.js'; // TASK 792: the plain type a Roughing / Contour level is cut as
import { exportForm } from '#core/origin-rules.js'; // TASK 803: the namespace and the attribute prefix are the Origin rules' (one declaration for the exporter and this reader)

const SHAPER_NS = exportForm('namespaces').shaper;
const ATTR_PREFIX = exportForm('attrPrefix');

// Hex is UPPERCASE to round-trip byte-for-byte with Shaper's own exporter.
// Match is case-insensitive (see classify), so lowercase input still works.
//
// fill/stroke = the EXPORT encoding (black/white/gray/blue — never change these here; the SVG export reads them).
// SP1f adds three DECLARED-but-additive fields used only by Shaper's Prepare tab (they never touch export):
//   targetKind  — 'region' (acts on a closed area) | 'path' (acts on a single vector). Drives the gating rule:
//                 a LOOP target accepts all 5; an EDGE target accepts only the 'path' types (online/guide).
//   menuLabel   — the cut-menu label (matches Shaper's wording).
//   autoOffsetFraction — TASK 452: the Origin keeps a pocket's cutter this fraction of the cutter diameter BACK from the wall
//                 automatically ("Pocketing procedure": "Origin automatically adds a small offset when performing a pocket cut,
//                 allowing you finish up the edge with an Inside cut", "equal to 1/4th of the specified cutter diameter" since the
//                 Napa software). The user's own cutOffset ADDS to it. Declared ONCE here; effectiveCutRecord() turns it into
//                 rec.autoOffset (mm) for the preview. The Origin's own offset is never written to the export.
//   params      — TASK 450/450b/456: WHICH cut params the type has, ONE declaration (of cutDepth, cutOffset, toolDia: the shaper:* attributes). Today every type has
//                 all three (cutDepth, cutOffset, toolDia): Shaper Studio shows and writes an offset on On Line too (owner's
//                 screenshot + a real Studio export with shaper:cutOffset="0in" on an On Line path), and a Guide keeps them (its
//                 type can be changed ON THE TOOL later and the params travel with the path). The declaration stays so a type
//                 that really lacks a param is a one-line change: the cut card shows only those rows, the export writes only
//                 those attributes, the preview ignores the rest (a value stored for a missing param is never migrated).
//   offsetMovesCut — TASK 456: `false` = a stored offset does NOT move the cut: Studio still draws an On Line band CENTRED on the
//                 line with an offset typed in (Shaper: "offsets are not an option" for On Line). The card still shows the field and
//                 the export still writes it (Studio parity); only the PREVIEW (effectiveCutRecord) ignores it.
//   icon        — TASK 455: the inline SVG inner markup (16x16, currentColor) shown in the cut card dropdown. The Prepare preview colours
//                 are CSS tokens in apps/shaper/index.html (--sk-prep-*), not hex fields on the record (the export fill/stroke stay).
// TASK 742: HOLD PART (#core/hold-part.js): the plain Outside / Inside cuts declare its card rows: `holdPart` (Off | Tabs | Onion skin), and for
// Tabs `tabCount` (Auto | a number) and `tabWidth`, for both `holdThickness` (the tab / skin thickness). Never written to the export as attributes
// (shaperAttrs writes only cutDepth / cutOffset / toolDia); the exporter cuts the record through the one derivation (deriveCuts). On line also takes these rows
// (its tabs are gaps left uncut, #core/hold-part tabsHaveThickness).
export const HOLD_PARAMS = ['holdPart', 'tabCount', 'tabWidth', 'holdThickness'];
// TASK 745: the PROGRAMMED POCKET (#core/pocket-clearing.js): the plain Pocket declares its card rows: `clearing` (Freehand | Spiral | Raster | Morphed
// spiral; TASK 749: Spiral replaced Concentric) and for a computed pattern `stepover` (% of the bit), `finishAllowance`, `loop` (TASK 750: the whole pocket as closed loops,
// the finish turn in them; the step-downs are the Origin's Pass Depth / AutoPass) and, for Raster, `rasterAngle`.
// Never written to the export as attributes (shaperAttrs writes only cutDepth / cutOffset / toolDia); the exporter cuts the record through the one
// derivation (deriveCuts), which writes a programmed pocket as on-line paths + the finish pass (an inside cut, islands as outside cuts).
// TASK 888: a Roughing's / Contour's "Split into files" (split-files.js SPLIT_FILES: the mode, and each mode's number); export only (the paths never change)
const SPLIT_PARAMS = ['splitFiles', 'splitDepth', 'splitLevels'];
// TASK 1122: a Roughing's SUPPORTS (#core/supports.js: columns / ribs left standing so the Origin keeps resting on wood; a part with levels only): `supports` (Off | Columns |
// Lines), `columnDia` / `ribWidth`, `supportSpacingX` / `supportSpacingY`, `supportDir` (Lines), the grid position `supportX` / `supportY`, `supportBy` (how every support
// goes: by hand / with the Shaper) and `supportFile` (the Shaper-cut supports' passes in their own file: export only, as Split into files). The per-support edits are the
// membership's (`supportEdits`, cut-plan.js), as a hold's dragged tabs.
const SUPPORT_PARAMS = ['supports', 'columnDia', 'ribWidth', 'supportSpacingX', 'supportSpacingY', 'supportDir', 'supportX', 'supportY', 'supportBy', 'supportFile'];
const CLEARING_PARAMS = ['clearing', 'stepover', 'loop']; // TASK 750: `loop` = true | false (default off), any programmed pattern; TASK 778: pockets get a start mark; TASK 1153 (e): no Finish allowance / Raster angle rows (fixed: the unit's default, Auto; cut-plan.js pocketFixed)
// TASK 812 (docs/OPERATIONS-MODEL.md 1.5): `fields` = the SETTINGS an operation of this type is made of, in the operation key's order: the ONE declaration of which settings
// belong to which type (operations.js settingsOf reads it: each field's value is computed there, once; the cut card asks cutTypeHasField). [] = none (the Stock: one per
// document). TASK S1 (advisor ruling 1): the Guide declares its Depth / Offset / Bit (its card rows, written to the file per element): Guides with different values
// are different operations.
// TASK 743: `opRank` = where an OPERATION of this type goes in the DEFAULT operation order (apps/shaper/src/operations.js), lowest first: what is not cut
// (Guide, Stock: 0), then on line (1), pockets (2), inside cuts = the holes (3), and last the outside cuts that free the part (4). A stepped type ranks as
// its plain type (it is cut as terraces of it). Prepare only: never written to the export.
// TASK 801 (owner turn 2608): `passColor` = the colour of the type's PASSES in the Export simulation's 3D view ("Show passes": each played path's swept volume, translucent,
// one colour per operation by its type). A type that is not cut (Guide, Stock) has none.
// TASK 1163 (owner rulings turns 4947-4959, #core profile-model.js OUTLINE_PICK): `outlinePick` = a tap ON THE LINE of a closed shape puts that loop ALONE into an
// operation of this type (the membership's pick 'outline': no automatic holes or islands); a tap inside puts the AREA (as before). A type without it (Stock, Roughing,
// Contour) takes the area whatever is tapped (as before). `areaHoles` = an AREA tapped into an operation of this type is cut as what its name says only: its
// outline goes in (pick 'outline') and the area's direct holes get a NEW operation of the type named here (the Outside's: an Inside), made when the operation's
// edit is confirmed (cut-plan.js areaHolesOperation): no row ever holds a hidden cut of the opposite type.
// TASK 1175 (owner ruling 2026-12-11): `outlineClears` = this type's VECTOR clears its whole inside (the Pocket: no island): the line of a loop lying inside a loop
// whose vector an operation of this type already holds is taken as not selected (cut-plan.js pickRefOf: no membership, the count unchanged); a tap inside it (the area) is unchanged.
export const CUT_TYPES = [
  { id: 'exterior', label: 'Exterior', cutType: 'outside', fill: '#000000', stroke: 'none',    desc: 'Cut out a positive shape (closed paths)',  targetKind: 'region', menuLabel: 'Outside', passColor: '#e11d48', icon: "<rect x='1.5' y='1.5' width='15' height='15' fill='none' stroke='currentColor' stroke-width='1.3' stroke-dasharray='1.8 1.6'/><rect x='5' y='5' width='8' height='8' fill='none' stroke='currentColor' stroke-width='1.5'/><circle cx='16.5' cy='11' r='1.5' fill='currentColor'/>", opRank: 4, outlinePick: true, areaHoles: 'interior', fields: ['depth', 'offset', 'hold'], params: ['cutDepth', 'cutOffset', 'toolDia', ...HOLD_PARAMS] },
  { id: 'interior', label: 'Interior', cutType: 'inside',  fill: '#FFFFFF', stroke: '#000000', desc: 'Cut a through-hole (closed paths)',         targetKind: 'region', menuLabel: 'Inside', passColor: '#ea580c', icon: "<rect x='2' y='2' width='14' height='14' fill='none' stroke='currentColor' stroke-width='1.5'/><rect x='5.5' y='5.5' width='7' height='7' fill='none' stroke='currentColor' stroke-width='1.3' stroke-dasharray='1.6 1.4'/><circle cx='12.5' cy='9' r='1.4' fill='currentColor'/>", opRank: 3, outlinePick: true, fields: ['depth', 'offset', 'hold'], params: ['cutDepth', 'cutOffset', 'toolDia', ...HOLD_PARAMS] },
  { id: 'pocket',   label: 'Pocket',   cutType: 'pocket',  fill: '#7F7F7F', stroke: 'none',    desc: 'Remove material inside to a depth (closed paths)', targetKind: 'region', menuLabel: 'Pocket', passColor: '#16a34a', icon: "<rect x='2' y='2' width='14' height='14' fill='none' stroke='currentColor' stroke-width='1.5'/><path d='M4.5 4.5l9 9M13.5 4.5l-9 9' fill='none' stroke='currentColor' stroke-width='1.2' stroke-dasharray='1.5 1.5'/>", opRank: 2, outlinePick: true, outlineClears: true, fields: ['depth', 'offset', 'clearing'], params: ['cutDepth', 'cutOffset', 'toolDia', ...CLEARING_PARAMS], autoOffsetFraction: 0.25 },
  { id: 'online',   label: 'On-line',  cutType: 'online',  fill: 'none',    stroke: '#7F7F7F', desc: 'Center the cut on the path',               targetKind: 'path',   menuLabel: 'On line', passColor: '#7c3aed', icon: "<rect x='2' y='2' width='14' height='14' fill='none' stroke='currentColor' stroke-width='1.4' stroke-dasharray='1.8 1.6'/><circle cx='16' cy='11' r='1.6' fill='currentColor'/>", opRank: 1, outlinePick: true, fields: ['depth', 'offset', 'hold'], params: ['cutDepth', 'toolDia', ...HOLD_PARAMS], exportParams: ['cutDepth', 'cutOffset', 'toolDia'], offsetMovesCut: false }, // TASK 1153 (a): no Offset row (0 for a new On line: the Origin does not offset an on-line path); a stored offset is kept and still written to the file (exportParams)
  { id: 'guide',    label: 'Guide',    cutType: 'guide',   fill: '#0068FF', stroke: '#0068FF', desc: 'Reference mark, not cut',                  targetKind: 'path',   menuLabel: 'Guide', icon: "<path d='M8 2h8v8M2 8v8h8' fill='none' stroke='currentColor' stroke-width='1.6'/>", opRank: 0, outlinePick: true, drawnOnly: true, fields: ['depth', 'offset', 'bit'], params: ['cutDepth', 'cutOffset', 'toolDia'] }, // TASK 814: `drawnOnly` = the Guide is drawn on the Origin's screen, never cut, so it does not own its loop (#core ownedLoopIds)
  // TASK 472: STOCK = the board itself, drawn as a closed profile in Design and marked here. NOT a cut: the Review extrudes it to its
  // thickness (the one depth row, relabelled: `depthParam` = its entry in param-hints.js, TASK 770). The EXPORT writes it as a GUIDE (owner: "ok guide then": Shaper's docs call a guide
  // "uncuttable", so the stock line can never be cut by accident): the guide's colour and cutType, its thickness in cutDepth, in
  // the same format as every other cut (TASK 774, owner turn 2356: `exportFirst`: written FIRST in the file, before every cut, so what paints the file in order
  // draws the board behind the cuts); `exportParams` = the attributes the exported element carries (a guide keeps all
  // three), `params` = the rows the Prepare card shows. Declared AFTER the guide so classify() (import) reads blue as a GUIDE:
  // re-importing gives a Guide the owner can re-mark Stock.
  { id: 'stock',    label: 'Stock',    cutType: 'guide',   fill: '#0068FF', stroke: '#0068FF', desc: 'The board: this closed profile, extruded to its thickness (shown in Review; exported as a guide)', targetKind: 'region', menuLabel: 'Stock', depthParam: 'stockDepth', exportFirst: true, icon: "<path d='M2 6l6-3.2L14 6 8 9.2z' fill='none' stroke='currentColor' stroke-width='1.5' stroke-linejoin='round'/><path d='M2 6v4l6 3.2L14 10V6' fill='none' stroke='currentColor' stroke-width='1.5' stroke-linejoin='round'/>", opRank: 0, fields: [], params: ['cutDepth', 'sculptedOn'], exportParams: ['cutDepth', 'cutOffset', 'toolDia'] }, // TASK 898: + where a sculpted part sits in it (SCULPTED_ON)
  // TASK 792 (owner turns 2474-2512): ROUGHING and CONTOUR, two OPERATIONS for any part with depth information (an STL's sections, a Fusion region's
  // slope rings, a drawn region: #core/stepped-cut.js, its TASK 792 header). Generated in the app as PLAIN cuts at fixed depths (the Origin sees plain
  // pockets / inside / outside cuts); `levelsOp` = which one (#core deriveCuts; injected into the record by effectiveCutRecord and the exporter).
  //  * Roughing REPLACES the stepped types of TASK 714 (Stepped pocket / inside / outside; owner turn 2512): a stepped record opens as Roughing with
  //    allowance 0 (shaper-doc.js applyShaperDoc), which IS the stepped cut. Offered on every closed region (a drawn pocket = one level); its rows: the
  //    depth, `stepDepth` (#core STEP_DEPTH) or ADAPTIVE stepping (TASK 717: `adaptiveSteps` + `stepDeviation`, a sloped region only), `finishAllowance`
  //    (the allowance left on every wall; TASK S2: a plain setting, 0 to start), the bit;
  //    `roughLayout` (owner turn 2604: Terraces | Nested, #core ROUGH_LAYOUT; a part with levels only); TASK 1077: `roughOrder` beside it (Shallow first | Deepest
  //    first, #core ROUGH_ORDER: the order of each area's levels; a part with levels only).
//  * TASK 809: both declare `smoothing` (a part with levels only): the operation's paths fitted with curves within that tolerance (#core/level-smooth.js).
//  * TASK 810: Roughing declares its MACHINING BOUNDARY (a part with levels only; #core ROUGH_BOUNDARY): `boundary` (+ the picked `boundaryShape`), `boundaryTool`, `boundaryOffset`;
//    both declare their HEIGHTS (#core levelsBand): `topDepth`, `bottomDepth`, `floorAllowance`; Contour its WHICH WALLS (#core CONTOUR_WALLS): `walls`.
//  * TASK 888: both declare SPLIT INTO FILES (split-files.js): `splitFiles` (Off | By depth | By levels), `splitDepth`, `splitLevels`: the export writes the
//    operation's levels in several files (top down); its paths and every view are unchanged.
  //  * TASK S2: Contour is an operation TYPE of its own, in the type menus (greyed on a shape with no part: cut-plan.js typeRefusal); its memberships are the
  //    PARTS' keys (Prepare names them `contour:<key>`); its card has the fine step (`stepDepth`, #core LEVELS.contourStepMm by default), the bit and the cutter
  //    shape. (Before S2 the Contour row of the part's card added it and set the Roughing's allowance: both gone.)
  // fill / stroke = the pocket's / the outside cut's and declared AFTER them, so classify() (import) never reads them. `opRank`: Roughing ranks as a
  // pocket, Contour after (operations.js ranks a levels operation by the cuts it makes, its finish after).
  { id: 'roughing', label: 'Roughing', cutType: 'pocket', fill: '#7F7F7F', stroke: 'none', desc: 'Clear the part level by level, leaving an allowance on the walls', targetKind: 'region', menuLabel: 'Roughing', passColor: '#d97706', levelsOp: 'roughing', depthParam: 'levelsDepth', icon: "<rect x='2' y='2' width='14' height='14' fill='none' stroke='currentColor' stroke-width='1.5'/><path d='M4.5 13.5V10.5h3v-3h3v-3h3' fill='none' stroke='currentColor' stroke-width='1.4' stroke-linejoin='round'/>", opRank: 2, fields: ['depth', 'offset', 'steps', 'stock', 'rest', 'layout', 'order', 'minWidth', 'smoothing', 'boundary', 'heights', 'split', 'supports'], params: ['cutDepth', 'cutOffset', 'toolDia', 'stepDepth', 'adaptiveSteps', 'stepDeviation', 'stockSides', 'stockFloor', 'restMachining', 'restIgnore', 'boundary', 'boundaryOffset', 'topDepth', 'bottomDepth', ...SPLIT_PARAMS, ...SUPPORT_PARAMS], noRows: ['cutOffset'] }, // TASK 1164: ...SPLIT_PARAMS returned; TASK 1154: Stock to leave (sides, floor) replaces the Finish allowance, Offset and Floor allowance rows (a stored Offset or Floor allowance the pair cannot say is kept and honoured: no row); TASK 1122: + its supports; TASK 1153 (b, c): no Layout, Order, Min terrace width, Smoothing, boundary Tool rows
  { id: 'contour', label: 'Contour', cutType: 'outside', fill: '#000000', stroke: 'none', desc: 'Finish the sloped walls at a fine step, along the walls', targetKind: 'finish', menuLabel: 'Contour', passColor: '#0284c7', levelsOp: 'contour', depthParam: 'levelsDepth', icon: "<path d='M2.5 15.5h3.2c1.2-3.6 2.4-6.2 3.3-8.2c0.9-2 2.1-4 3.4-4.8h3.1' fill='none' stroke='currentColor' stroke-width='1.5' stroke-linecap='round'/><path d='M5.2 12.5h1.6M6.4 9.5h1.6M7.9 6.5h1.6' fill='none' stroke='currentColor' stroke-width='1.2'/>", opRank: 3, fields: ['offset', 'steps', 'stock', 'rest', 'smoothing', 'heights', 'walls', 'split'], params: ['cutDepth', 'cutOffset', 'toolDia', 'stepDepth', 'adaptiveHeights', 'minimumStep', 'leftover', 'stockSides', 'stockFloor', 'restMachining', 'restIgnore', 'topDepth', 'bottomDepth', 'walls', 'wallSide', ...SPLIT_PARAMS], noRows: ['cutOffset'] }, // TASK 1164: ...SPLIT_PARAMS returned; TASK 1154: Stock to leave (sides, floor) replaces the Offset and Floor allowance rows; TASK S2: its OWN Depth (typed or From model) and Wall side (a drawn shape); TASK 1124: Adaptive heights + its Leftover (a relief's accuracy); TASK 1153 (c): no Smoothing row
];

// TASK 745: the Clearing choices of the Pocket card (#core POCKET_CLEARING.patterns, in its order) with the icon of each pattern (18x18 inner markup in
// currentColor, as CUT_TYPES.icon): Freehand = a hand-drawn stroke, Spiral (TASK 749) = a squared spiral of square rings joined by short straight links,
// Raster = parallel passes, Morphed spiral = a square spiral whose turns grow.
const CLEARING_ICONS = {
  freehand: "<rect x='2' y='2' width='14' height='14' fill='none' stroke='currentColor' stroke-width='1.5'/><path d='M4.5 12.5c1.6-4.5 2.6 1.5 4.2-2.6s2.6 1.2 4.8-4.4' fill='none' stroke='currentColor' stroke-width='1.3' stroke-linecap='round'/>",
  linked: "<rect x='2' y='2' width='14' height='14' fill='none' stroke='currentColor' stroke-width='1.5'/><path d='M7.6 9V7.6h2.8v2.8H7.6V9H4.8V4.8h8.4v8.4H4.8V9' fill='none' stroke='currentColor' stroke-width='1.2' stroke-linejoin='round'/>",
  raster: "<rect x='2' y='2' width='14' height='14' fill='none' stroke='currentColor' stroke-width='1.5'/><path d='M4.5 5h9M4.5 7.7h9M4.5 10.3h9M4.5 13h9' fill='none' stroke='currentColor' stroke-width='1.2'/>",
  morphed: "<rect x='2' y='2' width='14' height='14' fill='none' stroke='currentColor' stroke-width='1.5'/><path d='M9 9h1.6v-2.2H7v4.6h6V4.6H4.6v9h8.6' fill='none' stroke='currentColor' stroke-width='1.2' stroke-linejoin='round'/>",
};
export const CLEARING_CHOICES = POCKET_CLEARING.patterns.map((p) => ({ ...p, icon: CLEARING_ICONS[p.id] }));

// TASK 1131 (owner 2026-12-06: "Tabs should have icons instead of labels, look in ddcs, I have them"): the OPERATION CARD'S TAB ICONS (cut-panel.js CARD_TABS `icon`),
// the owner's own drawings COPIED from his DDCS Studio (D:/APPS/DDCS-Studio/DDCS-Studio/web/ui/icons.js, ICONS tool / shape / heights / layers, drawn in Affinity
// 2026-10-18; its TAB_ICONS in web/blocks/dataOps/tabPages.js maps tool -> tool, geometry -> shape, heights -> heights, passes -> layers): 24 x 24 viewBox, FIXED colours
// (every colour a name of TAB_ICON_COLORS, the DDCS palette's values, none a literal in a body), the root `fill-rule:evenodd;stroke-linejoin:round` as DDCS draws them.
// `supports` has no DDCS drawing: drawn here in the same style (the Origin's base, blue, resting on three posts standing on the board): MINE, for the owner to replace.
export const TAB_ICON_COLORS = Object.freeze({
  ink: 'rgb(94,94,94)', blueDark: 'rgb(52,117,175)', white: 'rgb(247,248,249)', blue: 'rgb(91,169,238)', grey1: 'rgb(227,229,232)', grey3: 'rgb(171,175,181)',
  grey2: 'rgb(216,218,222)', blueLight: 'rgb(144,204,255)', blueBar: 'rgb(47,123,185)', geoEdge: 'rgb(83,87,120)', holderLit: 'rgb(245,246,247)',
  orange: 'rgb(224,130,60)', passFill: 'rgb(217,217,217)', geoSide: 'rgb(166,171,178)', orangeEdge: 'rgb(152,104,67)', tanTop: 'rgb(241,220,150)',
  tanFront: 'rgb(221,194,111)', tanEdge: 'rgb(107,90,0)',
});
const IC = TAB_ICON_COLORS;
const TAB_ICON_BODIES = Object.freeze({
  tool: `<g transform="matrix(0.570599,0,0,1,5.152814,0)"><rect x="8.2" y="8" width="7.6" height="14.2" style="fill:${IC.ink};fill-rule:nonzero;"/></g><g transform="matrix(0.570599,0,0,1,5.152814,0)"><path d="M8.2,11.2L15.8,8.8L15.8,11.4L8.2,13.8L8.2,11.2ZM8.2,15.2L15.8,12.8L15.8,15.4L8.2,17.8L8.2,15.2ZM8.2,19.4L15.8,17L15.8,19.6L8.2,22.2L8.2,19.4Z" style="fill:${IC.grey2};fill-rule:nonzero;"/></g><g transform="matrix(0.570599,0,0,1,5.152814,0)"><path d="M8.2,8L8.2,22.2L15.8,22.2L15.8,8" style="fill:none;fill-rule:nonzero;stroke:${IC.ink};stroke-width:1px;"/></g><path d="M3.5,1.8L13.187,1.8L13.187,8L7,8L7,5.6L3.5,5.6L3.5,1.8Z" style="fill:${IC.holderLit};fill-rule:nonzero;"/><path d="M13.187,1.8L20.5,1.8L20.5,5.6L17,5.6L17,8L13.187,8L13.187,1.8Z" style="fill:${IC.grey2};fill-rule:nonzero;"/><path d="M3.5,1.8L20.5,1.8L20.5,5.6L17,5.6L17,8L7,8L7,5.6L3.5,5.6L3.5,1.8Z" style="fill:none;fill-rule:nonzero;stroke:${IC.ink};stroke-width:0.7px;"/>`,
  geometry: `<g transform="matrix(1,0,0,1,-0.187342,-0.835443)"><g><rect x="2" y="11.5" width="10.187" height="11" style="fill:${IC.grey1};fill-rule:nonzero;"/><path d="M2,11.5L4.5,9L15,9L12.5,11.5L2,11.5Z" style="fill:${IC.white};fill-rule:nonzero;"/><path d="M12.187,11.5L15,9L15,20L12.187,22.5L12.187,11.5Z" style="fill:${IC.geoSide};fill-rule:nonzero;"/><path d="M2,22.5L2,11.5L4.5,9L15,9L15,20L12.187,22.5L2,22.5Z" style="fill:none;fill-rule:nonzero;stroke:${IC.ink};stroke-width:0.7px;"/></g></g><path d="M9.072,5.5L12,2.5L21.163,2.5L21.163,11.449L18.163,14.449L14,14.449L14,9L9.072,9L9.072,5.5Z" style="fill:none;stroke:${IC.geoEdge};stroke-width:1px;stroke-linecap:round;stroke-miterlimit:1.5;"/><path d="M18.163,5.5L21.163,2.5L21.163,11.449L18.163,14.449L18.163,5.5Z" style="fill:${IC.blueDark};fill-rule:nonzero;"/><path d="M9.072,5.5L18.163,5.5L18.163,14.449L14,14.449L14,9L9.072,9L9.072,5.5Z" style="fill:${IC.blue};fill-rule:nonzero;"/><path d="M9.072,5.5L12.072,2.5L21.163,2.5L18.163,5.5L9.072,5.5Z" style="fill:${IC.blueLight};fill-rule:nonzero;"/>`,
  heights: `<rect x="2.5" y="9.5" width="14" height="12.5" style="fill:${IC.white};fill-rule:nonzero;"/><path d="M2.5,9.5L7.5,5.5L21.5,5.5L16.5,9.5L2.5,9.5Z" style="fill:${IC.grey1};fill-rule:nonzero;"/><path d="M16.5,9.5L21.5,5.5L21.5,18L16.5,22L16.5,9.5Z" style="fill:${IC.grey3};fill-rule:nonzero;"/><path d="M2.5,9.5L2.5,22L16.5,22L21.5,18L21.5,5.5L7.5,5.5L2.5,9.5Z" style="fill:none;fill-rule:nonzero;stroke:${IC.ink};stroke-width:0.7px;"/><path d="M2.5,6.738L7.5,2.738L21.5,2.738L16.5,6.738L2.5,6.738Z" style="fill:${IC.orange};fill-opacity:0.81;fill-rule:nonzero;stroke:${IC.orangeEdge};stroke-width:0.7px;"/>`,
  passes: `<path d="M3,2.5L8,2.5L8,14L16,14L16,2.5L21,2.5L21,21.5L3,21.5L3,2.5Z" style="fill:${IC.passFill};fill-rule:nonzero;stroke:${IC.ink};stroke-width:1px;"/><g transform="matrix(1,0,0,0.649464,0,0.900487)"><rect x="8" y="5.4" width="8" height="2.6" style="fill:${IC.blueBar};"/></g><g transform="matrix(1,0,0,0.649464,0,5.963778)"><rect x="8" y="5.4" width="8" height="2.6" style="fill:${IC.blueBar};"/></g>`,
  supports: `<rect x="2" y="19.5" width="20" height="2.5" style="fill:${IC.tanFront};fill-rule:nonzero;stroke:${IC.tanEdge};stroke-width:0.7px;"/><path d="M4.5,8.5L6.5,8.5L6.5,19.5L4.5,19.5L4.5,8.5ZM11,8.5L13,8.5L13,19.5L11,19.5L11,8.5ZM17.5,8.5L19.5,8.5L19.5,19.5L17.5,19.5L17.5,8.5Z" style="fill:${IC.tanTop};fill-rule:nonzero;stroke:${IC.tanEdge};stroke-width:0.7px;"/><path d="M2.5,4.5L21.5,4.5L21.5,8.5L2.5,8.5L2.5,4.5Z" style="fill:${IC.blue};fill-rule:nonzero;"/><path d="M2.5,4.5L21.5,4.5L21.5,5.8L2.5,5.8L2.5,4.5Z" style="fill:${IC.blueLight};fill-rule:nonzero;"/><path d="M2.5,4.5L21.5,4.5L21.5,8.5L2.5,8.5L2.5,4.5Z" style="fill:none;stroke:${IC.ink};stroke-width:0.7px;"/>`,
});
/** A card tab's icon (TAB_ICON_BODIES `name`) as its <svg>, decorative (the tab's name is its aria-label); '' for a name not declared. */
export const tabIconSvg = (name) => (TAB_ICON_BODIES[name] ? `<svg class="cut-tab-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false" style="fill-rule:evenodd;clip-rule:evenodd;stroke-linejoin:round;">${TAB_ICON_BODIES[name]}</svg>` : '');
export const TAB_ICON_NAMES = Object.freeze(Object.keys(TAB_ICON_BODIES));

// TASK 472: the id of the Stock type, and the encoding the EXPORT gets: CUT_TYPES with each entry's `exportParams` (if any) as its
// `params`, so a Stock loop exports exactly like a Guide while its Prepare card shows only the thickness row.
export const STOCK_TYPE_ID = 'stock';
// TASK 898 (owner turn 3703: "2 allow to choose"): WHERE A SCULPTED PART SITS in a stock thicker than it, a setting of the Stock (its card's row `sculptedOn`): a
// sculpted part = a region with relief levels (an STL's, a Fusion body's) cut by Roughing / Contour. Floor = the part's bottom on the stock's bottom (its levels go
// (stock - part) deeper: the Roughing's first levels take the stock above the part off); Top = the part's top at the stock's top. TASK 1089 (advisor ruling 4): a
// FLAT cut of the part (Outside, Inside, Pocket, On line, its Depth From model) follows the same placement (the board's top is the depth origin). Unset = the default. It is the Stock OPERATION's: a design with no Stock
// operation (the website's default) places its parts at the Top, as before 898; a Fusion selection always has a board (TASK 1086: its Stock, else the selection board: cut-plan.js selectionBoard). Applied in ONE place:
// cut-plan.js partTopDepth.
export const SCULPTED_ON = Object.freeze({
  choices: Object.freeze([Object.freeze({ id: 'floor', label: 'Floor' }), Object.freeze({ id: 'top', label: 'Top' })]),
  defaultId: 'floor', // the advisor's default (turn 3703)
});
/** TASK 898: the placement a Stock's settings say (SCULPTED_ON; none / unknown = the default). */
export const sculptedOnOf = (settings) => (settings && SCULPTED_ON.choices.some((c) => c.id === settings.sculptedOn) ? settings.sculptedOn : SCULPTED_ON.defaultId);
export const exportEncoding = () => CUT_TYPES.map((t) => (t.exportParams ? { ...t, params: t.exportParams } : t));

// --- Prepare cut-plan helpers (SP1f) -------------------------------------
// The Prepare tab assigns a cut to a topological TARGET (a loop or an edge), not to an SVG element. These helpers
// declare the per-target cut RECORD shape + the type gating; the live assignments (keyed by targetKey) live in
// prepare-view.js so they persist across Prepare re-mounts.

export function cutTypeById(id) {
  return CUT_TYPES.find((t) => t.id === id) || null;
}

/** TASK 857 (owner turns 3253-3259): the Export step's Paths view CUT BAND (the material a cut removes: its bit path +- r, r = the file's shaper:toolDia / 2; a pocket
 *  the Origin clears: its cleared area), drawn for the SELECTED operation in its type's passColor (the 3D Show passes' colour), and the 2D Simulate's dimmer trail
 *  (the material removed so far). ONE declaration: the opacity of ONE <g> per operation (overlapping passes do not get darker), pushed to the CSS (.rv2d-cutband /
 *  .rv2d-sim-band in index.html) by applyCutBandStyle. */
export const CUT_BAND_STYLE = Object.freeze({
  opacity: 0.28,    // the selected operation's band (Export Paths)
  simOpacity: 0.16, // the 2D Simulate's trail: dimmer
});
/** The band's colour of a cut type (its CUT_TYPES id): its passColor; null for a type that removes nothing (Guide, Stock). */
export const cutBandColor = (id) => { const t = cutTypeById(id); return (t && t.passColor) || null; };
/** Push CUT_BAND_STYLE onto an <svg> as the --sk-cut-band-* custom properties (the Export step's 2D / Paths view calls it). */
export function applyCutBandStyle(svgEl) {
  if (!svgEl.style || typeof svgEl.style.setProperty !== 'function') return; // (as applyTravelStyle: a test's stub <svg> has no style)
  svgEl.style.setProperty('--sk-cut-band-opacity', String(CUT_BAND_STYLE.opacity));
  svgEl.style.setProperty('--sk-cut-band-sim-opacity', String(CUT_BAND_STYLE.simOpacity));
}

// TASK 450b: does this cut type have this param ('cutDepth' | 'cutOffset' | 'toolDia')? Declared on the CUT_TYPES record
// (`params`); an unknown / unset type = yes (nothing to hide before a type is chosen).
export function cutTypeHasParam(id, param) {
  const t = id ? cutTypeById(id) : null;
  return !(t && Array.isArray(t.params) && !t.params.includes(param));
}
/** TASK 1154: does the card show this param's row for this cut type? Its params (cutTypeHasParam) less its declared `noRows` (a param the type still reads from a stored
 *  record, kept and honoured, that no row sets: a Roughing's / Contour's Offset, which Stock to leave replaces). */
export const cutTypeShowsParam = (id, param) => cutTypeHasParam(id, param) && !((id && cutTypeById(id)) || {}).noRows?.includes(param);
// TASK 812: does this cut type declare this operation-settings field (`fields`)? An unknown / unset type = no.
export function cutTypeHasField(id, field) {
  const t = id ? cutTypeById(id) : null;
  return Boolean(t && Array.isArray(t.fields) && t.fields.includes(field));
}
// The record the PREVIEW should use: params the type does not have are ignored (never migrated or deleted from the plan).
export function effectiveCutRecord(rec) {
  if (!rec || !rec.cutType) return rec;
  const out = { ...rec };
  for (const p of SPLIT_PARAMS) delete out[p]; // TASK 888: Split into files is the export's only, never an input of the paths (changing it leaves them up to date)
  delete out.supportFile; // TASK 1122: the Shaper-cut supports' own file: the export's only, as Split into files
  if (!cutTypeHasParam(rec.cutType, 'cutDepth')) out.cutDepth = 'unset';
  if (!cutTypeHasParam(rec.cutType, 'cutOffset')) out.cutOffset = 0;
  if (!cutTypeHasParam(rec.cutType, 'toolDia')) out.toolDia = 0;
  const t = cutTypeById(rec.cutType);
  if (t && t.levelsOp) { // TASK 792: Roughing / Contour: the derivation cuts every level as a plain type (#core levelsCutAs); a sloped region's as its terraces (TASK 714)
    out.levelsOp = t.levelsOp;
    if (rec.slope && !hasLevels(rec)) out.terraceAs = levelsCutAs(out);
  }
  const own = t && t.levelsOp ? cutTypeById(levelsCutAs(out)) : t; // a Roughing's pockets take the pocket's automatic offset (a stepped pocket's terraces did)
  if (own && own.offsetMovesCut === false) out.cutOffset = 0; // preview only: the cut stays centred (TASK 1075: the type each cut is MADE as: a Contour On line too)
  out.autoOffset = (own && own.autoOffsetFraction) ? (Number(out.toolDia) || 0) * own.autoOffsetFraction : 0; // TASK 452: the Origin's automatic pocket offset
  return out;
}

// A fresh per-target cut record. Numeric fields are in BASE mm (U3a; 1 world unit = 1 mm) — the cut panel
// displays/parses them through the document unit. toolDia default 3.175 mm = 1/8 in (TASK 1111: a Guide's bit size, written to its file element; an operation
// that is cut has no bit until one is picked from My bits: tool-table.js missingBit reads its bitId, never this size).
export function defaultCutRecord() {
  return { cutType: null, cutDepth: 'unset', cutOffset: 0, toolDia: 3.175, cutterShape: 'endmill', cutterAngle: 90 };
}

// TASK 455: the CUTTER SHAPE (a cut-record field, NEVER exported: the Shaper SVG has no attribute for it; the 3D Review of task
// 457 will read it): 'endmill' (flat, default) | 'ballnose' | 'vbit' (its INCLUDED angle: `cutterAngle`; vbitHalfAngleTan stays the one V-bit helper). TASK 1129: a bit's picture
// is no longer declared here: it is DRAWN from the bit's real profile (apps/shaper/src/bit-profile.js).
// TASK 842: the shapes are also the TOOL TABLE's bit TYPES (apps/shaper/src/tool-table.js): `fields` = the size fields a bit of that type has (the one
// declaration the table's validation, its window and the card read): `diameter` (mm), `angle` (a V-bit's INCLUDED angle, degrees), `tipWidth` (mm, TASK 852d:
// the flat at the V's point, used for pocket planning, default 0.508 mm = 0.02 in), `tipDiameter` / `taperAngle` (degrees PER SIDE) / `shankDiameter` (a tapered
// bit: a cone from its tip, capped by its shank; #core/cutter-profile.js). TASK 1111: an operation takes its shape from a bit of My bits only (the card's Custom
// bit, its typed diameter and shape popover are gone: the `custom` flags with them).
// TASK 852: `bowl` = a flat bottom with rounded corners: `cornerRadius` (0 < cornerRadius <= diameter / 2; half the diameter is a ball nose), recorded as `cornerRadius`.
// The two TAPERED shapes go into the cut record as cutterShape 'taperball' | 'taperflat', toolDia = the TIP diameter, + `taperAngle` and `shankDia`.
export const CUTTER_SHAPES = [
  { id: 'endmill', label: 'end mill', fields: ['diameter'] },
  { id: 'ballnose', label: 'ball nose', fields: ['diameter'] },
  { id: 'bowl', label: 'bowl bit', fields: ['diameter', 'cornerRadius'] },
  { id: 'vbit', label: 'V-bit', fields: ['diameter', 'angle', 'tipWidth'] },
  { id: 'taperball', label: 'tapered ball nose', fields: ['tipDiameter', 'taperAngle', 'shankDiameter'] },
  { id: 'taperflat', label: 'tapered end mill', fields: ['tipDiameter', 'taperAngle', 'shankDiameter'] },
];
// DECLARED data: the imperial bit sizes an operation names its bit by ("¼″ end mill": apps/shaper/src/operations.js toolName; VALUES are BASE mm, LABELS the
// fractions, x 25.4 mm/in). TASK 743: moved here from cut-panel.js. TASK 1111: no longer the card's diameter presets (the card picks a bit of My bits only).
export const BIT_PRESETS = [
  { label: '.02', value: 0.508 },   // .02 in
  { label: '⅛', value: 3.175 },   // 1/8 in
  { label: '¼', value: 6.35 },    // 1/4 in
  { label: '½', value: 12.7 },    // 1/2 in
];
// TASK 455: the offset field's preset popover (3x2): .001 .005 .01 / 1/32 1/16 1/8 inch, in BASE mm. The mm values are the exact
// conversions of those inch presets — UNVERIFIED against Studio's own mm presets.
export const OFFSET_PRESETS = [
  { label: '.001', mm: 0.001 * 25.4 }, { label: '.005', mm: 0.005 * 25.4 }, { label: '.01', mm: 0.01 * 25.4 },
  { label: '1/32', mm: 25.4 / 32 }, { label: '1/16', mm: 25.4 / 16 }, { label: '1/8', mm: 25.4 / 8 },
];

// TASK S2: the gating of which shapes an operation type takes is cut-plan.js typeRefusal (a 'path' type on any shape; every other type, the Contour included, on a
// closed one; the Stock one shape). (availableTypes, the gating by the selection's kind, and contourAllowed / `contourOn`, where a part's card offered a Contour, are
// gone: the Contour is an operation of its own with its own settings, owner ruling turn 2713.)

const NAMED = {
  black: '#000000', white: '#ffffff', gray: '#808080', grey: '#808080',
  blue: '#0000ff', red: '#ff0000', none: 'none', transparent: 'none',
};

// Normalize a CSS color to a lowercase #rrrggbb string (or 'none').
function norm(c) {
  if (c == null) return 'none';
  c = String(c).trim().toLowerCase();
  if (c === '') return 'none';
  if (NAMED[c]) return NAMED[c];
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(c);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  return c;
}

function colorOf(el, attr) {
  return norm(el.getAttribute(attr));
}

// TASK 478: colours are matched with a TOLERANCE, declared ONCE here beside CUT_TYPES: the Fusion add-in writes
// fill="rgb(121,121,121)" / rgb(134,134,134) / rgb(106,106,106) for pockets (three different greys, one per depth), not Studio's exact
// #7F7F7F. A GREY (r, g, b within `grey.spread` of each other, level between `grey.min` and `grey.max`) matches a declared grey; black,
// white and the guide blue match within `channel` per channel. rgb(), #rgb, #rrggbb and the names all parse.
export const COLOR_TOLERANCE = { channel: 12, grey: { spread: 12, min: 40, max: 215 } };

// A CSS colour -> [r, g, b] (0-255), or null ('none', transparent, an unknown form).
function rgbOf(c) {
  if (c == null) return null;
  const t = String(c).trim().toLowerCase();
  if (t === '' || t === 'none' || t === 'transparent') return null;
  const m = /^rgba?\(\s*([\d.]+)(%?)\s*[, ]\s*([\d.]+)(%?)\s*[, ]\s*([\d.]+)(%?)/.exec(t);
  if (m) return [[m[1], m[2]], [m[3], m[4]], [m[5], m[6]]].map(([v, pct]) => Math.round(pct ? parseFloat(v) * 2.55 : parseFloat(v)));
  const hex = norm(t);
  const h = /^#([0-9a-f]{6})$/.exec(hex);
  return h ? [0, 2, 4].map((i) => parseInt(h[1].slice(i, i + 2), 16)) : null;
}
const isGrey = (rgb) => { const sp = Math.max(...rgb) - Math.min(...rgb), lv = (rgb[0] + rgb[1] + rgb[2]) / 3; return sp <= COLOR_TOLERANCE.grey.spread && lv >= COLOR_TOLERANCE.grey.min && lv <= COLOR_TOLERANCE.grey.max; };
// Does an element colour (`actual`) match a DECLARED encoding colour (`declared`)? 'none' only matches 'none'.
function colorMatches(declared, actual) {
  const d = rgbOf(declared), a = rgbOf(actual);
  if (!d || !a) return !d && !a;
  if (isGrey(d)) return isGrey(a);
  return d.every((v, i) => Math.abs(v - a[i]) <= COLOR_TOLERANCE.channel);
}

// Which cut type (if any) does this element's current fill/stroke encode?
export function classify(el) {
  const f = colorOf(el, 'fill');
  const s = colorOf(el, 'stroke');
  for (const t of CUT_TYPES) {
    if (colorMatches(t.fill, f) && colorMatches(t.stroke, s)) return t.id;
  }
  return null;
}

// --- the shaper:* namespaced attribute reader (import) ---------------------

function getShaperAttr(el, name) {
  if (!el) return null;
  if (el.getAttributeNS) {
    const nsVal = el.getAttributeNS(SHAPER_NS, name);
    if (nsVal != null) return nsVal;
  }
  if (el.getAttribute) {
    return el.getAttribute(`${ATTR_PREFIX}${name}`) || el.getAttribute(name);
  }
  return null;
}

const CUT_TYPE_ALIASES = {
  outside: 'exterior',
  exterior: 'exterior',
  inside: 'interior',
  interior: 'interior',
  pocket: 'pocket',
  online: 'online',
  'on-line': 'online',
  guide: 'guide',
};

// Extract a cut record from an incoming SVG element (e.g. from Fusion 360 Shaper utility).
// Numeric fields are parsed to BASE mm per docUnit; unstated toolDia defaults to 1/8" (3.175 mm).
export function extractCutRecord(el, docUnit = 'mm') {
  if (!el) return null;
  const rawType = getShaperAttr(el, 'cutType');
  let cutType = null;
  if (rawType) {
    const normalized = String(rawType).trim().toLowerCase();
    cutType = CUT_TYPE_ALIASES[normalized] || null;
  }
  if (!cutType) {
    cutType = classify(el);
  }

  const rawDepth = getShaperAttr(el, 'cutDepth');
  let cutDepth = 'unset';
  if (rawDepth != null && String(rawDepth).trim() !== '' && String(rawDepth).trim().toLowerCase() !== 'unset') {
    const parsed = parseUnit(rawDepth, docUnit);
    if (parsed != null && Number.isFinite(parsed)) cutDepth = parsed;
  }

  const rawOffset = getShaperAttr(el, 'cutOffset');
  let cutOffset = 0;
  if (rawOffset != null && String(rawOffset).trim() !== '') {
    const parsed = parseUnit(rawOffset, docUnit);
    if (parsed != null && Number.isFinite(parsed)) cutOffset = parsed;
  }

  const rawDia = getShaperAttr(el, 'toolDia');
  let toolDia = 3.175; // Shaper standard default 1/8" = 3.175 mm
  if (rawDia != null && String(rawDia).trim() !== '') {
    const parsed = parseUnit(rawDia, docUnit);
    if (parsed != null && Number.isFinite(parsed) && parsed > 0) toolDia = parsed;
  }

  if (!cutType && cutDepth === 'unset' && cutOffset === 0 && !rawDia) return null;
  return { cutType, cutDepth, cutOffset, toolDia };
}
