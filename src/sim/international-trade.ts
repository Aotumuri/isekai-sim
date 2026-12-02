import { getManualGovernmentId } from "./player-nation";
import { isStrategicResource } from "../data/strategic-resources";
import { isTradeEmbargoed } from "./trade-embargo";
import { exchangePortPopulation } from "./population-migration";
import { areFactionPartners } from "./factions";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";
import { getDiplomacyState, getRelation, hasTreaty } from "./diplomacy";
import { isOperationalCombatShip } from "./maritime-escort";
import { buildNavalPositioningRoute } from "./naval-pathfinding";
import { isNationActive } from "./nation-active";
import type { NationRuntime } from "./nation-runtime";
import { getWarDeclarationMode, recordSimulationEvent } from "./simulation-settings";
import { isNationRegionSupplied } from "./supply-assessment";
import { getMesoById, getNeighborsById, getOwnerByMesoId, getPortTargetsByNation } from "./world-cache";
import { buildWarAdjacency, isAtWar } from "./war-state";
import { getUnitCombatStrength } from "./unit-strength";
import type { WorldState } from "./world-state";
import { INDUSTRIAL_RESOURCES, type IndustrialResource } from "./resource-planning";
import { updateIndustrialProcurement } from "./industrial-procurement";
import { getTradeValue } from "./market-prices";
import { recordTradeDelivery } from "./trade-hubs";

export const TRADE_RESOURCES = [...INDUSTRIAL_RESOURCES, "food", "cash"] as const;
export type TradeResource = typeof TRADE_RESOURCES[number];
export interface TradeRoute { regionIds: MesoRegionId[]; maritime: boolean }
export interface TradeDeal {
  id: string; sellerId: NationId; buyerId: NationId;
  offeredResource: TradeResource; requestedResource: TradeResource;
  offeredAmount: number; requestedAmount: number; route: TradeRoute;
  humanitarian?: boolean;
  /** True when starving-nation relief was sent without a trade agreement. */
  emergency?: boolean;
  industrialPurchase?: true;
  rerouted?: boolean;
  arrivesAtSlowTick: number; status: "in-transit" | "delivered" | "returned";
}
export interface InternationalTradeState {
  deals: TradeDeal[]; nextDealNumber: number; lastSlowTick: number; lastAISlowTick: number;
  delivered: number; returned: number; fuelSpent: number;
  procurement?: {
    lastReview: number;
    attempted: number;
    dispatched: number;
    delivered: number;
    returned: number;
    paid: number;
    quantities: Partial<Record<IndustrialResource, number>>;
    retryAfter: Map<string, number>;
  };
}
export function getInternationalTradeState(world: WorldState): InternationalTradeState {
  return world.internationalTrade ??= { deals: [], nextDealNumber: 0, lastSlowTick: -1,
    lastAISlowTick: -20, delivered: 0, returned: 0, fuelSpent: 0 };
}
export function changeResource(nation: NationRuntime, resource: typeof INDUSTRIAL_RESOURCES[number], amount: number): void {
  nation.resources[resource] = (nation.resources[resource] ?? 0) + amount;
  nation.resourceFlow.delta[resource] = (nation.resourceFlow.delta[resource] ?? 0) + amount;
  if (amount >= 0) nation.resourceFlow.income[resource] = (nation.resourceFlow.income[resource] ?? 0) + amount;
  else nation.resourceFlow.usage[resource] = (nation.resourceFlow.usage[resource] ?? 0) - amount;
}
export function getTradeStock(nation: NationRuntime, resource: TradeResource): number {
  if (resource === "food") return nation.food?.stock ?? 0;
  if (resource === "cash") return nation.treasury?.balance ?? 0;
  return nation.resources[resource] ?? 0;
}

function changeTradeStock(nation: NationRuntime, resource: TradeResource, amount: number): void {
  if (resource === "food") { if (nation.food) nation.food.stock += amount; }
  else if (resource === "cash") { if (nation.treasury) nation.treasury.balance += amount; }
  else changeResource(nation, resource, amount);
}

export function resourceReserve(nation: NationRuntime, resource: TradeResource): number {
  if (resource === "food") return (nation.food?.demand ?? 0) * (nation.food?.protectGrainExports ? 6 : 2);
  if (resource === "cash") return 10;
  return resource === "fuel" ? Math.max(20, (nation.resourceFlow.industry?.fuelDemand ?? nation.resourceFlow.fuelUpkeepDemand ?? nation.resourceFlow.usage.fuel) * 5)
    : resource === "weapons" ? 25 : isStrategicResource(resource) ? 6 : 20;
}

/** Civilian trade charters have their own fuel cost; they do not steal military transports. */
export function findTradeRoute(world: WorldState, a: NationId, b: NationId): TradeRoute | null {
  const first = world.nations.find((nation) => nation.id === a && isNationActive(nation));
  const second = world.nations.find((nation) => nation.id === b && isNationActive(nation));
  return first && second ? findTradeRouteBetween(world, first, second) : null;
}

function findTradeRouteBetween(world: WorldState, first: NationRuntime, second: NationRuntime): TradeRoute | null {
  const a = first.id, b = second.id;
  if (a === b || isTradeEmbargoed(world, a, b) || isAtWar(a, b, buildWarAdjacency(world.wars))) return null;
  if (!isNationRegionSupplied(world, a, first.capitalMesoId) || !isNationRegionSupplied(world, b, second.capitalMesoId)) return null;
  const regions = getMesoById(world), neighbors = getNeighborsById(world), owners = getOwnerByMesoId(world);
  const owner = (id: MesoRegionId) => world.occupation.mesoById.get(id) ?? owners.get(id);
  const queue = [first.capitalMesoId], previous = new Map<MesoRegionId, MesoRegionId | null>([[first.capitalMesoId, null]]);
  for (let index = 0; index < queue.length && !previous.has(second.capitalMesoId); index += 1) {
    for (const next of neighbors.get(queue[index]!) ?? []) {
      if (previous.has(next) || regions.get(next)?.type === "sea" || (owner(next) !== a && owner(next) !== b)) continue;
      previous.set(next, queue[index]!); queue.push(next);
    }
  }
  if (previous.has(second.capitalMesoId)) {
    const path: MesoRegionId[] = [];
    for (let id: MesoRegionId | null = second.capitalMesoId; id; id = previous.get(id) ?? null) path.push(id);
    return { regionIds: path.reverse(), maritime: false };
  }
  const ports = getPortTargetsByNation(world);
  let best: MesoRegionId[] | null = null;
  for (const source of ports.get(a) ?? []) {
    if (!isNationRegionSupplied(world, a, source)) continue;
    for (const destination of ports.get(b) ?? []) {
      if (!isNationRegionSupplied(world, b, destination)) continue;
      const path = buildNavalPositioningRoute(world, source, [destination]);
      if (path.length < 3 || path.slice(1, -1).some((id) => regions.get(id)?.type !== "sea")) continue;
      const route = { regionIds: path, maritime: true };
      if (isTradeRouteOpen(world, a, b, route) && (!best || path.length < best.length)) best = path;
    }
  }
  return best ? { regionIds: best, maritime: true } : null;
}

export function isTradeRouteOpen(world: WorldState, a: NationId, b: NationId, route: TradeRoute): boolean {
  const wars = buildWarAdjacency(world.wars), regions = getMesoById(world), owners = getOwnerByMesoId(world);
  if (isTradeEmbargoed(world, a, b) || isAtWar(a, b, wars) || route.regionIds.length < 2) return false;
  const owner = (id: MesoRegionId) => world.occupation.mesoById.get(id) ?? owners.get(id);
  if (owner(route.regionIds[0]!) !== a || owner(route.regionIds.at(-1)!) !== b) return false;
  if (!isNationRegionSupplied(world, a, route.regionIds[0]!) || !isNationRegionSupplied(world, b, route.regionIds.at(-1)!)) return false;
  if (route.maritime && (regions.get(route.regionIds[0]!)?.building !== "port" || regions.get(route.regionIds.at(-1)!)?.building !== "port")) return false;
  for (let index = 0; index < route.regionIds.length; index += 1) {
    const id = route.regionIds[index]!;
    if (!regions.has(id) || (index > 0 && !(getNeighborsById(world).get(route.regionIds[index - 1]!) ?? []).includes(id))) return false;
    if (!route.maritime && regions.get(id)?.type === "sea") return false;
    if (route.maritime && index > 0 && index < route.regionIds.length - 1 && regions.get(id)?.type !== "sea") return false;
    if (regions.get(id)?.type !== "sea") {
      if (owner(id) !== a && owner(id) !== b) return false;
      continue;
    }
    const local = world.units.filter((unit) => unit.regionId === id && isOperationalCombatShip(unit) && unit.combatPower > 0);
    const hostile = local.filter((unit) => isAtWar(a, unit.nationId, wars) || isAtWar(b, unit.nationId, wars))
      .reduce((sum, unit) => sum + getUnitCombatStrength(unit), 0);
    const escort = local.filter((unit) => unit.nationId === a || unit.nationId === b)
      .reduce((sum, unit) => sum + getUnitCombatStrength(unit), 0);
    if (hostile > escort) return false;
  }
  return true;
}

export const TRADE_RESOURCE_VALUES: Record<TradeResource, number> = { steel: 1, fuel: 1.4, weapons: 2.4, copper: 1.6, rubber: 1.8, tungsten: 2, food: 0.7, cash: 1 };

/** Extra opinion a recipient feels after famine relief arrives. */
const EMERGENCY_GRATITUDE = 8;

export function hasTradeAgreement(world: WorldState, a: NationId, b: NationId): boolean {
  return areFactionPartners(world, a, b) || hasTreaty(world, a, b, "trade") || hasTreaty(world, a, b, "alliance");
}

function supportsTradeResource(world: WorldState, nation: NationRuntime, resource: TradeResource): boolean {
  if (resource === "food") return world.settings?.foodEnabled !== false && !!nation.food;
  if (isStrategicResource(resource)) return nation.resources[resource] !== undefined;
  return resource !== "cash" || !!nation.treasury;
}
export function proposeResourceTrade(world: WorldState, sellerId: NationId, buyerId: NationId,
  offeredResource: TradeResource, offeredAmount: number, requestedResource: TradeResource, requestedAmount: number): boolean {
  return dispatchTrade(world, sellerId, buyerId, offeredResource, offeredAmount, requestedResource, requestedAmount, false) === true;
}

/**
 * Ships surplus grain as a gift.
 *
 * @param emergency When true the shipment needs no trade agreement, because the recipient is starving.
 */
export function sendGrainAid(world: WorldState, donor: NationId, recipient: NationId, amount: number, emergency = false): boolean {
  return dispatchTrade(world, donor, recipient, "food", amount, "cash", 0, true, undefined, emergency) === true;
}

export interface IndustrialPurchaseTerms {
  exportFloor: number;
  sellerFuelReserve: number;
  cashReserve: number;
  markup: number;
}

export function purchaseIndustrialResource(world: WorldState, seller: NationRuntime, buyer: NationRuntime,
  resource: IndustrialResource, limit: number, terms: IndustrialPurchaseTerms): boolean | "no-route" {
  return dispatchTrade(world, seller.id, buyer.id, resource, limit, "cash", 0, false, { ...terms, seller, buyer });
}

function dispatchTrade(world: WorldState, sellerId: NationId, buyerId: NationId,
  offeredResource: TradeResource, offeredAmount: number, requestedResource: TradeResource, requestedAmount: number,
  humanitarian: boolean, purchase?: IndustrialPurchaseTerms & { seller: NationRuntime; buyer: NationRuntime }, emergency = false): boolean | "no-route" {
  if (getWarDeclarationMode(world) !== "diplomacy" || !world.settings?.tradeEnabled || sellerId === buyerId ||
    offeredResource === requestedResource || !TRADE_RESOURCES.includes(offeredResource) || !TRADE_RESOURCES.includes(requestedResource) ||
    !Number.isFinite(offeredAmount) || !Number.isFinite(requestedAmount) || offeredAmount <= 0 ||
    (!humanitarian && !purchase && requestedAmount <= 0)) return false;
  if ((!emergency && !hasTradeAgreement(world, sellerId, buyerId)) || isTradeEmbargoed(world, sellerId, buyerId)) return false;
  if (!humanitarian && !purchase) {
    const ratio = offeredAmount * getTradeValue(world, offeredResource) / (requestedAmount * getTradeValue(world, requestedResource));
    if (ratio < 0.8 || ratio > 1.25) return false;
  }
  const state = getInternationalTradeState(world);
  if (state.deals.filter((deal) => deal.status === "in-transit").length >= 32 || state.deals.some((deal) => deal.status === "in-transit" &&
    ((deal.sellerId === sellerId && deal.buyerId === buyerId) || (deal.sellerId === buyerId && deal.buyerId === sellerId)))) return false;
  const seller = purchase?.seller ?? world.nations.find((nation) => nation.id === sellerId);
  const buyer = purchase?.buyer ?? world.nations.find((nation) => nation.id === buyerId);
  if (!seller || !buyer || !isNationActive(seller) || !isNationActive(buyer) ||
    ![seller, buyer].every((nation) => supportsTradeResource(world, nation, offeredResource) && (humanitarian || supportsTradeResource(world, nation, requestedResource))) ||
    (!purchase && (getTradeStock(seller, offeredResource) < offeredAmount + resourceReserve(seller, offeredResource) ||
      (!humanitarian && getTradeStock(buyer, requestedResource) < requestedAmount + resourceReserve(buyer, requestedResource))))) return false;
  const route = findTradeRouteBetween(world, seller, buyer);
  if (!route) return "no-route";
  const shippingFuel = shippingFuelFor(route);
  if (purchase) {
    const exportFloor = Math.max(resourceReserve(seller, offeredResource), purchase.exportFloor);
    const fuelReserve = Math.max(resourceReserve(seller, "fuel"), purchase.sellerFuelReserve);
    if (purchase.markup < 1) return false;
    if (shippingFuel > 0 && seller.resources.fuel < fuelReserve + shippingFuel) {
      observeCharterFuel(world, seller, false, shippingFuel, 0);
      return false;
    }
    const costPerUnit = getTradeValue(world, offeredResource) * purchase.markup;
    const freight = shippingFuel * getTradeValue(world, "fuel") * purchase.markup;
    const cash = getTradeStock(buyer, "cash") - Math.max(resourceReserve(buyer, "cash"), purchase.cashReserve);
    const reserveAndFreight = offeredResource === "fuel" && shippingFuel > 0
      ? Math.max(exportFloor, fuelReserve) + shippingFuel : exportFloor;
    offeredAmount = Math.min(offeredAmount, route.maritime ? 60 : 120,
      getTradeStock(seller, offeredResource) - reserveAndFreight, (cash - freight) / costPerUnit);
    requestedAmount = Math.min(cash, offeredAmount * costPerUnit + freight);
    if (!Number.isFinite(offeredAmount) || !Number.isFinite(requestedAmount) || offeredAmount < 1 || requestedAmount <= 0) return false;
  }
  const carriers = humanitarian || purchase ? [seller] : [seller, buyer];
  const carrier = carriers.find((nation) => nation.resources.fuel -
    (nation.id === sellerId && offeredResource === "fuel" ? offeredAmount : nation.id === buyerId && requestedResource === "fuel" ? requestedAmount : 0) >= shippingFuel);
  if (shippingFuel > 0) observeCharterFuel(world, carrier ?? seller, humanitarian, shippingFuel, carrier ? shippingFuel : 0);
  if (shippingFuel > 0 && !carrier) return false;
  changeTradeStock(seller, offeredResource, -offeredAmount); changeTradeStock(buyer, requestedResource, -requestedAmount);
  if (shippingFuel > 0) { changeResource(carrier!, "fuel", -shippingFuel); state.fuelSpent += shippingFuel; }
  const deal: TradeDeal = { id: `trade-${state.nextDealNumber++}`, sellerId, buyerId, offeredResource, offeredAmount,
    requestedResource, requestedAmount, route, ...(humanitarian ? { humanitarian: true } : {}), ...(emergency ? { emergency: true } : {}),
    ...(purchase ? { industrialPurchase: true } : {}),
    arrivesAtSlowTick: world.time.slowTick + transitTicks(route), status: "in-transit" };
  state.deals.push(deal);
  observeIndustrialDeal(world, deal, "dispatched");
  recordSimulationEvent(world, { category: "trade", nationIds: [sellerId, buyerId],
    message: emergency ? `Famine relief: ${sellerId} sent ${offeredAmount.toFixed(1)} grain to starving ${buyerId}.` : humanitarian ? `${sellerId} sent ${offeredAmount.toFixed(1)} grain as relief to ${buyerId}.` : `${sellerId} dispatched ${offeredAmount.toFixed(1)} ${offeredResource} for ${requestedAmount.toFixed(1)} ${requestedResource} from ${buyerId}.` });
  return true;
}

function rerouteTrade(world: WorldState, deal: TradeDeal, seller: NationRuntime, buyer: NationRuntime): boolean {
  if (deal.rerouted) return false;
  const route = findTradeRouteBetween(world, seller, buyer);
  if (!route || !isTradeRouteOpen(world, seller.id, buyer.id, route)) return false;
  const fuel = shippingFuelFor(route);
  // The buyer's escrow covers the original charter. A new paid charter needs a new order.
  if (deal.industrialPurchase && fuel > 0) return false;
  const carriers = deal.humanitarian ? [seller] : [seller, buyer];
  const carrier = carriers.find((nation) => nation.resources.fuel >= fuel);
  if (fuel > 0) observeCharterFuel(world, carrier ?? seller, !!deal.humanitarian, fuel, carrier ? fuel : 0);
  if (fuel > 0 && !carrier) return false;
  if (fuel > 0 && carrier) {
    changeResource(carrier, "fuel", -fuel);
    getInternationalTradeState(world).fuelSpent += fuel;
  }
  deal.route = route;
  deal.rerouted = true;
  deal.arrivesAtSlowTick = world.time.slowTick + transitTicks(route);
  recordSimulationEvent(world, { category: "trade", nationIds: [seller.id, buyer.id],
    message: `${deal.id} was diverted to an alternate route. Delivery is delayed.` });
  return true;
}

function observeCharterFuel(world: WorldState, carrier: NationRuntime, humanitarian: boolean, requested: number, consumed: number): void {
  world.instrumentation?.observeFuelFlow?.({ category: humanitarian ? "aidTransport" : "commercialTransport",
    nationId: carrier.id, stock: carrier.resources.fuel, requested, consumed });
}

function shippingFuelFor(route: TradeRoute): number {
  return route.maritime ? Math.max(2, Math.ceil(route.regionIds.length * 0.1)) : 0;
}

function transitTicks(route: TradeRoute): number {
  return Math.max(3, Math.ceil(route.regionIds.length * 1.5));
}

function observeIndustrialDeal(world: WorldState, deal: TradeDeal, phase: "dispatched" | "delivered" | "returned"): void {
  if (deal.industrialPurchase) {
    world.instrumentation?.observeIndustrialProcurement?.({
      phase, buyerId: deal.buyerId, resource: deal.offeredResource as IndustrialResource,
      dealId: deal.id, quantity: deal.offeredAmount,
    });
  }
}

function returnTradeEscrow(world: WorldState, deal: TradeDeal, seller: NationRuntime | undefined, buyer: NationRuntime | undefined): void {
  if (seller) changeTradeStock(seller, deal.offeredResource, deal.offeredAmount);
  if (buyer) changeTradeStock(buyer, deal.requestedResource, deal.requestedAmount);
  deal.status = "returned";
  const state = getInternationalTradeState(world);
  state.returned++;
  if (deal.industrialPurchase && state.procurement) state.procurement.returned++;
  observeIndustrialDeal(world, deal, "returned");
  recordSimulationEvent(world, { category: "trade", nationIds: [deal.sellerId, deal.buyerId],
    message: `${deal.id} returned: route or agreement unavailable.` });
}

export function returnTradeEscrowForGovernment(world: WorldState, nationId: NationId): void {
  for (const deal of world.internationalTrade?.deals ?? []) {
    if (deal.status !== "in-transit" || (deal.sellerId !== nationId && deal.buyerId !== nationId)) continue;
    returnTradeEscrow(world, deal, world.nations.find(({ id }) => id === deal.sellerId),
      world.nations.find(({ id }) => id === deal.buyerId));
  }
}

export function updateInternationalTrade(world: WorldState): void {
  const state = world.internationalTrade;
  if (state && state.lastSlowTick !== world.time.slowTick) {
    state.lastSlowTick = world.time.slowTick;
    for (const deal of state.deals.filter((item) => item.status === "in-transit")) {
      const seller = world.nations.find((nation) => nation.id === deal.sellerId), buyer = world.nations.find((nation) => nation.id === deal.buyerId);
      const agreement = deal.emergency || hasTradeAgreement(world, deal.sellerId, deal.buyerId);
      const canTrade = world.settings?.diplomacyEnabled && world.settings.tradeEnabled && seller && buyer &&
        isNationActive(seller) && isNationActive(buyer) && agreement && !isTradeEmbargoed(world, deal.sellerId, deal.buyerId) &&
        [seller, buyer].every((nation) => supportsTradeResource(world, nation, deal.offeredResource) && (deal.humanitarian || supportsTradeResource(world, nation, deal.requestedResource)));
      const open = canTrade && isTradeRouteOpen(world, deal.sellerId, deal.buyerId, deal.route);
      if (canTrade && !open && rerouteTrade(world, deal, seller, buyer)) continue;
      if (!open) {
        returnTradeEscrow(world, deal, seller, buyer);
      } else if (world.time.slowTick >= deal.arrivesAtSlowTick) {
        changeTradeStock(buyer!, deal.offeredResource, deal.offeredAmount); changeTradeStock(seller!, deal.requestedResource, deal.requestedAmount);
        if (deal.route.maritime) {
          const from = deal.route.regionIds[0], to = deal.route.regionIds.at(-1);
          if (from && to) exchangePortPopulation(world, from, to);
        }
        recordTradeDelivery(world, deal);
        deal.status = "delivered"; state.delivered += 1; getDiplomacyState(world).tradeDeliveries += 1;
        if (deal.industrialPurchase && state.procurement) {
          const resource = deal.offeredResource as IndustrialResource;
          state.procurement.delivered++;
          state.procurement.paid += deal.requestedAmount;
          state.procurement.quantities[resource] = (state.procurement.quantities[resource] ?? 0) + deal.offeredAmount;
        }
        observeIndustrialDeal(world, deal, "delivered");
        const relation = getRelation(world, deal.sellerId, deal.buyerId);
        const gratitude = deal.emergency ? EMERGENCY_GRATITUDE : 0;
        relation.opinion = Math.min(100, relation.opinion + 2 + gratitude); relation.trust = Math.min(100, relation.trust + 1 + gratitude / 2);
        recordSimulationEvent(world, { category: "trade", nationIds: [deal.sellerId, deal.buyerId], message: `${deal.id} delivered to ${deal.sellerId} and ${deal.buyerId}.` });
      }
    }
    if (state.deals.length > 100) state.deals = [...state.deals.filter((deal) => deal.status !== "in-transit").slice(-68), ...state.deals.filter((deal) => deal.status === "in-transit")];
  }
  if (getWarDeclarationMode(world) !== "diplomacy" || !world.settings?.tradeEnabled) return;
  const trading = getInternationalTradeState(world);
  if (world.settings.economicPlanningEnabled !== false) {
    updateIndustrialProcurement(world, trading);
    return;
  }
  if (world.time.slowTick - trading.lastAISlowTick < 20) return;
  trading.lastAISlowTick = world.time.slowTick;
  const player = getManualGovernmentId(world);
  for (const relation of getDiplomacyState(world).relations.values()) {
    if (relation.nationAId === player || relation.nationBId === player) continue;
    const a = world.nations.find((nation) => nation.id === relation.nationAId), b = world.nations.find((nation) => nation.id === relation.nationBId);
    if (!a || !b || relation.crisis) continue;
    const surplus = (nation: NationRuntime, resource: typeof INDUSTRIAL_RESOURCES[number]) => getTradeStock(nation, resource) / resourceReserve(nation, resource);
    const offered = INDUSTRIAL_RESOURCES.find((resource) => surplus(a, resource) > 1.5 && surplus(b, resource) < surplus(a, resource) * 0.6);
    const requested = INDUSTRIAL_RESOURCES.find((resource) => resource !== offered && surplus(b, resource) > 1.5 && surplus(a, resource) < surplus(b, resource) * 0.6);
    if (!offered || !requested) continue;
    const amount = Math.min(12, (getTradeStock(a, offered) - resourceReserve(a, offered)) * 0.15,
      (getTradeStock(b, requested) - resourceReserve(b, requested)) * getTradeValue(world, requested) / getTradeValue(world, offered) * 0.15);
    if (amount >= 1) proposeResourceTrade(world, a.id, b.id, offered, amount, requested, amount * getTradeValue(world, offered) / getTradeValue(world, requested));
  }
}
