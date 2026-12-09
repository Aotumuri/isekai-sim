# Exploration, colonies and sea power

[日本語](COLONIZATION.ja.md)

New worlds leave land **unclaimed**: most small detached islands (up to 20 districts) are generated without a nation, and a few coastal districts are carved off nations to top the count up (`src/sim/frontier.ts`, enabled by `colonizationEnabled`, on by default). Nations send ships to find them, settle them, and later watch their colonies drift away. Pirates and great navies fill the seas in between.

```mermaid
flowchart LR
  Wild[Unclaimed land] -->|expedition sights it| Known[Known land]
  Known -->|settlers land| Colony
  Colony -->|loyalty falls| Unrest
  Unrest -->|crushed by a fleet| Colony
  Unrest -->|self-rule granted| Colony
  Unrest -->|independence| Nation[New nation, war with the mother country]
  Wild -->|pirate haven grows| Free[Free port nation]
```

## Frontier lands

- At world creation, up to about 5% of the land (2 to 48 districts) is carved out of non-core provinces. Only unbuilt coastal districts are taken, no nation loses more than 15% of its land, and no nation is split into more land masses than it had.
- Each land has a Latin-alphabet name, a native resistance (0.10–0.79) and a richness (1–5). Hovering it shows these.

## Expeditions (`exploration.ts`)

- About once a season, a nation with a port and treasury may fit out one expedition (cost 4) toward the nearest land it has not sighted. Eagerness follows the nation's character (aggression, innovation, spending).
- The voyage lasts 60 to 600 days by distance. The loss chance grows with distance and pirate havens and shrinks with the sponsor's warships (3–50%).
- Each voyage has a named captain. The first nation to sight a land earns a headline; later arrivals only log an event. Settling a land that another nation sighted first records a colonial rivalry.

## Colonies (`colonies.ts`)

- A nation that knows a land may settle it (cost 5 plus 2 per district; success depends on native strength, distance and fleet). Settlers become a new non-core province of the nation, one coastal district becomes a port, and the districts count as annexations, so resistance fades like any annexed land. Rivals that had sighted the same land lose opinion of the settler.
- Colonies grow from outpost to settlement (3 years), colony (8) and thriving province (16), and pay a yearly tribute into the treasury (richness × level × 0.3).
- **Loyalty** drifts toward a target lowered by distance from the capital, the mother country's unrest and wars, level and age, and raised by its fleet and by naval supremacy. Below 45 the headline "Colonial unrest" appears.
- Below 28 a colony of level 2 or more may seek independence each year (45%). A mother with a dominant fleet crushes the revolt, a cooperative one grants self-rule, a very cooperative one grants independence peacefully, and the rest face a **war of independence** (`colonial-independence`) against a freshly founded nation with a small garrison. A conquered colony changes owner and resents it.

- **Charters.** When a colony reaches level 2 its mother country grants a charter by character: a thrifty mother (thrift 0.7+) hands it to a *company* (income ×1.6, loyalty target −8), a cooperative one (0.65+) gives a *proprietary* charter (income ×0.6, loyalty target +10, +25 self-rule), others keep direct *royal* rule. Company and proprietary charters make headlines (`colony-company`, `colony-proprietary`).

Young colonies may suffer fever (6% a year, loyalty −10). A thriving province that has stayed loyal (70 or more) for 25 years is integrated as an ordinary core province. A nation that is first to sight 3, 6, 9 … lands earns an Age of Discovery headline. Pirate havens stronger than a mother country's fleet may seize a colony's yearly tribute (30%).

Hooks for other systems: `getColonies`, `findColonyAt`, `foundNationOnProvince`.

## Sea power (`naval-power.ts`, `sea-battles.ts`)

- Naval power is the combat strength of a nation's warships in ship equivalents. A nation with at least 2 and 1.3 times the runner-up **rules the waves**; the holder keeps the title until clearly overtaken. Changes make headlines.
- A title that has just changed hands stays put for 3 years, so the headlines do not flap.
- When a naval battle ends with at least 500 manpower lost, it is recorded as a named sea battle (for example "the Gale Sea") at most once per pair every 180 days; the side that lost fewer men is named the victor, and a ring flashes on the map for 120 days.
- **Fleet actions** (`updateFleetActions`): about once a season, each war whose two fleets are both at least 1 ship strong has a 30% chance of a decisive action in the sea between the capitals. The stronger fleet wins more often, the loser sinks about half its free warships and the winner about 15%.
- **Naval programs** (`naval-program.ts`): nations with colonies (and, more weakly, expeditions or pirates nearby) may commission a warship each year from their treasury (cost 8) while their fleet is below target. A warship's fuel upkeep is 1 per slow tick (it was 4), and colonies ship fuel home with their tribute (up to a stockpile of 150), so fleets are sustainable; warships without fuel are still moored and count for nothing.

## Pirates (`piracy.ts`)

- Each year a pirate crew may take a base on an unsettled land (30% a year, 12% while a fleet rules the waves; one haven per 8 lands, at least one).
- Each year a haven picks a harbor within half the map. A navy 1.2 times its strength routs it; a thrifty nation pays tribute; otherwise the harbor is plundered (up to 8 treasury) and the haven grows.
- A haven of strength 6 or more and age 8 years proclaims a **free port**: a new nation named "<Land> Free Port" with two warships.
- Settling the haven's land removes it.
- **Privateers**: each year, a nation at war whose fleet is under 70% of its enemy's may license privateers (40% per war), taking up to 6 treasury (8% of the enemy's balance) from the enemy.

Map markers: unclaimed lands are left unpainted (a land is named in italics once someone has sighted it), a colony is named with a ▲ before its name (a variant of the puppet state, whose marker is ◆), small ships with a trail for expeditions and red crosses for pirates. The nation drawer lists sea power, colonies, expeditions and havens.
