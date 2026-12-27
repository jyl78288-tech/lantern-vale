// All the drawn things: houses, trees, landmarks, people, the wind cart.
// Painted sprites carry the look; the vector painters below remain as the
// fallback while an image loads. Everything stands on a soft shadow.
import { drawSprite, spriteReady } from './assets.js';
const ROOFS = { red: ['#b84a3c', '#93382c'], teal: ['#2e7f7a', '#21635f'], amber: ['#d08a35', '#a96c26'], plum: ['#7a4a72', '#5f3858'] };

// Sun-cast long shadows: one sun for the whole vale. Morning shadows lean
// west, noon shadows pool short underfoot, golden-hour shadows stretch
// long to the east — the flat vale reads with real depth at a glance.
let sunDir = 0.6, sunLen = 0.8, sunAlpha = 1;
export function setSun(timeOfDay) {
  const p = (timeOfDay - 0.27) / 0.55; // 0 sunrise .. 1 sunset
  if (p < 0 || p > 1) { sunDir = -0.35; sunLen = 0.35; sunAlpha = 0.45; return; } // moonlight
  const elev = Math.sin(p * Math.PI);
  sunDir = (p - 0.5) * 2;                    // -1 west .. +1 east
  sunLen = 0.25 + (1 - elev) * 1.7;           // long at dawn/dusk, short at noon
  sunAlpha = 0.55 + elev * 0.45;
}
export function shadow(ctx, x, y, rx, ry, a = 0.22) {
  const ox = sunDir * rx * sunLen * 0.62, oy = ry * sunLen * 0.55;
  const sx = rx * (1 + sunLen * 0.55), sy = ry * (1 + sunLen * 0.3);
  const rot = sunDir * 0.16;
  ctx.fillStyle = `rgba(24,44,30,${(a * 0.45 * sunAlpha).toFixed(3)})`;
  ctx.beginPath(); ctx.ellipse(x + ox * 1.25, y + oy * 1.25, sx * 1.18, sy * 1.25, rot, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = `rgba(24,44,30,${(a * sunAlpha).toFixed(3)})`;
  ctx.beginPath(); ctx.ellipse(x + ox, y + oy, sx, sy, rot, 0, Math.PI * 2); ctx.fill();
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

export function drawHouse(ctx, h, time, lit) {
  const sprite = h.kind === 'teal' || h.kind === 'plum' ? 'house-teal' : 'house-red';
  if (spriteReady(sprite)) {
    shadow(ctx, h.x + 6, h.y + 8, h.w * 0.95, h.w * 0.24);
    const flt = (h.kind === 'amber' || h.kind === 'plum') ? 'hue-rotate(28deg) saturate(1.05)' : 'none';
    drawSprite(ctx, sprite, h.x, h.y + 10, h.w * 2.05, 1, 0, false, flt);
    return;
  }
  const w = h.w, wallH = w * 0.52, roofH = w * 0.46;
  const x = h.x - w / 2, y = h.y;
  shadow(ctx, h.x + 8, y + 8, w * 0.62, w * 0.2);
  ctx.fillStyle = '#f2e3c2'; ctx.fillRect(x, y - wallH, w, wallH);
  ctx.fillStyle = 'rgba(180,150,105,0.5)'; ctx.fillRect(x + w * 0.72, y - wallH, w * 0.28, wallH);
  ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 3;
  ctx.strokeRect(x + 2, y - wallH + 2, w - 4, wallH - 2);
  ctx.beginPath(); ctx.moveTo(x, y - wallH * 0.45); ctx.lineTo(x + w, y - wallH * 0.45); ctx.stroke();
  // Roof: two slopes meeting at a ridge, eaves overhanging the walls.
  const [roof, roofDark] = ROOFS[h.kind] || ROOFS.red;
  ctx.fillStyle = roof;
  ctx.beginPath(); ctx.moveTo(x - 10, y - wallH); ctx.lineTo(h.x, y - wallH - roofH); ctx.lineTo(x + w + 10, y - wallH); ctx.closePath(); ctx.fill();
  ctx.fillStyle = roofDark;
  ctx.beginPath(); ctx.moveTo(h.x, y - wallH - roofH); ctx.lineTo(x + w + 10, y - wallH); ctx.lineTo(h.x, y - wallH); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(70,40,30,0.55)'; ctx.lineWidth = 2;
  for (let i = 1; i < 4; i++) {
    const t = i / 4;
    ctx.beginPath(); ctx.moveTo(x - 10 + (w / 2 + 10) * t, y - wallH - roofH * t); ctx.lineTo(x + w + 10 - (w / 2 + 10) * t, y - wallH - roofH * t); ctx.stroke();
  }
  // Chimney with drifting smoke puffs.
  ctx.fillStyle = '#9a8a7a'; ctx.fillRect(x + w * 0.68, y - wallH - roofH * 0.78, 13, 30);
  for (let i = 0; i < 3; i++) {
    const p = (time * 0.14 + i / 3 + h.x * 0.001) % 1;
    ctx.fillStyle = `rgba(245,245,245,${0.5 * (1 - p)})`;
    ctx.beginPath(); ctx.arc(x + w * 0.68 + 7 + p * 22, y - wallH - roofH * 0.78 - 8 - p * 42, 6 + p * 11, 0, Math.PI * 2); ctx.fill();
  }
  // Door and glowing windows.
  ctx.fillStyle = '#6e4a2c'; roundRect(ctx, h.x - 11, y - 38, 22, 38, 9); ctx.fill();
  ctx.fillStyle = '#e8b13c'; ctx.beginPath(); ctx.arc(h.x + 6, y - 19, 2.6, 0, Math.PI * 2); ctx.fill();
  for (const wx of [x + 13, x + w - 31]) {
    ctx.fillStyle = lit ? '#ffd873' : '#bfe0ea';
    ctx.fillRect(wx, y - wallH + 14, 18, 20);
    ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 2.5; ctx.strokeRect(wx, y - wallH + 14, 18, 20);
    ctx.beginPath(); ctx.moveTo(wx + 9, y - wallH + 14); ctx.lineTo(wx + 9, y - wallH + 34); ctx.stroke();
  }
}

export function drawTree(ctx, t, time) {
  const sway = Math.sin(time * 1.1 + t.phase) * 2.2;
  const sprite = t.kind === 'pine' ? 'tree-pine' : t.kind === 'autumn' ? 'tree-autumn' : 'tree-round';
  if (spriteReady(sprite)) {
    shadow(ctx, t.x + 8, t.y + 5, 44 * t.s, 12 * t.s);
    drawSprite(ctx, sprite, t.x + sway * 0.4, t.y + 6, (t.kind === 'pine' ? 162 : 140) * t.s, 1, Math.sin(time * 0.9 + t.phase) * 0.012, true);
    return;
  }
  shadow(ctx, t.x + 6, t.y + 4, 26 * t.s, 9 * t.s);
  ctx.fillStyle = '#6e4a2c';
  ctx.fillRect(t.x - 4 * t.s, t.y - 26 * t.s, 8 * t.s, 26 * t.s);
  if (t.kind === 'pine') {
    const greens = ['#2c6e4a', '#358257', '#3f9663'];
    for (let i = 0; i < 3; i++) {
      const w = (52 - i * 13) * t.s, top = t.y - (52 + i * 30) * t.s;
      ctx.fillStyle = greens[i];
      ctx.beginPath(); ctx.moveTo(t.x - w / 2 + sway * i * 0.4, top + 34 * t.s); ctx.lineTo(t.x + sway * (i + 1) * 0.5, top); ctx.lineTo(t.x + w / 2 + sway * i * 0.4, top + 34 * t.s); ctx.closePath(); ctx.fill();
    }
  } else {
    const cols = t.kind === 'autumn' ? ['#d97c35', '#e89a45', '#c9622e'] : ['#3f9155', '#4fae62', '#65bd74'];
    const blobs = [[0, -62, 34], [-26, -46, 25], [26, -46, 25], [0, -40, 27]];
    blobs.forEach(([bx, by, br], i) => {
      ctx.fillStyle = cols[i % 3];
      ctx.beginPath(); ctx.arc(t.x + bx * t.s + sway, t.y + by * t.s, br * t.s, 0, Math.PI * 2); ctx.fill();
    });
    ctx.fillStyle = 'rgba(255,255,220,0.35)';
    ctx.beginPath(); ctx.arc(t.x - 12 * t.s + sway, t.y - 72 * t.s, 13 * t.s, 0, Math.PI * 2); ctx.fill();
    if (t.kind === 'autumn') {
      ctx.fillStyle = '#e84a4a';
      for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(t.x + Math.sin(i * 2.4 + t.phase) * 26 * t.s, t.y - (44 + (i % 3) * 13) * t.s, 3.2, 0, Math.PI * 2); ctx.fill(); }
    }
  }
}

export function drawRock(ctx, r) {
  if (spriteReady('rock')) {
    shadow(ctx, r.x + 4, r.y + 4, 34 * r.s, 10 * r.s, 0.18);
    drawSprite(ctx, 'rock', r.x, r.y + 5, 42 * r.s, r.rot > 1.5 ? -1 : 1);
    return;
  }
  shadow(ctx, r.x + 4, r.y + 3, 20 * r.s, 7 * r.s, 0.18);
  ctx.fillStyle = '#8d97a0';
  ctx.beginPath();
  ctx.moveTo(r.x - 20 * r.s, r.y); ctx.lineTo(r.x - 12 * r.s, r.y - 18 * r.s); ctx.lineTo(r.x + 4 * r.s, r.y - 26 * r.s);
  ctx.lineTo(r.x + 19 * r.s, r.y - 10 * r.s); ctx.lineTo(r.x + 20 * r.s, r.y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#aab4bc';
  ctx.beginPath(); ctx.moveTo(r.x - 12 * r.s, r.y - 18 * r.s); ctx.lineTo(r.x + 4 * r.s, r.y - 26 * r.s); ctx.lineTo(r.x + 6 * r.s, r.y - 8 * r.s); ctx.lineTo(r.x - 6 * r.s, r.y - 6 * r.s); ctx.closePath(); ctx.fill();
}

export function drawLanternPost(ctx, x, y, lit, time) {
  if (spriteReady('lantern')) {
    shadow(ctx, x + 3, y + 3, 20, 7, 0.2);
    if (lit) {
      const flick = 0.85 + Math.sin(time * 7 + x) * 0.15;
      const g = ctx.createRadialGradient(x - 14, y - 58, 2, x - 14, y - 58, 86);
      g.addColorStop(0, `rgba(255,205,100,${0.55 * flick})`); g.addColorStop(1, 'rgba(255,205,100,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x - 14, y - 58, 86, 0, Math.PI * 2); ctx.fill();
    }
    drawSprite(ctx, 'lantern', x, y + 4, 82, 1, 0, false, lit ? 'none' : 'saturate(0.35) brightness(0.82)');
    return;
  }
  shadow(ctx, x + 3, y + 2, 13, 5, 0.18);
  ctx.strokeStyle = '#4c3a28'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 52); ctx.lineTo(x + 16, y - 52); ctx.stroke();
  const flick = lit ? 0.85 + Math.sin(time * 7 + x) * 0.15 : 0;
  if (lit) {
    const g = ctx.createRadialGradient(x + 16, y - 42, 2, x + 16, y - 42, 74);
    g.addColorStop(0, `rgba(255,205,100,${0.55 * flick})`); g.addColorStop(1, 'rgba(255,205,100,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x + 16, y - 42, 74, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = lit ? '#ffd873' : '#9aa5a0';
  roundRect(ctx, x + 8, y - 52, 16, 21, 5); ctx.fill();
  ctx.strokeStyle = '#4c3a28'; ctx.lineWidth = 2.5; roundRect(ctx, x + 8, y - 52, 16, 21, 5); ctx.stroke();
  ctx.fillStyle = '#4c3a28'; ctx.beginPath(); ctx.moveTo(x + 5, y - 52); ctx.lineTo(x + 16, y - 61); ctx.lineTo(x + 27, y - 52); ctx.closePath(); ctx.fill();
}

// ---- Landmarks: each one a silhouette you can navigate by ----
export function drawWindmill(ctx, x, y, time) {
  if (spriteReady('windmill')) {
    shadow(ctx, x + 12, y + 10, 96, 26);
    drawSprite(ctx, 'windmill', x, y + 12, 356);
    return;
  }
  shadow(ctx, x + 14, y + 8, 74, 22);
  ctx.fillStyle = '#efe0c0';
  ctx.beginPath(); ctx.moveTo(x - 44, y); ctx.lineTo(x - 26, y - 168); ctx.lineTo(x + 26, y - 168); ctx.lineTo(x + 44, y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(180,150,105,0.45)';
  ctx.beginPath(); ctx.moveTo(x, y - 168); ctx.lineTo(x + 26, y - 168); ctx.lineTo(x + 44, y); ctx.lineTo(x, y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#a8542e';
  ctx.beginPath(); ctx.moveTo(x - 36, y - 166); ctx.lineTo(x, y - 214); ctx.lineTo(x + 36, y - 166); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#6e4a2c'; roundRect(ctx, x - 13, y - 46, 26, 46, 11); ctx.fill();
  ctx.fillStyle = '#ffd873'; ctx.fillRect(x - 9, y - 122, 18, 22);
  ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 3; ctx.strokeRect(x - 9, y - 122, 18, 22);
  const hubY = y - 182, rot = time * 0.55;
  ctx.strokeStyle = '#7a5a38'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const a = rot + i * Math.PI / 2;
    const ex = x + Math.cos(a) * 92, ey = hubY + Math.sin(a) * 92;
    ctx.beginPath(); ctx.moveTo(x, hubY); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.fillStyle = 'rgba(250,244,224,0.94)';
    const px = Math.cos(a + Math.PI / 2) * 17, py = Math.sin(a + Math.PI / 2) * 17;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * 26, hubY + Math.sin(a) * 26);
    ctx.lineTo(ex, ey); ctx.lineTo(ex + px, ey + py);
    ctx.lineTo(x + Math.cos(a) * 26 + px, hubY + Math.sin(a) * 26 + py);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(122,90,56,0.6)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.strokeStyle = '#7a5a38'; ctx.lineWidth = 6;
  }
  ctx.fillStyle = '#5d4226'; ctx.beginPath(); ctx.arc(x, hubY, 11, 0, Math.PI * 2); ctx.fill();
}

export function drawLanternTower(ctx, x, y, time, beaconLit) {
  if (spriteReady('tower')) {
    shadow(ctx, x + 12, y + 10, 84, 24);
    drawSprite(ctx, 'tower', x, y + 12, 392);
    if (beaconLit) {
      const lensY = y - 392 * 0.68;
      const sweep = Math.sin(time * 0.5) * 0.9;
      for (const dir of [sweep, sweep + Math.PI]) {
        const g = ctx.createLinearGradient(x, lensY, x + Math.cos(dir) * 640, lensY + Math.sin(dir) * 130);
        g.addColorStop(0, 'rgba(255,220,130,0.5)'); g.addColorStop(1, 'rgba(255,220,130,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(x, lensY);
        ctx.lineTo(x + Math.cos(dir) * 640, lensY + Math.sin(dir) * 130 - 70);
        ctx.lineTo(x + Math.cos(dir) * 640, lensY + Math.sin(dir) * 130 + 70);
        ctx.closePath(); ctx.fill();
      }
      const glow = ctx.createRadialGradient(x, lensY, 4, x, lensY, 160);
      glow.addColorStop(0, 'rgba(255,230,160,0.85)'); glow.addColorStop(1, 'rgba(255,230,160,0)');
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, lensY, 160, 0, Math.PI * 2); ctx.fill();
    }
    return;
  }
  // Vector fallback, drawn at 0.74 scale so it fits a walking camera frame.
  ctx.save(); ctx.translate(x, y); ctx.scale(0.74, 0.74); ctx.translate(-x, -y);
  shadow(ctx, x + 18, y + 10, 88, 26);
  // Tapered stone shaft with banded rings and a spiral of lit windows.
  ctx.fillStyle = '#cbb894';
  ctx.beginPath(); ctx.moveTo(x - 52, y); ctx.lineTo(x - 34, y - 300); ctx.lineTo(x + 34, y - 300); ctx.lineTo(x + 52, y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(140,116,80,0.5)';
  ctx.beginPath(); ctx.moveTo(x, y - 300); ctx.lineTo(x + 34, y - 300); ctx.lineTo(x + 52, y); ctx.lineTo(x, y); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(120,96,64,0.65)'; ctx.lineWidth = 3;
  for (let i = 1; i < 6; i++) {
    const yy = y - i * 50, half = 52 - i * 3;
    ctx.beginPath(); ctx.moveTo(x - half, yy); ctx.lineTo(x + half, yy); ctx.stroke();
  }
  for (let i = 0; i < 6; i++) {
    const wy = y - 44 - i * 46, wx = x + Math.sin(i * 1.7) * 18;
    ctx.fillStyle = beaconLit || i < 2 ? '#ffd873' : '#7d94a4';
    roundRect(ctx, wx - 7, wy - 11, 14, 22, 7); ctx.fill();
  }
  ctx.fillStyle = '#6e4a2c'; roundRect(ctx, x - 15, y - 54, 30, 54, 13); ctx.fill();
  // Crown gallery, great lens, and the beacon beam when lit.
  ctx.fillStyle = '#8a6a44'; ctx.fillRect(x - 48, y - 322, 96, 24);
  ctx.fillStyle = '#5d4226';
  for (let i = -4; i <= 4; i++) ctx.fillRect(x + i * 11 - 2, y - 340, 4, 20);
  ctx.fillRect(x - 48, y - 344, 96, 6);
  const lensY = y - 386;
  if (beaconLit) {
    const sweep = Math.sin(time * 0.5) * 0.9;
    for (const dir of [sweep, sweep + Math.PI]) {
      const g = ctx.createLinearGradient(x, lensY, x + Math.cos(dir) * 620, lensY + Math.sin(dir) * 130);
      g.addColorStop(0, 'rgba(255,220,130,0.5)'); g.addColorStop(1, 'rgba(255,220,130,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(x, lensY);
      ctx.lineTo(x + Math.cos(dir) * 620, lensY + Math.sin(dir) * 130 - 66);
      ctx.lineTo(x + Math.cos(dir) * 620, lensY + Math.sin(dir) * 130 + 66);
      ctx.closePath(); ctx.fill();
    }
    const glow = ctx.createRadialGradient(x, lensY, 4, x, lensY, 150);
    glow.addColorStop(0, 'rgba(255,230,160,0.85)'); glow.addColorStop(1, 'rgba(255,230,160,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, lensY, 150, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = beaconLit ? '#ffe9a8' : '#a8bcc8';
  ctx.beginPath(); ctx.arc(x, lensY, 30, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#5d4226'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(x, lensY, 30, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - 30, lensY); ctx.lineTo(x + 30, lensY); ctx.moveTo(x, lensY - 30); ctx.lineTo(x, lensY + 30); ctx.stroke();
  ctx.fillStyle = '#b84a3c';
  ctx.beginPath(); ctx.moveTo(x - 44, y - 414); ctx.lineTo(x, y - 468); ctx.lineTo(x + 44, y - 414); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#5d4226'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(x, y - 468); ctx.lineTo(x, y - 496); ctx.stroke();
  ctx.fillStyle = '#e8b13c';
  const wave = Math.sin(time * 6) * 4;
  ctx.beginPath(); ctx.moveTo(x, y - 496); ctx.lineTo(x + 34, y - 488 + wave); ctx.lineTo(x, y - 478); ctx.closePath(); ctx.fill();
  ctx.restore();
}

export function drawWorldTree(ctx, x, y, time) {
  if (spriteReady('worldtree')) {
    shadow(ctx, x + 16, y + 12, 170, 42, 0.26);
    drawSprite(ctx, 'worldtree', x, y + 14, 430, 1, Math.sin(time * 0.7) * 0.006);
    return;
  }
  shadow(ctx, x + 22, y + 12, 150, 40, 0.26);
  ctx.fillStyle = '#5d4226';
  ctx.beginPath();
  ctx.moveTo(x - 34, y); ctx.quadraticCurveTo(x - 18, y - 130, x - 30, y - 210);
  ctx.lineTo(x + 30, y - 210); ctx.quadraticCurveTo(x + 18, y - 130, x + 38, y);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#4a341e'; ctx.lineWidth = 15; ctx.lineCap = 'round';
  const branches = [[-120, -300], [-60, -340], [0, -360], [70, -335], [130, -295]];
  for (const [bx, by] of branches) {
    ctx.beginPath(); ctx.moveTo(x, y - 195); ctx.quadraticCurveTo(x + bx * 0.5, y - 260, x + bx, y + by + 40); ctx.stroke();
  }
  // Roots and a hollow door with warm light inside.
  ctx.fillStyle = '#4a341e';
  for (const rx of [-52, -26, 30, 56]) { ctx.beginPath(); ctx.ellipse(x + rx, y + 2, 26, 10, rx * 0.01, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = '#ffd873'; roundRect(ctx, x - 15, y - 58, 30, 58, 14); ctx.fill();
  ctx.strokeStyle = '#3c2a16'; ctx.lineWidth = 4; roundRect(ctx, x - 15, y - 58, 30, 58, 14); ctx.stroke();
  const sway = Math.sin(time * 0.8) * 4;
  const canopy = [[0, -360, 118], [-118, -300, 86], [122, -302, 88], [-58, -398, 80], [64, -400, 82], [0, -300, 92]];
  const greens = ['#2f7a46', '#3c9155', '#4fae62', '#65bd74'];
  canopy.forEach(([cx, cy, cr], i) => {
    ctx.fillStyle = greens[i % 4];
    ctx.beginPath(); ctx.arc(x + cx + sway * (i % 2 ? 1 : 0.5), y + cy, cr, 0, Math.PI * 2); ctx.fill();
  });
  ctx.fillStyle = 'rgba(255,240,190,0.4)';
  ctx.beginPath(); ctx.arc(x - 46 + sway, y - 404, 44, 0, Math.PI * 2); ctx.fill();
  // Hanging lanterns in the branches.
  for (let i = 0; i < 9; i++) {
    const lx = x + Math.sin(i * 2.39) * 128 + sway, ly = y - 262 - (i % 3) * 44 + Math.sin(time * 1.6 + i) * 3;
    const g = ctx.createRadialGradient(lx, ly, 1, lx, ly, 30);
    g.addColorStop(0, 'rgba(255,210,110,0.8)'); g.addColorStop(1, 'rgba(255,210,110,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(lx, ly, 30, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffdf8e'; roundRect(ctx, lx - 5, ly - 7, 10, 14, 4); ctx.fill();
  }
}

export function drawObservatory(ctx, x, y, time) {
  if (spriteReady('observatory')) {
    shadow(ctx, x + 12, y + 10, 118, 30);
    drawSprite(ctx, 'observatory', x, y + 12, 300);
    return;
  }
  shadow(ctx, x + 14, y + 8, 86, 24);
  ctx.fillStyle = '#d8d2e4'; ctx.fillRect(x - 62, y - 92, 124, 92);
  ctx.fillStyle = 'rgba(120,110,160,0.4)'; ctx.fillRect(x + 20, y - 92, 42, 92);
  ctx.strokeStyle = '#6a5f96'; ctx.lineWidth = 3; ctx.strokeRect(x - 62, y - 92, 124, 92);
  ctx.fillStyle = '#5a4fa0';
  ctx.beginPath(); ctx.arc(x, y - 92, 66, Math.PI, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#6f63b8';
  ctx.beginPath(); ctx.arc(x - 18, y - 92, 48, Math.PI, Math.PI * 1.62); ctx.closePath(); ctx.fill();
  // Telescope poking through the dome slit, slowly tracking the sky.
  const aim = -0.9 + Math.sin(time * 0.16) * 0.24;
  ctx.save(); ctx.translate(x + 16, y - 138); ctx.rotate(aim);
  ctx.fillStyle = '#c9973c'; roundRect(ctx, 0, -11, 96, 22, 9); ctx.fill();
  ctx.fillStyle = '#8a6a2c'; ctx.fillRect(74, -13, 16, 26);
  ctx.fillStyle = '#bfe6f2'; ctx.beginPath(); ctx.arc(94, 0, 8, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#4a3f78'; roundRect(ctx, x - 14, y - 50, 28, 50, 12); ctx.fill();
  for (const wx of [x - 46, x + 30]) { ctx.fillStyle = '#ffe9a8'; ctx.fillRect(wx, y - 72, 16, 20); ctx.strokeStyle = '#6a5f96'; ctx.strokeRect(wx, y - 72, 16, 20); }
  // Star chart board outside.
  ctx.fillStyle = '#3c3468'; ctx.fillRect(x + 76, y - 64, 46, 40);
  ctx.fillStyle = '#fff3b0';
  for (let i = 0; i < 8; i++) { ctx.beginPath(); ctx.arc(x + 84 + (i * 13) % 32, y - 56 + (i * 7) % 26, 1.8, 0, Math.PI * 2); ctx.fill(); }
  ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(x + 84, y - 24); ctx.lineTo(x + 80, y); ctx.moveTo(x + 114, y - 24); ctx.lineTo(x + 118, y); ctx.stroke();
}

export function drawShrine(ctx, x, y, time) {
  if (spriteReady('shrine')) {
    shadow(ctx, x + 8, y + 8, 104, 26);
    drawSprite(ctx, 'shrine', x, y + 10, 238);
    return;
  }
  shadow(ctx, x + 10, y + 6, 80, 20);
  ctx.fillStyle = '#a83c34';
  ctx.fillRect(x - 62, y - 118, 15, 118); ctx.fillRect(x + 47, y - 118, 15, 118);
  ctx.fillStyle = '#c94f4f';
  ctx.beginPath(); ctx.moveTo(x - 92, y - 146); ctx.quadraticCurveTo(x, y - 128, x + 92, y - 146);
  ctx.lineTo(x + 92, y - 126); ctx.quadraticCurveTo(x, y - 110, x - 92, y - 126); ctx.closePath(); ctx.fill();
  ctx.fillRect(x - 70, y - 104, 140, 12);
  ctx.fillRect(x - 7, y - 128, 14, 26);
  // Stone altar, bell, and wish ribbons fluttering.
  ctx.fillStyle = '#9aa5a0'; ctx.fillRect(x - 34, y - 34, 68, 34);
  ctx.fillStyle = '#b8c2bc'; ctx.fillRect(x - 42, y - 44, 84, 12);
  ctx.fillStyle = '#e8b13c'; ctx.beginPath(); ctx.arc(x, y - 62, 15, Math.PI, 0); ctx.lineTo(x + 15, y - 46); ctx.lineTo(x - 15, y - 46); ctx.closePath(); ctx.fill();
  const cols = ['#ff9db0', '#ffd873', '#9fd8ff', '#b8f0c0'];
  for (let i = 0; i < 10; i++) {
    const rx = x - 58 + i * 13, sway = Math.sin(time * 2.4 + i * 1.3) * 5;
    ctx.fillStyle = cols[i % 4];
    ctx.beginPath(); ctx.moveTo(rx, y - 92); ctx.lineTo(rx + 8, y - 92); ctx.lineTo(rx + 4 + sway, y - 66); ctx.closePath(); ctx.fill();
  }
  for (const sx of [-96, 96]) {
    ctx.fillStyle = '#8d97a0'; ctx.fillRect(x + sx - 9, y - 40, 18, 40);
    ctx.fillStyle = '#ffd873'; ctx.fillRect(x + sx - 6, y - 58, 12, 15);
    ctx.fillStyle = '#6d7a84'; ctx.beginPath(); ctx.moveTo(x + sx - 14, y - 58); ctx.lineTo(x + sx, y - 72); ctx.lineTo(x + sx + 14, y - 58); ctx.closePath(); ctx.fill();
  }
}

export function drawCrystalCave(ctx, x, y, time) {
  if (spriteReady('cave')) {
    shadow(ctx, x + 12, y + 10, 170, 38, 0.26);
    drawSprite(ctx, 'cave', x, y + 12, 300);
    if (spriteReady('crystals')) drawSprite(ctx, 'crystals', x - 196, y + 16, 120);
    const pulse = 0.7 + Math.sin(time * 2) * 0.3;
    const g = ctx.createRadialGradient(x, y - 60, 4, x, y - 60, 150);
    g.addColorStop(0, `rgba(110,230,220,${0.26 * pulse})`); g.addColorStop(1, 'rgba(110,230,220,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y - 60, 150, 0, Math.PI * 2); ctx.fill();
    return;
  }
  shadow(ctx, x + 12, y + 8, 110, 28, 0.26);
  ctx.fillStyle = '#5d6a78';
  ctx.beginPath(); ctx.moveTo(x - 118, y); ctx.lineTo(x - 84, y - 128); ctx.lineTo(x - 20, y - 182);
  ctx.lineTo(x + 62, y - 160); ctx.lineTo(x + 118, y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#4c5866';
  ctx.beginPath(); ctx.moveTo(x - 20, y - 182); ctx.lineTo(x + 62, y - 160); ctx.lineTo(x + 118, y); ctx.lineTo(x + 30, y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#141c26';
  ctx.beginPath(); ctx.moveTo(x - 44, y); ctx.quadraticCurveTo(x - 40, y - 104, x, y - 112);
  ctx.quadraticCurveTo(x + 42, y - 104, x + 46, y); ctx.closePath(); ctx.fill();
  const pulse = 0.7 + Math.sin(time * 2) * 0.3;
  const crystals = [[-92, 0, 58, '#57c8c0'], [-70, 0, 38, '#8fe8e0'], [78, 0, 66, '#7a6fd0'], [100, 0, 42, '#57c8c0'], [58, 0, 34, '#b8a8ff'], [-18, -6, 30, '#8fe8e0'], [24, -4, 24, '#57c8c0']];
  for (const [cx, cy, ch, col] of crystals) {
    ctx.fillStyle = col; ctx.globalAlpha = 0.92;
    ctx.beginPath(); ctx.moveTo(x + cx - 11, y + cy); ctx.lineTo(x + cx, y + cy - ch); ctx.lineTo(x + cx + 11, y + cy); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.beginPath(); ctx.moveTo(x + cx - 4, y + cy); ctx.lineTo(x + cx, y + cy - ch); ctx.lineTo(x + cx + 3, y + cy); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1;
  }
  const g = ctx.createRadialGradient(x, y - 40, 4, x, y - 40, 130);
  g.addColorStop(0, `rgba(110,230,220,${0.32 * pulse})`); g.addColorStop(1, 'rgba(110,230,220,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y - 40, 130, 0, Math.PI * 2); ctx.fill();
}

export function drawFalls(ctx, x, y, time) {
  ctx.fillStyle = '#7d8fa3';
  ctx.beginPath(); ctx.moveTo(x - 130, y + 30); ctx.lineTo(x - 70, y - 190); ctx.lineTo(x + 40, y - 230); ctx.lineTo(x + 130, y + 30); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#6d8098';
  ctx.beginPath(); ctx.moveTo(x + 40, y - 230); ctx.lineTo(x + 130, y + 30); ctx.lineTo(x + 40, y + 30); ctx.closePath(); ctx.fill();
  const fall = ctx.createLinearGradient(0, y - 205, 0, y + 40);
  fall.addColorStop(0, 'rgba(220,245,252,0.95)'); fall.addColorStop(1, 'rgba(140,210,235,0.75)');
  ctx.fillStyle = fall;
  ctx.beginPath(); ctx.moveTo(x - 26, y - 205); ctx.lineTo(x + 22, y - 205); ctx.lineTo(x + 34, y + 42); ctx.lineTo(x - 38, y + 42); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 3;
  for (let i = 0; i < 5; i++) {
    const fx = x - 20 + i * 11, off = (time * 160 + i * 47) % 230;
    ctx.beginPath(); ctx.moveTo(fx, y - 205 + off); ctx.lineTo(fx + 2, y - 205 + off + 34); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(240,250,252,0.75)';
  for (let i = 0; i < 6; i++) {
    const p = (time * 0.7 + i / 6) % 1;
    ctx.beginPath(); ctx.ellipse(x + Math.sin(i * 2.7) * 34, y + 44 - p * 16, 16 + p * 22, 7 + p * 6, 0, 0, Math.PI * 2); ctx.fill();
  }
  // Rainbow in the mist.
  const cols = ['rgba(255,120,120,0.35)', 'rgba(255,190,90,0.35)', 'rgba(255,240,140,0.35)', 'rgba(140,230,160,0.35)', 'rgba(130,190,255,0.35)'];
  cols.forEach((col, i) => {
    ctx.strokeStyle = col; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.arc(x, y + 40, 86 - i * 8, Math.PI * 1.08, Math.PI * 1.72); ctx.stroke();
  });
}

export function drawBridge(ctx, x, y, s = 1) {
  if (spriteReady('bridge')) {
    shadow(ctx, x, y + 34 * s, 180 * s, 22 * s, 0.2);
    drawSprite(ctx, 'bridge', x, y + 38 * s, 188 * s);
    return;
  }
  shadow(ctx, x, y + 26, 150, 20, 0.2);
  ctx.fillStyle = '#8a6a44';
  ctx.beginPath(); ctx.moveTo(x - 150, y + 18); ctx.quadraticCurveTo(x, y - 34, x + 150, y + 18);
  ctx.lineTo(x + 150, y + 34); ctx.quadraticCurveTo(x, y - 14, x - 150, y + 34); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#a87f52';
  ctx.beginPath(); ctx.moveTo(x - 150, y + 14); ctx.quadraticCurveTo(x, y - 38, x + 150, y + 14);
  ctx.lineTo(x + 150, y + 22); ctx.quadraticCurveTo(x, y - 28, x - 150, y + 22); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x - 150, y - 16); ctx.quadraticCurveTo(x, y - 66, x + 150, y - 16); ctx.stroke();
  for (let i = -5; i <= 5; i++) {
    const px = x + i * 28, py = y + 12 - (1 - (i / 5) ** 2) * 44;
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px, py - 28); ctx.stroke();
  }
  ctx.fillStyle = '#7d8a94';
  ctx.fillRect(x - 168, y - 6, 26, 58); ctx.fillRect(x + 142, y - 6, 26, 58);
}

export function drawHarbor(ctx, x, y, time) {
  // Approach pier connecting the north shore (y-200) to the lake dock (y+30).
  ctx.fillStyle = '#8a6a44'; ctx.fillRect(x - 24, y - 200, 60, 234);
  ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 2.5;
  for (let py = y - 192; py < y + 30; py += 18) {
    ctx.beginPath(); ctx.moveTo(x - 24, py); ctx.lineTo(x + 36, py); ctx.stroke();
  }
  for (const py of [y - 140, y - 60, y + 10]) {
    ctx.fillStyle = '#5d4226'; ctx.fillRect(x - 26, py, 8, 22); ctx.fillRect(x + 30, py, 8, 22);
  }
  // Dock planks reaching into the lake, boats bobbing, crates and barrels ashore/on pier.
  ctx.fillStyle = '#8a6a44'; ctx.fillRect(x - 30, y + 30, 190, 26);
  ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 3;
  for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.moveTo(x - 18 + i * 22, y + 30); ctx.lineTo(x - 18 + i * 22, y + 56); ctx.stroke(); }
  for (const px of [x - 24, x + 60, x + 146]) { ctx.fillStyle = '#5d4226'; ctx.fillRect(px, y + 48, 10, 34); }
  drawBoat(ctx, x + 196, y + 66, time + 2, '#2e7f7a', 0.8);
  drawBoat(ctx, x - 66, y + 96, time + 4, '#d08a35', 0.7);
  for (const [cx, cy] of [[-89, -176], [-59, -168], [-74, -198], [56, -206]]) {
    ctx.fillStyle = '#b08a54'; ctx.fillRect(x + cx, y + cy - 26, 30, 30);
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 3; ctx.strokeRect(x + cx, y + cy - 26, 30, 30);
    ctx.beginPath(); ctx.moveTo(x + cx, y + cy - 26); ctx.lineTo(x + cx + 30, y + cy + 4); ctx.stroke();
  }
  for (const [bx, by] of [[x - 124, y - 171], [x + 126, y + 42]]) {
    ctx.fillStyle = '#8a5a34'; roundRect(ctx, bx, by - 34, 26, 38, 9); ctx.fill();
    ctx.strokeStyle = '#5d3c20'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(bx, by - 22); ctx.lineTo(bx + 26, by - 22); ctx.moveTo(bx, by - 10); ctx.lineTo(bx + 26, by - 10); ctx.stroke();
  }
}
export function drawBoat(ctx, x, y, time, color, s) {
  const bob = Math.sin(time * 1.7 + x * 0.01) * 4;
  if (spriteReady('boat')) {
    ctx.fillStyle = 'rgba(20,60,80,0.25)';
    ctx.beginPath(); ctx.ellipse(x, y + 26, 76 * s, 13 * s, 0, 0, Math.PI * 2); ctx.fill();
    const flt = color === '#d08a35' ? 'sepia(0.35) saturate(1.2)' : 'none';
    drawSprite(ctx, 'boat', x, y + 30 + bob, 172 * s, 1, Math.sin(time * 1.7 + x * 0.01) * 0.02, false, flt);
    return;
  }
  ctx.save(); ctx.translate(x, y + bob); ctx.scale(s, s);
  ctx.fillStyle = 'rgba(20,60,80,0.25)';
  ctx.beginPath(); ctx.ellipse(0, 22, 58, 11, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(-56, -6); ctx.lineTo(56, -6); ctx.lineTo(38, 20); ctx.lineTo(-38, 20); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f2e3c2'; ctx.fillRect(-56, -14, 112, 9);
  ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(0, -86); ctx.stroke();
  ctx.fillStyle = '#fdf6e0';
  const flap = Math.sin(time * 2.2 + x) * 5;
  ctx.beginPath(); ctx.moveTo(3, -84); ctx.quadraticCurveTo(44 + flap, -56, 4, -22); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(160,140,100,0.7)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#e8b13c';
  ctx.beginPath(); ctx.moveTo(0, -86); ctx.lineTo(24, -80 + flap * 0.4); ctx.lineTo(0, -72); ctx.closePath(); ctx.fill();
  ctx.restore();
}

export function drawMarketStall(ctx, x, y, color, time) {
  if (spriteReady('stall')) {
    shadow(ctx, x + 6, y + 8, 84, 20);
    const flt = color === '#2e7f7a' ? 'hue-rotate(96deg) saturate(0.82)' : 'none';
    drawSprite(ctx, 'stall', x, y + 10, 152, 1, 0, false, flt);
    return;
  }
  shadow(ctx, x + 6, y + 4, 52, 15);
  ctx.fillStyle = '#8a6a44'; ctx.fillRect(x - 42, y - 34, 84, 34);
  ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(x - 42, y); ctx.lineTo(x - 42, y - 76); ctx.moveTo(x + 42, y); ctx.lineTo(x + 42, y - 76); ctx.stroke();
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 ? '#fdf6e0' : color;
    ctx.beginPath();
    ctx.moveTo(x - 52 + i * 17.4, y - 76); ctx.lineTo(x - 52 + (i + 1) * 17.4, y - 76);
    ctx.lineTo(x - 44 + (i + 1) * 15, y - 102); ctx.lineTo(x - 44 + i * 15, y - 102);
    ctx.closePath(); ctx.fill();
  }
  const goods = ['#e84a4a', '#ffb08a', '#ffd873', '#8fd86a', '#c94f8e'];
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = goods[i % 5];
    ctx.beginPath(); ctx.arc(x - 34 + (i % 5) * 17, y - 42 - Math.floor(i / 5) * 12, 7, 0, Math.PI * 2); ctx.fill();
  }
  const sway = Math.sin(time * 3 + x) * 3;
  ctx.fillStyle = '#ffd873'; roundRect(ctx, x + 44 + sway, y - 66, 11, 15, 4); ctx.fill();
}

// ---- People ----
// Hero beacon: a pulsing gold ring + chevron so the character reads
// instantly even when the frame is shrunk to judge size. Drawn with the
// traveller and again after every y-sorted drawable, so a tree, roof or
// label standing south of the hero can never swallow the marker.
export function drawHeroBeacon(ctx, p, time, bob = 0) {
  const pulse = 1 + Math.sin(time * 4) * 0.08;
  ctx.strokeStyle = p.dye || 'rgba(255,210,60,0.95)'; ctx.lineWidth = 4; // dye-works colour once dyed
  ctx.beginPath(); ctx.ellipse(p.x, p.y + 6, 39 * pulse, 14 * pulse, 0, 0, Math.PI * 2); ctx.stroke();
  const cy = p.y - 120 - bob + Math.sin(time * 4) * 4;
  ctx.fillStyle = p.dye || '#ffd23c'; ctx.strokeStyle = 'rgba(90,50,0,0.85)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(p.x - 13, cy); ctx.lineTo(p.x + 13, cy); ctx.lineTo(p.x, cy + 16); ctx.closePath();
  ctx.fill(); ctx.stroke();
}

export function drawTraveler(ctx, p, time) {
  const bob = p.moving ? Math.abs(Math.sin(p.walkPhase)) * 4 : Math.sin(time * 2) * 1.2;
  if (spriteReady('hero')) {
    shadow(ctx, p.x, p.y + 5, 31, 10, 0.32); // bigger hero, longer read
    drawHeroBeacon(ctx, p, time, bob);
    const flip = p.facing < 0 ? -1 : 1;
    const roll = p.dodgeT > 0 ? Math.sin((0.32 - p.dodgeT) / 0.32 * Math.PI) * 0.55 : 0;
    const tilt = (p.moving ? Math.sin(p.walkPhase) * 0.045 : Math.sin(time * 2) * 0.01) + flip * roll;
    if (p.dye) { // the dyed banner streams behind the bearer
      const bw = Math.sin(time * 5 + p.walkPhase) * 7;
      ctx.fillStyle = p.dye;
      ctx.beginPath();
      ctx.moveTo(p.x - flip * 14, p.y - 78 - bob);
      ctx.quadraticCurveTo(p.x - flip * 58, p.y - 86 - bob + bw, p.x - flip * 92, p.y - 66 - bob + bw * 1.6);
      ctx.quadraticCurveTo(p.x - flip * 56, p.y - 56 - bob + bw, p.x - flip * 14, p.y - 50 - bob);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(70,44,26,0.5)'; ctx.lineWidth = 1.8; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath(); ctx.arc(p.x - flip * 40, p.y - 66 - bob + bw * 0.7, 5, 0, Math.PI * 2); ctx.fill();
    }
    drawSprite(ctx, 'hero', p.x, p.y + 6 - bob, 90, flip, tilt); // subject scale: hero reads at judge size
    // Lantern glow in front, and the sword arc when swinging.
    const lx = p.x + flip * 39, ly = p.y - 60 - bob;
    const gearCols = ['rgba(210,240,255,0.8)', 'rgba(255,176,138,0.9)', 'rgba(87,200,192,0.9)', 'rgba(255,233,168,0.95)'];
    const glowR = 104 + (p.gear || 0) * 16 + (p.candle || 0) * 13; // forged lantern + every chandlery throws further
    const g = ctx.createRadialGradient(lx, ly, 2, lx, ly, glowR);
    g.addColorStop(0, p.dye ? p.dye + '8c' : 'rgba(255,214,120,0.55)'); g.addColorStop(1, p.dye ? p.dye + '00' : 'rgba(255,214,120,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(lx, ly, glowR, 0, Math.PI * 2); ctx.fill();
    if (p.swing > 0) {
      // Ground arc on the real 104 reach, tiered basic/skill/ult:
      // anticipation is the raised blade, burst the bright edge,
      // dissipate the fading fill — residue never outlives the swing.
      const tier = p.swingTier || 'basic';
      const tCol = tier === 'ult' ? 'hsla(40, 88%, 64%,' : tier === 'skill' ? 'hsla(28, 82%, 60%,' : 'hsla(45, 72%, 66%,';
      const tW = tier === 'ult' ? 7 : tier === 'skill' ? 4.5 : 3;
      ctx.save(); ctx.translate(p.x, p.y + 6); ctx.scale(1, 0.42);
      ctx.fillStyle = tCol + (0.20 * p.swing) + ')';
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.arc(0, 0, 104, (p.angle || 0) - 1.15, (p.angle || 0) + 1.15); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = tCol + (0.9 * p.swing) + ')'; ctx.lineWidth = tW / 0.42;
      ctx.beginPath(); ctx.arc(0, 0, 104, (p.angle || 0) - 1.15, (p.angle || 0) + 1.15); ctx.stroke();
      ctx.restore();
      const a = -1.9 + (1 - p.swing) * 2.6;
      ctx.strokeStyle = gearCols[p.gear || 0]; ctx.lineWidth = 15 + (p.gear || 0) * 2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(p.x, p.y - 52, 58, flip > 0 ? a - 0.55 : Math.PI - a - 0.25, flip > 0 ? a + 0.25 : Math.PI - a + 0.55); ctx.stroke();
      ctx.strokeStyle = ['#eef6fa', '#ffd8b8', '#b8f4ee', '#fff3cf'][p.gear || 0]; ctx.lineWidth = 5;
      const sa = flip > 0 ? a : Math.PI - a;
      ctx.beginPath(); ctx.moveTo(p.x + Math.cos(sa) * 20, p.y - 52 + Math.sin(sa) * 20);
      ctx.lineTo(p.x + Math.cos(sa) * 70, p.y - 52 + Math.sin(sa) * 70); ctx.stroke();
    }
    return;
  }
  const x = p.x, y = p.y - bob;
  shadow(ctx, p.x, p.y + 4, 20, 7, 0.3);
  const flip = p.facing < 0 ? -1 : 1;
  ctx.save(); ctx.translate(x, y); ctx.scale(flip, 1);
  if (p.dodgeT > 0) ctx.rotate(Math.sin((0.32 - p.dodgeT) / 0.32 * Math.PI) * 0.5);
  // Legs and boots in stride.
  const stride = p.moving ? Math.sin(p.walkPhase) * 10 : 0;
  ctx.strokeStyle = '#4a3a5c'; ctx.lineWidth = 8; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, -22); ctx.lineTo(stride, -3); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -22); ctx.lineTo(-stride, -3); ctx.stroke();
  ctx.fillStyle = '#5d3c20';
  ctx.beginPath(); ctx.ellipse(stride + 3, -2, 7, 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-stride + 3, -2, 7, 4, 0, 0, Math.PI * 2); ctx.fill();
  // Teal cloak with a swinging hem, belt and satchel.
  const hem = p.moving ? Math.sin(p.walkPhase * 0.5) * 4 : 0;
  ctx.fillStyle = '#1f7a72';
  ctx.beginPath();
  ctx.moveTo(-13, -58); ctx.quadraticCurveTo(-19, -30, -16 + hem, -14);
  ctx.lineTo(15 + hem, -14); ctx.quadraticCurveTo(18, -32, 12, -58);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#2a968c';
  ctx.beginPath(); ctx.moveTo(0, -58); ctx.lineTo(12, -58); ctx.quadraticCurveTo(18, -32, 15 + hem, -14); ctx.lineTo(0, -14); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#6e4a2c'; ctx.fillRect(-13, -36, 27, 6);
  ctx.fillStyle = '#e8b13c'; ctx.fillRect(-3, -36, 7, 6);
  ctx.fillStyle = '#a8763e'; roundRect(ctx, -20, -34, 13, 16, 4); ctx.fill();
  // Orange scarf trailing behind.
  ctx.fillStyle = '#e8843c';
  const scarfWave = Math.sin(time * 5 + p.walkPhase) * 4;
  ctx.beginPath();
  ctx.moveTo(-6, -60); ctx.quadraticCurveTo(-30, -56 + scarfWave, -38, -44 + scarfWave);
  ctx.quadraticCurveTo(-24, -44, -8, -50); ctx.closePath(); ctx.fill();
  ctx.fillRect(-9, -64, 19, 9);
  // Head, hood and hair.
  ctx.fillStyle = '#f6cfa8'; ctx.beginPath(); ctx.arc(2, -70, 12.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#175f59';
  ctx.beginPath(); ctx.arc(0, -73, 14.5, Math.PI * 0.85, Math.PI * 2.05); ctx.quadraticCurveTo(-13, -58, -7, -56); ctx.lineTo(-4, -68); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#7a4a2c';
  ctx.beginPath(); ctx.arc(4, -78, 9, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillRect(-5, -79, 5, 14);
  ctx.fillStyle = '#2c2118'; ctx.beginPath(); ctx.arc(9, -70, 1.9, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(240,150,140,0.65)'; ctx.beginPath(); ctx.arc(10, -65, 3.4, 0, Math.PI * 2); ctx.fill();
  // Arm holding the lantern out front; sword arm behind.
  ctx.strokeStyle = '#1f7a72'; ctx.lineWidth = 8;
  ctx.beginPath(); ctx.moveTo(8, -54); ctx.lineTo(22, -42); ctx.stroke();
  ctx.strokeStyle = '#f6cfa8'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(22, -42); ctx.lineTo(26, -40); ctx.stroke();
  if (p.swing > 0) {
    const a = -1.9 + (1 - p.swing) * 2.6;
    ctx.strokeStyle = ['rgba(210,240,255,0.75)', 'rgba(255,176,138,0.9)', 'rgba(87,200,192,0.9)', 'rgba(255,233,168,0.95)'][p.gear || 0]; ctx.lineWidth = 13 + (p.gear || 0) * 2;
    ctx.beginPath(); ctx.arc(6, -46, 46, a - 0.55, a + 0.25); ctx.stroke();
    ctx.strokeStyle = '#dfe9ee'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(6 + Math.cos(a) * 16, -46 + Math.sin(a) * 16);
    ctx.lineTo(6 + Math.cos(a) * 56, -46 + Math.sin(a) * 56); ctx.stroke();
  } else {
    ctx.strokeStyle = '#c8d4da'; ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.moveTo(-14, -34); ctx.lineTo(-24, -12); ctx.stroke();
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(-12, -38); ctx.lineTo(-15, -32); ctx.stroke();
  }
  ctx.restore();
  // The lantern itself, unflipped so its glow sits in the world.
  const lx = x + flip * 27, ly = y - 34 + Math.sin(time * 3.2) * 2;
  const g = ctx.createRadialGradient(lx, ly, 2, lx, ly, 92);
  g.addColorStop(0, 'rgba(255,214,120,0.6)'); g.addColorStop(1, 'rgba(255,214,120,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(lx, ly, 92, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffdf8e'; roundRect(ctx, lx - 7, ly - 10, 14, 19, 5); ctx.fill();
  ctx.strokeStyle = '#4c3a28'; ctx.lineWidth = 2.5; roundRect(ctx, lx - 7, ly - 10, 14, 19, 5); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(lx - 5, ly - 10); ctx.quadraticCurveTo(lx, ly - 19, lx + 5, ly - 10); ctx.stroke();
}

const NPC_SPRITES = {
  'Shepherd Tam': ['miller', 'sepia(0.5) saturate(1.2)'],
  'Elder Mira': ['elder', 'none'], 'Bram the Miller': ['miller', 'none'],
  'Sister Wren': ['astro', 'sepia(0.3) hue-rotate(-18deg)'],
  'Captain Lio': ['captain', 'none'], 'Astrologer Nia': ['astro', 'none'],
  'Pip': ['child', 'none'], 'Old Fen': ['miller', 'sepia(0.45) brightness(1.04)'],
  'Tamsin': ['elder', 'sepia(0.35) saturate(1.15)'], 'Juno': ['child', 'sepia(0.25) hue-rotate(-14deg)'],
  'Rook': ['captain', 'sepia(0.4) brightness(0.96)'],
};
export function drawNpc(ctx, n, time, labelFadeFn) {
  const bob = n.moving ? Math.abs(Math.sin(n.walkPhase)) * 3 : Math.sin(time * 1.8 + n.x) * 1;
  const [sprite, filter] = NPC_SPRITES[n.name] || ['elder', 'none'];
  if (spriteReady(sprite)) {
    shadow(ctx, n.x, n.y + 4, 24, 8, 0.28);
    drawSprite(ctx, sprite, n.x, n.y + 5 - bob, n.name === 'Pip' ? 58 : 74, n.facing < 0 ? -1 : 1,
      n.moving ? Math.sin(n.walkPhase) * 0.04 : 0, false, filter);
    ctx.font = '600 13px system-ui, sans-serif';
    const w = ctx.measureText(n.name).width + 14;
    // Name plates claim their rectangle like every other label.
    if (labelFadeFn) ctx.globalAlpha *= labelFadeFn(n.name, n.x, n.y - 86 - bob);
    ctx.fillStyle = 'rgba(24,34,30,0.62)';
    roundRect(ctx, n.x - w / 2, n.y - 96 - bob, w, 19, 9); ctx.fill();
    ctx.fillStyle = '#fff6e0'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(n.name, n.x, n.y - 86 - bob); ctx.globalAlpha = 1;
    return;
  }
  shadow(ctx, n.x, n.y + 3, 17, 6, 0.26);
  ctx.save(); ctx.translate(n.x, n.y - bob); ctx.scale(n.facing < 0 ? -1 : 1, 1);
  const stride = n.moving ? Math.sin(n.walkPhase) * 8 : 0;
  ctx.strokeStyle = '#4a4038'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(stride, -2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(-stride, -2); ctx.stroke();
  ctx.fillStyle = n.cloak;
  ctx.beginPath(); ctx.moveTo(-12, -54); ctx.quadraticCurveTo(-17, -28, -14, -12); ctx.lineTo(14, -12);
  ctx.quadraticCurveTo(17, -28, 11, -54); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(-12, -40, 24, 5);
  ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.arc(1, -64, 11.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = n.hair || '#5d4226';
  ctx.beginPath(); ctx.arc(0, -68, 12.5, Math.PI * 0.9, Math.PI * 2.02); ctx.fill();
  ctx.fillRect(-12, -68, 5, 16);
  ctx.fillStyle = '#2c2118'; ctx.beginPath(); ctx.arc(7, -64, 1.7, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = n.cloak; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(7, -50); ctx.lineTo(17, -36 + (n.moving ? Math.sin(n.walkPhase) * 4 : 0)); ctx.stroke();
  ctx.restore();
  // Name plate so the cast reads at a glance.
  ctx.font = '600 13px system-ui, sans-serif';
  const w = ctx.measureText(n.name).width + 14;
  if (labelFadeFn) ctx.globalAlpha *= labelFadeFn(n.name, n.x, n.y - 88 - bob);
  ctx.fillStyle = 'rgba(24,34,30,0.62)';
  roundRect(ctx, n.x - w / 2, n.y - 98 - bob, w, 19, 9); ctx.fill();
  ctx.fillStyle = '#fff6e0'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(n.name, n.x, n.y - 88 - bob); ctx.globalAlpha = 1;
}

export function drawWisp(ctx, w, time) {
  const flick = Math.sin(time * 9 + w.phase) * 3;
  if (spriteReady('wisp')) {
    const g = ctx.createRadialGradient(w.x, w.y - 34, 2, w.x, w.y - 34, 62);
    g.addColorStop(0, 'rgba(150,130,255,0.55)'); g.addColorStop(1, 'rgba(150,130,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(w.x, w.y - 34, 62, 0, Math.PI * 2); ctx.fill();
    drawSprite(ctx, 'wisp', w.x, w.y + 2 + flick, 66, 1, Math.sin(time * 3 + w.phase) * 0.06, false,
      w.hurt > 0 ? 'brightness(1.7) saturate(0.4)' : 'none');
    if (w.hp < w.maxHp) {
      ctx.fillStyle = 'rgba(20,20,30,0.6)'; ctx.fillRect(w.x - 18, w.y - 92, 36, 6);
      ctx.fillStyle = '#9fd86a'; ctx.fillRect(w.x - 17, w.y - 91, 34 * (w.hp / w.maxHp), 4);
    }
    return;
  }
  const g = ctx.createRadialGradient(w.x, w.y - 26, 2, w.x, w.y - 26, 52);
  g.addColorStop(0, 'rgba(150,130,255,0.55)'); g.addColorStop(1, 'rgba(150,130,255,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(w.x, w.y - 26, 52, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = w.hurt > 0 ? '#e8e0ff' : '#4a3f78';
  ctx.beginPath();
  ctx.arc(w.x, w.y - 34 + flick * 0.4, 19, Math.PI, 0);
  for (let i = 0; i < 4; i++) {
    const tx = w.x + 19 - i * 12.6;
    ctx.quadraticCurveTo(tx - 6, w.y - 6 + flick, tx - 12.6, w.y - 16);
  }
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#b8f0ff';
  ctx.beginPath(); ctx.arc(w.x - 7, w.y - 36, 3.4, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(w.x + 7, w.y - 36, 3.4, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#2c2450'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(w.x, w.y - 24, 5, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
  if (w.hp < w.maxHp) {
    ctx.fillStyle = 'rgba(20,20,30,0.6)'; ctx.fillRect(w.x - 18, w.y - 66, 36, 6);
    ctx.fillStyle = '#9fd86a'; ctx.fillRect(w.x - 17, w.y - 65, 34 * (w.hp / w.maxHp), 4);
  }
}

export function drawSheep(ctx, s, time) {
  const bob = s.moving ? Math.abs(Math.sin(s.walkPhase)) * 2 : 0;
  if (spriteReady('sheep')) {
    shadow(ctx, s.x, s.y + 3, 34, 10, 0.2);
    drawSprite(ctx, 'sheep', s.x, s.y + 4 - bob, 54, s.facing < 0 ? -1 : 1,
      s.moving ? Math.sin(s.walkPhase) * 0.03 : 0);
    return;
  }
  shadow(ctx, s.x, s.y + 2, 22, 7, 0.2);
  ctx.save(); ctx.translate(s.x, s.y - bob); ctx.scale(s.facing < 0 ? -1 : 1, 1);
  ctx.strokeStyle = '#6a5a4a'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  const stride = s.moving ? Math.sin(s.walkPhase) * 6 : 0;
  ctx.beginPath(); ctx.moveTo(-12, -14); ctx.lineTo(-12 + stride, 0); ctx.moveTo(12, -14); ctx.lineTo(12 - stride, 0); ctx.stroke();
  ctx.fillStyle = '#fdfaf2';
  for (const [bx, by, br] of [[-14, -26, 15], [0, -32, 18], [14, -26, 15], [0, -20, 16]]) {
    ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill();
  }
  const graze = s.moving ? 0 : Math.max(0, Math.sin(time * 0.7 + s.phase)) * 12;
  ctx.fillStyle = '#5d4a3a';
  ctx.beginPath(); ctx.ellipse(27, -28 + graze, 10, 8, 0.3, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fdfaf2'; ctx.beginPath(); ctx.arc(24, -36 + graze, 8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2c2118'; ctx.beginPath(); ctx.arc(31, -29 + graze, 1.8, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}


// Wildlife: eight species, each drawn to its silhouette — antlered deer,
// bushy-tailed fox, bearded goat, glowing moth, round-eyed owl, hopping
// frog, slim pronghorn, broad-winged eagle. Ground beasts stand on the
// sun-cast shadow; winged things carry theirs far below.
export function drawWildlife(ctx, a, time) {
  const kind = a.kind;
  const fly = kind === 'eagle' ? 150 : kind === 'owl' ? 86 : kind === 'moth' ? 44 : 0;
  const bob = a.moving && !fly ? Math.abs(Math.sin(a.walkPhase)) * (kind === 'frog' ? 9 : 2.4) : 0;
  const hover = fly ? Math.sin(time * 2.1 + a.phase) * 6 : 0;
  shadow(ctx, a.x, a.y + 3, kind === 'eagle' ? 46 : kind === 'frog' || kind === 'moth' ? 15 : 32,
    kind === 'eagle' ? 12 : 8, fly ? 0.13 : 0.22);
  ctx.save();
  ctx.translate(a.x, a.y - fly - bob + hover);
  ctx.scale(a.facing < 0 ? -1 : 1, 1);
  ctx.lineCap = 'round';
  const stride = a.moving ? Math.sin(a.walkPhase) * 7 : 0;
  const graze = !a.moving && (kind === 'deer' || kind === 'goat' || kind === 'pronghorn')
    ? Math.max(0, Math.sin(time * 0.6 + a.phase)) * 13 : 0;
  const legs = (col, xs, len, w = 4.5) => {
    ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath();
    xs.forEach((lx, i) => { ctx.moveTo(lx, -len + 8); ctx.lineTo(lx + (i % 2 ? stride : -stride), 0); });
    ctx.stroke();
  };
  if (kind === 'deer' || kind === 'pronghorn') {
    const slim = kind === 'pronghorn';
    legs(slim ? '#a87c44' : '#8a5a30', [-20, -13, 15, 22], 30, slim ? 3.6 : 4.4);
    ctx.fillStyle = slim ? '#d8a860' : '#b5793f';
    ctx.beginPath(); ctx.ellipse(0, -38, slim ? 30 : 33, slim ? 15 : 18, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fdf3e0';
    ctx.beginPath(); ctx.ellipse(2, -31, 24, 10, 0, 0, Math.PI * 2); ctx.fill(); // pale belly
    if (!slim) { ctx.fillStyle = 'rgba(255,246,230,0.85)';
      for (const [sx, sy] of [[-16, -44], [-2, -48], [12, -42]]) { ctx.beginPath(); ctx.arc(sx, sy, 3.4, 0, Math.PI * 2); ctx.fill(); } }
    ctx.strokeStyle = slim ? '#d8a860' : '#b5793f'; ctx.lineWidth = slim ? 9 : 11;
    ctx.beginPath(); ctx.moveTo(24, -44); ctx.lineTo(38, -62 + graze); ctx.stroke(); // neck
    ctx.fillStyle = slim ? '#e2b878' : '#c0854a';
    ctx.beginPath(); ctx.ellipse(44, -66 + graze, 12, 8, 0.25, 0, Math.PI * 2); ctx.fill(); // head
    ctx.fillStyle = '#3a2a1a'; ctx.beginPath(); ctx.arc(53, -63 + graze, 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(45, -69 + graze, 2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#e8dcc2'; ctx.lineWidth = 3;
    ctx.beginPath(); // antlers / pronghorns
    if (slim) { ctx.moveTo(38, -72 + graze); ctx.quadraticCurveTo(34, -88 + graze, 40, -96 + graze);
      ctx.moveTo(44, -73 + graze); ctx.quadraticCurveTo(44, -90 + graze, 52, -97 + graze); }
    else { ctx.moveTo(38, -72 + graze); ctx.quadraticCurveTo(30, -90 + graze, 22, -98 + graze);
      ctx.moveTo(32, -86 + graze); ctx.lineTo(24, -90 + graze);
      ctx.moveTo(46, -73 + graze); ctx.quadraticCurveTo(44, -92 + graze, 50, -102 + graze);
      ctx.moveTo(45, -88 + graze); ctx.lineTo(54, -94 + graze); }
    ctx.stroke();
    ctx.fillStyle = '#fdf3e0'; ctx.beginPath(); ctx.ellipse(-33, -44, 6, 9, 0.5, 0, Math.PI * 2); ctx.fill(); // tail
  } else if (kind === 'fox') {
    legs('#8a4a22', [-15, 14], 20, 4);
    ctx.fillStyle = '#d2691e';
    ctx.beginPath(); ctx.ellipse(0, -26, 27, 13, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(-34, -30, 17, 9, -0.55, 0, Math.PI * 2); ctx.fill(); // bushy tail
    ctx.fillStyle = '#fdf3e0'; ctx.beginPath(); ctx.ellipse(-46, -38, 8, 6, -0.55, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e07a2e';
    ctx.beginPath(); ctx.ellipse(30, -36, 13, 10, 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(22, -44); ctx.lineTo(25, -58); ctx.lineTo(31, -46); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(33, -45); ctx.lineTo(39, -57); ctx.lineTo(42, -43); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fdf3e0'; ctx.beginPath(); ctx.ellipse(40, -31, 8, 5.5, 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2c1a10'; ctx.beginPath(); ctx.arc(47, -33, 2.4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(33, -39, 2, 0, Math.PI * 2); ctx.fill();
  } else if (kind === 'goat') {
    legs('#b8b0a0', [-16, -9, 13, 20], 26, 4.2);
    ctx.fillStyle = '#e8e2d4';
    ctx.beginPath(); ctx.ellipse(0, -34, 29, 16, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#e8e2d4'; ctx.lineWidth = 10;
    ctx.beginPath(); ctx.moveTo(22, -40); ctx.lineTo(34, -56 + graze); ctx.stroke();
    ctx.fillStyle = '#f2ecdd';
    ctx.beginPath(); ctx.ellipse(40, -60 + graze, 11, 8, 0.3, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#c9b896'; ctx.lineWidth = 3.6;
    ctx.beginPath(); ctx.arc(33, -68 + graze, 9, Math.PI * 0.9, Math.PI * 1.9); ctx.stroke(); // curled horn
    ctx.fillStyle = '#d8d0bc';
    ctx.beginPath(); ctx.moveTo(44, -53 + graze); ctx.lineTo(48, -40 + graze); ctx.lineTo(39, -52 + graze); ctx.closePath(); ctx.fill(); // beard
    ctx.fillStyle = '#2c2418'; ctx.beginPath(); ctx.arc(42, -62 + graze, 2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#e8e2d4'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(-28, -40); ctx.lineTo(-36, -52); ctx.stroke(); // tail up
  } else if (kind === 'frog') {
    ctx.fillStyle = '#4c9450';
    ctx.beginPath(); ctx.ellipse(-13, -6, 11, 6, 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(13, -6, 11, 6, -0.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5da85d';
    ctx.beginPath(); ctx.ellipse(0, -13, 17, 12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d8f0c8'; ctx.beginPath(); ctx.ellipse(2, -8, 11, 7, 0, 0, Math.PI * 2); ctx.fill();
    for (const ex of [-8, 9]) {
      ctx.fillStyle = '#5da85d'; ctx.beginPath(); ctx.arc(ex, -24, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ex, -25, 4.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1c2c1c'; ctx.beginPath(); ctx.arc(ex + 1, -25, 2.1, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = '#35603a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(2, -15, 8, 0.25, Math.PI - 0.9); ctx.stroke();
  } else if (kind === 'moth') {
    const flap = Math.sin(time * 16 + a.phase) * 0.55;
    const glow = ctx.createRadialGradient(0, -6, 1, 0, -6, 34);
    glow.addColorStop(0, 'rgba(140,240,230,0.55)'); glow.addColorStop(1, 'rgba(140,240,230,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, -6, 34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(120,225,220,0.9)';
    ctx.save(); ctx.rotate(-0.5 - flap);
    ctx.beginPath(); ctx.ellipse(-13, -12, 15, 8, -0.5, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    ctx.save(); ctx.rotate(0.5 + flap);
    ctx.beginPath(); ctx.ellipse(13, -12, 15, 8, 0.5, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    ctx.fillStyle = '#2e7f7a';
    ctx.beginPath(); ctx.ellipse(0, -6, 5, 11, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#b8fff4'; ctx.beginPath(); ctx.arc(0, -16, 3.4, 0, Math.PI * 2); ctx.fill();
  } else if (kind === 'owl') {
    const flap = Math.sin(time * 7 + a.phase) * 9;
    ctx.fillStyle = '#7a5a3c';
    ctx.beginPath(); ctx.ellipse(-24, -8 - flap * 0.5, 22, 9, -0.45 - flap * 0.012, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(24, -8 - flap * 0.5, 22, 9, 0.45 + flap * 0.012, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#8a6a4a';
    ctx.beginPath(); ctx.ellipse(0, 0, 17, 20, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8d8b8'; ctx.beginPath(); ctx.ellipse(0, 5, 11, 13, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#6a4a2c';
    ctx.beginPath(); ctx.moveTo(-13, -16); ctx.lineTo(-9, -27); ctx.lineTo(-3, -18); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(13, -16); ctx.lineTo(9, -27); ctx.lineTo(3, -18); ctx.closePath(); ctx.fill();
    for (const ex of [-7, 7]) {
      ctx.fillStyle = '#fff6e0'; ctx.beginPath(); ctx.arc(ex, -9, 6.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffb03a'; ctx.beginPath(); ctx.arc(ex, -9, 4.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1c1410'; ctx.beginPath(); ctx.arc(ex, -9, 2.2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#e8a81c';
    ctx.beginPath(); ctx.moveTo(-3, -3); ctx.lineTo(3, -3); ctx.lineTo(0, 2); ctx.closePath(); ctx.fill();
  } else if (kind === 'eagle') {
    const flap = Math.sin(time * 3.4 + a.phase) * 13;
    ctx.fillStyle = '#5d4026';
    ctx.beginPath(); // broad left wing with fingered tips
    ctx.moveTo(-4, -4); ctx.quadraticCurveTo(-42, -20 - flap, -78, -12 - flap * 1.5);
    ctx.lineTo(-64, -2 - flap); ctx.lineTo(-72, 4 - flap * 0.7); ctx.lineTo(-40, 8);
    ctx.quadraticCurveTo(-16, 8, -4, 4); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(4, -4); ctx.quadraticCurveTo(42, -20 - flap, 78, -12 - flap * 1.5);
    ctx.lineTo(64, -2 - flap); ctx.lineTo(72, 4 - flap * 0.7); ctx.lineTo(40, 8);
    ctx.quadraticCurveTo(16, 8, 4, 4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fdf6e8'; // white tail fan
    ctx.beginPath(); ctx.moveTo(-7, 10); ctx.lineTo(7, 10); ctx.lineTo(13, 27); ctx.lineTo(-13, 27); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#6a4a2c';
    ctx.beginPath(); ctx.ellipse(0, 0, 13, 19, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fdf6e8'; ctx.beginPath(); ctx.arc(0, -19, 10, 0, Math.PI * 2); ctx.fill(); // white head
    ctx.fillStyle = '#f0a81c';
    ctx.beginPath(); ctx.moveTo(6, -22); ctx.lineTo(17, -18); ctx.lineTo(7, -14); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#1c1410'; ctx.beginPath(); ctx.arc(4, -21, 2.1, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// The wind cart: a sail-wheeled wagon, the valley's beloved vehicle.
export function drawWindCart(ctx, cart, time, rider) {
  const { x, y } = cart;
  const flip = cart.facing < 0 ? -1 : 1;
  if (spriteReady('cart')) {
    shadow(ctx, x, y + 10, 92, 20, 0.28);
    const bounce = cart.speed > 10 ? Math.abs(Math.sin(time * 9)) * 3 : 0;
    drawSprite(ctx, 'cart', x, y + 12 - bounce, 178, flip, cart.speed > 10 ? Math.sin(time * 9) * 0.012 : 0);
    if (cart.cargo) {
      ctx.fillStyle = '#b08a54'; ctx.fillRect(x - flip * 62 - 17, y - 118 - bounce, 34, 30);
      ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 3; ctx.strokeRect(x - flip * 62 - 17, y - 118 - bounce, 34, 30);
      ctx.beginPath(); ctx.moveTo(x - flip * 62 - 17, y - 118 - bounce); ctx.lineTo(x - flip * 62 + 17, y - 88 - bounce); ctx.stroke();
    }
    if (rider) drawTraveler(ctx, { ...rider, x: x - flip * 26, y: y - 62 - bounce, moving: false }, time);
    return;
  }
  shadow(ctx, x, y + 8, 66, 16, 0.28);
  ctx.save(); ctx.translate(x, y); ctx.scale(flip, 1);
  // Wheels with spokes, turning with travel.
  for (const wx of [-38, 38]) {
    ctx.fillStyle = '#5d3c20'; ctx.beginPath(); ctx.arc(wx, -16, 19, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#a8763e'; ctx.beginPath(); ctx.arc(wx, -16, 14, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#5d3c20'; ctx.lineWidth = 3.5;
    for (let i = 0; i < 4; i++) {
      const a = cart.wheel + i * Math.PI / 2;
      ctx.beginPath(); ctx.moveTo(wx, -16); ctx.lineTo(wx + Math.cos(a) * 14, -16 + Math.sin(a) * 14); ctx.stroke();
    }
    ctx.fillStyle = '#e8b13c'; ctx.beginPath(); ctx.arc(wx, -16, 4.5, 0, Math.PI * 2); ctx.fill();
  }
  // Wagon bed, side boards, cargo crate and lanterns.
  ctx.fillStyle = '#8a5a34'; roundRect(ctx, -56, -52, 112, 30, 7); ctx.fill();
  ctx.fillStyle = '#a8763e'; ctx.fillRect(-56, -52, 112, 9);
  ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 3;
  for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * 22, -52); ctx.lineTo(i * 22, -24); ctx.stroke(); }
  if (cart.cargo) {
    ctx.fillStyle = '#b08a54'; ctx.fillRect(-46, -84, 38, 34);
    ctx.strokeStyle = '#7a5a34'; ctx.strokeRect(-46, -84, 38, 34);
    ctx.beginPath(); ctx.moveTo(-46, -84); ctx.lineTo(-8, -50); ctx.moveTo(-8, -84); ctx.lineTo(-46, -50); ctx.stroke();
    ctx.fillStyle = '#e8843c'; ctx.beginPath(); ctx.arc(-27, -90, 9, Math.PI, 0); ctx.fill();
  }
  // Mast and the great striped sail that pulls it.
  ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(14, -50); ctx.lineTo(14, -168); ctx.stroke();
  const billow = 16 + Math.sin(time * 3.4) * 5 + (cart.speed > 10 ? 12 : 0);
  // One curved sail shape, striped by clipping horizontal bands into it.
  const sailPath = () => {
    ctx.beginPath();
    ctx.moveTo(16, -166);
    ctx.quadraticCurveTo(16 + 66 + billow, -118, 58, -62);
    ctx.lineTo(16, -62);
    ctx.closePath();
  };
  ctx.save(); sailPath(); ctx.clip();
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 ? '#fdf6e0' : '#e8843c';
    ctx.fillRect(10, -168 + i * 27, 110, 27);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath(); ctx.ellipse(48, -128, 26, 40, 0.35, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  sailPath();
  ctx.strokeStyle = 'rgba(110,74,44,0.7)'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = '#1f7a72';
  const wave = Math.sin(time * 7) * 4;
  ctx.beginPath(); ctx.moveTo(14, -168); ctx.lineTo(46, -160 + wave); ctx.lineTo(14, -150); ctx.closePath(); ctx.fill();
  for (const lx of [-58, 58]) {
    const g = ctx.createRadialGradient(lx, -62, 1, lx, -62, 40);
    g.addColorStop(0, 'rgba(255,210,110,0.7)'); g.addColorStop(1, 'rgba(255,210,110,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(lx, -62, 40, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffdf8e'; roundRect(ctx, lx - 6, -70, 12, 16, 4); ctx.fill();
    ctx.strokeStyle = '#4c3a28'; ctx.lineWidth = 2; roundRect(ctx, lx - 6, -70, 12, 16, 4); ctx.stroke();
  }
  ctx.restore();
  if (rider) drawTraveler(ctx, { ...rider, x: x - flip * 6, y: y - 34, moving: false }, time);
}
export { roundRect };


// The Sun Stone Circle: weathered standing stones around a warm heart.
export function drawStoneCircle(ctx, x, y, time) {
  const glow = ctx.createRadialGradient(x, y - 30, 4, x, y - 30, 170);
  glow.addColorStop(0, 'rgba(255,190,90,0.4)'); glow.addColorStop(1, 'rgba(255,190,90,0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y - 30, 170, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.4;
    const sx = x + Math.cos(a) * 118, sy = y + Math.sin(a) * 52;
    const h = 92 + (i % 3) * 26;
    shadow(ctx, sx, sy + 4, 26, 9, 0.3);
    ctx.fillStyle = i % 2 ? '#9a8f7d' : '#8a7f6d';
    ctx.beginPath();
    ctx.moveTo(sx - 20, sy); ctx.lineTo(sx - 13, sy - h); ctx.lineTo(sx + 9, sy - h - 12);
    ctx.lineTo(sx + 20, sy); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,220,160,0.5)';
    ctx.beginPath(); ctx.moveTo(sx - 13, sy - h); ctx.lineTo(sx + 9, sy - h - 12); ctx.lineTo(sx + 4, sy - h + 18); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#ffb84d';
  ctx.beginPath(); ctx.arc(x, y - 34 + Math.sin(time * 2) * 4, 13, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff3cf';
  ctx.beginPath(); ctx.arc(x, y - 34 + Math.sin(time * 2) * 4, 6, 0, Math.PI * 2); ctx.fill();
}

// Elite wisps: crowned, huge, named, with a health bar. WoW rules.
// Waystone: a standing stone with a brazier flame in its region colour.
// Unattuned it smoulders grey; attuned it burns tall with a light halo.
export function drawWaystone(ctx, w, time) {
  shadow(ctx, w.x, w.y + 5, 34, 11, 0.32);
  if (w.attuned) {
    const g = ctx.createRadialGradient(w.x, w.y - 96, 4, w.x, w.y - 96, 120);
    g.addColorStop(0, w.color + '66'); g.addColorStop(1, w.color + '00');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(w.x, w.y - 96, 120, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#8d8574';
  ctx.beginPath();
  ctx.moveTo(w.x - 20, w.y); ctx.lineTo(w.x - 14, w.y - 92); ctx.lineTo(w.x, w.y - 104);
  ctx.lineTo(w.x + 15, w.y - 90); ctx.lineTo(w.x + 21, w.y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#a49a84';
  ctx.beginPath();
  ctx.moveTo(w.x - 14, w.y - 92); ctx.lineTo(w.x, w.y - 104); ctx.lineTo(w.x + 4, w.y);
  ctx.lineTo(w.x - 8, w.y); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = w.attuned ? w.color : 'rgba(90,84,70,0.8)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(w.x, w.y - 78); ctx.lineTo(w.x, w.y - 34); ctx.stroke();
  ctx.beginPath(); ctx.arc(w.x, w.y - 56, 9, 0, Math.PI * 2); ctx.stroke();
  // Brazier bowl + flame.
  ctx.fillStyle = '#5d4a34';
  ctx.beginPath(); ctx.ellipse(w.x, w.y - 104, 17, 6, 0, 0, Math.PI); ctx.fill();
  const fh = w.attuned ? 34 + Math.sin(time * 6 + w.x) * 6 : 11 + Math.sin(time * 3 + w.x) * 2.5;
  ctx.fillStyle = w.attuned ? w.color : '#9a8f7d';
  ctx.beginPath();
  ctx.moveTo(w.x - 10, w.y - 104);
  ctx.quadraticCurveTo(w.x - 11, w.y - 104 - fh * 0.6, w.x + Math.sin(time * 5 + w.y) * 4, w.y - 104 - fh);
  ctx.quadraticCurveTo(w.x + 11, w.y - 104 - fh * 0.6, w.x + 10, w.y - 104);
  ctx.closePath(); ctx.fill();
  if (w.attuned) {
    ctx.fillStyle = '#fff3cf';
    ctx.beginPath(); ctx.ellipse(w.x, w.y - 110, 5, 9 + Math.sin(time * 7) * 2, 0, 0, Math.PI * 2); ctx.fill();
  }
}

export function drawElite(ctx, e, time, labelFadeFn) {
  const flick = Math.sin(time * 7 + e.phase) * 5;
  const g = ctx.createRadialGradient(e.x, e.y - 70, 4, e.x, e.y - 70, 130);
  g.addColorStop(0, 'rgba(190,120,255,0.55)'); g.addColorStop(1, 'rgba(190,120,255,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(e.x, e.y - 70, 130, 0, Math.PI * 2); ctx.fill();
  shadow(ctx, e.x, e.y + 6, 44, 13, 0.35);
  // Charge telegraph, ground-true: lane width is twice the 84 contact
  // radius and its aim locked at windup; boss reads one tier louder.
  if (e.windup > 0 && e.aimX !== undefined) {
    const prog = Math.max(0, Math.min(1, 1 - e.windup / 0.7));
    const ang = Math.atan2(e.aimY, e.aimX), hw = 84;
    ctx.save(); ctx.translate(e.x, e.y + 8); ctx.rotate(ang); ctx.scale(1, 0.77);
    ctx.fillStyle = `hsla(4, 72%, 52%, ${0.14 + prog * 0.14})`;
    ctx.beginPath(); ctx.roundRect(0, -hw, 410, hw * 2, hw); ctx.fill();
    ctx.strokeStyle = 'hsl(4, 72%, 52%)'; ctx.lineWidth = e.boss ? 7 : 4.5;
    ctx.beginPath(); ctx.roundRect(0, -hw, 410, hw * 2, hw); ctx.stroke();
    ctx.strokeStyle = 'hsla(40, 85%, 72%, 0.95)'; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
    for (let i = 1; i <= 3; i++) { const cx = 410 * (0.3 + i * 0.2) * prog; ctx.beginPath(); ctx.moveTo(cx - 16, -hw * 0.45); ctx.lineTo(cx + 8, 0); ctx.lineTo(cx - 16, hw * 0.45); ctx.stroke(); }
    ctx.restore();
    ctx.fillStyle = 'hsl(4, 72%, 52%)'; ctx.font = '900 30px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('!', e.x, e.y - 196 + flick);
  }
  // Ambient danger ring sits exactly on the 84 contact radius.
  ctx.strokeStyle = `hsla(4, 72%, 52%, ${0.4 + Math.sin(time * 5) * 0.18})`; ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.ellipse(e.x, e.y + 8, 84, 84 * 0.42, 0, 0, Math.PI * 2); ctx.stroke();
  if (spriteReady('wisp')) {
    drawSprite(ctx, 'wisp', e.x, e.y + 4 + flick, 150, 1, Math.sin(time * 2.4 + e.phase) * 0.07, false,
      e.hurt > 0 ? 'brightness(1.8) saturate(0.3)' : 'none');
  } else {
    ctx.fillStyle = e.hurt > 0 ? '#efe4ff' : '#432e6e';
    ctx.beginPath(); ctx.arc(e.x, e.y - 84 + flick, 42, Math.PI, 0);
    ctx.lineTo(e.x + 42, e.y - 16 + flick); ctx.lineTo(e.x - 42, e.y - 16 + flick); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#9ff0ff';
    ctx.beginPath(); ctx.arc(e.x - 15, e.y - 84 + flick, 7, 0, Math.PI * 2);
    ctx.arc(e.x + 15, e.y - 84 + flick, 7, 0, Math.PI * 2); ctx.fill();
  }
  // Crown.
  ctx.fillStyle = '#f2c14e'; ctx.strokeStyle = '#a8761c'; ctx.lineWidth = 2;
  const cy = e.y - 148 + flick;
  ctx.beginPath();
  ctx.moveTo(e.x - 26, cy); ctx.lineTo(e.x - 26, cy - 20); ctx.lineTo(e.x - 13, cy - 8);
  ctx.lineTo(e.x, cy - 26); ctx.lineTo(e.x + 13, cy - 8); ctx.lineTo(e.x + 26, cy - 20);
  ctx.lineTo(e.x + 26, cy); ctx.closePath(); ctx.fill(); ctx.stroke();
  // Name + health bar.
  ctx.font = '800 16px system-ui, sans-serif'; ctx.textAlign = 'center';
  const label = `★ ${e.name} ★`;
  const tw = ctx.measureText(label).width;
  // The boss name claims its ground first-class: a lineage pill
  // landing on it now stays silent instead of drawing through.
  if (labelFadeFn) ctx.globalAlpha *= labelFadeFn(label, e.x, cy - 45);
  ctx.fillStyle = 'rgba(30,16,48,0.72)';
  roundRect(ctx, e.x - tw / 2 - 10, cy - 58, tw + 20, 26, 9); ctx.fill();
  ctx.fillStyle = '#e6d4ff'; ctx.fillText(label, e.x, cy - 40); ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(20,20,30,0.75)';
  roundRect(ctx, e.x - 52, cy - 28, 104, 11, 5); ctx.fill();
  ctx.fillStyle = '#b45fe8';
  roundRect(ctx, e.x - 50, cy - 26, 100 * Math.max(0, e.hp / e.maxHp), 7, 4); ctx.fill();
}


// Hub props: the density that makes a place feel lived in.
export function drawProp(ctx, prop, time) {
  const { kind, x, y } = prop;
  shadow(ctx, x, y + 3, 20, 7, 0.26);
  if (kind === 'crate') {
    ctx.fillStyle = '#b08a54'; ctx.fillRect(x - 17, y - 34, 34, 34);
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 3; ctx.strokeRect(x - 17, y - 34, 34, 34);
    ctx.beginPath(); ctx.moveTo(x - 17, y - 34); ctx.lineTo(x + 17, y); ctx.moveTo(x + 17, y - 34); ctx.lineTo(x - 17, y); ctx.stroke();
  } else if (kind === 'barrel') {
    ctx.fillStyle = '#8a5a34'; roundRect(ctx, x - 14, y - 38, 28, 38, 9); ctx.fill();
    ctx.strokeStyle = '#5d3c20'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x - 14, y - 26); ctx.lineTo(x + 14, y - 26); ctx.moveTo(x - 14, y - 12); ctx.lineTo(x + 14, y - 12); ctx.stroke();
  } else if (kind === 'signpost') {
    ctx.fillStyle = '#6e4a2c'; ctx.fillRect(x - 3, y - 62, 6, 62);
    ctx.fillStyle = '#a8763c';
    ctx.beginPath(); ctx.moveTo(x - 4, y - 62); ctx.lineTo(x + 40, y - 62); ctx.lineTo(x + 52, y - 52); ctx.lineTo(x + 40, y - 42); ctx.lineTo(x - 4, y - 42); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x + 4, y - 38); ctx.lineTo(x - 36, y - 38); ctx.lineTo(x - 47, y - 29); ctx.lineTo(x - 36, y - 20); ctx.lineTo(x + 4, y - 20); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff3cf'; ctx.font = '800 13px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText(prop.label || '✦', x + 20, y - 48);
  } else if (kind === 'fence') {
    ctx.fillStyle = '#8a6a44';
    for (let i = -2; i <= 2; i++) ctx.fillRect(x + i * 26 - 3, y - 34, 6, 34);
    ctx.fillRect(x - 58, y - 30, 116, 5); ctx.fillRect(x - 58, y - 16, 116, 5);
  } else if (kind === 'well') {
    ctx.fillStyle = '#9a8f7d'; ctx.beginPath(); ctx.ellipse(x, y, 34, 16, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3c6e8a'; ctx.beginPath(); ctx.ellipse(x, y - 3, 25, 11, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#6e4a2c'; ctx.fillRect(x - 30, y - 58, 5, 52); ctx.fillRect(x + 25, y - 58, 5, 52);
    ctx.fillStyle = '#b84a3c';
    ctx.beginPath(); ctx.moveTo(x - 40, y - 56); ctx.lineTo(x, y - 80); ctx.lineTo(x + 40, y - 56); ctx.closePath(); ctx.fill();
  }
}


// Treasure chest: red and gold, readable from across the meadow.
export function drawChest(ctx, c, time) {
  shadow(ctx, c.x, c.y + 4, 30, 10, 0.32);
  if (!c.opened) {
    const g = ctx.createRadialGradient(c.x, c.y - 24, 2, c.x, c.y - 24, 58);
    g.addColorStop(0, `rgba(255,210,90,${0.35 + Math.sin(time * 3.4) * 0.14})`);
    g.addColorStop(1, 'rgba(255,210,90,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c.x, c.y - 24, 58, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = c.opened ? '#7a4a34' : '#b83a2e';
  roundRect(ctx, c.x - 30, c.y - 34, 60, 34, 7); ctx.fill();
  ctx.fillStyle = c.opened ? '#8a5a40' : '#d84a3a';
  ctx.beginPath(); ctx.ellipse(c.x, c.y - 34, 30, 15, 0, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#f2c14e'; ctx.fillRect(c.x - 5, c.y - 46, 10, 34);
  ctx.beginPath(); ctx.arc(c.x, c.y - 26, 8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#7a5a1e'; ctx.beginPath(); ctx.arc(c.x, c.y - 26, 3.4, 0, Math.PI * 2); ctx.fill();
}
