// Town charters: a prosperous nation at peace grants a charter to an empty district beside one of its cities, founding a new town.
import { createPlaceName } from "./commerce-state";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { recordEventMark } from "./outbreaks";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getMesoById, getOwnerByMesoId } from "./world-cache";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { WorldState } from "./world-state";

/** Treasury a nation needs to found a town, and the cash it costs. */
export const CHARTER_MIN_BALANCE = 200;
export const CHARTER_COST = 80;

/** Yearly chance (percent) that an eligible nation grants a charter. */
export const CHARTER_PERCENT = 5;

/** Most cities and towns one nation may hold before it stops founding more. */
export const MAX_CITIES_PER_NATION = 12;

/**
 * Once a year lets rich peaceful nations found a town in an empty district next to one of their cities.
 *
 * @param world World to update.
 */
export function updateTownCharters(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.charterYear === year) return;
  world.charterYear = year;
  const regions = getMesoById(world), owners = getOwnerByMesoId(world), seed = world.worldSeed ?? 0;
  const cities = new Map<string, number>(), sites = new Map<string, Set<MesoRegionId>>();
  for (const [id, owner] of owners) {
    const region = regions.get(id);
    if (!region || region.type === "sea" || !region.building || region.building === "port") continue;
    cities.set(owner, (cities.get(owner) ?? 0) + 1);
    for (const next of region.neighbors) {
      const candidate = regions.get(next.id);
      if (candidate && candidate.type !== "sea" && candidate.building === null && owners.get(next.id) === owner && !world.occupation.mesoById.has(next.id)) {
        if (!sites.has(owner)) sites.set(owner, new Set());
        sites.get(owner)!.add(next.id);
      }
    }
  }
  for (const nation of [...world.nations].sort((a, b) => a.id.localeCompare(b.id))) {
    const options = [...(sites.get(nation.id) ?? [])].sort();
    if (!isNationActive(nation) || !options.length || !nation.treasury || nation.treasury.balance < CHARTER_MIN_BALANCE || (cities.get(nation.id) ?? 0) >= MAX_CITIES_PER_NATION) continue;
    if (world.wars.some((war) => war.nationAId === nation.id || war.nationBId === nation.id)) continue;
    if (identityHash(`${seed}:charter:${nation.id}:${year}`) % 100 >= CHARTER_PERCENT) continue;
    const id = options[identityHash(`${seed}:charter-site:${nation.id}:${year}`) % options.length]!;
    nation.treasury.balance -= CHARTER_COST;
    regions.get(id)!.building = "city";
    world.buildingVersion += 1;
    world.charterCount = (world.charterCount ?? 0) + 1;
    recordEventMark(world, { kind: "freecity", fromId: id });
    recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
      message: `Town charter: ${getNationName(world, nation.id)} founds the town of ${createPlaceName(world, id)}.` });
  }
}
