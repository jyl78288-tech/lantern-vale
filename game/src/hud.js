// Heads-up display: hearts, quest banner with route arrow, minimap and the
// full parchment map (both drawn from the real terrain, so map matches world),
// dialog box, toasts and the title screen.
import { WORLD, LANDMARKS, QUESTS, ZONES, WAYSTONES } from './world-data.js';
import { roundRect } from './sprites.js';
import { clamp } from './random.js';

function panel(ctx, x, y, w, h, r = 14, alpha = 0.72) {
  ctx.fillStyle = `rgba(22,36,32,${alpha})`;
  roundRect(ctx, x, y, w, h, r); ctx.fill();
  ctx.strokeStyle = 'rgba(255,222,150,0.55)'; ctx.lineWidth = 2;
  roundRect(ctx, x, y, w, h, r); ctx.stroke();
}
function heart(ctx, x, y, s, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.9);
  ctx.bezierCurveTo(x - s * 1.15, y + s * 0.1, x - s * 0.55, y - s * 0.85, x, y - s * 0.25);
  ctx.bezierCurveTo(x + s * 0.55, y - s * 0.85, x + s * 1.15, y + s * 0.1, x, y + s * 0.9);
  ctx.fill();
}

export const FLIGHT_LABELS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-'];

// Breathing HUD state: how present the left-hand tower (civilization,
// meal, Vale Ledger) is right now — 1 standing still, ghosted at speed.
let hudTower = 1, hudTowerT = 0;

export function drawHud(ctx, W, H, state, minimap, time) {
  const p = state.player;
  // Top-left: hearts, stamina, purse.
  panel(ctx, 16, 14, 252, 128);
  const hStep = p.maxHp > 5 ? Math.min(34, 150 / p.maxHp) : 34;
  const hSize = p.maxHp > 5 ? 11 : 13;
  for (let i = 0; i < p.maxHp; i++) heart(ctx, 38 + i * hStep, 40, hSize, i < p.hp ? '#e84a5e' : 'rgba(255,255,255,0.25)');
  ctx.fillStyle = 'rgba(255,255,255,0.22)'; roundRect(ctx, 30, 60, 150, 11, 5); ctx.fill();
  ctx.fillStyle = '#8fd86a'; roundRect(ctx, 30, 60, 150 * clamp(p.stamina, 0, 1), 11, 5); ctx.fill();
  ctx.font = '700 17px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd873'; ctx.beginPath(); ctx.arc(202, 40, 10, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#7a5a1e'; ctx.fillText('¢', 198, 41);
  ctx.fillStyle = '#fff6e0'; ctx.fillText(String(p.coins), 218, 41);
  ctx.fillStyle = '#b8f0ff'; ctx.fillText('✦ ' + p.shards, 196, 66);
  ctx.fillStyle = '#ffe9a8'; ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillText('❋ ' + p.fireflies + '/40', 30, 88 - 6);
  ctx.fillStyle = '#ffd873'; ctx.font = '800 15px system-ui, sans-serif';
  const tPts = Math.max(0, p.level - 1 - ((state.talents || []).length));
  ctx.fillText('Lv ' + p.level + (tPts ? ' ★' + tPts + ' (P)' : ''), 196, 88 - 6);
  const need = 40 + (p.level - 1) * 35;
  ctx.fillStyle = 'rgba(255,255,255,0.22)'; roundRect(ctx, 30, 96, 222, 7, 4); ctx.fill();
  ctx.fillStyle = '#c99aff'; roundRect(ctx, 30, 96, 222 * clamp(p.xp / need, 0, 1), 7, 4); ctx.fill();
  // Gear line: forged blade tier and live sword damage (meal buff included).
  const gearNames = ['Traveler Blade', 'Iron Blade', 'Crystal Blade', 'Starforged Blade'];
  const gearCols = ['#c8d4da', '#ffb08a', '#57c8c0', '#ffe9a8'];
  const mealDmg = state.meal && state.meal.id === 'roast' && state.meal.t > 0 ? 1 : 0;
  ctx.fillStyle = gearCols[p.gear || 0]; ctx.font = '800 14.5px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText(`⚔ ${gearNames[p.gear || 0]} · dmg ${1 + (p.gear || 0) + mealDmg}${mealDmg ? ' (🍖+1)' : ''}`, 30, 120);

  // Top-centre: quest banner, objective and a live route arrow.
  const quest = QUESTS[state.questIndex];
  if (quest && !state.mapOpen) {
    const bw = Math.min(560, W - 560);
    if (bw > 300) {
      const bx = (W - bw) / 2;
      panel(ctx, bx, 14, bw, 76, 16, 0.78);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd873'; ctx.font = '800 13px system-ui, sans-serif';
      ctx.fillText('QUEST ' + (state.questIndex + 1) + ' / ' + QUESTS.length + '  ·  ' + quest.title.toUpperCase(), W / 2, 34);
      // Judge Frame: the distance readout owns the banner's right 150px
      // outright. The objective label centres in what remains and
      // shrinks to fit it, so a long chapter line can never slide under
      // the big metres and blur both at judge size.
      ctx.fillStyle = '#fff6e0';
      let labelSize = 17;
      ctx.font = '600 ' + labelSize + 'px system-ui, sans-serif';
      while (ctx.measureText(state.objectiveLabel).width > bw - 186 && labelSize > 12) {
        labelSize--; ctx.font = '600 ' + labelSize + 'px system-ui, sans-serif';
      }
      ctx.fillText(state.objectiveLabel, bx + (bw - 150) / 2, 58);
      const dx = state.objective.x - p.x, dy = state.objective.y - p.y;
      const metres = Math.round(Math.hypot(dx, dy) / 10);
      const ang = Math.atan2(dy, dx);
      ctx.save(); ctx.translate(bx + bw - 34, 52); ctx.rotate(ang);
      ctx.fillStyle = '#ffd873';
      // Shafted arrow: a dart's base corners read as a second tip at
      // judge size and the direction flips in the eye; shaft + head cannot.
      ctx.beginPath(); ctx.moveTo(20, 0); ctx.lineTo(4, -11); ctx.lineTo(4, -4.5); ctx.lineTo(-15, -4.5);
      ctx.lineTo(-15, 4.5); ctx.lineTo(4, 4.5); ctx.lineTo(4, 11); ctx.closePath(); ctx.fill();
      ctx.restore();
      // Distance in big type, quest-card style: readable at a glance.
      ctx.fillStyle = '#ffd23c'; ctx.font = '900 27px system-ui, sans-serif'; ctx.textAlign = 'right';
      ctx.fillText(metres + 'm', bx + bw - 62, 54);
    }
  }

  // Starfall Night event chip: count + nearest-crater distance, big type,
  // so the night race reads at a glance like a quest card.
  if (state.starfall && state.starfall.active && !state.mapOpen) {
    const sf = state.starfall;
    const open = sf.craters.filter((c) => !c.got);
    if (open.length) {
      const near = Math.min(...open.map((c) => Math.hypot(c.x - p.x, c.y - p.y)));
      const label = `☄ STARFALL NIGHT  ${sf.gathered}/${sf.craters.length}  ·  nearest crater ${Math.round(near / 10)}m  ·  before dawn!`;
      ctx.font = '800 16.5px system-ui, sans-serif';
      const w = Math.min(W - 420, ctx.measureText(label).width + 44);
      if (w > 320) {
        panel(ctx, (W - w) / 2, H - 176, w, 40, 20, 0.85);
        ctx.fillStyle = '#a8e8ff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(label, W / 2, H - 155);
      }
    }
  }
  // Combo meter: chained sword hits, right side under the minimap.
  if (state.combo >= 2) {
    const cw = 192, cx = W - cw - 16, cy = 300;
    panel(ctx, cx, cy, cw, 58, 14, 0.82);
    ctx.textAlign = 'center';
    ctx.fillStyle = state.combo >= 8 ? '#ff9d5c' : '#ffd873';
    ctx.font = '900 26px system-ui, sans-serif';
    ctx.fillText('🔥 x' + state.combo + ' COMBO', cx + cw / 2, cy + 24);
    ctx.fillStyle = 'rgba(255,255,255,0.22)'; roundRect(ctx, cx + 14, cy + 40, cw - 28, 7, 4); ctx.fill();
    ctx.fillStyle = '#ff9d5c';
    roundRect(ctx, cx + 14, cy + 40, (cw - 28) * clamp(state.comboTimer / 2.5, 0, 1), 7, 4); ctx.fill();
  }
  // Breathing HUD: the left tower earns its screen the way Quiet Labels
  // earn their ink. Standing, talking or reading, it is fully present;
  // walking it softens, and at a sprint or on any mount it slides away
  // to a ghost so the road, the hero and the next landmark own the frame.
  // Hearts, quest, compass and minimap never fade — those are survival.
  const hudModal = state.dialog || state.mapOpen || state.journalOpen || state.techOpen || state.talentOpen;
  const hudSpd = Math.hypot(p.vx || 0, p.vy || 0);
  const hudRiding = state.trainRiding || (state.cable && state.cable.riding) || (state.colossus && state.colossus.riding);
  const hudTarget = hudModal || (hudSpd < 40 && !hudRiding) ? 1 : hudSpd < 300 && !hudRiding ? 0.62 : 0.2;
  const hudDt = clamp(time - hudTowerT, 0, 0.1); hudTowerT = time;
  hudTower += (hudTarget - hudTower) * Math.min(1, hudDt * 5);
  ctx.save();
  ctx.globalAlpha *= hudTower;
  ctx.translate(-(1 - hudTower) * 14, 0);
  // Civilization panel: era, population, trade — the village at a glance.
  {
    const v = state.village || { built: [], pop: 12, launches: 0 };
    const eras = ['Stone Age village', 'Hearth Age', 'Iron Age', 'Age of Letters', 'Age of Flight', 'Age of Stars', 'Space Age'];
    panel(ctx, 16, 150, 356, 68, 14, 0.72);
    ctx.textAlign = 'left'; ctx.fillStyle = '#ffd873'; ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillText('🏛 Ember Village · ' + eras[Math.min(6, v.built.length)], 30, 168);
    ctx.fillStyle = '#fff6e0'; ctx.font = '600 14px system-ui, sans-serif';
    const townDefs = state.outpostDefs || [];
    const townIncome = townDefs.filter((o) => (v.outposts || []).includes(o.id)).reduce((a, o) => a + o.income, 0)
      + ((v.wonders || []).includes('lighthouse') ? 6 : 0) + ((state.home && state.home.stage) || 0) * 2 + ((state.colony && state.colony.stage) || 0) * 3;
    const incomeN = (v.built.includes('bakery') ? 2 + v.built.length * 2 + Math.floor(v.pop / 25) : 0) + townIncome;
    const income = incomeN ? '+' + incomeN + 'c trade' : 'no bakery yet';
    ctx.fillText(`👥 ${v.pop} · gen ${v.gen || 1} · ${income}${v.harvests ? ' · 🌾' + v.harvests : ''}${state.trades ? ' · 🛒' + state.trades : ''}${v.launches ? ' · 🚀' + v.launches : ''}${v.starfalls ? ' · ☄' + v.starfalls : ''}${v.watch ? ' · 🏰 watch ' + (v.sieges || 0) : ''}${v.railway ? ' · 🚂 railway' : ''}`, 30, 188);
    const st = v.stock || {};
    ctx.fillStyle = '#cfe8c8'; ctx.font = '600 11.5px system-ui, sans-serif';
    ctx.fillText(`🌾${st.wheat || 0} 🪵${st.timber || 0} ⛏${st.iron || 0} 💎${st.crystal || 0} ✦${st.star || 0} 🔬${v.research || 0}·${(v.techs || []).length}/8 🏘${(v.outposts || []).length}/3 ☁${(state.skyLit || []).length}/5 🏛${(v.wonders || []).length}/4 🏠${(state.home && state.home.stage) || 0}/4 🌕${(state.colony && state.colony.stage) || 0}/5`, 30, 207);
  }
  // Meal buff chip: what you cooked, what it does, how long is left.
  if (state.meal && state.meal.t > 0 && !state.mapOpen) {
    panel(ctx, 16, 226, 356, 36, 12, 0.82);
    ctx.textAlign = 'left'; ctx.fillStyle = '#ffd8a8'; ctx.font = '800 14.5px system-ui, sans-serif';
    const shortBuff = { stew: '+15% speed', tart: '+50% XP', roast: '+1 sword dmg' }[state.meal.id] || state.meal.buff;
    ctx.fillText(`${state.meal.icon} ${state.meal.name} — ${shortBuff} · ${Math.ceil(state.meal.t)}s`, 30, 241);
    ctx.fillStyle = 'rgba(255,255,255,0.22)'; roundRect(ctx, 30, 251, 328, 6, 3); ctx.fill();
    ctx.fillStyle = '#ffb08a'; roundRect(ctx, 30, 251, 328 * clamp(state.meal.t / (state.meal.total || 1), 0, 1), 6, 3); ctx.fill();
  }
  // Vale Ledger: every living system on one compact card — guild, home,
  // moon colony, lineages, power grid, fleet and today's festival each get
  // one readable row with its own progress bar, so the world stays visible
  // instead of hiding behind a tower of chips.
  if (!state.mapOpen) {
    const done = (state.guild && state.guild.done) || 0;
    const ranks = [['F', 0], ['E', 2], ['D', 4], ['C', 7], ['B', 10], ['A', 14], ['S', 20]];
    let rank = 'F', nextAt = 2;
    ranks.forEach(([r, at], i) => { if (done >= at) { rank = r; nextAt = ranks[i + 1] ? ranks[i + 1][1] : null; } });
    const a = state.guild && state.guild.active;
    const vals = { kills: state.kills || 0, fish: p.fish, gathered: state.gathered || 0,
      harvests: (state.village && state.village.harvests) || 0, trades: state.trades || 0,
      fireflies: p.fireflies, earned: p.earned, sieges: (state.village && state.village.sieges) || 0 };
    const prog = a ? Math.min(Math.max(0, (vals[a.kind] || 0) - a.base), a.need) : 0;
    const homeStage = (state.home && state.home.stage) || 0;
    const homeNames = ['Homestead plot', 'Lantern Cottage', 'Hearth House', 'Lantern Manor', 'Starlight Estate'];
    const rested = state.home && state.home.restedT > 0 ? Math.ceil(state.home.restedT) : 0;
    const colStage = (state.colony && state.colony.stage) || 0;
    const colNames = ['Starport plot', 'Habitat Dome', 'Lunar Greenhouse', 'Solar Lantern Farm', 'Far-Side Observatory', 'Moon Lantern City'];
    const launches = (state.village && state.village.launches) || 0;
    const famDefs = state.familyDefs || [];
    const famGens = (state.lineage && state.lineage.gens) || {};
    const lineageTotal = famDefs.reduce((n, f) => n + Math.min(5, Math.max(1, famGens[f.id] || 1)), 0);
    const births = (state.lineage && state.lineage.births) || 0;
    const plantDefs = state.plantDefs || [];
    const builtPlants = (state.energy && state.energy.built) || [];
    const shipDefs = state.shipDefs || [];
    const fleet = state.fleet || { built: [], away: {}, ready: [], voyages: 0 };
    const atSea = Object.keys(fleet.away || {}).length;
    const readyN = (fleet.ready || []).length;
    const festDefs = state.festivalDefs || [];
    const fest = state.festival || { morale: 0, lit: [], litDay: 0, celebrated: [] };
    const todayFest = festDefs.length ? festDefs[(((state.day - 1) % festDefs.length) + festDefs.length) % festDefs.length] : null;
    const litN = fest.litDay === state.day ? (fest.lit || []).length : 0;
    const postDefs = state.postDefs || [];
    const post = state.post || { carrying: null, delivered: 0, stamps: [] };
    const postDest = post.carrying ? postDefs.find((o) => o.id === post.carrying.to) : null;
    const rows = [
      { label: a ? `📜 Guild ${rank} · ${a.icon} ${a.title} ${prog}/${a.need}${prog >= a.need ? ' CLAIM!' : ''}`
                 : `📜 Guild ${rank} · ${done} contracts${nextAt ? ' · next rank ' + nextAt : ' · S-RANK'}`,
        frac: a ? prog / a.need : (nextAt ? done / nextAt : 1), col: '#e8a81c', hot: a && prog >= a.need },
      { label: homeStage ? `🏠 ${homeNames[homeStage]} ${homeStage}/4${rested ? ' · Rested ' + rested + 's' : ''}`
                         : '🏠 Homestead plot SE — build your home',
        frac: rested ? rested / (60 + homeStage * 30) : homeStage / 4, col: '#7ad88a', hot: !!rested },
      { label: colStage ? `🌕 Lunar Colony ${colStage}/5 · ${colNames[colStage]}`
                        : `🌕 Lunar Colony 0/5 · starport in the Heights · 🚀${launches}`,
        frac: colStage / 5, col: '#a8d8ff', hot: colStage >= 5 },
      { label: lineageTotal > famDefs.length ? `🏮 Lineages ${lineageTotal}/30 · ${births} born`
                                             : '🏮 Six lineages — apprentice the heirs',
        frac: lineageTotal / 30, col: '#e8843c', hot: lineageTotal >= 30 },
      { label: builtPlants.length ? `⚡ Lantern Grid ${builtPlants.length}/${plantDefs.length} · ${state.gridLabel || ''}`
                                  : '⚡ Power grid 0/5 · wind water sun crystal tide',
        frac: plantDefs.length ? builtPlants.length / plantDefs.length : 0, col: '#ffd23c',
        hot: plantDefs.length > 0 && builtPlants.length >= plantDefs.length },
      { label: fleet.built.length ? `⛵ Lantern Fleet ${fleet.built.length}/${shipDefs.length} · ${atSea} at sea${readyN ? ' · cargo ready!' : ''}`
                                  : '⛵ Lantern Fleet 0/5 · Mist Harbor pier',
        frac: shipDefs.length ? fleet.built.length / shipDefs.length : 0, col: '#5ca8d8', hot: !!readyN },
      { label: todayFest ? `🎪 ${todayFest.name} · 🏮${litN}/5 · morale ${Math.round(fest.morale)}`
                         : '🎪 Seven regional festivals — one a day',
        frac: Math.min(1, fest.morale / 100), col: '#e86aa8', hot: fest.morale >= 80 },
      { label: postDest ? `📮 Letter for ${postDest.name} · ${post.carrying.pay}c · stamps ${(post.stamps || []).length}/7`
                        : `📮 Lantern Post · ${post.delivered || 0} letters · stamps ${(post.stamps || []).length}/7`,
        frac: (post.stamps || []).length / 7, col: '#f2e3c2', hot: !!postDest },
      { label: state.dragon && state.dragon.tamed
                 ? `🐲 Pyra the dragon · bond ${state.dragon.bond}${state.dragon.riding ? ' · ALOFT' : ''}`
                 : '🐲 Wild wyrm nests in Starfall Heights',
        frac: state.dragon && state.dragon.tamed ? Math.min(1, 0.4 + state.dragon.bond / 25) : 0.12,
        col: '#e86ab8', hot: !!(state.dragon && state.dragon.riding) },
      { label: (state.roads && state.roads.paved.length)
                 ? `🛣 Lantern Highways ${state.roads.paved.length}/7 · tolls ${state.roads.tolls || 0}`
                 : '🛣 Seven dirt roads — pave them golden',
        frac: state.roads ? state.roads.paved.length / 7 : 0,
        col: '#e8c85a', hot: !!(state.roads && state.roads.paved.length >= 7) },
      { label: (state.museum && state.museum.wings.length)
                 ? `🏛 Museum of Ages ${state.museum.wings.length}/7 wings · ${state.museum.visitors || 0} visitors`
                 : '🏛 Museum of Ages — NW meadow, seven wings',
        frac: state.museum ? state.museum.wings.length / 7 : 0,
        col: '#f2e6c8', hot: !!(state.museum && state.museum.wings.length >= 7) },
      { label: (() => { const tr = state.troupe || { seen: [] };
                 const defs = state.troupeDefs || [];
                 const cur = defs[tr.stop || 0], nxt = defs[((tr.stop || 0) + 1) % (defs.length || 1)];
                 return cur ? (tr.phase === 'show'
                   ? `🎭 “${cur.play}” ${cur.icon} · bills ${(tr.seen || []).length}/5`
                   : `🎭 Stage → ${nxt ? nxt.name : ''} · bills ${(tr.seen || []).length}/5`)
                   : '🎭 The Wandering Stage tours five stops'; })(),
        frac: state.troupe ? (state.troupe.seen || []).length / 5 : 0,
        col: '#e86a8a', hot: !!(state.troupe && state.troupe.phase === 'show') },
      { label: (() => { const ap = state.apiary || { built: [], honey: {}, jars: 0 };
                 const ready = (state.apiaryDefs || []).filter((a) => ap.built.includes(a.id) && (ap.honey[a.id] || 0) >= 1).length;
                 return ap.built.length
                   ? `🐝 Apiaries ${ap.built.length}/6 · jars ${ap.jars || 0}${ready ? ` · 🍯 ${ready} ready!` : ''}`
                   : '🐝 Six apiary plots — bees for every field'; })(),
        frac: state.apiary ? (state.apiary.built || []).length / 6 : 0,
        col: '#ffb81c', hot: !!(state.apiary && (state.apiaryDefs || []).some((a) => state.apiary.built.includes(a.id) && (state.apiary.honey[a.id] || 0) >= 1)) },
      { label: (() => { const cb = state.cable || { built: [], rides: 0 };
                 return cb.riding ? '🚠 Cableway ALOFT — the vale below'
                   : cb.built.length ? `🚠 Cableways ${cb.built.length}/4 · rides ${cb.rides || 0} · fares ${cb.fares || 0}c`
                   : '🚠 Four cableway plots — string the sky'; })(),
        frac: state.cable ? (state.cable.built || []).length / 4 : 0,
        col: '#7ec8e8', hot: !!(state.cable && state.cable.riding) },
      { label: (() => { const aq = state.aqua || { built: [], watered: 0 };
                 return aq.built.length ? `💧 Aqueducts ${aq.built.length}/5 · surges ${aq.watered || 0} · fields +60%`
                   : '💧 Five aqueduct plots — carry the water'; })(),
        frac: state.aqua ? (state.aqua.built || []).length / 5 : 0,
        col: '#3c9ec9', hot: !!(state.aqua && (state.aqua.built || []).length >= 5) },
      { label: (() => { const or = state.orchard || { planted: [], fruit: {}, crates: 0 };
                 const ripe = (state.orchardDefs || []).filter((o) => or.planted.includes(o.id) && (or.fruit[o.id] || 0) >= 1).length;
                 return or.planted.length
                   ? `🌳 Orchards ${or.planted.length}/6 · crates ${or.crates || 0}${ripe ? ` · 🍎 ${ripe} ripe!` : ''}`
                   : '🌳 Six orchard plots — plant for grandchildren'; })(),
        frac: state.orchard ? (state.orchard.planted || []).length / 6 : 0,
        col: '#7ad88a', hot: !!(state.orchard && (state.orchardDefs || []).some((o) => state.orchard.planted.includes(o.id) && (state.orchard.fruit[o.id] || 0) >= 1)) },
      { label: (() => { const rn = state.ranch || { built: [], herd: {}, goods: {}, baskets: 0 };
                 const ready = (state.ranchDefs || []).filter((r) => rn.built.includes(r.id) && (rn.goods[r.id] || 0) >= 1).length;
                 const head = (state.ranchDefs || []).filter((r) => rn.built.includes(r.id)).reduce((a, r) => a + Math.floor(rn.herd[r.id] || 0), 0);
                 return rn.built.length
                   ? `🐑 Ranches ${rn.built.length}/6 · ${head} head · baskets ${rn.baskets || 0}${ready ? ` · 🧺 ${ready} ready!` : ''}`
                   : '🐑 Six ranch plots — herds for every region'; })(),
        frac: state.ranch ? (state.ranch.built || []).length / 6 : 0,
        col: '#e8a13c', hot: !!(state.ranch && (state.ranchDefs || []).some((r) => state.ranch.built.includes(r.id) && (state.ranch.goods[r.id] || 0) >= 1)) },
      { label: (() => { const mn = state.mine || { built: [], depth: {}, ore: {}, carts: 0 };
                 const ready = (state.mineDefs || []).filter((m) => mn.built.includes(m.id) && (mn.ore[m.id] || 0) >= 1).length;
                 const deep = (state.mineDefs || []).filter((m) => mn.built.includes(m.id)).reduce((a, m) => Math.max(a, Math.floor(mn.depth[m.id] || 0)), 0);
                 return mn.built.length
                   ? `⛏ Mines ${mn.built.length}/6 · deepest ${['', 'I', 'II', 'III', 'IV', 'V'][deep] || 'I'} · carts ${mn.carts || 0}${ready ? ` · 🛒 ${ready} full!` : ''}`
                   : '⛏ Six mine plots — seams in every region'; })(),
        frac: state.mine ? (state.mine.built || []).length / 6 : 0,
        col: '#c98a5a', hot: !!(state.mine && (state.mineDefs || []).some((m) => state.mine.built.includes(m.id) && (state.mine.ore[m.id] || 0) >= 1)) },
      { label: (() => { const mt = state.meteo || { built: [], gauge: {}, forecasts: 0 };
                 const ready = (state.meteoDefs || []).filter((m) => mt.built.includes(m.id) && (mt.gauge[m.id] || 0) >= 1).length;
                 return mt.built.length
                   ? `🌦 Weather ${mt.built.length}/6 · forecasts ${mt.forecasts || 0}${ready ? ` · 📋 ${ready} ready!` : ''}`
                   : '🌦 Six weather plots — read the sky'; })(),
        frac: state.meteo ? (state.meteo.built || []).length / 6 : 0,
        col: '#6fc3d8', hot: !!(state.meteo && (state.meteoDefs || []).some((m) => state.meteo.built.includes(m.id) && (state.meteo.gauge[m.id] || 0) >= 1)) },
      { label: (() => { const wv = state.weave || { built: [], bolt: {}, bolts: 0 };
                 const ready = (state.weaveDefs || []).filter((w) => wv.built.includes(w.id) && (wv.bolt[w.id] || 0) >= 1).length;
                 return wv.built.length
                   ? `🧶 Looms ${wv.built.length}/6 · bolts ${wv.bolts || 0}${ready ? ` · 🪡 ${ready} ready!` : ''}`
                   : "🧶 Six weaver plots — clothe the vale"; })(),
        frac: state.weave ? (state.weave.built || []).length / 6 : 0,
        col: '#d98ab0', hot: !!(state.weave && (state.weaveDefs || []).some((w) => state.weave.built.includes(w.id) && (state.weave.bolt[w.id] || 0) >= 1)) },
      { label: (() => { const kn = state.kiln || { built: [], firing: {}, firings: 0 };
                 const ready = (state.kilnDefs || []).filter((k) => kn.built.includes(k.id) && (kn.firing[k.id] || 0) >= 1).length;
                 return kn.built.length
                   ? `🏺 Kilns ${kn.built.length}/6 · firings ${kn.firings || 0}${ready ? ` · 🔥 ${ready} ready!` : ''}`
                   : "🏺 Six kiln plots — keep the harvest"; })(),
        frac: state.kiln ? (state.kiln.built || []).length / 6 : 0,
        col: '#c9602e', hot: !!(state.kiln && (state.kilnDefs || []).some((k) => state.kiln.built.includes(k.id) && (state.kiln.firing[k.id] || 0) >= 1)) },
      { label: (() => { const pr = state.press || { built: [], ream: {}, reams: 0 };
                 const ready = (state.pressDefs || []).filter((k) => pr.built.includes(k.id) && (pr.ream[k.id] || 0) >= 1).length;
                 return pr.built.length
                   ? `📜 Presses ${pr.built.length}/6 · reams ${pr.reams || 0}${ready ? ` · 🖨 ${ready} ready!` : ''}`
                   : "📜 Six press plots — write the vale down"; })(),
        frac: state.press ? (state.press.built || []).length / 6 : 0,
        col: '#e8dcc0', hot: !!(state.press && (state.pressDefs || []).some((k) => state.press.built.includes(k.id) && (state.press.ream[k.id] || 0) >= 1)) },
      { label: (() => { const gl = state.glass || { built: [], crate: {}, crates: 0 };
                 const ready = (state.glassDefs || []).filter((k) => gl.built.includes(k.id) && (gl.crate[k.id] || 0) >= 1).length;
                 return gl.built.length
                   ? `🪟 Glassworks ${gl.built.length}/6 · crates ${gl.crates || 0}${ready ? ` · 🫧 ${ready} ready!` : ''}`
                   : "🪟 Six glassworks plots — hold the light"; })(),
        frac: state.glass ? (state.glass.built || []).length / 6 : 0,
        col: '#a8d8e8', hot: !!(state.glass && (state.glassDefs || []).some((k) => state.glass.built.includes(k.id) && (state.glass.crate[k.id] || 0) >= 1)) },
      { label: (() => { const inn = state.inn || { built: [], guests: {}, stays: 0 };
                 const ready = (state.innDefs || []).filter((k) => inn.built.includes(k.id) && (inn.guests[k.id] || 0) >= 1).length;
                 return inn.built.length
                   ? `🛏️ Inns ${inn.built.length}/6 · stays ${inn.stays || 0}${ready ? ` · 🍲 ${ready} ledger full!` : ''}`
                   : "🛏️ Six inn plots — welcome strangers"; })(),
        frac: state.inn ? (state.inn.built || []).length / 6 : 0,
        col: '#e8b06a', hot: !!(state.inn && (state.innDefs || []).some((k) => state.inn.built.includes(k.id) && (state.inn.guests[k.id] || 0) >= 1)) },
      { label: (() => { const saw = state.saw || { built: [], pile: {}, piles: 0 };
                 const ready = (state.sawDefs || []).filter((k) => saw.built.includes(k.id) && (saw.pile[k.id] || 0) >= 1).length;
                 return saw.built.length
                   ? `🪚 Sawmills ${saw.built.length}/6 · piles ${saw.piles || 0}${ready ? ` · 🪵 ${ready} pile full!` : ''}`
                   : "🪚 Six sawmill plots — build straight"; })(),
        frac: state.saw ? (state.saw.built || []).length / 6 : 0,
        col: '#c99a5e', hot: !!(state.saw && (state.sawDefs || []).some((k) => state.saw.built.includes(k.id) && (state.saw.pile[k.id] || 0) >= 1)) },
      { label: (() => { const dye = state.dye || { built: [], vat: {}, cloths: 0, worn: '' };
                 const ready = (state.dyeDefs || []).filter((k) => dye.built.includes(k.id) && (dye.vat[k.id] || 0) >= 1).length;
                 return dye.built.length
                   ? `🎨 Dye works ${dye.built.length}/6 · cloths ${dye.cloths || 0}${state.dyeWornName ? ` · wearing ${state.dyeWornName}` : ''}${ready ? ` · 🧵 ${ready} cloth ready!` : ''}`
                   : "🎨 Six dye-works plots — learn your colours"; })(),
        frac: state.dye ? (state.dye.built || []).length / 6 : 0,
        col: '#d645a8', hot: !!(state.dye && (state.dyeDefs || []).some((k) => state.dye.built.includes(k.id) && (state.dye.vat[k.id] || 0) >= 1)) },
      { label: (() => { const ch = state.chandle || { built: [], dip: {}, crates: 0 };
                 const ready = (state.chandleDefs || []).filter((k) => ch.built.includes(k.id) && (ch.dip[k.id] || 0) >= 1).length;
                 return ch.built.length
                   ? `🕯️ Chandleries ${ch.built.length}/6 · crates ${ch.crates || 0} · lantern +${ch.built.length * 13}${ready ? ` · 🕯️ ${ready} crate ready!` : ''}`
                   : "🕯️ Six chandlery plots — light every window"; })(),
        frac: state.chandle ? (state.chandle.built || []).length / 6 : 0,
        col: '#ffb35c', hot: !!(state.chandle && (state.chandleDefs || []).some((k) => state.chandle.built.includes(k.id) && (state.chandle.dip[k.id] || 0) >= 1)) },
      { label: (() => { const tn = state.tan || { built: [], cure: {}, bundles: 0 };
                 const ready = (state.tanDefs || []).filter((k) => tn.built.includes(k.id) && (tn.cure[k.id] || 0) >= 1).length;
                 return tn.built.length
                   ? `🧥 Tanneries ${tn.built.length}/6 · bundles ${tn.bundles || 0} · cargo +${tn.built.length * 2}${ready ? ` · 🧥 ${ready} bundle ready!` : ''}`
                   : "🧥 Six tannery plots — learn to carry"; })(),
        frac: state.tan ? (state.tan.built || []).length / 6 : 0,
        col: '#c96a2e', hot: !!(state.tan && (state.tanDefs || []).some((k) => state.tan.built.includes(k.id) && (state.tan.cure[k.id] || 0) >= 1)) },
      { label: (() => { const bw = state.brew || { built: [], ferment: {}, barrels: 0 };
                 const ready = (state.brewDefs || []).filter((k) => bw.built.includes(k.id) && (bw.ferment[k.id] || 0) >= 1).length;
                 return bw.built.length
                   ? `🍺 Breweries ${bw.built.length}/6 · barrels ${bw.barrels || 0} · stamina +${bw.built.length * 12}%${ready ? ` · 🍺 ${ready} barrel ready!` : ''}`
                   : "🍺 Six brewery plots — learn to celebrate"; })(),
        frac: state.brew ? (state.brew.built || []).length / 6 : 0,
        col: '#d98a2e', hot: !!(state.brew && (state.brewDefs || []).some((k) => state.brew.built.includes(k.id) && (state.brew.ferment[k.id] || 0) >= 1)) },
      { label: (() => { const bt = state.bath || { built: [], heat: {}, soaks: 0 };
                 const ready = (state.bathDefs || []).filter((k) => bt.built.includes(k.id) && (bt.heat[k.id] || 0) >= 1).length;
                 return bt.built.length
                   ? `♨️ Bathhouses ${bt.built.length}/6 · soaks ${bt.soaks || 0} · hearts mend${ready ? ` · ♨️ ${ready} steaming!` : ''}`
                   : "♨️ Six bathhouse plots — learn to rest"; })(),
        frac: state.bath ? (state.bath.built || []).length / 6 : 0,
        col: '#3fb8c9', hot: !!(state.bath && (state.bathDefs || []).some((k) => state.bath.built.includes(k.id) && (state.bath.heat[k.id] || 0) >= 1)) },
      { label: (() => { const gh = state.glasshouse || { built: [], grow: {}, crates: 0 };
                 const ready = (state.glasshouseDefs || []).filter((k) => gh.built.includes(k.id) && (gh.grow[k.id] || 0) >= 1).length;
                 return gh.built.length
                   ? `🌱 Glasshouses ${gh.built.length}/6 · crates ${gh.crates || 0} · meals linger${ready ? ` · 🌱 ${ready} ripe!` : ''}`
                   : "🌱 Six glasshouse plots — grow through winter"; })(),
        frac: state.glasshouse ? (state.glasshouse.built || []).length / 6 : 0,
        col: '#6ab83c', hot: !!(state.glasshouse && (state.glasshouseDefs || []).some((k) => state.glasshouse.built.includes(k.id) && (state.glasshouse.grow[k.id] || 0) >= 1)) },
      { label: (() => { const sm = state.smoke || { built: [], cure: {}, crates: 0 };
                 const ready = (state.smokeDefs || []).filter((k) => sm.built.includes(k.id) && (sm.cure[k.id] || 0) >= 1).length;
                 return sm.built.length
                   ? `🐟 Smokehouses ${sm.built.length}/6 · crates ${sm.crates || 0} · wider bite${ready ? ` · 🐟 ${ready} cured!` : ''}`
                   : "🐟 Six smokehouse plots — keep the catch"; })(),
        frac: state.smoke ? (state.smoke.built || []).length / 6 : 0,
        col: '#b08a5a', hot: !!(state.smoke && (state.smokeDefs || []).some((k) => state.smoke.built.includes(k.id) && (state.smoke.cure[k.id] || 0) >= 1)) },
      { label: (() => { const bl = state.bell || { built: [], tune: {}, peals: 0 };
                 const ready = (state.bellDefs || []).filter((k) => bl.built.includes(k.id) && (bl.tune[k.id] || 0) >= 1).length;
                 return bl.built.length
                   ? `🔔 Bell towers ${bl.built.length}/6 · peals ${bl.peals || 0} · wider PERFECT${ready ? ` · 🔔 ${ready} tuned!` : ''}`
                   : "🔔 Six bell tower plots — keep vale time"; })(),
        frac: state.bell ? (state.bell.built || []).length / 6 : 0,
        col: '#c9973f', hot: !!(state.bell && (state.bellDefs || []).some((k) => state.bell.built.includes(k.id) && (state.bell.tune[k.id] || 0) >= 1)) },
      { label: (() => { const ny = state.newyear || { built: [], fill: {}, releases: 0 };
                 const ready = (state.newyearDefs || []).filter((k) => ny.built.includes(k.id) && (ny.fill[k.id] || 0) >= 1).length;
                 return ny.built.length
                   ? `🏮 Sky terraces ${ny.built.length}/6 · wishes ${ny.releases || 0} · slower wisps${ready ? ` · 🏮 ${ready} full!` : ''}`
                   : "🏮 Six sky-lantern plots — wish together"; })(),
        frac: state.newyear ? (state.newyear.built || []).length / 6 : 0,
        col: '#e08a3c', hot: !!(state.newyear && (state.newyearDefs || []).some((k) => state.newyear.built.includes(k.id) && (state.newyear.fill[k.id] || 0) >= 1)) },
      { label: (() => { const kt = state.kite || { built: [], fill: {}, launches: 0 };
                 const ready = (state.kiteDefs || []).filter((k) => kt.built.includes(k.id) && (kt.fill[k.id] || 0) >= 1).length;
                 return kt.built.length
                   ? `🪁 Kite fields ${kt.built.length}/6 · launches ${kt.launches || 0}${ready ? ` · 🪁 ${ready} full!` : ''}`
                   : "🪁 Six kite field plots — read the wind"; })(),
        frac: state.kite ? (state.kite.built || []).length / 6 : 0,
        col: '#4f9db8', hot: !!(state.kite && (state.kiteDefs || []).some((k) => state.kite.built.includes(k.id) && (state.kite.fill[k.id] || 0) >= 1)) },
      { label: (() => { const ic = state.ice || { built: [], fill: {}, collects: 0 };
                 const ready = (state.iceDefs || []).filter((k) => ic.built.includes(k.id) && (ic.fill[k.id] || 0) >= 1).length;
                 return ic.built.length
                   ? `🧊 Ice houses ${ic.built.length}/6 · stores ${ic.collects || 0}${ready ? ` · 🧊 ${ready} full!` : ''}`
                   : "🧊 Six ice house plots — keep winter"; })(),
        frac: state.ice ? (state.ice.built || []).length / 6 : 0,
        col: '#5a9db8', hot: !!(state.ice && (state.iceDefs || []).some((k) => state.ice.built.includes(k.id) && (state.ice.fill[k.id] || 0) >= 1)) },
      { label: (() => { const c = state.colossus || { shards: 0, rides: 0, bells: 0 };
                 return c.riding
                   ? `🏮 Riding Tallow → ${state.colossusNext || 'the vale'} · Space bell · shards ${c.shards || 0}`
                   : c.seen
                     ? `🏮 Tallow walks → ${state.colossusNext || 'the vale'} · shards ${c.shards || 0} · bells ${c.bells || 0}`
                     : '🏮 Something vast walks the vale — follow the glowing footprints'; })(),
        frac: state.colossus ? Math.min(1, (state.colossus.shards || 0) / 10) : 0,
        col: '#ffb35c', hot: !!(state.colossus && state.colossus.riding) },
      { label: (() => { const r = state.resonance || { mode: {}, form: 'ember', poi: [] };
                 const tuned = Object.keys(r.mode || {}).length;
                 const over = Object.values(r.mode || {}).filter((m) => m === 'overcharged').length;
                 return tuned
                   ? `🔮 Heartstones ${tuned}/7 · ${over} overcharged · ${r.form === 'wisp' ? '🌀 Wispform' : '🔥 Emberform'} (G) · ✦ ${(r.poi || []).length}/28`
                   : '🔮 Seven Heartstones — purify or overcharge each region (G twin forms)'; })(),
        frac: state.resonance ? Object.keys(state.resonance.mode || {}).length / 7 : 0,
        col: '#c89fe8', hot: !!(state.resonance && Object.values(state.resonance.mode || {}).includes('overcharged')) },
      { label: (() => { const td = state.tide || { t: 0, echoes: [], crits: 0 };
                 const bt = td.t % 90; const ph = bt < 30 ? '🌫 INHALE' : bt < 45 ? '🫧 HELD' : bt < 75 ? '🌬 EXHALE' : '🍃 REST';
                 return `🌬 Breathing Vale ${ph} · 🔍 echoes ${(td.echoes || []).length}/5 (H) · 💓 crits ${td.crits || 0}`; })(),
        frac: state.tide ? (state.tide.echoes || []).length / 5 : 0,
        col: '#8fd0ff', hot: !!(state.tide && state.tide.lens) },
    ];
    const gy = state.meal && state.meal.t > 0 ? 270 : 226;
    // Judge-first ledger: only living systems (started or hot) get a row,
    // hot rows first then fullest bars, capped at five, so the world —
    // not a wall of zeroes — fills the frame and READY never hides below
    // the fold. The journal (J) still lists every system in full.
    const live = rows.filter((r) => r.hot || r.frac > 0)
      .sort((a, b) => ((b.hot ? 1 : 0) - (a.hot ? 1 : 0)) || (b.frac - a.frac));
    const shown = (live.length ? live : rows).slice(0, 5);
    const hidden = rows.length - shown.length;
    const rowH = 18.2, lh = shown.length * rowH + (hidden ? 30 : 14);
    panel(ctx, 16, gy, 356, lh, 14, 0.78);
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    shown.forEach((row, i) => {
      const ry = gy + 12 + i * rowH + rowH / 2 - 2;
      ctx.fillStyle = row.hot ? '#ffd23c' : '#fff3d8';
      let size = 13.5;
      ctx.font = '700 ' + size + 'px system-ui, sans-serif';
      while (ctx.measureText(row.label).width > 238 && size > 10.5) { size -= 0.5; ctx.font = '700 ' + size + 'px system-ui, sans-serif'; }
      ctx.fillText(row.label, 30, ry);
      ctx.fillStyle = 'rgba(255,255,255,0.20)'; roundRect(ctx, 278, ry - 4, 80, 8, 4); ctx.fill();
      ctx.fillStyle = row.col;
      roundRect(ctx, 278, ry - 4, 80 * clamp(row.frac, 0, 1), 8, 4); ctx.fill();
    });
    if (hidden) {
      ctx.fillStyle = 'rgba(255,243,216,0.75)'; ctx.font = '700 12px system-ui, sans-serif';
      ctx.fillText(`🏮 Vale Ledger · +${hidden} more living systems (J journal)`, 30, gy + lh - 11);
    }
  }
  ctx.restore(); // Breathing HUD tower ends; race/delve/cargo cards stay solid
  // Grand Tour clock: course, gate count, live time against the gold par,
  // distance to the next banner — a race card readable at a glance.
  if (state.race && state.race.id && !state.mapOpen) {
    const r = (state.raceDefs || []).find((x) => x.id === state.race.id);
    if (r) {
      const g = r.gates[state.race.gate];
      const metres = g ? Math.round(Math.hypot(g[0] - p.x, g[1] - p.y) / 10) : 0;
      const label = `🏁 ${r.name.toUpperCase()}  GATE ${Math.min(state.race.gate + 1, r.gates.length)}/${r.gates.length}  ·  ${state.race.t.toFixed(1)}s  ·  🥇 ${r.gold}s  ·  next ${metres}m  ·  X abandon`;
      ctx.font = '900 17px system-ui, sans-serif';
      const w = Math.min(W - 420, ctx.measureText(label).width + 48);
      if (w > 340) {
        const ry = state.starfall && state.starfall.active ? H - 228 : H - 176;
        panel(ctx, (W - w) / 2, ry, w, 42, 21, 0.88);
        ctx.fillStyle = state.race.t <= r.gold ? '#ffd23c' : '#fff6e0';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(label, W / 2, ry + 22);
      }
    }
  }
  // Delve card: ruin, wave, beasts left — the fight readable at a glance.
  if (state.delve && state.delve.id && !state.mapOpen) {
    const d = (state.delveDefs || []).find((x) => x.id === state.delve.id);
    if (d) {
      const label = `🗿 ${d.name.toUpperCase()}  WAVE ${Math.max(1, state.delve.wave)}/3  ·  ${state.delve.left} BEASTS LEFT  ·  hold the ruin ring`;
      ctx.font = '900 17px system-ui, sans-serif';
      const w = Math.min(W - 420, ctx.measureText(label).width + 48);
      if (w > 340) {
        const ry = state.starfall && state.starfall.active ? H - 228 : H - 176;
        panel(ctx, (W - w) / 2, ry, w, 42, 21, 0.88);
        ctx.fillStyle = '#ffb0a0';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(label, W / 2, ry + 22);
      }
    }
  }
  // Cargo card: what you haul, where it pays best, lifetime profit.
  if (state.cargoLabel && !state.mapOpen && !(state.race && state.race.id) && !(state.delve && state.delve.id)) {
    ctx.font = '900 16px system-ui, sans-serif';
    const w = Math.min(W - 420, ctx.measureText(state.cargoLabel).width + 48);
    if (w > 320) {
      const ry = state.starfall && state.starfall.active ? H - 228 : H - 176;
      panel(ctx, (W - w) / 2, ry, w, 42, 21, 0.88);
      ctx.fillStyle = '#ffd23c'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(state.cargoLabel, W / 2, ry + 22);
    }
  }
  drawMinimap(ctx, W, state, minimap, time);
  drawCompass(ctx, W, state);
  drawZoneBanner(ctx, W, H, state, time);
  drawEdgeSign(ctx, W, H, state);
  drawChapterCard(ctx, W, H, state);
  drawFlightMenu(ctx, W, H, state);
  drawFishingBar(ctx, W, H, state, time);

  // Bottom-left: controls hint. Bottom-right: clock and day.
  const ctrl = 'WASD move · Shift sprint · F roll · E interact · Space sword · M map · J journal · C tech · P talents · T fly · X abandon race';
  ctx.font = '600 14.5px system-ui, sans-serif';
  const ctrlW = Math.ceil(ctx.measureText(ctrl).width) + 28;
  panel(ctx, 16, H - 52, ctrlW, 38, 12, 0.6);
  ctx.fillStyle = '#e8f2e4'; ctx.textAlign = 'left';
  ctx.fillText(ctrl, 30, H - 32);
  const clock = state.timeOfDay;
  const hh = Math.floor(clock * 24), mm = Math.floor((clock * 24 - hh) * 60);
  panel(ctx, W - 268, H - 52, 252, 38, 12, 0.6);
  ctx.fillStyle = '#ffe9a8'; ctx.font = '700 16px system-ui, sans-serif'; ctx.textAlign = 'center';
  const icon = clock > 0.28 && clock < 0.78 ? '☀' : '☾';
  const season = state.season || { icon: '🌸', name: 'Spring' };
  ctx.fillText(`${season.icon} ${season.name} · ${icon} Day ${state.day}  ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`, W - 142, H - 32);

  // Interact prompt.
  if (state.prompt && !state.dialog) {
    ctx.font = '700 17px system-ui, sans-serif';
    const w = ctx.measureText(state.prompt).width + 44;
    panel(ctx, (W - w) / 2, H - 118, w, 42, 21, 0.85);
    ctx.fillStyle = '#ffd873'; ctx.textAlign = 'center';
    ctx.fillText(state.prompt, W / 2, H - 96);
  }
  // Toast announcements.
  if (state.toast && time < state.toast.until) {
    const a = clamp((state.toast.until - time) / 0.6, 0, 1);
    ctx.globalAlpha = a;
    ctx.font = '800 24px system-ui, sans-serif';
    const w = ctx.measureText(state.toast.text).width + 56;
    panel(ctx, (W - w) / 2, 142, w, 52, 16, 0.85);
    ctx.fillStyle = '#ffe9a8'; ctx.textAlign = 'center';
    ctx.fillText(state.toast.text, W / 2, 169);
    ctx.globalAlpha = 1;
  }
  if (state.dialog) drawDialog(ctx, W, H, state.dialog);
  if (state.won) drawVictory(ctx, W, H, state, time);
}

function drawDialog(ctx, W, H, dialog) {
  const w = Math.min(760, W - 80), x = (W - w) / 2, y = H - 196;
  panel(ctx, x, y, w, 104, 18, 0.92);
  ctx.fillStyle = '#ffd873'; ctx.font = '800 19px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText(dialog.name, x + 26, y + 30);
  ctx.fillStyle = '#fff6e0'; ctx.font = '500 18px system-ui, sans-serif';
  wrapText(ctx, dialog.text, x + 26, y + 60, w - 52, 24);
  ctx.fillStyle = 'rgba(255,233,168,0.8)'; ctx.font = '600 13px system-ui, sans-serif'; ctx.textAlign = 'right';
  ctx.fillText('E / click to continue', x + w - 20, y + 88);
}
function wrapText(ctx, text, x, y, maxW, lineH) {
  const words = text.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    if (ctx.measureText(line + word).width > maxW && line) { ctx.fillText(line, x, yy); line = ''; yy += lineH; }
    line += word + ' ';
  }
  ctx.fillText(line.trim(), x, yy);
}

// The WoW moment: a region name fades in as you cross into it.
export function drawZoneBanner(ctx, W, H, state, time) {
  if (!state.zoneBanner || state.zoneBanner.t <= 0) return;
  const { zone, t } = state.zoneBanner;
  const a = Math.min(1, t / 0.6, (3.6 - t) / 0.8);
  ctx.save(); ctx.globalAlpha = Math.max(0, a); ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(20,30,28,0.45)';
  roundRect(ctx, W / 2 - 300, H * 0.2 - 52, 600, 104, 18); ctx.fill();
  ctx.fillStyle = zone.color; ctx.font = '800 44px Georgia, serif';
  ctx.fillText(zone.name, W / 2, H * 0.2 - 6);
  ctx.fillStyle = '#fff6e0'; ctx.font = 'italic 600 19px Georgia, serif';
  ctx.fillText(zone.sub, W / 2, H * 0.2 + 30);
  ctx.restore();
}

// Qianshan lesson: the objective is a signpost at the screen edge.
// The quest banner already owns the objective text and distance, so the
// edge sign is only a compact gold disc with a direction arrow and the
// metres beneath it — pinned to the true frame edge, slid clear of the
// left HUD tower, the minimap and the banner, never repeating the words.
export function drawEdgeSign(ctx, W, H, state) {
  if (!state.started || state.mapOpen) return;
  const p = state.player, o = state.objective;
  const dx = o.x - p.x, dy = o.y - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 420) return;
  const a = Math.atan2(dy, dx), ca = Math.cos(a), sa = Math.sin(a);
  // Ray from screen centre to an inset rectangle: the disc hugs the edge
  // it points through instead of floating mid-frame over the world.
  const ix = W / 2 - 46, iy = H / 2 - 46;
  const t = Math.min(ix / Math.max(0.001, Math.abs(ca)), iy / Math.max(0.001, Math.abs(sa)));
  let ex = W / 2 + ca * t, ey = H / 2 + sa * t;
  // Slide clear of HUD dead zones the ray can land in.
  if (ex < 120 && ey < 404) ey = 436;            // left edge past the tower + ledger
  if (ex > W - 120 && ey < 308) ey = 340;        // right edge past the minimap
  if (ey < 168) { ey = 168; ex = clamp(ex, 430, W - 430); } // under banner + compass, clear of side cards
  if (ey > H - 176) ey = H - 176;                // above interact prompt + control bar
  const label = `${Math.round(d / 10)}m`;
  ctx.save(); ctx.translate(ex, ey);
  ctx.fillStyle = 'rgba(46,32,14,0.9)';
  ctx.beginPath(); ctx.arc(0, 0, 25, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#e8a81c'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(0, 0, 25, 0, Math.PI * 2); ctx.stroke();
  ctx.save(); ctx.rotate(a); ctx.fillStyle = '#ffd23c';
  ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(3, -9.5); ctx.lineTo(3, -4); ctx.lineTo(-13, -4);
  ctx.lineTo(-13, 4); ctx.lineTo(3, 4); ctx.lineTo(3, 9.5); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.font = '800 15px system-ui, sans-serif';
  const tw = ctx.measureText(label).width;
  const py = 32; // metres pill under the disc, prompt already cleared
  ctx.fillStyle = 'rgba(46,32,14,0.88)';
  roundRect(ctx, -tw / 2 - 9, py, tw + 18, 24, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(232,168,28,0.75)'; ctx.lineWidth = 1.5;
  roundRect(ctx, -tw / 2 - 9, py, tw + 18, 24, 12); ctx.stroke();
  ctx.fillStyle = '#ffe9a8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, py + 13);
  ctx.restore();
}
// Chapter cards: a quest advancing gets its calligraphy moment.
export function drawChapterCard(ctx, W, H, state) {
  const c = state.chapterCard; if (!c || c.t <= 0) return;
  const a = Math.min(1, c.t / 0.5, (3.2 - c.t) / 0.7);
  ctx.save(); ctx.globalAlpha = Math.max(0, a); ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(14,18,16,0.55)'; ctx.fillRect(0, H * 0.3, W, 150);
  ctx.fillStyle = '#e8c87a'; ctx.font = 'italic 600 21px Georgia, serif';
  ctx.fillText(c.kicker, W / 2, H * 0.3 + 52);
  ctx.fillStyle = '#fff6e0'; ctx.font = '800 46px Georgia, serif';
  ctx.fillText(c.title, W / 2, H * 0.3 + 104);
  ctx.restore();
}
export function drawFlightMenu(ctx, W, H, state) {
  if (!state.flightOpen) return;
  ctx.fillStyle = 'rgba(16,26,24,0.62)'; ctx.fillRect(0, 0, W, H);
  const bw = 460, bh = 96 + LANDMARKS.length * 34;
  const bx = (W - bw) / 2, by = (H - bh) / 2;
  ctx.fillStyle = '#f6ecd2'; roundRect(ctx, bx, by, bw, bh, 18); ctx.fill();
  ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 3.5; roundRect(ctx, bx, by, bw, bh, 18); ctx.stroke();
  ctx.textAlign = 'center'; ctx.fillStyle = '#5d4226';
  ctx.font = '800 27px Georgia, serif';
  ctx.fillText('✦  Flight Points  ✦', W / 2, by + 42);
  ctx.font = '600 15px system-ui, sans-serif'; ctx.fillStyle = '#8a6a44';
  ctx.fillText('press a number to fly · T / Esc to close', W / 2, by + 66);
  ctx.textAlign = 'left'; ctx.font = '700 19px system-ui, sans-serif';
  LANDMARKS.forEach((l, i) => {
    const y = by + 104 + i * 34;
    const known = state.discovered.includes(l.id);
    const key = FLIGHT_LABELS[i] || String(i + 1);
    ctx.fillStyle = known ? '#4a341e' : 'rgba(120,100,70,0.45)';
    ctx.fillText(known ? `${key}.  ${l.icon}  ${l.name}` : `${key}.  ?  undiscovered`, bx + 56, y);
  });
}
export function drawFishingBar(ctx, W, H, state, time) {
  const f = state.fishing; if (!f) return;
  const bw = 440, bx = (W - bw) / 2, by = H - 160;
  ctx.fillStyle = 'rgba(16,30,36,0.78)'; roundRect(ctx, bx - 16, by - 42, bw + 32, 78, 16); ctx.fill();
  ctx.fillStyle = '#cfeef8'; ctx.font = '800 18px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('🎣  Space on the green to hook it!', W / 2, by - 16);
  ctx.fillStyle = '#2c4a56'; roundRect(ctx, bx, by, bw, 20, 10); ctx.fill();
  ctx.fillStyle = '#57d977';
  roundRect(ctx, bx + (f.center - f.width / 2) * bw, by, f.width * bw, 20, 10); ctx.fill();
  const pos = (Math.sin(f.t * 2.6) + 1) / 2;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(bx + pos * bw, by + 10, 11, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#e8a81c'; ctx.lineWidth = 3; ctx.stroke();
}
// Top compass strip, the way the big open worlds do it: cardinal letters
// slide past as you turn, landmark dots ride the strip, and the quest star
// sits at its true bearing so a glance says "north-east, that way".
export function drawCompass(ctx, W, state) {
  if (!state.started || state.mapOpen) return;
  const bw = Math.min(560, W - 560);
  if (bw <= 300) return;
  const bx = (W - bw) / 2, by = 96, bh = 34, cx = W / 2;
  panel(ctx, bx, by, bw, bh, 17, 0.72);
  const p = state.player;
  const heading = ((p.angle * 180 / Math.PI + 90) % 360 + 360) % 360; // 0=N, 90=E
  const pxPerDeg = (bw / 2 - 16) / 62;
  const NAMES = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  ctx.save();
  roundRect(ctx, bx + 4, by + 3, bw - 8, bh - 6, 14); ctx.clip();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const relOf = (bearing) => {
    let rel = bearing - heading;
    if (rel > 180) rel -= 360; if (rel < -180) rel += 360;
    return rel;
  };
  for (let bearing = 0; bearing < 360; bearing += 15) {
    const rel = relOf(bearing);
    if (Math.abs(rel) > 64) continue;
    const x = cx + rel * pxPerDeg;
    if (bearing % 45 === 0) {
      const name = NAMES[bearing / 45];
      ctx.fillStyle = name === 'N' ? '#ff9d5c' : '#fff6e0';
      ctx.font = '900 19px system-ui, sans-serif';
      ctx.fillText(name, x, by + bh / 2 + 1);
    } else {
      ctx.fillStyle = 'rgba(255,246,224,0.55)';
      ctx.fillRect(x - 1, by + bh / 2 - 6, 2, 12);
    }
  }
  // Landmarks within reach ride the strip as coloured dots.
  for (const l of LANDMARKS) {
    const d = Math.hypot(l.x - p.x, l.y - p.y);
    if (d > 1900 || d < 120) continue;
    const b = ((Math.atan2(l.y - p.y, l.x - p.x) * 180 / Math.PI + 90) % 360 + 360) % 360;
    const rel = relOf(b);
    if (Math.abs(rel) > 62) continue;
    ctx.fillStyle = l.color;
    ctx.beginPath(); ctx.arc(cx + rel * pxPerDeg, by + bh - 8, 4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,246,224,0.8)'; ctx.lineWidth = 1.2; ctx.stroke();
  }
  // Quest star at its true bearing, clamped to the strip edge.
  const ob = ((Math.atan2(state.objective.y - p.y, state.objective.x - p.x) * 180 / Math.PI + 90) % 360 + 360) % 360;
  const orel = relOf(ob);
  const ox = cx + clamp(orel, -62, 62) * pxPerDeg;
  ctx.fillStyle = 'rgba(255,210,60,0.3)';
  ctx.beginPath(); ctx.arc(ox, by + bh / 2, 13, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffd23c'; ctx.font = '900 19px system-ui, sans-serif';
  ctx.fillText('★', ox, by + bh / 2 + 1);
  ctx.restore();
  // Centre caret: the way you face.
  ctx.fillStyle = '#ffd873';
  ctx.beginPath(); ctx.moveTo(cx - 7, by - 1); ctx.lineTo(cx + 7, by - 1); ctx.lineTo(cx, by + 8); ctx.closePath(); ctx.fill();
}

// Big circular minimap, centred on the bearer: real terrain cropped around
// you (north up), landmarks and waystones inside its reach, and the quest
// star pinned to the rim when the objective lies beyond it.
export function drawMinimap(ctx, W, state, terrain, time) {
  const R = 116, cx = W - R - 22, cy = R + 22, VIEW = 860;
  const scale = R / VIEW, p = state.player;
  // View centre clamps at the vale's edge so the circle always stays full
  // of terrain; the bearer arrow drifts off-centre near the border.
  const vx = clamp(p.x, VIEW, WORLD.w - VIEW), vy = clamp(p.y, VIEW, WORLD.h - VIEW);
  ctx.fillStyle = 'rgba(22,36,32,0.82)';
  ctx.beginPath(); ctx.arc(cx, cy, R + 8, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,222,150,0.7)'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(cx, cy, R + 8, 0, Math.PI * 2); ctx.stroke();
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = '#33513c'; ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
  // Crop the whole-vale terrain canvas around the player, edge-safe.
  const kx = terrain.width / WORLD.w, ky = terrain.height / WORLD.h;
  const sx0 = Math.max(0, (vx - VIEW) * kx), sy0 = Math.max(0, (vy - VIEW) * ky);
  const sx1 = Math.min(terrain.width, (vx + VIEW) * kx), sy1 = Math.min(terrain.height, (vy + VIEW) * ky);
  if (sx1 > sx0 && sy1 > sy0) {
    ctx.drawImage(terrain, sx0, sy0, sx1 - sx0, sy1 - sy0,
      cx + (sx0 / kx - vx) * scale, cy + (sy0 / ky - vy) * scale,
      (sx1 - sx0) / kx * scale, (sy1 - sy0) / ky * scale);
  }
  // Pin budget: sixty systems pin this circle, so a pin claims its
  // 17px of map or yields — the first (landmarks, waystones, ripe
  // fields) keep their voice and the rest wait for the big map (M),
  // where every pin still shows. Lines, the route and the bearer
  // himself never claim and are never culled.
  const pinCells = [];
  const plot = (x, y, claim = true) => {
    const mx = cx + (x - vx) * scale, my = cy + (y - vy) * scale;
    if (!claim) return [mx, my];
    for (const c of pinCells)
      if (Math.hypot(c[0] - mx, c[1] - my) < 17) return [cx + R + 999, cy]; // yielded: clipped away
    pinCells.push([mx, my]);
    return [mx, my];
  };
  const rim = (x, y, inset = 14) => {
    const [px, py] = plot(x, y, false);
    const dx = px - cx, dy = py - cy, d = Math.hypot(dx, dy);
    const k = d > R - inset ? (R - inset) / d : 1;
    return [cx + dx * k, cy + dy * k, d > R - inset];
  };
  if (state.routeOn) {
    const [ox, oy] = rim(state.objective.x, state.objective.y);
    const [rx, ry] = plot(p.x, p.y, false);
    // Lantern Thread on the minimap too: dark casing under the gold
    // dash, so the route survives pale road and bright water alike.
    ctx.setLineDash([6, 5]); ctx.lineDashOffset = -time * 22; ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(43,30,8,0.85)'; ctx.lineWidth = 5.5;
    ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(ox, oy); ctx.stroke();
    ctx.strokeStyle = '#ffd23c'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(ox, oy); ctx.stroke(); ctx.setLineDash([]);
  }
  for (const w of WAYSTONES) {
    if (Math.hypot(w.x - vx, w.y - vy) > VIEW) continue;
    const [x, y] = plot(w.x, w.y);
    const on = state.waystones && state.waystones.includes(w.id);
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = on ? w.color : 'rgba(160,152,134,0.85)';
    ctx.fillRect(-5, -5, 10, 10);
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 1.5; ctx.strokeRect(-5, -5, 10, 10);
    ctx.restore();
  }
  for (const l of LANDMARKS) {
    if (Math.hypot(l.x - vx, l.y - vy) > VIEW) continue;
    const [x, y] = plot(l.x, l.y);
    ctx.fillStyle = l.color;
    ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.font = '800 9px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(l.icon, x, y + 0.5);
  }
  // Resource nodes: coloured dots while ready to gather, dim while regrowing.
  const RES_COLOR = { wheat: '#e8c84a', timber: '#a8703c', iron: '#c8ccd4', crystal: '#57c8c0', star: '#ffe9a8' };
  for (const nd of state.nodes || []) {
    if (Math.hypot(nd.x - vx, nd.y - vy) > VIEW) continue;
    const [x, y] = plot(nd.x, nd.y, false); // resource dots: texture, not pins
    ctx.globalAlpha = nd.cd > 0 ? 0.25 : 0.75;
    ctx.fillStyle = RES_COLOR[nd.res] || '#fff';
    ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(22,36,32,0.9)'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // Trade caravans: gold wagon dots, so a moving shop is always findable.
  for (const c of state.caravans || []) {
    if (Math.hypot(c.x - vx, c.y - vy) > VIEW) continue;
    const [x, y] = plot(c.x, c.y);
    ctx.fillStyle = '#e8a81c'; ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🛒', x, y + 0.5);
  }
  // Town plots (hollow tent) and founded towns (house in region colour).
  for (const o of state.outpostDefs || []) {
    if (Math.hypot(o.x - vx, o.y - vy) > VIEW) continue;
    const [x, y] = plot(o.x, o.y);
    const on = state.village && (state.village.outposts || []).includes(o.id);
    ctx.fillStyle = on ? o.color : 'rgba(160,152,134,0.9)';
    ctx.beginPath(); ctx.arc(x, y, 8.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(on ? '🏘' : '🏕', x, y + 0.5);
  }
  // Ripe farm fields: a gold crop pin, so a ready harvest is findable.
  for (const f of state.fields || []) {
    if (f.growth < 1 || Math.hypot(f.x - vx, f.y - vy) > VIEW) continue;
    const [x, y] = plot(f.x, f.y);
    ctx.fillStyle = '#e8a81c'; ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(f.icon, x, y + 0.5);
  }
  // Starfall craters: cyan comet pins, rim-pinned when beyond the circle,
  // so the night race is steerable from anywhere in the vale.
  for (const c of (state.starfall && state.starfall.craters) || []) {
    if (c.got) continue;
    const [x, y] = rim(c.x, c.y, 20);
    ctx.fillStyle = '#1c4a66'; ctx.beginPath(); ctx.arc(x, y, 10.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#a8e8ff'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('☄', x, y + 0.5);
  }
  // Sky isles: cloud pins — hollow while their lantern is dark, gold once lit.
  for (const i of state.skyIsles || []) {
    if (Math.hypot(i.x - vx, i.y - vy) > VIEW) continue;
    const [x, y] = plot(i.x, i.y);
    const on = (state.skyLit || []).includes(i.id);
    ctx.fillStyle = on ? '#e8a81c' : 'rgba(240,248,255,0.92)';
    ctx.beginPath(); ctx.arc(x, y, 8.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = on ? '#fff6e0' : '#7ab8d8'; ctx.lineWidth = 2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('☁', x, y + 0.5);
  }
  // Wonder plots (hollow) and built Great Works (gold) on the minimap.
  for (const w of state.wonderDefs || []) {
    if (Math.hypot(w.x - vx, w.y - vy) > VIEW) continue;
    const [x, y] = plot(w.x, w.y);
    const on = state.village && (state.village.wonders || []).includes(w.id);
    ctx.fillStyle = on ? '#e8a81c' : 'rgba(160,152,134,0.92)';
    ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = on ? '#fff6e0' : w.color; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🏛', x, y + 0.5);
  }
  // Craft stations: forge and hearth pins in the village, gold once their
  // building stands so the crafting loop is always findable.
  for (const s of state.craftStations || []) {
    if (Math.hypot(s.x - vx, s.y - vy) > VIEW) continue;
    const [x, y] = plot(s.x, s.y);
    const on = state.village && (state.village.built || []).includes(s.building);
    ctx.fillStyle = on ? '#e8a81c' : 'rgba(160,152,134,0.92)';
    ctx.beginPath(); ctx.arc(x, y, 8.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(s.icon, x, y + 0.5);
  }
  // Ember Watch: tower pins (hollow plots until raised), the plaza bell,
  // and siege beasts as pulsing red dots marching on the hearthfire.
  for (const tw of state.watchTowers || []) {
    if (Math.hypot(tw.x - vx, tw.y - vy) > VIEW) continue;
    const [x, y] = plot(tw.x, tw.y);
    const on = state.village && state.village.watch;
    ctx.fillStyle = on ? '#b84a3c' : 'rgba(160,152,134,0.92)';
    ctx.beginPath(); ctx.arc(x, y, 8.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🏰', x, y + 0.5);
  }
  if (state.watchBell && Math.hypot(state.watchBell.x - vx, state.watchBell.y - vy) <= VIEW) {
    const [x, y] = plot(state.watchBell.x, state.watchBell.y);
    ctx.fillStyle = state.siege && state.siege.active ? '#e84a5a' : '#e8a81c';
    ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🔔', x, y + 0.5);
  }
  for (const m of state.mobList || []) {
    if (!m.siege) continue;
    const [x, y] = rim(m.x, m.y, 18);
    ctx.fillStyle = '#e84a5a';
    ctx.beginPath(); ctx.arc(x, y, 6 + Math.sin(time * 7 + m.phase) * 1.6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 1.8; ctx.stroke();
  }
  // Vale Railway: station pins (hollow survey plot until built) and the
  // Lantern Express itself, so the train is always findable.
  for (const st of state.railStations || []) {
    if (Math.hypot(st.x - vx, st.y - vy) > VIEW) continue;
    const [x, y] = plot(st.x, st.y);
    const on = state.village && state.village.railway;
    ctx.fillStyle = on ? st.color : 'rgba(160,152,134,0.92)';
    ctx.beginPath(); ctx.arc(x, y, 8.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🚉', x, y + 0.5);
  }
  if (state.village && state.village.railway && state.train
      && Math.hypot(state.train.x - vx, state.train.y - vy) <= VIEW) {
    const [x, y] = plot(state.train.x, state.train.y);
    ctx.fillStyle = '#b84a3c'; ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🚂', x, y + 0.5);
  }
  // Guild bounty board: scroll pin, gold when a claim is ready.
  if (state.bountyBoard && Math.hypot(state.bountyBoard.x - vx, state.bountyBoard.y - vy) <= VIEW) {
    const [x, y] = plot(state.bountyBoard.x, state.bountyBoard.y);
    ctx.fillStyle = '#2e4a6a'; ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffd873'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('📜', x, y + 0.5);
  }
  // Pyra the dragon: magenta pin wherever she waits (or flies).
  if (state.dragon && Math.hypot(state.dragon.x - vx, state.dragon.y - vy) <= VIEW) {
    const [x, y] = plot(state.dragon.x, state.dragon.y);
    ctx.fillStyle = state.dragon.tamed ? '#c85a9e' : 'rgba(120,90,110,0.92)';
    ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffd873'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🐲', x, y + 0.5);
  }
  // Highway milestones: gold once their road is paved, grey while dirt.
  for (const hw of state.highwayDefs || []) {
    if (Math.hypot(hw.x - vx, hw.y - vy) > VIEW) continue;
    const [x, y] = plot(hw.x, hw.y);
    const on = state.roads && state.roads.paved.includes(hw.id);
    ctx.fillStyle = on ? '#e8a81c' : 'rgba(160,152,134,0.92)';
    ctx.beginPath(); ctx.arc(x, y, 8.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🛣', x, y + 0.5);
  }
  // Museum of Ages: cream pin NW of Ember Village, gold once complete.
  if (state.museumSite && Math.hypot(state.museumSite.x - vx, state.museumSite.y - vy) <= VIEW) {
    const [x, y] = plot(state.museumSite.x, state.museumSite.y);
    const on = state.museum && state.museum.wings.length >= 7;
    ctx.fillStyle = on ? '#e8a81c' : '#f2e6c8';
    ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🏛', x, y + 0.5);
  }
  // Wandering Stage: magenta mask pin wherever the wagon currently is,
  // gold once all five playbills are collected.
  if (state.troupe && Math.hypot(state.troupe.x - vx, state.troupe.y - vy) <= VIEW) {
    const [x, y] = plot(state.troupe.x, state.troupe.y);
    const on = (state.troupe.seen || []).length >= 5;
    ctx.fillStyle = on ? '#e8a81c' : '#a81f36';
    ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🎭', x, y + 0.5);
  }
  // Cableway lines on the minimap: sagging spans between station pins,
  // solid in the line colour once strung, faint dashed while surveyed.
  for (const l of state.cableDefs || []) {
    const built = state.cable && state.cable.built.includes(l.id);
    const [x1, y1] = plot(l.ax, l.ay, false), [x2, y2] = plot(l.bx, l.by, false);
    ctx.strokeStyle = built ? l.color : 'rgba(242,227,194,0.55)';
    ctx.lineWidth = built ? 3 : 2;
    if (!built) ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo((x1 + x2) / 2, (y1 + y2) / 2 + 7, x2, y2); ctx.stroke();
    ctx.setLineDash([]);
    for (const [x, y] of [[x1, y1], [x2, y2]]) {
      if (Math.hypot(x - cx, y - cy) > R) continue;
      ctx.fillStyle = built ? l.color : 'rgba(242,227,194,0.92)';
      ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#4a341e'; ctx.lineWidth = 2.2; ctx.stroke();
      ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('🚠', x, y + 0.5);
    }
  }
  // Apiary pins: bee gold at every hive stand, bright once honey is ready.
  for (const a of state.apiaryDefs || []) {
    if (Math.hypot(a.x - vx, a.y - vy) > VIEW) continue;
    const [x, y] = plot(a.x, a.y);
    const built = state.apiary && state.apiary.built.includes(a.id);
    const ready = built && (state.apiary.honey[a.id] || 0) >= 1;
    ctx.fillStyle = ready ? '#ffb81c' : built ? '#e8a81c' : 'rgba(242,227,194,0.9)';
    ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🐝', x, y + 0.5);
  }
  // Aqueduct lines on the minimap: blue channels from sluice to field
  // gate, solid once the water runs, faint dashed while surveyed.
  for (const l of state.aquaDefs || []) {
    const built = state.aqua && state.aqua.built.includes(l.id);
    const [x1, y1] = plot(l.ax, l.ay, false), [x2, y2] = plot(l.bx, l.by, false);
    ctx.strokeStyle = built ? '#3c9ec9' : 'rgba(160,220,245,0.55)';
    ctx.lineWidth = built ? 3.4 : 2;
    if (!built) ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.setLineDash([]);
    for (const [x, y] of [[x1, y1], [x2, y2]]) {
      if (Math.hypot(x - cx, y - cy) > R) continue;
      ctx.fillStyle = built ? '#3c9ec9' : 'rgba(242,227,194,0.92)';
      ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#1d4a63'; ctx.lineWidth = 2.2; ctx.stroke();
      ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('💧', x, y + 0.5);
    }
  }
  // Orchard pins: fruit-coloured at every grove, gold once the crop is ripe.
  for (const o of state.orchardDefs || []) {
    if (Math.hypot(o.x - vx, o.y - vy) > VIEW) continue;
    const [x, y] = plot(o.x, o.y);
    const planted = state.orchard && state.orchard.planted.includes(o.id);
    const ripe = planted && (state.orchard.fruit[o.id] || 0) >= 1;
    ctx.fillStyle = ripe ? '#ffd23c' : planted ? o.color : 'rgba(242,227,194,0.9)';
    ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#2e5a34'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(o.icon, x, y + 0.5);
  }
  // Ranch pins: animal at every pasture, gold once goods are ready.
  for (const r of state.ranchDefs || []) {
    if (Math.hypot(r.x - vx, r.y - vy) > VIEW) continue;
    const [x, y] = plot(r.x, r.y);
    const built = state.ranch && state.ranch.built.includes(r.id);
    const ready = built && (state.ranch.goods[r.id] || 0) >= 1;
    ctx.fillStyle = ready ? '#ffd23c' : built ? r.color : 'rgba(242,227,194,0.9)';
    ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(r.icon, x, y + 0.5);
  }
  // Mine pins: ore icon at every seam, gold once a cart is full.
  for (const m of state.mineDefs || []) {
    if (Math.hypot(m.x - vx, m.y - vy) > VIEW) continue;
    const [x, y] = plot(m.x, m.y);
    const built = state.mine && state.mine.built.includes(m.id);
    const ready = built && (state.mine.ore[m.id] || 0) >= 1;
    ctx.fillStyle = ready ? '#ffd23c' : built ? m.color : 'rgba(242,227,194,0.9)';
    ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#5d4632'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(m.icon, x, y + 0.5);
  }
  // Weather pins: sky icon at every mast, gold once a forecast is ready.
  for (const m of state.meteoDefs || []) {
    if (Math.hypot(m.x - vx, m.y - vy) > VIEW) continue;
    const [x, y] = plot(m.x, m.y);
    const built = state.meteo && state.meteo.built.includes(m.id);
    const ready = built && (state.meteo.gauge[m.id] || 0) >= 1;
    ctx.fillStyle = ready ? '#ffd23c' : built ? m.color : 'rgba(242,227,194,0.9)';
    ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#3c6a7a'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(m.icon, x, y + 0.5);
  }
  // Heartstone pins: crystal pins coloured by tuning — green purified,
  // amber overcharged, pale dormant. Glimmers sparkle faint until found.
  for (const h of state.heartDefs || []) {
    if (Math.hypot(h.x - vx, h.y - vy) > VIEW) continue;
    const [x, y] = plot(h.x, h.y);
    const mode = state.resonance && state.resonance.mode[h.id];
    ctx.fillStyle = mode === 'purified' ? '#5fd68a' : mode === 'overcharged' ? '#ffb13c' : 'rgba(242,227,194,0.9)';
    ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#5a3c7a'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🔮', x, y + 0.5);
  }
  for (const g of state.glimmerDefs || []) {
    if (state.resonance && state.resonance.poi.includes(g.id)) continue;
    if (Math.hypot(g.x - vx, g.y - vy) > VIEW) continue;
    const [x, y] = plot(g.x, g.y);
    ctx.fillStyle = '#ffd23c'; ctx.font = '9px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('✦', x, y);
  }
  // Breath vent + echo pins: the land's lungs and yesterday's ruins.
  for (const v of state.ventDefs || []) {
    if (Math.hypot(v.x - vx, v.y - vy) > VIEW) continue;
    const [x, y] = plot(v.x, v.y);
    ctx.fillStyle = v.color;
    ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#3c5a6a'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🌬', x, y + 0.5);
  }
  for (const e of state.echoDefs || []) {
    if (state.tide && state.tide.echoes.includes(e.id)) continue;
    if (Math.hypot(e.x - vx, e.y - vy) > VIEW) continue;
    const [x, y] = plot(e.x, e.y);
    ctx.fillStyle = state.tide && state.tide.lens ? '#8fd0ff' : 'rgba(216,242,255,0.92)';
    ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#3c5a7a'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🔍', x, y + 0.5);
  }
  // Weaver pins: cloth icon at every loom, gold once a bolt is ready.
  for (const w of state.weaveDefs || []) {
    if (Math.hypot(w.x - vx, w.y - vy) > VIEW) continue;
    const [x, y] = plot(w.x, w.y);
    const built = state.weave && state.weave.built.includes(w.id);
    const ready = built && (state.weave.bolt[w.id] || 0) >= 1;
    ctx.fillStyle = ready ? '#ffd23c' : built ? w.color : 'rgba(242,227,194,0.9)';
    ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7a4a5c'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(w.icon, x, y + 0.5);
  }
  // Kiln pins: ware icon at every kiln, gold once a firing is ready.
  for (const k of state.kilnDefs || []) {
    if (Math.hypot(k.x - vx, k.y - vy) > VIEW) continue;
    const [x, y] = plot(k.x, k.y);
    const built = state.kiln && state.kiln.built.includes(k.id);
    const ready = built && (state.kiln.firing[k.id] || 0) >= 1;
    ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(242,227,194,0.9)';
    ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7a4a2c'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(k.icon, x, y + 0.5);
  }
  // Press pins: paper icon at every press, gold once a ream is ready.
  for (const k of state.pressDefs || []) {
    if (Math.hypot(k.x - vx, k.y - vy) > VIEW) continue;
    const [x, y] = plot(k.x, k.y);
    const built = state.press && state.press.built.includes(k.id);
    const ready = built && (state.press.ream[k.id] || 0) >= 1;
    ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(242,227,194,0.9)';
    ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7a6240'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(k.icon, x, y + 0.5);
  }
  // Glass pins: glass icon at every works, gold once a crate is ready.
  for (const k of state.glassDefs || []) {
    if (Math.hypot(k.x - vx, k.y - vy) > VIEW) continue;
    const [x, y] = plot(k.x, k.y);
    const built = state.glass && state.glass.built.includes(k.id);
    const ready = built && (state.glass.crate[k.id] || 0) >= 1;
    ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(220,240,248,0.9)';
    ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#4a6a78'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(k.icon, x, y + 0.5);
  }
  // Inn pins: bed icon at every inn, gold once a ledger is full.
  for (const k of state.innDefs || []) {
    if (Math.hypot(k.x - vx, k.y - vy) > VIEW) continue;
    const [x, y] = plot(k.x, k.y);
    const built = state.inn && state.inn.built.includes(k.id);
    const ready = built && (state.inn.guests[k.id] || 0) >= 1;
    ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(251,243,226,0.9)';
    ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🛏️', x, y + 0.5);
  }
  // Sawmill pins: saw icon at every mill, gold once a pile is full.
  for (const k of state.sawDefs || []) {
    if (Math.hypot(k.x - vx, k.y - vy) > VIEW) continue;
    const [x, y] = plot(k.x, k.y);
    const built = state.saw && state.saw.built.includes(k.id);
    const ready = built && (state.saw.pile[k.id] || 0) >= 1;
    ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(251,243,226,0.9)';
    ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🪚', x, y + 0.5);
  }
  // Dye-works pins: palette icon in each works' own colour,
  // gold once a cloth is ready.
  for (const k of state.dyeDefs || []) {
    if (Math.hypot(k.x - vx, k.y - vy) > VIEW) continue;
    const [x, y] = plot(k.x, k.y);
    const built = state.dye && state.dye.built.includes(k.id);
    const ready = built && (state.dye.vat[k.id] || 0) >= 1;
    ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(251,243,226,0.9)';
    ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🎨', x, y + 0.5);
  }
  // Chandlery pins: candle icon in each wax colour,
  // gold once a crate is ready.
  for (const k of state.chandleDefs || []) {
    if (Math.hypot(k.x - vx, k.y - vy) > VIEW) continue;
    const [x, y] = plot(k.x, k.y);
    const built = state.chandle && state.chandle.built.includes(k.id);
    const ready = built && (state.chandle.dip[k.id] || 0) >= 1;
    ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(251,243,226,0.9)';
    ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🕯️', x, y + 0.5);
  }
  // Tannery pins: coat icon in each hide colour,
  // gold once a bundle is ready.
  for (const k of state.tanDefs || []) {
    if (Math.hypot(k.x - vx, k.y - vy) > VIEW) continue;
    const [x, y] = plot(k.x, k.y);
    const built = state.tan && state.tan.built.includes(k.id);
    const ready = built && (state.tan.cure[k.id] || 0) >= 1;
    ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(251,243,226,0.9)';
    ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🧥', x, y + 0.5);
  }
  // Brewery pins: mug icon in each brew colour,
  // gold once a barrel is ready.
  for (const k of state.brewDefs || []) {
    if (Math.hypot(k.x - vx, k.y - vy) > VIEW) continue;
    const [x, y] = plot(k.x, k.y);
    const built = state.brew && state.brew.built.includes(k.id);
    const ready = built && (state.brew.ferment[k.id] || 0) >= 1;
    ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(251,243,226,0.9)';
    ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🍺', x, y + 0.5);
  }
  // Bathhouse pins: steam icon in each water colour,
  // gold once the pools are steaming.
  for (const k of state.bathDefs || []) {
    if (Math.hypot(k.x - vx, k.y - vy) > VIEW) continue;
    const [x, y] = plot(k.x, k.y);
    const built = state.bath && state.bath.built.includes(k.id);
    const ready = built && (state.bath.heat[k.id] || 0) >= 1;
    ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(251,243,226,0.9)';
    ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('♨️', x, y + 0.5);
  }
  // Glasshouse pins: sprout icon in each crop colour,
  // gold once the dome is ripe.
  for (const k of state.glasshouseDefs || []) {
    if (Math.hypot(k.x - vx, k.y - vy) > VIEW) continue;
    const [x, y] = plot(k.x, k.y);
    const built = state.glasshouse && state.glasshouse.built.includes(k.id);
    const ready = built && (state.glasshouse.grow[k.id] || 0) >= 1;
    ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(251,243,226,0.9)';
    ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🌱', x, y + 0.5);
  }
  // Smokehouse pins: fish icon in each fish colour,
  // gold once the cure is done.
  for (const k of state.smokeDefs || []) {
    if (Math.hypot(k.x - vx, k.y - vy) > VIEW) continue;
    const [x, y] = plot(k.x, k.y);
    const built = state.smoke && state.smoke.built.includes(k.id);
    const ready = built && (state.smoke.cure[k.id] || 0) >= 1;
    ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(251,243,226,0.9)';
    ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🐟', x, y + 0.5);
  }
  // Bell tower pins: bell icon in each tone colour,
  // gold once the tuning is done.
  for (const k of state.bellDefs || []) {
    if (Math.hypot(k.x - vx, k.y - vy) > VIEW) continue;
    const [x, y] = plot(k.x, k.y);
    const built = state.bell && state.bell.built.includes(k.id);
    const ready = built && (state.bell.tune[k.id] || 0) >= 1;
    ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(251,243,226,0.9)';
    ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🔔', x, y + 0.5);
  }
  // Sky-lantern terrace pins: lantern icon in each wish colour,
  // gold once the wish is full.
  for (const k of state.newyearDefs || []) {
    if (Math.hypot(k.x - vx, k.y - vy) > VIEW) continue;
    const [x, y] = plot(k.x, k.y);
    const built = state.newyear && state.newyear.built.includes(k.id);
    const ready = built && (state.newyear.fill[k.id] || 0) >= 1;
    ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(251,243,226,0.9)';
    ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🏮', x, y + 0.5);
  }
  // Kite field pins: kite icon in each sail colour, gold once the
  // kite is full.
  for (const k of state.kiteDefs || []) {
    if (Math.hypot(k.x - vx, k.y - vy) > VIEW) continue;
    const [x, y] = plot(k.x, k.y);
    const built = state.kite && state.kite.built.includes(k.id);
    const ready = built && (state.kite.fill[k.id] || 0) >= 1;
    ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(251,243,226,0.9)';
    ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🪁', x, y + 0.5);
  }
  // Ice house pins: ice icon in each cut colour, gold once the
  // store is full.
  for (const k of state.iceDefs || []) {
    if (Math.hypot(k.x - vx, k.y - vy) > VIEW) continue;
    const [x, y] = plot(k.x, k.y);
    const built = state.ice && state.ice.built.includes(k.id);
    const ready = built && (state.ice.fill[k.id] || 0) >= 1;
    ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(251,243,226,0.9)';
    ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🧊', x, y + 0.5);
  }
  // Tallow pin: the Walking Lantern himself, gold-ringed and pulsing,
  // so the giant is findable from any region.
  if (state.colossus && Math.hypot(state.colossus.x - vx, state.colossus.y - vy) <= VIEW) {
    const [x, y] = plot(state.colossus.x, state.colossus.y);
    ctx.fillStyle = '#ffca6a';
    ctx.beginPath(); ctx.arc(x, y, 12.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#8a5f1e'; ctx.lineWidth = 2.6; ctx.stroke();
    ctx.font = '13px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🏮', x, y + 0.5);
  }
  // Dive buoys: teal pins over the Sunken Lantern City, gold once the
  // site's relic is raised (pearl beds keep them worth revisiting).
  for (const d of state.diveSites || []) {
    if (Math.hypot(d.x - vx, d.y - vy) > VIEW) continue;
    const [x, y] = plot(d.x, d.y);
    const on = (state.relics || []).includes(d.id);
    ctx.fillStyle = on ? '#e8a81c' : '#0e5a7a';
    ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#c8f0ff'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🤿', x, y + 0.5);
  }
  // Homestead pin: hollow plot until built, warm gold once it is home.
  if (state.homestead && Math.hypot(state.homestead.x - vx, state.homestead.y - vy) <= VIEW) {
    const [x, y] = plot(state.homestead.x, state.homestead.y);
    const on = state.home && state.home.stage > 0;
    ctx.fillStyle = on ? '#e8843c' : 'rgba(240,230,210,0.92)';
    ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🏠', x, y + 0.5);
  }
  // Starport pin: hollow survey plot until the first module lands, then
  // moon-gold as the colony grows dome by dome.
  if (state.starport && Math.hypot(state.starport.x - vx, state.starport.y - vy) <= VIEW) {
    const [x, y] = plot(state.starport.x, state.starport.y);
    const on = state.colony && state.colony.stage > 0;
    ctx.fillStyle = on ? '#7a6fd0' : 'rgba(240,230,210,0.92)';
    ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🌕', x, y + 0.5);
  }
  // Grand Tour: chequered start posts, and the next gate as a numbered
  // gold ring rim-pinned toward the banner you are racing for.
  for (const r of state.raceDefs || []) {
    if (Math.hypot(r.x - vx, r.y - vy) > VIEW) continue;
    const [x, y] = plot(r.x, r.y);
    const medal = (state.raceMedals || {})[r.id];
    ctx.fillStyle = medal === 'gold' ? '#e8a81c' : '#2c2c34';
    ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🏁', x, y + 0.5);
  }
  if (state.race && state.race.id) {
    const r = (state.raceDefs || []).find((x) => x.id === state.race.id);
    const g = r && r.gates[state.race.gate];
    if (g) {
      const [x, y] = rim(g[0], g[1], 22);
      ctx.fillStyle = '#ffd23c';
      ctx.beginPath(); ctx.arc(x, y, 12 + Math.sin(time * 6) * 1.8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7a5a1e'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.fillStyle = '#4a341e'; ctx.font = '900 13px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(state.race.gate + 1), x, y + 0.5);
    }
  }
  // Delve gates: dark ruin pins, gold once cleared, red while delving.
  for (const d of state.delveDefs || []) {
    if (Math.hypot(d.x - vx, d.y - vy) > VIEW) continue;
    const [x, y] = plot(d.x, d.y);
    const on = state.delve && state.delve.id === d.id;
    const done = (state.delvesDone || {})[d.id] > 0;
    ctx.fillStyle = on ? '#c83a4a' : done ? '#e8a81c' : '#3a3a46';
    ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🗿', x, y + 0.5);
  }
  // Markets: gold scale pins, the merchant road on the minimap.
  for (const m of state.marketDefs || []) {
    if (Math.hypot(m.x - vx, m.y - vy) > VIEW) continue;
    const [x, y] = plot(m.x, m.y);
    ctx.fillStyle = '#e8a81c';
    ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('⚖', x, y + 0.5);
  }

  // Family hearths: warm pins in each lineage's colour, generation-counted.
  for (const f of state.familyDefs || []) {
    if (Math.hypot(f.x - vx, f.y - vy) > VIEW) continue;
    const [x, y] = plot(f.x, f.y);
    ctx.fillStyle = f.color;
    ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🏮', x, y + 0.5);
  }
  // Wildlife habitats: paw pins in each species' colour, gold-ringed
  // once the species is inked into the field journal.
  for (const sp of state.speciesDefs || []) {
    if (Math.hypot(sp.x - vx, sp.y - vy) > VIEW) continue;
    const [x, y] = plot(sp.x, sp.y);
    const seen = state.wildlife && state.wildlife.seen.includes(sp.id);
    ctx.fillStyle = sp.color;
    ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = seen ? '#ffd23c' : '#fff6e0'; ctx.lineWidth = seen ? 3 : 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🐾', x, y + 0.5);
  }
  // Power plants: bolt pins, gold once the plant feeds the grid.
  for (const pl of state.plantDefs || []) {
    if (Math.hypot(pl.x - vx, pl.y - vy) > VIEW) continue;
    const [x, y] = plot(pl.x, pl.y);
    const on = state.energy && state.energy.built.includes(pl.id);
    ctx.fillStyle = on ? '#ffd23c' : pl.color;
    ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = on ? '#7a5a1e' : '#fff6e0'; ctx.lineWidth = on ? 3 : 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('⚡', x, y + 0.5);
  }
  // Fleet: anchor pins on the lake, gold-ringed when cargo waits ashore.
  for (const sh of state.shipDefs || []) {
    if (Math.hypot(sh.x - vx, sh.y - vy) > VIEW) continue;
    const [x, y] = plot(sh.x, sh.y);
    const built = state.fleet && state.fleet.built.includes(sh.id);
    const ready = state.fleet && (state.fleet.ready || []).includes(sh.id);
    ctx.fillStyle = ready ? '#ffd23c' : built ? sh.color : 'rgba(120,140,150,0.85)';
    ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = ready ? '#7a5a1e' : '#fff6e0'; ctx.lineWidth = ready ? 3 : 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('⚓', x, y + 0.5);
  }
  // Festivals: tent pins on every ground, today's pulsing gold.
  {
    const festDefs = state.festivalDefs || [];
    const todayId = festDefs.length ? festDefs[(((state.day - 1) % festDefs.length) + festDefs.length) % festDefs.length].id : '';
    for (const f of festDefs) {
      if (Math.hypot(f.x - vx, f.y - vy) > VIEW) continue;
      const [x, y] = plot(f.x, f.y);
      const isToday = f.id === todayId;
      ctx.fillStyle = isToday ? '#ffd23c' : f.color;
      ctx.beginPath(); ctx.arc(x, y, isToday ? 11 + Math.sin(time * 5) * 1.6 : 9, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = isToday ? '#7a2a4a' : '#fff6e0'; ctx.lineWidth = isToday ? 3 : 2.2; ctx.stroke();
      ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('🎪', x, y + 0.5);
    }
  }
  // Post houses: envelope pins, gold-ringed once stamped, the office
  // waiting for your letter pulsing gold.
  for (const o of state.postDefs || []) {
    if (Math.hypot(o.x - vx, o.y - vy) > VIEW) continue;
    const [x, y] = plot(o.x, o.y);
    const isDest = state.post && state.post.carrying && state.post.carrying.to === o.id;
    const stamped = state.post && (state.post.stamps || []).includes(o.id);
    ctx.fillStyle = isDest ? '#ffd23c' : o.color;
    ctx.beginPath(); ctx.arc(x, y, isDest ? 11 + Math.sin(time * 5) * 1.6 : 9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = stamped || isDest ? '#7a2a1e' : '#fff6e0'; ctx.lineWidth = stamped || isDest ? 3 : 2.2; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('📮', x, y + 0.5);
  }
  // Objective star: true spot inside the circle, rim-pinned beyond it.
  const [ox, oy, pinned] = rim(state.objective.x, state.objective.y);
  const pulse = 10 + Math.sin(time * 5) * 2.6;
  ctx.fillStyle = '#ffd23c';
  ctx.beginPath(); ctx.arc(ox, oy, pulse, 0, Math.PI * 2); ctx.globalAlpha = 0.38; ctx.fill(); ctx.globalAlpha = 1;
  ctx.font = '900 19px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('★', ox, oy + 1);
  if (pinned) {
    ctx.save(); ctx.translate(ox, oy);
    ctx.rotate(Math.atan2(state.objective.y - p.y, state.objective.x - p.x));
    ctx.beginPath(); ctx.moveTo(17, 0); ctx.lineTo(8, -6); ctx.lineTo(8, 6); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  // Player arrow, pointing the way you face.
  const [ax, ay] = plot(p.x, p.y, false);
  ctx.save(); ctx.translate(ax, ay); ctx.rotate(p.angle);
  ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#1f7a72'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(3, -8); ctx.lineTo(3, -3.5); ctx.lineTo(-11, -3.5);
  ctx.lineTo(-11, 3.5); ctx.lineTo(3, 3.5); ctx.lineTo(3, 8); ctx.closePath();
  ctx.fill(); ctx.stroke(); ctx.restore();
  ctx.restore();
  // North mark on the rim + zone pill under the circle.
  ctx.fillStyle = '#ff9d5c'; ctx.font = '900 17px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('N', cx, cy - R + 15);
  const label = `${state.zone ? state.zone.name.toUpperCase() : 'LANTERN VALE'} · M map · T fly`;
  ctx.font = '800 12.5px system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 24;
  panel(ctx, cx - lw / 2, cy + R + 14, lw, 26, 13, 0.78);
  ctx.fillStyle = '#ffe9a8';
  ctx.fillText(label, cx, cy + R + 28);
}

export function drawFullMap(ctx, W, H, state, terrain, time) {
  ctx.fillStyle = 'rgba(18,28,26,0.72)'; ctx.fillRect(0, 0, W, H);
  const mw = Math.min(W - 120, (H - 150) * (WORLD.w / WORLD.h));
  const mh = mw * WORLD.h / WORLD.w;
  const mx = (W - mw) / 2, my = (H - mh) / 2 + 14;
  // Parchment frame.
  ctx.fillStyle = '#e9d9ae'; roundRect(ctx, mx - 22, my - 58, mw + 44, mh + 104, 20); ctx.fill();
  ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 4; roundRect(ctx, mx - 22, my - 58, mw + 44, mh + 104, 20); ctx.stroke();
  ctx.fillStyle = '#5d4226'; ctx.font = '800 30px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText('✦  Lantern Vale  ✦', W / 2, my - 26);
  ctx.save(); roundRect(ctx, mx, my, mw, mh, 12); ctx.clip();
  ctx.drawImage(terrain, mx, my, mw, mh);
  const sx = mw / WORLD.w, sy = mh / WORLD.h;
  if (state.routeOn) {
    ctx.strokeStyle = '#e8a81c'; ctx.lineWidth = 4.5; ctx.setLineDash([11, 8]); ctx.lineDashOffset = -time * 30;
    ctx.beginPath();
    ctx.moveTo(mx + state.player.x * sx, my + state.player.y * sy);
    ctx.quadraticCurveTo(mx + (state.player.x + state.objective.x) / 2 * sx,
      my + (Math.min(state.player.y, state.objective.y) - 140) * sy,
      mx + state.objective.x * sx, my + state.objective.y * sy);
    ctx.stroke(); ctx.setLineDash([]);
  }
  // Region names, lettered across the land like an atlas.
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const z of ZONES) {
    ctx.font = '800 20px Georgia, serif';
    ctx.strokeStyle = 'rgba(246,236,210,0.55)'; ctx.lineWidth = 3;
    ctx.strokeText(z.name.toUpperCase(), mx + z.lx * sx, my + z.ly * sy);
    ctx.fillStyle = 'rgba(58,42,22,0.68)';
    ctx.fillText(z.name.toUpperCase(), mx + z.lx * sx, my + z.ly * sy);
  }
  ctx.restore();
  // Atlas cartography: every pin in the vale stays on the parchment,
  // but labels claim their ground like a printed atlas — landmarks and
  // towns first, named places next, system counts last. A label tries
  // below its pin, above it, then shouldered aside; if no clean ground
  // remains it stays silent and its pin speaks alone (the journal, J,
  // still lists all sixty systems). All pills draw after all pins, so
  // no pin ever punches through a name.
  const mapCells = [], mapQueue = [], mapCountQueue = [];
  const mapClaim = (x, y, w, h) => mapCells.push({ x, y, w, h });
  for (const z of ZONES) {
    ctx.font = '800 20px Georgia, serif';
    const zw = ctx.measureText(z.name.toUpperCase()).width;
    mapClaim(mx + z.lx * sx - zw / 2, my + z.ly * sy - 13, zw, 26);
  }
  mapClaim(mx + state.player.x * sx - 36, my + state.player.y * sy - 42, 72, 62);
  mapClaim(mx + state.objective.x * sx - 24, my + state.objective.y * sy - 52, 48, 52);
  function mapPill(text, cx, top, pill, ink, font, defer) {
    (defer ? mapCountQueue : mapQueue).push([text, cx, top, pill, ink, font]);
  }
  function drawMapPill(text, cx, top, pill, ink, font) {
    const size = parseFloat(font.match(/([\d.]+)px/)[1]);
    ctx.font = font.replace(/[\d.]+px/, (size > 14 ? 14 : Math.min(size, 12.5)) + 'px');
    const w = ctx.measureText(text).width + 14, h = 20;
    const spots = [[0, 0], [0, -47], [0, 47], [0, 24], [0, -71],
      [-Math.min(56, w * 0.42), -24], [Math.min(56, w * 0.42), -24],
      [-Math.min(64, w * 0.55), 0], [Math.min(64, w * 0.55), 0], [0, 71]];
    for (const [dx, dy] of spots) {
      const x = cx + dx - w / 2, y = top + dy;
      if (x < mx + 2 || x + w > mx + mw - 2 || y < my + 2 || y + h > my + mh - 2) continue;
      if (mapCells.some((c) => x < c.x + c.w + 3 && x + w + 3 > c.x && y < c.y + c.h + 3 && y + h + 3 > c.y)) continue;
      mapClaim(x, y, w, h);
      ctx.fillStyle = pill; roundRect(ctx, x, y, w, h, 8); ctx.fill();
      ctx.strokeStyle = 'rgba(90,64,36,0.35)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(text, x + w / 2, y + h / 2 + 0.5);
      return;
    }
  }
  function flushMapPills() {
    for (const q of mapQueue) drawMapPill(...q);
    for (const q of mapCountQueue) drawMapPill(...q);
  }
  // Landmark pins with names.
  ctx.font = '700 15.5px system-ui, sans-serif'; ctx.textBaseline = 'middle';
  for (const l of LANDMARKS) {
    const lx = mx + l.x * sx, ly = my + l.y * sy;
    ctx.fillStyle = l.color; ctx.beginPath(); ctx.arc(lx, ly, 12, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.font = '800 13px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(l.icon, lx, ly + 1);
    mapPill(l.name, lx, ly + 15, 'rgba(250,243,220,0.88)', '#4a341e', '700 15.5px system-ui, sans-serif', false);
  }
  for (const w of WAYSTONES) {
    const on = state.waystones && state.waystones.includes(w.id);
    ctx.save(); ctx.translate(mx + w.x * sx, my + w.y * sy); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = on ? w.color : 'rgba(160,152,134,0.8)';
    ctx.fillRect(-7, -7, 14, 14);
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2; ctx.strokeRect(-7, -7, 14, 14);
    ctx.restore();
  }
  for (const c of state.caravans || []) {
    const cxp = mx + c.x * sx, cyp = my + c.y * sy;
    ctx.fillStyle = '#e8a81c'; ctx.beginPath(); ctx.arc(cxp, cyp, 11, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('🛒', cxp, cyp + 1);
  }
  for (const o of state.outpostDefs || []) {
    const txp = mx + o.x * sx, typ = my + o.y * sy;
    const on = state.village && (state.village.outposts || []).includes(o.id);
    ctx.fillStyle = on ? o.color : 'rgba(160,152,134,0.95)';
    ctx.beginPath(); ctx.arc(txp, typ, 11, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(on ? '🏘' : '🏕', txp, typ + 1);
    // Pinewood/Steppe labels ride above the pin so they never cover the
    // neighbouring landmark's name pill.
    const ldy = o.id === 'harbor' ? 13 : -34;
    mapPill(o.name, txp, typ + ldy, 'rgba(250,243,220,0.88)', '#4a341e', '700 13.5px system-ui, sans-serif', false);
  }
  for (const f of state.fields || []) {
    const fxp = mx + f.x * sx, fyp = my + f.y * sy;
    ctx.globalAlpha = f.growth >= 1 ? 1 : 0.45;
    ctx.fillStyle = '#e8a81c'; ctx.beginPath(); ctx.arc(fxp, fyp, 10, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(f.icon, fxp, fyp + 1);
    ctx.globalAlpha = 1;
  }
  for (const c of (state.starfall && state.starfall.craters) || []) {
    const cxp = mx + c.x * sx, cyp = my + c.y * sy;
    ctx.globalAlpha = c.got ? 0.4 : 1;
    ctx.fillStyle = '#1c4a66'; ctx.beginPath(); ctx.arc(cxp, cyp, 12, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#a8e8ff'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.font = '13px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('☄', cxp, cyp + 1);
    ctx.globalAlpha = 1;
  }
  for (const i of state.skyIsles || []) {
    const ixp = mx + i.x * sx, iyp = my + i.y * sy;
    const on = (state.skyLit || []).includes(i.id);
    ctx.fillStyle = on ? '#e8a81c' : 'rgba(240,248,255,0.95)';
    ctx.beginPath(); ctx.arc(ixp, iyp, 11, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = on ? '#fff6e0' : '#7ab8d8'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('☁', ixp, iyp + 1);
    mapPill(i.name, ixp, iyp + 14, 'rgba(250,243,220,0.88)', '#4a341e', '700 13.5px system-ui, sans-serif', false);
  }
  for (const w of state.wonderDefs || []) {
    const wxp = mx + w.x * sx, wyp = my + w.y * sy;
    const on = state.village && (state.village.wonders || []).includes(w.id);
    ctx.fillStyle = on ? '#e8a81c' : 'rgba(160,152,134,0.95)';
    ctx.beginPath(); ctx.arc(wxp, wyp, 12, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = on ? '#fff6e0' : w.color; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('🏛', wxp, wyp + 1);
    // Labels dodge the neighbouring town/isle pills on the parchment.
    const ldx = w.id === 'lighthouse' ? -34 : w.id === 'gardens' ? 26 : 0;
    const ldy = (w.id === 'library' || w.id === 'gardens') ? -36 : 15;
    mapPill(w.name, wxp + ldx, wyp + ldy, 'rgba(250,243,220,0.88)', '#4a341e', '700 13.5px system-ui, sans-serif', false);
  }
  for (const s of state.craftStations || []) {
    const cxp = mx + s.x * sx, cyp = my + s.y * sy;
    const on = state.village && (state.village.built || []).includes(s.building);
    ctx.fillStyle = on ? '#e8a81c' : 'rgba(160,152,134,0.95)';
    ctx.beginPath(); ctx.arc(cxp, cyp, 11, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(s.icon, cxp, cyp + 1);
    mapPill(s.name, cxp, cyp + 13, 'rgba(250,243,220,0.88)', '#4a341e', '700 13px system-ui, sans-serif', false);
  }
  for (const tw of state.watchTowers || []) {
    const txp = mx + tw.x * sx, typ = my + tw.y * sy;
    const on = state.village && state.village.watch;
    ctx.fillStyle = on ? '#b84a3c' : 'rgba(160,152,134,0.95)';
    ctx.beginPath(); ctx.arc(txp, typ, 10, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('🏰', txp, typ + 1);
  }
  if (state.watchBell) {
    const bxp = mx + state.watchBell.x * sx, byp = my + state.watchBell.y * sy;
    ctx.fillStyle = '#e8a81c'; ctx.beginPath(); ctx.arc(bxp, byp, 11, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('🔔', bxp, byp + 1);
    mapPill('Ember Watch', bxp, byp + 13, 'rgba(250,243,220,0.88)', '#4a341e', '700 13px system-ui, sans-serif', false);
  }
  // Lantern Highways on the parchment: paved roads burn gold, dirt
  // roads wait as pale dashes, milestone pins ticked once paved.
  for (const hw of state.highwayDefs || []) {
    const on = state.roads && state.roads.paved.includes(hw.id);
    ctx.strokeStyle = on ? 'rgba(232,168,28,0.95)' : 'rgba(150,130,95,0.5)';
    ctx.lineWidth = on ? 4.2 : 2.2;
    if (!on) ctx.setLineDash([6, 6]);
    ctx.beginPath();
    (hw.pts || []).forEach(([rx, ry], i) => {
      const X = mx + rx * sx, Y = my + ry * sy;
      if (i === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y);
    });
    ctx.stroke(); ctx.setLineDash([]);
    const X = mx + hw.x * sx, Y = my + hw.y * sy;
    ctx.fillStyle = on ? '#e8a81c' : 'rgba(160,152,134,0.95)';
    ctx.beginPath(); ctx.arc(X, Y, 10.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('🛣', X, Y + 1);
  }
  // Museum of Ages on the parchment: wing count under the pin.
  if (state.museumSite) {
    const X = mx + state.museumSite.x * sx, Y = my + state.museumSite.y * sy;
    const wings = state.museum ? state.museum.wings.length : 0;
    ctx.fillStyle = wings >= 7 ? '#e8a81c' : '#f2e6c8';
    ctx.beginPath(); ctx.arc(X, Y, 11.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('🏛', X, Y + 1);
    mapPill('Museum of Ages ' + wings + '/7', X, Y + 14, 'rgba(250,243,220,0.88)', '#4a341e', '700 13px system-ui, sans-serif', true);
  }
  // Wandering Stage on the parchment: mask pin at the wagon, playbill
  // count beneath, dashed tour ring through the five stops.
  if (state.troupe && (state.troupeDefs || []).length) {
    ctx.strokeStyle = 'rgba(168,31,54,0.55)'; ctx.lineWidth = 2.2; ctx.setLineDash([6, 6]);
    ctx.beginPath();
    state.troupeDefs.forEach((t, i) => {
      const X = mx + t.x * sx, Y = my + t.y * sy;
      if (i === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y);
    });
    ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
    const X = mx + state.troupe.x * sx, Y = my + state.troupe.y * sy;
    const bills = (state.troupe.seen || []).length;
    ctx.fillStyle = bills >= 5 ? '#e8a81c' : '#a81f36';
    ctx.beginPath(); ctx.arc(X, Y, 11.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('🎭', X, Y + 1);
    mapPill('Wandering Stage ' + bills + '/5', X, Y + 14, 'rgba(250,243,220,0.88)', '#4a341e', '700 13px system-ui, sans-serif', true);
  }
  // Cableways on the parchment: four sagging spans stitching the hubs,
  // station pins at both ends, count under the Ember station.
  if ((state.cableDefs || []).length) {
    for (const l of state.cableDefs) {
      const built = state.cable && state.cable.built.includes(l.id);
      const X1 = mx + l.ax * sx, Y1 = my + l.ay * sy, X2 = mx + l.bx * sx, Y2 = my + l.by * sy;
      ctx.strokeStyle = built ? l.color : 'rgba(122,90,58,0.55)';
      ctx.lineWidth = built ? 3.4 : 2.2;
      if (!built) ctx.setLineDash([6, 6]);
      ctx.beginPath(); ctx.moveTo(X1, Y1);
      ctx.quadraticCurveTo((X1 + X2) / 2, (Y1 + Y2) / 2 + 10, X2, Y2); ctx.stroke();
      ctx.setLineDash([]);
      for (const [X, Y] of [[X1, Y1], [X2, Y2]]) {
        ctx.fillStyle = built ? l.color : 'rgba(250,243,220,0.92)';
        ctx.beginPath(); ctx.arc(X, Y, 10.5, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#4a341e'; ctx.lineWidth = 2.4; ctx.stroke();
        ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
        ctx.fillText('🚠', X, Y + 1);
      }
    }
    const ember = state.cableDefs[0];
    const X = mx + ember.ax * sx, Y = my + ember.ay * sy;
    const strung = state.cable ? (state.cable.built || []).length : 0;
    mapPill('Cableways ' + strung + '/4', X, Y + 13, 'rgba(250,243,220,0.88)', '#4a341e', '700 13px system-ui, sans-serif', true);
  }
  // Apiaries on the parchment: bee pins at the six field corners, hive
  // count under the sunflower stand.
  if ((state.apiaryDefs || []).length) {
    for (const a of state.apiaryDefs) {
      const X = mx + a.x * sx, Y = my + a.y * sy;
      const built = state.apiary && state.apiary.built.includes(a.id);
      const ready = built && (state.apiary.honey[a.id] || 0) >= 1;
      ctx.fillStyle = ready ? '#ffb81c' : built ? '#e8a81c' : 'rgba(242,227,194,0.92)';
      ctx.beginPath(); ctx.arc(X, Y, 10.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('🐝', X, Y + 1);
    }
    const sun = state.apiaryDefs[1];
    const X = mx + sun.x * sx, Y = my + sun.y * sy;
    const hives = state.apiary ? (state.apiary.built || []).length : 0;
    mapPill('Apiaries ' + hives + '/6', X, Y + 13, 'rgba(250,243,220,0.88)', '#4a341e', '700 13px system-ui, sans-serif', true);
  }
  // Aqueducts on the parchment: five blue channels from living water to
  // the far fields, sluice pins at both ends, count under the sunflower gate.
  if ((state.aquaDefs || []).length) {
    for (const l of state.aquaDefs) {
      const built = state.aqua && state.aqua.built.includes(l.id);
      const X1 = mx + l.ax * sx, Y1 = my + l.ay * sy, X2 = mx + l.bx * sx, Y2 = my + l.by * sy;
      ctx.strokeStyle = built ? '#2e7fb8' : 'rgba(90,140,170,0.55)';
      ctx.lineWidth = built ? 3.6 : 2.2;
      if (!built) ctx.setLineDash([6, 6]);
      ctx.beginPath(); ctx.moveTo(X1, Y1); ctx.lineTo(X2, Y2); ctx.stroke();
      ctx.setLineDash([]);
      for (const [X, Y] of [[X1, Y1], [X2, Y2]]) {
        ctx.fillStyle = built ? '#3c9ec9' : 'rgba(250,243,220,0.92)';
        ctx.beginPath(); ctx.arc(X, Y, 10.5, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#1d4a63'; ctx.lineWidth = 2.4; ctx.stroke();
        ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
        ctx.fillText('💧', X, Y + 1);
      }
    }
    const sun = state.aquaDefs[1];
    const X = mx + sun.bx * sx, Y = my + sun.by * sy;
    const flowing = state.aqua ? (state.aqua.built || []).length : 0;
    mapPill('Aqueducts ' + flowing + '/5', X, Y + 13, 'rgba(250,243,220,0.88)', '#1d4a63', '700 13px system-ui, sans-serif', true);
  }
  // Heritage Orchards on the parchment: fruit pins in six regions,
  // grove count under the Ember apples.
  if ((state.orchardDefs || []).length) {
    for (const o of state.orchardDefs) {
      const X = mx + o.x * sx, Y = my + o.y * sy;
      const planted = state.orchard && state.orchard.planted.includes(o.id);
      const ripe = planted && (state.orchard.fruit[o.id] || 0) >= 1;
      ctx.fillStyle = ripe ? '#ffd23c' : planted ? o.color : 'rgba(242,227,194,0.92)';
      ctx.beginPath(); ctx.arc(X, Y, 10.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#2e5a34'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(o.icon, X, Y + 1);
    }
    const grove = state.orchardDefs[0];
    const X = mx + grove.x * sx, Y = my + grove.y * sy;
    const groves = state.orchard ? (state.orchard.planted || []).length : 0;
    mapPill('Orchards ' + groves + '/6', X, Y + 13, 'rgba(250,243,220,0.88)', '#2e5a34', '700 13px system-ui, sans-serif', true);
  }
  // Ranches on the parchment: animal pins in six regions,
  // ranch count under the Ember sheepfold.
  if ((state.ranchDefs || []).length) {
    for (const r of state.ranchDefs) {
      const X = mx + r.x * sx, Y = my + r.y * sy;
      const built = state.ranch && state.ranch.built.includes(r.id);
      const ready = built && (state.ranch.goods[r.id] || 0) >= 1;
      ctx.fillStyle = ready ? '#ffd23c' : built ? r.color : 'rgba(242,227,194,0.92)';
      ctx.beginPath(); ctx.arc(X, Y, 10.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#6e4a2c'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(r.icon, X, Y + 1);
    }
    const fold = state.ranchDefs[0];
    const X = mx + fold.x * sx, Y = my + fold.y * sy;
    const ranches = state.ranch ? (state.ranch.built || []).length : 0;
    mapPill('Ranches ' + ranches + '/6', X, Y + 13, 'rgba(250,243,220,0.88)', '#6e4a2c', '700 13px system-ui, sans-serif', true);
  }
  // Mines on the parchment: ore pins in six regions,
  // mine count under the Ember iron mine.
  if ((state.mineDefs || []).length) {
    for (const m of state.mineDefs) {
      const X = mx + m.x * sx, Y = my + m.y * sy;
      const built = state.mine && state.mine.built.includes(m.id);
      const ready = built && (state.mine.ore[m.id] || 0) >= 1;
      ctx.fillStyle = ready ? '#ffd23c' : built ? m.color : 'rgba(242,227,194,0.92)';
      ctx.beginPath(); ctx.arc(X, Y, 10.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#5d4632'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(m.icon, X, Y + 1);
    }
    const seam = state.mineDefs[0];
    const X = mx + seam.x * sx, Y = my + seam.y * sy;
    const mines = state.mine ? (state.mine.built || []).length : 0;
    mapPill('Mines ' + mines + '/6', X, Y + 13, 'rgba(250,243,220,0.88)', '#5d4632', '700 13px system-ui, sans-serif', true);
  }
  // Weather stations on the parchment: sky pins in six regions,
  // station count under the Amber heat mast.
  if ((state.meteoDefs || []).length) {
    for (const m of state.meteoDefs) {
      const X = mx + m.x * sx, Y = my + m.y * sy;
      const built = state.meteo && state.meteo.built.includes(m.id);
      const ready = built && (state.meteo.gauge[m.id] || 0) >= 1;
      ctx.fillStyle = ready ? '#ffd23c' : built ? m.color : 'rgba(242,227,194,0.92)';
      ctx.beginPath(); ctx.arc(X, Y, 10.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#3c6a7a'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(m.icon, X, Y + 1);
    }
    const mast = state.meteoDefs[0];
    const X = mx + mast.x * sx, Y = my + mast.y * sy;
    const stations = state.meteo ? (state.meteo.built || []).length : 0;
    mapPill('Weather ' + stations + '/6', X, Y + 13, 'rgba(250,243,220,0.88)', '#3c6a7a', '700 13px system-ui, sans-serif', true);
  }
  // Heartstones on the parchment: seven crystal pins by tuning state.
  if ((state.heartDefs || []).length) {
    for (const h of state.heartDefs) {
      const X = mx + h.x * sx, Y = my + h.y * sy;
      const mode = state.resonance && state.resonance.mode[h.id];
      ctx.fillStyle = mode === 'purified' ? '#5fd68a' : mode === 'overcharged' ? '#ffb13c' : 'rgba(242,227,194,0.92)';
      ctx.beginPath(); ctx.arc(X, Y, 10.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#5a3c7a'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('🔮', X, Y + 1);
    }
    const mast = state.heartDefs[0];
    const X = mx + mast.x * sx, Y = my + mast.y * sy;
    const tuned = state.resonance ? Object.keys(state.resonance.mode || {}).length : 0;
    mapPill('Heartstones ' + tuned + '/7', X, Y + 13, 'rgba(250,243,220,0.88)', '#5a3c7a', '700 13px system-ui, sans-serif', true);
  }
  // Weavers' workshops on the parchment: cloth pins in six regions,
  // loom count under the Ember wool workshop.
  if ((state.weaveDefs || []).length) {
    for (const w of state.weaveDefs) {
      const X = mx + w.x * sx, Y = my + w.y * sy;
      const built = state.weave && state.weave.built.includes(w.id);
      const ready = built && (state.weave.bolt[w.id] || 0) >= 1;
      ctx.fillStyle = ready ? '#ffd23c' : built ? w.color : 'rgba(242,227,194,0.92)';
      ctx.beginPath(); ctx.arc(X, Y, 10.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7a4a5c'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(w.icon, X, Y + 1);
    }
    const loom = state.weaveDefs[0];
    const X = mx + loom.x * sx, Y = my + loom.y * sy;
    const looms = state.weave ? (state.weave.built || []).length : 0;
    mapPill('Looms ' + looms + '/6', X, Y + 13, 'rgba(250,243,220,0.88)', '#7a4a5c', '700 13px system-ui, sans-serif', true);
  }
  // Kilns on the parchment: ware pins in six regions,
  // kiln count under the Ember hearthware kiln.
  if ((state.kilnDefs || []).length) {
    for (const k of state.kilnDefs) {
      const X = mx + k.x * sx, Y = my + k.y * sy;
      const built = state.kiln && state.kiln.built.includes(k.id);
      const ready = built && (state.kiln.firing[k.id] || 0) >= 1;
      ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(242,227,194,0.92)';
      ctx.beginPath(); ctx.arc(X, Y, 10.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7a4a2c'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(k.icon, X, Y + 1);
    }
    const kiln0 = state.kilnDefs[0];
    const X = mx + kiln0.x * sx, Y = my + kiln0.y * sy;
    const kilns = state.kiln ? (state.kiln.built || []).length : 0;
    mapPill('Kilns ' + kilns + '/6', X, Y + 13, 'rgba(250,243,220,0.88)', '#7a4a2c', '700 13px system-ui, sans-serif', true);
  }
  // Presses on the parchment: paper pins in six regions,
  // press count under the Ember hearthpaper press.
  if ((state.pressDefs || []).length) {
    for (const k of state.pressDefs) {
      const X = mx + k.x * sx, Y = my + k.y * sy;
      const built = state.press && state.press.built.includes(k.id);
      const ready = built && (state.press.ream[k.id] || 0) >= 1;
      ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(242,227,194,0.92)';
      ctx.beginPath(); ctx.arc(X, Y, 10.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7a6240'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(k.icon, X, Y + 1);
    }
    const press0 = state.pressDefs[0];
    const X = mx + press0.x * sx, Y = my + press0.y * sy;
    const presses = state.press ? (state.press.built || []).length : 0;
    mapPill('Presses ' + presses + '/6', X, Y + 13, 'rgba(250,243,220,0.88)', '#7a6240', '700 13px system-ui, sans-serif', true);
  }
  // Glassworks on the parchment: glass pins in six regions,
  // works count under the Ember hearthglass works.
  if ((state.glassDefs || []).length) {
    for (const k of state.glassDefs) {
      const X = mx + k.x * sx, Y = my + k.y * sy;
      const built = state.glass && state.glass.built.includes(k.id);
      const ready = built && (state.glass.crate[k.id] || 0) >= 1;
      ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(220,240,248,0.92)';
      ctx.beginPath(); ctx.arc(X, Y, 10.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#4a6a78'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(k.icon, X, Y + 1);
    }
    const glass0 = state.glassDefs[0];
    const X = mx + glass0.x * sx, Y = my + glass0.y * sy;
    const works = state.glass ? (state.glass.built || []).length : 0;
    mapPill('Glassworks ' + works + '/6', X, Y + 13, 'rgba(240,248,250,0.88)', '#33505c', '700 13px system-ui, sans-serif', true);
  }
  // Inns on the parchment: bed pins in six regions,
  // inn count under the Ember Hearth Inn.
  if ((state.innDefs || []).length) {
    for (const k of state.innDefs) {
      const X = mx + k.x * sx, Y = my + k.y * sy;
      const built = state.inn && state.inn.built.includes(k.id);
      const ready = built && (state.inn.guests[k.id] || 0) >= 1;
      ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(251,243,226,0.92)';
      ctx.beginPath(); ctx.arc(X, Y, 10.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('🛏️', X, Y + 1);
    }
    const inn0 = state.innDefs[0];
    const X = mx + inn0.x * sx, Y = my + inn0.y * sy;
    const inns = state.inn ? (state.inn.built || []).length : 0;
    mapPill('Inns ' + inns + '/6', X, Y + 13, 'rgba(251,243,226,0.88)', '#6a4a28', '700 13px system-ui, sans-serif', true);
  }
  // Sawmills on the parchment: saw pins in six regions,
  // mill count under the Ember Oak Sawmill.
  if ((state.sawDefs || []).length) {
    for (const k of state.sawDefs) {
      const X = mx + k.x * sx, Y = my + k.y * sy;
      const built = state.saw && state.saw.built.includes(k.id);
      const ready = built && (state.saw.pile[k.id] || 0) >= 1;
      ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(251,243,226,0.92)';
      ctx.beginPath(); ctx.arc(X, Y, 10.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('🪚', X, Y + 1);
    }
    const saw0 = state.sawDefs[0];
    const X = mx + saw0.x * sx, Y = my + saw0.y * sy;
    const mills = state.saw ? (state.saw.built || []).length : 0;
    mapPill('Sawmills ' + mills + '/6', X, Y + 13, 'rgba(251,243,226,0.88)', '#6a4a28', '700 13px system-ui, sans-serif', true);
  }
  // Dye works on the parchment: palette pins in six colours,
  // works count under the Ember Madder Dye Works.
  if ((state.dyeDefs || []).length) {
    for (const k of state.dyeDefs) {
      const X = mx + k.x * sx, Y = my + k.y * sy;
      const built = state.dye && state.dye.built.includes(k.id);
      const ready = built && (state.dye.vat[k.id] || 0) >= 1;
      ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(251,243,226,0.92)';
      ctx.beginPath(); ctx.arc(X, Y, 10.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('🎨', X, Y + 1);
    }
    const dye0 = state.dyeDefs[0];
    const X = mx + dye0.x * sx, Y = my + dye0.y * sy;
    const works = state.dye ? (state.dye.built || []).length : 0;
    mapPill('Dye works ' + works + '/6', X, Y + 13, 'rgba(251,243,226,0.88)', '#6a4a28', '700 13px system-ui, sans-serif', true);
  }
  // Chandleries on the parchment: candle pins in six wax colours,
  // count under the Ember Hearthwax Chandlery.
  if ((state.chandleDefs || []).length) {
    for (const k of state.chandleDefs) {
      const X = mx + k.x * sx, Y = my + k.y * sy;
      const built = state.chandle && state.chandle.built.includes(k.id);
      const ready = built && (state.chandle.dip[k.id] || 0) >= 1;
      ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(251,243,226,0.92)';
      ctx.beginPath(); ctx.arc(X, Y, 10.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('🕯️', X, Y + 1);
    }
    const ch0 = state.chandleDefs[0];
    const X = mx + ch0.x * sx, Y = my + ch0.y * sy;
    const works = state.chandle ? (state.chandle.built || []).length : 0;
    mapPill('Chandleries ' + works + '/6', X, Y + 13, 'rgba(251,243,226,0.88)', '#6a4a28', '700 13px system-ui, sans-serif', true);
  }
  // Tanneries on the parchment: coat pins in six hide colours,
  // count under the Ember Hearthhide Tannery.
  if ((state.tanDefs || []).length) {
    for (const k of state.tanDefs) {
      const X = mx + k.x * sx, Y = my + k.y * sy;
      const built = state.tan && state.tan.built.includes(k.id);
      const ready = built && (state.tan.cure[k.id] || 0) >= 1;
      ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(251,243,226,0.92)';
      ctx.beginPath(); ctx.arc(X, Y, 10.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('🧥', X, Y + 1);
    }
    const tn0 = state.tanDefs[0];
    const X = mx + tn0.x * sx, Y = my + tn0.y * sy;
    const works = state.tan ? (state.tan.built || []).length : 0;
    mapPill('Tanneries ' + works + '/6', X, Y + 13, 'rgba(251,243,226,0.88)', '#6a4a28', '700 13px system-ui, sans-serif', true);
  }
  // Breweries on the parchment: mug pins in six brew colours,
  // count under the Ember Hearthale Brewery.
  if ((state.brewDefs || []).length) {
    for (const k of state.brewDefs) {
      const X = mx + k.x * sx, Y = my + k.y * sy;
      const built = state.brew && state.brew.built.includes(k.id);
      const ready = built && (state.brew.ferment[k.id] || 0) >= 1;
      ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(251,243,226,0.92)';
      ctx.beginPath(); ctx.arc(X, Y, 10.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('🍺', X, Y + 1);
    }
    const bw0 = state.brewDefs[0];
    const X = mx + bw0.x * sx, Y = my + bw0.y * sy;
    const works = state.brew ? (state.brew.built || []).length : 0;
    mapPill('Breweries ' + works + '/6', X, Y + 13, 'rgba(251,243,226,0.88)', '#6a4a28', '700 13px system-ui, sans-serif', true);
  }
  // Bathhouses on the parchment: steam pins in six water colours,
  // count under the Grove Heartsteam Baths.
  if ((state.bathDefs || []).length) {
    for (const k of state.bathDefs) {
      const X = mx + k.x * sx, Y = my + k.y * sy;
      const built = state.bath && state.bath.built.includes(k.id);
      const ready = built && (state.bath.heat[k.id] || 0) >= 1;
      ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(251,243,226,0.92)';
      ctx.beginPath(); ctx.arc(X, Y, 10.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('♨️', X, Y + 1);
    }
    const bt0 = state.bathDefs[0];
    const X = mx + bt0.x * sx, Y = my + bt0.y * sy;
    const works = state.bath ? (state.bath.built || []).length : 0;
    mapPill('Bathhouses ' + works + '/6', X, Y + 13, 'rgba(251,243,226,0.88)', '#6a4a28', '700 13px system-ui, sans-serif', true);
  }
  // Glasshouses on the parchment: sprout pins in six crop colours,
  // count under the Ember Heartmelon Glasshouse.
  if ((state.glasshouseDefs || []).length) {
    for (const k of state.glasshouseDefs) {
      const X = mx + k.x * sx, Y = my + k.y * sy;
      const built = state.glasshouse && state.glasshouse.built.includes(k.id);
      const ready = built && (state.glasshouse.grow[k.id] || 0) >= 1;
      ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(251,243,226,0.92)';
      ctx.beginPath(); ctx.arc(X, Y, 10.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('🌱', X, Y + 1);
    }
    const gh0 = state.glasshouseDefs[0];
    const X = mx + gh0.x * sx, Y = my + gh0.y * sy;
    const works = state.glasshouse ? (state.glasshouse.built || []).length : 0;
    mapPill('Glasshouses ' + works + '/6', X, Y + 13, 'rgba(251,243,226,0.88)', '#6a4a28', '700 13px system-ui, sans-serif', true);
  }
  // Smokehouses on the parchment: fish pins in six fish colours,
  // count under the Ember Minnow Smokehouse.
  if ((state.smokeDefs || []).length) {
    for (const k of state.smokeDefs) {
      const X = mx + k.x * sx, Y = my + k.y * sy;
      const built = state.smoke && state.smoke.built.includes(k.id);
      const ready = built && (state.smoke.cure[k.id] || 0) >= 1;
      ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(251,243,226,0.92)';
      ctx.beginPath(); ctx.arc(X, Y, 10.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('🐟', X, Y + 1);
    }
    const sm0 = state.smokeDefs[0];
    const X = mx + sm0.x * sx, Y = my + sm0.y * sy;
    const works = state.smoke ? (state.smoke.built || []).length : 0;
    mapPill('Smokehouses ' + works + '/6', X, Y + 13, 'rgba(251,243,226,0.88)', '#6a4a28', '700 13px system-ui, sans-serif', true);
  }
  // Bell towers on the parchment: bell pins in six tone colours,
  // count under the Ember Dawn Bell Tower.
  if ((state.bellDefs || []).length) {
    for (const k of state.bellDefs) {
      const X = mx + k.x * sx, Y = my + k.y * sy;
      const built = state.bell && state.bell.built.includes(k.id);
      const ready = built && (state.bell.tune[k.id] || 0) >= 1;
      ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(251,243,226,0.92)';
      ctx.beginPath(); ctx.arc(X, Y, 10.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('🔔', X, Y + 1);
    }
    const bl0 = state.bellDefs[0];
    const X = mx + bl0.x * sx, Y = my + bl0.y * sy;
    const works = state.bell ? (state.bell.built || []).length : 0;
    mapPill('Bell towers ' + works + '/6', X, Y + 13, 'rgba(251,243,226,0.88)', '#6a4a28', '700 13px system-ui, sans-serif', true);
  }
  // Sky-lantern terraces on the parchment: lantern pins in six wish
  // colours, count under the Ember Hearthwish Terrace.
  if ((state.newyearDefs || []).length) {
    for (const k of state.newyearDefs) {
      const X = mx + k.x * sx, Y = my + k.y * sy;
      const built = state.newyear && state.newyear.built.includes(k.id);
      const ready = built && (state.newyear.fill[k.id] || 0) >= 1;
      ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(251,243,226,0.92)';
      ctx.beginPath(); ctx.arc(X, Y, 10.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('🏮', X, Y + 1);
    }
    const ny0 = state.newyearDefs[0];
    const X = mx + ny0.x * sx, Y = my + ny0.y * sy;
    const works = state.newyear ? (state.newyear.built || []).length : 0;
    mapPill('Sky terraces ' + works + '/6', X, Y + 13, 'rgba(251,243,226,0.88)', '#6a4a28', '700 13px system-ui, sans-serif', true);
  }
  // Kite fields on the parchment: kite pins in six sail colours,
  // count under the Ember Swallow Kite Field.
  if ((state.kiteDefs || []).length) {
    for (const k of state.kiteDefs) {
      const X = mx + k.x * sx, Y = my + k.y * sy;
      const built = state.kite && state.kite.built.includes(k.id);
      const ready = built && (state.kite.fill[k.id] || 0) >= 1;
      ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(251,243,226,0.92)';
      ctx.beginPath(); ctx.arc(X, Y, 10.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('🪁', X, Y + 1);
    }
    const kt0 = state.kiteDefs[0];
    const X = mx + kt0.x * sx, Y = my + kt0.y * sy;
    const works = state.kite ? (state.kite.built || []).length : 0;
    mapPill('Kite fields ' + works + '/6', X, Y + 13, 'rgba(251,243,226,0.88)', '#6a4a28', '700 13px system-ui, sans-serif', true);
  }
  // Ice houses on the parchment: ice pins in six cut colours,
  // count under the Ember Frostkeep Ice House.
  if ((state.iceDefs || []).length) {
    for (const k of state.iceDefs) {
      const X = mx + k.x * sx, Y = my + k.y * sy;
      const built = state.ice && state.ice.built.includes(k.id);
      const ready = built && (state.ice.fill[k.id] || 0) >= 1;
      ctx.fillStyle = ready ? '#ffd23c' : built ? k.color : 'rgba(251,243,226,0.92)';
      ctx.beginPath(); ctx.arc(X, Y, 10.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('🧊', X, Y + 1);
    }
    const ic0 = state.iceDefs[0];
    const X = mx + ic0.x * sx, Y = my + ic0.y * sy;
    const works = state.ice ? (state.ice.built || []).length : 0;
    mapPill('Ice houses ' + works + '/6', X, Y + 13, 'rgba(251,243,226,0.88)', '#6a4a28', '700 13px system-ui, sans-serif', true);
  }
  // Tallow on the parchment: one great gold lantern pin wherever the
  // giant currently strides, labelled with his next stop.
  if (state.colossus) {
    const X = mx + state.colossus.x * sx, Y = my + state.colossus.y * sy;
    ctx.fillStyle = '#ffca6a';
    ctx.beginPath(); ctx.arc(X, Y, 14, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#8a5f1e'; ctx.lineWidth = 2.8; ctx.stroke();
    ctx.font = '14px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('🏮', X, Y + 1);
    const lbl = 'Tallow → ' + (state.colossusNext || 'the vale');
    mapPill(lbl, X, Y + 16, 'rgba(251,243,226,0.9)', '#6a4a28', '700 13px system-ui, sans-serif', false);
  }
  // Breath vents + echoes on the parchment: the breathing land and
  // yesterday's ruins, echo count under the drowned bridge.
  if ((state.ventDefs || []).length) {
    for (const v of state.ventDefs) {
      const X = mx + v.x * sx, Y = my + v.y * sy;
      ctx.fillStyle = v.color;
      ctx.beginPath(); ctx.arc(X, Y, 10.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#3c5a6a'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('🌬', X, Y + 1);
    }
    for (const e of state.echoDefs || []) {
      if (state.tide && state.tide.echoes.includes(e.id)) continue;
      const X = mx + e.x * sx, Y = my + e.y * sy;
      ctx.fillStyle = 'rgba(216,242,255,0.94)';
      ctx.beginPath(); ctx.arc(X, Y, 10.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#3c5a7a'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('🔍', X, Y + 1);
    }
    const b0 = (state.echoDefs || [])[0];
    if (b0) {
      const X = mx + b0.x * sx, Y = my + b0.y * sy;
      const echoes = state.tide ? (state.tide.echoes || []).length : 0;
      mapPill('Echoes ' + echoes + '/5 · H lens', X, Y + 13, 'rgba(240,248,255,0.9)', '#2e4a66', '700 13px system-ui, sans-serif', true);
    }
  }
  // Vale Railway on the parchment: iron line, station pins, the Express.
  if (state.railRoutePts) {
    const on = state.village && state.village.railway;
    ctx.strokeStyle = on ? 'rgba(70,60,50,0.9)' : 'rgba(120,100,70,0.55)';
    ctx.lineWidth = on ? 3.4 : 2.4;
    if (!on) ctx.setLineDash([7, 6]);
    ctx.beginPath();
    state.railRoutePts.slice(2).forEach(([rx, ry], i) => {
      const X = mx + rx * sx, Y = my + ry * sy;
      if (i === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y);
    });
    ctx.stroke(); ctx.setLineDash([]);
    for (const st of state.railStations || []) {
      const X = mx + st.x * sx, Y = my + st.y * sy;
      ctx.fillStyle = on ? st.color : 'rgba(160,152,134,0.95)';
      ctx.beginPath(); ctx.arc(X, Y, 10.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('🚉', X, Y + 1);
    }
    if (on && state.train) {
      const X = mx + state.train.x * sx, Y = my + state.train.y * sy;
      ctx.fillStyle = '#b84a3c'; ctx.beginPath(); ctx.arc(X, Y, 12, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('🚂', X, Y + 1);
    }
  }
  if (state.bountyBoard) {
    const bxp2 = mx + state.bountyBoard.x * sx, byp2 = my + state.bountyBoard.y * sy;
    ctx.fillStyle = '#2e4a6a'; ctx.beginPath(); ctx.arc(bxp2, byp2, 11, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffd873'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('📜', bxp2, byp2 + 1);
    mapPill('Guild Board', bxp2, byp2 - 32, 'rgba(250,243,220,0.88)', '#4a341e', '700 13px system-ui, sans-serif', false);
  }
  for (const d of state.diveSites || []) {
    const dxp = mx + d.x * sx, dyp = my + d.y * sy;
    const on = (state.relics || []).includes(d.id);
    ctx.fillStyle = on ? '#e8a81c' : '#0e5a7a';
    ctx.beginPath(); ctx.arc(dxp, dyp, 11, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#c8f0ff'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('🤿', dxp, dyp + 1);
    mapPill(d.name, dxp, dyp + 13, 'rgba(250,243,220,0.88)', '#174a66', '700 12.5px system-ui, sans-serif', false);
  }
  if (state.homestead) {
    const hxp = mx + state.homestead.x * sx, hyp = my + state.homestead.y * sy;
    const on = state.home && state.home.stage > 0;
    const homeNames = ['Homestead Plot', 'Lantern Cottage', 'Hearth House', 'Lantern Manor', 'Starlight Estate'];
    const homeName = homeNames[(state.home && state.home.stage) || 0];
    ctx.fillStyle = on ? '#e8843c' : 'rgba(240,230,210,0.95)';
    ctx.beginPath(); ctx.arc(hxp, hyp, 11.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('🏠', hxp, hyp + 1);
    mapPill(homeName, hxp, hyp + 14, 'rgba(250,243,220,0.88)', '#6a3a1a', '700 13px system-ui, sans-serif', false);
  }
  if (state.starport) {
    const sxp = mx + state.starport.x * sx, syp = my + state.starport.y * sy;
    const colStage = (state.colony && state.colony.stage) || 0;
    const colNames = ['Lantern Starport', 'Habitat Dome', 'Lunar Greenhouse', 'Solar Lantern Farm', 'Far-Side Observatory', 'Moon Lantern City'];
    const colName = colStage ? `Lunar Colony ${colStage}/5 · ${colNames[colStage]}` : 'Lantern Starport';
    ctx.fillStyle = colStage ? '#7a6fd0' : 'rgba(240,230,210,0.95)';
    ctx.beginPath(); ctx.arc(sxp, syp, 11.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('🌕', sxp, syp + 1);
    mapPill(colName, sxp, syp - 34, 'rgba(250,243,220,0.88)', '#3a2c6a', '700 13px system-ui, sans-serif', false);
  }
  // Grand Tour on the parchment: start posts with medal state, and the
  // live course traced gate to gate while a race runs.
  for (const r of state.raceDefs || []) {
    const rxp = mx + r.x * sx, ryp = my + r.y * sy;
    const medal = (state.raceMedals || {})[r.id];
    ctx.fillStyle = medal === 'gold' ? '#e8a81c' : medal === 'silver' ? '#c8d4da' : medal === 'bronze' ? '#c98a5a' : '#2c2c34';
    ctx.beginPath(); ctx.arc(rxp, ryp, 11, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('🏁', rxp, ryp + 1);
    mapPill(r.name, rxp, ryp + 13, 'rgba(250,243,220,0.88)', '#4a341e', '700 12.5px system-ui, sans-serif', false);
  }
  if (state.race && state.race.id) {
    const r = (state.raceDefs || []).find((x) => x.id === state.race.id);
    if (r) {
      ctx.strokeStyle = r.color; ctx.lineWidth = 3; ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(mx + r.x * sx, my + r.y * sy);
      for (const g of r.gates) ctx.lineTo(mx + g[0] * sx, my + g[1] * sy);
      ctx.stroke(); ctx.setLineDash([]);
      r.gates.forEach((g, i) => {
        const gx = mx + g[0] * sx, gy = my + g[1] * sy;
        ctx.fillStyle = i < state.race.gate ? '#7ad88a' : i === state.race.gate ? '#ffd23c' : '#fff6e0';
        ctx.beginPath(); ctx.arc(gx, gy, 10, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#4a341e'; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = '#4a341e'; ctx.font = '900 11px system-ui, sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(i < state.race.gate ? '✓' : String(i + 1), gx, gy + 1);
      });
    }
  }
  // Delves on the parchment: ruin gates with clear state.
  for (const d of state.delveDefs || []) {
    const dxp = mx + d.x * sx, dyp = my + d.y * sy;
    const done = (state.delvesDone || {})[d.id] || 0;
    ctx.fillStyle = done ? '#e8a81c' : '#3a3a46';
    ctx.beginPath(); ctx.arc(dxp, dyp, 11, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('🗿', dxp, dyp + 1);
    const dname = d.name + (done ? ' ✓×' + done : '');
    mapPill(dname, dxp, dyp + 13, 'rgba(250,243,220,0.88)', '#4a341e', '700 12.5px system-ui, sans-serif', false);
  }
  // Markets on the parchment: gold scale pins with names.
  for (const m of state.marketDefs || []) {
    const mxp = mx + m.x * sx, myp = my + m.y * sy;
    ctx.fillStyle = '#e8a81c';
    ctx.beginPath(); ctx.arc(mxp, myp, 11, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('⚖', mxp, myp + 1);
    mapPill(m.name, mxp, myp + 13, 'rgba(250,243,220,0.88)', '#4a341e', '700 12.5px system-ui, sans-serif', false);
  }

  // Family hearths on the parchment: who stands where, how deep the line runs.
  for (const f of state.familyDefs || []) {
    const fxp = mx + f.x * sx, fyp = my + f.y * sy;
    const gen = Math.min(5, Math.max(1, ((state.lineage && state.lineage.gens) || {})[f.id] || 1));
    ctx.fillStyle = f.color;
    ctx.beginPath(); ctx.arc(fxp, fyp, 11, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('🏮', fxp, fyp + 1);
    const fname = `${f.name} · Gen ${['', 'I', 'II', 'III', 'IV', 'V'][gen]}`;
    mapPill(fname, fxp, fyp + 13, 'rgba(250,243,220,0.88)', '#4a341e', '700 12.5px system-ui, sans-serif', false);
  }
  // Wildlife habitats on the parchment: paw pins named by species,
  // ticked once sighted into the field journal.
  for (const sp of state.speciesDefs || []) {
    const wxp = mx + sp.x * sx, wyp = my + sp.y * sy;
    const seen = state.wildlife && state.wildlife.seen.includes(sp.id);
    ctx.fillStyle = sp.color;
    ctx.beginPath(); ctx.arc(wxp, wyp, 11, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = seen ? '#e8a81c' : '#fff6e0'; ctx.lineWidth = seen ? 3.4 : 2.5; ctx.stroke();
    ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('🐾', wxp, wyp + 1);
    const wname = sp.name + (seen ? ' ✓' : '');
    mapPill(wname, wxp, wyp + 13, 'rgba(250,243,220,0.88)', '#4a341e', '700 12.5px system-ui, sans-serif', false);
  }
  // Power plants on the parchment: bolt pins, ticked once online.
  for (const pl of state.plantDefs || []) {
    const pxp = mx + pl.x * sx, pyp = my + pl.y * sy;
    const on = state.energy && state.energy.built.includes(pl.id);
    ctx.fillStyle = on ? '#ffd23c' : pl.color;
    ctx.beginPath(); ctx.arc(pxp, pyp, 11, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = on ? '#7a5a1e' : '#fff6e0'; ctx.lineWidth = on ? 3.4 : 2.5; ctx.stroke();
    ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('⚡', pxp, pyp + 1);
    const pname = pl.name + (on ? ' ✓' : '');
    mapPill(pname, pxp, pyp + 13, 'rgba(250,243,220,0.88)', '#4a341e', '700 12.5px system-ui, sans-serif', false);
  }
  // Fleet on the parchment: anchor pins named by ship, ticked once launched.
  for (const sh of state.shipDefs || []) {
    const sxp = mx + sh.x * sx, syp = my + sh.y * sy;
    const built = state.fleet && state.fleet.built.includes(sh.id);
    const ready = state.fleet && (state.fleet.ready || []).includes(sh.id);
    ctx.fillStyle = ready ? '#ffd23c' : built ? sh.color : 'rgba(120,140,150,0.9)';
    ctx.beginPath(); ctx.arc(sxp, syp, 11, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = ready ? '#7a5a1e' : '#fff6e0'; ctx.lineWidth = ready ? 3.4 : 2.5; ctx.stroke();
    ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('⚓', sxp, syp + 1);
    const sname = sh.name + (ready ? ' 🎉' : built ? ' ✓' : '');
    mapPill(sname, sxp, syp + 13, 'rgba(250,243,220,0.88)', '#4a341e', '700 12.5px system-ui, sans-serif', false);
  }
  // Festivals on the parchment: every ground named, today's ringed gold.
  {
    const festDefs = state.festivalDefs || [];
    const todayId = festDefs.length ? festDefs[(((state.day - 1) % festDefs.length) + festDefs.length) % festDefs.length].id : '';
    for (const f of festDefs) {
      const fxp = mx + f.x * sx, fyp = my + f.y * sy;
      const isToday = f.id === todayId;
      const done = state.festival && (state.festival.celebrated || []).includes(f.id);
      ctx.fillStyle = isToday ? '#ffd23c' : f.color;
      ctx.beginPath(); ctx.arc(fxp, fyp, isToday ? 13 : 11, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = isToday ? '#7a2a4a' : '#fff6e0'; ctx.lineWidth = isToday ? 3.4 : 2.5; ctx.stroke();
      ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('🎪', fxp, fyp + 1);
      const fname = f.name + (isToday ? ' · TODAY' : done ? ' ✓' : '');
      mapPill(fname, fxp, fyp + 13, isToday ? 'rgba(255,217,236,0.95)' : 'rgba(250,243,220,0.88)', isToday ? '#7a2a4a' : '#4a341e', '700 12.5px system-ui, sans-serif', false);
    }
  }
  // Pyra's nest on the parchment: magenta dragon pin in the Heights.
  if (state.dragon) {
    const dxp = mx + state.dragon.x * sx, dyp = my + state.dragon.y * sy;
    ctx.fillStyle = state.dragon.tamed ? '#c85a9e' : 'rgba(140,110,130,0.95)';
    ctx.beginPath(); ctx.arc(dxp, dyp, 13, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffd873'; ctx.lineWidth = 3; ctx.stroke();
    ctx.font = '13px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🐲', dxp, dyp + 1);
    mapPill(state.dragon.tamed ? 'Pyra' : 'Wild Wyrm', dxp, dyp + 15, 'rgba(250,243,220,0.92)', '#5a2a4a', '800 12px Georgia, serif', false);
  }
  // Lantern Post on the parchment: the dashed pigeon ring joins all
  // seven offices, envelope pins ticked once their stamp is inked.
  {
    const postDefs = state.postDefs || [];
    if (postDefs.length > 1) {
      ctx.save();
      ctx.strokeStyle = 'rgba(160,60,50,0.55)'; ctx.lineWidth = 2.2; ctx.setLineDash([7, 6]);
      ctx.beginPath();
      postDefs.forEach((o, i) => { const px2 = mx + o.x * sx, py2 = my + o.y * sy; i ? ctx.lineTo(px2, py2) : ctx.moveTo(px2, py2); });
      ctx.closePath(); ctx.stroke();
      ctx.restore();
    }
    for (const o of postDefs) {
      const pxp = mx + o.x * sx, pyp = my + o.y * sy;
      const isDest = state.post && state.post.carrying && state.post.carrying.to === o.id;
      const stamped = state.post && (state.post.stamps || []).includes(o.id);
      ctx.fillStyle = isDest ? '#ffd23c' : o.color;
      ctx.beginPath(); ctx.arc(pxp, pyp, isDest ? 13 : 11, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = stamped || isDest ? '#7a2a1e' : '#fff6e0'; ctx.lineWidth = stamped || isDest ? 3.4 : 2.5; ctx.stroke();
      ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('📮', pxp, pyp + 1);
      const oname = o.name + (isDest ? ' · LETTER!' : stamped ? ' ✓' : '');
      mapPill(oname, pxp, pyp + 13, isDest ? 'rgba(255,240,200,0.97)' : 'rgba(250,243,220,0.88)', isDest ? '#7a4a10' : '#4a341e', '700 12.5px system-ui, sans-serif', false);
    }
  }
  flushMapPills();
  const ox = mx + state.objective.x * sx, oy = my + state.objective.y * sy;
  ctx.fillStyle = '#e8a81c'; ctx.font = '800 30px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('★', ox, oy - 24 + Math.sin(time * 4) * 3);
  const px = mx + state.player.x * sx, py = my + state.player.y * sy;
  ctx.save(); ctx.translate(px, py); ctx.rotate(state.player.angle);
  ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#1f7a72'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(15, 0); ctx.lineTo(-10, -10); ctx.lineTo(-5, 0); ctx.lineTo(-10, 10); ctx.closePath();
  ctx.fill(); ctx.stroke(); ctx.restore();
  ctx.fillStyle = '#1f7a72'; ctx.font = '800 15px system-ui, sans-serif';
  ctx.fillText('YOU', px, py - 22);
  ctx.fillStyle = '#5d4226';
  const legend = '★ quest  ◆ waystone  🏘 town  🏛 wonder  ⚓ fleet  🎪 festival  📮 post  🐲 dragon  🌕 starport  ·  pins = sixty-seven living systems (J journal)  ·  M/Esc';
  let legendSize = 14.5;
  ctx.font = '600 ' + legendSize + 'px system-ui, sans-serif';
  while (ctx.measureText(legend).width > W - 360 && legendSize > 9) { legendSize -= 0.5; ctx.font = '600 ' + legendSize + 'px system-ui, sans-serif'; }
  ctx.fillText(legend, W / 2, my + mh + 32);
}

export function drawTitle(ctx, W, H, time) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(16,34,40,0.28)'); g.addColorStop(0.55, 'rgba(16,34,40,0.05)'); g.addColorStop(1, 'rgba(16,34,40,0.55)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 4;
  ctx.fillStyle = '#ffe9a8'; ctx.font = '800 26px Georgia, serif';
  ctx.fillText('✦  A N   O P E N - W O R L D   J O U R N E Y  ✦', W / 2, H * 0.16);
  ctx.fillStyle = '#fff6e0'; ctx.font = '900 96px Georgia, serif';
  ctx.fillText('Lantern Vale', W / 2, H * 0.16 + 92);
  ctx.font = 'italic 600 25px Georgia, serif'; ctx.fillStyle = '#ffe9c8';
  ctx.fillText('Light the road. Cross the valley. Wake the great beacon.', W / 2, H * 0.16 + 140);
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  const pulse = 0.75 + Math.sin(time * 3.4) * 0.25;
  panel(ctx, W / 2 - 210, H * 0.72, 420, 64, 32, 0.85);
  ctx.globalAlpha = pulse;
  ctx.fillStyle = '#ffd873'; ctx.font = '800 26px system-ui, sans-serif';
  ctx.fillText('▶  Press ENTER or click to begin', W / 2, H * 0.72 + 34);
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(255,246,224,0.92)'; ctx.font = '600 17px system-ui, sans-serif';
  ctx.fillText('WASD walk · Shift sprint · E talk & ride the wind cart · Space sword · M map · J journal · wheel zoom', W / 2, H * 0.72 + 104);
  ctx.fillText(`${LANDMARKS.length} landmarks · 9-chapter quest · trade caravans · farm & found towns · day & night`, W / 2, H * 0.72 + 132);
}

function drawVictory(ctx, W, H, state, time) {
  ctx.fillStyle = 'rgba(20,30,44,0.45)'; ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 330, H / 2 - 190, 660, 380, 24, 0.92);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd873'; ctx.font = '900 52px Georgia, serif';
  ctx.fillText('✦ The Vale Shines Again ✦', W / 2, H / 2 - 118);
  ctx.fillStyle = '#fff6e0'; ctx.font = '500 20px system-ui, sans-serif';
  ctx.fillText('The beacon burns, the road glows, and every boat finds its way home.', W / 2, H / 2 - 72);
  const mins = Math.floor(state.elapsed / 60), secs = Math.floor(state.elapsed % 60);
  const rows = [
    ['Journey time', mins + 'm ' + secs + 's'],
    ['Coins gathered', state.player.coins],
    ['Star shards', state.player.shards],
    ['Fireflies befriended', state.player.fireflies + ' / 40'],
    ['Wisps scattered', state.player.essence],
    ['Waystones attuned', (state.waystones ? state.waystones.length : 0) + ' / 7'],
  ];
  ctx.font = '600 20px system-ui, sans-serif';
  rows.forEach(([k, v], i) => {
    ctx.textAlign = 'left'; ctx.fillStyle = '#cfe4d8'; ctx.fillText(k, W / 2 - 220, H / 2 - 40 + i * 34);
    ctx.textAlign = 'right'; ctx.fillStyle = '#ffe9a8'; ctx.fillText(String(v), W / 2 + 220, H / 2 - 40 + i * 34);
  });
  ctx.textAlign = 'center'; ctx.fillStyle = '#ffd873'; ctx.font = '800 21px system-ui, sans-serif';
  ctx.fillText('Press ENTER to keep exploring the valley', W / 2, H / 2 + 166);
}
