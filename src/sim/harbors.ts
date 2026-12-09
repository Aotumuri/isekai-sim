// Harbors: a prosperous nation at peace raises a port in an empty coastal district, opening it to trade and ships.
import { createPlaceName } from "./commerce-state";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { recordEventMark } from "./outbreaks";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getMesoById, getOwnerByMesoId } from "./world-cache";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { WorldState } from "./world-state";

/** Treasury a nation needs to afford a harbor. */
export const HARBOR_MIN_BALANCE = 60;

/** Yearly chance (percent) that an eligible nation founds a harbor. */
export const HARBOR_PERCENT = 6;

/** Most ports one nation may hold before it stops founding more. */
export const MAX_PORTS_PER_NATION = 6;

/**
 * Once a year lets rich peaceful nations found a port in an empty coastal district.
 *
 * @param world World to update.
 */
export function updateHarbors(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.harborYear === year) return;
  world.harborYear = year;
  const regions = getMesoById(world), owners = getOwnerByMesoId(world), seed = world.worldSeed ?? 0;
  const byNation = new Map<string, MesoRegionId[]>();
  const ports = new Map<string, number>();
  for (const [id, owner] of owners) {
    const region = regions.get(id);
    if (!region || region.type === "sea") continue;
    if (region.building === "port") ports.set(owner, (ports.get(owner) ?? 0) + 1);
    else if (region.building === null && !world.occupation.mesoById.has(id) && region.neighbors.some((next) => regions.get(next.id)?.type === "sea")) {
      byNation.set(owner, [...(byNation.get(owner) ?? []), id]);
    }
  }
  for (const nation of [...world.nations].sort((a, b) => a.id.localeCompare(b.id))) {
    const sites = (byNation.get(nation.id) ?? []).sort();
    if (!isNationActive(nation) || !sites.length || (nation.treasury?.balance ?? 0) < HARBOR_MIN_BALANCE || (ports.get(nation.id) ?? 0) >= MAX_PORTS_PER_NATION) continue;
    if (world.wars.some((war) => war.nationAId === nation.id || war.nationBId === nation.id)) continue;
    if (identityHash(`${seed}:harbor:${nation.id}:${year}`) % 100 >= HARBOR_PERCENT) continue;
    const id = sites[identityHash(`${seed}:harbor-site:${nation.id}:${year}`) % sites.length]!;
    regions.get(id)!.building = "port";
    world.buildingVersion += 1;
    world.harborCount = (world.harborCount ?? 0) + 1;
    recordEventMark(world, { kind: "freecity", fromId: id });
    recordSimulationEvent(world, { category: "trade", nationIds: [nation.id],
      message: `Harbor founded: ${getNationName(world, nation.id)} raises the port of ${createPlaceName(world, id)}.` });
  }
}
