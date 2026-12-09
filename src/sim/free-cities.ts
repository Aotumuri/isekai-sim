// A rich trade port in a restless realm buys its own freedom: it declares independence as a new city-state.
import { getDomesticUnrest } from "./domestic-unrest";
import { getCommerceState, isCommerceActive } from "./commerce-state";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { foundBreakawayNation } from "./nation-founding";
import { getNationName, identityHash } from "./nation-identity";
import { recordEventMark } from "./outbreaks";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import type { WorldState } from "./world-state";

/** Unrest at which a hub may break away, the districts its owner must keep, and the yearly chance (percent). */
export const FREE_CITY_UNREST = 50;
export const FREE_CITY_MIN_OWNER_DISTRICTS = 5;
export const FREE_CITY_PERCENT = 6;

/** Traffic a hub must have carried to be rich enough to buy its freedom. */
export const FREE_CITY_MIN_TRAFFIC = 150;

/**
 * Once a year lets a busy trade hub in a restless nation declare independence.
 *
 * @param world World to update.
 */
export function updateFreeCities(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || !isCommerceActive(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.freeCityYear === year) return;
  world.freeCityYear = year;
  const seed = world.worldSeed ?? 0;
  const hubs = [...getCommerceState(world).hubs.values()].sort((a, b) => (a.regionId < b.regionId ? -1 : 1));
  for (const hub of hubs) {
    const owner = world.nations.find((nation) => nation.id === hub.ownerId);
    if (!owner || !isNationActive(owner) || hub.regionId === owner.capitalMesoId || hub.traffic < FREE_CITY_MIN_TRAFFIC) continue;
    if (getDomesticUnrest(world, owner.id).pressure < FREE_CITY_UNREST) continue;
    const districts = world.macroRegions.filter((macro) => macro.nationId === owner.id).reduce((sum, macro) => sum + macro.mesoRegionIds.length, 0);
    if (districts < FREE_CITY_MIN_OWNER_DISTRICTS || identityHash(`${seed}:free-city:${hub.regionId}:${year}`) % 100 >= FREE_CITY_PERCENT) continue;
    const founded = foundBreakawayNation(world, owner, [hub.regionId]);
    if (!founded) continue;
    getDomesticUnrest(world, owner.id).pressure -= 15;
    recordEventMark(world, { kind: "freecity", fromId: hub.regionId });
    recordSimulationEvent(world, { category: "politics", nationIds: [owner.id, founded.id],
      message: `Free city: the trade port ${hub.name} breaks away from ${getNationName(world, owner.id)} and rules itself as ${getNationName(world, founded.id)}.` });
    return;
  }
}
