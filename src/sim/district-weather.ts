// Paintable per-district weather: a drought, rain or blizzard that changes a district's harvest for a while.
import type { MesoRegionId } from "../worldgen/meso-region";
import { fastTicksToDays } from "./time";
import type { WorldState } from "./world-state";

/** Weather a god can paint onto a district. */
export const DISTRICT_WEATHER_KINDS = ["drought", "rain", "blizzard"] as const;

/** One painted weather key. */
export type DistrictWeatherKind = (typeof DISTRICT_WEATHER_KINDS)[number];

/** Weather painted onto one district, and the in-world day it ends. */
export interface DistrictWeather {
  kind: DistrictWeatherKind;
  untilDay: number;
}

/** Harvest multiplier of each painted weather. */
export const DISTRICT_WEATHER_FACTORS: Readonly<Record<DistrictWeatherKind, number>> = { drought: 0.4, rain: 1.25, blizzard: 0.55 };

/** Days a painted weather lasts. */
export const DISTRICT_WEATHER_DAYS = 365;

/**
 * Paints weather onto a district, replacing any weather already there.
 *
 * @param world World to change.
 * @param districtId District to paint.
 * @param kind Weather to paint.
 */
export function paintDistrictWeather(world: WorldState, districtId: MesoRegionId, kind: DistrictWeatherKind): void {
  const weather = world.districtWeather ??= new Map();
  weather.set(districtId, { kind, untilDay: fastTicksToDays(world.time.fastTick) + DISTRICT_WEATHER_DAYS });
}

/**
 * Looks up the weather over a district, dropping it once it has ended.
 *
 * @param world World to read.
 * @param districtId District to look up.
 * @returns The active weather, or undefined.
 */
export function getDistrictWeather(world: WorldState, districtId: MesoRegionId): DistrictWeather | undefined {
  const entry = world.districtWeather?.get(districtId);
  if (!entry) return undefined;
  if (fastTicksToDays(world.time.fastTick) >= entry.untilDay) {
    world.districtWeather!.delete(districtId);
    return undefined;
  }
  return entry;
}

/**
 * Returns the harvest multiplier painted weather gives a district.
 *
 * @param world World to read.
 * @param districtId District to look up.
 * @returns A multiplier, 1 when no weather is painted.
 */
export function getDistrictWeatherFactor(world: WorldState, districtId: MesoRegionId): number {
  const weather = getDistrictWeather(world, districtId);
  return weather ? DISTRICT_WEATHER_FACTORS[weather.kind] : 1;
}
