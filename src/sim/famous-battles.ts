// Names a battle after its district once it has bled both armies enough, and remembers the bloodiest ones.
import { createPlaceName } from "./commerce-state";
import { getNationName } from "./nation-identity";
import { getDomesticUnrest } from "./domestic-unrest";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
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
  /** Combined manpower lost on both sides when the battle was named. */
  losses: number;
  fastTick: number;
}

/** Combined manpower losses at which a battle is named, and most famous battles kept. */
export const FAMOUS_BATTLE_LOSSES = 1200;
export const MAX_FAMOUS_BATTLES = 30;

/** Unrest the side that lost fewer soldiers sheds, and the other side gains, when a battle becomes famous. */
export const BATTLE_MORALE_SWING = 4;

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
    const name = createPlaceName(world, battle.mesoId);
    list.push({ key, name, mesoId: battle.mesoId, attackerId: battle.attackerNationId, defenderId: battle.defenderNationId,
      losses: Math.round(losses), fastTick: world.time.fastTick });
    if (list.length > MAX_FAMOUS_BATTLES) list.shift();
    if (hasPoliticalTurbulence(world) && battle.attackerManpowerLoss !== battle.defenderManpowerLoss) {
      const [victor, loser] = battle.attackerManpowerLoss < battle.defenderManpowerLoss
        ? [battle.attackerNationId, battle.defenderNationId] : [battle.defenderNationId, battle.attackerNationId];
      const victorUnrest = getDomesticUnrest(world, victor), loserUnrest = getDomesticUnrest(world, loser);
      victorUnrest.pressure = Math.max(0, victorUnrest.pressure - BATTLE_MORALE_SWING);
      loserUnrest.pressure = Math.min(100, loserUnrest.pressure + BATTLE_MORALE_SWING);
    }
    recordSimulationEvent(world, { category: "military", nationIds: [battle.attackerNationId, battle.defenderNationId],
      message: `Battle of ${name}: ${getNationName(world, battle.attackerNationId)} and ${getNationName(world, battle.defenderNationId)} lose ${Math.round(losses)} soldiers in a single clash.` });
  }
}
