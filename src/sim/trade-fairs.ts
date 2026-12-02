// Lets great trade hubs host fairs that warm relations with their trade partners and enrich the host.
import { drawUnit, getCommerceState, pairKey, recordCommerceHeadline } from "./commerce-state";
import { getRelation } from "./diplomacy";
import type { WorldState } from "./world-state";

/** Yearly chance (fraction) that a hub hosts a fair, and the traffic a hub needs. */
export const FAIR_CHANCE = 0.05;
export const FAIR_MIN_TRAFFIC = 120;

/** Cash and traffic the host gains, and the opinion each partner gains. */
export const FAIR_HOST_CASH = 20;
export const FAIR_TRAFFIC_BONUS = 30;
export const FAIR_OPINION = 5;

/**
 * Lets busy, unblockaded hubs host a fair once in a while.
 *
 * @param world World to update.
 */
export function updateTradeFairs(world: WorldState): void {
  const state = getCommerceState(world);
  for (const hub of [...state.hubs.values()].sort((a, b) => (a.regionId < b.regionId ? -1 : 1))) {
    if (hub.blockadedBy || hub.traffic < FAIR_MIN_TRAFFIC || drawUnit(world, `fair:${hub.regionId}:${world.time.slowTick}`) >= FAIR_CHANCE) continue;
    const host = world.nations.find((nation) => nation.id === hub.ownerId);
    if (host?.treasury) host.treasury.balance += FAIR_HOST_CASH;
    hub.traffic += FAIR_TRAFFIC_BONUS;
    state.traffic.set(hub.regionId, (state.traffic.get(hub.regionId) ?? 0) + FAIR_TRAFFIC_BONUS);
    for (const [key, volume] of state.partnerVolume) {
      if (volume <= 0 || !key.split("|").includes(hub.ownerId)) continue;
      const [a, b] = key.split("|") as [string, string];
      const partner = a === hub.ownerId ? b : a;
      if (pairKey(hub.ownerId, partner as never) !== key) continue;
      const relation = getRelation(world, hub.ownerId, partner as never);
      relation.opinion = Math.min(100, relation.opinion + FAIR_OPINION);
    }
    recordCommerceHeadline(world, "trade-fair", [hub.ownerId], [hub.name], `${hub.name} in ${hub.ownerId} hosted a great trade fair.`);
  }
}
