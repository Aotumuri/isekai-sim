// Turns busy ports and cities into trade hubs that levy tolls, earn income and can be blockaded.
import type { MesoRegionId } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";
import { PRICE_INTERVAL, createPlaceName, getCommerceState, isCommerceActive, pairKey, recordCommerceHeadline, type TradeHub } from "./commerce-state";
import { getRelation } from "./diplomacy";
import type { TradeDeal } from "./international-trade";
import { getTradeValue } from "./market-prices";
import { isNationActive } from "./nation-active";
import { isOperationalCombatShip } from "./maritime-escort";
import { getUnitCombatStrength } from "./unit-strength";
import { getMesoById, getNeighborsById, getOwnerByMesoId } from "./world-cache";
import type { WorldState } from "./world-state";

/** Decaying traffic a region needs to rise as a hub. */
export const HUB_FOUND_TRAFFIC = 80;

/** Traffic below which a hub fades. */
export const HUB_KEEP_TRAFFIC = 30;

/** Share of traffic that remains after a year. */
export const TRAFFIC_DECAY = 0.88;

/** Toll (percent) a new hub charges, and the highest toll an owner may levy. */
export const BASE_TOLL = 6;
export const MAX_TOLL = 25;

/** Toll at which a hike is announced as a headline. */
export const TOLL_ALERT = 15;

/** Yearly cash a hub earns its owner per point of traffic. */
export const HUB_INCOME_RATE = 0.06;

/** Trade volume with a blockaded hub's owner at which a partner resents the blockade. */
const BLOCKADE_PARTNER_VOLUME = 30;

/** Share of traffic that survives each quarter under blockade. */
const BLOCKADE_TRAFFIC_LOSS = 0.75;

function ownerOf(world: WorldState, regionId: MesoRegionId): NationId | undefined {
  return world.occupation.mesoById.get(regionId) ?? getOwnerByMesoId(world).get(regionId);
}

/**
 * Records a delivered trade: it feeds the traffic of both end ports and the pair's trade volume, and collects hub tolls.
 *
 * @param world World that owns the deal.
 * @param deal The delivered deal.
 */
export function recordTradeDelivery(world: WorldState, deal: TradeDeal): void {
  if (!isCommerceActive(world)) return;
  const state = getCommerceState(world);
  const value = Math.min(250, deal.offeredAmount * getTradeValue(world, deal.offeredResource));
  const ends: [MesoRegionId | undefined, NationId, NationId][] = [
    [deal.route.regionIds[0], deal.sellerId, deal.buyerId], [deal.route.regionIds.at(-1), deal.buyerId, deal.sellerId]];
  if (deal.offeredResource !== "cash") state.tradeFlow[deal.offeredResource] = (state.tradeFlow[deal.offeredResource] ?? 0) + deal.offeredAmount;
  state.partnerVolume.set(pairKey(deal.sellerId, deal.buyerId), (state.partnerVolume.get(pairKey(deal.sellerId, deal.buyerId)) ?? 0) + value);
  for (const [regionId, ownerId, payerId] of ends) {
    if (!regionId) continue;
    state.traffic.set(regionId, (state.traffic.get(regionId) ?? 0) + value);
    const hub = state.hubs.get(regionId);
    if (!hub || hub.ownerId !== ownerId || hub.blockadedBy || state.customsUnions.has(pairKey(ownerId, payerId))) continue;
    const owner = world.nations.find((nation) => nation.id === ownerId)?.treasury;
    const payer = world.nations.find((nation) => nation.id === payerId)?.treasury;
    const paid = Math.min(value * hub.tollPercent / 100, (payer?.balance ?? 0) - 10);
    if (!owner || !payer || paid <= 0) continue;
    payer.balance -= paid;
    owner.balance += paid;
    hub.tollsCollected += paid;
    const ledger = state.tollLedger.get(`${payerId}>${ownerId}`) ?? { paid: 0, count: 0 };
    state.tollLedger.set(`${payerId}>${ownerId}`, { paid: ledger.paid + paid, count: ledger.count + 1 });
    const relation = getRelation(world, payerId, ownerId);
    relation.grievance = Math.min(100, relation.grievance + Math.min(2, hub.tollPercent / 10));
    relation.opinion = Math.max(-100, relation.opinion - 0.5);
  }
}

/** Yearly local traffic a city, port or capital gains per point of regional population. */
export const LOCAL_TRADE_PER_POPULATION = 4;

/** Local market multipliers of ports and capitals. */
export const PORT_MARKET_FACTOR = 1.5;
export const CAPITAL_MARKET_FACTOR = 1.3;

/**
 * Adds the everyday trade of towns to their traffic, so hubs emerge even where few shipments are made.
 *
 * @param world World to update.
 */
export function addLocalMarketTraffic(world: WorldState): void {
  const state = getCommerceState(world);
  for (const region of world.mesoRegions) {
    if (!region.building) continue;
    const population = world.regionalPopulations?.get(region.id)?.size ?? 0;
    const owner = ownerOf(world, region.id);
    if (population <= 0 || !owner || state.hubs.get(region.id)?.blockadedBy) continue;
    if (!world.nations.some((nation) => nation.id === owner && isNationActive(nation))) continue;
    const factor = region.building === "port" ? PORT_MARKET_FACTOR : region.building === "capital" ? CAPITAL_MARKET_FACTOR : 1;
    state.traffic.set(region.id, (state.traffic.get(region.id) ?? 0) + population * LOCAL_TRADE_PER_POPULATION * factor);
  }
}

/**
 * Returns the hubs a nation owns.
 *
 * @param world World to read.
 * @param nationId Owner to look up.
 * @returns The owner's hubs, busiest first.
 */
export function getNationHubs(world: WorldState, nationId: NationId): TradeHub[] {
  return [...(world.commerce?.hubs.values() ?? [])].filter((hub) => hub.ownerId === nationId).sort((a, b) => b.traffic - a.traffic);
}

/**
 * Reviews hubs once a year: traffic decays, busy ports become hubs, quiet hubs fade, owners earn income and adjust tolls.
 *
 * @param world World to update.
 */
export function updateTradeHubs(world: WorldState): void {
  const state = getCommerceState(world);
  addLocalMarketTraffic(world);
  for (const [id, value] of state.traffic) value * TRAFFIC_DECAY < 1 ? state.traffic.delete(id) : state.traffic.set(id, value * TRAFFIC_DECAY);
  for (const [key, value] of state.partnerVolume) value * TRAFFIC_DECAY < 1 ? state.partnerVolume.delete(key) : state.partnerVolume.set(key, value * TRAFFIC_DECAY);
  state.tollLedger.clear();
  const active = world.nations.filter(isNationActive);
  const regions = getMesoById(world);
  for (const hub of [...state.hubs.values()]) {
    const owner = ownerOf(world, hub.regionId);
    const traffic = state.traffic.get(hub.regionId) ?? 0;
    const previous = hub.traffic;
    hub.traffic = traffic;
    hub.peakTraffic = Math.max(hub.peakTraffic, traffic);
    if (!owner || !active.some((nation) => nation.id === owner)) { state.hubs.delete(hub.regionId); continue; }
    if (owner !== hub.ownerId) {
      recordCommerceHeadline(world, "hub-captured", [owner, hub.ownerId], [hub.name], `${owner} seized the trade hub of ${hub.name} from ${hub.ownerId}.`);
      hub.ownerId = owner;
      hub.tollPercent = BASE_TOLL;
      delete hub.blockadedBy;
    }
    if (traffic < HUB_KEEP_TRAFFIC) {
      state.hubs.delete(hub.regionId);
      recordCommerceHeadline(world, "hub-faded", [hub.ownerId], [hub.name], `${hub.name} in ${hub.ownerId} has lost its trade and is no longer a hub.`);
      continue;
    }
    const treasury = world.nations.find((nation) => nation.id === hub.ownerId)?.treasury;
    if (treasury) treasury.balance += traffic * HUB_INCOME_RATE;
    const toll = traffic > previous * 1.05 ? Math.min(MAX_TOLL, hub.tollPercent + 1.5) : traffic < previous * 0.9 ? Math.max(BASE_TOLL - 2, hub.tollPercent - 1.5) : hub.tollPercent;
    if (hub.tollPercent < TOLL_ALERT && toll >= TOLL_ALERT) {
      recordCommerceHeadline(world, "toll-hike", [hub.ownerId], [hub.name, String(Math.round(toll))], `${hub.ownerId} raised the tolls of ${hub.name} to ${Math.round(toll)}%.`);
    }
    hub.tollPercent = toll;
  }
  const cap = Math.max(2, Math.floor(active.length / 3) + 1);
  const candidates = [...state.traffic].filter(([id, traffic]) => traffic >= HUB_FOUND_TRAFFIC && !state.hubs.has(id) && regions.get(id)?.building)
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  for (const [regionId, traffic] of candidates) {
    if (state.hubs.size >= cap) break;
    const owner = ownerOf(world, regionId);
    if (!owner || !active.some((nation) => nation.id === owner)) continue;
    const name = createPlaceName(world, regionId);
    state.hubs.set(regionId, { regionId, ownerId: owner, name, traffic, peakTraffic: traffic, tollPercent: BASE_TOLL, tollsCollected: 0, foundedSlowTick: world.time.slowTick });
    recordCommerceHeadline(world, "hub-rose", [owner], [name], `${name} in ${owner} has risen as a great trade hub.`);
  }
}

/** Makes the hub's trade partners resent the blockader, which strangles their commerce too. */
function chargeBlockadeGrievances(world: WorldState, hub: TradeHub): void {
  const state = getCommerceState(world);
  const blockader = hub.blockadedBy!;
  for (const nation of world.nations) {
    if (nation.id === blockader || nation.id === hub.ownerId || !isNationActive(nation)) continue;
    if ((state.partnerVolume.get(pairKey(nation.id, hub.ownerId)) ?? 0) < BLOCKADE_PARTNER_VOLUME) continue;
    if (world.wars.some((war) => (war.nationAId === nation.id && war.nationBId === blockader) || (war.nationBId === nation.id && war.nationAId === blockader))) continue;
    const relation = getRelation(world, nation.id, blockader);
    relation.grievance = Math.min(100, relation.grievance + 5);
    relation.tension = Math.min(100, relation.tension + 3);
    const key = `${nation.id}>${blockader}`;
    const entry = state.tollLedger.get(key) ?? { paid: 0, count: 0 };
    state.tollLedger.set(key, { paid: entry.paid, count: entry.count + 1 });
  }
}

/**
 * Checks every quarter whether enemy fleets blockade a hub, strangling its traffic.
 *
 * @param world World to update.
 */
export function updateBlockades(world: WorldState): void {
  const state = getCommerceState(world);
  if (!state.hubs.size || world.time.slowTick % PRICE_INTERVAL !== 0) return;
  const regions = getMesoById(world), neighbors = getNeighborsById(world);
  for (const hub of state.hubs.values()) {
    const enemies = new Set<NationId>();
    for (const war of world.wars) {
      if (war.nationAId === hub.ownerId) enemies.add(war.nationBId);
      else if (war.nationBId === hub.ownerId) enemies.add(war.nationAId);
    }
    const waters = new Set<MesoRegionId>([hub.regionId, ...(neighbors.get(hub.regionId) ?? []).filter((id) => regions.get(id)?.type === "sea")]);
    const strength = new Map<NationId, number>();
    for (const unit of world.units) {
      if (!waters.has(unit.regionId) || !isOperationalCombatShip(unit) || unit.combatPower <= 0) continue;
      strength.set(unit.nationId, (strength.get(unit.nationId) ?? 0) + getUnitCombatStrength(unit));
    }
    let blockader: NationId | undefined, hostile = 0;
    for (const enemy of enemies) if ((strength.get(enemy) ?? 0) > hostile) { hostile = strength.get(enemy)!; blockader = enemy; }
    const blockaded = !!blockader && hostile > (strength.get(hub.ownerId) ?? 0) * 1.2;
    if (blockaded && !hub.blockadedBy) {
      hub.blockadedBy = blockader;
      recordCommerceHeadline(world, "blockade-began", [blockader!, hub.ownerId], [hub.name], `${blockader} blockaded ${hub.name}, the trade hub of ${hub.ownerId}.`);
    } else if (!blockaded && hub.blockadedBy) {
      recordCommerceHeadline(world, "blockade-lifted", [hub.ownerId, hub.blockadedBy], [hub.name], `The blockade of ${hub.name} was lifted.`);
      delete hub.blockadedBy;
    }
    if (hub.blockadedBy) {
      chargeBlockadeGrievances(world, hub);
      hub.traffic *= BLOCKADE_TRAFFIC_LOSS;
      state.traffic.set(hub.regionId, (state.traffic.get(hub.regionId) ?? 0) * BLOCKADE_TRAFFIC_LOSS);
    }
  }
}
