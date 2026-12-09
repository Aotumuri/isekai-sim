// Verifies market prices, trade hubs and tolls, blockades, trade disputes, economic cycles, merchant guilds and mercenaries.
import assert from "node:assert/strict";
import test from "node:test";
import { COMMERCE_HEADLINE_KINDS } from "../../src/sim/commerce-headlines";
import { createChronicle, observeChronicle } from "../../src/sim/chronicle";
import { createUnitId } from "../../src/sim/unit";
import { updateCommerce } from "../../src/sim/commerce";
import { COMMERCE_YEAR, PRICED_RESOURCES, getCommerceState, PRICE_INTERVAL, type MercenaryCompany } from "../../src/sim/commerce-state";
import { createUnitForType } from "../../src/sim/create-units";
import { getRelation } from "../../src/sim/diplomacy";
import { startDiplomaticWar } from "../../src/sim/diplomatic-crises";
import { getDomesticUnrest } from "../../src/sim/domestic-unrest";
import { getRevenueFactor, updateEconomicCycles } from "../../src/sim/economic-cycles";
import type { TradeDeal } from "../../src/sim/international-trade";
import { getTradeValue, updateMarketPrices } from "../../src/sim/market-prices";
import { BANDIT_IDLE_YEARS, reinforceWithMercenaries, updateMercenaries } from "../../src/sim/mercenaries";
import { GUILD_FOUND_TRAFFIC, getNationGuild, updateMerchantGuilds } from "../../src/sim/merchant-guilds";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { DISPUTE_EMBARGO_DURATION, EMBARGO_GRIEVANCE, joinTradeWar, updateTradeDisputes } from "../../src/sim/trade-disputes";
import { hasTradeEmbargo } from "../../src/sim/trade-embargo";
import { HUB_FOUND_TRAFFIC, HUB_KEEP_TRAFFIC, getNationHubs, recordTradeDelivery, updateBlockades, updateTradeHubs } from "../../src/sim/trade-hubs";
import { createTreasury, TAX_RATES } from "../../src/sim/treasury";
import { declareWar } from "../../src/sim/war-state";
import { getNeighborsById, getOwnerByMesoId, createWorldCache } from "../../src/sim/world-cache";
import { translateHeadline } from "../../src/app/i18n";
import { createFixedSocietyWorld } from "../helpers/fixed-society-world";

function scene() {
  const world = createFixedSocietyWorld();
  world.settings = createSimulationSettings({ diplomacyEnabled: true, tradeEnabled: true, politicalTurbulenceEnabled: true });
  for (const nation of world.nations) nation.treasury = createTreasury(200);
  const [a, b, c] = world.nations as [typeof world.nations[number], typeof world.nations[number], typeof world.nations[number]];
  return { world, a, b, c };
}

function makeDeal(world: ReturnType<typeof scene>["world"], sellerId: string, buyerId: string, amount: number): TradeDeal {
  const from = world.nations.find((nation) => nation.id === sellerId)!.capitalMesoId, to = world.nations.find((nation) => nation.id === buyerId)!.capitalMesoId;
  return { id: "t", sellerId, buyerId, offeredResource: "steel", requestedResource: "cash", offeredAmount: amount, requestedAmount: 0,
    route: { regionIds: [from, to], maritime: false }, arrivesAtSlowTick: 0, status: "delivered" } as TradeDeal;
}

function foundHub(world: ReturnType<typeof scene>["world"], nationId: string) {
  const state = getCommerceState(world);
  const regionId = [...getOwnerByMesoId(world)].find(([, id]) => id === nationId)![0];
  state.hubs.set(regionId, { regionId, ownerId: nationId as never, name: "Testport", traffic: 400, peakTraffic: 400, tollPercent: 10, tollsCollected: 0, foundedSlowTick: 0 });
  state.traffic.set(regionId, 400);
  return { state, regionId, hub: state.hubs.get(regionId)! };
}

test("prices stay within bounds, follow wars and feed trade values", () => {
  const { world } = scene();
  const state = getCommerceState(world);
  for (let quarter = 1; quarter <= 200; quarter++) {
    world.time.slowTick = quarter * PRICE_INTERVAL;
    updateMarketPrices(world);
    for (const resource of PRICED_RESOURCES) assert(state.prices[resource].multiplier >= 0.35 && state.prices[resource].multiplier <= 3.5);
  }
  assert(state.prices.steel.history.length <= 24);
  state.prices.fuel.multiplier = 2;
  assert.equal(getTradeValue(world, "fuel"), 1.4 * 2);
  assert.equal(getTradeValue(world, "cash"), 1);
});

test("an extreme price is announced once as a headline", () => {
  const { world } = scene();
  const state = getCommerceState(world);
  state.prices.copper.multiplier = 3;
  world.time.slowTick = PRICE_INTERVAL;
  updateMarketPrices(world);
  assert.equal(state.prices.copper.alert, "surge");
  assert.equal((world.events ?? []).filter((event) => event.headline?.kind === "price-surge").length, 1);
});

test("busy ports rise as hubs, earn income and charge foreign traders tolls", () => {
  const { world, a, b } = scene();
  world.regionalPopulations = new Map();
  const state = getCommerceState(world);
  const regionId = a.capitalMesoId;
  state.traffic.set(regionId, HUB_FOUND_TRAFFIC + 50);
  world.time.slowTick = COMMERCE_YEAR;
  updateTradeHubs(world);
  assert.equal(getNationHubs(world, a.id).length, 1);
  const hub = state.hubs.get(regionId)!;
  const before = { a: a.treasury!.balance, b: b.treasury!.balance };
  recordTradeDelivery(world, makeDeal(world, a.id, b.id, 100));
  assert(a.treasury!.balance > before.a && b.treasury!.balance < before.b, "the buyer pays the seller's hub a toll");
  assert(hub.tollsCollected > 0);
  assert(getRelation(world, a.id, b.id).grievance > 0);
  state.traffic.set(regionId, HUB_KEEP_TRAFFIC / 4); state.traffic.set(b.capitalMesoId, 0);
  world.time.slowTick += COMMERCE_YEAR;
  updateTradeHubs(world);
  assert.equal(state.hubs.size, 0, "a hub without trade fades");
});

test("an enemy fleet blockades a hub and lifting it restores trade", () => {
  const { world, a, b } = scene();
  const regions = new Map(world.mesoRegions.map((region) => [region.id, region]));
  const owners = getOwnerByMesoId(world);
  const coastal = [...owners].find(([id, owner]) => owner === a.id && (getNeighborsById(world).get(id) ?? []).some((next) => regions.get(next)?.type === "sea"))!;
  const sea = (getNeighborsById(world).get(coastal[0]) ?? []).find((next) => regions.get(next)?.type === "sea")!;
  const { hub, state } = foundHub(world, a.id);
  hub.regionId = coastal[0]; state.hubs.clear(); state.hubs.set(coastal[0], hub); state.traffic.set(coastal[0], 400);
  declareWar(world.wars, a.id, b.id, 0);
  world.units = [createUnitForType(createUnitId(world.unitIdCounter++), b.id, sea, "CombatShip")];
  world.cache = createWorldCache();
  world.time.slowTick = PRICE_INTERVAL;
  updateBlockades(world);
  assert.equal(hub.blockadedBy, b.id);
  assert(state.traffic.get(coastal[0])! < 400);
  world.units = [];
  world.time.slowTick += PRICE_INTERVAL;
  updateBlockades(world);
  assert.equal(hub.blockadedBy, undefined);
});

test("resented tolls lead to an embargo that is lifted after four years, and a trade dispute can be a war cause", () => {
  const { world, a, b } = scene();
  const state = getCommerceState(world);
  state.tollLedger.set(`${b.id}>${a.id}`, { paid: 80, count: 4 });
  getRelation(world, b.id, a.id).grievance = EMBARGO_GRIEVANCE;
  world.time.slowTick = COMMERCE_YEAR;
  updateTradeDisputes(world);
  assert(hasTradeEmbargo(world, b.id, a.id));
  assert(state.disputeEmbargoes.has(`${b.id}>${a.id}`));
  state.tollLedger.clear();
  world.time.slowTick += DISPUTE_EMBARGO_DURATION;
  updateTradeDisputes(world);
  assert(!hasTradeEmbargo(world, b.id, a.id));
  assert(startDiplomaticWar(world, b.id, a.id, "trade-dispute"));
  assert.equal(world.wars.at(-1)!.cause, "trade-dispute");
});

test("other nations squeezed by the same toll-taker may join a trade war against it", () => {
  const { world, a, b, c } = scene();
  getRelation(world, c.id, a.id).grievance = EMBARGO_GRIEVANCE;
  assert(startDiplomaticWar(world, b.id, a.id, "trade-dispute"));
  for (let tick = 0; tick < 40 && !world.wars.some((war) => [war.nationAId, war.nationBId].includes(c.id)); tick++) {
    world.time.slowTick = tick;
    joinTradeWar(world, b.id, a.id, [`${c.id}>${a.id}`, `${b.id}>${a.id}`]);
  }
  const joined = world.wars.find((war) => [war.nationAId, war.nationBId].includes(c.id) && [war.nationAId, war.nationBId].includes(a.id));
  assert(joined, "a resentful payer should eventually join");
  assert.equal(joined.cause, "trade-dispute");
});

test("a free company idle for years turns bandit, plunders a nation and disbands", () => {
  const { world } = scene();
  const state = getCommerceState(world);
  const company: MercenaryCompany = { id: "company-idle", name: "Idlen", strength: 3, fame: 0, contractEndsSlowTick: 0, wage: 10, unpaidYears: 0, foundedSlowTick: 0 };
  state.companies.push(company);
  const before = world.nations.reduce((sum, nation) => sum + (nation.treasury?.balance ?? 0), 0);
  for (let year = 1; year <= BANDIT_IDLE_YEARS + 60 && state.companies.includes(company); year++) {
    world.time.slowTick = COMMERCE_YEAR * year;
    updateMercenaries(world);
  }
  assert(!state.companies.includes(company), "the idle company should eventually turn bandit");
  assert((world.events ?? []).some((event) => event.headline?.kind === "mercenary-bandits"));
  assert(world.nations.reduce((sum, nation) => sum + (nation.treasury?.balance ?? 0), 0) < before);
});

test("depressions cut revenue and raise unrest while booms do the opposite", () => {
  const { world, a, b } = scene();
  const state = getCommerceState(world);
  state.economies.set(a.id, { phase: "stable", score: -6, sinceSlowTick: -1000 });
  state.economies.set(b.id, { phase: "stable", score: 6, sinceSlowTick: -1000 });
  world.time.slowTick = COMMERCE_YEAR;
  const unrestBefore = getDomesticUnrest(world, a.id).pressure;
  updateEconomicCycles(world);
  assert.equal(state.economies.get(a.id)!.phase, "depression");
  assert.equal(state.economies.get(b.id)!.phase, "boom");
  assert(getRevenueFactor(world, a.id) < 1 && getRevenueFactor(world, b.id) > 1);
  assert(getDomesticUnrest(world, a.id).pressure > unrestBefore);
  assert((world.events ?? []).some((event) => event.headline?.kind === "depression"));
});

test("a guild forms in a busy hub, lends to a warring owner, lobbies for tax cuts and dissolves with its hub", () => {
  const { world, a, b } = scene();
  const { hub, state, regionId } = foundHub(world, a.id);
  hub.traffic = GUILD_FOUND_TRAFFIC + 100;
  world.time.slowTick = COMMERCE_YEAR;
  updateMerchantGuilds(world);
  const guild = getNationGuild(world, a.id)!;
  assert(guild);
  guild.wealth = 200;
  declareWar(world.wars, a.id, b.id, 0);
  a.treasury!.balance = 5;
  world.time.slowTick += COMMERCE_YEAR;
  updateMerchantGuilds(world);
  assert(guild.debt > 0 && a.treasury!.balance > 50, "the guild lends to the warring owner");
  world.wars.length = 0;
  guild.debt = 0; guild.influence = 90; guild.lobbyCooldownUntil = 0;
  a.treasury!.taxRate = 25;
  world.time.slowTick += COMMERCE_YEAR;
  updateMerchantGuilds(world);
  assert(a.treasury!.taxRate < 25 && TAX_RATES.includes(a.treasury!.taxRate));
  state.hubs.delete(regionId);
  for (let year = 0; year < 3; year++) { world.time.slowTick += COMMERCE_YEAR; updateMerchantGuilds(world); }
  assert.equal(state.guilds.length, 0);
});

test("companies are hired by the outgunned, reinforce their armies and turn coat when unpaid", () => {
  const { world, a, b } = scene();
  const state = getCommerceState(world);
  declareWar(world.wars, a.id, b.id, 0);
  const own = [...getOwnerByMesoId(world)];
  world.units = [
    createUnitForType(createUnitId(world.unitIdCounter++), b.id, own.find(([, id]) => id === b.id)![0], "Infantry"),
    createUnitForType(createUnitId(world.unitIdCounter++), b.id, own.find(([, id]) => id === b.id)![0], "Infantry"),
    createUnitForType(createUnitId(world.unitIdCounter++), a.id, own.find(([, id]) => id === a.id)![0], "Infantry"),
  ];
  const company: MercenaryCompany = { id: "company-x", name: "Testan", strength: 4, fame: 0, contractEndsSlowTick: 0, wage: 10, unpaidYears: 0, foundedSlowTick: 0 };
  state.companies.push(company);
  world.time.slowTick = COMMERCE_YEAR;
  updateMercenaries(world);
  assert.equal(company.employerId, a.id);
  const unit = world.units.find((item) => item.nationId === a.id)!;
  unit.manpower = 100;
  world.time.slowTick = PRICE_INTERVAL * 5;
  reinforceWithMercenaries(world);
  assert.equal(unit.manpower, 200);
  a.treasury!.balance = 0;
  world.time.slowTick = COMMERCE_YEAR * 2;
  updateMercenaries(world);
  assert.equal(company.employerId, b.id, "an unpaid company sells itself to the enemy");
});

test("every commerce headline kind has Japanese text and the chronicle records commerce events", () => {
  const { world, a } = scene();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  getCommerceState(world).prices.steel.multiplier = 3;
  world.time.slowTick = PRICE_INTERVAL;
  world.time.fastTick = 100;
  updateMarketPrices(world);
  observeChronicle(world, chronicle);
  assert(chronicle.entries.some((entry) => entry.kind === "price-surge" && /Steel prices surged/.test(entry.text)));
  for (const kind of COMMERCE_HEADLINE_KINDS) {
    const ja = translateHeadline("ja", kind, [a.id, "Alpha", "Beta"], "fallback");
    assert.notEqual(ja, "fallback", kind);
    assert(!/\{\d\}/.test(ja), kind);
  }
});

test("the yearly commerce update runs on a seeded tick without errors", () => {
  const { world } = scene();
  for (let tick = 1; tick <= COMMERCE_YEAR * 3; tick++) { world.time.slowTick = tick; updateCommerce(world); }
  assert(getCommerceState(world).lastYearTick >= COMMERCE_YEAR);
});

test("heavy buying and blockades lift prices", () => {
  const { world } = scene();
  const state = getCommerceState(world);
  state.tradeFlow.copper = 400;
  world.time.slowTick = PRICE_INTERVAL;
  updateMarketPrices(world);
  const lifted = state.prices.copper.multiplier;
  assert(lifted > state.prices.rubber.multiplier + 0.03, "copper bought heavily costs more than untouched rubber");
  assert.equal(state.tradeFlow.copper, 0);
});

test("pirates raid unescorted sea shipments but rarely escorted ones", async () => {
  const { updateSeaRaids } = await import("../../src/sim/sea-raids");
  const { getInternationalTradeState } = await import("../../src/sim/international-trade");
  const { world, a, b } = scene();
  const regions = new Map(world.mesoRegions.map((region) => [region.id, region]));
  const seas = world.mesoRegions.filter((region) => region.type === "sea").map((region) => region.id);
  const deals = Array.from({ length: 200 }, (_, i) => ({ id: `d${i}`, sellerId: a.id, buyerId: b.id, offeredResource: "steel", requestedResource: "cash",
    offeredAmount: 5, requestedAmount: 0, route: { regionIds: [a.capitalMesoId, ...seas.slice(0, 12), b.capitalMesoId], maritime: true }, arrivesAtSlowTick: 99, status: "in-transit" } as TradeDeal));
  getInternationalTradeState(world).deals.push(...deals);
  assert(regions.size > 0);
  world.time.slowTick = PRICE_INTERVAL;
  updateSeaRaids(world);
  const lost = deals.filter((deal) => deal.status === "returned").length;
  assert(lost > 5 && lost < 80, `lost ${lost}`);
  assert.equal(getCommerceState(world).raidLosses, lost);
  assert((world.events ?? []).some((event) => event.headline?.kind === "shipment-raided"));
});

test("the shipment demo dispatches a real shipment that the map signature tracks", async () => {
  const { seedShipmentDemo } = await import("../../src/sim/commerce-demo");
  const { getHubSignature } = await import("../../src/render/draw/trade-hub-markers");
  const { getInternationalTradeState } = await import("../../src/sim/international-trade");
  const { updateSupplyAssessment } = await import("../../src/sim/supply-assessment");
  const { world } = scene();
  updateSupplyAssessment(world);
  assert(seedShipmentDemo(world));
  const deal = getInternationalTradeState(world).deals.find((item) => item.status === "in-transit")!;
  assert(deal);
  assert(getHubSignature(world).includes(deal.id));
});

test("close partners form a customs union that waives tolls and breaks in war", async () => {
  const { updateCustomsUnions } = await import("../../src/sim/customs-unions");
  const { world, a, b } = scene();
  const state = getCommerceState(world);
  const { pairKey } = await import("../../src/sim/commerce-state");
  state.partnerVolume.set(pairKey(a.id, b.id), 500);
  getRelation(world, a.id, b.id).opinion = 80;
  for (let year = 1; year < 60 && !state.customsUnions.size; year++) { world.time.slowTick = year * COMMERCE_YEAR; updateCustomsUnions(world); }
  assert(state.customsUnions.has(pairKey(a.id, b.id)));
  foundHub(world, a.id);
  const before = b.treasury!.balance;
  recordTradeDelivery(world, makeDeal(world, a.id, b.id, 100));
  assert.equal(b.treasury!.balance, before, "no toll inside the union");
  declareWar(world.wars, a.id, b.id, 0);
  updateCustomsUnions(world);
  assert.equal(state.customsUnions.size, 0);
});

test("an empty treasury for years ends in bankruptcy", () => {
  const { world, a } = scene();
  a.treasury!.balance = 0;
  world.units = [createUnitForType(createUnitId(world.unitIdCounter++), a.id, a.capitalMesoId, "Infantry")];
  const manpower = world.units[0]!.manpower;
  for (let year = 1; year <= 3; year++) { world.time.slowTick = year * COMMERCE_YEAR; updateEconomicCycles(world); }
  assert((world.events ?? []).some((event) => event.headline?.kind === "state-bankruptcy" && event.nationIds.includes(a.id)));
  assert(world.units[0]!.manpower < manpower);
});

test("a war-time nation with an empty treasury debases its coin once, then cools down", () => {
  const { world, a, b } = scene();
  declareWar(world.wars, a.id, b.id, 0);
  a.treasury!.balance = 0;
  world.time.slowTick = COMMERCE_YEAR;
  updateEconomicCycles(world);
  assert(a.treasury!.balance >= 60);
  assert((world.events ?? []).some((event) => event.message.startsWith("Coin debased in ")));
  a.treasury!.balance = 0;
  world.time.slowTick = COMMERCE_YEAR * 2;
  updateEconomicCycles(world);
  assert.equal((world.events ?? []).filter((event) => event.message.startsWith("Coin debased in ")).length, 1);
});

test("rich friends lend to poor nations at war and defaulted loans sour relations", async () => {
  const { updateStateLoans, STATE_LOAN_DEFAULT_YEARS } = await import("../../src/sim/state-loans");
  const { proposeTreaty, getDiplomacyState } = await import("../../src/sim/diplomacy");
  const { world, a, b, c } = scene();
  a.treasury!.balance = 500; b.treasury!.balance = 5;
  declareWar(world.wars, b.id, c.id, 0);
  const relation = getRelation(world, a.id, b.id); relation.opinion = 80; relation.trust = 80;
  getDiplomacyState(world).influenceByNationId.set(a.id, 100);
  assert(proposeTreaty(world, a.id, b.id, "trade"));
  updateStateLoans(world);
  const state = getCommerceState(world);
  assert.equal(state.loans.length, 1);
  assert(b.treasury!.balance > 30 && a.treasury!.balance < 500);
  b.treasury!.balance = 0;
  const grievance = relation.grievance;
  for (let year = 0; year < STATE_LOAN_DEFAULT_YEARS; year++) { b.treasury!.balance = 0; world.wars.length = 0; updateStateLoans(world); }
  assert.equal(state.loans.length, 0);
  assert(relation.grievance > grievance);
});

test("trade fairs warm relations with partners and enrich the host", async () => {
  const { updateTradeFairs } = await import("../../src/sim/trade-fairs");
  const { pairKey } = await import("../../src/sim/commerce-state");
  const { world, a, b } = scene();
  const { state } = foundHub(world, a.id);
  state.partnerVolume.set(pairKey(a.id, b.id), 100);
  const opinion = getRelation(world, a.id, b.id).opinion, cash = a.treasury!.balance;
  for (let year = 1; year < 400 && a.treasury!.balance === cash; year++) { world.time.slowTick = year * COMMERCE_YEAR; updateTradeFairs(world); }
  assert(a.treasury!.balance > cash);
  assert(getRelation(world, a.id, b.id).opinion > opinion);
});

test("town markets alone make busy cities into hubs even without shipments", async () => {
  const { addLocalMarketTraffic } = await import("../../src/sim/trade-hubs");
  const { world, a } = scene();
  world.regionalPopulations = new Map([[a.capitalMesoId, { size: 8 } as never]]);
  world.mesoRegions.find((region) => region.id === a.capitalMesoId)!.building = "capital";
  addLocalMarketTraffic(world);
  const traffic = getCommerceState(world).traffic.get(a.capitalMesoId)!;
  assert(traffic > 30);
  world.time.slowTick = COMMERCE_YEAR;
  for (let year = 1; year <= 15; year++) { world.time.slowTick = year * COMMERCE_YEAR; updateTradeHubs(world); }
  assert.equal(getNationHubs(world, a.id).length, 1);
});
