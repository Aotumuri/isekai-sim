// Lets raiders plunder unescorted shipments at sea, so sea routes carry real risk.
import { PRICE_INTERVAL, drawUnit, getCommerceState, isCommerceActive, recordCommerceHeadline } from "./commerce-state";
import { getInternationalTradeState } from "./international-trade";
import { isOperationalCombatShip } from "./maritime-escort";
import type { WorldState } from "./world-state";

/** Chance per sea region of a route and quarter that raiders strike an unescorted shipment. */
export const RAID_CHANCE_PER_REGION = 0.01;

/** Highest chance per quarter for one shipment. */
export const RAID_CHANCE_CEILING = 0.25;

/** Share of the piracy chance that remains when a warship of either trader sails along the route. */
export const ESCORT_RISK_SHARE = 0.2;

/**
 * Rolls raids for every maritime shipment in transit once per quarter; a plundered shipment is lost with its cargo.
 *
 * @param world World to update.
 */
export function updateSeaRaids(world: WorldState): void {
  if (!isCommerceActive(world) || !world.internationalTrade || world.time.slowTick % PRICE_INTERVAL !== 0) return;
  const state = getCommerceState(world);
  for (const deal of getInternationalTradeState(world).deals) {
    if (deal.status !== "in-transit" || !deal.route.maritime) continue;
    const sea = new Set(deal.route.regionIds.slice(1, -1));
    const escorted = world.units.some((unit) => sea.has(unit.regionId) && isOperationalCombatShip(unit) && (unit.nationId === deal.sellerId || unit.nationId === deal.buyerId));
    const chance = Math.min(RAID_CHANCE_CEILING, sea.size * RAID_CHANCE_PER_REGION) * (escorted ? ESCORT_RISK_SHARE : 1);
    if (drawUnit(world, `raiders:${deal.id}:${world.time.slowTick}`) >= chance) continue;
    deal.status = "returned";
    state.raidLosses += 1;
    recordCommerceHeadline(world, "shipment-raided", [deal.sellerId, deal.buyerId], [deal.offeredResource],
      `Raiders plundered a ${deal.offeredResource} shipment from ${deal.sellerId} to ${deal.buyerId}.`);
  }
}
