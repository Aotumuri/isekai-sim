// Records who owned each district over time so the rise and fall of powers can be replayed as a timelapse.
import { getOwnerByMesoId } from "./world-cache";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** Days between two snapshots. */
export const TERRITORY_SAMPLE_INTERVAL = 180;
/** Maximum retained snapshots; older ones are thinned out when exceeded. */
export const TERRITORY_SAMPLE_LIMIT = 360;
/** Owner code meaning that nobody owns the district. */
export const NO_OWNER = 0;

/** One recorded moment of the territorial distribution. */
export interface TerritorySnapshot {
  /** Fast tick of the snapshot. */
  fastTick: number;
  /** Number of ongoing wars at that moment. */
  warCount: number;
  /** Owner code per district in `world.mesoRegions` order: 0 is nobody, otherwise index + 1 into `TerritoryHistory.nationIds`. */
  owners: Uint16Array;
}

/** Mutable observer state kept outside WorldState. */
export interface TerritoryHistory {
  /** Every nation seen so far; an owner code is the position in this list plus one. */
  nationIds: NationId[];
  snapshots: TerritorySnapshot[];
  /** Incremented whenever the snapshot list changes. */
  version: number;
  /** Fast tick of the newest snapshot, or null before the first one. */
  lastTick: number | null;
}

/**
 * Creates an empty history.
 *
 * @returns A history without snapshots.
 */
export function createTerritoryHistory(): TerritoryHistory {
  return { nationIds: [], snapshots: [], version: 0, lastTick: null };
}

/**
 * Records a snapshot when enough world time has passed since the last one.
 *
 * @param world World to read.
 * @param history History to extend.
 * @param force Records even when the interval has not elapsed, for example at a notable moment.
 * @returns True when a snapshot was added.
 */
export function recordTerritoryHistory(world: WorldState, history: TerritoryHistory, force = false): boolean {
  const tick = world.time.fastTick;
  if (history.lastTick !== null && (tick === history.lastTick || (!force && tick - history.lastTick < TERRITORY_SAMPLE_INTERVAL))) return false;
  const ownerByMesoId = getOwnerByMesoId(world);
  const codeByNationId = new Map(history.nationIds.map((id, index) => [id, index + 1]));
  const owners = new Uint16Array(world.mesoRegions.length);
  world.mesoRegions.forEach((region, index) => {
    const nationId = ownerByMesoId.get(region.id);
    if (!nationId) return;
    let code = codeByNationId.get(nationId);
    if (code === undefined) {
      history.nationIds.push(nationId);
      code = history.nationIds.length;
      codeByNationId.set(nationId, code);
    }
    owners[index] = code;
  });
  history.snapshots.push({ fastTick: tick, warCount: world.wars.filter((war) => !war.isTest).length, owners });
  if (history.snapshots.length > TERRITORY_SAMPLE_LIMIT) thinSnapshots(history);
  history.lastTick = tick;
  history.version += 1;
  return true;
}

/** Drops every other snapshot of the older half so the whole span stays covered. */
function thinSnapshots(history: TerritoryHistory): void {
  const half = Math.floor(history.snapshots.length / 2);
  history.snapshots = history.snapshots.filter((_, index) => index >= half || index % 2 === 0);
}

/**
 * Finds the snapshot closest to a tick.
 *
 * @param history History to search.
 * @param fastTick Tick to look for.
 * @returns Index of the nearest snapshot, or -1 when the history is empty.
 */
export function findNearestSnapshot(history: TerritoryHistory, fastTick: number): number {
  let best = -1;
  let bestDistance = Infinity;
  history.snapshots.forEach((snapshot, index) => {
    const distance = Math.abs(snapshot.fastTick - fastTick);
    if (distance < bestDistance) { best = index; bestDistance = distance; }
  });
  return best;
}

/**
 * Counts the districts each nation owned in a snapshot.
 *
 * @param history History the snapshot belongs to.
 * @param snapshot Snapshot to tally.
 * @returns Nations with their district counts, largest first.
 */
export function tallySnapshot(history: TerritoryHistory, snapshot: TerritorySnapshot): { nationId: NationId; districts: number }[] {
  const counts = new Map<number, number>();
  for (const code of snapshot.owners) if (code !== NO_OWNER) counts.set(code, (counts.get(code) ?? 0) + 1);
  return [...counts].map(([code, districts]) => ({ nationId: history.nationIds[code - 1]!, districts })).sort((a, b) => b.districts - a.districts);
}
