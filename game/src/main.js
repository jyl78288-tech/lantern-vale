// Lantern Vale: an open-world lantern journey.
// Walk or ride a sail-wheeled wind cart across a living valley: follow the
// golden route, light the road lanterns, gather fallen stars, deliver bread
// to the harbor and wake the great beacon. Day turns to night; wisps rise.
import { WORLD, LANDMARKS, HOUSES, NPCS, QUESTS, ROADS, ROAD_LANTERNS, ZONES, WAYSTONES, zoneAt, landmarkById, scatterCollectibles, scatterNature } from './world-data.js';
import { buildTerrain, buildMinimap, isWater, onRoad } from './terrain.js';
import * as S from './sprites.js';
import { drawSprite } from './assets.js';
import { drawHud, drawFullMap, drawTitle } from './hud.js';
import { makeInput } from './input.js';
import { startAudio, updateMusic, sfx, toggleMute } from './audio.js';
import { clamp, lerp, dist, makeRng } from './random.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let W = 0, H = 0, DPR = 1, vignetteCanvas = null;
function buildVignette() {
  const c = document.createElement('canvas');
  c.width = Math.max(1, W); c.height = Math.max(1, H);
  const g = c.getContext('2d');
  for (const [col, r1] of [['rgba(10,20,18,0.34)', 0.78], ['rgba(10,24,16,0.34)', 0.72]]) {
    const vg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * r1);
    vg.addColorStop(0, 'rgba(10,20,18,0)'); vg.addColorStop(1, col);
    g.fillStyle = vg; g.fillRect(0, 0, W, H);
  }
  g.fillStyle = 'rgba(18,42,26,0.5)';
  for (const [fx, fy, fr] of [[-30, H + 20, 150], [90, H + 46, 110], [W + 30, H + 16, 160], [W - 100, H + 52, 105], [-36, -30, 110], [W + 36, -34, 120]]) {
    g.beginPath(); g.ellipse(fx, fy, fr, fr * 0.55, 0.4, 0, Math.PI * 2); g.fill();
  }
  vignetteCanvas = c;
}
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  buildVignette();
}
window.addEventListener('resize', resize); resize();

const terrain = buildTerrain();
const minimap = buildMinimap(terrain);
const nature = scatterNature();
const loot = scatterCollectibles();
const rng = makeRng(987654);
let savedTimeOfDay = 0.38;

// Four seasons: one per day, so a four-minute day turns the whole vale —
// spring blossom, summer gold, autumn fire, winter snow. Each season
// repaints the ground and tree crowns, fills the air with its own falling
// weather, and bends a living system: spring hurries crops, summer widens
// the fishing bite and trade, autumn fattens harvests, winter slows the
// fields but clear skies drop richer star-metal. Generations live through
// all four; the journal and clock always name the season you are in.
const SEASONS = [
  { id: 'spring', name: 'Spring', icon: '🌸', ground: 'rgba(110,225,145,0.10)', wash: 'rgba(255,183,213,0.06)',
    perk: 'crops grow 50% faster under the blossom', crop: 1.5, fish: 0, harvest: 0, star: 0, trade: 1 },
  { id: 'summer', name: 'Summer', icon: '☀️', ground: 'rgba(255,214,90,0.10)', wash: 'rgba(255,205,90,0.07)',
    perk: 'wide fishing bite and +25% village trade', crop: 1.15, fish: 0.06, harvest: 0, star: 0, trade: 1.25 },
  { id: 'autumn', name: 'Autumn', icon: '🍂', ground: 'rgba(232,130,50,0.20)', wash: 'rgba(255,140,60,0.10)',
    perk: 'harvests yield +2 wheat stock', crop: 1, fish: 0, harvest: 2, star: 0, trade: 1 },
  { id: 'winter', name: 'Winter', icon: '❄️', ground: 'rgba(228,240,255,0.44)', wash: 'rgba(190,215,255,0.12)',
    perk: 'crops crawl, but craters drop +1 star-metal', crop: 0.55, fish: -0.03, harvest: 0, star: 1, trade: 1 },
];
function seasonOf(day) { return SEASONS[(((day - 1) % 4) + 4) % 4]; }

const state = {
  started: false, mapOpen: false, journalOpen: false, techOpen: false, talentOpen: false, talents: [], routeOn: true, won: false, elapsed: 0,
  timeOfDay: 0.38, day: 1, season: seasonOf(1), seasonsSeen: [0], seasonBanner: null, questIndex: 0, questCount: 0,
  objective: { x: 927, y: 2015 }, objectiveLabel: QUESTS[0].hint,
  zone: null, zoneBanner: null, sideQuest: null, sideDone: {}, sideDefs: null, sideProgressFn: null,
  discovered: ['village'], flightOpen: false, fishing: null, chapterCard: null,
  achievements: {}, weather: 'clear', weatherTimer: 50, pet: { x: 884, y: 2151, phase: 0 },
  waystones: [], combo: 0, comboTimer: 0, goldenFish: 0, trades: 0,
  starfall: { active: false, craters: [], gathered: 0 }, skyLit: [],
  meal: { id: '', name: '', icon: '', buff: '', t: 0, total: 0 }, crafted: 0, cooked: [], cookIdx: 0,
  siege: { active: false, wave: 0, queue: 0, spawnT: 0, killed: 0 }, trainRiding: false,
  guild: { done: 0, active: null }, kills: 0, gathered: 0,
  race: { id: '', gate: 0, t: 0 }, raceBest: {}, raceMedals: {}, racesDone: 0,
  delve: { id: '', wave: 0, queue: 0, spawnT: 0, left: 0 }, delvesDone: {}, delveClears: 0,
  home: { stage: 0, rests: 0, restedT: 0, gardenT: 0 },
  colony: { stage: 0, supplyT: 0, supplies: 0 },
  market: { idx: 0, cargo: {}, cost: {}, trades: 0, profit: 0, best: 0 },
  lineage: { gens: {}, births: 0, dividendT: 0, invested: 0 },
  wildlife: { seen: [], sightings: 0 },
  aurora: { wishes: 0, star: null, next: 6, blessing: '' },
  energy: { built: [], dividendT: 0, generated: 0 },
  fleet: { built: [], idx: 0, away: {}, ready: [], voyages: 0, earned: 0 },
  festival: { morale: 30, lit: [], litDay: 0, doneDay: 0, feastDay: 0, celebrated: [], finales: 0, fireT: 0 },
  post: { carrying: null, delivered: 0, stamps: [], streak: 0, best: 0, earned: 0, pigeonT: 2 },
  roads: { paved: [], tolls: 0 },
  museum: { wings: [], visitors: 0, earned: 0, dividendT: 0, tourDay: 0 },
  troupe: { seen: [], shows: 0, viewed: {}, stop: 0, phase: 'show', t: 45, wp: 0, x: 1020, y: 2205, facing: 1 },
  apiary: { built: [], honey: {}, jars: 0, earned: 0 },
  cable: { built: [], ridden: [], rides: 0, fares: 0, fareT: 0, riding: null },
  aqua: { built: [], flowT: 0, earned: 0, watered: 0, surgeAt: 0 },
  orchard: { planted: [], age: {}, fruit: {}, crates: 0, harvests: 0, earned: 0, tendAt: 0 },
  ranch: { built: [], herd: {}, goods: {}, baskets: 0, collects: 0, earned: 0, births: 0, feedAt: 0 },
  mine: { built: [], depth: {}, ore: {}, carts: 0, collects: 0, earned: 0, dug: 0, swingAt: 0 },
  meteo: { built: [], gauge: {}, forecasts: 0, collects: 0, earned: 0, launched: 0, launchAt: 0, balloon: null },
  weave: { built: [], bolt: {}, bolts: 0, collects: 0, earned: 0, thrown: 0, throwAt: 0 },
  kiln: { built: [], firing: {}, firings: 0, collects: 0, earned: 0, stoked: 0, stokeAt: 0 },
  press: { built: [], ream: {}, reams: 0, collects: 0, earned: 0, printed: 0, printAt: 0 },
  glass: { built: [], crate: {}, crates: 0, collects: 0, earned: 0, blown: 0, blowAt: 0 },
  inn: { built: [], guests: {}, stays: 0, collects: 0, earned: 0, rests: 0, restAt: 0 },
  saw: { built: [], pile: {}, piles: 0, collects: 0, earned: 0, fed: 0, feedAt: 0 },
  dye: { built: [], vat: {}, cloths: 0, collects: 0, earned: 0, stirred: 0, stirAt: 0, worn: '' },
  chandle: { built: [], dip: {}, crates: 0, collects: 0, earned: 0, dipped: 0, dipAt: 0 },
  tan: { built: [], cure: {}, bundles: 0, collects: 0, earned: 0, scraped: 0, scrapeAt: 0 },
  brew: { built: [], ferment: {}, barrels: 0, collects: 0, earned: 0, stirred: 0, stirAt: 0 },
  bath: { built: [], heat: {}, soaks: 0, collects: 0, earned: 0, stoked: 0, stokeAt: 0, mendT: 0 },
  glasshouse: { built: [], grow: {}, crates: 0, collects: 0, earned: 0, misted: 0, mistAt: 0 },
  smoke: { built: [], cure: {}, crates: 0, collects: 0, earned: 0, stoked: 0, stokeAt: 0 },
  bell: { built: [], tune: {}, peals: 0, collects: 0, earned: 0, swung: 0, swingAt: 0 },
  newyear: { built: [], fill: {}, releases: 0, collects: 0, earned: 0, fanned: 0, fanAt: 0 },
  kite: { built: [], fill: {}, launches: 0, collects: 0, earned: 0, tugged: 0, tugAt: 0 },
  ice: { built: [], fill: {}, collects: 0, earned: 0, sawn: 0, sawAt: 0 },
  colossus: { x: 1250, y: 2280, wp: 1, facing: 1, phase: 0, riding: false, seen: false, rides: 0, bells: 0, bellAt: 0, shards: 0, shardT: 8, stepT: 0, printSide: 1, prints: [], drops: [] },
  resonance: { mode: {}, tuned: 0, switches: 0, form: 'ember', formSwitches: 0, poi: [] },
  tide: { t: 0, cycles: 0, lens: false, lensUses: 0, echoes: [], crits: 0, pulseDodges: 0, sand: 1, warned: false, flow: 0, flowT: 0, flowX: 884, flowY: 2151, silences: 0, settles: 0, ambushes: 0 },
  dive: { active: false, air: 30, max: 30, site: '', returnX: 0, returnY: 0, fromBoat: false }, relics: [], pearls: 0,
  prompt: '', dialog: null, toast: null, beaconLit: false,
  player: {
    x: 884, y: 2151, vx: 0, vy: 0, angle: -Math.PI / 2, facing: 1,
    moving: false, walkPhase: 0, swing: 0, swingCd: 0, hurtCd: 0,
    hp: 5, maxHp: 5, gear: 0, stamina: 1, dodgeT: 0, dodgeCd: 0, dodgeVx: 0, dodgeVy: 0, dodgePerfect: false, perfectDodges: 0, coins: 12, shards: 0, fireflies: 0, essence: 0, fish: 0, earned: 0, xp: 0, level: 1,
  },
  cart: { x: 1114, y: 2066, facing: 1, wheel: 0, speed: 0, cargo: false, mounted: false },
  boat: { x: 3615, y: 2624, boarded: false },
  balloon: { x: 1085, y: 1885, boarded: false, alt: 0 },
  horse: { x: 712, y: 2246, mounted: false, facing: 1, phase: 0, bond: 0 }, // Ember, the vale steed
  dragon: { x: 3450, y: 430, riding: false, tamed: false, facing: -1, phase: 0, alt: 0, bond: 0, breathCd: 0 }, // Pyra, wyrm of Starfall Heights
  village: { built: [], outposts: [], wonders: [], pop: 12, incomeT: 0, launches: 0, gen: 1, research: 0, science: 0, techs: [], growthT: 0, researchT: 0, harvests: 0, starfalls: 0, watch: false, sieges: 0, hearthHp: 10, railway: false, rides: 0,
    stock: { wheat: 0, timber: 0, iron: 0, crystal: 0, star: 0 },
    rocket: { phase: 'pad', t: 0, alt: 0, count: 0 } },
  camera: { x: 884, y: 2006, zoom: 1, dyn: 1, speed: 0 },
};
const lanterns = ROAD_LANTERNS.map((l) => ({ ...l, lit: false }));
const waystones = WAYSTONES.map((w) => ({ ...w, attuned: false }));
// Props clustered at hubs and road forks: signposts where roads split,
// crates and barrels where people work, a well where they gather.
const chests = [
  { x: 820, y: 820, opened: false }, { x: 1540, y: 680, opened: false },
  { x: 2900, y: 1450, opened: false }, { x: 3850, y: 1250, opened: false },
  { x: 700, y: 2950, opened: false }, { x: 3200, y: 590, opened: false },
  { x: 3880, y: 2620, opened: false }, // Lantern Isle treasure
];
const props = [
  { kind: 'signpost', x: 1010, y: 1960, label: '→' }, { kind: 'well', x: 770, y: 2140 },
  { kind: 'crate', x: 700, y: 1860 }, { kind: 'barrel', x: 740, y: 1870 }, { kind: 'fence', x: 560, y: 2380 },
  { kind: 'signpost', x: 1420, y: 1480, label: '↑' }, { kind: 'crate', x: 1580, y: 1420 }, { kind: 'barrel', x: 1620, y: 1430 },
  { kind: 'signpost', x: 2050, y: 1760, label: '→' }, { kind: 'fence', x: 1900, y: 1900 },
  { kind: 'crate', x: 3300, y: 2380 }, { kind: 'barrel', x: 3345, y: 2390 }, { kind: 'signpost', x: 3180, y: 2240, label: '⚓' },
  { kind: 'fence', x: 480, y: 2680 }, { kind: 'crate', x: 820, y: 2900 }, { kind: 'barrel', x: 865, y: 2910 },
  { kind: 'signpost', x: 760, y: 2520, label: '☀' }, { kind: 'well', x: 2680, y: 1700 },
  { kind: 'crate', x: 2400, y: 980 }, { kind: 'signpost', x: 2260, y: 1020, label: '♜' },
];
const npcs = NPCS.map((n, i) => ({
  ...n, homeX: n.x, homeY: n.y, facing: i % 2 ? -1 : 1, moving: false,
  walkPhase: rng() * 9, tx: n.x, ty: n.y, wait: rng() * 4,
  hair: ['#8a8a8a', '#4a341e', '#2c2118', '#6e4a2c', '#3a2c5c', '#b86a35', '#d8d8d8', '#7a3c2c', '#2c4a6e', '#175f59'][i],
}));
const sheep = Array.from({ length: 9 }, (_, i) => ({
  x: 510 + rng() * 1190, y: 2465 + rng() * 442, facing: 1, moving: false,
  walkPhase: rng() * 9, tx: 0, ty: 0, wait: rng() * 5, phase: i * 1.7,
}));
sheep.forEach((s) => { s.tx = s.x; s.ty = s.y; });
// Wildlife of the Vale: eight species keep a habitat in eight corners of
// the world — deer graze the Ember meadow, foxes den in Pinewood, goats
// pick over Starfall snow, crystal moths flutter in the Deep, root owls
// circle the Grove after dark, frogs hop the harbor shore, pronghorns
// run the Amber Steppe and star eagles soar over the heights. Ground
// beasts graze, wander and bolt from your lantern; first sight of each
// species is inked into the field journal (XP, and all eight make you
// Naturalist of the Vale). Paw pins mark every habitat on both maps.
const SPECIES = [
  { id: 'deer', name: 'Vale Deer', icon: '🦌', region: 'Ember Vale', x: 1320, y: 2320, n: 4, color: '#b5793f', mode: 'graze', speed: 52, flee: 235, shy: 195 },
  { id: 'fox', name: 'Pine Fox', icon: '🦊', region: 'Pinewood', x: 560, y: 1020, n: 3, color: '#d2691e', mode: 'graze', speed: 66, flee: 265, shy: 215 },
  { id: 'goat', name: 'Starfall Goat', icon: '🐐', region: 'Starfall Heights', x: 2860, y: 760, n: 4, color: '#e8e2d4', mode: 'graze', speed: 48, flee: 205, shy: 175 },
  { id: 'moth', name: 'Crystal Moth', icon: '🦋', region: 'Crystal Deep', x: 3600, y: 1320, n: 5, color: '#57c8c0', mode: 'flutter', speed: 40, flee: 90, shy: 120 },
  { id: 'owl', name: 'Root Owl', icon: '🦉', region: 'World Tree Grove', x: 2580, y: 1420, n: 2, color: '#8a6a4a', mode: 'circle', speed: 55, flee: 120, shy: 150 },
  { id: 'frog', name: 'Harbor Frog', icon: '🐸', region: 'Mist Harbor', x: 3320, y: 2380, n: 5, color: '#5da85d', mode: 'hop', speed: 30, flee: 155, shy: 125 },
  { id: 'pronghorn', name: 'Amber Pronghorn', icon: '🦌', region: 'Amber Steppe', x: 520, y: 2620, n: 4, color: '#d8a860', mode: 'graze', speed: 74, flee: 285, shy: 225 },
  { id: 'eagle', name: 'Star Eagle', icon: '🦅', region: 'Starfall Heights', x: 3220, y: 520, n: 2, color: '#6a4a2c', mode: 'soar', speed: 70, flee: 0, shy: 0 },
];
state.speciesDefs = SPECIES; // habitat paw pins on both maps
const animals = SPECIES.flatMap((sp) => Array.from({ length: sp.n }, (_, i) => {
  const a = rng() * Math.PI * 2, r = 30 + rng() * 130;
  const x = sp.x + Math.cos(a) * r, y = sp.y + Math.sin(a) * r * 0.7;
  return { sp, kind: sp.id, x, y, homeX: sp.x, homeY: sp.y, tx: x, ty: y,
    facing: i % 2 ? -1 : 1, moving: false, walkPhase: rng() * 9, wait: rng() * 4,
    phase: rng() * 9, angle: rng() * Math.PI * 2, orbit: 90 + rng() * 160, fleeT: 0 };
}));
function wildlifeSeenCount() { return state.wildlife.seen.length; }
function updateWildlife(dt, time) {
  const p = state.player;
  const modal = state.dialog || state.mapOpen || state.journalOpen || state.techOpen || state.talentOpen;
  for (const a of animals) {
    const sp = a.sp;
    if (sp.mode === 'soar' || sp.mode === 'circle' || sp.mode === 'flutter') {
      // Winged things ride their own circles: eagles wide and high, owls
      // low over the roots, moths in small glowing loops round the crystals.
      a.angle += dt * (sp.mode === 'soar' ? 0.16 : sp.mode === 'circle' ? 0.34 : 0.9);
      const rx = sp.mode === 'flutter' ? a.orbit * 0.55 : a.orbit + 90;
      const nx = a.homeX + Math.cos(a.angle + a.phase) * rx;
      const ny = a.homeY + Math.sin(a.angle + a.phase) * rx * 0.48;
      a.facing = nx < a.x ? -1 : 1; a.x = nx; a.y = ny; a.moving = true; a.walkPhase += dt * 6;
    } else {
      const dp = dist(p.x, p.y, a.x, a.y);
      if (!state.balloon.boarded && dp < sp.shy) a.fleeT = 1.1;
      if (a.fleeT > 0) {
        // Bolt from the lantern, but never into water and never far from home.
        a.fleeT -= dt; a.moving = true; a.walkPhase += dt * 13;
        const d = dp || 1;
        let vx = (a.x - p.x) / d, vy = (a.y - p.y) / d;
        if (dist(a.x, a.y, a.homeX, a.homeY) > 560) { vx = (a.homeX - a.x) / 560; vy = (a.homeY - a.y) / 560; }
        const nx = clamp(a.x + vx * sp.flee * dt, 60, WORLD.w - 60);
        const ny = clamp(a.y + vy * sp.flee * dt, 90, WORLD.h - 50);
        if (!isWater(nx, ny)) { a.x = nx; a.y = ny; }
        else if (!isWater(nx, a.y)) a.x = nx;
        else if (!isWater(a.x, ny)) a.y = ny;
        a.facing = vx < 0 ? -1 : 1; a.tx = a.x; a.ty = a.y;
      } else {
        const d = dist(a.x, a.y, a.tx, a.ty);
        if (d < 12) {
          a.moving = false; a.wait -= dt;
          if (a.wait <= 0) {
            const ang = rng() * Math.PI * 2, r = 60 + rng() * 230;
            a.tx = clamp(a.homeX + Math.cos(ang) * r, 60, WORLD.w - 60);
            a.ty = clamp(a.homeY + Math.sin(ang) * r * 0.7, 90, WORLD.h - 50);
            if (isWater(a.tx, a.ty)) { a.tx = a.homeX; a.ty = a.homeY; }
            a.wait = 2 + rng() * 5;
          }
        } else {
          a.moving = true; a.walkPhase += dt * (sp.mode === 'hop' ? 11 : 8);
          const hop = sp.mode === 'hop' ? Math.max(0.15, Math.sin(a.walkPhase)) : 1;
          const nx = a.x + (a.tx - a.x) / d * sp.speed * hop * dt;
          const ny = a.y + (a.ty - a.y) / d * sp.speed * hop * dt;
          if (!isWater(nx, ny)) { a.x = nx; a.y = ny; } else { a.tx = a.homeX; a.ty = a.homeY; }
          a.facing = a.tx < a.x ? -1 : 1;
        }
      }
    }
    // First sight of a species is inked into the field journal.
    if (!modal && !state.wildlife.seen.includes(sp.id)) {
      const sightR = sp.mode === 'soar' ? 470 : sp.mode === 'flutter' ? 330 : 325;
      if (dist(p.x, p.y, a.x, a.y) < sightR) {
        state.wildlife.seen.push(sp.id); state.wildlife.sightings++;
        burst(a.x, a.y - 46, '#b8e6a8', 18, 110); sfx('pop');
        gainXp(8, 'wildlife');
        if (state.wildlife.seen.length >= SPECIES.length) {
          state.player.coins += 80; state.player.earned += 80;
          state.village.research += 6;
          achieve('naturalist', 'Naturalist of the Vale');
          toast(`${sp.icon} Field journal complete — all 8 species sighted! +80 coins, +6 research`, 5);
        } else {
          toast(`${sp.icon} Field journal: ${sp.name} sighted in ${sp.region} (${state.wildlife.seen.length}/8)`, 4);
        }
      }
    }
  }
}
// Villagers: population you can see. More buildings -> more neighbours
// walking between plaza, stalls and the new halls; children appear once
// the school stands (generations, not just a number).
const VILLAGER_CLOAKS = ['#b84a3c','#2e7f7a','#c98a2e','#5a6ab8','#7a4a8a','#4a7a3c','#c96a8a','#3c6a8a'];
const villagers = Array.from({ length: 42 }, (_, i) => {
  const a = rng() * Math.PI * 2, r = 90 + rng() * 330;
  const x = 884 + Math.cos(a) * r, y = 2140 + Math.sin(a) * r * 0.72;
  return { x, y, tx: x, ty: y, wait: rng() * 4, moving: false, facing: i % 2 ? -1 : 1,
    walkPhase: rng() * 9, cloak: VILLAGER_CLOAKS[i % VILLAGER_CLOAKS.length],
    hair: ['#2c2118','#4a341e','#8a8a8a','#b86a35','#d8d8d8'][i % 5], kid: i % 4 === 3 };
});
function visibleVillagers() { return Math.max(6, Math.min(42, Math.round(state.village.pop * 0.45))); }

// Settlements: civilization spreads beyond Ember Village. Three town plots
// wait in the far regions — found them with coins plus the stock you gathered
// there, and settlers move in: houses, a market stall, a campfire to rest at,
// trade income, and souls added to the vale's population. One village becomes
// a network of towns, the way the caravan roads already promised.
const OUTPOSTS = [
  { id: 'pinewood', name: 'Pinewood Camp', x: 980, y: 760, coins: 90, res: 'timber', stockN: 6, pop: 14, income: 3, color: '#4fae62', kind: 'teal', stall: '#2e7f7a' },
  { id: 'harbor', name: 'Harbor Town', x: 3050, y: 2150, coins: 130, res: 'iron', stockN: 3, pop: 18, income: 5, color: '#3c7ea8', kind: 'red', stall: '#c94f4f' },
  { id: 'steppe', name: 'Steppe Town', x: 980, y: 2850, coins: 110, res: 'wheat', stockN: 6, pop: 16, income: 4, color: '#e8a13c', kind: 'amber', stall: '#c98a2e' },
];
for (const o of OUTPOSTS) {
  o.settlers = Array.from({ length: 5 }, (_, i) => {
    const x = o.x + (rng() - 0.5) * 300, y = o.y + 36 + (rng() - 0.5) * 150;
    return { x, y, tx: x, ty: y, wait: rng() * 4, moving: false, facing: i % 2 ? -1 : 1,
      walkPhase: rng() * 9, cloak: VILLAGER_CLOAKS[(i + o.x) % VILLAGER_CLOAKS.length],
      hair: ['#2c2118', '#4a341e', '#8a8a8a', '#b86a35', '#d8d8d8'][i % 5], kid: i === 4 };
  });
}
state.outpostDefs = OUTPOSTS; // the HUD plots town plots and founded towns
function outpostFounded(o) { return state.village.outposts.includes(o.id); }
// Great Works: four civilization wonders, one per far region, raised with
// coins, essence and the stock you gathered there. Each is a landmark you
// can see across the vale — and each bends a living system: the Gardens
// hurry every crop and cradle, the Library doubles the scholars, the
// Lighthouse taxes every sail, the Spire sharpens every lesson. Build all
// four and the vale is a wonder of the world, not just a village that grew.
const WONDERS = [
  { id: 'gardens', name: 'Hanging Gardens', icon: '🌿', x: 1150, y: 2620, coins: 220, essence: 4, res: 'wheat', stockN: 10, pop: 10, color: '#4fae62',
    buff: 'crops grow 60% faster, families grow sooner' },
  { id: 'library', name: 'Grand Library', icon: '📚', x: 520, y: 560, coins: 260, essence: 5, res: 'timber', stockN: 10, pop: 10, color: '#c94f4f',
    buff: 'village research ticks twice as fast' },
  { id: 'lighthouse', name: 'Harbor Lighthouse', icon: '🗼', x: 4250, y: 2250, coins: 300, essence: 6, res: 'iron', stockN: 6, pop: 10, color: '#3c7ea8',
    buff: '+6 coins trade every cycle, ships come home' },
  { id: 'spire', name: 'Crystal Spire', icon: '🔮', x: 4050, y: 1350, coins: 340, essence: 8, res: 'crystal', stockN: 6, pop: 10, color: '#57c8c0',
    buff: '+25% XP, breakthroughs pay double essence' },
];
state.wonderDefs = WONDERS; // the HUD plots wonder plots and built wonders
function wonderBuilt(id) { return (state.village.wonders || []).includes(id); }
// Crafting — forge and hearth: the stockpile you gathered across the vale
// becomes personal power. The smithy forge raises your lantern blade
// through iron, crystal and star-metal tiers (damage, arc colour and
// lantern glow all grow); the bakery hearth cooks three meals from farm
// and regional stock, each a timed buff you choose with Q. Gathering
// built the village — crafting arms and feeds the lantern-bearer.
const FORGE = { x: 1335, y: 2095 };
const HEARTH = { x: 435, y: 2095 };
const GEAR = [
  { id: 'iron-blade', name: 'Iron Lantern Blade', coins: 30, cost: { iron: 3 }, color: '#ffb08a' },
  { id: 'crystal-blade', name: 'Crystal Lantern Blade', coins: 70, cost: { crystal: 3, iron: 2 }, color: '#57c8c0' },
  { id: 'star-blade', name: 'Starforged Lantern Blade', coins: 140, cost: { star: 3, crystal: 2 }, color: '#ffe9a8' },
];
const RECIPES = [
  { id: 'stew', name: 'Ember Stew', icon: '🍲', cost: { wheat: 2 }, dur: 90, heal: 3, buff: '+15% speed, +3 hearts' },
  { id: 'tart', name: 'Crystal Berry Tart', icon: '🥧', cost: { wheat: 1, crystal: 1 }, dur: 120, heal: 2, buff: '+50% XP, +2 hearts' },
  { id: 'roast', name: 'Starfire Roast', icon: '🍖', cost: { wheat: 2, star: 1 }, dur: 120, heal: 99, buff: '+1 sword damage, full hearts' },
];
state.gearDefs = GEAR; state.recipeDefs = RECIPES;
state.craftStations = [
  { ...FORGE, icon: '⚒', building: 'smithy', name: 'Forge' },
  { ...HEARTH, icon: '🍳', building: 'bakery', name: 'Hearth' },
];
// Adventurer Guild: the bounty board on the village plaza posts rotating
// contracts that send you back across every living system — cull beasts,
// fish, gather, harvest, trade, befriend fireflies, earn, hold the Watch.
// Claim at the board, climb F→S rank, and higher rank pays a richer purse:
// the open world always has one more reason to ride out.
const BOUNTY_BOARD = { x: 1060, y: 1920 };
const BOUNTIES = [
  { id: 'beasts',    icon: '🐗', title: 'Cull the Vale Beasts', kind: 'kills',     need: 5,  coins: 45, essence: 1, verb: 'fell vale beasts' },
  { id: 'fish',      icon: '🎣', title: 'Fish for the Guildhall', kind: 'fish',    need: 3,  coins: 40, essence: 0, verb: 'catch fish' },
  { id: 'gather',    icon: '🧺', title: 'Stock the Village Stores', kind: 'gathered', need: 4, coins: 45, essence: 1, verb: 'gather resource nodes' },
  { id: 'harvest',   icon: '🌾', title: 'Bring in the Harvest', kind: 'harvests', need: 2,  coins: 40, essence: 0, verb: 'harvest ripe fields' },
  { id: 'trade',     icon: '🛒', title: 'Caravan Contracts',    kind: 'trades',    need: 2,  coins: 50, essence: 1, verb: 'trade with caravans' },
  { id: 'fireflies', icon: '❋',  title: 'Lanterns for the Road', kind: 'fireflies', need: 4, coins: 45, essence: 1, verb: 'befriend fireflies' },
  { id: 'earn',      icon: '¢',  title: 'Fill the Guild Purse', kind: 'earned',    need: 80, coins: 55, essence: 1, verb: 'earn coins out in the vale' },
  { id: 'watch',     icon: '🔔', title: 'Hold the Night Watch', kind: 'sieges',    need: 1,  coins: 90, essence: 2, verb: 'hold a Night Watch siege' },
];
const GUILD_RANKS = [
  { rank: 'F', at: 0 }, { rank: 'E', at: 2 }, { rank: 'D', at: 4 }, { rank: 'C', at: 7 },
  { rank: 'B', at: 10 }, { rank: 'A', at: 14 }, { rank: 'S', at: 20 },
];
state.bountyBoard = BOUNTY_BOARD; state.bountyDefs = BOUNTIES; // HUD chip + map pins
function guildRank() {
  let r = GUILD_RANKS[0], idx = 0;
  GUILD_RANKS.forEach((g, i) => { if (state.guild.done >= g.at) { r = g; idx = i; } });
  return { ...r, idx, next: GUILD_RANKS[idx + 1] || null };
}
function bountyValue(kind) {
  const p = state.player;
  return { kills: state.kills, fish: p.fish, gathered: state.gathered, harvests: state.village.harvests || 0,
    trades: state.trades, fireflies: p.fireflies, earned: p.earned, sieges: state.village.sieges || 0 }[kind] || 0;
}
function bountyProgress() {
  const a = state.guild.active; if (!a) return 0;
  return Math.max(0, bountyValue(a.kind) - a.base);
}
function nextBounty() {
  const tier = Math.floor(state.guild.done / BOUNTIES.length);
  const def = BOUNTIES[state.guild.done % BOUNTIES.length];
  return { ...def, tier, need: def.need + tier * Math.max(1, Math.round(def.need / 2)),
    coins: def.coins + tier * 25, essence: def.essence + (tier > 0 ? 1 : 0) };
}
function bountyLabel() {
  const g = guildRank(), a = state.guild.active;
  if (!a) { const n = nextBounty();
    return `E — take bounty ${n.icon} ${n.title} (${n.verb} ×${n.need} · +${n.coins}c${n.essence ? ' +' + n.essence + ' essence' : ''} · Guild ${g.rank})`; }
  const prog = Math.min(bountyProgress(), a.need);
  return prog >= a.need
    ? `E — claim bounty ${a.icon} ${a.title} (+${a.coins}c${a.essence ? ' +' + a.essence + ' essence' : ''} · Guild ${g.rank})`
    : `📜 ${a.icon} ${a.title}: ${prog}/${a.need} — ${a.verb}, then claim here (Guild ${g.rank})`;
}
function interactBounty() {
  const p = state.player, a = state.guild.active;
  if (!a) {
    const n = nextBounty();
    state.guild.active = { ...n, base: bountyValue(n.kind) };
    sfx('quest'); burst(BOUNTY_BOARD.x, BOUNTY_BOARD.y - 70, '#ffd873', 30, 190);
    toast(`📜 Bounty taken: ${n.icon} ${n.title} — ${n.verb} ×${n.need}`, 4.5);
    return;
  }
  if (bountyProgress() < a.need) {
    toast(`📜 ${a.title}: ${Math.min(bountyProgress(), a.need)}/${a.need} — ${a.verb}. The board waits.`, 3.6);
    sfx('pop'); return;
  }
  const before = guildRank();
  const purse = Math.round(a.coins * (1 + before.idx * 0.1));
  p.coins += purse; p.earned += purse; p.essence += a.essence;
  state.guild.done++; state.guild.active = null;
  const after = guildRank();
  sfx('quest'); gainXp(18, 'bounty');
  for (let i = 0; i < 3; i++) launchFirework(BOUNTY_BOARD.x + (i - 1) * 260, BOUNTY_BOARD.y - 200);
  toast(`📜 Bounty claimed: ${a.icon} ${a.title} +${purse}c${a.essence ? ' +' + a.essence + ' essence' : ''} · Guild ${after.rank} (${state.guild.done} contracts)`, 5);
  if (after.idx > before.idx) { toast(`★ Guild rank up: ${before.rank} → ${after.rank}! Bounty purses grow richer.`, 5); sfx('bell'); }
  achieve('first-bounty', 'Guild Adventurer');
  if (state.guild.done >= 8) achieve('bounty-8', 'Eight Contracts Sealed');
  if (after.rank === 'S') achieve('guild-s', 'S-Rank Lantern-Bearer');
}

// Vale Grand Tour: three time-trial circuits stitch the traversal systems
// into sport — a road loop for cart and steed, a sky loop for the balloon,
// and an upstream river run for the boat. Sequential banner gates, a live
// clock, gold/silver/bronze pars, best times kept forever. Fast travel is
// locked while the clock runs: the vale is the course, ride it.
const RACES = [
  { id: 'road', name: 'Ember Road Grand Tour', icon: '🏁', mode: 'land', color: '#e8843c', x: 980, y: 2240,
    vehicle: 'wind cart or Ember the steed', gold: 24, silver: 34, bronze: 50,
    gates: [[1462,1343],[2346,850],[3111,646],[3774,1088],[3400,2320],[2788,1581],[2176,1836],[980,2240]] },
  { id: 'sky', name: 'Lantern Sky Circuit', icon: '🎈', mode: 'sky', color: '#57c8c0', x: 990, y: 1820,
    vehicle: 'sky balloon', gold: 26, silver: 38, bronze: 55,
    gates: [[2346,850],[3111,646],[3774,1088],[3950,2080],[3880,2620],[620,2780],[731,765],[990,1820]] },
  { id: 'river', name: 'Upstream River Run', icon: '⛵', mode: 'water', color: '#3c7ea8', x: 3400, y: 2320,
    vehicle: 'sailboat', gold: 20, silver: 30, bronze: 45,
    gates: [[3638,2584],[4150,2850],[3880,2950],[3450,2750],[3196,2482],[2754,2346],[2414,2108],[2176,1836],[1904,1292],[1666,561]] },
];
state.raceDefs = RACES; // HUD banner, minimap and parchment pins
function raceById(id) { return RACES.find((r) => r.id === id) || null; }
function fmtRaceTime(t) { return t.toFixed(1) + 's'; }
function raceMedalIcon(m) { return m === 'gold' ? '🥇' : m === 'silver' ? '🥈' : m === 'bronze' ? '🥉' : ''; }
function raceObjective() {
  const r = raceById(state.race.id); if (!r) return;
  const g = r.gates[state.race.gate];
  if (g) setObjective(g[0], g[1], `🏁 ${r.name} — gate ${state.race.gate + 1}/${r.gates.length}`);
}
function raceLabel(r) {
  const cur = raceById(state.race.id);
  if (cur && cur.id === r.id)
    return `🏁 ${r.name} ${state.race.gate}/${r.gates.length} gates · ${fmtRaceTime(state.race.t)} — X to abandon`;
  if (cur) return `🏁 Racing the ${cur.name} — X to abandon before starting another`;
  const best = state.raceBest[r.id], medal = raceMedalIcon(state.raceMedals[r.id]);
  return `E — start the ${r.icon} ${r.name} (${r.gates.length} gates by ${r.vehicle} · 🥇${r.gold}s 🥈${r.silver}s 🥉${r.bronze}s${best ? ` · best ${medal}${fmtRaceTime(best)}` : ''})`;
}
function startRace(r) {
  state.race = { id: r.id, gate: 0, t: 0 };
  state.flightOpen = false;
  sfx('bell'); sfx('quest');
  burst(r.x, r.y - 90, r.color, 46, 220);
  raceObjective();
  toast(`🏁 GO! ${r.name} — ${r.gates.length} gates by ${r.vehicle}. Gold ${r.gold}s. X abandons.`, 4.5);
}
function cancelRace() {
  const r = raceById(state.race.id); if (!r) return;
  const atGate = state.race.gate;
  state.race = { id: '', gate: 0, t: 0 };
  toast(`🏁 ${r.name} abandoned at gate ${atGate}/${r.gates.length}. The banners wait.`, 3);
  questObjective();
}
function finishRace(r) {
  const p = state.player, t = state.race.t;
  const medal = t <= r.gold ? 'gold' : t <= r.silver ? 'silver' : t <= r.bronze ? 'bronze' : '';
  const coins = medal === 'gold' ? 120 : medal === 'silver' ? 80 : medal === 'bronze' ? 50 : 30;
  const essence = medal === 'gold' ? 2 : medal === 'silver' ? 1 : 0;
  const prevBest = state.raceBest[r.id];
  const isBest = !prevBest || t < prevBest;
  if (isBest) state.raceBest[r.id] = Math.round(t * 10) / 10;
  const rank = { '': 0, bronze: 1, silver: 2, gold: 3 };
  if (rank[medal] > rank[state.raceMedals[r.id] || '']) state.raceMedals[r.id] = medal;
  state.racesDone++;
  state.race = { id: '', gate: 0, t: 0 };
  p.coins += coins; p.earned += coins; p.essence += essence;
  sfx('quest'); sfx('bell');
  for (let i = 0; i < 6; i++) launchFirework(p.x + (i - 2.5) * 220, p.y - 220);
  gainXp(medal === 'gold' ? 30 : medal === 'silver' ? 22 : medal === 'bronze' ? 16 : 10, 'race');
  toast(`🏁 FINISH! ${r.name} in ${fmtRaceTime(t)} ${raceMedalIcon(medal)}${medal ? ' ' + medal.toUpperCase() : ''} — +${coins}c${essence ? ' +' + essence + ' essence' : ''}${isBest ? ' · NEW BEST!' : ` · best ${fmtRaceTime(state.raceBest[r.id])}`}`, 6);
  achieve('first-race', 'Grand Tour Racer');
  if (medal === 'gold') achieve('race-gold', 'Golden Lap');
  if (RACES.every((x) => state.raceMedals[x.id] === 'gold')) achieve('race-champion', 'Champion of Land, Water and Sky');
  questObjective();
}
function updateRace(dt) {
  const r = raceById(state.race.id); if (!r) return;
  state.race.t += dt;
  const g = r.gates[state.race.gate], p = state.player;
  if (!g || dist(p.x, p.y, g[0], g[1]) > 105) return;
  state.race.gate++;
  sfx('lantern');
  burst(g[0], g[1] - 80, r.color, 40, 200);
  burst(g[0], g[1] - 80, '#ffd873', 24, 150);
  if (state.race.gate >= r.gates.length) { finishRace(r); return; }
  toast(`🏁 Gate ${state.race.gate}/${r.gates.length} · ${fmtRaceTime(state.race.t)} — next banner ahead!`, 2.2);
  raceObjective();
}

// Delves of the Vale: three ruin gates where the old valley sleeps —
// the Rootbound Crypt in Pinewood, the Frostfall Barrow under the
// heights, the Amber Sun Tomb on the steppe. Ring the gate bell with E
// and the dark answers in three waves of the region's own beasts, HP
// bars, telegraphed skills and loot intact; clear the third wave and
// the ruin pays out coins, essence, stockpile and research. Every clear
// makes the next delve meaner. Walk 900 paces away and the dark keeps
// its treasure — the delve is abandoned.
const DELVES = [
  { id: 'crypt', name: 'Rootbound Crypt', icon: '🗿', x: 1150, y: 420, color: '#4fae62', kinds: ['pinewood', 'grove'], coins: 90, essence: 2, res: 'timber', resN: 4 },
  { id: 'barrow', name: 'Frostfall Barrow', icon: '🗿', x: 2850, y: 1050, color: '#7a6fd0', kinds: ['heights', 'deep'], coins: 130, essence: 3, res: 'crystal', resN: 4 },
  { id: 'tomb', name: 'Amber Sun Tomb', icon: '🗿', x: 1250, y: 3000, color: '#e8a13c', kinds: ['steppe', 'vale'], coins: 110, essence: 2, res: 'wheat', resN: 5 },
];
state.delveDefs = DELVES; // HUD banner, minimap and parchment pins
function delveById(id) { return DELVES.find((d) => d.id === id) || null; }
function delveLeft() { return state.delve.queue + mobs.filter((m) => m.delve).length; }
function delveClearedCount() { return DELVES.filter((d) => state.delvesDone[d.id]).length; }
function delveLabel(d) {
  const cur = delveById(state.delve.id);
  if (cur && cur.id === d.id)
    return `🗿 ${d.name} — wave ${Math.max(1, state.delve.wave)}/3 · ${delveLeft()} beasts left · hold the ruin ring!`;
  if (cur) return `🗿 Delving the ${cur.name} — finish or abandon it before another gate`;
  const done = state.delvesDone[d.id] || 0;
  return `E — delve the ${d.name} 🗿 (3 waves of ${d.kinds.map((k) => MOB_TYPES[k].name + 's').join(' & ')} · clear pays ${d.coins}c + ${d.essence} essence + ${d.resN}${RES_ICON[d.res]}${done ? ` · cleared ×${done}` : ''})`;
}
function delveObjective() {
  const d = delveById(state.delve.id); if (!d) return;
  setObjective(d.x, d.y, `🗿 ${d.name} — wave ${Math.max(1, state.delve.wave)}/3 · ${delveLeft()} beasts left`);
}
function startDelve(d) {
  state.delve = { id: d.id, wave: 0, queue: 0, spawnT: 1.4, left: 0 };
  state.flightOpen = false;
  sfx('bell'); sfx('quest');
  burst(d.x, d.y - 110, d.color, 52, 240);
  burst(d.x, d.y - 110, '#ffd873', 30, 170);
  delveObjective();
  toast(`🗿 THE ${d.name.toUpperCase()} WAKES — three waves. Hold the ruin ring, bearer!`, 4.5);
}
function endDelve(cleared) {
  const d = delveById(state.delve.id); if (!d) return;
  const p = state.player;
  state.delve = { id: '', wave: 0, queue: 0, spawnT: 0, left: 0 };
  mobs = mobs.filter((m) => !m.delve);
  if (cleared) {
    state.delvesDone[d.id] = (state.delvesDone[d.id] || 0) + 1;
    state.delveClears++;
    const coins = d.coins + state.delveClears * 10;
    p.coins += coins; p.earned += coins; p.essence += d.essence;
    state.village.stock[d.res] = (state.village.stock[d.res] || 0) + d.resN;
    gainResearch(2);
    p.hp = Math.min(p.maxHp, p.hp + 2);
    sfx('quest'); sfx('bell');
    for (let i = 0; i < 6; i++) launchFirework(d.x + (i - 2.5) * 200, d.y - 240);
    burst(d.x, d.y - 90, '#ffd873', 60, 260);
    gainXp(45, 'delve');
    toast(`🗿 ${d.name.toUpperCase()} CLEARED ×${state.delvesDone[d.id]} — +${coins}c +${d.essence} essence +${d.resN}${RES_ICON[d.res]} stock +2 research · delves ${delveClearedCount()}/3`, 6.5);
    achieve('first-delve', 'Delver of the Vale');
    if (delveClearedCount() >= 3) achieve('all-delves', 'Keeper of the Three Ruins');
  } else {
    toast(`🗿 You leave the ${d.name} to its dark. The gate bell waits.`, 3.4);
  }
  questObjective();
}
function updateDelve(dt) {
  const d = delveById(state.delve.id); if (!d) return;
  const dv = state.delve, p = state.player;
  if (dist(p.x, p.y, d.x, d.y) > 900) { endDelve(false); return; }
  if (dv.queue > 0) {
    dv.spawnT -= dt;
    if (dv.spawnT <= 0) {
      dv.spawnT = 1.6; dv.queue--;
      const type = MOB_TYPES[d.kinds[Math.floor(rng() * d.kinds.length)]];
      const a = rng() * Math.PI * 2, r = 320 + rng() * 110;
      const x = clamp(d.x + Math.cos(a) * r, 90, WORLD.w - 90);
      const y = clamp(d.y + Math.sin(a) * r * 0.8, 130, WORLD.h - 90);
      const hp = type.hp + dv.wave - 1 + Math.floor(state.delveClears / 2);
      if (!isWater(x, y)) {
        mobs.push({ ...type, name: 'Ruin ' + type.name, x, y, hp, maxHp: hp,
          hurt: 0, phase: rng() * 9, skillCd: 2.5 + rng() * 2, windup: 0, vx: 0, vy: 0, delve: true });
        burst(x, y - 30, d.color, 18, 160);
      } else dv.queue++; // wet ring spot: the dark tries another door
    }
  }
  dv.left = delveLeft();
  if (dv.queue === 0 && !mobs.some((m) => m.delve)) {
    if (dv.wave >= 3) { endDelve(true); return; }
    dv.wave++;
    dv.queue = 3 + dv.wave + Math.min(3, state.delveClears);
    dv.spawnT = 2.2;
    sfx('bell');
    burst(d.x, d.y - 110, d.color, 40, 220);
    toast(`🗿 ${d.name} — wave ${dv.wave}/3 · ${dv.queue} beasts rise from the ruin!`, 4);
    delveObjective();
  } else if (dv.left !== dv.shownLeft) {
    dv.shownLeft = dv.left;
    delveObjective();
  }
}


// Generations of the Vale — the Lantern Lineages. Population was a number;
// now it is six named families with a hearth in six regions — Ember bakers,
// Pinewood rangers, Heights miners, Crystal cutters, Harbor sailors and
// Amber herders. Each family stands at Generation I; at its hearth you fund
// the next generation's schooling and apprenticeship (the Vale School makes
// it cheaper), and a named heir takes up the trade: another lantern lit on
// the string, another figure standing at the fire, more souls in the census,
// the retiring elder's wisdom paid out as research. Every 45 seconds the
// grown generations pay a dividend back into the civilization that raised
// them — wheat, timber, iron, crystal or harbor coin — and Harbor sailors
// widen your cargo wagon. A child is born somewhere in the vale every day.
// Stone age to star age is not built by one hero; it is inherited.
const FAMILIES = [
  { id: 'ember',   name: 'Ember Bakers',    trade: 'bakers',   icon: '🍞', x: 340,  y: 1920, color: '#e8843c', res: 'wheat',   heirs: ['Wren', 'Tomas', 'Mirabel', 'Ash'] },
  { id: 'pine',    name: 'Pinewood Rangers', trade: 'rangers', icon: '🏹', x: 560,  y: 920,  color: '#4fae62', res: 'timber',  heirs: ['Fern', 'Rowan', 'Sylvi', 'Hazel'] },
  { id: 'heights', name: 'Heights Miners',  trade: 'miners',   icon: '⛏', x: 2180, y: 1010, color: '#7a6fd0', res: 'iron',    heirs: ['Flint', 'Opal', 'Garnet', 'Stella'] },
  { id: 'crystal', name: 'Crystal Cutters', trade: 'cutters',  icon: '💎', x: 3850, y: 1420, color: '#57c8c0', res: 'crystal', heirs: ['Prism', 'Lumen', 'Vera', 'Quartz'] },
  { id: 'harbor',  name: 'Harbor Sailors',  trade: 'sailors',  icon: '⛵', x: 3750, y: 2180, color: '#3c7ea8', res: 'coins',   heirs: ['Marina', 'Finn', 'Coral', 'Tide'] },
  { id: 'steppe',  name: 'Amber Herders',   trade: 'herders',  icon: '🐑', x: 460,  y: 2920, color: '#e8a13c', res: 'wheat',   heirs: ['Amber', 'Colt', 'Sable', 'Solana'] },
];
state.familyDefs = FAMILIES; // HUD chip and both maps' pins
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
const LINEAGE_COINS = [0, 0, 50, 110, 200, 320]; // cost to raise TO that generation
function lineageGen(f) { return clamp(state.lineage.gens[f.id] || 1, 1, 5); }
function lineageTotal() { return FAMILIES.reduce((n, f) => n + lineageGen(f), 0); }
function lineageDividend(f) { // per 45s, once the second generation stands
  const n = lineageGen(f) - 1;
  return n <= 0 ? '' : f.res === 'coins' ? `+${4 * n}c` : `+${n}${RES_ICON[f.res]}`;
}
function lineageCost(f) {
  const gen = lineageGen(f);
  if (gen >= 5) return null;
  const next = gen + 1;
  const schooled = state.village.built.includes('school');
  return { next, coins: Math.round(LINEAGE_COINS[next] * (schooled ? 0.8 : 1)),
    essence: Math.max(0, next - 2), cost: { [f.res === 'coins' ? 'wheat' : f.res]: next } };
}
function lineageLabel(f) {
  const gen = lineageGen(f), c = lineageCost(f);
  const head = `🏮 ${f.name} ${f.icon} · Generation ${ROMAN[gen]} of V · lineages ${lineageTotal()}/30`;
  if (!c) return `${head} — five generations at one fire. The vale remembers.`;
  const afford = canAfford(c.cost, c.coins) && state.player.essence >= c.essence;
  return `${afford ? 'E — apprentice' : '🏮'} Generation ${ROMAN[c.next]} of the ${f.name} (${costText(c.cost, c.coins)}${c.essence ? ` + ${c.essence} essence` : ''} · dividend ${lineageDividend(f) || 'begins'}${gen >= 2 ? ' → richer' : ''}/45s · +${3 + c.next} pop · elder wisdom +${c.next} research)`;
}
function interactLineage(f) {
  const c = lineageCost(f);
  if (!c) {
    toast(`🏮 The ${f.name} stand five generations deep — ${f.heirs[3]} keeps the hearth now. Lineages ${lineageTotal()}/30 · ${state.lineage.births} children born in your days.`, 5);
    sfx('bell'); return;
  }
  if (!canAfford(c.cost, c.coins) || state.player.essence < c.essence) {
    toast(`🏮 Generation ${ROMAN[c.next]} of the ${f.name} needs ${costText(c.cost, c.coins)}${c.essence ? ` + ${c.essence} essence` : ''} — gather, trade, then come back to the hearth.`, 4.2);
    sfx('pop'); return;
  }
  payCost(c.cost, c.coins); state.player.essence -= c.essence;
  state.lineage.gens[f.id] = c.next; state.lineage.invested++;
  const heir = f.heirs[c.next - 2];
  state.village.pop += 3 + c.next;
  gainResearch(c.next); // the retiring elder teaches what the road taught them
  burst(f.x, f.y - 120, f.color, 70, 280);
  burst(f.x, f.y - 60, '#ffd873', 44, 210);
  sfx('quest'); sfx('bell');
  for (let i = 0; i < 3; i++) launchFirework(f.x + (i - 1) * 190, f.y - 280);
  gainXp(18 + c.next * 4, 'lineage');
  achieve('first-lineage', 'First Apprentice');
  if (FAMILIES.every((x) => lineageGen(x) >= 3)) achieve('lineages-3', 'Three Generations Deep');
  if (FAMILIES.every((x) => lineageGen(x) >= 5)) achieve('ancestor-of-the-vale', 'Ancestor of the Vale');
  toast(`🏮 ${heir} takes up the ${f.trade}' trade — ${f.name}, Generation ${ROMAN[c.next]}! Dividend ${lineageDividend(f)}/45s · lineages ${lineageTotal()}/30`, 6);
  const nextFam = FAMILIES.filter((x) => lineageCost(x)).sort((a, b) => lineageGen(a) - lineageGen(b))[0];
  if (nextFam) setObjective(nextFam.x, nextFam.y,
    `🏮 Raise the ${nextFam.name} to Generation ${ROMAN[lineageGen(nextFam) + 1]} at their hearth (lineages ${lineageTotal()}/30)`);
  else questObjective();
}
function updateLineages(dt) {
  if (shot) return; // screenshot poses hold still
  const L = state.lineage;
  L.dividendT += dt;
  if (L.dividendT < 45) return;
  L.dividendT = 0;
  const parts = [];
  for (const f of FAMILIES) {
    const n = lineageGen(f) - 1;
    if (n <= 0) continue;
    if (f.res === 'coins') { state.player.coins += 4 * n; state.player.earned += 4 * n; }
    else state.village.stock[f.res] = (state.village.stock[f.res] || 0) + n;
    parts.push(`${f.icon}${lineageDividend(f)}`);
  }
  if (!parts.length) return;
  const p = state.player;
  if (dist(p.x, p.y, 884, 2140) < 950 || FAMILIES.some((f) => dist(p.x, p.y, f.x, f.y) < 950))
    toast(`🏮 The generations provide: ${parts.join(' ')} — the vale feeds itself`, 3.4);
}

// Lantern Power Grid — civilization learns to harvest its own landscape.
// Five power plants wait as survey plots where the vale itself does the
// work: wind over Windmill Hill, the Singing Falls' water, steppe sun,
// crystal-deep resonance and harbor tides. Each is raised with coins,
// essence and the stock gathered in its region, and each feeds a living
// grid whose output breathes with the world — solar sleeps at night and
// sulks under rain, wind and hydro swell in storms, crystal hums louder
// after dark, tides rise and fall twice a day. Demand grows with every
// soul, building, town, railway and lunar module you add, so the grid is
// never finished: meet demand and the vale pays power dividends and
// research, electrified housing lifts the population cap, and all five
// plants make you Keeper of the Lantern Grid. Hearthfire to starport,
// the lights stay on because the landscape provides.
const PLANTS = [
  { id: 'wind',    name: 'Windmill Ridge Turbines', icon: '🌀', kind: 'wind',    region: 'Ember Vale',    x: 1680, y: 1240, mw: 18, coins: 150, essence: 2, cost: { timber: 6, iron: 4 }, color: '#7ec8e8', note: 'storms spin them faster' },
  { id: 'hydro',   name: 'Singing Falls Hydro',     icon: '💧', kind: 'hydro',   region: 'Pinewood',      x: 1450, y: 430,  mw: 22, coins: 190, essence: 3, cost: { timber: 8, iron: 4 }, color: '#4f8fc9', note: 'rain and spring melt swell the falls' },
  { id: 'solar',   name: 'Amber Steppe Solar',      icon: '☀️', kind: 'solar',   region: 'Amber Steppe',  x: 1620, y: 2720, mw: 20, coins: 210, essence: 3, cost: { iron: 5, crystal: 3 }, color: '#ffd23c', note: 'sleeps at night, blazes in summer' },
  { id: 'crystal', name: 'Crystal Resonance Plant', icon: '🔷', kind: 'crystal', region: 'Crystal Deep',  x: 4150, y: 1620, mw: 26, coins: 300, essence: 6, cost: { crystal: 6, star: 2 }, color: '#57c8c0', note: 'hums louder after dark, never sleeps' },
  { id: 'tidal',   name: 'Mist Harbor Tidal',       icon: '🌊', kind: 'tidal',   region: 'Mist Harbor',   x: 3020, y: 2680, mw: 16, coins: 170, essence: 2, cost: { timber: 5, iron: 5 }, color: '#3c7ea8', note: 'rises and falls with the tide' },
];
state.plantDefs = PLANTS; // HUD chip and both maps' pins
function plantBuilt(pl) { return state.energy.built.includes(pl.id); }
// Live output: the landscape, the hour and the season decide, not a dice roll.
function plantOutput(pl) {
  const tod = state.timeOfDay, sid = seasonOf(state.day).id, rain = state.weather === 'rain';
  let f = 1;
  if (pl.kind === 'wind') f = (rain ? 1.35 : 1) * (sid === 'winter' ? 1.15 : 1);
  else if (pl.kind === 'hydro') f = (rain ? 1.3 : 1) * (sid === 'spring' ? 1.2 : sid === 'winter' ? 0.8 : 1);
  else if (pl.kind === 'solar') {
    const sun = clamp(Math.sin((tod - 0.24) / 0.56 * Math.PI), 0, 1);
    f = Math.max(0.08, sun) * (sid === 'summer' ? 1.3 : sid === 'winter' ? 0.6 : 1) * (rain ? 0.45 : 1);
  } else if (pl.kind === 'crystal') f = (tod < 0.27 || tod > 0.82) ? 1.25 : 1;
  else if (pl.kind === 'tidal') f = 0.7 + 0.6 * Math.abs(Math.sin(tod * Math.PI * 4));
  return Math.round(pl.mw * f);
}
function gridOutput() { return PLANTS.filter(plantBuilt).reduce((n, pl) => n + plantOutput(pl), 0); }
// The HUD chip reads this live supply/demand line.
Object.defineProperty(state, 'gridLabel', { get: () => `${gridOutput()}/${gridDemand()}MW ${gridOutput() >= gridDemand() ? 'surplus' : 'shortfall'} · dividend 40s` });
// Demand: every soul, hall, town, train and moon module draws on the grid.
function gridDemand() {
  const v = state.village;
  return Math.round(12 + v.pop * 0.35 + v.built.length * 6 + v.outposts.length * 8
    + (v.railway ? 10 : 0) + state.colony.stage * 8 + state.home.stage * 3);
}
function powerLabel(pl) {
  const out = gridOutput(), dem = gridDemand();
  if (plantBuilt(pl))
    return `E — ⚡ ${pl.name} ${pl.icon} · ${plantOutput(pl)}MW now · grid ${out}/${dem}MW ${out >= dem ? '(surplus!)' : '(shortfall)'} · ${pl.note}`;
  const afford = canAfford(pl.cost, pl.coins) && state.player.essence >= pl.essence;
  return `${afford ? 'E — raise' : '⚡'} the ${pl.name} ${pl.icon} (${costText(pl.cost, pl.coins)} + ${pl.essence} essence · ${pl.mw}MW · grid ${out}/${dem}MW · ${pl.note})`;
}
function interactPlant(pl) {
  const out = gridOutput(), dem = gridDemand();
  if (plantBuilt(pl)) {
    toast(`⚡ ${pl.name} ${pl.icon} hums at ${plantOutput(pl)}MW — grid ${out}/${dem}MW across ${state.energy.built.length}/5 plants · ${Math.round(state.energy.generated)}MWh generated in your days.`, 4.5);
    sfx('bell'); return;
  }
  if (!canAfford(pl.cost, pl.coins) || state.player.essence < pl.essence) {
    toast(`⚡ The ${pl.name} needs ${costText(pl.cost, pl.coins)} + ${pl.essence} essence — gather in ${pl.region}, then raise it.`, 4.2);
    sfx('pop'); return;
  }
  payCost(pl.cost, pl.coins); state.player.essence -= pl.essence;
  state.energy.built.push(pl.id);
  state.village.pop += 6; // engineers, linesmen and their families move in
  gainResearch(3);
  burst(pl.x, pl.y - 130, pl.color, 70, 280);
  burst(pl.x, pl.y - 70, '#ffe9a8', 44, 210);
  sfx('quest'); sfx('bell');
  for (let i = 0; i < 3; i++) launchFirework(pl.x + (i - 1) * 200, pl.y - 300);
  gainXp(22, 'power');
  achieve('first-plant', 'First Light of the Grid');
  if (state.energy.built.length >= 3) achieve('grid-3', 'Three Rivers of Light');
  if (state.energy.built.length >= PLANTS.length) achieve('lantern-grid', 'Keeper of the Lantern Grid');
  const now = gridOutput();
  toast(`⚡ ${pl.name} ONLINE — grid ${now}/${gridDemand()}MW (${state.energy.built.length}/5) · +6 pop, +3 research`, 6);
  const next = PLANTS.find((x) => !plantBuilt(x));
  if (next) setObjective(next.x, next.y, `⚡ Raise the ${next.name} ${next.icon} (grid ${state.energy.built.length}/5 · ${now}/${gridDemand()}MW)`);
  else questObjective();
}
function updatePower(dt) {
  if (shot || !state.energy.built.length) return; // poses hold still
  const E = state.energy;
  E.dividendT += dt;
  if (E.dividendT < 40) return;
  E.dividendT = 0;
  const out = gridOutput(), dem = gridDemand();
  E.generated += out * 40 / 3600 * 60; // a vale-hour of light, roughly
  const coins = Math.max(2, Math.round(Math.min(out, dem) * 0.35));
  state.player.coins += coins; state.player.earned += coins;
  if (out >= dem) gainResearch(1);
  const p = state.player;
  if (dist(p.x, p.y, 884, 2140) < 950 || PLANTS.some((pl) => plantBuilt(pl) && dist(p.x, p.y, pl.x, pl.y) < 950))
    toast(`⚡ Power dividend +${coins} coins — grid ${out}/${dem}MW ${out >= dem ? '· surplus feeds research +1' : '· shortfall: raise another plant'}`, 3.4);
}

// Lantern Fleet — civilization takes to the water. The vale already had a
// boat for one; now Mist Harbor builds ships for everyone. Five hulls wait
// as keels on the lake, each bound for a farther shore: the Lantern Isle
// Run, the Pearl Shoals, the Sun Coast, Glasshaven and the Far Lantern
// Reaches. Build a ship at the Fleet Office on the pier (Q cycles hulls,
// E builds, dispatches and unloads), and she sails the great lake ellipse
// in plain sight — wake astern, lantern at the stern — before returning
// with cargo: coins, regional stock, essence and charts worth research.
// The voyage clock is alive: rain storms slow every hull, summer fair
// winds hurry them, winter ice drags, and the Harbor Lighthouse, the tidal
// power plant and a founded Harbor Town each shave the passage. Sailors
// settle with every launch, lifting the population cap. Roads, rails, sky
// and now sea — the vale trades with the whole horizon.
const FLEET_OFFICE = { x: 3523, y: 2520 };
const SHIPS = [
  { id: 'ferry', name: 'Dawn Ferry', icon: '⛵', route: 'Lantern Isle Run', dest: 'Lantern Isle', x: 3540, y: 2900, dur: 45, coins: 120, essence: 0, cost: { timber: 6 }, pay: 38, res: 'wheat', resN: 3, research: 0, ess: 0, color: '#e8843c', scale: 0.9, phase: 0.4 },
  { id: 'pearl', name: 'Pearl Runner', icon: '🦪', route: 'Pearl Shoals', dest: 'the Pearl Shoals', x: 3750, y: 2960, dur: 70, coins: 190, essence: 1, cost: { timber: 8, iron: 3 }, pay: 62, res: 'crystal', resN: 2, research: 1, ess: 0, color: '#e8a8c8', scale: 1.0, phase: 1.7 },
  { id: 'amber', name: 'Amber Trader', icon: '🌾', route: 'Sun Coast Run', dest: 'the Sun Coast', x: 4000, y: 2980, dur: 95, coins: 260, essence: 2, cost: { timber: 10, iron: 4 }, pay: 98, res: 'wheat', resN: 6, research: 1, ess: 1, color: '#d9a441', scale: 1.12, phase: 3.0 },
  { id: 'clipper', name: 'Crystal Clipper', icon: '💎', route: 'Glasshaven Crossing', dest: 'Glasshaven', x: 4200, y: 2800, dur: 125, coins: 380, essence: 4, cost: { iron: 6, crystal: 4 }, pay: 150, res: 'crystal', resN: 5, research: 3, ess: 2, color: '#57c8c0', scale: 1.24, phase: 4.4 },
  { id: 'galleon', name: 'Star Galleon', icon: '🌟', route: 'Far Lantern Reaches', dest: 'the Far Lantern Reaches', x: 4250, y: 2600, dur: 165, coins: 560, essence: 8, cost: { iron: 8, crystal: 5, star: 3 }, pay: 230, res: 'star', resN: 3, research: 5, ess: 4, color: '#7a6fd0', scale: 1.4, phase: 5.6 },
];
state.shipDefs = SHIPS; state.fleetOffice = FLEET_OFFICE; // HUD chip and both maps' pins
function shipBuilt(sh) { return state.fleet.built.includes(sh.id); }
function shipAway(sh) { return Number.isFinite(state.fleet.away[sh.id]); }
function shipReady(sh) { return state.fleet.ready.includes(sh.id); }
function selectedShip() { return SHIPS[state.fleet.idx % SHIPS.length]; }
// The passage clock: weather, season and the harbor you built decide it.
function voyageTime(sh) {
  let f = 1;
  if (state.weather === 'rain') f *= meteoStormFactor(); // storm seas slow hulls — less once the forecast network warns the captains
  const sid = seasonOf(state.day).id;
  if (sid === 'summer') f *= 0.9; else if (sid === 'winter') f *= 1.15;
  if (wonderBuilt('lighthouse')) f *= 0.8; // the great light guides them home
  f *= weaveSailFactor(); // weavers' sailcloth hurries every hull
  if (state.energy.built.includes('tidal')) f *= 0.85; // electric harbor lamps
  if (state.village.outposts.includes('harbor')) f *= 0.9; // a real port crew
  return Math.max(20, Math.round(sh.dur * f));
}
function cargoText(sh) {
  return `${sh.pay}c + ${sh.resN}${RES_ICON[sh.res]} stock`
    + (sh.research ? ` + ${sh.research}🔬` : '') + (sh.ess ? ` + ${sh.ess} essence` : '');
}
function fleetLabel() {
  const sh = selectedShip(), F = state.fleet;
  const head = `⛵ Fleet ${F.built.length}/5 · ${sh.icon} ${sh.name}`;
  if (!shipBuilt(sh)) {
    const afford = canAfford(sh.cost, sh.coins) && state.player.essence >= sh.essence;
    return `${afford ? 'E — launch' : '⚓'} ${head} (${costText(sh.cost, sh.coins)}${sh.essence ? ` + ${sh.essence} essence` : ''} · ${sh.route}, ${voyageTime(sh)}s · cargo ${cargoText(sh)}) · Q next hull`;
  }
  if (shipReady(sh)) return `E — unload ${head} 🎉 cargo from ${sh.dest}: ${cargoText(sh)} · Q next hull`;
  if (shipAway(sh)) return `${head} at sea → ${sh.dest}, home in ${Math.ceil(F.away[sh.id])}s · Q next hull`;
  return `E — dispatch ${head} → ${sh.dest} (${voyageTime(sh)}s · cargo ${cargoText(sh)}) · Q next hull`;
}
function interactFleet() {
  const sh = selectedShip(), F = state.fleet;
  if (!shipBuilt(sh)) {
    if (!canAfford(sh.cost, sh.coins) || state.player.essence < sh.essence) {
      toast(`⚓ The ${sh.name} needs ${costText(sh.cost, sh.coins)}${sh.essence ? ` + ${sh.essence} essence` : ''} — gather timber and iron, then launch her.`, 4.2);
      sfx('pop'); return;
    }
    payCost(sh.cost, sh.coins); state.player.essence -= sh.essence;
    F.built.push(sh.id);
    state.village.pop += 4; // captain, crew and their families settle at the harbor
    burst(sh.x, sh.y - 90, sh.color, 70, 280);
    burst(sh.x, sh.y - 40, '#b8e8ff', 44, 210);
    sfx('quest'); sfx('bell');
    for (let i = 0; i < 3; i++) launchFirework(sh.x + (i - 1) * 220, sh.y - 320);
    gainXp(22, 'fleet');
    achieve('first-ship', 'First Sail of the Fleet');
    if (F.built.length >= 3) achieve('fleet-3', 'Three Sails on the Lake');
    if (F.built.length >= SHIPS.length) achieve('lantern-armada', 'Admiral of the Lantern Armada');
    toast(`⛵ ${sh.name} LAUNCHED (${F.built.length}/5) — +4 pop · E again to dispatch her to ${sh.dest}, Q for the next hull`, 6);
    setObjective(FLEET_OFFICE.x, FLEET_OFFICE.y, `⛵ Dispatch the ${sh.name} ${sh.icon} → ${sh.dest} (fleet ${F.built.length}/5)`);
    return;
  }
  if (shipReady(sh)) {
    F.ready = F.ready.filter((id) => id !== sh.id);
    const coins = Math.round(sh.pay * seasonOf(state.day).trade);
    state.player.coins += coins; state.player.earned += coins;
    state.village.stock[sh.res] = (state.village.stock[sh.res] || 0) + sh.resN;
    if (sh.research) gainResearch(sh.research);
    if (sh.ess) state.player.essence += sh.ess;
    F.voyages++; F.earned += coins;
    burst(FLEET_OFFICE.x, FLEET_OFFICE.y - 80, '#ffd873', 52, 240);
    sfx('quest'); sfx('bell'); gainXp(14, 'fleet');
    achieve('first-voyage', 'Home from the Horizon');
    if (F.voyages >= 10) achieve('fleet-10', 'Ten Voyages Home');
    if (F.voyages >= 25) achieve('fleet-25', 'The Vale Trades with the World');
    toast(`🎉 ${sh.name} home from ${sh.dest}! +${coins}c +${sh.resN}${RES_ICON[sh.res]} stock${sh.research ? ` +${sh.research}🔬` : ''}${sh.ess ? ` +${sh.ess} essence` : ''} · voyages ${F.voyages} · E to sail again`, 6);
    return;
  }
  if (shipAway(sh)) {
    toast(`⛵ ${sh.name} is at sea → ${sh.dest}, home in ${Math.ceil(F.away[sh.id])}s${state.weather === 'rain' ? ' — storm seas slow her' : ''}. Q for another hull.`, 3.6);
    sfx('pop'); return;
  }
  F.away[sh.id] = voyageTime(sh);
  sfx('bell'); sfx('pop');
  burst(sh.x, sh.y - 60, '#b8e8ff', 36, 200);
  toast(`⛵ ${sh.name} sails for ${sh.dest} — home in ${F.away[sh.id]}s with ${cargoText(sh)}. Fair winds!`, 5);
  questObjective();
}
function updateFleet(dt) {
  if (shot || !state.fleet.built.length) return; // poses hold still
  const F = state.fleet;
  for (const sh of SHIPS) {
    if (!shipAway(sh)) continue;
    F.away[sh.id] -= dt;
    if (F.away[sh.id] > 0) continue;
    delete F.away[sh.id];
    if (!F.ready.includes(sh.id)) F.ready.push(sh.id);
    for (let i = 0; i < 2; i++) launchFirework(sh.x + (i ? 160 : -160), sh.y - 300);
    sfx('bell');
    toast(`⛵ ${sh.name} is home from ${sh.dest} — cargo waiting at the Fleet Office, Mist Harbor!`, 5.5);
    setObjective(FLEET_OFFICE.x, FLEET_OFFICE.y, `⛵ Unload the ${sh.name} ${sh.icon} at the Fleet Office (cargo ${cargoText(sh)})`);
  }
}
// Where a hull rides right now: at anchor, or sailing the great lake
// ellipse (every point of it open water — the audit proves it).
function shipPos(sh) {
  if (shipAway(sh)) {
    const prog = clamp(1 - state.fleet.away[sh.id] / voyageTime(sh), 0, 1);
    const a = sh.phase + prog * Math.PI * 2;
    return { x: 3791 + Math.cos(a) * 500, y: 2686 + Math.sin(a) * 320, facing: -Math.sin(a) >= 0 ? 1 : -1, sailing: true };
  }
  return { x: sh.x, y: sh.y, facing: 1, sailing: false };
}

// Festivals of the Vale — civilization celebrates itself. Seven regional
// festivals keep a seven-day calendar: every day one region raises its
// bunting, lantern strings, stalls and stage, and the vale gathers there
// to dance. Walk the ground to light its five festival lanterns and the
// finale pays coins, research and a surge of Vale Morale; bring the
// region's own stock for the feast and hearts and spirits mend together.
// Morale is a living meter, not a trophy: it decays by the hour and bends
// village trade, population growth and research while it lasts — a vale
// that celebrates together trades, grows and learns faster. Seasons bend
// the purse, founded towns swell the crowd, and after dark the lantern
// strings glow and fireworks answer the music.
const FESTIVALS = [
  { id: 'ember',   name: 'Ember Hearth Festival',    icon: '🔥', region: 'Ember Vale',      x: 1750, y: 2250, color: '#e8843c', res: 'wheat',   feast: 3, pay: 55, research: 1, note: 'ember-bread and hearth songs' },
  { id: 'pine',    name: 'Pinewood Ribbon Festival', icon: '🌲', region: 'Pinewood',        x: 1150, y: 1150, color: '#4fae62', res: 'timber',  feast: 3, pay: 50, research: 1, note: 'wish-ribbons on every pine' },
  { id: 'heights', name: 'Star-Chart Festival',      icon: '🔭', region: 'Starfall Heights',x: 2620, y: 980,  color: '#7a6fd0', res: 'iron',    feast: 2, pay: 65, research: 2, note: 'charts read under open sky' },
  { id: 'crystal', name: 'Crystal Resonance Fair',   icon: '💎', region: 'Crystal Deep',    x: 3980, y: 980,  color: '#57c8c0', res: 'crystal', feast: 2, pay: 70, research: 2, note: 'the cave hums in B-flat' },
  { id: 'grove',   name: 'World Tree Root Festival', icon: '🌳', region: 'World Tree Grove',x: 3080, y: 1680, color: '#6fc36a', res: 'wheat',   feast: 3, pay: 60, research: 1, note: 'eighty years of shade, one dance' },
  { id: 'harbor',  name: 'Mist Harbor Tide Festival',icon: '⚓', region: 'Mist Harbor',     x: 3650, y: 2050, color: '#3c7ea8', res: 'wheat',   feast: 3, pay: 65, research: 1, note: 'lanterns launched on the tide' },
  { id: 'steppe',  name: 'Amber Sun Festival',       icon: '☀️', region: 'Amber Steppe',    x: 380,  y: 2620, color: '#e8a13c', res: 'wheat',   feast: 4, pay: 60, research: 1, note: 'sheep, sun and old stones' },
];
state.festivalDefs = FESTIVALS; // HUD chip and both maps' pins
function festivalOf(day) { return FESTIVALS[(((day - 1) % FESTIVALS.length) + FESTIVALS.length) % FESTIVALS.length]; }
function todayFestival() { return festivalOf(state.day); }
function festivalLanterns(f) {
  return [0, 1, 2, 3, 4].map((i) => {
    const a = i / 5 * Math.PI * 2 - Math.PI / 2;
    return { x: f.x + Math.cos(a) * 150, y: f.y + Math.sin(a) * 105 };
  });
}
function festivalLitCount() { return state.festival.litDay === state.day ? state.festival.lit.length : 0; }
function moraleMult() { return 1 + state.festival.morale / 200; } // up to +50% trade
function festivalLabel(f) {
  const F = state.festival, today = todayFestival();
  if (f.id !== today.id) {
    const inDays = (FESTIVALS.indexOf(f) - FESTIVALS.indexOf(today) + FESTIVALS.length) % FESTIVALS.length;
    return `🎪 ${f.name} ${f.icon} — its day comes in ${inDays} day${inDays > 1 ? 's' : ''} · today: ${today.name} in ${today.region} · morale ${Math.round(F.morale)}`;
  }
  if (F.doneDay === state.day && F.feastDay === state.day)
    return `🎪 ${f.name} ${f.icon} — lanterns lit, feast shared · morale ${Math.round(F.morale)} · tomorrow: ${festivalOf(state.day + 1).name}`;
  if (F.feastDay === state.day)
    return `🎪 ${f.name} ${f.icon} — feast shared · light the lanterns ${festivalLitCount()}/5 (walk to each) · morale ${Math.round(F.morale)}`;
  const afford = (state.village.stock[f.res] || 0) >= f.feast;
  return `${afford ? 'E — feast at' : '🎪'} the ${f.name} ${f.icon} (${f.feast}${RES_ICON[f.res]} stock · heal + morale · lanterns ${festivalLitCount()}/5, walk to light)`;
}
function interactFestival(f) {
  const F = state.festival, today = todayFestival();
  if (f.id !== today.id) {
    toast(festivalLabel(f), 4.2); sfx('pop');
    setObjective(today.x, today.y, `🎪 Today: ${today.name} ${today.icon} in ${today.region} — light 5 lanterns, share the feast`);
    return;
  }
  if (F.feastDay === state.day) {
    toast(`🎪 The ${f.name} feast is shared — ${F.doneDay === state.day ? 'the finale already lit the sky' : `light the lanterns ${festivalLitCount()}/5 by walking to each`}. Morale ${Math.round(F.morale)}.`, 4);
    sfx('pop'); return;
  }
  if ((state.village.stock[f.res] || 0) < f.feast) {
    toast(`🎪 The ${f.name} feast needs ${f.feast}${RES_ICON[f.res]} stock — gather ${f.res} across the vale, or just light the lanterns ${festivalLitCount()}/5.`, 4.4);
    sfx('pop'); return;
  }
  state.village.stock[f.res] -= f.feast;
  F.feastDay = state.day;
  state.player.hp = state.player.maxHp;
  F.morale = clamp(F.morale + 12, 0, 100);
  burst(f.x, f.y - 70, f.color, 44, 220);
  burst(f.x, f.y - 40, '#ffd873', 30, 170);
  sfx('quest'); sfx('bell'); gainXp(12, 'festival');
  achieve('first-feast', 'First Festival Feast');
  toast(`🎪 Feast at the ${f.name}! Hearts mended, morale ${Math.round(F.morale)} — ${f.note}. Light the lanterns ${festivalLitCount()}/5 for the finale.`, 5.5);
}
function festivalFinale(f) {
  const F = state.festival;
  F.doneDay = state.day; F.finales++;
  if (!F.celebrated.includes(f.id)) F.celebrated.push(f.id);
  const coins = Math.round(f.pay * seasonOf(state.day).trade * (1 + state.village.outposts.length * 0.15));
  state.player.coins += coins; state.player.earned += coins;
  gainResearch(f.research);
  F.morale = clamp(F.morale + 25, 0, 100);
  for (let i = 0; i < 5; i++) launchFirework(f.x + (i - 2) * 190, f.y - 260);
  burst(f.x, f.y - 90, '#ffd873', 70, 280);
  sfx('quest'); sfx('bell'); gainXp(20, 'festival');
  achieve('first-festival', 'Lanterns Over the Festival');
  if (F.celebrated.length >= 3) achieve('festival-3', 'Three Regions Dancing');
  if (F.celebrated.length >= FESTIVALS.length) achieve('festival-all', 'Keeper of the Seven Festivals');
  if (F.morale >= 80) achieve('morale-80', 'The Vale in Full Song');
  toast(`🎪 ${f.name.toUpperCase()} FINALE! +${coins}c +${f.research}🔬 · morale ${Math.round(F.morale)} (trade +${Math.round((moraleMult() - 1) * 100)}%) · festivals ${F.celebrated.length}/7 · tomorrow: ${festivalOf(state.day + 1).name}`, 6.5);
}
function updateFestival(dt) {
  const F = state.festival, f = todayFestival(), p = state.player;
  if (!shot) F.morale = clamp(F.morale - dt * 0.08 * kilnMoraleFactor() * innMoraleFactor() * dyeMoraleFactor(), 0, 100); // spirits cool by the hour; kiln jars and warm inn beds keep the feast
  // Light today's lanterns by walking to each — the ground itself is the game.
  if (F.doneDay !== state.day && !state.balloon.boarded && !state.dive.active) {
    if (F.litDay !== state.day) { F.litDay = state.day; F.lit = []; }
    festivalLanterns(f).forEach((l, i) => {
      if (F.lit.includes(i) || dist(p.x, p.y, l.x, l.y) > 74) return;
      F.lit.push(i);
      F.morale = clamp(F.morale + 3, 0, 100);
      burst(l.x, l.y - 46, '#ffd873', 26, 150);
      sfx('lantern');
      if (F.lit.length >= 5) festivalFinale(f);
      else toast(`🏮 Festival lantern lit (${F.lit.length}/5) at the ${f.name} — morale ${Math.round(F.morale)}`, 3);
    });
  }
  // After dark the festival answers the night sky.
  if (!shot && isNight() && dist(p.x, p.y, f.x, f.y) < 900) {
    F.fireT -= dt;
    if (F.fireT <= 0) { F.fireT = 7 + rng() * 6; launchFirework(f.x + (rng() - 0.5) * 520, f.y - 240); }
  }
}

// Lantern Post — civilization writes to itself. Seven post houses, one
// per region, each with a pigeon loft, a red post box and its own stamp:
// take a sealed letter at any counter and the golden road points at the
// office that waits for it, clear across the vale by foot, cart, boat,
// balloon, horse or rail. The purse grows with the miles, a swift run
// beats the par clock for half again, and the first delivery to each
// office inks its stamp into your album — seven stamps make you
// Postmaster of the Vale. Letters bend the living vale back: every
// delivery lifts Vale Morale (families hearing from their own), swift
// and first-stamp runs pay research, stamped offices house their
// postmasters in the population cap, and carrier pigeons cross the sky
// between lofts all day whether you carry a letter or not.
const POST_OFFICES = [
  { id: 'ember',   name: 'Ember Post House',    region: 'Ember Vale',       x: 1520, y: 1980, color: '#e8843c', stamp: 'Ember Hearth',  note: 'bread recipes and birth news' },
  { id: 'pine',    name: 'Pinewood Post',       region: 'Pinewood',         x: 420,  y: 760,  color: '#4fae62', stamp: 'Wish Ribbon',   note: 'ribbons pressed flat in envelopes' },
  { id: 'heights', name: 'Starfall Post',       region: 'Starfall Heights', x: 2150, y: 620,  color: '#7a6fd0', stamp: 'Star Chart',    note: 'charts folded to pigeon size' },
  { id: 'crystal', name: 'Crystal Post',        region: 'Crystal Deep',     x: 4200, y: 1050, color: '#57c8c0', stamp: 'Humming Crystal', note: 'letters that hum in B-flat' },
  { id: 'grove',   name: 'World Tree Post',     region: 'World Tree Grove', x: 2450, y: 1450, color: '#6fc36a', stamp: 'Root & Leaf',   note: 'eighty years of family trees' },
  { id: 'harbor',  name: 'Mist Harbor Post',    region: 'Mist Harbor',      x: 3300, y: 1980, color: '#3c7ea8', stamp: 'Tide Lantern',  note: 'sailors writing home' },
  { id: 'steppe',  name: 'Amber Post',          region: 'Amber Steppe',     x: 240,  y: 2520, color: '#e8a13c', stamp: 'Sun Stone',     note: 'sheep counts and wedding dates' },
];
state.postDefs = POST_OFFICES; // HUD ledger row and both maps' pins
// Post yards are swept clear: no tree may swallow a post house or its loft.
nature.trees = nature.trees.filter((t) => POST_OFFICES.every((o) => dist(t.x, t.y, o.x, o.y) > 170));
const pigeons = []; // carrier birds on the wing between lofts
function postById(id) { return POST_OFFICES.find((o) => o.id === id); }
function postDestFor(office) {
  // The counter always has a letter for somewhere far: rotate by the
  // deliveries already made so the road keeps crossing the whole vale.
  const i = POST_OFFICES.indexOf(office);
  return POST_OFFICES[(i + 3 + (state.post.delivered % 3)) % POST_OFFICES.length]; // offsets 3-5: never home, always far
}
function postPay(from, to) { return Math.round(18 + dist(from.x, from.y, to.x, to.y) / 55); }
function postPar(from, to) { return Math.round(dist(from.x, from.y, to.x, to.y) / 240); }
function postLabel(office) {
  const P = state.post;
  if (P.carrying && P.carrying.to === office.id)
    return `E — deliver the sealed letter 📮 to ${office.name} (${P.carrying.pay}c${P.carrying.t <= P.carrying.par ? ' · SWIFT bonus!' : ''} · stamp: ${office.stamp})`;
  if (P.carrying) {
    const to = postById(P.carrying.to);
    return `📮 ${office.name} — your letter is for ${to.name} in ${to.region} (${Math.round(dist(state.player.x, state.player.y, to.x, to.y) / 10)}m · par ${P.carrying.par}s, ${Math.floor(P.carrying.t)}s gone)`;
  }
  const to = postDestFor(office);
  return `E — take a letter 📮 at ${office.name} for ${to.name}, ${to.region} (${postPay(office, to)}c · par ${postPar(office, to)}s · stamps ${P.stamps.length}/7)`;
}
function interactPost(office) {
  const P = state.post, p = state.player;
  if (P.carrying && P.carrying.to !== office.id) {
    const to = postById(P.carrying.to);
    toast(postLabel(office), 4.2); sfx('pop');
    setObjective(to.x, to.y, `📮 Deliver the sealed letter to ${to.name} in ${to.region} (${P.carrying.pay}c · par ${P.carrying.par}s)`);
    return;
  }
  if (P.carrying) { // delivery: the vale hears from its own
    const from = postById(P.carrying.from), swift = P.carrying.t <= P.carrying.par;
    let coins = Math.round(P.carrying.pay * (swift ? 1.5 : 1) * (1 + state.festival.morale / 400));
    const newStamp = !P.stamps.includes(office.id);
    if (newStamp) P.stamps.push(office.id);
    P.delivered++; P.earned += coins; P.best = Math.max(P.best, coins);
    P.streak = swift ? P.streak + 1 : 0;
    P.carrying = null;
    p.coins += coins; p.earned += coins;
    state.festival.morale = clamp(state.festival.morale + 4, 0, 100);
    const research = (swift ? 1 : 0) + (newStamp ? 1 : 0);
    if (research) gainResearch(research);
    for (let i = 0; i < 3; i++) launchPigeon(office, POST_OFFICES[(POST_OFFICES.indexOf(office) + 2 + i * 2) % POST_OFFICES.length]);
    burst(office.x, office.y - 90, office.color, 46, 220);
    burst(office.x, office.y - 60, '#fff6e0', 30, 170);
    sfx('quest'); sfx('bell'); gainXp(14, 'post');
    achieve('first-letter', 'The Post Rides Out');
    if (swift) achieve('swift-post', 'Swift as a Pigeon');
    if (P.delivered >= 10) achieve('post-10', 'Ten Letters Home');
    if (P.stamps.length >= POST_OFFICES.length) {
      p.coins += 150; p.earned += 150; P.earned += 150;
      achieve('postmaster', 'Postmaster of the Vale');
    }
    toast(`📮 Letter delivered to ${office.name}! +${coins}c${swift ? ' (SWIFT)' : ''}${research ? ` +${research}🔬` : ''}${newStamp ? ` · new stamp: ${office.stamp} (${P.stamps.length}/7)` : ''} · morale ${Math.round(state.festival.morale)} · ${office.note}`, 6);
    questObjective();
    return;
  }
  const to = postDestFor(office);
  P.carrying = { from: office.id, to: to.id, pay: postPay(office, to), par: postPar(office, to), t: 0 };
  launchPigeon(office, to);
  burst(office.x, office.y - 80, '#fff6e0', 30, 160);
  sfx('pop'); sfx('lantern');
  setObjective(to.x, to.y, `📮 Deliver the sealed letter to ${to.name} in ${to.region} (${P.carrying.pay}c · par ${P.carrying.par}s for SWIFT)`);
  toast(`📮 Sealed letter taken at ${office.name} — for ${to.name} in ${to.region}, ${Math.round(dist(office.x, office.y, to.x, to.y) / 10)}m by road, water or sky. Beat ${P.carrying.par}s for the swift purse!`, 5.5);
}
function launchPigeon(from, to) {
  if (!from || !to || from.id === to.id || pigeons.length >= 7) return;
  pigeons.push({ from, to, t: 0, dur: Math.max(9, dist(from.x, from.y, to.x, to.y) / 150), phase: rng() * 9 });
}
function updatePost(dt) {
  const P = state.post;
  if (P.carrying && !shot) P.carrying.t += dt;
  // The lofts keep their own timetable: a bird crosses the vale every
  // few seconds, letter on its leg, rain or shine.
  P.pigeonT -= dt;
  if (P.pigeonT <= 0) {
    P.pigeonT = 5 + rng() * 6;
    const a = POST_OFFICES[Math.floor(rng() * POST_OFFICES.length)];
    launchPigeon(a, POST_OFFICES[(POST_OFFICES.indexOf(a) + 1 + Math.floor(rng() * 6)) % POST_OFFICES.length]);
  }
  for (let i = pigeons.length - 1; i >= 0; i--) {
    pigeons[i].t += dt;
    if (pigeons[i].t >= pigeons[i].dur) pigeons.splice(i, 1);
  }
}
function pigeonPos(b) {
  const t = clamp(b.t / b.dur, 0, 1);
  return { x: lerp(b.from.x, b.to.x, t), y: lerp(b.from.y, b.to.y, t) - Math.sin(t * Math.PI) * 190 - 120,
    facing: b.to.x >= b.from.x ? 1 : -1, t };
}

// Vale Exchange — regional markets and the merchant road. Six market
// stalls, one per region, each selling its home good cheap and craving
// another dear: Ember grain, Pinewood timber, Heights iron, Crystal
// Deep crystal, Harbor fish, Steppe grain. Prices drift every day and
// bend with the seasons (winter grain is dear, summer fish is cheap),
// so the vale's economy is a living map: buy where a good is born, haul
// it by cart, boat, balloon, horse or rail, and sell where it is wanted.
// Your cargo wagon grows with the civilization you built — founded towns
// and the railway widen it — and every sale feeds a cut back into the
// village stockpile. Gathering built the village; trade makes it rich.
const GOODS = [
  { id: 'grain',   name: 'Ember Grain',    icon: '🌾', base: 7,  res: 'wheat' },
  { id: 'timber',  name: 'Pine Timber',    icon: '🪵', base: 10, res: 'timber' },
  { id: 'iron',    name: 'Heights Iron',   icon: '⛏', base: 16, res: 'iron' },
  { id: 'crystal', name: 'Deep Crystal',   icon: '💎', base: 24, res: 'crystal' },
  { id: 'fish',    name: 'Harbor Fish',    icon: '🐟', base: 12, res: '' },
];
const MARKETS = [
  { id: 'ember',    name: 'Ember Exchange',    x: 700,  y: 2380, color: '#e8843c', sells: 'grain',   wants: 'iron' },
  { id: 'pinewood', name: 'Pinewood Market',   x: 820,  y: 920,  color: '#4fae62', sells: 'timber',  wants: 'grain' },
  { id: 'heights',  name: 'Heights Exchange',  x: 2550, y: 620,  color: '#7a6fd0', sells: 'iron',    wants: 'fish' },
  { id: 'crystal',  name: 'Crystal Exchange',  x: 3580, y: 1240, color: '#57c8c0', sells: 'crystal', wants: 'grain' },
  { id: 'harbor',   name: 'Harbor Exchange',   x: 3380, y: 2360, color: '#3c7ea8', sells: 'fish',    wants: 'timber' },
  { id: 'steppe',   name: 'Amber Market',      x: 760,  y: 3020, color: '#e8a13c', sells: 'grain',   wants: 'crystal' },
];
state.marketDefs = MARKETS; state.goodDefs = GOODS; // HUD pins and cargo card
function goodById(id) { return GOODS.find((g) => g.id === id); }
function marketPrice(m, g) {
  let mult = m.sells === g.id ? 0.55 : m.wants === g.id ? 1.85 : 1;
  const mi = MARKETS.indexOf(m), gi = GOODS.indexOf(g);
  mult *= 1 + 0.2 * Math.sin(state.day * 12.9898 + mi * 78.233 + gi * 37.719); // daily drift
  const sid = seasonOf(state.day).id;
  if (g.id === 'grain') mult *= sid === 'winter' ? 1.35 : sid === 'autumn' ? 0.8 : 1;
  if (g.id === 'fish') mult *= sid === 'summer' ? 0.85 : sid === 'winter' ? 1.2 : 1;
  if (g.id === 'timber' && sid === 'winter') mult *= 1.15;
  return Math.max(2, Math.round(g.base * mult));
}
function cargoCount() { return GOODS.reduce((n, g) => n + (state.market.cargo[g.id] || 0), 0); }
function cargoCap() { return 12 + 4 * state.village.outposts.length + (state.village.railway ? 8 : 0) + state.tan.built.length * 2 // leather packs and saddlebags
  + Math.max(0, lineageGen(FAMILIES.find((f) => f.id === 'harbor')) - 1); } // Harbor sailors widen the wagon
function bestMarketFor(g, excludeId) {
  let best = null, bestPrice = -1;
  for (const m of MARKETS) {
    if (m.id === excludeId) continue;
    const pr = marketPrice(m, g);
    if (pr > bestPrice) { bestPrice = pr; best = m; }
  }
  return { market: best, price: bestPrice };
}
function marketLabel(m) {
  const g = GOODS[state.market.idx % GOODS.length];
  const price = marketPrice(m, g), held = state.market.cargo[g.id] || 0;
  const sells = goodById(m.sells), wants = goodById(m.wants);
  const head = `⚖ ${m.name} (sells ${sells.icon} cheap · craves ${wants.icon})`;
  if (held > 0) {
    const revenue = held * price, profit = revenue - (state.market.cost[g.id] || 0);
    return `E — sell ${held}× ${g.icon} ${g.name} @ ${price}c = ${revenue}c (${profit >= 0 ? '+' : ''}${profit}c profit) · Q next good · cargo ${cargoCount()}/${cargoCap()}`;
  }
  const n = Math.min(cargoCap() - cargoCount(), Math.floor(state.player.coins / price));
  const best = bestMarketFor(g, m.id);
  return n > 0
    ? `E — buy ${n}× ${g.icon} ${g.name} @ ${price}c = ${n * price}c (${head} · best sale ${best.price}c at ${best.market.name}) · Q next good · cargo ${cargoCount()}/${cargoCap()}`
    : `${head} — ${g.icon} ${g.name} @ ${price}c · ${cargoCount() >= cargoCap() ? 'cargo full, sell somewhere dear' : 'not enough coins'} · Q next good`;
}
function tradeAtMarket(m) {
  const p = state.player, mk = state.market;
  const g = GOODS[mk.idx % GOODS.length], price = marketPrice(m, g);
  const held = mk.cargo[g.id] || 0;
  if (held > 0) { // sell the whole load of the selected good
    const revenue = held * price, profit = revenue - (mk.cost[g.id] || 0);
    p.coins += revenue; if (profit > 0) p.earned += profit;
    mk.cargo[g.id] = 0; mk.cost[g.id] = 0; mk.trades++; mk.profit += profit;
    mk.best = Math.max(mk.best, profit);
    let stockNote = '';
    if (g.res && held >= 4) {
      const cut = Math.floor(held / 4);
      state.village.stock[g.res] = (state.village.stock[g.res] || 0) + cut;
      stockNote = ` · +${cut}${RES_ICON[g.res]} village stock`;
    }
    sfx('coin'); burst(m.x, m.y - 90, '#ffd23c', 42, 220);
    gainXp(6 + Math.max(0, Math.floor(profit / 12)), 'trade');
    toast(`⚖ Sold ${held}× ${g.icon} at ${m.name} for ${revenue}c (${profit >= 0 ? '+' : ''}${profit}c profit${stockNote}) · lifetime trade profit ${mk.profit}c`, 5.5);
    if (profit > 0) achieve('first-profit', 'Shrewd Merchant');
    if (mk.profit >= 300) achieve('merchant-prince', 'Merchant Prince of the Vale');
    questObjective();
    return;
  }
  const n = Math.min(cargoCap() - cargoCount(), Math.floor(p.coins / price));
  if (n <= 0) {
    toast(cargoCount() >= cargoCap()
      ? `⚖ Cargo full (${cargoCount()}/${cargoCap()}) — haul it where it is craved and sell`
      : `⚖ ${g.icon} ${g.name} costs ${price}c here — earn coins, or Q for a cheaper good`, 3.6);
    sfx('pop'); return;
  }
  p.coins -= n * price;
  mk.cargo[g.id] = held + n; mk.cost[g.id] = (mk.cost[g.id] || 0) + n * price; mk.trades++;
  const best = bestMarketFor(g, m.id);
  sfx('coin'); burst(m.x, m.y - 90, m.color, 36, 200);
  setObjective(best.market.x, best.market.y,
    `⚖ Haul ${mk.cargo[g.id]}× ${g.icon} ${g.name} to ${best.market.name} — sells @ ${best.price}c (bought @ ${price}c)`);
  toast(`⚖ Bought ${n}× ${g.icon} ${g.name} @ ${price}c — ${best.market.name} pays ${best.price}c. The golden road knows the way!`, 5);
}

// Lantern Homestead: the bearer finally has an address. A meadow plot
// south-east of Ember Village grows through four stages — cottage, hearth
// house, manor, starlight estate — paid in coins, essence and the stock
// gathered across the vale. Resting at home heals and leaves you Rested
// (+12% XP, +8% foot speed); the garden feeds the stockpile, the trophy
// hall shows your relics and sky lanterns, tenants pay rent into the trade
// cycle and every stage houses more souls. Civilization, but personal.
const HOMESTEAD = { x: 1780, y: 2620 };
const HOME_STAGES = [
  { name: 'Lantern Cottage', icon: '🛖', coins: 60, essence: 0, cost: { timber: 4 }, w: 150, roof: '#b84a3c',
    perk: 'rest heals and leaves you Rested (+12% XP, +8% speed)' },
  { name: 'Hearth House', icon: '🏠', coins: 140, essence: 1, cost: { timber: 4, iron: 3, wheat: 4 }, w: 192, roof: '#2e7f7a',
    perk: 'the garden grows wheat stock, Rested lasts longer' },
  { name: 'Lantern Manor', icon: '🏡', coins: 280, essence: 3, cost: { crystal: 5, iron: 3 }, w: 234, roof: '#7a4a8a',
    perk: 'trophy hall of relics and sky lanterns, tenants pay rent' },
  { name: 'Starlight Estate', icon: '🏰', coins: 480, essence: 6, cost: { star: 3, crystal: 4 }, w: 282, roof: '#2c4a7a',
    perk: 'a star spire beams over the vale, the garden turns to research' },
];
state.homestead = HOMESTEAD; state.homeStages = HOME_STAGES; // HUD chip + map pins
function homeNext() { return HOME_STAGES[state.home.stage] || null; }
function homeAffordable(n) { return n && canAfford(n.cost, n.coins) && state.player.essence >= n.essence; }
function homeLabel() {
  const st = state.home.stage, n = homeNext();
  if (n && homeAffordable(n))
    return `E — ${st ? 'raise your home to' : 'build your'} ${n.icon} ${n.name} (${costText(n.cost, n.coins)}${n.essence ? ` + ${n.essence} essence` : ''} · ${n.perk})`;
  if (!st) return `🏠 Homestead plot — your ${n.icon} ${n.name} needs ${costText(n.cost, n.coins)} · gather timber across the vale`;
  const cur = HOME_STAGES[st - 1];
  return `E — rest at your ${cur.icon} ${cur.name} (heal + Rested ${60 + st * 30}s)${n ? ` · next ${n.icon} ${n.name}: ${costText(n.cost, n.coins)}${n.essence ? ` + ${n.essence} essence` : ''}` : ' · the estate is complete'}`;
}
function interactHome() {
  const p = state.player, n = homeNext();
  if (n && homeAffordable(n)) {
    payCost(n.cost, n.coins); p.essence -= n.essence;
    state.home.stage++;
    burst(HOMESTEAD.x, HOMESTEAD.y - 110, '#ffd873', 80, 300);
    burst(HOMESTEAD.x, HOMESTEAD.y - 60, n.roof, 44, 220);
    sfx('quest'); sfx('bell');
    for (let i = 0; i < 6; i++) launchFirework(HOMESTEAD.x + (i - 2.5) * 170, HOMESTEAD.y - 260);
    gainXp(30, 'homestead');
    achieve('first-home', 'A Lantern of One\u2019s Own');
    if (state.home.stage >= HOME_STAGES.length) achieve('starlight-estate', 'Lord of the Starlight Estate');
    toast(`${n.icon} ${n.name} stands (${state.home.stage}/4)! ${n.perk}. E here to rest.`, 6);
    return;
  }
  if (!state.home.stage) {
    toast(`🏠 Your homestead plot: the ${n.icon} ${n.name} needs ${costText(n.cost, n.coins)} — gather timber from the nodes, then come home.`, 4.2);
    sfx('pop'); return;
  }
  const cur = HOME_STAGES[state.home.stage - 1];
  p.hp = p.maxHp; state.home.rests++;
  state.home.restedT = 60 + state.home.stage * 30;
  sfx('bell'); burst(HOMESTEAD.x, HOMESTEAD.y - 80, '#ffd8a8', 40, 170);
  gainXp(4, 'rest');
  if (state.home.rests >= 5) achieve('home-sweet', 'Home Sweet Home');
  toast(`${cur.icon} You rest at your ${cur.name}. Hearts restored — Rested ${state.home.restedT}s (+12% XP, +8% speed).`, 4.2);
}
function updateHome(dt) {
  if (shot) return; // screenshot poses hold still
  const h = state.home;
  if (h.restedT > 0) h.restedT = Math.max(0, h.restedT - dt);
  if (h.stage < 2) return;
  h.gardenT += dt;
  if (h.gardenT < 45) return;
  h.gardenT = 0;
  const wheat = h.stage - 1;
  state.village.stock.wheat = (state.village.stock.wheat || 0) + wheat;
  let extra = '';
  if (h.stage >= 3) { state.village.stock.crystal = (state.village.stock.crystal || 0) + 1; extra = ', +1💎'; }
  if (h.stage >= 4) { gainResearch(1); extra += ', +1 research'; }
  if (dist(state.player.x, state.player.y, HOMESTEAD.x, HOMESTEAD.y) < 1150)
    toast(`🌻 Homestead garden gathered: +${wheat}🌾 stock${extra} — home feeds the vale.`, 3.4);
}
// Lantern Starport & the Lunar Colony: the rocket was not the end of the
// story. On the snowy heights west of the observatory a starport plot waits;
// every Star Rocket launch can carry one colony module to the moon, funded
// here with coins, essence and the stock gathered across the vale. Five
// modules — habitat dome, greenhouse, solar farm, far-side observatory and
// at last the Moon Lantern City — and the colony pays the vale back: supply
// drops of coins, wheat, research and essence, colonists swelling the
// population cap, and lunar exports in the trade cycle. Stone age to a
// second home among the stars, one launch at a time.
const STARPORT = { x: 2720, y: 430 };
const COLONY_MODULES = [
  { name: 'Habitat Dome', icon: '🛖', coins: 200, essence: 4, launches: 1, cost: { iron: 4, crystal: 2 },
    perk: 'the first colonists light a lantern on the moon (+12 pop cap, supply drops begin)' },
  { name: 'Lunar Greenhouse', icon: '🌱', coins: 260, essence: 5, launches: 2, cost: { wheat: 6, crystal: 3 },
    perk: 'moon-grown wheat rides every supply drop (+2🌾, +12 pop cap)' },
  { name: 'Solar Lantern Farm', icon: '☀️', coins: 320, essence: 6, launches: 3, cost: { iron: 6, crystal: 4 },
    perk: 'lunar power exports join the trade cycle (+9c trade, +1 research per drop)' },
  { name: 'Far-Side Observatory', icon: '🔭', coins: 400, essence: 8, launches: 4, cost: { star: 3, crystal: 5 },
    perk: 'the far side charts what the vale cannot see (+2 research per drop)' },
  { name: 'Moon Lantern City', icon: '🌕', coins: 550, essence: 12, launches: 5, cost: { star: 5, crystal: 6 },
    perk: 'a city of lanterns on the moon — essence samples in every supply drop' },
];
state.starport = STARPORT; state.colonyModules = COLONY_MODULES; // HUD chip + map pins
function colonyNext() { return COLONY_MODULES[state.colony.stage] || null; }
function colonyReady(n) {
  return n && state.village.built.includes('rocket') && state.village.launches >= n.launches
    && canAfford(n.cost, n.coins) && state.player.essence >= n.essence;
}
function colonyLabel() {
  const st = state.colony.stage, n = colonyNext();
  if (n && colonyReady(n))
    return `E — launch the ${n.icon} ${n.name} to the moon (${costText(n.cost, n.coins)} + ${n.essence} essence)`;
  if (!state.village.built.includes('rocket'))
    return '🌕 Lantern Starport plot — build the Star Rocket in Ember Village, then found the Lunar Colony here';
  if (n && state.village.launches < n.launches)
    return `🌕 Colony ${st}/5 — ${n.icon} ${n.name} needs launch #${n.launches} (flown ${state.village.launches})`;
  if (n) return `🌕 Colony ${st}/5 — next ${n.icon} ${n.name}: ${costText(n.cost, n.coins)} + ${n.essence} essence`;
  return `E — hail the 🌕 Moon Lantern City (colony 5/5 · ${state.colony.supplies} supply drops · next in ${Math.max(0, Math.ceil(60 - state.colony.supplyT))}s)`;
}
function interactColony() {
  const p = state.player, n = colonyNext();
  if (n && colonyReady(n)) {
    payCost(n.cost, n.coins); p.essence -= n.essence;
    state.colony.stage++;
    burst(STARPORT.x, STARPORT.y - 150, '#cfe8ff', 90, 320);
    burst(STARPORT.x, STARPORT.y - 80, '#ffd873', 50, 230);
    sfx('quest'); sfx('bell');
    for (let i = 0; i < 7; i++) launchFirework(STARPORT.x + (i - 3) * 180, STARPORT.y - 300);
    gainXp(40, 'colony');
    achieve('first-colony', 'First Lantern on the Moon');
    if (state.colony.stage >= COLONY_MODULES.length) achieve('moon-city', 'Mayor of the Moon Lantern City');
    toast(`${n.icon} ${n.name} touches down on the moon (${state.colony.stage}/5)!`, 6.5);
    return;
  }
  sfx('pop');
  if (!state.village.built.includes('rocket')) {
    toast('🌕 The starport survey stakes hum in the snow. Build the Star Rocket north of Ember Village, launch it once, then come back and found the Lunar Colony.', 5);
  } else if (n && state.village.launches < n.launches) {
    toast(`🌕 Mission control: the ${n.icon} ${n.name} rides launch #${n.launches} — you have flown ${state.village.launches}. The pad in Ember Village is waiting.`, 5);
  } else if (n) {
    toast(`🌕 The ${n.icon} ${n.name} needs ${costText(n.cost, n.coins)} + ${n.essence} essence — gather crystal and star-metal across the vale.`, 4.5);
  } else {
    gainXp(3, 'hail');
    toast(`🌕 "Lantern City copies, vale. All domes lit, greenhouse green, ${state.colony.supplies} supply drops sent home. We can see your lanterns from here."`, 5);
  }
}
function updateColony(dt) {
  if (shot) return; // screenshot poses hold still
  const c = state.colony;
  if (c.stage < 1) return;
  c.supplyT += dt;
  if (c.supplyT < 60) return;
  c.supplyT = 0; c.supplies++;
  const coins = 6 * c.stage;
  state.player.coins += coins; state.player.earned += coins;
  let extra = '';
  if (c.stage >= 2) { state.village.stock.wheat = (state.village.stock.wheat || 0) + 2; extra += ', +2🌾'; }
  if (c.stage >= 3) { const r = c.stage >= 4 ? 2 : 1; gainResearch(r); extra += `, +${r} research`; }
  if (c.stage >= 5) { state.player.essence += 1; extra += ', +1 essence'; }
  if (c.supplies >= 5) achieve('supply-5', 'Lunar Lifeline');
  toast(`🌕 Lunar supply drop #${c.supplies}: +${coins} coins${extra} — the colony pays the vale back.`, 4);
}
// Ember Watch: four lantern watchtowers guard the village corners, raised
// with the timber and iron you gathered. Ring the plaza bell and the Night
// Watch begins: three waves of vale beasts march on the village hearth from
// the four roads. Towers loose lantern bolts on their own; you hold the
// plaza with your blade. Civilization is not just built — it is defended.
const WATCH_TOWERS = [
  { id: 'nw', name: 'Northwest Watch', x: 395, y: 1885, cd: 0 },
  { id: 'ne', name: 'Northeast Watch', x: 1375, y: 1885, cd: 0 },
  { id: 'sw', name: 'Southwest Watch', x: 395, y: 2560, cd: 0 },
  { id: 'se', name: 'Southeast Watch', x: 1375, y: 2560, cd: 0 },
];
const WATCH_BELL = { x: 1015, y: 2215 };
const WATCH_COST = { coins: 120, cost: { timber: 6, iron: 4 } };
const HEARTHFIRE = { x: 884, y: 2057 };
state.watchTowers = WATCH_TOWERS; state.watchBell = WATCH_BELL; // HUD pins
const SIEGE_GATES = [
  { x: 884, y: 1480, label: 'north road' }, { x: 1680, y: 2057, label: 'east road' },
  { x: 884, y: 2920, label: 'south road' }, { x: 220, y: 2057, label: 'west road' },
];
function siegeLeft() { return state.siege.queue + mobs.filter((m) => m.siege).length; }
function startSiege() {
  const sg = state.siege, v = state.village;
  sg.active = true; sg.wave = 0; sg.queue = 0; sg.spawnT = 1.2; sg.killed = 0;
  if (v.hearthHp <= 0) v.hearthHp = 10;
  state.timeOfDay = 0.86; // the bell calls the night down
  sfx('bell'); sfx('quest');
  toast(`🔔 NIGHT WATCH ${v.sieges + 1} — beasts on the roads! Defend the hearthfire ♥${v.hearthHp}`, 5);
  setObjective(HEARTHFIRE.x, HEARTHFIRE.y, 'Defend the village hearthfire!');
}
function endSiege(won) {
  const sg = state.siege, v = state.village, p = state.player;
  sg.active = false; sg.queue = 0;
  mobs = mobs.filter((m) => !m.siege);
  if (won) {
    v.sieges++;
    const coins = 70 + v.sieges * 25;
    p.coins += coins; p.earned += coins; p.essence += 2; gainResearch(2);
    v.pop += 2; p.hp = p.maxHp;
    for (let i = 0; i < 8; i++) launchFirework(884 + (rng() - 0.5) * 900, 1900);
    gainXp(45, 'siege');
    achieve('first-watch', 'Keeper of the Watch');
    if (v.sieges >= 3) achieve('watch-3', 'Three Nights Held');
    toast(`🏰 THE VALE HOLDS! Night Watch ${v.sieges} won — +${coins} coins, +2 essence, +2 research, settlers +2`, 6.5);
  } else {
    toast('🔥 The hearthfire is overrun… the beasts scatter with the dawn. Repair and ring again.', 6);
  }
  questObjective();
}
function updateSiege(dt) {
  if (shot) return;
  const sg = state.siege, v = state.village, p = state.player;
  // Watchtowers loose lantern bolts at any beast in range, siege or stray.
  if (v.watch) for (const t of WATCH_TOWERS) {
    t.cd -= dt;
    if (t.cd > 0) continue;
    let best = null, bd = hasTech('steel') ? 660 : 560;
    for (const m of mobs) { const d = dist(t.x, t.y - 150, m.x, m.y); if (d < bd) { bd = d; best = m; } }
    if (!best) continue;
    t.cd = 1.7;
    best.hp -= hasTech('steel') ? 2 : 1; best.hurt = 0.25;
    for (let i = 0; i <= 7; i++) particles.push({
      x: t.x + (best.x - t.x) * i / 7, y: t.y - 150 + (best.y - 40 - (t.y - 150)) * i / 7,
      vx: 0, vy: 0, life: 0.34, max: 0.34, color: 'rgba(255,214,120,0.95)', size: 4.2, grav: 0 });
    burst(best.x, best.y - 44, '#ffd873', 10, 130); sfx('hit');
    if (best.hp <= 0) {
      drops.push({ x: best.x, y: best.y, kind: 'coin', n: best.coins });
      if (best.siege) sg.killed++;
      mobs = mobs.filter((m) => m !== best);
    }
  }
  if (!sg.active) return;
  if (sg.queue > 0) {
    sg.spawnT -= dt;
    if (sg.spawnT <= 0) {
      sg.spawnT = 2.1; sg.queue--;
      const gate = SIEGE_GATES[Math.floor(rng() * SIEGE_GATES.length)];
      const kinds = ['vale', 'pinewood', 'grove', 'steppe', 'harbor'];
      const type = MOB_TYPES[kinds[Math.floor(rng() * kinds.length)]];
      const hp = type.hp + Math.floor(v.sieges / 2) + (sg.wave >= 3 ? 1 : 0);
      mobs.push({ ...type, name: 'Night ' + type.name, x: gate.x + (rng() - 0.5) * 160,
        y: gate.y + (rng() - 0.5) * 160, hp, maxHp: hp, hurt: 0, phase: rng() * 9,
        skillCd: 3 + rng() * 2, windup: 0, vx: 0, vy: 0, siege: true });
      burst(gate.x, gate.y - 30, '#ff9a7a', 16, 150);
    }
  }
  // Siege beasts march on the hearthfire; reaching it costs the village.
  for (const m of [...mobs]) {
    if (!m.siege) continue;
    if (dist(m.x, m.y, HEARTHFIRE.x, HEARTHFIRE.y) < 78) {
      mobs = mobs.filter((x) => x !== m);
      v.hearthHp--; burst(HEARTHFIRE.x, HEARTHFIRE.y - 50, '#ff7a5c', 34, 220); sfx('hurt');
      toast(`🔥 A beast reached the hearthfire! ♥${Math.max(0, v.hearthHp)}/10 — ${siegeLeft()} still coming`, 3.4);
      if (v.hearthHp <= 0) { endSiege(false); return; }
    }
  }
  if (sg.queue === 0 && !mobs.some((m) => m.siege)) {
    if (sg.wave >= 3) endSiege(true);
    else {
      sg.wave++;
      sg.queue = 4 + sg.wave * 2 + Math.min(4, v.sieges);
      sg.spawnT = 2.4;
      sfx('bell');
      toast(`🔔 Wave ${sg.wave}/3 — ${sg.queue} beasts on the roads! Hearthfire ♥${v.hearthHp}/10`, 4);
    }
  }
}
function mealActive(id) { return state.meal.id === id && state.meal.t > 0; }
function swordDamage() { return Math.max(1, 1 + formDamageBonus() + (state.player.gear || 0) + (mealActive('roast') ? 1 : 0) + (hasTalent('keen') ? 1 : 0)); }
function costText(cost, coins = 0) {
  const parts = Object.entries(cost).map(([res, n]) => `${n}${RES_ICON[res]}`);
  if (coins) parts.unshift(`${coins}c`);
  return parts.join(' + ') + ' stock';
}
function canAfford(cost, coins = 0) {
  return state.player.coins >= coins
    && Object.entries(cost).every(([res, n]) => (state.village.stock[res] || 0) >= n);
}
function payCost(cost, coins = 0) {
  state.player.coins -= coins;
  for (const [res, n] of Object.entries(cost)) state.village.stock[res] -= n;
}
let wisps = [], particles = [], fireworks = [], birds = [], mobs = [], drops = [], mobTimer = 4;
Object.defineProperty(state, 'mobList', { get: () => mobs }); // HUD plots siege beasts
// Resource nodes across the vale: gather to feed the village civilization.
const NODES = [
  { sprite: 'node-wheat', name: 'Wheat Field', x: 1250, y: 1750, kind: 'coin', n: 12, res: 'wheat', resN: 3 },
  { sprite: 'node-wheat', name: 'Wheat Field', x: 620, y: 2620, kind: 'coin', n: 12, res: 'wheat', resN: 3 },
  { sprite: 'node-timber', name: 'Timber Pile', x: 980, y: 980, kind: 'coin', n: 14, res: 'timber', resN: 3 },
  { sprite: 'node-timber', name: 'Timber Pile', x: 1500, y: 900, kind: 'coin', n: 14, res: 'timber', resN: 3 },
  { sprite: 'node-iron', name: 'Iron Vein', x: 2550, y: 700, kind: 'essence', n: 1, res: 'iron', resN: 2 },
  { sprite: 'node-iron', name: 'Iron Vein', x: 3050, y: 1250, kind: 'essence', n: 1, res: 'iron', resN: 2 },
  { sprite: 'node-crystal', name: 'Crystal Cluster', x: 3650, y: 1300, kind: 'essence', n: 2, res: 'crystal', resN: 2 },
  { sprite: 'node-crystal', name: 'Crystal Cluster', x: 3950, y: 1500, kind: 'essence', n: 2, res: 'crystal', resN: 2 },
  { sprite: 'node-star', name: 'Star Meteor', x: 2900, y: 520, kind: 'essence', n: 2, res: 'star', resN: 1 },
  { sprite: 'node-star', name: 'Star Meteor', x: 800, y: 2950, kind: 'coin', n: 20, res: 'star', resN: 1 },
  { sprite: 'node-wheat', name: 'Wheat Field', x: 3300, y: 2350, kind: 'coin', n: 12, res: 'wheat', resN: 3 },
  { sprite: 'node-timber', name: 'Timber Pile', x: 2400, y: 2280, kind: 'coin', n: 14, res: 'timber', resN: 3 },
].map((n) => ({ ...n, cd: 0 }));
state.nodes = NODES; // the HUD plots ready resource nodes on the minimap
// Farming: six tilled fields feed the civilization. Crops grow through
// visible stages (rain hurries them), you harvest with E for stock, coins
// and hearts, and once a bakery or town stands the villagers bring in a
// ripe field themselves if you leave it standing. Town fields wake when
// their town is founded; the star-herb garden waits for the observatory
// annex. Gathering built the village — farming keeps it fed.
const FIELDS = [
  { id: 'ember-wheat', name: 'Ember Wheatfield', crop: 'wheat', icon: '🌾', x: 330, y: 2300, w: 300, h: 170, coins: 10, wheat: 4, growth: 1 },
  { id: 'sunflower', name: 'Windmill Sunflowers', crop: 'sunflower', icon: '🌻', x: 1540, y: 1660, w: 300, h: 170, coins: 22, wheat: 2, growth: 1 },
  { id: 'berry', name: 'Pinewood Berry Patch', crop: 'berry', icon: '🫐', x: 1260, y: 700, w: 260, h: 150, coins: 14, wheat: 1, heart: 1, town: 'pinewood', growth: 0.65 },
  { id: 'pumpkin', name: 'Harbor Pumpkin Patch', crop: 'pumpkin', icon: '🎃', x: 2820, y: 2050, w: 280, h: 160, coins: 18, wheat: 3, town: 'harbor', growth: 0.8 },
  { id: 'steppe-wheat', name: 'Steppe Wheatfield', crop: 'wheat', icon: '🌾', x: 1300, y: 2920, w: 300, h: 170, coins: 12, wheat: 5, town: 'steppe', growth: 1 },
  { id: 'starherb', name: 'Star-Herb Garden', crop: 'starherb', icon: '✦', x: 3350, y: 520, w: 260, h: 150, coins: 12, wheat: 0, essence: 2, needs: 'observatory2', growth: 0.45 },
].map((f) => ({ ...f, ripeT: 0 }));
state.fields = FIELDS; // the HUD marks ripe fields on both maps
function fieldActive(f) {
  if (f.town) return outpostFounded(OUTPOSTS.find((o) => o.id === f.town));
  if (f.needs) return state.village.built.includes(f.needs);
  return true;
}
function harvestField(f, byVillagers) {
  const p = state.player, v = state.village;
  const coins = Math.round((byVillagers ? Math.floor(f.coins / 2) : f.coins) * kilnJarBoost()); // kiln storage jars keep more of every harvest
  const wheat = (byVillagers ? Math.ceil(f.wheat / 2) : f.wheat) + (!byVillagers && hasTech('irrigation') ? 2 : 0)
    + (!byVillagers && f.wheat > 0 ? seasonOf(state.day).harvest : 0); // autumn harvest festival
  p.coins += coins; p.earned += coins;
  if (wheat) v.stock.wheat = (v.stock.wheat || 0) + wheat;
  if (!byVillagers && f.essence) p.essence += f.essence;
  if (!byVillagers && f.heart) p.hp = Math.min(p.maxHp, p.hp + f.heart);
  v.harvests++;
  f.growth = 0; f.ripeT = 0;
  burst(f.x, f.y - 30, '#ffe9a8', 34, 190); sfx('coin');
  const yieldText = `+${coins} coins${wheat ? `, +${wheat}🌾 stock` : ''}${!byVillagers && f.essence ? `, +${f.essence} essence` : ''}${!byVillagers && f.heart ? ', +1 heart' : ''}`;
  toast(byVillagers ? `🌾 Villagers harvested ${f.name}: ${yieldText}` : `${f.icon} Harvested ${f.name}: ${yieldText} — replanted`, 3.6);
  if (!byVillagers) gainXp(6, 'harvest');
  achieve('first-harvest', 'First Harvest');
  if (v.harvests >= 10) achieve('harvest-10', 'Harvest Keeper');
}
function updateFields(dt) {
  if (shot) return; // screenshot poses hold still
  for (const f of FIELDS) {
    if (!fieldActive(f)) continue;
    if (f.growth < 1) {
      const rate = (state.weather === 'rain' ? 1.7 : 1) * (state.village.built.includes('bakery') ? 1.15 : 1) * (wonderBuilt('gardens') ? 1.6 : 1) * (hasTech('agri') ? 1.5 : 1) * seasonOf(state.day).crop * pollinationBoost(f) * irrigationBoost(f) * meteoCropBoost() * weaveCropBoost() * glassPaneBoost(); // apiary bees + aqueduct water + forecast planting + warm work-clothes + greenhouse panes
      f.growth = Math.min(1, f.growth + dt / 80 * rate);
      if (f.growth >= 1 && dist(state.player.x, state.player.y, f.x, f.y) < 1100)
        toast(`${f.icon} ${f.name} is ripe — E to harvest!`, 3);
    } else {
      f.ripeT += dt;
      // A fed village does not let a ripe field rot: after a while the
      // villagers bring it in themselves, at half the player's yield.
      if (f.ripeT > 50 && (state.village.built.includes('bakery') || f.town)) harvestField(f, true);
    }
  }
}
const RES_ICON = { wheat: '🌾', timber: '🪵', iron: '⛏', crystal: '💎', star: '✦' };
// Starfall Night: when dusk falls, meteors streak over the vale and three
// craters crash down in far regions, burning with star-metal until dawn.
// Race the night (cart, boat or balloon) and gather all three: the metal
// feeds the rocket stockpile, and a full sweep advances village research.
// The sky itself is the quest-giver — craters throw light pillars, burn on
// both maps, and the HUD counts them down with a live distance.
const STARFALL_SPOTS = [
  { x: 980, y: 760 }, { x: 2550, y: 700 }, { x: 3650, y: 1300 },
  { x: 1250, y: 1750 }, { x: 620, y: 2620 }, { x: 3300, y: 2350 },
  { x: 2400, y: 2280 }, { x: 800, y: 2950 }, { x: 3950, y: 1500 },
  { x: 2100, y: 1400 }, { x: 3400, y: 900 }, { x: 500, y: 1400 },
];
function startStarfall() {
  const spots = [...STARFALL_SPOTS].sort(() => rng() - 0.5);
  const picked = [];
  for (const sp of spots) {
    if (picked.length >= 3) break;
    if (picked.some((q) => dist(q.x, q.y, sp.x, sp.y) < 1100)) continue;
    // Jitter the landing, but a crater never crashes into water.
    let x = sp.x, y = sp.y;
    for (let i = 0; i < 12; i++) {
      const jx = sp.x + (rng() - 0.5) * 260, jy = sp.y + (rng() - 0.5) * 200;
      if (!isWater(jx, jy) && !isWater(jx + 60, jy) && !isWater(jx - 60, jy)
          && !isWater(jx, jy + 44) && !isWater(jx, jy - 44)) { x = jx; y = jy; break; }
    }
    picked.push({ x: Math.round(x), y: Math.round(y), got: false, phase: rng() * 9 });
  }
  state.starfall = { active: true, craters: picked, gathered: 0 };
  sfx('quest'); sfx('bell');
  toast('☄ STARFALL NIGHT! Three meteors crashed across the vale — gather their star-metal before dawn (0/3)', 6);
  for (const c of picked) burst(c.x, c.y - 40, '#a8e8ff', 40, 260);
}
function endStarfall(dawn) {
  const sf = state.starfall;
  if (!sf.active) return;
  sf.active = false;
  if (dawn && sf.gathered < sf.craters.length)
    toast(`🌅 Dawn — the starfall craters cool and fade (${sf.gathered}/${sf.craters.length} gathered). They will fall again tonight.`, 4.5);
  sf.craters = [];
}
function updateStarfall(dt, before) {
  if (shot) return; // screenshot poses hold still
  const t = state.timeOfDay;
  // Dusk crossing: night begins, the sky falls.
  if (!state.starfall.active && before < 0.82 && t >= 0.82) startStarfall();
  // Dawn crossing: whatever was not gathered is lost to the light.
  if (state.starfall.active && before < 0.27 && t >= 0.27 && t < 0.8) endStarfall(true);
  if (state.starfall.active && rng() < dt * 2.2) {
    const c = state.starfall.craters[Math.floor(rng() * state.starfall.craters.length)];
    if (c && !c.got) particles.push({ x: c.x + (rng() - 0.5) * 90, y: c.y - 10,
      vx: (rng() - 0.5) * 30, vy: -46 - rng() * 40, life: 1.1, max: 1.1,
      color: 'rgba(168,232,255,0.85)', size: 3.4, grav: 0 });
  }
}
// Sky Isles: five lantern isles drift above the vale, reachable only by
// balloon — the sky is a place, not just a shortcut. Light each isle's sky
// lantern for coins, XP and village research; lit isles regrow sky crystals
// you can gather from the basket for crystal stock and essence. Light all
// five and the sky-road burns over the whole valley.
const SKY_ISLES = [
  { id: 'dawn',    name: 'Dawn Isle',    x: 1960, y: 1010, r: 172, color: '#ffb08a', phase: 0.4, cd: 0 },
  { id: 'pine',    name: 'Pine Sky Isle',x: 470,  y: 400,  r: 150, color: '#7ad88a', phase: 1.7, cd: 0 },
  { id: 'crystal', name: 'Crystal Isle', x: 4080, y: 700,  r: 164, color: '#57c8c0', phase: 3.1, cd: 0 },
  { id: 'harbor',  name: 'Harbor Isle',  x: 3950, y: 2080, r: 178, color: '#6fc3d8', phase: 4.6, cd: 0 },
  { id: 'sun',     name: 'Sun Isle',     x: 1220, y: 2910, r: 158, color: '#ffd23c', phase: 5.8, cd: 0 },
];
state.skyIsles = SKY_ISLES; // the HUD plots sky isles on both maps
function skyLitCount() { return SKY_ISLES.filter((i) => state.skyLit.includes(i.id)).length; }
function updateSkyIsles(dt) {
  if (shot) return; // screenshot poses hold still
  for (const i of SKY_ISLES) if (i.cd > 0) i.cd = Math.max(0, i.cd - dt);
}

// The Sunken Lantern City: six dive sites under lake and river. Sail (or
// walk) to a buoy, press E and go under — swim the drowned streets on one
// breath of air, raise the relic each site guards, and gather pearl beds
// that regrow. Land, water and sky were not enough: the vale goes down too.
const DIVE_SITES = [
  { id: 'gate',   name: 'Sunken Gate',    x: 3450, y: 2750, depth: 12, relic: 'Gatekeeper Lantern', icon: '🏮', color: '#e8843c', coins: 55, essence: 2, res: 'iron',    resN: 3, pearlCd: 0 },
  { id: 'reef',   name: 'Pearl Reef',     x: 4150, y: 2850, depth: 9,  relic: 'Mother-of-Pearl Crown', icon: '👑', color: '#f2a8c8', coins: 70, essence: 2, res: 'crystal', resN: 3, pearlCd: 0 },
  { id: 'bell',   name: 'Drowned Bell',   x: 3880, y: 2950, depth: 15, relic: 'Bell of the First Village', icon: '🔔', color: '#e8b13c', coins: 65, essence: 3, res: 'timber',  resN: 4, pearlCd: 0 },
  { id: 'falls',  name: 'Falls Plunge',   x: 1685, y: 640,  depth: 8,  relic: 'Singing Conch', icon: '🐚', color: '#6fc3d8', coins: 45, essence: 2, res: 'crystal', resN: 2, pearlCd: 0 },
  { id: 'bridge', name: 'Bridge Deep',    x: 2176, y: 1836, depth: 10, relic: 'Toll-Keeper Coin Hoard', icon: '🪙', color: '#4f8fc9', coins: 80, essence: 1, res: 'iron',    resN: 3, pearlCd: 0 },
  { id: 'wreck',  name: 'Harbor Wreck',   x: 3638, y: 2584, depth: 11, relic: "Captain Lio's Lost Compass", icon: '🧭', color: '#3c7ea8', coins: 60, essence: 2, res: 'star',    resN: 2, pearlCd: 0 },
];
state.diveSites = DIVE_SITES; // the HUD plots dive buoys on both maps
function relicCount() { return DIVE_SITES.filter((d) => state.relics.includes(d.id)).length; }
function startDive(site, fromBoat) {
  const p = state.player;
  state.dive = { active: true, air: 30, max: 30, site: site.id,
    returnX: fromBoat ? state.boat.x : p.x, returnY: fromBoat ? state.boat.y : p.y, fromBoat };
  state.boat.boarded = false; state.fishing = null;
  p.x = site.x; p.y = site.y; p.vx = 0; p.vy = 0;
  sfx('pop'); burst(site.x, site.y - 10, '#a8e6ff', 36, 170);
  toast(`🤿 Diving ${site.name} — ${site.depth}m down. Swim the relic glow, mind your air, E to surface!`, 4.2);
}
function surfaceDive(forced) {
  const p = state.player, d = state.dive;
  if (!d.active) return;
  d.active = false;
  p.x = d.returnX; p.y = d.returnY; p.vx = 0; p.vy = 0;
  if (d.fromBoat) { state.boat.boarded = true; state.boat.x = p.x; state.boat.y = p.y; }
  burst(p.x, p.y - 12, '#d8f4ff', 30, 160); sfx('pop');
  if (forced) {
    if (p.hp > 1) p.hp--;
    toast(`🫧 Out of air — you burst back to the surface, gasping (${p.hp} hearts). The deep keeps its secrets a little longer.`, 4);
  } else toast(`🤿 Surfaced — relics ${relicCount()}/6 · 🦪 ${state.pearls} pearls. The buoys wait.`, 3.2);
}
function updateDive(dt) {
  if (shot) return; // screenshot poses hold still
  for (const site of DIVE_SITES) if (site.pearlCd > 0) site.pearlCd = Math.max(0, site.pearlCd - dt);
  const d = state.dive, p = state.player;
  if (!d.active) return;
  d.air -= dt;
  if (rng() < dt * 14) particles.push({ x: p.x + (rng() - 0.5) * 36, y: p.y - 30,
    vx: (rng() - 0.5) * 24, vy: -70 - rng() * 60, life: 0.8, max: 0.8, color: 'rgba(210,245,255,0.85)', size: 2.5 + rng() * 3, grav: -60 });
  for (const site of DIVE_SITES) {
    if (dist(p.x, p.y, site.x, site.y) > 68) continue;
    if (!state.relics.includes(site.id)) {
      state.relics.push(site.id);
      p.coins += site.coins; p.earned += site.coins; p.essence += site.essence;
      state.village.stock[site.res] = (state.village.stock[site.res] || 0) + site.resN;
      gainResearch(2); gainXp(22, 'dive'); sfx('quest'); sfx('shard');
      burst(site.x, site.y - 30, site.color, 56, 250);
      burst(site.x, site.y - 30, '#a8e6ff', 36, 190);
      if (relicCount() >= DIVE_SITES.length) {
        p.coins += 150; p.earned += 150;
        state.village.stock.star = (state.village.stock.star || 0) + 3;
        toast(`🏮 THE SUNKEN LANTERN CITY IS YOURS — all 6 relics raised! +150 coins, +3✦ star stock. Air: ${Math.ceil(d.air)}s — E to surface!`, 6);
        achieve('sunken-city', 'Keeper of the Sunken City');
      } else {
        toast(`${site.icon} RELIC RAISED: ${site.relic} (${relicCount()}/6) — +${site.coins}c, +${site.essence} essence, +${site.resN}${RES_ICON[site.res]} stock, +2 research. Air ${Math.ceil(d.air)}s!`, 5);
        achieve('first-dive-relic', 'First Relic of the Deep');
      }
    } else if (site.pearlCd <= 0) {
      site.pearlCd = 90; state.pearls++;
      p.coins += 16; p.earned += 16; p.essence += 1;
      sfx('coin'); gainXp(8, 'pearl');
      burst(site.x, site.y - 24, '#ffeef6', 30, 170);
      toast(`🦪 Pearl bed gathered at ${site.name} (${state.pearls} pearls) — +16c, +1 essence. Air ${Math.ceil(d.air)}s!`, 3.6);
      if (state.pearls >= 10) achieve('pearl-diver', 'Pearl Diver of Lantern Vale');
    }
  }
  if (d.air <= 0) surfaceDive(true);
}

// Elite rares: one crowned terror per wild region.
const elites = [
  { name: 'Pinewood Warden', x: 560, y: 980, homeX: 560, homeY: 980, hp: 8, maxHp: 8, hurt: 0, phase: 1.3, respawn: 0 },
  { name: 'Crystal Tyrant', x: 3950, y: 900, homeX: 3950, homeY: 900, hp: 10, maxHp: 10, hurt: 0, phase: 4.1, respawn: 0 },
  { name: 'Harbor Dread', x: 2900, y: 3020, homeX: 2900, homeY: 3020, hp: 9, maxHp: 9, hurt: 0, phase: 7.7, respawn: 0 },
  // World boss: Umbra wakes under the World Tree when night falls.
  { name: 'UMBRA, THE NIGHT KING', x: 2788, y: 1780, homeX: 2788, homeY: 1780, hp: 40, maxHp: 40, hurt: 0, phase: 2.2, respawn: 0, boss: true },
];
// Trade caravans: two painted market wagons roll the road network between
// Ember Village and the far hubs, pausing to trade at each end. They are the
// vale's economy on wheels — sell surplus essence, buy essence when the
// building fund is coin-rich, grab cheap ember-bread on the road — and once
// the bakery stands, every arrival pays the village a trade tax.
function makeRoute(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, cum, total: cum[cum.length - 1] };
}
function routePos(route, s) {
  const { pts, cum } = route;
  let i = 1;
  while (i < cum.length - 1 && cum[i] < s) i++;
  const segLen = Math.max(1, cum[i] - cum[i - 1]);
  const t = clamp((s - cum[i - 1]) / segLen, 0, 1);
  const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
  return { x: ax + (bx - ax) * t, y: ay + (by - ay) * t, dx: (bx - ax) / segLen, dy: (by - ay) / segLen };
}
const caravans = [
  { name: 'Harbor Caravan', roadId: 'harbor', route: makeRoute(ROADS[1]), ends: ['Ember Village', 'Mist Harbor'],
    s: 640, dir: 1, pause: 0, speed: 88, x: 0, y: 0, facing: 1, phase: 0 },
  { name: 'Tower Caravan', roadId: 'tower', route: makeRoute(ROADS[0]), ends: ['Ember Village', 'Lantern Tower'],
    s: 1150, dir: -1, pause: 0, speed: 80, x: 0, y: 0, facing: 1, phase: 2.4 },
];
state.caravans = caravans; // the HUD plots them on minimap and parchment map
function placeCaravan(c) {
  const r = routePos(c.route, c.s);
  c.x = r.x; c.y = r.y;
  if (Math.abs(r.dx) > 0.08) c.facing = r.dx * c.dir < 0 ? -1 : 1;
}
caravans.forEach(placeCaravan);
function caravanDest(c) { return c.pause > 0 ? 'market stop' : '→ ' + c.ends[c.dir > 0 ? 1 : 0]; }
// One E press, the deal you need most: heal cheap, sell surplus, buy essence.
function caravanDeal(p) {
  if (p.hp < p.maxHp && p.coins >= 4) return { kind: 'bread', label: 'E — caravan: ember-bread 4c (+2 hearts)' };
  if (p.essence >= 2) return { kind: 'sell', label: 'E — caravan: sell 1 essence (+30 coins)' };
  if (p.coins >= 60) return { kind: 'buy', label: 'E — caravan: buy 1 essence (60 coins)' };
  return { kind: 'chat', label: 'E — talk to the caravan trader' };
}
function caravanArrival(c, end) {
  if (!state.village.built.includes('bakery')) return;
  const paved = state.roads.paved.includes(c.roadId);
  if (paved) state.roads.tolls++;
  const tax = Math.round((3 + state.village.built.length * 2) * (hasTech('skytrade') ? 2 : 1) * (paved ? 1.5 : 1));
  state.player.coins += tax; state.player.earned += tax;
  if (dist(state.player.x, state.player.y, c.x, c.y) < 1150)
    toast(`🛒 ${c.name} reached ${c.ends[end]} — village trade tax +${tax} coins`, 3.6);
}
function updateCaravans(dt) {
  if (shot) return; // screenshot poses hold still
  for (const c of caravans) {
    if (c.pause > 0) { c.pause -= dt; continue; }
    c.s += c.dir * c.speed * (state.roads.paved.includes(c.roadId) ? 1.35 : 1) * dt; // paved highways hurry the wagons
    c.phase += dt * 9;
    if (rng() < dt * 9) particles.push({
      x: c.x - c.facing * 44 + (rng() - 0.5) * 22, y: c.y + 4,
      vx: -c.facing * (14 + rng() * 18), vy: -12 - rng() * 16,
      life: 0.55, max: 0.55, color: 'rgba(222,200,150,0.75)', size: 3.5 + rng() * 4, grav: -24,
    });
    if (c.s >= c.route.total) { c.s = c.route.total; c.dir = -1; c.pause = 16; placeCaravan(c); caravanArrival(c, 1); }
    else if (c.s <= 0) { c.s = 0; c.dir = 1; c.pause = 16; placeCaravan(c); caravanArrival(c, 0); }
    else placeCaravan(c);
  }
}

// Lantern Highways: civilization paves its own roads. Seven dirt roads
// stitch the vale; each has a road-warden milestone where you can lay
// golden stone with coins and gathered stock. A paved highway is drawn
// in stone with lantern posts along it, hurries feet, hooves and the
// wind cart by 18%, sends its caravan 35% faster and pays half again
// the trade tax in tolls. Pave all seven and the whole vale is one
// lantern-lit network, from the shrine path to the harbor road.
const HIGHWAYS = [
  { id: 'tower',       name: 'Lantern Tower Road',   road: 0, coins: 160, cost: { timber: 6, iron: 3 },  color: '#e8a81c', side: 1 },
  { id: 'harbor',      name: 'Mist Harbor Road',     road: 1, coins: 220, cost: { timber: 8, iron: 4 },  color: '#3c7ea8', side: 1 },
  { id: 'shrine',      name: 'Shrinewood Path',      road: 2, coins: 90,  cost: { timber: 4 },           color: '#4fae62', side: 1 },
  { id: 'observatory', name: 'Observatory Road',     road: 3, coins: 150, cost: { timber: 4, iron: 4 },  color: '#7a5ac8', side: 1 },
  { id: 'climb',       name: 'World Tree Climb',     road: 4, coins: 110, cost: { timber: 4, iron: 2 },  color: '#2e9e7a', side: 1 },
  { id: 'falls',       name: 'Falls Path',           road: 5, coins: 70,  cost: { timber: 3 },           color: '#5ca8d8', side: 1 },
  { id: 'steppe',      name: 'Amber Steppe Road',    road: 6, coins: 100, cost: { timber: 4, wheat: 2 }, color: '#e8843c', side: -1 },
];
for (const hw of HIGHWAYS) {
  hw.pts = ROADS[hw.road];
  hw.route = makeRoute(ROADS[hw.road]);
  const at = routePos(hw.route, hw.route.total * 0.18);
  hw.x = Math.round(at.x - at.dy * 58 * hw.side);
  hw.y = Math.round(at.y + at.dx * 58 * hw.side);
  hw.posts = [];
  for (let s = 170, k = 0; s < hw.route.total - 60; s += 300, k++) {
    const q = routePos(hw.route, s), side = k % 2 ? 1 : -1;
    hw.posts.push({ x: q.x - q.dy * 36 * side, y: q.y + q.dx * 36 * side });
  }
}
state.highwayDefs = HIGHWAYS; // HUD draws paved highways on both maps
const highwayById = (id) => HIGHWAYS.find((h) => h.id === id);
const pavedCount = () => state.roads.paved.length;
function onPavedRoad(x, y) {
  for (const id of state.roads.paved) {
    const pts = ROADS[highwayById(id).road];
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
      const dx = bx - ax, dy = by - ay;
      const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1);
      if (Math.hypot(x - (ax + dx * t), y - (ay + dy * t)) < 30) return true;
    }
  }
  return false;
}
function drawMilestone(hw, time, lit) {
  const paved = state.roads.paved.includes(hw.id);
  ctx.save(); ctx.translate(hw.x, hw.y);
  ctx.fillStyle = 'rgba(20,30,24,0.3)';
  ctx.beginPath(); ctx.ellipse(14, 10, 44, 10, 0, 0, Math.PI * 2); ctx.fill();
  if (paved || lit) { // the milestone lantern burns over a paved road
    const g = ctx.createRadialGradient(0, -86, 3, 0, -86, 86);
    g.addColorStop(0, 'rgba(255,205,110,0.55)'); g.addColorStop(1, 'rgba(255,205,110,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, -86, 86, 0, Math.PI * 2); ctx.fill();
  }
  // Standing stone with a carved cap, gold once the road is paved.
  ctx.fillStyle = paved ? '#d9c9a0' : '#a89a80';
  ctx.beginPath();
  ctx.moveTo(-17, 8); ctx.lineTo(-13, -58); ctx.quadraticCurveTo(0, -72, 13, -58);
  ctx.lineTo(17, 8); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(70,54,30,0.75)'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = paved ? '#e8a81c' : hw.color;
  ctx.beginPath(); ctx.arc(0, -40, 9, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff6e0'; ctx.font = '10px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('🛣', 0, -39);
  // Lantern on an iron arm beside the stone.
  ctx.strokeStyle = '#4a3a28'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(24, 8); ctx.lineTo(24, -78); ctx.lineTo(2, -86); ctx.stroke();
  ctx.fillStyle = paved || lit ? '#ffd873' : '#c8d8e0';
  ctx.beginPath(); ctx.roundRect(-8, -102, 20, 24, 5); ctx.fill();
  ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 2; ctx.stroke();
  const label = paved ? `🛣 ${hw.name} · PAVED` : `🛣 ${hw.name} · dirt`;
  ctx.font = '800 12px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 18;
  ctx.globalAlpha *= labelFade(label, 0, -128.5); // Quiet Labels
  ctx.fillStyle = 'rgba(16,24,20,0.68)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -140, lw, 23, 8); ctx.fill();
  ctx.fillStyle = paved ? '#ffd873' : '#ffe9a8';
  ctx.fillText(label, 0, -128); ctx.globalAlpha = 1;
  ctx.restore();
}

// Museum of Ages: civilization remembers itself. On the NW meadow above
// Ember Village stands a grand hall with seven wings, one per age the
// vale has lived — hearth, wild, sunken city, ruins, letters, festivals
// and the stars. A wing can only be endowed once the vale has truly
// lived that age (buildings raised, species journalled, relics raised,
// ruins cleared, stamps collected, festivals celebrated, moon modules
// landed), so the museum is a readable monument to everything else you
// built. Each wing fills its bay with a coloured banner and lit window,
// visitors wander the plaza, admissions pay coins bent by Vale Morale,
// scholars add research, curators house in the population, and a daily
// tour lifts spirits. Endow all seven — hearthfire to Moon Lantern City
// under one roof — to become Keeper of the Ages.
const MUSEUM = { x: 520, y: 1620 };
const MUSEUM_WINGS = [
  { id: 'hearth',   name: 'Hearth Wing',   icon: '🔥', era: 'Hearth Age',   req: 'built',      need: 1, reqLabel: 'raise 1 village building', coins: 80,  essence: 0, cost: { timber: 4 },           color: '#e8843c', note: 'the first roofs of Ember Village' },
  { id: 'wild',     name: 'Wild Wing',     icon: '🦌', era: 'Age of Beasts', req: 'wildlife',  need: 3, reqLabel: 'journal 3 wild species',   coins: 120, essence: 1, cost: { timber: 4, wheat: 2 }, color: '#4fae62', note: 'deer, fox and crystal moth in glass' },
  { id: 'sunken',   name: 'Sunken Wing',   icon: '🐚', era: 'Drowned Age',  req: 'relics',     need: 2, reqLabel: 'raise 2 sunken relics',    coins: 160, essence: 2, cost: { iron: 3, crystal: 2 }, color: '#3c7ea8', note: 'the first village, dripping and bright' },
  { id: 'ruin',     name: 'Ruin Wing',     icon: '⚱', era: 'Age of Ruins', req: 'delves',     need: 1, reqLabel: 'clear 1 ruin delve',       coins: 200, essence: 3, cost: { iron: 5 },             color: '#a8763c', note: 'crypt, barrow and amber tomb' },
  { id: 'letters',  name: 'Letters Wing',  icon: '📮', era: 'Age of Letters', req: 'stamps',   need: 3, reqLabel: 'collect 3 post stamps',    coins: 240, essence: 4, cost: { timber: 6, wheat: 3 }, color: '#c94f4f', note: 'every sealed letter the vale ever sent' },
  { id: 'festival', name: 'Festival Wing', icon: '🎪', era: 'Age of Bunting', req: 'festivals', need: 3, reqLabel: 'celebrate 3 festivals',   coins: 300, essence: 5, cost: { wheat: 6, crystal: 3 }, color: '#e86aa8', note: 'seven regions, seven colours of ribbon' },
  { id: 'stars',    name: 'Star Wing',     icon: '🚀', era: 'Space Age',    req: 'colony',     need: 2, reqLabel: 'land 2 lunar modules',     coins: 420, essence: 8, cost: { crystal: 5, star: 2 }, color: '#7a6fd0', note: 'a moon rock beside the first hearthstone' },
];
state.museumDefs = MUSEUM_WINGS; state.museumSite = MUSEUM; // HUD pin + ledger
function museumMetric(req) {
  if (req === 'built') return state.village.built.length;
  if (req === 'wildlife') return state.wildlife.seen.length;
  if (req === 'relics') return state.relics.length;
  if (req === 'delves') return state.delveClears;
  if (req === 'stamps') return state.post.stamps.length;
  if (req === 'festivals') return state.festival.celebrated.length;
  if (req === 'colony') return state.colony.stage;
  return 0;
}
const museumWingCount = () => state.museum.wings.length;
const nextMuseumWing = () => MUSEUM_WINGS.find((w) => !state.museum.wings.includes(w.id)) || null;
function museumLabel() {
  const next = nextMuseumWing(), n = museumWingCount();
  if (!next) return `E — tour the Museum of Ages 🏛 (7/7 wings · ${state.museum.visitors} visitors · daily tour lifts morale)`;
  const have = museumMetric(next.req);
  if (have < next.need)
    return `🏛 Museum of Ages ${n}/7 — the ${next.name} ${next.icon} waits: ${next.reqLabel} (${have}/${next.need})`;
  return `E — endow the ${next.name} ${next.icon} of the Museum of Ages (${costText(next.cost, next.coins)}${next.essence ? ` + ${next.essence} essence` : ''} · wings ${n}/7)`;
}
function interactMuseum() {
  const next = nextMuseumWing(), p = state.player;
  if (!next) {
    if (state.museum.tourDay !== state.day) {
      state.museum.tourDay = state.day;
      state.festival.morale = clamp(state.festival.morale + 3, 0, 100);
      gainResearch(1); sfx('bell');
      toast(`🏛 You walk the seven wings hearthfire-to-moonlight. Vale Morale +3, research +1 — ${state.museum.visitors} visitors have stood where you stand.`, 5);
    } else {
      toast(`🏛 Museum of Ages: seven wings, ${state.museum.visitors} visitors, ${state.museum.earned}c of admissions. Come back tomorrow for another tour.`, 4.4);
      sfx('pop');
    }
    return;
  }
  const have = museumMetric(next.req);
  if (have < next.need) {
    toast(`🏛 The ${next.name} ${next.icon} cannot be faked — ${next.reqLabel} first (${have}/${next.need}). The vale must live an age before it can remember it.`, 4.6);
    sfx('pop'); return;
  }
  if (!canAfford(next.cost, next.coins) || p.essence < next.essence) {
    toast(`🏛 Endowing the ${next.name} needs ${costText(next.cost, next.coins)}${next.essence ? ` + ${next.essence} essence` : ''} — gather across the vale, then return to the NW meadow.`, 4.4);
    sfx('pop'); return;
  }
  payCost(next.cost, next.coins); p.essence -= next.essence;
  state.museum.wings.push(next.id);
  state.village.pop += 4; // curators and guides move in
  state.festival.morale = clamp(state.festival.morale + 5, 0, 100);
  gainResearch(2);
  burst(MUSEUM.x, MUSEUM.y - 210, next.color, 80, 300);
  burst(MUSEUM.x, MUSEUM.y - 120, '#ffd873', 50, 220);
  for (let i = 0; i < 3; i++) launchFirework(MUSEUM.x + (i - 1) * 240, MUSEUM.y - 320);
  sfx('quest'); sfx('bell'); gainXp(30, 'museum-wing');
  toast(`🏛 The ${next.name} ${next.icon} opens — ${next.note}! Wings ${museumWingCount()}/7 · visitors and scholars follow.`, 6);
  achieve('museum-wing', 'First Wing of the Ages');
  if (museumWingCount() >= 7) {
    p.coins += 300; p.earned += 300;
    toast('🏛✦ ALL SEVEN WINGS ENDOWED — hearthfire to Moon Lantern City under one roof! Endowment gift +300 coins.', 6.5);
    achieve('museum-all', 'Keeper of the Ages');
  }
}
function updateMuseum(dt) {
  if (shot) return; // screenshot poses hold still
  const M = state.museum, n = museumWingCount();
  if (!n) return;
  M.dividendT += dt;
  if (M.dividendT < 50) return;
  M.dividendT = 0;
  const crowd = n * 3 + Math.floor(state.festival.morale / 20);
  const coins = n * 4 + Math.floor(state.festival.morale / 20);
  M.visitors += crowd; M.earned += coins;
  state.player.coins += coins; state.player.earned += coins;
  if (n >= 3) gainResearch(1); // scholars in the stacks
  state.festival.morale = clamp(state.festival.morale + 1, 0, 100);
  if (dist(state.player.x, state.player.y, MUSEUM.x, MUSEUM.y) < 950)
    toast(`🏛 Museum admissions: +${coins}c from ${crowd} visitors (${M.visitors} all told)${n >= 3 ? ' · research +1' : ''}`, 3.4);
}
function drawMuseum(time, lit) {
  const n = museumWingCount();
  ctx.save(); ctx.translate(MUSEUM.x, MUSEUM.y);
  // Long shadow and stone plaza with a lantern path running south.
  ctx.fillStyle = 'rgba(20,30,24,0.30)';
  ctx.beginPath(); ctx.ellipse(70, 26, 330, 42, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#d9c9a0';
  ctx.beginPath(); ctx.ellipse(0, 34, 308, 66, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(140,110,60,0.65)'; ctx.lineWidth = 4; ctx.stroke();
  ctx.fillStyle = '#e8dcc0';
  ctx.beginPath(); ctx.ellipse(0, 34, 238, 48, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#cdbb92';
  ctx.beginPath();
  ctx.moveTo(-36, 84); ctx.lineTo(36, 84); ctx.lineTo(52, 210); ctx.lineTo(-52, 210);
  ctx.closePath(); ctx.fill();
  for (const sx of [-64, 64]) for (const sy of [104, 168]) {
    ctx.strokeStyle = '#4a3a28'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(sx, sy + 26); ctx.lineTo(sx, sy - 26); ctx.stroke();
    ctx.fillStyle = lit || n ? '#ffd873' : '#c8d8e0';
    ctx.beginPath(); ctx.roundRect(sx - 8, sy - 42, 16, 20, 4); ctx.fill();
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 2; ctx.stroke();
  }
  if (lit && n) {
    const g = ctx.createRadialGradient(0, -150, 20, 0, -150, 360);
    g.addColorStop(0, 'rgba(255,205,110,0.34)'); g.addColorStop(1, 'rgba(255,205,110,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, -150, 360, 0, Math.PI * 2); ctx.fill();
  }
  // Grand facade: cream stone, teal pediment, seven bays for seven ages.
  ctx.fillStyle = '#f2e6c8'; ctx.fillRect(-232, -196, 464, 196);
  ctx.strokeStyle = 'rgba(110,84,44,0.8)'; ctx.lineWidth = 3; ctx.strokeRect(-232, -196, 464, 196);
  ctx.fillStyle = '#2e7f7a';
  ctx.beginPath();
  ctx.moveTo(-252, -196); ctx.lineTo(0, -272); ctx.lineTo(252, -196); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#e8a81c'; ctx.lineWidth = 5; ctx.stroke();
  ctx.fillStyle = '#ffd873'; ctx.beginPath(); ctx.arc(0, -224, 17, 0, Math.PI * 2); ctx.fill();
  ctx.font = '17px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('🏛', 0, -223);
  // Dome rises once four ages are remembered; the Star Wing crowns it.
  if (n >= 4) {
    const dg = ctx.createLinearGradient(0, -356, 0, -262);
    dg.addColorStop(0, '#57c8c0'); dg.addColorStop(1, '#2e7f7a');
    ctx.fillStyle = dg;
    ctx.beginPath(); ctx.arc(0, -262, 62, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#e8a81c'; ctx.lineWidth = 4; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,246,224,0.7)'; ctx.lineWidth = 2.5;
    for (const dx of [-38, -19, 0, 19, 38]) {
      ctx.beginPath(); ctx.moveTo(dx, -262);
      ctx.quadraticCurveTo(dx * 0.55, -312, 0, -324); ctx.stroke();
    }
  }
  if (n >= 7) {
    ctx.strokeStyle = '#4a3a28'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, -322); ctx.lineTo(0, -372); ctx.stroke();
    const pulse = 1 + Math.sin(time * 2.4) * 0.14;
    const og = ctx.createRadialGradient(0, -388, 2, 0, -388, 52 * pulse);
    og.addColorStop(0, 'rgba(255,216,115,0.95)'); og.addColorStop(1, 'rgba(255,216,115,0)');
    ctx.fillStyle = og; ctx.beginPath(); ctx.arc(0, -388, 52 * pulse, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd873'; ctx.beginPath(); ctx.arc(0, -388, 13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff6e0'; ctx.font = '13px system-ui, sans-serif';
    ctx.fillText('🚀', 0, -387);
    const mx = Math.cos(time * 0.7) * 96, my = -388 + Math.sin(time * 0.7) * 26;
    ctx.fillStyle = '#e8eef4'; ctx.beginPath(); ctx.arc(mx, my, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#b8c4d0'; ctx.beginPath(); ctx.arc(mx - 3, my - 2, 2.4, 0, Math.PI * 2); ctx.fill();
  }
  // Bays: endowed wings burn with banner and lit arch; the rest wait
  // as pale scaffold with a ghost of their icon.
  MUSEUM_WINGS.forEach((w, i) => {
    const cx = -180 + i * 60, on = state.museum.wings.includes(w.id);
    if (on) {
      ctx.fillStyle = w.color; ctx.fillRect(cx - 25, -184, 50, 150);
      ctx.fillStyle = 'rgba(255,246,224,0.92)';
      ctx.beginPath();
      ctx.moveTo(cx - 15, -34); ctx.lineTo(cx - 15, -104);
      ctx.quadraticCurveTo(cx, -128, cx + 15, -104); ctx.lineTo(cx + 15, -34);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = lit ? '#ffd873' : '#bfe0ea';
      ctx.beginPath();
      ctx.moveTo(cx - 10, -40); ctx.lineTo(cx - 10, -102);
      ctx.quadraticCurveTo(cx, -120, cx + 10, -102); ctx.lineTo(cx + 10, -40);
      ctx.closePath(); ctx.fill();
      ctx.font = '22px system-ui, sans-serif'; ctx.fillText(w.icon, cx, -156);
      ctx.fillStyle = '#fff6e0'; ctx.font = '800 9px system-ui, sans-serif';
      ctx.fillText(w.era.replace('Age of ', '').replace(' Age', '').toUpperCase(), cx, -138);
    } else {
      ctx.fillStyle = 'rgba(168,154,128,0.35)'; ctx.fillRect(cx - 25, -184, 50, 150);
      ctx.strokeStyle = 'rgba(110,92,64,0.75)'; ctx.lineWidth = 2;
      ctx.strokeRect(cx - 25, -184, 50, 150);
      ctx.beginPath();
      ctx.moveTo(cx - 25, -184); ctx.lineTo(cx + 25, -34);
      ctx.moveTo(cx + 25, -184); ctx.lineTo(cx - 25, -34); ctx.stroke();
      ctx.globalAlpha = 0.45; ctx.font = '20px system-ui, sans-serif';
      ctx.fillText(w.icon, cx, -112); ctx.globalAlpha = 1;
    }
    // Column between bays.
    ctx.fillStyle = '#fff6e0'; ctx.fillRect(cx + 26, -190, 8, 190);
    ctx.fillStyle = '#e8a81c'; ctx.fillRect(cx + 24, -196, 12, 9); ctx.fillRect(cx + 24, -9, 12, 9);
  });
  ctx.fillStyle = '#fff6e0'; ctx.fillRect(-214, -190, 8, 190);
  ctx.fillStyle = '#e8a81c'; ctx.fillRect(-216, -196, 12, 9); ctx.fillRect(-216, -9, 12, 9);
  // Central door and steps.
  ctx.fillStyle = '#5a3d24';
  ctx.beginPath();
  ctx.moveTo(-24, 0); ctx.lineTo(-24, -62);
  ctx.quadraticCurveTo(0, -88, 24, -62); ctx.lineTo(24, 0);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffd873'; ctx.beginPath(); ctx.arc(0, -52, 6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#d9c9a0';
  ctx.fillRect(-52, 0, 104, 9); ctx.fillRect(-66, 9, 132, 9); ctx.fillRect(-80, 18, 160, 9);
  // Bunting once the vale starts remembering in earnest.
  if (n >= 2) {
    const cols = MUSEUM_WINGS.map((w) => w.color);
    for (let i = 0; i < 24; i++) {
      const bx = -228 + i * 19.8, by = -196 + Math.sin(i / 23 * Math.PI) * 16;
      ctx.fillStyle = cols[i % cols.length];
      ctx.beginPath();
      ctx.moveTo(bx, by); ctx.lineTo(bx + 15, by + 2); ctx.lineTo(bx + 7, by + 17);
      ctx.closePath(); ctx.fill();
    }
  }
  // Visitors wander the plaza — more wings, more of the vale come to look.
  const cloaks = ['#c94f4f', '#3c7ea8', '#4fae62', '#e8a81c', '#8a4f9e', '#2e9e7a', '#e86aa8'];
  for (let i = 0; i < n * 2; i++) {
    const vx = Math.sin(time * 0.24 + i * 2.39) * (120 + (i % 4) * 42);
    const vy = 46 + (i % 3) * 22 + Math.cos(time * 0.31 + i * 1.71) * 9;
    const bob = Math.abs(Math.sin(time * 5 + i * 1.3)) * 2.4;
    ctx.fillStyle = 'rgba(20,30,24,0.3)';
    ctx.beginPath(); ctx.ellipse(vx + 5, vy + 3, 11, 3.4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = cloaks[i % cloaks.length];
    ctx.beginPath();
    ctx.moveTo(vx - 8, vy); ctx.quadraticCurveTo(vx, vy - 30 - bob, vx + 8, vy);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f2c99a'; ctx.beginPath(); ctx.arc(vx, vy - 31 - bob, 6, 0, Math.PI * 2); ctx.fill();
  }
  const next = nextMuseumWing();
  const label = next
    ? `🏛 Museum of Ages · wings ${n}/7 · next ${next.icon} ${next.name}`
    : `🏛 Museum of Ages · 7/7 · ${state.museum.visitors} visitors`;
  ctx.font = '800 13px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, (n >= 7 ? -448 : n >= 4 ? -382 : -322) + 12.5); // Quiet Labels
  ctx.fillStyle = 'rgba(16,24,20,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, n >= 7 ? -448 : n >= 4 ? -382 : -322, lw, 25, 8); ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.fillText(label, 0, (n >= 7 ? -448 : n >= 4 ? -382 : -322) + 13); ctx.globalAlpha = 1;
  ctx.restore();
}

// The Wandering Stage: civilization tells its own story back to itself.
// A painted theatre wagon tours five stops on the vale's roads — Ember
// Village, Windmill Hill, the World Tree, Mist Harbor and the Sun Stone
// Circle — raising its red curtain for a 45-second show at each, then
// rolling on along the roads (over the River Bridge, never through the
// water). Each stop plays a different piece of the vale's own history:
// the first lantern, the miller's kite, Old Fen and the Tree, bread for
// the harbor, the singing sun stones. A 6-coin ticket buys morale and
// research; the first viewing of each play earns its playbill, and all
// five make you Patron of the Wandering Stage. When today's festival
// region matches the stop, the crowd doubles the cheer. The wagon, its
// actors and its audience are visible from the road, and both maps pin
// wherever the curtain currently stands.
const TROUPE_STOPS = [
  { id: 'ember',   name: 'Ember Village',    region: 'Ember Vale',      x: 1020, y: 2205, play: 'The First Lantern',       icon: '🏮', color: '#e8843c', note: 'Mira lights the road in act one' },
  { id: 'windmill',name: 'Windmill Hill',    region: 'Ember Vale',      x: 1565, y: 1475, play: "The Miller's Kite",       icon: '🪁', color: '#d9a441', note: 'Bram out-sails the storm, barely' },
  { id: 'grove',   name: 'The World Tree',   region: 'World Tree Grove',x: 2500, y: 1600, play: 'Old Fen and the Tree',    icon: '🌳', color: '#4fae62', note: 'eighty years, one patient tree' },
  { id: 'harbor',  name: 'Mist Harbor',      region: 'Mist Harbor',     x: 3365, y: 2385, play: 'Bread for the Harbor',    icon: '🍞', color: '#3c7ea8', note: 'the crate arrives, the mist applauds' },
  { id: 'steppe',  name: 'Sun Stone Circle', region: 'Amber Steppe',    x: 770,  y: 2685, play: 'The Sun Stones Sing',     icon: '☀️', color: '#e8a13c', note: 'Tam and the sheep keep the chorus' },
];
// Road legs between stops: the wagon follows the vale's own roads,
// crossing the river only at the bridge, like everyone else.
const TROUPE_LEGS = [
  [[1190, 1836], [1462, 1343]],                                            // village -> windmill
  [[1768, 1972], [2176, 1836], [2584, 1717]],                             // windmill -> bridge -> grove
  [[3230, 2006], [3519, 2320]],                                            // grove -> harbor
  [[3230, 2006], [2584, 1717], [2176, 1836], [1768, 1972], [1292, 2108], [884, 2057], [760, 2400]], // harbor -> bridge -> steppe
  [[760, 2400], [884, 2057]],                                              // steppe -> village
];
state.troupeDefs = TROUPE_STOPS; // HUD ledger + both maps' pins
const troupeStop = () => TROUPE_STOPS[state.troupe.stop];
const troupeNext = () => TROUPE_STOPS[(state.troupe.stop + 1) % TROUPE_STOPS.length];
function troupeLabel() {
  const T = state.troupe, stop = troupeStop();
  if (T.phase !== 'show')
    return `🎭 The Wandering Stage rolls on — next show “${troupeNext().play}” at ${troupeNext().name} · playbills ${T.seen.length}/5`;
  if (T.viewed[stop.id] === state.day)
    return `🎭 “${stop.play}” ${stop.icon} — you applauded today · playbills ${T.seen.length}/5 · next stop ${troupeNext().name}`;
  return `E — watch “${stop.play}” ${stop.icon} at ${stop.name} (ticket 6c · morale + research · playbills ${T.seen.length}/5)`;
}
function interactTroupe() {
  const T = state.troupe, stop = troupeStop(), p = state.player;
  if (T.phase !== 'show') {
    toast(`🎭 The Wandering Stage is rolling to ${troupeNext().name} for “${troupeNext().play}” ${troupeNext().icon}. Follow the mask pin on your map.`, 4.2);
    sfx('pop'); return;
  }
  if (T.viewed[stop.id] === state.day) {
    toast(`🎭 The actors bow — you already saw “${stop.play}” today. Tomorrow the wagon plays it fresh, or catch the next stop at ${troupeNext().name}.`, 4.2);
    sfx('pop'); return;
  }
  if (p.coins < 6) {
    toast('🎭 A ticket is 6 coins — the troupe must eat, even in a vale of lanterns.', 3.6);
    sfx('pop'); return;
  }
  p.coins -= 6;
  T.viewed[stop.id] = state.day; T.shows++;
  const festMatch = todayFestival().region === stop.region;
  const cheer = festMatch ? 12 : 8;
  state.festival.morale = clamp(state.festival.morale + cheer, 0, 100);
  gainResearch(1);
  burst(T.x, T.y - 150, stop.color, 60, 240);
  burst(T.x, T.y - 90, '#ffd873', 40, 180);
  sfx('quest'); sfx('bell'); gainXp(16, 'troupe');
  const first = !T.seen.includes(stop.id);
  if (first) T.seen.push(stop.id);
  toast(`🎭 “${stop.play}” ${stop.icon} — ${stop.note}! Morale +${cheer}${festMatch ? ' (festival crowd!)' : ''}, research +1${first ? ` · new playbill (${T.seen.length}/5)` : ''} · shows seen ${T.shows}.`, 6);
  achieve('troupe-first', 'Front Row of the Vale');
  if (T.seen.length >= 5 && first) {
    p.coins += 150; p.earned += 150;
    for (let i = 0; i < 3; i++) launchFirework(T.x + (i - 1) * 220, T.y - 300);
    toast('🎭✦ ALL FIVE PLAYBILLS — the whole vale, staged! The troupe names you Patron of the Wandering Stage. +150 coins.', 6.5);
    achieve('troupe-all', 'Patron of the Wandering Stage');
  }
}
function updateTroupe(dt) {
  if (shot) return; // screenshot poses hold still
  const T = state.troupe;
  if (T.phase === 'show') {
    T.t -= dt;
    if (T.t <= 0) { T.phase = 'travel'; T.wp = 0; }
    return;
  }
  const leg = TROUPE_LEGS[T.stop];
  const target = T.wp < leg.length ? leg[T.wp] : [troupeNext().x, troupeNext().y];
  const dx = target[0] - T.x, dy = target[1] - T.y, d = Math.hypot(dx, dy);
  if (d < 14) {
    if (T.wp < leg.length) { T.wp++; return; }
    T.stop = (T.stop + 1) % TROUPE_STOPS.length;
    T.phase = 'show'; T.t = 45; T.x = troupeStop().x; T.y = troupeStop().y;
    if (dist(state.player.x, state.player.y, T.x, T.y) < 800)
      toast(`🎭 The Wandering Stage raises its curtain at ${troupeStop().name}: “${troupeStop().play}” ${troupeStop().icon} — tickets 6c!`, 4.6);
    return;
  }
  const step = Math.min(d, 125 * dt);
  T.x += dx / d * step; T.y += dy / d * step;
  T.facing = dx >= 0 ? 1 : -1;
}
function drawTroupe(time, lit) {
  const T = state.troupe, stop = troupeStop(), showing = T.phase === 'show';
  ctx.save(); ctx.translate(T.x, T.y);
  // Long shadow, stage platform and wagon wheels.
  ctx.fillStyle = 'rgba(20,30,24,0.30)';
  ctx.beginPath(); ctx.ellipse(46, 30, 150, 24, 0, 0, Math.PI * 2); ctx.fill();
  if (showing) {
    ctx.fillStyle = 'rgba(217,201,160,0.85)';
    ctx.beginPath(); ctx.ellipse(0, 58, 168, 40, 0, 0, Math.PI * 2); ctx.fill();
  }
  for (const wx of [-72, 72]) {
    ctx.fillStyle = '#5a3d24'; ctx.beginPath(); ctx.arc(wx, 18, 21, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#e8a81c'; ctx.lineWidth = 3; ctx.stroke();
    ctx.strokeStyle = '#d9c9a0'; ctx.lineWidth = 2.4;
    for (let i = 0; i < 4; i++) {
      const a = time * (showing ? 0 : 2.2) + i * Math.PI / 2;
      ctx.beginPath(); ctx.moveTo(wx, 18); ctx.lineTo(wx + Math.cos(a) * 18, 18 + Math.sin(a) * 18); ctx.stroke();
    }
  }
  // Painted wagon body with gold trim and the troupe's masks.
  ctx.fillStyle = '#7a2e3e'; ctx.fillRect(-104, -58, 208, 66);
  ctx.strokeStyle = '#e8a81c'; ctx.lineWidth = 3.4; ctx.strokeRect(-104, -58, 208, 66);
  ctx.fillStyle = '#5a3d24'; ctx.fillRect(-116, -70, 232, 14);
  ctx.fillStyle = '#ffd873'; ctx.font = '800 12px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('🎭 THE WANDERING STAGE 🎭', 0, -24);
  // Red curtain backdrop: open with actors while showing, closed on the road.
  ctx.fillStyle = '#a81f36'; ctx.fillRect(-92, -168, 184, 100);
  ctx.strokeStyle = '#e8a81c'; ctx.lineWidth = 3; ctx.strokeRect(-92, -168, 184, 100);
  if (showing) {
    const bg = ctx.createLinearGradient(0, -168, 0, -68);
    bg.addColorStop(0, '#2a2a5e'); bg.addColorStop(1, '#7a4a8e');
    ctx.fillStyle = bg; ctx.fillRect(-66, -160, 132, 92);
    ctx.fillStyle = '#fff3b0';
    for (let i = 0; i < 14; i++) {
      ctx.beginPath(); ctx.arc(-58 + (i * 37) % 116, -152 + (i * 23) % 60, 1.8, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#ffd873'; ctx.beginPath(); ctx.arc(44, -140, 11, 0, Math.PI * 2); ctx.fill();
    // Two actors mid-scene, masks bright, bowing and gesturing.
    const cloaks = [stop.color, '#3c7ea8'];
    for (let i = 0; i < 2; i++) {
      const ax = i ? 30 : -30, bob = Math.abs(Math.sin(time * 3.2 + i * 2.1)) * 5;
      ctx.fillStyle = cloaks[i];
      ctx.beginPath();
      ctx.moveTo(ax - 13, -68); ctx.quadraticCurveTo(ax, -116 - bob, ax + 13, -68);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff6e0'; ctx.beginPath(); ctx.ellipse(ax, -118 - bob, 9, 12, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2a2a3e';
      ctx.beginPath(); ctx.arc(ax - 3.4, -121 - bob, 1.7, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(ax + 3.4, -121 - bob, 1.7, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#a81f36'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(ax, -114 - bob, 4.6, i ? Math.PI * 1.15 : 0.15, i ? Math.PI * 1.85 : Math.PI - 0.15); ctx.stroke();
    }
    // Curtain swags drawn to the sides.
    for (const sx of [-1, 1]) {
      ctx.fillStyle = '#c22440';
      ctx.beginPath();
      ctx.moveTo(sx * 92, -168); ctx.quadraticCurveTo(sx * 58, -120, sx * 66, -68);
      ctx.lineTo(sx * 92, -68); ctx.closePath(); ctx.fill();
    }
  } else {
    ctx.strokeStyle = 'rgba(90,10,24,0.65)'; ctx.lineWidth = 3;
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath(); ctx.moveTo(i * 24, -168); ctx.quadraticCurveTo(i * 24 + 7, -118, i * 24, -68); ctx.stroke();
    }
    ctx.font = '34px system-ui, sans-serif'; ctx.fillText('🎭', 0, -116);
  }
  // Lantern string over the proscenium, burning after dark.
  ctx.strokeStyle = 'rgba(60,44,28,0.8)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-104, -176); ctx.quadraticCurveTo(0, -196, 104, -176); ctx.stroke();
  for (let i = 0; i < 7; i++) {
    const lx = -90 + i * 30, ly = -180 - Math.sin(i / 6 * Math.PI) * 12;
    if (lit) {
      const g = ctx.createRadialGradient(lx, ly, 2, lx, ly, 30);
      g.addColorStop(0, 'rgba(255,205,110,0.55)'); g.addColorStop(1, 'rgba(255,205,110,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(lx, ly, 30, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = lit || showing ? '#ffd873' : '#c8d8e0';
    ctx.beginPath(); ctx.roundRect(lx - 6, ly - 8, 12, 15, 4); ctx.fill();
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 1.8; ctx.stroke();
  }
  // Audience gathers while the curtain is up.
  if (showing) {
    const cloaks = ['#c94f4f', '#3c7ea8', '#4fae62', '#e8a81c', '#8a4f9e', '#2e9e7a', '#e86aa8', '#5d7a3a', '#b04a6e', '#2e5f7a'];
    for (let i = 0; i < 10; i++) {
      const ax = -118 + i * 26 + (i % 2) * 7, ay = 62 + (i % 3) * 17;
      const bob = Math.abs(Math.sin(time * 4.4 + i * 1.37)) * 3;
      ctx.fillStyle = 'rgba(20,30,24,0.3)';
      ctx.beginPath(); ctx.ellipse(ax + 4, ay + 3, 10, 3.2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = cloaks[i];
      ctx.beginPath();
      ctx.moveTo(ax - 8, ay); ctx.quadraticCurveTo(ax, ay - 29 - bob, ax + 8, ay);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f2c99a'; ctx.beginPath(); ctx.arc(ax, ay - 30 - bob, 6, 0, Math.PI * 2); ctx.fill();
    }
  }
  const label = showing
    ? `🎭 “${stop.play}” ${stop.icon} · ${stop.name} · playbills ${T.seen.length}/5`
    : `🎭 Wandering Stage → ${troupeNext().name} · playbills ${T.seen.length}/5`;
  ctx.font = '800 13px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, -219.5); // Quiet Labels
  ctx.fillStyle = 'rgba(16,24,20,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -232, lw, 25, 8); ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.fillText(label, 0, -219); ctx.globalAlpha = 1;
  ctx.restore();
}


// Apiaries of the Vale: civilization keeps bees. Six hive stands wait at
// the corner of the six farm fields — raise one and its bees work that
// field all day, hurrying its crop by 45% while they fill the combs.
// Honey ripens with the seasons (summer gold, winter slow, rain keeps
// the bees home) and with Vale Morale; a full hive pays jars of coins
// and a spoonful of cheer. Six hives humming make you Keeper of the
// Hives, and both maps pin every stand, gold once the honey is ready.
const APIARIES = [
  { id: 'ember-hive',     name: 'Ember Wheat Apiary',    field: 'ember-wheat',  x: 560,  y: 2195, honey: 'Hearthfire Honey',   coins: 60,  cost: { timber: 3 },            color: '#e8a81c' },
  { id: 'sunflower-hive', name: 'Sunflower Apiary',      field: 'sunflower',    x: 1765, y: 1560, honey: 'Sunflower Gold',     coins: 80,  cost: { timber: 4 },            color: '#ffd23c' },
  { id: 'berry-hive',     name: 'Pinewood Berry Apiary', field: 'berry',        x: 1490, y: 610,  honey: 'Berrywood Honey',    coins: 90,  cost: { timber: 4 },            color: '#8a4f9e' },
  { id: 'pumpkin-hive',   name: 'Harbor Pumpkin Apiary', field: 'pumpkin',      x: 3055, y: 1965, honey: 'Harbor Amber',       coins: 110, cost: { timber: 5 },            color: '#e8843c' },
  { id: 'steppe-hive',    name: 'Steppe Wheat Apiary',   field: 'steppe-wheat', x: 1545, y: 2825, honey: 'Amber Steppe Honey', coins: 120, cost: { timber: 5 },            color: '#d9a441' },
  { id: 'star-hive',      name: 'Star-Herb Apiary',      field: 'starherb',     x: 3575, y: 435,  honey: 'Starlight Honey',    coins: 160, cost: { timber: 4, crystal: 2 }, color: '#57c8c0' },
];
state.apiaryDefs = APIARIES; // HUD ledger + both maps' pins
const apiaryBuilt = (a) => state.apiary.built.includes(a.id);
// Bees on the wing: a built hive hurries its own field's crop by 45%.
function pollinationBoost(f) {
  const a = APIARIES.find((h) => h.field === f.id);
  return a && apiaryBuilt(a) ? 1.45 : 1;
}
function apiaryLabel(a) {
  const A = state.apiary;
  if (!apiaryBuilt(a))
    return `E — raise the ${a.name} 🐝 (${costText(a.cost, a.coins)} · bees hurry its field +45%, honey to harvest)`;
  const h = A.honey[a.id] || 0;
  if (h >= 1) return `E — harvest ${a.honey} 🍯 at the ${a.name} (jars ${A.jars} · hives ${A.built.length}/6)`;
  return `🐝 ${a.name} — bees working, honey ${Math.floor(h * 100)}% · its field grows +45%`;
}
function interactApiary(a) {
  const A = state.apiary, p = state.player;
  if (!apiaryBuilt(a)) {
    if (!canAfford(a.cost, a.coins)) {
      toast(`🐝 The ${a.name} needs ${costText(a.cost, a.coins)} — gather timber, then the bees move in.`, 4);
      sfx('pop'); return;
    }
    payCost(a.cost, a.coins);
    A.built.push(a.id); A.honey[a.id] = 0.2;
    burst(a.x, a.y - 60, '#ffd23c', 46, 200);
    sfx('quest'); sfx('bell'); gainXp(20, 'apiary');
    toast(`🐝 The ${a.name} hums to life (${A.built.length}/6)! Its bees hurry the field beside it by 45% and fill the combs with ${a.honey}.`, 5.5);
    achieve('apiary-first', 'First Hive Humming');
    if (A.built.length >= 6) {
      p.coins += 180; p.earned += 180;
      for (let i = 0; i < 3; i++) launchFirework(a.x + (i - 1) * 220, a.y - 300);
      toast('🐝✦ ALL SIX HIVES HUMMING — every field in the vale is pollinated! You are Keeper of the Hives. +180 coins.', 6.5);
      achieve('apiary-all', 'Keeper of the Hives');
    }
    return;
  }
  if ((A.honey[a.id] || 0) < 1) {
    toast(`🐝 The bees are still working — ${a.honey} is ${Math.floor((A.honey[a.id] || 0) * 100)}% ripe. Sunshine and high morale hurry them; rain keeps them home.`, 4.2);
    sfx('pop'); return;
  }
  A.honey[a.id] = 0.25; A.jars++; // leave the bees their share
  const pay = Math.round(18 + state.festival.morale / 5);
  p.coins += pay; p.earned += pay; A.earned += pay;
  state.festival.morale = clamp(state.festival.morale + 2, 0, 100);
  burst(a.x, a.y - 70, '#ffb81c', 40, 180);
  sfx('coin'); gainXp(10, 'honey');
  toast(`🍯 ${a.honey} harvested at the ${a.name}: +${pay} coins, morale +2 · jars ${A.jars}. The bees keep a quarter of the comb.`, 5);
  if (A.jars >= 10) achieve('honey-10', 'Ten Jars of Gold');
}
function updateApiaries(dt) {
  if (shot) return; // screenshot poses hold still
  const A = state.apiary;
  if (!A.built.length) return;
  const sid = seasonOf(state.day).id;
  const seasonF = sid === 'summer' ? 1.5 : sid === 'spring' ? 1.3 : sid === 'autumn' ? 1 : 0.35;
  const rate = seasonF * (state.weather === 'rain' ? 0.4 : 1) * (0.8 + state.festival.morale / 250);
  for (const a of APIARIES) {
    if (!apiaryBuilt(a)) continue;
    const before = A.honey[a.id] || 0;
    if (before >= 1) continue;
    A.honey[a.id] = Math.min(1, before + dt / 75 * rate);
    if (A.honey[a.id] >= 1 && dist(state.player.x, state.player.y, a.x, a.y) < 1100)
      toast(`🍯 ${a.honey} is ripe at the ${a.name} — E to harvest!`, 3.4);
  }
}
function drawApiary(a, time, lit) {
  const built = apiaryBuilt(a), ready = built && (state.apiary.honey[a.id] || 0) >= 1;
  ctx.save(); ctx.translate(a.x, a.y);
  // Long shadow and a ring of wildflowers the bees commute over.
  ctx.fillStyle = 'rgba(20,30,24,0.30)';
  ctx.beginPath(); ctx.ellipse(30, 16, 74, 15, 0, 0, Math.PI * 2); ctx.fill();
  const petals = ['#e86aa8', '#ffd23c', '#fff6e0', '#c94f4f', '#8a4f9e'];
  for (let i = 0; i < 14; i++) {
    const ang = i / 14 * Math.PI * 2, fx = Math.cos(ang) * 66, fy = Math.sin(ang) * 24 + 12;
    ctx.fillStyle = petals[i % petals.length];
    ctx.beginPath(); ctx.arc(fx, fy, 4.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffb81c';
    ctx.beginPath(); ctx.arc(fx, fy, 1.8, 0, Math.PI * 2); ctx.fill();
  }
  if (!built) {
    // Scaffolded stand: corner posts, dashed hive outline, painted sign.
    ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 5;
    for (const px of [-34, 34]) { ctx.beginPath(); ctx.moveTo(px, 10); ctx.lineTo(px, -78); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(232,168,28,0.85)'; ctx.lineWidth = 2.6; ctx.setLineDash([7, 6]);
    ctx.strokeRect(-38, -84, 76, 78); ctx.setLineDash([]);
    plotSign('🐝 APIARY PLOT', 0, -19); // Survey stakes, not billboards
  } else {
    if (ready || lit) {
      const g = ctx.createRadialGradient(0, -52, 4, 0, -52, 86);
      g.addColorStop(0, ready ? 'rgba(255,190,60,0.5)' : 'rgba(255,205,110,0.32)');
      g.addColorStop(1, 'rgba(255,190,60,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, -52, 86, 0, Math.PI * 2); ctx.fill();
    }
    // Stand legs, three striped hive boxes, pitched roof, dark entrance.
    ctx.fillStyle = '#6e4a2c';
    for (const px of [-30, 30]) ctx.fillRect(px - 4, -8, 8, 24);
    for (let i = 0; i < 3; i++) {
      const by = -34 - i * 27;
      ctx.fillStyle = i % 2 ? '#f2c14e' : '#e8a81c';
      ctx.beginPath(); ctx.roundRect(-42, by - 13, 84, 26, 7); ctx.fill();
      ctx.strokeStyle = '#8a5a1c'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.fillStyle = a.color; ctx.fillRect(-42, by + 6, 84, 5);
    }
    ctx.fillStyle = '#a81f36';
    ctx.beginPath(); ctx.moveTo(-52, -112); ctx.lineTo(0, -140); ctx.lineTo(52, -112); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#6e1424'; ctx.lineWidth = 2.6; ctx.stroke();
    ctx.fillStyle = '#3a2a18';
    ctx.beginPath(); ctx.roundRect(-13, -30, 26, 12, 6); ctx.fill();
    if (ready) {
      // Honey drips from the comb, a jar waits beside the stand.
      ctx.fillStyle = '#ffb81c';
      for (let i = 0; i < 3; i++) {
        const dy = ((time * 26 + i * 17) % 30);
        ctx.beginPath(); ctx.ellipse(-20 + i * 20, -14 + dy, 3.2, 5, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.font = '26px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('🍯', 58, -16 + Math.sin(time * 3) * 3);
    }
    // The bees themselves: gold bodies on looping commutes to the field.
    for (let i = 0; i < 9; i++) {
      const ph = time * (1.6 + (i % 3) * 0.35) + i * 2.4;
      const bx = Math.cos(ph) * (52 + (i % 4) * 15), by = -58 + Math.sin(ph * 1.7) * 30 - (i % 3) * 9;
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath(); ctx.ellipse(bx - 3, by - 5, 5, 3, -0.6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(bx + 3, by - 5, 5, 3, 0.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffd23c';
      ctx.beginPath(); ctx.ellipse(bx, by, 6, 4.6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3a2a18'; ctx.fillRect(bx - 1.6, by - 4.4, 3.2, 8.8);
    }
  }
  const label = !built ? `🐝 ${a.name} — plot`
    : ready ? `🍯 ${a.honey} READY · ${a.name}`
    : `🐝 ${a.name} · honey ${Math.floor((state.apiary.honey[a.id] || 0) * 100)}%`;
  ctx.font = '800 13px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, -163.5); // Quiet Labels
  ctx.fillStyle = 'rgba(16,24,20,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -176, lw, 25, 8); ctx.fill();
  ctx.fillStyle = ready ? '#ffd23c' : '#ffe9a8';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -163); ctx.globalAlpha = 1;
  ctx.restore();
}

// Lantern Cableways: civilization strings the sky. Four cable lines wait
// as survey stakes between far hubs — Ember Village to Windmill Hill,
// Pine Shrine to Lantern Tower, the World Tree to the Star Observatory,
// Mist Harbor to the Crystal Cave. Raise one at either station and
// lantern cabins run its sagging cable all day over river, forest and
// rooftops; ride one yourself across the vale, and villagers' fares
// flow back by morale, founded towns and the power grid that drives
// the wheels. Rain slows the line; all four strung make you Sky Weaver.
const CABLEWAYS = [
  { id: 'ember-windmill', name: 'Ember–Windmill Cableway', aName: 'Ember Village', bName: 'Windmill Hill', ax: 900, ay: 1900, bx: 1720, by: 1420, coins: 140, cost: { timber: 6, iron: 3 }, color: '#e8843c' },
  { id: 'shrine-tower', name: 'Shrine–Tower Cableway', aName: 'Pine Shrine', bName: 'Lantern Tower', ax: 700, ay: 900, bx: 2250, by: 980, coins: 190, cost: { timber: 6, iron: 5 }, color: '#c94f4f' },
  { id: 'tree-observatory', name: 'Tree–Observatory Cableway', aName: 'The World Tree', bName: 'Star Observatory', ax: 2860, ay: 1660, bx: 3180, by: 760, coins: 220, cost: { timber: 5, iron: 5, crystal: 2 }, color: '#4fae62' },
  { id: 'harbor-cave', name: 'Harbor–Cave Cableway', aName: 'Mist Harbor', bName: 'Crystal Cave', ax: 3380, ay: 2220, bx: 3680, by: 1240, coins: 260, cost: { timber: 6, iron: 6, crystal: 2 }, color: '#3c7ea8' },
];
state.cableDefs = CABLEWAYS; // HUD ledger + both maps' lines and pins
const cableBuilt = (l) => state.cable.built.includes(l.id);
const cableLen = (l) => Math.hypot(l.bx - l.ax, l.by - l.ay);
// Ground projection of a point u along the line, and how high the cable
// hangs there: tall at the station wheels, sagging between the towers.
function cablePos(l, u) {
  return { x: l.ax + (l.bx - l.ax) * u, y: l.ay + (l.by - l.ay) * u,
           lift: 178 - Math.sin(Math.PI * clamp(u, 0, 1)) * 46 };
}
function cableLabel(l, end) {
  const here = end === 'a' ? l.aName : l.bName, there = end === 'a' ? l.bName : l.aName;
  if (!cableBuilt(l))
    return `E — string the ${l.name} 🚠 (${costText(l.cost, l.coins)} · ${here} ⇄ ${there}, cabins + fares)`;
  return `E — ride the cableway 🚠 ${here} → ${there} (${Math.round(cableLen(l) / 10)}m over the vale · lines ${state.cable.built.length}/4 · fares ${state.cable.fares}c)`;
}
function interactCable(l, end) {
  const C = state.cable, p = state.player;
  if (!cableBuilt(l)) {
    if (!canAfford(l.cost, l.coins)) {
      toast(`🚠 The ${l.name} needs ${costText(l.cost, l.coins)} — gather timber and iron, then string the sky.`, 4);
      sfx('pop'); return;
    }
    payCost(l.cost, l.coins);
    C.built.push(l.id);
    for (const u of [0, 0.25, 0.5, 0.75, 1]) { const q = cablePos(l, u); burst(q.x, q.y - q.lift, l.color, 26, 170); }
    sfx('quest'); sfx('bell'); gainXp(30, 'cableway');
    toast(`🚠 The ${l.name} is strung (${C.built.length}/4)! Lantern cabins now run ${l.aName} ⇄ ${l.bName} — E at either station to ride.`, 5.5);
    achieve('cable-first', 'First Cable Strung');
    if (C.built.length >= 4) {
      p.coins += 220; p.earned += 220;
      for (const q of CABLEWAYS) launchFirework((q.ax + q.bx) / 2, (q.ay + q.by) / 2 - 320);
      toast('🚠✦ ALL FOUR CABLEWAYS STRUNG — the whole vale hangs on lantern cables! You are Sky Weaver of Lantern Vale. +220 coins.', 6.5);
      achieve('cable-all', 'Sky Weaver of Lantern Vale');
    }
    return;
  }
  C.riding = { id: l.id, from: end, t: 0 };
  p.x = end === 'a' ? l.ax : l.bx; p.y = end === 'a' ? l.ay : l.by;
  p.vx = 0; p.vy = 0; p.moving = false;
  sfx('bell'); sfx('pop');
  toast(`🚠 Cableway departing ${end === 'a' ? l.aName : l.bName} → ${end === 'a' ? l.bName : l.aName}. Hold the lantern high — the vale rolls beneath you.`, 4);
}
function updateCableways(dt) {
  const C = state.cable, p = state.player;
  if (shot && !C.riding) return; // screenshot poses hold still
  if (C.riding) {
    const l = CABLEWAYS.find((q) => q.id === C.riding.id);
    if (!l) { C.riding = null; return; }
    const speed = 470 * (1 + state.energy.built.length * 0.04) * (state.weather === 'rain' ? 0.85 : 1);
    C.riding.t += dt * speed / cableLen(l);
    const u = C.riding.from === 'a' ? C.riding.t : 1 - C.riding.t;
    const q = cablePos(l, clamp(u, 0, 1));
    p.x = q.x; p.y = q.y; p.vx = 0; p.vy = 0; p.moving = false;
    p.angle = Math.atan2((l.by - l.ay) * (C.riding.from === 'a' ? 1 : -1), (l.bx - l.ax) * (C.riding.from === 'a' ? 1 : -1));
    p.facing = Math.cos(p.angle) < 0 ? -1 : 1;
    if (C.riding.t >= 1) {
      const there = C.riding.from === 'a' ? l.bName : l.aName;
      p.x = (C.riding.from === 'a' ? l.bx : l.ax); p.y = (C.riding.from === 'a' ? l.by : l.ay) + 42;
      C.riding = null; C.rides++;
      state.festival.morale = clamp(state.festival.morale + 2, 0, 100);
      sfx('bell'); gainXp(10, 'cable-ride');
      if (!C.ridden.includes(l.id)) { C.ridden.push(l.id); gainResearch(1); }
      toast(`🚠 Arrived at ${there} by cableway — morale +2 · rides ${C.rides} · lines ridden ${C.ridden.length}/4.`, 4.5);
      achieve('cable-ride', 'Rider of the Lantern Cables');
      if (C.ridden.length >= 4) achieve('cable-rode-all', 'Every Cable in the Vale');
    }
    return;
  }
  if (!C.built.length) return;
  C.fareT += dt;
  if (C.fareT > 40) {
    C.fareT = 0;
    const per = Math.round(5 + state.festival.morale / 12 + state.village.outposts.length * 1.5 + state.energy.built.length);
    const gain = per * C.built.length;
    p.coins += gain; p.earned += gain; C.fares += gain;
    const near = CABLEWAYS.some((l) => cableBuilt(l)
      && (dist(p.x, p.y, l.ax, l.ay) < 1000 || dist(p.x, p.y, l.bx, l.by) < 1000));
    if (near) toast(`🚠 Cableway fares +${gain} coins (${C.built.length} lines · morale ${Math.round(state.festival.morale)} · grid drives the wheels)`, 3.4);
  }
}
function drawCableStation(l, end, time, lit) {
  const built = cableBuilt(l);
  const x = end === 'a' ? l.ax : l.bx, y = end === 'a' ? l.ay : l.by;
  const here = end === 'a' ? l.aName : l.bName, there = end === 'a' ? l.bName : l.aName;
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = 'rgba(20,30,24,0.30)';
  ctx.beginPath(); ctx.ellipse(26, 18, 92, 17, 0, 0, Math.PI * 2); ctx.fill();
  if (!built) {
    // Survey stakes and a painted board where the station will stand.
    ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 6;
    for (const px of [-44, 44]) { ctx.beginPath(); ctx.moveTo(px, 14); ctx.lineTo(px, -96); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(-58, -96); ctx.lineTo(58, -96); ctx.stroke();
    ctx.strokeStyle = l.color; ctx.lineWidth = 2.6; ctx.setLineDash([7, 6]);
    ctx.strokeRect(-52, -150, 104, 52); ctx.setLineDash([]);
    plotSign('🚠 CABLEWAY PLOT', 0, -26); // Survey stakes, not billboards
  } else {
    if (lit) {
      const g = ctx.createRadialGradient(0, -120, 4, 0, -120, 130);
      g.addColorStop(0, 'rgba(255,205,110,0.42)'); g.addColorStop(1, 'rgba(255,205,110,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, -120, 130, 0, Math.PI * 2); ctx.fill();
    }
    // Platform, corner posts, pitched roof in the line colour, great wheel.
    ctx.fillStyle = '#8a6a44'; ctx.beginPath(); ctx.roundRect(-62, -16, 124, 26, 6); ctx.fill();
    ctx.strokeStyle = '#5d4226'; ctx.lineWidth = 2.6; ctx.stroke();
    ctx.fillStyle = '#6e4a2c';
    for (const px of [-50, 50]) ctx.fillRect(px - 5, -118, 10, 104);
    ctx.fillStyle = l.color;
    ctx.beginPath(); ctx.moveTo(-72, -114); ctx.lineTo(0, -152); ctx.lineTo(72, -114); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(40,26,16,0.55)'; ctx.lineWidth = 2.6; ctx.stroke();
    ctx.strokeStyle = '#3a2c1c'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(0, -118, 34, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 3.4;
    for (let i = 0; i < 4; i++) {
      const a = time * 0.9 + i * Math.PI / 2;
      ctx.beginPath(); ctx.moveTo(0, -118);
      ctx.lineTo(Math.cos(a) * 34, -118 + Math.sin(a) * 34); ctx.stroke();
    }
    ctx.fillStyle = '#ffd23c'; ctx.beginPath(); ctx.arc(0, -118, 7, 0, Math.PI * 2); ctx.fill();
    // Queue of tiny villagers waiting for the next cabin.
    for (let i = 0; i < 3; i++) {
      const vx = -34 + i * 30, bob = Math.abs(Math.sin(time * 3 + i * 2.1)) * 3;
      ctx.fillStyle = ['#b04a6e', '#2e7f7a', '#d9a441'][i];
      ctx.beginPath(); ctx.roundRect(vx - 8, -52 - bob, 16, 34, 7); ctx.fill();
      ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.arc(vx, -60 - bob, 8, 0, Math.PI * 2); ctx.fill();
    }
  }
  const label = built ? `🚠 ${here} → ${there}` : `🚠 ${l.name} — plot`;
  ctx.font = '800 13px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, -183.5); // Quiet Labels
  ctx.fillStyle = 'rgba(16,24,20,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -196, lw, 25, 8); ctx.fill();
  ctx.fillStyle = '#ffe9a8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -183); ctx.globalAlpha = 1;
  ctx.restore();
}
function drawCabin(l, u, side, time, lit, withPlayer) {
  const q = cablePos(l, u);
  const len = cableLen(l), px = -(l.by - l.ay) / len * side, py = (l.bx - l.ax) / len * side;
  const sway = Math.sin(time * 1.7 + u * 9) * (state.weather === 'rain' ? 7 : 3.5);
  const x = q.x + px + sway, topY = q.y + py - q.lift;
  // Long shadow racing over the ground far below.
  ctx.fillStyle = 'rgba(20,30,24,0.26)';
  ctx.beginPath(); ctx.ellipse(q.x + 34, q.y + 16, 46, 11, 0, 0, Math.PI * 2); ctx.fill();
  if (lit || withPlayer) {
    const g = ctx.createRadialGradient(x, topY + 52, 4, x, topY + 52, 92);
    g.addColorStop(0, 'rgba(255,205,110,0.5)'); g.addColorStop(1, 'rgba(255,205,110,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, topY + 52, 92, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = '#3a2c1c'; ctx.lineWidth = 4.4;
  ctx.beginPath(); ctx.moveTo(x, topY); ctx.lineTo(x, topY + 30); ctx.stroke();
  ctx.fillStyle = l.color;
  ctx.beginPath(); ctx.moveTo(x - 40, topY + 34); ctx.lineTo(x, topY + 16); ctx.lineTo(x + 40, topY + 34); ctx.closePath(); ctx.fill();
  ctx.fillStyle = l.color;
  ctx.beginPath(); ctx.roundRect(x - 34, topY + 34, 68, 54, 10); ctx.fill();
  ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = lit ? '#ffe9a8' : '#cfeef7';
  ctx.beginPath(); ctx.roundRect(x - 26, topY + 42, 52, 28, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,246,224,0.92)';
  ctx.fillRect(x - 34, topY + 74, 68, 7);
  ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.moveTo(x, topY + 42); ctx.lineTo(x, topY + 72); ctx.stroke();
  if (withPlayer) S.drawTraveler(ctx, { ...state.player, x, y: topY + 96, moving: false }, time);
  else { // a passenger silhouette rides every cabin
    ctx.fillStyle = 'rgba(58,42,28,0.85)';
    ctx.beginPath(); ctx.arc(x - 12, topY + 58, 8, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.roundRect(x - 20, topY + 64, 16, 16, 6); ctx.fill();
  }
  ctx.fillStyle = '#ffd23c';
  ctx.beginPath(); ctx.arc(x + 30, topY + 92, 5.5, 0, Math.PI * 2); ctx.fill();
}
function drawCableway(l, time, lit) {
  const built = cableBuilt(l);
  const len = cableLen(l), nx = -(l.by - l.ay) / len, ny = (l.bx - l.ax) / len;
  // The cable itself: twin lines with a true sag, or a dashed survey line.
  for (const side of built ? [-11, 11] : [0]) {
    ctx.strokeStyle = built ? 'rgba(42,34,26,0.92)' : l.color;
    ctx.globalAlpha = built ? 1 : 0.4;
    ctx.lineWidth = built ? 3.2 : 2.6;
    if (!built) ctx.setLineDash([12, 12]);
    ctx.beginPath();
    for (let i = 0; i <= 28; i++) {
      const u = i / 28, q = cablePos(l, u);
      const x = q.x + nx * side, y = q.y + ny * side - q.lift;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  }
  if (built) {
    // Support towers at the third-points, lantern bulbs strung between.
    for (const u of [1 / 3, 2 / 3]) {
      const q = cablePos(l, u);
      ctx.strokeStyle = '#5d4226'; ctx.lineWidth = 7; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(q.x - 34, q.y + 8); ctx.lineTo(q.x, q.y - q.lift + 6);
      ctx.moveTo(q.x + 34, q.y + 8); ctx.lineTo(q.x, q.y - q.lift + 6);
      ctx.moveTo(q.x - 24, q.y - q.lift * 0.45); ctx.lineTo(q.x + 24, q.y - q.lift * 0.45);
      ctx.stroke(); ctx.lineCap = 'butt';
      ctx.fillStyle = l.color; ctx.beginPath(); ctx.arc(q.x, q.y - q.lift, 8, 0, Math.PI * 2); ctx.fill();
    }
    const bulbs = Math.max(4, Math.floor(len / 150));
    for (let i = 1; i < bulbs; i++) {
      const q = cablePos(l, i / bulbs);
      ctx.fillStyle = lit ? '#ffd873' : l.color;
      ctx.beginPath(); ctx.arc(q.x, q.y - q.lift + 13 + Math.sin(time * 2 + i) * 2, lit ? 5.5 : 4.4, 0, Math.PI * 2); ctx.fill();
    }
    // Three cabins out, three home — the line never sleeps.
    for (let i = 0; i < 3; i++) {
      const u = (time * 150 / len + i / 3 + (l.ax % 7) / 10) % 1;
      drawCabin(l, u, -11, time, lit, false);
      drawCabin(l, 1 - u, 11, time, lit, false);
    }
    const R = state.cable.riding;
    if (R && R.id === l.id) drawCabin(l, R.from === 'a' ? R.t : 1 - R.t, 0, time, lit, true);
  }
  drawCableStation(l, 'a', time, lit);
  drawCableStation(l, 'b', time, lit);
}

// Aqueducts of the Vale: civilization carries its water. Five stone
// channels wait as survey stakes from living water to the five far
// fields — Singing Falls to the berries, the riverbend to the
// sunflowers, Mist Lake to the pumpkins, the south bend clear across
// the steppe, and the crystal spring up to the star-herbs. (Ember
// wheat drinks from the village well.) Raise one at either sluice and
// blue water runs its arches all day: the field it feeds grows 60%
// faster, water-keepers settle along the line, and every flow pays
// coin and wheat back by morale, season and rain — winter slows the
// current to a thread. E at a built gate releases a surge into the
// crop. All five flowing make you Riverkeeper of Lantern Vale.
const AQUEDUCTS = [
  { id: 'falls-berry',       name: 'Falls–Berry Aqueduct',       srcName: 'Singing Falls Sluice', gateName: 'Berrywood Gate',  field: 'berry',        ax: 1545, ay: 585,  bx: 1110, by: 610,  coins: 110, cost: { timber: 5, iron: 3 },            color: '#6fc3d8' },
  { id: 'riverbend-sunflower', name: 'Riverbend–Sunflower Aqueduct', srcName: 'Riverbend Sluice',   gateName: 'Sunflower Gate',  field: 'sunflower',    ax: 1960, ay: 1180, bx: 1640, by: 1580, coins: 130, cost: { timber: 5, iron: 4 },            color: '#e8a81c' },
  { id: 'lake-pumpkin',      name: 'Lake–Pumpkin Aqueduct',      srcName: 'Mist Lake Sluice',     gateName: 'Pumpkin Gate',    field: 'pumpkin',      ax: 3180, ay: 2380, bx: 2900, by: 1930, coins: 150, cost: { timber: 6, iron: 4 },            color: '#e8843c' },
  { id: 'southbend-steppe',  name: 'South Bend–Steppe Aqueduct', srcName: 'South Bend Sluice',    gateName: 'Steppe Gate',     field: 'steppe-wheat', ax: 2320, ay: 2240, bx: 1420, by: 2820, coins: 190, cost: { timber: 8, iron: 5 },            color: '#d9a441' },
  { id: 'crystal-starherb',  name: 'Crystal–Star-Herb Aqueduct', srcName: 'Crystal Spring Sluice', gateName: 'Star-Herb Gate', field: 'starherb',     ax: 3650, ay: 980,  bx: 3460, by: 500,  coins: 210, cost: { timber: 5, iron: 4, crystal: 3 }, color: '#57c8c0' },
];
state.aquaDefs = AQUEDUCTS; // HUD ledger + both maps' lines and pins
const aquaBuilt = (l) => state.aqua.built.includes(l.id);
const aquaLen = (l) => Math.hypot(l.bx - l.ax, l.by - l.ay);
// The current itself: rain swells it, summer runs warm and fast,
// winter thins it to a thread under the ice.
function aquaFlow() {
  const sid = seasonOf(state.day).id;
  return (state.weather === 'rain' ? 1.5 : 1) * (sid === 'winter' ? 0.45 : sid === 'summer' ? 1.15 : 1);
}
// Irrigation: a built aqueduct hurries its own field's crop by 60%,
// stacking with the apiary bees on the same rows.
function irrigationBoost(f) {
  const l = AQUEDUCTS.find((q) => q.field === f.id);
  return l && aquaBuilt(l) ? 1.6 : 1;
}
function aquaLabel(l, end) {
  const here = end === 'a' ? l.srcName : l.gateName;
  if (!aquaBuilt(l))
    return `E — raise the ${l.name} 💧 (${costText(l.cost, l.coins)} · ${l.srcName} → ${l.gateName}, its field +60%)`;
  const cd = Math.ceil(state.aqua.surgeAt - state.elapsed);
  return cd > 0
    ? `💧 ${here} · flow ${Math.round(aquaFlow() * 100)}% · channels ${state.aqua.built.length}/5 · surge in ${cd}s`
    : `E — release a surge at the ${here} 💧 (crop +12% · flow ${Math.round(aquaFlow() * 100)}% · channels ${state.aqua.built.length}/5)`;
}
function interactAqua(l, end) {
  const A = state.aqua, p = state.player;
  if (!aquaBuilt(l)) {
    if (!canAfford(l.cost, l.coins)) {
      toast(`💧 The ${l.name} needs ${costText(l.cost, l.coins)} — gather timber and iron, then carry the water.`, 4);
      sfx('pop'); return;
    }
    payCost(l.cost, l.coins);
    A.built.push(l.id);
    for (const u of [0, 0.25, 0.5, 0.75, 1])
      burst(l.ax + (l.bx - l.ax) * u, l.ay + (l.by - l.ay) * u - 96, '#7ec8e8', 30, 190);
    state.festival.morale = clamp(state.festival.morale + 3, 0, 100);
    sfx('quest'); sfx('bell'); gainXp(25, 'aqueduct');
    toast(`💧 The ${l.name} flows (${A.built.length}/5)! Water runs ${l.srcName} → ${l.gateName} — its field grows 60% faster, morale +3.`, 5.5);
    achieve('aqua-first', 'First Water Carried');
    if (A.built.length >= 5) {
      p.coins += 200; p.earned += 200;
      for (const q of AQUEDUCTS) launchFirework((q.ax + q.bx) / 2, (q.ay + q.by) / 2 - 320);
      toast('💧✦ ALL FIVE AQUEDUCTS FLOWING — every far field in the vale drinks! You are Riverkeeper of Lantern Vale. +200 coins.', 6.5);
      achieve('aqua-all', 'Riverkeeper of Lantern Vale');
    }
    return;
  }
  if (state.elapsed < A.surgeAt) {
    toast(`💧 The sluice is still refilling — the next surge is ${Math.ceil(A.surgeAt - state.elapsed)}s away. Rain swells the flow.`, 3.4);
    sfx('pop'); return;
  }
  A.surgeAt = state.elapsed + 40; A.watered++;
  const f = FIELDS.find((q) => q.id === l.field);
  if (f && fieldActive(f)) f.growth = Math.min(1, f.growth + 0.12);
  state.festival.morale = clamp(state.festival.morale + 1, 0, 100);
  burst(l.bx, l.by - 70, '#7ec8e8', 44, 210);
  sfx('pop'); sfx('bell'); gainXp(6, 'surge');
  toast(`💧 Surge released down the ${l.name} — ${f ? f.name : 'the field'} drinks deep (+12% crop, morale +1 · surges ${A.watered}).`, 4.5);
  if (A.watered >= 10) achieve('aqua-surge-10', 'Ten Surges Released');
}
function updateAqueducts(dt) {
  if (shot) return; // screenshot poses hold still
  const A = state.aqua, p = state.player;
  if (!A.built.length) return;
  A.flowT += dt;
  if (A.flowT > 45) {
    A.flowT = 0;
    const per = Math.round((4 + state.festival.morale / 15) * aquaFlow());
    const gain = per * A.built.length;
    const wheat = Math.ceil(A.built.length / 2);
    p.coins += gain; p.earned += gain; A.earned += gain;
    state.village.stock.wheat = (state.village.stock.wheat || 0) + wheat;
    const near = AQUEDUCTS.some((l) => aquaBuilt(l)
      && (dist(p.x, p.y, l.ax, l.ay) < 1000 || dist(p.x, p.y, l.bx, l.by) < 1000));
    if (near) toast(`💧 Aqueduct water-rents +${gain} coins, +${wheat}🌾 stock (${A.built.length} channels · flow ${Math.round(aquaFlow() * 100)}%)`, 3.4);
  }
}
function drawAquaGate(l, end, time, lit) {
  const built = aquaBuilt(l);
  const x = end === 'a' ? l.ax : l.bx, y = end === 'a' ? l.ay : l.by;
  const here = end === 'a' ? l.srcName : l.gateName;
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = 'rgba(20,30,24,0.30)';
  ctx.beginPath(); ctx.ellipse(28, 18, 88, 16, 0, 0, Math.PI * 2); ctx.fill();
  if (!built) {
    // Survey stakes and a painted board where the sluice will stand.
    ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 6;
    for (const px of [-42, 42]) { ctx.beginPath(); ctx.moveTo(px, 14); ctx.lineTo(px, -92); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(-56, -92); ctx.lineTo(56, -92); ctx.stroke();
    ctx.strokeStyle = '#3c9ec9'; ctx.lineWidth = 2.6; ctx.setLineDash([7, 6]);
    ctx.strokeRect(-50, -146, 100, 52); ctx.setLineDash([]);
    plotSign('💧 AQUEDUCT PLOT', 0, -26); // Survey stakes, not billboards
  } else {
    if (lit) {
      const g = ctx.createRadialGradient(0, -86, 4, 0, -86, 122);
      g.addColorStop(0, 'rgba(150,220,255,0.42)'); g.addColorStop(1, 'rgba(150,220,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, -86, 122, 0, Math.PI * 2); ctx.fill();
    }
    // Stone sluice tower: tapered walls, arched mouth spilling water,
    // great gate-wheel turning with the current, roof in the line colour.
    ctx.fillStyle = '#c9b896';
    ctx.beginPath();
    ctx.moveTo(-40, 12); ctx.lineTo(-30, -104); ctx.lineTo(30, -104); ctx.lineTo(40, 12); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#8a7a5c'; ctx.lineWidth = 2.6; ctx.stroke();
    ctx.strokeStyle = 'rgba(122,106,76,0.65)'; ctx.lineWidth = 2;
    for (const ry of [-78, -52, -26]) { ctx.beginPath(); ctx.moveTo(-34, ry); ctx.lineTo(34, ry); ctx.stroke(); }
    ctx.fillStyle = '#1d4a63';
    ctx.beginPath(); ctx.moveTo(-17, 12); ctx.lineTo(-17, -38);
    ctx.arc(0, -38, 17, Math.PI, 0); ctx.lineTo(17, 12); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(110,195,216,0.9)';
    ctx.beginPath(); ctx.ellipse(0, 12, 30, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2.4;
    for (let i = 0; i < 3; i++) {
      const dy = ((time * 60 * aquaFlow() + i * 15) % 42);
      ctx.beginPath(); ctx.moveTo(-10 + i * 10, -34 + dy); ctx.lineTo(-10 + i * 10, -24 + dy); ctx.stroke();
    }
    ctx.fillStyle = l.color;
    ctx.beginPath(); ctx.moveTo(-46, -102); ctx.lineTo(0, -136); ctx.lineTo(46, -102); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(40,26,16,0.55)'; ctx.lineWidth = 2.6; ctx.stroke();
    ctx.strokeStyle = '#3a2c1c'; ctx.lineWidth = 4.4;
    ctx.beginPath(); ctx.arc(0, -84, 19, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      const a = time * 1.4 * aquaFlow() + i * Math.PI / 2;
      ctx.beginPath(); ctx.moveTo(0, -84);
      ctx.lineTo(Math.cos(a) * 19, -84 + Math.sin(a) * 19); ctx.stroke();
    }
    ctx.fillStyle = '#ffd23c'; ctx.beginPath(); ctx.arc(0, -84, 5, 0, Math.PI * 2); ctx.fill();
    // Water-keepers with buckets at the tower foot.
    for (let i = 0; i < 2; i++) {
      const vx = -52 + i * 104, bob = Math.abs(Math.sin(time * 3 + i * 2.4)) * 3;
      ctx.fillStyle = ['#2e7f7a', '#b04a6e'][i];
      ctx.beginPath(); ctx.roundRect(vx - 8, -36 - bob, 16, 34, 7); ctx.fill();
      ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.arc(vx, -44 - bob, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3c7ea8'; ctx.fillRect(vx + (i ? -18 : 10), -18 - bob, 9, 11);
    }
  }
  const label = built ? `💧 ${here}` : `💧 ${l.name} — plot`;
  ctx.font = '800 13px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, -169.5); // Quiet Labels
  ctx.fillStyle = 'rgba(16,24,20,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -182, lw, 25, 8); ctx.fill();
  ctx.fillStyle = '#c8f0ff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -169); ctx.globalAlpha = 1;
  ctx.restore();
}
function drawAqueduct(l, time, lit) {
  const built = aquaBuilt(l);
  const len = aquaLen(l), lift = 92;
  if (!built) {
    // Dashed survey line where the channel will run, stakes along it.
    ctx.strokeStyle = '#3c9ec9'; ctx.globalAlpha = 0.45; ctx.lineWidth = 2.6;
    ctx.setLineDash([12, 12]);
    ctx.beginPath(); ctx.moveTo(l.ax, l.ay - lift); ctx.lineTo(l.bx, l.by - lift); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 4;
    const stakes = Math.max(2, Math.floor(len / 220));
    for (let i = 1; i < stakes; i++) {
      const u = i / stakes, x = l.ax + (l.bx - l.ax) * u, y = l.ay + (l.by - l.ay) * u;
      ctx.beginPath(); ctx.moveTo(x, y + 8); ctx.lineTo(x, y - 44); ctx.stroke();
    }
  } else {
    const flow = aquaFlow();
    // Long shadow of the whole arcade on the ground below.
    ctx.strokeStyle = 'rgba(20,30,24,0.26)'; ctx.lineWidth = 26; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(l.ax + 34, l.ay + 18); ctx.lineTo(l.bx + 34, l.by + 18); ctx.stroke();
    ctx.lineCap = 'butt';
    // Stone piers with arches between, marching the whole span.
    const piers = Math.max(3, Math.round(len / 118));
    for (let i = 0; i <= piers; i++) {
      const u = i / piers, x = l.ax + (l.bx - l.ax) * u, y = l.ay + (l.by - l.ay) * u;
      ctx.fillStyle = '#c9b896';
      ctx.beginPath();
      ctx.moveTo(x - 15, y + 10); ctx.lineTo(x - 10, y - lift + 8);
      ctx.lineTo(x + 10, y - lift + 8); ctx.lineTo(x + 15, y + 10); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#8a7a5c'; ctx.lineWidth = 2.2; ctx.stroke();
      if (i < piers) {
        const u2 = (i + 1) / piers, x2 = l.ax + (l.bx - l.ax) * u2, y2 = l.ay + (l.by - l.ay) * u2;
        ctx.strokeStyle = '#b3a07c'; ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(x, y - lift + 14);
        ctx.quadraticCurveTo((x + x2) / 2, (y + y2) / 2 - lift + 52, x2, y2 - lift + 14);
        ctx.stroke();
      }
    }
    // The channel deck: stone trough, blue water ribbon running on top,
    // white current-dashes racing source to gate, lanterns on the rail.
    ctx.strokeStyle = '#a8906a'; ctx.lineWidth = 27; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(l.ax, l.ay - lift); ctx.lineTo(l.bx, l.by - lift); ctx.stroke();
    ctx.strokeStyle = lit ? '#2e7fb8' : '#2e8fc9'; ctx.lineWidth = 17;
    ctx.beginPath(); ctx.moveTo(l.ax, l.ay - lift - 3); ctx.lineTo(l.bx, l.by - lift - 3); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 4;
    ctx.setLineDash([16, 26]); ctx.lineDashOffset = -time * 90 * flow;
    ctx.beginPath(); ctx.moveTo(l.ax, l.ay - lift - 3); ctx.lineTo(l.bx, l.by - lift - 3); ctx.stroke();
    ctx.setLineDash([]); ctx.lineDashOffset = 0; ctx.lineCap = 'butt';
    const bulbs = Math.max(3, Math.floor(len / 170));
    for (let i = 1; i < bulbs; i++) {
      const u = i / bulbs, x = l.ax + (l.bx - l.ax) * u, y = l.ay + (l.by - l.ay) * u;
      ctx.fillStyle = lit ? '#ffd873' : l.color;
      ctx.beginPath(); ctx.arc(x, y - lift - 20 + Math.sin(time * 2 + i) * 2, lit ? 5.5 : 4.4, 0, Math.PI * 2); ctx.fill();
    }
    // Sparkle motes riding the current down to the field.
    for (let i = 0; i < 7; i++) {
      const u = (time * 130 * flow / len + i / 7 + (l.ax % 5) / 10) % 1;
      const x = l.ax + (l.bx - l.ax) * u, y = l.ay + (l.by - l.ay) * u;
      ctx.fillStyle = 'rgba(200,240,255,0.95)';
      ctx.beginPath(); ctx.arc(x, y - lift - 12 + Math.sin(time * 4 + i * 2) * 3, 3.4, 0, Math.PI * 2); ctx.fill();
    }
  }
  drawAquaGate(l, 'a', time, lit);
  drawAquaGate(l, 'b', time, lit);
}

// Heritage Orchards of the Vale: civilization plants for its
// grandchildren. Six orchard plots wait in six regions — Ember apples,
// Pinewood grapes, World Tree pears, Harbor citrus, Amber apricots and
// Crystal starfruit. Plant one and its trees live through the turning
// year: saplings thicken into young trees, mature crowns, then ancient
// giants whose harvests nearly double. Spring blossom and rain hurry
// the wood; summer and autumn ripen the fruit; winter rests the boughs
// under snow. Three apiaries pollinate every orchard 30% faster and
// three aqueducts water them 20% faster — the living systems feed each
// other. E tends a growing orchard (prune, water, graft) and harvests
// a ripe one into coins, food stores and morale; orchard families
// settle beside the rows. All six planted make you Keeper of the
// Heritage Orchards, and both maps pin every grove.
const ORCHARDS = [
  { id: 'ember-apple',      name: 'Ember Apple Orchard',    fruit: 'Ember Apples',    icon: '🍎', x: 260,  y: 1450, coins: 70,  cost: { timber: 4 },            color: '#d83a3a', leaf: '#3f9e4d' },
  { id: 'pine-grape',       name: 'Pinewood Grape Orchard', fruit: 'Pinewood Grapes', icon: '🍇', x: 1350, y: 980, coins: 90,  cost: { timber: 5 },            color: '#8a4f9e', leaf: '#2e7f5a' },
  { id: 'grove-pear',       name: 'World Tree Pear Orchard', fruit: 'Grove Pears',    icon: '🍐', x: 2250, y: 1250, coins: 110, cost: { timber: 5, wheat: 3 },   color: '#a8c93c', leaf: '#4fae62' },
  { id: 'harbor-citrus',    name: 'Harbor Citrus Orchard',  fruit: 'Harbor Citrus',   icon: '🍊', x: 3480, y: 1960, coins: 130, cost: { timber: 6 },            color: '#f08a1d', leaf: '#2e8f6e' },
  { id: 'steppe-apricot',   name: 'Amber Apricot Orchard',  fruit: 'Amber Apricots',  icon: '🍑', x: 880,  y: 2580, coins: 120, cost: { timber: 5, wheat: 4 },   color: '#f2a65a', leaf: '#7aa83c' },
  { id: 'crystal-starfruit', name: 'Crystal Starfruit Orchard', fruit: 'Starfruit',   icon: '⭐', x: 3980, y: 760,  coins: 180, cost: { timber: 5, crystal: 3 }, color: '#57c8c0', leaf: '#3a9e8f' },
];
state.orchardDefs = ORCHARDS; // HUD ledger + both maps' pins
const orchardPlanted = (o) => state.orchard.planted.includes(o.id);
const orchardAge = (o) => state.orchard.age[o.id] || 0;
function orchardStage(o) {
  const a = orchardAge(o);
  return a >= 3.5 ? 'ancient' : a >= 2 ? 'mature' : a >= 1 ? 'young' : 'sapling';
}
const orchardYield = (o) => ({ sapling: 0, young: 0.6, mature: 1, ancient: 1.8 })[orchardStage(o)];
// The vale's other living systems feed the trees: bees pollinate,
// aqueduct water reaches the roots.
function orchardBoost() {
  return (state.apiary.built.length >= 3 ? 1.3 : 1) * (state.aqua.built.length >= 3 ? 1.2 : 1);
}
function orchardLabel(o) {
  const O = state.orchard;
  if (!orchardPlanted(o))
    return `E — plant the ${o.name} ${o.icon} (${costText(o.cost, o.coins)} · trees grow sapling→ancient, fruit every season)`;
  const fr = O.fruit[o.id] || 0;
  if (fr >= 1) return `E — harvest ${o.fruit} ${o.icon} at the ${o.name} (${orchardStage(o)} trees · crates ${O.crates} · orchards ${O.planted.length}/6)`;
  const cd = Math.ceil(O.tendAt - state.elapsed);
  return cd > 0
    ? `${o.icon} ${o.name} · ${orchardStage(o)} trees · fruit ${Math.floor(fr * 100)}% · tended, next care in ${cd}s`
    : `E — tend the ${o.name} ${o.icon} (prune & graft · ${orchardStage(o)} trees · fruit ${Math.floor(fr * 100)}%)`;
}
function interactOrchard(o) {
  const O = state.orchard, p = state.player;
  if (!orchardPlanted(o)) {
    if (!canAfford(o.cost, o.coins)) {
      toast(`${o.icon} The ${o.name} needs ${costText(o.cost, o.coins)} — gather timber, then plant for your grandchildren.`, 4);
      sfx('pop'); return;
    }
    payCost(o.cost, o.coins);
    O.planted.push(o.id); O.age[o.id] = 0.25; O.fruit[o.id] = 0;
    burst(o.x, o.y - 80, '#7ad88a', 48, 200);
    state.festival.morale = clamp(state.festival.morale + 3, 0, 100);
    sfx('quest'); sfx('bell'); gainXp(20, 'orchard');
    toast(`${o.icon} The ${o.name} is planted (${O.planted.length}/6)! Saplings today, ancient giants for the generations after you — morale +3.`, 5.5);
    achieve('orchard-first', 'First Trees Planted');
    if (O.planted.length >= 6) {
      p.coins += 180; p.earned += 180;
      for (const q of ORCHARDS) launchFirework(q.x, q.y - 320);
      toast('🌳✦ ALL SIX HERITAGE ORCHARDS PLANTED — every region of the vale will eat from trees you raised! You are Keeper of the Heritage Orchards. +180 coins.', 6.5);
      achieve('orchard-all', 'Keeper of the Heritage Orchards');
    }
    return;
  }
  if ((O.fruit[o.id] || 0) >= 1) {
    const sid = seasonOf(state.day).id;
    const seasonPay = sid === 'autumn' ? 1.3 : sid === 'summer' ? 1.15 : 1;
    const pay = Math.round((16 + state.festival.morale / 4) * orchardYield(o) * seasonPay);
    const stores = orchardStage(o) === 'ancient' ? 4 : 2;
    O.fruit[o.id] = 0.25; O.crates++; O.harvests++;
    p.coins += pay; p.earned += pay; O.earned += pay;
    state.village.stock.wheat = (state.village.stock.wheat || 0) + stores;
    state.festival.morale = clamp(state.festival.morale + 2, 0, 100);
    burst(o.x, o.y - 110, o.color, 44, 190);
    sfx('coin'); sfx('bell'); gainXp(10, 'orchard-harvest');
    toast(`${o.icon} ${o.fruit} harvested at the ${o.name}: +${pay} coins, +${stores}🌾 food stores, morale +2 · crates ${O.crates}. The boughs keep a quarter for the birds.`, 5);
    if (O.harvests >= 10) achieve('orchard-harvest-10', 'Ten Crates of Fruit');
    return;
  }
  if (state.elapsed < O.tendAt) {
    toast(`${o.icon} The ${o.name} was just tended — ${orchardStage(o)} trees, fruit ${Math.floor((O.fruit[o.id] || 0) * 100)}%. Spring, rain, bees and aqueduct water hurry them.`, 4);
    sfx('pop'); return;
  }
  O.tendAt = state.elapsed + 20;
  O.age[o.id] = orchardAge(o) + 0.09;
  if (orchardAge(o) >= 1) O.fruit[o.id] = Math.min(1, (O.fruit[o.id] || 0) + 0.07);
  burst(o.x, o.y - 90, '#a8e88a', 30, 160);
  sfx('pop'); gainXp(4, 'orchard-tend');
  toast(`${o.icon} You prune and graft at the ${o.name} — the ${orchardStage(o)} trees answer with new shoots (fruit ${Math.floor((O.fruit[o.id] || 0) * 100)}%).`, 4);
}
function updateOrchards(dt) {
  if (shot) return; // screenshot poses hold still
  const O = state.orchard;
  if (!O.planted.length) return;
  const sid = seasonOf(state.day).id;
  const woodF = sid === 'spring' ? 1.5 : sid === 'summer' ? 1.15 : sid === 'autumn' ? 0.9 : 0.35;
  const fruitF = sid === 'autumn' ? 1.5 : sid === 'summer' ? 1.3 : sid === 'spring' ? 0.7 : 0.25;
  const boost = orchardBoost();
  for (const o of ORCHARDS) {
    if (!orchardPlanted(o)) continue;
    const before = orchardAge(o);
    O.age[o.id] = before + dt / 55 * woodF * (state.weather === 'rain' ? 1.25 : 1) * boost;
    if (before < 3.5 && O.age[o.id] >= 3.5) {
      achieve('orchard-ancient', 'Ancient Boughs');
      if (dist(state.player.x, state.player.y, o.x, o.y) < 1200)
        toast(`🌳 The ${o.name} is ANCIENT now — harvests nearly double under those boughs!`, 4.5);
    }
    if (O.age[o.id] < 1) continue; // saplings bear no fruit yet
    const fr = O.fruit[o.id] || 0;
    if (fr >= 1) continue;
    O.fruit[o.id] = Math.min(1, fr + dt / 65 * fruitF * (0.8 + state.festival.morale / 250) * boost);
    if (O.fruit[o.id] >= 1 && dist(state.player.x, state.player.y, o.x, o.y) < 1100)
      toast(`${o.icon} ${o.fruit} are ripe at the ${o.name} — E to harvest!`, 3.4);
  }
}
function drawOrchard(o, time, lit) {
  const planted = orchardPlanted(o);
  const stage = orchardStage(o), fr = state.orchard.fruit[o.id] || 0;
  const ready = planted && fr >= 1;
  const sid = state.season.id;
  ctx.save(); ctx.translate(o.x, o.y);
  // Long shadow and the tilled plot the rows stand in.
  ctx.fillStyle = 'rgba(20,30,24,0.30)';
  ctx.beginPath(); ctx.ellipse(36, 34, 168, 30, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = planted ? 'rgba(96,68,40,0.55)' : 'rgba(96,68,40,0.32)';
  ctx.beginPath(); ctx.roundRect(-158, -66, 316, 118, 26); ctx.fill();
  ctx.strokeStyle = 'rgba(70,48,28,0.5)'; ctx.lineWidth = 3;
  for (const ry of [-38, 2, 40]) { ctx.beginPath(); ctx.moveTo(-146, ry); ctx.lineTo(146, ry); ctx.stroke(); }
  // Fence posts around the plot, gate gap at the front.
  ctx.fillStyle = '#8a6a44';
  for (let i = 0; i <= 8; i++) {
    const fx = -152 + i * 38;
    ctx.fillRect(fx - 3, -72, 6, 26);
    if (Math.abs(fx) > 30) ctx.fillRect(fx - 3, 34, 6, 26);
  }
  const trees = [[-122, -30], [-42, -52], [42, -50], [124, -28], [-84, 34], [2, 44], [92, 36]];
  if (!planted) {
    // Dashed rows and potted saplings waiting for their ground.
    ctx.strokeStyle = o.color; ctx.globalAlpha = 0.55; ctx.lineWidth = 2.6; ctx.setLineDash([8, 7]);
    for (const [tx, ty] of trees) { ctx.beginPath(); ctx.arc(tx, ty - 34, 30, 0, Math.PI * 2); ctx.stroke(); }
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    for (const [tx, ty] of trees.slice(0, 4)) {
      ctx.fillStyle = '#b8643c';
      ctx.beginPath(); ctx.moveTo(tx - 11, ty + 12); ctx.lineTo(tx + 11, ty + 12); ctx.lineTo(tx + 8, ty - 4); ctx.lineTo(tx - 8, ty - 4); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#5d4226'; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.moveTo(tx, ty - 4); ctx.lineTo(tx, ty - 30); ctx.stroke();
      ctx.fillStyle = o.leaf;
      ctx.beginPath(); ctx.arc(tx, ty - 40, 13, 0, Math.PI * 2); ctx.fill();
    }
    plotSign(`${o.icon} ORCHARD PLOT`, 0, 24); // Survey stakes, not billboards
  } else {
    if (ready || lit) {
      const g = ctx.createRadialGradient(0, -80, 6, 0, -80, 190);
      g.addColorStop(0, ready ? 'rgba(255,205,110,0.42)' : 'rgba(255,205,110,0.26)');
      g.addColorStop(1, 'rgba(255,205,110,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, -80, 190, 0, Math.PI * 2); ctx.fill();
    }
    const scale = { sapling: 0.48, young: 0.72, mature: 1, ancient: 1.2 }[stage];
    trees.forEach(([tx, ty], ti) => {
      const sway = Math.sin(time * 1.1 + ti * 1.7 + o.x) * 2.4;
      const th = 78 * scale, cr = 34 * scale;
      // Gnarled trunk with two reaching branches.
      ctx.strokeStyle = '#5d4226'; ctx.lineCap = 'round';
      ctx.lineWidth = 11 * scale;
      ctx.beginPath(); ctx.moveTo(tx, ty + 14); ctx.quadraticCurveTo(tx + sway * 0.4, ty - th * 0.55, tx + sway, ty - th); ctx.stroke();
      ctx.lineWidth = 6 * scale;
      ctx.beginPath();
      ctx.moveTo(tx + sway * 0.6, ty - th * 0.72); ctx.lineTo(tx - cr * 0.75 + sway, ty - th - cr * 0.35);
      ctx.moveTo(tx + sway * 0.6, ty - th * 0.78); ctx.lineTo(tx + cr * 0.8 + sway, ty - th - cr * 0.3);
      ctx.stroke(); ctx.lineCap = 'butt';
      // Layered crown in the orchard's leaf colour.
      const cy = ty - th - cr * 0.55;
      for (const [ox, oy, rr] of [[-cr * 0.62, cr * 0.18, cr * 0.72], [cr * 0.62, cr * 0.18, cr * 0.72], [0, -cr * 0.34, cr * 0.92], [0, cr * 0.3, cr * 0.8]]) {
        ctx.fillStyle = o.leaf;
        ctx.beginPath(); ctx.arc(tx + ox + sway, cy + oy, rr, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.beginPath(); ctx.arc(tx - cr * 0.3 + sway, cy - cr * 0.45, cr * 0.5, 0, Math.PI * 2); ctx.fill();
      if (sid === 'spring') { // blossom over every crown
        ctx.fillStyle = 'rgba(255,183,213,0.9)';
        for (let i = 0; i < 8; i++) {
          ctx.beginPath();
          ctx.arc(tx + Math.sin(i * 2.4 + ti) * cr * 0.85 + sway, cy + Math.cos(i * 1.9 + ti) * cr * 0.55, 4.6 * scale + 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (sid === 'winter') { // snow resting on the boughs
        ctx.fillStyle = 'rgba(248,252,255,0.85)';
        ctx.beginPath(); ctx.ellipse(tx + sway, cy - cr * 0.72, cr * 0.85, cr * 0.24, -0.08, 0, Math.PI * 2); ctx.fill();
      }
      // Fruit ripening through the crown, count follows the season's fill.
      const n = Math.round(fr * 11);
      for (let i = 0; i < n; i++) {
        const fx = tx + Math.sin(i * 2.7 + ti * 3.1) * cr * 0.88 + sway;
        const fy = cy + Math.cos(i * 2.1 + ti) * cr * 0.62;
        ctx.fillStyle = o.color;
        ctx.beginPath(); ctx.arc(fx, fy, 6.8 * scale + 2.2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.beginPath(); ctx.arc(fx - 2, fy - 2, 1.9, 0, Math.PI * 2); ctx.fill();
      }
      // Lanterns hang in the ancient boughs after dark.
      if (lit && stage === 'ancient') {
        ctx.fillStyle = '#ffd873';
        ctx.beginPath(); ctx.arc(tx + sway, cy + cr * 0.55 + Math.sin(time * 2 + ti) * 2, 5.5, 0, Math.PI * 2); ctx.fill();
      }
    });
    // Ladder, harvest crates and the orchard keeper at the gate.
    ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 4.4;
    ctx.beginPath();
    ctx.moveTo(-128, 52); ctx.lineTo(-104, -44); ctx.moveTo(-104, 52); ctx.lineTo(-84, -44);
    for (let i = 0; i < 5; i++) { const ly = 36 - i * 19; ctx.moveTo(-124 + i * 5, ly); ctx.lineTo(-100 + i * 4, ly); }
    ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const cx2 = 104 + (i % 2) * 34, cy2 = 44 - Math.floor(i / 2) * 24;
      ctx.fillStyle = '#a8763c'; ctx.fillRect(cx2, cy2, 32, 22);
      ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 2.2; ctx.strokeRect(cx2, cy2, 32, 22);
      if (ready) { ctx.fillStyle = o.color; for (let j = 0; j < 4; j++) { ctx.beginPath(); ctx.arc(cx2 + 7 + j * 7, cy2 - 2, 4.6, 0, Math.PI * 2); ctx.fill(); } }
    }
    const bob = Math.abs(Math.sin(time * 3)) * 3;
    ctx.fillStyle = o.color;
    ctx.beginPath(); ctx.roundRect(-44, 18 - bob, 17, 36, 7); ctx.fill();
    ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.arc(-35.5, 10 - bob, 8.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8c85a'; ctx.beginPath(); ctx.ellipse(-35.5, 4 - bob, 13, 4.4, 0, 0, Math.PI * 2); ctx.fill();
  }
  const label = !planted ? `${o.icon} ${o.name} — plot`
    : ready ? `${o.icon} ${o.fruit} RIPE · ${o.name}`
    : `${o.icon} ${o.name} · ${stage} · fruit ${Math.floor(fr * 100)}%`;
  ctx.font = '800 13px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, -209.5); // Quiet Labels
  ctx.fillStyle = 'rgba(16,24,20,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -222, lw, 25, 8); ctx.fill();
  ctx.fillStyle = ready ? '#ffd23c' : '#e4ffd8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -209); ctx.globalAlpha = 1;
  ctx.restore();
}


// Ranches of the Vale: civilization keeps herds. Six pastures wait in
// six regions — Ember sheep for wool, Pinewood goats for milk, World
// Tree deer for shed antler, Harbor ducks for eggs, Amber horses for
// foals and Crystal glow-moths for silk. A founded herd is alive: it
// breeds from three head toward twelve through the turning year,
// spring lambing fastest, winter slowest, while its goods fill at a
// pace set by herd size and vale morale. Three orchards drop fallen
// fruit into every trough (+25%) and three aqueducts keep every
// pasture watered (+20%) — the living systems feed each other. E
// feeds a growing herd (a wheat sheaf from the stockpile hurries it
// most) and collects a full basket into coins and morale; ranch
// families settle by the barn. All six founded make you Master
// Herdkeeper of Lantern Vale, and both maps pin every pasture.
const RANCHES = [
  { id: 'ember-sheep',   name: 'Ember Sheepfold',       animal: 'Ember Sheep',   goods: 'Ember Wool',     icon: '🐑', kind: 'sheep', x: 1080, y: 1680, coins: 80,  cost: { timber: 5 },            color: '#e8843c', coat: '#f6ecd8' },
  { id: 'pine-goat',     name: 'Pinewood Goat Ranch',   animal: 'Pine Goats',    goods: 'Pine Goat Milk', icon: '🐐', kind: 'goat',  x: 760,  y: 430,  coins: 95,  cost: { timber: 6 },            color: '#4fae62', coat: '#d8cfc0' },
  { id: 'grove-deer',    name: 'World Tree Deer Park',  animal: 'Grove Deer',    goods: 'Shed Antlers',   icon: '🦌', kind: 'deer',  x: 2620, y: 1320, coins: 125, cost: { timber: 6, wheat: 3 },   color: '#6fc36a', coat: '#b5793f' },
  { id: 'harbor-duck',   name: 'Mist Harbor Duck Ranch', animal: 'Harbor Ducks', goods: 'Harbor Eggs',    icon: '🦆', kind: 'duck',  x: 3180, y: 2020, coins: 115, cost: { timber: 5, wheat: 3 },   color: '#3c9ec9', coat: '#f2f6f2' },
  { id: 'steppe-horse',  name: 'Amber Horse Ranch',     animal: 'Amber Horses',  goods: 'Amber Foals',    icon: '🐴', kind: 'horse', x: 1420, y: 2620, coins: 150, cost: { timber: 7, wheat: 4 },   color: '#e8a13c', coat: '#9a5a34' },
  { id: 'crystal-moth',  name: 'Crystal Silkery',       animal: 'Glow-Moths',    goods: 'Glow-Moth Silk', icon: '🦋', kind: 'moth',  x: 3680, y: 760,  coins: 190, cost: { timber: 5, crystal: 3 }, color: '#57c8c0', coat: '#a8e8e0' },
];
state.ranchDefs = RANCHES; // HUD ledger + both maps' pins
const ranchBuilt = (r) => state.ranch.built.includes(r.id);
const ranchHerd = (r) => state.ranch.herd[r.id] || 0;
// Fallen orchard fruit and aqueduct pasture-water hurry every herd.
function ranchBoost() {
  return (state.orchard.planted.length >= 3 ? 1.25 : 1) * (state.aqua.built.length >= 3 ? 1.2 : 1);
}
function ranchLabel(r) {
  const R = state.ranch;
  if (!ranchBuilt(r))
    return `E — found the ${r.name} ${r.icon} (${costText(r.cost, r.coins)} · ${r.animal} breed 3→12, ${r.goods} every season)`;
  const g = R.goods[r.id] || 0, herd = Math.floor(ranchHerd(r));
  if (g >= 1) return `E — collect ${r.goods} ${r.icon} at the ${r.name} (herd ${herd}/12 · baskets ${R.baskets} · ranches ${R.built.length}/6)`;
  const cd = Math.ceil(R.feedAt - state.elapsed);
  return cd > 0
    ? `${r.icon} ${r.name} · herd ${herd}/12 · ${r.goods} ${Math.floor(g * 100)}% · fed, next feeding in ${cd}s`
    : `E — feed the ${r.animal} ${r.icon} at the ${r.name} (1🌾 sheaf hurries most · herd ${herd}/12 · goods ${Math.floor(g * 100)}%)`;
}
function interactRanch(r) {
  const R = state.ranch, p = state.player;
  if (!ranchBuilt(r)) {
    if (!canAfford(r.cost, r.coins)) {
      toast(`${r.icon} The ${r.name} needs ${costText(r.cost, r.coins)} — gather timber, then bring the first ${r.animal} home.`, 4);
      sfx('pop'); return;
    }
    payCost(r.cost, r.coins);
    R.built.push(r.id); R.herd[r.id] = 3; R.goods[r.id] = 0.2;
    burst(r.x, r.y - 80, r.color, 48, 200);
    state.festival.morale = clamp(state.festival.morale + 3, 0, 100);
    sfx('quest'); sfx('bell'); gainXp(20, 'ranch');
    toast(`${r.icon} The ${r.name} is founded (${R.built.length}/6)! Three ${r.animal} today, a herd of twelve for the generations after you — morale +3.`, 5.5);
    achieve('ranch-first', 'First Herd Home');
    if (R.built.length >= 6) {
      p.coins += 200; p.earned += 200;
      for (const q of RANCHES) launchFirework(q.x, q.y - 320);
      toast('🐑✦ ALL SIX RANCHES FOUNDED — wool, milk, antler, eggs, foals and silk from every region! You are Master Herdkeeper of Lantern Vale. +200 coins.', 6.5);
      achieve('ranch-all', 'Master Herdkeeper of Lantern Vale');
    }
    return;
  }
  if ((R.goods[r.id] || 0) >= 1) {
    const sid = seasonOf(state.day).id;
    const seasonPay = sid === 'autumn' ? 1.25 : sid === 'spring' ? 1.15 : 1;
    const pay = Math.round((10 + ranchHerd(r) * 2.2 + state.festival.morale / 5) * seasonPay);
    R.goods[r.id] = 0.15; R.baskets++; R.collects++;
    p.coins += pay; p.earned += pay; R.earned += pay;
    state.festival.morale = clamp(state.festival.morale + 2, 0, 100);
    burst(r.x, r.y - 110, r.color, 44, 190);
    sfx('coin'); sfx('bell'); gainXp(10, 'ranch-collect');
    toast(`${r.icon} ${r.goods} collected at the ${r.name}: +${pay} coins, morale +2 · baskets ${R.baskets}. The herd of ${Math.floor(ranchHerd(r))} keeps grazing.`, 5);
    if (R.collects >= 10) achieve('ranch-collect-10', 'Ten Baskets Gathered');
    return;
  }
  if (state.elapsed < R.feedAt) {
    toast(`${r.icon} The ${r.animal} were just fed — herd ${Math.floor(ranchHerd(r))}/12, ${r.goods} ${Math.floor((R.goods[r.id] || 0) * 100)}%. Spring, orchard windfalls and aqueduct water hurry them.`, 4);
    sfx('pop'); return;
  }
  R.feedAt = state.elapsed + 20;
  const sheaf = (state.village.stock.wheat || 0) >= 1;
  if (sheaf) state.village.stock.wheat--;
  R.herd[r.id] = Math.min(12, ranchHerd(r) + (sheaf ? 0.4 : 0.16));
  R.goods[r.id] = Math.min(1, (R.goods[r.id] || 0) + (sheaf ? 0.1 : 0.04));
  burst(r.x, r.y - 70, '#ffe9a8', 30, 160);
  sfx('pop'); gainXp(4, 'ranch-feed');
  toast(sheaf
    ? `${r.icon} You scatter a wheat sheaf at the ${r.name} — the ${r.animal} crowd the trough (herd ${Math.floor(ranchHerd(r))}/12, goods ${Math.floor(R.goods[r.id] * 100)}%).`
    : `${r.icon} You hand-feed the ${r.animal} at the ${r.name} — bring 🌾 wheat sheaves to hurry them most (herd ${Math.floor(ranchHerd(r))}/12).`, 4.5);
}
function updateRanches(dt) {
  if (shot) return; // screenshot poses hold still
  const R = state.ranch;
  if (!R.built.length) return;
  const sid = seasonOf(state.day).id;
  const breedF = sid === 'spring' ? 1.6 : sid === 'summer' ? 1.1 : sid === 'autumn' ? 0.9 : 0.45;
  const goodsF = sid === 'spring' ? 1.25 : sid === 'autumn' ? 1.2 : sid === 'summer' ? 1.1 : 0.6;
  const boost = ranchBoost();
  for (const r of RANCHES) {
    if (!ranchBuilt(r)) continue;
    const before = ranchHerd(r);
    if (before < 12) {
      R.herd[r.id] = Math.min(12, before + dt / 65 * breedF * (0.8 + state.festival.morale / 250) * boost);
      if (Math.floor(R.herd[r.id]) > Math.floor(before)) {
        R.births++;
        if (R.herd[r.id] >= 12) achieve('ranch-herd-12', 'A Herd of Twelve');
        if (dist(state.player.x, state.player.y, r.x, r.y) < 1100)
          toast(`${r.icon} New young at the ${r.name} — the herd is ${Math.floor(R.herd[r.id])} strong!`, 3.6);
      }
    }
    const g = R.goods[r.id] || 0;
    if (g >= 1) continue;
    R.goods[r.id] = Math.min(1, g + dt / 60 * (0.5 + ranchHerd(r) / 14) * goodsF * (0.8 + state.festival.morale / 250) * boost);
    if (R.goods[r.id] >= 1 && dist(state.player.x, state.player.y, r.x, r.y) < 1100)
      toast(`${r.icon} ${r.goods} are ready at the ${r.name} — E to collect!`, 3.4);
  }
}
function drawRanchAnimal(r, x, y, s, face, time, i) {
  const bob = Math.abs(Math.sin(time * 2.6 + i * 1.9)) * 2.2 * s;
  const graze = Math.sin(time * 0.7 + i * 2.3) > 0.45 ? 5 * s : 0; // heads dip to the grass
  ctx.save(); ctx.translate(x, y - bob); ctx.scale(face * s, s);
  ctx.fillStyle = 'rgba(20,30,24,0.28)';
  ctx.beginPath(); ctx.ellipse(6, 16 + bob / s, 24, 6, 0, 0, Math.PI * 2); ctx.fill();
  if (r.kind === 'moth') {
    // Glow-moths hover over their silk frames, wings a blur of teal light.
    const flap = Math.sin(time * 14 + i * 2.1) * 0.65;
    ctx.fillStyle = 'rgba(120,232,220,0.85)';
    for (const side of [-1, 1]) {
      ctx.save(); ctx.rotate(side * (0.5 + flap * 0.4));
      ctx.beginPath(); ctx.ellipse(side * 15, -12, 16, 8, side * -0.5, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    ctx.fillStyle = '#2e6e6a';
    ctx.beginPath(); ctx.ellipse(0, -6, 6, 11, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c8fff4';
    ctx.beginPath(); ctx.arc(0, -18, 4.6, 0, Math.PI * 2); ctx.fill();
    ctx.restore(); return;
  }
  // Legs first, then the body every species shares, then its signature.
  ctx.strokeStyle = r.kind === 'sheep' || r.kind === 'duck' ? '#5a4632' : '#6e4a2c';
  ctx.lineWidth = r.kind === 'horse' ? 5 : 3.6; ctx.lineCap = 'round';
  const legY = r.kind === 'duck' ? 12 : 15;
  for (const lx of [-13, -6, 8, 15]) {
    ctx.beginPath(); ctx.moveTo(lx, 4); ctx.lineTo(lx + Math.sin(time * 2.6 + i + lx) * 1.6, legY); ctx.stroke();
  }
  ctx.lineCap = 'butt';
  ctx.fillStyle = r.coat;
  ctx.beginPath(); ctx.ellipse(0, -4, r.kind === 'horse' ? 27 : 21, r.kind === 'horse' ? 15 : 12.5, 0, 0, Math.PI * 2); ctx.fill();
  if (r.kind === 'sheep') {
    // A cloud of wool: overlapping puffs, dark face peeking out.
    ctx.fillStyle = '#fff8ea';
    for (const [ox, oy, rr] of [[-14, -10, 10], [-4, -16, 12], [7, -15, 11], [15, -8, 9], [0, -6, 12]])
      { ctx.beginPath(); ctx.arc(ox, oy, rr, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#4a3826';
    ctx.beginPath(); ctx.ellipse(24, -8 + graze, 7, 6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(19, -14 + graze, 5, 3, -0.6, 0, Math.PI * 2); ctx.fill();
  } else if (r.kind === 'goat') {
    ctx.fillStyle = '#b8ab96';
    ctx.beginPath(); ctx.ellipse(-2, -8, 15, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#8a7a5e'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(16, -10); ctx.lineTo(23, -20 + graze); ctx.stroke(); // neck
    ctx.fillStyle = r.coat;
    ctx.beginPath(); ctx.ellipse(26, -21 + graze, 7.5, 5.5, 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 2.6; // swept-back horns
    ctx.beginPath(); ctx.arc(21, -27 + graze, 7, -0.4, 2.2); ctx.stroke();
    ctx.fillStyle = '#8a7a5e'; // beard
    ctx.beginPath(); ctx.moveTo(29, -16 + graze); ctx.lineTo(33, -16 + graze); ctx.lineTo(31, -8 + graze); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#8a7a5e'; ctx.lineWidth = 3; // tail up
    ctx.beginPath(); ctx.moveTo(-20, -10); ctx.lineTo(-26, -20); ctx.stroke();
  } else if (r.kind === 'deer') {
    ctx.fillStyle = 'rgba(255,244,220,0.85)'; // spots
    for (const [ox, oy] of [[-10, -8], [0, -12], [8, -6], [-4, -2]])
      { ctx.beginPath(); ctx.arc(ox, oy, 2.6, 0, Math.PI * 2); ctx.fill(); }
    ctx.strokeStyle = r.coat; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(15, -10); ctx.lineTo(24, -24 + graze); ctx.stroke(); ctx.lineCap = 'butt';
    ctx.fillStyle = r.coat;
    ctx.beginPath(); ctx.ellipse(27, -26 + graze, 8, 5.5, 0.35, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#e8d9b8'; ctx.lineWidth = 2.4; // branching antlers
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(24 + side * 3, -30 + graze); ctx.lineTo(20 + side * 7, -44 + graze);
      ctx.moveTo(22 + side * 5, -37 + graze); ctx.lineTo(15 + side * 8, -41 + graze);
      ctx.moveTo(21 + side * 6, -41 + graze); ctx.lineTo(26 + side * 6, -48 + graze);
      ctx.stroke();
    }
  } else if (r.kind === 'duck') {
    ctx.fillStyle = '#2e8f7a'; // teal head, orange bill
    ctx.beginPath(); ctx.arc(19, -16 + graze * 0.6, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f08a1d';
    ctx.beginPath(); ctx.ellipse(28, -14 + graze * 0.6, 6, 3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#cfe0dc'; // folded wing
    ctx.beginPath(); ctx.ellipse(-2, -6, 13, 7, -0.25, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = r.coat; // tail flick
    ctx.beginPath(); ctx.moveTo(-19, -8); ctx.lineTo(-29, -16); ctx.lineTo(-17, -2); ctx.closePath(); ctx.fill();
  } else if (r.kind === 'horse') {
    ctx.strokeStyle = '#5d3a20'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(20, -12); ctx.quadraticCurveTo(30, -26, 36, -30 + graze); ctx.stroke(); ctx.lineCap = 'butt';
    ctx.fillStyle = r.coat;
    ctx.beginPath(); ctx.ellipse(40, -29 + graze, 10, 6, 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(33, -36 + graze); ctx.lineTo(36, -44 + graze); ctx.lineTo(39, -35 + graze); ctx.closePath(); ctx.fill(); // ear
    ctx.strokeStyle = '#3c2412'; ctx.lineWidth = 6; ctx.lineCap = 'round'; // mane + tail
    ctx.beginPath(); ctx.moveTo(34, -34 + graze); ctx.quadraticCurveTo(24, -22, 18, -12); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-26, -12); ctx.quadraticCurveTo(-34, 0, -31, 14 + Math.sin(time * 3 + i) * 3); ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.fillStyle = r.color; // ranch blanket in the region colour
    ctx.beginPath(); ctx.roundRect(-11, -19, 22, 13, 4); ctx.fill();
  }
  ctx.restore();
}
function drawRanch(r, time, lit) {
  const built = ranchBuilt(r);
  const herd = ranchHerd(r), g = state.ranch.goods[r.id] || 0;
  const ready = built && g >= 1;
  ctx.save(); ctx.translate(r.x, r.y);
  // Long shadow and the pasture itself, saturated against the meadow.
  ctx.fillStyle = 'rgba(20,30,24,0.30)';
  ctx.beginPath(); ctx.ellipse(40, 52, 185, 32, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = built ? 'rgba(92,188,66,0.66)' : 'rgba(92,188,66,0.36)';
  ctx.beginPath(); ctx.roundRect(-172, -72, 344, 138, 30); ctx.fill();
  ctx.strokeStyle = built ? 'rgba(46,110,40,0.75)' : 'rgba(46,110,40,0.4)'; ctx.lineWidth = 3.4; ctx.stroke();
  ctx.fillStyle = 'rgba(255,240,170,0.35)'; // worn grazing patches
  for (const [ox, oy] of [[-90, 26], [30, -34], [110, 30], [-30, 44]])
    { ctx.beginPath(); ctx.ellipse(ox, oy, 44, 13, 0.2, 0, Math.PI * 2); ctx.fill(); }
  if (r.kind === 'duck') { // the ducks' pond, inside the fence where it belongs
    ctx.fillStyle = '#4fb3d8';
    ctx.beginPath(); ctx.ellipse(96, 18, 62, 24, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.ellipse(78, 10, 26, 7, -0.2, 0, Math.PI * 2); ctx.fill();
  }
  // Split-rail fence all round, gate gap at the front.
  ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  for (const ry of [-72, 58]) {
    ctx.beginPath();
    if (ry > 0) { ctx.moveTo(-172, ry); ctx.lineTo(-34, ry); ctx.moveTo(34, ry); ctx.lineTo(172, ry); }
    else { ctx.moveTo(-172, ry); ctx.lineTo(172, ry); }
    ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(-172, -72); ctx.lineTo(-172, 58); ctx.moveTo(172, -72); ctx.lineTo(172, 58); ctx.stroke();
  ctx.lineCap = 'butt'; ctx.fillStyle = '#6e4a2c';
  for (let i = 0; i <= 8; i++) {
    const fx = -172 + i * 43;
    ctx.fillRect(fx - 3.4, -84, 7, 30);
    if (Math.abs(fx) > 34) ctx.fillRect(fx - 3.4, 44, 7, 30);
  }
  if (!built) {
    ctx.strokeStyle = r.color; ctx.globalAlpha = 0.6; ctx.lineWidth = 2.6; ctx.setLineDash([9, 7]);
    ctx.beginPath(); ctx.roundRect(-150, -56, 300, 100, 22); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    for (const hx of [-110, 118]) { // hay bales waiting for their herd
      ctx.fillStyle = '#e8c85a'; ctx.beginPath(); ctx.arc(hx, 30, 17, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#b8943c'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(hx, 30, 10, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(hx, 30, 4, 0, Math.PI * 2); ctx.stroke();
    }
    plotSign(`${r.icon} RANCH PLOT`, 0, 21); // Survey stakes, not billboards
  } else {
    if (ready || lit) {
      const gr = ctx.createRadialGradient(0, -70, 6, 0, -70, 205);
      gr.addColorStop(0, ready ? 'rgba(255,205,110,0.42)' : 'rgba(255,205,110,0.26)');
      gr.addColorStop(1, 'rgba(255,205,110,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, -70, 205, 0, Math.PI * 2); ctx.fill();
    }
    // The barn: tall, region-roofed, lantern over the door after dark.
    ctx.fillStyle = 'rgba(20,30,24,0.28)';
    ctx.beginPath(); ctx.ellipse(-108, 34, 66, 14, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#a86a44'; ctx.fillRect(-158, -66, 96, 96);
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    for (let i = 1; i < 4; i++) ctx.fillRect(-158 + i * 24, -66, 3, 96);
    ctx.fillStyle = r.color;
    ctx.beginPath(); ctx.moveTo(-168, -64); ctx.lineTo(-110, -122); ctx.lineTo(-52, -64); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath(); ctx.moveTo(-168, -64); ctx.lineTo(-110, -122); ctx.lineTo(-96, -64); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5d3a20'; ctx.fillRect(-130, -34, 40, 64); // barn door
    ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 3;
    ctx.strokeRect(-130, -34, 40, 64);
    ctx.beginPath(); ctx.moveTo(-130, -34); ctx.lineTo(-90, 30); ctx.moveTo(-90, -34); ctx.lineTo(-130, 30); ctx.stroke();
    ctx.fillStyle = lit || ready ? '#ffd873' : '#cfe8f2'; // hayloft window
    ctx.beginPath(); ctx.roundRect(-122, -92, 24, 22, 4); ctx.fill();
    ctx.strokeStyle = '#5d3a20'; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.font = '19px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(r.icon, -110, -106);
    // Trough and hay bales by the gate.
    ctx.fillStyle = '#6e4a2c'; ctx.beginPath(); ctx.roundRect(-34, 34, 68, 16, 5); ctx.fill();
    ctx.fillStyle = '#57b8d8'; ctx.beginPath(); ctx.roundRect(-29, 37, 58, 8, 4); ctx.fill();
    for (const hx of [128, 152]) {
      ctx.fillStyle = '#e8c85a'; ctx.beginPath(); ctx.arc(hx, 38, 15, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#b8943c'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(hx, 38, 8.5, 0, Math.PI * 2); ctx.stroke();
    }
    if (r.kind === 'moth') { // silk frames the moths work between
      ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 4;
      for (const fx of [-6, 66, 132]) {
        ctx.beginPath(); ctx.moveTo(fx, 26); ctx.lineTo(fx, -52); ctx.moveTo(fx + 34, 26); ctx.lineTo(fx + 34, -52);
        ctx.moveTo(fx, -52); ctx.lineTo(fx + 34, -52); ctx.stroke();
        ctx.fillStyle = 'rgba(200,255,244,0.5)';
        ctx.beginPath(); ctx.roundRect(fx + 3, -48, 28, 62, 8); ctx.fill();
      }
    }
    // The herd itself: count follows the living herd, young ones small.
    const spots = [[-6, -30], [58, -44], [118, -26], [24, 8], [92, 16], [-34, 16], [140, -52], [52, -8], [112, 44]];
    const n = Math.max(3, Math.min(9, Math.round(herd)));
    for (let i = 0; i < n; i++) {
      const [sx, sy] = spots[i];
      const wander = Math.sin(time * 0.35 + i * 2.7 + r.x) * 13;
      const young = i >= n - Math.max(1, Math.floor(herd / 4));
      const s = (r.kind === 'horse' ? 1.3 : r.kind === 'duck' ? 1.0 : 1.18) * (young ? 0.58 : 1);
      drawRanchAnimal(r, sx + wander, sy + Math.cos(time * 0.3 + i * 1.8) * 5, s, wander >= 0 ? 1 : -1, time, i + r.x % 7);
    }
    // The ranch keeper at the gate, basket ready when goods are full.
    const bob = Math.abs(Math.sin(time * 3)) * 3;
    ctx.fillStyle = r.color;
    ctx.beginPath(); ctx.roundRect(38, 16 - bob, 17, 36, 7); ctx.fill();
    ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.arc(46.5, 8 - bob, 8.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8c85a'; ctx.beginPath(); ctx.ellipse(46.5, 2 - bob, 13, 4.4, 0, 0, Math.PI * 2); ctx.fill();
    if (ready) {
      ctx.fillStyle = '#a8763c'; ctx.beginPath(); ctx.roundRect(56, 34 - bob, 26, 18, 4); ctx.fill();
      ctx.fillStyle = '#fff3d8';
      for (let j = 0; j < 3; j++) { ctx.beginPath(); ctx.arc(63 + j * 7, 33 - bob, 4.6, 0, Math.PI * 2); ctx.fill(); }
    }
  }
  const label = !built ? `${r.icon} ${r.name} — plot`
    : ready ? `${r.icon} ${r.goods} READY · ${r.name}`
    : `${r.icon} ${r.name} · herd ${Math.floor(herd)}/12 · goods ${Math.floor(g * 100)}%`;
  ctx.font = '800 13px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, -145.5); // Quiet Labels
  ctx.fillStyle = 'rgba(16,24,20,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -158, lw, 25, 8); ctx.fill();
  ctx.fillStyle = ready ? '#ffd23c' : '#e4ffd8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -145); ctx.globalAlpha = 1;
  ctx.restore();
}

// Mines of the Vale: civilization goes underground. Six seams wait in
// six regions — Ember iron, Pinewood copper, Starfall star-metal,
// Crystal Deep crystal, Grove root-amber and Amber Steppe gold. A
// sunk shaft is alive: it deepens from level I toward V as the
// miners work, and every level fills the ore cart faster and richer
// through the turning year (summer hauls fastest, winter slowest at
// the surface). The vale's other systems feed the deep: the railway
// hauls ore (+25%), three power plants run electric winches (+20%)
// and Metallurgy smelts cleaner (+15%). E swings your own pick to
// hurry a cart, and empties a full one into the village stockpile
// and coins; miner families settle by the headframe. All six sunk
// make you Master of the Deep, and both maps pin every seam.
const MINES = [
  { id: 'ember-iron',    name: 'Ember Iron Mine',      ore: 'Ember Iron',    icon: '⛏', res: 'iron',    x: 1850, y: 1900, coins: 90,  cost: { timber: 6 },             color: '#e8843c', rock: '#8a5a44' },
  { id: 'pine-copper',   name: 'Pinewood Copper Mine', ore: 'Pine Copper',   icon: '🟠', res: 'iron',    x: 1080, y: 420,  coins: 105, cost: { timber: 7 },             color: '#4fae62', rock: '#6e7a6a' },
  { id: 'star-metal',    name: 'Starfall Star-Metal Mine', ore: 'Star-Metal', icon: '🌟', res: 'star',   x: 1950, y: 380,  coins: 170, cost: { timber: 6, iron: 4 },    color: '#7a6fd0', rock: '#7a7f96' },
  { id: 'crystal-deep',  name: 'Crystal Deep Mine',    ore: 'Deep Crystal',  icon: '💎', res: 'crystal', x: 4080, y: 1850, coins: 185, cost: { timber: 6, crystal: 3 }, color: '#57c8c0', rock: '#5a7a8a' },
  { id: 'grove-amber',   name: 'Grove Root-Amber Mine', ore: 'Root Amber',   icon: '🟡', res: 'crystal', x: 2380, y: 1780, coins: 140, cost: { timber: 7, wheat: 3 },   color: '#6fc36a', rock: '#7a6a4a' },
  { id: 'steppe-gold',   name: 'Amber Gold Mine',      ore: 'Amber Gold',    icon: '✨', res: 'star',    x: 1250, y: 3020, coins: 200, cost: { timber: 7, iron: 4 },    color: '#e8a13c', rock: '#9a7a4a' },
];
state.mineDefs = MINES; // HUD ledger + both maps' pins
const mineBuilt = (m) => state.mine.built.includes(m.id);
const mineDepth = (m) => state.mine.depth[m.id] || 0;
// Railway haulage, electric winches and clean smelting hurry the deep.
function mineBoost() {
  return (state.village.railway ? 1.25 : 1)
    * (state.energy.built.length >= 3 ? 1.2 : 1)
    * (hasTech('metal') ? 1.15 : 1);
}
function mineLabel(m) {
  const M = state.mine;
  if (!mineBuilt(m))
    return `E — sink the ${m.name} ${m.icon} (${costText(m.cost, m.coins)} · ${m.ore} carts feed the stockpile, shaft deepens I→V)`;
  const o = M.ore[m.id] || 0, d = Math.max(1, Math.floor(mineDepth(m)));
  if (o >= 1) return `E — empty the ${m.ore} cart ${m.icon} at the ${m.name} (depth ${ROMAN[d]} · carts ${M.carts} · mines ${M.built.length}/6)`;
  const cd = Math.ceil(M.swingAt - state.elapsed);
  return cd > 0
    ? `${m.icon} ${m.name} · depth ${ROMAN[d]}/V · cart ${Math.floor(o * 100)}% · pick resting ${cd}s`
    : `E — swing your pick ${m.icon} at the ${m.name} (hurry the cart · depth ${ROMAN[d]}/V · cart ${Math.floor(o * 100)}%)`;
}
function interactMine(m) {
  const M = state.mine, p = state.player;
  if (!mineBuilt(m)) {
    if (!canAfford(m.cost, m.coins)) {
      toast(`${m.icon} The ${m.name} needs ${costText(m.cost, m.coins)} — gather timber, then sink the first shaft into the ${m.ore} seam.`, 4);
      sfx('pop'); return;
    }
    payCost(m.cost, m.coins);
    M.built.push(m.id); M.depth[m.id] = 1; M.ore[m.id] = 0.25;
    burst(m.x, m.y - 90, m.color, 48, 200);
    state.festival.morale = clamp(state.festival.morale + 3, 0, 100);
    sfx('quest'); sfx('bell'); gainXp(20, 'mine');
    toast(`${m.icon} The ${m.name} is sunk (${M.built.length}/6)! Lanterns in the deep, ${m.ore} on the first cart — morale +3.`, 5.5);
    achieve('mine-first', 'First Shaft Sunk');
    if (M.built.length >= 6) {
      p.coins += 220; p.earned += 220;
      for (const q of MINES) launchFirework(q.x, q.y - 340);
      toast('⛏✦ ALL SIX MINES SUNK — iron, copper, star-metal, crystal, amber and gold from every region! You are Master of the Deep of Lantern Vale. +220 coins.', 6.5);
      achieve('mine-all', 'Master of the Deep of Lantern Vale');
    }
    return;
  }
  if ((M.ore[m.id] || 0) >= 1) {
    const d = Math.max(1, Math.floor(mineDepth(m)));
    const sid = seasonOf(state.day).id;
    const seasonPay = sid === 'summer' ? 1.2 : sid === 'autumn' ? 1.1 : 1;
    const pay = Math.round((12 + d * 7 + state.festival.morale / 5) * seasonPay);
    const stockN = 1 + Math.floor(d / 2);
    state.village.stock[m.res] = (state.village.stock[m.res] || 0) + stockN;
    M.ore[m.id] = 0.12; M.carts++; M.collects++;
    p.coins += pay; p.earned += pay; M.earned += pay;
    state.festival.morale = clamp(state.festival.morale + 1, 0, 100);
    burst(m.x, m.y - 110, m.color, 44, 190);
    sfx('coin'); sfx('bell'); gainXp(10, 'mine-collect');
    toast(`${m.icon} ${m.ore} cart emptied at the ${m.name}: +${pay} coins, +${stockN} ${m.res} stock, morale +1 · carts ${M.carts}. Depth ${ROMAN[d]} keeps giving.`, 5);
    if (M.collects >= 10) achieve('mine-collect-10', 'Ten Carts Hauled');
    return;
  }
  if (state.elapsed < M.swingAt) {
    toast(`${m.icon} Your pick arm rests — depth ${ROMAN[Math.max(1, Math.floor(mineDepth(m)))]}/V, cart ${Math.floor((M.ore[m.id] || 0) * 100)}%. Railway, winches and Metallurgy hurry the deep.`, 4);
    sfx('pop'); return;
  }
  M.swingAt = state.elapsed + 18; M.dug++;
  M.ore[m.id] = Math.min(1, (M.ore[m.id] || 0) + 0.09);
  M.depth[m.id] = Math.min(5, mineDepth(m) + 0.04);
  burst(m.x - 30, m.y - 60, '#ffe9a8', 30, 160);
  sfx('pop'); gainXp(4, 'mine-swing');
  toast(`${m.icon} Pick rings on ${m.ore} at the ${m.name} — cart ${Math.floor(M.ore[m.id] * 100)}%, shaft deepening toward ${ROMAN[Math.min(5, Math.floor(mineDepth(m)) + 1)]}.`, 4.5);
}
function updateMines(dt) {
  if (shot) return; // screenshot poses hold still
  const M = state.mine;
  if (!M.built.length) return;
  const sid = seasonOf(state.day).id;
  const seasonF = sid === 'summer' ? 1.3 : sid === 'spring' ? 1.1 : sid === 'autumn' ? 1.0 : 0.6;
  const boost = mineBoost();
  for (const m of MINES) {
    if (!mineBuilt(m)) continue;
    const before = mineDepth(m);
    if (before < 5) {
      M.depth[m.id] = Math.min(5, before + dt / 260 * boost * (0.8 + state.festival.morale / 250));
      if (Math.floor(M.depth[m.id]) > Math.floor(before)) {
        if (M.depth[m.id] >= 5) achieve('mine-depth-5', 'Five Levels Deep');
        if (dist(state.player.x, state.player.y, m.x, m.y) < 1100)
          toast(`${m.icon} The ${m.name} breaks through to depth ${ROMAN[Math.floor(M.depth[m.id])]} — richer ${m.ore} below!`, 3.8);
      }
    }
    const o = M.ore[m.id] || 0;
    if (o >= 1) continue;
    M.ore[m.id] = Math.min(1, o + dt / 55 * (0.55 + mineDepth(m) * 0.24) * seasonF * (0.8 + state.festival.morale / 250) * boost);
    if (M.ore[m.id] >= 1 && dist(state.player.x, state.player.y, m.x, m.y) < 1100)
      toast(`${m.icon} A full ${m.ore} cart rolls out of the ${m.name} — E to empty it!`, 3.4);
  }
}
function drawMine(m, time, lit) {
  const built = mineBuilt(m);
  const depth = mineDepth(m), o = state.mine.ore[m.id] || 0;
  const ready = built && o >= 1;
  ctx.save(); ctx.translate(m.x, m.y);
  // Long shadow, worked earth and the rocky hill the seam hides in.
  ctx.fillStyle = 'rgba(20,30,24,0.30)';
  ctx.beginPath(); ctx.ellipse(46, 58, 195, 34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = built ? 'rgba(146,112,76,0.55)' : 'rgba(146,112,76,0.34)';
  ctx.beginPath(); ctx.roundRect(-180, -66, 360, 132, 30); ctx.fill();
  ctx.strokeStyle = built ? 'rgba(94,66,40,0.75)' : 'rgba(94,66,40,0.4)'; ctx.lineWidth = 3.4; ctx.stroke();
  // The hill: layered rock strata in the region's stone.
  ctx.fillStyle = m.rock;
  ctx.beginPath();
  ctx.moveTo(-168, 46); ctx.lineTo(-128, -58); ctx.lineTo(-64, -118); ctx.lineTo(6, -142);
  ctx.lineTo(76, -104); ctx.lineTo(132, -40); ctx.lineTo(162, 46); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath();
  ctx.moveTo(-128, -58); ctx.lineTo(-64, -118); ctx.lineTo(6, -142); ctx.lineTo(-6, -40);
  ctx.lineTo(-72, 6); ctx.lineTo(-118, 30); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(40,28,18,0.28)'; // shaded foot of the hill
  ctx.beginPath();
  ctx.moveTo(-168, 46); ctx.lineTo(-140, -2); ctx.lineTo(150, -14); ctx.lineTo(162, 46);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(40,28,18,0.45)'; ctx.lineWidth = 3.4;
  for (const [sx, sy, ex, ey] of [[-140, -6, -40, -30], [-96, -66, 30, -88], [36, -104, 116, -52], [-52, 22, 84, -6]]) {
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
  }
  // Ore veins glinting through the rock face.
  for (let i = 0; i < 7; i++) {
    const vx = -118 + (i * 37) % 230, vy = -96 + ((i * 53) % 110);
    const glint = 0.55 + Math.sin(time * 2.4 + i * 1.7 + m.x) * 0.35;
    ctx.globalAlpha = built ? glint : glint * 0.7;
    ctx.fillStyle = m.color;
    ctx.beginPath();
    ctx.moveTo(vx, vy - 9); ctx.lineTo(vx + 6, vy); ctx.lineTo(vx, vy + 9); ctx.lineTo(vx - 6, vy);
    ctx.closePath(); ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (!built) {
    ctx.strokeStyle = m.color; ctx.globalAlpha = 0.6; ctx.lineWidth = 2.6; ctx.setLineDash([9, 7]);
    ctx.beginPath(); ctx.roundRect(-158, -52, 316, 104, 22); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    // A pick stuck in the spoil, waiting for its miners.
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(96, 44); ctx.lineTo(118, 2); ctx.stroke();
    ctx.strokeStyle = '#9aa4ae'; ctx.lineWidth = 4.4;
    ctx.beginPath(); ctx.moveTo(98, -4); ctx.quadraticCurveTo(120, -14, 140, -2); ctx.stroke();
    ctx.lineCap = 'butt';
    plotSign(`${m.icon} MINE PLOT`, 0, 21); // Survey stakes, not billboards
  } else {
    if (ready || lit) {
      const gr = ctx.createRadialGradient(0, -60, 6, 0, -60, 215);
      gr.addColorStop(0, ready ? 'rgba(255,205,110,0.42)' : 'rgba(255,205,110,0.26)');
      gr.addColorStop(1, 'rgba(255,205,110,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, -60, 215, 0, Math.PI * 2); ctx.fill();
    }
    // The adit: a timber-framed tunnel mouth, lantern glow inside.
    ctx.fillStyle = '#17110c';
    ctx.beginPath();
    ctx.moveTo(-52, 48); ctx.lineTo(-52, -34); ctx.quadraticCurveTo(0, -84, 52, -34);
    ctx.lineTo(52, 48); ctx.closePath(); ctx.fill();
    const glow = ctx.createRadialGradient(0, 6, 4, 0, 6, 62);
    glow.addColorStop(0, 'rgba(255,196,92,0.85)'); glow.addColorStop(1, 'rgba(255,196,92,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, 6, 62, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 9; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-58, 50); ctx.lineTo(-58, -30); ctx.moveTo(58, 50); ctx.lineTo(58, -30); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-66, -32); ctx.lineTo(66, -32); ctx.stroke();
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(-58, -30); ctx.lineTo(-20, -62); ctx.moveTo(58, -30); ctx.lineTo(20, -62); ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.font = '20px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(m.icon, 0, -48);
    // Depth pips over the lintel: one lantern per level sunk.
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i < Math.floor(depth) ? '#ffd23c' : 'rgba(242,227,194,0.4)';
      ctx.beginPath(); ctx.arc(-36 + i * 18, -76, 5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 1.6; ctx.stroke();
    }
    // Headframe tower with its turning winch wheel and cable.
    ctx.strokeStyle = '#5d3a20'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(104, 48); ctx.lineTo(128, -118); ctx.lineTo(152, 48);
    ctx.moveTo(112, -34); ctx.lineTo(144, -34); ctx.moveTo(118, -76); ctx.lineTo(138, -76);
    ctx.stroke(); ctx.lineCap = 'butt';
    const wheelA = time * (ready ? 0.4 : 1.6);
    ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 4.4;
    ctx.beginPath(); ctx.arc(128, -126, 17, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 4; i++) {
      const a = wheelA + i * Math.PI / 2;
      ctx.beginPath(); ctx.moveTo(128, -126);
      ctx.lineTo(128 + Math.cos(a) * 17, -126 + Math.sin(a) * 17); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(60,48,36,0.8)'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(128, -126); ctx.lineTo(40, -40); ctx.stroke();
    // Rails running out of the adit, sleepers and all.
    ctx.strokeStyle = '#4a3a2c'; ctx.lineWidth = 5;
    for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.moveTo(-30, 52 + i * 2); ctx.lineTo(30, 52 + i * 2); ctx.stroke(); }
    ctx.strokeStyle = '#9aa4ae'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(-18, 46); ctx.lineTo(-18, 64); ctx.moveTo(18, 46); ctx.lineTo(18, 64); ctx.stroke();
    // The ore cart: rolls out as it fills, heaped when ready.
    const cartX = -96 + o * 150, cartY = 34; // full cart rolls clear of the adit glow
    ctx.fillStyle = 'rgba(20,30,24,0.28)';
    ctx.beginPath(); ctx.ellipse(cartX, cartY + 30, 40, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5d4632';
    ctx.beginPath();
    ctx.moveTo(cartX - 34, cartY - 16); ctx.lineTo(cartX + 34, cartY - 16);
    ctx.lineTo(cartX + 26, cartY + 14); ctx.lineTo(cartX - 26, cartY + 14);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#3c2a18'; ctx.lineWidth = 3; ctx.stroke();
    const heap = 3 + Math.round(o * 6);
    for (let i = 0; i < heap; i++) {
      ctx.fillStyle = i % 2 ? m.color : '#c9ccd2';
      ctx.beginPath();
      ctx.arc(cartX - 24 + (i * 13) % 50, cartY - 18 - ((i * 7) % 10), 7.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#2e2118';
    for (const wx of [-20, 20]) { ctx.beginPath(); ctx.arc(cartX + wx, cartY + 20, 8, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#9aa4ae';
    for (const wx of [-20, 20]) { ctx.beginPath(); ctx.arc(cartX + wx, cartY + 20, 3.2, 0, Math.PI * 2); ctx.fill(); }
    // Spoil heap and ore sacks by the gate.
    ctx.fillStyle = '#a08a6a';
    ctx.beginPath(); ctx.moveTo(-168, 52); ctx.lineTo(-128, 6); ctx.lineTo(-92, 52); ctx.closePath(); ctx.fill();
    ctx.fillStyle = m.color;
    for (const [ox, oy] of [[-136, 30], [-118, 42], [-148, 44]]) {
      ctx.beginPath(); ctx.arc(ox, oy, 5, 0, Math.PI * 2); ctx.fill();
    }
    // The miner at the face, pick swinging, helmet lantern lit.
    const swing = Math.sin(time * 3.4 + m.x) * 0.7;
    const bob = Math.abs(Math.sin(time * 3.4 + m.x)) * 2.4;
    ctx.fillStyle = m.color;
    ctx.beginPath(); ctx.roundRect(-88, 8 - bob, 17, 36, 7); ctx.fill();
    ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.arc(-79.5, 0 - bob, 8.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8b13c';
    ctx.beginPath(); ctx.arc(-79.5, -3 - bob, 9.6, Math.PI, 0); ctx.fill();
    ctx.fillRect(-90, -4 - bob, 21, 3.4);
    ctx.fillStyle = lit || ready ? '#ffe9a8' : '#fff3d8';
    ctx.beginPath(); ctx.arc(-79.5, -9 - bob, 3.6, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.translate(-70, 16 - bob); ctx.rotate(-0.5 + swing);
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 4.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(26, -16); ctx.stroke();
    ctx.strokeStyle = '#9aa4ae'; ctx.lineWidth = 3.8;
    ctx.beginPath(); ctx.moveTo(14, -24); ctx.quadraticCurveTo(28, -28, 38, -16); ctx.stroke();
    ctx.restore(); ctx.lineCap = 'butt';
  }
  const label = !built ? `${m.icon} ${m.name} — plot`
    : ready ? `${m.icon} ${m.ore} CART FULL · ${m.name}`
    : `${m.icon} ${m.name} · depth ${ROMAN[Math.max(1, Math.floor(depth))]}/V · cart ${Math.floor(o * 100)}%`;
  ctx.font = '800 13px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, -159.5); // Quiet Labels
  ctx.fillStyle = 'rgba(16,24,20,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -172, lw, 25, 8); ctx.fill();
  ctx.fillStyle = ready ? '#ffd23c' : '#ffe9c8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -159); ctx.globalAlpha = 1;
  ctx.restore();
}


// Weather Stations of the Vale: civilization learns to read the sky.
// Six stations watch six skies — Amber heat, Pinewood rain, Starfall
// snow, Crystal aurora-glow, Grove pollen and Harbor storm. A raised station is alive:
// its anemometer cups spin with the weather, the windsock flutters,
// the rain gauge fills as observations gather — faster in the weather
// it was built to measure, faster still with the school, the
// observatory annex and three power plants wiring the vale together.
// E launches a sounding balloon to hurry a reading, and files a full
// forecast for coins, research and morale; every station standing
// bends the living vale — crops planted by the forecast grow surer,
// the fishing bite widens, and storm seas slow the fleet less because
// the captains saw it coming. Observer families settle by the mast,
// all six make you Chief Forecaster, and both maps pin every mast.
const METEO_STATIONS = [
  { id: 'amber-heat',    name: 'Amber Heat Station',    reading: 'Amber Heat',    icon: '🌡', sky: 'heat',   x: 2100, y: 3080, coins: 80,  cost: { timber: 5 },             color: '#e8843c' },
  { id: 'pine-rain',     name: 'Pinewood Rain Station', reading: 'Pine Rain',     icon: '🌧', sky: 'rain',   x: 980,  y: 1180, coins: 95,  cost: { timber: 6 },             color: '#4fae62' },
  { id: 'star-snow',     name: 'Starfall Snow Station', reading: 'Starfall Snow', icon: '❄️', sky: 'snow',   x: 3400, y: 760,  coins: 150, cost: { timber: 5, iron: 3 },    color: '#7a6fd0' },
  { id: 'crystal-glow',  name: 'Crystal Glow Station',  reading: 'Aurora Glow',   icon: '🌌', sky: 'aurora', x: 4380, y: 1720, coins: 165, cost: { timber: 5, crystal: 3 }, color: '#57c8c0' },
  { id: 'grove-pollen',  name: 'Grove Pollen Station',  reading: 'Grove Pollen',  icon: '🌼', sky: 'pollen', x: 2520, y: 2050, coins: 120, cost: { timber: 6, wheat: 3 },   color: '#6fc36a' },
  { id: 'harbor-storm',  name: 'Harbor Storm Station',  reading: 'Harbor Storm',  icon: '⛈', sky: 'storm',  x: 3060, y: 2920, coins: 140, cost: { timber: 6, iron: 3 },    color: '#3c7ea8' },
];
state.meteoDefs = METEO_STATIONS; // HUD ledger + both maps' pins
const meteoBuilt = (m) => state.meteo.built.includes(m.id);
// The forecast network bends the living vale: surer planting, a wider
// bite, and captains who reef their sails before the storm arrives.
function meteoCropBoost() { return 1 + state.meteo.built.length * 0.02; }
function meteoFishBonus() { return state.meteo.built.length * 0.004; }
function meteoStormFactor() {
  const n = state.meteo.built.length;
  return n >= 6 ? 1.05 : n >= 3 ? 1.12 : 1.25;
}
// School, observatory annex and a wired grid hurry every observation.
function meteoBoost() {
  return (state.village.built.includes('school') ? 1.15 : 1)
    * (state.village.built.includes('observatory2') ? 1.25 : 1)
    * (state.energy.built.length >= 3 ? 1.15 : 1);
}
// Each gauge fills fastest in the sky it was built to measure.
function meteoSkyFactor(m) {
  const sid = seasonOf(state.day).id, rain = state.weather === 'rain';
  if (m.sky === 'rain' || m.sky === 'storm') return rain ? 1.8 : 0.85;
  if (m.sky === 'snow') return sid === 'winter' ? 1.7 : sid === 'summer' ? 0.6 : 1;
  if (m.sky === 'pollen') return sid === 'spring' ? 1.7 : sid === 'winter' ? 0.5 : 1.05;
  if (m.sky === 'aurora') return isNight() ? 1.6 : 0.7;
  return sid === 'summer' ? 1.7 : sid === 'winter' ? 0.6 : 1.05; // steppe heat
}
function meteoLabel(m) {
  const M = state.meteo;
  if (!meteoBuilt(m))
    return `E — raise the ${m.name} ${m.icon} (${costText(m.cost, m.coins)} · ${m.reading} forecasts feed research, crops, fishing and the fleet)`;
  const g = M.gauge[m.id] || 0;
  if (g >= 1) return `E — file the ${m.reading} forecast ${m.icon} at the ${m.name} (forecasts ${M.forecasts} · stations ${M.built.length}/6)`;
  const cd = Math.ceil(M.launchAt - state.elapsed);
  return cd > 0
    ? `${m.icon} ${m.name} · gauge ${Math.floor(g * 100)}% · next balloon ${cd}s`
    : `E — launch a sounding balloon 🎈 at the ${m.name} (hurry the reading · gauge ${Math.floor(g * 100)}%)`;
}
function interactMeteo(m) {
  const M = state.meteo, p = state.player;
  if (!meteoBuilt(m)) {
    if (!canAfford(m.cost, m.coins)) {
      toast(`${m.icon} The ${m.name} needs ${costText(m.cost, m.coins)} — gather timber, then raise the mast into the ${m.reading}.`, 4);
      sfx('pop'); return;
    }
    payCost(m.cost, m.coins);
    M.built.push(m.id); M.gauge[m.id] = 0.25;
    burst(m.x, m.y - 160, m.color, 48, 210);
    state.festival.morale = clamp(state.festival.morale + 3, 0, 100);
    sfx('quest'); sfx('bell'); gainXp(20, 'meteo');
    toast(`${m.icon} The ${m.name} is watching the sky (${M.built.length}/6)! Cups spinning, sock flying — morale +3.`, 5.5);
    achieve('meteo-first', 'First Forecast');
    if (M.built.length >= 6) {
      p.coins += 220; p.earned += 220;
      for (const q of METEO_STATIONS) launchFirework(q.x, q.y - 380);
      toast('🌦✦ ALL SIX STATIONS WATCHING — heat, rain, snow, aurora, pollen and storm read as one sky! You are Chief Forecaster of Lantern Vale. +220 coins.', 6.5);
      achieve('meteo-all', 'Chief Forecaster of Lantern Vale');
    }
    return;
  }
  if ((M.gauge[m.id] || 0) >= 1) {
    const pay = Math.round(14 + M.built.length * 4 + state.festival.morale / 5);
    M.gauge[m.id] = 0.12; M.forecasts++; M.collects++;
    p.coins += pay; p.earned += pay; M.earned += pay;
    gainResearch(2);
    state.festival.morale = clamp(state.festival.morale + 1, 0, 100);
    burst(m.x, m.y - 180, m.color, 44, 200);
    sfx('coin'); sfx('bell'); gainXp(10, 'meteo-file');
    toast(`${m.icon} ${m.reading} forecast filed at the ${m.name}: +${pay} coins, +2 research, morale +1 · forecasts ${M.forecasts}. The vale plants, fishes and sails by it.`, 5);
    if (M.collects >= 10) achieve('meteo-file-10', 'Ten Forecasts Filed');
    return;
  }
  if (state.elapsed < M.launchAt) {
    toast(`${m.icon} The next sounding balloon is still inflating — gauge ${Math.floor((M.gauge[m.id] || 0) * 100)}%. School, annex and grid hurry every reading.`, 4);
    sfx('pop'); return;
  }
  M.launchAt = state.elapsed + 18; M.launched++;
  M.balloon = { id: m.id, t: 0 };
  M.gauge[m.id] = Math.min(1, (M.gauge[m.id] || 0) + 0.1);
  burst(m.x + 60, m.y - 120, '#ffe9a8', 30, 160);
  sfx('pop'); gainXp(4, 'meteo-launch');
  toast(`🎈 Sounding balloon away from the ${m.name} — ${m.reading} gauge ${Math.floor(M.gauge[m.id] * 100)}%, climbing into the vale's sky.`, 4.5);
}
function updateMeteo(dt) {
  if (shot) return; // screenshot poses hold still
  const M = state.meteo;
  if (M.balloon) { M.balloon.t += dt; if (M.balloon.t > 9) M.balloon = null; }
  if (!M.built.length) return;
  const boost = meteoBoost();
  for (const m of METEO_STATIONS) {
    if (!meteoBuilt(m)) continue;
    const g = M.gauge[m.id] || 0;
    if (g >= 1) continue;
    M.gauge[m.id] = Math.min(1, g + dt / 50 * meteoSkyFactor(m)
      * (0.8 + state.festival.morale / 250) * boost);
    if (M.gauge[m.id] >= 1 && dist(state.player.x, state.player.y, m.x, m.y) < 1100)
      toast(`${m.icon} The ${m.reading} gauge is full at the ${m.name} — E to file the forecast!`, 3.4);
  }
}
function drawMeteo(m, time, lit) {
  const built = meteoBuilt(m);
  const g = state.meteo.gauge[m.id] || 0;
  const ready = built && g >= 1;
  const rain = state.weather === 'rain';
  ctx.save(); ctx.translate(m.x, m.y);
  // Long shadow and the fenced observation plot.
  ctx.fillStyle = 'rgba(20,30,24,0.30)';
  ctx.beginPath(); ctx.ellipse(52, 58, 200, 34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = built ? 'rgba(120,170,140,0.42)' : 'rgba(120,170,140,0.28)';
  ctx.beginPath(); ctx.roundRect(-185, -60, 370, 124, 30); ctx.fill();
  ctx.strokeStyle = built ? 'rgba(70,110,84,0.8)' : 'rgba(70,110,84,0.45)'; ctx.lineWidth = 3.4; ctx.stroke();
  // Mown stripes so the plot reads tended, not wild.
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  for (let i = 0; i < 5; i++) ctx.fillRect(-185 + i * 74, -60, 36, 124);
  if (!built) {
    ctx.strokeStyle = m.color; ctx.globalAlpha = 0.65; ctx.lineWidth = 2.6; ctx.setLineDash([9, 7]);
    ctx.beginPath(); ctx.roundRect(-162, -48, 324, 100, 22); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    // A windsock pole waiting for its station.
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(96, 44); ctx.lineTo(96, -52); ctx.stroke();
    const flap = Math.sin(time * 3.2 + m.x) * 6;
    ctx.fillStyle = '#e86a3c';
    ctx.beginPath();
    ctx.moveTo(96, -52); ctx.lineTo(146, -44 + flap); ctx.lineTo(96, -34);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f2e3c2';
    ctx.beginPath();
    ctx.moveTo(112, -49 + flap * 0.3); ctx.lineTo(128, -46 + flap * 0.6); ctx.lineTo(112, -38);
    ctx.closePath(); ctx.fill();
    ctx.lineCap = 'butt';
    plotSign(`${m.icon} WEATHER PLOT`, 0, 19); // Survey stakes, not billboards
  } else {
    if (ready || lit) {
      const gr = ctx.createRadialGradient(0, -110, 6, 0, -110, 240);
      gr.addColorStop(0, ready ? 'rgba(160,220,255,0.42)' : 'rgba(160,220,255,0.24)');
      gr.addColorStop(1, 'rgba(160,220,255,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, -110, 240, 0, Math.PI * 2); ctx.fill();
    }
    // The observer's hut: white walls, region-coloured roof, lit window.
    ctx.fillStyle = 'rgba(20,30,24,0.28)';
    ctx.beginPath(); ctx.ellipse(-96, 52, 78, 14, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f6efdd'; ctx.beginPath(); ctx.roundRect(-158, -34, 124, 84, 8); ctx.fill();
    ctx.strokeStyle = '#8a7a5c'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = m.color;
    ctx.beginPath();
    ctx.moveTo(-168, -30); ctx.lineTo(-96, -84); ctx.lineTo(-24, -30);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(60,44,28,0.55)'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = lit || ready ? '#ffe9a8' : '#bfe0f2';
    ctx.beginPath(); ctx.roundRect(-140, -14, 34, 34, 4); ctx.fill();
    ctx.strokeStyle = '#8a7a5c'; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-123, -14); ctx.lineTo(-123, 20); ctx.moveTo(-140, 3); ctx.lineTo(-106, 3); ctx.stroke();
    ctx.fillStyle = '#6e4a2c'; ctx.beginPath(); ctx.roundRect(-86, -8, 36, 58, 5); ctx.fill();
    ctx.fillStyle = '#ffd23c'; ctx.beginPath(); ctx.arc(-58, 22, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.font = '20px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(m.icon, -96, -52);
    // The lattice mast: tall enough to read the vale's sky, guy-wired.
    ctx.strokeStyle = 'rgba(90,100,110,0.55)'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(38, -196); ctx.lineTo(-150, 48);
    ctx.moveTo(38, -196); ctx.lineTo(178, 48);
    ctx.stroke();
    ctx.strokeStyle = '#5d6a72'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(16, 50); ctx.lineTo(34, -198);
    ctx.moveTo(62, 50); ctx.lineTo(44, -198);
    ctx.stroke();
    ctx.lineWidth = 3.4;
    for (let i = 0; i < 6; i++) {
      const y0 = 30 - i * 38, y1 = y0 - 38;
      const xl0 = 18 + i * 2.6, xr0 = 60 - i * 2.6;
      ctx.beginPath();
      ctx.moveTo(xl0, y0); ctx.lineTo(xr0, y0);
      ctx.moveTo(xl0, y0); ctx.lineTo(xr0 - 2.6, y1);
      ctx.moveTo(xr0, y0); ctx.lineTo(xl0 + 2.6, y1);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
    // Anemometer cups spinning with the weather, vane above them.
    const spin = time * (rain ? 7.5 : 3.6) + m.x;
    ctx.strokeStyle = '#3c4a52'; ctx.lineWidth = 3.6;
    ctx.beginPath(); ctx.moveTo(39, -198); ctx.lineTo(39, -224); ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const a = spin + i * Math.PI * 2 / 3;
      const cx = 39 + Math.cos(a) * 24, cy = -212 + Math.sin(a) * 7;
      ctx.beginPath(); ctx.moveTo(39, -212); ctx.lineTo(cx, cy); ctx.stroke();
      ctx.fillStyle = m.color;
      ctx.beginPath(); ctx.arc(cx, cy, 8.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#3c4a52'; ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = '#3c4a52'; ctx.lineWidth = 3.6;
    }
    const vane = Math.sin(time * 0.9 + m.x) * 0.35;
    ctx.save(); ctx.translate(39, -230); ctx.rotate(vane);
    ctx.strokeStyle = '#3c4a52'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-30, 0); ctx.lineTo(30, 0); ctx.stroke();
    ctx.fillStyle = '#e86a3c';
    ctx.beginPath(); ctx.moveTo(30, 0); ctx.lineTo(16, -8); ctx.lineTo(16, 8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = m.color; ctx.fillRect(-34, -9, 16, 18);
    ctx.restore(); ctx.lineCap = 'butt';
    // The windsock, flying harder when the rain comes.
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(128, 50); ctx.lineTo(128, -64); ctx.stroke();
    const flap = Math.sin(time * (rain ? 6 : 3.2) + m.x) * (rain ? 9 : 6);
    const droop = rain ? 2 : 14;
    ctx.fillStyle = '#e86a3c';
    ctx.beginPath();
    ctx.moveTo(128, -64); ctx.lineTo(196, -52 + flap + droop); ctx.lineTo(128, -42);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f2e3c2';
    ctx.beginPath();
    ctx.moveTo(150, -60 + flap * 0.3 + droop * 0.3);
    ctx.lineTo(172, -56 + flap * 0.6 + droop * 0.6);
    ctx.lineTo(150, -45 + droop * 0.15);
    ctx.closePath(); ctx.fill();
    ctx.lineCap = 'butt';
    // Stevenson screen and the rain gauge filling with the reading.
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.roundRect(78, -6, 52, 40, 5); ctx.fill();
    ctx.strokeStyle = '#8a7a5c'; ctx.lineWidth = 2.6; ctx.stroke();
    ctx.strokeStyle = 'rgba(120,140,150,0.7)'; ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(84, 2 + i * 8); ctx.lineTo(124, 2 + i * 8); ctx.stroke(); }
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(88, 34); ctx.lineTo(88, 50); ctx.moveTo(120, 34); ctx.lineTo(120, 50); ctx.stroke();
    ctx.fillStyle = 'rgba(190,225,245,0.55)';
    ctx.beginPath(); ctx.roundRect(-6, -2, 20, 52, 5); ctx.fill();
    ctx.fillStyle = ready ? '#ffd23c' : '#3c9ec9';
    ctx.beginPath(); ctx.roundRect(-6, 50 - g * 52, 20, g * 52, 5); ctx.fill();
    ctx.strokeStyle = '#5d7a8a'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.roundRect(-6, -2, 20, 52, 5); ctx.stroke();
    // The observer, notebook in hand, watching the cups.
    const bob = Math.abs(Math.sin(time * 2.2 + m.x)) * 2;
    ctx.fillStyle = m.color;
    ctx.beginPath(); ctx.roundRect(146, 10 - bob, 17, 36, 7); ctx.fill();
    ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.arc(154.5, 2 - bob, 8.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f2e3c2';
    ctx.beginPath(); ctx.arc(154.5, -1 - bob, 9.4, Math.PI, 0); ctx.fill();
    ctx.fillRect(143, -2 - bob, 23, 3.4);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(160, 18 - bob, 15, 19);
    ctx.strokeStyle = '#8a7a5c'; ctx.lineWidth = 1.8; ctx.strokeRect(160, 18 - bob, 15, 19);
    // A sounding balloon climbing away after launch.
    const bal = state.meteo.balloon;
    if (bal && bal.id === m.id) {
      const bt = bal.t, bx = 70 + bt * 26, by = -90 - bt * 52;
      const sway = Math.sin(time * 1.8 + bt) * 8;
      ctx.strokeStyle = 'rgba(90,80,60,0.7)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(bx + sway, by + 26); ctx.lineTo(bx + sway + 4, by + 52); ctx.stroke();
      ctx.fillStyle = '#f2e3c2'; ctx.fillRect(bx + sway - 2, by + 52, 12, 10);
      ctx.strokeStyle = '#8a7a5c'; ctx.lineWidth = 1.6; ctx.strokeRect(bx + sway - 2, by + 52, 12, 10);
      ctx.fillStyle = m.color;
      ctx.beginPath(); ctx.ellipse(bx + sway, by, 27, 32, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath(); ctx.ellipse(bx + sway - 9, by - 11, 9, 14, -0.4, 0, Math.PI * 2); ctx.fill();
    }
  }
  const label = !built ? `${m.icon} ${m.name} — plot`
    : ready ? `${m.icon} ${m.reading.toUpperCase()} FORECAST READY · ${m.name}`
    : `${m.icon} ${m.name} · gauge ${Math.floor(g * 100)}%`;
  ctx.font = '800 13px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, -269.5); // Quiet Labels
  ctx.fillStyle = 'rgba(16,24,20,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -282, lw, 25, 8); ctx.fill();
  ctx.fillStyle = ready ? '#ffd23c' : '#ffe9c8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -269); ctx.globalAlpha = 1;
  ctx.restore();
}

// Vale Resonance — a living ecosystem the player rewrites, twin forms,
// and a forty-second exploration rhythm. Seven Heartstones, one per
// region, each hold their land in one of three states. PURIFY a stone
// and its region calms: beasts come slower and weaker, crops and
// gatherings yield surer, morale rises. OVERCHARGE it and the region
// turns wild and rich: beasts come faster, tougher and coin-heavy,
// essence drops double, but the land itself glows amber and restless.
// The choice is reversible at the stone, so the vale's weather of
// risk is the player's own tuning. Twin forms flow with G, zero
// delay: EMBERFORM is the heavy lantern-bearer (+1 sword damage,
// steadier), WISPFORM is swift light (+22% speed, wider magnet,
// -1 damage) — switching mid-fight bursts a resonance ring that
// knocks beasts back. And the Golden Forty: twenty-eight glimmer
// POIs are sown so no forty-second walk crosses empty land without a
// sightline to the next glimmer, stone or landmark pillar.
const HEARTSTONES = [
  { id: 'vale-heart',    name: 'Ember Heartstone',    zone: 'vale',    icon: '🔥', x: 1180, y: 2380, color: '#e8843c' },
  { id: 'pine-heart',    name: 'Pinewood Heartstone', zone: 'pine',    icon: '🌲', x: 560, y: 1050, color: '#4fae62' },
  { id: 'heights-heart', name: 'Starfall Heartstone', zone: 'heights', icon: '❄️', x: 3300, y: 1050, color: '#7a6fd0' },
  { id: 'deep-heart',    name: 'Crystal Heartstone',  zone: 'deep',    icon: '💎', x: 4050, y: 1400, color: '#57c8c0' },
  { id: 'grove-heart',   name: 'Grove Heartstone',    zone: 'grove',   icon: '🌳', x: 2550, y: 1320, color: '#6fc36a' },
  { id: 'harbor-heart',  name: 'Harbor Heartstone',   zone: 'harbor',  icon: '⚓', x: 3120, y: 2620, color: '#3c7ea8' },
  { id: 'steppe-heart',  name: 'Amber Heartstone',    zone: 'steppe',  icon: '🌾', x: 1480, y: 2960, color: '#e8b13c' },
];
state.heartDefs = HEARTSTONES; // HUD ledger + both maps' pins
function resonanceMode(zoneId) {
  const h = HEARTSTONES.find((s) => s.zone === zoneId);
  return h ? (state.resonance.mode[h.id] || 'dormant') : 'dormant';
}
function resonanceTunedCount() { return HEARTSTONES.filter((h) => state.resonance.mode[h.id]).length; }
function resonanceLootMult() { return resonanceMode(state.zone ? state.zone.id : 'vale') === 'overcharged' ? 2 : 1; }
function resonanceYieldMult() { return resonanceMode(state.zone ? state.zone.id : 'vale') === 'purified' ? 1.3 : 1; }
function formSpeedMult() { return state.resonance.form === 'wisp' ? 1.22 : 1; }
function formDamageBonus() { return state.resonance.form === 'ember' ? 1 : -1; }
// Twenty-eight glimmer POIs: the Golden Forty made physical. Each is a
// small sightline beacon with a one-time cache; collecting one always
// reveals the next glimmer's direction in the toast, chaining walks.
const GLIMMERS = [];
{
  const spots = [[700,1700],[1050,1500],[1400,1900],[1750,1500],[2050,2100],[2400,1900],[2750,2150],[3100,1900],
    [3450,2150],[3800,1900],[4100,2200],[900,2600],[1900,2600],[2600,2650],[1500,900],[2000,700],[2600,900],
    [3050,1200],[3600,700],[700,500],[1150,600],[4200,900],[500,2400],[2200,2950],[2900,3050],[3800,3000],
    [1650,2400],[3350,1600]];
  spots.forEach(([x, y], i) => GLIMMERS.push({ id: 'glimmer-' + i, x, y }));
}
state.glimmerDefs = GLIMMERS;
function heartLabel(h) {
  const mode = state.resonance.mode[h.id] || 'dormant';
  if (mode === 'dormant')
    return `E — PURIFY the ${h.name} ${h.icon} (2 essence · calm beasts, surer yields) · Q — OVERCHARGE it (wild beasts, double loot)`;
  return mode === 'purified'
    ? `${h.icon} ${h.name} PURIFIED — E/Q retune (Q overcharges: wild, rich, dangerous)`
    : `${h.icon} ${h.name} OVERCHARGED — E/Q retune (E purifies: calm and sure)`;
}
function tuneHeartstone(h, mode) {
  const R = state.resonance, p = state.player;
  const cur = R.mode[h.id] || 'dormant';
  if (cur === mode) { toast(`${h.icon} The ${h.name} already hums ${mode}.`, 2.6); sfx('pop'); return; }
  if (cur === 'dormant' && mode === 'purified') {
    if (p.essence < 2) { toast(`${h.icon} Purifying the ${h.name} needs 2 essence — hunt wisps and beasts, or Q to overcharge for free and take the wild road.`, 4.5); sfx('pop'); return; }
    p.essence -= 2;
  }
  R.mode[h.id] = mode; R.switches++;
  if (cur === 'dormant') R.tuned++;
  burst(h.x, h.y - 140, mode === 'purified' ? '#9fe8b8' : '#ffb13c', 64, 260);
  launchFirework(h.x, h.y - 380);
  sfx('quest'); sfx('bell'); gainXp(18, 'resonance');
  if (mode === 'purified') {
    state.festival.morale = clamp(state.festival.morale + 4, 0, 100);
    toast(`${h.icon}✦ The ${h.name} is PURIFIED — its region calms: beasts slower and weaker, yields surer, morale +4. The land breathes out. (${resonanceTunedCount()}/7 stones tuned)`, 6);
  } else {
    toast(`${h.icon}⚡ The ${h.name} is OVERCHARGED — its region turns wild and rich: beasts faster, tougher, double coin and essence. Risk is the harvest. (${resonanceTunedCount()}/7 stones tuned)`, 6);
  }
  achieve('resonance-first', 'First Tuning');
  if (resonanceTunedCount() >= 7) {
    p.coins += 300; p.earned += 300;
    for (const s of HEARTSTONES) launchFirework(s.x, s.y - 380);
    toast('🔮✦ ALL SEVEN HEARTSTONES TUNED — the whole vale hums at your pitch, calm where you chose calm, wild where you chose wild. You are Tuner of Lantern Vale. +300 coins.', 7);
    achieve('resonance-all', 'Tuner of Lantern Vale');
  }
}
function switchForm() {
  const R = state.resonance, p = state.player;
  R.form = R.form === 'ember' ? 'wisp' : 'ember';
  R.formSwitches++;
  burst(p.x, p.y - 50, R.form === 'wisp' ? '#9fe8ff' : '#ffb13c', 36, 220);
  // Flow burst: the switch itself is a weapon — beasts reel back.
  for (const m of mobs) {
    const d = dist(p.x, p.y, m.x, m.y);
    if (d < 190 && d > 1) { m.vx = (m.x - p.x) / d * 460; m.vy = (m.y - p.y) / d * 460; m.hp -= 1; }
  }
  sfx('pop'); sfx('bell');
  toast(R.form === 'wisp'
    ? '🌀 WISPFORM — swift light: +22% speed, wider magnet, lighter sword. G flows back to Emberform.'
    : '🔥 EMBERFORM — the heavy lantern-bearer: +1 sword damage, steady feet. G flows to Wispform.', 3.4);
  if (R.formSwitches >= 10) achieve('form-flow-10', 'Twin-Form Flow');
}
function updateResonance(dt) {
  if (shot) return;
  const p = state.player, R = state.resonance;
  for (const g of GLIMMERS) {
    if (R.poi.includes(g.id)) continue;
    if (dist(p.x, p.y, g.x, g.y) < 64) {
      R.poi.push(g.id);
      const pay = 8 + Math.floor(R.poi.length / 4) * 2;
      p.coins += pay; p.earned += pay; gainXp(6, 'glimmer');
      burst(g.x, g.y - 60, '#ffe9a8', 30, 170); sfx('coin');
      const next = GLIMMERS.filter((q) => !R.poi.includes(q.id))
        .sort((a, b) => dist(p.x, p.y, a.x, a.y) - dist(p.x, p.y, b.x, b.y))[0];
      toast(next
        ? `✦ Glimmer cache ${R.poi.length}/28: +${pay} coins. The next glimmer pulls ${Math.round(dist(p.x, p.y, next.x, next.y))} paces away — forty seconds of walking, never empty.`
        : `✦✦ ALL 28 GLIMMERS FOUND — every road in the vale has a sightline now. +${pay} coins.`, 4.5);
      if (R.poi.length >= 28) achieve('glimmer-all', 'The Golden Forty');
    }
  }
}
function drawHeartstone(h, time, lit) {
  const mode = state.resonance.mode[h.id] || 'dormant';
  const col = mode === 'purified' ? '#5fd68a' : mode === 'overcharged' ? '#ffb13c' : h.color;
  ctx.save(); ctx.translate(h.x, h.y);
  // Region aura: the tuned land itself glows its state.
  const aura = ctx.createRadialGradient(0, -40, 20, 0, -40, 330);
  aura.addColorStop(0, mode === 'dormant' ? 'rgba(180,170,150,0.10)' : mode === 'purified' ? 'rgba(95,214,138,0.20)' : 'rgba(255,177,60,0.24)');
  aura.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = aura; ctx.beginPath(); ctx.arc(0, -40, 330, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(20,30,24,0.30)';
  ctx.beginPath(); ctx.ellipse(30, 52, 120, 20, 0, 0, Math.PI * 2); ctx.fill();
  // Standing stones ring.
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * Math.PI * 2 + 0.4, rx = Math.cos(a) * 92, ry = Math.sin(a) * 30 + 26;
    ctx.fillStyle = '#8a8478';
    ctx.beginPath(); ctx.roundRect(rx - 11, ry - 52, 22, 56, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(60,54,44,0.6)'; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.fillStyle = col; ctx.globalAlpha = mode === 'dormant' ? 0.35 : 0.9;
    ctx.beginPath(); ctx.arc(rx, ry - 34, 4.4, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
  }
  // The heart crystal, hovering and turning with its tuning.
  const hover = Math.sin(time * (mode === 'overcharged' ? 3.4 : 1.8) + h.x) * 9;
  const pulse = 1 + Math.sin(time * (mode === 'overcharged' ? 5 : 2.4) + h.y) * 0.07;
  ctx.save(); ctx.translate(0, -118 + hover); ctx.scale(pulse, pulse);
  const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 110);
  glow.addColorStop(0, mode === 'dormant' ? 'rgba(200,190,170,0.35)' : mode === 'purified' ? 'rgba(95,214,138,0.5)' : 'rgba(255,177,60,0.55)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, 0, 110, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(0, -64); ctx.lineTo(34, -12); ctx.lineTo(20, 52); ctx.lineTo(0, 70); ctx.lineTo(-20, 52); ctx.lineTo(-34, -12);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(40,34,24,0.65)'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath(); ctx.moveTo(0, -64); ctx.lineTo(16, -14); ctx.lineTo(0, 30); ctx.lineTo(-14, -14); ctx.closePath(); ctx.fill();
  ctx.font = '26px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(h.icon, 0, -4);
  ctx.restore();
  // Orbiting motes: calm drift purified, fast sparks overcharged.
  const n = mode === 'dormant' ? 4 : 9, spd = mode === 'overcharged' ? 2.6 : 0.9;
  for (let i = 0; i < n; i++) {
    const a = time * spd + i / n * Math.PI * 2;
    ctx.fillStyle = col; ctx.globalAlpha = 0.85;
    ctx.beginPath(); ctx.arc(Math.cos(a) * 78, -118 + Math.sin(a) * 34 + hover * 0.4, mode === 'overcharged' ? 4.6 : 3.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  const label = `${h.icon} ${h.name} · ${mode.toUpperCase()}`;
  ctx.font = '800 13px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, -215.5); // Quiet Labels
  ctx.fillStyle = 'rgba(16,24,20,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -228, lw, 25, 8); ctx.fill();
  ctx.fillStyle = mode === 'overcharged' ? '#ffb13c' : mode === 'purified' ? '#9fe8b8' : '#ffe9c8';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -215); ctx.globalAlpha = 1;
  ctx.restore();
}
function drawGlimmer(g, time) {
  if (state.resonance.poi.includes(g.id)) return;
  const bob = Math.sin(time * 2.6 + g.x) * 7;
  ctx.save(); ctx.translate(g.x, g.y + bob);
  const glow = ctx.createRadialGradient(0, -34, 2, 0, -34, 58);
  glow.addColorStop(0, 'rgba(255,233,168,0.65)'); glow.addColorStop(1, 'rgba(255,233,168,0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, -34, 58, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffd23c';
  ctx.beginPath();
  ctx.moveTo(0, -58); ctx.lineTo(7, -40); ctx.lineTo(24, -34); ctx.lineTo(7, -28); ctx.lineTo(0, -10);
  ctx.lineTo(-7, -28); ctx.lineTo(-24, -34); ctx.lineTo(-7, -40);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(120,84,20,0.7)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.restore();
}


// The Breathing Vale, the Yesterday Lens and the pulse heartbeat —
// three living-world methods. The land itself breathes on a ninety-
// second tide: INHALE draws mist and water up the shore and slows the
// beasts, EXHALE sends warm updrafts through six breath vents that
// hurry feet, balloon and dragon and stir the fish. The YESTERDAY
// LENS (H) raises a window onto a century ago: inside its ring the
// past stands whole — a drowned plank bridge can be walked, sealed
// gates stand open, and five echo caches wait where ruins now sit.
// And the vale has a PULSE: every 1.6 seconds a heartbeat falls, and
// a sword swing or dodge roll landed inside its ±0.15s window rings
// a resonance crit — double damage, blue-gold ripples, the land
// answering the blow.
const BREATH_VENTS = [
  { id: 'vale-vent', name: 'Ember Breath Vent', x: 1300, y: 2280, color: '#e8843c' },
  { id: 'pine-vent', name: 'Pine Breath Vent', x: 520, y: 900, color: '#4fae62' },
  { id: 'heights-vent', name: 'Starfall Breath Vent', x: 2850, y: 520, color: '#7a6fd0' },
  { id: 'deep-vent', name: 'Crystal Breath Vent', x: 3980, y: 760, color: '#57c8c0' },
  { id: 'grove-vent', name: 'Root Breath Vent', x: 2620, y: 1850, color: '#6fc36a' },
  { id: 'steppe-vent', name: 'Amber Breath Vent', x: 980, y: 2920, color: '#e8b13c' },
];
state.ventDefs = BREATH_VENTS;
const ECHO_SITES = [
  { id: 'echo-bridge', name: 'the Drowned Plank Bridge', kind: 'bridge', x: 2560, y: 2108, coins: 90, essence: 3 },
  { id: 'echo-shrine', name: 'the Shrine Gate, Unsealed', kind: 'gate', x: 620, y: 650, coins: 70, essence: 2 },
  { id: 'echo-tower', name: 'the Tower Stair, Whole', kind: 'stair', x: 2250, y: 760, coins: 80, essence: 3 },
  { id: 'echo-bell', name: 'the Harbor Bell, Rung', kind: 'bell', x: 3350, y: 2320, coins: 75, essence: 2 },
  { id: 'echo-circle', name: 'the Sun Circle, Standing', kind: 'circle', x: 520, y: 2680, coins: 85, essence: 3 },
];
state.echoDefs = ECHO_SITES;
// The past bridge deck: walkable only while the lens is raised.
const PAST_BRIDGE = { x: 2414, y: 2108, hw: 150, hh: 34 };
function onPastBridge(x, y) {
  return state.tide.lens && Math.abs(x - PAST_BRIDGE.x) < PAST_BRIDGE.hw && Math.abs(y - PAST_BRIDGE.y) < PAST_BRIDGE.hh;
}
function breathPhase() {
  const t = state.tide.t % 90;
  if (t < 30) return { id: 'inhale', icon: '🌫', label: 'INHALE — mist and water rise, beasts slow' };
  if (t < 45) return { id: 'hold', icon: '🤫', label: 'HELD SILENCE — every beast freezes, strike first' };
  if (t < 75) return { id: 'exhale', icon: '🌬', label: 'EXHALE — warm updrafts hurry feet and wings' };
  return { id: 'rest', icon: '💓', label: 'PULSE SETTLE — beasts stagger, vents shed essence' };
}
function breathLevel() { // 0..1 how full the land's lungs are
  const t = state.tide.t % 90;
  if (t < 30) return t / 30;
  if (t < 45) return 1;
  if (t < 75) return 1 - (t - 45) / 30;
  return 0;
}
function pulseOffset() { // seconds from the nearest heartbeat (1.6s pulse)
  const ph = state.tide.t % 1.6;
  return Math.min(ph, 1.6 - ph);
}
function pulseWindow() { return pulseOffset() <= 0.15; }
// Heartbeat resonance, graded like a rhythm game: PERFECT inside
// ±0.07s, GOOD inside ±0.18s, free otherwise. One readable formula
// for every swing — base x grade x ambush — with the total multiplier
// hard-capped inside 1-6x so numbers never explode off the screen.
function pulseGrade() {
  const off = pulseOffset();
  // Bell towers teach the heart the vale's time: each one standing
  // widens the PERFECT window a breath, GOOD a little more.
  const bells = state.bell ? state.bell.built.length : 0;
  if (off <= 0.07 + state.bell.built.length * 0.008) return { id: 'perfect', label: 'PERFECT', mult: 1.8 };
  if (off <= 0.18 + bells * 0.01) return { id: 'good', label: 'GOOD', mult: 1.25 };
  return { id: 'free', label: '', mult: 1 };
}
function damageFormula(base, grade, ambush) {
  const mult = clamp(grade.mult * (ambush ? 1.5 : 1), 1, 6);
  return { dmg: Math.max(1, Math.round(base * mult * 2) / 2), mult };
}
function xpNeedFor(level) { // fast first levels, then a smooth climb
  const k = Math.max(0, level - 1);
  return 30 + 22 * k + 3 * k * k;
}
state.pulseGrade = pulseGrade; state.damageFormula = damageFormula; state.xpNeedFor = xpNeedFor;
function toggleLens() {
  const T = state.tide;
  if (!T.lens && T.sand < 0.15) { toast('⏳ The lens sand is still settling — a few seconds and yesterday returns.', 2.6); sfx('pop'); return; }
  T.lens = !T.lens; T.warned = false;
  if (T.lens) {
    T.lensUses++;
    burst(state.player.x, state.player.y - 60, '#b8e6ff', 40, 200);
    sfx('bell');
    toast('🔍 YESTERDAY LENS raised — inside the ring, a century ago stands whole: walk the past bridge, slip the sealed gates, claim the echo caches. H lowers it.', 5);
    achieve('lens-first', 'Seeing Yesterday');
  } else {
    sfx('pop');
    toast('🔍 Lens lowered — the present closes over the past.', 2.6);
    if (isWater(state.player.x, state.player.y) && !onBridgeOrDock(state.player.x, state.player.y)
        && !state.boat.boarded && !state.balloon.boarded && !state.dragon.riding && !state.dive.active) {
      const spot = findDrySpot(state.player.x, state.player.y, 60, 420, 24) || { x: 884, y: 2151 };
      state.player.x = spot.x; state.player.y = spot.y;
      toast('🌊 The past bridge fades — the current sets you on the bank.', 3.4);
    }
  }
}
const FLOW_BEATS = [
  { icon: '🌄', title: 'First Light I — Awe', hint: 'Walk out into the vale (or speak to Elder Mira)' },
  { icon: '🔍', title: 'First Light II — Wonder', hint: 'Raise the Yesterday Lens (H) — see a century ago' },
  { icon: '💓', title: 'First Light III — Heartbeat', hint: 'Swing or dodge on the heartbeat ripple (edge glow)' },
  { icon: '🌬', title: 'First Light IV — The World Breathes', hint: 'Stand by a breath vent as the vale exhales (🌬 pins)' },
];
function flowAdvance() {
  const T = state.tide, p = state.player;
  const beat = FLOW_BEATS[T.flow]; if (!beat) return;
  T.flow++; T.flowT = 0; sfx('quest');
  if (T.flow >= FLOW_BEATS.length) {
    p.coins += 60; p.earned += 60; gainXp(30, 'flow');
    state.chapterCard = { kicker: 'First Light complete', title: 'The Vale Breathes With You', t: 3.4 };
    toast('🌄✦ FIRST LIGHT COMPLETE — awe, wonder, heartbeat, breath. +60 coins. The whole vale is yours now.', 7);
    achieve('first-light', 'First Light');
  } else toast(`${beat.icon}✦ ${beat.title} — next: ${FLOW_BEATS[T.flow].hint}`, 5.5);
}
function updateTide(dt) {
  const T = state.tide, p = state.player;
  const before = Math.floor(T.t / 90), phaseBefore = breathPhase().id;
  T.t += dt;
  const phaseNow = breathPhase().id;
  if (!shot && phaseNow !== phaseBefore) {
    if (phaseNow === 'hold') { T.silences++; toast('🤫 HELD SILENCE — the whole vale stops. Beasts freeze and gaze up: strike first, gather freely.', 4.5); if (T.silences >= 3) achieve('silence-3', 'In the Held Silence'); }
    if (phaseNow === 'rest') { T.settles++; for (const m of mobs) { m.windup = 0; m.skillCd = Math.max(m.skillCd, 2.2); } const v = BREATH_VENTS.find((v) => dist(p.x, p.y, v.x, v.y) < 420); if (v) { p.essence += 1; burst(v.x, v.y - 90, '#b8e6ff', 44, 220); toast(`💓 PULSE SETTLE — beasts stagger, ${v.name} sheds +1 essence.`, 4); } if (T.settles >= 3) achieve('settle-3', 'Riding the Settle'); }
  }
  // Lens sand: 12s raised, 4s to refill; flicker warning, never a trap.
  if (T.lens) {
    T.sand = Math.max(0, T.sand - dt / 12);
    if (T.sand < 0.12 && !T.warned) { T.warned = true; toast('⏳ The yesterday window flickers — sand nearly spent, reach solid ground!', 3); sfx('bell'); }
    if (T.sand <= 0) { toggleLens(); toast('⏳ Sand spent — the present closes gently, never trapping you.', 3.4); }
  } else T.sand = Math.min(1, T.sand + dt / 4);
  // First Light: the golden opening, compressed to four beats.
  if (!shot && state.started && T.flow < FLOW_BEATS.length && state.questIndex <= 2) {
    T.flowT += dt;
    if (T.flow === 0 && (dist(p.x, p.y, T.flowX, T.flowY) > 150 || state.questIndex > 0)) flowAdvance();
    else if (T.flow === 1 && T.lens) flowAdvance();
    else if (T.flow === 2 && (T.crits > 0 || T.pulseDodges > 0)) flowAdvance();
    else if (T.flow === 3 && phaseNow === 'exhale' && BREATH_VENTS.some((v) => dist(p.x, p.y, v.x, v.y) < 520)) flowAdvance();
  }
  if (Math.floor(T.t / 90) > before) {
    T.cycles++;
    if (T.cycles === 1) achieve('breath-cycle', 'One Full Breath');
    if (T.cycles >= 5) achieve('breath-five', 'Breathing With the Vale');
  }
  if (shot || !T.lens) return;
  for (const e of ECHO_SITES) {
    if (T.echoes.includes(e.id)) continue;
    if (dist(p.x, p.y, e.x, e.y) < 78 && !state.balloon.boarded && !state.dragon.riding) {
      T.echoes.push(e.id);
      p.coins += e.coins; p.earned += e.coins; p.essence += e.essence;
      gainXp(24, 'echo'); burst(e.x, e.y - 80, '#b8e6ff', 56, 240); sfx('quest'); sfx('bell');
      toast(`🔍✦ ECHO CLAIMED ${T.echoes.length}/5 — ${e.name}: +${e.coins} coins, +${e.essence} essence, left for you a century ago.`, 6);
      if (T.echoes.length >= 5) {
        p.coins += 200; p.earned += 200;
        toast('🔍✦ ALL FIVE ECHOES CLAIMED — you have walked the vale that was. Keeper of Yesterday. +200 coins.', 7);
        achieve('echo-all', 'Keeper of Yesterday');
      }
    }
  }
}
function drawBreathVent(v, time) {
  const lvl = breathLevel(), ph = breathPhase().id;
  ctx.save(); ctx.translate(v.x, v.y);
  ctx.fillStyle = 'rgba(20,30,24,0.3)';
  ctx.beginPath(); ctx.ellipse(0, 14, 58, 15, 0, 0, Math.PI * 2); ctx.fill();
  // Stone throat of the vent, widening as the land inhales.
  ctx.fillStyle = '#7a7264';
  ctx.beginPath(); ctx.ellipse(0, 0, 46 + lvl * 10, 17 + lvl * 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(50,44,36,0.7)'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#2e2a24';
  ctx.beginPath(); ctx.ellipse(0, -2, 30 + lvl * 8, 11 + lvl * 3, 0, 0, Math.PI * 2); ctx.fill();
  // Breath plume: drawn in on the inhale, fountain on the exhale.
  const n = ph === 'exhale' ? 9 : ph === 'inhale' ? 6 : 3;
  for (let i = 0; i < n; i++) {
    const u = (time * 0.55 + i / n) % 1;
    const yy = ph === 'inhale' ? -150 + u * 140 : -10 - u * (ph === 'exhale' ? 210 : 90);
    const xx = Math.sin(time * 2 + i * 2.4 + v.x) * (10 + u * 26);
    ctx.fillStyle = v.color; ctx.globalAlpha = (1 - u) * 0.5;
    ctx.beginPath(); ctx.arc(xx, yy, 6 + u * 15, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.font = '800 12px system-ui, sans-serif'; ctx.textAlign = 'center';
  const label = `🌬 ${v.name} · ${ph.toUpperCase()}`;
  const lw = ctx.measureText(label).width + 18;
  ctx.globalAlpha *= labelFade(label, 0, -184.5); // Quiet Labels
  ctx.fillStyle = 'rgba(16,24,20,0.7)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -196, lw, 23, 7); ctx.fill();
  ctx.fillStyle = '#d8f2ff'; ctx.fillText(label, 0, -181); ctx.globalAlpha = 1;
  ctx.restore();
}
function drawEchoSite(e, time) {
  const claimed = state.tide.echoes.includes(e.id);
  const near = dist(state.player.x, state.player.y, e.x, e.y) < 460;
  ctx.save(); ctx.translate(e.x, e.y);
  if (e.kind === 'bridge') {
    // The drowned bridge: broken stubs now, whole planks in the lens.
    ctx.fillStyle = '#6a5138';
    ctx.fillRect(-PAST_BRIDGE.hw - 40, -16, 70, 32);
    ctx.fillRect(PAST_BRIDGE.hw - 30, -16, 70, 32);
    if (state.tide.lens) {
      ctx.fillStyle = 'rgba(214,178,116,0.92)';
      for (let x = -PAST_BRIDGE.hw; x < PAST_BRIDGE.hw; x += 26) ctx.fillRect(x, -PAST_BRIDGE.hh, 22, PAST_BRIDGE.hh * 2);
      ctx.strokeStyle = 'rgba(120,84,40,0.8)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-PAST_BRIDGE.hw, -PAST_BRIDGE.hh - 16); ctx.lineTo(PAST_BRIDGE.hw, -PAST_BRIDGE.hh - 16); ctx.stroke();
      for (let x = -PAST_BRIDGE.hw; x <= PAST_BRIDGE.hw; x += 50) {
        ctx.beginPath(); ctx.moveTo(x, -PAST_BRIDGE.hh - 16); ctx.lineTo(x, -PAST_BRIDGE.hh); ctx.stroke();
      }
    }
  } else {
    // Ruin now; in the lens the structure stands whole and lamplit.
    ctx.fillStyle = '#8a8478';
    ctx.fillRect(-44, -58, 20, 58); ctx.fillRect(24, -40, 20, 40);
    if (state.tide.lens) {
      ctx.fillStyle = 'rgba(240,224,192,0.95)';
      ctx.fillRect(-44, -128, 20, 128); ctx.fillRect(24, -128, 20, 128);
      ctx.beginPath(); ctx.moveTo(-58, -128); ctx.lineTo(0, -168); ctx.lineTo(58, -128); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(120,96,60,0.8)'; ctx.lineWidth = 3; ctx.stroke();
      const glow = ctx.createRadialGradient(0, -70, 4, 0, -70, 90);
      glow.addColorStop(0, 'rgba(255,214,140,0.75)'); glow.addColorStop(1, 'rgba(255,214,140,0)');
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, -70, 90, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (!claimed) {
    const bob = Math.sin(time * 2.8 + e.x) * 6;
    ctx.font = '26px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(state.tide.lens ? '🔍' : '🕰', 0, -150 + bob);
    if (near) {
      ctx.font = '800 12px system-ui, sans-serif';
      const label = state.tide.lens ? `🔍 ${e.name} — step in to claim the echo` : `🕰 ${e.name} — raise the Yesterday Lens (H)`;
      const lw = ctx.measureText(label).width + 18;
  ctx.globalAlpha *= labelFade(label, 0, -184.5); // Quiet Labels
      ctx.fillStyle = 'rgba(16,24,20,0.72)';
      ctx.beginPath(); ctx.roundRect(-lw / 2, -196, lw, 23, 7); ctx.fill();
      ctx.fillStyle = '#d8f2ff'; ctx.fillText(label, 0, -181); ctx.globalAlpha = 1;
    }
  }
  ctx.restore();
}
// Screen-space: the lens ring and the heartbeat edge-ripple.
function drawSpeedStreaks(W, H, time) {
  // Wind streaks rake the frame edges at speed — sprint, gallop, sail
  // and flight all feel fast without touching resolution or blur.
  const sp = state.camera.speed || 0;
  if (sp < 330 || state.mapOpen) return;
  const a = clamp((sp - 330) / 320, 0, 1) * 0.5;
  ctx.save(); ctx.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    const seed = i * 12.9898 + Math.floor(time * 7) * 78.233;
    const u = Math.abs(Math.sin(seed) * 43758.5453) % 1;
    const v = Math.abs(Math.sin(seed * 1.7) * 12543.123) % 1;
    const edge = i % 4;
    const len = 46 + u * 90 * (sp / 540);
    ctx.strokeStyle = `rgba(255,252,240,${(a * (0.35 + v * 0.65)).toFixed(3)})`;
    ctx.lineWidth = 2 + v * 2.4;
    ctx.beginPath();
    if (edge === 0) { const x = u * W, y = 14 + v * 70; ctx.moveTo(x, y); ctx.lineTo(x - len * 0.35, y + len * 0.22); }
    else if (edge === 1) { const x = u * W, y = H - 14 - v * 70; ctx.moveTo(x, y); ctx.lineTo(x - len * 0.35, y - len * 0.22); }
    else if (edge === 2) { const x = 14 + v * 80, y = u * H; ctx.moveTo(x, y); ctx.lineTo(x + len, y + len * 0.12); }
    else { const x = W - 14 - v * 80, y = u * H; ctx.moveTo(x, y); ctx.lineTo(x - len, y + len * 0.12); }
    ctx.stroke();
  }
  ctx.restore();
}
function drawTideOverlay(W, H, time) {
  const T = state.tide, p = state.player;
  if (state.started && T.flow < FLOW_BEATS.length && (state.questIndex <= 2 || shot === 'tide') && !state.mapOpen) {
    const b = FLOW_BEATS[T.flow];
    ctx.font = '800 13px system-ui, sans-serif'; ctx.textAlign = 'left';
    const line = `${b.icon} ${b.title} (${T.flow + 1}/4) — ${b.hint}`;
    const w = Math.min(W - 32, ctx.measureText(line).width + 26);
    ctx.fillStyle = 'rgba(24,20,12,0.78)'; ctx.beginPath(); ctx.roundRect(16, H - 164, w, 30, 9); ctx.fill();
    ctx.strokeStyle = 'rgba(255,214,140,0.55)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#ffe9bd'; ctx.fillText(line, 29, H - 144);
  }
  if (pulseWindow() && !state.mapOpen) {
    const a = 0.16 + 0.1 * Math.sin(time * 20);
    ctx.strokeStyle = `rgba(120,200,255,${a})`; ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, W - 10, H - 10);
    ctx.strokeStyle = `rgba(255,210,90,${a * 0.8})`; ctx.lineWidth = 4;
    ctx.strokeRect(14, 14, W - 28, H - 28);
  }
  if (!T.lens) return;
  const cam = state.camera;
  const sx = W / 2 + (p.x - cam.x) * cam.zoom, sy = H / 2 + (p.y - 40 - cam.y) * cam.zoom;
  const r = 340 * cam.zoom;
  // Dual-time contrast: the present outside the ring goes cold and
  // desaturated; inside, a century ago burns warm gold at full
  // saturation with time-sand rising against gravity.
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.arc(sx, sy, r, 0, Math.PI * 2, true);
  ctx.fillStyle = 'rgba(64,84,104,0.22)'; ctx.fill('evenodd');
  ctx.restore();
  ctx.save();
  ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.clip();
  const warm = ctx.createRadialGradient(sx, sy, r * 0.15, sx, sy, r);
  warm.addColorStop(0, 'rgba(255,196,92,0.20)'); warm.addColorStop(0.75, 'rgba(255,170,70,0.13)'); warm.addColorStop(1, 'rgba(255,150,60,0.05)');
  ctx.fillStyle = warm; ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
  for (let i = 0; i < 46; i++) { // gold time-sand, rising
    const u = (time * 0.16 + i / 46) % 1;
    const gx = sx + Math.sin(i * 12.9898) * r * 0.92, gy = sy + r - u * r * 2;
    if (Math.hypot(gx - sx, gy - sy) > r - 6) continue;
    ctx.fillStyle = `rgba(255,214,120,${0.25 + 0.55 * (1 - u)})`;
    ctx.beginPath(); ctx.arc(gx + Math.sin(time * 2 + i) * 5, gy, 1.6 + (i % 3), 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  // Chromatic boundary halo: cyan and magenta fringes split around gold.
  ctx.strokeStyle = 'rgba(110,220,255,0.55)'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(sx - 3, sy, r + 3, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,120,200,0.4)';
  ctx.beginPath(); ctx.arc(sx + 3, sy, r + 3, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = T.sand < 0.12 && Math.sin(time * 18) > 0 ? 'rgba(255,120,110,0.95)' : 'rgba(168,220,255,0.9)'; ctx.lineWidth = 3.5; // flicker warning
  ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,214,140,0.65)'; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.arc(sx, sy, r - 9, 0, Math.PI * 2); ctx.stroke();
  ctx.font = '800 13px system-ui, sans-serif'; ctx.textAlign = 'center';
  const label = `🔍 YESTERDAY LENS · echoes ${T.echoes.length}/5 · sand ${Math.ceil(T.sand * 12)}s · H lowers`;
  const lw = ctx.measureText(label).width + 20;
  const lensY = Math.min(sy + r + 10, H - 92); // never under the control bar
  ctx.globalAlpha *= labelFade(label, sx, lensY + 12); // Quiet Labels
  ctx.fillStyle = 'rgba(16,28,40,0.78)';
  ctx.beginPath(); ctx.roundRect(sx - lw / 2, lensY, lw, 24, 8); ctx.fill();
  ctx.fillStyle = '#d8f2ff'; ctx.fillText(label, sx, lensY + 16); ctx.globalAlpha = 1;
}

// Weavers' Workshops of the Vale: civilization learns to clothe itself.
// Six looms weave six cloths — Ember wool blankets, Pinewood linen,
// Starfall star-cloaks, Crystal starweave, Grove glow-silk and Amber
// carpets. A raised workshop is alive: the shuttle flies, warp threads
// hum, dyed banners dry on the line and the bolt grows on the beam —
// faster with ranch herds supplying wool and silk, faster still in
// winter when the whole vale wants warming. E throws the shuttle to
// hurry a bolt, and sells a finished bolt for coins and morale; every
// loom standing bends the living vale — sailcloth and warm work-clothes
// hurry the fleet and the fields. Weaver families settle by the loom,
// all six make you Master Weaver, and both maps pin every workshop.
const WEAVE_SHOPS = [
  { id: 'ember-wool',    name: 'Ember Wool Workshop',    cloth: 'Ember Wool Blankets', icon: '🧶', x: 1750, y: 2620, coins: 85,  cost: { timber: 6 },             color: '#e8843c' },
  { id: 'pine-linen',    name: 'Pinewood Linen Workshop', cloth: 'Pinewood Linen',      icon: '🧵', x: 640,  y: 1420, coins: 80,  cost: { timber: 6 },             color: '#4fae62' },
  { id: 'star-cloak',    name: 'Starfall Cloak Workshop', cloth: 'Starfall Star-Cloaks', icon: '🌠', x: 2980, y: 560,  coins: 155, cost: { timber: 5, iron: 3 },    color: '#7a6fd0' },
  { id: 'crystal-weave', name: 'Crystal Starweave Workshop', cloth: 'Crystal Starweave', icon: '✨', x: 4420, y: 1280, coins: 170, cost: { timber: 5, crystal: 3 }, color: '#57c8c0' },
  { id: 'grove-silk',    name: 'Grove Silk Workshop',     cloth: 'Grove Glow-Silk',      icon: '🦋', x: 2820, y: 1900, coins: 130, cost: { timber: 6, wheat: 3 },   color: '#6fc36a' },
  { id: 'amber-carpet',  name: 'Amber Carpet Workshop',   cloth: 'Amber Carpets',        icon: '🟧', x: 760,  y: 3180, coins: 120, cost: { timber: 6, wheat: 3 },   color: '#d9a441' },
];
state.weaveDefs = WEAVE_SHOPS; // HUD ledger + both maps' pins
const weaveBuilt = (w) => state.weave.built.includes(w.id);
// Every loom bends the living vale: sailcloth hurries the fleet and
// warm work-clothes keep hands in the fields through the cold.
function weaveSailFactor() { return 1 - state.weave.built.length * 0.012; }
function weaveCropBoost() { return 1 + state.weave.built.length * 0.015; }
// Ranch herds supply the fibre; winter demand sets every shuttle flying.
function weaveBoost() {
  return (1 + state.ranch.built.length * 0.06)
    * (seasonOf(state.day).id === 'winter' ? 1.35 : 1)
    * (state.village.built.includes('school') ? 1.1 : 1);
}
function weaveLabel(w) {
  const W = state.weave;
  if (!weaveBuilt(w))
    return `E — raise the ${w.name} ${w.icon} (${costText(w.cost, w.coins)} · ${w.cloth} warm the vale, hurry fleet and fields)`;
  const b = W.bolt[w.id] || 0;
  if (b >= 1) return `E — sell a bolt of ${w.cloth} ${w.icon} at the ${w.name} (bolts ${W.bolts} · looms ${W.built.length}/6)`;
  const cd = Math.ceil(W.throwAt - state.elapsed);
  return cd > 0
    ? `${w.icon} ${w.name} · bolt ${Math.floor(b * 100)}% · next shuttle ${cd}s`
    : `E — throw the shuttle 🪡 at the ${w.name} (hurry the bolt · ${Math.floor(b * 100)}%)`;
}
function interactWeave(w) {
  const W = state.weave, p = state.player;
  if (!weaveBuilt(w)) {
    if (!canAfford(w.cost, w.coins)) {
      toast(`${w.icon} The ${w.name} needs ${costText(w.cost, w.coins)} — gather timber, then raise the loom for ${w.cloth}.`, 4);
      sfx('pop'); return;
    }
    payCost(w.cost, w.coins);
    W.built.push(w.id); W.bolt[w.id] = 0.25;
    burst(w.x, w.y - 140, w.color, 48, 210);
    state.festival.morale = clamp(state.festival.morale + 3, 0, 100);
    sfx('quest'); sfx('bell'); gainXp(20, 'weave');
    toast(`${w.icon} The ${w.name} is weaving (${W.built.length}/6)! Shuttle flying, banners drying — morale +3.`, 5.5);
    achieve('weave-first', 'First Thread');
    if (W.built.length >= 6) {
      p.coins += 230; p.earned += 230;
      for (const q of WEAVE_SHOPS) launchFirework(q.x, q.y - 360);
      toast('🧶✦ ALL SIX LOOMS WEAVING — wool, linen, star-cloaks, starweave, glow-silk and carpets clothe one vale! You are Master Weaver of Lantern Vale. +230 coins.', 6.5);
      achieve('weave-all', 'Master Weaver of Lantern Vale');
    }
    return;
  }
  if ((W.bolt[w.id] || 0) >= 1) {
    const winter = seasonOf(state.day).id === 'winter';
    const pay = Math.round((15 + W.built.length * 4 + state.festival.morale / 5) * (winter ? 1.4 : 1));
    W.bolt[w.id] = 0.12; W.bolts++; W.collects++;
    p.coins += pay; p.earned += pay; W.earned += pay;
    state.festival.morale = clamp(state.festival.morale + 1, 0, 100);
    burst(w.x, w.y - 160, w.color, 44, 200);
    sfx('coin'); sfx('bell'); gainXp(10, 'weave-sell');
    toast(`${w.icon} A bolt of ${w.cloth} sold at the ${w.name}: +${pay} coins${winter ? ' (winter warmth premium!)' : ''}, morale +1 · bolts ${W.bolts}. The vale dresses by your looms.`, 5);
    if (W.collects >= 10) achieve('weave-sell-10', 'Ten Bolts Sold');
    return;
  }
  if (state.elapsed < W.throwAt) {
    toast(`${w.icon} The shuttle is still flying — bolt ${Math.floor((W.bolt[w.id] || 0) * 100)}%. Ranch fibre and winter demand hurry every loom.`, 4);
    sfx('pop'); return;
  }
  W.throwAt = state.elapsed + 16; W.thrown++;
  W.bolt[w.id] = Math.min(1, (W.bolt[w.id] || 0) + 0.1);
  burst(w.x + 40, w.y - 110, '#ffe9a8', 30, 160);
  sfx('pop'); gainXp(4, 'weave-throw');
  toast(`🪡 Shuttle thrown at the ${w.name} — ${w.cloth} bolt ${Math.floor(W.bolt[w.id] * 100)}%, the warp sings.`, 4.5);
}
function updateWeave(dt) {
  if (shot) return; // screenshot poses hold still
  const W = state.weave;
  if (!W.built.length) return;
  const boost = weaveBoost();
  for (const w of WEAVE_SHOPS) {
    if (!weaveBuilt(w)) continue;
    const b = W.bolt[w.id] || 0;
    if (b >= 1) continue;
    W.bolt[w.id] = Math.min(1, b + dt / 48 * (0.8 + state.festival.morale / 250) * boost);
    if (W.bolt[w.id] >= 1 && dist(state.player.x, state.player.y, w.x, w.y) < 1100)
      toast(`${w.icon} A bolt of ${w.cloth} is finished at the ${w.name} — E to sell it!`, 3.4);
  }
}
function drawWeave(w, time, lit) {
  const built = weaveBuilt(w);
  const b = state.weave.bolt[w.id] || 0;
  const ready = built && b >= 1;
  ctx.save(); ctx.translate(w.x, w.y);
  // Long shadow and the fenced workshop yard.
  ctx.fillStyle = 'rgba(24,20,30,0.30)';
  ctx.beginPath(); ctx.ellipse(52, 58, 200, 34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = built ? 'rgba(196,164,120,0.40)' : 'rgba(196,164,120,0.26)';
  ctx.beginPath(); ctx.roundRect(-185, -60, 370, 124, 30); ctx.fill();
  ctx.strokeStyle = built ? 'rgba(120,92,58,0.8)' : 'rgba(120,92,58,0.45)'; ctx.lineWidth = 3.4; ctx.stroke();
  if (!built) {
    ctx.strokeStyle = w.color; ctx.globalAlpha = 0.65; ctx.lineWidth = 2.6; ctx.setLineDash([9, 7]);
    ctx.beginPath(); ctx.roundRect(-162, -48, 324, 100, 22); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    // Spools of dyed thread waiting for their loom.
    for (let i = 0; i < 3; i++) {
      const sx = 84 + i * 34;
      ctx.fillStyle = ['#c94f4f', '#3c7ea8', '#e8a13c'][i];
      ctx.beginPath(); ctx.roundRect(sx, 6, 24, 38, 6); ctx.fill();
      ctx.fillStyle = '#8a6a3a'; ctx.fillRect(sx - 3, 0, 30, 7); ctx.fillRect(sx - 3, 43, 30, 7);
    }
    plotSign(`${w.icon} WEAVER'S PLOT`, 0, 19); // Survey stakes, not billboards
  } else {
    if (ready || lit) {
      const gr = ctx.createRadialGradient(0, -100, 6, 0, -100, 240);
      gr.addColorStop(0, ready ? 'rgba(255,214,150,0.42)' : 'rgba(255,214,150,0.24)');
      gr.addColorStop(1, 'rgba(255,214,150,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, -100, 240, 0, Math.PI * 2); ctx.fill();
    }
    // The workshop: cream walls, region-coloured roof, lit window.
    ctx.fillStyle = 'rgba(24,20,30,0.28)';
    ctx.beginPath(); ctx.ellipse(-104, 52, 80, 14, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f6efdd'; ctx.beginPath(); ctx.roundRect(-168, -30, 128, 82, 8); ctx.fill();
    ctx.strokeStyle = '#8a7a5c'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = w.color;
    ctx.beginPath();
    ctx.moveTo(-178, -26); ctx.lineTo(-104, -82); ctx.lineTo(-30, -26);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(60,44,28,0.55)'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = lit || ready ? '#ffe9a8' : '#bfe0f2';
    ctx.beginPath(); ctx.roundRect(-152, -12, 34, 34, 4); ctx.fill();
    ctx.strokeStyle = '#8a7a5c'; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-135, -12); ctx.lineTo(-135, 22); ctx.moveTo(-152, 5); ctx.lineTo(-118, 5); ctx.stroke();
    ctx.fillStyle = '#6e4a2c'; ctx.beginPath(); ctx.roundRect(-96, -6, 36, 58, 5); ctx.fill();
    ctx.fillStyle = '#ffd23c'; ctx.beginPath(); ctx.arc(-68, 24, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.font = '20px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(w.icon, -104, -50);
    // The great loom: timber frame, warp threads, growing cloth.
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-6, 52); ctx.lineTo(-6, -128);
    ctx.moveTo(128, 52); ctx.lineTo(128, -128);
    ctx.moveTo(-14, -128); ctx.lineTo(136, -128);
    ctx.moveTo(-14, 44); ctx.lineTo(136, 44);
    ctx.stroke();
    ctx.lineCap = 'butt';
    // Warp threads shimmering down the frame.
    ctx.strokeStyle = 'rgba(242,227,194,0.75)'; ctx.lineWidth = 1.6;
    for (let i = 0; i < 13; i++) {
      const tx = 2 + i * 10;
      ctx.beginPath(); ctx.moveTo(tx, -124); ctx.lineTo(tx + Math.sin(time * 2.4 + i) * 1.6, 40); ctx.stroke();
    }
    // Woven cloth rising from the beam as the bolt grows.
    const ch = 150 * b;
    ctx.fillStyle = w.color;
    ctx.beginPath(); ctx.roundRect(-2, 44 - ch, 126, ch, 4); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    for (let i = 0; i < 4; i++) if (ch > 18 + i * 34) ctx.fillRect(-2, 44 - ch + 8 + i * 34, 126, 7);
    ctx.strokeStyle = 'rgba(60,44,28,0.5)'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.roundRect(-2, 44 - ch, 126, Math.max(ch, 2), 4); ctx.stroke();
    // The shuttle flying back and forth across the warp.
    const sx = 61 + Math.sin(time * 3.4 + w.x) * 52;
    const sy = 30 - ch - 8 + Math.abs(Math.cos(time * 3.4 + w.x)) * 4;
    ctx.fillStyle = '#8a5a2c';
    ctx.beginPath(); ctx.ellipse(sx, sy, 17, 6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd23c'; ctx.beginPath(); ctx.arc(sx, sy, 3.6, 0, Math.PI * 2); ctx.fill();
    // Dyed banners drying on the line beside the loom.
    ctx.strokeStyle = 'rgba(90,80,60,0.8)'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(142, -104); ctx.lineTo(196, -92); ctx.stroke();
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(196, 52); ctx.lineTo(196, -92); ctx.stroke();
    ctx.lineCap = 'butt';
    for (let i = 0; i < 3; i++) {
      const bx = 146 + i * 17, sway = Math.sin(time * 2.2 + i * 1.3 + w.x) * 3;
      ctx.fillStyle = [w.color, '#c94f4f', '#3c7ea8'][i];
      ctx.beginPath();
      ctx.moveTo(bx, -102 + i * 4); ctx.lineTo(bx + 14, -100 + i * 4);
      ctx.lineTo(bx + 14 + sway, -62 + i * 4); ctx.lineTo(bx + sway, -64 + i * 4);
      ctx.closePath(); ctx.fill();
    }
    // The weaver at the bench, arms to the loom.
    const bob = Math.abs(Math.sin(time * 3.4 + w.x)) * 2;
    ctx.fillStyle = w.color;
    ctx.beginPath(); ctx.roundRect(-38, 12 - bob, 17, 36, 7); ctx.fill();
    ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.arc(-29.5, 4 - bob, 8.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5a3a22';
    ctx.beginPath(); ctx.arc(-29.5, 1 - bob, 9.2, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = '#f2c9a0'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-24, 22 - bob); ctx.lineTo(-6, 30 - ch * 0.4); ctx.stroke();
    ctx.lineCap = 'butt';
  }
  const label = !built ? `${w.icon} ${w.name} — plot`
    : ready ? `${w.icon} ${w.cloth.toUpperCase()} BOLT READY · ${w.name}`
    : `${w.icon} ${w.name} · bolt ${Math.floor(b * 100)}%`;
  ctx.font = '800 13px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, -163.5); // Quiet Labels
  ctx.fillStyle = 'rgba(24,18,16,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -176, lw, 25, 8); ctx.fill();
  ctx.fillStyle = ready ? '#ffd23c' : '#ffe9c8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -163); ctx.globalAlpha = 1;
  ctx.restore();
}

// Kilns of the Vale: civilization learns to keep what it grows. Six
// beehive kilns fire six wares — Ember hearthware, Pinewood celadon,
// Starfall starware, Crystal crystalware, Grove leafware and Harbor
// saltware. A raised kiln is alive: the fire mouth breathes, smoke
// curls from the chimney, the potter's wheel spins and glazed pots
// crowd the drying shelves while the firing climbs — faster with mine
// glazes and aqueduct water for the clay, faster still in autumn when
// the whole vale lays in stores. E stokes the fire to hurry a firing,
// and unloads a finished firing for coins and morale; every kiln
// standing bends the living vale — storage jars keep more of every
// harvest and sealed feast-jars keep morale from cooling. Potter
// families settle by the kiln, all six make you Master Potter, and
// both maps pin every kiln.
const KILNS = [
  { id: 'ember-kiln',   name: 'Ember Hearthware Kiln',   ware: 'Ember Hearthware',   icon: '🏺', x: 2050, y: 2820, coins: 85,  cost: { timber: 6 },             color: '#c9602e' },
  { id: 'pine-kiln',    name: 'Pinewood Celadon Kiln',   ware: 'Pinewood Celadon',   icon: '🍵', x: 700,  y: 880,  coins: 80,  cost: { timber: 6 },             color: '#5da87a' },
  { id: 'star-kiln',    name: 'Starfall Starware Kiln',  ware: 'Starfall Starware',  icon: '🌟', x: 2620, y: 380,  coins: 155, cost: { timber: 5, iron: 3 },    color: '#7a6fd0' },
  { id: 'crystal-kiln', name: 'Crystal Crystalware Kiln', ware: 'Crystal Crystalware', icon: '🔷', x: 4280, y: 980, coins: 170, cost: { timber: 5, crystal: 3 }, color: '#57c8c0' },
  { id: 'grove-kiln',   name: 'Grove Leafware Kiln',     ware: 'Grove Leafware',     icon: '🍃', x: 2420, y: 2280, coins: 130, cost: { timber: 6, wheat: 3 },   color: '#6fc36a' },
  { id: 'harbor-kiln',  name: 'Harbor Saltware Kiln',    ware: 'Harbor Saltware',    icon: '🧂', x: 3480, y: 3080, coins: 120, cost: { timber: 6, wheat: 3 },   color: '#3c7ea8' },
];
state.kilnDefs = KILNS; // HUD ledger + both maps' pins
const kilnBuilt = (k) => state.kiln.built.includes(k.id);
// Every kiln bends the living vale: storage jars keep more of every
// harvest and sealed feast-jars slow morale's cooling.
function kilnJarBoost() { return 1 + state.kiln.built.length * 0.02; }
function kilnMoraleFactor() { return 1 - state.kiln.built.length * 0.07; }
// Mine glazes and aqueduct water feed the clay; autumn lays in stores.
function kilnBoost() {
  return (1 + state.mine.built.length * 0.05 + state.aqua.built.length * 0.04)
    * (seasonOf(state.day).id === 'autumn' ? 1.35 : 1)
    * (state.village.built.includes('smithy') ? 1.1 : 1);
}
function kilnLabel(k) {
  const K = state.kiln;
  if (!kilnBuilt(k))
    return `E — raise the ${k.name} ${k.icon} (${costText(k.cost, k.coins)} · ${k.ware} keeps harvests and feasts)`;
  const f = K.firing[k.id] || 0;
  if (f >= 1) return `E — unload the firing of ${k.ware} ${k.icon} at the ${k.name} (firings ${K.firings} · kilns ${K.built.length}/6)`;
  const cd = Math.ceil(K.stokeAt - state.elapsed);
  return cd > 0
    ? `${k.icon} ${k.name} · firing ${Math.floor(f * 100)}% · next stoke ${cd}s`
    : `E — stoke the kiln 🔥 at the ${k.name} (hurry the firing · ${Math.floor(f * 100)}%)`;
}
function interactKiln(k) {
  const K = state.kiln, p = state.player;
  if (!kilnBuilt(k)) {
    if (!canAfford(k.cost, k.coins)) {
      toast(`${k.icon} The ${k.name} needs ${costText(k.cost, k.coins)} — gather timber, then raise the kiln for ${k.ware}.`, 4);
      sfx('pop'); return;
    }
    payCost(k.cost, k.coins);
    K.built.push(k.id); K.firing[k.id] = 0.25;
    burst(k.x, k.y - 140, k.color, 48, 210);
    state.festival.morale = clamp(state.festival.morale + 3, 0, 100);
    sfx('quest'); sfx('bell'); gainXp(20, 'kiln');
    toast(`${k.icon} The ${k.name} is firing (${K.built.length}/6)! Fire mouth breathing, wheel spinning — morale +3.`, 5.5);
    achieve('kiln-first', 'First Firing');
    if (K.built.length >= 6) {
      p.coins += 230; p.earned += 230;
      for (const q of KILNS) launchFirework(q.x, q.y - 360);
      toast('🏺✦ ALL SIX KILNS FIRING — hearthware, celadon, starware, crystalware, leafware and saltware keep one vale! You are Master Potter of Lantern Vale. +230 coins.', 6.5);
      achieve('kiln-all', 'Master Potter of Lantern Vale');
    }
    return;
  }
  if ((K.firing[k.id] || 0) >= 1) {
    const autumn = seasonOf(state.day).id === 'autumn';
    const pay = Math.round((15 + K.built.length * 4 + state.festival.morale / 5) * (autumn ? 1.4 : 1));
    K.firing[k.id] = 0.12; K.firings++; K.collects++;
    p.coins += pay; p.earned += pay; K.earned += pay;
    state.festival.morale = clamp(state.festival.morale + 1, 0, 100);
    burst(k.x, k.y - 160, k.color, 44, 200);
    sfx('coin'); sfx('bell'); gainXp(10, 'kiln-unload');
    toast(`${k.icon} A firing of ${k.ware} unloaded at the ${k.name}: +${pay} coins${autumn ? ' (autumn stores premium!)' : ''}, morale +1 · firings ${K.firings}. The vale keeps what it grows.`, 5);
    if (K.collects >= 10) achieve('kiln-unload-10', 'Ten Firings Unloaded');
    return;
  }
  if (state.elapsed < K.stokeAt) {
    toast(`${k.icon} The kiln is still breathing — firing ${Math.floor((K.firing[k.id] || 0) * 100)}%. Mine glazes, aqueduct water and autumn stores hurry every firing.`, 4);
    sfx('pop'); return;
  }
  K.stokeAt = state.elapsed + 16; K.stoked++;
  K.firing[k.id] = Math.min(1, (K.firing[k.id] || 0) + 0.1);
  burst(k.x + 40, k.y - 110, '#ffb35c', 30, 160);
  sfx('pop'); gainXp(4, 'kiln-stoke');
  toast(`🔥 Kiln stoked at the ${k.name} — ${k.ware} firing ${Math.floor(K.firing[k.id] * 100)}%, the dome glows.`, 4.5);
}
function updateKilns(dt) {
  if (shot) return; // screenshot poses hold still
  const K = state.kiln;
  if (!K.built.length) return;
  const boost = kilnBoost();
  for (const k of KILNS) {
    if (!kilnBuilt(k)) continue;
    const f = K.firing[k.id] || 0;
    if (f >= 1) continue;
    K.firing[k.id] = Math.min(1, f + dt / 48 * (0.8 + state.festival.morale / 250) * boost);
    if (K.firing[k.id] >= 1 && dist(state.player.x, state.player.y, k.x, k.y) < 1100)
      toast(`${k.icon} A firing of ${k.ware} is ready at the ${k.name} — E to unload it!`, 3.4);
  }
}
function drawKiln(k, time, lit) {
  const built = kilnBuilt(k);
  const f = state.kiln.firing[k.id] || 0;
  const ready = built && f >= 1;
  ctx.save(); ctx.translate(k.x, k.y);
  // Long shadow and the fenced kiln yard.
  ctx.fillStyle = 'rgba(24,20,30,0.30)';
  ctx.beginPath(); ctx.ellipse(52, 58, 200, 34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = built ? 'rgba(210,170,130,0.40)' : 'rgba(210,170,130,0.26)';
  ctx.beginPath(); ctx.roundRect(-185, -60, 370, 124, 30); ctx.fill();
  ctx.strokeStyle = built ? 'rgba(130,92,58,0.8)' : 'rgba(130,92,58,0.45)'; ctx.lineWidth = 3.4; ctx.stroke();
  if (!built) {
    ctx.strokeStyle = k.color; ctx.globalAlpha = 0.65; ctx.lineWidth = 2.6; ctx.setLineDash([9, 7]);
    ctx.beginPath(); ctx.roundRect(-162, -48, 324, 100, 22); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    // Wet clay lumps waiting for their kiln.
    for (let i = 0; i < 3; i++) {
      const cx = 84 + i * 38;
      ctx.fillStyle = ['#b5764a', '#9a6240', '#c98a5c'][i];
      ctx.beginPath(); ctx.ellipse(cx, 30, 20, 15, 0, Math.PI, 0); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.beginPath(); ctx.ellipse(cx - 6, 21, 7, 4, -0.4, 0, Math.PI * 2); ctx.fill();
    }
    plotSign(`${k.icon} KILN PLOT`, 0, 19); // Survey stakes, not billboards
  } else {
    if (ready || lit) {
      const gr = ctx.createRadialGradient(0, -100, 6, 0, -100, 240);
      gr.addColorStop(0, ready ? 'rgba(255,190,120,0.42)' : 'rgba(255,190,120,0.24)');
      gr.addColorStop(1, 'rgba(255,190,120,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, -100, 240, 0, Math.PI * 2); ctx.fill();
    }
    // The beehive kiln: brick dome, chimney, breathing fire mouth.
    ctx.fillStyle = 'rgba(24,20,30,0.28)';
    ctx.beginPath(); ctx.ellipse(-84, 52, 86, 14, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#b5764a';
    ctx.beginPath();
    ctx.moveTo(-158, 52); ctx.quadraticCurveTo(-156, -84, -84, -96);
    ctx.quadraticCurveTo(-12, -84, -10, 52); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(90,54,30,0.6)'; ctx.lineWidth = 3; ctx.stroke();
    // Brick courses curving over the dome.
    ctx.strokeStyle = 'rgba(90,54,30,0.35)'; ctx.lineWidth = 2.2;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.ellipse(-84, 52 - i * 30, 72 - i * 13, 16 - i * 2, 0, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();
    }
    // Region-coloured band and the chimney with curling smoke.
    ctx.fillStyle = k.color; ctx.fillRect(-146, -34, 124, 12);
    ctx.fillStyle = '#8a5a3a'; ctx.beginPath(); ctx.roundRect(-98, -128, 28, 38, 4); ctx.fill();
    ctx.fillStyle = '#6e4a2c'; ctx.fillRect(-102, -134, 36, 9);
    for (let i = 0; i < 4; i++) {
      const ph = (time * 0.22 + i * 0.25 + k.x * 0.001) % 1;
      ctx.fillStyle = `rgba(242,240,232,${0.5 * (1 - ph)})`;
      ctx.beginPath();
      ctx.arc(-84 + Math.sin(ph * 6 + i) * 14 + ph * 30, -140 - ph * 74, 7 + ph * 13, 0, Math.PI * 2);
      ctx.fill();
    }
    // The fire mouth: glow deepens as the firing climbs, flames flicker.
    const flick = 0.85 + Math.sin(time * 9 + k.x) * 0.15;
    ctx.fillStyle = '#3a2418';
    ctx.beginPath();
    ctx.moveTo(-116, 52); ctx.quadraticCurveTo(-114, -6, -84, -10);
    ctx.quadraticCurveTo(-54, -6, -52, 52); ctx.closePath(); ctx.fill();
    const fg = ctx.createRadialGradient(-84, 40, 4, -84, 40, 52);
    fg.addColorStop(0, `rgba(255,214,120,${(0.35 + f * 0.6) * flick})`);
    fg.addColorStop(0.55, `rgba(255,130,50,${(0.25 + f * 0.5) * flick})`);
    fg.addColorStop(1, 'rgba(255,90,30,0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(-110, 52); ctx.quadraticCurveTo(-108, 2, -84, -2);
    ctx.quadraticCurveTo(-60, 2, -58, 52); ctx.closePath(); ctx.fill();
    for (let i = 0; i < 3; i++) {
      const fx = -100 + i * 16, fh = (16 + f * 22) * (0.8 + Math.sin(time * 11 + i * 2.1 + k.x) * 0.25);
      ctx.fillStyle = i === 1 ? '#ffd873' : '#ff9a3c';
      ctx.beginPath();
      ctx.moveTo(fx - 6, 52); ctx.quadraticCurveTo(fx, 52 - fh, fx + 6, 52);
      ctx.closePath(); ctx.fill();
    }
    ctx.font = '20px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(k.icon, -84, -58);
    // Drying shelves of glazed ware, filling as the firing climbs.
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(28, 52); ctx.lineTo(28, -108);
    ctx.moveTo(158, 52); ctx.lineTo(158, -108);
    ctx.stroke(); ctx.lineCap = 'butt';
    for (let row = 0; row < 3; row++) {
      const sy = -84 + row * 44;
      ctx.fillStyle = '#8a6a3a'; ctx.fillRect(22, sy + 26, 142, 7);
      const pots = Math.round(4 * Math.min(1, f * 1.4 - row * 0.18));
      for (let i = 0; i < 4; i++) {
        const px = 46 + i * 34;
        if (i < pots) {
          ctx.fillStyle = [k.color, '#c9602e', '#3c7ea8', '#e8c85c'][(i + row) % 4];
          ctx.beginPath();
          ctx.moveTo(px - 8, sy + 26); ctx.quadraticCurveTo(px - 13, sy + 6, px - 5, sy + 2);
          ctx.lineTo(px + 5, sy + 2); ctx.quadraticCurveTo(px + 13, sy + 6, px + 8, sy + 26);
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fillRect(px - 6, sy - 1, 12, 4);
        } else {
          ctx.fillStyle = 'rgba(160,120,84,0.55)';
          ctx.beginPath(); ctx.ellipse(px, sy + 20, 10, 7, 0, Math.PI, 0); ctx.fill();
        }
      }
    }
    // The potter at the spinning wheel, clay rising under her hands.
    const bob = Math.abs(Math.sin(time * 3.1 + k.x)) * 2;
    ctx.fillStyle = '#6e4a2c'; ctx.beginPath(); ctx.ellipse(4, 40, 19, 6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(0, 40, 8, 12);
    const clayH = 8 + ((time * 0.14 + k.x * 0.01) % 1) * 16;
    ctx.fillStyle = '#b5764a';
    ctx.beginPath();
    ctx.moveTo(-6, 38); ctx.quadraticCurveTo(-9, 38 - clayH, -3, 36 - clayH);
    ctx.lineTo(11, 36 - clayH); ctx.quadraticCurveTo(17, 38 - clayH, 14, 38);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.roundRect(-34, 12 - bob, 17, 36, 7); ctx.fill();
    ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.arc(-25.5, 4 - bob, 8.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5a3a22';
    ctx.beginPath(); ctx.arc(-25.5, 1 - bob, 9.2, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = '#f2c9a0'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-20, 22 - bob); ctx.lineTo(-4, 34 - clayH * 0.5); ctx.stroke();
    ctx.lineCap = 'butt';
  }
  const label = !built ? `${k.icon} ${k.name} — plot`
    : ready ? `${k.icon} ${k.ware.toUpperCase()} FIRING READY · ${k.name}`
    : `${k.icon} ${k.name} · firing ${Math.floor(f * 100)}%`;
  ctx.font = '800 13px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, -193.5); // Quiet Labels
  ctx.fillStyle = 'rgba(24,18,16,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -206, lw, 25, 8); ctx.fill();
  ctx.fillStyle = ready ? '#ffd23c' : '#ffe9c8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -193); ctx.globalAlpha = 1;
  ctx.restore();
}

// Presses of the Vale: civilization learns to write itself down. Six
// paper mills and print shops make six papers — Ember hearthpaper,
// Pinewood barkpaper, Starfall starchart paper, Crystal vellum, Grove
// leafpaper and Harbor sailpaper. A raised press is alive: white sheets
// flutter on the drying lines, the great screw press rises and falls,
// ink pots crowd the bench and the printed stack grows while the ream
// climbs — faster on weaver rag-fibre and post-office orders, faster
// still when the school and the Grand Library hunger for books, and
// summer's dry wind hurries every sheet. E pulls the press bar to
// hurry a ream, and sells a finished ream for coins, morale and
// research; every press standing bends the living vale — printed maps
// sharpen every lesson the bearer learns. Printer families settle by
// the press, all six make you Master Printer, and both maps pin every
// press.
const PRESSES = [
  { id: 'ember-press',   name: 'Ember Hearthpaper Press',  paper: 'Ember Hearthpaper',    icon: '📜', x: 1180, y: 1420, coins: 90,  cost: { timber: 6 },             color: '#e8843c' },
  { id: 'pine-press',    name: 'Pinewood Barkpaper Press', paper: 'Pinewood Barkpaper',   icon: '🌲', x: 300,  y: 1140, coins: 85,  cost: { timber: 6 },             color: '#4fae62' },
  { id: 'star-press',    name: 'Starfall Starchart Press', paper: 'Starfall Starchart Paper', icon: '✨', x: 2300, y: 300, coins: 160, cost: { timber: 5, iron: 3 },    color: '#7a6fd0' },
  { id: 'crystal-press', name: 'Crystal Vellum Press',     paper: 'Crystal Vellum',       icon: '💎', x: 3980, y: 300,  coins: 175, cost: { timber: 5, crystal: 3 }, color: '#57c8c0' },
  { id: 'grove-press',   name: 'Grove Leafpaper Press',    paper: 'Grove Leafpaper',      icon: '🌿', x: 2740, y: 2460, coins: 135, cost: { timber: 6, wheat: 3 },   color: '#6fc36a' },
  { id: 'harbor-press',  name: 'Harbor Sailpaper Press',   paper: 'Harbor Sailpaper',     icon: '⛵', x: 2580, y: 2980, coins: 125, cost: { timber: 6, wheat: 3 },   color: '#3c7ea8' },
];
state.pressDefs = PRESSES; // HUD ledger + both maps' pins
const pressBuilt = (k) => state.press.built.includes(k.id);
// Every press bends the living vale: printed maps sharpen every lesson.
function pressMapBoost() { return 1 + state.press.built.length * 0.03; }
// Weaver rag-fibre and post orders feed the vats; school and library
// hunger for books; summer's dry wind hurries the drying lines.
function pressBoost() {
  return (1 + state.weave.built.length * 0.04 + state.post.stamps.length * 0.03)
    * (seasonOf(state.day).id === 'summer' ? 1.3 : 1)
    * (state.village.built.includes('school') ? 1.15 : 1)
    * (wonderBuilt('library') ? 1.25 : 1);
}
function pressLabel(k) {
  const K = state.press;
  if (!pressBuilt(k))
    return `E — raise the ${k.name} ${k.icon} (${costText(k.cost, k.coins)} · ${k.paper} for books, letters and maps)`;
  const f = K.ream[k.id] || 0;
  if (f >= 1) return `E — sell the ream of ${k.paper} ${k.icon} at the ${k.name} (reams ${K.reams} · presses ${K.built.length}/6)`;
  const cd = Math.ceil(K.printAt - state.elapsed);
  return cd > 0
    ? `${k.icon} ${k.name} · ream ${Math.floor(f * 100)}% · next pull ${cd}s`
    : `E — pull the press bar 🖨 at the ${k.name} (hurry the ream · ${Math.floor(f * 100)}%)`;
}
function interactPress(k) {
  const K = state.press, p = state.player;
  if (!pressBuilt(k)) {
    if (!canAfford(k.cost, k.coins)) {
      toast(`${k.icon} The ${k.name} needs ${costText(k.cost, k.coins)} — gather timber, then raise the press for ${k.paper}.`, 4);
      sfx('pop'); return;
    }
    payCost(k.cost, k.coins);
    K.built.push(k.id); K.ream[k.id] = 0.25;
    burst(k.x, k.y - 140, k.color, 48, 210);
    state.festival.morale = clamp(state.festival.morale + 3, 0, 100);
    sfx('quest'); sfx('bell'); gainXp(20, 'press');
    toast(`${k.icon} The ${k.name} is printing (${K.built.length}/6)! Sheets on the lines, screw press falling — morale +3.`, 5.5);
    achieve('press-first', 'First Impression');
    if (K.built.length >= 6) {
      p.coins += 240; p.earned += 240;
      for (const q of PRESSES) launchFirework(q.x, q.y - 360);
      toast('📜✦ ALL SIX PRESSES PRINTING — hearthpaper, barkpaper, starcharts, vellum, leafpaper and sailpaper write one vale! You are Master Printer of Lantern Vale. +240 coins.', 6.5);
      achieve('press-all', 'Master Printer of Lantern Vale');
    }
    return;
  }
  if ((K.ream[k.id] || 0) >= 1) {
    const summer = seasonOf(state.day).id === 'summer';
    const pay = Math.round((16 + K.built.length * 4 + state.festival.morale / 5) * (summer ? 1.4 : 1));
    K.ream[k.id] = 0.12; K.reams++; K.collects++;
    p.coins += pay; p.earned += pay; K.earned += pay;
    gainResearch(1); // a ream becomes books in the school and library
    state.festival.morale = clamp(state.festival.morale + 1, 0, 100);
    burst(k.x, k.y - 160, '#fff6e0', 44, 200);
    sfx('coin'); sfx('bell'); gainXp(10, 'press-sell');
    toast(`${k.icon} A ream of ${k.paper} sold at the ${k.name}: +${pay} coins${summer ? ' (summer dry-wind premium!)' : ''}, research +1, morale +1 · reams ${K.reams}. The vale writes itself down.`, 5);
    if (K.collects >= 10) achieve('press-sell-10', 'Ten Reams Sold');
    return;
  }
  if (state.elapsed < K.printAt) {
    toast(`${k.icon} The sheets are still drying — ream ${Math.floor((K.ream[k.id] || 0) * 100)}%. Weaver rag, post orders, school, library and summer wind hurry every ream.`, 4);
    sfx('pop'); return;
  }
  K.printAt = state.elapsed + 16; K.printed++;
  K.ream[k.id] = Math.min(1, (K.ream[k.id] || 0) + 0.1);
  burst(k.x - 60, k.y - 120, '#fff6e0', 30, 160);
  sfx('pop'); gainXp(4, 'press-pull');
  toast(`🖨 Press bar pulled at the ${k.name} — ${k.paper} ream ${Math.floor(K.ream[k.id] * 100)}%, the platen falls true.`, 4.5);
}
function updatePresses(dt) {
  if (shot) return; // screenshot poses hold still
  const K = state.press;
  if (!K.built.length) return;
  const boost = pressBoost();
  for (const k of PRESSES) {
    if (!pressBuilt(k)) continue;
    const f = K.ream[k.id] || 0;
    if (f >= 1) continue;
    K.ream[k.id] = Math.min(1, f + dt / 46 * (0.8 + state.festival.morale / 250) * boost);
    if (K.ream[k.id] >= 1 && dist(state.player.x, state.player.y, k.x, k.y) < 1100)
      toast(`${k.icon} A ream of ${k.paper} is ready at the ${k.name} — E to sell it!`, 3.4);
  }
}
function drawPress(k, time, lit) {
  const built = pressBuilt(k);
  const f = state.press.ream[k.id] || 0;
  const ready = built && f >= 1;
  ctx.save(); ctx.translate(k.x, k.y);
  // Long shadow and the fenced press yard.
  ctx.fillStyle = 'rgba(24,20,30,0.30)';
  ctx.beginPath(); ctx.ellipse(52, 58, 200, 34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = built ? 'rgba(232,220,190,0.42)' : 'rgba(232,220,190,0.26)';
  ctx.beginPath(); ctx.roundRect(-185, -60, 370, 124, 30); ctx.fill();
  ctx.strokeStyle = built ? 'rgba(130,104,64,0.8)' : 'rgba(130,104,64,0.45)'; ctx.lineWidth = 3.4; ctx.stroke();
  if (!built) {
    ctx.strokeStyle = k.color; ctx.globalAlpha = 0.65; ctx.lineWidth = 2.6; ctx.setLineDash([9, 7]);
    ctx.beginPath(); ctx.roundRect(-162, -48, 324, 100, 22); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    // Pulp vats waiting for their press.
    for (let i = 0; i < 3; i++) {
      const cx = 84 + i * 38;
      ctx.fillStyle = '#8a6a3a';
      ctx.beginPath(); ctx.moveTo(cx - 17, 12); ctx.lineTo(cx + 17, 12); ctx.lineTo(cx + 13, 44); ctx.lineTo(cx - 13, 44); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f4ecd8';
      ctx.beginPath(); ctx.ellipse(cx, 12, 17, 5.5, 0, 0, Math.PI * 2); ctx.fill();
    }
    plotSign(`${k.icon} PRESS PLOT`, 0, 19); // Survey stakes, not billboards
  } else {
    if (ready || lit) {
      const gr = ctx.createRadialGradient(0, -100, 6, 0, -100, 240);
      gr.addColorStop(0, ready ? 'rgba(255,240,200,0.44)' : 'rgba(255,240,200,0.24)');
      gr.addColorStop(1, 'rgba(255,240,200,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, -100, 240, 0, Math.PI * 2); ctx.fill();
    }
    // The screw press: timber frame, turning screw, falling platen.
    ctx.fillStyle = 'rgba(24,20,30,0.28)';
    ctx.beginPath(); ctx.ellipse(-84, 52, 86, 14, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#7a5230';
    ctx.fillRect(-150, -118, 16, 170); ctx.fillRect(-34, -118, 16, 170);
    ctx.fillRect(-158, -132, 148, 20); ctx.fillRect(-158, 34, 148, 18);
    ctx.fillStyle = k.color; ctx.fillRect(-158, -132, 148, 8);
    // The great screw, its thread winding as the platen breathes.
    const pressPh = 0.5 + Math.sin(time * 1.6 + k.x) * 0.5;
    const platenY = -58 + pressPh * 34;
    ctx.strokeStyle = '#5a3a22'; ctx.lineWidth = 13; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-84, -112); ctx.lineTo(-84, platenY); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,235,200,0.55)'; ctx.lineWidth = 3;
    for (let i = 0; i < 5; i++) {
      const sy = -106 + i * 11 + pressPh * 5;
      ctx.beginPath(); ctx.moveTo(-93, sy); ctx.lineTo(-75, sy + 6); ctx.stroke();
    }
    // The long pull bar the printer hauls.
    const barA = -0.5 + pressPh * 0.85;
    ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(-84, -122);
    ctx.lineTo(-84 + Math.cos(barA) * 92, -122 + Math.sin(barA) * 92); ctx.stroke();
    ctx.fillStyle = '#c9602e';
    ctx.beginPath(); ctx.arc(-84 + Math.cos(barA) * 92, -122 + Math.sin(barA) * 92, 8, 0, Math.PI * 2); ctx.fill();
    ctx.lineCap = 'butt';
    // Platen, inked type block and the sheet being printed.
    ctx.fillStyle = '#4a341e'; ctx.fillRect(-126, platenY, 84, 14);
    ctx.fillStyle = '#2c2c38'; ctx.fillRect(-118, platenY + 14, 68, 8);
    ctx.fillStyle = '#fffaf0'; ctx.fillRect(-122, 24, 76, 10);
    ctx.fillStyle = k.color;
    for (let i = 0; i < 3; i++) ctx.fillRect(-114, 26.5 + i * 2.6, 60 - i * 9, 1.4);
    ctx.font = '20px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(k.icon, -84, -152);
    // Drying lines of white sheets, filling and fluttering with the ream.
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(28, 52); ctx.lineTo(28, -122);
    ctx.moveTo(162, 52); ctx.lineTo(162, -122);
    ctx.stroke(); ctx.lineCap = 'butt';
    for (let row = 0; row < 3; row++) {
      const ly = -112 + row * 52;
      ctx.strokeStyle = 'rgba(90,70,50,0.8)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(28, ly); ctx.quadraticCurveTo(95, ly + 7, 162, ly); ctx.stroke();
      const sheets = Math.round(4 * Math.min(1, f * 1.4 - row * 0.18));
      for (let i = 0; i < 4; i++) {
        const px = 44 + i * 32;
        const sway = Math.sin(time * 2.6 + i * 1.7 + row + k.x * 0.01) * 4;
        if (i < sheets) {
          ctx.fillStyle = i % 2 ? '#fff6e0' : '#ffffff';
          ctx.beginPath();
          ctx.moveTo(px - 12, ly + 2); ctx.lineTo(px + 12, ly + 2);
          ctx.lineTo(px + 12 + sway, ly + 38); ctx.lineTo(px - 12 + sway, ly + 38);
          ctx.closePath(); ctx.fill();
          ctx.strokeStyle = 'rgba(150,130,100,0.5)'; ctx.lineWidth = 1.2; ctx.stroke();
          ctx.fillStyle = k.color; ctx.globalAlpha = 0.75;
          for (let t = 0; t < 3; t++) ctx.fillRect(px - 8 + sway * (t + 1) / 4, ly + 10 + t * 8, 16 - t * 3, 2);
          ctx.globalAlpha = 1;
        } else {
          ctx.fillStyle = 'rgba(210,196,168,0.5)';
          ctx.fillRect(px - 3, ly + 2, 6, 14);
        }
      }
    }
    // Ink pots and the growing printed stack on the bench.
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = [k.color, '#2c2c38', '#c94f4f'][i];
      ctx.beginPath(); ctx.arc(-148 + i * 22, 30, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath(); ctx.arc(-151 + i * 22, 27, 2.6, 0, Math.PI * 2); ctx.fill();
    }
    const stackH = 6 + f * 26;
    ctx.fillStyle = '#fffaf0'; ctx.fillRect(-16, 52 - stackH, 34, stackH);
    ctx.strokeStyle = 'rgba(150,130,100,0.6)'; ctx.lineWidth = 1.4; ctx.strokeRect(-16, 52 - stackH, 34, stackH);
    ctx.fillStyle = k.color; ctx.fillRect(-16, 52 - stackH, 34, 5);
    // The printer hauling the bar, ink on her apron.
    const bob = Math.abs(Math.sin(time * 1.6 + k.x)) * 3;
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.roundRect(-196, 8 - bob, 18, 40, 7); ctx.fill();
    ctx.fillStyle = '#f4ecd8';
    ctx.beginPath(); ctx.roundRect(-193, 20 - bob, 12, 24, 4); ctx.fill();
    ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.arc(-187, -2 - bob, 8.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3a2c22';
    ctx.beginPath(); ctx.arc(-187, -5 - bob, 9.4, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = '#f2c9a0'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-180, 16 - bob);
    ctx.lineTo(-84 + Math.cos(barA) * 92, -122 + Math.sin(barA) * 92); ctx.stroke();
    ctx.lineCap = 'butt';
  }
  const label = !built ? `${k.icon} ${k.name} — plot`
    : ready ? `${k.icon} ${k.paper.toUpperCase()} REAM READY · ${k.name}`
    : `${k.icon} ${k.name} · ream ${Math.floor(f * 100)}%`;
  ctx.font = '800 13px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, -193.5); // Quiet Labels
  ctx.fillStyle = 'rgba(24,18,16,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -206, lw, 25, 8); ctx.fill();
  ctx.fillStyle = ready ? '#ffd23c' : '#ffe9c8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -193); ctx.globalAlpha = 1;
  ctx.restore();
}

// Glassworks of the Vale: civilization learns to hold light. Six
// furnaces blow six glasses — Ember hearthglass, Pinewood forestglass,
// Starfall starglass, Crystal deepglass, Grove leafglass and Amber
// sunglass. A raised works is alive: the furnace mouth breathes orange,
// the gather on the blowpipe swells and glows, and finished panes and
// lantern globes crowd the annealing rack while the crate climbs —
// faster on kiln furnace-craft and mine silica, faster still with the
// smithy's iron tools, and winter's long nights hurry every blowing.
// E blows the gather to hurry a crate, and sells a finished crate for
// coins and morale; every works standing bends the living vale —
// glass panes glaze the greenhouses and every field grows faster.
// Glassblower families settle by the furnace, all six make you Master
// Glassblower, and both maps pin every works.
const GLASSWORKS = [
  { id: 'ember-glass',   name: 'Ember Hearthglass Works',  glass: 'Ember Hearthglass',   icon: '🔥', x: 720,  y: 1620, coins: 95,  cost: { timber: 6 },             color: '#e8843c' },
  { id: 'pine-glass',    name: 'Pinewood Forestglass Works', glass: 'Pinewood Forestglass', icon: '🌲', x: 280,  y: 340,  coins: 90,  cost: { timber: 6 },             color: '#4fae62' },
  { id: 'star-glass',    name: 'Starfall Starglass Works', glass: 'Starfall Starglass',  icon: '✨', x: 3060, y: 280,  coins: 165, cost: { timber: 5, iron: 3 },    color: '#7a6fd0' },
  { id: 'crystal-glass', name: 'Crystal Deepglass Works',  glass: 'Crystal Deepglass',   icon: '💎', x: 4170, y: 460,  coins: 180, cost: { timber: 5, crystal: 3 }, color: '#57c8c0' },
  { id: 'grove-glass',   name: 'Grove Leafglass Works',    glass: 'Grove Leafglass',     icon: '🍃', x: 2390, y: 2650, coins: 140, cost: { timber: 6, wheat: 3 },   color: '#6fc36a' },
  { id: 'amber-glass',   name: 'Amber Sunglass Works',     glass: 'Amber Sunglass',      icon: '☀️', x: 280,  y: 2820, coins: 130, cost: { timber: 6, wheat: 3 },   color: '#e8a13c' },
];
state.glassDefs = GLASSWORKS; // HUD ledger + both maps' pins
const glassBuilt = (k) => state.glass.built.includes(k.id);
// Every works bends the living vale: panes glaze the greenhouses.
function glassPaneBoost() { return 1 + state.glass.built.length * 0.025; }
// Kiln furnace-craft and mine silica feed the melt; the smithy's iron
// tools shape it; winter's long nights hunger for lantern globes.
function glassBoost() {
  return (1 + state.kiln.built.length * 0.04 + state.mine.built.length * 0.04)
    * (seasonOf(state.day).id === 'winter' ? 1.25 : 1)
    * (state.village.built.includes('smithy') ? 1.1 : 1);
}
function glassLabel(k) {
  const K = state.glass;
  if (!glassBuilt(k))
    return `E — raise the ${k.name} ${k.icon} (${costText(k.cost, k.coins)} · ${k.glass} for panes, globes and greenhouses)`;
  const f = K.crate[k.id] || 0;
  if (f >= 1) return `E — sell the crate of ${k.glass} ${k.icon} at the ${k.name} (crates ${K.crates} · works ${K.built.length}/6)`;
  const cd = Math.ceil(K.blowAt - state.elapsed);
  return cd > 0
    ? `${k.icon} ${k.name} · crate ${Math.floor(f * 100)}% · next blow ${cd}s`
    : `E — blow the gather 🫧 at the ${k.name} (hurry the crate · ${Math.floor(f * 100)}%)`;
}
function interactGlass(k) {
  const K = state.glass, p = state.player;
  if (!glassBuilt(k)) {
    if (!canAfford(k.cost, k.coins)) {
      toast(`${k.icon} The ${k.name} needs ${costText(k.cost, k.coins)} — gather timber, then raise the furnace for ${k.glass}.`, 4);
      sfx('pop'); return;
    }
    payCost(k.cost, k.coins);
    K.built.push(k.id); K.crate[k.id] = 0.25;
    burst(k.x, k.y - 140, k.color, 48, 210);
    state.festival.morale = clamp(state.festival.morale + 3, 0, 100);
    sfx('quest'); sfx('bell'); gainXp(20, 'glass');
    toast(`${k.icon} The ${k.name} is blowing (${K.built.length}/6)! Furnace breathing, gather glowing — morale +3.`, 5.5);
    achieve('glass-first', 'First Light Through Glass');
    if (K.built.length >= 6) {
      p.coins += 240; p.earned += 240;
      for (const q of GLASSWORKS) launchFirework(q.x, q.y - 360);
      toast('🪟✦ ALL SIX GLASSWORKS BLOWING — hearthglass, forestglass, starglass, deepglass, leafglass and sunglass hold one vale\'s light! You are Master Glassblower of Lantern Vale. +240 coins.', 6.5);
      achieve('glass-all', 'Master Glassblower of Lantern Vale');
    }
    return;
  }
  if ((K.crate[k.id] || 0) >= 1) {
    const winter = seasonOf(state.day).id === 'winter';
    const pay = Math.round((18 + K.built.length * 4 + state.festival.morale / 5) * (winter ? 1.4 : 1));
    K.crate[k.id] = 0.12; K.crates++; K.collects++;
    p.coins += pay; p.earned += pay; K.earned += pay;
    state.festival.morale = clamp(state.festival.morale + 1, 0, 100);
    burst(k.x, k.y - 160, '#dff4ff', 44, 200);
    sfx('coin'); sfx('bell'); gainXp(10, 'glass-sell');
    toast(`${k.icon} A crate of ${k.glass} sold at the ${k.name}: +${pay} coins${winter ? ' (winter long-night premium!)' : ''}, morale +1 · crates ${K.crates}. The vale holds its light.`, 5);
    if (K.collects >= 10) achieve('glass-sell-10', 'Ten Crates of Panes');
    return;
  }
  if (state.elapsed < K.blowAt) {
    toast(`${k.icon} The gather is still cooling — crate ${Math.floor((K.crate[k.id] || 0) * 100)}%. Kiln craft, mine silica, smithy tools and winter nights hurry every blowing.`, 4);
    sfx('pop'); return;
  }
  K.blowAt = state.elapsed + 16; K.blown++;
  K.crate[k.id] = Math.min(1, (K.crate[k.id] || 0) + 0.1);
  burst(k.x - 40, k.y - 120, '#ffb35c', 30, 160);
  sfx('pop'); gainXp(4, 'glass-blow');
  toast(`🫧 Gather blown at the ${k.name} — ${k.glass} crate ${Math.floor(K.crate[k.id] * 100)}%, the globe swells true.`, 4.5);
}
function updateGlassworks(dt) {
  if (shot) return; // screenshot poses hold still
  const K = state.glass;
  if (!K.built.length) return;
  const boost = glassBoost();
  for (const k of GLASSWORKS) {
    if (!glassBuilt(k)) continue;
    const f = K.crate[k.id] || 0;
    if (f >= 1) continue;
    K.crate[k.id] = Math.min(1, f + dt / 48 * (0.8 + state.festival.morale / 250) * boost);
    if (K.crate[k.id] >= 1 && dist(state.player.x, state.player.y, k.x, k.y) < 1100)
      toast(`${k.icon} A crate of ${k.glass} is ready at the ${k.name} — E to sell it!`, 3.4);
  }
}
function drawGlass(k, time, lit) {
  const built = glassBuilt(k);
  const f = state.glass.crate[k.id] || 0;
  const ready = built && f >= 1;
  ctx.save(); ctx.translate(k.x, k.y);
  // Long shadow and the fenced glass yard.
  ctx.fillStyle = 'rgba(24,20,30,0.30)';
  ctx.beginPath(); ctx.ellipse(52, 58, 200, 34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = built ? 'rgba(214,236,242,0.42)' : 'rgba(214,236,242,0.26)';
  ctx.beginPath(); ctx.roundRect(-185, -60, 370, 124, 30); ctx.fill();
  ctx.strokeStyle = built ? 'rgba(90,120,130,0.8)' : 'rgba(90,120,130,0.45)'; ctx.lineWidth = 3.4; ctx.stroke();
  if (!built) {
    ctx.strokeStyle = k.color; ctx.globalAlpha = 0.65; ctx.lineWidth = 2.6; ctx.setLineDash([9, 7]);
    ctx.beginPath(); ctx.roundRect(-162, -48, 324, 100, 22); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    // Silica sand piles and cullet bins waiting for their furnace.
    for (let i = 0; i < 3; i++) {
      const cx = 70 + i * 44;
      ctx.fillStyle = '#e8d9ae';
      ctx.beginPath(); ctx.moveTo(cx - 20, 44); ctx.lineTo(cx, 8); ctx.lineTo(cx + 20, 44); ctx.closePath(); ctx.fill();
      ctx.fillStyle = k.color; ctx.globalAlpha = 0.7;
      ctx.beginPath(); ctx.arc(cx - 6, 36, 3.4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx + 7, 40, 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    plotSign(`${k.icon} GLASSWORKS PLOT`, 0, 19); // Survey stakes, not billboards
  } else {
    if (ready || lit) {
      const gr = ctx.createRadialGradient(-70, -90, 6, -70, -90, 250);
      gr.addColorStop(0, ready ? 'rgba(255,214,150,0.46)' : 'rgba(255,214,150,0.26)');
      gr.addColorStop(1, 'rgba(255,214,150,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(-70, -90, 250, 0, Math.PI * 2); ctx.fill();
    }
    // The beehive furnace: brick dome, breathing mouth, smoke curls.
    ctx.fillStyle = 'rgba(24,20,30,0.28)';
    ctx.beginPath(); ctx.ellipse(-84, 52, 92, 14, 0, 0, Math.PI * 2); ctx.fill();
    const breathe = 0.5 + Math.sin(time * 2.2 + k.x) * 0.5;
    ctx.fillStyle = '#9a5a40';
    ctx.beginPath(); ctx.moveTo(-158, 52); ctx.quadraticCurveTo(-158, -96, -84, -118);
    ctx.quadraticCurveTo(-10, -96, -10, 52); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(90,50,34,0.55)'; ctx.lineWidth = 2.4;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath(); ctx.moveTo(-152 + i * 4, 30 - i * 34);
      ctx.quadraticCurveTo(-84, 6 - i * 34, -16 - i * 4, 30 - i * 34); ctx.stroke();
    }
    ctx.fillStyle = k.color; ctx.fillRect(-158, 40, 148, 12);
    // Furnace mouth: molten heart pulsing with the bellows.
    const mouthR = 30 + breathe * 5;
    const mg = ctx.createRadialGradient(-84, -18, 3, -84, -18, mouthR + 16);
    mg.addColorStop(0, '#fff3c8'); mg.addColorStop(0.45, '#ffb35c');
    mg.addColorStop(0.8, '#e86a2c'); mg.addColorStop(1, 'rgba(160,60,30,0)');
    ctx.fillStyle = mg;
    ctx.beginPath(); ctx.arc(-84, -18, mouthR + 16, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3a2418';
    ctx.beginPath(); ctx.arc(-84, -18, mouthR, Math.PI, 0); ctx.lineTo(-84 + mouthR, 34);
    ctx.lineTo(-84 - mouthR, 34); ctx.closePath();
    ctx.globalAlpha = 0.25; ctx.fill(); ctx.globalAlpha = 1;
    // Chimney and rising smoke bubbles.
    ctx.fillStyle = '#7a4632'; ctx.fillRect(-96, -150, 24, 40);
    ctx.fillStyle = k.color; ctx.fillRect(-100, -156, 32, 8);
    for (let i = 0; i < 4; i++) {
      const ph = (time * 0.24 + i * 0.25 + (k.x % 7) * 0.03) % 1;
      ctx.fillStyle = `rgba(240,244,246,${0.5 * (1 - ph)})`;
      ctx.beginPath(); ctx.arc(-84 + Math.sin(ph * 7 + i) * 12 + ph * 26, -162 - ph * 64, 7 + ph * 13, 0, Math.PI * 2); ctx.fill();
    }
    ctx.font = '20px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(k.icon, -84, -186);
    // The blowpipe: glowing gather swelling and easing, globe by globe.
    const swell = 0.5 + Math.sin(time * 1.4 + k.y) * 0.5;
    const gx = 34, gy = -64;
    ctx.strokeStyle = '#4a4a55'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-30, -18); ctx.lineTo(gx + 66, gy + 26); ctx.stroke();
    ctx.lineCap = 'butt';
    const gr2 = 15 + swell * 13;
    const gg = ctx.createRadialGradient(gx - 4, gy - 5, 2, gx, gy, gr2 + 8);
    gg.addColorStop(0, '#fff6d8'); gg.addColorStop(0.55, '#ffc46a');
    gg.addColorStop(1, 'rgba(232,120,44,0.15)');
    ctx.fillStyle = gg;
    ctx.beginPath(); ctx.arc(gx, gy, gr2 + 8, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,240,210,0.8)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(gx, gy, gr2, 0, Math.PI * 2); ctx.stroke();
    // Annealing rack: panes and globes filling with the crate.
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(96, 52); ctx.lineTo(96, -104);
    ctx.moveTo(170, 52); ctx.lineTo(170, -104);
    ctx.stroke(); ctx.lineCap = 'butt';
    for (let row = 0; row < 3; row++) {
      const ly = -96 + row * 50;
      ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(92, ly + 34); ctx.lineTo(174, ly + 34); ctx.stroke();
      const panes = Math.round(3 * Math.min(1, f * 1.4 - row * 0.18));
      for (let i = 0; i < 3; i++) {
        const px = 108 + i * 26;
        if (i < panes) {
          ctx.fillStyle = k.color; ctx.globalAlpha = 0.34;
          ctx.beginPath(); ctx.roundRect(px - 10, ly, 20, 34, 4); ctx.fill();
          ctx.globalAlpha = 1;
          ctx.strokeStyle = k.color; ctx.lineWidth = 2.2; ctx.stroke();
          ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 2.4;
          ctx.beginPath(); ctx.moveTo(px - 5, ly + 28); ctx.lineTo(px + 4, ly + 6); ctx.stroke();
        } else {
          ctx.fillStyle = 'rgba(190,205,212,0.45)';
          ctx.fillRect(px - 3, ly + 20, 6, 14);
        }
      }
    }
    // Finished lantern globes glowing on the bench, crate growing.
    for (let i = 0; i < 3; i++) {
      const lx = -150 + i * 30, on = f > i * 0.3;
      ctx.fillStyle = on ? '#ffd98a' : 'rgba(200,214,220,0.6)';
      ctx.beginPath(); ctx.arc(lx, 26, 10, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = k.color; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#4a341e'; ctx.fillRect(lx - 4, 12, 8, 5);
    }
    const crateH = 8 + f * 24;
    ctx.fillStyle = '#a87c4a'; ctx.fillRect(52, 52 - crateH, 36, crateH);
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 1.6; ctx.strokeRect(52, 52 - crateH, 36, crateH);
    ctx.fillStyle = k.color; ctx.globalAlpha = 0.4;
    ctx.fillRect(56, 52 - crateH + 3, 28, 7); ctx.globalAlpha = 1;
    // The glassblower at the pipe, cheeks puffed with the swell.
    const bob = Math.abs(Math.sin(time * 1.4 + k.y)) * 3;
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.roundRect(112, 2 - bob, 18, 42, 7); ctx.fill();
    ctx.fillStyle = '#f4ecd8';
    ctx.beginPath(); ctx.roundRect(115, 14 - bob, 12, 26, 4); ctx.fill();
    ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.arc(121, -8 - bob, 8.6 + swell * 1.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3a2c22';
    ctx.beginPath(); ctx.arc(121, -11 - bob, 9.4, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = '#f2c9a0'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(114, 10 - bob); ctx.lineTo(gx + 58, gy + 22); ctx.stroke();
    ctx.lineCap = 'butt';
  }
  const label = !built ? `${k.icon} ${k.name} — plot`
    : ready ? `${k.icon} ${k.glass.toUpperCase()} CRATE READY · ${k.name}`
    : `${k.icon} ${k.name} · crate ${Math.floor(f * 100)}%`;
  ctx.font = '800 13px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, -213.5); // Quiet Labels
  ctx.fillStyle = 'rgba(24,18,16,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -226, lw, 25, 8); ctx.fill();
  ctx.fillStyle = ready ? '#ffd23c' : '#ffe9c8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -213); ctx.globalAlpha = 1;
  ctx.restore();
}

// Inns of the Vale: civilization learns to welcome strangers. Six inns
// keep six hearths — Ember Hearth Stew, Pinewood Mushroom Pie, Starfall
// Comet Soup, Crystal Prism Tart, Grove Pear Dumplings and Harbor Salt
// Chowder. A raised inn is alive: chimney smoke curls, lantern strings
// sway, travellers gather at the long tables and the guest ledger fills
// — faster on paved highways, post roads and troupe playbills, faster
// still when the Express runs, and winter travellers pay for warmth.
// E settles a full ledger for coins and morale; before that, E rests:
// hearts mend, morale lifts, and the innkeeper's rumor points you to
// the nearest unclaimed glimmer, so no road out of town is empty.
// Every inn standing slows morale's cooling — a warm bed in every
// region keeps the vale's spirits up. Innkeeper families settle by
// the hearth, all six make you Host of Lantern Vale, and both maps
// pin every inn.
const INNS = [
  { id: 'ember-inn',   name: 'The Ember Hearth Inn',     dish: 'Ember Hearth Stew',     icon: '🔥', x: 1240, y: 1900, coins: 100, cost: { timber: 6, wheat: 2 },   color: '#e8843c' },
  { id: 'pine-inn',    name: 'Pinewood Resin Lodge',     dish: 'Pinewood Mushroom Pie', icon: '🌲', x: 980,  y: 620,  coins: 95,  cost: { timber: 7 },             color: '#4fae62' },
  { id: 'star-inn',    name: 'Starfall Aurora Inn',      dish: 'Starfall Comet Soup',   icon: '✨', x: 2760, y: 420,  coins: 170, cost: { timber: 5, iron: 3 },    color: '#7a6fd0' },
  { id: 'crystal-inn', name: 'Crystal Chime Inn',        dish: 'Crystal Prism Tart',    icon: '💎', x: 3920, y: 760,  coins: 185, cost: { timber: 5, crystal: 3 }, color: '#57c8c0' },
  { id: 'grove-inn',   name: 'World Tree Root Inn',      dish: 'Grove Pear Dumplings',  icon: '🍃', x: 2920, y: 1960, coins: 145, cost: { timber: 6, wheat: 3 },   color: '#6fc36a' },
  { id: 'harbor-inn',  name: 'Mist Harbor Sailors Rest', dish: 'Harbor Salt Chowder',  icon: '⚓', x: 3350, y: 2350, coins: 150, cost: { timber: 6, wheat: 2 },   color: '#4a90c2' },
];
state.innDefs = INNS; // HUD ledger + both maps' pins
const innBuilt = (k) => state.inn.built.includes(k.id);
// Every inn bends the living vale: warm beds slow morale's cooling.
function innMoraleFactor() { return 1 - state.inn.built.length * 0.05; }
// Paved highways, post roads and troupe playbills bring travellers;
// the Express brings more; winter makes every hearth precious.
function innBoost() {
  return (1 + state.roads.paved.length * 0.05 + state.post.stamps.length * 0.03 + state.troupe.seen.length * 0.04)
    * (seasonOf(state.day).id === 'winter' ? 1.2 : 1)
    * (state.village.railway ? 1.1 : 1);
}
function innRumor() {
  const p = state.player;
  let best = null, bd = Infinity;
  for (const g of GLIMMERS) {
    if (state.resonance.poi.includes(g.id)) continue;
    const d = dist(p.x, p.y, g.x, g.y);
    if (d < bd) { bd = d; best = g; }
  }
  if (!best) return 'every glimmer in the vale is claimed — the roads themselves are the treasure now';
  const dirs = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
  const dir = dirs[Math.round(Math.atan2(best.y - p.y, best.x - p.x) / (Math.PI / 4) + 8) % 8];
  return `a glimmer cache sparkles ${Math.round(bd)} paces ${dir} of here`;
}
function innLabel(k) {
  const K = state.inn;
  if (!innBuilt(k))
    return `E — raise ${k.name} ${k.icon} (${costText(k.cost, k.coins)} · ${k.dish}, warm beds and road rumors)`;
  const f = K.guests[k.id] || 0;
  if (f >= 1) return `E — settle the guest ledger 🛏️ at ${k.name} (stays ${K.stays} · inns ${K.built.length}/6)`;
  const cd = Math.ceil(K.restAt - state.elapsed);
  return cd > 0
    ? `${k.icon} ${k.name} · ledger ${Math.floor(f * 100)}% · hearth rest in ${cd}s`
    : `E — rest at ${k.name} 🍲 (heal, morale, rumor · ledger ${Math.floor(f * 100)}%)`;
}
function interactInn(k) {
  const K = state.inn, p = state.player;
  if (!innBuilt(k)) {
    if (!canAfford(k.cost, k.coins)) {
      toast(`${k.icon} ${k.name} needs ${costText(k.cost, k.coins)} — gather timber, then raise the hearth for ${k.dish}.`, 4);
      sfx('pop'); return;
    }
    payCost(k.cost, k.coins);
    K.built.push(k.id); K.guests[k.id] = 0.25;
    burst(k.x, k.y - 140, k.color, 48, 210);
    state.festival.morale = clamp(state.festival.morale + 3, 0, 100);
    sfx('quest'); sfx('bell'); gainXp(20, 'inn');
    toast(`${k.icon} ${k.name} is open (${K.built.length}/6)! Lanterns lit, ${k.dish} on the fire — morale +3.`, 5.5);
    achieve('inn-first', 'First Warm Bed');
    if (K.built.length >= 6) {
      p.coins += 240; p.earned += 240;
      for (const q of INNS) launchFirework(q.x, q.y - 360);
      toast('🛏️✦ ALL SIX INNS OPEN — hearth stew, mushroom pie, comet soup, prism tart, pear dumplings and salt chowder welcome one vale home! You are Host of Lantern Vale. +240 coins.', 6.5);
      achieve('inn-all', 'Host of Lantern Vale');
    }
    return;
  }
  if ((K.guests[k.id] || 0) >= 1) {
    const winter = seasonOf(state.day).id === 'winter';
    const pay = Math.round((18 + K.built.length * 4 + state.festival.morale / 5) * (winter ? 1.35 : 1));
    K.guests[k.id] = 0.12; K.stays++; K.collects++;
    p.coins += pay; p.earned += pay; K.earned += pay;
    state.festival.morale = clamp(state.festival.morale + 1, 0, 100);
    burst(k.x, k.y - 160, '#ffd98a', 44, 200);
    sfx('coin'); sfx('bell'); gainXp(10, 'inn-settle');
    toast(`${k.icon} Guest ledger settled at ${k.name}: +${pay} coins${winter ? ' (winter warmth premium!)' : ''}, morale +1 · stays ${K.stays}. Travellers leave fed and fond.`, 5);
    if (K.collects >= 10) achieve('inn-settle-10', 'Ten Ledgers Settled');
    return;
  }
  if (state.elapsed < K.restAt) {
    toast(`${k.icon} The hearth is still warm from your last rest — ledger ${Math.floor((K.guests[k.id] || 0) * 100)}%. Highways, post roads, playbills and the Express bring travellers.`, 4);
    sfx('pop'); return;
  }
  K.restAt = state.elapsed + 16; K.rests++;
  p.hp = Math.min(p.maxHp, p.hp + 2);
  state.festival.morale = clamp(state.festival.morale + 1, 0, 100);
  burst(k.x, k.y - 120, '#ffb35c', 30, 160);
  sfx('bell'); gainXp(4, 'inn-rest');
  toast(`🍲 Rested at ${k.name} over ${k.dish}: hearts +2, morale +1. Innkeeper's rumor: ${innRumor()}.`, 5.5);
}
function updateInns(dt) {
  if (shot) return; // screenshot poses hold still
  const K = state.inn;
  if (!K.built.length) return;
  const boost = innBoost();
  for (const k of INNS) {
    if (!innBuilt(k)) continue;
    const f = K.guests[k.id] || 0;
    if (f >= 1) continue;
    K.guests[k.id] = Math.min(1, f + dt / 48 * (0.8 + state.festival.morale / 250) * boost);
    if (K.guests[k.id] >= 1 && dist(state.player.x, state.player.y, k.x, k.y) < 1100)
      toast(`${k.icon} The guest ledger is full at ${k.name} — E to settle it!`, 3.4);
  }
}
function drawInn(k, time, lit) {
  const built = innBuilt(k);
  const f = state.inn.guests[k.id] || 0;
  const ready = built && f >= 1;
  ctx.save(); ctx.translate(k.x, k.y);
  // Long shadow and the lantern-lit inn yard.
  ctx.fillStyle = 'rgba(24,20,30,0.30)';
  ctx.beginPath(); ctx.ellipse(52, 58, 205, 34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = built ? 'rgba(244,222,188,0.46)' : 'rgba(244,222,188,0.28)';
  ctx.beginPath(); ctx.roundRect(-190, -60, 380, 124, 30); ctx.fill();
  ctx.strokeStyle = built ? 'rgba(130,96,60,0.8)' : 'rgba(130,96,60,0.45)'; ctx.lineWidth = 3.4; ctx.stroke();
  if (!built) {
    ctx.strokeStyle = k.color; ctx.globalAlpha = 0.65; ctx.lineWidth = 2.6; ctx.setLineDash([9, 7]);
    ctx.beginPath(); ctx.roundRect(-167, -48, 334, 100, 22); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    // Timber stacks and bed frames waiting for their inn.
    for (let i = 0; i < 3; i++) {
      const cx = 66 + i * 46;
      ctx.fillStyle = '#a87c4a';
      ctx.beginPath(); ctx.roundRect(cx - 20, 26, 40, 10, 5); ctx.fill();
      ctx.beginPath(); ctx.roundRect(cx - 16, 14, 32, 10, 5); ctx.fill();
      ctx.fillStyle = '#e8d9ae';
      ctx.beginPath(); ctx.arc(cx - 20, 31, 4.6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx + 20, 31, 4.6, 0, Math.PI * 2); ctx.fill();
    }
    plotSign(`${k.icon} INN PLOT`, 0, 19); // Survey stakes, not billboards
  } else {
    if (ready || lit) {
      const gr = ctx.createRadialGradient(0, -90, 6, 0, -90, 260);
      gr.addColorStop(0, ready ? 'rgba(255,214,150,0.48)' : 'rgba(255,214,150,0.27)');
      gr.addColorStop(1, 'rgba(255,214,150,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, -90, 260, 0, Math.PI * 2); ctx.fill();
    }
    // The inn house: stone foot, timber walls, steep shingled roof.
    ctx.fillStyle = 'rgba(24,20,30,0.28)';
    ctx.beginPath(); ctx.ellipse(-30, 52, 128, 15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f4e6cc';
    ctx.beginPath(); ctx.roundRect(-150, -66, 240, 118, 8); ctx.fill();
    ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#9a8a76'; ctx.fillRect(-150, 34, 240, 18);
    ctx.strokeStyle = 'rgba(110,74,44,0.65)'; ctx.lineWidth = 4;
    for (const bx of [-150, -90, -30, 30, 86]) {
      ctx.beginPath(); ctx.moveTo(bx, -66); ctx.lineTo(bx, 52); ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(-150, -8); ctx.lineTo(90, -8); ctx.stroke();
    // Roof in the region's colour, ridge lanterns swaying.
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.moveTo(-168, -62); ctx.lineTo(-30, -150); ctx.lineTo(108, -62); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(70,44,26,0.55)'; ctx.lineWidth = 2.4;
    for (let i = 1; i <= 3; i++) {
      const ry = -62 - i * 22, rw = 138 - i * 34;
      ctx.beginPath(); ctx.moveTo(-30 - rw, ry); ctx.lineTo(-30 + rw, ry); ctx.stroke();
    }
    ctx.fillStyle = '#6e4a2c'; ctx.fillRect(-38, -158, 16, 12);
    // Chimney with curling hearth smoke.
    ctx.fillStyle = '#8a7a68'; ctx.fillRect(52, -138, 24, 52);
    ctx.fillStyle = k.color; ctx.fillRect(48, -144, 32, 8);
    for (let i = 0; i < 4; i++) {
      const ph = (time * 0.22 + i * 0.25 + (k.x % 7) * 0.03) % 1;
      ctx.fillStyle = `rgba(240,244,246,${0.5 * (1 - ph)})`;
      ctx.beginPath(); ctx.arc(64 + Math.sin(ph * 7 + i) * 12 + ph * 26, -152 - ph * 62, 7 + ph * 13, 0, Math.PI * 2); ctx.fill();
    }
    ctx.font = '20px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(k.icon, 64, -176);
    // Warm windows fill with the guest ledger; the door stands open.
    for (let i = 0; i < 4; i++) {
      const wx = -126 + i * 56, on = f > i * 0.24;
      ctx.fillStyle = on ? '#ffd98a' : 'rgba(160,170,180,0.55)';
      ctx.beginPath(); ctx.roundRect(wx, -48, 34, 30, 4); ctx.fill();
      ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(wx + 17, -48); ctx.lineTo(wx + 17, -18);
      ctx.moveTo(wx, -33); ctx.lineTo(wx + 34, -33); ctx.stroke();
    }
    ctx.fillStyle = '#5a3c22';
    ctx.beginPath(); ctx.roundRect(-52, 2, 44, 50, 6); ctx.fill();
    ctx.fillStyle = '#ffd98a'; ctx.globalAlpha = 0.85;
    ctx.beginPath(); ctx.roundRect(-46, 8, 32, 44, 4); ctx.fill(); ctx.globalAlpha = 1;
    ctx.fillStyle = k.color; ctx.fillRect(-58, -6, 56, 9);
    // Hanging sign: bed and bowl, swinging gently.
    const sway = Math.sin(time * 1.3 + k.y) * 0.08;
    ctx.save(); ctx.translate(122, -96); ctx.rotate(sway);
    ctx.strokeStyle = '#4a341e'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-34, 0); ctx.lineTo(30, 0); ctx.stroke();
    ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(-6, 16); ctx.moveTo(20, 0); ctx.lineTo(20, 16); ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.fillStyle = '#fbf3e2';
    ctx.beginPath(); ctx.roundRect(-24, 16, 62, 44, 7); ctx.fill();
    ctx.strokeStyle = k.color; ctx.lineWidth = 3; ctx.stroke();
    ctx.font = '24px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🛏️', 7, 39);
    ctx.restore();
    ctx.fillStyle = '#6e4a2c'; ctx.fillRect(86, -100, 8, 152);
    // Lantern string over the yard, travellers at the long table.
    ctx.strokeStyle = 'rgba(74,52,30,0.7)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-150, -66); ctx.quadraticCurveTo(0, -34, 150, -78); ctx.stroke();
    for (let i = 0; i < 7; i++) {
      const u = (i + 0.5) / 7;
      const lx = -150 + 300 * u, ly = -66 + 32 * 2 * u * (1 - u) * 1.4 - 12 * u + Math.sin(time * 2 + i) * 1.6;
      ctx.fillStyle = i % 2 ? '#ffd98a' : k.color;
      ctx.beginPath(); ctx.ellipse(lx, ly + 9, 6, 8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(74,52,30,0.8)'; ctx.lineWidth = 1.4; ctx.stroke();
    }
    ctx.fillStyle = '#8a6a3a';
    ctx.beginPath(); ctx.roundRect(96, 26, 84, 10, 4); ctx.fill();
    ctx.fillRect(104, 36, 7, 16); ctx.fillRect(165, 36, 7, 16);
    const guests = 1 + Math.round(f * 3);
    for (let i = 0; i < guests; i++) {
      const gx = 108 + i * 22, bob = Math.abs(Math.sin(time * 2.2 + i * 1.7 + k.x)) * 2.6;
      ctx.fillStyle = ['#c9602e', '#4a90c2', '#6fc36a', '#d98ab0'][i % 4];
      ctx.beginPath(); ctx.roundRect(gx - 7, 2 - bob, 14, 26, 6); ctx.fill();
      ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.arc(gx, -5 - bob, 6.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fbf3e2';
      ctx.beginPath(); ctx.ellipse(gx + 9, 24, 6, 3, 0, 0, Math.PI * 2); ctx.fill();
    }
    // The innkeeper at the door with a steaming bowl.
    const bob2 = Math.abs(Math.sin(time * 1.8 + k.y)) * 2.4;
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.roundRect(-96, 4 - bob2, 18, 44, 7); ctx.fill();
    ctx.fillStyle = '#fbf3e2';
    ctx.beginPath(); ctx.roundRect(-93, 16 - bob2, 12, 28, 4); ctx.fill();
    ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.arc(-87, -6 - bob2, 8.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fbf3e2';
    ctx.beginPath(); ctx.arc(-87, -10 - bob2, 9.2, Math.PI, 0); ctx.fill();
    ctx.fillRect(-96, -12 - bob2, 18, 5);
    ctx.fillStyle = '#c9602e';
    ctx.beginPath(); ctx.ellipse(-70, 20 - bob2, 10, 5, 0, 0, Math.PI); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 2;
    for (let i = 0; i < 2; i++) {
      const ph = (time * 0.7 + i * 0.5) % 1;
      ctx.globalAlpha = 0.7 * (1 - ph);
      ctx.beginPath(); ctx.arc(-73 + i * 6 + Math.sin(ph * 6) * 2, 12 - bob2 - ph * 14, 3 + ph * 3, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  const label = !built ? `${k.icon} ${k.name} — plot`
    : ready ? `${k.icon} GUEST LEDGER FULL · ${k.name}`
    : `${k.icon} ${k.name} · ledger ${Math.floor(f * 100)}%`;
  ctx.font = '800 13px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, -213.5); // Quiet Labels
  ctx.fillStyle = 'rgba(24,18,16,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -226, lw, 25, 8); ctx.fill();
  ctx.fillStyle = ready ? '#ffd23c' : '#ffe9c8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -213); ctx.globalAlpha = 1;
  ctx.restore();
}


// Sawmills of the Vale: civilization learns to build straight. Six
// sawmills cut six timbers — Ember Oak Planks, Pinewood Pine Boards,
// Starfall Cedar Beams, Crystal Fir Planks, Harbor Driftwood Boards
// and Grove Heartwood Planks. A raised mill is alive: the great circular
// blade spins, the log carriage rides back and forth through it,
// sawdust drifts in the light and the plank stack grows row by row —
// faster with orchard woodlots, mine-steel blades and paved haul
// roads, faster still when the Express runs, and autumn felling
// season pays a premium for every pile. E feeds a log to hurry the
// stack; a full pile sells for coins, morale and timber into the
// village stockpile. Every mill standing bends the living vale:
// true-sawn planks raise houses faster, so the village grows sooner.
// Sawyer families settle by the blade, all six make you Master
// Sawyer, and both maps pin every mill.
const SAWMILLS = [
  { id: 'ember-saw',   name: 'Ember Oak Sawmill',       plank: 'Ember Oak Planks',       icon: '🔥', x: 240,  y: 1700, coins: 95,  cost: { timber: 6, iron: 2 },    color: '#e8843c' },
  { id: 'pine-saw',    name: 'Pinewood Pine Sawmill',   plank: 'Pinewood Pine Boards',   icon: '🌲', x: 240,  y: 580,  coins: 90,  cost: { timber: 7 },             color: '#4fae62' },
  { id: 'star-saw',    name: 'Starfall Cedar Sawmill',  plank: 'Starfall Cedar Beams',   icon: '✨', x: 3340, y: 1500, coins: 165, cost: { timber: 5, iron: 3 },    color: '#7a6fd0' },
  { id: 'crystal-saw', name: 'Crystal Fir Sawmill',     plank: 'Crystal Fir Planks',     icon: '💎', x: 3800, y: 1760, coins: 180, cost: { timber: 5, crystal: 3 }, color: '#57c8c0' },
  { id: 'harbor-saw',  name: 'Harbor Driftwood Sawmill', plank: 'Harbor Driftwood Boards', icon: '⚓', x: 2740, y: 2740, coins: 145, cost: { timber: 6, wheat: 2 },  color: '#4a90c2' },
  { id: 'grove-saw',   name: 'World Tree Grove Sawmill', plank: 'Grove Heartwood Planks', icon: '🍃', x: 2080, y: 2440, coins: 140, cost: { timber: 6, wheat: 3 },   color: '#6fc36a' },
];
state.sawDefs = SAWMILLS; // HUD ledger + both maps' pins
const sawBuilt = (k) => state.saw.built.includes(k.id);
// Every mill bends the living vale: true planks raise houses faster.
function sawPlankFactor() { return 1 - state.saw.built.length * 0.04; }
// Orchard woodlots, mine-steel blades and paved haul roads feed the
// blade; the Express hauls more; autumn is felling season.
function sawBoost() {
  return (1 + state.orchard.planted.length * 0.04 + state.mine.built.length * 0.03 + state.roads.paved.length * 0.04)
    * (seasonOf(state.day).id === 'autumn' ? 1.2 : 1)
    * (state.village.railway ? 1.1 : 1);
}
function sawLabel(k) {
  const K = state.saw;
  if (!sawBuilt(k))
    return `E — raise ${k.name} ${k.icon} (${costText(k.cost, k.coins)} · ${k.plank}, houses rise faster)`;
  const f = K.pile[k.id] || 0;
  if (f >= 1) return `E — sell the plank pile 🪚 at ${k.name} (piles ${K.piles} · mills ${K.built.length}/6)`;
  const cd = Math.ceil(K.feedAt - state.elapsed);
  return cd > 0
    ? `${k.icon} ${k.name} · pile ${Math.floor(f * 100)}% · next log in ${cd}s`
    : `E — feed a log at ${k.name} 🪵 (hurry the pile · ${Math.floor(f * 100)}%)`;
}
function interactSaw(k) {
  const K = state.saw, p = state.player;
  if (!sawBuilt(k)) {
    if (!canAfford(k.cost, k.coins)) {
      toast(`${k.icon} ${k.name} needs ${costText(k.cost, k.coins)} — gather timber, then raise the blade for ${k.plank}.`, 4);
      sfx('pop'); return;
    }
    payCost(k.cost, k.coins);
    K.built.push(k.id); K.pile[k.id] = 0.25;
    burst(k.x, k.y - 140, k.color, 48, 210);
    state.festival.morale = clamp(state.festival.morale + 3, 0, 100);
    sfx('quest'); sfx('bell'); gainXp(20, 'saw');
    toast(`${k.icon} ${k.name} is cutting (${K.built.length}/6)! Blade spinning, ${k.plank} stacking — morale +3.`, 5.5);
    achieve('saw-first', 'First True Plank');
    if (K.built.length >= 6) {
      p.coins += 240; p.earned += 240;
      for (const q of SAWMILLS) launchFirework(q.x, q.y - 360);
      toast('🪚✦ ALL SIX SAWMILLS CUTTING — oak, pine, cedar, fir, driftwood and heartwood build one vale straight! You are Master Sawyer. +240 coins.', 6.5);
      achieve('saw-all', 'Master Sawyer');
    }
    return;
  }
  if ((K.pile[k.id] || 0) >= 1) {
    const autumn = seasonOf(state.day).id === 'autumn';
    const pay = Math.round((18 + K.built.length * 4 + state.festival.morale / 5) * (autumn ? 1.35 : 1));
    K.pile[k.id] = 0.12; K.piles++; K.collects++;
    p.coins += pay; p.earned += pay; K.earned += pay;
    state.village.stock.timber = (state.village.stock.timber || 0) + 2;
    state.festival.morale = clamp(state.festival.morale + 1, 0, 100);
    burst(k.x, k.y - 160, '#e8c98a', 44, 200);
    sfx('coin'); sfx('bell'); gainXp(10, 'saw-sell');
    toast(`${k.icon} Plank pile sold at ${k.name}: +${pay} coins${autumn ? ' (autumn felling premium!)' : ''}, +2 timber to the stockpile, morale +1 · piles ${K.piles}.`, 5);
    if (K.collects >= 10) achieve('saw-sell-10', 'Ten Piles Sold');
    return;
  }
  if (state.elapsed < K.feedAt) {
    toast(`${k.icon} The carriage is still riding the last log — pile ${Math.floor((K.pile[k.id] || 0) * 100)}%. Woodlots, mine blades, haul roads and the Express feed the mill.`, 4);
    sfx('pop'); return;
  }
  K.feedAt = state.elapsed + 14; K.fed++;
  K.pile[k.id] = Math.min(1, (K.pile[k.id] || 0) + 0.18);
  burst(k.x, k.y - 110, '#f0d9a0', 30, 160);
  sfx('pop'); gainXp(4, 'saw-feed');
  toast(`🪵 Log fed at ${k.name}: the blade sings through it — pile ${Math.floor(K.pile[k.id] * 100)}%.`, 4.5);
}
function updateSawmills(dt) {
  if (shot) return; // screenshot poses hold still
  const K = state.saw;
  if (!K.built.length) return;
  const boost = sawBoost();
  for (const k of SAWMILLS) {
    if (!sawBuilt(k)) continue;
    const f = K.pile[k.id] || 0;
    if (f >= 1) continue;
    K.pile[k.id] = Math.min(1, f + dt / 46 * (0.8 + state.festival.morale / 250) * boost);
    if (K.pile[k.id] >= 1 && dist(state.player.x, state.player.y, k.x, k.y) < 1100)
      toast(`${k.icon} The plank pile is full at ${k.name} — E to sell it!`, 3.4);
  }
}
function drawSaw(k, time, lit) {
  const built = sawBuilt(k);
  const f = state.saw.pile[k.id] || 0;
  const ready = built && f >= 1;
  ctx.save(); ctx.translate(k.x, k.y);
  // Long shadow and the sawdust yard.
  ctx.fillStyle = 'rgba(24,20,30,0.30)';
  ctx.beginPath(); ctx.ellipse(52, 58, 205, 34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = built ? 'rgba(238,214,170,0.50)' : 'rgba(238,214,170,0.30)';
  ctx.beginPath(); ctx.roundRect(-190, -60, 380, 124, 30); ctx.fill();
  ctx.strokeStyle = built ? 'rgba(130,96,60,0.8)' : 'rgba(130,96,60,0.45)'; ctx.lineWidth = 3.4; ctx.stroke();
  // Log deck: stacked trunks waiting for the blade, plot or mill.
  for (let r = 0; r < 3; r++) for (let i = 0; i < 3 - (r === 2 ? 1 : 0); i++) {
    const lx = -158 + i * 34 + r * 16, ly = 34 - r * 17;
    ctx.fillStyle = '#8a5f36';
    ctx.beginPath(); ctx.roundRect(lx - 26, ly - 8, 52, 16, 8); ctx.fill();
    ctx.fillStyle = '#e8d9ae';
    ctx.beginPath(); ctx.arc(lx - 26, ly, 7.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#b08a54'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(lx - 26, ly, 4.2, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(lx - 26, ly, 1.8, 0, Math.PI * 2); ctx.stroke();
  }
  if (!built) {
    ctx.strokeStyle = k.color; ctx.globalAlpha = 0.65; ctx.lineWidth = 2.6; ctx.setLineDash([9, 7]);
    ctx.beginPath(); ctx.roundRect(-167, -48, 334, 100, 22); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    plotSign(`${k.icon} SAWMILL PLOT`, 40, 19); // Survey stakes, not billboards
  } else {
    if (ready || lit) {
      const gr = ctx.createRadialGradient(0, -90, 6, 0, -90, 260);
      gr.addColorStop(0, ready ? 'rgba(255,224,170,0.48)' : 'rgba(255,224,170,0.27)');
      gr.addColorStop(1, 'rgba(255,224,170,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, -90, 260, 0, Math.PI * 2); ctx.fill();
    }
    // Open shed: four posts and a broad roof in the region's colour.
    ctx.fillStyle = 'rgba(24,20,30,0.28)';
    ctx.beginPath(); ctx.ellipse(10, 52, 150, 15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#7a5636';
    for (const px of [-128, -44, 44, 128]) ctx.fillRect(px - 5, -96, 10, 148);
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.moveTo(-168, -92); ctx.lineTo(0, -152); ctx.lineTo(168, -92); ctx.lineTo(150, -78); ctx.lineTo(0, -130); ctx.lineTo(-150, -78); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(70,44,26,0.55)'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(-128, -96); ctx.lineTo(128, -96); ctx.stroke();
    ctx.font = '20px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(k.icon, 0, -168);
    // Carriage rails and the log riding through the blade.
    ctx.strokeStyle = '#5a4632'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-120, 30); ctx.lineTo(120, 30); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-120, 42); ctx.lineTo(120, 42); ctx.stroke();
    ctx.lineCap = 'butt';
    const ride = Math.sin(time * 0.9 + k.x) * 52;
    ctx.fillStyle = '#9a6c3e';
    ctx.beginPath(); ctx.roundRect(ride - 72, -6, 144, 26, 13); ctx.fill();
    ctx.fillStyle = '#e8d9ae';
    ctx.beginPath(); ctx.arc(ride - 72, 7, 12, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#b08a54'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(ride - 72, 7, 7, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(ride - 72, 7, 3, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#6e4a2c';
    ctx.fillRect(ride - 52, 20, 10, 14); ctx.fillRect(ride + 42, 20, 10, 14);
    // The great circular blade, spinning, teeth flashing.
    const spin = time * (ready ? 2.2 : 6.5) + k.y;
    ctx.save(); ctx.translate(0, -34); ctx.rotate(spin);
    ctx.fillStyle = '#cfd8de';
    ctx.beginPath();
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * Math.PI * 2, a2 = a + Math.PI / 24;
      ctx.lineTo(Math.cos(a) * 52, Math.sin(a) * 52);
      ctx.lineTo(Math.cos(a2) * 44, Math.sin(a2) * 44);
    }
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#7a8894'; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.strokeStyle = 'rgba(122,136,148,0.7)'; ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * 12, Math.sin(a) * 12);
      ctx.lineTo(Math.cos(a) * 40, Math.sin(a) * 40); ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = '#5a4632';
    ctx.beginPath(); ctx.arc(0, -34, 10, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.arc(0, -34, 5, 0, Math.PI * 2); ctx.fill();
    // Sawdust drifting off the cut.
    for (let i = 0; i < 9; i++) {
      const ph = (time * 0.55 + i * 0.13 + (k.x % 5) * 0.07) % 1;
      ctx.fillStyle = `rgba(240,217,160,${0.75 * (1 - ph)})`;
      ctx.beginPath(); ctx.arc(14 + ph * 66 + Math.sin(ph * 9 + i) * 7, -16 - ph * 44, 2.4 + ph * 3.4, 0, Math.PI * 2); ctx.fill();
    }
    // Plank stack grows row by row with the pile.
    const rows = 1 + Math.round(f * 5);
    for (let r = 0; r < rows; r++) {
      const py = 44 - r * 11;
      ctx.fillStyle = r % 2 ? '#c99a5e' : '#dcb276';
      ctx.beginPath(); ctx.roundRect(96, py - 9, 84, 9, 2); ctx.fill();
      ctx.strokeStyle = 'rgba(110,74,44,0.65)'; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(124, py - 9); ctx.lineTo(124, py); ctx.moveTo(152, py - 9); ctx.lineTo(152, py); ctx.stroke();
    }
    if (ready) {
      ctx.font = '18px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('🪚', 138, 44 - rows * 11 - 18 + Math.sin(time * 3) * 3);
    }
    // The sawyer at the carriage lever.
    const bob = Math.abs(Math.sin(time * 2.4 + k.y)) * 2.6;
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.roundRect(-104, 2 - bob, 18, 46, 7); ctx.fill();
    ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.arc(-95, -8 - bob, 8.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#6e4a2c';
    ctx.beginPath(); ctx.arc(-95, -12 - bob, 9.2, Math.PI, 0); ctx.fill();
    ctx.fillRect(-104, -14 - bob, 18, 5);
    ctx.strokeStyle = '#5a4632'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-88, 14 - bob); ctx.lineTo(-70, 26 - bob * 2); ctx.stroke();
    ctx.lineCap = 'butt';
  }
  const label = !built ? `${k.icon} ${k.name} — plot`
    : ready ? `${k.icon} PLANK PILE FULL · ${k.name}`
    : `${k.icon} ${k.name} · pile ${Math.floor(f * 100)}%`;
  ctx.font = '800 13px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, -213.5); // Quiet Labels
  ctx.fillStyle = 'rgba(24,18,16,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -226, lw, 25, 8); ctx.fill();
  ctx.fillStyle = ready ? '#ffd23c' : '#ffe9c8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -213); ctx.globalAlpha = 1;
  ctx.restore();
}

// Dye Works of the Vale: civilization learns its colours. Six dye
// works boil six colours — Ember Madder Red, Pinewood Moss Green,
// Starfall Violet, Crystal Teal, Harbor Indigo and Amber Saffron.
// A raised works is alive: three vats bubble in deepening shades,
// dyed sheets wave on the lines overhead and coloured steam curls
// off the boil — faster with weaver cloth to dye, orchard petals
// and aqueduct water, faster still in spring blossom season, which
// pays a premium for every finished cloth. E stirs the vat to hurry
// it; a full vat sells for coins and morale. And every works dyes
// YOU: stir or sell and your lantern banner, beacon ring and glow
// take that region's colour until another works re-dyes them — the
// vale can read where its lantern-bearer has been. Dyed banners
// over every door slow morale's cooling, dyer families settle by
// the vats, all six make you Master of Colours, and both maps pin
// every works in its own colour.
const DYE_WORKS = [
  { id: 'ember-dye',   name: 'Ember Madder Dye Works',   hue: 'Madder Red Cloth',    icon: '🌹', x: 1980, y: 2080, coins: 95,  cost: { wheat: 4, timber: 3 },    color: '#d64545' },
  { id: 'pine-dye',    name: 'Pinewood Moss Dye Works',  hue: 'Moss Green Cloth',    icon: '🌿', x: 520,  y: 1240, coins: 90,  cost: { timber: 5 },              color: '#3f9e4d' },
  { id: 'star-dye',    name: 'Starfall Violet Dye Works', hue: 'Star Violet Cloth',  icon: '🪻', x: 3020, y: 1320, coins: 165, cost: { timber: 4, iron: 2 },     color: '#8a5fd0' },
  { id: 'crystal-dye', name: 'Crystal Teal Dye Works',   hue: 'Crystal Teal Cloth',  icon: '🩵', x: 3560, y: 1620, coins: 180, cost: { timber: 4, crystal: 3 },  color: '#1fa8a0' },
  { id: 'harbor-dye',  name: 'Harbor Indigo Dye Works',  hue: 'Harbor Indigo Cloth', icon: '🐚', x: 3220, y: 2820, coins: 145, cost: { wheat: 3, timber: 4 },    color: '#3c5fc9' },
  { id: 'amber-dye',   name: 'Amber Saffron Dye Works',  hue: 'Saffron Gold Cloth',  icon: '🌼', x: 1720, y: 2920, coins: 140, cost: { wheat: 5 },               color: '#e8a813' },
];
state.dyeDefs = DYE_WORKS; // HUD ledger + both maps' pins
const dyeBuilt = (k) => state.dye.built.includes(k.id);
// The colour you wear: banner, beacon ring and lantern glow follow
// the last works that dyed you (sprites.js reads player.dye).
function syncDyeWorn() {
  const k = DYE_WORKS.find((d) => d.id === state.dye.worn);
  state.player.dye = k ? k.color : '';
  state.dyeWornName = k ? k.hue : '';
}
// Every works bends the living vale: dyed banners over every door
// keep spirits up, so morale cools slower.
function dyeMoraleFactor() { return 1 - state.dye.built.length * 0.03; }
// Weaver cloth, orchard petals and aqueduct water feed the vats;
// spring blossom is dyeing season.
function dyeBoost() {
  return (1 + state.weave.built.length * 0.05 + state.orchard.planted.length * 0.03 + state.aqua.built.length * 0.03)
    * (seasonOf(state.day).id === 'spring' ? 1.25 : 1);
}
function dyeLabel(k) {
  const K = state.dye;
  if (!dyeBuilt(k))
    return `E — raise ${k.name} ${k.icon} (${costText(k.cost, k.coins)} · ${k.hue}, wear its colour)`;
  const f = K.vat[k.id] || 0;
  if (f >= 1) return `E — sell the dyed cloth 🎨 at ${k.name} (cloths ${K.cloths} · works ${K.built.length}/6 · dye your banner ${k.hue})`;
  const cd = Math.ceil(K.stirAt - state.elapsed);
  return cd > 0
    ? `${k.icon} ${k.name} · vat ${Math.floor(f * 100)}% · next stir in ${cd}s`
    : `E — stir the vat at ${k.name} 🎨 (hurry the cloth, dye your banner · ${Math.floor(f * 100)}%)`;
}
function wearDye(k) {
  if (state.dye.worn === k.id) return false;
  state.dye.worn = k.id; syncDyeWorn();
  burst(state.player.x, state.player.y - 70, k.color, 36, 170);
  return true;
}
function interactDye(k) {
  const K = state.dye, p = state.player;
  if (!dyeBuilt(k)) {
    if (!canAfford(k.cost, k.coins)) {
      toast(`${k.icon} ${k.name} needs ${costText(k.cost, k.coins)} — gather, then light the vats for ${k.hue}.`, 4);
      sfx('pop'); return;
    }
    payCost(k.cost, k.coins);
    K.built.push(k.id); K.vat[k.id] = 0.25;
    burst(k.x, k.y - 140, k.color, 48, 210);
    state.festival.morale = clamp(state.festival.morale + 3, 0, 100);
    sfx('quest'); sfx('bell'); gainXp(20, 'dye');
    const dyed = wearDye(k);
    toast(`${k.icon} ${k.name} is boiling (${K.built.length}/6)! Sheets on the lines, ${k.hue} in the vats — morale +3${dyed ? `, and your banner is dyed ${k.hue}` : ''}.`, 5.5);
    achieve('dye-first', 'First Colour');
    if (K.built.length >= 6) {
      p.coins += 240; p.earned += 240;
      for (const q of DYE_WORKS) launchFirework(q.x, q.y - 360);
      toast('🎨✦ ALL SIX DYE WORKS BOILING — red, green, violet, teal, indigo and saffron: the vale wears every colour it owns! You are Master of Colours. +240 coins.', 6.5);
      achieve('dye-all', 'Master of Colours');
    }
    return;
  }
  if ((K.vat[k.id] || 0) >= 1) {
    const spring = seasonOf(state.day).id === 'spring';
    const pay = Math.round((18 + K.built.length * 4 + state.festival.morale / 5) * (spring ? 1.35 : 1));
    K.vat[k.id] = 0.12; K.cloths++; K.collects++;
    p.coins += pay; p.earned += pay; K.earned += pay;
    state.festival.morale = clamp(state.festival.morale + 1, 0, 100);
    burst(k.x, k.y - 160, k.color, 44, 200);
    sfx('coin'); sfx('bell'); gainXp(10, 'dye-sell');
    const dyed = wearDye(k);
    toast(`${k.icon} ${k.hue} sold at ${k.name}: +${pay} coins${spring ? ' (spring blossom premium!)' : ''}, morale +1 · cloths ${K.cloths}${dyed ? ` · your banner now flies ${k.hue}` : ''}.`, 5);
    if (K.collects >= 10) achieve('dye-sell-10', 'Ten Cloths Sold');
    return;
  }
  if (state.elapsed < K.stirAt) {
    toast(`${k.icon} The vat is still settling — ${Math.floor((K.vat[k.id] || 0) * 100)}%. Weaver cloth, orchard petals, aqueduct water and spring blossom feed the colour.`, 4);
    sfx('pop'); return;
  }
  K.stirAt = state.elapsed + 14; K.stirred++;
  K.vat[k.id] = Math.min(1, (K.vat[k.id] || 0) + 0.18);
  burst(k.x, k.y - 110, k.color, 30, 160);
  sfx('pop'); gainXp(4, 'dye-stir');
  const dyed = wearDye(k);
  toast(`🎨 Vat stirred at ${k.name}: the colour deepens — ${Math.floor(K.vat[k.id] * 100)}%${dyed ? `, and your banner takes the ${k.hue} dye` : ''}.`, 4.5);
}
function updateDyeWorks(dt) {
  if (shot) return; // screenshot poses hold still
  const K = state.dye;
  if (!K.built.length) return;
  const boost = dyeBoost();
  for (const k of DYE_WORKS) {
    if (!dyeBuilt(k)) continue;
    const f = K.vat[k.id] || 0;
    if (f >= 1) continue;
    K.vat[k.id] = Math.min(1, f + dt / 46 * (0.8 + state.festival.morale / 250) * boost);
    if (K.vat[k.id] >= 1 && dist(state.player.x, state.player.y, k.x, k.y) < 1100)
      toast(`${k.icon} The ${k.hue} is ready at ${k.name} — E to sell it and wear the colour!`, 3.4);
  }
}
function drawDye(k, time, lit) {
  const built = dyeBuilt(k);
  const f = state.dye.vat[k.id] || 0;
  const ready = built && f >= 1;
  ctx.save(); ctx.translate(k.x, k.y);
  // Long shadow and the dye yard, stained in the works' colour.
  ctx.fillStyle = 'rgba(24,20,30,0.30)';
  ctx.beginPath(); ctx.ellipse(52, 58, 205, 34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = built ? 'rgba(244,232,210,0.55)' : 'rgba(244,232,210,0.32)';
  ctx.beginPath(); ctx.roundRect(-190, -60, 380, 124, 30); ctx.fill();
  ctx.strokeStyle = k.color; ctx.globalAlpha = built ? 0.85 : 0.45; ctx.lineWidth = 3.4; ctx.stroke();
  ctx.globalAlpha = 1;
  // Dye-stained puddles and petal baskets, plot or works.
  for (const [px, py, pr] of [[-140, 40, 30], [128, 46, 24], [-60, 52, 18]]) {
    ctx.fillStyle = k.color; ctx.globalAlpha = built ? 0.4 : 0.22;
    ctx.beginPath(); ctx.ellipse(px, py, pr, pr * 0.36, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < 3; i++) {
    const bx = -162 + i * 30;
    ctx.fillStyle = '#a8763e';
    ctx.beginPath(); ctx.roundRect(bx - 13, 26, 26, 20, 4); ctx.fill();
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.ellipse(bx, 26, 13, 6, 0, 0, Math.PI * 2); ctx.fill();
  }
  if (!built) {
    ctx.strokeStyle = k.color; ctx.globalAlpha = 0.65; ctx.lineWidth = 2.6; ctx.setLineDash([9, 7]);
    ctx.beginPath(); ctx.roundRect(-167, -48, 334, 100, 22); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    plotSign(`${k.icon} DYE WORKS PLOT`, 40, 19); // Survey stakes, not billboards
  } else {
    if (ready || lit) {
      const gr = ctx.createRadialGradient(0, -90, 6, 0, -90, 260);
      gr.addColorStop(0, ready ? 'rgba(255,224,170,0.48)' : 'rgba(255,224,170,0.27)');
      gr.addColorStop(1, 'rgba(255,224,170,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, -90, 260, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(24,20,30,0.28)';
    ctx.beginPath(); ctx.ellipse(10, 52, 150, 15, 0, 0, Math.PI * 2); ctx.fill();
    // Cloth lines overhead: dyed sheets waving in deepening shades.
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-150, 48); ctx.lineTo(-150, -142); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(150, 48); ctx.lineTo(150, -142); ctx.stroke();
    ctx.lineCap = 'butt';
    for (const ly of [-136, -94]) {
      ctx.strokeStyle = 'rgba(90,70,50,0.8)'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(-150, ly);
      ctx.quadraticCurveTo(0, ly + 14, 150, ly); ctx.stroke();
      for (let i = 0; i < 5; i++) {
        const sx = -128 + i * 56, sag = 14 * (1 - (sx / 150) ** 2);
        const wave = Math.sin(time * 2.6 + i * 1.3 + ly + k.x) * 5;
        ctx.fillStyle = k.color;
        ctx.globalAlpha = 0.55 + i * 0.11;
        ctx.beginPath();
        ctx.moveTo(sx, ly + sag);
        ctx.lineTo(sx + 44, ly + sag * 0.92);
        ctx.lineTo(sx + 44 + wave, ly + sag + 32);
        ctx.quadraticCurveTo(sx + 22 + wave, ly + sag + 39, sx + wave, ly + sag + 32);
        ctx.closePath(); ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = 'rgba(70,44,26,0.4)'; ctx.lineWidth = 1.6; ctx.stroke();
      }
    }
    ctx.font = '20px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(k.icon, 0, -162);
    // Three vats bubbling in the works' colour, fire beneath.
    [-92, 0, 92].forEach((vx, vi) => {
      ctx.fillStyle = '#5a4632';
      ctx.beginPath(); ctx.roundRect(vx - 40, -6, 80, 52, 10); ctx.fill();
      ctx.fillStyle = k.color;
      ctx.beginPath(); ctx.ellipse(vx, -6, 40, 13, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.ellipse(vx - 12, -9, 18, 5, -0.2, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 5; i++) {
        const ph = (time * (0.7 + vi * 0.13) + i * 0.21 + (k.x % 7) * 0.05) % 1;
        ctx.fillStyle = k.color; ctx.globalAlpha = 0.75 * (1 - ph);
        ctx.beginPath();
        ctx.arc(vx + Math.sin(ph * 7 + i * 2.1) * 16, -14 - ph * 52, 3 + ph * 6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      const fl = 8 + Math.sin(time * 9 + vi * 2.4 + k.y) * 3;
      ctx.fillStyle = '#e8843c';
      ctx.beginPath();
      ctx.moveTo(vx - 16, 50); ctx.quadraticCurveTo(vx, 50 - fl - 12, vx + 16, 50);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffd23c';
      ctx.beginPath();
      ctx.moveTo(vx - 8, 50); ctx.quadraticCurveTo(vx, 50 - fl - 4, vx + 8, 50);
      ctx.closePath(); ctx.fill();
    });
    // Finished cloth stack grows with the vat.
    const rows = 1 + Math.round(f * 5);
    for (let r = 0; r < rows; r++) {
      const py = 44 - r * 10;
      ctx.fillStyle = k.color; ctx.globalAlpha = 0.6 + r * 0.08;
      ctx.beginPath(); ctx.roundRect(122, py - 8, 62, 8, 3); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(70,44,26,0.55)'; ctx.lineWidth = 1.4; ctx.stroke();
    }
    if (ready) {
      ctx.font = '18px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('🎨', 153, 44 - rows * 10 - 16 + Math.sin(time * 3) * 3);
    }
    // The dyer at the middle vat, pole circling, apron stained.
    const bob = Math.abs(Math.sin(time * 2.2 + k.y)) * 2.6;
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.roundRect(-128, 2 - bob, 18, 46, 7); ctx.fill();
    ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.arc(-119, -8 - bob, 8.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.arc(-119, -12 - bob, 9.2, Math.PI, 0); ctx.fill();
    ctx.fillRect(-128, -14 - bob, 18, 5);
    const stir = Math.sin(time * 2.2 + k.y) * 14;
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-112, 12 - bob); ctx.lineTo(-92 + stir, -4); ctx.stroke();
    ctx.lineCap = 'butt';
  }
  const label = !built ? `${k.icon} ${k.name} — plot`
    : ready ? `${k.icon} CLOTH READY · ${k.name}`
    : `${k.icon} ${k.name} · vat ${Math.floor(f * 100)}%`;
  ctx.font = '800 13px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, -183.5); // Quiet Labels
  ctx.fillStyle = 'rgba(24,18,16,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -196, lw, 25, 8); ctx.fill();
  ctx.fillStyle = ready ? '#ffd23c' : '#ffe9c8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -183); ctx.globalAlpha = 1;
  ctx.restore();
}


// Chandleries of the Vale: a lantern vale runs on wax. Six
// chandleries dip six candles — Ember Hearthwax, Pinewood Resin,
// Starfall Starwax, Crystal Glowwax, Harbor Saltwax and Amber
// Honeywax. A raised chandlery is alive: rows of wicks hang from
// the dipping frame and sink into the molten vat in turn, flames
// test-lit along the rack, finished crates stacking by the yard —
// faster with apiary beeswax, glassworks globes to set them in and
// dye-works colour for the wax, faster still through the long
// winter nights, and a crate sold after dark pays the night
// premium, when every window in the vale is buying light. E dips
// the wicks to hurry the batch. And every chandlery you raise
// feeds YOUR lantern: the bearer's glow throws further with each
// one, so the vale literally brightens around its lantern-bearer.
// Chandler families settle by the vat, all six make you Master
// Chandler, and both maps pin every chandlery in its wax colour.
const CHANDLERIES = [
  { id: 'ember-chandle',   name: 'Ember Hearthwax Chandlery',   wax: 'Hearthwax Candles', icon: '🕯️', x: 820,  y: 2020, coins: 90,  cost: { wheat: 3, timber: 3 },    color: '#e8843c' },
  { id: 'pine-chandle',    name: 'Pinewood Resin Chandlery',    wax: 'Resin Candles',     icon: '🌲', x: 760,  y: 1140, coins: 95,  cost: { timber: 5 },              color: '#2e7d4f' },
  { id: 'star-chandle',    name: 'Starfall Starwax Chandlery',  wax: 'Starwax Candles',   icon: '⭐', x: 3080, y: 900,  coins: 165, cost: { timber: 4, iron: 2 },     color: '#7a6fe0' },
  { id: 'crystal-chandle', name: 'Crystal Glowwax Chandlery',   wax: 'Glowwax Candles',   icon: '💎', x: 3760, y: 1580, coins: 180, cost: { timber: 4, crystal: 3 },  color: '#3fc9c0' },
  { id: 'harbor-chandle',  name: 'Harbor Saltwax Chandlery',    wax: 'Saltwax Candles',   icon: '⚓', x: 3940, y: 2500, coins: 145, cost: { wheat: 3, timber: 4 },    color: '#3c7fc9' },
  { id: 'amber-chandle',   name: 'Amber Honeywax Chandlery',    wax: 'Honeywax Candles',  icon: '🍯', x: 1960, y: 2620, coins: 140, cost: { wheat: 5 },               color: '#e8b813' },
];
state.chandleDefs = CHANDLERIES; // HUD ledger + both maps' pins
const chandleBuilt = (k) => state.chandle.built.includes(k.id);
// Every chandlery feeds the bearer's own lantern (sprites.js reads
// player.candle): the glow throws further with each one raised.
function syncCandleGlow() { state.player.candle = state.chandle.built.length; }
// Apiary beeswax, glass globes and dye colour feed the vat; the
// long winter nights are candle season.
function chandleBoost() {
  return (1 + state.apiary.built.length * 0.06 + state.glass.built.length * 0.04 + state.dye.built.length * 0.03)
    * (seasonOf(state.day).id === 'winter' ? 1.25 : 1);
}
function chandleLabel(k) {
  const K = state.chandle;
  if (!chandleBuilt(k))
    return `E — raise ${k.name} ${k.icon} (${costText(k.cost, k.coins)} · ${k.wax}, your lantern throws further)`;
  const f = K.dip[k.id] || 0;
  if (f >= 1) return `E — sell the candle crate 🕯️ at ${k.name} (crates ${K.crates} · chandleries ${K.built.length}/6${isNight() ? ' · night premium!' : ''})`;
  const cd = Math.ceil(K.dipAt - state.elapsed);
  return cd > 0
    ? `${k.icon} ${k.name} · batch ${Math.floor(f * 100)}% · next dip in ${cd}s`
    : `E — dip the wicks at ${k.name} 🕯️ (hurry the batch · ${Math.floor(f * 100)}%)`;
}
function interactChandle(k) {
  const K = state.chandle, p = state.player;
  if (!chandleBuilt(k)) {
    if (!canAfford(k.cost, k.coins)) {
      toast(`${k.icon} ${k.name} needs ${costText(k.cost, k.coins)} — gather, then light the wax vat for ${k.wax}.`, 4);
      sfx('pop'); return;
    }
    payCost(k.cost, k.coins);
    K.built.push(k.id); K.dip[k.id] = 0.25;
    syncCandleGlow();
    burst(k.x, k.y - 140, k.color, 48, 210);
    state.festival.morale = clamp(state.festival.morale + 3, 0, 100);
    sfx('quest'); sfx('bell'); gainXp(20, 'chandle');
    toast(`${k.icon} ${k.name} is dipping (${K.built.length}/6)! Wicks on the frame, ${k.wax} in the vat — morale +3, and your lantern throws further.`, 5.5);
    achieve('chandle-first', 'First Candle');
    if (K.built.length >= 6) {
      p.coins += 240; p.earned += 240;
      for (const q of CHANDLERIES) launchFirework(q.x, q.y - 360);
      toast('🕯️✦ ALL SIX CHANDLERIES DIPPING — hearthwax, resin, starwax, glowwax, saltwax and honeywax: no window in the vale goes dark. You are Master Chandler. +240 coins.', 6.5);
      achieve('chandle-all', 'Master Chandler');
    }
    return;
  }
  if ((K.dip[k.id] || 0) >= 1) {
    const night = isNight(), winter = seasonOf(state.day).id === 'winter';
    const pay = Math.round((20 + K.built.length * 4 + state.festival.morale / 5) * (night ? 1.4 : 1) * (winter ? 1.2 : 1));
    K.dip[k.id] = 0.12; K.crates++; K.collects++;
    p.coins += pay; p.earned += pay; K.earned += pay;
    state.festival.morale = clamp(state.festival.morale + 1, 0, 100);
    burst(k.x, k.y - 160, k.color, 44, 200);
    sfx('coin'); sfx('bell'); gainXp(10, 'chandle-sell');
    toast(`${k.icon} ${k.wax} sold at ${k.name}: +${pay} coins${night ? ' (night premium — every window buying light!)' : ''}${winter ? ' (winter long-nights premium!)' : ''}, morale +1 · crates ${K.crates}.`, 5);
    if (K.collects >= 10) achieve('chandle-sell-10', 'Ten Crates Sold');
    return;
  }
  if (state.elapsed < K.dipAt) {
    toast(`${k.icon} The wax is still setting — ${Math.floor((K.dip[k.id] || 0) * 100)}%. Apiary beeswax, glass globes, dye colour and winter nights feed the batch.`, 4);
    sfx('pop'); return;
  }
  K.dipAt = state.elapsed + 14; K.dipped++;
  K.dip[k.id] = Math.min(1, (K.dip[k.id] || 0) + 0.18);
  burst(k.x, k.y - 110, k.color, 30, 160);
  sfx('pop'); gainXp(4, 'chandle-dip');
  toast(`🕯️ Wicks dipped at ${k.name}: another layer of ${k.wax} — ${Math.floor(K.dip[k.id] * 100)}%.`, 4.5);
}
function updateChandleries(dt) {
  if (shot) return; // screenshot poses hold still
  const K = state.chandle;
  if (!K.built.length) return;
  const boost = chandleBoost();
  for (const k of CHANDLERIES) {
    if (!chandleBuilt(k)) continue;
    const f = K.dip[k.id] || 0;
    if (f >= 1) continue;
    K.dip[k.id] = Math.min(1, f + dt / 46 * (0.8 + state.festival.morale / 250) * boost);
    if (K.dip[k.id] >= 1 && dist(state.player.x, state.player.y, k.x, k.y) < 1100)
      toast(`${k.icon} A crate of ${k.wax} is ready at ${k.name} — E to sell it${isNight() ? ' at the night premium' : ''}!`, 3.4);
  }
}
function drawChandle(k, time, lit) {
  const built = chandleBuilt(k);
  const f = state.chandle.dip[k.id] || 0;
  const ready = built && f >= 1;
  ctx.save(); ctx.translate(k.x, k.y);
  // Long shadow and the wax yard, spilled in the chandlery's colour.
  ctx.fillStyle = 'rgba(24,20,30,0.30)';
  ctx.beginPath(); ctx.ellipse(52, 58, 205, 34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = built ? 'rgba(244,232,210,0.55)' : 'rgba(244,232,210,0.32)';
  ctx.beginPath(); ctx.roundRect(-190, -60, 380, 124, 30); ctx.fill();
  ctx.strokeStyle = k.color; ctx.globalAlpha = built ? 0.85 : 0.45; ctx.lineWidth = 3.4; ctx.stroke();
  ctx.globalAlpha = 1;
  for (const [px, py, pr] of [[-140, 44, 28], [132, 48, 22], [-52, 54, 16]]) {
    ctx.fillStyle = k.color; ctx.globalAlpha = built ? 0.38 : 0.2;
    ctx.beginPath(); ctx.ellipse(px, py, pr, pr * 0.36, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Wax blocks waiting by the yard, plot or chandlery.
  for (let i = 0; i < 3; i++) {
    const bx = -164 + i * 30;
    ctx.fillStyle = k.color; ctx.globalAlpha = 0.75;
    ctx.beginPath(); ctx.roundRect(bx - 12, 30, 24, 17, 4); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(70,44,26,0.45)'; ctx.lineWidth = 1.6; ctx.stroke();
  }
  if (!built) {
    ctx.strokeStyle = k.color; ctx.globalAlpha = 0.65; ctx.lineWidth = 2.6; ctx.setLineDash([9, 7]);
    ctx.beginPath(); ctx.roundRect(-167, -48, 334, 100, 22); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    plotSign(`${k.icon} CHANDLERY PLOT`, 40, 19); // Survey stakes, not billboards
  } else {
    if (ready || lit) {
      const gr = ctx.createRadialGradient(0, -90, 6, 0, -90, 270);
      gr.addColorStop(0, ready ? 'rgba(255,224,170,0.5)' : 'rgba(255,224,170,0.3)');
      gr.addColorStop(1, 'rgba(255,224,170,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, -90, 270, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(24,20,30,0.28)';
    ctx.beginPath(); ctx.ellipse(10, 52, 150, 15, 0, 0, Math.PI * 2); ctx.fill();
    // The dipping frame: two posts, and rows of wicks on strings
    // sinking into the vat in turn as the rack rises and falls.
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-148, 48); ctx.lineTo(-148, -150); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(148, 48); ctx.lineTo(148, -150); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-156, -150); ctx.lineTo(156, -150); ctx.stroke();
    ctx.lineCap = 'butt';
    const rackDip = Math.sin(time * 1.4 + k.x * 0.01) * 13;
    for (const [ry, sway] of [[-128, 0], [-88, 2.1]]) {
      const yy = ry + rackDip * (ry === -128 ? 1 : -0.7);
      ctx.strokeStyle = 'rgba(90,70,50,0.85)'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(-148, yy); ctx.lineTo(148, yy); ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const cx = -126 + i * 36, swing = Math.sin(time * 2.2 + i * 1.4 + sway + k.y) * 2.6;
        const ch = 20 + f * 16; // candles fatten as the batch builds
        ctx.strokeStyle = 'rgba(90,70,50,0.7)'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(cx, yy); ctx.lineTo(cx + swing, yy + 9); ctx.stroke();
        ctx.fillStyle = '#fbf3e2';
        ctx.beginPath(); ctx.roundRect(cx + swing - 5.5, yy + 9, 11, ch, 4); ctx.fill();
        ctx.fillStyle = k.color; ctx.globalAlpha = 0.55;
        ctx.beginPath(); ctx.roundRect(cx + swing - 5.5, yy + 9 + ch * 0.55, 11, ch * 0.45, 4); ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = 'rgba(70,44,26,0.4)'; ctx.lineWidth = 1.3;
        ctx.beginPath(); ctx.roundRect(cx + swing - 5.5, yy + 9, 11, ch, 4); ctx.stroke();
        if (lit || ready) { // test flames along the rack after dusk
          const fl = 5 + Math.sin(time * 11 + i * 2.7 + ry) * 1.8;
          ctx.fillStyle = '#ffb35c';
          ctx.beginPath();
          ctx.moveTo(cx + swing - 3.4, yy + 9);
          ctx.quadraticCurveTo(cx + swing, yy + 9 - fl - 5, cx + swing + 3.4, yy + 9);
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#fff0c0';
          ctx.beginPath(); ctx.arc(cx + swing, yy + 6, 1.9, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    ctx.font = '20px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(k.icon, 0, -170);
    // The molten wax vat, fire beneath, surface breathing.
    ctx.fillStyle = '#5a4632';
    ctx.beginPath(); ctx.roundRect(-52, 2, 104, 48, 12); ctx.fill();
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.ellipse(0, 2, 52, 15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath(); ctx.ellipse(-15, -2, 22, 6, -0.2, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 5; i++) {
      const ph = (time * 0.55 + i * 0.21 + (k.x % 7) * 0.05) % 1;
      ctx.fillStyle = k.color; ctx.globalAlpha = 0.7 * (1 - ph);
      ctx.beginPath();
      ctx.arc(Math.sin(ph * 7 + i * 2.1) * 26, -8 - ph * 44, 3 + ph * 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    const fl = 8 + Math.sin(time * 9 + k.y) * 3;
    ctx.fillStyle = '#e8843c';
    ctx.beginPath();
    ctx.moveTo(-20, 52); ctx.quadraticCurveTo(0, 52 - fl - 14, 20, 52);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd23c';
    ctx.beginPath();
    ctx.moveTo(-10, 52); ctx.quadraticCurveTo(0, 52 - fl - 5, 10, 52);
    ctx.closePath(); ctx.fill();
    // Finished crate stack grows with the batch.
    const rows = 1 + Math.round(f * 4);
    for (let r = 0; r < rows; r++) {
      const py = 46 - r * 13;
      ctx.fillStyle = '#a8763e';
      ctx.beginPath(); ctx.roundRect(104, py - 11, 64, 12, 3); ctx.fill();
      ctx.strokeStyle = 'rgba(70,44,26,0.6)'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = k.color;
      for (let cnd = 0; cnd < 4; cnd++) ctx.fillRect(112 + cnd * 15, py - 17, 7, 7);
    }
    if (ready) {
      ctx.font = '18px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('🕯️', 136, 46 - rows * 13 - 20 + Math.sin(time * 3) * 3);
    }
    // The chandler at the vat, dipping arm rising and falling.
    const bob = Math.abs(Math.sin(time * 1.4 + k.x * 0.01)) * 3;
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.roundRect(-104, 2 - bob, 18, 46, 7); ctx.fill();
    ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.arc(-95, -8 - bob, 8.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.arc(-95, -12 - bob, 9.2, Math.PI, 0); ctx.fill();
    ctx.fillRect(-104, -14 - bob, 18, 5);
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-88, 12 - bob); ctx.lineTo(-52, -6 + rackDip * 0.6); ctx.stroke();
    ctx.lineCap = 'butt';
  }
  const label = !built ? `${k.icon} ${k.name} — plot`
    : ready ? `${k.icon} CANDLES READY · ${k.name}`
    : `${k.icon} ${k.name} · batch ${Math.floor(f * 100)}%`;
  ctx.font = '800 13px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, -191.5); // Quiet Labels
  ctx.fillStyle = 'rgba(24,18,16,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -204, lw, 25, 8); ctx.fill();
  ctx.fillStyle = ready ? '#ffd23c' : '#ffe9c8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -191); ctx.globalAlpha = 1;
  ctx.restore();
}

// Tanneries of the Vale: civilization learns to carry. Six
// tanneries cure six leathers — Ember Hearthhide, Pinewood
// Barkhide, Starfall Starhide, Crystal Frosthide, Harbor
// Brinehide and Amber Sunhide. A raised tannery is alive: hides
// stretch drum-tight on wooden frames and darken as they cure,
// three tanning pits steam in the yard, finished rolls stack by
// the scraping beam — faster with ranch herds for hides, aqueduct
// water for the pits and dye-works bark liquor, faster still in
// autumn hunting season, and a bundle sold then pays the season
// premium. E scrapes a hide to hurry the cure. And every tannery
// you raise fits the bearer out: leather packs and saddlebags
// widen your cargo by two a tannery, and a proper saddle makes
// Ember gallop faster, so the vale's trade literally rides on
// its leather. Tanner families settle by the pits, all six make
// you Master Tanner, and both maps pin every tannery in its hide
// colour.
const TANNERIES = [
  { id: 'ember-tan',   name: 'Ember Hearthhide Tannery',   hide: 'Hearthhide Leather', icon: '🔥', x: 240,  y: 1180, coins: 90,  cost: { wheat: 3, timber: 3 },    color: '#c96a2e' },
  { id: 'pine-tan',    name: 'Pinewood Barkhide Tannery',   hide: 'Barkhide Leather',   icon: '🌲', x: 740,  y: 240,  coins: 95,  cost: { timber: 5 },              color: '#7a5a34' },
  { id: 'star-tan',    name: 'Starfall Starhide Tannery',   hide: 'Starhide Leather',   icon: '⭐', x: 3540, y: 980,  coins: 165, cost: { timber: 4, iron: 2 },     color: '#8a6fc9' },
  { id: 'crystal-tan', name: 'Crystal Frosthide Tannery',   hide: 'Frosthide Leather',  icon: '💎', x: 4380, y: 2000, coins: 180, cost: { timber: 4, crystal: 3 },  color: '#4fa8a0' },
  { id: 'harbor-tan',  name: 'Harbor Brinehide Tannery',    hide: 'Brinehide Leather',  icon: '⚓', x: 4380, y: 3280, coins: 145, cost: { wheat: 3, timber: 4 },    color: '#4a7ab5' },
  { id: 'amber-tan',   name: 'Amber Sunhide Tannery',       hide: 'Sunhide Leather',    icon: '☀️', x: 1700, y: 3480, coins: 140, cost: { wheat: 5 },               color: '#d9a441' },
];
state.tanDefs = TANNERIES; // HUD ledger + both maps' pins
const tanBuilt = (k) => state.tan.built.includes(k.id);
// Ranch herds, aqueduct water and dye bark liquor feed the pits;
// autumn is hunting season and every hide comes in fresh.
function tanBoost() {
  return (1 + state.ranch.built.length * 0.06 + state.aqua.built.length * 0.04 + state.dye.built.length * 0.03)
    * (seasonOf(state.day).id === 'autumn' ? 1.25 : 1);
}
function tanLabel(k) {
  const K = state.tan;
  if (!tanBuilt(k))
    return `E — raise ${k.name} ${k.icon} (${costText(k.cost, k.coins)} · ${k.hide}, cargo +2 and a faster saddle)`;
  const f = K.cure[k.id] || 0;
  if (f >= 1) return `E — sell the leather bundle 🧥 at ${k.name} (bundles ${K.bundles} · tanneries ${K.built.length}/6 · cargo ${cargoCap()}${seasonOf(state.day).id === 'autumn' ? ' · autumn premium!' : ''})`;
  const cd = Math.ceil(K.scrapeAt - state.elapsed);
  return cd > 0
    ? `${k.icon} ${k.name} · cure ${Math.floor(f * 100)}% · next scrape in ${cd}s`
    : `E — scrape a hide at ${k.name} 🧥 (hurry the cure · ${Math.floor(f * 100)}%)`;
}
function interactTan(k) {
  const K = state.tan, p = state.player;
  if (!tanBuilt(k)) {
    if (!canAfford(k.cost, k.coins)) {
      toast(`${k.icon} ${k.name} needs ${costText(k.cost, k.coins)} — gather, then stretch the first hide for ${k.hide}.`, 4);
      sfx('pop'); return;
    }
    payCost(k.cost, k.coins);
    K.built.push(k.id); K.cure[k.id] = 0.25;
    burst(k.x, k.y - 140, k.color, 48, 210);
    state.festival.morale = clamp(state.festival.morale + 3, 0, 100);
    sfx('quest'); sfx('bell'); gainXp(20, 'tan');
    toast(`${k.icon} ${k.name} is curing (${K.built.length}/6)! Hides on the frames, ${k.hide} in the pits — morale +3, cargo +2, Ember's saddle fits better.`, 5.5);
    achieve('tan-first', 'First Hide');
    if (K.built.length >= 6) {
      p.coins += 240; p.earned += 240;
      for (const q of TANNERIES) launchFirework(q.x, q.y - 360);
      toast('🧥✦ ALL SIX TANNERIES CURING — hearthhide, barkhide, starhide, frosthide, brinehide and sunhide: packs, saddles and boots for the whole vale. You are Master Tanner. +240 coins.', 6.5);
      achieve('tan-all', 'Master Tanner');
    }
    return;
  }
  if ((K.cure[k.id] || 0) >= 1) {
    const autumn = seasonOf(state.day).id === 'autumn';
    const pay = Math.round((20 + K.built.length * 4 + state.festival.morale / 5) * (autumn ? 1.35 : 1));
    K.cure[k.id] = 0.12; K.bundles++; K.collects++;
    p.coins += pay; p.earned += pay; K.earned += pay;
    state.festival.morale = clamp(state.festival.morale + 1, 0, 100);
    burst(k.x, k.y - 160, k.color, 44, 200);
    sfx('coin'); sfx('bell'); gainXp(10, 'tan-sell');
    toast(`${k.icon} ${k.hide} sold at ${k.name}: +${pay} coins${autumn ? ' (autumn hunting premium!)' : ''}, morale +1 · bundles ${K.bundles}.`, 5);
    if (K.collects >= 10) achieve('tan-sell-10', 'Ten Bundles Sold');
    return;
  }
  if (state.elapsed < K.scrapeAt) {
    toast(`${k.icon} The hides are still curing — ${Math.floor((K.cure[k.id] || 0) * 100)}%. Ranch herds, aqueduct water, dye bark liquor and autumn hunts feed the pits.`, 4);
    sfx('pop'); return;
  }
  K.scrapeAt = state.elapsed + 14; K.scraped++;
  K.cure[k.id] = Math.min(1, (K.cure[k.id] || 0) + 0.18);
  burst(k.x, k.y - 110, k.color, 30, 160);
  sfx('pop'); gainXp(4, 'tan-scrape');
  toast(`🧥 Hide scraped at ${k.name}: ${k.hide} curing cleaner — ${Math.floor(K.cure[k.id] * 100)}%.`, 4.5);
}
function updateTanneries(dt) {
  if (shot) return; // screenshot poses hold still
  const K = state.tan;
  if (!K.built.length) return;
  const boost = tanBoost();
  for (const k of TANNERIES) {
    if (!tanBuilt(k)) continue;
    const f = K.cure[k.id] || 0;
    if (f >= 1) continue;
    K.cure[k.id] = Math.min(1, f + dt / 46 * (0.8 + state.festival.morale / 250) * boost);
    if (K.cure[k.id] >= 1 && dist(state.player.x, state.player.y, k.x, k.y) < 1100)
      toast(`${k.icon} A bundle of ${k.hide} is ready at ${k.name} — E to sell it${seasonOf(state.day).id === 'autumn' ? ' at the autumn premium' : ''}!`, 3.4);
  }
}
function drawTan(k, time, lit) {
  const built = tanBuilt(k);
  const f = state.tan.cure[k.id] || 0;
  const ready = built && f >= 1;
  ctx.save(); ctx.translate(k.x, k.y);
  // Long shadow and the tan yard, spilled in the hide's colour.
  ctx.fillStyle = 'rgba(24,20,30,0.30)';
  ctx.beginPath(); ctx.ellipse(52, 58, 205, 34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = built ? 'rgba(232,214,188,0.55)' : 'rgba(232,214,188,0.32)';
  ctx.beginPath(); ctx.roundRect(-190, -60, 380, 124, 30); ctx.fill();
  ctx.strokeStyle = k.color; ctx.globalAlpha = built ? 0.85 : 0.45; ctx.lineWidth = 3.4; ctx.stroke();
  ctx.globalAlpha = 1;
  // Rolled hides waiting by the yard, plot or tannery.
  for (let i = 0; i < 3; i++) {
    const bx = -164 + i * 30;
    ctx.fillStyle = k.color; ctx.globalAlpha = 0.8;
    ctx.beginPath(); ctx.ellipse(bx, 40, 15, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(70,44,26,0.5)'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(bx, 40, 7, 3.6, 0, 0, Math.PI * 2); ctx.stroke();
  }
  if (!built) {
    ctx.strokeStyle = k.color; ctx.globalAlpha = 0.65; ctx.lineWidth = 2.6; ctx.setLineDash([9, 7]);
    ctx.beginPath(); ctx.roundRect(-167, -48, 334, 100, 22); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    plotSign(`${k.icon} TANNERY PLOT`, 40, 19); // Survey stakes, not billboards
  } else {
    if (ready || lit) {
      const gr = ctx.createRadialGradient(0, -90, 6, 0, -90, 270);
      gr.addColorStop(0, ready ? 'rgba(255,224,170,0.5)' : 'rgba(255,224,170,0.3)');
      gr.addColorStop(1, 'rgba(255,224,170,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, -90, 270, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(24,20,30,0.28)';
    ctx.beginPath(); ctx.ellipse(10, 52, 150, 15, 0, 0, Math.PI * 2); ctx.fill();
    // Three stretching frames: hides drum-tight, darkening and
    // smoothing as the cure climbs, swaying in the yard breeze.
    for (let i = 0; i < 3; i++) {
      const fx = -132 + i * 92, sway = Math.sin(time * 1.3 + i * 2.1 + k.y) * 2.2;
      ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(fx - 38, 48); ctx.lineTo(fx - 38, -138); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(fx + 38, 48); ctx.lineTo(fx + 38, -138); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(fx - 44, -138); ctx.lineTo(fx + 44, -138); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(fx - 44, -34); ctx.lineTo(fx + 44, -34); ctx.stroke();
      ctx.lineCap = 'butt';
      // The hide itself: shoulders, legs and tail in one silhouette.
      const hx = fx + sway, hy = -86;
      ctx.fillStyle = k.color; ctx.globalAlpha = 0.45 + f * 0.5;
      ctx.beginPath();
      ctx.moveTo(hx - 26, hy - 44);
      ctx.quadraticCurveTo(hx, hy - 56, hx + 26, hy - 44);
      ctx.lineTo(hx + 34, hy - 10); ctx.lineTo(hx + 24, hy - 4);
      ctx.lineTo(hx + 28, hy + 40); ctx.lineTo(hx + 14, hy + 46);
      ctx.lineTo(hx + 8, hy + 18); ctx.lineTo(hx - 8, hy + 18);
      ctx.lineTo(hx - 14, hy + 46); ctx.lineTo(hx - 28, hy + 40);
      ctx.lineTo(hx - 24, hy - 4); ctx.lineTo(hx - 34, hy - 10);
      ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(70,44,26,0.55)'; ctx.lineWidth = 1.8; ctx.stroke();
      // Lacing cords to the frame corners.
      ctx.strokeStyle = 'rgba(90,70,50,0.8)'; ctx.lineWidth = 1.5;
      for (const [cx, cy] of [[-38, -138], [38, -138], [-38, -34], [38, -34]]) {
        ctx.beginPath(); ctx.moveTo(fx + cx, cy);
        ctx.lineTo(hx + Math.sign(cx) * 24, hy + (cy < -86 ? -40 : 38)); ctx.stroke();
      }
      // Cure sheen sweeps the hide as it finishes.
      if (f > 0.5) {
        ctx.fillStyle = 'rgba(255,240,210,0.35)';
        ctx.beginPath(); ctx.ellipse(hx - 8, hy - 14, 12, 26, 0.25, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.font = '20px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(k.icon, 0, -170);
    // Three tanning pits steaming in the yard.
    for (let i = 0; i < 3; i++) {
      const px = 92 + i * 40, py = 34 + (i % 2) * 10;
      ctx.fillStyle = '#5a4632';
      ctx.beginPath(); ctx.ellipse(px, py, 19, 9, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = k.color; ctx.globalAlpha = 0.75;
      ctx.beginPath(); ctx.ellipse(px, py - 2, 15, 6.4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
      const ph = (time * 0.4 + i * 0.33 + (k.x % 7) * 0.05) % 1;
      ctx.fillStyle = 'rgba(251,243,226,0.5)'; ctx.globalAlpha = 0.5 * (1 - ph);
      ctx.beginPath(); ctx.arc(px + Math.sin(ph * 6 + i) * 5, py - 8 - ph * 34, 3 + ph * 6, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    // Finished bundle stack grows with the cure.
    const rows = 1 + Math.round(f * 4);
    for (let r = 0; r < rows; r++) {
      const py = 46 - r * 12;
      ctx.fillStyle = k.color;
      ctx.beginPath(); ctx.roundRect(-176, py - 10, 56, 11, 5); ctx.fill();
      ctx.strokeStyle = 'rgba(70,44,26,0.6)'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.strokeStyle = 'rgba(251,243,226,0.7)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-160, py - 10); ctx.lineTo(-160, py + 1); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-140, py - 10); ctx.lineTo(-140, py + 1); ctx.stroke();
    }
    if (ready) {
      ctx.font = '18px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('🧥', -148, 46 - rows * 12 - 18 + Math.sin(time * 3) * 3);
    }
    // The tanner at the scraping beam, arm pushing and pulling.
    const push = Math.sin(time * 2.4 + k.x * 0.01) * 7;
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(38, 50); ctx.lineTo(66, 6); ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.fillStyle = k.color; ctx.globalAlpha = 0.85;
    ctx.beginPath(); ctx.roundRect(44, 8, 26, 30, 6); ctx.fill(); ctx.globalAlpha = 1;
    const bob = Math.abs(Math.sin(time * 2.4 + k.x * 0.01)) * 3;
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.roundRect(8, 2 - bob, 18, 46, 7); ctx.fill();
    ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.arc(17, -8 - bob, 8.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.arc(17, -12 - bob, 9.2, Math.PI, 0); ctx.fill();
    ctx.fillRect(8, -14 - bob, 18, 5);
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(24, 12 - bob); ctx.lineTo(48 + push, 16); ctx.stroke();
    ctx.lineCap = 'butt';
  }
  const label = !built ? `${k.icon} ${k.name} — plot`
    : ready ? `${k.icon} LEATHER READY · ${k.name}`
    : `${k.icon} ${k.name} · cure ${Math.floor(f * 100)}%`;
  ctx.font = '800 13px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, -191.5); // Quiet Labels
  ctx.fillStyle = 'rgba(24,18,16,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -204, lw, 25, 8); ctx.fill();
  ctx.fillStyle = ready ? '#ffd23c' : '#ffe9c8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -191); ctx.globalAlpha = 1;
  ctx.restore();
}


// Breweries of the Vale: civilization learns to celebrate. Six
// breweries ferment six brews — Ember Hearthale, Pinewood
// Honeymead, Starfall Starbrew, Crystal Frostbrew, Harbor
// Brinebrew and Amber Sunbrew. A raised brewery is alive: three
// great vats bubble under their foam, the copper kettle steams
// through its chimney, finished barrels stack by the yard gate —
// faster with orchard fruit for the mash, apiary honey for the
// yeast and aqueduct water for the wort, faster still in autumn
// harvest, and a barrel sold then pays the autumn premium. E
// stirs the mash to hurry the ferment. And every brewery you
// raise pours for the bearer himself: a hearty vale brew in the
// flask and your stamina comes back faster with every brewery
// standing, so the road itself gets shorter. Brewer families
// settle by the vats, all six make you Master Brewer, and both
// maps pin every brewery in its brew colour.
const BREWERIES = [
  { id: 'ember-brew',   name: 'Ember Hearthale Brewery',    brew: 'Hearthale', icon: '🔥', x: 900,  y: 1440, coins: 90,  cost: { wheat: 4, timber: 3 },    color: '#c96a1e' },
  { id: 'pine-brew',    name: 'Pinewood Honeymead Brewery', brew: 'Honeymead', icon: '🌲', x: 980,  y: 260,  coins: 95,  cost: { timber: 5 },              color: '#8a9a3a' },
  { id: 'star-brew',    name: 'Starfall Starbrew Brewery',  brew: 'Starbrew',  icon: '⭐', x: 3380, y: 260,  coins: 165, cost: { timber: 4, iron: 2 },     color: '#7a6fd0' },
  { id: 'crystal-brew', name: 'Crystal Frostbrew Brewery',  brew: 'Frostbrew', icon: '💎', x: 3800, y: 1140, coins: 180, cost: { timber: 4, crystal: 3 },  color: '#4fc3c0' },
  { id: 'harbor-brew',  name: 'Harbor Brinebrew Brewery',   brew: 'Brinebrew', icon: '⚓', x: 3840, y: 2700, coins: 145, cost: { wheat: 3, timber: 4 },    color: '#3c7ea8' },
  { id: 'amber-brew',   name: 'Amber Sunbrew Brewery',      brew: 'Sunbrew',   icon: '☀️', x: 1900, y: 2980, coins: 140, cost: { wheat: 5 },               color: '#e8b13c' },
];
state.brewDefs = BREWERIES; // HUD ledger + both maps' pins
const brewBuilt = (k) => state.brew.built.includes(k.id);
// Orchard fruit, apiary honey and aqueduct water feed the mash;
// autumn harvest fills every vat to the brim.
function brewBoost() {
  return (1 + state.orchard.planted.length * 0.05 + state.apiary.built.length * 0.05 + state.aqua.built.length * 0.04)
    * (seasonOf(state.day).id === 'autumn' ? 1.25 : 1);
}
function brewLabel(k) {
  const K = state.brew;
  if (!brewBuilt(k))
    return `E — raise ${k.name} ${k.icon} (${costText(k.cost, k.coins)} · ${k.brew}, stamina returns faster)`;
  const f = K.ferment[k.id] || 0;
  if (f >= 1) return `E — sell the barrel 🍺 at ${k.name} (barrels ${K.barrels} · breweries ${K.built.length}/6${seasonOf(state.day).id === 'autumn' ? ' · autumn premium!' : ''})`;
  const cd = Math.ceil(K.stirAt - state.elapsed);
  return cd > 0
    ? `${k.icon} ${k.name} · ferment ${Math.floor(f * 100)}% · next stir in ${cd}s`
    : `E — stir the mash at ${k.name} 🍺 (hurry the ferment · ${Math.floor(f * 100)}%)`;
}
function interactBrew(k) {
  const K = state.brew, p = state.player;
  if (!brewBuilt(k)) {
    if (!canAfford(k.cost, k.coins)) {
      toast(`${k.icon} ${k.name} needs ${costText(k.cost, k.coins)} — gather, then fill the first vat for ${k.brew}.`, 4);
      sfx('pop'); return;
    }
    payCost(k.cost, k.coins);
    K.built.push(k.id); K.ferment[k.id] = 0.25;
    burst(k.x, k.y - 140, k.color, 48, 210);
    state.festival.morale = clamp(state.festival.morale + 3, 0, 100);
    sfx('quest'); sfx('bell'); gainXp(20, 'brew');
    toast(`${k.icon} ${k.name} is fermenting (${K.built.length}/6)! Vats bubbling, ${k.brew} on the way — morale +3, and your stamina already returns faster.`, 5.5);
    achieve('brew-first', 'First Mash');
    if (K.built.length >= 6) {
      p.coins += 240; p.earned += 240;
      for (const q of BREWERIES) launchFirework(q.x, q.y - 360);
      toast('🍺✦ ALL SIX BREWERIES FERMENTING — hearthale, honeymead, starbrew, frostbrew, brinebrew and sunbrew: every inn in the vale pours your brew. You are Master Brewer. +240 coins.', 6.5);
      achieve('brew-all', 'Master Brewer');
    }
    return;
  }
  if ((K.ferment[k.id] || 0) >= 1) {
    const autumn = seasonOf(state.day).id === 'autumn';
    const pay = Math.round((20 + K.built.length * 4 + state.festival.morale / 5) * (autumn ? 1.35 : 1));
    K.ferment[k.id] = 0.12; K.barrels++; K.collects++;
    p.coins += pay; p.earned += pay; K.earned += pay;
    state.festival.morale = clamp(state.festival.morale + 1, 0, 100);
    burst(k.x, k.y - 160, k.color, 44, 200);
    sfx('coin'); sfx('bell'); gainXp(10, 'brew-sell');
    toast(`${k.icon} ${k.brew} sold at ${k.name}: +${pay} coins${autumn ? ' (autumn harvest premium!)' : ''}, morale +1 · barrels ${K.barrels}.`, 5);
    if (K.collects >= 10) achieve('brew-sell-10', 'Ten Barrels Sold');
    return;
  }
  if (state.elapsed < K.stirAt) {
    toast(`${k.icon} The mash is still fermenting — ${Math.floor((K.ferment[k.id] || 0) * 100)}%. Orchard fruit, apiary honey, aqueduct water and autumn harvest feed the vats.`, 4);
    sfx('pop'); return;
  }
  K.stirAt = state.elapsed + 14; K.stirred++;
  K.ferment[k.id] = Math.min(1, (K.ferment[k.id] || 0) + 0.18);
  burst(k.x, k.y - 110, k.color, 30, 160);
  sfx('pop'); gainXp(4, 'brew-stir');
  toast(`🍺 Mash stirred at ${k.name}: ${k.brew} foaming higher — ${Math.floor(K.ferment[k.id] * 100)}%.`, 4.5);
}
function updateBreweries(dt) {
  if (shot) return; // screenshot poses hold still
  const K = state.brew;
  if (!K.built.length) return;
  const boost = brewBoost();
  for (const k of BREWERIES) {
    if (!brewBuilt(k)) continue;
    const f = K.ferment[k.id] || 0;
    if (f >= 1) continue;
    K.ferment[k.id] = Math.min(1, f + dt / 46 * (0.8 + state.festival.morale / 250) * boost);
    if (K.ferment[k.id] >= 1 && dist(state.player.x, state.player.y, k.x, k.y) < 1100)
      toast(`${k.icon} A barrel of ${k.brew} is ready at ${k.name} — E to sell it${seasonOf(state.day).id === 'autumn' ? ' at the autumn premium' : ''}!`, 3.4);
  }
}
function drawBrew(k, time, lit) {
  const built = brewBuilt(k);
  const f = state.brew.ferment[k.id] || 0;
  const ready = built && f >= 1;
  ctx.save(); ctx.translate(k.x, k.y);
  // Long shadow and the brewery yard, spilled in the brew's colour.
  ctx.fillStyle = 'rgba(24,20,30,0.30)';
  ctx.beginPath(); ctx.ellipse(52, 58, 205, 34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = built ? 'rgba(240,226,196,0.55)' : 'rgba(240,226,196,0.32)';
  ctx.beginPath(); ctx.roundRect(-190, -60, 380, 124, 30); ctx.fill();
  ctx.strokeStyle = k.color; ctx.globalAlpha = built ? 0.85 : 0.45; ctx.lineWidth = 3.4; ctx.stroke();
  ctx.globalAlpha = 1;
  // Grain sacks waiting by the yard, plot or brewery.
  for (let i = 0; i < 3; i++) {
    const bx = -164 + i * 30;
    ctx.fillStyle = '#d9b96a'; ctx.globalAlpha = 0.9;
    ctx.beginPath(); ctx.ellipse(bx, 40, 15, 11, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(110,80,36,0.6)'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.ellipse(bx, 31, 7, 3.4, 0, 0, Math.PI * 2); ctx.fill();
  }
  if (!built) {
    ctx.strokeStyle = k.color; ctx.globalAlpha = 0.65; ctx.lineWidth = 2.6; ctx.setLineDash([9, 7]);
    ctx.beginPath(); ctx.roundRect(-167, -48, 334, 100, 22); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    plotSign(`${k.icon} BREWERY PLOT`, 40, 19); // Survey stakes, not billboards
  } else {
    if (ready || lit) {
      const gr = ctx.createRadialGradient(0, -90, 6, 0, -90, 270);
      gr.addColorStop(0, ready ? 'rgba(255,224,170,0.5)' : 'rgba(255,224,170,0.3)');
      gr.addColorStop(1, 'rgba(255,224,170,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, -90, 270, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(24,20,30,0.28)';
    ctx.beginPath(); ctx.ellipse(10, 52, 150, 15, 0, 0, Math.PI * 2); ctx.fill();
    // The copper kettle behind the vats, chimney steaming.
    ctx.fillStyle = '#b56a32';
    ctx.beginPath(); ctx.roundRect(96, -128, 74, 96, 26); ctx.fill();
    ctx.strokeStyle = 'rgba(90,48,20,0.65)'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.fillStyle = '#d98a4a';
    ctx.beginPath(); ctx.ellipse(133, -128, 37, 13, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#8a4f24'; ctx.fillRect(126, -186, 14, 48);
    ctx.fillStyle = k.color; ctx.globalAlpha = 0.85;
    ctx.beginPath(); ctx.arc(133, -84, 15, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
    ctx.strokeStyle = '#fbf3e2'; ctx.lineWidth = 2; ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const ph = (time * 0.32 + i * 0.33 + (k.x % 7) * 0.05) % 1;
      ctx.fillStyle = 'rgba(251,243,226,0.55)'; ctx.globalAlpha = 0.55 * (1 - ph);
      ctx.beginPath(); ctx.arc(133 + Math.sin(ph * 7 + i) * 7, -192 - ph * 52, 4 + ph * 9, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    // Three fermenting vats: staved barrels, foam climbing with
    // the ferment, bubbles breaking the surface.
    for (let i = 0; i < 3; i++) {
      const vx = -138 + i * 84;
      ctx.fillStyle = '#8a5f36';
      ctx.beginPath();
      ctx.moveTo(vx - 32, 48); ctx.quadraticCurveTo(vx - 40, -28, vx - 30, -92);
      ctx.lineTo(vx + 30, -92); ctx.quadraticCurveTo(vx + 40, -28, vx + 32, 48);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(70,44,26,0.6)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = 'rgba(70,44,26,0.45)'; ctx.lineWidth = 1.6;
      for (const sx of [-18, 0, 18]) {
        ctx.beginPath(); ctx.moveTo(vx + sx, -90);
        ctx.quadraticCurveTo(vx + sx * 1.25, -24, vx + sx, 46); ctx.stroke();
      }
      ctx.strokeStyle = '#4a3421'; ctx.lineWidth = 4.4;
      for (const hy of [-72, -24, 30]) {
        ctx.beginPath(); ctx.moveTo(vx - 35, hy);
        ctx.quadraticCurveTo(vx, hy + 7, vx + 35, hy); ctx.stroke();
      }
      // The brew surface and its foam cap, taller as it ferments.
      ctx.fillStyle = k.color;
      ctx.beginPath(); ctx.ellipse(vx, -92, 30, 9, 0, 0, Math.PI * 2); ctx.fill();
      const foamH = 3 + f * 15;
      ctx.fillStyle = '#fff6e0';
      for (let b = 0; b < 6; b++) {
        const bx2 = vx - 22 + b * 9, bob2 = Math.sin(time * 2.6 + b * 1.7 + i * 2.3) * 1.8;
        ctx.beginPath(); ctx.arc(bx2, -94 - foamH * (0.4 + 0.6 * Math.abs(Math.sin(b * 2.1))) + bob2, 5.6, 0, Math.PI * 2); ctx.fill();
      }
      // Bubbles rising past the rim.
      for (let b = 0; b < 3; b++) {
        const ph = (time * 0.5 + b * 0.34 + i * 0.21) % 1;
        ctx.fillStyle = 'rgba(255,246,224,0.8)'; ctx.globalAlpha = 0.75 * (1 - ph);
        ctx.beginPath(); ctx.arc(vx - 14 + b * 14 + Math.sin(ph * 9 + b) * 3, -104 - foamH - ph * 36, 2.4 + ph * 2.6, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
    ctx.font = '20px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(k.icon, -54, -168);
    // Finished barrel stack grows with the ferment.
    const rows = 1 + Math.round(f * 3);
    for (let r = 0; r < rows; r++) {
      const py = 40 - r * 24, px = 150 + (r % 2) * 8;
      ctx.fillStyle = '#9a6c3c';
      ctx.beginPath(); ctx.roundRect(px - 20, py - 13, 40, 26, 9); ctx.fill();
      ctx.strokeStyle = 'rgba(70,44,26,0.65)'; ctx.lineWidth = 1.8; ctx.stroke();
      ctx.strokeStyle = '#4a3421'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(px - 12, py - 13); ctx.lineTo(px - 12, py + 13); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(px + 12, py - 13); ctx.lineTo(px + 12, py + 13); ctx.stroke();
      ctx.fillStyle = k.color;
      ctx.beginPath(); ctx.arc(px, py, 5, 0, Math.PI * 2); ctx.fill();
    }
    if (ready) {
      ctx.font = '18px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('🍺', 154, 40 - rows * 24 - 14 + Math.sin(time * 3) * 3);
    }
    // The brewer at the middle vat, paddle circling the mash.
    const stir = Math.sin(time * 2.2 + k.x * 0.01) * 9;
    const bob = Math.abs(Math.sin(time * 2.2 + k.x * 0.01)) * 3;
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.roundRect(6, 2 - bob, 18, 46, 7); ctx.fill();
    ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.arc(15, -8 - bob, 8.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.arc(15, -12 - bob, 9.2, Math.PI, 0); ctx.fill();
    ctx.fillRect(6, -14 - bob, 18, 5);
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 4.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(22, 10 - bob); ctx.lineTo(-30 + stir, -66); ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.fillStyle = '#8a5f36';
    ctx.beginPath(); ctx.ellipse(-30 + stir, -62, 9, 5, 0.5, 0, Math.PI * 2); ctx.fill();
  }
  const label = !built ? `${k.icon} ${k.name} — plot`
    : ready ? `${k.icon} BARREL READY · ${k.name}`
    : `${k.icon} ${k.name} · ferment ${Math.floor(f * 100)}%`;
  ctx.font = '800 13px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, -191.5); // Quiet Labels
  ctx.fillStyle = 'rgba(24,18,16,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -204, lw, 25, 8); ctx.fill();
  ctx.fillStyle = ready ? '#ffd23c' : '#ffe9c8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -191); ctx.globalAlpha = 1;
  ctx.restore();
}

// Bathhouses of the Vale: civilization learns to rest. Six
// bathhouses heat six steaming waters — Grove Heartsteam,
// Pinewood Cedarsteam, Starfall Starsteam, Crystal Crystalsteam,
// Harbor Brinesteam and Amber Sunsteam. A raised bathhouse is
// alive: two stone-rimmed pools steam under their lanterns, a
// bamboo spout pours without pause, bathers bob chin-deep while
// towels dry on the rack — faster with aqueduct water to fill
// the pools, kiln brick to hold the heat and glass tile to glaze
// the rim, faster still in winter when the whole vale comes
// shivering, and a full house opened then pays the winter
// premium. E stokes the boiler to hurry the heating, and opening
// the baths lets the bearer soak too. And every bathhouse you
// raise mends the bearer himself: warm water in the bones, and
// your hearts knit back together on the road, faster with every
// bathhouse standing. Bath-keeper families settle by the pools,
// all six make you Master of the Baths, and both maps pin every
// bathhouse in its steam colour.
const BATHHOUSES = [
  { id: 'grove-bath',   name: 'Grove Heartsteam Baths',   water: 'Heartsteam',  icon: '🌳', x: 2100, y: 1480, coins: 95,  cost: { timber: 4 },            color: '#86b83c' },
  { id: 'pine-bath',    name: 'Pinewood Cedarsteam Baths', water: 'Cedarsteam',   icon: '🌲', x: 1300, y: 260,  coins: 100, cost: { timber: 5 },            color: '#3f8a6a' },
  { id: 'star-bath',    name: 'Starfall Starsteam Baths',  water: 'Starsteam',    icon: '⭐', x: 3820, y: 520,  coins: 170, cost: { timber: 4, iron: 2 },   color: '#8a7ae0' },
  { id: 'crystal-bath', name: 'Crystal Crystalsteam Baths', water: 'Crystalsteam', icon: '💎', x: 3320, y: 1740, coins: 185, cost: { timber: 4, crystal: 3 }, color: '#3fb8c9' },
  { id: 'harbor-bath',  name: 'Harbor Brinesteam Baths',   water: 'Brinesteam',   icon: '⚓', x: 4140, y: 2100, coins: 150, cost: { timber: 4 },            color: '#2e7ea8' },
  { id: 'amber-bath',   name: 'Amber Sunsteam Baths',      water: 'Sunsteam',     icon: '☀️', x: 2320, y: 2920, coins: 145, cost: { timber: 4, wheat: 2 },  color: '#e0a83c' },
];
state.bathDefs = BATHHOUSES; // HUD ledger + both maps' pins
const bathBuilt = (k) => state.bath.built.includes(k.id);
// Aqueduct water fills the pools, kiln brick holds the heat and
// glass tile glazes the rim; winter sends the whole vale shivering.
function bathBoost() {
  return (1 + state.aqua.built.length * 0.05 + state.kiln.built.length * 0.04 + state.glass.built.length * 0.04)
    * (seasonOf(state.day).id === 'winter' ? 1.3 : 1);
}
function bathLabel(k) {
  const K = state.bath;
  if (!bathBuilt(k))
    return `E — raise ${k.name} ${k.icon} (${costText(k.cost, k.coins)} · ${k.water}, hearts mend on the road)`;
  const f = K.heat[k.id] || 0;
  if (f >= 1) return `E — open the baths ♨️ at ${k.name} (soaks ${K.soaks} · bathhouses ${K.built.length}/6${seasonOf(state.day).id === 'winter' ? ' · winter premium!' : ''})`;
  const cd = Math.ceil(K.stokeAt - state.elapsed);
  return cd > 0
    ? `${k.icon} ${k.name} · heating ${Math.floor(f * 100)}% · next stoke in ${cd}s`
    : `E — stoke the boiler at ${k.name} ♨️ (hurry the heating · ${Math.floor(f * 100)}%)`;
}
function interactBath(k) {
  const K = state.bath, p = state.player;
  if (!bathBuilt(k)) {
    if (!canAfford(k.cost, k.coins)) {
      toast(`${k.icon} ${k.name} needs ${costText(k.cost, k.coins)} — gather, then ring the first pool with stone for ${k.water}.`, 4);
      sfx('pop'); return;
    }
    payCost(k.cost, k.coins);
    K.built.push(k.id); K.heat[k.id] = 0.25;
    burst(k.x, k.y - 140, k.color, 48, 210);
    state.festival.morale = clamp(state.festival.morale + 3, 0, 100);
    sfx('quest'); sfx('bell'); gainXp(20, 'bath');
    toast(`${k.icon} ${k.name} is steaming (${K.built.length}/6)! Pools filling, ${k.water} warming — morale +3, and your hearts already mend on the road.`, 5.5);
    achieve('bath-first', 'First Steam');
    if (K.built.length >= 6) {
      p.coins += 240; p.earned += 240;
      for (const q of BATHHOUSES) launchFirework(q.x, q.y - 360);
      toast('♨️✦ ALL SIX BATHHOUSES STEAMING — heartsteam, cedarsteam, starsteam, crystalsteam, brinesteam and sunsteam: the whole vale soaks warm tonight. You are Master of the Baths. +240 coins.', 6.5);
      achieve('bath-all', 'Master of the Baths');
    }
    return;
  }
  if ((K.heat[k.id] || 0) >= 1) {
    const winter = seasonOf(state.day).id === 'winter';
    const pay = Math.round((18 + K.built.length * 4 + state.festival.morale / 5) * (winter ? 1.4 : 1));
    K.heat[k.id] = 0.12; K.soaks++; K.collects++;
    p.coins += pay; p.earned += pay; K.earned += pay;
    p.hp = Math.min(p.maxHp, p.hp + 2);
    state.festival.morale = clamp(state.festival.morale + 2, 0, 100);
    burst(k.x, k.y - 160, k.color, 44, 200);
    sfx('coin'); sfx('bell'); gainXp(10, 'bath-open');
    toast(`${k.icon} Full house at ${k.name}: +${pay} coins${winter ? ' (winter premium!)' : ''}, morale +2, and you soak too — hearts mended · soaks ${K.soaks}.`, 5);
    if (K.collects >= 10) achieve('bath-open-10', 'Ten Full Houses');
    return;
  }
  if (state.elapsed < K.stokeAt) {
    toast(`${k.icon} The pools are still heating — ${Math.floor((K.heat[k.id] || 0) * 100)}%. Aqueduct water, kiln brick, glass tile and winter cold feed the steam.`, 4);
    sfx('pop'); return;
  }
  K.stokeAt = state.elapsed + 14; K.stoked++;
  K.heat[k.id] = Math.min(1, (K.heat[k.id] || 0) + 0.18);
  burst(k.x, k.y - 110, k.color, 30, 160);
  sfx('pop'); gainXp(4, 'bath-stoke');
  toast(`♨️ Boiler stoked at ${k.name}: ${k.water} steaming higher — ${Math.floor(K.heat[k.id] * 100)}%.`, 4.5);
}
function updateBathhouses(dt) {
  if (shot) return; // screenshot poses hold still
  const K = state.bath, p = state.player;
  if (!K.built.length) return;
  // Warm water in the bones: hearts knit back on the road, one
  // heart every 75 seconds divided by the bathhouses standing.
  if (p.hp < p.maxHp) {
    K.mendT += dt;
    if (K.mendT >= 75 / state.bath.built.length) {
      K.mendT = 0; p.hp = Math.min(p.maxHp, p.hp + 1);
      toast('♨️ Warm water in the bones — a heart mends.', 2.2);
    }
  } else K.mendT = 0;
  const boost = bathBoost();
  for (const k of BATHHOUSES) {
    if (!bathBuilt(k)) continue;
    const f = K.heat[k.id] || 0;
    if (f >= 1) continue;
    K.heat[k.id] = Math.min(1, f + dt / 46 * (0.8 + state.festival.morale / 250) * boost);
    if (K.heat[k.id] >= 1 && dist(p.x, p.y, k.x, k.y) < 1100)
      toast(`${k.icon} The ${k.water} pools are steaming at ${k.name} — E to open the baths${seasonOf(state.day).id === 'winter' ? ' at the winter premium' : ''}!`, 3.4);
  }
}
function drawBath(k, time, lit) {
  const built = bathBuilt(k);
  const f = state.bath.heat[k.id] || 0;
  const ready = built && f >= 1;
  ctx.save(); ctx.translate(k.x, k.y);
  // Long shadow and the bath yard, spilled in the steam's colour.
  ctx.fillStyle = 'rgba(24,20,30,0.30)';
  ctx.beginPath(); ctx.ellipse(52, 58, 205, 34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = built ? 'rgba(226,238,232,0.55)' : 'rgba(226,238,232,0.32)';
  ctx.beginPath(); ctx.roundRect(-190, -60, 380, 124, 30); ctx.fill();
  ctx.strokeStyle = k.color; ctx.globalAlpha = built ? 0.85 : 0.45; ctx.lineWidth = 3.4; ctx.stroke();
  ctx.globalAlpha = 1;
  // Firewood stacked for the boiler, plot or bathhouse.
  for (let i = 0; i < 3; i++) {
    const bx = -164 + i * 30;
    ctx.fillStyle = '#8a5f36'; ctx.globalAlpha = 0.95;
    ctx.beginPath(); ctx.roundRect(bx - 13, 30, 26, 13, 6); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#d9b96a';
    ctx.beginPath(); ctx.ellipse(bx + 13, 36, 4.5, 6, 0, 0, Math.PI * 2); ctx.fill();
  }
  if (!built) {
    ctx.strokeStyle = k.color; ctx.globalAlpha = 0.65; ctx.lineWidth = 2.6; ctx.setLineDash([9, 7]);
    ctx.beginPath(); ctx.roundRect(-167, -48, 334, 100, 22); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    // Ring of pool stones waiting for the first water.
    ctx.strokeStyle = 'rgba(110,104,96,0.85)'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.ellipse(0, -6, 96, 30, 0, 0, Math.PI * 2); ctx.stroke();
    plotSign(`${k.icon} BATH PLOT`, 40, 19); // Survey stakes, not billboards
  } else {
    if (ready || lit) {
      const gr = ctx.createRadialGradient(0, -90, 6, 0, -90, 270);
      gr.addColorStop(0, ready ? 'rgba(255,224,170,0.5)' : 'rgba(255,224,170,0.3)');
      gr.addColorStop(1, 'rgba(255,224,170,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, -90, 270, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(24,20,30,0.28)';
    ctx.beginPath(); ctx.ellipse(10, 52, 150, 15, 0, 0, Math.PI * 2); ctx.fill();
    // The boiler house behind the pools, chimney steaming.
    ctx.fillStyle = '#9a6c4c';
    ctx.beginPath(); ctx.roundRect(104, -118, 66, 84, 10); ctx.fill();
    ctx.strokeStyle = 'rgba(90,58,32,0.65)'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.fillStyle = k.color;
    ctx.beginPath();
    ctx.moveTo(96, -118); ctx.lineTo(137, -152); ctx.lineTo(178, -118); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#6e4a2c'; ctx.fillRect(156, -176, 13, 42);
    ctx.fillStyle = '#ffb35c';
    ctx.beginPath(); ctx.arc(137, -78, 13, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fbf3e2'; ctx.lineWidth = 2; ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const ph = (time * 0.3 + i * 0.33 + (k.x % 7) * 0.05) % 1;
      ctx.fillStyle = 'rgba(251,243,226,0.55)'; ctx.globalAlpha = 0.55 * (1 - ph);
      ctx.beginPath(); ctx.arc(162 + Math.sin(ph * 7 + i) * 7, -182 - ph * 52, 4 + ph * 9, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    // Two stone-rimmed pools: the great pool and the quiet pool,
    // water brightening as the heat climbs.
    const pools = [{ x: -52, y: 6, rx: 108, ry: 36 }, { x: 96, y: 26, rx: 58, ry: 22 }];
    for (const [pi, pool] of pools.entries()) {
      ctx.fillStyle = '#8d8578';
      ctx.beginPath(); ctx.ellipse(pool.x, pool.y + 5, pool.rx + 9, pool.ry + 8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(84,78,68,0.7)'; ctx.lineWidth = 2; ctx.stroke();
      // Rim stones, one by one.
      ctx.fillStyle = '#a89e8c';
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        ctx.beginPath();
        ctx.ellipse(pool.x + Math.cos(a) * (pool.rx + 4), pool.y + 3 + Math.sin(a) * (pool.ry + 5), 10, 6, a, 0, Math.PI * 2);
        ctx.fill();
      }
      const wg = ctx.createRadialGradient(pool.x, pool.y - 6, 6, pool.x, pool.y, pool.rx);
      wg.addColorStop(0, '#c8f2ee');
      wg.addColorStop(0.65, k.color);
      wg.addColorStop(1, k.color);
      ctx.globalAlpha = 0.55 + f * 0.45;
      ctx.fillStyle = wg;
      ctx.beginPath(); ctx.ellipse(pool.x, pool.y, pool.rx, pool.ry, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
      // Ripples widening from the bamboo spout.
      ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 1.8;
      for (let i = 0; i < 3; i++) {
        const ph = (time * 0.45 + i * 0.33 + pi * 0.2) % 1;
        ctx.globalAlpha = 0.6 * (1 - ph);
        ctx.beginPath();
        ctx.ellipse(pool.x - pool.rx * 0.55, pool.y - 4, 8 + ph * pool.rx * 0.55, 3 + ph * pool.ry * 0.55, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      // Bathers chin-deep, bobbing in the steam.
      const heads = pi === 0 ? [-58, -6, 44] : [80, 116];
      for (const [hi, hx] of heads.entries()) {
        const bob = Math.sin(time * 1.7 + hi * 2.1 + pi * 3 + k.x * 0.01) * 2.4;
        ctx.fillStyle = '#f2c9a0';
        ctx.beginPath(); ctx.arc(pool.x + hx - (pi === 0 ? 0 : pool.x), pool.y - 8 + bob, 8.6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = ['#5a3a28', '#2e2a26', '#8a5a34'][hi % 3];
        ctx.beginPath(); ctx.arc(pool.x + hx - (pi === 0 ? 0 : pool.x), pool.y - 12 + bob, 9.2, Math.PI, 0); ctx.fill();
        // Towel folded on the head, bathhouse fashion.
        ctx.fillStyle = '#fbf3e2';
        ctx.beginPath(); ctx.roundRect(pool.x + hx - (pi === 0 ? 0 : pool.x) - 7, pool.y - 22 + bob, 14, 5.5, 2.5); ctx.fill();
      }
      // Steam curls climbing off the water, taller as it heats.
      for (let i = 0; i < 6; i++) {
        const ph = (time * 0.34 + i * 0.17 + pi * 0.31 + (k.x % 5) * 0.04) % 1;
        const sx = pool.x - pool.rx * 0.7 + (i / 5) * pool.rx * 1.4 + Math.sin(ph * 6 + i * 1.9) * 9;
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.globalAlpha = (0.34 + f * 0.52) * (1 - ph);
        ctx.beginPath(); ctx.arc(sx, pool.y - 16 - ph * (66 + f * 60), 8 + ph * 19, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    // Bamboo spout pouring into the great pool without pause.
    ctx.strokeStyle = '#7a9a4a'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-172, -52); ctx.lineTo(-112, -34); ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.strokeStyle = 'rgba(160,230,240,0.9)'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(-110, -32);
    ctx.quadraticCurveTo(-106, -12, -110, 2 + Math.sin(time * 9) * 1.6); ctx.stroke();
    // Lantern posts at the pool corners, lit after dusk.
    for (const lx of [-168, 168]) {
      ctx.fillStyle = '#6e4a2c'; ctx.fillRect(lx - 3, -64, 6, 104);
      ctx.fillStyle = lit || ready ? '#ffd98a' : '#f3e2c0';
      ctx.beginPath(); ctx.roundRect(lx - 10, -88, 20, 26, 7); ctx.fill();
      ctx.strokeStyle = k.color; ctx.lineWidth = 2.2; ctx.stroke();
      ctx.fillStyle = k.color; ctx.fillRect(lx - 12, -94, 24, 6);
    }
    // Towels drying on the rack by the quiet pool.
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(-178, -108); ctx.lineTo(-96, -108); ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const sway = Math.sin(time * 1.6 + i * 1.4) * 2.4;
      ctx.fillStyle = ['#fbf3e2', k.color, '#f6d9e8'][i];
      ctx.beginPath(); ctx.roundRect(-172 + i * 28 + sway * 0.4, -108, 21, 34 + sway, 3); ctx.fill();
      ctx.strokeStyle = 'rgba(110,74,44,0.4)'; ctx.lineWidth = 1.4; ctx.stroke();
    }
    ctx.font = '20px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(k.icon, -52, -128);
    if (ready) {
      ctx.font = '18px system-ui, sans-serif';
      ctx.fillText('♨️', -52, -158 + Math.sin(time * 3) * 3);
    }
    // The bath-keeper with a bucket, testing the water.
    const dip = Math.sin(time * 2 + k.x * 0.01) * 5;
    const bob2 = Math.abs(Math.sin(time * 2 + k.x * 0.01)) * 2.6;
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.roundRect(34, 6 - bob2, 18, 44, 7); ctx.fill();
    ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.arc(43, -4 - bob2, 8.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fbf3e2';
    ctx.beginPath(); ctx.roundRect(35, -16 - bob2, 16, 6, 3); ctx.fill();
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 4.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(50, 14 - bob2); ctx.lineTo(66, 26 + dip); ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.fillStyle = '#9a6c3c';
    ctx.beginPath(); ctx.roundRect(58, 24 + dip, 17, 15, 3); ctx.fill();
    ctx.strokeStyle = 'rgba(70,44,26,0.65)'; ctx.lineWidth = 1.6; ctx.stroke();
  }
  const label = !built ? `${k.icon} ${k.name} — plot`
    : ready ? `${k.icon} BATHS STEAMING · ${k.name}`
    : `${k.icon} ${k.name} · heating ${Math.floor(f * 100)}%`;
  ctx.font = '800 13px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, -191.5); // Quiet Labels
  ctx.fillStyle = 'rgba(24,18,16,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -204, lw, 25, 8); ctx.fill();
  ctx.fillStyle = ready ? '#ffd23c' : '#ffe9c8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -191); ctx.globalAlpha = 1;
  ctx.restore();
}

// Glasshouses of the Vale: civilization learns to grow through
// winter. Six glass domes raise six out-of-season crops — Ember
// Heartmelon, Pinewood Frostfern, Grove Fernlight, Crystal
// Prismfruit, Harbor Saltberry and Amber Sungrain. A raised
// glasshouse is alive: three soil rows sprout under the pane ribs,
// mist pipes breathe over the leaves, the gardener walks the rows
// with a watering can and crates wait by the door — faster with
// glassworks panes to glaze the dome, aqueduct mist to wet the
// rows and orchard seed stock to sow them, faster still in spring
// when the first greens fetch the spring premium. E mists the rows
// to hurry the growing, and harvesting a ripe dome pays coin,
// stocks the village granary and puts out-of-season greens in
// every pot: each glasshouse standing makes every cooked meal
// linger a quarter longer. Gardener families settle by the domes,
// all six make you Master of the Glasshouses, and both maps pin
// every glasshouse in its crop colour.
const GLASSHOUSES = [
  { id: 'ember-glasshouse',   name: 'Ember Heartmelon Glasshouse',   crop: 'Heartmelon', icon: '🍈', x: 300,  y: 1450, coins: 95,  cost: { timber: 4 },            color: '#e05a3c' },
  { id: 'pine-glasshouse',    name: 'Pinewood Frostfern Glasshouse', crop: 'Frostfern',  icon: '🌲', x: 750,  y: 300,  coins: 100, cost: { timber: 5 },            color: '#2e7d5b' },
  { id: 'grove-glasshouse',   name: 'Grove Fernlight Glasshouse',    crop: 'Fernlight',  icon: '🌿', x: 2400, y: 1050, coins: 120, cost: { timber: 4, wheat: 2 },  color: '#6ab83c' },
  { id: 'crystal-glasshouse', name: 'Crystal Prismfruit Glasshouse', crop: 'Prismfruit', icon: '💎', x: 2850, y: 1550, coins: 185, cost: { timber: 4, crystal: 3 }, color: '#35b5a8' },
  { id: 'harbor-glasshouse',  name: 'Harbor Saltberry Glasshouse',   crop: 'Saltberry',  icon: '⚓', x: 4000, y: 2300, coins: 150, cost: { timber: 4 },            color: '#2a9db8' },
  { id: 'amber-glasshouse',   name: 'Amber Sungrain Glasshouse',     crop: 'Sungrain',   icon: '☀️', x: 850,  y: 2550, coins: 145, cost: { timber: 4, wheat: 2 },  color: '#d99a2e' },
];
state.glasshouseDefs = GLASSHOUSES; // HUD ledger + both maps' pins
const glasshouseBuilt = (k) => state.glasshouse.built.includes(k.id);
// Glassworks panes glaze the dome, aqueduct mist wets the rows and
// orchard seed stock sows them; spring hurries every sprout.
function glasshouseBoost() {
  return (1 + state.glass.built.length * 0.05 + state.aqua.built.length * 0.04 + state.orchard.planted.length * 0.04)
    * (seasonOf(state.day).id === 'spring' ? 1.3 : 1);
}
function glasshouseLabel(k) {
  const K = state.glasshouse;
  if (!glasshouseBuilt(k))
    return `E — raise ${k.name} ${k.icon} (${costText(k.cost, k.coins)} · ${k.crop} out of season, meals linger longer)`;
  const f = K.grow[k.id] || 0;
  if (f >= 1) return `E — harvest the ${k.crop} 🌱 at ${k.name} (crates ${K.crates} · glasshouses ${K.built.length}/6${seasonOf(state.day).id === 'spring' ? ' · spring premium!' : ''})`;
  const cd = Math.ceil(K.mistAt - state.elapsed);
  return cd > 0
    ? `${k.icon} ${k.name} · growing ${Math.floor(f * 100)}% · next misting in ${cd}s`
    : `E — mist the rows at ${k.name} 🌱 (hurry the growing · ${Math.floor(f * 100)}%)`;
}
function interactGlasshouse(k) {
  const K = state.glasshouse, p = state.player;
  if (!glasshouseBuilt(k)) {
    if (!canAfford(k.cost, k.coins)) {
      toast(`${k.icon} ${k.name} needs ${costText(k.cost, k.coins)} — gather, then glaze the first dome for ${k.crop}.`, 4);
      sfx('pop'); return;
    }
    payCost(k.cost, k.coins);
    K.built.push(k.id); K.grow[k.id] = 0.25;
    burst(k.x, k.y - 140, k.color, 48, 210);
    state.festival.morale = clamp(state.festival.morale + 3, 0, 100);
    sfx('quest'); sfx('bell'); gainXp(20, 'glasshouse');
    toast(`${k.icon} ${k.name} is glazed (${K.built.length}/6)! Rows sown, ${k.crop} sprouting — morale +3, and every cooked meal already lingers longer.`, 5.5);
    achieve('glasshouse-first', 'First Sprout Under Glass');
    if (K.built.length >= 6) {
      p.coins += 240; p.earned += 240;
      for (const q of GLASSHOUSES) launchFirework(q.x, q.y - 360);
      toast('🌱✦ ALL SIX GLASSHOUSES GROWING — heartmelon, frostfern, fernlight, prismfruit, saltberry and sungrain: the vale eats out of season tonight. You are Master of the Glasshouses. +240 coins.', 6.5);
      achieve('glasshouse-all', 'Master of the Glasshouses');
    }
    return;
  }
  if ((K.grow[k.id] || 0) >= 1) {
    const spring = seasonOf(state.day).id === 'spring';
    const pay = Math.round((18 + K.built.length * 4 + state.festival.morale / 5) * (spring ? 1.4 : 1));
    K.grow[k.id] = 0.12; K.crates++; K.collects++;
    p.coins += pay; p.earned += pay; K.earned += pay;
    state.village.stock.wheat = (state.village.stock.wheat || 0) + 1;
    state.festival.morale = clamp(state.festival.morale + 2, 0, 100);
    burst(k.x, k.y - 160, k.color, 44, 200);
    sfx('coin'); sfx('bell'); gainXp(10, 'glasshouse-harvest');
    toast(`${k.icon} Ripe ${k.crop} crated at ${k.name}: +${pay} coins${spring ? ' (spring premium!)' : ''}, morale +2, +1 wheat to the granary · crates ${K.crates}.`, 5);
    if (K.collects >= 10) achieve('glasshouse-harvest-10', 'Ten Ripe Domes');
    return;
  }
  if (state.elapsed < K.mistAt) {
    toast(`${k.icon} The rows are still growing — ${Math.floor((K.grow[k.id] || 0) * 100)}%. Glass panes, aqueduct mist, orchard seed and spring sun feed the sprouts.`, 4);
    sfx('pop'); return;
  }
  K.mistAt = state.elapsed + 14; K.misted++;
  K.grow[k.id] = Math.min(1, (K.grow[k.id] || 0) + 0.18);
  burst(k.x, k.y - 110, k.color, 30, 160);
  sfx('pop'); gainXp(4, 'glasshouse-mist');
  toast(`🌱 Rows misted at ${k.name}: ${k.crop} reaching for the panes — ${Math.floor(K.grow[k.id] * 100)}%.`, 4.5);
}
function updateGlasshouses(dt) {
  if (shot) return; // screenshot poses hold still
  const K = state.glasshouse, p = state.player;
  if (!K.built.length) return;
  const boost = glasshouseBoost();
  for (const k of GLASSHOUSES) {
    if (!glasshouseBuilt(k)) continue;
    const f = K.grow[k.id] || 0;
    if (f >= 1) continue;
    K.grow[k.id] = Math.min(1, f + dt / 46 * (0.8 + state.festival.morale / 250) * boost);
    if (K.grow[k.id] >= 1 && dist(p.x, p.y, k.x, k.y) < 1100)
      toast(`${k.icon} The ${k.crop} is ripe at ${k.name} — E to harvest${seasonOf(state.day).id === 'spring' ? ' at the spring premium' : ''}!`, 3.4);
  }
}
function drawGlasshouse(k, time, lit) {
  const built = glasshouseBuilt(k);
  const f = state.glasshouse.grow[k.id] || 0;
  const ready = built && f >= 1;
  ctx.save(); ctx.translate(k.x, k.y);
  // Long shadow and the glasshouse yard, spilled in the crop's colour.
  ctx.fillStyle = 'rgba(24,20,30,0.30)';
  ctx.beginPath(); ctx.ellipse(52, 58, 205, 34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = built ? 'rgba(232,244,220,0.55)' : 'rgba(232,244,220,0.32)';
  ctx.beginPath(); ctx.roundRect(-190, -60, 380, 124, 30); ctx.fill();
  ctx.strokeStyle = k.color; ctx.globalAlpha = built ? 0.85 : 0.45; ctx.lineWidth = 3.4; ctx.stroke();
  ctx.globalAlpha = 1;
  // Seed sacks stacked for the sowing, plot or glasshouse.
  for (let i = 0; i < 3; i++) {
    const bx = -164 + i * 30;
    ctx.fillStyle = '#c9a86a'; ctx.globalAlpha = 0.95;
    ctx.beginPath(); ctx.roundRect(bx - 12, 32, 24, 16, 7); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.arc(bx, 38, 3.6, 0, Math.PI * 2); ctx.fill();
  }
  if (!built) {
    ctx.strokeStyle = k.color; ctx.globalAlpha = 0.65; ctx.lineWidth = 2.6; ctx.setLineDash([9, 7]);
    ctx.beginPath(); ctx.roundRect(-167, -48, 334, 100, 22); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    // Three sown rows waiting for their dome.
    for (let r = 0; r < 3; r++) {
      ctx.fillStyle = 'rgba(110,74,44,0.8)';
      ctx.beginPath(); ctx.roundRect(-120, -34 + r * 26, 240, 13, 6); ctx.fill();
      ctx.fillStyle = '#7ab84a';
      for (let i = 0; i < 9; i++) {
        const sx = -104 + i * 26, sway = Math.sin(time * 2 + i + r * 2) * 1.6;
        ctx.beginPath(); ctx.ellipse(sx + sway, -40 + r * 26, 4.5, 7, sway * 0.12, 0, Math.PI * 2); ctx.fill();
      }
    }
    plotSign(`${k.icon} GLASSHOUSE PLOT`, 40, 19); // Survey stakes, not billboards
  } else {
    if (ready || lit) {
      const gr = ctx.createRadialGradient(0, -80, 6, 0, -80, 270);
      gr.addColorStop(0, ready ? 'rgba(255,224,170,0.5)' : 'rgba(255,224,170,0.3)');
      gr.addColorStop(1, 'rgba(255,224,170,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, -80, 270, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(24,20,30,0.28)';
    ctx.beginPath(); ctx.ellipse(10, 52, 155, 15, 0, 0, Math.PI * 2); ctx.fill();
    // Three soil rows under the dome: sprouts climb with the growing,
    // crop fruit colours in as the dome ripens.
    for (let r = 0; r < 3; r++) {
      const ry = -18 + r * 26, rw = 240 - r * 18;
      ctx.fillStyle = '#6e4a2c';
      ctx.beginPath(); ctx.roundRect(-rw / 2, ry, rw, 15, 7); ctx.fill();
      ctx.fillStyle = 'rgba(251,243,226,0.25)';
      ctx.beginPath(); ctx.roundRect(-rw / 2 + 6, ry + 2, rw - 12, 4, 2); ctx.fill();
      for (let i = 0; i < 8; i++) {
        const sx = -rw / 2 + 18 + i * ((rw - 36) / 7);
        const sway = Math.sin(time * 1.9 + i * 1.3 + r * 2.2 + k.x * 0.01) * 2;
        const hgt = 9 + f * 26;
        ctx.strokeStyle = '#4a8a34'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(sx, ry + 3);
        ctx.quadraticCurveTo(sx + sway * 0.5, ry - hgt * 0.6, sx + sway, ry - hgt); ctx.stroke();
        ctx.lineCap = 'butt';
        ctx.fillStyle = '#6ab83c';
        ctx.beginPath(); ctx.ellipse(sx + sway - 6, ry - hgt * 0.72, 7, 4, -0.6, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(sx + sway + 6, ry - hgt * 0.86, 7, 4, 0.6, 0, Math.PI * 2); ctx.fill();
        if (f > 0.55) {
          ctx.fillStyle = k.color; ctx.globalAlpha = 0.45 + f * 0.55;
          ctx.beginPath(); ctx.arc(sx + sway, ry - hgt - 3, 3 + f * 3.4, 0, Math.PI * 2); ctx.fill();
          ctx.globalAlpha = 1;
        }
      }
    }
    // The glass dome itself: translucent panes, ribs fanning from the
    // finial, two pane bands — the crop glows through the glass.
    const dome = ctx.createLinearGradient(0, -158, 0, 44);
    dome.addColorStop(0, 'rgba(200,240,248,0.58)');
    dome.addColorStop(0.6, 'rgba(190,236,220,0.34)');
    dome.addColorStop(1, 'rgba(190,236,220,0.18)');
    ctx.fillStyle = dome;
    ctx.beginPath(); ctx.ellipse(0, 44, 152, 202, 0, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(240,252,250,0.95)'; ctx.lineWidth = 4.2; ctx.stroke();
    ctx.strokeStyle = k.color; ctx.globalAlpha = 0.9; ctx.lineWidth = 3.6;
    for (const t of [-0.92, -0.55, 0, 0.55, 0.92]) {
      ctx.beginPath();
      ctx.moveTo(t * 152, 44);
      ctx.quadraticCurveTo(t * 128, -110, 0, -158);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // Sun streak raking down the glass.
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 9; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-88, -118); ctx.quadraticCurveTo(-118, -60, -128, -6); ctx.stroke();
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(-58, -140); ctx.quadraticCurveTo(-84, -92, -94, -44); ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.strokeStyle = 'rgba(240,252,250,0.75)'; ctx.lineWidth = 3;
    for (const [by, brx] of [[-96, 118], [-38, 145]]) {
      ctx.beginPath(); ctx.ellipse(0, by + 62, brx, 30, 0, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
    }
    // Finial lantern crowning the dome, lit after dusk or when ripe.
    ctx.fillStyle = '#6e4a2c'; ctx.fillRect(-2.5, -176, 5, 20);
    ctx.fillStyle = lit || ready ? '#ffd98a' : '#f3e2c0';
    ctx.beginPath(); ctx.roundRect(-11, -198, 22, 26, 8); ctx.fill();
    ctx.strokeStyle = k.color; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.fillStyle = k.color; ctx.fillRect(-13, -204, 26, 6);
    // Mist pipes breathing over the rows, droplets drifting down.
    ctx.strokeStyle = '#7a9a8a'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-138, -64); ctx.lineTo(138, -64); ctx.stroke();
    ctx.lineCap = 'butt';
    for (let i = 0; i < 7; i++) {
      const mx = -114 + i * 38;
      const ph = (time * 0.8 + i * 0.19 + (k.x % 5) * 0.07) % 1;
      ctx.fillStyle = 'rgba(190,235,250,0.85)';
      ctx.globalAlpha = 0.75 * (1 - ph);
      ctx.beginPath(); ctx.arc(mx + Math.sin(ph * 5 + i) * 4, -58 + ph * 52, 2.6 + ph * 3, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    // Crates stacked by the door, ready for the harvest.
    for (let i = 0; i < 3; i++) {
      const cx = 122 + (i % 2) * 30, cy = 30 - Math.floor(i / 2) * 24;
      ctx.fillStyle = '#9a6c3c';
      ctx.beginPath(); ctx.roundRect(cx, cy, 27, 21, 3); ctx.fill();
      ctx.strokeStyle = 'rgba(70,44,26,0.65)'; ctx.lineWidth = 1.8; ctx.stroke();
      ctx.fillStyle = k.color;
      ctx.beginPath(); ctx.arc(cx + 13, cy + 8, 4.4, 0, Math.PI * 2); ctx.fill();
    }
    // Lantern posts at the yard corners, lit after dusk.
    for (const lx of [-168, 168]) {
      ctx.fillStyle = '#6e4a2c'; ctx.fillRect(lx - 3, -64, 6, 104);
      ctx.fillStyle = lit || ready ? '#ffd98a' : '#f3e2c0';
      ctx.beginPath(); ctx.roundRect(lx - 10, -88, 20, 26, 7); ctx.fill();
      ctx.strokeStyle = k.color; ctx.lineWidth = 2.2; ctx.stroke();
      ctx.fillStyle = k.color; ctx.fillRect(lx - 12, -94, 24, 6);
    }
    ctx.font = '20px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(k.icon, 0, -228);
    if (ready) {
      ctx.font = '18px system-ui, sans-serif';
      ctx.fillText('🌱', 0, -258 + Math.sin(time * 3) * 3);
    }
    // The gardener walking the rows with a watering can.
    const dip = Math.sin(time * 2 + k.x * 0.01) * 5;
    const bob2 = Math.abs(Math.sin(time * 2 + k.x * 0.01)) * 2.6;
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.roundRect(-104, 8 - bob2, 18, 42, 7); ctx.fill();
    ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.arc(-95, -2 - bob2, 8.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8d9a8';
    ctx.beginPath(); ctx.ellipse(-95, -10 - bob2, 13, 4.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 4.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-88, 16 - bob2); ctx.lineTo(-72, 28 + dip); ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.fillStyle = '#5a8a9a';
    ctx.beginPath(); ctx.roundRect(-76, 26 + dip, 17, 14, 3); ctx.fill();
    ctx.strokeStyle = 'rgba(160,230,240,0.9)'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(-60, 30 + dip);
    ctx.quadraticCurveTo(-52, 38 + dip, -54, 46); ctx.stroke();
  }
  const label = !built ? `${k.icon} ${k.name} — plot`
    : ready ? `${k.icon} CROP RIPE · ${k.name}`
    : `${k.icon} ${k.name} · growing ${Math.floor(f * 100)}%`;
  ctx.font = '800 13px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, -291.5); // Quiet Labels
  ctx.fillStyle = 'rgba(24,18,16,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -304, lw, 25, 8); ctx.fill();
  ctx.fillStyle = ready ? '#ffd23c' : '#ffe9c8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -291); ctx.globalAlpha = 1;
  ctx.restore();
}

// Smokehouses of the Vale: civilization learns to keep the catch.
// Six smokehouses cure six fish — Ember Minnow, Pine Perch, Star
// Trout, Crystal Guppy, Harbor Herring and Amber Carp — over slow
// wood smoke: racks of fish darken as they cure, chimney smoke
// curls without pause and barrels wait by the door. Sawmill chips,
// fleet salt and kiln brick feed the cure, winter hurries it and a
// crate sold then pays the winter premium. E stokes the smoke to
// hurry the curing, and every smokehouse standing teaches the
// bearer the water: the fishing bite window widens per house.
// Smoker families settle by the racks, all six make you Master of
// the Smoke, and both maps pin every smokehouse in its fish colour.
const SMOKEHOUSES = [
  { id: 'ember-smoke',   name: 'Ember Minnow Smokehouse',   fish: 'Ember Minnow',   icon: '🔥', x: 550,  y: 1800, coins: 90,  cost: { timber: 4 },            color: '#e05a3c' },
  { id: 'pine-smoke',    name: 'Pinewood Perch Smokehouse', fish: 'Pine Perch',     icon: '🌲', x: 300,  y: 950,  coins: 95,  cost: { timber: 5 },            color: '#2e7d5b' },
  { id: 'star-smoke',    name: 'Starfall Trout Smokehouse', fish: 'Star Trout',     icon: '⭐', x: 1700, y: 300,  coins: 130, cost: { timber: 4, crystal: 2 }, color: '#7a6fd0' },
  { id: 'crystal-smoke', name: 'Crystal Guppy Smokehouse',  fish: 'Crystal Guppy',  icon: '💎', x: 3750, y: 300,  coins: 170, cost: { timber: 4, crystal: 3 }, color: '#35b5a8' },
  { id: 'harbor-smoke',  name: 'Harbor Herring Smokehouse', fish: 'Harbor Herring', icon: '⚓', x: 2900, y: 2300, coins: 140, cost: { timber: 4 },            color: '#2a9db8' },
  { id: 'amber-smoke',   name: 'Amber Carp Smokehouse',     fish: 'Amber Carp',     icon: '☀️', x: 1600, y: 2900, coins: 135, cost: { timber: 4, wheat: 2 },  color: '#d99a2e' },
];
state.smokeDefs = SMOKEHOUSES; // HUD ledger + both maps' pins
const smokeBuilt = (k) => state.smoke.built.includes(k.id);
// Sawmill chips, fleet salt and kiln brick feed the cure;
// winter cold hurries every rack.
function smokeBoost() {
  return (1 + state.saw.built.length * 0.05 + state.fleet.built.length * 0.04 + state.kiln.built.length * 0.04)
    * (seasonOf(state.day).id === 'winter' ? 1.3 : 1);
}
function smokeLabel(k) {
  const K = state.smoke;
  if (!smokeBuilt(k))
    return `E — raise ${k.name} ${k.icon} (${costText(k.cost, k.coins)} · ${k.fish} cured, wider fishing bite)`;
  const f = K.cure[k.id] || 0;
  if (f >= 1) return `E — sell the smoked ${k.fish} 🐟 at ${k.name} (crates ${K.crates} · smokehouses ${K.built.length}/6${seasonOf(state.day).id === 'winter' ? ' · winter premium!' : ''})`;
  const cd = Math.ceil(K.stokeAt - state.elapsed);
  return cd > 0
    ? `${k.icon} ${k.name} · curing ${Math.floor(f * 100)}% · next stoking in ${cd}s`
    : `E — stoke the smoke at ${k.name} 🐟 (hurry the cure · ${Math.floor(f * 100)}%)`;
}
function interactSmoke(k) {
  const K = state.smoke, p = state.player;
  if (!smokeBuilt(k)) {
    if (!canAfford(k.cost, k.coins)) {
      toast(`${k.icon} ${k.name} needs ${costText(k.cost, k.coins)} — gather, then light the first smoke for ${k.fish}.`, 4);
      sfx('pop'); return;
    }
    payCost(k.cost, k.coins);
    K.built.push(k.id); K.cure[k.id] = 0.25;
    burst(k.x, k.y - 140, k.color, 48, 210);
    state.festival.morale = clamp(state.festival.morale + 3, 0, 100);
    sfx('quest'); sfx('bell'); gainXp(20, 'smokehouse');
    toast(`${k.icon} ${k.name} is smoking (${K.built.length}/6)! Racks hung with ${k.fish} — morale +3, and your fishing bite already widens.`, 5.5);
    achieve('smoke-first', 'First Smoke on the Racks');
    if (K.built.length >= 6) {
      p.coins += 240; p.earned += 240;
      for (const q of SMOKEHOUSES) launchFirework(q.x, q.y - 360);
      toast('🐟✦ ALL SIX SMOKEHOUSES CURING — minnow, perch, trout, guppy, herring and carp: the vale keeps its catch through any winter. You are Master of the Smoke. +240 coins.', 6.5);
      achieve('smoke-all', 'Master of the Smoke');
    }
    return;
  }
  if ((K.cure[k.id] || 0) >= 1) {
    const winter = seasonOf(state.day).id === 'winter';
    const pay = Math.round((18 + K.built.length * 4 + state.festival.morale / 5) * (winter ? 1.4 : 1));
    K.cure[k.id] = 0.12; K.crates++; K.collects++;
    p.coins += pay; p.earned += pay; K.earned += pay; p.fish += 2;
    state.festival.morale = clamp(state.festival.morale + 2, 0, 100);
    burst(k.x, k.y - 160, k.color, 44, 200);
    sfx('coin'); sfx('bell'); gainXp(10, 'smokehouse-sell');
    toast(`${k.icon} Smoked ${k.fish} crated at ${k.name}: +${pay} coins${winter ? ' (winter premium!)' : ''}, morale +2, +2 fish for the road · crates ${K.crates}.`, 5);
    if (K.collects >= 10) achieve('smoke-sell-10', 'Ten Crates of Smoke');
    return;
  }
  if (state.elapsed < K.stokeAt) {
    toast(`${k.icon} The racks are still curing — ${Math.floor((K.cure[k.id] || 0) * 100)}%. Sawmill chips, fleet salt, kiln brick and winter cold feed the smoke.`, 4);
    sfx('pop'); return;
  }
  K.stokeAt = state.elapsed + 14; K.stoked++;
  K.cure[k.id] = Math.min(1, (K.cure[k.id] || 0) + 0.18);
  burst(k.x, k.y - 110, k.color, 30, 160);
  sfx('pop'); gainXp(4, 'smokehouse-stoke');
  toast(`🐟 Smoke stoked at ${k.name}: ${k.fish} darkening on the racks — ${Math.floor(K.cure[k.id] * 100)}%.`, 4.5);
}
function updateSmokehouses(dt) {
  if (shot) return; // screenshot poses hold still
  const K = state.smoke, p = state.player;
  if (!K.built.length) return;
  const boost = smokeBoost();
  for (const k of SMOKEHOUSES) {
    if (!smokeBuilt(k)) continue;
    const f = K.cure[k.id] || 0;
    if (f >= 1) continue;
    K.cure[k.id] = Math.min(1, f + dt / 46 * (0.8 + state.festival.morale / 250) * boost);
    if (K.cure[k.id] >= 1 && dist(p.x, p.y, k.x, k.y) < 1100)
      toast(`${k.icon} The ${k.fish} is cured at ${k.name} — E to sell${seasonOf(state.day).id === 'winter' ? ' at the winter premium' : ''}!`, 3.4);
  }
}
function drawSmoke(k, time, lit) {
  const built = smokeBuilt(k);
  const f = state.smoke.cure[k.id] || 0;
  const ready = built && f >= 1;
  ctx.save(); ctx.translate(k.x, k.y);
  ctx.fillStyle = 'rgba(24,20,30,0.30)';
  ctx.beginPath(); ctx.ellipse(52, 58, 205, 34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = built ? 'rgba(243,232,216,0.55)' : 'rgba(243,232,216,0.32)';
  ctx.beginPath(); ctx.roundRect(-190, -60, 380, 124, 30); ctx.fill();
  ctx.strokeStyle = k.color; ctx.globalAlpha = built ? 0.85 : 0.45; ctx.lineWidth = 3.4; ctx.stroke();
  ctx.globalAlpha = 1;
  // Salt sacks stacked for the cure, plot or smokehouse.
  for (let i = 0; i < 3; i++) {
    const bx = -164 + i * 30;
    ctx.fillStyle = '#e8e2d4'; ctx.globalAlpha = 0.95;
    ctx.beginPath(); ctx.roundRect(bx - 12, 32, 24, 16, 7); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.arc(bx, 38, 3.6, 0, Math.PI * 2); ctx.fill();
  }
  if (!built) {
    ctx.strokeStyle = k.color; ctx.globalAlpha = 0.65; ctx.lineWidth = 2.6; ctx.setLineDash([9, 7]);
    ctx.beginPath(); ctx.roundRect(-167, -48, 334, 100, 22); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    // Empty racks waiting for their smoke.
    for (let r = 0; r < 3; r++) {
      ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-120, -30 + r * 26); ctx.lineTo(120, -30 + r * 26); ctx.stroke();
      ctx.lineCap = 'butt';
    }
    plotSign(`${k.icon} SMOKEHOUSE PLOT`, 40, 19); // Survey stakes, not billboards
  } else {
    if (ready || lit) {
      const gr = ctx.createRadialGradient(0, -80, 6, 0, -80, 270);
      gr.addColorStop(0, ready ? 'rgba(255,224,170,0.5)' : 'rgba(255,224,170,0.3)');
      gr.addColorStop(1, 'rgba(255,224,170,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, -80, 270, 0, Math.PI * 2); ctx.fill();
    }
    // The smoke hut: plank walls, steep roof, tall chimney.
    ctx.fillStyle = 'rgba(24,20,30,0.28)';
    ctx.beginPath(); ctx.ellipse(10, 52, 155, 15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#8a5f3c';
    ctx.beginPath(); ctx.roundRect(-118, -92, 236, 136, 10); ctx.fill();
    ctx.strokeStyle = 'rgba(70,44,26,0.55)'; ctx.lineWidth = 2;
    for (let i = 1; i < 6; i++) { ctx.beginPath(); ctx.moveTo(-118 + i * 39, -92); ctx.lineTo(-118 + i * 39, 44); ctx.stroke(); }
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.moveTo(-138, -88); ctx.lineTo(0, -168); ctx.lineTo(138, -88); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath(); ctx.moveTo(-138, -88); ctx.lineTo(0, -168); ctx.lineTo(0, -88); ctx.closePath(); ctx.fill();
    // Chimney with smoke curls rising and drifting.
    ctx.fillStyle = '#6a4a34'; ctx.fillRect(64, -196, 30, 62);
    ctx.fillStyle = '#54402e'; ctx.fillRect(58, -204, 42, 12);
    for (let i = 0; i < 6; i++) {
      const ph = (time * 0.32 + i / 6 + (k.x % 7) * 0.05) % 1;
      ctx.fillStyle = 'rgba(226,222,216,0.85)';
      ctx.globalAlpha = 0.55 * (1 - ph);
      ctx.beginPath(); ctx.arc(79 + ph * 64 + Math.sin(ph * 7 + i) * 7, -212 - ph * 96, 9 + ph * 22, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    // Door glow and window.
    ctx.fillStyle = lit || ready ? '#ffd98a' : '#4a3424';
    ctx.beginPath(); ctx.roundRect(-26, -34, 52, 78, 8); ctx.fill();
    ctx.strokeStyle = '#54402e'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = lit ? '#ffe9b0' : '#bfe0ea';
    ctx.beginPath(); ctx.roundRect(-92, -62, 34, 34, 6); ctx.fill();
    ctx.strokeStyle = '#54402e'; ctx.lineWidth = 2.4; ctx.stroke();
    // Racks of fish either side: bodies darken as the cure deepens.
    for (const side of [-1, 1]) {
      const rx = side * 152;
      ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(rx - 34, 46); ctx.lineTo(rx - 34, -72); ctx.moveTo(rx + 34, 46); ctx.lineTo(rx + 34, -72);
      ctx.moveTo(rx - 40, -66); ctx.lineTo(rx + 40, -66); ctx.moveTo(rx - 40, -18); ctx.lineTo(rx + 40, -18); ctx.stroke();
      ctx.lineCap = 'butt';
      for (let r = 0; r < 2; r++) for (let i = 0; i < 3; i++) {
        const fx = rx - 24 + i * 24, fy = -52 + r * 48 + Math.sin(time * 1.7 + i + r * 2 + side) * 1.6;
        ctx.fillStyle = f > 0.66 ? '#8a5a34' : f > 0.33 ? '#b08a5a' : '#c9b8a0';
        ctx.beginPath(); ctx.ellipse(fx, fy, 7, 17, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(fx, fy - 16); ctx.lineTo(fx - 7, fy - 27); ctx.lineTo(fx + 7, fy - 27); ctx.closePath(); ctx.fill();
        ctx.fillStyle = k.color;
        ctx.beginPath(); ctx.arc(fx, fy + 8, 2.6, 0, Math.PI * 2); ctx.fill();
      }
    }
    // Barrels by the door, ready for the crate sale.
    for (let i = 0; i < 3; i++) {
      const bx = 96 + (i % 2) * 32, by = 22 - Math.floor(i / 2) * 26;
      ctx.fillStyle = '#9a6c3c';
      ctx.beginPath(); ctx.roundRect(bx, by, 28, 24, 8); ctx.fill();
      ctx.strokeStyle = 'rgba(70,44,26,0.65)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(bx, by + 7); ctx.lineTo(bx + 28, by + 7); ctx.moveTo(bx, by + 17); ctx.lineTo(bx + 28, by + 17); ctx.stroke();
    }
    // Lantern posts at the yard corners, lit after dusk.
    for (const lx of [-182, 182]) {
      ctx.fillStyle = '#6e4a2c'; ctx.fillRect(lx - 3, -64, 6, 104);
      ctx.fillStyle = lit || ready ? '#ffd98a' : '#f3e2c0';
      ctx.beginPath(); ctx.roundRect(lx - 10, -88, 20, 26, 7); ctx.fill();
      ctx.strokeStyle = k.color; ctx.lineWidth = 2.2; ctx.stroke();
      ctx.fillStyle = k.color; ctx.fillRect(lx - 12, -94, 24, 6);
    }
    ctx.font = '20px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(k.icon, 0, -196);
    if (ready) {
      ctx.font = '18px system-ui, sans-serif';
      ctx.fillText('🐟', 0, -226 + Math.sin(time * 3) * 3);
    }
    // The smoker tending the racks with a hook.
    const dip = Math.sin(time * 2 + k.x * 0.01) * 5;
    const bob2 = Math.abs(Math.sin(time * 2 + k.x * 0.01)) * 2.6;
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.roundRect(-104, 8 - bob2, 18, 42, 7); ctx.fill();
    ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.arc(-95, -2 - bob2, 8.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#54402e';
    ctx.beginPath(); ctx.ellipse(-95, -10 - bob2, 13, 4.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 4.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-88, 16 - bob2); ctx.lineTo(-72, 28 + dip); ctx.stroke();
    ctx.lineCap = 'butt';
  }
  const label = !built ? `${k.icon} ${k.name} — plot`
    : ready ? `${k.icon} CURED · ${k.name}`
    : `${k.icon} ${k.name} · curing ${Math.floor(f * 100)}%`;
  ctx.font = '800 13px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, -259.5); // Quiet Labels
  ctx.fillStyle = 'rgba(24,18,16,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -272, lw, 25, 8); ctx.fill();
  ctx.fillStyle = ready ? '#ffd23c' : '#ffe9c8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -259); ctx.globalAlpha = 1;
  ctx.restore();
}

// Bell Towers of the Vale: civilization learns to keep time together.
// Six bell towers ring six tones — Ember Dawn, Pinewood Vesper,
// Starfall Chime, Crystal Peal, Harbor Fog and Amber Harvest —
// bronze bells swinging in open belfries while sound rings roll
// over the rooftops and the ringer hauls the rope below. Mine
// bronze, sawmill beams and inn ringers feed the peal, autumn
// hurries every tower and a full peal rung then pays the harvest
// premium. E swings the bell to hurry the tuning, and every tower
// standing teaches the bearer's heart the vale's time: the PERFECT
// heartbeat window widens per tower. Bell-ringer families settle
// by the ropes, all six make you Master of the Bells, and both
// maps pin every tower in its tone colour.
const BELL_TOWERS = [
  { id: 'ember-bell',   name: 'Ember Dawn Bell Tower',   tone: 'Ember Dawn',   icon: '🔥', x: 1000, y: 2450, coins: 95,  cost: { timber: 4, iron: 2 },    color: '#e05a3c' },
  { id: 'pine-bell',    name: 'Pinewood Vesper Tower',   tone: 'Pinewood Vesper', icon: '🌲', x: 300, y: 1175,  coins: 100, cost: { timber: 5, iron: 2 },    color: '#2e7d5b' },
  { id: 'star-bell',    name: 'Starfall Chime Tower',    tone: 'Starfall Chime', icon: '⭐', x: 2350, y: 525,  coins: 135, cost: { timber: 4, crystal: 2 }, color: '#7a6fd0' },
  { id: 'crystal-bell', name: 'Crystal Peal Tower',      tone: 'Crystal Peal', icon: '💎', x: 3550, y: 625,  coins: 175, cost: { timber: 4, crystal: 3 }, color: '#35b5a8' },
  { id: 'harbor-bell',  name: 'Harbor Fog Bell Tower',   tone: 'Harbor Fog',   icon: '⚓', x: 3600, y: 2300, coins: 145, cost: { timber: 4, iron: 3 },    color: '#2a9db8' },
  { id: 'amber-bell',   name: 'Amber Harvest Bell Tower', tone: 'Amber Harvest', icon: '☀️', x: 2550, y: 2775, coins: 140, cost: { timber: 4, wheat: 2 },  color: '#d99a2e' },
];
state.bellDefs = BELL_TOWERS; // HUD ledger + both maps' pins
const bellBuilt = (k) => state.bell.built.includes(k.id);
// Mine bronze, sawmill beams and inn ringers feed the peal;
// autumn harvest hurry rings every tower sooner.
function bellBoost() {
  return (1 + state.mine.built.length * 0.04 + state.saw.built.length * 0.04 + state.inn.built.length * 0.03)
    * (seasonOf(state.day).id === 'autumn' ? 1.3 : 1);
}
function bellLabel(k) {
  const K = state.bell;
  if (!bellBuilt(k))
    return `E — raise ${k.name} ${k.icon} (${costText(k.cost, k.coins)} · ${k.tone} tone, wider PERFECT window)`;
  const f = K.tune[k.id] || 0;
  if (f >= 1) return `E — ring the full peal at ${k.name} 🔔 (peals ${K.peals} · bell towers ${K.built.length}/6${seasonOf(state.day).id === 'autumn' ? ' · harvest premium!' : ''})`;
  const cd = Math.ceil(K.swingAt - state.elapsed);
  return cd > 0
    ? `${k.icon} ${k.name} · tuning ${Math.floor(f * 100)}% · next swing in ${cd}s`
    : `E — swing the bell at ${k.name} 🔔 (hurry the tuning · ${Math.floor(f * 100)}%)`;
}
function interactBell(k) {
  const K = state.bell, p = state.player;
  if (!bellBuilt(k)) {
    if (!canAfford(k.cost, k.coins)) {
      toast(`${k.icon} ${k.name} needs ${costText(k.cost, k.coins)} — gather, then cast the ${k.tone} bell.`, 4);
      sfx('pop'); return;
    }
    payCost(k.cost, k.coins);
    K.built.push(k.id); K.tune[k.id] = 0.25;
    burst(k.x, k.y - 200, k.color, 48, 210);
    state.festival.morale = clamp(state.festival.morale + 3, 0, 100);
    sfx('quest'); sfx('bell'); gainXp(20, 'bell-tower');
    toast(`${k.icon} ${k.name} rings its first ${k.tone} note (${K.built.length}/6)! Morale +3, and your PERFECT heartbeat window already widens.`, 5.5);
    achieve('bell-first', 'First Bell of the Vale');
    if (K.built.length >= 6) {
      p.coins += 240; p.earned += 240;
      for (const q of BELL_TOWERS) launchFirework(q.x, q.y - 420);
      toast('🔔✦ ALL SIX BELL TOWERS RINGING — dawn, vesper, chime, peal, fog and harvest: the vale keeps one time together. You are Master of the Bells. +240 coins.', 6.5);
      achieve('bell-all', 'Master of the Bells');
    }
    return;
  }
  if ((K.tune[k.id] || 0) >= 1) {
    const autumn = seasonOf(state.day).id === 'autumn';
    const pay = Math.round((18 + K.built.length * 4 + state.festival.morale / 5) * (autumn ? 1.4 : 1));
    K.tune[k.id] = 0.12; K.peals++; K.collects++;
    p.coins += pay; p.earned += pay; K.earned += pay;
    state.festival.morale = clamp(state.festival.morale + 3, 0, 100);
    burst(k.x, k.y - 220, k.color, 44, 200);
    sfx('coin'); sfx('bell'); gainXp(10, 'bell-peal');
    toast(`${k.icon} The ${k.tone} peal rolls over the vale from ${k.name}: +${pay} coins${autumn ? ' (harvest premium!)' : ''}, morale +3 · peals ${K.peals}.`, 5);
    if (K.collects >= 10) achieve('bell-ring-10', 'Ten Peals Over the Vale');
    return;
  }
  if (state.elapsed < K.swingAt) {
    toast(`${k.icon} The ${k.tone} bell is still tuning — ${Math.floor((K.tune[k.id] || 0) * 100)}%. Mine bronze, sawmill beams, inn ringers and autumn hurry feed the peal.`, 4);
    sfx('pop'); return;
  }
  K.swingAt = state.elapsed + 14; K.swung++;
  K.tune[k.id] = Math.min(1, (K.tune[k.id] || 0) + 0.18);
  burst(k.x, k.y - 180, k.color, 30, 160);
  sfx('bell'); gainXp(4, 'bell-swing');
  toast(`🔔 Bell swung at ${k.name}: the ${k.tone} tone deepens — ${Math.floor(K.tune[k.id] * 100)}%.`, 4.5);
}
function updateBellTowers(dt) {
  if (shot) return; // screenshot poses hold still
  const K = state.bell, p = state.player;
  if (!K.built.length) return;
  const boost = bellBoost();
  for (const k of BELL_TOWERS) {
    if (!bellBuilt(k)) continue;
    const f = K.tune[k.id] || 0;
    if (f >= 1) continue;
    K.tune[k.id] = Math.min(1, f + dt / 46 * (0.8 + state.festival.morale / 250) * boost);
    if (K.tune[k.id] >= 1 && dist(p.x, p.y, k.x, k.y) < 1100)
      toast(`${k.icon} The ${k.tone} bell is tuned at ${k.name} — E to ring the peal${seasonOf(state.day).id === 'autumn' ? ' at the harvest premium' : ''}!`, 3.4);
  }
}
function drawBell(k, time, lit) {
  const built = bellBuilt(k);
  const f = state.bell.tune[k.id] || 0;
  const ready = built && f >= 1;
  ctx.save(); ctx.translate(k.x, k.y);
  ctx.fillStyle = 'rgba(24,20,30,0.30)';
  ctx.beginPath(); ctx.ellipse(52, 58, 205, 34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = built ? 'rgba(243,232,216,0.55)' : 'rgba(243,232,216,0.32)';
  ctx.beginPath(); ctx.roundRect(-190, -60, 380, 124, 30); ctx.fill();
  ctx.strokeStyle = k.color; ctx.globalAlpha = built ? 0.85 : 0.45; ctx.lineWidth = 3.4; ctx.stroke();
  ctx.globalAlpha = 1;
  // Bronze ingots stacked for the casting, plot or tower.
  for (let i = 0; i < 3; i++) {
    const bx = -164 + i * 30;
    ctx.fillStyle = '#c9973f'; ctx.globalAlpha = 0.95;
    ctx.beginPath(); ctx.roundRect(bx - 12, 34, 24, 13, 4); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.arc(bx, 40, 3.6, 0, Math.PI * 2); ctx.fill();
  }
  if (!built) {
    ctx.strokeStyle = k.color; ctx.globalAlpha = 0.65; ctx.lineWidth = 2.6; ctx.setLineDash([9, 7]);
    ctx.beginPath(); ctx.roundRect(-167, -48, 334, 100, 22); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    // Scaffold poles waiting for their tower.
    for (const sx of [-70, 70]) {
      ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(sx, 46); ctx.lineTo(sx, -120); ctx.stroke();
      ctx.lineCap = 'butt';
    }
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(-70, -120); ctx.lineTo(70, -120); ctx.stroke();
    plotSign(`${k.icon} BELL TOWER PLOT`, 40, 19); // Survey stakes, not billboards
  } else {
    if (ready || lit) {
      const gr = ctx.createRadialGradient(0, -170, 6, 0, -170, 300);
      gr.addColorStop(0, ready ? 'rgba(255,224,170,0.5)' : 'rgba(255,224,170,0.3)');
      gr.addColorStop(1, 'rgba(255,224,170,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, -170, 300, 0, Math.PI * 2); ctx.fill();
    }
    // Sound rings rolling out of the belfry, wider as the tune fills.
    for (let i = 0; i < 3; i++) {
      const ph = (time * 0.45 + i / 3 + (k.x % 5) * 0.07) % 1;
      ctx.strokeStyle = k.color; ctx.globalAlpha = (ready ? 0.55 : 0.3) * (1 - ph) * (0.35 + f * 0.65);
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, -196, 34 + ph * 150, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // The tower: stone shaft, arched belfry, tiled cap.
    ctx.fillStyle = 'rgba(24,20,30,0.28)';
    ctx.beginPath(); ctx.ellipse(10, 52, 120, 15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#b8a88e';
    ctx.beginPath(); ctx.roundRect(-52, -150, 104, 196, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(90,74,52,0.5)'; ctx.lineWidth = 2;
    for (let i = 1; i < 5; i++) { ctx.beginPath(); ctx.moveTo(-52, -150 + i * 39); ctx.lineTo(52, -150 + i * 39); ctx.stroke(); }
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.roundRect(-58, -166, 116, 18, 6); ctx.fill();
    // Belfry posts and the swinging bronze bell.
    ctx.fillStyle = '#6e4a2c';
    ctx.fillRect(-46, -238, 12, 74); ctx.fillRect(34, -238, 12, 74);
    ctx.fillRect(-52, -244, 104, 12);
    const swing = Math.sin(time * 2.2 + k.x * 0.01) * (0.12 + f * 0.3);
    ctx.save(); ctx.translate(0, -232); ctx.rotate(swing);
    ctx.fillStyle = '#c9973f';
    ctx.beginPath();
    ctx.moveTo(-9, 0); ctx.quadraticCurveTo(-26, 26, -30, 48);
    ctx.lineTo(30, 48); ctx.quadraticCurveTo(26, 26, 9, 0);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,240,200,0.55)';
    ctx.beginPath(); ctx.ellipse(-12, 24, 7, 18, 0.25, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#8a6420'; ctx.fillRect(-33, 46, 66, 8);
    ctx.beginPath(); ctx.arc(0, 60, 7, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.moveTo(-66, -242); ctx.lineTo(0, -300); ctx.lineTo(66, -242); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath(); ctx.moveTo(-66, -242); ctx.lineTo(0, -300); ctx.lineTo(0, -242); ctx.closePath(); ctx.fill();
    // Door glow, slit window and the tuning gauge on the shaft.
    ctx.fillStyle = lit || ready ? '#ffd98a' : '#4a3424';
    ctx.beginPath(); ctx.roundRect(-20, -16, 40, 62, 8); ctx.fill();
    ctx.strokeStyle = '#54402e'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = lit ? '#ffe9b0' : '#bfe0ea';
    ctx.beginPath(); ctx.roundRect(-11, -128, 22, 34, 9); ctx.fill();
    ctx.strokeStyle = '#54402e'; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.fillStyle = 'rgba(24,18,16,0.55)';
    ctx.beginPath(); ctx.roundRect(-40, -84, 80, 9, 4); ctx.fill();
    ctx.fillStyle = ready ? '#ffd23c' : k.color;
    ctx.beginPath(); ctx.roundRect(-40, -84, 80 * f, 9, 4); ctx.fill();
    // Rope down the shaft to the ringer's hands.
    const pull = Math.abs(Math.sin(time * 2.2 + k.x * 0.01)) * 8;
    ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(38, -180); ctx.lineTo(72, 6 + pull); ctx.stroke();
    ctx.lineCap = 'butt';
    // Lantern posts at the yard corners, lit after dusk.
    for (const lx of [-182, 182]) {
      ctx.fillStyle = '#6e4a2c'; ctx.fillRect(lx - 3, -64, 6, 104);
      ctx.fillStyle = lit || ready ? '#ffd98a' : '#f3e2c0';
      ctx.beginPath(); ctx.roundRect(lx - 10, -88, 20, 26, 7); ctx.fill();
      ctx.strokeStyle = k.color; ctx.lineWidth = 2.2; ctx.stroke();
      ctx.fillStyle = k.color; ctx.fillRect(lx - 12, -94, 24, 6);
    }
    ctx.font = '20px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(k.icon, 0, -322);
    if (ready) {
      ctx.font = '18px system-ui, sans-serif';
      ctx.fillText('🔔', 0, -352 + Math.sin(time * 3) * 3);
    }
    // The ringer hauling the rope.
    const bob2 = Math.abs(Math.sin(time * 2.2 + k.x * 0.01)) * 3;
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.roundRect(63, 8 - bob2, 18, 42, 7); ctx.fill();
    ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.arc(72, -2 - bob2, 8.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#54402e';
    ctx.beginPath(); ctx.ellipse(72, -10 - bob2, 13, 4.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 4.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(66, 14 - bob2); ctx.lineTo(72, 6 + pull); ctx.stroke();
    ctx.lineCap = 'butt';
  }
  const label = !built ? `${k.icon} ${k.name} — plot`
    : ready ? `${k.icon} TUNED · ${k.name}`
    : `${k.icon} ${k.name} · tuning ${Math.floor(f * 100)}%`;
  ctx.font = '800 13px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, -385.5); // Quiet Labels
  ctx.fillStyle = 'rgba(24,18,16,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -398, lw, 25, 8); ctx.fill();
  ctx.fillStyle = ready ? '#ffd23c' : '#ffe9c8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -385); ctx.globalAlpha = 1;
  ctx.restore();
}

// New Year Sky Lanterns of the Vale: civilization learns to wish
// together. Six sky-lantern terraces send six wishes up — Ember
// Hearthwish, Pinewood Longlife, Starfall Brightpath, Crystal
// Clearheart, Harbor Safevoyage and Amber Fullbarn — paper
// lanterns swelling over the terrace rails while the keeper
// brushes the wish onto the next skin. Press paper, dye colours
// and chandler flame feed the rising, winter hurry lifts every
// lantern sooner and a full wish released then pays the winter
// premium. E fans the flame to hurry the filling, and every
// terrace standing hangs a kinder light over the vale: night
// wisps drift slower toward your lantern per terrace. Lantern-
// keeper families settle by the rails, all six make you Master
// of the New Year, and both maps pin every terrace in its wish
// colour.
const SKY_LANTERNS = [
  { id: 'ember-sky',   name: 'Ember Hearthwish Terrace',   wish: 'Hearthwish',  icon: '🔥', x: 1150, y: 2750, coins: 90,  cost: { timber: 3, wheat: 2 },   color: '#e05a3c' },
  { id: 'pine-sky',    name: 'Pinewood Longlife Terrace',  wish: 'Longlife',    icon: '🌲', x: 450, y: 950,  coins: 100, cost: { timber: 5, wheat: 1 },   color: '#2e7d5b' },
  { id: 'star-sky',    name: 'Starfall Brightpath Terrace', wish: 'Brightpath', icon: '⭐', x: 2650, y: 700,  coins: 135, cost: { timber: 3, crystal: 2 }, color: '#7a6fd0' },
  { id: 'crystal-sky', name: 'Crystal Clearheart Terrace', wish: 'Clearheart',  icon: '💎', x: 3850, y: 850,  coins: 170, cost: { timber: 3, crystal: 3 }, color: '#35b5a8' },
  { id: 'harbor-sky',  name: 'Harbor Safevoyage Terrace',  wish: 'Safevoyage',  icon: '⚓', x: 3100, y: 2350, coins: 140, cost: { timber: 4, iron: 2 },    color: '#2a9db8' },
  { id: 'amber-sky',   name: 'Amber Fullbarn Terrace',     wish: 'Fullbarn',    icon: '☀️', x: 2250, y: 2950, coins: 130, cost: { timber: 3, wheat: 3 },   color: '#d99a2e' },
];
state.newyearDefs = SKY_LANTERNS; // HUD ledger + both maps' pins
const skyBuilt = (k) => state.newyear.built.includes(k.id);
// Press paper, dye colours and chandler flame feed the rising;
// winter hurry lifts every lantern sooner.
function newyearBoost() {
  return (1 + state.press.built.length * 0.04 + state.dye.built.length * 0.03 + state.chandle.built.length * 0.04)
    * (seasonOf(state.day).id === 'winter' ? 1.3 : 1);
}
function newyearLabel(k) {
  const K = state.newyear;
  if (!skyBuilt(k))
    return `E — raise ${k.name} ${k.icon} (${costText(k.cost, k.coins)} · ${k.wish} wish, slower night wisps)`;
  const f = K.fill[k.id] || 0;
  if (f >= 1) return `E — release the ${k.wish} sky lantern at ${k.name} 🏮 (wishes ${K.releases} · terraces ${K.built.length}/6${seasonOf(state.day).id === 'winter' ? ' · winter premium!' : ''})`;
  const cd = Math.ceil(K.fanAt - state.elapsed);
  return cd > 0
    ? `${k.icon} ${k.name} · filling ${Math.floor(f * 100)}% · next fanning in ${cd}s`
    : `E — fan the flame at ${k.name} 🏮 (hurry the filling · ${Math.floor(f * 100)}%)`;
}
function interactNewYear(k) {
  const K = state.newyear, p = state.player;
  if (!skyBuilt(k)) {
    if (!canAfford(k.cost, k.coins)) {
      toast(`${k.icon} ${k.name} needs ${costText(k.cost, k.coins)} — gather, then brush the ${k.wish} wish.`, 4);
      sfx('pop'); return;
    }
    payCost(k.cost, k.coins);
    K.built.push(k.id); K.fill[k.id] = 0.25;
    burst(k.x, k.y - 200, k.color, 48, 210);
    state.festival.morale = clamp(state.festival.morale + 3, 0, 100);
    sfx('quest'); sfx('bell'); gainXp(20, 'sky-terrace');
    toast(`${k.icon} ${k.name} sends its first ${k.wish} lantern up (${K.built.length}/6)! Morale +3, and night wisps already drift slower toward your light.`, 5.5);
    achieve('newyear-first', 'First Wish of the Year');
    if (K.built.length >= 6) {
      p.coins += 240; p.earned += 240;
      for (const q of SKY_LANTERNS) launchFirework(q.x, q.y - 420);
      toast('🏮✦ ALL SIX SKY-LANTERN TERRACES RISING — hearth, longlife, brightpath, clearheart, safevoyage and fullbarn: the vale wishes one new year together. You are Master of the New Year. +240 coins.', 6.5);
      achieve('newyear-all', 'Master of the New Year');
    }
    return;
  }
  if ((K.fill[k.id] || 0) >= 1) {
    const winter = seasonOf(state.day).id === 'winter';
    const pay = Math.round((18 + K.built.length * 4 + state.festival.morale / 5) * (winter ? 1.4 : 1));
    K.fill[k.id] = 0.12; K.releases++; K.collects++;
    p.coins += pay; p.earned += pay; K.earned += pay;
    state.festival.morale = clamp(state.festival.morale + 3, 0, 100);
    burst(k.x, k.y - 260, k.color, 44, 200);
    launchFirework(k.x, k.y - 380);
    sfx('coin'); sfx('bell'); gainXp(10, 'sky-release');
    toast(`${k.icon} The ${k.wish} lantern climbs from ${k.name} and the whole vale watches it go: +${pay} coins${winter ? ' (winter premium!)' : ''}, morale +3 · wishes ${K.releases}.`, 5);
    if (K.collects >= 10) achieve('newyear-release-10', 'Ten Wishes Over the Vale');
    return;
  }
  if (state.elapsed < K.fanAt) {
    toast(`${k.icon} The ${k.wish} lantern is still filling — ${Math.floor((K.fill[k.id] || 0) * 100)}%. Press paper, dye colours, chandler flame and winter hurry feed the rising.`, 4);
    sfx('pop'); return;
  }
  K.fanAt = state.elapsed + 14; K.fanned++;
  K.fill[k.id] = Math.min(1, (K.fill[k.id] || 0) + 0.18);
  burst(k.x, k.y - 160, k.color, 30, 160);
  sfx('bell'); gainXp(4, 'sky-fan');
  toast(`🏮 Flame fanned at ${k.name}: the ${k.wish} lantern swells — ${Math.floor(K.fill[k.id] * 100)}%.`, 4.5);
}
function updateSkyLanterns(dt) {
  if (shot) return; // screenshot poses hold still
  const K = state.newyear, p = state.player;
  if (!K.built.length) return;
  const boost = newyearBoost();
  for (const k of SKY_LANTERNS) {
    if (!skyBuilt(k)) continue;
    const f = K.fill[k.id] || 0;
    if (f >= 1) continue;
    K.fill[k.id] = Math.min(1, f + dt / 46 * (0.8 + state.festival.morale / 250) * boost);
    if (K.fill[k.id] >= 1 && dist(p.x, p.y, k.x, k.y) < 1100)
      toast(`${k.icon} The ${k.wish} lantern is full at ${k.name} — E to release the wish${seasonOf(state.day).id === 'winter' ? ' at the winter premium' : ''}!`, 3.4);
  }
}
function drawSkyLantern(k, time, lit) {
  const built = skyBuilt(k);
  const f = state.newyear.fill[k.id] || 0;
  const ready = built && f >= 1;
  ctx.save(); ctx.translate(k.x, k.y);
  ctx.fillStyle = 'rgba(24,20,30,0.30)';
  ctx.beginPath(); ctx.ellipse(52, 58, 205, 34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = built ? 'rgba(243,232,216,0.55)' : 'rgba(243,232,216,0.32)';
  ctx.beginPath(); ctx.roundRect(-190, -60, 380, 124, 30); ctx.fill();
  ctx.strokeStyle = k.color; ctx.globalAlpha = built ? 0.85 : 0.45; ctx.lineWidth = 3.4; ctx.stroke();
  ctx.globalAlpha = 1;
  // Folded paper lanterns stacked for the season, plot or terrace.
  for (let i = 0; i < 3; i++) {
    const bx = -164 + i * 30;
    ctx.fillStyle = '#f6e3c2'; ctx.globalAlpha = 0.95;
    ctx.beginPath(); ctx.ellipse(bx, 40, 13, 10, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.arc(bx, 40, 3.6, 0, Math.PI * 2); ctx.fill();
  }
  if (!built) {
    ctx.strokeStyle = k.color; ctx.globalAlpha = 0.65; ctx.lineWidth = 2.6; ctx.setLineDash([9, 7]);
    ctx.beginPath(); ctx.roundRect(-167, -48, 334, 100, 22); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    for (const sx of [-70, 70]) {
      ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(sx, 46); ctx.lineTo(sx, -120); ctx.stroke();
      ctx.lineCap = 'butt';
    }
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(-70, -120); ctx.lineTo(70, -120); ctx.stroke();
    plotSign(`${k.icon} SKY LANTERN PLOT`, 40, 19); // Survey stakes, not billboards
  } else {
    if (ready || lit) {
      const gr = ctx.createRadialGradient(0, -190, 6, 0, -190, 320);
      gr.addColorStop(0, ready ? 'rgba(255,224,170,0.55)' : 'rgba(255,224,170,0.32)');
      gr.addColorStop(1, 'rgba(255,224,170,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, -190, 320, 0, Math.PI * 2); ctx.fill();
    }
    // Terrace deck, rails and the wish-ribbon poles.
    ctx.fillStyle = 'rgba(24,20,30,0.28)';
    ctx.beginPath(); ctx.ellipse(10, 52, 150, 16, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#a87c50';
    ctx.beginPath(); ctx.roundRect(-140, 6, 280, 44, 10); ctx.fill();
    ctx.strokeStyle = 'rgba(90,60,34,0.55)'; ctx.lineWidth = 2;
    for (let i = 1; i < 7; i++) { ctx.beginPath(); ctx.moveTo(-140 + i * 40, 8); ctx.lineTo(-140 + i * 40, 48); ctx.stroke(); }
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.roundRect(-146, -2, 292, 12, 6); ctx.fill();
    for (const px of [-128, 128]) {
      ctx.fillStyle = '#6e4a2c'; ctx.fillRect(px - 4, -168, 8, 168);
      ctx.fillStyle = k.color;
      ctx.beginPath(); ctx.moveTo(px, -168); ctx.lineTo(px + (px < 0 ? 34 : -34), -156); ctx.lineTo(px, -144); ctx.closePath(); ctx.fill();
    }
    // String lanterns sagging between the poles, lit after dusk.
    ctx.strokeStyle = 'rgba(90,60,34,0.7)'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(-128, -160); ctx.quadraticCurveTo(0, -118, 128, -160); ctx.stroke();
    for (let i = 0; i < 7; i++) {
      const t = (i + 0.5) / 7, lx = -128 + t * 256;
      const ly = -160 + Math.sin(t * Math.PI) * 30 + 12;
      ctx.fillStyle = lit || ready ? '#ffd98a' : '#f6e3c2';
      ctx.beginPath(); ctx.ellipse(lx, ly, 10, 12, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = k.color; ctx.lineWidth = 1.8; ctx.stroke();
    }
    // The great wish lantern swelling on its cradle, higher as it fills.
    const rise = f * 66 + Math.sin(time * 1.6 + k.x * 0.01) * 5;
    const cy = -128 - rise, rw = 46 + f * 22, rh = 58 + f * 26;
    const lg = ctx.createRadialGradient(0, cy, 4, 0, cy, rw * 1.9);
    lg.addColorStop(0, ready ? 'rgba(255,214,140,0.85)' : 'rgba(255,214,140,0.45)');
    lg.addColorStop(1, 'rgba(255,214,140,0)');
    ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(0, cy, rw * 1.9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = ready ? '#ffe3ae' : '#f9e8c8';
    ctx.beginPath(); ctx.ellipse(0, cy, rw, rh, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = k.color; ctx.lineWidth = 3; ctx.stroke();
    ctx.strokeStyle = 'rgba(160,90,40,0.45)'; ctx.lineWidth = 1.8;
    for (const fx of [-0.55, 0, 0.55]) {
      ctx.beginPath(); ctx.ellipse(fx * rw, cy, rw * 0.34, rh * 0.96, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.font = `${Math.round(22 + f * 10)}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(k.icon, 0, cy);
    // Cradle posts, flame bowl and the filling gauge on the deck.
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 4.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-52, 4); ctx.lineTo(-30, -64); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(52, 4); ctx.lineTo(30, -64); ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.fillStyle = '#54402e';
    ctx.beginPath(); ctx.ellipse(0, -58, 26, 9, 0, 0, Math.PI * 2); ctx.fill();
    const fl = 10 + Math.sin(time * 7 + k.x) * 3 + f * 8;
    ctx.fillStyle = '#ffb13c';
    ctx.beginPath(); ctx.ellipse(0, -58 - fl / 2, 8, fl, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(24,18,16,0.55)';
    ctx.beginPath(); ctx.roundRect(-60, 24, 120, 9, 4); ctx.fill();
    ctx.fillStyle = ready ? '#ffd23c' : k.color;
    ctx.beginPath(); ctx.roundRect(-60, 24, 120 * f, 9, 4); ctx.fill();
    ctx.font = '20px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🏮', 0, cy - rh - 30);
    if (ready) {
      ctx.font = '18px system-ui, sans-serif';
      ctx.fillText('✦', 0, cy - rh - 60 + Math.sin(time * 3) * 3);
    }
    // The keeper brushing the wish onto the next skin.
    const bob2 = Math.abs(Math.sin(time * 2.4 + k.x * 0.01)) * 3;
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.roundRect(83, 8 - bob2, 18, 42, 7); ctx.fill();
    ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.arc(92, -2 - bob2, 8.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#54402e';
    ctx.beginPath(); ctx.ellipse(92, -10 - bob2, 13, 4.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 4.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(86, 14 - bob2); ctx.lineTo(66, -6 - bob2); ctx.stroke();
    ctx.lineCap = 'butt';
  }
  const label = !built ? `${k.icon} ${k.name} — plot`
    : ready ? `${k.icon} FULL · ${k.name}`
    : `${k.icon} ${k.name} · filling ${Math.floor(f * 100)}%`;
  ctx.font = '800 13px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, -385.5); // Quiet Labels
  ctx.fillStyle = 'rgba(24,18,16,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -398, lw, 25, 8); ctx.fill();
  ctx.fillStyle = ready ? '#ffd23c' : '#ffe9c8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -385); ctx.globalAlpha = 1;
  ctx.restore();
}


// Kites of the Vale: civilization learns to read the wind. Six kite
// fields fly six great kites — Ember Swallow, Singing Falls Carp,
// Starfall Owl, Crystal Crane, World Tree Butterfly and Amber
// Phoenix — diamond sails climbing on their strings while bow tails
// stream and the keeper works the spool. Weaver cloth, sawmill spars
// and dye colours feed the climbing, spring hurry lifts every kite
// sooner and a full kite launched then pays the spring premium. E
// tugs the string to hurry the climbing, and every field standing
// puts the vale's wind at the bearer's back: sprinting drains
// stamina slower per field. Kite-maker families settle by the
// spools, all six make you Master of the Winds, and both maps pin
// every field in its sail colour.
const KITE_FIELDS = [
  { id: 'ember-kite',   name: 'Ember Swallow Kite Field',      shape: 'Swallow',   icon: '🐦', x: 475,  y: 1450, coins: 85,  cost: { timber: 3, wheat: 2 },   color: '#e05a3c' },
  { id: 'falls-kite',   name: 'Singing Falls Carp Kite Field', shape: 'Carp',      icon: '🐟', x: 1950, y: 750,  coins: 120, cost: { timber: 3, iron: 2 },    color: '#2a9db8' },
  { id: 'star-kite',    name: 'Starfall Owl Kite Field',       shape: 'Owl',       icon: '🦉', x: 4000, y: 525,  coins: 135, cost: { timber: 3, crystal: 2 }, color: '#5a6fd0' },
  { id: 'crystal-kite', name: 'Crystal Crane Kite Field',      shape: 'Crane',     icon: '🪶', x: 3250, y: 1275, coins: 160, cost: { timber: 3, crystal: 3 }, color: '#35b5a8' },
  { id: 'grove-kite',   name: 'World Tree Butterfly Kite Field', shape: 'Butterfly', icon: '🦋', x: 2525, y: 2475, coins: 130, cost: { timber: 4, crystal: 2 }, color: '#9a5ac8' },
  { id: 'amber-kite',   name: 'Amber Phoenix Kite Field',      shape: 'Phoenix',   icon: '🔥', x: 1575, y: 2525, coins: 110, cost: { timber: 3, wheat: 3 },   color: '#d99a2e' },
];
state.kiteDefs = KITE_FIELDS; // HUD ledger + both maps' pins
const kiteBuilt = (k) => state.kite.built.includes(k.id);
// Weaver cloth, sawmill spars and dye colours feed the climbing;
// spring hurry lifts every kite sooner.
function kiteBoost() {
  return (1 + state.weave.built.length * 0.04 + state.saw.built.length * 0.03 + state.dye.built.length * 0.03)
    * (seasonOf(state.day).id === 'spring' ? 1.3 : 1);
}
function kiteLabel(k) {
  const K = state.kite;
  if (!kiteBuilt(k))
    return `E — raise ${k.name} ${k.icon} (${costText(k.cost, k.coins)} · ${k.shape} kite, wind at your back)`;
  const f = K.fill[k.id] || 0;
  if (f >= 1) return `E — launch the ${k.shape} kite at ${k.name} 🪁 (launches ${K.launches} · fields ${K.built.length}/6${seasonOf(state.day).id === 'spring' ? ' · spring premium!' : ''})`;
  const cd = Math.ceil(K.tugAt - state.elapsed);
  return cd > 0
    ? `${k.icon} ${k.name} · climbing ${Math.floor(f * 100)}% · next tug in ${cd}s`
    : `E — tug the string at ${k.name} 🪁 (hurry the climbing · ${Math.floor(f * 100)}%)`;
}
function interactKite(k) {
  const K = state.kite, p = state.player;
  if (!kiteBuilt(k)) {
    if (!canAfford(k.cost, k.coins)) {
      toast(`${k.icon} ${k.name} needs ${costText(k.cost, k.coins)} — gather, then stitch the ${k.shape}.`, 4);
      sfx('pop'); return;
    }
    payCost(k.cost, k.coins);
    K.built.push(k.id); K.fill[k.id] = 0.25;
    burst(k.x, k.y - 240, k.color, 48, 210);
    state.festival.morale = clamp(state.festival.morale + 3, 0, 100);
    sfx('quest'); sfx('bell'); gainXp(20, 'kite-field');
    toast(`${k.icon} ${k.name} sends its first ${k.shape} up (${K.built.length}/6)! Morale +3, and the wind already leans at your back.`, 5.5);
    achieve('kite-first', 'First Kite Over the Vale');
    if (K.built.length >= 6) {
      p.coins += 240; p.earned += 240;
      for (const q of KITE_FIELDS) launchFirework(q.x, q.y - 460);
      toast('🪁✦ ALL SIX KITE FIELDS FLYING — swallow, carp, owl, crane, butterfly and phoenix: the vale reads one wind together. You are Master of the Winds. +240 coins.', 6.5);
      achieve('kite-all', 'Master of the Winds');
    }
    return;
  }
  if ((K.fill[k.id] || 0) >= 1) {
    const spring = seasonOf(state.day).id === 'spring';
    const pay = Math.round((18 + K.built.length * 4 + state.festival.morale / 5) * (spring ? 1.4 : 1));
    K.fill[k.id] = 0.12; K.launches++; K.collects++;
    p.coins += pay; p.earned += pay; K.earned += pay;
    state.festival.morale = clamp(state.festival.morale + 3, 0, 100);
    burst(k.x, k.y - 380, k.color, 44, 200);
    launchFirework(k.x, k.y - 480);
    sfx('coin'); sfx('bell'); gainXp(10, 'kite-launch');
    toast(`${k.icon} The ${k.shape} kite climbs from ${k.name} until the string sings: +${pay} coins${spring ? ' (spring premium!)' : ''}, morale +3 · launches ${K.launches}.`, 5);
    if (K.collects >= 10) achieve('kite-launch-10', 'Ten Kites Over the Vale');
    return;
  }
  if (state.elapsed < K.tugAt) {
    toast(`${k.icon} The ${k.shape} is still climbing — ${Math.floor((K.fill[k.id] || 0) * 100)}%. Weaver cloth, sawmill spars, dye colours and spring hurry feed the climb.`, 4);
    sfx('pop'); return;
  }
  K.tugAt = state.elapsed + 14; K.tugged++;
  K.fill[k.id] = Math.min(1, (K.fill[k.id] || 0) + 0.18);
  burst(k.x, k.y - 200, k.color, 30, 160);
  sfx('bell'); gainXp(4, 'kite-tug');
  toast(`🪁 String tugged at ${k.name}: the ${k.shape} surges — ${Math.floor(K.fill[k.id] * 100)}%.`, 4.5);
}
function updateKites(dt) {
  if (shot) return; // screenshot poses hold still
  const K = state.kite, p = state.player;
  if (!K.built.length) return;
  const boost = kiteBoost();
  for (const k of KITE_FIELDS) {
    if (!kiteBuilt(k)) continue;
    const f = K.fill[k.id] || 0;
    if (f >= 1) continue;
    K.fill[k.id] = Math.min(1, f + dt / 44 * (0.8 + state.festival.morale / 250) * boost);
    if (K.fill[k.id] >= 1 && dist(p.x, p.y, k.x, k.y) < 1100)
      toast(`${k.icon} The ${k.shape} kite is full at ${k.name} — E to launch it${seasonOf(state.day).id === 'spring' ? ' at the spring premium' : ''}!`, 3.4);
  }
}
function drawKite(k, time, lit) {
  const built = kiteBuilt(k);
  const f = state.kite.fill[k.id] || 0;
  const ready = built && f >= 1;
  ctx.save(); ctx.translate(k.x, k.y);
  ctx.fillStyle = 'rgba(24,20,30,0.30)';
  ctx.beginPath(); ctx.ellipse(52, 58, 205, 34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = built ? 'rgba(243,232,216,0.55)' : 'rgba(243,232,216,0.32)';
  ctx.beginPath(); ctx.roundRect(-190, -60, 380, 124, 30); ctx.fill();
  ctx.strokeStyle = k.color; ctx.globalAlpha = built ? 0.85 : 0.45; ctx.lineWidth = 3.4; ctx.stroke();
  ctx.globalAlpha = 1;
  // Spare sails folded on the grass, plot or field.
  for (let i = 0; i < 3; i++) {
    const bx = -164 + i * 34;
    ctx.fillStyle = k.color; ctx.globalAlpha = 0.9;
    ctx.beginPath(); ctx.moveTo(bx, 26); ctx.lineTo(bx + 13, 40); ctx.lineTo(bx, 54); ctx.lineTo(bx - 13, 40);
    ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1;
  }
  if (!built) {
    ctx.strokeStyle = k.color; ctx.globalAlpha = 0.65; ctx.lineWidth = 2.6; ctx.setLineDash([9, 7]);
    ctx.beginPath(); ctx.roundRect(-167, -48, 334, 100, 22); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    for (const sx of [-70, 70]) {
      ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(sx, 46); ctx.lineTo(sx, -120); ctx.stroke();
      ctx.lineCap = 'butt';
    }
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(-70, -120); ctx.lineTo(70, -120); ctx.stroke();
    plotSign(`${k.icon} KITE FIELD PLOT`, 40, 19); // Survey stakes, not billboards
  } else {
    // Wind streamers on poles: the field shows its wind first.
    for (const px of [-128, 128]) {
      ctx.fillStyle = '#6e4a2c'; ctx.fillRect(px - 4, -150, 8, 150);
      for (let i = 0; i < 3; i++) {
        const wy = -146 + i * 22, wave = Math.sin(time * 3.2 + i * 1.3 + k.x * 0.01) * 7;
        ctx.strokeStyle = i % 2 ? '#f6e3c2' : k.color; ctx.lineWidth = 4.4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(px, wy);
        ctx.quadraticCurveTo(px + 30, wy + wave, px + 58, wy + wave * 1.6); ctx.stroke();
        ctx.lineCap = 'butt';
      }
    }
    // The great kite: diamond sail climbing as it fills, bow tail
    // streaming, string running down to the keeper's spool.
    const sway = Math.sin(time * 1.1 + k.x * 0.01) * 26;
    const kx = 60 + sway, ky = -205 - f * 125 + Math.sin(time * 1.7 + k.x) * 8;
    const kw = 62 + f * 20, kh = 84 + f * 26;
    ctx.strokeStyle = 'rgba(60,44,30,0.75)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(86, -6);
    ctx.quadraticCurveTo(kx * 0.4, ky * 0.55, kx, ky + kh * 0.4); ctx.stroke();
    if (ready || lit) {
      const gr = ctx.createRadialGradient(kx, ky, 6, kx, ky, 240);
      gr.addColorStop(0, ready ? 'rgba(255,224,170,0.5)' : 'rgba(255,224,170,0.3)');
      gr.addColorStop(1, 'rgba(255,224,170,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(kx, ky, 240, 0, Math.PI * 2); ctx.fill();
    }
    ctx.save(); ctx.translate(kx, ky); ctx.rotate(Math.sin(time * 1.3 + k.x) * 0.1);
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.moveTo(0, -kh); ctx.lineTo(kw, 0); ctx.lineTo(0, kh); ctx.lineTo(-kw, 0);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,248,232,0.88)';
    ctx.beginPath(); ctx.moveTo(0, -kh); ctx.lineTo(kw, 0); ctx.lineTo(0, 0); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0, kh); ctx.lineTo(-kw, 0); ctx.lineTo(0, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(90,60,34,0.8)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, -kh); ctx.lineTo(kw, 0); ctx.lineTo(0, kh); ctx.lineTo(-kw, 0);
    ctx.closePath(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-kw, 0); ctx.lineTo(kw, 0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -kh); ctx.lineTo(0, kh); ctx.stroke();
    ctx.font = `${Math.round(26 + f * 10)}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(k.icon, 0, 0);
    ctx.restore();
    // Bow tail streaming down-wind from the kite's foot.
    for (let i = 0; i < 6; i++) {
      const t = (i + 1) / 6;
      const tx = kx - t * 90 + Math.sin(time * 2.6 + i * 1.1 + k.x) * 12;
      const ty = ky + kh + t * 96;
      ctx.fillStyle = i % 2 ? '#f6e3c2' : k.color;
      ctx.beginPath(); ctx.moveTo(tx - 11, ty - 7); ctx.lineTo(tx + 11, ty + 7);
      ctx.lineTo(tx + 11, ty - 7); ctx.lineTo(tx - 11, ty + 7); ctx.closePath(); ctx.fill();
    }
    // Winch, spool and the climbing gauge on the grass.
    ctx.fillStyle = '#a87c50';
    ctx.beginPath(); ctx.roundRect(-96, 10, 150, 34, 9); ctx.fill();
    ctx.fillStyle = '#6e4a2c';
    ctx.beginPath(); ctx.arc(-52, 27, 15, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#f6e3c2'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(-52, 27, 9, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(24,18,16,0.55)';
    ctx.beginPath(); ctx.roundRect(-60, 52, 120, 9, 4); ctx.fill();
    ctx.fillStyle = ready ? '#ffd23c' : k.color;
    ctx.beginPath(); ctx.roundRect(-60, 52, 120 * f, 9, 4); ctx.fill();
    ctx.font = '20px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🪁', kx, ky - kh - 28);
    if (ready) {
      ctx.font = '18px system-ui, sans-serif';
      ctx.fillText('✦', kx, ky - kh - 58 + Math.sin(time * 3) * 3);
    }
    // The keeper working the spool, leaning into the wind.
    const bob2 = Math.abs(Math.sin(time * 2.4 + k.x * 0.01)) * 3;
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.roundRect(83, 8 - bob2, 18, 42, 7); ctx.fill();
    ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.arc(92, -2 - bob2, 8.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#54402e';
    ctx.beginPath(); ctx.ellipse(92, -10 - bob2, 13, 4.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 4.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(86, 14 - bob2); ctx.lineTo(70, -8 - bob2); ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.fillStyle = '#8a5a34';
    ctx.beginPath(); ctx.arc(86, -6 - bob2, 8, 0, Math.PI * 2); ctx.fill();
  }
  const label = !built ? `${k.icon} ${k.name} — plot`
    : ready ? `${k.icon} FULL · ${k.name}`
    : `${k.icon} ${k.name} · climbing ${Math.floor(f * 100)}%`;
  ctx.font = '800 13px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, 97.5); // Quiet Labels — name at the field gate, kite owns the sky
  ctx.fillStyle = 'rgba(24,18,16,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, 85, lw, 25, 8); ctx.fill();
  ctx.fillStyle = ready ? '#ffd23c' : '#ffe9c8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, 98); ctx.globalAlpha = 1;
  ctx.restore();
}

// Ice Houses of the Vale: civilization learns to keep winter. Six
// ice houses store six cuts — Ember Hearthblock, Pinewood Pineslab,
// Singing Falls Fallsblock, Crystal Prism, World Tree Rootblock and
// Harbor Anchorblock — pale domes over stacked translucent blocks
// while the keeper saws the next slab and straw bales wait by the
// door. Sawmill saws, aqueduct water and fleet salt feed the
// freezing, winter hurry fills every store sooner, and a full store
// sold in summer pays the summer premium, when cold is dearest. E
// saws the ice to hurry the freezing, and every house standing
// keeps chilled rations for the bearer: the dodge roll recovers
// faster per house. Ice-keeper families settle by the domes, all
// six make you Keeper of the Cold, and both maps pin every house
// in its cut colour.
const ICE_HOUSES = [
  { id: 'ember-ice',   name: 'Ember Frostkeep Ice House',       cut: 'Hearthblock', icon: '🧊', x: 425,  y: 1650, coins: 90,  cost: { timber: 3, wheat: 2 },   color: '#d97b4f' },
  { id: 'pine-ice',    name: 'Pinewood Snowcellar Ice House',   cut: 'Pineslab',    icon: '❄️', x: 1125, y: 925,  coins: 110, cost: { timber: 3, iron: 2 },    color: '#3f8a6d' },
  { id: 'falls-ice',   name: 'Singing Falls Ice House',         cut: 'Fallsblock',  icon: '💧', x: 1650, y: 950,  coins: 125, cost: { timber: 3, crystal: 2 }, color: '#2a9db8' },
  { id: 'crystal-ice', name: 'Crystal Clearice Ice House',      cut: 'Prism',       icon: '💎', x: 3100, y: 1125, coins: 150, cost: { timber: 3, crystal: 3 }, color: '#35b5a8' },
  { id: 'grove-ice',   name: 'World Tree Rootcellar Ice House', cut: 'Rootblock',   icon: '🌳', x: 2250, y: 2075, coins: 130, cost: { timber: 4, crystal: 2 }, color: '#9a5ac8' },
  { id: 'harbor-ice',  name: 'Harbor Brineice Ice House',       cut: 'Anchorblock', icon: '⚓', x: 3300, y: 3000, coins: 135, cost: { timber: 4, iron: 2 },    color: '#2a6db8' },
];
state.iceDefs = ICE_HOUSES; // HUD ledger + both maps' pins
const iceBuilt = (k) => state.ice.built.includes(k.id);
// Sawmill saws, aqueduct water and fleet salt feed the freezing;
// winter hurry fills every store sooner.
function iceBoost() {
  return (1 + state.saw.built.length * 0.04 + state.aqua.built.length * 0.03 + state.fleet.built.length * 0.03)
    * (seasonOf(state.day).id === 'winter' ? 1.3 : 1);
}
function iceLabel(k) {
  const K = state.ice;
  if (!iceBuilt(k))
    return `E — raise ${k.name} ${k.icon} (${costText(k.cost, k.coins)} · ${k.cut} ice, quicker dodge)`;
  const f = K.fill[k.id] || 0;
  if (f >= 1) return `E — sell the ${k.cut} store at ${k.name} 🧊 (stores ${K.collects} · houses ${K.built.length}/6${seasonOf(state.day).id === 'summer' ? ' · summer premium!' : ''})`;
  const cd = Math.ceil(K.sawAt - state.elapsed);
  return cd > 0
    ? `${k.icon} ${k.name} · freezing ${Math.floor(f * 100)}% · next sawing in ${cd}s`
    : `E — saw the ice at ${k.name} 🧊 (hurry the freezing · ${Math.floor(f * 100)}%)`;
}
function interactIce(k) {
  const K = state.ice, p = state.player;
  if (!iceBuilt(k)) {
    if (!canAfford(k.cost, k.coins)) {
      toast(`${k.icon} ${k.name} needs ${costText(k.cost, k.coins)} — gather, then cut the first ${k.cut}.`, 4);
      sfx('pop'); return;
    }
    payCost(k.cost, k.coins);
    K.built.push(k.id); K.fill[k.id] = 0.25;
    burst(k.x, k.y - 160, k.color, 48, 210);
    state.festival.morale = clamp(state.festival.morale + 3, 0, 100);
    sfx('quest'); sfx('bell'); gainXp(20, 'ice-house');
    toast(`${k.icon} ${k.name} seals its first ${k.cut} away (${K.built.length}/6)! Morale +3, and chilled rations already quicken your dodge.`, 5.5);
    achieve('ice-first', 'First Winter Kept');
    if (K.built.length >= 6) {
      p.coins += 240; p.earned += 240;
      for (const q of ICE_HOUSES) launchFirework(q.x, q.y - 320);
      toast('🧊✦ ALL SIX ICE HOUSES SEALED — hearthblock, pineslab, fallsblock, prism, rootblock and anchorblock: the vale keeps one winter together. You are Keeper of the Cold. +240 coins.', 6.5);
      achieve('ice-all', 'Keeper of the Cold');
    }
    return;
  }
  if ((K.fill[k.id] || 0) >= 1) {
    const summer = seasonOf(state.day).id === 'summer';
    const pay = Math.round((18 + K.built.length * 4 + state.festival.morale / 5) * (summer ? 1.4 : 1));
    K.fill[k.id] = 0.12; K.collects++;
    p.coins += pay; p.earned += pay; K.earned += pay;
    state.festival.morale = clamp(state.festival.morale + 3, 0, 100);
    burst(k.x, k.y - 200, k.color, 44, 200);
    launchFirework(k.x, k.y - 340);
    sfx('coin'); sfx('bell'); gainXp(10, 'ice-store');
    toast(`${k.icon} The ${k.cut} store sells from ${k.name} still frosted at the edges: +${pay} coins${summer ? ' (summer premium!)' : ''}, morale +3 · stores ${K.collects}.`, 5);
    if (K.collects >= 10) achieve('ice-store-10', 'Ten Stores of Winter');
    return;
  }
  if (state.elapsed < K.sawAt) {
    toast(`${k.icon} The ${k.cut} is still freezing — ${Math.floor((K.fill[k.id] || 0) * 100)}%. Sawmill saws, aqueduct water, fleet salt and winter hurry feed the cold.`, 4);
    sfx('pop'); return;
  }
  K.sawAt = state.elapsed + 14; K.sawn++;
  K.fill[k.id] = Math.min(1, (K.fill[k.id] || 0) + 0.18);
  burst(k.x, k.y - 120, k.color, 30, 160);
  sfx('bell'); gainXp(4, 'ice-saw');
  toast(`🧊 Ice sawn at ${k.name}: the ${k.cut} store deepens — ${Math.floor(K.fill[k.id] * 100)}%.`, 4.5);
}
function updateIceHouses(dt) {
  if (shot) return; // screenshot poses hold still
  const K = state.ice, p = state.player;
  if (!K.built.length) return;
  const boost = iceBoost();
  for (const k of ICE_HOUSES) {
    if (!iceBuilt(k)) continue;
    const f = K.fill[k.id] || 0;
    if (f >= 1) continue;
    K.fill[k.id] = Math.min(1, f + dt / 44 * (0.8 + state.festival.morale / 250) * boost);
    if (K.fill[k.id] >= 1 && dist(p.x, p.y, k.x, k.y) < 1100)
      toast(`${k.icon} The ${k.cut} store is full at ${k.name} — E to sell it${seasonOf(state.day).id === 'summer' ? ' at the summer premium' : ''}!`, 3.4);
  }
}
function drawIce(k, time, lit) {
  const built = iceBuilt(k);
  const f = state.ice.fill[k.id] || 0;
  const ready = built && f >= 1;
  ctx.save(); ctx.translate(k.x, k.y);
  ctx.fillStyle = 'rgba(24,20,30,0.30)';
  ctx.beginPath(); ctx.ellipse(52, 58, 205, 34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = built ? 'rgba(232,242,248,0.6)' : 'rgba(243,232,216,0.32)';
  ctx.beginPath(); ctx.roundRect(-190, -60, 380, 124, 30); ctx.fill();
  ctx.strokeStyle = k.color; ctx.globalAlpha = built ? 0.85 : 0.45; ctx.lineWidth = 3.4; ctx.stroke();
  ctx.globalAlpha = 1;
  // Straw bales waiting by the yard edge, plot or house: insulation
  // is half the craft.
  for (let i = 0; i < 3; i++) {
    const bx = -164 + i * 36;
    ctx.fillStyle = '#d9b45c';
    ctx.beginPath(); ctx.roundRect(bx - 14, 26, 28, 26, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(122,90,52,0.8)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(bx - 14, 39); ctx.lineTo(bx + 14, 39); ctx.stroke();
  }
  if (!built) {
    ctx.strokeStyle = k.color; ctx.globalAlpha = 0.65; ctx.lineWidth = 2.6; ctx.setLineDash([9, 7]);
    ctx.beginPath(); ctx.roundRect(-167, -48, 334, 100, 22); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    // Surveyed dome outline and a first sawn block on the grass.
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-80, 40); ctx.quadraticCurveTo(0, -130, 80, 40); ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.fillStyle = 'rgba(190,226,242,0.9)';
    ctx.beginPath(); ctx.roundRect(96, 8, 44, 34, 5); ctx.fill();
    ctx.strokeStyle = 'rgba(90,140,170,0.9)'; ctx.lineWidth = 2.4; ctx.stroke();
    plotSign(`${k.icon} ICE HOUSE PLOT`, 40, 19); // Survey stakes, not billboards
  } else {
    if (ready || lit) {
      const gr = ctx.createRadialGradient(0, -70, 6, 0, -70, 230);
      gr.addColorStop(0, ready ? 'rgba(255,224,170,0.5)' : 'rgba(255,224,170,0.3)');
      gr.addColorStop(1, 'rgba(255,224,170,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, -70, 230, 0, Math.PI * 2); ctx.fill();
    }
    // The dome: turf-pale mound with a snow cap, cut-colour band and
    // a dark arched door the cold breathes out of.
    ctx.fillStyle = '#cfdde4';
    ctx.beginPath(); ctx.moveTo(-118, 44);
    ctx.quadraticCurveTo(-112, -118, 0, -138);
    ctx.quadraticCurveTo(112, -118, 118, 44);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(90,120,140,0.85)'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.beginPath(); ctx.moveTo(-74, -96);
    ctx.quadraticCurveTo(0, -146, 74, -96);
    ctx.quadraticCurveTo(36, -112, 0, -106);
    ctx.quadraticCurveTo(-36, -112, -74, -96);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = k.color; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(-112, -34); ctx.quadraticCurveTo(0, -58, 112, -34); ctx.stroke();
    ctx.fillStyle = '#2c3e4a';
    ctx.beginPath(); ctx.moveTo(-24, 44); ctx.lineTo(-24, -6);
    ctx.quadraticCurveTo(0, -34, 24, -6); ctx.lineTo(24, 44); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(190,226,242,0.55)';
    ctx.beginPath(); ctx.ellipse(0, 48, 34, 7, 0, 0, Math.PI * 2); ctx.fill();
    // Stacked blocks beside the door, rising as the store fills.
    const rows = 1 + Math.round(f * 3);
    for (let r = 0; r < rows; r++) for (let c = 0; c < 3 - (r > 2 ? 1 : 0); c++) {
      const bx = 62 + c * 40 - r * 8, by = 12 - r * 30;
      ctx.fillStyle = 'rgba(186,224,242,0.92)';
      ctx.beginPath(); ctx.roundRect(bx, by, 36, 27, 4); ctx.fill();
      ctx.strokeStyle = 'rgba(90,140,170,0.9)'; ctx.lineWidth = 2.2; ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(bx + 6, by + 20); ctx.lineTo(bx + 18, by + 7); ctx.stroke();
    }
    // Freezing gauge on the grass.
    ctx.fillStyle = 'rgba(24,18,16,0.55)';
    ctx.beginPath(); ctx.roundRect(-60, 52, 120, 9, 4); ctx.fill();
    ctx.fillStyle = ready ? '#ffd23c' : k.color;
    ctx.beginPath(); ctx.roundRect(-60, 52, 120 * f, 9, 4); ctx.fill();
    ctx.font = '20px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🧊', 0, -168);
    if (ready) {
      ctx.font = '18px system-ui, sans-serif';
      ctx.fillText('✦', 0, -196 + Math.sin(time * 3) * 3);
    }
    // The keeper sawing the next slab on a frame, breath fogging.
    const bob2 = Math.abs(Math.sin(time * 2.4 + k.x * 0.01)) * 3;
    ctx.fillStyle = 'rgba(186,224,242,0.92)';
    ctx.beginPath(); ctx.roundRect(-152, 18, 52, 24, 4); ctx.fill();
    ctx.strokeStyle = 'rgba(90,140,170,0.9)'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.strokeStyle = '#8a929c'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-140 + bob2 * 2, 6); ctx.lineTo(-112 + bob2 * 2, 20); ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.roundRect(-104, -2 - bob2, 18, 44, 7); ctx.fill();
    ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.arc(-95, -12 - bob2, 8.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8f2f8';
    ctx.beginPath(); ctx.ellipse(-95, -19 - bob2, 11, 5, 0, 0, Math.PI * 2); ctx.fill();
  }
  const label = !built ? `${k.icon} ${k.name} — plot`
    : ready ? `${k.icon} FULL · ${k.name}`
    : `${k.icon} ${k.name} · freezing ${Math.floor(f * 100)}%`;
  ctx.font = '800 13px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, 97.5); // Quiet Labels — name at the yard gate, dome owns the sky
  ctx.fillStyle = 'rgba(24,18,16,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, 85, lw, 25, 8); ctx.fill();
  ctx.fillStyle = ready ? '#ffd23c' : '#ffe9c8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, 98); ctx.globalAlpha = 1;
  ctx.restore();
}

// Tallow, the Walking Lantern: the vale's far giant is alive. A stone
// colossus with a burning lantern for a head strides a twelve-stop
// circuit through all seven regions — meadow, pinewood, falls, tower,
// observatory, crystal deep, grove, harbor, then wading the lake
// shallows with the water at his knees, along the south shore to the
// steppe and home. He is the scale anchor you can touch: glowing
// footprints bloom behind him, ember shards shake loose from his
// shoulders for whoever walks his trail, and beasts will not stand
// within his shadow. E at his foot climbs to the shoulder deck —
// ride him over land and lake alike while the vale rolls beneath —
// and Space rings the great bell in his hand: morale rises, beasts
// scatter, and every village hears that the old light still walks.
const COLOSSUS_ROUTE = [
  { x: 1250, y: 2280, name: 'Ember Vale' },
  { x: 1520, y: 1680, name: 'Windmill Hill' },
  { x: 880,  y: 980,  name: 'Pinewood' },
  { x: 1850, y: 700,  name: 'Singing Falls' },
  { x: 2380, y: 1080, name: 'Lantern Tower' },
  { x: 3060, y: 880,  name: 'Star Observatory' },
  { x: 3620, y: 1320, name: 'Crystal Deep' },
  { x: 2880, y: 1820, name: 'World Tree Grove' },
  { x: 3320, y: 2260, name: 'Mist Harbor' },
  { x: 3920, y: 2880, name: 'the lake shallows' },
  { x: 3150, y: 2980, name: 'the south shore' },
  { x: 720,  y: 2920, name: 'Amber Steppe' },
];
state.colossusNext = COLOSSUS_ROUTE[1].name; // HUD ledger + both maps
const colossusNextStop = () => COLOSSUS_ROUTE[state.colossus.wp % COLOSSUS_ROUTE.length];
function colossusLabel() {
  const C = state.colossus;
  if (C.riding) {
    const stop = colossusNextStop();
    return `🏮 Riding Tallow → ${stop.name} (${Math.round(dist(C.x, C.y, stop.x, stop.y) / 10)}m) · Space ring the bell · E climb down`;
  }
  return `E — climb Tallow, the Walking Lantern 🏮 (ride his shoulder to ${colossusNextStop().name} · shards ${C.shards})`;
}
function interactColossus() {
  const C = state.colossus, p = state.player;
  if (C.riding) {
    const spot = findDrySpot(C.x, C.y, 130, 300, 16);
    if (!spot) { toast('🏮 Water at his knees — Tallow wades on; climb down where the shore comes back.', 3.4); sfx('pop'); return; }
    C.riding = false; p.x = spot.x; p.y = spot.y; p.vx = 0; p.vy = 0;
    sfx('pop'); toast(`🏮 Down from the shoulder deck. Tallow strides on toward ${colossusNextStop().name} — his footprints glow for a while.`, 3.8);
    return;
  }
  C.riding = true; C.rides++;
  state.cart.mounted = false; state.boat.boarded = false; state.balloon.boarded = false;
  state.horse.mounted = false; state.dragon.riding = false;
  p.x = C.x + 64; p.y = C.y - 322; p.vx = 0; p.vy = 0;
  burst(C.x, C.y - 330, '#ffd873', 40, 190);
  sfx('lantern'); sfx('bell'); gainXp(12, 'colossus-ride');
  toast(`🏮 Up the stone arm to the shoulder deck! Tallow carries you toward ${colossusNextStop().name} — Space rings his bell, E climbs down on dry land.`, 5.2);
  achieve('colossus-ride', 'Shoulder of the Giant');
  if (C.rides >= 5) achieve('colossus-ride-5', 'Old Friend of Tallow');
}
function ringColossusBell() {
  const C = state.colossus;
  if (state.elapsed < C.bellAt) {
    toast(`🏮 The great bell is still swinging — ${Math.ceil(C.bellAt - state.elapsed)}s.`, 2.2); sfx('pop'); return;
  }
  C.bellAt = state.elapsed + 20; C.bells++;
  state.festival.morale = clamp(state.festival.morale + 2, 0, 100);
  for (const m of mobs) if (dist(m.x, m.y, C.x, C.y) < 760) { m.windup = 0; m.fleeT = 2.4; }
  burst(C.x - 150 * C.facing, C.y - 210, '#ffe9a8', 56, 260);
  launchFirework(C.x, C.y - 560);
  sfx('bell'); sfx('lantern'); gainXp(8, 'colossus-bell');
  toast(`🔔 The bell of Tallow rolls over the vale — morale +2, beasts scatter (${C.bells} rings). Next stop: ${colossusNextStop().name}.`, 4.4);
  achieve('colossus-bell', 'Voice of the Walking Lantern');
  if (C.bells >= 10) achieve('colossus-bell-10', 'Bellkeeper of the Vale');
}
function updateColossus(dt) {
  if (shot) return; // screenshot poses hold still
  const C = state.colossus, p = state.player;
  const stop = colossusNextStop();
  state.colossusNext = stop.name;
  const dx = stop.x - C.x, dy = stop.y - C.y, d = Math.hypot(dx, dy);
  if (d < 60) {
    C.wp = (C.wp + 1) % COLOSSUS_ROUTE.length;
    if (C.riding || dist(p.x, p.y, C.x, C.y) < 1000)
      toast(`🏮 Tallow reaches ${stop.name} — onward to ${colossusNextStop().name}.`, 3.6);
    if (C.riding) { gainXp(10, 'colossus-stop'); state.festival.morale = clamp(state.festival.morale + 1, 0, 100); }
  } else {
    const speed = C.riding ? 128 : 58; // he strides for his rider
    C.x += dx / d * speed * dt; C.y += dy / d * speed * dt;
    if (Math.abs(dx) > 24) C.facing = dx < 0 ? -1 : 1;
    C.phase += dt * speed / 44;
  }
  // Glowing footprints bloom behind him, then fade.
  C.stepT -= dt;
  if (C.stepT <= 0) {
    C.stepT = 2.3;
    C.printSide = -(C.printSide || 1);
    const px = C.x + C.printSide * 62, py = C.y + 34;
    if (!isWater(px, py)) {
      C.prints.push({ x: px, y: py, t: 0, side: C.printSide });
      if (C.prints.length > 42) C.prints.shift();
    } else if (rng() < 0.7) burst(px, py, 'rgba(200,240,255,0.9)', 10, 90); // wading splash
  }
  for (const fp of C.prints) fp.t += dt;
  C.prints = C.prints.filter((fp) => fp.t < 90);
  // Ember shards shake loose from his shoulders onto dry land.
  C.shardT -= dt;
  if (C.shardT <= 0) {
    C.shardT = 15;
    if (C.drops.length < 6 && !isWater(C.x, C.y + 60))
      C.drops.push({ x: C.x + (rng() - 0.5) * 150, y: C.y + 46 + rng() * 40, phase: rng() * 9 });
  }
  if (!C.riding) for (let i = C.drops.length - 1; i >= 0; i--) {
    const dr = C.drops[i];
    if (dist(p.x, p.y, dr.x, dr.y) < 64) {
      C.drops.splice(i, 1); C.shards++;
      p.essence += 1; p.coins += 8; p.earned += 8;
      burst(dr.x, dr.y - 20, '#ffb35c', 30, 170);
      sfx('shard'); gainXp(6, 'colossus-shard');
      toast(`🏮 Ember shard from Tallow's shoulder: +1 essence, +8 coins (shards ${C.shards}).`, 3.4);
      if (C.shards >= 10) achieve('colossus-shard-10', 'Walking His Trail');
    }
  }
  // Nothing with teeth stands in his shadow.
  for (const m of mobs) {
    const md = dist(m.x, m.y, C.x, C.y);
    if (md < 430 && md > 1) {
      m.windup = 0;
      const nx = m.x + (m.x - C.x) / md * 105 * dt, ny = m.y + (m.y - C.y) / md * 105 * dt;
      if (!isWater(nx, ny)) { m.x = nx; m.y = ny; }
    }
  }
  if (!C.seen && dist(p.x, p.y, C.x, C.y) < 950) {
    C.seen = true;
    toast('🏮 Something vast is walking the vale — Tallow, the Walking Lantern. E at his foot to climb aboard.', 5.5);
    sfx('lantern');
    achieve('colossus-seen', 'The Walking Lantern');
  }
  if (C.riding) {
    p.x = C.x + 64; p.y = C.y - 322 + Math.sin(C.phase) * 5;
    p.vx = 0; p.vy = 0; p.moving = false; p.facing = C.facing;
    p.angle = Math.atan2(dy, dx);
  }
}
function drawColossusPrint(fp, time) {
  const a = clamp(1 - fp.t / 90, 0, 1);
  ctx.save(); ctx.translate(fp.x, fp.y); ctx.scale(fp.side, 1);
  ctx.fillStyle = `rgba(255,196,96,${0.30 * a})`;
  ctx.beginPath(); ctx.ellipse(0, 0, 34, 15, 0.25, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = `rgba(255,226,160,${0.5 * a})`;
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(-20 + i * 13, -13 - (i % 2) * 4, 5.5, 0, Math.PI * 2); ctx.fill(); }
  // Flowers bloom in the print.
  for (let i = 0; i < 5; i++) {
    const fx = -22 + i * 11, fy = 6 + Math.sin(i * 2.4 + fp.x) * 5;
    ctx.fillStyle = ['#ffd9e8', '#fff3b0', '#c9b8ff'][i % 3];
    ctx.globalAlpha = a;
    ctx.beginPath(); ctx.arc(fx, fy, 3.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore(); ctx.globalAlpha = 1;
}
function drawColossus(time, lit) {
  const C = state.colossus;
  const bob = Math.abs(Math.sin(C.phase)) * 7;
  const zone = zoneAt(C.x, C.y);
  ctx.save(); ctx.translate(C.x, C.y);
  // Long shadow: the giant reads from half a region away.
  ctx.fillStyle = 'rgba(24,20,30,0.32)';
  ctx.beginPath(); ctx.ellipse(120, 52, 300, 42, 0.06, 0, Math.PI * 2); ctx.fill();
  if (lit || C.riding) {
    const gr = ctx.createRadialGradient(0, -360, 10, 0, -360, 430);
    gr.addColorStop(0, 'rgba(255,214,130,0.42)'); gr.addColorStop(1, 'rgba(255,214,130,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, -360, 430, 0, Math.PI * 2); ctx.fill();
  }
  ctx.scale(C.facing, 1);
  const stone = '#96917f', stoneD = '#716c5c', stoneL = '#b8b2a0', moss = '#5f9e52';
  // Legs: two stone pillars trading strides, slab feet.
  for (const side of [-1, 1]) {
    const lift = Math.max(0, Math.sin(C.phase + (side > 0 ? 0 : Math.PI))) * 30;
    const lx = side * 62 + Math.sin(C.phase + (side > 0 ? 0 : Math.PI)) * 26;
    ctx.fillStyle = side < 0 ? stoneD : stone;
    ctx.beginPath(); ctx.roundRect(lx - 34, -196 - bob, 68, 196 - lift, 18); ctx.fill();
    ctx.fillStyle = stoneL;
    ctx.beginPath(); ctx.roundRect(lx - 34, -196 - bob, 20, 150 - lift, 10); ctx.fill();
    ctx.fillStyle = moss;
    ctx.beginPath(); ctx.ellipse(lx + 16, -120 - bob, 20, 12, 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(lx - 12, -64 - lift * 0.4, 15, 9, -0.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = stoneD;
    ctx.beginPath(); ctx.roundRect(lx - 46, -34 - lift, 104, 36, 12); ctx.fill();
    ctx.fillStyle = stoneL;
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(lx + 34 + i * 4, -8 - lift, 7 - i, 0, Math.PI * 2); ctx.fill(); }
  }
  // Torso: tapered stone, moss, cracks, a burning heart-lantern.
  ctx.fillStyle = stone;
  ctx.beginPath();
  ctx.moveTo(-108, -188 - bob); ctx.lineTo(108, -188 - bob);
  ctx.lineTo(128, -318 - bob); ctx.lineTo(-128, -318 - bob);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = stoneL;
  ctx.beginPath();
  ctx.moveTo(-108, -188 - bob); ctx.lineTo(-52, -188 - bob);
  ctx.lineTo(-70, -318 - bob); ctx.lineTo(-128, -318 - bob);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(40,38,34,0.5)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-88, -300 - bob); ctx.lineTo(-64, -262 - bob); ctx.lineTo(-82, -228 - bob); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(96, -306 - bob); ctx.lineTo(78, -270 - bob); ctx.lineTo(94, -240 - bob); ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.fillStyle = moss;
  for (const [mx, my, mr] of [[-96, -306, 30], [88, -292, 24], [-40, -200, 20], [52, -206, 16]]) {
    ctx.beginPath(); ctx.ellipse(mx, my - bob, mr, mr * 0.45, 0.2, 0, Math.PI * 2); ctx.fill();
  }
  // Belt of hanging mini-lanterns, swaying with the stride.
  ctx.strokeStyle = '#4a3a28'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(-112, -196 - bob); ctx.lineTo(112, -196 - bob); ctx.stroke();
  for (let i = 0; i < 5; i++) {
    const hx = -84 + i * 42, sway = Math.sin(time * 2.1 + i * 1.3) * 5;
    ctx.strokeStyle = '#4a3a28'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(hx, -196 - bob); ctx.lineTo(hx + sway, -172 - bob); ctx.stroke();
    ctx.fillStyle = ['#ffb35c', '#ff8a9a', '#8fd0ff', '#b8e986', '#ffd873'][i];
    ctx.beginPath(); ctx.roundRect(hx + sway - 9, -172 - bob, 18, 24, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,240,200,0.9)';
    ctx.beginPath(); ctx.arc(hx + sway, -160 - bob, 4.5, 0, Math.PI * 2); ctx.fill();
  }
  // Heart-lantern in the chest.
  const heart = 1 + Math.sin(time * 3.2) * 0.08;
  ctx.fillStyle = '#3a3428';
  ctx.beginPath(); ctx.roundRect(-34, -292 - bob, 68, 78, 14); ctx.fill();
  ctx.fillStyle = '#ffca6a';
  ctx.beginPath(); ctx.roundRect(-26, -284 - bob, 52, 62, 10); ctx.fill();
  ctx.fillStyle = '#fff0c0';
  ctx.beginPath(); ctx.ellipse(0, -252 - bob, 13 * heart, 20 * heart, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#3a3428'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(0, -292 - bob); ctx.lineTo(0, -214 - bob); ctx.stroke();
  // Arms: long stone, swinging against the legs; the far hand
  // carries the great bell.
  for (const side of [-1, 1]) {
    const swing = Math.sin(C.phase + (side > 0 ? Math.PI : 0)) * 30;
    const sx = side * 128, sy = -308 - bob;
    const hx = sx + side * 34 + swing, hy = -128 - bob + Math.abs(swing) * 0.3;
    ctx.strokeStyle = side < 0 ? stoneD : stone; ctx.lineWidth = 46; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(sx + side * 52, -220 - bob, hx, hy); ctx.stroke();
    ctx.strokeStyle = moss; ctx.lineWidth = 12;
    ctx.beginPath(); ctx.moveTo(sx + side * 18, sy + 26); ctx.lineTo(sx + side * 40, sy + 62); ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.fillStyle = stoneD;
    ctx.beginPath(); ctx.ellipse(hx, hy + 12, 30, 24, 0.2 * side, 0, Math.PI * 2); ctx.fill();
    if (side < 0) { // the great bell
      const ringAmp = state.elapsed < C.bellAt - 17 ? 0.5 : 0.14;
      const ba = Math.sin(time * 2.6) * ringAmp;
      ctx.save(); ctx.translate(hx, hy + 26); ctx.rotate(ba);
      ctx.fillStyle = '#d9a441';
      ctx.beginPath();
      ctx.moveTo(-30, 44); ctx.quadraticCurveTo(-26, 2, -10, -8);
      ctx.lineTo(10, -8); ctx.quadraticCurveTo(26, 2, 30, 44);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#b9822e'; ctx.fillRect(-32, 42, 64, 10);
      ctx.fillStyle = '#8a5f1e'; ctx.beginPath(); ctx.arc(0, 58, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,240,200,0.75)'; ctx.fillRect(-16, 2, 8, 34);
      ctx.restore();
    }
  }
  // Shoulder deck: planks, railing, string lanterns, a traveller's
  // crate — room for one lantern-bearer and the whole horizon.
  ctx.fillStyle = '#8a5f36';
  ctx.beginPath(); ctx.roundRect(-150, -338 - bob, 300, 22, 8); ctx.fill();
  ctx.strokeStyle = 'rgba(90,60,32,0.7)'; ctx.lineWidth = 2.4;
  for (let i = 1; i < 7; i++) { ctx.beginPath(); ctx.moveTo(-150 + i * 43, -338 - bob); ctx.lineTo(-150 + i * 43, -316 - bob); ctx.stroke(); }
  ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  for (const px of [-142, -96, 96, 142]) { ctx.beginPath(); ctx.moveTo(px, -338 - bob); ctx.lineTo(px, -378 - bob); ctx.stroke(); }
  ctx.beginPath(); ctx.moveTo(-142, -378 - bob); ctx.lineTo(-52, -378 - bob); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(52, -378 - bob); ctx.lineTo(142, -378 - bob); ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.fillStyle = '#a8763c';
  ctx.beginPath(); ctx.roundRect(-138, -372 - bob, 40, 34, 5); ctx.fill();
  ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-138, -372 - bob); ctx.lineTo(-98, -338 - bob); ctx.stroke();
  // Region scarf streaming from the deck post.
  ctx.fillStyle = zone ? zone.color : '#e8843c';
  ctx.beginPath();
  ctx.moveTo(-142, -378 - bob);
  ctx.quadraticCurveTo(-196, -392 - bob + Math.sin(time * 3.4) * 9, -238, -372 - bob + Math.sin(time * 3.4 + 1) * 13);
  ctx.quadraticCurveTo(-196, -362 - bob + Math.sin(time * 3.4) * 7, -142, -356 - bob);
  ctx.closePath(); ctx.fill();
  // Head: the great lantern itself — cage, glass, flame, kind eyes.
  const hy = -402 - bob;
  ctx.strokeStyle = '#3a3428'; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.arc(0, hy - 62, 30, Math.PI, 0); ctx.stroke();
  ctx.fillStyle = '#3a3428';
  ctx.beginPath(); ctx.moveTo(-62, hy - 44); ctx.lineTo(0, hy - 86); ctx.lineTo(62, hy - 44); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#d9a441'; ctx.beginPath(); ctx.arc(0, hy - 88, 9, 0, Math.PI * 2); ctx.fill();
  const flame = 1 + Math.sin(time * 5.1) * 0.07;
  ctx.fillStyle = '#ffca6a';
  ctx.beginPath(); ctx.roundRect(-48, hy - 44, 96, 104, 16); ctx.fill();
  ctx.fillStyle = '#ffe2a0';
  ctx.beginPath(); ctx.ellipse(0, hy + 12, 30 * flame, 42 * flame, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff6da';
  ctx.beginPath(); ctx.ellipse(0, hy + 22, 15 * flame, 24 * flame, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#4a3418';
  ctx.beginPath(); ctx.ellipse(-17, hy - 6, 6, 9, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(17, hy - 6, 6, 9, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#4a3418'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(0, hy + 26, 17, 0.25, Math.PI - 0.25); ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.strokeStyle = '#3a3428'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.roundRect(-48, hy - 44, 96, 104, 16); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-48, hy - 8); ctx.lineTo(48, hy - 8); ctx.stroke();
  ctx.fillStyle = '#3a3428'; ctx.fillRect(-56, hy + 58, 112, 14);
  // Birds circle the lantern head.
  ctx.strokeStyle = 'rgba(40,60,70,0.85)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const a = time * 0.55 + i * 2.1;
    const bx = Math.cos(a) * 150, by = hy - 58 + Math.sin(a) * 26;
    const flap = Math.sin(time * 9 + i * 2) * 6;
    ctx.beginPath();
    ctx.moveTo(bx - 13, by - flap); ctx.quadraticCurveTo(bx - 4, by + 3, bx, by);
    ctx.quadraticCurveTo(bx + 4, by + 3, bx + 13, by - flap);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  ctx.restore();
  // Name pill, unflipped.
  const label = `🏮 TALLOW · THE WALKING LANTERN → ${colossusNextStop().name}`;
  ctx.font = '800 14px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 24;
  ctx.globalAlpha *= labelFade(label, C.x, (C.y - 560 - bob) + 14); // Quiet Labels
  ctx.fillStyle = 'rgba(24,18,16,0.74)';
  ctx.beginPath(); ctx.roundRect(C.x - lw / 2, C.y - 560 - bob, lw, 28, 9); ctx.fill();
  ctx.fillStyle = '#ffd873'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, C.x, C.y - 545 - bob); ctx.globalAlpha = 1;
}


// Vale Railway: civilization lays iron. One line stitches the vale together
// — Steppe Town, Ember Village, Windmill Hill, the World Tree, Mist Harbor
// — over a trestle bridge south of the River Bridge. Raise it at the Ember
// station plot with the timber and iron you gathered; the Lantern Express
// then runs the line forever, stopping at every station, paying station tax
// into the village fund, and carrying you between regions faster than any
// cart. Push-pull working: the locomotive stays at the harbor end, cars
// lead on the way back, the way real branch lines run.
const RAIL_ROUTE_PTS = [[800,3020],[940,2900],[1120,2780],[1280,2560],[1520,2330],[1580,2050],[1700,1980],[1720,1680],[1610,1470],[1900,1620],[2176,1905],[2450,1800],[2620,1700],[2900,1980],[3120,2400]];
const RAIL_STATIONS = [
  { id: 'steppe', name: 'Steppe Town Station', x: 1120, y: 2780, pt: 2, color: '#e8a13c' },
  { id: 'ember', name: 'Ember Village Station', x: 1520, y: 2330, pt: 4, color: '#e8843c' },
  { id: 'windmill', name: 'Windmill Hill Station', x: 1610, y: 1470, pt: 8, color: '#d9a441' },
  { id: 'grove', name: 'World Tree Station', x: 2620, y: 1700, pt: 12, color: '#4fae62' },
  { id: 'harbor', name: 'Mist Harbor Station', x: 3120, y: 2400, pt: 14, color: '#3c7ea8' },
];
const RAIL_COST = { coins: 260, cost: { timber: 8, iron: 6 } };
const railRoute = makeRoute(RAIL_ROUTE_PTS);
for (const st of RAIL_STATIONS) st.s = railRoute.cum[st.pt];
const train = { s: RAIL_STATIONS[1].s, dir: 1, pause: 8, speed: 355, x: 1520, y: 2330, dx: 0, dy: -1, phase: 0, stop: 1 };
state.railStations = RAIL_STATIONS; state.train = train; state.railRoutePts = RAIL_ROUTE_PTS;
function placeTrain() {
  const r = routePos(railRoute, clamp(train.s, 0, railRoute.total));
  train.x = r.x; train.y = r.y; train.dx = r.dx * train.dir; train.dy = r.dy * train.dir;
}
placeTrain();
function nextStation() {
  if (train.dir > 0) return RAIL_STATIONS.find((st) => st.s > train.s + 4) || RAIL_STATIONS[RAIL_STATIONS.length - 1];
  return [...RAIL_STATIONS].reverse().find((st) => st.s < train.s - 4) || RAIL_STATIONS[0];
}
function rideFollow() {
  if (!state.trainRiding) return;
  const p = state.player;
  p.x = train.x; p.y = train.y + 4;
  p.angle = Math.atan2(train.dy, train.dx);
  p.facing = train.dx < 0 ? -1 : 1; p.moving = false; p.vx = 0; p.vy = 0;
}
function updateTrain(dt) {
  if (shot || !state.village.railway) { placeTrain(); return; }
  if (train.pause > 0) {
    train.pause -= dt;
    if (train.pause <= 0) {
      if (state.trainRiding) toast(`🚂 Lantern Express departing — next stop ${nextStation().name}. E to alight there.`, 3.4);
      else if (dist(state.player.x, state.player.y, train.x, train.y) < 700) sfx('bell');
    }
    placeTrain(); rideFollow(); return;
  }
  const prev = train.s;
  train.s += train.dir * train.speed * dt;
  train.phase += dt * 11;
  if (rng() < dt * 16) particles.push({
    x: train.x + train.dx * 34 + (rng() - 0.5) * 14, y: train.y - 86,
    vx: -train.dx * 26 + (rng() - 0.5) * 22, vy: -52 - rng() * 34,
    life: 1.1 + rng() * 0.7, max: 1.7, color: 'rgba(242,240,232,0.75)', size: 6 + rng() * 7, grav: -26 });
  for (let i = 0; i < RAIL_STATIONS.length; i++) {
    const st = RAIL_STATIONS[i];
    if ((prev < st.s && train.s >= st.s) || (prev > st.s && train.s <= st.s)) {
      train.s = st.s; train.pause = 7; train.stop = i;
      if (i === 0) train.dir = 1;
      if (i === RAIL_STATIONS.length - 1) train.dir = -1;
      const tax = 3 + state.village.outposts.length * 2 + (hasTech('skytrade') ? 3 : 0);
      state.player.coins += tax; state.player.earned += tax;
      if (state.trainRiding || dist(state.player.x, state.player.y, st.x, st.y) < 900) {
        sfx('bell');
        toast(`🚂 Lantern Express at ${st.name} — station tax +${tax} coins${state.trainRiding ? ' · E to alight' : ''}`, 3.8);
      }
      break;
    }
  }
  placeTrain(); rideFollow();
}

let birdTimer = 6, wispTimer = 3, toastLock = 0;

const input = makeInput(canvas, startAudio);
function toast(text, secs = 3.2) { state.toast = { text, until: perfNow() + secs }; }
function perfNow() { return performance.now() / 1000; }
function setObjective(x, y, label) { state.objective = { x, y }; state.objectiveLabel = label; }
function questObjective() {
  const q = QUESTS[state.questIndex];
  if (!q) { setObjective(884, 2057, 'Free roam — the valley is yours'); return; }
  if (q.id === 'lanterns') {
    state.questCount = lanterns.slice(0, 3).filter((l) => l.lit).length;
    const next = lanterns.slice(0, 3).find((l) => !l.lit);
    if (next) { setObjective(next.x, next.y, `Light the road lanterns (${state.questCount}/3)`); return; }
  }
  if (q.id === 'shards') {
    state.questCount = Math.min(5, loot.shards.filter((s) => s.taken).length);
    const near = loot.shards.filter((s) => !s.taken).sort((a, b) =>
      dist(a.x, a.y, state.player.x, state.player.y) - dist(b.x, b.y, state.player.x, state.player.y))[0];
    if (near) { setObjective(near.x, near.y, `Gather star shards (${state.questCount}/5)`); return; }
  }
  if (q.id === 'build') {
    state.questCount = Math.min(3, state.village.built.length);
    setObjective(884, 2057, `Build village buildings (${state.questCount}/3) — gather, hunt, trade`); return;
  }
  if (q.id === 'stars') {
    setObjective(884, 1760, state.village.built.includes('rocket') ? 'Launch the Star Rocket at the pad' : 'Build the Star Rocket north of the village'); return;
  }
  if (q.id === 'delivery' && !state.cart.mounted) {
    setObjective(state.cart.x, state.cart.y, 'Fetch the wind cart — the crate is loaded'); return;
  }
  const l = landmarkById(q.target);
  setObjective(l.x, l.y, q.hint);
}
function advanceQuest(dialogName, dialogText) {
  sfx('quest');
  state.questIndex++; state.questCount = 0;
  gainXp(30, 'quest');
  const nq = QUESTS[state.questIndex];
  if (nq) state.chapterCard = { kicker: `Chapter ${state.questIndex + 1} of 9`, title: nq.title, t: 3.2 };
  if (dialogName) state.dialog = { name: dialogName, text: dialogText };
  const q = QUESTS[state.questIndex];
  if (q) toast('New quest: ' + q.title, 3.6);
  questObjective();
  if (q && q.id === 'lanterns' && lanterns.slice(0, 3).every((l) => l.lit)) {
    advanceQuest('Bram the Miller', 'The road glows already! Now — star shards fell by the observatory. Nia needs five to mend the beacon lens.');
  } else if (q && q.id === 'shards' && loot.shards.filter((s) => s.taken).length >= 5) {
    state.cart.cargo = true;
    advanceQuest('Astrologer Nia', 'Five shards already gathered — the lens will sing again. Mira has loaded the wind cart in the village for Mist Harbor. Ride!');
  }
}
// VFX language (five rules, kept honest in code): gameplay first — every
// telegraph edge sits exactly on its real hit area, flat on the ground;
// value and colour build the focus — danger is the brightest, most
// saturated thing on screen, never 0% or 100% lightness/saturation;
// shape language — one clean silhouette, one clear direction, no noise;
// timing — anticipation, burst, dissipate, residue capped so effects
// never bury the next decision; tiers — basic < skill < ultimate in
// size, edge weight and particle count, so power reads before numbers.
const VFX = {
  danger: 'hsl(4, 72%, 52%)', dangerSoft: 'hsla(4, 72%, 52%, 0.20)',
  skill: 'hsl(28, 80%, 55%)', basic: 'hsl(45, 70%, 60%)',
  groundSquash: 0.42, // world circle -> ground ellipse, same squash everywhere
  residueCap: 0.9, particleCap: 420,
  tiers: { basic: { edge: 3, fill: 0.10 }, skill: { edge: 4.5, fill: 0.16 }, ult: { edge: 7, fill: 0.24 } },
};
function drawGroundTelegraph(ctx, x, y, radius, progress, tier = 'skill') {
  // Flat on the ground, edge exactly on the hit radius; fill sweeps in
  // with the windup so the burst frame is readable before it lands.
  const t = VFX.tiers[tier], ry = radius * VFX.groundSquash;
  ctx.save();
  ctx.fillStyle = VFX.dangerSoft; ctx.globalAlpha = 0.45 + progress * 0.55;
  ctx.beginPath(); ctx.ellipse(x, y, radius, ry, 0, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1; ctx.strokeStyle = VFX.danger; ctx.lineWidth = t.edge;
  ctx.beginPath(); ctx.ellipse(x, y, radius, ry, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'hsla(40, 85%, 72%, 0.9)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(x, y, radius * progress, ry * progress, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}
function drawChargeLane(ctx, x, y, angle, length, width, progress, tier = 'skill') {
  // Directional lane: width is twice the contact radius, aim locked at
  // windup start and honoured on release — the shape never lies.
  const t = VFX.tiers[tier], hw = width / 2;
  ctx.save(); ctx.translate(x, y); ctx.rotate(angle); ctx.scale(1, VFX.groundSquash + 0.35);
  ctx.fillStyle = VFX.dangerSoft; ctx.globalAlpha = 0.5 + progress * 0.5;
  ctx.beginPath(); ctx.roundRect(0, -hw, length, width, hw); ctx.fill();
  ctx.globalAlpha = 1; ctx.strokeStyle = VFX.danger; ctx.lineWidth = t.edge;
  ctx.beginPath(); ctx.roundRect(0, -hw, length, width, hw); ctx.stroke();
  ctx.strokeStyle = 'hsla(40, 85%, 72%, 0.95)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  for (let i = 1; i <= 3; i++) { const cx = length * (0.3 + i * 0.2) * progress; ctx.beginPath(); ctx.moveTo(cx - 14, -hw * 0.45); ctx.lineTo(cx + 6, 0); ctx.lineTo(cx - 14, hw * 0.45); ctx.stroke(); }
  ctx.restore();
}
function burst(x, y, color, n = 16, speed = 130) {
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, v = speed * (0.3 + rng() * 0.9);
    const life = Math.min(VFX.residueCap, 0.45 + rng() * 0.45); // residue cap: dissipate, never linger
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, life, max: life, color, size: 2.5 + rng() * 3.5, grav: 190 });
  }
  if (particles.length > VFX.particleCap) particles.splice(0, particles.length - VFX.particleCap);
}
function launchFirework(x, y) {
  const colors = ['#ffd873', '#ff9db0', '#9fd8ff', '#b8f0c0', '#e8b8ff'];
  fireworks.push({ x, y, vy: -430 - rng() * 130, color: colors[Math.floor(rng() * colors.length)], phase: 'rise' });
}

// ---- Collision: soft circles for buildings and trees, water you cannot walk.
const colliders = [
  ...HOUSES.map((h) => ({ x: h.x, y: h.y - 8, r: h.w * 0.42 })),
  { x: 1462, y: 1343, r: 52 }, { x: 2346, y: 850, r: 58 }, { x: 2788, y: 1581, r: 46 },
  { x: 3111, y: 646, r: 70 }, { x: 731, y: 765, r: 40 }, { x: 3774, y: 1105, r: 88 },
  ...nature.trees.map((t) => ({ x: t.x, y: t.y - 4, r: 13 * t.s })),
];
function onBridgeOrDock(x, y) {
  const onBridge = (Math.abs(x - 2176) < 200 && Math.abs(y - 1836) < 60)
    || (Math.abs(x - 1743) < 115 && Math.abs(y - 940) < 55);
  const onPier = x > 3488 && x < 3558 && y > 2310 && y < 2590;
  const onDock = (x > 3460 && x < 3700 && y > 2530 && y < 2590) || onPier;
  return onBridge || onDock;
}
function walkable(x, y) {
  if (x < 46 || y < 70 || x > WORLD.w - 46 || y > WORLD.h - 40) return false;
  if (state.balloon.boarded || state.dragon.riding) return true; // sky: land, water and roofs all pass below
  if (state.dive.active) return isWater(x, y); // under: only the drowned streets
  if (state.boat.boarded) return isWater(x, y);
  if (isWater(x, y) && !onBridgeOrDock(x, y) && !onPastBridge(x, y)) return false;
  return true;
}
function inCollider(x, y, radius) {
  return colliders.some((c) => dist(x, y, c.x, c.y) < c.r + radius);
}
function collide(p, radius) {
  const ox = p.x, oy = p.y;
  const townHouses = OUTPOSTS.filter(outpostFounded).flatMap((o) => [
    { x: o.x - 135, y: o.y - 14, r: 37 }, { x: o.x + 135, y: o.y - 22, r: 34 }]);
  const wonderBases = WONDERS.filter((w) => wonderBuilt(w.id))
    .map((w) => ({ x: w.x, y: w.y - 10, r: w.id === 'lighthouse' ? 42 : 66 }));
  const towerBases = state.village.watch ? WATCH_TOWERS.map((t) => ({ x: t.x, y: t.y - 6, r: 36 })) : [];
  const homeBase = state.home.stage ? [{ x: HOMESTEAD.x, y: HOMESTEAD.y - 10, r: HOME_STAGES[state.home.stage - 1].w * 0.34 }] : [];
  const starportBase = state.colony.stage ? [{ x: STARPORT.x, y: STARPORT.y - 24, r: 118 }] : [];
  for (const c of [...colliders, ...townHouses, ...wonderBases, ...towerBases, ...homeBase, ...starportBase]) {
    const d = dist(p.x, p.y, c.x, c.y), min = c.r + radius;
    if (d > 0.01 && d < min) {
      p.x = c.x + (p.x - c.x) / d * min;
      p.y = c.y + (p.y - c.y) / d * min;
    }
  }
  p.x = clamp(p.x, 46, WORLD.w - 46); p.y = clamp(p.y, 70, WORLD.h - 40);
  if (!walkable(p.x, p.y)) { p.x = ox; p.y = oy; }
}
function findDrySpot(cx, cy, rMin, rMax, steps = 16) {
  for (let r = rMin; r <= rMax; r += 24) {
    for (let a = 0; a < steps; a++) {
      const lx = cx + Math.cos(a * Math.PI * 2 / steps) * r;
      const ly = cy + Math.sin(a * Math.PI * 2 / steps) * r;
      if (lx > 46 && ly > 70 && lx < WORLD.w - 46 && ly < WORLD.h - 40
        && (!isWater(lx, ly) || onBridgeOrDock(lx, ly)) && !inCollider(lx, ly, 16)) return { x: lx, y: ly };
    }
  }
  return null;
}

// ---- Interaction: one E key, context decides what it means.
function nearestInteract() {
  if (state.fishing) return null;
  const p = state.player;
  if (state.dive.active) {
    const site = DIVE_SITES.find((d) => d.id === state.dive.site);
    return { kind: 'surface', label: `🤿 ${site ? site.name : 'The Deep'} · air ${Math.ceil(state.dive.air)}s · relics ${relicCount()}/6 — E to surface` };
  }
  if (state.boat.boarded) {
    for (const site of DIVE_SITES) if (dist(p.x, p.y, site.x, site.y) < 170)
      return { kind: 'dive', site, fromBoat: true, label: `E — 🤿 dive ${site.name} (${site.depth}m · ${state.relics.includes(site.id) ? '🦪 pearl bed' : site.icon + ' relic below'} · relics ${relicCount()}/6)` };
    if (findDrySpot(p.x, p.y, 90, 130, 12)) return { kind: 'ashore', label: 'E — step ashore' };
    return { kind: 'fish', label: 'E — fish from the boat' };
  }
  if (state.balloon.boarded || state.dragon.riding) {
    for (const i of SKY_ISLES) if (dist(p.x, p.y, i.x, i.y) < i.r + 70) {
      if (!state.skyLit.includes(i.id))
        return { kind: 'skyisle', isle: i, label: `E — light the ${i.name} sky lantern ☁ (${skyLitCount()}/5 lit)` };
      if (i.cd <= 0)
        return { kind: 'skyisle', isle: i, label: `E — gather sky crystals on ${i.name} 💎 (+2 crystal stock, +1 essence)` };
      return { kind: 'skyisle', isle: i, label: `${i.name} crystals regrowing… ${Math.ceil(i.cd)}s — fly on, skyfarer` };
    }
    return (!isWater(p.x, p.y) || onBridgeOrDock(p.x, p.y))
      ? { kind: 'land', label: state.dragon.riding ? 'E — land Pyra 🐲 (Space = fire breath)' : 'E — land the balloon' }
      : { kind: 'land', label: 'Over water — fly to land to descend' };
  }
  if (state.colossus.riding) return { kind: 'colossus-off', label: colossusLabel() };
  if (state.cable.riding) {
    const l = CABLEWAYS.find((q) => q.id === state.cable.riding.id);
    const there = l ? (state.cable.riding.from === 'a' ? l.bName : l.aName) : '';
    return { kind: 'cable-ride', label: `🚠 Cableway → ${there} · ${Math.floor(state.cable.riding.t * 100)}% — the vale rolls beneath you` };
  }
  if (state.horse.mounted) return { kind: 'horse-off', label: `E — dismount Ember 🐴 (bond ${state.horse.bond} · gallop feeds the bond)` };
  if (state.cart.mounted) return { kind: 'dismount', label: 'E — hop off the wind cart' };
  if (state.trainRiding) {
    return train.pause > 0
      ? { kind: 'rail-alight', label: `E — alight at ${RAIL_STATIONS[train.stop].name} 🚂` }
      : { kind: 'rail-alight', label: `🚂 Lantern Express → ${nextStation().name} · alight at the next stop` };
  }
  if (!state.village.railway && dist(p.x, p.y, RAIL_STATIONS[1].x, RAIL_STATIONS[1].y) < 165)
    return { kind: 'rail-build', label: `E — build the Vale Railway 🚂 (${costText(RAIL_COST.cost, RAIL_COST.coins)} · 5 stations, Steppe→Harbor)` };
  if (state.village.railway && train.pause > 0 && dist(p.x, p.y, train.x, train.y) < 200)
    return { kind: 'rail-board', label: `E — board the Lantern Express 🚂 (next: ${nextStation().name})` };
  if (state.village.railway) for (const st of RAIL_STATIONS)
    if (dist(p.x, p.y, st.x, st.y) < 150)
      return { kind: 'rail-info', station: st, label: `E — ${st.name} 🚉 timetable (Express ${train.pause > 0 ? 'at ' + RAIL_STATIONS[train.stop].name : 'en route to ' + nextStation().name})` };
  if (dist(p.x, p.y, state.dragon.x, state.dragon.y) < 150)
    return state.dragon.tamed
      ? { kind: 'dragon-ride', label: `E — ride Pyra the dragon 🐲 (fly 780 · Space breathes fire · bond ${state.dragon.bond})` }
      : { kind: 'dragon-tame', label: `E — tame Pyra, wyrm of the Heights 🐲 (offer 5 essence · you hold ${p.essence})` };
  if (dist(p.x, p.y, state.horse.x, state.horse.y) < 105) return { kind: 'horse', label: `E — ride Ember the steed 🐴 (gallop 640 · bond ${state.horse.bond})` };
  if (dist(p.x, p.y, state.balloon.x, state.balloon.y) < 110) return { kind: 'balloon', label: 'E — ride the sky balloon (fly anywhere!)' };
  if (dist(p.x, p.y, state.boat.x, state.boat.y) < 150) return { kind: 'board', label: 'E — board the boat' };
  if (dist(p.x, p.y, state.colossus.x, state.colossus.y) < 235) return { kind: 'colossus', label: colossusLabel() };
  for (const hw of HIGHWAYS) if (dist(p.x, p.y, hw.x, hw.y) < 118)
    return state.roads.paved.includes(hw.id)
      ? { kind: 'road-info', hw, label: `E — 🛣 ${hw.name} milestone · paved ${pavedCount()}/7 · tolls ${state.roads.tolls}` }
      : { kind: 'pave-road', hw, label: `E — pave the ${hw.name} 🛣 (${costText(hw.cost, hw.coins)} · +18% travel, lanterns lit)` };
  if (dist(p.x, p.y, MUSEUM.x, MUSEUM.y) < 185) return { kind: 'museum', label: museumLabel() };
  if (dist(p.x, p.y, state.troupe.x, state.troupe.y) < 175) return { kind: 'troupe', label: troupeLabel() };
  for (const l of AQUEDUCTS) {
    if (dist(p.x, p.y, l.ax, l.ay) < 115) return { kind: 'aqua', line: l, end: 'a', label: aquaLabel(l, 'a') };
    if (dist(p.x, p.y, l.bx, l.by) < 115) return { kind: 'aqua', line: l, end: 'b', label: aquaLabel(l, 'b') };
  }
  for (const a of APIARIES) if (dist(p.x, p.y, a.x, a.y) < 125) return { kind: 'apiary', apiary: a, label: apiaryLabel(a) };
  for (const o of ORCHARDS) if (dist(p.x, p.y, o.x, o.y) < 165) return { kind: 'orchard', orchard: o, label: orchardLabel(o) };
  for (const r of RANCHES) if (dist(p.x, p.y, r.x, r.y) < 175) return { kind: 'ranch', ranch: r, label: ranchLabel(r) };
  for (const m of MINES) if (dist(p.x, p.y, m.x, m.y) < 175) return { kind: 'mine', mine: m, label: mineLabel(m) };
  for (const m of METEO_STATIONS) if (dist(p.x, p.y, m.x, m.y) < 185) return { kind: 'meteo', meteo: m, label: meteoLabel(m) };
  for (const w of WEAVE_SHOPS) if (dist(p.x, p.y, w.x, w.y) < 185) return { kind: 'weave', weave: w, label: weaveLabel(w) };
  for (const k of KILNS) if (dist(p.x, p.y, k.x, k.y) < 185) return { kind: 'kiln', kiln: k, label: kilnLabel(k) };
  for (const k of PRESSES) if (dist(p.x, p.y, k.x, k.y) < 185) return { kind: 'press', press: k, label: pressLabel(k) };
  for (const k of GLASSWORKS) if (dist(p.x, p.y, k.x, k.y) < 185) return { kind: 'glass', glass: k, label: glassLabel(k) };
  for (const k of INNS) if (dist(p.x, p.y, k.x, k.y) < 185) return { kind: 'inn', inn: k, label: innLabel(k) };
  for (const k of SAWMILLS) if (dist(p.x, p.y, k.x, k.y) < 185) return { kind: 'saw', saw: k, label: sawLabel(k) };
  for (const k of DYE_WORKS) if (dist(p.x, p.y, k.x, k.y) < 185) return { kind: 'dye', dye: k, label: dyeLabel(k) };
  for (const k of CHANDLERIES) if (dist(p.x, p.y, k.x, k.y) < 185) return { kind: 'chandle', chandle: k, label: chandleLabel(k) };
  for (const k of TANNERIES) if (dist(p.x, p.y, k.x, k.y) < 185) return { kind: 'tan', tan: k, label: tanLabel(k) };
  for (const k of BREWERIES) if (dist(p.x, p.y, k.x, k.y) < 185) return { kind: 'brew', brew: k, label: brewLabel(k) };
  for (const k of BATHHOUSES) if (dist(p.x, p.y, k.x, k.y) < 185) return { kind: 'bath', bath: k, label: bathLabel(k) };
  for (const k of GLASSHOUSES) if (dist(p.x, p.y, k.x, k.y) < 185) return { kind: 'glasshouse', glasshouse: k, label: glasshouseLabel(k) };
  for (const k of SMOKEHOUSES) if (dist(p.x, p.y, k.x, k.y) < 185) return { kind: 'smoke', smoke: k, label: smokeLabel(k) };
  for (const k of BELL_TOWERS) if (dist(p.x, p.y, k.x, k.y) < 185) return { kind: 'bell', bell: k, label: bellLabel(k) };
  for (const k of SKY_LANTERNS) if (dist(p.x, p.y, k.x, k.y) < 185) return { kind: 'newyear', newyear: k, label: newyearLabel(k) };
  for (const k of KITE_FIELDS) if (dist(p.x, p.y, k.x, k.y) < 185) return { kind: 'kite', kite: k, label: kiteLabel(k) };
  for (const k of ICE_HOUSES) if (dist(p.x, p.y, k.x, k.y) < 185) return { kind: 'ice', ice: k, label: iceLabel(k) };
  for (const h of HEARTSTONES) if (dist(p.x, p.y, h.x, h.y) < 170) return { kind: 'heart', heart: h, label: heartLabel(h) };
  for (const l of CABLEWAYS) {
    if (dist(p.x, p.y, l.ax, l.ay) < 135) return { kind: 'cable', line: l, end: 'a', label: cableLabel(l, 'a') };
    if (dist(p.x, p.y, l.bx, l.by) < 135) return { kind: 'cable', line: l, end: 'b', label: cableLabel(l, 'b') };
  }
  for (const b of BUILDINGS) if (!state.village.built.includes(b.id) && dist(p.x, p.y, b.x, b.y) < 96) {
    const pr = buildPrice(b);
    return { kind: 'build', building: b, label: `E — build ${b.name} (${pr.coins} coins${b.essence ? ` + ${b.essence} essence` : ''}${pr.use ? ` + ${pr.use}${RES_ICON[b.mat.res]} stock` : ` · gather ${b.mat.n}${RES_ICON[b.mat.res]} to save ${b.mat.n * b.mat.per}c`})` };
  }
  if (dist(p.x, p.y, FORGE.x, FORGE.y) < 112) {
    if (!state.village.built.includes('smithy'))
      return { kind: 'forge', label: '⚒ Cold forge anvil — build the Lantern Smithy first, then craft blades here' };
    if ((p.gear || 0) >= GEAR.length)
      return { kind: 'forge', label: `E — admire your ${GEAR[GEAR.length - 1].name} ⚔ (max gear · sword dmg ${swordDamage()})` };
    const next = GEAR[p.gear || 0];
    return { kind: 'forge', label: `E — forge ${next.name} ⚔ (${costText(next.cost, next.coins)} · sword dmg ${swordDamage()}→${swordDamage() + 1})` };
  }
  if (dist(p.x, p.y, HEARTH.x, HEARTH.y) < 112) {
    if (!state.village.built.includes('bakery'))
      return { kind: 'cook', label: '🍳 Cold hearth — build the Ember Bakery first, then cook meals here' };
    const r = RECIPES[state.cookIdx % RECIPES.length];
    return { kind: 'cook', recipe: r, label: `E — cook ${r.icon} ${r.name} (${costText(r.cost)} · ${r.buff} · ${r.dur}s) · Q next recipe` };
  }
  for (const w of WONDERS) if (dist(p.x, p.y, w.x, w.y) < 168) {
    if (!wonderBuilt(w.id)) return { kind: 'wonder', wonder: w,
      label: `E — raise the ${w.name} ${w.icon} (${w.coins} coins + ${w.essence} essence + ${w.stockN}${RES_ICON[w.res]} stock · ${w.buff})` };
    return { kind: 'wonder-visit', wonder: w, label: `E — stand in the ${w.name} ${w.icon} (${w.buff})` };
  }
  for (const o of OUTPOSTS) if (dist(p.x, p.y, o.x, o.y) < 132) {
    if (!outpostFounded(o)) return { kind: 'found', outpost: o,
      label: `E — found ${o.name} (${o.coins} coins + ${o.stockN}${RES_ICON[o.res]} stock · +${o.pop} pop, +${o.income}c trade)` };
    return { kind: 'rest', outpost: o, label: `E — rest at ${o.name} (heal)` };
  }
  if (state.village.built.includes('rocket') && state.village.rocket.phase === 'pad' && dist(p.x, p.y, 884, 1760) < 150)
    return { kind: 'launch', label: 'E — LAUNCH the Star Rocket 🚀' };
  for (const c of state.starfall.craters) if (!c.got && dist(p.x, p.y, c.x, c.y) < 104)
    return { kind: 'crater', crater: c,
      label: `E — gather star-metal from the crater ☄ (${state.starfall.gathered}/${state.starfall.craters.length} · +2✦ stock)` };
  for (const c of chests) if (!c.opened && dist(p.x, p.y, c.x, c.y) < 78) return { kind: 'chest', chest: c, label: 'E — open the treasure chest' };
  if (dist(p.x, p.y, WATCH_BELL.x, WATCH_BELL.y) < 96) {
    if (!state.village.watch)
      return { kind: 'watch-build', label: `E — raise the Ember Watchtowers 🏰 (${costText(WATCH_COST.cost, WATCH_COST.coins)} · 4 towers guard the village)` };
    if (state.siege.active)
      return { kind: 'watch', label: `🔔 Night Watch wave ${Math.max(1, state.siege.wave)}/3 — ${siegeLeft()} beasts left · hearthfire ♥${state.village.hearthHp}/10` };
    return { kind: 'watch', label: `E — ring the watch bell 🔔 (Night Watch ${state.village.sieges + 1}: 3 waves defend the hearthfire ♥${state.village.hearthHp}/10)` };
  }
  if (dist(p.x, p.y, HOMESTEAD.x, HOMESTEAD.y) < 158) return { kind: 'home', label: homeLabel() };
  if (dist(p.x, p.y, STARPORT.x, STARPORT.y) < 198) return { kind: 'colony', label: colonyLabel() };
  if (dist(p.x, p.y, BOUNTY_BOARD.x, BOUNTY_BOARD.y) < 104) return { kind: 'bounty', label: bountyLabel() };
  for (const d of DELVES) if (dist(p.x, p.y, d.x, d.y) < 128) return { kind: 'delve', delve: d, label: delveLabel(d) };
  for (const f of FAMILIES) if (dist(p.x, p.y, f.x, f.y) < 122) return { kind: 'lineage', family: f, label: lineageLabel(f) };
  if (dist(p.x, p.y, FLEET_OFFICE.x, FLEET_OFFICE.y) < 140) return { kind: 'fleet', label: fleetLabel() };
  for (const pl of PLANTS) if (dist(p.x, p.y, pl.x, pl.y) < 138) return { kind: 'plant', plant: pl, label: powerLabel(pl) };
  for (const m of MARKETS) if (dist(p.x, p.y, m.x, m.y) < 118) return { kind: 'market', market: m, label: marketLabel(m) };
  for (const r of RACES) if (dist(p.x, p.y, r.x, r.y) < 104) return { kind: 'race', race: r, label: raceLabel(r) };
  for (const f of FESTIVALS) if (dist(p.x, p.y, f.x, f.y) < 150) return { kind: 'festival', festival: f, label: festivalLabel(f) };
  for (const o of POST_OFFICES) if (dist(p.x, p.y, o.x, o.y) < 122) return { kind: 'post', office: o, label: postLabel(o) };
  for (const n of npcs) if (dist(p.x, p.y, n.x, n.y) < 74) return { kind: 'npc', npc: n, label: `E — talk to ${n.name}` };
  for (const c of caravans) if (dist(p.x, p.y, c.x, c.y) < 132) return { kind: 'trade', caravan: c, label: caravanDeal(p).label };
  for (const w of waystones) if (!w.attuned && dist(p.x, p.y, w.x, w.y) < 84) return { kind: 'waystone', stone: w, label: `E — attune the ${w.name}` };
  for (const l of lanterns) if (!l.lit && dist(p.x, p.y, l.x, l.y) < 70) return { kind: 'lantern', lantern: l, label: 'E — light the road lantern' };
  if (dist(p.x, p.y, state.cart.x, state.cart.y) < 92) return { kind: 'mount', label: 'E — ride the wind cart (fast on roads!)' };
  if (dist(p.x, p.y, 2346, 927) < 96 && !state.beaconLit) return { kind: 'beacon', label: 'E — climb Lantern Tower & light the beacon' };
  if (dist(p.x, p.y, 731, 799) < 92) return { kind: 'shrine', label: 'E — ring the shrine bell (heal)' };
  if (dist(p.x, p.y, 2788, 1632) < 110) return { kind: 'tree', label: 'E — rest under the World Tree (heal)' };
  if (dist(p.x, p.y, 3774, 1173) < 120) return { kind: 'cave', label: 'E — listen to the crystals' };
  if (dist(p.x, p.y, 3111, 748) < 110) return { kind: 'observatory', label: 'E — read the star chart' };
  if (dist(p.x, p.y, 680, 1802) < 96 || dist(p.x, p.y, 1173, 1802) < 96) return { kind: 'stall', label: 'E — buy ember-bread (5 coins, heal)' };
  for (const f of FIELDS) if (fieldActive(f)
      && Math.abs(p.x - f.x) < f.w / 2 + 46 && Math.abs(p.y - f.y) < f.h / 2 + 46) {
    return f.growth >= 1
      ? { kind: 'field', field: f, label: `E — harvest ${f.name} ${f.icon} (+${f.coins}c${f.wheat ? ` +${f.wheat}🌾` : ''}${f.essence ? ` +${f.essence}✦` : ''})` }
      : { kind: 'field', field: f, label: `${f.icon} ${f.name} growing… ${Math.floor(f.growth * 100)}%${state.weather === 'rain' ? ' (rain hurries it)' : ''}` };
  }
  for (const site of DIVE_SITES) if (dist(p.x, p.y, site.x, site.y) < 150)
    return { kind: 'dive', site, fromBoat: false, label: `E — 🤿 dive ${site.name} from the shore (${site.depth}m · ${state.relics.includes(site.id) ? '🦪 pearl bed' : site.icon + ' relic below'} · relics ${relicCount()}/6)` };
  for (let a = 0; a < 8; a++) {
    const wx = p.x + Math.cos(a * Math.PI / 4) * 84, wy = p.y + Math.sin(a * Math.PI / 4) * 84;
    if (isWater(wx, wy)) return { kind: 'fish', label: 'E — cast a fishing line' };
  }
  return null;
}

// Side quests: one per region hub, in the WoW manner. Talk to take it,
// the tracker rides in toasts, the reward lands on completion.
const SIDE_QUESTS = {
  'Bram the Miller': { title: 'Sails and Fireflies', kind: 'fireflies', need: 3, reward: 25,
    offer: 'The mill sails turn best at dusk, but I cannot see the ropes. Befriend 3 fireflies for my lanterns?',
    done: 'Look at them glow. The mill thanks you, and so do I.' },
  'Sister Wren': { title: 'Wisps in the Pinewood', kind: 'essence', need: 2, reward: 30,
    offer: 'Night wisps nest between the pines and steal the wish-ribbons. Scatter 2 of them for the shrine?',
    done: 'The ribbons flutter free again. The tree read your wish first.' },
  'Astrologer Nia': { title: 'More Fallen Stars', kind: 'shards', need: 2, reward: 35,
    offer: 'Beyond the five for the lens, two more shards would let me chart the whole valley. Gather 2 extra?',
    done: 'Perfect specimens. Your road is written in a kind constellation.' },
  'Captain Lio': { title: 'Harbor Dues', kind: 'earned', need: 15, reward: 40,
    offer: 'Mist took three boats and the harbor fund is thin. Earn 15 coins out there and I will match them.',
    done: 'Matched, as promised. The harbor owes you a fair wind.' },
  'Old Fen': { title: 'Shade for the Old', kind: 'fireflies', need: 2, reward: 25,
    offer: 'Eighty years under this tree and my eyes are dim. Two fireflies to read by, if you would.',
    done: 'Ahh. Now the old stories glow back at me.' },
  'Shepherd Tam': { title: 'Fish for the Flock', kind: 'fish', need: 3, reward: 30,
    offer: 'Sheep eat grass, I eat fish, and the river bend is right there. Catch 3 fish? E at the water, Space on the green.',
    done: 'Fine fish. The stones approve. Probably.' },
  'Rook': { title: 'Crystal Tuning', kind: 'essence', need: 2, reward: 35,
    offer: 'The cave hums off-key when wisps roost in it. Scatter 2 and hear it sing true.',
    done: 'B-flat. Pure B-flat. You have an ear, traveler.' },
};
// Village civilization: gather people, build, research — stone age to stars.
const BUILDINGS = [
  { id: 'bakery', name: 'Ember Bakery', era: 'Hearth Age', x: 560, y: 2050, coins: 40, essence: 0, pop: 8, mat: { res: 'wheat', n: 6, per: 3 },
    tech: 'Economy: the village earns coins while you adventure' },
  { id: 'smithy', name: 'Lantern Smithy', era: 'Iron Age', x: 1210, y: 2055, coins: 80, essence: 2, pop: 10, mat: { res: 'iron', n: 4, per: 8 },
    tech: 'Technology: the forge opens — craft iron, crystal and star blades' },
  { id: 'school', name: 'Vale School', era: 'Age of Letters', x: 580, y: 2380, coins: 120, essence: 3, pop: 16, mat: { res: 'timber', n: 6, per: 6 },
    tech: 'Generations: children learn the roads — XP gains rise' },
  { id: 'works', name: 'Balloon Works', era: 'Age of Flight', x: 1200, y: 2385, coins: 180, essence: 5, pop: 14, mat: { res: 'timber', n: 8, per: 7 },
    tech: 'Aviation: balloon flies faster, village trades by sky' },
  { id: 'observatory2', name: 'Star Observatory Annex', era: 'Age of Stars', x: 884, y: 2620, coins: 260, essence: 8, pop: 12, mat: { res: 'crystal', n: 4, per: 15 },
    tech: 'Astronomy: star charts reveal every chest on the map' },
  { id: 'rocket', name: 'Star Rocket', era: 'Space Age', x: 884, y: 1760, coins: 400, essence: 12, pop: 20, mat: { res: 'star', n: 3, per: 30 },
    tech: 'Beyond the sky: launch the vale into the future' },
];
function villageEra() {
  const n = state.village.built.length;
  return n === 0 ? 'Stone Age village' : BUILDINGS[n - 1].era;
}
// Technology tree (C): research is no longer just a counter — the school,
// sky isles, starfalls and Night Watch earn research points, and you spend
// them down four branches, stone age to rocketry. Every tech bends a living
// system: crops, gathering, towers, roads, trade, the sky and the launch.
const TECHS = [
  { id: 'agri',      branch: 'Sustenance', icon: '🌾', name: 'Agriculture',    cost: 4,  req: null,     buff: 'crops grow 50% faster' },
  { id: 'irrigation',branch: 'Sustenance', icon: '💧', name: 'Irrigation',     cost: 10, req: 'agri',   buff: 'your harvests yield +2 wheat stock' },
  { id: 'metal',     branch: 'Craft',      icon: '⛏', name: 'Metallurgy',     cost: 5,  req: null,     buff: 'resource nodes yield +1 stock' },
  { id: 'steel',     branch: 'Craft',      icon: '🏰', name: 'Steel Lanterns', cost: 12, req: 'metal',  buff: 'watchtower bolts hit for 2, longer range' },
  { id: 'carto',     branch: 'Roads & Sky',icon: '🧭', name: 'Cartography',    cost: 5,  req: null,     buff: 'wind cart runs 25% faster' },
  { id: 'skytrade',  branch: 'Roads & Sky',icon: '☁', name: 'Sky Trade',      cost: 12, req: 'carto',  buff: 'caravan tax doubled, balloon 15% faster' },
  { id: 'astro',     branch: 'Stars',      icon: '🔭', name: 'Astronomy',      cost: 6,  req: null,     buff: 'sky isles & starfall sweeps +2 research' },
  { id: 'rocketry',  branch: 'Stars',      icon: '🚀', name: 'Rocketry',       cost: 16, req: 'astro',  buff: 'orbit returns +4 essence samples' },
];
function hasTech(id) { return (state.village.techs || []).includes(id); }
// research = spendable points; science = lifetime total (breakthroughs).
function gainResearch(n) { state.village.research += n; state.village.science = (state.village.science || 0) + n; }
function researchTech(t) {
  const v = state.village;
  if (hasTech(t.id)) { toast(`${t.icon} ${t.name} already researched — ${t.buff}.`, 2.6); return; }
  if (t.req && !hasTech(t.req)) {
    const r = TECHS.find((x) => x.id === t.req);
    toast(`🔒 ${t.name} needs ${r.icon} ${r.name} first.`, 2.8); sfx('pop'); return;
  }
  if (v.research < t.cost) {
    toast(`🔬 ${t.name} needs ${t.cost} research — you hold ${v.research}. School, sky isles, starfalls and the Night Watch earn more.`, 3.6); sfx('pop'); return;
  }
  v.research -= t.cost; v.techs.push(t.id);
  sfx('quest'); gainXp(15, 'tech');
  for (let i = 0; i < 3; i++) launchFirework(884 + (i - 1) * 300, 1980);
  toast(`🔬 ${t.branch}: ${t.icon} ${t.name} researched (${v.techs.length}/8) — ${t.buff}!`, 5);
  if (v.techs.length >= TECHS.length) achieve('all-techs', 'From Stone to Stars');
}
// Hero talents (P): levels stop being just a number — every level past the
// first earns a talent point to spend down three paths (Blade, Lantern,
// Wayfarer), three tiers each. Every talent bends a living system: sword
// damage, combo, dodge, hearts, XP, essence drops, foot speed, coin loot
// and gathered stock. The village researches; the bearer grows.
const TALENTS = [
  { id: 'keen',     path: 'Blade',    tier: 1, icon: '⚔️', name: 'Keen Edge',     req: null,     buff: 'sword damage +1' },
  { id: 'combo',    path: 'Blade',    tier: 2, icon: '🔥', name: 'Combo Keeper',  req: 'keen',   buff: 'combo lasts 4.5s, bonus coins richer' },
  { id: 'perfect',  path: 'Blade',    tier: 3, icon: '🌀', name: 'Perfect Form',  req: 'combo',  buff: 'dodge roll costs half stamina, perfect dodge pays double XP' },
  { id: 'heart',    path: 'Lantern',  tier: 1, icon: '❤️', name: 'Dawn Heart',    req: null,     buff: '+2 max hearts, healed now' },
  { id: 'bright',   path: 'Lantern',  tier: 2, icon: '🏮', name: 'Bright Lantern',req: 'heart',  buff: 'all XP +20%' },
  { id: 'soul',     path: 'Lantern',  tier: 3, icon: '✨', name: 'Soul Lantern',  req: 'bright', buff: 'beasts drop essence far more often' },
  { id: 'swift',    path: 'Wayfarer', tier: 1, icon: '🥾', name: 'Swift Boots',   req: null,     buff: 'walk, sprint and swim 14% faster' },
  { id: 'pockets',  path: 'Wayfarer', tier: 2, icon: '🪙', name: 'Deep Pockets',  req: 'swift',  buff: 'coin loot and pickups pay more' },
  { id: 'gatherer', path: 'Wayfarer', tier: 3, icon: '🧺', name: 'Vale Gatherer', req: 'pockets',buff: 'resource nodes yield +1 village stock' },
];
function hasTalent(id) { return (state.talents || []).includes(id); }
function talentPoints() { return Math.max(0, state.player.level - 1 - (state.talents || []).length); }
function learnTalent(t) {
  if (hasTalent(t.id)) { toast(`${t.icon} ${t.name} already learned — ${t.buff}.`, 2.6); return; }
  if (t.req && !hasTalent(t.req)) {
    const r = TALENTS.find((x) => x.id === t.req);
    toast(`🔒 ${t.name} needs ${r.icon} ${r.name} first.`, 2.8); sfx('pop'); return;
  }
  if (talentPoints() < 1) {
    toast(`★ ${t.name} needs a talent point — level up to earn one (Lv ${state.player.level}, ${(state.talents || []).length}/9 learned).`, 3.6); sfx('pop'); return;
  }
  state.talents.push(t.id);
  if (t.id === 'heart') { state.player.maxHp += 2; state.player.hp = Math.min(state.player.maxHp, state.player.hp + 2); }
  sfx('quest'); burst(state.player.x, state.player.y - 60, '#ffd873', 44, 240);
  toast(`★ Talent: ${t.path} ${t.icon} ${t.name} (${state.talents.length}/9) — ${t.buff}!`, 5);
  if (state.talents.length >= TALENTS.length) achieve('all-talents', 'Lantern Ascendant');
}
// Gather-build loop: stockpiled regional materials pay part of a building's
// coin cost — wheat for the bakery, iron for the smithy, star-metal for the
// rocket. Gathering across the vale literally builds the village cheaper.
function buildPrice(b) {
  const have = Math.min(state.village.stock[b.mat.res] || 0, b.mat.n);
  return { coins: b.coins - have * b.mat.per, use: have };
}
function sideProgress() {
  const q = state.sideQuest; if (!q) return 0;
  return state.player[q.kind] - q.base;
}

// Star Rocket: countdown -> liftoff -> orbit -> parachute home. The whole
// civilization arc ends in a launch you can repeat, not a statue.
function updateRocket(dt) {
  const r = state.village.rocket;
  if (shot || r.phase === 'pad') return;
  if (r.phase === 'countdown') {
    r.t -= dt;
    const c = Math.ceil(r.t);
    if (c !== r.count && c > 0) { r.count = c; sfx('pop'); burst(884, 1500, '#ffd873', 10, 90); }
    if (r.t <= 0) { r.phase = 'liftoff'; r.t = 0; sfx('quest'); toast('🚀 LIFTOFF! Lantern Vale reaches for the stars!', 4.5);
      for (let i = 0; i < 6; i++) launchFirework(884 + (rng() - 0.5) * 700, 1560); }
  } else if (r.phase === 'liftoff') {
    r.t += dt;
    r.alt = 1700 * Math.pow(Math.min(1, r.t / 6.5), 2.1);
    for (let i = 0; i < 3; i++) particles.push({ x: 884 + (rng() - 0.5) * 46, y: 1772 - r.alt,
      vx: (rng() - 0.5) * 90, vy: 150 + rng() * 130, life: 0.9 + rng() * 0.7, max: 1.5,
      color: i ? 'rgba(235,230,220,0.8)' : 'rgba(255,170,80,0.9)', size: 7 + rng() * 10, grav: -30 });
    if (r.t >= 6.5) {
      r.phase = 'orbit'; r.t = 18; state.village.launches++;
      const samples = hasTech('rocketry') ? 4 : 2;
      state.player.essence += samples;
      achieve('first-orbit', 'First Orbit');
      if (QUESTS[state.questIndex] && QUESTS[state.questIndex].id === 'stars') {
        state.won = true;
        advanceQuest('Elder Mira', 'From one lantern on a dark road to a light among the stars — generation upon generation, you carried us here. The vale is yours, forever.');
      }
      toast(`🛰 Orbit! The vale's lantern rides among the stars (+${samples} essence samples). Launch #${state.village.launches}`, 5);
      gainXp(30, 'orbit');
    }
  } else if (r.phase === 'orbit') {
    r.t -= dt;
    if (r.t <= 0) { r.phase = 'returning'; r.t = 0; toast('🪂 The Star Rocket is coming home under its parachute…', 3.6); }
  } else if (r.phase === 'returning') {
    r.t += dt;
    r.alt = 1700 * Math.max(0, 1 - r.t / 7);
    if (r.alt <= 0) { r.phase = 'pad'; r.alt = 0; sfx('bell'); burst(884, 1760, '#ffd873', 40, 200);
      toast('🚀 Touchdown! Refuelled and ready — E at the pad to launch again.', 4); }
  }
}

// Aurora & Wishing Stars: on clear nights ribbons of green and violet
// light ripple over the northern vale (strongest in Starfall Heights and
// in winter). Every so often a wishing star streaks the sky — press V
// before it fades and the vale answers with a small blessing.
const WISH_BLESSINGS = [
  { id: 'coins', icon: '🪙', text: 'a purse of star-coins', give() { const n = 25 + state.player.level * 5; state.player.coins += n; state.player.earned += n; return `+${n} coins`; } },
  { id: 'heal', icon: '❤️', text: 'a warm mending light', give() { state.player.hp = state.player.maxHp; return 'fully healed'; } },
  { id: 'research', icon: '🔬', text: 'a flash of insight', give() { state.village.research += 2; return '+2 research'; } },
  { id: 'essence', icon: '✨', text: 'fallen star-essence', give() { state.player.essence += 2; return '+2 essence'; } },
  { id: 'stock', icon: '🌾', text: 'a gift for the village stores', give() { const k = ['wheat', 'timber', 'iron', 'crystal', 'star'][Math.floor(rng() * 5)]; state.village.stock[k] += 3; return `+3 ${k} stock`; } },
];
function auroraStrength() {
  if (!isNight() || state.weather === 'rain') return 0;
  const north = clamp(1.25 - state.player.y / 2400, 0.25, 1);
  const winter = state.season && state.season.id === 'winter' ? 1.3 : 1;
  return clamp(north * winter, 0, 1);
}
function updateAurora(dt) {
  const a = state.aurora;
  if (a.star) {
    a.star.t += dt;
    if (input.pressed.has('KeyV') && !state.dialog) {
      const b = WISH_BLESSINGS[Math.floor(rng() * WISH_BLESSINGS.length)];
      const got = b.give();
      a.wishes++; a.blessing = b.id; a.star = null; a.next = 14 + rng() * 16;
      toast(`🌠 Wish granted — ${b.icon} ${b.text}: ${got} (wishes ${a.wishes})`, 4.2);
      sfx('shard'); gainXp(8, 'wish');
      burst(state.player.x, state.player.y - 90, '#a8ffd8', 26, 150);
      if (a.wishes === 1) achieve('first-wish', 'Star-Wisher');
      if (a.wishes >= 7) achieve('seven-wishes', 'Keeper of Seven Wishes');
      return;
    }
    if (a.star.t > a.star.dur) { a.star = null; a.next = 12 + rng() * 18; }
    return;
  }
  if (auroraStrength() > 0.3 && state.started && !state.dialog) {
    a.next -= dt;
    if (a.next <= 0) {
      a.star = { t: 0, dur: 3.2, x: 0.15 + rng() * 0.5, y: 0.16 + rng() * 0.12, vx: 0.16 + rng() * 0.1, vy: 0.05 + rng() * 0.04 };
      toast('🌠 A wishing star! Press V before it fades…', 3);
      sfx('pop');
    }
  }
}
function drawAurora(ctx, W, H, time) {
  const s = auroraStrength();
  if (s > 0.05) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const bands = [
      { col: '80,255,170', base: 0.14, amp: 34, w: 46, sp: 0.35 },
      { col: '70,220,255', base: 0.21, amp: 44, w: 34, sp: 0.27 },
      { col: '180,120,255', base: 0.08, amp: 26, w: 26, sp: 0.44 },
    ];
    for (const b of bands) {
      ctx.beginPath();
      for (let x = -20; x <= W + 20; x += 28) {
        const y = H * b.base + Math.sin(x * 0.004 + time * b.sp) * b.amp + Math.sin(x * 0.011 - time * b.sp * 1.7) * b.amp * 0.4;
        if (x === -20) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      for (let x = W + 20; x >= -20; x -= 28) {
        const y = H * b.base + b.w + Math.sin(x * 0.004 + time * b.sp + 0.6) * b.amp;
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      const g = ctx.createLinearGradient(0, 0, 0, H * 0.34);
      g.addColorStop(0, `rgba(${b.col},${0.36 * s})`);
      g.addColorStop(1, `rgba(${b.col},0)`);
      ctx.fillStyle = g; ctx.fill();
    }
    ctx.restore();
  }
  const star = state.aurora.star;
  if (star) {
    const k = star.t / star.dur;
    const sx = W * (star.x + star.vx * star.t), sy = H * (star.y + star.vy * star.t);
    const fade = Math.sin(Math.min(1, k) * Math.PI);
    const g = ctx.createLinearGradient(sx, sy, sx - 150, sy - 62);
    g.addColorStop(0, `rgba(255,250,220,${0.95 * fade})`);
    g.addColorStop(1, 'rgba(168,255,216,0)');
    ctx.strokeStyle = g; ctx.lineWidth = 3.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx - 150, sy - 62); ctx.stroke();
    ctx.fillStyle = `rgba(255,252,230,${fade})`;
    ctx.beginPath(); ctx.arc(sx, sy, 4.4, 0, Math.PI * 2); ctx.fill();
    ctx.font = '800 17px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillStyle = `rgba(20,30,50,${0.72 * fade})`;
    ctx.beginPath(); ctx.roundRect(W / 2 - 150, 168, 300, 34, 17); ctx.fill();
    ctx.fillStyle = `rgba(190,255,220,${fade})`;
    ctx.fillText('🌠 Press V — make a wish!', W / 2, 191);
  }
}
function gainXp(n, why) {
  const p = state.player;
  if (wonderBuilt('spire')) n = Math.round(n * 1.25); // the Spire sharpens every lesson
  if (state.press.built.length) n = Math.round(n * pressMapBoost()); // printed maps sharpen every lesson
  if (mealActive('tart')) n = Math.round(n * 1.5); // crystal berry tart: a sharper mind
  if (hasTalent('bright')) n = Math.round(n * 1.2); // Bright Lantern: every lesson lands deeper
  if (state.home.restedT > 0) n = Math.round(n * 1.12); // Rested at your homestead
  p.xp += n;
  let need = xpNeedFor(p.level);
  while (p.xp >= need) {
    p.xp -= need; p.level++;
    if (p.level % 3 === 0) p.maxHp++;
    p.hp = p.maxHp;
    burst(p.x, p.y - 60, '#ffd873', 50, 260);
    toast(`★ Level ${p.level}! Hearts restored${p.level % 3 === 0 ? ', +1 max heart' : ''} · +1 talent point — press P`, 4.5);
    sfx('quest');
    need = xpNeedFor(p.level);
  }
}
function bumpCombo() {
  state.combo++; state.comboTimer = hasTalent('combo') ? 4.5 : 2.5;
  if (state.combo % 5 === 0) {
    const bonus = state.combo * (hasTalent('combo') ? 3 : 2);
    state.player.coins += bonus; state.player.earned += bonus;
    toast(`🔥 ${state.combo}-hit combo!  +${bonus} coins`, 2.6);
    gainXp(8, 'combo'); sfx('coin');
    if (state.combo >= 10) achieve('combo-10', 'Blade Dancer');
  }
}
// A roll through an attack that would have landed: combo survives, XP pays.
function perfectDodge(what) {
  const p = state.player;
  if (p.dodgeT <= 0 || p.dodgePerfect) return false;
  p.dodgePerfect = true; p.perfectDodges++;
  burst(p.x, p.y - 46, '#a8e6ff', 30, 230);
  toast(`✦ Perfect dodge! ${what} misses — combo kept`, 2.6);
  gainXp(hasTalent('perfect') ? 12 : 6, 'dodge'); sfx('shard');
  if (p.perfectDodges >= 5) achieve('perfect-dodge-5', 'Untouchable');
  return true;
}
function achieve(id, label) {
  if (state.achievements[id]) return;
  state.achievements[id] = true;
  toast(`🏆 Achievement: ${label}`, 4);
  gainXp(15, id);
}

function updateSideQuest() {
  const q = state.sideQuest; if (!q) return;
  if (sideProgress() >= q.need) {
    state.sideDone[q.npc] = true; gainXp(20, 'side');
    state.player.coins += q.reward; state.player.earned += q.reward;
    state.player.hp = Math.min(state.player.maxHp, state.player.hp + 1);
    toast(`Side quest complete: ${q.title}  +${q.reward} coins`);
    if (q.done && !state.dialog) state.dialog = { name: q.npc, text: q.done };
    sfx('quest');
    state.sideQuest = null;
  }
}
function talkSideQuest(n) {
  const def = SIDE_QUESTS[n.name];
  if (!def || state.sideDone[n.name]) return false;
  if (state.sideQuest && state.sideQuest.npc === n.name) {
    state.dialog = { name: n.name, text: `${def.title}: ${Math.min(sideProgress(), def.need)}/${def.need}. ${def.offer}` };
    return true;
  }
  if (state.sideQuest) return false;
  const rem = def.kind === 'shards' ? loot.shards.filter((s) => !s.taken).length
    : def.kind === 'fireflies' ? loot.fireflies.filter((f) => !f.taken).length : Infinity;
  const base = rem < def.need ? Math.max(0, state.player[def.kind] - (def.need - rem)) : state.player[def.kind];
  state.sideQuest = { ...def, npc: n.name, base };
  state.dialog = { name: n.name, text: `Side quest — ${def.title}. ${def.offer}` };
  toast(`Side quest accepted: ${def.title}`);
  sfx('quest');
  return true;
}

function doInteract(it) {
  const p = state.player;
  if (!it) return;
  if (it.kind === 'post') {
    interactPost(it.office);
  } else if (it.kind === 'festival') {
    interactFestival(it.festival);
  } else if (it.kind === 'fleet') {
    interactFleet();
  } else if (it.kind === 'plant') {
    interactPlant(it.plant);
  } else if (it.kind === 'lineage') {
    interactLineage(it.family);
  } else if (it.kind === 'market') {
    tradeAtMarket(it.market);
  } else if (it.kind === 'delve') {
    if (state.delve.id) { toast(delveLabel(it.delve), 3.2); sfx('pop'); }
    else startDelve(it.delve);
  } else if (it.kind === 'race') {
    if (state.race.id) { toast(raceLabel(it.race), 3.2); sfx('pop'); }
    else startRace(it.race);
  } else if (it.kind === 'npc') {
    const n = it.npc;
    sfx('pop');
    if (n.name === 'Elder Mira' && state.questIndex === 0) {
      advanceQuest('Elder Mira', 'Take my lantern, traveler. Light the three road lanterns toward Windmill Hill, and the valley will remember the way home.');
      return;
    }
    if (n.name === 'Elder Mira' && state.questIndex === 5) { finishFestival(); return; }
    if (n.name === 'Captain Lio' && state.questIndex === 3 && state.cart.cargo && dist(state.cart.x, state.cart.y, 3519, 2516) < 380) { deliverCrate(); return; }
    if (!talkSideQuest(n)) state.dialog = { name: n.name, text: n.line };
  } else if (it.kind === 'lantern') {
    it.lantern.lit = true; sfx('lantern');
    burst(it.lantern.x + 16, it.lantern.y - 44, '#ffd873', 22, 110);
    p.coins += 4; p.earned += 4;
    if (state.questIndex === 1 && lanterns.slice(0, 3).includes(it.lantern)) {
      state.questCount = lanterns.slice(0, 3).filter((l) => l.lit).length;
      if (state.questCount >= 3) {
        advanceQuest('Bram the Miller', 'The road glows again! Now — star shards fell by the observatory. Nia needs five to mend the beacon lens.');
        return;
      }
      toast(`Road lantern lit (${state.questCount}/3)  +4 coins`);
    } else toast('Lantern lit  +4 coins');
    questObjective();
  } else if (it.kind === 'waystone') {
    const w = it.stone;
    w.attuned = true; state.waystones.push(w.id);
    p.hp = p.maxHp; sfx('bell'); sfx('lantern');
    burst(w.x, w.y - 110, w.color, 46, 240);
    gainXp(18, 'waystone');
    if (state.waystones.length >= WAYSTONES.length) {
      p.coins += 120; p.earned += 120;
      for (let i = 0; i < 7; i++) launchFirework(w.x + (rng() - 0.5) * 800, w.y - 80);
      toast('✦ All seven waystones burn! The old road-network lives  +120 coins', 5);
      achieve('all-waystones', 'Keeper of the Seven Flames');
    } else toast(`🔥 ${w.name} attuned (${state.waystones.length}/7) — hearts restored`, 3.8);
  } else if (it.kind === 'crater') {
    const c = it.crater, sf = state.starfall, v = state.village;
    c.got = true; sf.gathered++;
    const starGain = 2 + seasonOf(state.day).star; // winter's clear skies drop richer metal
    v.stock.star = (v.stock.star || 0) + starGain;
    p.essence += 1; p.shards += 1;
    sfx('shard'); sfx('quest');
    burst(c.x, c.y - 36, '#a8e8ff', 52, 260);
    burst(c.x, c.y - 36, '#ffd873', 30, 190);
    gainXp(15, 'starfall');
    if (sf.gathered >= sf.craters.length) {
      v.starfalls++;
      const sweepResearch = 3 + (hasTech('astro') ? 2 : 0);
      gainResearch(sweepResearch);
      p.coins += 60; p.earned += 60;
      for (let i = 0; i < 6; i++) launchFirework(c.x + (rng() - 0.5) * 800, c.y - 160);
      toast(`☄ STARFALL SWEPT ${sf.gathered}/${sf.craters.length}! +60 coins, village research +${sweepResearch} (C = tech tree) — the rocket stockpile grows (✦ ${v.stock.star})`, 6);
      achieve('starfall-sweep', 'Starfall Sweeper');
      if (v.starfalls >= 3) achieve('starfall-3', 'Keeper of Fallen Stars');
      endStarfall(false);
    } else {
      toast(`☄ Star-metal gathered (${sf.gathered}/${sf.craters.length}) — +${starGain}✦ stock, +1 essence, +1 shard. Race the dawn!`, 4.2);
    }
  } else if (it.kind === 'chest') {
    it.chest.opened = true;
    const gold = 25 + Math.floor(rng() * 25);
    p.coins += gold; p.earned += gold;
    burst(it.chest.x, it.chest.y - 30, '#ffd873', 44, 240);
    toast(`Treasure! +${gold} coins`, 3.4); sfx('quest'); gainXp(12, 'chest');
    if (chests.every((c) => c.opened)) achieve('all-chests', 'Treasure Hunter');
  } else if (it.kind === 'board') {
    state.boat.boarded = true; state.cart.mounted = false;
    p.x = state.boat.x; p.y = state.boat.y;
    sfx('pop'); toast('Aboard! Sail with WASD — water only, mind the shore.', 3.2);
  } else if (it.kind === 'ashore') {
    const spot = findDrySpot(p.x, p.y, 90, 140, 16);
    if (!spot) { toast('Too far from shore to disembark.', 2); return; }
    p.x = spot.x; p.y = spot.y;
    state.boat.boarded = false; sfx('pop'); toast('Ashore. The boat waits where you left it.', 2.6);
  } else if (it.kind === 'dive') {
    startDive(it.site, it.fromBoat);
  } else if (it.kind === 'surface') {
    surfaceDive(false);
  } else if (it.kind === 'fish') {
    state.fishing = { t: 0, center: 0.3 + rng() * 0.45, width: Math.max(0.08, (state.weather === 'rain' ? 0.24 : 0.16) + seasonOf(state.day).fish + meteoFishBonus() + state.smoke.built.length * 0.015) }; // smokehouses teach the water
    sfx('pop'); toast('Line cast… press Space when the marker crosses the green!', 2.6);
  } else if (it.kind === 'forge') {
    if (!state.village.built.includes('smithy')) { toast('⚒ The anvil is cold — build the Lantern Smithy (80c) and the forge fires up.', 3.4); return; }
    if ((p.gear || 0) >= GEAR.length) { p.hp = p.maxHp; sfx('bell'); burst(FORGE.x, FORGE.y - 60, '#ffe9a8', 34, 180); toast(`⚔ ${GEAR[GEAR.length - 1].name} — the vale's finest blade. Hearts restored.`, 3.6); return; }
    const next = GEAR[p.gear || 0];
    if (!canAfford(next.cost, next.coins)) {
      toast(`Forging the ${next.name} needs ${costText(next.cost, next.coins)} — gather iron, crystal and star-metal across the vale.`, 4); return;
    }
    payCost(next.cost, next.coins);
    p.gear = (p.gear || 0) + 1; state.crafted++;
    sfx('quest'); sfx('hit');
    burst(FORGE.x, FORGE.y - 64, next.color, 70, 300); burst(FORGE.x, FORGE.y - 64, '#ffd873', 40, 220);
    for (let i = 0; i < 4; i++) launchFirework(FORGE.x + (rng() - 0.5) * 600, FORGE.y - 220);
    gainXp(18, 'forge');
    achieve('first-forge', 'Smith of the Vale');
    if (p.gear >= GEAR.length) achieve('star-blade', 'Starforged');
    toast(`⚔ ${next.name} forged! Sword damage ${swordDamage()} — elites, beware. (${p.gear}/${GEAR.length} gear)`, 5);
  } else if (it.kind === 'cook') {
    if (!state.village.built.includes('bakery')) { toast('🍳 The hearth is cold — build the Ember Bakery (40c) and cooking begins.', 3.4); return; }
    const r = it.recipe || RECIPES[state.cookIdx % RECIPES.length];
    if (!canAfford(r.cost)) {
      toast(`Cooking ${r.icon} ${r.name} needs ${costText(r.cost)} — harvest fields and gather across the vale. Q for another recipe.`, 4); return;
    }
    payCost(r.cost);
    const mealDur = Math.round(r.dur * (1 + state.glasshouse.built.length * 0.25)); // out-of-season greens: every glasshouse makes the meal linger a quarter longer
    state.meal = { id: r.id, name: r.name, icon: r.icon, buff: r.buff, t: mealDur, total: mealDur };
    p.hp = Math.min(p.maxHp, p.hp + r.heal);
    state.crafted++;
    if (!state.cooked.includes(r.id)) state.cooked.push(r.id);
    sfx('quest'); sfx('pop');
    burst(HEARTH.x, HEARTH.y - 70, '#ffd8a8', 46, 170); burst(HEARTH.x, HEARTH.y - 70, '#fff6e0', 26, 110);
    gainXp(10, 'cook');
    achieve('first-cook', 'Hearth Cook');
    if (state.cooked.length >= RECIPES.length) achieve('master-cook', 'Master of the Hearth');
    toast(`${r.icon} ${r.name} cooked! ${r.buff} for ${r.dur}s. (${state.cooked.length}/${RECIPES.length} recipes mastered)`, 4.6);
  } else if (it.kind === 'build') {
    const b = it.building;
    const pr = buildPrice(b);
    if (p.coins < pr.coins || p.essence < b.essence) {
      toast(`Need ${pr.coins} coins${b.essence ? ` and ${b.essence} essence` : ''} — adventure, trade, gather ${RES_ICON[b.mat.res]} across the vale.`, 3.2); return;
    }
    p.coins -= pr.coins; p.essence -= b.essence;
    if (pr.use) state.village.stock[b.mat.res] -= pr.use;
    state.village.built.push(b.id); state.village.pop += b.pop;
    burst(b.x, b.y - 60, '#ffd873', 60, 260); sfx('quest');
    toast(`🏛 ${b.name} rises! ${b.era} — population ${state.village.pop}${pr.use ? `, built with ${pr.use}${RES_ICON[b.mat.res]} you gathered` : ''}. ${b.tech}`, 5);
    gainXp(25, 'build');
    if (b.id === 'rocket') {
      for (let i = 0; i < 10; i++) launchFirework(b.x + (rng() - 0.5) * 900, b.y - 160);
      achieve('space-age', 'To the Stars');
      toast('🚀 The Star Rocket stands over Lantern Vale — press E at the pad to LAUNCH it!', 6);
    }
    if (state.village.built.length >= BUILDINGS.length) achieve('civilization', 'Builder of Civilization');
    if (QUESTS[state.questIndex] && QUESTS[state.questIndex].id === 'build' && state.village.built.length >= 3)
      advanceQuest('Elder Mira', 'Bakery smoke, forge-song, children reading by lantern light — a civilization stands. But Umbra, the Night King, stirs under the World Tree. End him, and the night is ours.');
    questObjective();
  } else if (it.kind === 'found') {
    const o = it.outpost;
    if (p.coins < o.coins || (state.village.stock[o.res] || 0) < o.stockN) {
      toast(`Founding ${o.name} needs ${o.coins} coins and ${o.stockN}${RES_ICON[o.res]} in the stockpile — gather ${o.res} from the nodes across the vale.`, 3.6); return;
    }
    p.coins -= o.coins; state.village.stock[o.res] -= o.stockN;
    state.village.outposts.push(o.id); state.village.pop += o.pop;
    burst(o.x, o.y - 70, o.color, 70, 280); sfx('quest'); sfx('bell');
    for (let i = 0; i < 5; i++) launchFirework(o.x + (rng() - 0.5) * 700, o.y - 140);
    toast(`🏘 ${o.name} founded! Settlers move in — +${o.pop} pop, +${o.income}c trade, a campfire to rest at. Towns ${state.village.outposts.length}/3`, 5.5);
    gainXp(30, 'found-town');
    achieve('first-town', 'Founder of Towns');
    if (state.village.outposts.length >= OUTPOSTS.length) {
      achieve('three-towns', 'A Vale of Towns');
      toast('🏘🏘🏘 Three towns under one lantern — the vale is a civilization, not a village!', 6);
    }
  } else if (it.kind === 'rest') {
    p.hp = p.maxHp; sfx('bell'); burst(p.x, p.y - 50, '#ffd8a8', 26, 100);
    toast(`You rest by the ${it.outpost.name} campfire. Hearts restored.`, 3);
  } else if (it.kind === 'wonder') {
    const w = it.wonder, v = state.village;
    if (p.coins < w.coins || p.essence < w.essence || (v.stock[w.res] || 0) < w.stockN) {
      toast(`The ${w.name} needs ${w.coins} coins, ${w.essence} essence and ${w.stockN}${RES_ICON[w.res]} in the stockpile — gather ${w.res} across the vale first.`, 4); return;
    }
    p.coins -= w.coins; p.essence -= w.essence; v.stock[w.res] -= w.stockN;
    v.wonders.push(w.id); v.pop += w.pop;
    burst(w.x, w.y - 120, w.color, 90, 320); burst(w.x, w.y - 120, '#ffd873', 50, 240);
    sfx('quest'); sfx('bell');
    for (let i = 0; i < 7; i++) launchFirework(w.x + (rng() - 0.5) * 800, w.y - 220);
    gainXp(40, 'wonder');
    achieve('first-wonder', 'Builder of Wonders');
    if (v.wonders.length >= WONDERS.length) {
      p.coins += 200; p.earned += 200;
      achieve('four-wonders', 'Wonder of the Vale');
      toast(`🏛🏛🏛🏛 ALL FOUR GREAT WORKS STAND! The vale is a wonder of the world  +200 coins`, 6.5);
    } else toast(`🏛 The ${w.name} ${w.icon} rises over the vale! (${v.wonders.length}/4 wonders · +${w.pop} pop) ${w.buff}.`, 6);
  } else if (it.kind === 'wonder-visit') {
    const w = it.wonder;
    p.hp = p.maxHp; sfx('bell'); burst(w.x, w.y - 110, w.color, 34, 150);
    toast(`${w.icon} The ${w.name} — ${w.buff}. Hearts restored in its shadow.`, 3.6);
  } else if (it.kind === 'launch') {
    const r = state.village.rocket;
    r.phase = 'countdown'; r.t = 5; r.count = 6; sfx('bell');
    toast('🚀 Star Rocket launch sequence started — clear the pad!', 4);
  } else if (it.kind === 'skyisle') {
    const i = it.isle, v = state.village;
    if (!state.skyLit.includes(i.id)) {
      state.skyLit.push(i.id);
      p.coins += 45; p.earned += 45; const isleResearch = 3 + (hasTech('astro') ? 2 : 0); gainResearch(isleResearch); i.cd = 75;
      sfx('bell'); sfx('lantern');
      burst(i.x, i.y - 190, i.color, 60, 280);
      gainXp(24, 'skyisle');
      if (skyLitCount() >= SKY_ISLES.length) {
        p.coins += 150; p.earned += 150; v.stock.star += 3;
        for (let k = 0; k < 6; k++) launchFirework(i.x + (rng() - 0.5) * 900, i.y - 260);
        toast('☁ All five sky lanterns burn! The sky-road lights the vale  +150 coins, +3✦ rocket stock', 5.5);
        achieve('all-sky-isles', 'Keeper of the Sky Lanterns');
      } else toast(`☁ ${i.name} sky lantern lit (${skyLitCount()}/5)  +45 coins, +${isleResearch} research (C = tech tree)`, 4);
    } else if (i.cd <= 0) {
      i.cd = 75; v.stock.crystal += 2; p.essence += 1;
      sfx('shard'); burst(i.x, i.y - 170, '#a8e8ff', 36, 200);
      gainXp(8, 'sky-crystals');
      toast(`💎 Sky crystals gathered on ${i.name}  +2 crystal stock, +1 essence`, 3.2);
    } else toast(`${i.name} crystals regrowing… ${Math.ceil(i.cd)}s`, 2.2);
  } else if (it.kind === 'balloon') {
    state.balloon.boarded = true; state.cart.mounted = false; state.boat.boarded = false;
    p.x = state.balloon.x; p.y = state.balloon.y;
    sfx('pop'); toast('Sky balloon! WASD to fly over land and water — E over land to descend.', 3.6);
    achieve('first-flight', 'Skyfarer');
  } else if (it.kind === 'land') {
    if (isWater(p.x, p.y) && !onBridgeOrDock(p.x, p.y)) { toast('Cannot land on water — fly to shore first.', 2.2); return; }
    const spot = findDrySpot(p.x, p.y, 40, 110, 12) || { x: p.x, y: p.y };
    if (state.dragon.riding) {
      state.dragon.x = p.x; state.dragon.y = p.y; state.dragon.riding = false;
      p.x = spot.x; p.y = spot.y; sfx('pop'); toast('🐲 Pyra folds her wings and waits, smoke curling from her nostrils.', 2.8);
    } else {
      state.balloon.x = p.x; state.balloon.y = p.y; state.balloon.boarded = false;
      p.x = spot.x; p.y = spot.y; sfx('pop'); toast('Touchdown. The balloon waits where you left it.', 2.6);
    }
  } else if (it.kind === 'dragon-tame') {
    if (p.essence < 5) { toast(`🐲 Pyra sniffs your empty hands — bring 5 essence from wisps and beasts (you hold ${p.essence}).`, 3.4); return; }
    p.essence -= 5; state.dragon.tamed = true;
    burst(state.dragon.x, state.dragon.y - 90, '#ffb84e', 60, 300); sfx('quest');
    gainXp(40, 'dragon-tame');
    toast('🐲 Pyra bows her great head! Press E to ride — the whole vale is a short flight now.', 5);
    achieve('dragon-tamed', 'Wyrmfriend of the Heights');
  } else if (it.kind === 'dragon-ride') {
    state.dragon.riding = true; state.cart.mounted = false; state.boat.boarded = false;
    state.balloon.boarded = false; state.horse.mounted = false;
    p.x = state.dragon.x; p.y = state.dragon.y;
    sfx('pop'); toast('🐲 Pyra spreads her wings! WASD to fly, Shift to dive fast, Space to breathe fire, E over land to land.', 4);
    achieve('dragon-ride', 'Dragonrider of Lantern Vale');
  } else if (it.kind === 'pave-road') {
    const hw = it.hw;
    if (!canAfford(hw.cost, hw.coins)) { toast(`🛣 The road-wardens need ${costText(hw.cost, hw.coins)} to pave the ${hw.name} — gather stock and coins across the vale.`, 4); return; }
    payCost(hw.cost, hw.coins);
    state.roads.paved.push(hw.id);
    for (const [rx, ry] of ROADS[hw.road]) burst(rx, ry - 30, '#ffd873', 22, 170);
    sfx('quest'); gainXp(25, 'pave-road');
    toast(`🛣 The ${hw.name} is paved in golden stone (${pavedCount()}/7)! Lanterns line it — feet, hooves and carts run 18% faster here.`, 5);
    achieve('road-paved', 'Roadwarden of the Vale');
    if (pavedCount() >= 7) {
      p.coins += 200; p.earned += 200;
      toast('🛣✦ ALL SEVEN HIGHWAYS PAVED — the whole vale is one lantern-lit network! Toll bonus +200 coins.', 6);
      achieve('highways-all', 'All Roads Lantern-Lit');
    }
  } else if (it.kind === 'road-info') {
    toast(`🛣 ${it.hw.name}: golden stone, lanterns burning, caravans hurrying. Highways paved ${pavedCount()}/7 · tolls collected ${state.roads.tolls}.`, 4);
  } else if (it.kind === 'museum') {
    interactMuseum();
  } else if (it.kind === 'troupe') {
    interactTroupe();
  } else if (it.kind === 'apiary') {
    interactApiary(it.apiary);
  } else if (it.kind === 'cable') {
    interactCable(it.line, it.end);
  } else if (it.kind === 'aqua') {
    interactAqua(it.line, it.end);
  } else if (it.kind === 'orchard') {
    interactOrchard(it.orchard);
  } else if (it.kind === 'ranch') {
    interactRanch(it.ranch);
  } else if (it.kind === 'mine') {
    interactMine(it.mine);
  } else if (it.kind === 'meteo') {
    interactMeteo(it.meteo);
  } else if (it.kind === 'weave') {
    interactWeave(it.weave);
  } else if (it.kind === 'kiln') {
    interactKiln(it.kiln);
  } else if (it.kind === 'press') {
    interactPress(it.press);
  } else if (it.kind === 'glass') {
    interactGlass(it.glass);
  } else if (it.kind === 'inn') {
    interactInn(it.inn);
  } else if (it.kind === 'saw') {
    interactSaw(it.saw);
  } else if (it.kind === 'dye') {
    interactDye(it.dye);
  } else if (it.kind === 'chandle') {
    interactChandle(it.chandle);
  } else if (it.kind === 'tan') {
    interactTan(it.tan);
  } else if (it.kind === 'brew') {
    interactBrew(it.brew);
  } else if (it.kind === 'bath') {
    interactBath(it.bath);
  } else if (it.kind === 'glasshouse') {
    interactGlasshouse(it.glasshouse);
  } else if (it.kind === 'smoke') {
    interactSmoke(it.smoke);
  } else if (it.kind === 'bell') {
    interactBell(it.bell);
  } else if (it.kind === 'newyear') {
    interactNewYear(it.newyear);
  } else if (it.kind === 'kite') {
    interactKite(it.kite);
  } else if (it.kind === 'ice') {
    interactIce(it.ice);
  } else if (it.kind === 'colossus' || it.kind === 'colossus-off') {
    interactColossus();
  } else if (it.kind === 'heart') {
    tuneHeartstone(it.heart, 'purified');
  } else if (it.kind === 'cable-ride') {
    toast('🚠 No alighting mid-span — the next station is coming up fast.', 2.4); sfx('pop');
  } else if (it.kind === 'horse') {
    state.horse.mounted = true; state.cart.mounted = false; state.boat.boarded = false; state.balloon.boarded = false; state.dragon.riding = false;
    p.x = state.horse.x; p.y = state.horse.y;
    sfx('pop'); toast('🐴 Ember! Gallop the whole vale — roads, meadows, steppe. E to dismount; she waits where you leave her.', 3.6);
    achieve('first-ride', 'Vale Rider');
  } else if (it.kind === 'horse-off') {
    const spot = findDrySpot(state.horse.x, state.horse.y, 48, 100, 12) || { x: state.horse.x, y: state.horse.y };
    state.horse.mounted = false; p.x = spot.x; p.y = spot.y; sfx('pop');
    toast(`🐴 Ember grazes here (bond ${state.horse.bond}). Whistle-less, but she never wanders.`, 2.6);
  } else if (it.kind === 'mount') {
    state.cart.mounted = true; sfx('pop'); toast('Wind cart! Roads make you fly. E to hop off.');
    questObjective();
  } else if (it.kind === 'dismount') {
    const spot = findDrySpot(state.cart.x, state.cart.y, 44, 96, 12) || { x: state.cart.x, y: state.cart.y };
    state.cart.mounted = false;
    p.x = spot.x; p.y = spot.y; sfx('pop');
    questObjective();
  } else if (it.kind === 'beacon') {
    if (state.questIndex < 4) {
      state.dialog = { name: 'Juno', text: 'The lens is cracked and the road is dark. Mend both first — Mira will tell you how — then climb.' };
      return;
    }
    state.beaconLit = true; sfx('bell'); sfx('quest');
    for (let i = 0; i < 5; i++) launchFirework(2346 + (rng() - 0.5) * 700, 799);
    burst(2346, 583, '#ffe9a8', 60, 260);
    advanceQuest('Juno', 'It shines! It really shines! Look — the harbor boats are turning for home. Come back to the village, everyone is gathering!');
  } else if (it.kind === 'shrine' || it.kind === 'tree') {
    p.hp = p.maxHp; sfx('bell'); burst(p.x, p.y - 50, '#b8f0c0', 24, 90);
    toast(it.kind === 'shrine' ? 'The bell hums. You feel restored.' : 'Old Fen shares his tea. Restored.');
  } else if (it.kind === 'cave') {
    sfx('shard'); burst(3774, 1045, '#8fe8e0', 26, 120);
    state.dialog = { name: 'Crystal Cave', text: 'The crystals hum in B-flat, just as Rook said. Somewhere deep inside, something hums back.' };
  } else if (it.kind === 'observatory') {
    sfx('pop');
    state.dialog = { name: 'Star Chart', text: 'Nine shards fell around the observatory. The golden route on your map points to the nearest one.' };
    questObjective();
  } else if (it.kind === 'trade') {
    const c = it.caravan, deal = caravanDeal(p);
    if (deal.kind === 'bread') {
      p.coins -= 4; p.hp = Math.min(p.maxHp, p.hp + 2); sfx('coin');
      burst(c.x, c.y - 90, '#ffd8a8', 20, 130);
      toast(`🛒 ${c.name}: warm ember-bread, road price. +2 hearts`, 3);
    } else if (deal.kind === 'sell') {
      p.essence -= 1; p.coins += 30; p.earned += 30; sfx('coin');
      burst(c.x, c.y - 90, '#ffd873', 26, 150);
      toast(`🛒 ${c.name} buys your essence for 30 coins — the village fund grows.`, 3.2);
    } else if (deal.kind === 'buy') {
      p.coins -= 60; p.essence += 1; sfx('shard');
      burst(c.x, c.y - 90, '#b8a8ff', 26, 150);
      toast(`🛒 ${c.name} sells you 1 essence — building material for Ember Village.`, 3.2);
    } else {
      sfx('pop');
      state.dialog = { name: c.name + ' trader', text: `We roll between ${c.ends[0]} and ${c.ends[1]}, stopping to trade at each end. Ember-bread 4 coins if you are hurt, we buy essence at 30 and sell at 60. Watch for our gold dot on your map!` };
      return;
    }
    state.trades++;
    gainXp(3, 'trade');
    if (state.trades >= 5) achieve('caravan-friend', 'Caravan Friend');
    else if (state.trades === 1) achieve('first-trade', 'First Trade');
  } else if (it.kind === 'watch-build') {
    if (!canAfford(WATCH_COST.cost, WATCH_COST.coins)) {
      toast(`The Ember Watchtowers need ${costText(WATCH_COST.cost, WATCH_COST.coins)} — gather timber and iron across the vale.`, 4); return;
    }
    payCost(WATCH_COST.cost, WATCH_COST.coins);
    state.village.watch = true; state.village.pop += 6;
    for (const t of WATCH_TOWERS) burst(t.x, t.y - 120, '#ffd873', 44, 240);
    sfx('quest'); sfx('bell');
    for (let i = 0; i < 6; i++) launchFirework(884 + (rng() - 0.5) * 900, 1850);
    gainXp(35, 'watchtowers');
    achieve('watchtowers', 'The Ember Watch');
    toast('🏰 Four Ember Watchtowers rise! Their lantern bolts guard the roads — ring the bell for the Night Watch.', 6);
  } else if (it.kind === 'watch') {
    if (state.siege.active) toast(`🔔 Wave ${Math.max(1, state.siege.wave)}/3 — ${siegeLeft()} beasts left, hearthfire ♥${state.village.hearthHp}/10. Hold the plaza!`, 3.4);
    else startSiege();
  } else if (it.kind === 'field') {
    const f = it.field;
    if (f.growth >= 1) harvestField(f, false);
    else toast(`${f.icon} ${f.name} is ${Math.floor(f.growth * 100)}% grown — rain hurries crops, a bakery's hands help too.`, 2.8);
  } else if (it.kind === 'rail-build') {
    if (!canAfford(RAIL_COST.cost, RAIL_COST.coins)) {
      toast(`The Vale Railway needs ${costText(RAIL_COST.cost, RAIL_COST.coins)} — gather timber in Pinewood and iron in the heights.`, 4.2); return;
    }
    payCost(RAIL_COST.cost, RAIL_COST.coins);
    state.village.railway = true; state.village.pop += 12;
    train.s = RAIL_STATIONS[1].s; train.dir = 1; train.pause = 9; train.stop = 1; placeTrain();
    for (const st of RAIL_STATIONS) burst(st.x, st.y - 90, '#ffd873', 40, 230);
    sfx('quest'); sfx('bell');
    for (let i = 0; i < 7; i++) launchFirework(1520 + (rng() - 0.5) * 700, 2150);
    gainXp(40, 'railway');
    achieve('railway', 'Iron Road of the Vale');
    toast('🚂 THE VALE RAILWAY OPENS! Five stations, Steppe Town to Mist Harbor — board the Lantern Express at any platform.', 6.5);
  } else if (it.kind === 'rail-board') {
    state.trainRiding = true; state.village.rides = (state.village.rides || 0) + 1;
    rideFollow(); sfx('bell');
    achieve('first-ride', 'Lantern Express');
    if (state.village.rides >= 5) achieve('rail-5', 'Vale Commuter');
    toast(`🚂 Aboard the Lantern Express! Next stop ${nextStation().name} — E to alight at any station.`, 4);
  } else if (it.kind === 'rail-alight') {
    if (train.pause <= 0) { toast(`🚂 Next stop ${nextStation().name} — the conductor will not open doors at speed.`, 2.8); return; }
    const st = RAIL_STATIONS[train.stop];
    state.trainRiding = false;
    const dry = findDrySpot(st.x, st.y + 60, 70, 190, 16) || { x: st.x, y: st.y + 110 };
    p.x = dry.x; p.y = dry.y; sfx('pop');
    toast(`🚉 Alighted at ${st.name}. The vale is smaller than it was.`, 3.4);
  } else if (it.kind === 'rail-info') {
    toast(`🚉 ${it.station.name} — Lantern Express calls at Steppe Town · Ember Village · Windmill Hill · World Tree · Mist Harbor. ${train.pause > 0 ? 'Now at ' + RAIL_STATIONS[train.stop].name + '.' : 'En route to ' + nextStation().name + '.'}`, 4.5);
    sfx('pop');
  } else if (it.kind === 'home') {
    interactHome();
  } else if (it.kind === 'colony') {
    interactColony();
  } else if (it.kind === 'bounty') {
    interactBounty();
  } else if (it.kind === 'stall') {
    if (p.coins >= 5) { p.coins -= 5; p.hp = Math.min(p.maxHp, p.hp + 2); sfx('coin'); toast('Warm ember-bread. +2 hearts'); }
    else toast('Not enough coins for ember-bread.');
  }
}
function deliverCrate() {
  state.cart.cargo = false;
  advanceQuest('Captain Lio', 'Bread, lamp oil and Mira\u2019s good wishes! With the lens mended and the road lit, only the beacon remains. Climb Lantern Tower, traveler.');
}
function finishFestival() {
  gainXp(30, 'quest'); sfx('quest'); sfx('bell');
  advanceQuest('Elder Mira', 'The light is home — but a lit road is only a beginning. Gather from every corner of the vale, raise our village through the ages, and one day our lantern will ride among the stars.');
  for (let i = 0; i < 9; i++) launchFirework(884 + (rng() - 0.5) * 800, 2057);
  questObjective();
}

// ---- Update ----
function recoverAtVillage(msg) {
  const p = state.player;
  p.x = 884; p.y = 2151; p.hp = p.maxHp;
  state.cart.mounted = false; state.boat.boarded = false; state.fishing = null; state.trainRiding = false; state.dive.active = false;
  state.dialog = { name: 'Elder Mira', text: msg };
}
// Monster packs: every region has its own beasts, skills and loot.
const MOB_TYPES = {
  vale:    { name: 'Thorn Boar', sprite: 'mob-boar', hp: 3, speed: 92, color: '#7a5a3c', skill: 'charge', coins: 8 },
  pinewood:{ name: 'Moss Wolf', sprite: 'mob-wolf', hp: 3, speed: 138, color: '#4a6a4a', skill: 'lunge', coins: 10 },
  heights: { name: 'Frost Yeti', sprite: 'mob-yeti', hp: 6, speed: 74, color: '#b8c8d8', skill: 'slam', coins: 18 },
  deep:    { name: 'Crystal Golem', sprite: 'mob-golem', hp: 7, speed: 62, color: '#57c8c0', skill: 'slam', coins: 22 },
  grove:   { name: 'Root Stalker', sprite: 'mob-stalker', hp: 4, speed: 112, color: '#5a7a3c', skill: 'lunge', coins: 12 },
  harbor:  { name: 'Mist Crab', sprite: 'mob-crab', hp: 4, speed: 86, color: '#c86a4a', skill: 'charge', coins: 14 },
  steppe:  { name: 'Dust Jackal', sprite: 'mob-jackal', hp: 3, speed: 150, color: '#c8a35a', skill: 'lunge', coins: 10 },
};
function updateMobs(dt) {
  if (shot) return; // screenshot poses hold still
  const p = state.player;
  mobTimer -= dt;
  if (mobTimer <= 0 && mobs.length < 9 && !state.siege.active && !state.delve.id && !state.balloon.boarded && !state.dragon.riding && !state.won) {
    const zone = state.zone ? state.zone.id : 'vale';
    const rmode = resonanceMode(zone);
    mobTimer = (rmode === 'overcharged' ? 2.8 : rmode === 'purified' ? 7.5 : 5) * (breathPhase().id === 'inhale' ? 1.5 : 1); // inhale: beasts hold their breath too
    const type = MOB_TYPES[zone] || MOB_TYPES.vale;
    const a = rng() * Math.PI * 2;
    const x = clamp(p.x + Math.cos(a) * 640, 90, WORLD.w - 90);
    const y = clamp(p.y + Math.sin(a) * 500, 130, WORLD.h - 90);
    if (!isWater(x, y)) mobs.push({ ...type, x, y, hp: type.hp + (rmode === 'overcharged' ? 2 : 0), coins: type.coins * (rmode === 'overcharged' ? 2 : 1), maxHp: type.hp + (rmode === 'overcharged' ? 2 : 0), hurt: 0, phase: rng() * 9, skillCd: 2 + rng() * 2, windup: 0, vx: 0, vy: 0 });
  }
  const breathId = breathPhase().id;
  for (const m of mobs) {
    if (breathId === 'hold' && !m.siege && !m.delve) { m.hurt = Math.max(0, m.hurt - dt); continue; } // held silence: beasts freeze and gaze up
    m.hurt = Math.max(0, m.hurt - dt); m.skillCd -= dt;
    const d = dist(p.x, p.y, m.x, m.y);
    let nx = m.x, ny = m.y;
    if (m.windup > 0) {
      m.windup -= dt;
      if (m.windup <= 0 && d > 1) { const ax = m.aimX ?? (p.x - m.x) / d, ay = m.aimY ?? (p.y - m.y) / d; m.vx = ax * (m.skill === 'slam' ? 0 : 520); m.vy = ay * (m.skill === 'slam' ? 0 : 520); if (m.skill === 'slam') { burst(m.x, m.y - 20, '#d8c8a8', 30, 220); if (d < 150 && p.hurtCd <= 0 && !perfectDodge(m.name)) { p.hp--; p.hurtCd = 1.1; sfx('hurt'); toast(`${m.name} slam! (${Math.max(0, p.hp)} hearts)`, 2); if (p.hp <= 0) recoverAtVillage('The beasts of the vale are strong. Rest, then hunt again.'); } } }
    } else if (Math.abs(m.vx) > 30 || Math.abs(m.vy) > 30) {
      nx += m.vx * dt; ny += m.vy * dt; m.vx *= 0.86; m.vy *= 0.86;
    } else if (m.siege && d >= 150) {
      const hd = dist(m.x, m.y, HEARTHFIRE.x, HEARTHFIRE.y) || 1;
      nx += (HEARTHFIRE.x - m.x) / hd * m.speed * 0.82 * dt;
      ny += (HEARTHFIRE.y - m.y) / hd * m.speed * 0.82 * dt;
    } else if (d < 430 && d > 70) { const sf = breathId === 'rest' ? 0.45 : 1; nx += (p.x - m.x) / d * m.speed * sf * dt; ny += (p.y - m.y) / d * m.speed * sf * dt; } // pulse settle: staggered
    if (d > 130 && d < 340 && m.skillCd <= 0 && !state.balloon.boarded && !state.dragon.riding) { m.windup = 0.55; m.skillCd = 3.4; m.aimX = (p.x - m.x) / d; m.aimY = (p.y - m.y) / d; } // aim locks now; the lane drawn is the lane travelled
    if (!isWater(nx, m.y)) m.x = nx;
    if (!isWater(m.x, ny)) m.y = ny;
    if (d < 66 && p.hurtCd <= 0 && !state.balloon.boarded && !state.dragon.riding && !state.trainRiding && !state.colossus.riding && !state.dive.active && !perfectDodge(m.name)) {
      p.hp--; p.hurtCd = 1.1; sfx('hurt'); state.combo = 0;
      burst(p.x, p.y - 40, '#ff9a9a', 14, 150);
      toast(`${m.name} hits! (${Math.max(0, p.hp)} hearts)`, 2);
      if (p.hp <= 0) recoverAtVillage('The beasts of the vale are strong. Rest, then hunt again.');
    }
  }
  mobs = mobs.filter((m) => m.hp > 0 && (m.siege || m.delve || dist(m.x, m.y, p.x, p.y) < 1500));
  for (const dr of drops) {
    const d = dist(p.x, p.y, dr.x, dr.y);
    if (d < 130) { dr.x += (p.x - dr.x) * dt * 6; dr.y += (p.y - dr.y) * dt * 6; }
    if (d < 42 && !dr.taken) {
      dr.taken = true; sfx('coin');
      if (dr.kind === 'coin') { p.coins += dr.n; p.earned += dr.n; toast(`+${dr.n} coins`, 1.6); }
      if (dr.kind === 'essence') { p.essence += dr.n; toast(`+${dr.n} essence — build the village!`, 2); }
      if (dr.kind === 'heart') { p.hp = Math.min(p.maxHp, p.hp + 1); toast('+1 heart', 1.6); }
    }
  }
  drops = drops.filter((dr) => !dr.taken);
  for (const nd of NODES) {
    nd.cd = Math.max(0, nd.cd - dt);
    if (nd.cd <= 0 && dist(p.x, p.y, nd.x, nd.y) < 78 && !state.balloon.boarded && !state.dive.active) {
      nd.cd = 45; state.gathered++; sfx('coin'); burst(nd.x, nd.y - 40, '#ffe9a8', 18, 130);
      const gotStock = nd.resN + (hasTech('metal') ? 1 : 0) + (hasTalent('gatherer') ? 1 : 0);
      state.village.stock[nd.res] = (state.village.stock[nd.res] || 0) + gotStock;
      if (nd.kind === 'coin') { p.coins += nd.n; p.earned += nd.n; toast(`Gathered ${nd.name}: +${nd.n} coins, +${gotStock}${RES_ICON[nd.res]} village stock`, 2.4); }
      else { p.essence += nd.n; toast(`Gathered ${nd.name}: +${nd.n} essence, +${gotStock}${RES_ICON[nd.res]} village stock`, 2.4); }
      gainXp(4, 'gather');
    }
  }
}
function drawMob(ctx, m, time) {
  const bob = Math.abs(Math.sin(time * 7 + m.phase)) * 6;
  ctx.save(); ctx.translate(m.x, m.y - bob);
  ctx.fillStyle = 'rgba(30,50,40,0.3)';
  ctx.beginPath(); ctx.ellipse(0, 12 + bob, 34, 10, 0, 0, Math.PI * 2); ctx.fill();
  if (!drawSprite(ctx, m.sprite, 0, 14, 104, state.player.x < m.x ? -1 : 1, 0, false, m.hurt > 0 ? 'brightness(1.7)' : 'none')) {
    ctx.fillStyle = m.color;
    ctx.beginPath(); ctx.ellipse(0, -26, 38, 30, 0, 0, Math.PI * 2); ctx.fill();
  }
  if (m.windup > 0) {
    // Ground truth: slam edge = its 150 hit radius; lane width = twice
    // the 66 contact radius, aimed where the beast will actually go.
    const prog = clamp(1 - m.windup / 0.55, 0, 1);
    if (m.skill === 'slam') drawGroundTelegraph(ctx, 0, 14 + bob, 150, prog, 'skill');
    else if (m.aimX !== undefined) drawChargeLane(ctx, 0, 14 + bob, Math.atan2(m.aimY, m.aimX), 330, 132, prog, 'basic');
  }
  // HP bar + name: every beast shows its health.
  ctx.fillStyle = 'rgba(16,24,20,0.72)'; ctx.beginPath(); ctx.roundRect(-42, -122, 84, 26, 7); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = '800 11px system-ui, sans-serif';
  ctx.fillText(m.name, 0, -110);
  ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(-36, -106, 72, 6);
  ctx.fillStyle = '#e84a5a'; ctx.fillRect(-36, -106, 72 * Math.max(0, m.hp) / m.maxHp, 6);
  ctx.restore();
}
function updateElites(dt) {
  const p = state.player;
  for (const e of elites) {
    if (e.boss && !isNight()) { e.x += (e.homeX - e.x) * dt; e.y += (e.homeY - e.y) * dt; continue; }
    if (e.hp <= 0) { e.respawn -= dt; if (e.respawn <= 0) { e.hp = e.maxHp; e.x = e.homeX; e.y = e.homeY; } continue; }
    e.hurt = Math.max(0, e.hurt - dt);
    e.chargeCd = Math.max(0, (e.chargeCd || 0) - dt);
    const d = dist(p.x, p.y, e.x, e.y);
    let nx = e.x, ny = e.y;
    if (e.windup > 0) {
      // Telegraph: rooted, shaking, red ring collapsing — then it charges.
      e.windup -= dt;
      nx += (rng() - 0.5) * 130 * dt; ny += (rng() - 0.5) * 130 * dt;
      if (e.windup <= 0 && d > 1) { e.chargeT = 0.55; e.chargeVx = (e.aimX ?? (p.x - e.x) / d) * 560; e.chargeVy = (e.aimY ?? (p.y - e.y) / d) * 560; sfx('swing'); }
    } else if (e.chargeT > 0) {
      e.chargeT -= dt;
      nx += e.chargeVx * dt; ny += e.chargeVy * dt;
      if (rng() < dt * 30) particles.push({ x: e.x, y: e.y - 40, vx: -e.chargeVx * 0.15, vy: -20, life: 0.45, max: 0.45, color: 'rgba(190,120,255,0.8)', size: 5, grav: 0 });
    } else if (d < 300 && d > 130 && e.chargeCd <= 0 && !state.boat.boarded) {
      e.windup = 0.7; e.chargeCd = 4.2; e.aimX = (p.x - e.x) / d; e.aimY = (p.y - e.y) / d; // lane drawn = lane charged
    } else if (d < 520 && d > 74) { nx += (p.x - e.x) / d * 118 * dt; ny += (p.y - e.y) / d * 118 * dt; }
    else if (d >= 520) { nx += (e.homeX - e.x) * dt * 0.4; ny += (e.homeY - e.y) * dt * 0.4; }
    if (!isWater(nx, e.y)) e.x = nx;
    if (!isWater(e.x, ny)) e.y = ny;
    if (d < 84 && perfectDodge(e.name)) { /* rolled through it */ }
    else if (d < 84 && p.hurtCd <= 0 && !state.dive.active) {
      p.hp--; p.hurtCd = 1.1; sfx('hurt'); state.combo = 0;
      burst(p.x, p.y - 40, '#ff9a9a', 16, 160);
      toast(`${e.name} strikes! (${Math.max(0, p.hp)} hearts)`, 2);
      if (p.hp <= 0) recoverAtVillage('Easy now. Rest, then try again — the road is still lit.');
    }
  }
}
const FLIGHT_KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus'];
function updateFlight() {
  const p = state.player;
  for (const l of LANDMARKS) {
    if (!state.discovered.includes(l.id) && dist(p.x, p.y, l.x, l.y) < 300) {
      state.discovered.push(l.id);
      toast(`Flight point discovered: ${l.name}  (T to travel)`, 3.6); gainXp(10, 'discover');
      if (state.discovered.length >= LANDMARKS.length) achieve('all-flight', 'Every Road Known');
      sfx('quest');
    }
  }
  if (input.pressed.has('KeyT') && state.race.id) { toast('🏁 No fast travel while the race clock runs — X to abandon.', 2.8); sfx('pop'); }
  else if (input.pressed.has('KeyT') && !state.dialog && !state.mapOpen && !state.techOpen && !state.won) state.flightOpen = !state.flightOpen;
  if (state.flightOpen) {
    for (let i = 0; i < LANDMARKS.length; i++) {
      if (input.pressed.has(FLIGHT_KEYS[i]) && state.discovered.includes(LANDMARKS[i].id)) {
        const spot = findDrySpot(LANDMARKS[i].x, LANDMARKS[i].y + 130, 0, 260, 24)
          || findDrySpot(LANDMARKS[i].x, LANDMARKS[i].y, 120, 320, 24)
          || { x: 884, y: 2151 };
        p.x = spot.x; p.y = spot.y;
        state.boat.boarded = false; state.cart.mounted = false; state.fishing = null; state.dive.active = false;
        state.camera.x = p.x; state.camera.y = p.y;
        state.flightOpen = false;
        burst(p.x, p.y - 50, '#ffe9a8', 36, 220);
        toast(`Flown to ${LANDMARKS[i].name}`, 2.6);
        sfx('lantern');
        questObjective();
      }
    }
    if (input.pressed.has('Escape')) state.flightOpen = false;
  }
}
const FISH = {
  harbor: ['Mist Carp', 'Fog Eel', 'Lantern Koi'], heights: ['Star Trout', 'Snow Minnow'],
  pinewood: ['Pine Perch', 'Wish Ribbonfish'], deep: ['Crystal Guppy', 'Humming Bass'],
  vale: ['Ember Minnow', 'Meadow Carp'], grove: ['Root Catfish', "Old Fen's Nemesis"],
  steppe: ['Sun Dace', 'Amber Chub'],
};
function updateFishing(dt) {
  const f = state.fishing; if (!f) return false;
  f.t += dt;
  const pos = (Math.sin(f.t * 2.6) + 1) / 2;
  if (input.pressed.has('Space') || input.clicked) {
    const p = state.player;
    if (Math.abs(pos - f.center) < f.width / 2) {
      const table = FISH[state.zone ? state.zone.id : 'vale'] || FISH.vale;
      const name = table[Math.floor(rng() * table.length)];
      const golden = rng() < 0.08;
      const value = (6 + Math.floor(rng() * 10)) * (golden ? 5 : 1);
      p.fish++; p.coins += value; p.earned += value; gainXp(golden ? 20 : 6, 'fish'); achieve('first-fish', 'First Catch');
      if (golden) { state.goldenFish++; achieve('golden-fish', 'Golden Catch'); }
      burst(p.x, p.y - 60, golden ? '#ffd23c' : '#a8e6ff', golden ? 52 : 26, 200);
      toast(golden ? `✦ GOLDEN ${name}!  +${value} coins  (${p.fish} fish)` : `Caught a ${name}!  +${value} coins  (${p.fish} fish)`, 3.6);
      sfx('coin');
    } else { toast('It slipped away…', 2); sfx('pop'); }
    state.fishing = null;
    return true;
  }
  if (f.t > 9 || input.pressed.has('KeyE') || input.pressed.has('Escape')) {
    state.fishing = null;
    return true;
  }
  const ax = input.axis();
  if (ax.x || ax.y) {
    state.fishing = null; toast('Line reeled in.', 1.6);
  }
  return false;
}

function update(dt, time) {
  const p = state.player;
  // Clock: a full day in four minutes.
  const before = state.timeOfDay;
  state.timeOfDay = (state.timeOfDay + dt / 240) % 1;
  const zone = zoneAt(p.x, p.y);
  if (state.zone && zone.id !== state.zone.id) state.zoneBanner = { zone, t: 3.6 };
  state.zone = zone;
  if (state.zoneBanner) state.zoneBanner.t -= dt;
  if (state.chapterCard) state.chapterCard.t -= dt;
  updateSideQuest();
  if (state.combo > 0) { state.comboTimer -= dt; if (state.comboTimer <= 0) state.combo = 0; }
  if (p.fireflies >= 10) {
    const pet = state.pet;
    pet.phase += dt * 6;
    const tx = p.x - Math.cos(p.angle) * 46, ty = p.y - 54 + Math.sin(pet.phase) * 7;
    pet.x += (tx - pet.x) * Math.min(1, dt * 3.2);
    pet.y += (ty - pet.y) * Math.min(1, dt * 3.2);
    if (!state.achievements.pet) achieve('pet', 'A Firefly Friend');
  }
  saveTimer -= dt; if (saveTimer <= 0) { saveTimer = 5; if (!shot) saveGame(); }
  if (state.meal.t > 0) { state.meal.t -= dt; if (state.meal.t <= 0) { toast(`${state.meal.icon} ${state.meal.name} buff fades — cook again at the bakery hearth.`, 2.6); state.meal.id = ''; } }
  updateRocket(dt);
  updateCaravans(dt);
  updateTrain(dt);
  updateFields(dt);
  updateStarfall(dt, before);
  updateSkyIsles(dt);
  updateDive(dt);
  updateHome(dt);
  updateColony(dt);
  updateLineages(dt);
  updateWildlife(dt, time);
  updateAurora(dt);
  updatePower(dt);
  updateFleet(dt);
  updateFestival(dt);
  updatePost(dt);
  updateMuseum(dt);
  updateTroupe(dt);
  updateApiaries(dt);
  updateCableways(dt);
  updateAqueducts(dt);
  updateOrchards(dt);
  updateRanches(dt);
  updateMines(dt);
  updateMeteo(dt);
  updateWeave(dt);
  updateKilns(dt);
  updatePresses(dt);
  updateGlassworks(dt);
  updateInns(dt);
  updateSawmills(dt);
  updateDyeWorks(dt);
  updateChandleries(dt);
  updateTanneries(dt);
  updateBreweries(dt);
  updateBathhouses(dt);
  updateGlasshouses(dt);
  updateSmokehouses(dt);
  updateBellTowers(dt);
  updateSkyLanterns(dt);
  updateKites(dt);
  updateIceHouses(dt);
  updateColossus(dt);
  updateResonance(dt);
  updateTide(dt);
  if (!(state.dialog || state.mapOpen || state.journalOpen || state.techOpen || state.talentOpen)) updateSiege(dt);
  {
    // Economy: Ember Village trade plus every founded town's market tax.
    const townIncome = OUTPOSTS.filter(outpostFounded).reduce((a, o) => a + o.income, 0)
      + (wonderBuilt('lighthouse') ? 6 : 0) + state.home.stage * 2 + state.colony.stage * 3; // tenants + lunar exports
    if (state.village.built.includes('bakery') || townIncome) {
      state.village.incomeT += dt;
      if (state.village.incomeT > 24) {
        state.village.incomeT = 0;
        const gain = Math.ceil(((state.village.built.includes('bakery')
          ? 2 + state.village.built.length * 2 + Math.floor(state.village.pop / 25) : 0) + townIncome) * seasonOf(state.day).trade * moraleMult());
        state.player.coins += gain; state.player.earned += gain;
        const nearHome = dist(p.x, p.y, 884, 2140) < 950
          || OUTPOSTS.some((o) => outpostFounded(o) && dist(p.x, p.y, o.x, o.y) < 950);
        if (nearHome) toast(`🏛 Trade +${gain} coins (pop ${state.village.pop}${townIncome ? `, towns +${townIncome}` : ''})`, 2.4);
      }
    }
  }
  if (state.village.built.includes('bakery')) {
    // Generations: fed by the bakery, schooled by the Vale School, the
    // population grows toward what its buildings and towns can house.
    // Every +20 souls a new generation takes up the lanterns.
    const v = state.village;
    const cap = 12 + BUILDINGS.filter((b) => v.built.includes(b.id)).reduce((a, b) => a + b.pop, 0)
      + v.built.length * 8 + OUTPOSTS.filter(outpostFounded).reduce((a, o) => a + o.pop, 0)
      + WONDERS.filter((w) => wonderBuilt(w.id)).reduce((a, w) => a + w.pop, 0)
      + state.home.stage * 4 + state.colony.stage * 12 + state.energy.built.length * 6 + state.fleet.built.length * 4 + state.post.stamps.length * 2 + state.cable.built.length * 5 + state.aqua.built.length * 4 + state.orchard.planted.length * 5 + state.ranch.built.length * 4 + state.mine.built.length * 4 + state.meteo.built.length * 4 + state.weave.built.length * 4 + state.kiln.built.length * 4 + state.press.built.length * 4 + state.glass.built.length * 4 + state.inn.built.length * 4 + state.saw.built.length * 4 + state.dye.built.length * 4 + state.chandle.built.length * 4 + state.tan.built.length * 4 + state.brew.built.length * 4 + state.bath.built.length * 4 + state.glasshouse.built.length * 4 + state.smoke.built.length * 4 + state.bell.built.length * 4 + state.newyear.built.length * 4 + state.kite.built.length * 4 + state.ice.built.length * 4; // homestead, lunar colonists, electrified housing, sailors' cottages, postmasters, cableway keepers, water-keepers, orchard families, ranch families, miner families, observer families, weaver families, potter families, printer families, glassblower families, innkeeper families, sawyer families, dyer families, chandler families, tanner families, brewer families, bath-keeper families, gardener families, smoker families, bell-ringer families, lantern-keeper families, kite-maker families, ice-keeper families
    v.growthT += dt;
    if (v.growthT > (v.built.includes('school') ? 16 : 26) * (wonderBuilt('gardens') ? 0.65 : 1) * (1 - state.festival.morale / 400) * sawPlankFactor()) {
      v.growthT = 0;
      if (v.pop < cap) {
        v.pop++;
        const gen = 1 + Math.floor((v.pop - 12) / 20);
        if (gen > v.gen) {
          v.gen = gen; sfx('quest'); gainXp(20, 'generation');
          for (let i = 0; i < 4; i++) launchFirework(884 + (rng() - 0.5) * 800, 1980);
          toast(`👶 Generation ${gen} of Ember Village — ${v.pop} souls under the lanterns!`, 4.5);
          if (gen >= 3) achieve('generation-3', 'Three Generations');
        }
      }
    }
    // Research: school and observatory annex turn quiet days into science;
    // every 10 points is a breakthrough worth essence.
    if (v.built.includes('school')) {
      v.researchT += dt;
      if (v.researchT > 20) {
        v.researchT = 0;
        const before = Math.floor((v.science || 0) / 10);
        gainResearch((v.built.includes('observatory2') ? 2 : 1) + (wonderBuilt('library') ? 1 : 0) + (state.festival.morale >= 60 ? 1 : 0));
        if (Math.floor((v.science || 0) / 10) > before) {
          const pay = wonderBuilt('spire') ? 2 : 1;
          p.essence += pay; sfx('shard');
          toast(`🔬 Research breakthrough! Village science ${v.science} — +${pay} essence · ${v.research} pts to spend (C = tech tree)`, 3.6);
        }
      }
    }
  }
  state.weatherTimer -= dt;
  if (state.weatherTimer <= 0) {
    state.weatherTimer = 45 + rng() * 55;
    state.weather = state.weather === 'rain' ? 'clear' : (rng() < 0.45 ? 'rain' : 'clear');
    if (state.weather === 'rain') toast('🌧 Rain over the vale — wider fishing bite window.', 3);
  }
  const paused = !!(state.dialog || state.mapOpen || state.flightOpen || state.journalOpen || state.techOpen || state.talentOpen || state.won);
  if (input.pressed.has('KeyX') && state.race.id && !state.dialog) cancelRace();
  if (!paused) { updateElites(dt); updateMobs(dt); updateRace(dt); updateDelve(dt); }
  updateFlight();
  const fishConsumed = !paused && updateFishing(dt);
  if (state.seasonBanner) state.seasonBanner.t -= dt;
  if (state.timeOfDay < before) {
    state.day++;
    const s = seasonOf(state.day);
    state.season = s;
    if (!state.seasonsSeen.includes(SEASONS.indexOf(s))) state.seasonsSeen.push(SEASONS.indexOf(s));
    state.seasonBanner = { season: s, t: 5 };
    state.lineage.births++;
    if (state.village.built.includes('bakery')) state.village.pop++;
    const birthFam = FAMILIES[state.day % FAMILIES.length];
    toast(`${s.icon} Day ${state.day} — ${s.name} in Lantern Vale: ${s.perk} · 👶 a child is born to the ${birthFam.name} · 🎪 today: ${todayFestival().name} in ${todayFestival().region}`, 5.5);
    if (state.seasonsSeen.length >= 4) achieve('four-seasons', 'Four Seasons of the Vale');
  }
  const night = state.timeOfDay < 0.26 || state.timeOfDay > 0.8;
  updateMusic(night);

  if (input.pressed.has('KeyM') || input.pressed.has('Tab')) { state.mapOpen = !state.mapOpen; if (state.mapOpen) { state.flightOpen = false; state.journalOpen = false; state.techOpen = false; state.talentOpen = false; } sfx('pop'); }
  if (input.pressed.has('Escape')) { state.mapOpen = false; state.journalOpen = false; state.techOpen = false; state.talentOpen = false; }
  if (input.pressed.has('KeyJ') && !state.dialog) { state.journalOpen = !state.journalOpen; if (state.journalOpen) { state.mapOpen = false; state.flightOpen = false; state.techOpen = false; state.talentOpen = false; } sfx('pop'); }
  if (input.pressed.has('KeyC') && !state.dialog) { state.techOpen = !state.techOpen; if (state.techOpen) { state.mapOpen = false; state.flightOpen = false; state.journalOpen = false; state.talentOpen = false; } sfx('pop'); }
  if (input.pressed.has('KeyP') && !state.dialog) { state.talentOpen = !state.talentOpen; if (state.talentOpen) { state.mapOpen = false; state.flightOpen = false; state.journalOpen = false; state.techOpen = false; } sfx('pop'); }
  if (state.talentOpen) for (let i = 0; i < TALENTS.length; i++)
    if (input.pressed.has('Digit' + (i + 1))) learnTalent(TALENTS[i]);
  if (state.techOpen) for (let i = 0; i < TECHS.length; i++)
    if (input.pressed.has('Digit' + (i + 1))) researchTech(TECHS[i]);
  if (input.pressed.has('KeyG') && !state.dialog && !state.mapOpen && !state.journalOpen) switchForm();
  if (input.pressed.has('KeyH') && !state.dialog && !state.mapOpen && !state.journalOpen) toggleLens();
  if (input.pressed.has('KeyQ')) { const hh = HEARTSTONES.find((h) => dist(p.x, p.y, h.x, h.y) < 170); if (hh) tuneHeartstone(hh, 'overcharged'); }
  if (input.pressed.has('KeyQ') && state.village.built.includes('bakery') && dist(p.x, p.y, HEARTH.x, HEARTH.y) < 140) {
    state.cookIdx = (state.cookIdx + 1) % RECIPES.length;
    const r = RECIPES[state.cookIdx];
    toast(`🍳 Recipe: ${r.icon} ${r.name} (${costText(r.cost)} · ${r.buff}) — E to cook, Q to cycle`, 2.8); sfx('pop');
  }
  if (input.pressed.has('KeyQ')) {
    const near = MARKETS.find((m) => dist(p.x, p.y, m.x, m.y) < 140);
    if (near) {
      state.market.idx = (state.market.idx + 1) % GOODS.length;
      const g = GOODS[state.market.idx];
      toast(`⚖ ${near.name}: ${g.icon} ${g.name} @ ${marketPrice(near, g)}c today (held ${state.market.cargo[g.id] || 0}) — E to trade, Q to cycle`, 3);
      sfx('pop');
    }
  }
  if (input.pressed.has('KeyQ') && dist(p.x, p.y, FLEET_OFFICE.x, FLEET_OFFICE.y) < 150) {
    state.fleet.idx = (state.fleet.idx + 1) % SHIPS.length;
    const sh = selectedShip();
    toast(`⛵ ${sh.icon} ${sh.name} — ${shipBuilt(sh) ? (shipReady(sh) ? 'cargo ready to unload!' : shipAway(sh) ? `at sea, home in ${Math.ceil(state.fleet.away[sh.id])}s` : `ready to sail → ${sh.dest}`) : `keel waiting (${costText(sh.cost, sh.coins)})`} · E to act, Q to cycle`, 3.2);
    sfx('pop');
  }
  if (input.pressed.has('KeyR')) { state.routeOn = !state.routeOn; toast(state.routeOn ? 'Golden route shown' : 'Golden route hidden'); }
  if (input.pressed.has('KeyN')) toast(toggleMute() ? 'Sound off' : 'Sound on');
  if (input.wheel) state.camera.zoom = clamp(state.camera.zoom * (input.wheel > 0 ? 0.9 : 1.11), 0.55, 1.7);

  if (state.dialog) {
    if (input.pressed.has('KeyE') || input.pressed.has('Space') || input.pressed.has('Enter') || input.clicked) state.dialog = null;
  } else if (!state.mapOpen && !state.flightOpen && !state.journalOpen && !state.techOpen && !state.talentOpen && !state.won) {
    const axis = input.axis();
    // Dodge roll (F): a stamina burst with i-frames — the answer to an
    // elite's telegraphed charge. Still bound by water and walls.
    p.dodgeCd = Math.max(0, p.dodgeCd - dt);
    if (input.pressed.has('KeyF') && !state.cart.mounted && !state.boat.boarded && !state.colossus.riding && !state.dive.active
        && !state.fishing && !state.cable.riding && p.dodgeT <= 0 && p.dodgeCd <= 0) {
      const rollCost = hasTalent('perfect') ? 0.12 : 0.25;
      if (p.stamina >= rollCost) {
        const dx = (axis.x || axis.y) ? axis.x : Math.cos(p.angle);
        const dy = (axis.x || axis.y) ? axis.y : Math.sin(p.angle);
        // Ice houses keep chilled rations for the bearer: the
        // dodge roll recovers faster per house standing.
        p.dodgeT = 0.32; p.dodgeCd = 0.55 * (1 - state.ice.built.length * 0.07); p.dodgePerfect = false;
        p.dodgeVx = dx * 760; p.dodgeVy = dy * 760;
        p.stamina -= rollCost; p.swing = 0; sfx('swing');
        const dGrade = pulseGrade();
        if (dGrade.id !== 'free') {
          state.tide.pulseDodges++; p.stamina = Math.min(1, p.stamina + rollCost * (dGrade.id === 'perfect' ? 1 : 0.5));
          burst(p.x, p.y - 40, '#8fd0ff', 24, 200); sfx('bell');
          toast(`💓 ${dGrade.label} PULSE DODGE — rolled on the heartbeat, stamina ${dGrade.id === 'perfect' ? 'refunded' : 'half back'}! (${state.tide.pulseDodges})`, 2.2);
          gainXp(3, 'pulse');
          if (state.tide.pulseDodges >= 10) achieve('pulse-dodge-10', 'Heartbeat Dancer');
        }
      } else toast('Too winded to roll — let stamina recover.', 1.6);
    }
    const dodging = p.dodgeT > 0;
    if (dodging) {
      p.dodgeT -= dt;
      particles.push({ x: p.x, y: p.y - 26, vx: -p.dodgeVx * 0.08, vy: -14, life: 0.4, max: 0.4, color: 'rgba(168,230,255,0.75)', size: 6, grav: 0 });
    }
    const wantSprint = !dodging && input.sprinting() && p.stamina > 0.02 && (axis.x || axis.y);
    // Kite fields put the wind at your back: sprinting drains slower per field.
    if (wantSprint) p.stamina = Math.max(0, p.stamina - dt * 0.32 * (1 - state.kite.built.length * 0.08));
    else if (!dodging) p.stamina = Math.min(1, p.stamina + dt * 0.22 * (1 + state.brew.built.length * 0.12)); // vale brew in the flask: stamina returns faster per brewery
    let speed = state.dive.active ? (wantSprint ? 305 : 215) : state.dragon.riding ? (wantSprint ? 980 : 780) * (1 + Math.min(0.15, state.dragon.bond * 0.01)) : state.balloon.boarded ? (state.village.built.includes('works') ? 720 : 560) * (hasTech('skytrade') ? 1.15 : 1) : state.boat.boarded ? 350 : wantSprint ? 405 : 245;
    if (state.cart.mounted) speed = (onRoad(p.x, p.y) ? 700 : 470) * (hasTech('carto') ? 1.25 : 1);
    if (!state.cart.mounted && !state.horse.mounted && !state.boat.boarded && !state.balloon.boarded && !state.dragon.riding) speed *= formSpeedMult();
    if (state.horse.mounted) speed = (wantSprint ? 640 : 470) * (1 + Math.min(0.2, state.horse.bond * 0.01) + state.tan.built.length * 0.015); // bond and a tannery saddle make Ember faster
    if (mealActive('stew') && !state.cart.mounted && !state.boat.boarded && !state.balloon.boarded && !state.dive.active) speed *= 1.15; // ember stew in the legs
    if (hasTalent('swift') && !state.cart.mounted && !state.boat.boarded && !state.balloon.boarded) speed *= 1.14; // Swift Boots
    if (state.home.restedT > 0 && !state.cart.mounted && !state.horse.mounted && !state.boat.boarded && !state.balloon.boarded && !state.dive.active) speed *= 1.08; // Rested legs
    if (!state.boat.boarded && !state.balloon.boarded && !state.dragon.riding && !state.dive.active && onPavedRoad(p.x, p.y)) speed *= 1.18; // golden stone underfoot
    if (breathPhase().id === 'exhale' && !state.boat.boarded && !state.dive.active) speed *= 1.12; // the land exhales under you
    const accel = state.dragon.riding ? 2.6 : state.balloon.boarded ? 1.6 : state.cart.mounted ? 3.2 : 11;
    if (dodging) {
      const k = 0.55 + 0.45 * Math.max(0, p.dodgeT) / 0.32;
      p.vx = p.dodgeVx * k; p.vy = p.dodgeVy * k;
    } else {
      p.vx = lerp(p.vx, axis.x * speed, Math.min(1, accel * dt));
      p.vy = lerp(p.vy, axis.y * speed, Math.min(1, accel * dt));
    }
    if (state.trainRiding) { p.vx = 0; p.vy = 0; rideFollow(); }
    if (state.colossus.riding) { p.vx = 0; p.vy = 0; }
    if (state.cable.riding) { p.vx = 0; p.vy = 0; }
    const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
    if (walkable(nx, p.y)) p.x = nx; else p.vx = 0;
    if (walkable(p.x, ny)) p.y = ny; else p.vy = 0;
    if (!state.balloon.boarded && !state.dragon.riding && !state.trainRiding && !state.cable.riding && !state.colossus.riding && !state.dive.active) collide(p, state.cart.mounted || state.horse.mounted ? 34 : 16);
    const spd = Math.hypot(p.vx, p.vy);
    p.moving = spd > 24;
    if (p.moving) {
      p.angle = Math.atan2(p.vy, p.vx);
      if (Math.abs(p.vx) > 18) p.facing = p.vx < 0 ? -1 : 1;
      p.walkPhase += dt * (state.cart.mounted ? 4 : spd / 26);
      if (state.cart.mounted && rng() < dt * 22) {
        particles.push({ x: p.x - p.vx * 0.08, y: p.y + 8, vx: -p.vx * 0.14, vy: -18 - rng() * 26, life: 0.6, max: 0.6, color: 'rgba(222,200,150,0.8)', size: 4 + rng() * 5, grav: -30 });
      }
    }
    if (state.boat.boarded) {
      state.boat.x = p.x; state.boat.y = p.y;
      if (spd > 60 && rng() < dt * 26) {
        particles.push({ x: p.x + (rng() - 0.5) * 70, y: p.y + 16 + rng() * 14, vx: -p.vx * 0.12, vy: 8, life: 0.9, max: 0.9, color: 'rgba(220,245,255,0.85)', size: 3 + rng() * 4, grav: 0 });
      }
    }
    if (state.balloon.boarded) {
      state.balloon.x = p.x; state.balloon.y = p.y;
      state.balloon.alt = Math.min(1, state.balloon.alt + dt * 0.8);
      if (rng() < dt * 10) particles.push({ x: p.x + (rng() - 0.5) * 30, y: p.y - 120 * state.balloon.alt, vx: -p.vx * 0.1, vy: 26, life: 0.7, max: 0.7, color: 'rgba(255,214,150,0.8)', size: 3.5, grav: 0 });
    } else state.balloon.alt = Math.max(0, state.balloon.alt - dt * 1.4);
    if (state.dragon.riding) {
      const d = state.dragon;
      d.x = p.x; d.y = p.y; d.facing = p.facing; d.phase += dt * (4 + spd / 160);
      d.alt = Math.min(1, d.alt + dt * 0.9); d.breathCd = Math.max(0, d.breathCd - dt);
      if (spd > 300) { d.bondT = (d.bondT || 0) + dt;
        if (d.bondT > 8) { d.bondT = 0; d.bond += 1;
          if (d.bond % 5 === 0) { toast(`🐲 Bond ${d.bond} — Pyra flies faster and trusts your lantern.`, 2.6); gainXp(6, 'dragon-bond'); } } }
      if (rng() < dt * 8) particles.push({ x: p.x - p.vx * 0.06, y: p.y - 130 * d.alt + 30, vx: -p.vx * 0.08, vy: 18, life: 0.6, max: 0.6, color: 'rgba(255,190,110,0.75)', size: 4, grav: 0 });
    } else state.dragon.alt = Math.max(0, state.dragon.alt - dt * 1.6);
    if (state.horse.mounted) {
      state.horse.x = p.x; state.horse.y = p.y; state.horse.facing = p.facing;
      state.horse.phase += spd * dt / 30;
      if (spd > 300) { state.horse.bondT = (state.horse.bondT || 0) + dt;
        if (state.horse.bondT > 6) { state.horse.bondT = 0; state.horse.bond += 1;
          if (state.horse.bond % 5 === 0) { toast(`🐴 Bond ${state.horse.bond} — Ember gallops faster for you now.`, 2.6); gainXp(4, 'horse-bond'); } } }
      if (spd > 120 && rng() < dt * 20) particles.push({ x: p.x - p.vx * 0.07, y: p.y + 10, vx: -p.vx * 0.12, vy: -14 - rng() * 22, life: 0.55, max: 0.55, color: 'rgba(222,200,150,0.8)', size: 4 + rng() * 4, grav: -30 });
    }
    if (state.cart.mounted) {
      state.cart.x = p.x; state.cart.y = p.y;
      state.cart.facing = p.facing; state.cart.speed = spd;
      state.cart.wheel += spd * dt / 19 * (p.vx < 0 ? -1 : 1);
    }
    // Sword swing.
    p.swingCd = Math.max(0, p.swingCd - dt);
    p.swing = Math.max(0, p.swing - dt * 3.4);
    if (state.colossus.riding && input.pressed.has('Space')) ringColossusBell();
    if (!fishConsumed && (input.pressed.has('Space') || input.clicked) && p.swingCd <= 0 && !state.cart.mounted && !state.trainRiding && !state.colossus.riding && !state.dive.active && p.dodgeT <= 0) {
      p.swing = 1; p.swingCd = state.dragon.riding ? 0.55 : 0.38; sfx('swing');
      const reach = state.dragon.riding ? 2.7 : 1;
      const grade = pulseGrade();
      p.swingTier = grade.id === 'perfect' ? 'ult' : grade.id === 'good' ? 'skill' : 'basic'; // power tier reads in the arc
      const ambush = breathPhase().id === 'hold';
      const hit = damageFormula(swordDamage() + (state.dragon.riding ? 1 : 0), grade, ambush);
      const dmg = hit.dmg;
      if (ambush) { state.tide.ambushes++; toast(`🤫 SILENCE AMBUSH — struck in the held breath! (${state.tide.ambushes})`, 2.2); if (state.tide.ambushes >= 5) achieve('ambush-5', 'Knife in the Silence'); }
      if (grade.id !== 'free') {
        state.tide.crits++;
        if (grade.id === 'perfect') { state.tide.perfects = (state.tide.perfects || 0) + 1; if (state.tide.perfects >= 10) achieve('pulse-perfect-10', 'Perfect Resonance'); }
        burst(p.x, p.y - 60, '#8fd0ff', 30, 240); burst(p.x, p.y - 60, '#ffd23c', 18, 180);
        sfx('bell'); toast(`💓 ${grade.label} RESONANCE ×${hit.mult.toFixed(2).replace(/0$/, '')} — ${dmg} dmg on the vale's heartbeat! (${state.tide.crits})`, 2.2);
        gainXp(grade.id === 'perfect' ? 5 : 3, 'pulse');
        if (state.tide.crits >= 10) achieve('pulse-10', 'On the Heartbeat');
      }
      if (state.dragon.riding) for (let k = 0; k < 26; k++) {
        const a = p.angle + (rng() - 0.5) * 0.7, sp = 320 + rng() * 380;
        particles.push({ x: p.x + Math.cos(p.angle) * 90, y: p.y - 120 + Math.sin(p.angle) * 60, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.6 + 60, life: 0.55, max: 0.55, color: k % 3 ? 'rgba(255,140,50,0.9)' : 'rgba(255,210,110,0.95)', size: 7 + rng() * 7, grav: 0 });
      }
      for (const w of wisps) {
        if (dist(p.x, p.y - 30, w.x, w.y - 30) < 96 * reach) {
          w.hp -= dmg; w.hurt = 0.25; sfx('hit'); bumpCombo();
          burst(w.x, w.y - 32, '#b8a8ff', 14, 150);
          w.x = clamp(w.x + (w.x - p.x) * 0.55, 60, WORLD.w - 60);
          w.y = clamp(w.y + (w.y - p.y) * 0.55, 80, WORLD.h - 60);
          if (w.hp <= 0) { p.essence++; p.coins += 6; p.earned += 6; burst(w.x, w.y - 32, '#d8ccff', 34, 220); toast('Wisp scattered  +6 coins'); }
        }
      }
      wisps = wisps.filter((w) => w.hp > 0);
      for (const m of mobs) {
        if (dist(p.x, p.y - 30, m.x, m.y - 30) < 104 * reach) {
          m.hp -= dmg; m.hurt = 0.25; sfx('hit'); bumpCombo();
          burst(m.x, m.y - 40, '#ffd8a8', 14, 160);
          m.x = clamp(m.x + (m.x - p.x) * 0.4, 60, WORLD.w - 60);
          m.y = clamp(m.y + (m.y - p.y) * 0.4, 80, WORLD.h - 60);
          if (m.hp <= 0) {
            drops.push({ x: m.x, y: m.y, kind: 'coin', n: hasTalent('pockets') ? Math.ceil(m.coins * 1.25) : m.coins });
            if (rng() < (hasTalent('soul') ? 0.85 : 0.55)) drops.push({ x: m.x + 26, y: m.y + 8, kind: 'essence', n: resonanceLootMult() });
            if (rng() < 0.3) drops.push({ x: m.x - 26, y: m.y + 8, kind: 'heart', n: 1 });
            state.kills++; if (m.siege) state.siege.killed++;
            gainXp(6, 'mob'); toast(`${m.name} felled! Loot dropped.`, 2.2);
          }
        }
      }
      mobs = mobs.filter((m) => m.hp > 0);
      for (const e of elites) {
        if (e.hp > 0 && dist(p.x, p.y - 30, e.x, e.y - 60) < 130 * reach) {
          e.hp -= dmg; e.hurt = 0.25; sfx('hit'); bumpCombo();
          burst(e.x, e.y - 70, '#d8a8ff', 20, 190);
          if (e.hp <= 0 && e.boss) {
            e.respawn = 240; state.kills++; p.essence += 15; p.coins += 300; p.earned += 300;
            p.hp = p.maxHp; gainXp(80, 'boss');
            for (let i = 0; i < 8; i++) launchFirework(e.x + (rng() - 0.5) * 700, e.y - 140);
            toast('👑 UMBRA FALLS! +300 coins, +15 essence — the vale breathes again!', 6);
            achieve('world-boss', 'Kingslayer of the Night');
            if (QUESTS[state.questIndex] && QUESTS[state.questIndex].id === 'nightking')
              advanceQuest('Old Fen', 'The crown is ash and the tree breathes easy. One road remains, traveler — upward. Finish the rocket and carry our light to the stars.');
          } else if (e.hp <= 0) {
            e.respawn = 90; state.kills++; p.essence += 3; p.coins += 60; p.earned += 60;
            p.hp = Math.min(p.maxHp, p.hp + 2);
            burst(e.x, e.y - 70, '#f2c14e', 60, 300);
            toast(`★ Elite slain: ${e.name}!  +60 coins, +3 essence`, 4.5); gainXp(35, 'elite'); achieve('first-elite', 'Elite Hunter');
            sfx('quest');
          } else toast(`${e.name}: ${e.hp}/${e.maxHp}`, 1.4);
        }
      }
    }
    const it = nearestInteract();
    state.prompt = it ? it.label : '';
    { const heldGoods = GOODS.filter((g) => (state.market.cargo[g.id] || 0) > 0);
      if (heldGoods.length) {
        const top = heldGoods.sort((a, b) => state.market.cargo[b.id] - state.market.cargo[a.id])[0];
        const best = bestMarketFor(top, '');
        state.cargoLabel = `⚖ CARGO ${cargoCount()}/${cargoCap()} · ${heldGoods.map((g) => g.icon + '×' + state.market.cargo[g.id]).join(' ')} → ${best.market.name} @ ${best.price}c · trade profit ${state.market.profit}c`;
      } else state.cargoLabel = ''; }
    if (!fishConsumed && input.pressed.has('KeyE')) doInteract(it);
    // Harbor delivery by arrival, requiring the cart to be brought to Mist Harbor.
    if (state.questIndex === 3 && state.cart.cargo && dist(state.cart.x, state.cart.y, 3519, 2516) < 380) deliverCrate();
    if (state.questIndex === 5 && dist(p.x, p.y, 884, 2057) < 230 && !state.dialog) finishFestival();
  } else {
    state.prompt = '';
    if (state.won && (input.pressed.has('Enter') || input.clicked)) state.won = false;
  }
  p.hurtCd = Math.max(0, p.hurtCd - dt);
  if (!state.won) state.elapsed += dt;

  // Pickups.
  for (const group of [loot.coins, loot.fireflies, loot.shards]) {
    for (const item of group) {
      if (item.taken || dist(p.x, p.y, item.x, item.y) > 46) continue;
      item.taken = true;
      if (item.kind === 'coin') { const cn = hasTalent('pockets') ? 5 : 3; p.coins += cn; p.earned += cn; sfx('coin'); burst(item.x, item.y - 14, '#ffd873', 10, 90); }
      if (item.kind === 'firefly') { p.fireflies++; sfx('pop'); burst(item.x, item.y - 20, '#ffe9a8', 14, 80); toast(`Firefly befriended (${p.fireflies}/40)`); }
      if (item.kind === 'shard') {
        p.shards++; sfx('shard'); burst(item.x, item.y - 18, '#b8f0ff', 24, 140);
        if (state.questIndex === 2) {
          state.questCount = Math.min(5, loot.shards.filter((s) => s.taken).length);
          if (state.questCount >= 5) {
            state.cart.cargo = true;
            advanceQuest('Astrologer Nia', 'Five shards — the lens will sing again. Mira has loaded the wind cart in the village: bread and lamp oil for Mist Harbor. Ride!');
          } else { toast(`Star shard (${state.questCount}/5)`); questObjective(); }
        } else toast('Star shard gathered');
      }
    }
  }

  // NPCs amble around their homes; sheep graze the south meadow.
  for (const n of npcs) {
    const d = dist(n.x, n.y, n.tx, n.ty);
    if (d < 12) {
      n.moving = false; n.wait -= dt;
      if (n.wait <= 0) {
        const night = state.timeOfDay > 0.78 || state.timeOfDay < 0.26;
        if (night && n.home === 'village') { n.tx = 884 + (rng() - 0.5) * 260; n.ty = 2057 + (rng() - 0.5) * 170; }
        else { n.tx = n.homeX + (rng() - 0.5) * 190; n.ty = n.homeY + (rng() - 0.5) * 130; }
        if (isWater(n.tx, n.ty)) { n.tx = n.homeX; n.ty = n.homeY; }
        n.wait = 2 + rng() * 5;
      }
    } else {
      n.moving = true; n.walkPhase += dt * 7;
      const nx2 = n.x + (n.tx - n.x) / d * 52 * dt, ny2 = n.y + (n.ty - n.y) / d * 52 * dt;
      if (!isWater(nx2, ny2) && !colliders.some((c) => dist(nx2, ny2, c.x, c.y) < c.r + 14)) { n.x = nx2; n.y = ny2; } else { n.tx = n.homeX; n.ty = n.homeY; }
      n.facing = n.tx < n.x ? -1 : 1;
    }
    if (dist(p.x, p.y, n.x, n.y) < 90) n.facing = p.x < n.x ? -1 : 1;
  }
  for (const s of sheep) {
    const d = dist(s.x, s.y, s.tx, s.ty);
    if (d < 10) { s.moving = false; s.wait -= dt; if (s.wait <= 0) { s.tx = clamp(s.x + (rng() - 0.5) * 380, 238, 1955); s.ty = clamp(s.y + (rng() - 0.5) * 260, 2346, 3026); s.wait = 3 + rng() * 6; } }
    else { s.moving = true; s.walkPhase += dt * 8; const sx2 = s.x + (s.tx - s.x) / d * 44 * dt, sy2 = s.y + (s.ty - s.y) / d * 44 * dt; if (!isWater(sx2, sy2)) { s.x = sx2; s.y = sy2; } s.facing = s.tx < s.x ? -1 : 1; }
  }

  // Villagers live their day: plaza, stalls, and whichever halls stand.
  {
    const spots = [[884, 2057], [680, 1900], [1173, 1900], [770, 2140], [330, 2300], [1540, 1660],
      ...BUILDINGS.filter((b) => state.village.built.includes(b.id)).map((b) => [b.x, b.y + 90])];
    const nVis = visibleVillagers();
    for (let i = 0; i < nVis; i++) {
      const v = villagers[i];
      const d = dist(v.x, v.y, v.tx, v.ty);
      if (d < 12) {
        v.moving = false; v.wait -= dt;
        if (v.wait <= 0) {
          const night = state.timeOfDay > 0.78 || state.timeOfDay < 0.26;
          const sp = night ? [884, 2057] : spots[Math.floor(rng() * spots.length)];
          v.tx = sp[0] + (rng() - 0.5) * 220; v.ty = sp[1] + (rng() - 0.5) * 130;
          if (isWater(v.tx, v.ty)) { v.tx = 884; v.ty = 2057; }
          v.wait = 1.5 + rng() * 4;
        }
      } else {
        v.moving = true; v.walkPhase += dt * (v.kid ? 10 : 7);
        const sp2 = v.kid ? 74 : 54;
        const nx3 = v.x + (v.tx - v.x) / d * sp2 * dt, ny3 = v.y + (v.ty - v.y) / d * sp2 * dt;
        if (!isWater(nx3, ny3) && !colliders.some((c) => dist(nx3, ny3, c.x, c.y) < c.r + 12)) { v.x = nx3; v.y = ny3; }
        else { v.tx = 884; v.ty = 2057; }
        v.facing = v.tx < v.x ? -1 : 1;
      }
    }
  }

  // Settlers live in their towns: house to stall to campfire and back.
  for (const o of OUTPOSTS) {
    if (!outpostFounded(o)) continue;
    for (const v of o.settlers) {
      const d = dist(v.x, v.y, v.tx, v.ty);
      if (d < 12) {
        v.moving = false; v.wait -= dt;
        if (v.wait <= 0) {
          const field = FIELDS.find((f) => f.town === o.id);
          if (field && rng() < 0.35) { v.tx = field.x + (rng() - 0.5) * field.w * 0.7; v.ty = field.y + (rng() - 0.5) * field.h * 0.7; }
          else { v.tx = o.x + (rng() - 0.5) * 340; v.ty = o.y + 36 + (rng() - 0.5) * 170; }
          if (isWater(v.tx, v.ty)) { v.tx = o.x; v.ty = o.y + 40; }
          v.wait = 1.5 + rng() * 4;
        }
      } else {
        v.moving = true; v.walkPhase += dt * (v.kid ? 10 : 7);
        const sp2 = v.kid ? 74 : 54;
        const nx3 = v.x + (v.tx - v.x) / d * sp2 * dt, ny3 = v.y + (v.ty - v.y) / d * sp2 * dt;
        if (!isWater(nx3, ny3)) { v.x = nx3; v.y = ny3; } else { v.tx = o.x; v.ty = o.y + 40; }
        v.facing = v.tx < v.x ? -1 : 1;
      }
    }
  }

  // Wisps rise after dark and drift toward the lantern light (paused during modals).
  if (!paused) {
    wispTimer -= dt;
    const dusk = state.timeOfDay > 0.74 || state.timeOfDay < 0.3;
    if (dusk && wispTimer <= 0 && wisps.length < 5 && !state.won) {
      wispTimer = 4.5;
      const a = rng() * Math.PI * 2;
      wisps.push({ x: clamp(p.x + Math.cos(a) * 520, 80, WORLD.w - 80), y: clamp(p.y + Math.sin(a) * 420, 120, WORLD.h - 80), hp: 2, maxHp: 2, hurt: 0, phase: rng() * 9 });
    }
    for (const w of wisps) {
      w.hurt = Math.max(0, w.hurt - dt);
      const d = dist(w.x, w.y, p.x, p.y) || 1;
      // Sky-lantern terraces hang a kinder light: wisps drift slower per terrace.
      const sp = dusk ? 96 * (1 - state.newyear.built.length * 0.05) : -130;
      w.x += (p.x - w.x) / d * sp * dt + Math.sin(time * 2.2 + w.phase) * 22 * dt;
      w.y += (p.y - w.y) / d * sp * dt + Math.cos(time * 1.9 + w.phase) * 16 * dt;
      if (d < 52 && dusk && perfectDodge('The wisp')) { /* rolled through it */ }
      else if (d < 52 && p.hurtCd <= 0 && dusk) {
        p.hp--; p.hurtCd = 1.1; sfx('hurt'); state.combo = 0; burst(p.x, p.y - 40, '#ff9db0', 16, 130);
        if (p.hp <= 0) {
          p.coins = Math.max(0, p.coins - 10);
          recoverAtVillage('Easy now. The wisps only wanted your light. Rest, then try again — the road is still lit.');
        } else toast('A wisp nips your light! Swing with Space.');
      }
    }
    if (!dusk) wisps = wisps.filter((w) => dist(w.x, w.y, p.x, p.y) < 900);
  }

  // Ambient life: birds by day, drifting petals and firefly motes.
  birdTimer -= dt;
  if (birdTimer <= 0 && !night) {
    birdTimer = 9 + rng() * 10;
    const y = p.y - 420 + rng() * 300;
    for (let i = 0; i < 5; i++) birds.push({ x: p.x - 900 - i * 46, y: y + Math.abs(i - 2) * 26, vx: 150 + rng() * 40, phase: rng() * 9 });
  }
  birds = birds.filter((b) => { b.x += b.vx * dt; b.y += Math.sin(time * 2 + b.phase) * 14 * dt; return b.x < p.x + 1100; });
  if (rng() < dt * 7) {
    particles.push({
      x: p.x + (rng() - 0.5) * 1300, y: p.y - 380 + rng() * 200,
      vx: 24 + rng() * 30, vy: 26 + rng() * 30, life: 5, max: 5,
      color: night ? 'rgba(255,233,168,0.9)' : 'rgba(255,205,220,0.85)', size: 2.4 + rng() * 2.4, grav: 0, drift: true,
    });
  }
  particles = particles.filter((pt) => {
    pt.life -= dt;
    if (pt.drift) { pt.x += (pt.vx + Math.sin(time * 2 + pt.y * 0.02) * 26) * dt; pt.y += pt.vy * dt; }
    else { pt.vy += pt.grav * dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; }
    return pt.life > 0;
  });
  fireworks = fireworks.filter((f) => {
    if (f.phase === 'rise') {
      f.y += f.vy * dt; f.vy += 300 * dt;
      particles.push({ x: f.x, y: f.y, vx: (rng() - 0.5) * 30, vy: 60, life: 0.4, max: 0.4, color: f.color, size: 3, grav: 0 });
      if (f.vy > -60) { burst(f.x, f.y, f.color, 70, 330); sfx('pop'); return false; }
      return true;
    }
    return false;
  });
  if (state.won && rng() < dt * 1.6) launchFirework(p.x + (rng() - 0.5) * 900, p.y - 60);

  // Living Camera: the frame breathes with speed and mode — it pushes
  // in close when you stand and talk (the hero fills the shot), eases
  // out at a sprint, and opens wide on horse, boat, rail, cable,
  // balloon and dragon so the vale's scale reads at speed. Look-ahead
  // grows with velocity, so fast travel shows where you are going.
  const modeSpeed = (state.dragon.riding || state.balloon.boarded) ? 540
    : (state.trainRiding || state.cable.riding || state.colossus.riding) ? 470
    : (state.horse.mounted || state.cart.mounted || state.boat.boarded) ? 390 : 0;
  const camSpeed = Math.max(Math.hypot(p.vx, p.vy), modeSpeed && p.moving ? modeSpeed : modeSpeed * 0.55);
  state.camera.speed = camSpeed;
  const dynTarget = (state.dialog || state.journalOpen || state.techOpen || state.talentOpen) ? 1.1
    : camSpeed > 430 ? 0.79 : camSpeed > 330 ? 0.86 : camSpeed > 235 ? 0.93
    : camSpeed < 24 ? 1.09 : 1.0;
  state.camera.dyn = lerp(state.camera.dyn || 1, dynTarget, Math.min(1, dt * 1.9));
  const lookK = 0.32 + Math.min(0.38, camSpeed / 1500);
  const lookX = p.x + p.vx * lookK, lookY = p.y + p.vy * lookK - 40;
  state.camera.x = lerp(state.camera.x, lookX, Math.min(1, dt * 3.4));
  state.camera.y = lerp(state.camera.y, lookY, Math.min(1, dt * 3.4));
}

// ---- Render ----
const DAY_KEYS = [
  [0.0, [16, 24, 58, 0.4]], [0.24, [16, 24, 58, 0.38]], [0.32, [255, 170, 110, 0.18]],
  [0.42, [255, 240, 200, 0.0]], [0.68, [255, 226, 170, 0.05]], [0.78, [255, 140, 80, 0.24]],
  [0.86, [40, 34, 84, 0.34]], [1.0, [16, 24, 58, 0.4]],
];
const FLOWER_COLS = ['#ffd9e8', '#fff3b0', '#c9b8ff', '#ffb08a', '#ffffff'];
const flowerBuckets = FLOWER_COLS.map((c) => nature.flowers.filter((f) => f.c === c));
const drawables = [];
function dayTint() {
  const t = state.timeOfDay;
  for (let i = 0; i < DAY_KEYS.length - 1; i++) {
    const a = DAY_KEYS[i], b = DAY_KEYS[i + 1];
    if (t >= a[0] && t <= b[0]) {
      const f = (t - a[0]) / (b[0] - a[0]);
      const r = lerp(a[1][0], b[1][0], f) | 0;
      const g = lerp(a[1][1], b[1][1], f) | 0;
      const bl = lerp(a[1][2], b[1][2], f) | 0;
      const al = lerp(a[1][3], b[1][3], f);
      return `rgba(${r},${g},${bl},${al.toFixed(3)})`;
    }
  }
  return 'rgba(0,0,0,0)';
}
function isNight() { return state.timeOfDay < 0.27 || state.timeOfDay > 0.82; }


// Quiet Labels: a vale with sixty-two living systems cannot shout sixty-two name
// pills at once. A label earns its ink by distance — survey plots speak
// only when you are near enough to build, working places fade past a
// meadow, and anything READY keeps its voice across the whole vale.
// One Label, One Place: labels also claim screen space for the frame.
// Eight voices a frame, no more: a pill that would land on one already
// speaking — or under the HUD towers, quest banner, minimap or control
// bar, where it could never be read anyway — stays silent this frame
// instead of whispering through. READY outranks the budget, plots yield
// first, and the hero, road and next landmark read first at any size.
const labelCells = []; // screen cells claimed this frame, reset in render
const signCells = []; // plot-sign rects claimed this frame, reset in render
const LABEL_BUDGET = 8;
// Labels on Top: claiming a rectangle stops pills overlapping each
// other, but pills were still painted inline inside the y-sorted
// world pass — so a house, sunflower field or caravan drawn later
// (further south) painted straight over an earlier pill's words and
// the cover read 'antern Tower' and 'Watchtower plo'. Every label
// that earns its ink now also queues here, and the queue repaints
// once after the sorted world (with the hero beacon), before the
// HUD: a name that passed the budget is never truncated by scenery.
// The inline pill still draws underneath; the top copy sits on the
// exact claimed centre, so the two read as one plate.
const labelQueue = []; // {kind,label,x,y,alpha,fontPx,ready,named} screen px
// The Lantern Thread: the golden route, readable at a glance. The old
// trail was twenty-six 7px triangles pointing up, painted under the
// y-sorted world — a roof, sunflower row or caravan swallowed it, and
// spread over a whole cross-vale curve the chevrons near the bearer
// stood hundreds of paces apart, so the cover showed no route at all.
// Now the thread paints after the sorted world with the hero beacon
// (under the labels, which still speak last): shafted arrows twice
// the size, turned along the curve's true tangent so direction
// cannot flip in the eye, dark-cased gold that survives pale road
// and dark pine alike, laid at a constant 84-pace rhythm from the
// bearer's feet for the first thousand paces however far the quest
// lies, tightening when the objective is near so a 21m hop still
// shows its thread. The objective pillar and star ride the same
// layer, the star ringed so it reads over any roof.
function drawRouteThread(time, inView) {
  if (!state.routeOn || !state.started || state.won) return;
  const p = state.player, o = state.objective;
  const mx = (p.x + o.x) / 2, my = Math.min(p.y, o.y) - 130;
  const pt = (t) => [(1 - t) ** 2 * p.x + 2 * (1 - t) * t * mx + t * t * o.x,
                     (1 - t) ** 2 * p.y + 2 * (1 - t) * t * my + t * t * o.y];
  // Arc-length table so the rhythm is in paces, not curve parameter.
  const N = 72, cum = [0];
  for (let i = 1; i <= N; i++) {
    const [ax, ay] = pt((i - 1) / N), [bx, by] = pt(i / N);
    cum.push(cum[i - 1] + Math.hypot(bx - ax, by - ay));
  }
  const total = cum[N];
  if (total > 90) {
    const step = Math.max(46, Math.min(84, total / 4));
    const flow = (time * 46) % step; // arrows drift toward the quest
    for (let sPos = 54 + flow; sPos < Math.min(total - 34, 1080); sPos += step) {
      let i = 1; while (cum[i] < sPos) i++;
      const t = (i - 1 + (sPos - cum[i - 1]) / Math.max(1, cum[i] - cum[i - 1])) / N;
      const [x, y] = pt(t), [qx, qy] = pt(Math.min(1, t + 0.012));
      if (!inView(x, y)) continue;
      const fade = clamp((1080 - sPos) / 260, 0.25, 1);
      const bob = Math.sin(time * 4.2 - sPos * 0.05) * 3;
      ctx.save();
      ctx.translate(x, y - 14 + bob);
      ctx.rotate(Math.atan2(qy - y, qx - x));
      ctx.globalAlpha = fade;
      // Shafted arrow, dark casing first: direction reads at judge size.
      ctx.beginPath();
      ctx.moveTo(17, 0); ctx.lineTo(2, -11); ctx.lineTo(2, -4.5); ctx.lineTo(-14, -4.5);
      ctx.lineTo(-14, 4.5); ctx.lineTo(2, 4.5); ctx.lineTo(2, 11); ctx.closePath();
      ctx.fillStyle = '#ffd23c'; ctx.fill();
      ctx.strokeStyle = 'rgba(43,30,8,0.9)'; ctx.lineWidth = 2.6; ctx.lineJoin = 'round'; ctx.stroke();
      ctx.fillStyle = 'rgba(255,246,214,0.95)';
      ctx.beginPath(); ctx.arc(6, 0, 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
  // Objective beacon pillar of light, star ringed over any roof.
  if (inView(o.x, o.y - 130)) {
    const g = ctx.createLinearGradient(0, o.y - 280, 0, o.y);
    g.addColorStop(0, 'rgba(255,220,110,0)'); g.addColorStop(1, 'rgba(255,220,110,0.42)');
    ctx.fillStyle = g; ctx.fillRect(o.x - 18, o.y - 280, 36, 280);
    const sy = o.y - 124 + Math.sin(time * 3.6) * 7;
    ctx.strokeStyle = 'rgba(255,210,60,0.85)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(o.x, sy - 12, 27 + Math.sin(time * 3.6) * 3, 0, Math.PI * 2); ctx.stroke();
    ctx.font = '800 38px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(43,30,8,0.85)';
    ctx.strokeText('★', o.x, sy);
    ctx.fillStyle = '#ffd23c'; ctx.fillText('★', o.x, sy);
  }
}
function drawLabelTopLayer() {
  const cam = state.labelCam; if (!cam || !labelQueue.length) return;
  for (const q of labelQueue) {
    // Screen centre back to world, so the repaint lands on the pill.
    const wx = cam.camX + (q.x - W / 2) / cam.zoom;
    const wy = cam.camY + (q.y - H / 2) / cam.zoom;
    ctx.save(); ctx.translate(wx, wy);
    // Readable or absent, again: a pill that passed the 0.32 gate
    // repaints near-solid, or its own inline copy ghosts through the
    // top plate as a double image. Far icon discs keep their fade.
    ctx.globalAlpha = (q.kind === 'sign' && !q.named) ? q.alpha : 0.78 + 0.22 * q.alpha;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (q.kind === 'sign') {
      // Survey stake board/disc, repainted whole over the crop rows.
      ctx.font = '800 12.5px system-ui, sans-serif';
      const bw = q.named ? ctx.measureText(q.label).width + 26 : 38;
      ctx.fillStyle = '#fbf3e2'; ctx.beginPath();
      if (q.named) ctx.roundRect(-bw / 2, -17, bw, 34, 7);
      else ctx.arc(0, 0, 19, 0, Math.PI * 2);
      ctx.fill(); ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#6a4a28';
      if (q.named) ctx.fillText(q.label, 0, 0.5);
      else { ctx.font = '17px system-ui, sans-serif'; ctx.fillText(q.label.split(' ')[0], 0, 1); }
    } else if (q.kind === 'board') {
      // Village plot board: name over price/era, repainted whole.
      const titlePx = q.fontPx || 13;
      ctx.font = `700 ${titlePx - 1}px system-ui, sans-serif`;
      const subW = q.sub ? ctx.measureText(q.sub).width + 24 : 0;
      ctx.font = `800 ${titlePx}px system-ui, sans-serif`;
      const bw = Math.max(104, ctx.measureText(q.label).width + 24, subW);
      const bh = q.h || (q.sub ? 44 : 30);
      ctx.fillStyle = '#f3e5c3'; ctx.beginPath();
      ctx.roundRect(-bw / 2, -bh / 2, bw, bh, 8); ctx.fill();
      ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#5a4020';
      ctx.fillText(q.label, 0, q.sub ? -bh / 4 : 0.5);
      if (q.sub) {
        ctx.font = `700 ${titlePx - 1}px system-ui, sans-serif`;
        ctx.fillStyle = '#8a6a3a'; ctx.fillText(q.sub, 0, bh / 4 + 2);
      }
    } else {
      ctx.font = `800 ${q.fontPx}px system-ui, sans-serif`;
      const lw = ctx.measureText(q.label).width + 22;
      const lh = q.fontPx + 15;
      ctx.fillStyle = 'rgba(16,24,20,0.94)';
      ctx.beginPath(); ctx.roundRect(-lw / 2, -lh / 2, lw, lh, 9); ctx.fill();
      if (q.ready) { ctx.strokeStyle = '#ffd873'; ctx.lineWidth = 1.6; ctx.stroke(); }
      ctx.fillStyle = q.ready ? '#ffd873' : '#ffe9a8';
      ctx.fillText(q.label, 0, 0.5);
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}
function labelFade(label, dx = 0, dy = -138, queueTop = true) {
  const cam = state.labelCam; if (!cam) return 1;
  const m = ctx.getTransform();
  // True centre: every call site passes its pill's own centre in local
  // coords. The old code read only the transform origin, so systems
  // drawing at absolute world coords (caravans, craters, the Express)
  // claimed a rectangle near the camera corner while their real pill
  // stacked over a neighbour across the meadow — and pills floating
  // 200-450 units over their anchor were judged 138 up, wherever that
  // happened to land. Now the rectangle claimed is the pill drawn.
  const sx = (m.e + m.a * dx + m.c * dy) / DPR;
  const sy = (m.f + m.b * dx + m.d * dy) / DPR;
  const ready = /READY|RIPE|FULL|★/.test(label);
  const plot = /— plot|PLOT|survey/.test(label);
  const px = (state.player.x - cam.camX) * cam.zoom + W / 2;
  const py = (state.player.y - cam.camY) * cam.zoom + H / 2;
  // Distance is to the place, not to its floating pill: a landmark
  // pill 414 units over its base must still speak when you stand at
  // the door, so the vertical leg is capped at a typical float.
  const d = Math.hypot(sx - px, clamp(sy - py, -180 * cam.zoom, 180 * cam.zoom)) / cam.zoom;
  const [near, far] = plot ? [130, 240] : [240, 420];
  const alpha = ready ? 1 : clamp((far - d) / (far - near), 0, 1);
  // Readable or absent: a pill at 10% alpha is not information, it is
  // ghost ink stacking over its neighbours in every crowded hub shot.
  // Below a third strength the label stays silent and claims nothing.
  if (alpha < 0.32) return 0;
  // Judge Frame: a pill is a rectangle, not a point. Its centre can sit
  // in open meadow while a wide label's shoulder slides under the left
  // tower or off the screen edge, where it reads as clutter at any
  // size. True Rectangles: measure the words themselves (every call
  // site sets its 12px font before asking) at the transform's real
  // scale, and claim that exact rect — the old fixed 280px centre
  // distance let two 400px labels overlap by half their width, and
  // READY labels drew straight over whatever was already speaking.
  const scale = Math.abs(m.a) / DPR || cam.zoom;
  const pillW = (ctx.measureText(label).width + 18) * scale;
  const pillL = sx - pillW / 2, pillR = sx + pillW / 2;
  const pillY = sy; // the pill's true centre, passed by the call site
  const pillT = pillY - 13 * scale, pillB = pillY + 13 * scale;
  if (pillL < 6 || pillR > W - 6 || pillY < 30 || pillY > H - 66) return 0;
  if ((pillL < 304 && pillY < 438) || (pillY < 140 && pillR > W / 2 - 300 && pillL < W / 2 + 300)
    || (pillR > W - 286 && pillY < 368)) return 0; // minimap, zone pill, combo card
  if (!ready && labelCells.length >= LABEL_BUDGET) return 0;
  const prio = ready ? 3 : plot ? 0 : 1;
  const hits = (c) => pillL < c.r + 6 && pillR > c.l - 6 && pillT < c.b + 6 && pillB > c.t - 6;
  for (const c of labelCells) {
    // First claim wins; only READY may speak over a survey plot, never
    // over a working place or another READY — overlap is overlap.
    if (hits(c) && !(ready && c.prio === 0)) return 0;
  }
  for (const c of signCells) if (hits(c)) return 0; // pill vs plot sign
  labelCells.push({ l: pillL, r: pillR, t: pillT, b: pillB, prio });
  if (queueTop) { // village boards queue themselves, price line and all
    const fontPx = parseFloat((/([\d.]+)px/.exec(ctx.font) || [0, 12.5])[1]);
    labelQueue.push({ kind: 'pill', label, x: sx, y: sy, alpha, fontPx, ready });
  }
  return alpha;
}

// Founder's boards obey the same discipline: the watchtower, wonder,
// outpost, homestead, starport and railway plot boards used to paint
// at any distance, over neighbours and under later scenery — the
// cover's 'Watchtower plo' was one. claimBoard claims the board's
// true centre through labelFade and queues both lines for the top
// layer; the caller sets its title font first and multiplies alpha.
function claimBoard(label, sub, dy, h) {
  const alpha = labelFade(label, 0, dy, false);
  if (alpha > 0) {
    const m = ctx.getTransform();
    const fontPx = parseFloat((/([\d.]+)px/.exec(ctx.font) || [0, 13])[1]);
    labelQueue.push({ kind: 'board', label: label.replace(/ — plot$/, ''), sub, h, fontPx,
      x: (m.e + m.c * dy) / DPR, y: (m.f + m.d * dy) / DPR, alpha });
  }
  return alpha;
}

// Survey stakes, not billboards: an unbuilt plot used to shout with a
// 244px beige board — wider than its own words — at any distance, under
// the HUD, off the frame edge and over its neighbours, while its name
// pill said the same thing again overhead. Now the stake obeys the same
// discipline as the pills: far off it is only a small round icon disc
// fading with distance, the fitted name board opens only when you are
// near enough to build, and a sign whose rectangle would touch a HUD
// dead zone, the frame edge or a sign already standing stays silent —
// the dashed yard and the pill above still mark the plot.
function plotSign(label, cx, cy) {
  const cam = state.labelCam; if (!cam) return;
  const m = ctx.getTransform();
  const sx = (m.e + m.a * cx) / DPR, sy = (m.f + m.d * cy) / DPR;
  const wx = cam.camX + (sx - W / 2) / cam.zoom;
  const wy = cam.camY + (sy - H / 2) / cam.zoom;
  const d = Math.hypot(wx - state.player.x, wy - state.player.y);
  const alpha = clamp((380 - d) / 180, 0, 1); // full inside 200, gone by 380
  if (alpha <= 0.03) return;
  const named = d < 215; // name board only within building reach
  ctx.font = '800 12.5px system-ui, sans-serif';
  const bw = named ? ctx.measureText(label).width + 26 : 38;
  const halfW = bw / 2 * cam.zoom, halfH = 17 * cam.zoom;
  const L = sx - halfW, R = sx + halfW, T = sy - halfH, B = sy + halfH;
  if (L < 6 || R > W - 6 || T < 8 || B > H - 60) return; // edge / control bar
  if ((L < 304 && T < 438) || (T < 140 && R > W / 2 - 300 && L < W / 2 + 300)
    || (R > W - 286 && T < 368)) return; // HUD dead zones, same as pills
  for (const c of signCells)
    if (L < c.r + 6 && R > c.l - 6 && T < c.b + 6 && B > c.t - 6) return;
  for (const c of labelCells) // a stake never stands through a name pill
    if (L < c.r + 6 && R > c.l - 6 && T < c.b + 6 && B > c.t - 6) return;
  signCells.push({ l: L, r: R, t: T, b: B });
  labelQueue.push({ kind: 'sign', label, x: sx, y: sy, alpha, named });
  const keep = ctx.globalAlpha;
  ctx.globalAlpha = keep * alpha;
  ctx.fillStyle = '#6e4a2c'; ctx.fillRect(cx - 4, cy + 12, 8, 26); // stake post
  ctx.fillStyle = '#fbf3e2'; ctx.beginPath();
  if (named) ctx.roundRect(cx - bw / 2, cy - 17, bw, 34, 7);
  else ctx.arc(cx, cy, 19, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 2; ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (named) {
    ctx.fillStyle = '#6a4a28'; ctx.fillText(label, cx, cy + 0.5);
  } else {
    ctx.font = '17px system-ui, sans-serif';
    ctx.fillText(label.split(' ')[0], cx, cy + 1); // icon disc from afar
  }
  ctx.globalAlpha = keep;
}

function render(time) {
  S.setSun(state.timeOfDay); // one sun: every shadow in the vale agrees
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  const zoom = state.camera.zoom * (state.camera.dyn || 1) * clamp(H / 860, 0.72, 1.15); // Living Camera dyn factor
  const camX = clamp(state.camera.x, W / zoom / 2 - 120, WORLD.w - W / zoom / 2 + 120);
  const camY = clamp(state.camera.y, H / zoom / 2 - 160, WORLD.h - H / zoom / 2 + 120);
  state.labelCam = { camX, camY, zoom }; // Quiet Labels measure from here
  labelCells.length = 0; // One Label, One Place: fresh screen budget
  signCells.length = 0; // Survey stakes claim their ground the same way
  labelQueue.length = 0; // Labels on Top: repaint after the sorted world
  ctx.fillStyle = '#4f9159'; ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2, H / 2); ctx.scale(zoom, zoom); ctx.translate(-camX, -camY);
  const halfW = W / zoom / 2, halfH = H / zoom / 2;
  const view = { x0: camX - halfW - 220, x1: camX + halfW + 220, y0: camY - halfH - 320, y1: camY + halfH + 220 };
  const inView = (x, y) => x > view.x0 && x < view.x1 && y > view.y0 && y < view.y1;
  // Viewport-cropped full-res blit (never lowers resolution, ~12x less overdraw).
  const tx0 = clamp(Math.floor(camX - halfW - 4), 0, WORLD.w);
  const ty0 = clamp(Math.floor(camY - halfH - 4), 0, WORLD.h);
  const tx1 = clamp(Math.ceil(camX + halfW + 4), 0, WORLD.w);
  const ty1 = clamp(Math.ceil(camY + halfH + 4), 0, WORLD.h);
  if (tx1 > tx0 && ty1 > ty0) ctx.drawImage(terrain, tx0, ty0, tx1 - tx0, ty1 - ty0, tx0, ty0, tx1 - tx0, ty1 - ty0);
  // Season ground: the same valley repainted — spring-fresh, summer-gold,
  // autumn-fired, snow-covered winter — under everything that stands on it.
  state.season = seasonOf(state.day);
  ctx.fillStyle = state.season.ground;
  ctx.fillRect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);
  // Paved Lantern Highways: golden stone laid over the dirt road, pale
  // centre wear and a lantern post every few hundred paces.
  for (const id of state.roads.paved) {
    const hw = highwayById(id), pts = ROADS[hw.road];
    const trace = () => {
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length - 1; i++) {
        const mx2 = (pts[i][0] + pts[i + 1][0]) / 2, my2 = (pts[i][1] + pts[i + 1][1]) / 2;
        ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx2, my2);
      }
      ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
    };
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(122,84,32,0.85)'; ctx.lineWidth = 46; trace(); ctx.stroke();
    ctx.strokeStyle = '#e3c078'; ctx.lineWidth = 38; trace(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,240,200,0.95)'; ctx.lineWidth = 30; trace(); ctx.stroke();
    ctx.strokeStyle = 'rgba(200,150,70,0.55)'; ctx.lineWidth = 4;
    ctx.setLineDash([26, 30]); trace(); ctx.stroke(); ctx.setLineDash([]);
  }
  // Drifting cloud shadows give the meadow depth and motion.
  ctx.fillStyle = 'rgba(38,74,52,0.13)';
  for (let i = 0; i < 7; i++) {
    const cx = ((i * 613 + time * 26) % (WORLD.w + 700)) - 350;
    const cy = 220 + (i * 331) % 2700;
    if (!inView(cx, cy)) continue;
    ctx.beginPath(); ctx.ellipse(cx, cy, 240, 86, 0.24, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + 130, cy + 34, 160, 62, 0.24, 0, Math.PI * 2); ctx.fill();
  }

  // Water shimmer: moving light dashes on river and lake.
  ctx.strokeStyle = 'rgba(230,250,255,0.5)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  for (let i = 0; i < 46; i++) {
    const a = i * 2.39996, r = 60 + (i * 53) % 300;
    const x = 3791 + Math.cos(a) * r * 1.9, y = 2686 + Math.sin(a) * r * 1.22;
    if (!inView(x, y)) continue;
    const wob = Math.sin(time * 1.8 + i * 1.7) * 12;
    ctx.beginPath(); ctx.moveTo(x - 16 + wob, y); ctx.lineTo(x + 16 + wob, y); ctx.stroke();
  }

  // The Lantern Thread (golden route) paints after the sorted world
  // with the hero beacon — see drawRouteThread below.

  // Landmark light pillars: every great place throws a coloured shaft into
  // the sky, so the horizon itself pulls you across the vale. Faint by day,
  // burning after dusk; the quest objective keeps its own golden pillar.
  {
    const dusk = isNight() || state.timeOfDay > 0.7 || state.timeOfDay < 0.32;
    for (const l of LANDMARKS) {
      if (Math.abs(l.x - camX) > halfW + 140 || l.y < camY - halfH - 40 || l.y - 460 > camY + halfH) continue;
      if (Math.hypot(l.x - state.objective.x, l.y - state.objective.y) < 60) continue;
      const tall = (l.id === 'tower' || l.id === 'worldtree' || l.id === 'observatory') ? 460 : 320;
      const g = ctx.createLinearGradient(0, l.y - tall, 0, l.y);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(1, l.color + (dusk ? '55' : '26'));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(l.x - 7, l.y - tall); ctx.lineTo(l.x + 7, l.y - tall);
      ctx.lineTo(l.x + 22, l.y); ctx.lineTo(l.x - 22, l.y); ctx.closePath(); ctx.fill();
    }
    // A built wonder throws its own shaft — civilization on the skyline.
    for (const w of WONDERS) {
      if (!wonderBuilt(w.id)) continue;
      if (Math.abs(w.x - camX) > halfW + 140 || w.y < camY - halfH - 40 || w.y - 520 > camY + halfH) continue;
      const g = ctx.createLinearGradient(0, w.y - 520, 0, w.y);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(1, w.color + (dusk ? '66' : '30'));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(w.x - 9, w.y - 520); ctx.lineTo(w.x + 9, w.y - 520);
      ctx.lineTo(w.x + 30, w.y); ctx.lineTo(w.x - 30, w.y); ctx.closePath(); ctx.fill();
    }
  }

  // Sky-isle shadows drift on the land below — look up, skyfarer.
  for (const i of SKY_ISLES) {
    if (!inView(i.x + 80, i.y + 170)) continue;
    ctx.fillStyle = 'rgba(30,54,44,0.20)';
    ctx.beginPath(); ctx.ellipse(i.x + 84, i.y + 178, i.r * 0.82, i.r * 0.3, 0.1, 0, Math.PI * 2); ctx.fill();
  }
  // Farm fields on the ground: tilled rows, crops at their growth stage,
  // a ripe field glowing gold. Unfounded town plots wait fenced and fallow.
  for (const f of FIELDS) if (inView(f.x, f.y)) drawField(f, time);
  drawRailwayGround(time);
  drawPowerLines(time);
  drawSeaRoutes(time);

  // Ground layer: flowers (batched by color: 6 draw calls instead of ~750) and pickups.
  // Winter buries them under snow; autumn thins them to half strength.
  if (state.season.id === 'autumn') ctx.globalAlpha = 0.45;
  if (state.season.id !== 'winter') for (let ci = 0; ci < FLOWER_COLS.length; ci++) {
    ctx.fillStyle = FLOWER_COLS[ci]; ctx.beginPath();
    for (const f of flowerBuckets[ci]) {
      if (!inView(f.x, f.y)) continue;
      for (let i = 0; i < 4; i++) {
        const px = f.x + Math.cos(i * 1.57) * 3.4, py = f.y + Math.sin(i * 1.57) * 3.4;
        ctx.moveTo(px + 3, py); ctx.arc(px, py, 3, 0, Math.PI * 2);
      }
    }
    ctx.fill();
  }
  ctx.fillStyle = '#ffd873'; ctx.beginPath();
  for (const f of state.season.id === 'winter' ? [] : nature.flowers) {
    if (!inView(f.x, f.y)) continue;
    ctx.moveTo(f.x + 2.2, f.y); ctx.arc(f.x, f.y, 2.2, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.globalAlpha = 1;
  const drawPickup = (item) => {
    if (item.taken || !inView(item.x, item.y)) return;
    const bobY = Math.sin(time * 3 + (item.phase || item.x * 0.01)) * 4;
    if (item.kind === 'coin') {
      ctx.fillStyle = 'rgba(255,216,115,0.35)'; ctx.beginPath(); ctx.arc(item.x, item.y - 12 + bobY, 17, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffd873'; ctx.beginPath(); ctx.ellipse(item.x, item.y - 12 + bobY, Math.abs(Math.cos(time * 3.4 + item.phase)) * 9 + 2, 11, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#c9973c'; ctx.lineWidth = 2; ctx.stroke();
    } else if (item.kind === 'firefly') {
      const a = 0.55 + Math.sin(time * 4 + item.phase) * 0.45;
      const g = ctx.createRadialGradient(item.x, item.y - 22 + bobY, 1, item.x, item.y - 22 + bobY, 30);
      g.addColorStop(0, `rgba(255,240,170,${a})`); g.addColorStop(1, 'rgba(255,240,170,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(item.x, item.y - 22 + bobY, 30, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff3b0'; ctx.beginPath(); ctx.arc(item.x, item.y - 22 + bobY, 4, 0, Math.PI * 2); ctx.fill();
    } else {
      const g = ctx.createRadialGradient(item.x, item.y - 20 + bobY, 1, item.x, item.y - 20 + bobY, 42);
      g.addColorStop(0, 'rgba(160,230,255,0.75)'); g.addColorStop(1, 'rgba(160,230,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(item.x, item.y - 20 + bobY, 42, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#d8f4ff';
      ctx.save(); ctx.translate(item.x, item.y - 20 + bobY); ctx.rotate(Math.sin(time * 2 + item.x) * 0.4);
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 7 : 17, a = i * Math.PI / 5 - Math.PI / 2;
        ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath(); ctx.fill(); ctx.restore();
    }
  };
  loot.coins.forEach(drawPickup); loot.fireflies.forEach(drawPickup); loot.shards.forEach(drawPickup);

  // Sorted standing things: painter's order by ground line.
  const lit = isNight() || state.timeOfDay > 0.74;
  drawables.length = 0;
  const add = (y, fn) => drawables.push({ y, fn });
  for (const r of nature.rocks) if (inView(r.x, r.y)) add(r.y, () => S.drawRock(ctx, r));
  for (const t of nature.trees) if (inView(t.x, t.y)) add(t.y, () => {
    S.drawTree(ctx, t, time);
    // The crown wears the season: blossom dots, autumn fire, snow caps.
    const sid = state.season.id, sway = Math.sin(time * 1.1 + t.phase) * 2.2;
    if (sid === 'spring' && t.kind !== 'pine') {
      ctx.fillStyle = 'rgba(255,183,213,0.85)';
      for (let i = 0; i < 7; i++) {
        ctx.beginPath();
        ctx.arc(t.x + Math.sin(i * 2.4 + t.phase) * 34 * t.s + sway, t.y - (52 + (i % 3) * 16) * t.s, 4.6 * t.s, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (sid === 'autumn' && t.kind !== 'pine') {
      ctx.fillStyle = 'rgba(226,110,40,0.42)';
      ctx.beginPath(); ctx.ellipse(t.x + sway, t.y - 58 * t.s, 44 * t.s, 36 * t.s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(200,60,40,0.35)';
      ctx.beginPath(); ctx.ellipse(t.x - 18 * t.s + sway, t.y - 44 * t.s, 26 * t.s, 20 * t.s, 0, 0, Math.PI * 2); ctx.fill();
    } else if (sid === 'winter') {
      ctx.fillStyle = 'rgba(248,252,255,0.78)';
      if (t.kind === 'pine') {
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.ellipse(t.x - 4 * t.s + sway * (i + 1) * 0.4, t.y - (88 + i * 25) * t.s, (19 - i * 4) * t.s, 4.6 * t.s, -0.12, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.beginPath(); ctx.ellipse(t.x + sway, t.y - 84 * t.s, 38 * t.s, 15 * t.s, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(t.x - 24 * t.s + sway, t.y - 64 * t.s, 22 * t.s, 10 * t.s, 0, 0, Math.PI * 2); ctx.fill();
      }
    }
  });
  for (const h of HOUSES) if (inView(h.x, h.y)) add(h.y, () => S.drawHouse(ctx, h, time, lit));
  for (const b of BUILDINGS) if (inView(b.x, b.y)) add(b.y, () => drawBuilding(ctx, b, time));
  for (const t of WATCH_TOWERS) if (inView(t.x, t.y)) add(t.y, () => drawWatchTower(t, time, lit));
  if (inView(WATCH_BELL.x, WATCH_BELL.y)) add(WATCH_BELL.y, () => drawWatchBell(time));
  if (state.siege.active && inView(HEARTHFIRE.x, HEARTHFIRE.y)) add(HEARTHFIRE.y + 1, () => drawHearthfire(time));
  if (inView(FORGE.x, FORGE.y)) add(FORGE.y, () => drawForge(time));
  if (inView(BOUNTY_BOARD.x, BOUNTY_BOARD.y)) add(BOUNTY_BOARD.y, () => drawBountyBoard(time));
  for (const r of RACES) if (inView(r.x, r.y)) add(r.y, () => drawRacePost(r, time));
  for (const d of DELVES) if (inView(d.x, d.y)) add(d.y, () => drawDelveGate(d, time, lit));
  for (const m of MARKETS) if (inView(m.x, m.y)) add(m.y, () => drawMarket(m, time, lit));
  for (const f of FAMILIES) if (inView(f.x, f.y)) add(f.y, () => drawFamilyHearth(f, time, lit));
  for (const pl of PLANTS) if (inView(pl.x, pl.y)) add(pl.y, () => drawPlant(pl, time, lit));
  if (inView(FLEET_OFFICE.x, FLEET_OFFICE.y)) add(FLEET_OFFICE.y + 30, () => drawFleetOffice(time, lit));
  for (const f of FESTIVALS) if (inView(f.x, f.y)) add(f.y + 60, () => drawFestival(f, time, lit));
  for (const o of POST_OFFICES) if (inView(o.x, o.y)) add(o.y, () => drawPostOffice(o, time, lit));
  for (const hw of HIGHWAYS) {
    if (inView(hw.x, hw.y)) add(hw.y, () => drawMilestone(hw, time, lit));
    if (state.roads.paved.includes(hw.id)) for (const post of hw.posts) if (inView(post.x, post.y))
      add(post.y, () => S.drawLanternPost(ctx, post.x, post.y, true, time));
  }
  if (inView(MUSEUM.x, MUSEUM.y)) add(MUSEUM.y + 40, () => drawMuseum(time, lit));
  if (inView(state.troupe.x, state.troupe.y)) add(state.troupe.y + 60, () => drawTroupe(time, lit));
  for (const a of APIARIES) if (inView(a.x, a.y)) add(a.y + 20, () => drawApiary(a, time, lit));
  for (const o of ORCHARDS) if (inView(o.x, o.y)) add(o.y + 40, () => drawOrchard(o, time, lit));
  for (const r of RANCHES) if (inView(r.x, r.y)) add(r.y + 50, () => drawRanch(r, time, lit));
  for (const m of MINES) if (inView(m.x, m.y)) add(m.y + 50, () => drawMine(m, time, lit));
  for (const m of METEO_STATIONS) if (inView(m.x, m.y)) add(m.y + 50, () => drawMeteo(m, time, lit));
  for (const w of WEAVE_SHOPS) if (inView(w.x, w.y)) add(w.y + 50, () => drawWeave(w, time, lit));
  for (const k of KILNS) if (inView(k.x, k.y)) add(k.y + 50, () => drawKiln(k, time, lit));
  for (const k of PRESSES) if (inView(k.x, k.y)) add(k.y + 50, () => drawPress(k, time, lit));
  for (const k of GLASSWORKS) if (inView(k.x, k.y)) add(k.y + 50, () => drawGlass(k, time, lit));
  for (const k of INNS) if (inView(k.x, k.y)) add(k.y + 50, () => drawInn(k, time, lit));
  for (const k of SAWMILLS) if (inView(k.x, k.y)) add(k.y + 50, () => drawSaw(k, time, lit));
  for (const k of DYE_WORKS) if (inView(k.x, k.y)) add(k.y + 50, () => drawDye(k, time, lit));
  for (const k of CHANDLERIES) if (inView(k.x, k.y)) add(k.y + 50, () => drawChandle(k, time, lit));
  for (const k of TANNERIES) if (inView(k.x, k.y)) add(k.y + 50, () => drawTan(k, time, lit));
  for (const k of BREWERIES) if (inView(k.x, k.y)) add(k.y + 50, () => drawBrew(k, time, lit));
  for (const k of BATHHOUSES) if (inView(k.x, k.y)) add(k.y + 50, () => drawBath(k, time, lit));
  for (const k of GLASSHOUSES) if (inView(k.x, k.y)) add(k.y + 50, () => drawGlasshouse(k, time, lit));
  for (const k of SMOKEHOUSES) if (inView(k.x, k.y)) add(k.y + 50, () => drawSmoke(k, time, lit));
  for (const k of BELL_TOWERS) if (inView(k.x, k.y)) add(k.y + 50, () => drawBell(k, time, lit));
  for (const k of SKY_LANTERNS) if (inView(k.x, k.y)) add(k.y + 50, () => drawSkyLantern(k, time, lit));
  for (const k of KITE_FIELDS) if (inView(k.x, k.y)) add(k.y + 50, () => drawKite(k, time, lit));
  for (const k of ICE_HOUSES) if (inView(k.x, k.y)) add(k.y + 50, () => drawIce(k, time, lit));
  for (const fp of state.colossus.prints) if (inView(fp.x, fp.y)) add(fp.y - 2, () => drawColossusPrint(fp, time));
  for (const dr of state.colossus.drops) if (inView(dr.x, dr.y)) add(dr.y, () => {
    const bob = Math.sin(time * 4 + dr.phase) * 4;
    const g = ctx.createRadialGradient(dr.x, dr.y - 18 + bob, 2, dr.x, dr.y - 18 + bob, 44);
    g.addColorStop(0, 'rgba(255,179,92,0.75)'); g.addColorStop(1, 'rgba(255,179,92,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(dr.x, dr.y - 18 + bob, 44, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffb35c'; ctx.beginPath(); ctx.moveTo(dr.x, dr.y - 38 + bob); ctx.lineTo(dr.x + 13, dr.y - 16 + bob); ctx.lineTo(dr.x, dr.y + 2 + bob); ctx.lineTo(dr.x - 13, dr.y - 16 + bob); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff0c0'; ctx.beginPath(); ctx.arc(dr.x, dr.y - 17 + bob, 4.5, 0, Math.PI * 2); ctx.fill();
  });
  if (inView(state.colossus.x, state.colossus.y)) add(state.colossus.y + 80, () => drawColossus(time, lit));
  for (const h of HEARTSTONES) if (inView(h.x, h.y)) add(h.y + 50, () => drawHeartstone(h, time, lit));
  for (const g of GLIMMERS) if (inView(g.x, g.y)) add(g.y, () => drawGlimmer(g, time));
  for (const v of BREATH_VENTS) if (inView(v.x, v.y)) add(v.y + 30, () => drawBreathVent(v, time));
  for (const e of ECHO_SITES) if (inView(e.x, e.y)) add(e.y + 40, () => drawEchoSite(e, time));
  for (const l of CABLEWAYS)
    if ([0, 0.25, 0.5, 0.75, 1].some((u) => { const q = cablePos(l, u); return inView(q.x, q.y); }))
      add(Math.max(l.ay, l.by) + 3200, () => drawCableway(l, time, lit));
  for (const l of AQUEDUCTS)
    if ([0, 0.25, 0.5, 0.75, 1].some((u) => inView(l.ax + (l.bx - l.ax) * u, l.ay + (l.by - l.ay) * u)))
      add(Math.max(l.ay, l.by) + 1400, () => drawAqueduct(l, time, lit));
  for (const b of pigeons) { const pp = pigeonPos(b); if (inView(pp.x, pp.y)) add(pp.y + 1900, () => drawPigeon(b, time)); }
  for (const sh of SHIPS) { const sp = shipPos(sh); if (inView(sp.x, sp.y)) add(sp.y, () => drawShip(sh, sp, time, lit)); }
  { const r = raceById(state.race.id);
    if (r) r.gates.forEach((g, i) => { if (inView(g[0], g[1])) add(g[1] + (r.mode === 'sky' ? 4200 : 2), () => drawRaceGate(r, g, i, time)); }); }
  if (inView(HOMESTEAD.x, HOMESTEAD.y)) add(HOMESTEAD.y, () => drawHomestead(time, lit));
  if (inView(STARPORT.x, STARPORT.y)) add(STARPORT.y, () => drawStarport(time, lit));
  if (inView(HEARTH.x, HEARTH.y)) add(HEARTH.y, () => drawHearth(time));
  for (const w of WONDERS) if (inView(w.x, w.y)) add(w.y, () => drawWonder(w, time, lit));
  for (const o of OUTPOSTS) if (inView(o.x, o.y)) {
    add(o.y, () => drawOutpost(ctx, o, time, lit));
    if (outpostFounded(o)) for (const v of o.settlers) if (inView(v.x, v.y)) add(v.y, () => drawVillager(ctx, v, time));
  }
  for (const l of lanterns) if (inView(l.x, l.y)) add(l.y, () => S.drawLanternPost(ctx, l.x, l.y, l.lit || lit, time));
  for (const w of waystones) if (inView(w.x, w.y)) add(w.y, () => S.drawWaystone(ctx, w, time));
  for (const pr of props) if (inView(pr.x, pr.y)) add(pr.y, () => S.drawProp(ctx, pr, time));
  for (const c of chests) if (inView(c.x, c.y)) add(c.y, () => S.drawChest(ctx, c, time));
  if (inView(680, 1802)) add(1802, () => S.drawMarketStall(ctx, 680, 1802, '#c94f4f', time));
  if (inView(1173, 1802)) add(1802, () => S.drawMarketStall(ctx, 1173, 1802, '#2e7f7a', time));
  if (inView(1462, 1343)) add(1343, () => S.drawWindmill(ctx, 1462, 1343, time));
  if (inView(2346, 850)) add(850, () => S.drawLanternTower(ctx, 2346, 850, time, state.beaconLit));
  if (inView(2788, 1581)) add(1581, () => S.drawWorldTree(ctx, 2788, 1581, time));
  if (inView(3111, 646)) add(646, () => S.drawObservatory(ctx, 3111, 646, time));
  if (inView(731, 765)) add(765, () => S.drawShrine(ctx, 731, 765, time));
  if (inView(3774, 1105)) add(1105, () => S.drawCrystalCave(ctx, 3774, 1105, time));
  if (inView(1666, 561)) add(612, () => S.drawFalls(ctx, 1666, 561, time));
  if (inView(1743, 940)) add(960, () => S.drawBridge(ctx, 1743, 940, 0.72));
  if (inView(2176, 1836)) add(1863, () => S.drawBridge(ctx, 2176, 1836));
  if (inView(3519, 2516)) add(2516, () => S.drawHarbor(ctx, 3519, 2516, time));
  if (inView(620, 2780)) add(2780, () => S.drawStoneCircle(ctx, 620, 2780, time));
  for (const e of elites) if (e.hp > 0 && inView(e.x, e.y)) add(e.y, () => e.boss ? drawWorldBoss(ctx, e, time) : S.drawElite(ctx, e, time, labelFade));
  for (const s of sheep) if (inView(s.x, s.y)) add(s.y, () => S.drawSheep(ctx, s, time));
  for (const a of animals) if (inView(a.x, a.y)) add(a.sp.mode === 'soar' ? a.y + 2600 : (a.sp.mode === 'circle' || a.sp.mode === 'flutter') ? a.y + 1700 : a.y, () => S.drawWildlife(ctx, a, time));
  for (const n of npcs) if (inView(n.x, n.y)) add(n.y, () => S.drawNpc(ctx, n, time, labelFade));
  for (let i = 0; i < visibleVillagers(); i++) { const v = villagers[i]; if (inView(v.x, v.y)) add(v.y, () => drawVillager(ctx, v, time)); }
  for (const w of wisps) if (inView(w.x, w.y)) add(w.y, () => S.drawWisp(ctx, w, time));
  for (const nd of NODES) if (inView(nd.x, nd.y)) add(nd.y, () => {
    drawSprite(ctx, nd.sprite, nd.x, nd.y + 10, 104, 1, 0, false, nd.cd > 0 ? 'grayscale(0.65) opacity(0.55)' : 'none');
    if (nd.cd <= 0) { ctx.fillStyle = 'rgba(16,24,20,0.66)'; ctx.beginPath(); ctx.roundRect(nd.x - 46, nd.y - 124, 92, 22, 7); ctx.fill();
      ctx.fillStyle = '#ffe9a8'; ctx.textAlign = 'center'; ctx.font = '800 11px system-ui, sans-serif'; ctx.fillText(nd.name, nd.x, nd.y - 109); }
  });
  for (const c of state.starfall.craters) if (inView(c.x, c.y)) add(c.y, () => drawCrater(c, time));
  for (const m of mobs) if (inView(m.x, m.y)) add(m.y, () => drawMob(ctx, m, time));
  for (const c of caravans) if (inView(c.x, c.y)) add(c.y, () => {
    const bob = c.pause > 0 ? Math.sin(time * 1.6 + c.phase) * 1.2 : Math.abs(Math.sin(c.phase)) * 3.5;
    ctx.fillStyle = 'rgba(20,30,24,0.3)';
    ctx.beginPath(); ctx.ellipse(c.x, c.y + 6, 74, 15, 0, 0, Math.PI * 2); ctx.fill();
    if (lit) { // the wagon lantern burns after dark
      const g = ctx.createRadialGradient(c.x, c.y - 92, 4, c.x, c.y - 92, 120);
      g.addColorStop(0, 'rgba(255,205,110,0.5)'); g.addColorStop(1, 'rgba(255,205,110,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c.x, c.y - 92, 120, 0, Math.PI * 2); ctx.fill();
    }
    drawSprite(ctx, 'caravan', c.x, c.y + 8 - bob, 152, c.facing);
    const label = `🛒 ${c.name} ${caravanDest(c)}`;
    ctx.font = '800 12.5px system-ui, sans-serif';
    const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, c.x, (c.y - 188) + 12); // Quiet Labels
    ctx.fillStyle = 'rgba(16,24,20,0.68)';
    ctx.beginPath(); ctx.roundRect(c.x - lw / 2, c.y - 188, lw, 24, 8); ctx.fill();
    ctx.fillStyle = '#ffe9a8'; ctx.textAlign = 'center';
    ctx.fillText(label, c.x, c.y - 172); ctx.globalAlpha = 1;
  });
  for (const dr of drops) if (inView(dr.x, dr.y)) add(dr.y, () => {
    const bob = Math.sin(time * 5 + dr.x) * 4;
    ctx.fillStyle = dr.kind === 'coin' ? '#ffd873' : dr.kind === 'essence' ? '#b8a8ff' : '#ff8a9a';
    ctx.beginPath(); ctx.arc(dr.x, dr.y - 16 + bob, dr.kind === 'coin' ? 9 : 11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = '800 12px system-ui, sans-serif';
    ctx.fillText(dr.kind === 'coin' ? 'c' : dr.kind === 'essence' ? '✦' : '♥', dr.x, dr.y - 12 + bob);
  });
  for (const st of RAIL_STATIONS) if (inView(st.x, st.y)) add(st.y + 34, () => drawStation(st, time, lit));
  if (state.village.railway && inView(train.x, train.y)) add(train.y + 44, () => drawTrain(time, lit));
  add(state.cart.y, () => S.drawWindCart(ctx, state.cart, time, state.cart.mounted ? state.player : null));
  for (const site of DIVE_SITES) if (inView(site.x, site.y)) add(site.y + 1, () => drawDiveSite(site, time));
  add(state.boat.y + 2, () => S.drawBoat(ctx, state.boat.x, state.boat.y, time, '#b84a3c', 1.15));
  if (state.player.fireflies >= 10) add(state.pet.y + 90, () => {
    const pet = state.pet;
    const g = ctx.createRadialGradient(pet.x, pet.y, 1, pet.x, pet.y, 44);
    g.addColorStop(0, 'rgba(255,233,168,0.85)'); g.addColorStop(1, 'rgba(255,233,168,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(pet.x, pet.y, 44, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff3cf'; ctx.beginPath(); ctx.arc(pet.x, pet.y, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    const flap = Math.sin(time * 26) * 6;
    ctx.beginPath(); ctx.ellipse(pet.x - 10, pet.y - 7 - flap * 0.4, 9, 4, -0.6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(pet.x + 10, pet.y - 7 - flap * 0.4, 9, 4, 0.6, 0, Math.PI * 2); ctx.fill();
  });
  for (const i of SKY_ISLES) if (inView(i.x, i.y + 160)) add(i.y + 4200, () => drawSkyIsle(i, time));
  add(state.balloon.y + 5000, () => drawBalloon(ctx, time));
  if (state.dragon.riding || inView(state.dragon.x, state.dragon.y))
    add(state.dragon.y + (state.dragon.riding ? 5100 : 2), () => drawDragon(ctx, time));
  if (state.dive.active) add(state.player.y + 5, () => {
    const pl = state.player;
    ctx.strokeStyle = 'rgba(220,248,255,0.85)'; ctx.lineWidth = 3;
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      ctx.ellipse(pl.x, pl.y + 8, 34 + i * 22 + Math.sin(time * 4 - i * 1.6) * 6, 11 + i * 6, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    const g = ctx.createRadialGradient(pl.x, pl.y - 24, 2, pl.x, pl.y - 24, 92);
    g.addColorStop(0, 'rgba(255,220,140,0.55)'); g.addColorStop(1, 'rgba(255,220,140,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(pl.x, pl.y - 24, 92, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.94;
    S.drawTraveler(ctx, { ...pl, y: pl.y + 16 }, time);
    ctx.globalAlpha = 1;
  });
  else if (state.boat.boarded) add(state.player.y + 4, () => S.drawTraveler(ctx, { ...state.player, y: state.player.y - 26 }, time));
  else if (state.horse.mounted) add(state.player.y + 3, () => { drawHorse(ctx, time, true); S.drawTraveler(ctx, { ...state.player, y: state.player.y - 34 }, time); });
  else if (state.colossus.riding) add(state.colossus.y + 90, () => S.drawTraveler(ctx, state.player, time));
  else if (!state.cart.mounted && !state.balloon.boarded && !state.dragon.riding && !state.trainRiding && !state.cable.riding) add(state.player.y, () => S.drawTraveler(ctx, state.player, time));
  if (!state.horse.mounted && inView(state.horse.x, state.horse.y)) add(state.horse.y, () => drawHorse(ctx, time, false));
  drawables.sort((a, b) => a.y - b.y).forEach((d) => d.fn());
  // Hero beacon on top of the sorted world: the marker is never occluded.
  if (!state.cart.mounted && !state.balloon.boarded && !state.dragon.riding && !state.trainRiding && !state.cable.riding) {
    const dy = state.dive.active ? 16 : state.boat.boarded ? -26 : state.horse.mounted ? -34 : 0;
    S.drawHeroBeacon(ctx, { ...state.player, y: state.player.y + dy }, time);
  }
  drawRouteThread(time, inView); // Lantern Thread: route over the sorted world
  drawLabelTopLayer(); // Labels on Top: no roof or crop truncates a name

  // Particles and birds above the world.
  for (const pt of particles) {
    ctx.globalAlpha = clamp(pt.life / pt.max, 0, 1);
    ctx.fillStyle = pt.color;
    ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(40,60,70,0.8)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  for (const b of birds) {
    const flap = Math.sin(time * 9 + b.phase) * 7;
    ctx.beginPath();
    ctx.moveTo(b.x - 13, b.y - flap); ctx.quadraticCurveTo(b.x - 4, b.y + 3, b.x, b.y);
    ctx.quadraticCurveTo(b.x + 4, b.y + 3, b.x + 13, b.y - flap);
    ctx.stroke();
  }
  ctx.restore();

  // Time-of-day wash, stars, and a soft vignette.
  ctx.fillStyle = dayTint(); ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = state.season.wash; ctx.fillRect(0, 0, W, H);
  if (isNight()) {
    ctx.fillStyle = 'rgba(255,255,240,0.85)';
    for (let i = 0; i < 90; i++) {
      const x = (i * 173.3) % W, y = (i * 97.7) % (H * 0.55);
      const tw = 0.4 + Math.abs(Math.sin(time * 1.6 + i)) * 0.6;
      ctx.globalAlpha = tw; ctx.fillRect(x, y, 2.2, 2.2);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#f4ecd8'; ctx.beginPath(); ctx.arc(W - 316, 84, 30, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(40,44,84,0.9)'; ctx.beginPath(); ctx.arc(W - 302, 76, 26, 0, Math.PI * 2); ctx.fill();
    // Starfall streaks: the sky keeps falling while craters burn below.
    if (state.starfall.active) {
      ctx.lineCap = 'round';
      for (let i = 0; i < 7; i++) {
        const cyc = (time * 0.16 + i * 0.173) % 1;
        const sx = W * (0.12 + ((i * 0.137) % 0.8)) + cyc * 260;
        const sy = H * 0.04 + ((i * 53) % 90) + cyc * 190;
        const fade = Math.sin(cyc * Math.PI);
        const g = ctx.createLinearGradient(sx, sy, sx - 120, sy - 88);
        g.addColorStop(0, `rgba(255,246,220,${0.95 * fade})`);
        g.addColorStop(0.35, `rgba(168,232,255,${0.65 * fade})`);
        g.addColorStop(1, 'rgba(168,232,255,0)');
        ctx.strokeStyle = g; ctx.lineWidth = 3.4;
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx - 120, sy - 88); ctx.stroke();
        ctx.fillStyle = `rgba(255,250,230,${fade})`;
        ctx.beginPath(); ctx.arc(sx, sy, 3.6, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  if (state.player.hurtCd > 0.75) { ctx.fillStyle = 'rgba(220,60,70,0.16)'; ctx.fillRect(0, 0, W, H); }

  if (!state.started) {
    if (vignetteCanvas) ctx.drawImage(vignetteCanvas, 0, 0, W, H);
    drawTitle(ctx, W, H, time);
  } else {
    if (state.weather === 'rain') {
      const snowing = state.zone && state.zone.id === 'heights';
      if (snowing) {
        ctx.fillStyle = 'rgba(220,232,245,0.14)'; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        for (let i = 0; i < 150; i++) {
          const rx = ((i * 197 + Math.sin(time * 0.9 + i) * 36 + time * 46) % (W + 40)) - 20;
          const ry = ((i * 271 + time * 130) % (H + 30)) - 15;
          ctx.beginPath(); ctx.arc(rx, ry, 1.6 + (i % 3), 0, Math.PI * 2); ctx.fill();
        }
      } else {
        ctx.fillStyle = 'rgba(70,90,120,0.16)'; ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = 'rgba(190,220,245,0.55)'; ctx.lineWidth = 1.6; ctx.beginPath();
        for (let i = 0; i < 130; i++) {
          const rx = ((i * 173 + time * 620) % (W + 80)) - 40;
          const ry = ((i * 311 + time * 980) % (H + 60)) - 30;
          ctx.moveTo(rx, ry); ctx.lineTo(rx - 5, ry + 17);
        }
        ctx.stroke();
      }
    }
    // Horizon parallax: distant peaks, tower and World Tree silhouettes
    // drift slower than the world, giving the flat vale real depth.
    { const par = (state.camera.x * 0.12) % 720;
      const night = isNight();
      const layers = [
        { base: 118, amp: 74, col: night ? 'rgba(52,64,110,0.55)' : 'rgba(120,150,180,0.45)', off: par * 0.6 },
        { base: 96, amp: 54, col: night ? 'rgba(36,48,86,0.62)' : 'rgba(86,122,140,0.52)', off: par },
      ];
      for (const L of layers) {
        ctx.fillStyle = L.col; ctx.beginPath(); ctx.moveTo(-40, L.base + 30);
        for (let x = -40; x <= W + 40; x += 90) {
          const px = x + ((x + L.off) % 180);
          ctx.lineTo(px - 45, L.base + 30);
          ctx.lineTo(px, L.base - L.amp * (0.55 + 0.45 * Math.sin((x + L.off) * 0.011)));
          ctx.lineTo(px + 45, L.base + 30);
        }
        ctx.lineTo(W + 40, 0); ctx.lineTo(-40, 0); ctx.closePath(); ctx.fill();
      }
      // Lantern Tower + World Tree silhouettes on the horizon line.
      const tx = W * 0.78 - (state.camera.x * 0.05 % 300);
      ctx.fillStyle = night ? 'rgba(30,40,78,0.75)' : 'rgba(70,104,124,0.66)';
      ctx.fillRect(tx - 7, 18, 14, 92);
      ctx.beginPath(); ctx.moveTo(tx - 14, 22); ctx.lineTo(tx, -8); ctx.lineTo(tx + 14, 22); ctx.closePath(); ctx.fill();
      ctx.fillStyle = state.beaconLit ? 'rgba(255,220,130,0.95)' : 'rgba(255,240,200,0.5)';
      ctx.beginPath(); ctx.arc(tx, 30, 5, 0, Math.PI * 2); ctx.fill();
      // Four scale anchors in one glance: birds (smallest) cross the
      // tower and tree (landmarks) beneath a giant weathered arch on
      // the far ridge (largest) — the vale's size reads instantly.
      const ax = W * 0.52 - (state.camera.x * 0.03 % 260);
      ctx.strokeStyle = night ? 'rgba(30,40,78,0.8)' : 'rgba(70,104,124,0.7)'; ctx.lineWidth = 17;
      ctx.beginPath(); ctx.arc(ax, 128, 118, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
      ctx.strokeStyle = night ? 'rgba(200,214,255,0.75)' : 'rgba(40,60,80,0.8)'; ctx.lineWidth = 2;
      for (let i = 0; i < 7; i++) {
        const bx = ((i * 211 + time * 34) % (W + 80)) - 40;
        const by = 34 + (i % 3) * 17 + Math.sin(time * 2.2 + i * 1.9) * 4;
        const flap = Math.sin(time * 9 + i * 2.4) * 4;
        ctx.beginPath();
        ctx.moveTo(bx - 8, by + flap); ctx.quadraticCurveTo(bx - 3, by - 3, bx, by);
        ctx.quadraticCurveTo(bx + 3, by - 3, bx + 8, by + flap); ctx.stroke();
      }
      const wx = W * 0.16 - (state.camera.x * 0.04 % 240);
      ctx.fillStyle = night ? 'rgba(30,40,78,0.75)' : 'rgba(70,104,124,0.66)';
      ctx.fillRect(wx - 5, 52, 10, 58);
      ctx.beginPath(); ctx.ellipse(wx, 38, 46, 30, 0, 0, Math.PI * 2); ctx.fill();
    }
    // The season falls through the air: blossom, pollen, leaves, snow.
    {
      const sid = state.season.id;
      const n = sid === 'winter' ? 170 : sid === 'summer' ? 70 : 110;
      for (let i = 0; i < n; i++) {
        const fall = sid === 'winter' ? 95 : sid === 'summer' ? 26 : 52;
        const drift = sid === 'summer' ? 14 : 34;
        const rx = ((i * 173.3 + Math.sin(time * 0.9 + i * 1.7) * 42 + time * drift) % (W + 60) + W + 60) % (W + 60) - 30;
        const ry = ((i * 271.7 + time * fall * (0.7 + (i % 5) * 0.14)) % (H + 40)) - 20;
        if (sid === 'spring') {
          ctx.fillStyle = i % 3 ? 'rgba(255,183,213,0.9)' : 'rgba(255,220,235,0.95)';
          ctx.save(); ctx.translate(rx, ry); ctx.rotate(time * 1.6 + i);
          ctx.beginPath(); ctx.ellipse(0, 0, 5.5, 3.2, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        } else if (sid === 'summer') {
          const tw = 0.35 + Math.abs(Math.sin(time * 2.2 + i * 2.1)) * 0.65;
          ctx.fillStyle = `rgba(255,226,140,${tw})`;
          ctx.beginPath(); ctx.arc(rx, ry, 2.4, 0, Math.PI * 2); ctx.fill();
        } else if (sid === 'autumn') {
          ctx.fillStyle = ['rgba(232,130,50,0.92)', 'rgba(200,80,40,0.92)', 'rgba(240,180,70,0.92)'][i % 3];
          ctx.save(); ctx.translate(rx, ry); ctx.rotate(time * 2.4 + i * 1.3);
          ctx.beginPath(); ctx.ellipse(0, 0, 6.5, 3.6, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        } else {
          ctx.fillStyle = 'rgba(255,255,255,0.92)';
          ctx.beginPath(); ctx.arc(rx, ry, 1.7 + (i % 3) * 0.9, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    if (vignetteCanvas) ctx.drawImage(vignetteCanvas, 0, 0, W, H);
    // Season banner: the year turns in big type, like a chapter card.
    if (state.seasonBanner && state.seasonBanner.t > 0) {
      const b = state.seasonBanner, a = clamp(Math.min(b.t, 5 - b.t + 0.4) / 0.6, 0, 1);
      ctx.globalAlpha = a; ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(16,24,20,0.55)';
      ctx.beginPath(); ctx.roundRect(W / 2 - 300, 176, 600, 104, 18); ctx.fill();
      ctx.fillStyle = '#fff6e0'; ctx.font = '900 44px Georgia, serif';
      ctx.fillText(`${b.season.icon} ${b.season.name.toUpperCase()}`, W / 2, 228);
      ctx.fillStyle = '#ffe9a8'; ctx.font = '700 16.5px system-ui, sans-serif';
      ctx.fillText(`Day ${state.day} — ${b.season.perk}`, W / 2, 258);
      ctx.globalAlpha = 1;
    }
    if (state.dive.active) {
      // Underwater: teal depth wash, drifting caustic light, big air bar.
      ctx.fillStyle = 'rgba(8,64,92,0.34)'; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(170,235,255,0.16)'; ctx.lineWidth = 7; ctx.lineCap = 'round';
      for (let i = 0; i < 12; i++) {
        const cx = ((i * 263 + time * 38) % (W + 220)) - 110;
        const cy = ((i * 179) % Math.max(1, H - 80)) + 40 + Math.sin(time * 1.4 + i * 2.2) * 16;
        ctx.beginPath(); ctx.moveTo(cx - 70, cy);
        ctx.quadraticCurveTo(cx, cy - 26, cx + 70, cy); ctx.stroke();
      }
      const d = state.dive, site = DIVE_SITES.find((x) => x.id === d.site);
      const bw = Math.min(520, W - 140), bx = (W - bw) / 2;
      const low = d.air < 8;
      ctx.fillStyle = 'rgba(6,34,52,0.82)';
      ctx.beginPath(); ctx.roundRect(bx - 16, 142, bw + 32, 58, 14); ctx.fill();
      ctx.fillStyle = low && Math.sin(time * 9) > 0 ? '#ff8a9a' : '#c8f0ff';
      ctx.textAlign = 'center'; ctx.font = '900 17px system-ui, sans-serif';
      ctx.fillText(`🤿 ${site ? site.name + ' · ' + site.depth + 'm' : 'THE DEEP'} · AIR ${Math.ceil(Math.max(0, d.air))}s · relics ${relicCount()}/6 · E surface`, W / 2, 168);
      ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(bx, 178, bw, 11);
      ctx.fillStyle = low ? '#e84a5a' : '#4fc8e8';
      ctx.fillRect(bx, 178, bw * clamp(d.air / d.max, 0, 1), 11);
    }
    drawSpeedStreaks(W, H, time);
    drawTideOverlay(W, H, time);
    drawHud(ctx, W, H, state, minimap, time);
    drawAurora(ctx, W, H, time); // sky light + wish banner ride above the HUD
    { const boss = elites.find((e) => e.boss);
      if (boss && boss.hp > 0 && isNight() && dist(state.player.x, state.player.y, boss.x, boss.y) < 900) {
        const bw = Math.min(640, W - 160), bx = (W - bw) / 2;
        ctx.fillStyle = 'rgba(16,12,36,0.78)'; ctx.beginPath(); ctx.roundRect(bx - 14, 64, bw + 28, 52, 12); ctx.fill();
        ctx.fillStyle = '#ffd873'; ctx.textAlign = 'center'; ctx.font = '800 17px Georgia, serif';
        ctx.fillText('👑 UMBRA, THE NIGHT KING — WORLD BOSS', W / 2, 88);
        ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(bx, 96, bw, 12);
        ctx.fillStyle = '#c84a6a'; ctx.fillRect(bx, 96, bw * Math.max(0, boss.hp) / boss.maxHp, 12);
      } }
    { const r = state.village.rocket;
      if (r.phase === 'countdown') {
        ctx.textAlign = 'center';
        ctx.font = '900 92px Georgia, serif';
        ctx.fillStyle = 'rgba(16,12,36,0.55)';
        ctx.beginPath(); ctx.arc(W / 2, 238, 74, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffd873';
        ctx.fillText(String(Math.max(1, Math.ceil(r.t))), W / 2, 270);
        ctx.font = '800 19px system-ui, sans-serif'; ctx.fillStyle = '#fff6e0';
        ctx.fillText('🚀 STAR ROCKET LAUNCH', W / 2, 340);
      } else if (r.phase === 'orbit') {
        ctx.textAlign = 'center'; ctx.font = '800 17px system-ui, sans-serif'; ctx.fillStyle = '#ffe9a8';
        ctx.fillText('🛰 Star Rocket in orbit — returning soon', W / 2, 132);
      } }
    if (state.mapOpen) drawFullMap(ctx, W, H, state, terrain, time);
    if (state.journalOpen) drawJournal(ctx, W, H);
    if (state.techOpen) drawTechTree(ctx, W, H);
    if (state.talentOpen) drawTalents(ctx, W, H);
  }
}


// Vale Railway ground: dashed survey line before it is built; ballast,
// sleepers and twin rails after, trestle posts where the line crosses the
// river south of the River Bridge.
function drawRailwayGround(time) {
  const pts = RAIL_ROUTE_PTS;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (!state.village.railway) {
    ctx.strokeStyle = 'rgba(90,70,44,0.55)'; ctx.lineWidth = 5;
    ctx.setLineDash([16, 14]); ctx.lineDashOffset = -time * 22;
    ctx.beginPath(); ctx.moveTo(pts[2][0], pts[2][1]);
    for (let i = 3; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke(); ctx.setLineDash([]);
    return;
  }
  const trace = (off) => {
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
      const x = pts[i][0] - dy / L * off, y = pts[i][1] + dx / L * off;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
  };
  ctx.strokeStyle = 'rgba(112,96,74,0.85)'; ctx.lineWidth = 34; trace(0); ctx.stroke();
  ctx.strokeStyle = 'rgba(150,130,96,0.9)'; ctx.lineWidth = 26; trace(0); ctx.stroke();
  // Sleepers every 34 units along the line.
  ctx.strokeStyle = '#6e4f30'; ctx.lineWidth = 7;
  ctx.beginPath();
  for (let sPos = 10; sPos < railRoute.total; sPos += 34) {
    const r = routePos(railRoute, sPos);
    ctx.moveTo(r.x + r.dy * 15, r.y - r.dx * 15);
    ctx.lineTo(r.x - r.dy * 15, r.y + r.dx * 15);
  }
  ctx.stroke();
  ctx.strokeStyle = '#d8dde2'; ctx.lineWidth = 3.4; trace(8); ctx.stroke(); trace(-8); ctx.stroke();
  ctx.strokeStyle = 'rgba(70,76,84,0.8)'; ctx.lineWidth = 1.4; trace(8); ctx.stroke(); trace(-8); ctx.stroke();
  // Trestle posts over the river crossing.
  ctx.strokeStyle = '#5d4026'; ctx.lineWidth = 8;
  ctx.beginPath();
  for (let sPos = RAIL_STATIONS[2].s + 420; sPos < RAIL_STATIONS[3].s - 260; sPos += 64) {
    const r = routePos(railRoute, sPos);
    if (!isWater(r.x, r.y)) continue;
    ctx.moveTo(r.x - 16, r.y + 44); ctx.lineTo(r.x, r.y + 6);
    ctx.moveTo(r.x + 16, r.y + 44); ctx.lineTo(r.x, r.y + 6);
  }
  ctx.stroke();
}
function drawStation(st, time, lit) {
  const built = state.village.railway;
  if (!built && st.id !== 'ember') return;
  ctx.save(); ctx.translate(st.x, st.y);
  ctx.fillStyle = 'rgba(20,30,24,0.28)';
  ctx.beginPath(); ctx.ellipse(0, 30, 118, 17, 0, 0, Math.PI * 2); ctx.fill();
  if (!built) { // survey scaffold at the Ember plot
    ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-72, 26); ctx.lineTo(-72, -84); ctx.moveTo(72, 26); ctx.lineTo(72, -84);
    ctx.moveTo(-88, -84); ctx.lineTo(88, -84); ctx.moveTo(-72, -20); ctx.lineTo(72, -20);
    ctx.stroke();
    ctx.font = '800 16px system-ui, sans-serif';
    ctx.globalAlpha *= claimBoard('🚂 VALE RAILWAY',
      'Steppe · Ember · Windmill · Tree · Harbor', -111, 42);
    ctx.fillStyle = '#f3e5c3'; ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(-96, -132, 192, 42, 9); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#5a4020'; ctx.textAlign = 'center';
    ctx.fillText('🚂 VALE RAILWAY', 0, -114);
    ctx.font = '700 12.5px system-ui, sans-serif'; ctx.fillStyle = '#8a6a3a';
    ctx.fillText('Steppe · Ember · Windmill · Tree · Harbor', 0, -97);
    ctx.globalAlpha = 1; ctx.restore(); return;
  }
  // Platform, canopy, sign, lanterns.
  ctx.fillStyle = '#c9b18a'; ctx.beginPath(); ctx.roundRect(-112, 8, 224, 30, 8); ctx.fill();
  ctx.fillStyle = '#a8895e'; ctx.fillRect(-112, 30, 224, 8);
  ctx.fillStyle = '#6e4f30';
  for (const px of [-92, -32, 32, 92]) ctx.fillRect(px - 4, -72, 8, 84);
  ctx.fillStyle = st.color;
  ctx.beginPath(); ctx.moveTo(-122, -70); ctx.lineTo(0, -106); ctx.lineTo(122, -70); ctx.lineTo(104, -58); ctx.lineTo(-104, -58); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath(); ctx.moveTo(-122, -70); ctx.lineTo(0, -106); ctx.lineTo(0, -58); ctx.lineTo(-104, -58); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(70,44,24,0.65)'; ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.moveTo(-122, -70); ctx.lineTo(0, -106); ctx.lineTo(122, -70); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-104, -58); ctx.lineTo(104, -58); ctx.stroke();
  ctx.font = '800 14.5px system-ui, sans-serif';
  ctx.globalAlpha *= claimBoard('🚉 ' + st.name.replace(' Station', ''), '', -37, 30);
  ctx.fillStyle = '#f3e5c3'; ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.roundRect(-92, -52, 184, 30, 8); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#5a4020'; ctx.textAlign = 'center';
  ctx.fillText('🚉 ' + st.name.replace(' Station', ''), 0, -32);
  ctx.globalAlpha = 1;
  for (const px of [-92, 92]) {
    const g = ctx.createRadialGradient(px, -44, 2, px, -44, lit ? 62 : 26);
    g.addColorStop(0, lit ? 'rgba(255,214,130,0.85)' : 'rgba(255,230,170,0.4)');
    g.addColorStop(1, 'rgba(255,214,130,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, -44, lit ? 62 : 26, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd873'; ctx.beginPath(); ctx.arc(px, -44, 6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
function drawTrain(time, lit) {
  const cars = [
    { off: 366, body: '#3c7ea8', roof: '#2e5f7a' },
    { off: 244, body: '#c98a2e', roof: '#9a6a24' },
    { off: 122, body: '#4fae62', roof: '#3a7a4a' },
  ];
  const drawCar = (sPos, body, roof, isLoco) => {
    const r = routePos(railRoute, clamp(sPos, 0, railRoute.total));
    const ang = Math.atan2(r.dy, r.dx);
    ctx.save(); ctx.translate(r.x, r.y); ctx.rotate(ang);
    ctx.fillStyle = 'rgba(20,30,24,0.32)';
    ctx.beginPath(); ctx.ellipse(0, 16, 62, 13, 0, 0, Math.PI * 2); ctx.fill();
    const bob = train.pause > 0 ? 0 : Math.abs(Math.sin(train.phase + sPos * 0.02)) * 2.2;
    ctx.translate(0, -bob);
    ctx.fillStyle = '#2c2c34';
    for (const wx of [-38, -14, 16, 40]) { ctx.beginPath(); ctx.arc(wx, 8, 10, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = body; ctx.beginPath(); ctx.roundRect(-56, -52, 112, 56, 12); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(-56, -14, 112, 18);
    ctx.fillStyle = '#ffd873'; ctx.fillRect(-56, -20, 112, 5);
    ctx.fillStyle = roof; ctx.beginPath(); ctx.roundRect(-58, -64, 116, 18, 9); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.fillRect(-52, -62, 104, 5);
    ctx.fillStyle = lit ? '#ffe9a8' : '#dff2f8';
    for (const wx of [-42, -19, 4, 27]) { ctx.beginPath(); ctx.roundRect(wx, -45, 16, 20, 4); ctx.fill(); }
    ctx.strokeStyle = 'rgba(40,32,20,0.6)'; ctx.lineWidth = 2;
    for (const wx of [-42, -19, 4, 27]) ctx.strokeRect(wx, -45, 16, 20);
    if (isLoco) {
      ctx.fillStyle = '#b84a3c'; ctx.beginPath(); ctx.roundRect(18, -86, 38, 34, 8); ctx.fill();
      ctx.fillStyle = '#8a3428'; ctx.beginPath(); ctx.roundRect(14, -94, 46, 12, 6); ctx.fill();
      ctx.fillStyle = '#2c2c34'; ctx.fillRect(-48, -84, 13, 24);
      ctx.beginPath(); ctx.moveTo(-54, -84); ctx.lineTo(-29, -84); ctx.lineTo(-36, -96); ctx.lineTo(-47, -96); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffd873'; ctx.beginPath(); ctx.arc(-42, -70, 9, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#c9973c'; ctx.lineWidth = 3; ctx.stroke();
      if (state.trainRiding) { // the lantern-bearer at the cab window
        ctx.fillStyle = '#f2c49b'; ctx.beginPath(); ctx.arc(37, -68, 9, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#b84a3c'; ctx.beginPath(); ctx.arc(37, -73, 9, Math.PI, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
    return r;
  };
  for (const c of cars) drawCar(train.s - c.off, c.body, c.roof, false);
  const loco = drawCar(train.s, '#b84a3c', '#8a3428', true);
  // Headlamp at the leading end, whichever way the Express runs.
  const leadS = train.dir > 0 ? train.s + 62 : train.s - 428;
  const lead = routePos(railRoute, clamp(leadS, 0, railRoute.total));
  if (lit) {
    const g = ctx.createRadialGradient(lead.x, lead.y - 40, 4, lead.x, lead.y - 40, 150);
    g.addColorStop(0, 'rgba(255,224,150,0.65)'); g.addColorStop(1, 'rgba(255,224,150,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(lead.x, lead.y - 40, 150, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#fff3cf'; ctx.beginPath(); ctx.arc(lead.x, lead.y - 40, 7, 0, Math.PI * 2); ctx.fill();
  const label = train.pause > 0
    ? `🚂 Lantern Express · ${RAIL_STATIONS[train.stop].name.replace(' Station', '')}`
    : `🚂 Lantern Express → ${nextStation().name.replace(' Station', '')}`;
  ctx.font = '800 13px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 22;
  ctx.globalAlpha *= labelFade(label, loco.x, (loco.y - 150) + 12.5); // Quiet Labels
  ctx.fillStyle = 'rgba(16,24,20,0.7)';
  ctx.beginPath(); ctx.roundRect(loco.x - lw / 2, loco.y - 150, lw, 25, 8); ctx.fill();
  ctx.fillStyle = '#ffe9a8'; ctx.textAlign = 'center';
  ctx.fillText(label, loco.x, loco.y - 133); ctx.globalAlpha = 1;
}

// A starfall crater: scorched earth, glowing star-metal shards, a light
// pillar you can steer by, and a label that reads across the meadow.
function drawCrater(c, time) {
  const pulse = 0.5 + Math.sin(time * 3.4 + c.phase) * 0.5;
  if (!c.got) {
    const g = ctx.createLinearGradient(0, c.y - 420, 0, c.y);
    g.addColorStop(0, 'rgba(168,232,255,0)');
    g.addColorStop(1, `rgba(168,232,255,${0.34 + pulse * 0.2})`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(c.x - 9, c.y - 420); ctx.lineTo(c.x + 9, c.y - 420);
    ctx.lineTo(c.x + 34, c.y); ctx.lineTo(c.x - 34, c.y); ctx.closePath(); ctx.fill();
    const glow = ctx.createRadialGradient(c.x, c.y - 24, 4, c.x, c.y - 24, 130);
    glow.addColorStop(0, `rgba(168,232,255,${0.42 + pulse * 0.22})`);
    glow.addColorStop(1, 'rgba(168,232,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(c.x, c.y - 24, 130, 0, Math.PI * 2); ctx.fill();
  }
  // Scorched rim and dark bowl.
  ctx.fillStyle = c.got ? 'rgba(52,44,38,0.85)' : '#3a2e28';
  ctx.beginPath(); ctx.ellipse(c.x, c.y, 86, 34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = c.got ? '#241d18' : '#1c1410';
  ctx.beginPath(); ctx.ellipse(c.x, c.y - 4, 62, 23, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = c.got ? 'rgba(120,100,80,0.7)' : `rgba(255,170,90,${0.55 + pulse * 0.4})`;
  ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.ellipse(c.x, c.y, 86, 34, 0, 0, Math.PI * 2); ctx.stroke();
  // Star-metal shards jutting from the bowl.
  const shards = [[-34, 8, 44, -0.35], [-8, 2, 66, 0.08], [22, 6, 52, 0.4], [44, 12, 32, 0.7], [-52, 14, 28, -0.7]];
  for (const [ox, oy, hgt, lean] of shards) {
    const bx = c.x + ox, by = c.y + oy;
    ctx.fillStyle = c.got ? '#5a6a72' : '#9fe4ff';
    ctx.beginPath();
    ctx.moveTo(bx - 11, by); ctx.lineTo(bx + lean * hgt, by - hgt); ctx.lineTo(bx + 11, by);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = c.got ? 'rgba(200,210,215,0.5)' : 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.moveTo(bx, by); ctx.lineTo(bx + lean * hgt, by - hgt); ctx.lineTo(bx + 11, by);
    ctx.closePath(); ctx.fill();
  }
  if (!c.got) {
    ctx.font = '800 30px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('☄', c.x, c.y - 118 + Math.sin(time * 3 + c.phase) * 6);
    const label = 'STARFALL CRATER';
    ctx.font = '800 12.5px system-ui, sans-serif';
    const lw = ctx.measureText(label).width + 22;
  ctx.globalAlpha *= labelFade(label, c.x, (c.y - 104) + 12); // Quiet Labels
    ctx.fillStyle = 'rgba(14,26,40,0.78)';
    ctx.beginPath(); ctx.roundRect(c.x - lw / 2, c.y - 104, lw, 24, 8); ctx.fill();
    ctx.fillStyle = '#a8e8ff';
    ctx.fillText(label, c.x, c.y - 88); ctx.globalAlpha = 1;
  }
}

function drawField(f, time) {
  const active = fieldActive(f), ripe = active && f.growth >= 1;
  const x0 = f.x - f.w / 2, y0 = f.y - f.h / 2;
  ctx.save();
  // Tilled soil with furrows; fallow plots stay meadow-green and dashed.
  ctx.fillStyle = active ? '#7a5a38' : 'rgba(96,130,74,0.55)';
  ctx.beginPath(); ctx.roundRect(x0, y0, f.w, f.h, 18); ctx.fill();
  if (active) {
    ctx.strokeStyle = 'rgba(58,40,22,0.55)'; ctx.lineWidth = 5;
    for (let r = 0; r < 5; r++) {
      const ry = y0 + 22 + r * (f.h - 44) / 4;
      ctx.beginPath(); ctx.moveTo(x0 + 14, ry); ctx.lineTo(x0 + f.w - 14, ry); ctx.stroke();
    }
    if (ripe) { // ripe glow so a ready harvest reads across the meadow
      const g = ctx.createRadialGradient(f.x, f.y, 10, f.x, f.y, f.w * 0.62);
      g.addColorStop(0, `rgba(255,214,110,${0.24 + Math.sin(time * 3) * 0.07})`);
      g.addColorStop(1, 'rgba(255,214,110,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(f.x, f.y, f.w * 0.62, f.h * 0.72, 0, 0, Math.PI * 2); ctx.fill();
    }
    // Crop rows: deterministic jitter, size and colour by growth stage.
    const g = f.growth, sway = Math.sin(time * 2 + f.x) * 2 * g;
    for (let r = 0; r < 5; r++) for (let c = 0; c < 9; c++) {
      const jx = Math.sin((r * 9 + c) * 12.9898 + f.x) * 7, jy = Math.cos((r * 9 + c) * 7.233 + f.y) * 4;
      const px = x0 + 30 + c * (f.w - 60) / 8 + jx, py = y0 + 24 + r * (f.h - 48) / 4 + jy;
      if (f.crop === 'wheat') {
        const hh = 12 + g * 30;
        ctx.strokeStyle = ripe ? '#e8b83c' : '#7fae4a'; ctx.lineWidth = 3; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(px, py); ctx.quadraticCurveTo(px + sway, py - hh * 0.6, px + sway * 1.6, py - hh); ctx.stroke();
        if (g > 0.55) { ctx.fillStyle = ripe ? '#ffd873' : '#c8d878';
          ctx.beginPath(); ctx.ellipse(px + sway * 1.6, py - hh - 5, 4.5, 8, sway * 0.06, 0, Math.PI * 2); ctx.fill(); }
      } else if (f.crop === 'sunflower') {
        const hh = 16 + g * 44;
        ctx.strokeStyle = '#4a7a3c'; ctx.lineWidth = 4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(px, py); ctx.quadraticCurveTo(px + sway, py - hh * 0.6, px + sway * 1.4, py - hh); ctx.stroke();
        ctx.fillStyle = '#5a9a48'; ctx.beginPath(); ctx.ellipse(px - 8, py - hh * 0.45, 9, 4.5, -0.6, 0, Math.PI * 2); ctx.fill();
        if (g > 0.4) { const hr = (5 + g * 8) * (0.82 + Math.abs(Math.sin(c * 3.7 + r)) * 0.36);
          const hx = px + sway * 1.4, hy = py - hh - hr * 0.5;
          ctx.fillStyle = ripe ? '#ffc93c' : '#e8d878';
          for (let pt = 0; pt < 8; pt++) { const pa = pt * Math.PI / 4 + c * 0.4;
            ctx.beginPath(); ctx.ellipse(hx + Math.cos(pa) * hr * 0.78, hy + Math.sin(pa) * hr * 0.78, hr * 0.42, hr * 0.24, pa, 0, Math.PI * 2); ctx.fill(); }
          ctx.fillStyle = '#6e4a22'; ctx.beginPath(); ctx.arc(hx, hy, hr * 0.5, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#8a6234'; ctx.beginPath(); ctx.arc(hx - hr * 0.14, hy - hr * 0.14, hr * 0.2, 0, Math.PI * 2); ctx.fill(); }
      } else if (f.crop === 'berry') {
        const br = 8 + g * 15;
        ctx.fillStyle = '#3f7a44'; ctx.beginPath(); ctx.arc(px, py - br * 0.5, br, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#57a05a'; ctx.beginPath(); ctx.arc(px - br * 0.35, py - br * 0.85, br * 0.62, 0, Math.PI * 2); ctx.fill();
        if (g > 0.5) { ctx.fillStyle = ripe ? '#7a5ad8' : '#a8c8e8';
          for (let b = 0; b < 5; b++) { ctx.beginPath();
            ctx.arc(px + Math.sin(b * 2.4 + c) * br * 0.6, py - br * 0.5 + Math.cos(b * 1.9 + r) * br * 0.45, 3.4, 0, Math.PI * 2); ctx.fill(); } }
      } else if (f.crop === 'pumpkin') {
        ctx.strokeStyle = '#4a7a3c'; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(px - 16, py); ctx.quadraticCurveTo(px, py - 10 - g * 8, px + 16, py); ctx.stroke();
        ctx.fillStyle = '#5a9a48'; ctx.beginPath(); ctx.ellipse(px - 11, py - 7, 10, 5, -0.5, 0, Math.PI * 2); ctx.fill();
        if (g > 0.45) { const pr = 5 + g * 11;
          ctx.fillStyle = ripe ? '#e87a2e' : '#a8c878';
          ctx.beginPath(); ctx.ellipse(px + 4, py - pr * 0.55, pr, pr * 0.78, 0, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = 'rgba(122,58,22,0.5)'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.ellipse(px + 4, py - pr * 0.55, pr * 0.5, pr * 0.78, 0, 0, Math.PI * 2); ctx.stroke(); }
      } else { // starherb
        const hh = 10 + g * 26;
        ctx.strokeStyle = '#3c8a7a'; ctx.lineWidth = 3; ctx.lineCap = 'round';
        for (const lean of [-0.35, 0, 0.35]) {
          ctx.beginPath(); ctx.moveTo(px, py);
          ctx.quadraticCurveTo(px + lean * hh * 0.5, py - hh * 0.6, px + lean * hh + sway, py - hh); ctx.stroke();
        }
        if (g > 0.5) { ctx.fillStyle = ripe ? '#ffe9a8' : '#b8e8d8';
          ctx.beginPath(); ctx.arc(px + sway, py - hh - 5, ripe ? 5 : 3.5, 0, Math.PI * 2); ctx.fill(); }
      }
    }
  } else {
    ctx.strokeStyle = 'rgba(246,236,210,0.65)'; ctx.lineWidth = 3; ctx.setLineDash([12, 9]);
    ctx.beginPath(); ctx.roundRect(x0 + 4, y0 + 4, f.w - 8, f.h - 8, 15); ctx.stroke(); ctx.setLineDash([]);
  }
  // Fence posts around the plot.
  ctx.fillStyle = '#8a6a44';
  for (let i = 0; i <= 6; i++) {
    const fx = x0 + i * f.w / 6;
    ctx.fillRect(fx - 3, y0 - 8, 6, 16); ctx.fillRect(fx - 3, y0 + f.h - 8, 6, 16);
  }
  for (let i = 1; i < 4; i++) {
    const fy = y0 + i * f.h / 4;
    ctx.fillRect(x0 - 3, fy - 8, 6, 16); ctx.fillRect(x0 + f.w - 3, fy - 8, 6, 16);
  }
  // Sign pill: name always, READY when ripe, the unlock while fallow.
  const label = !active ? `${f.icon} ${f.name} — ${f.town ? 'found its town' : 'needs the annex'}`
    : ripe ? `${f.icon} ${f.name} — READY! E harvest` : `${f.icon} ${f.name} ${Math.floor(f.growth * 100)}%`;
  ctx.font = '800 12.5px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, f.x, (y0 - 40) + 12); // Quiet Labels
  ctx.fillStyle = ripe ? 'rgba(122,84,14,0.88)' : 'rgba(16,24,20,0.66)';
  ctx.beginPath(); ctx.roundRect(f.x - lw / 2, y0 - 40, lw, 24, 8); ctx.fill();
  ctx.fillStyle = ripe ? '#ffe9a8' : '#e8f2e4'; ctx.textAlign = 'center';
  ctx.fillText(label, f.x, y0 - 24); ctx.globalAlpha = 1;
  ctx.restore();
}
function drawVillager(ctx, v, time) {
  const s = v.kid && state.village.built.includes('school') ? 0.62 : 1;
  const bob = v.moving ? Math.abs(Math.sin(v.walkPhase)) * 3 : Math.sin(time * 1.8 + v.x) * 1;
  ctx.fillStyle = 'rgba(20,30,24,0.28)';
  ctx.beginPath(); ctx.ellipse(v.x, v.y + 4, 17 * s, 6 * s, 0, 0, Math.PI * 2); ctx.fill();
  ctx.save(); ctx.translate(v.x, v.y - bob); ctx.scale((v.facing < 0 ? -1 : 1) * s, s);
  const stride = v.moving ? Math.sin(v.walkPhase) * 8 : 0;
  ctx.strokeStyle = '#4a4038'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(stride, -2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(-stride, -2); ctx.stroke();
  ctx.fillStyle = v.cloak;
  ctx.beginPath(); ctx.moveTo(-12, -54); ctx.quadraticCurveTo(-17, -28, -14, -12); ctx.lineTo(14, -12);
  ctx.quadraticCurveTo(17, -28, 11, -54); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(-12, -40, 24, 5);
  ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.arc(1, -64, 11.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = v.hair; ctx.beginPath(); ctx.arc(0, -68, 12.5, Math.PI * 0.9, Math.PI * 2.02); ctx.fill();
  ctx.fillRect(-12, -68, 5, 16);
  ctx.strokeStyle = v.cloak; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(7, -50); ctx.lineTo(17, -36 + (v.moving ? Math.sin(v.walkPhase) * 4 : 0)); ctx.stroke();
  if (isNight()) { ctx.fillStyle = '#ffd873'; ctx.beginPath(); ctx.arc(19, -30, 4.5, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}

function drawBuilding(ctx, b, time) {
  const built = state.village.built.includes(b.id);
  ctx.save(); ctx.translate(b.x, b.y);
  if (!built) {
    ctx.fillStyle = 'rgba(160,130,90,0.35)';
    ctx.beginPath(); ctx.ellipse(0, 8, 62, 20, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(120,90,55,0.8)'; ctx.lineWidth = 3; ctx.setLineDash([8, 7]);
    ctx.beginPath(); ctx.ellipse(0, 8, 62, 20, 0, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#6a4a28'; ctx.fillRect(-4, -52, 8, 52);
    // Village boards obey the same discipline as every pill: this sign
    // used to draw at any distance over its neighbours (the Star
    // Rocket board ghosting through the Sky Circuit pill on the
    // cover). Near enough to build, clear of HUD and neighbours, or
    // the dashed plot and stake alone mark the ground.
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.globalAlpha *= claimBoard(`${b.name} — plot`,
      `${b.coins}c${b.essence ? ` + ${b.essence}e` : ''} · ${b.era}`, -68, 36);
    ctx.fillStyle = '#f3e5c3'; ctx.beginPath(); ctx.roundRect(-52, -86, 104, 36, 8); ctx.fill();
    ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#5a4020'; ctx.textAlign = 'center';
    ctx.fillText(b.name, 0, -70);
    ctx.font = '700 12px system-ui, sans-serif'; ctx.fillStyle = '#8a6a3a';
    ctx.fillText(`${b.coins}c${b.essence ? ` + ${b.essence}e` : ''} · ${b.era}`, 0, -56);
    ctx.globalAlpha = 1;
  } else if (b.id === 'rocket' && state.village.rocket.phase === 'orbit') {
    // In orbit: empty pad, gantry, and the lantern-star circling overhead.
    ctx.fillStyle = '#8a93a3'; ctx.beginPath(); ctx.ellipse(0, 10, 62, 18, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#6a7280'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(-52, 8); ctx.lineTo(-52, -190); ctx.moveTo(52, 8); ctx.lineTo(52, -190); ctx.stroke();
    const oa = time * 0.7;
    ctx.fillStyle = '#ffe9a8'; ctx.beginPath();
    ctx.arc(Math.cos(oa) * 120, -330 + Math.sin(oa) * 26, 7, 0, Math.PI * 2); ctx.fill();
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.globalAlpha *= labelFade('🛰 Star Rocket — in orbit', 0, -235);
    ctx.fillStyle = '#f3e5c3'; ctx.beginPath(); ctx.roundRect(-72, -248, 144, 26, 8); ctx.fill();
    ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#5a4020'; ctx.textAlign = 'center';
    ctx.fillText('🛰 Star Rocket — in orbit', 0, -230); ctx.globalAlpha = 1;
  } else if (drawSprite(ctx, { bakery: 'build-bakery', smithy: 'build-smithy', school: 'build-school', works: 'build-balloonworks', observatory2: 'build-annex', rocket: 'build-rocket' }[b.id], 0, 16 - (b.id === 'rocket' ? state.village.rocket.alt : 0), b.id === 'rocket' ? 300 : 196)) {
    const alt = b.id === 'rocket' ? state.village.rocket.alt : 0;
    if (b.id === 'rocket' && (state.village.rocket.phase === 'liftoff' || state.village.rocket.phase === 'countdown')) {
      const fl = 90 + Math.sin(time * 31) * 26;
      const fg = ctx.createLinearGradient(0, 10 - alt, 0, 10 - alt + fl);
      fg.addColorStop(0, 'rgba(255,240,190,0.95)'); fg.addColorStop(0.5, 'rgba(255,160,60,0.85)'); fg.addColorStop(1, 'rgba(255,90,40,0)');
      ctx.fillStyle = fg; ctx.beginPath();
      ctx.moveTo(-24, 6 - alt); ctx.lineTo(0, 10 - alt + fl); ctx.lineTo(24, 6 - alt); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#8a93a3'; ctx.beginPath(); ctx.ellipse(0, 10, 62, 18, 0, 0, Math.PI * 2); ctx.fill();
    }
    if (b.id === 'rocket' && state.village.rocket.phase === 'returning') {
      ctx.fillStyle = '#c84a3c'; ctx.beginPath();
      ctx.arc(0, -330 - alt, 74, Math.PI, 0); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(90,64,32,0.8)'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(-70, -330 - alt); ctx.lineTo(-14, -272 - alt);
      ctx.moveTo(70, -330 - alt); ctx.lineTo(14, -272 - alt); ctx.stroke();
    }
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.globalAlpha *= labelFade(b.name, 0, (b.id === 'rocket' ? -309 : -205) - alt);
    ctx.fillStyle = '#f3e5c3'; ctx.beginPath(); ctx.roundRect(-56, (b.id === 'rocket' ? -322 : -218) - alt, 112, 26, 8); ctx.fill();
    ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#5a4020'; ctx.textAlign = 'center';
    ctx.fillText(b.name, 0, (b.id === 'rocket' ? -304 : -200) - alt); ctx.globalAlpha = 1;
  } else if (b.id === 'rocket') {
    ctx.fillStyle = '#8a93a3'; ctx.beginPath(); ctx.ellipse(0, 10, 54, 16, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8ecf2'; ctx.beginPath(); ctx.roundRect(-20, -190, 40, 180, 18); ctx.fill();
    ctx.fillStyle = '#c84a3c'; ctx.beginPath(); ctx.moveTo(-20, -168); ctx.quadraticCurveTo(0, -238, 20, -168); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#3c7ea8'; ctx.beginPath(); ctx.arc(0, -140, 11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c84a3c';
    ctx.beginPath(); ctx.moveTo(-20, -60); ctx.lineTo(-46, -6); ctx.lineTo(-20, -6); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(20, -60); ctx.lineTo(46, -6); ctx.lineTo(20, -6); ctx.closePath(); ctx.fill();
    const fl = 16 + Math.sin(time * 9) * 5;
    ctx.fillStyle = 'rgba(255,180,80,0.85)';
    ctx.beginPath(); ctx.moveTo(-13, -8); ctx.lineTo(0, fl); ctx.lineTo(13, -8); ctx.closePath(); ctx.fill();
  } else {
    S.drawHouse(ctx, { x: 0, y: 0, w: 104, kind: b.id === 'smithy' ? 'red' : b.id === 'school' ? 'teal' : 'amber' }, time, true);
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.globalAlpha *= labelFade(b.name, 0, -115);
    ctx.fillStyle = '#f3e5c3'; ctx.beginPath(); ctx.roundRect(-56, -128, 112, 26, 8); ctx.fill();
    ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#5a4020'; ctx.textAlign = 'center';
    ctx.fillText(b.name, 0, -110); ctx.globalAlpha = 1;
  }
  ctx.restore();
}


// An Ember Watchtower: stone shaft, timber gallery, red banner, burning
// brazier and a lantern-bolt ballista. Scaffolded plot until raised.
function drawWatchTower(t, time, lit) {
  const built = state.village.watch;
  ctx.save(); ctx.translate(t.x, t.y);
  ctx.fillStyle = 'rgba(20,30,24,0.3)';
  ctx.beginPath(); ctx.ellipse(0, 10, 56, 16, 0, 0, Math.PI * 2); ctx.fill();
  if (!built) {
    ctx.fillStyle = 'rgba(160,130,90,0.35)';
    ctx.beginPath(); ctx.ellipse(0, 8, 52, 18, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(120,90,55,0.85)'; ctx.lineWidth = 3; ctx.setLineDash([8, 7]);
    ctx.beginPath(); ctx.ellipse(0, 8, 52, 18, 0, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(122,90,55,0.9)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-34, 4); ctx.lineTo(-26, -96); ctx.moveTo(34, 4); ctx.lineTo(26, -96);
    ctx.moveTo(-30, -48); ctx.lineTo(30, -48); ctx.moveTo(-27, -96); ctx.lineTo(27, -96);
    ctx.stroke();
    ctx.font = '800 12.5px system-ui, sans-serif';
    ctx.globalAlpha *= claimBoard('🏰 Watchtower plot', '', -118, 28);
    ctx.fillStyle = '#f3e5c3'; ctx.beginPath(); ctx.roundRect(-58, -132, 116, 28, 8); ctx.fill();
    ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#5a4020'; ctx.textAlign = 'center';
    ctx.fillText('🏰 Watchtower plot', 0, -114);
    ctx.globalAlpha = 1; ctx.restore(); return;
  }
  // Stone shaft with a warm lit window.
  const sg = ctx.createLinearGradient(-34, 0, 34, 0);
  sg.addColorStop(0, '#7d7466'); sg.addColorStop(0.5, '#a89a84'); sg.addColorStop(1, '#6f6455');
  ctx.fillStyle = sg;
  ctx.beginPath(); ctx.moveTo(-36, 8); ctx.lineTo(-27, -118); ctx.lineTo(27, -118); ctx.lineTo(36, 8); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(70,58,44,0.55)'; ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-33 + i * 2, -26 - i * 26); ctx.lineTo(33 - i * 2, -26 - i * 26); ctx.stroke(); }
  ctx.fillStyle = lit || state.siege.active ? '#ffd873' : '#4a4238';
  ctx.beginPath(); ctx.roundRect(-8, -96, 16, 24, 7); ctx.fill();
  ctx.fillStyle = '#5d3c20'; ctx.beginPath(); ctx.roundRect(-11, -34, 22, 42, 9); ctx.fill();
  // Timber gallery + crenellations.
  ctx.fillStyle = '#8a5f36'; ctx.fillRect(-44, -138, 88, 22);
  ctx.fillStyle = '#6e4a2c';
  for (let i = 0; i < 5; i++) ctx.fillRect(-44 + i * 19, -152, 12, 16);
  ctx.strokeStyle = '#5d3c20'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(-44, -116); ctx.lineTo(-30, -96); ctx.moveTo(44, -116); ctx.lineTo(30, -96); ctx.stroke();
  // Banner with the lantern sigil, waving.
  const wav = Math.sin(time * 3.2 + t.x) * 5;
  ctx.fillStyle = '#b84a3c';
  ctx.beginPath(); ctx.moveTo(0, -152); ctx.lineTo(34 + wav, -146); ctx.lineTo(30 + wav, -116); ctx.lineTo(0, -122); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffd873'; ctx.font = '800 15px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('✦', 15 + wav * 0.6, -130);
  // Brazier fire + glow, brightest on watch.
  const fl = 20 + Math.sin(time * 9 + t.y) * 6;
  ctx.fillStyle = '#3c4048'; ctx.beginPath(); ctx.ellipse(-30, -140, 13, 6, 0, 0, Math.PI); ctx.fill();
  ctx.fillStyle = 'rgba(255,150,60,0.95)';
  ctx.beginPath(); ctx.moveTo(-40, -142); ctx.quadraticCurveTo(-30, -142 - fl, -20, -142); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,220,130,0.95)';
  ctx.beginPath(); ctx.moveTo(-35, -142); ctx.quadraticCurveTo(-30, -140 - fl * 0.6, -25, -142); ctx.closePath(); ctx.fill();
  if (lit || state.siege.active) {
    const g = ctx.createRadialGradient(-30, -152, 4, -30, -152, 120);
    g.addColorStop(0, 'rgba(255,190,100,0.45)'); g.addColorStop(1, 'rgba(255,190,100,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(-30, -152, 120, 0, Math.PI * 2); ctx.fill();
  }
  const label = state.siege.active ? `🏰 ${t.name} — ON WATCH` : `🏰 ${t.name}`;
  ctx.font = '800 12px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 18;
  ctx.globalAlpha *= labelFade(label, 0, -180.5); // Quiet Labels
  ctx.fillStyle = 'rgba(16,24,20,0.68)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -192, lw, 23, 8); ctx.fill();
  ctx.fillStyle = '#ffd8a8'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -180); ctx.globalAlpha = 1;
  ctx.restore();
}
// The plaza watch bell: build the towers here, then ring for the Night Watch.
function drawWatchBell(time) {
  const built = state.village.watch;
  ctx.save(); ctx.translate(WATCH_BELL.x, WATCH_BELL.y);
  ctx.fillStyle = 'rgba(20,30,24,0.3)';
  ctx.beginPath(); ctx.ellipse(0, 8, 46, 14, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#5d3c20'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-34, 4); ctx.lineTo(-30, -86); ctx.moveTo(34, 4); ctx.lineTo(30, -86);
  ctx.moveTo(-40, -86); ctx.lineTo(40, -86); ctx.stroke();
  ctx.fillStyle = '#b84a3c';
  ctx.beginPath(); ctx.moveTo(-48, -86); ctx.lineTo(0, -118); ctx.lineTo(48, -86); ctx.closePath(); ctx.fill();
  const swing = state.siege.active ? Math.sin(time * 6) * 0.34 : Math.sin(time * 1.4) * 0.05;
  ctx.save(); ctx.translate(0, -86); ctx.rotate(swing);
  ctx.fillStyle = '#e8b84a';
  ctx.beginPath(); ctx.moveTo(-17, 34); ctx.quadraticCurveTo(-15, 2, 0, -2);
  ctx.quadraticCurveTo(15, 2, 17, 34); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#c9973c'; ctx.fillRect(-19, 32, 38, 7);
  ctx.fillStyle = '#8a6a2a'; ctx.beginPath(); ctx.arc(0, 44, 6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  const label = !built ? '🔔 WATCH BELL — raise towers'
    : state.siege.active ? `🔔 NIGHT WATCH ${Math.max(1, state.siege.wave)}/3 · ${siegeLeft()} left`
    : `🔔 WATCH BELL · held ${state.village.sieges} night${state.village.sieges === 1 ? '' : 's'}`;
  ctx.font = '800 12.5px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, -150); // Quiet Labels
  ctx.fillStyle = state.siege.active ? 'rgba(90,26,20,0.82)' : 'rgba(16,24,20,0.7)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -162, lw, 24, 8); ctx.fill();
  ctx.fillStyle = '#ffe9a8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -149); ctx.globalAlpha = 1;
  ctx.restore();
}
// The village hearthfire under attack: ring, flame and its health.
function drawHearthfire(time) {
  const hp = Math.max(0, state.village.hearthHp);
  ctx.save(); ctx.translate(HEARTHFIRE.x, HEARTHFIRE.y);
  ctx.strokeStyle = `rgba(255,${90 + Math.round(Math.sin(time * 6) * 40)},60,0.85)`;
  ctx.lineWidth = 4; ctx.setLineDash([14, 10]); ctx.lineDashOffset = -time * 40;
  ctx.beginPath(); ctx.ellipse(0, 6, 86, 30, 0, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
  const fl = 44 + Math.sin(time * 8) * 10;
  ctx.fillStyle = 'rgba(255,130,50,0.92)';
  ctx.beginPath(); ctx.moveTo(-22, 2); ctx.quadraticCurveTo(0, -fl, 22, 2); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,220,130,0.95)';
  ctx.beginPath(); ctx.moveTo(-12, 2); ctx.quadraticCurveTo(0, -fl * 0.62, 12, 2); ctx.closePath(); ctx.fill();
  const g = ctx.createRadialGradient(0, -24, 4, 0, -24, 150);
  g.addColorStop(0, 'rgba(255,170,80,0.5)'); g.addColorStop(1, 'rgba(255,170,80,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, -24, 150, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(16,24,20,0.78)';
  ctx.beginPath(); ctx.roundRect(-86, -118, 172, 30, 9); ctx.fill();
  ctx.fillStyle = '#ffe9a8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '900 15px system-ui, sans-serif';
  ctx.fillText(`🔥 HEARTHFIRE ♥${hp}/10`, 0, -102);
  ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(-72, -92, 144, 7);
  ctx.fillStyle = hp > 3 ? '#7ed957' : '#e84a5a'; ctx.fillRect(-72, -92, 144 * hp / 10, 7);
  ctx.restore();
}
// A dive buoy over the Sunken Lantern City: ring, flag, rising bubbles and
// the drowned silhouette glowing below the surface — relic gold, pearl pink.
function drawDiveSite(site, time) {
  const found = state.relics.includes(site.id);
  const bob = Math.sin(time * 2.1 + site.x * 0.01) * 3;
  ctx.save(); ctx.translate(site.x, site.y);
  // Drowned streets below: pillars and a dome in deep-water silhouette.
  ctx.fillStyle = 'rgba(18,52,74,0.5)';
  ctx.fillRect(-58, -6, 13, 44); ctx.fillRect(45, -6, 13, 44);
  ctx.beginPath(); ctx.ellipse(0, 2, 52, 30, 0, Math.PI, 0); ctx.fill();
  ctx.fillRect(-66, -14, 132, 10);
  const glow = ctx.createRadialGradient(0, 16, 2, 0, 16, 74);
  glow.addColorStop(0, found ? 'rgba(255,190,220,0.55)' : 'rgba(255,214,110,0.65)');
  glow.addColorStop(1, 'rgba(120,200,240,0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, 16, 74, 0, Math.PI * 2); ctx.fill();
  ctx.font = '26px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(found ? '🦪' : site.icon, 0, 18 + Math.sin(time * 2.6 + site.y) * 3);
  // Fish shadows circling the ruins.
  ctx.fillStyle = 'rgba(16,44,64,0.55)';
  for (let i = 0; i < 3; i++) {
    const a = time * 0.7 + i * 2.1 + site.x;
    const fx = Math.cos(a) * 86, fy = 26 + Math.sin(a) * 20;
    ctx.save(); ctx.translate(fx, fy); ctx.rotate(Math.cos(a) > 0 ? 0.25 : Math.PI - 0.25);
    ctx.beginPath(); ctx.ellipse(0, 0, 15, 5.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-14, 0); ctx.lineTo(-23, -6); ctx.lineTo(-23, 6); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  // Bubbles rising from the deep.
  ctx.strokeStyle = 'rgba(220,248,255,0.8)'; ctx.lineWidth = 1.6;
  for (let i = 0; i < 7; i++) {
    const cyc = (time * 0.32 + i * 0.143 + site.x * 0.001) % 1;
    ctx.globalAlpha = 1 - cyc;
    ctx.beginPath();
    ctx.arc(Math.sin(i * 7.3 + site.y) * 44 + Math.sin(time * 3 + i) * 4, 34 - cyc * 72, 2.4 + (i % 3) * 1.5, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // Buoy: striped ring, mast and site flag.
  ctx.strokeStyle = 'rgba(230,250,255,0.75)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(0, 8 + bob * 0.4, 52 + Math.sin(time * 2.4) * 5, 15, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#e8e2d4'; ctx.beginPath(); ctx.ellipse(0, bob, 30, 11, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#c84a3c';
  for (const bx of [-22, 0, 22]) { ctx.beginPath(); ctx.ellipse(bx, bob, 8, 10.5, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.strokeStyle = '#5d3c20'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, bob - 4); ctx.lineTo(0, bob - 58); ctx.stroke();
  ctx.fillStyle = site.color;
  ctx.beginPath(); ctx.moveTo(0, bob - 58);
  ctx.quadraticCurveTo(20, bob - 54 + Math.sin(time * 5 + site.x) * 3, 34, bob - 48);
  ctx.quadraticCurveTo(18, bob - 44, 0, bob - 42); ctx.closePath(); ctx.fill();
  ctx.font = '15px system-ui, sans-serif'; ctx.fillText('🤿', 0, bob - 66);
  const label = `🤿 ${site.name} · ${site.depth}m · ${found ? '🦪 pearl bed' : site.icon + ' relic'}`;
  ctx.font = '800 12.5px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, -92); // Quiet Labels
  ctx.fillStyle = 'rgba(10,36,54,0.78)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -104, lw, 24, 8); ctx.fill();
  ctx.fillStyle = '#c8f0ff'; ctx.fillText(label, 0, -91); ctx.globalAlpha = 1;
  ctx.restore();
}
// The guild bounty board: a roofed notice board plastered with contracts,
// rank banner overhead, gold glow when a claim is ready to collect.

// Grand Tour banners: start posts stand all year; while a race runs its
// gates rise as numbered banner arches — gold pillar on the next gate,
// green once cleared, faint ahead — readable across the whole vale.
function drawRacePost(r, time) {
  ctx.save(); ctx.translate(r.x, r.y);
  ctx.fillStyle = 'rgba(20,30,24,0.28)';
  ctx.beginPath(); ctx.ellipse(0, 8, 86, 14, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#6e4f30'; ctx.lineWidth = 8; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-64, 4); ctx.lineTo(-64, -118); ctx.moveTo(64, 4); ctx.lineTo(64, -118); ctx.stroke();
  ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(-76, -118); ctx.lineTo(76, -118); ctx.stroke();
  for (let i = 0; i < 8; i++) { // chequered start banner
    ctx.fillStyle = i % 2 ? '#2c2c34' : '#fff6e0';
    ctx.fillRect(-64 + i * 16, -118, 16, 15);
    ctx.fillStyle = i % 2 ? '#fff6e0' : '#2c2c34';
    ctx.fillRect(-64 + i * 16, -103, 16, 15);
  }
  const wave = Math.sin(time * 5 + r.x) * 4;
  ctx.fillStyle = r.color;
  ctx.beginPath(); ctx.moveTo(-64, -118); ctx.lineTo(-104, -104 + wave); ctx.lineTo(-64, -88); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(64, -118); ctx.lineTo(104, -104 - wave); ctx.lineTo(64, -88); ctx.closePath(); ctx.fill();
  const label = `${r.icon} ${r.name}`;
  ctx.font = '800 14px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 22;
  ctx.globalAlpha *= labelFade(label, 0, -143); // Quiet Labels
  ctx.fillStyle = 'rgba(16,24,20,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -156, lw, 26, 9); ctx.fill();
  ctx.fillStyle = '#ffe9a8'; ctx.textAlign = 'center';
  ctx.fillText(label, 0, -138); ctx.globalAlpha = 1;
  ctx.restore();
}
function drawRaceGate(r, g, i, time) {
  const prev = i === 0 ? [r.x, r.y] : r.gates[i - 1];
  const ang = Math.atan2(g[1] - prev[1], g[0] - prev[0]);
  const px = Math.cos(ang + Math.PI / 2), py = Math.sin(ang + Math.PI / 2);
  const done = i < state.race.gate, next = i === state.race.gate;
  const col = done ? '#7ad88a' : next ? '#ffd23c' : r.color;
  const lift = r.mode === 'sky' ? 150 : 0; // sky gates float with the balloon
  ctx.save(); ctx.translate(g[0], g[1] - lift);
  if (next) { // light pillar pulls the eye across regions
    const grad = ctx.createLinearGradient(0, -560, 0, 0);
    grad.addColorStop(0, 'rgba(255,210,60,0)');
    grad.addColorStop(1, 'rgba(255,210,60,0.4)');
    ctx.fillStyle = grad; ctx.fillRect(-17, -560, 34, 560);
  }
  ctx.fillStyle = 'rgba(20,30,24,0.25)';
  ctx.beginPath(); ctx.ellipse(0, lift + 8, 92, 14, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#6e4f30'; ctx.lineWidth = 8; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(px * 78, py * 78); ctx.lineTo(px * 78, py * 78 - 132);
  ctx.moveTo(-px * 78, -py * 78); ctx.lineTo(-px * 78, -py * 78 - 132);
  ctx.stroke();
  ctx.strokeStyle = col; ctx.lineWidth = next ? 9 : 6;
  ctx.beginPath();
  ctx.moveTo(px * 78, py * 78 - 132);
  ctx.quadraticCurveTo(0, -158 - (next ? Math.sin(time * 4) * 5 : 0), -px * 78, -py * 78 - 132);
  ctx.stroke();
  for (let k = -2; k <= 2; k++) { // pennant string
    const fx = px * k * 32, fy = py * k * 32 - 140 + Math.abs(k) * 5;
    ctx.fillStyle = k % 2 ? col : '#fff6e0';
    ctx.beginPath(); ctx.moveTo(fx - 11, fy); ctx.lineTo(fx + 11, fy);
    ctx.lineTo(fx, fy + 24 + Math.sin(time * 6 + k) * 3); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = done ? '#2e7f4a' : next ? '#e8a81c' : 'rgba(16,24,20,0.78)';
  ctx.beginPath(); ctx.arc(0, -176, next ? 24 : 19, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#fff6e0'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `900 ${next ? 24 : 19}px system-ui, sans-serif`;
  ctx.fillText(done ? '✓' : String(i + 1), 0, -175);
  ctx.restore();
}
function drawDelveGate(d, time, lit) {
  const active = state.delve.id === d.id;
  const cleared = (state.delvesDone[d.id] || 0) > 0;
  ctx.save(); ctx.translate(d.x, d.y);
  // Arena ring: the ground the dark defends, dashed in the ruin colour.
  ctx.strokeStyle = active ? 'rgba(255,90,90,0.55)' : d.color + '55';
  ctx.lineWidth = 4; ctx.setLineDash([16, 14]); ctx.lineDashOffset = -time * 30;
  ctx.beginPath(); ctx.ellipse(0, 26, 430, 344, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(20,30,24,0.3)';
  ctx.beginPath(); ctx.ellipse(0, 10, 128, 20, 0, 0, Math.PI * 2); ctx.fill();
  // Broken stone pillars and lintel, older than the tower.
  for (const sx of [-82, 82]) {
    ctx.fillStyle = '#8d8578'; ctx.fillRect(sx - 17, -168, 34, 168);
    ctx.fillStyle = '#a39a89'; ctx.fillRect(sx - 17, -168, 12, 168);
    ctx.fillStyle = '#6e675c';
    for (let i = 0; i < 4; i++) ctx.fillRect(sx - 17, -132 + i * 36, 34, 5);
    ctx.fillStyle = '#7c7568'; ctx.fillRect(sx - 23, -186, 46, 20);
  }
  ctx.fillStyle = '#948c7d'; ctx.fillRect(-112, -212, 224, 30);
  ctx.fillStyle = '#a89f8e'; ctx.fillRect(-112, -212, 224, 10);
  ctx.fillStyle = '#6e675c'; ctx.fillRect(-30, -212, 7, 30); ctx.fillRect(44, -212, 7, 30);
  // The dark mouth: black arch breathing ruin-coloured mist.
  const breathe = 0.5 + Math.sin(time * 2.2 + d.x) * 0.16;
  const grad = ctx.createRadialGradient(0, -78, 8, 0, -78, 96);
  grad.addColorStop(0, active ? 'rgba(40,8,24,0.96)' : 'rgba(14,16,30,0.94)');
  grad.addColorStop(0.72, d.color + '66');
  grad.addColorStop(1, d.color + '00');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.ellipse(0, -82, 80 + breathe * 10, 104, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = d.color; ctx.globalAlpha = 0.55 + breathe * 0.4; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(0, -82, 58, 82, 0, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(0, -82, 40, 60, 0, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillStyle = d.color; ctx.font = '900 17px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText('✦ ᚱ ᚢ ᚾ ✦', 0, -190);
  if (active) { // light pillar: the whole vale sees the delve wake
    const pg = ctx.createLinearGradient(0, -620, 0, -180);
    pg.addColorStop(0, 'rgba(255,90,90,0)'); pg.addColorStop(1, 'rgba(255,90,90,0.4)');
    ctx.fillStyle = pg; ctx.fillRect(-20, -620, 40, 440);
  }
  // Braziers: cold stone until cleared, then a gold lantern burns forever.
  for (const sx of [-128, 128]) {
    ctx.fillStyle = '#5d564c'; ctx.fillRect(sx - 6, -52, 12, 52);
    ctx.beginPath(); ctx.ellipse(sx, -56, 20, 8, 0, 0, Math.PI * 2); ctx.fill();
    if (cleared || active || lit) {
      const fl = Math.sin(time * 11 + sx) * 3;
      ctx.fillStyle = cleared ? '#ffd23c' : d.color;
      ctx.beginPath(); ctx.ellipse(sx + fl * 0.4, -72, 9, 16 + fl, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,246,220,0.9)';
      ctx.beginPath(); ctx.ellipse(sx, -68, 4, 8, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Rubble at the threshold.
  ctx.fillStyle = '#8d8578';
  for (const [rx, ry, rs] of [[-58, 6, 15], [52, 10, 12], [-24, 14, 9], [88, 4, 10]]) {
    ctx.beginPath(); ctx.ellipse(rx, ry, rs, rs * 0.55, 0.4, 0, Math.PI * 2); ctx.fill();
  }
  const label = `${d.icon} ${d.name}${cleared ? ' ✓×' + state.delvesDone[d.id] : ''}${active ? ' · WAVE ' + Math.max(1, state.delve.wave) + '/3' : ''}`;
  ctx.font = '800 15px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 24;
  ctx.globalAlpha *= labelFade(label, 0, -242); // Quiet Labels
  ctx.fillStyle = active ? 'rgba(80,16,28,0.85)' : 'rgba(16,24,20,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -256, lw, 28, 9); ctx.fill();
  ctx.fillStyle = cleared ? '#ffd873' : '#fff6e0'; ctx.textAlign = 'center';
  ctx.fillText(label, 0, -237); ctx.globalAlpha = 1;
  ctx.restore();
}
function drawMarket(m, time, lit) {
  const sells = goodById(m.sells), wants = goodById(m.wants);
  const g = GOODS[state.market.idx % GOODS.length];
  const near = dist(state.player.x, state.player.y, m.x, m.y) < 260;
  ctx.save(); ctx.translate(m.x, m.y);
  // Trading rug in the market colour, crates of the home good stacked up.
  ctx.fillStyle = m.color + '44';
  ctx.beginPath(); ctx.ellipse(0, 16, 128, 34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = m.color; ctx.lineWidth = 3; ctx.setLineDash([10, 8]);
  ctx.lineDashOffset = -time * 18;
  ctx.beginPath(); ctx.ellipse(0, 16, 128, 34, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  S.drawMarketStall(ctx, 0, 0, m.color, time);
  for (const [cx, cy, s] of [[-96, 8, 34], [-96, -24, 30], [96, 10, 34], [128, 16, 26]]) {
    ctx.fillStyle = '#8a6a44'; ctx.fillRect(cx - s / 2, cy - s, s, s);
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 3; ctx.strokeRect(cx - s / 2, cy - s, s, s);
    ctx.beginPath(); ctx.moveTo(cx - s / 2, cy - s); ctx.lineTo(cx + s / 2, cy);
    ctx.moveTo(cx + s / 2, cy - s); ctx.lineTo(cx - s / 2, cy); ctx.stroke();
  }
  ctx.font = '26px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(sells.icon, -96, -52 + Math.sin(time * 2.4 + m.x) * 3);
  ctx.fillText(wants.icon, 96, -40 + Math.cos(time * 2.1 + m.y) * 3);
  // Coin sparkles over the stall; a lantern after dark.
  for (let i = 0; i < 5; i++) {
    const a = time * 1.6 + i * 1.26;
    ctx.fillStyle = 'rgba(255,210,60,0.9)';
    ctx.beginPath(); ctx.arc(Math.cos(a) * 62, -118 + Math.sin(a * 2) * 9, 4.5, 0, Math.PI * 2); ctx.fill();
  }
  if (lit) {
    const glow = ctx.createRadialGradient(0, -90, 6, 0, -90, 150);
    glow.addColorStop(0, 'rgba(255,205,100,0.4)'); glow.addColorStop(1, 'rgba(255,205,100,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, -90, 150, 0, Math.PI * 2); ctx.fill();
  }
  // Price board: today's selected good, readable before you press E.
  if (near) {
    const board = `${g.icon} ${g.name} @ ${marketPrice(m, g)}c · held ${state.market.cargo[g.id] || 0} · Q cycle`;
    ctx.font = '800 15px system-ui, sans-serif';
    const bw = ctx.measureText(board).width + 26;
    ctx.globalAlpha *= labelFade(board, 0, -181); // census board claims its rect too
    ctx.fillStyle = 'rgba(58,38,18,0.92)';
    ctx.beginPath(); ctx.roundRect(-bw / 2, -196, bw, 30, 8); ctx.fill();
    ctx.strokeStyle = '#ffd23c'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#ffe9a8'; ctx.fillText(board, 0, -180);
  }
  const label = `⚖ ${m.name} · ${sells.icon}→${wants.icon}`;
  ctx.font = '800 15px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 24;
  ctx.globalAlpha *= labelFade(label, 0, -224); // Quiet Labels
  ctx.fillStyle = 'rgba(16,24,20,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -238, lw, 28, 9); ctx.fill();
  ctx.fillStyle = '#ffe9a8'; ctx.fillText(label, 0, -223); ctx.globalAlpha = 1;
  ctx.restore();
}


function drawFamilyHearth(f, time, lit) {
  const gen = lineageGen(f), near = dist(state.player.x, state.player.y, f.x, f.y) < 280;
  ctx.save(); ctx.translate(f.x, f.y);
  // Hearth rug in the family colour, dashed ring breathing slowly.
  ctx.fillStyle = f.color + '3d';
  ctx.beginPath(); ctx.ellipse(0, 18, 132, 36, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = f.color; ctx.lineWidth = 3; ctx.setLineDash([10, 8]);
  ctx.lineDashOffset = time * 14;
  ctx.beginPath(); ctx.ellipse(0, 18, 132, 36, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  if (lit || gen >= 3) {
    const glow = ctx.createRadialGradient(0, -70, 6, 0, -70, 170);
    glow.addColorStop(0, 'rgba(255,205,100,0.38)'); glow.addColorStop(1, 'rgba(255,205,100,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, -70, 170, 0, Math.PI * 2); ctx.fill();
  }
  // Two poles and the lantern string: one lit lantern per generation,
  // the unborn generations waiting dim beside them.
  ctx.strokeStyle = '#5d3c20'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-104, 10); ctx.lineTo(-104, -152); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(104, 10); ctx.lineTo(104, -152); ctx.stroke();
  ctx.strokeStyle = 'rgba(70,48,28,0.85)'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(-104, -152);
  ctx.quadraticCurveTo(0, -112, 104, -152); ctx.stroke();
  for (let i = 0; i < 5; i++) {
    const t = (i + 0.5) / 5, lx = -104 + 208 * t;
    const ly = -152 + 40 * 2 * t * (1 - t) + 14 + Math.sin(time * 2 + i * 1.7 + f.x) * 2.5;
    const on = i < gen;
    ctx.strokeStyle = 'rgba(70,48,28,0.8)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(lx, ly - 14); ctx.lineTo(lx, ly - 8); ctx.stroke();
    ctx.fillStyle = on ? '#ffd873' : 'rgba(240,230,210,0.5)';
    ctx.beginPath(); ctx.ellipse(lx, ly, 10, 13, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = on ? '#e8a81c' : 'rgba(120,100,70,0.7)'; ctx.lineWidth = 2; ctx.stroke();
    if (on) { ctx.fillStyle = '#fff6e0'; ctx.beginPath(); ctx.ellipse(lx, ly, 4, 6, 0, 0, Math.PI * 2); ctx.fill(); }
  }
  // Family banner on the tall pole, cloth waving in the vale wind.
  const wave = Math.sin(time * 3 + f.y) * 6;
  ctx.fillStyle = f.color;
  ctx.beginPath(); ctx.moveTo(-104, -152);
  ctx.quadraticCurveTo(-72, -146 + wave, -44, -138 + wave * 1.4);
  ctx.lineTo(-44, -104 + wave * 1.4);
  ctx.quadraticCurveTo(-72, -112 + wave, -104, -116);
  ctx.closePath(); ctx.fill();
  ctx.font = '22px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(f.icon, -74, -128 + wave);
  // Stone hearth with a living fire at the family's heart.
  ctx.fillStyle = '#8d8578';
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2;
    ctx.beginPath(); ctx.ellipse(Math.cos(a) * 40, 8 + Math.sin(a) * 13, 12, 8, a, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = '#5d3c20'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(-20, 10); ctx.lineTo(20, 4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(20, 10); ctx.lineTo(-20, 4); ctx.stroke();
  const fl = Math.sin(time * 9 + f.x) * 4;
  ctx.fillStyle = '#e8843c';
  ctx.beginPath(); ctx.ellipse(0, -16 - fl * 0.4, 15, 26 + fl, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffd23c';
  ctx.beginPath(); ctx.ellipse(0, -12, 8, 16 + fl * 0.7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,246,220,0.95)';
  ctx.beginPath(); ctx.ellipse(0, -7, 3.6, 8, 0, 0, Math.PI * 2); ctx.fill();
  // The generations themselves, elder to child, standing at the fire.
  for (let i = 0; i < gen; i++) {
    const gx = (i - (gen - 1) / 2) * 44 + (i % 2 ? 8 : -8);
    const gy = 44 + (i % 2) * 14, gs = 0.55 + i * 0.13;
    const bob = Math.sin(time * 1.9 + i * 2.1 + f.x) * 1.6;
    ctx.fillStyle = 'rgba(20,30,24,0.28)';
    ctx.beginPath(); ctx.ellipse(gx, gy + 3, 15 * gs, 5 * gs, 0, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.translate(gx, gy - bob); ctx.scale(gs, gs);
    ctx.fillStyle = f.color;
    ctx.beginPath(); ctx.moveTo(-12, -52); ctx.quadraticCurveTo(-17, -26, -14, -10);
    ctx.lineTo(14, -10); ctx.quadraticCurveTo(17, -26, 11, -52); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.fillRect(-12, -38, 24, 5);
    ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.arc(0, -62, 11.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = i === 0 ? '#d8d8d8' : '#4a341e';
    ctx.beginPath(); ctx.arc(0, -66, 12.5, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
    ctx.restore();
  }
  // Census board when close: what the next generation costs and pays.
  if (near) {
    const c = lineageCost(f);
    const board = c
      ? `🏮 Gen ${ROMAN[gen]} → ${ROMAN[c.next]}: ${costText(c.cost, c.coins)}${c.essence ? ` + ${c.essence} essence` : ''} · dividend ${lineageDividend(f) || 'starts'}/45s`
      : `🏮 Five generations deep · dividend ${lineageDividend(f)}/45s · lineages ${lineageTotal()}/30`;
    ctx.font = '800 15px system-ui, sans-serif';
    const bw = ctx.measureText(board).width + 26;
    ctx.globalAlpha *= labelFade(board, 0, -201); // census board claims its rect too
    ctx.fillStyle = 'rgba(58,38,18,0.92)';
    ctx.beginPath(); ctx.roundRect(-bw / 2, -216, bw, 30, 8); ctx.fill();
    ctx.strokeStyle = f.color; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#ffe9a8'; ctx.fillText(board, 0, -200); ctx.globalAlpha = 1;
  }
  const label = `🏮 ${f.name} · Gen ${ROMAN[gen]}`;
  ctx.font = '800 15px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 24;
  ctx.globalAlpha *= labelFade(label, 0, -244); // Quiet Labels
  ctx.fillStyle = 'rgba(16,24,20,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -258, lw, 28, 9); ctx.fill();
  ctx.fillStyle = '#ffe9a8'; ctx.fillText(label, 0, -243); ctx.globalAlpha = 1;
  ctx.restore();
}


// Sea routes: every launched hull's lake ellipse dashed in her colour,
// dashes running the way she sails — the water road made visible.
function drawSeaRoutes(time) {
  for (const sh of SHIPS) {
    if (!shipBuilt(sh)) continue;
    ctx.strokeStyle = sh.color + (shipAway(sh) ? 'aa' : '44');
    ctx.lineWidth = 3; ctx.setLineDash([16, 22]); ctx.lineDashOffset = -time * 60;
    ctx.beginPath(); ctx.ellipse(3791, 2686, 500, 320, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawFestival(f, time, lit) {
  const today = todayFestival().id === f.id, F = state.festival;
  const crowd = today ? 8 + state.village.outposts.length * 3 + Math.floor(state.festival.morale / 20) : 0;
  ctx.save(); ctx.translate(f.x, f.y);
  // Ground cloth and long shadow: the festival owns its meadow today.
  ctx.fillStyle = 'rgba(20,30,24,0.26)';
  ctx.beginPath(); ctx.ellipse(14, 66, 196, 30, 0, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = today ? 0.30 : 0.14; ctx.fillStyle = f.color;
  ctx.beginPath(); ctx.ellipse(0, 34, 190, 82, 0, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  // Four corner poles; today they carry bunting and lantern strings.
  const poles = [[-170, -64], [170, -64], [-170, 92], [170, 92]];
  ctx.strokeStyle = '#5d4226'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  for (const [px, py] of poles) { ctx.beginPath(); ctx.moveTo(px, py + 30); ctx.lineTo(px, py - 86); ctx.stroke(); }
  if (today) {
    const cols = [f.color, '#ffd23c', '#ff9db0', '#7ad88a', '#7ec8e8'];
    const spans = [[poles[0], poles[1]], [poles[2], poles[3]], [poles[0], poles[2]], [poles[1], poles[3]]];
    for (const [[ax, ay], [bx, by]] of spans) {
      ctx.strokeStyle = 'rgba(60,44,30,0.75)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(ax, ay - 86);
      ctx.quadraticCurveTo((ax + bx) / 2, (ay + by) / 2 - 52, bx, by - 86); ctx.stroke();
      for (let i = 1; i < 9; i++) {
        const t = i / 9, sway = Math.sin(time * 2.6 + i * 1.7 + f.x) * 3;
        const bx2 = (1 - t) ** 2 * ax + 2 * (1 - t) * t * (ax + bx) / 2 + t * t * bx;
        const by2 = (1 - t) ** 2 * (ay - 86) + 2 * (1 - t) * t * ((ay + by) / 2 - 52) + t * t * (by - 86);
        ctx.fillStyle = cols[i % cols.length];
        ctx.beginPath(); ctx.moveTo(bx2 - 8, by2); ctx.lineTo(bx2 + 8, by2); ctx.lineTo(bx2 + sway, by2 + 17); ctx.closePath(); ctx.fill();
        if (i % 2 === 0) { // lantern on the string, glowing after dark
          if (lit) {
            const g = ctx.createRadialGradient(bx2, by2 + 12, 2, bx2, by2 + 12, 34);
            g.addColorStop(0, 'rgba(255,216,115,0.8)'); g.addColorStop(1, 'rgba(255,216,115,0)');
            ctx.fillStyle = g; ctx.beginPath(); ctx.arc(bx2, by2 + 12, 34, 0, Math.PI * 2); ctx.fill();
          }
          ctx.fillStyle = lit ? '#ffd873' : cols[(i + 2) % cols.length];
          ctx.beginPath(); ctx.ellipse(bx2, by2 + 12, 6, 8, 0, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    // Two market stalls and the stage, dressed in the region's colour.
    for (const sx of [-118, 118]) {
      ctx.fillStyle = '#f2e3c2'; ctx.fillRect(sx - 42, -6, 84, 44);
      ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 3; ctx.strokeRect(sx - 42, -6, 84, 44);
      ctx.fillStyle = f.color;
      ctx.beginPath(); ctx.moveTo(sx - 52, -4); ctx.lineTo(sx, -40); ctx.lineTo(sx + 52, -4); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      for (let i = -2; i <= 2; i++) ctx.fillRect(sx + i * 19 - 4, -22 + Math.abs(i) * 4, 8, 16);
    }
    ctx.fillStyle = '#8a6a44'; ctx.fillRect(-64, 6, 128, 16);
    ctx.fillStyle = '#a87f52'; ctx.fillRect(-64, 6, 128, 5);
    // The crowd dances: bobbing figures, more of them as morale rises.
    const cloaks = ['#b04a6e', '#3f9e6e', '#2e5f7a', '#c97b3c', '#8a4f9e', '#c94f4f', '#175f59'];
    for (let i = 0; i < crowd; i++) {
      const a = i * 2.39996, r = 52 + (i % 4) * 30;
      const cx = Math.cos(a) * r * 1.35, cy = 34 + Math.sin(a) * r * 0.55;
      const bob = Math.abs(Math.sin(time * 3.4 + i * 1.93)) * 9;
      ctx.fillStyle = 'rgba(20,30,24,0.25)';
      ctx.beginPath(); ctx.ellipse(cx, cy + 4, 13, 4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = cloaks[i % cloaks.length];
      ctx.beginPath(); ctx.moveTo(cx - 14, cy); ctx.quadraticCurveTo(cx, cy - 46 - bob, cx + 14, cy); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f2c99a'; ctx.beginPath(); ctx.arc(cx, cy - 46 - bob, 9, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = cloaks[i % cloaks.length]; ctx.lineWidth = 4;
      const arm = Math.sin(time * 3.4 + i * 1.93) * 8;
      ctx.beginPath(); ctx.moveTo(cx - 7, cy - 26 - bob); ctx.lineTo(cx - 21, cy - 44 - bob + arm); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + 7, cy - 26 - bob); ctx.lineTo(cx + 21, cy - 44 - bob - arm); ctx.stroke();
    }
  }
  // The five festival lanterns on their ring: gold once lit today.
  festivalLanterns(f).forEach((l, i) => {
    const lx = l.x - f.x, ly = l.y - f.y;
    const on = today && F.litDay === state.day && F.lit.includes(i);
    ctx.strokeStyle = '#5d4226'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(lx, ly + 16); ctx.lineTo(lx, ly - 30); ctx.stroke();
    if (on || (today && lit)) {
      const g = ctx.createRadialGradient(lx, ly - 40, 2, lx, ly - 40, on ? 62 : 36);
      g.addColorStop(0, on ? 'rgba(255,216,115,0.9)' : 'rgba(255,216,115,0.45)');
      g.addColorStop(1, 'rgba(255,216,115,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(lx, ly - 40, on ? 62 : 36, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = on ? '#ffd23c' : today ? f.color : 'rgba(150,140,125,0.8)';
    ctx.beginPath(); ctx.ellipse(lx, ly - 40, 10, 13, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(90,64,32,0.8)'; ctx.lineWidth = 1.6; ctx.stroke();
  });
  // Sign board: name, and whether the vale gathers here today.
  const near = dist(state.player.x, state.player.y, f.x, f.y) < 560;
  if (today || near) {
    const label = today
      ? `🎪 ${f.name.toUpperCase()} · lanterns ${festivalLitCount()}/5 · morale ${Math.round(F.morale)}`
      : `${f.icon} ${f.name} — not today`;
    ctx.font = '800 14px system-ui, sans-serif';
    const lw = ctx.measureText(label).width + 26;
  ctx.globalAlpha *= labelFade(label, 0, -181); // Quiet Labels
    ctx.fillStyle = today ? 'rgba(90,40,60,0.82)' : 'rgba(16,24,20,0.66)';
    ctx.beginPath(); ctx.roundRect(-lw / 2, -196, lw, 30, 9); ctx.fill();
    ctx.fillStyle = today ? '#ffd9ec' : '#d8e2d8'; ctx.textAlign = 'center';
    ctx.fillText(label, 0, -176); ctx.globalAlpha = 1;
  }
  ctx.restore();
}
function drawPostOffice(office, time, lit) {
  const P = state.post;
  const isDest = P.carrying && P.carrying.to === office.id;
  const stamped = P.stamps.includes(office.id);
  ctx.save(); ctx.translate(office.x, office.y);
  // Long shadow and swept yard: the post house owns its corner.
  ctx.fillStyle = 'rgba(20,30,24,0.28)';
  ctx.beginPath(); ctx.ellipse(26, 18, 104, 20, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(233,217,174,0.5)';
  ctx.beginPath(); ctx.ellipse(0, 16, 96, 30, 0, 0, Math.PI * 2); ctx.fill();
  if (isDest) { // the waiting office throws a gold shaft: bring it home
    const g = ctx.createLinearGradient(0, -330, 0, 0);
    g.addColorStop(0, 'rgba(255,210,60,0)'); g.addColorStop(1, 'rgba(255,210,60,0.4)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(-16, 0); ctx.lineTo(16, 0); ctx.lineTo(52, -330); ctx.lineTo(-52, -330); ctx.closePath(); ctx.fill();
  }
  // Counter house: cream walls, region-colour roof, warm window.
  ctx.fillStyle = '#f6ead0'; ctx.fillRect(-56, -72, 112, 80);
  ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 3; ctx.strokeRect(-56, -72, 112, 80);
  ctx.fillStyle = office.color;
  ctx.beginPath(); ctx.moveTo(-68, -70); ctx.lineTo(0, -118); ctx.lineTo(68, -70); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(70,44,20,0.7)'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = lit ? '#ffd873' : '#a8d8e8'; ctx.fillRect(-44, -54, 28, 28);
  ctx.strokeStyle = '#6e4a2c'; ctx.strokeRect(-44, -54, 28, 28);
  ctx.fillStyle = '#5d3c20'; ctx.fillRect(16, -50, 28, 58);
  // Envelope sign over the door, stamp corner in the region colour.
  ctx.save(); ctx.translate(30, -66); ctx.rotate(Math.sin(time * 1.6 + office.x) * 0.05);
  ctx.fillStyle = '#fffaf0'; ctx.fillRect(-19, -12, 38, 24);
  ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 2; ctx.strokeRect(-19, -12, 38, 24);
  ctx.beginPath(); ctx.moveTo(-19, -12); ctx.lineTo(0, 3); ctx.lineTo(19, -12); ctx.stroke();
  ctx.fillStyle = office.color; ctx.fillRect(9, -10, 8, 9);
  ctx.restore();
  // Pigeon loft tower: stacked holes, perched birds bobbing.
  ctx.fillStyle = '#e8d5ae'; ctx.fillRect(-92, -128, 34, 136);
  ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 3; ctx.strokeRect(-92, -128, 34, 136);
  ctx.fillStyle = office.color;
  ctx.beginPath(); ctx.moveTo(-100, -126); ctx.lineTo(-75, -162); ctx.lineTo(-50, -126); ctx.closePath(); ctx.fill();
  for (let r = 0; r < 4; r++) for (let c = 0; c < 2; c++) {
    const hx = -84 + c * 17, hy = -112 + r * 30;
    ctx.fillStyle = '#4a341e';
    ctx.beginPath(); ctx.arc(hx, hy, 6, 0, Math.PI * 2); ctx.fill();
    if ((r * 2 + c + Math.floor(office.x / 100)) % 3 !== 0) {
      const bob = Math.sin(time * 3.2 + r * 2.1 + c * 1.3 + office.y) * 1.8;
      ctx.fillStyle = '#eef2f4';
      ctx.beginPath(); ctx.ellipse(hx, hy + 3 + bob, 7, 5.4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#8a9aa8';
      ctx.beginPath(); ctx.arc(hx + 6, hy - 1 + bob, 3.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e8a13c';
      ctx.beginPath(); ctx.moveTo(hx + 9, hy - 1 + bob); ctx.lineTo(hx + 13, hy + 0.5 + bob); ctx.lineTo(hx + 9, hy + 2 + bob); ctx.closePath(); ctx.fill();
    }
  }
  // Red post box by the path, flag snapping in the region colour.
  ctx.fillStyle = '#c9403c'; ctx.fillRect(66, -34, 22, 42);
  ctx.strokeStyle = '#7a2422'; ctx.lineWidth = 2.5; ctx.strokeRect(66, -34, 22, 42);
  ctx.fillStyle = '#5d1a18'; ctx.fillRect(70, -28, 14, 4);
  ctx.strokeStyle = '#5d4226'; ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.moveTo(77, -34); ctx.lineTo(77, -86); ctx.stroke();
  ctx.fillStyle = office.color;
  const wave = Math.sin(time * 4 + office.x) * 3;
  ctx.beginPath(); ctx.moveTo(77, -86); ctx.lineTo(103, -79 + wave); ctx.lineTo(77, -70); ctx.closePath(); ctx.fill();
  if (lit) {
    const g = ctx.createRadialGradient(0, -96, 3, 0, -96, 96);
    g.addColorStop(0, 'rgba(255,205,110,0.55)'); g.addColorStop(1, 'rgba(255,205,110,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, -96, 96, 0, Math.PI * 2); ctx.fill();
  }
  // Sign board: name, stamp state, and the letter if it waits here.
  const near = dist(state.player.x, state.player.y, office.x, office.y) < 620;
  if (near || isDest) {
    const label = isDest ? `📮 ${office.name.toUpperCase()} · LETTER WAITING HERE`
      : `📮 ${office.name} · stamp ${stamped ? '✓ ' + office.stamp : office.stamp + ' · not yet'}`;
    ctx.font = '800 14px system-ui, sans-serif';
    const lw = ctx.measureText(label).width + 26;
  ctx.globalAlpha *= labelFade(label, 0, -181); // Quiet Labels
    ctx.fillStyle = isDest ? 'rgba(90,64,10,0.88)' : 'rgba(16,24,20,0.7)';
    ctx.beginPath(); ctx.roundRect(-lw / 2, -196, lw, 30, 9); ctx.fill();
    ctx.fillStyle = isDest ? '#ffd23c' : '#ffe9a8'; ctx.textAlign = 'center';
    ctx.fillText(label, 0, -176); ctx.globalAlpha = 1;
  }
  ctx.restore();
}
function drawPigeon(b, time) {
  const pos = pigeonPos(b);
  ctx.save(); ctx.translate(pos.x, pos.y); ctx.scale(pos.facing, 1);
  // Ground shadow far below sells the height.
  ctx.fillStyle = 'rgba(20,30,24,0.18)';
  ctx.beginPath(); ctx.ellipse(0, 196 + Math.sin(pos.t * Math.PI) * 90, 17, 5, 0, 0, Math.PI * 2); ctx.fill();
  const flap = Math.sin(time * 13 + b.phase) * 13;
  ctx.fillStyle = '#dfe7ec';
  ctx.beginPath(); ctx.moveTo(-2, -2); ctx.quadraticCurveTo(-16, -16 - flap, -27, -8 - flap);
  ctx.quadraticCurveTo(-13, 2, -2, 3); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f4f8fa';
  ctx.beginPath(); ctx.ellipse(0, 0, 17, 9, -0.12, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#b9c8d2';
  ctx.beginPath(); ctx.moveTo(-15, 1); ctx.lineTo(-27, -4); ctx.lineTo(-25, 5); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#8a9aa8';
  ctx.beginPath(); ctx.arc(15, -6, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#57c8c0'; ctx.beginPath(); ctx.arc(11, -2, 4.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e8a13c';
  ctx.beginPath(); ctx.moveTo(21, -6); ctx.lineTo(28, -4); ctx.lineTo(21, -2); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#1c2a30'; ctx.beginPath(); ctx.arc(17, -8, 1.7, 0, Math.PI * 2); ctx.fill();
  // The letter on its leg, sealed in the home office's colour.
  ctx.save(); ctx.translate(2, 11); ctx.rotate(0.16);
  ctx.fillStyle = '#fffaf0'; ctx.fillRect(-9, -6, 18, 12);
  ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 1.4; ctx.strokeRect(-9, -6, 18, 12);
  ctx.fillStyle = b.from.color; ctx.beginPath(); ctx.arc(0, 0, 3.2, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.restore();
}
function drawFleetOffice(time, lit) {
  const { x, y } = FLEET_OFFICE, sh = selectedShip();
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = 'rgba(20,30,24,0.30)';
  ctx.beginPath(); ctx.ellipse(10, 16, 86, 17, 0, 0, Math.PI * 2); ctx.fill();
  // Hut on the pier: teal roof, warm window, sign with the selected hull.
  ctx.fillStyle = '#f2e3c2'; ctx.fillRect(-52, -64, 104, 72);
  ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 3; ctx.strokeRect(-52, -64, 104, 72);
  ctx.fillStyle = '#2e7f7a';
  ctx.beginPath(); ctx.moveTo(-64, -62); ctx.lineTo(0, -104); ctx.lineTo(64, -62); ctx.closePath(); ctx.fill();
  ctx.fillStyle = lit ? '#ffd873' : '#7ec8e8'; ctx.fillRect(-38, -46, 26, 26);
  ctx.strokeStyle = '#6e4a2c'; ctx.strokeRect(-38, -46, 26, 26);
  ctx.fillStyle = '#5d3c20'; ctx.fillRect(14, -44, 26, 52);
  // Crane arm over the water, hook swaying with a crate.
  ctx.strokeStyle = '#5d4226'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(58, 8); ctx.lineTo(58, -118); ctx.lineTo(132, -104); ctx.stroke();
  const sway = Math.sin(time * 1.3) * 6;
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(124, -104); ctx.lineTo(124 + sway, -58); ctx.stroke();
  ctx.fillStyle = '#b08a54'; ctx.fillRect(108 + sway, -58, 32, 28);
  ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 3; ctx.strokeRect(108 + sway, -58, 32, 28);
  // Sign board: anchor, fleet count, selected hull.
  ctx.fillStyle = 'rgba(16,24,20,0.78)';
  ctx.beginPath(); ctx.roundRect(-96, -158, 192, 34, 9); ctx.fill();
  ctx.fillStyle = '#ffe9a8'; ctx.textAlign = 'center'; ctx.font = '800 15px system-ui, sans-serif';
  ctx.fillText(`⚓ FLEET OFFICE ${state.fleet.built.length}/5 · ${sh.icon} ${sh.name}`, 0, -136);
  if (state.fleet.ready.length) {
    const pulse = 0.6 + Math.sin(time * 5) * 0.4;
    ctx.globalAlpha = pulse; ctx.fillStyle = '#ffd23c';
    ctx.font = '900 16px system-ui, sans-serif';
    ctx.fillText('🎉 CARGO READY — E to unload', 0, -172);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}
function drawShip(sh, sp, time, lit) {
  const built = shipBuilt(sh), bob = Math.sin(time * 1.6 + sh.phase * 3) * 4;
  ctx.save(); ctx.translate(sp.x, sp.y + bob); ctx.scale(sp.facing * sh.scale, sh.scale);
  ctx.fillStyle = 'rgba(20,60,80,0.28)';
  ctx.beginPath(); ctx.ellipse(8, 30, 104, 17, 0, 0, Math.PI * 2); ctx.fill();
  if (sp.sailing) { // wake astern, widening V of foam
    ctx.strokeStyle = 'rgba(220,245,255,0.55)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    for (const sgn of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(-88, 22);
      ctx.quadraticCurveTo(-150, 30 + sgn * 20, -210, 36 + sgn * 42); ctx.stroke();
    }
  }
  if (!built) {
    // A keel on the slipway: ribs and scaffolding, ghost sail above.
    ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-84, 16); ctx.quadraticCurveTo(0, 40, 84, 16); ctx.stroke();
    ctx.lineWidth = 4;
    for (const rx of [-60, -30, 0, 30, 60]) {
      ctx.beginPath(); ctx.moveTo(rx, 22 - Math.abs(rx) * 0.12);
      ctx.quadraticCurveTo(rx * 1.08, -34, rx * 0.82, -62 + Math.abs(rx) * 0.3); ctx.stroke();
    }
    ctx.globalAlpha = 0.32 + Math.sin(time * 2.2 + sh.phase) * 0.1;
    ctx.font = '58px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(sh.icon, 0, -104);
    ctx.globalAlpha = 1;
  } else {
    // Hull with a painted stripe, deck cargo, masts and full sails.
    ctx.fillStyle = '#6e4a2c';
    ctx.beginPath(); ctx.moveTo(-96, -8); ctx.lineTo(104, -14); ctx.lineTo(76, 26); ctx.lineTo(-66, 26); ctx.closePath(); ctx.fill();
    ctx.fillStyle = sh.color; ctx.fillRect(-92, -16, 192, 11);
    ctx.fillStyle = '#f2e3c2'; ctx.fillRect(-80, -26, 160, 11);
    for (const [cx, cy] of [[-58, -44], [-30, -44], [38, -44]]) {
      ctx.fillStyle = '#b08a54'; ctx.fillRect(cx, cy, 24, 20);
      ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 2.5; ctx.strokeRect(cx, cy, 24, 20);
    }
    const masts = sh.scale > 1.3 ? [-52, 0, 52] : sh.scale > 1.05 ? [-36, 34] : [0];
    for (const mx of masts) {
      ctx.strokeStyle = '#5d3c20'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(mx, -22); ctx.lineTo(mx, -148); ctx.stroke();
      const flap = Math.sin(time * 2.4 + sh.phase + mx) * 7;
      ctx.fillStyle = '#fdf6e0';
      ctx.beginPath(); ctx.moveTo(mx + 4, -144);
      ctx.quadraticCurveTo(mx + 62 + flap, -104, mx + 5, -58); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(160,140,100,0.7)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = sh.color;
      ctx.beginPath(); ctx.moveTo(mx + 4, -96);
      ctx.quadraticCurveTo(mx + 44 + flap * 0.7, -76, mx + 5, -52); ctx.closePath(); ctx.fill();
      ctx.fillStyle = sh.color; // pennant
      ctx.beginPath(); ctx.moveTo(mx, -150); ctx.lineTo(mx + 34, -143 + flap * 0.4); ctx.lineTo(mx, -136); ctx.closePath(); ctx.fill();
    }
    // Stern lantern — she finds her way home by it.
    const lg = ctx.createRadialGradient(-92, -34, 2, -92, -34, lit ? 74 : 40);
    lg.addColorStop(0, 'rgba(255,216,115,0.85)'); lg.addColorStop(1, 'rgba(255,216,115,0)');
    ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(-92, -34, lit ? 74 : 40, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd873'; ctx.beginPath(); ctx.ellipse(-92, -34, 7, 10, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  // Name plate when the bearer is near, or cargo waits.
  const near = dist(state.player.x, state.player.y, sp.x, sp.y) < 520;
  if (near || shipReady(sh)) {
    const label = shipReady(sh) ? `🎉 ${sh.name} — cargo ready!`
      : shipAway(sh) ? `${sh.icon} ${sh.name} → ${sh.dest} · ${Math.ceil(state.fleet.away[sh.id])}s`
      : built ? `${sh.icon} ${sh.name} · ${sh.route}` : `⚓ ${sh.name} keel — ${sh.route}`;
    ctx.font = '800 13px system-ui, sans-serif';
    const lw = ctx.measureText(label).width + 22;
  ctx.globalAlpha *= labelFade(label, sp.x, (sp.y - 196 * sh.scale) + 13); // Quiet Labels
    ctx.fillStyle = 'rgba(16,24,20,0.72)';
    ctx.beginPath(); ctx.roundRect(sp.x - lw / 2, sp.y - 196 * sh.scale, lw, 26, 8); ctx.fill();
    ctx.fillStyle = shipReady(sh) ? '#ffd23c' : '#ffe9a8'; ctx.textAlign = 'center';
    ctx.fillText(label, sp.x, sp.y - 196 * sh.scale + 18); ctx.globalAlpha = 1;
  }
}

// Transmission lines: built plants string catenary wires to Ember Village,
// pylons marching across the vale, pulses of light running home.
function drawPowerLines(time) {
  for (const pl of PLANTS) {
    if (!plantBuilt(pl)) continue;
    const ax = pl.x, ay = pl.y - 120, bx = 884, by = 2057 - 90;
    const mx = (ax + bx) / 2, my = Math.min(ay, by) - 60 + Math.abs(ax - bx) * 0.04;
    ctx.strokeStyle = 'rgba(40,44,52,0.55)'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(ax, ay);
    ctx.quadraticCurveTo(mx, my + 90, bx, by); ctx.stroke();
    ctx.strokeStyle = pl.color + '88'; ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 26]); ctx.lineDashOffset = -time * 90;
    ctx.beginPath(); ctx.moveTo(ax, ay);
    ctx.quadraticCurveTo(mx, my + 90, bx, by); ctx.stroke();
    ctx.setLineDash([]);
    // Pylons along the span, lanterns on their crossarms after dark.
    const spans = Math.max(2, Math.round(Math.hypot(bx - ax, by - ay) / 620));
    for (let i = 1; i < spans; i++) {
      const t = i / spans;
      const px = (1 - t) ** 2 * ax + 2 * (1 - t) * t * mx + t * t * bx;
      const py = (1 - t) ** 2 * ay + 2 * (1 - t) * t * (my + 90) + t * t * by;
      ctx.strokeStyle = '#4a4238'; ctx.lineWidth = 4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(px - 13, py + 74); ctx.lineTo(px, py); ctx.lineTo(px + 13, py + 74); ctx.stroke();
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(px - 24, py + 8); ctx.lineTo(px + 24, py + 8); ctx.stroke();
      ctx.fillStyle = '#ffd873';
      ctx.beginPath(); ctx.ellipse(px, py + 20, 4.5, 6, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
}
function drawPlant(pl, time, lit) {
  const built = plantBuilt(pl), near = dist(state.player.x, state.player.y, pl.x, pl.y) < 300;
  const out = built ? plantOutput(pl) : 0;
  ctx.save(); ctx.translate(pl.x, pl.y);
  // Apron in the plant colour; the survey ring breathes until it is raised.
  ctx.fillStyle = pl.color + (built ? '30' : '22');
  ctx.beginPath(); ctx.ellipse(0, 18, 142, 40, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = pl.color; ctx.lineWidth = 3; ctx.setLineDash([10, 8]);
  ctx.lineDashOffset = built ? 0 : -time * 16;
  ctx.beginPath(); ctx.ellipse(0, 18, 142, 40, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(20,30,24,0.30)';
  ctx.beginPath(); ctx.ellipse(16, 14, 104, 20, 0, 0, Math.PI * 2); ctx.fill();
  if (!built) {
    // Survey stakes, crates of parts and a ghost of what will stand here.
    ctx.strokeStyle = '#5d3c20'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    for (const sx of [-96, -48, 48, 96]) {
      ctx.beginPath(); ctx.moveTo(sx, 12); ctx.lineTo(sx, -34); ctx.stroke();
      ctx.fillStyle = pl.color;
      ctx.beginPath(); ctx.moveTo(sx, -34); ctx.lineTo(sx + 22, -27 + Math.sin(time * 3 + sx) * 2); ctx.lineTo(sx, -20); ctx.closePath(); ctx.fill();
    }
    for (const [cx, s] of [[-64, 36], [64, 36], [0, 30]]) {
      ctx.fillStyle = '#8a6a44'; ctx.fillRect(cx - s / 2, -s + 8, s, s);
      ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 3; ctx.strokeRect(cx - s / 2, -s + 8, s, s);
    }
    ctx.globalAlpha = 0.34 + Math.sin(time * 2.2) * 0.1;
    ctx.font = '64px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(pl.icon, 0, -104);
    ctx.globalAlpha = 1;
  } else if (pl.kind === 'wind') {
    // Three turbines, blades turning at the speed the weather pays for.
    for (const [tx, ts] of [[-84, 0.8], [0, 1.05], [84, 0.8]]) {
      ctx.strokeStyle = '#e8e2d4'; ctx.lineWidth = 11 * ts; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(tx, 10); ctx.lineTo(tx, -162 * ts); ctx.stroke();
      ctx.save(); ctx.translate(tx, -168 * ts);
      ctx.rotate(time * (0.7 + out / 14) + tx);
      ctx.fillStyle = '#fff6e0';
      for (let b = 0; b < 3; b++) {
        ctx.save(); ctx.rotate(b * Math.PI * 2 / 3);
        ctx.beginPath(); ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(13 * ts, -44 * ts, 4 * ts, -86 * ts);
        ctx.quadraticCurveTo(-9 * ts, -44 * ts, 0, 0); ctx.fill(); ctx.restore();
      }
      ctx.fillStyle = pl.color; ctx.beginPath(); ctx.arc(0, 0, 8 * ts, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  } else if (pl.kind === 'hydro') {
    // Stone dam wall, a great waterwheel and spill arcs to the pool.
    ctx.fillStyle = '#8d8578'; ctx.fillRect(-104, -86, 208, 92);
    ctx.fillStyle = '#7a7264';
    for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++)
      ctx.fillRect(-100 + c * 35 + (r % 2) * 16, -82 + r * 22, 30, 17);
    ctx.fillStyle = '#6fc3d8'; ctx.fillRect(-104, -98, 208, 14);
    ctx.save(); ctx.translate(0, -34); ctx.rotate(time * (0.5 + out / 18));
    ctx.strokeStyle = '#5d3c20'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.arc(0, 0, 46, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 30, 0, Math.PI * 2); ctx.stroke();
    for (let b = 0; b < 8; b++) {
      const a = b * Math.PI / 4;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * 28, Math.sin(a) * 28);
      ctx.lineTo(Math.cos(a) * 50, Math.sin(a) * 50); ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = '#ffd873'; ctx.beginPath(); ctx.arc(0, -34, 8, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(160,220,250,0.85)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    for (const sx of [-70, 70]) {
      ctx.beginPath(); ctx.moveTo(sx, -84);
      ctx.quadraticCurveTo(sx * 1.25, -30, sx * 1.45, 14); ctx.stroke();
    }
  } else if (pl.kind === 'solar') {
    // Two tilted rows of panels drinking the steppe sun, glint sweeping.
    for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
      const px = (c - 1) * 76, py = -18 - r * 52;
      ctx.strokeStyle = '#5d3c20'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(px, py + 26); ctx.lineTo(px, py + 44); ctx.stroke();
      ctx.save(); ctx.translate(px, py); ctx.transform(1, -0.32, 0, 0.72, 0, 0);
      const g = ctx.createLinearGradient(-34, -24, 34, 24);
      g.addColorStop(0, '#2c4a8a'); g.addColorStop(0.5, '#4f8fc9'); g.addColorStop(1, '#2c4a8a');
      ctx.fillStyle = g; ctx.fillRect(-34, -24, 68, 48);
      ctx.strokeStyle = '#d8e8f8'; ctx.lineWidth = 2; ctx.strokeRect(-34, -24, 68, 48);
      ctx.beginPath();
      for (let i = 1; i < 4; i++) { ctx.moveTo(-34 + i * 17, -24); ctx.lineTo(-34 + i * 17, 24); }
      ctx.moveTo(-34, 0); ctx.lineTo(34, 0); ctx.stroke();
      const glint = ((time * 0.35 + c * 0.3 + r * 0.5) % 1.4) - 0.2;
      ctx.fillStyle = `rgba(255,246,200,${0.5 * clamp(out / 22, 0.1, 1)})`;
      ctx.fillRect(-34 + glint * 68, -24, 12, 48);
      ctx.restore();
    }
  } else if (pl.kind === 'crystal') {
    // Resonance dome: crystal core pulsing inside orbiting rings.
    ctx.fillStyle = '#3a4a52';
    ctx.beginPath(); ctx.ellipse(0, 8, 92, 26, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(120,200,210,0.75)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, -18, 84, Math.PI, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -18, 62, Math.PI, Math.PI * 2); ctx.stroke();
    const pulse = 1 + Math.sin(time * 3.2) * 0.09;
    ctx.save(); ctx.translate(0, -72); ctx.scale(pulse, pulse);
    const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 74);
    g.addColorStop(0, 'rgba(180,255,240,0.95)'); g.addColorStop(0.45, 'rgba(87,200,192,0.75)');
    g.addColorStop(1, 'rgba(87,200,192,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 74, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#b8fff0';
    ctx.beginPath(); ctx.moveTo(0, -52); ctx.lineTo(24, -8); ctx.lineTo(10, 40);
    ctx.lineTo(-10, 40); ctx.lineTo(-24, -8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#57c8c0';
    ctx.beginPath(); ctx.moveTo(0, -52); ctx.lineTo(24, -8); ctx.lineTo(0, 6); ctx.closePath(); ctx.fill();
    ctx.restore();
    for (let i = 0; i < 3; i++) {
      const a = time * (0.8 + i * 0.35) + i * 2.1;
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.arc(Math.cos(a) * (58 + i * 14), -72 + Math.sin(a) * 22, 5, 0, Math.PI * 2); ctx.fill();
    }
  } else { // tidal
    // Pier, bobbing buoys and wave arcs rolling in with the tide.
    ctx.fillStyle = '#7a5230'; ctx.fillRect(-108, -26, 216, 16);
    ctx.strokeStyle = '#5d3c20'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    for (const px of [-92, -32, 32, 92]) {
      ctx.beginPath(); ctx.moveTo(px, -12); ctx.lineTo(px, 22); ctx.stroke();
    }
    for (let i = 0; i < 3; i++) {
      const bx = (i - 1) * 68, bob = Math.sin(time * 1.9 + i * 2.2) * 7;
      ctx.fillStyle = i % 2 ? '#c94f4f' : '#e8a13c';
      ctx.beginPath(); ctx.ellipse(bx, 34 + bob, 21, 13, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff6e0'; ctx.fillRect(bx - 21, 30 + bob, 42, 6);
      ctx.strokeStyle = '#4a4238'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(bx, 24 + bob); ctx.lineTo(bx, 2 + bob); ctx.stroke();
      ctx.fillStyle = '#ffd873';
      ctx.beginPath(); ctx.ellipse(bx, -4 + bob, 6, 8, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(140,210,240,0.8)'; ctx.lineWidth = 4;
    for (let i = 0; i < 3; i++) {
      const wy = 52 + i * 13, wob = Math.sin(time * 2.4 + i) * 8;
      ctx.beginPath(); ctx.moveTo(-96 + wob, wy);
      ctx.quadraticCurveTo(-48, wy - 9, 0 + wob, wy);
      ctx.quadraticCurveTo(48, wy + 9, 96 + wob, wy); ctx.stroke();
    }
    // Turbine house on the pier.
    ctx.fillStyle = '#e8e2d4'; ctx.fillRect(-34, -88, 68, 62);
    ctx.fillStyle = pl.color;
    ctx.beginPath(); ctx.moveTo(-42, -88); ctx.lineTo(0, -118); ctx.lineTo(42, -88); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd873'; ctx.fillRect(-10, -66, 20, 24);
  }
  if (built && (lit || out >= 20)) {
    const glow = ctx.createRadialGradient(0, -84, 6, 0, -84, 168);
    glow.addColorStop(0, 'rgba(255,233,168,0.36)'); glow.addColorStop(1, 'rgba(255,233,168,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, -84, 168, 0, Math.PI * 2); ctx.fill();
  }
  if (near) {
    const board = built
      ? `⚡ ${out}MW now · grid ${gridOutput()}/${gridDemand()}MW · ${pl.note}`
      : `⚡ ${pl.mw}MW when raised · ${costText(pl.cost, pl.coins)} + ${pl.essence} essence · ${pl.note}`;
    ctx.font = '800 15px system-ui, sans-serif';
    const bw = ctx.measureText(board).width + 26;
    ctx.globalAlpha *= labelFade(board, 0, -237); // census board claims its rect too
    ctx.fillStyle = 'rgba(58,38,18,0.92)';
    ctx.beginPath(); ctx.roundRect(-bw / 2, -252, bw, 30, 8); ctx.fill();
    ctx.strokeStyle = pl.color; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#ffe9a8'; ctx.textAlign = 'center'; ctx.fillText(board, 0, -236);
  }
  const label = built ? `⚡ ${pl.name} · ${out}MW` : `⚡ ${pl.name} · survey plot`;
  ctx.font = '800 15px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 24;
  ctx.globalAlpha *= labelFade(label, 0, -278); // Quiet Labels
  ctx.fillStyle = 'rgba(16,24,20,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -292, lw, 28, 9); ctx.fill();
  ctx.fillStyle = built ? '#ffe9a8' : '#cfd8dc'; ctx.textAlign = 'center';
  ctx.fillText(label, 0, -277); ctx.globalAlpha = 1;
  ctx.restore();
}

function drawBountyBoard(time) {
  const g = guildRank(), a = state.guild.active;
  const ready = a && bountyProgress() >= a.need;
  ctx.save(); ctx.translate(BOUNTY_BOARD.x, BOUNTY_BOARD.y);
  ctx.fillStyle = 'rgba(20,30,24,0.3)';
  ctx.beginPath(); ctx.ellipse(0, 8, 58, 16, 0, 0, Math.PI * 2); ctx.fill();
  if (ready) {
    const pulse = 0.35 + Math.sin(time * 5) * 0.15;
    const glow = ctx.createRadialGradient(0, -70, 6, 0, -70, 130);
    glow.addColorStop(0, `rgba(255,210,90,${pulse})`); glow.addColorStop(1, 'rgba(255,210,90,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, -70, 130, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#5d3c20';
  ctx.fillRect(-52, -104, 10, 108); ctx.fillRect(42, -104, 10, 108);
  ctx.fillStyle = '#7a5230'; ctx.fillRect(-62, -118, 124, 86);
  ctx.strokeStyle = '#4a3018'; ctx.lineWidth = 4; ctx.strokeRect(-62, -118, 124, 86);
  ctx.fillStyle = '#b84a3c';
  ctx.beginPath(); ctx.moveTo(-74, -116); ctx.lineTo(0, -152); ctx.lineTo(74, -116); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(90,40,30,0.6)'; ctx.lineWidth = 3;
  for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * 26, -118 - (2 - Math.abs(i)) * 11); ctx.lineTo(i * 26 + 8, -116); ctx.stroke(); }
  // Pinned contracts: parchment notes, the active one gold-sealed.
  const notes = [[-46, -108, -0.06], [-14, -112, 0.05], [20, -108, -0.04], [-30, -72, 0.07], [4, -70, -0.06], [34, -74, 0.05]];
  notes.forEach(([nx, ny, rot], i) => {
    ctx.save(); ctx.translate(nx + 12, ny + 14); ctx.rotate(rot);
    ctx.fillStyle = i === 1 && a ? '#ffe9a8' : '#f3e5c3';
    ctx.fillRect(-12, -14, 24, 28);
    ctx.strokeStyle = 'rgba(120,90,50,0.7)'; ctx.lineWidth = 1.4;
    for (let l = 0; l < 3; l++) { ctx.beginPath(); ctx.moveTo(-8, -6 + l * 7); ctx.lineTo(8 - (l === 2 ? 5 : 0), -6 + l * 7); ctx.stroke(); }
    ctx.fillStyle = '#c84a3c'; ctx.beginPath(); ctx.arc(0, -12, 3.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  });
  // Rank banner.
  ctx.fillStyle = '#2e4a6a';
  ctx.beginPath(); ctx.moveTo(-30, -150); ctx.lineTo(30, -150); ctx.lineTo(30, -122); ctx.lineTo(0, -132); ctx.lineTo(-30, -122); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffd873'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '900 17px Georgia, serif';
  ctx.fillText('📜 ' + g.rank, 0, -139);
  const label = ready ? `📜 BOUNTY READY — claim ${a.icon} ${a.title}`
    : a ? `📜 GUILD ${g.rank} · ${a.icon} ${Math.min(bountyProgress(), a.need)}/${a.need} ${a.title}`
    : `📜 ADVENTURER GUILD · rank ${g.rank} · ${state.guild.done} contracts`;
  ctx.font = '800 12.5px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, -184); // Quiet Labels
  ctx.fillStyle = ready ? 'rgba(90,64,16,0.88)' : 'rgba(16,24,20,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -196, lw, 24, 8); ctx.fill();
  ctx.fillStyle = '#ffe9a8'; ctx.fillText(label, 0, -183); ctx.globalAlpha = 1;
  ctx.restore();
}
// The forge anvil beside the smithy: glowing coals, a weapon rack showing
// every blade tier (lit once forged), sparks while the smithy stands.
function drawForge(time) {
  const built = state.village.built.includes('smithy');
  const gear = state.player.gear || 0;
  ctx.save(); ctx.translate(FORGE.x, FORGE.y);
  ctx.fillStyle = 'rgba(20,30,24,0.3)';
  ctx.beginPath(); ctx.ellipse(0, 8, 64, 16, 0, 0, Math.PI * 2); ctx.fill();
  // Coal bed.
  ctx.fillStyle = '#4a4038'; ctx.beginPath(); ctx.ellipse(-34, -6, 30, 15, 0, 0, Math.PI * 2); ctx.fill();
  const pulse = 0.6 + Math.sin(time * 5.2) * 0.4;
  ctx.fillStyle = built ? `rgba(255,${120 + Math.round(pulse * 70)},50,0.95)` : '#6a625a';
  for (let i = 0; i < 7; i++) { ctx.beginPath(); ctx.arc(-52 + (i % 4) * 13, -12 - Math.floor(i / 4) * 9, 6.5, 0, Math.PI * 2); ctx.fill(); }
  if (built) {
    const g = ctx.createRadialGradient(-34, -18, 4, -34, -18, 86);
    g.addColorStop(0, `rgba(255,160,70,${0.4 + pulse * 0.22})`); g.addColorStop(1, 'rgba(255,160,70,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(-34, -18, 86, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd873';
    for (let i = 0; i < 6; i++) {
      const cyc = (time * 0.55 + i * 0.17) % 1;
      ctx.globalAlpha = 1 - cyc;
      ctx.beginPath(); ctx.arc(-34 + Math.sin(i * 7 + time * 3) * 16, -24 - cyc * 58, 2.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // Anvil on a stump.
  ctx.fillStyle = '#6e4a2c'; ctx.fillRect(6, -22, 26, 24);
  ctx.fillStyle = '#8a93a3';
  ctx.beginPath();
  ctx.moveTo(-2, -34); ctx.lineTo(38, -34); ctx.lineTo(46, -28); ctx.lineTo(30, -24); ctx.lineTo(24, -18);
  ctx.lineTo(12, -18); ctx.lineTo(8, -26); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#c8ccd4'; ctx.fillRect(-2, -37, 42, 5);
  // Weapon rack: three blades, coloured once that tier is forged.
  ctx.strokeStyle = '#5d3c20'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(58, 2); ctx.lineTo(58, -62); ctx.moveTo(98, 2); ctx.lineTo(98, -62);
  ctx.moveTo(54, -52); ctx.lineTo(102, -52); ctx.stroke();
  GEAR.forEach((gTier, i) => {
    const bx = 66 + i * 12, on = gear > i;
    ctx.strokeStyle = on ? gTier.color : 'rgba(160,152,134,0.75)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(bx, -18); ctx.lineTo(bx, -56); ctx.stroke();
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(bx - 5, -20); ctx.lineTo(bx + 5, -20); ctx.stroke();
    if (on) { ctx.fillStyle = gTier.color; ctx.beginPath(); ctx.arc(bx, -60, 3.4, 0, Math.PI * 2); ctx.fill(); }
  });
  const label = built ? `⚒ FORGE · ⚔ dmg ${swordDamage()} · gear ${gear}/${GEAR.length}` : '⚒ FORGE — build smithy';
  ctx.font = '800 12.5px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 18, -92); // Quiet Labels
  ctx.fillStyle = 'rgba(16,24,20,0.7)';
  ctx.beginPath(); ctx.roundRect(-lw / 2 + 18, -104, lw, 24, 8); ctx.fill();
  ctx.fillStyle = '#ffd8a8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 18, -91); ctx.globalAlpha = 1;
  ctx.restore();
}
// The cooking hearth beside the bakery: stone ring, bubbling pot, steam
// curls and the three recipe icons — Q cycles, E cooks.
function drawHearth(time) {
  const built = state.village.built.includes('bakery');
  ctx.save(); ctx.translate(HEARTH.x, HEARTH.y);
  ctx.fillStyle = 'rgba(20,30,24,0.3)';
  ctx.beginPath(); ctx.ellipse(0, 8, 58, 15, 0, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2;
    ctx.fillStyle = i % 2 ? '#8a8578' : '#6f6a5e';
    ctx.beginPath(); ctx.ellipse(Math.cos(a) * 34, Math.sin(a) * 11 - 2, 10, 7, a, 0, Math.PI * 2); ctx.fill();
  }
  if (built) {
    for (let i = 0; i < 3; i++) {
      const fl = 26 + Math.sin(time * 9 + i * 2.1) * 8;
      ctx.fillStyle = ['rgba(255,120,50,0.9)', 'rgba(255,170,70,0.9)', 'rgba(255,220,130,0.95)'][i];
      ctx.beginPath();
      ctx.moveTo(-16 + i * 14, -6);
      ctx.quadraticCurveTo(-10 + i * 14, -6 - fl, -4 + i * 14, -6);
      ctx.closePath(); ctx.fill();
    }
    const g = ctx.createRadialGradient(0, -24, 4, 0, -24, 92);
    g.addColorStop(0, 'rgba(255,190,100,0.42)'); g.addColorStop(1, 'rgba(255,190,100,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, -24, 92, 0, Math.PI * 2); ctx.fill();
  }
  // Tripod + pot.
  ctx.strokeStyle = '#4a4038'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-24, 2); ctx.lineTo(0, -64); ctx.lineTo(24, 2);
  ctx.moveTo(0, -64); ctx.lineTo(0, -44); ctx.stroke();
  ctx.fillStyle = '#3c4048';
  ctx.beginPath(); ctx.ellipse(0, -30, 24, 17, 0, 0, Math.PI); ctx.fill();
  ctx.fillRect(-24, -44, 48, 14);
  ctx.fillStyle = built ? '#e8843c' : '#6a625a';
  ctx.beginPath(); ctx.ellipse(0, -44, 21, 6, 0, 0, Math.PI * 2); ctx.fill();
  if (built) {
    ctx.strokeStyle = 'rgba(255,250,240,0.75)'; ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      const cyc = (time * 0.4 + i * 0.33) % 1;
      ctx.globalAlpha = (1 - cyc) * 0.8;
      ctx.beginPath();
      ctx.moveTo(-10 + i * 10, -52 - cyc * 40);
      ctx.quadraticCurveTo(-4 + i * 10 + Math.sin(time * 3 + i) * 5, -62 - cyc * 40, -10 + i * 10, -72 - cyc * 40);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  const label = built
    ? `🍳 HEARTH · ${RECIPES[state.cookIdx % RECIPES.length].icon} ${RECIPES[state.cookIdx % RECIPES.length].name} · Q recipe`
    : '🍳 HEARTH — build bakery';
  ctx.font = '800 12.5px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 20;
  ctx.globalAlpha *= labelFade(label, 0, -106); // Quiet Labels
  ctx.fillStyle = 'rgba(16,24,20,0.7)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -118, lw, 24, 8); ctx.fill();
  ctx.fillStyle = '#ffd8a8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -105); ctx.globalAlpha = 1;
  ctx.restore();
}

// A Great Work: dashed wonder plot with scaffolding until raised, then a
// landmark-scale structure in its region's colours, labelled like a town.
function drawWonder(w, time, lit) {
  const built = wonderBuilt(w.id);
  ctx.save(); ctx.translate(w.x, w.y);
  // Ground plaza the wonder stands on (or waits on).
  ctx.fillStyle = built ? 'rgba(216,196,150,0.55)' : 'rgba(160,130,90,0.32)';
  ctx.beginPath(); ctx.ellipse(0, 24, 168, 42, 0, 0, Math.PI * 2); ctx.fill();
  if (!built) {
    ctx.strokeStyle = w.color; ctx.lineWidth = 3.5; ctx.setLineDash([12, 9]);
    ctx.beginPath(); ctx.ellipse(0, 24, 168, 42, 0, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    // Scaffolding and a founder's sign: a wonder is planned before it rises.
    ctx.strokeStyle = 'rgba(122,90,55,0.85)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    for (const sx of [-110, -38, 38, 110]) { ctx.beginPath(); ctx.moveTo(sx, 18); ctx.lineTo(sx, -96 - (Math.abs(sx) < 50 ? 34 : 0)); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(-122, -92); ctx.lineTo(122, -92); ctx.moveTo(-52, -128); ctx.lineTo(52, -128); ctx.stroke();
    ctx.fillStyle = '#6a4a28'; ctx.fillRect(-4, -52, 8, 72);
    ctx.font = '800 16px system-ui, sans-serif';
    ctx.globalAlpha *= claimBoard(`🏛 ${w.icon} ${w.name} plot`,
      `raise: ${w.coins}c + ${w.essence}e + ${w.stockN}${RES_ICON[w.res]} stock`, -170, 52);
    ctx.fillStyle = '#f3e5c3'; ctx.beginPath(); ctx.roundRect(-128, -196, 256, 52, 9); ctx.fill();
    ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#5a4020'; ctx.textAlign = 'center';
    ctx.fillText(`🏛 ${w.icon} ${w.name} plot`, 0, -174);
    ctx.font = '700 13px system-ui, sans-serif'; ctx.fillStyle = '#8a6a3a';
    ctx.fillText(`raise: ${w.coins}c + ${w.essence}e + ${w.stockN}${RES_ICON[w.res]} stock`, 0, -154);
    ctx.globalAlpha = 1; ctx.restore(); return;
  }
  if (lit) { // every wonder burns a welcome light after dark
    const g = ctx.createRadialGradient(0, -150, 6, 0, -150, 230);
    g.addColorStop(0, w.color + '55'); g.addColorStop(1, w.color + '00');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, -150, 230, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = 'rgba(20,30,24,0.28)';
  ctx.beginPath(); ctx.ellipse(10, 26, 150, 30, 0, 0, Math.PI * 2); ctx.fill();
  if (w.id === 'gardens') {
    // Three planted terraces, arched stone, a waterfall down the middle.
    const tiers = [[310, 0, '#8a7a5c'], [248, -74, '#97855f'], [186, -148, '#a3906a']];
    for (const [tw, ty, stone] of tiers) {
      ctx.fillStyle = stone;
      ctx.beginPath(); ctx.moveTo(-tw / 2, ty + 22); ctx.lineTo(-tw / 2 + 22, ty - 52);
      ctx.lineTo(tw / 2 - 22, ty - 52); ctx.lineTo(tw / 2, ty + 22); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#5da85e';
      ctx.beginPath(); ctx.ellipse(0, ty - 52, tw / 2 - 14, 24, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#79c46e';
      ctx.beginPath(); ctx.ellipse(-tw * 0.14, ty - 60, tw * 0.3, 15, -0.06, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(70,56,38,0.55)'; ctx.lineWidth = 4;
      for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.arc(i * tw * 0.17, ty + 8, 15, Math.PI, 0); ctx.stroke(); }
    }
    const wg = ctx.createLinearGradient(0, -222, 0, 24);
    wg.addColorStop(0, 'rgba(190,235,255,0.9)'); wg.addColorStop(1, 'rgba(140,210,240,0.55)');
    ctx.fillStyle = wg; ctx.fillRect(-11, -218, 22, 238);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 0; i < 7; i++) ctx.fillRect(-8 + (i % 3) * 7, -210 + ((time * 130 + i * 37) % 220), 3, 15);
    for (const [tx, ty, tr, col] of [[-118, -96, 34, '#4fae62'], [122, -100, 30, '#e8a13c'], [-78, -176, 28, '#6fc36a'], [82, -180, 26, '#c96a8a'], [0, -252, 36, '#4fae62']]) {
      ctx.strokeStyle = '#6a4a2e'; ctx.lineWidth = 7; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(tx, ty + 26); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(tx, ty - tr * 0.5, tr, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(tx - tr * 0.6, ty - tr * 0.15, tr * 0.62, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(tx + tr * 0.6, ty - tr * 0.15, tr * 0.62, 0, Math.PI * 2); ctx.fill();
    }
    for (let i = 0; i < 26; i++) {
      ctx.fillStyle = ['#ffd9e8', '#fff3b0', '#ff9db0', '#ffffff'][i % 4];
      const fx = -140 + (i * 53) % 280, fy = -58 - (i % 3) * 74 + Math.sin(time * 2 + i) * 1.5;
      ctx.beginPath(); ctx.arc(fx, fy, 4, 0, Math.PI * 2); ctx.fill();
    }
  } else if (w.id === 'library') {
    // Columned hall, pediment and dome, windows of a thousand book spines.
    ctx.fillStyle = '#c9b18a'; ctx.fillRect(-152, -18, 304, 34);
    ctx.fillStyle = '#e8dcc0'; ctx.fillRect(-138, -168, 276, 152);
    ctx.fillStyle = '#d8c8a4'; ctx.fillRect(-138, -168, 276, 18);
    for (let i = 0; i < 6; i++) {
      const cx = -112 + i * 45;
      ctx.fillStyle = '#f3ead2'; ctx.fillRect(cx - 9, -150, 18, 134);
      ctx.fillStyle = '#c9b18a'; ctx.fillRect(cx - 13, -158, 26, 10); ctx.fillRect(cx - 13, -24, 26, 10);
    }
    const spineCols = ['#b84a3c', '#2e7f7a', '#c98a2e', '#5a6ab8', '#7a4a8a', '#4a7a3c'];
    for (let r = 0; r < 3; r++) for (let i = 0; i < 15; i++) {
      ctx.fillStyle = spineCols[(i + r * 2) % spineCols.length];
      ctx.fillRect(-98 + i * 13.5, -132 + r * 36, 9, 26);
    }
    ctx.fillStyle = '#8a5a3c';
    ctx.beginPath(); ctx.moveTo(-158, -168); ctx.lineTo(0, -238); ctx.lineTo(158, -168); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#a06a44';
    ctx.beginPath(); ctx.moveTo(-158, -168); ctx.lineTo(0, -238); ctx.lineTo(0, -168); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#2e7f7a';
    ctx.beginPath(); ctx.arc(0, -232, 52, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#3f9e94';
    ctx.beginPath(); ctx.arc(-14, -238, 38, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#6a4a28'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, -284); ctx.lineTo(0, -312); ctx.stroke();
    ctx.fillStyle = '#c94f4f';
    ctx.beginPath(); ctx.moveTo(0, -312); ctx.quadraticCurveTo(26, -306 + Math.sin(time * 5) * 3, 44, -298);
    ctx.quadraticCurveTo(22, -294, 0, -292); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd873'; ctx.beginPath(); ctx.arc(0, -196, 17, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5a4020'; ctx.textAlign = 'center'; ctx.font = '900 18px Georgia, serif';
    ctx.fillText('📚', 0, -190);
  } else if (w.id === 'lighthouse') {
    // Striped tower over the lake, lamp turning ships home.
    ctx.fillStyle = '#7a7268';
    ctx.beginPath(); ctx.moveTo(-92, 24); ctx.quadraticCurveTo(-60, -34, 0, -38);
    ctx.quadraticCurveTo(62, -34, 94, 24); ctx.closePath(); ctx.fill();
    for (let i = 0; i < 6; i++) {
      const y0 = -30 - i * 46, w0 = 54 - i * 4.6, w1 = 54 - (i + 1) * 4.6;
      ctx.fillStyle = i % 2 ? '#f3ead2' : '#c94f4f';
      ctx.beginPath(); ctx.moveTo(-w0, y0); ctx.lineTo(-w1, y0 - 46); ctx.lineTo(w1, y0 - 46); ctx.lineTo(w0, y0); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#4a4038'; ctx.fillRect(-40, -318, 80, 14);
    ctx.fillStyle = '#ffd873'; ctx.fillRect(-24, -352, 48, 36);
    ctx.strokeStyle = '#4a4038'; ctx.lineWidth = 4; ctx.strokeRect(-24, -352, 48, 36);
    ctx.fillStyle = '#2e4a5a';
    ctx.beginPath(); ctx.moveTo(-34, -352); ctx.lineTo(0, -392); ctx.lineTo(34, -352); ctx.closePath(); ctx.fill();
    const beamA = time * 0.45, beamLen = lit ? 430 : 240;
    for (const dir of [0, Math.PI]) {
      const a = beamA + dir;
      const bx = Math.cos(a) * beamLen, by = -334 + Math.sin(a) * beamLen * 0.32;
      const g = ctx.createLinearGradient(0, -334, bx, by);
      g.addColorStop(0, lit ? 'rgba(255,233,168,0.55)' : 'rgba(255,233,168,0.20)');
      g.addColorStop(1, 'rgba(255,233,168,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(0, -334);
      ctx.lineTo(bx, by - 34); ctx.lineTo(bx, by + 34); ctx.closePath(); ctx.fill();
    }
    const lg = ctx.createRadialGradient(0, -334, 2, 0, -334, lit ? 110 : 60);
    lg.addColorStop(0, 'rgba(255,240,190,0.95)'); lg.addColorStop(1, 'rgba(255,240,190,0)');
    ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(0, -334, lit ? 110 : 60, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5a4020'; ctx.beginPath(); ctx.roundRect(-13, -78, 26, 48, 12); ctx.fill();
    ctx.fillStyle = lit ? '#ffe9a8' : '#3c5a6e';
    for (const wy of [-128, -220]) { ctx.beginPath(); ctx.roundRect(-9, wy, 18, 24, 8); ctx.fill(); }
  } else { // crystal spire
    ctx.strokeStyle = 'rgba(120,110,90,0.9)'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.ellipse(0, 16, 128, 30, 0, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, sx = Math.cos(a) * 128, sy = 16 + Math.sin(a) * 30;
      ctx.fillStyle = '#a89a7e'; ctx.fillRect(sx - 7, sy - 34, 14, 34);
      ctx.fillStyle = '#57c8c0'; ctx.beginPath(); ctx.arc(sx, sy - 42, 6, 0, Math.PI * 2); ctx.fill();
    }
    const shard = (ox, h, wd, colA, colB, lean) => {
      const g = ctx.createLinearGradient(0, 10, 0, -h);
      g.addColorStop(0, colB); g.addColorStop(1, colA);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(ox - wd, 14); ctx.lineTo(ox + lean, -h); ctx.lineTo(ox + wd, 14);
      ctx.lineTo(ox + wd * 0.3, 22); ctx.lineTo(ox - wd * 0.3, 22); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(220,255,250,0.65)'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(ox + lean, -h); ctx.lineTo(ox, 16); ctx.stroke();
    };
    shard(-78, 168, 34, '#7a6fd0', '#3c4a8a', -22);
    shard(82, 196, 38, '#57c8c0', '#2e6e7a', 24);
    shard(-38, 238, 30, '#a8e8ff', '#4a7ab8', -10);
    shard(0, 348, 52, '#c8f4ff', '#57a8c8', 6);
    for (let i = 0; i < 5; i++) {
      const a = time * 0.7 + i * Math.PI * 2 / 5;
      const fx = Math.cos(a) * 104, fy = -196 + Math.sin(a) * 34;
      ctx.save(); ctx.translate(fx, fy); ctx.rotate(Math.sin(time * 2 + i) * 0.5);
      ctx.fillStyle = i % 2 ? '#a8e8ff' : '#c8b8ff';
      ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(10, 0); ctx.lineTo(0, 20); ctx.lineTo(-10, 0); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    const cg = ctx.createRadialGradient(0, -320, 2, 0, -320, 90);
    cg.addColorStop(0, 'rgba(200,244,255,0.9)'); cg.addColorStop(1, 'rgba(200,244,255,0)');
    ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(0, -320, 90, 0, Math.PI * 2); ctx.fill();
  }
  const topY = w.id === 'lighthouse' ? -428 : w.id === 'spire' ? -392 : -330;
  const label = `🏛 ${w.icon} ${w.name}`;
  ctx.font = '800 15px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 26;
  ctx.globalAlpha *= labelFade(label, 0, (topY) + 14); // Quiet Labels
  ctx.fillStyle = 'rgba(16,24,20,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, topY, lw, 28, 9); ctx.fill();
  ctx.strokeStyle = w.color; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#ffe9a8'; ctx.textAlign = 'center';
  ctx.fillText(label, 0, topY + 19); ctx.globalAlpha = 1;
  ctx.restore();
}

function drawOutpost(ctx, o, time, lit) {
  if (!outpostFounded(o)) {
    // An empty town plot: dashed ground, a founder's sign, the price of a town.
    ctx.save(); ctx.translate(o.x, o.y);
    ctx.fillStyle = 'rgba(160,130,90,0.30)';
    ctx.beginPath(); ctx.ellipse(0, 26, 196, 46, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = o.color; ctx.lineWidth = 3.5; ctx.setLineDash([10, 8]);
    ctx.beginPath(); ctx.ellipse(0, 26, 196, 46, 0, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#6a4a28'; ctx.fillRect(-4, -58, 8, 84);
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.globalAlpha *= claimBoard('🏕 ' + o.name + ' plot',
      `found: ${o.coins}c + ${o.stockN}${RES_ICON[o.res]} stock · +${o.pop} pop`, -80, 48);
    ctx.fillStyle = '#f3e5c3'; ctx.beginPath(); ctx.roundRect(-96, -104, 192, 48, 9); ctx.fill();
    ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#5a4020'; ctx.textAlign = 'center';
    ctx.fillText('🏕 ' + o.name + ' plot', 0, -82);
    ctx.font = '700 13px system-ui, sans-serif'; ctx.fillStyle = '#8a6a3a';
    ctx.fillText(`found: ${o.coins}c + ${o.stockN}${RES_ICON[o.res]} stock · +${o.pop} pop`, 0, -64);
    ctx.globalAlpha = 1; ctx.restore();
    return;
  }
  // A living town: plaza, two painted houses, market stall, lanterns, campfire.
  ctx.fillStyle = 'rgba(196,168,116,0.45)';
  ctx.beginPath(); ctx.ellipse(o.x, o.y + 30, 215, 52, 0, 0, Math.PI * 2); ctx.fill();
  S.drawHouse(ctx, { x: o.x - 135, y: o.y - 6, w: 88, kind: o.kind }, time, lit);
  S.drawHouse(ctx, { x: o.x + 135, y: o.y - 14, w: 80, kind: o.kind === 'red' ? 'teal' : 'red' }, time, lit);
  S.drawMarketStall(ctx, o.x + 12, o.y + 84, o.stall, time);
  S.drawLanternPost(ctx, o.x - 212, o.y + 46, true, time);
  S.drawLanternPost(ctx, o.x + 212, o.y + 46, true, time);
  // Campfire: logs, flickering flame, warm light after dark.
  const fx = o.x - 26, fy = o.y + 44;
  if (lit) {
    const g = ctx.createRadialGradient(fx, fy - 16, 4, fx, fy - 16, 130);
    g.addColorStop(0, 'rgba(255,190,100,0.55)'); g.addColorStop(1, 'rgba(255,190,100,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(fx, fy - 16, 130, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(fx - 20, fy + 4); ctx.lineTo(fx + 18, fy - 4);
  ctx.moveTo(fx - 16, fy - 5); ctx.lineTo(fx + 20, fy + 5); ctx.stroke();
  const fl = 30 + Math.sin(time * 11 + o.x) * 7;
  ctx.fillStyle = 'rgba(255,150,60,0.92)';
  ctx.beginPath(); ctx.moveTo(fx - 13, fy); ctx.quadraticCurveTo(fx, fy - fl - 16, fx + 13, fy);
  ctx.quadraticCurveTo(fx, fy + 7, fx - 13, fy); ctx.fill();
  ctx.fillStyle = 'rgba(255,226,150,0.95)';
  ctx.beginPath(); ctx.moveTo(fx - 6, fy); ctx.quadraticCurveTo(fx, fy - fl * 0.62, fx + 6, fy);
  ctx.quadraticCurveTo(fx, fy + 5, fx - 6, fy); ctx.fill();
  // Town banner in the region's colour.
  const label = `🏘 ${o.name} · pop ${o.pop}`;
  ctx.font = '800 14px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 24;
  ctx.globalAlpha *= labelFade(label, o.x, (o.y - 208) + 13.5); // Quiet Labels
  ctx.fillStyle = 'rgba(16,24,20,0.70)';
  ctx.beginPath(); ctx.roundRect(o.x - lw / 2, o.y - 208, lw, 27, 9); ctx.fill();
  ctx.strokeStyle = o.color; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#ffe9a8'; ctx.textAlign = 'center';
  ctx.fillText(label, o.x, o.y - 190); ctx.globalAlpha = 1;
}

function drawWorldBoss(ctx, e, time) {
  const bob = Math.sin(time * 1.6 + e.phase) * 10;
  const awake = isNight();
  ctx.save(); ctx.translate(e.x, e.y + bob);
  ctx.fillStyle = 'rgba(20,16,50,0.35)';
  ctx.beginPath(); ctx.ellipse(0, 26 - bob, 92, 24, 0, 0, Math.PI * 2); ctx.fill();
  const g = ctx.createRadialGradient(0, -150, 20, 0, -150, 190);
  g.addColorStop(0, awake ? 'rgba(90,60,180,0.55)' : 'rgba(90,90,110,0.35)');
  g.addColorStop(1, 'rgba(60,40,140,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, -150, 190, 0, Math.PI * 2); ctx.fill();
  if (drawSprite(ctx, 'boss-umbra', 0, 22, 330, 1, 0, false, e.hurt > 0 ? 'brightness(1.6)' : awake ? 'none' : 'grayscale(0.7) brightness(0.8)')) { ctx.restore(); return; }
  ctx.fillStyle = e.hurt > 0 ? '#8a6fd0' : awake ? '#2c2150' : '#4a4a58';
  ctx.beginPath();
  ctx.moveTo(-78, 10); ctx.quadraticCurveTo(-96, -170, -44, -238);
  ctx.quadraticCurveTo(0, -282, 44, -238); ctx.quadraticCurveTo(96, -170, 78, 10);
  ctx.quadraticCurveTo(40, -26, 0, 8); ctx.quadraticCurveTo(-40, -26, -78, 10);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffd873';
  ctx.beginPath();
  ctx.moveTo(-40, -252); ctx.lineTo(-30, -296); ctx.lineTo(-12, -262); ctx.lineTo(0, -306);
  ctx.lineTo(12, -262); ctx.lineTo(30, -296); ctx.lineTo(40, -252); ctx.closePath(); ctx.fill();
  if (awake) {
    ctx.fillStyle = '#ff5a6a';
    ctx.beginPath(); ctx.arc(-24, -206, 9, 0, Math.PI * 2); ctx.arc(24, -206, 9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,90,106,0.85)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, -168, 30, 0.25, Math.PI - 0.25); ctx.stroke();
    ctx.strokeStyle = 'rgba(190,120,255,0.7)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(0, 16 - bob, 108 + Math.sin(time * 4) * 8, 30, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

// A sky isle: grass cap, rock root, waterfall thread, sky-lantern shrine.
// It bobs on the wind; its shadow (drawn on the ground layer) sells height.
function drawSkyIsle(i, time) {
  const bob = Math.sin(time * 0.7 + i.phase) * 9;
  const x = i.x, y = i.y - 150 + bob, r = i.r;
  const lit = state.skyLit.includes(i.id);
  const dusk = isNight() || state.timeOfDay > 0.7 || state.timeOfDay < 0.32;
  if (lit) { // a lit sky lantern throws a beam down to the land it watches
    const g = ctx.createLinearGradient(0, y - 60, 0, i.y + 190);
    g.addColorStop(0, i.color + (dusk ? '66' : '33')); g.addColorStop(1, i.color + '00');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x - 12, y - 60); ctx.lineTo(x + 12, y - 60);
    ctx.lineTo(x + 58, i.y + 190); ctx.lineTo(x - 58, i.y + 190);
    ctx.closePath(); ctx.fill();
  }
  // Rock root tapering into cloud.
  const rock = ctx.createLinearGradient(0, y, 0, y + r * 0.95);
  rock.addColorStop(0, '#8a7a68'); rock.addColorStop(0.6, '#6a5c4e'); rock.addColorStop(1, '#4e443c');
  ctx.fillStyle = rock;
  ctx.beginPath();
  ctx.moveTo(x - r, y);
  ctx.quadraticCurveTo(x - r * 0.72, y + r * 0.52, x - r * 0.16, y + r * 0.92);
  ctx.quadraticCurveTo(x, y + r * 1.02, x + r * 0.2, y + r * 0.9);
  ctx.quadraticCurveTo(x + r * 0.74, y + r * 0.5, x + r, y);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(60,48,38,0.5)'; ctx.lineWidth = 3;
  for (const f of [-0.55, -0.2, 0.25, 0.6]) {
    ctx.beginPath(); ctx.moveTo(x + r * f, y + 8);
    ctx.quadraticCurveTo(x + r * f * 0.7, y + r * 0.45, x + r * f * 0.25, y + r * 0.78); ctx.stroke();
  }
  // Waterfall thread off the rim, dissolving into mist.
  const wg = ctx.createLinearGradient(0, y + 6, 0, y + 190);
  wg.addColorStop(0, 'rgba(190,235,255,0.75)'); wg.addColorStop(1, 'rgba(190,235,255,0)');
  ctx.fillStyle = wg;
  ctx.fillRect(x + r * 0.52, y + 4, 9, 186);
  ctx.fillRect(x - r * 0.66, y + 4, 6, 130);
  // Grass cap with a soil rim band, so the isle has thickness, not a disc.
  ctx.fillStyle = '#7a5c40';
  ctx.beginPath(); ctx.ellipse(x, y + r * 0.1, r, r * 0.34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#5da85e';
  ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#79c46e';
  ctx.beginPath(); ctx.ellipse(x, y - r * 0.09, r * 0.88, r * 0.28, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#8fd47e';
  ctx.beginPath(); ctx.ellipse(x - r * 0.18, y - r * 0.16, r * 0.5, r * 0.16, -0.08, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,246,200,0.5)';
  for (let k = 0; k < 9; k++) {
    const a = k * 2.4 + i.phase, rr = r * (0.35 + (k % 3) * 0.22);
    ctx.beginPath(); ctx.arc(x + Math.cos(a) * rr, y - 6 + Math.sin(a) * rr * 0.3, 3.4, 0, Math.PI * 2); ctx.fill();
  }
  // A wind-bent tree and crystal cluster (dim while regrowing).
  ctx.strokeStyle = '#6a4a2e'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x - r * 0.48, y - 8); ctx.quadraticCurveTo(x - r * 0.44, y - 52, x - r * 0.34, y - 78); ctx.stroke();
  ctx.fillStyle = i.color;
  for (const [ox, oy, orr] of [[-0.34, -92, 30], [-0.5, -76, 22], [-0.18, -78, 20]]) {
    ctx.beginPath(); ctx.arc(x + r * ox, y + oy, orr, 0, Math.PI * 2); ctx.fill();
  }
  const ready = lit && i.cd <= 0;
  ctx.globalAlpha = ready ? 1 : 0.4;
  ctx.fillStyle = '#a8e8ff';
  for (const [ox, h] of [[0.42, 44], [0.56, 30], [0.3, 24]]) {
    ctx.beginPath();
    ctx.moveTo(x + r * ox - 9, y - 4); ctx.lineTo(x + r * ox, y - h); ctx.lineTo(x + r * ox + 9, y - 4);
    ctx.closePath(); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Sky-lantern shrine: stone posts, hanging lantern, glow when lit.
  ctx.strokeStyle = '#7a6a58'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(x - 26, y - 6); ctx.lineTo(x - 26, y - 74);
  ctx.moveTo(x + 26, y - 6); ctx.lineTo(x + 26, y - 74);
  ctx.moveTo(x - 36, y - 74); ctx.lineTo(x + 36, y - 74); ctx.stroke();
  const sway = Math.sin(time * 1.4 + i.phase) * 4;
  if (lit) {
    const g = ctx.createRadialGradient(x + sway, y - 48, 2, x + sway, y - 48, dusk ? 130 : 74);
    g.addColorStop(0, 'rgba(255,214,130,0.85)'); g.addColorStop(1, 'rgba(255,214,130,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x + sway, y - 48, dusk ? 130 : 74, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = lit ? '#ffd873' : '#cbbfa8';
  ctx.beginPath(); ctx.ellipse(x + sway, y - 48, 15, 19, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(122,90,40,0.8)'; ctx.lineWidth = 2; ctx.stroke();
  // Name pill: reads from the ground, tells you how to get up there.
  const label = lit ? `☁ ${i.name}` : `☁ ${i.name} · balloon only`;
  ctx.font = '800 13px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 22;
  ctx.globalAlpha *= labelFade(label, x, (y - 128) + 12.5); // Quiet Labels
  ctx.fillStyle = 'rgba(16,24,20,0.68)';
  ctx.beginPath(); ctx.roundRect(x - lw / 2, y - 128, lw, 25, 9); ctx.fill();
  ctx.fillStyle = lit ? '#ffe9a8' : '#cfe8ff'; ctx.textAlign = 'center';
  ctx.fillText(label, x, y - 111); ctx.globalAlpha = 1;
}


// The Lantern Homestead: scaffolded plot, then a house that grows with
// every stage — garden rows, lantern strings, a trophy banner counting
// relics and sky lanterns, and at last a star spire beaming over the vale.
function drawHomestead(time, lit) {
  const st = state.home.stage, def = st ? HOME_STAGES[st - 1] : null;
  ctx.save(); ctx.translate(HOMESTEAD.x, HOMESTEAD.y);
  // Long sun-cast shadow + mown plot with a fence and path.
  ctx.fillStyle = 'rgba(60,80,40,0.20)';
  ctx.beginPath(); ctx.ellipse(26, 16, 196, 44, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(122,90,55,0.85)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  for (let fx = -186; fx <= 186; fx += 31) {
    if (Math.abs(fx) < 34) continue; // the gate gap
    ctx.beginPath(); ctx.moveTo(fx, 34); ctx.lineTo(fx, 12); ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(-186, 24); ctx.lineTo(-34, 24); ctx.moveTo(34, 24); ctx.lineTo(186, 24); ctx.stroke();
  ctx.fillStyle = 'rgba(214,188,140,0.85)';
  ctx.beginPath(); ctx.moveTo(-22, 44); ctx.lineTo(22, 44); ctx.lineTo(13, 2); ctx.lineTo(-13, 2); ctx.closePath(); ctx.fill();
  if (!st) {
    ctx.fillStyle = 'rgba(160,130,90,0.35)';
    ctx.beginPath(); ctx.ellipse(0, 4, 92, 26, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(120,90,55,0.85)'; ctx.lineWidth = 3; ctx.setLineDash([9, 7]);
    ctx.beginPath(); ctx.ellipse(0, 4, 92, 26, 0, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(122,90,55,0.95)'; ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-66, 0); ctx.lineTo(-52, -104); ctx.moveTo(66, 0); ctx.lineTo(52, -104);
    ctx.moveTo(-60, -52); ctx.lineTo(60, -52); ctx.moveTo(-52, -104); ctx.lineTo(52, -104);
    ctx.moveTo(0, -104); ctx.lineTo(0, -132); ctx.stroke();
    const wav = Math.sin(time * 3) * 4;
    ctx.fillStyle = '#e8843c';
    ctx.beginPath(); ctx.moveTo(0, -132); ctx.lineTo(38 + wav, -124); ctx.lineTo(0, -114); ctx.closePath(); ctx.fill();
    ctx.font = '800 14px system-ui, sans-serif';
    ctx.globalAlpha *= claimBoard('🏠 HOMESTEAD PLOT', 'build your own home here', -79, 38);
    ctx.fillStyle = '#f3e5c3'; ctx.beginPath(); ctx.roundRect(-96, -96, 192, 34, 9); ctx.fill();
    ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#5a4020'; ctx.textAlign = 'center';
    ctx.fillText('🏠 HOMESTEAD PLOT', 0, -80);
    ctx.font = '700 12px system-ui, sans-serif'; ctx.fillStyle = '#8a6a3a';
    ctx.fillText('build your own home here', 0, -66);
    ctx.globalAlpha = 1; ctx.restore(); return;
  }
  const w = def.w, wallH = 54 + st * 18, roofH = 40 + st * 7;
  // Garden rows east of the house (stage 2+), sunflowers nodding.
  if (st >= 2) {
    for (let r = 0; r < 3; r++) {
      ctx.fillStyle = r % 2 ? 'rgba(122,84,44,0.75)' : 'rgba(96,64,34,0.75)';
      ctx.beginPath(); ctx.roundRect(w / 2 + 18, -16 + r * 24, 92, 19, 7); ctx.fill();
      for (let i = 0; i < 5; i++) {
        const gx = w / 2 + 30 + i * 18, gy = -22 + r * 24 + Math.sin(time * 1.8 + i + r) * 1.6;
        ctx.strokeStyle = '#4a7a3c'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(gx, gy + 12); ctx.lineTo(gx, gy); ctx.stroke();
        ctx.fillStyle = st >= 3 && i % 2 ? '#a8e8ff' : '#ffd23c';
        ctx.beginPath(); ctx.arc(gx, gy - 3, 5.5, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  // Side annex wings break the box silhouette from the manor up.
  if (st >= 3) for (const side of [-1, 1]) {
    ctx.fillStyle = '#e2cda2';
    ctx.beginPath(); ctx.roundRect(side * w / 2 - (side < 0 ? 58 : 0), -74, 58, 80, 6); ctx.fill();
    ctx.fillStyle = def.roof;
    ctx.beginPath();
    ctx.moveTo(side * w / 2 - (side < 0 ? 68 : -10), -70);
    ctx.lineTo(side * (w / 2 + 29), -112);
    ctx.lineTo(side * w / 2 + (side < 0 ? 10 : 68), -70);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = lit ? '#ffd873' : '#7ab8c8';
    ctx.beginPath(); ctx.roundRect(side * (w / 2 + 29) - 11, -52, 22, 28, 8); ctx.fill();
  }
  // Walls: warm cream, timber beams, stone foot.
  const wg = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
  wg.addColorStop(0, '#e8d3a8'); wg.addColorStop(0.5, '#f7ead0'); wg.addColorStop(1, '#dec49a');
  ctx.fillStyle = wg;
  ctx.beginPath(); ctx.roundRect(-w / 2, -wallH, w, wallH + 8, 6); ctx.fill();
  ctx.fillStyle = '#9a8a76'; ctx.fillRect(-w / 2, -8, w, 14);
  ctx.strokeStyle = 'rgba(110,76,44,0.75)'; ctx.lineWidth = 5;
  for (const bx of [-w / 2 + 6, -w / 6, w / 6, w / 2 - 6]) {
    ctx.beginPath(); ctx.moveTo(bx, -wallH + 4); ctx.lineTo(bx, 2); ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(-w / 2, -wallH + 26); ctx.lineTo(w / 2, -wallH + 26); ctx.stroke();
  // Roof with ridge lanterns; estate spire + beam at stage 4.
  ctx.fillStyle = def.roof;
  ctx.beginPath();
  ctx.moveTo(-w / 2 - 24, -wallH + 6); ctx.lineTo(0, -wallH - roofH); ctx.lineTo(w / 2 + 24, -wallH + 6);
  ctx.quadraticCurveTo(0, -wallH - 12, -w / 2 - 24, -wallH + 6); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.20)';
  ctx.beginPath(); ctx.moveTo(-w / 2 - 24, -wallH + 6); ctx.lineTo(0, -wallH - roofH); ctx.lineTo(6, -wallH - roofH + 8);
  ctx.lineTo(-w / 2 + 18, -wallH + 2); ctx.closePath(); ctx.fill();
  // Chimney with drifting smoke — somebody lives here.
  const chx = w * 0.3;
  ctx.fillStyle = '#8a7a68'; ctx.fillRect(chx - 10, -wallH - roofH + 16, 20, 44);
  for (let i = 0; i < 4; i++) {
    const cyc = (time * 0.22 + i * 0.25) % 1;
    ctx.fillStyle = `rgba(242,240,232,${0.55 * (1 - cyc)})`;
    ctx.beginPath(); ctx.arc(chx + cyc * 34, -wallH - roofH + 8 - cyc * 58, 6 + cyc * 13, 0, Math.PI * 2); ctx.fill();
  }
  if (st >= 4) {
    ctx.strokeStyle = '#c9b8ff'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(0, -wallH - roofH); ctx.lineTo(0, -wallH - roofH - 78); ctx.stroke();
    const pulse = 0.55 + Math.sin(time * 2.6) * 0.3;
    const bg = ctx.createLinearGradient(0, -wallH - roofH - 78, 0, -wallH - roofH - 215);
    bg.addColorStop(0, `rgba(190,220,255,${0.5 * pulse})`); bg.addColorStop(1, 'rgba(190,220,255,0)');
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.moveTo(-9, -wallH - roofH - 78); ctx.lineTo(9, -wallH - roofH - 78);
    ctx.lineTo(30, -wallH - roofH - 215); ctx.lineTo(-30, -wallH - roofH - 215); ctx.closePath(); ctx.fill();
    const g = ctx.createRadialGradient(0, -wallH - roofH - 84, 2, 0, -wallH - roofH - 84, 66);
    g.addColorStop(0, 'rgba(220,235,255,0.95)'); g.addColorStop(1, 'rgba(220,235,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, -wallH - roofH - 84, 66, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#eef6ff'; ctx.font = '900 30px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('✦', 0, -wallH - roofH - 72);
  }
  // Door, lit windows (one more per stage), window boxes.
  ctx.fillStyle = '#5d3c20';
  ctx.beginPath(); ctx.roundRect(-17, -58, 34, 62, 14); ctx.fill();
  ctx.fillStyle = '#ffd873'; ctx.beginPath(); ctx.arc(9, -28, 3.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = def.roof;
  ctx.beginPath(); ctx.moveTo(-34, -56); ctx.lineTo(0, -78); ctx.lineTo(34, -56); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(110,76,44,0.9)'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(-28, -54); ctx.lineTo(-28, 0); ctx.moveTo(28, -54); ctx.lineTo(28, 0); ctx.stroke();
  const winSpots = [[-0.38, -38], [-0.19, -38], [0.19, -38], [0.38, -38],
    [-0.28, -wallH + 34], [0, -wallH + 34], [0.28, -wallH + 34]].slice(0, st + 3);
  for (const [fx, wy] of winSpots) {
    const wx = fx * w;
    ctx.fillStyle = lit ? '#ffd873' : '#7ab8c8';
    ctx.beginPath(); ctx.roundRect(wx - 13, wy - 16, 26, 32, 9); ctx.fill();
    ctx.strokeStyle = 'rgba(110,76,44,0.85)'; ctx.lineWidth = 3; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(wx, wy - 16); ctx.lineTo(wx, wy + 16); ctx.stroke();
    if (lit) {
      const g = ctx.createRadialGradient(wx, wy, 2, wx, wy, 44);
      g.addColorStop(0, 'rgba(255,205,110,0.5)'); g.addColorStop(1, 'rgba(255,205,110,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(wx, wy, 44, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Lantern string across the eaves (stage 3+).
  if (st >= 3) {
    ctx.strokeStyle = 'rgba(90,64,40,0.8)'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(-w / 2 - 14, -wallH + 2);
    ctx.quadraticCurveTo(0, -wallH + 34, w / 2 + 14, -wallH + 2); ctx.stroke();
    for (let i = 0; i < 9; i++) {
      const t = i / 8, lx = -w / 2 - 14 + t * (w + 28);
      const ly = -wallH + 2 + Math.sin(t * Math.PI) * 17 + Math.sin(time * 2.2 + i * 1.3) * 2;
      ctx.fillStyle = ['#ffd873', '#ff9db0', '#a8e8ff', '#b8f0c0'][i % 4];
      ctx.beginPath(); ctx.ellipse(lx, ly + 9, 6.5, 8.5, 0, 0, Math.PI * 2); ctx.fill();
    }
    // Trophy banner: relics, sky lanterns and achievements on display.
    const trophies = `🤿${state.relics.length}/6 ☁${state.skyLit.length}/5 🏆${Object.keys(state.achievements).length}`;
    ctx.font = '800 13px system-ui, sans-serif';
    const tw = ctx.measureText(trophies).width + 26;
    ctx.fillStyle = 'rgba(62,36,84,0.88)';
    ctx.beginPath(); ctx.roundRect(-tw / 2, -wallH + 12, tw, 25, 8); ctx.fill();
    ctx.fillStyle = '#ffe9a8'; ctx.textAlign = 'center';
    ctx.fillText(trophies, 0, -wallH + 29);
  }
  // Name pill.
  const label = `${def.icon} ${def.name} · home ${st}/4${state.home.restedT > 0 ? ' · Rested ' + Math.ceil(state.home.restedT) + 's' : ''}`;
  ctx.font = '800 13.5px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 24;
  ctx.globalAlpha *= labelFade(label, 0, (-wallH - roofH - 40) + 13); // Quiet Labels
  ctx.fillStyle = 'rgba(16,24,20,0.72)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, -wallH - roofH - 40, lw, 26, 9); ctx.fill();
  ctx.fillStyle = '#ffe9a8'; ctx.textAlign = 'center';
  ctx.fillText(label, 0, -wallH - roofH - 23); ctx.globalAlpha = 1;
  ctx.restore();
}

// The Lantern Starport: survey stakes in the snow, then a growing moon-base
// uplink — habitat domes, glass greenhouse, solar wings, dish and control
// tower, white-suited colonists, and the moon itself overhead with one more
// lantern lit on its face for every module landed.
function drawStarport(time, lit) {
  const st = state.colony.stage;
  ctx.save(); ctx.translate(STARPORT.x, STARPORT.y);
  // Landing apron + long shadow on the snow.
  ctx.fillStyle = 'rgba(70,90,120,0.20)';
  ctx.beginPath(); ctx.ellipse(30, 20, 252, 52, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = st ? 'rgba(196,208,220,0.92)' : 'rgba(210,220,232,0.55)';
  ctx.beginPath(); ctx.ellipse(0, 8, 238, 48, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(90,110,140,0.8)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(0, 8, 238, 48, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(232,177,60,0.9)'; ctx.lineWidth = 4; ctx.setLineDash([16, 12]);
  ctx.beginPath(); ctx.ellipse(0, 8, 196, 38, 0, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
  // The moon overhead, colony lanterns multiplying on its face.
  const mx = 222, my = -208 + Math.sin(time * 0.5) * 5;
  if (st >= 1) {
    const bg = ctx.createLinearGradient(0, -190, mx, my + 40);
    bg.addColorStop(0, 'rgba(168,216,255,0.30)'); bg.addColorStop(1, 'rgba(168,216,255,0)');
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.moveTo(-8, -188); ctx.lineTo(8, -188); ctx.lineTo(mx + 26, my + 44); ctx.lineTo(mx - 26, my + 44); ctx.closePath(); ctx.fill();
  }
  const mg = ctx.createRadialGradient(mx - 18, my - 18, 8, mx, my, 58);
  mg.addColorStop(0, '#fdf6dd'); mg.addColorStop(0.75, '#e8dfc2'); mg.addColorStop(1, '#cbbd96');
  ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(mx, my, 38, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(160,145,105,0.5)';
  for (const [cx, cy, cr] of [[-20, -8, 11], [16, 14, 14], [24, -22, 8], [-6, 26, 7]]) {
    ctx.beginPath(); ctx.arc(mx + cx, my + cy, cr, 0, Math.PI * 2); ctx.fill();
  }
  for (let i = 0; i < st; i++) {
    const lx = mx - 30 + i * 15, ly = my + 30 - (i % 2) * 13;
    const g = ctx.createRadialGradient(lx, ly, 1, lx, ly, 17);
    g.addColorStop(0, 'rgba(255,216,115,0.95)'); g.addColorStop(1, 'rgba(255,216,115,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(lx, ly, 17, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff3c8'; ctx.beginPath(); ctx.arc(lx, ly, 3.4, 0, Math.PI * 2); ctx.fill();
  }
  if (!st) {
    // Survey stakes, a scaffold gantry and the mission sign.
    ctx.strokeStyle = 'rgba(90,110,140,0.95)'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-90, 0); ctx.lineTo(-72, -150); ctx.moveTo(90, 0); ctx.lineTo(72, -150);
    ctx.moveTo(-82, -76); ctx.lineTo(82, -76); ctx.moveTo(-72, -150); ctx.lineTo(72, -150);
    ctx.moveTo(0, -150); ctx.lineTo(0, -182); ctx.stroke();
    const wav = Math.sin(time * 3) * 4;
    ctx.fillStyle = '#7a6fd0';
    ctx.beginPath(); ctx.moveTo(0, -182); ctx.lineTo(42 + wav, -173); ctx.lineTo(0, -162); ctx.closePath(); ctx.fill();
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.globalAlpha *= claimBoard('🌕 LANTERN STARPORT', 'found the Lunar Colony here', -109, 38);
    ctx.fillStyle = '#f3e5c3'; ctx.beginPath(); ctx.roundRect(-128, -128, 256, 38, 9); ctx.fill();
    ctx.strokeStyle = '#5a6a8a'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#2c3a5a'; ctx.textAlign = 'center';
    ctx.fillText('🌕 LANTERN STARPORT', 0, -110);
    ctx.font = '700 12px system-ui, sans-serif'; ctx.fillStyle = '#5a6a8a';
    ctx.fillText('found the Lunar Colony here', 0, -95);
    ctx.globalAlpha = 1; ctx.restore(); return;
  }
  // Habitat domes: one more roof on the moon-road per module.
  const domeSpots = [[-172, 4, 68], [172, 6, 64], [-98, -16, 52], [104, -18, 50], [0, 24, 66]];
  for (let i = 0; i < st; i++) {
    const [dx, dy, dr] = domeSpots[i];
    const dg = ctx.createLinearGradient(dx - dr, dy - dr, dx + dr, dy);
    dg.addColorStop(0, '#fdfaf2'); dg.addColorStop(0.6, '#e6e2d4'); dg.addColorStop(1, '#c9c2ae');
    ctx.fillStyle = dg;
    ctx.beginPath(); ctx.arc(dx, dy, dr, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(120,130,150,0.75)'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.strokeStyle = 'rgba(150,160,180,0.55)'; ctx.lineWidth = 2;
    for (const fx of [-0.55, 0, 0.55]) {
      ctx.beginPath(); ctx.moveTo(dx + fx * dr, dy);
      ctx.quadraticCurveTo(dx + fx * dr * 0.7, dy - dr * 0.92, dx, dy - dr); ctx.stroke();
    }
    ctx.fillStyle = '#e8843c'; ctx.fillRect(dx - dr, dy - 7, dr * 2, 8);
    // Lit portholes.
    for (let wI = -1; wI <= 1; wI++) {
      const wx = dx + wI * dr * 0.45, wy = dy - dr * 0.42;
      ctx.fillStyle = lit || i === st - 1 ? '#ffd873' : '#8fc8e0';
      ctx.beginPath(); ctx.arc(wx, wy, 7, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(90,100,120,0.9)'; ctx.lineWidth = 2; ctx.stroke();
    }
    if (i === 1) { // greenhouse glass + green rows inside dome 2
      ctx.fillStyle = 'rgba(120,220,160,0.30)';
      ctx.beginPath(); ctx.arc(dx, dy, dr - 6, Math.PI, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#3f9e5e';
      for (let rI = 0; rI < 4; rI++) { ctx.beginPath(); ctx.ellipse(dx - 30 + rI * 20, dy - 12, 9, 13, 0, 0, Math.PI * 2); ctx.fill(); }
    }
    if (i === 4) { // city spire lantern on the great dome
      ctx.strokeStyle = '#8a94a8'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(dx + 38, dy - dr + 18); ctx.lineTo(dx + 38, dy - dr - 40); ctx.stroke();
      const pulse = 0.6 + Math.sin(time * 2.6) * 0.3;
      const g = ctx.createRadialGradient(dx + 38, dy - dr - 48, 2, dx + 38, dy - dr - 48, 58);
      g.addColorStop(0, `rgba(255,224,150,${0.95 * pulse})`); g.addColorStop(1, 'rgba(255,224,150,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(dx + 38, dy - dr - 48, 58, 0, Math.PI * 2); ctx.fill();
      ctx.font = '900 26px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff6dd';
      ctx.fillText('🌕', dx + 38, dy - dr - 38);
    }
  }
  // Solar wings (module 3+), tilted to catch the light.
  if (st >= 3) for (const side of [-1, 1]) {
    ctx.save(); ctx.translate(side * 222, -34); ctx.rotate(side * -0.28);
    ctx.fillStyle = '#2c4a8a'; ctx.beginPath(); ctx.roundRect(-46, -26, 92, 52, 5); ctx.fill();
    ctx.strokeStyle = 'rgba(168,216,255,0.8)'; ctx.lineWidth = 2;
    for (let gx = -46; gx <= 46; gx += 23) { ctx.beginPath(); ctx.moveTo(gx, -26); ctx.lineTo(gx, 26); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(-46, 0); ctx.lineTo(46, 0); ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = '#7a8698'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(side * 222, -8); ctx.lineTo(side * 222, 18); ctx.stroke();
  }
  // Control tower + tracking dish, sweeping the sky.
  ctx.fillStyle = '#e9e4d6'; ctx.beginPath(); ctx.roundRect(-26, -176, 52, 176, 8); ctx.fill();
  ctx.fillStyle = '#c94f4f'; ctx.fillRect(-26, -176, 52, 16);
  ctx.fillStyle = lit ? '#ffd873' : '#8fc8e0';
  ctx.beginPath(); ctx.roundRect(-19, -152, 38, 30, 6); ctx.fill();
  ctx.strokeStyle = 'rgba(90,100,120,0.9)'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -152); ctx.lineTo(0, -122); ctx.stroke();
  for (let wy = -104; wy <= -34; wy += 24) {
    ctx.fillStyle = lit ? '#ffd873' : '#a8c8d8';
    ctx.beginPath(); ctx.roundRect(-9, wy, 18, 14, 4); ctx.fill();
  }
  const sweep = Math.sin(time * 0.45) * 0.5;
  ctx.save(); ctx.translate(44, -168); ctx.rotate(-0.6 + sweep);
  ctx.fillStyle = '#f2eee2';
  ctx.beginPath(); ctx.ellipse(0, 0, 42, 15, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(120,130,150,0.9)'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.strokeStyle = '#7a8698'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -26); ctx.stroke();
  ctx.fillStyle = '#e8843c'; ctx.beginPath(); ctx.arc(0, -28, 5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = '#7a8698'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(26, -150); ctx.lineTo(44, -162); ctx.stroke();
  // Blinking runway lanterns + supply crates + colonists in white suits.
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2, lx = Math.cos(a) * 216, ly = 8 + Math.sin(a) * 42;
    ctx.fillStyle = (Math.floor(time * 2) + i) % 2 ? '#ffd873' : '#e8843c';
    ctx.beginPath(); ctx.arc(lx, ly, 4.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#b8894a';
  for (const [cx, cy] of [[-58, 26], [-34, 32], [52, 30]]) { ctx.fillRect(cx, cy - 18, 22, 18); }
  ctx.strokeStyle = 'rgba(90,60,30,0.8)'; ctx.lineWidth = 2;
  for (const [cx, cy] of [[-58, 26], [-34, 32], [52, 30]]) { ctx.strokeRect(cx, cy - 18, 22, 18); }
  for (let i = 0; i < Math.min(4, st + 1); i++) {
    const ax = -140 + i * 88 + Math.sin(time * 0.7 + i * 2.1) * 16;
    const ay = 34 + (i % 2) * 10, bob = Math.abs(Math.sin(time * 3 + i * 1.7)) * 3;
    ctx.fillStyle = 'rgba(70,90,120,0.25)';
    ctx.beginPath(); ctx.ellipse(ax, ay + 4, 13, 4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fdfaf2'; ctx.beginPath(); ctx.roundRect(ax - 12, ay - 34 - bob, 24, 36, 10); ctx.fill();
    ctx.fillStyle = '#e8843c'; ctx.fillRect(ax - 12, ay - 18 - bob, 24, 6);
    ctx.fillStyle = '#f2eee2'; ctx.beginPath(); ctx.arc(ax, ay - 44 - bob, 13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2c4a6a'; ctx.beginPath(); ctx.ellipse(ax + 3, ay - 44 - bob, 8.5, 7, 0, 0, Math.PI * 2); ctx.fill();
  }
  // Name pill.
  const cur = COLONY_MODULES[st - 1];
  const label = `🌕 Lunar Colony ${st}/5 · ${cur.name} · 🚀${state.village.launches} · drops ${state.colony.supplies}`;
  ctx.font = '800 13.5px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 24;
  ctx.globalAlpha *= labelFade(label, 0, 77); // Quiet Labels
  ctx.fillStyle = 'rgba(20,26,44,0.78)';
  ctx.beginPath(); ctx.roundRect(-lw / 2, 64, lw, 26, 9); ctx.fill();
  ctx.fillStyle = '#ffe9a8'; ctx.textAlign = 'center';
  ctx.fillText(label, 0, 81); ctx.globalAlpha = 1;
  ctx.restore();
}
// Ember the steed: a galloping mount for the long roads between regions.
function drawHorse(ctx, time, ridden) {
  const h = state.horse, f = h.facing || 1;
  const gallop = ridden ? Math.abs(Math.sin(h.phase * 2.2)) * 7 : Math.sin(time * 1.6) * 1.6;
  ctx.save(); ctx.translate(h.x, h.y - gallop); ctx.scale(f, 1);
  ctx.fillStyle = 'rgba(60,44,30,0.28)'; ctx.beginPath(); ctx.ellipse(0, 14 + gallop, 52, 11, 0, 0, Math.PI * 2); ctx.fill();
  const legSwing = ridden ? Math.sin(h.phase * 2.2) * 20 : 0;
  ctx.strokeStyle = '#7a4a2c'; ctx.lineWidth = 9; ctx.lineCap = 'round';
  for (const [lx, ph] of [[-34, 0], [-22, Math.PI], [30, Math.PI], [42, 0]]) {
    ctx.beginPath(); ctx.moveTo(lx, -18);
    ctx.lineTo(lx + Math.sin(h.phase * 2.2 + ph) * (ridden ? 18 : 0), 12); ctx.stroke();
  }
  ctx.fillStyle = '#9a5f36'; ctx.beginPath(); ctx.ellipse(0, -30, 54, 24, -0.06, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#b5763f'; ctx.beginPath(); ctx.ellipse(-4, -36, 46, 17, -0.06, 0, Math.PI * 2); ctx.fill();
  // neck + head
  ctx.strokeStyle = '#9a5f36'; ctx.lineWidth = 22;
  ctx.beginPath(); ctx.moveTo(38, -40); ctx.lineTo(66, -72); ctx.stroke();
  ctx.fillStyle = '#9a5f36'; ctx.beginPath(); ctx.ellipse(78, -76, 20, 11, 0.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#5c3a20'; // mane + tail
  ctx.beginPath(); ctx.ellipse(52, -66, 26, 9, -0.85, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-56, -34 + Math.sin(time * 3) * 3, 9, 26, 0.35, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2c1c10'; ctx.beginPath(); ctx.arc(72, -80, 3, 0, Math.PI * 2); ctx.fill();
  // saddle blanket + lantern charm
  ctx.fillStyle = '#b84a3c'; ctx.beginPath(); ctx.roundRect(-20, -56, 40, 18, 5); ctx.fill();
  ctx.fillStyle = '#ffd873'; ctx.fillRect(-20, -42, 40, 4);
  const g = ctx.createRadialGradient(58, -52, 1, 58, -52, 30);
  g.addColorStop(0, 'rgba(255,220,140,0.8)'); g.addColorStop(1, 'rgba(255,220,140,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(58, -52, 30, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.arc(58, -52, 5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  if (!ridden) {
    ctx.font = '800 13px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,244,214,0.95)'; ctx.strokeStyle = 'rgba(60,40,20,0.8)'; ctx.lineWidth = 3;
    ctx.strokeText('🐴 Ember', h.x, h.y - 104); ctx.fillText('🐴 Ember', h.x, h.y - 104);
  }
}
// Pyra the dragon: tame her on the Starfall Heights nest with essence,
// then the sky is yours — faster than the balloon, and she breathes fire.
function drawDragon(ctx, time) {
  const d = state.dragon, f = d.facing || 1;
  const lift = d.riding ? 40 + d.alt * 150 : 0;
  const bob = Math.sin(time * 2.1) * (d.riding ? 7 : 2.5);
  ctx.fillStyle = 'rgba(40,30,50,0.32)';
  ctx.beginPath(); ctx.ellipse(d.x + d.alt * 60, d.y + 16, 86 - d.alt * 26, 18 - d.alt * 5, 0, 0, Math.PI * 2); ctx.fill();
  if (!d.riding) { // the nest: a ring of charred stone and old lanterns
    ctx.strokeStyle = 'rgba(90,70,60,0.9)'; ctx.lineWidth = 10;
    ctx.beginPath(); ctx.ellipse(d.x, d.y + 12, 118, 34, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,150,70,0.55)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(d.x, d.y + 12, 104, 28, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.save(); ctx.translate(d.x, d.y - lift + bob); ctx.scale(f, 1);
  const flap = Math.sin(d.riding ? d.phase * 2.4 : time * 1.4) * (d.riding ? 0.55 : 0.12);
  // tail
  ctx.strokeStyle = '#7a3c6e'; ctx.lineWidth = 17; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-58, -46);
  ctx.quadraticCurveTo(-128, -34 + Math.sin(time * 2.6) * 9, -168, -66 + Math.sin(time * 2.6 + 1) * 13); ctx.stroke();
  ctx.fillStyle = '#e8843c';
  ctx.beginPath(); ctx.moveTo(-168, -66); ctx.lineTo(-196, -88); ctx.lineTo(-188, -52); ctx.closePath(); ctx.fill();
  // far wing
  ctx.fillStyle = 'rgba(122,60,110,0.75)';
  ctx.beginPath(); ctx.moveTo(-6, -72);
  ctx.quadraticCurveTo(-52, -150 - flap * 60, -118, -132 - flap * 84);
  ctx.quadraticCurveTo(-66, -96, -40, -58); ctx.closePath(); ctx.fill();
  // body
  const body = ctx.createLinearGradient(0, -96, 0, -18);
  body.addColorStop(0, '#a84a8c'); body.addColorStop(1, '#6e3262');
  ctx.fillStyle = body; ctx.beginPath(); ctx.ellipse(0, -52, 76, 34, -0.05, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f2d492'; ctx.beginPath(); ctx.ellipse(10, -36, 52, 17, -0.05, 0, Math.PI * 2); ctx.fill();
  // legs tucked / standing
  ctx.strokeStyle = '#7a3c6e'; ctx.lineWidth = 13;
  for (const lx of [-42, 40]) { ctx.beginPath(); ctx.moveTo(lx, -30); ctx.lineTo(lx + (d.riding ? -16 : 4), d.riding ? -12 : 8); ctx.stroke(); }
  // near wing, big and lantern-orange underneath
  ctx.fillStyle = '#c85a9e';
  ctx.beginPath(); ctx.moveTo(6, -78);
  ctx.quadraticCurveTo(-30, -196 - flap * 78, -138, -176 - flap * 110);
  ctx.quadraticCurveTo(-96, -128 - flap * 40, -84, -96);
  ctx.quadraticCurveTo(-44, -118, -26, -64); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,170,80,0.85)';
  ctx.beginPath(); ctx.moveTo(2, -76);
  ctx.quadraticCurveTo(-28, -168 - flap * 66, -116, -152 - flap * 94);
  ctx.quadraticCurveTo(-70, -104, -30, -66); ctx.closePath(); ctx.fill();
  // neck + head with horns and a lantern charm
  ctx.strokeStyle = '#a84a8c'; ctx.lineWidth = 30;
  ctx.beginPath(); ctx.moveTo(56, -66); ctx.quadraticCurveTo(96, -104, 122, -96); ctx.stroke();
  ctx.fillStyle = '#a84a8c'; ctx.beginPath(); ctx.ellipse(140, -92, 30, 17, 0.18, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f2d492';
  ctx.beginPath(); ctx.moveTo(122, -106); ctx.lineTo(104, -140); ctx.lineTo(136, -114); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(140, -108); ctx.lineTo(132, -144); ctx.lineTo(152, -114); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff3cf'; ctx.beginPath(); ctx.arc(146, -98, 5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2c1428'; ctx.beginPath(); ctx.arc(147, -98, 2.6, 0, Math.PI * 2); ctx.fill();
  const smoke = 0.5 + 0.5 * Math.sin(time * 3.2);
  ctx.fillStyle = `rgba(255,${140 + smoke * 60},60,${0.35 + smoke * 0.4})`;
  ctx.beginPath(); ctx.arc(168, -84, 6 + smoke * 4, 0, Math.PI * 2); ctx.fill();
  // saddle + rider
  ctx.fillStyle = '#b84a3c'; ctx.beginPath(); ctx.roundRect(-26, -92, 52, 20, 6); ctx.fill();
  ctx.fillStyle = '#ffd873'; ctx.fillRect(-26, -76, 52, 5);
  ctx.restore();
  if (d.riding) S.drawTraveler(ctx, { ...state.player, x: d.x, y: d.y - lift + bob - 58 }, time);
  if (!d.riding) {
    ctx.font = '800 15px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,244,214,0.97)'; ctx.strokeStyle = 'rgba(60,30,50,0.85)'; ctx.lineWidth = 4;
    const label = d.tamed ? '🐲 Pyra' : '🐲 Pyra · wild wyrm';
    ctx.strokeText(label, d.x, d.y - 176); ctx.fillText(label, d.x, d.y - 176); ctx.globalAlpha = 1;
  }
}
// Sky balloon: the third way across the vale — road, water, sky.
function drawBalloon(ctx, time) {
  const b = state.balloon;
  const lift = 30 + b.alt * 190 + Math.sin(time * 1.3) * 5;
  ctx.fillStyle = 'rgba(30,50,40,0.30)';
  ctx.beginPath(); ctx.ellipse(b.x + b.alt * 46, b.y + 14, 44 - b.alt * 12, 13 - b.alt * 3, 0, 0, Math.PI * 2); ctx.fill();
  if (drawSprite(ctx, 'balloon', b.x, b.y - lift + 22, 238)) {
    if (b.boarded) { ctx.fillStyle = 'rgba(255,180,80,0.5)'; ctx.beginPath(); ctx.arc(b.x, b.y - lift - 40, 20 + Math.sin(time * 9) * 4, 0, Math.PI * 2); ctx.fill(); }
    return;
  }
  const ex = b.x, ey = b.y - lift - 118;
  const stripes = ['#c84a3c', '#f2d492', '#3c7ea8', '#f2d492', '#c84a3c'];
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = stripes[i];
    ctx.beginPath();
    ctx.ellipse(ex, ey, 62, 72, 0, Math.PI * (0.5 + i * 0.2), Math.PI * (0.5 + (i + 1) * 0.2));
    ctx.lineTo(ex, ey + 66); ctx.closePath(); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(90,60,30,0.85)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(ex, ey, 62, 72, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#8a5a34';
  ctx.beginPath(); ctx.roundRect(ex - 24, b.y - lift - 34, 48, 36, 7); ctx.fill();
  ctx.strokeStyle = '#5a3a20'; ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(ex - 34, ey + 52); ctx.lineTo(ex - 22, b.y - lift - 32);
  ctx.moveTo(ex + 34, ey + 52); ctx.lineTo(ex + 22, b.y - lift - 32);
  ctx.stroke();
  if (b.boarded) S.drawTraveler(ctx, { ...state.player, x: ex, y: b.y - lift - 16 }, time);
  const g = ctx.createRadialGradient(ex, b.y - lift - 40, 2, ex, b.y - lift - 40, 40);
  g.addColorStop(0, 'rgba(255,190,90,0.75)'); g.addColorStop(1, 'rgba(255,190,90,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(ex, b.y - lift - 40, 40, 0, Math.PI * 2); ctx.fill();
}

// Technology tree (C): four branches, two tiers each, big readable cards —
// green researched, gold affordable, grey locked behind its parent tech.
function drawTechTree(ctx, W, H) {
  const v = state.village;
  const w = Math.min(980, W - 48), h = Math.min(560, H - 48), x = (W - w) / 2, y = (H - h) / 2;
  const u = Math.min(1, w / 980, h / 560);
  ctx.fillStyle = 'rgba(10,16,28,0.62)'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#f3e5c3'; ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 18); ctx.fill(); ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#5a4020'; ctx.font = `800 ${Math.round(30 * u)}px Georgia, serif`;
  ctx.fillText('🔬 Technology of the Vale', W / 2, y + 40 * u);
  ctx.font = `700 ${Math.round(16 * u)}px system-ui, sans-serif`; ctx.fillStyle = '#8a6a3a';
  ctx.fillText(`${villageEra()} · pop ${v.pop} · generation ${v.gen} · 🔬 ${v.research} research to spend · science ${v.science || 0} · techs ${(v.techs || []).length}/8`, W / 2, y + 72 * u);
  const branches = ['Sustenance', 'Craft', 'Roads & Sky', 'Stars'];
  const colW = (w - 64 * u) / 4, cardH = 148 * u, top = y + 118 * u;
  branches.forEach((branch, ci) => {
    const cx = x + 32 * u + ci * colW;
    ctx.font = `800 ${Math.round(15 * u)}px Georgia, serif`; ctx.fillStyle = '#5a4020';
    ctx.fillText(branch.toUpperCase(), cx + colW / 2, top - 14 * u);
    TECHS.filter((t) => t.branch === branch).forEach((t, ri) => {
      const i = TECHS.indexOf(t);
      const cy = top + ri * (cardH + 44 * u);
      const done = hasTech(t.id), locked = t.req && !hasTech(t.req), afford = !done && !locked && v.research >= t.cost;
      if (ri === 1) { // connector from tier 1 down to tier 2
        ctx.strokeStyle = done || !locked ? '#c98a2e' : '#c9b896'; ctx.lineWidth = 3 * u;
        ctx.beginPath(); ctx.moveTo(cx + colW / 2, cy - 44 * u); ctx.lineTo(cx + colW / 2, cy); ctx.stroke();
        ctx.fillStyle = ctx.strokeStyle;
        ctx.beginPath(); ctx.moveTo(cx + colW / 2 - 6 * u, cy - 10 * u); ctx.lineTo(cx + colW / 2 + 6 * u, cy - 10 * u); ctx.lineTo(cx + colW / 2, cy); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = done ? '#dcebc8' : afford ? '#ffe9a8' : '#e8dcc0';
      ctx.strokeStyle = done ? '#6a9a4a' : afford ? '#c98a2e' : '#b8a67e'; ctx.lineWidth = (afford ? 3.5 : 2) * u;
      ctx.beginPath(); ctx.roundRect(cx + 7 * u, cy, colW - 14 * u, cardH, 12 * u); ctx.fill(); ctx.stroke();
      ctx.globalAlpha = locked ? 0.55 : 1;
      ctx.font = `${Math.round(30 * u)}px system-ui, sans-serif`;
      ctx.fillText(t.icon, cx + colW / 2, cy + 32 * u);
      ctx.fillStyle = '#5a4020'; ctx.font = `800 ${Math.round(16 * u)}px Georgia, serif`;
      ctx.fillText(t.name, cx + colW / 2, cy + 62 * u);
      ctx.font = `600 ${Math.round(12.5 * u)}px system-ui, sans-serif`; ctx.fillStyle = '#7a5c30';
      const words = t.buff.split(' '); let line = '', ly = cy + 86 * u;
      for (const word of words) {
        if ((line + ' ' + word).trim().length > 26) { ctx.fillText(line.trim(), cx + colW / 2, ly); ly += 16 * u; line = word; }
        else line += ' ' + word;
      }
      if (line.trim()) ctx.fillText(line.trim(), cx + colW / 2, ly);
      ctx.font = `800 ${Math.round(14 * u)}px system-ui, sans-serif`;
      ctx.fillStyle = done ? '#4a7a3c' : locked ? '#9a8a6a' : afford ? '#b84a3c' : '#8a6a3a';
      ctx.fillText(done ? '✓ researched' : locked ? `🔒 needs ${TECHS.find((r) => r.id === t.req).name}` : `[${i + 1}] research · 🔬 ${t.cost}`, cx + colW / 2, cy + cardH - 18 * u);
      ctx.globalAlpha = 1;
    });
  });
  ctx.font = `600 ${Math.round(13.5 * u)}px system-ui, sans-serif`; ctx.fillStyle = '#8a6a3a';
  ctx.fillText('Earn research: Vale School · sky isles · starfall sweeps · Night Watch — press 1–8 to research, C or Esc to close', W / 2, y + h - 24 * u);
}

// Hero talents (P): three paths, three tiers, one point per level —
// green learned, gold learnable now, grey locked behind its parent talent.
function drawTalents(ctx, W, H) {
  const w = Math.min(900, W - 48), h = Math.min(600, H - 48), x = (W - w) / 2, y = (H - h) / 2;
  const u = Math.min(1, w / 900, h / 600);
  ctx.fillStyle = 'rgba(16,10,28,0.62)'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#f3e5c3'; ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 18); ctx.fill(); ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#5a4020'; ctx.font = `800 ${Math.round(30 * u)}px Georgia, serif`;
  ctx.fillText('★ Talents of the Lantern-Bearer', W / 2, y + 40 * u);
  ctx.font = `700 ${Math.round(16 * u)}px system-ui, sans-serif`; ctx.fillStyle = '#8a6a3a';
  ctx.fillText(`Lv ${state.player.level} · ★ ${talentPoints()} talent point${talentPoints() === 1 ? '' : 's'} to spend · learned ${(state.talents || []).length}/9 · sword dmg ${swordDamage()} · hearts ${state.player.hp}/${state.player.maxHp}`, W / 2, y + 72 * u);
  const paths = ['Blade', 'Lantern', 'Wayfarer'];
  const colW = (w - 64 * u) / 3, cardH = 128 * u, top = y + 116 * u;
  paths.forEach((path, ci) => {
    const cx = x + 32 * u + ci * colW;
    ctx.font = `800 ${Math.round(16 * u)}px Georgia, serif`; ctx.fillStyle = '#5a4020';
    ctx.fillText(path.toUpperCase(), cx + colW / 2, top - 14 * u);
    TALENTS.filter((t) => t.path === path).forEach((t, ri) => {
      const i = TALENTS.indexOf(t);
      const cy = top + ri * (cardH + 34 * u);
      const done = hasTalent(t.id), locked = t.req && !hasTalent(t.req), afford = !done && !locked && talentPoints() >= 1;
      if (ri > 0) {
        ctx.strokeStyle = done || !locked ? '#c98a2e' : '#c9b896'; ctx.lineWidth = 3 * u;
        ctx.beginPath(); ctx.moveTo(cx + colW / 2, cy - 34 * u); ctx.lineTo(cx + colW / 2, cy); ctx.stroke();
        ctx.fillStyle = ctx.strokeStyle;
        ctx.beginPath(); ctx.moveTo(cx + colW / 2 - 6 * u, cy - 10 * u); ctx.lineTo(cx + colW / 2 + 6 * u, cy - 10 * u); ctx.lineTo(cx + colW / 2, cy); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = done ? '#dcebc8' : afford ? '#ffe9a8' : '#e8dcc0';
      ctx.strokeStyle = done ? '#6a9a4a' : afford ? '#c98a2e' : '#b8a67e'; ctx.lineWidth = (afford ? 3.5 : 2) * u;
      ctx.beginPath(); ctx.roundRect(cx + 7 * u, cy, colW - 14 * u, cardH, 12 * u); ctx.fill(); ctx.stroke();
      ctx.globalAlpha = locked ? 0.55 : 1;
      ctx.font = `${Math.round(28 * u)}px system-ui, sans-serif`;
      ctx.fillText(t.icon, cx + colW / 2, cy + 30 * u);
      ctx.fillStyle = '#5a4020'; ctx.font = `800 ${Math.round(16.5 * u)}px Georgia, serif`;
      ctx.fillText(t.name, cx + colW / 2, cy + 58 * u);
      ctx.font = `600 ${Math.round(12.5 * u)}px system-ui, sans-serif`; ctx.fillStyle = '#7a5c30';
      const words = t.buff.split(' '); let line = '', ly = cy + 80 * u;
      for (const word of words) {
        if ((line + ' ' + word).trim().length > 34) { ctx.fillText(line.trim(), cx + colW / 2, ly); ly += 15 * u; line = word; }
        else line += ' ' + word;
      }
      if (line.trim()) ctx.fillText(line.trim(), cx + colW / 2, ly);
      ctx.font = `800 ${Math.round(14 * u)}px system-ui, sans-serif`;
      ctx.fillStyle = done ? '#4a7a3c' : locked ? '#9a8a6a' : afford ? '#b84a3c' : '#8a6a3a';
      ctx.fillText(done ? '✓ learned' : locked ? `🔒 needs ${TALENTS.find((r) => r.id === t.req).name}` : `[${i + 1}] learn · ★ 1 pt`, cx + colW / 2, cy + cardH - 16 * u);
      ctx.globalAlpha = 1;
    });
  });
  ctx.font = `600 ${Math.round(13.5 * u)}px system-ui, sans-serif`; ctx.fillStyle = '#8a6a3a';
  ctx.fillText('One talent point per level — press 1–9 to learn, P or Esc to close', W / 2, y + h - 22 * u);
}

// Quest journal (J): the whole journey on one parchment page. Metrics
// scale with the page height so a short window never clips the last rows.
function drawJournal(ctx, W, H) {
  const w = Math.min(560, W - 80), h = Math.min(560, H - 80), x = (W - w) / 2, y = (H - h) / 2;
  const u = Math.min(1, h / 560);
  const fs = (n, weight = 600, family = 'system-ui, sans-serif') => `${weight} ${Math.round(n * u)}px ${family}`;
  ctx.fillStyle = 'rgba(10,18,16,0.55)'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#f3e5c3'; ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 18); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#5a4020'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = fs(26, 800, 'Georgia, serif'); ctx.fillText('Lantern Journal', W / 2, y + 44 * u);
  ctx.fillStyle = '#8a6a3a';
  const journalHeader = `Lv ${state.player.level} · ${state.season.icon} ${state.season.name} · Day ${state.day} · ${state.seasonsSeen.length}/4 seasons · ${state.player.coins}c · ❋${state.player.fireflies}/40 · ◆${state.waystones.length}/7 · 🌾${state.village.harvests || 0} · ☁${skyLitCount()}/5 · 🏛${(state.village.wonders || []).length}/4 · ⚔${state.player.gear || 0}/3 · 🍳${state.crafted || 0} · 🏰${state.village.watch ? state.village.sieges || 0 : '—'} · 🔬${(state.village.techs || []).length}/8 · 🚂${state.village.railway ? (state.village.rides || 0) + ' rides' : '—'} · 📜 Guild ${guildRank().rank} (${state.guild.done}) · 🤿 relics ${relicCount()}/6 · 🦪${state.pearls} · ★ talents ${(state.talents || []).length}/9 (${talentPoints()} pts, P) · 🏁 races ${state.racesDone || 0} 🥇${RACES.filter((r) => state.raceMedals[r.id] === 'gold').length}/3 · 🏠 home ${state.home.stage}/4${state.home.restedT > 0 ? ' · Rested ' + Math.ceil(state.home.restedT) + 's' : ''} · 🌕 colony ${state.colony.stage}/5 · drops ${state.colony.supplies} · 🗿 delves ${delveClearedCount()}/3 (${state.delveClears} clears) · ⚖ cargo ${cargoCount()}/${cargoCap()} · trade profit ${state.market.profit}c · 🏮 lineages ${lineageTotal()}/30 · births ${state.lineage.births} · 🦌 wildlife ${wildlifeSeenCount()}/8 · ⚡ grid ${state.energy.built.length}/5 (${gridOutput()}/${gridDemand()}MW) · ⛵ fleet ${state.fleet.built.length}/5 · voyages ${state.fleet.voyages} · 🎪 festivals ${state.festival.celebrated.length}/7 · morale ${Math.round(state.festival.morale)} · today ${todayFestival().name} · 📮 post ${state.post.delivered} letters · stamps ${state.post.stamps.length}/7${state.post.carrying ? ' · carrying to ' + postById(state.post.carrying.to).name : ''} · 💧 aqueducts ${state.aqua.built.length}/5 · surges ${state.aqua.watered} · 🌳 orchards ${state.orchard.planted.length}/6 · crates ${state.orchard.crates} · 🐑 ranches ${state.ranch.built.length}/6 · baskets ${state.ranch.baskets} · ⛏ mines ${state.mine.built.length}/6 · carts ${state.mine.carts} · 🌦 weather ${state.meteo.built.length}/6 · forecasts ${state.meteo.forecasts} · 🔮 heartstones ${resonanceTunedCount()}/7 · form ${state.resonance.form} (G) · ✦ glimmers ${state.resonance.poi.length}/28 · 🧶 looms ${state.weave.built.length}/6 · bolts ${state.weave.bolts} · 🏺 kilns ${state.kiln.built.length}/6 · firings ${state.kiln.firings} · 📜 presses ${state.press.built.length}/6 · reams ${state.press.reams} · 🪟 glassworks ${state.glass.built.length}/6 · crates ${state.glass.crates} · 🛏️ inns ${state.inn.built.length}/6 · stays ${state.inn.stays} · 🪚 sawmills ${state.saw.built.length}/6 · piles ${state.saw.piles} · 🎨 dye works ${state.dye.built.length}/6 · cloths ${state.dye.cloths} · worn ${state.dye.worn || 'undyed'} · 🕯️ chandleries ${state.chandle.built.length}/6 · crates ${state.chandle.crates} · 🧥 tanneries ${state.tan.built.length}/6 · bundles ${state.tan.bundles} · 🍺 breweries ${state.brew.built.length}/6 · barrels ${state.brew.barrels} · ♨️ bathhouses ${state.bath.built.length}/6 · soaks ${state.bath.soaks} · 🌱 glasshouses ${state.glasshouse.built.length}/6 · crates ${state.glasshouse.crates} · 🐟 smokehouses ${state.smoke.built.length}/6 · crates ${state.smoke.crates} · 🔔 bell towers ${state.bell.built.length}/6 · peals ${state.bell.peals} · 🏮 sky terraces ${state.newyear.built.length}/6 · wishes ${state.newyear.releases} · 🪁 kite fields ${state.kite.built.length}/6 · launches ${state.kite.launches} · 🧊 ice houses ${state.ice.built.length}/6 · stores ${state.ice.collects} · 🌬 breath ${breathPhase().id} · cycles ${state.tide.cycles} · 🔍 echoes ${state.tide.echoes.length}/5 (H lens) · 💓 pulse crits ${state.tide.crits} (perfect ${state.tide.perfects || 0}) · ⚔ dmg ${swordDamage()} ×1-6 capped · 🏮 Tallow shards ${state.colossus.shards} · rides ${state.colossus.rides} · bells ${state.colossus.bells} → ${state.colossusNext}`;
  let headerSize = 11.5;
  ctx.font = fs(headerSize);
  while (ctx.measureText(journalHeader).width > w - 44 && headerSize > 7) { headerSize -= 0.5; ctx.font = fs(headerSize); }
  ctx.fillText(journalHeader, W / 2, y + 70 * u);
  ctx.textAlign = 'left'; let ly = y + 100 * u;
  ctx.font = fs(16, 800, 'Georgia, serif'); ctx.fillStyle = '#5a4020';
  ctx.fillText('THE JOURNEY', x + 36, ly); ly += 24 * u;
  QUESTS.forEach((q, i) => {
    const done = i < state.questIndex, cur = i === state.questIndex;
    ctx.font = fs(16, cur ? 800 : 600);
    ctx.fillStyle = done ? '#9a8a6a' : cur ? '#b84a3c' : '#5a4020';
    ctx.fillText(`${done ? '✓' : cur ? '➤' : '·'} ${i + 1}. ${q.title}`, x + 44, ly);
    if (cur) { ctx.font = fs(13); ctx.fillStyle = '#8a6a3a'; ctx.fillText(q.hint, x + 68, ly + 18 * u); ly += 18 * u; }
    ly += 23.5 * u;
  });
  ly += 6 * u;
  ctx.font = fs(16, 800, 'Georgia, serif'); ctx.fillStyle = '#5a4020';
  ctx.fillText('NEIGHBOURS', x + 36, ly); ly += 24 * u;
  for (const [npc, def] of Object.entries(SIDE_QUESTS)) {
    const done = state.sideDone[npc], cur = state.sideQuest && state.sideQuest.npc === npc;
    ctx.font = fs(15, cur ? 800 : 600);
    ctx.fillStyle = done ? '#9a8a6a' : cur ? '#b84a3c' : '#5a4020';
    const prog = cur ? ` (${Math.min(sideProgress(), def.need)}/${def.need})` : '';
    ctx.fillText(`${done ? '✓' : cur ? '➤' : '·'} ${def.title} — ${npc}${prog}`, x + 44, ly);
    ly += 20.5 * u;
  }
  ctx.textAlign = 'center'; ctx.font = fs(13); ctx.fillStyle = '#8a6a3a';
  ctx.fillText('J or Esc to close', W / 2, y + h - 20 * u);
}

// ---- Screenshot presets: real game states, posed for the cover shots ----
function applyShot(name) {
  const p = state.player;
  state.started = true;
  if (name === 'cover') {
    p.x = 1278; p.y = 1612; p.facing = 1; p.angle = -0.6; p.coins = 34; p.essence = 3; p.shards = 2; p.fireflies = 12; p.level = 3; p.maxHp = 6; p.hp = 6; p.xp = 40; state.pet.x = 1236; state.pet.y = 1558; state.achievements.pet = true;
    state.discovered = ['village', 'windmill'];
    state.questIndex = 1; state.questCount = 2; lanterns[0].lit = true; lanterns[1].lit = true;
    waystones[0].attuned = true; state.waystones = ['vale'];
    state.combo = 6; state.comboTimer = 9;
    state.timeOfDay = 0.63; state.cart.x = 1581; state.cart.y = 1462;
    state.tide.flow = 4; // opening beats done: cover reads world, not tutorial
    state.camera.x = 1306; state.camera.y = 1566; state.camera.zoom = 1.3;
    state.balloon.x = 1620; state.balloon.y = 1420; state.balloon.alt = 1; state.achievements['first-flight'] = true;
    caravans[1].s = 428; caravans[1].dir = 1; caravans[1].pause = 0; placeCaravan(caravans[1]);
    caravans[0].s = 1500; caravans[0].dir = 1; caravans[0].pause = 0; placeCaravan(caravans[0]);
    state.trades = 3;
    state.village.built = ['bakery', 'smithy']; state.village.pop = 34; state.village.gen = 2;
    state.village.research = 7; state.village.stock = { wheat: 5, timber: 9, iron: 3, crystal: 2, star: 1 };
    state.village.outposts = ['pinewood']; state.village.harvests = 7;
    p.gear = 2; state.crafted = 5; state.cooked = ['stew', 'tart'];
    state.meal = { id: 'roast', name: 'Starfire Roast', icon: '🍖', buff: '+1 sword damage, full hearts', t: 95, total: 120 };
    state.aqua = { built: ['riverbend-sunflower'], flowT: 0, earned: 24, watered: 2, surgeAt: 0 };
    state.orchard = { planted: ['pine-grape', 'ember-apple'], age: { 'pine-grape': 2.6, 'ember-apple': 1.4 }, fruit: { 'pine-grape': 0.85, 'ember-apple': 0.5 }, crates: 3, harvests: 3, earned: 74, tendAt: 0 };
    state.ranch = { built: ['ember-sheep'], herd: { 'ember-sheep': 7.4 }, goods: { 'ember-sheep': 0.8 }, baskets: 2, collects: 2, earned: 58, births: 4, feedAt: 0 };
    state.mine = { built: ['ember-iron'], depth: { 'ember-iron': 2.4 }, ore: { 'ember-iron': 0.7 }, carts: 2, collects: 2, earned: 64, dug: 5, swingAt: 0 };
    state.bath = { built: ['grove-bath', 'pine-bath', 'amber-bath'], heat: { 'grove-bath': 0.85, 'pine-bath': 0.55, 'amber-bath': 0.4 }, soaks: 5, collects: 5, earned: 140, stoked: 9, stokeAt: 0, mendT: 0 };
    state.glasshouse = { built: ['ember-glasshouse', 'grove-glasshouse', 'amber-glasshouse'], grow: { 'ember-glasshouse': 0.8, 'grove-glasshouse': 0.6, 'amber-glasshouse': 0.45 }, crates: 4, collects: 4, earned: 120, misted: 8, mistAt: 0 };
    state.smoke = { built: ['ember-smoke', 'harbor-smoke', 'amber-smoke'], cure: { 'ember-smoke': 0.8, 'harbor-smoke': 0.6, 'amber-smoke': 0.45 }, crates: 4, collects: 4, earned: 120, stoked: 8, stokeAt: 0 };
    state.newyear = { built: ['ember-sky', 'pine-sky', 'amber-sky'], fill: { 'ember-sky': 0.8, 'pine-sky': 0.6, 'amber-sky': 0.45 }, releases: 4, collects: 4, earned: 120, fanned: 8, fanAt: 0 };
    state.kite = { built: ['ember-kite', 'falls-kite', 'amber-kite'], fill: { 'ember-kite': 1, 'falls-kite': 0.6, 'amber-kite': 0.45 }, launches: 4, collects: 4, earned: 120, tugged: 8, tugAt: 0 };
    state.ice = { built: ['ember-ice', 'falls-ice', 'harbor-ice'], fill: { 'ember-ice': 0.8, 'falls-ice': 0.6, 'harbor-ice': 0.45 }, collects: 4, earned: 120, sawn: 8, sawAt: 0 };
  } else if (name === 'map') {
    p.x = 2298; p.y = 1809; p.facing = 1; p.angle = 0.25; p.coins = 58; p.shards = 5; p.fireflies = 11; p.level = 3; p.maxHp = 6; p.hp = 6;
    state.discovered = ['village', 'windmill', 'bridge', 'observatory', 'worldtree'];
    state.questIndex = 3; state.cart.cargo = true; state.cart.mounted = true;
    ['vale', 'pinewood', 'heights'].forEach((id) => { waystones.find((w) => w.id === id).attuned = true; });
    state.waystones = ['vale', 'pinewood', 'heights'];
    state.cart.x = p.x; state.cart.y = p.y; lanterns.forEach((l) => { l.lit = true; });
    caravans[0].s = 700; caravans[0].dir = 1; caravans[0].pause = 0; placeCaravan(caravans[0]);
    caravans[1].s = 650; caravans[1].dir = -1; caravans[1].pause = 0; placeCaravan(caravans[1]);
    state.timeOfDay = 0.46; state.mapOpen = true;
    state.camera.x = p.x; state.camera.y = p.y;
  } else if (name === 'tower') {
    p.x = 2200; p.y = 980; p.facing = 1; p.angle = -0.35; p.coins = 87; p.shards = 6; p.fireflies = 16; p.essence = 4; p.level = 5; p.maxHp = 6; p.hp = 6; p.xp = 60;
    p.hurtCd = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 5; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    waystones[2].attuned = true; state.waystones = ['vale', 'pinewood', 'heights'];
    state.combo = 8; state.comboTimer = 9; state.achievements.pet = true;
    state.timeOfDay = 0.885;
    wisps = [
      { x: 1904, y: 1217, hp: 2, maxHp: 2, hurt: 0, phase: 1 },
      { x: 2560, y: 1241, hp: 1, maxHp: 2, hurt: 0, phase: 3 },
    ];
    elites[0].x = 2510; elites[0].y = 905; // clear of the hero: ring and chevron read first elites[0].hp = 5;
    state.aqua = { built: ['riverbend-sunflower', 'falls-berry'], flowT: 0, earned: 64, watered: 4, surgeAt: 0 };
    for (let i = 0; i < 3; i++) launchFirework(2346 + (i - 1) * 420, 799);
    state.camera.x = 2260; state.camera.y = 990; state.camera.zoom = 1.0;
  } else if (name === 'harbor') {
    p.x = 3680; p.y = 2660; state.boat.boarded = true; state.boat.x = p.x; state.boat.y = p.y; p.facing = 1; p.angle = 0.5; p.coins = 64; p.shards = 5; p.fireflies = 13; p.level = 4; p.maxHp = 6; p.hp = 6; p.xp = 45;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 4; state.cart.cargo = false; state.cart.mounted = false;
    state.cart.x = 3150; state.cart.y = 2160;
    p.fish = 4; state.achievements.pet = true; state.fishing = { t: 2.3, center: 0.5, width: 0.16 };
    caravans[0].s = 2897; caravans[0].dir = 1; caravans[0].pause = 0; placeCaravan(caravans[0]);
    lanterns.forEach((l) => { l.lit = true; });
    state.village.outposts = ['pinewood', 'harbor']; state.village.built = ['bakery', 'smithy']; state.village.pop = 52;
    state.fleet = { built: ['ferry', 'pearl', 'amber'], idx: 0, away: { pearl: 34 }, ready: [], voyages: 6, earned: 340 };
    state.aqua = { built: ['lake-pumpkin', 'riverbend-sunflower'], flowT: 0, earned: 112, watered: 5, surgeAt: 0 };
    state.orchard = { planted: ['harbor-citrus', 'grove-pear'], age: { 'harbor-citrus': 3.8, 'grove-pear': 2.2 }, fruit: { 'harbor-citrus': 1, 'grove-pear': 0.7 }, crates: 6, harvests: 6, earned: 168, tendAt: 0 };
    state.ranch = { built: ['ember-sheep', 'harbor-duck'], herd: { 'ember-sheep': 9.2, 'harbor-duck': 8.6 }, goods: { 'ember-sheep': 0.6, 'harbor-duck': 1 }, baskets: 5, collects: 5, earned: 164, births: 11, feedAt: 0 };
    state.timeOfDay = 0.755;
    state.camera.x = 3560; state.camera.y = 2560; state.camera.zoom = 1.02;
  }
  if (name === 'dragon') {
    p.x = 3450; p.y = 560; p.facing = -1; p.angle = -2.6; p.coins = 180; p.essence = 8;
    p.fireflies = 15; p.level = 7; p.maxHp = 7; p.hp = 7; p.xp = 65;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.dragon.tamed = true; state.dragon.bond = 6;
    state.timeOfDay = 0.62;
    state.camera.x = 3380; state.camera.y = 470; state.camera.zoom = 0.95;
  }
  if (name === 'roads') {
    const hw = highwayById('steppe');
    p.x = hw.x + 40; p.y = hw.y + 66; p.facing = -1; p.angle = -2.2;
    p.coins = 420; p.essence = 6; p.fireflies = 15; p.level = 6; p.maxHp = 7; p.hp = 7; p.xp = 55;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.roads.paved = ['tower', 'harbor']; state.roads.tolls = 9;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.pop = 64; state.village.gen = 3; state.village.research = 12;
    state.village.stock = { wheat: 6, timber: 9, iron: 4, crystal: 3, star: 1 };
    caravans[0].s = 420; caravans[0].dir = 1; caravans[0].pause = 0; placeCaravan(caravans[0]);
    state.timeOfDay = 0.68;
    state.camera.x = 950; state.camera.y = 2120; state.camera.zoom = 0.82;
  }
  if (name === 'museum') {
    p.x = 520; p.y = 1790; p.facing = -1; p.angle = -Math.PI / 2;
    p.coins = 640; p.essence = 9; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 7; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 575; state.pet.y = 1826;
    state.village.built = ['bakery', 'smithy', 'school', 'works'];
    state.village.outposts = ['pinewood', 'steppe']; state.village.wonders = ['library'];
    state.village.pop = 86; state.village.gen = 3; state.village.research = 18;
    state.village.stock = { wheat: 9, timber: 8, iron: 5, crystal: 6, star: 2 };
    state.museum = { wings: ['hearth', 'wild', 'sunken', 'ruin', 'letters'], visitors: 412, earned: 386, dividendT: 0, tourDay: 0 };
    state.wildlife.seen = ['deer', 'fox', 'goat', 'moth'];
    state.relics = ['bell', 'gate'];
    state.delveClears = 2;
    state.post.stamps = ['ember', 'pine', 'harbor'];
    state.festival.celebrated = ['ember', 'pine', 'heights'];
    state.festival.morale = 72;
    state.roads.paved = ['tower', 'harbor', 'steppe']; state.roads.tolls = 14;
    state.timeOfDay = 0.66;
    state.camera.x = 520; state.camera.y = 1620; state.camera.zoom = 0.88;
  }
  if (name === 'troupe') {
    p.x = 2500; p.y = 1765; p.facing = -1; p.angle = -Math.PI / 2;
    p.coins = 320; p.essence = 7; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 7; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 2560; state.pet.y = 1795;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.pop = 72; state.village.gen = 3; state.village.research = 14;
    state.village.stock = { wheat: 7, timber: 8, iron: 4, crystal: 3, star: 1 };
    state.troupe = { seen: ['ember', 'windmill'], shows: 3, viewed: {}, stop: 2, phase: 'show', t: 45, wp: 0, x: 2500, y: 1600, facing: 1 };
    state.festival.morale = 68;
    state.timeOfDay = 0.64;
    state.camera.x = 2500; state.camera.y = 1660; state.camera.zoom = 0.92;
  }
  if (name === 'apiary') {
    p.x = 1765; p.y = 1668; p.facing = -1; p.angle = -Math.PI / 2;
    p.coins = 340; p.essence = 7; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 7; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 1708; state.pet.y = 1692;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.pop = 72; state.village.gen = 3; state.village.research = 14;
    state.village.stock = { wheat: 7, timber: 8, iron: 4, crystal: 3, star: 1 };
    state.apiary = { built: ['ember-hive', 'sunflower-hive', 'berry-hive'],
      honey: { 'ember-hive': 0.6, 'sunflower-hive': 1, 'berry-hive': 0.35 }, jars: 4, earned: 96 };
    state.festival.morale = 68;
    state.timeOfDay = 0.64;
    state.camera.x = 1690; state.camera.y = 1600; state.camera.zoom = 0.92;
  }
  if (name === 'cable') {
    p.x = 900; p.y = 1978; p.facing = 1; p.angle = -0.9;
    p.coins = 420; p.essence = 8; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 7; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 990; state.pet.y = 2022;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.pop = 80; state.village.gen = 3; state.village.research = 14;
    state.village.stock = { wheat: 7, timber: 9, iron: 6, crystal: 3, star: 1 };
    state.cable = { built: ['ember-windmill', 'shrine-tower'], ridden: ['ember-windmill'], rides: 3, fares: 96, fareT: 0, riding: null };
    state.festival.morale = 68;
    state.timeOfDay = 0.64;
    state.camera.x = 1310; state.camera.y = 1660; state.camera.zoom = 0.92;
  }
  if (name === 'aqueduct') {
    p.x = 1640; p.y = 1668; p.facing = 1; p.angle = -0.9;
    p.coins = 420; p.essence = 8; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 7; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 1560; state.pet.y = 1700;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.pop = 80; state.village.gen = 3; state.village.research = 14;
    state.village.stock = { wheat: 7, timber: 9, iron: 6, crystal: 3, star: 1 };
    state.aqua = { built: ['falls-berry', 'lake-pumpkin'], flowT: 0, earned: 88, watered: 3, surgeAt: 0 };
    state.festival.morale = 68;
    state.timeOfDay = 0.64;
    state.camera.x = 1800; state.camera.y = 1400; state.camera.zoom = 0.88;
  }
  if (name === 'orchard') {
    p.x = 2250; p.y = 1402; p.facing = -1; p.angle = -Math.PI / 2;
    p.coins = 420; p.essence = 8; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 7; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 2172; state.pet.y = 1436;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.pop = 84; state.village.gen = 3; state.village.research = 15;
    state.village.stock = { wheat: 8, timber: 9, iron: 5, crystal: 3, star: 1 };
    state.apiary = { built: ['ember-hive', 'sunflower-hive', 'berry-hive'],
      honey: { 'ember-hive': 0.6, 'sunflower-hive': 0.8, 'berry-hive': 0.4 }, jars: 5, earned: 118 };
    state.aqua = { built: ['falls-berry', 'riverbend-sunflower', 'lake-pumpkin'], flowT: 0, earned: 132, watered: 6, surgeAt: 0 };
    state.orchard = { planted: ['ember-apple', 'pine-grape', 'grove-pear', 'harbor-citrus'],
      age: { 'ember-apple': 1.5, 'pine-grape': 2.6, 'grove-pear': 3.9, 'harbor-citrus': 2.3 },
      fruit: { 'ember-apple': 0.55, 'pine-grape': 0.8, 'grove-pear': 1, 'harbor-citrus': 0.65 },
      crates: 7, harvests: 7, earned: 214, tendAt: 0 };
    state.festival.morale = 70;
    state.timeOfDay = 0.64;
    state.camera.x = 2250; state.camera.y = 1270; state.camera.zoom = 0.8;
  }
  if (name === 'ranch') {
    p.x = 1080; p.y = 1842; p.facing = -1; p.angle = -Math.PI / 2;
    p.coins = 460; p.essence = 8; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 7; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 1002; state.pet.y = 1876;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.pop = 88; state.village.gen = 3; state.village.research = 15;
    state.village.stock = { wheat: 8, timber: 9, iron: 5, crystal: 3, star: 1 };
    state.orchard = { planted: ['ember-apple', 'pine-grape', 'grove-pear'],
      age: { 'ember-apple': 1.5, 'pine-grape': 2.6, 'grove-pear': 3.9 },
      fruit: { 'ember-apple': 0.55, 'pine-grape': 0.8, 'grove-pear': 0.7 },
      crates: 7, harvests: 7, earned: 214, tendAt: 0 };
    state.ranch = { built: ['ember-sheep', 'pine-goat', 'grove-deer', 'steppe-horse'],
      herd: { 'ember-sheep': 10.6, 'pine-goat': 7.2, 'grove-deer': 9.4, 'steppe-horse': 6.8 },
      goods: { 'ember-sheep': 1, 'pine-goat': 0.5, 'grove-deer': 0.7, 'steppe-horse': 0.4 },
      baskets: 8, collects: 8, earned: 262, births: 21, feedAt: 0 };
    state.festival.morale = 72;
    state.timeOfDay = 0.64;
    state.balloon.x = 1620; state.balloon.y = 1420; // keep the E prompt on the sheepfold
    state.camera.x = 1080; state.camera.y = 1710; state.camera.zoom = 0.92;
  }
  if (name === 'mine') {
    p.x = 1850; p.y = 2052; p.facing = -1; p.angle = -Math.PI / 2;
    p.coins = 480; p.essence = 8; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 7; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 1772; state.pet.y = 2086;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.pop = 92; state.village.gen = 3; state.village.research = 15;
    state.village.stock = { wheat: 8, timber: 9, iron: 5, crystal: 3, star: 1 };
    state.ranch = { built: ['ember-sheep', 'harbor-duck'],
      herd: { 'ember-sheep': 9.2, 'harbor-duck': 8.6 },
      goods: { 'ember-sheep': 0.6, 'harbor-duck': 1 },
      baskets: 5, collects: 5, earned: 164, births: 11, feedAt: 0 };
    state.mine = { built: ['ember-iron', 'pine-copper', 'grove-amber', 'steppe-gold'],
      depth: { 'ember-iron': 3.6, 'pine-copper': 2.2, 'grove-amber': 4.4, 'steppe-gold': 1.8 },
      ore: { 'ember-iron': 1, 'pine-copper': 0.5, 'grove-amber': 0.7, 'steppe-gold': 0.4 },
      carts: 9, collects: 9, earned: 318, dug: 14, swingAt: 0 };
    state.festival.morale = 72;
    state.timeOfDay = 0.64;
    state.balloon.x = 1620; state.balloon.y = 1420; // keep the E prompt on the mine
    state.camera.x = 1850; state.camera.y = 1920; state.camera.zoom = 0.92;
  }
  if (name === 'meteo') {
    p.x = 2100; p.y = 2932; p.facing = -1; p.angle = -Math.PI / 2;
    p.coins = 480; p.essence = 8; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 7; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 2020; state.pet.y = 2966;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.pop = 96; state.village.gen = 3; state.village.research = 17;
    state.village.stock = { wheat: 8, timber: 9, iron: 5, crystal: 3, star: 1 };
    state.mine = { built: ['ember-iron', 'pine-copper'],
      depth: { 'ember-iron': 3.6, 'pine-copper': 2.2 },
      ore: { 'ember-iron': 0.6, 'pine-copper': 0.5 },
      carts: 9, collects: 9, earned: 318, dug: 14, swingAt: 0 };
    state.meteo = { built: ['amber-heat', 'pine-rain', 'grove-pollen', 'harbor-storm'],
      gauge: { 'amber-heat': 1, 'pine-rain': 0.55, 'grove-pollen': 0.7, 'harbor-storm': 0.4 },
      forecasts: 8, collects: 8, earned: 196, launched: 11, launchAt: 0, balloon: { id: 'amber-heat', t: 2.2 } };
    state.weather = 'rain';
    state.festival.morale = 72;
    state.timeOfDay = 0.64;
    state.balloon.x = 1620; state.balloon.y = 1420; // keep the E prompt on the station
    state.camera.x = 2100; state.camera.y = 3020; state.camera.zoom = 0.92;
  }
  if (name === 'resonance') {
    p.x = 1180; p.y = 2520; p.facing = -1; p.angle = -Math.PI / 2;
    p.coins = 480; p.essence = 8; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 7; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 1100; state.pet.y = 2556;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.pop = 96; state.village.gen = 3; state.village.research = 17;
    state.village.stock = { wheat: 8, timber: 9, iron: 5, crystal: 3, star: 1 };
    state.resonance = { mode: { 'vale-heart': 'overcharged', 'pine-heart': 'purified', 'grove-heart': 'purified' },
      tuned: 3, switches: 4, form: 'wisp', formSwitches: 6, poi: ['glimmer-0', 'glimmer-1', 'glimmer-2', 'glimmer-3', 'glimmer-4'] };
    state.festival.morale = 72;
    state.timeOfDay = 0.64;
    state.balloon.x = 1620; state.balloon.y = 1420;
    state.camera.x = 1180; state.camera.y = 2330; state.camera.zoom = 0.8;
  }
  if (name === 'tide') {
    p.x = 2352; p.y = 2096; p.facing = 1; p.angle = 0;
    p.coins = 480; p.essence = 8; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 7; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 2300; state.pet.y = 2146;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.pop = 96; state.village.gen = 3; state.village.research = 17;
    state.village.stock = { wheat: 8, timber: 9, iron: 5, crystal: 3, star: 1 };
    state.tide = { t: 52, cycles: 2, lens: true, lensUses: 3, echoes: ['echo-shrine', 'echo-circle'], crits: 6, pulseDodges: 4, sand: 0.62, warned: false, flow: 2, flowT: 0, flowX: 884, flowY: 2151, silences: 2, settles: 2, ambushes: 3 };
    state.festival.morale = 72;
    state.timeOfDay = 0.64;
    state.balloon.x = 1620; state.balloon.y = 1420;
    state.camera.x = 2414; state.camera.y = 2108; state.camera.zoom = 0.92;
  }
  if (name === 'weave') {
    p.x = 1750; p.y = 2472; p.facing = -1; p.angle = -Math.PI / 2;
    p.coins = 480; p.essence = 8; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 7; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 1670; state.pet.y = 2506;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.pop = 96; state.village.gen = 3; state.village.research = 17;
    state.village.stock = { wheat: 8, timber: 9, iron: 5, crystal: 3, star: 1 };
    state.ranch = { built: ['ember-sheep', 'pine-goat', 'crystal-moth'],
      herd: { 'ember-sheep': 9, 'pine-goat': 7, 'crystal-moth': 5 },
      goods: { 'ember-sheep': 0.6, 'pine-goat': 0.5, 'crystal-moth': 0.4 },
      baskets: 7, collects: 7, earned: 240, births: 12, feedAt: 0 };
    state.weave = { built: ['ember-wool', 'pine-linen', 'grove-silk', 'amber-carpet'],
      bolt: { 'ember-wool': 1, 'pine-linen': 0.55, 'grove-silk': 0.7, 'amber-carpet': 0.4 },
      bolts: 8, collects: 8, earned: 210, thrown: 13, throwAt: 0 };
    state.festival.morale = 72;
    state.timeOfDay = 0.64;
    state.balloon.x = 1620; state.balloon.y = 1420; // keep the E prompt on the loom
    state.camera.x = 1750; state.camera.y = 2560; state.camera.zoom = 0.92;
  }
  if (name === 'kiln') {
    p.x = 2050; p.y = 2672; p.facing = -1; p.angle = -Math.PI / 2;
    p.coins = 480; p.essence = 8; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 7; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 1970; state.pet.y = 2706;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.pop = 96; state.village.gen = 3; state.village.research = 17;
    state.village.stock = { wheat: 8, timber: 9, iron: 5, crystal: 3, star: 1 };
    state.mine = { built: ['ember-iron', 'pine-copper', 'grove-amber'],
      depth: { 'ember-iron': 3, 'pine-copper': 2, 'grove-amber': 2 },
      ore: { 'ember-iron': 0.6, 'pine-copper': 0.5, 'grove-amber': 0.4 },
      carts: 7, collects: 7, earned: 240, dug: 13, swingAt: 0 };
    state.aqua = { built: ['falls-berry', 'lake-pumpkin'], flowT: 0, earned: 90, watered: 5, surgeAt: 0 };
    state.kiln = { built: ['ember-kiln', 'pine-kiln', 'grove-kiln', 'harbor-kiln'],
      firing: { 'ember-kiln': 1, 'pine-kiln': 0.55, 'grove-kiln': 0.7, 'harbor-kiln': 0.4 },
      firings: 8, collects: 8, earned: 210, stoked: 13, stokeAt: 0 };
    state.festival.morale = 72;
    state.timeOfDay = 0.64;
    state.balloon.x = 1620; state.balloon.y = 1420; // keep the E prompt on the kiln
    state.camera.x = 2050; state.camera.y = 2760; state.camera.zoom = 0.92;
  }
  if (name === 'press') {
    p.x = 1180; p.y = 1272; p.facing = -1; p.angle = -Math.PI / 2;
    p.coins = 480; p.essence = 8; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 7; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 1100; state.pet.y = 1306;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.pop = 96; state.village.gen = 3; state.village.research = 17;
    state.village.stock = { wheat: 8, timber: 9, iron: 5, crystal: 3, star: 1 };
    state.weave = { built: ['ember-wool', 'pine-linen', 'grove-silk'],
      bolt: { 'ember-wool': 0.6, 'pine-linen': 0.5, 'grove-silk': 0.4 },
      bolts: 7, collects: 7, earned: 210, thrown: 13, throwAt: 0 };
    state.post = { carrying: null, delivered: 9, stamps: ['ember', 'pine', 'grove'], streak: 2, best: 4, earned: 160, pigeonT: 2 };
    state.press = { built: ['ember-press', 'pine-press', 'grove-press', 'harbor-press'],
      ream: { 'ember-press': 1, 'pine-press': 0.55, 'grove-press': 0.7, 'harbor-press': 0.4 },
      reams: 8, collects: 8, earned: 210, printed: 13, printAt: 0 };
    state.festival.morale = 72;
    state.timeOfDay = 0.64;
    state.balloon.x = 1620; state.balloon.y = 1420; // keep the E prompt on the press
    state.camera.x = 1180; state.camera.y = 1360; state.camera.zoom = 0.92;
  }
  if (name === 'glass') {
    p.x = 720; p.y = 1768; p.facing = -1; p.angle = -Math.PI / 2;
    p.coins = 480; p.essence = 8; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 7; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 640; state.pet.y = 1802;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.pop = 96; state.village.gen = 3; state.village.research = 17;
    state.village.stock = { wheat: 8, timber: 9, iron: 5, crystal: 3, star: 1 };
    state.kiln = { built: ['ember-kiln', 'pine-kiln', 'grove-kiln'],
      firing: { 'ember-kiln': 0.6, 'pine-kiln': 0.5, 'grove-kiln': 0.4 },
      firings: 7, collects: 7, earned: 210, stoked: 13, stokeAt: 0 };
    state.mine = { built: ['ember-iron', 'pine-copper'],
      depth: { 'ember-iron': 3, 'pine-copper': 2 },
      ore: { 'ember-iron': 0.6, 'pine-copper': 0.5 },
      carts: 9, collects: 9, earned: 240, dug: 15, swingAt: 0 };
    state.glass = { built: ['ember-glass', 'pine-glass', 'grove-glass', 'amber-glass'],
      crate: { 'ember-glass': 1, 'pine-glass': 0.55, 'grove-glass': 0.7, 'amber-glass': 0.4 },
      crates: 8, collects: 8, earned: 230, blown: 13, blowAt: 0 };
    state.festival.morale = 72;
    state.timeOfDay = 0.64;
    state.balloon.x = 1620; state.balloon.y = 1420; // keep the E prompt on the glassworks
    state.camera.x = 720; state.camera.y = 1690; state.camera.zoom = 0.92;
  }
  if (name === 'inn') {
    p.x = 1240; p.y = 2048; p.facing = -1; p.angle = -Math.PI / 2;
    p.coins = 480; p.essence = 8; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 5; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 1160; state.pet.y = 2082;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.pop = 96; state.village.gen = 3; state.village.research = 17;
    state.village.stock = { wheat: 8, timber: 9, iron: 5, crystal: 3, star: 1 };
    state.roads.paved = ['tower', 'harbor'];
    state.post.stamps = ['ember', 'pine', 'grove'];
    state.troupe.seen = ['ember', 'windmill'];
    state.inn = { built: ['ember-inn', 'pine-inn', 'grove-inn', 'harbor-inn'],
      guests: { 'ember-inn': 1, 'pine-inn': 0.55, 'grove-inn': 0.7, 'harbor-inn': 0.4 },
      stays: 8, collects: 8, earned: 230, rests: 13, restAt: 0 };
    state.festival.morale = 72;
    state.timeOfDay = 0.64;
    state.balloon.x = 1620; state.balloon.y = 1420; // keep the E prompt on the inn
    state.camera.x = 1240; state.camera.y = 1970; state.camera.zoom = 0.92;
  }
  if (name === 'saw') {
    p.x = 2080; p.y = 2588; p.facing = -1; p.angle = -Math.PI / 2;
    p.coins = 480; p.essence = 8; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 7; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 2000; state.pet.y = 2622;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.pop = 96; state.village.gen = 3; state.village.research = 17;
    state.village.stock = { wheat: 8, timber: 9, iron: 5, crystal: 3, star: 1 };
    state.orchard.planted = ['ember-apple', 'pine-grape', 'grove-pear'];
    state.mine.built = ['ember-iron', 'pine-copper'];
    state.roads.paved = ['tower', 'harbor'];
    state.saw = { built: ['pine-saw', 'ember-saw', 'grove-saw', 'harbor-saw'],
      pile: { 'grove-saw': 1, 'ember-saw': 0.55, 'pine-saw': 0.7, 'harbor-saw': 0.4 },
      piles: 8, collects: 8, earned: 230, fed: 13, feedAt: 0 };
    state.festival.morale = 72;
    state.timeOfDay = 0.42;
    state.balloon.x = 1620; state.balloon.y = 1420; // keep the E prompt on the sawmill
    state.camera.x = 2080; state.camera.y = 2510; state.camera.zoom = 0.92;
  }
  if (name === 'colossus') {
    p.coins = 480; p.essence = 8; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 7; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 2560; state.pet.y = 1620;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.pop = 96; state.village.gen = 3; state.village.research = 17;
    state.village.stock = { wheat: 8, timber: 9, iron: 5, crystal: 3, star: 1 };
    state.saw = { built: ['pine-saw', 'ember-saw', 'grove-saw'],
      pile: { 'grove-saw': 0.7, 'ember-saw': 0.55, 'pine-saw': 0.7 },
      piles: 8, collects: 8, earned: 230, fed: 13, feedAt: 0 };
    state.colossus = { x: 2620, y: 1960, wp: 7, facing: 1, phase: 1.1, riding: true,
      seen: true, rides: 3, bells: 4, bellAt: 0, shards: 6, shardT: 8, stepT: 0, printSide: 1,
      prints: [0, 1, 2, 3, 4, 5].map((i) => ({ x: 2620 - 150 - i * 135, y: 1994 + (i % 2 ? 26 : -8), t: i * 9, side: i % 2 ? -1 : 1 })),
      drops: [{ x: 2440, y: 2052, phase: 1.2 }, { x: 2280, y: 2010, phase: 3.4 }] };
    state.colossusNext = 'World Tree Grove';
    p.x = 2684; p.y = 1638; p.facing = 1; p.angle = -0.5;
    state.festival.morale = 72;
    state.timeOfDay = 0.66;
    state.balloon.x = 1620; state.balloon.y = 1420; // keep the E prompt on Tallow
    state.camera.x = 2620; state.camera.y = 1760; state.camera.zoom = 0.74;
  }
  if (name === 'dye') {
    p.x = 1980; p.y = 2228; p.facing = -1; p.angle = -Math.PI / 2;
    p.coins = 480; p.essence = 8; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 7; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 1900; state.pet.y = 2262;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.pop = 96; state.village.gen = 3; state.village.research = 17;
    state.village.stock = { wheat: 8, timber: 9, iron: 5, crystal: 3, star: 1 };
    state.weave.built = ['ember-wool', 'pine-linen', 'grove-silk'];
    state.orchard.planted = ['ember-apple', 'pine-grape'];
    state.dye = { built: ['pine-dye', 'amber-dye', 'harbor-dye', 'ember-dye'],
      vat: { 'ember-dye': 1, 'pine-dye': 0.55, 'amber-dye': 0.7, 'harbor-dye': 0.4 },
      cloths: 8, collects: 8, earned: 230, stirred: 13, stirAt: 0, worn: 'ember-dye' };
    syncDyeWorn();
    state.festival.morale = 72;
    state.timeOfDay = 0.42;
    state.balloon.x = 1620; state.balloon.y = 1420; // keep the E prompt on the dye works
    state.camera.x = 1980; state.camera.y = 2150; state.camera.zoom = 0.92;
  }
  if (name === 'chandle') {
    p.x = 820; p.y = 1876; p.facing = 1; p.angle = Math.PI / 2;
    p.coins = 480; p.essence = 8; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 7; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 740; state.pet.y = 2202;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.pop = 96; state.village.gen = 3; state.village.research = 17;
    state.village.stock = { wheat: 8, timber: 9, iron: 5, crystal: 3, star: 1 };
    state.apiary.built = ['ember-hive', 'berry-hive'];
    state.glass.built = ['ember-glass'];
    state.dye.built = ['ember-dye'];
    state.chandle = { built: ['pine-chandle', 'amber-chandle', 'harbor-chandle', 'ember-chandle'],
      dip: { 'ember-chandle': 1, 'pine-chandle': 0.55, 'amber-chandle': 0.7, 'harbor-chandle': 0.4 },
      crates: 8, collects: 8, earned: 230, dipped: 13, dipAt: 0 };
    syncCandleGlow();
    state.festival.morale = 72;
    state.timeOfDay = 0.66;
    state.balloon.x = 1620; state.balloon.y = 1420; // keep the E prompt on the chandlery
    state.camera.x = 820; state.camera.y = 1960; state.camera.zoom = 0.92;
  }
  if (name === 'tan') {
    p.x = 3460; p.y = 980; p.facing = 1; p.angle = Math.PI / 2; p.hurtCd = 999;
    p.coins = 480; p.essence = 8; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 7; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 3460; state.pet.y = 1010;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.pop = 96; state.village.gen = 3; state.village.research = 17;
    state.village.stock = { wheat: 8, timber: 9, iron: 5, crystal: 3, star: 1 };
    state.ranch.built = ['ember-sheep', 'pine-goat'];
    state.tan = { built: ['pine-tan', 'amber-tan', 'harbor-tan', 'star-tan'],
      cure: { 'star-tan': 1, 'pine-tan': 0.55, 'amber-tan': 0.7, 'harbor-tan': 0.4 },
      bundles: 8, collects: 8, earned: 230, scraped: 13, scrapeAt: 0 };
    state.festival.morale = 72;
    state.timeOfDay = 0.42;
    state.balloon.x = 1620; state.balloon.y = 1420; // keep the E prompt on the tannery
    state.camera.x = 3540; state.camera.y = 920; state.camera.zoom = 0.92;
  }
  if (name === 'brew') {
    p.x = 900; p.y = 1512; p.facing = 1; p.angle = Math.PI / 2; p.hurtCd = 999;
    p.coins = 480; p.essence = 8; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 7; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 820; state.pet.y = 1472;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.pop = 96; state.village.gen = 3; state.village.research = 17;
    state.village.stock = { wheat: 8, timber: 9, iron: 5, crystal: 3, star: 1 };
    state.orchard.planted = ['ember-apple', 'pine-grape'];
    state.apiary.built = ['ember-hive', 'berry-hive'];
    state.brew = { built: ['pine-brew', 'amber-brew', 'harbor-brew', 'ember-brew'],
      ferment: { 'ember-brew': 1, 'pine-brew': 0.55, 'amber-brew': 0.7, 'harbor-brew': 0.4 },
      barrels: 8, collects: 8, earned: 230, stirred: 13, stirAt: 0 };
    state.festival.morale = 72;
    state.timeOfDay = 0.42;
    state.balloon.x = 1620; state.balloon.y = 1420; // keep the E prompt on the brewery
    state.camera.x = 900; state.camera.y = 1380; state.camera.zoom = 0.92;
  }
  if (name === 'bath') {
    p.x = 2100; p.y = 1552; p.facing = 1; p.angle = Math.PI / 2; p.hurtCd = 999;
    p.coins = 480; p.essence = 8; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 5; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 2020; state.pet.y = 1512;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.pop = 96; state.village.gen = 3; state.village.research = 17;
    state.village.stock = { wheat: 8, timber: 9, iron: 5, crystal: 3, star: 1 };
    state.aqua.built = ['riverbend-sunflower', 'falls-berry'];
    state.kiln.built = ['ember-kiln', 'pine-kiln'];
    state.bath = { built: ['pine-bath', 'amber-bath', 'harbor-bath', 'grove-bath'],
      heat: { 'grove-bath': 1, 'pine-bath': 0.55, 'amber-bath': 0.7, 'harbor-bath': 0.4 },
      soaks: 8, collects: 8, earned: 230, stoked: 13, stokeAt: 0, mendT: 0 };
    state.festival.morale = 72;
    state.timeOfDay = 0.42;
    state.balloon.x = 1620; state.balloon.y = 1420; // keep the E prompt on the bathhouse
    state.camera.x = 2100; state.camera.y = 1420; state.camera.zoom = 0.92;
  }
  if (name === 'glasshouse') {
    p.x = 2400; p.y = 1122; p.facing = 1; p.angle = Math.PI / 2; p.hurtCd = 999;
    p.coins = 480; p.essence = 8; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 6; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 2320; state.pet.y = 1082;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.pop = 96; state.village.gen = 3; state.village.research = 17;
    state.village.stock = { wheat: 8, timber: 9, iron: 5, crystal: 3, star: 1 };
    state.glass.built = ['ember-glass', 'grove-glass'];
    state.aqua.built = ['riverbend-sunflower', 'falls-berry'];
    state.glasshouse = { built: ['pine-glasshouse', 'amber-glasshouse', 'harbor-glasshouse', 'grove-glasshouse'],
      grow: { 'grove-glasshouse': 1, 'pine-glasshouse': 0.55, 'amber-glasshouse': 0.7, 'harbor-glasshouse': 0.4 },
      crates: 7, collects: 7, earned: 210, misted: 12, mistAt: 0 };
    state.festival.morale = 72;
    state.timeOfDay = 0.42;
    state.balloon.x = 1620; state.balloon.y = 1420; // keep the E prompt on the glasshouse
    state.camera.x = 2400; state.camera.y = 990; state.camera.zoom = 0.92;
  }
  if (name === 'smoke') {
    p.x = 1700; p.y = 372; p.facing = 1; p.angle = Math.PI / 2; p.hurtCd = 999;
    p.coins = 480; p.essence = 8; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 6; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 1620; state.pet.y = 332;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.pop = 96; state.village.gen = 3; state.village.research = 17;
    state.village.stock = { wheat: 8, timber: 9, iron: 5, crystal: 3, star: 1 };
    state.saw.built = ['ember-saw', 'grove-saw'];
    state.smoke = { built: ['pine-smoke', 'amber-smoke', 'harbor-smoke', 'star-smoke'],
      cure: { 'star-smoke': 1, 'pine-smoke': 0.55, 'amber-smoke': 0.7, 'harbor-smoke': 0.4 },
      crates: 7, collects: 7, earned: 210, stoked: 12, stokeAt: 0 };
    state.festival.morale = 72;
    state.timeOfDay = 0.42;
    state.balloon.x = 1620; state.balloon.y = 1420; // keep the E prompt on the smokehouse
    state.camera.x = 1700; state.camera.y = 330; state.camera.zoom = 0.92;
  }
  if (name === 'bell') {
    p.x = 1072; p.y = 2450; p.facing = 1; p.angle = -Math.PI / 2; p.hurtCd = 999;
    p.coins = 480; p.essence = 8; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 6; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 946; state.pet.y = 2482;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.pop = 96; state.village.gen = 3; state.village.research = 17;
    state.village.stock = { wheat: 8, timber: 9, iron: 5, crystal: 3, star: 1 };
    state.mine.built = ['ember-iron', 'pine-copper'];
    state.bell = { built: ['pine-bell', 'amber-bell', 'harbor-bell', 'ember-bell'],
      tune: { 'ember-bell': 1, 'pine-bell': 0.55, 'amber-bell': 0.7, 'harbor-bell': 0.4 },
      peals: 7, collects: 7, earned: 210, swung: 12, swingAt: 0 };
    state.festival.morale = 72;
    state.timeOfDay = 0.42;
    state.balloon.x = 1620; state.balloon.y = 1420; // keep the E prompt on the bell tower
    state.camera.x = 1040; state.camera.y = 2400; state.camera.zoom = 0.92;
  }
  if (name === 'newyear') {
    p.x = 1222; p.y = 2750; p.facing = 1; p.angle = -Math.PI / 2; p.hurtCd = 999;
    p.coins = 480; p.essence = 8; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 6; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 1196; state.pet.y = 2782;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.pop = 96; state.village.gen = 3; state.village.research = 17;
    state.village.stock = { wheat: 8, timber: 9, iron: 5, crystal: 3, star: 1 };
    state.press.built = ['ember-press', 'grove-press'];
    state.newyear = { built: ['pine-sky', 'amber-sky', 'harbor-sky', 'ember-sky'],
      fill: { 'ember-sky': 1, 'pine-sky': 0.55, 'amber-sky': 0.7, 'harbor-sky': 0.4 },
      releases: 7, collects: 7, earned: 210, fanned: 12, fanAt: 0 };
    state.festival.morale = 72;
    state.timeOfDay = 0.8;
    state.balloon.x = 1620; state.balloon.y = 1420; // keep the E prompt on the terrace
    state.camera.x = 1190; state.camera.y = 2700; state.camera.zoom = 0.92;
  }
  if (name === 'kite') {
    p.x = 1878; p.y = 750; p.facing = 1; p.angle = -Math.PI / 2; p.hurtCd = 999;
    p.coins = 480; p.essence = 8; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 6; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 1852; state.pet.y = 782;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.pop = 96; state.village.gen = 3; state.village.research = 17;
    state.village.stock = { wheat: 8, timber: 9, iron: 5, crystal: 3, star: 1 };
    state.weave.built = ['ember-weave', 'grove-weave'];
    state.kite = { built: ['ember-kite', 'grove-kite', 'amber-kite', 'falls-kite'],
      fill: { 'falls-kite': 1, 'ember-kite': 0.55, 'amber-kite': 0.7, 'grove-kite': 0.4 },
      launches: 7, collects: 7, earned: 210, tugged: 12, tugAt: 0 };
    state.festival.morale = 72;
    state.timeOfDay = 0.42;
    state.balloon.x = 1620; state.balloon.y = 1420; // keep the E prompt on the kite field
    state.camera.x = 1960; state.camera.y = 620; state.camera.zoom = 0.8;
  }
  if (name === 'ice') {
    p.x = 1662; p.y = 1042; p.facing = 1; p.angle = -Math.PI / 2; p.hurtCd = 999;
    p.coins = 480; p.essence = 8; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 6; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 1636; state.pet.y = 1074;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.pop = 96; state.village.gen = 3; state.village.research = 17;
    state.village.stock = { wheat: 8, timber: 9, iron: 5, crystal: 3, star: 1 };
    state.saw.built = ['ember-saw', 'grove-saw'];
    state.ice = { built: ['ember-ice', 'pine-ice', 'grove-ice', 'falls-ice'],
      fill: { 'falls-ice': 1, 'ember-ice': 0.55, 'pine-ice': 0.7, 'grove-ice': 0.4 },
      collects: 7, earned: 210, sawn: 12, sawAt: 0 };
    state.festival.morale = 72;
    state.timeOfDay = 0.42;
    state.balloon.x = 1620; state.balloon.y = 1420; // keep the E prompt on the ice house
    state.camera.x = 1660; state.camera.y = 880; state.camera.zoom = 0.8;
  }
  if (name === 'town') {
    p.x = 1006; p.y = 918; p.facing = -1; p.angle = -2.4; p.coins = 240; p.essence = 6;
    p.fireflies = 15; p.level = 6; p.maxHp = 7; p.hp = 7; p.xp = 55;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 1052; state.pet.y = 884;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.outposts = ['pinewood', 'steppe']; state.village.wonders = ['library'];
    state.village.pop = 64; state.village.gen = 3; state.village.research = 12;
    state.village.stock = { wheat: 4, timber: 7, iron: 2, crystal: 3, star: 1 };
    state.trades = 4;
    state.timeOfDay = 0.66;
    state.camera.x = 980; state.camera.y = 752; state.camera.zoom = 0.9;
  }
  if (name === 'rocket') {
    p.x = 1045; p.y = 1855; p.facing = -1; p.angle = -2.2; p.coins = 520; p.essence = 14;
    p.fireflies = 18; p.level = 8; p.maxHp = 7; p.hp = 7; p.xp = 70;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 4; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 1000; state.pet.y = 1860;
    state.village.built = BUILDINGS.map((b) => b.id);
    state.village.pop = 92; state.village.launches = 1;
    state.village.rocket = { phase: 'liftoff', t: 2.6, alt: 175, count: 0 };
    state.balloon.x = 1620; state.balloon.y = 1500; state.balloon.alt = 1;
    state.timeOfDay = 0.7;
    for (let i = 0; i < 5; i++) launchFirework(884 + (i - 2) * 330, 1420);
    state.camera.x = 940; state.camera.y = 1800; state.camera.zoom = 0.68;
  }
  if (name === 'starfall') {
    p.x = 985; p.y = 1765; p.facing = 1; p.angle = -0.7; p.coins = 310; p.essence = 7;
    p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 7; p.xp = 60; p.shards = 6;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 940; state.pet.y = 1710;
    state.village.built = ['bakery', 'smithy', 'school', 'works'];
    state.village.outposts = ['pinewood', 'harbor'];
    state.village.pop = 78; state.village.gen = 3; state.village.research = 16;
    state.village.stock = { wheat: 6, timber: 8, iron: 3, crystal: 2, star: 2 };
    state.village.starfalls = 2; state.village.harvests = 9; state.trades = 4;
    state.starfall = { active: true, gathered: 1, craters: [
      { x: 1120, y: 1580, got: false, phase: 1.2 },
      { x: 2550, y: 700, got: false, phase: 3.4 },
      { x: 620, y: 2620, got: true, phase: 5.1 },
    ] };
    state.balloon.x = 1420; state.balloon.y = 1640; state.balloon.alt = 1;
    state.timeOfDay = 0.9; state.day = 4;
    state.camera.x = 1100; state.camera.y = 1680; state.camera.zoom = 0.86;
  }
  if (name === 'sky') {
    p.x = 1810; p.y = 1120; p.facing = 1; p.angle = -0.5; p.coins = 356; p.essence = 9;
    p.fireflies = 17; p.level = 7; p.maxHp = 7; p.hp = 7; p.xp = 48; p.shards = 6;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 1760; state.pet.y = 1080;
    state.village.built = ['bakery', 'smithy', 'school', 'works'];
    state.village.outposts = ['pinewood', 'harbor'];
    state.village.pop = 81; state.village.gen = 3; state.village.research = 19;
    state.village.stock = { wheat: 6, timber: 8, iron: 3, crystal: 5, star: 2 };
    state.skyLit = ['pine', 'sun', 'harbor'];
    state.balloon.boarded = true; state.balloon.x = p.x; state.balloon.y = p.y; state.balloon.alt = 1;
    state.timeOfDay = 0.72; state.day = 5;
    state.camera.x = 1900; state.camera.y = 960; state.camera.zoom = 0.8;
  }
  if (name === 'wonder') {
    p.x = 3950; p.y = 1850; p.facing = 1; p.angle = -0.5; p.coins = 420; p.essence = 9;
    p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 7; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 3905; state.pet.y = 1800;
    state.village.built = ['bakery', 'smithy', 'school', 'works'];
    state.village.outposts = ['pinewood', 'steppe'];
    state.village.wonders = ['gardens', 'library', 'lighthouse'];
    state.village.pop = 88; state.village.gen = 4; state.village.research = 23;
    state.village.stock = { wheat: 8, timber: 6, iron: 4, crystal: 3, star: 2 };
    state.village.harvests = 14; state.trades = 6;
    state.timeOfDay = 0.76; state.day = 6;
    state.camera.x = 3950; state.camera.y = 1810; state.camera.zoom = 0.95;
  }
  if (name === 'forge') {
    p.x = 1245; p.y = 2152; p.facing = 1; p.angle = -0.4; p.swing = 0.78;
    p.coins = 240; p.essence = 6; p.fireflies = 15; p.level = 6; p.maxHp = 7; p.hp = 7; p.xp = 55; p.gear = 2;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 1180; state.pet.y = 2100;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.outposts = ['pinewood']; state.village.pop = 64; state.village.gen = 3; state.village.research = 12;
    state.village.stock = { wheat: 6, timber: 8, iron: 4, crystal: 3, star: 2 };
    state.crafted = 6; state.cooked = ['stew', 'tart', 'roast']; state.cookIdx = 2;
    state.meal = { id: 'roast', name: 'Starfire Roast', icon: '🍖', buff: '+1 sword damage, full hearts', t: 88, total: 120 };
    caravans[0].s = 200; caravans[0].dir = 1; caravans[0].pause = 99; placeCaravan(caravans[0]);
    caravans[1].s = 2400; caravans[1].dir = 1; caravans[1].pause = 99; placeCaravan(caravans[1]);
    state.timeOfDay = 0.68; state.day = 5;
    state.camera.x = 1080; state.camera.y = 2085; state.camera.zoom = 0.92;
  }
  if (name === 'watch') {
    p.x = 955; p.y = 2245; p.facing = 1; p.angle = -0.9; p.swing = 0.8;
    p.coins = 310; p.essence = 8; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 6; p.xp = 60; p.gear = 2;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 900; state.pet.y = 2180;
    state.village.built = ['bakery', 'smithy', 'school'];
    state.village.outposts = ['pinewood']; state.village.pop = 72; state.village.gen = 3;
    state.village.research = 15; state.village.watch = true; state.village.sieges = 2; state.village.hearthHp = 8;
    state.village.stock = { wheat: 6, timber: 5, iron: 3, crystal: 2, star: 1 };
    state.siege = { active: true, wave: 2, queue: 3, spawnT: 99, killed: 5 };
    state.meal = { id: 'roast', name: 'Starfire Roast', icon: '🍖', buff: '+1 sword damage, full hearts', t: 80, total: 120 };
    const siegeKinds = ['vale', 'pinewood', 'grove', 'steppe'];
    mobs = [[745, 1945], [1045, 1965], [715, 2175], [1095, 2195]].map(([mx, my], i) => {
      const type = MOB_TYPES[siegeKinds[i]];
      return { ...type, name: 'Night ' + type.name, x: mx, y: my, hp: type.hp - 1, maxHp: type.hp,
        hurt: i === 0 ? 0.2 : 0, phase: i * 2.1, skillCd: 9, windup: 0, vx: 0, vy: 0, siege: true };
    });
    state.timeOfDay = 0.815; state.day = 6;
    state.camera.x = 884; state.camera.y = 2195; state.camera.zoom = 0.66;
  }
  if (name === 'tech') {
    p.x = 1006; p.y = 2050; p.facing = 1; p.angle = -0.4;
    p.coins = 340; p.essence = 9; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 7; p.xp = 58; p.gear = 2;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 950; state.pet.y = 2000;
    state.village.built = ['bakery', 'smithy', 'school', 'works'];
    state.village.outposts = ['pinewood', 'harbor']; state.village.wonders = ['library'];
    state.village.pop = 84; state.village.gen = 4; state.village.research = 14; state.village.science = 47;
    state.village.techs = ['agri', 'metal', 'carto', 'astro', 'irrigation'];
    state.village.stock = { wheat: 7, timber: 8, iron: 4, crystal: 3, star: 2 };
    state.village.harvests = 12; state.trades = 6; state.crafted = 6;
    state.timeOfDay = 0.66; state.day = 7;
    state.camera.x = 884; state.camera.y = 2085; state.camera.zoom = 0.9;
    state.techOpen = true;
  }
  if (name === 'talents') {
    p.x = 1006; p.y = 2050; p.facing = 1; p.angle = -0.4;
    p.coins = 386; p.essence = 9; p.fireflies = 18; p.level = 8; p.maxHp = 9; p.hp = 9; p.xp = 64; p.gear = 2;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 950; state.pet.y = 2000;
    state.village.built = ['bakery', 'smithy', 'school', 'works'];
    state.village.pop = 84; state.village.gen = 4;
    state.talents = ['keen', 'combo', 'heart', 'bright', 'swift'];
    state.timeOfDay = 0.66; state.day = 7;
    state.camera.x = 884; state.camera.y = 2085; state.camera.zoom = 0.9;
    state.talentOpen = true;
  }
  if (name === 'winter') {
    p.x = 1010; p.y = 2260; p.facing = -1; p.angle = -2.6;
    p.coins = 386; p.essence = 9; p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 7; p.xp = 64; p.shards = 6;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 960; state.pet.y = 2210;
    state.village.built = ['bakery', 'smithy', 'school', 'works'];
    state.village.outposts = ['pinewood', 'harbor']; state.village.watch = true; state.village.sieges = 3;
    state.village.pop = 84; state.village.gen = 4; state.village.research = 21;
    state.village.stock = { wheat: 9, timber: 6, iron: 4, crystal: 3, star: 3 };
    state.day = 8; state.seasonsSeen = [0, 1, 2, 3];
    state.seasonBanner = { season: seasonOf(8), t: 4.4 };
    state.timeOfDay = 0.64;
    state.camera.x = 900; state.camera.y = 2100; state.camera.zoom = 0.82;
    setObjective(884, 2057, 'Winter in Lantern Vale — four seasons, one village');
  }
  if (name === 'guild') {
    p.x = 1000; p.y = 1978; p.facing = 1; p.angle = -0.7; p.coins = 285; p.essence = 7;
    p.fireflies = 16; p.level = 7; p.maxHp = 7; p.hp = 7; p.xp = 60; p.gear = 2;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 930; state.pet.y = 1960;
    state.village.built = ['bakery', 'smithy', 'school', 'works'];
    state.village.outposts = ['pinewood', 'harbor']; state.village.pop = 84; state.village.gen = 4;
    state.village.research = 16; state.village.stock = { wheat: 7, timber: 6, iron: 4, crystal: 3, star: 2 };
    state.guild.done = 11; state.kills = 40; state.gathered = 18;
    state.guild.active = { ...BOUNTIES[0], need: 5, coins: 45, essence: 1, tier: 1, base: 35 };
    state.balloon.x = 1520; state.balloon.y = 1720;
    state.timeOfDay = 0.66; state.day = 6;
    state.camera.x = 980; state.camera.y = 1960; state.camera.zoom = 0.92;
  }
  if (name === 'dive') {
    p.x = 3450; p.y = 2750; p.facing = 1; p.angle = 0.4;
    p.coins = 298; p.essence = 8; p.fireflies = 15; p.level = 7; p.maxHp = 7; p.hp = 7; p.xp = 58; p.gear = 2;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.village.built = ['bakery', 'smithy', 'school', 'works'];
    state.village.outposts = ['harbor']; state.village.pop = 82; state.village.gen = 4;
    state.village.research = 17; state.village.stock = { wheat: 6, timber: 7, iron: 5, crystal: 4, star: 2 };
    state.relics = ['falls', 'bridge']; state.pearls = 4;
    state.achievements.pet = true; state.pet.x = 3400; state.pet.y = 2690;
    state.boat.x = 3710; state.boat.y = 2590; state.boat.boarded = false;
    state.dive = { active: true, air: 21, max: 30, site: 'gate', returnX: 3710, returnY: 2590, fromBoat: true };
    state.timeOfDay = 0.66; state.day = 6;
    state.camera.x = 3600; state.camera.y = 2720; state.camera.zoom = 0.92;
  }

  if (name === 'home') {
    p.x = 1712; p.y = 2748; p.facing = 1; p.angle = -0.5; p.coins = 412; p.essence = 8;
    p.fireflies = 17; p.level = 8; p.maxHp = 8; p.hp = 8; p.xp = 64; p.gear = 3;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 1662; state.pet.y = 2696;
    state.village.built = ['bakery', 'smithy', 'school', 'works'];
    state.village.outposts = ['pinewood', 'steppe']; state.village.watch = true; state.village.sieges = 3;
    state.village.pop = 96; state.village.gen = 4; state.village.research = 22;
    state.village.stock = { wheat: 9, timber: 7, iron: 5, crystal: 4, star: 2 };
    state.village.railway = true; state.village.rides = 4;
    state.home = { stage: 4, rests: 6, restedT: 150, gardenT: 20 };
    state.relics = ['gate', 'reef', 'bell', 'falls']; state.pearls = 7;
    state.skyLit = ['dawn', 'pine', 'crystal', 'sun'];
    state.horse.x = 1560; state.horse.y = 2785; state.horse.bond = 9;
    state.meal = { id: 'tart', name: 'Crystal Berry Tart', icon: '🥧', buff: '+50% XP, +2 hearts', t: 88, total: 120 };
    state.timeOfDay = 0.72; state.day = 9;
    state.camera.x = 1740; state.camera.y = 2600; state.camera.zoom = 0.95;
  }
  if (name === 'race') {
    p.x = 1330; p.y = 1560; p.facing = 1; p.angle = -0.7; p.coins = 210; p.essence = 5;
    p.fireflies = 14; p.level = 6; p.maxHp = 7; p.hp = 7; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.village.built = ['bakery', 'smithy', 'school']; state.village.pop = 72; state.village.gen = 3;
    state.cart.mounted = true; state.cart.x = p.x; state.cart.y = p.y; state.cart.facing = 1;
    state.race = { id: 'road', gate: 0, t: 3.2 };
    state.raceBest = { road: 29.6, river: 18.2 }; state.raceMedals = { road: 'silver', river: 'gold' };
    state.racesDone = 5;
    state.achievements.pet = true; state.pet.x = 1270; state.pet.y = 1500;
    state.timeOfDay = 0.58;
    state.camera.x = 1420; state.camera.y = 1440; state.camera.zoom = 0.92;
  }
  if (name === 'delve') {
    p.x = 1150; p.y = 540; p.facing = 1; p.angle = -1.2; p.coins = 260; p.essence = 6;
    p.fireflies = 15; p.level = 7; p.maxHp = 9; p.hp = 9; p.xp = 60; p.gear = 2;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.village.built = ['bakery', 'smithy', 'school']; state.village.pop = 80; state.village.gen = 3;
    state.delvesDone = { tomb: 1 }; state.delveClears = 1;
    state.achievements.pet = true; state.pet.x = 1096; state.pet.y = 506;
    state.timeOfDay = 0.68; state.day = 6;
    state.camera.x = 1150; state.camera.y = 560; state.camera.zoom = 0.88;
  }
  if (name === 'market') {
    p.x = 700; p.y = 2496; p.facing = 1; p.angle = -1.2; p.coins = 340; p.essence = 6;
    p.fireflies = 15; p.level = 7; p.maxHp = 9; p.hp = 9; p.xp = 60; p.gear = 2;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.village.built = ['bakery', 'smithy', 'school']; state.village.pop = 84; state.village.gen = 3;
    state.village.outposts = ['pinewood', 'steppe'];
    state.market = { idx: 0, cargo: { grain: 12 }, cost: { grain: 48 }, trades: 9, profit: 186, best: 74 };
    state.achievements.pet = true; state.pet.x = 646; state.pet.y = 2462;
    state.timeOfDay = 0.62; state.day = 5;
    state.camera.x = 700; state.camera.y = 2400; state.camera.zoom = 0.92;
  }

  if (name === 'lineage') {
    p.x = 340; p.y = 1804; p.facing = 1; p.angle = -1.2; p.coins = 340; p.essence = 6;
    p.fireflies = 15; p.level = 7; p.maxHp = 9; p.hp = 9; p.xp = 60; p.gear = 2;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.village.built = ['bakery', 'smithy', 'school']; state.village.pop = 96; state.village.gen = 4;
    state.village.stock = { wheat: 9, timber: 7, iron: 5, crystal: 4, star: 2 };
    state.lineage = { gens: { ember: 3, pine: 2, heights: 2, crystal: 1, harbor: 2, steppe: 1 }, births: 7, dividendT: 20, invested: 5 };
    state.achievements.pet = true; state.pet.x = 286; state.pet.y = 1770;
    state.timeOfDay = 0.62; state.day = 8;
    state.camera.x = 340; state.camera.y = 1870; state.camera.zoom = 0.92;
  }
  if (name === 'wildlife') {
    p.x = 980; p.y = 2520; p.facing = 1; p.angle = -0.7; p.coins = 210; p.essence = 5;
    p.fireflies = 14; p.level = 6; p.maxHp = 7; p.hp = 7; p.xp = 50; p.gear = 2;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.village.built = ['bakery', 'smithy', 'school']; state.village.pop = 88; state.village.gen = 4;
    state.wildlife = { seen: ['fox', 'frog', 'eagle'], sightings: 3 };
    animals.filter((a) => a.kind === 'deer').forEach((a, i) => {
      a.x = 1260 + i * 92; a.y = 2330 + (i % 2) * 64; a.tx = a.x; a.ty = a.y; a.facing = -1; a.wait = 9;
    });
    state.achievements.pet = true; state.pet.x = 930; state.pet.y = 2460;
    state.timeOfDay = 0.64; state.day = 6;
    state.camera.x = 1180; state.camera.y = 2400; state.camera.zoom = 0.95;
  }
  if (name === 'aurora') {
    p.x = 2900; p.y = 780; p.facing = 1; p.angle = -0.6; p.coins = 260; p.essence = 7;
    p.fireflies = 16; p.level = 7; p.maxHp = 8; p.hp = 8; p.xp = 55; p.gear = 2;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.village.built = ['bakery', 'smithy', 'school']; state.village.pop = 92; state.village.gen = 4;
    state.aurora = { wishes: 3, star: { t: 1.1, dur: 3.2, x: 0.3, y: 0.2, vx: 0.18, vy: 0.06 }, next: 20, blessing: '' };
    state.achievements.pet = true; state.pet.x = 2850; state.pet.y = 716;
    state.timeOfDay = 0.95; state.day = 8; state.season = seasonOf(8); state.weather = 'clear';
    state.camera.x = 2900; state.camera.y = 720; state.camera.zoom = 0.95;
  }

  if (name === 'power') {
    p.x = 1680; p.y = 1366; p.facing = 1; p.angle = -1.2; p.coins = 420; p.essence = 8;
    p.fireflies = 15; p.level = 7; p.maxHp = 9; p.hp = 9; p.xp = 60; p.gear = 2;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.village.built = ['bakery', 'smithy', 'school']; state.village.pop = 92; state.village.gen = 4;
    state.village.stock = { wheat: 9, timber: 9, iron: 7, crystal: 5, star: 2 };
    state.energy = { built: ['hydro', 'solar'], dividendT: 12, generated: 340 };
    state.achievements.pet = true; state.pet.x = 1626; state.pet.y = 1332;
    state.timeOfDay = 0.62; state.day = 8; state.weather = 'clear';
    state.camera.x = 1680; state.camera.y = 1250; state.camera.zoom = 0.88;
  }
  if (name === 'fleet') {
    p.x = 3523; p.y = 2492; p.facing = 1; p.angle = 0.6; p.coins = 460; p.essence = 7;
    p.fireflies = 16; p.level = 7; p.maxHp = 8; p.hp = 8; p.xp = 60; p.gear = 2;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.village.built = ['bakery', 'smithy', 'school']; state.village.pop = 96; state.village.gen = 4;
    state.village.outposts = ['pinewood', 'harbor']; state.village.wonders = ['lighthouse'];
    state.village.stock = { wheat: 9, timber: 12, iron: 8, crystal: 5, star: 2 };
    state.energy = { built: ['tidal'], dividendT: 9, generated: 210 };
    state.fleet = { built: ['ferry', 'pearl', 'amber'], idx: 0, away: { pearl: 41 }, ready: ['ferry'], voyages: 7, earned: 412 };
    state.achievements.pet = true; state.pet.x = 3470; state.pet.y = 2452;
    state.timeOfDay = 0.68; state.day = 9; state.weather = 'clear';
    state.camera.x = 3680; state.camera.y = 2640; state.camera.zoom = 0.82;
  }
  if (name === 'festival') {
    p.x = 1750; p.y = 2366; p.facing = 1; p.angle = -1.2; p.coins = 380; p.essence = 6;
    p.fireflies = 16; p.level = 7; p.maxHp = 8; p.hp = 7; p.xp = 60; p.gear = 2;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.village.built = ['bakery', 'smithy', 'school']; state.village.pop = 92; state.village.gen = 4;
    state.village.outposts = ['pinewood', 'harbor'];
    state.village.stock = { wheat: 9, timber: 8, iron: 5, crystal: 4, star: 2 };
    state.day = 15; state.season = seasonOf(15); // day 15: Ember Hearth Festival, autumn gold
    state.festival = { morale: 64, lit: [0, 1, 2], litDay: 15, doneDay: 0, feastDay: 0, celebrated: ['ember', 'pine', 'heights'], finales: 3, fireT: 4 };
    state.achievements.pet = true; state.pet.x = 1696; state.pet.y = 2330;
    state.timeOfDay = 0.72; state.weather = 'clear';
    state.camera.x = 1750; state.camera.y = 2120; state.camera.zoom = 0.92;
  }
  if (name === 'post') {
    p.x = 3300; p.y = 2092; p.facing = 1; p.angle = -1.2; p.coins = 390; p.essence = 6;
    p.fireflies = 16; p.level = 7; p.maxHp = 8; p.hp = 8; p.xp = 60; p.gear = 2;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.village.built = ['bakery', 'smithy', 'school']; state.village.pop = 94; state.village.gen = 4;
    state.village.outposts = ['pinewood', 'harbor'];
    state.village.stock = { wheat: 9, timber: 8, iron: 5, crystal: 4, star: 2 };
    state.post = { carrying: { from: 'ember', to: 'harbor', pay: 52, par: 9, t: 4 }, delivered: 5, stamps: ['ember', 'pine', 'grove'], streak: 1, best: 64, earned: 260, pigeonT: 99 };
    launchPigeon(POST_OFFICES[5], POST_OFFICES[3]);
    launchPigeon(POST_OFFICES[0], POST_OFFICES[5]);
    if (pigeons[0]) pigeons[0].t = pigeons[0].dur * 0.18;
    if (pigeons[1]) pigeons[1].t = pigeons[1].dur * 0.88;
    state.achievements.pet = true; state.pet.x = 3246; state.pet.y = 2056;
    state.timeOfDay = 0.64; state.day = 9; state.season = seasonOf(9); state.weather = 'clear';
    state.camera.x = 3300; state.camera.y = 2030; state.camera.zoom = 0.85;
  }
  if (name === 'colony') {
    p.x = 2720; p.y = 618; p.facing = 1; p.angle = -0.5; p.coins = 712; p.essence = 15;
    p.fireflies = 19; p.level = 9; p.maxHp = 8; p.hp = 8; p.xp = 72; p.gear = 3;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 8; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.achievements.pet = true; state.pet.x = 2668; state.pet.y = 566;
    state.village.built = BUILDINGS.map((b) => b.id);
    state.village.outposts = ['pinewood', 'harbor', 'steppe']; state.village.watch = true; state.village.sieges = 4;
    state.village.pop = 148; state.village.gen = 7; state.village.research = 31; state.village.launches = 5;
    state.village.stock = { wheat: 12, timber: 9, iron: 8, crystal: 9, star: 7 };
    state.village.railway = true; state.village.rides = 6;
    state.home = { stage: 4, rests: 6, restedT: 120, gardenT: 20 };
    state.colony = { stage: 4, supplyT: 34, supplies: 7 };
    state.skyLit = ['dawn', 'pine', 'crystal', 'harbor', 'sun'];
    state.relics = ['gate', 'reef', 'bell', 'falls', 'bridge', 'wreck']; state.pearls = 9;
    state.timeOfDay = 0.7; state.day = 12;
    state.camera.x = 2720; state.camera.y = 520; state.camera.zoom = 0.92;
  }
  if (name !== 'winter') questObjective();
  if (name === 'railway') {
    p.x = 1380; p.y = 2420; p.facing = 1; p.angle = -0.5; p.coins = 340; p.essence = 6;
    p.fireflies = 14; p.level = 6; p.maxHp = 7; p.hp = 7; p.xp = 60;
    state.discovered = LANDMARKS.map((l) => l.id);
    state.questIndex = 6; state.beaconLit = true; lanterns.forEach((l) => { l.lit = true; });
    state.village.built = ['bakery', 'smithy', 'school', 'works'];
    state.village.outposts = ['steppe', 'harbor']; state.village.pop = 86; state.village.gen = 3;
    state.village.railway = true; state.village.rides = 3; state.village.research = 14;
    state.village.stock = { wheat: 6, timber: 5, iron: 4, crystal: 2, star: 1 };
    train.s = RAIL_STATIONS[2].s - 430; train.dir = 1; train.pause = 0; train.stop = 1; placeTrain();
    p.x = 1480; p.y = 1960;
    state.achievements.pet = true; state.pet.x = 1440; state.pet.y = 1920;
    state.timeOfDay = 0.62;
    state.camera.x = 1660; state.camera.y = 1820; state.camera.zoom = 0.8;
  }
  if (name === 'map') setObjective(3519, 2516, QUESTS[3].hint);
  if (name === 'forge') setObjective(1335, 2095, 'Forge the Starforged Lantern Blade (2/3 gear) — cook, craft, conquer');
  if (name === 'watch') setObjective(884, 2057, 'Defend the hearthfire — Night Watch wave 2/3, 7 beasts left');
  if (name === 'wonder') setObjective(4250, 2250, 'Raise the four Great Works (3/4) — gardens, library, lighthouse, spire');
  if (name === 'tech') setObjective(580, 2380, 'Research the vale (5/8 techs) — stone age to rocketry');
  if (name === 'railway') setObjective(1610, 1470, 'Ride the Lantern Express — five stations, Steppe Town to Mist Harbor');
  if (name === 'guild') setObjective(1060, 1920, 'Adventurer Guild — claim the bounty, climb to S rank');
  if (name === 'dive') setObjective(3450, 2750, 'Dive the Sunken Lantern City — raise 6 relics (2/6), mind your air');
  if (name === 'home') setObjective(HOMESTEAD.x, HOMESTEAD.y, 'Your Starlight Estate (4/4) — rest, garden, trophy hall, tenants');
  if (name === 'race') raceObjective();
  if (name === 'colony') setObjective(STARPORT.x, STARPORT.y, 'Found the Moon Lantern City (colony 4/5)');
  if (name === 'market') setObjective(3580, 1240, '⚖ Haul 12× 🌾 Ember Grain to Crystal Exchange — buy low, sell where it is craved');
  if (name === 'lineage') setObjective(340, 1920, '🏮 Raise the Ember Bakers to Generation IV (lineages 11/30)');
  if (name === 'delve') setObjective(1150, 420, 'Delve the Rootbound Crypt 🗿 — 3 waves (delves 1/3 cleared)');
  if (name === 'wildlife') setObjective(1320, 2320, '🦌 Field journal — sight all 8 species (3/8)');
  if (name === 'power') setObjective(1680, 1240, '⚡ Raise the Windmill Ridge Turbines 🌀 (grid 2/5)');
  if (name === 'fleet') setObjective(FLEET_OFFICE.x, FLEET_OFFICE.y, '⛵ Unload the Dawn Ferry at the Fleet Office (fleet 3/5)');
  if (name === 'festival') setObjective(1750, 2250, '🎪 Ember Hearth Festival — light 5 lanterns (3/5), share the feast, morale 64');
  if (name === 'post') setObjective(3300, 1980, '📮 Deliver the sealed letter to Mist Harbor Post (52c · SWIFT · stamps 3/7)');
}

// Autosave: guarded localStorage, silently absent where storage is blocked.
const SAVE_KEY = 'lantern-vale-save-v1';
let saveTimer = 5;
function saveGame() {
  try {
    const p = state.player;
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      x: p.x, y: p.y, hp: p.hp, coins: p.coins, shards: p.shards, fireflies: p.fireflies,
      essence: p.essence, fish: p.fish, earned: p.earned, xp: p.xp, level: p.level, maxHp: p.maxHp, perfectDodges: p.perfectDodges, gear: p.gear || 0,
      meal: { ...state.meal }, crafted: state.crafted, cooked: [...state.cooked], cookIdx: state.cookIdx,
      achievements: state.achievements, talents: [...(state.talents || [])], chests: chests.map((c) => c.opened),
      questIndex: state.questIndex, questCount: state.questCount, beaconLit: state.beaconLit,
      lanterns: lanterns.map((l) => l.lit), discovered: state.discovered, sideDone: state.sideDone,
      waystones: state.waystones, goldenFish: state.goldenFish, trades: state.trades,
      caravans: caravans.map((c) => ({ s: Math.round(c.s), dir: c.dir, pause: Math.round(c.pause) })),
      sideQuest: state.sideQuest ? { npc: state.sideQuest.npc, base: state.sideQuest.base } : null,
      timeOfDay: state.timeOfDay, day: state.day, elapsed: state.elapsed, weather: state.weather, won: state.won,
      cart: { x: state.cart.x, y: state.cart.y, cargo: state.cart.cargo, mounted: state.cart.mounted },
      boat: { x: state.boat.x, y: state.boat.y, boarded: state.boat.boarded },
      balloon: { x: state.balloon.x, y: state.balloon.y, boarded: state.balloon.boarded },
      horse: { x: state.horse.x, y: state.horse.y, mounted: state.horse.mounted, bond: state.horse.bond },
      dragon: { x: state.dragon.x, y: state.dragon.y, riding: state.dragon.riding, tamed: state.dragon.tamed, bond: state.dragon.bond },
      village: { built: [...state.village.built], outposts: [...state.village.outposts], pop: state.village.pop, launches: state.village.launches,
        gen: state.village.gen, research: state.village.research, science: state.village.science || 0, techs: [...(state.village.techs || [])], harvests: state.village.harvests, starfalls: state.village.starfalls, wonders: [...(state.village.wonders || [])], watch: !!state.village.watch, sieges: state.village.sieges || 0, hearthHp: state.village.hearthHp, railway: !!state.village.railway, rides: state.village.rides || 0, stock: { ...state.village.stock } },
      fields: FIELDS.map((f) => Math.round(f.growth * 100) / 100),
      skyLit: [...state.skyLit], seasonsSeen: [...state.seasonsSeen],
      relics: [...state.relics], pearls: state.pearls,
      home: { stage: state.home.stage, rests: state.home.rests, restedT: Math.round(state.home.restedT), gardenT: Math.round(state.home.gardenT) },
      colony: { stage: state.colony.stage, supplyT: Math.round(state.colony.supplyT), supplies: state.colony.supplies },
      raceBest: { ...state.raceBest }, raceMedals: { ...state.raceMedals }, racesDone: state.racesDone,
      delvesDone: { ...state.delvesDone }, delveClears: state.delveClears,
      lineage: { gens: { ...state.lineage.gens }, births: state.lineage.births, invested: state.lineage.invested },
      wildlife: { seen: [...state.wildlife.seen], sightings: state.wildlife.sightings },
      aurora: { wishes: state.aurora.wishes },
      energy: { built: [...state.energy.built], generated: Math.round(state.energy.generated) },
      fleet: { built: [...state.fleet.built], idx: state.fleet.idx, away: { ...state.fleet.away }, ready: [...state.fleet.ready], voyages: state.fleet.voyages, earned: state.fleet.earned },
      festival: { morale: Math.round(state.festival.morale), lit: [...state.festival.lit], litDay: state.festival.litDay, doneDay: state.festival.doneDay, feastDay: state.festival.feastDay, celebrated: [...state.festival.celebrated], finales: state.festival.finales },
      post: { carrying: state.post.carrying ? { ...state.post.carrying, t: Math.round(state.post.carrying.t) } : null, delivered: state.post.delivered, stamps: [...state.post.stamps], streak: state.post.streak, best: state.post.best, earned: state.post.earned },
      roads: { paved: [...state.roads.paved], tolls: state.roads.tolls },
      museum: { wings: [...state.museum.wings], visitors: state.museum.visitors, earned: state.museum.earned, tourDay: state.museum.tourDay },
      troupe: { seen: [...state.troupe.seen], shows: state.troupe.shows, viewed: { ...state.troupe.viewed } },
      apiary: { built: [...state.apiary.built], honey: { ...state.apiary.honey }, jars: state.apiary.jars, earned: state.apiary.earned },
      cable: { built: [...state.cable.built], ridden: [...state.cable.ridden], rides: state.cable.rides, fares: state.cable.fares },
      aqua: { built: [...state.aqua.built], earned: state.aqua.earned, watered: state.aqua.watered },
      orchard: { planted: [...state.orchard.planted], age: { ...state.orchard.age }, fruit: { ...state.orchard.fruit }, crates: state.orchard.crates, harvests: state.orchard.harvests, earned: state.orchard.earned },
      ranch: { built: [...state.ranch.built], herd: { ...state.ranch.herd }, goods: { ...state.ranch.goods }, baskets: state.ranch.baskets, collects: state.ranch.collects, earned: state.ranch.earned, births: state.ranch.births },
      mine: { built: [...state.mine.built], depth: { ...state.mine.depth }, ore: { ...state.mine.ore }, carts: state.mine.carts, collects: state.mine.collects, earned: state.mine.earned, dug: state.mine.dug },
      meteo: { built: [...state.meteo.built], gauge: { ...state.meteo.gauge }, forecasts: state.meteo.forecasts, collects: state.meteo.collects, earned: state.meteo.earned, launched: state.meteo.launched },
      weave: { built: [...state.weave.built], bolt: { ...state.weave.bolt }, bolts: state.weave.bolts, collects: state.weave.collects, earned: state.weave.earned, thrown: state.weave.thrown },
      kiln: { built: [...state.kiln.built], firing: { ...state.kiln.firing }, firings: state.kiln.firings, collects: state.kiln.collects, earned: state.kiln.earned, stoked: state.kiln.stoked },
      press: { built: [...state.press.built], ream: { ...state.press.ream }, reams: state.press.reams, collects: state.press.collects, earned: state.press.earned, printed: state.press.printed },
      glass: { built: [...state.glass.built], crate: { ...state.glass.crate }, crates: state.glass.crates, collects: state.glass.collects, earned: state.glass.earned, blown: state.glass.blown },
      inn: { built: [...state.inn.built], guests: { ...state.inn.guests }, stays: state.inn.stays, collects: state.inn.collects, earned: state.inn.earned, rests: state.inn.rests },
      saw: { built: [...state.saw.built], pile: { ...state.saw.pile }, piles: state.saw.piles, collects: state.saw.collects, earned: state.saw.earned, fed: state.saw.fed },
      dye: { built: [...state.dye.built], vat: { ...state.dye.vat }, cloths: state.dye.cloths, collects: state.dye.collects, earned: state.dye.earned, stirred: state.dye.stirred, worn: state.dye.worn },
      chandle: { built: [...state.chandle.built], dip: { ...state.chandle.dip }, crates: state.chandle.crates, collects: state.chandle.collects, earned: state.chandle.earned, dipped: state.chandle.dipped },
      tan: { built: [...state.tan.built], cure: { ...state.tan.cure }, bundles: state.tan.bundles, collects: state.tan.collects, earned: state.tan.earned, scraped: state.tan.scraped },
      brew: { built: [...state.brew.built], ferment: { ...state.brew.ferment }, barrels: state.brew.barrels, collects: state.brew.collects, earned: state.brew.earned, stirred: state.brew.stirred },
      bath: { built: [...state.bath.built], heat: { ...state.bath.heat }, soaks: state.bath.soaks, collects: state.bath.collects, earned: state.bath.earned, stoked: state.bath.stoked },
      glasshouse: { built: [...state.glasshouse.built], grow: { ...state.glasshouse.grow }, crates: state.glasshouse.crates, collects: state.glasshouse.collects, earned: state.glasshouse.earned, misted: state.glasshouse.misted },
      smoke: { built: [...state.smoke.built], cure: { ...state.smoke.cure }, crates: state.smoke.crates, collects: state.smoke.collects, earned: state.smoke.earned, stoked: state.smoke.stoked },
      bell: { built: [...state.bell.built], tune: { ...state.bell.tune }, peals: state.bell.peals, collects: state.bell.collects, earned: state.bell.earned, swung: state.bell.swung },
      newyear: { built: [...state.newyear.built], fill: { ...state.newyear.fill }, releases: state.newyear.releases, collects: state.newyear.collects, earned: state.newyear.earned, fanned: state.newyear.fanned },
      kite: { built: [...state.kite.built], fill: { ...state.kite.fill }, launches: state.kite.launches, collects: state.kite.collects, earned: state.kite.earned, tugged: state.kite.tugged },
      ice: { built: [...state.ice.built], fill: { ...state.ice.fill }, collects: state.ice.collects, earned: state.ice.earned, sawn: state.ice.sawn },
      colossus: { x: state.colossus.x, y: state.colossus.y, wp: state.colossus.wp, seen: state.colossus.seen, rides: state.colossus.rides, bells: state.colossus.bells, shards: state.colossus.shards },
      resonance: { mode: { ...state.resonance.mode }, tuned: state.resonance.tuned, switches: state.resonance.switches, form: state.resonance.form, formSwitches: state.resonance.formSwitches, poi: [...state.resonance.poi] },
      tide: { cycles: state.tide.cycles, lensUses: state.tide.lensUses, echoes: [...state.tide.echoes], crits: state.tide.crits, pulseDodges: state.tide.pulseDodges, flow: state.tide.flow, silences: state.tide.silences, settles: state.tide.settles, ambushes: state.tide.ambushes },
      market: { idx: state.market.idx, cargo: { ...state.market.cargo }, cost: { ...state.market.cost }, trades: state.market.trades, profit: state.market.profit, best: state.market.best },
      guild: { done: state.guild.done, active: state.guild.active ? { id: state.guild.active.id, base: state.guild.active.base, need: state.guild.active.need, coins: state.guild.active.coins, essence: state.guild.active.essence, tier: state.guild.active.tier || 0 } : null }, kills: state.kills, gathered: state.gathered,
      taken: [loot.shards, loot.fireflies, loot.coins].map((arr) => arr.map((i) => i.taken)),
    }));
  } catch { /* storage unavailable: play on without saving */ }
}
function loadGame() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    const s = JSON.parse(raw), p = state.player;
    if (!s || !Number.isFinite(s.x) || !Number.isFinite(s.y) || !Array.isArray(s.lanterns) || !Array.isArray(s.taken)) return false;
    Object.assign(p, {
      x: clamp(s.x, 46, WORLD.w - 46), y: clamp(s.y, 70, WORLD.h - 40),
      maxHp: s.maxHp || 5, hp: clamp(s.hp || 5, 1, s.maxHp || 5),
      coins: s.coins || 0, shards: s.shards || 0, fireflies: s.fireflies || 0, perfectDodges: s.perfectDodges || 0,
      essence: s.essence || 0, fish: s.fish || 0, earned: s.earned || 0, xp: s.xp || 0, level: s.level || 1,
    });
    state.achievements = s.achievements || {};
    state.talents = Array.isArray(s.talents) ? [...new Set(s.talents.filter((id) => TALENTS.some((t) => t.id === id)))] : [];
    (s.chests || []).forEach((o, i) => { if (chests[i]) chests[i].opened = !!o; });
    state.questIndex = clamp(s.questIndex || 0, 0, QUESTS.length);
    state.questCount = s.questCount || 0;
    state.beaconLit = !!s.beaconLit;
    state.discovered = Array.isArray(s.discovered) && s.discovered.length ? s.discovered : ['village'];
    state.sideDone = s.sideDone || {};
    state.waystones = Array.isArray(s.waystones) ? s.waystones.filter((id) => WAYSTONES.some((w) => w.id === id)) : [];
    waystones.forEach((w) => { w.attuned = state.waystones.includes(w.id); });
    state.goldenFish = s.goldenFish || 0;
    p.gear = clamp(s.gear || 0, 0, GEAR.length);
    state.crafted = s.crafted || 0;
    state.cooked = Array.isArray(s.cooked) ? s.cooked.filter((id) => RECIPES.some((r) => r.id === id)) : [];
    state.cookIdx = clamp(s.cookIdx || 0, 0, RECIPES.length - 1);
    if (s.meal && RECIPES.some((r) => r.id === s.meal.id) && s.meal.t > 0) {
      const r = RECIPES.find((x) => x.id === s.meal.id);
      state.meal = { id: r.id, name: r.name, icon: r.icon, buff: r.buff, t: Math.min(s.meal.t, r.dur * 2.5), total: Math.max(r.dur, Math.min(s.meal.total || r.dur, r.dur * 2.5)) };
    }
    state.trades = s.trades || 0;
    if (Array.isArray(s.caravans)) s.caravans.forEach((sv, i) => {
      const c = caravans[i]; if (!c || !sv) return;
      c.s = clamp(Number.isFinite(sv.s) ? sv.s : c.s, 0, c.route.total);
      c.dir = sv.dir < 0 ? -1 : 1;
      c.pause = clamp(sv.pause || 0, 0, 16);
      placeCaravan(c);
    });
    if (s.sideQuest && SIDE_QUESTS[s.sideQuest.npc] && !state.sideDone[s.sideQuest.npc]) {
      state.sideQuest = { ...SIDE_QUESTS[s.sideQuest.npc], npc: s.sideQuest.npc, base: s.sideQuest.base || 0 };
    }
    savedTimeOfDay = Number.isFinite(s.timeOfDay) ? s.timeOfDay % 1 : 0.38;
    state.timeOfDay = savedTimeOfDay;
    state.day = s.day || 1;
    state.season = seasonOf(state.day);
    state.seasonsSeen = Array.isArray(s.seasonsSeen)
      ? [...new Set(s.seasonsSeen.filter((i) => i >= 0 && i < 4))] : [SEASONS.indexOf(state.season)];
    if (!state.seasonsSeen.includes(SEASONS.indexOf(state.season))) state.seasonsSeen.push(SEASONS.indexOf(state.season));
    state.elapsed = Number.isFinite(s.elapsed) ? s.elapsed : 0;
    state.weather = s.weather === 'rain' ? 'rain' : 'clear';
    state.won = !!s.won;
    state.pet.x = p.x; state.pet.y = p.y;
    s.lanterns.forEach((lit, i) => { if (lanterns[i]) lanterns[i].lit = !!lit; });
    if (s.cart) Object.assign(state.cart, { x: s.cart.x, y: s.cart.y, cargo: !!s.cart.cargo, mounted: !!s.cart.mounted });
    if (s.boat) Object.assign(state.boat, { x: s.boat.x, y: s.boat.y, boarded: !!s.boat.boarded });
    if (s.horse) Object.assign(state.horse, { x: s.horse.x, y: s.horse.y, mounted: !!s.horse.mounted, bond: s.horse.bond || 0 });
    if (s.village) { state.village.built = Array.isArray(s.village.built) ? s.village.built : []; state.village.pop = s.village.pop || 12; state.village.launches = s.village.launches || 0;
      state.village.outposts = Array.isArray(s.village.outposts) ? s.village.outposts.filter((id) => OUTPOSTS.some((o) => o.id === id)) : [];
      state.village.gen = s.village.gen || 1; state.village.research = s.village.research || 0;
      state.village.science = s.village.science ?? state.village.research;
      state.village.techs = Array.isArray(s.village.techs) ? s.village.techs.filter((id) => TECHS.some((t) => t.id === id)) : [];
      state.village.harvests = s.village.harvests || 0; state.village.starfalls = s.village.starfalls || 0;
      state.village.wonders = Array.isArray(s.village.wonders) ? s.village.wonders.filter((id) => WONDERS.some((w) => w.id === id)) : [];
      state.village.watch = !!s.village.watch; state.village.sieges = s.village.sieges || 0;
      state.village.hearthHp = clamp(s.village.hearthHp ?? 10, 0, 10);
      state.village.railway = !!s.village.railway; state.village.rides = s.village.rides || 0;
      if (s.village.stock) for (const k of Object.keys(state.village.stock)) state.village.stock[k] = s.village.stock[k] || 0; }
    state.kills = s.kills || 0; state.gathered = s.gathered || 0;
    state.raceBest = {}; state.raceMedals = {};
    if (s.raceBest) for (const r of RACES) if (Number.isFinite(s.raceBest[r.id])) state.raceBest[r.id] = clamp(s.raceBest[r.id], 1, 9999);
    if (s.raceMedals) for (const r of RACES) if (['gold', 'silver', 'bronze'].includes(s.raceMedals[r.id])) state.raceMedals[r.id] = s.raceMedals[r.id];
    state.racesDone = clamp(s.racesDone || 0, 0, 9999);
    state.delvesDone = {};
    if (s.delvesDone) for (const d of DELVES) if (Number.isFinite(s.delvesDone[d.id])) state.delvesDone[d.id] = clamp(s.delvesDone[d.id], 0, 999);
    state.delveClears = clamp(s.delveClears || 0, 0, 9999);
    if (s.market) {
      state.market = { idx: clamp(s.market.idx || 0, 0, GOODS.length - 1), cargo: {}, cost: {},
        trades: clamp(s.market.trades || 0, 0, 99999), profit: clamp(s.market.profit || 0, -99999, 999999),
        best: clamp(s.market.best || 0, 0, 99999) };
      for (const g of GOODS) {
        if (Number.isFinite(s.market.cargo && s.market.cargo[g.id])) state.market.cargo[g.id] = clamp(s.market.cargo[g.id], 0, 64);
        if (Number.isFinite(s.market.cost && s.market.cost[g.id])) state.market.cost[g.id] = clamp(s.market.cost[g.id], 0, 99999);
      }
    }
    if (s.lineage) {
      state.lineage = { gens: {}, births: clamp(s.lineage.births || 0, 0, 99999),
        dividendT: 0, invested: clamp(s.lineage.invested || 0, 0, 9999) };
      for (const f of FAMILIES)
        if (Number.isFinite(s.lineage.gens && s.lineage.gens[f.id]))
          state.lineage.gens[f.id] = clamp(s.lineage.gens[f.id], 1, 5);
    }
    if (s.home) state.home = { stage: clamp(s.home.stage || 0, 0, HOME_STAGES.length), rests: clamp(s.home.rests || 0, 0, 9999), restedT: clamp(s.home.restedT || 0, 0, 240), gardenT: clamp(s.home.gardenT || 0, 0, 45) };
    if (s.colony) state.colony = { stage: clamp(s.colony.stage || 0, 0, COLONY_MODULES.length), supplyT: clamp(s.colony.supplyT || 0, 0, 60), supplies: clamp(s.colony.supplies || 0, 0, 9999) };
    if (s.guild) {
      state.guild.done = clamp(s.guild.done || 0, 0, 999);
      const ga = s.guild.active, gd = ga && BOUNTIES.find((b) => b.id === ga.id);
      state.guild.active = gd ? { ...gd, base: ga.base || 0, need: clamp(ga.need || gd.need, 1, 999),
        coins: clamp(ga.coins || gd.coins, 0, 9999), essence: clamp(ga.essence ?? gd.essence, 0, 99), tier: ga.tier || 0 } : null;
    }
    if (s.wildlife) state.wildlife = {
      seen: Array.isArray(s.wildlife.seen) ? [...new Set(s.wildlife.seen.filter((id) => SPECIES.some((sp) => sp.id === id)))] : [],
      sightings: clamp(s.wildlife.sightings || 0, 0, 9999) };
    if (s.aurora) state.aurora.wishes = clamp(s.aurora.wishes || 0, 0, 9999);
    if (s.energy) state.energy = { built: Array.isArray(s.energy.built) ? [...new Set(s.energy.built.filter((id) => PLANTS.some((pl) => pl.id === id)))] : [], dividendT: 0, generated: clamp(s.energy.generated || 0, 0, 999999) };
    if (s.fleet) {
      state.fleet = { built: Array.isArray(s.fleet.built) ? [...new Set(s.fleet.built.filter((id) => SHIPS.some((sh) => sh.id === id)))] : [],
        idx: clamp(s.fleet.idx || 0, 0, SHIPS.length - 1), away: {}, ready: [], voyages: clamp(s.fleet.voyages || 0, 0, 99999), earned: clamp(s.fleet.earned || 0, 0, 999999) };
      for (const sh of SHIPS) if (state.fleet.built.includes(sh.id) && Number.isFinite(s.fleet.away && s.fleet.away[sh.id]))
        state.fleet.away[sh.id] = clamp(s.fleet.away[sh.id], 1, 999);
      state.fleet.ready = Array.isArray(s.fleet.ready) ? [...new Set(s.fleet.ready.filter((id) => state.fleet.built.includes(id) && !state.fleet.away[id]))] : [];
    }
    if (s.festival) {
      state.festival = { morale: clamp(s.festival.morale || 0, 0, 100),
        lit: Array.isArray(s.festival.lit) ? [...new Set(s.festival.lit.filter((i) => i >= 0 && i < 5))] : [],
        litDay: clamp(s.festival.litDay || 0, 0, 99999), doneDay: clamp(s.festival.doneDay || 0, 0, 99999),
        feastDay: clamp(s.festival.feastDay || 0, 0, 99999),
        celebrated: Array.isArray(s.festival.celebrated) ? [...new Set(s.festival.celebrated.filter((id) => FESTIVALS.some((f) => f.id === id)))] : [],
        finales: clamp(s.festival.finales || 0, 0, 99999), fireT: 0 };
    }
    if (s.post) {
      const c = s.post.carrying;
      state.post = {
        carrying: c && postById(c.from) && postById(c.to) && c.from !== c.to
          ? { from: c.from, to: c.to, pay: clamp(c.pay || 20, 1, 9999), par: clamp(c.par || 60, 1, 9999), t: clamp(c.t || 0, 0, 99999) } : null,
        delivered: clamp(s.post.delivered || 0, 0, 99999),
        stamps: Array.isArray(s.post.stamps) ? [...new Set(s.post.stamps.filter((id) => POST_OFFICES.some((o) => o.id === id)))] : [],
        streak: clamp(s.post.streak || 0, 0, 9999), best: clamp(s.post.best || 0, 0, 99999),
        earned: clamp(s.post.earned || 0, 0, 999999), pigeonT: 2 };
    }
    state.skyLit = Array.isArray(s.skyLit) ? s.skyLit.filter((id) => SKY_ISLES.some((i) => i.id === id)) : [];
    state.relics = Array.isArray(s.relics) ? s.relics.filter((id) => DIVE_SITES.some((d) => d.id === id)) : [];
    state.pearls = clamp(s.pearls || 0, 0, 9999);
    if (Array.isArray(s.fields)) s.fields.forEach((g, i) => { if (FIELDS[i] && Number.isFinite(g)) FIELDS[i].growth = clamp(g, 0, 1); });
    if (s.roads) state.roads = {
      paved: Array.isArray(s.roads.paved) ? [...new Set(s.roads.paved.filter((id) => HIGHWAYS.some((h) => h.id === id)))] : [],
      tolls: clamp(s.roads.tolls || 0, 0, 99999) };
    if (s.troupe) {
      state.troupe.seen = Array.isArray(s.troupe.seen) ? [...new Set(s.troupe.seen.filter((id) => TROUPE_STOPS.some((t) => t.id === id)))] : [];
      state.troupe.shows = clamp(s.troupe.shows || 0, 0, 99999);
      state.troupe.viewed = (s.troupe.viewed && typeof s.troupe.viewed === 'object') ? s.troupe.viewed : {};
    }
    if (s.apiary) state.apiary = {
      built: Array.isArray(s.apiary.built) ? [...new Set(s.apiary.built.filter((id) => APIARIES.some((a) => a.id === id)))] : [],
      honey: (s.apiary.honey && typeof s.apiary.honey === 'object') ? s.apiary.honey : {},
      jars: clamp(s.apiary.jars || 0, 0, 99999), earned: clamp(s.apiary.earned || 0, 0, 999999) };
    if (s.cable) state.cable = {
      built: Array.isArray(s.cable.built) ? [...new Set(s.cable.built.filter((id) => CABLEWAYS.some((l) => l.id === id)))] : [],
      ridden: Array.isArray(s.cable.ridden) ? [...new Set(s.cable.ridden.filter((id) => CABLEWAYS.some((l) => l.id === id)))] : [],
      rides: clamp(s.cable.rides || 0, 0, 99999), fares: clamp(s.cable.fares || 0, 0, 999999), fareT: 0, riding: null };
    if (s.aqua) state.aqua = {
      built: Array.isArray(s.aqua.built) ? [...new Set(s.aqua.built.filter((id) => AQUEDUCTS.some((l) => l.id === id)))] : [],
      earned: clamp(s.aqua.earned || 0, 0, 999999), watered: clamp(s.aqua.watered || 0, 0, 99999), flowT: 0, surgeAt: 0 };
    if (s.orchard) state.orchard = {
      planted: Array.isArray(s.orchard.planted) ? [...new Set(s.orchard.planted.filter((id) => ORCHARDS.some((o) => o.id === id)))] : [],
      age: (s.orchard.age && typeof s.orchard.age === 'object') ? s.orchard.age : {},
      fruit: (s.orchard.fruit && typeof s.orchard.fruit === 'object') ? s.orchard.fruit : {},
      crates: clamp(s.orchard.crates || 0, 0, 99999), harvests: clamp(s.orchard.harvests || 0, 0, 99999),
      earned: clamp(s.orchard.earned || 0, 0, 999999), tendAt: 0 };
    if (s.ranch) state.ranch = {
      built: Array.isArray(s.ranch.built) ? [...new Set(s.ranch.built.filter((id) => RANCHES.some((r) => r.id === id)))] : [],
      herd: (s.ranch.herd && typeof s.ranch.herd === 'object') ? s.ranch.herd : {},
      goods: (s.ranch.goods && typeof s.ranch.goods === 'object') ? s.ranch.goods : {},
      baskets: clamp(s.ranch.baskets || 0, 0, 99999), collects: clamp(s.ranch.collects || 0, 0, 99999),
      earned: clamp(s.ranch.earned || 0, 0, 999999), births: clamp(s.ranch.births || 0, 0, 99999), feedAt: 0 };
    if (s.mine) state.mine = {
      built: Array.isArray(s.mine.built) ? [...new Set(s.mine.built.filter((id) => MINES.some((m) => m.id === id)))] : [],
      depth: (s.mine.depth && typeof s.mine.depth === 'object') ? s.mine.depth : {},
      ore: (s.mine.ore && typeof s.mine.ore === 'object') ? s.mine.ore : {},
      carts: clamp(s.mine.carts || 0, 0, 99999), collects: clamp(s.mine.collects || 0, 0, 99999),
      earned: clamp(s.mine.earned || 0, 0, 999999), dug: clamp(s.mine.dug || 0, 0, 99999), swingAt: 0 };
    if (s.meteo) state.meteo = {
      built: Array.isArray(s.meteo.built) ? [...new Set(s.meteo.built.filter((id) => METEO_STATIONS.some((m) => m.id === id)))] : [],
      gauge: (s.meteo.gauge && typeof s.meteo.gauge === 'object') ? s.meteo.gauge : {},
      forecasts: clamp(s.meteo.forecasts || 0, 0, 99999), collects: clamp(s.meteo.collects || 0, 0, 99999),
      earned: clamp(s.meteo.earned || 0, 0, 999999), launched: clamp(s.meteo.launched || 0, 0, 99999),
      launchAt: 0, balloon: null };
    if (s.weave) state.weave = {
      built: Array.isArray(s.weave.built) ? [...new Set(s.weave.built.filter((id) => WEAVE_SHOPS.some((w) => w.id === id)))] : [],
      bolt: (s.weave.bolt && typeof s.weave.bolt === 'object') ? s.weave.bolt : {},
      bolts: clamp(s.weave.bolts || 0, 0, 99999), collects: clamp(s.weave.collects || 0, 0, 99999),
      earned: clamp(s.weave.earned || 0, 0, 999999), thrown: clamp(s.weave.thrown || 0, 0, 99999),
      throwAt: 0 };
    if (s.kiln) state.kiln = {
      built: Array.isArray(s.kiln.built) ? [...new Set(s.kiln.built.filter((id) => KILNS.some((k) => k.id === id)))] : [],
      firing: (s.kiln.firing && typeof s.kiln.firing === 'object') ? s.kiln.firing : {},
      firings: clamp(s.kiln.firings || 0, 0, 99999), collects: clamp(s.kiln.collects || 0, 0, 99999),
      earned: clamp(s.kiln.earned || 0, 0, 999999), stoked: clamp(s.kiln.stoked || 0, 0, 99999),
      stokeAt: 0 };
    if (s.press) state.press = {
      built: Array.isArray(s.press.built) ? [...new Set(s.press.built.filter((id) => PRESSES.some((k) => k.id === id)))] : [],
      ream: (s.press.ream && typeof s.press.ream === 'object') ? s.press.ream : {},
      reams: clamp(s.press.reams || 0, 0, 99999), collects: clamp(s.press.collects || 0, 0, 99999),
      earned: clamp(s.press.earned || 0, 0, 999999), printed: clamp(s.press.printed || 0, 0, 99999),
      printAt: 0 };
    if (s.glass) state.glass = {
      built: Array.isArray(s.glass.built) ? [...new Set(s.glass.built.filter((id) => GLASSWORKS.some((k) => k.id === id)))] : [],
      crate: (s.glass.crate && typeof s.glass.crate === 'object') ? s.glass.crate : {},
      crates: clamp(s.glass.crates || 0, 0, 99999), collects: clamp(s.glass.collects || 0, 0, 99999),
      earned: clamp(s.glass.earned || 0, 0, 999999), blown: clamp(s.glass.blown || 0, 0, 99999),
      blowAt: 0 };
    if (s.inn) state.inn = {
      built: Array.isArray(s.inn.built) ? [...new Set(s.inn.built.filter((id) => INNS.some((k) => k.id === id)))] : [],
      guests: (s.inn.guests && typeof s.inn.guests === 'object') ? s.inn.guests : {},
      stays: clamp(s.inn.stays || 0, 0, 99999), collects: clamp(s.inn.collects || 0, 0, 99999),
      earned: clamp(s.inn.earned || 0, 0, 999999), rests: clamp(s.inn.rests || 0, 0, 99999),
      restAt: 0 };
    if (s.saw) state.saw = {
      built: Array.isArray(s.saw.built) ? [...new Set(s.saw.built.filter((id) => SAWMILLS.some((k) => k.id === id)))] : [],
      pile: (s.saw.pile && typeof s.saw.pile === 'object') ? s.saw.pile : {},
      piles: clamp(s.saw.piles || 0, 0, 99999), collects: clamp(s.saw.collects || 0, 0, 99999),
      earned: clamp(s.saw.earned || 0, 0, 999999), fed: clamp(s.saw.fed || 0, 0, 99999),
      feedAt: 0 };
    if (s.dye) state.dye = {
      built: Array.isArray(s.dye.built) ? [...new Set(s.dye.built.filter((id) => DYE_WORKS.some((k) => k.id === id)))] : [],
      vat: (s.dye.vat && typeof s.dye.vat === 'object') ? s.dye.vat : {},
      cloths: clamp(s.dye.cloths || 0, 0, 99999), collects: clamp(s.dye.collects || 0, 0, 99999),
      earned: clamp(s.dye.earned || 0, 0, 999999), stirred: clamp(s.dye.stirred || 0, 0, 99999),
      stirAt: 0, worn: DYE_WORKS.some((k) => k.id === s.dye.worn) ? s.dye.worn : '' };
    syncDyeWorn();
    if (s.chandle) state.chandle = {
      built: Array.isArray(s.chandle.built) ? [...new Set(s.chandle.built.filter((id) => CHANDLERIES.some((k) => k.id === id)))] : [],
      dip: (s.chandle.dip && typeof s.chandle.dip === 'object') ? s.chandle.dip : {},
      crates: clamp(s.chandle.crates || 0, 0, 99999), collects: clamp(s.chandle.collects || 0, 0, 99999),
      earned: clamp(s.chandle.earned || 0, 0, 999999), dipped: clamp(s.chandle.dipped || 0, 0, 99999),
      dipAt: 0 };
    syncCandleGlow();
    if (s.tan) state.tan = {
      built: Array.isArray(s.tan.built) ? [...new Set(s.tan.built.filter((id) => TANNERIES.some((k) => k.id === id)))] : [],
      cure: (s.tan.cure && typeof s.tan.cure === 'object') ? s.tan.cure : {},
      bundles: clamp(s.tan.bundles || 0, 0, 99999), collects: clamp(s.tan.collects || 0, 0, 99999),
      earned: clamp(s.tan.earned || 0, 0, 999999), scraped: clamp(s.tan.scraped || 0, 0, 99999),
      scrapeAt: 0 };
    if (s.brew) state.brew = {
      built: Array.isArray(s.brew.built) ? [...new Set(s.brew.built.filter((id) => BREWERIES.some((k) => k.id === id)))] : [],
      ferment: (s.brew.ferment && typeof s.brew.ferment === 'object') ? s.brew.ferment : {},
      barrels: clamp(s.brew.barrels || 0, 0, 99999), collects: clamp(s.brew.collects || 0, 0, 99999),
      earned: clamp(s.brew.earned || 0, 0, 999999), stirred: clamp(s.brew.stirred || 0, 0, 99999),
      stirAt: 0 };
    if (s.bath) state.bath = {
      built: Array.isArray(s.bath.built) ? [...new Set(s.bath.built.filter((id) => BATHHOUSES.some((k) => k.id === id)))] : [],
      heat: (s.bath.heat && typeof s.bath.heat === 'object') ? s.bath.heat : {},
      soaks: clamp(s.bath.soaks || 0, 0, 99999), collects: clamp(s.bath.collects || 0, 0, 99999),
      earned: clamp(s.bath.earned || 0, 0, 999999), stoked: clamp(s.bath.stoked || 0, 0, 99999),
      stokeAt: 0, mendT: 0,
    };
    if (s.glasshouse) state.glasshouse = {
      built: Array.isArray(s.glasshouse.built) ? [...new Set(s.glasshouse.built.filter((id) => GLASSHOUSES.some((k) => k.id === id)))] : [],
      grow: (s.glasshouse.grow && typeof s.glasshouse.grow === 'object') ? s.glasshouse.grow : {},
      crates: clamp(s.glasshouse.crates || 0, 0, 99999), collects: clamp(s.glasshouse.collects || 0, 0, 99999),
      earned: clamp(s.glasshouse.earned || 0, 0, 999999), misted: clamp(s.glasshouse.misted || 0, 0, 99999),
      mistAt: 0,
    };
    if (s.smoke) state.smoke = {
      built: Array.isArray(s.smoke.built) ? [...new Set(s.smoke.built.filter((id) => SMOKEHOUSES.some((k) => k.id === id)))] : [],
      cure: (s.smoke.cure && typeof s.smoke.cure === 'object') ? s.smoke.cure : {},
      crates: clamp(s.smoke.crates || 0, 0, 99999), collects: clamp(s.smoke.collects || 0, 0, 99999),
      earned: clamp(s.smoke.earned || 0, 0, 999999), stoked: clamp(s.smoke.stoked || 0, 0, 99999),
      stokeAt: 0,
    };
    if (s.bell) state.bell = {
      built: Array.isArray(s.bell.built) ? [...new Set(s.bell.built.filter((id) => BELL_TOWERS.some((k) => k.id === id)))] : [],
      tune: (s.bell.tune && typeof s.bell.tune === 'object') ? s.bell.tune : {},
      peals: clamp(s.bell.peals || 0, 0, 99999), collects: clamp(s.bell.collects || 0, 0, 99999),
      earned: clamp(s.bell.earned || 0, 0, 999999), swung: clamp(s.bell.swung || 0, 0, 99999),
      swingAt: 0,
    };
    if (s.newyear) state.newyear = {
      built: Array.isArray(s.newyear.built) ? [...new Set(s.newyear.built.filter((id) => SKY_LANTERNS.some((k) => k.id === id)))] : [],
      fill: (s.newyear.fill && typeof s.newyear.fill === 'object') ? s.newyear.fill : {},
      releases: clamp(s.newyear.releases || 0, 0, 99999), collects: clamp(s.newyear.collects || 0, 0, 99999),
      earned: clamp(s.newyear.earned || 0, 0, 999999), fanned: clamp(s.newyear.fanned || 0, 0, 99999),
      fanAt: 0,
    };
    if (s.kite) state.kite = {
      built: Array.isArray(s.kite.built) ? [...new Set(s.kite.built.filter((id) => KITE_FIELDS.some((k) => k.id === id)))] : [],
      fill: (s.kite.fill && typeof s.kite.fill === 'object') ? s.kite.fill : {},
      launches: clamp(s.kite.launches || 0, 0, 99999), collects: clamp(s.kite.collects || 0, 0, 99999),
      earned: clamp(s.kite.earned || 0, 0, 999999), tugged: clamp(s.kite.tugged || 0, 0, 99999),
      tugAt: 0,
    };
    if (s.ice) state.ice = {
      built: Array.isArray(s.ice.built) ? [...new Set(s.ice.built.filter((id) => ICE_HOUSES.some((k) => k.id === id)))] : [],
      fill: (s.ice.fill && typeof s.ice.fill === 'object') ? s.ice.fill : {},
      collects: clamp(s.ice.collects || 0, 0, 99999),
      earned: clamp(s.ice.earned || 0, 0, 999999), sawn: clamp(s.ice.sawn || 0, 0, 99999),
      sawAt: 0,
    };
    if (s.colossus) Object.assign(state.colossus, {
      x: clamp(s.colossus.x || 1250, 80, WORLD.w - 80), y: clamp(s.colossus.y || 2280, 120, WORLD.h - 60),
      wp: clamp(s.colossus.wp || 1, 0, COLOSSUS_ROUTE.length - 1), riding: false, prints: [], drops: [],
      seen: !!s.colossus.seen, rides: clamp(s.colossus.rides || 0, 0, 99999),
      bells: clamp(s.colossus.bells || 0, 0, 99999), shards: clamp(s.colossus.shards || 0, 0, 99999) });
    if (s.resonance) state.resonance = {
      mode: (s.resonance.mode && typeof s.resonance.mode === 'object') ? s.resonance.mode : {},
      tuned: clamp(s.resonance.tuned || 0, 0, 7), switches: clamp(s.resonance.switches || 0, 0, 99999),
      form: s.resonance.form === 'wisp' ? 'wisp' : 'ember',
      formSwitches: clamp(s.resonance.formSwitches || 0, 0, 99999),
      poi: Array.isArray(s.resonance.poi) ? s.resonance.poi.filter((id) => typeof id === 'string') : [] };
    if (s.tide) state.tide = { t: 0, lens: false, sand: 1, warned: false, flowT: 0, flowX: 884, flowY: 2151,
      cycles: clamp(s.tide.cycles || 0, 0, 99999), lensUses: clamp(s.tide.lensUses || 0, 0, 99999),
      echoes: Array.isArray(s.tide.echoes) ? s.tide.echoes.filter((id) => typeof id === 'string') : [],
      crits: clamp(s.tide.crits || 0, 0, 99999), pulseDodges: clamp(s.tide.pulseDodges || 0, 0, 99999),
      flow: clamp(s.tide.flow || 0, 0, 4), silences: clamp(s.tide.silences || 0, 0, 99999),
      settles: clamp(s.tide.settles || 0, 0, 99999), ambushes: clamp(s.tide.ambushes || 0, 0, 99999) };
    if (s.museum) state.museum = {
      wings: Array.isArray(s.museum.wings) ? [...new Set(s.museum.wings.filter((id) => MUSEUM_WINGS.some((w) => w.id === id)))] : [],
      visitors: clamp(s.museum.visitors || 0, 0, 999999), earned: clamp(s.museum.earned || 0, 0, 999999),
      dividendT: 0, tourDay: clamp(s.museum.tourDay || 0, 0, 99999) };
    if (s.dragon) Object.assign(state.dragon, { x: s.dragon.x, y: s.dragon.y, riding: !!s.dragon.riding, tamed: !!s.dragon.tamed, bond: s.dragon.bond || 0, alt: s.dragon.riding ? 1 : 0 });
    if (s.balloon) Object.assign(state.balloon, { x: s.balloon.x, y: s.balloon.y, boarded: !!s.balloon.boarded, alt: s.balloon.boarded ? 1 : 0 });
    state.dive.active = false;
    if (!state.boat.boarded && isWater(p.x, p.y) && !onBridgeOrDock(p.x, p.y)) {
      const dry = findDrySpot(p.x, p.y, 40, 260, 16) || { x: 884, y: 2151 };
      p.x = dry.x; p.y = dry.y;
    }
    state.camera.x = p.x; state.camera.y = p.y;
    [loot.shards, loot.fireflies, loot.coins].forEach((arr, k) =>
      arr.forEach((item, i) => { item.taken = !!(s.taken[k] && s.taken[k][i]); }));
    return true;
  } catch { return false; }
}

const shot = new URLSearchParams(location.search).get('shot');
const hadSave = !shot && loadGame();
if (shot) applyShot(shot); else questObjective();

// ---- Main loop ----
let last = performance.now();
function frame(nowMs) {
  requestAnimationFrame(frame);
  const dt = clamp((nowMs - last) / 1000, 0, 0.05);
  last = nowMs;
  const time = nowMs / 1000;
  if (!state.started) {
    // Title backdrop: a slow pan from the village toward the windmill.
    const t = (Math.sin(time * 0.07) + 1) / 2;
    state.camera.x = lerp(952, 1530, t); state.camera.y = lerp(1938, 1496, t);
    state.camera.zoom = 0.92;
    state.timeOfDay = 0.6;
    for (const n of npcs) n.walkPhase += dt * 2;
    if (input.pressed.has('Enter') || input.pressed.has('Space') || input.clicked) {
      state.started = true;
      state.timeOfDay = hadSave ? savedTimeOfDay : 0.38;
      state.camera.x = state.player.x; state.camera.y = state.player.y; state.camera.zoom = 1;
      sfx('quest');
      toast(hadSave ? 'Welcome back, lantern-bearer. Progress restored.' : 'Quest: speak with Elder Mira', 3.6);
      document.getElementById('status').textContent = 'Lantern Vale started. Quest: speak with Elder Mira in Ember Village.';
    }
  } else if (!shot || !state.mapOpen) {
    update(dt, time);
  } else {
    updateMusic(false);
  }
  render(time);
  input.endFrame();
}
requestAnimationFrame(frame);
