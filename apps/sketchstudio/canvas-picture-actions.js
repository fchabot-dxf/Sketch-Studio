// apps/sketchstudio/canvas-picture-actions.js — TASK 1167: SketchStudio's "picture of the canvas" for BOTH steps (Design, Drawing), declared once.
// What a picture IS (the capture, the share-vs-download rule, the file name) lives in #ui/canvas-picture.js; the button that takes it is the footer's
// `pictureAction` (#ui/app-footer.js: tap = the remembered choice, hold / right click = the two icon choices). This only says which svg, which step
// label, which elements are "the content" for the cropped picture, and where the last choice is remembered.
import SettingsManager from '#core/settings-manager.js';
import { renderCanvasPng, contentBox, deliverPicture, pictureFileName } from '#ui/canvas-picture.js';

/** Per step: its label (the file name's), and where the drawn content is (the crop box is the union of everything painted inside `root`, bar `skip`: the
 *  origin datum and the two reference axes (they run to infinity) are marks of the canvas, not of the design). */
export const PICTURE_STEPS = Object.freeze({
  design: Object.freeze({ label: 'Design', content: Object.freeze({ root: '#world-group', skip: '#origin-datum, .canvas-axis, [data-ref-axis]' }) }),
  drawing: Object.freeze({ label: 'Drawing', content: Object.freeze({ root: '.sk-drawing-world' }) }),
});

/** The per-device setting that remembers the choice a tap takes; 'view' until a choice was made. */
export const PICTURE_CHOICE_SETTING = 'PICTURE_CHOICE';
export const PICTURE_CHOICES = Object.freeze([
  Object.freeze({ id: 'view', label: 'Picture of the view', tapHint: 'Picture of the view', icon: 'icon-picture-view', cropped: false }),
  Object.freeze({ id: 'cropped', label: 'Picture of the design (cropped)', tapHint: 'Picture of the design, cropped', icon: 'icon-picture-crop', cropped: true }),
]);

/** The footer's `pictureAction` for this host. getStage(): 'design' | 'drawing' | another view; svgOf(stage): that step's canvas svg; getName(): the design's
 *  name; notify(message, level); settings: where the last choice is kept. */
export function canvasPictureAction({ getStage, svgOf, getName, notify, settings = SettingsManager }) {
  const take = async (cropped) => {
    const stage = getStage();
    const step = PICTURE_STEPS[stage];
    if (!step) return;
    const svg = svgOf(stage);
    let box = null;
    if (cropped) {
      box = contentBox(svg, step.content);
      if (!box) { notify('Nothing is drawn to take a picture of', 'info'); return; }
    }
    const blob = await renderCanvasPng(svg, { box });
    const name = pictureFileName(getName(), step.label, cropped);
    const how = await deliverPicture(blob, name);
    if (how === 'downloaded') notify(`Saved ${name}`, 'success');
  };
  const run = (c) => () => take(c.cropped).catch((e) => notify(`The picture could not be made: ${e.message}`, 'error'));
  return {
    choices: PICTURE_CHOICES.map((c) => ({ id: c.id, label: c.label, icon: c.icon, tapHint: c.tapHint, run: run(c) })),
    getChoice: () => settings.get(PICTURE_CHOICE_SETTING),
    setChoice: (id) => settings.set(PICTURE_CHOICE_SETTING, id, { persist: 'local' }),
    tapHint: (c) => PICTURE_CHOICES.find((x) => x.id === c.id).tapHint,
  };
}
