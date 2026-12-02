// Runs the commerce systems: quarterly prices, blockades and mercenary reinforcement, and the yearly hub, cycle, guild and mercenary reviews.
import { COMMERCE_YEAR, getCommerceState, isCommerceActive } from "./commerce-state";
import { updateCustomsUnions } from "./customs-unions";
import { updateEconomicCycles } from "./economic-cycles";
import { updateSeaRaids } from "./sea-raids";
import { updateMarketPrices } from "./market-prices";
import { reinforceWithMercenaries, updateMercenaries } from "./mercenaries";
import { updateMerchantGuilds } from "./merchant-guilds";
import { updateStateLoans } from "./state-loans";
import { updateTradeFairs } from "./trade-fairs";
import { updateTradeDisputes } from "./trade-disputes";
import { updateBlockades, updateTradeHubs } from "./trade-hubs";
import type { WorldState } from "./world-state";

/**
 * Advances the commerce systems by one slow tick.
 *
 * @param world World to update.
 */
export function updateCommerce(world: WorldState): void {
  if (!isCommerceActive(world)) return;
  const state = getCommerceState(world);
  updateMarketPrices(world);
  updateBlockades(world);
  updateSeaRaids(world);
  reinforceWithMercenaries(world);
  if (world.time.slowTick === 0 || world.time.slowTick % COMMERCE_YEAR !== 0 || state.lastYearTick === world.time.slowTick) return;
  state.lastYearTick = world.time.slowTick;
  // Disputes read the toll ledger before the hub review clears it.
  updateTradeDisputes(world);
  updateTradeHubs(world);
  updateCustomsUnions(world);
  updateEconomicCycles(world);
  updateMerchantGuilds(world);
  updateStateLoans(world);
  updateTradeFairs(world);
  updateMercenaries(world);
}
