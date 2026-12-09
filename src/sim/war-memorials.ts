// War memorials: when a long war finally ends, both exhausted nations raise a memorial to the fallen and their people find some peace.
import { getDomesticUnrest } from "./domestic-unrest";
import { getNationName } from "./nation-identity";
import { recordEventMark } from "./outbreaks";
import { recordSimulationEvent } from "./simulation-settings";
import { DAYS_PER_YEAR, fastTicksToDays } from "./time";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** Years a war must last before its end is marked by a memorial. */
export const MEMORIAL_MIN_YEARS = 2;

/** Unrest pressure the memorial lifts from each nation. */
export const MEMORIAL_UNREST_RELIEF = 5;

/**
 * Raises a memorial for a war that has just ended, when it lasted long enough.
 *
 * @param world World to update.
 * @param a One belligerent.
 * @param b The other belligerent.
 * @param startedAtFastTick Fast tick at which the war began.
 * @returns True when a memorial was raised.
 */
export function raiseWarMemorial(world: WorldState, a: NationId, b: NationId, startedAtFastTick: number): boolean {
  const years = Math.floor(fastTicksToDays(world.time.fastTick - startedAtFastTick) / DAYS_PER_YEAR);
  if (years < MEMORIAL_MIN_YEARS) return false;
  const first = world.nations.find((nation) => nation.id === a), second = world.nations.find((nation) => nation.id === b);
  if (!first || !second) return false;
  for (const id of [a, b]) {
    const unrest = getDomesticUnrest(world, id);
    unrest.pressure = Math.max(0, unrest.pressure - MEMORIAL_UNREST_RELIEF);
  }
  world.memorialCount = (world.memorialCount ?? 0) + 1;
  recordEventMark(world, { kind: "treaty", fromId: first.capitalMesoId, toId: second.capitalMesoId });
  recordSimulationEvent(world, { category: "diplomacy", nationIds: [a, b],
    message: `War memorial: ${getNationName(world, a)} and ${getNationName(world, b)} mourn the fallen after ${years} years of war.` });
  return true;
}
