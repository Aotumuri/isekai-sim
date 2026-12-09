// Remembers the districts each nation held at its territorial peak, so the map can ghost the lands it later lost.
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getOwnerByMesoId } from "./world-cache";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** A nation's territory at its largest. */
export interface PeakTerritory {
  year: number;
  districts: MesoRegionId[];
}

/** Districts a nation must have held to be worth remembering, and the share of the peak it must have fallen below for the ghost to show. */
export const PEAK_MIN_DISTRICTS = 6;
export const PEAK_GHOST_SHARE = 0.7;

/**
 * Once a year updates every nation's peak territory when it is the largest yet.
 *
 * @param world World to update.
 */
export function updatePeakTerritory(world: WorldState): void {
  if (world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.peakTerritoryYear === year) return;
  world.peakTerritoryYear = year;
  const peaks = world.peakTerritory ??= new Map();
  const held = new Map<NationId, MesoRegionId[]>();
  for (const [id, owner] of getOwnerByMesoId(world)) held.set(owner, [...(held.get(owner) ?? []), id]);
  for (const nation of world.nations) {
    const districts = held.get(nation.id);
    if (!isNationActive(nation) || !districts || districts.length < PEAK_MIN_DISTRICTS) continue;
    if (districts.length > (peaks.get(nation.id)?.districts.length ?? 0)) peaks.set(nation.id, { year, districts: [...districts].sort() });
  }
}

/**
 * Lists the districts a nation held at its peak but no longer holds, once it has shrunk well below that peak.
 *
 * @param world World to read.
 * @param nationId Nation to look up.
 * @returns The lost peak districts, or an empty list while the nation is near its peak.
 */
export function getLostPeakDistricts(world: WorldState, nationId: NationId): MesoRegionId[] {
  const peak = world.peakTerritory?.get(nationId);
  if (!peak) return [];
  const owners = getOwnerByMesoId(world);
  const nowHeld = [...owners.values()].filter((owner) => owner === nationId).length;
  if (nowHeld >= peak.districts.length * PEAK_GHOST_SHARE) return [];
  return peak.districts.filter((id) => owners.get(id) !== nationId);
}
