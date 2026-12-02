// Development helper that gives a few nations busy ports so hubs, guilds and map rings can be checked immediately.
import { getCommerceState } from "./commerce-state";
import { isNationActive } from "./nation-active";
import { updateMerchantGuilds } from "./merchant-guilds";
import { HUB_FOUND_TRAFFIC, updateTradeHubs } from "./trade-hubs";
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
