# Harvest Weather

Each nation draws a harvest weather for every in-world year: 10% droughts (harvest ×0.7), 10% bumper harvests (×1.2), otherwise normal. The draw is a hash of the world seed, nation and year (`src/sim/harvest-weather.ts`), so it uses no random state and replays identically.

- Applied in `updateFoodSupply` to the national harvest, before rations and famine checks. A drought can start a famine; a bumper harvest refills reserves.
- Announced once per nation-year with a simulation event, which the world chronicle shows as `drought` or `bumper-harvest` headlines.
- Enabled by the `harvestWeatherEnabled` setting, on in new games (`src/data/world-config.ts`) and off elsewhere so fixed-harvest tests and diagnostics stay exact.

## Epidemics

In 4% of nation-years an epidemic also strikes, removing 3% of the population of every district of the nation (`hasEpidemic`, same hash approach). It is announced as an `epidemic` chronicle headline and is not counted as famine deaths.

## Scientific breakthroughs

In 6% of nation-years the nation's scientists make a breakthrough (`hasBreakthrough`): the infantry program's main branch gains one full level of progress. It is announced as a `breakthrough` chronicle headline.

## Gold rush

In 5% of nation-years (`hasGoldRush`) prospectors strike gold and the treasury gains 120 cash once. It is announced as a `gold-rush` chronicle headline.

## Locust swarms and earthquakes

In 4% of nation-years a locust swarm devours half of the grain reserve (`hasLocustSwarm`, `locust-swarm` headline). In 3% an earthquake kills 2% of the population and costs 60 cash in repairs (`hasEarthquake`, `earthquake` headline).

## Disaster relief

After an earthquake or eruption, up to two land neighbors with opinion of at least 20 and a treasury above 130 each send 30 cash to the victim (`sendDisasterRelief` in `src/sim/disaster-relief.ts`, `disaster-relief` headline).

## Famine relief

When a food-deficit nation is about to starve, `dispatchGrainRelief` in `src/sim/food-trade.ts` sends surplus grain as a gift. Partners (treaty plus faction, alliance or opinion 40 / trust 55) always qualify. Any other non-embargoed, non-crisis neighbor with a trade route and opinion of at least -40 also qualifies as an emergency shipment (`sendGrainAid(..., emergency)`), which needs no trade agreement. The relief arrives as a `famine-relief` headline and raises the recipient's opinion of the donor by 10 (trust by 5) on delivery. A buyer that has cash but cannot buy (no treaty, cool relations) falls back to the same relief.

## Comets

In 3% of years a comet crosses the sky (`hasComet`, `updateWorldOmens` in `src/sim/world-omens.ts`): every active nation's domestic unrest pressure rises by 10 and a `comet` headline names the year.

## Contagion

If a land neighbor suffered an epidemic the year before, a nation's epidemic chance rises from 4% to 25% (`CONTAGION_EPIDEMIC_PERCENT`), so plagues travel along borders.

## Golden age

In 3% of nation-years a golden age begins (`hasGoldenAge`): the treasury gains 60 cash and domestic unrest pressure falls by 40. It is announced as a `golden-age` chronicle headline.

## Great wonders

A nation with at least 200 cash that is not at war begins a wonder in 20% of years (`updateGreatWorks` in `src/sim/great-works.ts`), paying 120 cash. It is finished three years later once the nation is at peace, and each completed wonder raises the nation's harvest by 3%. Both steps are chronicle headlines (`wonder-begun`, `wonder-built`).

Each year a nation also earns 6 cash per completed wonder (visitors) and 4 cash per active trade treaty (trade fairs).

If the capital falls while a wonder is under construction, work is abandoned (`wonder-lost` headline) and the funds are lost.

Wonders also earn admiration: each completed wonder of either nation adds 2 to the target opinion between a pair of nations (`WONDER_ADMIRATION_OPINION`).

## Volcanic eruptions

In 2% of nation-years a volcano erupts and kills 4% of the population (`hasEruption`, `eruption` headline). The ash cools the next year: harvests of that nation and its land neighbors are multiplied by 0.85 (`getVolcanicWinterFactor`).

## Climate eras

The world cycles through 40-year climate eras (`getClimateEra` in `src/sim/climate.ts`), decided deterministically from the seed: 20% cold, 20% warm, 60% temperate, and always temperate for the first 40 years. A cold era ("little ice age") adds 8 points to the drought chance and removes 6 from the bumper chance; a warm era removes 4 from the drought chance and adds 8 to the bumper chance. The change of era is announced once as a `climate` headline (`updateClimate`). The top bar shows a "Little ice age" or "Warm era" badge while such an era lasts. The whole map also gets a faint vignette wash: cold blue in a little ice age, amber in a warm era.
