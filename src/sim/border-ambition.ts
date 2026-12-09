// Power gaps breed ambition: a strong, aggressive nation beside a much weaker neighbour slowly raises tension with it, so quiet borders do not stay quiet forever.
import { getRelation, isDiplomaticallyProtected } from "./diplomacy";
import { getWeatherYear } from "./harvest-weather";
import { getNationCharacter } from "./nation-character";
import { isNationActive } from "./nation-active";
import { hasPoliticalTurbulence } from "./simulation-settings";
import { getAdjacentNationPairs } from "./world-cache";
import type { WorldState } from "./world-state";

/** How many times larger the strong nation must be, and the least aggression it needs. */
export const AMBITION_SIZE_RATIO = 1.4;
export const AMBITION_MIN_AGGRESSION = 0.4;

/** Tension added per year to such a pair, and the tension this pressure never pushes past. */
export const AMBITION_TENSION_PER_YEAR = 4;
export const AMBITION_TENSION_CAP = 60;

/**
 * Once a year raises tension between unprotected neighbours with a large power gap.
 *
 * @param world World to update.
 */
export function updateBorderAmbition(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.borderAmbitionYear === year) return;
  world.borderAmbitionYear = year;
  for (const [a, b] of getAdjacentNationPairs(world)) {
    const first = world.nations.find((nation) => nation.id === a), second = world.nations.find((nation) => nation.id === b);
    if (!first || !second || !isNationActive(first) || !isNationActive(second) || isDiplomaticallyProtected(world, a, b)) continue;
    const [strong, weak] = first.macroRegionIds.length >= second.macroRegionIds.length ? [first, second] : [second, first];
    if (strong.macroRegionIds.length < weak.macroRegionIds.length * AMBITION_SIZE_RATIO) continue;
    if (getNationCharacter(world, strong.id).aggression < AMBITION_MIN_AGGRESSION) continue;
    const relation = getRelation(world, a, b);
    if (relation.tension < AMBITION_TENSION_CAP) relation.tension = Math.min(AMBITION_TENSION_CAP, relation.tension + AMBITION_TENSION_PER_YEAR);
  }
}
