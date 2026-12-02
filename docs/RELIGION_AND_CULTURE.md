# Religion, culture and great people

These systems turn the faith and culture maps into a living history. They run once per in-world year and only when political turbulence is enabled (the default for new worlds).

## Religions

The six faiths of the world are the *ancient religions*. Each has a founder, a mythic founding year, a **holy city** (the district where its followers are strongest, favoring cities) and a **zeal** value from 10 to 95.

Every land district follows one majority religion, shown on the Religion map mode (`R`). Each year:

- **Spread.** A district may convert to a religion followed by neighboring districts. Pressure grows with the neighbor share and the religion's zeal, is boosted when the owning nation's state religion (the religion of its capital) is the candidate, and is resisted by the district's own religion (strongly in its holy city). When the faith family changes, 60% of the old followers move to the new family in the district's faith distribution, so the identity and unrest systems react.
- **Prophets.** Rarely (8% per year, up to 14 living religions) a prophet founds a new religion in the most troubled district of the world. It takes part of the neighborhood with it.
- **Schisms.** A religion with at least six districts may split. The nation with the most followers and unrest breaks away and founds an offshoot such as *Reformed Nine Wells*. Offshoots share the faith family of their parent and are drawn in shifted hues.
- **Holy cities.** When a holy city changes hands the religion's zeal rises and a headline is written.
- **Fading.** A religion that loses its last district fades from the world.
- **Home friction.** A zealous state with a large minority at home gains domestic unrest pressure.
- **Holy wars.** Neighboring nations with different state religions may go to war. Motive rises with zeal, heresy (schism against its parent) and a holy city held by the other side. Wars started this way carry the cause *holy-war*. When the war ends, half of the districts the aggressor holds that follow the enemy religion are forced to adopt the aggressor's faith (a chronicle headline records it); the winning faith gains zeal and the defeated one is hardened by martyrdom.

## Cultures

Each nation has a prestige (districts, wonders, research and living great people). Along borders the culture of the more prestigious side seeps into districts of the weaker side, and districts slowly adopt the culture of their own capital. The Culture map mode reflects the result. The chronicle records when a culture becomes the most widespread, when a culture sphere reaches 3, 5, 8 or 12 nations, and when a nation's dominant culture changes.

## Great people

Nations produce scholars, artists and (in wartime) generals; prophets come from religious founding. Larger, learned nations with wonders do so more often. Scholars and artists calm domestic unrest and every great person adds prestige while alive. Rise and death are written in the chronicle.

## Where to see it

- Religion map mode: colors per religion, legend with district counts, tooltip with the religion and holy city.
- *Faith and culture* panel (left dock): religions, cultures and recent great people.
- Nation drawer (politics): state religion, religions and cultures by district, and living great people.
- World chronicle: faith-founded, schism, faith-faded, holy-city-taken, holy-war, holy-war-ended, culture-leads, culture-sphere, culture-shift, great-person and great-person-died headlines.

## Code

```mermaid
flowchart LR
  update[stepSlowTick] --> GP[updateGreatPeople]
  update --> R[updateReligions]
  update --> C[updateCultures]
  R --> GP
  C --> GP
  R -->|startDiplomaticWar holy-war| D[diplomatic-crises]
  R & C & GP -->|recordSimulationEvent| E[chronicle-faith]
```

Files: `src/sim/religions.ts`, `cultures.ts`, `great-people.ts`, `chronicle-faith.ts`; UI in `src/app/faith-culture-panel.ts`, `faith-headlines-ja.ts`. Tests: `test/regression/religion-culture.test.ts`.
