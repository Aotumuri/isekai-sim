// Harvest festivals: a nation blessed with a bumper harvest feasts, easing its people's unrest.
import { getDomesticUnrest } from "./domestic-unrest";
import { getHarvestWeather, getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { recordEventMark } from "./outbreaks";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import type { WorldState } from "./world-state";

/** Chance (percent) that a nation with a bumper harvest holds a festival. */
export const FESTIVAL_PERCENT = 40;

/** Unrest pressure a festival removes. */
export const FESTIVAL_UNREST_RELIEF = 6;

/**
 * Once a year lets nations with a bumper harvest hold a harvest festival.
 *
 * @param world World to update.
 */
export function updateHarvestFestivals(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0 || world.settings?.harvestWeatherEnabled !== true) return;
  const year = getWeatherYear(world);
  if (world.festivalYear === year) return;
  world.festivalYear = year;
  const seed = world.worldSeed ?? 0;
  for (const nation of [...world.nations].sort((a, b) => a.id.localeCompare(b.id))) {
    if (!isNationActive(nation) || getHarvestWeather(world, nation.id, year) !== "bumper") continue;
    if (identityHash(`${seed}:festival:${nation.id}:${year}`) % 100 >= FESTIVAL_PERCENT) continue;
    const unrest = getDomesticUnrest(world, nation.id);
    unrest.pressure = Math.max(0, unrest.pressure - FESTIVAL_UNREST_RELIEF);
    world.festivalCount = (world.festivalCount ?? 0) + 1;
    recordEventMark(world, { kind: "freecity", fromId: nation.capitalMesoId });
    recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
      message: `Harvest festival: ${getNationName(world, nation.id)} feasts on a bumper harvest.` });
  }
}
