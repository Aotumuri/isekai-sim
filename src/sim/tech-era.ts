// Names the world's technological age from the most advanced nation's research total.
import { isNationActive } from "./nation-active";
import type { WorldState } from "./world-state";

/** Technological ages in ascending order. */
export const TECH_ERAS = ["dawn", "early", "industrial", "mechanized", "modern"] as const;
export type TechEra = typeof TECH_ERAS[number];

/** Minimum leading research total for each age. */
export const TECH_ERA_THRESHOLDS: Readonly<Record<TechEra, number>> = { dawn: 0, early: 6, industrial: 15, mechanized: 30, modern: 55 };

/**
 * Converts a research total into its technological age.
 *
 * @param leadingTotal Highest national research level total.
 * @returns The highest age whose threshold the total reaches.
 */
export function getTechEraForTotal(leadingTotal: number): TechEra {
  let era: TechEra = "dawn";
  for (const candidate of TECH_ERAS) if (leadingTotal >= TECH_ERA_THRESHOLDS[candidate]) era = candidate;
  return era;
}

/**
 * Finds the world's current technological age.
 *
 * @param world World to read.
 * @returns The age set by the most advanced active nation.
 */
export function getWorldTechEra(world: WorldState): TechEra {
  let top = 0;
  for (const nation of world.nations) {
    if (!isNationActive(nation)) continue;
    const levels = world.research?.byNationId.get(nation.id)?.levels;
    if (levels) top = Math.max(top, Object.values(levels).reduce((sum, level) => sum + level, 0));
  }
  return getTechEraForTotal(top);
}
