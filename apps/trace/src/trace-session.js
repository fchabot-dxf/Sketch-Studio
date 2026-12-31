// apps/trace/src/trace-session.js — TASK 605 / 609 / 1206: what a Trace DOCUMENT TAB keeps of its Trace stage while another tab shows, DECLARED in one place.
// The traced drawing is in the document (the Edit canvas's sketch) and the trace parameters, merges, image name, and attachment names are in the sidecar
// (doc.hosts.trace). TASK 1206 (reversing TASK 567): a stored Drive design keeps its original compressed photo and mask PNG as separate store attachments
// (never in the document JSON and never in the open-tabs buffer of TASK 684). While another tab shows, the tab's in-memory session keeps:
//   the photo as its COMPRESSED original file (a Blob), its size and name, the mask painted on it (as a PNG Blob), the traced SVG (Download / Send to Editor), the scale.
// TASK 609, the memory bound: only the SHOWN tab holds the photo decoded (a 12 MP phone photo is 48 MB as a canvas, and its mask another 48 MB). A tab put aside keeps the
// original file (a few MB) and the encoded mask (a few KB when little is painted), and the photo is decoded again when the tab is shown (async: the restore starts the decode and
// the tab's photo appears when it is done). Nothing is evicted: the original bytes stay with the tab until it closes, so no photo the user has open is ever lost.
// createTraceSession({ state, preview, scale, ui, codec, getAttachment }) -> { capture, restore, stored, cancelPending }
//   state: the app's state object (imageCanvas, imageBlob, imageW, imageH, imageName, svgString)  preview / scale: preview.js / scale.js controls
//   ui: { cancelTrace(), showPhotoUi(has, traced), fallbackName(), onNoPhoto(), onDecodeError(err), onColorsRestored?(), onPhotoRestored?() }
//   codec: { encode(canvas) -> Promise<Blob|null>, decode(blob) -> Promise<{ canvas, width, height }> } — the page's canvas <-> file bridge.
//   getAttachment: OPTIONAL (designId, name) -> Promise<Blob|null> — fetches stored photo/mask attachments when opening/reloading a saved design (TASK 1206).
// heldBytes(record) -> the bytes a captured record holds (what the memory bound is measured by).

export function heldBytes(rec) {
  if (!rec || !rec.blob) return 0;
  const mask = rec.maskBlob ? rec.maskBlob.size : (rec.mask ? rec.mask.width * rec.mask.height * 4 : 0);
  return rec.blob.size + mask + (rec.svg ? rec.svg.length * 2 : 0);
}

export function createTraceSession({ state, preview, scale, ui, codec, getAttachment = null }) {
  let pending = null; // the record or fetch token whose photo is being loaded/decoded for the shown tab
  return {
    cancelPending: () => { pending = null; }, // a photo the user has just loaded replaces the one still decoding
    capture: () => {
      if (pending && pending.blob) return { ...pending, scale: scale.getState() }; // the decode has not finished: the tab still owns its file
      if (!state.imageBlob) {
        return {
          blob: null, w: 0, h: 0, name: state.imageName, svg: state.svgString,
          rawSvg: state.rawSvgString ?? null, palette: state.palette ? state.palette.slice() : [],
          mask: null, maskBlob: null, scale: scale.getState(),
          photoRev: state.photoRev ?? null, maskRev: state.maskRev ?? null,
        };
      }
      const rec = {
        blob: state.imageBlob, w: state.imageW, h: state.imageH, name: state.imageName, svg: state.svgString,
        rawSvg: state.rawSvgString ?? null, palette: state.palette ? state.palette.slice() : [],
        mask: preview.getMask(), maskBlob: null, scale: scale.getState(),
        photoRev: state.photoRev ?? null, maskRev: state.maskRev ?? null,
      };
      // the mask canvas (a full-size copy) is replaced by its PNG as soon as it is encoded; if the encode fails the canvas stays (nothing is lost)
      if (rec.mask) {
        const canvas = rec.mask;
        codec.encode(canvas).then((b) => { if (b) { rec.maskBlob = b; rec.mask = null; } });
      }
      return rec;
    },
    // TASK 684: what the shared open-tabs working buffer (IndexedDB) keeps of a tab across a reload: its image name and scale, NOT the photo,
    // its mask or the trace made from it (the photo lives in the saved design's store attachments, never in the tabs buffer).
    stored: (rec) => ({ blob: null, w: 0, h: 0, name: rec.name, svg: null, rawSvg: null, palette: [], mask: null, maskBlob: null, scale: rec.scale }),
    restore: (s, ctx = null) => {
      ui.cancelTrace(); // a trace of the photo that was shown is not this tab's
      pending = null;
      const att = ctx && ctx.hosts && ctx.hosts.trace && ctx.hosts.trace.attachments;
      const hasStoredPhoto = !!(ctx && ctx.designId && typeof getAttachment === 'function' && att && att.photo);
      const useInMemory = !!(s && s.blob && !(ctx && ctx.reason === 'conflict' && hasStoredPhoto));

      if (!useInMemory) {
        state.imageCanvas = null; state.imageBlob = null; state.imageW = 0; state.imageH = 0; state.svgString = null;
        if ('rawSvgString' in state) state.rawSvgString = null;
        if ('palette' in state) state.palette = [];
        state.imageName = ui.fallbackName(); // the design's own name from its sidecar, else the default
        preview.clear();
        scale.setImageSize(0, 0);
        scale.setState(s ? s.scale : undefined);
        ui.showPhotoUi(false);
        if (ui.onColorsRestored) ui.onColorsRestored();

        if (!hasStoredPhoto) {
          if ('photoRev' in state) state.photoRev = null;
          if ('maskRev' in state) state.maskRev = null;
          ui.onNoPhoto();
          return;
        }

        // TASK 1206: fetch the stored photo (and optional mask PNG) from the project store's attachments
        const token = { designId: ctx.designId, att };
        pending = token;
        if (typeof preview.showTracing === 'function') preview.showTracing(true);
        Promise.all([
          getAttachment(ctx.designId, att.photo),
          att.mask ? getAttachment(ctx.designId, att.mask) : Promise.resolve(null),
        ]).then(([photoBlob, maskBlob]) => {
          if (pending !== token) return;
          if (!photoBlob) {
            pending = null;
            if (typeof preview.showTracing === 'function') preview.showTracing(false);
            ui.showPhotoUi(false);
            ui.onNoPhoto();
            return;
          }
          state.imageBlob = photoBlob;
          return Promise.all([
            codec.decode(photoBlob),
            maskBlob ? codec.decode(maskBlob) : Promise.resolve(null),
          ]).then(([photo, maskPng]) => {
            if (pending !== token) return;
            pending = null;
            state.imageCanvas = photo.canvas;
            state.imageW = photo.width;
            state.imageH = photo.height;
            preview.setImage(photo.canvas);
            if (maskPng) preview.setMask(maskPng.canvas);
            const now = scale.getState();
            scale.setImageSize(photo.width, photo.height);
            scale.setState(now);
            preview.updateThresholdOverlay(state.params);
            ui.showPhotoUi(true, false);
            if (typeof ui.onPhotoRestored === 'function') ui.onPhotoRestored();
            else if (typeof preview.showTracing === 'function') preview.showTracing(false);
          });
        }).catch((err) => {
          if (pending === token) {
            pending = null;
            if (typeof preview.showTracing === 'function') preview.showTracing(false);
            ui.onDecodeError(err);
          }
        });
        return;
      }

      state.imageCanvas = null; state.imageBlob = s.blob; state.imageW = s.w; state.imageH = s.h; state.imageName = s.name; state.svgString = s.svg;
      if ('rawSvgString' in state) state.rawSvgString = s.rawSvg ?? s.svg ?? null;
      if ('palette' in state) state.palette = Array.isArray(s.palette) ? s.palette.slice() : [];
      if ('photoRev' in state && s.photoRev !== undefined) state.photoRev = s.photoRev;
      if ('maskRev' in state && s.maskRev !== undefined) state.maskRev = s.maskRev;
      preview.clear();
      scale.setImageSize(s.w, s.h);
      scale.setState(s.scale);
      ui.showPhotoUi(false, !!s.svg); // the photo is on its way: the drawing it traced to is already shown / exportable
      if (ui.onColorsRestored) ui.onColorsRestored();
      pending = s;
      Promise.all([codec.decode(s.blob), s.maskBlob ? codec.decode(s.maskBlob) : Promise.resolve(null)]).then(([photo, maskPng]) => {
        if (pending !== s) return; // another tab was shown while this one decoded
        pending = null;
        state.imageCanvas = photo.canvas;
        preview.setImage(photo.canvas);
        preview.setMask(maskPng ? maskPng.canvas : s.mask);
        const now = scale.getState(); // the scale as the user left it while the photo decoded; setImageSize clears the reference line, setState draws it again on the photo
        scale.setImageSize(s.w, s.h);
        scale.setState(now);
        preview.updateThresholdOverlay(state.params);
        if (s.svg) preview.setSVG(s.svg);
        ui.showPhotoUi(true, !!s.svg);
      }, (err) => { if (pending === s) ui.onDecodeError(err); });
    },
  };
}
