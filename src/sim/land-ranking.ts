// Ranks active nations by controlled land for observation displays.
import { getNationName } from "./nation-identity";
import { isNationActive } from "./nation-active";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** One row of the land ranking. */
export interface LandRankingEntry {
  nationId: NationId;
  name: string;
  /** Number of macro regions the nation controls. */
  regionCount: number;
  /** Share of all controlled macro regions, from 0 to 1. */
  share: number;
}

/**
 * Lists the largest active nations by controlled macro regions.
 *
 * @param world World to read.
 * @param limit Maximum number of rows.
 * @returns Entries sorted from largest to smallest; ties keep nation order.
 */
export function getLandRanking(world: WorldState, limit: number): LandRankingEntry[] {
  const active = world.nations.filter(isNationActive);
  const total = active.reduce((sum, nation) => sum + nation.macroRegionIds.length, 0);
  return active
    .map((nation, index) => ({ nation, index }))
    .sort((a, b) => b.nation.macroRegionIds.length - a.nation.macroRegionIds.length || a.index - b.index)
    .slice(0, limit)
    .map(({ nation }) => ({
      nationId: nation.id,
      name: getNationName(world, nation.id, "short"),
      regionCount: nation.macroRegionIds.length,
      share: total ? nation.macroRegionIds.length / total : 0,
    }));
}
