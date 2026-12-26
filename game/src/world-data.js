// The valley itself: size, landmarks, roads, people and the quest road.
// Everything the map, the route trail and the quest banner agree on lives here.
import { makeRng, rngRange } from './random.js';

export const WORLD = { w: 4420, h: 3230 };

export const LANDMARKS = [
  { id: 'village',    name: 'Ember Village',   x: 884,  y: 2057, icon: '⌂', color: '#e8843c' },
  { id: 'windmill',   name: 'Windmill Hill',   x: 1462,  y: 1343,  icon: '✦', color: '#d9a441' },
  { id: 'shrine',     name: 'Pine Shrine',     x: 731,  y: 765,  icon: '⛩', color: '#c94f4f' },
  { id: 'bridge',     name: 'River Bridge',    x: 2176, y: 1836, icon: '≈', color: '#4f8fc9' },
  { id: 'worldtree',  name: 'The World Tree',  x: 2788, y: 1581,  icon: '♣', color: '#4fae62' },
  { id: 'tower',      name: 'Lantern Tower',   x: 2346, y: 850,  icon: '♜', color: '#e8b13c' },
  { id: 'observatory',name: 'Star Observatory',x: 3111, y: 646,  icon: '☾', color: '#7a6fd0' },
  { id: 'cave',       name: 'Crystal Cave',    x: 3774, y: 1088,  icon: '◆', color: '#57c8c0' },
  { id: 'harbor',     name: 'Mist Harbor',     x: 3519, y: 2516, icon: '⚓', color: '#3c7ea8' },
  { id: 'falls',      name: 'Singing Falls',   x: 1666,  y: 561,  icon: '♫', color: '#6fc3d8' },
  { id: 'stonecircle',name: 'Sun Stone Circle',x: 620,   y: 2780, icon: '☀', color: '#e8a13c' },
];
export const landmarkById = (id) => LANDMARKS.find((l) => l.id === id);

// Roads are polylines the terrain painter strokes and the route trail follows.
export const ROADS = [
  [[884,2057],[1190,1836],[1462,1343],[1585,952],[2346,850]],                 // village -> windmill -> tower
  [[884,2057],[1292,2108],[1768,1972],[2176,1836],[2584,1717],[2788,1581],[3230,2006],[3519,2320]], // village -> bridge -> tree -> harbor
  [[1462,1343],[1088,1054],[731,765]],                                        // windmill -> shrine
  [[2346,850],[2720,731],[3111,646],[3485,850],[3774,1088]],               // tower -> observatory -> cave
  [[2788,1581],[2992,1190],[3111,646]],                                     // tree -> observatory
  [[1585,952],[1585,561]],                                                  // falls path
  [[884,2057],[760,2400],[620,2780]],                                       // village -> amber steppe
];

// The river: a chain of points, wide at the lake in the south-east.
export const RIVER = [[1666,510],[1717,884],[1904,1292],[2057,1615],[2176,1836],[2414,2108],[2754,2346],[3196,2482],[3638,2584],[4046,2720]];
export const LAKE = { x: 3791, y: 2686, rx: 612, ry: 408 };
// Lantern Isle: a treasure island in the lake, reached by boat or balloon.
export const ISLE = { x: 3880, y: 2620, rx: 190, ry: 128 };

// Houses: village cluster + harbor row + farmsteads. kind picks the roof colour.
export const HOUSES = [
  { x: 646, y: 1938, w: 92, kind: 'red' }, { x: 1122, y: 1904, w: 84, kind: 'teal' },
  { x: 714, y: 2278, w: 100, kind: 'amber' }, { x: 1190, y: 2261, w: 88, kind: 'red' },
  { x: 935, y: 2465, w: 80, kind: 'plum' }, { x: 493, y: 2159, w: 76, kind: 'teal' },
  { x: 3260, y: 2300, w: 88, kind: 'teal' }, { x: 3700, y: 2260, w: 96, kind: 'red' },
  { x: 3485, y: 2210, w: 78, kind: 'amber' }, { x: 3880, y: 2240, w: 84, kind: 'plum' },
  { x: 1292, y: 1530, w: 82, kind: 'amber' }, { x: 2584, y: 1921, w: 86, kind: 'teal' },
  { x: 2992, y: 884, w: 80, kind: 'plum' },
];

// Road lanterns the second quest lights, strung along the village->windmill road.
export const ROAD_LANTERNS = [
  { x: 1088, y: 1887 }, { x: 1258, y: 1640 }, { x: 1386, y: 1436 },
  { x: 1836, y: 2014 }, { x: 2499, y: 1760 }, { x: 3264, y: 2074 },
];

export const NPCS = [
  { name: 'Elder Mira', x: 926, y: 2014, cloak: '#b04a6e', home: 'village', line: 'The vale goes dark a little more each night, traveler. Light our road, then the tower.' },
  { name: 'Bram the Miller', x: 1538, y: 1411, cloak: '#7a5a34', home: 'windmill', line: 'Wind is good today. The sails sing when a storm is thinking about it.' },
  { name: 'Sister Wren', x: 790, y: 850, cloak: '#c94f4f', home: 'shrine', line: 'Tie a wish to the pine. The tree reads them all, eventually.' },
  { name: 'Captain Lio', x: 3330, y: 2400, cloak: '#2e5f7a', home: 'harbor', line: 'Mist took three boats this month. A lit tower would bring them home.' },
  { name: 'Astrologer Nia', x: 3043, y: 731, cloak: '#5a4fa0', home: 'observatory', line: 'Star shards fall where the sky is thinnest. I marked your map.' },
  { name: 'Pip', x: 986, y: 2116, cloak: '#3f9e6e', home: 'village', line: 'I hid coins in the grass. Finders keepers, that is the law of Pip.' },
  { name: 'Old Fen', x: 2720, y: 1666, cloak: '#5d7a3a', home: 'worldtree', line: 'Sat under this tree eighty years. It has never once hurried.' },
  { name: 'Tamsin', x: 3400, y: 2320, cloak: '#c97b3c', home: 'harbor', line: 'Fresh ember-bread! Well. Fresh-ish. The mist keeps it soft.' },
  { name: 'Juno', x: 2261, y: 952, cloak: '#8a4f9e', home: 'tower', line: 'I polish the great lens. One day it will shine again, you will see.' },
  { name: 'Shepherd Tam', x: 720, y: 2860, cloak: '#a8763c', home: 'stonecircle', line: 'Stones older than the tower, these. Sheep like them. Fish in the river bend like me.' },
  { name: 'Rook', x: 3706, y: 1190, cloak: '#3a6e6e', home: 'cave', line: 'Crystals hum in B-flat. Nobody believes me. Hum along and check.' },
];

// Seven waystones, one per region beside its hub: attune them all and the
// valley's old road-network burns again. Flame colour = region colour.
export const WAYSTONES = [
  { id: 'vale',     name: 'Ember Waystone',   x: 1030, y: 1870, color: '#e8843c' },
  { id: 'pinewood', name: 'Pine Waystone',    x: 845,  y: 875,  color: '#4fae62' },
  { id: 'heights',  name: 'Star Waystone',    x: 2475, y: 965,  color: '#7a6fd0' },
  { id: 'deep',     name: 'Crystal Waystone', x: 3615, y: 1215, color: '#57c8c0' },
  { id: 'grove',    name: 'Root Waystone',    x: 2925, y: 1705, color: '#6fc36a' },
  { id: 'harbor',   name: 'Mist Waystone',    x: 3300, y: 2200, color: '#3c7ea8' },
  { id: 'steppe',   name: 'Sun Waystone',     x: 745,  y: 2925, color: '#e8a13c' },
];

// Regions, in the manner of a proper open world: each zone has its own
// land, hub and landmark, and the roads stitch them together. Every
// region also carries a 60/30/10 colour script — base ground (60%),
// supporting landform and timber (30%), one interactive accent (10%)
// reserved for lanterns, markers and the things hands can touch — so
// a screenshot reads as seven places, not one green field.
export const ZONES = [
  { id: 'vale',    name: 'Ember Vale',      sub: 'the starting meadows', x: 884,  y: 2057, r: 1050, lx: 620, ly: 1720, color: '#e8843c' , script: { base: '#8fbf62', support: '#c9a45c', accent: '#e8843c' } },
  { id: 'pinewood',name: 'Pinewood',        sub: 'shrine forest',        x: 731,  y: 765,  r: 900, lx: 731, ly: 520,  color: '#4fae62' , script: { base: '#4e7d5a', support: '#2c433b', accent: '#5ed3a6' } },
  { id: 'heights', name: 'Starfall Heights',sub: 'snow, tower and stars',x: 2600, y: 720,  r: 1150, lx: 2560, ly: 510, color: '#7a6fd0' , script: { base: '#dfe8f0', support: '#5f6a74', accent: '#e2a85c' } },
  { id: 'deep',    name: 'Crystal Deep',    sub: 'the humming cave',     x: 3774, y: 1088, r: 900, lx: 3940, ly: 860,  color: '#57c8c0' , script: { base: '#3d5a66', support: '#244861', accent: '#7fd8ff' } },
  { id: 'grove',   name: 'World Tree Grove',sub: 'the old heart',        x: 2788, y: 1581, r: 950, lx: 2788, ly: 1280,  color: '#6fc36a' , script: { base: '#5d8f4e', support: '#7d5b3b', accent: '#ffd873' } },
  { id: 'harbor',  name: 'Mist Harbor',     sub: 'boats in the fog',     x: 3519, y: 2516, r: 1050, lx: 3250, ly: 2080, color: '#3c7ea8' , script: { base: '#5e7f8c', support: '#8b9ca8', accent: '#f4e9c9' } },
  { id: 'steppe',  name: 'Amber Steppe',    sub: 'sheep, sun and old stones', x: 620, y: 2780, r: 950, lx: 620, ly: 2420, color: '#e8a13c' , script: { base: '#c9a45c', support: '#a87c3c', accent: '#e86a3c' } },
];
export function zoneAt(x, y) {
  let best = null, bd = Infinity;
  for (const z of ZONES) { const d = Math.hypot(z.x - x, z.y - y) / z.r; if (d < bd) { bd = d; best = z; } }
  return best;
}

// The quest road: nine chapters — light the valley, build its civilization,
// face the Night King, and launch its lantern among the stars.
export const QUESTS = [
  { id: 'meet',    title: 'A Valley Going Dark',   target: 'village',    hint: 'Speak with Elder Mira in Ember Village' },
  { id: 'lanterns',title: 'Light the Road',        target: 'windmill',   hint: 'Light the 3 road lanterns toward Windmill Hill' },
  { id: 'shards',  title: 'Fallen Stars',          target: 'observatory',hint: 'Gather 5 star shards near the Star Observatory' },
  { id: 'delivery',title: 'Bread for the Harbor',  target: 'harbor',     hint: 'Deliver the crate to Mist Harbor' },
  { id: 'beacon',  title: 'The Great Beacon',      target: 'tower',      hint: 'Climb Lantern Tower and light the beacon' },
  { id: 'festival',title: 'Festival of Returning Light', target: 'village', hint: 'Return to Ember Village for the festival' },
  { id: 'build',   title: 'Raise a Civilization',  target: 'village',    hint: 'Gather resources and build 3 village buildings' },
  { id: 'nightking',title: 'The Night King',       target: 'worldtree',  hint: 'At night, defeat UMBRA under the World Tree' },
  { id: 'stars',   title: 'Lantern Among the Stars', target: 'village',  hint: 'Build the Star Rocket and launch it' },
];

// Scattered treasure: shards cluster by the observatory, fireflies everywhere.
// One truth for water: identical geometry to terrain.isWater, so nothing
// scattered here can stand in the river or lake.
export function inWaterGeo(x, y) {
  const isleD = ((x - ISLE.x) / ISLE.rx) ** 2 + ((y - ISLE.y) / ISLE.ry) ** 2;
  if (isleD < 1) return false;
  const lakeD = ((x - LAKE.x) / (LAKE.rx - 8)) ** 2 + ((y - LAKE.y) / (LAKE.ry - 8)) ** 2;
  if (lakeD < 1) return true;
  for (let i = 0; i < RIVER.length - 1; i++) {
    const [ax, ay] = RIVER[i], [bx, by] = RIVER[i + 1];
    const dx = bx - ax, dy = by - ay;
    const tt = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    if (Math.hypot(x - (ax + dx * tt), y - (ay + dy * tt)) < 46) return true;
  }
  return false;
}
function landPoint(rng, margin) {
  for (let tries = 0; tries < 40; tries++) {
    const x = rngRange(rng, margin, WORLD.w - margin), y = rngRange(rng, margin, WORLD.h - margin);
    if (!inWaterGeo(x, y)) return { x, y };
  }
  return { x: 884, y: 2057 };
}
export function scatterCollectibles() {
  const rng = makeRng(20261224);
  const shards = [];
  for (let i = 0; i < 9; i++) {
    const a = rng() * Math.PI * 2, r = rngRange(rng, 90, 330);
    shards.push({ x: 3111 + Math.cos(a) * r, y: 646 + Math.sin(a) * r * 0.7, taken: false, kind: 'shard' });
  }
  const fireflies = [];
  for (let i = 0; i < 40; i++) {
    const fp = landPoint(rng, 160);
    fireflies.push({ x: fp.x, y: fp.y, taken: false, kind: 'firefly', phase: rng() * 9 });
  }
  const coins = [];
  for (let i = 0; i < 48; i++) {
    const cp = landPoint(rng, 200);
    coins.push({ x: cp.x, y: cp.y, taken: false, kind: 'coin', phase: rng() * 9 });
  }
  return { shards, fireflies, coins };
}

// Forest, rocks and flowers, kept off the roads by a simple distance test.
export function scatterNature() {
  const rng = makeRng(777001);
  const nearRoad = (x, y, d) => ROADS.some((road) => road.some(([rx, ry]) => Math.hypot(rx - x, ry - y) < d));
  const inWater = inWaterGeo;
  const trees = [], rocks = [], flowers = [];
  const groves = [[510,1190,442],[1955,1105,510],[3315,1615,544],[1190,2635,510],[3995,1785,408],[2550,2635,442],[595,510,374],[3910,510,442]];
  for (const [gx, gy, gr] of groves) {
    const n = Math.floor(gr / 9);
    for (let i = 0; i < n; i++) {
      const x = gx + rngRange(rng, -gr, gr), y = gy + rngRange(rng, -gr * 0.72, gr * 0.72);
      if (x < 60 || y < 60 || x > WORLD.w - 60 || y > WORLD.h - 60) continue;
      if (nearRoad(x, y, 85) || inWater(x, y)) continue;
      if (LANDMARKS.some((l) => Math.hypot(l.x - x, l.y - y) < 130)) continue;
      const roll = rng();
      trees.push({ x, y, s: rngRange(rng, 0.75, 1.45), kind: roll < 0.45 ? 'pine' : roll < 0.88 ? 'round' : 'autumn', phase: rng() * 9 });
    }
  }
  for (let i = 0; i < 280; i++) {
    const x = rngRange(rng, 80, WORLD.w - 80), y = rngRange(rng, 80, WORLD.h - 80);
    if (nearRoad(x, y, 60) || inWater(x, y)) continue;
    rocks.push({ x, y, s: rngRange(rng, 0.5, 1.6), rot: rng() * 3 });
  }
  for (let i = 0; i < 950; i++) {
    const x = rngRange(rng, 60, WORLD.w - 60), y = rngRange(rng, 60, WORLD.h - 60);
    if (inWater(x, y)) continue;
    flowers.push({ x, y, c: ['#ffd9e8', '#fff3b0', '#c9b8ff', '#ffb08a', '#ffffff'][i % 5], phase: rng() * 9 });
  }
  return { trees, rocks, flowers };
}
