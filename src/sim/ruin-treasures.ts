// Ruin treasures: diggers in the ruins of a fallen capital sometimes unearth a hoard that enriches the nation now holding the land.
import { createPlaceName } from "./commerce-state";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { recordEventMark } from "./outbreaks";
import { getRuins } from "./ruins";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getOwnerByMesoId } from "./world-cache";
import type { WorldState } from "./world-state";

/** Yearly chance (percent) that a standing ruin yields a hoard. */
export const RUIN_TREASURE_PERCENT = 5;

/** Cash a hoard brings. */
export const RUIN_TREASURE_CASH = 120;

/**
 * Once a year lets owners of standing ruins unearth a hoard.
 *
 * @param world World to update.
 */
export function updateRuinTreasures(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.ruinTreasureYear === year) return;
  world.ruinTreasureYear = year;
  const owners = getOwnerByMesoId(world), seed = world.worldSeed ?? 0;
  for (const ruin of getRuins(world)) {
    const owner = world.nations.find((nation) => nation.id === owners.get(ruin.districtId));
    if (!owner?.treasury || !isNationActive(owner) || world.occupation.mesoById.has(ruin.districtId)) continue;
    if (identityHash(`${seed}:ruin-treasure:${ruin.districtId}:${year}`) % 100 >= RUIN_TREASURE_PERCENT) continue;
    owner.treasury.balance += RUIN_TREASURE_CASH;
    world.ruinTreasureCount = (world.ruinTreasureCount ?? 0) + 1;
    recordEventMark(world, { kind: "freecity", fromId: ruin.districtId });
    recordSimulationEvent(world, { category: "trade", nationIds: [owner.id],
      message: `Buried hoard: ${getNationName(world, owner.id)} unearths a treasure in the ruins of ${createPlaceName(world, ruin.districtId)}.` });
  }
}
