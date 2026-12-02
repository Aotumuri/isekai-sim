// Lets close trading partners form customs unions that waive hub tolls, and breaks them when ties sour.
import type { NationId } from "../worldgen/nation";
import { drawUnit, getCommerceState, pairKey, recordCommerceHeadline } from "./commerce-state";
import { getRelation } from "./diplomacy";
import { isNationActive } from "./nation-active";
import { isTradeEmbargoed } from "./trade-embargo";
import { findWar } from "./war-state";
import type { WorldState } from "./world-state";

/** Decaying trade volume and opinion a pair needs to form a union. */
export const UNION_MIN_VOLUME = 150;
export const UNION_MIN_OPINION = 40;

/** Yearly chance (fraction) that an eligible pair forms a union. */
export const UNION_CHANCE = 0.25;

/** Opinion below which a union breaks. */
export const UNION_BREAK_OPINION = 0;

/**
 * Forms customs unions between eligible trading partners and dissolves those at war, embargoed or estranged.
 *
 * @param world World to update.
 */
export function updateCustomsUnions(world: WorldState): void {
  const state = getCommerceState(world);
  const active = new Set(world.nations.filter(isNationActive).map(({ id }) => id));
  const ended = (a: NationId, b: NationId) => !active.has(a) || !active.has(b) || !!findWar(world.wars, a, b) || isTradeEmbargoed(world, a, b) ||
    getRelation(world, a, b).opinion < UNION_BREAK_OPINION;
  for (const key of [...state.customsUnions].sort()) {
    const [a, b] = key.split("|") as [NationId, NationId];
    if (!ended(a, b)) continue;
    state.customsUnions.delete(key);
    recordCommerceHeadline(world, "customs-union-ended", [a, b], [], `The customs union of ${a} and ${b} collapsed.`);
  }
  for (const [key, volume] of [...state.partnerVolume].sort(([x], [y]) => (x < y ? -1 : 1))) {
    if (volume < UNION_MIN_VOLUME || state.customsUnions.has(key)) continue;
    const [a, b] = key.split("|") as [NationId, NationId];
    if (!active.has(a) || !active.has(b) || ended(a, b) || getRelation(world, a, b).opinion < UNION_MIN_OPINION) continue;
    if (drawUnit(world, `union:${key}:${world.time.slowTick}`) >= UNION_CHANCE) continue;
    state.customsUnions.add(pairKey(a, b));
    recordCommerceHeadline(world, "customs-union", [a, b], [], `${a} and ${b} formed a customs union and trade toll-free.`);
  }
}
