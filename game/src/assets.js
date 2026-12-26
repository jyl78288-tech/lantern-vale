// Painted sprite assets: hand-painted storybook art, keyed and trimmed into
// transparent PNGs under game/assets/. Loaded once at boot; every draw call
// falls back to the vector painter until its image arrives.
const NAMES = [
  'hero', 'elder', 'miller', 'captain', 'astro', 'child', 'sheep', 'wisp',
  'house-red', 'house-teal', 'stall', 'windmill', 'tower', 'observatory',
  'tree-round', 'tree-pine', 'tree-autumn', 'worldtree', 'rock', 'lantern',
  'crystals', 'shrine', 'cart', 'boat', 'cave', 'bridge',
  'mob-boar', 'mob-wolf', 'mob-yeti', 'mob-golem', 'mob-stalker', 'mob-crab', 'mob-jackal', 'boss-umbra',
  'build-bakery', 'build-smithy', 'build-school', 'build-balloonworks', 'build-annex', 'build-rocket',
  'balloon', 'node-wheat', 'node-timber', 'node-iron', 'node-crystal', 'node-star', 'chest-gold', 'caravan',
];
const images = {};
const filteredCache = new Map();
for (const name of NAMES) {
  const img = new Image();
  img.src = './assets/' + name + '.png';
  images[name] = img;
}
export function spriteReady(name) {
  const img = images[name];
  return img && img.complete && img.naturalWidth > 0;
}
function getSource(name, filter) {
  const img = images[name];
  if (!filter || filter === 'none') return img;
  const key = name + '|' + filter;
  let cached = filteredCache.get(key);
  if (!cached) {
    cached = document.createElement('canvas');
    cached.width = img.naturalWidth; cached.height = img.naturalHeight;
    const fctx = cached.getContext('2d');
    fctx.filter = filter;
    fctx.drawImage(img, 0, 0);
    filteredCache.set(key, cached);
  }
  return cached;
}
// Draw a sprite anchored by its ground point (bottom centre), sized by height.
export function drawSprite(ctx, name, x, y, height, flip = 1, tilt = 0, ellipseClip = false, filter = 'none') {
  if (!spriteReady(name)) return false;
  const img = images[name];
  const src = getSource(name, filter);
  const w = height * img.naturalWidth / img.naturalHeight;
  ctx.save();
  ctx.translate(x, y);
  if (ellipseClip) {
    // Softens any straight sheet-edge crop on tree canopies.
    ctx.beginPath();
    ctx.ellipse(0, -height / 2, w / 2, height / 2, 0, 0, Math.PI * 2);
    ctx.clip();
  }
  if (tilt) ctx.rotate(tilt);
  ctx.scale(flip, 1);
  ctx.drawImage(src, -w / 2, -height, w, height);
  ctx.restore();
  return true;
}
