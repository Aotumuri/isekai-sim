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
  /** Nominal wars joined for this one by allies that cannot reach the enemy. */
  nominalAllyWars: number;
}

/**
 * Lists ongoing wars, longest-running first.
 *
 * @param world World to read.
 * @param limit Maximum number of rows.
 * @returns Entries excluding test and nominal wars; ties keep war order.
 */
export function getWarList(world: WorldState, limit: number): WarListEntry[] {
  const owners = getOwnerByMesoId(world);
  const holdings = (occupier: string, owner: string): number =>
    [...world.occupation.mesoById].filter(([id, by]) => by === occupier && owners.get(id) === owner).length;
  const nominalByRoot = new Map<string, number>();
  for (const war of world.wars) {
    if (war.nominal && war.parentWarId) nominalByRoot.set(war.parentWarId, (nominalByRoot.get(war.parentWarId) ?? 0) + 1);
  }
  return world.wars
    .filter((war) => !war.isTest && !war.nominal)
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
      nominalAllyWars: nominalByRoot.get(war.id) ?? 0,
      ...(war.cause ? { cause: war.cause } : {}),
    }));
}
