// Remembers a nation's strength when its current spell of war began, so defeat is judged within that war only.
import type { NationRuntime } from "./nation-runtime";

/** A nation's capital falls, cities and units when it last went from peace to war. */
export interface WarBaseline {
  capitalFalls: number;
  cities: number;
  units: number;
}

/**
 * Keeps the nation's war baseline in step with whether it is at war.
 *
 * The baseline is taken on the first check of a war spell and cleared once the nation is at peace.
 *
 * @param nation Nation to update.
 * @param isAtWar Whether the nation is at war now.
 * @param cities Cities it holds now.
 * @param units Field units it has now.
 * @returns The baseline of the current war spell, or undefined in peace.
 */
export function syncWarBaseline(nation: NationRuntime, isAtWar: boolean, cities: number, units: number): WarBaseline | undefined {
  if (!isAtWar) {
    delete nation.warBaseline;
    return undefined;
  }
  nation.warBaseline ??= { capitalFalls: nation.capitalFallCount, cities: Math.max(1, cities), units: Math.max(1, units) };
  return nation.warBaseline;
}

/**
 * Capital falls suffered since the current war spell began.
 *
 * @param nation Nation to read.
 */
export function getWarCapitalFalls(nation: NationRuntime): number {
  return Math.max(0, nation.capitalFallCount - (nation.warBaseline?.capitalFalls ?? nation.capitalFallCount));
}
