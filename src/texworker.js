// Builds facade texture sets (src/texgen.js) off the main thread, on OffscreenCanvases, and hands them back as ImageBitmaps.
// Message in: {keys, REAL}. Out, per set: {key, set: {map|orm|emis|nrm: {bmp, srgb, rep}}}, then {done: true}; or {error}.
import { buildFacade } from './texgen.js';

const cv = (w, h) => new OffscreenCanvas(w, h || w);
const tex = (c, srgb, rep) => ({ c, srgb, rep });

self.onmessage = async ({ data: { keys, REAL } }) => {
  try {
    for (const key of keys) {
      const T = buildFacade(key, { cv, tex, REAL }), set = {}, bmps = [];
      // WebGL ignores flipY for ImageBitmaps, so flip here the way a canvas texture would be flipped on upload: drawn upside down
      // onto a fresh canvas, whose image is handed over as is (no copy, and it can stay on the GPU)
      for (const k in T) {
        const { c, srgb, rep } = T[k], f = new OffscreenCanvas(c.width, c.height), g = f.getContext('2d');
        g.setTransform(1, 0, 0, -1, 0, c.height); g.drawImage(c, 0, 0);
        const bmp = f.transferToImageBitmap(); set[k] = { bmp, srgb, rep }; bmps.push(bmp);
      }
      self.postMessage({ key, set }, bmps);
    }
    self.postMessage({ done: true });
  } catch (e) { self.postMessage({ error: String(e && e.message || e) }); }
};
