// Scorched earth: a nation sworn to total resistance sometimes burns its own occupied cities rather than leave them to the enemy.
import { createPlaceName } from "./commerce-state";
import { recordRazedCity } from "./rebuilt-cities";
import { getWeatherYear } from "./harvest-weather";
import { identityHash } from "./nation-identity";
import { recordEventMark } from "./outbreaks";
import { getResistanceResolve } from "./resistance-pledges";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getMesoById, getOwnerByMesoId } from "./world-cache";
import type { WorldState } from "./world-state";

/** Yearly chance (percent) that a pledged nation burns one of its occupied non-capital cities. */
export const SCORCHED_PERCENT = 15;

/**
 * Once a year lets resistance-sworn owners burn occupied cities, denying them to the enemy.
 *
 * @param world World to update.
 */
export function updateScorchedEarth(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0 || !world.occupation.mesoById.size) return;
  const year = getWeatherYear(world);
  if (world.scorchedYear === year) return;
  world.scorchedYear = year;
  const owners = getOwnerByMesoId(world), regions = getMesoById(world), seed = world.worldSeed ?? 0;
  const burned = new Set<string>();
  for (const [id, occupier] of [...world.occupation.mesoById].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const owner = owners.get(id), region = regions.get(id), nation = world.nations.find((item) => item.id === owner);
    if (!owner || !nation || !region || region.building !== "city" || id === nation.capitalMesoId || burned.has(owner)) continue;
    if (getResistanceResolve(world, owner, occupier) === 0) continue;
    if (identityHash(`${seed}:scorched:${id}:${year}`) % 100 >= SCORCHED_PERCENT) continue;
    burned.add(owner);
    world.scorchedCount = (world.scorchedCount ?? 0) + 1;
    region.building = null;
    recordRazedCity(world, id);
    world.buildingVersion += 1;
    recordEventMark(world, { kind: "fire", fromId: id });
    recordSimulationEvent(world, { category: "military", nationIds: [owner, occupier],
      message: `Scorched earth: ${owner} burns ${createPlaceName(world, id)} rather than leave it to ${occupier}.` });
  }
}
