// Lets friendly nations send envoys to the crowning of a new ruler, warming relations with the throne.
import { getRelation } from "./diplomacy";
import { isNationActive } from "./nation-active";
import type { NationId } from "../worldgen/nation";
import type { NationRuntime } from "./nation-runtime";
import { recordSimulationEvent } from "./simulation-settings";
import { buildWarAdjacency, isAtWar } from "./war-state";
import type { WorldState } from "./world-state";

/** Opinion a nation needs of the crowned throne before it sends envoys. */
export const CORONATION_MIN_OPINION = 25;

/** Most nations whose envoys attend one crowning. */
export const CORONATION_MAX_GUESTS = 2;

/** Opinion and trust the throne gains from each attending nation. */
export const CORONATION_OPINION_GAIN = 4;
export const CORONATION_TRUST_GAIN = 2;

/**
 * Sends envoys from the friendliest nations to a crowning and records the ceremony.
 *
 * @param world World to update.
 * @param host Nation whose new ruler is crowned.
 * @returns The ids of the nations that sent envoys.
 */
export function holdCoronation(world: WorldState, host: NationRuntime): NationId[] {
  const wars = buildWarAdjacency(world.wars);
  const guests = world.nations.filter((nation) => nation.id !== host.id && isNationActive(nation) && !isAtWar(nation.id, host.id, wars))
    .map((nation) => ({ nation, relation: getRelation(world, nation.id, host.id) }))
    .filter(({ relation }) => relation.opinion >= CORONATION_MIN_OPINION && !relation.crisis)
    .sort((a, b) => b.relation.opinion - a.relation.opinion || a.nation.id.localeCompare(b.nation.id))
    .slice(0, CORONATION_MAX_GUESTS);
  for (const { relation } of guests) {
    relation.opinion = Math.min(100, relation.opinion + CORONATION_OPINION_GAIN);
    relation.trust = Math.min(100, relation.trust + CORONATION_TRUST_GAIN);
  }
  if (!guests.length) return [];
  recordSimulationEvent(world, { category: "diplomacy", nationIds: [guests[0]!.nation.id, host.id],
    message: `Coronation: envoys of ${guests[0]!.nation.id} attended the crowning in ${host.id}${guests.length > 1 ? ` with ${guests.length - 1} other delegation` : ""}.` });
  return guests.map(({ nation }) => nation.id);
}
