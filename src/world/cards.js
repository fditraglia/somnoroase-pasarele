// The labels on targets. Each label is baked into one texture — the wooden
// card or plank from the art, plus a picture and/or text — so a target is a
// single sprite that tumbles and swings as one piece.
import { FONT_UI, FONT_DISPLAY, FONT_EMOJI } from '../constants.js';
import { pictureKey } from './pictures.js';

const SCALE = 2; // texture pixels per design unit
let serial = 0;

function fitFont(ctx, text, weight, family, size, maxWidth, minSize = 12) {
  let s = size;
  for (;;) {
    ctx.font = `${weight} ${s * SCALE}px ${family}`;
    if (s <= minSize || ctx.measureText(text).width <= maxWidth * SCALE) return s;
    s -= 1;
  }
}

// option: { kind: 'pic', word, sub } or { kind: 'text', text }
// Returns { key, w, h } — draw it with setDisplaySize(w, h).
export function makeLabel(scene, option, size = {}) {
  const pic = option.kind === 'pic';
  const w = size.w ?? (pic ? 100 : 160);
  const h = size.h ?? (pic ? 100 : 62);
  const canvas = document.createElement('canvas');
  canvas.width = w * SCALE;
  canvas.height = h * SCALE;
  const ctx = canvas.getContext('2d');
  const base = scene.textures.get(pic ? 'card' : 'plank').getSourceImage();
  ctx.drawImage(base, 0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (pic) {
    const key = option.word.pic ? pictureKey(scene, option.word) : null;
    // A painted picture that failed to load leaves the English word instead.
    const caption = option.sub || (option.word.pic && !key ? option.word.en : null);
    if (key) {
      const s = caption ? h * 0.58 : h * 0.74;
      const cy = caption ? h * 0.4 : h * 0.5;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(scene.textures.get(key).getSourceImage(), (w / 2 - s / 2) * SCALE, (cy - s / 2) * SCALE, s * SCALE, s * SCALE);
    } else if (option.word.emoji) {
      const es = caption ? h * 0.46 : h * 0.56;
      ctx.font = `${es * SCALE}px ${FONT_EMOJI}`;
      ctx.fillText(option.word.emoji, (w / 2) * SCALE, (caption ? h * 0.42 : h * 0.52) * SCALE);
    }
    if (caption) {
      ctx.fillStyle = '#4a2b1a';
      fitFont(ctx, caption, 800, FONT_UI, Math.max(14, h * 0.17), w - 24, 10);
      ctx.fillText(caption, (w / 2) * SCALE, h * (key ? 0.79 : 0.78) * SCALE);
    }
  } else {
    ctx.fillStyle = '#3d2314';
    fitFont(ctx, option.text, 600, FONT_DISPLAY, Math.min(30, h * 0.5), w - 26, 13);
    ctx.fillText(option.text, (w / 2) * SCALE, h * 0.53 * SCALE);
  }

  serial += 1;
  const key = `label:${serial}`;
  scene.textures.addCanvas(key, canvas);
  return { key, w, h };
}

// Width a text plank needs for the longest label in a round.
export function plankWidth(scene, options, max = 176) {
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.font = `600 28px ${FONT_DISPLAY}`;
  const widest = Math.max(...options.map((o) => ctx.measureText(o.text).width));
  return Math.round(Math.min(max, Math.max(112, widest + 40)));
}

export function dropLabel(scene, key) {
  if (key && scene.textures.exists(key)) scene.textures.remove(key);
}
