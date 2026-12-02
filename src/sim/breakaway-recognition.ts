// Lets the rivals of a nation recognize the breakaway state that left it, warming ties with the newcomer.
import { getRelation } from "./diplomacy";
import { isNationActive } from "./nation-active";
import type { NationRuntime } from "./nation-runtime";
import { recordSimulationEvent } from "./simulation-settings";
import type { WorldState } from "./world-state";

/** Opinion toward the parent below which a nation recognizes its breakaway state. */
export const RECOGNITION_RIVALRY = -10;

/** Opinion a recognizing nation gains toward the new state. */
export const RECOGNITION_OPINION = 25;

/** Most recognitions announced (and granted) per breakaway. */
export const MAX_RECOGNIZERS = 2;

/**
 * Has the parent's most hostile rivals recognize a freshly founded breakaway state.
 *
 * @param world World to update.
 * @param parent Nation the state broke away from.
 * @param breakaway The new nation.
 * @returns Ids of the nations that recognized it, harshest rival first.
 */
export function recognizeBreakawayState(world: WorldState, parent: NationRuntime, breakaway: NationRuntime): string[] {
  const rivals = world.nations
    .filter((nation) => nation.id !== parent.id && nation.id !== breakaway.id && isNationActive(nation))
    .map((nation) => ({ nation, opinion: getRelation(world, nation.id, parent.id).opinion }))
    .filter(({ opinion }) => opinion <= RECOGNITION_RIVALRY)
    .sort((a, b) => a.opinion - b.opinion || a.nation.id.localeCompare(b.nation.id))
    .slice(0, MAX_RECOGNIZERS);
  for (const { nation } of rivals) {
    const relation = getRelation(world, nation.id, breakaway.id);
    relation.opinion = Math.min(100, relation.opinion + RECOGNITION_OPINION);
    recordSimulationEvent(world, { category: "diplomacy", nationIds: [nation.id, breakaway.id, parent.id],
      message: `Recognition: ${nation.id} recognizes ${breakaway.id} against ${parent.id}.` });
  }
  return rivals.map(({ nation }) => nation.id);
}
