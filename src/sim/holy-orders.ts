// Lets nations with a strong state faith found a holy order that tithes their treasury, calms unrest and donates war chests.
import { getDomesticUnrest } from "./domestic-unrest";
import { isNationActive } from "./nation-active";
import { identityHash } from "./nation-identity";
import { getStateReligion } from "./religions";
import { getWarDeclarationMode, hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** A holy order bound to one nation and its state faith. */
export interface HolyOrder {
  nationId: NationId;
  religionId: string;
  name: string;
  /** Strength from 1 to {@link MAX_ORDER_STRENGTH}. */
  strength: number;
  foundedSlowTick: number;
}

/** Slow ticks between order reviews and the offset within the year. */
export const ORDER_REVIEW_INTERVAL = 36;
export const ORDER_REVIEW_OFFSET = 21;
/** Zeal a faith needs for its nation to found an order, the districts the nation needs and the yearly chance (percent). */
export const ORDER_MIN_ZEAL = 50;
export const ORDER_MIN_DISTRICTS = 3;
export const ORDER_FOUNDING_PERCENT = 5;
/** Treasury a nation needs to found an order, the strength a new order starts with and the slow ticks before a nation that lost an order may found another. */
export const ORDER_FOUNDING_TREASURY = 150;
export const ORDER_INITIAL_STRENGTH = 3;
export const ORDER_COOLDOWN = 360;
/** Largest order strength. */
export const MAX_ORDER_STRENGTH = 10;
/** Yearly tithe the nation pays, the treasury it must keep to pay it, and the unrest relief per strength point. */
export const ORDER_TITHE = 8;
export const ORDER_TITHE_RESERVE = 80;
export const ORDER_UNREST_RELIEF = 0.8;
/** War chest per strength point the order donates each year while its nation is at war. */
export const ORDER_WAR_CHEST = 2;

/**
 * Lists the holy orders of the world.
 *
 * @param world World to read.
 * @returns Orders, possibly empty.
 */
export function getHolyOrders(world: WorldState): HolyOrder[] {
  return world.holyOrders ??= [];
}

/**
 * Reviews holy orders once a year: nations found them, tithe them, and lose them with their faith.
 *
 * @param world World to update.
 */
export function updateHolyOrders(world: WorldState): void {
  if (getWarDeclarationMode(world) !== "diplomacy" || !hasPoliticalTurbulence(world) || world.time.slowTick === 0 ||
    world.time.slowTick % ORDER_REVIEW_INTERVAL !== ORDER_REVIEW_OFFSET) return;
  const orders = getHolyOrders(world);
  const cooldowns = world.holyOrderCooldowns ??= new Map();
  for (const order of [...orders]) {
    const nation = world.nations.find((item) => item.id === order.nationId);
    const faith = nation && isNationActive(nation) ? getStateReligion(world, nation.id) : undefined;
    if (!nation || !faith || faith.id !== order.religionId) {
      orders.splice(orders.indexOf(order), 1); cooldowns.set(order.nationId, world.time.slowTick);
      if (nation) recordSimulationEvent(world, { category: "politics", nationIds: [nation.id], message: `Holy order disbanded: ${order.name} is dissolved in ${nation.id}.` });
      continue;
    }
    const paid = !!nation.treasury && nation.treasury.balance >= ORDER_TITHE_RESERVE;
    if (paid) nation.treasury!.balance -= ORDER_TITHE;
    order.strength = Math.max(0, Math.min(MAX_ORDER_STRENGTH, order.strength + (paid ? 1 : -1)));
    if (order.strength === 0) {
      orders.splice(orders.indexOf(order), 1); cooldowns.set(order.nationId, world.time.slowTick);
      recordSimulationEvent(world, { category: "politics", nationIds: [nation.id], message: `Holy order disbanded: ${order.name} is dissolved in ${nation.id}.` });
      continue;
    }
    const unrest = getDomesticUnrest(world, nation.id);
    unrest.pressure = Math.max(0, unrest.pressure - order.strength * ORDER_UNREST_RELIEF);
    if (nation.treasury && world.wars.some((war) => war.nationAId === nation.id || war.nationBId === nation.id)) {
      nation.treasury.balance += order.strength * ORDER_WAR_CHEST;
      if (order.strength >= 5 && identityHash(`${world.worldSeed ?? 0}:${nation.id}:knights:${world.time.slowTick}`) % 100 < 30) {
        recordSimulationEvent(world, { category: "military", nationIds: [nation.id], message: `Holy order rides: ${order.name} funds the war of ${nation.id}.` });
      }
    }
  }
  for (const nation of world.nations) {
    if (!isNationActive(nation) || orders.some((order) => order.nationId === nation.id) || nation.macroRegionIds.length < ORDER_MIN_DISTRICTS ||
      (nation.treasury?.balance ?? 0) < ORDER_FOUNDING_TREASURY || world.time.slowTick - (cooldowns.get(nation.id) ?? -Infinity) < ORDER_COOLDOWN) continue;
    const faith = getStateReligion(world, nation.id);
    if (!faith || faith.zeal < ORDER_MIN_ZEAL || faith.extinctYear !== undefined) continue;
    if (identityHash(`${world.worldSeed ?? 0}:${nation.id}:order:${world.time.slowTick}`) % 100 >= ORDER_FOUNDING_PERCENT) continue;
    const name = `Order of ${faith.name}`;
    orders.push({ nationId: nation.id, religionId: faith.id, name, strength: ORDER_INITIAL_STRENGTH, foundedSlowTick: world.time.slowTick });
    recordSimulationEvent(world, { category: "politics", nationIds: [nation.id], message: `Holy order founded: ${nation.id} raises the ${name}.` });
  }
}
