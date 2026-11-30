// CLIP in the visitor's browser (transformers.js from jsDelivr, weights from Hugging Face; both cached by the browser after the first visit).
// Words -> text vectors. Holders' pictures -> image vectors. Same space as the PFP vectors in index.json.
import { CLIP_MODEL, CLIP_DTYPE, TRANSFORMERS_URL, TEXT_TEMPLATE } from "./net.js";
import { normalize } from "./math.js";

let lib = null, textP = null, imageP = null;
const loadLib = () => (lib = lib || import(/* @vite-ignore */ TRANSFORMERS_URL));

export function loadText(onProgress) {
  return (textP = textP || (async () => {
    const T = await loadLib();
    const opts = { dtype: CLIP_DTYPE, progress_callback: onProgress };
    const [tok, model] = await Promise.all([T.AutoTokenizer.from_pretrained(CLIP_MODEL), T.CLIPTextModelWithProjection.from_pretrained(CLIP_MODEL, opts)]);
    const cache = new Map();
    return async (words) => {
      const todo = [...new Set(words.filter((w) => !cache.has(w)))];
      if (todo.length) {
        const inputs = tok(todo.map(TEXT_TEMPLATE), { padding: true, truncation: true });
        const { text_embeds } = await model(inputs);
        const dim = text_embeds.dims[1], data = text_embeds.data;
        todo.forEach((w, r) => cache.set(w, normalize(Array.from(data.slice(r * dim, (r + 1) * dim)))));
      }
      return words.map((w) => cache.get(w));
    };
  })().catch((e) => { textP = null; throw e; }));
}

export function loadImage(onProgress) {
  return (imageP = imageP || (async () => {
    const T = await loadLib();
    const [proc, model] = await Promise.all([T.AutoProcessor.from_pretrained(CLIP_MODEL), T.CLIPVisionModelWithProjection.from_pretrained(CLIP_MODEL, { dtype: CLIP_DTYPE, progress_callback: onProgress })]);
    return async (blob) => {
      const img = await T.RawImage.fromBlob(blob);
      const { image_embeds } = await model(await proc(img));
      return normalize(Array.from(image_embeds.data));
    };
  })().catch((e) => { imageP = null; throw e; }));
}
