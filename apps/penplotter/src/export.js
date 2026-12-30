// Export: run the in-browser vpype pipeline on every exportable toolpath,
// render G-code per toolpath, package as a ZIP, and trigger a download.
// No backend needed — everything happens client-side via app/js/vpype/.

import { state, toolpathPenId } from "./state.js";
import { $, toast } from "./dom.js";
import { expandLayerWithFill } from "#core/plot/fills/index.js";   // PP-6: shared fill registry
import { expandLayerOutline } from "#core/plot/outlines/index.js"; // PP-6: shared outline registry
import { toolpathToGcodeSections, toolpathToPolylines, buildZip, renderPlotSvg, NO_PEN_NAME, NO_PEN_COLOR } from "#core/plot/index.js";   // PP-6 + TASK 1192: shared vpype gcode, zip, plot SVG
import { PEN_WIDTH } from "./fields.js";                           // TASK 1203: default pen width for the No pen group
import { collectToolpathShapes } from "./core-geometry.js";         // TASK 440: unified shapes-of-a-toolpath
import { track } from "#ui/analytics.js"; // TASK 738
import { getGoogleAccount } from "#ui/cloud/google-account.js";
import { getProjectStore } from "#ui/project-store.js";
import { driveErrorText } from "#ui/cloud/drive-errors.js";
import { PLOT_FILES_FOLDER_NAME } from "#ui/cloud/drive-adapter.js";
import { GOOGLE } from "#ui/cloud/providers.js";

const NO_ACTIVE_MSG = "No active toolpaths selected for export — check at least one.";
const NOTHING_TO_PLOT_MSG = "Nothing to plot — draw or import geometry on the Design tab, then target it with + Outline or + Fill.";

/** Safe file stem for the Drive plot file: the current design's name, slugged safely (fall back to "plot"). */
export function plotDriveStem(designName) {
    const raw = String(designName || "").trim().replace(/\.svg$/i, "").trim();
    if (!raw || raw.toLowerCase() === "untitled") return "plot";
    const slug = raw.replace(/[\\/:*?"<>|\x00-\x1f]+/g, "_").replace(/\s+/g, " ").replace(/^\.+|\.+$/g, "").trim();
    return slug || "plot";
}

export function installExportButton({ getDesignName } = {}) {
    $("#exportBtn").onclick = onExportClick;
    const svgBtn = $("#exportPlotSvgBtn");
    if (svgBtn) svgBtn.onclick = () => onExportPlotSvgClick({ getDesignName });
}

export async function onExportClick() {
    if (state.toolpaths.every(tp => !tp.export)) {
        return toast(NO_ACTIVE_MSG, true);
    }

    const btn = $("#exportBtn"); // null when the sidebar triggers the export before the Export stage was ever mounted
    if (btn) { btn.disabled = true; btn.textContent = "Exporting…"; }
    try {
        const entries = buildGcodeEntries();
        if (entries.length === 0) {
            return toast(NOTHING_TO_PLOT_MSG, true);
        }
        const zip = buildZip(entries);
        downloadBlob(zip, "plotter_gcode.zip");
        track("export:gcode"); // TASK 738
        toast(exportSummary(entries.length));
    } catch (e) {
        toast(e.message, true);
        console.error(e);
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = "Export G-code (.zip)"; }
    }
}

export async function onExportPlotSvgClick({ getDesignName, account = getGoogleAccount(), store = getProjectStore(), download = downloadBlob, notify = toast } = {}) {
    if (state.toolpaths.every(tp => !tp.export)) {
        return notify(NO_ACTIVE_MSG, true);
    }

    const btn = typeof document !== "undefined" ? $("#exportPlotSvgBtn") : null; // null before Export stage mounts or in headless Node
    if (btn) { btn.disabled = true; btn.textContent = "Exporting…"; }
    try {
        const svg = buildPlotSvg();
        if (!svg) {
            return notify(NOTHING_TO_PLOT_MSG, true);
        }
        download(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }), "plot.svg");
        track("export:svg"); // TASK 1192 (declared feature in analytics-events.js)
        const signedIn = !!(account && account.state && account.state().signedIn);
        if (signedIn && store && store.cloud && store.cloud.plotFile) {
            const stem = plotDriveStem(typeof getDesignName === "function" ? getDesignName() : state.currentProject?.name);
            try {
                const saved = await store.cloud.plotFile.write(stem, svg);
                notify(`Saved to Drive: ${GOOGLE.rootFolderName}/${PLOT_FILES_FOLDER_NAME}/${saved.name}`);
            } catch (driveErr) {
                notify(driveErrorText(driveErr), true);
                console.error(driveErr);
            }
        } else {
            notify("Exported plot file → plot.svg");
        }
    } catch (e) {
        notify(e.message, true);
        console.error(e);
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = "Export plot file (.svg)"; }
    }
}

function exportableToolpaths() {
    const items = [];
    for (const tp of state.toolpaths) {
        if (!tp.export) continue;
        const targetShapes = collectToolpathShapes(tp);
        if (targetShapes.length === 0) continue;

        const finalShapes = expandToolpathShapes(tp, targetShapes);
        if (finalShapes.length === 0) continue;

        items.push({ tp, shapes: finalShapes });
    }
    return items;
}

/** Group exportable toolpaths by pen, in the order each pen first appears in the toolpath panel.
 *  Shared by per-pen G-code export and plot SVG export so grouping and order cannot drift (TASK 1192). */
export function toolpathsByPen() {
    const groups = new Map();
    for (const it of exportableToolpaths()) {
        const penId = toolpathPenId(it.tp);
        if (!groups.has(penId)) groups.set(penId, []);
        groups.get(penId).push(it);
    }
    return [...groups.entries()].map(([penId, items]) => ({
        penId,
        pen: penId ? (state.plotColors.find(p => p.id === penId) || null) : null,
        items,
    }));
}

/** Build the G-code ZIP entries ({ name, content }) for buildZip(): one file per pen (default) or one per exportable
 *  toolpath, per state.settings.export_files. Exported (PP-6) so the live-verify can inspect the gcode. */
export function buildGcodeEntries() {
    const perPen = state.settings.export_files !== "toolpath";
    const gcodeOf = ({ tp, shapes }) => toolpathToGcodeSections(shapes, {
        penUpZ:    state.settings.pen_up_z,
        penDownZ:  state.settings.pen_down_z,
        drawFeed:  state.settings.draw_feed,
        zFeed:     state.settings.z_feed,
        mergeTol:  0.05,
        simplifyTol: state.settings.tolerance_mm,
        docH:      state.doc.h,
        flipY:     true,
        label:     tp.name,
    });

    const slug = (s) => String(s).replace(/[^a-z0-9_-]/gi, "_");
    if (!perPen) {
        return exportableToolpaths().map((it, i) => {
            const sections = gcodeOf(it);
            return {
                name: `${i + 1}_${slug(it.tp.name || `toolpath_${i + 1}`)}.gcode`,
                content: sections.header + sections.body + sections.footer,
            };
        });
    }

    // One file per pen, in the order each pen first appears in the panel; the preamble/postamble appear once.
    return toolpathsByPen().map(({ penId, pen, items }, i) => {
        const sectionsList = items.map(gcodeOf);
        const name = penId && pen ? slug(pen.name || pen.color || `pen_${i + 1}`) : "no-pen";
        return {
            name: `${i + 1}_${name}.gcode`,
            content: sectionsList[0].header + sectionsList.map(s => s.body).join("") + sectionsList[0].footer,
        };
    });
}

/** Build the standalone per-pen plot SVG string (mm, Y down, document coordinates) using the same pen grouping and
 *  merged/simplified polylines as per-pen G-code (TASK 1192). Returns null when there is nothing to plot. */
export function buildPlotSvg() {
    const byPen = toolpathsByPen();
    if (byPen.length === 0) return null;
    const polyOpts = { mergeTol: 0.05, simplifyTol: state.settings.tolerance_mm };
    const groups = byPen.map(({ penId, pen, items }, i) => ({
        name: penId && pen ? (pen.name || pen.color || `Pen ${i + 1}`) : NO_PEN_NAME,
        color: penId && pen ? (pen.color || NO_PEN_COLOR) : NO_PEN_COLOR,
        width: penId && pen ? (pen.width ?? PEN_WIDTH.default) : PEN_WIDTH.default, // TASK 1203: the pen's own width, mm
        polylines: items.flatMap(({ shapes }) => toolpathToPolylines(shapes, polyOpts)),
    })).filter(g => g.polylines.length > 0);
    if (groups.length === 0) return null;
    return renderPlotSvg({ width: state.doc.w, height: state.doc.h, groups });
}

/** The export toast: how many files, and in which mode. */
export function exportSummary(count) {
    const mode = state.settings.export_files === "toolpath" ? "one per toolpath" : "one per pen";
    return `Exported ${count} G-code file${count === 1 ? "" : "s"} (${mode}) → plotter_gcode.zip`;
}

/** Apply outline/fill expansion (the same logic Render uses) so the
 *  shapes fed to vpype already include dashed outlines, hatching, etc. */
function expandToolpathShapes(tp, targetShapes) {
    const outlineShapes = tp.type === "outline" && tp.drawOutline !== false
        ? expandLayerOutline(targetShapes, tp.outline)
        : [];
    const filled = tp.type === "fill"
        ? expandLayerWithFill({ ...tp, shapes: targetShapes })
        : [];
    const fillOnly = tp.type === "fill"
        ? filled.slice(targetShapes.length)
        : [];
    return [...outlineShapes, ...fillOnly];
}

export { collectToolpathShapes };

function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
}
