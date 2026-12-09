// World climate eras: a long cold or warm spell shifts every nation's drought and bumper-harvest odds for decades.
import { identityHash } from "./nation-identity";
import { getWeatherYear } from "./harvest-weather";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import type { WorldState } from "./world-state";

/** Climate of one era. */
export type ClimateEra = "temperate" | "cold" | "warm";

/** Length of one climate era in in-world years. */
export const CLIMATE_ERA_YEARS = 40;

/** Share of eras (percent) that are cold, and that are warm; the rest are temperate. */
export const COLD_ERA_PERCENT = 20;
export const WARM_ERA_PERCENT = 20;

/** Years before the first era may turn cold or warm. */
export const CLIMATE_GRACE_YEARS = CLIMATE_ERA_YEARS;

/** Percentage points added to the drought and bumper odds by each non-temperate era. */
export const CLIMATE_SHIFT_PERCENT: Readonly<Record<ClimateEra, { drought: number; bumper: number }>> = {
  temperate: { drought: 0, bumper: 0 },
  cold: { drought: 8, bumper: -6 },
  warm: { drought: -4, bumper: 8 },
};

/**
 * Returns the climate era of an in-world year, without using random state.
 *
 * @param world World whose seed drives the eras.
 * @param year In-world year index.
 * @returns The era; always temperate during the grace years.
 */
export function getClimateEra(world: WorldState, year: number): ClimateEra {
  if (year < CLIMATE_GRACE_YEARS) return "temperate";
  const roll = identityHash(`${world.worldSeed ?? 0}:climate:${Math.floor(year / CLIMATE_ERA_YEARS)}`) % 100;
  if (roll < COLD_ERA_PERCENT) return "cold";
  if (roll >= 100 - WARM_ERA_PERCENT) return "warm";
  return "temperate";
}

/**
 * Announces a change of climate era once, in the year it begins.
 *
 * @param world World to update.
 */
export function updateClimate(world: WorldState): void {
  if (!hasPoliticalTurbulence(world)) return;
  const year = getWeatherYear(world);
  const era = getClimateEra(world, year);
  const previous = world.climateEra ?? (year === 0 ? "temperate" : getClimateEra(world, year - 1));
  world.climateEra = era;
  if (era === previous) return;
  const message = era === "cold" ? "Climate: a little ice age begins; harvests fail more often across the world."
    : era === "warm" ? "Climate: a warm era begins; harvests grow richer across the world."
      : "Climate: the weather settles back to normal across the world.";
  recordSimulationEvent(world, { category: "politics", nationIds: [], message });
}
