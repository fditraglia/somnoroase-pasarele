// The pictures that stand for words: a painted one where a topic has them
// (src/assets/pictures/, cut by scripts/cut_pictures.py), otherwise an emoji.
// Painted pictures load a topic at a time, so the game still starts quickly.
import { emojiKey } from '../ui.js';

const URLS = import.meta.glob('../assets/pictures/*.webp', { eager: true, query: '?url', import: 'default' });
const keyOf = (w) => `pic:${w.pic}`;

// Queue the painted pictures these words still need; returns how many.
export function queuePictures(scene, words) {
  const need = words.filter((w) => w.pic && !scene.textures.exists(keyOf(w)));
  need.forEach((w) => scene.load.image(keyOf(w), URLS[`../assets/pictures/${w.pic}.webp`]));
  return need.length;
}

// The same, outside a scene's preload step. Resolves when they are ready.
export function loadPictures(scene, words) {
  if (!queuePictures(scene, words)) return Promise.resolve();
  return new Promise((resolve) => {
    scene.load.once('complete', resolve);
    scene.load.start();
  });
}

// Texture of a word's picture, or null if it has none that can be shown.
export function pictureKey(scene, w) {
  if (w.pic && scene.textures.exists(keyOf(w))) return keyOf(w);
  return w.emoji ? emojiKey(scene, w.emoji) : null;
}
