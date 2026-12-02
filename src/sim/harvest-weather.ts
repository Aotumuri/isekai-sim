// Decides each nation's yearly harvest weather (drought, normal, bumper) deterministically from the world seed.
import { identityHash } from "./nation-identity";
import { DAYS_PER_YEAR, fastTicksToDays } from "./time";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** Weather of one nation for one in-world year. */
export type HarvestWeather = "drought" | "normal" | "bumper";

/** Harvest multiplier of each weather. */
export const HARVEST_WEATHER_FACTORS: Readonly<Record<HarvestWeather, number>> = { drought: 0.7, normal: 1, bumper: 1.2 };

/** Share of nation-years (percent) that suffer a drought. */
export const DROUGHT_PERCENT = 10;

/** Share of nation-years (percent) that enjoy a bumper harvest. */
export const BUMPER_PERCENT = 10;

/**
 * Returns the in-world year (0-based) of the current day.
 *
 * @param world World to read.
 * @returns The year index.
 */
export function getWeatherYear(world: WorldState): number {
  return Math.floor(fastTicksToDays(world.time.fastTick) / DAYS_PER_YEAR);
}

/**
 * Looks up the harvest weather of a nation in a year without using random state.
 *
 * @param world World whose seed drives the weather.
 * @param nationId Nation to look up.
 * @param year In-world year index.
 * @returns The weather, always "normal" when harvest weather is disabled.
 */
export function getHarvestWeather(world: WorldState, nationId: NationId, year: number): HarvestWeather {
  if (world.settings?.harvestWeatherEnabled !== true) return "normal";
  const roll = identityHash(`${world.worldSeed ?? 0}:${nationId}:weather:${year}`) % 100;
  if (roll < DROUGHT_PERCENT) return "drought";
  if (roll >= 100 - BUMPER_PERCENT) return "bumper";
  return "normal";
}
