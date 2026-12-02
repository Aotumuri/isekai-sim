// Lets friendly land neighbors send cash to a nation struck by a natural disaster.
import { relationKey } from "./diplomacy";
import { isNationActive } from "./nation-active";
import { recordSimulationEvent } from "./simulation-settings";
import { getAdjacentNationPairs } from "./world-cache";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** Opinion a neighbor needs to send relief. */
export const RELIEF_MIN_OPINION = 20;

/** Cash each donor sends. */
export const RELIEF_CASH = 30;

/** Treasury a donor must keep after giving. */
export const RELIEF_DONOR_RESERVE = 100;

/** Donors that may help one disaster. */
export const RELIEF_MAX_DONORS = 2;

/**
 * Sends relief cash from friendly, solvent land neighbors to a disaster victim.
 *
 * @param world World to update.
 * @param victimId Nation struck by the disaster.
 * @returns The ids of the nations that sent relief.
 */
export function sendDisasterRelief(world: WorldState, victimId: NationId): NationId[] {
  const victim = world.nations.find((nation) => nation.id === victimId);
  if (!victim?.treasury) return [];
  const donors: NationId[] = [];
  for (const [a, b] of getAdjacentNationPairs(world)) {
    const otherId = a === victimId ? b : b === victimId ? a : null;
    if (otherId === null || donors.length >= RELIEF_MAX_DONORS) continue;
    const donor = world.nations.find((nation) => nation.id === otherId);
    if (!donor?.treasury || !isNationActive(donor) || donor.treasury.balance < RELIEF_DONOR_RESERVE + RELIEF_CASH) continue;
    if ((world.diplomacy?.relations.get(relationKey(victimId, otherId))?.opinion ?? 0) < RELIEF_MIN_OPINION) continue;
    donor.treasury.balance -= RELIEF_CASH;
    victim.treasury.balance += RELIEF_CASH;
    donors.push(otherId);
    recordSimulationEvent(world, { category: "diplomacy", nationIds: [otherId, victimId],
      message: `Disaster relief: ${otherId} sent ${RELIEF_CASH} cash to ${victimId}.` });
  }
  return donors;
}
