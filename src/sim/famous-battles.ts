// Names a battle after its district once it has bled both armies enough, and remembers the bloodiest ones.
import { createPlaceName } from "./commerce-state";
import { getNationName } from "./nation-identity";
import { getDomesticUnrest } from "./domestic-unrest";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { fastTicksToDays } from "./time";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** A battle that earned a name. */
export interface FamousBattle {
  key: string;
  name: string;
  mesoId: MesoRegionId;
  attackerId: NationId;
  defenderId: NationId;
  /** Side that lost fewer soldiers, when the sides lost different amounts. */
  victorId?: NationId;
  /** Combined manpower lost on both sides when the battle was named. */
  losses: number;
  fastTick: number;
}

/** Combined manpower losses at which a battle is named, and most famous battles kept. */
export const FAMOUS_BATTLE_LOSSES = 60;

/** In-world days a pair's bloodiest famous battle stays the record a later battle must beat (ten years). */
export const RECORD_WINDOW_DAYS = 365 * 10;
export const MAX_FAMOUS_BATTLES = 30;

/** Unrest the side that lost fewer soldiers sheds, and the other side gains, when a battle becomes famous. */
export const BATTLE_MORALE_SWING = 4;

/** Victories within the window (in-world days) that make an army's favourite eye the throne, and the unrest this adds. */
export const AMBITION_VICTORIES = 3;
export const AMBITION_WINDOW_DAYS = 365 * 15;
export const AMBITION_UNREST = 10;

/** Share of manpower the losing nation's land units desert in the rout after a famous battle. */
export const ROUT_DESERTION = 0.03;

/**
 * Names battles whose losses passed the threshold; each battle is named once.
 *
 * @param world World to update.
 */
export function updateFamousBattles(world: WorldState): void {
  if (world.battles.length === 0) return;
  const list = world.famousBattles ??= [];
  for (const battle of world.battles) {
    const losses = battle.attackerManpowerLoss + battle.defenderManpowerLoss;
    const key = `${battle.mesoId}:${battle.startedAtFastTick}`;
    if (losses < FAMOUS_BATTLE_LOSSES || list.some((item) => item.key === key)) continue;
    // A battle is famous when it is the bloodiest the same two nations have fought lately.
    const pairKey = [battle.attackerNationId, battle.defenderNationId].sort().join("|");
    const record = list.filter((item) => [item.attackerId, item.defenderId].sort().join("|") === pairKey &&
      fastTicksToDays(world.time.fastTick - item.fastTick) <= RECORD_WINDOW_DAYS).reduce((best, item) => Math.max(best, item.losses), 0);
    if (losses <= record) continue;
    const name = createPlaceName(world, battle.mesoId);
    list.push({ key, name, mesoId: battle.mesoId, attackerId: battle.attackerNationId, defenderId: battle.defenderNationId,
      losses: Math.round(losses), fastTick: world.time.fastTick });
    if (list.length > MAX_FAMOUS_BATTLES) list.shift();
    if (battle.attackerManpowerLoss !== battle.defenderManpowerLoss) {
      const victor = battle.attackerManpowerLoss < battle.defenderManpowerLoss ? battle.attackerNationId : battle.defenderNationId;
      list[list.length - 1]!.victorId = victor;
    }
    if (hasPoliticalTurbulence(world) && list[list.length - 1]!.victorId) {
      const victor = list[list.length - 1]!.victorId!;
      const loser = victor === battle.attackerNationId ? battle.defenderNationId : battle.attackerNationId;
      const victorUnrest = getDomesticUnrest(world, victor), loserUnrest = getDomesticUnrest(world, loser);
      victorUnrest.pressure = Math.max(0, victorUnrest.pressure - BATTLE_MORALE_SWING);
      loserUnrest.pressure = Math.min(100, loserUnrest.pressure + BATTLE_MORALE_SWING);
      for (const unit of world.units) if (unit.nationId === loser && unit.domain === "land") unit.manpower *= 1 - ROUT_DESERTION;
    }
    const newest = list[list.length - 1]!;
    if (hasPoliticalTurbulence(world) && newest.victorId) {
      const victories = list.filter((item) => item.victorId === newest.victorId &&
        fastTicksToDays(world.time.fastTick - item.fastTick) <= AMBITION_WINDOW_DAYS).length;
      if (victories === AMBITION_VICTORIES) {
        const unrest = getDomesticUnrest(world, newest.victorId);
        unrest.pressure = Math.min(100, unrest.pressure + AMBITION_UNREST);
        recordSimulationEvent(world, { category: "politics", nationIds: [newest.victorId],
          message: `General's ambition in ${getNationName(world, newest.victorId)}: after ${victories} famous victories the army's favourite eyes the throne.` });
      }
    }
    recordSimulationEvent(world, { category: "military", nationIds: [battle.attackerNationId, battle.defenderNationId],
      message: `Battle of ${name}: ${getNationName(world, battle.attackerNationId)} and ${getNationName(world, battle.defenderNationId)} lose ${Math.round(losses)} soldiers in a single clash.` });
  }
}

/** In-world days a famous battle stays marked on the map (twenty-five years). */
export const BATTLE_MARKER_DAYS = 365 * 25;

/**
 * Returns how faded a famous battle's map marker is.
 *
 * @param world World to read.
 * @param battle Battle to look at.
 * @returns 0 for a new battle up to 1 when the marker has faded away.
 */
export function getFamousBattleAge(world: WorldState, battle: FamousBattle): number {
  return Math.min(1, Math.max(0, fastTicksToDays(world.time.fastTick - battle.fastTick) / BATTLE_MARKER_DAYS));
}
