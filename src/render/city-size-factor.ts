// Scales city icons by population, so metropolises stand out from market towns on the map.
import { getRegionalPopulations } from "../sim/regional-population";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { WorldState } from "../sim/world-state";

/** Smallest and largest scale of a city icon. */
export const CITY_SIZE_MIN = 0.75;
export const CITY_SIZE_MAX = 1.6;

/**
 * Builds a function that returns the icon scale of each city district from its population relative to the median city.
 *
 * @param world World whose district populations are read.
 * @returns A lookup returning 1 for unknown districts.
 */
export function createCitySizeFactor(world: WorldState): (id: MesoRegionId) => number {
  const populations = getRegionalPopulations(world);
  const sizes = world.mesoRegions.filter((region) => region.building === "city").map((region) => populations.get(region.id)?.size ?? 0)
    .filter((size) => size > 0).sort((a, b) => a - b);
  const median = sizes.length ? sizes[Math.floor(sizes.length / 2)]! : 0;
  return (id) => {
    const size = populations.get(id)?.size ?? 0;
    if (!median || size <= 0) return 1;
    return Math.min(CITY_SIZE_MAX, Math.max(CITY_SIZE_MIN, Math.sqrt(size / median)));
  };
}
