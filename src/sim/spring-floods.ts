// Spring floods: in a bumper-rain year a river may burst its banks over one district, drowning some of its people and leaving a mark on the map.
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

/** Chance (percent) that a nation blessed with bumper rains suffers a flood in that year. */
export const FLOOD_PERCENT = 15;

/** Share of a district's people lost to the water. */
export const FLOOD_MORTALITY = 0.05;

/**
 * Once a year lets rivers flood one district of each nation with a bumper harvest.
 *
 * @param world World to update.
 */
export function updateSpringFloods(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0 || world.settings?.harvestWeatherEnabled !== true) return;
  const year = getWeatherYear(world);
  if (world.floodYear === year) return;
  world.floodYear = year;
  const owners = getOwnerByMesoId(world), regions = getMesoById(world), populations = getRegionalPopulations(world), seed = world.worldSeed ?? 0;
  const byNation = new Map<string, MesoRegionId[]>();
  for (const [id, owner] of owners) if (regions.get(id)?.type !== "sea" && (populations.get(id)?.size ?? 0) > 0) byNation.set(owner, [...(byNation.get(owner) ?? []), id]);
  for (const nation of [...world.nations].sort((a, b) => a.id.localeCompare(b.id))) {
    if (!isNationActive(nation) || getHarvestWeather(world, nation.id, year) !== "bumper") continue;
    if (identityHash(`${seed}:flood:${nation.id}:${year}`) % 100 >= FLOOD_PERCENT) continue;
    const districts = (byNation.get(nation.id) ?? []).sort();
    if (!districts.length) continue;
    const id = districts[identityHash(`${seed}:flood-site:${nation.id}:${year}`) % districts.length]!;
    populations.get(id)!.size *= 1 - FLOOD_MORTALITY;
    world.populationRevision = (world.populationRevision ?? 0) + 1;
    world.floodCount = (world.floodCount ?? 0) + 1;
    recordEventMark(world, { kind: "famine", fromId: id });
    recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
      message: `Spring floods in ${getNationName(world, nation.id)}: the river bursts its banks at ${createPlaceName(world, id)}.` });
  }
}
