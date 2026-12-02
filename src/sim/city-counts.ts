// Counts the cities each nation currently controls, memoized between territory, building and occupation changes.
import type { MacroRegion } from "../worldgen/macro-region";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";
import { getMesoById } from "./world-cache";

interface CityCountCache {
  macroRegions: MacroRegion[];
  territoryVersion: number;
  buildingVersion: number;
  occupationByMesoId: Map<MesoRegionId, NationId>;
  occupationSize: number;
  occupationVersion: number;
  counts: Map<NationId, number>;
}

const cityCountCacheByWorld = new WeakMap<WorldState, CityCountCache>();

/**
 * Counts each nation's cities and capitals that are not occupied by a foreign nation.
 *
 * @param world World to read.
 * @returns Shared read-only map from nation id to city count; callers must not mutate it.
 */
export function getCityCountsByNation(world: WorldState): ReadonlyMap<NationId, number> {
  const cached = cityCountCacheByWorld.get(world);
  if (
    cached &&
    cached.macroRegions === world.macroRegions &&
    cached.territoryVersion === world.territoryVersion &&
    cached.buildingVersion === world.buildingVersion &&
    cached.occupationByMesoId === world.occupation.mesoById &&
    cached.occupationSize === world.occupation.mesoById.size &&
    cached.occupationVersion === world.occupation.version
  ) {
    return cached.counts;
  }

  const mesoById = getMesoById(world);
  const occupationByMesoId = world.occupation.mesoById;
  const counts = new Map<NationId, number>();
  for (const macro of world.macroRegions) {
    for (const mesoId of macro.mesoRegionIds) {
      const meso = mesoById.get(mesoId);
      if (!meso || meso.type === "sea") continue;
      if (meso.building !== "city" && meso.building !== "capital") continue;
      const occupier = occupationByMesoId.get(mesoId);
      if (occupier && occupier !== macro.nationId) continue;
      counts.set(macro.nationId, (counts.get(macro.nationId) ?? 0) + 1);
    }
  }
  cityCountCacheByWorld.set(world, {
    macroRegions: world.macroRegions,
    territoryVersion: world.territoryVersion,
    buildingVersion: world.buildingVersion,
    occupationByMesoId,
    occupationSize: occupationByMesoId.size,
    occupationVersion: world.occupation.version,
    counts,
  });
  return counts;
}
