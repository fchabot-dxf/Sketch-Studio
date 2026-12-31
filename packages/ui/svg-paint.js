// packages/ui/svg-paint.js — TASK 1196 (UNIFY-7): THE SVG paint resolver, shared. Moved verbatim from apps/penplotter/src/svg-import.js, where it
// was Pen Plotter's own: an element's effective fill + stroke (XML attributes and inline style, inherited down the tree, a gradient read as its first
// stop), normalised to lowercase #rrggbb, null for none. Pen Plotter's import (apps/penplotter/src/core-import.js) and Trace's Send to Design
// (apps/trace/src/edit-view.js) pass inheritPaint to the shared importer (#ui/sketch-import.js), which keeps each shape's resolved paint as its
// #core/document.js `paint` field. A named colour is resolved by the browser (a throwaway element), so the DOM is read only for those.

/** Resolve effective fill + stroke for a node, inheriting from the parent
 *  paint state. Honors both XML attributes and inline `style="..."`. */
export function inheritPaint(node, parentPaint) {
    if (!node || node.nodeType !== 1) return parentPaint;
    const fill = readPaint(node, "fill");
    const stroke = readPaint(node, "stroke");
    return {
        fill: fill === undefined ? parentPaint.fill : fill,
        stroke: stroke === undefined ? parentPaint.stroke : stroke,
    };
}

function readPaint(node, attr) {
    const direct = node.getAttribute && node.getAttribute(attr);
    if (direct != null) {
        const raw = direct.trim();
        const lower = raw.toLowerCase();
        const gradientMatch = lower.match(/^url\(\s*['"]?#([^\)'"]+)['"]?\s*\)$/);
        if (gradientMatch) {
            const color = resolveGradientColor(node, gradientMatch[1]);
            if (color != null) return color;
        }
        if (lower === "none" || lower === "transparent") return null;
        if (lower !== "") return normalizeColor(raw);
    }
    const style = node.getAttribute && node.getAttribute("style");
    if (style) {
        const re = new RegExp(`(?:^|;)\\s*${attr}\\s*:\\s*([^;]+)`, "i");
        const m = style.match(re);
        if (m) {
            const raw = m[1].trim();
            const lower = raw.toLowerCase();
            const gradientMatch = lower.match(/^url\(\s*['"]?#([^\)'"]+)['"]?\s*\)$/);
            if (gradientMatch) {
                const color = resolveGradientColor(node, gradientMatch[1]);
                if (color != null) return color;
            }
            if (lower === "none" || lower === "transparent") return null;
            return normalizeColor(raw);
        }
    }
    return undefined;
}

function resolveGradientColor(node, gradientId) {
    const doc = node.ownerDocument || document;
    const grad = doc.getElementById(gradientId);
    if (!grad) return undefined;
    const tag = grad.tagName && grad.tagName.toLowerCase();
    if (tag !== "lineargradient" && tag !== "radialgradient") return undefined;

    const stopColors = [];
    for (const stop of Array.from(grad.querySelectorAll("stop"))) {
        const stopColor = parseStopColor(stop);
        if (stopColor) stopColors.push(stopColor);
    }
    if (!stopColors.length) return undefined;
    return normalizeColor(stopColors[0]);
}

function parseStopColor(stop) {
    const direct = stop.getAttribute && stop.getAttribute("stop-color");
    if (direct != null && direct.trim() !== "") return direct.trim();
    const style = stop.getAttribute && stop.getAttribute("style");
    if (style) {
        const m = style.match(/(?:^|;)\s*stop-color\s*:\s*([^;]+)/i);
        if (m && m[1].trim() !== "") return m[1].trim();
    }
    return null;
}

/** Pen color = fill if it exists and isn't none, else stroke, else null.
 *  Filled shapes drive the layer color because that's the visible color
 *  the user designed with — and a pen plotter realizes "fill" as a
 *  hatching pattern in the same color. */
export function penColorFor(paint) {
    if (paint.fill) return paint.fill;
    if (paint.stroke) return paint.stroke;
    return null;
}

/** Convert any CSS color (named, #rgb, #rrggbb, rgb(...)) to lowercase #rrggbb. */
function normalizeColor(color) {
    if (!color) return "#111111";
    const c = String(color).trim().toLowerCase();
    // Hex shorthand.
    if (/^#[0-9a-f]{3}$/.test(c)) {
        return "#" + c[1] + c[1] + c[2] + c[2] + c[3] + c[3];
    }
    if (/^#[0-9a-f]{6}$/.test(c)) return c;
    // rgb(...) / rgba(...).
    const rgb = c.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/);
    if (rgb) {
        const hex = (n) => Math.max(0, Math.min(255, +n)).toString(16).padStart(2, "0");
        return "#" + hex(rgb[1]) + hex(rgb[2]) + hex(rgb[3]);
    }
    // Named color — defer to the browser via a throwaway element.
    if (!_colorProbe) {
        _colorProbe = document.createElement("div");
        _colorProbe.style.display = "none";
        document.body.appendChild(_colorProbe);
    }
    _colorProbe.style.color = "";
    _colorProbe.style.color = c;
    const computed = window.getComputedStyle(_colorProbe).color;
    if (computed) {
        const m = computed.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/);
        if (m) {
            const hex = (n) => Math.max(0, Math.min(255, +n)).toString(16).padStart(2, "0");
            return "#" + hex(m[1]) + hex(m[2]) + hex(m[3]);
        }
    }
    return "#111111";
}
let _colorProbe = null;
