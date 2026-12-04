# Bit catalogue sources (TASK 1112)

The catalogue in **My bits → Add from catalogue** (`apps/shaper/src/tool-table.js`, `BIT_CATALOGUE`) is built from the bit lines that real makers sell and that fit a
Shaper Origin (shanks 1/8 in, 1/4 in, 6 mm and 8 mm; cutters up to 1 in: docs/ORIGIN-MANUAL.md). The app's names stay generic (size + type, no brand). This page lists,
for every entry, the makers and products it comes from and where they were read, so the owner can check each one. Researched 2026-12-03.

## Files and pages read

| Maker | What | Where | Read with |
|---|---|---|---|
| Amana Tool | `Amana-Tool-Vectric-12-5-2025.vtdb` (Vectric tool database, SQLite, 889 tools) | https://toolstoday.com/content/cnc-libary/Amana-Tool-Vectric-12-5-2025.vtdb, linked from https://toolstoday.com/t-cnc-software-library (ToolsToday is Amana Tool's own store). Downloaded 2026-12-03. | Python `sqlite3`, read-only |
| Amana Tool | `Amana-Tool-Fusion-Master-10-24-2022.tools` (Fusion 360 tool library: a zip holding `tools.json`, 428 tools, with shank sizes) | https://toolstoday.com/content/cnc-libary/Amana-Tool-Fusion-Master-10-24-2022.tools, the same library page. Downloaded 2026-12-03. | Python `zipfile` + `json` |
| Whiteside | `whiteside-vectric-tool-library.zip` (172 older Vectric `.tool` files: names only, no shank or radius) | The Dropbox link on https://www.whitesiderouterbits.com/pages/vectric-tool-files. Downloaded 2026-12-03. | Python `zipfile`, the names only |
| Whiteside | `WM_Full_eCatalog_2024.pdf` (the full catalogue, 52 pages) and `CNC_Brochure_2-6-23.pdf` | https://cdn.shopify.com/s/files/1/1698/7023/files/WM_Full_eCatalog_2024.pdf, https://cdn.shopify.com/s/files/1/1698/7023/files/CNC_Brochure_2-6-23.pdf | `pypdf` text |
| Shaper Tools | Its own bits (end mills, ball nose, engraving V-bits, the 11° tapered ball nose) | shapertools.com store pages (each named in the tables) | the pages |
| Freud | Dish carving (bowl) bits, V-groove bits, tapered ball tips | https://eoasaw.com/product-category/router-bits/freud-router-bits-sets/freud-edge-treatment-grooving-bits/freud-dish-carving-bits and the other eoasaw Freud tables named below (a Freud distributor) | the pages |
| Bits & Bits, SpeTool, Genmitsu (SainSmart), PwnCNC, IDC Woodcraft | Tapered carving bits, V-bit sets | their product pages (public product JSON of the same pages) | the pages |

None of these needed an account or a form. The downloaded files were kept out of the repository (licence unknown) and read only as data.

**Amana's own site** (amanatool.com, which links the same libraries) refused every automated read (HTTP 403, and a 404 to a plain request), so the Amana files were
taken from the ToolsToday library page above, not from amanatool.com itself.

## How an entry was chosen

- A maker sells that geometry on a shank the Origin takes, with a cutting diameter of 1 in or less. Bits on 1/2 in shanks were left out.
- The sizes are the maker's: the diameter, the corner radius, the V's **included** angle and its flat tip, the tapered bit's tip diameter (a ball tip: twice its
  radius), its taper **per side** and its shank.
- The same geometry from several makers is one entry, with all of them listed. Shank variants are merged for end mills, ball noses, bowl and V-bits (the app's bit has
  no shank field). A tapered bit's shank is one of its sizes, so the same tip and taper on another shank is a separate entry.
- **Pointed V-bits** (V-groove or "zero point" sign bits): the maker gives no flat, so the entry keeps the TASK 1081 rule (`pointedTip` in tool-table.js): 0.005 in on
  60° and sharper, 0.01 in on wider bits. A pointed bit and an engraving bit with that same flat are the same entry (e.g. 1/4 in 60°: Amana 45624 pointed and 45760
  with a 0.005 in tip).
- An entry no maker sells was dropped. The six TASK 1081 entries no source showed are gone: `cat-vbit-120` (1/2 in 120°), `cat-tbn-1-32in` (1/32 in 3.6°),
  `cat-tbn-1-16in` (1/16 in 3.6°), `cat-tbn-0.5mm` (0.5 mm 5°, 6 mm), `cat-tem-1-16in` (1/16 in 3.6° flat) and `cat-tem-1mm` (1 mm 5° flat, 6 mm). Every other TASK 1081
  id is kept unchanged.

## The catalogue: 101 bits

| Type | Entries |
|---|---|
| End mill | 21 |
| Ball nose | 12 |
| Bowl bit | 4 |
| V-bit | 38 |
| Tapered ball nose | 21 |
| Tapered end mill | 5 |

In the tables, "Read from" names the file and the tool's part number in it (`Amana Fusion library#45982`), or the page.

### End mills

| Entry | id | Sold by (shank) | Products | Read from |
|---|---|---|---|---|
| 1/32 in end mill | `cat-em-1-32in` | Amana (1/4); Amana (1/8) | Amana 51649-K, 51376-Z, 46242-K / Amana 46229-K, 46229, 46145 | Amana Fusion library#51649-K, Amana Vectric library#51376-Z, Amana Vectric library#46242-K / Amana Fusion library#46229-K, Amana Fusion library#46229, Amana Vectric library#46145 |
| 1/16 in end mill | `cat-em-1-16in` | Amana, Whiteside (1/4); Amana (1/8) | Amana 46290, 51441-K, 46290-U, 46290-K, 46403-K, 46448-K, 46009-K, 51441 …; Whiteside SC062 flat bottom veining / Amana 46237-K, 51415-K, 46237, 51415, 51470, 51470-Z, 51470-K, 51770 … _Note: [Fusion TA=0 differs from name; name used] [0.1 deg "straight angle" carving bit, catalogued as straight]_ | Amana Fusion library#46290, Amana Fusion library#51441-K, Amana Fusion library#46290-U, +2 more / Amana Fusion library#46237-K, Amana Fusion library#51415-K, Amana Fusion library#46237, +1 more |
| 3/32 in end mill | `cat-em-3-32in` | Amana (1/4); Amana (1/8) | Amana 51372-Z, 46244-K / Amana 51647, 46239 | Amana Fusion library#51372-Z, Amana Vectric library#46244-K / Amana Fusion library#51647, Amana Vectric library#46239 |
| 1/8 in end mill | `cat-em-1-8in` | Amana, Shaper, Whiteside (1/4); Amana (1/8) | Amana 51373, 46292-K, 51474, 51511, 43530, 46155-K, 51454-Z, 46292 …; Shaper SE1-2500-2500C 1/8" x 1/4" up-spiral O-flute, 1/4 shank; Shaper SE1-2500-5000C 1/8" x 1/2" up-spiral O-flute, 1/4 shank; Whiteside RU1600/RD1600 spiral, UD1602 compression, LU1600, SA1600 O-flute, RU1601A O-flute, SC33 veining / Amana 46260-K, 46127, 51410-K, 46180, 46180-K, 46299, 51410, 46225 … | Amana Fusion library#51373, Amana Fusion library#46292-K, Amana Fusion library#51474, +4 more / Amana Fusion library#46260-K, Amana Fusion library#46127, Amana Fusion library#51410-K, +1 more |
| 5/32 in end mill | `cat-em-5-32in` | Amana, Whiteside (1/4) | Amana 46183, 46310, 46410, 51447, 51516; Whiteside RU1700/RD1700, SA1700, SC156 veining | Amana Vectric library#46183, Amana Vectric library#46310, Amana Vectric library#46410, +1 more |
| 3/16 in end mill | `cat-em-3-16in` | Amana, Whiteside (1/4) | Amana 46201-K, 51517-K, 51517, 43504-K, 51462, 51408, 51417, 46201 …; Whiteside RU1800/RD1800, SA1800, SC34 veining | Amana Fusion library#46201-K, Amana Fusion library#51517-K, Amana Fusion library#51517, +2 more |
| 7/32 in end mill | `cat-em-7-32in` | Amana, Whiteside (1/4) | Amana 45206, 46247, 46314, 46414, 51424; Whiteside RU1900/RD1900, SA1900 | Amana Fusion library#45206, Amana Vectric library#46247, Amana Vectric library#46314, +1 more |
| 1/4 in end mill | `cat-em-1-4in` | Amana, Shaper, Whiteside (1/4) | Amana 46390, 46094, 46577, 51444-K, 51405, 51731, 46202-K, 46264-K …; Shaper SE1-2500-1000C 1/4" x 1" up-spiral flat; Shaper SE1-2500-1500C 1/4" x 1.5" up-spiral O-flute; Whiteside RU2075/RD2075, RU2100/RD2100, UD2102 compression, SA2075, SC35 veining _Note: [0.1 deg "straight angle" carving bit, catalogued as straight]_ | Amana Fusion library#46390, Amana Fusion library#46094, Amana Fusion library#46577, +4 more |
| 5/16 in end mill | `cat-em-5-16in` | Whiteside (1/4) | Whiteside 1019 (5/16 in, 1/4 in shank) | WM_Full_eCatalog_2024.pdf p.9 "1/4" SHANK STRAIGHT BITS" |
| 3/8 in end mill | `cat-em-3-8in` | Amana (1/4); Whiteside (1/4) | Amana 45218 / Whiteside 1021 / 1022 (3/8 in, 1/4 in shank) | Amana Fusion library#45218 / WM_Full_eCatalog_2024.pdf p.9 "1/4" SHANK STRAIGHT BITS" |
| 7/16 in end mill | `cat-em-7-16in` | Whiteside (1/4) | Whiteside 1024 (7/16 in, 1/4 in shank) | WM_Full_eCatalog_2024.pdf p.9 "1/4" SHANK STRAIGHT BITS" |
| 1/2 in end mill | `cat-em-1-2in` | Amana (1/4); Whiteside (1/4) | Amana 45226 / Whiteside 1025 / 1026 (1/2 in, 1/4 in shank) | Amana Fusion library#45226 / WM_Full_eCatalog_2024.pdf p.9 "1/4" SHANK STRAIGHT BITS" |
| 5/8 in end mill | `cat-em-5-8in` | Whiteside (1/4) | Whiteside 1028 (5/8 in, 1/4 in shank) | WM_Full_eCatalog_2024.pdf p.9 "1/4" SHANK STRAIGHT BITS" |
| 3/4 in end mill | `cat-em-3-4in` | Amana (1/4); Whiteside (1/4) | Amana 45560 / Whiteside 1030 / 1031 (3/4 in, 1/4 in shank) | Amana Fusion library#45560 / WM_Full_eCatalog_2024.pdf p.9 "1/4" SHANK STRAIGHT BITS" |
| 1 in end mill | `cat-em-1in` | Amana, Whiteside (1/4); Whiteside (1/4) | Amana RC-2243; Whiteside 6210 spoilboard/surfacing cutter (3 wings) / Whiteside 1033 (1 in, 1/4 in shank) | Amana Fusion library#RC-2243, Whiteside catalogue 2024 / WM_Full_eCatalog_2024.pdf p.9 "1/4" SHANK STRAIGHT BITS" |
| 2 mm end mill | `cat-em-2mm` | Amana (6) | Amana 57300 | Amana Vectric library#57300 |
| 3 mm end mill | `cat-em-3mm` | Amana (6); Shaper (8) | Amana 57302, 48216-K, 48214-K, 48442-K, 51490, 48302-K, 48116-K / Shaper SF1-8-3U 3 mm up-spiral, 8 mm shank | Amana Fusion library#57302, Amana Fusion library#48216-K, Amana Fusion library#48214-K, +1 more / https://www.shapertools.com/en-gb/store/product/3-mm-up-spiral-router-bit |
| 4 mm end mill | `cat-em-4mm` | Amana (6) | Amana 51492, 57319 | Amana Vectric library#51492, Amana Vectric library#57319 |
| 5 mm end mill | `cat-em-5mm` | Amana, Whiteside (1/4 in); Amana (6); Shaper (8) | Amana 46062, 46211-K; Whiteside RU1805 5 mm up spiral, 1/4" shank / Amana 51494, 57321 / Shaper SF1-8-5D 5 mm x 20 mm up-spiral O-flute, 8 mm shank | Amana Vectric library#46062, Amana Vectric library#46211-K, Whiteside catalogue 2024 p.4 Metric spirals / Amana Vectric library#51494, Amana Vectric library#57321 / https://www.shapertools.com/en-us/store/product/5-mm-x-20-mm-up-spiral-o-flute-router-bit |
| 6 mm end mill | `cat-em-6mm` | Whiteside (1/4 in); Amana, Whiteside (6); Shaper (8) | Whiteside RU2006 6 mm up spiral, 1/4" shank / Amana 51496, 48218-K, 51823, 48444-K, 46175-K, 45213, 46585, 48430-K …; Whiteside MU622/MD622 6 mm, 6 mm shank / Shaper SF1-8-6F3 6 mm x 30 mm up-spiral flat, 8 mm shank _Note: [0.1 deg straight carving bit]_ | Whiteside catalogue 2024 p.4 Metric spirals / Amana Fusion library#51496, Amana Fusion library#48218-K, Amana Fusion library#51823, +2 more / https://www.shapertools.com/en-us/store/product/6-mm-x-30-mm-up-spiral-flat-router-bit |
| 8 mm end mill | `cat-em-8mm` | Amana, Whiteside (8) | Amana 45215, 51498, 48308-K, 57305; Whiteside MU825/MD825, MU832/MD832 8 mm, 8 mm shank | Amana Fusion library#45215, Amana Fusion library#51498, Amana Fusion library#48308-K, +2 more |

### Ball nose

| Entry | id | Sold by (shank) | Products | Read from |
|---|---|---|---|---|
| 1/16 in ball nose | `cat-bn-1-16in` | Amana (1/8) | Amana 46373, 46373-K | Amana Fusion library#46373, Amana Fusion library#46373-K, Amana Vectric library#46373 |
| 1/8 in ball nose | `cat-bn-1-8in` | Amana, Whiteside (1/4); Amana (1/8) | Amana 46369-K, 45900, 46369, 46385, 46385-K, 46512; Whiteside SC39 round bottom veining (1/16 R) / Amana 46295, 46295-K, 46375, 46375-K | Amana Fusion library#46369-K, Amana Fusion library#45900, Amana Fusion library#46369, +2 more / Amana Fusion library#46295, Amana Fusion library#46295-K, Amana Vectric library#46375 |
| 3/16 in ball nose | `cat-bn-3-16in` | Amana, Whiteside (1/4) | Amana 45902, 46424-K, 46424; Whiteside SC40 round bottom veining; RU1800RN ball nose spiral | Amana Fusion library#45902, Amana Fusion library#46424-K, Amana Fusion library#46424, +2 more |
| 1/4 in ball nose | `cat-bn-1-4in` | Amana, Shaper, Whiteside (1/4) | Amana 46294-K, 46426, 46294, 46376-K, 46490, 46428, 46374, 46376 …; Shaper SE1-2500-BNUS 1/4" x 3/4" up-spiral ball nose; Whiteside SC41 round bottom veining; RU2075RN ball nose spiral _Note: [0.1 deg "straight angle" carving bit, catalogued as straight]_ | Amana Fusion library#46294-K, Amana Fusion library#46426, Amana Fusion library#46294, +3 more |
| 5/16 in ball nose | `cat-bn-5-16in` | Amana (1/4) | Amana 45903 | Amana Vectric library#45903 |
| 3/8 in ball nose | `cat-bn-3-8in` | Amana, Whiteside (1/4) | Amana 45906, 45901; Whiteside 1403 round nose (core box) | Amana Fusion library#45906, Amana Vectric library#45901, Amana Vectric library#45906, +1 more |
| 1/2 in ball nose | `cat-bn-1-2in` | Amana, Whiteside (1/4) | Amana 45907, RC-45910, 45910; Whiteside 1404 round nose | Amana Fusion library#45907, Amana Fusion library#RC-45910, Amana Vectric library#45910, +1 more |
| 5/8 in ball nose | `cat-bn-5-8in` | Amana, Whiteside (1/4) | Amana 45914, 45909; Whiteside 1405 round nose | Amana Fusion library#45914, Amana Vectric library#45914, Amana Vectric library#45909, +1 more |
| 3/4 in ball nose | `cat-bn-3-4in` | Amana, Whiteside (1/4) | Amana 45918; Whiteside 1406 round nose | Amana Fusion library#45918, Amana Vectric library#45918, Whiteside catalogue 2024 |
| 1 in ball nose | `cat-bn-1in` | Amana (1/4) | Amana 45924 | Amana Fusion library#45924, Amana Vectric library#45924 |
| 3 mm ball nose | `cat-bn-3mm` | Amana (6) | Amana 46453 | Amana Vectric library#46453 |
| 6 mm ball nose | `cat-bn-6mm` | Amana (6) | Amana 46479, 46456, 48403-K _Note: [0.1 deg "straight angle" carving bit, catalogued as straight]; [0.1 deg straight carving bit]_ | Amana Fusion library#46479, Amana Vectric library#46479, Amana Vectric library#46456 |

### Bowl bits

| Entry | id | Sold by (shank) | Products | Read from |
|---|---|---|---|---|
| 1/4 in bowl bit, 1/16 in radius | `cat-bowl-1-4in` | Amana, Whiteside (1/4) | Amana 46460, 46460-K; Whiteside RU2075CN cove nose spiral 1/4 dia, 1/16 corner R | Amana Vectric library#46460, Amana Vectric library#46460-K, Whiteside catalogue 2024 p.3 Cove nose spirals |
| 7/16 in bowl bit, 1/8 in radius | `cat-bowl-7-16in-1-8in` | Whiteside, Freud (1/4) | Whiteside 1370 bowl & tray 7/16 dia, 1/8 R; Freud 19-102 dish carving 7/16 dia, 1/8 R | Whiteside catalogue 2024 p.10 Bowl & Tray, https://eoasaw.com/product-category/router-bits/freud-router-bits-sets/freud-edge-treatment-grooving-bits/freud-dish-carving-bits |
| 1/2 in bowl bit, 1/8 in radius | `cat-bowl-1-2in` | Amana, Freud (1/4) | Amana 45981; Freud 19-104 dish carving 1/2 dia, 1/8 R | Amana Fusion library#45981, Amana Vectric library#45981, https://eoasaw.com/product-category/router-bits/freud-router-bits-sets/freud-edge-treatment-grooving-bits/freud-dish-carving-bits |
| 3/4 in bowl bit, 1/4 in radius | `cat-bowl-3-4in-1-4in` | Amana, Whiteside, Freud (1/4) | Amana 45982; Whiteside 1372 / 1372B bowl & tray 3/4 dia, 1/4 R; Freud 19-506 dish carving (top bearing) 3/4 dia, 1/4 R | Amana Fusion library#45982, Amana Vectric library#45982, Whiteside catalogue 2024 p.10 Bowl & Tray, +1 more |

### V-bits

| Entry | id | Sold by (shank) | Products | Read from |
|---|---|---|---|---|
| 1/8 in 30° V-bit, 0.005 in tip | `cat-vbit-1-8in-30-005` | Amana (1/8) | Amana 45630-K | Amana Fusion library#45630-K |
| 1/4 in 15° V-bit, 0.005 in tip | `cat-vbit-1-4in-15-005` | Amana (1/4) | Amana 45611-K | Amana Fusion library#45611-K |
| 1/4 in 15° V-bit, 0.02 in tip | `cat-vbit-1-4in-15-02` | Amana (1/4) | Amana 45628 | Amana Fusion library#45628 |
| 1/4 in 15° V-bit, 1/16 in tip | `cat-vbit-1-4in-15-0625` | Amana, Whiteside (1/4) | Amana 45627; Whiteside SC54 carving liner 15 deg, 1/16" flat (Vectric name: 1/4" dia) _Note: catalogue: 1/16" flat_ | Amana Vectric library#45627, Whiteside catalogue 2024 p.5 Liner bits; Whiteside Vectric files#SC54.tool |
| 1/4 in 18° V-bit | `cat-vbit-1-4in-18` | Amana (1/4) | Amana 45783-K, 45783 | Amana Fusion library#45783-K, Amana Fusion library#45783 |
| 1/4 in 22° V-bit | `cat-vbit-1-4in-22` | Whiteside (1/4) | Whiteside SC50 carving liner 22 deg, pencil (Vectric name: 1/4" dia) | Whiteside catalogue 2024 p.5 Liner bits; Whiteside Vectric files#SC50.tool |
| 1/4 in 30° V-bit | `cat-vbit-30` | Amana (1/4); Amana (1/4) | Amana 45771-K, 45771-Z, 45771 / Amana 45634-K | Amana Fusion library#45771-K, Amana Fusion library#45771-Z, Amana Fusion library#45771 / Amana Fusion library#45634-K |
| 1/4 in 30° V-bit, 0.01 in tip | `cat-vbit-1-4in-30-01` | Amana (1/4) | Amana 45772 | Amana Vectric library#45772 |
| 1/4 in 30° V-bit, 0.02 in tip | `cat-vbit-1-4in-30-02` | Amana (1/4) | Amana 45773-K, 45773 | Amana Fusion library#45773-K, Amana Fusion library#45773 |
| 1/4 in 30° V-bit, 0.03 in tip | `cat-vbit-1-4in-30-03` | Amana (1/4) | Amana 45774, 45774-K | Amana Vectric library#45774, Amana Vectric library#45774-K |
| 1/4 in 30° V-bit, 0.04 in tip | `cat-vbit-1-4in-30-04` | Amana (1/4) | Amana 45775 | Amana Vectric library#45775 |
| 1/4 in 30° V-bit, 0.06 in tip | `cat-vbit-1-4in-30-06` | Amana (1/4) | Amana 45776 | Amana Vectric library#45776 |
| 1/4 in 30° V-bit, 0.09 in tip | `cat-vbit-1-4in-30-09` | Amana (1/4) | Amana 45777 | Amana Vectric library#45777 |
| 1/4 in 45° V-bit | `cat-vbit-1-4in-45` | Whiteside (1/4) | Whiteside SC75 45 deg engraving, pencil point (Vectric name: "0.25 inches") _Note: diameter only from the Vectric tool name_ | Whiteside catalogue 2024 p.5 Engraving bits; Whiteside Vectric files#SC75.tool |
| 1/4 in 45° V-bit, 0.025 in tip | `cat-vbit-1-4in-45-025` | Amana (1/4) | Amana 45622, 45622-K | Amana Fusion library#45622, Amana Fusion library#45622-K |
| 1/4 in 45° V-bit, 0.042 in tip | `cat-vbit-1-4in-45-042` | Amana (1/4) | Amana 45623-K, 45623 | Amana Fusion library#45623-K, Amana Fusion library#45623 |
| 1/4 in 60° V-bit | `cat-vbit-1-4in-60` | Amana (1/4); Amana, Whiteside, Freud (1/4) | Amana 45760 / Amana 45624, 45624-K; Whiteside 1540, 1541 (3 flute) 60 deg V groove; Freud 20-150 V grooving 60 deg | Amana Vectric library#45760 / Amana Fusion library#45624, Amana Fusion library#45624-K, Whiteside catalogue 2024 p.11 V Groove, +1 more |
| 1/4 in 60° V-bit, 0.01 in tip | `cat-vbit-1-4in-60-01` | Amana (1/4) | Amana 45761 | Amana Vectric library#45761 |
| 1/4 in 60° V-bit, 0.02 in tip | `cat-vbit-1-4in-60-02` | Amana (1/4) | Amana 45763 | Amana Vectric library#45763 |
| 1/4 in 60° V-bit, 0.03 in tip | `cat-vbit-1-4in-60-03` | Amana (1/4) | Amana 45765 | Amana Vectric library#45765 |
| 1/4 in 60° V-bit, 0.04 in tip | `cat-vbit-1-4in-60-04` | Amana (1/4) | Amana 45766 | Amana Vectric library#45766 |
| 1/4 in 60° V-bit, 0.09 in tip | `cat-vbit-1-4in-60-09` | Amana (1/4) | Amana 45768 | Amana Vectric library#45768 |
| 1/4 in 90° V-bit | `cat-vbit-1-4in-90` | Amana, Whiteside, Freud (1/4) | Amana 45633-K, 45625, 45626-K, 45639-K, 45625-K, 45626-Z; Whiteside 1500 90 deg V groove (solid carbide); Freud 20-100 V grooving 90 deg | Amana Fusion library#45633-K, Amana Fusion library#45625, Amana Fusion library#45626-K, +3 more |
| 1/4 in 120° V-bit, 0.015 in tip | `cat-vbit-1-4in-120-015` | Amana (1/4) | Amana 45606-K | Amana Vectric library#45606-K |
| 3/8 in 30° V-bit | `cat-vbit-3-8in-30` | Amana (1/4) | Amana 45642-K | Amana Vectric library#45642-K |
| 3/8 in 90° V-bit | `cat-vbit-3-8in-90` | Amana, Whiteside, Freud (1/4) | Amana 45701, 45700; Whiteside 1501 90 deg V groove; Freud 20-102 V grooving 90 deg | Amana Fusion library#45701, Amana Vectric library#45700, Whiteside catalogue 2024 p.11 V Groove, +1 more |
| 1/2 in 60° V-bit | `cat-vbit-60` | Amana, Whiteside, Freud, Genmitsu (1/4) | Amana 45707, 45705; Whiteside 1550 60 deg V groove; Freud 20-152 V grooving 60 deg; Freud 20-154 V grooving 60 deg; Genmitsu VG03A 60 deg x 1/2" _Note: page lists shank as both 1/4" and 6.00 mm_ | Amana Fusion library#45707, Amana Fusion library#45705, Whiteside catalogue 2024 p.11 V Groove, +2 more |
| 1/2 in 90° V-bit | `cat-vbit-90` | Amana, Whiteside, Freud, Genmitsu (1/4) | Amana 45704, 45703; Whiteside 1502 90 deg V groove; Freud 20-104 V grooving 90 deg; Freud 20-502 V grooving 90 deg; Genmitsu VG03A 90 deg x 1/2" _Note: page lists shank as both 1/4" and 6.00 mm_ | Amana Fusion library#45704, Amana Vectric library#45703, Whiteside catalogue 2024 p.11 V Groove, +2 more |
| 3/4 in 60° V-bit | `cat-vbit-3-4in-60` | PwnCNC (1/4) | PwnCNC BV-SET-6912 60 deg x 3/4" | https://pwncnc.com/products/large-body-v-bit-grooving-set-60-90-120-deg-for-cnc-routers-1-4-shank |
| 3/4 in 90° V-bit | `cat-vbit-3-4in-90` | Amana, PwnCNC (1/4) | Amana 45714; PwnCNC BV-SET-6912 90 deg x 3/4" | Amana Vectric library#45714, https://pwncnc.com/products/large-body-v-bit-grooving-set-60-90-120-deg-for-cnc-routers-1-4-shank |
| 3/4 in 120° V-bit | `cat-vbit-3-4in-120` | Whiteside (1/4) | Whiteside 1554 120 deg V groove | Whiteside catalogue 2024 p.11 V Groove |
| 1 in 90° V-bit | `cat-vbit-1in-90` | Amana (1/4) | Amana RC-1141, 45722 | Amana Fusion library#RC-1141, Amana Vectric library#45722 |
| 1 in 120° V-bit | `cat-vbit-1in-120` | PwnCNC (1/4) | PwnCNC BV-SET-6912 120 deg x 1" | https://pwncnc.com/products/large-body-v-bit-grooving-set-60-90-120-deg-for-cnc-routers-1-4-shank |
| 3.175 mm 20° V-bit, 0.1 mm tip | `cat-vbit-3.175mm-20-0.1` | Genmitsu (1/8 in) | Genmitsu VG05B 20 deg, tip 0.1 mm, cutting dia 3.175 mm | https://www.sainsmart.com/products/genmitsu-vg05b-1-8-shank-degree-20-30-45-60-v-groove-cnc-router-bits-5pcs |
| 3.175 mm 30° V-bit, 0.1 mm tip | `cat-vbit-3.175mm-30-0.1` | Genmitsu (1/8 in) | Genmitsu VG05B 30 deg, tip 0.1 mm, cutting dia 3.175 mm | https://www.sainsmart.com/products/genmitsu-vg05b-1-8-shank-degree-20-30-45-60-v-groove-cnc-router-bits-5pcs |
| 3.175 mm 45° V-bit, 0.2 mm tip | `cat-vbit-3.175mm-45-0.2` | Genmitsu (1/8 in) | Genmitsu VG05B 45 deg, tip 0.2 mm, cutting dia 3.175 mm | https://www.sainsmart.com/products/genmitsu-vg05b-1-8-shank-degree-20-30-45-60-v-groove-cnc-router-bits-5pcs |
| 3.175 mm 60° V-bit, 0.1 mm tip | `cat-vbit-3.175mm-60-0.1` | Genmitsu (1/8 in) | Genmitsu VG05B 60 deg, tip 0.1 mm, cutting dia 3.175 mm | https://www.sainsmart.com/products/genmitsu-vg05b-1-8-shank-degree-20-30-45-60-v-groove-cnc-router-bits-5pcs |
| 3.175 mm 60° V-bit, 0.2 mm tip | `cat-vbit-3.175mm-60-0.2` | Genmitsu (1/8 in) | Genmitsu VG05B 60 deg, tip 0.2 mm, cutting dia 3.175 mm | https://www.sainsmart.com/products/genmitsu-vg05b-1-8-shank-degree-20-30-45-60-v-groove-cnc-router-bits-5pcs |

### Tapered ball nose

| Entry | id | Sold by (shank) | Products | Read from |
|---|---|---|---|---|
| 1/32 in 6° tapered ball nose, 1/4 in shank | `cat-tbn-1-32in-6-1-4in` | Bits & Bits (1/4) | Bits & Bits 1/32" tapered ball nose 12 deg ("6 degree side angle") | https://bitsbits.com/product/1-32-tapered-ball-nose-12-degree/ |
| 1/32 in 6.2° tapered ball nose, 1/4 in shank | `cat-tbn-1-32in-6.2-1-4in` | Amana, Freud (1/4) | Amana 46280-K, 46280; Freud 72-301 / 72-300 tapered ball tip 6.2 deg x 1/32 _Note: 72-300 angle shown "N/A" in the table; 6.2 for 72-301_ | Amana Fusion library#46280-K, Amana Fusion library#46280, https://www.eoasaw.com/product-category/router-bits/freud-router-bits-sets/freud-edge-treatment-grooving-bits/freud-tapered-ball-tip-bits/ |
| 1/16 in 3.5° tapered ball nose, 1/4 in shank | `cat-tbn-1-16in-3.5-1-4in` | Bits & Bits (1/4) | Bits & Bits 1/16" tapered ball nose 7 deg _Note: side angle inferred from the 1/8 7deg page ("3.5 degree side angle")_ | https://bitsbits.com/product-category/cnc-router-bits/tapered-cnc-router-bits/ |
| 1/16 in 5.4° tapered ball nose, 1/4 in shank | `cat-tbn-1-16in-5.4-1-4in` | Amana, Freud (1/4) | Amana 46282, 46282-K; Freud 72-400 / 72-401 tapered ball tip 5.4 deg x 1/16 | Amana Fusion library#46282, Amana Fusion library#46282-K, https://www.eoasaw.com/product-category/router-bits/freud-router-bits-sets/freud-edge-treatment-grooving-bits/freud-tapered-ball-tip-bits/ |
| 1/16 in 5.5° tapered ball nose, 1/4 in shank | `cat-tbn-1-16in-5.5-1-4in` | Amana, Shaper, Whiteside (1/4) | Amana 46252, 46252-S; Shaper SE1-2500-TB10M 11 deg tapered ball nose, 1" cut; Whiteside SC64 conical ball nose: 1/16 ball, 1/32 R, 11 deg included (sets 705) _Note: Shaper page: "Cutter Angle: 11°" (convention not stated) and no tip size; tip 1/16" from retailer listings (Rockler/Grizzly per search, pages not readable). 11° taken as included = 5.5°/side, same as Whiteside SC64 (11° included, 1/16" ball) and Amana 46252 (5.5° side, 1/16")_ | Amana Fusion library#46252, Amana Fusion library#46252-S, https://www.shapertools.com/en-us/store/product/11-deg-tapered-ball-nose-router-bit, +1 more |
| 1/16 in 6° tapered ball nose, 1/4 in shank | `cat-tbn-1-16in-6-1-4in` | Bits & Bits (1/4) | Bits & Bits 425-TB12-062 1/16" tapered ball nose 12 deg _Note: side angle inferred from the 1/32 12deg page convention_ | https://bitsbits.com/product-category/cnc-router-bits/tapered-cnc-router-bits/ |
| 1/8 in 1° tapered ball nose, 1/4 in shank | `cat-tbn-1-8in-1-1-4in` | Amana (1/4) | Amana 46284-K, 46284 | Amana Fusion library#46284-K, Amana Fusion library#46284 |
| 1/8 in 3.5° tapered ball nose, 1/4 in shank | `cat-tbn-1-8in-3.5-1-4in` | Whiteside, Bits & Bits (1/4) | Whiteside SC66 conical ball nose: 1/8 ball, 1/16 R, 7 deg included (sets 703, 705); Bits & Bits 4TEB7-125 1/8" tapered ball nose 7 deg ("3.5 degree side angle") | Whiteside catalogue 2024 p.3/p.5 Conical ball nose spirals, https://bitsbits.com/product/4teb7-125-3fl/ |
| 1/8 in 3.6° tapered ball nose, 1/4 in shank | `cat-tbn-1-8in-3.6-1-4in` | Amana, Freud (1/4) | Amana 46286-K, 46583, 46286; Freud 72-405 tapered ball tip 1/8, "7.2 deg" (retail titles: "7° x 1/8") _Note: UNCERTAIN per-side value: table says 7.2 deg, titles 7 deg, some listings "7.2 included"; 3.6/side assumed (included); could be 7/side_ | Amana Fusion library#46286-K, Amana Fusion library#46583, Amana Fusion library#46286, +1 more |
| 1/8 in 5° tapered ball nose, 1/4 in shank | `cat-tbn-1-8in-5-1-4in` | Amana (1/4) | Amana 46287 | Amana Fusion library#46287 |
| 1/8 in 6° tapered ball nose, 1/4 in shank | `cat-tbn-1-8in-6-1-4in` | Bits & Bits (1/4) | Bits & Bits 4TEB12-125 1/8" tapered ball nose 12 deg _Note: side angle inferred from the 1/32 12deg page convention_ | https://bitsbits.com/product-category/cnc-router-bits/tapered-cnc-router-bits/ |
| 1/8 in 7° tapered ball nose, 1/4 in shank | `cat-tbn-1-8in-7-1-4in` | Amana (1/4) | Amana 46288-K, 46288 _Note: [Fusion TA=3.5 differs from name; name used] / 7/side kept: vtdb included angle 14 and name "7 Deg" agree; 1/8 tip + 7deg/side reaches ~1/4 at the 1/2" cut length_ | Amana Fusion library#46288-K, Amana Fusion library#46288 |
| 3/16 in 1° tapered ball nose, 1/4 in shank | `cat-tbn-3-16in-1-1-4in` | Amana (1/4) | Amana 46298 | Amana Fusion library#46298 |
| 1/32 in 6.2° tapered ball nose, 1/8 in shank | `cat-tbn-1-32in-6.2-1-8in` | Amana (1/8) | Amana 46291 | Amana Fusion library#46291 |
| 1/16 in 5.4° tapered ball nose, 1/8 in shank | `cat-tbn-1-16in-5.4-1-8in` | Amana (1/8) | Amana 46293 | Amana Fusion library#46293 |
| 1 mm 5.4° tapered ball nose, 1/4 in shank | `cat-tbn-1mm-5.4-1-4in` | Amana (1/4 in) | Amana 46256 | Amana Fusion library#46256 |
| 0.5 mm 5.8° tapered ball nose, 6 mm shank | `cat-tbn-0.5mm-5.8-6mm` | Amana (6) | Amana HSS1298-M | Amana Vectric library#HSS1298-M |
| 0.5 mm 6.2° tapered ball nose, 6 mm shank | `cat-tbn-0.5mm-6.2-6mm` | Amana (6) | Amana 46473 | Amana Fusion library#46473, Amana Vectric library#46473 |
| 0.8 mm 6.2° tapered ball nose, 6 mm shank | `cat-tbn-0.8mm-6.2-6mm` | Amana (6) | Amana 46470 | Amana Fusion library#46470, Amana Vectric library#46470 |
| 1.5 mm 5.4° tapered ball nose, 6 mm shank | `cat-tbn-1.5mm-5.4-6mm` | Amana (6) | Amana 48422-K, 46472 | Amana Fusion library#48422-K, Amana Fusion library#46472, Amana Vectric library#46472 |
| 3.2 mm 1° tapered ball nose, 6 mm shank | `cat-tbn-3.2mm-1-6mm` | Amana (6) | Amana 46474 | Amana Fusion library#46474, Amana Vectric library#46474 |

### Tapered end mills

| Entry | id | Sold by (shank) | Products | Read from |
|---|---|---|---|---|
| 1/32 in 6.2° tapered end mill, 1/4 in shank | `cat-tem-1-32in-6.2-1-4in` | Amana (1/4) | Amana 46570 _Note: named "Flat Bottom" by Amana but both Amana files give a tip radius = half the tip dia (would be a tapered ball nose); kept as flat per the name_ | Amana Fusion library#46570 |
| 1/32 in 6.2° tapered end mill, 1/8 in shank | `cat-tem-1-32in-6.2-1-8in` | Amana (1/8) | Amana 46571 _Note: named "Flat Bottom" by Amana but both Amana files give a tip radius = half the tip dia (would be a tapered ball nose); kept as flat per the name_ | Amana Fusion library#46571 |
| 1/16 in 5.4° tapered end mill, 1/4 in shank | `cat-tem-1-16in-5.4-1-4in` | Amana (1/4) | Amana 46572 _Note: named "Flat Bottom" by Amana but both Amana files give a tip radius = half the tip dia (would be a tapered ball nose); kept as flat per the name_ | Amana Fusion library#46572 |
| 1/8 in 3.6° tapered end mill, 1/4 in shank | `cat-tem-1-8in-3.6-1-4in` | Amana (1/4) | Amana 46573 | Amana Fusion library#46573 |
| 1/8 in 7° tapered end mill, 1/4 in shank | `cat-tem-1-8in-7-1-4in` | Amana (1/4) | Amana 46576 | Amana Vectric library#46576 |

## Sizes asked for that no source showed (not in the catalogue)

The task's lists were examples to check. These were not found sold on a shank the Origin takes, so they are not in the catalogue:

- **End mills:** 7/8 in (Whiteside's 1/4 in shank straight bits jump from 3/4 in to 1 in); 10 mm and 12 mm (only on 1/2 in or 12 mm shanks in the sources read).
- **Ball nose:** 1/32 in; 1, 2, 4, 5 and 8 mm. A 5 mm ball nose can still be made with **New bit**.
- **Bowl bits:** every size except the four listed. Amana (45981 1/2 in, 45982 3/4 in, 46460 1/4 in), Whiteside (1370 7/16 in, 1372 3/4 in) and Freud
  (19-102 7/16 in, 19-104 1/2 in, 19-506 3/4 in) sell these on 1/4 in shanks. Their bigger bowl bits (1 in and more, 1-1/8 in, 1-1/4 in) are on 1/2 in shanks
  (Whiteside 1374 / 1376, Freud 19-126 / 19-578 / 99-026). No metric bowl bit was found. One listing named "1in Bowl and Tray Bit 1/4in SH" (QIC Tools,
  sold on zoro.com) could not be read (HTTP 403), so it is not in.
- **V-bits:** 1 in 60° and 1/2 in 120° (no source). Bits with no stated cutting diameter (Shaper's own 60° / 90° engraving bits, Whiteside SC70 / SC71 / SC76,
  Genmitsu VE10) are not entries of their own; the same angles are in the catalogue from makers that state the diameter. Folding bits for aluminium composite panel
  (Amana 45792 / 45795 / 45798, 108° and 135°) and insert cutters (Amana RC-...) were left out as not for wood, except where the same geometry is sold as a plain bit.
- **Tapered bits:** most of the owner's example grid (0.1 / 0.25 / 0.75 mm tips; 1.5°, 2.5°, 7.5°, 10°, 15° per side on 3 mm shanks). The SpeTool and Genmitsu
  1/8 in shank tapered sets (0.25 / 0.5 / 0.75 / 1 mm radius) publish no taper angle, so they cannot be entries. Near duplicates within 0.1° of an entry are not
  separate entries: SpeTool W01014 (1/8 in tip, 3.58°, close to 3.6°) and W01016 (1/32 in tip, 6.28°, close to 6.2°). SpeTool W01006 (1 mm tip, 4.82°) is left out:
  the app shows angles to 0.1°, so it would read as 4.8°.

## Pages that could not be read

| Page | Why |
|---|---|
| https://www.amanatool.com/cnc-tool-databases-for-fusion-360tm-vectric, https://www.amanatool.com/view-amana-tool-vectric-library | 403 (the whole amanatool.com host); the files came from ToolsToday |
| whiteside-routerbits product pages (/collections/bowl-tray-bits/products/1370, /products/sc64, /products.json) | 429 Too Many Requests on every try; the Whiteside catalogue PDF was used instead |
| https://www.rockler.com/router-bits-for-shaper-origin, https://rockler.com/shaper-cnc-11-tapered-ball-nose-router-bit | 404 |
| https://www.grizzly.com/products/shaper-tools-11-degree-tapered-ball-nose-router-bit/t33717 | 403 |
| https://www.ultimatetools.ca/products/shaper-tools-11-degree-tapered-ball-nose-upcut-spiral-router-bit-se1-2500-tb10m, https://www.toolnut.com/products/freud-72-405-7-deg-x-1-8-tapered-ball-tip, https://dealer-eu.shapertools.com/en-be/products/engraving-router-bit | 429 |
| https://www.rockler.com/freud-87-308-3-piece-fine-detail-cnc-router-bit-set | the response could not be read (header overflow) |
| https://spetools.com/products/w01005-2d-3d-ball-nose-end-mills | 404 |
| https://www.zoro.com/qic-tools-1in-bowl-and-tray-bit-14in-sh-cfb111214/i/G610386973/ | 403 |
| Two Moose tapered carving sets | no maker page found |
| Yonico V-groove bits | only marketplace listings, with shanks that disagree; not used |

## Doubts to check

- **Shaper's 11° tapered ball nose** (SE1-2500-TB10M): its page says "Cutter Angle: 11°" with no tip size. Read here as 11° **included** (5.5° per side, the same
  as Whiteside SC64 and Amana 46252) with a 1/16 in tip; the tip size came from retailers' search snippets only.
- **Freud 72-405:** sources say 7°, 7.2° and "7.2° included". Read as 3.6° per side, the same as Amana 46286 (1/8 in tip).
- **Amana's files disagree with their own names in a few rows** (46288 taper 3.5 vs "7 Deg"; 45611-K; 46570 / 46572 named "Flat Bottom" but carrying a tip radius):
  the product name was used.
- **Bits & Bits 1/16 in tapered ball nose 7°:** read as 3.5° per side, as their sister pages state the per-side angle.
- **Amana 45628** (1/4 in 15° V, 0.02 in tip) and the other engraving flats come from the Amana libraries' tip width; the product pages were not readable.
- **Whiteside SC75** (1/4 in 45° pointed): its diameter comes from the Vectric tool name only.
- **The 1 in end mill** is sold as a straight bit (Whiteside 1033) and as a surfacing insert cutter (Amana RC-2243); both are flat-bottomed 1 in cutters on 1/4 in shanks.
