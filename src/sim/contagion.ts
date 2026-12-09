// Lets a plague spill over the border: an epidemic may carry into neighbouring nations, more gently each time.
import { applyFamineDeaths, collectFoodDistricts } from "./food-supply";
import { EPIDEMIC_MORTALITY } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { recordEpidemic } from "./outbreaks";
import { recordSimulationEvent } from "./simulation-settings";
import { getAdjacentNationPairs } from "./world-cache";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** Chance (percent) that an epidemic crosses into one neighbouring nation, and the share of the original mortality it kills there. */
export const CONTAGION_PERCENT = 30;
export const CONTAGION_MORTALITY_SHARE = 0.5;

/**
 * Spreads each fresh epidemic to some neighbouring nations; spread epidemics do not spread again.
 *
 * @param world World to update.
 */
export function updateContagion(world: WorldState): void {
  const epidemics = world.epidemics;
  if (!epidemics?.length) return;
  const handled = world.contagionHandled ??= new Set();
  const seed = world.worldSeed ?? 0;
  for (const epidemic of [...epidemics]) {
    const key = `${epidemic.nationId}:${epidemic.tick}`;
    if (handled.has(key)) continue;
    handled.add(key);
    const neighbours = new Set<NationId>();
    for (const [a, b] of getAdjacentNationPairs(world)) {
      if (a === epidemic.nationId) neighbours.add(b);
      else if (b === epidemic.nationId) neighbours.add(a);
    }
    const districts = collectFoodDistricts(world);
    for (const id of [...neighbours].sort()) {
      const nation = world.nations.find((item) => item.id === id);
      const ids = districts.get(id)?.ids;
      if (!nation || !ids || !isNationActive(nation) || identityHash(`${seed}:contagion:${key}:${id}`) % 100 >= CONTAGION_PERCENT) continue;
      applyFamineDeaths(world, ids, EPIDEMIC_MORTALITY * CONTAGION_MORTALITY_SHARE);
      world.populationRevision = (world.populationRevision ?? 0) + 1;
      recordEpidemic(world, id);
      handled.add(`${id}:${world.time.fastTick}`);
      recordSimulationEvent(world, { category: "politics", nationIds: [epidemic.nationId, id],
        message: `Plague spreads: the sickness of ${getNationName(world, epidemic.nationId)} crosses the border into ${getNationName(world, id)}.` });
    }
  }
}
