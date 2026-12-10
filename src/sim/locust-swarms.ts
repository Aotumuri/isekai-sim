// Locust swarms: now and then a swarm eats the crops of one district and its neighbours, thinning their people.
import { createPlaceName } from "./commerce-state";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { recordEventMark } from "./outbreaks";
import { getRegionalPopulations } from "./regional-population";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getMesoById, getOwnerByMesoId } from "./world-cache";
import type { WorldState } from "./world-state";

/** Yearly chance (percent) of a swarm somewhere, and the share of people lost in the centre district and in each neighbour. */
export const LOCUST_PERCENT = 10;
export const LOCUST_CENTER_MORTALITY = 0.06;
export const LOCUST_NEIGHBOR_MORTALITY = 0.03;

/**
 * Once a year may loose a locust swarm on one populated land district and its neighbours.
 *
 * @param world World to update.
 */
export function updateLocustSwarms(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.locustYear === year) return;
  world.locustYear = year;
  const seed = world.worldSeed ?? 0;
  if (identityHash(`${seed}:locust:${year}`) % 100 >= LOCUST_PERCENT) return;
  const owners = getOwnerByMesoId(world), regions = getMesoById(world), populations = getRegionalPopulations(world);
  const sites = [...owners].filter(([id]) => regions.get(id)?.type === "land" && (populations.get(id)?.size ?? 0) > 0).map(([id]) => id).sort();
  if (!sites.length) return;
  const id = sites[identityHash(`${seed}:locust-site:${year}`) % sites.length]!;
  const nation = world.nations.find((item) => item.id === owners.get(id));
  if (!nation || !isNationActive(nation)) return;
  populations.get(id)!.size *= 1 - LOCUST_CENTER_MORTALITY;
  for (const next of regions.get(id)?.neighbors ?? []) {
    const people = populations.get(next.id);
    if (people && owners.has(next.id)) people.size *= 1 - LOCUST_NEIGHBOR_MORTALITY;
  }
  world.populationRevision = (world.populationRevision ?? 0) + 1;
  world.locustCount = (world.locustCount ?? 0) + 1;
  recordEventMark(world, { kind: "famine", fromId: id });
  recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
    message: `Locusts: a swarm strips the fields around ${createPlaceName(world, id)} in ${getNationName(world, nation.id)}.` });
}
