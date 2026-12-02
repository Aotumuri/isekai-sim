// Names great fleet actions: when a naval battle ends after heavy losses, the sea and the sides are written into the chronicle.
import type { MesoRegionId } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";
import type { BattleState } from "./battles";
import { identityHash } from "./nation-identity";
import { recordSimulationEvent } from "./simulation-settings";
import { getMesoById } from "./world-cache";
import type { WorldState } from "./world-state";

/** Manpower lost by both fleets that makes a battle decisive. */
export const DECISIVE_LOSS = 900;

/** Days before the same two nations can fight another named sea battle. */
export const SEA_BATTLE_COOLDOWN_DAYS = 180;

/** Manpower a warship carries, so losses read as ships. */
export const MANPOWER_PER_SHIP = 500;

const SEA_FIRST = ["Gale", "Ember", "Mist", "Iron", "Silver", "Storm", "Amber", "Raven", "Glass", "Thunder"];

const lastBattleTick = new WeakMap<WorldState, Map<string, number>>();

/**
 * Draws the name of a sea district deterministically.
 *
 * @param world World whose seed drives the draw.
 * @param seaId Sea district.
 * @returns A name such as "Gale Sea".
 */
export function getSeaName(world: WorldState, seaId: MesoRegionId): string {
  return `${SEA_FIRST[identityHash(`${world.worldSeed ?? 0}:sea:${seaId}`) % SEA_FIRST.length]} Sea`;
}

/**
 * Records a finished battle if it was a decisive action between fleets.
 *
 * @param world World to update.
 * @param battle Battle that has just ended.
 */
export function observeSeaBattleEnd(world: WorldState, battle: BattleState): void {
  if (getMesoById(world).get(battle.mesoId)?.type !== "sea") return;
  const lost = battle.attackerManpowerLoss + battle.defenderManpowerLoss;
  if (lost < DECISIVE_LOSS) return;
  const history = lastBattleTick.get(world) ?? new Map<string, number>();
  lastBattleTick.set(world, history);
  const key = [battle.attackerNationId, battle.defenderNationId].sort().join(":");
  if (world.time.fastTick - (history.get(key) ?? -Infinity) < SEA_BATTLE_COOLDOWN_DAYS) return;
  history.set(key, world.time.fastTick);
  const ships = Math.max(1, Math.round(lost / MANPOWER_PER_SHIP));
  const ids: NationId[] = [battle.attackerNationId, battle.defenderNationId];
  recordSimulationEvent(world, { category: "military", nationIds: ids,
    message: `Sea battle in ${ids[0]}: the ${getSeaName(world, battle.mesoId)} fleets of ${ids[0]} and ${ids[1]} clashed; ${ships} ships were lost.` });
}
