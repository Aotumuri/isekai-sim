// Summarizes ongoing wars for observation displays.
import { getOwnerByMesoId } from "./world-cache";
import { getNationName } from "./nation-identity";
import type { NationId } from "../worldgen/nation";
import type { WarState } from "./war-state";
import type { WorldState } from "./world-state";

/** One ongoing war in the war list. */
export interface WarListEntry {
  aggressorId: NationId;
  defenderId: NationId;
  aggressorName: string;
  defenderName: string;
  /** Days since the war began. */
  durationDays: number;
  /** Districts the aggressor currently occupies that belong to the defender. */
  aggressorHoldings: number;
  /** Districts the defender currently occupies that belong to the aggressor. */
  defenderHoldings: number;
  /** Recorded cause of the war, when it was not a plain declaration. */
  cause?: WarState["cause"];
}

/**
 * Lists ongoing wars, longest-running first.
 *
 * @param world World to read.
 * @param limit Maximum number of rows.
 * @returns Entries excluding test wars; ties keep war order.
 */
export function getWarList(world: WorldState, limit: number): WarListEntry[] {
  const owners = getOwnerByMesoId(world);
  const holdings = (occupier: string, owner: string): number =>
    [...world.occupation.mesoById].filter(([id, by]) => by === occupier && owners.get(id) === owner).length;
  return world.wars
    .filter((war) => !war.isTest)
    .map((war, index) => ({ war, index }))
    .sort((a, b) => a.war.startedAtFastTick - b.war.startedAtFastTick || a.index - b.index)
    .slice(0, limit)
    .map(({ war }) => ({
      aggressorId: war.aggressorId,
      defenderId: war.defenderId,
      aggressorName: getNationName(world, war.aggressorId, "short"),
      defenderName: getNationName(world, war.defenderId, "short"),
      aggressorHoldings: holdings(war.aggressorId, war.defenderId),
      defenderHoldings: holdings(war.defenderId, war.aggressorId),
      durationDays: Math.max(0, world.time.fastTick - war.startedAtFastTick),
      ...(war.cause ? { cause: war.cause } : {}),
    }));
}
