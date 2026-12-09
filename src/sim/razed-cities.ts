// Conquest can raze: some cities ceded in a harsh peace are burned and left as empty districts with a smoking mark.
import { createPlaceName } from "./commerce-state";
import { identityHash } from "./nation-identity";
import { recordEventMark } from "./outbreaks";
import { recordRazedCity } from "./rebuilt-cities";
import { recordSimulationEvent } from "./simulation-settings";
import { getMesoById } from "./world-cache";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** Chance (percent) that a conquered non-capital city is burned to the ground. */
export const RAZE_PERCENT = 35;

/**
 * Razes some of the cities a victor took in a peace settlement.
 *
 * @param world World to update.
 * @param conquerorId Nation that took the districts.
 * @param districtIds Districts handed over in the settlement.
 * @returns The districts whose cities were razed.
 */
export function razeConqueredCities(world: WorldState, conquerorId: NationId, districtIds: readonly MesoRegionId[]): MesoRegionId[] {
  const regions = getMesoById(world), seed = world.worldSeed ?? 0, razed: MesoRegionId[] = [];
  for (const id of [...districtIds].sort()) {
    const region = regions.get(id);
    if (region?.building !== "city") continue;
    if (identityHash(`${seed}:raze:${conquerorId}:${id}:${world.time.slowTick}`) % 100 >= RAZE_PERCENT) continue;
    region.building = null;
    recordRazedCity(world, id);
    razed.push(id);
    recordEventMark(world, { kind: "fire", fromId: id });
    recordSimulationEvent(world, { category: "military", nationIds: [conquerorId],
      message: `Razed city: the conquerors of ${conquerorId} burn ${createPlaceName(world, id)} to the ground.` });
  }
  if (razed.length) world.buildingVersion += 1;
  return razed;
}
