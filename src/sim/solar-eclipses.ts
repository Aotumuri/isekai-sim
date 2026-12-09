// Solar eclipses: a rare darkening of the sky awes every nation and cools the hottest border tensions for a while.
import { getWeatherYear } from "./harvest-weather";
import { identityHash } from "./nation-identity";
import { recordSimulationEvent } from "./simulation-settings";
import type { WorldState } from "./world-state";

/** Share of years (percent) in which the sun is eclipsed. */
export const ECLIPSE_PERCENT = 2;

/** Relations with at least this tension are cooled, and by how much. */
export const ECLIPSE_MIN_TENSION = 30;
export const ECLIPSE_TENSION_RELIEF = 12;

/**
 * Tells whether the sun is eclipsed in a year, without using random state.
 *
 * @param world World whose seed drives the draw.
 * @param year In-world year index.
 * @returns True on an eclipse year; always false when natural events are disabled.
 */
export function hasSolarEclipse(world: WorldState, year: number): boolean {
  if (world.settings?.harvestWeatherEnabled !== true) return false;
  return identityHash(`${world.worldSeed ?? 0}:world:eclipse:${year}`) % 100 < ECLIPSE_PERCENT;
}

/**
 * Announces an eclipse once in its year and cools every tense relation.
 *
 * @param world World to update.
 */
export function updateSolarEclipses(world: WorldState): void {
  if (world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.lastEclipseYear === year || !hasSolarEclipse(world, year)) return;
  world.lastEclipseYear = year;
  for (const relation of world.diplomacy?.relations.values() ?? []) {
    if (relation.tension >= ECLIPSE_MIN_TENSION) relation.tension = Math.max(0, relation.tension - ECLIPSE_TENSION_RELIEF);
  }
  recordSimulationEvent(world, { category: "politics", nationIds: [],
    message: `Eclipse in year ${year}: the sun goes dark and rival nations lower their banners in awe.` });
}
