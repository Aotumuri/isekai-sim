# Rulers and succession

[日本語](RULERS.ja.md)

Every active nation has a named ruler (`nation.ruler`, `src/sim/rulers.ts`). The system runs only when political turbulence is enabled and is checked once per in-world year.

- **Names** are drawn deterministically from the world seed (`drawRulerName`) and stay in the Latin alphabet.
- **Reigns** last 10 to 39 years. Rulers already on the throne when the world starts have reigned for up to nine years.
- **Epithets** are awarded when a ruler dies (`judgeReign`), from the nation's record during the reign, in priority order: *Unlucky* (the capital fell), *Conqueror* (land grew 30% or more), *Hapless* (land shrank 30% or more), *Builder* (a wonder was completed), *Wise* (research total grew by 4 or more), otherwise *Steady*.
- **Succession** follows at once. In 15% of successions the throne is disputed, which adds 30 to the nation's domestic unrest pressure.

After a reign that earned an epithet other than Steady, the heir is likelier (65%) to change doctrine and drawn toward the lesson: a *Conqueror* favors expansionist or pragmatist, *Hapless* and *Unlucky* guardian or isolationist, a *Builder* merchant or technocrat, a *Wise* ruler technocrat or guardian (`LEGACY_DOCTRINES`).

Otherwise, in 40% of successions the heir changes the nation's doctrine (`maybeShiftDoctrine` replaces `nation.character` with another doctrine's profile), so aggression, cooperation, innovation and thrift drift across dynasties. It is announced as a `doctrine-shift` headline.

In a disputed succession, a nation joined to the throne by a royal marriage (a `dynastic` treaty) goes to war with probability 50% to press its claim (war cause `succession`, "to press a claim to the throne" in the war headline).

When a capital falls, the ruler is killed in 35% of cases (`ruler-slain` headline) and the succession that follows is disputed 60% of the time.

## Forms of government

`getGovernmentForm` (`src/sim/government-forms.ts`) names each nation's form from its politics, faith and size: a **federation** when its faction has federated, a **theocracy** under a state faith, an **empire** for a monarchy holding 22% or more of all land, otherwise a **kingdom** (monarchy) or **republic** (democracy). The head of state's title follows the form (Monarch, Sovereign, President, Hierarch, Chancellor). Elected forms (republic, federation) serve 4 to 8 year terms and only 8% of their changes of leadership are bitterly contested; hereditary forms keep the long reigns, epithets and the 15% disputed successions described here.

**Personal union.** In 10% of ordinary successions of a monarchy, a larger monarchy joined to it by a `dynastic` treaty and not at war with it inherits the crown: the nation becomes a subject of the in-law (`installSubjectGovernment`, `personal-union` headline), after which the usual subject autonomy, self-government and independence negotiations apply.

**Regency.** In 20% of calm successions of a hereditary form (not elected, not a personal union) the heir is a child (`beginRegency`, `regency` headline): a regent governs for 4 years and the nation's next war declaration is pushed back by that long, then the ruler comes of age (`came-of-age` headline).

**Imperial fragmentation.** When a succession in a great realm (an empire, or any non-federal nation holding 22% or more of all provinces) is disputed, there is a 45% chance (`fragmentEmpire`, `src/sim/imperial-fragmentation.ts`) that its province farthest from the capital breaks away as a new nation (`foundBreakawayNation`, `src/sim/nation-founding.ts`, shared with governorate independence). The empire gains 15 unrest, the new state fights it in a war of cause `succession`, and the chronicle records `empire-fragmented`. The two nations that most dislike the empire (opinion -10 or worse) recognize the breakaway state, gaining 25 opinion toward it (`recognizeBreakawayState`, `recognition` headline); governorate independence is recognized the same way. A great realm with 50 or more unrest pressure can also fragment with a 25% yearly chance. When the empire fragments the regime change check is skipped.

**Assassination.** Each year a ruler has a 1% chance of being murdered (`checkAssassination`, `ruler-assassinated` headline); the chance is five times higher when an adjacent nation's ruler is a notable enemy (rapport -10 or worse). Then the victim publicly blames that neighbor (`assassination-blamed`: -30 opinion, +30 tension), and the succession is disputed 60% of the time.

**Abdication.** A hereditary ruler of a nation with 70 or more unrest pressure steps down with a 12% yearly chance (`checkAbdication`, `abdication` headline): unrest eases by 20 and the heir succeeds without a dispute.

**Rapport.** Two rulers get along or clash by chance of their names (`getRulerRapport` in `src/sim/ruler-rapport.ts`, symmetric, from -12 to +12, a third of that when either head of state is elected). The rapport is added to the target opinion between their nations. When a new ruler comes to power beside a neighbor with rapport of 10 or more in either direction, the chronicle announces a `ruler-friendship` or `ruler-feud`. Friendship also tries a royal marriage (`proposeTreaty` `dynastic`, subject to the usual opinion, trust and influence checks); a feud adds 15 border tension.

**Regime change.** When a disputed succession leaves unrest pressure at 65 or more, there is a 40% chance that the regime changes (`changeGovernmentAfterCrisis`): a monarchy falls and a republic is proclaimed (`regime-republic`), or, if the republic's character has aggression of 0.5 or more, a strongman seizes the crown (`regime-crown`). `convertGovernmentSystem` in `src/sim/politics.ts` resets the seats, coalition and next mandate, and unrest eases by 30.

The **Government** map mode colors every nation by its form (kingdoms purple, empires gold, republics blue, theocracies ivory, federations green), labels each with its form, and lists how many nations hold each form.

The chronicle records `ruler-died` (with name, epithet and years of reign), `succession` and `succession-dispute` headlines, localized in Japanese with the epithet translated.

The politics drawer shows the reigning ruler and the years on the throne.

## Coronation and jubilee

When an undisputed succession crowns an heir, `holdCoronation` (`src/sim/coronation.ts`) sends envoys from up to two peaceful nations with opinion of at least 25 and no crisis; each raises the throne's opinion by 4 and trust by 2 and a `coronation` headline names the first guest. A ruler who reaches 20 years on the throne celebrates a jubilee (`celebrateJubilee`): domestic unrest falls by 10 and a `jubilee` headline appears.

## Coup

A nation whose domestic unrest is at least 65 faces an 8% yearly chance of a military coup under any government (`checkCoup`). Most coups (75%) in a realm with a province to lose split the army instead: the general takes the province farthest from the capital as a breakaway state, becomes its ruler and a civil war begins (`coup-civil-war` headline, unrest +15). Only the remaining coups, and those in nations with nothing to split, seize power cleanly: a new ruler, unrest -15 and a `coup` headline. Abdication and assassination are checked first.

## Mishaps

Each year a ruler has a 1% chance of dying in an accident (`checkMishap`: hunting accident, fall from a horse, sudden fever or collapsed balcony). The heir succeeds, with a 20% chance of a disputed succession, and a `ruler-mishap` headline appears.

## Dynasties and rivalries

A hereditary nation has a ruling house (`nation.dynasty`). A disputed succession ends the house 40% of the time, and a crowned pretender always brings a new house; each change is chronicled as `dynasty-change` ("the House of A ends after N years and the House of B takes the throne"). The Hall of records also names the **bitterest rivalry**: the pair of nations that fought the most wars against each other (at least two).

## Unrest dynamics

- **Revolutionary wave**: when a revolution founds a new nation, every neighbor of the parent and of the rebels gains 12 unrest and a `revolutionary-wave` entry is recorded.
- **Reform**: each year a monarchy whose unrest is between 50 and 80 has a 6% chance that the ruler concedes reforms (−25 unrest); 40% of those reforms grant a constitution and the monarchy becomes a republic.
- **Vassals stir**: a disputed succession or a child ruler adds 20 unrest to each of the overlord's subjects.
- **Imperial overstretch**: with political turbulence on, a nation holding more than 40% of the world's land gains unrest each slow tick in proportion to the excess (`getOverstretchUnrest`). A long observation of four 80-year small worlds showed the churn rise (18–21 nations created instead of 6–10) while the world still settles into 2–3 powers, so it neither collapses nor stagnates.
- **Arms race**: once a year, two neighboring nations with no treaty and tension of 70 or more start (at most 4 races at once, the tensest pairs first) an arms race (`src/sim/arms-race.ts`). Each year it rises one level (up to 5), adds `level × 0.6` tension to the pair and 0.25 unrest per slow tick per level to both nations. It ends when tension falls below 25, a treaty binds them or either nation falls, and it burns out after 12 years.

## Elective monarchies

A quarter of the kingdoms and empires (seeded per nation, `isElectiveMonarchy` in `src/sim/rulers.ts`) have an elective crown. At each succession the electors choose the new ruler (`Elective succession` headline, still the `succession` kind): no child heir or regency, no personal union, and only an 8% chance that the election is disputed.
- **Asylum bargains**: when a migration round moves at least 30 refugees across one border, the host gains 2 diplomatic influence and the nation they fled gains 4 grievance and 2 tension against it (`src/sim/asylum-bargains.ts`). The same pair is announced at most once every two years.
- **Famous battles**: a battle in which the two sides together lose 60 or more soldiers, and which is bloodier than the last famous battle between the same two nations within ten years, is named "Battle of <district name>" once and logged (`src/sim/famous-battles.ts`, `world.famousBattles`, the latest 30 kept).
- **Hunger raids**: once a year, a nation whose ration coverage is below 0.7 raids its best-fed (coverage 1 or more) unprotected neighbour, adding 6 tension and 5 grievance to the pair (`src/sim/hunger-raids.ts`). The same pair is raided at most once every three years.
- **Plague contagion**: each new epidemic has a 30% chance per neighbouring nation to cross the border, where it kills half as many people; a spread epidemic does not spread again (`src/sim/contagion.ts`).
- **War aftermath and named treaties**: when a war that lasted at least two years ends, the side that gained more land loses 8 unrest and the other gains 12, and a `Treaty of <place>` entry records it (`src/sim/war-aftermath.ts`). A famous battle also shifts 4 unrest from the side that lost fewer soldiers to the other.
- **Long reigns end badly**: when a ruler who reigned 30 years or more dies, the nation gains 10 unrest and a `Long reign ends` entry is recorded.
- **General's ambition**: a nation that wins three famous battles within 15 years gains 10 unrest and a `General's ambition` entry.
- **Winter campaign**: on the first slow tick of each winter, land units standing on foreign soil lose 4% of their manpower, and the worst-hit nation (400 or more lost) is noted (`src/sim/winter-attrition.ts`).
- **Treaty settlement**: the named treaty also lowers the pair's tension by 20 and leaves 10 grievance of revenge in the loser.
- **Coin debasement**: a nation at war whose treasury has been empty for a year clips its coinage: +60 cash, +7 unrest, at most once every ten years (`src/sim/economic-cycles.ts`).
- **Great fire**: each year every nation has a 0.8% chance that its capital burns, losing 10% of its people and 15% of its treasury (`src/sim/great-fires.ts`).
- **Long peace and border fairs**: after 5 consecutive years with no war anywhere, every nation gains 30 cash once and every district grows by 3% (the baby boom); each year friendly neighbours (opinion 45+, tension under 40) with a grievance have a 6% chance of a border fair that removes 6 grievance (`src/sim/peace-dividends.ts`).
- **Rout**: after a famous battle, the losing nation's land units lose 3% of their manpower to desertion.
- **Bread riots**: a nation whose ration coverage stays below 0.6 for two years in a row gains 9 unrest (at most once every 5 years) (`src/sim/bread-riots.ts`).
- **Camp fever**: each year a nation fighting two or more wars has a 4% chance of an epidemic at half the normal mortality (`updateWarTyphus` in `src/sim/contagion.ts`).
- **Autumn storms**: at the start of every autumn, naval units lose 5% of their manpower; the worst-hit navy (150 or more lost) is noted (`src/sim/winter-attrition.ts`).
- **Capital moves**: each year a nation holding 6 or more districts whose capital borders two or more foreign districts has a 5% chance to move the capital to its safest own city (at least 2 fewer foreign neighbours); the old capital becomes an ordinary city and a `Capital moved` entry is recorded (`src/sim/capital-moves.ts`).
- **Battle markers**: each famous battle is drawn on the map as crossed golden swords in a red ring, fading over 25 years (`getFamousBattleAge`, drawn by `src/render/draw/frontier-markers.ts`).
- **Arms-race lines**: every running arms race is drawn as a dashed red line between the two capitals, thicker as the level rises.
- **Fire and raid marks**: great fires glow orange over the capital and hunger raids are red arrows between the two capitals, fading over one year (`recordEventMark` in `src/sim/outbreaks.ts`, drawn by `src/render/draw/frontier-markers.ts`).
- **Trade route lines and capital trail**: the eight busiest trading pairs (volume 40 or more) are joined by a golden line between their capitals (thicker with volume), and every former capital (moved or fallen, `recordOldCapital` in `src/sim/ruins.ts`, latest 60) keeps a hollow white star.
- **Peak ghosts**: each year every nation holding 6 or more districts records its territory when it is the largest yet (`src/sim/peak-territory.ts`); once it holds under 70% of that peak, hollow rings in its colour mark the lost districts (up to 400 rings in total).
- **Overlay switches**: the display settings list a switch for each history overlay (trade lines, capital trail, arms-race lines, battle marks, fire and raid marks, peak ghosts); a switched-off overlay adds the body class `overlay-<name>-off` (`src/render/overlay-flags.ts`).
- **Story marks**: besides fires and raids, event marks now show a plague crossing a border (green arrow), a capital move (blue arrow from the old to the new capital), a named treaty (white rings and a line between the two capitals) and a new free city (golden rings), each fading over one year and switchable with the "fire and raid marks" overlay.
- **Restless capitals**: a pulsing red ring (growing with the unrest) surrounds the capital of every nation whose domestic unrest is 70 or more; it has its own overlay switch. The map also draws at most 14 story marks and 8 trade lines at once.
- **Boomtowns and ghost towns**: a gold rush or golden age founds a city in a random empty district of the nation (`foundBoomtown` in `src/sim/boomtowns.ts`; the district gets a golden ring for a year), and each epidemic has a 15% chance to empty one non-capital city, which loses its city marker (`abandonCity`).
- **Border ambition**: once a year, a nation at least 1.4 times larger than an unprotected neighbour and with aggression 0.4 or more raises tension with it by 4 (up to 60) (`updateBorderAmbition` in `src/sim/border-ambition.ts`), so quiet borders slowly turn into crises again.
- **Pilgrimages**: each year a nation (at most one a year, 7% each) whose state faith has its holy city in a friendly foreign nation sends pilgrims (`updatePilgrimages` in `src/sim/pilgrimages.ts`): the host gains 4 cash, relations warm by 2, and a pale-gold arrow runs from the pilgrims' capital to the holy city.
- **Resistance pledges**: when the defender of a war is outmatched (the aggressor is 1.4 times larger) and has lost a district to occupation, it pledges total resistance with a 70% chance (`updateResistancePledges` in `src/sim/resistance-pledges.ts`). While the war lasts its government has +30 resolve against peace terms, its people rally (unrest -8), a white double ring marks its capital for a year, and a "Resistance pledge" headline is a banner event. Up to two friendly nations (opinion 25+, enough weapons) answer a pledge by shipping it 12 weapons, which warms their ties with the defender and cools them toward the aggressor ("Arms for the resistance").
- **Partisans**: once a year an occupied district of a warring owner may rise and drive the occupiers out (2%, or 8% when the owner pledged total resistance; at most one a year in the world) (`updatePartisans` in `src/sim/partisans.ts`); the occupation stripes vanish and a white double ring marks the district.
- **Mutinies**: each year a nation at war for 2+ years with unrest 55+ risks a mutiny (12%, or 30% with an empty treasury) (`updateMutinies` in `src/sim/mutinies.ts`): its land units lose 10% of their manpower, a purge calms unrest by 5, and a "Mutiny" headline is recorded.
- **Scorched earth**: a nation that pledged total resistance may burn one of its occupied non-capital cities each year (15%) rather than leave it to the enemy (`updateScorchedEarth` in `src/sim/scorched-earth.ts`); the district empties and a fire mark appears.
- **Harbors**: each year a nation at peace with 60+ cash and fewer than six ports has a 6% chance to raise a port in an empty coastal district (`updateHarbors` in `src/sim/harbors.ts`); the district gets a port marker, a golden ring for a year and a "Harbor founded" event.
- **Town charters**: each year a nation at peace with 200+ cash and fewer than 12 cities has a 5% chance to pay 80 and found a town in an empty, unoccupied district it owns next to one of its cities (`updateTownCharters` in `src/sim/town-charters.ts`; golden ring and a "Town charter" event).
- **Phoenix cities**: each year the active owner of an empty, razed former capital that is still remembered as a ruin, with 150+ cash and at peace, has a 12% chance to pay 60 and raise a city there (`updatePhoenixCities` in `src/sim/phoenix-cities.ts`; golden ring and a "Phoenix city" event).
- **Grand Games**: in year 30, 50, 70... the richest nation not at war hosts a festival for up to four friendly peaceful nations (opinion 15+) (`updateGrandGames` in `src/sim/grand-games.ts`): opinion +5 and grievance -4 with each guest, 6 cash per guest for the host, white arrows from the guests' capitals to the host and a "Grand Games" headline.
- **War loans**: a nation at war with under 600 cash borrows 400 from the richest friend (opinion 25+, 2,400+ cash, not at war) (`updateWarLoans` in `src/sim/war-loans.ts`); it owes 500 and repays 120 a year once it holds 800+ cash. The lender warms by 4 and a white arrow joins the capitals; a loan lapses if either side dies or they go to war with each other. A debtor that cannot pay an instalment for 15 years running defaults: the loan is written off and the lender's opinion drops by 25.
- **Wildfires**: a nation hit by drought has a 30% chance each year that a blaze sweeps one of its districts (`updateWildfires` in `src/sim/wildfires.ts`), killing 8% of the district's people, leaving a fire mark and a "Blaze" event.
- **Spring floods**: a nation with a bumper harvest has a 15% chance each year that a river bursts its banks over one district, drowning 5% of its people (`updateSpringFloods` in `src/sim/spring-floods.ts`; mark and a "Spring floods" event).
- **Tsunamis**: a nation struck by an earthquake has a 50% chance that the sea also surges over one coastal district, drowning 10% of its people (`updateTsunamis` in `src/sim/tsunamis.ts`; mark and a "Tsunami" event).
- **Great walls**: in an eternal rivalry the richer side (800+ cash, not at war) pays 400 for a wall; tension drops by 10 at once and by 3 every year while it stands, and the wall falls with the rivalry (`updateBorderWalls` in `src/sim/border-walls.ts`; grey bar on the rivalry line under the arms-lines toggle).
- **Solar eclipses**: in 2% of years (natural events on) the sun goes dark; every relation with tension 30+ drops by 12 (`updateSolarEclipses` in `src/sim/solar-eclipses.ts`; an "Eclipse in year N" chronicle line).
- **Peace anniversaries**: thirty years after the last war of a pair (tracked by the rivalry bookkeeping), if both live and their opinion is 20+, they celebrate: +6 opinion and a treaty arrow (`updatePeaceAnniversaries` in `src/sim/peace-anniversaries.ts`).
- **Amnesties**: a nation with unrest pressure 65+ and 500+ cash has a 8% chance each year to pardon its rebels, paying 150 to cut unrest by 15 (`updateAmnesties` in `src/sim/amnesties.ts`; golden ring at the capital and an "Amnesty" event).
- **Buried hoards**: the unoccupied owner of a standing ruin has a 5% yearly chance to unearth 120 cash (`updateRuinTreasures` in `src/sim/ruin-treasures.ts`; golden ring and a "Buried hoard" event).
- **Harvest festivals**: a nation with a bumper harvest has a 40% chance each year to hold a festival that cuts unrest pressure by 6 (`updateHarvestFestivals` in `src/sim/harvest-festivals.ts`; golden ring and a "Harvest festival" event).
- **Victory parades**: when a negotiated peace hands the proposer 3+ districts, it parades through its capital: unrest pressure -8, golden ring and a "Victory parade" event (`holdVictoryParade` in `src/sim/victory-parades.ts`, called from `acceptPeaceOffer`).
- **Revenge vows**: the loser of a negotiated peace that took 3+ districts swears revenge: grievance +12 toward the victor, a white resistance ring at its capital and a "Revenge vow" event (`swearRevengeVow` in `src/sim/revenge-vows.ts`, called from `acceptPeaceOffer`).
- **Relics**: half the nations (by seed) guard a relic. When a capital falls, its occupier or owner takes every relic the fallen nation holds: +100 cash and unrest -5 for the taker, unrest +5 for the loser, and a "Relic captured" event (`captureRelics` in `src/sim/relics.ts`, called from `updateCapitals`). A holder shows one small gold diamond beside its capital per relic taken from another nation (event-marks toggle).
- **Relic returns**: a nation holding another nation's relic, with opinion 20+ toward it, has a 4% yearly chance to give it back; while the holder is not a friend (opinion below 20), the origin's grievance toward it grows by 2 a year. A return gives +15 opinion, a treaty arrow and a "Relic returned" event (`updateRelicReturns` in `src/sim/relics.ts`).
- **Relic dowries**: when a dynastic treaty (royal marriage) is signed, the proposer has a 35% chance to send one of its relics to the partner as a dowry (`giveRelicDowry` in `src/sim/relics.ts`, called from the treaty code).
- **Metropolises**: each year the most populous owned district is found; when it differs from the reigning largest city and leads it by 10%, it is crowned with a golden ring and a "Metropolis" event (`updateMetropolises` in `src/sim/metropolises.ts`; the first crowning is silent).
- **Rebuilt cities**: a city razed in conquest or burned by scorched earth is remembered for 60 years; once its holder is at peace, not occupied, has 100+ cash and 8 years have passed, there is a 25% yearly chance to pay 50 and raise it again (`updateRebuiltCities` in `src/sim/rebuilt-cities.ts`).
- **Folk heroes**: every partisan liberation names a hero (unrest -4, "Folk hero" event); 15+ years later, if the nation still holds the district and has 100+ cash, it pays 40 to raise a statue (golden ring, "Statue raised" event) (`raiseFolkHero` / `updateStatues` in `src/sim/folk-heroes.ts`).
- **War memorials**: when a war that lasted 3+ years ends in a concluded peace, both nations raise a memorial: unrest -5 each, a treaty arrow and a "War memorial" event (`raiseWarMemorial` in `src/sim/war-memorials.ts`, called from `concludePeace`).
- **Sister cities**: each year an adjacent pair at peace with opinion 30+ has a 6% chance to twin one city on each side (at most 8 twinnings); each year of the bond adds +1 opinion, and it ends if either side dies, loses the city or they go to war (`updateSisterCities` in `src/sim/sister-cities.ts`; thin cyan line between the cities under the alliance-lines toggle).
- **Local omens**: each year a nation has a 4% chance to see a good or bad omen (six signs): unrest pressure -4 or +4, a golden ring or a famine-style mark at the capital, and a "Good omen" / "Bad omen" event (`updateLocalOmens` in `src/sim/local-omens.ts`).
- **Brain drain**: each year, a nation with unrest 65+ has a 25% chance to lose one scholar or artist to the richest calm (unrest 40 or less), friendly (opinion 0+) nation not at war with it that has room for great people (`updateBrainDrain` in `src/sim/brain-drain.ts`); the person's prestige and contentment move with them.
- **Eternal rivalries**: two wars between one pair within 40 years (or one war that left grievance 35+ and tension 50+) make them sworn rivals (`updateRivalries` in `src/sim/rivalries.ts`). Their tension rises by 2 a year up to 85; 25 years without war, an alliance or a nation's fall ends the feud. The map draws a dark line with a red core between their capitals. A nation joins at most one rivalry at a time, and the world holds at most three.
- **Razed cities**: when a peace settlement hands districts to the victor, each ceded non-capital city has a 35% chance of burning down (`razeConqueredCities` in `src/sim/razed-cities.ts`); the district becomes empty, gets a fire mark and a "Razed city" event.
