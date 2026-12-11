// Ties wars joined through alliance and faction calls to the war that called them, and ends them with it.
import { concludePeace } from "./diplomatic-peace";
import { getWarDeclarationMode, recordSimulationEvent } from "./simulation-settings";
import { findWar, type WarState } from "./war-state";
import { getAdjacentNationPairs, getOwnerByMesoId } from "./world-cache";
import type { WorldState } from "./world-state";
import type { NationId } from "../worldgen/nation";

/**
 * Marks the war between two nations as joined on behalf of another war.
 *
 * The link always points at the root of the call chain, so a whole general war ends together.
 * A joined war between nations that share no land border is marked nominal: the parties are formally
 * at war but cannot reach each other overland.
 *
 * @param world World that holds the wars.
 * @param joinerId Nation that answered the call.
 * @param enemyId Nation it now fights.
 * @param parent The war that called it in.
 * @returns The linked war, or null when no such war exists.
 */
export function linkCalledWar(world: WorldState, joinerId: NationId, enemyId: NationId, parent: WarState): WarState | null {
  const joined = findWar(world.wars, joinerId, enemyId);
  if (!joined || joined === parent) return joined;
  joined.parentWarId = parent.parentWarId ?? parent.id;
  joined.nominal = !shareLandBorder(world, joinerId, enemyId);
  return joined;
}

/**
 * True when a war was joined through a call and its parties cannot reach each other overland.
 *
 * @param war War to check.
 */
export function isNominalWar(war: WarState): boolean {
  return war.nominal === true;
}

/** Occupied districts at or above which a joined war outlives its root and goes on alone. */
export const CALLED_WAR_STANDALONE_OCCUPATION = 3;

/**
 * Ends every joined war whose root war is over, as a status-quo peace.
 *
 * A joined war that has turned into real fighting over land keeps going on its own instead.
 *
 * @param world World to update.
 * @returns Number of joined wars ended.
 */
export function updateCalledWarEndings(world: WorldState): number {
  const liveIds = new Set(world.wars.map((war) => war.id));
  const orphans = world.wars.filter((war) => war.parentWarId !== undefined && !liveIds.has(war.parentWarId));
  let endedCount = 0;
  for (const war of orphans) {
    if (!isNominalWar(war) && countMutualOccupation(world, war) >= CALLED_WAR_STANDALONE_OCCUPATION) {
      // Real fighting continues as its own war.
      delete war.parentWarId;
      continue;
    }
    endedCount++;
    const ended = getWarDeclarationMode(world) === "diplomacy" &&
      concludePeace(world, war.nationAId, war.nationBId, "the war it joined has ended");
    if (!ended) world.wars = world.wars.filter((item) => item !== war);
    recordSimulationEvent(world, { category: "diplomacy", nationIds: [war.nationAId, war.nationBId],
      message: `${war.nationAId} and ${war.nationBId} laid down arms because the war they joined has ended.` });
  }
  return endedCount;
}

/** Counts districts either party holds in the other's land. */
function countMutualOccupation(world: WorldState, war: WarState): number {
  const owners = getOwnerByMesoId(world);
  let count = 0;
  for (const [mesoId, occupier] of world.occupation.mesoById) {
    const owner = owners.get(mesoId);
    if ((occupier === war.nationAId && owner === war.nationBId) || (occupier === war.nationBId && owner === war.nationAId)) count++;
  }
  return count;
}

/** True when the two nations own neighbouring land districts. */
function shareLandBorder(world: WorldState, a: NationId, b: NationId): boolean {
  return getAdjacentNationPairs(world).some(([x, y]) => (x === a && y === b) || (x === b && y === a));
}
