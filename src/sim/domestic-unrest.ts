import { isFamineRevolution } from "./food-supply";
import { taxUnrestPerTick } from "./treasury";
import { WORLD_BALANCE } from "../data/balance";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";
import { isNationActive } from "./nation-active";
import { getNationName } from "./nation-identity";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getAdjacentNationPairs } from "./world-cache";
import { getArmsRaceUnrest } from "./arms-race";
import { getGovernanceUnrest } from "./territorial-governance";
export interface NationalUnrest {
  pressure: number; lowSupportSlowTicks: number; lastSlowTick: number; cooldownUntilSlowTick: number;
  phase: "stable" | "discontent" | "crisis" | "revolution" | "recovering"; revolutions: number;
}
export interface DomesticUnrestState { byNationId: Map<NationId, NationalUnrest> }
export function getDomesticUnrest(world: WorldState, id: NationId): NationalUnrest {
  const state = world.domesticUnrest ??= { byNationId: new Map() };
  let item = state.byNationId.get(id);
  if (!item) { item = { pressure: 0, lowSupportSlowTicks: 0, lastSlowTick: world.time.slowTick, cooldownUntilSlowTick: 0, phase: "stable", revolutions: 0 }; state.byNationId.set(id, item); }
  return item;
}
export function getRevolutionRisk(world: WorldState, id: NationId): number {
  const item = world.domesticUnrest?.byNationId.get(id);
  if (!item || world.time.slowTick < item.cooldownUntilSlowTick) return 0;
  return Math.min(1, Math.max(item.pressure / 100, item.lowSupportSlowTicks / WORLD_BALANCE.war.civilWar.minimumCrisisSlowTicks * 0.8));
}
/** Share of the world's land above which a nation is overstretched, and the unrest per slow tick for each unit of share above it. */
export const OVERSTRETCH_SHARE = 0.4;
export const OVERSTRETCH_UNREST = 6;

/**
 * Returns the unrest per slow tick a nation suffers from holding too large a share of the world.
 *
 * @param nationLand Regions the nation holds.
 * @param worldLand Regions held by every active nation.
 * @returns Zero below the overstretch share.
 */
export function getOverstretchUnrest(nationLand: number, worldLand: number): number {
  return worldLand > 0 ? Math.max(0, nationLand / worldLand - OVERSTRETCH_SHARE) * OVERSTRETCH_UNREST : 0;
}

export function updateDomesticUnrest(world: WorldState): void {
  const balance = WORLD_BALANCE.war.civilWar;
  const worldLand = hasPoliticalTurbulence(world) ? world.nations.reduce((sum, nation) => sum + (isNationActive(nation) ? nation.macroRegionIds.length : 0), 0) : 0;
  for (const nation of world.nations) {
    const item = getDomesticUnrest(world, nation.id), previousTick = item.lastSlowTick, elapsed = Math.max(0, world.time.slowTick - previousTick);
    item.lastSlowTick = world.time.slowTick;
    if (!balance.enabled || !elapsed) continue;
    const atWar = world.wars.some((war) => war.nationAId === nation.id || war.nationBId === nation.id);
    const vulnerable = isNationActive(nation) && atWar && nation.warCooperation < balance.warningSupport;
    const before = item.phase, pressureBefore = item.pressure;
    if (vulnerable && world.time.slowTick >= item.cooldownUntilSlowTick) {
      const severity = Math.max(0, Math.min(1, 1 - nation.warCooperation / balance.warningSupport));
      item.pressure = item.pressure + Math.max(0, world.time.slowTick - Math.max(previousTick, item.cooldownUntilSlowTick)) * (0.25 + severity * 0.25);
      item.lowSupportSlowTicks += Math.max(0, world.time.slowTick - Math.max(previousTick, item.cooldownUntilSlowTick));
    } else {
      item.pressure -= elapsed * (atWar ? 0.3 : 0.8);
      item.lowSupportSlowTicks = Math.max(0, item.lowSupportSlowTicks - elapsed * (atWar ? 1 : 2));
    }
    const active = isNationActive(nation);
    if (active) {
      item.pressure += elapsed * taxUnrestPerTick(nation.treasury);
      if (hasPoliticalTurbulence(world)) item.pressure += elapsed * (getGovernanceUnrest(nation) + getOverstretchUnrest(nation.macroRegionIds.length, worldLand) + getArmsRaceUnrest(world, nation.id));
      if (hasPoliticalTurbulence(world) && (nation.politics?.suppression?.until ?? 0) > world.time.slowTick) {
        item.pressure += elapsed * 1.05;
      }
      if (world.settings?.foodEnabled !== false && nation.food) item.pressure += elapsed * (1 - nation.food.rationCoverage) * 3;
    }
    const famineRevolution = active && isFamineRevolution(world, nation.food) &&
      item.pressure >= 100 && world.time.slowTick >= item.cooldownUntilSlowTick;
    item.pressure = Math.max(0, Math.min(100, item.pressure));
    item.phase = famineRevolution ? "revolution" : !vulnerable && item.pressure > 0 && item.pressure < pressureBefore ? "recovering" : item.pressure >= 100 && item.lowSupportSlowTicks >= balance.minimumCrisisSlowTicks && nation.warCooperation <= balance.criticalSupport && world.time.slowTick >= item.cooldownUntilSlowTick ? "revolution" : item.pressure >= 60 ? "crisis" : item.pressure > 0 ? "discontent" : "stable";
    if (before !== item.phase && (item.phase === "crisis" || (item.phase === "recovering" && before === "crisis"))) recordSimulationEvent(world, {
      category: "diplomacy", nationIds: [nation.id], message: `${getNationName(world, nation.id)}: domestic unrest ${item.phase} (${Math.round(item.pressure)}/100).` });
  }
}
/** True when sustained national grievance alone justifies a revolution once pressure has built up. */
export function isGrievanceRevolution(world: WorldState, nation: { identityStability?: { grievance: number } }): boolean {
  return hasPoliticalTurbulence(world) && (nation.identityStability?.grievance ?? 0) >= WORLD_BALANCE.war.civilWar.minimumRevolutionGrievance;
}
export function canRevolt(world: WorldState, id: NationId): boolean {
  const nation = world.nations.find((item) => item.id === id), unrest = getDomesticUnrest(world, id), balance = WORLD_BALANCE.war.civilWar;
  if (nation && isNationActive(nation) && unrest.pressure >= 100 &&
    world.time.slowTick >= unrest.cooldownUntilSlowTick && isGrievanceRevolution(world, nation)) return true;
  if (nation && isNationActive(nation) && unrest.pressure >= 100 &&
    world.time.slowTick >= unrest.cooldownUntilSlowTick && isFamineRevolution(world, nation.food)) return true;
  return !!nation && nation.warCooperation <= balance.criticalSupport && unrest.pressure >= 100 &&
    unrest.lowSupportSlowTicks >= balance.minimumCrisisSlowTicks && world.time.slowTick >= unrest.cooldownUntilSlowTick &&
    world.wars.some((war) => war.nationAId === id || war.nationBId === id);
}
/** Unrest pressure a revolution next door adds to each neighbor, and the pressure above which a nation is already restless. */
export const REVOLUTIONARY_WAVE_UNREST = 12;

/**
 * Lets a revolution stir unrest in the nations bordering the parent and the rebels.
 *
 * @param world World to update.
 * @param parent Nation that lost land to the revolt.
 * @param rebel Nation founded by the rebels.
 */
export function spreadRevolutionaryWave(world: WorldState, parent: NationId, rebel: NationId): void {
  const touched: NationId[] = [];
  for (const [a, b] of getAdjacentNationPairs(world)) {
    for (const [self, other] of [[a, b], [b, a]] as const) {
      if ((self !== parent && self !== rebel) || other === parent || other === rebel || touched.includes(other)) continue;
      const neighbor = world.nations.find((nation) => nation.id === other);
      if (!neighbor || !isNationActive(neighbor)) continue;
      const unrest = getDomesticUnrest(world, other);
      unrest.pressure = Math.min(100, unrest.pressure + REVOLUTIONARY_WAVE_UNREST);
      touched.push(other);
    }
  }
  if (touched.length) recordSimulationEvent(world, { category: "politics", nationIds: [parent, ...touched.slice(0, 3)],
    message: `Revolutionary wave: the revolt in ${parent} stirs unrest in ${touched.slice(0, 3).join(", ")}.` });
}

export function recordRevolution(world: WorldState, parent: NationId, rebel: NationId): void {
  spreadRevolutionaryWave(world, parent, rebel);
  for (const id of [parent, rebel]) {
    const unrest = getDomesticUnrest(world, id); unrest.pressure = 0; unrest.lowSupportSlowTicks = 0;
    unrest.cooldownUntilSlowTick = world.time.slowTick + WORLD_BALANCE.war.civilWar.revolutionCooldownSlowTicks; unrest.phase = "stable";
  }
  getDomesticUnrest(world, parent).revolutions++;
}
export function relieveUnrestAfterPeace(world: WorldState, id: NationId): void {
  const item = getDomesticUnrest(world, id), stillFighting = world.wars.some((war) => war.nationAId === id || war.nationBId === id);
  item.pressure = Math.max(0, item.pressure - (stillFighting ? 5 : 35));
  if (!stillFighting) { item.cooldownUntilSlowTick = Math.max(item.cooldownUntilSlowTick, world.time.slowTick + 90); item.phase = item.pressure ? "recovering" : "stable"; }
}
