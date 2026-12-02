// Draws rare world-wide omens (comets) that unsettle every nation at once.
import { identityHash } from "./nation-identity";
import { isNationActive } from "./nation-active";
import { getWeatherYear } from "./harvest-weather";
import { recordSimulationEvent } from "./simulation-settings";
import type { WorldState } from "./world-state";

/** Share of years (percent) in which a comet blazes across the world's sky. */
export const COMET_PERCENT = 3;

/** Domestic unrest pressure a comet adds to every nation with a recorded unrest state. */
export const COMET_UNREST = 10;

/**
 * Tells whether a comet appears in a year, without using random state.
 *
 * @param world World whose seed drives the draw.
 * @param year In-world year index.
 * @returns True on a comet year; always false when natural events are disabled.
 */
export function hasComet(world: WorldState, year: number): boolean {
  if (world.settings?.harvestWeatherEnabled !== true) return false;
  return identityHash(`${world.worldSeed ?? 0}:world:comet:${year}`) % 100 < COMET_PERCENT;
}

/**
 * Announces a comet once in its year and stirs unrest in every active nation.
 *
 * @param world World to update.
 */
export function updateWorldOmens(world: WorldState): void {
  if (world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.lastOmenYear === year || !hasComet(world, year)) return;
  world.lastOmenYear = year;
  for (const nation of world.nations) {
    const unrest = world.domesticUnrest?.byNationId.get(nation.id);
    if (unrest && isNationActive(nation)) unrest.pressure = Math.min(100, unrest.pressure + COMET_UNREST);
  }
  recordSimulationEvent(world, { category: "politics", nationIds: [],
    message: `Comet in year ${year}: a blazing comet crosses the sky and every nation grows uneasy.` });
}
