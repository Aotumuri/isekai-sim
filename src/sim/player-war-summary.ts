// Summarizes each of the possessed nation's wars: who holds what, how it is trending, losses and how close each side is to giving in.
import type { NationId } from "../worldgen/nation";
import { getPlayerNation, type PlayerNation } from "./player-nation";
import { findWar, getWarCasualties } from "./war-state";
import { WORLD_BALANCE } from "../data/balance";
import { getOwnerByMesoId } from "./world-cache";
import type { WorldState } from "./world-state";

/** Occupation samples kept per war, one per slow tick. */
export const WAR_HISTORY_SAMPLES = 10;

/** One war as the possession deck shows it. */
export interface PlayerWarSummary {
  enemyId: NationId;
  days: number;
  /** Enemy districts the player holds. */
  weHold: number;
  /** Player districts the enemy holds. */
  theyHold: number;
  /** Change of (weHold - theyHold) over the kept history. */
  trend: number;
  /** Days the trend covers. */
  trendDays: number;
  /** Manpower each side has lost. */
  ourLosses: number;
  theirLosses: number;
  /** Progress toward surrender, 0..1. */
  ourCollapse: number;
  theirCollapse: number;
}

/**
 * Records how many districts each side holds, for the trend; runs once per slow tick.
 *
 * @param world World to read.
 * @param player The possessed nation; its war history is updated.
 */
export function recordPlayerWarHistory(world: WorldState, player: PlayerNation): void {
  const history = (player.warHistory ??= new Map());
  for (const enemyId of history.keys()) if (!findWar(world.wars, player.nationId, enemyId)) history.delete(enemyId);
  for (const war of world.wars) {
    if (war.nationAId !== player.nationId && war.nationBId !== player.nationId) continue;
    const enemyId = war.nationAId === player.nationId ? war.nationBId : war.nationAId;
    const [weHold, theyHold] = countHoldings(world, player.nationId, enemyId);
    const samples = history.get(enemyId) ?? [];
    samples.push({ tick: world.time.fastTick, balance: weHold - theyHold });
    history.set(enemyId, samples.slice(-WAR_HISTORY_SAMPLES));
  }
}

/**
 * Summarizes every war of the possessed nation.
 *
 * @param world World to read.
 * @returns One summary per enemy, in war order.
 */
export function getPlayerWarSummaries(world: WorldState): PlayerWarSummary[] {
  const player = getPlayerNation(world);
  if (!player) return [];
  const threshold = Math.max(0.001, WORLD_BALANCE.war.surrender.threshold);
  const surrenderOf = (id: NationId) => Math.min(1, (world.nations.find((nation) => nation.id === id)?.surrenderScore ?? 0) / threshold);
  const result: PlayerWarSummary[] = [];
  for (const war of world.wars) {
    if (war.nationAId !== player.nationId && war.nationBId !== player.nationId) continue;
    const enemyId = war.nationAId === player.nationId ? war.nationBId : war.nationAId;
    const [weHold, theyHold] = countHoldings(world, player.nationId, enemyId);
    const first = player.warHistory?.get(enemyId)?.[0];
    result.push({
      enemyId, days: Math.max(0, world.time.fastTick - war.startedAtFastTick), weHold, theyHold,
      trend: first ? weHold - theyHold - first.balance : 0,
      trendDays: first ? world.time.fastTick - first.tick : 0,
      ourLosses: getWarCasualties(war, player.nationId), theirLosses: getWarCasualties(war, enemyId),
      ourCollapse: surrenderOf(player.nationId), theirCollapse: surrenderOf(enemyId),
    });
  }
  return result;
}

/** Districts each side occupies in the other's land. */
function countHoldings(world: WorldState, nationId: NationId, enemyId: NationId): [number, number] {
  const owners = getOwnerByMesoId(world);
  let ours = 0, theirs = 0;
  for (const [mesoId, occupier] of world.occupation.mesoById) {
    const owner = owners.get(mesoId);
    if (occupier === nationId && owner === enemyId) ours++;
    else if (occupier === enemyId && owner === nationId) theirs++;
  }
  return [ours, theirs];
}
