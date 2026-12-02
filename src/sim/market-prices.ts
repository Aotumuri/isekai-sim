// Floats commodity prices on a world market that reacts to wars, harvests and random supply shocks.
import { getHarvestWeather, getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { TRADE_RESOURCE_VALUES, type TradeResource } from "./international-trade";
import { PRICE_INTERVAL, PRICED_RESOURCES, drawUnit, getCommerceState, isCommerceActive, recordCommerceHeadline, type PricedResource } from "./commerce-state";
import type { WorldState } from "./world-state";

/** Multiplier at which a price is announced as a surge. */
export const SURGE_LEVEL = 1.6;

/** Multiplier at which a price is announced as a crash. */
export const CRASH_LEVEL = 0.65;

/** Number of quarterly multipliers kept per commodity. */
export const PRICE_HISTORY = 24;

/** Chance per quarter and commodity that a supply shock begins. */
const SHOCK_CHANCE = 0.015;

/** Slow ticks between two price headlines, so market news stays an occasional event (two years). */
export const PRICE_HEADLINE_COOLDOWN = 72;

/**
 * Returns the current market multiplier of a resource.
 *
 * @param world World whose market is read.
 * @param resource Resource to price.
 * @returns 1 for cash and while commerce has not started, otherwise the floating multiplier.
 */
export function getPriceMultiplier(world: WorldState, resource: TradeResource): number {
  if (resource === "cash") return 1;
  return world.commerce?.prices[resource as PricedResource]?.multiplier ?? 1;
}

/**
 * Returns the current value of one unit of a resource in cash.
 *
 * @param world World whose market is read.
 * @param resource Resource to value.
 * @returns The base value times the market multiplier.
 */
export function getTradeValue(world: WorldState, resource: TradeResource): number {
  return TRADE_RESOURCE_VALUES[resource] * getPriceMultiplier(world, resource);
}

/** Units delivered in a quarter that lift a price by one tenth, and the ceiling of that lift. */
const FLOW_PER_TENTH = 40;
const FLOW_CEILING = 0.3;

/** Price lift per blockaded hub, and its ceiling. */
const BLOCKADE_LIFT = 0.1;
const BLOCKADE_CEILING = 0.4;

function getDemandPressure(world: WorldState, resource: PricedResource, wars: number, droughtShare: number): number {
  switch (resource) {
    case "weapons": return Math.min(0.8, wars * 0.06);
    case "fuel": return Math.min(0.5, wars * 0.04);
    case "steel": return Math.min(0.4, wars * 0.03);
    case "food": return droughtShare * 1.6;
    default: return 0;
  }
}

/**
 * Updates every commodity price once per quarter and announces surges and crashes.
 *
 * @param world World to update.
 */
export function updateMarketPrices(world: WorldState): void {
  if (!isCommerceActive(world) || world.time.slowTick % PRICE_INTERVAL !== 0) return;
  const state = getCommerceState(world);
  if (state.lastPriceTick === world.time.slowTick) return;
  state.lastPriceTick = world.time.slowTick;
  const active = world.nations.filter(isNationActive);
  const year = getWeatherYear(world);
  const droughts = active.filter((nation) => getHarvestWeather(world, nation.id, year) === "drought").length;
  const droughtShare = active.length ? droughts / active.length : 0;
  const blockaded = [...state.hubs.values()].filter((hub) => hub.blockadedBy).length;
  const blockadeLift = Math.min(BLOCKADE_CEILING, blockaded * BLOCKADE_LIFT);
  for (const resource of PRICED_RESOURCES) {
    const price = state.prices[resource];
    // Heavy buying lifts a price; blockades squeeze every supply.
    const demandLift = Math.min(FLOW_CEILING, (state.tradeFlow[resource] ?? 0) / FLOW_PER_TENTH * 0.1);
    state.tradeFlow[resource] = 0;
    if (price.shock && --price.shock.quartersLeft <= 0) delete price.shock;
    if (!price.shock && drawUnit(world, `shock:${resource}:${world.time.slowTick}`) < SHOCK_CHANCE) {
      price.shock = { delta: drawUnit(world, `shockdir:${resource}:${world.time.slowTick}`) < 0.5 ? 0.9 : -0.45, quartersLeft: 6 };
    }
    const target = 1 + getDemandPressure(world, resource, world.wars.length, droughtShare) + (price.shock?.delta ?? 0) + demandLift + blockadeLift;
    const noise = (drawUnit(world, `noise:${resource}:${world.time.slowTick}`) - 0.5) * 0.08;
    price.multiplier = Math.min(3.5, Math.max(0.35, price.multiplier + (target - price.multiplier) * 0.3 + noise));
    price.history.push(price.multiplier);
    if (price.history.length > PRICE_HISTORY) price.history.shift();
    const quiet = world.time.slowTick - state.lastPriceHeadlineTick >= PRICE_HEADLINE_COOLDOWN;
    if (!price.alert && price.multiplier >= SURGE_LEVEL) {
      price.alert = "surge";
      if (quiet) state.lastPriceHeadlineTick = world.time.slowTick;
      if (quiet) recordCommerceHeadline(world, "price-surge", [], [resource, price.multiplier.toFixed(1)], `Prices surged: ${resource} now costs ${price.multiplier.toFixed(1)}x.`);
    } else if (!price.alert && price.multiplier <= CRASH_LEVEL) {
      price.alert = "crash";
      if (quiet) state.lastPriceHeadlineTick = world.time.slowTick;
      if (quiet) recordCommerceHeadline(world, "price-crash", [], [resource, price.multiplier.toFixed(1)], `Prices crashed: ${resource} now costs ${price.multiplier.toFixed(1)}x.`);
    } else if ((price.alert === "surge" && price.multiplier < 1.3) || (price.alert === "crash" && price.multiplier > 0.85)) delete price.alert;
  }
}
