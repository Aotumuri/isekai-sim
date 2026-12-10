// Earthquakes: now and then the ground shakes under one inland district, killing some of its people, emptying its owner's purse a little and cracking the map.
import { createPlaceName } from "./commerce-state";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { recordEventMark } from "./outbreaks";
import { getRegionalPopulations } from "./regional-population";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getMesoById, getOwnerByMesoId } from "./world-cache";
import type { WorldState } from "./world-state";

/** Yearly chance (percent) that a quake strikes somewhere, the share of the district's people lost and the cash the owner pays for repairs. */
export const QUAKE_PERCENT = 12;
export const QUAKE_MORTALITY = 0.08;
export const QUAKE_REPAIR_COST = 15;

/**
 * Once a year may shake one populated land district of the world.
 *
 * @param world World to update.
 */
export function updateEarthquakes(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.quakeYear === year) return;
  world.quakeYear = year;
  const seed = world.worldSeed ?? 0;
  if (identityHash(`${seed}:quake:${year}`) % 100 >= QUAKE_PERCENT) return;
  const owners = getOwnerByMesoId(world), regions = getMesoById(world), populations = getRegionalPopulations(world);
  const sites = [...owners].filter(([id]) => regions.get(id)?.type === "land" && (populations.get(id)?.size ?? 0) > 0).map(([id]) => id).sort();
  if (!sites.length) return;
  const id = sites[identityHash(`${seed}:quake-site:${year}`) % sites.length]!;
  const nation = world.nations.find((item) => item.id === owners.get(id));
  if (!nation || !isNationActive(nation)) return;
  populations.get(id)!.size *= 1 - QUAKE_MORTALITY;
  world.populationRevision = (world.populationRevision ?? 0) + 1;
  if (nation.treasury) nation.treasury.balance = Math.max(0, nation.treasury.balance - QUAKE_REPAIR_COST);
  world.quakeCount = (world.quakeCount ?? 0) + 1;
  recordEventMark(world, { kind: "quake", fromId: id });
  recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
    message: `Earthquake: the ground splits at ${createPlaceName(world, id)} in ${getNationName(world, nation.id)}.` });
}
