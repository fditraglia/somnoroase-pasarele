// The painted pictures that stand for words (src/assets/pictures/, cut by
// scripts/cut_pictures.py). They load a topic at a time, so the game still
// starts quickly.
const URLS = import.meta.glob('../assets/pictures/*.webp', { eager: true, query: '?url', import: 'default' });
const keyOf = (w) => `pic:${w.pic}`;

// Queue the pictures these words still need; returns how many.
export function queuePictures(scene, words) {
  const need = words.filter((w) => !scene.textures.exists(keyOf(w)));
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

// Texture of a word's picture, or null if it could not be loaded.
export const pictureKey = (scene, w) => (scene.textures.exists(keyOf(w)) ? keyOf(w) : null);
