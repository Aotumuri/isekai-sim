import { daysToSlowTicks } from "./time";
import { getRegionalPopulations } from "./regional-population";
import { isMilitaryFunded } from "./military-funding";
import { WORLD_BALANCE } from "../data/balance";
import type { NationId } from "../worldgen/nation";
import type { NationRuntime } from "./nation-runtime";
import type { UnitState } from "./unit";
import type { WorldState } from "./world-state";
import { getNationCharacter } from "./nation-character";
import { getOwnerByMesoId } from "./world-cache";
import { getDevelopedUnitWeaponCost } from "./equipment-development";
import { getUnitEquipmentFulfillment } from "./reorganization";
import { isNationRegionSupplied } from "./supply-assessment";
import { recordSimulationEvent } from "./simulation-settings";
import { collectMobilizationThreats } from "./mobilization-threat";
import { buildWarAdjacency } from "./war-state";

export { getMobilizationThreat } from "./mobilization-threat";

export type MobilizationPolicy = "automatic" | "limited" | "total";
export type MobilizationPhase = "standing" | "alert" | "mobilizing" | "war" | "demobilizing";
export interface NationalMobilization {
  policy: MobilizationPolicy; phase: MobilizationPhase; readiness: number; threat: number;
  burden: number; continuousDeployment: number; appliedSupportPenalty: number;
  supportBeforeStrain?: number; lastEffectiveSupport?: number;
  standingArmy: number; maximumArmy: number; authorizedArmy: number; landUnits: number; deployedManpower: number;
  quietSinceSlowTick: number; lastSlowTick: number; lastDemobilizationTick: number;
  recruited: number; demobilized: number; returnedManpower: number; recoveredWeapons: number; strainBand: number;
}
export interface MobilizationState { byNationId: Map<NationId, NationalMobilization> }
export const DEMOBILIZATION_GRACE_DAYS = 300;
const DEMOBILIZATION_GRACE = daysToSlowTicks(DEMOBILIZATION_GRACE_DAYS);
const DEMOBILIZATION_INTERVAL = daysToSlowTicks(50);
const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value));
export function getMobilization(world: WorldState, nationId: NationId): NationalMobilization {
  const state = world.mobilization ??= { byNationId: new Map() };
  let item = state.byNationId.get(nationId);
  if (!item) {
    item = { policy: "automatic", phase: "standing", readiness: 0, threat: 0, burden: 0, continuousDeployment: 0,
      appliedSupportPenalty: 0, standingArmy: 0, maximumArmy: 0, authorizedArmy: 0, landUnits: 0, deployedManpower: 0,
      quietSinceSlowTick: world.time.slowTick, lastSlowTick: world.time.slowTick, lastDemobilizationTick: -DEMOBILIZATION_INTERVAL,
      recruited: 0, demobilized: 0, returnedManpower: 0, recoveredWeapons: 0, strainBand: 0 };
    state.byNationId.set(nationId, item);
  }
  return item;
}
/** Visits every field unit exactly once, without allocating when the shared listing is current. */
export function forEachFieldUnit(world: WorldState, visit: (unit: UnitState) => void): void {
  for (const unit of getFieldUnitListing(world)) visit(unit);
}
function countPooledUnits(world: WorldState): number {
  let total = (world.volunteers?.missions.length ?? 0) * 1000 + (world.exileGovernments?.byNationId.size ?? 0) * 1000000;
  for (const unit of world.units) total += unit.cargoUnits.length;
  for (const mission of world.volunteers?.missions ?? []) total += mission.transitUnits.length * 7;
  for (const record of world.exileGovernments?.byNationId.values() ?? []) total += record.reserveUnits.length * 13;
  return total;
}
const fieldListingByWorld = new WeakMap<WorldState, { fastTick: number; units: UnitState[]; length: number; counter: number; pooled: number; listing: UnitState[] }>();
/** The de-duplicated field-unit listing, rebuilt only when the unit list, cargo or side pools change within a tick. Callers must not mutate it. */
function getFieldUnitListing(world: WorldState): UnitState[] {
  const pooled = countPooledUnits(world);
  const cached = fieldListingByWorld.get(world);
  if (cached && cached.fastTick === world.time.fastTick && cached.units === world.units &&
    cached.length === world.units.length && cached.counter === world.unitIdCounter && cached.pooled === pooled) return cached.listing;
  const listing = buildFieldUnitListing(world);
  fieldListingByWorld.set(world, { fastTick: world.time.fastTick, units: world.units, length: world.units.length, counter: world.unitIdCounter, pooled, listing });
  return listing;
}
export function allFieldUnits(world: WorldState): UnitState[] {
  return getFieldUnitListing(world).slice();
}
function buildFieldUnitListing(world: WorldState): UnitState[] {
  const missions = world.volunteers?.missions ?? [];
  const exiles = world.exileGovernments?.byNationId;
  const result: UnitState[] = [], seen = new Set<string>();
  const visit = (unit: UnitState) => {
    if (seen.has(unit.id)) return; seen.add(unit.id); result.push(unit);
    for (const cargo of unit.cargoUnits) visit(cargo);
  };
  for (const unit of world.units) visit(unit);
  for (const mission of missions) for (const unit of mission.transitUnits) visit(unit);
  for (const record of exiles?.values() ?? []) for (const unit of record.reserveUnits) visit(unit);
  return result;
}
export function allMobilizedUnits(world: WorldState): UnitState[] {
  const units = allFieldUnits(world);
  for (const { unit } of world.defeatedFormations?.withdrawals.values() ?? []) units.push(unit);
  return units;
}

const landTotalsCache = new WeakMap<WorldState, { key: string; owners: unknown; populations: unknown; byNation: Map<NationId, { districts: number; cities: number; population: number }> }>();
/** Totals of a nation's fully controlled land, indexed for all nations in one map pass per slow tick. */
function getNationLandTotals(world: WorldState, nationId: NationId) {
  const owners = getOwnerByMesoId(world);
  const populations = getRegionalPopulations(world);
  const key = `${world.territoryVersion}:${world.occupation.version}:${world.buildingVersion}:${world.time.slowTick}`;
  let cache = landTotalsCache.get(world);
  if (!cache || cache.key !== key || cache.owners !== owners || cache.populations !== populations) {
    const byNation = new Map<NationId, { districts: number; cities: number; population: number }>();
    for (const region of world.mesoRegions) {
      const owner = owners.get(region.id);
      if (region.type === "sea" || !owner) continue;
      const occupier = world.occupation.mesoById.get(region.id);
      if (occupier !== undefined && occupier !== owner) continue;
      let totals = byNation.get(owner);
      if (!totals) byNation.set(owner, totals = { districts: 0, cities: 0, population: 0 });
      totals.population += populations.get(region.id)?.size ?? 0;
      totals.districts += 1;
      if (region.building === "city" || region.building === "capital") totals.cities += 1;
    }
    cache = { key, owners, populations, byNation };
    landTotalsCache.set(world, cache);
  }
  return cache.byNation.get(nationId) ?? { districts: 0, cities: 0, population: 0 };
}
export function getArmyLimits(world: WorldState, nation: NationRuntime, item = getMobilization(world, nation.id)) {
  const { districts, cities, population } = getNationLandTotals(world, nation.id);
  // Population is abstract. Convert one population unit to four infantry divisions
  // of recruitment capacity, independently of the engine's army-size limit.
  const populationCapacity = Math.max(1, population * 4);
  const populationCeiling = Math.min(WORLD_BALANCE.production.maxMobilizedLandUnits, Math.max(24, populationCapacity));
  const support = clamp(nation.warCooperation), personality = getNationCharacter(world, nation.id);
  const maximum = Math.max(4, Math.floor(populationCeiling * (0.2 + support * 0.8) * (1 - item.burden * 0.003)));
  const baselineStanding = Math.max(3, Math.min(24, Math.ceil(3 + cities * 0.65 + districts * 0.08 + personality.aggression * 2)));
  const standing = Math.min(maximum, isMilitaryFunded(world, nation.treasury) ? Math.ceil(baselineStanding * 1.25) : baselineStanding);
  return { populationCapacity, standing, maximum, authorized: Math.max(standing, Math.floor(standing + (maximum - standing) * item.readiness)) };
}
/** Groups units by the nation they count against (volunteers count for their origin). */
function groupUnitsByOwner(units: UnitState[]): Map<NationId, UnitState[]> {
  const byOwner = new Map<NationId, UnitState[]>();
  for (const unit of units) {
    const ownerId = unit.volunteerOriginId ?? unit.nationId;
    const list = byOwner.get(ownerId);
    if (list) list.push(unit);
    else byOwner.set(ownerId, [unit]);
  }
  return byOwner;
}
export function updateMobilization(world: WorldState): void {
  if (!world.settings?.mobilizationEnabled) {
    for (const item of world.mobilization?.byNationId.values() ?? []) { item.lastSlowTick = world.time.slowTick; item.quietSinceSlowTick = world.time.slowTick; }
    return;
  }
  const unitsByOwnerId = groupUnitsByOwner(allMobilizedUnits(world));
  const wars = buildWarAdjacency(world.wars);
  const threats = collectMobilizationThreats(world, world.nations
    .filter((nation) => nation.macroRegionIds.length).map(({ id }) => id), wars);
  for (const nation of world.nations) {
    if (!nation.macroRegionIds.length) continue;
    const item = getMobilization(world, nation.id), elapsed = Math.max(0, world.time.slowTick - item.lastSlowTick);
    if (!elapsed && item.standingArmy > 0) continue;
    const previousThreat = item.threat, previousPhase = item.phase;
    const atWar = wars.has(nation.id);
    item.threat = threats.get(nation.id) ?? 0;
    if (item.policy === "total") item.threat = Math.max(item.threat, 0.95);
    let desired = item.policy === "limited" && !atWar ? Math.min(0.4, item.threat) : item.threat;
    // Ambiguous warnings do not justify permanent mass conscription against civilian opposition.
    if (!atWar && item.threat < 0.7) desired *= 1 - item.burden * 0.008;
    // At maximum threat readiness takes 40 ten-day cycles to rise from zero.
    const direction = desired - item.readiness;
    item.readiness = clamp(item.readiness + Math.sign(direction) * Math.min(Math.abs(direction), elapsed * (direction > 0 ? 0.025 : 0.012)));
    if (item.threat >= 0.7) item.quietSinceSlowTick = world.time.slowTick;
    const limits = getArmyLimits(world, nation, item);
    item.standingArmy = limits.standing; item.maximumArmy = limits.maximum; item.authorizedArmy = limits.authorized;
    const ownUnits = unitsByOwnerId.get(nation.id) ?? [];
    item.landUnits = ownUnits.filter((unit) => unit.domain === "land" && unit.manpower > 0).length;
    item.deployedManpower = ownUnits.reduce((sum, unit) => sum + Math.max(0, unit.manpower) * (unit.domain === "naval" ? 0.5 : 1), 0);
    const support = clamp(nation.warCooperation), safeShare = atWar ? 0.3 + support * 0.2 : 0.12;
    const share = item.deployedManpower / (limits.populationCapacity * WORLD_BALANCE.unit.types.Infantry.manpower);
    if (item.landUnits > item.standingArmy) item.continuousDeployment += elapsed;
    else item.continuousDeployment = Math.max(0, item.continuousDeployment - elapsed * 3);
    const fatigue = 1 + Math.min(1, item.continuousDeployment / 300);
    const change = share > safeShare ? (share - safeShare) * 0.18 * (atWar ? 0.65 : 1.35) * (1.2 - support * 0.45) * fatigue : -(atWar ? 0.04 : 0.18);
    item.burden = clamp(item.burden + change * elapsed, 0, 100);
    item.phase = atWar ? "war" : item.threat >= 0.7 ? "mobilizing" : item.threat > 0.05 ? "alert" : item.readiness > 0.01 || item.landUnits > item.authorizedArmy ? "demobilizing" : "standing";
    if (item.threat > previousThreat && item.threat >= 0.35) nation.nextUnitProductionTick = Math.min(nation.nextUnitProductionTick, world.time.slowTick + 2);
    item.lastSlowTick = world.time.slowTick;
    const band = item.burden >= 70 ? 2 : item.burden >= 40 ? 1 : 0;
    if (previousPhase !== item.phase || band !== item.strainBand) recordSimulationEvent(world, { category: "military", nationIds: [nation.id],
      message: `${nation.id}: ${item.phase}; public strain ${Math.round(item.burden)}/100, authorized army ${item.authorizedArmy}.` });
    item.strainBand = band;
  }
}
/** Restore the latent support value without losing it when strain clamps the displayed value to zero. */
export function restoreMobilizationSupport(world: WorldState, nation: NationRuntime): void {
  const item = world.mobilization?.byNationId.get(nation.id);
  if (item?.supportBeforeStrain !== undefined && item.lastEffectiveSupport !== undefined) {
    nation.warCooperation = clamp(item.supportBeforeStrain + nation.warCooperation - item.lastEffectiveSupport);
  }
}
/** Called once after the existing battlefield support calculation, never accumulated per frame. */
export function applyMobilizationSupport(world: WorldState, nation: NationRuntime): void {
  const item = world.mobilization?.byNationId.get(nation.id); if (!item) return;
  item.appliedSupportPenalty = world.settings?.mobilizationEnabled ? item.burden * 0.004 : 0;
  item.supportBeforeStrain = nation.warCooperation;
  nation.warCooperation = clamp(nation.warCooperation - item.appliedSupportPenalty);
  item.lastEffectiveSupport = nation.warCooperation;
}
export function updateDemobilization(world: WorldState): void {
  if (!world.settings?.mobilizationEnabled) return;
  const owners = getOwnerByMesoId(world), removed = new Set<string>();
  let mobilizedUnits: UnitState[] | undefined;
  for (const nation of world.nations) {
    const item = world.mobilization?.byNationId.get(nation.id);
    if (!item || !nation.macroRegionIds.length || item.threat >= 0.7 || world.time.slowTick - item.quietSinceSlowTick < DEMOBILIZATION_GRACE ||
      world.time.slowTick - item.lastDemobilizationTick < DEMOBILIZATION_INTERVAL || world.wars.some((war) => war.nationAId === nation.id || war.nationBId === nation.id)) continue;
    mobilizedUnits ??= allMobilizedUnits(world);
    const ownUnits = mobilizedUnits.filter((unit) => unit.nationId === nation.id);
    const actual = ownUnits.filter((unit) => unit.domain === "land").length;
    const excess = Math.max(0, actual - item.authorizedArmy), batch = Math.min(excess, Math.max(2, Math.ceil(actual * 0.05)));
    const candidates = world.units.filter((unit) => unit.nationId === nation.id && unit.domain === "land" && unit.manpower > 0 && unit.cargoUnits.length === 0 && !unit.volunteerOriginId && !unit.exileOriginId && !world.militaryAccess?.orders.has(unit.id) &&
      owners.get(unit.regionId) === nation.id && !world.occupation.mesoById.has(unit.regionId) &&
      (!unit.moveToId || owners.get(unit.moveToId) === nation.id) && !unit.amphibiousEmbarkRequested && !unit.amphibiousLandRequested &&
      !world.amphibiousOperations.operationByUnitId.has(unit.id) && !world.amphibiousOperations.capabilityDemandByUnitId.has(unit.id) && !world.offensiveOperations.operationIdByUnitId.has(unit.id) &&
      !world.retreatPlans.retreatIdByUnitId.has(unit.id) && !world.reorganization.planIdByUnitId.has(unit.id) &&
      !world.battles.some((battle) => battle.mesoId === unit.regionId) && isNationRegionSupplied(world, nation.id, unit.regionId)).sort((a, b) => a.org - b.org || a.id.localeCompare(b.id));
    let count = 0;
    for (const unit of candidates.slice(0, batch)) {
      const manpower = Math.max(0, unit.manpower), health = clamp(manpower / WORLD_BALANCE.unit.types[unit.type].manpower);
      const weapons = getDevelopedUnitWeaponCost(unit.type, unit.design) * health * getUnitEquipmentFulfillment(unit) * 0.6;
      nation.resources.manpower += manpower; nation.resources.weapons += weapons;
      nation.resourceFlow.income.manpower += manpower; nation.resourceFlow.delta.manpower += manpower;
      nation.resourceFlow.income.weapons += weapons; nation.resourceFlow.delta.weapons += weapons;
      item.returnedManpower += manpower; item.recoveredWeapons += weapons; item.demobilized++; removed.add(unit.id); count++;
      world.instrumentation?.recordLandUnitLifecycle?.({
        tick: world.time.fastTick, unitId: unit.id, nationId: nation.id, regionId: unit.regionId,
        reason: "demobilization", returnedManpower: manpower, recoveredWeapons: weapons,
      });
    }
    if (!count) continue;
    item.lastDemobilizationTick = world.time.slowTick; item.landUnits = actual - count;
    nation.initialUnitCount = Math.max(ownUnits.length - count, nation.initialUnitCount - count);
    nation.unitRoles.defenseUnitIds = nation.unitRoles.defenseUnitIds.filter((id) => !removed.has(id));
    nation.unitRoles.occupationUnitIds = nation.unitRoles.occupationUnitIds.filter((id) => !removed.has(id));
    recordSimulationEvent(world, { category: "military", nationIds: [nation.id], message: `${nation.id} demobilized ${count} units; surviving personnel returned and equipment was partly recovered.` });
  }
  if (removed.size) world.units = world.units.filter((unit) => !removed.has(unit.id));
}
