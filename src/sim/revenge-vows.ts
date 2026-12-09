// Revenge vows: a nation forced to give up several districts swears to take them back, deepening its grievance against the victor.
import { getRelation } from "./diplomacy";
import { getNationName } from "./nation-identity";
import { recordEventMark } from "./outbreaks";
import { recordSimulationEvent } from "./simulation-settings";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** Districts a settlement must take from a nation to provoke a vow. */
export const VOW_MIN_DISTRICTS = 3;

/** Grievance a vow adds toward the victor. */
export const VOW_GRIEVANCE = 12;

/**
 * Makes the loser of a harsh settlement swear revenge on the victor.
 *
 * @param world World to update.
 * @param loserId Nation that gave up the districts.
 * @param victorId Nation that took them.
 * @param districtCount Districts handed over in the settlement.
 * @returns True when a vow was sworn.
 */
export function swearRevengeVow(world: WorldState, loserId: NationId, victorId: NationId, districtCount: number): boolean {
  if (districtCount < VOW_MIN_DISTRICTS) return false;
  const loser = world.nations.find((nation) => nation.id === loserId);
  if (!loser) return false;
  const relation = getRelation(world, loserId, victorId);
  relation.grievance = Math.min(100, relation.grievance + VOW_GRIEVANCE);
  world.vowCount = (world.vowCount ?? 0) + 1;
  recordEventMark(world, { kind: "resist", fromId: loser.capitalMesoId });
  recordSimulationEvent(world, { category: "diplomacy", nationIds: [loserId, victorId],
    message: `Revenge vow: ${getNationName(world, loserId)} swears to win back its lost lands from ${getNationName(world, victorId)}.` });
  return true;
}
