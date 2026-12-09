// Fight to the last: a smaller defender that is losing ground may pledge total resistance, steeling its government against peace terms for as long as the war lasts.
import { getRelation } from "./diplomacy";
import { getDomesticUnrest } from "./domestic-unrest";
import { changeResource } from "./international-trade";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { recordEventMark } from "./outbreaks";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getOwnerByMesoId } from "./world-cache";
import type { NationId } from "../worldgen/nation";
import type { NationRuntime } from "./nation-runtime";
import type { WarId } from "./war-state";
import type { WorldState } from "./world-state";

/** One pledge of total resistance, kept until its war ends. */
export interface ResistancePledge {
  warId: WarId;
  /** The pledging nation, or null when the defender considered it and chose not to. */
  nationId: NationId | null;
  enemyId: NationId;
}

/** Extra resolve (against peace terms) a pledging government has. */
export const RESISTANCE_RESOLVE = 30;

/** Unrest the pledge calms in the people, who rally to the flag. */
export const RESISTANCE_RALLY_RELIEF = 8;

/** How many times larger the aggressor must be, at least, for the defender to see its cause as desperate. */
export const RESISTANCE_SIZE_RATIO = 1.4;

/** Opinion a friend needs toward the pledging nation to send arms, the arms sent, and the opinion shifts that follow. */
export const SOLIDARITY_MIN_OPINION = 25;
export const SOLIDARITY_WEAPONS = 12;
export const SOLIDARITY_OPINION = 6;
export const SOLIDARITY_ENEMY_OPINION = -6;

/** Most friends that answer one pledge. */
export const MAX_SOLIDARITY_SENDERS = 2;

/** Chance (percent) that a desperate defender makes the pledge. */
export const RESISTANCE_PERCENT = 70;

/**
 * Returns the resolve bonus a nation's pledge gives against one enemy.
 *
 * @param world World to read.
 * @param nationId Nation weighing peace terms.
 * @param enemyId Nation that proposed them.
 * @returns RESISTANCE_RESOLVE when the nation pledged against that enemy, otherwise zero.
 */
export function getResistanceResolve(world: WorldState, nationId: NationId, enemyId: NationId): number {
  return world.resistancePledges?.some((pledge) => pledge.nationId === nationId && pledge.enemyId === enemyId) ? RESISTANCE_RESOLVE : 0;
}

/**
 * Drops pledges of ended wars and lets desperate defenders pledge total resistance.
 *
 * @param world World to update.
 */
export function updateResistancePledges(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const pledges = world.resistancePledges ??= [];
  const open = new Set(world.wars.map((war) => war.id));
  // Diagnostics: war lengths in days, split by whether the defender pledged.
  const stats = world.warLengthStats ??= { starts: new Map(), pledgedDays: [], otherDays: [] };
  for (const war of world.wars) if (!stats.starts.has(war.id)) stats.starts.set(war.id, world.time.fastTick);
  for (const [id, start] of [...stats.starts]) {
    if (open.has(id as WarId)) continue;
    stats.starts.delete(id);
    (pledges.some((pledge) => pledge.warId === id && pledge.nationId) ? stats.pledgedDays : stats.otherDays).push(world.time.fastTick - start);
  }
  for (let index = pledges.length - 1; index >= 0; index--) if (!open.has(pledges[index]!.warId)) pledges.splice(index, 1);
  if (!world.wars.length) return;
  const owners = getOwnerByMesoId(world), seed = world.worldSeed ?? 0;
  for (const war of world.wars) {
    const defender = world.nations.find((nation) => nation.id === war.defenderId), aggressor = world.nations.find((nation) => nation.id === war.aggressorId);
    if (!defender || !aggressor || !isNationActive(defender) || !isNationActive(aggressor)) continue;
    if (pledges.some((pledge) => pledge.warId === war.id)) continue;
    if (aggressor.macroRegionIds.length < defender.macroRegionIds.length * RESISTANCE_SIZE_RATIO) continue;
    const lostDistrict = [...world.occupation.mesoById].some(([id, occupier]) => occupier === aggressor.id && owners.get(id) === defender.id);
    if (!lostDistrict) continue;
    // Decided once, the first time the defender is both outmatched and losing ground.
    if (identityHash(`${seed}:resist:${war.id}`) % 100 >= RESISTANCE_PERCENT) {
      pledges.push({ warId: war.id, nationId: null, enemyId: aggressor.id });
      continue;
    }
    pledges.push({ warId: war.id, nationId: defender.id, enemyId: aggressor.id });
    world.resistancePledgeCount = (world.resistancePledgeCount ?? 0) + 1;
    const unrest = getDomesticUnrest(world, defender.id);
    unrest.pressure = Math.max(0, unrest.pressure - RESISTANCE_RALLY_RELIEF);
    recordEventMark(world, { kind: "resist", fromId: defender.capitalMesoId });
    sendSolidarity(world, defender, aggressor);
    recordSimulationEvent(world, { category: "military", nationIds: [defender.id, aggressor.id],
      message: `Resistance pledge: ${getNationName(world, defender.id)} vows to fight to the last against ${getNationName(world, aggressor.id)}.` });
  }
}

/** Friendly nations answer a pledge by sending arms, which warms their ties with the defender and cools them toward the aggressor. */
function sendSolidarity(world: WorldState, defender: NationRuntime, aggressor: NationRuntime): void {
  let sent = 0;
  for (const friend of [...world.nations].sort((a, b) => a.id.localeCompare(b.id))) {
    if (sent >= MAX_SOLIDARITY_SENDERS) break;
    if (friend.id === defender.id || friend.id === aggressor.id || !isNationActive(friend)) continue;
    if (world.wars.some((war) => (war.nationAId === friend.id || war.nationBId === friend.id) && (war.nationAId === defender.id || war.nationBId === defender.id))) continue;
    const relation = getRelation(world, friend.id, defender.id);
    if (relation.opinion < SOLIDARITY_MIN_OPINION || friend.resources.weapons < SOLIDARITY_WEAPONS * 2) continue;
    changeResource(friend, "weapons", -SOLIDARITY_WEAPONS);
    changeResource(defender, "weapons", SOLIDARITY_WEAPONS);
    relation.opinion = Math.min(100, relation.opinion + SOLIDARITY_OPINION);
    const enemy = getRelation(world, friend.id, aggressor.id);
    enemy.opinion = Math.max(-100, enemy.opinion + SOLIDARITY_ENEMY_OPINION);
    sent += 1;
    recordSimulationEvent(world, { category: "aid", nationIds: [friend.id, defender.id],
      message: `Arms for the resistance: ${getNationName(world, friend.id)} ships weapons to ${getNationName(world, defender.id)}.` });
  }
}
