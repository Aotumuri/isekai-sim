// Summarizes ongoing wars for observation displays.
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
      durationDays: Math.max(0, world.time.fastTick - war.startedAtFastTick),
      ...(war.cause ? { cause: war.cause } : {}),
    }));
}
