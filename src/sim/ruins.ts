// Remembers the capitals of vanished nations as ruins that fade from the map over time.
import { fastTicksToDays, DAYS_PER_YEAR } from "./time";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** The remains of a vanished nation's capital. */
export interface Ruin {
  nationId: NationId;
  districtId: MesoRegionId;
  /** Fast tick at which the nation vanished. */
  tick: number;
}

/** Years a ruin stays on the map. */
export const RUIN_LIFESPAN_YEARS = 40;

/**
 * Records the ruin of a nation that has vanished, once.
 *
 * @param world World to update.
 * @param nationId Nation that vanished.
 */
export function recordRuin(world: WorldState, nationId: NationId): void {
  const nation = world.nations.find((item) => item.id === nationId);
  if (!nation) return;
  const ruins = world.ruins ??= [];
  if (ruins.some((ruin) => ruin.nationId === nationId)) return;
  ruins.push({ nationId, districtId: nation.capitalMesoId, tick: world.time.fastTick });
}

/**
 * Returns how worn a ruin is.
 *
 * @param world World to read.
 * @param ruin Ruin to age.
 * @returns 0 when new and 1 when it is about to be forgotten; above 1 it is gone.
 */
export function getRuinAge(world: WorldState, ruin: Ruin): number {
  return fastTicksToDays(world.time.fastTick - ruin.tick) / (DAYS_PER_YEAR * RUIN_LIFESPAN_YEARS);
}

/**
 * Lists the ruins still standing.
 *
 * @param world World to read.
 * @returns Ruins younger than their lifespan.
 */
export function getRuins(world: WorldState): readonly Ruin[] {
  return (world.ruins ?? []).filter((ruin) => getRuinAge(world, ruin) <= 1);
}

/** Most former capitals remembered on the map. */
export const MAX_OLD_CAPITALS = 60;

/**
 * Remembers a district that has stopped being a capital, so the map can show a nation's capital trail.
 *
 * @param world World to update.
 * @param districtId The former capital.
 * @param nationId The nation it served.
 */
export function recordOldCapital(world: WorldState, districtId: MesoRegionId, nationId: NationId): void {
  const list = world.oldCapitals ??= [];
  if (list.some((item) => item.districtId === districtId && item.nationId === nationId)) return;
  list.push({ districtId, nationId, tick: world.time.fastTick });
  if (list.length > MAX_OLD_CAPITALS) list.shift();
}
