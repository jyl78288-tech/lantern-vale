# Lantern Vale — relight a dark valley, then raise it from hearth fires to a moon colony

**One lantern, one valley, one civilization:** every road you light, beast
you fell and coin you earn feeds the same living vale — villages grow into
towns, towns into a railway-and-fleet economy, and the rocket you launch
ends with lanterns burning on the Moon. 7 regions · 11 landmarks ·
9-chapter quest · cart, boat, balloon, horse, dragon & railway ·
world boss, dungeons, guild bounties · seasons, weather, festivals ·
7 Heartstones you purify or overcharge to rewrite each region, twin
Ember/Wisp forms on G, 28 glimmer POIs chaining the Golden Forty.
The land itself breathes on a 90-second tide, a Yesterday Lens (H)
shows a century ago whole, and combat rides the vale's heartbeat.

An original open-world browser game: a flat, storybook MMO-style valley you
cross region by region. You are a lantern-bearer relighting a valley that
went dark — seven named regions, eleven landmarks, roads between them all,
and a nine-chapter quest chain that takes you across the whole map.

## The world

- **7 regions** with entry banners and names lettered on the parchment map:
  Ember Vale, Pinewood, Starfall Heights, Crystal Deep, World Tree Grove,
  Mist Harbor, Amber Steppe.
- **11 landmarks**: Ember Village, Windmill Hill, Pine Shrine, River Bridge,
  the World Tree, Lantern Tower, Star Observatory, Crystal Cave, Mist
  Harbor, Singing Falls, Sun Stone Circle.
- **Physical logic holds everywhere**: houses stand ashore, feet never walk
  on water, board the boat at the dock to sail the lake and river mouth,
  NPCs and sheep keep to land. One shared water geometry drives terrain,
  collision and every scattered prop; an audit script proves every landmark
  is reachable on foot and nothing stands in the water.

## Systems

- **Quests**: 9-chapter main chain (one task per place, chapter cards) plus
  a side quest in every region hub, from 11 named NPCs who wander by day
  and gather under the village lanterns at night. The Lantern Journal (`J`)
  lists the whole journey and every neighbour's errand on one page.
- **Lantern Highways**: civilization paves its own roads. All seven dirt
  roads — Lantern Tower, Mist Harbor, Shrinewood, Observatory, World Tree
  Climb, Falls Path, Amber Steppe — carry a road-warden milestone (🛣 on
  both maps, gold once paved). Lay golden stone with coins plus the timber
  and iron you gathered and the road itself changes: stone paving with
  lantern posts every few hundred paces, feet, hooves and the wind cart
  18% faster on it, its caravan 35% faster and paying half again the trade
  tax in tolls. Pave all seven and the whole vale is one lantern-lit
  network, tracked in the Vale Ledger.
- **Pyra the Dragon**: a wild wyrm nests above Starfall Heights (🐲 pin
  on both maps, magenta row in the Vale Ledger). Offer her 5 essence and
  she is yours: ride her over land, lake and sky isles alike at 780 —
  faster than the balloon, bond deepening with every flight — and press
  Space to breathe a cone of fire that fells beasts, elites and worse.
  She waits where you land her; the vale shrinks beneath her wings.
- **Tallow, the Walking Lantern**: the far giant is alive — a stone
  colossus with a burning lantern for a head strides a twelve-stop
  circuit through all seven regions, wading the lake shallows with
  the water at his knees. Glowing footprints bloom behind him, ember
  shards shake loose from his shoulders (+1 essence, +8 coins) for
  whoever walks his trail, and no beast stands within his shadow.
  Press `E` at his foot to climb to the shoulder deck and ride him
  over land and lake alike (he strides faster for his rider);
  `Space` rings the great bell in his hand — morale +2, beasts
  scatter — and `E` climbs down wherever the shore comes back.
  Gold lantern pin on both maps, labelled with his next stop.
- **Living Camera**: the frame breathes with speed — it pushes in
  close when you stand and talk so the hero (drawn large, gold-ringed)
  fills the shot, eases out at a sprint, and opens wide on horse,
  boat, rail, cableway, balloon and dragon while wind streaks rake
  the frame edges and look-ahead grows with velocity. Wheel zoom
  still rides on top.
- **The Lantern Thread**: the golden route to your quest, readable
  at a glance. Shafted gold arrows with a dark casing drift along
  the curve toward the objective — turned along its true tangent so
  direction cannot flip in the eye, laid at a constant rhythm from
  your feet however far the quest lies (tightening for a short hop),
  painted over roofs and crop rows but under the name labels, with
  the objective star ringed above its pillar of light. The minimap
  dash wears the same casing. `R` hides the thread.
- **Quiet Labels**: sixty living systems, one readable meadow. Name
  pills earn their ink by distance — survey plots speak only when you
  are near enough to build, working places fade past a meadow, and
  anything READY keeps its voice across the whole vale, so the hero,
  the road and the next landmark always read first. **One Label, One
  Place**: eight voices a frame, no more — a pill that would land on
  a label already speaking, or under the HUD towers, quest banner,
  minimap or control bar where it could never be read, stays silent
  instead of whispering through, so a crowded hub reads as a place,
  not a pile of stickers, at any size. **Judge Frame**: a pill is
  judged by its whole rectangle, not its centre — a wide label whose
  shoulder would slide under the left tower or off the frame edge
  stays silent rather than showing half a name, and the quest
  banner's big distance readout owns its right end outright, the
  objective line shrinking to fit what remains instead of blurring
  under the metres. The minimap runs the same
  budget: each pin claims its 17px of circle or yields, landmarks
  and waystones first, at a tighter local view. **Atlas
  cartography**: the big map (`M`) still shows every pin in the vale,
  but its labels claim their ground like a printed atlas — landmarks
  and towns first, named places next, system counts last, region
  names and the YOU/quest marks reserved — trying below the pin,
  above it, then shouldered aside, and staying silent where no clean
  parchment remains (the journal still lists all sixty). **Survey
  stakes, not billboards**: the eighteen unbuilt-plot signs obey the
  same discipline — far off each is only a small round icon disc
  fading with distance, its name board (fitted to its words, never a
  244px slab) opens only within building reach, and a sign that would
  touch a HUD dead zone, the frame edge or a neighbour stays silent,
  the dashed yard and the pill overhead still marking the plot.
  **True Rectangles**: every pill passes its own true centre and
  claims the exact screen rectangle of its measured words (not a
  fixed centre distance two long labels could overlap inside, and
  not the transform origin absolute-coordinate systems used to
  claim by mistake), a label below a third strength stays silent
  instead of ghosting over its neighbours, READY may outrank the
  budget but never draws through a working place's pill, and name
  pills, plot stakes, village building boards, NPC name plates and
  boss names all claim against each other — readable or absent,
  never half-legible. **Labels on Top**: claiming a rectangle only
  stops pills overlapping each other; painted inline in the y-sorted
  world, a pill could still be truncated by a roof, crop row or
  caravan drawn after it (the cover once read "antern Tower" and
  "Watchtower plo"). Every label that earns its ink now queues and
  repaints once after the sorted world, with the hero beacon and
  before the HUD, near-solid so its inline copy never ghosts
  through — and the founder's boards that bypassed the discipline
  entirely (watchtower, wonder, outpost, homestead, starport,
  railway, station) claim their true centre and both lines the
  same way, census boards included.
- **Breathing HUD**: the left-hand tower — civilization, meal, Vale
  Ledger — is fully present while you stand, talk or read, softens as
  you walk, and slides away to a ghost at a sprint or on any mount, so
  speed always owns the frame. The ledger itself now shows the five
  hottest living systems first (READY never hides below the fold); the
  journal (`J`) still lists all sixty. Hearts, quest, compass and
  minimap never fade.
- **Travel**: walk/sprint with stamina, sail-wheeled wind cart (fast on
  roads), sailable boat, sky balloon over land and water, Ember the galloping steed (bond grows with every gallop, faster as it deepens), discovered flight points (`T`) between landmarks,
  golden route trail, a compact gold edge disc (direction arrow + metres,
  pinned to the true frame edge; the quest banner owns the objective words),
  a big circular minimap centred on you (quest star rim-pinned when far),
  a top compass strip with cardinal letters, landmark dots and the quest
  star at its true bearing, big-type quest distance, coloured light
  pillars over every landmark pulling you across the horizon, and a
  full parchment map (`M`). The **Vale Ledger** card keeps every living
  system — guild, homestead, lunar colony, lineages, power grid, fleet,
  today's festival, the Lantern Post — on one compact panel, one progress row each, so the
  world itself stays in view.
- **Progression**: XP and levels (level-up heals, every third level adds a
  heart), coins, star shards, essence, 40 fireflies to befriend — at ten,
  one becomes your companion and follows you. Six treasure chests hide by
  the landmarks; achievements reward first fish, elite kills, all chests,
  all flight points.
- **Waystones**: seven standing stones, one per region, each burning in
  its region's colour once attuned (heal + XP; grey diamond on the maps
  until lit). Attune all seven to wake the old road-network.
- **Combat**: monster packs in every region (thorn boars, moss wolves, frost
  yetis, crystal golems, root stalkers, mist crabs, dust jackals) with HP
  bars, telegraphed skills and loot drops; night wisps chase your lantern;
  three crowned elite rares and a world boss, Umbra the Night King, who
  wakes under the World Tree after dark
  (Pinewood Warden, Crystal Tyrant, Harbor Dread) patrol with health bars
  and danger rings, telegraph a collapsing red ring before they charge —
  sidestep it or roll through it (`F`, stamina + i-frames; a perfect
  dodge keeps your combo and pays XP) — respawn, and pay out coins and
  essence. Chained sword
  hits build a combo meter: every fifth hit pays bonus coins, taking a
  hit breaks the chain.
- **Fishing**: cast at any shore or from the boat, timing-bar hook, species
  by region, rain widens the bite window; rare golden fish pay fivefold.
- **Living valley**: 4-minute day/night cycle with stars, moon and beacon
  beams; weather rolls in — rain in the lowlands, snow in Starfall
  Heights; sheep, birds, petals, cloud shadows, fireworks at the festival.
  One sun rules every shadow: dawn shadows lean west, noon shadows pool
  short, golden-hour shadows stretch long east — depth you can read.
- **Four seasons**: one per day, the whole vale turns — spring blossom
  petals and pink crowns, summer gold and drifting pollen, autumn fire in
  the trees and falling leaves, winter snow over ground, roofs of pine and
  buried flowers. A big season banner and the clock chip always name the
  season, and each bends a living system: spring crops grow 50% faster,
  summer widens the fishing bite and pays +25% trade, autumn harvests
  yield +2 wheat stock, winter crops crawl but starfall craters drop +1
  star-metal. Live through all four for the Four Seasons achievement —
  generations grow up through the turning year.
- **Gathering**: twelve painted resource nodes across the regions — wheat
  fields, timber piles, iron veins, crystal clusters, star meteors (coloured
  dots on the minimap, dim while regrowing). Each feeds the village stockpile
  (wheat/timber/iron/crystal/star in the civilization HUD), and stockpiled
  materials pay part of a building's coin cost: wheat for the bakery, iron
  for the smithy, timber for the school and balloon works, crystal for the
  annex, star-metal for the rocket — gathering across the vale literally
  builds the village cheaper.
- **Civilization**: gather coins and essence across the vale and build Ember
  Village up through six eras — bakery (economy), smithy (technology),
  school (generations), balloon works (flight), observatory annex (stars),
  and finally a star rocket. Population grows with every building and you
  can see it: villagers (children once the school stands) walk between the
  plaza, stalls and new halls, trade income scales with buildings and
  population, and a civilization HUD panel tracks era, pop, generation,
  stockpile, research and launches. The village lives between buildings too:
  fed by the bakery and schooled by the Vale School, population grows toward
  what its buildings can house and every +20 souls a new generation takes up
  the lanterns (fireworks over the plaza); school and observatory annex turn
  quiet days into research, every 10 points a breakthrough worth essence.
- **Settlements**: civilization spreads. Three town plots wait in the far
  regions — Pinewood Camp, Harbor Town, Steppe Town (tent pins on the minimap
  and parchment map). Found one with coins plus the stock you gathered there
  (timber, iron, wheat) and settlers move in: painted houses, a market stall,
  lanterns, a campfire you can rest at to heal, five townsfolk living their
  day, population added to the vale and market-tax income on top of village
  trade. Found all three and the vale is a network of towns, not one village.
  The rocket is no statue: press E at the pad for a 5-second countdown,
  liftoff with flame and smoke, orbit among the stars (+essence samples),
  then a parachute touchdown — launch again any time.
- **Farming**: six tilled fields across the vale — Ember wheat and
  Windmill sunflowers from the start, a berry patch, pumpkin patch and
  steppe wheatfield that wake when their towns are founded, and a
  star-herb garden behind the observatory annex. Crops grow through
  visible stages in fenced furrows (rain hurries them, a bakery's hands
  help), a ripe field glows gold with a READY sign and a crop pin on both
  maps, and one `E` harvests it for coins, wheat stock, hearts or essence
  and replants it. Leave a ripe field standing in a fed village and the
  villagers bring it in themselves at half yield — gathering built the
  village, farming keeps it fed, generation after generation.
- **Adventurer Guild**: a roofed bounty board on the Ember Village plaza
  posts rotating contracts over eight living systems — cull vale beasts,
  fish, gather resource nodes, harvest fields, trade with caravans,
  befriend fireflies, earn coins, hold the Night Watch. Take one contract
  at a time, watch its live progress in the guild HUD chip, and claim the
  purse at the board (it glows gold when ready; scroll pins mark it on both
  maps). Every sealed contract climbs the F→S rank ladder and higher rank
  pays a richer purse; each full rotation of eight contracts raises the
  stakes — the open world always has one more reason to ride out.
- **Starfall Night**: every dusk the sky falls — meteor streaks cross the
  night and three craters crash down in far regions, burning with star-metal
  until dawn (light pillars in the world, ☄ pins rim-pinned on the minimap
  and plotted on the parchment map, a HUD event chip counting 0/3 with the
  nearest crater's distance in metres). Race the night by cart, boat or
  balloon and gather each crater for star-metal stock, essence and a shard;
  sweep all three before dawn for coins and a village research leap — the
  heavens literally supply the rocket programme. Miss dawn and the craters
  cool and fade; they fall again tomorrow night.
- **Sky Isles**: five lantern isles drift above the vale — Dawn, Pine Sky,
  Crystal, Harbor and Sun Isle — grass caps and rock roots bobbing over
  their own drifting shadows, waterfalls dissolving into mist. They are
  reachable only by balloon: fly up and press `E` to light each isle's sky
  lantern (coins, XP, village research; lit isles throw a coloured beam to
  the land below and turn gold on both maps). Lit isles regrow sky crystals
  you gather from the basket for crystal stock and essence. Light all five
  and the sky-road burns over the whole valley (+150 coins, star-metal for
  the rocket). The sky is a place, not just a shortcut.
- **Great Works**: four civilization wonders wait as scaffolded plots in
  the far regions — the Hanging Gardens over the Amber Steppe, the Grand
  Library in Pinewood, the Harbor Lighthouse over the lake, and the Crystal
  Spire in Crystal Deep (🏛 pins on both maps, hollow until raised). Raise
  one with coins, essence and the stock you gathered there and it bends a
  living system: gardens hurry every crop and cradle, the library doubles
  the scholars' research, the lighthouse taxes every sail (+6 trade), the
  spire sharpens every lesson (+25% XP, double breakthrough essence). Each
  throws a coloured shaft over the skyline and adds souls to the vale;
  raise all four and the vale is a wonder of the world.
- **Crafting — forge & hearth**: the stockpile becomes personal power.
  Beside the Lantern Smithy, the forge (⚒ pin on both maps) raises your
  lantern blade through three tiers — Iron, Crystal, Starforged — paid in
  coins plus the iron, crystal and star-metal you gathered; sword damage,
  swing-arc colour and lantern glow all grow with the tier, and the weapon
  rack lights each blade as you forge it. Beside the Ember Bakery, the
  hearth (🍳 pin) cooks three meals from farm and regional stock — Ember
  Stew (+15% speed), Crystal Berry Tart (+50% XP), Starfire Roast (+1 sword
  damage, full hearts) — chosen with `Q`, cooked with `E`, each a timed
  buff with a HUD chip counting it down. Gear and meal ride in the HUD,
  journal and autosave; gathering built the village, crafting arms and
  feeds the lantern-bearer.
- **Ember Watch — village defense**: civilization is defended, not just
  built. Raise four lantern watchtowers on the village corners with coins
  plus the timber and iron you gathered (🏰 pins on both maps, scaffolded
  plots until raised, +6 pop), then ring the plaza watch bell (🔔) to call
  the Night Watch: three waves of vale beasts march down the four roads on
  the village hearthfire (♥10, big-type health ring in the plaza), red
  pulsing dots on the minimap. Towers loose lantern bolts on their own at
  any beast in range; you hold the plaza with blade, roll and meals. Win
  and the vale pays coins, essence, research and settlers, scaling every
  night you hold; let the hearthfire fall and the beasts scatter at dawn.
- **Technology tree** (`C`): research is a currency, not just a counter.
  The Vale School, sky isles, starfall sweeps and Night Watch earn research
  points (lifetime science still pays breakthrough essence every 10), and
  you spend them down four branches — Sustenance (Agriculture → Irrigation:
  faster crops, richer harvests), Craft (Metallurgy → Steel Lanterns:
  +1 stock per node, watchtower bolts hit for 2 at longer range), Roads &
  Sky (Cartography → Sky Trade: faster wind cart, doubled caravan tax,
  faster balloon), Stars (Astronomy → Rocketry: bonus research from the
  sky, +4 essence per orbit). Eight techs, big readable cards — green
  researched, gold affordable, grey locked — stone age to rocketry, in the
  HUD, journal and autosave.
- **Vale Railway**: civilization lays iron. A dashed survey line runs
  Steppe Town → Ember Village → Windmill Hill → World Tree → Mist Harbor,
  over a trestle bridge south of the River Bridge. Raise it at the Ember
  station plot with coins plus the timber and iron you gathered (+12 pop)
  and the Lantern Express runs the line forever — painted locomotive and
  three cars, steam, headlamp after dark, seven-second stops at five
  canopied stations (🚉/🚂 pins and the iron line on both maps), station
  tax into the village fund at every call, scaled by founded towns. Board
  at any platform and ride region to region faster than any cart; alight
  with `E` at any stop. The audit proves every station dry and the line
  wet only on its trestle span.
- **Trade caravans**: two painted market wagons roll the roads between Ember
  Village, Mist Harbor and Lantern Tower, pausing to trade at each end (gold
  🛒 dots on minimap and parchment map). One `E` press takes the deal you
  need — cheap ember-bread when hurt, sell surplus essence for 30 coins, or
  buy essence for 60 when the building fund is coin-rich — and once the
  bakery stands, every caravan arrival pays the village a trade tax.
- **Sunken Lantern City — diving**: land, water and sky were not enough.
  Six dive buoys (🤿 pins on both maps) mark the drowned first village under
  lake and river — Sunken Gate, Pearl Reef, Drowned Bell, Falls Plunge,
  Bridge Deep and the Harbor Wreck. Sail or walk to a buoy, press `E` and go
  under: swim the pillar-and-dome ruins on 30 seconds of air (big air bar,
  teal depth wash, caustic light, fish shadows, your lantern glowing in the
  deep), raise each site's relic for coins, essence, stockpile stock and
  research, then surface with `E` — or gasp back up a heart poorer when the
  air runs out. Raised sites regrow pearl beds (🦪, 90s) worth coins and
  essence forever; all six relics make you Keeper of the Sunken City.
- **Hero talents** (`P`): every level past the first earns a talent point
  to spend down three paths of three tiers — Blade (sword damage, combo,
  perfect dodge), Lantern (hearts, XP, essence drops), Wayfarer (foot
  speed, coin loot, gathered stock). The village researches technology;
  the lantern-bearer grows into a hero. Unspent points glow on the HUD.
- **Lantern Homestead**: the bearer finally has an address. A meadow plot
  south-east of Ember Village (🏠 pins on both maps, hollow until built)
  grows through four stages paid in coins, essence and gathered stock —
  Lantern Cottage, Hearth House, Lantern Manor, Starlight Estate. Resting
  at home heals and leaves you Rested (+12% XP, +8% foot speed, longer at
  every stage, HUD chip counting it down); the garden feeds wheat (then
  crystal, then research) into the village stockpile; the manor's trophy
  banner displays your relics, sky lanterns and achievements; tenants pay
  rent into the trade cycle and every stage houses more souls. At the top
  a star spire beams over the vale — civilization, but personal.
- **Vale Grand Tour**: land, water and sky become sport. Three time-trial
  circuits wait at chequered banner posts (🏁 pins on both maps) — the
  Ember Road Grand Tour (8 gates by wind cart or Ember the steed, village
  to windmill, tower, observatory, cave, harbor, World Tree, bridge and
  home), the Lantern Sky Circuit (8 floating gates by balloon, clear
  across the vale and back) and the Upstream River Run (10 gates by
  sailboat, lake to river to the Singing Falls). Sequential numbered
  gates with a gold light pillar on the next banner, a live race clock
  against gold/silver/bronze pars, fast travel locked while the clock
  runs (`X` abandons), coin and essence purses by medal, best times and
  medals kept forever — gold on all three makes you Champion of Land,
  Water and Sky.
- **Lantern Starport & Lunar Colony**: the rocket was not the end. A
  starport plot in snowy Starfall Heights (🌕 pins on both maps) founds a
  colony on the moon — each module rides a Star Rocket launch (launch #1–5)
  and is funded with coins, essence and gathered stock: Habitat Dome,
  Lunar Greenhouse, Solar Lantern Farm, Far-Side Observatory, and at last
  the Moon Lantern City. Domes, glass greenhouse, solar wings, a sweeping
  tracking dish and white-suited colonists grow on the apron, and the moon
  overhead gains a lit lantern for every module landed. The colony pays
  the vale back — supply drops every minute (coins, moon wheat, research,
  essence), colonists swelling the population cap, lunar exports in the
  trade cycle. Stone age to a second home among the stars.
- **Delves of the Vale**: three ruin gates where the old valley sleeps
  (🗿 pins on both maps) — the Rootbound Crypt in Pinewood, the
  Frostfall Barrow under Starfall Heights, the Amber Sun Tomb on the
  steppe. Ring a gate with `E` and the dark answers in three waves of
  the region's own beasts (HP bars, telegraphed skills, loot and all)
  inside a dashed arena ring; clear the third wave and the ruin pays
  coins, essence, stockpile and research, its braziers burning gold
  forever after. Every clear makes the next delve meaner, and walking
  900 paces away abandons the dark to its treasure.
- **Vale Exchange — regional markets**: the vale has an economy. Six
  market stalls (⚖ pins on both maps), one per region, each sell their
  home good cheap and crave another dear — Ember grain, Pinewood timber,
  Heights iron, Crystal Deep crystal, Harbor fish, Amber Steppe grain.
  Prices drift daily and bend with the seasons (winter grain is dear,
  summer fish is cheap). `Q` cycles the five goods at a stall, `E` buys
  a wagon-load or sells your whole load of the selected good; buying
  points the golden road at the market that pays most for it, and the
  cargo card tracks your load, its best sale and lifetime trade profit.
  Your wagon grows with the civilization you built (+4 per founded town,
  +8 for the railway), every sale feeds a cut into the village
  stockpile, and 300c of lifetime profit makes you Merchant Prince of
  the Vale. Haul by cart, boat, balloon, horse or the Lantern Express —
  buy where a good is born, sell where it is wanted.
- **Generations of the Vale — the Lantern Lineages**: population is people.
  Six named families keep a hearth in six regions (🏮 pins on both maps) —
  Ember bakers, Pinewood rangers, Heights miners, Crystal cutters, Harbor
  sailors, Amber herders — each standing at Generation I under a string of
  five lanterns. Fund the next generation's schooling and apprenticeship at
  the hearth (the Vale School makes it cheaper) and a named heir takes up
  the trade: another lantern lit, another figure at the fire, more souls in
  the census, the retiring elder's wisdom paid as research. Every 45
  seconds the grown generations pay a dividend back — wheat, timber, iron,
  crystal or harbor coin — Harbor sailors widen your cargo wagon, a child
  is born to some family every day, and five generations deep in all six
  lines makes you Ancestor of the Vale. Stone age to star age is inherited.
- **Wildlife of the Vale — the field journal**: the valley is inhabited
  by more than monsters. Eight species keep a habitat in eight corners of
  the world (🐾 paw pins on both maps, gold-ringed once sighted) — Vale
  Deer grazing the Ember meadow, Pine Foxes in Pinewood, Starfall Goats
  on the snow, glowing Crystal Moths in the Deep, Root Owls circling the
  Grove, Harbor Frogs hopping the shore, Amber Pronghorns running the
  steppe and Star Eagles soaring over the heights, twenty-nine animals in
  all. Ground beasts graze and wander their home ground and bolt from
  your lantern if you blunder close (never into water, never far from
  home); winged things ride their own circles overhead. First sight of
  each species is inked into the field journal in the Lantern Journal
  header (+8 XP a species); sight all eight for +80 coins, +6 research
  and Naturalist of the Vale. Approach gently — the vale is watching back.
- **Aurora & Wishing Stars**: on clear nights ribbons of green, teal and
  violet light ripple over the northern vale — strongest in Starfall
  Heights and in winter, gone under rain. Every so often a wishing star
  streaks the sky with a "Press V" banner; wish before it fades and the
  vale answers with star-coins, a mending light, insight, star-essence
  or stores for the village. First wish earns Star-Wisher; seven wishes
  make you Keeper of Seven Wishes.
- **Lantern Power Grid**: civilization harvests its own landscape. Five
  power plants wait as survey plots where the vale does the work —
  Windmill Ridge Turbines, Singing Falls Hydro, Amber Steppe Solar,
  Crystal Resonance Plant and Mist Harbor Tidal (⚡ pins on both maps,
  hollow until raised). Raise one with coins, essence and the stock
  gathered in its region and transmission lines string home to Ember
  Village, pylons marching across the vale. Output is alive: solar
  sleeps at night and sulks under rain, wind and hydro swell in storms,
  crystal hums louder after dark, tides rise and fall twice a day —
  while demand grows with every soul, building, town, train and lunar
  module. Meet demand and the grid pays a power dividend plus research
  every 40 seconds; electrified housing lifts the population cap.
  Hearthfire to starport, the lights stay on because the landscape
  provides — raise all five to become Keeper of the Lantern Grid.
- **Lantern Fleet**: civilization takes to the water. Five hulls wait as
  keels on the lake — Dawn Ferry, Pearl Runner, Amber Trader, Crystal
  Clipper and the Star Galleon (⚓ pins on both maps) — each bound for a
  farther shore: Lantern Isle, the Pearl Shoals, the Sun Coast,
  Glasshaven, the Far Lantern Reaches. At the Fleet Office on Mist
  Harbor pier, `Q` cycles hulls and `E` launches, dispatches and unloads
  them; a ship at sea sails the great lake ellipse in plain sight, wake
  astern and stern lantern lit, her dashed route in her own colour.
  Cargo pays coins, regional stock, essence and charts worth research,
  scaled by the season's trade. The passage clock is alive: rain storms
  slow every hull, summer fair winds hurry them, winter drags, and the
  Harbor Lighthouse, the tidal power plant and a founded Harbor Town
  each shave the voyage. Sailors settle with every launch, lifting the
  population cap — roads, rails, sky and now sea: launch all five to
  become Admiral of the Lantern Armada.
- **Festivals of the Vale**: civilization celebrates itself. Seven
  regional festivals keep a seven-day calendar (🎪 pins on both maps,
  today's pulsing gold) — Ember Hearth, Pinewood Ribbon, Star-Chart,
  Crystal Resonance, World Tree Root, Mist Harbor Tide and Amber Sun.
  Every day one region raises bunting, lantern strings, stalls and a
  dancing crowd (bigger with founded towns and high spirits); walk its
  ground to light the five festival lanterns for a finale of coins,
  research and fireworks, and bring the region's own stock for the feast
  to mend hearts. Both feed **Vale Morale**, a living meter that decays
  by the hour and bends village trade (up to +50%), population growth
  and research while it lasts — seasons bend the finale purse, and after
  dark the lantern strings glow and fireworks answer. Celebrate all
  seven to become Keeper of the Seven Festivals.
- **Lantern Post**: civilization writes to itself. Seven post houses
  (📮 pins on both maps), one per region, each with a pigeon loft, a red
  post box and its own stamp — Ember Hearth, Wish Ribbon, Star Chart,
  Humming Crystal, Root & Leaf, Tide Lantern, Sun Stone. Take a sealed
  letter at any counter and the golden road points clear across the vale
  to the office that waits for it: haul it by foot, cart, boat, balloon,
  horse or the Lantern Express. The purse grows with the miles and
  beating the par clock pays the swift rate, half again; the first
  delivery to each office inks its stamp into your album, and seven
  stamps make you Postmaster of the Vale. Letters bend the living vale
  back — every delivery lifts Vale Morale as families hear from their
  own, swift and first-stamp runs pay research, stamped offices house
  their postmasters in the population cap — and carrier pigeons cross
  the sky between lofts all day, letter on leg, whether you carry one
  or not. The Vale Ledger keeps the post beside the guild and fleet.
- **Museum of Ages**: civilization remembers itself. On the NW meadow
  above Ember Village a grand hall waits with seven wings — Hearth,
  Wild, Sunken, Ruin, Letters, Festival and Star (🏛 pins on both
  maps). A wing can only be endowed once the vale has truly lived that
  age: raise a building, journal three species, raise two sunken
  relics, clear a delve, collect three post stamps, celebrate three
  festivals, land two lunar modules — then pay coins, essence and
  stock to open it. Each wing fills its bay with a coloured banner and
  lit arch, the dome rises at four wings and the Star Wing crowns it
  with a burning lantern and an orbiting moon; visitors wander the
  plaza, admissions pay every 50s bent by Vale Morale, scholars add
  research, curators house in the population, and a daily tour lifts
  spirits. Seven wings — hearthfire to Moon Lantern City under one
  roof — make you Keeper of the Ages. The Vale Ledger keeps the
  museum beside the highways.
- **The Wandering Stage** — a painted theatre wagon tours five stops
  on the vale's own roads (Ember Village, Windmill Hill, the World
  Tree, Mist Harbor, the Sun Stone Circle), raising its red curtain
  for a show at each before rolling on over the River Bridge. Every
  stop plays a different piece of the vale's history — *The First
  Lantern*, *The Miller's Kite*, *Old Fen and the Tree*, *Bread for
  the Harbor*, *The Sun Stones Sing*. A 6-coin ticket buys Vale
  Morale and research (double cheer when today's festival region
  matches the stop); the first viewing of each play earns its
  playbill, and all five make you Patron of the Wandering Stage.
  Actors, audience and lantern string are visible from the road, and
  both maps pin wherever the curtain stands.
- **Apiaries of the Vale** — civilization keeps bees. Six hive stands
  wait at the corners of the six farm fields (Ember wheat, Windmill
  sunflowers, Pinewood berries, Harbor pumpkins, Steppe wheat, the
  Star-Herb Garden); raise one with coins and timber and its bees work
  that field all day, hurrying its crop by 45% while the combs fill.
  Honey ripens by season (summer gold, winter slow), weather (rain
  keeps the bees home) and Vale Morale; a ripe hive pays a jar of
  coins and a spoonful of cheer, leaving the bees their quarter. Six
  distinct honeys — Hearthfire to Starlight — and all six hives
  humming make you Keeper of the Hives. Bees visibly commute over a
  wildflower ring, and both maps pin every stand, bright gold when a
  jar is ready.
- **Lantern Cableways** — civilization strings the sky. Four cable
  lines wait as survey stakes between far hubs (Ember Village ⇄
  Windmill Hill, Pine Shrine ⇄ Lantern Tower, the World Tree ⇄ Star
  Observatory, Mist Harbor ⇄ Crystal Cave); raise one at either
  station with coins, timber and iron and lantern cabins run its
  sagging twin cables all day over river, forest and rooftops, past
  support towers and strung bulbs. Ride one yourself across the vale
  (rain slows the line, the power grid drives the wheels faster),
  villagers queue at the platforms, and their fares flow back by
  morale, founded towns and grid size. All four strung make you Sky
  Weaver, and both maps draw every span and station pin.
- **Aqueducts of the Vale** — civilization carries its water. Five
  stone channels wait as survey stakes from living water to the five
  far fields (Singing Falls → berries, riverbend → sunflowers, Mist
  Lake → pumpkins, south bend → steppe wheat, crystal spring →
  star-herbs; Ember wheat drinks from the village well). Raise one at
  either sluice with coins, timber and iron and blue water runs its
  arches all day past water-keepers and rail lanterns: the field it
  feeds grows 60% faster (stacking with the apiary bees), E at a built
  gate releases a surge into the crop, and water-rents of coin and
  wheat flow back by morale, season and rain — winter thins the
  current to a thread. All five flowing make you Riverkeeper, and
  both maps draw every channel and sluice pin.
- **Heritage Orchards of the Vale** — civilization plants for its
  grandchildren. Six orchard plots wait in six regions (Ember apples,
  Pinewood grapes, World Tree pears, Harbor citrus, Amber apricots,
  Crystal starfruit). Plant one and its trees live through the turning
  year — sapling, young, mature, then ancient giants whose harvests
  nearly double. Spring blossom and rain hurry the wood, summer and
  autumn ripen the fruit, winter rests the boughs under snow; three
  apiaries pollinate every orchard 30% faster and three aqueducts
  water them 20% faster. E tends a growing orchard and harvests a
  ripe one into coins, food stores and morale, orchard families
  settle beside the rows, and all six planted make you Keeper of the
  Heritage Orchards, pinned on both maps.
- **Ranches of the Vale** — civilization keeps herds. Six pastures
  wait in six regions (Ember sheep for wool, Pinewood goats for milk,
  World Tree deer for shed antlers, Harbor ducks for eggs, Amber
  horses for foals, Crystal glow-moths for silk). A founded herd is
  alive: it breeds from three head toward twelve through the turning
  year — spring lambing fastest, winter slowest — while its goods
  fill at a pace set by herd size and vale morale; three orchards
  drop fallen fruit into every trough (+25%) and three aqueducts
  keep every pasture watered (+20%). E feeds a growing herd (a wheat
  sheaf from the stockpile hurries it most) and collects a full
  basket into coins and morale, ranch families settle by the barn,
  and all six founded make you Master Herdkeeper, pinned on both maps.
- **Mines of the Vale** — civilization goes underground. Six seams
  wait in six regions (Ember iron, Pinewood copper, Starfall
  star-metal, Crystal Deep crystal, Grove root-amber, Amber Steppe
  gold). A sunk shaft deepens from level I toward V as the miners
  work, and every level fills the ore cart faster and richer through
  the turning year — summer hauls fastest, winter slowest at the
  surface. The railway hauls ore (+25%), three power plants run
  electric winches (+20%) and Metallurgy smelts cleaner (+15%). E
  swings your own pick to hurry a cart and empties a full one into
  the village stockpile and coins, miner families settle by the
  headframe, and all six sunk make you Master of the Deep, pinned
  on both maps.
- **Weather Stations of the Vale** — civilization learns to read the
  sky. Six stations watch six skies (Amber heat, Pinewood rain,
  Starfall snow, Crystal aurora-glow, Grove pollen, Harbor storm):
  anemometer cups spin with the weather, the windsock flies, and each
  rain gauge fills fastest in the sky it was built to measure — the
  school, observatory annex and three power plants hurry every
  reading. E launches a sounding balloon to hurry a gauge and files a
  full forecast for coins, research and morale; every station standing
  bends the living vale (crops +2% each planted by the forecast, a
  wider fishing bite, storm seas slowing the fleet less because the
  captains saw it coming), observer families settle by the mast, and
  all six raised make you Chief Forecaster, pinned on both maps.
- **Weavers' Workshops of the Vale** — civilization learns to clothe
  itself. Six looms weave six cloths (Ember wool blankets, Pinewood
  linen, Starfall star-cloaks, Crystal starweave, Grove glow-silk,
  Amber carpets): the shuttle flies, dyed banners dry on the line and
  the bolt grows on the beam — ranch herds supply the fibre and winter
  demand sets every shuttle flying. E throws the shuttle to hurry a
  bolt and sells a finished bolt for coins and morale (winter warmth
  premium); every loom standing bends the living vale (sailcloth
  hurries the fleet, warm work-clothes keep hands in the fields),
  weaver families settle by the loom, and all six raised make you
  Master Weaver, pinned on both maps.
- **Kilns of the Vale** — civilization learns to keep what it grows.
  Six beehive kilns fire six wares (Ember hearthware, Pinewood
  celadon, Starfall starware, Crystal crystalware, Grove leafware,
  Harbor saltware): the fire mouth breathes, smoke curls from the
  chimney, the potter's wheel spins and glazed pots crowd the drying
  shelves — mine glazes and aqueduct water feed the clay and autumn
  stores set every kiln roaring. E stokes the fire to hurry a firing
  and unloads a finished firing for coins and morale (autumn stores
  premium); every kiln standing bends the living vale (storage jars
  keep more of every harvest, sealed feast-jars slow morale's
  cooling), potter families settle by the kiln, and all six raised
  make you Master Potter, pinned on both maps.
- **Presses of the Vale** — civilization learns to write itself down.
  Six paper mills and print shops make six papers (Ember hearthpaper,
  Pinewood barkpaper, Starfall starchart paper, Crystal vellum, Grove
  leafpaper, Harbor sailpaper): white sheets flutter on the drying
  lines, the great screw press rises and falls, ink pots crowd the
  bench and the printed stack grows — weaver rag-fibre and post-office
  orders feed the vats, the school and Grand Library hunger for books,
  and summer's dry wind hurries every sheet. E pulls the press bar to
  hurry a ream and sells a finished ream for coins, morale and
  research (summer dry-wind premium); every press standing bends the
  living vale (printed maps sharpen every lesson), printer families
  settle by the press, and all six raised make you Master Printer,
  pinned on both maps.
- **Glassworks of the Vale** — civilization learns to hold light.
  Six furnaces blow six glasses (Ember hearthglass, Pinewood
  forestglass, Starfall starglass, Crystal deepglass, Grove leafglass,
  Amber sunglass): the furnace mouth breathes orange, the gather on
  the blowpipe swells and glows, finished panes and lantern globes
  crowd the annealing rack and the crate grows — kiln furnace-craft
  and mine silica feed the melt, the smithy's iron tools shape it,
  and winter's long nights hurry every blowing. E blows the gather
  to hurry a crate and sells a finished crate for coins and morale
  (winter long-night premium); every works standing bends the living
  vale (glass panes glaze the greenhouses, every field grows faster),
  glassblower families settle by the furnace, and all six raised make
  you Master Glassblower, pinned on both maps.
- **Inns of the Vale** — civilization learns to welcome strangers.
  Six inns keep six hearths (Ember Hearth Stew, Pinewood Mushroom
  Pie, Starfall Comet Soup, Crystal Prism Tart, Grove Pear
  Dumplings, Harbor Salt Chowder): chimney smoke curls, lantern
  strings sway, travellers gather at the long tables and the guest
  ledger fills — paved highways, post roads and troupe playbills
  bring guests, the Express brings more, and winter travellers pay
  for warmth. E settles a full ledger for coins and morale; before
  that, E rests — hearts mend, morale lifts, and the innkeeper's
  rumor points to the nearest unclaimed glimmer. Every inn standing
  bends the living vale (warm beds slow morale's cooling),
  innkeeper families settle by the hearth, and all six raised make
  you Host of Lantern Vale, pinned on both maps.
- **Sawmills of the Vale** — civilization learns to build straight.
  Six sawmills cut six timbers (Ember Oak Planks, Pinewood Pine
  Boards, Starfall Cedar Beams, Crystal Fir Planks, Harbor
  Driftwood Boards, Grove Heartwood Planks): the great circular
  blade spins, the log carriage rides through it, sawdust drifts
  and the plank stack grows row by row — orchard woodlots,
  mine-steel blades and paved haul roads feed the mill, the
  Express hauls more, and autumn felling season pays a premium.
  E feeds a log to hurry the stack; a full pile sells for coins,
  morale and timber into the village stockpile. Every mill
  standing bends the living vale (true-sawn planks raise houses
  faster, so the village grows sooner), sawyer families settle
  by the blade, and all six raised make you Master Sawyer,
  pinned on both maps.
- **Dye Works of the Vale** — civilization learns its colours. Six
  dye works boil six colours (Ember Madder Red, Pinewood Moss
  Green, Starfall Violet, Crystal Teal, Harbor Indigo, Amber
  Saffron): three vats bubble in deepening shades, dyed sheets
  wave on the lines overhead and coloured steam curls off the
  boil — weaver cloth, orchard petals and aqueduct water feed
  the vats, and spring blossom season pays a premium. E stirs
  the vat to hurry it; a full vat sells for coins and morale.
  Every works also dyes YOU: stir or sell and your lantern
  banner, beacon ring and glow take that region's colour until
  another works re-dyes them, so the vale can read where its
  bearer has been. Dyed banners over every door slow morale's
  cooling, dyer families settle by the vats, and all six raised
  make you Master of Colours, pinned in their own colours on
  both maps.
- **Chandleries of the Vale** — a lantern vale runs on wax. Six
  chandleries dip six candles (Ember Hearthwax, Pinewood Resin,
  Starfall Starwax, Crystal Glowwax, Harbor Saltwax, Amber
  Honeywax): rows of wicks hang from the dipping frame and sink
  into the molten vat in turn, test flames lit along the rack
  after dusk, finished crates stacking by the yard — apiary
  beeswax, glassworks globes and dye-works colour feed the vat,
  the long winter nights hurry every batch, and a crate sold
  after dark pays the night premium, when every window is buying
  light. E dips the wicks to hurry the batch. Every chandlery
  raised also feeds YOUR lantern — the bearer's glow throws
  further with each one, so the vale brightens around its
  lantern-bearer. Chandler families settle by the vat, and all
  six raised make you Master Chandler, pinned in their wax
  colours on both maps.
- **Tanneries of the Vale** — civilization learns to carry. Six
  tanneries cure six leathers (Ember Hearthhide, Pinewood
  Barkhide, Starfall Starhide, Crystal Frosthide, Harbor
  Brinehide, Amber Sunhide): hides stretch drum-tight on wooden
  frames and darken as they cure, three tanning pits steam in
  the yard, finished rolls stack by the scraping beam — ranch
  herds, aqueduct water and dye-works bark liquor feed the pits,
  autumn hunting season hurries every cure, and a bundle sold
  then pays the season premium. E scrapes a hide to hurry the
  cure. Every tannery raised also fits YOU out: leather packs
  and saddlebags widen your cargo by two a tannery and a proper
  saddle makes Ember gallop faster, so the vale's trade rides
  on its leather. Tanner families settle by the pits, and all
  six raised make you Master Tanner, pinned in their hide
  colours on both maps.
- **Breweries of the Vale** — civilization learns to celebrate.
  Six breweries ferment six brews (Ember Hearthale, Pinewood
  Honeymead, Starfall Starbrew, Crystal Frostbrew, Harbor
  Brinebrew, Amber Sunbrew): three great vats bubble under
  climbing foam, the copper kettle steams through its chimney,
  finished barrels stack by the yard gate — orchard fruit,
  apiary honey and aqueduct water feed the mash, autumn harvest
  hurries every ferment, and a barrel sold then pays the season
  premium. E stirs the mash to hurry the ferment. Every brewery
  raised also pours for YOU: a hearty vale brew in the flask
  and your stamina returns faster with every brewery standing,
  so the road itself gets shorter. Brewer families settle by
  the vats, and all six raised make you Master Brewer, pinned
  in their brew colours on both maps.
- **Bathhouses of the Vale** — civilization learns to rest. Six
  bathhouses heat six steaming waters (Grove Heartsteam, Pinewood
  Cedarsteam, Starfall Starsteam, Crystal Crystalsteam, Harbor
  Brinesteam, Amber Sunsteam): two stone-rimmed pools steam under
  their lanterns, a bamboo spout pours without pause, bathers bob
  chin-deep with towels folded on their heads — aqueduct water,
  kiln brick and glass tile feed the heating, winter hurries
  every pool, and a full house opened then pays the season
  premium. E stokes the boiler to hurry the heating, and opening
  the baths lets you soak too. Every bathhouse raised also mends
  YOU: warm water in the bones, and your hearts knit back
  together on the road, faster with every bathhouse standing.
  Bath-keeper families settle by the pools, and all six raised
  make you Master of the Baths, pinned in their steam colours on
  both maps — the sixty-first living system.
- **Glasshouses of the Vale** — civilization learns to grow
  through winter. Six glass domes raise six out-of-season crops
  (Ember Heartmelon, Pinewood Frostfern, Grove Fernlight, Crystal
  Prismfruit, Harbor Saltberry, Amber Sungrain): three soil rows
  sprout under the pane ribs, mist pipes breathe over the leaves,
  the gardener walks the rows with a watering can — glassworks
  panes, aqueduct mist and orchard seed stock feed the growing,
  spring hurries every sprout, and a ripe dome harvested then
  pays the season premium and stocks the granary. E mists the
  rows to hurry the growing. Every glasshouse raised also feeds
  YOU out of season: greens in every pot, and each cooked meal
  lingers a quarter longer per dome standing. Gardener families
  settle by the domes, and all six raised make you Master of the
  Glasshouses, pinned in their crop colours on both maps — the
  sixty-second living system.
- **Smokehouses of the Vale** — civilization learns to keep the
  catch. Six smokehouses cure six fish (Ember Minnow, Pine Perch,
  Star Trout, Crystal Guppy, Harbor Herring, Amber Carp): racks
  of fish darken over slow wood smoke, chimney smoke curls
  without pause, barrels wait by the door — sawmill chips, fleet
  salt and kiln brick feed the cure, winter hurries every rack,
  and a crate sold then pays the season premium. E stokes the
  smoke to hurry the curing. Every smokehouse raised also
  teaches YOU the water: the fishing bite window widens per
  house standing. Smoker families settle by the racks, and all
  six raised make you Master of the Smoke, pinned in their fish
  colours on both maps — the sixty-third living system.
- **Bell Towers of the Vale** — civilization learns to keep time
  together. Six bell towers ring six tones (Ember Dawn, Pinewood
  Vesper, Starfall Chime, Crystal Peal, Harbor Fog, Amber
  Harvest): bronze bells swing in open belfries, sound rings roll
  over the rooftops, the ringer hauls the rope below — mine
  bronze, sawmill beams and inn ringers feed the peal, autumn
  hurries every tower, and a full peal rung then pays the harvest
  premium. E swings the bell to hurry the tuning. Every tower
  raised also teaches YOUR heart the vale's time: the PERFECT
  heartbeat window widens per tower standing. Bell-ringer
  families settle by the ropes, and all six raised make you
  Master of the Bells, pinned in their tone colours on both
  maps — the sixty-fourth living system.
- **New Year Sky Lanterns of the Vale** — civilization learns to
  wish together. Six sky-lantern terraces send six wishes up
  (Ember Hearthwish, Pinewood Longlife, Starfall Brightpath,
  Crystal Clearheart, Harbor Safevoyage, Amber Fullbarn): paper
  lanterns swell over the terrace rails, string lanterns sag
  between the wish-ribbon poles, the keeper brushes the wish
  onto the next skin — press paper, dye colours and chandler
  flame feed the rising, winter hurry lifts every lantern
  sooner, and a full wish released then pays the winter
  premium. E fans the flame to hurry the filling. Every terrace
  raised also hangs a kinder light over YOU: night wisps drift
  slower toward your lantern per terrace standing. Lantern-
  keeper families settle by the rails, and all six raised make
  you Master of the New Year, pinned in their wish colours on
  both maps — the sixty-fifth living system.
- **Kites of the Vale** — civilization learns to read the wind.
  Six kite fields fly six great kites (Ember Swallow, Singing
  Falls Carp, Starfall Owl, Crystal Crane, World Tree
  Butterfly, Amber Phoenix): diamond sails climb on their
  strings, bow tails stream down-wind, wind streamers snap on
  their poles and the keeper works the spool — weaver cloth,
  sawmill spars and dye colours feed the climbing, spring hurry
  lifts every kite sooner, and a full kite launched then pays
  the spring premium. E tugs the string to hurry the climbing.
  Every field raised also puts the vale's wind at YOUR back:
  sprinting drains stamina slower per field standing.
  Kite-maker families settle by the spools, and all six raised
  make you Master of the Winds, pinned in their sail colours on
  both maps — the sixty-sixth living system.
- **Ice Houses of the Vale** — civilization learns to keep
  winter. Six ice houses store six cuts (Ember Hearthblock,
  Pinewood Pineslab, Singing Falls Fallsblock, Crystal Prism,
  World Tree Rootblock, Harbor Anchorblock): pale domes over
  stacked translucent blocks, straw bales by the door and the
  keeper sawing the next slab — sawmill saws, aqueduct water
  and fleet salt feed the freezing, winter hurry fills every
  store sooner, and a full store sold in summer pays the
  summer premium, when cold is dearest. E saws the ice to
  hurry the freezing. Every house raised also keeps chilled
  rations for YOU: the dodge roll recovers faster per house
  standing. Ice-keeper families settle by the domes, and all
  six raised make you Keeper of the Cold, pinned in their cut
  colours on both maps — the sixty-seventh living system.
- **The Breathing Vale** — the land is alive and it breathes. Every
  ninety seconds the vale completes one breath: INHALE draws mist and
  water up the shore and the beasts hold back, HELD SILENCE freezes
  every beast mid-gaze — a free window to strike first (ambush ×1.5)
  or gather — EXHALE sends warm updrafts through six breath vents (🌬
  on both maps) that hurry feet, balloon and dragon, then PULSE
  SETTLE staggers every beast and vents shed essence to whoever
  stands near. The ledger always shows the breath phase, so routes, hunts
  and flights are timed to a living rhythm, not a static map.
- **The Yesterday Lens (H)** — raise the lens and a ring of a century
  ago stands whole around you: the drowned plank bridge can be walked
  across the river, sealed shrine gates stand open, the tower stair is
  unbroken. Five echo caches (🔍 on both maps) wait inside ruins that
  only the past remembers; claim all five to become Keeper of
  Yesterday. The lens runs on sand — twelve seconds raised, four to
  refill — flickering red before it closes, and closing never traps
  you: lower it (or run dry) mid-river and the current sets you
  ashore.
- **First Light opening** — the golden first minutes, compressed to
  four guided beats shown as one small card: Awe (walk out into the
  vale), Wonder (raise the Yesterday Lens), Heartbeat (strike or dodge
  on the pulse), The World Breathes (stand by a vent through an
  exhale). Each beat teaches one living-world system by doing it;
  finishing all four pays 60 coins and the First Light title.
- **Pulse heartbeat combat, graded** — the vale has a heartbeat every
  1.6 seconds, shown as a blue-gold ripple at the screen's edge, and
  resonance is graded like a rhythm game: PERFECT inside ±0.07s
  (×1.8), GOOD inside ±0.18s (×1.25), free otherwise. Every swing
  runs one readable formula — base damage × grade × ambush — with the
  total multiplier hard-capped inside 1–6×, so numbers stay legible
  forever; the toast shows the grade, multiplier and damage. Dodges
  grade too: PERFECT refunds all stamina, GOOD half. Levels come
  fast early, then climb smooth (30 / 55 / 86 / 123… XP).
- **Colour script & scale** — every region is painted to a 60/30/10
  script: base ground, supporting landform, and one accent colour
  kept rare for lanterns and things hands can touch, so seven regions
  read as seven places in one screenshot. The Yesterday Lens splits
  time by colour: cold desaturated present outside the ring, warm
  gold full-saturation past inside, gold time-sand rising, a
  chromatic halo on the boundary. The horizon always holds four
  scale anchors — birds, tower, World Tree, and a giant weathered
  arch on the far ridge.
- **Autosave** to localStorage: position, quests, level, chests,
  achievements, vehicles and collectibles all persist.
- **VFX language, five rules**: gameplay first — every telegraph edge
  sits exactly on its real hit area, flat on the ground (slam circle =
  150, charge lanes twice the contact radius, aim locked at windup and
  honoured on release, sword arc on the true 104 reach); value/colour
  build focus — danger is the brightest, most saturated read, never
  0%/100% lightness or saturation; shape language — one clean
  silhouette, one direction, no noise; timing — anticipation, burst,
  dissipate, particle residue capped at 0.9s so effects never bury the
  next decision; tiers basic < skill < ultimate in edge weight and
  fill, so power reads before numbers. Screenshot check: at judge
  size the hero, the danger lane and the next landmark still read first.
- Synthesized plucked-string music and effects (WebAudio, `N` to mute).
  Painted sprite art throughout, vector fallback while sprites load.

## Play

Serve `game/` with any static server (`node serve.ts`) in desktop Chrome.
No network, no build step, no dependencies.

- **WASD / arrows** walk, **Shift** sprint, **wheel** zoom
- **E** talk / light / ride cart / board boat / board the Express / fish / open chest /
  forge a blade / cook a meal / raise watchtowers / ring the watch bell / dive at a buoy / surface / build & rest at your homestead / start a Grand Tour race / delve a ruin gate / launch a Lunar Colony module / buy & sell at a market / apprentice a family's next generation / raise a power plant / launch, dispatch & unload fleet ships / feast at today's festival / take & deliver sealed letters at the post houses / endow & tour the Museum of Ages /
  watch the Wandering Stage / raise & harvest apiaries / string & ride cableways / found, feed & collect ranches / sink, swing & haul mines / raise weather stations, launch sounding balloons & file forecasts / raise weavers' workshops, throw shuttles & sell bolts / raise kilns, stoke fires & unload firings / raise presses, pull press bars & sell reams / raise glassworks, blow gathers & sell crates / raise inns, rest for rumors & settle guest ledgers / raise sawmills, feed logs & sell plank piles, **Q** cycle hearth recipes / market goods / fleet hulls, **X** abandon race
- **Space / click** sword swing (heartbeat resonance: GOOD ×1.25, PERFECT ×1.8, capped ×6), **F** dodge roll (graded stamina refund), **H** Yesterday Lens, **M** map, **J** journal, **C** tech
  tree (1–8 research), **P** talents (1–9 learn), **T** flight points, **R** route

## Layout

- `game/src/world-data.js` — regions, landmarks, roads, NPCs, quests, scatter
- `game/src/terrain.js` — pre-rendered valley, water/road tests
- `game/src/assets.js` + `game/assets/` — painted sprite set
- `game/src/sprites.js` — every drawn thing, sprite-first
- `game/src/hud.js` — HUD, quest banner, minimap, parchment map, title
- `game/src/main.js` — loop, quests, combat, vehicles, weather, save
- `game/src/audio.js` — synthesized music and effects
- `audit-world.mjs` — reachability + nothing-in-water world audit
- `sim-balance.mjs` — expert/novice/idle quest-pacing simulation
- `main.ts` — hand-in program: copies the game out, writes the dossier
