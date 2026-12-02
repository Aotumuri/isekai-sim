// Development helper that gives a few nations busy ports so hubs, guilds and map rings can be checked immediately.
import { getCommerceState } from "./commerce-state";
import { isNationActive } from "./nation-active";
import { updateMerchantGuilds } from "./merchant-guilds";
import { HUB_FOUND_TRAFFIC, updateTradeHubs } from "./trade-hubs";
import { getDiplomacyState, getRelation, proposeTreaty } from "./diplomacy";
import { findTradeRoute, proposeResourceTrade } from "./international-trade";
import { getAdjacentNationPairs } from "./world-cache";
import type { WorldState } from "./world-state";

/**
 * Seeds heavy traffic in the capitals of the first nations and runs one hub and guild review.
 *
 * @param world World to seed.
 * @param count Number of nations that receive a hub.
 */
export function seedCommerceDemo(world: WorldState, count = 4): void {
  const state = getCommerceState(world);
  for (const nation of world.nations.filter(isNationActive).slice(0, count)) state.traffic.set(nation.capitalMesoId, HUB_FOUND_TRAFFIC * 3);
  updateTradeHubs(world);
  updateMerchantGuilds(world);
}

/**
 * Starts one real shipment between the first trading pair so shipment lines can be checked on the map.
 *
 * @param world World to seed.
 * @returns True when a shipment was dispatched.
 */
export function seedShipmentDemo(world: WorldState): boolean {
  for (const [aId, bId] of getAdjacentNationPairs(world)) {
    const a = world.nations.find((nation) => nation.id === aId), b = world.nations.find((nation) => nation.id === bId);
    if (!a || !b || !findTradeRoute(world, aId, bId)) continue;
    a.resources = { ...a.resources, steel: 200, fuel: 200 };
    b.resources = { ...b.resources, weapons: 200, fuel: 200 };
    const relation = getRelation(world, aId, bId);
    relation.opinion = 80; relation.trust = 80;
    getDiplomacyState(world).influenceByNationId.set(aId, 100);
    if (proposeTreaty(world, aId, bId, "trade") && proposeResourceTrade(world, aId, bId, "steel", 12, "weapons", 5)) return true;
  }
  return false;
}
