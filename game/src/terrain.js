// Terrain painter: pre-renders the whole valley once (meadows, river, lake,
// roads, fields, shore, snowline) so the frame loop only blits a window of it.
import { WORLD, ROADS, RIVER, LAKE, ISLE, LANDMARKS, ZONES, inWaterGeo } from './world-data.js';
import { makeNoise, makeRng, rngRange, clamp } from './random.js';

function smoothPath(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
  }
  ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
}

export function buildTerrain() {
  const c = document.createElement('canvas');
  c.width = WORLD.w; c.height = WORLD.h;
  const ctx = c.getContext('2d');
  const noise = makeNoise(4242);
  const rng = makeRng(1357);

  // Base meadow: layered noise patches from deep green to sunlit yellow-green.
  const grad = ctx.createLinearGradient(0, 0, WORLD.w, WORLD.h);
  grad.addColorStop(0, '#7fb85c'); grad.addColorStop(0.45, '#69a84f');
  grad.addColorStop(0.75, '#5d9c52'); grad.addColorStop(1, '#4f9159');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, WORLD.w, WORLD.h);
  for (let i = 0; i < 5600; i++) {
    const x = rng() * WORLD.w, y = rng() * WORLD.h;
    const n = noise(x / 260, y / 260);
    const r = rngRange(rng, 26, 110);
    ctx.fillStyle = n > 0.62 ? 'rgba(196,220,120,0.20)' : n < 0.38 ? 'rgba(46,104,58,0.20)' : 'rgba(120,180,92,0.16)';
    ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.62, rng() * 3, 0, Math.PI * 2); ctx.fill();
  }
  // Colour script washes: each region's 60% base tinted over the
  // meadow, its 30% support as a darker landform ring, its 10%
  // accent only as sparse flecks — interaction colour stays rare.
  const hexA = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; };
  for (const z of ZONES) {
    let zg = ctx.createRadialGradient(z.x, z.y, 60, z.x, z.y, z.r);
    zg.addColorStop(0, hexA(z.script.base, 0.34)); zg.addColorStop(1, hexA(z.script.base, 0));
    ctx.fillStyle = zg; ctx.fillRect(z.x - z.r, z.y - z.r, z.r * 2, z.r * 2);
    zg = ctx.createRadialGradient(z.x, z.y, z.r * 0.55, z.x, z.y, z.r);
    zg.addColorStop(0, hexA(z.script.support, 0)); zg.addColorStop(0.8, hexA(z.script.support, 0.16)); zg.addColorStop(1, hexA(z.script.support, 0));
    ctx.fillStyle = zg; ctx.fillRect(z.x - z.r, z.y - z.r, z.r * 2, z.r * 2);
    ctx.fillStyle = hexA(z.script.accent, 0.5);
    for (let i = 0; i < 90; i++) {
      const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * z.r * 0.85;
      const x = z.x + Math.cos(a) * d, y = z.y + Math.sin(a) * d * 0.8;
      if (inWaterGeo(x, y)) continue;
      ctx.beginPath(); ctx.arc(x, y, rngRange(rng, 2, 4.5), 0, Math.PI * 2); ctx.fill();
    }
  }
  // Dry golden east, cool pine-shadow west.
  let g2 = ctx.createRadialGradient(3995, 850, 60, 3995, 850, 1200);
  g2.addColorStop(0, 'rgba(222,196,120,0.55)'); g2.addColorStop(1, 'rgba(222,196,120,0)');
  ctx.fillStyle = g2; ctx.fillRect(2550, 0, 1870, 2210);
  g2 = ctx.createRadialGradient(442, 714, 60, 442, 714, 1150);
  g2.addColorStop(0, 'rgba(52,110,84,0.5)'); g2.addColorStop(1, 'rgba(52,110,84,0)');
  ctx.fillStyle = g2; ctx.fillRect(0, 0, 1700, 1955);

  // Crop fields near the village and windmill: striped gold and green plots.
  const fields = [[425,2414,460,260,0.2],[1615,1666,400,230,-0.15],[1054,2584,430,245,0.1],[2856,2108,460,260,-0.2],[700,2900,420,240,0.12],[3300,1750,380,220,-0.1]];
  for (const [fx, fy, fw, fh, rot] of fields) {
    ctx.save(); ctx.translate(fx, fy); ctx.rotate(rot);
    ctx.fillStyle = 'rgba(201,169,78,0.13)'; ctx.fillRect(-fw / 2, -fh / 2, fw, fh);
    for (let i = -fw / 2; i < fw / 2; i += 18) {
      ctx.fillStyle = (i / 18) % 2 ? 'rgba(146,110,40,0.10)' : 'rgba(232,200,110,0.09)';
      ctx.fillRect(i, -fh / 2, 9, fh);
    }
    // Feathered edge: the field melts into meadow instead of sitting on it.
    ctx.strokeStyle = 'rgba(96,72,34,0.10)'; ctx.lineWidth = 22; ctx.strokeRect(-fw / 2, -fh / 2, fw, fh);
    ctx.restore();
  }

  // Northern snowline and the mountain silhouettes behind the falls.
  const snow = ctx.createLinearGradient(0, 0, 0, 560);
  snow.addColorStop(0, 'rgba(240,246,250,0.95)'); snow.addColorStop(0.7, 'rgba(226,238,244,0.55)'); snow.addColorStop(1, 'rgba(226,238,244,0)');
  ctx.fillStyle = snow; ctx.fillRect(0, 0, WORLD.w, 560);
  for (let i = 0; i < 15; i++) {
    const mx = 120 + i * 300 + rngRange(rng, -30, 30), mh = rngRange(rng, 230, 420), mw = rngRange(rng, 240, 380);
    ctx.fillStyle = i % 2 ? '#7d8fa3' : '#6d8098';
    ctx.beginPath(); ctx.moveTo(mx - mw / 2, 480); ctx.lineTo(mx, 480 - mh); ctx.lineTo(mx + mw / 2, 480); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.beginPath(); ctx.moveTo(mx - mw * 0.18, 480 - mh * 0.66); ctx.lineTo(mx, 480 - mh); ctx.lineTo(mx + mw * 0.18, 480 - mh * 0.66);
    ctx.lineTo(mx + mw * 0.07, 480 - mh * 0.58); ctx.lineTo(mx, 480 - mh * 0.66); ctx.lineTo(mx - mw * 0.07, 480 - mh * 0.58);
    ctx.closePath(); ctx.fill();
  }

  // Shore sand, then lake and river water with a lighter heart.
  ctx.fillStyle = '#e6d29a';
  ctx.beginPath(); ctx.ellipse(LAKE.x, LAKE.y, LAKE.rx + 34, LAKE.ry + 30, 0, 0, Math.PI * 2); ctx.fill();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = '#e6d29a'; ctx.lineWidth = 118; smoothPath(ctx, RIVER); ctx.stroke();
  const water = ctx.createLinearGradient(1530, 340, 4080, 3060);
  water.addColorStop(0, '#57b6cf'); water.addColorStop(0.5, '#3d97bd'); water.addColorStop(1, '#2f7fae');
  ctx.fillStyle = water;
  ctx.beginPath(); ctx.ellipse(LAKE.x, LAKE.y, LAKE.rx, LAKE.ry, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = water; ctx.lineWidth = 92; smoothPath(ctx, RIVER); ctx.stroke();
  ctx.strokeStyle = 'rgba(190,235,245,0.55)'; ctx.lineWidth = 34; smoothPath(ctx, RIVER); ctx.stroke();
  ctx.fillStyle = 'rgba(190,235,245,0.35)';
  ctx.beginPath(); ctx.ellipse(LAKE.x - 60, LAKE.y - 40, LAKE.rx * 0.62, LAKE.ry * 0.55, -0.2, 0, Math.PI * 2); ctx.fill();

  // Lantern Isle: sand ring, grass heart, a lantern pole for night sailors.
  ctx.fillStyle = '#e6d29a';
  ctx.beginPath(); ctx.ellipse(ISLE.x, ISLE.y, ISLE.rx + 22, ISLE.ry + 18, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#8fc46a';
  ctx.beginPath(); ctx.ellipse(ISLE.x, ISLE.y, ISLE.rx, ISLE.ry, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#a8d47e';
  ctx.beginPath(); ctx.ellipse(ISLE.x - 30, ISLE.y - 22, ISLE.rx * 0.62, ISLE.ry * 0.58, -0.2, 0, Math.PI * 2); ctx.fill();

  // Roads: dark edge, sandy body, pale centre wear, stepping stones.
  for (const road of ROADS) {
    ctx.strokeStyle = 'rgba(122,94,54,0.8)'; ctx.lineWidth = 52; smoothPath(ctx, road); ctx.stroke();
    ctx.strokeStyle = '#d9bd85'; ctx.lineWidth = 38; smoothPath(ctx, road); ctx.stroke();
    ctx.strokeStyle = 'rgba(246,232,188,0.92)'; ctx.lineWidth = 34; smoothPath(ctx, road); ctx.stroke();
  }
  for (let i = 0; i < 1700; i++) {
    const road = ROADS[Math.floor(rng() * ROADS.length)];
    const seg = Math.floor(rng() * (road.length - 1)), t = rng();
    const x = road[seg][0] + (road[seg + 1][0] - road[seg][0]) * t + rngRange(rng, -14, 14);
    const y = road[seg][1] + (road[seg + 1][1] - road[seg][1]) * t + rngRange(rng, -10, 10);
    ctx.fillStyle = 'rgba(160,130,84,0.5)';
    ctx.beginPath(); ctx.ellipse(x, y, rngRange(rng, 3, 8), rngRange(rng, 2, 5), rng() * 3, 0, Math.PI * 2); ctx.fill();
  }

  // Village and harbor plazas: warm packed earth discs under the buildings.
  for (const id of ['village', 'harbor']) {
    const l = LANDMARKS.find((m) => m.id === id);
    const pg = ctx.createRadialGradient(l.x, l.y, 30, l.x, l.y, 430);
    pg.addColorStop(0, 'rgba(224,196,140,0.85)'); pg.addColorStop(1, 'rgba(224,196,140,0)');
    ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(l.x, l.y, 430, 0, Math.PI * 2); ctx.fill();
  }
  // Grass tufts everywhere on dry land for texture at walking scale.
  ctx.strokeStyle = 'rgba(52,116,58,0.55)'; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 5200; i++) {
    const x = rng() * WORLD.w, y = rng() * WORLD.h, h = rngRange(rng, 5, 11);
    if (isWater(x, y)) continue;
    ctx.moveTo(x, y); ctx.lineTo(x - 3, y - h); ctx.moveTo(x + 3, y); ctx.lineTo(x + 5, y - h * 0.8);
  }
  ctx.stroke();
  return c;
}

export function buildMinimap(terrain, w = 436, h = 320) {
  const m = document.createElement('canvas');
  m.width = w; m.height = h;
  m.getContext('2d').drawImage(terrain, 0, 0, w, h);
  return m;
}

// Single shared water geometry: identical truth for terrain, scatter, and collision.
export const isWater = inWaterGeo;
export function onRoad(x, y) {
  for (const road of ROADS) {
    for (let i = 0; i < road.length - 1; i++) {
      const [ax, ay] = road[i], [bx, by] = road[i + 1];
      const dx = bx - ax, dy = by - ay;
      const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1);
      if (Math.hypot(x - (ax + dx * t), y - (ay + dy * t)) < 26) return true;
    }
  }
  return false;
}
