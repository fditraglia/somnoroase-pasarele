// The labels on targets. Each label is baked into one texture — the wooden
// card or plank from the art, plus a picture and/or text — so a target is a
// single sprite that tumbles and swings as one piece.
import { FONT_UI, FONT_DISPLAY } from '../constants.js';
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
    const key = pictureKey(scene, option.word);
    const caption = option.sub || (key ? null : option.word.en); // no picture: say it in English
    // A caption too long for one readable line takes two.
    const size = Math.max(14, h * 0.17);
    const room = w - 24;
    const space = caption ? caption.lastIndexOf(' ') : -1;
    const two = space > 0 && fitFont(ctx, caption, 800, FONT_UI, size, room, 8) < 12;
    const lines = two ? [caption.slice(0, space), caption.slice(space + 1)] : [caption];
    if (key) {
      const s = h * (two ? 0.48 : caption ? 0.58 : 0.74);
      const cy = h * (two ? 0.33 : caption ? 0.4 : 0.5);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(scene.textures.get(key).getSourceImage(), (w / 2 - s / 2) * SCALE, (cy - s / 2) * SCALE, s * SCALE, s * SCALE);
    }
    if (caption) {
      ctx.fillStyle = '#4a2b1a';
      const longest = lines.reduce((x, y) => (y.length > x.length ? y : x));
      const line = fitFont(ctx, longest, 800, FONT_UI, two ? 13 : size, room, 10);
      const y = key ? h * (two ? 0.69 : 0.79) : h * 0.5 - (two ? line / 2 : 0);
      lines.forEach((text, i) => ctx.fillText(text, (w / 2) * SCALE, (y + i * line) * SCALE));
    }
  } else {
    ctx.fillStyle = '#3d2314';
    const { text } = option;
    const one = fitFont(ctx, text, 600, FONT_DISPLAY, Math.min(30, h * 0.5), w - 26, 13);
    // a phrase that would be small on one line takes two, split near the middle
    const spaces = [...text.matchAll(/ /g)].map((m) => m.index);
    if (one < 18 && spaces.length) {
      const at = spaces.reduce((x, y) => (Math.abs(y - text.length / 2) < Math.abs(x - text.length / 2) ? y : x));
      const lines = [text.slice(0, at), text.slice(at + 1)];
      const longest = lines.reduce((x, y) => (y.length > x.length ? y : x));
      const line = fitFont(ctx, longest, 600, FONT_DISPLAY, h * 0.36, w - 26, 13);
      lines.forEach((l, i) => ctx.fillText(l, (w / 2) * SCALE, (h * 0.53 + (i - 0.5) * line) * SCALE));
    } else ctx.fillText(text, (w / 2) * SCALE, h * 0.53 * SCALE);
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
