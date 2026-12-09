// Turns the end of a long war into domestic fallout: the victor parades, the loser looks for traitors, and the peace gets a name.
import { createPlaceName } from "./commerce-state";
import { getRelation } from "./diplomacy";
import { getDomesticUnrest } from "./domestic-unrest";
import { isNationActive } from "./nation-active";
import { getNationName } from "./nation-identity";
import { recordEventMark } from "./outbreaks";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { fastTicksToDays } from "./time";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** A war being watched until it ends. */
export interface WatchedWar {
  nationAId: NationId;
  nationBId: NationId;
  startFastTick: number;
  landA: number;
  landB: number;
}

/** Days a war must last for its ending to leave a mark, and the unrest swing for the victor (relief) and the loser (stab-in-the-back). */
export const AFTERMATH_MIN_DAYS = 730;
export const VICTORY_RELIEF = 8;
export const DEFEAT_UNREST = 12;

/** Tension a treaty removes from the pair, and the grievance of revenge it leaves in the loser. */
export const TREATY_CALM = 20;
export const TREATY_REVANCHISM = 10;

function getLand(world: WorldState, id: NationId): number {
  const nation = world.nations.find((item) => item.id === id);
  return nation && isNationActive(nation) ? nation.macroRegionIds.length : 0;
}

/**
 * Watches wars and, when a long one ends, shifts unrest to the victor and loser and records a named treaty.
 *
 * @param world World to update.
 */
export function updateWarAftermath(world: WorldState): void {
  if (!hasPoliticalTurbulence(world)) return;
  const watched = world.watchedWars ??= new Map();
  const openIds = new Set<string>();
  for (const war of world.wars) {
    openIds.add(war.id);
    if (!watched.has(war.id)) watched.set(war.id, { nationAId: war.nationAId, nationBId: war.nationBId, startFastTick: world.time.fastTick,
      landA: getLand(world, war.nationAId), landB: getLand(world, war.nationBId) });
  }
  for (const [id, entry] of [...watched]) {
    if (openIds.has(id)) continue;
    watched.delete(id);
    if (fastTicksToDays(world.time.fastTick - entry.startFastTick) < AFTERMATH_MIN_DAYS) continue;
    const gainA = getLand(world, entry.nationAId) - entry.landA, gainB = getLand(world, entry.nationBId) - entry.landB;
    if (gainA === gainB) continue;
    const [winner, loser] = gainA > gainB ? [entry.nationAId, entry.nationBId] : [entry.nationBId, entry.nationAId];
    const winnerNation = world.nations.find((nation) => nation.id === winner);
    if (!winnerNation || !isNationActive(winnerNation)) continue;
    const winnerUnrest = getDomesticUnrest(world, winner);
    winnerUnrest.pressure = Math.max(0, winnerUnrest.pressure - VICTORY_RELIEF);
    const loserNation = world.nations.find((nation) => nation.id === loser);
    if (loserNation && isNationActive(loserNation)) {
      const loserUnrest = getDomesticUnrest(world, loser);
      loserUnrest.pressure = Math.min(100, loserUnrest.pressure + DEFEAT_UNREST);
    }
    const relation = getRelation(world, winner, loser);
    relation.tension = Math.max(0, relation.tension - TREATY_CALM);
    relation.grievance = Math.min(100, relation.grievance + TREATY_REVANCHISM);
    if (loserNation) recordEventMark(world, { kind: "treaty", fromId: winnerNation.capitalMesoId, toId: loserNation.capitalMesoId });
    const treaty = createPlaceName(world, winnerNation.capitalMesoId);
    recordSimulationEvent(world, { category: "diplomacy", nationIds: [winner, loser],
      message: `Treaty of ${treaty}: ${getNationName(world, winner)} celebrates victory over ${getNationName(world, loser)}, whose people hunt for traitors.` });
  }
}
