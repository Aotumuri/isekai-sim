// Partisans: people of an occupied district sometimes rise and drive the occupiers out, far more often when their government has pledged total resistance.
import { createPlaceName } from "./commerce-state";
import { getResistanceResolve } from "./resistance-pledges";
import { getWeatherYear } from "./harvest-weather";
import { identityHash } from "./nation-identity";
import { raiseFolkHero } from "./folk-heroes";
import { recordEventMark } from "./outbreaks";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getOwnerByMesoId } from "./world-cache";
import type { WorldState } from "./world-state";

/** Yearly chance (percent) that an occupied district rises, without and with a resistance pledge. */
export const PARTISAN_PERCENT = 2;
export const PLEDGED_PARTISAN_PERCENT = 8;

/** Most districts liberated by partisans in one year across the world. */
export const MAX_LIBERATIONS_PER_YEAR = 1;

/**
 * Once a year lets partisans liberate occupied districts of nations that still hold their ground in spirit.
 *
 * @param world World to update.
 */
export function updatePartisans(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0 || !world.occupation.mesoById.size) return;
  const year = getWeatherYear(world);
  if (world.partisanYear === year) return;
  world.partisanYear = year;
  const owners = getOwnerByMesoId(world), seed = world.worldSeed ?? 0;
  let liberated = 0;
  for (const [id, occupier] of [...world.occupation.mesoById].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (liberated >= MAX_LIBERATIONS_PER_YEAR) break;
    const owner = owners.get(id);
    if (!owner || owner === occupier || !world.wars.some((war) => (war.nationAId === owner && war.nationBId === occupier) || (war.nationAId === occupier && war.nationBId === owner))) continue;
    const percent = getResistanceResolve(world, owner, occupier) > 0 ? PLEDGED_PARTISAN_PERCENT : PARTISAN_PERCENT;
    if (identityHash(`${seed}:partisans:${id}:${year}`) % 100 >= percent) continue;
    world.occupation.mesoById.delete(id);
    world.occupation.dirtyMesoIds.add(id);
    world.occupation.version += 1;
    liberated += 1;
    world.partisanCount = (world.partisanCount ?? 0) + 1;
    recordEventMark(world, { kind: "resist", fromId: id });
    recordSimulationEvent(world, { category: "military", nationIds: [owner, occupier],
      message: `Partisans: the people of ${createPlaceName(world, id)} rise and drive ${occupier} out of ${owner}'s land.` });
    raiseFolkHero(world, id, owner);
  }
}
