// Turns the research gap between two fighting sides into a decisive combat edge, so backward armies cannot stand against modern ones.
import { getUnitDamageWeight } from "./unit-strength";
import type { UnitState } from "./unit";

/** Growth per generation of research lead, on top of the raw equipment multipliers; the edge is its square. */
export const TECH_GAP_EDGE_PER_GENERATION = 0.45;

/** Largest generation lead that still adds edge. */
export const TECH_GAP_MAX_GENERATIONS = 12;

/**
 * Rates the combat technology of one unit as the mean level of its fighting branches.
 *
 * @param unit Unit to rate.
 * @returns Mean research level over firepower, reliability, handling and, for armored families, armor.
 */
export function getUnitTechTier(unit: UnitState): number {
  const levels = unit.design?.levels;
  if (!levels) return 0;
  const armored = unit.design?.family === "Tank" || unit.design?.family === "CombatShip";
  const branches = armored ? [levels.firepower, levels.reliability, levels.handling, levels.armor] : [levels.firepower, levels.reliability, levels.handling];
  return branches.reduce((sum, level) => sum + level, 0) / branches.length;
}

/**
 * Rates the combat technology of a side, weighting each unit by its fighting weight.
 *
 * @param units Units on one side of a battle.
 * @returns Weighted mean tech tier.
 */
export function getSideTechTier(units: readonly UnitState[]): number {
  let weighted = 0, total = 0;
  for (const unit of units) {
    const weight = getUnitDamageWeight(unit);
    weighted += getUnitTechTier(unit) * weight;
    total += weight;
  }
  return total > 0 ? weighted / total : 0;
}

/**
 * Computes the decisive multiplier a technological lead grants.
 *
 * @param ownTier Tech tier of the side being rated.
 * @param enemyTier Tech tier of its opponent.
 * @returns 1 with no lead; otherwise grows quadratically with the generation lead.
 */
export function getTechGapEdge(ownTier: number, enemyTier: number): number {
  const lead = Math.min(TECH_GAP_MAX_GENERATIONS, Math.max(0, ownTier - enemyTier));
  return (1 + TECH_GAP_EDGE_PER_GENERATION * lead) ** 2;
}
