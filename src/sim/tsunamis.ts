// Tsunamis: when an earthquake strikes a nation, the sea may surge over one of its coastal districts, drowning some of its people.
import { createPlaceName } from "./commerce-state";
import { getWeatherYear, hasEarthquake } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { recordEventMark } from "./outbreaks";
import { getRegionalPopulations } from "./regional-population";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getMesoById, getOwnerByMesoId } from "./world-cache";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { WorldState } from "./world-state";

/** Chance (percent) that an earthquake-struck nation also suffers a tsunami. */
export const TSUNAMI_PERCENT = 50;

/** Share of a district's people lost to the water. */
export const TSUNAMI_MORTALITY = 0.1;

/**
 * Once a year lets the sea surge over one coastal district of each earthquake-struck nation.
 *
 * @param world World to update.
 */
export function updateTsunamis(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0 || world.settings?.harvestWeatherEnabled !== true) return;
  const year = getWeatherYear(world);
  if (world.tsunamiYear === year) return;
  world.tsunamiYear = year;
  const owners = getOwnerByMesoId(world), regions = getMesoById(world), populations = getRegionalPopulations(world), seed = world.worldSeed ?? 0;
  const byNation = new Map<string, MesoRegionId[]>();
  for (const [id, owner] of owners) if (regions.get(id)?.type !== "sea" && (populations.get(id)?.size ?? 0) > 0 && regions.get(id)!.neighbors.some((next) => regions.get(next.id)?.type === "sea")) byNation.set(owner, [...(byNation.get(owner) ?? []), id]);
  for (const nation of [...world.nations].sort((a, b) => a.id.localeCompare(b.id))) {
    if (!isNationActive(nation) || !hasEarthquake(world, nation.id, year)) continue;
    if (identityHash(`${seed}:tsunami:${nation.id}:${year}`) % 100 >= TSUNAMI_PERCENT) continue;
    const districts = (byNation.get(nation.id) ?? []).sort();
    if (!districts.length) continue;
    const id = districts[identityHash(`${seed}:tsunami-site:${nation.id}:${year}`) % districts.length]!;
    populations.get(id)!.size *= 1 - TSUNAMI_MORTALITY;
    world.populationRevision = (world.populationRevision ?? 0) + 1;
    world.tsunamiCount = (world.tsunamiCount ?? 0) + 1;
    recordEventMark(world, { kind: "famine", fromId: id });
    recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
      message: `Tsunami in ${getNationName(world, nation.id)}: the sea surges over ${createPlaceName(world, id)}.` });
  }
}
