// ═══════════════════════════════════════════════════════════════════════════════
// CURSOR & ICON MANAGER - Single source of truth for UI icons and Cursors
// ═══════════════════════════════════════════════════════════════════════════════

import { dbg } from '#core/debug.js';
import { TOOL_MODES, CONSTRAINT_TOOLS } from '#core/constants.js';

// Central definition of all icons. 
// These paths will be used for BOTH the UI buttons (via <symbol>) and the Cursors (via Data URI).
// Colors like 'currentColor' and 'var(--icon-accent)' work in UI but must be replaced for Cursors.
const ICONS = {
    // --- CONSTRAINT ICONS ---
    'icon-hv': {
        viewBox: '0 0 9 14',
        content: `
            <g stroke="var(--icon-accent, #ef4444)">
                <path d="M3.239,7.53L3.239,0.814"/><path d="M7.467,10.939L0.75,10.939"/>
                <path d="M2.778,4.771L1.147,3.14"/><path d="M4.707,11.401L3.076,13.032"/>
                <path d="M2.749,7.29L1.118,5.659"/><path d="M7.227,11.429L5.596,13.06"/>
                <path d="M3.034,2.369L1.479,0.814"/><path d="M2.306,11.144L0.75,12.7"/>
            </g>
            <g stroke="currentColor"><path d="M4.903,0.707L4.903,7.487"/><path d="M7.487,9.28L0.707,9.28"/></g>`
    },
    'icon-parallel': {
        viewBox: '0 0 13 13',
        content: `<path d="M9.449,0.707L0.707,9.449" stroke="var(--icon-accent, #ef4444)"/>
                  <path d="M11.822,3.298L3.08,12.04" stroke="currentColor"/>`
    },
    'icon-perpendicular': {
        viewBox: '0 0 13 13',
        content: `<path d="M6.169,11.88L0.707,6.418" stroke="var(--icon-accent, #ef4444)"/>
                  <path d="M12.135,0.707L4.276,8.566" stroke="currentColor"/>`
    },
    'icon-coincident': {
        viewBox: '0 0 12 15',
        content: `<g stroke="currentColor"><path d="M1.657,3.308l0,7.289"/><path d="M11.003,13.324l-8.308,0"/><path d="M2.449,9.731l-1.478,0"/></g>
                  <g stroke="var(--icon-accent, #ef4444)"><path d="M1.71,14.262l0,-0.936"/><path d="M1.658,1.643l0,-0.936"/><path d="M0.759,14.262l0,-0.936"/><path d="M0.707,1.643l0,-0.936"/></g>`
    },
    'icon-collinear': {
        viewBox: '0 0 15 12',
        content: `<path d="M13.859,0.707L10.19,4.376" stroke="var(--icon-accent, #ef4444)"/>
                  <g stroke="currentColor"><path d="M8.469,6.125L3.306,11.288"/><path d="M5.01,0.707L0.707,5.01"/><path d="M5.123,0.741L0.82,5.044"/><path d="M5.674,6.34L2.685,3.351"/><path d="M6.033,6.657L6.033,5.305"/><path d="M5.933,6.657L4.582,6.657"/></g>`
    },
    'icon-tangent': {
        viewBox: '0 0 13 13',
        content: `<circle cx="4.488" cy="8.121" r="3.988" stroke="var(--icon-accent, #ef4444)" fill="none"/><path d="M4.122,0.707L12.065,8.651" stroke="currentColor" stroke-linecap="square"/>`
    },
    'icon-equal': {
        viewBox: '0 0 11 5',
        content: `<path d="M10.083,0.707L0.722,0.707" stroke="var(--icon-accent, #ef4444)"/>
                  <path d="M10.068,4.187L0.707,4.187" stroke="currentColor"/>`
    },
    'icon-midpoint': {
        viewBox: '0 0 13 13',
        content: `<path d="M6.5,2 L11.5,11 L1.5,11 Z" stroke="var(--icon-accent, #ef4444)" fill="none"/>`
    },
    // task 563: no symmetry glyph exists in the glyph set: a declared one, two triangles mirrored across a dashed line
    'icon-symmetric': {
        viewBox: '0 0 13 13',
        content: `<path d="M6.5,0.8 L6.5,12.2" stroke="var(--icon-accent, #ef4444)" stroke-dasharray="1.6 1.2"/>
                  <path d="M4.6,3 L4.6,10 L0.8,6.5 Z" stroke="currentColor" fill="none"/><path d="M8.4,3 L8.4,10 L12.2,6.5 Z" stroke="currentColor" fill="none"/>`
    },

    // --- Header / UI icons that must survive initCursors() ---
    'icon-cog': {
        // Using user-supplied gear.svg artwork (50x50 viewBox preserves original detail)
        viewBox: '0 0 50 50',
        content: `
            <!-- Outer ring with inner hole (evenodd fill-rule preserves transparent center) -->
            <path d="M25 34c-5 0-9-4-9-9s4-9 9-9 9 4 9 9-4 9-9 9zm0-16c-3.9 0-7 3.1-7 7s3.1 7 7 7 7-3.1 7-7-3.1-7-7-7z" fill="currentColor" fill-rule="evenodd"/>
            <path d="M27.7 44h-5.4l-1.5-4.6c-1-.3-2-.7-2.9-1.2l-4.4 2.2-3.8-3.8 2.2-4.4c-.5-.9-.9-1.9-1.2-2.9L6 27.7v-5.4l4.6-1.5c.3-1 .7-2 1.2-2.9l-2.2-4.4 3.8-3.8 4.4 2.2c.9-.5 1.9-.9 2.9-1.2L22.3 6h5.4l1.5 4.6c1 .3 2 .7 2.9 1.2l4.4-2.2 3.8 3.8-2.2 4.4c.5.9.9 1.9 1.2 2.9l4.6 1.5v5.4l-4.6 1.5c-.3 1-.7 2-1.2 2.9l2.2 4.4-3.8 3.8-4.4-2.2c-.9.5-1.9.9-2.9 1.2L27.7 44z" stroke="currentColor" fill="none"/>
        `
    },

    // TASK 615: the canvas overlay's Construction (a dashed line) and Recenter (corner brackets round a centre dot) buttons
    'icon-construction': {
        viewBox: '0 0 24 24',
        content: `<line x1="4" y1="20" x2="20" y2="4" stroke="currentColor" stroke-width="2" stroke-dasharray="4 3.5" stroke-linecap="round"/>`
    },
    'icon-recenter': {
        viewBox: '0 0 24 24',
        content: `<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/><circle cx="12" cy="12" r="2" fill="currentColor"/>`
    },

    // TASK 1167: the footer's picture button (a framed picture: the canvas as it is) and its hold-menu's cropped choice (crop corners round the drawn content)
    'icon-picture-view': {
        viewBox: '0 0 24 24',
        content: `<g stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"><rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M3.5 16l4.5-4.5 4 4 3-3 5.5 5.5"/></g><circle cx="16" cy="9.5" r="1.4" fill="currentColor"/>`
    },
    'icon-picture-crop': {
        viewBox: '0 0 24 24',
        content: `<g stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M7 3v14h14M3 7h14v14"/></g>`
    },

    // TASK 618: the Sketches button over the canvas (phones: the SKETCHES list is a drawer): a stack of layers
    'icon-layers': {
        viewBox: '0 0 24 24',
        content: `<path d="M12 3 3 8l9 5 9-5-9-5z" stroke="currentColor" stroke-width="2" stroke-linejoin="round" fill="none"/><path d="M3 12.5l9 5 9-5M3 17l9 5 9-5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`
    },
    // TASK 619: Pen Plotter's Panel drawer button in the canvas corner (< 768px): side panel icon
    'icon-panel': {
        viewBox: '0 0 24 24',
        content: `<rect x="3" y="4" width="18" height="16" rx="2" stroke="currentColor" stroke-width="2" fill="none"/><line x1="15" y1="4" x2="15" y2="20" stroke="currentColor" stroke-width="2"/>`
    },
    // TASK 619: Footer Delete (filled circle + white X) and Clear sketch (outlined trash can).
    'icon-circle-x': {
        viewBox: '0 0 24 24',
        content: `<circle cx="12" cy="12" r="10" fill="currentColor"/><path d="M8.5 8.5l7 7M15.5 8.5l-7 7" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>`
    },
    'icon-trash': {
        viewBox: '0 0 24 24',
        content: `<g stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M9.5 6V4.5A1.5 1.5 0 0 1 11 3h2a1.5 1.5 0 0 1 1.5 1.5V6"/><rect x="4" y="6" width="16" height="3.2" rx="1.4"/><path d="M5.7 9.2L7 19.3A2 2 0 0 0 9 21h6a2 2 0 0 0 2-1.7L18.3 9.2"/><path d="M9.2 12.2l.4 5.8M12 12.2v5.8M14.8 12.2l-.4 5.8"/></g>`
    },

    'icon-terminal': {
        viewBox: '0 0 24 24',
        content: `<polyline points="4 17 10 12 4 7" stroke="currentColor" fill="none"/><line x1="12" y1="19" x2="20" y2="19" stroke="currentColor" fill="none"/>`
    },

    // --- DRAWING TOOL ICONS (Used for Cursors) ---
    'icon-tool-select': {
        viewBox: '0 0 24 24',
        content: `<path d="M5.5 3l11.5 11.5-5.5.5 3.5 8-2.5 1-3.5-8-5 5V3z" fill="white" stroke="black" stroke-width="1" stroke-linejoin="round"/>`
    },
    'icon-tool-pan': {
        viewBox: '0 0 24 24',
        content: `<g stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 11V6a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v0"/><path d="M14 10V4a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v2"/><path d="M10 10.5V6a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v8"/><path d="M18 11a2 2 0 1 1 4 0v3a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/></g>`
    },
    'icon-tool-line': {
        viewBox: '0 0 24 24',
        content: `<line x1="4" y1="20" x2="20" y2="4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`
    },
    'icon-tool-rect': {
        viewBox: '0 0 24 24',
        content: `<rect x="3" y="5" width="18" height="14" rx="2" stroke="currentColor" stroke-width="2" fill="none"/>`
    },
    'icon-tool-rect-2pt': {
        viewBox: '0 0 24 24',
        content: `<rect x="4" y="4" width="16" height="16" stroke="currentColor" stroke-width="2" fill="none"/><circle cx="4" cy="4" r="2" fill="currentColor"/><circle cx="20" cy="20" r="2" fill="currentColor"/>`
    },
    'icon-tool-rect-center': {
        viewBox: '0 0 24 24',
        content: `<rect x="4" y="4" width="16" height="16" stroke="currentColor" stroke-width="2" fill="none"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="20" cy="20" r="2" fill="currentColor"/>`
    },
    'icon-tool-rect-3pt': {
        viewBox: '0 0 24 24',
        content: `<rect x="4" y="4" width="16" height="16" stroke="currentColor" stroke-width="2" fill="none"/><circle cx="4" cy="4" r="2" fill="currentColor"/><circle cx="20" cy="4" r="2" fill="currentColor"/><circle cx="20" cy="20" r="2" fill="currentColor"/>`
    },
    'icon-tool-slot-c2c': {
        viewBox: '0 0 24 24',
        content: `<path d="M7.5 8 H16.5 A4 4 0 0 1 16.5 16 H7.5 A4 4 0 0 1 7.5 8 Z" stroke="currentColor" stroke-width="2" fill="none"/><line x1="7.5" y1="12" x2="16.5" y2="12" stroke="var(--icon-accent, #ef4444)" stroke-width="1.3" stroke-dasharray="2 1.5"/><circle cx="7.5" cy="12" r="2" fill="var(--icon-accent, #ef4444)"/><circle cx="16.5" cy="12" r="2" fill="var(--icon-accent, #ef4444)"/>`
    },
    'icon-tool-slot-overall': {
        viewBox: '0 0 24 24',
        content: `<path d="M7.5 8 H16.5 A4 4 0 0 1 16.5 16 H7.5 A4 4 0 0 1 7.5 8 Z" stroke="currentColor" stroke-width="2" fill="none"/><line x1="3.5" y1="12" x2="20.5" y2="12" stroke="var(--icon-accent, #ef4444)" stroke-width="1.3" stroke-dasharray="2 1.5"/><circle cx="3.5" cy="12" r="2" fill="var(--icon-accent, #ef4444)"/><circle cx="20.5" cy="12" r="2" fill="var(--icon-accent, #ef4444)"/>`
    },
    'icon-tool-slot-center': {
        viewBox: '0 0 24 24',
        content: `<path d="M7.5 8 H16.5 A4 4 0 0 1 16.5 16 H7.5 A4 4 0 0 1 7.5 8 Z" stroke="currentColor" stroke-width="2" fill="none"/><line x1="7.5" y1="12" x2="16.5" y2="12" stroke="var(--icon-accent, #ef4444)" stroke-width="1.3" stroke-dasharray="2 1.5"/><circle cx="12" cy="12" r="2" fill="var(--icon-accent, #ef4444)"/><circle cx="16.5" cy="12" r="2" fill="var(--icon-accent, #ef4444)"/>`
    },
    'icon-tool-slot-arc3': {
        viewBox: '0 0 24 24',
        content: `<path d="M1.4 12.5 A13 13 0 0 1 22.6 12.5 A3 3 0 0 1 17.7 16 A7 7 0 0 0 6.3 16 A3 3 0 0 1 1.4 12.5 Z" stroke="currentColor" stroke-width="1.9" fill="none" stroke-linejoin="round"/><path d="M3.8 14.3 A10 10 0 0 1 20.2 14.3" stroke="var(--icon-accent, #ef4444)" stroke-width="1.3" stroke-dasharray="2 1.5" fill="none"/><circle cx="3.8" cy="14.3" r="1.8" fill="var(--icon-accent, #ef4444)"/><circle cx="12" cy="10" r="1.8" fill="var(--icon-accent, #ef4444)"/><circle cx="20.2" cy="14.3" r="1.8" fill="var(--icon-accent, #ef4444)"/>`
    },
    'icon-tool-slot-arccenter': {
        viewBox: '0 0 24 24',
        content: `<path d="M1.4 12.5 A13 13 0 0 1 22.6 12.5 A3 3 0 0 1 17.7 16 A7 7 0 0 0 6.3 16 A3 3 0 0 1 1.4 12.5 Z" stroke="currentColor" stroke-width="1.9" fill="none" stroke-linejoin="round"/><path d="M3.8 14.3 A10 10 0 0 1 20.2 14.3" stroke="var(--icon-accent, #ef4444)" stroke-width="1.3" stroke-dasharray="2 1.5" fill="none"/><circle cx="12" cy="20" r="1.9" fill="var(--icon-accent, #ef4444)"/><circle cx="3.8" cy="14.3" r="1.8" fill="var(--icon-accent, #ef4444)"/><circle cx="20.2" cy="14.3" r="1.8" fill="var(--icon-accent, #ef4444)"/>`
    },
    'icon-tool-arc-3pt': {
        viewBox: '0 0 24 24',
        content: `<path d="M4 12a8 8 0 0 1 16 0" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/><circle cx="4" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="4" r="1.5" fill="currentColor"/><circle cx="20" cy="12" r="1.5" fill="currentColor"/>`
    },
    'icon-tool-arc-cse': {
        viewBox: '0 0 24 24',
        content: `<path d="M18 18 A 12 12 0 0 0 6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/><circle cx="6" cy="18" r="2" fill="currentColor"/><circle cx="18" cy="18" r="1.5" fill="currentColor"/><circle cx="6" cy="6" r="1.5" fill="currentColor"/>`
    },
    'icon-tool-circle': {
        viewBox: '0 0 24 24',
        content: `<circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="2" fill="none"/>`
    },
    'icon-tool-polygon': {
        viewBox: '0 0 24 24',
        content: `<path d="M12 2.5 L20.2 7.25 V16.75 L12 21.5 L3.8 16.75 V7.25 Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round" fill="none"/>`
    },
    'icon-tool-bezier': {
        // A cubic curve with its two endpoint anchors (currentColor) and two control-point handles (accent red).
        viewBox: '0 0 24 24',
        content: `<path d="M3 19 C 7 4, 17 4, 21 19" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/><line x1="3" y1="19" x2="7" y2="4" stroke="var(--icon-accent, #ef4444)" stroke-width="1"/><line x1="21" y1="19" x2="17" y2="4" stroke="var(--icon-accent, #ef4444)" stroke-width="1"/><circle cx="3" cy="19" r="2" fill="currentColor"/><circle cx="21" cy="19" r="2" fill="currentColor"/><circle cx="7" cy="4" r="1.5" fill="var(--icon-accent, #ef4444)"/><circle cx="17" cy="4" r="1.5" fill="var(--icon-accent, #ef4444)"/>`
    },
    // TASK 845: the Text tool: a serif T on its baseline (accent), the point a click places
    'icon-tool-text': {
        viewBox: '0 0 24 24',
        content: `<path d="M5 6V4h14v2M12 4v15M9 19h6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M3 21h18" stroke="var(--icon-accent, #ef4444)" stroke-width="1.4" stroke-dasharray="2 1.6"/>`
    },
    // TASK 585: the Mirror tool (ribbon only, no cursor entry): a dashed mirror line (accent) between a shape and its mirror image
    'icon-tool-mirror': {
        viewBox: '0 0 24 24',
        content: `<path d="M12 2v20" stroke="var(--icon-accent, #ef4444)" stroke-width="1.6" stroke-dasharray="2.4 1.8"/><path d="M9 5 L9 19 L2.5 15 Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round" fill="none"/><path d="M15 5 L15 19 L21.5 15 Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-dasharray="3 2" fill="none"/>`
    },
    'icon-tool-dim': {
        viewBox: '0 0 24 24',
        content: `<path d="M3 6v12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M21 6v12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M3 12h18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M7 8l-4 4 4 4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M17 8l4 4-4 4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
            },
            // The owner's padlock (assets/fixed flat.svg) used as drawn: its own fixed colours, no currentColor.
            // An action button icon only: it has no TOOL_CURSOR_MAP entry, so the cursor builder never touches it.
            'icon-lock': {
                viewBox: '39.61 18.00 44.72 56.81',
                content: `<g style="fill-rule:evenodd;clip-rule:evenodd;stroke-linecap:round;stroke-linejoin:round;stroke-miterlimit:1.5;">
            <path d="M41.612,42.040L82.331,42.040L82.331,72.809L41.612,72.809Z" style="fill:rgb(241,176,179);stroke:rgb(255,0,0);stroke-width:1.6px;"/>
            <path d="M61.973,52.217L61.973,61.125" style="fill:none;stroke:rgb(255,0,0);stroke-width:1.6px;"/>
            <path d="M71.881,33.388L71.877,33.388C71.877,27.921 67.439,23.484 61.973,23.484C56.506,23.484 52.064,27.921 52.064,33.388L52.068,42.038L48.577,42.038L48.577,33.388C48.577,25.996 54.581,19.996 61.973,19.996C69.360,19.996 75.364,25.996 75.364,33.388L75.364,42.038L71.881,42.038L71.881,33.388Z" style="fill:rgb(241,176,179);stroke:rgb(255,0,0);stroke-width:1.6px;"/>
        </g>`
            }
        };

// Map Tool Modes to Icons
const TOOL_CURSOR_MAP = {
    // [TOOL_MODES.SELECT]: 'icon-tool-select', // Use system default cursor (no crosshair)
    [TOOL_MODES.PAN]: 'icon-tool-pan',
    [TOOL_MODES.LINE]: 'icon-tool-line',
    [TOOL_MODES.RECT]: 'icon-tool-rect',
    [TOOL_MODES.SLOT]: 'icon-tool-slot-c2c',
    [TOOL_MODES.CIRCLE]: 'icon-tool-circle',
    [TOOL_MODES.POLYGON]: 'icon-tool-polygon',
    [TOOL_MODES.ARC]: 'icon-tool-arc-cse',
    [TOOL_MODES.BEZIER]: 'icon-tool-bezier',
    [TOOL_MODES.TEXT]: 'icon-tool-text', // TASK 845
    [TOOL_MODES.DIMENSION]: 'icon-tool-dim',
    [TOOL_MODES.COINCIDENT]: 'icon-coincident',
    [TOOL_MODES.HORIZONTAL_VERTICAL]: 'icon-hv',
    [TOOL_MODES.PARALLEL]: 'icon-parallel',
    [TOOL_MODES.PERPENDICULAR]: 'icon-perpendicular',
    [TOOL_MODES.COLLINEAR]: 'icon-collinear',
    [TOOL_MODES.TANGENT]: 'icon-tangent',
    [TOOL_MODES.EQUAL]: 'icon-equal',
    [TOOL_MODES.MIDPOINT]: 'icon-midpoint',
    [TOOL_MODES.SYMMETRIC]: 'icon-symmetric'
};

/**
 * Initialize Cursors and Icons
 * 1. Injects SVG symbols into the DOM (unifying UI icons).
 * 2. Generates and injects CSS for custom cursors.
 */
export function initCursors() {
    injectSymbols();
    injectCursorStyles();
    dbg.log('cursor', '[cursor-manager] Icons and Cursors initialized.');
}

/**
 * Updates the cursor on the SVG element based on the active tool.
 */
export function updateCursor(svg, toolName) {
    if (!svg) return;
    // Support headless/mock SVG objects used in tests
    if (!svg.classList || typeof svg.classList !== 'object') return;

    // Remove all existing cursor classes
    const classesToRemove = Array.from(svg.classList).filter(c => c.startsWith('cursor-tool-'));
    if (classesToRemove.length > 0) svg.classList.remove(...classesToRemove);

    // Add new cursor class if defined
    if (TOOL_CURSOR_MAP[toolName]) {
        svg.classList.add(`cursor-tool-${toolName}`);
    }
}

/** Resolve the active Design canvas SVG (never matching a hidden icon sprite <svg aria-hidden="true">). */
export function resolveCanvasSvg(svgOrCtx) {
    if (svgOrCtx && typeof svgOrCtx.getCanvasSvg === 'function') return svgOrCtx.getCanvasSvg();
    if (svgOrCtx && svgOrCtx.nodeName === 'svg') return svgOrCtx;
    if (typeof document !== 'undefined') {
        return document.getElementById('svgCanvas') || document.getElementById('design-canvas') || document.querySelector('svg:not([aria-hidden="true"])') || null;
    }
    return null;
}

/** Set the cursor on the active Design canvas SVG. */
export function setCanvasCursor(svgOrCtx, cursor) {
    const el = resolveCanvasSvg(svgOrCtx);
    if (el && el.style) el.style.cursor = cursor;
}

// The attributes every icon carries besides its viewBox, declared once: each <symbol> (ensureIconSymbols, injectSymbols) and iconMarkup's <svg>.
const SYMBOL_ATTRS = Object.freeze({ preserveAspectRatio: 'xMidYMid meet', fill: 'none', 'stroke-linecap': 'square', 'stroke-linejoin': 'round' });

/** TASK 1177: the SVG markup of icon `id` (an ICONS entry) as a standalone <svg>: the same viewBox, attributes and drawing as its <symbol>, for a
 *  reader that is not this page's DOM (the ESP Panel, later). An unknown id throws: a caller asking for an icon that does not exist is a bug. */
export function iconMarkup(id) {
    const data = Object.prototype.hasOwnProperty.call(ICONS, id) ? ICONS[id] : null;
    if (!data) throw new Error(`cursor-manager.js: no icon "${id}"`);
    const attrs = Object.entries(SYMBOL_ATTRS).map(([k, v]) => ` ${k}="${v}"`).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${data.viewBox}"${attrs}>${data.content}</svg>`;
}

/**
 * Inject ONLY the requested icon <symbol>s that are not already in the document (idempotent; no ID clash).
 * Lets a SHARED component (e.g. the tool ribbon) resolve its #icon-* glyphs in ANY host: a host that already has
 * them (SketchStudio, via initCursors() / its inline sprite) gets nothing re-injected; a bare host / Shaper gets
 * just the ids it asks for. Reuses ICONS (the single source of truth) — same symbol attrs as injectSymbols().
 */
export function ensureIconSymbols(ids = Object.keys(ICONS)) {
    if (typeof document === 'undefined' || !document.body) return;
    let container = document.querySelector('svg[aria-hidden="true"]');
    if (!container) {
        container = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        container.style.display = 'none';
        container.setAttribute('aria-hidden', 'true');
        document.body.insertBefore(container, document.body.firstChild);
    }
    let defs = container.querySelector('defs');
    if (!defs) {
        defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
        container.appendChild(defs);
    }
    for (const id of ids) {
        if (!ICONS[id] || document.getElementById(id)) continue; // unknown, or already present → skip (no clash)
        const data = ICONS[id];
        const symbol = document.createElementNS('http://www.w3.org/2000/svg', 'symbol');
        symbol.id = id;
        symbol.setAttribute('viewBox', data.viewBox);
        for (const [k, v] of Object.entries(SYMBOL_ATTRS)) symbol.setAttribute(k, v);
        symbol.innerHTML = data.content;
        defs.appendChild(symbol);
    }
}

// --- INTERNAL HELPERS ---

function injectSymbols() {
    // Find the hidden SVG container or create it
    let container = document.querySelector('svg[aria-hidden="true"]');
    if (!container) {
        container = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        container.style.display = 'none';
        container.setAttribute('aria-hidden', 'true');
        document.body.insertBefore(container, document.body.firstChild);
    }

    // Clear existing defs to ensure we are the source of truth
    let defs = container.querySelector('defs');
    if (!defs) {
        defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
        container.appendChild(defs);
    }
    defs.innerHTML = ''; // Reset

    // Inject symbols
    for (const [id, data] of Object.entries(ICONS)) {
        const symbol = document.createElementNS('http://www.w3.org/2000/svg', 'symbol');
        symbol.id = id;
        symbol.setAttribute('viewBox', data.viewBox);
        for (const [k, v] of Object.entries(SYMBOL_ATTRS)) symbol.setAttribute(k, v);
        symbol.innerHTML = data.content;
        defs.appendChild(symbol);
    }
}

function injectCursorStyles() {
    const styleId = 'unified-cursor-styles';
    if (document.getElementById(styleId)) return;

    let css = '';

    // Constraint tools (#core/constants.js CONSTRAINT_TOOLS) use the arrow cursor

    // Standard Arrow Path (Hotspot at 0,0)
    const arrowPath = `<path d="M0 0 L0 16 L4 12 L8 20 L10 19 L6 11 L11 11 Z" fill="white" stroke="black" stroke-width="1" stroke-linejoin="round"/>`;

    for (const [tool, iconId] of Object.entries(TOOL_CURSOR_MAP)) {
        const iconData = ICONS[iconId];
        if (!iconData) continue;

        const isConstraint = CONSTRAINT_TOOLS.includes(tool);
        let cursorSvg, hotspot;

        if (isConstraint) {
            // --- CONSTRAINT CURSOR: Arrow + Colored Icon ---
            // Preserve Red (#ef4444), Map currentColor to Black
            let content = iconData.content
                .replace(/var\(--icon-accent,[^)]+\)/g, '#ef4444')
                .replace(/currentColor/g, 'black');

            cursorSvg = `
                <svg width='32' height='32' viewBox='0 0 32 32' xmlns='http://www.w3.org/2000/svg'>
                    <filter id="shadow" x="-50%" y="-50%" width="200%" height="200%">
                        <feDropShadow dx="1" dy="1" stdDeviation="1" flood-opacity="0.4"/>
                    </filter>
                    <!-- Icon (Bottom Right, Scaled) -->
                    <g transform="translate(12, 12) scale(0.8)" stroke-width="1">
                        <svg width="20" height="20" viewBox="${iconData.viewBox}">
                            ${content}
                        </svg>
                    </g>
                    <!-- Arrow (Top Left) -->
                    <g filter="url(#shadow)">
                        ${arrowPath}
                    </g>
                </svg>
            `;
            hotspot = '0 0'; // Tip of arrow
        } else {
            // --- DRAWING TOOL CURSOR: Crosshair + Monochrome Icon ---
            // High Contrast Black/White
            let content = iconData.content
                .replace(/var\(--icon-accent,[^)]+\)/g, 'black')
                .replace(/currentColor/g, 'black');

            cursorSvg = `
                <svg width='32' height='32' viewBox='0 0 32 32' xmlns='http://www.w3.org/2000/svg'>
                    <!-- Crosshair -->
                    <path d='M16 9 V23 M9 16 H23' stroke='black' stroke-width='1' fill='none'/>
                    <path d='M16 9 V23 M9 16 H23' stroke='white' stroke-width='1' stroke-opacity='0.5' fill='none'/>
                    
                    <!-- Icon (Bottom Right, Scaled) -->
                    <g transform="translate(16, 16) scale(0.7)" stroke-width="1.5">
                        <svg width="16" height="16" viewBox="${iconData.viewBox}">
                            ${content}
                        </svg>
                    </g>
                </svg>
            `;
            hotspot = '16 16'; // Center of crosshair
        }

        const dataUri = `url("data:image/svg+xml;utf8,${encodeURIComponent(cursorSvg.trim().replace(/\s+/g, ' '))}") ${hotspot}, auto`;
        css += `.cursor-tool-${tool} { cursor: ${dataUri}; }\n`;
    }

    const style = document.createElement('style');
    style.id = styleId;
    style.textContent = css;
    document.head.appendChild(style);
}