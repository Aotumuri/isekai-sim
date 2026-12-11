// Hands landlocked enclaves to the one country that surrounds them, so peacetime borders stay contiguous.
import type { MesoRegionId } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";
import { getManualGovernmentId } from "./player-nation";
import { recordSimulationEvent } from "./simulation-settings";
import { daysToSlowTicks } from "./time";
import { transferTerritories } from "./territory-transfer";
import { getMesoById, getOwnerByMesoId } from "./world-cache";
import type { WorldState } from "./world-state";

/** Days between two reviews of enclaves. */
export const ENCLAVE_REVIEW_DAYS = 180;

/** A detached, landlocked piece of one country lying wholly inside another. */
export interface Enclave {
  ownerId: NationId;
  surroundingId: NationId;
  regionIds: MesoRegionId[];
}

/**
 * Lists every enclave: a land piece of a country, cut off from its capital, with no coast,
 * whose every foreign land neighbour belongs to a single other country.
 *
 * @param world World to inspect.
 * @returns The enclaves, in a stable order.
 */
export function findEnclaves(world: WorldState): Enclave[] {
  const owners = getOwnerByMesoId(world), regions = getMesoById(world);
  const capitalByNation = new Map(world.nations.map((nation) => [nation.id, nation.capitalMesoId] as const));
  const seen = new Set<MesoRegionId>(), result: Enclave[] = [];
  for (const region of world.mesoRegions) {
    const ownerId = owners.get(region.id);
    if (!ownerId || region.type === "sea" || seen.has(region.id)) continue;
    // flood the owner's connected land piece
    const piece = [region.id];
    seen.add(region.id);
    let coastal = false;
    const outside = new Set<NationId>();
    for (let index = 0; index < piece.length; index++) {
      for (const neighbor of regions.get(piece[index])?.neighbors ?? []) {
        const next = regions.get(neighbor.id);
        if (!next) continue;
        if (next.type === "sea") { coastal = true; continue; }
        const nextOwner = owners.get(next.id);
        if (nextOwner !== ownerId) { if (nextOwner) outside.add(nextOwner); continue; }
        if (!seen.has(next.id)) { seen.add(next.id); piece.push(next.id); }
      }
    }
    if (coastal || outside.size !== 1 || piece.includes(capitalByNation.get(ownerId)!)) continue;
    result.push({ ownerId, surroundingId: [...outside][0], regionIds: piece });
  }
  return result;
}

/**
 * Twice a year, each country at peace with its neighbour gives up the enclaves that neighbour surrounds.
 * The player's own enclaves are kept, so the player never loses land without a decision.
 *
 * @param world World to update.
 * @returns Number of enclaves handed over.
 */
export function updateEnclaveAbsorption(world: WorldState): number {
  if (world.time.slowTick % daysToSlowTicks(ENCLAVE_REVIEW_DAYS) !== 0) return 0;
  const player = getManualGovernmentId(world);
  let absorbed = 0;
  for (const enclave of findEnclaves(world)) {
    if (enclave.ownerId === player || isAtWarWith(world, enclave.ownerId, enclave.surroundingId)) continue;
    if (!transferTerritories(world, [{ from: enclave.ownerId, to: enclave.surroundingId, regionIds: enclave.regionIds }], "agreement")) continue;
    absorbed++;
    recordSimulationEvent(world, { category: "diplomacy", nationIds: [enclave.ownerId, enclave.surroundingId],
      message: `${enclave.ownerId} handed its ${enclave.regionIds.length}-district enclave to ${enclave.surroundingId}, which surrounds it.` });
  }
  return absorbed;
}

/** True when the two countries fight each other in any war. */
function isAtWarWith(world: WorldState, a: NationId, b: NationId): boolean {
  return world.wars.some((war) => (war.nationAId === a && war.nationBId === b) || (war.nationAId === b && war.nationBId === a));
}
