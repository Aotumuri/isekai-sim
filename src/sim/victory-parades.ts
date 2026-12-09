// Victory parades: a nation that wrings several districts from a rival in peace parades its army, lifting the people's spirits.
import { getDomesticUnrest } from "./domestic-unrest";
import { getNationName } from "./nation-identity";
import { recordEventMark } from "./outbreaks";
import { recordSimulationEvent } from "./simulation-settings";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** Districts a settlement must hand over to deserve a parade. */
export const PARADE_MIN_DISTRICTS = 3;

/** Unrest pressure a parade removes. */
export const PARADE_UNREST_RELIEF = 8;

/**
 * Holds a victory parade for a victor of a peace settlement that took enough land.
 *
 * @param world World to update.
 * @param victorId Nation that took the districts.
 * @param loserId Nation that gave them up.
 * @param districtCount Districts handed over in the settlement.
 * @returns True when a parade was held.
 */
export function holdVictoryParade(world: WorldState, victorId: NationId, loserId: NationId, districtCount: number): boolean {
  if (districtCount < PARADE_MIN_DISTRICTS) return false;
  const victor = world.nations.find((nation) => nation.id === victorId);
  if (!victor) return false;
  const unrest = getDomesticUnrest(world, victorId);
  unrest.pressure = Math.max(0, unrest.pressure - PARADE_UNREST_RELIEF);
  world.paradeCount = (world.paradeCount ?? 0) + 1;
  recordEventMark(world, { kind: "freecity", fromId: victor.capitalMesoId });
  recordSimulationEvent(world, { category: "military", nationIds: [victorId, loserId],
    message: `Victory parade: ${getNationName(world, victorId)} marches through its capital after taking ${districtCount} districts from ${getNationName(world, loserId)}.` });
  return true;
}
