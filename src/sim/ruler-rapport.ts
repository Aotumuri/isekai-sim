// Computes the personal rapport between two nations' rulers, which tilts their nations' opinion of each other.
import { getGovernmentForm, isElectedForm } from "./government-forms";
import { identityHash } from "./nation-identity";
import type { NationRuntime } from "./nation-runtime";
import type { WorldState } from "./world-state";

/** Largest rapport (positive or negative) between hereditary rulers; elected heads of state have a third of it. */
export const MAX_RULER_RAPPORT = 12;

/** Rapport at which friendship or a feud is worth a headline. */
export const NOTABLE_RAPPORT = 10;

/**
 * Computes the symmetric rapport between the rulers of two nations, from their names alone.
 *
 * @param world World whose seed colors the draw.
 * @param a First nation.
 * @param b Second nation.
 * @returns A value from -MAX_RULER_RAPPORT to MAX_RULER_RAPPORT, or 0 when either nation has no ruler.
 */
export function getRulerRapport(world: WorldState, a: NationRuntime, b: NationRuntime): number {
  if (!a.ruler || !b.ruler) return 0;
  const [first, second] = [a.ruler.name, b.ruler.name].sort();
  const draw = identityHash(`${world.worldSeed ?? 0}:rapport:${first}:${second}`) % (2 * MAX_RULER_RAPPORT + 1) - MAX_RULER_RAPPORT;
  const elected = isElectedForm(getGovernmentForm(world, a)) || isElectedForm(getGovernmentForm(world, b));
  return elected ? Math.round(draw / 3) : draw;
}
