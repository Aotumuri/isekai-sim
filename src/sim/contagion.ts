// Lets a plague spill over the border: an epidemic may carry into neighbouring nations, more gently each time.
import { applyFamineDeaths, collectFoodDistricts } from "./food-supply";
import { EPIDEMIC_MORTALITY } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { recordEpidemic, recordEventMark } from "./outbreaks";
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
      const from = world.nations.find((item) => item.id === epidemic.nationId)?.capitalMesoId;
      if (from) recordEventMark(world, { kind: "plague", fromId: from, toId: nation.capitalMesoId });
      handled.add(`${id}:${world.time.fastTick}`);
      recordSimulationEvent(world, { category: "politics", nationIds: [epidemic.nationId, id],
        message: `Plague spreads: the sickness of ${getNationName(world, epidemic.nationId)} crosses the border into ${getNationName(world, id)}.` });
    }
  }
}

/** Yearly chance (percent) that a nation fighting two or more wars at once is struck by camp fever, and its mortality share. */
export const TYPHUS_PERCENT = 4;

/**
 * Once a year lets camp fever strike nations that fight on several fronts.
 *
 * @param world World to update.
 */
export function updateWarTyphus(world: WorldState): void {
  if (!world.wars.length || world.time.slowTick === 0) return;
  const year = Math.floor(world.time.slowTick / 36);
  if (world.warTyphusYear === year) return;
  world.warTyphusYear = year;
  const seed = world.worldSeed ?? 0;
  const districts = collectFoodDistricts(world);
  for (const nation of world.nations) {
    const fronts = world.wars.filter((war) => war.nationAId === nation.id || war.nationBId === nation.id).length;
    const ids = districts.get(nation.id)?.ids;
    if (fronts < 2 || !ids || !isNationActive(nation) || identityHash(`${seed}:typhus:${nation.id}:${year}`) % 100 >= TYPHUS_PERCENT) continue;
    applyFamineDeaths(world, ids, EPIDEMIC_MORTALITY * CONTAGION_MORTALITY_SHARE);
    world.populationRevision = (world.populationRevision ?? 0) + 1;
    recordEpidemic(world, nation.id);
    recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
      message: `Camp fever in ${getNationName(world, nation.id)}: armies on ${fronts} fronts carry sickness home.` });
  }
}
