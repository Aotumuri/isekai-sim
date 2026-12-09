// Settles discovered frontier lands as colonies that pay tribute, grow, and may rise against their mother country.
import { splitFoodSupply } from "./food-supply";
import { createNationId, type NationId } from "../worldgen/nation";
import type { MacroRegionId } from "../worldgen/macro-region";
import type { MesoRegionId } from "../worldgen/meso-region";
import { recordAnnexation } from "./annexation";
import { WORLD_BALANCE } from "../data/balance";
import { findNearestPort, getNationPorts } from "./exploration";
import { getFrontierLands, type FrontierLand } from "./frontier";
import { isNationActive } from "./nation-active";
import { getNationCharacter } from "./nation-character";
import { identityHash } from "./nation-identity";
import { getNavalPower, getNavalSupremacyHolder } from "./naval-power";
import { getPirateHavens } from "./piracy";
import { createNationResourceFlow, createNationResources, type NationRuntime } from "./nation-runtime";
import { getRelation } from "./diplomacy";
import { establishRevolutionaryGovernment } from "./politics";
import { getRegionalPopulations } from "./regional-population";
import { nextScheduledTickRange } from "./schedule";
import { getWarDeclarationMode, recordSimulationEvent } from "./simulation-settings";
import { inheritTerritorialClaims, updateTerritorialClaims } from "./territorial-claims";
import { createDefaultUnit } from "./create-units";
import { createUnitId } from "./unit";
import { spendTreasury, splitTreasury } from "./treasury";
import { declareWar } from "./war-state";
import { updateOccupation } from "./occupation";
import { getMesoById, getOwnerByMesoId } from "./world-cache";
import { getDomesticUnrest } from "./domestic-unrest";
import type { WorldState } from "./world-state";

/** A settlement on a frontier land. */
/** How a colony is governed by its mother country. */
export type ColonyCharter = "royal" | "company" | "proprietary";

/** Income factor, loyalty shift and autonomy a charter gives. */
export const CHARTER_EFFECTS: Readonly<Record<ColonyCharter, { income: number; loyalty: number; autonomy: number }>> = {
  royal: { income: 1, loyalty: 0, autonomy: 0 },
  company: { income: 1.6, loyalty: -8, autonomy: 0 },
  proprietary: { income: 0.6, loyalty: 10, autonomy: 25 },
};

export interface Colony {
  id: string;
  landId: string;
  name: string;
  ownerId: NationId;
  regionIds: MesoRegionId[];
  /** In-world year of founding. */
  foundedYear: number;
  /** From 1 (outpost) to 4 (thriving province). */
  level: number;
  /** Self-rule from 0 to 100. */
  autonomy: number;
  /** Loyalty to the mother country from 0 to 100. */
  loyalty: number;
  /** Treasury income the colony paid last year. */
  lastIncome: number;
  /** Set once the mother country has been warned of unrest, so the headline is not repeated. */
  warned: boolean;
  /** Charter granted when the colony became a settlement: direct royal rule, a profit-seeking company or a self-governing proprietorship. */
  charter?: ColonyCharter;
}

/** Slow ticks between settlement attempts; the same cadence as expeditions. */
export const COLONIZATION_INTERVAL = 9;

/** Treasury a settlement costs: a base fee plus a fee per district. */
export const COLONY_BASE_COST = 5;
export const COLONY_COST_PER_REGION = 2;

/** Slow ticks a nation waits before settling again a land where its settlers failed (about two years). */
export const SETTLE_RETRY_SLOW_TICKS = 72;

/** Loyalty below which a colony may seek independence, and the yearly chance (percent). */
export const INDEPENDENCE_LOYALTY = 28;
export const INDEPENDENCE_PERCENT = 45;

/** Chance (percent) that a pirate haven stronger than the escort seizes a colony's yearly tribute. */
export const TREASURE_SEIZURE_PERCENT = 30;

/** Yearly chance (percent) of fever in a level 1-2 colony. */
export const FEVER_PERCENT = 6;

/** Loyalty and age (years) at which a thriving colony is integrated as an ordinary province. */
export const INTEGRATION_LOYALTY = 70;
export const INTEGRATION_AGE = 25;

/** Years between colonial unrest headlines for the same mother country. */
export const UNREST_ANNOUNCE_YEARS = 3;

/** Loyalty below which the mother country is warned of colonial unrest. */
export const UNREST_LOYALTY = 45;

/** Years of age a colony needs for each level above the first. */
export const LEVEL_AGES = [0, 3, 8, 16] as const;

/** Fuel a colony ships home per unit of tribute, and the stock above which it stops. */
export const COLONY_FUEL_FACTOR = 1.5;
export const COLONY_FUEL_CAP = 150;

/** Share of the colony's yearly trade value that reaches the treasury. */
export const COLONY_INCOME_FACTOR = 0.3;

/**
 * Lists colonies, optionally of one owner.
 *
 * @param world World to read.
 * @param ownerId Restrict to this owner when given.
 * @returns Colonies in founding order.
 */
export function getColonies(world: WorldState, ownerId?: NationId): Colony[] {
  return [...(world.frontier?.colonies.values() ?? [])].filter((colony) => !ownerId || colony.ownerId === ownerId);
}

/**
 * Looks up a colony by the district it covers.
 *
 * @param world World to read.
 * @param regionId District to look up.
 * @returns The colony covering the district, if any.
 */
export function findColonyAt(world: WorldState, regionId: MesoRegionId): Colony | undefined {
  return getColonies(world).find((colony) => colony.regionIds.includes(regionId));
}

function currentYear(world: WorldState): number {
  return Math.floor(world.time.fastTick / 365);
}

function refreshProvinces(world: WorldState): void {
  for (const nation of world.nations) nation.macroRegionIds = world.macroRegions.filter((macro) => macro.nationId === nation.id).map((macro) => macro.id);
  world.mapVersion++;
  world.territoryVersion++;
  world.buildingVersion++;
}

// Colonists carry the mother country's capital population mix with them.
function seedColonists(world: WorldState, owner: NationRuntime, regionIds: readonly MesoRegionId[], size: number): void {
  const populations = getRegionalPopulations(world);
  const home = populations.get(owner.capitalMesoId);
  for (const id of regionIds) {
    const own = populations.get(id);
    if (!own || !home?.size) continue;
    const scale = size / home.size;
    populations.set(id, { size, ancestry: home.ancestry.map((value) => value * scale), culture: home.culture.map((value) => value * scale), faith: home.faith.map((value) => value * scale) });
  }
  world.populationRevision = (world.populationRevision ?? 0) + 1;
}

/**
 * Settles a frontier land as a colony of a nation.
 *
 * @param world World to update.
 * @param nationId Founding nation.
 * @param land Land to settle; it must be unsettled.
 * @returns The new colony.
 */
export function foundColony(world: WorldState, nationId: NationId, land: FrontierLand): Colony {
  const frontier = world.frontier!;
  const owner = world.nations.find((nation) => nation.id === nationId)!;
  updateTerritorialClaims(world);
  const index = frontier.nextNumber++;
  const macroId = `macro-colony-${index}` as MacroRegionId;
  world.macroRegions.push({ id: macroId, nationId, mesoRegionIds: [...land.regionIds], isCore: false });
  land.settledBy = nationId;
  refreshProvinces(world);
  const regions = getMesoById(world);
  // A coastal district becomes the colony's harbor.
  const harbor = land.regionIds.find((id) => regions.get(id)!.neighbors.some((next) => regions.get(next.id)?.type === "sea"));
  if (harbor) regions.get(harbor)!.building = "port";
  seedColonists(world, owner, land.regionIds, 2);
  recordAnnexation(world, nationId, land.regionIds);
  for (const id of land.regionIds) {
    const state = world.annexations?.get(id);
    if (state) state.resistance = Math.min(1, Math.max(state.resistance, land.nativeStrength * 0.5));
  }
  for (const rival of land.discoveredBy) {
    if (rival === nationId || !world.nations.some((nation) => nation.id === rival && isNationActive(nation))) continue;
    const relation = getRelation(world, nationId, rival);
    relation.opinion = Math.max(-100, relation.opinion - 8);
    relation.tension = Math.min(100, relation.tension + 6);
  }
  const first = land.discoveredBy[0];
  if (first && first !== nationId && world.nations.some((nation) => nation.id === first && isNationActive(nation))) {
    recordSimulationEvent(world, { category: "diplomacy", nationIds: [first, nationId],
      message: `Colonial rivalry in ${first}: ${nationId} settled ${land.name}, a land first sighted by ${first}.` });
  }
  const colony: Colony = { id: `colony-${index}`, landId: land.id, name: land.name, ownerId: nationId, regionIds: [...land.regionIds],
    foundedYear: currentYear(world), level: 1, autonomy: 15, loyalty: 75, lastIncome: 0, warned: false };
  frontier.colonies.set(colony.id, colony);
  world.occupation.version++;
  updateOccupation(world);
  updateTerritorialClaims(world);
  recordSimulationEvent(world, { category: "politics", nationIds: [nationId],
    message: `Colony founded in ${nationId}: settlers raised an outpost at ${land.name}.` });
  return colony;
}

function chooseLand(world: WorldState, nation: NationRuntime): { land: FrontierLand; distance: number } | undefined {
  const ports = getNationPorts(world, nation.id);
  if (!ports.length) return undefined;
  let best: { land: FrontierLand; distance: number; score: number } | undefined;
  for (const land of getFrontierLands(world)) {
    if (land.settledBy || !land.discoveredBy.includes(nation.id)) continue;
    if ((world.frontier?.settleCooldown?.get(`${nation.id}:${land.id}`) ?? 0) > world.time.slowTick) continue;
    const near = findNearestPort(world, ports, land);
    if (!near) continue;
    const score = land.richness * 2 - near.distance * 6 - land.nativeStrength * 3 + land.regionIds.length * 0.5;
    if (!best || score > best.score) best = { land, distance: near.distance, score };
  }
  return best;
}

/**
 * Lets nations that know of unclaimed land try to settle it, about once per season.
 *
 * @param world World to update.
 */
export function updateColonization(world: WorldState): void {
  const frontier = world.frontier;
  if (!frontier || world.time.slowTick === 0 || world.time.slowTick % COLONIZATION_INTERVAL !== 0) return;
  const seed = world.worldSeed ?? 0;
  // The order rotates each season so that no nation id always settles first.
  const order = world.nations.filter(isNationActive).sort((a, b) =>
    identityHash(`${seed}:colonize-order:${a.id}:${world.time.slowTick}`) - identityHash(`${seed}:colonize-order:${b.id}:${world.time.slowTick}`));
  for (const nation of order) {
    const character = getNationCharacter(world, nation.id);
    const chance = 10 + Math.round(40 * (character.aggression * 0.5 + character.innovation * 0.2 + (1 - character.thrift) * 0.3));
    if (identityHash(`${seed}:${nation.id}:colonize:${world.time.slowTick}`) % 100 >= chance) continue;
    const choice = chooseLand(world, nation);
    if (!choice) continue;
    const cost = COLONY_BASE_COST + COLONY_COST_PER_REGION * choice.land.regionIds.length;
    if (!spendTreasury(nation.treasury, "construction", cost)) continue;
    const fleet = Math.min(3, getNavalPower(world, nation.id));
    const success = Math.max(25, Math.min(95, Math.round(98 - choice.land.nativeStrength * 55 + fleet * 3 - choice.distance * 10)));
    if (identityHash(`${seed}:${nation.id}:${choice.land.id}:settle:${world.time.slowTick}`) % 100 >= success) {
      (frontier.settleCooldown ??= new Map()).set(`${nation.id}:${choice.land.id}`, world.time.slowTick + SETTLE_RETRY_SLOW_TICKS);
      choice.land.nativeStrength = Math.min(1, Math.round((choice.land.nativeStrength + 0.03) * 100) / 100);
      recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
        message: `Colony failed in ${nation.id}: settlers were driven from ${choice.land.name} by its defenders.` });
      continue;
    }
    foundColony(world, nation.id, choice.land);
  }
}

function levelForAge(age: number): number {
  let level = 1;
  for (let i = 1; i < LEVEL_AGES.length; i++) if (age >= LEVEL_AGES[i]!) level = i + 1;
  return level;
}

function mapDistance(world: WorldState, a: MesoRegionId, b: MesoRegionId): number {
  const regions = getMesoById(world);
  const from = regions.get(a)?.center, to = regions.get(b)?.center;
  return from && to ? Math.hypot(from.x - to.x, from.y - to.y) / Math.max(1, world.width) : 0.5;
}

/**
 * Computes the loyalty a colony drifts toward.
 *
 * @param world World to read.
 * @param colony Colony to evaluate.
 * @param owner Its mother country.
 * @returns A target between 0 and 100.
 */
export function getLoyaltyTarget(world: WorldState, colony: Colony, owner: NationRuntime): number {
  const distance = mapDistance(world, colony.regionIds[0]!, owner.capitalMesoId);
  const atWar = world.wars.some((war) => war.nationAId === owner.id || war.nationBId === owner.id);
  const fleet = Math.min(12, getNavalPower(world, owner.id) * 4) + (getNavalSupremacyHolder(world) === owner.id ? 10 : 0);
  const unrest = getDomesticUnrest(world, owner.id).pressure;
  // Mature colonies chafe at distant rule more than young outposts do.
  const maturity = Math.min(12, (currentYear(world) - colony.foundedYear) * 0.4);
  const target = 78 - 45 * distance + fleet - unrest * 0.25 - (atWar ? 8 : 0) + colony.autonomy * 0.15 - colony.level * 4 - maturity + CHARTER_EFFECTS[colony.charter ?? "royal"].loyalty;
  return Math.max(0, Math.min(100, target));
}

function takeShare(owner: NationRuntime, share: number) {
  const resources = createNationResources();
  for (const key of ["steel", "fuel", "manpower", "weapons"] as const) {
    const taken = Math.floor(owner.resources[key] * share);
    owner.resources[key] = Math.max(0, owner.resources[key] - taken);
    resources[key] = taken;
  }
  return resources;
}

/**
 * Founds a new nation on a province that no nation (or a mother country) holds.
 *
 * @param world World to update.
 * @param province Province (or unclaimed districts forming a new province) that becomes the nation's land.
 * @param parent Mother country whose claims, stores and government the nation inherits, if any.
 * @returns The new nation.
 */
export function foundNationOnProvince(world: WorldState, province: MacroRegionId | readonly MesoRegionId[], parent: NationRuntime | null): NationRuntime {
  const newId = createNationId(world.nations.length);
  updateTerritorialClaims(world);
  if (typeof province !== "string") {
    const id = `macro-founded-${world.nations.length}` as MacroRegionId;
    world.macroRegions.push({ id, nationId: newId, mesoRegionIds: [...province], isCore: false });
    province = id;
  }
  const macro = world.macroRegions.find((item) => item.id === province)!;
  const regions = getMesoById(world);
  const capitalId = macro.mesoRegionIds.find((id) => regions.get(id)?.building !== "port") ?? macro.mesoRegionIds[0]!;
  const held = parent ? world.macroRegions.filter((item) => item.nationId === parent.id).reduce((sum, item) => sum + item.mesoRegionIds.length, 0) : 1;
  const share = Math.max(0.05, Math.min(0.4, macro.mesoRegionIds.length / Math.max(1, held)));
  const claimIds = new Set(macro.mesoRegionIds);
  if (parent) inheritTerritorialClaims(world, parent.id, newId, claimIds);
  macro.nationId = newId;
  refreshProvinces(world);
  regions.get(capitalId)!.building = "capital";
  const unitRange = WORLD_BALANCE.production.unitSlowTickRange;
  const declareRange = WORLD_BALANCE.war.declare.slowTickRange;
  const nation: NationRuntime = {
    id: newId, capitalMesoId: capitalId, macroRegionIds: [macro.id],
    unitRoles: { defenseUnitIds: [], occupationUnitIds: [] }, capitalFallCount: 0, surrenderScore: 0, initialUnitCount: 2,
    initialCityCount: 1, warCooperation: WORLD_BALANCE.war.cooperation.max, warCooperationBoost: 0,
    resources: parent ? takeShare(parent, share) : { ...createNationResources(), steel: 6, fuel: 6, manpower: 10, weapons: 4 },
    treasury: splitTreasury(parent?.treasury, share), food: splitFoodSupply(parent?.food, share),
    resourceFlow: createNationResourceFlow(),
    nextUnitProductionTick: unitRange.min > 0 && unitRange.max > 0 ? nextScheduledTickRange(world.time.slowTick, unitRange.min, unitRange.max, world.simRng) : Number.POSITIVE_INFINITY,
    nextWarDeclarationTick: declareRange.min > 0 && declareRange.max > 0 ? nextScheduledTickRange(world.time.slowTick, declareRange.min, declareRange.max, world.simRng) : Number.POSITIVE_INFINITY,
  };
  world.nations.push(nation);
  for (let i = 0; i < 2; i++) world.units.push(createDefaultUnit(createUnitId(world.unitIdCounter++), newId, capitalId));
  for (const id of claimIds) world.annexations?.delete(id);
  if (parent) establishRevolutionaryGovernment(world, parent, nation);
  world.occupation.version++;
  updateOccupation(world);
  updateTerritorialClaims(world);
  return nation;
}

// Founds the colony's own state and, unless independence was granted, opens the war against the mother country.
function declareIndependence(world: WorldState, colony: Colony, owner: NationRuntime, peaceful: boolean): void {
  const macro = world.macroRegions.find((item) => item.mesoRegionIds.some((id) => colony.regionIds.includes(id)) && item.nationId === owner.id);
  if (!macro) return;
  const nation = foundNationOnProvince(world, macro.id, owner);
  world.frontier!.colonies.delete(colony.id);
  recordSimulationEvent(world, { category: "politics", nationIds: [owner.id, nation.id],
    message: peaceful ? `Colonial independence granted in ${owner.id}: ${colony.name} left as ${nation.id} by agreement.`
      : `Colonial independence in ${owner.id}: ${colony.name} declared itself ${nation.id}.` });
  if (peaceful) {
    const relation = getRelation(world, owner.id, nation.id);
    relation.opinion = Math.min(100, relation.opinion + 30);
    return;
  }
  const war = declareWar(world.wars, nation.id, owner.id, world.time.fastTick);
  if (war) war.cause = "colonial-independence";
}

/**
 * Grants a settled colony its charter from the mother country's character: thrifty mothers hand it to a company, cooperative ones let it govern itself.
 *
 * @param world World to read the character from.
 * @param colony Colony that has just become a settlement.
 * @param owner Mother country.
 */
function grantCharter(world: WorldState, colony: Colony, owner: NationRuntime): void {
  const character = getNationCharacter(world, owner.id);
  colony.charter = character.thrift >= 0.7 ? "company" : character.cooperation >= 0.65 ? "proprietary" : "royal";
  if (colony.charter === "royal") return;
  colony.autonomy = Math.min(100, colony.autonomy + CHARTER_EFFECTS[colony.charter].autonomy);
  recordSimulationEvent(world, { category: "politics", nationIds: [owner.id],
    message: `Colonial charter in ${owner.id}: ${colony.name} received a ${colony.charter} charter.` });
}

function reviewColony(world: WorldState, colony: Colony, year: number): void {
  const owners = getOwnerByMesoId(world);
  const holder = owners.get(colony.regionIds[0]!);
  if (!holder) { world.frontier!.colonies.delete(colony.id); return; }
  // A conquered colony changes hands and resents it.
  if (holder !== colony.ownerId) {
    colony.ownerId = holder;
    colony.loyalty = Math.max(0, colony.loyalty - 20);
    colony.warned = false;
  }
  const owner = world.nations.find((nation) => nation.id === holder);
  if (!owner || !isNationActive(owner)) return;
  const level = levelForAge(year - colony.foundedYear);
  if (level > colony.level) {
    colony.level = level;
    seedColonists(world, owner, colony.regionIds, 1 + level);
    recordSimulationEvent(world, { category: "politics", nationIds: [owner.id], message: `Colony grew in ${owner.id}: ${colony.name} became a ${level >= 4 ? "thriving province" : level === 3 ? "colony" : "settlement"}.` });
  }
  if (colony.level >= 2 && !colony.charter) grantCharter(world, colony, owner);
  // Fever sometimes strikes young settlements.
  if (colony.level <= 2 && identityHash(`${world.worldSeed ?? 0}:${colony.id}:fever:${year}`) % 100 < FEVER_PERCENT) {
    colony.loyalty = Math.max(0, colony.loyalty - 10);
    recordSimulationEvent(world, { category: "politics", nationIds: [owner.id], message: `Colonial fever in ${owner.id}: fever struck the settlers at ${colony.name}.` });
  }
  // A long-loyal thriving province stops being a colony.
  if (colony.level >= 4 && colony.loyalty >= INTEGRATION_LOYALTY && year - colony.foundedYear >= INTEGRATION_AGE) {
    for (const macro of world.macroRegions) if (macro.nationId === owner.id && macro.mesoRegionIds.some((id) => colony.regionIds.includes(id))) macro.isCore = true;
    world.frontier!.colonies.delete(colony.id);
    recordSimulationEvent(world, { category: "politics", nationIds: [owner.id], message: `Colony integrated in ${owner.id}: ${colony.name} became an ordinary province.` });
    return;
  }
  const land = world.frontier!.lands.get(colony.landId);
  const income = Math.round((land?.richness ?? 1) * colony.level * COLONY_INCOME_FACTOR * CHARTER_EFFECTS[colony.charter ?? "royal"].income * 10) / 10;
  colony.lastIncome = income;
  // Pirates may seize a treasure fleet that a weak navy cannot escort.
  const haven = getPirateHavens(world).find((item) => getNavalPower(world, owner.id) < item.strength &&
    identityHash(`${world.worldSeed ?? 0}:${colony.id}:treasure:${year}`) % 100 < TREASURE_SEIZURE_PERCENT);
  if (haven) {
    haven.loot += income;
    haven.strength += 0.3;
    colony.lastIncome = 0;
    recordSimulationEvent(world, { category: "military", nationIds: [owner.id],
      message: `Treasure fleet lost in ${owner.id}: the ${haven.crew} seized the tribute of ${colony.name}.` });
  } else if (owner.treasury) owner.treasury.balance += income;
  // Colonial cargoes include fuel for the mother country's fleet, up to a stockpile cap.
  owner.resources.fuel = Math.min(COLONY_FUEL_CAP, owner.resources.fuel + income * COLONY_FUEL_FACTOR);
  const target = getLoyaltyTarget(world, colony, owner);
  colony.loyalty = Math.max(0, Math.min(100, colony.loyalty + Math.sign(target - colony.loyalty) * Math.min(10, Math.abs(target - colony.loyalty))));
  if (colony.loyalty >= UNREST_LOYALTY) { colony.warned = false; return; }
  if (!colony.warned) {
    colony.warned = true;
    const announced = world.frontier!.unrestAnnounced ??= new Map();
    if (year - (announced.get(owner.id) ?? -Infinity) >= UNREST_ANNOUNCE_YEARS) {
      announced.set(owner.id, year);
      recordSimulationEvent(world, { category: "politics", nationIds: [owner.id], message: `Colonial unrest in ${owner.id}: ${colony.name} grows restless under distant rule.` });
    }
  }
  if (colony.loyalty >= INDEPENDENCE_LOYALTY || colony.level < 2 || getWarDeclarationMode(world) === "off") return;
  if (identityHash(`${world.worldSeed ?? 0}:${colony.id}:independence:${year}`) % 100 >= INDEPENDENCE_PERCENT) return;
  // Only a nation with land at home can let a colony go; the colony must not be its last province.
  if (world.macroRegions.filter((macro) => macro.nationId === owner.id).length < 2) return;
  const character = getNationCharacter(world, owner.id);
  const dominant = getNavalPower(world, owner.id) >= 3 || getNavalSupremacyHolder(world) === owner.id;
  if (dominant && colony.loyalty > 12) {
    colony.loyalty = Math.min(100, colony.loyalty + 30);
    colony.level = Math.max(1, colony.level - 1);
    recordSimulationEvent(world, { category: "military", nationIds: [owner.id], message: `Colonial revolt crushed in ${owner.id}: warships restored order in ${colony.name}.` });
    return;
  }
  if (character.cooperation >= 0.65 && colony.autonomy < 60 && colony.level < 4) {
    colony.autonomy = Math.min(100, colony.autonomy + 35);
    colony.loyalty = Math.min(100, colony.loyalty + 25);
    recordSimulationEvent(world, { category: "politics", nationIds: [owner.id], message: `Colonial self-rule in ${owner.id}: ${colony.name} won wide self-rule.` });
    return;
  }
  declareIndependence(world, colony, owner, character.cooperation >= 0.75);
}

/**
 * Reviews every colony once per in-world year: growth, tribute, loyalty, and the chance of unrest or independence.
 *
 * @param world World to update.
 */
export function updateColonies(world: WorldState): void {
  const frontier = world.frontier;
  if (!frontier?.colonies.size || world.time.slowTick === 0 || world.time.slowTick % 36 !== 0) return;
  const year = currentYear(world);
  if (frontier.lastColonyYear === year) return;
  frontier.lastColonyYear = year;
  for (const colony of [...frontier.colonies.values()]) reviewColony(world, colony, year);
}
