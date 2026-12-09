// Sudden fortune founds a new city: a gold rush or a golden age raises a boomtown in one of the nation's empty districts.
import { createPlaceName } from "./commerce-state";
import { identityHash } from "./nation-identity";
import { recordEventMark } from "./outbreaks";
import { recordSimulationEvent } from "./simulation-settings";
import { getMesoById } from "./world-cache";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { NationRuntime } from "./nation-runtime";
import type { WorldState } from "./world-state";

/** Why a boomtown rose. */
export type BoomCause = "gold-rush" | "golden-age";

/**
 * Founds a city in one of the nation's districts that has no building yet.
 *
 * @param world World to update.
 * @param nation Nation that struck fortune.
 * @param districts Land districts the nation holds.
 * @param cause What brought the fortune.
 * @returns The new city's district, or null when the nation has no empty district.
 */
export function foundBoomtown(world: WorldState, nation: NationRuntime, districts: readonly MesoRegionId[], cause: BoomCause): MesoRegionId | null {
  const regions = getMesoById(world);
  const seed = world.worldSeed ?? 0;
  const empty = districts.filter((id) => regions.get(id)?.building === null && regions.get(id)?.type !== "sea" && !world.occupation.mesoById.has(id)).sort();
  if (!empty.length) return null;
  const id = empty[identityHash(`${seed}:boomtown:${nation.id}:${cause}:${world.time.slowTick}`) % empty.length]!;
  regions.get(id)!.building = "city";
  world.buildingVersion += 1;
  nation.initialCityCount += 1;
  recordEventMark(world, { kind: "freecity", fromId: id });
  recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
    message: cause === "gold-rush" ? `Boomtown in ${nation.id}: prospectors raise the city of ${createPlaceName(world, id)}.`
      : `Boomtown in ${nation.id}: the golden age founds the city of ${createPlaceName(world, id)}.` });
  return id;
}

/** Chance (percent) that an epidemic empties one of the stricken nation's cities. */
export const GHOST_TOWN_PERCENT = 15;

/**
 * Lets an epidemic empty one non-capital city of a nation, which then loses its city status.
 *
 * @param world World to update.
 * @param nation Nation stricken by the epidemic.
 * @param districts Land districts the nation holds.
 * @returns The abandoned district, or null when none was abandoned.
 */
export function abandonCity(world: WorldState, nation: NationRuntime, districts: readonly MesoRegionId[]): MesoRegionId | null {
  const regions = getMesoById(world);
  const seed = world.worldSeed ?? 0;
  if (identityHash(`${seed}:ghost-town:${nation.id}:${world.time.slowTick}`) % 100 >= GHOST_TOWN_PERCENT) return null;
  const cities = districts.filter((id) => regions.get(id)?.building === "city" && id !== nation.capitalMesoId).sort();
  if (!cities.length) return null;
  const id = cities[identityHash(`${seed}:ghost-pick:${nation.id}:${world.time.slowTick}`) % cities.length]!;
  regions.get(id)!.building = null;
  world.buildingVersion += 1;
  nation.initialCityCount = Math.max(0, nation.initialCityCount - 1);
  recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
    message: `Ghost town in ${nation.id}: the plague empties the city of ${createPlaceName(world, id)}.` });
  return id;
}
