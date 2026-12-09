// Wildfires: in a drought year a blaze may sweep one district of the parched nation, thinning its people and leaving a smoking mark on the map.
import { createPlaceName } from "./commerce-state";
import { getHarvestWeather, getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { recordEventMark } from "./outbreaks";
import { getRegionalPopulations } from "./regional-population";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getMesoById, getOwnerByMesoId } from "./world-cache";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { WorldState } from "./world-state";

/** Chance (percent) that a drought-struck nation suffers a wildfire in that year. */
export const WILDFIRE_PERCENT = 30;

/** Share of a district's people lost to the blaze. */
export const WILDFIRE_MORTALITY = 0.08;

/**
 * Once a year lets wildfires burn one district of each nation struck by drought.
 *
 * @param world World to update.
 */
export function updateWildfires(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0 || world.settings?.harvestWeatherEnabled !== true) return;
  const year = getWeatherYear(world);
  if (world.wildfireYear === year) return;
  world.wildfireYear = year;
  const owners = getOwnerByMesoId(world), regions = getMesoById(world), populations = getRegionalPopulations(world), seed = world.worldSeed ?? 0;
  const byNation = new Map<string, MesoRegionId[]>();
  for (const [id, owner] of owners) if (regions.get(id)?.type !== "sea" && (populations.get(id)?.size ?? 0) > 0) byNation.set(owner, [...(byNation.get(owner) ?? []), id]);
  for (const nation of [...world.nations].sort((a, b) => a.id.localeCompare(b.id))) {
    if (!isNationActive(nation) || getHarvestWeather(world, nation.id, year) !== "drought") continue;
    if (identityHash(`${seed}:wildfire:${nation.id}:${year}`) % 100 >= WILDFIRE_PERCENT) continue;
    const districts = (byNation.get(nation.id) ?? []).sort();
    if (!districts.length) continue;
    const id = districts[identityHash(`${seed}:wildfire-site:${nation.id}:${year}`) % districts.length]!;
    populations.get(id)!.size *= 1 - WILDFIRE_MORTALITY;
    world.populationRevision = (world.populationRevision ?? 0) + 1;
    world.wildfireCount = (world.wildfireCount ?? 0) + 1;
    recordEventMark(world, { kind: "fire", fromId: id });
    recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
      message: `Blaze in ${getNationName(world, nation.id)}: the drought lets a blaze sweep ${createPlaceName(world, id)}.` });
  }
}
