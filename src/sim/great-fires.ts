// A fire now and then sweeps a capital: crowded streets burn, citizens die and the treasury pays for rebuilding.
import { applyFamineDeaths } from "./food-supply";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { recordEventMark } from "./outbreaks";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import type { WorldState } from "./world-state";

/** Yearly chance (per mille) that a given nation's capital burns, the share of the capital's people lost and the share of the treasury spent rebuilding. */
export const FIRE_PER_MILLE = 8;
export const FIRE_MORTALITY = 0.1;
export const FIRE_REBUILD_SHARE = 0.15;

/**
 * Once a year lets fire strike the capital of some nations.
 *
 * @param world World to update.
 */
export function updateGreatFires(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.greatFireYear === year) return;
  world.greatFireYear = year;
  const seed = world.worldSeed ?? 0;
  for (const nation of world.nations) {
    if (!isNationActive(nation) || identityHash(`${seed}:fire:${nation.id}:${year}`) % 1000 >= FIRE_PER_MILLE) continue;
    applyFamineDeaths(world, [nation.capitalMesoId], FIRE_MORTALITY);
    world.populationRevision = (world.populationRevision ?? 0) + 1;
    if (nation.treasury) nation.treasury.balance *= 1 - FIRE_REBUILD_SHARE;
    recordEventMark(world, { kind: "fire", fromId: nation.capitalMesoId });
    recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
      message: `Great fire in ${getNationName(world, nation.id)}: flames sweep the capital and its people rebuild from the ashes.` });
  }
}
