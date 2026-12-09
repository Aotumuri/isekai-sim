// Phoenix cities: a rich nation at peace rebuilds a city on the ruins of a fallen nation's capital.
import { createPlaceName } from "./commerce-state";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { recordEventMark } from "./outbreaks";
import { getRuins } from "./ruins";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getMesoById, getOwnerByMesoId } from "./world-cache";
import type { WorldState } from "./world-state";

/** Treasury a nation needs to rebuild a ruin. */
export const PHOENIX_MIN_BALANCE = 150;

/** Cash spent on the rebuilding. */
export const PHOENIX_COST = 60;

/** Yearly chance (percent) that an eligible owner rebuilds a ruin. */
export const PHOENIX_PERCENT = 12;

/**
 * Once a year lets a rich peaceful owner of an empty ruined capital raise a new city there.
 *
 * @param world World to update.
 */
export function updatePhoenixCities(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.phoenixYear === year) return;
  world.phoenixYear = year;
  const regions = getMesoById(world), owners = getOwnerByMesoId(world), seed = world.worldSeed ?? 0;
  for (const ruin of getRuins(world)) {
    const region = regions.get(ruin.districtId);
    const ownerId = owners.get(ruin.districtId);
    const owner = world.nations.find((nation) => nation.id === ownerId);
    if (!region || region.building !== null || !owner || !isNationActive(owner) || world.occupation.mesoById.has(ruin.districtId)) continue;
    if (!owner.treasury || owner.treasury.balance < PHOENIX_MIN_BALANCE) continue;
    if (world.wars.some((war) => war.nationAId === owner.id || war.nationBId === owner.id)) continue;
    if (identityHash(`${seed}:phoenix:${ruin.districtId}:${year}`) % 100 >= PHOENIX_PERCENT) continue;
    owner.treasury.balance -= PHOENIX_COST;
    region.building = "city";
    world.buildingVersion += 1;
    world.phoenixCount = (world.phoenixCount ?? 0) + 1;
    recordEventMark(world, { kind: "freecity", fromId: ruin.districtId });
    recordSimulationEvent(world, { category: "politics", nationIds: [owner.id],
      message: `Phoenix city: ${getNationName(world, owner.id)} rebuilds ${createPlaceName(world, ruin.districtId)} from the ruins.` });
  }
}
