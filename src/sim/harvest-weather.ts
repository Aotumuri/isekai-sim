// Decides each nation's yearly harvest weather (drought, normal, bumper) deterministically from the world seed.
import { CLIMATE_SHIFT_PERCENT, getClimateEra } from "./climate";
import { identityHash } from "./nation-identity";
import { DAYS_PER_YEAR, fastTicksToDays } from "./time";
import type { NationId } from "../worldgen/nation";
import { getAdjacentNationPairs } from "./world-cache";
import type { NationRuntime } from "./nation-runtime";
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
  const shift = CLIMATE_SHIFT_PERCENT[getClimateEra(world, year)];
  if (roll < DROUGHT_PERCENT + shift.drought) return "drought";
  if (roll >= 100 - (BUMPER_PERCENT + shift.bumper)) return "bumper";
  return "normal";
}

/** Share of nation-years (percent) struck by an epidemic. */
export const EPIDEMIC_PERCENT = 4;

/** Share of the population lost to an epidemic. */
export const EPIDEMIC_MORTALITY = 0.03;

/** Share of nation-years (percent) struck by an epidemic when a neighbor was struck the year before. */
export const CONTAGION_EPIDEMIC_PERCENT = 25;

function drawEpidemic(world: WorldState, nationId: NationId, year: number, percent: number): boolean {
  return identityHash(`${world.worldSeed ?? 0}:${nationId}:epidemic:${year}`) % 100 < percent;
}

/**
 * Tells whether an epidemic strikes a nation in a year, without using random state.
 * A plague in a land neighbor the previous year makes the contagion likelier.
 *
 * @param world World whose seed drives the draw.
 * @param nationId Nation to look up.
 * @param year In-world year index.
 * @returns True when an epidemic strikes; always false when harvest weather is disabled.
 */
export function hasEpidemic(world: WorldState, nationId: NationId, year: number): boolean {
  if (world.settings?.harvestWeatherEnabled !== true) return false;
  if (drawEpidemic(world, nationId, year, EPIDEMIC_PERCENT)) return true;
  if (year < 1) return false;
  const neighborInfected = getAdjacentNationPairs(world).some(([a, b]) => {
    const other = a === nationId ? b : b === nationId ? a : null;
    return other !== null && drawEpidemic(world, other, year - 1, EPIDEMIC_PERCENT);
  });
  return neighborInfected && drawEpidemic(world, nationId, year, CONTAGION_EPIDEMIC_PERCENT);
}

/** Share of nation-years (percent) with a scientific breakthrough. */
export const BREAKTHROUGH_PERCENT = 6;

/**
 * Tells whether a nation's scientists make a breakthrough in a year, without using random state.
 *
 * @param world World whose seed drives the draw.
 * @param nationId Nation to look up.
 * @param year In-world year index.
 * @returns True on a breakthrough year; always false when natural events are disabled.
 */
export function hasBreakthrough(world: WorldState, nationId: NationId, year: number): boolean {
  if (world.settings?.harvestWeatherEnabled !== true) return false;
  return identityHash(`${world.worldSeed ?? 0}:${nationId}:breakthrough:${year}`) % 100 < BREAKTHROUGH_PERCENT;
}

/** Share of nation-years (percent) with a gold rush. */
export const GOLD_RUSH_PERCENT = 5;

/** Cash windfall of a gold rush. */
export const GOLD_RUSH_CASH = 120;

/**
 * Tells whether a gold rush enriches a nation in a year, without using random state.
 *
 * @param world World whose seed drives the draw.
 * @param nationId Nation to look up.
 * @param year In-world year index.
 * @returns True on a gold rush year; always false when natural events are disabled.
 */
export function hasGoldRush(world: WorldState, nationId: NationId, year: number): boolean {
  if (world.settings?.harvestWeatherEnabled !== true) return false;
  return identityHash(`${world.worldSeed ?? 0}:${nationId}:goldrush:${year}`) % 100 < GOLD_RUSH_PERCENT;
}

/** Share of nation-years (percent) with a locust swarm. */
export const LOCUST_PERCENT = 4;

/** Share of the grain reserve a locust swarm devours. */
export const LOCUST_STOCK_LOSS = 0.5;

/** Share of nation-years (percent) struck by an earthquake. */
export const EARTHQUAKE_PERCENT = 3;

/** Share of the population an earthquake kills. */
export const EARTHQUAKE_MORTALITY = 0.02;

/** Treasury cash an earthquake costs in repairs. */
export const EARTHQUAKE_REPAIR_COST = 60;

function drawYearly(world: WorldState, nationId: NationId, tag: string, year: number, percent: number): boolean {
  if (world.settings?.harvestWeatherEnabled !== true) return false;
  return identityHash(`${world.worldSeed ?? 0}:${nationId}:${tag}:${year}`) % 100 < percent;
}

/**
 * Tells whether a locust swarm strikes a nation in a year, without using random state.
 *
 * @param world World whose seed drives the draw.
 * @param nationId Nation to look up.
 * @param year In-world year index.
 * @returns True on a swarm year; always false when natural events are disabled.
 */
export function hasLocustSwarm(world: WorldState, nationId: NationId, year: number): boolean {
  return drawYearly(world, nationId, "locust", year, LOCUST_PERCENT);
}

/**
 * Tells whether an earthquake strikes a nation in a year, without using random state.
 *
 * @param world World whose seed drives the draw.
 * @param nationId Nation to look up.
 * @param year In-world year index.
 * @returns True on an earthquake year; always false when natural events are disabled.
 */
export function hasEarthquake(world: WorldState, nationId: NationId, year: number): boolean {
  return drawYearly(world, nationId, "earthquake", year, EARTHQUAKE_PERCENT);
}

/** Share of nation-years (percent) that open a golden age of art and learning. */
export const GOLDEN_AGE_PERCENT = 3;

/** Cash a golden age adds to the treasury. */
export const GOLDEN_AGE_CASH = 60;

/** Domestic unrest pressure a golden age soothes. */
export const GOLDEN_AGE_UNREST_RELIEF = 40;

/**
 * Tells whether a golden age begins in a nation in a year, without using random state.
 *
 * @param world World whose seed drives the draw.
 * @param nationId Nation to look up.
 * @param year In-world year index.
 * @returns True on a golden age year; always false when natural events are disabled.
 */
export function hasGoldenAge(world: WorldState, nationId: NationId, year: number): boolean {
  return drawYearly(world, nationId, "goldenage", year, GOLDEN_AGE_PERCENT);
}

/** Opinion bonus every wonder of either side adds to a pair of nations. */
export const WONDER_ADMIRATION_OPINION = 2;

/** Harvest bonus of each completed wonder. */
export const WONDER_HARVEST_BONUS = 0.03;

/**
 * Counts the wonders a nation has completed.
 *
 * @param nation Nation to read.
 * @returns The number of completed wonders.
 */
export function countWonders(nation: NationRuntime): number {
  return nation.wonders?.length ?? 0;
}

/**
 * Returns the harvest multiplier earned by a nation's completed wonders.
 *
 * @param nation Nation to read.
 * @returns A multiplier of at least 1.
 */
export function getWonderHarvestFactor(nation: NationRuntime): number {
  return 1 + countWonders(nation) * WONDER_HARVEST_BONUS;
}

/** Share of nation-years (percent) struck by a volcanic eruption. */
export const ERUPTION_PERCENT = 2;

/** Share of the population an eruption kills. */
export const ERUPTION_MORTALITY = 0.04;

/** Harvest multiplier of the volcanic winter that follows an eruption in the nation or a land neighbor. */
export const VOLCANIC_WINTER_FACTOR = 0.85;

/**
 * Tells whether a volcano erupts in a nation in a year, without using random state.
 *
 * @param world World whose seed drives the draw.
 * @param nationId Nation to look up.
 * @param year In-world year index.
 * @returns True on an eruption year; always false when natural events are disabled.
 */
export function hasEruption(world: WorldState, nationId: NationId, year: number): boolean {
  return drawYearly(world, nationId, "eruption", year, ERUPTION_PERCENT);
}

/**
 * Returns the harvest multiplier of the volcanic winter after last year's eruption in the nation or a land neighbor.
 *
 * @param world World whose seed drives the draw.
 * @param nationId Nation to look up.
 * @param year In-world year index.
 * @returns VOLCANIC_WINTER_FACTOR during a volcanic winter, otherwise 1.
 */
export function getVolcanicWinterFactor(world: WorldState, nationId: NationId, year: number): number {
  if (year < 1 || world.settings?.harvestWeatherEnabled !== true) return 1;
  if (hasEruption(world, nationId, year - 1)) return VOLCANIC_WINTER_FACTOR;
  const neighborErupted = getAdjacentNationPairs(world).some(([a, b]) => {
    const other = a === nationId ? b : b === nationId ? a : null;
    return other !== null && hasEruption(world, other, year - 1);
  });
  return neighborErupted ? VOLCANIC_WINTER_FACTOR : 1;
}
